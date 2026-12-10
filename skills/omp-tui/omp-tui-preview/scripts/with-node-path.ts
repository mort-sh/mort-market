#!/usr/bin/env bun
/**
 * with-node-path.ts [--dir <dir>] <command...>
 *
 * Run a command so that files OUTSIDE a node_modules tree (this skill's examples, a scaffolded
 * file in a bare directory) can `import "@oh-my-pi/pi-tui"`:
 *   - sets NODE_PATH to the installed packages (honoured by `bun file.ts`, NOT by `bun test`)
 *   - writes a temporary <dir>/tsconfig.json with `paths` for @oh-my-pi/* (honoured by `bun test`
 *     and `bun file.ts`), removed afterwards. An existing tsconfig.json is left untouched.
 *
 *   bun scripts/with-node-path.ts --dir examples bun test examples
 *   bun scripts/with-node-path.ts bun run my-script.ts          (--dir defaults to the cwd)
 *
 * Not needed inside a project that has @oh-my-pi/pi-tui in its own node_modules.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { findTuiRoot, nodePathFor } from "./lib/resolve.ts";

const args = process.argv.slice(2);
let dir = process.cwd();
if (args[0] === "--dir") {
	dir = path.resolve(args[1] ?? ".");
	args.splice(0, 2);
}
if (args.length === 0) {
	console.error("usage: bun with-node-path.ts [--dir <dir>] <command...>");
	process.exit(2);
}

const root = findTuiRoot({ targetDir: dir });
const scopeDir = path.dirname(root.dir).replace(/\\/g, "/"); // .../node_modules/@oh-my-pi
const tsconfig = path.join(dir, "tsconfig.json");
const created = !fs.existsSync(tsconfig);
if (created) {
	fs.writeFileSync(tsconfig, JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@oh-my-pi/*": [`${scopeDir}/*`] } } }, null, "\t"));
}
try {
	const child = Bun.spawnSync(args, {
		env: { ...process.env, NODE_PATH: nodePathFor(root) },
		stdio: ["inherit", "inherit", "inherit"],
	});
	process.exitCode = child.exitCode ?? 1;
} finally {
	if (created) fs.rmSync(tsconfig, { force: true });
}
