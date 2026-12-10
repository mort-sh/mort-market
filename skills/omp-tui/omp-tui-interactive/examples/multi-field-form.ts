/**
 * Multi-field form on Form + TextFormField + SelectFormField.
 *
 *  - tab / shift+tab move between fields (Form owns focus traversal)
 *  - enter validates the field, stores it and advances; Enter on the last
 *    field finishes when every field has a value
 *  - esc / ctrl+c cancels (tui.select.cancel)
 *  - the token field is masked (`secret: true`)
 *
 * Form does NOT own submit: each field's onSubmit does. `form.handleInput("\t")`
 * is the supported way to advance programmatically (Form has no setActive()).
 *
 * Verified against @oh-my-pi/pi-tui 18.12.2.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import {
	type Component,
	type Focusable,
	type FormField,
	Form,
	type FormFieldTheme,
	SelectFormField,
	Text,
	TextFormField,
	type Theme,
	truncateToWidth,
} from "@oh-my-pi/pi-tui";
import { keyHint, rawKeyHint } from "@oh-my-pi/pi-tui/chrome";
import { getSelectListTheme } from "@oh-my-pi/pi-tui/theme/tui-adapters";

export interface ServerConfig {
	name: string;
	port: string;
	transport: string;
	token: string;
}

function makeFieldTheme(theme: Theme): FormFieldTheme {
	return {
		label: text => theme.bold(theme.fg("accent", text)),
		description: text => theme.fg("muted", text),
		error: text => theme.fg("error", text),
		hint: text => theme.fg("dim", text),
	};
}

export class ServerForm implements Component, Focusable {
	readonly form: Form;
	readonly #values: Partial<ServerConfig> = {};
	readonly #fields: FormField[];
	readonly #hint: Text;

	constructor(
		private readonly theme: Theme,
		done: (value: ServerConfig | undefined) => void,
	) {
		const fieldTheme = makeFieldTheme(theme);
		const cancel = () => done(undefined);
		const advance = () => this.form.handleInput("\t");

		const name = new TextFormField({
			theme: fieldTheme,
			label: "Name",
			description: "lowercase letters, digits and dashes",
			empty: "reject",
			emptyError: "A name is required.",
			validate: value => (/^[a-z0-9-]+$/.test(value) ? undefined : "Use a-z, 0-9 and - only."),
			onSubmit: value => {
				this.#values.name = value;
				advance();
			},
			onCancel: cancel,
		});
		const port = new TextFormField({
			theme: fieldTheme,
			leadingSpace: true,
			label: "Port",
			initialValue: "8080",
			empty: "reject",
			validate: value => {
				const n = Number(value);
				return Number.isInteger(n) && n >= 1 && n <= 65535 ? undefined : "Port must be 1-65535.";
			},
			onSubmit: value => {
				this.#values.port = value;
				advance();
			},
			onCancel: cancel,
		});
		const transport = new SelectFormField({
			theme: fieldTheme,
			leadingSpace: true,
			label: "Transport",
			items: [
				{ value: "stdio", label: "stdio", description: "spawn a local process" },
				{ value: "http", label: "http", description: "streamable HTTP" },
				{ value: "sse", label: "sse", description: "legacy server-sent events" },
			],
			currentValue: "stdio",
			selectTheme: getSelectListTheme(),
			onSubmit: value => {
				this.#values.transport = value;
				advance();
			},
			onCancel: cancel,
		});
		const token = new TextFormField({
			theme: fieldTheme,
			leadingSpace: true,
			label: "Token",
			secret: true, // renders bullets; the real value never reaches the screen
			empty: "reject",
			onSubmit: value => {
				this.#values.token = value;
				const missing = (["name", "port", "transport"] as const).filter(key => !this.#values[key]);
				if (missing.length === 0) done(this.#values as ServerConfig);
				// TextFormField.submit() clears the error after onSubmit returns, so
				// setError() here would be wiped; a thrown Error is shown as the field error.
				else throw new Error(`Still missing: ${missing.join(", ")} (shift+tab to go back).`);
			},
			onCancel: cancel,
		});
		this.#fields = [name, port, transport, token];
		this.form = new Form({ fields: this.#fields, onCancel: cancel });
		this.#hint = new Text(
			theme.fg(
				"dim",
				[rawKeyHint(["tab", "shift+tab"], "next/prev"), keyHint("tui.input.submit", "confirm"), keyHint("tui.select.cancel", "cancel")].join("  "),
			),
			0,
			0,
		);
	}

	// --- Focusable: forward to the Form so the active field gets the cursor marker.
	get focused(): boolean {
		return this.form.focused;
	}
	set focused(value: boolean) {
		this.form.focused = value;
	}
	setUseTerminalCursor(use: boolean): void {
		this.form.setUseTerminalCursor(use);
	}

	handleInput(data: string): void {
		this.form.handleInput(data);
	}

	pasteText(text: string): void {
		this.form.pasteText(text); // OSC 5522 style paste transport
	}

	render(width: number): readonly string[] {
		return [
			this.theme.bold(truncateToWidth("New server", width)),
			"",
			...this.form.render(width),
			"",
			...this.#hint.render(width),
		];
	}

	invalidate(): void {
		this.form.invalidate();
		this.#hint.invalidate();
	}

	dispose(): void {
		this.form.dispose();
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("form-demo", {
		description: "Multi-field form demo (Form)",
		handler: async (_args, ctx) => {
			const result = await ctx.ui.custom<ServerConfig | undefined>(
				(_tui, theme, _kb, done) => new ServerForm(theme, done),
			);
			ctx.ui.notify(result ? `saved ${result.name}:${result.port}` : "cancelled", "info");
		},
	});
}
