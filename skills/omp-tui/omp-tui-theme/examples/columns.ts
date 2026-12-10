/**
 * ANSI- and wide-character-safe column alignment built only on `visibleWidth` / `truncateToWidth`.
 *
 * NEVER use `String.prototype.padEnd/padStart` or `.length` on styled or user text:
 *  - `.length` counts the bytes of escape codes ("\x1b[38;2;250;151;31m..." adds ~19 phantom columns)
 *  - CJK / emoji / many nerd glyphs are 2 cells (or 1 cell with surprising code-unit lengths)
 *  - OSC-8 hyperlinks wrap text in invisible sequences
 * Everything here measures with omp's own `visibleWidth` (utils.ts:342), the same function the
 * renderer uses to verify that no line exceeds the terminal width.
 */
import { Ellipsis, padding, truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";

export type Align = "left" | "right" | "center";

/** Pad (never truncate) `text` to `width` visible columns. */
export function padVisible(text: string, width: number, align: Align = "left"): string {
	const gap = Math.max(0, width - visibleWidth(text));
	if (align === "right") return padding(gap) + text;
	if (align === "center") return padding(Math.floor(gap / 2)) + text + padding(gap - Math.floor(gap / 2));
	return text + padding(gap);
}

/** Fit `text` into exactly `width` visible columns: truncate with an ellipsis if long, pad if short. */
export function fitCell(text: string, width: number, align: Align = "left", ellipsis: Ellipsis = Ellipsis.Unicode): string {
	if (width <= 0) return "";
	const clipped = visibleWidth(text) > width ? truncateToWidth(text, width, ellipsis) : text;
	return padVisible(clipped, width, align);
}

export interface ColumnSpec {
	align?: Align;
	/** Lower bound when the table has to shrink (flex column only). Default 4. */
	minWidth?: number;
	/** Hard cap for this column's natural width. */
	maxWidth?: number;
}

export interface AlignOptions {
	/** Total terminal width; the result lines never exceed it. */
	width: number;
	/** Spaces between columns. Default 2. */
	gap?: number;
	/** Left margin. Default 1 (omp widgets indent one cell). */
	indent?: number;
	/** Per-column settings, index-aligned with the row cells. */
	columns?: readonly ColumnSpec[];
	/** Index of the column that absorbs shrinking when the table is too wide. Default: last. */
	flex?: number;
	ellipsis?: Ellipsis;
}

/**
 * Align rows of (already styled) cells into columns. The last column is not padded, so lines
 * never end in trailing spaces. Returns one string per row, each `visibleWidth <= width`.
 */
export function alignColumns(rows: readonly (readonly string[])[], options: AlignOptions): string[] {
	const { width, gap = 2, indent = 1, columns = [], ellipsis = Ellipsis.Unicode } = options;
	const count = Math.max(0, ...rows.map(r => r.length));
	if (count === 0) return [];
	const flex = options.flex ?? count - 1;

	// Natural widths by visible measurement.
	const widths: number[] = [];
	for (let c = 0; c < count; c++) {
		let w = 0;
		for (const row of rows) w = Math.max(w, visibleWidth(row[c] ?? ""));
		const cap = columns[c]?.maxWidth;
		widths.push(cap === undefined ? w : Math.min(w, cap));
	}

	// Shrink the flex column first, then (if still too wide) the others from the right.
	const budget = Math.max(0, width - indent - gap * (count - 1));
	let over = widths.reduce((a, b) => a + b, 0) - budget;
	const shrink = (c: number): void => {
		if (over <= 0) return;
		const floor = columns[c]?.minWidth ?? 4;
		const take = Math.min(over, Math.max(0, (widths[c] ?? 0) - floor));
		widths[c] = (widths[c] ?? 0) - take;
		over -= take;
	};
	shrink(flex);
	for (let c = count - 1; c >= 0 && over > 0; c--) if (c !== flex) shrink(c);

	return rows.map(row => {
		const cells = widths.map((w, c) => {
			const isLast = c === count - 1;
			const align = columns[c]?.align ?? "left";
			const text = row[c] ?? "";
			// Last left-aligned column: truncate but do not pad (no trailing whitespace).
			if (isLast && align === "left") return visibleWidth(text) > w ? truncateToWidth(text, w, ellipsis) : text;
			return fitCell(text, w, align, ellipsis);
		});
		const line = padding(indent) + cells.join(padding(gap));
		return truncateToWidth(line, width, ellipsis);
	});
}
