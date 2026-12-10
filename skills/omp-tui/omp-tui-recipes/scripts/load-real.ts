/**
 * Load extension files through omp's REAL extension loader (real ExtensionAPI, real pi.zod, real registerTool validation)
 * and list what each registered. Catches wrong event names, bad tool schemas and factory crashes without starting the TUI.
 *
 *   bun scripts/load-real.ts assets/status-widget.ts assets/tool-renderer.ts
 *   bun scripts/load-real.ts ./src/extension.ts          # your own project
 *
 * Exit code 1 when any extension fails to load. Does NOT render anything: pair it with fake-host.ts / preview-templates.ts.
 * Settings go to a temp PI_CODING_AGENT_DIR, never ~/.omp.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const agentDir = fs.mkdtempSync(path.join(os.tmpdir(), "omp-load-real-"));
process.env.PI_CODING_AGENT_DIR = agentDir;
const { loadExtensions } = await import("@oh-my-pi/pi-coding-agent");

const files = process.argv.slice(2).map(f => path.resolve(f));
if (files.length === 0) {
	console.error("usage: bun scripts/load-real.ts <extension.ts> [...]");
	process.exit(2);
}

const result = await loadExtensions(files, process.cwd());
for (const ext of result.extensions) {
	const name = path.relative(process.cwd(), ext.path);
	console.log(
		`ok   ${name}\n       tools: ${[...ext.tools.keys()].join(", ") || "-"}\n       commands: ${[...ext.commands.keys()].join(", ") || "-"}\n       events: ${[...ext.handlers.keys()].join(", ") || "-"}`,
	);
}
for (const err of result.errors) console.log(`FAIL ${path.relative(process.cwd(), err.path)}\n       ${err.error}`);
fs.rmSync(agentDir, { recursive: true, force: true });
process.exit(result.errors.length ? 1 : 0);
