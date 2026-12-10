/**
 * Table result: aligned columns that shrink gracefully at any width (pi-tui `Table`), a dim header row,
 * status colouring, collapsed top-N + "N more" line, everything when expanded.
 *
 * Column rule of thumb (components/table.ts:fitWidths): only `overflow: "truncate"` columns shrink;
 * lower `priority` shrinks first (give the free-text name column 0 and the status column the highest);
 * right-align numbers.
 */
import type { ExtensionAPI, Theme } from "@oh-my-pi/pi-coding-agent";
import { Table, type TableCell, type TableColumn, visibleWidth } from "@oh-my-pi/pi-tui";
import { formatBytes, formatCount } from "@oh-my-pi/pi-tui/render";
import { detailsOf, errorCard, framed, header, moreLine, pendingCard, registerMergedTool, resultText } from "./_kit.ts";

interface Pkg {
	name: string;
	version: string;
	bytes: number;
	status: "ok" | "outdated" | "vulnerable";
}
interface DepsDetails {
	manifest: string;
	packages: Pkg[];
}
const isDepsDetails = (d: unknown): d is DepsDetails =>
	typeof d === "object" && d !== null && Array.isArray((d as DepsDetails).packages) && typeof (d as DepsDetails).manifest === "string";

const COLLAPSED_ROWS = 5;
const STATUS_COLOR = { ok: "success", outdated: "warning", vulnerable: "error" } as const;

/** Build the column spec from the data so short tables stay compact. */
function columnsFor(packages: Pkg[], theme: Theme): TableColumn[] {
	const widest = (pick: (p: Pkg) => string, min: number) => Math.max(min, ...packages.map(p => visibleWidth(pick(p))));
	return [
		{ width: widest(p => p.name, 7), minWidth: 8, align: "left", overflow: "truncate", priority: 0, style: t => theme.fg("accent", t) },
		{ width: widest(p => p.version, 7), minWidth: 5, align: "left", overflow: "truncate", priority: 1 },
		{ width: widest(p => formatBytes(p.bytes), 4), align: "right", overflow: "allow", priority: 1, style: t => theme.fg("muted", t) },
		{ width: 10, minWidth: 6, align: "left", overflow: "truncate", priority: 2 },
	];
}

function rowsFor(packages: Pkg[], theme: Theme): TableCell[][] {
	const head = ["package", "version", "size", "status"].map((text): TableCell => ({ text, style: t => theme.fg("dim", theme.bold(t)) }));
	return [
		head,
		...packages.map(p => [
			{ text: p.name },
			{ text: p.version },
			{ text: formatBytes(p.bytes) },
			{ text: p.status, style: (t: string) => theme.fg(STATUS_COLOR[p.status], t) },
		]),
	];
}

const DEMO: Pkg[] = [
	{ name: "@oh-my-pi/pi-tui", version: "18.12.2", bytes: 4_200_000, status: "ok" },
	{ name: "typescript", version: "5.9.3", bytes: 23_100_000, status: "ok" },
	{ name: "left-pad", version: "1.1.0", bytes: 4_100, status: "outdated" },
	{ name: "a-very-long-package-name-that-must-shrink", version: "0.0.1-beta.17", bytes: 880_000, status: "vulnerable" },
	{ name: "zod", version: "4.1.0", bytes: 1_900_000, status: "ok" },
	{ name: "lodash", version: "4.17.20", bytes: 1_400_000, status: "vulnerable" },
	{ name: "chalk", version: "5.4.1", bytes: 46_000, status: "ok" },
];

export default function (pi: ExtensionAPI) {
	const z = pi.zod;
	const parameters = z.object({ manifest: z.string().optional().describe("Manifest path (demo data ignores it)") });

	registerMergedTool(pi, {
		name: "deps_table",
		label: "Dependencies",
		description: "List project dependencies with version, size and audit status (demo data).",
		parameters,

		async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
			const manifest = params.manifest ?? "package.json";
			const text = DEMO.map(p => `${p.name}@${p.version} ${formatBytes(p.bytes)} ${p.status}`).join("\n");
			return { content: [{ type: "text", text }], details: { manifest, packages: DEMO } satisfies DepsDetails };
		},

		renderCall: (_args, _options, theme) => pendingCard(theme, "Dependencies", undefined, "reading manifest…"),

		renderResult(result, options, theme) {
			if (result.isError) return errorCard(theme, "Dependencies", undefined, resultText(result));
			const d = detailsOf(result, isDepsDetails);
			if (!d) return errorCard(theme, "Dependencies", undefined, resultText(result) || "No details");

			const bad = d.packages.filter(p => p.status !== "ok").length;
			const title = header(theme, {
				icon: bad > 0 ? "warning" : "success",
				title: "Dependencies",
				description: d.manifest,
				meta: [formatCount("package", d.packages.length), ...(bad ? [theme.fg("warning", `${bad} need attention`)] : [])],
			});

			// Sort once (worst first); collapsed shows the head of that order.
			const order = { vulnerable: 0, outdated: 1, ok: 2 } as const;
			const sorted = [...d.packages].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
			const shown = options.expanded ? sorted : sorted.slice(0, COLLAPSED_ROWS);
			const columns = columnsFor(d.packages, theme);
			// Content callback: receives the card's INNER width; the Table fits itself into it.
			const body = (width: number): string[] => {
				const table = new Table(rowsFor(shown, theme), columns, { gap: "  " });
				const more = moreLine(theme, options, sorted.length - shown.length, "package");
				return [...table.render(width), ...(more ? [more] : [])];
			};
			return framed(theme, bad > 0 ? "warning" : "success", title, [{ content: body }]);
		},
	});
}

export const previewFixtures = {
	deps_table: {
		args: {},
		result: { content: [{ type: "text", text: "..." }], details: { manifest: "package.json", packages: DEMO } },
	},
};
