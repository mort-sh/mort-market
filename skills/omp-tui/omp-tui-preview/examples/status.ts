/**
 * Status widget: a status block above/below the prompt (ctx.ui.setWidget).
 *
 *   bun ../scripts/preview.ts status.ts --widths 100,60,36           # see it, check widths
 *   bun ../scripts/preview.ts status.ts --export previewEmpty        # empty state
 *   bun ../scripts/preview.ts status.ts --symbols ascii --theme light
 *   bun ../scripts/lint-widget.ts status.ts                          # checklist as code
 *
 * Install: in your extension entry (package.json "omp.extensions"):
 *   import registerStatus from "./status";
 *   export default function (pi: ExtensionAPI) { registerStatus(pi); }
 *
 * Shape (house style of worktrunk/swarm): pure render fn -> Component wrapper -> factory ->
 * wiring. Data comes from a cached snapshot; render() never does I/O.
 */
import type { ExtensionAPI, ExtensionContext, Theme, ThemeColor } from "@oh-my-pi/pi-coding-agent";
import type { Component } from "@oh-my-pi/pi-tui";
import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";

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

// ─── State (immutable snapshots: replace the object to update, never mutate) ───────────────────

export interface StatusItem {
	id: string;
	label: string;
	tone: Tone;
	/** Short status text shown in its own column, e.g. "running". */
	status: string;
	/** Free-form dim tail, e.g. a path or message. Truncated first on narrow terminals. */
	detail?: string;
}

export interface StatusState {
	title: string;
	items: readonly StatusItem[];
}

export const EMPTY_STATE: StatusState = { title: "status", items: [] };

/** How much vertical space the widget may use. `off` clears the widget entirely. */
export type StatusDetail = "off" | "minimal" | "compact" | "full";
export const DETAILS: readonly StatusDetail[] = ["off", "minimal", "compact", "full"];
export const nextDetail = (d: StatusDetail): StatusDetail => DETAILS[(DETAILS.indexOf(d) + 1) % DETAILS.length] ?? "compact";

// ─── Pure rendering ─────────────────────────────────────────────────────────────────────────────

function summary(state: StatusState, paint: Paint): string {
	const failed = state.items.filter(i => i.tone === "failed").length;
	const busy = state.items.filter(i => i.tone === "busy").length;
	const parts = [paint.fg("muted", `${state.items.length} item${state.items.length === 1 ? "" : "s"}`)];
	if (busy > 0) parts.push(paint.fg("warning", `${busy} busy`));
	if (failed > 0) parts.push(paint.fg("error", `${failed} failed`));
	return parts.join(paint.dot);
}

/** One line: the headline status for the `minimal` level. */
export function renderStatusMinimal(state: StatusState, width: number, paint: Paint): string[] {
	return [fit(`${paint.fg("muted", state.title)} ${summary(state, paint)}`, width)];
}

/** Header rule plus one aligned row per item; `attentionOnly` hides ok/idle rows (compact level). */
export function renderStatusLines(
	state: StatusState,
	width: number,
	paint: Paint,
	opts: { attentionOnly?: boolean } = {},
): string[] {
	if (width < 1) return [];
	const lines = [headerRule(paint, state.title, summary(state, paint), width)];
	if (state.items.length === 0) {
		lines.push(emptyRow(paint, "(no items)", width));
		return lines;
	}
	const rows = opts.attentionOnly ? state.items.filter(i => i.tone === "busy" || i.tone === "failed") : state.items;
	if (rows.length === 0) {
		lines.push(emptyRow(paint, "(all clear)", width));
		return lines;
	}
	// Column widths come from PLAIN text; styling is applied after padding.
	const markWidth = Math.max(...(["ok", "busy", "failed", "idle", "info"] as const).map(t => visibleWidth(paint.mark(t))));
	const labelWidth = Math.max(...rows.map(r => visibleWidth(r.label)));
	const statusWidth = Math.max(...rows.map(r => visibleWidth(r.status)));
	for (const row of rows) {
		const color: ThemeColor = row.tone === "failed" ? "error" : row.tone === "busy" ? "warning" : row.tone === "ok" ? "text" : "muted";
		const cols = [
			` ${padVisible(paint.mark(row.tone), markWidth)}`,
			paint.fg(color, padVisible(row.label, labelWidth)),
			// pad a column only when something follows it, so rows carry no trailing blanks
			paint.fg("muted", row.detail ? padVisible(row.status, statusWidth) : row.status),
		];
		if (row.detail) cols.push(paint.fg("dim", row.detail));
		lines.push(fit(cols.join("  "), width));
	}
	return lines;
}

/** Detail level -> rows. Shared by the Component and by plain-text callers (pass paintWith(undefined)). */
export function renderStatus(state: StatusState, detail: Exclude<StatusDetail, "off">, width: number, paint: Paint): string[] {
	if (detail === "minimal") return renderStatusMinimal(state, width, paint);
	return renderStatusLines(state, width, paint, { attentionOnly: detail === "compact" });
}

// ─── Component ──────────────────────────────────────────────────────────────────────────────────

/**
 * Re-renders from the latest snapshot, but returns the SAME array while (state, detail, width, theme)
 * are unchanged: the engine uses reference equality to skip repainting stable rows (tui.ts:234-245).
 */
export class StatusComponent implements Component {
	#key: readonly unknown[] = [];
	#rows: readonly string[] = [];

	constructor(
		private readonly getState: () => StatusState,
		private readonly getDetail: () => Exclude<StatusDetail, "off">,
		private readonly theme?: Theme,
		private readonly padTop = false,
	) {}

	render(width: number): readonly string[] {
		const state = this.getState();
		const detail = this.getDetail();
		const key = [state, detail, width, this.padTop];
		if (key.every((v, i) => v === this.#key[i])) return this.#rows;
		const lines = renderStatus(state, detail, width, paintWith(this.theme));
		this.#key = key;
		this.#rows = this.padTop && lines.length > 0 ? ["", ...lines] : lines;
		return this.#rows;
	}

	invalidate(): void {
		this.#key = []; // theme/layout changed: force a rebuild on the next frame
	}
}

/** Factory for ctx.ui.setWidget(key, factory, { placement }). */
export function createStatusWidget(
	getState: () => StatusState,
	getDetail: () => Exclude<StatusDetail, "off">,
	padTop = false,
): (tui: unknown, theme: Theme) => Component {
	return (_tui, theme) => new StatusComponent(getState, getDetail, theme, padTop);
}

// ─── Extension wiring ───────────────────────────────────────────────────────────────────────────

const WIDGET_KEY = "status";

export default function registerStatus(pi: ExtensionAPI): void {
	let state: StatusState = EMPTY_STATE;
	let detail: StatusDetail = "compact";
	/** The widget is only mounted when detail != "off"; narrow it for the factory. */
	const level = (): Exclude<StatusDetail, "off"> => (detail === "off" ? "compact" : detail);

	const apply = (ctx: ExtensionContext): void => {
		if (detail === "off") {
			ctx.ui.setWidget(WIDGET_KEY, undefined); // widgets must be removable
			return;
		}
		ctx.ui.setWidget(WIDGET_KEY, createStatusWidget(() => state, level, true), { placement: "belowEditor" });
	};

	// Update `state` from an event/timer/command with a NEW object, then call apply(ctx) once.
	pi.on("session_start", async (_event, ctx) => apply(ctx));

	pi.registerCommand("status-ui", {
		description: "Cycle the status widget detail level (off | minimal | compact | full)",
		handler: async (_args, ctx) => {
			detail = nextDetail(detail);
			apply(ctx);
			ctx.ui.notify(`status widget: ${detail}`, "info");
		},
	});
}

// ─── Preview fixtures (bun scripts/preview.ts <this file>) ─────────────────────────────────────

const SAMPLE: StatusState = {
	title: "status",
	items: [
		{ id: "a", label: "build", tone: "ok", status: "done", detail: "12.4s" },
		{ id: "b", label: "tests", tone: "busy", status: "running", detail: "142/310 passing" },
		{ id: "c", label: "deploy-preview-environment", tone: "failed", status: "failed", detail: "exit 1: connection refused while contacting registry" },
		{ id: "d", label: "docs", tone: "idle", status: "queued" },
	],
};

/** Default preview: the real factory, full detail. */
export const preview = createStatusWidget(() => SAMPLE, () => "full");
/** `--export previewEmpty` */
export const previewEmpty = createStatusWidget(() => EMPTY_STATE, () => "full");
/** `--export previewCompact` */
export const previewCompact = createStatusWidget(() => SAMPLE, () => "compact");
/** `--export previewMinimal` */
export const previewMinimal = createStatusWidget(() => SAMPLE, () => "minimal");
