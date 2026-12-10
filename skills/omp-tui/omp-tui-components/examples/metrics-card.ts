/**
 * Metrics dashboard: bordered KPI cards laid out as a responsive grid.
 *
 *   MetricCard       - one card: state glyph + title, delta, big value, progress bar, key/value details
 *   MetricDashboard  - 3 columns >= 110 cols, 2 columns >= 72, otherwise 1 column
 *   createMetricsDashboardWidget(data) - `(tui, theme) => Component` for ctx.ui.setWidget(...)
 *
 * Primitives used: Section, Box (border), Row, Container, TruncatedText, ProgressBar, KeyValueList.
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import {
	Box,
	Container,
	KeyValueList,
	ProgressBar,
	Row,
	type RowChild,
	Section,
	type Component,
	type Theme,
	type TUI,
	TruncatedText,
	visibleWidth,
} from "@oh-my-pi/pi-tui";

export type MetricState = "ok" | "warn" | "bad" | "idle";

export interface MetricCardData {
	title: string;
	/** Preformatted headline value, e.g. "1,204" or "98.2%". */
	value: string;
	unit?: string;
	/** Preformatted change, e.g. "+12%". Shown top-right. */
	delta?: string;
	state: MetricState;
	/** 0..1 utilisation; omit to hide the bar. */
	fraction?: number;
	details?: ReadonlyArray<{ label: string; value: string }>;
}

type ThemeColorName = Parameters<Theme["fg"]>[0];

const STATE_COLOR: Record<MetricState, ThemeColorName> = {
	ok: "success",
	warn: "warning",
	bad: "error",
	idle: "muted",
};

function stateGlyph(theme: Theme, state: MetricState): string {
	switch (state) {
		case "ok":
			return theme.status.success;
		case "warn":
			return theme.status.warning;
		case "bad":
			return theme.status.error;
		case "idle":
			return theme.status.pending;
	}
}

/**
 * One KPI card. Colors are baked into child components, so `invalidate()` (called by the host on
 * theme change) rebuilds the children instead of just clearing caches.
 */
export class MetricCard implements Component {
	#theme: Theme;
	#data: MetricCardData;
	#key: string;
	#root: Component;

	constructor(theme: Theme, data: MetricCardData) {
		this.#theme = theme;
		this.#data = data;
		this.#key = JSON.stringify(data);
		this.#root = this.#build();
	}

	/** Returns false (and keeps the cached render array) when nothing changed. */
	setData(data: MetricCardData): boolean {
		const key = JSON.stringify(data);
		if (key === this.#key) return false;
		this.#data = data;
		this.#key = key;
		this.#root = this.#build();
		return true;
	}

	invalidate(): void {
		this.#root = this.#build();
	}

	render(width: number): readonly string[] {
		return this.#root.render(width);
	}

	#build(): Component {
		const t = this.#theme;
		const d = this.#data;
		const color = STATE_COLOR[d.state];
		const paint = (s: string) => t.fg(color, s);

		const box = new Box(1, 0, undefined, {
			chars: t.boxRound,
			color: s => t.fg(d.state === "idle" ? "borderMuted" : color, s),
		});

		// Header row: "<glyph> Title" grows, delta is fixed-width on the right.
		const delta = d.delta ?? "";
		const header = new Row({
			gap: " ",
			children: [
				{
					content: new TruncatedText(`${paint(stateGlyph(t, d.state))} ${t.fg("muted", d.title)}`),
					grow: 1,
					minWidth: 6,
				},
				...(delta ? [{ content: new TruncatedText(paint(delta)), width: visibleWidth(delta) }] : []),
			],
		});
		box.addChild(header);

		// Headline value: bold number + dim unit, one line, clipped with an ellipsis when too narrow.
		const unit = d.unit ? ` ${t.fg("dim", d.unit)}` : "";
		box.addChild(new TruncatedText(`${t.bold(d.value)}${unit}`));

		if (d.fraction !== undefined) {
			box.addChild(
				new ProgressBar(d.fraction, {
					showPercentage: true,
					maxWidth: 40, // keep bars readable on very wide terminals
					style: {
						filled: t.progress.filled,
						empty: t.progress.empty,
						styleFilled: paint,
						styleEmpty: s => t.fg("dim", s),
					},
				}),
			);
		}

		if (d.details && d.details.length > 0) {
			const labelWidth = Math.max(...d.details.map(r => visibleWidth(r.label)));
			box.addChild(
				new KeyValueList(
					d.details.map(r => ({
						label: r.label,
						value: r.value,
						labelStyle: (s: string) => t.fg("muted", s),
					})),
					{ labelWidth, gap: " ", minValueWidth: 6, labelOverflow: "truncate" },
				),
			);
		}
		return box;
	}
}

/** Picks a column count from the render width; each layout is built once and cached. */
export class MetricDashboard implements Component {
	#cards: MetricCard[];
	#layouts = new Map<number, Container>();
	#gap: string;

	constructor(theme: Theme, data: readonly MetricCardData[], gap = "  ") {
		this.#cards = data.map(d => new MetricCard(theme, d));
		this.#gap = gap;
	}

	setData(data: readonly MetricCardData[]): void {
		data.forEach((d, i) => this.#cards[i]?.setData(d));
	}

	invalidate(): void {
		for (const card of this.#cards) card.invalidate();
		for (const layout of this.#layouts.values()) layout.invalidate();
	}

	render(width: number): readonly string[] {
		const columns = width >= 110 ? 3 : width >= 72 ? 2 : 1;
		let layout = this.#layouts.get(columns);
		if (!layout) {
			layout = new Container();
			for (let i = 0; i < this.#cards.length; i += columns) {
				const slice = this.#cards.slice(i, i + columns);
				// Pad a short last row with empty slots so cards keep a uniform width.
				const children: RowChild[] = slice.map(content => ({ content, grow: 1, minWidth: 14 }));
				while (children.length < columns) {
					children.push({ content: new Container(), grow: 1, minWidth: 14 });
				}
				layout.addChild(columns === 1 ? slice[0]! : new Row({ children, gap: this.#gap }));
			}
			this.#layouts.set(columns, layout);
		}
		return layout.render(width);
	}
}

export interface MetricsDashboardData {
	title: string;
	cards: readonly MetricCardData[];
}

/** Titled dashboard: Section heading + rule, then the card grid. */
export function createMetricsDashboardWidget(
	data: MetricsDashboardData,
): (tui: TUI, theme: Theme) => Component {
	return (_tui, theme) => {
		const grid = new MetricDashboard(theme, data.cards);
		return new Section({
			title: theme.bold(theme.fg("accent", data.title)),
			body: grid,
			ruleGlyph: theme.boxSharp.horizontal,
			ruleWidth: "fill",
			ruleStyle: s => theme.fg("borderMuted", s),
			blankAfter: false,
		});
	};
}

/** Default export = demo factory, used by scripts/render-example.ts. */
export default createMetricsDashboardWidget({
	title: "Service health",
	cards: [
		{
			title: "Requests / min",
			value: "12,408",
			delta: "+8.2%",
			state: "ok",
			fraction: 0.62,
			details: [
				{ label: "p50", value: "42 ms" },
				{ label: "p99", value: "310 ms" },
			],
		},
		{
			title: "Error rate",
			value: "2.4",
			unit: "%",
			delta: "+1.1%",
			state: "warn",
			fraction: 0.24,
			details: [
				{ label: "5xx", value: "118" },
				{ label: "Last incident", value: "14 minutes ago" },
			],
		},
		{
			title: "Disk usage",
			value: "91",
			unit: "% of 512 GB",
			delta: "+3 GB",
			state: "bad",
			fraction: 0.91,
			details: [{ label: "Mount", value: "/var/lib/very/long/mount/path/name" }],
		},
		{ title: "Queue depth", value: "0", state: "idle", details: [{ label: "Workers", value: "idle" }] },
	],
});
