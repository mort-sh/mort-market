/**
 * Shared helpers for the overlay examples: native-looking frame rows + hint bar + sizing.
 * Copy this file next to any example that imports "./_frame".
 *
 * Everything paints with the host's global `theme` (the overlay-box helpers import it), so it
 * follows theme switches automatically. Only use the `theme` handed to your factory for colours
 * of your OWN rows.
 */
import { bottomBorder, divider, row, topBorder } from "@oh-my-pi/pi-tui/chrome/overlay-box";
import { rawKeyHint } from "@oh-my-pi/pi-tui/chrome/keybinding-hints";
import type { KeyName } from "@oh-my-pi/pi-tui/key-hint-format";
import { truncateToWidth, type TUI } from "@oh-my-pi/pi-tui";
import type { Theme } from "@oh-my-pi/pi-tui/theme";

export { bottomBorder, divider, row, topBorder };

/** One footer hint: key(s) + label, e.g. `["up", "down"], "move"`. */
export type Hint = readonly [keys: KeyName | readonly KeyName[], label: string];

/** Dim key + muted label, joined with " · " (the dashboard/ask-dialog house style), clipped to width. */
export function hintBar(hints: readonly Hint[], width: number): string {
	return truncateToWidth(hints.map(([keys, label]) => rawKeyHint(keys, label)).join("  ·  "), Math.max(1, width));
}

/**
 * The exact rows a framed overlay should produce:
 *   ╭─ Title ───╮   topBorder
 *   │ body…     │   row() x N   (content inset 1 col each side, padded to width)
 *   ├───────────┤   divider
 *   │ hint bar  │
 *   ╰───────────╯   bottomBorder
 * `body` rows must already be styled; they are padded/clipped by `row()`.
 */
export function frame(title: string, body: readonly string[], footer: string, width: number): string[] {
	const out = [topBorder(width, title)];
	for (const line of body) out.push(row(line, width));
	out.push(divider(width), row(footer, width), bottomBorder(width));
	return out;
}

/** Inner content width of a framed overlay (borders + 1-col insets = 4 columns). */
export const innerWidth = (width: number): number => Math.max(1, width - 4);

/** Rows available for the body of a framed overlay occupying `fraction` of the terminal height. */
export function bodyRows(tui: TUI, fraction = 0.8, chromeRows = 4, min = 5): number {
	return Math.max(min, Math.floor(tui.terminal.rows * fraction) - chromeRows);
}

/** Theme-coloured truthiness chip, e.g. `ok`/`fail`; semantic colours only (never hex). */
export function statusGlyph(theme: Theme, state: "ok" | "warn" | "fail" | "idle"): string {
	switch (state) {
		case "ok":
			return theme.fg("success", theme.status.success);
		case "warn":
			return theme.fg("warning", theme.status.warning);
		case "fail":
			return theme.fg("error", theme.status.error);
		case "idle":
			return theme.fg("dim", theme.status.pending);
	}
}
