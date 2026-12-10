---
name: omp-tui-preview
description: This skill should be used when building, previewing, linting, testing or scaffolding oh-my-pi (omp) TUI extension UI without launching omp - "preview my omp widget", "render this component at 40 columns", "check my widget overflows", "scaffold an omp widget/overlay/picker/tool renderer", "lint my TUI code", "snapshot test an omp component", "run omp headless to test my extension", "see how my pi-tui component looks in light theme / ascii symbols".
version: 0.1.0
---

# omp-tui-preview: see and verify omp TUI components in seconds

Bun tools that render pi-tui components headlessly with the **real** Theme, check them, and scaffold new ones.
Verified against `@oh-my-pi/pi-tui` 18.12.2 / omp 18.12.2 on Windows (Git Bash). Scripts live in `scripts/`
(run with `bun`; no install step, no dependencies). `$S` below = this skill's folder.

## Which tool for which job

| I want to... | run |
|---|---|
| start a new widget / overlay / picker / tool renderer | `bun $S/scripts/scaffold-widget.ts <name> --kind widget\|overlay\|picker\|tool-renderer [--dir d]` |
| SEE a component at several widths/themes, fail on overflow | `bun $S/scripts/preview.ts <module> --widths 120,80,40` |
| drive a component with keys and watch each step | `preview.ts <module> --keys "down*2,enter"` |
| check themeless / ascii / light fallbacks | `--theme none`, `--symbols ascii`, `--theme light` |
| get a browser-viewable report | `--html out.html` (all themes x widths x steps) |
| catch checklist violations in source | `bun $S/scripts/lint-widget.ts <files...>` |
| lock rendering in a unit test | `bun $S/scripts/snapshot.ts <module>` or `createTestHarness()` in `bun test` (see `examples/widget.test.ts`) |
| prove an extension loads in a real omp and its commands run | `bun $S/scripts/omp-headless.ts <ext.ts> --cmd "/my-cmd"` |
| run `bun test` on files outside any node_modules | `bun $S/scripts/with-node-path.ts --dir <testdir> bun test <testdir>` |

## 60-second workflow

```bash
S=${OMP_PLUGIN_ROOT}/skills/omp-tui/omp-tui-preview
bun $S/scripts/scaffold-widget.ts build-status --kind widget --dir src      # polished starter, self-linted
bun $S/scripts/preview.ts src/build-status.ts --widths 100,60,36            # exit 1 on any row wider than the width
bun $S/scripts/preview.ts src/build-status.ts --export previewEmpty --symbols ascii --theme light
bun $S/scripts/lint-widget.ts src/build-status.ts                           # theme purity, width safety, no I/O in render...
# replace SAMPLE data with real state, wire register<Name>(pi) into the extension entry, then:
bun $S/scripts/omp-headless.ts src/extension.ts --cmd "/build-status-ui"    # loads in real omp, command runs
```

Scaffolded files export `preview*` fixtures (`preview` is picked automatically), so `preview.ts <file>` works at once.
Every template typechecks against the installed packages and passes its own lint.

## What `preview.ts` accepts

`<module>` default- or named-exports (`--export name`; `preview` > `default` > the single component-like export):
a Component object, a `(tui, theme[, keybindings, done]) => Component` factory (what `setWidget` / `ctx.ui.custom`
call), a class, or a plain `(width, theme?) => string[]`. A pure `renderXLines(state, width, paint)` needs data:
write a 5-line **adapter** module that default-exports `(width, theme) => string[]`
(`examples/adapter-worktrunk.ts` previews `worktrunk-extension/src/render.ts` read-only: list, minimal, widget factory,
tool-result renderer).

Per render it reports FAIL (exit 1): `OVERFLOW` (`visibleWidth(row) > width`, marked inline), `NEWLINE_IN_ROW`,
non-`string[]`, exceptions. Warnings: style leaking past a row, non-ASCII in the ascii preset, non-deterministic or
in-place-mutated output, slow render, plus a source scan for raw ANSI / hex colors / literal box and status glyphs.
Info: non-reference-stable repeated renders, trailing blanks. `--strict` makes warnings fail. Code table:
`references/harness.md`.

## How the harness fakes the host

Theme is built by pi-tui's own `loadThemeSync()` (any built-in/custom theme name or a `.json` path, preset
unicode|nerd|ascii) and installed as the global `theme`, so pi-tui helpers (`getSelectListTheme()`, Markdown...) style
identically. `tui` is a Proxy with `terminal {columns, rows}` and a counted `requestRender()`; unknown members are
reported stubs. `keybindings` is `KeybindingsManager.inMemory()`, `done()` is recorded. Not simulated: overlay
compositing/anchoring, mouse, Kitty keyboard mode, images, real terminal. Details and limits: `references/harness.md`.

## Testing with bun

```ts
import { createTestHarness } from "<skill>/scripts/snapshot.ts";
const h = await createTestHarness({ theme: "dark", symbols: "ascii" });   // stable by default
const rows = await h.rows(createMyWidget(() => state, () => "full"), 60);  // plain rows
h.assertFits(rows, 60);
h.snapshot("test/__snapshots__/my.snap", await h.frames(widget, [80, 40]));  // throws with a diff
```

Accept intentional changes with `UPDATE_SNAPSHOTS=1 bun test` (or `-u`). Key-driven components:
`h.frames(factory, [60], { keys: "right,enter" })`, then assert on `frames.at(-1).note` (`done("skip")`).

## Rules the scaffolds encode (house style of worktrunk/swarm)

Pure `renderXLines(state, width, paint)` -> `Paint` abstraction with a themeless ASCII fallback (`paintWith(theme?)`) ->
tiny Component wrapper (memoized: same array while unchanged) -> factory -> `register<Name>(pi)` wiring.
Semantic colors only (`success`=done, `warning`=busy, `error`=failed, `muted/dim`=idle), glyph + color for every state,
`theme.status/sep/boxRound/nav` never literal glyphs, every row ends in `fit()` (= `trimEnd` + `truncateToWidth`),
padding computed with `visibleWidth`, explicit empty state, detail levels `off|minimal|compact|full`, widget
removable with `setWidget(key, undefined)`, no I/O or timers inside `render()`.

## Gotchas

1. **Bare directories can't import `@oh-my-pi/pi-tui`.** `preview.ts`/`snapshot.ts` re-exec once with `NODE_PATH`;
   `bun test` ignores NODE_PATH, so wrap with `with-node-path.ts --dir <testdir>` (temporary tsconfig `paths`). Inside a real
   extension project this is all unnecessary.
2. **`theme.box` does not exist** (only `boxSharp`, `boxRound`, `boxDotted`), nor `theme.symbols` or chalk-style
   `theme.red()`; ThemeColor is a closed enum. `lint-widget.ts` flags these (TP005/TP006).
3. **RPC/headless omp drops component factories** (`setWidget(factory)`, `setFooter`, `setHeader`, `custom()`): only
   `string[]` widgets, status and notify are visible. Verify rendering with `preview.ts`, wiring with `omp-headless.ts`.
   `omp-headless.ts` refuses to send unregistered slash commands (they would reach the LLM) and aborts any agent turn.
4. **No verified extension hot reload.** `ctx.reload()` reloads the session, `/reload-plugins` reloads skills/commands/MCP;
   restart omp (`omp -e file.ts`) after editing extension code.
5. **Git Bash rewrites `--cmd "/name"`** to `C:/Program Files/Git/name`; the tool repairs it (or omit the slash).
6. **Status glyphs vary in width by preset** (`ascii` `[ok]` = 4 cells, pending can be a 2-cell emoji): measure marks
   with `visibleWidth`, never assume 1.
7. **`String.padEnd` / `.length` on styled text counts ANSI bytes** (lint W003); pad plain text first or use `padVisible`.
8. `SelectList` type-to-filter only activates when items > `maxVisible`; `--keys` steps run at the first width only;
   `console.log` in `render()` corrupts the real TUI (lint IO003).
9. Cold start is ~2-3 s per run (bun + native pi-tui import); renders themselves are sub-millisecond.

## Additional resources

- `scripts/preview.ts` - headless render + checks + keys + ANSI/plain/HTML/JSON.
- `scripts/lint-widget.ts` - 19 static rules (`--rules` lists them), `--json`, `--strict`, `// omp-lint-ignore ID`.
- `scripts/scaffold-widget.ts` - templates in `assets/` (`widget|overlay|picker|tool-renderer.ts.tpl`, shared `paint.part.ts`).
- `scripts/snapshot.ts` - snapshot CLI and `createTestHarness()` library.
- `scripts/omp-headless.ts` - real omp over RPC with one extension.
- `scripts/with-node-path.ts` - run commands/tests where `@oh-my-pi/*` is not in node_modules.
- `scripts/lib/{harness,resolve,ansi,lint-rules}.ts` - internals.
- `examples/widget.test.ts` (bun test usage), `examples/status.ts` and `examples/confirm-overlay.ts` (scaffold output),
  `examples/adapter-worktrunk.ts` (adapter pattern), `examples/demo-select-list.ts` (real pi-tui SelectList + keys),
  `examples/bad-widget.ts` (deliberate failures for lint/preview).
- `references/harness.md` - pipeline, fake host, issue codes, key syntax, resolution quirks, lint rule table.
- `references/loading-and-testing-in-omp.md` - how omp loads extensions (`-e`, `config.yml`, auto-discovery), reload facts,
  headless runs, `omp gallery`, logs, pre-install checklist.
- Sibling skills: `omp-tui` (hub), `omp-tui-components`, `omp-tui-theme` (tokens/glyph presets), `omp-tui-overlays`,
  `omp-tui-interactive`, `omp-tui-chrome`, `omp-tui-tool-rendering`, `omp-tui-recipes`.
- Source of the checklist: the omp extension TUI conventions (checklist encoded in `scripts/lib/lint-rules.ts`).
