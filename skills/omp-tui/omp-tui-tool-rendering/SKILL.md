---
name: omp-tui-tool-rendering
description: This skill should be used when customising how an omp (oh-my-pi) extension's tool calls, tool results or custom messages look in the transcript - "renderCall", "renderResult", "tool card", "collapsible tool output", "expand hint", "streaming progress in a tool", "table/diff/file list result", "registerMessageRenderer", "sendMessage display", "native-looking tool output", "omp tool result looks ugly". Covers lifecycle, caching, widths, reusable pi-tui card components.
version: 0.1.0
---

# omp tool-call, tool-result and custom-message rendering

Verified against `@oh-my-pi/pi-tui` / `pi-coding-agent` 18.12.2 (source read, typechecked, and rendered headlessly through the real
`ToolExecutionComponent`). Component primitives (Text, Box, Table...) live in `omp-tui-components`; theme tokens in
`omp-tui-theme`; widgets/footers in `omp-tui-chrome`; the headless harness family in `omp-tui-preview`.

## Decision table: "my tool returns X -> render it as Y"

| Result is | Render as | Start from |
|---|---|---|
| nothing special | omit both hooks: host draws args preview + JSON tree/4-line output pane | - |
| one fact / status sentence | unframed `Text(renderStatusLine(...), 0, 0)` in the host-tinted box | `examples/file-list-tool.ts` |
| items with severity/status (findings, matches) | framed card, tree rows, collapsed top 4-5 + `… N more` + expand hint | `examples/lint-report-tool.ts` |
| files/paths | `renderFileList` / `renderTreeList` | `examples/file-list-tool.ts` |
| rows x columns | `Table` inside a framed section | `examples/table-result-tool.ts` |
| text change | `renderDiff` of compact diff + `formatDiffStats` header | `examples/diff-result-tool.ts` |
| long log / command output | `formatOutputPaneLines({edge:"tail"})` or `OutputPane` | `references/component-catalogue.md` |
| source code | `renderCodeCell` (complete card) | catalogue |
| JSON blob | `renderJsonTreeLines` | catalogue |
| long-running with progress | `onUpdate` frames -> partial `renderResult` with bar + short log | `examples/streaming-progress-tool.ts` |
| failure | red framed card (`errorCard`) or `formatErrorMessage` line | `examples/_kit.ts` |
| image | `{type:"image"}` content block: host draws it under the card | - |
| rich notice not tied to a tool | `sendMessage({customType, content, details, display:true})` + `registerMessageRenderer` | `examples/custom-message-renderer.ts` |

## Fast path

1. Copy `examples/_kit.ts` next to the extension; copy the closest example.
2. Register with `registerMergedTool(pi, {...})` (sets the untyped but honoured `mergeCallAndResult`).
3. Put per-call data in `details` (small, guarded) and a one-line LLM-facing summary in `content`.
4. Preview: `bun --tsconfig-override ${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-tool-rendering/tsconfig.json ${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-tool-rendering/scripts/preview-tool-render.ts my-ext.ts --widths 80,40,24 [--ansi]`
   (extension exports `previewFixtures` / `previewMessages`, see the script header and any example). It renders args-streaming, pending,
   partial, done, expanded and error states at each width, flags rows wider than the width, and counts renderer invocations.
5. Typecheck: `check.sh <file>` from the shared sandbox, or `tsc` with the skill `tsconfig.json`.

## Lifecycle and cache rules (details: `references/renderer-api.md`)

- Host assembles a card per tool call. `renderCall` and `renderResult` are RE-CALLED on every state change (args delta,
  started, each `onUpdate`, final result, Ctrl+O, theme change) and their components are mounted fresh. They are NOT
  re-called on terminal resize: only `component.render(width)` is. Put width logic in `render(width)` or a
  `framedToolCard` builder/section callback.
- `options` (`expanded`, `isPartial`, `argsComplete`, `executionStarted`) is one shared mutable object.
- Return a NEW component per call. A component must return the same array reference while unchanged and a new array when
  content changed (`createCachedComponent` / `framedToolCard` do this).
- Expansion (Ctrl+O) is global, toggles every live card; cards already committed to scrollback are frozen. Make the
  collapsed view self-sufficient.
- Extension tools never get an animated `spinnerFrame`; animate through a `tick` in partial `details`.
- Throwing renderers fall back to the raw text output (warn logged); `renderResult` returning `undefined` shows nothing.

## Recipes (condensed from the examples; `rows`, `card`, `isDeploy` are placeholders for your own helpers)

```ts
// one-line summary (unframed; host Box supplies padding and tint, so paddingX 0)
renderCall: (args, o, theme) => new Text(renderStatusLine({ icon: o.isPartial ? "pending" : "success",
  title: "Files", titleColor: "toolTitle", description: str(args.dir) }, theme), 0, 0)

// framed card with collapsed summary + expand hint (needs registerMergedTool; renderResult draws the header)
renderResult: (result, o, theme, args) => {
  if (result.isError) return errorCard(theme, "Lint", str(args?.path), resultText(result));
  const d = detailsOf(result, isLintDetails); if (!d) return errorCard(theme, "Lint", undefined, "No details");
  const shown = o.expanded ? d.findings : d.findings.slice(0, 4);
  return framed(theme, "warning", header(theme, { icon: "warning", title: "Lint", description: d.path,
    meta: [formatCount("finding", d.findings.length)] }),
    [{ content: (w) => [...rows(shown, w), moreLine(theme, o, d.findings.length - shown.length, "finding")] }]);
}

// table: new Table(rows, columns, {gap: "  "}).render(innerWidth) inside the section callback; free-text column
//   priority 0 + overflow "truncate", status column highest priority.
// diff: renderDiff(truncateDiffByHunk(diff, 8, 40).text, {filePath, theme}); header + formatDiffStats(added, removed, hunks, theme).
// file list: renderFileList({files, expanded, maxCollapsed: 5, showIcons: true}, theme) + formatExpandHint.
// progress: framed(theme, "running", header({iconOverride: spinner glyph from details.tick}), [bar row + last 3 log rows]);
//   keep height constant while running; final frame shows summary + `… N more lines` hint.
// error: framed(theme, "error", header({icon:"error"}), [first line in error, rest dim], "error").
```

Custom message:

```ts
pi.registerMessageRenderer("deploy-report", (message, { expanded }, theme) =>
  isDeploy(message.details) ? card(message.details, expanded, theme) : undefined);  // undefined => host default card
pi.sendMessage({ customType: "deploy-report", content: "Deploy to prod FAILED", details, display: true }, { triggerTurn: false });
```

The returned component is mounted bare (build your own `Box(1,1,bg customMessageBg, round border)`); `content` goes to the
LLM context, `details` stays UI-side and is persisted.

## Gotchas

1. `execute` order for `registerTool` is `(toolCallId, params, signal, onUpdate, ctx)` (types.d.ts:692, wrapper.ts:124). The shipped
   `examples/extensions/hello.ts`, `api-demo.ts` and the examples README use the legacy custom-tool order
   `(id, params, onUpdate, ctx, signal)` and only work because they ignore those arguments.
2. Declare the schema as a `const` before `registerTool`. An inline `z.object(...)` collapses `params`/`args` to `unknown`.
3. `details` is not your type: thrown errors give `{}`, aborted calls give synthetic details, old sessions give old shapes.
   Guard with a type predicate (`detailsOf`). `renderCall` args can be partial/undefined while streaming.
4. `mergeCallAndResult` is not in `ToolDefinition`. Without it the call header stays above the result and cannot show
   failure (it never sees `isError`). With it, the partial and final `renderResult` must draw the full header.
5. Do not pad unframed output (`Text(...,0,0)`); the host Box already pads by one cell. Framed cards need no host padding.
6. ANSI is stripped from every string in `details` before `renderResult`; style in the renderer, not the tool.
7. Reserved message types (`async-result`, `skill-prompt`, `irc:*`, `advisor`, ...) bypass `registerMessageRenderer`.
8. Keep live cards short and fixed-height; under viewport pressure the host collapses tall active cards to one line.
9. Native Tern/TSP terminals ignore `renderCall/renderResult` unless `describeCall/describeResult` exist (UNVERIFIED at runtime).
10. Absent in 18.12.2: `registerEntryRenderer`, `setWorkingIndicator`. The official examples contain no renderCall demo.
11. Never cache a Component at module level or across calls; theme switches and expand toggles rebuild everything.
12. `formatCount(label, n)` takes the label first.

## Additional resources

- `references/renderer-api.md` - signatures with file:line, exact lifecycle/cache behaviour, failure modes, custom message pipeline.
- `references/component-catalogue.md` - every importable card/output helper with import path and signature (all verified under bun).
- `references/native-tool-layouts.md` - how bash/read/edit/grep/find/glob/write/todo/task lay out call vs result; chat components; headless observations.
- `references/shared-look.md` - icons, header anatomy, colour tokens, truncation and expand conventions.
- `examples/_kit.ts` - helpers (`registerMergedTool`, `framed`, `errorCard`, `pendingCard`, `detailsOf`, `moreLine`).
- `examples/lint-report-tool.ts` (collapsed/expanded card), `streaming-progress-tool.ts`, `table-result-tool.ts`, `diff-result-tool.ts`,
  `file-list-tool.ts` (unframed style), `custom-message-renderer.ts`. All print OK under the shared `check.sh`.
- `scripts/preview-tool-render.ts` - headless multi-width preview through the real transcript components; `tsconfig.json` - path map used to run/typecheck.
