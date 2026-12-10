/**
 * "Header" and "footer" that keep omp's native look, built from widgets.
 *
 * `ctx.ui.setHeader` / `setFooter` are DECLARED but are empty stubs in 18.12.2
 * (pi-coding-agent/src/modes/controllers/extension-ui-controller.ts:194-195; also runner.ts:470, rpc-mode.ts:1523,
 * acp-agent.ts:580). Never rely on them. Use:
 *   header-like -> setWidget(aboveEditor)   : titled rule + facts (this file)
 *   footer-like -> setWidget(belowEditor)   : dim, dot-joined facts exactly like the "plain-full" status bar
 *   inside omp's own status line -> setStatus(key, text) (extensions cannot add real segments; see references)
 *
 * Facts that need I/O (git branch) are fetched OUTSIDE render() into a cached snapshot.
 * Verified against @oh-my-pi/pi-coding-agent + pi-tui 18.12.2.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { TUI } from "@oh-my-pi/pi-tui";
import { getContextUsageLevel, getContextUsageThemeColor } from "@oh-my-pi/pi-tui/chrome";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { CachedWidget, dotJoin, fit, titledRule } from "./lib/widget-kit";

interface Facts {
	cwd: string;
	branch: string | undefined;
	model: string;
	thinking: string | undefined;
	contextPercent: number | undefined;
	contextWindow: number;
	sessionName: string | undefined;
}

const HEADER_KEY = "demo-header";
const FOOTER_KEY = "demo-footer";

/** `/home/me/projects/foo/bar` -> `…/foo/bar` when it does not fit. Pure string work. */
function shortPath(cwd: string, max: number): string {
	const home = process.env.USERPROFILE ?? process.env.HOME ?? "";
	const p = home && cwd.startsWith(home) ? `~${cwd.slice(home.length)}` : cwd;
	const unix = p.replaceAll("\\", "/");
	return unix.length <= max ? unix : `…${unix.slice(unix.length - max + 1)}`;
}

class HeaderBar extends CachedWidget {
	constructor(
		tui: TUI,
		timers: ExtensionContext,
		private readonly facts: Facts,
	) {
		super(tui, timers);
	}
	protected build(width: number, th: Theme): string[] {
		const f = this.facts;
		const title = f.sessionName ?? "omp session";
		return [titledRule(title, dotJoin([f.model, f.thinking], th), width, th)];
	}
}

/** Mirrors the plain (borderless) status bar: no background, dim separators, icon + colored value per fact. */
class FooterBar extends CachedWidget {
	constructor(
		tui: TUI,
		timers: ExtensionContext,
		private readonly facts: Facts,
	) {
		super(tui, timers);
	}
	protected build(width: number, th: Theme): string[] {
		const f = this.facts;
		const level = getContextUsageLevel(f.contextPercent ?? 0, f.contextWindow);
		const parts = [
			th.fg("statusLinePath", `${th.icon.folder} ${shortPath(f.cwd, Math.max(12, Math.floor(width / 3)))}`),
			f.branch ? th.fg("statusLineGitClean", `${th.icon.branch} ${f.branch}`) : undefined,
			f.contextPercent === undefined
				? undefined
				: th.fg(getContextUsageThemeColor(level), `${th.icon.context} ${f.contextPercent.toFixed(0)}%`),
		];
		return [fit(` ${dotJoin(parts, th)}`, width)];
	}
}

export default function headerFooterBars(pi: ExtensionAPI): void {
	const facts: Facts = {
		cwd: process.cwd(),
		branch: undefined,
		model: "-",
		thinking: undefined,
		contextPercent: undefined,
		contextWindow: 0,
		sessionName: undefined,
	};
	let header: HeaderBar | undefined;
	let footer: FooterBar | undefined;

	/** The only place with I/O. Errors keep the last good snapshot (no error widget). */
	const refresh = async (ctx: ExtensionContext): Promise<void> => {
		facts.cwd = ctx.cwd;
		facts.model = ctx.model?.id ?? "-";
		const usage = ctx.getContextUsage();
		facts.contextPercent = usage?.percent;
		facts.contextWindow = usage?.contextWindow ?? 0;
		facts.sessionName = ctx.sessionManager.getSessionName();
		try {
			const r = await pi.exec("git", ["branch", "--show-current"], { cwd: ctx.cwd, timeout: 3000 });
			if (r.code === 0) facts.branch = r.stdout.trim() || undefined;
		} catch {
			/* not a repo / git missing: keep previous */
		}
		header?.touch();
		footer?.touch();
	};

	const mount = (ctx: ExtensionContext): void => {
		if (!ctx.hasUI || ctx.mode !== "tui") return;
		ctx.ui.setWidget(
			HEADER_KEY,
			tui => {
				header = new HeaderBar(tui, ctx, facts);
				return header;
			},
			{ placement: "aboveEditor" },
		);
		ctx.ui.setWidget(
			FOOTER_KEY,
			tui => {
				footer = new FooterBar(tui, ctx, facts);
				return footer;
			},
			{ placement: "belowEditor" },
		);
	};

	// omp clears all widgets on new/switch session -> re-mount on both
	const start = async (ctx: ExtensionContext): Promise<void> => {
		mount(ctx);
		await refresh(ctx);
	};
	pi.on("session_start", async (_e, ctx) => start(ctx));
	pi.on("session_switch", async (_e, ctx) => start(ctx));
	pi.on("turn_end", async (_e, ctx) => refresh(ctx));
}
