#!/usr/bin/env bun
/**
 * scaffold-widget.ts <name> [--kind widget|overlay|tool-renderer|picker] [--dir <out dir>] [--force]
 *
 * Writes a polished, typechecking starter (pure renderXLines(state, width, paint) + Paint with a
 * themeless fallback + Component + factory + extension wiring + preview fixtures) from assets/*.tpl.
 * The file is immediately previewable:  bun preview.ts <out>.ts   and lintable: bun lint-widget.ts <out>.ts
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { lintSource, loadThemeTokens } from "./lib/lint-rules.ts";
import { findTuiRoot } from "./lib/resolve.ts";

const SKILL_DIR = path.resolve(import.meta.dir, "..");
const KINDS = ["widget", "overlay", "tool-renderer", "picker"] as const;
type Kind = (typeof KINDS)[number];

const USAGE = `usage: bun scaffold-widget.ts <name> [--kind ${KINDS.join("|")}] [--dir <out dir>] [--force] [--stdout]
  widget         status block for ctx.ui.setWidget (detail levels off|minimal|compact|full, empty state)
  overlay        keyboard modal via ctx.ui.custom({ overlay: true }) with choices + done()
  tool-renderer  renderCall/renderResult for registerTool (collapsed/expanded/partial/error)
  picker         filterable SelectList in a bordered overlay`;

function words(name: string): string[] {
	return name
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean)
		.map(w => w.toLowerCase());
}

function main() {
	const argv = process.argv.slice(2);
	let name: string | undefined;
	let kind: Kind = "widget";
	let dir = process.cwd();
	let force = false;
	let stdout = false;
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]!;
		if (a === "--kind") kind = argv[++i] as Kind;
		else if (a === "--dir") dir = path.resolve(argv[++i]!);
		else if (a === "--force") force = true;
		else if (a === "--stdout") stdout = true;
		else if (a === "-h" || a === "--help") (console.log(USAGE), process.exit(0));
		else if (a.startsWith("--")) (console.error(`unknown flag ${a}\n${USAGE}`), process.exit(2));
		else name = a;
	}
	if (!name) (console.error(USAGE), process.exit(2));
	if (!KINDS.includes(kind)) (console.error(`unknown --kind "${kind}"\n${USAGE}`), process.exit(2));
	const ws = words(name);
	if (ws.length === 0 || !/^[a-z]/.test(ws[0]!)) (console.error(`name must start with a letter: "${name}"`), process.exit(2));

	const pascal = ws.map(w => w[0]!.toUpperCase() + w.slice(1)).join("");
	const camel = pascal[0]!.toLowerCase() + pascal.slice(1);
	const kebab = ws.join("-");
	const fileBase = kind === "widget" ? kebab : `${kebab}-${kind === "tool-renderer" ? "tool" : kind}`;
	const outFile = `${fileBase}.ts`;
	const outPath = path.join(dir, outFile);

	const read = (f: string) => fs.readFileSync(path.join(SKILL_DIR, "assets", f), "utf8");
	let text = read(`${kind}.ts.tpl`).replace("{{PAINT}}", () => read("paint.part.ts").trimEnd());
	const vars: Record<string, string> = {
		Name: pascal,
		name: camel,
		kebab,
		KEY: kebab,
		file: outFile,
		SKILL: SKILL_DIR.replace(/\\/g, "/"),
	};
	text = text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => vars[k] ?? m);
	const leftover = text.match(/\{\{\w+\}\}/);
	if (leftover) throw new Error(`unresolved placeholder ${leftover[0]} in ${kind}.ts.tpl`);

	if (stdout) {
		process.stdout.write(text);
		return;
	}
	if (fs.existsSync(outPath) && !force) {
		console.error(`refusing to overwrite ${outPath} (use --force)`);
		process.exit(1);
	}
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(outPath, text);
	console.log(`wrote ${outPath}  (${text.split("\n").length} lines, kind=${kind})`);

	// Immediate self-lint so a broken template can never ship silently.
	let tokens = {};
	try {
		tokens = loadThemeTokens(findTuiRoot({ targetDir: dir }).dir);
	} catch {}
	const findings = lintSource(outPath, text, { themeTokens: tokens }).filter(f => f.severity !== "info");
	console.log(findings.length === 0 ? "lint: clean" : `lint: ${findings.length} finding(s): ${findings.map(f => f.id).join(", ")}`);

	const s = SKILL_DIR.replace(/\\/g, "/");
	console.log(`
next:
  bun ${s}/scripts/preview.ts ${outFile} --widths 100,60,36          # look at it; non-zero exit on overflow
  bun ${s}/scripts/preview.ts ${outFile} --symbols ascii --theme light --html /tmp/${kebab}.html
  bun ${s}/scripts/lint-widget.ts ${outFile}
  then wire it: package.json "omp.extensions" -> your entry, which does  import register${pascal} from "./${fileBase}"`);
}

main();
