# The reader reserves space for the status line at its real wrapped height

## Direct cause

Measured by the user: in reading mode, once the terminal width drops below the length of the bottom hint, the hint simply disappears.

That key-hint string is **75 cells wide**, while `CHROME_LINES` in `pager.ts` deducted a flat **one row**. A narrower terminal wraps the hint onto 2–4 rows, the total then exceeds the terminal height, and `writeLines`, truncating from the end, **eats the status line first**.

Measured on a 24-row terminal with a 50-tag body:

| Columns | Status rows | Frame total before the fix | Result |
|---|---|---|---|
| 120 / 80 | 1 | 24 | OK |
| 70 / 60 / 50 / 40 | 2 | 24 | just fits |
| 30 | 3 | **25** | over the screen, status line truncated |
| 24 | 4 | **27** | over the screen, status line truncated |

## Solution

`render` first pages with `CHROME_LINES = 1`, then measures the status line's real height with `chromeFor(pages.length)`, and re-pages with the new value when it differs from 1.

`CHROME_LINES` is demoted to "the starting value for the first pagination pass" and no longer takes part in the final accounting.

## Approach

**The status line's width depends on the page count, and the page count depends on the body budget — they depend on each other.** The text contains "第 N/M 屏", so the digit count of M changes the width (7 pages and 12 pages differ by one cell), which rules out paging the body once and moving on. A single extra pass suffices: if the second measurement matches the first, it has converged, and in practice only 1/2/3/4 rows occur.

**The root cause matches a problem the log view already had.** It too reserved a flat single row, so in a narrow terminal the hint wrapped, the total exceeded the screen, `writeLines` ate the status line first, and the user saw the navigation vanish. That one was changed to compute layout from the real wrapped height (`layout` iterates); the reader was the same omission in another place.

**The floor stays at one row rather than `MIN_PAGE_ROWS`.** That constant is a taste call about how many rows make paging worthwhile, and in a short terminal it would push the total past the budget and cause scrolling. Hard constraints win.

## Measured

After the fix, at 120/80/70/60/50/40/30/24 columns the frame total is **24 rows every time**, equal to the terminal height, with the status line never truncated.
