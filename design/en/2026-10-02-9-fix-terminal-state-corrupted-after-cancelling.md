# 2026-10-02-9-fix-terminal-state-corrupted-after-cancelling

## Direct cause

The user reported: entering feature 1, pressing Esc, entering feature 1 again, and then the arrow keys stop working while the terminal echoes their raw escape sequences as text:

```
↑↓ navigate • ⏎ select^[[B^[[B^[[A^[[B^[[B^[[B^[[A^[[B^[[A^[[D^[[A^[[C^[[D
```

## Solution

Delete `watchEscape`, the hand-rolled Esc implementation — it was a second set of key listeners on `process.stdin`, outside the library's management. Cancellation now uses the library's own path: every list ends with a "back" entry selected with the arrow keys and Enter, and Ctrl+C ends the whole script. `prompt.ts` therefore no longer references `node:readline` and installs no listener on stdin at all.

## Reasoning

**Conclusion: a literal `^[[B` echo means the terminal is in canonical mode and raw mode was never restored, and what broke it is the Esc listener I added myself.**

**This is a raw-mode problem.** Arrow keys begin with ESC (`\x1b`) — the down key is `\x1b[B`. In raw mode those bytes go straight to the program; once the terminal is back in canonical mode, the same bytes are echoed by the terminal itself as input — exactly the string of `^[[B` the user saw. The symptom therefore points not at "the key was not handled" but at "the second component's terminal initialisation never took effect".

**It is my listener.** The library itself calls `readline.createInterface({ terminal: true, ... })` for every component it renders, and raw mode is toggled by readline through that interface. To make Esc work I additionally installed a `keypress` listener on `process.stdin` and called the component's `cancel()` synchronously from its callback. That breaks two things:

1. The listener sits outside the library's management and forces the input stream to resume (measured: after adding a `keypress` listener, `readableFlowing` goes from `null` to `true`), contending with the library for control of the stream's flow.
2. More directly, it is the timing of `cancel()`. The library dispatches keys through `rl.input.on('keypress', handler)` (`use-keypress.js`), and my listener is attached to the same event. Event callbacks run synchronously in registration order, so `cancel()` closes the interface while readline's own dispatch is still running (`done()` in `screen-manager.js` ends with exactly `this.rl.close()`), leaving the interface closed mid-dispatch with its state corrupted.

Together, the next component's `setRawMode(true)` fails to take effect properly.

**It was deleted rather than patched again.** The previous round already established that the library **does not support Esc** (`escape` has zero hits across all 35 `@inquirer` js files, `key.js` tests only enter, arrow keys, digits and backspace, and the README's key hint lists only `↑↓` and `⏎`). Working around a library's input management to add a feature it does not have trades a necessarily fragile mechanism for a minor convenience — pressing Esc and selecting a "back" entry are equivalent in effect, and the latter goes through the library's own key path with no extra listener. Deleting the feature rather than continuing to repair it is therefore the right call.

**A "back" entry is a reliable way to cancel.** It is an ordinary item in the list; selecting it and pressing Enter go through the library's standard flow, indistinguishable from choosing any other item, so the library's teardown is identical to a normal selection and raw mode toggles correctly. A `Separator` above it keeps it visually apart from the real options.

**The main menu's "back" entry reads "exit script".** The menu is the top level of the script and has no parent to return to. Letting that same final entry carry the exit keeps the consistent position of "the last entry exits" without introducing a fifth option.

**`askConfirm` gets no "back" entry.** "No" is already a complete answer meaning "do not do this", and adding a back entry would put two kinds of negation side by side with overlapping meaning.

## Verification

Driving the real `prompt.ts` with a TTY-like fake input stream (`isTTY`, a recordable `setRawMode`, `emitKeypressEvents`), reproducing the user's path:

- **Four consecutive entries**: the first selects the "back" entry to cancel (yields `undefined`) → the second has a working down arrow (yields `2`) → the third cancels again (yields `undefined`) → the fourth still has a working down arrow (yields `2`). Cancelling no longer corrupts later components.
- **Listener count**: while a component runs, the `keypress` listener count on stdin dropped from 4 before the change to 3 (the one removed is this script's `watchEscape`), returning to 0 after each component finishes.
- **Raw-mode toggles paired**: `setRawMode` records `[true,false,true,false,true,false,true,false]` across the whole run — one open per entry and one close per exit, with no unpaired toggle.
- **Residue check**: `grep` confirms `watchEscape`, `process.stdin` and `node:readline` appear in `prompt.ts` only inside comments explaining the cause; the code references none of them.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files; modules load correctly (exports `DEFAULT_LIST_SIZE, askChoice, askConfirm, printBlank, printPaged, waitEnter`).

## Files involved

- [src/prompt.ts](../../src/prompt.ts): removes `watchEscape` and the `node:readline` reference, adds a "back" entry to every list, gives `askChoice` a `backLabel` parameter
- [src/main.ts](../../src/main.ts): prompts drop the "Esc to cancel" wording; the main menu uses the final entry's "exit script" label
