/**
 * Dashboard overlay with tabs: Overview (gauges + stats), Services (selectable list), Log (scrollable).
 * Tab / Shift+Tab / Left / Right switch tabs (TabBar), 1-3 jump, Up/Down + PgUp/PgDn scroll the active
 * tab, `r` refreshes, Esc closes. A 1s timer keeps live numbers moving and is cleared in dispose()
 * - the pattern for any overlay with live data.   Command: /dash
 *
 * Needs ./_frame.ts.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { type Component, matchesKey, padding, TabBar, truncateToWidth, type TUI, visibleWidth } from "@oh-my-pi/pi-tui";
import { getTabBarTheme } from "@oh-my-pi/pi-tui/chrome/shared";
import { divider } from "@oh-my-pi/pi-tui/chrome/overlay-box";
import { matchesSelectCancel, matchesSelectDown, matchesSelectPageDown, matchesSelectPageUp, matchesSelectUp } from "@oh-my-pi/pi-tui/keybinding-matchers";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { bodyRows, frame, type Hint, hintBar, innerWidth, statusGlyph } from "./_frame";

interface Service {
	name: string;
	state: "ok" | "warn" | "fail" | "idle";
	latencyMs: number;
}

const TABS = [
	{ id: "overview", label: "Overview" },
	{ id: "services", label: "Services" },
	{ id: "log", label: "Log" },
];

export class DashboardOverlay implements Component {
	readonly #tabs = new TabBar("", TABS, getTabBarTheme());
	#timer: ReturnType<typeof setInterval> | undefined;
	#cpu = 0.42;
	#services: Service[] = [
		{ name: "api", state: "ok", latencyMs: 41 },
		{ name: "worker", state: "warn", latencyMs: 230 },
		{ name: "db", state: "ok", latencyMs: 12 },
		{ name: "cache", state: "fail", latencyMs: 0 },
		{ name: "cron", state: "idle", latencyMs: 0 },
	];
	#log: string[] = Array.from({ length: 60 }, (_, i) => `12:${String(i).padStart(2, "0")}  request ${1000 + i} served in ${20 + ((i * 7) % 90)}ms`);
	#selected = 0;
	#logOffset = 0;

	constructor(
		private readonly tui: TUI,
		private readonly theme: Theme,
		private readonly done: () => void,
	) {
		this.#tabs.showHint = false; // we put tab keys in our own footer
		this.#tabs.onTabChange = () => this.tui.requestRender();
		// Live data: owned by the component, released in dispose().
		this.#timer = setInterval(() => {
			this.#cpu = Math.min(0.98, Math.max(0.05, this.#cpu + (Math.random() - 0.5) * 0.12));
			this.tui.requestRender();
		}, 1000);
	}

	dispose(): void {
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = undefined;
	}

	invalidate(): void {
		this.#tabs.invalidate();
	}

	get #active(): string {
		return this.#tabs.getActiveTab().id;
	}

	handleInput(data: string): void {
		if (matchesSelectCancel(data)) return this.done();
		if (this.#tabs.handleInput(data)) return; // tab, shift+tab, left, right
		const jump = ["1", "2", "3"].indexOf(data);
		if (jump >= 0) return void (this.#tabs.setActiveIndex(jump), this.tui.requestRender());
		if (this.#active === "services") {
			const last = this.#services.length - 1;
			if (matchesSelectUp(data)) this.#selected = Math.max(0, this.#selected - 1);
			else if (matchesSelectDown(data)) this.#selected = Math.min(last, this.#selected + 1);
			else return;
		} else if (this.#active === "log") {
			const max = Math.max(0, this.#log.length - 1);
			if (matchesSelectUp(data)) this.#logOffset = Math.max(0, this.#logOffset - 1);
			else if (matchesSelectDown(data)) this.#logOffset = Math.min(max, this.#logOffset + 1);
			else if (matchesSelectPageUp(data)) this.#logOffset = Math.max(0, this.#logOffset - 10);
			else if (matchesSelectPageDown(data)) this.#logOffset = Math.min(max, this.#logOffset + 10);
			else if (matchesKey(data, "home")) this.#logOffset = 0;
			else if (matchesKey(data, "end")) this.#logOffset = max;
			else return;
		} else if (data === "r") {
			this.#cpu = 0.42;
		} else return;
		this.tui.requestRender();
	}

	#gauge(label: string, value: number, width: number): string {
		const { theme } = this;
		const color = value > 0.85 ? "error" : value > 0.6 ? "warning" : "success";
		const barWidth = Math.max(4, width - visibleWidth(label) - 8);
		const filled = Math.round(barWidth * value);
		return `${label} ${theme.fg(color, "█".repeat(filled))}${theme.fg("dim", "░".repeat(barWidth - filled))} ${String(Math.round(value * 100)).padStart(3)}%`;
	}

	#tabBody(inner: number, rows: number): string[] {
		const { theme } = this;
		const out: string[] = [];
		if (this.#active === "overview") {
			out.push(this.#gauge("CPU   ", this.#cpu, inner), this.#gauge("Memory", 0.63, inner), this.#gauge("Disk  ", 0.91, inner), "");
			const ok = this.#services.filter(s => s.state === "ok").length;
			out.push(`${theme.fg("muted", "Services")}  ${theme.fg("success", `${ok} ok`)} ${theme.sep.dot} ${theme.fg("error", `${this.#services.filter(s => s.state === "fail").length} failing`)} ${theme.sep.dot} ${theme.fg("dim", `${this.#services.length} total`)}`);
		} else if (this.#active === "services") {
			this.#services.forEach((s, i) => {
				const on = i === this.#selected;
				const latency = s.latencyMs ? `${s.latencyMs}ms` : "-";
				const left = `${on ? theme.fg("accent", theme.nav.cursor) : " "} ${statusGlyph(theme, s.state)} ${on ? theme.bold(s.name) : s.name}`;
				const line = `${left}${padding(Math.max(1, inner - visibleWidth(left) - latency.length))}${theme.fg("dim", latency)}`;
				out.push(on ? theme.bg("selectedBg", truncateToWidth(line, inner, "", true)) : truncateToWidth(line, inner));
			});
		} else {
			const page = rows - 1; // last row is the position indicator
			out.push(...this.#log.slice(this.#logOffset, this.#logOffset + page).map(l => theme.fg("muted", truncateToWidth(l, inner))));
			out.push(theme.fg("dim", `${this.#logOffset + 1}-${Math.min(this.#log.length, this.#logOffset + page)} of ${this.#log.length}`));
		}
		while (out.length < rows) out.push("");
		return out.slice(0, rows);
	}

	render(width: number): readonly string[] {
		const inner = innerWidth(width);
		const rows = Math.min(14, bodyRows(this.tui, 0.8, 6)); // top, tabs, divider x2, footer, bottom
		const hints: Hint[] = [
			[["tab", "shift+tab"], "tab"],
			["1", "jump"],
			this.#active === "overview" ? ["r", "refresh"] : [["up", "down"], "move"],
			["escape", "close"],
		];
		const body = [...this.#tabs.render(inner), ...this.#tabBody(inner, rows)];
		// A section divider inside the body: frame() only draws the footer divider, so splice ours in.
		const lines = frame("Dashboard", body, hintBar(hints, inner), width);
		lines.splice(2, 0, divider(width));
		return lines;
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("dash", {
		description: "Demo tabbed dashboard overlay",
		handler: async (_args, ctx) => {
			if (ctx.mode !== "tui") return ctx.ui.notify("/dash needs the interactive TUI", "warning");
			await ctx.ui.custom<void>((tui, theme, _kb, done) => new DashboardOverlay(tui, theme, () => done()), {
				overlay: true,
				overlayOptions: { anchor: "center", width: "80%", minWidth: 50, maxHeight: "90%", margin: 1 },
			});
		},
	});
}
