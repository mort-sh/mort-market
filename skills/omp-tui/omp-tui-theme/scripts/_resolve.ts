/**
 * Lets scripts that live OUTSIDE an extension project (this skill folder) import `@oh-my-pi/*`
 * at runtime from the global install omp itself uses. Inside a real extension project the
 * bare imports already resolve and this helper is not needed.
 *
 * Bun's runtime plugin onResolve does not intercept bare specifiers in 1.4.1, so callers
 * `await omp("@oh-my-pi/pi-tui/src/utils.ts")`: the specifier is resolved against PKG_ROOT
 * and imported by absolute path (the package's own internal imports then resolve normally).
 *
 * Override the lookup with OMP_PKG_ROOT=<dir that contains @oh-my-pi/>.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function findRoot(): string {
	const candidates = [
		process.env.OMP_PKG_ROOT,
		process.env.BUN_INSTALL && join(process.env.BUN_INSTALL, "install/global/node_modules"),
		join(homedir(), ".bun/install/global/node_modules"),
	];
	for (const dir of candidates) {
		if (dir && existsSync(join(dir, "@oh-my-pi/pi-tui/package.json"))) return dir;
	}
	throw new Error("Cannot find @oh-my-pi/pi-tui. Set OMP_PKG_ROOT to the node_modules dir that contains @oh-my-pi/.");
}

export const PKG_ROOT = findRoot();

/** Import `spec` (a path inside a package, e.g. "@oh-my-pi/pi-tui/src/utils.ts") from the global install. */
export async function omp<T>(spec: string): Promise<T> {
	return (await import(join(PKG_ROOT, spec))) as T;
}
