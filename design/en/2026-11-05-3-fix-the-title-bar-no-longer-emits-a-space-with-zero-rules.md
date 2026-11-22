# The title bar no longer emits its space when there are zero rules

## Direct cause

At a certain width the reader showed a blank row under the title bar, with the body shifted down.

The user pinned the position: **the space after `：` was wrapped**.

`titleBar` used to be:

```js
`── ${title} ${'─'.repeat(Math.max(columns - used - 1, 0))}`
```

`used` is `── ` (3 cells) + the title width (25) + the space after the title (1) = 29. With the column count between 24 and 28, `Math.max(columns - 29 - 1, 0)` is clamped to **zero rules** — but the space in the template is hard-coded, so it is emitted anyway. The line therefore measures 29 cells, one more than the column count, and **that space is pushed onto a row of its own**.

Measured (title 25 cells wide):

| Columns | Rules | Line width | Result |
|---|---|---|---|
| 24–28 | **0** | **29** | over the column count, space wrapped |
| 29–30 | 0 | 29 | exactly fits |
| 31+ | ≥1 | 30+ | normal |

## Solution

With zero rules, the space is appended only when the line still fits:

```js
const bars = Math.max(columns - used - 1, 0)
if (bars === 0) {
  return used - 1 < columns ? `── ${title} ` : `── ${title}`
}
return `── ${title} ${'─'.repeat(bars)}`
```

## Approach

**Once the rules are clamped to zero, the remaining space in the template becomes the only thing overflowing.** `Math.max(..., 0)` was meant to say "draw no rules when there is no room", but it guarded only the rules and not the other characters on the same line — the separating space still went out, taking the line one cell past the column count. That pattern of clamping one fragment while letting the rest of the same output run over is the root of the problem; the fix has to keep **the whole line** within the column count, not merely keep one fragment non-negative.

**When the title does not even fit alongside the `── ` prefix (20–27 columns), exceeding the width is correct.** The title must wrap there rather than be truncated, since truncation would hide part of it. The wrapped height is 2 and `wrappedRows` agrees with reality (measured at 20/22/24/25/26/27 columns, all 2 rows).

## Measured

After the fix: from 28 to 40 columns the line stays within the column count and occupies one row; from 20 to 27 columns the title itself is wider than the terminal, so it wraps to two rows, matching the estimate.
