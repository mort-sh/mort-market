/**
 * Settings panel on SettingsList: section headings, boolean toggle, enum cycle,
 * a SelectList submenu and a free-text (Input) submenu, "changed" markers, a
 * risk warning, and type-to-search.
 *
 *  - enter / space  cycles `values` rows or opens `submenu` rows
 *  - up/down        move; pageUp/pageDown jump sections
 *  - esc            clears the search, then closes the panel (onCancel)
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import {
	type Component,
	Input,
	SelectList,
	type SettingItem,
	SettingsList,
	type Theme,
	truncateToWidth,
} from "@oh-my-pi/pi-tui";
import { getSelectListTheme, getSettingsListTheme } from "@oh-my-pi/pi-tui/theme/tui-adapters";

export type Settings = Record<string, string>;

const DEFAULTS: Settings = {
	notifications: "on",
	verbosity: "normal",
	theme: "dark",
	nickname: "anon",
	"auto-commit": "off",
};

/** Submenu = any Component. It receives ALL input while open; call done() to close. */
class ChoiceSubmenu implements Component {
	readonly #list: SelectList;
	constructor(options: string[], current: string, done: (value?: string) => void) {
		this.#list = new SelectList(
			options.map(value => ({ value, label: value })),
			Math.min(options.length, 6),
			getSelectListTheme(),
		);
		this.#list.setSelectedValue(current);
		this.#list.onSelect = item => done(item.value); // commit -> onChange fires
		this.#list.onCancel = () => done(); // no value -> closes without change
	}
	handleInput(data: string): void {
		this.#list.handleInput(data);
	}
	render(width: number): readonly string[] {
		return this.#list.render(width);
	}
	invalidate(): void {
		this.#list.invalidate();
	}
}

/** Free-text submenu. The SettingsList is not Focusable, so focus the Input ourselves. */
class TextSubmenu implements Component {
	readonly #input = new Input();
	constructor(current: string, done: (value?: string) => void) {
		this.#input.prompt = "name> ";
		this.#input.setValue(current);
		this.#input.focused = true; // submenu exists only while it has focus
		this.#input.onSubmit = value => done(value.trim() || undefined);
		this.#input.onEscape = () => done();
	}
	handleInput(data: string): void {
		this.#input.handleInput(data);
	}
	render(width: number): readonly string[] {
		return this.#input.render(width);
	}
}

export class SettingsPanel implements Component {
	readonly list: SettingsList;
	readonly values: Settings = { ...DEFAULTS };
	readonly #items: SettingItem[];

	constructor(
		private readonly theme: Theme,
		done: (values: Settings) => void,
	) {
		const row = (item: Omit<SettingItem, "changed" | "currentValue"> & { id: string }): SettingItem => ({
			...item,
			currentValue: DEFAULTS[item.id] ?? "",
			defaultLabel: DEFAULTS[item.id],
			changed: false,
		});
		this.#items = [
			{ id: "h-general", label: "General", currentValue: "", heading: true },
			row({ id: "notifications", label: "Notifications", description: "Desktop pings", values: ["on", "off"] }),
			row({ id: "verbosity", label: "Verbosity", description: "How chatty output is", values: ["quiet", "normal", "loud"] }),
			{ id: "h-look", label: "Appearance", currentValue: "", heading: true },
			row({
				id: "theme",
				label: "Theme",
				description: "Pick from a list",
				submenu: (current, close) => new ChoiceSubmenu(["dark", "light", "solarized", "mono"], current, close),
			}),
			row({
				id: "nickname",
				label: "Nickname",
				description: "Free text",
				submenu: (current, close) => new TextSubmenu(current, close),
			}),
			{ id: "h-risk", label: "Danger zone", currentValue: "", heading: true },
			row({
				id: "auto-commit",
				label: "Auto commit",
				description: "Commit after every edit",
				warning: "Rewrites history without asking",
				values: ["off", "on"],
			}),
		];
		this.list = new SettingsList(
			this.#items,
			8,
			getSettingsListTheme(),
			(id, value) => {
				this.values[id] = value;
				const item = this.#items.find(candidate => candidate.id === id);
				if (item) item.changed = value !== DEFAULTS[id]; // mutate in place; render reads it
			},
			() => done({ ...this.values }), // esc on the top level
			{ hint: "enter/space change  pgup/pgdn sections  type to search  esc close" },
		);
	}

	handleInput(data: string): void {
		this.list.handleInput(data);
	}

	render(width: number): readonly string[] {
		return [this.theme.bold(this.theme.fg("accent", truncateToWidth("Settings", width))), "", ...this.list.render(width)];
	}

	invalidate(): void {
		this.list.invalidate();
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("settings-demo", {
		description: "Settings panel demo (SettingsList)",
		handler: async (_args, ctx) => {
			const result = await ctx.ui.custom<Settings>((_tui, theme, _kb, done) => new SettingsPanel(theme, done));
			ctx.ui.notify(JSON.stringify(result), "info");
		},
	});
}
