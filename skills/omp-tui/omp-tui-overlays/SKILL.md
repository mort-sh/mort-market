---
name: omp-tui-overlays
description: This skill should be used when building modal, dialog, or overlay UI for an oh-my-pi (omp) extension - "ctx.ui.custom", "omp overlay", "show a dialog in omp", "confirm/select/input/askDialog in an omp extension", "framed picker overlay", "multi-step wizard overlay", "fullscreen hub", "dashboard overlay with tabs", "toast/notify helper", "native-looking omp overlay frame and hint bar", "overlay lifecycle/cleanup".
version: 0.1.0
---

# omp-tui-overlays

Everything modal an omp extension can show: built-in dialogs, `ctx.ui.custom()` overlays, fullscreen hubs, wizards, notifications. Verified against @oh-my-pi/pi-tui 18.12.2 / pi-coding-agent 18.12.2 (source + headless renders; not yet exercised inside a live omp session). Sibling skills: key matching and input widgets -> `omp-tui-interactive`; display primitives (Text, Table, TabBar, Markdown) -> `omp-tui-components`; theme tokens/glyphs -> `omp-tui-theme`; widgets/footer/status -> `omp-tui-chrome`; headless preview/lint -> `omp-tui-preview`.

## Decision table: "I need a modal that..."

| Need | Use | Notes |
|---|---|---|
| yes/no | `ctx.ui.confirm(title, message)` | boolean; Esc = false |
| pick one string from a list | `ctx.ui.select(title, options, opts?)` | returns label or `undefined`; options may be `{label, description}`; type-to-search built in |
| pick several | `select` with `selectionMarker:"checkbox"` + `checkedIndices` in a loop, or `askDialog` with `multi:true` | |
| one line of text | `ctx.ui.input(title, placeholder?)` | `undefined` = cancelled |
| multi-line text | `ctx.ui.editor(title, prefill?)` | Enter = newline, Ctrl+Q submits; `{promptStyle:true}` flips it |
| 2-4 questions, review, notes, recommended | `ctx.ui.askDialog([...])` (optional member) | `kind:"submit" \| "chat"`; fall back to `select` if absent |
| allow/deny a risky action | `ctx.ui.approve({full, compact, session?})` (optional member) | fall back to `select(["Approve","Deny"])` |
| spinner while async work, Esc cancels | `custom` (inline) + `BorderedLoader` | `loader.signal`, `loader.onAbort`; official `examples/hooks/handoff.ts` |
| long read-only text | `custom(overlay)` + `ReportPanel` | scroll keys built in |
| list + detail / dashboard / tabs / wizard / anything bespoke | `ctx.ui.custom()` overlay with your own `Component` | `examples/overlay-browser.ts`, `tabs-dashboard.ts`, `wizard-overlay.ts` |
| whole-screen app-like surface | `custom` + `fullscreen:true` overlay (+ `HubFrame`) | `examples/hub-fullscreen.ts` |
| transient message | `ui.notify` (transcript line), `ui.setStatus` (footer), banner overlay | `examples/notify-toast.ts` |
| persistent non-interactive panel | NOT an overlay: `setWidget` | -> `omp-tui-chrome` |

Prefer a built-in dialog whenever one fits: it gets timeouts, queuing, RPC forwarding and native styling for free. Dialogs are queued FIFO (one at a time); `custom()` is not.

## The `ctx.ui.custom()` recipe

```ts
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

pi.registerCommand("browse", {
  description: "…",
  handler: async (_args, ctx) => {
    if (ctx.mode !== "tui") return ctx.ui.notify("needs the interactive TUI", "warning"); // NOT ctx.hasUI
    const picked = await ctx.ui.custom<Item | undefined>(
      (tui, theme, _keybindings, done) => new BrowserOverlay(tui, theme, items, done),
      { overlay: true,
        overlayOptions: { anchor: "center", width: "90%", minWidth: 50, maxHeight: "85%", margin: 1 } },
    );
    if (picked) ctx.ui.notify(`Selected ${picked.label}`, "info");
  },
});
```

- Factory args: `tui` (real TUI: `requestRender()`, `terminal.rows`), `theme`, `keybindings` (see gotcha 3), `done(result)`. Return a `Component & {dispose?()}`; a Promise of one is fine.
- Resolve exactly once with `done(value)`; use a sentinel (`undefined`/`null`) for cancel. Later `done` calls are ignored.
- Inline mode (no `overlay`): component replaces the editor area; transcript stays scrollable; no placement options. Overlay mode: composited on top of the transcript.
- Overlay sizing: `width`/`maxHeight` number or `"NN%"`, `minWidth`, `anchor` (9 positions), `offsetX/Y`, `row/col`, `margin`, `visible()`, `fullscreen`. Rows beyond `maxHeight` are clipped; the overlay is as tall as the rows your `render()` returns - compute body rows from `tui.terminal.rows`.
- Fullscreen: `{anchor:"bottom-center", width:"100%", maxHeight:"100%", margin:0, fullscreen:true}`; render exactly `tui.terminal.rows` rows. Only fullscreen overlays receive mouse reports.
- Details of every option, mode matrix, runtime steps: `references/ui-context-members.md`.

## Component contract (what `custom()` expects)

```ts
class MyOverlay implements Component {
  constructor(private tui: TUI, private theme: Theme, private done: (r: R | undefined) => void) {}
  render(width: number): readonly string[]   // every row <= width columns; same array ref while unchanged
  handleInput(data: string): void            // raw key data; call tui.requestRender() after state changes
  invalidate(): void                         // theme change: drop caches
  dispose(): void                            // clear timers/subscriptions; host calls it after done()
}
```
Implement `Focusable` (`focused` setter forwarded to a child `Input`) when embedding a text field. Memoize `render()` by `(width, rows, revision)` as `examples/overlay-browser.ts` does.

## Lifecycle and cleanup

1. Factory runs -> component mounted + focused. 2. Keys reach `handleInput`; timers/`setInterval` you start belong to the component. 3. `done(value)` -> host calls `dispose()`, hides the overlay, restores editor text + focus, resolves. 4. `signal` abort (or the owning command/tool call being aborted) **rejects** the `custom()` promise after the same cleanup - wrap in try/catch when you have follow-up work. Auto-close from a timer by calling `done()`, never by aborting. Never leave a timer running after `dispose()`.

## Native-looking frame + hint bar

Use the host's own helpers instead of hand-drawn box characters: `topBorder/row/divider/bottomBorder` (and `topBorderSplit/splitRow/dividerSplit` for list+detail) from `@oh-my-pi/pi-tui/chrome/overlay-box`; hints from `rawKeyHint` (`@oh-my-pi/pi-tui/chrome/keybinding-hints`). `examples/_frame.ts` wraps them as `frame(title, bodyRows, footer, width)` and `hintBar([[keys,label],...], width)`:

```
╭─ Title ─────────────────╮    title: bold accent in the top rule
│ body rows (inset 1)     │    content width = width - 4
├─────────────────────────┤
│ ↑/↓ move  ·  ⏎ open  ·  ⎋ close │    dim key + muted label, ' · ' separators, formatKeyHint glyphs
╰─────────────────────────╯
```
Rules: cursor `theme.nav.cursor` in accent; selection band `theme.bg("selectedBg", paddedLine)`; status glyphs from `theme.status.*`; semantic colours only; close on Esc (`matchesSelectCancel`); cap height ~80% of rows; keep frame height stable across tabs/steps; show an explicit dim empty state. Full anatomy with rendered samples: `references/visual-anatomy.md`.

## Gotchas

1. **`overlayOptions` replaces the defaults** (host does `overlayOptions ?? {bottom-center, 100%, 100%, margin 0}`); pass a complete set.
2. **`ctx.hasUI` can be true while `custom()` does nothing** (RPC/ACP resolve `undefined`). Gate on `ctx.mode === "tui"`; treat `undefined` as cancel.
3. **The `keybindings` argument is a fresh defaults-only manager** - it ignores user remaps. Match keys with `matchesSelectUp/Down/PageUp/PageDown/Cancel` from `@oh-my-pi/pi-tui/keybinding-matchers` or `getKeybindings()` (see `omp-tui-interactive`). Hint text via `formatKeyHint`/`rawKeyHint` so it shows the real glyphs.
4. **Mouse works only in `fullscreen: true` overlays** (or user-enabled `tui.mouse` with no overlay). Design ordinary overlays keyboard-first.
5. **`notify(…, "error")` also stops the working spinner and clears pending input**; it is a transcript line, not a toast; consecutive info notices overwrite each other. Use `"warning"` for recoverable problems.
6. **`setFooter`/`setHeader` are no-ops in the 18.12.2 TUI host**; do not build features on them.
7. **Timeouts pick the default**: `confirm` with `timeout` resolves Yes on expiry. Never put a timeout on destructive confirmations.
8. **`select` `onLeft`/`onRight` close the dialog** (resolve `undefined`) - that is how back-navigation between dialogs works; do not use them as cursor keys.
9. **Do not install your own `@oh-my-pi/pi-tui`**: the host remaps `@oh-my-pi/*` imports to its instance; a second copy has an uninitialised `theme` singleton. Chrome helpers (`overlay-box`) read the global theme - for your own rows use the `theme` handed to the factory.
10. Row width: no row may exceed `width` columns; truncate with `truncateToWidth`, measure with `visibleWidth`, never `.length` (wide glyphs like `⏳` count 2).
11. Overlays are opaque rectangles but not auto-sized: a short `render()` yields a short box. Pad bodies to a stable height.
12. `done` before the factory resolves is safe (component is disposed); an `async` factory delaying UI is fine, but a throw rejects `custom()`.
13. Standalone pickers in `pi-tui/src/apps/*` create their own `TUI`; never call them from an in-session extension.

## Headless verification

```bash
# from a dir where @oh-my-pi/pi-tui resolves (extension project / scratch dir with node_modules -> global bun install)
bun -e 'import {fakeTui,renderAt,press,theme} from "<skill>/scripts/headless"; …'
```
`scripts/headless.ts` provides `fakeTui(rows)`, `renderAt(name, component, widths)` (prints stripped rows + overflow count), `press(component, "down", "enter")`. Always render at 40/80/120. A full fake terminal harness lives in `omp-tui-interactive/scripts/fake-terminal.ts`; preview/lint tooling in `omp-tui-preview`.

## Additional resources

- `references/ui-context-members.md` - every `ExtensionUIContext` member with signatures, dialog option semantics, mode matrix, `custom()` runtime internals.
- `references/overlay-catalogue.md` - reusable vs app-internal overlay components, import paths, constructors.
- `references/visual-anatomy.md` - rendered samples of native dialogs/hubs, frame/hint/glyph conventions, width behaviour.
- `references/wizard-patterns.md` - dialog chains, custom state-machine wizard, host setup-wizard anatomy.
- `examples/_frame.ts` - shared frame/hint helpers (copy with any example that imports it).
- `examples/dialogs-flow.ts` - built-in select/confirm/input/editor/askDialog/approve flow.
- `examples/overlay-browser.ts` - framed list + detail overlay with scrollbar and hint bar.
- `examples/wizard-overlay.ts` - multi-step wizard overlay with validation and review.
- `examples/tabs-dashboard.ts` - tabbed live dashboard overlay with timer cleanup.
- `examples/hub-fullscreen.ts` - fullscreen sidebar hub on the host `HubFrame`.
- `examples/notify-toast.ts` - notify/status/working/banner helper.
- `scripts/headless.ts` - headless render + key-press helpers.
