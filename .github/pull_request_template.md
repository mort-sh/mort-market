<!--
Title: a Conventional Commit, such as `feat(omp-tui): add a skill for status-line widgets`. It becomes the squash
commit on main. Types: feat, fix, perf, refactor, docs, test, build, ci, chore, revert. CONTRIBUTING.md has the rest.
Extension releases do not come through pull requests: the Sync releases workflow pins them.
-->

## What and why

<!-- One or two sentences. Link the issue it settles: `Closes #12`. -->

## How it was checked

- [ ] `scripts/check-pins.sh` passes
- [ ] `claude plugin validate ./plugins/<name> --strict` passes for each Claude plugin touched
- [ ] `bun scripts/screenshots.ts --check` passes (regenerated with `bun scripts/screenshots.ts` if the catalogs changed)
- [ ] Versions bumped in `plugin.json` and both catalogs for a user-visible plugin or skill change
