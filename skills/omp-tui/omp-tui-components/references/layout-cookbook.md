# Layout cookbook

Six recipes plus a status strip. All code lives in typechecked files: the function names below are exported from
`examples/layout-recipes.ts` unless another file is named. Every recipe was rendered headlessly at 120/80/40 columns
(`bun scripts/render-example.ts <file> 120 80 40`). Verified against `@oh-my-pi/pi-tui` 18.12.2.

General rules that all recipes follow:

1. Width decisions happen in `render(width)`, not at construction. Build each layout once and cache it.
2. Flexible children (`grow`) always get a `minWidth`; fixed children get an explicit `width` (use `visibleWidth(text)` for text).
3. Row bodies that may be long use `TruncatedText` (clip) or a wrapping component (`Text`, `KeyValueList`); never rely on a
   container to wrap raw strings (`Section` and `Table` clip).
4. Compose with `Container` (concatenate), `Row` (columns), `Box` (frame), `SplitPane` (two panes), `Stack` (exact heights).
5. Return cached arrays while content is unchanged (every recipe uses cached children; wrap fresh-array components with `stableRows`
   from `examples/tabbed-panel.ts`).

---

## 1. Dashboard grid (cards side by side, stacked when narrow)

`Responsive(wide, narrow, breakpoint)` + `grid(cards)`. Cards share a `Row` (`grow: 1, minWidth: 16`) at `width >= 24 * cards.length`, otherwise a plain
`Container` stacks them.

```ts
const wide = new Row({ gap: "  ", children: cards.map(content => ({ content, grow: 1, minWidth: 16 })) });
const narrow = new Container();
for (const card of cards) narrow.addChild(card);
return new Responsive(wide, narrow, 24 * cards.length);   // render(): (width >= breakpoint ? wide : narrow).render(width)
```

Observed: 80 cols -> two framed cards side by side (39 cells each, 2 gap); 40 cols -> stacked full-width cards. For 3+ columns or uneven
rows use `examples/metrics-card.ts` (`MetricDashboard` chooses 3/2/1 columns and chunks cards into Rows, padding the last row with empty slots).
Rows in a `Row` are as tall as the tallest child; shorter cards leave blank space below (no stretch), so keep card heights equal.

Titled grid: wrap the whole thing in `Section({ title, body: grid, ruleGlyph: theme.boxSharp.horizontal, ruleWidth: "fill" })`
(`createMetricsDashboardWidget` does this).

---

## 2. Sidebar + main

`sidebarMain(theme, sidebar, main, height)`:

```ts
new SplitPane({
  left: sidebar, right: main,
  leftSize: { ratio: 0.25, min: 14, max: 28 },
  rightMinWidth: 30, splitAt: 70, narrowPane: "right",
  divider: () => theme.fg("borderMuted", ` ${theme.boxSharp.vertical} `),
  height,
});
```

- `narrowPane: "right"` is what makes it responsive; omit it and the sidebar squeezes to nothing instead of hiding.
- Pass `height` when the main pane is a `ScrollView`: SplitPane's internal Row forwards the budget through `setHeight`. Without a height the
  ScrollView renders ZERO rows (verified), because the Row calls `setHeight(undefined)`.
- When the sidebar vanishes, surface its state elsewhere (a header line `Title 2/5`): see the `#header` of `examples/sidebar-main.ts`.
- Divider/prefix/suffix accept functions so colors follow the theme.

Full working version with Markdown, keys, scrollbar: `examples/sidebar-main.ts`.

---

## 3. Tabbed panel

Minimal: `tabbed(theme, bodies)` returns `{ root, bar }`; forward input with `bar.handleInput(data)`.

```ts
const bar = new TabBar("", ids.map(id => ({ id, label: id })), { label, activeTab, inactiveTab, hint });
bar.showHint = false;                              // when your footer already lists the key
const root: Component = { render: w => [...bar.render(w), ...bodies[bar.getActiveTab().id]!.render(w)] };
```

Production version (lazy bodies, rule under the bar, ScrollView keys, `short` labels, stable rows): `examples/tabbed-panel.ts`. Important details:
`TabBar.render` allocates a new array every call (no cache), bodies are built on first activation, and `selectTab(id)` fires `onTabChange` while `setActiveById` does not.
At narrow widths inactive tabs shrink to their `short` labels (e.g. `Ov  Ac  Lg`), then the hint and tabs wrap to a second row.

---

## 4. Key-value card

`kvCard(theme, title, rows)`: bordered `Box` + `TruncatedText` title + `KeyValueList`.

```ts
const box = new Box(1, 0, undefined, { chars: theme.boxRound, color: s => theme.fg("borderMuted", s) });
box.addChild(new TruncatedText(theme.bold(theme.fg("accent", title))));
box.addChild(new KeyValueList(rows.map(([label, value]) => ({ label, value, labelStyle: s => theme.fg("muted", s) })),
  { labelWidth: Math.max(...rows.map(([l]) => visibleWidth(l))), gap: "  ", minValueWidth: 8, labelOverflow: "truncate" }));
```

`labelWidth` is required: derive it from the data, not a constant, so short labels do not waste space. `minValueWidth` protects narrow widths (without it
a long value collapses to one character per row). Long values wrap under the value column; if single-line is preferable, pass the value through
`truncateToWidth` before building rows or use a `Table`.

---

## 5. Progress + status rows

`progressRow(theme, label, fraction, status)`: `Row` of three cells, the bar takes all spare width.

```ts
new Row({ gap: " ", children: [
  { content: new TruncatedText(theme.fg("muted", label)), width: 14, minWidth: 6 },
  { content: new ProgressBar(fraction, { maxWidth: 40, style }), grow: 1, minWidth: 6 },
  { content: new TruncatedText(status), width: visibleWidth(status) },
]});
```

- `fraction === undefined` draws the indeterminate (empty-glyph) bar; there is no animation: pair with a Loader row when the user needs liveness.
- Do not use `showPercentage` here: put the percentage in the status cell so columns line up across rows (`60%`, `waiting`).
- `maxWidth` limits the bar, not the row; the spare space stays blank to the right of the bar and before the status: use `grow` on a spacer or
  skip `maxWidth` and let the bar fill the line (the demo at 80 cols shows the status flush right because the bar's slot is `grow: 1`).
- For a stacked list of tasks with a spinner and overall bar: `examples/loading-progress.ts`.

---

## 6. Collapsible sections

`Accordion(theme, sections)`: one `Disclosure` per section, chevron from `theme.nav.expand/collapse`, `toggle(i)` from your key handler.

```ts
const d = new Disclosure({ summary, body: s.body, expanded: false });   // body: () => Component, built lazily
item.open.setExpanded(!item.open.expanded);                              // then refresh the summary text (chevron)
```

- `Disclosure` is controlled and has no chevron: the summary component reads shared text you update when toggling. Cache the summary rows so the
  Disclosure can keep a stable array.
- The body factory runs on the first expanded render only; expensive bodies cost nothing while collapsed. Bodies are kept across collapse/expand.
- A collapsed preview: `collapsedBody` + `maxCollapsedRows` + `collapsedHint: n => theme.fg("dim", `... ${n} more`)`.
- Nested trees of collapsibles: `examples/tree-disclosure.ts` (TreeView owns hierarchy, one Disclosure for details).

---

## 7. Status strip (one line, drops low-priority parts)

```ts
new MetricRow(parts.map(p => ({ value: p.text, priority: p.priority })),
  { separator: theme.sep.dot, overflow: "drop", paddingX: 1, style: s => theme.fg("muted", s) });
```

`theme.sep.dot` already contains surrounding spaces. Observed: `main · 3 files · ahead 1` at 80 cols; at 12 cols only `main` remains.
Use `value: undefined` to omit a metric conditionally (e.g. `failed > 0 ? "2 failed" : undefined`).

---

## Layout quick picks

| Goal | Pick |
|---|---|
| Stack of blocks, natural heights | `Container` |
| Exact total height, one region grows | `Stack({ height, children: [{ content, grow: 1 }] })` |
| N equal columns | `Row` with `grow: 1, minWidth` per child |
| Fixed label + flexible value | `Row` with `width` for the label and `grow: 1` for the value (or `KeyValueList`) |
| Two panes with collapse | `SplitPane({ narrowPane })` |
| Frame / tint | `Box` (border or `bgFn`) |
| Titled region with a rule | `Section` |
| Fixed-height scroll area | `ScrollView({ height })` (inside SplitPane/Row it gets `setHeight`) |
| Own proportional math | `allocateLayoutSpace([{ fixed?, grow?, min?, max? }], available)` |

---

## Observed behavior of the shipped examples (headless, default dark theme)

`bun scripts/render-example.ts <file> <widths>`; every example had zero overflowing rows at 120, 80, 40, 24, 16 and 10 columns.

| Example | 120 | 80 | 40 | Notes |
|---|---|---|---|---|
| `metrics-card.ts` | 3 columns, 14 rows | 2 columns, 16 rows | 1 column, 28 rows | Long mount path wraps inside the card; delta stays right-aligned until the title needs the space. |
| `tabbed-panel.ts` | tab bar 1 row | 1 row | tabs shrink to `Ac`/`Lg`, hint wraps to row 2 (9 rows) | Activity table drops the Event column width first (priority 0). Logs ScrollView keeps its 6-row height. |
| `tree-disclosure.ts` | full rows, scrollbar track | same | long file name ends in `…`, status glyph lost | 7-row window + scrollbar; the detail pane rewraps. |
| `data-table.ts` | 6 columns, Note column absorbs spare width | Region hidden (< 90) | Requests, Note and Region hidden (3 columns left) | Thresholds are `hideBelow`; at 30 columns Name shrinks with `…` (priority 3 outlives Status/p99 which never truncate). |
| `loading-progress.ts` | bar capped at 48 cells | same | bar shrinks, long step labels clipped with `…` | `Esc to cancel` metric is dropped first (lowest priority). Not stable-ref (Loader animates). |
| `sidebar-main.ts` | sidebar + Markdown main | main only below 70 (`narrowPane`) | main only, scrollbar | Header line shows `Title n/N` in both modes. |
| `layout-recipes.ts` | two cards side by side | two cards (breakpoint 48) | stacked cards | Accordion/status strip are single column everywhere. |
