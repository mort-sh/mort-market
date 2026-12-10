/**
 * Pure rendering for the widget: no I/O, no ExtensionAPI. One layout, two skins (`Paint`): a real `Theme` for the TUI,
 * or `undefined` for plain ASCII (notifications, print mode, tests). Every row is `truncateToWidth`-ed.
 */
import type { Theme, ThemeColor } from "@oh-my-pi/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";
import { formatDuration } from "@oh-my-pi/pi-utils";
import type { Detail } from "./settings";

export interface ToolRun {
	name: string;
	state: "running" | "ok" | "error";
	startedAt: number;
	ms?: number;
}

export interface Stats {
	startedAt: number;
	turns: number;
	errors: number;
	runs: ToolRun[]; // newest last, capped by the caller
}

export const freshStats = (now = Date.now()): Stats => ({ startedAt: now, turns: 0, errors: 0, runs: [] });

interface Paint {
	fg(color: ThemeColor, text: string): string;
	bold(text: string): string;
	marker(state: ToolRun["state"]): string;
	dot: string;
	rule: string;
}

export function paintWith(theme?: Theme): Paint {
	if (!theme) {
		const plain = { running: "[~]", ok: "[ok]", error: "[!!]" } as const;
		return { fg: (_c, t) => t, bold: t => t, marker: s => plain[s], dot: " - ", rule: "-" };
	}
	return {
		fg: (c, t) => theme.fg(c, t),
		bold: t => theme.bold(t),
		marker: s =>
			s === "running"
				? theme.fg("warning", theme.status.running)
				: s === "ok"
					? theme.fg("success", theme.status.success)
					: theme.fg("error", theme.status.error),
		dot: theme.sep.dot,
		rule: theme.boxSharp.horizontal,
	};
}

const padVisible = (text: string, width: number) => text + " ".repeat(Math.max(0, width - visibleWidth(text)));

function summary(stats: Stats, paint: Paint, now: number): string[] {
	const parts = [paint.fg("muted", `${stats.turns} turn${stats.turns === 1 ? "" : "s"}`)];
	if (stats.errors > 0) parts.push(paint.fg("error", `${stats.errors} failed`));
	parts.push(paint.fg("dim", formatDuration(now - stats.startedAt)));
	return parts;
}

/** `minimal`: exactly one line. */
export function renderMinimal(stats: Stats, theme?: Theme, now = Date.now()): string[] {
	const paint = paintWith(theme);
	const last = stats.runs.at(-1);
	const tail = last ? ` ${paint.marker(last.state)} ${paint.fg("text", last.name)}` : "";
	return [`${paint.fg("muted", "my-ext")} ${summary(stats, paint, now).join(paint.dot)}${tail}`];
}

/** `compact` (onlyLast) and `full`: titled rule, then aligned rows. */
export function renderBlock(
	stats: Stats,
	width: number,
	theme: Theme | undefined,
	opts: { onlyLast?: boolean; now?: number } = {},
): string[] {
	const paint = paintWith(theme);
	const now = opts.now ?? Date.now();
	const label = ` ${paint.bold("my-ext")} `;
	const hint = ` ${summary(stats, paint, now).join(paint.dot)} `;
	const fill = Math.max(0, width - visibleWidth(label) - visibleWidth(hint));
	const lines = [
		truncateToWidth(
			paint.fg("accent", label) +
				paint.fg("borderMuted", paint.rule.repeat(fill)) +
				paint.fg(stats.errors > 0 ? "warning" : "muted", hint),
			width,
		),
	];
	if (stats.runs.length === 0) {
		lines.push(paint.fg("dim", " (no tool calls yet)")); // explicit empty state, never a blank widget
		return lines;
	}
	const rows = opts.onlyLast ? stats.runs.slice(-1) : stats.runs;
	const nameWidth = Math.min(24, Math.max(...rows.map(r => visibleWidth(r.name)))); // cap: long names must not push the timing column off
	const msWidth = Math.max(...rows.map(r => (r.ms === undefined ? 0 : formatDuration(r.ms).length)));
	for (const run of rows) {
		const color: ThemeColor = run.state === "error" ? "error" : run.state === "running" ? "warning" : "text";
		const cols = [
			` ${paint.marker(run.state)} ${paint.fg(color, padVisible(truncateToWidth(run.name, nameWidth), nameWidth))}`,
		];
		if (run.ms !== undefined) cols.push(paint.fg("dim", padVisible(formatDuration(run.ms), msWidth)));
		lines.push(truncateToWidth(cols.join("  ").trimEnd(), width));
	}
	return lines;
}

/** The widget body for a detail level (`off` renders nothing: the caller removes the widget instead). */
export function renderWidget(
	detail: Detail,
	stats: Stats,
	width: number,
	theme: Theme | undefined,
	padTop: boolean,
): string[] {
	if (detail === "off") return [];
	const lines =
		detail === "minimal"
			? renderMinimal(stats, theme).map(l => truncateToWidth(l, width))
			: renderBlock(stats, width, theme, { onlyLast: detail === "compact" });
	return padTop && lines.length > 0 ? ["", ...lines] : lines; // breathing room above the prompt line
}
