#!/usr/bin/env bun
/**
 * snapshot.ts -- stable text snapshots of rendered TUI components, for `bun test` and the CLI.
 *
 * CLI:   bun snapshot.ts <module> [--out file] [--update] [--check] [--export name] [--widths 80,40]
 *                        [--theme dark|none|...] [--symbols ascii|unicode|nerd] [--keys "down,enter"] [--ansi]
 *   default: create the snapshot if missing, else diff and exit 1 on mismatch. --update rewrites.
 *   --check: never writes; a missing snapshot is a failure.
 *
 * Library (import in tests; see ../examples/widget.test.ts):
 *   const h = await createTestHarness({ theme: "dark", symbols: "ascii" });
 *   const rows = await h.rows(createMyWidget(state), 60);   // plain text rows
 *   h.assertFits(rows, 60);                                   // visibleWidth <= width, one physical row each
 *   h.snapshot("snapshots/my-widget.snap", await h.frames(widget, [80, 40]));  // throws with a diff
 *
 * Defaults are chosen for STABILITY: theme "dark" + symbols "ascii" + ANSI stripped, so snapshots do not
 * change when a user switches theme/preset. Use { ansi: true } to also pin styling (escape bytes shown as ESC).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { stripAnsi } from "./lib/ansi.ts";
import {
	checkRows,
	createEnv,
	type Env,
	type Frame,
	type Kind,
	loadTarget,
	makeLoaded,
	parseKeys,
	runMatrix,
	type SymbolPreset,
} from "./lib/harness.ts";

// ---------------------------------------------------------------------------------------------
// Snapshot text
// ---------------------------------------------------------------------------------------------

export interface SnapshotMeta {
	exportName?: string;
	kind?: string;
	theme: string;
	symbols: string;
	ansi: boolean;
}

/** Row text with a leading `|` so trailing spaces survive editors and diffs. */
export function formatSnapshot(meta: SnapshotMeta, frames: Frame[]): string {
	const out = [
		"# omp-tui-preview snapshot v1",
		`# export=${meta.exportName ?? "-"} kind=${meta.kind ?? "-"} theme=${meta.theme} symbols=${meta.symbols} mode=${meta.ansi ? "ansi" : "plain"}`,
	];
	for (const f of frames) {
		out.push(`== width ${f.width} | ${f.label} | ${f.rows.length} row${f.rows.length === 1 ? "" : "s"}`);
		for (const row of f.rows) out.push(`|${meta.ansi ? row.replace(/\x1b/g, "<ESC>") : stripAnsi(row)}`);
	}
	return `${out.join("\n")}\n`;
}

/** Minimal line diff (LCS). Returns "" when equal. Lines: ` ` same, `-` expected only, `+` actual only. */
export function diffText(expected: string, actual: string, context = 2): string {
	if (expected === actual) return "";
	const a = expected.split("\n");
	const b = actual.split("\n");
	const n = a.length;
	const m = b.length;
	const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--) dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
	const ops: Array<[" " | "-" | "+", string]> = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (a[i] === b[j]) ops.push([" ", a[i++]!]), j++;
		else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) ops.push(["-", a[i++]!]);
		else ops.push(["+", b[j++]!]);
	}
	while (i < n) ops.push(["-", a[i++]!]);
	while (j < m) ops.push(["+", b[j++]!]);
	const keep = new Array<boolean>(ops.length).fill(false);
	ops.forEach(([k], idx) => {
		if (k !== " ") for (let d = -context; d <= context; d++) if (keep[idx + d] !== undefined) keep[idx + d] = true;
	});
	const lines: string[] = [];
	let skipped = false;
	ops.forEach(([k, text], idx) => {
		if (!keep[idx]) {
			if (!skipped) lines.push("  ...");
			skipped = true;
			return;
		}
		skipped = false;
		lines.push(`${k} ${text}`);
	});
	return lines.join("\n");
}

export type MatchStatus = "created" | "match" | "updated" | "mismatch" | "missing";

export function matchSnapshotFile(file: string, text: string, opts: { update?: boolean; create?: boolean } = {}): { status: MatchStatus; diff: string } {
	const abs = path.resolve(file);
	const exists = fs.existsSync(abs);
	const write = () => {
		fs.mkdirSync(path.dirname(abs), { recursive: true });
		fs.writeFileSync(abs, text);
	};
	if (!exists) {
		if (opts.create === false) return { status: "missing", diff: `snapshot ${abs} does not exist` };
		write();
		return { status: "created", diff: "" };
	}
	const expected = fs.readFileSync(abs, "utf8").replace(/\r\n/g, "\n");
	if (expected === text) return { status: "match", diff: "" };
	if (opts.update) {
		write();
		return { status: "updated", diff: diffText(expected, text) };
	}
	return { status: "mismatch", diff: diffText(expected, text) };
}

export const wantsUpdate = (): boolean =>
	process.env.UPDATE_SNAPSHOTS === "1" || process.argv.includes("--update-snapshots") || process.argv.includes("-u");

// ---------------------------------------------------------------------------------------------
// Test harness (library)
// ---------------------------------------------------------------------------------------------

export interface TestHarnessOptions {
	theme?: string;
	symbols?: SymbolPreset;
	tuiRoot?: string;
	/** Directory used to find the pi-tui that your component imports (default: cwd). */
	targetDir?: string;
	ansi?: boolean;
}

export interface TestHarness {
	env: Env;
	/** Render a Component / factory / class / `(width, theme?) => string[]` and return plain-text rows. */
	rows(value: unknown, width: number): Promise<string[]>;
	/** Same, with ANSI styling kept. */
	styledRows(value: unknown, width: number): Promise<string[]>;
	/** Render at several widths (+ optional key steps) and return frames for `snapshot()`. */
	frames(value: unknown, widths: number[], opts?: { keys?: string; theme?: string }): Promise<Frame[]>;
	/** Throws if any row is wider than `width`, not a string, or contains a newline. */
	assertFits(rows: readonly string[], width: number): void;
	/** Compare/create/update a snapshot file. Throws with a readable diff on mismatch. */
	snapshot(file: string, frames: Frame[]): { status: MatchStatus };
}

export async function createTestHarness(opts: TestHarnessOptions = {}): Promise<TestHarness> {
	const env = await createEnv({ tuiRoot: opts.tuiRoot, targetDir: opts.targetDir ?? process.cwd(), noReexec: true });
	const themeName = opts.theme ?? "dark";
	const preset: SymbolPreset = opts.symbols ?? "ascii";

	const run = async (value: unknown, widths: number[], extra: { keys?: string; theme?: string } = {}) => {
		const loaded = makeLoaded(value, (value as { name?: string })?.name || "value");
		const res = await runMatrix(env, loaded, {
			widths,
			themes: [extra.theme ?? themeName],
			preset,
			keys: extra.keys ? parseKeys(extra.keys) : undefined,
		});
		const fail = res.issues.find(i => i.level === "fail");
		if (fail) throw new Error(`${fail.code}: ${fail.message}`);
		return res;
	};

	return {
		env,
		async rows(value, width) {
			return (await run(value, [width])).frames[0]!.rows.map(stripAnsi);
		},
		async styledRows(value, width) {
			return (await run(value, [width])).frames[0]!.rows;
		},
		async frames(value, widths, extra) {
			const res = await run(value, widths, extra);
			return res.frames;
		},
		assertFits(rows, width) {
			const issues = checkRows(env, rows, width, preset).filter(i => i.level === "fail");
			if (issues.length) throw new Error(`rows do not fit width ${width}:\n  ${issues.map(i => `${i.code}: ${i.message}`).join("\n  ")}`);
		},
		snapshot(file, frames) {
			const text = formatSnapshot({ theme: themeName, symbols: preset, ansi: opts.ansi === true }, frames);
			const r = matchSnapshotFile(file, text, { update: wantsUpdate() });
			if (r.status === "mismatch") throw new Error(`snapshot mismatch: ${file}\n${r.diff}\n(re-run with UPDATE_SNAPSHOTS=1 or bun test -u to accept)`);
			return { status: r.status };
		},
	};
}

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------

const USAGE = `usage: bun snapshot.ts <module> [--out file] [--update] [--check] [--export name] [--kind k]
                       [--widths 80,40] [--theme dark] [--symbols ascii|unicode|nerd] [--keys "down,enter"] [--ansi]
  default out: <module dir>/__snapshots__/<module>.<export>.snap`;

async function cli() {
	const argv = process.argv.slice(2);
	let module: string | undefined;
	let out: string | undefined;
	let update = false;
	let check = false;
	let exportName: string | undefined;
	let kind: Kind = "auto";
	let widths = [80, 40];
	let theme = "dark";
	let symbols: SymbolPreset = "ascii";
	let keys: string | undefined;
	let ansi = false;
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]!;
		const v = () => argv[++i] ?? (console.error(`${a} needs a value\n${USAGE}`), process.exit(2));
		if (a === "--out") out = v();
		else if (a === "--update" || a === "-u") update = true;
		else if (a === "--check") check = true;
		else if (a === "--export") exportName = v();
		else if (a === "--kind") kind = v() as Kind;
		else if (a === "--widths") widths = v().split(",").map(Number);
		else if (a === "--theme") theme = v();
		else if (a === "--symbols") symbols = v() as SymbolPreset;
		else if (a === "--keys") keys = v();
		else if (a === "--ansi") ansi = true;
		else if (a === "-h" || a === "--help") (console.log(USAGE), process.exit(0));
		else if (a.startsWith("--")) (console.error(`unknown flag ${a}\n${USAGE}`), process.exit(2));
		else module = a;
	}
	if (!module) (console.error(USAGE), process.exit(2));
	const abs = path.resolve(module);
	const env = await createEnv({ targetDir: path.dirname(abs) });
	const { loaded } = await loadTarget(abs, { exportName, kind });
	const res = await runMatrix(env, loaded, { widths, themes: [theme], preset: symbols, keys: keys ? parseKeys(keys) : undefined });
	const fails = res.issues.filter(i => i.level === "fail");
	if (fails.length) {
		for (const f of fails) console.error(`FAIL ${f.code}${f.width ? ` @${f.width}` : ""}: ${f.message}`);
		console.error("snapshot: refusing to snapshot a component with render failures");
		process.exit(1);
	}
	const text = formatSnapshot({ exportName: loaded.exportName, kind: loaded.kind, theme, symbols, ansi }, res.frames);
	const file = out ?? path.join(path.dirname(abs), "__snapshots__", `${path.basename(abs).replace(/\.[tj]sx?$/, "")}.${loaded.exportName}.snap`);
	const r = matchSnapshotFile(file, text, { update, create: !check });
	switch (r.status) {
		case "created": console.log(`snapshot: created ${file}`); break;
		case "match": console.log(`snapshot: OK (matches ${file})`); break;
		case "updated": console.log(`snapshot: updated ${file}\n${r.diff}`); break;
		case "missing": console.error(`snapshot: FAIL ${r.diff}`); process.exit(1); break;
		case "mismatch":
			console.error(`snapshot: FAIL mismatch against ${file}\n${r.diff}\n(use --update to accept)`);
			process.exit(1);
	}
	process.exit(0);
}

if (import.meta.main) {
	cli().catch(e => {
		console.error(`snapshot: ${(e as Error).stack ?? e}`);
		process.exit(2);
	});
}
