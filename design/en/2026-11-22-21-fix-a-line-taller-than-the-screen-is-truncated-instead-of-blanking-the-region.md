# A single line taller than the screen is truncated instead of leaving the region blank

## Direct cause

`writeLines` accumulates occupied rows line by line and stops when the next line does not fit:

```ts
for (const line of lines) {
  const rows = wrappedRows(line, columns)
  if (used + rows > limit) break
  kept.push(line)
  used += rows
}
```

When the very first line does not fit, `kept` is empty, `used` is 0, `fillsScreen` is false, and the whole owned region is blank.

Measured (40 columns × 24 rows):

| Input | `kept` | `used` | Screen |
|---|---|---|---|
| One 2000-character line (= 50 rows) | 0 | 0 | **blank** |
| One 800-character line (= 20 rows) | 1 | 20 | fine |

The function's own comment promises "truncation just draws a few rows fewer, it never touches the user's content" — in fact nothing is drawn at all.

The threshold is not high: on a 40×15 terminal, 600 columns (about 300 CJK characters) is enough. Such single lines do occur in real output: git progress bars collapsed onto one line via `\r`, minified JS, base64.

## Solution

Truncate the first line when it does not fit:

```ts
if (used + rows > limit) {
  if (kept.length === 0) {
    kept.push(clipToRows(line, columns, limit))
    used = limit
  }
  break
}
```

`clipToRows` accumulates display width per code point and stops at `rows × columns`.

## Reasoning

**The first line must be treated differently from the rest, because "no rows at all" and "one row fewer" are different outcomes.** Stopping on a later line is correct: the screen is already full. Stopping on the first line yields a blank region, which amounts to the function doing nothing.

**The cut point is computed from display width, not character count.** A CJK character occupies two columns, so cutting by character count would fill half the width and leave the lower half empty. Accumulation uses `charWidth`, the same measure as `wrappedRows`.

**`used` is set to `limit` directly rather than recomputed.** After truncation the line exactly fills the screen, so `fillsScreen` becomes true and the last line emits no newline — which is exactly right: no extra scroll.

**The truncated length is "exactly fills", with no margin.** A margin would leave `used < limit`, taking the padding path; the padding rows and the truncated content are both invisible, so the user sees the same thing while the bookkeeping takes a detour.

## Verification

| Input | Length after truncation | `wrappedRows` |
|---|---|---|
| 2000 ASCII characters at 40×24 | 960 (= 24 × 40) | 24 |
| 500 CJK characters at 40×24 | 480 (2 columns each, 960 total) | 24 |
| 3 / 39 / 40 characters | returned unchanged, not truncated | 1 |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
