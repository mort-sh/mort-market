/**
 * Tree explorer with a detail Disclosure.
 *
 *   TreeExplorer(theme, roots, options) - keyed hierarchy (TreeView) + collapsible detail pane (Disclosure)
 *   createTreeExplorerWidget(roots)     - `(tui, theme) => Component`
 *
 * Keys (handleInput): Up/Down move, Right/Enter expand, Left collapse (or jump to parent), Space toggle,
 * `d` shows/hides the detail pane. TreeView has NO key handling or expand state of its own: expansion
 * lives in a Set read by `isExpanded`, and `tree.invalidate()` re-projects after it changes.
 * Narrow widths: TreeView truncates each physical row with an ellipsis; nothing wraps.
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import {
	type Component,
	Container,
	Disclosure,
	matchesKey,
	Spacer,
	Text,
	type Theme,
	TreeView,
	type TreeViewRowContext,
	truncateToWidth,
	type TUI,
} from "@oh-my-pi/pi-tui";

export interface ExplorerNode {
	id: string;
	label: string;
	/** Extra dim text after the label (size, count, ...). */
	meta?: string;
	status?: "ok" | "warn" | "bad";
	detail?: string;
	children?: readonly ExplorerNode[];
}

export interface TreeExplorerOptions {
	expanded?: Iterable<string>;
	selected?: string;
	/** Logical rows kept on screen; a scrollbar appears when the tree is taller. */
	maxRows?: number;
	detailOpen?: boolean;
}

const STATUS_TONE = {
	ok: { color: "success", glyph: "success" },
	warn: { color: "warning", glyph: "warning" },
	bad: { color: "error", glyph: "error" },
} as const;

/** Mutable single-line component: caches per width and keeps the same array until text/width change. */
class Line implements Component {
	#text = "";
	#cache: { width: number; text: string; rows: readonly string[] } | undefined;
	set(text: string): void {
		this.#text = text;
	}
	invalidate(): void {
		this.#cache = undefined;
	}
	render(width: number): readonly string[] {
		if (this.#cache?.width !== width || this.#cache.text !== this.#text) {
			this.#cache = { width, text: this.#text, rows: [truncateToWidth(this.#text, width)] };
		}
		return this.#cache.rows;
	}
}

export class TreeExplorer implements Component {
	readonly #theme: Theme;
	readonly #expanded: Set<string>;
	readonly #tree: TreeView<ExplorerNode, string>;
	readonly #summary = new Line();
	readonly #detailText = new Text("", 2, 0);
	readonly #detail: Disclosure;
	readonly #root = new Container();

	constructor(theme: Theme, roots: readonly ExplorerNode[], options: TreeExplorerOptions = {}) {
		this.#theme = theme;
		this.#expanded = new Set(options.expanded ?? []);
		this.#tree = new TreeView<ExplorerNode, string>({
			theme,
			roots,
			getKey: n => n.id,
			getChildren: n => n.children ?? [],
			isExpanded: n => this.#expanded.has(n.id),
			selectedKey: options.selected,
			maxRows: options.maxRows,
			scrollbar: options.maxRows !== undefined,
			scrollbarTheme: { track: s => theme.fg("borderMuted", s), thumb: s => theme.fg("accent", s) },
			// File-explorer look: indent by depth instead of the stock branch-connector gutter.
			renderPrefix: row => {
				const indent = "  ".repeat(row.depth);
				return { first: indent, continuation: indent };
			},
			renderLeading: (_n, ctx) => (ctx.selected ? `${theme.fg("accent", theme.nav.cursor)} ` : "  "),
			renderRow: (n, ctx) => this.#renderRow(n, ctx),
			styleSelected: line => theme.bg("selectedBg", line),
		});
		this.#detail = new Disclosure({
			summary: this.#summary,
			body: () => this.#detailText,
			expanded: options.detailOpen ?? true,
		});
		this.#syncDetail();
		this.#root.addChild(this.#tree);
		this.#root.addChild(new Spacer(1));
		this.#root.addChild(this.#detail);
	}

	get selected(): ExplorerNode | undefined {
		return this.#tree.selectedItem;
	}

	#renderRow(n: ExplorerNode, ctx: TreeViewRowContext<ExplorerNode, string>): string {
		const t = this.#theme;
		const hasKids = (n.children?.length ?? 0) > 0;
		const chevron = hasKids ? (this.#expanded.has(n.id) ? t.nav.collapse : t.nav.expand) : " ";
		const label = ctx.selected ? t.bold(n.label) : hasKids ? t.fg("accent", n.label) : n.label;
		const meta = n.meta ? ` ${t.fg("dim", n.meta)}` : "";
		const tone = n.status === undefined ? undefined : STATUS_TONE[n.status];
		const status = tone ? ` ${t.fg(tone.color, t.status[tone.glyph])}` : "";
		return `${t.fg("muted", chevron)} ${label}${meta}${status}`;
	}

	#syncDetail(): void {
		const t = this.#theme;
		const node = this.#tree.selectedItem;
		const arrow = this.#detail.expanded ? t.nav.collapse : t.nav.expand;
		this.#summary.set(
			`${t.fg("muted", arrow)} ${t.fg("muted", "Details")} ${node ? t.bold(node.label) : t.fg("dim", "(nothing selected)")}`,
		);
		this.#detailText.setText(node?.detail ?? t.fg("dim", "No details."));
	}

	handleInput(data: string): boolean {
		const node = this.#tree.selectedItem;
		const hasKids = (node?.children?.length ?? 0) > 0;
		if (matchesKey(data, "up")) this.#tree.moveSelection(-1);
		else if (matchesKey(data, "down")) this.#tree.moveSelection(1);
		else if ((matchesKey(data, "right") || matchesKey(data, "enter")) && node && hasKids) {
			this.#setExpanded(node.id, true);
		} else if (matchesKey(data, "space") && node && hasKids) {
			this.#setExpanded(node.id, !this.#expanded.has(node.id));
		} else if (matchesKey(data, "left")) {
			if (node && hasKids && this.#expanded.has(node.id)) this.#setExpanded(node.id, false);
			else {
				const row = this.#tree.rows[this.#tree.selectionIndex];
				if (row?.parentKey !== undefined) this.#tree.setSelectedKey(row.parentKey);
			}
		} else if (data === "d") this.#detail.setExpanded(!this.#detail.expanded);
		else return false;
		this.#syncDetail();
		return true;
	}

	#setExpanded(id: string, open: boolean): void {
		if (open) this.#expanded.add(id);
		else this.#expanded.delete(id);
		this.#tree.invalidate(); // isExpanded is read during projection; re-project now.
	}

	invalidate(): void {
		this.#syncDetail();
		this.#root.invalidate();
	}

	render(width: number): readonly string[] {
		return this.#root.render(width);
	}

	dispose(): void {
		this.#root.dispose();
	}
}

export function createTreeExplorerWidget(
	roots: readonly ExplorerNode[],
	options?: TreeExplorerOptions,
): (tui: TUI, theme: Theme) => TreeExplorer {
	return (_tui, theme) => new TreeExplorer(theme, roots, options);
}

const LONG = "very-long-generated-file-name-for-narrow-widths.generated.ts";
const SAMPLE: readonly ExplorerNode[] = [
	{
		id: "src",
		label: "src",
		meta: "4 items",
		children: [
			{
				id: "src/components",
				label: "components",
				children: [
					{ id: "src/components/button.ts", label: "button.ts", meta: "1.2 kB", status: "ok", detail: "Pure display component. No pending changes." },
					{ id: "src/components/table.ts", label: "table.ts", meta: "4.8 kB", status: "warn", detail: "Modified locally.\nCovered by 2 of 3 tests." },
				],
			},
			{ id: "src/index.ts", label: "index.ts", meta: "640 B", status: "ok", detail: "Entry point." },
			{ id: `src/${LONG}`, label: LONG, status: "bad", detail: "Generation failed: missing schema." },
		],
	},
	{ id: "tests", label: "tests", meta: "12 items", children: [{ id: "tests/table.test.ts", label: "table.test.ts", status: "ok" }] },
	{ id: "README.md", label: "README.md", meta: "2 kB", detail: "Project overview." },
];

export default createTreeExplorerWidget(SAMPLE, {
	expanded: ["src", "src/components"],
	selected: "src/components/table.ts",
	maxRows: 7,
});
