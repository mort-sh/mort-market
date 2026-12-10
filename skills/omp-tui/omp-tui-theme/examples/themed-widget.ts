/**
 * Complete reference extension: one pure renderer, three consumers.
 *
 *   renderStatusBlock(items, width, theme?)   pure: (data, width, theme|undefined) -> string[]
 *     - widget        ctx.ui.setWidget(key, (tui, theme) => component)   themed, live
 *     - notification  ctx.ui.notify(lines.join("\n"))                    theme-less (PLAIN_PAINT)
 *     - tests/CI      call it directly at width 40/80/120
 *
 * It demonstrates the golden rules from SKILL.md:
 *   1. only semantic tokens          (accent / success / warning / error / muted / dim / borderMuted)
 *   2. only theme glyphs             (paint.badge / paint.dot / paint.rule, never "✔" or "─")
 *   3. visibleWidth/truncateToWidth  (alignColumns + titledRule never exceed `width`)
 *   4. theme-less fallback           (PLAIN_PAINT = omp's ascii preset)
 *   5. runtime theme switches        (read ctx.ui.theme on every render, never cache the factory arg)
 *
 * Install as `~/.omp/agent/extensions/themed-widget.ts` (or a project extension) and run `/status-demo`.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { Component, Theme } from "@oh-my-pi/pi-tui";
import { truncateToWidth } from "@oh-my-pi/pi-tui";
import { count, diffStat, solidChip, statusLabel } from "./badge";
import { alignColumns } from "./columns";
import { type Paint, type StatusKind, paintFor } from "./paint";
import { keyHints, summaryRule, titledRule } from "./rules";

export interface Item {
	name: string;
	status: StatusKind;
	detail: string;
	added?: number;
	removed?: number;
}

/** Pure renderer. `theme` undefined => plain ASCII, zero escape codes. */
export function renderStatusBlock(items: readonly Item[], width: number, theme?: Theme): string[] {
	const paint: Paint = paintFor(theme);
	const done = items.filter(i => i.status === "success" || i.status === "done").length;
	const failed = items.filter(i => i.status === "error").length;

	const lines: string[] = [
		titledRule(paint, width, {
			title: "status-demo",
			hint: `${items.length} items${paint.dot}${failed} failed`,
		}),
	];

	if (items.length === 0) {
		lines.push(paint.fg("dim", " (nothing to show)"));
	} else {
		const rows = items.map(item => [
			paint.badge(item.status),
			paint.fg(item.status === "pending" ? "muted" : "text", item.name),
			paint.tone(item.status, item.status),
			diffStat(paint, item.added ?? 0, item.removed ?? 0),
			paint.fg("dim", item.detail),
		]);
		lines.push(
			...alignColumns(rows, {
				width,
				columns: [{}, { maxWidth: 24 }, {}, { align: "right" }, {}],
				flex: 4, // the free-text detail column absorbs narrow terminals
			}),
		);
	}

	lines.push(
		summaryRule(
			paint,
			width,
			`${done} done${paint.dot}${failed} failed`,
			failed > 0 ? "error" : "muted",
		),
	);
	lines.push(keyHints(paint, width, [["r", "refresh"], ["enter", "open"], ["esc", "close"]]));
	return lines.map(line => truncateToWidth(line, width, paint.ellipsis));
}

/** A tiny line-based component. `getTheme` is called per frame so theme switches apply instantly. */
class StatusWidget implements Component {
	constructor(
		private readonly getItems: () => readonly Item[],
		private readonly getTheme: () => Theme,
	) {}

	render(width: number): readonly string[] {
		return renderStatusBlock(this.getItems(), width, this.getTheme());
	}

	invalidate(): void {
		// Nothing cached: every frame re-renders from items + the current theme.
	}
}

const DEMO: Item[] = [
	{ name: "typecheck", status: "success", detail: "0 errors in 412 files", added: 0, removed: 0 },
	{ name: "unit tests", status: "running", detail: "128/240", added: 0, removed: 0 },
	{ name: "lint", status: "warning", detail: "3 warnings (autofixable)", added: 12, removed: 3 },
	{ name: "deploy 日本語", status: "error", detail: "exit code 1 after 14s; wide characters stay aligned", added: 0, removed: 7 },
	{ name: "docs", status: "pending", detail: "waiting for tests" },
];

export default function themedWidget(pi: ExtensionAPI): void {
	pi.registerCommand("status-demo", {
		description: "Show the themed status block widget and a plain-text notification",
		handler: async (_args: string, ctx: ExtensionContext) => {
			// Live theme: `ctx.ui.theme` is a getter over omp's active theme. The `theme` factory argument is a
			// snapshot taken when the widget is created and goes stale after a theme/symbol-preset switch.
			ctx.ui.setWidget("status-demo", () => new StatusWidget(() => DEMO, () => ctx.ui.theme));
			// Theme-less consumer of the SAME renderer:
			ctx.ui.notify(renderStatusBlock(DEMO, 72).join("\n"), "info");
			// One-off inline pieces from badge.ts, themed:
			const paint = paintFor(ctx.ui.theme);
			ctx.ui.notify(
				[statusLabel(paint, "success", "ready"), count(paint, 3, "file"), solidChip(paint, "beta", "accent")].join("  "),
				"info",
			);
		},
	});
}
