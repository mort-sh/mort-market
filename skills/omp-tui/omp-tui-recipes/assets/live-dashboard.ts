/**
 * TEMPLATE live-dashboard: a timer-driven widget (gauges, sparklines, spinner) with leak-free cleanup.
 * Pattern from: swarm-extension (elapsed/progress block) + omp's own footer gauges (pi-tui chrome/context-thresholds).
 *
 * USE FOR  anything that must move without user input: budgets, resource meters, queue depth, a "working" spinner.
 * COPY     cp live-dashboard.ts <project>/src/extension.ts   (try it: omp -e ./live-dashboard.ts, then /dash)
 * CHANGE   1) LABEL/WIDGET_KEY/COMMAND  2) `sample()` (what you measure)  3) `renderDash()` rows  4) SAMPLE_MS
 * KEEP     ctx.setInterval/ctx.clearTimer (contained throws, unref'd, auto-cleared on shutdown; never raw setInterval),
 *          timers stopped in widget.dispose() AND session_shutdown, tui.requestRender() to repaint (render() stays pure),
 *          a FAST timer (spinner) only while the agent is busy, a SLOW timer (samples) otherwise, main-agent guard,
 *          ASCII fallbacks for sparkline glyphs, width-safe rows (truncateToWidth), explicit "waiting for data" state.
 * RULES    never poll faster than ~100ms (omp repaints at ~30fps max); no I/O inside render(); one widget key per block;
 *          colour by semantic token (success/warning/error) and by threshold, never by hue.
 * Verified against @oh-my-pi/pi-tui 18.12.2: widget factory (tui, theme) => component with dispose(); ExtensionContext timers.
 */
import type {
	ExtensionAPI,
	ExtensionContext,
	ExtensionUiComponent,
	Theme,
	ThemeColor,
} from "@oh-my-pi/pi-coding-agent";
import type { TUI } from "@oh-my-pi/pi-tui";
import { truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";
import { formatBytes, formatDuration } from "@oh-my-pi/pi-utils";

const LABEL = "dash";
const WIDGET_KEY = "acme-dash";
const COMMAND = "dash";
const SAMPLE_MS = 1000; // slow timer: metrics
const SPIN_MS = 100; // fast timer: spinner, only while busy
const HISTORY = 60; // samples kept per series

// ---------------------------------------------------------------------------------------------------------------
// State (module-instance state; each subagent re-runs the factory, so guard with ctx.agent.kind === "main")
// ---------------------------------------------------------------------------------------------------------------
export interface DashState {
	startedAt: number;
	busy: boolean;
	frame: number; // spinner frame counter
	turns: number;
	rss: number[]; // bytes
	lag: number[]; // event-loop lag, ms
	context?: { tokens: number; window: number; percent: number };
}
export const freshState = (): DashState => ({
	startedAt: Date.now(),
	busy: false,
	frame: 0,
	turns: 0,
	rss: [],
	lag: [],
});

const push = (series: number[], v: number) => {
	series.push(v);
	if (series.length > HISTORY) series.shift();
};

// ---------------------------------------------------------------------------------------------------------------
// Pure render helpers (testable without a TUI)
// ---------------------------------------------------------------------------------------------------------------
const SPARK_UNICODE = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
const SPARK_ASCII = [" ", ".", ":", "-", "=", "+", "*", "#"];

/** Last `width` samples scaled to the series' own max; always exactly `width` cells (right-padded) so columns stay aligned. */
export function sparkline(values: readonly number[], width: number, ascii: boolean): string {
	if (width <= 0) return "";
	const glyphs = ascii ? SPARK_ASCII : SPARK_UNICODE;
	const tail = values.slice(-width);
	const max = Math.max(...tail, 1e-9);
	const cells = tail.map(v => glyphs[Math.min(glyphs.length - 1, Math.floor((v / max) * (glyphs.length - 1) + 0.5))]);
	return cells.join("") + " ".repeat(Math.max(0, width - cells.length));
}

/** `filled/empty` gauge from the theme's own progress glyphs; fraction is clamped to 0..1. */
export function gauge(theme: Theme, fraction: number, width: number, color: ThemeColor): string {
	const f = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
	const filled = Math.round(f * width);
	return (
		theme.fg(color, theme.progress.filled.repeat(filled)) +
		theme.fg("dim", theme.progress.empty.repeat(width - filled))
	);
}

/** Same cut points as omp's own context footer (pi-tui chrome/context-thresholds: 50 / 70 / 90 %). */
export function levelColor(percent: number): ThemeColor {
	return percent >= 90 ? "error" : percent >= 70 ? "accent" : percent >= 50 ? "warning" : "success";
}

export function renderDash(state: DashState, width: number, theme: Theme, now = Date.now()): string[] {
	const ascii = theme.getSymbolPreset() === "ascii";
	const spinner = theme.getSpinnerFrames();
	const status = state.busy
		? theme.fg("warning", `${spinner[state.frame % spinner.length]} working`)
		: theme.fg("success", `${theme.status.enabled} idle`);

	// Header: " dash ──── working · up 3m12s · 4 turns "
	const label = ` ${theme.bold(LABEL)} `;
	const hint = ` ${[status, theme.fg("muted", `up ${formatDuration(now - state.startedAt)}`), theme.fg("muted", `${state.turns} turns`)].join(theme.sep.dot)} `;
	const fill = Math.max(0, width - visibleWidth(label) - visibleWidth(hint));
	const lines = [
		truncateToWidth(
			theme.fg("accent", label) + theme.fg("borderMuted", theme.boxSharp.horizontal.repeat(fill)) + hint,
			width,
		),
	];

	if (state.rss.length === 0) {
		lines.push(theme.fg("dim", " (waiting for first sample)"));
		return lines;
	}

	const LABEL_W = 9;
	const row = (name: string, body: string) =>
		truncateToWidth(` ${theme.fg("muted", name.padEnd(LABEL_W))}${body}`, width);
	const barW = Math.max(6, Math.min(24, Math.floor(width / 4)));
	const sparkW = Math.max(6, Math.min(30, Math.floor(width / 3)));

	if (state.context) {
		const { tokens, window, percent } = state.context;
		const color = levelColor(percent);
		lines.push(
			row(
				"context",
				`${gauge(theme, percent / 100, barW, color)} ${theme.fg(color, `${percent.toFixed(0)}%`.padStart(4))}  ${theme.fg("dim", `${Math.round(tokens / 1000)}k/${Math.round(window / 1000)}k`)}`,
			),
		);
	}
	const rss = state.rss.at(-1) ?? 0;
	lines.push(
		row("memory", `${theme.fg("accent", sparkline(state.rss, sparkW, ascii))} ${theme.fg("text", formatBytes(rss))}`),
	);
	const lag = state.lag.at(-1) ?? 0;
	const lagColor: ThemeColor = lag > 100 ? "error" : lag > 30 ? "warning" : "text";
	lines.push(
		row(
			"loop lag",
			`${theme.fg("accent", sparkline(state.lag, sparkW, ascii))} ${theme.fg(lagColor, `${lag.toFixed(0)}ms`)}`,
		),
	);
	return lines;
}

// ---------------------------------------------------------------------------------------------------------------
// Widget component: pure render from state; dispose() stops the timers that feed it.
// ---------------------------------------------------------------------------------------------------------------
class DashWidget implements ExtensionUiComponent {
	constructor(
		private readonly theme: Theme,
		private readonly getState: () => DashState,
		private readonly onDispose: () => void,
	) {}
	render(width: number): string[] {
		return renderDash(this.getState(), width, this.theme);
	}
	invalidate(): void {}
	dispose(): void {
		this.onDispose();
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Extension entry
// ---------------------------------------------------------------------------------------------------------------
export default function liveDashboard(pi: ExtensionAPI): void {
	pi.setLabel("Live Dashboard");
	let state = freshState();
	let tui: TUI | undefined;
	let timerCtx: ExtensionContext | undefined;
	let sampleTimer: ReturnType<ExtensionContext["setInterval"]> | undefined;
	let spinTimer: ReturnType<ExtensionContext["setInterval"]> | undefined;
	let lastTick = performance.now();
	const repaint = () => tui?.requestRender();

	/** What the slow timer measures. Replace with your own probes (keep them cheap and non-throwing). */
	function sample(ctx: ExtensionContext): void {
		const now = performance.now();
		push(state.lag, Math.max(0, now - lastTick - SAMPLE_MS)); // timer drift == event-loop lag
		lastTick = now;
		push(state.rss, process.memoryUsage().rss);
		const usage = ctx.getContextUsage();
		state.context = usage ? { tokens: usage.tokens, window: usage.contextWindow, percent: usage.percent } : undefined;
	}

	function startTimers(ctx: ExtensionContext): void {
		timerCtx = ctx;
		if (sampleTimer) return;
		lastTick = performance.now();
		sample(ctx); // first paint has data
		sampleTimer = ctx.setInterval(() => {
			sample(ctx);
			repaint();
		}, SAMPLE_MS);
		if (state.busy) startSpinner(ctx);
	}
	function startSpinner(ctx: ExtensionContext): void {
		if (spinTimer) return;
		spinTimer = ctx.setInterval(() => {
			state.frame++;
			repaint();
		}, SPIN_MS);
	}
	function stopTimers(): void {
		if (!timerCtx) return;
		if (sampleTimer) timerCtx.clearTimer(sampleTimer);
		if (spinTimer) timerCtx.clearTimer(spinTimer);
		sampleTimer = spinTimer = undefined;
		tui = undefined;
	}
	function setBusy(ctx: ExtensionContext, busy: boolean): void {
		state.busy = busy;
		if (!sampleTimer) return; // widget is off: nothing to animate
		if (busy) startSpinner(ctx);
		else if (spinTimer) {
			ctx.clearTimer(spinTimer);
			spinTimer = undefined;
		}
		repaint();
	}

	function show(ctx: ExtensionContext): void {
		if (!ctx.hasUI || ctx.agent.kind !== "main") return;
		ctx.ui.setWidget(
			WIDGET_KEY,
			(t, theme) => {
				tui = t;
				return new DashWidget(theme, () => state, stopTimers); // host calls dispose() on replace/remove
			},
			{ placement: "belowEditor" },
		);
		startTimers(ctx);
	}
	function hide(ctx: ExtensionContext): void {
		ctx.ui.setWidget(WIDGET_KEY, undefined); // triggers dispose() -> stopTimers()
		stopTimers(); // belt and braces: also stop if the widget was never created
	}

	pi.on("session_start", (_e, ctx) => {
		state = freshState();
		show(ctx);
	});
	// /new and /resume wipe widgets (dispose() => timers stop) and fire session_switch, not session_start.
	pi.on("session_switch", (_e, ctx) => {
		state = freshState();
		show(ctx);
	});
	pi.on("session_shutdown", (_e, ctx) => {
		stopTimers(); // ctx timers are also auto-cleared on shutdown; explicit is clearer and covers /new
		if (ctx.hasUI) ctx.ui.setWidget(WIDGET_KEY, undefined);
	});
	pi.on("agent_start", (_e, ctx) => setBusy(ctx, true));
	pi.on("agent_end", (_e, ctx) => setBusy(ctx, false));
	pi.on("turn_end", () => {
		state.turns++;
		repaint();
	});

	pi.registerCommand(COMMAND, {
		description: "Toggle the live dashboard widget (on | off | toggle)",
		getArgumentCompletions: prefix => {
			const hits = ["on", "off", "toggle"].filter(v => v.startsWith(prefix.toLowerCase()));
			return hits.length ? hits.map(v => ({ value: v, label: v })) : null;
		},
		handler: async (args, ctx) => {
			const arg = args.trim().toLowerCase() || "toggle";
			const on = arg === "on" || (arg === "toggle" && !sampleTimer);
			if (arg !== "on" && arg !== "off" && arg !== "toggle")
				return ctx.ui.notify(`Usage: /${COMMAND} [on|off|toggle]`, "error");
			if (on) show(ctx);
			else hide(ctx);
			ctx.ui.notify(`Dashboard ${on ? "on" : "off"}`, "info");
		},
	});
}
