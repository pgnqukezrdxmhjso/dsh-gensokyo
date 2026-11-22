# Erase the owned area with absolute positioning

## Direct cause

Holding Enter down on the main menu made the startup information ("base folder", "update found") stack up one block per round, accumulating. The cause was that the erase before each redraw reset the cursor by moving **relatively** up `ownedRows` lines, and that amount rested on an assumption about which line the cursor was on — an assumption decided by where the last component erase left it. Holding Enter makes the component return almost instantly, so component erases and owned-area writes alternate at high frequency; one single line of drift means the cursor moves up one line too few, the old frame leaves a line behind, and the next round starts drawing from one line lower.

## Solution

`eraseOwned()` now homes absolutely: `ESC[H` to row 1 column 1, then `ESC[J` to erase to the end of the screen. The owned area always starts drawing at screen row 1 (`ENTER_FULLSCREEN` contains `2J` and `H`), so that range is exactly the area itself, independent of where the cursor previously sat.

The `cursorOnLastRow` field and its three assignments go with it — it was still being written but no longer read.

## Approach

**Relative movement pulls in a dependency that can be avoided.** Erasing only needs to know where the area is, which absolute positioning answers directly; moving relatively additionally needs to know where the cursor is, and that is decided by another module (`@inquirer/select`'s `eraseLines`). One disagreement between the two bookkeepings lands here.

**The error accumulates, so "usually right" is not acceptable.** A single drift leaves one extra line, which looks minor; but the next round starts lower, another drift goes lower still, and a few dozen rounds of held Enter fill the screen. Reproduced in xterm: at zero drift both implementations clear, at one line of drift the relative version leaves 3 lines by the third round and at two lines it leaves 5, while absolute positioning is empty across all three.

**Absolute positioning never erases beyond what it owns.** The worry that "go to row 1" might over-erase when the area fills the screen does not hold: filling the screen means row 1 *is* its first row, and `ESC[J` from there to the end is exactly the area. Measured (6-row terminal, 6-row area, last line written without a newline), the screen is empty after the erase and `ybase` stays 0, so no scroll occurs.

**The "area taller than the screen, skip the erase" guard stays.** In that case the first row has already scrolled into the scrollback, and erasing from row 1 to the end would only cut the lower remnant while possibly hitting the user's lines; that judgement is independent of relative versus absolute, so it remains.
