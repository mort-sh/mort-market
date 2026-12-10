/**
 * TEMPLATE job-tracker: a background-job widget with per-job progress rows (spinner, bar, percent, detail, elapsed),
 * auto-appearing when the first job starts and auto-removing when the last one is gone.
 * Pattern from: swarm-extension (src/swarm/render.ts: titled rule, aligned rows, summary footer) + pi-tui ProgressBar.
 *
 * USE FOR  anything that runs in the background and reports progress: indexing, downloads, subagent fleets, test shards.
 * COPY     cp job-tracker.ts <project>/src/extension.ts   (try it: omp -e ./job-tracker.ts, then /jobs demo)
 * CHANGE   1) LABEL/WIDGET_KEY  2) call tracker.start(...) from YOUR tools/commands (the /jobs demo shows the API)
 *          3) row columns in rowLine()  4) RETAIN_MS (how long finished jobs stay visible)
 * KEEP     no widget while there are no jobs; ONE ticker (ctx.setInterval) that exists only while something is running;
 *          responsive columns (bar and detail drop out on narrow terminals, the name column shrinks last);
 *          every state has a glyph AND a colour; footer rule with totals; dispose() on shutdown; finished rows linger then fade.
 * RULES    handles never throw into callers; progress(done,total) is clamped; fail() keeps the row (error colour) longer than done().
 *          Name column is truncated with an ellipsis, never wrapped. Rows are plain strings -> unit-testable with a real Theme.
 * Verified against @oh-my-pi/pi-tui 18.12.2 (renderProgressBar(value, width, { style, showPercentage }) is a root export).
 */
import type {
	ExtensionAPI,
	ExtensionContext,
	ExtensionUiComponent,
	Theme,
	ThemeColor,
} from "@oh-my-pi/pi-coding-agent";
import type { TUI } from "@oh-my-pi/pi-tui";
import { renderProgressBar, truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui";
import { formatDuration } from "@oh-my-pi/pi-utils";

const LABEL = "jobs";
const WIDGET_KEY = "acme-jobs";
const TICK_MS = 200; // spinner + elapsed; only while a job is running
const RETAIN_DONE_MS = 6_000;
const RETAIN_FAILED_MS = 30_000;

// ---------------------------------------------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------------------------------------------
export type JobState = "queued" | "running" | "done" | "failed" | "cancelled";
export interface Job {
	id: number;
	name: string;
	state: JobState;
	done: number;
	total?: number; // undefined => indeterminate
	note?: string; // short detail: "3/10 files", "timeout"
	startedAt?: number;
	endedAt?: number;
}

const STATE_COLOR: Record<JobState, ThemeColor> = {
	queued: "dim",
	running: "warning",
	done: "success",
	failed: "error",
	cancelled: "muted",
};

// ---------------------------------------------------------------------------------------------------------------
// Pure rendering
// ---------------------------------------------------------------------------------------------------------------
function marker(theme: Theme, job: Job, frame: number): string {
	switch (job.state) {
		case "running": {
			const frames = theme.getSpinnerFrames();
			return theme.fg("warning", frames[frame % frames.length]);
		}
		case "done":
			return theme.fg("success", theme.status.success);
		case "failed":
			return theme.fg("error", theme.status.error);
		case "cancelled":
			return theme.fg("muted", theme.status.aborted);
		default:
			return theme.fg("dim", theme.status.pending);
	}
}

function bar(theme: Theme, job: Job, width: number): string {
	const color = STATE_COLOR[job.state];
	const value = job.state === "done" ? 1 : job.state === "queued" ? 0 : job.total ? job.done / job.total : undefined;
	return renderProgressBar(value, width, {
		min: 0,
		max: 1,
		style: {
			filled: theme.progress.filled,
			empty: theme.progress.empty,
			indeterminate: theme.progress.empty,
			styleFilled: t => theme.fg(color, t),
			styleEmpty: t => theme.fg("dim", t),
			styleIndeterminate: t => theme.fg("dim", t),
		},
	});
}

const pad = (text: string, width: number) => text + " ".repeat(Math.max(0, width - visibleWidth(text)));

interface Layout {
	name: number;
	bar: number; // 0 => hidden
	detail: number; // 0 => hidden
}

/** Decide column widths for `width` cells. Order of sacrifice: detail, then bar, then the name shrinks. */
export function layoutFor(width: number, longestName: number): Layout {
	const fixed = 3 /* " ⣽ " */ + 1 + 4 /* " 35%" */ + 1 + 6; /* " 1.9s" */
	const name = Math.min(longestName, 22);
	const withBar = fixed + name + 1 + 12;
	const withDetail = withBar + 1 + 14;
	if (width >= withDetail + 6) return { name, bar: Math.min(24, 12 + (width - withDetail - 6)), detail: 14 };
	if (width >= withBar) return { name, bar: 12, detail: 0 };
	return { name: Math.max(6, Math.min(name, width - fixed)), bar: 0, detail: 0 };
}

export function renderJobs(jobs: readonly Job[], width: number, theme: Theme, frame = 0, now = Date.now()): string[] {
	const running = jobs.filter(j => j.state === "running").length;
	const queued = jobs.filter(j => j.state === "queued").length;
	const done = jobs.filter(j => j.state === "done").length;
	const failed = jobs.filter(j => j.state === "failed").length;
	const summary = [
		running ? theme.fg("warning", `${running} running`) : "",
		queued ? theme.fg("dim", `${queued} queued`) : "",
		done ? theme.fg("success", `${done} done`) : "",
		failed ? theme.fg("error", `${failed} failed`) : "",
	].filter(Boolean);

	const label = ` ${theme.bold(LABEL)} `;
	const hint = ` ${summary.join(theme.sep.dot)} `;
	const fill = Math.max(0, width - visibleWidth(label) - visibleWidth(hint));
	const lines = [
		truncateToWidth(
			theme.fg("accent", label) + theme.fg("borderMuted", theme.boxSharp.horizontal.repeat(fill)) + hint,
			width,
		),
	];

	const layout = layoutFor(width, Math.max(...jobs.map(j => visibleWidth(j.name)), 4));
	for (const job of jobs) {
		const color = STATE_COLOR[job.state];
		const pct = job.state === "done" ? 100 : job.total ? Math.floor((job.done / job.total) * 100) : undefined;
		const elapsed = job.startedAt ? formatDuration((job.endedAt ?? now) - job.startedAt) : "";
		const cols = [
			` ${marker(theme, job, frame)} ${theme.fg(job.state === "queued" ? "dim" : "text", pad(truncateToWidth(job.name, layout.name), layout.name))}`,
		];
		if (layout.bar) cols.push(bar(theme, job, layout.bar));
		cols.push(theme.fg(color, (pct === undefined ? "" : `${pct}%`).padStart(4)));
		if (layout.detail)
			cols.push(
				theme.fg(
					job.state === "failed" ? "error" : "dim",
					pad(truncateToWidth(job.note ?? "", layout.detail), layout.detail),
				),
			);
		cols.push(theme.fg("dim", elapsed.padStart(6)));
		lines.push(truncateToWidth(cols.join(" ").trimEnd(), width));
	}
	return lines;
}

// ---------------------------------------------------------------------------------------------------------------
// Tracker: owns state, the widget, and the (conditional) ticker
// ---------------------------------------------------------------------------------------------------------------
export interface JobHandle {
	/** Report progress. `total` is optional after the first call. */
	progress(done: number, total?: number, note?: string): void;
	succeed(note?: string): void;
	fail(error: unknown): void;
	cancel(): void;
}

export class JobTracker {
	#jobs: Job[] = [];
	#nextId = 1;
	#frame = 0;
	#tui: TUI | undefined;
	#ticker: ReturnType<ExtensionContext["setInterval"]> | undefined;
	#ctx: ExtensionContext | undefined;

	/** Bind to the session context (call from session_start). */
	attach(ctx: ExtensionContext): void {
		this.#ctx = ctx;
	}

	get jobs(): readonly Job[] {
		return this.#jobs;
	}

	start(name: string, total?: number): JobHandle {
		const job: Job = { id: this.#nextId++, name, state: "running", done: 0, total, startedAt: Date.now() };
		this.#jobs.push(job);
		this.#sync();
		const end = (state: JobState, note?: string) => {
			if (job.endedAt) return; // idempotent
			job.state = state;
			job.endedAt = Date.now();
			if (note !== undefined) job.note = note;
			this.#ctx?.setTimeout(() => this.#remove(job.id), state === "failed" ? RETAIN_FAILED_MS : RETAIN_DONE_MS);
			this.#sync();
		};
		return {
			progress: (done, t, note) => {
				if (job.endedAt) return;
				job.total = t ?? job.total;
				job.done = Math.max(0, job.total ? Math.min(done, job.total) : done);
				if (note !== undefined) job.note = note;
				this.#tui?.requestRender();
			},
			succeed: note => end("done", note),
			fail: error => end("failed", (error instanceof Error ? error.message : String(error)).split("\n", 1)[0]),
			cancel: () => end("cancelled"),
		};
	}

	/** Re-install the widget after the host wiped it (session switch). */
	resync(): void {
		this.#tui = undefined;
		this.#sync();
	}

	clearFinished(): void {
		this.#jobs = this.#jobs.filter(j => !j.endedAt);
		this.#sync();
	}

	dispose(): void {
		this.#stopTicker();
		this.#jobs = [];
		if (this.#ctx?.hasUI) this.#ctx.ui.setWidget(WIDGET_KEY, undefined);
		this.#tui = undefined;
	}

	#remove(id: number): void {
		this.#jobs = this.#jobs.filter(j => j.id !== id);
		this.#sync();
	}

	/** Reconcile widget + ticker with the job list. Cheap; call after every structural change. */
	#sync(): void {
		const ctx = this.#ctx;
		if (!ctx?.hasUI) return;
		if (this.#jobs.length === 0) {
			this.#stopTicker();
			ctx.ui.setWidget(WIDGET_KEY, undefined); // no jobs, no widget
			this.#tui = undefined;
			return;
		}
		if (!this.#tui) {
			ctx.ui.setWidget(
				WIDGET_KEY,
				(tui, theme): ExtensionUiComponent => {
					this.#tui = tui;
					return {
						render: (width: number) => renderJobs(this.#jobs, width, theme, this.#frame),
						invalidate: () => {},
						dispose: () => {
							this.#tui = undefined;
						},
					};
				},
				{ placement: "belowEditor" },
			);
		}
		const anyRunning = this.#jobs.some(j => j.state === "running");
		if (anyRunning && !this.#ticker) {
			this.#ticker = ctx.setInterval(() => {
				this.#frame++;
				this.#tui?.requestRender();
			}, TICK_MS);
		} else if (!anyRunning) {
			this.#stopTicker();
		}
		this.#tui?.requestRender();
	}

	#stopTicker(): void {
		if (this.#ticker) this.#ctx?.clearTimer(this.#ticker);
		this.#ticker = undefined;
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Extension entry: /jobs demo | clear | list
// ---------------------------------------------------------------------------------------------------------------
export default function jobTracker(pi: ExtensionAPI): void {
	pi.setLabel("Job Tracker");
	const tracker = new JobTracker();

	pi.on("session_start", (_e, ctx) => {
		if (ctx.agent.kind === "main") tracker.attach(ctx);
	});
	// /new and /resume wipe widgets; running jobs survive, so put the widget back.
	pi.on("session_switch", (_e, ctx) => {
		if (ctx.agent.kind === "main") {
			tracker.attach(ctx);
			tracker.resync();
		}
	});
	pi.on("session_shutdown", () => tracker.dispose());

	pi.registerCommand("jobs", {
		description: "Background jobs: demo | clear",
		getArgumentCompletions: prefix => {
			const hits = ["demo", "clear"].filter(s => s.startsWith(prefix.toLowerCase()));
			return hits.length ? hits.map(s => ({ value: s, label: s })) : null;
		},
		handler: async (args, ctx) => {
			const sub = args.trim() || "demo";
			if (sub === "clear") return tracker.clearFinished();
			if (sub !== "demo") return ctx.ui.notify("Usage: /jobs [demo|clear]", "error");
			tracker.attach(ctx);

			// How a real caller uses it: start() -> progress()* -> succeed()|fail().
			const simulate = (name: string, steps: number, everyMs: number, failAt?: number) => {
				const job = tracker.start(name, steps);
				let i = 0;
				const timer = ctx.setInterval(() => {
					i++;
					if (failAt && i === failAt) {
						ctx.clearTimer(timer);
						return job.fail(new Error("connection reset by peer"));
					}
					job.progress(i, steps, `${i}/${steps} items`);
					if (i >= steps) {
						ctx.clearTimer(timer);
						job.succeed("ok");
					}
				}, everyMs);
			};
			simulate("index repository", 20, 250);
			simulate("lint", 8, 400);
			simulate("deploy preview", 12, 300, 7);
		},
	});
}
