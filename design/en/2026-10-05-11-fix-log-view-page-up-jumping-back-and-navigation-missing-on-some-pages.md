# 2026-10-05-11-fix-log-view-page-up-jumping-back-and-navigation-missing-on-some-pages

## Direct Cause

The user reported two things, with the real log output attached:

1. "I was at around line 200, pressed End and went straight to over 3000; then pressing page-up took me straight back to the page before the spot around line 200."
2. "On some pages the navigation at the bottom just disappears."

The log the user pasted contains many very long lines (`native/landlock-run/... [WARN] Unsupported platform: ...`, `[WARN] There are cyclic workspace dependencies: D:\…`), which are the direct source of the wrapping.

## Solution

- `onKey` in [logview.ts](../../src/logview.ts): the paging origin `shownStart` and the step `step` are now evaluated **before `follow`/`topIndex` are changed**.
- `visibleFrom` in [logview.ts](../../src/logview.ts): now reports **occupied screen rows** as well; `render`'s padding and `onKey`'s step both use that row count.

## Approach

- **The two symptoms are two independent defects that happen to sit on the paging path, with entirely unrelated causes.** One is an evaluation-order error, the other a unit mix-up. Viewed together they invite the misdiagnosis of "the paging arithmetic is wrong", so they were located separately and fixed separately.

- **"Page-up jumps back" is an evaluation-order error.** The original code was:
  ```js
  follow = false                                    // change the state first
  topIndex = Math.max(currentStart() - step, 0)     // read the current frame second
  ```
  while `currentStart()` is implemented as `follow ? tail : Math.min(topIndex, tail)`. Setting `follow = false` first means that function **no longer returns the tail but the `topIndex` left over from last time** — exactly where the user had stopped thousands of lines earlier (his "the page before the spot around line 200"). The fix reads the origin **before** changing the state and uses it in the arithmetic: the paging origin and step should come from **the frame currently on screen**, not from the new state about to be written.

- **"Navigation disappears" is a unit mix-up, and it explains why only "some pages" are affected.** `visibleFrom` fills by **screen rows**, but `render` used `body.length` (**how many items came back**) to decide how many blank rows to pad with. Only on a page that **happens to contain a wrapped long line** is the item count smaller than the screen-row count, so the padding comes out too large, the total exceeds the limit, and `writeLines` truncates from the end — cutting off precisely the **status line** that sits last. Pages of all-short lines have no such discrepancy, so only some pages break, matching the user's description exactly.

- **Why these surfaced only now.** The wrapping itself and the "fill by screen rows" design are both pre-existing, not introduced here; they had not shown up because the user had not previously run a log with many very long lines (pnpm's workspace warnings are exactly that). The evaluation-order defect had always been there too, but only shows up after the sequence "scroll to somewhere early, jump to the end, then press page-up".

- **Verification was done by making it fail first, not by watching it pass.** Seeing it pass after the fix cannot distinguish "my change fixed it" from "this probe could never detect the problem in the first place". So both changes were **temporarily written back to the defective version** and the same probe re-run: the wrapping group gave "12 of 12 pages missing the status line" against "0 pages" after the fix, and the evaluation-order group could not even capture a status line and stepped back 0 rows. **A defect that can be reproduced is a fix that has been proven** — a lesson from the previous round, applied directly here.

- **The criterion is still the VT screen reality, not a slice of the render stream.** Slicing has misled me three times, and both defects here manifest as "something missing on screen", exactly the class slicing is worst at catching.

## Additional Benefit

- Wrapped long lines no longer make the status line vanish, so the log's workspace warnings can be read by paging.
- The page-up/page-down step now equals the screen rows actually occupied, so a full page scroll no longer produces the "step smaller than a screen, same passage appearing twice" ghosting.

## Verification

- **Defect reproduction** (both changes temporarily written back to the defective version, same probe): the wrapped-long-line scenario gave "**12 of 12** pages missing the status line"; after page-up no status line could be captured and 0 rows were stepped back.
- **After the fix** (same probe): the wrapped-long-line scenario gave "**0 of 12** pages missing the status line"; page-up steps back one screen normally.
- **The user's scenario reproduced** (3200 lines, a wrapped long line inserted every `i % 17`, 20-row terminal):
  ```
  scrolled to mid:  181-197      ← corresponds to "around line 200"
  after End:        3184-3200    ← jumped to over 3000
  page-up × 8:      3166 → 3148 → 3130 → 3112 → 3094 → 3076 → 3058 → 3040
                    (18 rows per step, exactly one screen, never back to mid)
  End again:        3184-3200    ← still the end
  ```
  with the status line present throughout and no scrolling.
- **The most extreme wrapping** (every line 280 characters, 16-row terminal): **0** of 15 pages missing the status line.
- **26 of 26 regression checks passed**: while running the running state is shown first, `q` does not exit while running, Ctrl+C aborts, the abort shows `已中止` and only then does `q` exit; ANSI stripped, content visible, carriage-return refresh leaves only the final state; the tail is followed by default, `Home` reaches the start and marks it, page-down advances exactly one screen, `End` returns to the end, page-up steps back exactly one screen, the status line is present throughout paging, and nothing scrolls throughout; short output and empty output (`（无输出）` plus `出错`) both put the status line on row 16; the list still reaches row 20; the reader's status line is on row 16; the owned area plus the list does not scroll and the owned area's first row is not pushed off.
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 0 warnings and 0 errors across 12 files and 90 rules; `pnpm build` succeeds.

## Files

- [src/logview.ts](../../src/logview.ts): `visibleFrom` reports occupied rows; `render` and `onKey` use rows; the paging origin is read before the state changes
- The project state documents (one Chinese, one English): two new entries under the subprocess log view
