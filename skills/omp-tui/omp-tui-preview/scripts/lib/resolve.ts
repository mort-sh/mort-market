/**
 * Locate an installed `@oh-my-pi/pi-tui` and make `@oh-my-pi/*` (and other bare specifiers)
 * importable from files that live OUTSIDE any node_modules tree (scaffolded files, scratch
 * dirs, adapters) via a one-time NODE_PATH re-exec (see ensureResolvable).
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

export interface TuiRoot {
	/** Absolute dir of the `@oh-my-pi/pi-tui` package (contains package.json + src/). */
	dir: string;
	version: string;
	/** Where it was found (for the report header). */
	via: string;
	/** Dirs that contain a `node_modules/` used as fallback for bare imports. */
	fallbackParents: string[];
}

function pkgVersion(dir: string): string | undefined {
	try {
		return JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
	} catch {
		return undefined;
	}
}

/** Walk up from `start` looking for node_modules/@oh-my-pi/pi-tui. */
function walkUp(start: string): string | undefined {
	let cur = path.resolve(start);
	for (let i = 0; i < 40; i++) {
		const cand = path.join(cur, "node_modules", "@oh-my-pi", "pi-tui");
		if (fs.existsSync(path.join(cand, "package.json"))) return cand;
		const parent = path.dirname(cur);
		if (parent === cur) break;
		cur = parent;
	}
	return undefined;
}

function globalParents(): string[] {
	const bunInstall = process.env.BUN_INSTALL ?? path.join(os.homedir(), ".bun");
	return [path.join(bunInstall, "install", "global"), path.join(os.homedir(), ".omp", "plugins")];
}

/**
 * Resolution order: explicit --tui-root / $OMP_TUI_ROOT, then the target module's own
 * node_modules chain (matches what the extension is built against), then cwd, then the global
 * bun install, then ~/.omp/plugins.
 */
export function findTuiRoot(opts: { explicit?: string; targetDir?: string }): TuiRoot {
	const tried: string[] = [];
	const candidates: Array<[string | undefined, string]> = [];
	const explicit = opts.explicit ?? process.env.OMP_TUI_ROOT;
	if (explicit) candidates.push([path.resolve(explicit), "--tui-root/$OMP_TUI_ROOT"]);
	if (opts.targetDir) candidates.push([walkUp(opts.targetDir), "target module node_modules"]);
	candidates.push([walkUp(process.cwd()), "cwd node_modules"]);
	for (const parent of globalParents()) {
		candidates.push([path.join(parent, "node_modules", "@oh-my-pi", "pi-tui"), `global ${parent}`]);
	}
	for (const [dir, via] of candidates) {
		if (!dir) continue;
		tried.push(dir);
		const version = pkgVersion(dir);
		if (version) {
			const nmDir = path.dirname(path.dirname(dir)); // .../node_modules
			const fallbackParents = [path.dirname(nmDir)];
			return { dir, version, via, fallbackParents };
		}
	}
	throw new Error(
		`Cannot find @oh-my-pi/pi-tui. Tried:\n  ${tried.join("\n  ") || "(nothing)"}\nPass --tui-root <dir> or set OMP_TUI_ROOT.`,
	);
}

/** NODE_PATH value that lets files OUTSIDE any node_modules tree import `@oh-my-pi/*` and friends. */
export function nodePathFor(root: TuiRoot): string {
	const dirs = new Set<string>([path.dirname(path.dirname(root.dir))]);
	for (const parent of globalParents()) dirs.add(path.join(parent, "node_modules"));
	const existing = (process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean);
	return [...existing, ...[...dirs].filter(d => fs.existsSync(d))].join(path.delimiter);
}

/**
 * Bun reads NODE_PATH only at process start (verified: setting process.env.NODE_PATH at runtime
 * and `Bun.plugin({onResolve})` both fail to affect nested bare imports). So when the target
 * module cannot resolve `@oh-my-pi/pi-tui` by itself (scaffolded file in a bare dir, scratch
 * adapter, skill examples), re-run the current script once in a child with NODE_PATH set and exit
 * with its status. Returns normally when no re-exec is needed.
 */
export function ensureResolvable(root: TuiRoot, targetDir: string): void {
	if (process.env.OMP_TUI_PREVIEW_CHILD === "1") return;
	try {
		Bun.resolveSync("@oh-my-pi/pi-tui", targetDir);
		return;
	} catch {
		/* needs NODE_PATH */
	}
	const child = Bun.spawnSync([process.execPath, ...process.argv.slice(1)], {
		env: { ...process.env, NODE_PATH: nodePathFor(root), OMP_TUI_PREVIEW_CHILD: "1" },
		stdio: ["inherit", "inherit", "inherit"],
	});
	process.exit(child.exitCode ?? 1);
}

/** Import a file from inside the located pi-tui (e.g. `src/theme/loader.ts`). */
export function importFromTui<T = any>(root: TuiRoot, rel: string): Promise<T> {
	return import(pathToFileURL(path.join(root.dir, rel)).href) as Promise<T>;
}

/** Import an arbitrary user module by path (file URL). */
export function importUserModule(file: string): Promise<Record<string, unknown>> {
	return import(pathToFileURL(path.resolve(file)).href);
}
