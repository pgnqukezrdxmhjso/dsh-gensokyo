# Hide the first/last key hints when there is only one page

## Direct cause

The user reported: "阅读器和日志模式 只有一页的时候 首尾按键提示不需要" — the reader and the log view should not show the first/last key hint when there is only one page.

Both bottom status lines appended `Home/End 首尾` unconditionally, even when the content fit on a single screen and pressing those keys changed nothing.

## Solution

- `pager.ts`'s `statusLine`: `FIRST_LAST` moves from an unconditional append into the `total > 1` branch.
- `logview.ts`'s status line: `FIRST_LAST` moves into the `!fits` branch, the same place as the two direction keys.

## Approach

The test is not "one page should say fewer things" but "a key that does nothing must not appear in the hints". The two direction keys already followed that test: on a single page both are at their end, `keys.ts` replaces each with "已到顶"/"已到底", and because both ends hold simultaneously the two markers would contradict each other, so neither direction is written at all. `Home`/`End` are exactly the same kind of key — they jump to the first or last page, which changes nothing when there is only one. Since both direction keys were already dropped from that same line for being ineffective, keeping an equally ineffective `Home/End` only implies it still does something.

The two files phrase the test differently because their notion of "one page" genuinely differs: the reader computes a page count, so it tests `total > 1`; the log view has no fixed page count and its boundary is "the content fits on one screen" — `fits = start === 0 && start + shown >= total`, where top and bottom hold together. It must reuse `fits` rather than derive a separate "line count ≤ one screen height" condition: `fits` already accounts for a terminal shrunk mid-run and for content that overflows, and a second test would diverge from the direction keys' visibility at exactly those edges, producing the half-broken state where the direction keys are gone but the first/last hint remains.

`FIRST_LAST`'s position moves with it: it used to sit after `pageHints` and before `QUIT`, and now joins the same `push`, keeping the order "position → up → down → first/last → quit", so what the user sees is unchanged. In the log view, `running` already returns early before `FIRST_LAST` and shows only "Ctrl+C 中止", so moving `FIRST_LAST` into the `!fits` branch does not affect the running display.
