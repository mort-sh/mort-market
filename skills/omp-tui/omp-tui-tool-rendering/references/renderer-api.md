# Renderer API: contract, lifecycle, cache rules

Verified against `@oh-my-pi/*` 18.12.2. Paths: `types.d.ts` = `pi-coding-agent/dist/types/extensibility/extensions/types.d.ts`;
`pi-tui/src/...` and `pi-coding-agent/src/...` as named.

## 1. Extension-facing signatures

| API | Signature | Source |
|---|---|---|
| `ToolDefinition.renderCall` | `(args: Static<P>, options: ToolRenderResultOptions, theme: Theme) => Component` | types.d.ts:702 |
| `ToolDefinition.renderResult` | `(result: AgentToolResult<D>, options: ToolRenderResultOptions, theme: Theme, args?: Static<P>) => Component` | types.d.ts:704 |
| `ToolDefinition.describeCall / describeResult` | semantic views for TSP/"native" terminals (`NativeToolView`) | types.d.ts:706-708, pi-tui/src/tools/renderer.ts:123 |
| `ToolRenderResultOptions` | types: `{ expanded: boolean; isPartial: boolean; spinnerFrame?: number }`; the runtime object also carries `argsComplete`, `executionStarted`, `renderContext` | types.d.ts:626, pi-tui/src/tools/renderer.ts:12 |
| `pi.registerMessageRenderer(customType, fn)` | `fn(message: CustomMessage<T>, options: {expanded}, theme) => Component \| undefined` | types.d.ts:1285, pi-tui/src/chat/extension-types.ts:15 |
| `pi.registerAssistantThinkingRenderer(fn)` | `fn({contentIndex, thinkingIndex, text, requestRender}, theme) => Component \| undefined`, drawn under thinking blocks | types.d.ts:1287, extension-types.ts:21-31, examples/extensions/thinking-note.ts |
| `pi.sendMessage(msg, {triggerTurn?, deliverAs?})` | `msg: string \| {customType?, content?, display?, details?, attribution?}` | types.d.ts:1311, pi-tui/src/chat/messages.ts:42 |
| `execute(toolCallId, params, signal, onUpdate, ctx)` | `onUpdate(partial: AgentToolResult<D>)` streams partial results | types.d.ts:692, extensions/wrapper.ts:124 |
| `Theme`, `ThemeColor`, `ToolRenderResultOptions`, `MessageRenderer` | all importable as types from `@oh-my-pi/pi-coding-agent` (typechecked) | |

### `execute` argument order (important)

`registerTool` = `(toolCallId, params, signal, onUpdate, ctx)` (`extensions/wrapper.ts:124`,
`pi-agent-core/src/agent-loop.ts:3633`). The legacy CustomToolFactory path is
`(toolCallId, params, onUpdate, ctx, signal)` (`custom-tools/wrapper.ts:39`). The shipped
`examples/extensions/hello.ts`, `api-demo.ts` and the examples README declare the custom-tool order on a
`registerTool` call; they work only because they never touch those arguments. Use the types.d.ts order.

Not present in 18.12.2 (grep of `src/` and `types.d.ts`): `registerEntryRenderer`, `setWorkingIndicator`.
The official examples (`hello`, `tools`, `pirate`, `plan-mode`, `thinking-note`) contain NO tool
`renderCall/renderResult` and NO `registerMessageRenderer` demo; `plan-mode.ts` only calls `sendMessage` with
`display: true` and no renderer (default Markdown card). Only `custom-tools/README.md` shows a 5-line renderCall.

## 2. When and how often the renderers run

Owner: `ToolExecutionComponent` (`pi-tui/src/chat/tool-execution.ts`). Extension tools reach it as a
`RegisteredToolAdapter` (`extensions/wrapper.ts:92-107`) that copies every own key of your definition
(`extensibility/tool-proxy.ts`), so extra runtime keys such as `mergeCallAndResult` pass through.

1. **Rebuild trigger.** `#updateDisplay` (line 1292) builds a key from `resultVersion | expanded | isPartial |
   argsComplete | executionStarted | spinnerFrame | showImages | themeEpoch | displayInputVersion | imageProtocol | ...`.
   Only a changed key calls `#rebuildDisplay` (line 1423), which calls `renderCall` and `renderResult` AGAIN and
   mounts brand-new components. Triggers: each streamed args delta (`updateArgs`, line 536), `setArgsComplete`,
   `setExecutionStarted`, each `onUpdate` (`updateResult(partial)`), the final result, `setExpanded`
   (Ctrl+O), theme change (`ui.invalidate()` at interactive-mode.ts:2523-2539).
2. **Width changes do NOT call the renderers.** The mounted component's `render(width)` is simply called again at
   the live width. All width logic belongs in `render(width)` (or in a `framedToolCard` builder / section
   callback), never in `renderResult` itself.
3. **`options` is one shared mutable object** (`#renderState`, line 470): same reference on every call, mutated
   before each rebuild (verified). Reading `options.expanded` lazily inside `render()` sees live state; captured
   primitives are snapshots (fine, because a rebuild follows every change).
4. **Invocation counts observed headlessly** (`scripts/preview-tool-render.ts`): one tool lifecycle with a few
   partial results = ~4-9 `renderCall` and 2-5 `renderResult` invocations. Keep them pure and cheap; do heavy work
   lazily inside `render()` or cache by content (`createCachedComponent`).
5. **Order inside the card** (custom tools, `tool-execution.ts:1455-1546`): `renderCall` component (skipped when
   `mergeCallAndResult` AND a result exists), then `renderResult` component (only when a result exists), then images
   from result content / `details.images`. All sit in `Box(paddingX 1, paddingY 1)` tinted `toolPendingBg`
   (partial) / `toolSuccessBg` / `toolErrorBg` (`isError`). If any child is a framed component
   (`isFramedBlockComponent`, set by `framedToolCard`) the Box drops padding and tint (line 1543).
6. **Pending state.** Before the first result only `renderCall` runs. If it is missing the host draws the tool
   `label` in `toolTitle`; if it returns `undefined`, nothing is drawn (verified).
7. **Partial results.** `onUpdate` -> `tool_execution_update` -> `updateResult(result, true)`
   (`event-controller.ts:2002-2023`) -> `renderResult(..., {isPartial: true})`. With `mergeCallAndResult` the call
   component disappears at the FIRST partial, so the partial `renderResult` must draw its own header.
8. **Streaming args.** While the model writes the tool call, `renderCall(args)` receives incrementally parsed,
   possibly incomplete args plus a `__partialJson` string (`tool-args-reveal.ts:386-440`, initial
   `{__partialJson: ""}`). Every field may be `undefined`. Raw partial JSON is exposed for tools that define
   `renderCall` (`event-controller.ts:144-149`).
9. **Shape of `result`.** `{content, details, isError}`. A thrown `execute` becomes
   `{content:[{text: e.message}], details: {}, isError: true}` (`agent-loop.ts:3662`); aborted/skipped calls carry
   synthetic `details` (`{__synthetic: true, source: ...}`, agent-loop.ts:3960); a non-throwing failure is
   `return {content, details, isError: true}`. `details` is therefore NOT guaranteed to match your type: guard it.
10. **Details are sanitized before `renderResult`** (`sanitizeTextDeep`, line 640): ANSI escapes are stripped from
    every string, `\r` removed (verified: `"\x1b[31mred\x1b[0m\ttab\r\nnl"` -> `"red\ttab\nnl"`). Do not smuggle
    pre-coloured strings through `details`; colour in the renderer. `details` is persisted in the session file.
11. **Failure isolation.** A throw inside `renderCall`/`renderResult`, or inside the returned component's
    `render()` (`SafeToolRendererComponent`, line 129), falls back to the tool label / raw text output and logs
    `Tool renderer failed` once (verified). `renderResult` returning `undefined` hides the result entirely
    (verified): return a Text if unsure.
12. **Expansion is global.** Ctrl+O -> `setToolsExpanded` (input-controller.ts:2762) -> `setExpanded` on every live
    block. Blocks already committed to terminal scrollback keep their old presentation (comment at line 2769), so a
    card must look right collapsed and must not rely on the user expanding it. There is no per-card toggle, focus or
    key handling in transcript cards.
13. **Viewport pressure.** When the transcript allocates < 3 rows to an active block and the card is taller, the
    host swaps it for a 1-2 row summary (`#renderCompact`, line 1359: `label · detail`, where detail is the first
    string among `args.command|path|input`). Keep live (partial) cards short and constant in height.
14. **Spinner.** Extension tools never receive an animated `spinnerFrame`: `#updateSpinnerAnimation`
    (tool-execution.ts:~706-760) only schedules ticks for registry renderers (`animatedPendingPreview` /
    `animatedPartialResult`) and write/edit arg streaming. `options.spinnerFrame` stays `undefined`; animate by
    changing a counter in the partial `details` (`examples/streaming-progress-tool.ts`).
15. **Theme proxy.** The `options` passed to `renderCall` also answers the `Theme` API (`options.fg(...)`) for
    upstream-pi renderers declared `renderCall(args, theme, context)` (`extensions/wrapper.ts:45-57`); `renderResult`
    gets a plain `{expanded,isPartial,spinnerFrame}` copy (wrapper.ts:101-107). New code: use the third argument.
16. **Native (TSP/Tern) terminals.** When `isNativeRendering()` the transcript calls `describeCall/describeResult`
    (tool-execution.ts:1177-1215); a tool without them gets the generic card (args summary + text/JSON tree), not
    your `renderCall/renderResult`. Add `describeCall/describeResult` returning a `NativeToolView` (types.d.ts:706)
    if that matters. Runtime UNVERIFIED (types and dispatch code read only).
17. **mergeCallAndResult** is read from the tool object (`tool-execution.ts:1457`) but is missing from
    `ToolDefinition`. `examples/_kit.ts:registerMergedTool` adds it without fighting the types. Also read from the
    tool object: `forceResultViewportRepaintOnSettle`, `forceFirstResultViewportRepaint` (`#rendererFlag`, ~line
    1300). `inline`, `animated*`, `activitySummary`, `figure` are read from the built-in registry only, so they do
    nothing for extension tools.

## 3. Component contract recap (`pi-tui/src/tui.ts:246-345`)

`render(width): readonly string[]` - every row must be <= width columns. Return the SAME array reference while
content is unchanged and a NEW array when it changed (containers memoize on reference equality; mutating a returned
array in place is a bug unless you implement `RenderStablePrefix`). Optional: `invalidate()` (theme change),
`releaseRenderCaches()` (drop memo only), `dispose()` (timers), `setIgnoreTight`. Use `createCachedComponent`
(`render/render-utils.ts:1123`) or `framedToolCard` to get this for free.

## 4. Custom messages

- Dispatch: `pi-coding-agent/src/modes/utils/ui-helpers.ts:304-372`. `message.display === false` -> not drawn.
  Reserved `customType`s are handled by the host BEFORE extension renderers and cannot be overridden:
  `async-result`, `lsp-late-diagnostic`, launch-completion, `collab-prompt`, `skill-prompt`, `irc:*`, `advisor`,
  `background-tan-dispatch`, handoff summaries.
- Host class: `CustomMessageComponent` (`pi-tui/src/chat/custom-message.ts:10`) -> `FramedMessageComponent`
  (`pi-tui/src/chrome/message-frame.ts:60`). `#rebuild` (line 139) calls your renderer with
  `(message, {expanded}, theme)` on construction, `setExpanded` and `invalidate` (theme change). If it returns
  `undefined` or throws, the host draws the default card: rounded `borderMuted` box, `customMessageBg`, header
  `<icon> <customType>` in `customMessageLabel`, body = Markdown of `content` (package icon for `custom`, hook glyph
  for legacy `hookMessage`).
- Your component is mounted directly: NO background, border or padding is added. Replicate the default card with
  `new Box(1, 1, t => theme.bg("customMessageBg", t), {chars: theme.boxRound, color: t => theme.fg("borderMuted", t)})`.
- The previous custom component is `dispose()`d when a different one is returned: return fresh instances.
- `content` is sent to the model (custom messages convert to LLM context, `session/messages.ts:1126`); keep it one
  short line and put the rich payload in `details` (persisted, replayed on resume, may be absent in old sessions).
- `sendMessage` delivery (types.d.ts:1295-1311, `session/agent-session.ts:9115+`): idle + `display: true` renders
  at once even with `triggerTurn: false`; while streaming it is queued (`steer`/`followUp`); `nextTurn` stays hidden
  until consumed.
- `pi.appendEntry(customType, data)` persists state (`SessionManager.appendCustomEntry`); it is not a
  `CustomMessage` and does not go through message renderers.
