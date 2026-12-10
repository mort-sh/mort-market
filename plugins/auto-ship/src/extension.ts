/**
 * auto-ship for omp: when the main agent settles, run the shared scripts/ship.sh
 * (identity + dirty-tree gates, completion classifier, stage → AI commit → push).
 * The Claude Code side of this plugin is hooks/hooks.json → hooks/ship-on-stop.sh.
 */
import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

const SHIP_SCRIPT = path.join(import.meta.dir, "..", "scripts", "ship.sh");
const SHIP_TIMEOUT_MS = 300_000;
const TRANSCRIPT_TAIL_MESSAGES = 30;

/** Text of one content block, when it is a text block. */
function blockText(part: unknown): string {
	if (!part || typeof part !== "object" || !("type" in part) || part.type !== "text") return "";
	return "text" in part && typeof part.text === "string" ? part.text : "";
}

/** Flatten the tail of the run's messages into plain "role: text" lines for the classifier. */
function transcriptText(messages: readonly unknown[]): string {
	const lines: string[] = [];
	for (const message of messages.slice(-TRANSCRIPT_TAIL_MESSAGES)) {
		if (!message || typeof message !== "object") continue;
		const role = "role" in message && typeof message.role === "string" ? message.role : "message";
		const content = "content" in message ? message.content : undefined;
		const text =
			typeof content === "string"
				? content
				: Array.isArray(content)
					? content.map(blockText).filter(Boolean).join("\n")
					: "";
		if (text) lines.push(`${role}: ${text}`);
	}
	return lines.join("\n");
}

export default function autoShip(pi: ExtensionAPI): void {
	// Nested omp runs started by auto-ship itself must never ship.
	if (process.env.AUTO_SHIP_ACTIVE === "1") return;

	let running = false;
	pi.on("agent_end", async (event, ctx) => {
		if (event.willContinue || running || ctx.agent?.kind === "sub") return;
		const dir = await fs.mkdtemp(path.join(os.tmpdir(), "auto-ship-"));
		const transcript = path.join(dir, "transcript.txt");
		await fs.writeFile(transcript, transcriptText(event.messages));
		const args = ["--harness", "omp", "--cwd", ctx.cwd, "--transcript", transcript];

		if (!ctx.hasUI) {
			// `omp -p` and other UI-less runs exit without awaiting agent_end handlers,
			// so ship from a detached process that outlives this one and cleans up after itself.
			const child = spawn("sh", ["-c", 'bash "$@"; rm -rf "$AUTO_SHIP_TMP"', "auto-ship", SHIP_SCRIPT, ...args], {
				cwd: ctx.cwd,
				detached: true,
				stdio: "ignore",
				env: { ...process.env, AUTO_SHIP_TMP: dir },
			});
			child.unref();
			return;
		}

		running = true;
		try {
			const result = await pi.exec("bash", [SHIP_SCRIPT, ...args], { cwd: ctx.cwd, timeout: SHIP_TIMEOUT_MS });
			const outcome = result.stdout.trim().split("\n").at(-1);
			if (outcome) ctx.ui.notify(outcome, outcome.includes("failed") ? "warning" : "info");
			else if (result.code !== 0) ctx.ui.notify(`auto-ship: exited ${result.code}`, "warning");
		} finally {
			running = false;
			await fs.rm(dir, { recursive: true, force: true });
		}
	});
}
