# 2026-10-05-9-fix-fix-the-list-blank-lines-introduced-last-round-and-let-the-paging-views-fill-the-screen

## Direct Cause

The user reported three things:

1. "The list has even more blank lines" — after the previous round the list left **more** blank rows below it than before.
2. "Both modes still have a blank line" — one blank row still sits below the bottom hint of the reader and the log view.
3. "Unify what paging is called" — the same action had different names in different views (the reader said `上一页`/`下一页`, the log said `往回`/`往下`).

## Solution

- [prompt.ts](../../src/prompt.ts): `LIST_CHROME_LINES` goes from 3 to **1**.
- [terminal.ts](../../src/terminal.ts): `writeLines` **omits the last row's newline** when the area fills the screen exactly and records `cursorOnLastRow`; `eraseOwned` derives its upward move from it; the out-of-bounds test changes from `>=` to `>`.
- [pager.ts](../../src/pager.ts), [logview.ts](../../src/logview.ts): the `- 1` in `limit` is removed (that accounting is settled in `writeLines` now); both take their key wording from the shared module.
- [keys.ts](../../src/keys.ts) (new): the key wording for both paging views and the "marker replaces that direction in place" rule.

## Approach

- **The extra blank lines on the list came from my forgetting to lower the constant when I blanked the help line last round.** I judged that "the help line's content is empty but the line itself remains, so it still occupies 1 line" — **and that judgement was wrong**: the library's render array is `[message, items, ' ', helpLine]`, followed by `.filter(Boolean)` and then `.trimEnd()`. Blanking the help line makes `filter` **drop it entirely**, and the remaining `' '` sits at the end of the array so `trimEnd` carries it off too, leaving the component with the **message line alone**. The constant still said 3, so each screen was two items short with two blank rows below — and worse than merely being blank, the list's **content was truncated as well**. That is why the user said "even more blank lines" rather than "still a blank line": I had over-deducted by two rows, making the gap larger than before the change.

- **The blank line in both modes comes from how `writeLines` ends, not from the padding logic.** Last round I padded the body out to a full screen and pinned the status line to the last row, and that step was right; but `writeLines` writes `${line}\n` every time, and that final newline pushes the cursor to the row **below** the terminal's last row, adding one more blank row to the screen. **"Pinned to the last row" and "always ends with a newline" contradict each other**, and fixing only one of them leaves the bug in place.

- **The fix is to decide the last row's newline by whether the area fills the screen.** When it does, the last row is already on the terminal's final row and another newline would scroll, so it is omitted — the cursor stays on the last row and no blank row appears. When it does not, the newline is written as before, leaving the cursor at the start of the row below the area, which is exactly where a library component taking over begins drawing (that path must be preserved, or the list would be drawn on top of the manager's own text).

- **Omitting the newline forces the erase's upward move to change — a coupling that did not exist last round.** With the newline the cursor is below the area and must move up by `ownedRows`; without it the cursor is already on the last row, so moving up by `ownedRows` **overshoots by one row and erases outside the area** — rows near the top of the screen that should never be touched. The ending style is therefore recorded in `cursorOnLastRow` and read by `eraseOwned`. **Adding a piece of state means closing it out everywhere it has an effect**, and this was the only genuinely delicate part of this change.

- **`eraseOwned`'s out-of-bounds test used to be `>=`, and changing `limit` made it misfire.** The guard's intent is "the area's top row has scrolled off screen, so abandon the erase", while an area **exactly** as tall as the screen has its top row as the visible row 1, and erasing it is both correct and clean. `>=` treats the normal "fills the screen" case as out of bounds and skips the erase entirely, leaving the old frame and drawing the new one on top — measured as two frames' text spliced together on row 1 (`运行中 … Ctrl+C 中止日志标题`). Changing it to `>` abandons the erase only when the area is taller than the screen (the terminal was shrunk between two writes).

- **Unifying the wording means one source, not two copies kept in step.** The two views have identical keys, and separate literals inevitably drift — they had in fact drifted (one saying `上一页`, the other `往回`). Gathering them into `keys.ts` makes changing one change both, so **the wording can no longer diverge**, which is more reliable than "remember to change both". The "marker replaces that direction in place" rule went in with them, since it is the same semantics.

## Additional Benefit

- The reader and the log now genuinely fill the screen (each previously left a row blank at the bottom), fitting one more body line per screen.
- The list shows 2 more items per screen.

## Verification

- **Switched to a VT screen model**, dumping the actual content of each screen row instead of slicing the erase sequences — slicing had misled me three times (erase sequences from different families, the probe itself writing characters into the terminal, a sample landing on a frame that had already scrolled away). The screen model itself was corrected first (`\n` equivalent to CRLF, wide characters taking two cells, full CSI A/B/C/D/G/H/J/K plus `ESC 7`/`ESC 8`), and then used as the criterion.
- **On-screen reality** (16-row terminal): reader with long body, reader with short body, log with long output, log with short output — **the status line lands on row 16 in every case**, and **row 17 does not exist**. In a 20-row terminal the list occupies 7 rows, its last row being the lower rule with no blank row after it.
- **25 of 25 cross-height checks passed**: reader at 10/12/16/24/40 rows, reader with short body at 10/16/24 rows, log at 10/16/24 rows — **every one has "status line on the last row" and "screen did not scroll"**; the list's last row is the rule and it did not scroll.
- **30 of 30 regression checks passed**: a component taking over when the owned area occupies only a few rows (the list appears, both frame rules present, the back entry present, the owned area still at the top, no scrolling); after capping by `listBudgetRows()` none of 10/16/24 rows scrolls and the owned area's first row is not pushed off; the log's `q` does not exit while running, Ctrl+C aborts the subprocess, `q` exits only after the abort, the abort shows `已中止`; ANSI stripped, content visible, carriage-return refresh leaves only the final state; the tail is followed by default, `Home` marks the top, `End` marks the bottom; the four list-looping navigation checks and the two frame rules; the list does not scroll at 6/8/10 rows.
- **Two mistakes of mine corrected during the investigation** (neither a product defect, both probes setting up impossible scenarios): one asserted "the frame rules remain when a component takes over after the screen is filled" — when it is filled the budget compresses the list to one item, which is the **correct** result of the hard constraint that the owned area plus the component must not exceed the screen; the other asserted the wrong row number for the list. Both were rewritten as scenarios the product actually reaches and then passed.
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 0 warnings and 0 errors across 12 files and 90 rules; `pnpm build` succeeds.

## Files

- [src/terminal.ts](../../src/terminal.ts): `writeLines` omits the last newline by need and records the cursor position; `eraseOwned` moves up accordingly and tests `>` for out of bounds
- [src/keys.ts](../../src/keys.ts): new; the key wording shared by both paging views and the in-place replacement rule
- [src/prompt.ts](../../src/prompt.ts): `LIST_CHROME_LINES` becomes 1
- [src/pager.ts](../../src/pager.ts): the `- 1` in `limit` is removed; shared wording
- [src/logview.ts](../../src/logview.ts): the `- 1` in `limit` is removed; shared wording
- The project state documents (one Chinese, one English): the shared interaction layer and the subprocess log view
