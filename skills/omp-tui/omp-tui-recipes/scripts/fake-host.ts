/**
 * fake-host: run an omp extension WITHOUT omp. Gives it a fake `pi` + `ctx`, captures every UI call
 * (widgets, status, notify, select, custom overlays, tool renderers), and renders captured components
 * at any width so layout/overflow bugs show up in the terminal in seconds.
 *
 *   import { FakeHost, renderAt, checkWidths } from "./fake-host";
 *   const host = await FakeHost.load(() => import("../assets/status-widget"));
 *   await host.emit("session_start");
 *   host.print("acme-status", [120, 80, 40]);       // render widget at 3 widths, flag overflow
 *
 * Run the bundled demo:  bun scripts/preview-templates.ts [name...]   (see that file)
 * Uses a REAL pi-tui Theme (initThemeSync), so colours/glyphs are what omp prints. Settings go to a temp
 * PI_CODING_AGENT_DIR, never ~/.omp. Not a replacement for a live `omp -e` smoke test (no real TUI loop).
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

// Must be set BEFORE pi-utils is first imported (getAgentDir reads it once).
const AGENT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "omp-fake-host-"));
process.env.PI_CODING_AGENT_DIR = AGENT_DIR;

const tuiMod = await import("@oh-my-pi/pi-tui");
const { initThemeSync, visibleWidth } = tuiMod;
initThemeSync();
// `theme` is a live `export var`: read it AFTER initThemeSync (destructuring earlier would capture undefined).
export const theme = tuiMod.theme;
export { visibleWidth };
export const agentDir = AGENT_DIR;
process.on("exit", () => {
	try {
		fs.rmSync(AGENT_DIR, { recursive: true, force: true });
	} catch {}
});

type Any = any;
type Handler = (event: Any, ctx: Any) => unknown;

export interface Rendered {
	width: number;
	lines: string[];
	overflow: number[]; // indices of lines wider than `width`
}

/** Set FAKE_HOST_COLOR=1 to print the raw ANSI instead of plain text. */
const COLOR = process.env.FAKE_HOST_COLOR === "1";

/** Strip ANSI so overflow/visible text can be inspected. */
export const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;:]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "");

export function renderAt(component: Any, width: number): Rendered {
	const lines = [...(component.render(width) as readonly string[])];
	const overflow = lines.flatMap((l, i) => (visibleWidth(l) > width ? [i] : []));
	return { width, lines, overflow };
}

/** Render at several widths; returns false if any line overflows. Prints with a ruler when `log` is set. */
export function checkWidths(component: Any, widths: number[], log = true, title = ""): boolean {
	let ok = true;
	for (const w of widths) {
		const r = renderAt(component, w);
		if (r.overflow.length) ok = false;
		if (log) {
			console.log(
				`\n--- ${title} @ ${w} cols ${r.overflow.length ? `OVERFLOW rows ${r.overflow.join(",")}` : "ok"} (${r.lines.length} rows)`,
			);
			console.log(`${"".padEnd(w, "-")}|`);
			for (const [i, l] of r.lines.entries()) {
				console.log(
					`${COLOR ? l : stripAnsi(l)}${r.overflow.includes(i) ? `  <<< overflow ${visibleWidth(l)}` : ""}`,
				);
			}
			console.log(`${"".padEnd(w, "-")}|`);
		}
	}
	return ok;
}

export interface Captured {
	widgets: Map<string, { content: Any; options?: Any; component?: Any }>;
	status: Map<string, string | undefined>;
	notifications: { message: string; type?: string }[];
	selects: { title: string; options: Any[] }[];
	customs: { component: Any; options?: Any; done: (v: Any) => void; result: Promise<Any> }[];
}

export class FakeHost {
	readonly handlers = new Map<string, Handler[]>();
	readonly commands = new Map<string, Any>();
	readonly tools = new Map<string, Any>();
	readonly shortcuts = new Map<string, Any>();
	readonly entries: { customType: string; data: unknown }[] = [];
	readonly sent: Any[] = [];
	readonly captured: Captured = { widgets: new Map(), status: new Map(), notifications: [], selects: [], customs: [] };
	readonly timers = new Set<Any>();
	/** Answers for ctx.ui.select()/confirm()/input(); default: first option / true / undefined. */
	answers: { select?: (title: string, options: Any[]) => string | undefined; confirm?: boolean; input?: string } = {};
	renderRequests = 0;
	ctx!: Any;
	pi!: Any;
	tui: Any = { requestRender: () => void this.renderRequests++, terminal: { columns: 120, rows: 40 } };
	contextUsage: { tokens: number; contextWindow: number; percent: number } | undefined = {
		tokens: 61_000,
		contextWindow: 200_000,
		percent: 30.5,
	};

	static async load(factory: () => Promise<{ default: (pi: Any) => unknown }>): Promise<FakeHost> {
		const host = new FakeHost();
		host.build();
		const mod = await factory();
		await mod.default(host.pi);
		return host;
	}

	private build(): void {
		const zodMod = (globalThis as Any).__zod;
		const self = this;
		this.pi = {
			zod: zodMod,
			logger: { debug() {}, info() {}, warn() {}, error() {} },
			events: { on: () => () => {}, emit: () => {} },
			setLabel() {},
			on(event: string, handler: Handler) {
				const list = self.handlers.get(event) ?? [];
				list.push(handler);
				self.handlers.set(event, list);
			},
			registerCommand(name: string, opts: Any) {
				self.commands.set(name, opts);
			},
			registerTool(tool: Any) {
				self.tools.set(tool.name, tool);
			},
			registerShortcut(key: string, opts: Any) {
				self.shortcuts.set(key, opts);
			},
			registerMessageRenderer() {},
			registerFlag() {},
			getFlag: () => undefined,
			appendEntry(customType: string, data: unknown) {
				self.entries.push({ customType, data });
			},
			sendMessage(msg: Any, opts: Any) {
				self.sent.push({ msg, opts });
			},
			sendUserMessage(text: Any, opts: Any) {
				self.sent.push({ text, opts });
			},
			getActiveTools: () => [...self.tools.keys()],
			getAllTools: () => [...self.tools.values()].map(t => ({ name: t.name })),
			setActiveTools() {},
			exec: async () => ({ code: 0, stdout: "", stderr: "" }),
		};
		const ui = {
			theme,
			setWidget(key: string, content: Any, options?: Any) {
				if (content === undefined) {
					self.dispose(self.captured.widgets.get(key)?.component);
					self.captured.widgets.delete(key);
					return;
				}
				self.dispose(self.captured.widgets.get(key)?.component);
				const component = typeof content === "function" ? content(self.tui, theme) : undefined;
				self.captured.widgets.set(key, { content, options, component });
			},
			setStatus(key: string, text?: string) {
				self.captured.status.set(key, text);
			},
			notify(message: string, type?: string) {
				self.captured.notifications.push({ message, type });
			},
			async select(title: string, options: Any[]) {
				self.captured.selects.push({ title, options });
				return self.answers.select
					? self.answers.select(title, options)
					: typeof options[0] === "string"
						? options[0]
						: options[0]?.label;
			},
			async confirm() {
				return self.answers.confirm ?? true;
			},
			async input() {
				return self.answers.input;
			},
			custom(factory: Any, options?: Any) {
				let done!: (v: Any) => void;
				const result = new Promise<Any>(resolve => {
					done = resolve;
				});
				const record = { component: undefined as Any, options, done, result };
				self.captured.customs.push(record);
				Promise.resolve(
					factory(self.tui, theme, { matches: () => false, getKeys: () => [] }, (v: Any) => {
						self.dispose(record.component);
						done(v);
					}),
				).then(c => {
					record.component = c;
				});
				return result;
			},
			setEditorText() {},
			setWorkingMessage() {},
			setFooter() {},
			setHeader() {},
			setTitle() {},
			getToolsExpanded: () => false,
		};
		const timers = this.timers;
		this.ctx = {
			ui,
			hasUI: true,
			mode: "tui",
			cwd: process.cwd(),
			agent: { kind: "main", id: "Main", name: "main", depth: 0 },
			sessionManager: {
				getSessionId: () => "fake-session",
				getSessionFile: () => undefined,
				getBranch: () => [],
				getEntries: () => [],
			},
			modelRegistry: {},
			model: undefined,
			isIdle: () => true,
			hasPendingMessages: () => false,
			getContextUsage: () => self.contextUsage,
			getAsyncJobSnapshot: () => null,
			abort() {},
			shutdown() {},
			setInterval(cb: () => void, ms: number) {
				const t = setInterval(cb, ms);
				timers.add(t);
				return t;
			},
			setTimeout(cb: () => void, ms: number) {
				const t: Any = setTimeout(() => {
					timers.delete(t);
					cb();
				}, ms);
				timers.add(t);
				return t;
			},
			clearTimer(t: Any) {
				clearInterval(t);
				clearTimeout(t);
				timers.delete(t);
			},
			waitForIdle: async () => {},
		};
	}

	private dispose(component: Any): void {
		component?.dispose?.();
	}

	/** Fire an event at every handler (sequentially, awaiting each). Returns handler results. */
	async emit(event: string, payload: Record<string, unknown> = {}): Promise<unknown[]> {
		const out: unknown[] = [];
		for (const h of this.handlers.get(event) ?? []) out.push(await h({ type: event, ...payload }, this.ctx));
		return out;
	}

	/** Mimic /new or /resume: the host wipes (and dispose()s) every widget, then fires session_switch (NOT session_start). */
	async newSession(reason: "new" | "resume" | "fork" = "new"): Promise<void> {
		for (const w of this.captured.widgets.values()) this.dispose(w.component);
		this.captured.widgets.clear();
		await this.emit("session_switch", { reason });
	}

	/** Run a slash command as `/name args`. */
	async run(name: string, args = ""): Promise<void> {
		const cmd = this.commands.get(name);
		if (!cmd) throw new Error(`no command /${name}; have: ${[...this.commands.keys()].join(", ")}`);
		await cmd.handler(args, this.ctx);
	}

	/** Completion items for `/name <prefix>`. */
	complete(name: string, prefix: string): { value: string; label: string }[] | null {
		return this.commands.get(name)?.getArgumentCompletions?.(prefix) ?? null;
	}

	widget(key: string): Any {
		const w = this.captured.widgets.get(key);
		if (!w) throw new Error(`no widget "${key}"; have: ${[...this.captured.widgets.keys()].join(", ")}`);
		return w.component ?? w.content;
	}

	/** Render a captured widget at several widths. Returns true when nothing overflows. */
	print(key: string, widths = [120, 80, 40]): boolean {
		return checkWidths(this.widget(key), widths, true, `widget ${key}`);
	}

	/** Send raw terminal input (key sequences) to the newest custom() component, then wait a tick. */
	async press(...keys: string[]): Promise<void> {
		const c = this.captured.customs.at(-1)?.component;
		if (!c) throw new Error("no custom() component open");
		for (const k of keys) {
			c.handleInput?.(KEYS[k] ?? k);
			await Bun.sleep(0);
		}
	}

	/** Stop every timer still running (call at the end of a script so bun can exit). */
	shutdown(): void {
		for (const t of this.timers) {
			clearInterval(t);
			clearTimeout(t);
		}
		this.timers.clear();
	}
}

/** Named keys -> terminal byte sequences understood by pi-tui's matchesKey. */
export const KEYS: Record<string, string> = {
	enter: "\r",
	escape: "\x1b",
	tab: "\t",
	up: "\x1b[A",
	down: "\x1b[B",
	right: "\x1b[C",
	left: "\x1b[D",
	pageUp: "\x1b[5~",
	pageDown: "\x1b[6~",
	home: "\x1b[H",
	end: "\x1b[F",
	space: " ",
	backspace: "\x7f",
};

// zod facade: pi.zod in omp is the omptype zod. Load it the same way pi-coding-agent re-exports it.
(globalThis as Any).__zod = (await import("@oh-my-pi/pi-coding-agent")).z;
