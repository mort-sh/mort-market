/**
 * TEMPLATE settings-panel: `/acme-settings` opens an interactive SettingsList (cycle values, submenu, warning row,
 * "changed" dots, live apply + persistence) in an omp-style framed overlay.
 * Pattern from: examples/extensions/tools.ts (SettingsList in ctx.ui.custom) and omp's /settings (pi-tui overlays/settings-selector.ts).
 *
 * USE FOR  an extension with 3+ options. Keep the typed `/name-ui detail high` subcommands too (see status-widget.ts):
 *          the panel is the discoverable path, subcommands are the scriptable one.
 * COPY     cp settings-panel.ts <project>/src/extension.ts   (try it: omp -e ./settings-panel.ts, then /acme-settings)
 * CHANGE   1) FILE/COMMAND  2) `Settings` + DEFAULTS + sanitize()  3) buildItems()  4) apply() (what a change does right now)
 * KEEP     persist-on-every-change (no Save button), per-field fallback on load, Esc = close (changes already saved),
 *          `changed: value !== default` so users see what they touched, `description` text for the selected row,
 *          getSettingsListTheme() for styling, tui.requestRender() after input, a hint footer, ctx.ui.notify fallback outside the TUI.
 * RULES    SettingItem.currentValue is always a STRING; map to/from typed settings in one place (toValue/fromValue).
 *          `values` => Enter/Space cycles; `submenu` => Enter opens a child component that calls done(newValue | undefined).
 *          `heading: true` rows make sections (sidebar layout on wide terminals). Rows with `warning` get a risk glyph.
 * Verified against @oh-my-pi/pi-tui 18.12.2 (SettingsList constructor: items, maxVisible, theme, onChange, onCancel, options).
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionCommandContext, Theme } from "@oh-my-pi/pi-coding-agent";
import { getAgentDir, getSelectListTheme, getSettingsListTheme, rawKeyHint } from "@oh-my-pi/pi-coding-agent";
import type { Component, SettingItem, TUI } from "@oh-my-pi/pi-tui";
import { SelectList, SettingsList, truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";

const COMMAND = "acme-settings";
const FILE = "acme-settings.json";

// ---------------------------------------------------------------------------------------------------------------
// Typed settings + persistence (one place that knows the on-disk shape)
// ---------------------------------------------------------------------------------------------------------------
export const DETAILS = ["off", "minimal", "compact", "full"] as const;
export const REFRESH = ["1s", "5s", "30s", "manual"] as const;
export interface Settings {
	enabled: boolean;
	detail: (typeof DETAILS)[number];
	refresh: (typeof REFRESH)[number];
	timestamps: boolean;
	autoApprove: boolean;
}
export const DEFAULTS: Settings = {
	enabled: true,
	detail: "compact",
	refresh: "5s",
	timestamps: false,
	autoApprove: false,
};

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
	list.includes(v as T) ? (v as T) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

/** Field-by-field validation: a garbled file never loses the good fields. */
export function sanitize(raw: unknown): Settings {
	const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	return {
		enabled: bool(d.enabled, DEFAULTS.enabled),
		detail: oneOf(DETAILS, d.detail, DEFAULTS.detail),
		refresh: oneOf(REFRESH, d.refresh, DEFAULTS.refresh),
		timestamps: bool(d.timestamps, DEFAULTS.timestamps),
		autoApprove: bool(d.autoApprove, DEFAULTS.autoApprove),
	};
}
const filePath = () => path.join(getAgentDir(), FILE);
export async function loadSettings(file = filePath()): Promise<Settings> {
	try {
		return sanitize(JSON.parse(await fs.readFile(file, "utf8")));
	} catch {
		return { ...DEFAULTS };
	}
}
export async function saveSettings(s: Settings, file = filePath()): Promise<void> {
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, `${JSON.stringify(s, null, "\t")}\n`, "utf8");
}

// ---------------------------------------------------------------------------------------------------------------
// Settings <-> SettingItem[] (currentValue is a string; booleans use "on"/"off")
// ---------------------------------------------------------------------------------------------------------------
const onOff = (b: boolean) => (b ? "on" : "off");

/** Submenu: a SelectList of the allowed values; done(value) commits, done() cancels. */
function choiceSubmenu(values: readonly string[], title: string) {
	return (current: string, done: (value?: string) => void): Component => {
		const list = new SelectList(
			values.map(v => ({ value: v, label: v, description: v === current ? "current" : undefined })),
			values.length,
			getSelectListTheme(),
		);
		list.setSelectedIndex(Math.max(0, values.indexOf(current)));
		list.onSelect = item => done(item.value);
		list.onCancel = () => done();
		return {
			render: (w: number) => [title, "", ...list.render(w)],
			invalidate: () => list.invalidate(),
			handleInput: (data: string) => list.handleInput?.(data),
		};
	};
}

export function buildItems(s: Settings): SettingItem[] {
	return [
		{ id: "h-view", label: "View", currentValue: "", heading: true },
		{
			id: "enabled",
			label: "Enabled",
			description: "Show the extension's UI at all",
			currentValue: onOff(s.enabled),
			values: ["on", "off"],
			changed: s.enabled !== DEFAULTS.enabled,
		},
		{
			id: "detail",
			label: "Detail",
			description: "How much the widget shows",
			currentValue: s.detail,
			values: [...DETAILS],
			changed: s.detail !== DEFAULTS.detail,
		},
		{
			id: "timestamps",
			label: "Timestamps",
			currentValue: onOff(s.timestamps),
			values: ["on", "off"],
			changed: s.timestamps !== DEFAULTS.timestamps,
		},
		{ id: "h-behaviour", label: "Behaviour", currentValue: "", heading: true },
		{
			id: "refresh",
			label: "Refresh",
			description: "Enter opens a list",
			currentValue: s.refresh,
			submenu: choiceSubmenu(REFRESH, "Refresh interval"),
			changed: s.refresh !== DEFAULTS.refresh,
		},
		{
			id: "autoApprove",
			label: "Auto-approve",
			description: "Skip confirmation prompts",
			warning: "Actions run without asking. Only enable in disposable checkouts.",
			currentValue: onOff(s.autoApprove),
			values: ["on", "off"],
			changed: s.autoApprove !== DEFAULTS.autoApprove,
		},
	];
}

/** Apply one changed row to the typed settings. Unknown ids are ignored. */
export function applyChange(s: Settings, id: string, value: string): Settings {
	switch (id) {
		case "enabled":
			return { ...s, enabled: value === "on" };
		case "detail":
			return { ...s, detail: oneOf(DETAILS, value, s.detail) };
		case "timestamps":
			return { ...s, timestamps: value === "on" };
		case "refresh":
			return { ...s, refresh: oneOf(REFRESH, value, s.refresh) };
		case "autoApprove":
			return { ...s, autoApprove: value === "on" };
		default:
			return s;
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Frame (same rounded overlay chrome as picker-command.ts; copy both together or move to src/ui.ts)
// ---------------------------------------------------------------------------------------------------------------
class Frame implements Component {
	constructor(
		private readonly theme: Theme,
		private readonly opts: { title: string; body: Component; footer: () => string },
	) {}
	render(width: number): string[] {
		const t = this.theme;
		const box = t.boxRound;
		const inner = Math.max(1, width - 4);
		const edge = (s: string) => t.fg("border", s);
		const row = (c: string) =>
			`${edge(box.vertical)} ${c}${" ".repeat(Math.max(0, inner - visibleWidth(c)))} ${edge(box.vertical)}`;
		const title = truncateToWidth(` ${this.opts.title} `, Math.max(0, width - 4));
		const lines = [
			edge(box.topLeft + box.horizontal) +
				t.bold(t.fg("accent", title)) +
				edge(box.horizontal.repeat(Math.max(0, width - 3 - visibleWidth(title))) + box.topRight),
		];
		for (const line of this.opts.body.render(inner)) lines.push(row(truncateToWidth(line, inner)));
		lines.push(edge(box.teeRight + box.horizontal.repeat(Math.max(0, width - 2)) + box.teeLeft));
		lines.push(row(truncateToWidth(this.opts.footer(), inner)));
		lines.push(edge(box.bottomLeft + box.horizontal.repeat(Math.max(0, width - 2)) + box.bottomRight));
		return lines.map(l => truncateToWidth(l, width));
	}
	handleInput(data: string): void {
		this.opts.body.handleInput?.(data);
	}
	invalidate(): void {
		this.opts.body.invalidate?.();
	}
}

// ---------------------------------------------------------------------------------------------------------------
// The panel: resolves when the user closes it. `onChange` runs on EVERY edit (persist + apply live).
// ---------------------------------------------------------------------------------------------------------------
export async function openSettingsPanel(
	ctx: ExtensionCommandContext,
	initial: Settings,
	onChange: (next: Settings, changedId: string) => void | Promise<void>,
): Promise<void> {
	let current = initial;
	await ctx.ui.custom<void>(
		(tui: TUI, theme: Theme, _kb, done) => {
			const items = buildItems(current);
			const list = new SettingsList(
				items,
				Math.min(items.length, 12), // rows shown before it scrolls; don't over-allocate (blank rows look broken)
				getSettingsListTheme(),
				(id, value) => {
					current = applyChange(current, id, value);
					void onChange(current, id);
					list.setItems(buildItems(current)); // refresh the `changed` dots; selection is kept by id
					tui.requestRender();
				},
				() => done(undefined), // Esc
				{ hint: "" }, // we draw our own footer
			);
			const hints = () =>
				[rawKeyHint(["up", "down"], "navigate"), rawKeyHint("enter", "change"), rawKeyHint("esc", "close")].join(
					theme.fg("dim", "  "),
				);
			const frame = new Frame(theme, { title: "Acme settings", body: list, footer: hints });
			return {
				render: (w: number) => frame.render(w),
				invalidate: () => frame.invalidate(),
				handleInput: (data: string) => {
					frame.handleInput(data);
					tui.requestRender();
				},
			};
		},
		{ overlay: true, overlayOptions: { anchor: "center", width: "70%", minWidth: 50, maxHeight: "85%", margin: 1 } },
	);
}

// ---------------------------------------------------------------------------------------------------------------
// Extension entry
// ---------------------------------------------------------------------------------------------------------------
export default function settingsPanel(pi: ExtensionAPI): void {
	pi.setLabel("Acme Settings");
	let settings: Settings = { ...DEFAULTS };

	/** What a change does right now (restart a timer, re-place a widget, update a status chip...). */
	function apply(ctx: { ui: ExtensionCommandContext["ui"]; hasUI: boolean }): void {
		if (!ctx.hasUI) return;
		ctx.ui.setStatus(
			"acme",
			settings.enabled ? `acme ${settings.detail}${settings.autoApprove ? " (auto)" : ""}` : undefined,
		);
	}

	pi.on("session_start", async (_e, ctx) => {
		settings = await loadSettings();
		apply(ctx);
	});

	pi.on("session_switch", (_e, ctx) => apply(ctx)); // /new and /resume fire session_switch, not session_start

	pi.registerCommand(COMMAND, {
		description: "Open the Acme settings panel",
		handler: async (_args, ctx) => {
			if (!ctx.hasUI || ctx.mode !== "tui") {
				// Headless fallback: print current values.
				return ctx.ui.notify(
					Object.entries(settings)
						.map(([k, v]) => `${k}=${String(v)}`)
						.join("\n"),
					"info",
				);
			}
			await openSettingsPanel(ctx, settings, async next => {
				settings = next;
				await saveSettings(settings);
				apply(ctx);
			});
		},
	});
}
