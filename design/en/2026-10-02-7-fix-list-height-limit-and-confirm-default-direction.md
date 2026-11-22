# 2026-10-02-7-fix-list-height-limit-and-confirm-default-direction

## Direct cause

The user reported two things: in feature 1's list, y/n has to be typed twice to take effect; and the divider added in the previous round made the list stop limiting its height.

## Solution

1. `pageSize` changes from "the larger of the item count and 16" to "the smaller of the item count and 16", restoring the height limit.
2. `askConfirm` explicitly passes `default: false`, so the hint changes from `(Y/n)` to `(y/N)`.

## Reasoning

**Conclusion: the height limit was broken by the previous round, an unambiguous logic error; the "press twice" could not be reproduced, but a genuine cause of the same experience was identified.**

**The height limit broke.** In the previous round, to fix "the divider falls outside the visible area", `pageSize` was written as `Math.max(items.length, MIN_LIST_PAGE_SIZE)`. With the default 10 items it resolves to 16 and looks fine; once expanded to 25 items, `Math.max(26, 16)` is 26, which spreads the whole list out and removes the height limit entirely. The correct form is `Math.min(items.length, LIST_PAGE_SIZE)`: a short list expands to its actual item count (no scrolling needed) while a long one caps at 16 lines (keeping a scroll boundary). Taking the smaller rather than the larger value is right because `pageSize` means "how many lines fit on one screen at most" — an upper bound is exactly what it expresses.

**The count still uses rendered items rather than tags.** A divider occupies its own line in the list, so counting only the tags undercounts that line and pushes the last few items out of the visible area — an earlier run showed the 25th item missing. The calculation therefore still uses `items.length` (the rendered item count); only the "larger" became "smaller".

**The confirm default direction changed.** This is the most likely cause of "y/n takes two presses". The library's `getBooleanValue` falls back to the default for any input it does not recognise — `return defaultValue !== false` — and that default is "yes". So if the user types anything other than y/n (a typo, an input-method leftover, the wrong key), pressing Enter still yields a positive answer while the screen shows only `(Y/n)`, giving no sign that the typed character was ignored. It feels exactly like "the first input did not take effect". With `default: false` the hint reads `(y/N)` and unrecognised input falls to the "no" side, which matches the intent of "do not act without confirmation" and biases mistyped input toward the safer outcome.

**What could not be reproduced, and what has been ruled out.** The following were all checked in a non-interactive environment with a controllable input stream, and all behaved correctly, so "press twice" is not caused by any of them:
- `askConfirm` alone: Enter alone returns `true`; `y\r`, `n\r`, `Y\r`, `N\r` are all correct.
- `key.name` per character: `y`/`n`/`Y`/`N`/`a`/`q`/`0`/`1`/space are all normal and are not mistaken for escape by `watchEscape`.
- Single-character isolation: sending only `y`, `n`, `Y` or `N` leaves the component waiting for Enter rather than settling abnormally.
- Key routing: two down-arrow presses plus Enter makes `select` return item 3, showing `watchEscape`'s listener does not steal the library's keys.
- Cross-component residue: starting `confirm` 0ms / 50ms / 200ms after `select` settles never let an Enter leak into the next component.
- Listener leaks: after 4 consecutive calls the `keypress` listener count returns to 0.

**That verification is not conclusive.** All of it ran against a fake `PassThrough` stdin, which lacks a real TTY's raw mode and kernel buffering, so its key timing differs from a real terminal. "Press twice" may therefore still have another cause in a real terminal.

## Verification

- **Height limit restored**: a 10-item list shows all 10 lines in one screen; a 25-item list plus one divider renders at most 16 lines (measured: 15 item lines plus 1 divider line, ending at item 15), with the divider on line 11 inside the visible area.
- **Confirm default**: without `default` the hint is `(Y/n)` and Enter alone yields `true`; with `default: false` the hint is `(y/N)`.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): `pageSize` now takes the smaller value and caps; `askConfirm` explicitly passes `default: false`
