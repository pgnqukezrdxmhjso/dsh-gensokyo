# Line breaks use `\r\n`, so flush lines no longer consume one row less

## Direct cause

The user pinned it down: when the last character of a line sits flush against the terminal's right edge, that line advances one row less; every such line loses one row.

`writeLines` wrote each line as `line\n` — **a newline without a carriage return**. When a line's display width equals the terminal's column count (the `titleBar` fills the row by design), the cursor ends on the last column in the pending-wrap state. A bare `\n` there moves down one row but **leaves the cursor on that column**, so the next line's first character is written into that cell and immediately wraps.

That line therefore advances one row instead of two, and the two lines run together. The dump the user pasted shows exactly this: a rule running straight into the first word, as in `──────- Enable WebSocket compression…`.

The result is a frame N rows shorter than the terminal (N = the number of flush lines), which is why the status line floated above the bottom.

## Solution

`writeLines` writes `\r\n` instead of `\n`. `\r` zeroes the column and clears the pending-wrap state, then `\n` moves down a row; it is a no-op for lines that do not reach the edge.

The "no newline after a full-screen last row" branch is unchanged — it emits no newline at all, so it never hit this problem.

## Approach

**Pending wrap is an explicit terminal state and only a carriage return clears it.** After the cursor reaches the last column the terminal does not wrap immediately; it sets a flag and decides when the next character arrives: a character wraps the line, `\n` moves down while **keeping the column**. That design keeps "writing a full row" from producing a spurious blank line, but it also means a bare `\n` does not reset the column. `\r\n` does both jobs: clear the flag and move down.

**The defect only appears when the width is exactly the column count, so it looks random.** Most long bullets in a release body either wrap (width > columns) or fall short (width < columns), and neither triggers it; only the title bar is exactly full, so every screen loses one row, and each occasional full-width body line loses one more — which is precisely the distribution the user counted as "every one of them loses a row".

**Using `\r\n` for lines that do not reach the edge has no side effect.** With the cursor off the last column, `\r` simply returns to column 1 and the following `\n` moves down, identical to before; redirected output (`!isTTY`) goes through `console.log` and is unaffected.

## Additional benefit

This and the `paginate` overflow fixed the day before are **two independent defects**, both making the frame height differ from the terminal height: that one made the frame too tall, this one too short. With both fixed, the frame height is genuinely constant, and the status line's position is stable.
