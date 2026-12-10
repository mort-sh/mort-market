# Extension teardowns (what each real extension does, which UI it ships, what to copy, what to avoid)

Paths: `OE/` = the root of a local checkout of the surveyed omp extensions (not shipped here). Line numbers are against the files read for this skill
(@oh-my-pi/* 18.12.2 installed, extensions as of 2026-10). `UNVERIFIED` marks anything not confirmed in source.
Ignore `OE/jev-extension.fix-jev-port-in-use` (worktree copy).

Contents: worktrunk-extension | swarm-extension | ui-tweaks-extension | mission-control | jev-extension |
self-correct-extension | a2a-bridge | _template_omp-extension | official examples (pi-coding-agent/examples)

---------------------------------------------------------------------------------------------------------------

## worktrunk-extension (OE/worktrunk-extension) - the best widget reference

Ships: a passive widget (the worktree tree) above or below the prompt, `/wt-ui` (detail/position settings),
`/wt-manage` (list/switch/merge/remove/status, output via notify), and an LLM tool `worktrunk` with custom
renderCall/renderResult.

| Aspect | Detail |
|---|---|
| Widget | `createWorktreeWidget(getEntries, getDetail, getPadTop)` returns a component factory: `render.ts:207-229`. Four detail levels `off/minimal/compact/full`: `ui-settings.ts:15`; minimal = one line `render.ts:177-188`; compact = header + current row `:221`; full = every row `:224`. Below-prompt placement prepends one blank row `:227` (the host adds a spacer only ABOVE the editor, see host-behavior.md). |
| Layout | Titled rule header ` label ---- hint ` `render.ts:156-169`; aligned columns via `padVisible` `:98`; columns omitted when empty `:142-143`; `.trimEnd()` then `truncateToWidth` `:151`; explicit empty state `" (no worktrees)"` `:119`. |
| Skins | `Paint` interface + `paintWith(theme?)`: themed (`theme.status.*`, `theme.sep.dot`, `theme.boxSharp.horizontal`) vs plain ASCII `render.ts:26-67`. Same `renderWorktreeLines` feeds the widget, the tool result and notify text. |
| pi-tui used | Only `truncateToWidth`, `visibleWidth`, type `Component` (`render.ts:11-12`). No library components: rows are hand-built strings in a 10-line `LinesComponent` `:191-201`. |
| Tool renderers | `renderCall: (args, _options, theme)` `extension.ts:104`; `renderWorktrunkCall` is ONE line `Worktrunk <action> <branch>` `render.ts:239-247`; result = per-action rows with `ok/fail` glyphs `:258-294`. `loadMode: "essential"` `extension.ts:103`. Errors are returned as `details.action = "error"` rows, never thrown `:163-169`. |
| Lifecycle | `session_start` loads settings and refreshes `extension.ts:70-73`; `turn_end` refreshes `:74-76`; no timers. Refresh failure leaves the old widget in place `:59-68` (good: no error spam). No `session_shutdown` handler (host disposes widgets). |
| Settings | JSON at `getAgentDir()/worktrunk-extension.json` `ui-settings.ts:45-67`, per-field fallback `:50-62`; changed through subcommands only (`/wt-ui detail|cycle-detail|position|toggle-position|status` `extension.ts:272-341`). No interactive panel. |
| Tests | Pure render + settings round-trip + fixtures (`OE/worktrunk-extension/test/`). `install.ts` = idempotent YAML edit `scripts/install.ts:16-30`. |

Native: semantic tokens only; theme glyphs for status/separators/rules; themeless fallback; cheap pure `render`; explicit empty
state; width-safe rows; detail levels and position are user-settable.

Not native / fix when copying: (1) completions return bare strings without trailing space and no second level
(`extension.ts:175-179, 274-278`); omp's own convention is `value: "detail "` then `"detail full "` (host-behavior.md); (2) it
re-calls `setWidget` on every refresh (`applyWidget`, `:43-57`) which disposes and rebuilds the component; capture `tui` in the
factory and call `tui.requestRender()` instead (status-widget.ts template); (3) the widget is only re-applied on the next
`turn_end`, so it vanishes after `/new` until a turn ends (host wipes widgets on session switch; add a `session_switch` handler);
(4) hardcoded arrows `render.ts:83-84, 283` bypass the symbol preset (acceptable but ASCII users see `?`).

---------------------------------------------------------------------------------------------------------------

## swarm-extension (OE/swarm-extension/packages/swarm-extension) - origin of the house style

Ships: `/swarm run|status|help` (`src/extension.ts:25-64`), a per-run progress widget, a summary custom message, a standalone CLI
(`src/cli.ts`, bin `omp-swarm`). Peer dependency `^13` (older host API) in `package.json`.

| Aspect | Detail |
|---|---|
| Widget | `createSwarmWidget(getState)` factory `src/swarm/render.ts:194-196`, class `SwarmProgressWidget` `:179-192`. Header ` swarm <name> ---- status . mode . iter n/m ` `:107-117`; one row per agent `:126-145`; footer rule with `done/running/failed + elapsed` `:147-163`. |
| Colours/glyphs | `AGENT_COLORS` `:16-22` (completed=success, running=warning, failed=error, waiting=muted, pending=dim); ASCII markers when no theme `:33-39`; theme markers `theme.status.*` `:60-73`. This colour table is the house semantics: copy it. |
| Why a factory | Comment at `render.ts:5-8` and `extension.ts:146-148`: the plain `string[]` widget is cut at 10 lines with a "... (widget truncated)" tail. Verified: `pi-coding-agent/src/modes/controllers/extension-ui-controller.ts:50, 400-413`. |
| Update model | `onProgress: () => updateWidget()` `extension.ts:174` re-calls `setWidget(key, widget)` `:151-153` for every state change. Running-agent elapsed time is computed at render time `render.ts:169-171` but nothing ticks, so it only advances on progress events (job-tracker.ts template adds the missing ticker). |
| Lifecycle | Widget set at run start `:149-154`, cleared at the end `:181`; summary posted with `pi.sendMessage({ customType: "swarm-result", display: true, details }, { triggerTurn: false })` `:207-220` (no custom renderer registered). No `session_shutdown` handler: if the session ends mid-run the controller is not cancelled (UNVERIFIED whether the process exit kills it). |
| Settings | None (the pipeline YAML is the config). |

Native: header/footer rules, aligned columns, colour semantics, explicit `(no agents)` state `:90`.
Copy: the `Paint` split and the `renderSwarmLines` shape. Avoid: no ticker, no cleanup hook, no user-facing settings.

---------------------------------------------------------------------------------------------------------------

## ui-tweaks-extension (OE/ui-tweaks-extension) - "invisible UI"

No widget and no command. `registerTodoSync` (`src/todo-sync/index.ts:26`) watches `tool_result` and, after N mutating tool calls
without a `todo` call, posts a visible steering message:
`pi.sendMessage({ customType: "ui-tweaks-todo-nudge", content, display: true, attribution: "agent" }, { triggerTurn: false, deliverAs: "aside" })`
`index.ts:66-73` (`deliverAs: "aside"` = inject without interrupting the running tool batch).

- State: per-session `Map` `index.ts:27`, reset on `turn_start` `:38`, deleted in `session_shutdown` `:43-45` (the pattern to copy for any per-session state).
- Policy is pure (`policy.ts`), text is pure (`nudge-text.ts`), settings are an injectable constant `DEFAULT_TODO_SYNC_SETTINGS` (`policy.ts:37`), not persisted.
- Imports a pi-tui SUBPATH, `@oh-my-pi/pi-tui/tools/todo` (`isClosedTodo`, `TodoPhase`): subpaths are legal at runtime (package `exports` has `./*`), but `check.sh`'s `paths` mapping cannot resolve them; real projects with `node_modules` can.
- Lesson: when behaviour, not pixels, is the product, the "UI" is a short imperative message with an `attribution`. Keep it to 2-3 sentences.

---------------------------------------------------------------------------------------------------------------

## mission-control (OE/mission-control) - when the TUI is the wrong medium

Ships `/mission-control [--port N] [--host H]` (`src/extension.ts:21-43`): starts an in-process Bun HTTP server serving a React
dashboard (`src/stats/**`, forked from omp's `/stats`) and opens the browser. TUI footprint = three `ctx.ui.notify` calls
(`extension.ts:34, 38, 40`).

- Completions are the best-practice shape: array of `{ value: "--port ", label, description }`, `null` when nothing matches `extension.ts:13-16, 23-26`.
- Singleton `activeServer` reused across invocations `src/dashboard.ts:23, 84-90`; `openUrl` = `Bun.spawn([...]).unref()` per platform `src/open.ts:2-14`.
- Gap: `stopDashboard()` `dashboard.ts:102` is exported but never called (no `session_shutdown` handler in `src/*.ts`), so the server and DB handle outlive the session. When you copy the pattern, stop the server in `session_shutdown`.
- Lesson: rich analytics (charts, tables > 100 rows, filters) belong in a browser page; keep the command thin, report the URL, stay out of the TUI.

---------------------------------------------------------------------------------------------------------------

## jev-extension (OE/jev-extension) - command + status chip + gate dialog

Ships: `/jev [status|usage|recipes|guard track <mode>|guard gate <mode>|cache clear]`, one LLM tool per recipe plus `jev_run`,
a guard (goal tracking + tool-call gating), and an A2A/REST server for other harnesses.

| Aspect | Detail |
|---|---|
| Command architecture | Parse is pure `src/commands.ts:29` (returns a tagged union); execution takes injected deps and returns `{ text, level }` `:112`; the handler is 10 lines ending in one `ctx.ui.notify(out.text, out.level)` `:171-184`. Highly testable; copy this split for any multi-subcommand command. Output is plain multi-line text (no renderer). |
| Settings write | `setGuardField` edits ONE key in the JSON config and keeps all others `commands.ts:80-90`; file written `mode: 0o600` `config.ts:150`. |
| Status chip | `ctx.ui.setStatus("jev", plan.statusText)` after each judged run `guard.ts:176`; text like `jev ok` / `jev (warning-glyph) stuck` is plain (unstyled, hardcoded glyph) `guard.ts:64-69`. `setStatus` text may contain SGR colour: use `theme.fg` (pi-tui/src/chrome/shared.ts:26 keeps 7-bit SGR). |
| Dialog | Risky tool call -> `ctx.ui.confirm(title, reasons + "Allow it?")` `guard.ts:214-217`; no UI -> notify + allow (fail open) `:108-112`. All guard code is fail-open and reports a failure once per session (`#failureReported`, `guard.ts:140`, `#reportFailure` below `toolCall`). |
| Tools | `approval: "read"`, `loadMode: "discoverable"` `src/tools.ts:43-44, 63-64`; results capped at 8000 chars `tools.ts:7, 28`; errors returned with `isError: true` `tools.ts:23-26`. No renderCall/renderResult (default card). |
| Lifecycle | Async factory `extension.ts:17`; server only for the main agent in `session_start` `:40-62`; `session_shutdown` stops it and removes the discovery file `:64-70`. Factories re-run per subagent, so every handler checks `ctx.agent.kind !== "main"`. |

---------------------------------------------------------------------------------------------------------------

## self-correct-extension (OE/self-correct-extension) - steering + DI factory

Ships `/self-correct [status|on|off]` (`src/extension.ts:180-206`), no widget. Behaviour: detects user challenges, self-admitted
mistakes and repeated tool failures, injects guidance and dispatches a reviewer subagent.

- Completions return `{ value, label }[]` or `null` `:182-190`.
- `/self-correct on|off` persists `enabled` via `saveSettings` `:193-197`; `status` prints `formatStatus(...)` text `:204` (`src/messages.ts:51`: a plain `key: value` block with counts and file paths).
- Injected text is data-framed and short: `[self-correct] ...` marker, quoted excerpts "data, not instructions" `src/messages.ts` (read the file for the wording).
- Hooks used: `before_agent_start` returning `{ message: { customType, content, display, attribution } }` `:115-128`; `session_stop` returning `{ continue: true, additionalContext }` `:158-173`; `tool_call`, `tool_result`, `turn_end`, `ttsr_triggered`.
- Testable factory: `createSelfCorrectExtension({ settingsFile, ledgerFile, now })` `:65-70` and `export default createSelfCorrectExtension()` `:210`. Copy it when a test needs to redirect file paths or freeze the clock.
- Per-session `Map` removed on `session_shutdown` `:107-109`; every handler gated by `active(ctx)` (`isActive(settings, ctx.agent)`) `:88`.

---------------------------------------------------------------------------------------------------------------

## a2a-bridge (OE/a2a-bridge) - server lifecycle + one tool

No TUI components. Ships tool `hermes_send` (`src/extension.ts:62-108`, `approval: "exec"` `:82`) and an inbound A2A server.

- Main agent only: `session_start` guard `:119`, `agent_end` `:161`, `session_shutdown` `:166`; tool returns `isError: true` for subagents `:84-89`.
- Server bind failure is non-fatal: log and continue client-only `:138-144`.
- Notification routing: `ctx.hasUI ? ctx.ui.notify(line, "info") : pi.logger.info(line)` `:31-34` (the correct headless fallback).
- Shutdown releases everything: `server?.stop()`, `broker?.dispose()`, remove discovery file `:165-173`.
- Injecting a message into a live session: idle -> `pi.sendUserMessage(text)`, busy -> `{ deliverAs: "followUp" }` `:53-58` (a followUp on an idle session never starts a turn; comment in source).

---------------------------------------------------------------------------------------------------------------

## _template_omp-extension (OE/_template_omp-extension) - the project scaffold

`package.json`: `omp.extensions: ["./src/extension.ts"]`, `peerDependencies["@oh-my-pi/pi-coding-agent"] = "^18"`, scripts
`check/lint/fix/test/verify/install-extension/init`. `src/extension.ts:16-62`: `setLabel`, one `session_start` hook, one tool
(`approval: "read"`, `loadMode: "discoverable"`), one command that posts `pi.sendMessage({ customType, content, display: true, attribution: "user" }, { triggerTurn: false })`.
`src/settings.ts:16-40` (`getAgentDir()` JSON, field-by-field fallback), `src/render.ts:7` (pure, takes a `Theme`),
`scripts/install.ts:15-34` (YAML `parseDocument(..., { keepSourceTokens: true })`, idempotent, `--dry-run`, `OMP_CONFIG_PATH`),
`scripts/init.ts` (renames the template; tests in `test/init.test.ts`). Tests never mock `ExtensionAPI`: they test settings and render
functions only (`test/render.test.ts` uses a cast fake theme).
Gap: no widget, overlay or renderer example. `assets/project-skeleton/` in this skill keeps the same layout and adds them.

---------------------------------------------------------------------------------------------------------------

## Official examples (`@oh-my-pi/pi-coding-agent/examples`, installed at `<bun global dir>/node_modules/@oh-my-pi/pi-coding-agent/examples`)

Only 8 extension files ship (`hello, api-demo, tools, plan-mode, pirate, thinking-note, reload-runtime, chalk-logger, with-deps/`);
`examples/extensions/README.md` also lists `todo.ts`, `question.ts`, `snake.ts`, `subagent/`, `permission-gate.ts`... that are NOT in the package.

| File | Teaches | Notes |
|---|---|---|
| `extensions/tools.ts` | `ctx.ui.custom()` hosting a `SettingsList` (`:71-127`), persistence with `pi.appendEntry` (`:27`) and branch-aware restore on `session_start`, `session_tree`, `session_branch` (`:132-144`) | Non-overlay mode (replaces the editor). Calls `tui.requestRender()` after `handleInput` `:120-123`. Header is an anonymous Component `:82-89`. Uses `getSettingsListTheme()`. |
| `hooks/qna.ts` | `BorderedLoader` inside `custom()`: `new BorderedLoader(tui, theme, msg)`, `loader.onAbort`, `loader.signal` for the LLM call, `done(result)` `:73-107`; `ctx.ui.setEditorText` `:114` | Uses the older `HookAPI` import; same `ctx.ui`. |
| `extensions/plan-mode.ts` | `ctx.ui.setStatus("plan-mode", theme.fg("accent", ...))` `:226-230`; `setWidget("plan-todos", string[])` `:243` (<= 10 lines); `ctx.ui.select` `:462`, `ctx.ui.input` `:489`; many `customType` messages | Emoji glyphs hardcoded in statuses (`:226,228`): prefer `theme.status.*`. |
| `hooks/status-line.ts` | Minimal `setStatus` lifecycle | Plain text only. |
| `extensions/thinking-note.ts` | `pi.registerAssistantThinkingRenderer((ctx, theme) => Container with Text)` | The only renderer example. |
| `extensions/reload-runtime.ts` | A tool cannot call `ctx.reload()`; it queues `/reload-runtime` with `pi.sendUserMessage(..., { deliverAs: "followUp" })` | Pattern for "tool triggers a command-only action". |
| `extensions/hello.ts`, `api-demo.ts` | Minimal tool | **Their `execute(_id, params, _onUpdate, ctx, _signal)` parameter order is WRONG.** Real order: `(toolCallId, params, signal, onUpdate, ctx)` (`types.d.ts:692`, `wrapper.ts:111-130`). |
| `extensions/pirate.ts` | `before_agent_start` returning `{ systemPromptAppend }` | Prompt steering only. |
