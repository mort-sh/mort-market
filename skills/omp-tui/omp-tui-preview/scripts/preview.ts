#!/usr/bin/env bun
/**
 * preview.ts <module> [options]  -- render an omp TUI component headlessly and verify it.
 *
 * <module> default-/named-exports one of:
 *   - a Component object            { render(width): string[] , handleInput? }
 *   - a factory                     (tui, theme[, keybindings, done]) => Component   (setWidget / custom())
 *   - a class                       new C(tui, theme, keybindings, done)
 *   - a lines function              (width, theme?) => string[]
 * Need data first? Write a 5-line adapter module that default-exports (width, theme) => string[].
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { ansiToHtml, stripAnsi } from "./lib/ansi.ts";
import { createEnv, type Env, type Frame, type Issue, type Kind, loadTarget, parseKeys, runMatrix, type SymbolPreset } from "./lib/harness.ts";
import { lintSource } from "./lib/lint-rules.ts";

const USAGE = `usage: bun preview.ts <module> [options]
  --export <name>        which export (default: "default", else the only component-like export)
  --kind auto|component|factory|lines|class   how to treat the export (default auto)
  --widths 120,80,40     terminal widths to render (default 120,80,40)
  --theme dark           dark | light | any omp theme name | path/to/theme.json | none (themeless path); comma list renders each
  --symbols unicode|nerd|ascii   symbol preset (default: theme's, i.e. unicode)
  --plain | --ansi       print stripped text (default) and/or raw ANSI rows; both flags = both
  --html out.html        also write a self-contained HTML report (all themes/widths/steps)
  --json                 machine-readable result on stdout (no frames)
  --keys "down*2,enter"  feed keys via handleInput and print the render after each step
                         (names: up down left right home end pageup pagedown enter tab shift+tab esc
                          backspace delete space ctrl+x alt+x text:abc wait:200 resize:60 x*N)
  --settle <ms>          wait after construct/input so timers/promises can resolve
  --rows <n>             fake terminal height (default 40)
  --color 256color       force 256-color theme mode (default truecolor)
  --tui-root <dir>       pi-tui package dir (default: module's node_modules, cwd, global bun install)
  --strict               warnings also fail (exit 1)
  --no-source-scan       skip the raw ANSI/hex/glyph scan of the module source
  --quiet                only print issues + summary (no frames)`;

interface Opts {
	module?: string;
	exportName?: string;
	kind: Kind;
	widths: number[];
	themes: string[];
	symbols?: SymbolPreset;
	plain: boolean;
	ansi: boolean;
	html?: string;
	json: boolean;
	keys?: string;
	settle: number;
	rows: number;
	color: "truecolor" | "256color";
	tuiRoot?: string;
	strict: boolean;
	sourceScan: boolean;
	quiet: boolean;
}

function parse(argv: string[]): Opts {
	const o: Opts = { kind: "auto", widths: [120, 80, 40], themes: ["dark"], plain: false, ansi: false, json: false, settle: 0, rows: 40, color: "truecolor", strict: false, sourceScan: true, quiet: false };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]!;
		const val = () => {
			const v = argv[++i];
			if (v === undefined) die(`${a} needs a value`);
			return v;
		};
		switch (a) {
			case "--export": o.exportName = val(); break;
			case "--kind": o.kind = val() as Kind; break;
			case "--widths": o.widths = val().split(",").map(Number); break;
			case "--theme": case "--themes": o.themes = val().split(","); break;
			case "--symbols": o.symbols = val() as SymbolPreset; break;
			case "--plain": o.plain = true; break;
			case "--ansi": o.ansi = true; break;
			case "--html": o.html = val(); break;
			case "--json": o.json = true; break;
			case "--keys": o.keys = val(); break;
			case "--settle": o.settle = Number(val()); break;
			case "--rows": o.rows = Number(val()); break;
			case "--color": o.color = val() as "256color"; break;
			case "--tui-root": o.tuiRoot = val(); break;
			case "--strict": o.strict = true; break;
			case "--no-source-scan": o.sourceScan = false; break;
			case "--quiet": o.quiet = true; break;
			case "-h": case "--help": console.log(USAGE); process.exit(0); break;
			default:
				if (a.startsWith("--")) die(`unknown flag ${a}`);
				else if (!o.module) o.module = a;
				else die(`unexpected argument ${a}`);
		}
	}
	if (!o.module) die("missing <module>");
	if (o.widths.some(w => !Number.isFinite(w) || w < 1)) die("--widths must be positive integers");
	if (!o.plain && !o.ansi) o.plain = true;
	if (o.symbols && !["unicode", "nerd", "ascii"].includes(o.symbols)) die("--symbols must be unicode|nerd|ascii");
	return o;
}

function die(msg: string): never {
	console.error(`preview: ${msg}\n\n${USAGE}`);
	process.exit(2);
}

const useColor = !process.env.NO_COLOR && !!process.stdout.isTTY;
const c = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const levelTag = (l: Issue["level"]) => (l === "fail" ? c("31;1", "FAIL") : l === "warn" ? c("33", "warn") : c("36", "info"));

function printFrame(env: Env, f: Frame, o: Opts): void {
	const vw = env.utils.visibleWidth;
	const head = `${f.label} | width ${f.width} | theme ${f.theme} | symbols ${f.preset} | ${f.rows.length} row${f.rows.length === 1 ? "" : "s"}${f.note ? ` | ${f.note}` : ""}`;
	console.log(c("1", `\n=== ${head} ===`));
	const overflowAt = new Set(f.issues.filter(i => i.code === "OVERFLOW").map(i => i.row));
	const bar = `${"-".repeat(f.width)}`;
	const show = (mode: "plain" | "ansi") => {
		if (o.plain && o.ansi) console.log(c("2", `--- ${mode} ---`));
		console.log(c("2", `    +${bar}+`));
		f.rows.forEach((row, i) => {
			const text = mode === "plain" ? stripAnsi(row) : row;
			const w = vw(row);
			const pad = " ".repeat(Math.max(0, f.width - w));
			const over = overflowAt.has(i + 1) ? c("31;1", `  <== OVERFLOW +${w - f.width}`) : "";
			console.log(`${String(i + 1).padStart(3)} |${text}${pad}${useColor && mode === "ansi" ? "\x1b[0m" : ""}|${over}`);
		});
		console.log(c("2", `    +${bar}+`));
	};
	if (f.rows.length === 0) console.log(c("2", "    (no rows)"));
	else {
		if (o.plain) show("plain");
		if (o.ansi) show("ansi");
	}
}

function buildHtml(env: Env, title: string, frames: Frame[], issues: Issue[], header: string, themeBg: Record<string, { bg: string; fg: string }>): string {
	const body = frames
		.map(f => {
			const t = themeBg[f.theme] ?? { bg: "#16181d", fg: "#d8dae0" };
			const over = new Set(f.issues.filter(i => i.code === "OVERFLOW").map(i => i.row));
			const rows = f.rows
				.map((r, i) => `<div class="row${over.has(i + 1) ? " over" : ""}"><span class="n">${i + 1}</span>${ansiToHtml(r) || "&nbsp;"}</div>`)
				.join("");
			const iss = f.issues.filter(i => i.level !== "info").map(i => `<li class="${i.level}"><b>${i.level}</b> ${i.code}: ${esc(i.message)}</li>`).join("");
			return `<section><h3>${esc(f.label)} <small>width ${f.width} &middot; ${esc(f.theme)} &middot; ${esc(f.preset)}${f.note ? ` &middot; ${esc(f.note)}` : ""}</small></h3>
<div class="term" style="width:${f.width}ch;background:${t.bg};color:${t.fg};--page-bg:${t.bg};--page-fg:${t.fg}">${rows || '<div class="row"><i>(no rows)</i></div>'}</div>${iss ? `<ul>${iss}</ul>` : ""}</section>`;
		})
		.join("\n");
	const fails = issues.filter(i => i.level === "fail").length;
	return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
<style>
:root{--bg:#0f1115;--fg:#d8dae0;--mut:#8a8f9c}
@media (prefers-color-scheme:light){:root{--bg:#f4f5f7;--fg:#1d2026;--mut:#5b6170}}
body{background:var(--bg);color:var(--fg);font:14px/1.4 system-ui,sans-serif;margin:0;padding:24px 16px}
h1{font-size:18px;margin:0 0 4px}.meta{color:var(--mut);margin-bottom:20px}
section{margin:0 0 28px}h3{font-size:14px;margin:0 0 6px}h3 small{color:var(--mut);font-weight:400}
.term{font:13px/1.35 ui-monospace,Menlo,Consolas,monospace;white-space:pre;border:1px solid #8884;border-radius:4px;padding:6px 0;overflow:visible}
.row{height:1.35em;position:relative;padding-left:0}.row .n{position:absolute;left:-3.2em;color:#8a8f9c;font-size:10px;width:2.4em;text-align:right}
.term{margin-left:3.4em}.over{outline:1px solid #e5484d;background:#e5484d33}
ul{margin:6px 0 0 3.4em;padding-left:18px;font-size:12px}li.fail{color:#e5484d}li.warn{color:#d9a400}
.banner{display:inline-block;padding:2px 8px;border-radius:4px;color:#fff;background:${fails ? "#e5484d" : "#2f9e63"}}
</style>
<h1>${esc(title)} <span class="banner">${fails ? `${fails} failure(s)` : "no failures"}</span></h1><div class="meta">${esc(header)}</div>
${body}`;
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function main() {
	const o = parse(process.argv.slice(2));
	const modulePath = path.resolve(o.module!);
	const env = await createEnv({ tuiRoot: o.tuiRoot, targetDir: path.dirname(modulePath), rows: o.rows });
	const header = `pi-tui ${env.root.version} (${env.root.via}: ${env.root.dir}) | bun ${Bun.version}`;

	let target: Awaited<ReturnType<typeof loadTarget>>;
	try {
		target = await loadTarget(modulePath, { exportName: o.exportName, kind: o.kind });
	} catch (e) {
		console.error(`preview: could not load ${o.module}\n${(e as Error).message}`);
		process.exit(2);
	}
	const keys = o.keys ? parseKeys(o.keys) : undefined;
	const result = await runMatrix(env, target.loaded, { widths: o.widths, themes: o.themes, preset: o.symbols, colorMode: o.color, keys, settle: o.settle });
	const issues: Issue[] = result.issues.slice();
	const hints = new Map<string, string>();

	// Source scan: theme purity (raw ANSI / hex / literal glyphs), reported as warnings.
	const sourceFindings = o.sourceScan && fs.existsSync(target.file) ? lintSource(target.file, fs.readFileSync(target.file, "utf8"), { groups: ["purity"] }) : [];
	for (const f of sourceFindings)
		{
		issues.push({ level: "warn", code: `SRC-${f.id}`, message: `${path.basename(f.file)}:${f.line}:${f.col} ${f.message}` });
		hints.set(`SRC-${f.id}`, f.hint);
	}

	// de-dup identical (code,message) issues that repeat across frames
	const seen = new Set<string>();
	const unique = issues.filter(i => {
		const k = `${i.level}|${i.code}|${i.message}|${i.width ?? ""}`;
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
	const fails = unique.filter(i => i.level === "fail");
	const warns = unique.filter(i => i.level === "warn");

	if (o.json) {
		console.log(JSON.stringify({ module: target.file, export: result.exportName, kind: result.kind, piTui: env.root.version, frames: result.frames.map(f => ({ ...f, plain: f.rows.map(stripAnsi) })), issues: unique, notes: result.notes }, null, 2));
	} else {
		console.log(c("1", `preview ${path.relative(process.cwd(), target.file) || target.file}  export=${result.exportName}  kind=${result.kind}`));
		console.log(c("2", header));
		if (!o.quiet) for (const f of result.frames) printFrame(env, f, o);
		for (const n of result.notes) console.log(c("2", `note: ${n}`));
		const shown = unique.filter(i => i.level !== "info" || o.quiet);
		if (shown.length) console.log("");
		for (const i of unique.filter(i => i.level !== "info")) console.log(`${levelTag(i.level)} ${i.code}${i.width ? ` @${i.width}` : ""}: ${i.message}`);
		for (const i of unique.filter(i => i.level === "info")) console.log(`${levelTag("info")} ${i.code}${i.width ? ` @${i.width}` : ""}: ${i.message}`);
		for (const [code, hint] of hints) console.log(c("2", `fix ${code}: ${hint}`));
		const verdict = fails.length ? c("31;1", "FAIL") : o.strict && warns.length ? c("33;1", "FAIL (--strict)") : c("32;1", "OK");
		console.log(`\npreview: ${result.frames.length} frame(s), ${fails.length} failure(s), ${warns.length} warning(s)  ${verdict}`);
	}

	if (o.html) {
		const bgs: Record<string, { bg: string; fg: string }> = {};
		for (const t of o.themes) {
			const th = env.makeTheme(t, o.symbols, o.color);
			bgs[t] = th?.isLight ? { bg: "#ffffff", fg: "#222222" } : { bg: "#16181d", fg: "#d8dae0" };
		}
		const html = buildHtml(env, `${path.basename(target.file)} (${result.exportName})`, result.frames, unique, header, bgs);
		fs.writeFileSync(path.resolve(o.html), html);
		if (!o.json) console.log(`html: wrote ${path.resolve(o.html)}`);
	}

	// Lingering timers/spinners in the component must not hang the CLI.
	process.exit(fails.length || (o.strict && warns.length) ? 1 : 0);
}

main().catch(e => {
	console.error(`preview: ${(e as Error).stack ?? e}`);
	process.exit(2);
});
