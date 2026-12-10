#!/usr/bin/env bun
/**
 * omp-headless.ts <extension.ts|dir> [--cmd "/name args"]... [--wait ms] [--mode rpc-ui|rpc] [--raw] [-- <extra omp flags>]
 *
 * Boot a REAL omp (18.x) headlessly over its JSON-lines RPC protocol with exactly one extension
 * loaded (`--no-extensions -e <path>`, `--no-session`), run slash commands through it, and print
 * what the extension asked the UI to do: notify / setStatus / setWidget(string[]) / select /
 * confirm / input (auto-cancelled). Proves: the extension loads, its commands register, handlers
 * run, no startup exception.
 *
 * LIMITS (verified in pi-coding-agent src/modes/rpc/rpc-mode.ts):
 *   - setWidget with a component FACTORY, setFooter, setHeader and custom() overlays are NOT
 *     serialized in RPC mode (only `string[]` widgets are). Use preview.ts for those.
 *   - No model/API key is needed for slash commands (`agentInvoked:false`); a plain prompt would call the LLM.
 */
import * as fs from "node:fs";
import * as path from "node:path";

const USAGE = `usage: bun omp-headless.ts <extension.ts|dir> [--cmd "/name args"]... [--wait 2500] [--mode rpc-ui|rpc] [--raw] [-- <omp flags>]`;
const argv = process.argv.slice(2);
const dd = argv.indexOf("--");
const extra = dd >= 0 ? argv.slice(dd + 1) : [];
const own = dd >= 0 ? argv.slice(0, dd) : argv;

/** Git Bash rewrites a leading "/name" into "C:/Program Files/Git/name"; undo that, and accept "name" without a slash. */
function normalizeCmd(c: string): string {
	const mangled = c.match(/^[A-Za-z]:[\/].*?[\/]Git[\/](.*)$/);
	if (mangled) return `/${mangled[1]}`;
	return c.startsWith("/") ? c : `/${c}`;
}

/** "/name args" -> "name" */
const cmdName = (c: string): string => (c.startsWith("/") ? c.slice(1) : c).split(" ")[0] ?? "";

let ext: string | undefined;
const cmds: string[] = [];
let wait = 2500;
let mode = "rpc-ui";
let raw = false;
for (let i = 0; i < own.length; i++) {
	const a = own[i]!;
	if (a === "--cmd") cmds.push(normalizeCmd(own[++i]!));
	else if (a === "--wait") wait = Number(own[++i]);
	else if (a === "--mode") mode = own[++i]!;
	else if (a === "--raw") raw = true;
	else if (a === "-h" || a === "--help") (console.log(USAGE), process.exit(0));
	else if (a.startsWith("--")) (console.error(`unknown flag ${a}\n${USAGE}`), process.exit(2));
	else ext = a;
}
if (!ext) (console.error(USAGE), process.exit(2));
const extPath = path.resolve(ext);
if (!fs.existsSync(extPath)) (console.error(`not found: ${extPath}`), process.exit(2));

const args = ["--mode", mode, "--no-session", "--no-extensions", "-e", extPath, "--no-skills", "--no-rules", "--no-lsp", ...extra];
console.log(`$ omp ${args.join(" ")}`);
const proc = Bun.spawn(["omp", ...args], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
const send = (o: unknown) => {
	proc.stdin.write(`${JSON.stringify(o)}\n`);
	proc.stdin.flush();
};

const dec = new TextDecoder();
let ready = false;
let pendingCmd = 0;
const seen: string[] = [];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const resolvers = new Map<string, () => void>();
let available: Set<string> | undefined;
let availResolve: (() => void) | undefined;
let loadFailure = false;
let agentStarted = false;

function handle(line: string) {
	if (!line.trim()) return;
	if (raw) console.log(`< ${line.slice(0, 600)}`);
	let m: any;
	try {
		m = JSON.parse(line);
	} catch {
		console.log(`stdout: ${line}`);
		return;
	}
	if (m.type === "ready") ready = true;
	else if (m.type === "extension_ui_request") {
		switch (m.method) {
			case "notify":
				console.log(`notify[${m.notifyType ?? "info"}]: ${m.message}`);
				break;
			case "setStatus":
				console.log(`setStatus ${m.statusKey}: ${m.statusText ?? "(cleared)"}`);
				break;
			case "setWidget":
				console.log(`setWidget ${m.widgetKey} (${m.widgetPlacement ?? "aboveEditor"}): ${m.widgetLines ? `\n${m.widgetLines.map((l: string) => `  | ${l}`).join("\n")}` : "(cleared)"}`);
				break;
			case "setTitle":
			case "set_editor_text":
				console.log(`${m.method}: ${m.title ?? m.text}`);
				break;
			case "select":
			case "confirm":
			case "input":
			case "editor":
			case "ask":
				console.log(`${m.method} requested: ${m.title ?? "(questions)"}  -> auto-cancelled`);
				send({ type: "extension_ui_response", id: m.id, cancelled: true });
				break;
			default:
				if (!raw) console.log(`ui request ${m.method}`);
		}
	} else if (m.type === "response" && m.command === "get_available_commands") {
		const names: string[] = (m.data?.commands ?? []).map((c: any) => c.name);
		available = new Set(names);
		availResolve?.();
		const mine = names.filter(n => cmds.some(c => c.replace(/^\//, "").split(/\s+/)[0] === n));
		console.log(`commands registered: ${names.length} total; requested found: ${mine.join(", ") || "(none of the requested)"}`);
		for (const n of ["extension_error"]) void n;
	} else if (m.type === "response" && m.success === false) {
		console.log(`response error [${m.command}]: ${m.error ?? JSON.stringify(m).slice(0, 300)}`);
	} else if (m.type === "prompt_result") {
		console.log(`prompt_result ${m.id}: status=${m.status} agentInvoked=${m.agentInvoked}`);
		resolvers.get(m.id)?.();
	} else if (/extension.*(error|failed)/i.test(m.type ?? "") || m.type === "extension_error") {
		console.log(`EXTENSION ERROR: ${JSON.stringify(m).slice(0, 600)}`);
	} else if (m.type === "agent_start") {
		// A slash command that is not registered falls through to the LLM. Never let that bill a model call.
		agentStarted = true;
		console.log("WARNING: an agent turn started (unregistered command?) -> aborting");
		send({ type: "abort" });
	} else if (!raw && m.type && !["available_commands_update", "response", "agent_start", "agent_end", "turn_start", "turn_end"].includes(m.type)) {
		seen.push(m.type);
	}
}

async function pump(stream: ReadableStream<Uint8Array>, tag: string) {
	let buf = "";
	for await (const chunk of stream) {
		buf += dec.decode(chunk, { stream: true });
		let nl = buf.indexOf("\n");
		while (nl >= 0) {
			const line = buf.slice(0, nl);
			buf = buf.slice(nl + 1);
			if (tag === "out") handle(line);
			else if (line.trim()) {
				if (/Failed to load extension/i.test(line)) loadFailure = true;
				console.log(`stderr: ${line.slice(0, 400)}`);
			}
			nl = buf.indexOf("\n");
		}
	}
}
void pump(proc.stdout, "out");
void pump(proc.stderr, "err");

const t0 = Date.now();
while (!ready && Date.now() - t0 < 30_000) await sleep(100);
if (!ready) {
	console.log("FAIL: omp never reported ready (see stderr above)");
	proc.kill();
	process.exit(1);
}
console.log(`ready after ${Date.now() - t0} ms`);
await sleep(Math.min(wait, 1500)); // let session_start handlers run
const availP = new Promise<void>(r => (availResolve = r));
send({ id: "cmds", type: "get_available_commands" });
await Promise.race([availP, sleep(10_000)]);
let failed = loadFailure;
for (const c of cmds) {
		if (!available || !available.has(cmdName(c))) {
		console.log(`SKIP ${c}: not a registered command (extension failed to load or name differs); not sending so the LLM is never invoked`);
		failed = true;
		continue;
	}
	const id = `c${++pendingCmd}`;
	console.log(`> ${c}`);
	const done = new Promise<void>(r => resolvers.set(id, r));
	send({ id, type: "prompt", message: c });
	await Promise.race([done, sleep(Math.max(wait, 5000))]);
	await sleep(300);
}
await sleep(500);
if (seen.length && !raw) console.log(`(other frame types seen: ${[...new Set(seen)].join(", ")})`);
proc.kill();
const bad = failed || loadFailure || agentStarted;
console.log(bad ? "headless: FAIL" : "headless: OK");
process.exit(bad ? 1 : 0);
