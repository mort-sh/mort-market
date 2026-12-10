# auto-ship

When a Claude Code or omp session finishes **complete, verified work**, automatically:

1. Confirm the git identity is allowed (default: **`mort-sh`**)
2. `git add -A`
3. Commit via the **`git-commit-staged`** command (AI-generated message)
4. `git push`

It fires when the main agent stops — the natural “feature is done” moment —
not from a git client hook:

| Harness | Trigger |
| ------- | ------- |
| Claude Code | `Stop` hook (`hooks/hooks.json` → `hooks/ship-on-stop.sh`) |
| omp | extension `agent_end` handler (`package.json` `omp.extensions` → `src/extension.ts`); skips subagents and non-final ends |

Both call the same `scripts/ship.sh`.

## Install

Claude Code:

```
/plugin marketplace add mort-sh/mort-market
/plugin install auto-ship@mort-market
/reload-plugins
```

Restart the Claude Code session so hooks load.

omp:

```bash
omp plugin marketplace add mort-sh/mort-market
omp plugin install auto-ship@mort-market
```

## Identity gate

Auto-ship only runs when **one** of these matches the allowlist (default `mort-sh`):

| Source | Example |
| ------ | ------- |
| `git config user.name` | `mort-sh` |
| GitHub login via `gh api user` | `mort-sh` |

Your commit author can still be `m0rt` — the GitHub login `mort-sh` is enough.

Override the allowlist:

```bash
export AUTO_SHIP_GIT_USER="mort-sh,m0rt"
# or
git config auto-ship.user "mort-sh,m0rt"
```

## Behaviour

| Gate | Effect |
| ---- | ------ |
| `AUTO_SHIP=0` / `git config auto-ship.enabled false` | Fully off |
| Identity not in allowlist | Skip (silent) |
| Clean worktree | Skip |
| Completion classifier → `SKIP` | Skip (mid-task / waiting on user) |
| Completion classifier → `SHIP` | Stage → AI commit → push |
| `AUTO_SHIP_FORCE=1` | Skip classifier; ship whenever dirty + identity ok |

The classifier is one short, tool-less model call over git status + the
transcript tail. Every nested run gets `AUTO_SHIP=0` and `AUTO_SHIP_ACTIVE=1`, so
it can never re-enter auto-ship (Claude runs also use `--bare`; omp runs use
`--no-extensions`).

Nested model calls run on the harness that triggered the stop:

| Harness | Classifier / message | Commit agent | Model |
| ------- | -------------------- | ------------ | ----- |
| Claude Code | `claude --print --bare` | `/git-commit-staged` via `--plugin-dir` | `haiku` |
| omp | `omp -p --no-tools` | `omp -p --tools bash` with the command body as prompt | `AUTO_SHIP_OMP_MODEL` (default `@smol`) |

`AUTO_SHIP_HARNESS=claude|omp` forces one; otherwise the hook or extension sets
it, and standalone scripts use whichever CLI is on `PATH` (claude first).

Under `omp -p` (no UI) the process exits without waiting for `agent_end`
handlers, so the extension ships from a detached process; in the interactive
TUI it runs inline and shows the outcome as a notification.

If `identity-scrub` rewrites history and aborts the first push (exit 2), auto-ship
retries once with `git push --force-with-lease`.

## Manual commit helper

Command (also what auto-ship invokes): `/git-commit-staged` in Claude Code,
`/auto-ship:git-commit-staged` in omp.

Commits **already staged** files only — no `git add`, no push.

Shell equivalent:

```bash
# Agent path on the active harness:
./plugins/auto-ship/scripts/ai-fast-fg.sh --command git-commit-staged

# Or the script fallback (generates the message itself if the agent path fails):
./plugins/auto-ship/scripts/git-commit-staged.sh
```

## Disable

```bash
export AUTO_SHIP=0
# or
git config auto-ship.enabled false
```

## Layout

```
hooks/hooks.json           Claude Stop → ship-on-stop.sh
hooks/ship-on-stop.sh      Claude adapter: hook payload → scripts/ship.sh → systemMessage
package.json               omp entry: omp.extensions → src/extension.ts
src/extension.ts           omp adapter: agent_end → scripts/ship.sh → notification
scripts/ship.sh            gates + classifier + add + commit + push (both harnesses)
scripts/ai-fast-fg.sh      foreground headless agent run (claude or omp)
scripts/git-commit-staged.sh
scripts/lib.sh
commands/git-commit-staged.md
tests/run-tests.sh         offline tests (stubbed claude/omp)
```

## Requirements

- `git`, `bash`
- `python3` (Claude hook payload parsing)
- `claude` or `omp` CLI on `PATH` (classifier + AI commit message)
- `gh` optional (used to read GitHub login for the identity gate)
