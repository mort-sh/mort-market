/**
 * Toast / notification helper for extensions. Command: /toast-demo
 *
 * ExtensionUIContext has no real toast API. What exists, and what this helper wraps:
 *   - ui.notify(msg, level)   -> appends a transcript line (info = dim status line that REPLACES the previous
 *                                 status line if it is still the last item; warning/error = coloured line).
 *                                 level "error" ALSO stops the working spinner (host calls showError) - prefer
 *                                 "warning" for non-fatal problems.
 *   - ui.setStatus(key, text) -> persistent footer segment; SGR colours are kept. Clear with undefined.
 *   - ui.setWorkingMessage()  -> the spinner text while the agent works.
 *   - ui.custom(overlay)      -> a transient banner you draw yourself (steals keys while visible: keep it short,
 *                                 any key dismisses).
 *
 * Needs ./_frame.ts.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { type Component, truncateToWidth, type TUI } from "@oh-my-pi/pi-tui";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { bottomBorder, row, topBorder } from "./_frame";

export type Level = "info" | "warning" | "error";

/** A tiny auto-dismissing banner. Any key dismisses; the timer calls done() (never abort the signal - that REJECTS). */
class ToastBanner implements Component {
	#timer: ReturnType<typeof setTimeout>;
	constructor(
		private readonly theme: Theme,
		private readonly text: string,
		private readonly level: Level,
		ms: number,
		private readonly done: () => void,
	) {
		this.#timer = setTimeout(done, ms);
	}
	invalidate(): void {}
	dispose(): void {
		clearTimeout(this.#timer); // host calls dispose() after done(); always release timers here
	}
	handleInput(): void {
		this.done();
	}
	render(width: number): readonly string[] {
		const { theme } = this;
		const color = this.level === "error" ? "error" : this.level === "warning" ? "warning" : "accent";
		const glyph = this.level === "error" ? theme.status.error : this.level === "warning" ? theme.status.warning : theme.status.info;
		const inner = Math.max(1, width - 4);
		return [
			topBorder(width, ""),
			row(truncateToWidth(`${theme.fg(color, glyph)} ${this.text}`, inner), width),
			bottomBorder(width),
		];
	}
}

export class Notifier {
	#last = new Map<string, number>();
	#flashTimers = new Map<string, ReturnType<typeof setTimeout>>();

	constructor(private readonly ctx: ExtensionContext) {}

	/** notify() with de-duplication (same text+level within `dedupeMs` is dropped) and a headless-safe guard. */
	notify(message: string, level: Level = "info", dedupeMs = 1500): void {
		const key = `${level}:${message}`;
		const now = Date.now();
		if (now - (this.#last.get(key) ?? 0) < dedupeMs) return;
		this.#last.set(key, now);
		this.ctx.ui.notify(message, level); // safe in every mode; no-op host in print mode
	}

	/** Footer status that clears itself. `text` may contain SGR colour from the theme. */
	flash(key: string, text: string, ms = 3000): void {
		const { ui } = this.ctx;
		clearTimeout(this.#flashTimers.get(key));
		ui.setStatus(key, text);
		this.#flashTimers.set(
			key,
			setTimeout(() => {
				ui.setStatus(key, undefined);
				this.#flashTimers.delete(key);
			}, ms),
		);
	}

	/** Run `task` with a spinner message, restoring the default message afterwards. */
	async working<T>(message: string, task: () => Promise<T>): Promise<T> {
		this.ctx.ui.setWorkingMessage(message);
		try {
			return await task();
		} finally {
			this.ctx.ui.setWorkingMessage(); // no argument restores the default
		}
	}

	/** Transient banner overlay (TUI mode only; falls back to notify elsewhere). Not awaited on purpose. */
	banner(message: string, level: Level = "info", ms = 2500): void {
		if (this.ctx.mode !== "tui") return this.notify(message, level);
		void this.ctx.ui
			.custom<void>((_tui: TUI, theme, _kb, done) => new ToastBanner(theme, message, level, ms, () => done()), {
				overlay: true,
				overlayOptions: { anchor: "top-right", width: 52, minWidth: 24, margin: { top: 1, right: 2 } },
			})
			.catch(() => {}); // custom() rejects when the session aborts it; a toast must never throw
	}

	/** Call on session_shutdown: drop pending timers and clear statuses. */
	dispose(): void {
		for (const [key, timer] of this.#flashTimers) {
			clearTimeout(timer);
			this.ctx.ui.setStatus(key, undefined);
		}
		this.#flashTimers.clear();
	}
}

export default function (pi: ExtensionAPI) {
	let notifier: Notifier | undefined;
	pi.on("session_start", (_event, ctx) => {
		notifier = new Notifier(ctx);
	});
	pi.on("session_shutdown", () => notifier?.dispose());

	pi.registerCommand("toast-demo", {
		description: "Demo notification helpers",
		handler: async (_args, ctx) => {
			const n = (notifier ??= new Notifier(ctx));
			n.notify("Cache warmed", "info");
			n.notify("Cache warmed", "info"); // deduped
			n.flash("demo", ctx.ui.theme.fg("success", `${ctx.ui.theme.status.success} synced`));
			n.banner("Heads up: this banner closes itself", "warning");
			await n.working("Crunching numbers...", () => new Promise(resolve => setTimeout(resolve, 1500)));
			n.notify("Done", "info");
		},
	});
}
