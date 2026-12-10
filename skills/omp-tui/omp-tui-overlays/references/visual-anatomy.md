# Visual anatomy of native omp overlays

Every sample below is real output from the installed components, rendered headlessly with bun at the stated width (ANSI stripped, unicode symbol preset, `dark` theme). Reproduce with `scripts/headless.ts`.

## 1. The frame (all outlined overlays)

```
╭─ Title ──────────────────────────────╮   topBorder(width, title): rounded corner, rule, " Title " in bold accent, rule
│ body row, 1-col inset each side      │   row(content, width): `│ ` + padToWidth(content, width-4) + ` │`
├──────────────────────────────────────┤   divider(width): sharp tees, section split
│ ↑/↓ move  ·  ⏎ open  ·  ⎋ close      │   footer: ONE row of dim hints
╰──────────────────────────────────────╯   bottomBorder(width)
```

- Glyphs come from `theme.boxRound` (rounded corners, sharp tees). Border colour = theme `border`; title = bold `accent`. Never hard-code `╭─│`; use the helpers so the nerd/ascii symbol presets work.
- Content width = overlay width - 4. Wrap/truncate to that, **then** call `row()`.
- Titles are one line; the host collapses whitespace/newlines (`collapseTitle`). Multi-line titles in `ui.select/confirm` put line 1 in the border and the rest as accent detail rows.
- Split layout (list left, detail right): `topBorderSplit(width, title, sidebarW)` puts `┬` over the column divider, `splitRow(left, right, width, sidebarW)` draws `│ left │ right │`, `dividerSplit` closes the column with `┴`. Body width = `splitBodyWidth(width, sidebarW)` = `width - sidebarW - 7`. Sidebar width bounds used by hubs: 18-38 cols.

## 2. The built-in dialogs, as rendered

`ui.confirm("Delete branch?", "This removes feature/x from origin.")` @40:
```
╭─ Delete branch? ─────────────────────╮
│                                      │
│ This removes feature/x from origin.  │
│                                      │
│  ❯ Yes                               │
│    No                                │
│                                      │
│ ↑/↓ navigate  ⏎ select  ⎋ cancel     │
│                                      │
╰──────────────────────────────────────╯
```
Spacer rows above/below title detail, above/below the hint. Hint uses TWO spaces between items here (select/input/editor), ` · ` in ask/dashboards. Cursor glyph `❯` (`theme.nav.cursor`) in accent; selected label accent.

`ui.select` with descriptions + `selectionMarker:"radio"` @80:
```
│  ◉ Fast                                          │   ◉/○ = theme.radio.selected/unselected; cursor row filled
│      Skips verification; best for drafts.        │   description indented 4, muted, wrapped
│  ○ Careful                                       │
```
`ui.input("Branch name")` @40: top border, blank, `> ` field, blank, `⏎ submit  ⎋ cancel`, blank. Placeholder is **not** drawn in ANSI mode.

`ui.editor("Edit commit message", prefill)` @50: inner rounded box around the text; hint `Ctrl+Q/Ctrl+⏎ submit  ⎋ cancel  Ctrl+G external editor` **wraps to two rows below ~55 cols** (not truncated).

`ui.askDialog` (2 questions) @60:
```
╭─ Ask ────────────────────────────────────────────────────╮
│  Scope    tests    Submit                                │   TabBar (question tabs + Submit/Review tab)
│ Which packages should the migration touch?               │   question, max 4 wrapped rows
├──────────────────────────────────────────────────────────┤
│   ○ All                                                  │   body: radio rows, muted descriptions (max 2 rows)
│       Everything in the workspace                        │
│ ❯ ○ Changed only (Recommended)                           │
│       │ bun run migrate --changed                        │   `preview` rendered as quoted block under the option
│   ○ Other (type your own)                                │
├──────────────────────────────────────────────────────────┤
│ ⏎ select · n note · ↑/↓ move · ⇥/←/→ question · ⎋ cancel │   one dim row, ` · ` separators, context-dependent
╰──────────────────────────────────────────────────────────╯
```
Fixed height (70% of rows, min 12): tab switches never resize the box.

`ui.approve` @80: title in border, details row(s), `❯ Approve` / `Deny` rows, `├──┤`, hint `↑/↓ choose · ⏎ select · Ctrl+⏎/Ctrl+Q approve · ⎋ deny`. Only 4-7 rows so the composer stays visible.

`ReportPanel` @40: title border, blank, wrapped body, blank, footer `esc to close` in **muted** (not dim) - the lightest footer; adds `PgUp/PgDn scroll ·` when the body overflows.

`BorderedLoader` (inline custom): rule / blank / `⠋ message` / blank / `⎋ cancel` / blank / rule - two `DynamicBorder` rules, not a box.

`ErrorBannerComponent`: rule in error colour, bold `✘ message`, wrapped error-coloured rows, dim `Dismissed when you send your next message.`, rule.

`PlanSaveOverlay` (smallest frame, 4 rows): title border, `Path:  …`, hint row, bottom border.

## 3. Fullscreen hubs (`HubFrame`, plan review, settings)

```
╭─ Demo hub ─────────┬───────────────────────────────────────────────────────────────────╮
│ ❯ • General      3 │ General                                                           │   sidebar entries: cursor, icon, label, right-aligned annotation
│   • Appearance     │                                                                   │   separator entry: ──── rule
│ ────────────────── │ General options. …                                                │
├────────────────────┴───────────────────────────────────────────────────────────────────┤   dividerSplit closes the sidebar column
│ ↑/↓ move  ·  ⎋ close                                                                   │   footer = hint row OR chip strip (`[ Apply ]` selected chip in selectedBg)
╰────────────────────────────────────────────────────────────────────────────────────────╯
```
- Fullscreen options: `{anchor:"bottom-center", width:"100%", maxHeight:"100%", margin:0, fullscreen:true}`; render exactly `tui.terminal.rows` rows (`HubFrame.render` uses `max(10, rows-4)` content rows).
- Responsive rule used by the host: at narrow widths the sidebar keeps its minimum and the body shrinks to `bodyMinWidth`; plan review shows the ToC sidebar only at ~100 cols and stacks otherwise (headless @60: single column, @100: ToC left).
- Wizard (setup) is NOT boxed: centred logo + `Setup step N of M`, title bold at 4-col margin, optional muted subtitle, scene body at 4-col margin, blank filler, and a centred dim footer `↑/↓ select · ⏎ confirm · ⎋ skip · Ctrl+C exit setup` (`setup/wizard-overlay.ts:350-377`).

## 4. Conventions (copy these and the overlay looks native)

| Element | Convention | Source |
|---|---|---|
| Cursor | `theme.nav.cursor` (`❯`) in `accent`, selected label `accent` (bold in lists) | hook-selector |
| Selection band | `theme.bg("selectedBg", paddedLine)` painted AFTER inner styling, padded to full width, so it survives themes where accent ~ foreground | hook-selector `paintSelectedRow` |
| Hint bar | one row, key `dim` + label `muted`; items joined by `  ·  ` (dashboards, ask) or two spaces (simple dialogs); keys via `formatKeyHint` (never literal `Esc`); order: navigate, primary action, secondary, close | keybinding-hints |
| Close key | `⎋` Esc closes everything; Ctrl+C also cancels (`tui.select.cancel` = escape, ctrl+c) | keybindings.ts:138 |
| Status glyphs | `theme.status.{success,error,warning,info,pending,...}` + colours `success/error/warning/dim` | theme-class |
| Radio / checkbox | `theme.radio.{selected,unselected}`, `theme.checkbox.{checked,unchecked}` (checked = `success`, cursor row `accent`, others `dim`) | hook-selector `#renderMarkerPrefix` |
| Separators | `theme.sep.dot` for `a · b` summaries; `theme.boxRound.horizontal` repeated for rules | |
| Scrollbar | `renderScrollableList` -> muted track / accent thumb in a reserved right column, only when content overflows | selector-helpers |
| Tabs | `TabBar("", tabs, getTabBarTheme())`, `showHint=false`, Tab/Shift+Tab/←/→ cycle | ask-dialog, settings |
| Counts/annotations | right-aligned in `dim`, left part truncated first | hub-frame `renderSidebar` |
| Empty state | explicit dim line `(nothing selected)` / `(no items)`, never an empty box | house style |
| Progress / step | `Step N of M` muted, or a dot row `✔ ◉ ○` (done / current / todo) | wizard |
| Countdown | `(12s)` appended to the title border text | `CountdownTimer` users |
| Colours | semantic tokens only (`accent border muted dim success warning error text`) - themes remap them | |
| Heights | cap body to ~80% of terminal rows; keep frame height stable across tab/step changes | ask-dialog, wizard |

## 5. Width behaviour observed (headless)

| Component | 40 cols | 80 | 120 |
|---|---|---|---|
| select/confirm | fine, labels wrap (descriptions wrap with a 4-col indent but continuation rows lose the indent) | fine | fine |
| editor | hint wraps to 2 rows | 1 row | 1 row |
| approval | hint truncated with `…` | full | full |
| ask dialog | tab strip wraps to a 2nd row at ~36 cols (headers clipped to 16 cols), hint truncated with `…`; height stays fixed | full | full |
| examples/overlay-browser | single column (< 70) | list 27 + detail pane | list 27 + wide detail |
| examples/hub-fullscreen | sidebar 20 + 17-col body (wraps tightly) | comfortable | |

No overflow (rows wider than the given width) was observed in any component or example at 40/50/60/80/100/120 columns.
