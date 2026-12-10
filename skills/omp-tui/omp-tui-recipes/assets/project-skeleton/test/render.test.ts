import { beforeAll, describe, expect, test } from "bun:test";
import { initThemeSync, theme, visibleWidth } from "@oh-my-pi/pi-tui";
import { freshStats, renderBlock, renderMinimal, renderWidget, type Stats } from "../src/render";

const NOW = 1_000_000;
const stats: Stats = {
	startedAt: NOW - 65_000,
	turns: 3,
	errors: 1,
	runs: [
		{ name: "read", state: "ok", startedAt: NOW - 5000, ms: 120 },
		{ name: "a-tool-with-a-really-long-name-that-must-be-cut", state: "error", startedAt: NOW - 4000, ms: 4000 },
		{ name: "bash", state: "running", startedAt: NOW - 100 },
	],
};

beforeAll(() => initThemeSync()); // a real Theme, so we test the glyph/colour path omp users see

describe("plain skin (no theme)", () => {
	test("minimal is exactly one line naming the last tool", () => {
		const lines = renderMinimal(stats, undefined, NOW);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("3 turns");
		expect(lines[0]).toContain("bash");
	});

	test("full lists every row, compact only the last", () => {
		expect(renderBlock(stats, 80, undefined, { now: NOW })).toHaveLength(1 + stats.runs.length);
		expect(renderBlock(stats, 80, undefined, { now: NOW, onlyLast: true })).toHaveLength(2);
	});

	test("an empty widget says so instead of rendering blank", () => {
		const lines = renderBlock(freshStats(NOW), 80, undefined, { now: NOW });
		expect(lines.at(-1)).toContain("no tool calls yet");
	});
});

describe("themed skin", () => {
	test.each([20, 40, 80, 120])("no row is wider than %i columns", width => {
		for (const detail of ["minimal", "compact", "full"] as const) {
			for (const line of renderWidget(detail, stats, width, theme, true)) {
				expect(visibleWidth(line)).toBeLessThanOrEqual(width);
			}
		}
	});

	test("off renders nothing; padTop adds one blank line", () => {
		expect(renderWidget("off", stats, 80, theme, true)).toEqual([]);
		expect(renderWidget("minimal", stats, 80, theme, true)[0]).toBe("");
		expect(renderWidget("minimal", stats, 80, theme, false)[0]).not.toBe("");
	});
});
