/**
 * Exhaustive, compile-checked guide to every `ThemeColor` / `ThemeBg` token.
 *
 * `satisfies Record<ThemeColor, ...>` makes tsc fail if omp adds or removes a token, so this
 * table cannot silently rot. `scripts/theme-swatch.ts` reads it to label the swatch output.
 * Type-only imports: safe to import anywhere (no runtime dependency on pi-tui).
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2 (src/theme/schema.ts:26-86 and :134-142).
 * Usage counts = number of `fg("<token>"...)` call sites in pi-tui + pi-coding-agent source.
 */
import type { ThemeBg, ThemeColor } from "@oh-my-pi/pi-tui";

export type TokenGroup =
	| "core"
	| "border"
	| "message"
	| "tool"
	| "markdown"
	| "syntax"
	| "thinking"
	| "mode"
	| "statusline";

export interface TokenInfo {
	group: TokenGroup;
	/** What to paint with it. */
	use: string;
	/** Pitfall / what NOT to use it for. */
	avoid?: string;
}

export const TOKEN_GUIDE = {
	// ---- core semantic palette: 95% of extension UI needs only these ----
	accent: {
		group: "core",
		use: "Brand/focus color: selected row, active tab, extension title, key the user should press, current item marker.",
		avoid: "Do not use for success/failure or for long body text (it is the loudest token).",
	},
	success: { group: "core", use: "Completed, ok, passed, added, ahead-of-remote. Pair with theme.status.success." },
	error: { group: "core", use: "Failed, denied, destructive, removed, conflict. Pair with theme.status.error." },
	warning: { group: "core", use: "Needs attention, dirty, in-progress, behind, risky. Pair with theme.status.warning." },
	muted: { group: "core", use: "Secondary text: labels, metadata values, inactive items, counts, descriptions." },
	dim: {
		group: "core",
		use: "Tertiary text: hints, key legends, separators, placeholders, timestamps, disabled rows.",
		avoid: "Never put the only copy of important information in dim; it is the lowest contrast token.",
	},
	text: {
		group: "core",
		use: "Primary readable text. In most themes this is the terminal default foreground (empty string = no SGR color).",
		avoid: "Over a custom background use theme.fgOnBg()/fgResolved(); the terminal default may be unreadable there.",
	},
	// ---- borders ----
	border: { group: "border", use: "Normal frame/rule color for panels, rounded boxes and dividers that carry content." },
	borderAccent: { group: "border", use: "Highlighted/focused frame: the active overlay, a selected card, a prompt box." },
	borderMuted: {
		group: "border",
		use: "Quiet separators and idle frames: titled rules, table rules, inactive panels. Default choice for horizontal rules.",
	},
	// ---- message text ----
	assistantMessageText: {
		group: "message",
		use: "Assistant chat text. OPTIONAL: themes may omit it (resolves to terminal default; hasColor() is false).",
	},
	userMessageText: { group: "message", use: "User chat text (on userMessageBg)." },
	customMessageText: { group: "message", use: "Body of extension-sent custom messages (on customMessageBg)." },
	customMessageLabel: {
		group: "message",
		use: "Label/header of custom messages (the '[extension-name]' chip). Use for your message-renderer headers.",
	},
	thinkingText: { group: "message", use: "Model reasoning / thinking blocks; italic grey by convention." },
	// ---- tool cards ----
	toolTitle: { group: "tool", use: "Tool card title and section labels ('Details', 'Response'); often terminal default." },
	toolOutput: { group: "tool", use: "Tool output body text, previews, raw command output." },
	toolDiffAdded: {
		group: "tool",
		use: "Added lines / +N counts. Colorblind mode shifts this hue toward blue: never hardcode green.",
	},
	toolDiffRemoved: { group: "tool", use: "Removed lines / -N counts." },
	toolDiffContext: { group: "tool", use: "Unchanged diff context lines." },
	// ---- markdown (use only when you render markdown-like content yourself) ----
	mdHeading: { group: "markdown", use: "Heading text." },
	mdLink: { group: "markdown", use: "Link label." },
	mdLinkUrl: { group: "markdown", use: "Raw URL shown next to a label." },
	mdCode: { group: "markdown", use: "Inline `code` spans." },
	mdCodeBlock: { group: "markdown", use: "Fenced code block body (fallback when no syntax highlighting)." },
	mdCodeBlockBorder: { group: "markdown", use: "Code-fence border/language tag." },
	mdQuote: { group: "markdown", use: "Block-quote text." },
	mdQuoteBorder: { group: "markdown", use: "Block-quote gutter bar." },
	mdHr: { group: "markdown", use: "Horizontal rule." },
	mdListBullet: { group: "markdown", use: "List bullet / number." },
	// ---- syntax highlighting ----
	syntaxComment: { group: "syntax", use: "Code comments." },
	syntaxKeyword: { group: "syntax", use: "Language keywords." },
	syntaxFunction: { group: "syntax", use: "Function and method names." },
	syntaxVariable: { group: "syntax", use: "Variables and identifiers." },
	syntaxString: { group: "syntax", use: "String literals." },
	syntaxNumber: { group: "syntax", use: "Numeric literals." },
	syntaxType: { group: "syntax", use: "Type names." },
	syntaxOperator: { group: "syntax", use: "Operators." },
	syntaxPunctuation: { group: "syntax", use: "Brackets, commas, semicolons." },
	// ---- thinking / effort levels (a 7-step ramp, dark -> bright) ----
	thinkingOff: { group: "thinking", use: "Effort level 'off' (also fallback for unknown levels)." },
	thinkingMinimal: { group: "thinking", use: "Effort level 'minimal'." },
	thinkingLow: { group: "thinking", use: "Effort level 'low'." },
	thinkingMedium: { group: "thinking", use: "Effort level 'medium'." },
	thinkingHigh: { group: "thinking", use: "Effort level 'high'." },
	thinkingXhigh: { group: "thinking", use: "Effort level 'xhigh'." },
	thinkingMax: { group: "thinking", use: "Effort level 'max'. OPTIONAL in theme JSON; getThinkingBorderColor falls back to Xhigh." },
	// ---- editor modes ----
	bashMode: { group: "mode", use: "Editor border while in '!' bash mode." },
	pythonMode: { group: "mode", use: "Editor border while in '$' python mode." },
	// ---- status line segments (reuse when building a status-line-style segment) ----
	statusLineSep: { group: "statusline", use: "Separator glyphs between status segments." },
	statusLineModel: { group: "statusline", use: "Model name segment." },
	statusLinePath: { group: "statusline", use: "Working directory segment." },
	statusLineGitClean: { group: "statusline", use: "Clean git branch." },
	statusLineGitDirty: { group: "statusline", use: "Dirty git branch; also SettingsList 'changed' items." },
	statusLineContext: { group: "statusline", use: "Context-window usage segment." },
	statusLineSpend: { group: "statusline", use: "Spend/usage segment." },
	statusLineStaged: { group: "statusline", use: "Staged-changes count." },
	statusLineDirty: { group: "statusline", use: "Unstaged-changes count." },
	statusLineUntracked: { group: "statusline", use: "Untracked-files count." },
	statusLineOutput: { group: "statusline", use: "Output-token segment." },
	statusLineCost: { group: "statusline", use: "Cost segment." },
	statusLineSubagents: { group: "statusline", use: "Subagent count/indicator." },
} as const satisfies Record<ThemeColor, TokenInfo>;

export interface BgInfo {
	use: string;
}

/** Background tokens are a SEPARATE enum (`ThemeBg`) used with `theme.bg()/bgFill()/fgOnBg()`, never `fg()`. */
export const BG_GUIDE = {
	selectedBg: { use: "Highlighted/hovered/selected row. Wrap whole padded row: theme.bg('selectedBg', paddedRow)." },
	userMessageBg: { use: "User chat bubble and the composer surface." },
	customMessageBg: { use: "Extension custom-message card background." },
	toolPendingBg: { use: "Tool card while running." },
	toolSuccessBg: { use: "Tool card after success." },
	toolErrorBg: { use: "Tool card after failure." },
	statusLineBg: { use: "Status line surface. Also the surface omp uses to decide `theme.isLight`." },
} as const satisfies Record<ThemeBg, BgInfo>;

export const TOKEN_NAMES = Object.keys(TOKEN_GUIDE) as ThemeColor[];
export const BG_NAMES = Object.keys(BG_GUIDE) as ThemeBg[];

/** Status -> semantic color. The same mapping omp's own `formatStatusIcon` uses (render-utils.ts:291). */
export const STATUS_COLOR = {
	success: "success",
	done: "success",
	error: "error",
	aborted: "error",
	warning: "warning",
	info: "accent",
	running: "accent",
	pending: "muted",
	disabled: "dim",
} as const satisfies Record<string, ThemeColor>;
