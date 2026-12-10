---
name: omp-tui-interactive
description: This skill should be used when building interactive oh-my-pi (omp) extension UI that takes user input, e.g. "let the user pick from a list in my omp extension", "add a fuzzy filter picker", "settings panel with toggles", "text input with validation", "multi-field form", "wizard steps", "handle keys in a custom component", "matchesKey / keybindings", "key hint footer", "mouse support", "autocomplete", "ctx.ui.custom component gets no input", Input, Editor, SelectList, SettingsList, Form, WizardStep.
version: 0.1.0
---

# omp-tui-interactive

Interactive pi-tui components and input handling for omp extensions: which component to use, how a
component receives keys via `ctx.ui.custom()`, how to match keys and show hints, mouse, focus.
Verified against `@oh-my-pi/pi-tui` 18.12.2 (installed under `<bun global dir>/node_modules/@oh-my-pi/`).
Siblings: `omp-tui-overlays` (dialogs, `custom()` frames/positioning), `omp-tui-components` (display
primitives), `omp-tui-theme` (colours/symbols), `omp-tui-preview` (render harness).

## Decision table: "I need the user to ... "

| need | use | notes / example |
|---|---|---|
| answer yes/no, pick one of few options, type one line, edit long text - no custom look | `ctx.ui.confirm / select / input / editor` | skill `omp-tui-overlays`; try this first |
| pick one item from a long list, type to fuzzy filter | `SelectList` (`search:"always"`) | `examples/fuzzy-picker.ts` |
| pick several / custom row layout / extra action keys | hand-built list (+ `MenuSelection`) | `examples/custom-list.ts` |
| toggle booleans, cycle enums, open sub-choices, search settings | `SettingsList` | `examples/settings-panel.ts` |
| enter one line (validated, masked) | `Input` (+ wrapper) or `TextFormField` | `examples/text-prompt.ts` |
| several labelled fields with validation, Tab between them | `Form` + `TextFormField` / `SelectFormField` | `examples/multi-field-form.ts` |
| multi-line text inside a custom panel | `Editor` in a `FormField` | `references/components-api.md` (Editor) |
| step 1/2/3 flow with back | `WizardStep` + your controller | `examples/wizard.ts` |
| slash/@-style completion in a text box | `Editor.setAutocompleteProvider(new CombinedAutocompleteProvider(...))` | components-api.md (Autocomplete) |
| complete a registered command's arguments | `pi.registerCommand(name, { getArgumentCompletions })` | returns `AutocompleteItem[]` |
| rank strings by fuzzy match | `fuzzyFilter(items, query, getText)` | lower score = better |
| react to one raw key globally | `ctx.ui.onTerminalInput(fn)` / `pi.registerShortcut(keyId, ...)` | avoid reserved chords |

## Getting input into a component

```ts
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
pi.registerCommand("pick", { handler: async (_args, ctx) => {
  if (!ctx.hasUI) return;
  const picked = await ctx.ui.custom<string | undefined>(
    (tui, theme, _keybindings, done) => new MyPicker(theme, done));   // call done(result) once
}});
```
- The returned component is focused: TUI calls `component.handleInput(data)` for every key and
  `requestRender()` afterwards automatically. Needs only `render(width): readonly string[]`,
  `handleInput(data)`, optional `invalidate()`, `dispose()`.
- Only the focused component gets keys. **A `Container` does not forward input**; write
  `handleInput` that forwards to the active child.
- Loop: `handleInput` mutates state -> TUI re-renders -> `render(width)` is a pure function of state.
  Call `tui.requestRender()` only for async/timer changes.
- Cancel = `done(undefined)`; the caller treats `undefined` as cancelled. `done` once per path.
- Mouse needs `{ overlay: true, overlayOptions: { fullscreen: true, anchor: "top-left", width: "100%", maxHeight: "100%", margin: 0 } }`.
- Details and TUI input pipeline: `references/focus-and-input-flow.md`.

## Matching keys (never raw codes)

```ts
import { getKeybindings, matchesKey, Key } from "@oh-my-pi/pi-tui";
const kb = getKeybindings();                           // user remaps apply (NOT the custom() argument)
if (kb.matches(data, "tui.select.up")) ...             // semantic action
else if (matchesKey(data, "ctrl+k")) ...               // fixed chord; also Key.ctrl("k")
```
- Semantic ids: `tui.select.{up,down,pageUp,pageDown,confirm,cancel}` (cancel = Esc **and** Ctrl+C),
  `tui.input.{submit,newLine,tab}`, `tui.editor.*`. `app.*` ids exist only in live omp.
- Key id spelling: `escape enter tab space backspace delete home end pageUp pageDown up down f1..f12`,
  chords `ctrl+shift+p` (modifiers `ctrl shift alt super`, any order), symbols as characters.
- Text entry: `extractPrintableText(data)` (undefined for chords); do not test `data.length === 1`.
- Compare `parseKey()` results only via `canonicalKeyId`; prefer `matchesKey`.
- Table of defaults and raw byte -> id: `references/keys-and-mouse.md`.

## Key-hint footer

```ts
import { keyHint, rawKeyHint } from "@oh-my-pi/pi-tui/chrome";
const hints = [rawKeyHint(["up","down"], "navigate"), keyHint("tui.select.confirm", "select"),
               keyHint("tui.select.cancel", "cancel")].join("  ");     // ↑/↓ navigate  ⏎ select  ⎋ cancel
lines.push("", truncateToWidth(hints, width));
```
`keyHint` for remappable actions, `rawKeyHint` for fixed keys, `formatKeyHint("ctrl+g")` inside
sentences (`@oh-my-pi/pi-tui/app-keybindings`). Never hand-type key names.

## Component signatures (full API: references/components-api.md)

```ts
new Input()                              // .prompt .mask .onSubmit(v) .onEscape() .getValue() .setValue() .focused
new SelectList(items: SelectItem[], maxVisible, getSelectListTheme(), { search?, emptyText?, ... })
  // .onSelect(item) .onCancel() .onSelectionChange(item) .setSelectedValue(v) .setItems() .getSelectedItem()
new SettingsList(items: SettingItem[], maxVisible, getSettingsListTheme(),
                 (id, value) => void, () => void /*cancel*/, { hint?, typeToSearch?, layout? })
  // item: { id, label, currentValue, values?: string[], submenu?: (cur, done) => Component, heading?, changed?, warning?, description? }
new TextFormField({ theme, label, validate?, onSubmit, onCancel, empty?, secret? })
new SelectFormField({ theme, label, items, selectTheme, onSubmit, onCancel })
new Form({ fields: [...], onCancel })    // Tab/Shift+Tab traversal; submit is per field
new WizardStep({ kind, content, heading?, intro?, status?, footer? })
new Editor(getEditorTheme())             // .onSubmit(text) .setText .getText .setAutocompleteProvider
```
Theme adapters: `import { getSelectListTheme, getSettingsListTheme, getEditorTheme } from "@oh-my-pi/pi-tui/theme/tui-adapters"`.
Barrel `@oh-my-pi/pi-tui` exports components, keys, keybindings, mouse, fuzzy, autocomplete.
Deep imports that exist (package `exports` has `./*`): `.../chrome`, `.../app-keybindings`,
`.../keybinding-matchers`, `.../theme/tui-adapters`, `.../chrome/form-theme`.

## Focus and cursor

TUI sets `focused` on the one focused component only. A wrapper around `Input`/`Editor`/`Form` must
implement `Focusable` (`get/set focused`, `setUseTerminalCursor`) and forward to the **active** child,
or the IME/hardware cursor marker is never emitted. Pattern in `examples/text-prompt.ts` and
`examples/multi-field-form.ts`.

## Mouse

`data.startsWith("\x1b[<")` -> `routeSgrMouseInput(data, event => ...)`; `event.row/col` are 0-based
screen coordinates, `wheel` -1/1, `leftClick`, `motion` (hover). SelectList: `routeSelectListMouse(list,
event, event.row - rowsAboveList)`. Reports only arrive in a `fullscreen: true` overlay (or when the
user enabled `tui.mouse`); keep full keyboard parity. See `examples/custom-list.ts`.

## Gotchas

1. **SelectList only accepts typed filter text when `items.length > maxVisible`** under the default
   `search:"overflow"`. Pass `search: "always"` for a real picker. A `statusText` option hides the
   built-in `Search:` field.
2. **`custom()`'s `keybindings` argument ignores the user's `keybindings.yml`**; use `getKeybindings()`.
   Headless, `getKeybindings()` has no `app.*` keys (matchers/hints fall back to defaults).
3. **`TextFormField` clears the field error after `onSubmit` returns** - `setError()` inside `onSubmit`
   is wiped. Throw an `Error` (or return a rejected Promise) to show a submit-time error.
4. Esc/Ctrl+C: `Input` fires `onEscape` for **both**; `Editor` handles neither (the host must intercept
   Esc and Ctrl+C); `SelectList` Esc cancels even while a filter is typed; `SettingsList` Esc clears
   the filter first.
5. `Form` has no setter for the active field: advance with `form.handleInput("\t")`; it never submits
   the whole form - collect values in each field's `onSubmit`.
6. Windows/terminals: raw `\x08` is `ctrl+backspace` under Windows Terminal; Shift/Ctrl+Enter are
   indistinguishable from Enter without Kitty/win32 input mode - offer `ctrl+q`; raw `\n` parses as
   `enter` (so `ctrl+j` never matches it); release events are normally not delivered.
7. `theme` from `@oh-my-pi/pi-tui` is `undefined` outside live omp until `ensureThemeSync()`; use the
   factory's `theme` argument in extensions and call `ensureThemeSync()` in headless scripts.
8. Every line must be <= `width` columns; use `truncateToWidth`/`visibleWidth` (not `.length`).
9. SettingsList mutates your `SettingItem` objects (`currentValue`) and does not compute `changed`;
   set it in `onChange`.

## Headless verification

`scripts/key-driver.ts` (`drive(component).press("down","enter")` prints each frame) and
`scripts/fake-terminal.ts` (`mount(component)` runs a real TUI on a fake terminal). Run them with
`bun` inside a project that resolves `@oh-my-pi/pi-tui`. Both exercised all six examples (see below).

## Additional resources

- `references/components-api.md` - per-component options, callbacks, methods, file:line, Editor/composer, autocomplete, fuzzy
- `references/keys-and-mouse.md` - key id grammar, raw-byte table, default keybindings, matchers, hint formatting, terminal quirks, paste, mouse
- `references/focus-and-input-flow.md` - TUI input pipeline, `custom()` mechanics, Focusable, render loop, composite patterns
- `references/ux-checklist.md` - accessibility/UX checklist for interactive UIs
- `examples/fuzzy-picker.ts`, `settings-panel.ts`, `multi-field-form.ts`, `text-prompt.ts`, `wizard.ts`,
  `custom-list.ts` - complete typechecking extensions (each registers a `/…-demo` command and exports its component class)
- `scripts/key-driver.ts`, `scripts/fake-terminal.ts` - headless key/focus harnesses
