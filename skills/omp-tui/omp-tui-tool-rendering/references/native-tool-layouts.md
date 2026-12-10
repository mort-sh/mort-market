# How the native tools lay out call vs result (the look to imitate)

Source: `pi-tui/src/tools/*.ts` (renderers registered in `tools/index.ts`), host assembly in
`pi-tui/src/chat/tool-execution.ts`. Native renderers are looked up by tool NAME in `toolRenderers`; extension
tools never use that registry (unless they replace a built-in name), they go through the custom branch
(`tool-execution.ts:1455`).

## 1. Two assembly paths

| | Built-in (registry renderer) `tool-execution.ts:1556+` | Extension tool (`renderCall`/`renderResult` on the definition) `:1455-1546` |
|---|---|---|
| container | `Box(0,1)` with NO background | `Box(px 1, py 1)` tinted `toolPendingBg/SuccessBg/ErrorBg`; padding and tint dropped when a child is framed |
| call vs result | almost all set `mergeCallAndResult: true` (bash, edit, read, write, find, glob, grep, ask, lsp, github, eval, goal, memory, web-search ...): call is replaced by result | both rendered stacked unless you set `mergeCallAndResult` (not typed, but honoured) |
| `renderContext` | tool-specific extras (bash: `output`, `previewLines`; edit: `renderDiff`, `editDiffPreview`; ...) | `{}` |
| spinner | `animatedPendingPreview/PartialResult` give `spinnerFrame` ticks | never |
| native (TSP) view | `describeCall/describeResult` | generic card unless you add `describeCall/describeResult` |

To look native from an extension: use `framedToolCard` + `registerMergedTool` (frame look), or plain Text lines with no
merge (inline look, tinted by the host).

## 2. Per-tool layout (call -> result)

| Tool | Call (pending) | Result | Collapsed limit | Source |
|---|---|---|---|---|
| bash | framed card: header `⏳ Bash`, section = highlighted command (tail window via `capPreviewLines`) | framed card, header `❯ Bash` (tool glyph, accent) on success / `✘` on error / `⚠` on timeout; sections `[command]`, labelled `Output` (`formatOutputPaneLines` edge `tail`, `visual: true`), stats row `⟦timeout | exit⟧` dim, truncation warning | `previewLines` 10 (min with viewport) | tools/bash.ts:454-640 |
| read | one line `⏳ Read path:1-40` (`Text(,0,0)`) | file: custom framed component (code cell, line numbers, markdown cell for `.md`), header `Read path`; image: framed `Details` section; error: framed red | code cell lines | tools/read.ts:484-700 |
| write | framed streaming preview of the file body (tail) | framed `✎ Write path` + highlighted content cell | tail window | tools/write.ts:610-780 |
| edit | framed diff preview as args stream (`renderContext.editDiffPreview`) | framed card, header `✎ Edit path:line  +8 / -1`, body = `renderDiff` with `truncateDiffByHunk(8 hunks, 40 lines)` and `… (N more hunks, M more lines) ⟦Ctrl+O: Expand⟧`; no-change note; LSP diagnostics section; multi-file: one card per file | 8 hunks / 40 lines | tools/edit.ts:1001-1037, 1121+, 1309+, 1480-1640 |
| grep | `⏳ Grep pattern in path` (`Text(,1,0)`) | header `🔍 Grep pattern  N matches · M files` then `renderTreeList` of grouped match lines (`├─ └─`), `└─ … N more matches` | 8 items (`COLLAPSED_TEXT_LIMIT`) | tools/grep.ts:352-470 |
| find | same one-liner | header + tree list of hits with score gauge (`renderProgressBar`), snippet lines | `COLLAPSED_HITS` | tools/find.ts:244-400 |
| glob | one-liner | header `Glob pattern  N files` + `renderFileList`-style tree | 8 | tools/glob.ts:140-250 |
| fetch (URL read), web-search | one-liner (`Read url`, `Web Search query`) | framed card, header `Read ...` / `Web Search provider`, content sections | line caps | tools/fetch.ts:134-290, web-search.ts:47-250 |
| todo | `⏳ Todo ops` | framed phase checklist with strike animation | open | tools/todo.ts:538-700 |
| task | framed live agent rows (spinner glyph via `tool.task`) | framed per-agent result lines, then summary | recent output capped (no hint) | tools/task.ts:633, 1343 |
| ask | framed question card | framed answer card; merged | none | tools/ask.ts:451-560 |
| lsp, github, eval, memory, goal | one-liner / framed | framed card, tool glyph header | per tool | tools/lsp.ts:110-250 etc. |
| generic fallback (no render hooks) | `⏳ Label` + dim `└─ arg preview` | header + JSON tree (depth 2, 6 lines collapsed) or 4-line output pane + hint; expanded: Args tree + output (12 lines) | 4 / 6 lines | tools/default-renderer.ts:43-148 |

Rules distilled from these files:

1. Pending call = ONE status line (`renderStatusLine({icon: "pending", title, description, meta})`) or, for tools whose
   input is the interesting part (bash/write/edit), a framed card previewing it.
2. Result = either 1-line summary + list (search family, `Text(,1,0)` or `createCachedComponent` with `paddingX: 1`)
   or a framed card (anything with a body worth reading).
3. The success header icon is the tool's own glyph (`iconOverride: styledSymbol("tool.X","accent")`) once finished; `✘`
   on error, `⚠` for partial success/empty, `⏳`/spinner while pending/partial.
4. Empty -> `formatEmptyMessage` (`⚠ No matches found`) under a `warning` header with `0 matches` meta. Error ->
   `formatErrorMessage` (one line) or red framed card with the message lines.
5. Counts and secondary facts go in header `meta` (dim, `·` separated): `12 matches · 3 files · 1.2s`.
6. Collapsed shows N items + `… N more <noun> ⟦Ctrl+O: Expand⟧`; expanded shows all (or a larger cap) with no hint.

## 3. Chat-level components (`pi-tui/src/chat/*`) - what each looks like and who owns it

| File | Looks like | Extension relevance |
|---|---|---|
| `tool-execution.ts` | the card assembly described above | read for behaviour; do not construct |
| `custom-message.ts`, `hook-message.ts`, `chrome/message-frame.ts` | default custom-message card: rounded `borderMuted` box on `customMessageBg`, header `📦 customType` (`customMessageLabel`, bold), blank row, Markdown body; hook messages collapse to 5 lines + `…` | your `registerMessageRenderer` replaces the body (`references/renderer-api.md` section 4) |
| `compaction-summary-message.ts` | slim divider `──── 📷 remote-compacted · 256K→20K · ctrl+o ────` with lazily built Markdown detail box (`Disclosure`); width-aware, falls back to bare label when < 4 free columns | pattern for "collapsed = one rule line, expanded = detail" custom messages: `Disclosure` (`components/disclosure.ts:44`) |
| `skill-message.ts` | skill callout with `skill.rail` glyph + collapsible body | host only |
| `user-message.ts` | tinted user bubble (`userMessageBg`) | host only |
| `assistant-message.ts` | Markdown assistant text, thinking blocks (`thinking-display.ts`), error/abort lines; extension hook: `registerAssistantThinkingRenderer` appends a component under each thinking block | host only |
| `bash-execution.ts`, `eval-execution.ts` | `!`-command and eval-cell transcript cards (`execution-shared.ts:buildExecutionFrame/buildStatusFooter`) | host only; imitate with `framedToolCard` |
| `read-tool-group.ts` | consecutive `read` calls collapsed into one group card | host only |
| `advisor-message.ts`, `background-tan-message.ts`, `late-diagnostics-message.ts`, `ttsr-notification.ts`, `todo-reminder.ts`, `recap-notice.ts`, `cache-invalidation-marker.ts`, `served-model-marker.ts` | notices/dividers for specific host events (`MessageDividerComponent`, `MessageNoticeComponent`) | host only; reuse the two chrome shells above |
| `transcript-browser.ts` (exported from the package root), `transcript-outline.ts` | transcript navigation UI | not part of tool rendering |

## 4. Headless observations (bun + real `ToolExecutionComponent`, dark theme, unicode preset)

Produced with `scripts/preview-tool-render.ts` at widths 6-120:

- Extension card without frame: 1 blank tinted row, content at column 1, 1 blank row; `Text(,0,0)` content gets
  exactly 1 cell of left padding from the Box. Error tint is `#291d1d`, pending `#1d2129`, success `#161a1f`.
- Framed card (`framedToolCard`): 1 blank row above/below (the Box padding is stripped), rounded border, header
  embedded in the top edge `╭─── ✔ Title: desc meta ───╮`. Narrow widths truncate the header with `…` and wrap body rows;
  no row exceeded the width down to 6 columns in any shipped example.
- Pending -> partial -> done transitions replace the previous component (no leftover rows). With
  `mergeCallAndResult`, the call card is gone as soon as a result frame exists.
- Without `mergeCallAndResult` the error case shows a green `✔` call header above a red body (the call cannot see
  `isError`): prefer merge for anything that can fail.
- Long single-line rows are wrapped by the frame when expanded and must be clipped by you when collapsed
  (`clipCollapsed`).
- `renderDiff` rows use a 3-digit gutter (`  +4│text`); a replacement pair shows the number once (dedup), and context
  after an insertion can show a blank gutter.
