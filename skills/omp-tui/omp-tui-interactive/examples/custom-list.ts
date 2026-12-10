/**
 * Hand-built keyboard-driven multi-select list with a key-hint bar, a scrolling
 * viewport, and mouse support. Use when SelectList is too rigid (marks, custom
 * row layout, extra action keys).
 *
 * Key handling rules shown here:
 *  - navigation / confirm / cancel go through getKeybindings().matches(...) so
 *    user remaps and the defaults (arrows, ctrl+c ...) keep working
 *  - component-specific keys (space, a, d) use matchesKey(data, "<id>") - never
 *    raw byte compares like data === "\x1b[A"
 *  - hints are generated from the same ids, so they never drift
 *
 * Mouse (wheel / hover / click) only arrives in a `fullscreen: true` overlay.
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import {
	type Component,
	getKeybindings,
	matchesKey,
	padding,
	routeSgrMouseInput,
	scrollOffsetForRow,
	type Theme,
	truncateToWidth,
	visibleWidth,
} from "@oh-my-pi/pi-tui";
import { keyHint, rawKeyHint } from "@oh-my-pi/pi-tui/chrome";

export interface Row {
	id: string;
	label: string;
	detail?: string;
}

export class MarkList implements Component {
	#rows: Row[];
	#cursor = 0;
	#offset = 0;
	#hover: number | null = null;
	readonly #marked = new Set<string>();
	/** screen row (0-based, relative to this component) -> row index, rebuilt every render */
	#hitRows = new Map<number, number>();

	constructor(
		private readonly theme: Theme,
		rows: Row[],
		private readonly done: (ids: string[] | undefined) => void,
		private readonly viewportRows = 8,
	) {
		this.#rows = rows;
	}

	#move(delta: number, wrap = true): void {
		const n = this.#rows.length;
		if (n === 0) return;
		const next = this.#cursor + delta;
		this.#cursor = wrap ? (next + n) % n : Math.max(0, Math.min(n - 1, next));
		this.#offset = scrollOffsetForRow(this.#offset, this.#cursor, n, this.viewportRows, "nearest");
	}

	#toggle(index: number): void {
		const row = this.#rows[index];
		if (!row) return;
		if (!this.#marked.delete(row.id)) this.#marked.add(row.id);
	}

	#confirm(): void {
		const row = this.#rows[this.#cursor];
		this.done(this.#marked.size > 0 ? [...this.#marked] : row ? [row.id] : []);
	}

	handleInput(data: string): void {
		if (data.startsWith("\x1b[<")) {
			routeSgrMouseInput(data, event => {
				if (event.wheel !== null) {
					this.#move(event.wheel, false);
					return true;
				}
				const index = this.#hitRows.get(event.row);
				if (event.motion) {
					this.#hover = index ?? null;
					return true;
				}
				if (event.leftClick && index !== undefined) {
					this.#cursor = index;
					this.#toggle(index);
					return true;
				}
				return false;
			});
			return;
		}
		const kb = getKeybindings();
		if (kb.matches(data, "tui.select.cancel")) this.done(undefined);
		else if (kb.matches(data, "tui.select.up")) this.#move(-1);
		else if (kb.matches(data, "tui.select.down")) this.#move(1);
		else if (kb.matches(data, "tui.select.pageUp")) this.#move(-this.viewportRows, false);
		else if (kb.matches(data, "tui.select.pageDown")) this.#move(this.viewportRows, false);
		else if (matchesKey(data, "home")) this.#move(-this.#cursor, false);
		else if (matchesKey(data, "end")) this.#move(this.#rows.length, false);
		else if (matchesKey(data, "space")) this.#toggle(this.#cursor);
		else if (matchesKey(data, "a")) {
			if (this.#marked.size === this.#rows.length) this.#marked.clear();
			else for (const row of this.#rows) this.#marked.add(row.id);
		} else if (matchesKey(data, "d")) {
			const row = this.#rows[this.#cursor];
			if (row) {
				this.#rows = this.#rows.filter(candidate => candidate !== row);
				this.#marked.delete(row.id);
				this.#move(0); // re-clamp cursor and offset
				this.#cursor = Math.min(this.#cursor, Math.max(0, this.#rows.length - 1));
			}
		} else if (kb.matches(data, "tui.select.confirm")) this.#confirm();
	}

	render(width: number): readonly string[] {
		const t = this.theme;
		const lines: string[] = [t.bold(t.fg("accent", truncateToWidth(`Mark rows (${this.#marked.size}/${this.#rows.length})`, width))), ""];
		this.#hitRows = new Map();
		const end = Math.min(this.#rows.length, this.#offset + this.viewportRows);
		for (let i = this.#offset; i < end; i++) {
			const row = this.#rows[i]!;
			const selected = i === this.#cursor;
			const mark = this.#marked.has(row.id) ? t.fg("success", "[x]") : t.fg("dim", "[ ]");
			const cursor = selected ? t.fg("accent", "> ") : "  ";
			const detail = row.detail ? `  ${t.fg("muted", row.detail)}` : "";
			let line = truncateToWidth(`${cursor}${mark} ${row.label}${detail}`, width);
			if (selected || i === this.#hover) line = t.bg("selectedBg", line + padding(width - visibleWidth(line)));
			this.#hitRows.set(lines.length, i);
			lines.push(line);
		}
		if (this.#rows.length === 0) lines.push(t.fg("muted", "  (empty)"));
		if (this.#rows.length > this.viewportRows) {
			lines.push(t.fg("dim", `  ${this.#offset + 1}-${end} of ${this.#rows.length}`));
		}
		lines.push("", truncateToWidth(this.#hints(), width));
		return lines;
	}

	#hints(): string {
		return [
			rawKeyHint(["up", "down"], "move"),
			rawKeyHint("space", "mark"),
			rawKeyHint("a", "all"),
			rawKeyHint("d", "delete"),
			keyHint("tui.select.confirm", "done"),
			keyHint("tui.select.cancel", "cancel"),
		].join("  ");
	}

	invalidate(): void {
		// Everything is derived in render(); nothing cached.
	}

	/** exposed for tests */
	get cursor(): number {
		return this.#cursor;
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("marklist-demo", {
		description: "Hand-built multi-select list demo",
		handler: async (_args, ctx) => {
			const rows: Row[] = Array.from({ length: 20 }, (_, i) => ({
				id: `row-${i + 1}`,
				label: `Item ${i + 1}`,
				detail: i % 3 === 0 ? "flagged" : undefined,
			}));
			const ids = await ctx.ui.custom<string[] | undefined>(
				(_tui, theme, _kb, done) => new MarkList(theme, rows, done),
				// Mouse reporting needs a fullscreen overlay:
				{ overlay: true, overlayOptions: { fullscreen: true, anchor: "top-left", width: "100%", maxHeight: "100%", margin: 0 } },
			);
			ctx.ui.notify(ids ? `selected ${ids.length}` : "cancelled", "info");
		},
	});
}
