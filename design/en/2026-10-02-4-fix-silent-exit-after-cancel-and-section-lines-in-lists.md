# 2026-10-02-4-fix-silent-exit-after-cancel-and-section-lines-in-lists

## Direct cause

Three problems: pressing Esc in feature 1 did nothing; the tag list gave no sense of where it began or ended; and feature 3 ended the whole script right after printing "there are no versions under versions, use feature 2 to clone first".

## Solution

`askChoice` and `askConfirm` now collect one Enter through readline before returning on cancel, so the next `select` in the menu loop still obtains the TTY. Feature 1's tag list uses the library's `Separator` to place a non-selectable divider between "recently released" and "earlier". The duplicate "cancelled" prints in `main.ts` are removed; the interactive component now emits that message itself.

## Reasoning

**Conclusion: the silent exit after Esc comes from the cancel path never letting readline consume input, while the `@inquirer/prompts` components and readline each hold the input stream.**

**Cancelling must collect a readline prompt.** The `select` and `confirm` components from `@inquirer/prompts` take over stdin's key events while rendering and release them when they finish; the `waitEnter` in this script uses `node:readline`, whose interface is created at module load and stays attached to stdin. The old cancel path returned undefined straight out of `catch` — neither waiting for Enter nor letting either side consume input — so the next time `select` attached, stdin's key state was no longer in the mode it expected: the component stopped rendering, its Promise never resolved, and the script sat there until the process ended naturally. What the user saw was "pressing Esc does nothing, and then the whole script is gone". Adding one `waitEnter` lets readline consume that keystroke, returning the stream to a state where only readline is listening, which is what the next component needs.

**The main menu's cancel hint differs from the sub-features'.** Cancelling a sub-feature returns to the menu, so "press Enter to return to the main menu" is right; cancelling at the main menu exits the script, and printing the same line there would mislead the user into thinking a menu still awaits. `askChoice` therefore gained an optional cancel-hint parameter, and the main menu passes "press Enter to exit the script…".

**The divider uses the library's `Separator` rather than printing a line ourselves.** A line printed with `console.log` stays on screen permanently, while `select` redraws its list on every change — a separately printed line would neither scroll with the list nor move when the highlight does, so it ends up misaligned. `Separator` is an item of the list: its `type` is `separator` and it has no `value`, so the library renders it as a line and the arrow keys skip over it. Measured, an instance is `{"separator":"…","type":"separator"}` with no `value`, confirming it is not selectable. Its position is given by index and placed after the default 10 items, exactly separating "the 10 most recent releases" from "the 15 earlier ones".

**Numbering was not restored instead.** What the user asked for is a divider, not numbers. Numbering answers "which item is it", whereas the real difficulty here is that 25 entries as similar as `dsh-v0.1.x-alpha.y` are visually indistinguishable; the divider gives a semantic boundary — recent versus earlier — that says where the list begins and ends better than digits do.

**The duplicate "cancelled" prints in `main.ts` are gone.** The component already reports cancellation through `waitEnter`'s prompt, so the caller's print says the same thing twice; and those branches' `return` skips the normal `waitEnter`, which is the second source of the TTY problem above.

## Verification

- oxlint: 6 files, 0 warnings, 0 errors.
- Syntax check: `node --check` passes for all six files.
- `Separator` behaviour measured: `new Separator('── 更早的 15 个 ──')` produces `{separator: '── 更早的 15 个 ──', type: 'separator'}`, with `type` equal to separator and no `value`, confirming it renders as a line and is not selectable.
- Module exports: `prompt.ts` exports `DEFAULT_LIST_SIZE, askChoice, askConfirm, closePrompt, printBlank, printPaged, waitEnter`, matching `main.ts`'s imports.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): adds `waitEnter` after cancel; `askChoice` gains group and cancel-hint parameters
- [src/main.ts](../../src/main.ts): feature 1 passes the section title; duplicate cancel prints removed
