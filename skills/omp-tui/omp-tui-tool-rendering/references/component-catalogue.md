# Catalogue: reusable tool-card / output pieces an extension may import

Every import below was loaded under `bun` (resolves through the `exports` map of `@oh-my-pi/pi-tui` 18.12.2:
`.`, `./render`, `./chrome`, `./tools`, `./components/*`, and the `./*` wildcard onto `src/*.ts`) and the named
exports exist. Source lines are in `pi-tui/src/`.

Prefer the narrow module paths below. `@oh-my-pi/pi-tui/tools` (the barrel) imports EVERY native tool renderer
(`tools/index.ts`) - import single files instead (`tools/json-tree`, `tools/default-renderer`, `tools/renderer` types).

## 1. Cards (frame + header + sections)  - import from `@oh-my-pi/pi-tui/render`

| Export | Purpose | Source |
|---|---|---|
| `framedToolCard(theme, build, opts?)` | Rounded, state-coloured frame (bash/edit/read/write/task look). `build({width, contentWidth, contentWidthFor})` runs on EVERY `render(width)` and returns `{header?, status?, headerMeta?, phase?, body?, sections?, footer?, borderColor?, applyBg?, contentPaddingLeft/Right?}`. Marks itself framed, so the host removes its own padding and tint. `opts.onInvalidate/onReleaseRenderCaches/onDispose/ignoreTight/paddingX/paddingY` | render/tool-card.ts:409 (class :135) |
| `plainToolCard(theme, build, opts?)` | Same snapshot, no frame: header line + sections as text, optionally state-tinted (`applyBg`). Not marked framed: the host Box still wraps it, so pass `{paddingX: 0}` or accept double indent | tool-card.ts:418 |
| `ToolCardPhase` | `"pending" \| "running" \| "partial" \| "success" \| "warning" \| "error" \| "info"`; drives frame colour (`running/pending` accent, `success` dim, `error` red, `warning` yellow) and background tint | tool-card.ts:24, output-block.ts:renderOutputBlock |
| `ToolCardSection` | `{label?, content: string[] \| Component \| (width) => string[] \| Component, separator?}`. Content callbacks receive the INNER width; `label` draws a `├─── Label ───┤` divider | tool-card.ts:33 |
| `renderOutputBlock(opts, theme)` | The raw frame function behind it: `{header, headerMeta, state, sections, width, borderColor}` -> `string[]` | render/output-block.ts |
| `markFramedBlockComponent(c)` / `isFramedBlockComponent(c)` | Tell the host your component draws its own frame (drops the tinted Box) | render/output-block.ts:37-43 |
| `renderDefaultToolExecution(input, theme)` | The host's own generic card (args preview + JSON tree/output pane). Handy as a fallback inside your renderer when `details` is foreign | tools/default-renderer.ts:192 (import from `@oh-my-pi/pi-tui/tools/default-renderer`) |

## 2. Header, status, badges

| Export | Output | Source |
|---|---|---|
| `renderStatusLine({icon?, iconOverride?, spinnerFrame?, title, titleColor?, description?, badge?, meta?}, theme)` | `✔ Title: description ⟦badge⟧ meta · meta`. Title default colour `accent`; native tools pass `titleColor: "toolTitle"`. Newlines in fields are flattened. `meta` joined by `theme.sep.dot`, dim | render/status-line.ts:33 |
| `formatStatusIcon(status, theme, spinnerFrame?)` | statuses `success ✔`, `done •`, `error ✘`, `warning ⚠`, `info ⓘ`, `pending ⏳`, `running ⟳`, `aborted ⏹` (unicode preset; glyphs follow the active symbol preset) | render-utils.ts:291 |
| `theme.styledSymbol("tool.bash", "accent")` etc. | success headers of native tools replace the ✔ with a tool glyph via `iconOverride`: `tool.bash ❯`, `tool.edit/write ✎`, `tool.task ⇶`, `tool.todo ☑`, `tool.ask ?`, `tool.gh ⎇`, `tool.mcp 🔌`, `tool.lsp 💡`, `tool.eval ▶`, `icon.search 🔍`. An extension cannot register new keys; reuse the closest or keep ✔ | theme/theme.ts (`styledSymbol`) |
| `formatBadge(label, color, theme)` | `⟦done⟧` in a theme colour | render-utils.ts:329 |
| `formatMeta(parts[], theme)` | leading-space, `·`-joined, muted | render-utils.ts:391 |
| `formatCount(label, n)` / `formatDuration(ms)` / `formatBytes(n)` / `formatNumber(n)` / `formatAge(sec)` | `formatCount("hit", 3)` -> `3 hits` (LABEL FIRST); `1.2s`, `859.4KB`; re-exported from `@oh-my-pi/pi-utils` | render-utils.ts:281 |

## 3. Truncation + "expand" affordance

| Export | Behaviour | Source |
|---|---|---|
| `formatExpandHint(theme, expanded?, hasMore?)` | dim `⟦Ctrl+O: Expand⟧` (key from the live keybinding, `expandKeyHint()`); `""` when expanded or `hasMore === false` | render-utils.ts:320, :206 |
| `PREVIEW_LIMITS` | `COLLAPSED_LINES 3`, `EXPANDED_LINES 12`, `COLLAPSED_ITEMS 8`, `OUTPUT_COLLAPSED 3`, `OUTPUT_EXPANDED 10`, `DIFF_COLLAPSED_HUNKS 8`, `DIFF_COLLAPSED_LINES 40` | render-utils.ts:99 |
| `TRUNCATE_LENGTHS` | `TITLE 60`, `CONTENT 80`, `LONG 100`, `LINE 110`, `SHORT 40` (char caps for one-line previews) | render-utils.ts:185 |
| `formatOutputPaneLines({lines, expanded, collapsedMaxLines, expandedMaxLines?, edge: "head"\|"tail", visual?, width?, styleLine?, showExpandHint?, formatHidden?}, theme)` -> `{lines, hiddenCount}` | Caps + styles output and appends `… N more lines ⟦Ctrl+O: Expand⟧` (head) or prepends `… (N earlier lines, showing X of Y) ⟦…⟧` (tail). `edge: "tail"` for logs. `visual: true` counts wrapped rows | render/output-pane.ts:65 |
| `OutputPane` (class) | Stateful variant with `setText/append` for streaming output | output-pane.ts:155 |
| `capPreviewLines(lines, theme, {max?, expanded?, prefix?, expandHint?})` | Viewport-sized tail window for command/code previews | render-utils.ts:375 |
| `clipCollapsed(text, width, expanded)` | Clip a row only while collapsed; expanded rows stay whole so the frame wraps them | render-utils.ts:257 |
| `previewLine(text, width)` / `flattenLine(text)` / `truncateMiddleToWidth` | one-line previews of multi-line text | render-utils.ts:215-250 |
| `formatMoreItems(n, noun)` | `… 7 more findings` | render-utils.ts:339 |
| `truncateToWidth(text, width, Ellipsis?)`, `visibleWidth`, `wrapTextWithAnsi`, `replaceTabs` | ANSI/wide-char aware width tools (`render` re-exports `truncateToWidth`, `wrapTextWithAnsi`, `replaceTabs`; `visibleWidth` comes from `@oh-my-pi/pi-tui`) | utils.ts |

## 4. Body renderers

| Need | Use | Source |
|---|---|---|
| file/path list with language icons | `renderFileList({files: FileEntry[], expanded, maxCollapsed, showIcons, hyperlinkFn?}, theme)` (`FileEntry {path, absPath?, isDirectory?, meta?}`); pair with `fileHyperlink(abs, text, {line})` | render/file-list.ts:59 |
| generic tree/list with `├─ └─` branches, auto "N more" row | `renderTreeList({items, expanded, maxCollapsed, maxCollapsedLines?, itemType, renderItem(item, ctx)->string\|string[], trailingSummary?}, theme)` | render/tree-list.ts:42 |
| tabular data | `new Table(rows: TableCell[][], columns: TableColumn[], {gap, indent, fit})` from `@oh-my-pi/pi-tui`; `render(width)` fits widths (see examples/table-result-tool.ts) | components/table.ts:94 |
| unified/compact diff | `renderDiff(compactDiff, {filePath, theme})` -> coloured string (intra-line word highlight, gutters) from `@oh-my-pi/pi-tui/chrome/diff`; `getDiffStats`, `formatDiffStats`, `truncateDiffByHunk(diff, maxHunks, maxLines)` from `/render` | chrome/diff.ts:167, render-utils.ts:667-733 |
| code with highlight + optional output | `renderCodeCell({code, language, title, status, duration, output, codeMaxLines, outputMaxLines, expanded, width}, theme)` -> framed lines (complete card incl. header; do not wrap in another frame) | render/code-cell.ts:131 |
| JSON blob | `renderJsonTreeLines(value, theme, maxDepth, maxLines, maxScalarLen)` -> `{lines, truncated}` from `@oh-my-pi/pi-tui/tools/json-tree` (native defaults: depth 2/6, lines 6/200 collapsed/expanded) | tools/json-tree.ts:202 |
| progress bar | `renderProgressBar(fraction\|undefined, width, {style:{filled,empty,styleFilled,styleEmpty}, showPercentage})` with `theme.symbol("progress.filled"/"progress.empty")` (`━`/`─`) | components/progress-bar.ts:65 |
| key/value facts | `KeyValueList` (`@oh-my-pi/pi-tui`) | components/key-value-list.ts |
| markdown | `new Markdown(text, 0, 0, getMarkdownTheme(), {color})` | components/markdown.ts |
| error line | `formatErrorMessage(msg, theme)` -> `✘ Error: msg` (one line, 110 chars); `formatErrorDetail` (indented, no icon, for use under an error header); `formatErrorBlock(msg, width, maxRows, styleLine)` wraps multi-line errors | render-utils.ts:416-427, chrome/error-block.ts:34 |
| empty result | `formatEmptyMessage("No matches found", theme)` -> `⚠ No matches found` | render-utils.ts:432 |
| cached component | `createCachedComponent(() => options.expanded, (width, expanded) => string[], {paddingX})` - memo keyed on width + expanded, stable array identity | render-utils.ts:1123 |
| expensive string memo | `createRenderedStringCache()` + `cachedRenderedString(cache, theme, expanded, salt, content, render)` (syntax highlight, diffs) | render-utils.ts:1162-1215 |

## 5. Message-level pieces (for `registerMessageRenderer`)

| Export | Use | Source |
|---|---|---|
| `Box(px, py, bgFn?, border?)`, `Text(str, px, py)`, `Spacer(n)`, `Container` | build the card; `theme.boxRound` supplies border glyphs; `theme.bg("customMessageBg", s)` | components/box.ts:42 |
| `MessageDividerComponent({label, labelColor, ruleColor?, ruleWidth?})` | slim `── label ──` divider row with blank rows around (compaction/served-model markers) | chrome/message-divider.ts |
| `MessageNoticeComponent` | severity-coloured notice shell with expand support; needs the host's state wiring (call `refresh()`), usable but heavier | chrome/message-notice.ts:59 |
| `FramedMessageComponent` / `CustomMessageComponent` | the host's default custom-message card; reuse as a fallback frame | chrome/message-frame.ts:60 |
| `StatusNotice` | transient dim status line (toast natively) | chrome/status-notice.ts |

### Host-only (do not construct from an extension)

`ToolExecutionComponent` (needs the TUI handle, spinner registry, event wiring), `AssistantMessageComponent`,
`UserMessageComponent`, `BashExecutionComponent`, `ReadToolGroupComponent`, `SkillMessageComponent`,
`CompactionSummaryMessageComponent` (importable and used for preview, but built for `CompactionSummaryMessage`),
`thinking-display`, `transcript-*`. They render the host's own message roles; an extension customises
those via `registerMessageRenderer`, `registerAssistantThinkingRenderer` and tool hooks only. For the
look to imitate see `native-tool-layouts.md`.
