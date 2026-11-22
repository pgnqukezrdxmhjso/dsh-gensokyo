# The reader reserves space for the title bar at its real wrapped height

## Direct cause

`pager.ts` had `reserved = title === '' ? 0 : 1`, reserving a flat **one row** for the title bar.

The title bar fills the row by design (that filling is a separate problem, see `2026-11-05-3` of the same day), so with a longer title it wraps onto two rows below roughly 30 columns. The accounting was then one row short, the frame exceeded the terminal height, writing scrolled, and the top row was pushed into the scrollback.

Measured title-bar height (columns → rows):

| Columns | 120–35 | 30 | 25 | 20 |
|---|---|---|---|---|
| Rows | 1 | 2 | 2 | 2 |

**This is a genuine defect, but it was not the cause of the symptom the user reported at the time.** Their words were "the title bar does not wrap at all; one column wider or narrower and it shows", and I wrote "the title bar wraps onto two rows" down as the cause — a misjudgement. The real cause is in `2026-11-05-3` of the same day: with zero rules the trailing space was still emitted.

## Solution

`render` computes `titleRows = title === '' ? 0 : wrappedRows(titleBar(title, columns), columns)` and uses it in place of the old `reserved` constant, alongside the status line's `chrome`, when deriving `limit`; the `buffered` accumulation also starts from `titleRows`.

The `reserved` constant is gone.

## Approach

**Treating "occupies one row by design" as "occupies one row in fact" is wrong.** The title bar wraps in a narrow terminal, so anything reserving a flat row comes out short there; the status line's `chrome` had the same problem (`2026-11-05-1` of the same day). Both now measure it.

**Why exceeding the screen can show up as "the title disappears" rather than "the status line disappears":** content is written title bar → body → status line. Once the total exceeds the screen, the terminal pushes the excess off the **top** into the scrollback, so the title bar is lost first; `writeLines` truncates from the **end**, and only then does the status line suffer.

**Neither reservation can be skipped in a narrow terminal.** In a 24-row terminal at 20 columns: the title bar takes 2 rows and the status line 4, leaving 18 for the body; without deducting them the frame stands three rows too tall.

## Measured

After the fix (24-row terminal):

| Columns | 120 | 60 | 40 | 35 | 30 | 25 | 20 |
|---|---|---|---|---|---|---|---|
| Title rows | 1 | 1 | 1 | 1 | 2 | 2 | 2 |
| Status rows | 1 | 2 | 2 | 3 | 3 | 4 | 4 |
| Frame total | 24 | 24 | 24 | 24 | 24 | 24 | 24 |
