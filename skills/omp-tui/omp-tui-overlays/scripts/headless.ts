/**
 * Headless render helpers for overlay components (no terminal needed).
 *
 *   import { fakeTui, renderAt, press } from "./headless";
 *   const o = new MyOverlay(fakeTui(30), theme, ..., done);
 *   renderAt("my overlay", o, [40, 80, 120]);   // prints ANSI-stripped rows + overflow count
 *   press(o, "down", "enter");                  // feed keys, then renderAt again
 *
 * Run with bun from a directory where `@oh-my-pi/pi-tui` resolves (your extension project, or a
 * scratch dir whose `node_modules` points at the global bun install). For previews with
 * linting and snapshots see the sibling skill `omp-tui-preview`.
 *
 * Caveats: `process.exit(0)` after rendering if the component owns timers (Loader, CountdownTimer).
 */
import { ensureThemeSync, type Component, theme, type TUI, visibleWidth } from "@oh-my-pi/pi-tui";

ensureThemeSync(); // initialise the global theme singleton once (the host does this itself)

/** Strip CSI/OSC/APC escapes so rows read as plain text. */
export const strip = (s: string): string =>
	s.replace(/\x1b\[[0-9;:?]*[A-Za-z]/g, "").replace(/\x1b_[^\x07]*\x07/g, "").replace(/\x1b\][^\x07]*\x07/g, "");

/** Minimal TUI stand-in: enough for overlays that call requestRender / read terminal.rows. */
export function fakeTui(rows = 30, columns = 100): TUI {
	const stub = {
		requestRender() {},
		requestComponentRender() {}, // needed by Loader-based components
		invalidate() {},
		setFocus() {},
		terminal: { rows, columns },
	};
	return stub as unknown as TUI;
}

/** Render `component` at each width; returns the plain rows per width and prints them. */
export function renderAt(name: string, component: Component, widths: readonly number[] = [40, 80, 120]): Record<number, string[]> {
	const out: Record<number, string[]> = {};
	for (const width of widths) {
		const lines = component.render(width);
		const overflow = lines.filter(line => visibleWidth(line) > width).length;
		console.log(`--- ${name} @${width} (${lines.length} rows, ${overflow} overflow)`);
		for (const line of lines) console.log(strip(line));
		out[width] = lines.map(strip);
	}
	return out;
}

const KEYS: Record<string, string> = {
	up: "\x1b[A",
	down: "\x1b[B",
	right: "\x1b[C",
	left: "\x1b[D",
	enter: "\r",
	escape: "\x1b",
	tab: "\t",
	"shift+tab": "\x1b[Z",
	backspace: "\x7f",
	pageup: "\x1b[5~",
	pagedown: "\x1b[6~",
	home: "\x1b[H",
	end: "\x1b[F",
};

/** Feed named keys (see KEYS) or literal text to `component.handleInput`. */
export function press(component: Component, ...keys: string[]): void {
	for (const key of keys) component.handleInput?.(KEYS[key.toLowerCase()] ?? key);
}

export { theme };
