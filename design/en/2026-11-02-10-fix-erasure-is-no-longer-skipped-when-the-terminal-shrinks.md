# Erasure is no longer skipped when the terminal shrinks

## Direct cause

Measured by the user: when the terminal shrinks, the reader's redraw leaves half a divider rule behind, and paging once restores it.

The cause was a guard inside `eraseOwned()`: **when the recorded row count exceeds the current screen height, erase nothing**, on the grounds that the area had already scrolled and its top row had entered the scrollback. Shrinking the terminal satisfies exactly that condition — the previous frame was drawn at 45 rows and only 20 remain visible. Erasure was therefore skipped, the old content stayed whole with the new frame drawn below it, and only a page turn restored the picture (the row count of that frame differed from the stale record, so the guard no longer matched).

## Solution

The guard is gone: `eraseOwned()` unconditionally emits `ESC[H` + `ESC[J`.

Confirmed by probe: after writing 45 rows at the taller height and changing `rows` to 20, the write contained no erase sequence before the change and does contain it after; the old rows no longer remain.

## Approach

**What gets erased is the visible screen, not "those row numbers on record".** The guard's intent was "do not touch the user's content" — a worry that with the area's top row in the scrollback, erasing from row 1 to the end would hit it. But `ESC[J` acts only on the **visible area**; the scrollback belongs to the terminal and is unreachable from here. After a shrink only the current rows are visible, so erasing from row 1 to the end covers exactly that — clean, and never out of bounds.

**"Rows on record" and "rows visible" are two different quantities, and the guard conflated them.** The record is what the previous frame measured at the height in force then; a shrink makes it too large. Erasure acts on the visible area and has nothing to do with the record. The comparison therefore carried no meaning: it was not testing "is it safe to erase" but "was the last measured number bigger than this one".

**No special case is kept for it.** One situation genuinely cannot be cleaned: when the area had already scrolled as it was written (the content exceeded the screen and pushed its top row into the scrollback). That is already prevented in `writeLines`, which truncates to the current height and never writes more than a screen. So by the time `eraseOwned()` runs, the record is at most the height at write time, and erasing is always safe.
