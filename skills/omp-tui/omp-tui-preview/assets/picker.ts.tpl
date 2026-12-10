/**
 * {{Name}} picker: a filterable list in a bordered overlay (ctx.ui.custom, overlay: true),
 * built on pi-tui's SelectList (arrows/pgup/pgdn/home/end, type-to-filter once the list is longer
 * than `maxVisible`, mouse hover, disabled rows, double-enter `confirmation`).
 * Resolves with the picked `value`, or `undefined` on Esc.
 *
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --widths 70,36 --keys "down,down,enter"
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --keys "text:rem,down"          # type-to-filter (only with > 8 items)
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --export previewEmpty
 *
 * Install: import register{{Name}} from "./{{kebab}}";  export default (pi: ExtensionAPI) => register{{Name}}(pi);
 */
import type { ExtensionAPI, ExtensionCommandContext, Theme, ThemeColor } from "@oh-my-pi/pi-coding-agent";
import type { Component, SelectItem } from "@oh-my-pi/pi-tui";
import { getSelectListTheme, SelectList, truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";

{{PAINT}}

// ─── Component ──────────────────────────────────────────────────────────────────────────────────

export type {{Name}}Item = SelectItem;

const MAX_VISIBLE = 8;

/** Frame + SelectList. The list owns selection/filter state; this class only adds chrome. */
export class {{Name}}Picker implements Component {
	readonly #list: SelectList;
	readonly #items: readonly {{Name}}Item[];

	constructor(
		private readonly title: string,
		items: readonly {{Name}}Item[],
		done: (value: string | undefined) => void,
		private readonly theme?: Theme,
		private readonly requestRender: () => void = () => undefined,
	) {
		this.#list = new SelectList(items, MAX_VISIBLE, getSelectListTheme(), { emptyText: "(nothing to pick)", noMatchText: "(no matches)" });
		this.#list.onSelect = item => done(item.value);
		this.#list.onCancel = () => done(undefined);
		this.#items = items;
	}

	render(width: number): readonly string[] {
		const paint = paintWith(this.theme);
		const inner = Math.max(1, width - 2);
		const hint = paint.fg("dim", `enter pick${paint.dot}esc cancel${this.#items.length > MAX_VISIBLE ? `${paint.dot}type to filter` : ""}`);
		const body = [...this.#list.render(inner).map(r => truncateToWidth(r, inner)), "", ` ${hint}`];
		const color: ThemeColor = "borderAccent";
		return frame(paint, `${this.title} ${paint.fg("muted", `(${this.#items.length})`)}`, body, width, color);
	}

	handleInput(data: string): void {
		this.#list.handleInput(data);
		this.requestRender();
	}

	invalidate(): void {
		this.#list.invalidate?.();
	}
}

// ─── Extension wiring ───────────────────────────────────────────────────────────────────────────

export function pick{{Name}}(ctx: ExtensionCommandContext, title: string, items: readonly {{Name}}Item[]): Promise<string | undefined> {
	return ctx.ui.custom<string | undefined>(
		(tui, theme, _keybindings, done) => new {{Name}}Picker(title, items, done, theme, () => tui.requestRender()),
		{ overlay: true, overlayOptions: { width: "60%", minWidth: 40, maxHeight: "70%", anchor: "center" } },
	);
}

export default function register{{Name}}(pi: ExtensionAPI): void {
	pi.registerCommand("{{kebab}}", {
		description: "Pick an item",
		handler: async (_args, ctx) => {
			const value = await pick{{Name}}(ctx, "{{Name}}", SAMPLE);
			if (value) ctx.ui.notify(`{{kebab}}: picked ${value}`, "info");
		},
	});
}

// ─── Preview fixtures ───────────────────────────────────────────────────────────────────────────

const SAMPLE: {{Name}}Item[] = [
	{ value: "list", label: "List items", description: "show everything" },
	{ value: "switch", label: "Switch to item", description: "make it current" },
	{ value: "remove", label: "Remove item", description: "irreversible", confirmation: "Press enter again to remove" },
	{ value: "locked", label: "Locked (disabled)", disabled: true },
];

export const preview = (_tui: unknown, theme: Theme, _kb: unknown, done: (v: string | undefined) => void): Component =>
	new {{Name}}Picker("{{Name}}", SAMPLE, done, theme);
export const previewEmpty = (_tui: unknown, theme: Theme, _kb: unknown, done: (v: string | undefined) => void): Component =>
	new {{Name}}Picker("{{Name}}", [], done, theme);
