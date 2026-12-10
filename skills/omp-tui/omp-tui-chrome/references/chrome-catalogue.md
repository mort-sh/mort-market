# Chrome / render building blocks: catalogue

Verified against `@oh-my-pi/pi-tui` **18.12.2** (`pi-tui/src/...`). "Importable" was checked by importing the subpath from an
extension loaded by real omp (`omp -e probe.ts`, print mode): `@oh-my-pi/pi-tui`, `/theme`, `/chrome` (56 exports),
`/render` (119), `/status-line` (12), `/chrome/live-board`, `/chrome/status-notice`, `/chrome/format` all resolved to the
**host instance** (`theme !== undefined`, `theme === ctx.ui.theme`), so module-global `theme` reads inside these helpers are safe.
`/chrome/qrcode`, `/components/loader` also resolve (typecheck + bun). The `package.json` `exports` map has `.`, `./theme`,
`./render`, `./chrome`, `./status-line`, `./tools`, `./components/*`, `./native/*`, and a catch-all `./*` -> `src/*.ts`, so any
`@oh-my-pi/pi-tui/<dir>/<file>` deep import works at runtime (types: `dist/types/*.d.ts`).
Samples: see `rendered-samples.md` (widths 120/80/40). Two golden rules for everything below:
**(1)** these helpers return styled strings or components; they do not clip to width unless stated, so end rows with `truncateToWidth`.
**(2)** `describe()/Native*` members exist for the Tern native terminal; ignore them as an extension author, but when subclassing keep `render()` correct.

Key: `H` = host-only (needs host objects, not usable from an extension), `W` = good in a widget, `O` = good in a `custom()` overlay, `T` = transcript only (see `omp-tui-tool-rendering`).

## `@oh-my-pi/pi-tui/chrome` (index re-exports; `chrome/index.ts`)

| Export (file) | Signature / use | Use |
|---|---|---|
| `DynamicBorder` (`dynamic-border.ts`) | `new DynamicBorder(color = s => fgOrPlain("border", s))`; 1 row of `theme.boxRound.horizontal` x width; caches by width | W O: divider rule between blocks |
| `MessageDividerComponent` (`message-divider.ts`) | `new ...({label: () => string, labelColor: ThemeColor, ruleColor?, ruleWidth?=10, truncateWhenNarrow?})`; rows `["", "──────────  label", ""]`, cached per width | W T: "compacted", "resumed" separators |
| `MessageNoticeComponent` (`message-notice.ts`) | `new ...({presentation: ({expanded}) => {header, icon?, body?: Component\|Component[]}, nativePresentation: () => {head: TspText, ...}, role, severity?: ThemeColor="warning", background?, leadingSpace?})`; `refresh()`, `setExpanded()`. Inverse-severity filled block (`theme.inverse(theme.fg(severity, ...))`) | W T: toast / retry / warning banner (`examples/toast-notice.ts`) |
| `StatusNotice` (`chrome/status-notice.ts`, NOT in index; import the file) | `new StatusNotice(message, {styleFn?, toast?})`; `setMessage()`; blank row + one padded text row | T: dim one-liners ("Copied to clipboard") |
| `FramedMessageComponent` (`message-frame.ts`) | `new ...({message:{customType,content}, icon?, hideHeader?, borderColor?, collapseAfterLines?, customRenderer?, role})`; rounded box with `customMessageBg`, header tag + markdown body | T: custom message frames (`omp-tui-tool-rendering`) |
| `renderSegmentTrack(segments: {label}[], activeIndex): string` / `resolveSegmentPalette(n): ThemeColor[]` (`segment-track.ts`) | single line; active = filled powerline chip in its palette color with luminance-matched label, others plain colored labels joined by `theme.sep.powerlineThin`. Palette de-duplicates resolved colors (accent, success, warning, error, mdCode, mdLink, syntax*). **No truncation** | W: phase tracks, tab-like indicators (`examples/segment-track-strip.ts`) |
| `getContextUsageLevel(pct, window)`, `getContextUsageThemeColor(level)`, `getContextUsageTone`, `getContextMeterThresholds(window)`, `formatContextUsage(pct, window, usedTokens?)` (`context-thresholds.ts`) | levels `normal<warning(50% or 150k)<purple(70%/270k)<error(90%/500k)` (whichever threshold hits first). Colors: `statusLineContext`, `warning`, `thinkingHigh`, `error`. `formatContextUsage` -> `"55.0%/200K"`, unknown window -> `"110K/?"` | W: coloring any context gauge consistently |
| `keyHint(action, desc)`, `rawKeyHint(keys, desc)`, `appKeyHint(kb, action, desc)`, `editorKey(action)`, `editorKeys(...)`, `appKey`, `interruptKey()`, `boundKeys` (`keybinding-hints.ts`) | dim key + muted description, keys resolved from the user's keybindings. `rawKeyHint(["up","down"],"navigate")` -> `↑/↓ navigate`; `keyHint("tui.select.confirm","select")` -> `⏎ select` | W O: footer hint rows. Never hardcode key names |
| `OverlayPanel`, `PanelRows`, `PanelDivider`, `topBorder(width,title,color?)`, `divider(w)`, `bottomBorder(w,color?)`, `row(content,w,color?)`, `topBorderSplit/dividerSplit/splitRow/splitBodyWidth` (`overlay-box.ts`) | rounded `theme.boxRound` boxes: `╭─ Title ───╮ │ row │ ├───┤ ╰───╯`; `OverlayPanel(title?, role?)` is a container (`addChild`) rendering its children inside the frame (4 cols narrower); string helpers pad with `padToWidth`. Width-exact | O W: any boxed panel; use inside `custom()`; as a widget it gives a framed block |
| `renderDiff(diffText, {filePath?, theme?}): string` / `nativeDiff` (`diff.ts`) | colored diff with intra-line highlights; constant 3-digit gutter | W O T |
| `formatErrorBlock(message, contentWidth, maxRows, styleLine)` / `sanitizeErrorLine(err, max?)` (`error-block.ts`) | wraps to width, drops blank lines, appends dim `… +N more lines (Ctrl+O to expand)` | W O |
| `CountdownTimer(timeoutMs, tui \| undefined, onTick(sec), onExpire)` (`countdown-timer.ts`) | starts on construction; `reset()`, `dispose()`; interval 1 s -> `tui.requestRender()`; expiry via `setTimeout` | O: timed dialogs. Dispose on close |
| `StreamingPanelContent(() => {sections, footer})` (`streaming-panel.ts`) | `refresh()` rebuilds `Spacer / sections separated by Spacer / muted footer` | O: streaming overlays |
| `TranscriptStatusBlock(rows)` (`transcript-status.ts`) | rows of `{parts:[{text,color,rowsOnly?}], indent?}` joined by single spaces; `addLine()` | T W: compact status pills (`✔ Indexed 120 files 2.1s`) |
| `ToolActivityContainer`, `isToolActivityComponent` (`tool-activity.ts`) | container honoring hide-tool-activity | T |
| `renderScrollableList`, `centeredWindow`, `contentRowWidth`, `clampSelection`, `handleTabSwitchKey`, `padLinesToHeight` (`selector-helpers.ts`) | list windowing + scrollbar helpers for custom selectors | O (see `omp-tui-interactive`) |
| `sanitizeStatusText`, `sanitizeHookStatusText`, `getTabBarTheme` (`shared.ts`) | status text sanitizers (SGR-preserving variant used by `setStatus`); tab bar theme | W |
| `truncateToVisualLines(text, maxVisualLines, width, paddingX?)` (`visual-truncate.ts`) | keep the LAST N wrapped rows -> `{visualLines, skippedCount}` | W O |
| `TranscriptContainer`, `ChatBlock` (`chat-block.ts`) | host transcript machinery; `ChatBlock` mounts via the host's `ctx.present` | **H** (not reachable from extensions) |
| `formTheme` (`chrome/form-theme.ts`, NOT in index) | `FormFieldTheme` colors for `Form` | O |

Not in `chrome/index.ts` but importable by file: `chrome/format` -> `renderAsciiBar(fraction \| undefined, width = 24, theme?)` (`[█████░░░] 42%`; `undefined` = dotted), `describeAsciiBar`, `formatCoarseDuration`, `formatProviderName`; `chrome/status-notice` -> `StatusNotice`; `chrome/live-board` -> `createLiveBoard`;
`chrome/qrcode` -> `QrCode.encodeText(text, ecLevel?)`, `renderQrHalfBlocks(qr, {margin})` (12 rows for a short URL), `renderQrText(qr, inkLight)`;
`chrome/collab-qrcode` -> `CollabQrCodeComponent` (**H**).

**`createLiveBoard` is for standalone CLI commands, NOT for the TUI**: it writes ANSI cursor-up/erase directly to `process.stdout` at 12.5 fps (`chrome/live-board.ts`). Inside omp use a widget.

## `@oh-my-pi/pi-tui/render` (`render/index.ts`): tool/transcript-flavoured renderers, all take `theme`

| Export | Signature | Look |
|---|---|---|
| `renderStatusLine(opts, theme): string` (`render/status-line.ts`) | `{icon?: ToolUIStatus, iconOverride?, spinnerFrame?, title, titleColor?="accent", description?, badge?: {label,color}, meta?: string[]}` -> `✔ Index: workspace ⟦done⟧ 120 files · 2.1s` | the one-line "tool header": icon, accent title, muted `: description`, bracket badge, dim dot-joined meta. Flattens newlines; **does not truncate** |
| `formatStatusIcon(status, theme, spinnerFrame?)` | statuses `success done error warning info pending running aborted` -> `✔ • ✘ ⚠ ⓘ ⏳ ⟳ ⏹` colored | status glyphs |
| `formatBadge(label, color, theme)`, `formatMeta(meta[], theme)`, `formatTitle(label, theme, {bold})`, `formatExpandHint(theme, expanded?, hasMore?)`, `formatMoreItems(n, itemType)`, `formatEmptyMessage(msg, theme)`, `formatErrorMessage/Detail(msg, theme)`, `formatDiffStats(added, removed, hunks, theme)`, `formatAge/Bytes/Count/Duration/Number/pluralize` (re-exports of `@oh-my-pi/pi-utils`) | small pure formatters | all |
| `renderOutputBlock({header?, headerMeta?, state?, sections:[{label?, lines, separator?}], width, applyBg?, contentPaddingLeft/Right?, borderColor?}, theme): string[]` / `CachedOutputBlock` | rounded box: `╭─── ✔ Run: bun test ───╮`, sections divided by `├─── label ───┤`. Width-exact. State picks border color (pending/running/success/error/warning) | W T |
| `framedToolCard(theme, build, opts?)` / `plainToolCard(...)`, class `ToolCard` | `build(ctx) => {status?: StatusLineOptions, header?, phase?, body?, sections?, footer?, borderColor?}`; framed = output block, plain = inline header + body. Lazy, width-cached | W T: any "card" in a widget |
| `renderTreeList({items, expanded?, maxCollapsed?, itemType?, trailingSummary?, renderItem(item, ctx)}, theme): string[]` | `├─ a / ├─ b / └─ … 2 more items` | W |
| `renderFileList({files:[{path,isDirectory?,meta?}], showIcons?, expanded?, maxCollapsed?, hyperlinkFn?}, theme)` | tree of icon + path + meta | W |
| `renderCodeCell({code, language, title, status, duration, output, codeMaxLines, ..., width}, theme)` / `renderMarkdownCell` | boxed highlighted code + `├─── Output ───┤` section | T W |
| `OutputPane(theme, {expanded, collapsedMaxLines, edge: "head"\|"tail", visual?, width?, ...}, text?)` | stateful capped log viewport: `setText/append/finish/setExpanded`; renders `… (8 earlier lines, showing 4 of 12) ⟦Ctrl+O: Expand⟧` + tail. Same array when unchanged. **Hint wraps at narrow widths (row count varies)** | W: streaming log tail |
| `WidthAwareText(format: (contentWidth) => string, paddingX?, paddingY?)` | formats against the real width (so the formatter can truncate with the exact budget) | W: single rows that need width-aware truncation |
| `wrapPrefixedLine(prefix, continuationPrefix, content, width)`, `wrapTreeLine`, `wrapGuidedLine` (`hanging-wrap.ts`) | hanging-indent wrapping | W |
| `padToWidth(text, width, bgFn?)`, `buildTreePrefix`, `getTreeBranch/ContinuePrefix` (`render/utils.ts`) | width-aware pad, tree gutters | all |
| `truncateToWidth`, `wrapTextWithAnsi`, `replaceTabs`, `Ellipsis`, `truncateMiddleToWidth`, `shortenPath`, `getPreviewLines`, `previewLine`, `flattenLine`, `PREVIEW_LIMITS`, `TRUNCATE_LENGTHS` (`render-utils.ts`) | text fitting | all |
| `fileHyperlink/urlHyperlink/uriHyperlink`, `fileLinkSpan` (`hyperlink.ts`) | OSC 8 links (respect the user's hyperlink setting) | all |
| `compositeLineAt` (`render/composite.ts`, NOT in index) | overlay line splice used by the TUI | **H** |

Tool cards, `renderCall/renderResult`, `ToolCard`, `OutputPane` in transcripts: see `omp-tui-tool-rendering`.

## `@oh-my-pi/pi-tui/status-line`: host status bar internals

See `status-line.md`. Exports usable by extensions: `getSeparator(style, theme)`, `STATUS_LINE_PRESETS`, `getPreset`, `renderSegment(id, ctx)` / `SEGMENTS` / `ALL_SEGMENT_IDS` (for previews or to re-use the formatting; needs a `SegmentContext`, see `scripts/status-segments.ts`), types. `StatusLineComponent` is constructed by the host with a session; extensions cannot add it.

## Native-look recipes (extracted from the components above)

| Look | Recipe |
|---|---|
| Titled rule header (` Label ────── hint `) | `" " + theme.bold(theme.fg("accent", label)) + " " + theme.fg("borderMuted", theme.boxRound.horizontal.repeat(fill)) + " " + theme.fg("dim", hint) + " "`; fill = `width - visibleWidth(left) - visibleWidth(right)`, min 1 (`examples/lib/widget-kit.ts#titledRule`; worktrunk `render.ts:156-169`, swarm `render.ts:107-117`) |
| Dot-joined summary | `parts.join(theme.fg("dim", theme.sep.dot))`; `theme.sep.dot` already contains the spaces |
| Status glyph + colored value | `theme.fg("success", theme.status.success)`; colors: success = done/clean, warning = dirty/running, error = failed, muted/dim = inactive |
| Spinner | `theme.getSpinnerFrames("activity")[floor(Date.now()/80) % n]` (80 ms = `SPINNER_ADVANCE_MS`) |
| Status-line chip (filled label with caps) | `renderSegmentTrack([{label}], 0)` or build with `theme.getFgAnsi(color)`, `theme.getContrastFgAnsi(color)`, `theme.sep.powerlineLeft/Right` (see `chrome/segment-track.ts:86-112`) |
| Plain status bar (`plain-full`) | no background, ` ` + facts joined with dim `·`, each fact `icon + value` colored by `statusLinePath / statusLineGitClean / statusLineContext`, truncated to width (`examples/header-footer-bars.ts`) |
| Context gauge | `getContextUsageThemeColor(getContextUsageLevel(pct, window))` + `renderAsciiBar(pct/100, 20)` |
| Toast / notice block | `MessageNoticeComponent` with `severity` + `icon: theme.status.*` |
| Boxed card | `renderOutputBlock` / `OverlayPanel`; border color from state (`success/error/warning`), header = `renderStatusLine` |
| Key hint row | `[rawKeyHint(["up","down"],"navigate"), keyHint("tui.select.confirm","select"), rawKeyHint("escape","close")].join("  ")` |
| Breadcrumb | parents `theme.fg("muted")`, leaf `theme.bold(theme.fg("text"))`, separator `theme.fg("dim", theme.sep.slash)` |
