/**
 * FakeTerminal + mount(): run a component through the REAL TUI input pipeline
 * (setFocus -> `focused` flag -> handleInput -> automatic requestRender) without a tty.
 * Use it to prove focus propagation; use key-driver.ts when only handleInput/render matter.
 *
 *   const { tui, term, press } = mount(new MyPanel(theme, done));
 *   press("a", "\t", "\r");              // raw bytes, exactly what the terminal would send
 *   await settle();                      // let the scheduled render flush
 *   term.frames()                        // everything written to the terminal
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import { type Component, ensureThemeSync, type Terminal, TUI } from "@oh-my-pi/pi-tui";

export class FakeTerminal implements Terminal {
	onInput: ((data: string) => void) | undefined;
	readonly writes: string[] = [];
	columns = 60;
	rows = 24;
	kittyProtocolActive = false;
	kittyEnableSequence: string | null = null;
	get appearance() {
		return undefined;
	}
	start(onInput: (data: string) => void): void {
		this.onInput = onInput;
	}
	stop(): void {}
	async drainInput(): Promise<void> {}
	write(data: string): void {
		this.writes.push(data);
	}
	moveBy(): void {}
	hideCursor(): void {}
	showCursor(): void {}
	clearLine(): void {}
	clearFromCursor(): void {}
	clearScreen(): void {}
	setTitle(): void {}
	setProgress(): void {}
	onAppearanceChange(): void {}
	frames(): string {
		return this.writes.join("");
	}
}

/** Start a TUI on a FakeTerminal, add `component`, focus it, and return input helpers. */
export function mount(component: Component) {
	ensureThemeSync();
	const term = new FakeTerminal();
	const tui = new TUI(term, false);
	tui.start();
	tui.addChild(component);
	tui.setFocus(component);
	return {
		tui,
		term,
		/** Send raw input chunks through the terminal input path (what TUI#handleInput receives). */
		press(...chunks: string[]): void {
			for (const chunk of chunks) term.onInput?.(chunk);
		},
		/** Wait for the render scheduler to flush. */
		settle: (ms = 80) => new Promise<void>(resolve => setTimeout(resolve, ms)),
		stop: () => tui.stop(),
	};
}
