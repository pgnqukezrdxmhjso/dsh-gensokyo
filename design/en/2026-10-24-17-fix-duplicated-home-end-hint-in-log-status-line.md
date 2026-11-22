# Fix the duplicated Home/End hint in the log view status line

## Direct cause

The user asked to "在查" (check again). This round I went screen by screen through parts I had not read line by line before: the log view status line, the pager status line, and the item annotations in each menu level.

In the log view's `statusLine` I found a **real display defect**: once content exceeds one screen, `Home/End 首尾` appears twice.

## Solution

In `logview.ts`'s `statusLine`, `FIRST_LAST` was pushed twice:

- line 319 (the `!running && !fits` branch) already pushed it together with the paging keys;
- line 327 then pushed `FIRST_LAST, QUIT` unconditionally.

The `FIRST_LAST` on line 327 is removed, leaving only `QUIT`. Measured output before and after:

| Scenario | Before | After |
|---|---|---|
| long log · top | `… 已到顶 · 空格/↓ 下一页 · Home/End 首尾 · Home/End 首尾 · q 退出` | `… 已到顶 · 空格/↓ 下一页 · Home/End 首尾 · q 退出` |
| long log · middle | `… b/↑ 上一页 · 空格/↓ 下一页 · Home/End 首尾 · Home/End 首尾 · q 退出` | `… b/↑ 上一页 · 空格/↓ 下一页 · Home/End 首尾 · q 退出` |
| fits one screen | `… Home/End 首尾 · q 退出` | `… q 退出` |
| running | unchanged | unchanged |

## Approach

**Both defects share one origin: the same edit.** The rule "hide Home/End when everything fits one screen" was added later. Back then `statusLine` ended with `parts.push(QUIT)` while `Home/End` was pushed on its own line. Adding the rule moved `FIRST_LAST` into the `!fits` branch but left the original push at the end, so long logs got both copies and short logs went back to showing it — exactly what the new rule was meant to prevent.

**`Home/End` does not belong in the status line when everything fits.** `Home/End` jumps to the first or last screen. When everything fits, pressing them changes nothing, and a key that does nothing should not appear in the hints — a judgement `pager.ts` already gets right (it emits the key along with the paging keys only when `total > 1`, and pushes only `QUIT` at the end). The log view should be isomorphic to it; the two status lines are the same kind of thing.

**The output was checked first because off-by-one problems escape reading.** Rather than editing straight away, I reproduced `statusLine`'s assembly in a temporary script and fed it six scenarios (long log at top/middle/bottom, fits one screen, no output, running) to print the actual strings — confirming the duplication really occurred and that afterwards all six were correct. Off-by-one problems of this kind are easy to miss by reading alone; the output has to be seen. Comparing against the corresponding implementation in `pager.ts` afterwards confirmed the log view site was a slip rather than intent.

**Two extra suspicions were cleared.** One was "the row range becomes `第 1-20/10 行` when everything fits" — that came from my test script fabricating `shown=20` with `total=10`; the real code passes `body.length`, which cannot exceed `total`. The other was whether `space.ts`, `profiles.ts`, `state.ts`, `environment.ts`, or `versions.ts` still held user-facing copy — only the `--root`/`--cwd` errors do, and they are already period-free.
