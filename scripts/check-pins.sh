#!/usr/bin/env bash
# Verify the omp catalog against the submodules it pins.
#
# omp clones marketplaces without --recurse-submodules, so a submodule plugin is
# listed with a github/git-subdir source pinned to a commit. That pin must match
# the submodule's recorded commit, or installs silently ship a different version.
#
# Checks:
#   1. Every submodule has exactly one catalog entry whose source URL matches it,
#      and that entry's sha equals the submodule commit recorded in the index.
#   2. A git-subdir path exists at that commit (when the submodule is checked out).
#   3. No catalog entry points at a submodule with a relative "./" source.
#   4. The repo root has none of omp's plugin discovery paths, because the
#      skills bundle (source "./") installs the whole tree.
#
# Usage: scripts/check-pins.sh   (exit 0 = ok, 1 = problems listed on stderr)
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
CATALOG=".omp-plugin/marketplace.json"
problems=0
fail() { printf 'check-pins: %s\n' "$*" >&2; problems=$((problems + 1)); }

normalize_url() {
  local url="$1"
  url="${url%/}"
  url="${url%.git}"
  printf '%s' "$url" | tr '[:upper:]' '[:lower:]'
}

[[ -f "$CATALOG" ]] || { fail "missing $CATALOG"; exit 1; }

# One line per pinned entry: name<TAB>url<TAB>sha<TAB>subdir
entries="$(jq -r '
  .plugins[]
  | select(.source | type == "object")
  | [ .name,
      (if .source.source == "github" then "https://github.com/" + .source.repo
       elif (.source.url | test("://|^git@")) then .source.url
       else "https://github.com/" + .source.url end),
      (.source.sha // ""),
      (.source.path // "") ]
  | @tsv' "$CATALOG")"

submodules="$(git config -f .gitmodules --get-regexp '^submodule\..*\.path$' | awk '{print $2}' || true)"

for sub in $submodules; do
  name="$(git config -f .gitmodules --get-regexp '^submodule\..*\.path$' | awk -v p="$sub" '$2 == p {print $1}')"
  sub_url="$(git config -f .gitmodules --get "${name%.path}.url")"
  recorded="$(git ls-files -s -- "$sub" | awk '$1 == "160000" {print $2}')"
  [[ -n "$recorded" ]] || { fail "$sub: not a submodule in the index"; continue; }

  matches=0
  while IFS=$'\t' read -r entry url sha subdir; do
    [[ -n "$entry" ]] || continue
    [[ "$(normalize_url "$url")" == "$(normalize_url "$sub_url")" ]] || continue
    matches=$((matches + 1))
    if [[ -z "$sha" ]]; then
      fail "$entry: source has no sha (submodule $sub is at $recorded)"
    elif [[ "$sha" != "$recorded" ]]; then
      fail "$entry: catalog sha $sha != submodule $sub at $recorded"
    fi
    if [[ -n "$subdir" && -e "$sub/.git" ]] && ! git -C "$sub" cat-file -e "${recorded}:${subdir}" 2>/dev/null; then
      fail "$entry: path $subdir does not exist in $sub at $recorded"
    fi
  done <<< "$entries"
  [[ $matches -eq 1 ]] || fail "$sub: expected 1 catalog entry for $sub_url, found $matches"

  if jq -e --arg p "./$sub" '.plugins[] | select(.source == $p or (.source | type == "string" and startswith($p + "/")))' "$CATALOG" >/dev/null; then
    fail "$sub: relative source used for a submodule (omp clones without submodules)"
  fi
done

for path in package.json hooks agents commands tools rules prompts; do
  [[ -e "$path" ]] && fail "repo root has $path: the omp-tui skills bundle would install it"
done

if [[ $problems -gt 0 ]]; then
  printf 'check-pins: %d problem(s)\n' "$problems" >&2
  exit 1
fi
echo "check-pins: ok"
