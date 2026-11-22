# When an iteration hits its cap without converging, do not return values from two different rounds

## Direct cause

`layout()` in `logview.ts` runs a fixed three-pass loop to approximate a self-consistent pair of "decoration rows ↔ body budget":

```ts
for (let pass = 0; pass < 3; pass += 1) {
  start = startFor(limit)
  const view = visibleFrom(lines, start, limit, params.measure)
  body = view.body              // computed with this pass's limit
  used = view.used
  status = statusLine(start, body.length)
  const statusExtra = wrappedRows(status, params.columns) - 1
  const decor = CHROME_LINES + barExtra + statusExtra
  const nextHide = decor * 2 >= rows
  const next = Math.max(rows - (nextHide ? 0 : decor), 1)
  if (next === limit && nextHide === hideDecor) break
  hideDecor = nextHide
  limit = next                   // but limit becomes the next pass's value
}
return { ..., body, pad: Math.max(limit - used, 0) }
```

When three passes fail to converge, `limit` has already been updated to the `next` computed in the third pass, while `body` / `used` / `status` belong to the **second pass's `limit`**. `pad = limit - used` then no longer matches the body actually taken.

A non-converging case was constructed and measured (`rows = 25`):

```
pass0: limit=22 -> next=19
pass1: limit=19 -> next=21
pass2: limit=21 -> next=20    <- loop ends, limit becomes 20, body was taken at 21
```

The damage is the kind this block's comments describe repeatedly: padding one row short makes the last line overflow and the screen scroll, pushing the top row into scrollback where it can never be erased; one row too many pushes the status line off screen.

## Solution

The last pass no longer adopts `next`:

```ts
if (next === limit && nextHide === hideDecor) break
// three passes without convergence: do not adopt `next`
if (pass === 2) break
hideDecor = nextHide
limit = next
```

## Reasoning

**A loop approximating a self-consistent value must return the parameters and the results from the same round.** Four quantities here depend on each other (`limit`, `hideDecor`, `body`, `status`): each pass uses the current `limit` to compute the latter two, then derives the next `limit`. Updating `limit` after computing `next` and then exiting leaves `body` as a result from the old `limit` paired with the new one.

**A frame that is slightly off is better than bookkeeping that contradicts its content.** Failing to converge means the decorations take one row more or less than ideal — a small visual flaw. Bookkeeping that diverges from the content causes scrolling or truncation, which is irreversible (a row in scrollback can never be erased). Choose the lesser harm.

**Convergence normally takes one or two passes; failing on the third is rare.** This branch is not for the common case but for the boundary — an extremely narrow terminal where the status line's wrap count shifts with the number of pages. One extra condition buys turning an irreversible failure mode into a bounded cosmetic one.

## Verification

The loop was replayed with a `statusRowsOf` that oscillates strongly with `limit` to construct the counterexample:

| rows | Converged before | After three passes, are `limit` and `body` paired |
|---|---|---|
| 25 | no | **no** (`limit=20`, `body` taken at 21) |
| 22 | yes | yes |
| 20 | yes | yes |
| 18 | yes | yes |

After the fix, the `rows=25` case keeps the third pass's `limit=21`, pairing it with the `body` actually taken.

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
