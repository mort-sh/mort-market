/** Small ANSI helpers used by the preview tools (no pi-tui dependency). */

// biome-ignore lint/suspicious/noControlCharactersInRegex: matching escape sequences is the point
const SGR_RE = /\x1b\[([0-9;:]*)m/g;
// CSI (incl. private), OSC (BEL or ST terminated), and 2-char escapes.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching escape sequences is the point
const ANY_ESC_RE = /\x1b\[[0-9;:?<>=! ]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

export function stripAnsi(s: string): string {
	return s.replace(ANY_ESC_RE, "");
}

export function hasAnsi(s: string): boolean {
	return s.includes("\x1b");
}

export interface SgrState {
	fg?: string;
	bg?: string;
	bold?: boolean;
	dim?: boolean;
	italic?: boolean;
	underline?: boolean;
	inverse?: boolean;
	strike?: boolean;
}

const BASIC = ["#000000", "#cd3131", "#0dbc79", "#e5e510", "#2472c8", "#bc3fbc", "#11a8cd", "#e5e5e5"];
const BRIGHT = ["#666666", "#f14c4c", "#23d18b", "#f5f543", "#3b8eea", "#d670d6", "#29b8db", "#ffffff"];

function color256(n: number): string {
	if (n < 8) return BASIC[n]!;
	if (n < 16) return BRIGHT[n - 8]!;
	if (n >= 232) {
		const v = 8 + (n - 232) * 10;
		return `rgb(${v},${v},${v})`;
	}
	const i = n - 16;
	const lv = (x: number) => (x === 0 ? 0 : 55 + x * 40);
	return `rgb(${lv(Math.floor(i / 36))},${lv(Math.floor(i / 6) % 6)},${lv(i % 6)})`;
}

export function applySgr(state: SgrState, params: string): SgrState {
	const s = { ...state };
	const nums = params === "" ? [0] : params.split(/[;:]/).map(n => Number(n || 0));
	for (let i = 0; i < nums.length; i++) {
		const n = nums[i]!;
		if (n === 0) {
			for (const k of Object.keys(s)) delete (s as Record<string, unknown>)[k];
		} else if (n === 1) s.bold = true;
		else if (n === 2) s.dim = true;
		else if (n === 3) s.italic = true;
		else if (n === 4) s.underline = true;
		else if (n === 7) s.inverse = true;
		else if (n === 9) s.strike = true;
		else if (n === 22) {
			delete s.bold;
			delete s.dim;
		} else if (n === 23) delete s.italic;
		else if (n === 24) delete s.underline;
		else if (n === 27) delete s.inverse;
		else if (n === 29) delete s.strike;
		else if (n >= 30 && n <= 37) s.fg = BASIC[n - 30];
		else if (n >= 90 && n <= 97) s.fg = BRIGHT[n - 90];
		else if (n >= 40 && n <= 47) s.bg = BASIC[n - 40];
		else if (n >= 100 && n <= 107) s.bg = BRIGHT[n - 100];
		else if (n === 39) delete s.fg;
		else if (n === 49) delete s.bg;
		else if (n === 38 || n === 48) {
			const target = n === 38 ? "fg" : "bg";
			if (nums[i + 1] === 5) {
				s[target] = color256(nums[i + 2] ?? 0);
				i += 2;
			} else if (nums[i + 1] === 2) {
				s[target] = `rgb(${nums[i + 2] ?? 0},${nums[i + 3] ?? 0},${nums[i + 4] ?? 0})`;
				i += 4;
			}
		}
	}
	return s;
}

export function sgrIsActive(s: SgrState): boolean {
	return Object.keys(s).length > 0;
}

/** SGR state left open at the end of `line` (style leak detector). */
export function trailingSgrState(line: string): SgrState {
	let state: SgrState = {};
	for (const m of line.matchAll(SGR_RE)) state = applySgr(state, m[1] ?? "");
	return state;
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Convert one ANSI-styled row to HTML spans (SGR only; other escapes are dropped). */
export function ansiToHtml(line: string): string {
	let state: SgrState = {};
	let out = "";
	let last = 0;
	const flush = (text: string) => {
		const plain = esc(stripAnsi(text));
		if (!plain) return;
		const css: string[] = [];
		let fg = state.fg;
		let bg = state.bg;
		if (state.inverse) [fg, bg] = [bg ?? "var(--page-bg)", fg ?? "var(--page-fg)"];
		if (fg) css.push(`color:${fg}`);
		if (bg) css.push(`background:${bg}`);
		if (state.bold) css.push("font-weight:700");
		if (state.dim) css.push("opacity:.6");
		if (state.italic) css.push("font-style:italic");
		const deco = [state.underline && "underline", state.strike && "line-through"].filter(Boolean).join(" ");
		if (deco) css.push(`text-decoration:${deco}`);
		out += css.length ? `<span style="${css.join(";")}">${plain}</span>` : plain;
	};
	for (const m of line.matchAll(SGR_RE)) {
		flush(line.slice(last, m.index));
		state = applySgr(state, m[1] ?? "");
		last = (m.index ?? 0) + m[0].length;
	}
	flush(line.slice(last));
	return out;
}

/** Make invisible escapes/controls visible for diagnostics (`\x1b` -> `␛`). */
export function showEscapes(s: string): string {
	return s.replace(/\x1b/g, "␛");
}
