/**
 * Headless render of every chrome / render / status-line building block at widths 120, 80, 40.
 * Prints each component as plain text (ANSI stripped) with a `<<OVERFLOW>` flag when a row is wider than the
 * render width. Run from any directory where `@oh-my-pi/pi-tui` resolves:
 *   bun render-catalogue.ts            # everything
 *   bun render-catalogue.ts track      # only samples whose name contains "track"
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import { Text, visibleWidth } from "@oh-my-pi/pi-tui";
import * as chrome from "@oh-my-pi/pi-tui/chrome";
import { renderAsciiBar } from "@oh-my-pi/pi-tui/chrome/format";
import { QrCode, renderQrHalfBlocks } from "@oh-my-pi/pi-tui/chrome/qrcode";
import { StatusNotice } from "@oh-my-pi/pi-tui/chrome/status-notice";
import * as render from "@oh-my-pi/pi-tui/render";
import { ALL_SEGMENT_IDS, getSeparator } from "@oh-my-pi/pi-tui/status-line";
import { initThemeSync, theme } from "@oh-my-pi/pi-tui/theme";

initThemeSync(); // standalone only: inside omp the theme is already live (and `ctx.ui.theme` is the same object)

const filter = process.argv[2]?.toLowerCase();
const WIDTHS = [120, 80, 40];

/** Anything with a render(width) is enough for the harness. */
type Renderable = { render(width: number): readonly string[] };
const lines = (fn: (width: number) => string[]): Renderable => ({ render: fn });

function show(name: string, component: Renderable, widths: number[] = WIDTHS): void {
	if (filter && !name.toLowerCase().includes(filter)) return;
	for (const width of widths) {
		const rows = component.render(width);
		console.log(`--- ${name} @${width} (${rows.length} rows)`);
		for (const row of rows) {
			const w = visibleWidth(row);
			console.log(`|${Bun.stripANSI(row)}${w > width ? `   <<OVERFLOW ${w}>` : ""}`);
		}
	}
}

// ── chrome ────────────────────────────────────────────────────────────────
show("chrome.DynamicBorder", new chrome.DynamicBorder());
show(
	"chrome.MessageDividerComponent",
	new chrome.MessageDividerComponent({ label: () => "context compacted", labelColor: "muted" }),
);
show(
	"chrome.renderSegmentTrack",
	lines(() => [
		chrome.renderSegmentTrack([{ label: "plan" }, { label: "build" }, { label: "verify" }, { label: "ship" }], 1),
	]),
);
show("chrome.StatusNotice", new StatusNotice("Copied to clipboard", { styleFn: t => theme.fg("dim", t) }));
show(
	"chrome.MessageNoticeComponent",
	new chrome.MessageNoticeComponent({
		presentation: () => ({
			header: "Retrying request (2/5)",
			icon: theme.status.warning,
			body: new Text("503 from provider", 0, 0),
		}),
		nativePresentation: () => ({ head: [{ t: "Retrying request (2/5)" }] }),
		role: "omp.notice.demo",
		severity: "warning",
	}),
);
show(
	"chrome.formatErrorBlock",
	lines(w =>
		chrome.formatErrorBlock(`Error: ${"x".repeat(70)}\nsecond line`, w - 2, 3, line => theme.fg("error", line)).split("\n"),
	),
);
show(
	"chrome.keyHint+rawKeyHint",
	lines(() => [
		`${chrome.keyHint("tui.select.confirm", "select")}  ${chrome.rawKeyHint(["up", "down"], "navigate")}  ${chrome.rawKeyHint("escape", "close")}`,
	]),
	[80],
);
show(
	"chrome.context-thresholds",
	lines(() =>
		[10, 55, 75, 95].map(pct => {
			const level = chrome.getContextUsageLevel(pct, 200_000);
			return `${theme.fg(chrome.getContextUsageThemeColor(level), chrome.formatContextUsage(pct, 200_000))}  (${level})`;
		}),
	),
	[80],
);
show(
	"chrome.format.renderAsciiBar",
	lines(w => [renderAsciiBar(0.42, Math.min(24, w - 8)), renderAsciiBar(1, 24), renderAsciiBar(undefined, 24)]),
	[80],
);
show(
	"chrome.overlay-box (topBorder/row/divider/bottomBorder)",
	lines(w => [
		chrome.topBorder(w, "Title"),
		chrome.row(theme.fg("text", "row content"), w),
		chrome.divider(w),
		chrome.row(theme.fg("muted", "second"), w),
		chrome.bottomBorder(w),
	]),
);
{
	const panel = new chrome.OverlayPanel("Panel title");
	panel.addChild(new Text("Body text inside the panel", 0, 0));
	show("chrome.OverlayPanel", panel);
}
show(
	"chrome.renderDiff",
	lines(() => chrome.renderDiff("@@ -1,3 +1,3 @@\n context\n-old line\n+new line\n context").split("\n")),
	[80],
);
show("chrome.QR (renderQrHalfBlocks)", lines(() => renderQrHalfBlocks(QrCode.encodeText("https://omp.sh"), { margin: 1 })), [80]);
show(
	"chrome.TranscriptStatusBlock",
	new chrome.TranscriptStatusBlock([
		{
			parts: [
				{ text: theme.status.success, color: "success" },
				{ text: "Indexed 120 files", color: "text" },
				{ text: "2.1s", color: "dim" },
			],
		},
	]),
);

// ── render ────────────────────────────────────────────────────────────────
show(
	"render.renderStatusLine",
	lines(() => [
		render.renderStatusLine(
			{
				icon: "success",
				title: "Index",
				description: "workspace",
				meta: ["120 files", "2.1s"],
				badge: { label: "done", color: "success" },
			},
			theme,
		),
		render.renderStatusLine({ icon: "running", spinnerFrame: 3, title: "Build", description: "cargo build --release", meta: ["12s"] }, theme),
		render.renderStatusLine(
			{ icon: "error", title: "Test", description: "3 failed", badge: { label: "failed", color: "error" } },
			theme,
		),
	]),
);
show(
	"render.formatStatusIcon (all)",
	lines(() =>
		(["success", "done", "error", "warning", "info", "pending", "running", "aborted"] as const).map(
			s => `${render.formatStatusIcon(s, theme)} ${s}`,
		),
	),
	[80],
);
show(
	"render.renderOutputBlock",
	lines(w =>
		render.renderOutputBlock(
			{
				header: render.renderStatusLine({ icon: "success", title: "Run", description: "bun test" }, theme),
				state: "success",
				sections: [
					{ lines: ["12 pass", "0 fail"] },
					{ label: "stderr", lines: ["warn: slow test"], separator: true },
				],
				width: w,
			},
			theme,
		),
	),
);
show(
	"render.framedToolCard",
	render.framedToolCard(theme, () => ({
		status: { icon: "success", title: "Read", description: "src/index.ts", meta: ["120 lines"] },
		phase: "success",
		body: ["line one", "line two"],
	})),
);
show(
	"render.plainToolCard",
	render.plainToolCard(theme, () => ({
		status: { icon: "running", title: "Grep", description: "TODO" },
		phase: "running",
		body: ["3 matches so far"],
	})),
);
show(
	"render.renderTreeList",
	lines(() =>
		render.renderTreeList(
			{ items: ["alpha", "beta", "gamma", "delta"], expanded: false, maxCollapsed: 2, itemType: "item", renderItem: item => item },
			theme,
		),
	),
	[80],
);
show(
	"render.renderFileList",
	lines(() =>
		render.renderFileList(
			{ files: [{ path: "src/a.ts", meta: "+12 -3" }, { path: "src/ui", isDirectory: true }, { path: "README.md" }], showIcons: true },
			theme,
		),
	),
	[80],
);
show(
	"render.renderCodeCell",
	lines(w =>
		render.renderCodeCell(
			{ code: "const x = 1;\nconsole.log(x);", language: "ts", title: "Cell", status: "complete", duration: 120, output: "1", width: w },
			theme,
		),
	),
);
show("render.WidthAwareText", new render.WidthAwareText(w => render.truncateToWidth("wide ".repeat(30), w), 1, 0));

// ── status-line ───────────────────────────────────────────────────────────
show(
	"status-line.getSeparator (every style)",
	lines(() =>
		(["powerline", "powerline-thin", "slash", "pipe", "block", "none", "ascii"] as const).map(style => {
			const sep = getSeparator(style, theme);
			return `${style.padEnd(15)} left=${JSON.stringify(sep.left)} right=${JSON.stringify(sep.right)} caps=${sep.endCaps ? "yes" : "no"}`;
		}),
	),
	[120],
);
show("status-line.ALL_SEGMENT_IDS", lines(() => [ALL_SEGMENT_IDS.join(", ")]), [120]);
