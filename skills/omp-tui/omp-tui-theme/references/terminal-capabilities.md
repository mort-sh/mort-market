# Terminal capability detection

Verified against `@oh-my-pi/pi-tui` 18.12.2, `src/terminal-capabilities.ts` (1538 lines), `src/render/hyperlink.ts`, `src/theme/color.ts`, `src/glyph-protocol.ts`.
Import: `import { TERMINAL, TERMINAL_ID, detectTerminalId, getCellDimensions, ImageProtocol } from "@oh-my-pi/pi-tui"`.

An extension rarely needs to branch on the terminal: omp already degrades its own components. Query capabilities only for (a) images, (b) hyperlinks you emit yourself,
(c) deciding between rich and plain glyph strategies when theme glyphs are not enough. Everything else: use theme tokens and glyphs and let the host adapt.

## `TERMINAL` (the mutable singleton, `terminal-capabilities.ts:705-770`)

Resolved once at import from env + TTY state, then adjusted at runtime by probes (DA1, DECRQM, OSC 11, Glyph Protocol, size queries). Read the field when you render; do not cache across frames.

| Field | Meaning | Static source / runtime change |
|---|---|---|
| `id: TerminalId` | `kitty ghostty wezterm iterm2 vscode alacritty warp orca otty rio tern monstar` or fallbacks `trueColor` (COLORTERM=truecolor/24bit) / `base` | `detectTerminalId` (:645): `KITTY_WINDOW_ID`, `GHOSTTY_RESOURCES_DIR`, `WEZTERM_PANE`, `ITERM_SESSION_ID`, `VSCODE_PID`, `ALACRITTY_WINDOW_ID`, then `TERM_PROGRAM`, tmux client names, `TERM`, `COLORTERM` |
| `trueColor: boolean` | 24-bit color | per-terminal table (:585-640); `base` = false |
| `hyperlinks: boolean` | OSC 8 | `shouldEnableHyperlinksByDefault` (:451); overwritten by `setTerminalHyperlinks` from the `tui.hyperlinks` setting |
| `imageProtocol: ImageProtocol \| null` | `Kitty` / `Iterm2` / `Sixel` / none | `resolveImageProtocol` (:530); `PI_FORCE_IMAGE_PROTOCOL=kitty\|iterm2\|sixel\|off`; SIXEL/Kitty runtime probes call `setTerminalImageProtocol` |
| `notifyProtocol` | `Bell`, `Osc99` (kitty, otty, tern), `Osc9` (ghostty, wezterm, iterm2, warp...) | static |
| `textSizing: boolean` | Kitty OSC 66 scaled text | kitty only, host opt-in (`setTerminalTextSizing`) |
| `styledUnderlines: boolean` | colon-form curly/colored underline | `detectStyledUnderlineSupport` (:388) |
| `deccara: boolean` | rectangular SGR fills (fast background fills) | `detectRectangularSgrSupport` (:364), off in tests and some multiplexers |
| `glyphProtocol: boolean` | terminal accepted omp's registered Nerd icon bundle (no Nerd Font needed) | probe result via `setTerminalGlyphProtocol` (:786) |
| `hangulJamoWidth` | `1`, `2` or `"platform"`: Hangul Compatibility Jamo cell width (ghostty/orca 2, warp 1) | static, feeds `visibleWidth` |
| `supportsScreenToScrollback` | host repaint strategy | internal |

This sandbox (non-TTY, no env markers) reports `{id: "base", trueColor: false, hyperlinks: false, imageProtocol: null}`: **headless/CI runs and tests see the weakest capabilities**, so the rich-vs-plain
branches in your renderer are exercised there. Force richer behaviour for tests with the env switches below or `setTerminalHyperlinks(true)`, `setTerminalImageProtocol(...)`.

## Color depth

- Prefer `theme.getColorMode()` (`"truecolor" | "256color"`) over reading `TERMINAL.trueColor`. `detectColorMode` (`color.ts:15`): `WT_SESSION` set (Windows Terminal) forces truecolor; otherwise `TERMINAL.trueColor` decides.
- 256-color mode: hex tokens are quantized by Bun (`ansi-256`); numeric palette tokens (`statusLine*` in `dark.json`) are emitted as-is. `Theme.getContrastFgAnsi` loses its luma shortcut in 256-color mode and returns the theme `text` color.
- `NO_COLOR` is honored by the hyperlink layer only (`hyperlink.ts:95`); theme `fg/bg` always emit SGR. A theme-less `PLAIN_PAINT` path (examples/paint.ts) is the right "no color" output for logs and notifications.
- No separate 16-color path exists; do not hand-pick ANSI 0-15 codes.

## Hyperlinks (OSC 8)

Policy order (`shouldEnableHyperlinksByDefault`, :451-500): `PI_NO_HYPERLINKS=1` off > `PI_FORCE_HYPERLINKS=1` on > multiplexer that renders OSC 8 itself > terminal static flag >
GNU screen / non-forwarding multiplexers off > tmux forwards only when `TERM_PROGRAM_VERSION` >= 3.4 > TERM naming screen/tmux off > on. Then the user's `tui.hyperlinks` (`off|auto|always`) is applied through
`applyHyperlinkSetting`. Static flags: kitty, ghostty, wezterm, iterm2, vscode, alacritty, rio, otty, tern, monstar = yes; `base`, `orca`, `warp` = no.
Always emit links through `fileHyperlink` / `urlHyperlink` / `uriHyperlink` (`@oh-my-pi/pi-tui/render`): they return the bare text when disabled. See `width-and-ansi.md` for width and truncation pitfalls.

## Images

`TERMINAL.imageProtocol` non-null means the host can draw images. Use the high-level image component from the components skill (`Image`) where possible; low-level API:
`getCellDimensions()` (pixel size of a cell, default 9x18 until the terminal answers, :860), `calculateImageRows(dims, widthCells, cell?)` (:1090), `renderImage(base64, dims, {maxWidthCells, maxHeightCells, imageId, ...})` (:1290)
returning `{sequence | lines, rows}` or `null` when no protocol, `imageFallback(mime, dims, filename)` (:1368) -> `"[Image: name [image/png] 800x600]"` text for terminals without graphics,
`getPngDimensions/getJpegDimensions/getGifDimensions/getWebpDimensions/getImageDimensions` (:1131-1256), `encodeKitty*` (:898-1061), `encodeITerm2` (:1065), `encodeSixelNow` (:1277).
Always provide the text fallback; images are unavailable in tmux without `allow-passthrough`, in Paseo, in VS Code and Alacritty (no protocol), and in every non-TTY.

## Synchronized output, notifications, size

- DEC 2026 synchronized output: `shouldEnableSynchronizedOutputByDefault` (:308); overrides `PI_NO_SYNC_OUTPUT`, `PI_FORCE_SYNC_OUTPUT=1`, `PI_TUI_SYNC_OUTPUT=0|1`. Host concern; extensions never write raw frames.
- Notifications: `TERMINAL.sendNotification(message | {title, body, urgency, ...})` (:~190); suppressed by `PI_NOTIFICATIONS=off|0|false`. Prefer `ctx.ui.notify` from extensions.
- `isSshSession()` (:204): `SSH_CONNECTION|SSH_TTY|SSH_CLIENT`. Local-only features (clipboard images, desktop notifications) should check it.
- Terminal size: `process.stdout.columns/rows` or the `width` passed to `render(width)`; never cache; resize triggers re-render with the new width. Use `width` from `render`, not `process.stdout.columns`.

## Glyph Protocol (Nerd icons without a patched font)

`glyph-protocol.ts`: omp ships a bundle of outlines (`GLYPH_BUNDLE`, `theme/glyph-bundle.json`) and registers them via APC `ESC _ 25a1 ; r ; ... ESC \` after a `s` support query. A terminal that answers `glyf` confirmation
sets `TERMINAL.glyphProtocol = true`; interactive mode then upgrades an unconfigured `unicode` preset to `nerd` for that session (`interactive-mode.ts:2549-2557`). Registered glyphs are session-scoped and confined to the
Private Use Areas (`isPrivateUseCodepoint`, :60), so they cannot alter normal text. Consequence for extension authors: **using `theme.symbol()` icons is always safe**; hand-copied PUA characters from other Nerd Font cheat sheets are NOT registered and show as tofu on terminals relying on the protocol.

## Environment switches seen in source

`PI_FORCE_HYPERLINKS`, `PI_NO_HYPERLINKS`, `PI_FORCE_IMAGE_PROTOCOL`, `PI_NO_SYNC_OUTPUT`, `PI_FORCE_SYNC_OUTPUT`, `PI_TUI_SYNC_OUTPUT`, `PI_NOTIFICATIONS`, `PI_NO_DECCARA`, `NO_COLOR` (hyperlinks),
`COLORFGBG` (light/dark fallback in `detectTerminalBackground`, `theme.ts:78`), `WT_SESSION`, `TERM_PROGRAM`, `TERM_FEATURES`, `COLORTERM`.
