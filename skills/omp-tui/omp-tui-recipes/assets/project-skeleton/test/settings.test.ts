import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { DEFAULT_SETTINGS, loadSettings, nextDetail, saveSettings } from "../src/settings";

const tmpFile = path.join(os.tmpdir(), `my-omp-extension-settings-${process.pid}.json`);

afterEach(async () => {
	await fs.rm(tmpFile, { force: true });
});

describe("loadSettings", () => {
	test("falls back to defaults when the file is missing", async () => {
		expect(await loadSettings(tmpFile)).toEqual(DEFAULT_SETTINGS);
	});

	test("falls back to defaults when the file is malformed JSON", async () => {
		await fs.writeFile(tmpFile, "not json", "utf8");
		expect(await loadSettings(tmpFile)).toEqual(DEFAULT_SETTINGS);
	});

	test("falls back field by field, keeping the valid fields", async () => {
		await fs.writeFile(tmpFile, JSON.stringify({ detail: "bogus", position: "above" }), "utf8");
		expect(await loadSettings(tmpFile)).toEqual({ detail: DEFAULT_SETTINGS.detail, position: "above" });
	});

	test("round-trips a saved value", async () => {
		await saveSettings({ detail: "minimal", position: "above" }, tmpFile);
		expect(await loadSettings(tmpFile)).toEqual({ detail: "minimal", position: "above" });
	});
});

describe("nextDetail", () => {
	test("cycles through every level and wraps to off", () => {
		expect(nextDetail("off")).toBe("minimal");
		expect(nextDetail("minimal")).toBe("compact");
		expect(nextDetail("compact")).toBe("full");
		expect(nextDetail("full")).toBe("off");
	});
});
