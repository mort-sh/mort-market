---
name: omp-tui
version: 0.1.0
description: This skill should be used first when building, designing, polishing or debugging any oh-my-pi (omp) extension UI - "make an omp extension", "omp TUI", "pi-tui component", "gorgeous omp widget", "omp overlay / picker / dashboard / settings panel / status bar", "custom tool renderer in omp", "which pi-tui component should I use", "my omp widget overflows or looks wrong". Routes to the sibling omp-tui-* skills, gives the fastest build workflow, and lists the cross-cutting rules and gotchas verified against @oh-my-pi 18.12.2.
---

# omp-tui: hub for building omp extension UI

Verified against `@oh-my-pi/pi-tui` and `@oh-my-pi/pi-coding-agent` **18.12.2** (the installed global bun packages; upstream `main` was the same version). Re-verify after an omp upgrade. Specific claims live in the sibling skills with `file:line` citations; this file routes and holds the rules that apply everywhere.

## Route: what is being built -> skill to load

| Building | Load |
|---|---|
| Any new extension UI, fastest start (templates, skeleton, `/x-ui` settings) | `omp-tui-recipes` |
| Show data: card, table, tabs, tree, progress, key-value, markdown, split layout | `omp-tui-components` |
| Take input: picker, fuzzy filter, form, settings toggles, wizard, key handling, hint bar | `omp-tui-interactive` |
| Modal or full-screen: `ctx.ui.custom()`, confirm/select/input dialogs, hub, wizard overlay, toast | `omp-tui-overlays` |
| Persistent surface: `setWidget`, `setStatus`, status line, live progress, segment track | `omp-tui-chrome` |
| Transcript look: `renderCall`/`renderResult`, tool cards, custom message renderers | `omp-tui-tool-rendering` |
| Colors, glyph presets, width math, themeless fallback, light/dark | `omp-tui-theme` |
| See it, lint it, snapshot-test it, scaffold it, run it headless | `omp-tui-preview` |

Load the narrowest skill that fits, plus `omp-tui-theme` whenever any text is styled (almost always).

## The 5-step fast path

1. **Pick the lightest surface** (ladder below). Most extensions need only a widget plus a settings command.
2. **Start from a template, never a blank file.** `bun ${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-preview/scripts/scaffold-widget.ts <name> --kind widget|overlay|picker|tool-renderer`, or copy a file from `${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-recipes/assets/`.
3. **Compose from existing components** (`omp-tui-components`, `-interactive`, `-chrome`). Do not hand-roll lists, tabs, tables, progress, selection or key matching.
4. **Preview and lint before opening omp**: `bun ${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-preview/scripts/preview.ts <file.ts> --widths 120,80,40` and `lint-widget.ts <file.ts>`. Fix every overflow and error. Add a `bun test` snapshot with `snapshot.ts`.
5. **Install and verify in real omp**: register in `~/.omp/agent/config.yml` or run `omp -e ./ext.ts`; restart omp after edits (hot reload of extension code is unreliable, notably on Windows). `omp-headless.ts` loads a real omp over RPC for smoke tests, but RPC mode drops component widgets and overlays, so final visual checks need a real terminal.

## Surface ladder (lightest first)

1. `ctx.ui.notify` / dialogs (`select`, `confirm`, `input`, `editor`, `askDialog`): one-off questions and messages.
2. `ctx.ui.setStatus(key, text)`: one short string in the status line.
3. `ctx.ui.setWidget(key, string[])`: up to 10 static lines, above or below the editor.
4. `ctx.ui.setWidget(key, (tui, theme) => Component)`: uncapped, live, themed block. The default choice for status panels.
5. `ctx.ui.custom(factory, { overlay: true, overlayOptions })`: modal pickers, forms, dashboards. `fullscreen: true` for hubs and mouse input.
6. `registerTool` with `renderCall`/`renderResult`, `registerMessageRenderer`: transcript presentation.
7. `setEditorComponent`, `registerComposerShape`: last resort.

`setFooter` and `setHeader` are declared but **no-ops** in the 18.12.2 TUI host. Never build on them.

## Architecture in ten lines

- Everything visible is a `Component`: `render(width): readonly string[]`, optional `handleInput`, `invalidate`, `dispose`. Containers (`Stack`, `Row`, `SplitPane`) concatenate rows.
- Widget factories are `(tui, theme) => Component`. `custom()` factories are `(tui, theme, keybindings, done)`.
- Imports of `@oh-my-pi/pi-tui` (and subpaths `/theme`, `/chrome`, `/render`, `/status-line`, `/components/*`, `/overlays/*`) resolve to the **host's instance**, so singletons and `instanceof` agree.
- Extension entry: `export default function (pi: ExtensionAPI)`; UI calls only inside events, commands and tools, never at load.
- After state changes call `tui.requestRender()`; keep `render()` cheap and pure over a cached snapshot; do I/O out of band.

## Non-negotiables (every UI)

1. Colors only through semantic `ThemeColor` tokens (`theme.fg("success", ...)`); glyphs only through `theme.status.*`, `theme.sep.*`, `theme.boxSharp.*`. No ANSI, hex or literal box characters.
2. Every emitted row passes `truncateToWidth(row, width)`; alignment uses `visibleWidth`, never `.length` or `padEnd` on styled text.
3. Test at widths 120, 80 and 40 (and a pathological 20).
4. Provide a themeless/ASCII fallback (`Paint` pattern in `omp-tui-theme`) wherever output may reach notifications or print mode.
5. Meaning is never color alone: pair every color with a glyph.
6. Empty state is explicit (`(no items)`), never a blank widget.
7. Return the same array reference when nothing changed, a new array when something did; never mutate a returned array.
8. Read the live `theme` on every render. The factory `theme` argument is a snapshot that goes stale after a theme switch.
9. Idempotent `dispose()`; use `ctx.setInterval`/`setTimeout` (auto-cleared) instead of raw timers; call `done()` exactly once.
10. Gate terminal-only UI on `ctx.mode === "tui"`, not on `ctx.hasUI`.
11. Match keys with `matchesKey`/`getKeybindings()`, never raw byte compares; always offer a keyboard path; show a key-hint bar.
12. Failure is quiet: keep the last good widget state on data errors instead of replacing it with an error every frame.

## Look native (the polish checklist)

Titled rule header (`label ──── hint`), dim hint text, one state glyph per row, `success`/`warning`/`error`/`muted` used consistently, middle-dot joined summaries, detail levels `off | minimal | compact | full` behind a `/x-ui` command, `belowEditor` with one blank pad line, an explicit footer of key hints on every interactive surface, and overlay frames copied from `omp-tui-overlays` rather than invented.

## Biggest gotchas (full list: `references/gotchas.md`)

- `registerTool` `execute` order is `(toolCallId, params, signal, onUpdate, ctx)`; the shipped examples and README show an older order.
- `overlayOptions` **replaces** the default overlay options; pass anchor, width and maxHeight explicitly.
- Every `setWidget(key, ...)` call disposes and rebuilds the component. `/new` and `/resume` wipe all widgets and fire `session_switch` (not `session_start`): install once, update with `touch()` + `tui.requestRender()`, and re-mount on both events.
- Widgets built from `string[]` are capped at 10 lines then truncated.
- `ScrollView` inside `Row`/`Stack`/`SplitPane` renders zero rows without a height budget.
- The `keybindings` argument of `custom()` ignores user remaps; mouse events arrive only in `fullscreen: true` overlays.

## Additional resources

- `references/gotchas.md`: consolidated gotchas and corrections to the local KB, grouped by area.
- `references/online-research.md`: upstream docs digest, source index with URLs, version notes 17.x to 18.12.2, features documented online but absent locally.
- Where any local notes disagree with these skills, the skills (verified against 18.12.2) win.
- Sibling skills: `omp-tui-recipes`, `omp-tui-components`, `omp-tui-interactive`, `omp-tui-overlays`, `omp-tui-chrome`, `omp-tui-tool-rendering`, `omp-tui-theme`, `omp-tui-preview`.
