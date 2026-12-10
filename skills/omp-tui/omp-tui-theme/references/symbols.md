# Symbols and glyph presets

Verified against `@oh-my-pi/pi-tui` 18.12.2: `src/theme/symbols.ts` (data), `src/theme/theme-class.ts:485-807` (accessors).
Full per-key values for all three presets: `symbols-table.md` (270 keys). Live view: `bun scripts/theme-swatch.ts --symbols`.

## Presets

| Preset | Glyph set | Needs |
|---|---|---|
| `unicode` | BMP symbols + emoji (`✔ ✘ ⚠ │ ─ ╭`) | any modern terminal font (default when nothing configured) |
| `nerd` | Private Use Area icons (`U+F00C`...) + box-drawing | Nerd Font, **or** a terminal answering the Glyph Protocol (omp registers its own icon bundle, `glyph-protocol.ts`; `interactive-mode.ts:2549` auto-upgrades an unconfigured `unicode` to `nerd` once confirmed) |
| `ascii` | `[ok] [!!] [~] [x] -> |-- +-+ -` | everything; the correct "plain text" look |

The user's choice comes from `~/.omp/agent/config.yml` `symbolPreset:` (this machine: `nerd`), a theme may also set
`symbols.preset` / `symbols.overrides` / `symbols.spinnerFrames` in its JSON (`schema.ts:44-48`; settings override wins, `loader.ts:179`).
`Theme.getSymbolPreset()` returns it. Presets change at runtime (`setSymbolPreset`), producing a NEW `Theme` instance, so glyphs
captured at construction time go stale: read glyphs from the current theme in `render()`.

## Accessors

Two equivalent ways: `theme.symbol("status.success")` (typed `SymbolKey`) or the grouped getters below. Each getter allocates a
small object per call; hoist `const s = theme.status` out of loops. `theme.styledSymbol(key, color)` = `theme.fg(color, theme.symbol(key))`.

| Getter | Members | Notes |
|---|---|---|
| `theme.status` | `success error warning info pending disabled enabled running shadowed aborted done` | semantic states; pair with `success/error/warning/accent/muted/dim` |
| `theme.nav` | `cursor selected expand collapse back` | `cursor` is the selection marker (`❯`, `>`) |
| `theme.tree` | `branch last vertical horizontal hook` | `branch`/`last` are 2-3 cells wide (`├─`, `\|--`) |
| `theme.progress` | `filled empty` | bar fill glyphs (`━ ─`, `= -`) |
| `theme.boxRound` | `topLeft topRight bottomLeft bottomRight horizontal vertical` + `cross teeDown teeUp teeRight teeLeft` | the tees/cross are borrowed from `boxSharp` (no rounded variants exist, `theme-class.ts:561-568`) |
| `theme.boxSharp` | the 6 above + `cross teeDown teeUp teeRight teeLeft` | the glyphs omp tables use |
| `theme.boxDotted` | `horizontal vertical` | transient selection outlines |
| `theme.sep` | `powerline powerlineThin powerlineLeft powerlineRight powerlineThinLeft powerlineThinRight powerlineCapLeft block space asciiLeft asciiRight dot slash pipe` | **`dot`, `slash`, `pipe` include their own surrounding spaces** (3 cells: ` · `, ` / `, ` │ `) |
| `theme.icon` | `model plan prewalk goal pause loop folder worktree scratchFolder file git branch pr pin tokens context cost subscription advisor advisorClosed time omp ghost agents job cache cacheMiss input output throughput host session package warning rewind auto fast extensionSkill extensionTool extensionSlashCommand extensionMcp extensionRule extensionHook extensionPrompt extensionContextFile extensionInstruction vimNormal vimInsert vimVisual vimVisualLine mic camera` | `icon.search`, `icon.intelligence`, `icon.vimReplace` exist as keys but have NO getter member: use `theme.symbol("icon.search")` |
| `theme.cmd` | 40+ slash-command icons (`action prompt extension settings gear ... cart`) plus aliases of `icon.*` | **empty string in the ascii preset**; collapse the icon column when empty (`getSlashCommandTypeIcon`, `tui-adapters.ts:353`) |
| `theme.thinking` | `minimal low medium high xhigh max autoPending` | strings like `◔ low` / `[low]`: glyph + label |
| `theme.checkbox` | `checked unchecked` | |
| `theme.radio` | `selected unselected` | |
| `theme.format` | `bullet dash bracketLeft bracketRight` | `⟦ ⟧` unicode, `⟨ ⟩` nerd, `[ ]` ascii |
| `theme.md` | `quoteBorder hrChar bullet colorSwatch` | markdown rendering glyphs |
| `theme.spinnerFrames` / `getSpinnerFrames("status" \| "activity")` | frame array | unicode braille, nerd clock faces / braille, ascii `\| / - \` |
| `theme.getLangIcon(lang)` / `getLangIconStyled(lang)` | | maps `ts`, `python`... to `lang.*`; styled version tints JS/Python/Ruby/Julia with brand colors |

Keys with NO getter (use `theme.symbol(key)`): `context.speculation`, `context.compaction`, `advisor.rail`, `skill.rail`, `lang.*`
(except via `getLangIcon`), `chip.image|video|paste`, `tab.*` (settings tabs), `tool.*` (tool identity icons), `key.*` (keycaps).

## Essentials per preset

| key | unicode | nerd | ascii |
|---|---|---|---|
| `status.success` | `✔` | U+F00C | `[ok]` |
| `status.error` | `✘` | U+F00D | `[!!]` |
| `status.warning` | `⚠` | U+F12A | `[!]` |
| `status.info` | `ⓘ` | U+F129 | `[i]` |
| `status.pending` | `⏳` | U+F254 | `[*]` |
| `status.disabled` | `⦸` | U+F05E | `[ ]` |
| `status.enabled` | `●` | U+F111 | `[x]` |
| `status.running` | `⟳` | U+F110 | `[~]` |
| `status.shadowed` | `○` | U+F10C | `[/]` |
| `status.aborted` | `⏹` | U+F04D | `[-]` |
| `status.done` | `•` | `•` | `*` |
| `nav.cursor` | `❯` | U+F054 | `>` |
| `nav.selected` | `➤` | U+F178 | `->` |
| `nav.expand` | `▸` | U+F0DA | `+` |
| `nav.collapse` | `▾` | U+F0D7 | `-` |
| `nav.back` | `⟵` | U+F060 | `<-` |
| `tree.branch` | `├─` | `├─` | `\|--` |
| `tree.last` | `└─` | `└─` | `'--` |
| `tree.vertical` | `│` | `│` | `\|` |
| `tree.horizontal` | `─` | `─` | `-` |
| `tree.hook` | `└` | `└` | `'-` |
| `progress.filled` | `━` | `━` | `=` |
| `progress.empty` | `─` | `─` | `-` |
| `sep.powerline` | `▕` | U+E0B0 | `>` |
| `sep.dot` | ` · ` | ` · ` | ` - ` |
| `sep.slash` | ` / ` | U+E0BB | ` / ` |
| `sep.pipe` | ` │ ` | U+E0B3 | ` \| ` |
| `checkbox.checked` | `☑` | U+F14A | `[x]` |
| `checkbox.unchecked` | `☐` | U+F096 | `[ ]` |
| `radio.selected` | `◉` | U+F192 | `(o)` |
| `radio.unselected` | `○` | U+F10C | `( )` |
| `format.bullet` | `•` | U+F111 | `*` |
| `format.dash` | `—` | `–` | `-` |
| `format.bracketLeft` | `⟦` | `⟨` | `[` |
| `format.bracketRight` | `⟧` | `⟩` | `]` |
| `md.quoteBorder` | `▏` | `│` | `\|` |
| `md.hrChar` | `─` | `─` | `-` |
| `md.bullet` | `•` | U+F111 | `*` |
| `md.colorSwatch` | `■` | `■` | `[]` |
| `advisor.rail` | `▎` | `▎` | `\|` |
| `skill.rail` | `▎` | `▎` | `\|` |

Box-drawing (`boxRound.*`, `boxSharp.*`, `boxDotted.*`): identical in `unicode` and `nerd` (`╭ ╮ ╰ ╯ ─ │` / `┌ ┐ └ ┘ ┼ ┬ ┴ ├ ┤` / `┄ ┆`); `ascii` replaces every corner and junction by `+`,
horizontals by `-`, verticals by `|` (dotted vertical `:`).

## Width and emptiness traps (measured with `visibleWidth`)

- Glyph widths differ per preset. `status.success` is 1 cell in unicode and nerd, **4 cells in ascii (`[ok]`)**; `status.pending` is **2 cells in unicode (`⏳`)**.
  Never assume a one-cell glyph column; measure the glyphs you will actually print (see `alignColumns` in `examples/columns.ts`).
- Keys whose value is not exactly 1 cell (excluding `key.*`, `thinking.*`): unicode 96 (emoji `icon.*`/`cmd.*`/`lang.*`/`tab.*`/`tool.*`, plus `status.pending`, `tree.*`, `sep.dot|slash|pipe`), nerd 4 (`tree.branch`, `tree.last`, `sep.dot`, empty `lang.default`), ascii 182 (all the `[ok]`-style text glyphs).
- Some values are intentionally **empty**: `sep.powerlineCapLeft` (unicode, ascii), `key.joiner` (unicode), `lang.default` (nerd), `icon.plan|prewalk|goal` and every `cmd.*` (ascii). Do not unconditionally append a space after a glyph: `glyph ? glyph + " " : ""`.
- Nerd PUA glyphs are 1 cell by `visibleWidth` but some fonts draw them wider and overlap the next cell; keep a following space.
- `sep.dot` etc. contain spaces already. `["a","b"].join(theme.sep.dot)` is right; `join(" " + theme.sep.dot + " ")` double-spaces.
- There is no `theme.box` (the extension KB mentions it): the rounded set is `theme.boxRound`, the square one `theme.boxSharp`.

## Spinner frames

`theme.spinnerFrames` (alias of `getSpinnerFrames("status")`), `getSpinnerFrames("activity")` (`symbols.ts:1477-1496`):
unicode status `⣾⣽⣻⢿⡿⣟⣯⣷`, activity `⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`; nerd status = 12 clock-face PUA glyphs, activity same braille; ascii status `| / - \`, activity `- \ | /`.
Pick a frame from time, not a counter you must remember to bump: `frames[Math.floor(Date.now() / 80) % frames.length]` (omp advances every 80 ms, `SPINNER_ADVANCE_MS`, `components/loader.ts:16`).
