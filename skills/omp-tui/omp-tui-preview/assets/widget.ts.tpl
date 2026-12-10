/**
 * {{Name}} widget: a status block above/below the prompt (ctx.ui.setWidget).
 *
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --widths 100,60,36           # see it, check widths
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --export previewEmpty        # empty state
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --symbols ascii --theme light
 *   bun {{SKILL}}/scripts/lint-widget.ts {{file}}                          # checklist as code
 *
 * Install: in your extension entry (package.json "omp.extensions"):
 *   import register{{Name}} from "./{{kebab}}";
 *   export default function (pi: ExtensionAPI) { register{{Name}}(pi); }
 *
 * Shape (house style of worktrunk/swarm): pure render fn -> Component wrapper -> factory ->
 * wiring. Data comes from a cached snapshot; render() never does I/O.
 */
import type { ExtensionAPI, ExtensionContext, Theme, ThemeColor } from "@oh-my-pi/pi-coding-agent";
import type { Component } from "@oh-my-pi/pi-tui";
import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";

{{PAINT}}

// ─── State (immutable snapshots: replace the object to update, never mutate) ───────────────────

export interface {{Name}}Item {
	id: string;
	label: string;
	tone: Tone;
	/** Short status text shown in its own column, e.g. "running". */
	status: string;
	/** Free-form dim tail, e.g. a path or message. Truncated first on narrow terminals. */
	detail?: string;
}

export interface {{Name}}State {
	title: string;
	items: readonly {{Name}}Item[];
}

export const EMPTY_STATE: {{Name}}State = { title: "{{kebab}}", items: [] };

/** How much vertical space the widget may use. `off` clears the widget entirely. */
export type {{Name}}Detail = "off" | "minimal" | "compact" | "full";
export const DETAILS: readonly {{Name}}Detail[] = ["off", "minimal", "compact", "full"];
export const nextDetail = (d: {{Name}}Detail): {{Name}}Detail => DETAILS[(DETAILS.indexOf(d) + 1) % DETAILS.length] ?? "compact";

// ─── Pure rendering ─────────────────────────────────────────────────────────────────────────────

function summary(state: {{Name}}State, paint: Paint): string {
	const failed = state.items.filter(i => i.tone === "failed").length;
	const busy = state.items.filter(i => i.tone === "busy").length;
	const parts = [paint.fg("muted", `${state.items.length} item${state.items.length === 1 ? "" : "s"}`)];
	if (busy > 0) parts.push(paint.fg("warning", `${busy} busy`));
	if (failed > 0) parts.push(paint.fg("error", `${failed} failed`));
	return parts.join(paint.dot);
}

/** One line: the headline status for the `minimal` level. */
export function render{{Name}}Minimal(state: {{Name}}State, width: number, paint: Paint): string[] {
	return [fit(`${paint.fg("muted", state.title)} ${summary(state, paint)}`, width)];
}

/** Header rule plus one aligned row per item; `attentionOnly` hides ok/idle rows (compact level). */
export function render{{Name}}Lines(
	state: {{Name}}State,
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
export function render{{Name}}(state: {{Name}}State, detail: Exclude<{{Name}}Detail, "off">, width: number, paint: Paint): string[] {
	if (detail === "minimal") return render{{Name}}Minimal(state, width, paint);
	return render{{Name}}Lines(state, width, paint, { attentionOnly: detail === "compact" });
}

// ─── Component ──────────────────────────────────────────────────────────────────────────────────

/**
 * Re-renders from the latest snapshot, but returns the SAME array while (state, detail, width, theme)
 * are unchanged: the engine uses reference equality to skip repainting stable rows (tui.ts:234-245).
 */
export class {{Name}}Component implements Component {
	#key: readonly unknown[] = [];
	#rows: readonly string[] = [];

	constructor(
		private readonly getState: () => {{Name}}State,
		private readonly getDetail: () => Exclude<{{Name}}Detail, "off">,
		private readonly theme?: Theme,
		private readonly padTop = false,
	) {}

	render(width: number): readonly string[] {
		const state = this.getState();
		const detail = this.getDetail();
		const key = [state, detail, width, this.padTop];
		if (key.every((v, i) => v === this.#key[i])) return this.#rows;
		const lines = render{{Name}}(state, detail, width, paintWith(this.theme));
		this.#key = key;
		this.#rows = this.padTop && lines.length > 0 ? ["", ...lines] : lines;
		return this.#rows;
	}

	invalidate(): void {
		this.#key = []; // theme/layout changed: force a rebuild on the next frame
	}
}

/** Factory for ctx.ui.setWidget(key, factory, { placement }). */
export function create{{Name}}Widget(
	getState: () => {{Name}}State,
	getDetail: () => Exclude<{{Name}}Detail, "off">,
	padTop = false,
): (tui: unknown, theme: Theme) => Component {
	return (_tui, theme) => new {{Name}}Component(getState, getDetail, theme, padTop);
}

// ─── Extension wiring ───────────────────────────────────────────────────────────────────────────

const WIDGET_KEY = "{{KEY}}";

export default function register{{Name}}(pi: ExtensionAPI): void {
	let state: {{Name}}State = EMPTY_STATE;
	let detail: {{Name}}Detail = "compact";
	/** The widget is only mounted when detail != "off"; narrow it for the factory. */
	const level = (): Exclude<{{Name}}Detail, "off"> => (detail === "off" ? "compact" : detail);

	const apply = (ctx: ExtensionContext): void => {
		if (detail === "off") {
			ctx.ui.setWidget(WIDGET_KEY, undefined); // widgets must be removable
			return;
		}
		ctx.ui.setWidget(WIDGET_KEY, create{{Name}}Widget(() => state, level, true), { placement: "belowEditor" });
	};

	// Update `state` from an event/timer/command with a NEW object, then call apply(ctx) once.
	pi.on("session_start", async (_event, ctx) => apply(ctx));

	pi.registerCommand("{{kebab}}-ui", {
		description: "Cycle the {{kebab}} widget detail level (off | minimal | compact | full)",
		handler: async (_args, ctx) => {
			detail = nextDetail(detail);
			apply(ctx);
			ctx.ui.notify(`{{kebab}} widget: ${detail}`, "info");
		},
	});
}

// ─── Preview fixtures (bun scripts/preview.ts <this file>) ─────────────────────────────────────

const SAMPLE: {{Name}}State = {
	title: "{{kebab}}",
	items: [
		{ id: "a", label: "build", tone: "ok", status: "done", detail: "12.4s" },
		{ id: "b", label: "tests", tone: "busy", status: "running", detail: "142/310 passing" },
		{ id: "c", label: "deploy-preview-environment", tone: "failed", status: "failed", detail: "exit 1: connection refused while contacting registry" },
		{ id: "d", label: "docs", tone: "idle", status: "queued" },
	],
};

/** Default preview: the real factory, full detail. */
export const preview = create{{Name}}Widget(() => SAMPLE, () => "full");
/** `--export previewEmpty` */
export const previewEmpty = create{{Name}}Widget(() => EMPTY_STATE, () => "full");
/** `--export previewCompact` */
export const previewCompact = create{{Name}}Widget(() => SAMPLE, () => "compact");
/** `--export previewMinimal` */
export const previewMinimal = create{{Name}}Widget(() => SAMPLE, () => "minimal");
