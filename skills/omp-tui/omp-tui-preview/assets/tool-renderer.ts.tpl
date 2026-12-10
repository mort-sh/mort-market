/**
 * {{Name}} tool renderers: how the `{{kebab}}` tool CALL and RESULT look in the transcript
 * (registerTool({ renderCall, renderResult })). Collapsed by default, expandable, streaming-aware.
 *
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --widths 100,50                  # collapsed result
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --export previewExpanded
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --export previewPartial --keys "wait:150"
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --export previewError --theme none
 *
 * Install: import register{{Name}} from "./{{kebab}}";  export default (pi: ExtensionAPI) => register{{Name}}(pi);
 */
import type { Static } from "@oh-my-pi/pi-ai";
import type { ExtensionAPI, Theme, ThemeColor, ToolRenderResultOptions } from "@oh-my-pi/pi-coding-agent";
import type { Component } from "@oh-my-pi/pi-tui";
import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";

{{PAINT}}

// ─── Data contract (what execute() puts in `details`) ──────────────────────────────────────────

export interface {{Name}}Args {
	target: string;
	mode?: string;
}

export interface {{Name}}Row {
	label: string;
	tone: Tone;
	detail?: string;
}

export type {{Name}}Details = { kind: "ok"; rows: readonly {{Name}}Row[] } | { kind: "error"; message: string };

/** Rows shown while collapsed. Keep results scannable; the full data stays one expand away. */
const COLLAPSED_ROWS = 5;

// ─── Pure rendering ─────────────────────────────────────────────────────────────────────────────

export function render{{Name}}CallLines(args: {{Name}}Args, width: number, paint: Paint): string[] {
	const mode = args.mode ? paint.fg("dim", ` (${args.mode})`) : "";
	return [fit(`${paint.bold(paint.fg("text", "{{Name}}"))} ${paint.fg("accent", args.target)}${mode}`, width)];
}

export function render{{Name}}ResultLines(
	details: {{Name}}Details | undefined,
	options: Pick<ToolRenderResultOptions, "expanded" | "isPartial"> & { spinner?: string },
	width: number,
	paint: Paint,
): string[] {
	if (width < 1) return [];
	if (options.isPartial) return [fit(`${paint.fg("warning", options.spinner ?? paint.mark("busy"))} ${paint.fg("muted", "working...")}`, width)];
	if (!details) return [emptyRow(paint, "(no result)", width)];
	if (details.kind === "error") {
		const [first = "", ...rest] = details.message.split(/\r?\n/);
		const lines = [fit(`${paint.mark("failed")} ${paint.fg("error", first)}`, width)];
		if (options.expanded) for (const r of rest) lines.push(fit(`   ${paint.fg("dim", r)}`, width));
		return lines;
	}
	if (details.rows.length === 0) return [emptyRow(paint, "(no results)", width)];

	const failed = details.rows.filter(r => r.tone === "failed").length;
	const head = `${paint.mark(failed ? "failed" : "ok")} ${paint.fg("muted", `${details.rows.length} result${details.rows.length === 1 ? "" : "s"}`)}`;
	const lines = [fit(failed ? `${head}${paint.dot}${paint.fg("error", `${failed} failed`)}` : head, width)];
	const shown = options.expanded ? details.rows : details.rows.slice(0, COLLAPSED_ROWS);
	const markWidth = Math.max(...(["ok", "busy", "failed", "idle", "info"] as const).map(t => visibleWidth(paint.mark(t))));
	const labelWidth = Math.max(...shown.map(r => visibleWidth(r.label)));
	for (const row of shown) {
		const color: ThemeColor = row.tone === "failed" ? "error" : "text";
		const cols = [`  ${padVisible(paint.mark(row.tone), markWidth)}`, paint.fg(color, row.detail ? padVisible(row.label, labelWidth) : row.label)];
		if (row.detail) cols.push(paint.fg("dim", row.detail));
		lines.push(fit(cols.join("  "), width));
	}
	const hidden = details.rows.length - shown.length;
	if (hidden > 0) lines.push(fit(paint.fg("dim", `  ... ${hidden} more (expand to see all)`), width));
	return lines;
}

// ─── Components ─────────────────────────────────────────────────────────────────────────────────

/** Width-aware, recomputed every frame (cheap + pure), so it never goes stale across resizes. */
class Lines implements Component {
	constructor(private readonly build: (width: number) => string[]) {}
	render(width: number): readonly string[] {
		return this.build(width);
	}
	invalidate(): void {}
}

export function render{{Name}}Call(args: {{Name}}Args, theme: Theme): Component {
	const paint = paintWith(theme);
	return new Lines(width => render{{Name}}CallLines(args, width, paint));
}

export function render{{Name}}Result(
	details: {{Name}}Details | undefined,
	options: ToolRenderResultOptions,
	theme: Theme,
): Component {
	const paint = paintWith(theme);
	const frames = theme.spinnerFrames;
	const spinner = frames.length > 0 ? frames[(options.spinnerFrame ?? 0) % frames.length] : undefined;
	return new Lines(width => render{{Name}}ResultLines(details, { ...options, spinner }, width, paint));
}

// ─── Extension wiring ───────────────────────────────────────────────────────────────────────────

export default function register{{Name}}(pi: ExtensionAPI): void {
	const z = pi.zod;
	const params = z.object({
		target: z.string().describe("What to operate on"),
		mode: z.string().optional().describe("Optional mode"),
	});

	pi.registerTool({
		name: "{{kebab}}",
		label: "{{Name}}",
		description: "Describe, for the model, what this tool does and when to call it.",
		parameters: params,
		renderCall: (args, _options, theme) => render{{Name}}Call(args as {{Name}}Args, theme),
		renderResult: (result, options, theme) => render{{Name}}Result(result.details as {{Name}}Details | undefined, options, theme),
		async execute(_toolCallId, input: Static<typeof params>) {
			const details: {{Name}}Details = { kind: "ok", rows: [{ label: input.target, tone: "ok", detail: input.mode ?? "default" }] };
			return { content: [{ type: "text", text: JSON.stringify(details) }], details };
		},
	});
}

// ─── Preview fixtures ───────────────────────────────────────────────────────────────────────────

const ROWS: {{Name}}Row[] = [
	{ label: "src/render.ts", tone: "ok", detail: "+42 -7" },
	{ label: "src/extension.ts", tone: "ok", detail: "+3 -1" },
	{ label: "test/render.test.ts", tone: "failed", detail: "2 failing" },
	{ label: "README.md", tone: "idle" },
	{ label: "package.json", tone: "ok", detail: "+1" },
	{ label: "docs/design/very-long-file-name-that-needs-truncation-on-narrow-terminals.md", tone: "ok", detail: "+120" },
	{ label: "scripts/install.ts", tone: "ok" },
];
const OK: {{Name}}Details = { kind: "ok", rows: ROWS };
const collapsed: ToolRenderResultOptions = { expanded: false, isPartial: false };

/** Default preview: collapsed result. */
export const preview = (_tui: unknown, theme: Theme): Component => render{{Name}}Result(OK, collapsed, theme);
export const previewExpanded = (_tui: unknown, theme: Theme): Component => render{{Name}}Result(OK, { ...collapsed, expanded: true }, theme);
export const previewPartial = (_tui: unknown, theme: Theme): Component => render{{Name}}Result(undefined, { ...collapsed, isPartial: true }, theme);
export const previewError = (_tui: unknown, theme: Theme): Component =>
	render{{Name}}Result({ kind: "error", message: "connection refused\nretried 3 times\nlast attempt: 2s ago" }, { ...collapsed, expanded: true }, theme);
export const previewEmpty = (_tui: unknown, theme: Theme): Component => render{{Name}}Result({ kind: "ok", rows: [] }, collapsed, theme);
export const previewCall = (_tui: unknown, theme: Theme): Component => render{{Name}}Call({ target: "src/**/*.ts", mode: "dry-run" }, theme);
