/**
 * Fullscreen sidebar + body "hub" built on the host's own HubFrame (the frame used by Model Hub,
 * Agent Hub, Settings): titled top border with a `┬` over the column divider, scrolling sidebar,
 * body pane, footer hint row. Command: /hub
 *
 * Fullscreen overlays borrow the alternate screen (transcript untouched, mouse reporting on) and
 * must paint the WHOLE terminal: render exactly `tui.terminal.rows` rows.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { type Component, matchesKey, type TUI, truncateToWidth, wrapTextWithAnsi } from "@oh-my-pi/pi-tui";
import { HubFrame, type SidebarEntry } from "@oh-my-pi/pi-tui/overlays/hub-frame";
import { matchesSelectCancel, matchesSelectDown, matchesSelectUp } from "@oh-my-pi/pi-tui/keybinding-matchers";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { type Hint, hintBar } from "./_frame";

type Entry = SidebarEntry<"page" | "separator"> & { body: string };

const ENTRIES: Entry[] = [
	{ id: "general", kind: "page", label: "General", annotation: "3", body: "General options. Wrap-aware body text is clipped to the pane." },
	{ id: "appearance", kind: "page", label: "Appearance", body: "Theme, symbols and density." },
	{ id: "sep", kind: "separator", label: "", body: "" },
	{ id: "advanced", kind: "page", label: "Advanced", annotation: "!", body: "Dangerous things live here. Handle with care." },
];

export class HubOverlay implements Component {
	#selected = 0;
	readonly #frame: HubFrame;

	constructor(
		private readonly tui: TUI,
		private readonly theme: Theme,
		private readonly done: () => void,
	) {
		this.#frame = new HubFrame(
			"Demo hub",
			{ min: 18, max: 30 }, // sidebar width bounds; actual width fits the longest label
			(width, rows) =>
				this.#frame.renderSidebar(
					ENTRIES,
					width,
					rows,
					{ id: ENTRIES[this.#selected]!.id, focused: true, follow: true, clamp: true },
					entry => ({ icon: entry.kind === "page" ? "•" : "", annotation: entry.annotation ?? "" }),
				),
			(width, height) => this.#body(width, height ?? 10),
			{ bodyMinWidth: 24, preserveSidebar: true },
		);
	}

	#body(width: number, height: number): string[] {
		const entry = ENTRIES[this.#selected]!;
		const lines = [this.theme.bold(this.theme.fg("accent", entry.label)), "", ...wrapTextWithAnsi(entry.body, width)];
		return lines.slice(0, height).map(l => truncateToWidth(l, width));
	}

	#move(delta: 1 | -1): void {
		let next = this.#selected;
		do next = (next + delta + ENTRIES.length) % ENTRIES.length;
		while (ENTRIES[next]!.kind === "separator");
		this.#selected = next;
		this.#frame.invalidate();
		this.tui.requestRender();
	}

	invalidate(): void {
		this.#frame.invalidate();
	}

	dispose(): void {}

	handleInput(data: string): void {
		if (matchesSelectCancel(data)) return this.done();
		if (matchesSelectUp(data)) return this.#move(-1);
		if (matchesSelectDown(data) || matchesKey(data, "tab")) return this.#move(1);
	}

	render(width: number): readonly string[] {
		const hints: Hint[] = [[["up", "down"], "move"], ["escape", "close"]];
		// HubFrame.render(width, height, entries, footer): footer is a pre-styled string drawn inside `│ … │`.
		return this.#frame.render(width, this.tui.terminal.rows, ENTRIES, hintBar(hints, width - 4));
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("hub", {
		description: "Demo fullscreen hub overlay",
		handler: async (_args, ctx) => {
			if (ctx.mode !== "tui") return ctx.ui.notify("/hub needs the interactive TUI", "warning");
			await ctx.ui.custom<void>((tui, theme, _kb, done) => new HubOverlay(tui, theme, () => done()), {
				overlay: true,
				// The exact option set the host uses for Settings / Model Hub / Agent Hub.
				overlayOptions: { anchor: "bottom-center", width: "100%", maxHeight: "100%", margin: 0, fullscreen: true },
			});
		},
	});
}
