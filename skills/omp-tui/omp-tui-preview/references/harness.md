# How the preview harness works

Verified against `@oh-my-pi/pi-tui` 18.12.2 (paths below are relative to that package unless prefixed
`pi-coding-agent/`). Code: `scripts/lib/harness.ts` (core), `scripts/lib/resolve.ts` (pi-tui lookup),
`scripts/lib/ansi.ts`, `scripts/lib/lint-rules.ts`.

## Pipeline

```
preview.ts <module>
  1. findTuiRoot()          locate @oh-my-pi/pi-tui (target's node_modules -> cwd -> ~/.bun/install/global -> ~/.omp/plugins)
  2. ensureResolvable()     if the module cannot resolve "@oh-my-pi/pi-tui" itself, re-exec once with NODE_PATH
  3. import utils/theme     src/utils.ts (visibleWidth, truncateToWidth), src/theme/loader.ts, src/theme/theme.ts
  4. loadTarget()           import the user module, pick the export, classify it (component | factory | class | lines)
  5. for theme x width      makeTheme() -> create instance -> render(width) -> checkRows() + checkStability() + bench
  6. optional --keys        handleInput(raw) per step on the FIRST width, re-render after each step
  7. report                 plain / ANSI frames, issues, optional HTML / JSON; exit 1 on any FAIL
```

## The real Theme (not a mock)

`makeTheme(name, preset)` calls pi-tui's own loader, so every token, glyph preset and color mode is the
shipping one:

- `loadThemeSync(name, { mode, symbolPresetOverride })` - `src/theme/loader.ts:191`; `createTheme(json, opts)` - `:148`.
  Built-in names: `dark`, `light` plus ~50 in `src/theme/defaults/` (`dark-nord`, `dark-dracula`, ...). Custom
  themes in the omp themes dir resolve by name; a path to a `.json` file also works (`--theme ./my.json`).
- `setThemeInstance(theme)` - `src/theme/theme.ts:339` installs it as the *global* `theme`, so code that does
  `import { theme } from "@oh-my-pi/pi-tui"` (SelectList, Markdown, getSelectListTheme()) styles with the same
  instance. Without this, pi-tui helpers fall back to unstyled output (see `getSelectListTheme`, `tui-adapters.ts:321`).
- Symbol preset (`--symbols unicode|nerd|ascii`) is `symbolPresetOverride`; `theme.status.*`, `theme.sep.*`,
  `theme.boxSharp/boxRound/boxDotted.*`, `theme.nav.*`, `theme.tree.*`, `theme.progress.*` change glyphs
  (`theme-class.ts:510-620`). ASCII preset yields `[ok]`-style markers and `+ - |` boxes.
- `--theme none` passes `undefined` as the theme: exercises the **themeless fallback** (notifications, print mode, RPC).
- Color mode: truecolor by default, `--color 256color` for 256.

Both modules are imported from the *same* pi-tui copy the harness located, and Bun caches modules by path, so the
user module and the harness share one `theme` singleton. If your project pins a different pi-tui than the global
one, run the preview inside the project (it is found through the target's `node_modules`) or pass `--tui-root`.

## The fake TUI host

Factories get `(tui, theme, keybindings, done)` in `ctx.ui.custom()` (`pi-coding-agent/src/modes/controllers/extension-ui-controller.ts:1275-1330`)
and `(tui, theme)` in `setWidget` (`src/chat/extension-types.ts:8`). The harness passes:

| arg | what the harness provides |
|---|---|
| `tui` | Proxy object: `terminal {columns, rows, write, ...}`, `requestRender()` (counted), `setFocus`; any other member is a **no-op stub that is reported** as a note ("component used members the harness only stubs") |
| `theme` | the real Theme (or `undefined` with `--theme none`) |
| `keybindings` | `KeybindingsManager.inMemory()` from `src/app-keybindings.ts:623` |
| `done(v)` | recorded; the frame after the key that called it is annotated `component called done(<v>)` |

Not simulated: real terminal I/O, overlay compositing/anchoring (`OverlayOptions` are ignored: you see the component
alone at the width you pass), mouse, focus, Kitty keyboard protocol (keys are sent in legacy encoding), image
protocols, theme hot-swap, async host state. A component that depends on those needs a real session (see
`loading-and-testing-in-omp.md`).

## What gets classified as what

`loadTarget()` picks the export: `--export` > `preview` > `default` > the only component-like export. Then:

| export looks like | kind | how it is built |
|---|---|---|
| object with `render()` | component | used as is |
| `class` | class | `new C(tui, theme, keybindings, done)` |
| function whose first param is `tui/_tui/ui/host/ctx` | factory | `await fn(tui, theme, keybindings, done)` |
| function whose first param is `width/w/cols/columns/maxWidth` | lines | `fn(width, theme)` -> `string[]` |
| other function | probe | tried as factory (must return an object with `render`), else as a lines fn |

Force it with `--kind component|factory|lines|class`. A pure `renderXLines(state, width, paint)` needs data: write an
adapter module that default-exports `(width, theme) => string[]` (`examples/adapter-worktrunk.ts`).

## Checks (issue codes)

| code | level | meaning |
|---|---|---|
| `OVERFLOW` | FAIL | `visibleWidth(row) > width`. `visibleWidth` is ANSI/CJK/emoji aware (`src/utils.ts`). Shown inline as `<== OVERFLOW +N` |
| `NEWLINE_IN_ROW` | FAIL | a row contains `\n`/`\r`: every array element must be ONE physical row |
| `NOT_ARRAY` / `NOT_STRING` | FAIL | `render()` did not return `string[]` |
| `RENDER_THREW` / `INPUT_THREW` / `LOAD_FAILED` | FAIL | exception in render / handleInput / construction |
| `STYLE_LEAK` | warn | row ends with an unclosed SGR style (bold/fg/bg still on): it bleeds into the next row |
| `NON_ASCII_IN_ASCII_PRESET` | warn | with `--symbols ascii`, rows still contain non-ASCII (hard-coded glyphs; `...` U+2026 from `truncateToWidth` is exempt) |
| `NONDETERMINISTIC` | warn | two consecutive renders with identical inputs differ (time/random/IO in render, or animation) |
| `MUTATED_IN_PLACE` | warn | the array returned by render #1 changed after render #2 (breaks the render contract, `src/tui.ts:234-245`) |
| `SLOW_RENDER` | warn | average render > 8 ms (it runs every frame) |
| `SRC-<rule>` | warn | source scan of the module file: raw ANSI (`TP001`), hex (`TP002`), box glyphs (`TP003`), status glyphs (`TP004`), unknown theme members (`TP006`), color libs (`TP007`) |
| `UNSTABLE_REF` | info | content unchanged but a NEW array each call. The engine can only skip repainting rows when the SAME array comes back (`src/tui.ts:234-245`); pi-tui's own leaf components behave like this, so it is informational. The scaffolded widget memoizes and does not trigger it |
| `TRAILING_WS` | info | a row ends in blanks (`trimEnd()` before truncating; KB checklist item 5) |
| `EMPTY` | info | render returned 0 rows |

Exit code: 1 on any FAIL, or on any warn with `--strict`; 2 on usage/load errors.

## Keys (`--keys`)

Comma list, each step re-renders and prints a frame: `down*3,enter`, `text:hello`, `ctrl+c`, `alt+f`, `shift+tab`,
`wait:200` (let timers/promises run), `resize:40` (re-render at a new width). Names: `up down left right home end
pageup pagedown delete insert enter tab shift+tab esc backspace space`. Raw sequences are the legacy xterm
encodings (`down` = `ESC [ B`, `enter` = `\r`); pi-tui's `matchesKey()` accepts them while Kitty mode is off
(`src/keys.ts:67-75`). Steps run on the first width only (`--widths 60,30` prints the key frames at 60).

## Module resolution gotchas (measured with bun 1.4.1)

- `Bun.plugin({ onResolve })` does **not** see nested bare imports of a dynamically imported file. Don't try.
- Setting `process.env.NODE_PATH` at runtime has no effect; it must be set before the process starts. `preview.ts`,
  `snapshot.ts` re-exec themselves once with `NODE_PATH` when the target cannot resolve `@oh-my-pi/pi-tui`
  (guard env `OMP_TUI_PREVIEW_CHILD=1`). Cost: one extra bun start (~1 s on Windows).
- `bun test` ignores `NODE_PATH` but honours a `tsconfig.json` `paths` entry. `scripts/with-node-path.ts --dir <d> <cmd>`
  writes a temporary one (removed afterwards, existing ones untouched) and also sets `NODE_PATH`.
- Library use (`createTestHarness`) never re-execs (`noReexec`): it expects your project's `node_modules`.
- Importing `src/utils.ts` loads the native module: ~0.6 s cold start per process; renders are sub-millisecond.

## Output formats

- default `--plain`: rows with the visible-width ruler `|...|`; `--ansi` prints raw escapes; both flags print both.
- `--html out.html`: one self-contained page, one `<section>` per (theme x width x step), overflowing rows outlined
  in red, issues listed under each frame. Open it in a browser to eyeball real colors.
- `--json`: `{module, export, kind, piTui, frames[{label,width,theme,preset,rows,plain,issues}], issues, notes}`.

## Lint rules (`scripts/lint-widget.ts --rules` prints the same list)

Derived from the UX checklist in `omp-extension-kb/02-tui-conventions.md` section 8 plus facts verified in the source.
Heuristics are regex/lexer-light (comments, strings, regex literals and template text are masked first). Silence
a false positive with `// omp-lint-ignore W003` on the same/previous line or `// omp-lint-disable W003` in the file.

| id | sev | group | what it catches | fix |
|---|---|---|---|---|
| TP001 | error | purity | Raw ANSI escape in source | Style through the Theme: theme.fg("accent", s), theme.bold(s). Literal escapes ignore the active theme and break the themeless path. |
| TP002 | error | purity | Hard-coded hex color | Pick a semantic ThemeColor token ("accent" | "success" | "warning" | "error" | "muted" | "dim" | "text" | "border*" ...); themes remap them for light/dark/colorblind. |
| TP003 | warn | purity | Literal box-drawing/block glyph | Use theme.boxSharp.* / theme.boxRound.* / theme.tree.* / theme.progress.* so the unicode|nerd|ascii preset is respected (the ascii preset cannot show these glyphs). |
| TP004 | warn | purity | Literal status/bullet glyph | Use theme.status.{success,error,warning,info,pending,running,...}, theme.sep.dot, theme.nav.*; pair color with a glyph the preset can swap. |
| TP005 | error | purity | Unknown ThemeColor / ThemeBg token | Tokens are a closed enum (pi-tui src/theme/schema.ts). Use an existing one; do not invent per-extension tokens. |
| TP006 | error | purity | Nonexistent Theme member | Theme has boxSharp / boxRound / boxDotted (no `box`), `symbol(key)` (no `symbols`), and fg()/bold()/... methods (no chalk-style theme.red()/theme.dim()). Colors go through theme.fg(token, text). |
| TP007 | error | purity | Color library import | chalk/picocolors/kleur/ansi-colors bypass the omp Theme. Use the Theme passed to your factory. |
| W001 | error | width | No truncateToWidth on emitted rows | Every row must satisfy visibleWidth(row) <= width. import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui" and end each row builder with truncateToWidth(line, width). |
| W002 | warn | width | String slicing to width instead of truncateToWidth | slice/substring count UTF-16 units, not terminal cells (CJK, emoji, ANSI). Use truncateToWidth(text, width[, ellipsis]). |
| W003 | error | width | .length / padEnd / padStart on styled text | ANSI escapes count as characters. Pad/measure plain text then colorize, or use visibleWidth(styled) and ' '.repeat(Math.max(0, w - visibleWidth(styled))). |
| W004 | info | width | padEnd/padStart used (verify operand is unstyled) | Safe only on plain text. If the operand can contain ANSI/wide chars, pad with visibleWidth(). |
| W005 | warn | width | Width comparison with .length | `s.length > width` is wrong for wide/styled text; compare visibleWidth(s) > width. |
| F001 | warn | fallback | No themeless fallback | Accept `theme?: Theme` and build a Paint via paintWith(theme) with an ASCII/plain variant so notifications, print mode and RPC (no Theme) still render. See assets/widget.ts.tpl. |
| E001 | warn | state | No explicit empty state | Never render a silently blank widget: emit a dim row like " (no items)" when data is empty (KB checklist 8). |
| IO001 | error | io | I/O or async inside render | render() runs every frame. Refresh data out-of-band into a cached snapshot, then call tui.requestRender(); render only formats the snapshot. |
| IO002 | warn | io | Impure value inside render (time/random/timers) | Date.now()/Math.random()/timers in render make output non-deterministic and defeat reference-stable caching. Hold time in state updated by a timer that calls requestRender(). |
| IO003 | error | io | Direct stdout/stderr write | console.log / process.stdout.write corrupt the differential TUI. Use ctx.ui.notify(), a status/widget, or the omp logger. |
| K001 | warn | input | Raw key-code comparison | Use matchesKey(data, Key.up) / getKeybindings().matches(data, "tui.select.up") so user remaps and kitty/legacy encodings work. |
| R001 | info | state | Cached lines without reference-stability | If you cache the rendered array, return the SAME reference while content is unchanged and a NEW array when it changes (tui.ts:234-245). Simplest: don't cache. |

Not detected (needs judgment): color-only meaning (always pair color with a glyph: `paint.mark(tone)`), semantic color
mapping consistency (`success`=done, `warning`=running/dirty, `error`=failed, `muted/dim`=inactive), widgets with no
off switch, swallowing data-source errors, using the `string[]` widget form for unbounded row counts.
