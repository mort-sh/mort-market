/**
 * Render every template in assets/ headlessly (fake host + REAL pi-tui Theme) at 120/80/40 columns and fail on overflow.
 *
 *   bun scripts/preview-templates.ts                 # summary table, exit 1 if any row is wider than its width
 *   bun scripts/preview-templates.ts --show          # also print every render (plain text; FAKE_HOST_COLOR=1 for ANSI)
 *   bun scripts/preview-templates.ts job-tracker     # only the named templates
 *
 * Copy a scenario block as the starting point for testing your own extension: load it with FakeHost, emit events, run
 * commands, drive overlays with host.press("down", "enter"), then checkWidths(component, [120, 80, 40]).
 * Needs the skill-root tsconfig.json (paths -> the global bun install) when run from inside a skills directory.
 */
import { checkWidths, FakeHost, stripAnsi } from "./fake-host";

const args = process.argv.slice(2);
const show = args.includes("--show");
const only = args.filter(a => !a.startsWith("--"));
const WIDTHS = [120, 80, 40];

interface Row {
	template: string;
	surface: string;
	ok: boolean;
}
const rows: Row[] = [];
const run = (template: string) => only.length === 0 || only.includes(template);
const check = (template: string, surface: string, component: unknown, widths = WIDTHS) => {
	const ok = widths.every(w => checkWidths(component, [w], show, `${template}/${surface}`));
	rows.push({ template, surface, ok });
};

if (run("status-widget")) {
	const host = await FakeHost.load(() => import("../assets/status-widget"));
	await host.emit("session_start");
	for (const [tool, isError] of [
		["read", false],
		["bash", true],
		["edit", false],
	] as const) {
		await host.emit("tool_execution_start", { toolName: tool });
		await host.emit("tool_execution_end", { toolName: tool, isError });
	}
	await host.emit("tool_execution_start", { toolName: "a-tool-with-a-very-long-name-to-force-truncation" });
	await host.emit("turn_end");
	for (const detail of ["full", "compact", "minimal"]) {
		await host.run("acme-ui", `detail ${detail}`);
		check("status-widget", `widget:${detail}`, host.widget("acme-status"));
	}
	await host.newSession();
	rows.push({ template: "status-widget", surface: "survives /new", ok: host.captured.widgets.has("acme-status") });
	await host.run("acme-ui", "position above");
	rows.push({
		template: "status-widget",
		surface: "completions",
		ok: host.complete("acme-ui", "detail f")?.[0]?.value === "detail full ",
	});
	host.shutdown();
}

if (run("live-dashboard")) {
	const host = await FakeHost.load(() => import("../assets/live-dashboard"));
	await host.emit("session_start");
	await host.emit("agent_start");
	await Bun.sleep(1200);
	check("live-dashboard", "widget:busy", host.widget("acme-dash"));
	await host.newSession();
	await Bun.sleep(1100);
	rows.push({
		template: "live-dashboard",
		surface: "survives /new (timers restart)",
		ok:
			host.captured.widgets.has("acme-dash") &&
			host.timers.size >= 1 &&
			host.widget("acme-dash").render(80).length >= 3,
	});
	await host.emit("agent_end");
	await host.run("dash", "off");
	rows.push({ template: "live-dashboard", surface: "timers cleaned", ok: host.timers.size === 0 });
	host.shutdown();
}

if (run("picker-command")) {
	const host = await FakeHost.load(() => import("../assets/picker-command"));
	const done = host.run("pick");
	await Bun.sleep(20);
	check("picker-command", "overlay", host.captured.customs[0].component, [100, 64, 44]);
	await host.press("enter");
	await done;
	rows.push({
		template: "picker-command",
		surface: "enter selects",
		ok: host.captured.notifications[0]?.message === "Picked: review",
	});
	host.shutdown();
}

if (run("settings-panel")) {
	const host = await FakeHost.load(() => import("../assets/settings-panel"));
	await host.emit("session_start");
	const done = host.run("acme-settings");
	await Bun.sleep(20);
	check("settings-panel", "overlay", host.captured.customs[0].component, [100, 70, 44]);
	await host.press("down", "enter"); // cycle "Detail": compact -> full
	await host.press("escape");
	await done;
	await Bun.sleep(50); // onChange persists (async fs write) before applying
	rows.push({
		template: "settings-panel",
		surface: "change applied live",
		ok: host.captured.status.get("acme")?.includes("full") === true,
	});
	host.shutdown();
}

if (run("tool-renderer")) {
	const host = await FakeHost.load(() => import("../assets/tool-renderer"));
	const tool = host.tools.get("acme_scan");
	const theme = host.ctx.ui.theme;
	const cwd = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
	const res = await tool.execute("t1", { pattern: "status|widget", limit: 12 }, undefined, undefined, {
		...host.ctx,
		cwd,
	});
	const options = { expanded: false, isPartial: false };
	const partial = { ...res, details: { ...res.details, done: false } };
	const error = { content: [{ type: "text", text: "boom\nstack" }], isError: true };
	check("tool-renderer", "call", tool.renderCall({ pattern: "TODO", path: "src" }, options, theme));
	check("tool-renderer", "call:streaming", tool.renderCall({}, { ...options, isPartial: true }, theme));
	check("tool-renderer", "result:partial", tool.renderResult(partial, { ...options, isPartial: true }, theme));
	check("tool-renderer", "result:collapsed", tool.renderResult(res, options, theme));
	check("tool-renderer", "result:expanded", tool.renderResult(res, { ...options, expanded: true }, theme));
	check("tool-renderer", "result:error", tool.renderResult(error, options, theme));
	host.shutdown();
}

if (run("job-tracker")) {
	const host = await FakeHost.load(() => import("../assets/job-tracker"));
	await host.emit("session_start");
	await host.run("jobs", "demo");
	await Bun.sleep(1500);
	check("job-tracker", "widget:running", host.widget("acme-jobs"), [120, 80, 56, 40, 30]);
	await host.newSession();
	rows.push({ template: "job-tracker", surface: "survives /new", ok: host.captured.widgets.has("acme-jobs") });
	await host.emit("session_shutdown");
	rows.push({
		template: "job-tracker",
		surface: "widget removed on shutdown",
		ok: !host.captured.widgets.has("acme-jobs"),
	});
	host.shutdown();
}

if (run("log-viewer")) {
	const host = await FakeHost.load(() => import("../assets/log-viewer"));
	await host.emit("session_start");
	const done = host.run("log", "demo");
	await Bun.sleep(30);
	const component = host.captured.customs[0].component;
	check("log-viewer", "overlay:follow", component, [140, 90, 60, 40, 24]);
	await host.press("up", "up", "enter");
	check("log-viewer", "overlay:detail", component, [140, 90, 60, 40, 24]);
	await host.press("/", "e", "r", "r", "enter");
	check("log-viewer", "overlay:filtered", component, [90, 40]);
	if (show) console.log(stripAnsi(component.render(90).join("\n")));
	await host.press("escape");
	await done;
	host.shutdown();
}

console.log(`\n${"template".padEnd(16)} ${"surface".padEnd(28)} result`);
for (const r of rows) console.log(`${r.template.padEnd(16)} ${r.surface.padEnd(28)} ${r.ok ? "ok" : "FAIL"}`);
const failed = rows.filter(r => !r.ok);
console.log(failed.length ? `\n${failed.length} FAILED` : `\nall ${rows.length} checks passed`);
process.exit(failed.length ? 1 : 0);
