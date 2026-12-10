#!/usr/bin/env bun
/**
 * theme-swatch: SEE every omp theme token and every symbol glyph in all three presets.
 *
 *   bun theme-swatch.ts                       tokens + symbols for the user's configured dark theme
 *   bun theme-swatch.ts --theme dark-monokai  pick any built-in/custom theme (see --list)
 *   bun theme-swatch.ts --mode light          use the theme configured for light mode
 *   bun theme-swatch.ts --tokens | --symbols  only one section
 *   bun theme-swatch.ts --preset nerd         only one symbol preset (unicode | nerd | ascii | all)
 *   bun theme-swatch.ts --plain               no ANSI escapes (for logs / diffs); colors shown as hex
 *   bun theme-swatch.ts --compare dark,light  token hex table across themes
 *   bun theme-swatch.ts --markdown-symbols    emit the key | unicode | nerd | ascii markdown table
 *   bun theme-swatch.ts --markdown-tokens dark,light,dark-monokai   token hex table (markdown)
 *   bun theme-swatch.ts --list                list available themes
 *
 * Runs headless against the globally installed @oh-my-pi/pi-tui (OMP_PKG_ROOT overrides the lookup).
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Theme, ThemeBg, ThemeColor } from "@oh-my-pi/pi-tui";
import { BG_GUIDE, BG_NAMES, STATUS_COLOR, TOKEN_GUIDE, TOKEN_NAMES, type TokenGroup } from "../examples/token-guide";
import { omp } from "./_resolve";

// ---- minimal structural types for the runtime-only (deep-import) modules ----
type Preset = "unicode" | "nerd" | "ascii";
interface LoaderModule {
	loadTheme(name: string, opts?: { symbolPresetOverride?: Preset; colorBlindMode?: boolean }): Promise<Theme>;
	getBuiltinThemes(): Record<string, unknown>;
	getAvailableThemes(): Promise<string[]>;
}
interface SymbolsModule {
	SYMBOL_PRESETS: Record<Preset, Record<string, string>>;
	SPINNER_FRAMES: Record<Preset, Record<"status" | "activity", string[]>>;
}
interface UtilsModule {
	visibleWidth(text: string): number;
}

const ROOT = "@oh-my-pi/pi-tui/src";
const loader = await omp<LoaderModule>(`${ROOT}/theme/loader.ts`);
const symbolsMod = await omp<SymbolsModule>(`${ROOT}/theme/symbols.ts`);
const { visibleWidth } = await omp<UtilsModule>(`${ROOT}/utils.ts`);

// ---- args ----
const argv = process.argv.slice(2);
const flag = (name: string): boolean => argv.includes(`--${name}`);
const opt = (name: string): string | undefined => {
	const i = argv.indexOf(`--${name}`);
	return i >= 0 ? argv[i + 1] : undefined;
};
const plain = flag("plain") || !!process.env.NO_COLOR;

function configuredTheme(mode: "dark" | "light"): string {
	const file = join(homedir(), ".omp/agent/config.yml");
	if (!existsSync(file)) return mode;
	const text = readFileSync(file, "utf8");
	const block = /^theme:\s*\r?\n((?:[ \t]+.*\r?\n?)+)/m.exec(text)?.[1] ?? "";
	return new RegExp(`^\\s+${mode}:\\s*(\\S+)`, "m").exec(block)?.[1] ?? mode;
}

const mode = opt("mode") === "light" ? "light" : "dark";
const themeName = opt("theme") ?? configuredTheme(mode);

const PRESETS: Preset[] = ["unicode", "nerd", "ascii"];
const presetArg = opt("preset") ?? "all";
const presets = presetArg === "all" ? PRESETS : PRESETS.filter(p => p === presetArg);

// ---- helpers ----
const out: string[] = [];
const print = (line = ""): void => void out.push(line);
const strip = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, "");
const style = (s: string): string => (plain ? strip(s) : s);
const cp = (s: string): string =>
	[...s].map(ch => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`).join(" ");
const heading = (text: string): void => {
	print();
	print(style(`\x1b[1m== ${text} ==\x1b[22m`));
};

function themeFor(preset: Preset, name = themeName): Promise<Theme> {
	return loader.loadTheme(name, { symbolPresetOverride: preset });
}

// ---- sections ----
async function tokens(theme: Theme): Promise<void> {
	heading(`ThemeColor tokens (${TOKEN_NAMES.length}) : theme "${themeName}", ${theme.getColorMode()}, ${theme.isLight ? "light" : "dark"}`);
	const groups = [...new Set(TOKEN_NAMES.map(n => TOKEN_GUIDE[n].group))] as TokenGroup[];
	for (const group of groups) {
		print();
		print(`-- ${group}`);
		for (const name of TOKEN_NAMES.filter(n => TOKEN_GUIDE[n].group === group)) {
			const unset = !theme.hasColor(name);
			// thinkingMax is optional AND absent in some themes: fg() throws for it, so probe with getFgAnsi.
			const absent = (() => {
				try {
					theme.getFgAnsi(name);
					return false;
				} catch {
					return true;
				}
			})();
			const hex = absent ? "(ABSENT: fg() throws)" : unset ? "(terminal default)" : theme.getColorHex(name);
			const chip = absent ? "---" : theme.fg(name, "███");
			const sample = absent ? "" : theme.fg(name, "The quick brown fox");
			print(style(`${chip} ${name.padEnd(22)} ${hex.padEnd(18)} ${sample}`));
		}
	}
	heading(`ThemeBg tokens (${BG_NAMES.length}) : use theme.bg(token, text), never fg()`);
	for (const name of BG_NAMES) {
		print(style(`${theme.bg(name, "  Aa  ")} ${name.padEnd(18)} ${theme.getBgHex(name).padEnd(10)} ${BG_GUIDE[name].use}`));
	}
	heading("Semantic status row (STATUS_COLOR + theme.status glyph)");
	for (const [status, color] of Object.entries(STATUS_COLOR) as [string, ThemeColor][]) {
		const glyph = theme.status[status as keyof typeof theme.status] ?? theme.status.info;
		print(style(`${theme.fg(color, glyph)} ${theme.fg(color, status.padEnd(9))} ${theme.fg("dim", `-> fg("${color}")`)}`));
	}
	heading("Text styles");
	print(style([theme.bold("bold"), theme.italic("italic"), theme.underline("underline"), theme.strikethrough("strike"), theme.inverse("inverse")].join("  ")));
	print(style(`${theme.fg("text", "fg(text)")}  ${theme.fgResolved("text", "fgResolved(text) (contrast-safe fallback)")}`));
	print(style(`fgOnBg: ${theme.fgOnBg("text", "selectedBg", " text on selectedBg ")}  bgFill: ${theme.bgFill("selectedBg", theme.fg("accent", " accent on selectedBg "))}`));
}

function glyphRow(key: string, value: string): string {
	const w = visibleWidth(value);
	const shown = value === "" ? "(empty)" : value.includes("\n") ? JSON.stringify(value) : value;
	return `  ${key.padEnd(30)} ${shown.padEnd(10)} w=${w} ${cp(value)}`;
}

async function symbols(): Promise<void> {
	const unicode = symbolsMod.SYMBOL_PRESETS.unicode;
	const prefixes = [...new Set(Object.keys(unicode).map(k => k.split(".")[0]!))];
	for (const preset of presets) {
		const theme = await themeFor(preset);
		heading(`Symbol preset "${preset}" : ${Object.keys(unicode).length} keys, via theme.symbol(key) / theme.<group>.<name>`);
		for (const prefix of prefixes) {
			print();
			print(style(`-- ${prefix}.*`));
			for (const key of Object.keys(unicode).filter(k => k.startsWith(`${prefix}.`))) {
				print(glyphRow(key, theme.symbol(key as Parameters<Theme["symbol"]>[0])));
			}
		}
		print();
		print(`-- spinner frames`);
		for (const type of ["status", "activity"] as const) {
			print(`  ${type.padEnd(9)} ${theme.getSpinnerFrames(type).join(" ")}`);
		}
	}
}

/** Hex of a token in a theme: "(default)" for terminal-default tokens, "(absent)" when fg() would throw. */
function hexOf(t: Theme, name: ThemeColor): string {
	try {
		t.getFgAnsi(name);
	} catch {
		return "(absent)";
	}
	return t.hasColor(name) ? t.getColorHex(name) : "(default)";
}

async function compare(names: string[]): Promise<void> {
	heading(`Token hex across themes: ${names.join(", ")}`);
	const themes = await Promise.all(names.map(n => themeFor("unicode", n)));
	print(`${"token".padEnd(24)}${names.map(n => n.padEnd(20)).join("")}`);
	for (const name of TOKEN_NAMES) {
		const cells = themes.map(t => {
			const hex = hexOf(t, name);
			const chip = hex.startsWith("(") ? "  " : t.fg(name, "\u2588\u2588");
			return `${style(chip)} ${hex}${" ".repeat(Math.max(1, 17 - hex.length))}`;
		});
		print(`${name.padEnd(24)}${cells.join("")}`);
	}
}

/** Markdown table: token | group | hex per theme | use. For references/theme-tokens.md. */
async function markdownTokens(names: string[]): Promise<void> {
	const themes = await Promise.all(names.map(n => themeFor("unicode", n)));
	print(`| token | group | ${names.join(" | ")} | use |`);
	print(`|---|---|${names.map(() => "---").join("|")}|---|`);
	for (const name of TOKEN_NAMES) {
		const info = TOKEN_GUIDE[name] as { group: string; use: string; avoid?: string };
		const use = info.use + (info.avoid ? ` **Avoid:** ${info.avoid}` : "");
		print(`| \`${name}\` | ${info.group} | ${themes.map(t => `\`${hexOf(t, name)}\``).join(" | ")} | ${use.replaceAll("|", "\|")} |`);
	}
	print();
	print(`| bg token | ${names.join(" | ")} | use |`);
	print(`|---|${names.map(() => "---").join("|")}|---|`);
	for (const name of BG_NAMES) {
		print(`| \`${name}\` | ${themes.map(t => `\`${t.getBgHex(name)}\``).join(" | ")} | ${BG_GUIDE[name].use.replaceAll("|", "\|")} |`);
	}
}

async function markdownSymbols(): Promise<void> {
	const [u, n, a] = await Promise.all(PRESETS.map(p => themeFor(p)));
	const keys = Object.keys(symbolsMod.SYMBOL_PRESETS.unicode);
	const cell = (v: string): string => {
		if (v === "") return "`(empty)`";
		const safe = v.replaceAll("|", "\\|").replaceAll("`", "'");
		const isPua = [...v].some(c => {
			const c0 = c.codePointAt(0)!;
			return (c0 >= 0xe000 && c0 <= 0xf8ff) || c0 >= 0xf0000;
		});
		return isPua ? `${cp(v)}` : `\`${safe}\``;
	};
	print("| key | unicode | nerd (PUA shown as codepoint) | ascii |");
	print("|---|---|---|---|");
	for (const key of keys) {
		const k = key as Parameters<Theme["symbol"]>[0];
		print(`| \`${key}\` | ${cell(u!.symbol(k))} | ${cell(n!.symbol(k))} | ${cell(a!.symbol(k))} |`);
	}
}

// ---- main ----
if (flag("list")) {
	print((await loader.getAvailableThemes()).join("\n"));
} else if (flag("markdown-symbols")) {
	await markdownSymbols();
} else if (opt("markdown-tokens")) {
	await markdownTokens(opt("markdown-tokens")!.split(","));
} else if (opt("compare")) {
	await compare(opt("compare")!.split(","));
} else {
	const theme = await themeFor(presets[0] ?? "unicode");
	print(`omp-tui-theme swatch | theme=${themeName} (config ${mode}) | symbol presets=${presets.join(",")} | ${plain ? "plain" : "ansi"} | NO_COLOR/--plain strips colors`);
	if (!flag("symbols")) await tokens(theme);
	if (!flag("tokens")) await symbols();
}
console.log(out.join("\n"));
