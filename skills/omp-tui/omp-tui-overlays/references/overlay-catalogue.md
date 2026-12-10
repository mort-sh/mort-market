# Catalogue of omp overlay components - reusable vs app-internal

Verified: every module below imports under bun 1.4.1 as `@oh-my-pi/pi-tui/<path>` (package `exports` `"./*": "./src/*.ts"`, `pi-tui/package.json`). In the packaged `omp` binary the host remaps `@oh-my-pi/*` deep paths to its own bundled module instances, so the theme/keybinding singletons are shared (`pi-coding-agent/src/extensibility/plugins/legacy-pi-compat.ts:800-1100`, `scripts/legacy-pi-virtual-module.ts:32`). Do NOT add your own copy of `@oh-my-pi/pi-tui` as a dependency of an extension (duplicate singleton: `theme` stays undefined, see the warning in `chrome/dynamic-border.ts`) - list it as a peer / type-only.

Stability tiers:
- **A - reuse freely**: documented public surface or re-exported from the `@oh-my-pi/pi-coding-agent` root (`src/index.ts:79-81`, `src/modes/components/index.ts`), data-only constructor.
- **B - importable, domain data needed**: constructor takes host objects (sessions, auth storage, registries). Reuse only when you can build those objects.
- **C - app-internal**: wired to host controllers; treat as reference reading, do not import.

Paths are relative to `@oh-my-pi/pi-tui/` (source at `pi-tui/src/`). Line numbers are class declarations.

## Tier A

| Component | Import | Constructor | Use when / notes |
|---|---|---|---|
| frame helpers `topBorder`, `divider`, `bottomBorder`, `row`, `topBorderSplit`, `dividerSplit`, `splitRow`, `splitBodyWidth` | `chrome/overlay-box` (`:22-107`) | `(width, title?, color?)` string helpers | Build any bordered overlay rows by hand. Rounded `╭╮╰╯` corners, sharp tees, `border`/`accent` theme colours. `row()` insets 1 col each side and pads to width; inner content width = `width - 4`. |
| `OverlayPanel` | `chrome/overlay-box:218` | `new OverlayPanel(title = "", role = "omp.overlay")` | Container that frames its children (`addChild`); the base of every inline selector. `title` is settable; `PanelDivider` child draws `├──┤`; `PanelRows` child = fixed-height row region. |
| `PanelRows`, `PanelDivider` | `chrome/overlay-box:123,178` | `new PanelRows()` / `setLines`, `setHeight` | Region of pre-styled rows with exact height. |
| `keyHint`, `rawKeyHint`, `editorKey(s)`, `appKeyHint`, `interruptKey`, `boundKeys` | `chrome/keybinding-hints` | `rawKeyHint(["up","down"], "move")` -> dim key + muted label | Footer hints. Glyphs honour the theme symbol preset (`⏎ ⎋ ↑/↓` or words). |
| `formatKeyHint`, `formatKeyHints` | `key-hint-format` (also re-exported by `app-keybindings`) | `(KeyName \| KeyName[])` | Raw key to display string: `escape`->`⎋`, `ctrl+q`->`Ctrl+Q`. |
| `matchesSelectUp/Down/PageUp/PageDown/Cancel`, `matchesAppInterrupt`, `matchesAppFollowUp`, ... | `keybinding-matchers` | `(data) => boolean` | Remap-aware key tests (read the host's global keybindings). Prefer over the `keybindings` arg of `custom()`. |
| `renderScrollableList`, `centeredWindow`, `clampSelection`, `handleTabSwitchKey`, `contentRowWidth` | `chrome/selector-helpers` | see file | Windowed lists with a scrollbar column; tab-key helper. |
| `getTabBarTheme` | `chrome/shared` | `() => TabBarTheme` | Theme for `TabBar` (root export). |
| `CountdownTimer` | `chrome/countdown-timer` | `(ms, tui, onTick(sec), onExpire)` | Dialog timeouts; `.reset()`, `.dispose()`. |
| `DynamicBorder` | `chrome/dynamic-border` | `(colorFn?)` | One-row `───` rule, width-aware; safe before theme init. |
| `BorderedLoader` | `overlays/bordered-loader` (root: `@oh-my-pi/pi-coding-agent`) | `(tui, theme, message)`; `.signal`, `.onAbort` | "Working…" spinner with Esc to cancel for `custom()` (inline mode). Official examples `examples/hooks/handoff.ts`, `qna.ts`. Dispose stops its timer. |
| `ReportPanel` | `overlays/report-panel:62` | `{title, body: Component, closeKey, onClose, maxRows?}` | Read-only scrollable report (arrows/page/Home/End/wheel, Esc closes). `size:"lg"` native sheet. Wrap your body in it for "show me this long output". Footer `esc to close` (muted). Call `holdFocus()` when mounted as a focused overlay so the hint names the right key. |
| `HookSelectorComponent` | `overlays/hook-selector:192` (root alias `ExtensionSelectorComponent`) | `(title, options, onSelect, onCancel, opts?)` | What `ui.select` mounts. Only construct yourself to embed a select in a bigger flow; otherwise call `ui.select`. |
| `HookInputComponent` | `overlays/hook-input` (alias `ExtensionInputComponent`) | `(title, placeholder, onSubmit, onCancel, {tui?, timeout?, onTimeout?})` | What `ui.input` mounts. |
| `HookEditorComponent` | `overlays/hook-editor` (alias `ExtensionEditorComponent`) | `(tui, title, prefill, onSubmit(value, images?), onCancel, {promptStyle?, externalEditor?, maxHeight?, question?})` | What `ui.editor` mounts; `boundPromptTitle()` helper. |
| `ThemeSelectorComponent` | `overlays/theme-selector:29` | `(currentTheme, themes[], onSelect, onCancel, onPreview)` | Live-preview theme list; pair with `ui.getAllThemes()`/`ui.setTheme(name)`. Select-list inside `OverlayPanel("Theme")`. |
| `ThinkingSelectorComponent`, `QueueModeSelectorComponent`, `ShowImagesSelectorComponent` | `overlays/thinking-selector`, `queue-mode-selector`, `show-images-selector` | `(current, onSelect, onCancel)` | Templates for a tiny single-choice `OverlayPanel` + `SelectList` (title, items with descriptions, current preselected). Read these as the minimal pattern. |
| `PlanSaveOverlay` | `overlays/plan-save-overlay:16` | `(suggestedPath, done({path}\|undefined))` | Tiny "enter a path" prompt in a 4-row frame (`Path:` input, hint `⏎ save and quit · ⎋ cancel`). Implements `Focusable`. |
| `MoveOverlay` | `overlays/move-overlay:46` | `(cwd, done({directory}\|undefined), source: {search(prefix, cwd, max) => {value,label}[]})` | Path input with live directory suggestions (↑/↓, Tab accepts, Enter confirms). Designed for `custom({overlay:true})`. Supply your own `source`. |
| `PlanReviewOverlay` | `overlays/plan-review-overlay:263` | `(markdown, {promptTitle?, options[], disabledIndices?, helpText?, initialIndex?, slider?}, {onPick(label), onCancel, onCopyPlan?, ...})` | **Fullscreen** markdown document viewer with ToC sidebar (>= ~100 cols), annotations, delete/undo, and an option list. Good "review this document and choose" overlay; renders `terminal.rows` rows -> mount with the fullscreen options. Heavy; use only for plan-like review. |
| `HubFrame` | `overlays/hub-frame:139` | `(title, {min,max}, renderSidebar(w,rows), renderBody(w,h), {bodyMinWidth?, preserveSidebar?})`; `.render(width, height, entries, footerString)` | Fullscreen sidebar+body frame with scrolling sidebar, chips strip, mouse hit-testing helpers (`locate`, `selectChipAt`). See `examples/hub-fullscreen.ts`. |
| `ErrorBannerComponent` | `overlays/error-banner:26` | `(message, onDismiss?)` | Error-coloured block `─── ✘ msg ───`; for chat/containers, not for `custom()`. |

## Tier B (importable, but need host objects)

| Component | Constructor shape | Why not generic |
|---|---|---|
| `AskDialogComponent` (`overlays/ask-dialog:559`) | `(questions, {onSubmit, onCancel, onPrompt, onImagePrompt?}, {timeout?, tui?, inputGuard?})` | Callback interface not exported; hosts mount it and wire nested editors. **Use `ui.askDialog`.** Its types are exported. |
| `ApprovalDialogComponent` (`overlays/approval-dialog:92`) | `(prompt, {onApprove, onDeny}, {tui?, fullPrompt?, timeout?, draft?, session?})` | Wired to composer steering. **Use `ui.approve`.** |
| `SessionSelectorComponent` (`overlays/session-selector:1378`), `TreeSelectorComponent` (`overlays/tree-selector:1458`) | session entries / `SessionTreeEntry` trees | Session-domain data; ok if you have `ctx.sessionManager` data, otherwise copy the pattern. |
| `ModelPickerComponent`, `ModelHubComponent`, model-browser helpers | registries + settings sources | Model domain; use `ctx.models` + `ui.select` for simple model choice. |
| `OAuthSelectorComponent`, `LoginDialogComponent`, `LogoutAccountSelector`, `SessionAccountSelector`, `ResetUsageSelector`, `PluginSelector`, `PluginList/Detail` | auth/plugin sources | Domain-specific list+detail panels; good style references (all `OverlayPanel` subclasses). |
| `UsageDashboardComponent` (`overlays/usage-dashboard:671`) | `{reports, renderDetail, loadActivity, refresh?, requestRender, onClose}` | Provider-usage cards + heatmap. Reference for card/heatmap layout only. |
| `AnnotationOverlay` (`overlays/annotation-overlay:214`) | `(tui, theme, keybindings, files\|source, mode?, callbacks)` | Prefer the API `ctx.annotations.open({source})` (types.d.ts ExtensionAnnotationsAPI) which mounts it for you in TUI mode. |
| `HistorySearchComponent`, `CopySelectorComponent`, `JobsSheet`, `SessionInfoOverlay` | host sources (history storage, transcript entries, job snapshots) | Reference only. |

## Tier C (app-internal; read for visual conventions only)

`AgentHubOverlayComponent` / `AgentsHubComponent` (2.5k/1.9k lines), `PauseScreenComponent` + `renderPauseScreen(width,height,elapsedMs)` (pure render helper, `overlays/pause-screen:82`), `BtwPanel/BtwHistoryPanel`, `CleansePanel`, `OmfgPanel`, `AdvisorConfigOverlay`, `MCPAddWizard` (`overlays/mcp-add-wizard:313`, 1.9k-line multi-step form on `OverlayPanel`), `SettingsSelectorComponent` (tabbed settings, `overlays/settings-selector:615`), `RewindSelector`, `extensions/*` (extension dashboard/inspector), `ComposerShapePreview`, `CodexResetFireworks`, `StatsNotice`, `RunningSubagentBadge`, `setup/*` wizard, `apps/*` boards.

- **Setup wizard** (`setup/wizard.ts`, `setup/wizard-overlay.ts`, `setup/scenes/*`): `runSetupWizard(ctx: SetupHost, scenes)` needs the full `SetupHost` (auth storage, model source, 15 callbacks) and shows via `ui.showOverlay(component, {width:"100%", maxHeight:"100%", anchor:"top-left", margin:0, fullscreen:true})`. Reusable idea, not reusable code: see `wizard-patterns.md`.
- **`apps/*`** standalone pickers (`apps/standalone-picker.ts`: `selectStandaloneItem`, `promptStandaloneText`, `runStandaloneTui`) create their **own** `TUI(new ProcessTerminal())`. They are for CLI entry points that run before/without the omp TUI. Never call them from an in-session extension (two TUIs on one terminal).
- `chrome/message-frame.ts` (`FramedMessageComponent`) frames *custom transcript messages*, not overlays; see `omp-tui-tool-rendering`.
