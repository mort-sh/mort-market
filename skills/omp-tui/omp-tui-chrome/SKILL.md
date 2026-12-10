---
name: omp-tui-chrome
description: This skill should be used when building persistent omp extension UI - "add a status bar widget to my omp extension", "ctx.ui.setWidget", "live progress widget that doesn't flicker", "custom footer/header in omp", "setStatus text in the status line", "toast or notice banner", "breadcrumb or segmented track", "composer shape", "omp status line segment", or when picking pi-tui chrome/render helpers (renderStatusLine, MessageNoticeComponent, renderSegmentTrack, OverlayPanel).
version: 0.1.0
---

# omp-tui-chrome: persistent surfaces and native-look building blocks

Verified against `@oh-my-pi/pi-tui` + `@oh-my-pi/pi-coding-agent` **18.12.2**. Siblings: `omp-tui` (hub), `omp-tui-components` (Text/Box/Table...), `omp-tui-theme` (tokens, glyphs, width utils), `omp-tui-overlays` (`custom()`, dialogs), `omp-tui-tool-rendering` (transcript cards), `omp-tui-preview` (render harness).

## Decision table: "I want a persistent X"

| I want | Surface | Building block |
|---|---|---|
| A multi-row block that updates live (status bar, progress, task list) | `setWidget(key, factory, {placement})` | `CachedWidget` (`examples/lib/widget-kit.ts`), `titledRule`, `renderAsciiBar` |
| A fixed 1-10 line static note | `setWidget(key, string[])` (capped at 10 lines) | plain styled strings |
| A short flag in omp's own status line | `setStatus(key, text)` | `theme.fg(...)` text (SGR kept) |
| "Custom footer" / "custom header" | **`setFooter`/`setHeader` are empty stubs (18.12.2).** Use `setWidget(belowEditor / aboveEditor)` + `setStatus` | `examples/header-footer-bars.ts` |
| A new status-line segment | **Not possible** (closed list, `status` text only) | `references/status-line.md` |
| Transient toast / banner | aboveEditor widget + `ctx.setTimeout` removal | `MessageNoticeComponent` (`examples/toast-notice.ts`) |
| Stepper / phase track / breadcrumb | widget | `renderSegmentTrack`, breadcrumb recipe (`examples/segment-track-strip.ts`) |
| Context-usage gauge colors | any | `getContextUsageLevel` + `getContextUsageThemeColor` + `renderAsciiBar` |
| Boxed card or log tail in a widget | widget | `framedToolCard`, `renderOutputBlock`, `OutputPane` |
| Different prompt frame | `pi.registerComposerShape` | `examples/composer-shape.ts` |
| Replace spinner text | `setWorkingMessage(msg)` (core overwrites on next tool intent) | n/a |
| Terminal tab title | `setTitle(text)` (`""` releases) | n/a |
| Welcome/startup banner | **No extension API** (host-owned) | `notify` or a widget on `session_start` |
| Modal / picker / form | not persistent -> `omp-tui-overlays` | n/a |

## Rules that decide correctness

**Install**
1. Install a widget **once** per session in `session_start` **and** `session_switch` (omp clears every widget on new/switch session: `extension-ui-controller.ts:1371`). Guard with `ctx.hasUI && ctx.mode === "tui"`: RPC accepts only `string[]`, print/ACP ignore widgets.
2. A widget `key` is global to the host: prefix it (`"myext:bar"`). Every `setWidget` call disposes the old component and re-appends the key at the end of its group, so re-calling it per tick restarts timers and reorders widgets. Mutate state and `touch()` instead; call `setWidget` only for on/off or placement changes. Remove with `setWidget(key, undefined)`.
3. Factory form `(tui, theme) => Component & {dispose?}`: `tui` is the real `TUI` (use `tui.requestRender()`), no line cap, full live width. `string[]` form: first 10 lines then `... (widget truncated)`; static, wrapped with `paddingX 1`.

**Placement**
- `aboveEditor` (default) already gets one leading blank row from the host. `belowEditor` has none and sits right above omp's status bar: prepend your own `""` row for air. Same-placement widgets stack in insertion order.
- Keep the block short (<= 5 rows typical). It takes vertical space from the transcript on every frame.

**Render (pure, cheap, width-exact)**
4. `render(width)` does no I/O, awaits nothing, reads only a cached snapshot. Refresh slow data (git, subprocess) in event handlers into the snapshot, keep last-good data on error.
5. Return the **same array reference** while nothing changed; a new array when it changed (render contract `tui.ts:204-222`). `CachedWidget` does this. Never mutate a returned array.
6. End every row with `truncateToWidth` (`fit()`); most chrome helpers (`renderStatusLine`, `renderSegmentTrack`, `renderAsciiBar`) do **not** clip. Measure with `visibleWidth`, never `.length`. Test at 120/80/40.
7. Read the theme live: `import { theme } from "@oh-my-pi/pi-tui/theme"` (live binding; verified to equal `ctx.ui.theme` in real omp). The `theme` argument passed to a factory goes stale after a theme switch. Only semantic tokens (`accent success warning error muted dim border borderMuted statusLine*`) and glyphs (`theme.status.* sep.* icon.* boxRound.*`), never hex or literal `✔`/`─`: presets (unicode / nerd / ascii) and colorblind mode depend on it.
8. Implement `invalidate()` (drop caches on theme change) and `dispose()` (stop timers).

**Update cadence (flicker-free)**
- Repaint API: `tui.requestRender()`; coalesced, frames >= 33 ms apart, so spamming is safe but each frame re-renders every component.
- Timers via `ctx.setInterval` / `ctx.setTimeout` / `ctx.clearTimer` (contained throws, cleared on shutdown). Tick only while something animates: 80 ms for a spinner (derive the glyph from the clock with `spinnerGlyph()` so it stays in phase with omp's), 250-1000 ms for elapsed text, none when idle.
- Keep **row count constant** between ticks. Fixed-width numeric fields avoid layout shifts. `OutputPane` row count changes with width (hint wraps), so pin height yourself if needed.
- `ctx.getContextUsage()`, model, cwd: refresh on `turn_end` / `agent_start|end`, not in `render`.

**Detail level pattern** (`off | minimal | compact | full`): `off` = remove the widget; `minimal` = 1 row; `compact` = titled rule + current row; `full` = rule + every row. Cycle with a wrapping helper and expose `/name [level|above|below]`. Detail changes call `touch()`, not `setWidget`. Show an explicit empty state (`(no items)`), never a blank widget.

**`setStatus` specifics**: one row per key, sorted by key, truncated to width, 7-bit SGR colors kept, everything else stripped; `undefined` clears. If the user adds the `status` segment to their status-line config the text is joined with the dot separator in accent color (SGR stripped).

## Native look cheat sheet
- Header: ` bold-accent Label ` + `borderMuted` rule fill + ` dim hint ` (`titledRule`).
- Join facts with `theme.fg("dim", theme.sep.dot)`; colors: success = done/clean, warning = running/dirty, error = failed, muted/dim = inactive.
- Status glyph + colored text always together (never color alone).
- Notices: inverse severity block (`MessageNoticeComponent`), boxes: `theme.boxRound` (`OverlayPanel`, `renderOutputBlock`).
- Hints: `rawKeyHint(["up","down"],"navigate")`, `keyHint("tui.select.confirm","select")` (user keymap aware).
Full table: `references/chrome-catalogue.md`.

## Gotchas
1. `setFooter`/`setHeader` compile and silently do nothing (`extension-ui-controller.ts:194-195`). Online docs still list them. Do not ship code that depends on them. Open upstream gaps: `belowStatusline` placement (#11100), extension status-line segments (#13582), mouse routing to widgets (#15370).
2. Re-calling `setWidget` per update = rebuild + reorder + dead timers. Install once.
3. Widgets vanish on new/switch session. Re-install on `session_start` and `session_switch`.
4. `createLiveBoard` (chrome/live-board) writes raw cursor codes to stdout: CLI scripts only, never in the TUI.
5. `setWorkingMessage` is overwritten by core on tool intents; `setStatus` text is not wrapped (keep short, short keys).
6. Imports: `@oh-my-pi/pi-tui/chrome`, `/render`, `/status-line`, `/theme` and deep files (`/chrome/format`, `/chrome/status-notice`, `/chrome/qrcode`, `/components/loader`) all resolve inside real omp to the host instance. Some chrome exports (`ChatBlock`, `TranscriptContainer`, `compositeLineAt`, `StatusLineComponent`) need host objects: not for extensions.
7. `registerComposerShape` rows must be exactly `ctx.width` cells; the user selects the shape in Settings (no programmatic select found).

## Additional resources
- `references/surfaces.md`: every persistent surface with file:line, key semantics, layout order, cadence and repaint API.
- `references/chrome-catalogue.md`: `chrome/*`, `render/*`, `status-line` exports with import path, signature, use, native-look recipes.
- `references/status-line.md`: segment anatomy, presets, separators, overflow policy, how hook statuses appear.
- `references/rendered-samples.md`: headless renders at 120/80/40 plus width observations.
- `examples/lib/widget-kit.ts`: `CachedWidget`, `titledRule`, `dotJoin`, `fit`, `spinnerGlyph`.
- `examples/status-bar-widget.ts`: detail levels + placement + `setStatus`.
- `examples/live-progress-widget.ts`: timer-driven flicker-free progress (`createProgress`).
- `examples/header-footer-bars.ts`: native-look header/footer from widgets.
- `examples/segment-track-strip.ts`: chip track + breadcrumb with width fallback.
- `examples/toast-notice.ts`: self-dismissing severity toast.
- `examples/composer-shape.ts`: custom composer frame.
- `scripts/render-catalogue.ts`, `scripts/status-segments.ts`: run with `bun` in a dir where `@oh-my-pi/pi-tui` resolves (an extension dir with it installed); print every block at 120/80/40. For previewing your own widget see `omp-tui-preview`.
Typecheck any example: `bash <sandbox>/check.sh file.ts` (resolves `@oh-my-pi/*` to the installed 18.12.2).
