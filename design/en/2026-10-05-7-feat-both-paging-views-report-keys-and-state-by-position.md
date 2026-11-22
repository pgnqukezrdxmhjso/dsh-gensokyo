# 2026-10-05-7-feat-both-paging-views-report-keys-and-state-by-position

## Direct Cause

The user reported two things:

1. "In the reader and the log view, when you reach the top it does not show that there is no page up and no top-of-file marker; at the bottom there is no next page and no bottom marker" — the bottom hint was a fixed string, so at either end it still listed a direction that does nothing; the user wanted **the dead direction no longer listed at the ends, with `已到顶`/`已到底` written out**.
2. "In the log view, when the subprocess has ended it no longer shows the following hint, but instead becomes done or error or the corresponding state" — after the subprocess ended it still said "following", while what the user actually needs to know is **whether the work succeeded**.

## Solution

- [pager.ts](../../src/pager.ts): the fixed `KEY_HINT` constant is deleted and replaced by `statusLine(index, total)`, which builds the bottom line from the current position.
- [logview.ts](../../src/logview.ts): the fixed `RUNNING_HINT`/`DONE_HINT` are deleted in favour of `statusLine(start, shown)`; a new `lastOutcome` records the most recent subprocess result, written in `settle` and read by the status line; a new `OUTCOME_LABEL` maps the three results to outcome words.

## Approach

- **The bottom line states what can be done from here, not a catalogue of keys.** A fixed string looks identical everywhere, so at the top it still listed "previous page", and pressing it did nothing, leaving the user to suspect a broken key or a hung program. It is now built by position: no back-paging listed on the first page, no forward-paging on the last.

- **Dropping the key is not enough; the reason has to be stated too.** Otherwise the user sees one fewer entry and reads it as something missing or broken. So a named marker (`已到顶`/`已到底`) is added at the ends, explaining in place why the entry is absent. The two must be done together: only the first half confuses, only the second half leaves the dead key listed.

- **When the whole body fits on one screen, even the markers are omitted.** In that case `start === 0` and `start + shown >= total` hold at once, so writing them yields "已到顶 · 已到底" side by side, which reads as self-contradictory (everything is visible, yet both ends are claimed). Both markers are left out then, because there is no "more to page through" to explain.

- **The log view's status line answers two questions at once: is it still running, and did it succeed.** While running it says `运行中` followed by the follow/paused state (following only matters when there is something to page through, and the user first needs to know it is still running); the moment the process ends it switches to the outcome. Continuing to show "following" after the end leaves the user's real question — did it succeed — unanswered.

- **The outcome has three values, not two.** `ok`/`failed`/`aborted` map to `已完成`/`出错`/`已中止`. Folding "the user aborted it" into "failed" would misreport it: that outcome was requested by the user, not a program failure (an existing convention in the subprocess settlement, reused here).

- **Empty output is handled separately.** When the subprocess prints nothing at all, `第 1-0/0 行` is both ugly and uninformative, so it becomes `（无输出）`; the end markers are omitted there too.

- **Only the two requested changes were made.** The first version also removed the blank line above the status line (to save a row) and was immediately reverted: the user did not ask for a layout change, and that line is an existing visual separator, so touching it would be an unnecessary connected change.

## Verification

- **Reader status line** (rendered output measured): first page reads `第 1/10 屏 · 已到顶 · 空格/↓ 下一页 · Home/End 首尾 · q 退出` (**without** previous-page); last page reads `第 10/10 屏 · 已到底 · b/↑ 上一页 · Home/End 首尾 · q 退出` (**without** next-page).
- **Log status line in all three end states** (measured): success `第 1-1/1 行 · 已完成 · Home/End 首尾 · q 退出`; failure `（无输出） · 出错 · …`; aborted `第 1-2/2 行 · 已中止 · …`. None of the three still shows "following" afterwards.
- **While running**: `第 1-1/1 行 · 运行中 · 跟随中 · 空格/↓ 翻页 · b/↑ 回翻 · Ctrl+C 中止` — contains `运行中` and the abort hint and **does not contain `q 退出`** (that path is deliberately closed while running).
- **The two end markers never appear together on a single screen**: confirmed for both the everything-fits case and the empty-output case, where only the outcome remains.
- **Regression** (11 of 11 passed): `q` does not exit while running, Ctrl+C aborts the subprocess while running, `q` exits only after the abort, ANSI escapes are stripped, content is visible, carriage-return refresh leaves only the final state, the tail is followed by default, the log fills the screen down to one row, `Home` jumps to the start, `End` returns to the end, and the reader fills the screen down to one row.
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 0 warnings and 0 errors across 11 files and 90 rules; `pnpm build` succeeds.

## Files

- [src/pager.ts](../../src/pager.ts): the bottom line is generated by position
- [src/logview.ts](../../src/logview.ts): the status line is generated by position and reports the subprocess outcome
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the log view's status line
- The project state documents (one Chinese, one English): the shared interaction layer's key line and the subprocess log view
