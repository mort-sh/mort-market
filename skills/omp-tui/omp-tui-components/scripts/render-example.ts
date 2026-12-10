#!/usr/bin/env bun
/**
 * Headless render check for a widget/component module.
 *
 *   bun render-example.ts <module.ts> [width ...] [--ansi]
 *
 * The module's default export may be a `(tui, theme) => Component` factory, a Component, or a
 * `() => Component`. Renders at each width (default 120 80 40), prints plain rows with a `|`
 * marking the right edge, and flags any row wider than the width (OVERFLOW) plus whether two
 * consecutive renders returned the same array reference (the stable-prefix rule).
 *
 * Run it from a directory whose node_modules resolves `@oh-my-pi/pi-tui` (an extension repo), or
 * copy the module next to such a node_modules first. Uses the real default dark theme.
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { type Component, ensureThemeSync, theme, type Theme, type TUI, visibleWidth } from "@oh-my-pi/pi-tui";

const args = process.argv.slice(2);
const ansi = args.includes("--ansi");
const positional = args.filter(a => !a.startsWith("--"));
const file = positional.shift();
if (!file) {
	console.error("usage: bun render-example.ts <module.ts> [width ...] [--ansi]");
	process.exit(2);
}
const widths = positional.length > 0 ? positional.map(Number) : [120, 80, 40];

ensureThemeSync();
// Minimal TUI stand-in: enough for Loader and anything that only calls requestRender.
const fakeTui = {
	requestRender() {},
	requestComponentRender() {},
	synchronizedOutput: false,
	lastFrameCostMs: 0,
} as unknown as TUI;

const mod = (await import(pathToFileURL(resolve(file)).href)) as { default: unknown };
const exported = mod.default;
let component: Component;
if (typeof exported === "function") {
	const result = (exported as (tui: TUI, theme: Theme) => Component)(fakeTui, theme);
	component = result;
} else {
	component = exported as Component;
}

let failures = 0;
for (const width of widths) {
	const rows = component.render(width);
	const again = component.render(width);
	console.log(`\n=== width ${width}: ${rows.length} rows, stable-ref=${rows === again} ===`);
	for (const row of rows) {
		const w = visibleWidth(row);
		const shown = ansi ? row : Bun.stripANSI(row);
		const over = w > width;
		if (over) failures++;
		console.log(`${shown}${" ".repeat(Math.max(0, width - w))}|${over ? `   <<< OVERFLOW (${w} > ${width})` : ""}`);
	}
}
component.dispose?.();
console.log(failures === 0 ? "\nNO OVERFLOW" : `\n${failures} OVERFLOWING ROW(S)`);
process.exit(failures === 0 ? 0 : 1);
