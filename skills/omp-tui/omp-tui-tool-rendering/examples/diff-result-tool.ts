/**
 * Diff result: header with +added / -removed / hunks, syntax-aware coloured diff body (`renderDiff`),
 * collapsed by hunk budget (`truncateDiffByHunk`), full when expanded.
 *
 * renderDiff() expects omp's COMPACT diff text, not unified diff:
 *   "+12|added"   "-12|removed"   " 12|context"   "" (empty row) between hunks
 * Removed/context rows carry the old line number, added rows the new one (chrome/diff.ts:parseDiffLine).
 * `toCompactDiff` below produces it from two strings; convert `git diff` output the same way.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { renderDiff } from "@oh-my-pi/pi-tui/chrome/diff";
import { clipCollapsed, formatDiffStats, getDiffStats, PREVIEW_LIMITS, truncateDiffByHunk } from "@oh-my-pi/pi-tui/render";
import { detailsOf, errorCard, framed, header, moreLine, pendingCard, registerMergedTool, resultText, str } from "./_kit.ts";

type Op = { t: "="; a: number } | { t: "-"; a: number } | { t: "+"; b: number };

/** Minimal LCS line diff -> compact diff text with `context` unchanged rows around each hunk. */
export function toCompactDiff(before: string, after: string, context = 2): string {
	const a = before.split("\n");
	const b = after.split("\n");
	if (a.length * b.length > 4_000_000) throw new Error("inputs too large to diff in the renderer demo");
	const lcs: Uint32Array[] = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
	const ops: Op[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length || j < b.length) {
		if (i < a.length && j < b.length && a[i] === b[j]) ops.push({ t: "=", a: i++ }), j++;
		else if (i < a.length && (j === b.length || lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) ops.push({ t: "-", a: i++ }); // removals first, like git
		else ops.push({ t: "+", b: j++ });
	}
	const keep = new Set<number>();
	ops.forEach((op, index) => {
		if (op.t === "=") return;
		for (let k = Math.max(0, index - context); k <= Math.min(ops.length - 1, index + context); k++) keep.add(k);
	});
	const rows: string[] = [];
	let last = -2;
	ops.forEach((op, index) => {
		if (!keep.has(index)) return;
		if (last !== -2 && index !== last + 1) rows.push(""); // blank row = gap between hunks
		last = index;
		if (op.t === "+") rows.push(`+${String(op.b + 1).padStart(3)}|${b[op.b]}`);
		else rows.push(`${op.t === "-" ? "-" : " "}${String(op.a + 1).padStart(3)}|${a[op.a]}`);
	});
	return rows.join("\n");
}

interface DiffDetails {
	path: string;
	diff: string;
}
const isDiffDetails = (d: unknown): d is DiffDetails =>
	typeof d === "object" && d !== null && typeof (d as DiffDetails).path === "string" && typeof (d as DiffDetails).diff === "string";

export default function (pi: ExtensionAPI) {
	const z = pi.zod;
	const parameters = z.object({
		path: z.string().describe("Label / file name (used for syntax highlighting)"),
		before: z.string(),
		after: z.string(),
	});

	registerMergedTool(pi, {
		name: "text_diff",
		label: "Diff",
		description: "Show a diff between two text snippets.",
		parameters,

		async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
			const diff = toCompactDiff(params.before, params.after);
			return {
				content: [{ type: "text", text: diff || "no differences" }],
				details: { path: params.path, diff } satisfies DiffDetails,
			};
		},

		renderCall: (args, _options, theme) => pendingCard(theme, "Diff", str(args.path) || undefined, "diffing…"),

		renderResult(result, options, theme, args) {
			if (result.isError) return errorCard(theme, "Diff", str(args?.path) || undefined, resultText(result));
			const d = detailsOf(result, isDiffDetails);
			if (!d) return errorCard(theme, "Diff", undefined, resultText(result) || "No details");

			const stats = getDiffStats(d.diff);
			const title =
				header(theme, { icon: "success", title: "Diff", description: d.path }) +
				(stats.added + stats.removed > 0 ? ` ${formatDiffStats(stats.added, stats.removed, stats.hunks, theme)}` : "");
			if (!d.diff.trim()) return framed(theme, "success", title, [{ content: [theme.fg("dim", "No differences")] }]);

			const body = (width: number): string[] => {
				const { text, hiddenHunks, hiddenLines } = options.expanded
					? { text: d.diff, hiddenHunks: 0, hiddenLines: 0 }
					: truncateDiffByHunk(d.diff, PREVIEW_LIMITS.DIFF_COLLAPSED_HUNKS, PREVIEW_LIMITS.DIFF_COLLAPSED_LINES);
				const rows = renderDiff(text, { filePath: d.path, theme }).split("\n");
				// Collapsed rows are clipped to one line each; expanded rows stay whole and the frame wraps them.
				const out = rows.map(row => clipCollapsed(row, width, options.expanded));
				const hidden = hiddenHunks + hiddenLines;
				const more = moreLine(theme, options, hidden, hiddenHunks ? "hunk/line" : "line");
				return [...out, ...(more ? [more] : [])];
			};
			return framed(theme, "success", title, [{ content: body }], "borderMuted");
		},
	});
}

const BEFORE = Array.from({ length: 30 }, (_, i) => `const value${i} = ${i};`).join("\n");
const AFTER = BEFORE.replace("value3 = 3", "value3 = 33").replace("const value20 = 20;", "const value20 = compute(20);\nconst extra = true;").replace("const value27 = 27;\n", "");

export const previewFixtures = {
	text_diff: {
		args: { path: "demo.ts", before: "", after: "" },
		partialArgs: [{ path: "demo" }],
		result: { content: [{ type: "text", text: "..." }], details: { path: "demo.ts", diff: toCompactDiff(BEFORE, AFTER) } },
	},
};
