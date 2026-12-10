/**
 * Loading / progress block: spinner (Loader) + overall ProgressBar + per-step status list.
 *
 *   TaskProgress(tui, theme, options)  - Component; call setSteps()/setMessage(), finish() when done,
 *                                        dispose() when removing it (the Loader owns a timer).
 *   createTaskProgressWidget(options)  - `(tui, theme) => TaskProgress`
 *
 * Why these choices:
 *   - Loader/CancellableLoader need the live `tui` (they call requestComponentRender on every tick), so the
 *     component is built inside the `(tui, theme)` factory. Pass a message FUNCTION so elapsed time ticks.
 *   - Loader renders a blank first row (top margin) - do not add your own Spacer above it.
 *   - ProgressBar bars grow to the full width; cap with `maxWidth` and keep prefix/suffix short.
 *   - finish() disposes the loader and swaps it for a static one-line summary (no timers left behind).
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import {
	CancellableLoader,
	type Component,
	Container,
	Loader,
	MetricRow,
	ProgressBar,
	Spacer,
	type Theme,
	type TUI,
	TruncatedText,
} from "@oh-my-pi/pi-tui";

export type StepState = "pending" | "running" | "done" | "failed" | "skipped";

export interface TaskStep {
	id: string;
	label: string;
	state: StepState;
	/** Short trailing note, e.g. "3.2s" or "retry 2/3". */
	detail?: string;
}

export interface TaskProgressOptions {
	title: string;
	steps: readonly TaskStep[];
	/** Use CancellableLoader (Escape aborts `signal`). Forward keys with handleInput() from ctx.ui.custom(). */
	cancellable?: boolean;
	onAbort?: () => void;
	/** Injectable clock for tests. */
	now?: () => number;
}

const formatElapsed = (ms: number): string => {
	const s = Math.max(0, Math.floor(ms / 1000));
	return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

export class TaskProgress implements Component {
	readonly #theme: Theme;
	readonly #title: string;
	readonly #now: () => number;
	readonly #startedAt: number;
	readonly #root = new Container();
	readonly #head = new Container(); // holds the Loader while running, a summary line after finish()
	readonly #bar: ProgressBar;
	readonly #stepsHost = new Container();
	readonly #footer = new Container();
	#loader: Loader | undefined;
	#steps: readonly TaskStep[] = [];
	#stepsKey = "";
	#finished = false;
	#cancellable: boolean;

	constructor(
		readonly tui: TUI,
		theme: Theme,
		options: TaskProgressOptions,
	) {
		this.#theme = theme;
		this.#title = options.title;
		this.#now = options.now ?? Date.now;
		this.#cancellable = options.cancellable === true;
		this.#startedAt = this.#now();

		const spinner = (s: string) => theme.fg("accent", s);
		const message = (s: string) => theme.fg("muted", s);
		const label = () => `${this.#title} ${theme.fg("dim", formatElapsed(this.#now() - this.#startedAt))}`;
		if (options.cancellable) {
			const loader = new CancellableLoader(tui, spinner, message, label);
			loader.onAbort = options.onAbort;
			this.#loader = loader;
		} else {
			this.#loader = new Loader(tui, spinner, message, label);
		}
		this.#head.addChild(this.#loader);

		this.#bar = new ProgressBar(undefined, {
			prefix: " ",
			suffix: " ",
			showPercentage: true,
			maxWidth: 48,
			style: {
				filled: theme.progress.filled,
				empty: theme.progress.empty,
				indeterminate: theme.progress.empty,
				styleFilled: s => theme.fg("accent", s),
				styleEmpty: s => theme.fg("dim", s),
				styleIndeterminate: s => theme.fg("dim", s),
			},
		});

		this.#root.addChild(this.#head);
		this.#root.addChild(this.#bar);
		this.#root.addChild(new Spacer(1));
		this.#root.addChild(this.#stepsHost);
		this.#root.addChild(this.#footer);
		this.setSteps(options.steps);
	}

	get signal(): AbortSignal | undefined {
		return this.#loader instanceof CancellableLoader ? this.#loader.signal : undefined;
	}

	setMessage(message: string): void {
		this.#loader?.setMessage(message); // static message: replaces the elapsed-time function
	}

	/** Cheap to call on every event: nothing is rebuilt unless a step actually changed. */
	setSteps(steps: readonly TaskStep[]): void {
		const key = JSON.stringify(steps);
		if (key === this.#stepsKey) return;
		this.#stepsKey = key;
		this.#steps = steps;
		const done = steps.filter(s => s.state === "done" || s.state === "skipped").length;
		this.#bar.setValue(steps.length === 0 ? undefined : done / steps.length);
		this.#rebuildSteps();
		this.#footer.clear();
		this.#footer.addChild(this.#metrics(done));
	}

	finish(outcome: "done" | "failed" | "cancelled", summary: string): void {
		if (this.#finished) return;
		this.#finished = true;
		const t = this.#theme;
		this.#loader?.dispose();
		this.#loader = undefined;
		this.#cancellable = false; // hide the "Esc to cancel" hint
		this.#footer.clear();
		this.#footer.addChild(this.#metrics(this.#steps.filter(x => x.state === "done" || x.state === "skipped").length));
		this.#head.clear();
		const glyph = outcome === "done" ? t.fg("success", t.status.success) : outcome === "failed" ? t.fg("error", t.status.error) : t.fg("warning", t.status.aborted);
		this.#head.addChild(new Spacer(1));
		this.#head.addChild(new TruncatedText(` ${glyph} ${t.bold(summary)} ${t.fg("dim", formatElapsed(this.#now() - this.#startedAt))}`));
		if (outcome === "done") this.#bar.setValue(1);
	}

	handleInput(data: string): void {
		(this.#loader as CancellableLoader | undefined)?.handleInput?.(data);
	}

	#glyph(state: StepState): string {
		const t = this.#theme;
		switch (state) {
			case "done":
				return t.fg("success", t.status.success);
			case "failed":
				return t.fg("error", t.status.error);
			case "running":
				return t.fg("accent", t.status.running);
			case "skipped":
				return t.fg("dim", t.status.disabled);
			case "pending":
				return t.fg("dim", t.sep.dot.trim() || "-");
		}
	}

	#rebuildSteps(): void {
		const t = this.#theme;
		this.#stepsHost.clear();
		for (const step of this.#steps) {
			const text = step.state === "pending" || step.state === "skipped" ? t.fg("dim", step.label) : step.state === "failed" ? t.fg("error", step.label) : step.label;
			const detail = step.detail ? ` ${t.fg("dim", step.detail)}` : "";
			this.#stepsHost.addChild(new TruncatedText(` ${this.#glyph(step.state)} ${text}${detail}`));
		}
	}

	#metrics(done: number): Component {
		const t = this.#theme;
		const failed = this.#steps.filter(s => s.state === "failed").length;
		return new MetricRow(
			[
				{ value: `${done}/${this.#steps.length} steps`, priority: 3 },
				{ value: failed > 0 ? `${failed} failed` : undefined, style: s => t.fg("error", s), priority: 4 },
				{ value: this.#cancellable ? "Esc to cancel" : undefined, priority: 1, style: s => t.fg("dim", s) },
			],
			{ separator: t.sep.dot, overflow: "drop", paddingX: 1, style: s => t.fg("muted", s) },
		);
	}

	invalidate(): void {
		this.#rebuildSteps();
		this.#root.invalidate();
	}

	render(width: number): readonly string[] {
		return this.#root.render(width);
	}

	dispose(): void {
		this.#loader?.dispose();
		this.#loader = undefined;
		this.#root.dispose();
	}
}

export function createTaskProgressWidget(options: TaskProgressOptions): (tui: TUI, theme: Theme) => TaskProgress {
	return (tui, theme) => new TaskProgress(tui, theme, options);
}

export default createTaskProgressWidget({
	title: "Deploying api-gateway",
	cancellable: true,
	steps: [
		{ id: "build", label: "Build image", state: "done", detail: "41s" },
		{ id: "push", label: "Push to registry", state: "done", detail: "12s" },
		{ id: "migrate", label: "Run database migrations", state: "running", detail: "retry 1/3" },
		{ id: "rollout", label: "Roll out to eu-west-1, eu-central-1 and us-east-1", state: "pending" },
		{ id: "smoke", label: "Smoke tests", state: "pending" },
	],
});
