# 2026-10-02-8-fix-keystrokes-discarded-by-library-and-list-height-limit-restored

## Direct cause

The user reported two things: in feature 1, y/n had to be typed twice to take effect; and the list's height limit had disappeared.

## Solution

1. Feature 1's "list the earlier tags too?" question is removed entirely — all tags are listed at once, keeping the "recent / earlier" divider and indices. `askConfirm` moves from the library's `confirm` (which requires typing) to a list selection.
2. `pageSize` goes back from "take the larger" to "take the smaller and cap": `Math.min(items.length, 16)`.

## Reasoning

**Conclusion: "y/n takes two presses" is existing library design — keystrokes arriving within one tick of a component's creation are silently discarded; the height limit was broken by my own `Math.max` in the previous round.**

**The exact mechanism behind "press twice".** At the end of `@inquirer/core`'s `create-prompt.js`, creating a component calls `nativeSetImmediate(startCycle)`, and the key handlers are only attached inside that `setImmediate` callback (`use-keypress.js`'s `useEffect` is what registers `rl.input.on('keypress', handler)`). Input arriving before that registration is seen by no handler at all; the library's comment reads "the stale keystrokes are **silently discarded**" — discarded with no notice whatsoever. The user's real situation is: after pressing Enter on the menu, their finger is still on the keyboard and the `y` they press immediately lands in the next component's very first tick and is dropped; nothing appears on screen, so they type it again, and the second attempt works because the component is now ready.

**Experimental evidence.** Driving the real `prompt.ts` with a controllable input stream and using `confirm`'s default as a probe (with default false, a typed `y` yields true when it takes effect and false when swallowed):

| Input timing | Result |
| --- | --- |
| Same tick as component creation | `y` swallowed (yields false) |
| 1ms delay | `y` takes effect (yields true) |
| 5ms / 100ms delay | `y` takes effect |

An isolation experiment confirms this script did not introduce it: the library's `confirm` used directly and the version wrapped by this script behave identically, both swallowing at 0ms and working from 1ms.

**Yielding to the event loop cannot rescue it.** Awaiting a microtask, a `setImmediate` or a `setTimeout` before and after creating the component, and yielding 0/1/2/3 steps between two components, all still swallow that keystroke. The data has already been read by readline and discarded as stale data by the time it arrives — it is simply not in the buffer. Waiting only drags the next keystroke into the same tick. Since it cannot be recovered, the fix is to stop requiring typed characters in that prompt.

**`pause()` does not work either.** Pausing the input stream before creating the component and resuming shortly after still swallows the input: the library's `readline.createInterface` restores the stream's flow internally, so an outer pause cannot hold the data.

**The question was deleted rather than rewritten.** That question asked the user to type a character right after the menu ended — precisely where the discard window is easiest to hit. All it bought was "expand the earlier 15 tags", while the list already has a divider, indices and a height limit, so listing everything at once reads just as well and lets the user pick directly instead of answering a question first. Deleting it removes the failure window from this interaction rather than patching it.

**`askConfirm` became a list selection.** Feature 2 still has a "build now?" question that also relies on typed characters and carries the same risk. Turning it into a two-item "Yes / No" list means only arrow keys and Enter, never the character-input path, avoiding the discard window at the root; it also makes every interaction in the script use one consistent form instead of two sets of habits.

**The height limit broke (carried over from the previous round).** To bring the divider into the visible area, the previous round wrote `pageSize` as `Math.max(items.length, 16)`. With the default 10 items it resolves to 16 and looks fine, but once expanded to 25 items `Math.max(26, 16)` is 26, spreading the whole list out and removing the height limit entirely. `pageSize` means "how many lines fit on one screen at most", so an upper bound is exactly what it expresses; the correct form is `Math.min(items.length, 16)`, where a short list expands to its actual item count and a long one caps at 16 lines with a scroll boundary.

## Verification

- **Input timing**: a `y` in the same tick yields false (swallowed); delays of 1ms, 5ms and 100ms all yield true (takes effect). The boundary of the discard window is confirmed to be within one tick.
- **Isolation**: the library's `confirm` used directly and the version wrapped by this script behave identically, swallowing at 0ms and working from 1ms.
- **Ineffective fixes recorded**: microtasks, `setImmediate`, `setTimeout`, yielding 0–3 steps between components, and `pause()`-then-`resume()` before creation all failed to recover the discarded input.
- **Feature 1 after the change**: for a 25-item list with a divider, one down-arrow then Enter returns `value=2` (correct).
- **`askConfirm` after the change**: Enter alone yields `true` (Yes), one down-arrow then Enter yields `false` (No), and Esc yields `undefined`.
- **Height limit restored**: a 10-item list fits entirely on one screen; a 25-item list plus one divider renders capped at 16 lines with the divider inside the visible area.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): `askConfirm` becomes a list selection, `pageSize` takes the smaller value and caps, `selectFrom` extracted
- [src/main.ts](../../src/main.ts): feature 1's expand question removed in favour of listing everything at once
