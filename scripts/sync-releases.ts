#!/usr/bin/env bun
// Pins every omp extension at its newest release: `bun scripts/sync-releases.ts [--entry <name>]... [--dry-run] [--push]`.
//
// An extension release is a `vX.Y.Z` tag in its repository whose package.json (in the plugin directory, for a
// git-subdir source) says X.Y.Z; the extensions' `bun scripts/release.ts publish` makes them, and their CONTRIBUTING.md
// describes the flow. For each catalog entry with a github or git-subdir source, this script finds the newest such tag
// and, when the catalog pins anything else, points the four places that name the release at the tagged commit:
//   - the entry's `source.sha` and `version` in .omp-plugin/marketplace.json (omp updates installs when `version` moves),
//   - the submodule under plugins/ (its gitlink; a checked-out submodule is moved too),
//   - the README's pinned-commit row and every `<entry>@<version>` in it (picture descriptions),
//   - the README pictures, regenerated with scripts/screenshots.ts (needs omp on PATH),
// then runs scripts/check-pins.sh. `--push` (needs a clean checkout of main at origin/main) commits as the identity in
// identity-scrub.conf and pushes to main; the sync-releases workflow runs it hourly and on demand. `--dry-run` only
// reports. It never moves an entry back to an older version.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const ROOT = join(import.meta.dir, "..");
const CATALOG = ".omp-plugin/marketplace.json";
const README = "README.md";
const SCRUB_CONFIG = "plugins/identity-scrub/githooks/identity-scrub.conf";

type Source = { source: string; repo?: string; url?: string; path?: string; sha?: string };
type Entry = { name: string; version: string; source: string | Source };

export interface Pin {
	name: string;
	version: string;
	sha: string;
}

class Failure extends Error {}

// ---------------------------------------------------------------------------------------------- pure

/** A plain `x.y.z` as numbers, or undefined. */
function parseVersion(text: string): [number, number, number] | undefined {
	const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(text);
	return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

export function compareVersions(a: string, b: string): number {
	const x = parseVersion(a);
	const y = parseVersion(b);
	if (!x || !y) throw new Failure(`not an x.y.z version: ${x ? b : a}`);
	return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The newest `vX.Y.Z` tag in `git ls-remote --tags` output with the commit it names (peeled for annotated tags). */
export function latestRelease(lsRemote: string): { version: string; sha: string } | undefined {
	const refs = new Map<string, string>();
	for (const line of lsRemote.split("\n")) {
		const [sha, ref] = line.trim().split(/\s+/);
		if (sha && ref) refs.set(ref, sha);
	}
	let latest: string | undefined;
	for (const ref of refs.keys()) {
		const version = /^refs\/tags\/v(\d+\.\d+\.\d+)$/.exec(ref)?.[1];
		if (version && parseVersion(version) && (!latest || compareVersions(version, latest) > 0)) latest = version;
	}
	if (!latest) return undefined;
	const sha = refs.get(`refs/tags/v${latest}^{}`) ?? refs.get(`refs/tags/v${latest}`);
	return sha ? { version: latest, sha } : undefined;
}

/** The clone URL of a pinned source, or undefined for a source inside this repository. */
export function sourceUrl(source: Entry["source"]): string | undefined {
	if (typeof source !== "object") return undefined;
	if (source.source === "github" && source.repo) return `https://github.com/${source.repo}`;
	if (source.source === "git-subdir" && source.url) return source.url;
	return undefined;
}

export const normalizeUrl = (url: string): string =>
	url
		.replace(/\/+$/, "")
		.replace(/\.git$/, "")
		.toLowerCase();

/** Sets the pins' `source.sha` and `version` in the catalog; every other key and entry is kept as is. */
export function updateCatalog(text: string, pins: Pin[]): string {
	const catalog = JSON.parse(text) as { plugins: Entry[] };
	for (const pin of pins) {
		const entry = catalog.plugins.find((p) => p.name === pin.name);
		if (!entry || typeof entry.source !== "object") throw new Failure(`${CATALOG} has no pinned entry ${pin.name}`);
		entry.source.sha = pin.sha;
		entry.version = pin.version;
	}
	return `${JSON.stringify(catalog, null, 2)}\n`;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Moves the pins' README pinned-commit rows and `<entry>@<version>` mentions to the release. */
export function updateReadme(text: string, pins: Pin[]): string {
	let out = text;
	for (const pin of pins) {
		const name = escapeRegExp(pin.name);
		const row = new RegExp(`^(\\| \`${name}\` \\|.*\\| \`)[0-9a-f]{7,40}(\` \\|)$`, "gm");
		const rows = out.match(row)?.length ?? 0;
		if (rows !== 1) throw new Failure(`${README} has ${rows} pinned-commit rows for ${pin.name}, expected one`);
		out = out
			.replace(row, `$1${pin.sha.slice(0, 7)}$2`)
			.replace(new RegExp(`(?<![\\w-])${name}@\\d+\\.\\d+\\.\\d+(?![\\w.-])`, "g"), `${pin.name}@${pin.version}`);
	}
	return out;
}

/** One-line Conventional Commit subject, with a body line per pin when there are several. */
export function commitMessage(pins: Pin[]): string[] {
	const [only] = pins;
	if (pins.length === 1 && only) return [`chore(market): pin ${only.name} v${only.version}`];
	return [
		`chore(market): pin ${pins.length} extension releases`,
		pins.map((p) => `${p.name} v${p.version} at ${p.sha.slice(0, 7)}`).join("\n"),
	];
}

// ---------------------------------------------------------------------------------------------- git

const log = (message: string): void => {
	process.stderr.write(`sync-releases: ${message}\n`);
};

function run(argv: string[], cwd = ROOT, env?: Record<string, string>): string {
	const proc = Bun.spawnSync(argv, { cwd, env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" });
	if (proc.exitCode !== 0) {
		throw new Failure(`${argv.join(" ")} failed (exit ${proc.exitCode}):\n${proc.stderr.toString().trim()}`);
	}
	return proc.stdout.toString();
}

function show(argv: string[]): void {
	const proc = Bun.spawnSync(argv, { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
	if (proc.exitCode !== 0) throw new Failure(`${argv.join(" ")} failed (exit ${proc.exitCode})`);
}

/** Submodule path by normalized URL, from .gitmodules. */
function submodules(): Map<string, string> {
	const out = run(["git", "config", "-f", ".gitmodules", "--get-regexp", "^submodule\\..*\\.(path|url)$"]);
	const byName = new Map<string, { path?: string; url?: string }>();
	for (const line of out.trim().split("\n")) {
		const match = /^submodule\.(.+)\.(path|url) (.+)$/.exec(line);
		if (!match?.[1] || !match[3]) continue;
		const sub = byName.get(match[1]) ?? {};
		sub[match[2] as "path" | "url"] = match[3];
		byName.set(match[1], sub);
	}
	const map = new Map<string, string>();
	for (const { path, url } of byName.values()) if (path && url) map.set(normalizeUrl(url), path);
	return map;
}

/** The `version` in package.json at a release tag, read from a shallow fetch of that tag alone. */
function versionAtTag(url: string, version: string, dir: string | undefined, scratch: string): string | undefined {
	const tag = `v${version}`;
	const git = join(scratch, `${normalizeUrl(url).replace(/[^a-z0-9]+/g, "-")}.git`);
	run(["git", "init", "-q", "--bare", git], scratch);
	run(["git", "fetch", "-q", "--depth", "1", url, `refs/tags/${tag}:refs/tags/${tag}`], git);
	const file = dir ? `${dir.replace(/\/+$/, "")}/package.json` : "package.json";
	const json = JSON.parse(run(["git", "show", `${tag}^{commit}:${file}`], git)) as { version?: unknown };
	return typeof json.version === "string" ? json.version : undefined;
}

// ---------------------------------------------------------------------------------------------- main

interface Plan {
	pins: Pin[];
	problems: string[];
}

function plan(entries: Entry[], only: string[], scratch: string): Plan {
	const subs = submodules();
	const pins: Pin[] = [];
	const problems: string[] = [];
	const unknown = only.filter((name) => !entries.some((e) => e.name === name && sourceUrl(e.source)));
	if (unknown.length) problems.push(`no pinned catalog entry named ${unknown.join(", ")}`);
	for (const entry of entries) {
		const url = sourceUrl(entry.source);
		if (!url || typeof entry.source !== "object" || (only.length && !only.includes(entry.name))) continue;
		if (!subs.has(normalizeUrl(url))) {
			problems.push(`${entry.name}: no submodule for ${url}`);
			continue;
		}
		const latest = latestRelease(run(["git", "ls-remote", "--tags", url]));
		if (!latest) {
			log(`${entry.name}: no vX.Y.Z release tags yet; left at ${entry.version}`);
			continue;
		}
		const order = compareVersions(latest.version, entry.version);
		if (order === 0 && latest.sha === entry.source.sha) {
			log(`${entry.name}: v${entry.version} at ${latest.sha.slice(0, 7)}, up to date`);
			continue;
		}
		if (order < 0) {
			problems.push(
				`${entry.name}: the catalog lists ${entry.version}, newer than its latest release v${latest.version}`,
			);
			continue;
		}
		const tagged = versionAtTag(url, latest.version, entry.source.path, scratch);
		if (tagged !== latest.version) {
			problems.push(`${entry.name}: v${latest.version}'s package.json says ${tagged ?? "no version"}; not pinned`);
			continue;
		}
		if (order === 0)
			log(`${entry.name}: v${entry.version} is tagged at ${latest.sha.slice(0, 7)}, not the pinned commit`);
		log(`${entry.name}: ${entry.version} -> ${latest.version} at ${latest.sha.slice(0, 7)}`);
		pins.push({ name: entry.name, version: latest.version, sha: latest.sha });
	}
	return { pins, problems };
}

function apply(pins: Pin[], subs: Map<string, string>, entries: Entry[]): void {
	const catalog = join(ROOT, CATALOG);
	writeFileSync(catalog, updateCatalog(readFileSync(catalog, "utf8"), pins));
	const readme = join(ROOT, README);
	writeFileSync(readme, updateReadme(readFileSync(readme, "utf8"), pins));
	for (const pin of pins) {
		const entry = entries.find((e) => e.name === pin.name);
		const url = entry && sourceUrl(entry.source);
		const sub = url && subs.get(normalizeUrl(url));
		if (!url || !sub) throw new Failure(`${pin.name}: lost its submodule`);
		if (existsSync(join(ROOT, sub, ".git"))) {
			run(["git", "-C", sub, "fetch", "-q", url, `refs/tags/v${pin.version}`]);
			run(["git", "-C", sub, "checkout", "-q", pin.sha]);
			run(["git", "add", "--", sub]);
		} else {
			run(["git", "update-index", "--cacheinfo", `160000,${pin.sha},${sub}`]);
		}
	}
}

function main(): void {
	const { values } = parseArgs({
		options: {
			entry: { type: "string", multiple: true, default: [] },
			"dry-run": { type: "boolean", default: false },
			push: { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
	});
	if (values.help) {
		process.stdout.write(
			"usage: bun scripts/sync-releases.ts [--entry <name>]... [--dry-run] [--push]\n\n" +
				"  --entry <name>  only this catalog entry (repeatable; default: every pinned entry)\n" +
				"  --dry-run       report what would be pinned; write nothing\n" +
				"  --push          commit as the identity-scrub identity and push to main\n",
		);
		return;
	}
	const only = values.entry ?? [];
	const dryRun = values["dry-run"] ?? false;
	const push = values.push ?? false;
	if (dryRun && push) throw new Failure("--dry-run and --push exclude each other");

	if (push) {
		run(["git", "fetch", "-q", "origin", "main"]);
		if (run(["git", "rev-parse", "HEAD"]).trim() !== run(["git", "rev-parse", "origin/main"]).trim()) {
			throw new Failure("--push needs HEAD at origin/main; pull or switch to main first");
		}
		if (run(["git", "status", "--porcelain", "--untracked-files=no", "--ignore-submodules=dirty"]).trim() !== "") {
			throw new Failure("--push needs a clean working tree");
		}
	}

	const entries = (JSON.parse(readFileSync(join(ROOT, CATALOG), "utf8")) as { plugins: Entry[] }).plugins;
	const scratch = mkdtempSync(join(tmpdir(), "sync-releases-"));
	let result: Plan;
	try {
		result = plan(entries, only, scratch);
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
	const { pins, problems } = result;
	for (const problem of problems) log(`problem: ${problem}`);

	if (pins.length === 0) {
		log("nothing to pin");
	} else if (dryRun) {
		log(`dry run: would pin ${pins.map((p) => `${p.name} v${p.version}`).join(", ")}`);
	} else {
		apply(pins, submodules(), entries);
		if (!Bun.which("omp")) throw new Failure("omp is not on PATH; scripts/screenshots.ts draws the pictures with it");
		show(["bun", "scripts/screenshots.ts"]);
		show(["scripts/check-pins.sh"]);
		if (push) {
			const { name, email } = scrubIdentity(readFileSync(join(ROOT, SCRUB_CONFIG), "utf8"));
			const identity = {
				GIT_AUTHOR_NAME: name,
				GIT_AUTHOR_EMAIL: email,
				GIT_COMMITTER_NAME: name,
				GIT_COMMITTER_EMAIL: email,
			};
			run(["git", "add", "--", CATALOG, README, "docs/images"]);
			run(["git", "commit", "-q", ...commitMessage(pins).flatMap((m) => ["-m", m])], ROOT, identity);
			// identity-scrub's pre-push hook, when installed, exits 2 after rewriting identities; the second push sends them.
			const first = Bun.spawnSync(["git", "push", "-q", "origin", "HEAD:main"], { cwd: ROOT, stderr: "inherit" });
			if (first.exitCode === 2) run(["git", "push", "-q", "origin", "HEAD:main"]);
			else if (first.exitCode !== 0) throw new Failure(`git push failed (exit ${first.exitCode})`);
			log(`pushed ${run(["git", "rev-parse", "--short", "HEAD"]).trim()} to main`);
		} else {
			log(`pinned ${pins.map((p) => `${p.name} v${p.version}`).join(", ")}; review with git diff, then commit`);
		}
	}
	if (problems.length) throw new Failure(`${problems.length} problem(s)`);
}

/** The canonical `SCRUB_NAME` / `SCRUB_EMAIL` identity from identity-scrub.conf. */
export function scrubIdentity(conf: string): { name: string; email: string } {
	const value = (key: string): string => {
		const match = new RegExp(`^${key}="([^"]+)"`, "m").exec(conf);
		if (!match?.[1]) throw new Failure(`${SCRUB_CONFIG} sets no ${key}`);
		return match[1];
	};
	return { name: value("SCRUB_NAME"), email: value("SCRUB_EMAIL") };
}

if (import.meta.main) {
	try {
		main();
	} catch (error) {
		const usage = (error as { code?: unknown }).code?.toString().startsWith("ERR_PARSE_ARGS");
		if (!(error instanceof Failure) && !usage) throw error;
		log((error as Error).message);
		process.exitCode = 1;
	}
}
