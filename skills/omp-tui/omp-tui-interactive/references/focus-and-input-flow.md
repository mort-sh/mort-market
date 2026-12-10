# Focus and input flow

Verified against `@oh-my-pi/pi-tui` 18.12.2 and `pi-coding-agent` 18.12.2 (paths relative to each
package's `src/`). The end-to-end claims below were executed with a real `TUI` on a fake terminal
(`scripts/fake-terminal.ts`; 13/13 checks passed).

## 1. How a key reaches your component

`ProcessTerminal` -> `StdinBuffer` (splits stdin into whole key sequences / pastes / mouse reports)
-> `TUI#handleInput(data)` (`tui.ts:2910`):

1. terminal reports (Tern protocol, cursor-position replies) are consumed, never delivered;
2. if the focused overlay became invisible, focus is redirected to the topmost visible overlay;
3. `capturesInput(data)` preflight on the effective input owner: if true, `handleInput` runs now,
   **before** global listeners (`tui.ts:2990-2996`);
4. `addInputListener` listeners (extension `ctx.ui.onTerminalInput`) may rewrite (`data`) or swallow
   (`consume`) the key;
5. cell-size replies and the `shift+ctrl+d` debug chord are handled;
6. Kitty release events are dropped unless `wantsKeyRelease`;
7. `focused.handleInput(data)` then **`tui.requestRender()` automatically** (`tui.ts:3028-3034`).

Consequences:
- Only the **single focused component** gets `handleInput`. A `Container` has no `handleInput`; focusing
  a Container routes nothing (verified: input to a plain Container was dropped). Containers/wrappers
  that own interactive children must implement `handleInput` themselves and forward.
- You do not call `requestRender()` for state changed inside `handleInput`. Call
  `tui.requestRender()` for changes made elsewhere: timers, promise results, `fs.watch`, streamed data.
  (Official examples call it redundantly; harmless.)
- One `handleInput` call can carry a whole pasted chunk or several coalesced keys; text components
  loop internally. Do not assume one key per call.

## 2. `ctx.ui.custom()` mechanics

```ts
const result = await ctx.ui.custom<T>((tui, theme, keybindings, done) => component, options?)
// options: { overlay?, overlayOptions?: OverlayOptions | () => OverlayOptions, onHandle?, signal? }
```
Source: `pi-coding-agent/src/modes/controllers/extension-ui-controller.ts` `showHookCustom` (~1278-1349).
- Factory may be async. `done(value)` resolves the promise **once** (later calls are ignored), calls
  `component.dispose?.()`, removes the UI and restores focus to the main editor with its text.
- **Non-overlay (default)**: the component replaces the editor container and receives
  `tui.setFocus(component)`: it is focused, so `component.focused` is set if it has a `focused`
  property. The transcript above stays visible and the main prompt is hidden until `done`.
- **Overlay** (`overlay: true`): `tui.showOverlay(component, overlayOptions ?? { anchor:
  "bottom-center", width: "100%", maxHeight: "100%", margin: 0 })`; showOverlay focuses it
  (`tui.ts:1293`). `OverlayOptions` (`tui.ts:453`): `width, minWidth, maxHeight, anchor, offsetX/Y,
  row, col, margin, visible(termW, termH), fullscreen, mouseTracking`. Use `fullscreen: true` for
  mouse reports. `omp-tui-overlays` owns frames/positioning; this skill owns what the component does
  with input.
- While an overlay holds the keys, `tui.setFocus(x)` for an `x` outside it is redirected back to the
  overlay (`tui.ts:1233-1245`). A component inside an overlay therefore routes input to its children
  itself instead of calling `setFocus`; if you truly need TUI-level focus on a child, implement
  `ownsOverlayFocusTarget(component): boolean` on the overlay root (`OverlayFocusOwner`, `tui.ts:352`).
- `signal` aborts: promise rejects with the abort reason (`AbortError`), UI is torn down. Wrap awaits
  in try/catch when you pass one.
- The `keybindings` argument is `KeybindingsManager.inMemory()` (defaults, no user overrides); match
  with `getKeybindings()` instead (see `keys-and-mouse.md`).
- RPC mode's `custom()` just resolves `undefined` without showing anything (`rpc-mode.ts:1542`); print
  mode has no UI. Guard with `if (!ctx.hasUI) return` and treat an `undefined` result as cancel.

## 3. The Focusable contract

`interface Focusable { focused: boolean; setUseTerminalCursor?(b: boolean): void }` (`tui.ts:375`),
detected by `"focused" in component` (`isFocusable`, 396). TUI sets `focused` on the **one** component
it focuses and clears it on the previous; it never walks children. When focused, a text component
emits `CURSOR_MARKER` (`"\x1b_pi:c\x07"`, zero-width) at the caret; TUI strips it and parks the
hardware cursor there (IME candidate window, accessibility). `setUseTerminalCursor(true)` switches
Input/Editor from the inverted-cell software caret to the real cursor; TUI calls it on focus and when
the cursor preference changes.

So a wrapper holding an `Input`/`Editor`/`Form` must forward both:

```ts
class Panel implements Component, Focusable {
  readonly input = new Input();
  get focused() { return this.input.focused; }
  set focused(v: boolean) { this.input.focused = v; }       // getter/setter satisfies Focusable
  setUseTerminalCursor(use: boolean) { this.input.setUseTerminalCursor(use); }
  handleInput(d: string) { this.input.handleInput(d); }
  render(w: number) { return this.input.render(w); }
}
```
Without forwarding nothing breaks visibly (the software caret still shows) but the CURSOR_MARKER is
never emitted, so IME placement is wrong. Multi-field wrappers must forward `focused` to **only the
active** child (what `Form` does; `form.ts:546-657`) - two children both `focused` would emit two
markers.

Components that are focused only when shown (dialog submenus) can set `child.focused = true` in their
constructor, as `examples/settings-panel.ts` does for the text submenu.

## 4. Input -> state -> invalidate -> render loop

```ts
class MyList implements Component {
  #state = { ...initial };
  handleInput(data: string): void {                 // 1. mutate state only; no rendering here
    if (getKeybindings().matches(data, "tui.select.down")) this.#state.index++;
    else if (matchesKey(data, "space")) this.#toggle();
    // 2. TUI schedules requestRender() for you
  }
  render(width: number): readonly string[] {        // 3. pure function of state + width
    return this.#lines(width);                      //    must not exceed `width` columns per line
  }
  invalidate(): void {                              // 4. theme/width changed: drop caches only
    this.#cache = undefined;
  }
  dispose(): void { clearInterval(this.#timer); }   // 5. timers/subscriptions
}
```
- `render` must be cheap and deterministic. Unchanged components should return the **same array
  reference** as last time (Container memoises on it, `tui.ts:230-241`); cache rows keyed by
  `width` + state revision if rendering is costly.
- `invalidate()` is called on theme change; it must not call `requestRender` or rebuild eagerly.
  Pre-colored strings baked in the constructor go stale after a theme switch, so style inside
  `render()` (or rebuild in `invalidate()`).
- Every rendered line must fit `width`: `truncateToWidth(line, width)`, `visibleWidth(s)`,
  `padding(n)`, `wrapTextWithAnsi(text, width)` from `@oh-my-pi/pi-tui`. Overflowing lines break the
  frame (and wide characters/emoji count 2 columns).
- Async completion (validation, fetch): set state, then `tui.requestRender()` (from the factory
  argument). Ignore stale results with a request-id guard (`SelectFormField` does this).

## 5. Composite component patterns

| need | pattern | example |
|---|---|---|
| list + header + hint | own `render` concatenating `[...head, ...list.render(w), hint]`; forward `handleInput` to the list; offset mouse rows by head length | `examples/fuzzy-picker.ts` |
| Esc closes, Esc first clears a filter | SettingsList already does; SelectList does not (Esc cancels). Implement by checking `list.getFilter()` before forwarding Esc | - |
| text + preview | `FormField` or manual; refresh preview from `onSelectionChange` | `SelectFormField.getPreview` |
| nested submenu | return any Component from `SettingItem.submenu`; it gets all input until `done()` | `examples/settings-panel.ts` |
| step flow | controller rebuilds a `WizardStep` per step; back = Esc | `examples/wizard.ts` |
| confirm-before-act | `SelectItem.confirmation` (second Enter) or a yes/no SelectList | `select-list.ts:51` |
| read one key (e.g. "press a key to bind") | handle `data` yourself; `parseKey(data)` for the name, ignore `undefined` | - |

## 6. Headless verification

`scripts/key-driver.ts` (`drive(component).press("down","enter")` prints the rendered frame after each
key) proves `handleInput`/`render`. `scripts/fake-terminal.ts` (`mount(component)`) runs the same
component through a real `TUI`, proving focus propagation, auto re-render, release-event filtering
and `capturesInput`. Call `ensureThemeSync()` first (`theme` is `undefined` until then).
