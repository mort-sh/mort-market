#!/usr/bin/env bun
/**
 * The catalog end to end on the installed omp: `bun scripts/catalog-integration.ts [--keep]`.
 *
 * In a throwaway HOME (your omp home is never read or written) it clones this repository's HEAD without submodules,
 * as omp clones a marketplace, then:
 *
 * 1. `omp plugin marketplace add` that clone and `omp plugin install` every entry of `.omp-plugin/marketplace.json`
 *    (the extensions from their pinned GitHub commits); `omp plugin doctor` must report no errors.
 * 2. omp starts in RPC mode with all of them on a stub OpenAI-compatible model served from 127.0.0.1: each extension's
 *    tools must be offered to the model, its slash commands listed, every `omp-tui` skill listed (`/skill:<name>`), and a prompt must
 *    complete with every extension loaded.
 * 3. omp's log must hold no error from loading or running an extension.
 *
 * The Catalog integration workflow runs it against the newest omp daily and on every pull request. Each extension repo
 * tests its own behaviour in depth (its `scripts/omp-integration.ts`); this checks the pins users install, together.
 * Exit codes: 0 passed, 1 failed, 2 usage or setup error.
 */
import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseArgs } from "node:util";

const ROOT = path.resolve(import.meta.dir, "..");
const MARKETPLACE = "mort-market";

/** What each extension registers in omp. */
export const EXPECTED: Record<string, { tools?: string[]; commands?: string[] }> = {
	"omp-sidebar-extension": { commands: ["filetree", "filetree-config"] },
	"omp-worktrunk-extension": { tools: ["worktrunk"], commands: ["wt-manage", "wt-ui"] },
	"omp-software-factory": {
		tools: ["factory_status", "factory_claim", "factory_close", "factory_discover"],
		commands: ["factory"],
	},
	"omp-portkey-integration": {},
	"omp-graphify": { tools: ["code_graph"], commands: ["graphify"] },
};

class UsageError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function run(command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
	const result = spawnSync(command, args, { ...options, encoding: "utf8" });
	return { code: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "", error: result.error };
}

/** The catalog's entry names, in order. */
export function entryNames(catalog: unknown): string[] {
	if (!isRecord(catalog) || !Array.isArray(catalog.plugins)) throw new UsageError("the omp catalog has no plugins");
	return catalog.plugins.map((entry, index) => {
		if (!isRecord(entry) || typeof entry.name !== "string") throw new UsageError(`plugins[${index}] has no name`);
		return entry.name;
	});
}

/** The `omp-tui` bundle's skill names: its directories under skills/omp-tui. */
function bundleSkills(root: string): string[] {
	const dir = path.join(root, "skills", "omp-tui");
	return fs
		.readdirSync(dir, { withFileTypes: true })
		.filter(entry => entry.isDirectory() && fs.existsSync(path.join(dir, entry.name, "SKILL.md")))
		.map(entry => entry.name);
}

/** A stand-in OpenAI-compatible model that answers every chat request with a fixed line. */
function startStubModel(): { port: number; stop(): void } {
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			const url = new URL(request.url);
			if (request.method === "GET" && url.pathname.endsWith("/models")) {
				return Response.json({ object: "list", data: [{ id: "stub-model", object: "model" }] });
			}
			if (request.method !== "POST" || !url.pathname.endsWith("/chat/completions")) {
				return new Response("not found", { status: 404 });
			}
			const chunk = (fields: object) =>
				`data: ${JSON.stringify({ id: "chatcmpl-catalog", object: "chat.completion.chunk", created: 0, model: "stub-model", ...fields })}\n\n`;
			const body = [
				chunk({
					choices: [{ index: 0, delta: { role: "assistant", content: "catalog reply" }, finish_reason: null }],
				}),
				chunk({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }),
				chunk({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 2 } }),
				"data: [DONE]\n\n",
			].join("");
			return new Response(body, { headers: { "content-type": "text/event-stream" } });
		},
	});
	return { port: server.port ?? 0, stop: () => server.stop(true) };
}

/** `omp --mode rpc` with line-delimited JSON frames. */
async function rpcSession(args: string[], options: { cwd: string; env: NodeJS.ProcessEnv }) {
	const child = spawn("omp", args, { ...options, stdio: ["pipe", "pipe", "pipe"] });
	const frames: Record<string, unknown>[] = [];
	let stderr = "";
	let buffer = "";
	child.stdout.setEncoding("utf8");
	child.stdout.on("data", (data: string) => {
		buffer += data;
		for (let index = buffer.indexOf("\n"); index >= 0; index = buffer.indexOf("\n")) {
			try {
				const frame: unknown = JSON.parse(buffer.slice(0, index));
				if (isRecord(frame)) frames.push(frame);
			} catch {
				// Not a frame.
			}
			buffer = buffer.slice(index + 1);
		}
	});
	child.stderr.setEncoding("utf8");
	child.stderr.on("data", (data: string) => {
		stderr += data;
	});
	let nextId = 0;
	const waitFor = async (predicate: (frame: Record<string, unknown>) => boolean, what: string, ms = 120_000) => {
		const end = Date.now() + ms;
		for (;;) {
			const frame = frames.find(predicate);
			if (frame) return frame;
			if (child.exitCode !== null) throw new Error(`omp exited (${child.exitCode}) waiting for ${what}`);
			if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
			await Bun.sleep(25);
		}
	};
	const send = (command: Record<string, unknown>) => {
		const id = `catalog-${++nextId}`;
		child.stdin.write(`${JSON.stringify({ ...command, id })}\n`);
		return id;
	};
	await waitFor(frame => frame.type === "ready", "omp to start");
	return {
		stderr: () => stderr,
		async request(command: Record<string, unknown>): Promise<Record<string, unknown>> {
			const id = send(command);
			const response = await waitFor(f => f.type === "response" && f.id === id, String(command.type));
			if (response.success !== true) throw new Error(`${command.type} failed: ${JSON.stringify(response.error)}`);
			return isRecord(response.data) ? response.data : {};
		},
		async prompt(message: string): Promise<unknown> {
			const id = send({ type: "prompt", message });
			return (await waitFor(f => f.type === "prompt_result" && f.id === id, "the prompt's result")).status;
		},
		async close() {
			const exited = new Promise(resolve => child.once("exit", resolve));
			child.stdin.end();
			if (child.exitCode === null) await Promise.race([exited, Bun.sleep(5_000)]);
			if (child.exitCode === null) child.kill("SIGKILL");
		},
	};
}

/** Error lines in omp's logs about loading or running extensions. */
function logErrors(home: string): string[] {
	const dir = path.join(home, ".omp", "logs");
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.flatMap(file => fs.readFileSync(path.join(dir, file), "utf8").split("\n"))
		.filter(line => line.includes('"level":"error"') && /extension|plugin/i.test(line));
}

async function main(): Promise<number> {
	const { values } = parseArgs({
		options: { keep: { type: "boolean", default: false }, help: { type: "boolean", short: "h", default: false } },
		strict: true,
	});
	if (values.help) {
		console.log("Usage: bun scripts/catalog-integration.ts [--keep]\n\nInstalls every catalog entry from a clone of");
		console.log("HEAD into a throwaway omp home and checks them together in a real omp session (see the script).");
		return 0;
	}
	const version = run("omp", ["--version"]);
	if (version.error || version.code !== 0) throw new UsageError("omp is not on PATH");
	console.error(`catalog-integration: ${version.stdout.trim()} (bun ${Bun.version})`);

	const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-integration-"));
	const home = path.join(scratch, "home");
	const agentDir = path.join(home, ".omp", "agent");
	const project = path.join(scratch, "project");
	const clone = path.join(scratch, MARKETPLACE);
	fs.mkdirSync(agentDir, { recursive: true });
	fs.mkdirSync(project);
	const env: NodeJS.ProcessEnv = {
		PATH: process.env.PATH,
		HOME: home,
		PI_CODING_AGENT_DIR: agentDir,
		TMPDIR: process.env.TMPDIR,
		TERM: "dumb",
		NO_COLOR: "1",
		DO_NOT_TRACK: "1",
		CI: process.env.CI,
	};
	const stub = startStubModel();
	let failures = 0;
	const check = (pass: boolean, message: string, detail = "") => {
		console.error(`  ${pass ? "ok  " : "FAIL"}  ${message}`);
		if (!pass) {
			failures++;
			if (detail) console.error(detail.replace(/^/gm, "        "));
		}
	};
	let session: Awaited<ReturnType<typeof rpcSession>> | undefined;
	try {
		const cloned = run("git", ["clone", "--quiet", "--no-recurse-submodules", ROOT, clone]);
		if (cloned.code !== 0) throw new UsageError(`git clone failed: ${cloned.stderr.trim()}`);
		if (run("git", ["init", "-q", project]).code !== 0) throw new UsageError("git init failed");
		const names = entryNames(
			JSON.parse(fs.readFileSync(path.join(clone, ".omp-plugin", "marketplace.json"), "utf8")),
		);
		if (names.includes("omp-graphify")) {
			// code_graph is offered only in projects with a graph. Seed one without requiring the graphify CLI in CI.
			const graphDir = path.join(project, "graphify-out");
			fs.mkdirSync(graphDir);
			fs.writeFileSync(path.join(project, "hello.ts"), 'export const greeting = "hello";\n');
			fs.writeFileSync(
				path.join(graphDir, "graph.json"),
				JSON.stringify({
					nodes: [{ id: "hello_greeting", label: "greeting", file_type: "code", source_file: "hello.ts", source_location: "L1" }],
					links: [],
				}),
			);
			fs.writeFileSync(path.join(agentDir, "omp-graphify.json"), JSON.stringify({ auto: "off" }));
		}
		fs.writeFileSync(
			path.join(agentDir, "models.yml"),
			`${JSON.stringify({ providers: { stub: { baseUrl: `http://127.0.0.1:${stub.port}/v1`, api: "openai-completions", apiKey: "sk-catalog", models: [{ id: "stub-model", name: "Stub", contextWindow: 128_000, maxTokens: 4_096 }] } } }, null, 2)}\n`,
		);

		console.error("install");
		const added = run("omp", ["plugin", "marketplace", "add", clone], { cwd: project, env });
		check(added.code === 0, "omp plugin marketplace add", `${added.stdout}${added.stderr}`.trim());
		if (added.code !== 0) return 1;
		for (const name of names) {
			const installed = run("omp", ["plugin", "install", `${name}@${MARKETPLACE}`], { cwd: project, env });
			check(
				installed.code === 0,
				`omp plugin install ${name}@${MARKETPLACE}`,
				`${installed.stdout}${installed.stderr}`,
			);
		}
		const doctor = run("omp", ["plugin", "doctor"], { cwd: project, env });
		const errors = /(\d+) errors?/.exec(doctor.stdout)?.[1];
		check(doctor.code === 0 && errors === "0", `omp plugin doctor: ${errors ?? "?"} errors`, doctor.stdout);

		console.error("session");
		session = await rpcSession(
			["--mode", "rpc", "--no-ui", "--model", "stub/stub-model", "--no-session", "--no-title"],
			{
				cwd: project,
				env,
			},
		);
		const state = await session.request({ type: "get_state" });
		const tools = Array.isArray(state.dumpTools) ? state.dumpTools.filter(isRecord).map(tool => tool.name) : [];
		const listed = await session.request({ type: "get_available_commands" });
		const commands = Array.isArray(listed.commands) ? listed.commands.filter(isRecord) : [];
		for (const name of names) {
			for (const tool of EXPECTED[name]?.tools ?? []) check(tools.includes(tool), `${name}: tool ${tool}`);
			for (const command of EXPECTED[name]?.commands ?? []) {
				check(
					commands.some(entry => entry.name === command && entry.source === "extension"),
					`${name}: command /${command}`,
				);
			}
		}
		if (names.includes("omp-tui")) {
			for (const skill of bundleSkills(clone)) {
				const found = commands.some(entry => entry.name === `skill:${skill}` && entry.source === "skill");
				check(found, `omp-tui: skill ${skill}`);
			}
		}
		const status = await session.prompt("Say hello");
		check(status === "completed", `a prompt with every entry loaded: ${String(status)}`);
	} finally {
		await session?.close();
		stub.stop();
		const errors = logErrors(home);
		check(errors.length === 0, "omp logged no extension errors", errors.slice(0, 20).join("\n"));
		if (failures > 0 && session?.stderr().trim()) console.error(`omp stderr:\n${session.stderr().trim()}`);
		if (values.keep) console.error(`kept ${scratch}`);
		else fs.rmSync(scratch, { recursive: true, force: true });
	}
	console.error(failures === 0 ? "catalog-integration: passed" : `catalog-integration: ${failures} failed`);
	return failures === 0 ? 0 : 1;
}

if (import.meta.main) {
	try {
		process.exit(await main());
	} catch (error) {
		console.error(`catalog-integration: ${error instanceof Error ? error.message : String(error)}`);
		process.exit(
			error instanceof UsageError || String((error as { code?: unknown }).code).startsWith("ERR_PARSE") ? 2 : 1,
		);
	}
}
