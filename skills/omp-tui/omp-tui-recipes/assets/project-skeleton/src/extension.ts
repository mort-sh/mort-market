/**
 * my-omp-extension: entry point (package.json `omp.extensions`). Wiring only; layout lives in render.ts, persistence in
 * settings.ts.
 *
 * Registers:
 * - a status widget above/below the prompt (detail levels off | minimal | compact | full)
 * - `/my-ui [detail <level> | position <above|below> | cycle | status]` to configure it (bare command opens a picker)
 * - event handlers that feed the widget; everything is released on `session_shutdown`
 */
import type {
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
	ExtensionUiComponent,
} from "@oh-my-pi/pi-coding-agent";
import type { AutocompleteItem, TUI } from "@oh-my-pi/pi-tui";
import { freshStats, renderWidget, type Stats } from "./render";
import {
	DEFAULT_SETTINGS,
	DETAILS,
	isDetail,
	isPosition,
	loadSettings,
	nextDetail,
	POSITIONS,
	type Settings,
	saveSettings,
} from "./settings";

const LABEL = "My Extension";
const WIDGET_KEY = "my-omp-extension";
const COMMAND = "my-ui";
const MAX_RUNS = 6;

const SUBCOMMANDS: Record<string, { description: string; values?: readonly string[] }> = {
	detail: { description: "How much to show", values: DETAILS },
	position: { description: "Above or below the prompt", values: POSITIONS },
	cycle: { description: "Next detail level" },
	status: { description: "Show current settings" },
};

/** Two-level completions in omp's native shape: `value` is the full replacement text, trailing space included. */
export function completeArgs(prefix: string): AutocompleteItem[] | null {
	const space = prefix.indexOf(" ");
	if (space === -1) {
		const hits = Object.entries(SUBCOMMANDS)
			.filter(([name]) => name.startsWith(prefix.toLowerCase()))
			.map(([name, def]) => ({ value: `${name} `, label: name, description: def.description }));
		return hits.length ? hits : null;
	}
	const sub = prefix.slice(0, space);
	const values = SUBCOMMANDS[sub]?.values;
	if (!values) return null;
	const typed = prefix.slice(space + 1).toLowerCase();
	const hits = values.filter(v => v.startsWith(typed)).map(v => ({ value: `${sub} ${v} `, label: v }));
	return hits.length ? hits : null;
}

export default function myOmpExtension(pi: ExtensionAPI): void {
	pi.setLabel(LABEL);
	let settings: Settings = { ...DEFAULT_SETTINGS };
	let stats: Stats = freshStats();
	let tui: TUI | undefined; // captured by the widget factory so handlers can repaint without re-creating the widget
	const repaint = () => tui?.requestRender();

	/** (Re)install or remove the widget. Call only when settings changed; data changes just repaint. */
	function applyWidget(ctx: ExtensionContext): void {
		if (!ctx.hasUI) return; // print/RPC mode has no widgets
		if (settings.detail === "off") {
			ctx.ui.setWidget(WIDGET_KEY, undefined);
			return;
		}
		ctx.ui.setWidget(
			WIDGET_KEY,
			(t, theme): ExtensionUiComponent => {
				tui = t;
				return {
					render: width => renderWidget(settings.detail, stats, width, theme, settings.position === "below"),
					invalidate: () => {},
					dispose: () => {
						tui = undefined; // the host calls this when the widget is replaced or removed
					},
				};
			},
			{ placement: settings.position === "below" ? "belowEditor" : "aboveEditor" },
		);
	}

	pi.on("session_start", async (_event, ctx) => {
		settings = await loadSettings();
		stats = freshStats();
		applyWidget(ctx);
	});
	// /new and /resume wipe widgets and fire session_switch (not session_start): re-apply.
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
		description: `Configure the ${LABEL} widget (detail level, position)`,
		getArgumentCompletions: completeArgs,
		handler: async (args, ctx) => {
			const [sub, value] = args.trim().split(/\s+/);
			switch (sub) {
				case "detail":
					if (!isDetail(value)) return ctx.ui.notify(`Usage: /${COMMAND} detail <${DETAILS.join("|")}>`, "error");
					return update(ctx, { ...settings, detail: value }, `${LABEL} detail: ${value}`);
				case "position":
					if (!isPosition(value))
						return ctx.ui.notify(`Usage: /${COMMAND} position <${POSITIONS.join("|")}>`, "error");
					return update(ctx, { ...settings, position: value }, `${LABEL} widget moved ${value} the prompt`);
				case "cycle": {
					const detail = nextDetail(settings.detail);
					return update(ctx, { ...settings, detail }, `${LABEL} detail: ${detail}`);
				}
				case "status":
					return ctx.ui.notify(`${LABEL}: detail=${settings.detail}, position=${settings.position}`, "info");
				default: {
					if (!ctx.hasUI || sub) {
						const help = Object.entries(SUBCOMMANDS).map(
							([n, d]) => `  /${COMMAND} ${n.padEnd(8)} ${d.description}`,
						);
						return ctx.ui.notify([`${LABEL} settings`, ...help].join("\n"), "info");
					}
					const detail = await ctx.ui.select(`Detail (now: ${settings.detail})`, [...DETAILS]);
					if (!detail || !isDetail(detail)) return;
					return update(ctx, { ...settings, detail }, `${LABEL} detail: ${detail}`);
				}
			}
		},
	});
}
