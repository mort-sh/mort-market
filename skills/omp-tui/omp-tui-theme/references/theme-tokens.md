# ThemeColor / ThemeBg token reference

Verified against `@oh-my-pi/pi-tui` 18.12.2. Source of truth: `src/theme/schema.ts:26-86` (`ThemeColor`, 61 tokens),
`:134-142` (`ThemeBg`, 7 tokens), `src/theme/dark.json` and `light.json` (built-in values), `src/theme/defaults/*.json`
(102 built-in themes: `dark`, `light` and 100 in `defaults/`, including `dark-monokai`, the user's configured dark theme in `~/.omp/agent/config.yml`).
The table below is generated (`bun scripts/theme-swatch.ts --markdown-tokens dark,light,dark-monokai`) and the
`examples/token-guide.ts` file is its compile-checked twin (tsc fails if omp adds/removes a token).

## The closed enum: you cannot add tokens

`ThemeColor` is a closed string union. `theme.fg("myCustomColor", ...)` is a type error AND throws at runtime
(`Unknown theme color`, `theme-class.ts:352`). Pick the nearest *semantic* token; never invent one and never hardcode hex.

## Values you will meet in a theme file

| JSON value | Meaning | Source |
|---|---|---|
| `"#rrggbb"` | truecolor (downgraded to 256 on terminals without truecolor) | `color.ts:29-52` |
| `0..255` (number) | 256-palette index, emitted as `38;5;N` | `color.ts:47` |
| `""` (empty) | **terminal default foreground/background** (`\x1b[39m` / `\x1b[49m`). `dark.json` uses it for `text`, `userMessageText`, `toolTitle`... | `color.ts:46` |
| `"varName"` | reference into the theme's `vars` map | `color.ts:61-77` |

Consequences:
- `theme.fg("text", s)` on a default-colored token adds NO color. Use `theme.hasColor(token)` to tell (false for `""` and absent optional tokens).
- Over a custom background (`theme.bg(...)`) use `theme.fgOnBg(token, bgToken, s)` or `theme.fgResolved(token, s)`: they replace a terminal-default token by black/near-white chosen from luminance.
- **`thinkingMax` is optional and ABSENT in `dark.json` and `dark-monokai`: `theme.fg("thinkingMax", s)` throws there.** `assistantMessageText` is also optional but is safe (resolves to terminal default, `theme-class.ts:213-220`). For effort levels call `theme.getThinkingBorderColor(level)` which falls back to `thinkingXhigh` (`theme-class.ts:465-471`).
- Colorblind mode (`setColorBlindMode`) shifts `toolDiffAdded` green toward blue (`loader.ts:145-158`). Always use the token, never literal green.
- `statusLine*` tokens in `dark.json` are 256-palette numbers (e.g. 244, 70, 178): do not assume `#rrggbb`.

## Light vs dark

`theme.isLight` is true when the **status-line background** luma > 0.5 (`theme-class.ts:189,241`), not the chat bubble. Light and dark themes
redefine every token, so the same token has very different hex values (see table: `accent` is `#febc38` in dark, `#5a8080` in light).
That is the whole point of semantic tokens: write `fg("accent")`, and it reads on any surface. Appearance is auto-selected from the
terminal's OSC 11 background / `COLORFGBG` and the user's `theme.dark` / `theme.light` settings (`theme.ts:71-100`).

## Which token for what (decision table)

| I am painting... | Token | Pair with glyph |
|---|---|---|
| title / brand / the focused thing | `accent` | `theme.nav.cursor`, `theme.status.enabled` |
| success, pass, added | `success` | `theme.status.success` |
| failure, destructive, removed | `error` | `theme.status.error` |
| caution, dirty, running-slow | `warning` | `theme.status.warning` |
| labels, secondary values, inactive tabs | `muted` | none |
| hints, key legends, timestamps, placeholders, disabled | `dim` | `theme.status.disabled` |
| body text | `text` (or no styling at all) | none |
| rules and idle frames | `borderMuted` | `theme.boxSharp.horizontal` |
| normal frame | `border` | `theme.boxRound.*` |
| focused/selected frame | `borderAccent` | `theme.boxRound.*` |
| diff counts | `toolDiffAdded` / `toolDiffRemoved` / `toolDiffContext` | none |
| section label inside a tool card | `toolTitle` | none |
| raw tool output | `toolOutput` | none |
| selected row background | `bg("selectedBg", ...)` | `theme.nav.cursor` |
| extension custom-message header | `customMessageLabel` | none |

Usage frequency in omp itself (count of `fg("<token>"` call sites in pi-tui + pi-coding-agent): `dim` 799, `muted` 375, `accent` 323,
`warning` 143, `success` 106, `error` 81, `toolOutput` 52, `toolTitle` 34, `border` 34, `text` 20, `borderMuted` 17, `borderAccent` 5.
Everything else is used 1-9 times: omp's own UI is built from those twelve tokens. So are good extensions.

## Full token table (dark = default dark theme, light = default light theme, dark-monokai = user's theme)

| token | group | dark | light | dark-monokai | use |
|---|---|---|---|---|---|
| `accent` | core | `#febc38` | `#5a8080` | `#fd971f` | Brand/focus color: selected row, active tab, extension title, key the user should press, current item marker. **Avoid:** Do not use for success/failure or for long body text (it is the loudest token). |
| `success` | core | `#89d281` | `#588458` | `#a6e22e` | Completed, ok, passed, added, ahead-of-remote. Pair with theme.status.success. |
| `error` | core | `#fc3a4b` | `#aa5555` | `#f92672` | Failed, denied, destructive, removed, conflict. Pair with theme.status.error. |
| `warning` | core | `#e4c00f` | `#9a7326` | `#e6db74` | Needs attention, dirty, in-progress, behind, risky. Pair with theme.status.warning. |
| `muted` | core | `#777d88` | `#6c6c6c` | `#999999` | Secondary text: labels, metadata values, inactive items, counts, descriptions. |
| `dim` | core | `#5f6673` | `#767676` | `#75715e` | Tertiary text: hints, key legends, separators, placeholders, timestamps, disabled rows. **Avoid:** Never put the only copy of important information in dim; it is the lowest contrast token. |
| `text` | core | `(default)` | `(default)` | `(default)` | Primary readable text. In most themes this is the terminal default foreground (empty string = no SGR color). **Avoid:** Over a custom background use theme.fgOnBg()/fgResolved(); the terminal default may be unreadable there. |
| `border` | border | `#178fb9` | `#547da7` | `#66d9ef` | Normal frame/rule color for panels, rounded boxes and dividers that carry content. |
| `borderAccent` | border | `#0088fa` | `#5a8080` | `#f92672` | Highlighted/focused frame: the active overlay, a selected card, a prompt box. |
| `borderMuted` | border | `#3d424a` | `#b0b0b0` | `#49483e` | Quiet separators and idle frames: titled rules, table rules, inactive panels. Default choice for horizontal rules. |
| `assistantMessageText` | message | `(default)` | `(default)` | `(default)` | Assistant chat text. OPTIONAL: themes may omit it (resolves to terminal default; hasColor() is false). |
| `userMessageText` | message | `(default)` | `(default)` | `(default)` | User chat text (on userMessageBg). |
| `customMessageText` | message | `(default)` | `(default)` | `(default)` | Body of extension-sent custom messages (on customMessageBg). |
| `customMessageLabel` | message | `#b281d6` | `#7e57c2` | `#ae81ff` | Label/header of custom messages (the '[extension-name]' chip). Use for your message-renderer headers. |
| `thinkingText` | message | `#777d88` | `#6c6c6c` | `#75715e` | Model reasoning / thinking blocks; italic grey by convention. |
| `toolTitle` | tool | `(default)` | `(default)` | `#fd971f` | Tool card title and section labels ('Details', 'Response'); often terminal default. |
| `toolOutput` | tool | `#777d88` | `#6c6c6c` | `#999999` | Tool output body text, previews, raw command output. |
| `toolDiffAdded` | tool | `#89d281` | `#588458` | `#a6e22e` | Added lines / +N counts. Colorblind mode shifts this hue toward blue: never hardcode green. |
| `toolDiffRemoved` | tool | `#fc3a4b` | `#aa5555` | `#f92672` | Removed lines / -N counts. |
| `toolDiffContext` | tool | `#777d88` | `#6c6c6c` | `#999999` | Unchanged diff context lines. |
| `mdHeading` | markdown | `#febc38` | `#9a7326` | `#fd971f` | Heading text. |
| `mdLink` | markdown | `#0088fa` | `#547da7` | `#66d9ef` | Link label. |
| `mdLinkUrl` | markdown | `#5f6673` | `#767676` | `#75715e` | Raw URL shown next to a label. |
| `mdCode` | markdown | `#e5c1ff` | `#5a8080` | `#ae81ff` | Inline `code` spans. |
| `mdCodeBlock` | markdown | `#9CDCFE` | `#588458` | `#f8f8f2` | Fenced code block body (fallback when no syntax highlighting). |
| `mdCodeBlockBorder` | markdown | `#777d88` | `#6c6c6c` | `#49483e` | Code-fence border/language tag. |
| `mdQuote` | markdown | `#777d88` | `#6c6c6c` | `#999999` | Block-quote text. |
| `mdQuoteBorder` | markdown | `#3d424a` | `#6c6c6c` | `#49483e` | Block-quote gutter bar. |
| `mdHr` | markdown | `#3d424a` | `#6c6c6c` | `#49483e` | Horizontal rule. |
| `mdListBullet` | markdown | `#febc38` | `#588458` | `#fd971f` | List bullet / number. |
| `syntaxComment` | syntax | `#6A9955` | `#008000` | `#75715e` | Code comments. |
| `syntaxKeyword` | syntax | `#569CD6` | `#0000FF` | `#f92672` | Language keywords. |
| `syntaxFunction` | syntax | `#DCDCAA` | `#795E26` | `#a6e22e` | Function and method names. |
| `syntaxVariable` | syntax | `#9CDCFE` | `#001080` | `#66d9ef` | Variables and identifiers. |
| `syntaxString` | syntax | `#CE9178` | `#A31515` | `#e6db74` | String literals. |
| `syntaxNumber` | syntax | `#B5CEA8` | `#098658` | `#ae81ff` | Numeric literals. |
| `syntaxType` | syntax | `#4EC9B0` | `#267F99` | `#66d9ef` | Type names. |
| `syntaxOperator` | syntax | `#D4D4D4` | `#000000` | `#f92672` | Operators. |
| `syntaxPunctuation` | syntax | `#D4D4D4` | `#000000` | `#f8f8f2` | Brackets, commas, semicolons. |
| `thinkingOff` | thinking | `#3d424a` | `#b0b0b0` | `#49483e` | Effort level 'off' (also fallback for unknown levels). |
| `thinkingMinimal` | thinking | `#5f6673` | `#767676` | `#75715e` | Effort level 'minimal'. |
| `thinkingLow` | thinking | `#178fb9` | `#547da7` | `#66d9ef` | Effort level 'low'. |
| `thinkingMedium` | thinking | `#0088fa` | `#5a8080` | `#ae81ff` | Effort level 'medium'. |
| `thinkingHigh` | thinking | `#b281d6` | `#875f87` | `#f92672` | Effort level 'high'. |
| `thinkingXhigh` | thinking | `#e5c1ff` | `#8b008b` | `#fd971f` | Effort level 'xhigh'. |
| `thinkingMax` | thinking | `(absent)` | `(absent)` | `(absent)` | Effort level 'max'. OPTIONAL in theme JSON; getThinkingBorderColor falls back to Xhigh. |
| `bashMode` | mode | `#0088fa` | `#588458` | `#a6e22e` | Editor border while in '!' bash mode. |
| `pythonMode` | mode | `#e4c00f` | `#9a7326` | `#f0c040` | Editor border while in '$' python mode. |
| `statusLineSep` | statusline | `#808080` | `#808080` | `#49483e` | Separator glyphs between status segments. |
| `statusLineModel` | statusline | `#d787af` | `#875f87` | `#ae81ff` | Model name segment. |
| `statusLinePath` | statusline | `#00afaf` | `#005f87` | `#66d9ef` | Working directory segment. |
| `statusLineGitClean` | statusline | `#5faf5f` | `#005f00` | `#a6e22e` | Clean git branch. |
| `statusLineGitDirty` | statusline | `#d7af5f` | `#af5f00` | `#fd971f` | Dirty git branch; also SettingsList 'changed' items. |
| `statusLineContext` | statusline | `#8787af` | `#5f5f87` | `#ae81ff` | Context-window usage segment. |
| `statusLineSpend` | statusline | `#5fafaf` | `#005f5f` | `#e6db74` | Spend/usage segment. |
| `statusLineStaged` | statusline | `#5faf00` | `#008700` | `#a6e22e` | Staged-changes count. |
| `statusLineDirty` | statusline | `#d7af00` | `#af8700` | `#fd971f` | Unstaged-changes count. |
| `statusLineUntracked` | statusline | `#00afff` | `#0087af` | `#66d9ef` | Untracked-files count. |
| `statusLineOutput` | statusline | `#ff5faf` | `#af5faf` | `#f92672` | Output-token segment. |
| `statusLineCost` | statusline | `#ff5faf` | `#af5faf` | `#f92672` | Cost segment. |
| `statusLineSubagents` | statusline | `#febc38` | `#5a8080` | `#fd971f` | Subagent count/indicator. |

| bg token | dark | light | dark-monokai | use |
|---|---|---|---|---|
| `selectedBg` | `#31363f` | `#d0d0e0` | `#49483e` | Highlighted/hovered/selected row. Wrap whole padded row: theme.bg('selectedBg', paddedRow). |
| `userMessageBg` | `#221d1a` | `#e8e8e8` | `#1e1f1c` | User chat bubble and the composer surface. |
| `customMessageBg` | `#2a2530` | `#ede7f6` | `#2b2530` | Extension custom-message card background. |
| `toolPendingBg` | `#1d2129` | `#e8e8f0` | `#2a2b26` | Tool card while running. |
| `toolSuccessBg` | `#161a1f` | `#e8f0e8` | `#242520` | Tool card after success. |
| `toolErrorBg` | `#291d1d` | `#f0e8e8` | `#2e1f1f` | Tool card after failure. |
| `statusLineBg` | `#121212` | `#e0e0e0` | `#1a1b17` | Status line surface. Also the surface omp uses to decide `theme.isLight`. |
