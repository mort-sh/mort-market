/**
 * ADAPTER PATTERN: preview a pure `renderXLines(state, width, theme?)` function whose inputs are
 * data, by wrapping it in a `(width, theme) => string[]` default export.
 *
 *   bun scripts/preview.ts examples/adapter-worktrunk.ts --widths 100,60,36
 *   bun scripts/preview.ts examples/adapter-worktrunk.ts --theme none          # themeless path
 *   bun scripts/preview.ts examples/adapter-worktrunk.ts --export empty        # empty state
 *
 * The target module (worktrunk-extension/src/render.ts) is imported read-only.
 * Override its location with WORKTRUNK_RENDER=/abs/path/render.ts.
 */
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const target =
	process.env.WORKTRUNK_RENDER ?? path.join(os.homedir(), "projects", "omp-extensions", "worktrunk-extension", "src", "render.ts");
const { renderWorktreeLines, renderMinimalLine, createWorktreeWidget, renderWorktrunkResult } = (await import(pathToFileURL(target).href)) as {
	renderWorktrunkResult(details: unknown, theme: unknown): { render(width: number): readonly string[] };
	renderWorktreeLines(entries: unknown[], width: number, theme?: unknown, options?: Record<string, unknown>): string[];
	renderMinimalLine(entries: unknown[], theme?: unknown): string[];
	createWorktreeWidget(
		getEntries: () => unknown[],
		getDetail: () => "minimal" | "compact" | "full",
		getPadTop?: () => boolean,
	): (tui: unknown, theme: unknown) => { render(width: number): readonly string[] };
};

const commit = { sha: "1318ea5", short_sha: "1318ea5", message: "Render UI: align columns across rows", timestamp: 0 };
const clean = { staged: false, modified: false, untracked: false, renamed: false, deleted: false, diff: { added: 0, deleted: 0 } };
const wt = (over: Record<string, unknown>) => ({
	kind: "worktree",
	branch: "master",
	path: "C:/repo",
	commit,
	working_tree: clean,
	main_state: "is_main",
	worktree: { detached: false },
	is_main: false,
	is_current: false,
	is_previous: false,
	symbols: "^",
	...over,
});

export const entries = [
	wt({ is_main: true, is_current: true }),
	wt({ branch: "feature/very-long-branch-name-that-forces-truncation", path: "C:/repo.feat", main: { ahead: 3, behind: 1 }, main_state: "diverged", symbols: "+!", working_tree: { ...clean, modified: true, diff: { added: 42, deleted: 7 } } }),
	{ kind: "branch", branch: "lonely", commit, main_state: "empty", main: { ahead: 0, behind: 0 }, is_main: false, is_current: false, is_previous: false, symbols: "_/" },
];

/** Default: full list (header + one aligned row per entry). */
export default (width: number, theme?: unknown): string[] => renderWorktreeLines(entries, width, theme);

/** `--export empty`: the explicit empty state. */
export const empty = (width: number, theme?: unknown): string[] => renderWorktreeLines([], width, theme);

/** `--export minimal`: one-line detail level. */
export const minimal = (_width: number, theme?: unknown): string[] => renderMinimalLine(entries, theme);

/** `--export widget`: the real factory `(tui, theme) => Component`, as setWidget receives it. */
export const widget = createWorktreeWidget(() => entries, () => "full", () => true);

/** `--export result`: the tool-result renderer, a (tui, theme) => Component factory. */
export const result = (_tui: unknown, theme: unknown) =>
	renderWorktrunkResult({ action: "merge", result: { branch: "feature/login", target: "main", squashed: true, rebased: true, committed: false, removed: true } }, theme);
