# omp TUI: online research digest

Researched 2026-10-18. Upstream `main` `package.json` = 18.12.2 and the latest GitHub release is `v18.12.2`, so
online docs and the local install (`@oh-my-pi/pi-tui` + `pi-coding-agent` 18.12.2) are the same version. The
only drift found: upstream `packages/tui/CHANGELOG.md` has one extra Fixed line (SIXEL charts overlapping content, PR #16245).

"Local" below = `<bun global dir>/node_modules/@oh-my-pi/`. The local packages ship **no `docs/`
folder**: only README, CHANGELOG, `src/`, `dist/types`, and `pi-coding-agent/examples/`. All prose docs are online only.

---

## 1. Source index

Base: `https://github.com/can1357/oh-my-pi/blob/main/` (abbrev `GH/`). Raw: `https://raw.githubusercontent.com/can1357/oh-my-pi/main/`.

| ID | URL | Covers | Value |
|---|---|---|---|
| S1 | https://github.com/can1357/oh-my-pi | README: monorepo package list, Tern/TUI blurb. States extensions use "the same TUI primitives as built-ins" but links no extension guide | low |
| S2 | `GH/docs/tui.md` | THE extension-facing TUI contract: `Component`, `Focusable`, `CURSOR_MARKER`, width rules, `custom()` mount semantics (overlay vs editor-replace), `renderCall/renderResult` options, lifecycle/dispose, runtime-mode table, Picker example | **high** |
| S3 | `GH/docs/extensions.md` (83 KB) | Primary extension guide: `ExtensionAPI`, `ExtensionContext` (`ctx.mode`, `hasUI`, `agent`, `annotations`, `setInterval`), events, "UI integration points" (what each mode supports, which methods are no-ops), `registerComposerShape` + `ComposerStyle`, `registerMessageRenderer`, `registerAssistantThinkingRenderer`, pitfalls, reserved shortcuts | **high** |
| S4 | `GH/docs/skills/authoring-extensions.md` | Short authoring guide: min extension, full example, discovery paths, `package.json#omp.extensions`, debugging (`~/.omp/logs`), constraints | high |
| S5 | `GH/docs/skills/examples/hello-extension/` (`index.ts`, README) | Official "hello" template (tiny, no UI) | low |
| S6 | `GH/docs/theme.md` | Theme JSON schema (all required tokens), vars, symbols presets/overrides/spinnerFrames, load order, live `theme` binding, watcher, `previewTheme`, colorblind mode | **high** |
| S7 | `GH/docs/tui-core-renderer.md` | Renderer invariants: history batches vs mutable viewport, resize modes, ANSI width model, SIXEL/Kitty images, Tern Surface Protocol (TSP) native rendering, `sendable` composer | medium (internals; read for gotchas) |
| S8 | `GH/docs/tui-runtime-internals.md` | Boot/root composition, `TranscriptContainer` active/settled/committed lifecycle, tool-card collapse by allocated rows (3 rows full, 2 folded, 1 label, 0 hidden), resize, shutdown | medium |
| S9 | `GH/docs/custom-tools.md` | Custom-tool module contract (`execute(id, params, onUpdate, ctx, signal)`), `renderCall/renderResult`, which callbacks are NOT forwarded (see gotchas) | high for tool rendering |
| S10 | `GH/docs/hooks.md` | Legacy hook UI context (what is no-op headless), status-line text sanitising rules for `setStatus` | medium |
| S11 | `GH/docs/keybindings.md` | `keybindings.yml`, action ids (`app.*`, `tui.editor.*`, `tui.input.*`, `tui.select.*`), Vim mode, defaults like `app.approval.approve`, `app.ask.hide` | medium |
| S12 | `GH/docs/tools/ask.md` | `ask` tool + rich ask dialog (`header`, `preview`, notes, images, "Chat about this"), fallback selector, timeouts | medium |
| S13 | `GH/docs/approval-mode.md` | Tool-approval prompt UI (Approve / Approve for session / Deny, composer draft steering) | low-medium |
| S14 | `GH/docs/extension-loading.md` | Discovery order; `loadLegacyPiModule` rewrites `@mariozechner/*`, `@earendil-works/*` imports to host copies; `?mtime` cache-bust (not on Windows) | medium |
| S15 | `GH/docs/porting-from-pi-mono.md` §15 | Intentional divergences vs upstream pi: `setHeader/setFooter` no-op stubs, `HookSelectorComponent` naming, `StatusLineComponent` replaces `FooterDataProvider` | medium |
| S16 | `GH/docs/agent-hub.md`, `GH/docs/slash-command-internals.md` §12, `GH/docs/vibe-mode.md` | Built-in full-screen surfaces (Agent Hub `Alt+A`, `/annotate` overlay, plan-review overlay): UX reference | low |
| S17 | `GH/docs/sdk.md`, `GH/docs/rpc.md` | Non-TUI hosts (`extension_ui_request` protocol); what UI survives outside the TUI | low for TUI |
| S18 | `GH/packages/tui/README.md` (identical to local `pi-tui/README.md`) | Component API reference with code (Text, Box, Input, Editor, Markdown, Loader, SelectList, SettingsList, Image, Container, autocomplete, key helpers, `Terminal`), "Creating Custom Components", caching pattern | **high** |
| S19 | `GH/packages/tui/CHANGELOG.md` (identical to local except 1 line) | Authoritative history of every TUI API add/break from 15.x to 18.12.2 | **high** |
| S20 | `GH/packages/coding-agent/CHANGELOG.md` | Extension-API history (only reaches back to 18.3.x) | high |
| S21 | `GH/packages/coding-agent/examples/extensions/` (`hello, api-demo, tools, plan-mode, pirate, thinking-note, reload-runtime, chalk-logger, with-deps`) + `README.md`; `examples/hooks/`; `examples/custom-tools/hello` | The only first-party code examples (identical set ships locally under `pi-coding-agent/examples`) | **high** (but see gotcha G1) |
| S22 | `GH/packages/coding-agent/examples/extensions/tools.ts` | Canonical `ctx.ui.custom()` + `SettingsList` + `getSettingsListTheme()` + session-persisted state | **high** |
| S23 | `GH/packages/coding-agent/examples/extensions/plan-mode.ts` (15 KB) | Canonical rich example: `setStatus`, `setWidget("plan-todos", lines)`, `registerFlag`, `registerShortcut(Key.shift("p"))`, `ui.select/input/setEditorText`, event-driven state | **high** |
| S24 | `GH/packages/coding-agent/examples/extensions/thinking-note.ts` | Only `registerAssistantThinkingRenderer` example (8 lines) | medium |
| S25 | https://omp.sh/docs (index) | Site nav. Pages: `/docs/extension-authoring`, `/docs/themes`, `/docs/hooks`, `/docs/custom-tools`, `/docs/sdk`, `/docs/keybindings`, `/docs/approvals`, `/docs/plugins`, `/docs/marketplace`. **No TUI / widget / renderer page exists** | medium |
| S26 | https://omp.sh/docs/extension-authoring | Rendered version of S4 + "Public extension interfaces" table. UI coverage is only a bullet list; defers signatures to installed `.d.ts`. Advice: check `ctx.hasUI` / `ctx.mode === "tui"`, use `ctx.setInterval`, UI changes need a new session | medium |
| S27 | https://omp.sh/docs/themes | Rendered S6: 4 named built-ins (`dark`,`light`,`titanium`,`dark-terminal`), 8 token groups, presets `unicode|nerd|ascii`; project-local `.omp/themes` is NOT scanned | medium |
| S28 | https://github.com/can1357/oh-my-pi/issues (see §5 for numbers) | Community-reported extension-UI gaps; best source of "what is missing and what workaround people use" | **high** |
| S29 | https://pi.dev/docs/latest/tui | Upstream **pi** (Mario Zechner's project, the fork parent) TUI guide: patterns, `Focusable`/IME, theme invalidation, `MouseRegion`/`VStack`/`HStack`. Legacy pi extensions target this API; omp differs (see §5) | medium (conceptual) |
| S30 | https://github.com/getpipher/omp-statusline | Third-party omp plugin (belowEditor status widget, session-accent port); real-world widget consumer; install `omp plugin install @getpipher/omp-statusline` / `omp plugin link <path>` | low-medium |
| S31 | https://github.com/can1357/oh-my-pi/releases (latest `v18.12.2`) | Release notes mirror CHANGELOGs | low |

---

## 2. Component and surface catalogue

Legend for "Local 18.12.2": **OK** = verified present locally (path given, relative to `pi-tui/src` unless stated); **DOC-ONLY** = documented online, not found locally; **NOT-DOC** = exists locally, no upstream prose doc.

### 2a. Extension-facing UI context: `ctx.ui` (`ExtensionUIContext`)
Types: `pi-coding-agent/dist/types/extensibility/extensions/types.d.ts:141-258`. Behaviour per mode: S3 "UI integration points", S10.

| Surface | Purpose | Documented | Local status / notes |
|---|---|---|---|
| `select(title, options, dialogOpts?)` | pick one; options are `string \| {label, description?}` | S3, S21 plan-mode | OK `types.d.ts:~151`. `ExtensionUIDialogOptions` (`signal, timeout, onTimeout, initialIndex, outline, onLeft/onRight, onExternalEditor, helpText, selectionMarker: "radio"\|"checkbox", checkedIndices, markableCount, acceptImages`) is NOT-DOC online; types only |
| `confirm(title, message)` | yes/no | S3, S21 | OK |
| `input(title, placeholder?)` | one-line text dialog | S3, S21 | OK |
| `editor(title, prefill?, dialogOpts?, {promptStyle?})` | multi-line editor dialog | S3 | OK |
| `askDialog?(questions, opts)` | rich multi-question form (header, preview, notes, pasted images, "Chat about this") | S3, S12 | OK; optional; absent in RPC (S3). Types re-exported from `pi-tui/overlays/ask-dialog` |
| `approve?(prompt{full,compact,session?}, opts)` -> `"once"\|"session"\|"deny"` | tool-approval prompt | S20 18.11.3 (breaking: was boolean), S13 | OK `types.d.ts:~160`; optional |
| `notify(msg, "info"\|"warning"\|"error")` | toast/notice | S3, S4 | OK |
| `setStatus(key, text\|undefined)` | keyed footer-bar status text; sorted by key, ANSI stripped, joined, width-truncated | S10, S23 | OK |
| `setWorkingMessage(msg?)` | text of the streaming "working" row. No glyph/animation seam (issue #9462) | S3 | OK; embedded SGR is mangled (issue #9462) |
| `setWidget(key, content, {placement?})` | persistent block `"aboveEditor"` (default) or `"belowEditor"`; `content` = `string[]` (first 10 lines + "... (widget truncated)") or factory `(tui, theme) => Component&{dispose?}`; `undefined` removes | S3, S23 | OK `extension-ui-controller.ts:379-412` (local pi-coding-agent/src/modes/controllers/). No `belowStatusline` placement (issue #11100) |
| `setFooter(factory)` / `setHeader(factory)` | declared "custom footer/header" | S3 and S15 both say **no-op** | **No-op locally**: `extension-ui-controller.ts:194-195` is `() => {}`. Issue #13473. `omp.sh/docs/extension-authoring` still lists "header/footer controls" (misleading) |
| `setTitle(title)` | terminal title | S3 | OK |
| `custom<T>(factory(tui, theme, keybindings, done), {overlay?, overlayOptions?, onHandle?, signal?})` | full component with focus; replaces editor area, or overlay if `overlay:true`; resolves on `done(result)` | S2 (authoritative), S22 | OK. Factory may be async. `signal` abort rejects promise. RPC: returns `undefined as never` |
| `OverlayOptions` | `width, minWidth, maxHeight` (number or `"50%"`), `anchor, offsetX, offsetY, row, col, margin, visible(termW,termH), fullscreen, mouseTracking` | S2 mentions only "positioning and sizing"; S29 (pi) similar; field list is from source | OK `tui.ts:453-503`. Doc says default anchor for custom overlays is `bottom-center`, full width |
| `OverlayHandle` | `hide()`, `setHidden(b)`, `isHidden()` | S2 | OK `tui.ts:508`. pi docs (S29): do not call `hide()` on `custom()` overlays |
| `setEditorText / getEditorText / pasteToEditor` | drive the composer; `supportsEditor` flag | S3 | OK |
| `addAutocompleteProvider(factory(current)=>provider)` | stack on built-in provider | S3, S15 | OK, interactive only |
| `setEditorComponent(factory(tui, editorTheme, kb) => CustomEditor)` / `getEditorComponent()` | replace composer; **must** return a `CustomEditor` subclass, not `Editor` | S3 | OK (`getEditorComponent` since 18.11.1). Import type from `@oh-my-pi/pi-tui/prompt/custom-editor` |
| `onTerminalInput(handler)` | raw stdin tap, may consume/transform | S3 | OK, interactive only |
| `theme`, `getAllThemes()`, `getTheme(name)`, `setTheme(nameOrTheme)` | theme access/switching | S3, S6 | OK; RPC `setTheme` fails |
| `getToolsExpanded / setToolsExpanded` | tool output expansion | S3 | OK |
| `openTerminal?(req)` | open tmux/Zellij/Herdr/CMUX/Orca pane/tab running argv | S3 (long section) | OK; interactive only |
| `ctx.annotations.submit/open` | `/annotate` as API (overlay on text/diff, TUI only) | S3 | OK (18.9.0) |
| `ctx.mode` (`"tui"\|"rpc"\|"json"\|"print"`), `ctx.hasUI` | capability gates; `hasUI` true in RPC/ACP even though `custom()` unsupported | S2, S3, S26 | OK |

### 2b. Registration APIs with a visual effect (`ExtensionAPI`)
| Surface | Purpose | Documented | Local status |
|---|---|---|---|
| `registerTool({renderCall, renderResult, describeCall?, describeResult?})` | custom tool cards. `renderCall(args, options, theme)`, `renderResult(result, options, theme, args?)`; `options = {expanded, isPartial, spinnerFrame?}` (+ `elapsedMs`, `cancelled` from 18.8.8); `options` also answers the `Theme` API so pi-style `(args, theme, ctx)` renderers work | S2, S9 | OK `types.d.ts:699-708`. `describe*` = native Tern view (NativeToolView) |
| `registerMessageRenderer(customType, (message, {expanded}, theme) => Component\|undefined)` | render `sendMessage({customType, display:true})` messages | S3, S21 | OK `chat/extension-types.ts` |
| `registerAssistantThinkingRenderer((ctx{contentIndex,thinkingIndex,text,requestRender}, theme) => Component\|undefined)` | add display-only UI below each thinking block; all registered renderers appended in order | S3, S24 | OK |
| `registerComposerShape({label, description?, style: ComposerStyle})` | extension-owned prompt/composer layout in Settings > Appearance > Composer Shape. `style.id` persisted; built-in ids `band(default), box, claude, pi, borderless, rule, field, rail` cannot be replaced; missing ext falls back to `box` | S3 (detailed spec) | OK `overlays/composer-shape-registry.ts`, `components/composer/types.ts:79-112` (matches doc) |
| `registerShortcut(Key.x(...), {description, handler})` | key binding; reserved chords ignored: `ctrl+c/d/z/k/p/l/o/t/g/q`, `alt+m`, `shift+tab`, `shift+ctrl+p`, `alt+enter`, `escape`, `enter` | S3, S4 | OK |
| `registerCommand`, `registerFlag` | slash commands (built-in name clashes skipped), CLI flags | S3, S4 | OK |
| `registerProvider`, file-write fallbacks | not visual | S3 | n/a |

### 2c. `@oh-my-pi/pi-tui` primitives (package root unless stated)
Core contract (S2, S18): `Component {render(width): readonly string[]; handleInput?; wantsKeyRelease?; invalidate?; releaseRenderCaches?; setIgnoreTight?; dispose?}` (OK `tui.ts:246-348`), `Focusable {focused; setUseTerminalCursor?}` (`tui.ts:375`), `CURSOR_MARKER` (`tui.ts:406`), `TUI` (`requestRender`, `requestComponentRender`, `showOverlay`, `setFocus`, `onDebug`).

| Component | Purpose | Documented | Local |
|---|---|---|---|
| `Container`, `Box(padX,padY,bgFn)`, `Text(text,padX,padY,bgFn)` (+`setStyleFn` 17.1.0), `TruncatedText`, `Spacer` | basics | S18 | OK. NB `Text`/`Box` default padding is 1 |
| `Markdown(text,padX,padY,MarkdownTheme,defaultStyle?,codeIndent?)` | md + syntax highlight; streaming-optimised | S18 | OK |
| `Image(base64,mime,theme,{maxWidthCells,maxHeightCells,filename,budget,requestRender})` | Kitty/iTerm2/SIXEL inline image, text fallback; pass `tui.imageBudget` | S18, S7 | OK |
| `Loader(tui, spinnerColorFn, messageColorFn, message\|()=>string, frames?)`, `CancellableLoader` (`signal`, `onAbort`, `aborted`) | spinner / abortable work | S2, S18 | OK `components/loader.ts:125`. README shows only `string` message; source also takes a function |
| `Input`, `Editor(EditorTheme)` (+ `onSubmit/onChange/setAutocompleteProvider/prediction/...`) | text entry; Editor has paste markers, atoms (17.4.2), ghost-text prediction (18.9.0), Vim | S18, S19 | OK |
| `SelectList(items,maxVisible,SelectListTheme,layoutOpts?)` (`setMaxVisible` 17.0.9, `maxDescriptionRows` 18.0.0, icon support) | list picker | S18 | OK |
| `SettingsList(items,maxVisible,SettingsListTheme,onChange,onCancel,opts?)` | value-cycling/submenu settings panel; risk notes + row markers (17.4.0), `sidebarWidth`, `setItems` | S18, S22 | OK |
| `MenuSelection`, `Form`+`FormField/TextFormField/SelectFormField/SettingsFormField`, `WizardStep` | menus, forms, wizard steps | S18 (one table row + Disclosure/SplitPane snippet) | OK `components/{menu-selection,form,wizard-step}.ts`. **No detailed upstream docs** |
| `Stack`, `Row`, `SplitPane` | layout (S18 snippet uses `SplitPane({left,right,leftSize,rightMinWidth,splitAt,narrowPane,height})`) | S18 | OK `components/layout/*`. pi's `VStack/HStack/MouseRegion` (S29) do **not** exist here |
| `ScrollView` (+`revealRange`, `handleScrollKey`, `fastScrollLines`), `ScrollViewport` | scroll viewports | S18, S19 15.9.67/15.10.1 | OK; `ScrollViewport` NOT-DOC |
| `TreeView`, `Disclosure`, `Section`, `Table`, `KeyValueList`, `MetricRow`, `ProgressBar`, `TabBar` | data display | S18 lists all but `TabBar` | OK. `TabBar` NOT-DOC |
| `TranscriptBrowser` | transcript list/browser | S18 | OK `chat/transcript-browser.ts` |
| `/chrome`: `OverlayPanel`, `PanelRows`, `PanelDivider`, `FramedMessageComponent`, `MessageNoticeComponent`, `MessageDividerComponent`, `DynamicBorder`, `streaming-panel`, `countdown-timer`, `keybinding-hints`, `visual-truncate`, `transcript-container` | panel/frame/message chrome | S18 (names only) | OK `chrome/index.ts`. Mostly NOT-DOC |
| `/render`: `ToolCard`, `framedToolCard`, `plainToolCard` (`ToolCardOptions.onReleaseRenderCaches`), `OutputPane` (`append`, `finish`), `tree-list`, `output-block`, `file-list`, `code-cell`, `status-line` | tool-card building blocks | S18 table; S2 for `onReleaseRenderCaches` | OK `render/index.ts`. Mostly NOT-DOC |
| `/tools/*` per-tool renderers (`tools/bash.ts`, `grep.ts`, `read.ts`, ...), `tools/renderer` (`NativeToolView`), `tools/default-renderer` | built-in tool cards. Extensions can import their `*ToolDetails` types (types.d.ts imports them) | none | OK; issue #12680: `askToolRenderer` no longer reachable via `pi.pi` since 18.2.5 |
| `/status-line`: `StatusLineComponent`, `segments`, `presets`, `separators`, `StatusLineSegmentOptions` (`pi.showProfile`) | built-in status bar; segment colors are theme tokens `statusLine*` | S6 (tokens only) | OK; **no extension API to add/replace segments** (issues #8699, #9021, #13582) |
| Overlays (`/overlays/*`): `ask-dialog`, `approval-dialog` (`ApprovalDialogComponent`: `draft`, `fullPrompt`, `APPROVE_ARM_MS`), `hook-selector` (`inline` option), `hook-input`, `hook-editor` (`acceptImages`), `report-panel`, `jobs-panel`, `agent-hub`, `annotation-overlay`, `plan-review-overlay`, `model-hub`, `bordered-loader`, `usage-dashboard`, `hub-frame`, ... | built-in dialogs/hubs; the `custom()` UI reuses `hook-*` | S12, S13, S16 (UX only) | OK, ~60 files; **no API docs**; read source |
| `/theme` (`theme`, `getSelectListTheme`, `getMarkdownTheme`, `getEditorTheme`, `getSettingsListTheme`, `Theme.fg/bg/bold/symbol`) | theme runtime; `pi-coding-agent` root re-exports `@oh-my-pi/pi-tui/theme` | S6 | OK `theme/tui-adapters.ts:384` etc. |
| `/native/*` + `Component.describe(cx)` / `describeScreen` / `handleNativeEvent` | Tern Surface Protocol (native semantic UI for Tern terminal) | S7, S2 (one paragraph) | OK; export `export * from "./native/describe"` etc. No component *needs* it: omp falls back to `rows` from `render()` |
| Key helpers: `matchesKey(data, id)`, `Key.shift("p")`, `isEnter/isEscape/isArrowUp/...`, `isKeyRelease/isKeyRepeat`, `KeybindingsManager.matches(data,"app.interrupt")` | input matching | S2, S18 | OK (`keys.ts:203,549`). S2: the `keybindings` given to `custom()` is an in-memory instance **with default bindings, not the user's `keybindings.yml`** (UNVERIFIED locally) |
| Width utils: `visibleWidth`, `truncateToWidth(s,w,Ellipsis)`, `wrapTextWithAnsi`, `sliceByColumn`, `replaceTabs`, `stripTerminalSequences` (18.2.9) | ANSI-safe layout | S2, S7, S18 | OK `utils.ts` |
| `ComposerPreferences.completeScrollback` (new 18.12.2) | scrollback policy | S19 | OK `prompt/composer-cache.ts` |
| Charts: table-chart SVG figures in assistant markdown (18.7.0/18.9.0), `chat/svg-figure`, mermaid | auto charts for numeric tables | S19 | OK; not extension-callable directly |

### 2d. Themes, symbols
S6: 66 required color tokens in 7 required groups (Core 11, bg 7, message/tool 5, md 10, diff+syntax 12, thinking/mode 8, status-line 13) plus optional `thinkingMax`, `assistantMessageText`, `vars`, `export`, `symbols{preset, overrides, spinnerFrames}`, optional `terminal` section (18.4.7). Custom themes: `~/.omp/agent/themes/<name>.json` only (S27: project `.omp/themes` not scanned). Local has 101 built-in files under `pi-tui/src/theme/defaults/` (`dark-*`, `light`, `titanium`, ...). Runtime tip (S6): the `theme` export is a **live binding**; read it inside render callbacks, do not cache themed strings across theme switches. Symbol preset auto-upgrade to Nerd via Glyph Protocol handshake only if preset provenance is `default`; a live Tern surface forces Nerd locally.

### 2e. Mode support matrix (S3, S10, S2)
| Mode | `custom()` | widgets/status | dialogs | notes |
|---|---|---|---|---|
| Interactive TUI (`ctx.mode==="tui"`) | yes | yes | yes (+`askDialog`, `approve`) | everything above |
| RPC / `rpc-ui` | no (`undefined as never`) | `setStatus`, `setWidget` string[] only | select/confirm/input/editor round-trip | `hasUI` may be true; `setTheme` fails; `getEditorText` = `""` |
| ACP | no | inert (`notify` -> debug log) | form elicitations | `ctx.mode === "rpc"`, `hasUI` true |
| print / json / subagents | no-op | no-op | defaults (`confirm`=false, `select`=undefined) | `hasUI === false` |

---

## 3. Extension-authoring guidance upstream recommends

1. **Shape**: `export default function (pi: ExtensionAPI) {...}` (sync or async). Register in the factory; runtime actions (`sendMessage`, `ctx.ui.*`) only from events/commands/tools; calling actions at load throws `ExtensionRuntimeNotInitializedError` (S3, S4).
2. **Place the file**: `~/.omp/agent/extensions/*.ts` or `<project>/.omp/extensions/`, or `omp -e ./ext.ts`; packaged: `package.json` `"omp": {"extensions": ["./src/main.ts"]}` (legacy `pi` key accepted) (S4, S14). Edits need a new session or `ctx.reload()` (terminal for that command handler) (S3, S26).
3. **Pick the lightest UI surface** (S2, S29 "choose an integration point"): dialogs (`select/confirm/input/editor/askDialog`) -> persistent text (`setStatus`, `setWidget` string[]) -> component widget (`setWidget` factory) -> `custom()` in editor slot -> `custom(..., {overlay:true})` -> `setEditorComponent` / `registerComposerShape` last. Keep rendering inside the host `TUI`; do not create a second renderer (S29).
4. **Guard modes**: `if (!ctx.hasUI) return;` and for terminal-only components check `ctx.mode === "tui"` (S2, S26). `hasUI` does not imply `custom()` works.
5. **Component contract** (S2, S18):
   - every `render(width)` line must fit `width`; use `visibleWidth`/`truncateToWidth`/`wrapTextWithAnsi`; sanitise external text with `replaceTabs`;
   - return the **same array reference** when unchanged, a new array when changed (enables memoisation); a component mutating a returned array in place must implement `RenderStablePrefix`;
   - implement `invalidate()`, call `tui.requestRender()` (the injected `tui`) after state changes;
   - implement idempotent `dispose()` for timers/watchers/sockets; call `done()` exactly once;
   - `releaseRenderCaches()` must only drop derived caches, no eager rebuild;
   - focused text-cursor components implement `Focusable` and emit `CURSOR_MARKER` at the caret; wrappers must forward `focused` to child `Input`/`Editor` (IME placement, S2/S29);
   - opt into key-release with `wantsKeyRelease = true`.
6. **Match keys via actions** where possible: `keybindings.matches(data, "app.interrupt")` rather than hard-coding Esc; use `matchesKey(data, "...")`/`Key.*` for raw combos (S2). Always give a keyboard path; mouse only works when `tui.mouse` is enabled (S29, PR #15370).
7. **Use theme tokens, not hex**: use the `theme` arg (`theme.fg("accent", ...)`, `theme.bold`, `theme.symbol`) and the adapters `getSelectListTheme()/getSettingsListTheme()/getEditorTheme()/getMarkdownTheme()` (S2 Picker, S22). Read the live `theme` in render; do not bake colors at construction (S6, S29).
8. **Long-running UI**: pair `CancellableLoader` with its `signal` and call `done` from `onAbort` (S2). Use `ctx.setInterval/ctx.setTimeout` (contained errors, auto-cleared on shutdown) rather than raw timers - a throw in a raw timer crashes the session (S4, S26).
9. **Persist state** with `pi.appendEntry("com.example.ext.state", data)` (namespaced customType) and rebuild from `ctx.sessionManager.getBranch()` on `session_start`, `session_branch`, `session_tree`; or keep structured `details` in tool results (S3, S21 README, S22). Keep session state in the factory closure, not module globals (shared across subagent bindings) (S3).
10. **Tool UI**: give `renderCall`/`renderResult` with `{expanded,isPartial,spinnerFrame}`; keep structured `details` for the renderer; renderer errors are caught and logged, falling back to default text (S9). Tool cards are auto-collapsed by allocated rows (S8) so make the one-line summary meaningful.
11. **Messages**: `pi.sendMessage({customType, content, display:true, attribution}, {triggerTurn:false})` + `registerMessageRenderer(customType, ...)` (S3, S4).
12. **Debug**: logs in `~/.omp/logs/omp.<date>.<pid>.log` (nothing on console, it would corrupt the TUI); `pi.logger.debug`; disable a module with `disabledExtensions: [extension-module:<stem>]` in `config.yml` (S4). Typecheck against installed `.d.ts` (S26 says signatures live there).
13. **Canonical examples to copy**: `tools.ts` for `custom()`+`SettingsList` (S22); `plan-mode.ts` for status+widget+shortcut+flag+dialogs (S23); `thinking-note.ts` for thinking renderer (S24); `hello.ts`/hello-extension for minimal tool (**but see G1**); `reload-runtime.ts` for `ctx.reload()` from a command (and queueing `/cmd` via `pi.sendUserMessage(..., {deliverAs:"followUp"})` from a tool). `examples/hooks/status-line.ts` shows `setStatus`. There is **no first-party overlay, `setEditorComponent`, or `registerComposerShape` example** (composer-shape reference = S3 prose + `components/composer/*.ts`).

---

## 4. Version and breaking-change notes (17.x -> 18.12.2)

Note: the repo's versioning jumped `16.0.11 (2026-06) -> 17.0.x -> 18.0.0 (2026-08-22)`; the coding-agent changelog only retains entries from 18.3.x, the tui changelog from 15.x.

| Version | Change | Impact for builders | Source |
|---|---|---|---|
| 17.0.2 | fullscreen overlay mouse-tracking opt-out | `OverlayOptions.mouseTracking` | S19 |
| 17.0.9 | `SelectList.setMaxVisible()` | refit list height | S19 |
| 17.1.0 | `Text.setStyleFn()` | re-resolve colors after `invalidate()` | S19 |
| 17.4.0 | `ComposerStyle` objects + `getComposerStyle`; settings-list risk notes/row markers | basis of `registerComposerShape` | S19 |
| 17.4.2 | Editor atoms (`insertAtom/registerAtom/getExpandedText`) | | S19 |
| 18.0.0 | **Breaking**: `Editor.decorateText` gets line+col context; `EditorTextAssistProvider.tryAutocorrect` gets editor state. Added `Editor.setTheme()`, `Editor.viewportRowsProvider`, `SelectList maxDescriptionRows`, icons in lists | custom editors/autocomplete | S19 |
| 18.0.1 / 18.0.5 | NativeScrollback API replaced by `TerminalFramePlan` history batches; `TerminalFrameProvider.resetHistory` renamed `beginHistoryReplay` | only for renderer hosts | S19 |
| 18.0.10 | "band" composer style (now default) | | S19 |
| **18.2.5** | **Whole coding-agent UI moved into `@oh-my-pi/pi-tui`** (chrome, tool renderers, overlays, status line, setup) and reusable Form/Menu/SplitPane/Disclosure/TreeView/ToolCard/data widgets added; `TUIOptions.onPaint` | this is why deep imports like `@oh-my-pi/pi-tui/overlays/*`, `/chat/*`, `/prompt/*` exist and why `askToolRenderer` vanished from `pi.pi` (#12680) | S19, issue #12680 |
| 18.2.9 | `stripTerminalSequences` exported "for extensions"; composer-shape previews full width | | S19 |
| 18.3.1 | **Breaking**: `CustomEditor` space-hold callbacks and `sttHoldEnabled` -> `spaceHold.handler`; `Editor.cursorOverrideWidth` removed | custom editors | S19 |
| 18.3.2 | `ctx.agent` (main/sub identity) added | gate UI to main agent | S20 |
| 18.4.0 | Fixed pi-style `renderCall(args, theme, context)` renderers failing | pi extensions OK | S20 |
| **18.4.3** | **Tern Surface Protocol**: all UI gets a native semantic `describe()` path in Tern terminals; rows fallback otherwise | extension components keep working via `render()` fallback; add `describe(cx)` only for native polish | S19, S7 |
| 18.4.6 | `Component.describeScreen` + programmatic native scrolling | | S19 |
| 18.4.7 | theme JSON optional `terminal` section | | S19 |
| 18.5.0 | **Breaking**: `WelcomeComponent(version)` ctor; welcome APIs removed; `ReportPanel` added; `Composer.rowsBelow()/pinInputToBottom()` | | S19 |
| 18.6.3 | **Breaking**: `WorkingRowSpec.rate` removed; `ImageOptions.requestRender`; SIXEL encode off-thread | | S19 |
| 18.8.6 / 18.11.0 | compiled-binary extensions can import `@oh-my-pi/pi-tui/native/*` and other subpaths **sharing the host's copy** (was a duplicate module graph -> separate theme/terminal state) | deep imports safe on 18.12.2 | S20 |
| 18.8.7 | `releaseRenderCaches()` hooks + `ToolCardOptions.onReleaseRenderCaches` | memory | S19 |
| 18.8.8 | `HookSelectorComponent` `inline` option; `RenderResultOptions.elapsedMs/cancelled`; `TUI.releaseHeldInput()/replaceHeldFocus()` | | S19 |
| 18.8.9 | **Breaking**: `isInsideTmux/isInsideZellij/isInsideHerdr` removed -> `hasTerminalMultiplexerSession(provider, env)`; `ctx.ui.openTerminal` for tmux/Zellij/Herdr/CMUX/Orca | | S19, S20 |
| 18.9.0 | `ctx.annotations`; Editor `prediction` (ghost text); `assistantMessageText` theme token; more chart kinds | | S20, S19 |
| 18.10.0 | **Breaking**: `RuntimeChildrenOptions.transient`, `Component.retireDisplacedTranscript` removed; `app.ask.hide` (Alt+H) | | S19 |
| 18.10.4 | `ApprovalDialogComponent` + `app.approval.approve` (Ctrl+Enter/Ctrl+Q); plan-review events | | S19, S20 |
| 18.11.1 | `ctx.ui.getEditorComponent()` | wrap another extension's editor | S20 |
| **18.11.3** | **Breaking**: extension `ui.approve()` returns `"once"\|"session"\|"deny"` (was boolean) and takes optional `session` label | if you implement/host `approve` | S20 |
| 18.12.0 | **Breaking**: `FindStats.errors` -> `failed`/`unanswered`; `FindToolDetails.coverage` required; `StatusLineSegmentOptions.pi.showProfile` | only for code touching find renderer | S19 |
| 18.12.1 | **Breaking**: `numberedCode`, `readContentCode`, `nativeDiff` take file `path` instead of language; `describeGroupedOutput` drops `lang` | tool-renderer code using these helpers | S19 |
| 18.12.2 | `ComposerPreferences.completeScrollback` (default false); SIXEL/iTerm2 image fixes | | S19 |

**Local 18.12.2 may lack / differ vs docs or other sources**: see §5. No evidence of anything in the online docs that is *newer* than the install (upstream = same version).

---

## 5. Gaps and disagreements

### 5a. Documented/proposed online, ABSENT locally (greps over `types.d.ts`, `pi-tui/src`, `pi-coding-agent/src` returned 0 hits)
| Thing | Source | Status |
|---|---|---|
| `ctx.ui.setFooter` / `setHeader` **effect** (declared but no-op) | issue #13473, S3, S15; `extension-ui-controller.ts:194-195` | permanent stub; also factory type lacks pi's `footerData` 3rd arg |
| `setWidget` placement `belowStatusline` | issue #11100 (S30 plugin hit this limit) | open |
| `registerStatusLine`/`StatusLineRenderer`, extension status-line segments | PR #13582, issues #8699 #9021 #1966 | open; only `setStatus` text + widgets |
| `Component.handleMouse()` (route clicks to inline components/widgets) | PR #15370 | open; no extension mouse path today |
| `pi.registerEntryRenderer` (render persisted custom entries) | PR #15228 | open; only `registerMessageRenderer` |
| `ctx.ui.setWorkingIndicator` (spinner glyph) | issue #9462 | open |
| `ctx.ui.getSessionAccent` / session accent helper | issue #11405, #11725 | open; widget factory does receive `Theme` with `sessionAccentInputs` |
| `ctx.ui.focusAgent(agentId)` | issue #3977 | open |
| Side panes / right-sidebar widgets / split canvas | issues #8126 #9150 #4603 #14775, #15292 (Claude "mods" UI) | open |
| Inline composer buttons extension point | issue #16194 | open |
| Selectable/overriding renderers for built-in tools, assistant text renderers, `async-result` card override | issues #11615 #16238 #11536 #14131 | open |
| Legacy-pi exports: `compositeTuiLine, allocateImageId, isViewportTUI, getCapabilities, HStack` | PR #14296 | open; pi extensions importing these fail at link time |
| pi's `VStack`, `HStack`, `MouseRegion`, `renderFakeCursor` (documented at https://pi.dev/docs/latest/tui) | S29 | not in omp's `pi-tui`; use `Stack`/`Row`/`SplitPane` |
| `welcome-section` plugin API | issue #10260 | open |

### 5b. Present locally, no upstream prose documentation (read the source)
- `ctx.ui.custom` is documented (S2) but **no first-party example uses `overlay:true` or `overlayOptions`**; no doc lists `OverlayOptions` fields (field list in §2a comes from `tui.ts:453-503`).
- `MenuSelection`, `Form*`, `WizardStep`, `TabBar`, `ScrollViewport`, `Table`, `KeyValueList`, `Section`, `MetricRow`, `ProgressBar`, `TreeView`, `TranscriptBrowser`: only named in one README table row.
- `/chrome`, `/render`, `/overlays/*` (≈60 dialogs/hubs), `/status-line`, `/tools/*`, `/setup`, `/apps`, `/charts`, `/native`: no API docs.
- `ExtensionUIDialogOptions` extras (`selectionMarker`, `checkedIndices`, `outline`, `onLeft/onRight`, `helpText`, `markableCount`, `acceptImages`), `ExtensionAskDialogQuestion` shape: types only.
- `HookSelectorComponent`'s `inline`, `ApprovalDialogComponent` options: changelog-only.
- Theme token list is documented (S6); the 101 shipped theme files and `terminal` theme section are changelog-only.

### 5c. Disagreements and traps found by cross-checking
- **G1: shipped examples use the wrong `execute` argument order.** For `pi.registerTool`, `types.d.ts:692` and S3 say `execute(toolCallId, params, signal, onUpdate, ctx)`. `examples/extensions/hello.ts:19` (local and upstream), `api-demo.ts`, and the examples README use the **custom-tool** order `(id, params, onUpdate, ctx, signal)` (that order is right only for `CustomTool`, `custom-tools/types.d.ts:209`). Copying them gives you `signal` in the `onUpdate` slot. Always use the `types.d.ts` order for extension tools.
- **G2: `setFooter`/`setHeader` look supported** (type, `omp.sh/docs/extension-authoring` text, hooks docs) but are `() => {}`.
- **G3: examples README lists extensions that are not in the folder** (`permission-gate, protected-paths, todo, question, subagent/, handoff, qna, status-line, snake, git-checkpoint, auto-commit-on-exit, custom-compaction, file-trigger`). The folder holds only `hello, api-demo, tools, plan-mode, pirate, thinking-note, reload-runtime, chalk-logger, with-deps`; some of those names live under `examples/hooks/` (as `HookAPI` files, e.g. `status-line.ts`, `qna.ts`) not `extensions/`.
- **G4: widget factory vs custom factory signatures differ**: widget/footer/header = `(tui, theme) => Component` (`chat/extension-types.ts:8`, called once at `setWidget` time with the global `theme`, `extension-ui-controller.ts:#createHookWidget`); `custom()` = `(tui, theme, keybindings, done)`. Re-calling `setWidget` with the same key disposes the old component and rebuilds. `string[]` widgets are wrapped in `Text(line,1,0)` (ANSI colors allowed), max 10 lines.
- **G5: `setWidget` default placement is `aboveEditor`** (code); docs only show the union.
- **G6: custom tools lose pieces**: via the normal SDK/discovery path `renderResult` gets 3 args (no `args`), and `describeCall/describeResult/formatApprovalDetails` are NOT propagated; the extension `registerTool` path forwards all (S9; `custom-tools/types.d.ts:213-218` vs `extensions/types.d.ts:699-708`). Prefer `pi.registerTool` over `CustomTool` for rich rendering.
- **G7: hooks vs extensions**: `HookUIContext.custom(factory)` has no options argument (S2); overlays are extension-only.
- **G8: README says `Loader` message is a string**; source also accepts `() => string` and `spinnerFrames?`.
- **G9: `ctx.ui.custom` in `rpc` returns `undefined as never`** and `hasUI` can still be true (S2): the guard must be `ctx.mode === "tui"`.
- **G10: Windows hot reload**: S14 says the `?mtime` cache-buster does not work on Windows (`file://` specifiers), so same-process re-import after editing does not pick up changes; restart omp or rely on `ctx.reload()` caveats (UNVERIFIED how reload behaves on Windows).
- **G11: custom `keybindings` argument** is an in-memory default-bindings instance, not the user's remaps (S2; UNVERIFIED locally). Do not assume user remaps apply inside your component.
- **G12: reserved shortcuts** list in S3/S4 includes `ctrl+l` (Alt+L is `app.display.reset` and Ctrl+L `app.live.toggle` per S11): pick `alt+<letter>` combos and check collision with `/hotkeys`.
- **G13: shipped docs say "Component.render must not exceed width"** but the renderer only truncates as a last-resort guard (S2), so overwide lines silently clip; test at 40/80/120 cols.
- **G14: theme file location**: only `~/.omp/agent/themes` (S27); project-local `.omp/themes` is not scanned, so a project-shipped theme needs an installer.
- **G15: overlay lifecycle**: S29 (pi) says treat a custom component as single-interaction and build a new instance per `custom()` call; S2 confirms `dispose()` runs on `done`. Never reuse an instance after `done`.
- **G16: `overlayOptions` REPLACES the default, it is not merged.** `pi-coding-agent/src/modes/controllers/extension-ui-controller.ts:1339-1345` uses `overlayOptions ?? {anchor:"bottom-center", width:"100%", maxHeight:"100%", margin:0}`; pass a partial object (e.g. only `width`) and you also lose the bottom-center anchor (the raw `OverlayOptions` default anchor is `center`, `pi-tui/src/tui.ts:463`). Spell out `anchor`, `width`, `maxHeight`, `margin`.

---

## 6. Ten most useful links for a builder

1. Extension UI/TUI contract (Component, custom(), overlay, renderers, lifecycle): https://github.com/can1357/oh-my-pi/blob/main/docs/tui.md
2. Extension runtime guide incl. "UI integration points", composer shape, thinking/message renderers, pitfalls: https://github.com/can1357/oh-my-pi/blob/main/docs/extensions.md
3. Component API reference with code (Text/Box/Input/Editor/Markdown/Loader/SelectList/SettingsList/Image/autocomplete/key helpers): https://github.com/can1357/oh-my-pi/blob/main/packages/tui/README.md
4. Canonical `custom()` + `SettingsList` example: https://github.com/can1357/oh-my-pi/blob/main/packages/coding-agent/examples/extensions/tools.ts
5. Canonical status/widget/shortcut/flag/dialog example: https://github.com/can1357/oh-my-pi/blob/main/packages/coding-agent/examples/extensions/plan-mode.ts
6. Theme schema, tokens, symbols, live-binding rules: https://github.com/can1357/oh-my-pi/blob/main/docs/theme.md
7. TUI CHANGELOG (the real API history, with PR links): https://github.com/can1357/oh-my-pi/blob/main/packages/tui/CHANGELOG.md
8. Custom-tool rendering contract and which callbacks get dropped: https://github.com/can1357/oh-my-pi/blob/main/docs/custom-tools.md
9. Renderer + Tern native rendering invariants (history/viewport/resize, TSP `describe`): https://github.com/can1357/oh-my-pi/blob/main/docs/tui-core-renderer.md and https://github.com/can1357/oh-my-pi/blob/main/docs/tui-runtime-internals.md
10. Open extension-UI gap tracker (check before building anything fancy): https://github.com/can1357/oh-my-pi/issues/13473 (setFooter no-op), https://github.com/can1357/oh-my-pi/issues/11100 (belowStatusline), https://github.com/can1357/oh-my-pi/pull/13582 (status-line renderer), https://github.com/can1357/oh-my-pi/pull/15370 (mouse to components)

Runner-ups: https://omp.sh/docs/extension-authoring, https://omp.sh/docs/themes, https://pi.dev/docs/latest/tui (parent-project concepts: IME/`Focusable`, theme invalidation), https://github.com/can1357/oh-my-pi/blob/main/docs/skills/authoring-extensions.md, https://github.com/getpipher/omp-statusline (real third-party widget plugin).
