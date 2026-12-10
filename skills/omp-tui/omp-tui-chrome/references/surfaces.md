# Persistent UI surfaces for extensions (surface-by-surface)

Verified against `@oh-my-pi/pi-coding-agent` + `@oh-my-pi/pi-tui` **18.12.2**. Paths are relative to each package
(`pi-coding-agent/src/...`, `pi-tui/src/...`). `types.d.ts` = `pi-coding-agent/dist/types/extensibility/extensions/types.d.ts`.
`UNVERIFIED` marks anything not confirmed in source or by running omp.

All surfaces hang off `ctx.ui` (`ExtensionUIContext`, `types.d.ts:141`). In print/RPC/headless runs `ctx.hasUI` is false or
the host ignores the call; guard TUI-only calls with `ctx.hasUI && ctx.mode === "tui"` (`ExtensionContext.mode`, `types.d.ts:~461`).

## Capability matrix

| Surface | API | Interactive TUI | RPC | ACP / print |
|---|---|---|---|---|
| Widget block above/below editor | `setWidget(key, string[] \| factory \| undefined, {placement})` `types.d.ts:172` | yes | **string[] and removal only**; factories ignored (`modes/rpc/rpc-mode.ts:1508-1521`) | inert |
| Status text in omp's status line | `setStatus(key, text \| undefined)` `:168` | yes | yes (event) | inert |
| Working message (spinner row text) | `setWorkingMessage(msg?)` `:170` | yes | no-op | no-op |
| Terminal title | `setTitle(title)` `:178` | yes | only when `PI_RPC_EMIT_TITLE=1` | inert |
| Custom footer | `setFooter(factory)` `:174` | **EMPTY STUB** | stub | stub |
| Custom header | `setHeader(factory)` `:176` | **EMPTY STUB** | stub | stub |
| Custom editor | `setEditorComponent(factory)` `:210` | yes (must return a `CustomEditor` subclass) | no | no |
| Composer shape (input frame) | `pi.registerComposerShape(def)` `types.d.ts:1294` | yes | n/a | n/a |
| Overlay / modal | `custom(factory, {overlay})` | yes | no | no |
| Transient message | `notify(msg, level)` | yes | yes | logged |

### `setFooter` / `setHeader` are no-ops (do not use them)
`modes/controllers/extension-ui-controller.ts:194-195` (`setFooter: () => {}`, `setHeader: () => {}`); same stubs at
`extensibility/extensions/runner.ts:470-471`, `modes/rpc/rpc-mode.ts:1523-1529`, `modes/acp/acp-agent.ts:580-581`,
`session/agent-session.ts:652-653`. omp docs (`docs/extensions.md` "Current no-op methods") confirm. The type signature
and some online docs still advertise them (tracked upstream as issue #13473). The footer/status bar and the startup
header (welcome/changelog) are owned by the host: `Composer.updateWelcome` / `setHeaderExtras`
(`modes/interactive-mode.ts:2169-2190`) have no extension entry point. There is **no welcome/startup surface for extensions**.
Substitutes: header-like = `setWidget(aboveEditor)`, footer-like = `setWidget(belowEditor)` + `setStatus`.
Example: `examples/header-footer-bars.ts`.

Other upstream gaps (from the online notes, not re-verified here): no `belowStatusline` widget placement (#11100),
no extension-contributed status-line segments (#13582), no mouse routing to widgets (#15370).

## `setWidget`

```ts
ctx.ui.setWidget(key: string, content: string[] | ((tui: TUI, theme: Theme) => Component & {dispose?(): void}) | undefined,
                 options?: { placement?: "aboveEditor" | "belowEditor" }): void
```
Implementation: `setHookWidget`, `modes/controllers/extension-ui-controller.ts:379-392`.

**Key semantics**
- One widget per `key` per extension process-wide namespace (keys are global to the host, not per extension: prefix yours, e.g. `"myext:bar"`).
- Every call first removes the key from BOTH placement maps (`:381-382`, disposing the old component), then re-adds. Consequences:
  1. Re-calling `setWidget` with a factory rebuilds the component (timers die, state resets) and **moves the widget to the end of its group** (Map insertion order).
  2. Changing `placement` for a key is just another `setWidget` call.
  3. `undefined` removes + disposes. Always clear with `setWidget(key, undefined)`, never an empty array (an empty array still reserves a spacer).
- Widgets of one placement stack in insertion order, top to bottom.
- `dispose()` is called on replace, removal and session change; stop timers there.
- All widgets are cleared on `newSession`, `switchSession` (and fork/resume paths): `clearHookWidgets`, `extension-ui-controller.ts:1371-1381`, called at `:276,337,507,565`. Re-install on `session_start` **and** `session_switch`.

**`string[]` form** (`#createHookWidget`, `:400-415`): the first `MAX_WIDGET_LINES = 10` (`:50`) entries are each wrapped in
`new Text(line, 1, 0)` (paddingX 1); if there are more, a `theme.fg("muted", "... (widget truncated)")` row is appended.
**The ~10-line cap claim is confirmed.** It counts source lines (a long line still word-wraps into several rows). The array
is a one-shot snapshot (static; to animate re-call `setWidget`, which rebuilds). The theme is captured at call time.

**Factory form** (`:411`): `content(this.ctx.ui, theme)`; `this.ctx.ui` is the **real `TUI`** (so `tui.requestRender()` works)
and `theme` is the module-global theme at the time of the call. The returned component is mounted as-is: no line cap, rendered
at the live viewport width every frame, receives `invalidate()` when the theme changes. **The captured `theme` argument goes
stale after a theme switch** (a switch assigns a new `Theme` instance, `pi-tui/src/theme/theme.ts:116-123`). Read the theme live instead:
`import { theme } from "@oh-my-pi/pi-tui/theme"` (live ESM binding; probe in a real omp run: `theme === ctx.ui.theme`), or `ctx.ui.theme`.
Widgets are not focusable and get no `handleInput` (UNVERIFIED for mouse; PR #15370 open): use commands/shortcuts for interaction.

**Placement and layout** (`modes/interactive-mode.ts:1919-1921`, `:2214-2218`)
Root order (top -> bottom): transcript, pending messages, todo HUD, subagent HUD, btw/report/omfg/cleanse panels, error banner,
model-cycle, deferred command, progress HUD, **working/status container** (`statusContainer`), attachment chips,
**`hookWidgetContainerAbove`**, **editor**, **`hookWidgetContainerBelow`**, then the status-line host (omp status bar + `setStatus` rows).
- `aboveEditor` (default): `#renderHookWidgetContainer(..., spacerWhenEmpty=true, leadingSpacer=true)` (`:417-445`) adds `Spacer(1)` before the widgets; with no widgets an `EditorTopGap` keeps the standard gap. So an above-widget already gets one blank row of breathing room.
- `belowEditor`: no spacer; the block sits directly under the prompt and above omp's status bar. Add your own `""` first row if you want air (worktrunk does).
- Both containers are always mounted; a widget that renders zero rows costs nothing.

## `setStatus`

`setStatus(key, text | undefined)` -> `statusLine.setHookStatus` (`extension-ui-controller.ts:627`, `pi-tui/src/status-line/component.ts:1237-1248`).
- Entries live in a `Map<key,text>`, **sorted by key with `localeCompare`**; `undefined` deletes; identical text is a no-op.
- Rendering (`component.ts:3866-3880`): after the (optional) bottom bar, **one row per key**, `truncateToWidth(sanitizeHookStatusText(text), width)`. `sanitizeHookStatusText` (`chrome/shared.ts:26`) keeps **7-bit SGR colors** (so `theme.fg(...)` works), strips every other escape, newlines and tabs, collapses space runs, trims. No wrapping: keep it short.
- If the user lists the `status` segment in their status-line config, hook statuses are instead joined with `theme.sep.dot` into that segment, **SGR stripped, forced accent color** (`status-line/segments.ts:261-287`); whether the plain rows are then suppressed is UNVERIFIED (only the native/Tern path checks `!segments.includes("status")`, `component.ts:3676`).
- Settings: `statusLine.showHookStatus` (default true) hides them entirely.
- This is the **only** way an extension gets text "into" the status line. Custom segments/renderers are not supported (see `status-line.md`).
- Repaint is requested for you (`this.ctx.ui.requestRender()` after the set).

## `setWorkingMessage`

`setWorkingMessage(msg?)` -> `InteractiveMode.setWorkingMessage` (`modes/interactive-mode.ts:7811-7828`): updates the loader row text (`Working…` default).
No arg restores the default. If no loader exists yet the message is held as `#pendingWorkingMessage` and applied when the loader appears (`:7830`); it is dropped on cancelled submissions (`:3402,3440`).
**Core overwrites it**: tool `intent` strings call `setWorkingMessage` too (`modes/controllers/event-controller.ts:772-778,1667,1886`), so an extension message lasts only until the next intent. Set it from `tool_execution_start` / `turn_start` handlers if it must stick; never rely on it persisting.

## `setTitle`

`setTitle(title)` -> `setExtensionTerminalTitle` (`utils/title-generator.ts:746-755`): stores an override that wins over omp's generated title and re-emits; a title that sanitizes to empty **releases** the override (omp's title returns). Clear with `setTitle("")`.

## Composer (input frame) shapes

`pi.registerComposerShape({ label, description?, style: ComposerStyle })` (`types.d.ts:1294`). Host side: `ExtensionUiController.#syncExtensionComposerShapes` (`extension-ui-controller.ts:136-141,216`) installs each definition via `installExtensionComposerShape` (`pi-tui/src/overlays/composer-shape-registry.ts`), which calls `registerComposerStyle` (`pi-tui/src/components/composer/registry.ts`, throws on duplicate/built-in ids). The user selects it in /settings -> Appearance -> Composer Shape; unavailable ids fall back to `box`.
Built-ins (`components/composer/*.ts`, ids in `types.ts`): `box band claude pi borderless rule field rail`.
Contract (`composer/types.ts`): `sideBorders`, `verticalChrome 0|1|2`, `statusAttachment "top-border"|"top-band"|"top-rule-chip"|"none"`, `bottomBar "none"|"left"|"full"`, `bottomBarGap`, `defaultPromptGutter`, `defaultPaddingX()`, `sideChromeWidth()`, `renderTop/renderRow/renderBottom(ctx)`. `ctx` carries `width, paddingX, borderColor, accentColor, surfaceColor, box (theme.boxRound), topBorder?` and for rows `text, pad, gutter, isLastRow, cursorOverflow, imeSafeCursorTail, scrollbarThumb`. Every row must be exactly `ctx.width` cells. Helper: `renderTopRule(ctx)` (exported from `@oh-my-pi/pi-tui`, `composer/rule.ts`). Example: `examples/composer-shape.ts`. Selecting it programmatically: UNVERIFIED (no API found).
Editor *behaviour* (keys, text) is a different thing: `setEditorComponent` (see `omp-tui-interactive`).

## Welcome / startup / editor decorations

- Welcome intro, changelog block and config warnings are host-only (`composer.updateWelcome`, `setHeaderExtras`, `interactive-mode.ts:2169-2190`). No extension API.
- Attachment chips, prompt gutter, scrollbar, top-gap: host/composer-owned.
- Per-turn "label above the prompt" -> use an `aboveEditor` widget; "label in the prompt frame" -> composer shape `topBorder` chip is status-line content, not extension content.

## Update cadence and the repaint API

- Repaint API: `tui.requestRender(force = false)` (`pi-tui/src/tui.ts:2748`); the factory's first argument IS the TUI. Also `tui.scheduleAfter(ms, cb)` -> `RenderTimer` with `cancel()` (`:2765`, auto no-op after stop) and `tui.requestComponentRender(component)` (`:2792`, currently identical to `requestRender()`).
- Coalescing: a request while one is pending is dropped (`#requestOrdinaryRender`, `tui.ts:2798-2802`); frames are spaced >= `1000/30` ms (`:942,2865`) plus an adaptive backpressure floor of 2x the last frame cost (`:2872`). Spamming `requestRender` is safe; each frame still re-renders every mounted component, so keep `render()` cheap.
- Timers: prefer `ctx.setInterval` / `ctx.setTimeout` / `ctx.clearTimer` (`types.d.ts:544-552`): throws are contained and timers are cleared on `session_shutdown`; plain `setInterval` throws are process-fatal.
- Cadences used by omp itself: spinner 80 ms (`SPINNER_ADVANCE_MS`, `components/loader.ts:16`; import from `@oh-my-pi/pi-tui/components/loader`), animated message colorizers 33 ms, clocks/elapsed 1 s.
- Render contract (`tui.ts:204-222`): return the SAME array reference while content is unchanged and a NEW array when it changed. Containers memoize on identity. Never mutate a returned array.
- `invalidate()` is called on theme switches (`interactive-mode.ts:2523-2530` -> `ui.invalidate()`); drop caches there.

## Detail-level pattern (off / minimal / compact / full)

From `worktrunk-extension/src/ui-settings.ts:15-39` and `render.ts:177-227`: keep `detail` and `position` in one small settings object; `off` = `setWidget(key, undefined)`;
`minimal` = one row; `compact` = titled rule + current row(s); `full` = rule + every row; cycle with a wrapping `nextDetail()`; expose through one slash command. Re-`setWidget` only when placement or on/off changes; detail changes only call `touch()`. See `examples/status-bar-widget.ts`.
