import { expect, test } from "bun:test";
import * as fs from "node:fs";
import * as path from "node:path";
import { EXPECTED, entryNames } from "./catalog-integration";

const catalog: unknown = JSON.parse(
	fs.readFileSync(path.join(import.meta.dir, "..", ".omp-plugin", "marketplace.json"), "utf8"),
);

test("every extension the catalog pins has expectations, and nothing else does", () => {
	const pinned = (catalog as { plugins: { name: string; source: unknown }[] }).plugins
		.filter(entry => typeof entry.source === "object")
		.map(entry => entry.name)
		.sort();
	expect(Object.keys(EXPECTED).sort()).toEqual(pinned);
});

test("entryNames reads the catalog and rejects a malformed one", () => {
	expect(entryNames(catalog)).toContain("omp-tui");
	expect(() => entryNames({})).toThrow("no plugins");
	expect(() => entryNames({ plugins: [{}] })).toThrow("plugins[0] has no name");
});
