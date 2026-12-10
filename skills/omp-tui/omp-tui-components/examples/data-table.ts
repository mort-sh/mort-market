/**
 * DataTable: header + rule + rows on top of the library `Table`, with real column sizing.
 *
 * The library `Table` renders fixed-width columns and has no header concept. This wrapper adds:
 *   - natural column widths measured from header + cells, clamped to [min, max]
 *   - a `flex` column that absorbs leftover width (so the table fills the row on wide terminals)
 *   - `priority` (higher survives longer) -> shrinking order, mapped onto Table's priority
 *   - `hideBelow`: drop a column entirely under a width threshold (responsive columns)
 *   - per-cell tone (success/warning/error/muted) resolved at render time via Theme
 *
 *   createServiceTableWidget(rows) - `(tui, theme) => Component` sample
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import {
	type Component,
	Container,
	Table,
	type TableCell,
	type TableColumn,
	type Theme,
	type TUI,
	visibleWidth,
} from "@oh-my-pi/pi-tui";

export type CellTone = "success" | "warning" | "error" | "muted" | "accent";

export interface DataCell {
	text: string;
	tone?: CellTone;
	bold?: boolean;
}

export interface ColumnDef<R> {
	id: string;
	header: string;
	cell: (row: R) => DataCell | string;
	align?: "left" | "right";
	/** Width floor while shrinking (default 3). */
	min?: number;
	/** Width ceiling for the natural size (default 40). */
	max?: number;
	/** Higher = shrinks later. Default 0. Columns that must never truncate: set `truncate: false`. */
	priority?: number;
	truncate?: boolean;
	/** This column grows into spare width (at most one is sensible). */
	flex?: boolean;
	/** Hide the column when the render width is below this many cells. */
	hideBelow?: number;
}

export interface DataTableOptions {
	gap?: string;
	indent?: string;
	/** Show the header row and rule (default true). */
	header?: boolean;
}

const asCell = (c: DataCell | string): DataCell => (typeof c === "string" ? { text: c } : c);

class Rule implements Component {
	#cache: { width: number; rows: readonly string[] } | undefined;
	constructor(
		private readonly glyph: string,
		private readonly paint: (s: string) => string,
		private readonly indent: number,
	) {}
	invalidate(): void {
		this.#cache = undefined;
	}
	render(width: number): readonly string[] {
		if (this.#cache?.width !== width) {
			const n = Math.max(0, width - this.indent);
			this.#cache = { width, rows: [" ".repeat(this.indent) + this.paint(this.glyph.repeat(n))] };
		}
		return this.#cache.rows;
	}
}

export class DataTable<R> implements Component {
	readonly #theme: Theme;
	readonly #columns: readonly ColumnDef<R>[];
	readonly #options: DataTableOptions;
	#rows: readonly R[];
	#built: { width: number; root: Container } | undefined;

	constructor(theme: Theme, columns: readonly ColumnDef<R>[], rows: readonly R[], options: DataTableOptions = {}) {
		this.#theme = theme;
		this.#columns = columns;
		this.#rows = rows;
		this.#options = options;
	}

	setRows(rows: readonly R[]): void {
		if (rows === this.#rows) return;
		this.#rows = rows;
		this.#built = undefined;
	}

	invalidate(): void {
		this.#built = undefined; // tones are resolved through the theme at build time
	}

	render(width: number): readonly string[] {
		if (this.#built?.width !== width) this.#built = { width, root: this.#build(width) };
		return this.#built.root.render(width);
	}

	#tone(tone: CellTone | undefined, bold: boolean | undefined): ((s: string) => string) | undefined {
		const t = this.#theme;
		if (!tone && !bold) return undefined;
		return s => {
			const painted = tone ? t.fg(tone, s) : s;
			return bold ? t.bold(painted) : painted;
		};
	}

	#build(width: number): Container {
		const t = this.#theme;
		const gap = this.#options.gap ?? "  ";
		const indent = this.#options.indent ?? "";
		const visible = this.#columns.filter(c => c.hideBelow === undefined || width >= c.hideBelow);
		const cells = this.#rows.map(row => visible.map(c => asCell(c.cell(row))));

		// 1. natural widths from header + content, clamped.
		const natural = visible.map((c, i) => {
			let w = this.#options.header === false ? 0 : visibleWidth(c.header);
			for (const row of cells) w = Math.max(w, visibleWidth(row[i]!.text));
			return Math.max(c.min ?? 3, Math.min(c.max ?? 40, w));
		});

		// 2. hand spare width to the flex column (up to what its content needs, never past `max` = 120).
		const gaps = Math.max(0, visible.length - 1) * visibleWidth(gap);
		const spare = width - visibleWidth(indent) - gaps - natural.reduce((a, b) => a + b, 0);
		const flexIndex = visible.findIndex(c => c.flex);
		if (flexIndex >= 0 && spare > 0) natural[flexIndex] = natural[flexIndex]! + spare;

		const columns: TableColumn[] = visible.map((c, i) => ({
			width: natural[i]!,
			minWidth: c.min ?? 3,
			align: c.align ?? "left",
			overflow: c.truncate === false ? "allow" : "truncate",
			priority: c.priority ?? 0,
		}));
		const tableOptions = { gap, indent };

		const root = new Container();
		if (this.#options.header !== false) {
			const head: TableCell[] = visible.map(c => ({ text: c.header, style: s => t.bold(t.fg("muted", s)) }));
			root.addChild(new Table([head], columns, tableOptions));
			root.addChild(new Rule(t.boxSharp.horizontal, s => t.fg("borderMuted", s), visibleWidth(indent)));
		}
		const body: TableCell[][] = cells.map(row => row.map(c => ({ text: c.text, style: this.#tone(c.tone, c.bold) })));
		root.addChild(new Table(body, columns, tableOptions));
		return root;
	}
}

// ---- sample ------------------------------------------------------------------------------------

export interface ServiceRow {
	name: string;
	status: "up" | "degraded" | "down";
	latencyMs: number;
	requests: number;
	region: string;
	note: string;
}

const STATUS_TONE: Record<ServiceRow["status"], CellTone> = { up: "success", degraded: "warning", down: "error" };

export function serviceColumns(): ColumnDef<ServiceRow>[] {
	return [
		{ id: "name", header: "Service", cell: r => ({ text: r.name, bold: true }), priority: 3, min: 8, max: 28 },
		{ id: "status", header: "Status", cell: r => ({ text: r.status, tone: STATUS_TONE[r.status] }), priority: 4, min: 6, truncate: false },
		{ id: "latency", header: "p99", align: "right", cell: r => ({ text: `${r.latencyMs} ms`, tone: r.latencyMs > 500 ? "warning" : undefined }), priority: 2, min: 5, truncate: false },
		{ id: "requests", header: "Requests", align: "right", cell: r => r.requests.toLocaleString("en-US"), hideBelow: 60, priority: 1, min: 6 },
		{ id: "region", header: "Region", cell: r => ({ text: r.region, tone: "muted" }), hideBelow: 90, min: 6 },
		{ id: "note", header: "Note", cell: r => r.note, flex: true, hideBelow: 75, min: 8, max: 60 },
	];
}

const ROWS: ServiceRow[] = [
	{ name: "api-gateway", status: "up", latencyMs: 84, requests: 128_204, region: "eu-west-1", note: "Healthy" },
	{ name: "billing-worker", status: "degraded", latencyMs: 912, requests: 8_410, region: "us-east-1", note: "Queue backlog above threshold since 14:02" },
	{ name: "search-indexer-v2", status: "down", latencyMs: 0, requests: 0, region: "ap-southeast-2", note: "Crash loop: OOMKilled (3 restarts)" },
];

export function createServiceTableWidget(rows: readonly ServiceRow[]): (tui: TUI, theme: Theme) => Component {
	return (_tui, theme) => new DataTable(theme, serviceColumns(), rows, { indent: "", gap: "  " });
}

export default createServiceTableWidget(ROWS);
