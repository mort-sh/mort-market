/**
 * Sidebar + main master/detail: SplitPane (sidebar list | scrollable Markdown).
 *
 *   MasterDetail(theme, docs, { height })  - Component with handleInput
 *   createMasterDetailWidget(docs, opts)    - `(tui, theme) => Component`
 *   markdownThemeFrom(theme)                - build a MarkdownTheme from the factory Theme
 *
 * Keys: Left/Right (or [ ]) switch document; Up/Down/PgUp/PgDn/Home/End scroll the main pane.
 * Narrow behaviour: below `splitAt` (70 cols) the SplitPane collapses to the main pane only
 * (`narrowPane: "right"`) and the header line shows "<n>/<total> <title>" so the sidebar is not lost.
 * `height` is passed to the SplitPane; its Row forwards the budget to the ScrollView via setHeight().
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import {
	type Component,
	Markdown,
	type MarkdownTheme,
	matchesKey,
	ScrollView,
	SplitPane,
	type Theme,
	TruncatedText,
	truncateToWidth,
	type TUI,
	Container,
} from "@oh-my-pi/pi-tui";

export interface DocEntry {
	id: string;
	title: string;
	markdown: string;
}

/**
 * Markdown colors resolved from the factory theme. `getMarkdownTheme()` (exported by pi-tui) reads the
 * module-level theme singleton, which an extension's separate module graph may not share with the host.
 */
export function markdownThemeFrom(t: Theme): MarkdownTheme {
	return {
		heading: s => t.bold(t.fg("mdHeading", s)),
		link: s => t.fg("mdLink", s),
		linkUrl: s => t.fg("mdLinkUrl", s),
		code: s => t.fg("mdCode", s),
		codeBlock: s => t.fg("mdCodeBlock", s),
		codeBlockBorder: s => t.fg("mdCodeBlockBorder", s),
		quote: s => t.fg("mdQuote", s),
		quoteBorder: s => t.fg("mdQuoteBorder", s),
		hr: s => t.fg("mdHr", s),
		listBullet: s => t.fg("mdListBullet", s),
		bold: s => t.bold(s),
		italic: s => t.italic(s),
		strikethrough: s => t.strikethrough(s),
		underline: s => t.underline(s),
	};
}

class Sidebar implements Component {
	#cache: { width: number; active: number; rows: readonly string[] } | undefined;
	constructor(
		private readonly theme: Theme,
		private readonly docs: readonly DocEntry[],
		private readonly active: () => number,
	) {}
	invalidate(): void {
		this.#cache = undefined;
	}
	render(width: number): readonly string[] {
		const active = this.active();
		// Return the same array while nothing changed: Row/SplitPane memoize on reference equality.
		if (this.#cache?.width === width && this.#cache.active === active) return this.#cache.rows;
		const t = this.theme;
		const rows = this.docs.map((doc, i) => {
			const row = i === active ? `${t.fg("accent", t.nav.cursor)} ${t.bold(doc.title)}` : `  ${t.fg("muted", doc.title)}`;
			return truncateToWidth(row, width);
		});
		this.#cache = { width, active, rows };
		return rows;
	}
}

export interface MasterDetailOptions {
	/** Rows for the split area (sidebar and main pane share it). */
	height?: number;
	splitAt?: number;
}

export class MasterDetail implements Component {
	readonly #theme: Theme;
	readonly #docs: readonly DocEntry[];
	readonly #markdown: Markdown;
	readonly #scroll: ScrollView;
	readonly #root = new Container();
	#index = 0;
	#headerCache: { width: number; index: number; rows: readonly string[] } | undefined;

	constructor(theme: Theme, docs: readonly DocEntry[], options: MasterDetailOptions = {}) {
		this.#theme = theme;
		this.#docs = docs;
		const height = options.height ?? 12;
		this.#markdown = new Markdown(docs[0]?.markdown ?? "", 1, 0, markdownThemeFrom(theme));
		this.#scroll = new ScrollView(this.#markdown, {
			height,
			scrollbar: "auto",
			theme: { track: s => theme.fg("borderMuted", s), thumb: s => theme.fg("accent", s) },
		});
		const split = new SplitPane({
			left: new Sidebar(theme, docs, () => this.#index),
			right: this.#scroll,
			leftSize: { ratio: 0.25, min: 14, max: 28 },
			rightMinWidth: 30,
			splitAt: options.splitAt ?? 70,
			narrowPane: "right",
			divider: () => theme.fg("borderMuted", ` ${theme.boxSharp.vertical} `), // late-bound: theme-safe
			height,
		});
		this.#root.addChild({ render: width => this.#header(width), invalidate: () => (this.#headerCache = undefined) });
		this.#root.addChild(split);
	}

	#header(width: number): readonly string[] {
		if (this.#headerCache?.width === width && this.#headerCache.index === this.#index) return this.#headerCache.rows;
		const t = this.#theme;
		const doc = this.#docs[this.#index];
		const counter = t.fg("dim", `${this.#index + 1}/${this.#docs.length}`);
		const line = new TruncatedText(`${t.bold(t.fg("accent", doc?.title ?? ""))} ${counter}`).render(width);
		this.#headerCache = { width, index: this.#index, rows: line };
		return line;
	}

	select(index: number): void {
		const next = Math.max(0, Math.min(index, this.#docs.length - 1));
		if (next === this.#index) return;
		this.#index = next;
		this.#markdown.setText(this.#docs[next]!.markdown);
		this.#scroll.scrollToTop();
	}

	handleInput(data: string): boolean {
		if (matchesKey(data, "left") || data === "[") this.select(this.#index - 1);
		else if (matchesKey(data, "right") || data === "]") this.select(this.#index + 1);
		else return this.#scroll.handleScrollKey(data);
		return true;
	}

	invalidate(): void {
		this.#root.invalidate();
	}

	render(width: number): readonly string[] {
		return this.#root.render(width);
	}

	dispose(): void {
		this.#root.dispose();
	}
}

export function createMasterDetailWidget(
	docs: readonly DocEntry[],
	options?: MasterDetailOptions,
): (tui: TUI, theme: Theme) => MasterDetail {
	return (_tui, theme) => new MasterDetail(theme, docs, options);
}

const DOCS: DocEntry[] = [
	{
		id: "intro",
		title: "Introduction",
		markdown:
			"# Introduction\n\nThis pane is a **Markdown** component inside a `ScrollView`.\n\n- Sidebar on the left\n- Scrollbar appears only when the text overflows\n- Narrow terminals show this pane alone\n\n> Tip: pass a `height` so the split has a fixed row budget.\n",
	},
	{
		id: "api",
		title: "API reference",
		markdown:
			"# API\n\n| Method | Purpose |\n|---|---|\n| `select(i)` | switch document |\n| `handleInput(d)` | keys |\n\n```ts\nconst panel = new MasterDetail(theme, docs, { height: 10 });\n```\n\nMore text to force scrolling.\n\n1. one\n2. two\n3. three\n4. four\n",
	},
	{ id: "faq", title: "FAQ", markdown: "# FAQ\n\nNothing here yet." },
];

export default createMasterDetailWidget(DOCS, { height: 10 });
