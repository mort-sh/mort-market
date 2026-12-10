/**
 * Timer-driven, flicker-free progress widget.
 *
 * Why it does not flicker:
 *  - the widget is installed ONCE; updates mutate state and call `touch()` (never re-call setWidget per tick);
 *  - row count is constant (3 rows) so nothing below/above shifts;
 *  - `render()` returns the same array until something changed (CachedWidget);
 *  - the spinner glyph comes from the clock (80 ms cadence, same as omp's Loader), the ticker only runs while
 *    work is in flight, and requestRender() is coalesced to <=30 fps by the TUI.
 *
 * `createProgress(ctx, key)` is the reusable part: call `.update()` from anywhere (tool, event, command).
 * Demo: `/progress-demo [steps]` runs a fake job.
 *
 * Verified against @oh-my-pi/pi-coding-agent + pi-tui 18.12.2.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { TUI } from "@oh-my-pi/pi-tui";
import { renderAsciiBar } from "@oh-my-pi/pi-tui/chrome/format";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { formatDuration } from "@oh-my-pi/pi-utils";
import { CachedWidget, fit, spinnerGlyph, titledRule } from "./lib/widget-kit";

type Phase = "running" | "done" | "failed";

interface ProgressState {
	title: string;
	done: number;
	total: number;
	label: string;
	phase: Phase;
	startedAt: number;
	finishedAt: number | undefined;
}

class ProgressWidget extends CachedWidget {
	constructor(
		tui: TUI,
		timers: ExtensionContext,
		readonly state: ProgressState,
	) {
		super(tui, timers);
		this.startTicker(80); // spinner cadence; stopped in finish()/dispose()
	}

	protected build(width: number, th: Theme): string[] {
		const s = this.state;
		const elapsed = formatDuration((s.finishedAt ?? Date.now()) - s.startedAt);
		const fraction = s.total > 0 ? s.done / s.total : undefined;
		const icon =
			s.phase === "running"
				? th.fg("accent", spinnerGlyph(th))
				: s.phase === "done"
					? th.fg("success", th.status.success)
					: th.fg("error", th.status.error);
		const hint = `${s.done}/${s.total}${th.sep.dot}${elapsed}`;
		const barWidth = Math.max(8, Math.min(40, width - 12));
		return [
			titledRule(s.title, hint, width, th),
			fit(` ${renderAsciiBar(fraction, barWidth, th)}`, width),
			fit(` ${icon} ${s.phase === "running" ? s.label : th.fg(s.phase === "done" ? "success" : "error", s.label)}`, width),
		];
	}

	stop(): void {
		this.stopTicker();
		this.touch(); // one last paint with the final state
	}
}

export interface ProgressHandle {
	update(patch: Partial<Pick<ProgressState, "done" | "total" | "label">>): void;
	finish(label: string, ok?: boolean, clearAfterMs?: number): void;
}

/** Mount a progress widget under `key` and return a handle. Safe to call without a TUI (returns a no-op). */
export function createProgress(ctx: ExtensionContext, key: string, title: string, total: number): ProgressHandle {
	if (!ctx.hasUI || ctx.mode !== "tui") return { update() {}, finish() {} };
	const state: ProgressState = {
		title,
		done: 0,
		total,
		label: "starting…",
		phase: "running",
		startedAt: Date.now(),
		finishedAt: undefined,
	};
	let widget: ProgressWidget | undefined;
	ctx.ui.setWidget(
		key,
		tui => {
			widget = new ProgressWidget(tui, ctx, state);
			return widget;
		},
		{ placement: "aboveEditor" },
	);
	return {
		update(patch) {
			Object.assign(state, patch);
			widget?.touch();
		},
		finish(label, ok = true, clearAfterMs = 3000) {
			state.label = label;
			state.phase = ok ? "done" : "failed";
			state.finishedAt = Date.now();
			if (ok) state.done = state.total;
			widget?.stop();
			// leave the final frame visible briefly, then remove (removal disposes the widget)
			ctx.setTimeout(() => ctx.ui.setWidget(key, undefined), clearAfterMs);
		},
	};
}

export default function progressDemo(pi: ExtensionAPI): void {
	pi.registerCommand("progress-demo", {
		description: "Run a fake job with a live progress widget: /progress-demo [steps]",
		handler: async (args, ctx) => {
			const steps = Math.max(1, Number.parseInt(args.trim(), 10) || 12);
			const progress = createProgress(ctx, "demo-progress", "Indexing", steps);
			for (let i = 1; i <= steps; i++) {
				await new Promise(resolve => ctx.setTimeout(resolve, 350));
				progress.update({ done: i, label: `file-${String(i).padStart(3, "0")}.ts` });
			}
			progress.finish(`indexed ${steps} files`);
		},
	});
}
