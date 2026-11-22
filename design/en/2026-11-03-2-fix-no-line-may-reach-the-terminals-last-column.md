# No line may reach the terminal's last column

> The conclusion here is wrong: appending a space makes the line occupy one row more, which is exactly
> the symptom the user reported. See the same-day correction in
> `2026-11-03-3-fix-do-not-append-a-space-to-flush-lines.md`.

## Direct cause

The user observed: when a line's last character sits flush against the terminal's right edge, widening the terminal quickly makes the next line's text run up onto that line; one character short and it does not happen. Every flush line adds one blank row, which is why the bottom status line was not at the bottom.

Two causes stack up:

1. **The soft-wrap mark.** A line that fills the row exactly is marked `isWrapped`, making it and the following row two halves of one piece of text in the terminal's view. Widening afterwards makes the terminal reflow and pull the next row's beginning up to continue this one.
2. **The column does not reset.** A bare `\n` in the pending-wrap state moves down one row without returning to column 1, so the next row continues from the last column.

`titleBar` fills rules up to `columns - used`, so its width **exactly equals** the column count and every screen's title bar lands flush — which is why every screen showed it.

## Solution

- `titleBar` draws `columns - used - 1` rules, leaving the last column empty.
- A new `padOffEdge(line, columns)` appends one space when the width is **exactly** the column count, and `writeLines` applies it to every line, covering body lines that happen to land flush.
- Line breaks stay `\r\n`.

## Approach

**This is the terminal's own reflow behaviour, not an accounting error.** The picture is correct at write time and only goes wrong after the resize reflow — which is why several rounds spent on `wrappedRows` and frame-height arithmetic found nothing; those measurements were all correct (a 24-row frame, `ownedRows=24`, 23 line breaks).

**Once the soft-wrap mark is set, later line breaks cannot clear it.** That is why switching `\n` to `\r\n` changed nothing: `\r` resets the column, but the mark is already on that row. Reaching the last column must be avoided while writing.

**Leaving a cell empty is more reliable than patching afterwards.** The alternatives are worse: emitting `ESC[K`-style sequences to adjust the mark depends on terminal support and is timing-sensitive, and truncating every line by one really does hide a character. Leaving the last cell empty costs nothing visible — the terminal never places a character past that column anyway.

**The safeguard belongs in `writeLines`, not in each caller.** Flush lines can come from any body row (a long bullet landing exactly on the boundary), so per-caller checks would inevitably miss some; `writeLines` is the single exit for all screen content, so patching there is both simplest and hardest to miss.

**Measured.** At 40 columns written then widened to 60: the row after the full row was swallowed, while a 39-cell row was completely normal; after the fix the title bar widths are 39/79/205 (one short each), `isWrapped` is always false, and the following row stays in place after widening.
