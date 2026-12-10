# The shared look: icons, titles, hints, truncation (cheat sheet)

Glyphs shown for the default `unicode` symbol preset; they change with the user's preset, so always go through
`theme` / `formatStatusIcon`, never hard-code. Verified headless (dark theme).

## Header anatomy

```
╭─── ✔ Title: description  meta · meta · meta ───────────╮     framed card (header embedded in the top edge)
 ✔ Title: description  meta · meta                              inline card (search family, host-tinted box)
```

- `renderStatusLine({icon, title, titleColor: "toolTitle", description, badge, meta})` builds it.
- Title = verb/noun of the tool, Title Case, 1-2 words (`Bash`, `Edit`, `Grep`, `Web Search`). `description` = the one
  argument that identifies the call (path, pattern, query, branch) in `muted`. `meta` = counts/timings/scope, dim.
- Status icons: `pending ⏳` (call not started / no output yet), `running ⟳` or the spinner glyph (partial),
  `success ✔` (done), `warning ⚠` (done with findings / empty / partial), `error ✘`, `info ⓘ`, `aborted ⏹`.
  Success of a native tool swaps ✔ for its tool glyph in `accent` (`iconOverride`).

## Colour tokens used by tool renderers (`theme.fg(token, text)`)

| Token | Use |
|---|---|
| `toolTitle` | header title (default fg in dark theme) |
| `toolOutput` | body text / command output |
| `accent` | paths, identifiers, spinner, running border |
| `muted` / `dim` | descriptions / hints, tree branches, meta, "N more" rows, line gutters |
| `success` `warning` `error` | statuses, counts, severity |
| `toolDiffAdded` `toolDiffRemoved` `toolDiffContext` | diff lines (`renderDiff` applies them) |
| `customMessageLabel` `customMessageText` `borderMuted` | custom message header / body / frame |
| backgrounds (`theme.bg`) | `toolPendingBg` `toolSuccessBg` `toolErrorBg` (host tint of unframed tool cards), `customMessageBg`, `userMessageBg` |

Frame border colour comes from the card phase: running/pending `accent`, success `dim`, error `error`, warning
`warning`; override with `borderColor` (e.g. `"borderMuted"` for edit-like quiet frames, `"error"` for a failed result).

## Tree rows

`theme.tree`: branch `├─`, last `└─`, vertical `│`, hook `└`. `renderTreeList` / `getTreeBranch(isLast, theme)` /
`getTreeContinuePrefix(isLast, theme)` build them; prefix and continuation lines are `dim`. Last row of a collapsed
list is the `└─ … N more <noun>` summary.

## Truncation and the expand affordance

- Collapsed budgets: 8 list items, 3-10 output lines (`PREVIEW_LIMITS`), 8 diff hunks / 40 diff lines, JSON tree
  depth 2 / 6 lines. Expanded: everything, or generous caps (12 lines / depth 6 / 200 lines).
- Hidden-count line: `… 7 more findings` (`formatMoreItems`) or, for head-capped output, `… 8 more lines`; tail-capped
  logs show `… (8 earlier lines, showing 4 of 12)` ON TOP. Append `formatExpandHint(theme, expanded, true)` =
  dim `⟦Ctrl+O: Expand⟧` (bracket glyphs from `theme.format`, key from the live keybinding). Show it only when
  something is actually hidden and never when already expanded.
- One-line previews: `previewLine(text, width)` (flatten + truncate with `…`); clip collapsed rows with
  `clipCollapsed`, let expanded rows wrap. `truncateToWidth` every row you build by hand (ANSI-aware).
- Errors: first line in `error`, remaining lines `dim`, max ~8; empty: `formatEmptyMessage`.

## Spacing

- Unframed extension cards: host Box gives 1 cell horizontal and 1 blank row vertical padding. Return `Text(...,0,0)`.
- Framed cards: host strips Box padding; the frame itself has 1 cell inner padding (`contentPaddingLeft` configurable,
  edit uses 0 because diff gutters already pad) and the transcript supplies the blank rows.
- Custom messages: no padding from the host; use `Box(1, 1, ...)` like the default card.
