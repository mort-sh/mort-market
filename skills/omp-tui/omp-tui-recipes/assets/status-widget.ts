/**
 * TEMPLATE status-widget: an always-visible, themed status block with detail levels and a /acme-ui command.
 * Pattern from: worktrunk-extension (src/render.ts, src/ui-settings.ts, src/extension.ts) and swarm-extension.
 *
 * USE FOR  a passive "what is going on" block above/below the prompt (git, jobs, budget, mode, queue).
 * COPY     cp status-widget.ts <project>/src/extension.ts   (or try it: omp -e ./status-widget.ts)
 * CHANGE   1) LABEL/WIDGET_KEY/COMMAND/SETTINGS_FILE  2) `Stats` + the event handlers that feed it
 *          3) the layout functions (minimal / compact / full)  4) DEFAULT_SETTINGS (detail, position)
 * KEEP     session_start AND session_switch (/new and /resume wipe widgets), the Paint (themed vs plain) split,
 *          truncateToWidth on every row, a visible empty state, getters read at render time (no work in render),
 *          requestRender() instead of re-creating the widget, persisted settings with per-field fallback,
 *          and the host-style `/name-ui` subcommands + completions.
 * RULES    header = " label " + borderMuted rule + " dot-joined hint "; markers come from theme.status.*;
 *          colours are semantic tokens only (success/warning/error/muted/dim/accent); never hardcode ANSI or glyphs.
 * Verified against @oh-my-pi/pi-tui 18.12.2 / pi-coding-agent 18.12.2 (setWidget factory = (tui, theme) => Component).
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type {
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
	ExtensionUiComponent,
	Theme,
	ThemeColor,
} from "@oh-my-pi/pi-coding-agent";
import { getAgentDir } from "@oh-my-pi/pi-coding-agent";
import type { AutocompleteItem, TUI } from "@oh-my-pi/pi-tui";
import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";
import { formatDuration } from "@oh-my-pi/pi-utils";

// ---------------------------------------------------------------------------------------------------------------
// Identity: rename these constants (and the command registration below) first.
// ---------------------------------------------------------------------------------------------------------------
const LABEL = "Acme";
const WIDGET_KEY = "acme-status";
const COMMAND = "acme-ui";
const SETTINGS_FILE = "acme-extension.json";

// ---------------------------------------------------------------------------------------------------------------
// Settings: detail level + placement, persisted as JSON in omp's agent dir. Missing/garbled files fall back per field.
// ---------------------------------------------------------------------------------------------------------------
export const DETAILS = ["off", "minimal", "compact", "full"] as const;
export type Detail = (typeof DETAILS)[number];
export const POSITIONS = ["above", "below"] as const;
export type Position = (typeof POSITIONS)[number];
export interface Settings {
	detail: Detail;
	position: Position;
}
export const DEFAULT_SETTINGS: Settings = { detail: "full", position: "below" };

const isDetail = (v: unknown): v is Detail => DETAILS.includes(v as Detail);
const isPosition = (v: unknown): v is Position => POSITIONS.includes(v as Position);
const settingsPath = () => path.join(getAgentDir(), SETTINGS_FILE);

export async function loadSettings(file = settingsPath()): Promise<Settings> {
	let raw: unknown;
	try {
		raw = JSON.parse(await fs.readFile(file, "utf8"));
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
	const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	return {
		detail: isDetail(data.detail) ? data.detail : DEFAULT_SETTINGS.detail,
		position: isPosition(data.position) ? data.position : DEFAULT_SETTINGS.position,
	};
}

export async function saveSettings(settings: Settings, file = settingsPath()): Promise<void> {
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, `${JSON.stringify(settings, null, "\t")}\n`, "utf8");
}

// ---------------------------------------------------------------------------------------------------------------
// Data model: replace with your own snapshot. Handlers mutate it, render functions only read it.
// ---------------------------------------------------------------------------------------------------------------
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
	runs: ToolRun[]; // newest last, capped
}
const MAX_RUNS = 6;
export const freshStats = (): Stats => ({ startedAt: Date.now(), turns: 0, errors: 0, runs: [] });

// ---------------------------------------------------------------------------------------------------------------
// Paint: one layout, two skins. `theme === undefined` gives plain ASCII for notify()/print mode/tests.
// ---------------------------------------------------------------------------------------------------------------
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

/** " label ──────── hint ": the shared header row. Colour the hint by overall health. */
function header(width: number, paint: Paint, hintParts: string[], hintColor: ThemeColor = "muted"): string {
	const label = ` ${paint.bold(LABEL.toLowerCase())} `;
	const hint = ` ${hintParts.join(paint.dot)} `;
	const fill = Math.max(0, width - visibleWidth(label) - visibleWidth(hint));
	return truncateToWidth(
		paint.fg("accent", label) + paint.fg("borderMuted", paint.rule.repeat(fill)) + paint.fg(hintColor, hint),
		width,
	);
}

function summaryParts(stats: Stats, paint: Paint, now: number): string[] {
	const parts = [paint.fg("muted", `${stats.turns} turn${stats.turns === 1 ? "" : "s"}`)];
	if (stats.errors > 0) parts.push(paint.fg("error", `${stats.errors} failed`));
	parts.push(paint.fg("dim", formatDuration(now - stats.startedAt)));
	return parts;
}

/** minimal: exactly one line, no rule. */
export function renderMinimal(stats: Stats, theme?: Theme, now = Date.now()): string[] {
	const paint = paintWith(theme);
	const last = stats.runs.at(-1);
	const tail = last ? ` ${paint.marker(last.state)} ${paint.fg("text", last.name)}` : "";
	return [`${paint.fg("muted", LABEL.toLowerCase())} ${summaryParts(stats, paint, now).join(paint.dot)}${tail}`];
}

/** compact: header + the last row. full: header + every row. Every row is width-safe. */
export function renderBlock(
	stats: Stats,
	width: number,
	theme: Theme | undefined,
	opts: { onlyLast?: boolean; now?: number } = {},
): string[] {
	const paint = paintWith(theme);
	const now = opts.now ?? Date.now();
	const lines = [header(width, paint, summaryParts(stats, paint, now), stats.errors > 0 ? "warning" : "muted")];
	if (stats.runs.length === 0) {
		lines.push(paint.fg("dim", " (no tool calls yet)")); // explicit empty state, never a blank widget
		return lines;
	}
	const rows = opts.onlyLast ? stats.runs.slice(-1) : stats.runs;
	const nameW = Math.min(24, Math.max(...rows.map(r => visibleWidth(r.name)))); // cap: long names must not push the timing column off
	const msW = Math.max(...rows.map(r => (r.ms === undefined ? 0 : formatDuration(r.ms).length)));
	for (const run of rows) {
		const color: ThemeColor = run.state === "error" ? "error" : run.state === "running" ? "warning" : "text";
		const ms = run.ms === undefined ? "" : formatDuration(run.ms);
		const cols = [
			` ${paint.marker(run.state)} ${paint.fg(color, padVisible(truncateToWidth(run.name, nameW), nameW))}`,
		];
		if (ms) cols.push(paint.fg("dim", padVisible(ms, msW)));
		lines.push(truncateToWidth(cols.join("  ").trimEnd(), width)); // trimEnd: no invisible trailing padding
	}
	return lines;
}

// ---------------------------------------------------------------------------------------------------------------
// Widget component: renders from live getters; never does I/O. `invalidate` has nothing cached.
// ---------------------------------------------------------------------------------------------------------------
class StatusWidget implements ExtensionUiComponent {
	constructor(
		private readonly theme: Theme,
		private readonly getStats: () => Stats,
		private readonly getSettings: () => Settings,
		private readonly onDispose: () => void,
	) {}

	render(width: number): string[] {
		const { detail, position } = this.getSettings();
		const stats = this.getStats();
		let lines: string[];
		if (detail === "minimal") lines = renderMinimal(stats, this.theme).map(l => truncateToWidth(l, width));
		else lines = renderBlock(stats, width, this.theme, { onlyLast: detail === "compact" });
		return position === "below" && lines.length > 0 ? ["", ...lines] : lines; // breathing room above the prompt line
	}

	invalidate(): void {}

	/** Called by the host when the widget is replaced/removed: release timers/refs here. */
	dispose(): void {
		this.onDispose();
	}
}

// ---------------------------------------------------------------------------------------------------------------
// /acme-ui: subcommands with native-style completions (`value` = full replacement text incl. trailing space).
// ---------------------------------------------------------------------------------------------------------------
const SUBCOMMANDS: Record<string, { description: string; values?: readonly string[] }> = {
	detail: { description: "How much to show", values: DETAILS },
	position: { description: "Above or below the prompt", values: POSITIONS },
	cycle: { description: "Next detail level" },
	status: { description: "Show current settings" },
};

export function completeArgs(prefix: string): AutocompleteItem[] | null {
	const sp = prefix.indexOf(" ");
	if (sp === -1) {
		const hits = Object.entries(SUBCOMMANDS)
			.filter(([name]) => name.startsWith(prefix.toLowerCase()))
			.map(([name, def]) => ({ value: `${name} `, label: name, description: def.description }));
		return hits.length ? hits : null;
	}
	const sub = prefix.slice(0, sp);
	const values = SUBCOMMANDS[sub]?.values;
	if (!values) return null;
	const typed = prefix.slice(sp + 1).toLowerCase();
	const hits = values.filter(v => v.startsWith(typed)).map(v => ({ value: `${sub} ${v} `, label: v }));
	return hits.length ? hits : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Extension entry
// ---------------------------------------------------------------------------------------------------------------
export default function acmeStatus(pi: ExtensionAPI): void {
	pi.setLabel(LABEL);
	let settings: Settings = { ...DEFAULT_SETTINGS };
	let stats: Stats = freshStats();
	let tui: TUI | undefined; // set by the widget factory; lets handlers repaint without re-creating the widget
	const repaint = () => tui?.requestRender();

	/** (Re)install or remove the widget. Call only when `settings` changed; data changes just repaint. */
	function applyWidget(ctx: ExtensionContext): void {
		if (!ctx.hasUI) return; // print/RPC mode: no widgets
		if (settings.detail === "off") {
			ctx.ui.setWidget(WIDGET_KEY, undefined);
			return;
		}
		ctx.ui.setWidget(
			WIDGET_KEY,
			(t, theme) => {
				tui = t;
				return new StatusWidget(
					theme,
					() => stats,
					() => settings,
					() => {
						tui = undefined;
					},
				);
			},
			{ placement: settings.position === "below" ? "belowEditor" : "aboveEditor" },
		);
	}

	pi.on("session_start", async (_event, ctx) => {
		settings = await loadSettings();
		stats = freshStats();
		applyWidget(ctx);
	});
	// /new and /resume WIPE all widgets (dispose() is called) and fire session_switch, NOT session_start: re-apply here.
	pi.on("session_switch", (_event, ctx) => {
		stats = freshStats();
		applyWidget(ctx);
	});
	pi.on("session_shutdown", (_event, ctx) => {
		if (ctx.hasUI) ctx.ui.setWidget(WIDGET_KEY, undefined);
	});
	pi.on("turn_end", () => {
		stats.turns++;
		repaint();
	});
	pi.on("tool_execution_start", event => {
		stats.runs.push({ name: event.toolName, state: "running", startedAt: Date.now() });
		if (stats.runs.length > MAX_RUNS) stats.runs.shift();
		repaint();
	});
	pi.on("tool_execution_end", event => {
		const run = [...stats.runs].reverse().find(r => r.name === event.toolName && r.state === "running");
		if (run) {
			run.state = event.isError ? "error" : "ok";
			run.ms = Date.now() - run.startedAt;
		}
		if (event.isError) stats.errors++;
		repaint();
	});

	async function update(ctx: ExtensionCommandContext, next: Settings, message: string): Promise<void> {
		settings = next;
		await saveSettings(settings);
		applyWidget(ctx);
		ctx.ui.notify(message, "info");
	}

	pi.registerCommand(COMMAND, {
		description: `Configure the ${LABEL} status widget (detail level, position)`,
		getArgumentCompletions: completeArgs,
		handler: async (args, ctx) => {
			const [sub, value] = args.trim().split(/\s+/);
			switch (sub) {
				case "detail":
					if (!isDetail(value)) return ctx.ui.notify(`Usage: /${COMMAND} detail <${DETAILS.join("|")}>`, "error");
					return update(ctx, { ...settings, detail: value }, `${LABEL} widget detail: ${value}`);
				case "position":
					if (!isPosition(value))
						return ctx.ui.notify(`Usage: /${COMMAND} position <${POSITIONS.join("|")}>`, "error");
					return update(ctx, { ...settings, position: value }, `${LABEL} widget moved ${value} the prompt`);
				case "cycle": {
					const next = DETAILS[(DETAILS.indexOf(settings.detail) + 1) % DETAILS.length];
					return update(ctx, { ...settings, detail: next }, `${LABEL} widget detail: ${next}`);
				}
				case "status":
					return ctx.ui.notify(
						`${LABEL} widget: detail=${settings.detail}, position=${settings.position}`,
						"info",
					);
				default: {
					// Bare `/acme-ui` in a TUI: pick instead of printing help.
					if (!ctx.hasUI || sub) {
						const help = Object.entries(SUBCOMMANDS).map(
							([n, d]) => `  /${COMMAND} ${n.padEnd(8)} ${d.description}`,
						);
						return ctx.ui.notify([`${LABEL} widget settings`, ...help].join("\n"), "info");
					}
					const detail = await ctx.ui.select(`Detail (now: ${settings.detail})`, [...DETAILS]);
					if (!detail || !isDetail(detail)) return;
					return update(ctx, { ...settings, detail }, `${LABEL} widget detail: ${detail}`);
				}
			}
		},
	});
}
