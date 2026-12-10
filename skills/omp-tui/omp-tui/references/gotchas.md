# omp TUI gotchas (consolidated, 18.12.2)

Each item was confirmed against source by the sibling skill named in brackets; follow that skill for citations.

## Extension API
- `registerTool` `execute(toolCallId, params, signal, onUpdate, ctx)`. `examples/extensions/hello.ts`, `api-demo.ts` and the examples README use `(id, params, onUpdate, ctx, signal)`, which only works because they ignore those args. [tool-rendering, recipes]
- `registerEntryRenderer` and `setWorkingIndicator` do not exist in 18.12.2. [tool-rendering]
- An inline `z.object(...)` inside `registerTool` collapses `params` to `unknown`; declare the schema as a const first. `mergeCallAndResult` works at runtime but is missing from the `ToolDefinition` type. [tool-rendering]
- `ctx.hasUI` can be true while `custom()` resolves `undefined` (RPC). Gate on `ctx.mode === "tui"`. [overlays]
- `ui.notify(..., "error")` also stops the working spinner and clears pending input. `confirm` with `timeout` resolves Yes on expiry. A `signal` abort rejects the `custom()` promise: auto-close from a timer by calling `done()`. [overlays]
- Hot reload of extension code is unreliable (the `?mtime` cache-bust does not apply to Windows file URLs); restart omp. [preview]
- The examples README lists extensions that are not shipped in the folder. [recipes]

## Persistent surfaces
- `setFooter`/`setHeader`: empty stubs. [chrome]
- `setWidget` `string[]` form: `MAX_WIDGET_LINES = 10` then a "... (widget truncated)" row. Component-factory form is uncapped. Only above-editor widgets get a spacer. [chrome, recipes]
- Re-calling `setWidget(key, ...)` disposes the old component and moves the key to the end of its group. `/new` and `/resume` wipe all widgets (calling `dispose()`) and fire `session_switch`, not `session_start`. Install once, update via `touch()` + `tui.requestRender()`, re-mount on both events. [chrome, recipes]
- Most chrome helpers (`renderStatusLine`, `renderSegmentTrack`) do not clip to width; clip yourself. [chrome]
- Not available: placement `belowStatusline`, extension status-line segments, mouse routing to inline components. [chrome, online-research]

## Overlays and dialogs
- `overlayOptions` replaces the host default (`bottom-center`, `100%`, maxHeight `100%`, margin 0); a partial object loses the anchor. [overlays]
- `custom()`'s `keybindings` argument is `KeybindingsManager.inMemory()` (defaults only); use `getKeybindings()` for user remaps (whether that reflects remaps inside `custom()` is unverified). [overlays, interactive, recipes]
- Mouse reports arrive only in `fullscreen: true` overlays or when the user enables `tui.mouse`. [interactive]
- `select` accepts `disabledIndices`/`inline` at runtime but the public type omits them. [overlays]
- Never reuse a component instance after `done()`; build a new one per `custom()` call. [online-research]

## Input
- `Container` does not forward input; `TUI` sets `focused` only on the focused component. Wrappers must forward `focused` and `setUseTerminalCursor` to child `Input`/`Editor`/`Form`. [interactive]
- `SelectList` accepts typed filter text only when `items.length > maxVisible`; pass `search: "always"` for a real picker. [interactive]
- `TextFormField` clears its error after `onSubmit` returns; throw an `Error` instead of calling `setError()`. [interactive]
- Raw `\n` parses as `enter`; raw `\x08` parses as `ctrl+backspace` under Windows Terminal. `Editor` handles neither Esc nor Ctrl+C. [interactive]

## Layout and components
- `ScrollView` inside `Row`/`Stack`/`SplitPane` renders zero rows without a height budget. [components]
- `KeyValueList` default `minValueWidth` of 1 produced 84 rows at 12 columns; `Row` drops its fixed last child when narrow; `SplitPane` never collapses without `narrowPane`; `Image` text fallback overflows narrow widths. [components]
- `RenderStablePrefix` is only named in a comment; the practical rule is reference-stable arrays. The render contract lives at `pi-tui/src/tui.ts:234-245` (the local KB cites 213-222). [components, preview]

## Theme and text
- Factory and overlay `theme` arguments are snapshots; read `ctx.ui.theme` (or the live import) per render. [theme, chrome]
- `fg("thinkingMax")` throws in `dark` and `dark-monokai` (optional token absent); use `getThinkingBorderColor`. [theme]
- Glyph widths differ per preset (`[ok]` is 4 cells in ascii; some glyphs are empty). `sep.dot` already includes its spaces. `truncateToWidth`'s third argument is the `Ellipsis` enum; a string means `Omit`. [theme]
- `theme.box` does not exist; use `boxSharp`, `boxRound`, `boxDotted`. `theme.red()` (chalk style) is invalid. [preview]

## Tool and message rendering
- `renderCall`/`renderResult` rerun on every state change (args delta, each partial, Ctrl+O, theme change) but **not on resize**; handle width inside `render(width)`. [tool-rendering]
- The host pads and background-tints tool cards, so renderers return plain rows. Extension tools get no animated spinner; carry a tick counter in `details`. A thrown `execute` yields `details: {}`; ANSI is stripped from every string in `details`, so style in the renderer. [tool-rendering, recipes]
- Via `CustomTool`/SDK discovery, `renderResult` loses `args`; prefer `pi.registerTool`. [online-research]

## Tooling
- Bun reads `NODE_PATH` only at startup and `Bun.plugin onResolve` misses nested imports: `preview.ts` re-execs itself with `NODE_PATH`; use `with-node-path.ts` for `bun test`. [preview]
- RPC/headless omp drops component-factory widgets, `setFooter`, `setHeader` and overlays; an unregistered slash command falls through to the LLM, so `omp -p "/cmd"` does not run extension commands. [preview, recipes]
- The shared typechecker used while writing these skills maps `@oh-my-pi/*` to the global 18.12.2 packages; the examples import package roots (except where a skill says otherwise) because subpath imports typecheck only with a `dist/types` mapping. [theme, components, recipes]
