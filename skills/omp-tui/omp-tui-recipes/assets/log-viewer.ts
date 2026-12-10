/**
 * TEMPLATE log-viewer: `/log` opens a scrollable, filterable event-log overlay (level toggles, text filter, follow-tail,
 * detail pane, hint bar) fed by a ring buffer that listens to omp events.
 * Pattern from: omp's own list overlays (pi-tui overlays/*, scroll-viewport helpers) and the official tools.ts custom() example.
 *
 * USE FOR  "show me what happened": audit trails, hook decisions, tool timeline, network/job events, anything append-only.
 * COPY     cp log-viewer.ts <project>/src/extension.ts   (try it: omp -e ./log-viewer.ts, then /log demo, /log)
 * CHANGE   1) LOG_CAP  2) the `pi.on(...)` feeders at the bottom  3) LEVELS/columns in rowLine()  4) overlay size in openViewer()
 * KEEP     a bounded ring buffer (never unbounded), subscribe in the constructor + unsubscribe in dispose(), follow-tail that
 *          switches off when the user scrolls up, keys via matchesKey (not raw escape strings), a hint bar that changes with the
 *          mode, a position readout ("34-52 of 340"), and viewport math from pi-tui (viewportRange / scrollOffsetForRow).
 * RULES    the overlay component decides its own height from tui.terminal.rows (overlay maxHeight only clips);
 *          every row is truncated, the selected row gets a bgFill band; typing mode swallows all keys except Enter/Esc/Backspace.
 * Verified against @oh-my-pi/pi-tui 18.12.2 (custom(factory, { overlay: true, overlayOptions }); scroll-viewport exports).
 */
import type { ExtensionAPI, ExtensionCommandContext, Theme, ThemeColor } from "@oh-my-pi/pi-coding-agent";
import { rawKeyHint } from "@oh-my-pi/pi-coding-agent";
import type { Component, TUI } from "@oh-my-pi/pi-tui";
import {
	extractPrintableText,
	matchesKey,
	scrollOffsetForRow,
	truncateToWidth,
	viewportRange,
	visibleWidth,
	wrapTextWithAnsi,
} from "@oh-my-pi/pi-tui";

const LOG_CAP = 500;

// ---------------------------------------------------------------------------------------------------------------
// Data: bounded ring buffer with subscribers
// ---------------------------------------------------------------------------------------------------------------
export const LEVELS = ["info", "warn", "error", "debug"] as const;
export type Level = (typeof LEVELS)[number];
export interface LogEntry {
	id: number;
	ts: number;
	level: Level;
	source: string;
	text: string;
}

export class LogBuffer {
	readonly entries: LogEntry[] = [];
	#id = 0;
	#subs = new Set<() => void>();

	add(level: Level, source: string, text: string): void {
		this.entries.push({ id: ++this.#id, ts: Date.now(), level, source, text });
		if (this.entries.length > LOG_CAP) this.entries.splice(0, this.entries.length - LOG_CAP);
		for (const fn of this.#subs) fn();
	}
	subscribe(fn: () => void): () => void {
		this.#subs.add(fn);
		return () => this.#subs.delete(fn);
	}
	clear(): void {
		this.entries.length = 0;
		for (const fn of this.#subs) fn();
	}
}

const LEVEL_COLOR: Record<Level, ThemeColor> = { info: "text", warn: "warning", error: "error", debug: "dim" };
const levelGlyph = (theme: Theme, level: Level) =>
	theme.fg(
		LEVEL_COLOR[level],
		level === "error"
			? theme.status.error
			: level === "warn"
				? theme.status.warning
				: level === "info"
					? theme.status.info
					: theme.status.shadowed,
	);
const clock = (ts: number) => new Date(ts).toTimeString().slice(0, 8);

// ---------------------------------------------------------------------------------------------------------------
// Viewer component
// ---------------------------------------------------------------------------------------------------------------
export class LogViewer implements Component {
	#cursor = 0; // index into visible()
	#offset = 0;
	#follow = true;
	#levels = new Set<Level>(["info", "warn", "error", "debug"]);
	#query = "";
	#typing = false;
	#detail = false;
	#unsub: () => void;

	constructor(
		private readonly tui: TUI,
		private readonly theme: Theme,
		private readonly buffer: LogBuffer,
		private readonly close: () => void,
	) {
		this.#unsub = buffer.subscribe(() => {
			if (this.#follow) this.#cursor = Math.max(0, this.visible().length - 1);
			this.tui.requestRender();
		});
		this.#cursor = Math.max(0, this.visible().length - 1);
	}

	visible(): LogEntry[] {
		const q = this.#query.toLowerCase();
		return this.buffer.entries.filter(
			e => this.#levels.has(e.level) && (!q || `${e.source} ${e.text}`.toLowerCase().includes(q)),
		);
	}

	/** Body rows that fit: ~85% of the terminal minus frame chrome and the optional detail pane. */
	#bodyRows(): number {
		const rows = this.tui.terminal.rows || 30;
		return Math.max(5, Math.min(40, Math.floor(rows * 0.85) - 7 - (this.#detail ? 5 : 0)));
	}

	handleInput(data: string): void {
		const list = this.visible();
		const page = this.#bodyRows() - 1;
		const move = (to: number) => {
			this.#cursor = Math.max(0, Math.min(list.length - 1, to));
			this.#follow = this.#cursor >= list.length - 1; // scrolling up leaves follow mode, reaching the end re-enters it
		};

		if (this.#typing) {
			if (matchesKey(data, "enter")) this.#typing = false;
			else if (matchesKey(data, "escape")) {
				this.#typing = false;
				this.#query = "";
			} else if (matchesKey(data, "backspace")) this.#query = this.#query.slice(0, -1);
			else this.#query += extractPrintableText(data) ?? "";
			this.#cursor = Math.max(0, this.visible().length - 1);
			return;
		}
		if (matchesKey(data, "escape") || matchesKey(data, "q")) return this.close();
		if (matchesKey(data, "up")) return move(this.#cursor - 1);
		if (matchesKey(data, "down")) return move(this.#cursor + 1);
		if (matchesKey(data, "pageUp")) return move(this.#cursor - page);
		if (matchesKey(data, "pageDown")) return move(this.#cursor + page);
		if (matchesKey(data, "home")) return move(0);
		if (matchesKey(data, "end")) return move(list.length - 1);
		if (matchesKey(data, "enter")) this.#detail = !this.#detail;
		else if (matchesKey(data, "f")) {
			this.#follow = !this.#follow;
			if (this.#follow) move(list.length - 1);
		} else if (matchesKey(data, "/")) this.#typing = true;
		else if (matchesKey(data, "c")) this.buffer.clear();
		else {
			const n = Number(data);
			if (n >= 1 && n <= LEVELS.length) {
				const level = LEVELS[n - 1];
				if (this.#levels.has(level)) this.#levels.delete(level);
				else this.#levels.add(level);
				this.#cursor = Math.max(0, this.visible().length - 1);
			}
		}
	}

	invalidate(): void {}
	dispose(): void {
		this.#unsub();
	}

	render(width: number): string[] {
		const t = this.theme;
		const box = t.boxRound;
		const inner = Math.max(1, width - 4);
		const edge = (s: string) => t.fg("border", s);
		const row = (c: string) =>
			`${edge(box.vertical)} ${c}${" ".repeat(Math.max(0, inner - visibleWidth(c)))} ${edge(box.vertical)}`;
		const list = this.visible();
		const rows = this.#bodyRows();
		this.#cursor = Math.min(this.#cursor, Math.max(0, list.length - 1));
		this.#offset = scrollOffsetForRow(this.#offset, this.#cursor, list.length, rows, "nearest");
		const range = viewportRange(list.length, rows, this.#offset);

		// Title row inset in the top border, with the follow state as a chip.
		const title = ` Event log ${this.#follow ? t.fg("success", `${t.status.running} live`) : t.fg("muted", `${t.status.aborted} paused`)} `;
		const fill = Math.max(0, width - 3 - visibleWidth(title));
		const lines = [
			edge(box.topLeft + box.horizontal) +
				t.bold(t.fg("accent", title)) +
				edge(box.horizontal.repeat(fill) + box.topRight),
		];

		// Filter row: level toggles with counts + the text filter.
		const counts = new Map<Level, number>();
		for (const e of this.buffer.entries) counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
		const chips = LEVELS.map((lv, i) => {
			const on = this.#levels.has(lv);
			const box2 = on ? t.checkbox.checked : t.checkbox.unchecked;
			return t.fg(on ? LEVEL_COLOR[lv] : "dim", `${box2} ${i + 1} ${lv} ${counts.get(lv) ?? 0}`);
		}).join("  ");
		const query = this.#typing
			? t.fg("accent", `/${this.#query}_`)
			: this.#query
				? t.fg("accent", `/${this.#query}`)
				: t.fg("dim", "/ to filter");
		lines.push(row(truncateToWidth(`${chips}   ${query}`, inner)));
		lines.push(row(""));

		if (list.length === 0) {
			lines.push(row(t.fg("dim", this.buffer.entries.length ? "(nothing matches the filters)" : "(no events yet)")));
			for (let i = 1; i < Math.min(rows, 3); i++) lines.push(row(""));
		}
		for (let i = range.start; i < range.end; i++) {
			const e = list[i];
			const selected = i === this.#cursor;
			const text = `${t.fg("dim", clock(e.ts))} ${levelGlyph(t, e.level)} ${t.fg("muted", e.source.padEnd(8).slice(0, 8))} ${t.fg(LEVEL_COLOR[e.level], e.text.replace(/\s+/g, " "))}`;
			const cell = truncateToWidth(`${selected ? t.fg("accent", t.nav.cursor) : " "} ${text}`, inner);
			lines.push(
				row(selected ? t.bgFill("selectedBg", cell + " ".repeat(Math.max(0, inner - visibleWidth(cell)))) : cell),
			);
		}

		if (this.#detail && list[this.#cursor]) {
			lines.push(edge(box.teeRight + box.horizontal.repeat(Math.max(0, width - 2)) + box.teeLeft));
			for (const l of wrapTextWithAnsi(list[this.#cursor].text, inner).slice(0, 4)) lines.push(row(t.fg("text", l)));
		}

		// Footer: hints on the left, position readout on the right.
		lines.push(edge(box.teeRight + box.horizontal.repeat(Math.max(0, width - 2)) + box.teeLeft));
		const hints = this.#typing
			? [rawKeyHint("enter", "apply"), rawKeyHint("esc", "clear")]
			: [
					rawKeyHint(["up", "down"], "scroll"),
					rawKeyHint("pageUp", "page"),
					`${t.fg("dim", "1-4")}${t.fg("muted", " levels")}`,
					`${t.fg("dim", "/")}${t.fg("muted", " filter")}`,
					`${t.fg("dim", "f")}${t.fg("muted", " follow")}`,
					rawKeyHint("enter", "detail"),
					rawKeyHint("esc", "close"),
				];
		const pos = list.length ? t.fg("dim", `${range.start + 1}-${range.end} of ${list.length}`) : "";
		const left = hints.join(t.fg("dim", "  "));
		const gap = Math.max(1, inner - visibleWidth(left) - visibleWidth(pos));
		lines.push(row(truncateToWidth(left + " ".repeat(gap) + pos, inner)));
		lines.push(edge(box.bottomLeft + box.horizontal.repeat(Math.max(0, width - 2)) + box.bottomRight));
		return lines.map(l => truncateToWidth(l, width));
	}
}

async function openViewer(ctx: ExtensionCommandContext, buffer: LogBuffer): Promise<void> {
	await ctx.ui.custom<void>(
		(tui, theme, _kb, done) => {
			const viewer = new LogViewer(tui, theme, buffer, () => done(undefined));
			return {
				render: (w: number) => viewer.render(w),
				invalidate: () => viewer.invalidate(),
				handleInput: (data: string) => {
					viewer.handleInput(data);
					tui.requestRender();
				},
				dispose: () => viewer.dispose(),
			};
		},
		{ overlay: true, overlayOptions: { anchor: "center", width: "90%", minWidth: 60, maxHeight: "90%", margin: 1 } },
	);
}

// ---------------------------------------------------------------------------------------------------------------
// Extension entry: feed the buffer from omp events, open the viewer on /log
// ---------------------------------------------------------------------------------------------------------------
export default function logViewer(pi: ExtensionAPI): void {
	pi.setLabel("Event Log");
	const buffer = new LogBuffer();

	pi.on("session_start", () => buffer.add("info", "session", "session started"));
	pi.on("agent_start", () => buffer.add("info", "agent", "agent started"));
	pi.on("agent_end", () => buffer.add("info", "agent", "agent finished"));
	pi.on("turn_end", event => buffer.add("debug", "turn", `turn ${event.turnIndex} ended`));
	pi.on("tool_execution_start", event => buffer.add("debug", "tool", `${event.toolName} started`));
	pi.on("tool_execution_end", event =>
		event.isError
			? buffer.add("error", "tool", `${event.toolName} failed`)
			: buffer.add("info", "tool", `${event.toolName} ok`),
	);

	pi.registerCommand("log", {
		description: "Open the event log (/log demo adds sample entries, /log clear empties it)",
		getArgumentCompletions: prefix => {
			const hits = ["demo", "clear"].filter(s => s.startsWith(prefix.toLowerCase()));
			return hits.length ? hits.map(s => ({ value: s, label: s })) : null;
		},
		handler: async (args, ctx) => {
			const sub = args.trim();
			if (sub === "clear") return buffer.clear();
			if (sub === "demo") {
				const sources = ["bash", "read", "edit", "hook", "net", "lsp"];
				for (let i = 0; i < 120; i++) {
					const level: Level = i % 17 === 0 ? "error" : i % 7 === 0 ? "warn" : i % 3 === 0 ? "debug" : "info";
					buffer.add(
						level,
						sources[i % sources.length],
						`${level} event ${i}: ${"lorem ipsum dolor sit amet ".repeat(1 + (i % 4))}`.trim(),
					);
				}
			}
			if (!ctx.hasUI || ctx.mode !== "tui") {
				return ctx.ui.notify(
					buffer.entries
						.slice(-20)
						.map(e => `${clock(e.ts)} ${e.level} ${e.source} ${e.text}`)
						.join("\n") || "(no events)",
					"info",
				);
			}
			await openViewer(ctx, buffer);
		},
	});
}
