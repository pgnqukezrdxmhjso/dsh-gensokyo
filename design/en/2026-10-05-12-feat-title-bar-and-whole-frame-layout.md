# 2026-10-05-12-feat-title-bar-and-whole-frame-layout

## Direct Cause

The user reported: "Can the `克隆 v0.1.0-rc.7` at the top be made to feel like a title" — the log view's top line was plain text and did not read as a title.

## Solution

- [terminal.ts](../../src/terminal.ts): adds `titleBar`, rendering the title as a full-width rule, `── title ──────`.
- [logview.ts](../../src/logview.ts): adds `layout`, computing the **whole frame at once** — bar, body, padding, status line; both `render` and `onKey` use it.
- [pager.ts](../../src/pager.ts): the release reader uses `titleBar` too, so both paging views look alike.

## Approach

- **A title reads as a title by being framed into a separator band.** A bare line of text shares colour and indent with the body below, leaving the reader to guess from position alone; rules drawn out on both sides make it a section of its own. The rule fills the **terminal width** rather than a fixed length, since its job is separation and a half-drawn one looks unfinished; the width is re-read on every repaint, so widening the window mid-view extends it.

- **Width must accumulate by display width, not `String.length`.** In `── dsh-v0.2.0-rc.2 release： ──…` that `：` is one JS character occupying two cells, so counting length is off by one and the rule falls short. This paid off immediately during verification: my own probe asserted with `String.length`, got 99, and reported a false failure, when the display width was in fact exactly 100.

- **The layout has to be computed in one place, because the body budget and the status line's text depend on each other.** How many rows the body gets depends on **how many rows the bar and the status line each occupy after wrapping**, while the status line's text depends on which passage of the body is shown. Computing them separately produces mismatches like "reserve one row for the status line, then it wraps to two", after which the total exceeds the screen, `writeLines` truncates from the end, and the status line is what gets eaten. The fix iterates until it settles: a width change moves only a character or two per pass, so two or three passes suffice.

- **In a narrow terminal the status line itself wraps — something not previously realized.** The key-hint string is long (`已完成 · 第 1-1/1 行 · b/↑ 上一页 · 已到底 · Home/End 首尾 · q 退出`) and takes two rows at 40 columns. Reserving only one row made the total exceed the screen in narrow terminals and truncated the status line — the same class of problem as the "navigation disappears" reported last round, just triggered differently.

- **This round I again counted the same thing twice.** The first version deducted only the bar and not the status line's wrapping, so the status line vanished in a narrow terminal; the second deducted the bar's entire row count, but that one row **is already inside `CHROME_LINES`**, so it was over-deducted and the body came out a row short with the status line no longer reaching the bottom. Both were caught by measurement. The final version deducts only the **excess** — **"one baseline row each" and "the extra rows from wrapping" are two separate accounts, and each may be counted exactly once**.

## Additional Benefit

- The two paging views (release reader, log) now look alike in their titles.

## Verification

- **Title bar width** (`titleBar` as a pure function): `克隆 v0.1.0-rc.7` and `dsh-v0.2.0-rc.2 release：` **fill exactly** at 40/80/100/120 columns (checked by display width, including the full-width punctuation); an extremely narrow width (4 columns) neither errors nor drops the title text.
- **Measured on-screen reality** (VT screen model): the first row of both the log view and the release reader is `── title ──…` with width equal to the terminal width; the status line reaches the bottom; nothing scrolls.
- **Long title in a narrow terminal** (40 columns): a row-by-row dump confirms the bar wraps and the status line is still on screen, with no scrolling.
- **28 of 28 regression checks passed**, including the two fixed last round: with 3200 lines, wrapped long lines, pressing page-up repeatedly **steps back exactly one screen each time and never jumps to the old position**; and **every wrapped-line page keeps its status line**. Also covered: the running state is shown first while running, `q` does nothing, Ctrl+C aborts, the abort shows `已中止` and only then does `q` exit; empty output shows `（无输出）` plus `出错`; ANSI stripped and carriage-return refresh leaves only the final state; the bar fills and the status line reaches the bottom at 60/100/140 columns; the list still reaches row 20; the owned area plus the list does not scroll and its first row is not pushed off.
- **One mistake of mine corrected during the investigation**: a probe asserted the title bar's width with `String.length`, got 99 and reported a false failure; the display width was 100 — the code under test was right and the probe was wrong.
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 0 warnings and 0 errors across 12 files and 90 rules; `pnpm build` succeeds.

## Files

- [src/terminal.ts](../../src/terminal.ts): adds `titleBar`
- [src/logview.ts](../../src/logview.ts): adds `layout`, computing the whole frame at once; `render` and `onKey` use it
- [src/pager.ts](../../src/pager.ts): the title goes through `titleBar`
- The project state documents (one Chinese, one English): two new entries in the shared interaction layer for the title bar and the whole-frame layout
