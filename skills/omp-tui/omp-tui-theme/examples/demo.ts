/**
 * Headless demo + self-test for the examples in this folder. Not an extension.
 *
 *   bun scripts/run-examples.ts [--theme dark-monokai] [--widths 100,60,28]
 *
 * (The runner stages a copy of examples/ with a node_modules link so the bare `@oh-my-pi/*` imports resolve;
 * inside a real extension project you can just `bun demo.ts`.)
 *
 * Renders the status block for every symbol preset and for the theme-less path at several widths,
 * prints it, and ASSERTS: no line is ever wider than the terminal, plain output has no escape codes,
 * and the plain fallback glyphs equal omp's ascii preset.
 */
import { initTheme, setShimmerMode, shimmerText, theme, visibleWidth } from "@oh-my-pi/pi-tui";
import type { SymbolPreset } from "@oh-my-pi/pi-tui";
import { count, diffStat, solidChip, statusLabel, tag } from "./badge";
import { alignColumns } from "./columns";
import { PLAIN_PAINT, type StatusKind, paintFor } from "./paint";
import { keyHints, plainRule, summaryRule, titledRule } from "./rules";
import { rampText } from "./shimmer-text";
import { type Item, renderStatusBlock } from "./themed-widget";

const argv = process.argv.slice(2);
const opt = (name: string, fallback: string): string => {
	const i = argv.indexOf(`--${name}`);
	return i >= 0 ? (argv[i + 1] ?? fallback) : fallback;
};
const themeName = opt("theme", "dark-monokai");
const widths = opt("widths", "100,60,28").split(",").map(Number);
const presets: SymbolPreset[] = ["unicode", "nerd", "ascii"];

const items: Item[] = [
	{ name: "typecheck", status: "success", detail: "0 errors in 412 files" },
	{ name: "unit tests", status: "running", detail: "128/240" },
	{ name: "lint", status: "warning", detail: "3 warnings (autofixable)", added: 12, removed: 3 },
	{ name: "deploy 日本語", status: "error", detail: "exit code 1 after 14s; wide chars stay aligned", removed: 7 },
	{ name: "docs", status: "pending", detail: "waiting for tests" },
];

let failures = 0;
function expect(ok: boolean, message: string): void {
	if (!ok) {
		failures++;
		console.error(`FAIL: ${message}`);
	}
}

for (const preset of presets) {
	await initTheme(false, preset, false, themeName, themeName);
	for (const width of widths) {
		console.log(`\n--- preset=${preset} theme=${themeName} width=${width} ---`);
		const lines = renderStatusBlock(items, width, theme);
		for (const line of lines) console.log(line);
		for (const line of lines) expect(visibleWidth(line) <= width, `${preset}/${width}: line wider than width: ${visibleWidth(line)}`);
	}
}

// Parity: PLAIN_PAINT must equal what a real theme returns under the ascii preset.
await initTheme(false, "ascii", false, themeName, themeName);
const ascii = paintFor(theme);
const kinds: StatusKind[] = ["success", "done", "error", "aborted", "warning", "info", "pending", "running", "disabled", "enabled"];
for (const kind of kinds) expect(ascii.status(kind) === PLAIN_PAINT.status(kind), `status.${kind} drifted from ascii preset`);
for (const key of ["dot", "pipe", "slash", "rule", "cursor", "bullet"] as const) {
	expect(ascii[key] === PLAIN_PAINT[key], `${key} drifted from ascii preset: ${JSON.stringify(ascii[key])} vs ${JSON.stringify(PLAIN_PAINT[key])}`);
}
for (const key of ["branch", "last", "vertical", "hook"] as const) {
	expect(ascii.tree[key] === PLAIN_PAINT.tree[key], `tree.${key} drifted from ascii preset`);
}
expect(ascii.bracket("x") === PLAIN_PAINT.bracket("x"), "bracket drifted from ascii preset");

console.log("\n--- theme-less (PLAIN_PAINT), width=60 ---");
const plain = renderStatusBlock(items, 60);
for (const line of plain) console.log(line);
expect(plain.every(l => !l.includes("\x1b")), "plain output contains escape codes");
expect(plain.every(l => visibleWidth(l) <= 60), "plain output too wide");

// Extra helpers, themed.
await initTheme(false, "nerd", false, themeName, themeName);
const p = paintFor(theme);
console.log("\n--- helpers (nerd preset) ---");
console.log(statusLabel(p, "success", "ready"), "|", statusLabel(p, "error", "failed"), "|", tag(p, "beta", "warning"));
console.log(count(p, 1, "file"), count(p, 3, "file"), diffStat(p, 12, 3), solidChip(p, "running", "accent"), solidChip(p, "failed", "error"));
console.log(rampText(p, "fade in ramp: dim -> muted -> accent", ["dim", "muted", "accent"]));
setShimmerMode("classic");
console.log(shimmerText("shimmer frame (time based)", theme));
console.log(titledRule(p, 60, { title: "titled", hint: "right hint" }));
console.log(plainRule(p, 60));
console.log(summaryRule(p, 60, "2 done", "success"));
console.log(keyHints(p, 60, [["↑↓", "navigate"], ["enter", "select"], ["esc", "close"]]));
for (const line of alignColumns([["a", "日本語日本語", "x"], ["longer", "b", "yy"]], { width: 40, columns: [{}, { align: "right" }, {}] })) console.log(line);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
