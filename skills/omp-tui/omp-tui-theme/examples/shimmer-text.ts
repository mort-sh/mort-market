/**
 * Animated and static "gradient" text.
 *
 * omp has NO arbitrary-RGB gradient API (and you should not hand-roll hex gradients: they ignore
 * the theme). What exists:
 *   - `shimmerText(text, theme, palette?)`   time-based sweep (classic | kitt), 3 theme-token tiers
 *   - `shimmerSegments([...], theme)`        same sweep across several differently-colored segments
 *   - `shimmerEnabled()` / `setShimmerMode`  user preference (display.shimmer); respect it
 * Both are pure functions of Date.now(): they only animate if YOU re-render, so drive a repaint
 * timer with `tui.requestRender()` (what omp's Loader does at 30fps, components/loader.ts:14).
 *
 * `rampText()` below is the static counterpart: step through a list of semantic tokens.
 * Source: pi-tui src/theme/shimmer.ts (palette :50-73, shimmerSegments :193, shimmerText :317).
 *
 * Also in the package: `createGradientHighlighter(spec)` (`@oh-my-pi/pi-tui/prompt/gradient-highlight`), an
 * HSL rainbow painter for editor "magic keywords". It colors by hue, NOT by theme token, so it ignores the
 * active theme and light/dark; reserve it for that purpose and do not use it for general text.
 */
import type { Component, TUI, Theme, ThemeColor } from "@oh-my-pi/pi-tui";
import {
	type ShimmerPalette,
	getSegmenter,
	shimmerEnabled,
	shimmerText,
	truncateToWidth,
} from "@oh-my-pi/pi-tui";
import type { Paint } from "./paint";

/**
 * Static gradient: spread `ramp` evenly over the graphemes of `text`, one theme token per band.
 * Equal neighbours are merged, so a 40 char string with a 4 token ramp emits 4 escape pairs.
 * Plain paint (no theme) returns the text unchanged.
 *
 *   rampText(paint, "Thinking deeply", ["dim", "muted", "accent"])     // fade in
 *   rampText(paint, "xhigh", ["thinkingLow", "thinkingHigh", "thinkingXhigh"])
 */
export function rampText(paint: Paint, text: string, ramp: readonly ThemeColor[]): string {
	if (ramp.length === 0 || !paint.themed) return text;
	const graphemes = [...getSegmenter().segment(text)].map(s => s.segment);
	if (graphemes.length === 0) return "";
	let out = "";
	let run = "";
	let runToken: ThemeColor | undefined;
	graphemes.forEach((g, i) => {
		const token = ramp[Math.min(ramp.length - 1, Math.floor((i / graphemes.length) * ramp.length))]!;
		if (token !== runToken && run) {
			out += paint.fg(runToken!, run);
			run = "";
		}
		runToken = token;
		run += g;
	});
	return out + (run ? paint.fg(runToken!, run) : "");
}

/** The palette omp uses for working-status text: dim -> muted -> bold accent crest. */
export const STATUS_SHIMMER: ShimmerPalette = { low: "dim", mid: "muted", high: "accent", bold: true };

/** A palette that sweeps success-colored text; any ThemeColor token works for every tier. */
export const SUCCESS_SHIMMER: ShimmerPalette = { low: "muted", mid: "success", high: "success", bold: true };

/**
 * One animated line. `getTheme` must return the CURRENT theme (see themed-widget.ts) so the shimmer
 * follows runtime theme switches. Timer only runs while shimmer is enabled; `dispose()` stops it
 * (omp calls `dispose()` when a widget/overlay is removed).
 */
export class ShimmerLine implements Component {
	#timer: ReturnType<typeof setInterval> | undefined;

	constructor(
		private readonly tui: TUI,
		private readonly getTheme: () => Theme,
		private readonly getText: () => string,
		private readonly palette: ShimmerPalette = STATUS_SHIMMER,
		private readonly intervalMs = 66,
	) {
		if (shimmerEnabled()) {
			this.#timer = setInterval(() => this.tui.requestRender(), this.intervalMs);
			this.#timer.unref?.();
		}
	}

	render(width: number): readonly string[] {
		const text = this.getText();
		if (!text || width <= 0) return [];
		return [truncateToWidth(` ${shimmerText(text, this.getTheme(), this.palette)}`, width)];
	}

	invalidate(): void {
		// Stateless: output is recomputed from time + current theme on every render().
	}

	dispose(): void {
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = undefined;
	}
}
