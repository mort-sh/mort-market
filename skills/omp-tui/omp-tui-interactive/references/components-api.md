# Interactive component API reference

Verified against `@oh-my-pi/pi-tui` 18.12.2. Paths are relative to `pi-tui/src/`
(`<bun global dir>/node_modules/@oh-my-pi/pi-tui/src`). Everything below
exported from the root `@oh-my-pi/pi-tui` unless an import path is given.

Contract shared by all of them (`tui.ts:246-350`): a component has `render(width): readonly string[]`
and optionally `handleInput(data)`, `invalidate()`, `dispose()`, `capturesInput(data)`,
`wantsKeyRelease`. TUI calls `requestRender()` itself after every `handleInput`
(`tui.ts:3033-3034`); you only call `tui.requestRender()` for state that changes **outside** input
(timers, promises). Theme helpers for the constructors: `getSelectListTheme()`,
`getSettingsListTheme()`, `getEditorTheme()` from `@oh-my-pi/pi-tui/theme/tui-adapters`
(`theme/tui-adapters.ts:321,384,359`; they degrade to plain text before the theme is initialised).

---------------------------------------------------------------------------------------------------

## Input - single line (`components/input.ts:65`)

`new Input()` (no ctor args). `implements Component, Focusable`.

| member | notes |
|---|---|
| `prompt = "> "` (70) | rendered before the value; `""` for chrome-less embedding |
| `mask = false` (72) | renders bullets; real value stays internal (`getValue()` returns the secret) |
| `placeholder` (74) | only drawn by native (TSP) terminals, **not** by `render()` |
| `onSubmit?(value)` (75) | fired on `tui.input.submit` (Enter) **or raw `"\n"`**; if unset `handleInput` returns false |
| `onEscape?()` (76) | fired on `tui.select.cancel` (Esc **and Ctrl+C** by default); if unset returns false |
| `cursorOverride` (80) | ANSI string replacing the cursor glyph at end of text |
| `focused` (83) | set by TUI/parent; when true `render` emits `CURSOR_MARKER` (IME / hardware cursor) |
| `getValue()` / `setValue(v)` (100,123) | `setValue` puts the caret at the end |
| `getCursor()` (105) | UTF-16 offset |
| `handleInput(data): boolean` (148) | returns whether the key was consumed. Handles bracketed paste, undo, delete variants, kill-ring (`ctrl+u/k/w/y`, `alt+y`), word/line motion, printable text (incl. Kitty CSI-u text) |
| `pasteText(text)` (291) | same as a bracketed paste (OSC 5522 transport); newlines stripped, tabs expanded, NFC-normalised |
| `submit()` (346) | programmatic submit |
| `setUseTerminalCursor(b)` (129) | TUI calls it on focus; forward it from wrappers |
| `setVolatileText/commitVolatileText/clearVolatileText` (361-380) | speech-to-text preview |

Not built in: validation, labels, error line, width cap. Wrap it (see `examples/text-prompt.ts`) or use
`TextFormField` which adds label/description/error/validate/empty policy.

Keys (all via `getKeybindings()`): see `keys-and-mouse.md`. Notable: no multiline; `alt+b/f` word
motion, `ctrl+a/e` ends, `ctrl+-` undo (coalesces word typing).

---------------------------------------------------------------------------------------------------

## SelectList - pick one, optional fuzzy filter (`components/select-list.ts:158`)

```ts
new SelectList(items: ReadonlyArray<SelectItem>, maxVisible: number,
               theme: SelectListTheme, layout: SelectListLayoutOptions = {})   // ctor at 186
```

`SelectItem` (39-59): `value` (identity, must be unique), `label`, `description?`, `icon?`, `iconName?`,
`nativeDetail?`, `state?`, `hint?` (dim text after the cursor on the selected row), `disabled?`
(visible, skipped by nav, cannot activate), `confirmation?` (activation needs a second Enter/click;
the text becomes the status line; Esc clears it first), `searchText?` (extra text for the filter, not shown).

`SelectListTheme` (61-73): `selectedPrefix, selectedText, description, scrollInfo, noMatch` (all
`(text)=>string`), `symbols: SymbolTheme`, optional `icon`, `hovered`. Use `getSelectListTheme()`.

`SelectListLayoutOptions` (102-137):
| option | default | meaning |
|---|---|---|
| `search` | `"overflow"` | `"always"` \| `"never"` \| `"overflow"`; **typing filters only when `items.length > maxVisible` under "overflow"** |
| `overflowSearch` | true | legacy; `false` == `search:"never"` |
| `filterItems(items, query)` | built-in fuzzy | custom ranking; selection retained by `value` |
| `renderItem(ctx)` / `measureItem(ctx)` | - | rich multi-line rows; every returned line is mouse-hit-tested as that item |
| `emptyText` / `noMatchText` | "No items" / "No matching items" | |
| `statusText(ctx)` | - | replaces the status row; **hides the built-in "Search:" field with caret** |
| `wrapNavigation` | true | up at top wraps to bottom (pageUp/Down never wrap) |
| `wrapDescription`, `maxDescriptionRows` | false | wrap descriptions onto continuation rows |
| `minPrimaryColumnWidth`, `maxPrimaryColumnWidth`, `truncatePrimary` | 32 default primary col | label column sizing |

Callbacks (181-184): `onSelect(item)`, `onCancel()`, `onSelectionChange(item)`.
Methods: `setItems`, `setSelectedIndex`, `setSelectedValue(value)`, `setFilter`, `getFilter`,
`getSelectedItem()` (830), `setMaxVisible(rows)` (218), `setHoverIndex`, `handleWheel(±1)`,
`clickItem(index)`, `hitTest(line)`, `routeMouse(event, line, col)` (289), `debugState()`.

`handleInput` (489): cancel -> (clears pending confirmation, else `onCancel`); a printable key goes to
the search `Input` **before** nav bindings; `tui.select.up/down/pageUp/pageDown`, `home`, `end`,
`tui.select.confirm` or raw `"\n"` -> activate. Backspace on empty query and leading whitespace are
ignored. Esc while a query is typed still calls `onCancel` (it does not clear the query first).

Render: status row (query / "Type to search" / confirmation) appears only when the search policy
allows editing and (query non-empty or overflow). Scrollbar column appears when rows overflow.

Related: `MenuSelection<T>` (`components/menu-selection.ts:80`) is the headless controller behind
SelectList and SettingsList: `items, visibleItems, query, selectedIndex, selectedItem, selectedKey,
pendingKey, setItems, setQuery, setSelectedIndex, setSelectedKey, move(delta, wrap), moveToBoundary,
cancelConfirmation, requestActivation(index?) -> {kind:"empty"|"disabled"|"pending"|"confirmed"}`,
adapter `{getKey, getSearchText, isDisabled?, requiresConfirmation?, filter?}`. Use it directly to
build a custom list renderer with the same selection semantics. `getMenuWindow(rowCounts,
selectedIndex, rowBudget)` (38) windows variable-height rows around the selection.

---------------------------------------------------------------------------------------------------

## SettingsList - labelled values, toggles, submenus (`components/settings-list.ts:169`)

```ts
new SettingsList(items: SettingItem[], maxVisible: number, theme: SettingsListTheme,
                 onChange: (id: string, newValue: string) => void,
                 onCancel: () => void, options: SettingsListOptions = {})        // ctor at 197
```
`SettingItem` (37-58): `id`, `label`, `currentValue` (string, right column), `description?` (shown
under the list for the selected row), `warning?` (warning-styled note + row glyph), `values?`
(Enter/Space **cycles** through these; booleans = `["on","off"]`), `submenu?(currentValue, done)`
(Enter opens the returned Component; `done(value)` commits + fires `onChange`; `done()` closes with no
change), `changed?` (marks non-default; **you** set it), `defaultLabel?`, `heading?` (non-interactive
section row; two or more headings enable the sidebar/section layout when width allows).

`SettingsListOptions` (130-152): `layout` ("auto"|"flat"), `typeToSearch` (default true), `emptyText`,
`hint` (replaces footer; `""` removes it and its blank row), `sidebarWidth`.
`SettingsListTheme` (104-120): `label/value(text, selected, changed)`, `description`, `warning?`,
`warningMark?`, `cursor` (string), `hint`, `heading?`, `section?`, `hovered?` - use `getSettingsListTheme()`.

Methods: `getSelectedItem()`, `selectItem(id)`, `updateValue(id, v)` (469; mutate + refresh filter),
`setItems(items)` (487; keeps selection by id), `applyValue(id, v)` (361; same as Enter on a cycling
row), `openSubmenuFor(id)` (370), `hasOpenSubmenu()`, `openSubmenu`, `setMaxVisible(rows)` (min 3),
`getSearchQuery/hasSearchQuery/clearSearch`, `toggleSectionFocus()`, `sectionFocused`,
`onSelectionChange?(item)` (184), mouse: `handleWheel`, `handleWheelAt`, `hitTest(line,col)`,
`hoverTest`, `setHoverItem(id)`, `routeSubmenuMouse(event,line,col)` (it does **not** implement
`routeMouse`; wire `hitTest` yourself).

`handleInput` (999): open submenu gets **all** input. Esc: clears query, else leaves section focus,
else `onCancel`. Printable text -> type-to-search (disable with `typeToSearch:false`). up/down,
pageUp/pageDown jump sections, confirm / `" "` / `"\n"` activate. Fixed render height (maxVisible+4,
+1 search, +2 hint) so opening a submenu never resizes the panel; submenu content is padded to it.

Gotchas: `currentValue` and `changed` are mutated in place on the item objects you pass - keep them
as the source of truth or sync from `onChange`. Not Focusable: a text-entry submenu must set
`input.focused = true` itself. Official example: `pi-coding-agent/examples/extensions/tools.ts:71`.

---------------------------------------------------------------------------------------------------

## Form family (`components/form.ts`)

`FormField` (126) = label/description/details/preview/control/error/summary/hint/footer column around
any `FormControl` (`Component & Partial<Focusable> & {handleInput; pasteText?}`, line 24). Options
(`FormFieldOptions` 31-46): `theme: FormFieldTheme {label, description, error, hint}` (required),
`label?`, `description?`, `details?: Component[]`, `previewLabel?`, `preview?`, `hint?`,
`summary?: Component[]`, `footer?`, `leadingSpace?`, `spaceBeforeControl?`, `spaceAfterControl?`.
Members: `control`, `focused` (setter forwards to control), `setError(msg|undefined)` (single line,
truncated to 100), `hasError`, `handleInput`, `pasteText`, `routeMouse`, `controlLineAt(line)`.

`TextFormField` (326) options extend FormFieldOptions (minus `preview`): `initialValue?`, `secret?`,
`prompt?`, `empty?: "submit"|"cancel"|"reject"` (blank-value policy, default submit), `emptyError?`,
`validate?(value) => string|undefined`, `onSubmit(value)` (may return a Promise; rejection / thrown
Error shows as field error; **a successful return clears the error**), `onCancel()`,
`requestRender?()` (needed for async submit). Members: `input` (the `Input`), `getValue/setValue`,
`submit()`.

`SelectFormField` (413): `items`, `currentValue?`, `maxVisible?` (default 10), `selectTheme`,
`getPreview?()`, `onSelectionChange?(value)`, `onSubmit(value)`, `onCancel()`, `requestRender?`,
`picker?`. Members: `selectList`, `itemCount`. Choices > 12 describe as a native picker sheet on TSP.

`SettingsFormField` (settings-list.ts:1103): SettingsList as a Form field (`settingsList`, options
`items, maxVisible, settingsTheme, fieldTheme, onChange, onCancel, listOptions`).

`Form` (546): `new Form({ fields: readonly FormField[], onCancel(), isCancel?(data) })`. Owns
focus traversal only: cancel check first (`isCancel` or `tui.select.cancel`), then Tab/Shift+Tab
cycle (only if >1 field), else forwards to the active field. `focused` setter marks only the active
field focused; `setUseTerminalCursor`, `pasteText`, `routeMouse` (click focuses the field under the
pointer), `invalidate`, `dispose`. There is **no** `setActive(i)`; to advance, call
`form.handleInput("\t")`. Submit-all is yours: collect values in each field's `onSubmit`.

`formTheme` (`@oh-my-pi/pi-tui/chrome/form-theme`, not in the chrome barrel) is the omp default
`FormFieldTheme`; building your own from the factory's `theme` argument avoids the deep import.

---------------------------------------------------------------------------------------------------

## WizardStep - step layout (`components/wizard-step.ts:50`)

Presentation only. `new WizardStep({ kind: "input"|"choice"|"confirm"|"async"|"custom", content,
heading?, intro?, preview?: {component, optional?}, status?, footer?, gap? (default 1),
minContentLines?, fitContent?(maxLines) })`. Setters: `setKind/Heading/Intro/Preview/Content/Status/
Footer`, `setMaxHeight(n)` (bounds the whole step; content is clipped to its budget, optional preview
collapses first). `handleInput` forwards to `content`. `routeMouse` translates to content rows
(wheel always forwarded). Order: heading, intro, preview, content, status, footer. You own the
state machine, back/forward keys and focus (forward `focused` to the Input in the active step).

---------------------------------------------------------------------------------------------------

## Editor - multi-line, autocomplete, history (`components/editor.ts`)

```ts
new Editor(theme: EditorTheme)    // 789;  EditorTheme (497): borderColor, accentColor?, surfaceColor?,
                                  // textColor?, selectList, symbols, editorPaddingX?, hintStyle?
```
Use `getEditorTheme()`. Headless-verified: Enter submits (`onSubmit(text)`, then the buffer clears),
Shift+Enter (Kitty `\x1b[13;2u`) / `alt+enter` (unless `onAltEnter`) / `ctrl+enter` insert a newline.

Callbacks/fields: `onSubmit(text)` (750), `onChange(text)` (752), `onAltEnter(text)` (751),
`onLargePaste(text, lines, opts) -> boolean` (761; true = you handle it), `onAutocompleteUpdate`,
`onAutocompleteCancel`, `disableSubmit` (763; Enter then does nothing - use to make Enter a newline
and submit with your own chord), `placeholder?: () => string|undefined` (773), `prediction?` (779),
`decorateText?(text, ctx)`, `atomicTokenPattern` (732; global RegExp whose matches delete as a unit),
`focused`, `cursorOverride`.

Methods: `getText()` 2828, `setText()` 3030, `submit()` 3035, `insertText()` 3051, `pasteText()` 3192,
`getLines()`, `getCursor() -> {line,col}`, `moveToMessageStart/End`, `setMaxHeight(rows)` 960 (scrolls
inside), `setScrollbarVisible(b)` 967, `setBorderVisible(b)` 868, `setBorderStyle(id)` 880,
`setPromptGutter(str)` 873, `setPaddingX`, `setTheme`, `setAutocompleteProvider(p)` 827,
`isShowingAutocomplete()`, `setAutocompleteMaxVisible`, `setTextAssistProvider`, `setVimMode(b)` 916,
history: `addToHistory`, `setHistoryStorage` (up/down on first/last line browse history),
`registerAtom/insertAtom/getExpandedText`, `undoPastTransientText`, `setUseTerminalCursor`.

What the Editor does **not** handle: Escape with no popup open and Ctrl+C (both return to the host),
so a dialog wrapper must intercept them first (see `overlays/hook-editor.ts` `#handleHookStyleInput`
and `overlays/hook-input.ts`). Canonical wrapper: put the Editor in a `FormField` (so `focused` is
forwarded), `editor.setMaxHeight(rows - 12)`, `setScrollbarVisible(true)`, submit chord via
`matchesAppFollowUp` (`ctrl+q` / `ctrl+enter`, see below) because plain Enter must stay "newline" for
long text (`overlays/hook-editor.ts:140-176`). For an extension that just wants text from the user
prefer `ctx.ui.editor(title, prefill)` (see skill `omp-tui-overlays`).

Composer chrome (`components/composer/*`): `BUILTIN_EDITOR_BORDER_STYLES` = box, band, claude, pi,
borderless, rule, field, rail (`types.ts:15`). `editor.setBorderStyle("rule")` picks one;
`registerComposerStyle(style: ComposerStyle) -> dispose` (`registry.ts:41`) adds an extension style
(`ComposerStyle`: `id, sideBorders, verticalChrome 0|1|2, statusAttachment, bottomBar, bottomBarGap,
defaultPromptGutter, defaultPaddingX(), sideChromeWidth(), renderTop/renderRow/renderBottom`).
This only restyles an Editor frame; it is how the main prompt looks, not a general widget frame.

Custom main-prompt editor: `ctx.ui.setEditorComponent(factory)` needs a `CustomEditor` subclass
(`prompt/custom-editor.ts`), not a plain `Editor` (`extensions/types.d.ts:204-210`).

---------------------------------------------------------------------------------------------------

## Autocomplete (`autocomplete.ts`)

`AutocompleteProvider` (253): `getSuggestions(lines, cursorLine, cursorCol, signal?, onPartial?) ->
Promise<{items, prefix}|null>`, `applyCompletion(lines, cursorLine, cursorCol, item, prefix) ->
{lines, cursorLine, cursorCol, onApplied?}`; optional `getInlineHint`, `trySyncSlashCompletion`,
`trySyncInlineReplace`, `getForceFileSuggestions`, `shouldTriggerFileCompletion`.
`AutocompleteItem` (215): `value, label, description?, icon?, iconName?, nativeDetail?, state?, hint?`.
`SlashCommand` (233): `name, aliases?, description?, argumentHint?, allowArgs?,
getArgumentCompletions(prefix), getInlineHint(argText), getAutocompleteDescription()`.
`new CombinedAutocompleteProvider(commands: (SlashCommand|AutocompleteItem)[], basePath, {commandUsage?})`
(631) does `/command` (+ args) and `@file` completion. Headless-verified: typing `/de` shows a popup
with deploy/debug, Tab applies -> `"/deploy "`.
Extension hooks: `pi.registerCommand(name, {getArgumentCompletions(prefix) => AutocompleteItem[]|null})`
completes a command's arguments in the main prompt; `ctx.ui.addAutocompleteProvider(current => wrapped)`
stacks a provider on the main editor (`extensions/types.d.ts:127,202`).

## Fuzzy (`fuzzy.ts`)

Lower score = better; scores can be negative. `fuzzyMatch(query, text) -> {matches, score}` (395),
`fuzzyFilter(items, query, getText) -> T[]` (513, best first), `fuzzyRank(...) -> {item,score}[]`
(502), `FuzzyQuery`, `FuzzyText`, `FuzzyCorpus<T>.rank(query)` (463; prebuild for big, stable lists
re-filtered per keystroke). Space-separated tokens must all match; matching is word-local, so
"image provider" does not match scattered letters across unrelated words. Pure-punctuation queries
match everything. SelectList and SettingsList already use it; call it directly only for your own lists.
