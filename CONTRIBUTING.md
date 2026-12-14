# Contributing to mort-market

mort-market is the catalog users install the mort-sh omp extensions and skills from. It shares its commit and pull
request conventions with the extension repositories
([omp-graphify](https://github.com/mort-sh/omp-graphify),
[omp-portkey-integration](https://github.com/mort-sh/omp-portkey-integration),
[omp-sidebar-extension](https://github.com/mort-sh/omp-sidebar-extension),
[omp-software-factory](https://github.com/mort-sh/omp-software-factory),
[omp-worktrunk-extension](https://github.com/mort-sh/omp-worktrunk-extension)), each of which has a CONTRIBUTING.md
for its own releases. CLAUDE.md explains the catalog layout and its constraints.

## Commits

One logical change per commit, with a one-line [Conventional Commits](https://www.conventionalcommits.org/) subject:

```text
type(scope): what the change does, in the imperative
```

| Type | For |
|---|---|
| `feat` | a new capability users can see |
| `fix` | a bug fix users can see |
| `perf` | faster or lighter, same behaviour |
| `refactor` | restructuring with no change in behaviour |
| `docs` | README, CONTRIBUTING, comments |
| `test` | tests only |
| `build`, `ci` | dependencies, scripts, workflows |
| `chore` | everything else, including `chore(market): pin <entry> vX.Y.Z` |
| `revert` | undoing an earlier commit |

The scope is optional and names the area (`identity-scrub`, `omp-tui`, `market`). `!` after the type or scope (`feat!:`) marks a
breaking change. Keep the subject under 72 characters; add a body only when the reason is not obvious from the diff.
Never add `Co-Authored-By` or other trailers: the identity-scrub hooks rewrite author identities, and a trailer would
survive them. CI rejects a pull request whose title or commit subjects do not follow this.

## Pull requests

- Branch from `main`; the title is a Conventional Commit subject: pull requests are squash-merged and the title becomes
  the commit on `main`.
- Fill in the template. CI's **Catalog gate** runs what you run before you push:

  ```bash
  scripts/check-pins.sh                              # catalog shas match the submodules; the root stays clean
  bun test scripts                                   # the tests of the sync and integration scripts
  claude plugin validate ./plugins/<name> --strict   # each in-repo Claude plugin you touched
  bun scripts/screenshots.ts --check                 # README pictures, drawn with the omp in .github/omp-version
  ```

- **Catalog integration** must pass too: `bun scripts/catalog-integration.ts` installs every entry from a clone of HEAD
  into a throwaway omp home and checks them together in a real omp session. CI runs it against the newest omp on
  every pull request and daily; a failed daily run opens an issue.
- A user-visible change to an in-repo plugin or skill bumps its `version` in `plugin.json` and both catalogs: omp and
  Claude Code update installs only when it moves.
- When you draw the pictures with a newer omp, set `.github/omp-version` to that version in the same pull request, so CI
  draws them the same way.

## Extension releases

The extensions are released in their own repositories, as `vX.Y.Z` tags with GitHub releases
(`bun scripts/release.ts prepare` there). This repository follows them by itself: the **Sync releases** workflow runs
`bun scripts/sync-releases.ts --push` every hour, and each extension's release job starts it at once when it can. For
every extension whose newest release tag is not what the catalog pins, it moves the catalog entry (`sha` and
`version`), the submodule, the README's pinned-commit row and version mentions, and the README pictures to the tag,
runs `scripts/check-pins.sh`, and pushes one commit to `main` as the identity-scrub identity
(`chore(market): pin <entry> vX.Y.Z`). It never moves an entry back to an older version.

Do not bump extension pins by hand or in pull requests. To see or do what the workflow would, locally:

```bash
bun scripts/sync-releases.ts --dry-run                 # report only
bun scripts/sync-releases.ts --entry omp-sidebar-extension   # edit the working tree for one entry; review, then commit
bun scripts/sync-releases.ts --push                    # what the workflow does (clean main at origin/main)
```

You can also start the workflow from GitHub: Actions, Sync releases, Run workflow.

## Catalog releases

A catalog release snapshots the pins already on `main`; it does not change them. From a tracked-clean checkout of
`main` at the same commit as GitHub's `main`, choose a stable `vX.Y.Z` newer than every existing stable catalog tag:

```bash
bash scripts/release.sh vX.Y.Z             # check pins and show the exact commit; publish nothing
bash scripts/release.sh vX.Y.Z --publish   # with gh authenticated, create the GitHub tag and release
```

Publishing requires a successful **CI** run for that exact commit. When **Sync releases** pushes with the GitHub
Actions token, the push does not trigger CI. In GitHub, go to **Actions → CI → Run workflow**, choose `main`, wait
for it to pass, then retry the publish command. If `main` has advanced, synchronize your checkout and plan again.

## Issues

Use the catalog problem or catalog request form. A bug in an extension itself belongs in that extension's repository.
