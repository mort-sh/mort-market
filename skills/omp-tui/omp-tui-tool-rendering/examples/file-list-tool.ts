/**
 * The minimal style: NO mergeCallAndResult, NO frame. The host wraps both components in its
 * state-tinted padded Box (pending/success/error background), so you only return plain Text/lines:
 *   renderCall   -> the header line (`⏳ Files: src`)
 *   renderResult -> the body only (a tree list / one-line summary / error line)
 * Use `new Text(str, 0, 0)`: the Box already pads by 1 cell, extra padding double-indents.
 * Limitation: renderCall cannot see the result, so its icon can never turn red; errors are shown by the body line.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { Text } from "@oh-my-pi/pi-tui";
import {
	createCachedComponent,
	type FileEntry,
	formatEmptyMessage,
	formatErrorMessage,
	formatExpandHint,
	renderFileList,
	renderStatusLine,
	truncateToWidth,
} from "@oh-my-pi/pi-tui/render";
import { detailsOf, resultText, str } from "./_kit.ts";

interface ListDetails {
	dir: string;
	files: FileEntry[];
}
const isListDetails = (d: unknown): d is ListDetails =>
	typeof d === "object" && d !== null && Array.isArray((d as ListDetails).files);

const DEMO: FileEntry[] = [
	{ path: "src/", isDirectory: true },
	{ path: "src/index.ts", meta: "1.2KB" },
	{ path: "src/render.ts", meta: "8.9KB" },
	{ path: "src/ui/overlay.ts", meta: "3.1KB" },
	{ path: "package.json", meta: "812B" },
	{ path: "README.md", meta: "2.0KB" },
	{ path: "tsconfig.json", meta: "401B" },
	{ path: "bun.lock", meta: "120KB" },
	{ path: "LICENSE", meta: "1.1KB" },
	{ path: "CHANGELOG.md", meta: "14KB" },
];

export default function (pi: ExtensionAPI) {
	const z = pi.zod;
	const parameters = z.object({ dir: z.string().describe("Directory to list") });

	pi.registerTool({
		name: "list_files",
		label: "Files",
		description: "List files in a directory (demo data).",
		parameters,

		async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
			if (params.dir.includes("..")) throw new Error("path escapes the workspace"); // thrown => details === {}
			return {
				content: [{ type: "text", text: DEMO.map(f => f.path).join("\n") }],
				details: { dir: params.dir, files: DEMO } satisfies ListDetails,
			};
		},

		renderCall(args, options, theme) {
			// Re-run on every state change: after completion isPartial is false, so the icon flips to success.
			return new Text(
				renderStatusLine(
					{ icon: options.isPartial ? "pending" : "success", title: "Files", titleColor: "toolTitle", description: str(args.dir) || undefined },
					theme,
				),
				0,
				0,
			);
		},

		renderResult(result, options, theme) {
			if (result.isError) return new Text(formatErrorMessage(resultText(result), theme), 0, 0);
			const details = detailsOf(result, isListDetails);
			if (!details) return new Text(theme.fg("toolOutput", resultText(result)), 0, 0);
			if (details.files.length === 0) return new Text(formatEmptyMessage("No files", theme), 0, 0);

			// createCachedComponent: re-computes only when width or expanded changes, and returns the SAME
			// array reference while nothing changed (the render contract). paddingX is applied for you.
			return createCachedComponent(
				() => options.expanded,
				(width, expanded) => {
					const lines = renderFileList({ files: details.files, expanded, maxCollapsed: 5, showIcons: true }, theme);
					const hint = expanded || details.files.length <= 5 ? [] : [formatExpandHint(theme, expanded, true)];
					return [...lines, ...hint].map(line => truncateToWidth(line, width));
				},
				{ paddingX: 0 },
			);
		},
	});
}

export const previewFixtures = {
	list_files: {
		args: { dir: "." },
		result: { content: [{ type: "text", text: "..." }], details: { dir: ".", files: DEMO } },
		error: { content: [{ type: "text", text: "path escapes the workspace" }], details: {}, isError: true },
	},
};
