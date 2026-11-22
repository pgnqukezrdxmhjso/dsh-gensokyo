# The log view drops its title bar and status line in very short terminals

## Direct cause

`pager.ts` has long had a setting that yields space by height: when the title bar and the status line together take up more than half the terminal height, neither is drawn and the body takes the whole screen. `logview.ts` never picked this up; its `layout()` reserves the title bar and the status line unconditionally.

The consequence shows only in very short terminals. Measured usage:

| Terminal size | Body rows | Chrome share |
|---|---|---|
| 24×80 | 22 | 8% |
| 8×40 | 5 | 38% |
| 6×40 | 3 | 50% |
| 5×40 | 2 | 60% |
| 4×40 | 1 | 75% |

At 4×40 the body is down to a single row, and the view can no longer show output at all. That is not a matter of seeing fewer characters; it removes the reason the log view exists.

## Solution

`layout()` in `logview.ts` applies the same criterion as `pager.ts`, folded into its existing three-pass convergence loop:

```ts
const decor = CHROME_LINES + barExtra + statusExtra
const nextHide = decor * 2 >= rows
const next = Math.max(rows - (nextHide ? 0 : decor), 1)
```

When hidden, `bar` and `status` come back as empty strings and `params.limit` carries the effective limit.

One related fix: `render()` used to place `frame.bar` and `frame.status` into the `writeLines` array unconditionally, and an empty string is written as a blank row, which would defeat the hiding. It now pushes each only when non-empty.

## Reasoning

**The criterion must use the whole frame's chrome rows, not just the baseline.** `CHROME_LINES` is 1, standing for one row each for the title bar and the status line. But in a narrow terminal the status line's key hints wrap to two or three rows (measured: three rows at 40 columns, two at 80), and the title bar can wrap when the title is long. Judging by the baseline alone understates the share by more than half in narrow terminals, so the view fails to hide when it should.

**The test belongs inside the convergence loop, not before it.** Chrome rows depend on the status line text, the status line text depends on which stretch of the body is shown, and the body budget depends on chrome rows; the three are mutually dependent. The existing three passes exist to solve that cycle, so `hideDecor` became a loop variable, re-evaluated each pass from the `statusExtra` computed in the previous one. Only then does the converged frame agree with itself.

**`params.limit` carries the effective limit because the paging step reads it.** Lines 544 and 546 compute how far one page scrolls from `frame.params.limit`. Changing only the local variable and returning the old value would leave paging on the old budget after the body grew, so each page turn would overlap the previous one.

**Fully hiding rather than hiding only the title bar.** In a very short terminal the title occupies one row, and saving it does not rescue the view (at 4×40 the body goes from one row to two, still unreadable). The existing comment in `pager.ts` already makes the argument: with only the status line left it still takes three or four rows, the gain stays small, and a lone strip of key hints looks less like a body. The cost is that neither the running state nor the key hints remain visible; `pager.ts` accepts the same trade.

## Additional benefit

With the criterion identical in both places, the behaviour of the two paging views no longer has to be remembered separately.

## Verification

| Case | Result |
|---|---|
| 24×80 | Body 22 rows, not hidden |
| 8×40 | Body 5 rows, not hidden |
| 6×40 | Body goes from 3 to 6 rows, hidden |
| 5×40 | Body goes from 2 to 5 rows, hidden |
| 4×80 | Body goes from 2 to 4 rows, hidden |
| 4×40 | Body goes from 1 to 4 rows, hidden |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | 331.11 kB, passes |
| `pnpm verify` | all 11 checks pass |
