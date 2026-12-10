# Verified host behaviour (what omp 18.12.2 actually does with your UI)

Everything here was read in source. Paths are relative to `@oh-my-pi/<pkg>` under
`<bun global dir>/node_modules/@oh-my-pi/`. `CA` = `pi-coding-agent/src/modes/controllers/extension-ui-controller.ts`.

## Widgets (`ctx.ui.setWidget(key, content, { placement })`)

| Fact | Source |
|---|---|
| `content` = `string[]` (hard cap 10 lines, then a muted `... (widget truncated)` row) or a factory `(tui, theme) => component`. Use the factory for anything that can exceed 10 rows. | `CA:50, 400-413` |
| The factory receives the host `TUI` (so `tui.requestRender()` and `tui.terminal.rows/columns` work) and the module-level `theme`. | `CA:414` (`content(this.ctx.ui, theme)`) |
| Calling `setWidget` with an existing key removes the old entry from BOTH placements and calls its `dispose()` BEFORE creating the new one. Moving above<->below is just another `setWidget`. | `CA:379-399` |
| `content === undefined` removes and disposes. | `CA:384-386` |
| Above-editor widgets get a leading 1-row spacer; below-editor widgets do not. Add your own blank first row when `placement` is `belowEditor`. | `CA:417-419` (`spacerWhenEmpty`, `leadingSpacer` args) |
| **`/new` and `/resume` wipe every widget (calling `dispose()`) and fire `session_switch`; `session_start` is NOT fired again.** Re-apply widgets in a `session_switch` handler. | wipe: `CA:276, 337, 507, 565`, `CA:1371-1380`; events: `pi-coding-agent/src/session/agent-session.ts:10276, 10398, 11953`; `session_start` emitters: `CA:362-365`, `modes/runtime-init.ts:212` |
| `ExtensionUiComponent` = `Component & { dispose?() }`; `dispose` is the place to drop timers/refs. | `pi-tui/src/chat/extension-types.ts:5-7` |
| `setStatus(key, text)` goes to the footer status line; text may carry 7-bit SGR colour (`theme.fg(...)`), other escapes are stripped; the row is truncated to width. | `pi-tui/src/chrome/shared.ts:26`, `pi-tui/src/status-line/component.ts:3877` |

## Render contract (`pi-tui/src/tui.ts:246-262`)

`render(width)` returns `readonly string[]`. If nothing changed a component MAY return the same array reference (the engine
uses reference equality to skip repaint work); if something changed it MUST return a new array. Returning a fresh array every
call is always safe, just not minimal. Never mutate a returned array. Every row must be `<= width` cells (`visibleWidth`), or the
terminal wraps and the layout breaks.

## `ctx.ui.custom(factory, options)` (`CA:1277-1357`)

- `factory(tui, theme, keybindings, done)`; `done(value)` resolves the promise, calls `component.dispose()` and restores focus (`:1295-1306`).
- `keybindings` is `KeybindingsManager.inMemory()` (`:1287`): defaults, not necessarily the user's remaps. Use `matchesKey`, `rawKeyHint`, or `getKeybindings()` from pi-tui for matching and hints. (Whether `getKeybindings()` reflects user remaps in an extension: UNVERIFIED.)
- Without `overlay`: the component REPLACES the editor area (editor text saved and restored) and takes focus (`:1349-1353`). With `overlay: true`: `tui.showOverlay(component, overlayOptions)`; default options are `{ anchor: "bottom-center", width: "100%", maxHeight: "100%", margin: 0 }` (`:1337-1345`). `showOverlay` focuses the overlay (`pi-tui/src/tui.ts:1293-1300`).
- `OverlayOptions` (`pi-tui/src/tui.ts:453-503`): `width` (n | "NN%"), `minWidth`, `maxHeight`, `anchor`, `offsetX/Y`, `row/col`, `margin`, `visible(termW, termH)`, `fullscreen`, `mouseTracking`. `maxHeight` only clips: the component must size its own body from `tui.terminal.rows`.
- In print/RPC/JSON modes `custom` is a no-op that resolves `undefined` (`pi-coding-agent/src/extensibility/extensions/runner.ts:473`): guard with `ctx.hasUI && ctx.mode === "tui"` and provide a `notify`/`select` fallback.
- After `handleInput` call `tui.requestRender()` (the official `tools.ts` does).

## Tool cards (`pi-tui/src/chat/tool-execution.ts`)

- For a tool with `renderCall`/`renderResult` the host builds a Box, renders `renderCall(args, renderState, theme)` (`:1476`), then `renderResult(result, renderState, theme, args)` (`:1507`), and wraps both with padding 1 and a background tinted by state: `toolPendingBg` while partial, `toolErrorBg` on error, else `toolSuccessBg` (`:1443-1445, 1543-1545`).
- Therefore renderers must NOT draw their own frame/background/padding. (Only a "framed block" component opts out of the host padding: `:1543`; built-in `task` does.)
- `renderState` = `{ expanded, isPartial, spinnerFrame? }` (`ToolRenderResultOptions`, `types.d.ts:626-633`). `args` may be partial while the model is still streaming the call.
- A renderer that throws is caught (`SafeToolRendererComponent`, `:1479, 1519`) and replaced by the tool name / raw text output; fix the bug, do not rely on the fallback.
- Missing `renderCall` -> tool label in bold `toolTitle`; missing `renderResult` -> raw text in `toolOutput` colour (`:1493-1496, 1535-1539`).

## Timers and shutdown

- `ctx.setInterval/setTimeout/clearTimer` (`types.d.ts:536-552`, impl `extensions/managed-timers.ts:22`): throws are contained, handles are unref'd, all cleared when the session shuts down (`runner.ts:447-458`: `finally { clearManagedTimers() }`, which runs even if no `session_shutdown` handler exists).
- `session_shutdown` handlers have their own time cap (`runner.ts:149-167`): keep them short.
- Widget `dispose()` runs on replace/remove/wipe; stop widget-owned timers there AND in `session_shutdown`.

## Module identity (why theme/keybinding imports work)

Imports of `@oh-my-pi/{pi-agent-core,pi-ai,pi-catalog,pi-coding-agent,pi-natives,pi-tui,pi-utils}` (also the `@mariozechner` / `@earendil-works` aliases and subpaths) inside an extension are rewritten to the host's in-process modules
(`pi-coding-agent/src/extensibility/plugins/legacy-pi-compat.ts:810-823`, `993-1044`). So `getSelectListTheme()`, `getSettingsListTheme()`, the global `theme` and
`getKeybindings()` are the live host instances, and the versions in your `devDependencies` only serve typechecking. Helpers still
guard against an undefined global theme (`pi-tui/src/theme/tui-adapters.ts:321-340, 384-405`) and fall back to unstyled output:
if you ever see plain text in an overlay, suspect a duplicated module graph.

## Completions

`getArgumentCompletions(argumentPrefix)` gets the text after the command name. Native convention (`pi-coding-agent/src/slash-commands/builtin-completions.ts:38-55, 130-170`): return `null` (not `[]`) when
nothing matches; `value` is the FULL replacement text with a trailing space (`"detail "`, then `"detail full "`), `label` is what is shown,
`description` is optional; once a space is present, switch to second-level values.

## Dialog and message APIs worth knowing before building your own

| Need | Use |
|---|---|
| Pick one string | `ctx.ui.select(title, options, { initialIndex, helpText })` |
| Yes/no | `ctx.ui.confirm(title, message)` |
| One line of text | `ctx.ui.input(title, placeholder)` |
| Multi-line text | `ctx.ui.editor(title, prefill)` |
| Several typed questions | `ctx.ui.askDialog?.(questions)` (optional on the interface; check) |
| Tool approval prompt | `ctx.ui.approve?.(...)` |
| Spinner while awaiting an LLM | `BorderedLoader` (`@oh-my-pi/pi-coding-agent`) in `custom()`: `loader.signal`, `loader.onAbort`; see `examples/hooks/qna.ts:73-107` |
| Transcript message with your own look | `pi.registerMessageRenderer(customType, (message, { expanded }, theme) => Component \| undefined)` + `pi.sendMessage({ customType, content, display: true, details })` |
| Steer the agent without interrupting a tool batch | `pi.sendMessage(msg, { triggerTurn: false, deliverAs: "aside" })` |
| Message that starts a turn | `pi.sendUserMessage(text)`; if the agent is busy add `{ deliverAs: "followUp" }` (on an idle session a followUp never starts a turn) |

All types: `pi-coding-agent/dist/types/extensibility/extensions/types.d.ts` (`ExtensionUIContext` `:141`, `ExtensionCustomOptions` `:116`, `ToolDefinition` `:652`).

## Tooling facts

- `check.sh`-style typechecking with a `paths: { "@oh-my-pi/*": ... }` mapping cannot resolve package SUBPATHS that rely on the `exports` map (e.g. `@oh-my-pi/pi-tui/chrome`). They work in a real project with `node_modules` and at runtime. The templates therefore import from package roots only (`@oh-my-pi/pi-tui`, `@oh-my-pi/pi-coding-agent`, `@oh-my-pi/pi-utils`, `@oh-my-pi/pi-ai`).
- `pi-coding-agent` re-exports `DynamicBorder`, `BorderedLoader`, `keyHint`, `rawKeyHint`, `appKeyHint`, `editorKey`, `CountdownTimer` (via `src/modes/components/index.ts`). `OverlayPanel` (the rounded overlay box) is only in the `chrome` subpath; the templates' `Frame` class reproduces it with `theme.boxRound`.
- `renderProgressBar`, `ProgressBar`, `SelectList`, `SettingsList`, `scrollOffsetForRow`, `viewportRange`, `matchesKey`, `extractPrintableText`, `wrapTextWithAnsi`, `truncateToWidth`, `visibleWidth` are root exports of `@oh-my-pi/pi-tui`.
- The real loader can be driven without the TUI: `loadExtensions(paths, cwd)` from `@oh-my-pi/pi-coding-agent` returns `{ extensions, errors }` (`scripts/load-real.ts`).
