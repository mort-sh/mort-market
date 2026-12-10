/**
 * Preview a REAL pi-tui component driven by keys:
 *   bun scripts/preview.ts examples/demo-select-list.ts --widths 60,30 --keys "down*2,enter"
 * Factory shape = what ctx.ui.custom() / setWidget() call: (tui, theme, keybindings, done) => Component.
 */
import { type Component, getSelectListTheme, SelectList, type SelectItem } from "@oh-my-pi/pi-tui";

const items: SelectItem[] = [
	{ value: "list", label: "List worktrees", description: "show every worktree" },
	{ value: "switch", label: "Switch to a worktree", description: "cd the session", hint: "enter" },
	{ value: "remove", label: "Remove worktree", description: "delete branch too", confirmation: "Press enter again to remove" },
	{ value: "locked", label: "Locked item", disabled: true },
];

export default function createPicker(_tui: unknown, _theme: unknown, _kb: unknown, done: (value: string | undefined) => void): Component {
	const list = new SelectList(items, 6, getSelectListTheme());
	list.onSelect = item => done(item.value);
	list.onCancel = () => done(undefined);
	return list;
}
