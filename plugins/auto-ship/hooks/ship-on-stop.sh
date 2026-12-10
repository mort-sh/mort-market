#!/usr/bin/env bash
# Claude Code Stop hook adapter: read the hook payload, run the shared
# scripts/ship.sh with the Claude harness, and surface its outcome as a
# systemMessage. omp uses src/extension.ts instead.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=../scripts/lib.sh
source "${ROOT}/scripts/lib.sh"

HOOK_INPUT="$(cat || true)"
eval "$(
  HOOK_INPUT="$HOOK_INPUT" python3 - <<'PY'
import json, os, shlex
raw = os.environ.get("HOOK_INPUT", "")
try:
    d = json.loads(raw) if raw.strip() else {}
except Exception:
    d = {}
for key, env in (("transcript_path", "TRANSCRIPT_PATH"), ("cwd", "CWD")):
    print(f"{env}={shlex.quote(str(d.get(key) or ''))}")
PY
)"

if [[ -z "${CWD:-}" || ! -d "$CWD" ]]; then
  CWD="${CLAUDE_PROJECT_DIR:-$PWD}"
fi

outcome="$(bash "${ROOT}/scripts/ship.sh" --harness claude --cwd "$CWD" --transcript "${TRANSCRIPT_PATH:-}")"
if [[ -n "$outcome" ]]; then
  auto_ship_system_message "$(printf '%s\n' "$outcome" | tail -1)"
fi
