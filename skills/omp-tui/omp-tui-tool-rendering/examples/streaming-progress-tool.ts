/**
 * Streaming progress: execute() calls onUpdate(...) -> renderResult(..., { isPartial: true }) runs for each frame.
 * Fixed-height live card (progress bar + last 3 log rows), full log when expanded, summary when done.
 *
 * Extension tools get NO animated spinnerFrame (options.spinnerFrame stays undefined, verified in
 * chat/tool-execution.ts:#updateSpinnerAnimation), so animate by putting a `tick` counter in details.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { renderProgressBar } from "@oh-my-pi/pi-tui/components/progress-bar";
import { formatDuration, truncateToWidth } from "@oh-my-pi/pi-tui/render";
import { detailsOf, errorCard, framed, header, moreLine, pendingCard, registerMergedTool, resultText } from "./_kit.ts";

interface JobDetails {
	total: number;
	done: number;
	current: string;
	log: string[];
	tick: number;
	elapsedMs: number;
	state: "running" | "done" | "cancelled";
}
const isJobDetails = (d: unknown): d is JobDetails =>
	typeof d === "object" && d !== null && typeof (d as JobDetails).total === "number" && Array.isArray((d as JobDetails).log);

const LIVE_LOG_ROWS = 3;
const MAX_LOG = 50; // details are persisted in the session file: keep them small
const sleep = (ms: number, signal?: AbortSignal) =>
	new Promise<void>(resolve => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
	});

export default function (pi: ExtensionAPI) {
	const z = pi.zod;
	const parameters = z.object({
		items: z.number().describe("How many demo items to process (1-200)"),
		delayMs: z.number().optional().describe("Delay per item in ms (default 150)"),
	});

	registerMergedTool(pi, {
		name: "batch_job",
		label: "Batch job",
		description: "Process N demo items while streaming progress to the transcript.",
		parameters,

		async execute(_toolCallId, params, signal, onUpdate, _ctx) {
			const total = Math.max(1, Math.min(200, Math.floor(params.items)));
			const started = Date.now();
			const log: string[] = [];
			let tick = 0;
			const frame = (done: number, state: JobDetails["state"]): JobDetails => ({
				total,
				done,
				current: done < total ? `item-${done + 1}` : "",
				log: log.slice(-MAX_LOG),
				tick: tick++,
				elapsedMs: Date.now() - started,
				state,
			});
			let done = 0;
			for (; done < total; done++) {
				if (signal?.aborted) break;
				// content is required on every frame (it is what the LLM sees for a settled call).
				onUpdate?.({ content: [{ type: "text", text: `${done}/${total}` }], details: frame(done, "running") });
				await sleep(params.delayMs ?? 150, signal);
				log.push(`processed item-${done + 1}`);
			}
			const state = done < total ? "cancelled" : "done";
			return { content: [{ type: "text", text: `${state}: ${done}/${total} items` }], details: frame(done, state) };
		},

		renderCall(args, _options, theme) {
			return pendingCard(theme, "Batch job", args.items ? `${args.items} items` : undefined, "starting…");
		},

		renderResult(result, options, theme, args) {
			if (result.isError) return errorCard(theme, "Batch job", undefined, resultText(result));
			const d = detailsOf(result, isJobDetails);
			// Early/partial frames before the first details, or foreign details: stay quiet and tiny.
			if (!d) return pendingCard(theme, "Batch job", args ? `${args.items} items` : undefined, resultText(result) || "starting…");

			const running = options.isPartial && d.state === "running";
			const glyph = theme.spinnerFrames[(options.spinnerFrame ?? d.tick) % theme.spinnerFrames.length] ?? "";
			const title = header(theme, {
				...(running ? { iconOverride: theme.fg("accent", glyph) } : { icon: d.state === "done" ? "success" : "warning" }),
				title: "Batch job",
				description: running ? d.current || "…" : `${d.done}/${d.total} items`,
				meta: [formatDuration(d.elapsedMs)],
			});

			const body = (width: number): string[] => {
				const bar = renderProgressBar(d.done / d.total, Math.max(8, Math.min(40, width - 8)), {
					style: {
						filled: theme.symbol("progress.filled"),
						empty: theme.symbol("progress.empty"),
						styleFilled: t => theme.fg(d.state === "cancelled" ? "warning" : "accent", t),
						styleEmpty: t => theme.fg("dim", t),
					},
					showPercentage: true,
				});
				const rows = options.expanded ? d.log : d.log.slice(-LIVE_LOG_ROWS);
				const shown = rows.map(line => truncateToWidth(theme.fg("toolOutput", line), width));
				// Keep a constant height while running so the live card does not jitter as rows arrive.
				while (running && !options.expanded && shown.length < LIVE_LOG_ROWS) shown.push("");
				const more = running ? "" : moreLine(theme, options, d.log.length - rows.length, "line");
				return [bar, ...shown, ...(more ? [more] : [])];
			};
			return framed(theme, running ? "running" : d.state === "done" ? "success" : "warning", title, [{ content: body }]);
		},
	});
}

const frameAt = (done: number, state: JobDetails["state"] = "running"): { content: { type: "text"; text: string }[]; details: JobDetails } => ({
	content: [{ type: "text", text: `${done}/12` }],
	details: {
		total: 12,
		done,
		current: `item-${done + 1}`,
		log: Array.from({ length: done }, (_, i) => `processed item-${i + 1}`),
		tick: done,
		elapsedMs: done * 150,
		state,
	},
});

export const previewFixtures = {
	batch_job: {
		args: { items: 12 },
		partials: [frameAt(0), frameAt(5), frameAt(9)],
		result: frameAt(12, "done"),
		error: { content: [{ type: "text", text: "Error: worker pool crashed" }], details: {}, isError: true },
	},
};
