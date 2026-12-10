/**
 * Unit-testing omp TUI widgets with `bun test` and the preview harness (no omp, no terminal).
 *
 * Run from the skill dir (files here live outside a node_modules tree, so wrap for NODE_PATH):
 *   bun scripts/with-node-path.ts bun test examples
 * Inside your own extension project (which has @oh-my-pi/pi-tui installed) just run `bun test`.
 *
 * Accept intentional output changes:   UPDATE_SNAPSHOTS=1 bun test     (or: bun test -u)
 *
 * Copy this file next to your widget, change the imports, keep the five test shapes:
 *   1. pure render fn, themeless (fast, no harness)      3. empty state
 *   2. real Theme through the harness, several widths     4. snapshot of the whole render
 *   5. key-driven component (handleInput) + done() result
 */
import { beforeAll, describe, expect, test } from "bun:test";
import * as path from "node:path";
import { createTestHarness, type TestHarness } from "../scripts/snapshot.ts";
import { type ConfirmSpec, preview as previewConfirm } from "./confirm-overlay.ts";
import { createStatusWidget, EMPTY_STATE, paintWith, renderStatusLines, type StatusState } from "./status.ts";

const state: StatusState = {
	title: "status",
	items: [
		{ id: "a", label: "build", tone: "ok", status: "done", detail: "12.4s" },
		{ id: "b", label: "deploy-preview-environment", tone: "failed", status: "failed", detail: "connection refused while contacting registry" },
		{ id: "c", label: "docs", tone: "idle", status: "queued" },
	],
};

let h: TestHarness;
beforeAll(async () => {
	// ascii symbols + dark theme => snapshots do not depend on the user's symbol preset
	h = await createTestHarness({ theme: "dark", symbols: "ascii", targetDir: import.meta.dir });
});

describe("pure render function (no theme)", () => {
	test("themeless fallback uses ASCII markers and never throws", () => {
		const rows = renderStatusLines(state, 60, paintWith(undefined));
		expect(rows[0]).toContain("status");
		expect(rows.join("\n")).toContain("[ok]");
		expect(rows.join("\n")).toContain("[!!]");
	});

	test("every row fits at awkward widths", () => {
		for (const width of [120, 80, 40, 20, 8, 1]) h.assertFits(renderStatusLines(state, width, paintWith(undefined)), width);
	});
});

describe("component through the harness (real Theme)", () => {
	test("rows fit and carry no ANSI after stripping", async () => {
		const widget = createStatusWidget(() => state, () => "full");
		for (const width of [100, 60, 30]) {
			const rows = await h.rows(widget, width);
			h.assertFits(rows, width);
			expect(rows.join("")).not.toContain("\x1b");
		}
	});

	test("compact detail shows only rows that need attention", async () => {
		const rows = await h.rows(createStatusWidget(() => state, () => "compact"), 80);
		expect(rows.join("\n")).toContain("deploy-preview-environment");
		expect(rows.join("\n")).not.toContain("build");
	});

	test("empty state is explicit", async () => {
		const rows = await h.rows(createStatusWidget(() => EMPTY_STATE, () => "full"), 60);
		expect(rows.join("\n")).toContain("(no items)");
	});

	test("snapshot at several widths", async () => {
		const frames = await h.frames(createStatusWidget(() => state, () => "full"), [80, 40, 24]);
		h.snapshot(path.join(import.meta.dir, "__snapshots__", "status.snap"), frames);
	});
});

describe("interaction", () => {
	test("overlay moves selection and resolves via done()", async () => {
		const frames = await h.frames(previewConfirm, [60], { keys: "right,enter" });
		const last = frames.at(-1)!;
		expect(last.note).toContain('done("skip")');
	});

	test("escape cancels with undefined", async () => {
		const frames = await h.frames(previewConfirm, [60], { keys: "escape" });
		expect(frames.at(-1)!.note).toContain("done(undefined)");
	});
});

// keep the type import used when the spec shape changes
export type _Spec = ConfirmSpec;
