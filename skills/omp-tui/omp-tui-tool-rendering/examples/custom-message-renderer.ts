/**
 * Custom message renderer: pi.sendMessage({ customType, content, details, display: true }) draws through
 * pi.registerMessageRenderer(customType, renderer).
 *
 *  - `content` is what the LLM sees (messages join the model context!) - keep it one short line.
 *  - `details` carries the rich payload the renderer draws; it is persisted and replayed on resume,
 *    so the renderer must tolerate older/foreign shapes (return undefined => host draws the default
 *    framed Markdown card with the customType label).
 *  - The returned component is mounted WITHOUT any host frame/background (unlike tool cards): draw your own
 *    Box if you want a card. It is rebuilt on expand toggle (Ctrl+O) and theme change - never cache it.
 */
import type { ExtensionAPI, MessageRenderer } from "@oh-my-pi/pi-coding-agent";
import { Box, Spacer, Text } from "@oh-my-pi/pi-tui";
import { formatDuration, renderStatusLine } from "@oh-my-pi/pi-tui/render";

const TYPE = "deploy-report";

interface Step {
	name: string;
	ok: boolean;
	ms: number;
	note?: string;
}
interface DeployDetails {
	env: string;
	steps: Step[];
}
const isDeployDetails = (d: unknown): d is DeployDetails =>
	typeof d === "object" && d !== null && typeof (d as DeployDetails).env === "string" && Array.isArray((d as DeployDetails).steps);

export const renderDeployReport: MessageRenderer<DeployDetails> = (message, options, theme) => {
	if (!isDeployDetails(message.details)) return undefined; // fall back to the default card
	const { env, steps } = message.details;
	const failed = steps.filter(s => !s.ok);
	const ok = failed.length === 0;
	const total = steps.reduce((sum, s) => sum + s.ms, 0);

	// Same box the host draws for default custom messages: tinted bg + rounded border + 1/1 padding.
	const box = new Box(1, 1, text => theme.bg("customMessageBg", text), {
		chars: theme.boxRound,
		color: text => theme.fg(ok ? "borderMuted" : "error", text),
	});
	box.addChild(
		new Text(
			renderStatusLine(
				{
					icon: ok ? "success" : "error",
					title: "Deploy",
					titleColor: "customMessageLabel",
					description: env,
					meta: [`${steps.length} steps`, formatDuration(total)],
				},
				theme,
			),
			0,
			0,
		),
	);
	const shown = options.expanded ? steps : failed.length > 0 ? failed : [];
	if (shown.length > 0) box.addChild(new Spacer(1));
	for (const step of shown) {
		const mark = theme.styledSymbol(step.ok ? "status.success" : "status.error", step.ok ? "success" : "error");
		const note = options.expanded && step.note ? `\n  ${theme.fg("dim", step.note)}` : "";
		box.addChild(new Text(`${mark} ${theme.fg("customMessageText", step.name)} ${theme.fg("dim", formatDuration(step.ms))}${note}`, 0, 0));
	}
	if (!options.expanded && steps.length > shown.length) {
		box.addChild(new Text(theme.fg("dim", `${steps.length - shown.length} steps passed (Ctrl+O to list)`), 0, 0));
	}

	return box;
};

export default function (pi: ExtensionAPI) {
	pi.registerMessageRenderer(TYPE, renderDeployReport);

	pi.registerCommand("deploy-report", {
		description: "Post a demo deploy report into the transcript",
		handler: async (args, _ctx) => {
			const env = args.trim() || "staging";
			const steps: Step[] = [
				{ name: "build", ok: true, ms: 41_200, note: "bun build --target=bun" },
				{ name: "migrate", ok: true, ms: 3_100, note: "3 migrations applied" },
				{ name: "healthcheck", ok: env !== "prod", ms: 12_000, note: env === "prod" ? "GET /healthz -> 503" : "GET /healthz -> 200" },
			];
			pi.sendMessage(
				{
					customType: TYPE,
					content: `Deploy to ${env} ${steps.every(s => s.ok) ? "succeeded" : "FAILED"} (${steps.length} steps)`,
					display: true,
					details: { env, steps } satisfies DeployDetails,
				},
				{ triggerTurn: false },
			);
		},
	});
}

export const previewMessages = [
	{
		customType: TYPE,
		content: "Deploy to prod FAILED (3 steps)",
		details: {
			env: "prod",
			steps: [
				{ name: "build", ok: true, ms: 41_200, note: "bun build --target=bun" },
				{ name: "migrate", ok: true, ms: 3_100, note: "3 migrations applied" },
				{ name: "healthcheck", ok: false, ms: 12_000, note: "GET /healthz -> 503" },
			],
		},
	},
	{ customType: TYPE, content: "Deploy to staging succeeded (older session, no details)" },
];
