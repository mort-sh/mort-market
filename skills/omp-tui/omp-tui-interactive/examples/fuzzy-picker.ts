/**
 * Fuzzy filterable picker built on SelectList, shown with ctx.ui.custom().
 *
 *  - type to filter (SelectList owns the query; `search: "always"` because the
 *    default policy only enables typing when items.length > maxVisible)
 *  - up/down/pageUp/pageDown/home/end move, enter picks, esc/ctrl+c cancels
 *  - mouse wheel, hover and click work when the host reports SGR mouse events
 *    (only inside a `fullscreen: true` overlay, see references/keys-and-mouse.md)
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import {
	type Component,
	routeSelectListMouse,
	routeSgrMouseInput,
	type SelectItem,
	SelectList,
	truncateToWidth,
	type Theme,
} from "@oh-my-pi/pi-tui";
import { keyHint, rawKeyHint } from "@oh-my-pi/pi-tui/chrome";
import { getSelectListTheme } from "@oh-my-pi/pi-tui/theme/tui-adapters";

export interface PickerEntry {
	id: string;
	title: string;
	detail?: string;
	/** Extra words the fuzzy filter should match but the row does not show. */
	tags?: string[];
}

export class FuzzyPicker implements Component {
	readonly list: SelectList;
	/** Rows rendered above the list; mouse rows are offset by this much. */
	#listTop = 0;

	constructor(
		private readonly theme: Theme,
		private readonly title: string,
		entries: readonly PickerEntry[],
		done: (id: string | undefined) => void,
		maxVisible = 8,
	) {
		const items: SelectItem[] = entries.map(entry => ({
			value: entry.id,
			label: entry.title,
			description: entry.detail,
			searchText: entry.tags?.join(" "),
		}));
		this.list = new SelectList(items, maxVisible, getSelectListTheme(), {
			search: "always",
			emptyText: "Nothing to pick",
			noMatchText: "No matches - backspace or esc",
			minPrimaryColumnWidth: 14,
			maxPrimaryColumnWidth: 28,
		});
		this.list.onSelect = item => done(item.value);
		this.list.onCancel = () => done(undefined);
	}

	handleInput(data: string): void {
		// Mouse reports arrive as ordinary input strings; check the prefix first.
		if (data.startsWith("\x1b[<")) {
			routeSgrMouseInput(data, event => routeSelectListMouse(this.list, event, event.row - this.#listTop));
			return;
		}
		this.list.handleInput(data);
	}

	render(width: number): readonly string[] {
		const head = [
			this.theme.bold(this.theme.fg("accent", truncateToWidth(this.title, width))),
			"",
		];
		this.#listTop = head.length;
		const hint = [
			rawKeyHint(["up", "down"], "navigate"),
			keyHint("tui.select.confirm", "pick"),
			keyHint("tui.select.cancel", "cancel"),
		].join("  ");
		const foot = ["", truncateToWidth(hint, width)];
		return [...head, ...this.list.render(width), ...foot];
	}

	invalidate(): void {
		this.list.invalidate();
	}
}

const SAMPLE: PickerEntry[] = [
	"alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet", "kilo", "lima",
].map((name, i) => ({ id: name, title: name, detail: `entry #${i + 1}`, tags: [name.toUpperCase()] }));

export default function (pi: ExtensionAPI) {
	pi.registerCommand("pick-demo", {
		description: "Fuzzy picker demo (SelectList)",
		handler: async (_args, ctx) => {
			const picked = await ctx.ui.custom<string | undefined>(
				(_tui, theme, _kb, done) => new FuzzyPicker(theme, "Pick a codename", SAMPLE, done),
			);
			ctx.ui.notify(picked ? `picked ${picked}` : "cancelled", "info");
		},
	});
}

