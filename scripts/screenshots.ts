#!/usr/bin/env bun
// Regenerates the README pictures in docs/images/ (`bun scripts/screenshots.ts`); `--check` writes nothing and fails
// when a picture on disk differs from what the code draws now.
//
// Every picture comes from the real product: the script builds a fixture copy of this repository's tracked files (with
// the submodules left empty, as a clone has them), runs the installed omp CLI and scripts/check-pins.sh on it with an
// isolated HOME and colour forced on, and converts their output to SVG. `omp plugin marketplace add mort-sh/mort-market`
// runs for real, but a `git` wrapper first on PATH rewrites the GitHub URL omp clones to a bare clone of the fixture, so
// the clone it makes holds this working tree instead of what is pushed. The script itself draws only the window
// frame, the shell prompt lines (`~/code $ <command>`, `~/code/mort-market $ <command>`) and the error background behind the check-pins failure.
// Nothing reads the wall clock or the network, so two runs give identical files.
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
	ansiGrid,
	BASIC,
	blank,
	check,
	emptyGrid,
	expectColors,
	expectOnRow,
	FRAME,
	FULL_COLUMNS,
	type Grid,
	gridSvg,
	locate,
	once,
	type Panel,
	put,
	stack,
} from "./term-svg";

process.env.TZ = "UTC";

const REPO = join(import.meta.dir, "..");
const PAIR_COLUMNS = 60;

type Entry = { name: string; version: string; source: unknown };
const CATALOG: { plugins: Entry[] } = JSON.parse(readFileSync(join(REPO, ".omp-plugin/marketplace.json"), "utf8"));
const version = (name: string): string => {
	const entry = CATALOG.plugins.find(p => p.name === name);
	check(entry, `no catalog entry ${name}`);
	return entry.version;
};
/** Entries whose source is inside this repo: they install without the network. */
const LOCAL = CATALOG.plugins.filter(p => typeof p.source === "string").map(p => p.name);
const OMP_TUI_SKILLS = [
	"omp-tui",
	"omp-tui-chrome",
	"omp-tui-components",
	"omp-tui-interactive",
	"omp-tui-overlays",
	"omp-tui-preview",
	"omp-tui-recipes",
	"omp-tui-theme",
	"omp-tui-tool-rendering",
];

// ---------------------------------------------------------------------------------------------- fixture

const ROOT = mkdtempSync(join(tmpdir(), "mort-market-shots-"));
const FIXTURE = join(ROOT, "mort-market");
const BIN = join(ROOT, "bin");
const REAL_GIT = Bun.which("git");
check(REAL_GIT, "git not on PATH");

/** A run with no trace of this machine: isolated HOME, no git config, fixed locale and terminal, colour on. */
function run(argv: string[], cwd: string, cols = FULL_COLUMNS): { out: string; code: number } {
	const proc = Bun.spawnSync(argv, {
		cwd,
		env: {
			PATH: `${BIN}:${process.env.PATH ?? ""}`,
			HOME: join(ROOT, "home"),
			TZ: "UTC",
			LANG: "C",
			LC_ALL: "C",
			TERM: "xterm-256color",
			FORCE_COLOR: "1",
			COLUMNS: String(cols),
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_AUTHOR_NAME: "m0rt",
			GIT_AUTHOR_EMAIL: "mort@paradox.zone",
			GIT_COMMITTER_NAME: "m0rt",
			GIT_COMMITTER_EMAIL: "mort@paradox.zone",
		},
		stdout: "pipe",
		stderr: "pipe",
	});
	return { out: proc.stdout.toString() + proc.stderr.toString(), code: proc.exitCode ?? -1 };
}

/** This repo's tracked files from the working tree, the submodules as empty gitlinks (what a clone has). */
function fixture(): void {
	mkdirSync(join(ROOT, "home"), { recursive: true });
	mkdirSync(FIXTURE);
	run(["git", "init", "-q", "-b", "main"], FIXTURE);
	const index = run(["git", "ls-files", "-s"], REPO).out.trim().split("\n");
	for (const line of index) {
		const [meta, path] = line.split("\t") as [string, string];
		const [mode, sha] = meta.split(" ") as [string, string];
		if (mode === "160000") {
			mkdirSync(join(FIXTURE, path), { recursive: true });
			run(["git", "update-index", "--add", "--cacheinfo", `160000,${sha},${path}`], FIXTURE);
		} else if (existsSync(join(REPO, path))) {
			mkdirSync(dirname(join(FIXTURE, path)), { recursive: true });
			cpSync(join(REPO, path), join(FIXTURE, path));
		}
	}
	run(["git", "add", "-A"], FIXTURE);
	run(["git", "commit", "-q", "-m", "fixture"], FIXTURE);
	run(["git", "clone", "-q", "--bare", FIXTURE, join(ROOT, "mort-market.git")], ROOT);
	// omp clones GitHub `owner/repo` sources over https; point that URL at the bare fixture clone instead.
	mkdirSync(BIN);
	const wrapper = join(BIN, "git");
	writeFileSync(
		wrapper,
		`#!/bin/sh\nfor a; do shift; case "$a" in https://github.com/mort-sh/mort-market|https://github.com/mort-sh/mort-market.git) a="file://${ROOT}/mort-market.git";; esac; set -- "$@" "$a"; done\nexec ${REAL_GIT} "$@"\n`,
	);
	chmodSync(wrapper, 0o755);
}

// ---------------------------------------------------------------------------------------------- chrome

/** Stand-in for the user's shell prompt: the directory, `$` and the typed command. */
function promptLine(command: string, cols = FULL_COLUMNS, dir = "~/code"): Grid {
	const g = emptyGrid(cols, 1);
	put(g, 0, 0, dir, { fg: FRAME.dim });
	put(g, dir.length + 1, 0, "$", { fg: FRAME.accent });
	put(g, dir.length + 3, 0, command, { fg: FRAME.text });
	return g;
}

/** Command output as cells, without the trailing empty rows a final newline leaves. */
function output(text: string, cols = FULL_COLUMNS): Grid {
	const g = ansiGrid(text, { cols });
	while (g.length > 1 && (g.at(-1) ?? []).every(c => c.ch === " " && !c.bg)) g.pop();
	return g;
}

function pad(g: Grid, rows: number): Grid {
	const cols = g[0]?.length ?? 0;
	return [...g, ...Array.from({ length: rows - g.length }, () => Array.from({ length: cols }, blank))];
}

const omp = (...args: string[]): string => {
	const { out, code } = run(["omp", ...args], ROOT);
	check(code === 0, `omp ${args.join(" ")} failed:\n${out}`);
	return out;
};

// ---------------------------------------------------------------------------------------------- scenes

type Shot = { grid: Grid; panels?: Panel[] };

function hero(): Shot {
	const added = output(omp("plugin", "marketplace", "add", "mort-sh/mort-market"));
	once(added, "Added marketplace: mort-sh/mort-market");
	const listed = output(omp("plugin", "discover"));
	once(listed, "Available Plugins:");
	for (const p of CATALOG.plugins) {
		expectOnRow(listed, `${p.name}@`, `@${p.version}`);
		expectColors(listed, `${p.name}@`.slice(0, -1), [BASIC[6] as string], `${p.name} name colour`);
	}
	return {
		grid: [
			...stack(promptLine("omp plugin marketplace add mort-sh/mort-market"), added),
			...emptyGrid(FULL_COLUMNS, 1),
			...promptLine("omp plugin discover"),
			...listed,
		],
	};
}

function install(): Shot {
	let grid: Grid = [];
	for (const name of LOCAL) {
		const out = output(omp("plugin", "install", `${name}@mort-market`));
		once(out, `Installed ${name} from mort-market (${version(name)})`);
		grid = [...grid, ...promptLine(`omp plugin install ${name}@mort-market`), ...out];
	}
	const listed = output(omp("plugin", "list"));
	for (const name of LOCAL) once(listed, `${name}@mort-market (${version(name)})`);
	return { grid: [...grid, ...emptyGrid(FULL_COLUMNS, 1), ...promptLine("omp plugin list"), ...listed] };
}

function skills(): Shot {
	const command = "omp render-system | grep -E '^- (omp-tui|identity)' | cut -c1-80";
	const { out } = run(["bash", "-c", command], ROOT);
	const listed = output(out);
	for (const name of [...OMP_TUI_SKILLS, "identity-scrub"]) once(listed, `- ${name}:`);
	return { grid: stack(promptLine(command), listed) };
}

function pinsOk(): Shot {
	const { out, code } = run(["scripts/check-pins.sh"], FIXTURE, PAIR_COLUMNS);
	check(code === 0, `check-pins failed on the fixture:\n${out}`);
	const g = output(out, PAIR_COLUMNS);
	once(g, "check-pins: ok");
	return { grid: stack(promptLine("scripts/check-pins.sh", PAIR_COLUMNS, "~/code/mort-market"), g) };
}

const STALE_SHA = "4db481ee41f6b5a3002c79aaf2635db616e5b7b0";

function pinsDrift(): Shot {
	const file = join(FIXTURE, ".omp-plugin/marketplace.json");
	const original = readFileSync(file, "utf8");
	const catalog = JSON.parse(original);
	const sidebar = catalog.plugins.find((p: Entry) => p.name === "omp-sidebar-extension");
	sidebar.source.sha = STALE_SHA;
	writeFileSync(file, JSON.stringify(catalog, null, 2));
	const { out, code } = run(["scripts/check-pins.sh"], FIXTURE, PAIR_COLUMNS);
	writeFileSync(file, original);
	check(code === 1, "check-pins accepted a drifted sha");
	const g = output(out, PAIR_COLUMNS);
	check(locate(g, "catalog sha").length === 1, "drift message missing");
	once(g, "1 problem(s)");
	return {
		grid: stack(promptLine("scripts/check-pins.sh", PAIR_COLUMNS, "~/code/mort-market"), g),
		panels: [{ row: 1, rows: g.length, fill: FRAME.toolError }],
	};
}

// ---------------------------------------------------------------------------------------------- write or check

const outDir = join(REPO, "docs", "images");
const checkOnly = process.argv.includes("--check");
const stale: string[] = [];
const write = (name: string, title: string, shot: Shot): void => {
	const svg = gridSvg(title, shot.grid, { panels: shot.panels });
	const file = join(outDir, `${name}.svg`);
	if (checkOnly) {
		if (!existsSync(file) || readFileSync(file, "utf8") !== svg) stale.push(`docs/images/${name}.svg`);
	} else {
		writeFileSync(file, svg);
		console.log(`wrote docs/images/${name}.svg`);
	}
};

try {
	fixture();
	mkdirSync(outDir, { recursive: true });
	write("catalog", "zsh — ~/code", hero());
	write("install", "zsh — ~/code", install());
	write("skills", "zsh — ~/code", skills());
	const ok = pinsOk();
	const drift = pinsDrift();
	const rows = Math.max(ok.grid.length, drift.grid.length);
	write("pins-ok", "zsh — mort-market", { grid: pad(ok.grid, rows) });
	write("pins-drift", "zsh — mort-market", { grid: pad(drift.grid, rows), panels: drift.panels });
} finally {
	rmSync(ROOT, { recursive: true, force: true });
}
if (stale.length) {
	console.error(`out of date (run \`bun scripts/screenshots.ts\`): ${stale.join(", ")}`);
	process.exit(1);
}
