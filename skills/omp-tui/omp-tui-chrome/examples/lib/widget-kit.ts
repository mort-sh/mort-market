/**
 * Shared building blocks for the omp-tui-chrome examples. Copy this file next to your extension.
 *
 *  - `titledRule`   native "label ──── hint" header row (worktrunk / swarm house style)
 *  - `dotJoin`      segments joined with the theme's dim middle-dot separator
 *  - `fit`          last step of every row: ANSI/width-safe truncation
 *  - `spinnerGlyph` time-derived spinner frame, in phase with omp's own spinners
 *  - `CachedWidget` base class: pure `build()`, same-array-when-unchanged, `touch()` = repaint, managed ticker
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2 / pi-coding-agent 18.12.2.
 */
import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { type Component, type TUI, truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";
import { SPINNER_ADVANCE_MS } from "@oh-my-pi/pi-tui/components/loader";
import { type Theme, theme } from "@oh-my-pi/pi-tui/theme";

/** Truncate a styled row so it can never wrap. Always the last step of a row builder. */
export function fit(row: string, width: number): string {
	return visibleWidth(row) <= width ? row : truncateToWidth(row, width);
}

/** `parts` joined with the theme's dim dot separator; empty parts are skipped. */
export function dotJoin(parts: ReadonlyArray<string | undefined | false>, th: Theme = theme): string {
	return parts.filter((p): p is string => Boolean(p)).join(th.fg("dim", th.sep.dot));
}

/** ` Label ──────────── hint ` : bold accent label, borderMuted fill, dim right-aligned hint. */
export function titledRule(label: string, hint: string, width: number, th: Theme = theme): string {
	const left = ` ${th.bold(th.fg("accent", label))} `;
	const right = hint ? ` ${th.fg("dim", hint)} ` : "";
	const fill = Math.max(1, width - visibleWidth(left) - visibleWidth(right));
	return fit(left + th.fg("borderMuted", th.boxRound.horizontal.repeat(fill)) + right, width);
}

/** Current frame of omp's "activity" spinner, derived from the clock so every widget stays in phase. */
export function spinnerGlyph(th: Theme = theme, now: number = Date.now()): string {
	const frames = th.getSpinnerFrames("activity");
	return frames[Math.floor(now / SPINNER_ADVANCE_MS) % frames.length] ?? "*";
}

/** Timer API of `ctx`: throws are contained and timers are cleared on session shutdown. */
export type Timers = Pick<ExtensionContext, "setInterval" | "clearTimer">;

/**
 * Base class for live widgets.
 *  - Subclasses implement `build(width, th)`: pure, cheap, reads only cached state, returns `string[]`.
 *  - `render()` returns the SAME array reference until `touch()`/`invalidate()` (render contract, tui.ts:213-222).
 *  - `touch()` marks state changed and asks the TUI for a (coalesced, <=30fps) repaint.
 *  - `startTicker(ms)` repaints on a timer; `dispose()` (called by omp on replace/remove/session switch) stops it.
 * The theme is read live inside `render()` (module binding), so a theme switch never leaves stale colors.
 */
export abstract class CachedWidget implements Component {
	#rows: readonly string[] | undefined;
	#width = -1;
	#ticker: ReturnType<Timers["setInterval"]> | undefined;

	constructor(
		protected readonly tui: TUI,
		private readonly timers: Timers,
	) {}

	protected abstract build(width: number, th: Theme): string[];

	render(width: number): readonly string[] {
		if (this.#rows && this.#width === width) return this.#rows;
		this.#width = width;
		this.#rows = this.build(width, theme);
		return this.#rows;
	}

	/** State changed: drop the cache and schedule a repaint. */
	touch(): void {
		this.#rows = undefined;
		this.tui.requestRender();
	}

	/** Theme or width-independent cache must go (omp calls this on theme switches). */
	invalidate(): void {
		this.#rows = undefined;
	}

	startTicker(ms: number): void {
		if (this.#ticker) return;
		this.#ticker = this.timers.setInterval(() => this.touch(), ms);
	}

	stopTicker(): void {
		if (!this.#ticker) return;
		this.timers.clearTimer(this.#ticker);
		this.#ticker = undefined;
	}

	dispose(): void {
		this.stopTicker();
	}
}
