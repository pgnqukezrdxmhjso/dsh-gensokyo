# 2026-10-05-10-fix-blank-row-below-the-list-and-feature-3-leaving-the-startup-report

## Direct Cause

The user reported two things:

1. "There is still a blank row at the bottom of the list" — after the previous round one blank row remained below the list.
2. On entering feature 3, the main menu's startup report **was still on screen above**: "基础文件夹：…／共 26 个 tag。／发现新版本：本地最高 0.1.7-rc.2，上游最新 dsh-v0.2.0-rc.2。这3还还在" (verbatim).

## Solution

- [prompt.ts](../../src/prompt.ts): `listPageSize` drops its extra `- 1`.
- [main.ts](../../src/main.ts): `runExisting` (feature 3) gains the `clearLines()` it was missing before opening its list.

## Approach

- **That row was something I over-deducted from recollection, and last round I changed a different quantity.** `listPageSize` had always contained its own `- 1`, commented as "every component render ends with a newline, putting the cursor on the row after its own screen". Last round I changed `LIST_CHROME_LINES` from 3 to 1, which removed **another** over-deduction; this `- 1` stayed.

- **The claim "a component render ends with a newline" does not hold, so I ran a decisive experiment instead of reasoning further.** Driving the library's own `select` with `pageSize` from 16 to 21 (20-row terminal, 29 items) and measuring, per setting, which row last had content and whether anything scrolled:

  | pageSize | Block height | Blank rows below | Scrolls |
  | --- | --- | --- | --- |
  | 17 | 18 | 2 | 0 |
  | 18 | 19 | **1** | 0 |
  | **19** | **20** | **0** | **0** |
  | 20 | 20 | 0 | **1** |
  | 21 | 20 | 0 | **2** |

  The component's whole block is **exactly `1 message row + pageSize`**, so `pageSize = 19` fills 20 rows without scrolling while 20 starts to scroll. **There is no extra newline** — the library's render ends with `.trimEnd()`, which removes the final empty line, so it does not end on a blank row either. That `- 1` was deducted for nothing.

- **Why measure first rather than adjust a constant again.** I had already changed this area wrongly once last round (`LIST_CHROME_LINES`) by reasoning, and the same file contains two "subtract one row from recollection" mistakes in a row; guessing again would likely just move the gap to the other side. **Instead the library itself was driven until it scrolled**, producing a table rather than a claim — and the table shows `19` is the only value that neither leaves a blank row nor scrolls, so no reasoning is left to do.

- **That is also why it had to be driven all the way to scrolling.** Looking only at "is there a blank row" would suggest bigger is better (`pageSize` of 20 and 21 also leave zero blank rows), and only the scroll count together with it locates the single correct setting between "one blank row" and "scrolls". **Scrolling is irreversible**, so asking for one row too many is far more dangerous than one too few.

- **Feature 3's three leftover rows came from it being the only one of the four features missing `clearLines()`.** The list renders **below** the owned area, and features 1, 2 and 4 all erase the owned area above before opening their list; only `runExisting` skipped that step, leaving the main menu's startup report above. It is not a newly introduced defect but a step absent from the start, because its list originally had nothing above it to leave behind — it only became visible once the startup report began being redrawn every round.

- **The root cause was confirmed with a control experiment, not just with "the fix works".** Seeing the three rows disappear after adding `clearLines()` could still mean I had broken something else along the way. So a deliberately un-cleared run was performed as a control: it reproduced the user's three rows on screen, verbatim. **The fix works and the unfixed code reproduces the same symptom exactly** — together those two pin the cause down.

## Additional Benefit

- Long lists show 1 more item per screen (the bottom row had been deducted for nothing).
- Feature 3's list now sits in the same place as the other three features' lists.

## Verification

- **Decisive experiment** (the library's `select` driven directly, 20-row terminal, 29 items): the block-height/blank-row/scrolls table for `pageSize` 16→21 above, with `19` the only setting that fills the screen without scrolling.
- **Blank row below the list** (VT screen reality): with a long list in 12/16/20/24/30-row terminals the **last row with content is row 12/16/20/24/30 respectively**, i.e. **0 blank rows below**, and 0 scrolls (previously 1 blank row in every case).
- **Short lists do not stretch**: a 3-item list in a 20-row terminal ends on the lower rule (row 7) with no padding; the confirm prompt occupies 3 rows.
- **Hard-constraint sweep** (8 terminal heights × 5 owned-area heights, 40 combinations): **0 scrolls in every case**, and the owned area's first row was never pushed off.
- **Feature 3 root cause confirmed**: in the control run the user's three rows are reproduced on screen verbatim; with `clearLines()` added they are gone while the version list, both frame rules and the absence of scrolling all remain.
- **18 of 18 regression checks passed**: long lists reach the last row at all five heights; short lists and the confirm prompt do not stretch; the reader's and the log's status lines are still on row 16; the four list-looping navigation checks (initial item / down twice / onto the back entry / wrap to the first item) and the two frame rules; `listBudgetRows()` matches the actually available height at 10/16/24 rows without scrolling.
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 0 warnings and 0 errors across 12 files and 90 rules; `pnpm build` succeeds.

## Files

- [src/prompt.ts](../../src/prompt.ts): `listPageSize` drops its extra `- 1`, with the measured data recorded in the comment
- [src/main.ts](../../src/main.ts): feature 3 calls `clearLines()` before opening its list
- The project state documents (one Chinese, one English): the shared interaction layer's list height, and "every feature must clear the screen first"
