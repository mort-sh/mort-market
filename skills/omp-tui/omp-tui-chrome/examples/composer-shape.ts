/**
 * Register a custom composer (input editor) shape via `pi.registerComposerShape`.
 *
 * "Accent dock": a full-width accent rule above a borderless prompt, with the status line's right group docked
 * on the rule (statusAttachment "top-rule-chip") and the left group as a bar below (bottomBar "left").
 * Shape metadata is a CONTRACT (pi-tui/src/components/composer/types.ts): every returned row must be exactly
 * `ctx.width` cells; keep the supplied `gutter`, `text` and `pad` untouched.
 *
 * The user picks it in /settings -> Appearance -> Composer Shape (persisted as `composer.shape` = style.id).
 * An extension cannot select it programmatically (UNVERIFIED: no API found). Use a package-qualified id.
 * Built-ins: box, band, claude, pi, borderless, rule, field, rail (cannot be replaced).
 *
 * Verified against @oh-my-pi/pi-coding-agent + pi-tui 18.12.2.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { type ComposerChromeContext, type ComposerRowContext, type ComposerStyle, renderTopRule } from "@oh-my-pi/pi-tui";

const accentDock: ComposerStyle = {
	id: "demo.accent-dock",
	filledSurface: false, // keep the host's themed text color (omit => treated as filled for extension ids)
	sideBorders: false, // rows own no side glyphs -> no cursor-reserve column / scrollbar
	verticalChrome: 1, // exactly the one top rule
	statusAttachment: "top-rule-chip",
	bottomBar: "left",
	bottomBarGap: true,
	defaultPromptGutter: "❯ ",

	defaultPaddingX: () => 0,
	sideChromeWidth: paddingX => paddingX,

	// renderTopRule draws the rule and docks ctx.topBorder (status chip) at the right edge, truncating if needed.
	renderTop: (ctx: ComposerChromeContext) => renderTopRule({ ...ctx, borderColor: ctx.accentColor }),
	renderRow: (ctx: ComposerRowContext) => [ctx.gutter + ctx.text + ctx.pad],
	renderBottom: () => undefined,
};

export default function composerShapeExtension(pi: ExtensionAPI): void {
	pi.registerComposerShape({
		label: "Accent Dock",
		description: "Accent rule above a borderless prompt, status docked on the rule",
		style: accentDock,
	});
}
