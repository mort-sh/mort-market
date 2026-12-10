# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

A plugin and skills marketplace for [oh-my-pi (omp)](https://omp.sh) first, and for [Claude Code](https://code.claude.com/docs/en/plugin-marketplaces) second. It is a catalog, not an application: no build, no dependency manifest at the root. The "source" is JSON manifests, `SKILL.md` files, shell payloads, and one small omp extension (`plugins/auto-ship/src/extension.ts`).

Layout:

- `.omp-plugin/marketplace.json` — the omp catalog (omp reads it before `.claude-plugin/`). Lists every plugin and the `omp-tui` skills bundle.
- `.claude-plugin/marketplace.json` — the Claude Code catalog. Lists only harness-portable entries that work under Claude Code too: `identity-scrub`, `yeet-A-grok`, `auto-ship`. The omp extensions and the omp-only `omp-tui` skills bundle are not listed.
- `plugins/<name>/` — in-repo plugins, each with `.claude-plugin/plugin.json` (omp reads it too, for skill/command paths and version).
- `plugins/omp-sidebar-extension`, `plugins/omp-worktrunk-extension`, `plugins/omp-software-factory` — git submodules of the extension repos. The software-factory repo is itself a marketplace; its plugin lives at `plugins/omp-software-factory/plugins/omp-software-factory`.
- `skills/omp-tui/<skill>/SKILL.md` — standalone skills, shipped as the `omp-tui` bundle.
- `scripts/check-pins.sh` — repo tooling (not a plugin payload).

Fresh clone: `git submodule update --init`.

Catalog `source` paths are full paths from the repo root (`"./plugins/<name>"`). Do not reintroduce `metadata.pluginRoot`: as of Claude Code 2.1.220 the *installer* ignores it and resolves `source` against the repo root, so entries relying on it list fine but fail to install with "Source path does not exist".

## Submodule plugins use pinned GitHub sources

omp clones a marketplace with `git clone --depth 1` and no `--recurse-submodules`, so a submodule directory is empty in the clone. A `"./plugins/<submodule>"` source would install an **empty plugin without any error**. Submodule entries in `.omp-plugin/marketplace.json` therefore use:

- `{"source": "github", "repo": "mort-sh/<repo>", "sha": "<submodule commit>"}`, or
- `{"source": "git-subdir", "url": "https://github.com/mort-sh/<repo>.git", "path": "<plugin dir>", "ref": "main", "sha": "<submodule commit>"}` when the plugin is a subdirectory (`omp-software-factory`).

The `sha` must equal the commit the submodule is recorded at. To bump one: `git -C plugins/<repo> fetch && git -C plugins/<repo> checkout <sha>` (or `git submodule update --remote plugins/<repo>`), `git add plugins/<repo>`, set the same `sha` (and `version`) in the catalog, then run `scripts/check-pins.sh`. Only pin commits that are pushed to the extension repo's GitHub remote.

## The skills bundle

An entry `{"name": "omp-tui", "source": "./", "skills": ["./skills/omp-tui"]}` is the skills-bundle pattern: omp (and Claude Code) match `source` exactly against `"./"`, install the **whole repo tree** as the plugin, and load only the listed skill paths (`<path>/<skill>/SKILL.md`).

Because the whole tree is installed, the repo root must never contain plugin discovery paths: `package.json`, `hooks/`, `agents/`, `commands/`, `tools/`, `rules/`, `prompts/`. `scripts/check-pins.sh` enforces this. Skill bodies reach their own files via `${OMP_PLUGIN_ROOT}/skills/omp-tui/...`.

`omp-tui` is omp-only content (it teaches omp extension UI and uses `${OMP_PLUGIN_ROOT}`, which Claude Code does not substitute), so it is listed only in the omp catalog. A future harness-portable bundle could go in both catalogs; the Claude copy then needs `"strict": false` and its skills must use `${CLAUDE_PLUGIN_ROOT}`, which both harnesses substitute.

## Verify changes

Required before every commit:

```bash
scripts/check-pins.sh                               # catalog shas match submodules; root stays clean
claude plugin validate ./plugins/<name> --strict    # each Claude plugin you touched
bash plugins/auto-ship/tests/run-tests.sh           # when auto-ship changed (offline, stubbed CLIs)
```

`--strict` promotes unrecognized-field warnings to errors; unrecognized fields otherwise load fine at runtime, so without it a typo'd key passes silently. Known exception: `yeet-A-grok` (and `claude plugin validate ./ --strict` on the marketplace) fails `--strict` only on the warning that the name is not kebab-case. The name predates the rule and is kept; any *other* warning is a real failure.

Claude catalog end to end — the only way to confirm `.claude-plugin/marketplace.json` parses *and* every `source` resolves:

```bash
claude plugin marketplace add ./ --scope local
claude plugin list --available --json        # plugins under .available, keyed <plugin>@mort-market
claude plugin install <name>@mort-market --scope local   # listing succeeding is not proof installing works
claude plugin uninstall <name>@mort-market --scope local
claude plugin marketplace remove mort-market --scope local
```

`--scope local` confines the registration to this directory; the JSON it leaves in `.claude/settings.local.json` is gitignored. Run test sessions with `AUTO_SHIP=0` while `auto-ship` is installed here, or its Stop hook will commit and push your work.

omp catalog end to end. Test from a **real clone with an isolated `HOME`**: `omp plugin marketplace add ./` reads the working tree in place, where submodules are checked out, so it hides the empty-submodule failure and leaves your real `~/.omp` modified. After pushing:

```bash
T=$(mktemp -d) && mkdir "$T/home" && cd "$T"
HOME="$T/home" omp plugin marketplace add mort-sh/mort-market
HOME="$T/home" omp plugin install <name>@mort-market            # every entry, incl. omp-tui
HOME="$T/home" omp plugin list
HOME="$T/home" omp plugin doctor              # 0 errors ("package_manifest: Not created yet" is expected)
HOME="$T/home" omp render-system              # skills listed; extension tools (factory_*, worktrunk) present
rm -rf "$T"
```

omp only accepts `https://`, `git@`, `ssh://`, GitHub `owner/repo`, or local paths as marketplace sources (not `file://`). To test an unpushed commit, `git clone --bare` a snapshot commit to `$T/mm.git` and put a `git` wrapper first on `PATH` that rewrites a placeholder `https://` URL to `file://$T/mm.git` before exec'ing the real git.

## Constraints that shape the layout

**Plugins are copied to a cache on install.** Nothing in `plugins/<name>/` may reference a path outside its own directory — `../shared/` won't exist on a user's machine. Bundle what a plugin needs inside it and reach it via `${CLAUDE_PLUGIN_ROOT}`, which Claude Code and omp both substitute in skill and command bodies and MCP config (Claude also in hook config; omp not in agents or the bash environment). `${OMP_PLUGIN_ROOT}` works under omp only.

This is why `identity-scrub`'s git hooks live at `plugins/identity-scrub/githooks/` rather than at the repo root. The repo installs its own hooks from that path — one copy, no drift.

**Claude hooks do not run under omp.** omp ignores `hooks/hooks.json`; the omp equivalent of a Stop hook is an extension (`package.json` → `"omp": {"extensions": [...]}`) handling `agent_end` (skip when `event.willContinue`). `auto-ship` ships both: `hooks/hooks.json` for Claude, `src/extension.ts` for omp, sharing `scripts/ship.sh`. omp also does not execute Claude's `` !`cmd` `` inline-shell lines in commands, so commands spell out the commands to run instead.

**Versions gate updates.** A plugin pinned to a `version` string only reaches users when that string changes. `version` in `plugin.json` (or the extension's `package.json`) wins over the catalog entry, but all are set here — keep `plugin.json`, `package.json`, **both** catalogs in sync, and bump on every user-visible change.

**Skill descriptions are the dispatch mechanism.** The `description` frontmatter is what the agent matches against a task to decide whether to load the skill. Write it as trigger conditions ("use when the user wants to…"), not as a summary of contents.

## Git hooks in this repo

`core.hooksPath` is per-clone local config that git never sets on its own. In a fresh clone:

```bash
./plugins/identity-scrub/githooks/install.sh
```

The pre-push hook rewrites any commit identity outside the allowlist in `githooks/identity-scrub.conf`, then **aborts the push on purpose** (exit 2) because the commits git was about to send no longer exist under those SHAs. That is not a failure — re-run the push, with `--force-with-lease` if those commits were already on the remote.

Never add `Co-Authored-By` trailers. The hook rewrites author and committer fields but does not touch commit messages, so a trailer would survive and produce a co-author badge on GitHub.

## Adding a plugin

In-repo plugin:

1. `plugins/<name>/.claude-plugin/plugin.json` — `name` is the only required field; set `version` too.
2. Content: `skills/<skill>/SKILL.md` (with `name` and `description` frontmatter), `commands/`, and for omp extensions a `package.json` with `omp.extensions`.
3. An entry in `.omp-plugin/marketplace.json` with `"source": "./plugins/<name>"`, and in `.claude-plugin/marketplace.json` too if it works under Claude Code.

Extension repo as a submodule:

1. `git submodule add -b main https://github.com/mort-sh/<repo> plugins/<repo>` (the GitHub URL, never a local path).
2. A `github` / `git-subdir` entry in `.omp-plugin/marketplace.json` pinned to that submodule commit.

Standalone skill: add `skills/omp-tui/<skill>/SKILL.md` for omp extension-UI skills. A new, harness-portable bundle goes in `skills/<bundle>/` with a `source: "./"` entry in both catalogs (Claude copy with `"strict": false`, bodies using `${CLAUDE_PLUGIN_ROOT}`); an omp-only bundle goes in the omp catalog only.

Then verify (above), commit, and push — the user wants changes to this repo pushed automatically.

Plugins can also ship agents, hooks, MCP servers, and LSP servers; see the [plugins reference](https://code.claude.com/docs/en/plugins-reference).
