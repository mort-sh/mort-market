/**
 * Tool with a polished call/result pair: collapsed one-screen summary, expanded full detail,
 * error card, pending card. Pattern: native "framed card + mergeCallAndResult" (see bash/edit).
 *
 *   omp -e examples/lint-report-tool.ts          # then ask the model to call lint_report
 *   bun scripts/preview-tool-render.ts examples/lint-report-tool.ts
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { formatCount, getTreeBranch, getTreeContinuePrefix, previewLine, truncateToWidth } from "@oh-my-pi/pi-tui/render";
import { detailsOf, errorCard, framed, header, moreLine, pendingCard, registerMergedTool, resultText, str } from "./_kit.ts";

type Severity = "error" | "warning" | "info";
interface Finding {
	file: string;
	line: number;
	rule: string;
	severity: Severity;
	message: string;
}
interface LintDetails {
	path: string;
	findings: Finding[];
}

const isLintDetails = (d: unknown): d is LintDetails =>
	typeof d === "object" && d !== null && typeof (d as LintDetails).path === "string" && Array.isArray((d as LintDetails).findings);

const SAMPLE: Finding[] = [
	{ file: "src/app.ts", line: 12, rule: "no-unused-vars", severity: "warning", message: "'tmp' is assigned a value but never used" },
	{ file: "src/app.ts", line: 40, rule: "eqeqeq", severity: "error", message: "Expected '===' and instead saw '=='" },
	{ file: "src/app.ts", line: 88, rule: "no-console", severity: "info", message: "Unexpected console statement" },
	{ file: "src/net/client.ts", line: 7, rule: "no-floating-promises", severity: "error", message: "Promises must be awaited, end with a call to .catch, or be returned" },
	{ file: "src/net/client.ts", line: 51, rule: "prefer-const", severity: "warning", message: "'delay' is never reassigned. Use 'const' instead" },
	{ file: "src/net/client.ts", line: 90, rule: "no-console", severity: "info", message: "Unexpected console statement" },
	{ file: "src/util/strings.ts", line: 3, rule: "no-unused-vars", severity: "warning", message: "'join' is defined but never used" },
	{ file: "src/util/strings.ts", line: 19, rule: "max-len", severity: "info", message: "This line has a length of 143. Maximum allowed is 100 and this message is long on purpose to show truncation" },
	{ file: "src/util/strings.ts", line: 27, rule: "no-shadow", severity: "warning", message: "'name' is already declared in the upper scope" },
];

const SEVERITY_COLOR = { error: "error", warning: "warning", info: "muted" } as const;
const COLLAPSED_ROWS = 4;

export default function (pi: ExtensionAPI) {
	const z = pi.zod;
	// Declare the schema as a const: an inline `z.object(...)` inside the registerTool literal
	// loses inference and `params` / `args` collapse to `unknown`.
	const parameters = z.object({
		path: z.string().describe("Directory or file prefix to report on"),
		minSeverity: z.enum(["info", "warning", "error"]).optional(),
	});

	registerMergedTool(
		pi,
		{
			name: "lint_report",
			label: "Lint",
			description: "Report lint findings under a path (demo data). Returns a summary plus the findings.",
			parameters,

			async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
				const rank = { info: 0, warning: 1, error: 2 } as const;
				const min = rank[params.minSeverity ?? "info"];
				const findings = SAMPLE.filter(f => f.file.startsWith(params.path) && rank[f.severity] >= min);
				if (findings.length === 0 && !SAMPLE.some(f => f.file.startsWith(params.path))) {
					// Non-throwing failure: details stay yours, isError flips the card red.
					return { content: [{ type: "text", text: `No files match "${params.path}"` }], details: { path: params.path, findings: [] }, isError: true };
				}
				const text = findings.map(f => `${f.file}:${f.line} ${f.severity} ${f.rule}: ${f.message}`).join("\n") || "clean";
				return { content: [{ type: "text", text }], details: { path: params.path, findings } satisfies LintDetails };
			},

			// Pending / streaming-args phase. Args may be incomplete: every field can be undefined.
			renderCall(args, _options, theme) {
				return pendingCard(theme, "Lint", str(args.path) || undefined);
			},

			renderResult(result, options, theme, args) {
				const path = str(args?.path);
				// execute() threw => details is `{}` and isError is set: show the thrown message.
				if (result.isError) return errorCard(theme, "Lint", path || undefined, resultText(result));

				const details = detailsOf(result, isLintDetails);
				if (!details) return errorCard(theme, "Lint", path || undefined, resultText(result) || "No details");

				const { findings } = details;
				const count = (s: Severity) => findings.filter(f => f.severity === s).length;
				const meta = [
					formatCount("finding", findings.length),
					count("error") ? theme.fg("error", formatCount("error", count("error"))) : "",
					count("warning") ? theme.fg("warning", formatCount("warning", count("warning"))) : "",
				].filter(Boolean);
				const title = header(theme, {
					icon: findings.length === 0 ? "success" : "warning",
					title: "Lint",
					description: details.path,
					meta,
				});

				if (findings.length === 0) return framed(theme, "success", title, [{ content: [theme.fg("dim", "No findings")] }]);

				const shown = options.expanded ? findings : findings.slice(0, COLLAPSED_ROWS);
				// Section content may be a width callback: truncate every row to the card's inner width.
				const body = (width: number): string[] => {
					const rows = shown.map((f, i) => {
						const last = i === shown.length - 1 && options.expanded;
						const branch = theme.fg("dim", `${getTreeBranch(last, theme)} `);
						const loc = theme.fg("accent", `${f.file}:${f.line}`);
						const sev = theme.fg(SEVERITY_COLOR[f.severity], f.severity.padEnd(7));
						const head = `${branch}${sev} ${loc} ${theme.fg("dim", f.rule)}`;
						const lines = [truncateToWidth(head, width)];
						if (options.expanded) {
							const cont = theme.fg("dim", getTreeContinuePrefix(last, theme));
							lines.push(truncateToWidth(`${cont}${theme.fg("toolOutput", previewLine(f.message, 400))}`, width));
						}
						return lines;
					});
					const more = moreLine(theme, options, findings.length - shown.length, "finding");
					return [...rows.flat(), ...(more ? [more] : [])];
				};
				return framed(theme, count("error") > 0 ? "error" : "warning", title, [{ content: body }], count("error") > 0 ? "error" : "borderMuted");
			},
		},
	);
}

/** Fixtures for `bun scripts/preview-tool-render.ts` (ignored by omp itself). */
export const previewFixtures = {
	lint_report: {
		args: { path: "src" },
		partialArgs: [{ path: "s" }],
		result: { content: [{ type: "text", text: "..." }], details: { path: "src", findings: SAMPLE } },
		error: { content: [{ type: "text", text: "No files match \"nope\"" }], details: {}, isError: true },
	},
};
