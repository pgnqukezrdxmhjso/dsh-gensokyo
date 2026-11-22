# 2026-10-02-5-fix-readline-conflict-breaking-cancel-and-crashing-on-ctrl-c

## Direct cause

The user reported three things: pressing Esc in feature 1 did nothing, pressing Ctrl+C in the list threw `Error [ERR_USE_AFTER_CLOSE]: readline was closed`, and no divider was visible. The previous round treated the input-stream handoff after cancelling as a TTY state problem; that diagnosis was wrong. The real cause is that the script uses `node:readline` and `@inquirer/prompts` together, and two sets of readline interfaces contend for the same stdin.

## Solution

The interactive layer moves entirely to `@inquirer/prompts` and no longer holds any `node:readline` instance: paging and "press Enter to return to the menu" are implemented by `waitEnter` on the library's `input`. A `settle` helper uniformly handles component results and records whether Ctrl+C caused the interruption. The four features return a boolean saying whether to stay in the menu, and a Ctrl+C midway ends the script.

## Reasoning

**Conclusion: two readline interfaces cannot both sit on the same stdin, and the previous round patched the symptom in the wrong direction.**

**The root cause is inside `@inquirer/core`'s implementation.** `create-prompt.js` line 56 is `readline.createInterface({ terminal: true, input, output })` — every component creates a **new** readline interface on `process.stdin` while rendering, and its own `finally` ends the output and closes the interface. The `waitEnter` in this script uses `node:readline/promises`, whose interface is created at module load and stays alive. Two interfaces listen to the same stdin data stream: once the library closes its own during cleanup, stdin's state has already been changed and the script's long-lived interface is left unusable. The previous round believed "after Esc we need to collect another input"; in fact the `rl` object itself is already dead, and calling `question()` on it only throws `ERR_USE_AFTER_CLOSE` — exactly what the user saw on Ctrl+C, and also why Esc appeared to do nothing (the exception was swallowed by `catch {}`, producing a fake cancellation with no feedback).

**The library's SIGINT handling confirms this.** `create-prompt.js` line 111 registers `listenTo(rl, 'SIGINT', () => rejectPrompt(new ExitPromptError(...)))`, with the comment "SIGINT must be explicitly handled by the prompt so the ExitPromptError can be handled. Otherwise, the prompt will stop and in some scenarios never resolve." Ctrl+C is therefore meant to be turned into an `ExitPromptError` for the caller to catch. The user saw the raw error instead, which means the interface throwing was not the library's but the one the library had collateral-damaged — the script's own.

**All interaction must go through the library rather than just part of it.** As long as the script holds that long-lived readline interface it conflicts with every freshly created component interface; fixing parts of it only moves the conflict elsewhere. The `node:readline` import and `closePrompt` were therefore deleted from `prompt.ts`, and `waitEnter` moved to the library's `input`, where pressing Enter submits an empty string — precisely the "finished this page, continue" semantics.

**Ctrl+C must be distinguished from Esc.** In the library's `errors.js`, `ExitPromptError` is a single class shared by Esc and Ctrl+C, so the two cannot be told apart from the error object. Ctrl+C also emits a process-level SIGINT, and the library's listener sits on its own rl without affecting process-level signals. The script therefore registers `process.on('SIGINT')` to set a flag, and `settle` reads that flag when it catches an exception and clears it afterwards, which separates the two behaviours.

**Features return a boolean instead of each checking the flag.** Ctrl+C should end the script while Esc should return to the menu, and that distinction has to travel between features. Having each of the four features return "should the user stay in the menu" lets `menuLoop` decide with a single check instead of repeating the flag comparison everywhere; the main menu simply treats cancellation as exit, since there is no parent to return to.

**`input` rather than another component for "press Enter to continue".** The library has no "press any key" component, and `input`'s semantics is reading one line of text, where pressing Enter submits an empty string — exactly "finished this page, continue". It shows a cursor, which is an acceptable price for having the whole interactive layer manage the input stream lifecycle through one library, with no conflicting interfaces.

## Verification

- Real launch (stdin immediately at EOF): the script fetched 25 tags normally, reported "current 0.1.7-rc.2, upstream latest dsh-v0.2.0-rc.2", and rendered the five-entry main menu. **`ERR_USE_AFTER_CLOSE` no longer appears in the output.** Node ends with `Warning: Detected unsettled top-level await`, which is normal in a non-TTY environment rather than an error.
- oxlint: 6 files, 0 warnings, 0 errors.
- Syntax check: `node --check` passes for all six files; the missing end-of-file newlines in `main.ts` and `prompt.ts` were added.
- Module exports: `prompt.ts` exports `DEFAULT_LIST_SIZE, askChoice, askConfirm, printBlank, printPaged, waitEnter`; `closePrompt` was removed along with readline, and `main.ts`'s imports match.
- Library source inspected: `@inquirer/core/dist/lib/create-prompt.js` (line 56's `readline.createInterface`, line 111's SIGINT handling) and `errors.js` (`ExitPromptError` carries no distinguishing field).

## Files involved

- [src/prompt.ts](../../src/prompt.ts): drops `node:readline`, `waitEnter` moves to the library's `input`, adds `settle` and the Ctrl+C flag
- [src/main.ts](../../src/main.ts): the four features return a boolean that `menuLoop` uses to decide whether to exit
