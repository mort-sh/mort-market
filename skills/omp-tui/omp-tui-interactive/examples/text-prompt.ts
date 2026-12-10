/**
 * Single-line text prompt on the raw Input component with validation.
 *
 *  - live feedback while typing (checked after every keystroke that changed the value)
 *  - enter submits only when valid; otherwise the error stays on screen
 *  - esc / ctrl+c cancels (Input fires onEscape for tui.select.cancel)
 *  - Focusable wrapper: TUI sets `focused` on THIS component only, so it must
 *    forward focus to the Input (cursor marker for IME + hardware cursor)
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { type Component, type Focusable, Input, type Theme, truncateToWidth } from "@oh-my-pi/pi-tui";
import { keyHint } from "@oh-my-pi/pi-tui/chrome";

export interface TextPromptOptions {
	title: string;
	/** Return an error message, or undefined when the value is acceptable. */
	validate?: (value: string) => string | undefined;
	initial?: string;
	secret?: boolean;
	/** Shown dim under the input while the value is valid. */
	okText?: (value: string) => string | undefined;
}

export class TextPrompt implements Component, Focusable {
	readonly input = new Input();
	#error: string | undefined;
	#touched = false;

	constructor(
		private readonly theme: Theme,
		private readonly options: TextPromptOptions,
		done: (value: string | undefined) => void,
	) {
		this.input.mask = options.secret ?? false;
		if (options.initial) this.input.setValue(options.initial);
		this.input.onSubmit = value => {
			this.#touched = true;
			this.#error = options.validate?.(value);
			if (!this.#error) done(value);
		};
		this.input.onEscape = () => done(undefined);
	}

	// --- Focusable ---------------------------------------------------------
	get focused(): boolean {
		return this.input.focused;
	}
	set focused(value: boolean) {
		this.input.focused = value;
	}
	setUseTerminalCursor(use: boolean): void {
		this.input.setUseTerminalCursor(use);
	}

	handleInput(data: string): void {
		const before = this.input.getValue();
		this.input.handleInput(data);
		const after = this.input.getValue();
		// Revalidate live, but stay quiet until the user typed something or tried to submit.
		if (after !== before) {
			this.#touched = true;
			this.#error = this.options.validate?.(after);
		}
	}

	pasteText(text: string): void {
		this.input.pasteText(text);
		this.#error = this.options.validate?.(this.input.getValue());
	}

	render(width: number): readonly string[] {
		const t = this.theme;
		const value = this.input.getValue();
		const status = !this.#touched
			? ""
			: this.#error
				? t.fg("error", `x ${this.#error}`)
				: t.fg("success", `ok ${this.options.okText?.(value) ?? ""}`.trimEnd());
		const hint = t.fg("dim", `${keyHint("tui.input.submit", "confirm")}  ${keyHint("tui.select.cancel", "cancel")}`);
		return [
			t.bold(t.fg("accent", truncateToWidth(this.options.title, width))),
			...this.input.render(width),
			truncateToWidth(status, width),
			truncateToWidth(hint, width),
		];
	}

	invalidate(): void {
		this.input.invalidate();
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("prompt-demo", {
		description: "Validated text prompt demo (Input)",
		handler: async (_args, ctx) => {
			const value = await ctx.ui.custom<string | undefined>(
				(_tui, theme, _kb, done) =>
					new TextPrompt(
						theme,
						{
							title: "Branch name",
							initial: "feat/",
							validate: v =>
								/^[\w./-]+$/.test(v) && !v.endsWith("/") ? undefined : "letters, digits, . _ - / only; no trailing slash",
							okText: v => `${v.length} chars`,
						},
						done,
					),
			);
			ctx.ui.notify(value ? `branch ${value}` : "cancelled", "info");
		},
	});
}
