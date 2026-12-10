/**
 * Persistent status-bar widget with the off / minimal / compact / full detail pattern.
 *
 *  - Component-factory widget (no 10-line cap), placed above or below the editor.
 *  - State lives in the closure; events only mutate it and call `bar.touch()`. render() is pure and cheap.
 *  - `setStatus` mirrors a one-liner into omp's own status line, which also works without a TUI widget host.
 *  - `/bar off|minimal|compact|full|above|below` changes detail / placement.
 *
 * Install: copy next to `lib/widget-kit.ts`, then `omp -e ./status-bar-widget.ts`.
 * Verified against @oh-my-pi/pi-coding-agent + pi-tui 18.12.2.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { TUI } from "@oh-my-pi/pi-tui";
import { getContextUsageLevel, getContextUsageThemeColor } from "@oh-my-pi/pi-tui/chrome";
import { renderAsciiBar } from "@oh-my-pi/pi-tui/chrome/format";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { formatDuration } from "@oh-my-pi/pi-utils";
import { CachedWidget, dotJoin, fit, spinnerGlyph, titledRule } from "./lib/widget-kit";

const WIDGET_KEY = "demo-status-bar";
const DETAILS = ["off", "minimal", "compact", "full"] as const;
type Detail = (typeof DETAILS)[number];
type Placement = "aboveEditor" | "belowEditor";

/** Everything the widget shows. Plain data: no I/O inside render(). */
interface BarState {
	running: boolean;
	turns: number;
	toolCalls: number;
	lastTool: string | undefined;
	startedAt: number | undefined;
	contextPercent: number | undefined;
	contextWindow: number;
	model: string;
}

class StatusBar extends CachedWidget {
	detail: Exclude<Detail, "off"> = "compact";
	constructor(
		tui: TUI,
		timers: ExtensionContext,
		private readonly state: BarState,
		private readonly belowEditor: () => boolean,
	) {
		super(tui, timers);
	}

	protected build(width: number, th: Theme): string[] {
		const s = this.state;
		const icon = s.running ? th.fg("accent", spinnerGlyph(th)) : th.fg("success", th.status.success);
		const elapsed = s.startedAt ? formatDuration(Date.now() - s.startedAt) : undefined;
		const level = getContextUsageLevel(s.contextPercent ?? 0, s.contextWindow);
		const ctxText =
			s.contextPercent === undefined
				? undefined
				: th.fg(getContextUsageThemeColor(level), `${th.icon.context} ${s.contextPercent.toFixed(0)}%`);

		const minimal = fit(
			` ${icon} ${dotJoin([s.running ? "working" : "idle", s.running ? elapsed : undefined, ctxText], th)}`,
			width,
		);
		// Breathing room when the bar hugs the prompt (worktrunk house style).
		const pad = this.belowEditor() ? [""] : [];
		if (this.detail === "minimal") return [...pad, minimal];

		const hint = dotJoin([`${s.turns} turns`, `${s.toolCalls} tools`], th);
		const rule = titledRule("Session", hint, width, th);
		if (this.detail === "compact") return [...pad, rule, minimal];

		// full: one row per fact + a context gauge. Row count is fixed so the layout never jumps.
		const gauge = ` ${th.fg("muted", "context ")}${renderAsciiBar((s.contextPercent ?? 0) / 100, Math.max(8, Math.min(24, width - 20)), th)}`;
		return [
			...pad,
			rule,
			minimal,
			fit(` ${th.fg("muted", "model  ")}${s.model}`, width),
			fit(` ${th.fg("muted", "last   ")}${s.lastTool ?? th.fg("dim", "(no tool yet)")}`, width),
			fit(gauge, width),
		];
	}

	/** Spinner/elapsed only need a repaint while a turn runs. */
	sync(): void {
		if (this.state.running) this.startTicker(250);
		else this.stopTicker();
		this.touch();
	}
}

export default function statusBarExtension(pi: ExtensionAPI): void {
	pi.setLabel("Demo status bar");
	const state: BarState = {
		running: false,
		turns: 0,
		toolCalls: 0,
		lastTool: undefined,
		startedAt: undefined,
		contextPercent: undefined,
		contextWindow: 0,
		model: "-",
	};
	let detail: Detail = "compact";
	let placement: Placement = "belowEditor";
	let bar: StatusBar | undefined;

	const refreshFromCtx = (ctx: ExtensionContext): void => {
		const usage = ctx.getContextUsage();
		state.contextPercent = usage?.percent;
		state.contextWindow = usage?.contextWindow ?? 0;
		state.model = ctx.model?.id ?? "-";
	};

	/** (Re)install. Re-calling setWidget disposes the old instance and moves the widget to the end of its group. */
	const mount = (ctx: ExtensionContext): void => {
		if (!ctx.hasUI || ctx.mode !== "tui") return; // factories are TUI-only (RPC ignores them)
		if (detail === "off") {
			bar = undefined;
			ctx.ui.setWidget(WIDGET_KEY, undefined);
			ctx.ui.setStatus(WIDGET_KEY, undefined);
			return;
		}
		const level = detail; // narrowed to non-"off" here; capture it for the closure
		ctx.ui.setWidget(
			WIDGET_KEY,
			tui => {
				bar = new StatusBar(tui, ctx, state, () => placement === "belowEditor");
				bar.detail = level;
				return bar;
			},
			{ placement },
		);
	};

	const update = (ctx: ExtensionContext): void => {
		refreshFromCtx(ctx);
		bar?.sync();
		if (ctx.hasUI && detail !== "off") {
			ctx.ui.setStatus(WIDGET_KEY, state.running ? "working" : `${state.turns} turns`);
		}
	};

	// widgets are cleared by omp on new/switch session, so re-apply on both events
	pi.on("session_start", (_e, ctx) => {
		mount(ctx);
		update(ctx);
	});
	pi.on("session_switch", (_e, ctx) => {
		mount(ctx);
		update(ctx);
	});
	pi.on("agent_start", (_e, ctx) => {
		state.running = true;
		state.startedAt = Date.now();
		update(ctx);
	});
	pi.on("agent_end", (_e, ctx) => {
		state.running = false;
		state.startedAt = undefined;
		update(ctx);
	});
	pi.on("turn_end", (_e, ctx) => {
		state.turns += 1;
		update(ctx);
	});
	pi.on("tool_execution_start", (event, ctx) => {
		state.toolCalls += 1;
		state.lastTool = event.toolName;
		update(ctx);
	});

	pi.registerCommand("bar", {
		description: "Status bar: /bar off|minimal|compact|full|above|below",
		handler: async (args, ctx) => {
			const arg = args.trim();
			if ((DETAILS as readonly string[]).includes(arg)) detail = arg as Detail;
			else if (arg === "above") placement = "aboveEditor";
			else if (arg === "below") placement = "belowEditor";
			else detail = DETAILS[(DETAILS.indexOf(detail) + 1) % DETAILS.length] ?? "compact"; // cycle, wraps to off
			mount(ctx);
			update(ctx);
			ctx.ui.notify(`bar: ${detail} / ${placement}`, "info");
		},
	});
}
