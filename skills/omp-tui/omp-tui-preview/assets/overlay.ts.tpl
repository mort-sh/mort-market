/**
 * {{Name}} overlay: a keyboard-driven modal opened with ctx.ui.custom(..., { overlay: true }).
 * Resolves with the user's choice, or `undefined` on Esc.
 *
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --widths 70,40
 *   bun {{SKILL}}/scripts/preview.ts {{file}} --keys "right,left,enter"   # watch selection move + done()
 *   bun {{SKILL}}/scripts/lint-widget.ts {{file}}
 *
 * Install: import register{{Name}} from "./{{kebab}}";  export default (pi: ExtensionAPI) => register{{Name}}(pi);
 *
 * Input goes through matchesKey/Key (never raw "\x1b[A" compares) so user keybindings and the
 * kitty/legacy encodings both work.
 */
import type { ExtensionAPI, ExtensionCommandContext, Theme, ThemeColor } from "@oh-my-pi/pi-coding-agent";
import type { Component } from "@oh-my-pi/pi-tui";
import { Key, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@oh-my-pi/pi-tui";

{{PAINT}}

// ─── Model ──────────────────────────────────────────────────────────────────────────────────────

export interface {{Name}}Choice {
	value: string;
	label: string;
	/** Visual weight of the choice; `danger` is drawn in the error color. */
	kind?: "default" | "danger";
}

export interface {{Name}}Spec {
	title: string;
	body: string;
	tone?: Tone;
	choices: readonly {{Name}}Choice[];
}

// ─── Pure rendering ─────────────────────────────────────────────────────────────────────────────

/** Pure: spec + cursor -> bordered rows, each exactly `width` cells. */
export function render{{Name}}Lines(spec: {{Name}}Spec, selected: number, width: number, paint: Paint): string[] {
	const inner = Math.max(1, width - 4);
	const body: string[] = [""];
	if (!spec.body.trim()) body.push(paint.fg("dim", " (nothing to show)"));
	for (const row of wrapTextWithAnsi(spec.body, inner)) body.push(` ${row}`);
	body.push("");
	if (spec.choices.length === 0) {
		body.push(emptyRow(paint, "(no choices)", width));
	} else {
		const buttons = spec.choices.map((c, i) => {
			const color: ThemeColor = c.kind === "danger" ? "error" : "accent";
			const label = `${i === selected ? paint.cursor : " "} ${c.label}`;
			return i === selected ? paint.bold(paint.fg(color, label)) : paint.fg("muted", label);
		});
		body.push(` ${buttons.join("   ")}`);
	}
	body.push("");
	body.push(paint.fg("dim", ` tab/arrows choose${paint.dot}enter confirm${paint.dot}esc cancel`));
	const title = `${paint.mark(spec.tone ?? "info")} ${spec.title}`;
	return frame(paint, title, body, width, spec.tone === "failed" ? "error" : "borderAccent");
}

// ─── Component ──────────────────────────────────────────────────────────────────────────────────

export class {{Name}}Dialog implements Component {
	#selected = 0;

	constructor(
		private readonly spec: {{Name}}Spec,
		private readonly done: (result: string | undefined) => void,
		private readonly theme?: Theme,
		private readonly requestRender: () => void = () => undefined,
	) {}

	render(width: number): readonly string[] {
		return render{{Name}}Lines(this.spec, this.#selected, width, paintWith(this.theme)).map(r => truncateToWidth(r, width));
	}

	handleInput(data: string): void {
		const n = this.spec.choices.length;
		if (matchesKey(data, Key.escape)) return this.done(undefined);
		if (n === 0) return;
		if (matchesKey(data, Key.right) || matchesKey(data, Key.tab)) this.#selected = (this.#selected + 1) % n;
		else if (matchesKey(data, Key.left) || matchesKey(data, Key.shift("tab"))) this.#selected = (this.#selected + n - 1) % n;
		else if (matchesKey(data, Key.enter)) return this.done(this.spec.choices[this.#selected]?.value);
		else return;
		this.requestRender();
	}

	invalidate(): void {}
}

// ─── Extension wiring ───────────────────────────────────────────────────────────────────────────

/** Open the dialog; resolves to the chosen `value` or undefined (Esc). Works from any command handler. */
export function show{{Name}}(ctx: ExtensionCommandContext, spec: {{Name}}Spec): Promise<string | undefined> {
	return ctx.ui.custom<string | undefined>(
		(tui, theme, _keybindings, done) => new {{Name}}Dialog(spec, done, theme, () => tui.requestRender()),
		{ overlay: true, overlayOptions: { width: "60%", minWidth: 44, maxHeight: "80%", anchor: "center" } },
	);
}

export default function register{{Name}}(pi: ExtensionAPI): void {
	pi.registerCommand("{{kebab}}", {
		description: "Open the {{kebab}} dialog",
		handler: async (_args, ctx) => {
			const answer = await show{{Name}}(ctx, SAMPLE);
			ctx.ui.notify(answer ? `{{kebab}}: chose ${answer}` : "{{kebab}}: cancelled", "info");
		},
	});
}

// ─── Preview fixtures ───────────────────────────────────────────────────────────────────────────

const SAMPLE: {{Name}}Spec = {
	title: "Confirm action",
	tone: "busy",
	body: "This will rewrite 14 files in the current worktree. Uncommitted changes are kept; the branch is not deleted.",
	choices: [
		{ value: "apply", label: "Apply" },
		{ value: "skip", label: "Skip" },
		{ value: "discard", label: "Discard", kind: "danger" },
	],
};

/** Default preview factory: shape of ctx.ui.custom(factory). Try --keys "right,right,enter". */
export const preview = (_tui: unknown, theme: Theme, _kb: unknown, done: (v: string | undefined) => void): Component =>
	new {{Name}}Dialog(SAMPLE, done, theme);

/** `--export previewEmpty` */
export const previewEmpty = (_tui: unknown, theme: Theme, _kb: unknown, done: (v: string | undefined) => void): Component =>
	new {{Name}}Dialog({ title: "Nothing here", body: "", choices: [] }, done, theme);
