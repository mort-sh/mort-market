#!/usr/bin/env bun
/**
 * Runs examples/demo.ts headlessly (it renders the example components for every symbol preset and
 * width, then asserts width safety and plain-fallback parity).
 *
 *   bun run-examples.ts [--theme <name>] [--widths 100,60,28]
 *
 * Examples import `@oh-my-pi/*` by bare specifier. Outside an extension project those do not
 * resolve, so this runner copies examples/ to a temp dir that has a `node_modules` link to the
 * global install, then runs the demo there. The skill folder itself is never modified.
 */
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PKG_ROOT } from "./_resolve";

const skillRoot = dirname(import.meta.dir);
const stage = join(tmpdir(), "omp-tui-theme-run");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
cpSync(join(skillRoot, "examples"), join(stage, "examples"), { recursive: true });
const link = join(stage, "node_modules");
if (!existsSync(link)) symlinkSync(PKG_ROOT, link, "junction");

const proc = Bun.spawn(["bun", "run", join(stage, "examples/demo.ts"), ...process.argv.slice(2)], {
	cwd: stage,
	stdout: "inherit",
	stderr: "inherit",
});
process.exit(await proc.exited);
