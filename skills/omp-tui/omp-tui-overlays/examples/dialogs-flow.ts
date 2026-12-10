/**
 * Confirm / choose flow with ONLY the built-in dialogs (no custom components).
 * Command: /release-flow
 *
 * Shows: select with descriptions, confirm (title + message), input, multi-line editor,
 * askDialog (multi-question, tabbed), approve (with the documented select fallback),
 * timeouts, AbortSignal, and the "undefined means cancelled" contract.
 */
import type { ExtensionAPI, ExtensionContext, ExtensionUISelectOption } from "@oh-my-pi/pi-coding-agent";

const BUMPS: ExtensionUISelectOption[] = [
	{ label: "patch", description: "Bug fixes only, safe to auto-merge" },
	{ label: "minor", description: "New features, backwards compatible" },
	{ label: "major", description: "Breaking changes - needs a migration note" },
];

/** select(): returns the chosen *label* (string), or undefined on Esc / abort / timeout-without-default. */
async function pickBump(ctx: ExtensionContext): Promise<string | undefined> {
	return ctx.ui.select("Version bump\nWhat kind of release is this?", BUMPS, {
		initialIndex: 0,
		helpText: "up/down move  enter pick  esc cancel", // replaces the default footer hint
	});
}

/** askDialog() only exists on interactive hosts; fall back to select() when it is absent. */
async function askScope(ctx: ExtensionContext): Promise<{ packages: string; verify: boolean } | undefined> {
	if (!ctx.ui.askDialog) {
		const packages = await ctx.ui.select("Which packages?", ["all", "changed"]);
		if (packages === undefined) return undefined;
		return { packages, verify: await ctx.ui.confirm("Verify", "Run the full test suite first?") };
	}
	const answer = await ctx.ui.askDialog([
		{
			id: "packages",
			header: "Scope", // tab label
			question: "Which packages should be released?",
			options: [
				{ label: "all", description: "Every package in the workspace" },
				{ label: "changed", description: "Only packages with a diff against main", preview: "```sh\nbun run release --changed\n```" },
			],
			recommended: 1, // pre-highlighted, shows "(Recommended)"
		},
		{
			id: "verify",
			question: "Run the test suite first?",
			options: [{ label: "Yes" }, { label: "No" }],
		},
	]);
	// undefined = cancelled; kind "chat" = user chose "Chat about this" instead of answering.
	if (!answer || answer.kind !== "submit") return undefined;
	const byId = new Map(answer.results.map(r => [r.id, r]));
	const packages = byId.get("packages");
	return {
		// A custom ("Other") answer lands in customInput, not selectedOptions.
		packages: packages?.customInput ?? packages?.selectedOptions[0] ?? "changed",
		verify: byId.get("verify")?.selectedOptions[0] === "Yes",
	};
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("release-flow", {
		description: "Demo: confirm/choose flow with the built-in dialogs",
		handler: async (_args, ctx) => {
			// hasUI can be true while custom UI is unsupported (RPC); the built-in dialogs are fine in RPC,
			// but bail out for headless print mode where every dialog resolves to its default.
			if (!ctx.hasUI) return;

			const bump = await pickBump(ctx);
			if (bump === undefined) return ctx.ui.notify("Release cancelled", "info");

			const scope = await askScope(ctx);
			if (!scope) return ctx.ui.notify("Release cancelled", "info");

			// input(): undefined = cancelled, "" = submitted empty.
			const tag = await ctx.ui.input("Tag name", `v1.2.3-${bump}`);
			if (tag === undefined) return;

			// editor(): Enter inserts newlines; Ctrl+Q / Ctrl+Enter submits; Esc cancels; Ctrl+G external editor.
			const notes = await ctx.ui.editor("Release notes", "## Changes\n\n- ", undefined, { promptStyle: false });
			if (notes === undefined) return;

			// confirm(): boolean. A timeout resolves to the default highlighted option (Yes) - so for destructive
			// actions do NOT pass `timeout`. Use `signal` to abort programmatically.
			const ok = await ctx.ui.confirm(
				`Publish ${tag || "(untagged)"}?`,
				`${scope.packages} packages, ${scope.verify ? "with" : "without"} tests.\n${notes.split("\n").length} lines of notes.`,
			);
			if (!ok) return ctx.ui.notify("Aborted before publish", "warning");

			// approve(): the tool-approval prompt (Approve / approve for session / Deny). Optional on the host.
			const verdict = ctx.ui.approve
				? await ctx.ui.approve({
						full: "Run publish\nbun publish --access public --tag latest",
						compact: "Run publish\nbun publish",
						session: "Approve publishing for this session",
					})
				: (await ctx.ui.select("Run publish?", ["Approve", "Deny"])) === "Approve"
					? "once"
					: "deny";
			if (verdict === "deny") return ctx.ui.notify("Publish denied", "warning");

			ctx.ui.notify(`Published ${tag}`, "info");
		},
	});
}
