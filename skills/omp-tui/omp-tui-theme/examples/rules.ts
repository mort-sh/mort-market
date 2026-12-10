/**
 * Titled rules, summary rules and key-hint lines: the "family look" shared by the worktrunk
 * and swarm widgets (` title ───────────── hint `), as reusable width-safe helpers.
 *
 *   ─ worktrunk ────────────────────────── 3 worktrees · 1 dirty
 *   ...rows...
 *   ────────────────────────────────────────── 2 done · 1 failed
 *   ↑↓ navigate · enter select · esc close
 *
 * Every function returns a string whose visibleWidth() is <= `width` (never wider), degrading
 * by dropping the hint first and then truncating the title, so it is safe in any terminal width.
 */
import type { ThemeColor } from "@oh-my-pi/pi-tui";
import { padding, truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";
import type { Paint } from "./paint";

export interface TitledRuleOptions {
	title: string;
	/** Right-aligned secondary text (counts, status). Dropped first when space is short. */
	hint?: string;
	titleColor?: ThemeColor;
	hintColor?: ThemeColor;
	/** Default `borderMuted`: the quiet rule color. Use `border`/`borderAccent` only for focus. */
	ruleColor?: ThemeColor;
	bold?: boolean;
}

/** Fill exactly `cells` columns with the rule glyph (pads with spaces if the glyph is wider than 1). */
function fill(paint: Paint, cells: number, color: ThemeColor): string {
	if (cells <= 0) return "";
	const unit = Math.max(1, visibleWidth(paint.rule));
	const count = Math.floor(cells / unit);
	return paint.fg(color, paint.rule.repeat(count)) + padding(cells - count * unit);
}

/** ` title ──────────── hint ` filling `width` columns. */
export function titledRule(paint: Paint, width: number, options: TitledRuleOptions): string {
	const { title, hint, titleColor = "accent", hintColor = "muted", ruleColor = "borderMuted", bold = true } = options;
	if (width <= 0) return "";
	const titleText = bold ? paint.bold(title) : title;
	let label = ` ${titleText} `;
	let right = hint ? ` ${hint} ` : "";
	const MIN_FILL = 2;
	if (visibleWidth(label) + visibleWidth(right) + MIN_FILL > width) right = ""; // hint goes first
	if (visibleWidth(label) + MIN_FILL > width) label = truncateToWidth(label, width, paint.ellipsis);
	const gap = Math.max(0, width - visibleWidth(label) - visibleWidth(right));
	const line = paint.fg(titleColor, label) + fill(paint, gap, ruleColor) + (right ? paint.fg(hintColor, right) : "");
	return truncateToWidth(line, width, paint.ellipsis);
}

/** Plain divider across the full width. */
export function plainRule(paint: Paint, width: number, color: ThemeColor = "borderMuted"): string {
	return fill(paint, Math.max(0, width), color);
}

/** Bottom rule with a right-aligned summary: `──────────── 2 done · 1 failed `. */
export function summaryRule(
	paint: Paint,
	width: number,
	summary: string,
	summaryColor: ThemeColor = "muted",
	ruleColor: ThemeColor = "borderMuted",
): string {
	if (width <= 0) return "";
	const text = ` ${summary} `;
	const textWidth = visibleWidth(text);
	if (textWidth + 2 > width) return truncateToWidth(paint.fg(summaryColor, text), width, paint.ellipsis);
	return fill(paint, width - textWidth, ruleColor) + paint.fg(summaryColor, text);
}

export type KeyHint = readonly [key: string, description: string];

/**
 * `key desc · key desc` footer. Keys use `muted`, descriptions `dim` (quiet; the content is the
 * hero). Hints that do not fit are dropped whole from the right instead of being cut mid-word.
 */
export function keyHints(paint: Paint, width: number, hints: readonly KeyHint[], indent = 1): string {
	const sep = paint.fg("dim", paint.dot);
	const pieces = hints.map(([key, desc]) => `${paint.fg("muted", key)} ${paint.fg("dim", desc)}`);
	let shown = pieces.length;
	const build = (n: number): string => padding(indent) + pieces.slice(0, n).join(sep);
	while (shown > 1 && visibleWidth(build(shown)) > width) shown--;
	return truncateToWidth(build(shown), width, paint.ellipsis);
}
