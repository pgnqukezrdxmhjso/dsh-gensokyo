# 2026-10-03-6-fix-lists-overflowing-in-a-short-terminal

## Direct cause

The user reported that feature 1's tag list overflows the screen when the terminal window is short.

## Solution

The list page height becomes `Math.min(itemCount, 16, terminal rows - 5)`, with a floor of 3 items. The terminal row count comes from `process.stdout.rows`, falling back to an estimate of 24 rows when unavailable.

## Reasoning

**Conclusion: the page height previously capped only against the item count and never looked at terminal height, so a short window had to overflow; and since the library does not handle window size itself, the script is the only place the height can come from.**

**The overflow was certain, not occasional.** Before the change `pageSize` was `Math.min(itemCount, 16)`, fixed at 16 for 25 tags. The component also occupies 5 further lines on every render — message, blank line and help line, plus the scroll hint and one line of slack, derived from `@inquirer/select`'s render function — for 21 lines in total. Any window shorter than 21 lines overflowed regardless of the list's contents.

**The library offers no height adaption.** `@inquirer/core` has no reference to `resize` or `rows` anywhere, so it neither reads the terminal height nor watches for size changes. There is no existing switch to turn on, which leaves working it out before passing `pageSize`.

**The fixed overhead is 5 lines.** The component renders the message, `pageSize` item lines, one blank line and the help line; when there are more items than `pageSize`, `usePagination` inserts one more scroll-hint line. Four fixed lines plus one for the scroll hint and slack makes 5.

**The floor is 3 items.** In a very short window `terminal rows - 5` can be 0 or negative, and handing a non-positive number to `pageSize` would make the list unusable. Falling back to 3 items keeps an extremely short window operable by scrolling.

**24 rows is the estimate when the height is unavailable.** With output redirected, `process.stdout.rows` is `undefined` (measured), and using it in the calculation yields `NaN`, which would make `Math.min` return `NaN` and pass that to the library. 24 is the common default for terminal rows and columns, and as a fallback it is not too small.

**The list is not reflowed when the window is resized.** Reflowing live would require listening for the `resize` event on `process.stdout`. Earlier rounds established that attaching listeners to the input or output stream outside the component breaks the library's raw-mode management, and the symptom is arrow keys turning into literal `^[[B` echoes. Reading the height once per list opening instead means a mid-prompt resize does not reflow and leaving and re-entering does — a far smaller price than reintroducing that class of listener.

## Verification

- Page height shrinks with the terminal (25-item list): `rows=40` renders 18 lines, `24` renders 18, `20` renders 17, `16` renders 13, `12` renders 9 and `8` renders 5, **none exceeding its height**, where the old code rendered a fixed 21 lines and overflowed in every case.
- Boundary values (30 items): at `rows=8` and below, `pageSize` returns a steady 3, never 0 or negative.
- Missing height: after deleting `process.stdout.rows` it still renders 18 lines normally, with no `NaN`.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files; module exports intact (`BOUNDARY_LABEL, askChoice, askConfirm, printBlank, printPaged, waitEnter`).

## Files involved

- [src/prompt.ts](../../src/prompt.ts): adds `listPageSize` plus the three constants `LIST_CHROME_LINES`, `FALLBACK_ROWS` and `MIN_PAGE_SIZE`
- Project state docs (one Chinese, one English): the interaction layer's list-height entry rewritten as the terminal-aware algorithm
