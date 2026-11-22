# The list's pageSize becomes a row budget so narrowing the terminal stops hiding entries

## Direct cause

After narrowing the terminal, the menu shows fewer entries at the bottom than it should: unnarrowed, 8 entries plus 2 divider lines all fit, but at 55 columns the `Electron 镜像` entry wraps to 2 lines and `Q 退出脚本` disappears — even though the terminal is tall enough.

## Solution

1. `pageSizeOf` now returns a row budget directly: `terminal rows − message rows − owned-area rows`.
2. `pageStepOf` gains a `columns` parameter and moves from "slice by item count" to "accumulate rows": it adds up the rows each entry takes and stops once a screen is full, so the number of selectable entries inside that range is the step for one page.
3. New `choiceRows` computes how many rows a single entry or divider occupies at a given column count, following the library's render format; `pageStepOf` uses it.

## Reasoning

**The mistake was treating `pageSize` as an item count.** Inside the library's `usePagination` it is `const pageBuffer = Array.from({ length: pageSize })` — each entry is wrapped to the terminal width into several lines and poured into that fixed-length array, and any entry that does not fit is dropped whole. Passing an item count of 10 while the content occupies 11 rows leaves only 10 slots, so the last entry is squeezed out. A tall-enough terminal showing fewer entries is exactly that one-row difference.

**The intermediate attempt — accumulating rows to work out how many entries fit — was circular.** The resulting `count` (10 entries fit) was still handed to the library as an item count, but the library wants rows; 10 entries actually take 11 rows and overflow by one slot again. The conversion cannot work because a correct item count requires knowing which entry this screen starts at, and the start differs after paging, changing the row count — information only the library holds.

**Hand the row count to the library and let it fill.** The library's `usePointerPosition` already decides where to start filling a screen based on the current cursor position, so it can already fill rows; we only need to say how many rows this screen has.

**No extra minus one.** The component's total height is exactly `message rows + pageSize` (the render result ends with `.trimEnd()`, so there is no "every render ends with a newline"), and measurement confirms that on a 20-row terminal with a 1-row message, `pageSize = 19` fills it exactly without scrolling. An earlier version subtracted one more row from impression, which left a blank row under long lists.

## Verification

| Check | Result |
|---|---|
| 25-row terminal, 2-row message, 8 entries one of which wraps to 2 lines (11 rows total) | All 8 entries show both before and after narrowing; `Q 退出脚本` no longer disappears |
| Unnarrowed (78 columns, one line each) | Unchanged from before the fix; everything still shows |
| Extremely narrow, where the message itself wraps to 3 rows | The budget shrinks accordingly and does not scroll |
