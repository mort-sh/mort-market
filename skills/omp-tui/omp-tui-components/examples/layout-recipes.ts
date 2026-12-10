/**
 * Layout recipes: small, copy-pasteable building blocks (see references/layout-cookbook.md).
 *
 *   Responsive(wide, narrow, breakpoint)  - pick a layout per render width
 *   grid(cards)                           - side-by-side cards that stack when narrow
 *   sidebarMain(theme, sidebar, main, h)  - SplitPane that collapses to the main pane
 *   tabbed(theme, bodies)                 - TabBar + body swap by active id
 *   kvCard(theme, title, rows)            - bordered key/value card
 *   progressRow(theme, label, value, st)  - [label][bar grows][status] row
 *   Accordion(theme, sections)            - collapsible sections with chevrons
 *   statusStrip(theme, parts)             - one-line status that drops low-priority parts
 * Default export = demo factory `(tui, theme) => Component` for scripts/render-example.ts.
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import {
	Box,
	Container,
	Disclosure,
	KeyValueList,
	MetricRow,
	ProgressBar,
	Row,
	Section,
	SplitPane,
	TabBar,
	Text,
	TruncatedText,
	visibleWidth,
	type Component,
	type Theme,
	type TUI,
} from "@oh-my-pi/pi-tui";

// 1. Breakpoint switch: wide layout vs narrow layout, each built once.
export class Responsive implements Component {
	constructor(
		private readonly wide: Component,
		private readonly narrow: Component,
		private readonly breakpoint: number,
	) {}
	render(width: number): readonly string[] {
		return (width >= this.breakpoint ? this.wide : this.narrow).render(width);
	}
	invalidate(): void {
		this.wide.invalidate?.();
		this.narrow.invalidate?.();
	}
	dispose(): void {
		this.wide.dispose?.();
		this.narrow.dispose?.();
	}
}

export function grid(cards: Component[]): Component {
	const wide = new Row({ gap: "  ", children: cards.map(content => ({ content, grow: 1, minWidth: 16 })) });
	const narrow = new Container();
	for (const card of cards) narrow.addChild(card);
	return new Responsive(wide, narrow, 24 * cards.length);
}

// 2. Sidebar + main
export function sidebarMain(theme: Theme, sidebar: Component, main: Component, height: number): SplitPane {
	return new SplitPane({
		left: sidebar,
		right: main,
		leftSize: { ratio: 0.25, min: 14, max: 28 },
		rightMinWidth: 30,
		splitAt: 70,
		narrowPane: "right",
		divider: () => theme.fg("borderMuted", ` ${theme.boxSharp.vertical} `),
		height,
	});
}

// 3. Tabbed panel (bodies swapped by id)
export function tabbed(theme: Theme, bodies: Record<string, Component>): { root: Component; bar: TabBar } {
	const ids = Object.keys(bodies);
	const bar = new TabBar(
		"",
		ids.map(id => ({ id, label: id })),
		{
			label: s => theme.fg("muted", s),
			activeTab: s => theme.bold(theme.fg("accent", s)),
			inactiveTab: s => theme.fg("dim", s),
			hint: s => theme.fg("dim", s),
		},
	);
	bar.showHint = false;
	const root: Component = {
		render: width => [...bar.render(width), ...bodies[bar.getActiveTab().id]!.render(width)],
		invalidate: () => bar.invalidate(),
	};
	return { root, bar };
}

// 4. Key-value card
export function kvCard(theme: Theme, title: string, rows: ReadonlyArray<[string, string]>): Component {
	const box = new Box(1, 0, undefined, { chars: theme.boxRound, color: s => theme.fg("borderMuted", s) });
	box.addChild(new TruncatedText(theme.bold(theme.fg("accent", title))));
	box.addChild(
		new KeyValueList(
			rows.map(([label, value]) => ({ label, value, labelStyle: (s: string) => theme.fg("muted", s) })),
			{ labelWidth: Math.max(...rows.map(([l]) => visibleWidth(l))), gap: "  ", minValueWidth: 8, labelOverflow: "truncate" },
		),
	);
	return box;
}

// 5. Progress + status rows: [label][bar grows][status]
export function progressRow(theme: Theme, label: string, fraction: number | undefined, status: string): Component {
	return new Row({
		gap: " ",
		children: [
			{ content: new TruncatedText(theme.fg("muted", label)), width: 14, minWidth: 6 },
			{
				content: new ProgressBar(fraction, {
					maxWidth: 40,
					style: {
						filled: theme.progress.filled,
						empty: theme.progress.empty,
						styleFilled: s => theme.fg("accent", s),
						styleEmpty: s => theme.fg("dim", s),
					},
				}),
				grow: 1,
				minWidth: 6,
			},
			{ content: new TruncatedText(status), width: visibleWidth(status) },
		],
	});
}

// 6. Collapsible sections
export class Accordion implements Component {
	readonly #root = new Container();
	readonly #items: Array<{ title: string; open: Disclosure; head: { text: string } }> = [];
	constructor(
		private readonly theme: Theme,
		sections: ReadonlyArray<{ title: string; body: () => Component }>,
	) {
		for (const s of sections) {
			const head = { text: "" };
			let cache: { w: number; text: string; rows: readonly string[] } | undefined;
			const summary: Component = {
				render: w => {
					if (cache?.w !== w || cache.text !== head.text) cache = { w, text: head.text, rows: new TruncatedText(head.text).render(w) };
					return cache.rows; // same array while unchanged
				},
			};
			const d = new Disclosure({ summary, body: s.body, expanded: false, paddingX: 0 });
			this.#items.push({ title: s.title, open: d, head });
			this.#root.addChild(d);
		}
		this.#sync();
	}
	toggle(index: number): void {
		const item = this.#items[index];
		if (!item) return;
		item.open.setExpanded(!item.open.expanded);
		this.#sync();
	}
	#sync(): void {
		for (const item of this.#items) {
			const chevron = item.open.expanded ? this.theme.nav.collapse : this.theme.nav.expand;
			item.head.text = `${this.theme.fg("muted", chevron)} ${this.theme.bold(item.title)}`;
		}
	}
	invalidate(): void {
		this.#sync();
		this.#root.invalidate();
	}
	render(width: number): readonly string[] {
		return this.#root.render(width);
	}
	dispose(): void {
		this.#root.dispose();
	}
}

// 7. Status strip with priority-based dropping
export function statusStrip(theme: Theme, parts: { text: string; priority: number }[]): Component {
	return new MetricRow(
		parts.map(p => ({ value: p.text, priority: p.priority })),
		{ separator: theme.sep.dot, overflow: "drop", paddingX: 1, style: s => theme.fg("muted", s) },
	);
}

export function demo(_tui: TUI, theme: Theme): Component {
	const c = new Container();
	c.addChild(grid([kvCard(theme, "Alpha", [["Region", "eu-west-1"], ["Owner", "platform"]]), kvCard(theme, "Beta", [["Region", "us-east-1"], ["Owner", "data"]])]));
	c.addChild(progressRow(theme, "Indexing", 0.6, "60%"));
	c.addChild(progressRow(theme, "Uploading", undefined, "waiting"));
	const acc = new Accordion(theme, [{ title: "Logs", body: () => new Text("log body", 2, 0) }, { title: "Env", body: () => new Text("env body", 2, 0) }]);
	acc.toggle(0);
	c.addChild(acc);
	c.addChild(statusStrip(theme, [{ text: "main", priority: 3 }, { text: "3 files", priority: 2 }, { text: "ahead 1", priority: 1 }]));
	c.addChild(new Section({ title: "Section", body: new Text("x", 0, 0), ruleGlyph: "-", ruleWidth: "fill" }));
	return c;
}
export default demo;
