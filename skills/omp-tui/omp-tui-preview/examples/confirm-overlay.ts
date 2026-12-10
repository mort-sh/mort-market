/**
 * Confirm overlay: a keyboard-driven modal opened with ctx.ui.custom(..., { overlay: true }).
 * Resolves with the user's choice, or `undefined` on Esc.
 *
 *   bun ../scripts/preview.ts confirm-overlay.ts --widths 70,40
 *   bun ../scripts/preview.ts confirm-overlay.ts --keys "right,left,enter"   # watch selection move + done()
 *   bun ../scripts/lint-widget.ts confirm-overlay.ts
 *
 * Install: import registerConfirm from "./confirm";  export default (pi: ExtensionAPI) => registerConfirm(pi);
 *
 * Input goes through matchesKey/Key (never raw "\x1b[A" compares) so user keybindings and the
 * kitty/legacy encodings both work.
 */
import type { ExtensionAPI, ExtensionCommandContext, Theme, ThemeColor } from "@oh-my-pi/pi-coding-agent";
import type { Component } from "@oh-my-pi/pi-tui";
import { Key, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@oh-my-pi/pi-tui";

// ─── Paint: one layout function serves the themed TUI and plain-text paths ───────────────────
// Everything visual goes through `Paint`. `paintWith(undefined)` is the themeless fallback
// (notifications, print mode, RPC): ASCII markers, no color. Never write ANSI/hex/box glyphs by hand.

/** Semantic row state. Color AND glyph differ per tone, so meaning never rides on color alone. */
export type Tone = "ok" | "busy" | "failed" | "idle" | "info";

const TONE_COLOR: Record<Tone, ThemeColor> = {
	ok: "success",
	busy: "warning",
	failed: "error",
	idle: "muted",
	info: "accent",
};
const ASCII_MARK: Record<Tone, string> = { ok: "[ok]", busy: "[~]", failed: "[!!]", idle: "[ ]", info: "[i]" };

export interface Paint {
	fg(color: ThemeColor, text: string): string;
	bold(text: string): string;
	/** Tone glyph, colored. Width differs per symbol preset, so measure it with visibleWidth(). */
	mark(tone: Tone): string;
	/** Separator for joined summary fragments ("3 items · 1 failed"). */
	dot: string;
	/** Single-cell horizontal rule glyph. */
	rule: string;
	/** Selection cursor for interactive lists. */
	cursor: string;
	/** Rounded box glyphs (ASCII `+ - |` when themeless or when the preset is ascii). */
	box: { tl: string; tr: string; bl: string; br: string; h: string; v: string };
}

const ASCII_BOX = { tl: "+", tr: "+", bl: "+", br: "+", h: "-", v: "|" };

export function paintWith(theme?: Theme): Paint {
	if (!theme) {
		return { fg: (_color, text) => text, bold: text => text, mark: tone => ASCII_MARK[tone], dot: " - ", rule: "-", cursor: ">", box: ASCII_BOX };
	}
	const glyph: Record<Tone, string> = {
		ok: theme.status.success,
		busy: theme.status.running,
		failed: theme.status.error,
		idle: theme.status.pending,
		info: theme.status.info,
	};
	return {
		fg: (color, text) => theme.fg(color, text),
		bold: text => theme.bold(text),
		mark: tone => theme.fg(TONE_COLOR[tone], glyph[tone]),
		dot: theme.sep.dot,
		rule: theme.boxSharp.horizontal,
		cursor: theme.nav.cursor,
		box: {
			tl: theme.boxRound.topLeft,
			tr: theme.boxRound.topRight,
			bl: theme.boxRound.bottomLeft,
			br: theme.boxRound.bottomRight,
			h: theme.boxRound.horizontal,
			v: theme.boxRound.vertical,
		},
	};
}

/** Pad STYLED or plain text to `width` cells (String.padEnd would count ANSI bytes). */
export function padVisible(text: string, width: number): string {
	return text + " ".repeat(Math.max(0, width - visibleWidth(text)));
}

/** Last step of every row builder: no trailing blanks, never wider than the terminal. */
export function fit(line: string, width: number): string {
	return truncateToWidth(line.trimEnd(), width);
}

/** Titled rule: ` title ───────── hint `, right-aligned hint, always exactly <= width. */
export function headerRule(paint: Paint, title: string, hint: string, width: number): string {
	const label = ` ${paint.bold(title)} `;
	const tail = hint ? ` ${hint} ` : "";
	const fill = Math.max(0, width - visibleWidth(label) - visibleWidth(tail));
	return fit(paint.fg("accent", label) + paint.fg("borderMuted", paint.rule.repeat(fill)) + tail, width);
}

/** Dim explicit empty-state row, never a blank widget. */
export function emptyRow(paint: Paint, text: string, width: number): string {
	return fit(paint.fg("dim", ` ${text}`), width);
}

/** Left-pad block used by overlays: indent every row by `n` cells. */
export const indent = (rows: string[], n: number): string[] => rows.map(r => " ".repeat(n) + r);

/** Bordered block: top border with an inline title, side borders, bottom border. Each row is exactly `width` cells. */
export function frame(paint: Paint, title: string, body: readonly string[], width: number, borderColor: ThemeColor = "borderAccent"): string[] {
	if (width < 4) return body.map(r => fit(r, width));
	const inner = width - 2;
	const b = (s: string) => paint.fg(borderColor, s);
	const label = title ? ` ${paint.bold(title)} ` : "";
	const top = b(paint.box.tl) + paint.fg("accent", label) + b(paint.box.h.repeat(Math.max(0, inner - visibleWidth(label)))) + b(paint.box.tr);
	const rows = body.map(r => b(paint.box.v) + padVisible(truncateToWidth(r, inner), inner) + b(paint.box.v));
	return [fit(top, width), ...rows, b(paint.box.bl + paint.box.h.repeat(inner) + paint.box.br)];
}

// ─── Model ──────────────────────────────────────────────────────────────────────────────────────

export interface ConfirmChoice {
	value: string;
	label: string;
	/** Visual weight of the choice; `danger` is drawn in the error color. */
	kind?: "default" | "danger";
}

export interface ConfirmSpec {
	title: string;
	body: string;
	tone?: Tone;
	choices: readonly ConfirmChoice[];
}

// ─── Pure rendering ─────────────────────────────────────────────────────────────────────────────

/** Pure: spec + cursor -> bordered rows, each exactly `width` cells. */
export function renderConfirmLines(spec: ConfirmSpec, selected: number, width: number, paint: Paint): string[] {
	const inner = Math.max(1, width - 4);
	const body: string[] = [""];
	if (!spec.body.trim()) body.push(paint.fg("dim", " (nothing to show)"));
	for (const row of wrapTextWithAnsi(spec.body, inner)) body.push(` ${row}`);
	body.push("");
	if (spec.choices.length === 0) {
		body.push(emptyRow(paint, "(no choices)", width));
	} else {
		const buttons = spec.choices.map((c, i) => {
			const color: ThemeColor = c.kind === "danger" ? "error" : "accent";
			const label = `${i === selected ? paint.cursor : " "} ${c.label}`;
			return i === selected ? paint.bold(paint.fg(color, label)) : paint.fg("muted", label);
		});
		body.push(` ${buttons.join("   ")}`);
	}
	body.push("");
	body.push(paint.fg("dim", ` tab/arrows choose${paint.dot}enter confirm${paint.dot}esc cancel`));
	const title = `${paint.mark(spec.tone ?? "info")} ${spec.title}`;
	return frame(paint, title, body, width, spec.tone === "failed" ? "error" : "borderAccent");
}

// ─── Component ──────────────────────────────────────────────────────────────────────────────────

export class ConfirmDialog implements Component {
	#selected = 0;

	constructor(
		private readonly spec: ConfirmSpec,
		private readonly done: (result: string | undefined) => void,
		private readonly theme?: Theme,
		private readonly requestRender: () => void = () => undefined,
	) {}

	render(width: number): readonly string[] {
		return renderConfirmLines(this.spec, this.#selected, width, paintWith(this.theme)).map(r => truncateToWidth(r, width));
	}

	handleInput(data: string): void {
		const n = this.spec.choices.length;
		if (matchesKey(data, Key.escape)) return this.done(undefined);
		if (n === 0) return;
		if (matchesKey(data, Key.right) || matchesKey(data, Key.tab)) this.#selected = (this.#selected + 1) % n;
		else if (matchesKey(data, Key.left) || matchesKey(data, Key.shift("tab"))) this.#selected = (this.#selected + n - 1) % n;
		else if (matchesKey(data, Key.enter)) return this.done(this.spec.choices[this.#selected]?.value);
		else return;
		this.requestRender();
	}

	invalidate(): void {}
}

// ─── Extension wiring ───────────────────────────────────────────────────────────────────────────

/** Open the dialog; resolves to the chosen `value` or undefined (Esc). Works from any command handler. */
export function showConfirm(ctx: ExtensionCommandContext, spec: ConfirmSpec): Promise<string | undefined> {
	return ctx.ui.custom<string | undefined>(
		(tui, theme, _keybindings, done) => new ConfirmDialog(spec, done, theme, () => tui.requestRender()),
		{ overlay: true, overlayOptions: { width: "60%", minWidth: 44, maxHeight: "80%", anchor: "center" } },
	);
}

export default function registerConfirm(pi: ExtensionAPI): void {
	pi.registerCommand("confirm", {
		description: "Open the confirm dialog",
		handler: async (_args, ctx) => {
			const answer = await showConfirm(ctx, SAMPLE);
			ctx.ui.notify(answer ? `confirm: chose ${answer}` : "confirm: cancelled", "info");
		},
	});
}

// ─── Preview fixtures ───────────────────────────────────────────────────────────────────────────

const SAMPLE: ConfirmSpec = {
	title: "Confirm action",
	tone: "busy",
	body: "This will rewrite 14 files in the current worktree. Uncommitted changes are kept; the branch is not deleted.",
	choices: [
		{ value: "apply", label: "Apply" },
		{ value: "skip", label: "Skip" },
		{ value: "discard", label: "Discard", kind: "danger" },
	],
};

/** Default preview factory: shape of ctx.ui.custom(factory). Try --keys "right,right,enter". */
export const preview = (_tui: unknown, theme: Theme, _kb: unknown, done: (v: string | undefined) => void): Component =>
	new ConfirmDialog(SAMPLE, done, theme);

/** `--export previewEmpty` */
export const previewEmpty = (_tui: unknown, theme: Theme, _kb: unknown, done: (v: string | undefined) => void): Component =>
	new ConfirmDialog({ title: "Nothing here", body: "", choices: [] }, done, theme);
