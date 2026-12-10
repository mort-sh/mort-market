/**
 * Custom full-featured overlay: framed + titled, scrollable list (with scrollbar) on the left,
 * detail pane on the right, hint bar footer, Enter picks, Esc closes. Falls back to a single
 * column below 70 columns. Command: /browse
 *
 *   ctx.ui.custom<Item | undefined>((tui, theme, _kb, done) => new BrowserOverlay(...), { overlay: true, ... })
 *
 * Needs ./_frame.ts.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { type Component, matchesKey, padding, truncateToWidth, type TUI, visibleWidth, wrapTextWithAnsi } from "@oh-my-pi/pi-tui";
import {
	bottomBorder,
	dividerSplit,
	row,
	splitBodyWidth,
	splitRow,
	topBorder,
	topBorderSplit,
} from "@oh-my-pi/pi-tui/chrome/overlay-box";
import { centeredWindow, renderScrollableList } from "@oh-my-pi/pi-tui/chrome/selector-helpers";
import {
	matchesSelectCancel,
	matchesSelectDown,
	matchesSelectPageDown,
	matchesSelectPageUp,
	matchesSelectUp,
} from "@oh-my-pi/pi-tui/keybinding-matchers";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { type Hint, hintBar, statusGlyph } from "./_frame";

export interface Item {
	id: string;
	label: string;
	state: "ok" | "warn" | "fail" | "idle";
	/** Right-aligned annotation in the list, e.g. a count. */
	note?: string;
	detail: string;
}

const SIDEBAR_MIN = 22;
const SIDEBAR_MAX = 38;
/** Below this overlay width the detail pane is dropped. */
const SPLIT_MIN_WIDTH = 70;
/** top border + divider + footer + bottom border */
const CHROME_ROWS = 4;

export class BrowserOverlay implements Component {
	#selected = 0;
	#rev = 0;
	#memo: { width: number; rows: number; rev: number; lines: string[] } | undefined;

	constructor(
		private readonly tui: TUI,
		private readonly theme: Theme,
		private readonly items: readonly Item[],
		private readonly title: string,
		private readonly done: (result: Item | undefined) => void,
	) {}

	// --- Component contract -------------------------------------------------------------

	invalidate(): void {
		this.#memo = undefined; // theme change / forced redraw
	}

	dispose(): void {
		// Called by the host after done(); clear timers/subscriptions here. Nothing to release.
	}

	handleInput(data: string): void {
		const last = this.items.length - 1;
		if (matchesSelectCancel(data)) return this.done(undefined); // Esc and Ctrl+C by default, remap-aware
		if (matchesKey(data, "enter")) return this.done(this.items[this.#selected]);
		if (matchesSelectUp(data)) return this.#move(this.#selected <= 0 ? last : this.#selected - 1);
		if (matchesSelectDown(data)) return this.#move(this.#selected >= last ? 0 : this.#selected + 1);
		if (matchesSelectPageUp(data)) return this.#move(Math.max(0, this.#selected - 8));
		if (matchesSelectPageDown(data)) return this.#move(Math.min(last, this.#selected + 8));
		if (matchesKey(data, "home")) return this.#move(0);
		if (matchesKey(data, "end")) return this.#move(last);
	}

	#move(index: number): void {
		if (index === this.#selected) return;
		this.#selected = index;
		this.#rev++;
		this.tui.requestRender(); // always request a render after state changes
	}

	render(width: number): readonly string[] {
		const rows = this.tui.terminal.rows;
		const memo = this.#memo;
		if (memo && memo.width === width && memo.rows === rows && memo.rev === this.#rev) return memo.lines;
		const lines = width >= SPLIT_MIN_WIDTH ? this.#renderSplit(width, rows) : this.#renderSingle(width, rows);
		this.#memo = { width, rows, rev: this.#rev, lines };
		return lines;
	}

	// --- Rendering ----------------------------------------------------------------------

	#hints(): Hint[] {
		return [
			[["up", "down"], "move"],
			["enter", "open"],
			["escape", "close"],
		];
	}

	#viewport(rows: number): number {
		return Math.max(3, Math.min(this.items.length, Math.floor(rows * 0.8) - CHROME_ROWS));
	}

	/** Windowed list rows (with scrollbar column) of exactly `visible` rows at `listWidth`. */
	#listRows(listWidth: number, visible: number): string[] {
		const { theme } = this;
		const { startIndex, endIndex } = centeredWindow(this.#selected, this.items.length, visible);
		const overflow = this.items.length > visible;
		const textWidth = Math.max(1, listWidth - (overflow ? 1 : 0));
		const out: string[] = [];
		for (let i = startIndex; i < endIndex; i++) {
			const item = this.items[i]!;
			const active = i === this.#selected;
			const cursor = active ? theme.fg("accent", theme.nav.cursor) : " ";
			const label = active ? theme.bold(theme.fg("accent", item.label)) : item.label;
			const note = item.note ? theme.fg("dim", item.note) : "";
			const left = `${cursor} ${statusGlyph(theme, item.state)} ${label}`;
			const gap = Math.max(1, textWidth - visibleWidth(left) - visibleWidth(note));
			const line = truncateToWidth(`${left}${padding(gap)}${note}`, textWidth);
			out.push(active ? theme.bg("selectedBg", line + padding(textWidth - visibleWidth(line))) : line);
		}
		while (out.length < visible) out.push("");
		return [...renderScrollableList(out, { width: listWidth, totalRows: this.items.length, scrollOffset: startIndex })];
	}

	#detailRows(width: number, visible: number): string[] {
		const item = this.items[this.#selected];
		if (!item) return [this.theme.fg("dim", "(nothing selected)")];
		const { theme } = this;
		const head = [theme.bold(item.label), theme.fg("muted", `${item.id} · ${item.state}`), ""];
		const body = wrapTextWithAnsi(item.detail, width);
		const all = [...head, ...body];
		if (all.length > visible) {
			const clipped = all.slice(0, visible);
			clipped[visible - 1] = theme.fg("dim", "…");
			return clipped;
		}
		return all;
	}

	#renderSplit(width: number, rows: number): string[] {
		const longest = Math.max(...this.items.map(i => visibleWidth(i.label) + visibleWidth(i.note ?? "") + 6));
		const sidebarW = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, longest));
		const bodyW = splitBodyWidth(width, sidebarW);
		const visible = this.#viewport(rows);
		const left = this.#listRows(sidebarW, visible);
		const right = this.#detailRows(bodyW, visible);
		const out = [topBorderSplit(width, this.title, sidebarW)];
		for (let i = 0; i < visible; i++) out.push(splitRow(left[i] ?? "", right[i] ?? "", width, sidebarW));
		out.push(dividerSplit(width, sidebarW), row(hintBar(this.#hints(), width - 4), width), bottomBorder(width));
		return out;
	}

	#renderSingle(width: number, rows: number): string[] {
		const visible = this.#viewport(rows);
		const inner = Math.max(1, width - 4);
		const out = [topBorder(width, this.title)];
		for (const line of this.#listRows(inner, visible)) out.push(row(line, width));
		out.push(row(hintBar(this.#hints(), inner), width), bottomBorder(width));
		return out;
	}
}

const DEMO: Item[] = Array.from({ length: 24 }, (_, i) => ({
	id: `job-${i + 1}`,
	label: `Build target ${i + 1}`,
	state: (["ok", "warn", "fail", "idle"] as const)[i % 4]!,
	note: i % 3 === 0 ? `${i * 7}ms` : undefined,
	detail:
		`Target ${i + 1} compiles the workspace package and runs its checks. ` +
		"Long descriptions wrap to the pane width and are clipped with an ellipsis when they exceed the viewport.",
}));

export default function (pi: ExtensionAPI) {
	pi.registerCommand("browse", {
		description: "Open the demo browser overlay",
		handler: async (_args, ctx) => {
			if (ctx.mode !== "tui") return ctx.ui.notify("/browse needs the interactive TUI", "warning");
			const picked = await ctx.ui.custom<Item | undefined>(
				(tui, theme, _keybindings, done) => new BrowserOverlay(tui, theme, DEMO, "Builds", done),
				{
					overlay: true,
					// overlayOptions REPLACES the host defaults, so always give the full set.
					overlayOptions: { anchor: "center", width: "90%", minWidth: 50, maxHeight: "85%", margin: 1 },
				},
			);
			if (picked) ctx.ui.notify(`Selected ${picked.label}`, "info");
		},
	});
}
