/**
 * TEMPLATE tool-renderer: an LLM tool with a polished renderCall / renderResult (streaming progress, collapsed vs expanded,
 * error state, expand hint) plus a custom-message renderer that reuses the same lines.
 * Pattern from: worktrunk-extension (src/render.ts renderWorktrunkCall/Result) + omp built-in tools (pi-tui chat/tool-execution.ts,
 * render/render-utils.ts for the badge / expand-hint conventions).
 *
 * USE FOR  any registerTool() whose output deserves better than raw text in the transcript.
 * COPY     cp tool-renderer.ts <project>/src/extension.ts   (try it: omp -e ./tool-renderer.ts, ask the agent to call acme_scan, or /scan TODO)
 * CHANGE   1) TOOL name/label/description/params  2) execute() body  3) the Details type  4) callLines()/resultLines()
 * KEEP     the HOST draws the card: it pads 1 col and tints the background (pending/success/error). Return plain rows only:
 *          NO borders, NO background, NO outer padding. Title bold in "toolTitle"; state glyph from theme.status.*; one-line call;
 *          collapsed = summary + 3 rows + "[Ctrl+O: Expand]"; expanded = everything; errors = one error row, never a stack.
 *          Put everything the renderer needs in `details` (it is what survives in the session); `content` is for the model.
 * RULES    renderCall runs while args STREAM in: every field may be undefined. options = { expanded, isPartial, spinnerFrame? }.
 *          A throwing renderer is caught and replaced by raw text, so guard instead of relying on that. Truncate every row.
 * Verified against @oh-my-pi/pi-tui 18.12.2 (ToolDefinition.renderCall(args, options, theme) / renderResult(result, options, theme, args)).
 */
import type { Static } from "@oh-my-pi/pi-ai";
import type { ExtensionAPI, Theme } from "@oh-my-pi/pi-coding-agent";
import { editorKey } from "@oh-my-pi/pi-coding-agent";
import type { Component } from "@oh-my-pi/pi-tui";
import { truncateToWidth } from "@oh-my-pi/pi-tui";
import { formatDuration } from "@oh-my-pi/pi-utils";

const TOOL = "acme_scan";
const MAX_FILES = 400;
const COLLAPSED_ROWS = 3;
const EXPANDED_ROWS = 40;

// ---------------------------------------------------------------------------------------------------------------
// Details: the renderer's whole input. Keep it JSON-serialisable and small.
// ---------------------------------------------------------------------------------------------------------------
export interface Match {
	file: string;
	line: number;
	text: string;
}
export interface ScanDetails {
	pattern: string;
	scanned: number;
	matches: Match[];
	ms: number;
	done: boolean;
	truncated?: boolean;
}

// ---------------------------------------------------------------------------------------------------------------
// Pure row builders (unit-testable; no TUI needed). Return UNTRUNCATED rows; LinesComponent truncates per width.
// ---------------------------------------------------------------------------------------------------------------
export function callLines(args: { pattern?: string; path?: string } | undefined, theme: Theme): string[] {
	const title = theme.fg("toolTitle", theme.bold("Scan"));
	const pattern = args?.pattern ? ` ${theme.fg("accent", args.pattern)}` : theme.fg("dim", " …"); // args are still streaming
	const where = args?.path ? theme.fg("dim", ` in ${args.path}`) : "";
	return [`${title}${pattern}${where}`];
}

export interface RenderOptions {
	expanded: boolean;
	isPartial: boolean;
	spinnerFrame?: number;
}

export function resultLines(
	result: { details?: ScanDetails; isError?: boolean; content?: { type: string; text?: string }[] },
	options: RenderOptions,
	theme: Theme,
): string[] {
	const d = result.details;

	if (result.isError || !d) {
		const text = result.content?.find(c => c.type === "text")?.text ?? "failed";
		return [`${theme.fg("error", theme.status.error)} ${theme.fg("error", text.split("\n", 1)[0] ?? "failed")}`]; // one row, no stack
	}

	if (options.isPartial || !d.done) {
		const frames = theme.getSpinnerFrames();
		const frame = frames[(options.spinnerFrame ?? 0) % frames.length];
		return [
			`${theme.fg("warning", frame)} ${theme.fg("muted", "scanning…")}${theme.fg("text", ` ${d.scanned} files`)}${theme.sep.dot}${theme.fg(d.matches.length ? "success" : "dim", `${d.matches.length} matches`)}`,
		];
	}

	const ok = d.matches.length > 0;
	const summary = [
		ok
			? theme.fg("success", `${d.matches.length} match${d.matches.length === 1 ? "" : "es"}`)
			: theme.fg("dim", "no matches"),
		theme.fg("muted", `${d.scanned} files`),
		theme.fg("dim", formatDuration(d.ms)),
	];
	const lines = [
		`${ok ? theme.fg("success", theme.status.success) : theme.fg("muted", theme.status.info)} ${summary.join(theme.sep.dot)}`,
	];

	const limit = options.expanded ? EXPANDED_ROWS : COLLAPSED_ROWS;
	for (const m of d.matches.slice(0, limit)) {
		lines.push(`  ${theme.fg("muted", m.file)}${theme.fg("dim", `:${m.line}`)}  ${theme.fg("text", m.text.trim())}`);
	}
	const hidden = d.matches.length - Math.min(d.matches.length, limit);
	if (hidden > 0) {
		const hint = options.expanded
			? ""
			: ` ${theme.fg("dim", `${theme.format.bracketLeft}${editorKey("app.tools.expand") || "Ctrl+O"}: Expand${theme.format.bracketRight}`)}`;
		lines.push(`  ${theme.fg("dim", `… +${hidden} more`)}${hint}`);
	}
	if (d.truncated) lines.push(`  ${theme.fg("warning", `stopped after ${MAX_FILES} files`)}`);
	return lines;
}

/** Rows -> Component. Truncates (never wraps) so a narrow terminal cuts the tail, not the layout. */
class Rows implements Component {
	constructor(private readonly build: () => string[]) {}
	render(width: number): string[] {
		return this.build().map(l => truncateToWidth(l, width));
	}
	invalidate(): void {}
}

// ---------------------------------------------------------------------------------------------------------------
// The actual work: replace. Streams partial details through onUpdate so renderResult(isPartial) has something to show.
// ---------------------------------------------------------------------------------------------------------------
async function scan(
	cwd: string,
	pattern: string,
	limit: number,
	signal: AbortSignal | undefined,
	onProgress: (d: ScanDetails) => void,
): Promise<ScanDetails> {
	const started = Date.now();
	const re = new RegExp(pattern, "i");
	const d: ScanDetails = { pattern, scanned: 0, matches: [], ms: 0, done: false };
	for await (const file of new Bun.Glob("**/*.{ts,tsx,md}").scan({ cwd, onlyFiles: true })) {
		if (signal?.aborted) break;
		if (file.includes("node_modules")) continue;
		if (d.scanned >= MAX_FILES) {
			d.truncated = true;
			break;
		}
		d.scanned++;
		const text = await Bun.file(`${cwd}/${file}`).text();
		const rows = text.split("\n");
		for (let i = 0; i < rows.length && d.matches.length < limit; i++) {
			if (re.test(rows[i])) d.matches.push({ file, line: i + 1, text: rows[i].slice(0, 200) });
		}
		if (d.scanned % 25 === 0) {
			d.ms = Date.now() - started;
			onProgress({ ...d, matches: [...d.matches] });
		}
	}
	d.ms = Date.now() - started;
	d.done = true;
	return d;
}

// ---------------------------------------------------------------------------------------------------------------
// Extension entry
// ---------------------------------------------------------------------------------------------------------------
export default function toolRenderer(pi: ExtensionAPI): void {
	pi.setLabel("Scan Tool");
	const z = pi.zod;
	const params = z.object({
		pattern: z.string().describe("Case-insensitive regular expression to look for"),
		path: z.string().optional().describe("Directory to scan, relative to the project (default: .)"),
		limit: z.number().int().min(1).max(200).optional().describe("Maximum matches to return (default 50)"),
	});

	pi.registerTool({
		name: TOOL,
		label: "Scan",
		description: "Scan .ts/.tsx/.md files for a regular expression and return file:line matches.",
		parameters: params,
		approval: "read",
		loadMode: "discoverable",

		async execute(_toolCallId, args: Static<typeof params>, signal, onUpdate, ctx) {
			try {
				const cwd = args.path ? `${ctx.cwd}/${args.path}` : ctx.cwd;
				const details = await scan(cwd, args.pattern, args.limit ?? 50, signal, partial => {
					onUpdate?.({
						content: [{ type: "text", text: `scanning… ${partial.scanned} files` }],
						details: partial,
					});
				});
				const text = details.matches.length
					? details.matches.map(m => `${m.file}:${m.line}: ${m.text.trim()}`).join("\n")
					: "No matches.";
				return { content: [{ type: "text", text }], details };
			} catch (error) {
				// Return failures as results (isError) so the model sees them and the renderer shows ONE tidy row.
				return {
					content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
					isError: true,
				};
			}
		},

		renderCall: (args, _options, theme) => new Rows(() => callLines(args, theme)),
		renderResult: (result, options, theme) =>
			new Rows(() => resultLines(result as Parameters<typeof resultLines>[0], options, theme)),
	});

	// A custom message (pi.sendMessage) rendered with the SAME row builder: consistent look in command output and tool output.
	pi.registerMessageRenderer<ScanDetails>("acme-scan", (message, options, theme) => {
		if (!message.details) return undefined; // undefined => host default rendering
		const details = message.details;
		return new Rows(() => resultLines({ details }, { expanded: options.expanded, isPartial: false }, theme));
	});

	pi.registerCommand("scan", {
		description: "Scan the project for a pattern and post the result to the transcript",
		handler: async (args, ctx) => {
			const pattern = args.trim();
			if (!pattern) return ctx.ui.notify("Usage: /scan <regex>", "error");
			const details = await scan(ctx.cwd, pattern, 50, undefined, () => {});
			pi.sendMessage(
				{
					customType: "acme-scan",
					content: `Scan ${pattern}: ${details.matches.length} matches`,
					display: true,
					details,
				},
				{ triggerTurn: false },
			);
		},
	});
}
