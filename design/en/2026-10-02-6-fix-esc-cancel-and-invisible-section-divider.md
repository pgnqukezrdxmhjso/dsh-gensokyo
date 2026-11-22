# 2026-10-02-6-fix-esc-cancel-and-invisible-section-divider

## Direct cause

The user reported that pressing Esc in the list still does nothing, and that the divider between the newest and oldest versions is not visible.

## Solution

1. Esc is implemented by this script itself: it listens for `keypress` on stdin and, on `key.name === 'escape'`, calls the `cancel()` the library attaches to the prompt's promise.
2. The divider was invisible because the list's `pageSize` was too small; it now takes the larger of the rendered item count and 16.
3. The list is configured with `loop: false` and `theme.indexMode: 'number'`, so the ends do not wrap and every item carries an index.
4. The divider insertion point's off-by-one is fixed.

## Reasoning

**Conclusion: Esc was never solved in earlier rounds because it simply does not exist in `@inquirer/prompts`; the divider was rendering all along, just outside the visible area.**

**Esc did nothing — the library has no such feature.** A recursive scan of all 35 `@inquirer` js files finds zero hits for `escape`; `@inquirer/core/dist/lib/key.js` exports only `isUpKey`, `isDownKey`, `isSpaceKey`, `isBackspaceKey`, `isTabKey`, `isNumberKey`, `isEnterKey`, `isShiftKey`, with no escape test at all. The keypress branches in `@inquirer/select` cover only enter, arrow keys, digits, backspace and search — no escape either. The README's key hint likewise lists only `↑↓ navigate • ⏎ select`. The `catch` written in the previous round was therefore waiting for an exception that never comes: Esc doing nothing was the necessary outcome, not a problem with the handoff logic. This also explains why the previous round's claim of having found the root cause by reading the library source was wrong: the `create-prompt.js:111` SIGINT line it read does exist, but it handles Ctrl+C only and has nothing to do with Esc.

**`cancel()` rather than anything else.** `create-prompt.js` attaches `cancel: () => rejectPrompt(new CancelPromptError())` to the prompt promise — the library's own cancellation entry point, which goes through the component's normal teardown (clearing effects, `screen.done()`, ending output). That is cleaner than throwing by hand or forcing the process down. The `keypress` event's `key.name` measures as `'escape'` for the Esc byte, so the listening condition is unambiguous.

**Esc takes about 500ms.** readline's key decoder cannot immediately tell whether a lone ESC byte is the "Esc key" or the start of an escape sequence (arrow keys and others all begin with ESC), so it must wait for `escapeCodeTimeout` (500ms by default) before reporting. Measured, 517ms elapsed from write to recognition. This is standard terminal-layer behaviour rather than something this script introduces; users must wait briefly after pressing Esc.

**The divider was invisible — `pageSize` defaults to 7.** The library's `pageSize` default is 7, while feature 1 lists 10 tags by default and the divider sits after the 10th, outside the visible 7 lines and reachable only by scrolling to the bottom. Taking the larger of the rendered item count and 16 makes both the default 10 items and the expanded 25 items fit on one screen.

**`pageSize` counts rendered items rather than `choices` length.** A divider occupies its own line in the list, so counting only the tags undercounts that line and pushes the last few items out of the visible area. A run showed the 25th item missing; switching to `items.length` made all 25 visible.

**`loop: false`.** `select`'s `loop` defaults to `true`, so pressing down on the last item wraps to the first, making the list look head-to-tail — exactly the source of "can't tell where it starts or ends, it looks like an infinite loop". Turning it off makes the arrow keys stop at the ends.

**`indexMode: 'number'`.** Twenty-five entries as similar as `dsh-v0.1.x-alpha.y` are visually indistinguishable, and an index gives an unambiguous positional reference; the option is native to `select`'s theme (`indexMode: 'hidden' | 'number'`).

**The divider index is `DEFAULT_LIST_SIZE` rather than `DEFAULT_LIST_SIZE - 1`.** `askChoice`'s `groups[i]` means "insert before item i" (zero-based). To have the divider appear after the 10th tag and before the 11th, `groups[10]` must be passed. It previously passed `groups[9]`, placing the divider before the 10th item and contradicting the "10 most recent" wording.

## Verification

All of the following were measured in a non-interactive environment by driving the real code with a controllable input stream:

- **Esc end to end** (replacing `process.stdin` with a PassThrough carrying `isTTY`/`setRawMode`, driving the real `prompt.ts`): the listener printed `keypress name=escape`, `cancel()` took effect, and `askChoice` returned `value=undefined`.
- **Enter selection**: on the same path, sending `\r` returned `value=1` (the first item).
- **Esc recognition latency**: 517ms from writing ESC to the component settling, consistent with readline's default `escapeCodeTimeout` (500ms).
- **No listener leak**: over 4 consecutive rounds, the `keypress` listener count returned to 0 after each round (2 during a round: this script's Escape listener plus the library's own).
- **Divider position**: with 25 tags and `groups[10]`, the divider lands on the 11th rendered line, with exactly 10 tags before it and exactly 15 after.
- **Complete visible area**: after `pageSize` switched to `items.length`, all 25 items appear in the rendered output (previously the 25th was truncated).
- **Option in effect**: the rendered output shows indices of the form `1.` `2.`, confirming `theme.indexMode: 'number'` was accepted.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all; the missing end-of-file newline in `prompt.ts` was added.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): adds the `watchEscape` listener wired to `cancel()`, and `askChoice` gains `pageSize`, `loop` and `indexMode` configuration
- [src/main.ts](../../src/main.ts): fixes the divider index to `DEFAULT_LIST_SIZE`
