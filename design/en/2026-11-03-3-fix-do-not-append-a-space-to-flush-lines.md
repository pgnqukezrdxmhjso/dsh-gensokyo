# Do not append a space to flush lines — it costs one extra row

## Direct cause

The previous record (same day, `2026-11-03-2`) made `writeLines` append a space to any line exactly the column count wide, to "avoid the terminal's last column", and made `titleBar` leave a cell empty.

The user replied "still the same" with a screenshot: the title bar's right side was already short, yet **four or five blank rows still sat below the status line**.

The cause is that the appended space wraps onto the next row by itself. Measured at 40 columns:

| Form | Row `NEXT` lands on | Rows the previous line took |
|---|---|---|
| flush + `\r\n` | 1 | **1** ✅ |
| flush + space + `\r\n` | 2 | **2**, with `isWrapped=true` ❌ |
| one cell short + `\r\n` | 1 | 1 ✅ |

Every flush line adds one blank row, pushing the bottom status line up — exactly the symptom reported.

## Solution

`padOffEdge` is deleted and `writeLines` writes `${line}\r\n` directly. `titleBar` fills the row again (`columns - used`).

## Approach

**Appending a space trades "not flush" for "wrapped", which costs more.** A flush line under `\r\n` already occupies one row and carries no soft-wrap mark; adding a space makes the width `columns + 1`, pushes past the row end, and the terminal wraps it and marks it `isWrapped` — turning something harmless into one extra row. I checked that the goal ("leave the last column") was met without checking what the means itself cost.

**`titleBar` leaving a cell empty was unnecessary.** Measured, filled and one-short occupy the same number of rows under `\r\n` and both stay stable when widened. Since the real cause was `padOffEdge`, the title bar should not have been reshaped for it — a divider one cell short also reads as unfinished.

**The `\r\n` rule is the only change genuinely needed, and it must stay.** Measured, a flush line plus a bare `\n` splits the next row into two pieces (`isWrapped=true`, `NEXT` appearing only as `EXT`), while `\r\n` is completely normal.

**Six combinations verified.** 40/80/130 columns by 20/24 rows, each frame containing two flush body lines and a full title bar: the status line landed on `rows-1` in every case, the soft-wrap count was zero everywhere, and the frame height matched the `wrappedRows` estimate.
