// `bun test scripts`: the pure parts of scripts/sync-releases.ts.
import { describe, expect, test } from "bun:test";
import {
	commitMessage,
	compareVersions,
	latestRelease,
	normalizeUrl,
	scrubIdentity,
	sourceUrl,
	updateCatalog,
	updateReadme,
} from "./sync-releases";

const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("releases", () => {
	test("picks the newest stable tag and its peeled commit", () => {
		const out = [
			"1111111111111111111111111111111111111111\trefs/tags/v0.9.0",
			"2222222222222222222222222222222222222222\trefs/tags/v0.10.0",
			`${SHA}\trefs/tags/v0.10.0^{}`,
			"3333333333333333333333333333333333333333\trefs/tags/v1.0.0-rc.1",
		].join("\n");
		expect(latestRelease(out)).toEqual({ version: "0.10.0", sha: SHA });
	});

	test("uses a lightweight tag's own commit and ignores repositories without release tags", () => {
		expect(latestRelease(`${SHA}\trefs/tags/v1.2.3`)).toEqual({ version: "1.2.3", sha: SHA });
		expect(latestRelease(`${SHA}\trefs/tags/nightly`)).toBeUndefined();
		expect(latestRelease("")).toBeUndefined();
	});

	test("compares versions numerically", () => {
		expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
		expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
	});
});

describe("sources", () => {
	test("resolves github and git-subdir sources, and nothing for in-repo ones", () => {
		expect(sourceUrl({ source: "github", repo: "mort-sh/x" })).toBe("https://github.com/mort-sh/x");
		expect(sourceUrl({ source: "git-subdir", url: "https://github.com/mort-sh/y.git", path: "p" })).toBe(
			"https://github.com/mort-sh/y.git",
		);
		expect(sourceUrl("./plugins/z")).toBeUndefined();
		expect(normalizeUrl("https://GitHub.com/mort-sh/y.git/")).toBe("https://github.com/mort-sh/y");
	});
});

describe("edits", () => {
	const catalog = {
		name: "m",
		plugins: [
			{ name: "local", version: "1.0.0", source: "./plugins/local" },
			{ name: "omp-a", version: "0.1.0", source: { source: "github", repo: "mort-sh/omp-a", sha: "a".repeat(40) } },
		],
	};

	test("sets only the pinned entry's sha and version", () => {
		const text = `${JSON.stringify(catalog, null, 2)}\n`;
		const out = JSON.parse(updateCatalog(text, [{ name: "omp-a", version: "0.2.0", sha: SHA }]));
		expect(out.plugins[0]).toEqual(catalog.plugins[0]);
		expect(out.plugins[1]).toEqual({
			...catalog.plugins[1],
			version: "0.2.0",
			source: { ...catalog.plugins[1]?.source, sha: SHA },
		});
		expect(() => updateCatalog(text, [{ name: "local", version: "2.0.0", sha: SHA }])).toThrow("no pinned entry");
	});

	test("moves the pinned-commit row and the entry's version mentions, not its neighbours'", () => {
		const readme = [
			'<img alt="omp-a@0.1.0, omp-ab@0.1.0 and omp-a@0.1.0">',
			"| `omp-a` | `github`, `mort-sh/omp-a` | `aaaaaaa` |",
			"| `omp-ab` | `github`, `mort-sh/omp-ab` | `bbbbbbb` |",
		].join("\n");
		expect(updateReadme(readme, [{ name: "omp-a", version: "0.2.0", sha: SHA }])).toBe(
			[
				'<img alt="omp-a@0.2.0, omp-ab@0.1.0 and omp-a@0.2.0">',
				"| `omp-a` | `github`, `mort-sh/omp-a` | `0123456` |",
				"| `omp-ab` | `github`, `mort-sh/omp-ab` | `bbbbbbb` |",
			].join("\n"),
		);
		expect(() => updateReadme("no table", [{ name: "omp-a", version: "0.2.0", sha: SHA }])).toThrow(
			"0 pinned-commit rows",
		);
	});

	test("writes one Conventional Commit line, with a body when several entries move", () => {
		expect(commitMessage([{ name: "omp-a", version: "0.2.0", sha: SHA }])).toEqual([
			"chore(market): pin omp-a v0.2.0",
		]);
		expect(
			commitMessage([
				{ name: "omp-a", version: "0.2.0", sha: SHA },
				{ name: "omp-b", version: "1.0.0", sha: SHA },
			]),
		).toEqual(["chore(market): pin 2 extension releases", "omp-a v0.2.0 at 0123456\nomp-b v1.0.0 at 0123456"]);
	});

	test("reads the identity-scrub identity", () => {
		expect(scrubIdentity('# c\nSCRUB_NAME="m0rt"\nSCRUB_EMAIL="m@x.y"\n')).toEqual({ name: "m0rt", email: "m@x.y" });
		expect(() => scrubIdentity('SCRUB_NAME="m0rt"\n')).toThrow("SCRUB_EMAIL");
	});
});
