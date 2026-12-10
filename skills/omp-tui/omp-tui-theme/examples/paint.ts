/**
 * `Paint`: one styling facade for theme-backed AND theme-less output.
 *
 * Why: omp extensions render in three situations: (1) inside the TUI with a live `Theme`,
 * (2) in plain-text notifications / print mode / RPC / logs where there is NO theme, and
 * (3) after the user switched theme or symbol preset at runtime. Writing the layout once
 * against `Paint` makes all three identical in structure and only different in paint.
 *
 * Improvements over the worktrunk/swarm `paintWith()` copies:
 *  - one shared implementation instead of one per extension
 *  - the plain fallback IS omp's `ascii` symbol preset (`[ok] [!!] [~] ...`), not an invention
 *  - covers status / sep / box / tree / nav / bracket / spinner / bg, not just 4 fields
 *  - `paintFor()` memoizes per Theme instance (cheap to call every render) and therefore
 *    follows runtime theme switches as long as you pass the CURRENT theme each frame
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2: theme-class.ts (getters) and symbols.ts (ASCII_SYMBOLS).
 */
import type { Theme, ThemeBg, ThemeColor } from "@oh-my-pi/pi-tui";
import { Ellipsis } from "@oh-my-pi/pi-tui";

export type StatusKind =
	| "success"
	| "done"
	| "error"
	| "aborted"
	| "warning"
	| "info"
	| "pending"
	| "running"
	| "disabled"
	| "enabled";

/** Semantic color per status; same mapping as omp's own `formatStatusIcon` (render-utils.ts:291-312). */
export const STATUS_TOKEN: Record<StatusKind, ThemeColor> = {
	success: "success",
	done: "success",
	error: "error",
	aborted: "error",
	warning: "warning",
	info: "accent",
	running: "accent",
	pending: "muted",
	disabled: "dim",
	enabled: "accent",
};

export interface BoxGlyphs {
	topLeft: string;
	topRight: string;
	bottomLeft: string;
	bottomRight: string;
	horizontal: string;
	vertical: string;
}

export interface Paint {
	/** True when backed by a real Theme (colors, theme glyphs). False = plain ASCII, no escapes. */
	readonly themed: boolean;
	/** The underlying theme, for the rare call that needs the raw API. Undefined when plain. */
	readonly theme: Theme | undefined;

	// ---- color & style (identity when plain) ----
	fg(color: ThemeColor, text: string): string;
	bg(color: ThemeBg, text: string): string;
	bold(text: string): string;
	italic(text: string): string;
	underline(text: string): string;
	/** `text` painted with the semantic color of `kind`. */
	tone(kind: StatusKind, text: string): string;

	// ---- glyphs (never hardcode these characters) ----
	/** Bare status glyph, unstyled: `✔` / nerd icon / `[ok]`. */
	status(kind: StatusKind): string;
	/** Status glyph painted with its semantic color. */
	badge(kind: StatusKind): string;
	/** Separators. NOTE: `dot`, `slash`, `pipe` already contain surrounding spaces (` · `, ` - `). */
	readonly dot: string;
	readonly pipe: string;
	readonly slash: string;
	/** Horizontal rule glyph (1 cell). */
	readonly rule: string;
	readonly round: BoxGlyphs;
	readonly sharp: BoxGlyphs;
	readonly tree: { branch: string; last: string; vertical: string; hook: string };
	readonly cursor: string;
	readonly bullet: string;
	/** Ellipsis flavor to pass to truncateToWidth: unicode `…` when themed, `...` when plain. */
	readonly ellipsis: Ellipsis;
	/** Wrap in the theme's bracket pair (`⟦x⟧` unicode, `[x]` ascii). */
	bracket(text: string): string;
	/** Spinner glyph for a frame counter (any integer). */
	spinner(frame: number): string;
}

// ---------------------------------------------------------------------------
// Plain fallback: values mirror ASCII_SYMBOLS in pi-tui src/theme/symbols.ts:1173-1467.
// scripts/run-examples.ts asserts these stay equal to SYMBOL_PRESETS.ascii.
// ---------------------------------------------------------------------------
const PLAIN_STATUS: Record<StatusKind, string> = {
	success: "[ok]",
	error: "[!!]",
	warning: "[!]",
	info: "[i]",
	pending: "[*]",
	disabled: "[ ]",
	enabled: "[x]",
	running: "[~]",
	aborted: "[-]",
	done: "*",
};
const PLAIN_BOX: BoxGlyphs = {
	topLeft: "+",
	topRight: "+",
	bottomLeft: "+",
	bottomRight: "+",
	horizontal: "-",
	vertical: "|",
};
const PLAIN_SPINNER = ["|", "/", "-", "\\"];
const identity = (text: string): string => text;

/** Paint for contexts with no theme (notifications, print/RPC mode, logs, tests). Zero escapes. */
export const PLAIN_PAINT: Paint = {
	themed: false,
	theme: undefined,
	fg: (_c, t) => t,
	bg: (_c, t) => t,
	bold: identity,
	italic: identity,
	underline: identity,
	tone: (_k, t) => t,
	status: kind => PLAIN_STATUS[kind],
	badge: kind => PLAIN_STATUS[kind],
	dot: " - ",
	pipe: " | ",
	slash: " / ",
	rule: "-",
	round: PLAIN_BOX,
	sharp: PLAIN_BOX,
	tree: { branch: "|--", last: "'--", vertical: "|", hook: "`-" },
	cursor: ">",
	bullet: "*",
	ellipsis: Ellipsis.Ascii,
	bracket: t => `[${t}]`,
	spinner: frame => PLAIN_SPINNER[Math.abs(frame) % PLAIN_SPINNER.length] ?? "|",
};

function themedPaint(theme: Theme): Paint {
	const s = theme.status;
	const glyph: Record<StatusKind, string> = {
		success: s.success,
		done: s.done,
		error: s.error,
		aborted: s.aborted,
		warning: s.warning,
		info: s.info,
		pending: s.pending,
		running: s.running,
		disabled: s.disabled,
		enabled: s.enabled,
	};
	return {
		themed: true,
		theme,
		fg: (color, text) => theme.fg(color, text),
		bg: (color, text) => theme.bg(color, text),
		bold: text => theme.bold(text),
		italic: text => theme.italic(text),
		underline: text => theme.underline(text),
		tone: (kind, text) => theme.fg(STATUS_TOKEN[kind], text),
		status: kind => glyph[kind],
		badge: kind => theme.fg(STATUS_TOKEN[kind], glyph[kind]),
		dot: theme.sep.dot,
		pipe: theme.sep.pipe,
		slash: theme.sep.slash,
		rule: theme.boxSharp.horizontal,
		round: theme.boxRound,
		sharp: theme.boxSharp,
		tree: theme.tree,
		cursor: theme.nav.cursor,
		bullet: theme.format.bullet,
		// An ascii-preset theme should also get ascii ellipsis; otherwise `…` is fine everywhere.
		ellipsis: theme.getSymbolPreset() === "ascii" ? Ellipsis.Ascii : Ellipsis.Unicode,
		bracket: text => `${theme.format.bracketLeft}${text}${theme.format.bracketRight}`,
		spinner: frame => {
			const frames = theme.spinnerFrames;
			return frames[Math.abs(frame) % frames.length] ?? "";
		},
	};
}

const cache = new WeakMap<Theme, Paint>();

/**
 * Paint for `theme`, or `PLAIN_PAINT` when `theme` is undefined. Memoized per Theme instance,
 * so call it at the top of every `render()` with the CURRENT theme (see `liveTheme` in
 * themed-widget.ts): a runtime theme or symbol-preset switch creates a new Theme instance
 * and therefore a fresh Paint automatically.
 */
export function paintFor(theme: Theme | undefined): Paint {
	if (!theme) return PLAIN_PAINT;
	let paint = cache.get(theme);
	if (!paint) {
		paint = themedPaint(theme);
		cache.set(theme, paint);
	}
	return paint;
}
