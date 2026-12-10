#!/usr/bin/env bun
/**
 * preview-tool-render.ts <extension.ts> [--tool NAME] [--widths 40,80,120] [--ansi] [--theme dark|light] [--no-expanded]
 *
 * Headless preview of an omp extension's tool cards and custom messages through the REAL transcript
 * components (pi-tui chat/tool-execution + chat/custom-message), so host wrapping is included:
 * the state-tinted padded Box, mergeCallAndResult, SafeToolRendererComponent fallback, expanded flag.
 *
 * The extension factory runs against a fake `pi` (registerTool / registerMessageRenderer captured,
 * everything else a no-op). Fixtures come from the module's named exports:
 *
 *   export const previewFixtures = {
 *     <toolName>: {
 *       args: {...},                       // final call args
 *       partialArgs?: [{...}, ...],        // args as they stream in (may be incomplete)
 *       partials?: [{ content, details }]  // onUpdate results, in order
 *       result: { content, details, isError? },
 *       error?: { content, details?, isError: true },   // optional extra scenario
 *     },
 *   };
 *   export const previewMessages = [{ customType, content, details, display: true }];
 *
 * Needs `@oh-my-pi/*` to resolve: run it from a folder whose tsconfig.json maps the paths (this skill
 * ships one), or from a project with the packages installed. Output is a width-ruler dump; lines whose
 * visible width differs from the render width are flagged `!!`.
 */
import * as path from "node:path";
import { CustomMessageComponent } from "@oh-my-pi/pi-tui/chat/custom-message";
import { ToolExecutionComponent } from "@oh-my-pi/pi-tui/chat/tool-execution";
import { ensureThemeSync, setTheme, visibleWidth } from "@oh-my-pi/pi-tui";
import * as zod from "@oh-my-pi/omptype/zod";

interface Fixture {
	args: Record<string, unknown>;
	partialArgs?: Record<string, unknown>[];
	partials?: ResultFrame[];
	result?: ResultFrame;
	error?: ResultFrame;
}
interface ResultFrame {
	content: Array<{ type: string; text?: string }>;
	details?: unknown;
	isError?: boolean;
}

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const opt = (name: string, fallback: string) => {
	const i = argv.indexOf(name);
	return i >= 0 && argv[i + 1] ? argv[i + 1]! : fallback;
};
const file = argv.find(a => !a.startsWith("--") && argv[argv.indexOf(a) - 1]?.startsWith("--") !== true);
if (!file) {
	console.error("usage: bun preview-tool-render.ts <extension.ts> [--tool NAME] [--widths 40,80,120] [--ansi] [--theme dark|light] [--no-expanded]");
	process.exit(2);
}
const widths = opt("--widths", "40,80,120").split(",").map(Number);
const only = opt("--tool", "");
const ansi = flag("--ansi");

ensureThemeSync();
const themeName = opt("--theme", "");
if (themeName) await setTheme(themeName);

// ---- fake pi -------------------------------------------------------------------------------
const tools = new Map<string, Record<string, any>>();
const messageRenderers = new Map<string, (...a: any[]) => any>();
const noop = () => undefined;
const pi: any = new Proxy(
	{
		zod,
		registerTool: (def: Record<string, any>) => void tools.set(def.name, def),
		registerMessageRenderer: (type: string, fn: (...a: any[]) => any) => void messageRenderers.set(type, fn),
		logger: { debug: noop, info: noop, warn: noop, error: noop },
		on: noop,
	},
	{ get: (target, prop) => (prop in target ? (target as any)[prop] : noop) },
);

const mod = await import(path.resolve(file));
await mod.default?.(pi);
const fixtures: Record<string, Fixture> = mod.previewFixtures ?? {};
const messages: any[] = mod.previewMessages ?? [];

// ---- output --------------------------------------------------------------------------------
const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);
const SGR = new RegExp(`${ESC}\\[[0-9;]*m`, "g");
const OSC8 = new RegExp(`${ESC}\\]8;[^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)`, "g");
const strip = (s: string) => s.replace(OSC8, "").replace(SGR, "");
function dump(label: string, component: { render(w: number): readonly string[] }) {
	for (const w of widths) {
		console.log(`\n── ${label} @${w} ${"─".repeat(Math.max(0, 60 - label.length))}`);
		let rows: readonly string[];
		try {
			rows = component.render(w);
		} catch (err) {
			console.log(`  RENDER THREW: ${String(err)}`);
			continue;
		}
		for (const row of rows) {
			const vw = visibleWidth(row);
			const text = ansi ? row : strip(row);
			console.log(`│${text}│${vw !== w && vw !== 0 ? `  !! visible width ${vw} != ${w}` : ""}`);
		}
	}
}
const ui = { requestRender: noop, requestComponentRender: noop, resetDisplay: noop } as any;

// ---- tools ---------------------------------------------------------------------------------
for (const [name, def] of tools) {
	if (only && name !== only) continue;
	const fx = fixtures[name];
	if (!fx) {
		console.log(`\n## tool ${name}: no previewFixtures.${name} export, skipped`);
		continue;
	}
	console.log(`\n## tool ${name}  (mergeCallAndResult=${Boolean(def.mergeCallAndResult)})`);
	const calls = { renderCall: 0, renderResult: 0 };
	const tool = {
		...def,
		renderCall: def.renderCall && ((...a: any[]) => (calls.renderCall++, def.renderCall(...a))),
		renderResult: def.renderResult && ((...a: any[]) => (calls.renderResult++, def.renderResult(...a))),
	};
	const fresh = (args: unknown) => new ToolExecutionComponent(name, args, {}, tool as any, ui, process.cwd(), `call-${name}`);

	for (const [i, partial] of (fx.partialArgs ?? []).entries()) dump(`${name}: args streaming #${i + 1}`, fresh(partial));

	const c = fresh(fx.args);
	c.setArgsComplete();
	c.setExecutionStarted();
	dump(`${name}: pending`, c);
	for (const [i, p] of (fx.partials ?? []).entries()) {
		c.updateResult(p, true);
		dump(`${name}: partial #${i + 1}`, c);
	}
	if (fx.result) {
		c.updateResult(fx.result, false);
		dump(`${name}: done`, c);
		if (!flag("--no-expanded")) {
			c.setExpanded(true);
			dump(`${name}: done, expanded`, c);
		}
	}
	if (fx.error) {
		const e = fresh(fx.args);
		e.setArgsComplete();
		e.setExecutionStarted();
		e.updateResult(fx.error, false);
		dump(`${name}: error`, e);
	}
	console.log(`\n(renderCall invoked ${calls.renderCall}x, renderResult ${calls.renderResult}x across this scenario)`);
}

// ---- custom messages -----------------------------------------------------------------------
for (const [i, raw] of messages.entries()) {
	const message = { role: "custom", display: true, timestamp: Date.now(), ...raw };
	const renderer = messageRenderers.get(message.customType);
	console.log(`\n## message ${message.customType} (renderer registered: ${Boolean(renderer)})`);
	const c = new CustomMessageComponent(message, renderer as any);
	dump(`${message.customType}#${i}`, c);
	if (!flag("--no-expanded")) {
		c.setExpanded(true);
		dump(`${message.customType}#${i} expanded`, c);
	}
}
