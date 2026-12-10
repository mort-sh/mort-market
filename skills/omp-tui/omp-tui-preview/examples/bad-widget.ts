/**
 * DELIBERATELY BROKEN widget: every line below trips a preview/lint check. Use it to see what
 * failures look like:
 *   bun scripts/preview.ts examples/bad-widget.ts --widths 60,30     # exit 1 (overflow, newline, ...)
 *   bun scripts/lint-widget.ts examples/bad-widget.ts                # exit 1 (many rule ids)
 */
import type { Component } from "@oh-my-pi/pi-tui";

// Stand-in for a real Theme so this file runs; the point is the rendering mistakes below.
const theme = { fg: (c: string, t: string) => `[36m${t}[39m`.replace(c, c) };

class Bad implements Component {
	render(width: number): string[] {
		const label = theme.fg("accent", "status");
		const rows: string[] = [];
		rows.push(`\x1b[32m${label}\x1b[0m ok`); // TP001 raw ANSI, W003 below
		rows.push(`${"─".repeat(width + 8)}`); // TP003 literal box glyph + OVERFLOW
		rows.push(`${label}`.padEnd(20) + "|"); // W003 padEnd on styled text
		rows.push("color #ff8800 hardcoded"); // TP002
		rows.push("two\nphysical rows"); // NEWLINE_IN_ROW
		rows.push(`${label.length} chars`); // W003 .length on styled
		console.log("render called"); // IO003
		rows.push(`${Date.now()}`); // IO002 + NONDETERMINISTIC
		return rows;
	}
	invalidate(): void {}
}

export default new Bad();
