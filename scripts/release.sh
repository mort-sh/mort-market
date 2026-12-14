#!/usr/bin/env bash
# Plan or publish a tagged snapshot of mort-market's main branch.
set -euo pipefail
export LC_ALL=C

fail() { printf 'release: %s\n' "$*" >&2; exit 1; }
usage() { printf 'Usage: bash scripts/release.sh vX.Y.Z [--publish]\n' >&2; exit 2; }

case $# in
  1) ;;
  2) [[ "$2" == --publish ]] || usage ;;
  *) usage ;;
esac

repo=mort-sh/mort-market
tag=$1
stable='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
[[ "$tag" =~ $stable ]] || fail 'expected a stable vX.Y.Z tag (no leading zeros, prerelease, or build metadata)'

root=$(git rev-parse --show-toplevel) || fail 'run this in a mort-market checkout'
cd "$root"
branch=$(git symbolic-ref --quiet HEAD) || fail 'check out main before releasing'
[[ "$branch" == refs/heads/main ]] || fail 'check out main before releasing'

origin=$(git remote get-url origin) || fail 'could not read the origin URL'
origin=${origin%/}
case ${origin%.git} in
  "https://github.com/$repo"|"git@github.com:$repo"|"ssh://git@github.com/$repo") ;;
  *) fail "origin must point to github.com/$repo" ;;
esac

status=$(GIT_OPTIONAL_LOCKS=0 git status --porcelain --untracked-files=no --ignore-submodules=untracked) \
  || fail 'could not check for tracked changes'
[[ -z "$status" ]] || fail 'main has tracked changes; use a clean checkout'
sha=$(git rev-parse --verify HEAD) || fail 'could not resolve main'
bash scripts/check-pins.sh || fail 'pin checks failed'

# SemVer components have no length limit. Compare digits without integer overflow.
newer() {
  local -a lhs rhs
  local i
  IFS=. read -r -a lhs <<< "${1#v}"
  IFS=. read -r -a rhs <<< "${2#v}"
  for i in 0 1 2; do
    if ((${#lhs[i]} != ${#rhs[i]})); then
      ((${#lhs[i]} > ${#rhs[i]}))
      return $?
    fi
    if [[ "${lhs[i]}" != "${rhs[i]}" ]]; then
      [[ "${lhs[i]}" > "${rhs[i]}" ]]
      return $?
    fi
  done
  return 1
}

# Query live refs without fetching objects or changing local tracking refs or tags.
refs=$(git ls-remote --refs origin refs/heads/main 'refs/tags/v*') || fail 'could not read live origin refs'
remote_main=
latest=
while IFS=$'\t' read -r oid ref; do
  case "$ref" in
    refs/heads/main) remote_main=$oid ;;
    "refs/tags/$tag") fail "tag $tag already exists on origin" ;;
    refs/tags/v*)
      candidate=${ref#refs/tags/}
      if [[ "$candidate" =~ $stable ]] && { [[ -z "$latest" ]] || newer "$candidate" "$latest"; }; then
        latest=$candidate
      fi
      ;;
  esac
done <<< "$refs"
[[ -n "$remote_main" ]] || fail 'origin does not have a main branch'
[[ "$sha" == "$remote_main" ]] || fail 'local main does not match live origin/main; synchronize main and retry'
[[ -z "$latest" ]] || newer "$tag" "$latest" || fail "$tag must be newer than $latest"

if (( $# == 1 )); then
  printf 'Plan: create GitHub release %s for %s at %s\n' "$tag" "$repo" "$sha"
  exit 0
fi

runs=$(GH_HOST=github.com gh run list -R "$repo" --workflow ci.yml --branch main --commit "$sha" \
  --status success --limit 1 --json headSha,status,conclusion) || fail "could not check ci.yml for $sha"
jq -e --arg sha "$sha" 'any(.[]; .headSha == $sha and .status == "completed" and .conclusion == "success")' \
  >/dev/null <<< "$runs" || fail "No successful ci.yml run for $sha; run CI on main and retry once it passes"

GH_HOST=github.com gh release create "$tag" -R "$repo" --target "$sha" --generate-notes --fail-on-no-commits
