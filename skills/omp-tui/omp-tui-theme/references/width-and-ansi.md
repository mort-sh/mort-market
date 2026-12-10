# Width, ANSI and hyperlink utilities

Verified against `@oh-my-pi/pi-tui` 18.12.2. Line numbers are in `pi-tui/src/` files. Behaviour tables were produced by executing the functions
(headless bun, truecolor), not guessed.

## Import paths (all checked to resolve at runtime)

| Need | Import | Notes |
|---|---|---|
| `visibleWidth truncateToWidth wrapTextWithAnsi Ellipsis padding sliceByColumn sliceWithWidth stripTerminalSequences replaceTabs centerLine applyBackgroundToLine getSegmenter getPaddingX setTuiTight isTuiTight` | `@oh-my-pi/pi-tui` (also `@oh-my-pi/pi-tui/utils`) | main barrel (`index.ts:80`) |
| `Theme ThemeColor ThemeBg theme shimmerText getMarkdownTheme ...` | `@oh-my-pi/pi-tui` (also `/theme`) | `index.ts:75` |
| `TERMINAL TERMINAL_ID detectTerminalId getCellDimensions ImageProtocol` | `@oh-my-pi/pi-tui` (also `/terminal-capabilities`) | `index.ts:73` |
| `fileHyperlink urlHyperlink uriHyperlink urlHyperlinkAlways isHyperlinkEnabled applyHyperlinkSetting fileUriForTerminal` | `@oh-my-pi/pi-tui/render` (or `/render/hyperlink`) | NOT in the main barrel |
| `padToWidth buildTreePrefix getTreeBranch getTreeContinuePrefix getStateBgColor Hasher` | `@oh-my-pi/pi-tui/render` | `render/utils.ts` |
| `formatStatusIcon formatBadge formatMeta formatExpandHint formatMoreItems formatTitle formatErrorMessage truncateMiddleToWidth previewLine flattenLine clipCollapsed TRUNCATE_LENGTHS wrapBrackets formatDiffStats shortenPath formatAge formatBytes formatDuration pluralize` | `@oh-my-pi/pi-tui/render` | `render/render-utils.ts` |
| `WidthAwareText` | `@oh-my-pi/pi-tui/render` | `render/width-aware-text.ts` |
| `wrapPrefixedLine wrapTreeLine wrapGuidedLine` | `@oh-my-pi/pi-tui/render/hanging-wrap` | not re-exported by the barrel |
| `formatProviderName formatCoarseDuration renderAsciiBar describeAsciiBar` | `@oh-my-pi/pi-tui/chrome/format` | not in `chrome/index.ts` |
| `SYMBOL_PRESETS SPINNER_FRAMES` (values) | `@oh-my-pi/pi-tui/theme/symbols` | the main barrel exports only the TYPES (`index.ts:69`) |

Typechecking caveat: sub-path imports (`/render`, `/theme/symbols`, ...) need `moduleResolution: bundler` honoring package `exports`; the shared
`check.sh` sandbox maps only the package root, so skill examples use root imports only.

## Width functions (`utils.ts`)

| Function | Line | Signature / behaviour |
|---|---|---|
| `visibleWidth(str): number` | 342 | terminal columns, ignoring CSI/OSC/APC escapes; tabs = 3 (`DEFAULT_TAB_WIDTH`); OSC 66 scaled spans counted; cached (2048 entries) |
| `truncateToWidth(text, maxWidth, ellipsis?, pad?)` | 176 | clips to `maxWidth` columns keeping ANSI state; `ellipsis`: `Ellipsis.Unicode` (default `…`), `Ellipsis.Ascii` (`...`), `Ellipsis.Omit`; `pad=true` also pads short text to exactly `maxWidth` |
| `wrapTextWithAnsi(text, width): string[]` | 199 | word-wrap preserving/re-opening SGR and OSC 8 per line; hard-breaks long words |
| `wrapLiteralLine(line, width): string[]` | 162 | hard-wrap one row on grapheme boundaries, no trimming (reflow-faithful) |
| `sliceByColumn(line, startCol, length, strict?)` / `sliceWithWidth` | 752 / 153 | substring by columns; `strict=true` drops a wide char that would straddle the end |
| `extractSegments(line, beforeEnd, afterStart, afterLen, strictAfter)` | 203 | cut a hole out of a line (overlay compositing) |
| `padding(n)` | 227 | `n` spaces (0 for n<=0) |
| `centerLine(line, width)` | 234 | centers; truncates if too wide |
| `applyBackgroundToLine(line, width, bgFn)` | 728 | pads to `width` then wraps in `bgFn`, re-opening the bg after inner `\x1b[49m` |
| `replaceTabs(text)` | 220 | tabs -> 3 spaces |
| `stripTerminalSequences(str)` | 424 | remove CSI/OSC/APC, keep visible text (use before `.length`, regex or logging) |
| `getSegmenter()` | 247 | shared `Intl.Segmenter` (grapheme) for cursor/slicing/gradient work |
| `normalizeTerminalOutput(str)` | 522 | Thai/Lao AM vowel decomposition for repaint stability |
| `encodeTextSized(text, {scale,widthCells,...})`, `isOsc66Line`, `osc66MaxScale` | 138 / 491 / 500 | Kitty OSC 66 text sizing (kitty only; multi-row glyphs) |
| `setTuiTight(bool)`, `isTuiTight()`, `getPaddingX(base)` | 758 / 762 / 766 | global "tight" layout: horizontal padding minus 1; call `getPaddingX(1)` instead of a literal `1` for gutters |
| `setHangulCompatibilityJamoWidth` | 79 | host-level per-terminal width override for Hangul jamo |
| `Ellipsis` | 13 | enum re-exported from natives: `Unicode=0, Ascii=1, Omit=2` |

Higher-level helpers (`render/render-utils.ts`, `render/utils.ts`): `padToWidth(text, width, bgFn?)` (pad OR truncate to exactly width, `render/utils.ts:94`),
`truncateMiddleToWidth(text, w)` (keeps both ends, `:215`), `previewLine(text, w, ellipsis?)` (flatten newlines then truncate, `:248`; use this for any
user/model text on a single row), `flattenLine` (`:237`), `clipCollapsed(text, w, expanded)` (`:257`), `getPreviewLines` (`:231`), `cappedHeadLines` (`:225`),
`sanitizeDisplayLines(text)` (CRLF, `\r` overwrites, tabs, `:408`), `wrapBrackets(text, theme)` (`:1070`), `formatMeta(parts, theme)` (muted, joined by `theme.sep.dot`, `:391`),
`formatBadge(label, color, theme)` (`[label]` with theme brackets, `:329`), `formatStatusIcon(status, theme, spinnerFrame?)` (`:291`), `formatTitle(label, theme)` (`:471`),
`formatExpandHint(theme, expanded?, hasMore?)` (`:320`), `formatMoreItems(n, noun)` (`… N more nouns`, `:339`), `formatErrorMessage/Detail`, `formatEmptyMessage` (`:416-436`),
`formatDiffStats(added, removed, hunks, theme)` (`:694`), `TRUNCATE_LENGTHS` (`:185`: TITLE 60, CONTENT 80, LONG 100, LINE 110, SHORT 40, RECAP 280),
`shortenPath(path, home?)` (`:946`), `formatAge/Bytes/Count/Duration/Number/pluralize` (from `@oh-my-pi/pi-utils`, re-exported `:281`).
`WidthAwareText(format: (contentWidth) => string, padX, padY)` (`render/width-aware-text.ts:21`) defers formatting until the render width is known.
`wrapPrefixedLine(prefix, continuationPrefix, content, width)` (`render/hanging-wrap.ts:5`) = hanging-indent wrapping that keeps a bullet/gutter column on continuation rows.
`renderAsciiBar(fraction, width, theme?)` (`chrome/format.ts:59`) = `[████░░░░] 42%` percent bar (shimmered when indeterminate). Interactive building blocks (`ProgressBar`, `TreeView`, `Table`) belong to the components skill.

## Measured behaviour (what bites)

`visibleWidth`:
| Input | Width |
|---|---|
| `"abc"` | 3 |
| `"日本語"`, `"한"`, `"ＡＢ"` | 6, 2, 4 (CJK/fullwidth = 2 per char) |
| `"🙂"`, `"👨‍👩‍👧"` (ZWJ family), `"🇯🇵"`, `"👍🏽"` | 2 each (one grapheme = 2) |
| `"✔"`, `"→"`, `"█▌"`, `"○●★"` | 1 each (ambiguous-width symbols are treated narrow) |
| `"⏳"`, `"✅"`, `"⚠️"` (with VS16) | 2 |
| `"⚠"` (no VS16), `"❤"` | 1 |
| nerd PUA `U+F00C`, `U+F0D57` | 1 (the font may draw wider) |
| `"\t"`, `"a\tb"` | 3, 5 |
| a red `"hello"` (`"\x1b[31mhello\x1b[39m"`) | 5 although `.length` is 15 |
| OSC 8 link around `"click here for the docs"` | 23 (the 60-char string) |

`truncateToWidth("\x1b[31mhello world foo\x1b[39m", 8)` -> `"\x1b[31mhello w\x1b[0m…"`: SGR is closed with `\x1b[0m` BEFORE the ellipsis, so the `…` is uncolored.
Style the ellipsis yourself if it matters, or truncate the plain text first and color afterwards.
- `truncateToWidth("abc", 0) === ""`, `truncateToWidth("abc", 1) === "…"`.
- **Passing a string as the 3rd argument (`""` or `".."`) means `Ellipsis.Omit`** (`utils.ts:193`): you get a hard cut, not your string. Pass the enum.
- Wide chars at the cut: `truncateToWidth("日本語日本語", 5)` -> `"日本…"` (width 5, never 6).
- `truncateToWidth(text, w, e, true)` pads to exactly `w`, including after a wide-char cut (`"日本…"` stays 5).
- A truncated OSC 8 link is **not closed** by the truncation (`…\x1b]8;id=1;URL\x1b\\click h…` has no `\x1b]8;;`). omp's line terminator closes it at end of row (`tui.ts:73`), but any padding or border you append on the same row remains clickable. Truncate the *label* first, then wrap it: `fileHyperlink(path, truncateToWidth(label, n))`.
- `wrapTextWithAnsi` re-opens the SGR at the start of every continuation row and only closes at the very end; wrapped rows are not individually reset. Do not concatenate other styled text after a wrapped row on the same line; the renderer appends `\x1b[0m` per row (`tui.ts:66,73`).
- `wrapTextWithAnsi` on a wrapped link re-emits the `\x1b]8;id=...;URL` opener on each row and closes each with BEL.
- `applyBackgroundToLine("\x1b[31mab\x1b[39m", 6, bg)` -> bg open + text + 4 spaces + bg close: the pad is inside the bg.

## The `padEnd` trap, in one example

```ts
const cell = theme.fg("accent", "main");          // "\x1b[38;2;254;188;56mmain\x1b[39m"  length 27, visible 4
cell.padEnd(10)                                    // adds ZERO spaces (length already >= 10): column misaligned by 6
cell + " ".repeat(10 - cell.length)               // same bug
padVisible(cell, 10)                              // examples/columns.ts: cell + padding(10 - visibleWidth(cell))  -> correct
```
Same for `.length`, `.slice`, `.substring`, `String.prototype.padStart`, `text.split("")` (breaks surrogate pairs and ZWJ emoji), regex `.` on user text. Use `sliceByColumn` / `getSegmenter()`.

## Rules for any string you return from `render(width)`

1. `visibleWidth(line) <= width` for EVERY line. A row wider than the terminal wraps into `ceil(w/width)` physical rows and corrupts the differential renderer's row accounting (`tui.ts:2335-2351`).
   Finish with `truncateToWidth(line, width)`. Truncating is cheap (fast path when it already fits).
2. Measure after styling, not before: `visibleWidth` ignores escapes, so either order gives the same number, but only the final string matters.
3. Pad with `padding(n)` / `padVisible`, never with `' '.repeat(width - text.length)`.
4. Tabs, `\r`, and `\n` inside a row are bugs: run user/tool text through `sanitizeDisplayLines` (multi-line) or `previewLine` (single row).
5. Width of glyphs depends on the active preset (see `symbols.md`): measure `theme.status.success` rather than assuming 1.
6. Keep one blank column of slack against terminals that auto-wrap at the last column when a wide glyph lands there: when in doubt use `width - 1` for decorative right edges.
   (UNVERIFIED as a universal rule; omp's own widgets simply use `truncateToWidth(line, width)`.)

## Hyperlinks (`render/hyperlink.ts`)

| Function | Line | Notes |
|---|---|---|
| `fileHyperlink(path, text, {line?, col?})` | 227 | `file://` OSC 8 (VS Code gets `vscode://file/path:line:col`, `fileUriForTerminal` :53); relative paths resolve against cwd |
| `urlHyperlink(url, text)` | 150 | http/https only; `www.` gets `https://`; other schemes return `text` unchanged |
| `uriHyperlink(uri, text)` | 142 | any URI without control bytes |
| `urlHyperlinkAlways(url, text)` | 168 | ignores capability detection (used for auth prompts), still respects explicit `off` |
| `isHyperlinkEnabled()` | 86 | `off` -> false; `always` -> true; `auto` -> stdout is a TTY AND `NO_COLOR` unset AND terminal supports OSC 8 |
| `applyHyperlinkSetting(mode)` | 112 | host pushes the `tui.hyperlinks` setting; also mutates `TERMINAL.hyperlinks` |

All wrappers return the text unchanged when disabled, so wrapping is always safe. They refuse to double-wrap text that already contains `\x1b]8;`. Always keep the visible text self-sufficient (show the path/URL
or a clear label); never rely on the link alone, since many terminals (and every non-TTY) print plain text. Env overrides: `PI_FORCE_HYPERLINKS=1`, `PI_NO_HYPERLINKS=1` (`terminal-capabilities.ts:419`).
Ghost-link hazard: a wrapped link's visible width is only the label's; measure the wrapped string with `visibleWidth`, never its `.length`.

## Light/dark and colorblind notes for text styling

- Never rely on `dim` alone for meaning: it is the lowest-contrast token (e.g. `#5f6673` on `#121212` in `dark`; `#767676` on near-white in `light`).
- Pair every colored state with a glyph or word (`theme.status.*`, "failed"): colorblind users and 16-color terminals lose hue (`toolDiffAdded` is even auto-shifted to blue in colorblind mode).
- Use `fgOnBg`/`fgResolved` when text sits on a `ThemeBg`; `text` is often "terminal default", which can be near-invisible on a custom background.
- `NO_COLOR` is honored for hyperlinks (`hyperlink.ts:95`); the theme layer itself always emits SGR, so provide the theme-less `PLAIN_PAINT` path for logs and notifications.
