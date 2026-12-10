# Theme API: the class, how to get one, how themes switch

Verified against `@oh-my-pi/pi-tui` 18.12.2. Paths are relative to `pi-tui/src/`. Runtime behaviour in the "switching" section was
confirmed by executing `initTheme` / `setTheme` / `setSymbolPreset` headlessly.

## 1. Obtaining the Theme in an extension

| Where | How you get it | Lifetime |
|---|---|---|
| Widget / footer / header factory | `ctx.ui.setWidget(key, (tui, theme) => component)` (`ExtensionUiComponentFactory`, `chat/extension-types.ts:7`) | **snapshot taken when the factory runs** |
| `ctx.ui.custom(factory)` overlay | `factory(tui, theme, keybindings, done)` (`pi-coding-agent .../extensions/types.d.ts:180`) | snapshot at creation |
| Tool `renderCall(args, options, theme)` / `renderResult(result, options, theme, args?)` | passed per call (`types.d.ts:702-704`) | fresh on every render |
| Custom message renderer `(message, options, theme)` | passed per call (`chat/extension-types.ts:15`) | fresh on every render |
| Anywhere with `ctx` | `ctx.ui.theme` (getter over the live global, `extension-ui-controller.ts:182`) | **always current** |
| Print / RPC / no-UI mode | the no-op UI context returns the module-level `theme` (`runner.ts:481`), which may be unset if no theme was initialised: treat theme as optional | n/a |

Rules that follow:
1. In a long-lived component, **do not keep the factory's `theme` argument in a field and paint with it forever**. Keep a getter
   (`() => ctx.ui.theme`) and call it at the top of every `render()`. Reason: every theme/preset/colorblind switch builds a NEW `Theme`
   object (`loader.ts:148` `createTheme` -> `new Theme`), `assignTheme` replaces the global (`theme.ts:126`), and omp only calls `invalidate()` on existing
   components (`interactive-mode.ts:2523-2541`); it does not recreate widgets. The old instance keeps painting the old palette and glyphs.
2. Do not `import { theme } from "@oh-my-pi/pi-tui"` inside an extension and trust it: an extension may be loaded with its own copy of the
   package, whose module-level `theme` is never initialised (omp's own adapters guard `typeof theme === "undefined"`, issue #2998, `tui-adapters.ts:139`,
   `:321`, `:359`, `:384`). `ctx.ui.theme` and callback arguments are the safe sources.
3. Pure render functions should take `theme?: Theme` as an argument (see `examples/themed-widget.ts`) so they work with no theme at all.

## 2. `Theme` class (`theme/theme-class.ts`)

Colors
| Member | Line | Behaviour |
|---|---|---|
| `fg(color: ThemeColor, text)` | 350 | `ansi + text + \x1b[39m`; throws `Unknown theme color` if the token is absent (e.g. `thinkingMax` in `dark`) |
| `fgResolved(color, text)` | 357 | like `fg` but a terminal-default token is replaced by a contrast-safe explicit color (`#000000` on light, `#e5e5e7` on dark); re-opens the color after nested resets |
| `bg(color: ThemeBg, text)` | 368 | `ansi + text + \x1b[49m`; stops at the first inner `\x1b[49m` |
| `bgFill(color, text)` | 380 | like `bg` but re-applies after nested `\x1b[0m` / `\x1b[49m` (use for padded rows containing styled text) |
| `fgOnBg(color, bg, text)` | 391 | foreground drawn over a controlled background; default-colored tokens become black/near-white by the background's luma |
| `bold` `italic` `underline` `strikethrough` `inverse` | 396-414 | chalk-backed; reset only their own attribute |
| `hasColor(color)` | 345 | true iff the token paints a real color (false for `""` terminal-default and absent optional tokens) |
| `getFgAnsi(color)` / `getBgAnsi(bg)` | 416 / 422 | raw SGR open sequence (throws if absent). For composing chips only |
| `getFgOnBgAnsi(color, bg)` | 432 | the SGR `fgOnBg` uses |
| `getContrastFgAnsi(fillColor)` | 453 | near-black or near-white (by Rec.601 luma > 140) for text drawn ON a solid fill made from `fillColor`; in 256-color mode returns `text` |
| `getColorHex(color)` / `getBgHex(bg)` | 256 / 264 | resolved `#rrggbb`; terminal-default tokens return `#000000` (light) / `#e5e5e7` (dark) |
| `getColorMode()` | 461 | `"truecolor"` or `"256color"` (from terminal capability; `WT_SESSION` forces truecolor, `color.ts:15`) |
| `getAccentColorHex()` `getMajorThemeColorHexes()` `getAllThemeColorHexes()` | 321 / 291 / 274 | for deriving non-clashing accents |
| `isLight` (getter) | 241 | status-line background luma > 0.5 |
| `statusLineLuminance`, `accentSurfaceLuminance`, `sessionAccentInputs` | 189 / 249 / 330 | feed `getSessionAccentHex(name, theme.sessionAccentInputs)` (`theme/session-color.ts:176`): stable per-session hue that does not clash with the theme |
| `getThinkingBorderColor(level)` | 466 | `(s) => themed string` for `off|minimal|low|medium|high|xhigh|max`; falls back to `thinkingXhigh` when `thinkingMax` is absent. Safe replacement for `fg("thinkingMax")` |
| `getBashModeBorderColor()` `getPythonModeBorderColor()` | 473 / 477 | editor border painters |
| `thinkingLevelToken(level)` (module fn) | 150 | level name -> `ThemeColor`; unknown (`auto`) -> `thinkingOff` |

Symbols (details in `symbols.md`)
`symbol(key)` 488, `styledSymbol(key, color)` 495, `getSymbolPreset()` 502, getters `status nav tree progress boxRound boxDotted boxSharp sep icon cmd thinking checkbox radio format md` (510-793),
`spinnerFrames` / `getSpinnerFrames(type)` (798/805), `getLangIcon(lang)` 813, `getLangIconStyled(lang)` 826.

## 3. Module-level API (`theme/theme.ts`, re-exported from `@oh-my-pi/pi-tui` and `@oh-my-pi/pi-tui/theme`)

Extensions normally only READ these. Host-owned mutators are listed so you know what the user's actions trigger.

| Export | Line | Notes |
|---|---|---|
| `theme` (`var`, live ES binding) | 107 | the active `Theme`; undefined before `initTheme*` |
| `getCurrentThemeName()` | 136 | `"<in-memory>"` after `setThemeInstance` |
| `fgOrPlain(color, text, styledText = text)` | 141 | early-render helper: plain text if theme not yet assigned |
| `ensureThemeSync()` / `ensureTheme()` | 205 / 210 | init with defaults if nothing yet |
| `initTheme(watch?, preset?, colorBlind?, darkName?, lightName?)` / `initThemeSync(...)` | 215 / 187 | startup; picks `darkName` or `lightName` by `detectTerminalBackground()` |
| `setTheme(name, watch?)` | 237 | `{success, error?}`; on failure falls back to `dark` and reports the error; bumps epoch + notifies |
| `previewTheme(name, event?)` | 282 | selector hover preview (`ephemeral: true`) |
| `enableAutoTheme()` `setAutoThemeMapping(mode, name)` `onTerminalAppearanceChange(mode)` | 310 / 319 / 330 | dark/light auto-switch; OSC 11 query + COLORFGBG + macOS appearance (`detectTerminalBackground`, 71) |
| `setSymbolPreset(p)` / `getSymbolPresetOverride()` / `setNativeSymbolPreset(p)` | 350 / 371 / 383 | preset switch rebuilds the theme |
| `setColorBlindMode(b)` / `getColorBlindMode()` | 403 / 424 | shifts `toolDiffAdded` toward blue |
| `onThemeChange(cb)` | 428 | **single-slot** listener owned by interactive mode; never call it from an extension (you would replace host behaviour) |
| `getThemeEpoch()` | 444 | monotonic counter bumped on every theme-affecting change; key caches on it |
| `isLightTheme(name?)` | 916 | |
| `getAvailableThemes()` `getAvailableThemesWithPaths()` `getThemeByName(name)` | loader.ts:28 / 49 / 194 | `getThemeByName` builds a Theme with DEFAULT options: its symbol preset is the theme file's (usually `unicode`), **not the user's active preset** |
| `getMarkdownTheme()` `getSelectListTheme()` `getEditorTheme()` `getSettingsListTheme()` `getSymbolTheme()` | tui-adapters.ts:261 / 321 / 359 / 384 / 139 | ready-made token mappings for pi-tui components (what `SelectList`, `Editor`, `Markdown`, `SettingsList` expect); they read the global theme and degrade to unstyled when it is missing |
| `highlightCode(code, lang?)` | tui-adapters.ts:103 | syntax-highlighted lines using the `syntax*` tokens |
| `shimmerText`, `shimmerSegments`, `ShimmerPalette`, `setShimmerMode`, `shimmerEnabled` | shimmer.ts | see `examples/shimmer-text.ts` |
| `getSessionAccentHex`, `getSessionAccentAnsi` | session-color.ts:176, :255 | per-session accent |

Extension UI context (`ExtensionUIContext`, `types.d.ts:213-223`, controller `extension-ui-controller.ts:182-193`):
- `ui.theme: Theme` (live getter), `ui.getAllThemes(): Promise<{name, path}[]>`, `ui.getTheme(name): Promise<Theme | undefined>` (loads without switching; default-options caveat above).
- `ui.setTheme(nameOrTheme)`: a **name** calls `setTheme(name, true)` (switches globally, starts the file watcher); passing a `Theme` **object returns
  `{success:false, error:"Direct theme object not supported"}`** in interactive mode. Extensions should almost never switch the user's theme: it is a global, persistent-looking side effect.

## 4. What happens when the theme changes at runtime

Confirmed by running `setTheme("light")`: new `Theme` instance (`t1 !== t2`), `t1` still paints the old colors, `getThemeEpoch()` +1, `onThemeChange` listener fires.
`setSymbolPreset("ascii")` does the same (glyphs of the old instance stay unicode). On change interactive mode calls `clearRenderCache`, `statusLine.invalidate()`,
`ui.invalidate()` (-> every component's `invalidate()`), then a repaint (`requestRender(true, {clearScrollback})` unless the change is an ephemeral preview or inside a multiplexer).

Checklist for a themed component:
- compute styled strings inside `render(width)` from `getTheme()` (cheap), or cache them and drop the cache in `invalidate()` (omp calls it on theme change)
- if you cache by content, include `getThemeEpoch()` or the `Theme` identity in the cache key
- memoize derived per-theme objects in a `WeakMap<Theme, ...>` (as `paintFor` does in `examples/paint.ts`): a switch then yields a fresh entry for free
- never store ANSI strings (or `theme.status.x` glyphs) in module constants

## 5. Theme JSON (for shipping a theme with an extension)

Extensions can ship themes by returning `{ themePaths: [...] }` from a `resources_discover` handler (`ResourcesDiscoverResult`, `types.d.ts:743-747`) or users can drop files in the custom themes dir
(`getCustomThemesDir()`, i.e. `~/.omp/agent/themes/<name>.json`). Schema: `theme/theme-schema.json`; all 68 `colors` keys (61 `ThemeColor` + 7 `ThemeBg`) except `thinkingMax` and
`assistantMessageText` are REQUIRED (validation error lists the missing ones, `loader.ts:76-107`); `vars` define reusable names; `symbols.preset|overrides|spinnerFrames`
are optional; `export` and `terminal` blocks are optional (HTML export / terminal hosts). Copy `theme/dark.json` and edit.
