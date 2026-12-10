---
name: omp-tui-components
description: This skill should be used when building oh-my-pi (omp) extension UI from display and layout primitives - "add a progress bar to my omp extension", "show a table in an omp widget", "tabs in an omp panel", "tree view with expand/collapse", "key-value card", "metrics dashboard", "sidebar and main split", "scrollable list", "spinner/loader", "render markdown in omp TUI", or when a widget overflows or misaligns at narrow terminal widths. Covers Text, Box, Section, KeyValueList, MetricRow, ProgressBar, Table, TabBar, TreeView, Disclosure, Loader, Markdown, Image, Stack/Row/SplitPane, ScrollView.
version: 0.1.0
---

# omp-tui-components: display and layout primitives

Verified against @oh-my-pi/pi-tui 18.12.2 (source at `<global bun>/node_modules/@oh-my-pi/pi-tui/src`). Every name below is exported from the package root `@oh-my-pi/pi-tui`; do not deep-import them. Sibling skills: `omp-tui` (hub, widget placement), `omp-tui-theme` (colors, glyphs), `omp-tui-interactive` (Input/Select/Form), `omp-tui-overlays` (`ctx.ui.custom`), `omp-tui-preview` (full render harness).

## Component contract (read once)

A component is `{ render(width): readonly string[]; invalidate?(); dispose?(); handleInput?(data) }` (`src/tui.ts:246`).

- Every returned row must be at most `width` visible cells and contain no newline. Measure with `visibleWidth`, clip with `truncateToWidth`, wrap with `wrapTextWithAnsi` (all from the root).
- Return the SAME array reference while content is unchanged; return a NEW array when it changed. Never mutate a returned array. Containers memoize on reference equality (`tui.ts:605`).
- `invalidate()` is called by the host on theme change (`interactive-mode.ts:2529`). Components that bake colors into strings must rebuild there, not just clear caches.
- `dispose()` must stop timers (Loader). Containers, Section, Stack, Row, SplitPane, ScrollView, Disclosure, TreeView propagate dispose.
- Widgets from `ctx.ui.setWidget(key, (tui, theme) => component, { placement })` receive no keyboard input; interactive panels belong in `ctx.ui.custom()` (see `omp-tui-overlays`).
- Use the factory's `theme` argument. Do not import the `theme` singleton in extension code: a separately loaded module graph may never initialize it (`chrome/dynamic-border.ts:5-13`). The argument is a snapshot (`setTheme()` assigns a new Theme object), so never cache it in long-lived module state.

## "I need to show X" decision table

| Need | Use | Notes |
|---|---|---|
| Wrapped paragraph(s) | `Text(text, padX=1, padY=1, bgFn?)` | Pads every row to full width. Default padY=1 adds blank rows; blank text renders 0 rows. |
| One clipped line with ellipsis | `TruncatedText(text, padX=0, padY=0)` | First line only; no trailing padding. |
| Blank rows | `Spacer(n=1)` | |
| Vertical list of children | `Container` (`addChild`) | Memoizes; no padding. Prefer over Stack for natural height. |
| Padded / tinted / bordered panel | `Box(padX=1, padY=1, bgFn?, border?)` | `border = { chars: theme.boxRound, color }`. Drops border below ~5 cols. |
| Titled block with rule | `Section({title, body, ruleGlyph, ruleWidth})` | Does NOT wrap body rows; truncates them. |
| Aligned `label  value` rows | `KeyValueList(rows, {labelWidth, minValueWidth})` | Wraps long values under the value column. |
| Inline `a · b · c` stats | `MetricRow(specs, {overflow: "drop"})` | Drops lowest-priority metric first. |
| Bar / percent | `ProgressBar(value, {style, showPercentage})` | `value` 0..1 (or min/max); `undefined` = indeterminate. |
| Columns of data | `Table(rows, columns)` or `examples/data-table.ts` | No header support; example adds header, sizing, hide-below. |
| Tabs | `TabBar(label, tabs, tabTheme)` or `examples/tabbed-panel.ts` | Collapses to `short` labels, then wraps. |
| Hierarchy | `TreeView({...})` or `examples/tree-disclosure.ts` | No keys, no expand state: own them. |
| Collapsible region | `Disclosure({summary, body})` | Controlled; no chevron or keys built in. |
| Spinner | `Loader(tui, spinnerFn, messageFn, msg)` | Needs `tui`; owns a timer; dispose it. |
| Spinner + Esc cancel | `CancellableLoader` | `.signal`, `.onAbort`; forward keys via `handleInput`. |
| Markdown | `Markdown(text, padX, padY, mdTheme)` | Tables, code fences, lists. Build `mdTheme` from factory theme (`examples/sidebar-main.ts`). |
| Image | `Image(b64, mime, {fallbackColor}, opts)` | One-row text fallback without a graphics protocol. |
| Fixed/growing heights | `Stack({children, height?})` | Pads every row to width. |
| Side by side | `Row({children, gap})` | Un-sized children share width equally (`grow` defaults to 1). |
| Sidebar + main | `SplitPane({left, right, narrowPane})` | Without `narrowPane` it never collapses. |
| Scroll region | `ScrollView(lines \| component, {height})` | Always exactly `height` rows. |
| Horizontal rule | tiny `Rule` component (see examples) or `DynamicBorder` from `@oh-my-pi/pi-tui/chrome` | Not exported from the root. |
| Charts / sparklines | none for text mode | `src/charts/` is SVG for Markdown tables (internal). Compose bars from `ProgressBar` / `theme.progress`. |

## Constructor cheat-sheet (exact signatures)

```ts
new Text(text = "", paddingX = 1, paddingY = 1, customBgFn?)      // .setText(t): boolean  .setStyleFn(fn)
new TruncatedText(text, paddingX = 0, paddingY = 0)
new Spacer(lines = 1)                                              // .setLines(n)
new Box(paddingX = 1, paddingY = 1, bgFn?, border?: BoxBorder)     // .addChild .removeChild .clear .setBorder .setBgFn
new Section({ title, body: Component | string[], ruleGlyph, ruleWidth: number | "fill", titleStyle?, ruleStyle?, blankAfter? })
new KeyValueList(rows: {label, value, labelStyle?, valueStyle?}[],
                 { labelWidth, indent?, gap = " ", minValueWidth = 1, labelOverflow?: "allow" | "truncate" })   // .setRows(newArray)
new MetricRow(metrics: {value: string | undefined, leading?, separator?, priority?, style?}[],
              { separator = " ", overflow?: "allow"|"drop"|"truncate"|"wrap", maxWidth?, paddingX?, paddingY?, style? })
new ProgressBar(value: number | undefined,
                { min?, max?, maxWidth?, prefix?, suffix?, showPercentage?, formatPercentage?,
                  style: { filled, empty, indeterminate?, styleFilled?, styleEmpty?, styleBar? } })   // .setValue(v)
new Table(rows: {text, style?}[][], columns: {width, minWidth?, align, overflow, priority?, style?}[], { gap = " ", indent?, fit? })
new TabBar(label, tabs: {id, label, short?, muted?}[], theme: {label, activeTab, inactiveTab, hint, mutedTab?, hoverTab?}, initialIndex = 0)
          // .onTabChange .showHint .selectTab(id) .nextTab() .handleInput(d): boolean .getActiveTab()
new TreeView<T, K>({ theme, roots, getKey, getChildren, renderRow, isExpanded?, selectedKey?, maxRows?, maxLines?,
                     scrollbar?, renderPrefix?, renderLeading?, styleSelected?, filter? })
          // .moveSelection(delta) .setSelectedKey(k) .selectedItem .rows .setFilter(fn) .invalidate()
new Disclosure({ summary?, collapsedBody?, body: () => Component, expanded?, paddingX?, maxCollapsedRows?, collapsedHint? })  // .setExpanded(b)
new Loader(tui, spinnerColorFn, messageColorFn, message: string | (() => string) = "Loading...", spinnerFrames?)  // .setMessage .dispose
new Markdown(text, paddingX, paddingY, theme: MarkdownTheme, defaultTextStyle?, codeBlockIndent = 2)             // .setText(t): boolean
new Container()                                                    // .addChild .removeChild .clear .invalidate .dispose
new Stack({ children: {content, height?, grow?, minHeight?, maxHeight?, padding?, align?}[], height?, align? })
new Row({ children: {content, width?, grow?, minWidth?, maxWidth?, padding?, align?}[], height?, gap?, prefix?, suffix?, align? })
new SplitPane({ left, right, leftSize?: {fixed?, ratio?, min?, max?}, rightMinWidth?, splitAt?, narrowPane?: "left"|"right",
                height?, divider?, prefix?, suffix? })
new ScrollView(content: string[] | Component, { height, scrollbar? = "auto", theme?: {track, thumb}, followTail?, anchor?, totalRows? })
          // .scroll(n) .page(n) .scrollToTop() .scrollToBottom() .handleScrollKey(data): boolean .setLines() .setChild()
```

Full options, behavior, and file:line cites: `references/components.md`.

## Composition rules

1. Build a widget as a class implementing `Component` that owns a `Container`/`Box`/`Row` root and delegates `render`. Rebuild children only when data changes (compare a key), and in `invalidate()` when colors are baked in.
2. Color through render-time stylers (`TableCell.style`, `MetricSpec.style`, `ProgressBarStyle.styleFilled`, `Text.setStyleFn`) or rebuild on `invalidate()`. Use semantic tokens (`success`, `warning`, `error`, `muted`, `dim`, `accent`, `borderMuted`) and `theme.status.*`, `theme.nav.*`, `theme.boxRound`, `theme.progress`, `theme.sep` for glyphs.
3. Put width-dependent decisions (columns count, hide column, collapse sidebar) inside `render(width)` with a cached layout per breakpoint (`examples/metrics-card.ts`).
4. Row/Stack children that are lazy `(width, height) => string[]` renderers are allowed; height-aware children implement `setHeight(n)` (ScrollView, Stack, Row, SplitPane do).
5. Wrap components that return fresh arrays every call (`TabBar`, `Loader`) with a row-equality memo if the rest of the frame is static (`stableRows` in `examples/tabbed-panel.ts`).

## Narrow-width behavior observed (headless, default dark theme)

| Component | At 40 / 12 cols |
|---|---|
| Text, Markdown | reflow; Markdown tables wrap cell text, and at very narrow widths (~14) degrade to raw table source |
| TruncatedText, TreeView rows, Table rows | clipped with `…` (Table/Section/KeyValueList clip without ellipsis at the final bound) |
| KeyValueList | label shrinks only down to `minValueWidth`; default 1 yields 1 char/row (84 rows at 12 cols). Set `minValueWidth: 8` and `labelOverflow: "truncate"` |
| Table | only `overflow: "truncate"` columns shrink, lowest `priority` first; `"allow"` columns never shrink and the row tail is clipped |
| MetricRow | `drop` removes lowest priority first; `truncate` ellipsis; `allow`/`wrap` wrap |
| ProgressBar | bar shrinks; at 6 cols only `[] 42%` remains; below chrome width the bar vanishes |
| TabBar | non-active tabs collapse to `short`, then wraps to extra rows; hint wraps last |
| Row | allocation collapses LAST children first; a fixed child can vanish. Give grow children `minWidth` |
| SplitPane | with `narrowPane` set and width below `splitAt` or panes below minimums: shows one pane. Without it: left pane shrinks to 0 |
| Box with border | border dropped when `width-2 < 2*paddingX+1`; content wraps per char below ~6 cols |
| Image | single-line `[Image: name [mime] WxH]` fallback without a graphics protocol |

## Gotchas

- `Text` default padding is `(1, 1)`: `new Text("x")` returns 3 rows. Pass `(text, 0, 0)` inside widgets. Whitespace-only text returns zero rows.
- `Section` truncates body rows and never wraps them: pass a component body (`Text`, `KeyValueList`, `Container`) that wraps itself, not long raw strings.
- `Table` has no header, no auto widths, and `setRows` requires a new array identity (same ref returns `false`, no update). Use `examples/data-table.ts`.
- `ProgressBar` options `minWidth` is ignored by the component (forced to 0 at `render`); bars fill all spare width, so set `maxWidth`.
- `Loader` renders a leading blank row, starts its timer in the constructor, and returns a new array each render. Always `dispose()`.
- `ScrollView` inside `Row`/`Stack`/`SplitPane` renders ZERO rows unless the parent has a height budget (`SplitPane({height})`, `Row({height})`, or a `Stack` child with `height`/`grow` under a total `height`): the layout calls `setHeight(undefined)` and the view collapses to 0 (observed). Standalone or in a `Container` it keeps its own `height`.
- `Disclosure` shows no chevron: render it yourself in `summary` and call `setExpanded`.
- `TreeView` expansion is yours: `isExpanded` reads your Set; call `tree.invalidate()` after changing it. Options are fixed at construction except filter and selection.
- `setWidget(key, string[])` is capped at 10 lines and wrapped in `Text(line, 1, 0)` (`extension-ui-controller.ts:50,404`); use a factory for anything richer.
- `getMarkdownTheme()` reads the module-level theme singleton; UNVERIFIED that an extension shares the host's instance. `markdownThemeFrom(theme)` in `examples/sidebar-main.ts` avoids it.
- `check.sh`-style typechecking maps `@oh-my-pi/*` by path, so subpath imports (`@oh-my-pi/pi-tui/chrome`) show as unresolved there although they resolve at runtime (verified with bun).

## Additional resources

- `references/components.md` - one section per component: signature, options, narrow behavior, minimal example, file:line cites.
- `references/layout-cookbook.md` - dashboard grid, sidebar+main, tabbed panel, key-value card, progress+status rows, collapsible sections.
- `references/render-contract-and-imports.md` - render contract detail, what is importable from the root and from subpaths, chart/table/format helpers, adjacent chrome helpers.
- `examples/metrics-card.ts` - responsive KPI card grid (Section, Box border, Row, ProgressBar, KeyValueList).
- `examples/tabbed-panel.ts` - TabBar + lazy tab bodies + ScrollView + `stableRows`.
- `examples/tree-disclosure.ts` - TreeView with expansion, selection, detail Disclosure, key handling.
- `examples/data-table.ts` - header + rule + sized columns, flex column, responsive hide.
- `examples/loading-progress.ts` - Loader/CancellableLoader + ProgressBar + step list + MetricRow.
- `examples/sidebar-main.ts` - SplitPane with narrow collapse, Markdown in ScrollView.
- `scripts/render-example.ts` - `bun render-example.ts <module> [widths...]`: headless render at 120/80/40, overflow and stable-ref report.

All examples export a default `(tui, theme) => Component` factory ready for `ctx.ui.setWidget(key, factory, { placement })`.
