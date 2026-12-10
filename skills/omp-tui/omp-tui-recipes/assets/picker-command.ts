/**
 * TEMPLATE picker-command: `/pick` opens a framed, fuzzy-filterable SelectList overlay; `/pick <name>` skips the UI.
 * Pattern from: omp's own selectors (pi-tui overlays/queue-mode-selector.ts, overlays/hook-selector.ts) and
 * the official examples/extensions/tools.ts (ctx.ui.custom + done()).
 *
 * USE FOR  choosing one thing from a list that has icons, descriptions, hints, a destructive row, or more than ~7 rows.
 *          (For a plain string menu use ctx.ui.select(); for yes/no ctx.ui.confirm(); don't build what omp ships.)
 * COPY     cp picker-command.ts <project>/src/extension.ts   (try it: omp -e ./picker-command.ts, then /pick)
 * CHANGE   1) COMMAND  2) loadItems()  3) what `act()` does with the chosen value  4) FRAME title/subtitle text
 * KEEP     done(value) on every exit path (select, cancel, abort), the non-TUI fallback to ctx.ui.select, a footer hint bar built
 *          with rawKeyHint, tui.requestRender() after input, arguments that bypass the UI, and the Frame (rounded box like omp's
 *          OverlayPanel: title inset in the top border, 2-col padding, divider, hint row).
 * RULES    SelectList does navigation, wrap, type-to-filter, page keys, mouse and "press Enter twice" (`confirmation`) for you.
 *          Its theme MUST come from getSelectListTheme(); items carry `value` (stable id) + `label`; disabled rows stay visible.
 * Verified against @oh-my-pi/pi-tui 18.12.2 (SelectList onSelect/onCancel, custom(factory, { overlay, overlayOptions })).
 */
import type { ExtensionAPI, ExtensionCommandContext, Theme } from "@oh-my-pi/pi-coding-agent";
import { getSelectListTheme, rawKeyHint } from "@oh-my-pi/pi-coding-agent";
import type { AutocompleteItem, Component, SelectItem, TUI } from "@oh-my-pi/pi-tui";
import { SelectList, truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";

const COMMAND = "pick";

// ---------------------------------------------------------------------------------------------------------------
// Frame: rounded box in omp's overlay style. Children render 4 columns narrower (│ + space ... space + │).
// ---------------------------------------------------------------------------------------------------------------
export class Frame implements Component {
	constructor(
		private readonly theme: Theme,
		private readonly opts: { title: string; subtitle?: string; body: Component; footer?: () => string },
	) {}

	render(width: number): string[] {
		const t = this.theme;
		const box = t.boxRound;
		const inner = Math.max(1, width - 4);
		const edge = (s: string) => t.fg("border", s);
		const row = (content: string) =>
			`${edge(box.vertical)} ${content}${" ".repeat(Math.max(0, inner - visibleWidth(content)))} ${edge(box.vertical)}`;

		const title = truncateToWidth(` ${this.opts.title} `, Math.max(0, width - 4));
		const top =
			edge(box.topLeft + box.horizontal) +
			t.bold(t.fg("accent", title)) +
			edge(box.horizontal.repeat(Math.max(0, width - 3 - visibleWidth(title))) + box.topRight);
		const lines = [top];
		if (this.opts.subtitle) lines.push(row(truncateToWidth(t.fg("muted", this.opts.subtitle), inner)));
		if (this.opts.subtitle) lines.push(row(""));
		for (const line of this.opts.body.render(inner)) lines.push(row(truncateToWidth(line, inner)));
		if (this.opts.footer) {
			lines.push(edge(box.teeRight + box.horizontal.repeat(Math.max(0, width - 2)) + box.teeLeft));
			lines.push(row(truncateToWidth(this.opts.footer(), inner)));
		}
		lines.push(edge(box.bottomLeft + box.horizontal.repeat(Math.max(0, width - 2)) + box.bottomRight));
		return lines.map(l => truncateToWidth(l, width));
	}

	handleInput(data: string): void {
		this.opts.body.handleInput?.(data);
	}
	invalidate(): void {
		this.opts.body.invalidate?.();
	}
	dispose(): void {
		this.opts.body.dispose?.();
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Generic picker helper: resolves with the chosen item's value, or undefined on cancel.
// ---------------------------------------------------------------------------------------------------------------
export interface PickOptions {
	title: string;
	subtitle?: string;
	items: SelectItem[];
	/** Pre-select this value. */
	initial?: string;
	/** Overlay width in columns or "NN%". */
	width?: number | `${number}%`;
}

export async function pickOne(ctx: ExtensionCommandContext, opts: PickOptions): Promise<string | undefined> {
	if (!ctx.hasUI) return undefined;
	if (ctx.mode !== "tui") {
		// RPC/other hosts cannot mount custom components: degrade to the built-in selector.
		const labels = opts.items.filter(i => !i.disabled).map(i => i.label);
		const label = await ctx.ui.select(opts.title, labels);
		return opts.items.find(i => i.label === label)?.value;
	}
	return ctx.ui.custom<string | undefined>(
		(tui: TUI, theme: Theme, _keybindings, done) => {
			const list = new SelectList(opts.items, Math.min(10, Math.max(3, opts.items.length)), getSelectListTheme(), {
				search: "always", // type-to-filter even for short lists
				emptyText: "Nothing to pick",
				noMatchText: "No matches",
			});
			const initial = opts.items.findIndex(i => i.value === opts.initial);
			if (initial >= 0) list.setSelectedIndex(initial);
			list.onSelect = item => done(item.value);
			list.onCancel = () => done(undefined);
			const hints = () =>
				[
					rawKeyHint(["up", "down"], "navigate"),
					rawKeyHint("enter", "select"),
					rawKeyHint("esc", "cancel"),
					`${theme.fg("dim", "type")}${theme.fg("muted", " to filter")}`,
				].join(theme.fg("dim", "  "));
			const frame = new Frame(theme, { title: opts.title, subtitle: opts.subtitle, body: list, footer: hints });
			return {
				render: (w: number) => frame.render(w),
				invalidate: () => frame.invalidate(),
				handleInput: (data: string) => {
					frame.handleInput(data);
					tui.requestRender();
				},
				dispose: () => frame.dispose(),
			};
		},
		{
			overlay: true,
			overlayOptions: { anchor: "center", width: opts.width ?? "60%", minWidth: 44, maxHeight: "80%", margin: 1 },
		},
	);
}

// ---------------------------------------------------------------------------------------------------------------
// Demo data and action: replace both.
// ---------------------------------------------------------------------------------------------------------------
interface Entry {
	id: string;
	label: string;
	detail: string;
	state: "ready" | "busy" | "off";
	danger?: boolean;
}

function loadEntries(): Entry[] {
	return [
		{ id: "review", label: "Review working tree", detail: "Read-only review of uncommitted changes", state: "ready" },
		{ id: "tests", label: "Run test suite", detail: "bun test, stops at first failure", state: "busy" },
		{ id: "docs", label: "Update docs", detail: "Regenerate README tables", state: "ready" },
		{ id: "release", label: "Cut release", detail: "Not available on a dirty tree", state: "off" },
		{ id: "reset", label: "Reset everything", detail: "Discards local state", state: "ready", danger: true },
	];
}

function toItems(entries: Entry[], theme: Theme): SelectItem[] {
	const glyph = {
		ready: theme.fg("success", theme.status.enabled),
		busy: theme.fg("warning", theme.status.running),
		off: theme.fg("dim", theme.status.disabled),
	};
	return entries.map(e => ({
		value: e.id,
		label: e.label,
		description: e.detail,
		icon: glyph[e.state], // aligned type/state column before the label
		disabled: e.state === "off", // visible, skipped by navigation, cannot activate
		hint: e.danger ? "destructive" : undefined, // dim text shown after the cursor while selected
		confirmation: e.danger ? "Press Enter again to confirm" : undefined, // second Enter/click required
		searchText: `${e.id} ${e.state}`, // extra fuzzy-match text, not rendered
	}));
}

async function act(ctx: ExtensionCommandContext, id: string): Promise<void> {
	ctx.ui.notify(`Picked: ${id}`, "info"); // e.g. pi.sendUserMessage(...), ctx.ui.setEditorText(...), start a job
}

// ---------------------------------------------------------------------------------------------------------------
// Extension entry
// ---------------------------------------------------------------------------------------------------------------
export default function pickerCommand(pi: ExtensionAPI): void {
	pi.setLabel("Picker");

	pi.registerCommand(COMMAND, {
		description: "Pick an action (fuzzy filter; /pick <id> skips the picker)",
		getArgumentCompletions: (prefix): AutocompleteItem[] | null => {
			const hits = loadEntries().filter(
				e => !prefix.includes(" ") && e.id.startsWith(prefix.toLowerCase()) && e.state !== "off",
			);
			return hits.length ? hits.map(e => ({ value: `${e.id} `, label: e.id, description: e.detail })) : null;
		},
		handler: async (args, ctx) => {
			const entries = loadEntries();
			const direct = args.trim().toLowerCase();
			if (direct) {
				const hit = entries.find(e => e.id === direct && e.state !== "off");
				if (!hit)
					return ctx.ui.notify(`Unknown or unavailable: ${direct}. Try /${COMMAND} with no argument.`, "error");
				return act(ctx, hit.id);
			}
			const picked = await pickOne(ctx, {
				title: "Pick an action",
				subtitle: "What should happen next?",
				items: toItems(entries, ctx.ui.theme),
			});
			if (picked) await act(ctx, picked);
		},
	});
}
