#!/usr/bin/env bun
/**
 * lint-widget.ts <file.ts...> [--json] [--strict] [--only ID,ID] [--skip ID,ID] [--rules] [--tui-root dir]
 *
 * Static checks for omp TUI widget source (KB 02-tui-conventions.md section 8 + verified pi-tui facts).
 * Exit 1 if any `error` (or any `warn` with --strict). Silence a false positive with
 * `// omp-lint-ignore W003` on the same/previous line, or `// omp-lint-disable W003` anywhere in the file.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { type Finding, lintSource, loadThemeTokens, RULES, type Severity } from "./lib/lint-rules.ts";
import { findTuiRoot } from "./lib/resolve.ts";

const USAGE = `usage: bun lint-widget.ts <file.ts...> [--json] [--strict] [--only IDS] [--skip IDS] [--no-color] [--tui-root DIR]
       bun lint-widget.ts --rules        list every rule with its fix hint`;

function parseArgs(argv: string[]) {
	const files: string[] = [];
	const o = { json: false, strict: false, rules: false, color: !process.env.NO_COLOR && process.stdout.isTTY, only: undefined as string[] | undefined, skip: [] as string[], tuiRoot: undefined as string | undefined };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]!;
		if (a === "--json") o.json = true;
		else if (a === "--strict") o.strict = true;
		else if (a === "--rules") o.rules = true;
		else if (a === "--no-color") o.color = false;
		else if (a === "--color") o.color = true;
		else if (a === "--only") o.only = argv[++i]!.split(",");
		else if (a === "--skip") o.skip = argv[++i]!.split(",");
		else if (a === "--tui-root") o.tuiRoot = argv[++i];
		else if (a === "-h" || a === "--help") {
			console.log(USAGE);
			process.exit(0);
		} else if (a.startsWith("--")) {
			console.error(`unknown flag ${a}\n${USAGE}`);
			process.exit(2);
		} else files.push(a);
	}
	return { files, o };
}

const { files, o } = parseArgs(process.argv.slice(2));

if (o.rules) {
	for (const r of RULES) console.log(`${r.id}  ${r.severity.padEnd(5)}  [${r.group}]  ${r.title}\n        fix: ${r.hint}`);
	process.exit(0);
}
if (files.length === 0) {
	console.error(USAGE);
	process.exit(2);
}

let tokens: ReturnType<typeof loadThemeTokens> = {};
try {
	tokens = loadThemeTokens(findTuiRoot({ explicit: o.tuiRoot, targetDir: path.dirname(path.resolve(files[0]!)) }).dir);
} catch {
	/* token validation (TP005) silently disabled when pi-tui is not installed */
}

const c = (code: string, s: string) => (o.color ? `\x1b[${code}m${s}\x1b[0m` : s);
const paint: Record<Severity, (s: string) => string> = {
	error: s => c("31;1", s),
	warn: s => c("33", s),
	info: s => c("36", s),
};

const all: Finding[] = [];
for (const f of files) {
	if (!fs.existsSync(f)) {
		console.error(`not found: ${f}`);
		process.exit(2);
	}
	const src = fs.readFileSync(f, "utf8");
	const found = lintSource(f, src, { themeTokens: tokens, only: o.only }).filter(x => !o.skip.includes(x.id));
	all.push(...found);
}

const count = (s: Severity) => all.filter(x => x.severity === s).length;
if (o.json) {
	console.log(JSON.stringify({ findings: all, errors: count("error"), warnings: count("warn"), infos: count("info") }, null, 2));
} else {
	let lastHint = "";
	for (const x of all) {
		console.log(`${x.file}:${x.line}:${x.col}  ${paint[x.severity](x.severity.padEnd(5))}  ${x.id}  ${x.message}`);
		if (x.hint !== lastHint) console.log(`        fix: ${x.hint}`);
		lastHint = x.hint;
	}
	const verdict = count("error") > 0 ? paint.error("FAIL") : o.strict && count("warn") > 0 ? paint.warn("FAIL (--strict)") : c("32;1", "OK");
	console.log(`${all.length === 0 ? "" : "\n"}lint: ${count("error")} error(s), ${count("warn")} warning(s), ${count("info")} info  ${verdict}  (${files.length} file${files.length === 1 ? "" : "s"})`);
}
process.exit(count("error") > 0 || (o.strict && count("warn") > 0) ? 1 : 0);
