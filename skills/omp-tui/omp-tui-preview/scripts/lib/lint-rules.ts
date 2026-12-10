/**
 * Static checks for omp TUI widget source, derived from the UX checklist in
 * omp-extension-kb/02-tui-conventions.md section 8 plus pi-tui facts verified against 18.12.2.
 * Regex/lexer-light on purpose: fast, dependency-free, and wrong in predictable ways (see
 * `// omp-lint-ignore ID` below to silence a false positive).
 */
import * as fs from "node:fs";
import * as path from "node:path";

export type Severity = "error" | "warn" | "info";
export type Group = "purity" | "width" | "fallback" | "state" | "io" | "input";

export interface Finding {
	id: string;
	severity: Severity;
	group: Group;
	file: string;
	line: number;
	col: number;
	message: string;
	hint: string;
}

export interface Ctx {
	file: string;
	src: string;
	/** Comments blanked; strings kept. Same offsets as `src`. */
	code: string;
	/** Comments AND string/template/regex contents blanked. Same offsets as `src`. */
	bare: string;
	themeColors?: Set<string>;
	themeBgs?: Set<string>;
	/** Functions/methods named render* : name, offsets of body in `bare`. */
	renderBodies: Array<{ name: string; start: number; end: number }>;
}

export interface Rule {
	id: string;
	severity: Severity;
	group: Group;
	title: string;
	hint: string;
	check(ctx: Ctx, emit: (offset: number, message?: string) => void): void;
}

// ---------------------------------------------------------------------------------------------
// Lexing helpers
// ---------------------------------------------------------------------------------------------

/**
 * Blank comments (`code`) and additionally string/template TEXT/regex bodies (`bare`), keeping
 * offsets and newlines. Code inside template `${...}` expressions is preserved in both.
 */
export function mask(src: string): { code: string; bare: string } {
	const code = src.split("");
	const bare = src.split("");
	const blank = (arr: string[], from: number, to: number) => {
		for (let k = from; k < to; k++) if (arr[k] !== "\n" && arr[k] !== "\r") arr[k] = " ";
	};
	const n = src.length;
	let i = 0;
	let prevSig = "";
	let depth = 0;
	const tplStack: number[] = []; // brace depth at which each open `${` started

	/** Scan template text from `i` until closing backtick or `${`. */
	const templateText = (): void => {
		const start = i;
		while (i < n) {
			const ch = src[i]!;
			if (ch === "\\") {
				i += 2;
				continue;
			}
			if (ch === "`") {
				blank(bare, start, i);
				i++;
				prevSig = "`";
				return;
			}
			if (ch === "$" && src[i + 1] === "{") {
				blank(bare, start, i);
				i += 2;
				tplStack.push(depth);
				depth++;
				prevSig = "{";
				return;
			}
			i++;
		}
		blank(bare, start, n);
	};

	while (i < n) {
		const c = src[i]!;
		const d = src[i + 1];
		if (c === "/" && d === "/") {
			let j = i;
			while (j < n && src[j] !== "\n") j++;
			blank(code, i, j);
			blank(bare, i, j);
			i = j;
			continue;
		}
		if (c === "/" && d === "*") {
			let j = src.indexOf("*/", i + 2);
			j = j < 0 ? n : j + 2;
			blank(code, i, j);
			blank(bare, i, j);
			i = j;
			continue;
		}
		if (c === '"' || c === "'") {
			let j = i + 1;
			while (j < n && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
			blank(bare, i + 1, j);
			i = j + 1;
			prevSig = c;
			continue;
		}
		if (c === "`") {
			i++;
			templateText();
			continue;
		}
		if (c === "{") depth++;
		else if (c === "}") {
			depth--;
			if (tplStack.length > 0 && tplStack[tplStack.length - 1] === depth) {
				tplStack.pop();
				i++;
				templateText();
				continue;
			}
		}
		if (c === "/" && (prevSig === "" || "(,=:[!&|?{};".includes(prevSig))) {
			// regex literal
			let j = i + 1;
			let inClass = false;
			while (j < n && src[j] !== "\n") {
				if (src[j] === "\\") {
					j += 2;
					continue;
				}
				if (src[j] === "[") inClass = true;
				else if (src[j] === "]") inClass = false;
				else if (src[j] === "/" && !inClass) break;
				j++;
			}
			if (src[j] === "/") {
				blank(bare, i + 1, j);
				i = j + 1;
				prevSig = "/";
				continue;
			}
		}
		if (!/\s/.test(c)) prevSig = c;
		i++;
	}
	return { code: code.join(""), bare: bare.join("") };
}

function lineCol(src: string, offset: number): { line: number; col: number } {
	let line = 1;
	let last = -1;
	for (let i = 0; i < offset; i++) {
		if (src.charCodeAt(i) === 10) {
			line++;
			last = i;
		}
	}
	return { line, col: offset - last };
}

function matchBrace(bare: string, openIdx: number): number {
	let depth = 0;
	for (let i = openIdx; i < bare.length; i++) {
		const ch = bare[i];
		if (ch === "{") depth++;
		else if (ch === "}") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return bare.length;
}

function findRenderBodies(bare: string): Ctx["renderBodies"] {
	const out: Ctx["renderBodies"] = [];
	// method / function / arrow-const named render*  ... { body }
	const re =
		/(?:\bfunction\s+(render\w*)|\b(?:const|let)\s+(render\w*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\b[^(]*)?|(?:^|[\s;{}])(?:async\s+)?(render\w*)(?=\s*[(<]))/g;
	for (const m of bare.matchAll(re)) {
		const name = m[1] ?? m[2] ?? m[3] ?? "render";
		let i = (m.index ?? 0) + m[0].length;
		// skip parameter list (balanced parens) if present
		while (i < bare.length && /\s/.test(bare[i]!)) i++;
		if (bare[i] === "<") {
			let depth = 0;
			for (; i < bare.length; i++) {
				if (bare[i] === "<") depth++;
				else if (bare[i] === ">" && --depth === 0) {
					i++;
					break;
				}
			}
			while (i < bare.length && /\s/.test(bare[i]!)) i++;
		}
		if (bare[i] !== "(") continue;
		let depth = 0;
		for (; i < bare.length; i++) {
			if (bare[i] === "(") depth++;
			else if (bare[i] === ")" && --depth === 0) {
				i++;
				break;
			}
		}
		// find the opening brace of the body (skip return type / arrow)
		let j = i;
		let paren = 0;
		let bodyOpen = -1;
		for (; j < bare.length && j < i + 400; j++) {
			const ch = bare[j]!;
			if (ch === "(" || ch === "<" || ch === "[") paren++;
			else if (ch === ")" || ch === ">" || ch === "]") {
				if (ch === ">" && bare[j - 1] === "=") continue; // arrow
				paren--;
			} else if (ch === "{" && paren <= 0) {
				// return type object literal `: { a: string }` is rare; accept first top-level brace
				bodyOpen = j;
				break;
			} else if (ch === ";" && paren <= 0) break;
		}
		if (bodyOpen < 0) continue;
		out.push({ name, start: bodyOpen, end: matchBrace(bare, bodyOpen) });
	}
	return out;
}

export function buildCtx(file: string, src: string, extra: Pick<Ctx, "themeColors" | "themeBgs"> = {}): Ctx {
	const { code, bare } = mask(src);
	return { file, src, code, bare, renderBodies: findRenderBodies(bare), ...extra };
}

/** Load ThemeColor/ThemeBg token names from a pi-tui `src/theme/schema.ts`. */
export function loadThemeTokens(tuiDir: string): Pick<Ctx, "themeColors" | "themeBgs"> {
	try {
		const text = fs.readFileSync(path.join(tuiDir, "src", "theme", "schema.ts"), "utf8");
		const grab = (name: string) => {
			const m = text.match(new RegExp(`export type ${name}\\s*=([\\s\\S]*?);`));
			if (!m) return undefined;
			return new Set([...m[1]!.matchAll(/"([A-Za-z0-9]+)"/g)].map(x => x[1]!));
		};
		return { themeColors: grab("ThemeColor"), themeBgs: grab("ThemeBg") };
	} catch {
		return {};
	}
}

const inRender = (ctx: Ctx, offset: number) => ctx.renderBodies.some(b => offset > b.start && offset < b.end);

function eachMatch(text: string, re: RegExp, cb: (m: RegExpMatchArray) => void): void {
	for (const m of text.matchAll(re)) cb(m);
}

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------

const STYLED_CALL = String.raw`(?:theme|paint|t|th|p)\s*\.\s*(?:fg|bg|bold|italic|underline|inverse|strikethrough|fgOnBg|bgFill|styledSymbol)\s*\(`;

/** Identifiers assigned from a theme/paint styling call: `const label = paint.fg(...)`. */
function styledIdents(code: string): Set<string> {
	const s = new Set<string>();
	eachMatch(code, new RegExp(String.raw`\b(?:const|let|var)\s+(\w+)\s*(?::[^=]+)?=\s*${STYLED_CALL}`, "g"), m =>
		s.add(m[1]!),
	);
	eachMatch(code, new RegExp(String.raw`\b(\w+)\s*(?:\+)?=\s*${STYLED_CALL}`, "g"), m => s.add(m[1]!));
	return s;
}

export const RULES: Rule[] = [
	{
		id: "TP001",
		severity: "error",
		group: "purity",
		title: "Raw ANSI escape in source",
		hint: 'Style through the Theme: theme.fg("accent", s), theme.bold(s). Literal escapes ignore the active theme and break the themeless path.',
		check(ctx, emit) {
			eachMatch(ctx.code, /\\x1b\[|\\u001b\[|\\033\[|\\e\[|\\u\{1b\}\[|\x1b\[/gi, m => emit(m.index ?? 0));
		},
	},
	{
		id: "TP002",
		severity: "error",
		group: "purity",
		title: "Hard-coded hex color",
		hint: 'Pick a semantic ThemeColor token ("accent" | "success" | "warning" | "error" | "muted" | "dim" | "text" | "border*" ...); themes remap them for light/dark/colorblind.',
		check(ctx, emit) {
			eachMatch(ctx.code, /#[0-9a-fA-F]{6}\b|["'`]#[0-9a-fA-F]{3}["'`]/g, m => emit(m.index ?? 0));
		},
	},
	{
		id: "TP003",
		severity: "warn",
		group: "purity",
		title: "Literal box-drawing/block glyph",
		hint: "Use theme.boxSharp.* / theme.boxRound.* / theme.tree.* / theme.progress.* so the unicode|nerd|ascii preset is respected (the ascii preset cannot show these glyphs).",
		check(ctx, emit) {
			eachMatch(ctx.code, /[─-▟]/g, m => emit(m.index ?? 0));
		},
	},
	{
		id: "TP004",
		severity: "warn",
		group: "purity",
		title: "Literal status/bullet glyph",
		hint: "Use theme.status.{success,error,warning,info,pending,running,...}, theme.sep.dot, theme.nav.*; pair color with a glyph the preset can swap.",
		check(ctx, emit) {
			eachMatch(ctx.code, /[✓✔✗✘✕✖•●○◦⚠ℹ▶▸▾◆◇]/g, m =>
				emit(m.index ?? 0),
			);
		},
	},
	{
		id: "TP005",
		severity: "error",
		group: "purity",
		title: "Unknown ThemeColor / ThemeBg token",
		hint: "Tokens are a closed enum (pi-tui src/theme/schema.ts). Use an existing one; do not invent per-extension tokens.",
		check(ctx, emit) {
			if (ctx.themeColors) {
				eachMatch(ctx.code, /\.\s*(?:fg|fgResolved|styledSymbol)\s*\(\s*["'`]([^"'`]+)["'`]/g, m => {
					// styledSymbol takes (key, color): skip, only check fg/fgResolved
					if (/styledSymbol/.test(m[0])) return;
					if (!ctx.themeColors!.has(m[1]!)) emit(m.index ?? 0, `"${m[1]}" is not a ThemeColor token`);
				});
			}
			if (ctx.themeBgs) {
				eachMatch(ctx.code, /\.\s*(?:bg|bgFill)\s*\(\s*["'`]([^"'`]+)["'`]/g, m => {
					if (!ctx.themeBgs!.has(m[1]!)) emit(m.index ?? 0, `"${m[1]}" is not a ThemeBg token`);
				});
			}
		},
	},
	{
		id: "TP006",
		severity: "error",
		group: "purity",
		title: "Nonexistent Theme member",
		hint: "Theme has boxSharp / boxRound / boxDotted (no `box`), `symbol(key)` (no `symbols`), and fg()/bold()/... methods (no chalk-style theme.red()/theme.dim()). Colors go through theme.fg(token, text).",
		check(ctx, emit) {
			eachMatch(ctx.bare, /\btheme\s*\.\s*box\s*\./g, m => emit(m.index ?? 0, "theme.box does not exist"));
			eachMatch(ctx.bare, /\btheme\s*\.\s*symbols\b/g, m => emit(m.index ?? 0, "theme.symbols does not exist"));
			eachMatch(
				ctx.bare,
				/\btheme\s*\.\s*(dim|muted|accent|success|error|warning|red|green|blue|yellow|cyan|magenta|gray|grey|text|white|black)\s*\(/g,
				m => emit(m.index ?? 0, `theme.${m[1]}() is not a method`),
			);
		},
	},
	{
		id: "TP007",
		severity: "error",
		group: "purity",
		title: "Color library import",
		hint: "chalk/picocolors/kleur/ansi-colors bypass the omp Theme. Use the Theme passed to your factory.",
		check(ctx, emit) {
			eachMatch(
				ctx.code,
				/(?:from\s+|require\(\s*)["'](chalk|picocolors|kleur|ansi-colors|colorette|cli-color|ansis)["']/g,
				m => emit(m.index ?? 0, `imports ${m[1]}`),
			);
		},
	},
	{
		id: "W001",
		severity: "error",
		group: "width",
		title: "No truncateToWidth on emitted rows",
		hint: 'Every row must satisfy visibleWidth(row) <= width. import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui" and end each row builder with truncateToWidth(line, width).',
		check(ctx, emit) {
			if (ctx.renderBodies.length === 0) return;
			const usesTrunc = /\b(truncateToWidth|wrapTextWithAnsi|sliceByColumn|sliceWithWidth|truncateToWidthWithEllipsis)\b/.test(ctx.bare);
			const composes = /\bnew\s+(Text|Box|Markdown|TruncatedText|Stack|Row|SplitPane|Section|Table|SelectList|SettingsList|ScrollView)\b/.test(
				ctx.bare,
			);
			if (!usesTrunc && !composes) emit(ctx.renderBodies[0]!.start, "render code never truncates/wraps rows to `width`");
			else if (!usesTrunc && composes) {
				/* delegated to pi-tui components: fine */
			}
		},
	},
	{
		id: "W002",
		severity: "warn",
		group: "width",
		title: "String slicing to width instead of truncateToWidth",
		hint: "slice/substring count UTF-16 units, not terminal cells (CJK, emoji, ANSI). Use truncateToWidth(text, width[, ellipsis]).",
		check(ctx, emit) {
			eachMatch(
				ctx.bare,
				/\.\s*(?:slice|substring|substr)\s*\(\s*0\s*,\s*(?:width|w|cols|maxWidth|innerWidth|max|maxLen|limit)\b/g,
				m => emit(m.index ?? 0),
			);
		},
	},
	{
		id: "W003",
		severity: "error",
		group: "width",
		title: ".length / padEnd / padStart on styled text",
		hint: "ANSI escapes count as characters. Pad/measure plain text then colorize, or use visibleWidth(styled) and ' '.repeat(Math.max(0, w - visibleWidth(styled))).",
		check(ctx, emit) {
			eachMatch(ctx.code, new RegExp(String.raw`${STYLED_CALL}[^;\n]*?\)\s*\.\s*(?:length|padEnd|padStart)\b`, "g"), m =>
				emit(m.index ?? 0),
			);
			const idents = styledIdents(ctx.code);
			if (idents.size) {
				const re = new RegExp(String.raw`(?<![.\w])(${[...idents].join("|")})\s*\.\s*(length|padEnd|padStart)\b`, "g");
				eachMatch(ctx.bare, re, m => emit(m.index ?? 0, `\`${m[1]}\` holds styled text; .${m[2]} counts ANSI bytes`));
				// `${styled}`.padEnd(n): a template wrapping a styled value, then padded/measured
				const bt = String.fromCharCode(96);
				const names = [...idents].join("|");
				const tail = String.raw`\s*\.\s*(?:length|padEnd|padStart)\b`;
				const wrapped = new RegExp([bt, "[^", bt, "]*", String.raw`\$\{\s*(?:`, names, String.raw`)\s*\}`, "[^", bt, "]*", bt, tail].join(""), "g");
				eachMatch(ctx.code, wrapped, m => emit(m.index ?? 0, "template literal containing styled text is measured/padded with .length/.padEnd"));
			}
		},
	},
	{
		id: "W004",
		severity: "info",
		group: "width",
		title: "padEnd/padStart used (verify operand is unstyled)",
		hint: "Safe only on plain text. If the operand can contain ANSI/wide chars, pad with visibleWidth().",
		check(ctx, emit) {
			eachMatch(ctx.bare, /\.\s*(?:padEnd|padStart)\s*\(/g, m => emit(m.index ?? 0));
		},
	},
	{
		id: "W005",
		severity: "warn",
		group: "width",
		title: "Width comparison with .length",
		hint: "`s.length > width` is wrong for wide/styled text; compare visibleWidth(s) > width.",
		check(ctx, emit) {
			eachMatch(ctx.bare, /\.\s*length\s*[<>]=?\s*(?:width|maxWidth|cols|innerWidth)\b/g, m => emit(m.index ?? 0));
		},
	},
	{
		id: "F001",
		severity: "warn",
		group: "fallback",
		title: "No themeless fallback",
		hint: "Accept `theme?: Theme` and build a Paint via paintWith(theme) with an ASCII/plain variant so notifications, print mode and RPC (no Theme) still render. See assets/widget.ts.tpl.",
		check(ctx, emit) {
			if (!/\btheme\s*\.\s*(?:fg|bold|status|sep|boxSharp|boxRound)\b/.test(ctx.bare)) return;
			const handles =
				/theme\s*\?\s*:|\|\s*undefined|!\s*theme\b|theme\s*===?\s*undefined|theme\s*\?\?|\bplainPaint\b|\bPLAIN_PAINT\b|\basciiPaint\b|paintWith\s*\(/.test(
					ctx.bare,
				);
			if (!handles) emit(0, "file styles through `theme` but has no themeless/plain path");
		},
	},
	{
		id: "E001",
		severity: "warn",
		group: "state",
		title: "No explicit empty state",
		hint: 'Never render a silently blank widget: emit a dim row like " (no items)" when data is empty (KB checklist 8).',
		check(ctx, emit) {
			if (ctx.renderBodies.length === 0) return;
			const has = /\(\s*no\s|\bempty\b|\.length\s*===?\s*0|!\s*\w+(?:\.\w+)*\.length\b|\bnothing\b|\bnone\b|\bnoItems\b/i.test(ctx.src);
			if (!has) emit(ctx.renderBodies[0]!.start, "no empty-state handling found");
		},
	},
	{
		id: "IO001",
		severity: "error",
		group: "io",
		title: "I/O or async inside render",
		hint: "render() runs every frame. Refresh data out-of-band into a cached snapshot, then call tui.requestRender(); render only formats the snapshot.",
		check(ctx, emit) {
			const re =
				/\bawait\b|\bfetch\s*\(|\bfs\s*\.\s*\w*(?:Sync|promises)\b|\breadFileSync\b|\bwriteFileSync\b|\bBun\s*\.\s*(?:file|spawn|spawnSync|write|\$)\b|\bspawnSync\s*\(|\bexecSync\s*\(|\bexecFileSync\s*\(|\bchild_process\b|\$`/g;
			eachMatch(ctx.bare, re, m => {
				if (inRender(ctx, m.index ?? 0)) emit(m.index ?? 0, `\`${m[0].trim()}\` inside a render function`);
			});
			// $`cmd` appears as $ followed by a template; bare has contents blanked
		},
	},
	{
		id: "IO002",
		severity: "warn",
		group: "io",
		title: "Impure value inside render (time/random/timers)",
		hint: "Date.now()/Math.random()/timers in render make output non-deterministic and defeat reference-stable caching. Hold time in state updated by a timer that calls requestRender().",
		check(ctx, emit) {
			eachMatch(ctx.bare, /\bDate\s*\.\s*now\s*\(|\bnew\s+Date\s*\(|\bMath\s*\.\s*random\s*\(|\bperformance\s*\.\s*now\s*\(|\bsetTimeout\s*\(|\bsetInterval\s*\(/g, m => {
				if (inRender(ctx, m.index ?? 0)) emit(m.index ?? 0, `\`${m[0].trim()}\` inside a render function`);
			});
		},
	},
	{
		id: "IO003",
		severity: "error",
		group: "io",
		title: "Direct stdout/stderr write",
		hint: "console.log / process.stdout.write corrupt the differential TUI. Use ctx.ui.notify(), a status/widget, or the omp logger.",
		check(ctx, emit) {
			eachMatch(ctx.bare, /\bconsole\s*\.\s*(?:log|info|warn|error|debug)\s*\(|\bprocess\s*\.\s*(?:stdout|stderr)\s*\.\s*write\s*\(/g, m =>
				emit(m.index ?? 0),
			);
		},
	},
	{
		id: "K001",
		severity: "warn",
		group: "input",
		title: "Raw key-code comparison",
		hint: 'Use matchesKey(data, Key.up) / getKeybindings().matches(data, "tui.select.up") so user remaps and kitty/legacy encodings work.',
		check(ctx, emit) {
			eachMatch(
				ctx.code,
				/(?:===?|!==?)\s*["'](?:\\x1b|\\u001b|\\r|\\n|\\t|\\x7f|\\x03|\\u007f)[^"']*["']|["'](?:\\x1b|\\u001b)[^"']*["']\s*(?:===?|!==?)/g,
				m => emit(m.index ?? 0),
			);
		},
	},
	{
		id: "R001",
		severity: "info",
		group: "state",
		title: "Cached lines without reference-stability",
		hint: "If you cache the rendered array, return the SAME reference while content is unchanged and a NEW array when it changes (tui.ts:234-245). Simplest: don't cache.",
		check(ctx, emit) {
			if (/\b(?:cachedLines|#?cache|lastLines|#lines)\b/.test(ctx.bare) && /\brender\s*\(/.test(ctx.bare) && !/invalidate\s*\(/.test(ctx.bare))
				emit(0, "caches output but defines no invalidate()");
		},
	},
];

export const RULE_IDS = RULES.map(r => r.id);

// ---------------------------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------------------------

function ignoredAt(src: string, line: number, id: string): boolean {
	const lines = src.split("\n");
	const tag = (text: string) => {
		const m = text.match(/omp-lint-ignore(?:-next-line)?\s+([A-Z0-9, ]+)/);
		return m ? m[1]!.split(/[,\s]+/).includes(id) || m[1]!.trim() === "all" : false;
	};
	return tag(lines[line - 1] ?? "") || tag(lines[line - 2] ?? "");
}

export function lintSource(
	file: string,
	src: string,
	opts: { themeTokens?: Pick<Ctx, "themeColors" | "themeBgs">; only?: string[]; groups?: Group[] } = {},
): Finding[] {
	const ctx = buildCtx(file, src, opts.themeTokens ?? {});
	const disabled = new Set<string>();
	for (const m of src.matchAll(/omp-lint-disable\s+([A-Z0-9, ]+)/g))
		for (const id of m[1]!.split(/[,\s]+/)) if (id) disabled.add(id);
	const out: Finding[] = [];
	for (const rule of RULES) {
		if (opts.only && !opts.only.includes(rule.id)) continue;
		if (opts.groups && !opts.groups.includes(rule.group)) continue;
		if (disabled.has(rule.id)) continue;
		const seen = new Set<string>();
		rule.check(ctx, (offset, message) => {
			const { line, col } = lineCol(src, offset);
			if (ignoredAt(src, line, rule.id)) return;
			const key = `${line}:${col}`;
			if (seen.has(key)) return;
			seen.add(key);
			out.push({
				id: rule.id,
				severity: rule.severity,
				group: rule.group,
				file,
				line,
				col,
				message: message ?? rule.title,
				hint: rule.hint,
			});
		});
	}
	out.sort((a, b) => a.line - b.line || a.col - b.col);
	return out;
}
