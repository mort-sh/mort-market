/**
 * Headless harness: builds a REAL pi-tui Theme, a fake TUI host, loads a user module's
 * Component / factory / lines-function, renders it at widths, feeds keys, and checks the rows.
 * Shared by preview.ts and snapshot.ts.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { stripAnsi, trailingSgrState } from "./ansi.ts";
import { findTuiRoot, importFromTui, importUserModule, ensureResolvable, type TuiRoot } from "./resolve.ts";

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type SymbolPreset = "unicode" | "nerd" | "ascii";
export type Kind = "auto" | "component" | "factory" | "lines" | "class";

export interface EnvOptions {
	tuiRoot?: string;
	/** Directory of the module under test (used for pi-tui resolution). */
	targetDir?: string;
	rows?: number;
	/** Library use (bun test): never re-exec the process for NODE_PATH. CLIs leave this unset. */
	noReexec?: boolean;
}

/** Anything with the pi-tui Theme surface; kept loose on purpose (the real class is private-field heavy). */
export type Theme = any;

export interface Env {
	root: TuiRoot;
	utils: { visibleWidth(s: string): number; truncateToWidth(s: string, w: number): string };
	loader: any;
	themeMod: any;
	keybindings: any;
	rows: number;
	tuiTouches: Map<string, number>;
	renderRequests: { count: number };
	/** Create a fake TUI host sized `columns` wide. */
	makeTui(columns: number): any;
	/** Build a Theme (or undefined for "none") and install it as pi-tui's global theme. */
	makeTheme(name: string, preset: SymbolPreset | undefined, colorMode?: "truecolor" | "256color"): Theme | undefined;
}

export interface Issue {
	level: "fail" | "warn" | "info";
	code: string;
	message: string;
	width?: number;
	row?: number;
}

export interface Frame {
	label: string;
	width: number;
	theme: string;
	preset: string;
	rows: string[];
	issues: Issue[];
	note?: string;
}

export interface Instance {
	kind: Exclude<Kind, "auto">;
	exportName: string;
	render(width: number): readonly string[];
	handleInput?(data: string): unknown;
	dispose?(): void;
	closed: { done: boolean; value?: unknown };
	hasInput: boolean;
	isComponent: boolean;
}

export interface Loaded {
	kind: Exclude<Kind, "auto">;
	exportName: string;
	file: string;
	/** Build a fresh instance for a theme/width. */
	create(env: Env, theme: Theme | undefined, width: number): Promise<Instance>;
}

// ---------------------------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------------------------

export async function createEnv(opts: EnvOptions = {}): Promise<Env> {
	const root = findTuiRoot({ explicit: opts.tuiRoot, targetDir: opts.targetDir });
	if (!opts.noReexec) ensureResolvable(root, opts.targetDir ?? process.cwd());
	const utils = await importFromTui(root, "src/utils.ts");
	const loader = await importFromTui(root, "src/theme/loader.ts");
	const themeMod = await importFromTui(root, "src/theme/theme.ts");
	let keybindings: any;
	try {
		const kb = await importFromTui(root, "src/app-keybindings.ts");
		keybindings = kb.KeybindingsManager.inMemory();
	} catch {
		try {
			const kb = await importFromTui(root, "src/keybindings.ts");
			keybindings = kb.getKeybindings();
		} catch {
			keybindings = undefined;
		}
	}
	const rows = opts.rows ?? 40;
	const tuiTouches = new Map<string, number>();
	const renderRequests = { count: 0 };

	const makeTui = (columns: number) => {
		const terminal = {
			columns,
			rows,
			kittyProtocolActive: false,
			write() {},
			hideCursor() {},
			showCursor() {},
		};
		const base: Record<string, unknown> = {
			terminal,
			requestRender: () => {
				renderRequests.count++;
			},
			setFocus() {},
			getFocus: () => undefined,
			debugId: "fake-tui",
		};
		return new Proxy(base, {
			get(target, prop) {
				if (typeof prop === "symbol" || prop === "then" || prop === "toJSON") return undefined;
				if (prop in target) return target[prop as string];
				tuiTouches.set(prop, (tuiTouches.get(prop) ?? 0) + 1);
				return () => undefined; // unknown host method: harmless no-op, but reported
			},
		});
	};

	const makeTheme = (name: string, preset: SymbolPreset | undefined, colorMode: "truecolor" | "256color" = "truecolor") => {
		if (name === "none") return undefined;
		let theme: any;
		if (/[\\/]|\.json$/i.test(name)) {
			const json = JSON.parse(fs.readFileSync(path.resolve(name), "utf8"));
			theme = loader.createTheme(json, { mode: colorMode, symbolPresetOverride: preset });
		} else {
			theme = loader.loadThemeSync(name, { mode: colorMode, symbolPresetOverride: preset });
		}
		themeMod.setThemeInstance(theme);
		return theme;
	};

	return {
		root,
		utils,
		loader,
		themeMod,
		keybindings,
		rows,
		tuiTouches,
		renderRequests,
		makeTui,
		makeTheme,
	} as Env;
}

// ---------------------------------------------------------------------------------------------
// Target loading
// ---------------------------------------------------------------------------------------------

const isComponentLike = (v: unknown): v is { render(w: number): readonly string[] } =>
	!!v && typeof v === "object" && typeof (v as any).render === "function";

function firstParamName(fn: Function): string | undefined {
	const s = Function.prototype.toString.call(fn);
	const m = s.match(/^(?:async\s*)?(?:function\b[^(]*)?\(\s*(?:\{[^)]*\}|\[[^)]*\]|\.\.\.)?\s*([A-Za-z_$][\w$]*)?/) ?? s.match(/^(?:async\s*)?([A-Za-z_$][\w$]*)\s*=>/);
	return m?.[1];
}

function describeExports(mod: Record<string, unknown>): string {
	return Object.entries(mod)
		.map(([k, v]) => `  ${k}: ${typeof v === "function" ? (/^class\b/.test(Function.prototype.toString.call(v)) ? "class" : `function(${(v as Function).length} args)`) : isComponentLike(v) ? "Component object" : typeof v}`)
		.join("\n");
}

export async function loadTarget(
	fileArg: string,
	opts: { exportName?: string; kind?: Kind } = {},
): Promise<{ mod: Record<string, unknown>; loaded: Loaded; file: string }> {
	let file = path.resolve(fileArg);
	if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
		for (const cand of ["index.ts", "index.tsx", "index.js", "src/index.ts"]) {
			if (fs.existsSync(path.join(file, cand))) {
				file = path.join(file, cand);
				break;
			}
		}
	}
	if (!fs.existsSync(file)) throw new Error(`module not found: ${file}`);
	const mod = await importUserModule(file);

	let exportName = opts.exportName;
	if (!exportName) {
		if ("preview" in mod) exportName = "preview"; // scaffolded files export `preview` fixtures
		else if ("default" in mod) exportName = "default";
		else {
			const cands = Object.entries(mod).filter(([, v]) => typeof v === "function" || isComponentLike(v));
			const preferred = cands.filter(([k]) => /^(preview|demo|sample|widget|component)/i.test(k));
			if (cands.length === 1) exportName = cands[0]![0];
			else if (preferred.length === 1) exportName = preferred[0]![0];
			else
				throw new Error(
					`cannot pick an export automatically. Pass --export <name>. Exports:\n${describeExports(mod) || "  (none)"}\n` +
						"If your renderer needs data (e.g. renderXLines(state, width, theme)), write a 5-line adapter module that default-exports (width, theme) => string[] and preview that.",
				);
		}
	}
	if (!(exportName in mod)) throw new Error(`export "${exportName}" not found. Exports:\n${describeExports(mod) || "  (none)"}`);
	return { mod, file, loaded: makeLoaded(mod[exportName], exportName, file, opts.kind) };
}

/** Classify any value (Component, factory, class, lines fn) into a `Loaded`; usable directly from tests. */
export function makeLoaded(value: unknown, exportName: string, file = "<value>", kindOpt: Kind = "auto"): Loaded {
	let kind: Exclude<Kind, "auto"> | "probe";
	const forced = kindOpt !== "auto" ? kindOpt : undefined;
	if (forced) kind = forced;
	else if (typeof value === "function") {
		const src = Function.prototype.toString.call(value);
		if (/^class\b/.test(src)) kind = "class";
		else {
			const p = firstParamName(value);
			if (p && /^_?(tui|ui|host|ctx|context)$/i.test(p)) kind = "factory";
			else if (p && /^_?(width|w|cols|columns|maxWidth|maxW)$/i.test(p)) kind = "lines";
			else kind = "probe";
		}
	} else if (isComponentLike(value)) kind = "component";
	else throw new Error(`export "${exportName}" is a ${typeof value}; expected a Component, a (tui, theme) => Component factory, a class, or a (width, theme?) => string[] function.`);

	const create = async (env: Env, theme: Theme | undefined, width: number): Promise<Instance> => {
		const closed: Instance["closed"] = { done: false };
		const done = (v?: unknown) => {
			closed.done = true;
			closed.value = v;
		};
		const wrap = (kindName: Instance["kind"], comp: any): Instance => ({
			kind: kindName,
			exportName: exportName!,
			render: (w: number) => comp.render(w),
			handleInput: typeof comp.handleInput === "function" ? (d: string) => comp.handleInput(d) : undefined,
			dispose: typeof comp.dispose === "function" ? () => comp.dispose() : undefined,
			closed,
			hasInput: typeof comp.handleInput === "function",
			isComponent: true,
		});
		const linesInstance = (fn: Function): Instance => ({
			kind: "lines",
			exportName: exportName!,
			render: (w: number) => {
				const r = fn(w, theme);
				if (r && typeof (r as any).then === "function") throw new Error("lines function returned a Promise; render must be synchronous");
				return r as string[];
			},
			closed,
			hasInput: false,
			isComponent: false,
		});
		const callFactory = async (fn: Function) => {
			const tui = env.makeTui(width);
			return await fn(tui, theme, env.keybindings, done);
		};

		if (kind === "component") return wrap("component", value);
		if (kind === "lines") return linesInstance(value as Function);
		if (kind === "class") {
			const Cls = value as new (...a: any[]) => any;
			try {
				return wrap("class", new Cls(env.makeTui(width), theme, env.keybindings, done));
			} catch (e) {
				throw new Error(`could not construct class "${exportName}" with (tui, theme, keybindings, done): ${(e as Error).message}\nExport an instance or write an adapter module.`);
			}
		}
		if (kind === "factory") {
			const c = await callFactory(value as Function);
			if (!isComponentLike(c)) throw new Error(`factory "${exportName}" did not return a Component (got ${Array.isArray(c) ? "array" : typeof c})`);
			return wrap("factory", c);
		}
		// probe: try as factory first, then as a lines function
		try {
			const c = await callFactory(value as Function);
			if (isComponentLike(c)) return wrap("factory", c);
		} catch {
			/* not a factory */
		}
		return linesInstance(value as Function);
	};

	const resolvedKind: Exclude<Kind, "auto"> = kind === "probe" ? "factory" : kind;
	return { kind: resolvedKind, exportName, file, create };
}

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------

export function checkRows(env: Env, rows: unknown, width: number, preset: string): Issue[] {
	const issues: Issue[] = [];
	if (!Array.isArray(rows)) {
		issues.push({ level: "fail", code: "NOT_ARRAY", message: `render() returned ${typeof rows}, expected string[]`, width });
		return issues;
	}
	if (rows.length === 0) issues.push({ level: "info", code: "EMPTY", message: "render() returned 0 rows (is there an explicit empty state?)", width });
	const nonAscii = new Set<string>();
	rows.forEach((row, i) => {
		if (typeof row !== "string") {
			issues.push({ level: "fail", code: "NOT_STRING", message: `row ${i + 1} is ${typeof row}`, width, row: i + 1 });
			return;
		}
		if (/[\r\n]/.test(row)) issues.push({ level: "fail", code: "NEWLINE_IN_ROW", message: `row ${i + 1} contains a newline; each array element must be ONE physical row`, width, row: i + 1 });
		const vw = env.utils.visibleWidth(row);
		if (vw > width) {
			issues.push({ level: "fail", code: "OVERFLOW", message: `row ${i + 1} is ${vw} cells wide (> ${width}, +${vw - width}): ${JSON.stringify(stripAnsi(row).slice(0, 60))}`, width, row: i + 1 });
		}
		const leak = trailingSgrState(row);
		if (Object.keys(leak).length > 0)
			issues.push({ level: "warn", code: "STYLE_LEAK", message: `row ${i + 1} ends with an unclosed style (${Object.keys(leak).join(",")}); close with a reset/theme.fg wrapper so styling does not bleed into the next row`, width, row: i + 1 });
		const plain = stripAnsi(row);
		if (vw < width && /[ \t]+$/.test(plain) && plain.trim() !== "")
			issues.push({ level: "info", code: "TRAILING_WS", message: `row ${i + 1} has trailing whitespace (trimEnd before truncating)`, width, row: i + 1 });
		if (preset === "ascii") for (const ch of plain) if (ch.charCodeAt(0) > 126 && ch.codePointAt(0) !== 0x2026) nonAscii.add(ch);
	});
	if (nonAscii.size > 0)
		issues.push({ level: "warn", code: "NON_ASCII_IN_ASCII_PRESET", message: `--symbols ascii but rows contain non-ASCII ${[...nonAscii].slice(0, 12).map(c => `${c} (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})`).join(" ")}: hard-coded glyphs? (user data is fine)`, width });
	return issues;
}

/** Render twice at one width; report reference stability / determinism / in-place mutation. */
export function checkStability(inst: Instance, width: number): Issue[] {
	const issues: Issue[] = [];
	let a: readonly string[];
	let b: readonly string[];
	try {
		a = inst.render(width);
		const snapshot = Array.isArray(a) ? [...a] : [];
		b = inst.render(width);
		if (Array.isArray(a) && snapshot.some((r, i) => r !== a[i]))
			issues.push({ level: "warn", code: "MUTATED_IN_PLACE", message: "second render() mutated the array returned by the first (callers must not see in-place mutation; return a new array or implement RenderStablePrefix)", width });
		const same = Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r, i) => r === b[i]);
		if (a === b) return issues;
		if (!inst.isComponent) {
			if (!same) issues.push({ level: "warn", code: "NONDETERMINISTIC", message: "two consecutive calls with identical inputs produced different rows (time/random/IO in render?)", width });
			return issues;
		}
		if (same)
			issues.push({ level: "info", code: "UNSTABLE_REF", message: "unchanged content but render() returned a NEW array each call (tui.ts:234-245: containers can only skip repainting rows when the SAME array comes back; harmless for small widgets, worth caching for big ones; pi-tui leaf components behave the same)", width });
		else issues.push({ level: "warn", code: "NONDETERMINISTIC", message: "two consecutive render() calls with no input differ (time/random/IO in render, or animation)", width });
	} catch (e) {
		issues.push({ level: "fail", code: "RENDER_THREW", message: `render(${width}) threw: ${(e as Error).stack?.split("\n").slice(0, 3).join(" | ") ?? e}`, width });
	}
	return issues;
}

export function benchRender(inst: Instance, width: number, n = 20): number {
	const t0 = performance.now();
	for (let i = 0; i < n; i++) inst.render(width);
	return (performance.now() - t0) / n;
}

// ---------------------------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------------------------

const KEYS: Record<string, string> = {
	up: "\x1b[A",
	down: "\x1b[B",
	right: "\x1b[C",
	left: "\x1b[D",
	home: "\x1b[H",
	end: "\x1b[F",
	pageup: "\x1b[5~",
	pagedown: "\x1b[6~",
	delete: "\x1b[3~",
	del: "\x1b[3~",
	insert: "\x1b[2~",
	enter: "\r",
	return: "\r",
	tab: "\t",
	"shift+tab": "\x1b[Z",
	backtab: "\x1b[Z",
	escape: "\x1b",
	esc: "\x1b",
	backspace: "\x7f",
	space: " ",
};

export type KeyStep = { kind: "key"; raw: string; label: string } | { kind: "wait"; ms: number; label: string } | { kind: "resize"; width: number; label: string };

/** Parse "down*2,enter,text:abc,ctrl+c,alt+f,wait:200,resize:60". */
export function parseKeys(spec: string): KeyStep[] {
	const out: KeyStep[] = [];
	for (const raw of spec.split(",").map(s => s.trim()).filter(Boolean)) {
		const rep = raw.match(/^(.*?)\*(\d+)$/);
		const tok = rep ? rep[1]! : raw;
		const times = rep ? Number(rep[2]) : 1;
		for (let i = 0; i < times; i++) out.push(parseKey(tok, raw));
	}
	return out;
}

function parseKey(tok: string, label: string): KeyStep {
	const lower = tok.toLowerCase();
	if (lower.startsWith("wait:")) return { kind: "wait", ms: Number(tok.slice(5)), label: tok };
	if (lower.startsWith("resize:")) return { kind: "resize", width: Number(tok.slice(7)), label: tok };
	if (lower.startsWith("text:")) return { kind: "key", raw: tok.slice(5), label: JSON.stringify(tok.slice(5)) };
	if (KEYS[lower]) return { kind: "key", raw: KEYS[lower]!, label: tok };
	let m = lower.match(/^ctrl\+([a-z])$/);
	if (m) return { kind: "key", raw: String.fromCharCode(m[1]!.charCodeAt(0) - 96), label: tok };
	m = tok.match(/^alt\+(.)$/i);
	if (m) return { kind: "key", raw: `\x1b${m[1]}`, label: tok };
	if ([...tok].length === 1) return { kind: "key", raw: tok, label: tok };
	throw new Error(`unknown key "${label}". Known: ${Object.keys(KEYS).join(" ")} ctrl+<a-z> alt+<c> text:<str> wait:<ms> resize:<cols> <single char>, optional *N repeat`);
}

// ---------------------------------------------------------------------------------------------
// Matrix runner
// ---------------------------------------------------------------------------------------------

export interface RunOptions {
	widths: number[];
	themes: string[];
	preset?: SymbolPreset;
	colorMode?: "truecolor" | "256color";
	keys?: KeyStep[];
	/** ms to wait after construction/input so timers/promises can settle. */
	settle?: number;
	benchWarnMs?: number;
}

export interface RunResult {
	frames: Frame[];
	issues: Issue[];
	kind: string;
	exportName: string;
	notes: string[];
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function runMatrix(env: Env, loaded: Loaded, opts: RunOptions): Promise<RunResult> {
	const frames: Frame[] = [];
	const issues: Issue[] = [];
	const notes: string[] = [];
	const preset = opts.preset ?? "unicode";

	for (const themeName of opts.themes) {
		const theme = env.makeTheme(themeName, opts.preset, opts.colorMode);
		let first = true;
		for (const width of opts.widths) {
			let inst: Instance;
			try {
				inst = await loaded.create(env, theme, width);
			} catch (e) {
				const issue: Issue = { level: "fail", code: "LOAD_FAILED", message: (e as Error).message, width };
				issues.push(issue);
				continue;
			}
			if (opts.settle) await sleep(opts.settle);
			const tag = `${themeName}/${preset}`;
			const frame: Frame = { label: "initial", width, theme: themeName, preset, rows: [], issues: [] };
			try {
				const rows = inst.render(width);
				frame.rows = Array.isArray(rows) ? [...rows] : [];
				frame.issues.push(...checkRows(env, rows, width, preset));
			} catch (e) {
				frame.issues.push({ level: "fail", code: "RENDER_THREW", message: `render(${width}) threw: ${(e as Error).stack?.split("\n").slice(0, 4).join(" | ")}`, width });
			}
			frame.issues.push(...checkStability(inst, width).map(i => ({ ...i })));
			if (first) {
				const avg = frame.issues.some(i => i.code === "RENDER_THREW") ? 0 : benchRender(inst, width);
				notes.push(`${tag}: render(${width}) avg ${avg.toFixed(2)} ms`);
				if (avg > (opts.benchWarnMs ?? 8)) frame.issues.push({ level: "warn", code: "SLOW_RENDER", message: `render() averages ${avg.toFixed(1)} ms; it runs every frame (budget a few ms). Cache the snapshot, not the output.`, width });
			}
			frames.push(frame);
			// key steps on the first width of each theme only
			if (first && opts.keys?.length) {
				if (!inst.hasInput) notes.push(`${tag}: component has no handleInput; --keys had no effect`);
				let w = width;
				let prev = frame.rows;
				let n = 0;
				for (const step of opts.keys) {
					n++;
					let label = `key ${n}: ${step.label}`;
					try {
						if (step.kind === "wait") {
							await sleep(step.ms);
							label = `step ${n}: wait ${step.ms}ms`;
						} else if (step.kind === "resize") {
							w = step.width;
							label = `step ${n}: resize ${w}`;
						} else if (inst.handleInput) {
							await inst.handleInput(step.raw);
							if (opts.settle) await sleep(opts.settle);
						}
					} catch (e) {
						frames.push({ label, width: w, theme: themeName, preset, rows: prev, issues: [{ level: "fail", code: "INPUT_THREW", message: `handleInput threw: ${(e as Error).stack?.split("\n").slice(0, 3).join(" | ")}`, width: w }] });
						continue;
					}
					const f: Frame = { label, width: w, theme: themeName, preset, rows: [], issues: [] };
					try {
						const rows = inst.render(w);
						f.rows = Array.isArray(rows) ? [...rows] : [];
						f.issues.push(...checkRows(env, rows, w, preset));
					} catch (e) {
						f.issues.push({ level: "fail", code: "RENDER_THREW", message: `render(${w}) threw after ${label}: ${(e as Error).stack?.split("\n").slice(0, 3).join(" | ")}`, width: w });
					}
					if (f.rows.length === prev.length && f.rows.every((r, i) => r === prev[i])) f.note = "no visible change";
					if (inst.closed.done) f.note = `${f.note ? `${f.note}; ` : ""}component called done(${JSON.stringify(inst.closed.value) ?? "undefined"})`;
					prev = f.rows;
					frames.push(f);
				}
			}
			first = false;
			try {
				inst.dispose?.();
			} catch (e) {
				issues.push({ level: "warn", code: "DISPOSE_THREW", message: `dispose() threw: ${(e as Error).message}`, width });
			}
		}
	}
	if (env.tuiTouches.size > 0)
		notes.push(`fake TUI host: component used members the harness only stubs: ${[...env.tuiTouches].map(([k, n]) => `${k}(x${n})`).join(", ")} (fine if they are no-ops in a real host)`);
	for (const f of frames) issues.push(...f.issues);
	return { frames, issues, kind: loaded.kind, exportName: loaded.exportName, notes };
}
