# Add a "back to main menu" shortcut and make menu returns tri-state

## Direct cause

The user asked for a shortcut that jumps back to the main menu from anywhere, instead of pressing `Q` repeatedly. The menu nests up to four levels (main menu → version management → tag list → tag submenu), so after reading one tag's release notes and wanting another tag, the user first had to go back to the tag list; switching features meant backing out three or four times.

## Solution

The three surfaces are designed separately by their own role, not with one key doing everything:

- **Menus and lists**: `Ctrl+H` jumps straight to the main menu, skipping the levels.
- **Reader and log views**: also `Ctrl+H`, but these have their own key loops and do not go through the prompt-component layer.
- **Text inputs**: **not enabled**; `Ctrl+H` stays the backspace key.
- **While a subprocess runs**: the log view never accepts it; only after the build or clone finishes.

The implementation has three layers:

- `prompt.ts` gains a `toMain` field on `PromptResult`; `settle` gains a `shortcut` parameter and an `AbortController`, ending the component through `context.signal`.
- `pager.ts`'s `PagerOutcome` and `logview.ts`'s `LogCloseOutcome` each gain `'toMain'`, returned directly from their own `onKey`.
- `controllers.ts` gains `type Flow = boolean | 'toMain'`; the 33 menu methods returning `Promise<boolean>` become `Promise<Flow>`, and every level re-throws `'toMain'` unchanged.

## Approach

**`Ctrl+H` has exactly one reason: `H` is home.** Back to the start, back to the main menu — a meaning the user reads without being taught a new key.

Everything else follows from that choice rather than justifying it. `Ctrl+H` arrives as byte `0x08`, the same code as backspace, which readline reports as `name: 'backspace'`, `ctrl: false` (measured). Text inputs must therefore be excluded — there that byte *is* backspace, and "delete one character" versus "jump to the main menu" cannot be told apart at the byte level, which is why `settle`'s `shortcut` parameter is true only for component-style prompts. The list, confirm, and wait-enter components do not bind backspace, which is what lets the shortcut land there; that is a feasibility check and cannot be turned around into the reason for the choice.

**The shortcut must end the component through `AbortSignal`; keeping a flag alone does nothing.** The first implementation set a boolean in the passive keypress listener and expected `settle`'s loop condition to read it and exit. Measurement disproved that: on backspace, `@inquirer/select` only runs `rl.clearLine(0)` (the `isBackspaceKey` branch in `dist/index.js`) and **the component does not end**, so `await create()` never returns and the loop condition never gets a chance to run. The fix passes an `AbortController.signal` into the component's `context` and calls `abort()` on the keypress, which makes the component throw `AbortPromptError`. This holds for both `select` and `input` (measured separately, each throwing within about 200 ms).

**`AbortPromptError` versus `CancelPromptError` distinguishes the two kinds of exit.** Nothing else in the codebase passes a `signal` into a prompt, so an `AbortPromptError` necessarily means "back to the main menu", while `CancelPromptError` means the user cancelled. This removes the need for a separate flag and sidesteps the case where TypeScript's flow analysis cannot see a closure assignment, which made `if (toMain)` provably false and tripped `no-unnecessary-condition`.

**A new `AbortController` per loop iteration.** The first `Ctrl+C` does not exit but recreates the component, and once a controller has been aborted it stays aborted; reusing one would therefore make the key do nothing after the first abort. Creating a fresh one each round and pointing `abortCurrent` at it was measured to keep the shortcut working after one `Ctrl+C`.

**A tri-state return rather than an overloaded boolean.** `false` means two Ctrl+C presses end the script, `'toMain'` means jump back to the main menu and keep using it — opposite purposes. Folding them into a boolean forces every level to disambiguate with an extra variable, and the cost of missing one level is a shortcut that silently stops working there; `Flow` lets the type checker catch a missed level instead.

**The shortcut is not accepted while a subprocess runs.** The same reason `Q` is refused: leaving the log view leaves a child process running in the background, where the user can neither see it nor know what it is doing. It is allowed once the build finishes, when the log view already holds the conclusion and `Q` versus `Ctrl+H` mean "stay in the menu" versus "go to the main menu".

## Additional benefit

The build and launch flows previously wiped the screen after the log view closed, wrote the conclusion a second time, and required another Enter. The log view's status line (`已完成` / `出现错误` / `已中止`) already answers "did it work", and the body can be scrolled, so that second display was redundant. It is now removed and `close()` returns straight to the caller; a failed preparation is detected by reading `desktopState.isReady()` instead of raising a separate screen.

`launchDesktop`'s launch-failure conclusion also moved from "wipe the screen and write it again" to a `note()` written into the log view itself, matching what `launchProfile` already did.
