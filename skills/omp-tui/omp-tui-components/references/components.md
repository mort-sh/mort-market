# Component reference (one section per component)

Verified against `@oh-my-pi/pi-tui` 18.12.2. Paths are relative to the package `src/` (global install: `<bun global dir>/node_modules/@oh-my-pi/pi-tui/src`). All classes and option types are exported
from `@oh-my-pi/pi-tui` (`src/index.ts`). "Observed" = rendered headlessly with the default dark theme.

Snippets assume `theme` is the `Theme` passed to the widget factory `(tui, theme) => Component` and `tui` is the `TUI`.
All snippets below were typechecked and rendered at 50 and 24 columns.

Contents: Component/Container, Text, TruncatedText, Spacer, Box, Section, KeyValueList, MetricRow, ProgressBar, Table,
TabBar, TreeView, Disclosure, Loader, CancellableLoader, Markdown, Image, Stack, Row, SplitPane, ScrollView, geometry helpers.

---

## Component and Container (`tui.ts`)

```ts
interface Component {
  render(width: number): readonly string[];   // tui.ts:262
  invalidate?(): void;                         // :326  theme change / rebuild from scratch
  releaseRenderCaches?(): void;                // :336  drop memoized rows, no eager work
  dispose?(): void;                            // :348  idempotent; stop timers
  handleInput?(data: string): void;            // keyboard, only when focused
  setIgnoreTight?(ignore: boolean): any;
}
```

- Rows belong to the component. Callers must not mutate them. Same content => same array reference; changed content => new
  reference (`tui.ts:232-245`). In-place mutation would need `RenderStablePrefix`, which is referenced in the doc comment but
  not exported in 18.12.2 (grep finds only the comment): never mutate.
- `Container` (`tui.ts:520`): `children: Component[]`, `addChild`, `removeChild`, `clear` (no dispose), `disposeChildren`,
  `invalidate`, `dispose`, `render`. Renders every child each frame, returns the memoized concatenation when every child
  returned the same reference at the same width (`tui.ts:605-640`). Does no padding: rows keep their natural width.
- "Tight mode" (`setTuiTight`, `utils.ts:758`) subtracts 1 from `paddingX` of Text/Box unless `setIgnoreTight(true)`.

```ts
const col = new Container();
col.addChild(new Text("above", 0, 0));
col.addChild(new Spacer(1));
col.addChild(new Text("below", 0, 0));
```

---

## Text (`components/text.ts:26`)

`new Text(text = "", paddingX = 1, paddingY = 1, customBgFn?)` (`:55`)

| Member | Notes |
|---|---|
| `setText(text): boolean` (`:77`) | false when unchanged; clears cache |
| `setStyleFn(fn)` (`:103`) | foreground styler applied at render time: theme-switch safe |
| `setCustomBgFn(fn?)` | background applied to full-width rows incl. padding rows |
| `setWrapLine(fn)`, `setIgnoreTight(b)` | custom row wrapping; tight-mode opt-out |

Behavior (`render`, `:144`): tabs -> 3 spaces; wraps with `wrapTextWithAnsi` to `width - 2*paddingX` (min 1 column); every
row padded with spaces to the full width; `paddingY` blank full-width rows above and below. Empty or whitespace-only text
returns an empty array (`:156`). Cached per (text, width, width-config epoch) and returns the same array.

Narrow: reflows to one word per row (7 rows at 12 cols for an 11-word sentence).

```ts
const t = new Text(theme.fg("muted", "Wrapped paragraph that reflows to the width."), 0, 0);
```

---

## TruncatedText (`components/truncated-text.ts:10`)

`new TruncatedText(text, paddingX = 0, paddingY = 0)` (`:18`). No setters; rebuild to change text.

Takes only the first line (`:78-80`), clips with `truncateToWidth` (ellipsis `…`) to `width - 2*paddingX`; does NOT pad the
row to full width (avoids trailing spaces when copying). `paddingY` rows are full-width spaces. Observed: `The quick…` at 12.

```ts
new TruncatedText(`${theme.bold("Title")} ${theme.fg("dim", "subtitle that gets clipped")}`);
```

---

## Spacer (`components/spacer.ts:16`)

`new Spacer(lines = 1)`; `setLines(n)`. Returns `n` empty-string rows (cached array).

---

## Box (`components/box.ts:42`)

`new Box(paddingX = 1, paddingY = 1, bgFn?, border?)` (`:67`);
`BoxBorder = { chars: {topLeft, topRight, bottomLeft, bottomRight, horizontal, vertical}, color?(s) }` (`:27`).
`theme.boxRound` / `theme.boxSharp` (`theme-class.ts:553,583`) fit `chars` directly.

Methods: `addChild`, `removeChild`, `clear`, `setPaddingX/Y`, `setBgFn`, `setBorder`, `invalidate` (cascades), `children`.

Behavior (`render`, `:183`): children rendered at `width - 2*paddingX (- 2 for border)`; each row left-padded, right-padded with
spaces to the inner width, then passed through `bgFn` (so the tint covers the whole row). With a border: top/bottom rules and
`vertical` glyphs. No children (zero rows) => zero rows, no empty frame. Cache sampled by `bgFn("test")` so theme swaps miss it.
The border is silently dropped when `width - 2 < 2*paddingX + 1` (`:190`).

Narrow (observed, border + padX 1): 40 cols fine; 10 cols wraps per word; 5 cols one letter per row; 3 cols border gone.
Never put a bordered Box below ~12 columns.

```ts
const box = new Box(1, 0, undefined, { chars: theme.boxRound, color: s => theme.fg("borderMuted", s) });
box.addChild(new Text("inside a bordered box", 0, 0));
const tinted = new Box(2, 1, s => theme.bg("selectedBg", s));   // flat tinted panel
```

---

## Section (`components/section.ts:39`)

`new Section(options: SectionOptions)` (`:28`) with required `title`, `body`, `ruleGlyph`, `ruleWidth: number | "fill"` and
optional `titleStyle`, `ruleStyle`, `blankAfter`. `body: Component | readonly string[]`.

Renders `[title, rule, ...body rows, (""?)]`. Every row is single-lined (newlines -> spaces) and truncated to `width` with
`Ellipsis.Omit` (no `…`) (`:89-92`). It never wraps: a long raw-string body is clipped. A component body gets `render(width)` and
is cached by array reference. `invalidate/dispose` cascade to a component body.

```ts
new Section({
  title: theme.bold("Status"),
  body: new Text("everything fine", 0, 0),
  ruleGlyph: theme.boxSharp.horizontal,
  ruleWidth: "fill",
  ruleStyle: s => theme.fg("borderMuted", s),
});
```

---

## KeyValueList (`components/key-value-list.ts:33`)

`new KeyValueList(rows: KeyValueRow[], options: KeyValueListOptions)`

```ts
KeyValueRow  = { label, value, labelStyle?, valueStyle? }                       // :8
KeyValueListOptions = { labelWidth (required), indent?, gap = " ", minValueWidth = 1, labelOverflow?: "allow" | "truncate" } // :16
```

`setRows(rows)` returns false when passed the same array reference (`:44`): always pass a new array.

Behavior (`render`, `:73`): label column is `min(labelWidth, width - indent - gap - minValueWidth)`; a label wider than its column is
truncated only if `labelOverflow === "truncate"` or the column was squeezed; with the default `"allow"` an over-long label
pushes its value to the right and breaks alignment (observed: `A really long label  ok`). Values are single-lined and wrapped
with `wrapTextWithAnsi`; continuation lines are indented under the value column. Styles are applied after padding.

Narrow: `minValueWidth` defaults to 1, so at 12 cols a 30-char value became 84 one-character rows. Use `minValueWidth: 8..12`
plus `labelOverflow: "truncate"`; with those, 12 cols gives `Br…  feature/` style rows.

```ts
new KeyValueList(
  [{ label: "Branch", value: "main", labelStyle: s => theme.fg("muted", s) },
   { label: "Path", value: "/very/long/path/that/needs/to/wrap" }],
  { labelWidth: 8, gap: "  ", minValueWidth: 10, labelOverflow: "truncate" },
);
```

---

## MetricRow (`components/metric.ts:86`) and formatMetricRow (`:48`)

`new MetricRow(metrics: MetricSpec[], options: MetricRowOptions = {})` (`:93`)

```ts
MetricSpec = { value: string | undefined, leading?, separator? (" "), priority? (0), style? }   // :9  undefined omits it
MetricRowOptions = { separator? (" "), overflow?: "allow"|"drop"|"truncate"|"wrap", maxWidth?, paddingX?, paddingY?, style? }  // :26
```

`setMetrics(metrics)` returns false on the same array reference. `formatMetricRow(metrics, options): string` is the pure string
form (use it for a status line or a `Text`). Component rendering delegates to a `Text` (wrap + cache) and re-clips rows to width.

Overflow modes (`formatMetricRow`, `:48-84`): `allow`/`wrap` join everything (Text wraps rows); `truncate` clips the joined row
with `…`; `drop` removes the lowest-priority metric first (rightmost on ties) until it fits, keeping at least one.
Observed at 30 cols: `12 files · add +340 · del -12`; at 12 cols only the highest-priority metric remains.

```ts
new MetricRow(
  [{ value: "12 files", priority: 3 },
   { value: "+340", leading: "add", priority: 2, style: s => theme.fg("success", s) },
   { value: "3m20s", priority: 1 }],
  { separator: theme.sep.dot, overflow: "drop" },   // theme.sep.dot already includes spaces: " · "
);
```

---

## ProgressBar (`components/progress-bar.ts:89`) and renderProgressBar (`:65`)

`new ProgressBar(value: number | undefined, options: ProgressBarOptions)` where `options.style` is required:

```ts
ProgressBarStyle   = { filled, empty, indeterminate?, styleFilled?, styleEmpty?, styleIndeterminate?, styleBar? }   // :8
ProgressBarOptions = { min?, max?, minWidth?, maxWidth?, prefix?, suffix?, showPercentage?, percentageSeparator?,
                       formatPercentage?(fraction), style }                                                         // :19
```

`setValue(v): boolean`. `progressFraction(value, min = 0, max = 1)` clamps to 0..1 (`:58`). `undefined` = indeterminate: a static
row of the `indeterminate ?? empty` glyph (no animation; wrap `styleIndeterminate` in a shimmer if wanted).
`renderProgressBar(value, width, options): string` returns the bare line (used by `chrome/format.ts renderAsciiBar`).

Behavior (`render`, `:135`): bar width = `width - prefix - suffix - separator - percentage` (`:157`), capped by `maxWidth`. The component
passes `minWidth: 0` (`:160`), so `options.minWidth` has no effect on the component. Result is truncated to `width` with
`Ellipsis.Omit`. Percentage text is `Math.round(fraction*100)%`, shown only when determinate.
Observed: 40 cols => `[██████…░░] 42%`; 12 => `[███░░░] 42%`; 6 => `[] 42%`; 3 => `[]`.

Use `theme.progress.filled/empty` glyphs (`theme-class.ts:546`).

```ts
new ProgressBar(0.42, {
  maxWidth: 30,
  showPercentage: true,
  style: {
    filled: theme.progress.filled,
    empty: theme.progress.empty,
    styleFilled: s => theme.fg("accent", s),
    styleEmpty: s => theme.fg("dim", s),
  },
});
```

---

## Table (`components/table.ts:94`) and renderTableRow (`:72`)

`new Table(rows: TableCell[][], columns: TableColumn[], options: TableOptions = {})`

```ts
TableCell    = { text, style? }                                                                  // :9
TableColumn  = { width, minWidth?, align: "left" | "right", overflow: "allow" | "truncate", priority?, style? }   // :15
TableOptions = { gap? (" "), indent?, fit? }                                                     // :26
```

- There is no header concept, no auto sizing, and no vertical rules: you give fixed column widths and it renders rows. Make a header by
  styling the first row; add a rule with another component. `examples/data-table.ts` does header, rule, natural widths, flex column and
  hide-below for you.
- `setRows(rows)` returns false for the same array reference (`:107`): pass a new array to update.
- Shrinking (`fitWidths`, `:40`): when the row (widths + gaps + indent) exceeds the budget, only `overflow: "truncate"` columns shrink,
  lowest `priority` first (ties: later column first), never below `minWidth` (default 1). `"allow"` columns never shrink, so a table
  with only `"allow"` columns overflows and its final clip (`Ellipsis.Omit`, `:151-160`) cuts the tail. `fit: false` disables shrinking.
- Cells are single-lined, truncated with `…` when their column is `truncate`, padded to the column width, then styled
  (cell style wins over column style), so tint and padding agree. Extra cells beyond `columns.length` are ignored. Rows are not padded
  to the full width.
- Observed at 40/20/10 cols: `Handles all inc…` / `Hand` / clipped tail; the low-priority description column gave way first.

```ts
new Table(
  [[{ text: "Name", style: s => theme.bold(s) }, { text: "Count", style: s => theme.bold(s) }],
   [{ text: "alpha" }, { text: "1,204" }]],
  [{ width: 12, minWidth: 4, align: "left", overflow: "truncate", priority: 1 },
   { width: 7, align: "right", overflow: "allow" }],
  { gap: "  " },
);
```

---

## TabBar (`components/tab-bar.ts:60`)

`new TabBar(label, tabs: Tab[], theme: TabBarTheme, initialIndex = 0)` (`:76`)

```ts
Tab        = { id, label, short?, muted? }                                           // :20
TabBarTheme = { label, activeTab, inactiveTab, hint, mutedTab?, hoverTab? }           // :32 (all `(text) => string`)
```

Members: `onTabChange?(tab, index)`, `showHint = true` (the trailing `(⇥ to cycle)`), `getActiveTab()`, `getActiveIndex()`,
`setActiveIndex(i)` (fires `onTabChange`), `setActiveById(id)` and `setTabs(tabs, activeId?)` (do not fire), `selectTab(id)` (fires;
ignores muted tabs), `nextTab/prevTab` (skip muted, wrap), `handleInput(data): boolean` (Tab/Right = next, Shift+Tab/Left = prev),
`tabAt(line, col)` + `setHoverTab(id)` for mouse hit-testing.

Rendering (`:228`): `Label:  ` then ` tab ` chips separated by two spaces, then the hint. If it does not fit, tabs farthest from the active
one switch to their `short` label one at a time (`:275-285`); if still too wide, chunks wrap onto extra rows (hint last); a chunk wider
than the width is truncated. An empty `label` omits the prefix. The render array is NOT cached (new array every call).
Observed: 60 cols one row; 40 cols `View:   Overview    De    Se    Lg` + hint on row 2; 12 cols five rows.

The active chip is only visible through `activeTab` styling: use something strong (`theme.bold(theme.fg("accent", theme.inverse(s)))`).

```ts
const bar = new TabBar("View",
  [{ id: "a", label: "Overview", short: "Ov" }, { id: "b", label: "Logs", short: "Lg" }],
  { label: s => theme.fg("muted", s), activeTab: s => theme.bold(theme.fg("accent", s)),
    inactiveTab: s => theme.fg("dim", s), hint: s => theme.fg("dim", s) });
bar.onTabChange = tab => void tab.id;
```

---

## TreeView (`components/tree-view.ts:246`)

`new TreeView<T, K extends string | number = string>(options: TreeViewOptions<T, K>)` (`:263`, options `:201`).

| Option | Meaning |
|---|---|
| `theme` | required `Theme` (for the default gutter) |
| `roots`, `getKey(item)`, `getChildren(item, row)` | hierarchy; keys unique |
| `renderRow(item, ctx)` | returns `string \| string[] \| Component` (the row body, without gutter) |
| `isExpanded?(item, row)` | false hides descendants; read during projection |
| `filter?`, `selectedKey?` | visible-row predicate; initial selection |
| `maxRows?` / `maxLines?` | window of logical rows centered on selection / strict physical-line budget |
| `scrollbar?` + `scrollbarTheme?` | track/thumb column when `maxRows` hides rows |
| `renderPrefix?(row, ctx)` -> `{first, continuation}` | custom gutter; default `treeRowPrefix` uses `theme.tree.*` (3 cells/level) |
| `renderLeading?(item, ctx)` | text before the gutter (selection cursor) |
| `styleSelected?(line)` | applied to every physical line of the selected row |
| `rootDepth`, `getChildDepth`, `compactSameDepthAncestors`, `maxItems`, `truncateRows`, `centerSelection` | advanced |

`TreeViewRowContext` (`:185`): `{row, selected, rowIndex, windowStart, windowEnd, windowRows, width, contentWidth, prefix}`.

Selection API: `rows`, `allRows`, `selectedKey`, `selectedItem`, `selectionIndex`, `setSelectedKey(k)` (nearest visible ancestor when
filtered), `setSelectionIndex(i)`, `moveSelection(delta, wrap = false)` (`:344`), `moveSelectionWhere(pred, dir)`, `setFilter(fn)` (`:284`),
`renderWithState(width)` (lines + `truncated`, `windowStart/End`, `totalRows`). `invalidate()` (`:271`) re-projects the hierarchy.

There is NO key handling, no expand/collapse state, no click handling. Keep a `Set` read by `isExpanded`, mutate it, then call
`tree.invalidate()`. Options are read once; only filter and selection are mutable.

Rendering: each physical row is `leading + gutter + body`, tabs replaced, then truncated to `width` with `…` unless
`truncateRows === false` (`:493-495`). Result cached by (width, version). Multi-line bodies use `continuation` for later lines.
Observed at 8 cols: `├─ src/ |  ├─ c…`.

```ts
interface N { id: string; kids?: N[] }
new TreeView<N, string>({
  theme, roots,
  getKey: n => n.id,
  getChildren: n => n.kids ?? [],
  renderRow: n => (n.kids ? theme.fg("accent", n.id) : n.id),
  selectedKey: "a.ts",
});
```

`examples/tree-disclosure.ts` adds expansion, keys, depth-indent prefix, cursor, scrollbar, and a detail Disclosure.

---

## Disclosure (`components/disclosure.ts:44`)

`new Disclosure(options: DisclosureOptions)` (`:9`):

```ts
{ summary?: Component | (() => Component),        // always shown
  collapsedBody?: Component | (() => Component),  // shown only while collapsed
  body: () => Component,                          // required; built on first expanded render, then kept
  expanded?: boolean,                             // initial
  paddingX?: number,                              // clamped to (width-1)/2
  maxCollapsedRows?: number,
  collapsedHint?: (hiddenRows: number, width: number) => string }
```

`expanded` getter, `setExpanded(b)` (`:76`). It is controlled: there is no chevron, no key handling, no toggle. Render a chevron
in `summary` (`theme.nav.expand` / `theme.nav.collapse`), and call `setExpanded` yourself. Output = summary rows then
(expanded ? body rows : collapsed preview, bounded to `maxCollapsedRows` with the hint replacing the last row). `dispose`/`invalidate`
cascade. Row arrays are copied (never mutated) and the result is snapshot-compared to keep the same reference.
A `summary` component whose text must change should be a mutable component (see `Line` in `examples/tree-disclosure.ts`).

```ts
new Disclosure({
  summary: new TruncatedText(`${theme.nav.collapse} Details`),
  body: () => new Text("lazy body", 2, 0),
  expanded: true,
});
```

---

## Loader (`components/loader.ts:102`) and CancellableLoader (`components/cancellable-loader.ts:13`)

`new Loader(ui: TUI, spinnerColorFn, messageColorFn, message: string | (() => string) = "Loading...", spinnerFrames?: string[])` (`:125`)

- Extends `Text` with padding `(1, 0)`. The constructor calls `start()` (`:148`): a self-rescheduling timer advances frames every 80 ms
  (30 fps when the message color fn has `animated: true`) and calls `tui.requestComponentRender(this)`. A function `message` is
  re-evaluated every tick (live elapsed time, countdowns). The stand-in `TUI` for headless tests needs only `requestComponentRender`,
  `synchronizedOutput`, `lastFrameCostMs`.
- `render` (`:161`) returns a NEW array each call whose first row is `""` (top margin, `:196`), then ` <spinner> <message>`; wrap-aware
  (see Observed: 10 cols => spinner row + `Fetching` / `data`). `setTrailer(() => string | undefined)` docks text right when a gap >= 2 remains.
- `setMessage(s)`, `start()`, `stop()`, `dispose()` (= stop; idempotent). Always dispose when the widget is removed (return a component
  with `dispose()` from the factory; the host calls it when the widget is replaced).
- Spinner frames: `theme.getSpinnerFrames()` (`theme-class.ts`), default is the braille frames.
- `CancellableLoader`: `onAbort?`, `signal: AbortSignal`, `aborted`, `handleInput(data)` aborts on the `tui.select.cancel` binding
  (Escape). It only fires if the loader (or a parent) receives input: use it inside `ctx.ui.custom()` and forward `handleInput`.

```ts
const loader = new Loader(tui, s => theme.fg("accent", s), s => theme.fg("muted", s), () => `Working ${elapsed()}`, theme.getSpinnerFrames());
// later: loader.setMessage("Almost done"); loader.dispose();
```

---

## Markdown (`components/markdown.ts:2220`)

`new Markdown(text, paddingX, paddingY, theme: MarkdownTheme, defaultTextStyle?: DefaultTextStyle, codeBlockIndent = 2)` (`:2322`);
`setText(text): boolean` (`:2354`, append-only growth is optimized for streaming).

- `MarkdownTheme` (`:1715`) requires: `heading, link, linkUrl, code, codeBlock, codeBlockBorder, quote, quoteBorder, hr, listBullet, bold,
  italic, strikethrough, underline`; optional: `highlightCode`, `createHighlightStream`, `resolveMermaidAscii`, `resolveLink`, `symbols`.
- `getMarkdownTheme()` (exported from the root, `theme/tui-adapters.ts:261`) builds the full theme (syntax highlighting, mermaid) from the
  module-level theme singleton. Extensions that want to avoid the singleton can build the 14 required functions from the factory theme
  (`markdownThemeFrom` in `examples/sidebar-main.ts`; highlighting is then plain).
- `DefaultTextStyle` (`:1671`): `color, proseFg, bgColor, bold, italic, strikethrough, underline` for base text.
- Observed: `# Title` renders without hash marks; lists keep `- `; tables become box tables with wrapped cells (60 cols), degrade to wrapped
  raw table text at ~14 cols; code fences keep the ``` lines, indent the body by `codeBlockIndent`, and hard-wrap long lines.
  Rows are width-bounded; blank text renders nothing.

```ts
new Markdown("# Title\n\n- one\n- two", 1, 0, getMarkdownTheme());
```

---

## Image (`components/image.ts:651`)

`new Image(base64Data, mimeType, theme: { fallbackColor(s) }, options: ImageOptions = {}, dimensions?)` (`:678`);
`ImageOptions` (`:23`): `maxWidthCells?, maxHeightCells?, filename?, sourcePath?, budget?: ImageBudget, imageKey?, requestRender?`.

- With a graphics protocol (Kitty/iTerm2/SIXEL: `TERMINAL.imageProtocol`) it reserves rows and emits placement escapes; image width is at
  most `width - 2` (`imageMaxColumns`, `:78`) and `maxWidthCells`.
- Without one (and in headless runs) it renders ONE fallback row `[Image: x.png [image/png] 1x1]` via `fallbackColor`. That row is not
  clipped to `width` (observed overflow of 6 cells at 24 cols): put it in a `Row`/`Stack`/`ScrollView` child, which clip, or skip images in
  narrow layouts.
- Share one `ImageBudget` (`:158`, default cap 8 live images) across images or older ones demote to text.
- Rarely right for dashboards; prefer glyph-based bars.

```ts
new Image(b64, "image/png", { fallbackColor: s => theme.fg("dim", s) }, { maxWidthCells: 40, filename: "chart.png" });
```

---

## Stack (`components/layout/stack.ts:76`)

`new Stack({ children: StackChild[], height?, align? })`; `StackChild = { content, height?, grow?, minHeight?, maxHeight?, padding?: {top,right,bottom,left}, align?: "start"|"center"|"end" }`.
`content` is a `Component` or a lazy renderer `(width, height | undefined) => string[]` (`geometry.ts:34-37`).

Methods: `setChildren(children)` (no-op when equal), `setHeight(n | undefined)`, `childRect(i)`, `locate(line, col)`, `routeMouse`.

Layout (`render`, `:201`): children without `height` render at natural height first; with a total `height`, growers (`grow` > 0) share the remaining
rows (`allocateLayoutSpace`, `geometry.ts:128`), and when minimums exceed the budget the LAST children collapse first (`:136`). Every output
row is padded/clipped to exactly `width` via `fitLayoutLine` (so rows are full-width spaces); the stack is padded with blank rows up to `height`.
Without `height`, natural height (a `ScrollView` child then renders 0 rows: give it `height`, or `grow` under a total `height`). Use `Container` when you only need concatenation.

```ts
new Stack({ height: 5, children: [
  { content: new Text("header", 0, 0) },
  { content: new Text("body", 0, 0), grow: 1 },
  { content: new Text("footer", 0, 0), padding: { left: 2 } },
]});
```

---

## Row (`components/layout/row.ts:85`)

`new Row({ children: RowChild[], height?, gap?, prefix?, suffix?, align? })`;
`RowChild = { content, width?, grow?, minWidth?, maxWidth?, padding?, align? }`; `gap/prefix/suffix` are `string | () => string` (late-bound,
use the function form for theme colors). `align` is vertical alignment of shorter children.

Width allocation (`:239`): children with `width` are fixed; the rest share spare width by `grow` (default 1 for un-sized children, `:242`),
respecting `minWidth/maxWidth`. When `minWidth`s plus fixed widths exceed the budget the LAST children shrink to zero first
(`geometry.ts:136`): with `{grow 1, minWidth 10}` + `{width 8}` + gap 3 at 12 cols the fixed child disappears. Row height = tallest child (or
`height`); each row is padded/clipped to `width`; a zero-width child renders nothing. Always give flexible children a `minWidth`, and switch layouts
(Row -> Container) in `render(width)` below your breakpoint.

Methods: `setChildren`, `setHeight`, `setDecorations(prefix, gap, suffix)`, `childRect(i)`, `locate`, `routeMouse`.

```ts
new Row({ gap: "  ", children: [
  { content: new Text("flexible", 0, 0), grow: 1, minWidth: 8 },
  { content: new Text("fixed", 0, 0), width: 6 },
]});
```

---

## SplitPane (`components/layout/split-pane.ts:80`)

`new SplitPane(options)` (`:37`): `left`, `right` (`LayoutContent`), `leftSize?: {fixed?, ratio? (0.5), min?, max?}`, `rightMinWidth?`, `splitAt?`,
`narrowPane?: "left" | "right"`, `height?`, `prefix?`, `divider?`, `suffix?` (strings or functions), `align?`.

`measure(width)` (`:229`): when `narrowPane` is set and (`width < splitAt` or the available width < `leftSize.min + rightMinWidth`) the pane collapses to
ONLY the `narrowPane` side (`:253-263`); otherwise left width = `fixed` or `floor(width * ratio)`, clamped to `[min, max]` and to leave
`rightMinWidth`. **If `narrowPane` is undefined the pane never collapses**; at 20 cols with `rightMinWidth: 20` the left pane was 0 wide (observed). Under the hood
it drives a `Row`; `height` is forwarded so `HeightConstrainedComponent` children (ScrollView) get `setHeight`.

Read-only after render: `mode` (`"split" | "narrow"`), `leftWidth`, `rightWidth`, `dividerCol`. Setters: `setHeight`, `setNarrowPane`, `setLeftSize`, `setSplitAt`,
`setRightMinWidth`, `setDecorations`.

```ts
new SplitPane({
  left: sidebar, right: main,
  leftSize: { ratio: 0.3, min: 12, max: 24 },
  rightMinWidth: 20, splitAt: 60, narrowPane: "right",
  divider: () => theme.fg("borderMuted", " | "),
});
```

---

## ScrollView and scroll-viewport helpers (`components/scroll-view.ts:112`, `components/scroll-viewport.ts`)

`new ScrollView(content: readonly string[] | Component, options: ScrollViewOptions)` (`:134`); options (`:29`): `height` (required),
`scrollbar?: "auto" | "always" | "never" | boolean` (default auto = only when overflowing), `totalRows?` (pre-windowed slice), `theme?: {track, thumb}`,
`trackChar` (`│`), `thumbChar` (`█`), `ellipsis?`, `fastScrollLines` (5), `followTail?`, `anchor?: "start" | "end"`.

- Always renders exactly `height` rows (missing rows are `""`); `height: 0` renders nothing. With the scrollbar the last column is the track/thumb and
  content is rendered at `width - 1` (a component child is rendered once, then again at `width - 1` when the thumb appears, `:453-464`).
- Methods: `scroll(delta)`, `page(delta)`, `scrollToTop/Bottom`, `setScrollOffset`, `getScrollOffset`, `getMaxScrollOffset`, `getVisibleRange`, `setHeight(n)`,
  `setLines(lines)`, `setChild(c)`, `setActiveRow(row, alignment)`, `revealRange(anchor, width)`, `logicalRowAt(local)`, `localRowFor(logical)`,
  `handleScrollKey(data): boolean` (`:368`: Up/Down 1, Shift+Up/Down `fastScrollLines`, PageUp/PageDown height-1, Home/End).
- `followTail: true` keeps the viewport at the bottom while appended rows arrive and the user is already at the tail.
- `scroll-viewport.ts` exports pure helpers: `viewportRange`, `clampScrollOffset`, `maxScrollOffset`, `scrollOffsetForRow(current, row, total, viewport, alignment)`,
  `centeredViewportRange`, `scrollbarThumbRange`, `cursorColumnWindow` (horizontal window around a cursor).
- Rows are clipped with `truncateToWidth` (`…` unless `ellipsis` set), tabs replaced; a stable reference is kept while nothing changes.
- It implements `setHeight(n)`, which makes it a `HeightConstrainedComponent`: `Row`, `Stack` and `SplitPane` call `setHeight(<budget or undefined>)` on such children
  (`geometry.ts:238-246`). With no budget the argument is `undefined`, which ScrollView normalizes to 0, so it renders ZERO rows. Observed: bare 4 rows; in `Row` with
  no height 0; in `Row({height: 6})` 6; in `Stack` with no height 0; in `Stack` child `height: 3` 3; in `Stack({height: 9})` with `grow: 1` 9; in a `Container` 4.

```ts
const sv = new ScrollView(lines, { height: 5, scrollbar: "auto", followTail: true });
sv.scroll(3);   // later: handleInput(data) { return sv.handleScrollKey(data); }
```

---

## Layout geometry helpers (`components/layout/geometry.ts`)

Exported from the root: `allocateLayoutSpace(items: {fixed?, grow?, min?, max?}[], available): number[]` (`:128`), `fitLayoutLine(line, width)` (`:228`: clip + pad to
exact width), `renderLayoutContent(content, width, height)` (`:238`), `layoutSize`, `layoutInsets`, `layoutAlignmentOffset`, and the types `LayoutContent`,
`LayoutRenderer`, `LayoutInsets`, `LayoutRect`, `HeightConstrainedComponent` (`setHeight(n | undefined)`). Use `allocateLayoutSpace` for your own proportional
column math; use `fitLayoutLine` to guarantee a row is exactly `width` cells.
