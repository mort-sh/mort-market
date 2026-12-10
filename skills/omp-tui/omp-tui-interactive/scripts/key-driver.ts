/**
 * Headless key driver for interactive pi-tui components.
 *
 * Feeds named keys (or raw strings) into `component.handleInput`, then prints
 * `component.render(width)` with ANSI stripped, so an agent can prove a component
 * reacts to input without a terminal. The cursor marker is shown as `|`.
 *
 *   import { ensureThemeSync, theme } from "@oh-my-pi/pi-tui";
 *   ensureThemeSync();                  // `theme` is undefined until this runs (live omp does it for you)
 *   import { drive } from "./key-driver";
 *   const d = drive(new MyComponent(...), { width: 60 });
 *   d.show("initial");
 *   d.press("down", "down", "enter");   // names from KEYS, or "text:hello", or raw "\x1b[B"
 *
 * Needs @oh-my-pi/pi-tui resolvable (run inside an extension project, or bun with a
 * tsconfig "paths"/node_modules that points at the global install).
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import { type Component, ensureThemeSync } from "@oh-my-pi/pi-tui";

/** Named keys -> the bytes a legacy (non-Kitty) terminal sends. */
export const KEYS: Record<string, string> = {
	enter: "\r",
	tab: "\t",
	"shift+tab": "\x1b[Z",
	escape: "\x1b",
	esc: "\x1b",
	backspace: "\x7f",
	delete: "\x1b[3~",
	space: " ",
	up: "\x1b[A",
	down: "\x1b[B",
	right: "\x1b[C",
	left: "\x1b[D",
	home: "\x1b[H",
	end: "\x1b[F",
	pageUp: "\x1b[5~",
	pageDown: "\x1b[6~",
	"ctrl+c": "\x03",
	"ctrl+a": "\x01",
	"ctrl+e": "\x05",
	"ctrl+u": "\x15",
	"ctrl+w": "\x17",
	"ctrl+k": "\x0b",
	"ctrl+y": "\x19",
	"ctrl+q": "\x11",
	"alt+left": "\x1b[1;3D",
	"alt+right": "\x1b[1;3C",
	"alt+enter": "\x1b\r",
	"shift+enter": "\x1b[13;2u", // Kitty CSI-u form; legacy terminals cannot send this
	"ctrl+enter": "\x1b[13;5u", // Kitty CSI-u form
	"wheel-up": "\x1b[<64;1;1M",
	"wheel-down": "\x1b[<65;1;1M",
};

const ANSI = new RegExp(`\\x1b\\[[0-9;:]*[A-Za-z]|\\x1b\\][^\\x07\\x1b]*(?:\\x07|\\x1b\\\\)`, "g");
const CURSOR = /\x1b_pi:c\x07/g;

/** Strip ANSI styling; show the focus cursor marker as `|`. */
export function plain(line: string): string {
	return line.replace(CURSOR, "|").replace(ANSI, "");
}

/** `mouse:click:ROW:COL` / `mouse:move:ROW:COL` (0-based) -> SGR report. */
function mouse(spec: string): string | undefined {
	const m = /^mouse:(click|move|release):(\d+):(\d+)$/.exec(spec);
	if (!m) return undefined;
	const button = m[1] === "move" ? 35 : 0;
	return `\x1b[<${button};${Number(m[3]) + 1};${Number(m[2]) + 1}${m[1] === "release" ? "m" : "M"}`;
}

export function toBytes(key: string): string {
	if (key in KEYS) return KEYS[key]!;
	if (key.startsWith("text:")) return key.slice(5);
	return mouse(key) ?? key;
}

export interface Driver {
	/** Render now and print with a label. Returns the plain lines. */
	show(label: string): string[];
	/** Send keys one by one (each its own handleInput call), then print once. */
	press(...keys: string[]): string[];
	/** Send keys, printing after every key. */
	trace(...keys: string[]): void;
	lines(): string[];
}

export function drive(component: Component, options: { width?: number; quiet?: boolean } = {}): Driver {
	ensureThemeSync();
	const width = options.width ?? 60;
	const out = (label: string, lines: string[]) => {
		if (options.quiet) return;
		console.log(`--- ${label}`);
		for (const line of lines) console.log(`  |${line}`);
	};
	const lines = () => component.render(width).map(plain);
	return {
		lines,
		show(label) {
			const l = lines();
			out(label, l);
			return l;
		},
		press(...keys) {
			for (const key of keys) component.handleInput?.(toBytes(key));
			const l = lines();
			out(keys.join(" "), l);
			return l;
		},
		trace(...keys) {
			for (const key of keys) {
				component.handleInput?.(toBytes(key));
				out(key, lines());
			}
		},
	};
}
