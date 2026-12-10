# ExtensionUIContext - every member (omp 18.12.2)

Types: `pi-coding-agent/dist/types/extensibility/extensions/types.d.ts` (`ExtensionUIContext` :141-231, `ExtensionUIDialogOptions` :71, `ExtensionCustomOptions` :116, `ExtensionApprovalPrompt` :129).
TUI host implementation: `pi-coding-agent/src/modes/controllers/extension-ui-controller.ts` (context literal :156-200; dialogs :1108-1260; `showHookCustom` :1277-1357; `#presentDialog` :1474).
Reach it as `ctx.ui` (event/command/tool contexts). Gate with `ctx.mode === "tui"` (NOT `ctx.hasUI`, see below).

## Mode matrix (what happens outside the TUI)

| Mode | `ctx.mode` | `hasUI` | dialogs (select/confirm/input/editor) | `custom()` | widgets/status |
|---|---|---|---|---|---|
| interactive TUI | `"tui"` | true | real | real | real |
| RPC (with UI frames) | `"rpc"` | **true** | forwarded as `extension_ui_request` | resolves `undefined` (`rpc-mode.ts:1542`) | forwarded |
| ACP | `"rpc"` (acp-agent.ts:2662, UNVERIFIED which value) | true | elicitation | resolves `undefined` (`acp-agent.ts:583`) | stubbed |
| print / json / `--no-ui` / subagents | `"print"`/`"json"` | false | no-op host: `select`/`input`/`editor` -> `undefined`, `confirm` -> `false`, `askDialog`/`approve` absent (`runner.ts:461-492`) | resolves `undefined` | no-op |

So `hasUI === true` does not imply `custom()` works. Always `if (ctx.mode !== "tui") fallback` before `custom()`, and treat an `undefined` result as "cancelled".

## Dialog options (`ExtensionUIDialogOptions`, :71-114)

| Field | Applies to | Effect |
|---|---|---|
| `signal?: AbortSignal` | all dialogs | abort -> dialog closes, promise resolves `undefined` (select/input/editor/ask) |
| `timeout?: number` (ms) | select, confirm, input, ask, approve | countdown shown in title `Title (12s)`; any key resets it. select/confirm **auto-pick the highlighted option** (confirm -> "Yes"); input cancels (`hook-input.ts`); ask picks recommended/first (`timedOutAskDialogResult`) |
| `onTimeout` / `onTimeoutStart` / `onTimeoutReset` | with `timeout` | callbacks |
| `initialIndex` | select | starting cursor |
| `outline` | select | boxed list |
| `onLeft` / `onRight` | select | arrow keys **close the dialog** (resolve `undefined`) after invoking the callback (`extension-ui-controller.ts:1121-1134`) - used for tab-like navigation between successive dialogs |
| `onExternalEditor` | select | Ctrl+G hook |
| `helpText` | select | **replaces** the default footer hint `↑/↓ navigate  ⏎ select  ⎋ cancel` |
| `selectionMarker: "radio" \| "checkbox"` + `checkedIndices` + `markableCount` | select | leading marker per row; trailing rows beyond `markableCount` (e.g. "Done") keep the plain `❯` cursor |
| `acceptImages` | ask custom answer/notes | allows image paste |
| host-only extras (not in the public type but accepted by the TUI host: `InteractiveSelectorDialogOptions`, `modes/types.ts:96`) | select/confirm | `disabledIndices: number[]` (dimmed, skipped), `inline: boolean` (native only) - **UNVERIFIED as stable API**; the d.ts omits them |

Dialogs are **serialized**: `#presentDialog` queues them FIFO (one on screen at a time, `extension-ui-controller.ts:1474-1530`). `custom()` is not queued.
The extension runner wraps every dialog so it is aborted when the owning handler is aborted (`runner.ts:202-250`) and pauses the handler timeout budget while it waits for the user.

## Members

| Member | Signature | Notes |
|---|---|---|
| `select` | `(title: string, options: (string \| {label; description?})[], dialogOptions?) => Promise<string \| undefined>` | Returns the chosen **label**. Title: first line goes into the border, further lines become accent-coloured detail rows. Option labels support inline markdown. Type-to-search filters the list. `undefined` = Esc/abort. Component: `HookSelectorComponent` (`pi-tui/src/overlays/hook-selector.ts:192`), rendered in the **editor slot** (not an overlay). |
| `confirm` | `(title, message, dialogOptions?) => Promise<boolean>` | Implemented as `select(\`${title}\n${message}\`, ["Yes","No"])` and `=== "Yes"` (`:1174-1182`). Esc/abort -> `false`. Timeout -> Yes. |
| `input` | `(title, placeholder?, dialogOptions?) => Promise<string \| undefined>` | One line. `undefined` = cancelled; empty submit returns `""`. `placeholder` is only shown natively (Tern), the ANSI field draws nothing for it. `HookInputComponent`. |
| `editor` | `(title, prefill?, dialogOptions?, editorOptions?: {promptStyle?: boolean}) => Promise<string \| undefined>` | Multi-line. Default: **Enter = newline, Ctrl+Q / Ctrl+Enter submits**, Esc cancels, Ctrl+G external editor. `promptStyle: true`: Enter submits, Shift+Enter newline. `HookEditorComponent`. Editor body height is bounded to terminal rows minus ~10. |
| `askDialog?` | `(questions: ExtensionAskDialogQuestion[], dialogOptions?) => Promise<ExtensionAskDialogResult \| undefined>` | Optional member. Tabbed multi-question form with Review tab, per-option description/preview, notes (`n`), "Other (type your own)", multi-select (`multi: true`), `recommended` index. Result `{kind:"submit", results[]}` or `{kind:"chat"}` ("Chat about this"); `undefined` = cancelled. Per result: `selectedOptions[]`, `customInput?`, `note?`, `timedOut?`. Types re-exported from `@oh-my-pi/pi-coding-agent`. Fixed panel height (70% of rows, min 12). |
| `approve?` | `(prompt: {full; compact; session?}, dialogOptions?) => Promise<"once" \| "session" \| "deny">` | Optional. Tool-approval prompt: title line then details; `compact` is shown first (one row), `app.tools.expand` swaps in `full`; Approve / (`session` label) / Deny; Enter and approve chord ignored for the first 500 ms after mount (`APPROVE_ARM_MS`). Anything but explicit approval = `"deny"`. Typing a message in the composer beneath denies the call. If absent: fall back to a 2-option `select`. |
| `notify` | `(message, type?: "info"\|"warning"\|"error") => void` | Transcript line, not a toast. info = dim status line (replaces the previous status line when it is still the last transcript item); warning = `Warning: …` in warning colour; **error = `Error: …` AND the host stops the working spinner / clears pending input** (`interactive-mode.ts:7641-7652`) - use `warning` for recoverable problems. |
| `onTerminalInput` | `(handler: (data: string) => {consume?: boolean; data?: string} \| undefined) => () => void` | Raw stdin listener, TUI only; runs **before** overlays/focused component (`tui.ts:2999-3014`). `{consume:true}` swallows the key, `{data}` rewrites it. Returns unsubscribe (also auto-cleared on reload). |
| `setStatus` | `(key: string, text: string \| undefined) => void` | Footer status segment per key. SGR colour from `theme.fg()` is preserved, everything else sanitized (`sanitizeHookStatusText`). `undefined` clears. |
| `setWorkingMessage` | `(message?: string) => void` | Spinner text while the agent works; no argument restores the default. Set while idle -> applied at the next work start. |
| `setWidget` | `(key, content: string[] \| factory \| undefined, {placement?: "aboveEditor"\|"belowEditor"}) => void` | Persistent, non-interactive block. string[] capped (`MAX_WIDGET_LINES`, "... (widget truncated)"). Owned by `omp-tui-chrome`. |
| `setFooter` / `setHeader` | `(factory \| undefined) => void` | **No-ops in the 18.12.2 interactive host** (`extension-ui-controller.ts:194-195`, also RPC/ACP/noop). Do not rely on them. |
| `setTitle` | `(title: string) => void` | Terminal window/tab title. |
| `custom<T>` | see below | Show your own component; resolves with the value passed to `done`. |
| `setEditorText` / `getEditorText` / `pasteToEditor` | `(text) => void` / `() => string` / `(text) => void` | Core prompt editor. `pasteToEditor` goes through bracketed-paste handling (large-paste markers). |
| `addAutocompleteProvider` | `(factory: (current) => AutocompleteProvider) => void` | Stack autocomplete behaviour. |
| `setEditorComponent` / `getEditorComponent` | `(factory \| undefined)` | Replace the composer with a `CustomEditor` subclass. |
| `theme` | `readonly Theme` | Live getter of the global theme. |
| `getAllThemes` / `getTheme(name)` | `Promise<{name,path}[]>` / `Promise<Theme\|undefined>` | |
| `setTheme` | `(theme: string \| Theme) => Promise<{success; error?}>` | Only a **name** works; a `Theme` object returns `{success:false, error:"Direct theme object not supported"}` (`:187-190`). |
| `getToolsExpanded` / `setToolsExpanded` | `() => boolean` / `(b) => void` | Tool-output expansion. |
| `openTerminal?` | `(TerminalLaunchRequest) => Promise<TerminalLaunchResult>` | Optional; open a multiplexer pane (tmux/etc.) running argv. |
| `supportsEditor?`, `timeoutStartsOnPresentation?` | flags | Capability flags, TUI sets both true. |

## `custom<T>()` in depth

```ts
custom<T>(
  factory: (tui: TUI, theme: Theme, keybindings: KeybindingsManager, done: (result: T) => void)
            => ExtensionUiComponent | Promise<ExtensionUiComponent>,   // Component & { dispose?() }
  options?: { overlay?: boolean; overlayOptions?: OverlayOptions | (() => OverlayOptions);
              onHandle?: (h: OverlayHandle) => void; signal?: AbortSignal },
): Promise<T>
```

Runtime (`showHookCustom`, `extension-ui-controller.ts:1277-1357`):

1. Saves the current editor text. `factory` runs inside `Promise.try` (sync throw or async rejection rejects the `custom()` promise).
2. **Without `overlay`** (inline mode): the component *replaces the editor area* (`editorContainer`), gets focus, and the saved editor text is restored on close. The transcript above stays visible and scrollable; height flows naturally; there are no placement options. Use for loaders and simple pickers (this is how `BorderedLoader` examples work).
3. **With `overlay: true`**: `tui.showOverlay(component, overlayOptions ?? DEFAULTS)`; the component gets focus; `onHandle(handle)` receives `{hide, setHidden, isHidden}`.
   - `overlayOptions` **replaces** the host defaults (it is `??`, not a merge). Defaults when omitted: `{anchor:"bottom-center", width:"100%", maxHeight:"100%", margin:0}`. Always pass a complete set. A function form is evaluated once at open.
   - `OverlayOptions` (`pi-tui/src/tui.ts:453-507`): `width`/`maxHeight` = number or `"NN%"`; `minWidth`; `anchor` (`center`, `top-left`, `top-center`, `top-right`, `left-center`, `right-center`, `bottom-left`, `bottom-center`, `bottom-right`); `offsetX`/`offsetY`; `row`/`col` (number or %, override anchor); `margin` (number or `{top,right,bottom,left}`); `visible(termW, termH)`; `fullscreen`; `mouseTracking`.
   - Layout rules (`tui.ts:3085-3185`): default width = `min(80, availWidth)`; clamped to `[1, availWidth]` after `minWidth`; maxHeight defaults to available height; component rows beyond maxHeight are cut (bottom clipped, or top clipped for bottom-anchored overlays, `tui.ts:3248-3254`). The overlay is an opaque rectangle: each row is padded to the overlay width when composited (`render/composite.ts`). It does **not** auto-grow to maxHeight: the component's own row count is the height.
   - `fullscreen: true`: borrows the alternate screen for the overlay's lifetime (transcript untouched, no scrollback bytes, mouse reporting on unless `mouseTracking:false`). The host's canonical fullscreen options: `{anchor:"bottom-center", width:"100%", maxHeight:"100%", margin:0, fullscreen:true}` (`selector-controller.ts:233-238`). A fullscreen component must paint `tui.terminal.rows` rows.
4. **Close**: calling `done(value)` (first call wins; later calls are ignored) runs `component.dispose?.()`, `handle.hide()`, restores the editor (inline mode), refocuses the editor and resolves the promise. `signal` abort **rejects** with `signal.reason` (or `AbortError`) after the same cleanup. The runner also merges the handler's abort signal into `options.signal`, so an aborted command/tool call rejects any open `custom()` - wrap in try/catch if you must clean up.
5. `keybindings` is `KeybindingsManager.inMemory()` - a **fresh defaults-only manager** (`extension-ui-controller.ts:1284`, `app-keybindings.ts:623`); it does **not** carry the user's remaps. For remap-aware matching use `@oh-my-pi/pi-tui/keybinding-matchers` (`matchesSelectUp/Down/PageUp/PageDown/Cancel`, `matchesAppInterrupt`, ...) or `getKeybindings().matches(data, "tui.select.cancel")`, which read the host's global registry.
6. Key routing: the overlay's component is focused and receives `handleInput(data)`; while a visible overlay holds keys the editor receives nothing. `onTerminalInput` listeners still run first. If the component implements `Focusable` (`focused: boolean`) the TUI sets it on focus changes - forward it to an embedded `Input`/`Editor` so the caret draws.

7. Mouse: terminal mouse reporting is on only while the topmost visible overlay is `fullscreen: true` (and `mouseTracking !== false`), or, with no overlay, when the user enabled `tui.mouse` (inline click capture). A non-fullscreen overlay gets **no mouse events** (`tui.ts:3806-3815`, `interactive-mode.ts:1847-1862`). Keyboard-only design for ordinary overlays; for wheel/click support use `fullscreen` and handle SGR reports (`routeSgrMouseInput` from `@oh-my-pi/pi-tui/mouse`, see sibling skill `omp-tui-interactive`).

## Contract the returned component must satisfy

`ExtensionUiComponent = Component & { dispose?(): void }`. `Component` (`tui.ts:224-269`): `render(width): readonly string[]` (rows must not exceed `width` columns; return the same array reference while unchanged), optional `handleInput(data)`, `invalidate()` (theme change / forced redraw: drop caches), `dispose()`, optional `focused` (Focusable), optional `describe()/nativeOverlay/...` (Tern native surface; ignore for ANSI-only extensions).
After any state change call `tui.requestRender()`.
