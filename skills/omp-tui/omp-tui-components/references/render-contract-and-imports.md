# Render contract, importability, and dashboard helpers

Verified against `@oh-my-pi/pi-tui` 18.12.2 (paths relative to `pi-tui/src` unless noted).

## 1. Render contract in practice

The authoritative text is the doc comment on `Component` (`tui.ts:232-245`):

1. `render(width)` returns rows owned by the component; callers never mutate them.
2. Unchanged content => the exact same array reference. Changed content => a new reference. Reference equality is the engine's proof
   that rows are byte-identical (containers memoize on it, and the TUI derives the frame's stable prefix from it).
3. A component that mutates a previously returned array in place must implement `RenderStablePrefix`. That type is named in the comment but is not
   defined anywhere in 18.12.2 (UNVERIFIED how the engine would consume it): never mutate; return a fresh array.

What this means for builders:

| Pattern | Do |
|---|---|
| Static widget | Build once; `render` returns the child's array. |
| Data changes | Compare a key (`JSON.stringify(data)`), rebuild/`setText` only when different; return the new array. |
| Component returning a fresh array every call (TabBar, Loader, hand-written `rows.map`) | Cache by `(width, input)`; or wrap with `stableRows` (`examples/tabbed-panel.ts`) so equal rows keep the old reference. A Loader cannot be stable (it animates). |
| Theme change | The host runs `ui.invalidate()` (`pi-coding-agent/src/modes/interactive-mode.ts:2529`) which calls `invalidate()` down the tree. Rebuild anything with baked colors there. |
| Teardown | The host calls `dispose()` when a widget is replaced/cleared (`extension-ui-controller.ts:394-398`). Stop timers there. `Container.dispose()` cascades; leaf `Text` needs none. |
| Fixed row width | Every row must be `<= width` visible cells. Use `visibleWidth`, `truncateToWidth(text, w, Ellipsis.Omit?)`, `wrapTextWithAnsi`, `fitLayoutLine` (exact width). Never use `String.length`/`padEnd` on styled text. |

`Container.render` renders every child every frame (renders may have side effects) but skips re-concatenating when all child arrays are unchanged
(`tui.ts:605-640`). `Box`, `Row`, `Stack`, `Section`, `Disclosure`, `ScrollView` memoize the same way, so one fresh-array child defeats memoization for the whole
ancestor chain (harmless to correctness, costs repaint work).

### Widget factory and theme

`ctx.ui.setWidget(key, content, { placement })` accepts `string[]` or `(tui, theme) => Component` (`ExtensionUiComponentFactory`,
`chat/extension-types.ts:7`). The controller wraps `string[]` as `Text(line, 1, 0)` rows capped at `MAX_WIDGET_LINES = 10` plus a `... (widget truncated)` line
(`extension-ui-controller.ts:50, 400-411`); it calls the factory as `content(this.ctx.ui, theme)` (`:414`). Components are placed in a Container, so they must not
rely on being the only child.

- The `theme` argument is the `Theme` instance active at creation. `setTheme()` assigns a NEW instance to the module singleton (verified headlessly: the old
  reference keeps the old palette), so a widget built once keeps its original colors unless you rebuild it. The source shows the host invalidating, not re-running
  factories (UNVERIFIED whether any path re-runs them): re-call `setWidget` from your own refresh/`session_start` handlers if live theme switching matters.
- Do not import the `theme` singleton from `@oh-my-pi/pi-tui` in extension code. `chrome/dynamic-border.ts:5-13` documents that when code is loaded through jiti or a second module
  graph the singleton may be `undefined` (issue #5366). Helpers that use the singleton internally (`getMarkdownTheme()`, `DynamicBorder`'s default color) degrade or
  use a different theme instance; pass explicit stylers built from the factory theme instead.

## 2. What an extension can import

Package `exports` (`pi-tui/package.json`): `.`, `./theme`, `./theme/defaults`, `./theme/*`, `./render`, `./chrome`, `./tools`, `./status-line`, `./*`, `./components/*`,
`./native/*`, `./*.js`. `main` is `./src/index.ts` (TypeScript source), types from `./dist/types`.

### From the package root `@oh-my-pi/pi-tui` (`src/index.ts`) - all verified present at runtime

| Group | Exports |
|---|---|
| Display | `Text`, `TruncatedText`, `Spacer`, `Box` (+`BoxBorder`), `Section`, `KeyValueList`, `MetricRow`/`formatMetric`/`formatMetricRow`, `ProgressBar`/`renderProgressBar`/`progressFraction`, `Table`/`renderTableRow`, `TabBar`, `TreeView`/`treeRowPrefix`, `Disclosure`, `Loader`/`CancellableLoader`/`SPINNER_ADVANCE_MS`, `Markdown`/`renderInlineMarkdown`/`fencedCode`, `Image`/`ImageBudget` |
| Layout | `Stack`, `Row`, `SplitPane`, `ScrollView`, `allocateLayoutSpace`, `fitLayoutLine`, `renderLayoutContent`, `layoutSize`, `layoutInsets`, `HeightConstrainedComponent`, `LayoutContent`, `LayoutRect`, scroll-viewport helpers (`viewportRange`, `scrollOffsetForRow`, `centeredViewportRange`, `scrollbarThumbRange`, `cursorColumnWindow`) |
| Core | `Component`, `Container`, `TUI`, `Focusable`, `OverlayOptions`, `CURSOR_MARKER` |
| Text utils | `visibleWidth`, `truncateToWidth`, `wrapTextWithAnsi`, `padding`, `centerLine`, `sliceByColumn`, `replaceTabs`, `Ellipsis`, `getPaddingX`, `setTuiTight` |
| Theme | `Theme` (class/type), `theme` (singleton, avoid), `getMarkdownTheme`, `getSymbolTheme`, `setTheme`, `onThemeChange`, `ensureThemeSync`, `fgOrPlain`, `ThemeColor` |
| Input/keys | `matchesKey`, `Key`, `KeyId`, keybindings; interactive components (`Input`, `Editor`, `SelectList`, `SettingsList`, `Form`, `MenuSelection`, `WizardStep`: see `omp-tui-interactive`) |

### Not in the root: use a subpath (verified with `bun` import; the shared `check.sh` path-mapper cannot typecheck these)

| Import | What a dashboard builder gets |
|---|---|
| `@oh-my-pi/pi-tui/chrome` | `DynamicBorder(colorFn)` (full-width rule using `theme.boxRound.horizontal`), `renderSegmentTrack`, `OverlayPanel`, `PanelRows`/`PanelDivider`, `StreamingPanelContent`, message frames, diff/error blocks (see `omp-tui-chrome`) |
| `@oh-my-pi/pi-tui/chrome/format` | `renderAsciiBar(fraction, width = 24, theme?)` -> `[███░░░] 42%` string (uses `renderProgressBar`), `formatCoarseDuration(ms)` (`12s`, `3m`, `5h`, `2d`), `formatProviderName`. Not re-exported by `chrome/index.ts`, import the file path |
| `@oh-my-pi/pi-tui/render`, `/tools`, `/status-line` | tool cards, tree-list, status-line segments (siblings `omp-tui-tool-rendering`, `omp-tui-chrome`) |
| `@oh-my-pi/pi-tui/components/<name>` | each component file individually (same classes as the root) |

Rule of thumb: import from the root unless the table says otherwise. Typecheck extension code in the extension's own repo (its `node_modules` resolves package `exports`).

## 3. Chart and table helpers - what exists, what is usable

| Helper | Verdict |
|---|---|
| `Table`, `renderTableRow` (`components/table.ts`) | Usable. Fixed-width columns, priority shrinking. No header/auto-size: `examples/data-table.ts` adds both. |
| `formatMetricRow`, `MetricRow` | Usable for inline stat strips with priority-based dropping. |
| `ProgressBar`, `renderProgressBar`, `theme.progress.filled/empty` | The only built-in bar. Compose it into label+bar+status rows (`progressRow` in `examples/layout-recipes.ts`). |
| `renderAsciiBar` (`chrome/format.ts:59`) | Quick string bar with `[ ]` frame and shimmer on indeterminate. |
| `src/charts/{chart-plan,chart-svg,table-data}.ts` | INTERNAL. They analyze Markdown tables (`analyzeTable`), plan a chart (`planChart`/`buildChart`) and emit SVG (`renderChartSvg(spec)` at `chart-svg.ts:242`). The host rasterizes the SVG into an inline image under numeric tables in assistant answers (`chat/table-chart.ts`, `tui.autoGraph`). None of it is exported from the root and it needs an image-capable terminal. A text-mode dashboard cannot use it. |
| Sparklines / histograms | No reusable helper exists in `pi-tui` (the usage dashboard builds its own, `overlays/usage-dashboard.ts:1317`). Build with block glyphs `▁▂▃▄▅▆▇█` and `visibleWidth`, or use `ProgressBar` rows. |
| Number/time formatting | `@oh-my-pi/pi-utils` (`format.ts`): `formatDuration(ms)` -> `1.5s`/`30m15s`, `formatNumber(n)` -> `1.5K`, `formatBytes`, `formatAge(seconds)` -> `3h ago`, `formatPercent(ratio)` -> `42.0%`, `pluralize`, `formatCount(label, n)`. |
| Glyphs | `theme.status.{success,error,warning,info,pending,running,disabled,aborted,done}`, `theme.nav.{cursor,selected,expand,collapse,back}`, `theme.tree.*`, `theme.progress.*`, `theme.sep.*`, `theme.boxRound/boxSharp/boxDotted`, `theme.getSpinnerFrames()`. Presets (unicode/nerd/ascii) are handled by the theme. Note `status.pending` is the emoji `⏳` (2 cells wide) in the unicode preset: prefer `theme.sep.dot.trim()` or `status.disabled` for compact lists. |

## 4. Headless checking

`scripts/render-example.ts <module> [widths]` loads a module whose default export is a `(tui, theme) => Component` factory (or a Component), uses the real default dark
theme (`ensureThemeSync()`), a stub `TUI` for Loader, renders at 120/80/40, flags any row wider than the width, and reports whether two renders returned the same array
(stable-ref; expected `false` only for animated components). Run it from a folder where `@oh-my-pi/pi-tui` resolves (an extension repo), e.g.
`bun scripts/render-example.ts examples/data-table.ts 120 80 50 30`. The full preview/lint tooling lives in `omp-tui-preview`.

Stub `TUI` for components that need one (Loader/CancellableLoader):

```ts
const tui = { requestRender() {}, requestComponentRender() {}, synchronizedOutput: false, lastFrameCostMs: 0 } as unknown as TUI;
```
