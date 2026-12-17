<p align="center">
  <img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/logos/SOLID/SOLID_MORT_2.png" alt="Mort sigil" width="140">
</p>

<h1 align="center">mort-mart for omp</h1>

<p align="center">
  A plugin and skills marketplace for <a href="https://omp.sh">omp</a> (oh-my-pi), with a smaller catalog of the same
  plugins for <a href="https://code.claude.com/docs/en/plugin-marketplaces">Claude Code</a>.
</p>

<p align="center">
  <img src="docs/images/catalog.svg" alt="A shell running omp plugin marketplace add mort-sh/mort-mart, which prints Added marketplace, then omp plugin discover listing seven entries in cyan with their versions and descriptions: identity-scrub@1.0.0, omp-sidebar-extension@0.5.0, omp-worktrunk-extension@0.2.2, omp-software-factory@0.6.3, omp-portkey-integration@0.1.1, omp-graphify@0.1.0 and omp-tui@0.1.0" width="809">
</p>

This is a catalog, not an application: there is nothing to build or run. omp reads `.omp-plugin/marketplace.json`,
which lists seven entries; Claude Code reads `.claude-plugin/marketplace.json`, which lists the one that works there
too. Every entry is installed with `<name>@mort-mart`:

| Entry | What it does |
|---|---|
| **`identity-scrub`** | Git hooks that keep every commit's author and committer on an allowlist: `pre-push` rewrites the ones that are not and aborts the push, `post-merge` only warns. omp and Claude Code. |
| **`omp-sidebar-extension`** | An IDE-style file tree in a terminal split pane that follows what the agent reads and writes. omp only. |
| **`omp-worktrunk-extension`** | Git worktree management inside omp through worktrunk (`wt` / `git-wt`): a widget, a `worktrunk` tool and `/wt-manage`, `/wt-ui`. omp only. |
| **`omp-software-factory`** | Makes Beads (`bd`) the backbone of a session: claim a task before editing, close it when done, at three enforcement levels (`off`, `nudge`, `strict`). omp only. |
| **`omp-portkey-integration`** | Portkey's per-model prices for the models reached through a Portkey AI gateway, so recorded costs, `/stats` and model lists show what each request costs. omp only. |
| **`omp-graphify`** | Code graph lookups through `code_graph`, suggestions when searches miss, and background graph updates. omp only. |
| **`omp-tui`** | Nine skills for building omp extension UI: components, chrome, overlays, interactive input, theme, tool rendering, previews and recipes. omp only. |

<p align="center">
  <img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/Icons/icon_med@0.25x.png" alt="" width="24">
</p>

## Install

Requires omp 19 (the extensions declare `@oh-my-pi/pi-coding-agent` `^19`) or Claude Code, and `git`.

```bash
omp plugin marketplace add mort-sh/mort-mart
omp plugin install identity-scrub@mort-mart
```

`marketplace add` clones this repository into `~/.omp/plugins/cache/marketplaces/mort-mart` and records it in
`~/.omp/marketplaces.json`; `install` copies the entry into `~/.omp/plugins/cache/plugins/` and runs
`bun install --production` there when the entry declares dependencies. `omp plugin install --dry-run <name>@mort-mart`
previews an install, and `omp plugin discover` lists every entry with its version.

In Claude Code:

```text
/plugin marketplace add mort-sh/mort-mart
/plugin install identity-scrub@mort-mart
```

Claude Code offers `identity-scrub` only.

### Updating

omp updates mort-mart plugins itself. With this setting, each start refreshes a catalog older than a day and
installs any new versions:

```bash
omp config set marketplace.autoUpdate auto
```

The default, `notify`, only writes to the debug log. To update by hand, refresh the catalog and then upgrade:

```bash
omp plugin marketplace update mort-mart
omp plugin upgrade --dry-run   # preview
omp plugin upgrade
```

Inside omp the same steps are `/marketplace update mort-mart` and `/marketplace upgrade`. `omp plugin upgrade` reads
the catalog omp already has, so run `marketplace update` first or it will not see a release from today.

If you added this catalog when it was called mort-market, `marketplace update` stops with "Marketplace catalog name
changed". Move to the new name once, reinstalling each plugin you use:

```bash
omp plugin uninstall omp-sidebar-extension@mort-market   # repeat for each installed plugin
omp plugin marketplace remove mort-market
omp plugin marketplace add mort-sh/mort-mart
omp plugin install omp-sidebar-extension@mort-mart        # repeat for each
```

Uninstall first: omp refuses to install a plugin whose package is still installed from the old catalog. Extension
settings in `~/.omp` are kept.

<p align="center">
  <img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/Icons/icon_med@0.25x.png" alt="" width="24">
</p>

## The in-repo plugins

`identity-scrub` and the `omp-tui` bundle live in this repository, so they install from the marketplace clone without
any further download:

<p align="center">
  <img src="docs/images/install.svg" alt="omp plugin install for identity-scrub and omp-tui, each answered in green with Installed and its version (1.0.0, 0.1.0), then omp plugin list showing the two as name@mort-mart with (user)" width="809">
</p>

`identity-scrub` ships its hooks in `githooks/` and the `identity-scrub` skill that installs, runs and unwinds them.
The allowlist is `githooks/identity-scrub.conf`; `install.sh` points `core.hooksPath` at the payload. After a rewrite
`pre-push` exits 2 on purpose, because the commits git was about to send no longer exist: push again, with
`--force-with-lease` if they were already on the remote.

<p align="center">
  <img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/Icons/icon_med@0.25x.png" alt="" width="24">
</p>

## The omp extensions

The five extensions are separate repositories. The omp catalog installs each one from GitHub at a pinned commit:

| Entry | Source | Commit |
|---|---|---|
| `omp-sidebar-extension` | `github`, `mort-sh/omp-sidebar-extension` | `ac8e045` |
| `omp-worktrunk-extension` | `github`, `mort-sh/omp-worktrunk-extension` | `1a75b40` |
| `omp-software-factory` | `git-subdir`, `mort-sh/omp-software-factory`, path `plugins/omp-software-factory` | `cc5fa5f` |
| `omp-portkey-integration` | `github`, `mort-sh/omp-portkey-integration` | `5e30639` |
| `omp-graphify` | `github`, `mort-sh/omp-graphify` | `87b65d3` |

omp clones the repository, checks out that commit and copies the plugin; each extension loads through the
`omp.extensions` entry in its `package.json`. In a session they show up as the `/filetree` and `/filetree-config`
commands, `/wt-manage`, `/wt-ui` and the `worktrunk` tool, and `/factory` with the `factory_claim`, `factory_close`,
`factory_discover` and `factory_status` tools. `omp-portkey-integration` adds nothing of its own and corrects the
prices omp records and lists for Portkey-routed models. `omp-graphify` adds `/graphify` and offers `code_graph` when
the project has a graph. Each repository's README covers its own use:
[omp-sidebar-extension](https://github.com/mort-sh/omp-sidebar-extension),
[omp-worktrunk-extension](https://github.com/mort-sh/omp-worktrunk-extension),
[omp-software-factory](https://github.com/mort-sh/omp-software-factory),
[omp-portkey-integration](https://github.com/mort-sh/omp-portkey-integration),
[omp-graphify](https://github.com/mort-sh/omp-graphify).

Install `omp-graphify` with `omp plugin install omp-graphify@mort-mart`. The extension does not bundle the
[graphify CLI](https://github.com/Graphify-Labs/graphify): install it with `uv tool install graphifyy` or
`pipx install graphifyy`, then run `/graphify init` in your project to build its graph.

Each pin is an extension's newest release: a `vX.Y.Z` tag with a GitHub release, made by that repository's release
job. The **Sync releases** workflow here (`scripts/sync-releases.ts`) checks every hour, and is started by each release
job, and moves the catalog `sha` and `version`, the submodule, the row above and the pictures to a new release.

This repository also holds them as git submodules under `plugins/`, recorded at the same commits. The submodules are
for working on the extensions next to the catalog; they are not what gets installed.

<p align="center">
  <img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/Icons/icon_med@0.25x.png" alt="" width="24">
</p>

## The `omp-tui` skills bundle

`omp-tui` is a skills bundle: its catalog entry has `"source": "./"` and `"skills": ["./skills/omp-tui"]`, so omp
installs the repository tree and loads only the skills in `skills/omp-tui/<skill>/SKILL.md`. After installing it, the
nine skills appear in the system prompt next to the plugins' own skills:

<p align="center">
  <img src="docs/images/skills.svg" alt="omp render-system filtered to skill lines: identity-scrub and the nine omp-tui skills omp-tui, omp-tui-chrome, omp-tui-components, omp-tui-interactive, omp-tui-overlays, omp-tui-preview, omp-tui-recipes, omp-tui-theme and omp-tui-tool-rendering, each with the start of its description" width="809">
</p>

| Skill | Use when |
|---|---|
| `omp-tui` | Starting any omp extension UI: routes to the other eight. |
| `omp-tui-components` | Text, boxes, tables, tabs, trees, progress bars, layout and scroll views. |
| `omp-tui-chrome` | Status-line widgets, footers, headers, notices and other persistent UI. |
| `omp-tui-overlays` | Dialogs, pickers, wizards and full-screen overlays (`ctx.ui.custom`). |
| `omp-tui-interactive` | Input, editors, select lists, settings lists, forms and key handling. |
| `omp-tui-theme` | Theme colour tokens, glyphs, width-safe alignment and hyperlinks. |
| `omp-tui-tool-rendering` | `renderCall` / `renderResult` for tool calls and custom messages. |
| `omp-tui-preview` | Rendering, linting and snapshot-testing components without starting omp. |
| `omp-tui-recipes` | Copy-ready templates and a project skeleton for whole extensions. |

The skill bodies refer to their own files as `${OMP_PLUGIN_ROOT}/skills/omp-tui/...`.

<p align="center">
  <img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/Icons/icon_med@0.25x.png" alt="" width="24">
</p>

## What it will not do

**It does not install from the submodules.** omp clones a marketplace with `git clone --depth 1` and no
`--recurse-submodules`, so `plugins/omp-*` are empty in the clone; a `"./plugins/<submodule>"` source would install
an empty plugin without an error. The extension entries are pinned GitHub sources instead, and updating an extension
means moving the submodule and the catalog `sha` together.

**There is no `omp-tui` for Claude Code.** The skills teach omp's extension API and use `${OMP_PLUGIN_ROOT}`, which
Claude Code does not substitute, so the bundle is only in the omp catalog. The omp extensions are TypeScript
extensions for omp and are not in the Claude catalog either.

**Plugins cannot reach outside their folder.** Installing copies each plugin into a cache, so nothing in
`plugins/<name>/` refers to a path above it; plugins reach their own files through `${CLAUDE_PLUGIN_ROOT}`, which omp
substitutes too.

<p align="center">
  <img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/Icons/icon_med@0.25x.png" alt="" width="24">
</p>

## Development

After cloning, fetch the extension repositories and enable this repository's own `identity-scrub` hooks:

```bash
git submodule update --init                          # the extension repositories under plugins/
./plugins/identity-scrub/githooks/install.sh         # core.hooksPath for this clone
scripts/check-pins.sh                                # catalog shas match the submodules; root stays clean
claude plugin validate ./plugins/<name> --strict     # each Claude plugin
bun scripts/screenshots.ts                           # regenerate docs/images/*.svg (--check compares instead)
bun test scripts                                     # tests of the release sync
bun scripts/sync-releases.ts --dry-run               # which extension releases the catalog does not pin yet
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the conventions for commits and pull requests and how extension releases reach the
catalog.

`scripts/check-pins.sh` fails when a catalog `sha` differs from the commit its submodule is recorded at, when a
`git-subdir` path is missing at that commit, when a submodule entry uses a `./` source, or when the repository root
gains `package.json`, `hooks/`, `agents/`, `commands/`, `tools/`, `rules/` or `prompts/` (the `omp-tui` bundle installs
the whole tree, so those would load as part of it):

<table>
<tr>
<td width="50%"><img src="docs/images/pins-ok.svg" alt="scripts/check-pins.sh in mort-mart printing check-pins: ok"></td>
<td width="50%"><img src="docs/images/pins-drift.svg" alt="The same check after the sidebar's catalog sha was changed to 4db481e: it reports catalog sha 4db481e… != submodule plugins/omp-sidebar-extension at 1991b54… and 1 problem(s) on a red background"></td>
</tr>
<tr>
<td align="center">catalog and submodules agree</td>
<td align="center">the <code>omp-sidebar-extension</code> <code>sha</code> set to an older commit</td>
</tr>
</table>

```text
.omp-plugin/marketplace.json     the omp catalog: seven entries
.claude-plugin/marketplace.json  the Claude Code catalog: identity-scrub
plugins/
  identity-scrub/                githooks/ payload and the identity-scrub skill
  omp-sidebar-extension/         submodule, mort-sh/omp-sidebar-extension
  omp-worktrunk-extension/       submodule, mort-sh/omp-worktrunk-extension
  omp-software-factory/          submodule, mort-sh/omp-software-factory (plugin in plugins/omp-software-factory)
  omp-portkey-integration/       submodule, mort-sh/omp-portkey-integration
  omp-graphify/                  submodule, mort-sh/omp-graphify
skills/omp-tui/                  the nine omp-tui skills
scripts/                         check-pins.sh, screenshots.ts, term-svg.ts, sync-releases.ts (+ its tests)
.github/                         CI, the Sync releases workflow, omp-version (the omp CI draws pictures with), templates
docs/images/                     generated README pictures (do not edit by hand)
```

There is no `package.json` at the root on purpose: `check-pins.sh` rejects one, because the `omp-tui` bundle would
install it. Test omp installs from a clone with an isolated `HOME`; `omp plugin marketplace add ./` reads the working
tree in place, where the submodules are checked out, and hides the empty-submodule failure.

The pictures in this README are not hand-drawn: `scripts/screenshots.ts` builds a fixture copy of this repository's
tracked files (with the submodules left empty, as a clone has them), runs the installed omp CLI and
`scripts/check-pins.sh` on it with an isolated `HOME` and colour forced on, and converts their output to SVG. `omp
plugin marketplace add mort-sh/mort-mart` runs for real, but a `git` wrapper first on `PATH` rewrites the GitHub
URL omp clones to a bare clone of that fixture, so the picture shows this working tree rather than what is pushed.
The script itself draws only the window frame, the shell prompt lines (`~/code $ <command>`, `~/code/mort-mart $
<command>`) and the error background behind the check-pins failure. Nothing reads the wall clock or the network, so
two runs give identical files.

Contributor and agent guidelines are in [CLAUDE.md](CLAUDE.md).

<p align="center">
  <a href="https://github.com/mort-sh"><img src="https://raw.githubusercontent.com/mort-sh/branding/refs/heads/main/Set/0.25x/mort-divider-horizontal-thin@0.25x.png" alt="m0rt.sh" width="150"></a>
</p>
