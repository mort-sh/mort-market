# Keys, keybindings, hints, mouse, paste: cheat-sheet

Verified against `@oh-my-pi/pi-tui` 18.12.2 (source paths relative to `pi-tui/src/`). Raw-sequence
-> key-id table was produced by running `parseKey` on the installed build (Windows Terminal,
`WT_SESSION` set, Kitty protocol inactive unless stated).

## 1. Key id grammar (`keys.ts`)

`KeyId` (189) = a base key or `modifier+...+base`. Modifiers (`ModifierName`, 179): `ctrl`, `shift`,
`alt`, `super`. Any order is accepted by the type and by `matchesKey`/`KeybindingsManager`
(`shift+ctrl+p` == `ctrl+shift+p`); `canonicalKeyId()` (keybindings.ts:190) orders them
ctrl, shift, alt, super and lower-cases. **`parseKey` can return the non-canonical order**
(`shift+ctrl+up`), so never compare `parseKey(...)` with `===` against a literal chord; use
`matchesKey` or `canonicalKeyId(parseKey(d))`.

Base keys (exact spellings, `keys.ts:82-175`):
- letters `a`-`z`, digits `0`-`9`
- named: `escape` (alias `esc`), `enter` (alias `return`), `tab`, `space`, `backspace`, `delete`,
  `insert`, `clear`, `home`, `end`, `pageUp`, `pageDown` (camelCase!), `up`, `down`, `left`, `right`,
  `f1`..`f12`
- symbols: `` ` - = [ ] \ ; ' , . / ! @ # $ % ^ & * ( ) _ + | ~ { } : < > ? ``

`Key` helper (203): `Key.enter`, `Key.escape`, `Key.pageUp`, `Key.ctrl("c")` -> `"ctrl+c"`,
`Key.ctrlShift("p")`, `Key.shiftAlt(...)`, `Key.altCtrl`, `Key.ctrlAlt`, `Key.ctrlShiftAlt`, `Key.super(...)`,
symbol names (`Key.slash`, `Key.backtick`, `Key.leftbracket`, ...). Only needed for autocomplete.

Functions:
| fn | notes |
|---|---|
| `matchesKey(data, keyId): boolean` (549) | the one to use. `matchesKey("A","shift+a")` is true, `matchesKey("A","a")` false |
| `parseKey(data): string \| undefined` (562) | name of the key, `undefined` for text runs, pastes, mouse, key **release** |
| `extractPrintableText(data): string \| undefined` (455) | the text a key inserts (decodes Kitty CSI-u text, keypad digits, modifyOtherKeys); `undefined` for ctrl/alt chords and control bytes. Text components gate on this |
| `decodePrintableKey` (505) | same without the plain-string fallback |
| `isKeyRelease(data)` / `isKeyRepeat(data)` (336, 356) | only true while the Kitty protocol is active |
| `isKittyProtocolActive()` / `setKittyProtocolActive(b)` (74, 67) | global flag set by ProcessTerminal; tests flip it |
| `matchesRawBackspace(data, mod)` (48) | the Windows Terminal backspace workaround (section 5) |

## 2. Raw byte -> key id (legacy mode unless noted)

| bytes | `parseKey` | | bytes | `parseKey` |
|---|---|---|---|---|
| `\r` | `enter` | | `\x1b[A/B/C/D` | `up/down/right/left` |
| `\n` (LF) | `enter` (see gotcha) | | `\x1b[H` / `\x1b[F` | `home` / `end` |
| `\t` | `tab` | | `\x1b[5~` / `\x1b[6~` | `pageUp` / `pageDown` |
| `\x1b[Z` | `shift+tab` | | `\x1b[3~` / `\x1b[2~` | `delete` / `insert` |
| `\x1b` | `escape` | | `\x1b[1;5A` | `ctrl+up` |
| `\x7f` | `backspace` | | `\x1b[1;3A` / `\x1b[1;2A` | `alt+up` / `shift+up` |
| `\x08` | `ctrl+backspace` on Windows Terminal, else `backspace` | | `\x1b[1;6A` | `shift+ctrl+up` |
| `\x03` `\x01` `\x11` | `ctrl+c` `ctrl+a` `ctrl+q` | | `\x1b\r` | `alt+enter` |
| `\x1f` / `\x1d` | `ctrl+_` / `ctrl+]` | | `\x1bb` | `alt+b` |
| `\x1bOP`, `\x1b[15~`, `\x1b[24~` | `f1`, `f5`, `f12` | | `a` `A` `/` `?` | `a`, `A`, `/`, `?` |

Kitty/CSI-u forms (all parse the same names): `\x1b[13;2u` `shift+enter`, `\x1b[13;5u` `ctrl+enter`,
`\x1b[27u` `escape`, `\x1b[99;5u` `ctrl+c`, `\x1b[97;2u` `shift+a`, `\x1b[120;3u` `alt+x`,
`\x1b[107;9u` `super+k`, `\x1b[47;5u` `ctrl+/`. Release `\x1b[97;1:3u` -> `undefined` (and
`isKeyRelease` true); repeat `\x1b[97;1:2u` -> `a` (a held key keeps firing).
With Kitty active `\r` and `\n` both -> `enter`, `\x1bb` -> `alt+b`.
Not keys at all (return `undefined`): bracketed paste `\x1b[200~...\x1b[201~`, SGR mouse `\x1b[<...M`.

## 3. Keybinding registry (`keybindings.ts`, `app-keybindings.ts`)

`getKeybindings()` (keybindings.ts:346) returns the process-global `KeybindingsManager`. In live omp
it is the app manager built from `keybindings.yml` (`app-keybindings.ts:612`, created at
`pi-coding-agent/src/modes/interactive-mode.ts:2098`), so **user remaps apply**. Outside omp
(tests, scripts) it is a TUI-only manager: `app.*` actions have **no keys** there (`getKeys` -> `[]`).

API: `kb.matches(data, "tui.select.confirm")` (293), `kb.matchesCanonical(canonical, id)` (304; hot
path: `canonicalKeyId(parseKey(d))` once, probe many), `kb.getKeys(id): KeyId[]` (309),
`kb.getDefinition(id)`, `kb.getConflicts()`, `kb.setUserBindings()`, `getDisplayString(id)` (app
manager only, 666). `KeybindingsManager.inMemory(userBindings?)` (app-keybindings.ts:623) builds a
defaults-only manager.

**The `keybindings` argument of `ctx.ui.custom((tui, theme, keybindings, done) => ...)` is
`KeybindingsManager.inMemory()`** (`extension-ui-controller.ts` `showHookCustom`): defaults including
`app.*`, but **not** the user's overrides. Use `getKeybindings()` for matching; use the argument only
when you need `app.*` defaults while hinting (`appKeyHint(keybindings, ...)`).

Types: `Keybinding` = `keyof Keybindings` (interface is declaration-merged; `app.*` ids exist only
after something imports `@oh-my-pi/pi-tui/app-keybindings`, which `chrome` does).

### 3a. `tui.*` defaults (`TUI_KEYBINDINGS`, keybindings.ts:58)

| id | default keys |
|---|---|
| `tui.select.up` / `down` | `up` / `down` |
| `tui.select.pageUp` / `pageDown` | `pageUp` / `pageDown` |
| `tui.select.confirm` | `enter` (components also accept raw `"\n"`) |
| `tui.select.cancel` | `escape`, `ctrl+c` |
| `tui.input.submit` | `enter` |
| `tui.input.newLine` | `shift+enter`, `ctrl+j` (a raw LF still parses as `enter`) |
| `tui.input.tab` | `tab` |
| `tui.input.copy` | `ctrl+c` |
| `tui.editor.cursorUp/Down` | `up` / `down` |
| `tui.editor.cursorLeft` / `Right` | `left`,`ctrl+b` / `right`,`ctrl+f` |
| `tui.editor.cursorWordLeft` / `Right` | `alt+left`,`ctrl+left`,`alt+b` / `alt+right`,`ctrl+right`,`alt+f` |
| `tui.editor.cursorLineStart` / `End` | `home`,`ctrl+a` / `end`,`ctrl+e` |
| `tui.editor.jumpForward` / `Backward` | `ctrl+]` / `ctrl+alt+]` |
| `tui.editor.pageUp` / `pageDown` | `pageUp` / `pageDown` |
| `tui.editor.deleteCharBackward` / `Forward` | `backspace` / `delete`,`ctrl+d` |
| `tui.editor.deleteWordBackward` | `ctrl+w`,`alt+backspace`,`ctrl+backspace`,`super+alt+backspace` |
| `tui.editor.deleteWordForward` | `alt+delete`,`alt+d`,`ctrl+delete`,`super+alt+delete`,`super+alt+d` |
| `tui.editor.deleteToLineStart` / `End` | `ctrl+u` / `ctrl+k` |
| `tui.editor.yank` / `yankPop` | `ctrl+y` / `alt+y` |
| `tui.editor.undo` | `ctrl+-`,`ctrl+_` |
| `tui.editor.spellingSuggestions` | `ctrl+.` |

### 3b. `app.*` defaults that matter inside an extension UI (`KEYBINDINGS`, app-keybindings.ts:89)

`app.interrupt` `escape`; `app.clear` `ctrl+c`; `app.exit` `ctrl+d`; `app.suspend` `ctrl+z`;
`app.message.followUp` `ctrl+q`,`ctrl+enter` (the "submit multi-line text" chord; Windows Terminal
cannot send a distinct Ctrl+Enter, hence `ctrl+q`); `app.approval.approve` `ctrl+enter`,`ctrl+q`;
`app.editor.external` `ctrl+g`; `app.tools.expand` `ctrl+o`; `app.retry` `f5`,`alt+r`;
`app.thinking.cycle` `shift+tab`; `app.thinking.toggle` `ctrl+t`; `app.model.cycleForward` `ctrl+p`;
`app.model.select` `alt+m`; `app.history.search` `ctrl+r`; `app.agents.hub` `alt+a`; `app.live.toggle`
`ctrl+l`; `app.ask.hide` `alt+h`; `app.display.reset` `alt+l`. Several session ids share keys
(`ctrl+r`, `ctrl+s`, `ctrl+p`) because they apply in different views. **Avoid claiming these in an
extension component**; they may be consumed before or alongside your `handleInput`.

### 3c. Matcher helpers (`keybinding-matchers.ts`, import `@oh-my-pi/pi-tui/keybinding-matchers`)

`matchesSelectUp/Down/PageUp/PageDown/Cancel(data)` (36-59), `matchesAppInterrupt(data)` (12; falls
back to Escape when `app.interrupt` is unbound), `matchesAppFollowUp(data)` (101; `ctrl+q`/`ctrl+enter`,
also treats modifier-tagged LF as Ctrl+Enter), `matchesAppApprove(data)` (120), `matchesAppToolsExpand`,
`matchesAppExternalEditor`; effective-key getters `appToolsExpandKey()`, `appExternalEditorKey()`,
`appApproveKeys()`.

## 4. Key-hint formatting (hint bars)

Rule: every key shown to the user goes through the formatter so it matches the theme's glyph preset
and platform; never hand-type `"Esc"`/`"Ctrl+C"` in hint text.

`@oh-my-pi/pi-tui/app-keybindings` (re-exports `key-hint-format.ts`):
| fn | example result (unicode preset, Windows) |
|---|---|
| `formatKeyHint("enter")` (90) | `⏎`; `escape` `⎋`; `shift+tab` `⇧⇥`; `ctrl+c` `Ctrl+C`; `alt+up` `Alt+↑`; `ctrl+shift+p` `Ctrl+⇧P`; `f5` `F5`; `pageUp` `PgUp`; `space` `␣`; bare letter stays lowercase `q` |
| `formatKeyHints(["f5","alt+r"])` (129) | `F5/Alt+R` |
| `formatDoubleTap(key)` (134) | `←←` |
| `setKeyHintPlatform("darwin")` (32) | test seam: `⌃⇧C`, `⌥↑` |
| `formatTooltipKey(key)` (101) | unicode keycaps regardless of preset (native tooltips) |

`@oh-my-pi/pi-tui/chrome` (`chrome/keybinding-hints.ts`):
| fn | use |
|---|---|
| `keyHint(action, "to confirm")` (57) | dim key + muted description for a **configurable** `tui.*`/`app.*` action; empty key if the action is unbound in the active registry |
| `rawKeyHint(["up","down"], "navigate")` (78) | fixed keys; alternatives slash-joined |
| `editorKey(action)` (18) / `editorKeys(a, b)` (24) | primary key(s) as plain strings: `editorKeys("tui.select.up","tui.select.down")` -> `↑/↓` |
| `appKeyHint(keybindings, action, desc)` (70) / `appKey(...)` (44) | app actions via an explicit manager |
| `boundKeys(action, fallback)` (33) | keys or fallback when unbound (mirrors the matchers' fallbacks) |
| `interruptKey()` (39) | primary interrupt key string |

House hint line: `↑/↓ navigate  ⏎ select  ⎋ cancel` - key then action, two spaces between hints
(`overlays/hook-selector.ts:323`). Hint rows are one line: truncate with `truncateToWidth(hint, width)`.

## 5. Terminal quirks (what the code works around, so you do not have to)

- **Kitty keyboard protocol**: when a terminal answers `CSI ? u`, ProcessTerminal pushes flags 5
  (disambiguate + alternate keys; no event reporting), 7 if a parent app already enabled event types, or
  on ConPTY (native Windows, WSL) only 1/3 because flag 4 makes ConPTY drop Shift+letter
  (`terminal.ts:1639-1660`). So release events are normally **not** delivered; when they are, TUI drops
  them before `handleInput` unless the focused component sets `wantsKeyRelease = true` (`tui.ts:3030`).
  Repeats arrive as ordinary presses. Never rely on key-up.
- **Windows Terminal Ctrl+Backspace**: it sends raw `0x08` for Ctrl+Backspace and `0x7f` for Backspace;
  `matchesKey`/`parseKey` map `0x08` -> `ctrl+backspace` only when `WT_SESSION` is set, not over SSH and
  not inside tmux/screen/Zellij. Force with `PI_TUI_RAW_BACKSPACE_IS_CTRL=1` (keys.ts:48-55).
- **Ctrl+Enter / Shift+Enter**: legacy terminals send plain `\r` for both. Windows Terminal < 1.25
  has no Kitty protocol, so omp enables win32-input-mode (`windows-input-mode.ts`) to recover them.
  Never make Ctrl+Enter or Shift+Enter the *only* way to do something: offer `ctrl+q` (the
  `app.message.followUp` default) or a plain key too.
- **AltGr on Windows**: before microsoft/terminal#20052 AltGr+key arrives as `alt+<base>`; omp recovers the
  produced character (`windows-altgr.ts`). Do not bind bare `alt+<letter>` / `ctrl+alt+<letter>` for
  commands users must also type on AltGr layouts.
- **Raw LF** (`\n`): parses as `enter`; `tui.input.newLine`'s `ctrl+j` default therefore never matches
  a raw LF (`matchesKey("\n","ctrl+j")` is false). Components treat `data === "\n"` like Enter.
- **Escape ambiguity**: a lone `\x1b` is held up to 75 ms by `StdinBuffer` to see if it starts a sequence
  (`stdin-buffer.ts:524`), so Esc has that latency; do not build chords on Esc-then-key.
- **Modifier+symbol overlaps**: `ctrl+[` is Escape, `ctrl+i` is Tab, `ctrl+m` is Enter, `ctrl+h` can be
  Backspace (keys.ts header comment). Avoid them.
- **Reserved**: the TUI itself grabs `shift+ctrl+d` (debug) before components (`tui.ts:3022`), and
  Ctrl+C / Esc get a double-press grace window for the app (`tui.ts:2983`).
- **macOS Terminal.app** swallows Option; `app.message.dequeue` therefore also binds `shift+up`.

## 6. Paste

Terminals wrap pastes in `\x1b[200~ ... \x1b[201~`; `Input` and `Editor` buffer and decode them
internally (`BracketedPasteHandler`, `bracketed-paste.ts:179`; reassembles chunks, 64 MiB cap,
undoes tmux re-encoded control bytes). A hand-rolled component that wants pastes must feed the data
to a handler or an inner `Input`; otherwise the paste arrives as one giant `data` string that
`parseKey` reports as `undefined`. Some hosts instead call `component.pasteText?.(text)` (OSC 5522
clipboard read) - implement `pasteText(text)` on wrappers and forward it (`Form.pasteText`,
`FormField.pasteText`, `Input.pasteText`, `Editor.pasteText` exist). Single-line components strip
newlines/control bytes (`input.ts:51`); `Editor` collapses > 10 lines or > 1000 chars into a
`[Paste #N ...]` token unless `onLargePaste` takes it.

## 7. Mouse (`mouse.ts`)

Reports are SGR (`\x1b[<button;col;rowM|m`) and arrive in `handleInput(data)` like keys.
`parseSgrMouse(data) -> SgrMouseEvent | null` (39): `{button, col, row, release, wheel: -1|1|null,
motion, leftClick}`; `col`/`row` **0-based screen coordinates**. `routeSgrMouseInput(data, handler)` (61)
does the `startsWith("\x1b[<")` pre-check + parse; returns false when `data` is not a mouse report.
Horizontal wheel (66/67) is `wheel: null`. `routeSelectListMouse(target, event, line)` (85) drives a
SelectList-like target (wheel, hover via `motion`, click), `MouseRoutable.routeMouse(event, line, col)`
(107) is the contract containers use (Form, FormField, WizardStep, layout Stack/Row/SplitPane,
SelectList implement it; SettingsList does not).

**When do mouse reports arrive?** TUI enables tracking (`\x1b[?1000h\x1b[?1003h\x1b[?1006h`,
`tui.ts:108`) only (a) while the topmost visible overlay has `fullscreen: true` (and
`mouseTracking !== false`, `tui.ts:3811-3815`) or (b) on the normal screen when the user turned on
the `tui.mouse` setting and no overlay is visible. So for an extension: pass
`ctx.ui.custom(factory, { overlay: true, overlayOptions: { fullscreen: true, anchor: "top-left",
width: "100%", maxHeight: "100%", margin: 0 } })`; the frame then paints from screen row 0 and
`event.row` indexes your rendered lines directly (mouse tracking also steals native text selection).
In a non-fullscreen custom component do not expect mouse events; always keep full keyboard parity.
Never feed unknown `\x1b[<` data to text inputs (partial reports are held by `StdinBuffer`, but a
component that ignores the prefix check would insert garbage). Hit-testing recipe: record
`row -> index` in `render()` (`SelectList.hitTest`, `examples/custom-list.ts`).

## 8. TUI-level input hooks

- `tui.addInputListener(fn)` / extension `ctx.ui.onTerminalInput(fn)`: `fn(data) => {consume?, data?} |
  undefined`, runs before the focused component (rewrite or swallow keys globally; returns an unsubscribe).
- `component.capturesInput?(data): boolean` (`tui.ts:309`): if true, `handleInput` runs **before** input
  listeners and debug shortcuts (Input uses it for the push-to-talk space gesture). Use it to reserve a key
  against global listeners.
- `component.wantsKeyRelease = true`: also receive Kitty release events (check `isKeyRelease(data)` first;
  `parseKey` returns undefined for them).
