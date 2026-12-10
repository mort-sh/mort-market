/**
 * Tabbed detail panel: TabBar + rule + the active tab's content.
 *
 *   TabbedPanel(theme, tabs)  - Component with handleInput (Tab/Shift+Tab/arrows switch, Up/Down/PgUp/PgDn
 *                               scroll a ScrollView tab). Use it in ctx.ui.custom(); a setWidget() widget
 *                               receives no keyboard input.
 *   createDeploymentPanel(...) - a ready sample with Overview (KeyValueList), Activity (Table), Logs (ScrollView)
 *
 * Tab bodies are built lazily the first time a tab is shown and then kept (like Disclosure).
 * Narrow widths: TabBar collapses inactive tabs to `short` labels, then wraps; bodies reflow.
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import {
	type Component,
	Container,
	KeyValueList,
	type KeyValueRow,
	ScrollView,
	Spacer,
	type Tab,
	TabBar,
	type TabBarTheme,
	Table,
	type TableCell,
	type TableColumn,
	type Theme,
	type TUI,
} from "@oh-my-pi/pi-tui";

export interface PanelTab extends Tab {
	/** Built on first activation. Receives the theme so colors are never baked from a global. */
	build: (theme: Theme) => Component;
}

export function tabBarTheme(theme: Theme): TabBarTheme {
	return {
		label: s => theme.fg("muted", s),
		activeTab: s => theme.bold(theme.fg("accent", theme.inverse(s))),
		inactiveTab: s => theme.fg("dim", s),
		mutedTab: s => theme.fg("dim", theme.strikethrough(s)),
		hoverTab: s => theme.fg("text", s),
		hint: s => theme.fg("dim", s),
	};
}

/** Full-width horizontal rule. (The library also ships `DynamicBorder` at `@oh-my-pi/pi-tui/chrome`.) */
class Rule implements Component {
	#cache: { width: number; rows: readonly string[] } | undefined;
	constructor(
		private readonly glyph: string,
		private readonly paint: (s: string) => string,
	) {}
	invalidate(): void {
		this.#cache = undefined;
	}
	render(width: number): readonly string[] {
		if (this.#cache?.width !== width) {
			this.#cache = { width, rows: [this.paint(this.glyph.repeat(Math.max(1, width)))] };
		}
		return this.#cache.rows;
	}
}

/**
 * TabBar (and a few other components) return a fresh array on every render(). Wrap them so an
 * unchanged frame keeps the previous array reference and Container/TUI can skip the rows.
 */
export function stableRows(inner: Component): Component {
	let last: readonly string[] | undefined;
	return {
		render(width: number): readonly string[] {
			const next = inner.render(width);
			if (last && last.length === next.length && last.every((row, i) => row === next[i])) return last;
			last = next;
			return next;
		},
		invalidate: () => inner.invalidate?.(),
		dispose: () => inner.dispose?.(),
	};
}

export class TabbedPanel implements Component {
	readonly #theme: Theme;
	readonly #tabs: readonly PanelTab[];
	readonly #bar: TabBar;
	readonly #bodies = new Map<string, Component>();
	readonly #root = new Container();
	readonly #host: { active: Component };

	constructor(theme: Theme, label: string, tabs: readonly PanelTab[], initialIndex = 0) {
		this.#theme = theme;
		this.#tabs = tabs;
		this.#bar = new TabBar(label, tabs.map(({ id, label, short, muted }) => ({ id, label, short, muted })), tabBarTheme(theme), initialIndex);
		this.#bar.showHint = true;
		this.#host = { active: this.#bodyFor(this.#bar.getActiveTab().id) };
		this.#bar.onTabChange = tab => {
			this.#host.active = this.#bodyFor(tab.id);
		};
		const host = this.#host;
		this.#root.addChild(stableRows(this.#bar));
		this.#root.addChild(new Rule(theme.boxSharp.horizontal, s => theme.fg("borderMuted", s)));
		// Delegating child: keeps the Container's memoization working because it returns the active
		// body's own array reference.
		this.#root.addChild({ render: width => host.active.render(width), invalidate: () => host.active.invalidate?.() });
		this.#root.addChild(new Spacer(1));
	}

	#bodyFor(id: string): Component {
		let body = this.#bodies.get(id);
		if (!body) {
			body = this.#tabs.find(t => t.id === id)!.build(this.#theme);
			this.#bodies.set(id, body);
		}
		return body;
	}

	get activeId(): string {
		return this.#bar.getActiveTab().id;
	}

	selectTab(id: string): boolean {
		return this.#bar.selectTab(id);
	}

	/** Returns true when the key was consumed. The TUI schedules the repaint after handleInput. */
	handleInput(data: string): boolean {
		if (this.#bar.handleInput(data)) return true;
		const body = this.#host.active;
		if (body instanceof ScrollView) return body.handleScrollKey(data);
		return false;
	}

	invalidate(): void {
		this.#root.invalidate();
		for (const body of this.#bodies.values()) body.invalidate?.();
	}

	render(width: number): readonly string[] {
		return this.#root.render(width);
	}

	dispose(): void {
		for (const body of this.#bodies.values()) body.dispose?.();
		this.#bodies.clear();
	}
}

// ---- sample content ----------------------------------------------------------------------------

const ACTIVITY_COLUMNS: readonly TableColumn[] = [
	{ width: 9, align: "left", overflow: "truncate", priority: 2, minWidth: 5 },
	{ width: 10, align: "left", overflow: "truncate", priority: 1, minWidth: 4 },
	{ width: 40, align: "left", overflow: "truncate", priority: 0, minWidth: 8 },
];

function overviewRows(t: Theme): KeyValueRow[] {
	const label = (s: string) => t.fg("muted", s);
	return [
		{ label: "Service", value: "api-gateway", labelStyle: label, valueStyle: s => t.bold(s) },
		{ label: "Version", value: "v2.14.0 (build 8841)", labelStyle: label },
		{ label: "Status", value: `${t.status.success} healthy`, labelStyle: label, valueStyle: s => t.fg("success", s) },
		{ label: "Region", value: "eu-west-1, eu-central-1, us-east-1, ap-southeast-2", labelStyle: label },
	];
}

export function createDeploymentPanel(): (tui: TUI, theme: Theme) => TabbedPanel {
	return (_tui, theme) =>
		new TabbedPanel(
			theme,
			"Deploy",
			[
				{
					id: "overview",
					label: "Overview",
					short: "Ov",
					build: t =>
						new KeyValueList(
							overviewRows(t),
							{ labelWidth: 8, gap: "  ", minValueWidth: 12, labelOverflow: "truncate" },
						),
				},
				{
					id: "activity",
					label: "Activity",
					short: "Ac",
					build: t => {
						const head = (text: string): TableCell => ({ text, style: s => t.bold(t.fg("muted", s)) });
						const rows: TableCell[][] = [
							[head("When"), head("Actor"), head("Event")],
							[{ text: "2m ago" }, { text: "deploy-bot" }, { text: "Rolled out v2.14.0 to eu-west-1" }],
							[{ text: "1h ago" }, { text: "alice" }, { text: "Approved canary promotion", style: s => t.fg("success", s) }],
							[{ text: "3h ago" }, { text: "pagerduty" }, { text: "Latency alert resolved", style: s => t.fg("warning", s) }],
						];
						return new Table(rows, ACTIVITY_COLUMNS, { gap: "  " });
					},
				},
				{
					id: "logs",
					label: "Logs",
					short: "Lg",
					build: t =>
						new ScrollView(
							Array.from({ length: 30 }, (_, i) => `${t.fg("dim", String(i + 1).padStart(2, "0"))} request handled in ${20 + ((i * 7) % 50)} ms`),
							{
								height: 6,
								scrollbar: "auto",
								followTail: true,
								theme: { track: s => t.fg("borderMuted", s), thumb: s => t.fg("accent", s) },
							},
						),
				},
			],
		);
}

export default createDeploymentPanel();
