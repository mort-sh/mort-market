/**
 * Persisted widget preferences: how much the widget shows and where it sits. Stored as JSON in omp's agent dir
 * so they survive sessions. Missing, unreadable or malformed files fall back to defaults field by field.
 * Add a field: extend `Settings`, `DEFAULT_SETTINGS` and `parseSettings` (and its test).
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { getAgentDir } from "@oh-my-pi/pi-coding-agent";

/** - `off`: no widget. - `minimal`: one line. - `compact`: header plus the latest row. - `full`: header plus every row. */
export const DETAILS = ["off", "minimal", "compact", "full"] as const;
export type Detail = (typeof DETAILS)[number];

export const POSITIONS = ["above", "below"] as const;
export type Position = (typeof POSITIONS)[number];

export interface Settings {
	detail: Detail;
	position: Position;
}

export const DEFAULT_SETTINGS: Settings = { detail: "full", position: "below" };

export const isDetail = (value: unknown): value is Detail => DETAILS.includes(value as Detail);
export const isPosition = (value: unknown): value is Position => POSITIONS.includes(value as Position);

/** Next detail level, wrapping from `full` back to `off`. */
export function nextDetail(detail: Detail): Detail {
	return DETAILS[(DETAILS.indexOf(detail) + 1) % DETAILS.length];
}

export function parseSettings(raw: unknown): Settings {
	const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	return {
		detail: isDetail(data.detail) ? data.detail : DEFAULT_SETTINGS.detail,
		position: isPosition(data.position) ? data.position : DEFAULT_SETTINGS.position,
	};
}

export function defaultSettingsPath(): string {
	return path.join(getAgentDir(), "my-omp-extension.json");
}

export async function loadSettings(file = defaultSettingsPath()): Promise<Settings> {
	try {
		return parseSettings(JSON.parse(await fs.readFile(file, "utf8")));
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

export async function saveSettings(settings: Settings, file = defaultSettingsPath()): Promise<void> {
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, `${JSON.stringify(settings, null, "\t")}\n`, "utf8");
}
