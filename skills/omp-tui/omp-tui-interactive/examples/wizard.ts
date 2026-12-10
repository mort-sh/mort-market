/**
 * Three-step wizard: input -> choice -> confirm, using WizardStep for layout.
 *
 * WizardStep is presentation only (heading / intro / content / status / footer
 * slots + height budget + mouse translation). The state machine lives here:
 *  - enter on a step commits it and moves forward
 *  - esc goes back one step; esc on step 1 cancels the wizard
 *  - the controller owns focus: it forwards `focused` to the active Input
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import {
	type Component,
	type Focusable,
	Input,
	SelectList,
	Text,
	type Theme,
	WizardStep,
} from "@oh-my-pi/pi-tui";
import { keyHint } from "@oh-my-pi/pi-tui/chrome";
import { getSelectListTheme } from "@oh-my-pi/pi-tui/theme/tui-adapters";

export interface WizardResult {
	name: string;
	template: string;
}

const TEMPLATES = [
	{ value: "minimal", label: "minimal", description: "one file, no deps" },
	{ value: "widget", label: "widget", description: "status-line widget" },
	{ value: "tool", label: "tool", description: "LLM-callable tool" },
];

export class ProjectWizard implements Component, Focusable {
	#step = 0;
	#focused = false;
	#current!: WizardStep;
	#input: Input | undefined;
	#name = "";
	#template = "minimal";
	#error = new Text("", 0, 0);

	constructor(
		private readonly theme: Theme,
		private readonly done: (result: WizardResult | undefined) => void,
	) {
		this.#enter(0);
	}

	get focused(): boolean {
		return this.#focused;
	}
	set focused(value: boolean) {
		this.#focused = value;
		if (this.#input) this.#input.focused = value;
	}
	setUseTerminalCursor(use: boolean): void {
		this.#input?.setUseTerminalCursor(use);
	}

	#back(): void {
		if (this.#step === 0) this.done(undefined);
		else this.#enter(this.#step - 1);
	}

	#footer(extra: string): Text {
		const t = this.theme;
		return new Text(t.fg("dim", `${extra}  ${keyHint("tui.select.cancel", this.#step === 0 ? "cancel" : "back")}`), 0, 0);
	}

	#enter(step: number): void {
		const t = this.theme;
		this.#step = step;
		this.#input = undefined;
		this.#error.setText("");
		const title = (text: string) => new Text(t.bold(t.fg("accent", `Step ${step + 1}/3  ${text}`)), 0, 0);

		if (step === 0) {
			const input = new Input();
			input.setValue(this.#name);
			input.focused = this.#focused;
			input.onSubmit = value => {
				if (!/^[a-z][a-z0-9-]*$/.test(value)) {
					this.#error.setText(t.fg("error", "Start with a letter; a-z, 0-9, - only."));
					return;
				}
				this.#name = value;
				this.#enter(1);
			};
			input.onEscape = () => this.#back();
			this.#input = input;
			this.#current = new WizardStep({
				kind: "input",
				heading: title("Name your project"),
				content: input,
				status: this.#error,
				footer: this.#footer(keyHint("tui.input.submit", "next")),
			});
		} else if (step === 1) {
			const list = new SelectList(TEMPLATES, 5, getSelectListTheme());
			list.setSelectedValue(this.#template);
			list.onSelect = item => {
				this.#template = item.value;
				this.#enter(2);
			};
			list.onCancel = () => this.#back();
			this.#current = new WizardStep({
				kind: "choice",
				heading: title("Choose a template"),
				intro: new Text(t.fg("muted", `Project: ${this.#name}`), 0, 0),
				content: list,
				footer: this.#footer(keyHint("tui.select.confirm", "next")),
			});
		} else {
			const list = new SelectList(
				[
					{ value: "yes", label: "Create it", description: `${this.#name} (${this.#template})` },
					{ value: "no", label: "Go back" },
				],
				2,
				getSelectListTheme(),
			);
			list.onSelect = item => {
				if (item.value === "yes") this.done({ name: this.#name, template: this.#template });
				else this.#back();
			};
			list.onCancel = () => this.#back();
			this.#current = new WizardStep({
				kind: "confirm",
				heading: title("Confirm"),
				content: list,
				footer: this.#footer(keyHint("tui.select.confirm", "choose")),
			});
		}
	}

	handleInput(data: string): void {
		this.#current.handleInput(data);
	}

	render(width: number): readonly string[] {
		return this.#current.render(width);
	}

	invalidate(): void {
		this.#current.invalidate();
	}

	dispose(): void {
		this.#current.dispose();
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("wizard-demo", {
		description: "3-step wizard demo (WizardStep)",
		handler: async (_args, ctx) => {
			const result = await ctx.ui.custom<WizardResult | undefined>(
				(_tui, theme, _kb, done) => new ProjectWizard(theme, done),
			);
			ctx.ui.notify(result ? `create ${result.name} from ${result.template}` : "cancelled", "info");
		},
	});
}
