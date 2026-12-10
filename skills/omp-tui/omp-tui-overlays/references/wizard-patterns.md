# Wizard patterns

Two ways to build a multi-step flow, plus what the host's own setup wizard does.

## A. Chain of built-in dialogs (cheapest, no custom component)

Sequential `await ui.select/askDialog/input/confirm` with early-return on `undefined`. Pros: native look, timeouts, RPC support, zero rendering code. Cons: no "back", no progress indicator, each dialog replaces the previous. Back-navigation trick: dialog option `onLeft` closes the dialog (resolving `undefined`) after calling your callback, so a loop can step back:

```ts
let step = 0; const answers: string[] = [];
while (step < 3) {
  let back = false;
  const v = await ctx.ui.select(`Step ${step + 1}/3`, OPTIONS[step], { onLeft: () => { back = true; }, helpText: "← back  ⏎ next  ⎋ cancel" });
  if (back) { step = Math.max(0, step - 1); continue; }
  if (v === undefined) return;          // real cancel
  answers[step++] = v;
}
```
For a form with several questions at once prefer one `ui.askDialog([...])`: tabs + Review tab + "Chat about this" are built in. `examples/dialogs-flow.ts`.

## B. One custom overlay, internal state machine (`examples/wizard-overlay.ts`)

Shape:
- `steps: Step[]` (discriminated union: `choice`, `text`, ...) + a virtual final **review** step (index `steps.length`) that lists collected answers; Enter on review calls `done(answers)`.
- State: `#index`, per-step cursor, `#answers` record, `#error`. Entering a step re-seeds from saved answers so Back preserves input.
- Keys: Enter = next (text step: via `Input.onSubmit`), **Shift+Tab = back** (←/→ belong to the text `Input`), Esc/Ctrl+C = cancel all via `matchesSelectCancel`.
- Header row: dots (`◉` current accent, `✔` done success, `○` todo dim) + `Step N of M` muted; title border says `Setup - <step title>`.
- Validation: step-level `validate(value) => string | undefined`; show `✘ message` in `error` under the field and stay on the step.
- Footer hints change per step kind (`↑/↓ choose`, `⏎ next|submit|apply`, `⇧⇥ back`, `⎋ cancel`).
- Stable height: pad the body to the tallest step so the frame does not jump while stepping.
- Embedded `Input`: forward `focused` (implement `Focusable`) so the caret is drawn, call `input.render(innerWidth)` for its rows, `input.handleInput(data)` for keys.
- Result type `Answers | undefined`; `undefined` is the cancel signal.

## C. What the host's setup wizard does (reference only; `setup/wizard-overlay.ts`)

- A `SetupWizardComponent` owns phases `splash -> transition -> scene -> outro -> done`; each **scene** is `{id, title, minVersion, shouldRun?(ctx), mount(host) => SetupSceneController}` where the controller is a `Component` with `title`, `subtitle?`, `render(width, maxLines)` (the wizard passes the body row budget so scenes shrink lists), optional `routeMouse`, `onMount/onUnmount/dispose`.
- Scenes call `host.finish()` to advance, `host.setFocus(child)` / `host.restoreFocus()` for nested inputs (the wizard implements `OverlayFocusOwner.ownsOverlayFocusTarget` so focus moves to a scene child are legal while the wizard holds the overlay).
- Fullscreen overlay options `{width:"100%", maxHeight:"100%", anchor:"top-left", margin:0, fullscreen:true}`; `component.run()` returns a promise resolved at the outro; `finally { dispose(); setFocus(component); overlay.hide(); }`.
- Versioned scenes: `selectSetupScenes(storedVersion, scenes)` shows only scenes newer than the stored version (onboarding re-runs only for new steps) - copy the idea (`minVersion`) for extension first-run flows; persist it in your own settings.
- `WizardStep` (`@oh-my-pi/pi-tui` root, `components/wizard-step.ts`) lays out heading / intro / content / preview / status / footer slots with a height budget and optional-preview collapse. Reuse it inside scenes when you build a wizard from components rather than raw strings.

## D. Choosing

| Need | Use |
|---|---|
| 2-4 independent questions, answers reviewed at the end | `ui.askDialog` |
| Linear prompts, cancel anywhere | chain of dialogs (A) |
| Back/forward, validation, progress dots, live preview | custom overlay (B) |
| App-scale onboarding with versioned scenes | copy the scene/controller shape (C) into your own overlay |
