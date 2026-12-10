# Rendered samples (headless, widths 120 / 80 / 40)

Generated with `bun scripts/render-catalogue.ts`, `scripts/status-segments.ts` and a fake-`pi` harness over `examples/*.ts`
(ANSI stripped; a `|` starts each row; colors are semantic theme tokens, glyphs shown are the default `unicode` symbol preset
and change with the user's preset: nerd / ascii). `<<OVERFLOW n>` marks a row wider than the render width = a bug the caller must prevent with `truncateToWidth`.

## Observations

1. **Only a few components truncate for you.** `renderStatusLine`, `renderSegmentTrack`, `renderAsciiBar` and any string you join yourself do NOT clip: at 40 cols `renderStatusLine(...)` produced a 42-cell row (`<<OVERFLOW 42>`). Always finish a row with `fit()`/`truncateToWidth(row, width)`.
2. **Box-style components are width-exact**: `topBorder/row/divider/bottomBorder`, `OverlayPanel`, `renderOutputBlock`, `framedToolCard`, `renderCodeCell` all produce rows of exactly `width` cells at 120, 80 and 40; at 40 only the header text gets clipped.
3. **`Text`-based blocks pad to full width** with trailing spaces (`StatusNotice`, `MessageNoticeComponent`, `plainToolCard`). `MessageNoticeComponent` is an inverse-severity block with one padding row above and below: a 1-line notice is 3 rows (+1 leading spacer unless `leadingSpace:false`); header + 1 body line is 5 rows (+1).
4. **`MessageDividerComponent`** is a fixed 3-row block (`blank / ────────── label / blank`) with a 10-cell rule; it never changes with width except truncation at tiny widths.
5. **`OutputPane` row count is width dependent**: the "earlier lines / Ctrl+O: Expand" hint wraps to a second row at 40 cols (5 rows at 80, 6 at 40). Do not use it where a stable height matters; pin height yourself.
6. **`renderSegmentTrack` is one fixed-width line** (~28 cells for 4 short labels). It never wraps or shrinks; degrade to the active chip + `n/m` when `visibleWidth(track) > width` (see `examples/segment-track-strip.ts`).
7. **`renderAsciiBar(fraction, width)`**: `width` is the *bar* width only; the `[ ] 42%` brackets and percent add ~7 cells. `undefined` fraction = dotted indeterminate bar.
8. **Unchanged renders return the same array** (`OutputPane`, `CachedWidget`): verified `render(80) === render(80)`.
9. **`CountdownTimer`** ticks only when the displayed second changes (3,2,1 then `onExpire`), but its internal interval calls `tui.requestRender()` every second; pass a real `TUI` or `undefined` for tests.
10. Symbol widths: glyph presets differ in cell width (`theme.sep.dot` is `" · "`, 3 cells; `theme.status.*` 1-2 cells). Never hardcode widths of themed glyphs; use `visibleWidth`.

## Built-in status-line segments against a stub context (`scripts/status-segments.ts`)

```
pi             "π"
status         "Indexer ready · Tests passing"
model          ERR TypeError: ctx.session.isFastModeActive is not a function. (In 'ctx.se
mode           (hidden)
path           "🗑 …/tmp/omp-tui-chrome"
git            "⑂ main *2 +1"
pr             (hidden)
subagents      (hidden)
token_in       "⤵ 12K"
token_out      "⤴ 3.4K"
token_total    "🪙 15K"
token_rate     "⚡ 55.0 tok/s"
cost           "$0.42"
context_pct    "◫ 41.5%/200K ⟲"
context_total  "◫ 200K"
time_spent     "⏱ 1m5s"
time           "⏱ 12:34"
session        "🆔 abc"
hostname       "🖥 box"
cache_read     "💾 50K"
cache_write    (hidden)
cache_hit      "💾 80.65%"
session_name   "demo session"
usage          (hidden)
collab         (hidden)
stream         (hidden)
vim            (hidden)
```

## chrome / render / status-line catalogue (`scripts/render-catalogue.ts`)

```
--- chrome.DynamicBorder @120 (1 rows)
|────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
--- chrome.DynamicBorder @80 (1 rows)
|────────────────────────────────────────────────────────────────────────────────
--- chrome.DynamicBorder @40 (1 rows)
|────────────────────────────────────────
--- chrome.MessageDividerComponent @120 (3 rows)
|
|────────── context compacted
|
--- chrome.MessageDividerComponent @80 (3 rows)
|
|────────── context compacted
|
--- chrome.MessageDividerComponent @40 (3 rows)
|
|────────── context compacted
|
--- chrome.renderSegmentTrack @120 (1 rows)
|plan  ◀ build ▶  verify ┆ ship
--- chrome.renderSegmentTrack @80 (1 rows)
|plan  ◀ build ▶  verify ┆ ship
--- chrome.renderSegmentTrack @40 (1 rows)
|plan  ◀ build ▶  verify ┆ ship
--- chrome.StatusNotice @120 (2 rows)
|
| Copied to clipboard                                                                                                    
--- chrome.StatusNotice @80 (2 rows)
|
| Copied to clipboard                                                            
--- chrome.StatusNotice @40 (2 rows)
|
| Copied to clipboard                    
--- chrome.MessageNoticeComponent @120 (6 rows)
|
|                                                                                                                        
| ⚠ Retrying request (2/5)                                                                                               
|                                                                                                                        
| 503 from provider                                                                                                      
|                                                                                                                        
--- chrome.MessageNoticeComponent @80 (6 rows)
|
|                                                                                
| ⚠ Retrying request (2/5)                                                       
|                                                                                
| 503 from provider                                                              
|                                                                                
--- chrome.MessageNoticeComponent @40 (6 rows)
|
|                                        
| ⚠ Retrying request (2/5)               
|                                        
| 503 from provider                      
|                                        
--- chrome.formatErrorBlock @120 (2 rows)
|Error: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
|  second line
--- chrome.formatErrorBlock @80 (3 rows)
|Error:
|  xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
|  second line
--- chrome.formatErrorBlock @40 (4 rows)
|Error:
|  xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
|  xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
|  … +1 more line (Ctrl+O to expand)
--- chrome.keyHint+rawKeyHint @80 (1 rows)
|⏎ select  ↑/↓ navigate  ⎋ close
--- chrome.context-thresholds @80 (4 rows)
|10.0%/200K  (normal)
|55.0%/200K  (warning)
|75.0%/200K  (purple)
|95.0%/200K  (error)
--- chrome.format.renderAsciiBar @80 (3 rows)
|[██████████░░░░░░░░░░░░░░] 42%
|[████████████████████████] 100%
|[························]
--- chrome.overlay-box (topBorder/row/divider/bottomBorder) @120 (5 rows)
|╭─ Title ──────────────────────────────────────────────────────────────────────────────────────────────────────────────╮
|│ row content                                                                                                          │
|├──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
|│ second                                                                                                               │
|╰──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────╯
--- chrome.overlay-box (topBorder/row/divider/bottomBorder) @80 (5 rows)
|╭─ Title ──────────────────────────────────────────────────────────────────────╮
|│ row content                                                                  │
|├──────────────────────────────────────────────────────────────────────────────┤
|│ second                                                                       │
|╰──────────────────────────────────────────────────────────────────────────────╯
--- chrome.overlay-box (topBorder/row/divider/bottomBorder) @40 (5 rows)
|╭─ Title ──────────────────────────────╮
|│ row content                          │
|├──────────────────────────────────────┤
|│ second                               │
|╰──────────────────────────────────────╯
--- chrome.OverlayPanel @120 (3 rows)
|╭─ Panel title ────────────────────────────────────────────────────────────────────────────────────────────────────────╮
|│ Body text inside the panel                                                                                           │
|╰──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────╯
--- chrome.OverlayPanel @80 (3 rows)
|╭─ Panel title ────────────────────────────────────────────────────────────────╮
|│ Body text inside the panel                                                   │
|╰──────────────────────────────────────────────────────────────────────────────╯
--- chrome.OverlayPanel @40 (3 rows)
|╭─ Panel title ────────────────────────╮
|│ Body text inside the panel           │
|╰──────────────────────────────────────╯
--- chrome.renderDiff @80 (5 rows)
|@@ -1,3 +1,3 @@
| context
|-old line
|+new line
| context
--- chrome.QR (renderQrHalfBlocks) @80 (12 rows)
| ▄▄▄▄▄▄▄ ▄▄  ▄ ▄▄▄▄▄▄▄ 
| █ ▄▄▄ █ ▀██▀▀ █ ▄▄▄ █ 
| █ ███ █ ▀▀▀█  █ ███ █ 
| █▄▄▄▄▄█ ▄▀█ ▄ █▄▄▄▄▄█ 
| ▄ ▄▄ ▄▄▄▀▄█▀▄ ▄  ▄ ▄▄ 
| ▄▄ ▀▀ ▄▄▄▄▄  █▀▀▀█▀██ 
| ▄██▀▀▄▄ █▄ ▀█ ▄▀▄█ ▀▄ 
| ▄▄▄▄▄▄▄ █▄▀▄▀▀▄ █     
| █ ▄▄▄ █ ▀ ▄ ▄▀ ▀█▀█▄▀ 
| █ ███ █ █ ▄ █▄▀█  ▄▀  
| █▄▄▄▄▄█ ▄ █▀ ▀█▀█▄▄ ▀ 
|                       
--- chrome.TranscriptStatusBlock @120 (1 rows)
| ✔ Indexed 120 files 2.1s                                                                                               
--- chrome.TranscriptStatusBlock @80 (1 rows)
| ✔ Indexed 120 files 2.1s                                                       
--- chrome.TranscriptStatusBlock @40 (1 rows)
| ✔ Indexed 120 files 2.1s               
--- render.renderStatusLine @120 (3 rows)
|✔ Index: workspace ⟦done⟧ 120 files · 2.1s
|⢿ Build: cargo build --release 12s
|✘ Test: 3 failed ⟦failed⟧
--- render.renderStatusLine @80 (3 rows)
|✔ Index: workspace ⟦done⟧ 120 files · 2.1s
|⢿ Build: cargo build --release 12s
|✘ Test: 3 failed ⟦failed⟧
--- render.renderStatusLine @40 (3 rows)
|✔ Index: workspace ⟦done⟧ 120 files · 2.1s   <<OVERFLOW 42>
|⢿ Build: cargo build --release 12s
|✘ Test: 3 failed ⟦failed⟧
--- render.formatStatusIcon (all) @80 (8 rows)
|✔ success
|• done
|✘ error
|⚠ warning
|ⓘ info
|⏳ pending
|⟳ running
|⏹ aborted
--- render.renderOutputBlock @120 (6 rows)
|╭─── ✔ Run: bun test ──────────────────────────────────────────────────────────────────────────────────────────────────╮
|│ 12 pass                                                                                                              │
|│ 0 fail                                                                                                               │
|├─── stderr ───────────────────────────────────────────────────────────────────────────────────────────────────────────┤
|│ warn: slow test                                                                                                      │
|╰──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────╯
--- render.renderOutputBlock @80 (6 rows)
|╭─── ✔ Run: bun test ──────────────────────────────────────────────────────────╮
|│ 12 pass                                                                      │
|│ 0 fail                                                                       │
|├─── stderr ───────────────────────────────────────────────────────────────────┤
|│ warn: slow test                                                              │
|╰──────────────────────────────────────────────────────────────────────────────╯
--- render.renderOutputBlock @40 (6 rows)
|╭─── ✔ Run: bun test ──────────────────╮
|│ 12 pass                              │
|│ 0 fail                               │
|├─── stderr ───────────────────────────┤
|│ warn: slow test                      │
|╰──────────────────────────────────────╯
--- render.framedToolCard @120 (4 rows)
|╭─── ✔ Read: src/index.ts 120 lines ───────────────────────────────────────────────────────────────────────────────────╮
|│ line one                                                                                                             │
|│ line two                                                                                                             │
|╰──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────╯
--- render.framedToolCard @80 (4 rows)
|╭─── ✔ Read: src/index.ts 120 lines ───────────────────────────────────────────╮
|│ line one                                                                     │
|│ line two                                                                     │
|╰──────────────────────────────────────────────────────────────────────────────╯
--- render.framedToolCard @40 (4 rows)
|╭─── ✔ Read: src/index.ts 120 lines ───╮
|│ line one                             │
|│ line two                             │
|╰──────────────────────────────────────╯
--- render.plainToolCard @120 (2 rows)
|⟳ Grep: TODO                                                                                                            
|3 matches so far                                                                                                        
--- render.plainToolCard @80 (2 rows)
|⟳ Grep: TODO                                                                    
|3 matches so far                                                                
--- render.plainToolCard @40 (2 rows)
|⟳ Grep: TODO                            
|3 matches so far                        
--- render.renderTreeList @80 (3 rows)
|├─ alpha
|├─ beta
|└─ … 2 more items
--- render.renderFileList @80 (3 rows)
|├─ 🟦 src/a.ts +12 -3
|├─ 📁 src/ui
|└─ 📝 README.md
--- render.renderCodeCell @120 (6 rows)
|╭─── • Cell · (120ms) ─────────────────────────────────────────────────────────────────────────────────────────────────╮
|│ const x = 1;                                                                                                         │
|│ console.log(x);                                                                                                      │
|├─── Output ───────────────────────────────────────────────────────────────────────────────────────────────────────────┤
|│ 1                                                                                                                    │
|╰──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────╯
--- render.renderCodeCell @80 (6 rows)
|╭─── • Cell · (120ms) ─────────────────────────────────────────────────────────╮
|│ const x = 1;                                                                 │
|│ console.log(x);                                                              │
|├─── Output ───────────────────────────────────────────────────────────────────┤
|│ 1                                                                            │
|╰──────────────────────────────────────────────────────────────────────────────╯
--- render.renderCodeCell @40 (6 rows)
|╭─── • Cell · (120ms) ─────────────────╮
|│ const x = 1;                         │
|│ console.log(x);                      │
|├─── Output ───────────────────────────┤
|│ 1                                    │
|╰──────────────────────────────────────╯
--- render.WidthAwareText @120 (1 rows)
| wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wi… 
--- render.WidthAwareText @80 (1 rows)
| wide wide wide wide wide wide wide wide wide wide wide wide wide wide wide wi… 
--- render.WidthAwareText @40 (1 rows)
| wide wide wide wide wide wide wide wi… 
--- status-line.getSeparator (every style) @120 (7 rows)
|powerline       left="▶" right="◀" caps=yes
|powerline-thin  left=">" right="<" caps=yes
|slash           left="/" right="/" caps=no
|pipe            left="│" right="│" caps=no
|block           left="▌" right="▌" caps=no
|none            left=" " right=" " caps=no
|ascii           left=">" right="<" caps=no
--- status-line.ALL_SEGMENT_IDS @120 (1 rows)
|pi, status, model, mode, path, git, pr, subagents, token_in, token_out, token_total, token_rate, cost, context_pct, context_total, time_spent, time, session, hostname, cache_read, cache_write, cache_hit, session_name, usage, collab, stream, vim   <<OVERFLOW 244>
```

## `examples/*.ts` rendered through a fake host (installed widgets)

```

===== status-bar-widget
--- demo-status-bar (belowEditor) @120
|
| Session ──────────────────────────────────────────────────────────────────────────────────────────── 0 turns · 1 tools 
| ⠧ working · 1ms · ◫ 57%
--- demo-status-bar (belowEditor) @80
|
| Session ──────────────────────────────────────────────────── 0 turns · 1 tools 
| ⠧ working · 1ms · ◫ 57%
--- demo-status-bar (belowEditor) @40
|
| Session ──────────── 0 turns · 1 tools 
| ⠧ working · 1ms · ◫ 57%

===== live-progress-widget
--- demo-progress (aboveEditor) @120
| Indexing ───────────────────────────────────────────────────────────────────────────────────────────────── 2/4 · 930ms 
| [████████████████████░░░░░░░░░░░░░░░░░░░░] 50%
| ⠇ file-002.ts
--- demo-progress (aboveEditor) @80
| Indexing ───────────────────────────────────────────────────────── 2/4 · 931ms 
| [████████████████████░░░░░░░░░░░░░░░░░░░░] 50%
| ⠇ file-002.ts
--- demo-progress (aboveEditor) @40
| Indexing ───────────────── 2/4 · 931ms 
| [██████████████░░░░░░░░░░░░░░] 50%
| ⠇ file-002.ts

===== header-footer-bars
--- demo-header (aboveEditor) @120
| demo ─────────────────────────────────────────────────────────────────────────────────────────────────── claude-sonnet 
--- demo-header (aboveEditor) @80
| demo ─────────────────────────────────────────────────────────── claude-sonnet 
--- demo-header (aboveEditor) @40
| demo ─────────────────── claude-sonnet 
--- demo-footer (belowEditor) @120
| 📁 /home/user/projects/demo · ⑂ main · ◫ 57%
--- demo-footer (belowEditor) @80
| 📁 …/user/projects/demo · ⑂ main · ◫ 57%
--- demo-footer (belowEditor) @40
| 📁 …rojects/demo · ⑂ main · ◫ 57%

===== segment-track-strip
--- demo-phase-strip (aboveEditor) @120
| ◀ plan ▶  build ┆ verify ┆ ship
| src / ui / widgets / bar.ts
--- demo-phase-strip (aboveEditor) @80
| ◀ plan ▶  build ┆ verify ┆ ship
| src / ui / widgets / bar.ts
--- demo-phase-strip (aboveEditor) @40
| ◀ plan ▶  build ┆ verify ┆ ship
| src / ui / widgets / bar.ts

===== toast-notice
--- demo-toast (aboveEditor) @120
|                                                                                                                        
| ⚠ Something needs attention                                                                                            
|                                                                                                                        
--- demo-toast (aboveEditor) @80
|                                                                                
| ⚠ Something needs attention                                                    
|                                                                                
--- demo-toast (aboveEditor) @40
|                                        
| ⚠ Something needs attention            
|                                        

===== composer-shape
shape Accent Dock demo.accent-dock
top: ───────────────────────────────────chip─ 40
```
