/**
 * Toast-like transient notice built from chrome pieces.
 *
 * Uses `MessageNoticeComponent` (chrome/message-notice.ts) - the same inverse-severity block omp uses for
 * retry/compaction notices in the transcript - as a self-dismissing widget above the editor.
 *
 *  - `toast(ctx, text, opts)` shows it; a newer toast replaces the older one (setWidget disposes the old instance).
 *  - Auto-dismiss via `ctx.setTimeout` (contained throws, cleared on shutdown); a token guards against an old
 *    timer removing a newer toast.
 *  - Without a TUI (print/RPC) it degrades to `ctx.ui.notify`.
 *
 * `/toast [info|success|warning|error] message...`
 * Verified against @oh-my-pi/pi-coding-agent + pi-tui 18.12.2.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { Text } from "@oh-my-pi/pi-tui";
import { MessageNoticeComponent } from "@oh-my-pi/pi-tui/chrome";
import { theme } from "@oh-my-pi/pi-tui/theme";

export type ToastSeverity = "info" | "success" | "warning" | "error";

interface ToastOptions {
	severity?: ToastSeverity;
	/** Milliseconds before auto-dismiss. */
	ttlMs?: number;
	/** Optional second line. */
	detail?: string;
}

const KEY = "demo-toast";
let token = 0;

/** Semantic color + glyph per severity (never hardcode hues or glyphs). */
function style(severity: ToastSeverity): { color: "accent" | "success" | "warning" | "error"; icon: string } {
	switch (severity) {
		case "success":
			return { color: "success", icon: theme.status.success };
		case "warning":
			return { color: "warning", icon: theme.status.warning };
		case "error":
			return { color: "error", icon: theme.status.error };
		default:
			return { color: "accent", icon: theme.status.info };
	}
}

export function toast(ctx: ExtensionContext, text: string, options: ToastOptions = {}): void {
	const severity = options.severity ?? "info";
	if (!ctx.hasUI || ctx.mode !== "tui") {
		ctx.ui.notify(text, severity === "success" ? "info" : severity);
		return;
	}
	const mine = ++token;
	ctx.ui.setWidget(
		KEY,
		() =>
			new MessageNoticeComponent({
				// presentation() is re-run on invalidate (theme switch) so glyph + colors follow the theme
				presentation: () => ({
					header: text,
					icon: style(severity).icon,
					body: options.detail ? new Text(options.detail, 0, 0) : undefined,
				}),
				nativePresentation: () => ({ head: [{ t: text }] }), // only used by the Tern native terminal
				role: "omp.notice.demo-toast",
				severity: style(severity).color,
				leadingSpace: false,
			}),
		{ placement: "aboveEditor" },
	);
	ctx.setTimeout(() => {
		if (mine === token) ctx.ui.setWidget(KEY, undefined);
	}, options.ttlMs ?? 4000);
}

export default function toastExtension(pi: ExtensionAPI): void {
	pi.registerCommand("toast", {
		description: "Show a self-dismissing toast: /toast [info|success|warning|error] message",
		handler: async (args, ctx) => {
			const [first = "", ...rest] = args.trim().split(/\s+/);
			const known = ["info", "success", "warning", "error"] as const;
			const severity = known.find(k => k === first);
			const text = (severity ? rest.join(" ") : args.trim()) || "Hello from a toast";
			toast(ctx, text, { severity: severity ?? "info" });
		},
	});
}
