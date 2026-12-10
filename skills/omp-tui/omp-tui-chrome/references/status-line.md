# Status line anatomy (`pi-tui/src/status-line/*`) and how an extension appears in it

Verified against `@oh-my-pi/pi-tui` **18.12.2**. The status line is **host-owned and closed**: an extension cannot define,
register, replace or reorder segments. (Upstream: PR #13582 / issues #8699 #9021 are open; per the online notes, not re-verified.)
The only extension hooks are `ctx.ui.setStatus(key, text)` (text rows / the `status` segment) and widgets. Everything below is
for understanding the look so your widgets match, and for the two ways to reuse the pieces (`renderSegment`, `getSeparator`).

## Files

| File | Role |
|---|---|
| `schema.ts` | `STATUS_LINE_SEGMENT_IDS` (closed list), presets, separator styles, `CUSTOM_STATUS_LINE_DEFAULTS`, `ContextLineMode` |
| `types.ts` | `StatusLineSegment {id, render(ctx): {content, visible}, describe(ctx)}`, `SegmentContext` (everything a segment reads), `StatusLineSettings`, `PresetDef`, `SeparatorDef` |
| `segments.ts` | `SEGMENTS: Record<StatusLineSegmentId, StatusLineSegment>` (`:1301`), `renderSegment(id, ctx)` (`:1331`), `describeSegment`, `ALL_SEGMENT_IDS` (`:1344`) |
| `presets.ts` | `STATUS_LINE_PRESETS` (`default minimal compact full nerd ascii custom`), `getPreset` |
| `separators.ts` | `getSeparator(style, theme)` -> `{left, right, endCaps?}` for `powerline powerline-thin slash pipe block none ascii` |
| `component.ts` (3881 lines) | `StatusLineComponent`: builds the bar per layout, caches by revision, holds hook statuses |
| `host.ts` | `StatusLineSession` / `StatusLineHost` interfaces (what the host injects) |
| `footer.ts` | `FooterComponent` (pi-style footer with `extensionStatuses`; no importer found in pi-coding-agent/pi-tui src, so effectively unused by the live TUI) |
| `startup.ts`, `context-usage.ts`, `metrics.ts`, `loop.ts`, `git-utils.ts` | startup placeholder bar, context-window accounting, billing text, loop-mode text |

## Segment ids (27, closed)
`pi status model mode path git pr subagents token_in token_out token_total token_rate cost context_pct context_total time_spent time session hostname cache_read cache_write cache_hit session_name usage collab stream vim`
(`schema.ts:2-30`). Sample renders: `rendered-samples.md` / run `bun scripts/status-segments.ts`.
Rendered look in the default `unicode` preset: `π`, `🗑 …/omp-tui-chrome` (path), `⑂ main *2 +1` (git), `⤵ 12K`, `⤴ 3.4K`, `🪙 15K`, `⚡ 55.0 tok/s`, `$0.42`, `◫ 41.5%/200K ⟲`, `⏱ 1m5s`, `⏱ 12:34`, `💾 80.65%`. Icons come from `theme.icon.*` (preset-dependent) and colors from `statusLine*` theme tokens (`statusLineSep, Model, Path, GitClean, GitDirty, Context, Spend, Staged, Dirty, Untracked, Output, Cost, Subagents`).

## Segment anatomy

```ts
interface StatusLineSegment {
  id: StatusLineSegmentId;
  render(ctx: SegmentContext): { content: string /* styled */; visible: boolean };
  describe(ctx: SegmentContext): SegmentView | null;   // Tern native terminal only
}
```
A segment is a pure function of `SegmentContext` (session facts + clock + options). Example, the only extension-fed one (`segments.ts:261-287`):
```ts
const statusSegment = { id: "status", render(ctx) {
  // for each status of ctx.hookStatuses (key-sorted): sanitizeStatusText -> joined with theme.sep.dot
  return { content: accentFg(ctx, "accent", text), visible: text.length > 0 };
}};
```
Joined with the dim dot separator, forced accent color, SGR from your text is **stripped** here (`sanitizeStatusText`, not the SGR-keeping `sanitizeHookStatusText`).

## Layout pipeline (`component.ts:2896-3230`)
1. Settings resolve (`preset` or custom `leftSegments` / `rightSegments`, `separator`, `segmentOptions`, `showHookStatus`, `transparent`, `contextLine`, `sessionAccent`, `compactThinkingLevel`).
2. Each id in left/right -> `renderSegment`; hidden or empty ones are skipped.
3. Five layouts: `box` (embedded in the editor's top border, with a context gauge between the groups), `band` (default composer: flush soft-capped band), `plain-full`, `plain-left`, `plain-right` (standalone bottom bar / rule chip: **no background, dot separators**).
4. Groups are `bg+fg + " " + parts.join(" sep ") + " "` plus powerline end caps (only for separator styles that define `endCaps` and a non-transparent background).
5. Overflow policy (`:3117-3200`): shrink `session_name` to >= 8 cells, then **drop right segments from the right**, shrink `path` to >= 8 cells, then drop left segments from the right (never `path` first). So late/rare facts belong at the right end; the cwd survives longest.
6. Output is cached per layout and invalidated by `renderRevision` / input revision / clock tick / external inputs (git, usage); `invalidate()` on theme switches.

## Hook (extension) statuses
`setHookStatus` (`component.ts:1237`): `Map<key,text>`, sorted by key, deduped; cache invalidated on change.
`render()` (`:3866-3880`) = optional standalone bottom bar + **one row per hook status** (`truncateToWidth(sanitizeHookStatusText(text), width)`) unless `statusLine.showHookStatus` is false. Rows sit below the editor/below-widgets, in the status-line host mounted last (`composer.setRuntimeChildren`, `prompt/composer.ts:1048-1068`).
Therefore the idioms:
- **Short state flag** ("indexing 42%", "plan: build"): `setStatus("myext", theme.fg("accent", "…"))` (SGR colors survive on the row form).
- **Several facts**: use several keys (`myext:a`, `myext:b`); they sort lexicographically, so prefix with an order digit if order matters.
- **Rich/live/multi-row**: widget, not status.
- **Clear on teardown**: `setStatus(key, undefined)`.

## Reusing status-line pieces in your own widget
- Separators: `getSeparator("powerline-thin", theme)` -> use `.left` between fragments; or just `theme.sep.dot/slash/pipe`.
- Segment text: `renderSegment("context_pct", ctx)` needs a `SegmentContext` (huge); not worth it. Build the same look from `getContextUsage*` (chrome) + `theme.icon.context` instead.
- Presets/colors: `STATUS_LINE_PRESETS`, `theme.fg("statusLinePath", ...)`.
- A pseudo-segment strip under the editor: `setWidget(key, factory, {placement: "belowEditor"})` whose single row mimics the `plain-full` bar (`examples/header-footer-bars.ts`). It is *not* inside the real bar and does not follow the user's segment/separator settings.
