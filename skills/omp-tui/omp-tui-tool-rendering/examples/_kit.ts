/**
 * Shared helpers for the omp-tui-tool-rendering examples. Copy this file next to your extension.
 * Everything here is a thin wrapper over verified pi-tui / pi-coding-agent exports.
 */
import type { TSchema } from "@oh-my-pi/pi-ai";
import type { ExtensionAPI, Theme, ThemeColor, ToolDefinition, ToolRenderResultOptions } from "@oh-my-pi/pi-coding-agent";
import type { Component } from "@oh-my-pi/pi-tui";
import {
	formatExpandHint,
	framedToolCard,
	renderStatusLine,
	type StatusLineOptions,
	type ToolCardPhase,
	type ToolCardSection,
	truncateToWidth,
} from "@oh-my-pi/pi-tui/render";

/** Minimal result shape renderers receive (AgentToolResult plus the isError flag the host forwards). */
export interface RenderableResult {
	content: Array<{ type: string; text?: string }>;
	details?: unknown;
	isError?: boolean;
}

/**
 * Register a tool with `mergeCallAndResult: true`.
 * The flag is honoured at runtime (extensions/wrapper.ts proxies every own key of the
 * definition, chat/tool-execution.ts:1457) but is missing from the ToolDefinition type. With it,
 * the call card disappears as soon as ANY result (even a partial one) exists, so renderResult must
 * draw the full card including the header. This is what every native tool does.
 */
export function registerMergedTool<P extends TSchema, D>(pi: Pick<ExtensionAPI, "registerTool">, def: ToolDefinition<P, D>): void {
	pi.registerTool(Object.assign(def, { mergeCallAndResult: true as const }));
}

/** First text block of a result, or "". */
export function resultText(result: RenderableResult): string {
	return result.content.find(block => block.type === "text")?.text ?? "";
}

/**
 * `details` is NOT guaranteed to be your type: a thrown execute() yields `{}`, aborted or
 * skipped calls yield synthetic details, and old sessions replay older shapes. Always guard.
 */
export function detailsOf<T>(result: RenderableResult, guard: (details: unknown) => details is T): T | undefined {
	return guard(result.details) ? result.details : undefined;
}

/** Status header used by every native tool: `<icon> <Title>: <description> <dim meta · meta>`. */
export function header(theme: Theme, status: StatusLineOptions): string {
	return renderStatusLine({ titleColor: "toolTitle", ...status }, theme);
}

/** Framed card (rounded border, state-coloured) — the look of bash/edit. Builder runs on every render(width). */
export function framed(
	theme: Theme,
	phase: ToolCardPhase,
	headerLine: string,
	sections: ToolCardSection[],
	borderColor?: ThemeColor,
): Component {
	return framedToolCard(theme, () => ({ header: headerLine, phase, sections, borderColor }));
}

/** Pending card shown by renderCall while args stream / the tool has not produced output yet. */
export function pendingCard(theme: Theme, title: string, description: string | undefined, note = "running…"): Component {
	return framed(theme, "pending", header(theme, { icon: "pending", title, description }), [
		{ content: [theme.fg("dim", note)] },
	]);
}

/** Error card: red frame, first line of the message, rest dimmed. */
export function errorCard(theme: Theme, title: string, description: string | undefined, message: string): Component {
	const [first = "Unknown error", ...rest] = message.replace(/^Error:\s*/, "").split("\n");
	return framed(
		theme,
		"error",
		header(theme, { icon: "error", title, description }),
		[{ content: [theme.fg("error", first), ...rest.slice(0, 8).map(line => theme.fg("dim", line))] }],
		"error",
	);
}

/** `… 7 more findings [Ctrl+O: Expand]`, or "" when nothing is hidden / already expanded. */
export function moreLine(theme: Theme, options: Pick<ToolRenderResultOptions, "expanded">, hidden: number, noun: string): string {
	if (options.expanded || hidden <= 0) return "";
	return `${theme.fg("dim", `… ${hidden} more ${noun}${hidden === 1 ? "" : "s"}`)} ${formatExpandHint(theme, false, true)}`;
}

/** Arg values arrive partially while the model streams them: coerce defensively. */
export function str(value: unknown, fallback = ""): string {
	return typeof value === "string" ? value : fallback;
}

/** One-line clip that never exceeds `width` columns. */
export function clip(text: string, width: number): string {
	return truncateToWidth(text.replace(/\s+/g, " "), width);
}
