#!/usr/bin/env bash
# Run one headless agent turn in the foreground on the active harness (claude or omp).
# The interactive `ai-fast` helper backgrounds runs; hooks need to wait.
#
# Usage: ai-fast-fg.sh [--workdir DIR] (--command NAME | <prompt...>)
#   --command NAME  run this plugin's commands/NAME.md: Claude resolves /NAME via
#                   --plugin-dir; omp gets the command body as the prompt.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib.sh
source "${ROOT}/scripts/lib.sh"
export AUTO_SHIP=0
export AUTO_SHIP_ACTIVE=1

usage() { echo "usage: ai-fast-fg.sh [--workdir DIR] (--command NAME | <prompt...>)" >&2; exit 2; }

workdir="${PWD}"
command_name=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --workdir) workdir="${2:?--workdir requires a path}"; shift 2 ;;
    --command) command_name="${2:?--command requires a name}"; shift 2 ;;
    *) break ;;
  esac
done
if [[ -z "$command_name" && $# -lt 1 ]]; then
  usage
fi

harness="$(auto_ship_harness)"
case "$harness" in
  claude)
    export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="${CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:-1}"
    prompt="$*"
    [[ -n "$command_name" ]] && prompt="/${command_name}"
    settings_args=()
    if [[ -f "${HOME}/.zsh/aliases/claude-agent-settings.json" ]]; then
      settings_args+=(--settings "${HOME}/.zsh/aliases/claude-agent-settings.json" --setting-sources local,project)
    fi
    # --bare skips hooks so nested commits cannot re-enter ship-on-stop.
    # --plugin-dir loads this plugin so /<command> resolves.
    cd "$workdir"
    exec claude --print --bare --no-session-persistence \
      --permission-mode bypassPermissions --no-chrome \
      --fallback-model haiku --model haiku --effort low \
      --plugin-dir "${ROOT}" \
      ${settings_args[@]+"${settings_args[@]}"} \
      "$prompt"
    ;;
  omp)
    prompt="$*"
    if [[ -n "$command_name" ]]; then
      command_file="${ROOT}/commands/${command_name}.md"
      [[ -f "$command_file" ]] || { echo "ai-fast-fg: no command ${command_name}" >&2; exit 2; }
      # Drop the YAML frontmatter; the body is the instruction.
      prompt="$(awk 'NR==1 && /^---$/ {fm=1; next} fm && /^---$/ {fm=0; next} !fm' "$command_file")"
    fi
    # --no-extensions keeps auto-ship's own agent_end handler out of the nested run.
    exec omp -p --no-session --no-extensions --no-skills --no-rules --no-context-files \
      --tools bash --approval-mode yolo \
      --model "$(auto_ship_omp_model)" --thinking low \
      --cwd "$workdir" \
      "$prompt"
    ;;
  *)
    echo "ai-fast-fg: neither claude nor omp CLI found" >&2
    exit 127
    ;;
esac
