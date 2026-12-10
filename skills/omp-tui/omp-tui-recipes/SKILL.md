---
name: omp-tui-recipes
description: This skill should be used when building, copying or polishing the UI of an omp (oh-my-pi) extension - "add a status widget to my omp extension", "omp extension settings command", "/x-ui detail levels", "omp picker overlay", "progress rows for background jobs", "custom renderCall renderResult", "event log viewer overlay", "scaffold an omp extension project", "make my omp extension look native". Gives a recipe catalogue, copy-ready typechecked templates, a project skeleton, and teardowns of the real extensions.
version: 0.1.0
---

# omp-tui-recipes

Ready-to-copy extension UI patterns distilled from the real extensions (worktrunk, swarm, jev, self-correct, mission-control,
a2a-bridge, ui-tweaks, `_template_omp-extension`) and omp's own overlays. Verified against @oh-my-pi/pi-tui 18.12.2 and
pi-coding-agent 18.12.2. Component and theme details live in the sibling skills (`omp-tui-components`, `omp-tui-interactive`,
`omp-tui-overlays`, `omp-tui-theme`, `omp-tui-chrome`, `omp-tui-tool-rendering`, `omp-tui-preview`; hub: `omp-tui`).

## Which recipe? (copy the file, change the marked parts)

| I want to build... | Copy | What to change |
|---|---|---|
| Always-visible status block with density levels, above/below the prompt, `/x-ui` command | `assets/status-widget.ts` | `LABEL/WIDGET_KEY/COMMAND`, `Stats` + event feeders, the three layouts |
| Gauges, sparklines, spinner, anything that moves on a timer | `assets/live-dashboard.ts` | `sample()`, `renderDash()` rows, `SAMPLE_MS` |
| Background jobs with per-job progress rows (auto-appears/disappears) | `assets/job-tracker.ts` | call `tracker.start(name, total)` from your code; row columns |
| `/x` that lets the user choose one item from a rich list (icons, hints, confirm-twice, fuzzy filter) | `assets/picker-command.ts` | `loadEntries()`, `act()`, frame title |
| Interactive settings panel (cycle values, submenus, warning rows, live apply) | `assets/settings-panel.ts` | `Settings`, `buildItems()`, `apply()` |
| Tool whose call/result need a custom look (streaming progress, collapsed/expanded, error row) | `assets/tool-renderer.ts` | tool schema, `Details`, `callLines()/resultLines()` |
| Scrollable, filterable, append-only history (audit log, event timeline) | `assets/log-viewer.ts` | feeders (`pi.on(...)`), row format, overlay size |
| A new extension repo (package.json, tsconfig, biome, tests, installer) | `assets/project-skeleton/` | rename `my-omp-extension`, `my-ui`, `my-ext`; replace `Stats` |
| Rich analytics (charts, big tables) | none: open a local web UI like `mission-control` (see teardown) | - |
| Pure behaviour change (steering, nudges) | none: see ui-tweaks / self-correct teardowns | - |

Do not rebuild what omp ships: `ctx.ui.select/confirm/input/editor/askDialog` for plain dialogs, `ctx.ui.notify` for one-off
messages, `ctx.ui.setStatus` for a footer chip.

## Universal extension skeleton

`package.json` (loader reads `omp.extensions`; the host package is a peer, never bundled):

```json
{ "type": "module", "name": "my-omp-extension",
  "omp": { "extensions": ["./src/extension.ts"] },
  "peerDependencies": { "@oh-my-pi/pi-coding-agent": "^18" },
  "devDependencies": { "@oh-my-pi/pi-coding-agent": "18.12.2", "@oh-my-pi/pi-tui": "18.12.2", "@oh-my-pi/pi-utils": "18.12.2" } }
```

Entry point (add packages with `bun add`, never by editing `package.json`):

```ts
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

export default function myExtension(pi: ExtensionAPI): void {
	pi.setLabel("My Extension");
	const z = pi.zod;                                   // injected schema builder; never import zod yourself
	pi.on("session_start", async (_e, ctx) => { /* load settings, install widgets */ });
	pi.on("session_switch", async (_e, ctx) => { /* /new and /resume WIPE widgets: re-install */ });
	pi.on("session_shutdown", async (_e, ctx) => { /* stop servers/timers, drop per-session Maps */ });
	pi.registerCommand("my-ui", { description: "...", getArgumentCompletions, handler: async (args, ctx) => {} });
}
```

Rules that apply to every recipe:
- Factories re-run for every subagent: gate servers, widgets and dialogs on `ctx.agent.kind === "main"` and `ctx.hasUI`.
- Settings: JSON in `getAgentDir()` (from `@oh-my-pi/pi-coding-agent`), per-field fallback on load, save on every change. Offer
  `/x-ui detail <off|minimal|compact|full>`, `position <above|below>`, `cycle`, `status`; bare `/x-ui` opens a picker or panel.
- Install: `bun scripts/install.ts` (idempotent YAML edit that appends the repo path to `extensions:` in `~/.omp/agent/config.yml`,
  keeps comments, supports `--dry-run`); or edit that file by hand; one-off try: `omp -e ./src/extension.ts`. Restart omp after install.
- Tool `execute` order is `(toolCallId, params, signal, onUpdate, ctx)`. The shipped `hello.ts`/`api-demo.ts` examples have it wrong.

## Make it gorgeous: 10-point checklist

1. **Semantic colours only**: `theme.fg("success"|"warning"|"error"|"muted"|"dim"|"accent"|"text", s)`; success=done/clean, warning=running/dirty, error=failed, muted/dim=inactive. No hex, no ANSI.
2. **Theme glyphs only**: `theme.status.*` markers, `theme.sep.dot` joins, `theme.boxSharp/boxRound` rules, `theme.progress.*` bars, `theme.nav.cursor`. A glyph never carries meaning without a colour, and vice versa.
3. **Titled-rule header**: ` label ───── hint · hint `, bold accent label, `borderMuted` rule, health-coloured hint; footer rule with totals for long blocks.
4. **Width-safe**: every row ends in `truncateToWidth(row, width)`; pad with `visibleWidth`, never `.length`/`padEnd` on styled text; `.trimEnd()` before truncating; test at 120/80/40.
5. **Explicit empty state** (`(no jobs)`), never a blank widget; hide the widget entirely when there is genuinely nothing to show.
6. **Density control**: `off/minimal/compact/full` and `above/below`, persisted; one blank row above a `belowEditor` widget.
7. **Cheap pure `render()`**: no I/O, no timers; read live getters; repaint with `tui.requestRender()`; keep the pure row builders separate so they unit-test without a TUI.
8. **Themeless skin**: a `Paint` split (Theme vs plain ASCII) so the same layout serves notify text, print mode and tests.
9. **Own the lifecycle**: `ctx.setInterval/clearTimer`, `dispose()` on every component with timers, `session_switch` re-install, `session_shutdown` release; one fast timer only while busy.
10. **Look like omp**: overlays in a rounded `Frame` with the title inset in the top border, a divider, and a hint bar built with `rawKeyHint`; tool renderers return plain rows (the host draws the tinted card); completions in native shape (`value: "detail full "`, `null` when empty); destructive rows use `confirmation`.

## Gotchas (all verified in source; details and line refs in `references/host-behavior.md`)

- **`/new` and `/resume` wipe all widgets and fire `session_switch`, not `session_start`.** worktrunk only recovers at its next `turn_end`.
- `string[]` widgets are cut at 10 lines; use a factory `(tui, theme) => component`. Below-editor widgets get no spacer; above-editor ones do.
- The widget factory runs again whenever the same key is set; the old component's `dispose()` runs first. Keep timers outside the component or restart them after `setWidget`.
- `custom()` without `overlay: true` replaces the editor; with it the default is a full-width bottom sheet. Overlay `maxHeight` only clips: size the body from `tui.terminal.rows`. Outside the TUI `custom()` resolves `undefined`.
- Tool cards are padded and background-tinted by the host. A renderer that draws its own border/background double-frames.
- `renderCall` runs on partial args; guard every field. A throwing renderer is swallowed into raw text.
- `SettingItem.currentValue` is a string; call `list.setItems(...)` to refresh `changed` dots after an edit.
- `check.sh`-style `paths` mapping cannot see package subpaths such as `@oh-my-pi/pi-tui/chrome`; real projects and the runtime can. Templates import package roots only.
- mission-control never stops its server and swarm never cancels on shutdown: always release in `session_shutdown`.

## Verify before claiming done

```
bun scripts/preview-templates.ts [--show] [name...]   # fake host + real Theme; renders every template at 120/80/40, drives keys, exits 1 on overflow
bun scripts/load-real.ts <extension.ts> [...]         # loads files through omp's real extension loader (real ExtensionAPI)
```
For your own extension: `FakeHost.load(() => import("./src/extension"))`, `host.emit(...)`, `host.run("cmd", "args")`, `host.print("widget-key")`,
`host.press("down", "enter")` (see `scripts/fake-host.ts`). Then `bun run verify` in the project (tsc + biome + bun test). Not covered: a
live omp TUI run; do one manual smoke with `omp -e <file>`.

## Additional resources

- `assets/status-widget.ts`, `live-dashboard.ts`, `job-tracker.ts`, `picker-command.ts`, `settings-panel.ts`, `tool-renderer.ts`, `log-viewer.ts`: single-file templates, each opens with a README comment (USE FOR / COPY / CHANGE / KEEP / RULES).
- `assets/project-skeleton/`: package.json, tsconfig, biome.json, `src/{extension,render,settings}.ts`, `scripts/install.ts`, `test/*.test.ts` (16 tests), README.
- `references/extension-teardowns.md`: per-extension notes (UI shipped, components, lifecycle, settings, native or not) with file:line, plus the official examples.
- `references/comparison-table.md`: cross-extension matrix and "which file for which job".
- `references/host-behavior.md`: verified omp runtime behaviour (widgets, `custom()`, tool cards, timers, module identity, completions).
- `scripts/fake-host.ts`, `scripts/preview-templates.ts`, `scripts/load-real.ts`, `tsconfig.json` (lets bun/tsc resolve `@oh-my-pi/*` from the global bun install).
