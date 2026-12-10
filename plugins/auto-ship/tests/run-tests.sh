#!/usr/bin/env bash
# Offline unit tests for auto-ship gates (no network, no claude required).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=../scripts/lib.sh
source "${ROOT}/scripts/lib.sh"

PASS=0
FAIL=0

assert_eq() {
  local name="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    echo "ok - $name"
    PASS=$((PASS + 1))
  else
    echo "not ok - $name (expected='$expected' actual='$actual')"
    FAIL=$((FAIL + 1))
  fi
}

assert_rc() {
  local name="$1" expected_rc="$2"
  shift 2
  set +e
  "$@" >/dev/null 2>&1
  local rc=$?
  set -e
  assert_eq "$name" "$expected_rc" "$rc"
}

# --- identity allowlist ---
tmpdir="$(mktemp -d "${TMPDIR:-/tmp}/auto-ship-test.XXXXXX")"
cleanup() { rm -rf "$tmpdir"; }
trap cleanup EXIT

# Shadow `gh` so GitHub login cannot leak through from the host environment.
mkdir -p "$tmpdir/bin"
cat >"$tmpdir/bin/gh" <<'EOF'
#!/usr/bin/env bash
# Stub: simulate unauthenticated / unavailable gh
exit 1
EOF
chmod +x "$tmpdir/bin/gh"
export PATH="$tmpdir/bin:$PATH"

git init -q "$tmpdir/repo"
cd "$tmpdir/repo"
git config user.name "someone-else"
git config user.email "x@example.com"

# Default allowlist is mort-sh — someone-else must fail (gh stubbed out)
assert_rc "identity rejects other user.name" 1 auto_ship_identity_ok

git config user.name "mort-sh"
assert_rc "identity accepts user.name=mort-sh" 0 auto_ship_identity_ok

git config user.name "other"
export AUTO_SHIP_GIT_USER="other,mort-sh"
assert_rc "identity accepts AUTO_SHIP_GIT_USER override" 0 auto_ship_identity_ok
unset AUTO_SHIP_GIT_USER

git config auto-ship.user "via-config"
git config user.name "via-config"
assert_rc "identity accepts git config auto-ship.user" 0 auto_ship_identity_ok
git config --unset auto-ship.user
git config user.name "mort-sh"

# With a working gh stub that returns mort-sh, user.name can be anything
cat >"$tmpdir/bin/gh" <<'EOF'
#!/usr/bin/env bash
if [[ "$1" == "api" && "$2" == "user" ]]; then
  echo "mort-sh"
  exit 0
fi
exit 1
EOF
git config user.name "not-the-allowlist"
assert_rc "identity accepts gh login=mort-sh" 0 auto_ship_identity_ok
# Restore failing gh for the rest of the suite
cat >"$tmpdir/bin/gh" <<'EOF'
#!/usr/bin/env bash
exit 1
EOF
git config user.name "mort-sh"

# --- enabled flag ---
unset AUTO_SHIP
assert_rc "enabled by default" 0 auto_ship_enabled
export AUTO_SHIP=0
assert_rc "disabled by AUTO_SHIP=0" 1 auto_ship_enabled
export AUTO_SHIP=false
assert_rc "disabled by AUTO_SHIP=false" 1 auto_ship_enabled
unset AUTO_SHIP
git config auto-ship.enabled false
assert_rc "disabled by git config" 1 auto_ship_enabled
git config --unset auto-ship.enabled

# --- dirty tree ---
assert_rc "clean tree has no changes" 1 auto_ship_has_changes
echo hi > file.txt
assert_rc "untracked counts as changes" 0 auto_ship_has_changes
git add file.txt
assert_rc "staged counts as changes" 0 auto_ship_has_changes
# commit so we can test post-commit clean
git commit -q -m "init"
assert_rc "clean after commit" 1 auto_ship_has_changes
echo more >> file.txt
assert_rc "modified counts as changes" 0 auto_ship_has_changes

# --- ship-on-stop dry gates (no push/commit of real agent) ---
# Wrong identity → exit 0 skip
git config user.name "not-allowed"
export AUTO_SHIP_GIT_USER="mort-sh"
export AUTO_SHIP_FORCE=1
set +e
printf '%s' '{"cwd":"'"$tmpdir/repo"'","session_id":"t","transcript_path":""}' \
  | bash "${ROOT}/hooks/ship-on-stop.sh" >/tmp/auto-ship-out.txt 2>/tmp/auto-ship-err.txt
rc=$?
set -e
assert_eq "ship-on-stop skips wrong identity (rc 0)" "0" "$rc"
if rg -q 'identity not allowed' /tmp/auto-ship-err.txt; then
  echo "ok - ship-on-stop logs identity skip"
  PASS=$((PASS + 1))
else
  echo "not ok - ship-on-stop logs identity skip"
  FAIL=$((FAIL + 1))
fi

# Clean tree + allowed identity → skip
git checkout -- file.txt 2>/dev/null || git restore file.txt 2>/dev/null || true
# ensure clean
git reset --hard -q HEAD
git clean -fdq
git config user.name "mort-sh"
set +e
printf '%s' '{"cwd":"'"$tmpdir/repo"'","session_id":"t","transcript_path":""}' \
  | bash "${ROOT}/hooks/ship-on-stop.sh" >/tmp/auto-ship-out2.txt 2>/tmp/auto-ship-err2.txt
rc=$?
set -e
assert_eq "ship-on-stop skips clean tree (rc 0)" "0" "$rc"
if rg -q 'clean worktree' /tmp/auto-ship-err2.txt; then
  echo "ok - ship-on-stop logs clean skip"
  PASS=$((PASS + 1))
else
  echo "not ok - ship-on-stop logs clean skip"
  FAIL=$((FAIL + 1))
fi

# Disabled
export AUTO_SHIP=0
set +e
printf '%s' '{"cwd":"'"$tmpdir/repo"'"}' \
  | bash "${ROOT}/hooks/ship-on-stop.sh" 2>/tmp/auto-ship-err3.txt
rc=$?
set -e
assert_eq "ship-on-stop respects AUTO_SHIP=0" "0" "$rc"
if rg -q 'disabled' /tmp/auto-ship-err3.txt; then
  echo "ok - ship-on-stop logs disabled"
  PASS=$((PASS + 1))
else
  echo "not ok - ship-on-stop logs disabled"
  FAIL=$((FAIL + 1))
fi
unset AUTO_SHIP AUTO_SHIP_FORCE

# --- harness stubs: shadow claude and omp so nothing reaches a model ---
# Each stub records the AUTO_SHIP_ACTIVE it saw; the classifier call answers
# $STUB_DECISION, the commit-agent call commits the staged changes.
mkdir -p "$tmpdir/stubs"
cat >"$tmpdir/stubs/omp" <<'EOF'
#!/usr/bin/env bash
echo "omp active=${AUTO_SHIP_ACTIVE:-}" >> "$STUB_LOG"
workdir="$PWD"; agent=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --cwd) workdir="$2"; shift 2 ;;
    --tools) agent=1; shift 2 ;;
    *) shift ;;
  esac
done
if [[ "$agent" == "1" ]]; then
  cd "$workdir" && git commit -qm "feat: stub omp commit"
else
  echo "$STUB_DECISION"
fi
EOF
cat >"$tmpdir/stubs/claude" <<'EOF'
#!/usr/bin/env bash
echo "claude active=${AUTO_SHIP_ACTIVE:-}" >> "$STUB_LOG"
if [[ "${*: -1}" == "/git-commit-staged" ]]; then
  git commit -qm "feat: stub claude commit"
else
  echo "$STUB_DECISION"
fi
EOF
chmod +x "$tmpdir/stubs/omp" "$tmpdir/stubs/claude"
export PATH="$tmpdir/stubs:$PATH"
export STUB_LOG="$tmpdir/stub.log"

assert_eq "harness honours AUTO_SHIP_HARNESS=omp" "omp" "$(AUTO_SHIP_HARNESS=omp auto_ship_harness)"
mkdir -p "$tmpdir/omp-only"
ln -s "$tmpdir/stubs/omp" "$tmpdir/omp-only/omp"
assert_eq "harness falls back to omp when claude is absent" "omp" \
  "$(PATH="$tmpdir/omp-only:/usr/bin:/bin" auto_ship_harness)"

# Fresh repo with a bare origin so pushes are observable.
new_repo() {
  rm -rf "$tmpdir/ship" "$tmpdir/origin.git"
  git init -q --bare "$tmpdir/origin.git"
  git init -q "$tmpdir/ship"
  git -C "$tmpdir/ship" config user.name "mort-sh"
  git -C "$tmpdir/ship" config user.email "m@example.com"
  git -C "$tmpdir/ship" remote add origin "$tmpdir/origin.git"
  echo base > "$tmpdir/ship/a.txt"
  git -C "$tmpdir/ship" add a.txt
  git -C "$tmpdir/ship" commit -qm init
  echo change >> "$tmpdir/ship/a.txt"
  : > "$STUB_LOG"
}
origin_subject() { git -C "$tmpdir/origin.git" log -1 --format=%s 2>/dev/null || true; }

# omp: classifier SHIP → stage, agent commit, push
new_repo
export STUB_DECISION=SHIP
out="$(bash "${ROOT}/scripts/ship.sh" --harness omp --cwd "$tmpdir/ship" 2>/dev/null)"
assert_eq "omp ship pushes the agent's commit" "feat: stub omp commit" "$(origin_subject)"
assert_eq "omp ship reports the push" "auto-ship: committed and pushed to origin/$(git -C "$tmpdir/ship" branch --show-current)" "$out"
assert_eq "omp nested calls all run with AUTO_SHIP_ACTIVE=1" "0" "$(grep -vcx 'omp active=1' "$STUB_LOG" || true)"
assert_eq "omp never fell through to claude" "0" "$(grep -c '^claude' "$STUB_LOG" || true)"

# omp: classifier SKIP → nothing committed
new_repo
export STUB_DECISION=SKIP
bash "${ROOT}/scripts/ship.sh" --harness omp --cwd "$tmpdir/ship" >/dev/null 2>&1
assert_eq "omp SKIP leaves the change uncommitted" "init" "$(git -C "$tmpdir/ship" log -1 --format=%s)"
assert_rc "omp SKIP leaves the tree dirty" 0 bash -c "cd '$tmpdir/ship' && [[ -n \"\$(git status --porcelain)\" ]]"

# Re-entrant run (a nested agent's own stop) never ships
new_repo
export STUB_DECISION=SHIP
AUTO_SHIP_ACTIVE=1 bash "${ROOT}/scripts/ship.sh" --harness omp --cwd "$tmpdir/ship" >/dev/null 2>"$tmpdir/reentry.err"
assert_eq "re-entrant run does not commit" "init" "$(git -C "$tmpdir/ship" log -1 --format=%s)"
assert_eq "re-entrant run makes no model call" "" "$(cat "$STUB_LOG")"

# Claude Stop hook: payload cwd → ship via claude → systemMessage outcome
new_repo
export STUB_DECISION=SHIP
out="$(printf '%s' '{"cwd":"'"$tmpdir/ship"'","transcript_path":""}' | bash "${ROOT}/hooks/ship-on-stop.sh" 2>/dev/null)"
assert_eq "claude hook pushes the agent's commit" "feat: stub claude commit" "$(origin_subject)"
assert_eq "claude hook emits the outcome as systemMessage" \
  '{"systemMessage":"auto-ship: committed and pushed to origin/'"$(git -C "$tmpdir/ship" branch --show-current)"'","suppressOutput":false}' "$out"
assert_eq "claude nested calls all run with AUTO_SHIP_ACTIVE=1" "0" "$(grep -vcx 'claude active=1' "$STUB_LOG" || true)"

# Agent path unavailable → script fallback still commits with a generated message
new_repo
export STUB_DECISION="fix: generated message"
git -C "$tmpdir/ship" add -A
(cd "$tmpdir/ship" && GIT_COMMIT_STAGED_FORCE_SCRIPT=1 AUTO_SHIP_HARNESS=omp bash "${ROOT}/scripts/git-commit-staged.sh" >/dev/null 2>&1)
assert_eq "script fallback commits with the model's message" "fix: generated message" "$(git -C "$tmpdir/ship" log -1 --format=%s)"

echo
echo "passed: $PASS  failed: $FAIL"
[[ "$FAIL" -eq 0 ]]
