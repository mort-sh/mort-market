# Cross-extension comparison

Legend: Y = present, - = absent, (n) = see note. Source lines are in `extension-teardowns.md`.

| | worktrunk | swarm | ui-tweaks | mission-control | jev | self-correct | a2a-bridge | template | official examples |
|---|---|---|---|---|---|---|---|---|---|
| Widget (`setWidget`) | Y factory | Y factory | - | - | - | - | - | - | plan-mode: `string[]` |
| Footer status (`setStatus`) | - | - | - | - | Y plain text | - | - | - | plan-mode, status-line |
| Slash command | `/wt-ui`, `/wt-manage` | `/swarm` | - | `/mission-control` | `/jev` | `/self-correct` | - | `/greet` | `/tools`, `/plan`, `/qna` |
| Interactive overlay (`custom()`) | - | - | - | - | - | - | - | - | tools.ts (SettingsList), qna.ts (BorderedLoader) |
| Dialog (`select/confirm/input`) | - | - | - | - | confirm (gate) | - | - | - | plan-mode |
| Tool `renderCall/renderResult` | Y (one-line call, per-action rows) | - | - | - | - (default card) | - | - | - | - |
| `registerMessageRenderer` | - | - (plain `sendMessage`) | - | - | - | - | - | - | - |
| Steering via `sendMessage`/hook result | - | summary message | Y `aside` nudge | - | Y `triggerTurn` nudge | Y `before_agent_start` + `session_stop` | `sendUserMessage` | greeting | plan-mode |
| pi-tui components used | none (hand-built rows) | none | none | none (web UI) | none | none | none | none | SettingsList, Container, BorderedLoader, Text |
| pi-tui helpers used | `truncateToWidth`, `visibleWidth` | same + `@oh-my-pi/pi-utils` `formatDuration` | `@oh-my-pi/pi-tui/tools/todo` | - | - | - | - | - | - |
| Detail levels | off/minimal/compact/full | - | - | - | guard modes (off/observe/steer) | on/off | - | - | - |
| Position setting | above/below | - | - | - | - | - | - | - | - |
| Settings UI | subcommands only | - | - | flags | subcommands | `on/off` | - | - | SettingsList panel |
| Persistence | JSON in agent dir, per-field fallback | - | - | own DB | JSON config (0600) | JSON in agent dir | JSON config | JSON in agent dir | `appendEntry` (session) |
| Arg completions | strings, 1 level, no trailing space | strings | - | objects + `null`, trailing space (good) | - | objects + `null` | - | - | - |
| Timers / polling | - | - | - | - | - | - | - (server only) | - | - |
| `session_shutdown` cleanup | - (host disposes widgets) | - (gap) | Y Map delete | - (gap: server) | Y server + discovery | Y Map delete | Y server, broker, discovery | - | - |
| Main-agent guard (`ctx.agent.kind`) | - | - | - | - | Y | Y | Y | - | - |
| Re-applies UI on `session_switch` | - (next `turn_end` heals) | - | n/a | n/a | n/a | n/a | n/a | n/a | tools.ts restores on tree/branch |
| Themeless fallback | Y (`Paint`) | Y (`Paint`) | n/a | n/a | n/a | n/a | n/a | fake theme in test | - |
| Tests | render + settings + fixtures | none | policy + phases | many | many | many | many | settings + render + init | - |

## What "native-looking" means here, by extension

| Trait | Gets it right | Gets it wrong |
|---|---|---|
| Semantic colours + theme glyphs | worktrunk, swarm | jev status chip (hardcoded glyph, no colour), plan-mode (emoji) |
| Titled rule header, aligned rows, footer totals | swarm (full), worktrunk (header only) | - |
| Width safety (`truncateToWidth`) on every row | worktrunk, swarm | - |
| Explicit empty state | worktrunk, swarm | - |
| User-adjustable density/position | worktrunk | all others |
| Interactive pickers/panels built from omp's components | official `tools.ts` only | every real extension (they rely on `notify` text) - the biggest opportunity |
| Completions in omp's native shape | mission-control (and self-correct for objects) | worktrunk (bare strings, one level) |
| Cleanup | a2a-bridge, jev | mission-control (server leaks), swarm (no shutdown hook) |

## Which file to copy for which job

| Job | Start from |
|---|---|
| Passive status block with density + position | `assets/status-widget.ts` (worktrunk pattern, fixed) |
| Anything that moves on a timer | `assets/live-dashboard.ts` |
| Background jobs with progress | `assets/job-tracker.ts` (swarm layout + ticker) |
| Choose-one from a rich list | `assets/picker-command.ts` |
| 3+ options | `assets/settings-panel.ts` |
| Tool output that deserves better than raw text | `assets/tool-renderer.ts` |
| Append-only event history | `assets/log-viewer.ts` |
| New repo | `assets/project-skeleton/` (or the live `_template_omp-extension` + `bun run init`) |
