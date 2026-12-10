/**
 * Status badges, bracket tags, solid chips, diff counters.
 *
 *   ✔ build passed          statusLabel(paint, "success", "build passed")
 *   ⟦beta⟧                  tag(paint, "beta", "warning")       ([beta] in ascii)
 *    running                solidChip(paint, "running", "accent")   (filled background, contrast text)
 *   +12 -3                  diffStat(paint, 12, 3)
 *
 * Rules: color = meaning (pick the token by what it MEANS), glyph = theme glyph, and a state is
 * never conveyed by color alone (colorblind users): there is always a glyph or a word too.
 */
import type { ThemeColor } from "@oh-my-pi/pi-tui";
import { type Paint, STATUS_TOKEN, type StatusKind } from "./paint";

/** `✔ label` with glyph and text in the status color; text can be left neutral via `neutralText`. */
export function statusLabel(paint: Paint, kind: StatusKind, label: string, neutralText = false): string {
	return `${paint.badge(kind)} ${neutralText ? label : paint.tone(kind, label)}`;
}

/** Bracketed tag in the theme's own bracket glyphs: `⟦beta⟧` / `[beta]`. */
export function tag(paint: Paint, label: string, color: ThemeColor | StatusKind = "muted"): string {
	const token: ThemeColor = color in STATUS_TOKEN ? STATUS_TOKEN[color as StatusKind] : (color as ThemeColor);
	return paint.fg(token, paint.bracket(label));
}

/** `3 files`, `1 file`: a count with a muted noun and an optional emphasized number. */
export function count(paint: Paint, n: number, singular: string, plural = `${singular}s`, color: ThemeColor = "text"): string {
	return `${paint.fg(color, String(n))} ${paint.fg("muted", n === 1 ? singular : plural)}`;
}

/** `+12 -3` in diff colors; zero sides are omitted, both zero gives an empty string. */
export function diffStat(paint: Paint, added: number, removed: number): string {
	const parts: string[] = [];
	if (added > 0) parts.push(paint.fg("toolDiffAdded", `+${added}`));
	if (removed > 0) parts.push(paint.fg("toolDiffRemoved", `-${removed}`));
	return parts.join(" ");
}

/** Ahead/behind arrows (`↑2 ↓1`) in success/warning; the arrows are literal on purpose (no theme glyph exists). */
export function syncStat(paint: Paint, ahead: number, behind: number): string {
	const parts: string[] = [];
	if (ahead > 0) parts.push(paint.fg("success", `${paint.themed ? "↑" : "^"}${ahead}`));
	if (behind > 0) parts.push(paint.fg("warning", `${paint.themed ? "↓" : "v"}${behind}`));
	return parts.join(" ");
}

const BG_RESET = "\x1b[49m";
const FG_RESET = "\x1b[39m";

/**
 * Filled chip: ` label ` on a solid background taken from a foreground token, with automatically
 * contrasting (near-black / near-white) bold text. This is exactly how omp's own segment track
 * paints its active chip (pi-tui src/chrome/segment-track.ts:104-109):
 *   bg = theme.getFgAnsi(color).replace("\x1b[38;", "\x1b[48;")  +  theme.getContrastFgAnsi(color)
 *
 * Falls back to a plain bracket tag when there is no theme, or when the token is the terminal
 * default (`text`, `toolTitle` in many themes), where a "solid" fill would be undefined.
 */
export function solidChip(paint: Paint, label: string, fill: ThemeColor | StatusKind = "accent"): string {
	const token: ThemeColor = fill in STATUS_TOKEN ? STATUS_TOKEN[fill as StatusKind] : (fill as ThemeColor);
	const theme = paint.theme;
	if (!theme || !theme.hasColor(token)) return tag(paint, label, token);
	const bg = theme.getFgAnsi(token).replace("\x1b[38;", "\x1b[48;");
	return `${bg}${theme.getContrastFgAnsi(token)}\x1b[1m ${label} \x1b[22m${BG_RESET}${FG_RESET}`;
}
