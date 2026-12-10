---
name: omp-tui-theme
version: 0.1.0
description: This skill should be used when styling text in an omp (oh-my-pi) extension TUI - "color my omp widget", "which ThemeColor token", "theme.fg", "status icons / glyphs / nerd font in omp", "align columns with ANSI colors", "visibleWidth truncateToWidth", "padEnd breaks colors", "titled rule header", "themeless fallback / plain text notification", "light and dark theme", "colorblind", "OSC 8 hyperlink", "shimmer text", "theme switches at runtime".
---

# omp-tui-theme: tokens, glyphs, and width-safe text

Foundation layer for every omp extension UI. Verified against `@oh-my-pi/pi-tui` 18.12.2. Siblings: `omp-tui` (hub), `omp-tui-components` (widgets that consume these tokens), `omp-tui-chrome`, `omp-tui-tool-rendering`, `omp-tui-preview` (render at many widths).

## The 7 golden rules

1. **Only semantic tokens.** `theme.fg("success", s)`, never hex, never raw `\x1b[..m`. `ThemeColor` is a closed enum of 61 tokens (`ThemeBg` of 7 is separate and goes through `theme.bg`). Twelve tokens cover almost everything (table below).
2. **Only theme glyphs.** `theme.status.success`, `theme.sep.dot`, `theme.boxSharp.horizontal`, `theme.tree.last`; never literal `✔ · ─ ├`. Glyphs differ per preset (unicode / nerd / ascii) and the user switches presets.
3. **Width through omp, never `.length`.** `visibleWidth`, `truncateToWidth`, `padding`, `sliceByColumn`, `wrapTextWithAnsi` from `@oh-my-pi/pi-tui`. `padEnd` on styled or user text is a bug. Every line returned from `render(width)` must satisfy `visibleWidth(line) <= width`.
4. **Pure renderer with an optional theme.** `render<Thing>Lines(data, width, theme?)`; `theme === undefined` produces unstyled ASCII (notifications, print/RPC mode, logs, tests). Use `Paint` (`examples/paint.ts`).
5. **Read the theme live.** `ctx.ui.theme` at render time. The `theme` argument of widget/overlay factories is a snapshot and goes stale after the user switches theme or symbol preset.
6. **Color is never the only signal.** Pair color with a glyph or word (colorblind, 256-color, `dim` on light themes). Never use green/red hex; `toolDiffAdded` is auto-shifted for colorblind mode.
7. **Quiet by default.** Content in `text`/`muted`; `accent` only for the one thing that matters; rules in `borderMuted`; hints in `dim`. Louder = rarer.

## Decision table

| I want to... | Use | Where |
|---|---|---|
| paint text | `theme.fg(token, s)`, `theme.bold(s)`, `italic`, `underline` | `Theme` |
| highlight a selected row | `theme.bg("selectedBg", paddedRow)` (or `bgFill` if the row has nested resets) | `references/theme-api.md` |
| text on a custom background | `theme.fgOnBg(token, bgToken, s)` | |
| a status marker | `paint.badge("success")` / `theme.styledSymbol("status.success","success")` | `examples/paint.ts` |
| a filled chip / pill | `solidChip(paint, "running", "accent")` | `examples/badge.ts` |
| `[tag]` | `tag(paint, "beta", "warning")` | `examples/badge.ts` |
| a titled rule with right hint | `titledRule(paint, width, {title, hint})` | `examples/rules.ts` |
| a footer of key hints | `keyHints(paint, width, [["enter","open"],["esc","close"]])` | `examples/rules.ts` |
| aligned columns | `alignColumns(rows, {width, flex})` | `examples/columns.ts` |
| clip a label | `truncateToWidth(s, w, paint.ellipsis)`; middle: `truncateMiddleToWidth` | `references/width-and-ansi.md` |
| single-row preview of multi-line text | `previewLine(text, w)` (`@oh-my-pi/pi-tui/render`) | |
| wrap long text | `wrapTextWithAnsi(s, w)`; hanging indent: `wrapPrefixedLine` | |
| animated working text | `ShimmerLine` / `shimmerText(s, theme, palette)` + timer | `examples/shimmer-text.ts` |
| static fade/gradient | `rampText(paint, s, ["dim","muted","accent"])` | `examples/shimmer-text.ts` |
| clickable path / URL | `fileHyperlink(path, label)` / `urlHyperlink(url, label)` (`@oh-my-pi/pi-tui/render`) | `references/width-and-ansi.md` |
| know the terminal's features | `TERMINAL.hyperlinks / imageProtocol / trueColor` | `references/terminal-capabilities.md` |
| see every token and glyph | `bun scripts/theme-swatch.ts` | `scripts/` |

## Semantic color meaning

| Token | Means | Typical use |
|---|---|---|
| `accent` | focus / brand / "this one" | extension title in a rule, selected item, cursor, key to press |
| `success` | ok / done / added | `✔` glyph, `+N`, "passed" |
| `warning` | caution / dirty / in flight | `⚠`, "3 dirty", running-slow, behind-remote |
| `error` | failed / destructive / removed | `✘`, `-N`, "failed", conflicts |
| `text` | primary content | names, values (often terminal default: no escape at all) |
| `muted` | secondary content | labels, counts, inactive tabs, metadata values |
| `dim` | tertiary / chrome-ish | hints, key legends, separators, timestamps, disabled, placeholders |
| `borderMuted` | quiet structure | titled rules, table rules, idle frames |
| `border` / `borderAccent` | frame / focused frame | boxes, overlays, the active card |
| `toolTitle` / `toolOutput` | tool-card labels / raw output | tool renderers |
| `toolDiffAdded|Removed|Context` | diff colors | counts and lines |
| `customMessageLabel` | extension message header | message renderers |

Pair: `success`+`status.success`, `error`+`status.error`, `warning`+`status.warning`, `accent`+`status.running|info`, `muted`+`status.pending`, `dim`+`status.disabled` (`STATUS_TOKEN` in `examples/paint.ts`).
Full 61-token table with hex values for `dark`, `light` and the user's `dark-monokai`: `references/theme-tokens.md`.

## Quick start

```ts
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { truncateToWidth, type Component, type Theme } from "@oh-my-pi/pi-tui";
import { paintFor } from "./paint";          // examples/paint.ts
import { titledRule } from "./rules";        // examples/rules.ts
import { alignColumns } from "./columns";    // examples/columns.ts

function renderLines(rows: string[][], width: number, theme?: Theme): string[] {
  const paint = paintFor(theme);            // theme undefined => plain ASCII, zero escapes
  return [
    titledRule(paint, width, { title: "my-ext", hint: `${rows.length} items` }),
    ...alignColumns(rows.map(r => [paint.badge("success"), paint.fg("text", r[0]!), paint.fg("dim", r[1]!)]), { width }),
  ].map(l => truncateToWidth(l, width));     // belt and braces: never wider than the terminal
}

export default function (pi: ExtensionAPI) {
  pi.registerCommand("my-ext", { handler: async (_a, ctx) => {
    const widget: Component = { render: w => renderLines([["a", "x"]], w, ctx.ui.theme), invalidate() {} }; // live theme
    ctx.ui.setWidget("my-ext", () => widget);
    ctx.ui.notify(renderLines([["a", "x"]], 72).join("\n"));                                              // theme-less
  }});
}
```
Complete runnable version: `examples/themed-widget.ts`.

## Gotchas (all verified)

1. **Stale theme.** Factory/overlay `theme` args are snapshots; every theme or preset switch creates a NEW `Theme` and omp only calls `invalidate()` on old components. Use `() => ctx.ui.theme` per render, memoize per instance in a `WeakMap<Theme,...>` (`paintFor`). Never store ANSI or glyphs in module constants.
2. **`fg("thinkingMax")` throws** in `dark` and `dark-monokai` (token optional and absent). Use `theme.getThinkingBorderColor(level)`. Check `theme.hasColor(token)` for optional ones; `text` can be "terminal default" (`hasColor` false).
3. **`padEnd`/`.length`/`.slice` on styled text:** a red `"hello"` has length 15, width 5. Use `padVisible` (`examples/columns.ts`), `padding`, `sliceByColumn`.
4. **Glyph widths vary:** `status.success` is 1 cell (unicode/nerd) or 4 (`[ok]`, ascii); `status.pending` is 2 (`⏳`); `tree.branch` is 2-3. Some glyphs are empty (ascii `cmd.*`, `key.joiner`). Measure; never hardcode a gutter width.
5. **`sep.dot|slash|pipe` already include spaces** (` · `). `join(theme.sep.dot)`, not `join(" " + dot + " ")`.
6. **`truncateToWidth` third arg is an enum.** A string (`"..."`) silently means `Ellipsis.Omit`. Pass `Ellipsis.Ascii` for `...`. The ellipsis comes after an SGR reset, so it is uncolored. A truncated OSC 8 link stays open until end of row: truncate the label, then wrap with `fileHyperlink`.
7. **`getTheme(name)` / `getThemeByName` ignore the active symbol preset.** `ui.setTheme(themeObject)` is rejected in interactive mode ("Direct theme object not supported"); only names work. Extensions should not switch the user's theme.
8. **No `theme.box`** (the KB says so); use `theme.boxRound` / `theme.boxSharp` (rounded set borrows tees/cross from sharp). `theme.icon` lacks `search`, `intelligence`, `vimReplace` members: use `theme.symbol("icon.search")`.
9. **Do not import the `theme` singleton in an extension.** A separately loaded copy of pi-tui has it unset (omp guards this, issue #2998). Use `ctx.ui.theme` or callback arguments.
10. **No arbitrary gradients.** `shimmerText` sweeps three theme tokens over time and only animates if you re-render (`tui.requestRender()` on a ~66 ms timer, stop it in `dispose()`); `rampText` steps through tokens. `createGradientHighlighter` is HSL-based and theme-blind (editor keywords only).
11. **Headless runs see `TERMINAL.id === "base"`:** no truecolor flag, no hyperlinks, no images. Tests must set the capability they exercise (`setTerminalHyperlinks(true)`).
12. Sub-path imports (`@oh-my-pi/pi-tui/render`, `/render/hanging-wrap`, `/chrome/format`, `/theme/symbols`) resolve at runtime but a root-only tsconfig `paths` mapping cannot typecheck them; `fileHyperlink`, `padToWidth`, `formatBadge` etc. are NOT in the main barrel.

## Tools

```bash
bun ${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-theme/scripts/theme-swatch.ts              # every token + every glyph, user's theme, ANSI colors
bun .../theme-swatch.ts --theme dark --plain --tokens                   # plain text, tokens only
bun .../theme-swatch.ts --preset nerd --symbols                         # glyphs with widths and codepoints
bun .../theme-swatch.ts --compare dark,light,dark-monokai               # token hex per theme
bun .../theme-swatch.ts --list                                          # all 102 built-in + custom themes
bun ${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-theme/scripts/run-examples.ts --widths 100,60,28   # renders the examples in all presets + asserts width safety
```
Both scripts resolve `@oh-my-pi/*` from the global bun install (`OMP_PKG_ROOT` overrides). Captured output: `references/swatch-output.txt`.

## Additional resources

- `references/theme-tokens.md`: all 61 `ThemeColor` + 7 `ThemeBg` tokens grouped, hex per theme, decision table, value semantics (`""`, numbers, `vars`)
- `references/theme-api.md`: every `Theme` method with line numbers, module-level theme API, how extensions obtain and switch themes, runtime-switch checklist, shipping a theme
- `references/symbols.md`: symbol presets, every grouped getter (`status sep box* tree nav icon cmd ...`), per-preset essentials, width/emptiness traps, spinner frames
- `references/symbols-table.md`: all 270 keys x unicode / nerd / ascii
- `references/width-and-ansi.md`: width utility API with `file:line`, import paths, measured `visibleWidth`/`truncateToWidth` behaviour, hyperlink API, render rules
- `references/terminal-capabilities.md`: `TERMINAL` fields, color depth, hyperlinks policy, images, Glyph Protocol, env switches
- `references/swatch-output.txt`: captured plain-text output of `theme-swatch.ts` (default `dark` theme, all presets)
- `examples/paint.ts` (Paint facade), `rules.ts`, `columns.ts`, `badge.ts`, `shimmer-text.ts`, `token-guide.ts` (compile-checked token table), `themed-widget.ts` (complete extension), `demo.ts` (self-test)
- `scripts/theme-swatch.ts`, `scripts/run-examples.ts`, `scripts/_resolve.ts`
