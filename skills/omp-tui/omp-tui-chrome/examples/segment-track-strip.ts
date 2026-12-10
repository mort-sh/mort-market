/**
 * Segmented-track / breadcrumb strip built from native chrome pieces.
 *
 *  - Row 1: `renderSegmentTrack` (chrome/segment-track.ts) - the powerline chip track omp uses for the plan-mode
 *    model slider. Active step is a filled chip; the rest are position-colored labels. It does NOT truncate,
 *    so this example degrades to "n/m active" when the track does not fit the width.
 *  - Row 2: a breadcrumb in the status-line style (dim slash separators, last crumb emphasized).
 *
 * `/phase next|prev|<name>` moves the active step. Installed once; commands mutate state and call touch().
 * Verified against @oh-my-pi/pi-coding-agent + pi-tui 18.12.2.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { TUI } from "@oh-my-pi/pi-tui";
import { renderSegmentTrack, type TrackSegment } from "@oh-my-pi/pi-tui/chrome";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { visibleWidth } from "@oh-my-pi/pi-tui";
import { CachedWidget, fit } from "./lib/widget-kit";

const KEY = "demo-phase-strip";
const PHASES: TrackSegment[] = [{ label: "plan" }, { label: "build" }, { label: "verify" }, { label: "ship" }];

/** Breadcrumb: `a / b / c`, parents muted, leaf bold. Separator comes from the theme (`theme.sep.slash`). */
export function renderBreadcrumb(crumbs: readonly string[], th: Theme): string {
	const sep = th.fg("dim", th.sep.slash);
	return crumbs
		.map((crumb, i) => (i === crumbs.length - 1 ? th.bold(th.fg("text", crumb)) : th.fg("muted", crumb)))
		.join(sep);
}

/** Track at full size when it fits, otherwise just the active chip plus a counter. */
export function renderAdaptiveTrack(segments: TrackSegment[], active: number, width: number, th: Theme): string {
	const full = renderSegmentTrack(segments, active);
	if (visibleWidth(full) + 1 <= width) return ` ${full}`;
	const only = segments[active];
	if (!only) return "";
	const chip = renderSegmentTrack([only], 0);
	return ` ${chip} ${th.fg("dim", `${active + 1}/${segments.length}`)}`;
}

class PhaseStrip extends CachedWidget {
	active = 0;
	crumbs: string[] = [];

	constructor(tui: TUI, timers: ExtensionContext) {
		super(tui, timers);
	}

	protected build(width: number, th: Theme): string[] {
		const rows = [fit(renderAdaptiveTrack(PHASES, this.active, width, th), width)];
		if (this.crumbs.length > 0) rows.push(fit(` ${renderBreadcrumb(this.crumbs, th)}`, width));
		return rows;
	}
}

export default function segmentTrackStrip(pi: ExtensionAPI): void {
	let strip: PhaseStrip | undefined;
	let active = 0;
	let crumbs: string[] = [];

	const mount = (ctx: ExtensionContext): void => {
		if (!ctx.hasUI || ctx.mode !== "tui") return;
		ctx.ui.setWidget(
			KEY,
			tui => {
				strip = new PhaseStrip(tui, ctx);
				strip.active = active;
				strip.crumbs = crumbs;
				return strip;
			},
			{ placement: "aboveEditor" },
		);
	};
	const sync = (): void => {
		if (!strip) return;
		strip.active = active;
		strip.crumbs = crumbs;
		strip.touch();
	};

	pi.on("session_start", (_e, ctx) => mount(ctx));
	pi.on("session_switch", (_e, ctx) => mount(ctx));
	// Breadcrumb follows the file the agent last touched (cheap: string split, no I/O).
	pi.on("tool_execution_start", (event) => {
		const args = event.args as { path?: unknown } | undefined;
		if (typeof args?.path === "string") {
			crumbs = args.path.replaceAll("\\", "/").split("/").filter(Boolean).slice(-4);
			sync();
		}
	});

	pi.registerCommand("phase", {
		description: "Move the phase strip: /phase next|prev|<name>",
		getArgumentCompletions: prefix =>
			["next", "prev", ...PHASES.map(p => p.label)]
				.filter(v => v.startsWith(prefix))
				.map(v => ({ value: v, label: v })),
		handler: async (args, ctx) => {
			const arg = args.trim();
			const byName = PHASES.findIndex(p => p.label === arg);
			if (arg === "prev") active = Math.max(0, active - 1);
			else if (byName >= 0) active = byName;
			else active = Math.min(PHASES.length - 1, active + 1);
			sync();
			ctx.ui.notify(`phase: ${PHASES[active]?.label}`, "info");
		},
	});
}
