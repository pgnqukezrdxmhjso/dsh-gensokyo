# 2026-10-03-7-fix-list-truncated-by-a-fixed-cap-on-a-tall-terminal

## Direct cause

With the terminal pulled very tall, the list still showed only 16 items. The 27 entries (25 tags, 1 boundary line, 1 "back") plus 5 fixed lines need 32 lines, which any terminal of 40 rows or more could show in full, yet they were truncated.

## Solution

The page height's fixed cap is demoted to a fallback used only when the terminal height is unavailable. When the height is known it is the only limit: whatever fits is shown in full and only what does not fit scrolls. The old constant `LIST_PAGE_SIZE` is renamed `FALLBACK_PAGE_SIZE` to reflect that role.

## Reasoning

- The goal is a list that neither overflows a short window nor truncates content in a roomy one. The old form was `Math.min(itemCount, 16, terminalRows - 5)`, two limits minimised side by side, so the 16 applied at every height and showed up as "only 16 items even though they all fit" on a tall terminal.
- The number 16 came from the previous round's situation: the library's default of 7 lines per screen is fewer than the 10 tags listed by default, putting the boundary line outside the visible area, so the cap was raised to 16 to fit them. That round's list was fixed at 10 items, so 16 as a cap never bit; only this round, after feature 1 changed to listing all 25 tags at once, did 16 start truncating real content.
- The 16's only remaining valid use is therefore the single fact that the library's default is too small — that is, a **fallback**, needed only when the terminal height cannot be known. When the height is known it has no reason to take part in the minimum at all, because the terminal height is itself the direct answer to "how much fits on one screen".
- The unavailable case does occur: with output redirected, `process.stdout.rows` is `undefined` (measured), and something must stand in or `NaN` travels all the way into the library's `pageSize`.
- The fallback stays at 16 rather than the library's default of 7, because the boundary-line problem is independent of whether the height is known: 7 lines still cannot show the default 10 tags.
- The floor of 3 is unchanged: in a very short window `terminalRows - 5` can be 0 or negative, and a non-positive number would make the list unusable. That item is unrelated to this change and is pre-existing protection in the same function.

## Verification

- Computed values (27 entries): a terminal of 32 rows or more returns 27 (shown in full, occupying 32 lines); 27 rows returns 22, 24 rows 19, 20 rows 15, 16 rows 11, 12 rows 7 and 8 rows 3.
- Real rendering (driving the real component and counting visible entries): 80 rows shows 27 items, 40 rows 27, 32 rows 27, 27 rows 22, 24 rows 19, 16 rows 11 and 8 rows 3, with **the total rendered lines never exceeding the height** at any value and no overflow.
- Tall terminals no longer truncate: where the old code showed a fixed 16 items at 40 rows, it now shows all 27.
- Height unavailable (deleting `process.stdout.rows`): 27 entries returns 16, 10 returns 10 and 3 returns 3, with no `NaN`.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): `LIST_PAGE_SIZE` renamed to `FALLBACK_PAGE_SIZE`, `listPageSize` no longer applies a fixed cap when the height is known
- Project state docs (one Chinese, one English): the item-height algorithm description rewritten around the new primary/fallback relationship
