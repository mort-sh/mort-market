/**
 * Multi-step wizard overlay: choice steps, a text step (embedded Input), and an automatic review
 * step. Progress dots in the title area, per-step hint bar, Shift+Tab goes back, Esc cancels the
 * whole wizard, Enter advances. Resolves with the collected answers (or undefined).
 * Command: /wizard
 *
 * Needs ./_frame.ts.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { type Component, type Focusable, Input, matchesKey, type TUI, wrapTextWithAnsi } from "@oh-my-pi/pi-tui";
import { matchesSelectCancel, matchesSelectDown, matchesSelectUp } from "@oh-my-pi/pi-tui/keybinding-matchers";
import type { Theme } from "@oh-my-pi/pi-tui/theme";
import { frame, type Hint, hintBar, innerWidth } from "./_frame";

export interface ChoiceOption {
	value: string;
	label: string;
	description?: string;
}
export type Step =
	| { kind: "choice"; id: string; title: string; prompt: string; options: ChoiceOption[] }
	| { kind: "text"; id: string; title: string; prompt: string; placeholder?: string; validate?: (v: string) => string | undefined };

export type Answers = Record<string, string>;

export class WizardOverlay implements Component, Focusable {
	#index = 0;
	#cursor = 0; // choice cursor for the current step
	#error: string | undefined;
	readonly #answers: Answers = {};
	readonly #input = new Input();
	/** TUI sets this on focus changes; forward it so the Input draws its caret. */
	#focused = false;

	constructor(
		private readonly tui: TUI,
		private readonly theme: Theme,
		private readonly steps: readonly Step[],
		private readonly done: (answers: Answers | undefined) => void,
	) {
		this.#input.prompt = theme.fg("accent", "> ");
		this.#input.onSubmit = () => this.#advance();
		this.#enter(0);
	}

	get focused(): boolean {
		return this.#focused;
	}
	set focused(value: boolean) {
		this.#focused = value;
		this.#input.focused = value;
	}

	invalidate(): void {
		this.#input.invalidate();
	}

	dispose(): void {}

	// "review" is the virtual last step (index === steps.length)
	get #isReview(): boolean {
		return this.#index === this.steps.length;
	}
	get #step(): Step | undefined {
		return this.steps[this.#index];
	}

	#enter(index: number): void {
		this.#index = index;
		this.#error = undefined;
		const step = this.#step;
		if (step?.kind === "choice") {
			const saved = step.options.findIndex(o => o.value === this.#answers[step.id]);
			this.#cursor = Math.max(0, saved);
		} else if (step?.kind === "text") {
			this.#input.setValue(this.#answers[step.id] ?? "");
		}
		this.tui.requestRender();
	}

	#advance(): void {
		const step = this.#step;
		if (this.#isReview) return this.done({ ...this.#answers });
		if (step?.kind === "choice") {
			this.#answers[step.id] = step.options[this.#cursor]!.value;
		} else if (step?.kind === "text") {
			const value = this.#input.getValue().trim();
			const problem = step.validate?.(value);
			if (problem) {
				this.#error = problem;
				return this.tui.requestRender();
			}
			this.#answers[step.id] = value;
		}
		this.#enter(this.#index + 1);
	}

	handleInput(data: string): void {
		if (matchesSelectCancel(data)) return this.done(undefined);
		if (matchesKey(data, "shift+tab")) return this.#index > 0 ? this.#enter(this.#index - 1) : undefined;
		const step = this.#step;
		if (step?.kind === "text") {
			this.#error = undefined;
			this.#input.handleInput(data); // Enter -> onSubmit -> #advance
			return this.tui.requestRender();
		}
		if (matchesKey(data, "enter")) return this.#advance();
		if (step?.kind === "choice") {
			const last = step.options.length - 1;
			if (matchesSelectUp(data)) this.#cursor = this.#cursor <= 0 ? last : this.#cursor - 1;
			else if (matchesSelectDown(data)) this.#cursor = this.#cursor >= last ? 0 : this.#cursor + 1;
			else return;
			this.tui.requestRender();
		}
	}

	render(width: number): readonly string[] {
		const { theme } = this;
		const inner = innerWidth(width);
		const total = this.steps.length + 1;
		const dots = Array.from({ length: total }, (_, i) =>
			i === this.#index ? theme.fg("accent", theme.radio.selected) : theme.fg(i < this.#index ? "success" : "dim", i < this.#index ? theme.status.success : theme.radio.unselected),
		).join(" ");
		const stepTitle = this.#isReview ? "Review" : this.#step!.title;
		const body: string[] = [`${dots}  ${theme.fg("muted", `Step ${this.#index + 1} of ${total}`)}`, ""];

		const step = this.#step;
		if (step) {
			body.push(theme.bold(step.prompt), "");
			if (step.kind === "choice") {
				step.options.forEach((option, i) => {
					const active = i === this.#cursor;
					const mark = active ? theme.fg("accent", `${theme.nav.cursor} ${theme.radio.selected}`) : `  ${theme.fg("dim", theme.radio.unselected)}`;
					body.push(`${mark} ${active ? theme.fg("accent", option.label) : option.label}`);
					if (option.description) {
						for (const line of wrapTextWithAnsi(option.description, Math.max(1, inner - 6))) body.push(`      ${theme.fg("muted", line)}`);
					}
				});
			} else {
				body.push(...this.#input.render(inner));
				if (this.#error) body.push("", theme.fg("error", `${theme.status.error} ${this.#error}`));
				else if (step.placeholder && this.#input.getValue() === "") body.push("", theme.fg("dim", step.placeholder));
			}
		} else {
			for (const s of this.steps) {
				const value = this.#answers[s.id] ?? theme.fg("dim", "(skipped)");
				body.push(`${theme.fg("muted", s.title.padEnd(14))} ${value}`);
			}
			body.push("", theme.fg("success", "Everything look right? Press Enter to apply."));
		}
		// Keep the frame height stable while stepping so the overlay does not jump.
		const maxBody = Math.max(...this.steps.map(s => (s.kind === "choice" ? 2 + s.options.length * 2 + 2 : 8)), this.steps.length + 4);
		while (body.length < maxBody) body.push("");

		const hints: Hint[] = [];
		if (step?.kind === "choice") hints.push([["up", "down"], "choose"]);
		hints.push(["enter", this.#isReview ? "apply" : step?.kind === "text" ? "submit" : "next"]);
		if (this.#index > 0) hints.push(["shift+tab", "back"]);
		hints.push(["escape", "cancel"]);
		return frame(`Setup - ${stepTitle}`, body, hintBar(hints, inner), width);
	}
}

const STEPS: Step[] = [
	{
		kind: "choice",
		id: "runtime",
		title: "Runtime",
		prompt: "Pick a runtime",
		options: [
			{ value: "bun", label: "Bun", description: "Fast startup, built-in test runner and bundler." },
			{ value: "node", label: "Node.js", description: "Widest compatibility." },
		],
	},
	{
		kind: "text",
		id: "name",
		title: "Name",
		prompt: "Project name",
		placeholder: "lowercase, dashes allowed",
		validate: v => (/^[a-z][a-z0-9-]*$/.test(v) ? undefined : "Use lowercase letters, digits and dashes"),
	},
	{
		kind: "choice",
		id: "ci",
		title: "CI",
		prompt: "Add a CI workflow?",
		options: [
			{ value: "yes", label: "Yes", description: "GitHub Actions: typecheck + test on every push." },
			{ value: "no", label: "No" },
		],
	},
];

export default function (pi: ExtensionAPI) {
	pi.registerCommand("wizard", {
		description: "Demo multi-step wizard overlay",
		handler: async (_args, ctx) => {
			if (ctx.mode !== "tui") return ctx.ui.notify("/wizard needs the interactive TUI", "warning");
			const answers = await ctx.ui.custom<Answers | undefined>(
				(tui, theme, _kb, done) => new WizardOverlay(tui, theme, STEPS, done),
				{ overlay: true, overlayOptions: { anchor: "center", width: 64, minWidth: 40, maxHeight: "90%", margin: 1 } },
			);
			if (!answers) return ctx.ui.notify("Setup cancelled", "info");
			ctx.ui.notify(`Setup: ${JSON.stringify(answers)}`, "info");
		},
	});
}
