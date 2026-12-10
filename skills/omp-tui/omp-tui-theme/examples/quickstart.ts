/** The SKILL.md quick start, as a file so it stays typechecked. */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { type Component, type Theme, truncateToWidth } from "@oh-my-pi/pi-tui";
import { alignColumns } from "./columns";
import { paintFor } from "./paint";
import { titledRule } from "./rules";

function renderLines(rows: string[][], width: number, theme?: Theme): string[] {
	const paint = paintFor(theme); // theme undefined => plain ASCII, zero escapes
	return [
		titledRule(paint, width, { title: "my-ext", hint: `${rows.length} items` }),
		...alignColumns(
			rows.map(r => [paint.badge("success"), paint.fg("text", r[0]!), paint.fg("dim", r[1]!)]),
			{ width },
		),
	].map(l => truncateToWidth(l, width)); // belt and braces: never wider than the terminal
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("my-ext", {
		handler: async (_args, ctx) => {
			const widget: Component = { render: w => renderLines([["a", "x"]], w, ctx.ui.theme), invalidate() {} }; // live theme
			ctx.ui.setWidget("my-ext", () => widget);
			ctx.ui.notify(renderLines([["a", "x"]], 72).join("\n")); // theme-less
		},
	});
}
