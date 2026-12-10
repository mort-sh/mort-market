/**
 * Render every built-in status-line segment against a stub SegmentContext (plain text, ANSI stripped).
 * Shows what each segment id looks like in the active symbol preset and which ones hide without data.
 * `status` is the ONLY segment an extension feeds (via ctx.ui.setStatus). Segments that need a live session
 * (e.g. `model`) throw against the stub and are reported as ERR - that is expected.
 *   bun status-segments.ts
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import { ALL_SEGMENT_IDS, renderSegment, type SegmentContext } from "@oh-my-pi/pi-tui/status-line";
import { initThemeSync } from "@oh-my-pi/pi-tui/theme";

initThemeSync();

// Only the fields the segments read; everything else is cast away. Extend if you want `model`, `subagents`, ...
const stub = {
	width: 120,
	options: {},
	now: new Date("2026-01-01T12:34:00"),
	hostname: "box",
	compactThinkingLevel: false,
	activeRepo: null,
	planMode: null,
	prewalk: null,
	loopMode: null,
	goalMode: null,
	vibeMode: null,
	vim: null,
	collab: null,
	stream: null,
	recording: false,
	usageStats: {
		input: 12000,
		output: 3400,
		cacheRead: 50000,
		cacheWrite: 0,
		totalTokens: 15400,
		orchestrationInput: 0,
		orchestrationOutput: 0,
		orchestrationCacheRead: 0,
		premiumRequests: 0,
		cost: 0.42,
		tokensPerSecond: 55,
	},
	contextPercent: 41.5,
	contextTokens: 83000,
	contextWindow: 200000,
	autoCompactEnabled: true,
	compactionSpeculation: "idle",
	speculationBlinkOn: false,
	subagentCount: 0,
	activeMs: 65000,
	turnElapsedMs: null,
	git: { branch: "main", status: { staged: 1, unstaged: 2, untracked: 0 }, pr: null },
	worktree: null,
	usage: null,
	hookStatuses: ["Indexer ready", "Tests passing"], // what ctx.ui.setStatus(key, text) feeds, sorted by key
	session: {
		sessionManager: { getSessionName: () => "demo session", getSessionId: () => "abc" },
		state: { messages: [] },
		isStreaming: false,
		isAutoThinking: false,
	},
} as unknown as SegmentContext;

for (const id of ALL_SEGMENT_IDS) {
	try {
		const rendered = renderSegment(id, stub);
		console.log(id.padEnd(14), rendered.visible ? JSON.stringify(Bun.stripANSI(rendered.content)) : "(hidden)");
	} catch (error) {
		console.log(id.padEnd(14), "ERR", String(error).slice(0, 70));
	}
}
