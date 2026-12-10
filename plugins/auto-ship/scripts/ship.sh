#!/usr/bin/env bash
# Harness-agnostic core of auto-ship: when work looks complete and the identity
# matches, stage → AI commit → push. Called by the Claude Stop hook
# (hooks/ship-on-stop.sh) and by the omp extension (src/extension.ts).
#
# Usage: ship.sh [--harness claude|omp] [--cwd DIR] [--transcript FILE]
#   --harness     which CLI runs the nested model calls (default: auto-detect)
#   --cwd         repository to ship (default: current directory)
#   --transcript  recent conversation (JSONL or plain text) for the completion classifier
#
# Gates (all must pass):
#   1. AUTO_SHIP not disabled
#   2. Not a nested/re-entrant run (AUTO_SHIP_ACTIVE=1 is set for every child)
#   3. Git identity is in the allowlist (default: mort-sh via user.name or gh login)
#   4. Worktree has changes
#   5. Completion classifier says SHIP (unless AUTO_SHIP_FORCE=1)
#
# Diagnostics go to stderr; the one-line outcome meant for the user goes to stdout.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib.sh
source "${ROOT}/scripts/lib.sh"

TRANSCRIPT_PATH=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --harness) export AUTO_SHIP_HARNESS="${2:?--harness requires claude or omp}"; shift 2 ;;
    --cwd) cd "${2:?--cwd requires a path}"; shift 2 ;;
    --transcript) TRANSCRIPT_PATH="${2:-}"; shift 2 ;;
    *) echo "usage: ship.sh [--harness claude|omp] [--cwd DIR] [--transcript FILE]" >&2; exit 2 ;;
  esac
done

log() { printf 'auto-ship: %s\n' "$*" >&2; }
report() { printf 'auto-ship: %s\n' "$*"; }

# --- gates ---
if ! auto_ship_enabled; then
  log "disabled (AUTO_SHIP / auto-ship.enabled)"
  exit 0
fi

if [[ "${AUTO_SHIP_ACTIVE:-0}" == "1" ]]; then
  log "skip re-entrant stop"
  exit 0
fi

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  log "not a git repo — skip"
  exit 0
fi

if ! auto_ship_identity_ok; then
  allowed="$(auto_ship_allowed_users)"
  git_name="$(git config --get user.name 2>/dev/null || echo '(unset)')"
  log "identity not allowed (need one of: ${allowed}; git user.name=${git_name}) — skip"
  exit 0
fi

if ! auto_ship_has_changes; then
  log "clean worktree — nothing to ship"
  exit 0
fi

# --- completion classifier ---
should_ship() {
  if [[ "${AUTO_SHIP_FORCE:-0}" == "1" ]]; then
    return 0
  fi

  if [[ -z "$(auto_ship_harness)" ]]; then
    log "neither claude nor omp CLI found and AUTO_SHIP_FORCE!=1 — skip completion ship"
    return 1
  fi

  local snippet=""
  if [[ -n "$TRANSCRIPT_PATH" && -f "$TRANSCRIPT_PATH" ]]; then
    snippet="$(tail -c 12000 "$TRANSCRIPT_PATH" 2>/dev/null || true)"
  fi

  local status_short
  status_short="$(git status --short 2>/dev/null | head -80)"

  local decide_prompt
  # read, not $(cat <<EOF): bash 3.2 (macOS /bin/bash) misparses quotes in a heredoc inside $( ).
  IFS= read -r -d '' decide_prompt <<EOF || true
You are a gate for an auto-commit+push hook that runs when a coding agent stops.

Decide whether the agent has FINISHED the user's task and the repo is ready to ship
(feature done, bug fixed, tests/verification succeeded, nothing left the user must answer).

Answer with exactly one word on the first line: SHIP or SKIP.

SHIP when:
- Work is complete and verified (tests ran / validation passed / user asked to ship)
- Remaining files look like intentional finished work, not half-edits
- The agent is not waiting on a clarifying question

SKIP when:
- Mid-task, blocked, asking the user a question, exploring, or uncertain
- Only drive-by/WIP changes with no clear "done"
- Destructive or identity-sensitive history rewrites still in progress

Git status (short):
${status_short}

Recent transcript tail (may be JSONL, may be empty):
${snippet:-(empty)}
EOF

  local answer
  answer="$(auto_ship_ask "$decide_prompt" | head -5)" || true

  if printf '%s\n' "$answer" | head -1 | grep -Eqi '^[[:space:]]*SHIP\b'; then
    return 0
  fi
  log "classifier said SKIP (${answer//$'\n'/ | })"
  return 1
}

if ! should_ship; then
  exit 0
fi

# --- ship ---
export AUTO_SHIP_ACTIVE=1
export AUTO_SHIP=0

log "staging all changes"
git add -A

if git diff --cached --quiet 2>/dev/null; then
  log "nothing staged after git add -A — skip"
  exit 0
fi

log "committing via git-commit-staged"
if ! "${ROOT}/scripts/git-commit-staged.sh"; then
  log "commit failed"
  report "commit failed — left changes staged for manual recovery"
  exit 0
fi

branch="$(git branch --show-current 2>/dev/null || true)"
if [[ -z "$branch" ]]; then
  log "detached HEAD — commit done, not pushing"
  report "committed on detached HEAD; push skipped"
  exit 0
fi

log "pushing ${branch}"
set +e
push_out="$(git push -u origin HEAD 2>&1)"
push_rc=$?
set -e

if [[ $push_rc -eq 0 ]]; then
  log "pushed ok"
  report "committed and pushed to origin/${branch}"
  exit 0
fi

# identity-scrub aborts with exit 2 after rewriting so the operator can re-push
if [[ $push_rc -eq 2 ]] || printf '%s' "$push_out" | grep -Eqi 'identity-scrub|rewrit'; then
  log "push aborted after history rewrite (likely identity-scrub) — retrying once"
  set +e
  push_out2="$(git push --force-with-lease 2>&1)"
  push_rc2=$?
  set -e
  if [[ $push_rc2 -eq 0 ]]; then
    log "force-with-lease push ok"
    report "committed; pushed with --force-with-lease after identity rewrite"
    exit 0
  fi
  log "retry push failed: ${push_out2}"
  report "committed locally but push failed after rewrite — run git push --force-with-lease"
  exit 0
fi

log "push failed (rc=${push_rc}): ${push_out}"
report "committed locally but push failed — run git push manually"
exit 0
