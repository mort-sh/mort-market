# Accessibility / UX checklist for interactive omp UIs

Tick every box before shipping an interactive extension component. Items marked (src) are enforced
by omp's own components, so copying them keeps you native.

## Keyboard
- [ ] Every action works from the keyboard; mouse is an extra, never the only path.
- [ ] Navigation/confirm/cancel go through `getKeybindings().matches(data, "tui.select.*")`, not raw
      bytes, so remaps (`keybindings.yml`) and the Ctrl+C/Esc dual cancel keep working.
- [ ] Component-specific keys use `matchesKey(data, "<id>")` with ids exactly as the library spells
      them (`pageUp`, not `pgup`; `escape`/`esc`; `shift+tab`).
- [ ] Esc always backs out one level (clear filter -> close submenu -> close dialog -> cancel). Enter
      confirms. Tab/Shift+Tab move between fields. Space toggles. (src: SettingsList, Form, wizard)
- [ ] No key is *only* reachable by Ctrl+Enter / Shift+Enter / Alt+letter: Windows Terminal and
      AltGr layouts cannot send them reliably. Provide `ctrl+q` or a plain key as well.
- [ ] No collision with global chords while your UI is up: `ctrl+c`, `ctrl+d`, `ctrl+z`, `ctrl+o`,
      `ctrl+p`, `ctrl+r`, `ctrl+t`, `ctrl+l`, `alt+m`, `alt+a`, `alt+h`, `f5` (list in keys-and-mouse.md 3b).
- [ ] Avoid ambiguous terminal chords: `ctrl+[ ctrl+i ctrl+m ctrl+h`, Esc followed by a key.
- [ ] Held keys are fine (repeat events arrive as presses); destructive actions need confirmation
      (`SelectItem.confirmation`, or a second keypress) so key-repeat cannot fire them twice.
- [ ] Printable keys filter/type only where the user expects it. In a list, typing filters; an action
      letter (`d`, `a`) is OK only when there is no search box, otherwise it collides with filtering.

## Discoverability
- [ ] A one-line hint bar at the bottom lists the 3-6 keys that matter, built with
      `rawKeyHint`/`keyHint` (never hand-typed key names), format `key action  key action`.
- [ ] Hints reflect state (e.g. show `⏎ confirm` only when the row is actionable; show `esc clear`
      while a filter is active).
- [ ] The current position is visible: `3/20`, scroll info, "Step 2/3", the focused field highlighted
      (cursor glyph + accent colour, not colour alone).
- [ ] Empty and no-match states have text (`emptyText`, `noMatchText`), never a blank panel.
- [ ] Disabled/unavailable options remain visible with a reason (`SelectItem.disabled` + description).

## Feedback
- [ ] Validate early: live for cheap checks, on submit otherwise; error text sits next to the field
      (`FormField.setError`, single line <= 100 chars) and says how to fix it.
- [ ] Never lose input on a validation error; keep the field focused and the value intact.
- [ ] Secrets use `Input.mask`/`secret:true`; never echo them in hints, status or notify messages.
- [ ] Long work shows progress and can be cancelled (Esc); results of `done()` are `undefined` on cancel,
      so callers distinguish cancel from empty.
- [ ] State changes confirmed visibly (toggle shows `on`/`off`, "changed" marker via
      `SettingItem.changed`), and applied/persisted exactly once.

## Layout and rendering
- [ ] Every line <= `width` columns (`truncateToWidth`, `visibleWidth`); test widths 40, 60, 100.
- [ ] Height is stable while interacting (pad like SettingsList does) so the prompt below does not
      jump; cap lists with `maxVisible` and scroll (`scrollOffsetForRow`, SelectList).
- [ ] Prefer styling inside `render()` with the live `theme` (strings baked at construction go stale) so a theme
      switch recolours the UI; use semantic tokens (`accent`, `muted`, `dim`, `error`, `success`,
      `warning`) and never hard-coded ANSI colours. Colour is never the only signal (add glyph/text).
- [ ] Use glyph-preset aware helpers for symbols and keys (`theme.status.*`, `formatKeyHint`) so ascii
      terminals still read correctly.
- [ ] Wide characters and ANSI-styled strings measured with `visibleWidth`, never `.length`.

## Focus, cursor, IME
- [ ] Wrappers around `Input`/`Editor`/`Form` implement `Focusable` and forward `focused` and
      `setUseTerminalCursor` to exactly one active child, so the hardware cursor (IME candidate
      window, screen-reader cursor tracking) sits in the real text caret.
- [ ] Pastes work in text fields (bracketed paste handled by `Input`/`Editor`; wrappers forward
      `pasteText`).
- [ ] Focus returns to the main prompt after `done()` (automatic with `custom()`); `dispose()`
      clears timers/subscriptions.

## Mouse (optional layer)
- [ ] Requires `fullscreen: true` overlay; otherwise no events arrive. Wheel scrolls, hover highlights,
      click selects/activates the same thing Enter would.
- [ ] Hit-testing uses rows recorded in `render()` for the current frame, offset by any rows you
      draw above the list.
- [ ] Non-mouse terminals and users with mouse tracking off lose nothing.

## Robustness
- [ ] `done()` is called exactly once per path (cancel, submit, error); async handlers guard stale
      results with a request id.
- [ ] Headless proof: drive the component with `scripts/key-driver.ts` (happy path, cancel, validation
      failure, empty state) and, for focus, `scripts/fake-terminal.ts`.
- [ ] Non-interactive modes: `if (!ctx.hasUI)` fall back (print/RPC cannot show `custom()`).
