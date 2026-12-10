# Loading an extension into omp, reloading, and seeing it in a real session

Verified against omp 18.12.2 (`omp --help`, `pi-coding-agent/src/...`). Packaging (project skeleton, biome, bun test, install script) is covered by omp-tui-recipes' project-skeleton asset; this file is about *getting your UI in front of omp*.

## Three ways omp finds an extension

| way | how | use for |
|---|---|---|
| one-off flag | `omp -e <file.ts|dir>` (`--extension`, repeatable; `--hook` also loads a hook/extension file). `--no-extensions` disables discovery but explicit `-e` still loads (`omp --help`) | trying a scaffolded file in a scratch session |
| user config | `~/.omp/agent/config.yml`, top-level `extensions:` list of absolute dirs. A dir entry resolves through its `package.json` -> `"omp": { "extensions": ["./src/extension.ts"] }`. Edit with a YAML-preserving script (`worktrunk-extension/scripts/install.ts`: `parseDocument(raw, {keepSourceTokens:true})`, idempotent) | permanent install |
| auto-discovery | files in `~/.omp/agent/extensions/` (user) and `<project>/.omp/extensions/` (project): `*.ts`/`*.js`, `*/index.{ts,js}`, `*/package.json` (`pi-coding-agent/src/discovery/helpers.ts:845-858`, `discovery/builtin.ts:61-78,516`); legacy `settings.json` `extensions` array is also read (`builtin.ts:539`) | drop-in single files |

The file must `export default function (pi: ExtensionAPI): void` (scaffolded files do: `register<Name>`). A throw while
loading is logged and the extension is skipped: stderr shows `Failed to load extension <path>: <message>`, and
`~/.omp/logs/omp.<date>.<pid>.log` (JSON lines) has `"message":"Failed to load extension"` with `path` and `error`.

The live user config currently lists the worktrunk, a2a-bridge, mission-control, jev, swarm, ui-tweaks and
self-correct extensions - do not edit it from a skill session; use `omp -e` for experiments.

## Reloading: what is and is not verified

- `ctx.reload()` (in `registerCommand` handlers, `ExtensionCommandContext.reload`, `types.ts:821`) calls
  `session.reload()` = `switchSession(currentSessionFile)` (`session/agent-session.ts:11748`): it reloads the **session**.
- `/reload-plugins` (`slash-commands/builtin-marketplace.ts:490`) rediscovers skills, file slash commands, agents and MCP.
- Nothing found in the source re-`import()`s an already loaded extension module. **UNVERIFIED** that either command
  picks up edited extension code; Bun also caches imported modules per process. Treat "restart omp" as the only
  reliable reload for extension code.

So split the loop in two:

1. **Inner loop (seconds, no omp)**: edit -> `bun scripts/preview.ts file.ts --widths 100,60,36` -> `bun scripts/lint-widget.ts file.ts` -> `bun test`.
2. **Outer loop (once per feature)**: `bun scripts/omp-headless.ts file.ts --cmd "/my-cmd"` to prove it loads and the
   handlers run; then, if a human/terminal is available, `omp -e file.ts` in a scratch directory and run the
   slash command; restart omp after each edit.

## Running a real omp headlessly: `scripts/omp-headless.ts`

```
bun scripts/omp-headless.ts <extension.ts|dir> [--cmd "/name args"]... [--wait ms] [--mode rpc-ui|rpc] [--raw] [-- <omp flags>]
```

Spawns `omp --mode rpc-ui --no-session --no-extensions -e <ext> --no-skills --no-rules --no-lsp`, waits for the
`ready` frame, lists registered commands, sends each `--cmd` as an RPC `prompt` and prints what the extension asked the UI to do
(`notify`, `setStatus`, `setWidget` with `string[]`, `select/confirm/input` auto-cancelled). Sample:

```
ready after 2576 ms
commands registered: 61 total; requested found: demo-status-ui
> /demo-status-ui
notify[info]: demo-status widget: full
prompt_result c1: status=completed agentInvoked=false
headless: OK
```

Safety: a slash command that is *not* registered falls through to the LLM. The script therefore only sends names that
`get_available_commands` lists, SKIPs (and exits 1) otherwise, and sends `abort` if an agent turn ever starts. In Git Bash
`--cmd "/name"` is rewritten to `C:/Program Files/Git/name`; the script undoes that, or pass the name without a slash.

What RPC mode **cannot** show (`pi-coding-agent/src/modes/rpc/rpc-mode.ts:1508-1532`): `setWidget` with a component
factory is dropped ("factory functions are ignored"), `setFooter`/`setHeader` are no-ops, and `custom()` overlays
need a TUI. Only `string[]` widgets, status text and notifications are observable. That is why component rendering is
verified with `preview.ts`, and RPC only proves load + command wiring + the data path (`execute()` of tools via
`{"type":"prompt"}` would need a model).

## Seeing the real look

- `omp gallery [--plain] [-w 70] [-t <tool>] [--surface tool|composer|segment] [-e]` renders omp's **built-in** tool
  renderers, composers and status-line segments deterministically (`omp gallery --plain -w 70 -t grep` prints the
  streaming/in-progress/done/failed states). Use it as the reference for how a native tool card looks (marker glyphs,
  `├─`/`└─` tree, dim tails) before designing your own `renderResult`. It does not load your extension.
- `omp render [SESSION] [-w N] [--plain]` redraws a recorded session thread through the production transcript pipeline.
  Whether it loads extension renderers for recorded custom messages/tools is **UNVERIFIED** here.
- Interactive check (needs a real terminal; not possible from a headless agent shell): `cd <scratch dir> && omp -e <file.ts>`,
  run the command (`/status-ui` cycles detail), resize the terminal narrow, switch theme/symbols in `/settings`.
  Look for: no wrapped rows, glyphs still sensible in `ascii` preset, widget disappears at `off`.

## Typecheck

- Inside an extension project: `bun run check` (`tsc --noEmit`, strict) per the KB; the extension's `package.json`
  pins `@oh-my-pi/pi-coding-agent` as a peer dependency.
- Stand-alone files (scaffold output): use the orchestrator sandbox `check.sh <abs file.ts>` which maps `@oh-my-pi/*` to
  the installed 18.12.2 packages. Relative paths break it; pass absolute paths.

## Pre-install checklist

```
bun scripts/lint-widget.ts src/*.ts                       # 0 errors
bun scripts/preview.ts src/x.ts --widths 120,80,40,20 --theme dark,light --symbols ascii   # 0 failures
bun scripts/preview.ts src/x.ts --theme none              # themeless path renders
bun test                                                  # snapshots + fits
bun scripts/omp-headless.ts src/extension.ts --cmd "/x-ui"  # loads, command runs
```
