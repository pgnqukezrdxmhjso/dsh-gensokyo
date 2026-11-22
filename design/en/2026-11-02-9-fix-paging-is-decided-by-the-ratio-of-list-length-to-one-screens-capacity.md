# Paging is decided by the ratio of list length to one screen's capacity

## Direct cause

Measured by the user: when the list length and the terminal height are close, paging turned into selecting the previous item.

The mechanism came from the previous version deciding "does this page" as `selectable > step`, meaning "more selectable entries than one screen holds". When the list exceeds a screen by only one or two entries, that excess comes from the rows a frame rule occupies rather than from a genuine overflow, so paging relatively moves one or two items — and with `loop` it can wrap around and back off to a neighbouring item, which reads as "selecting the previous item".

Worked example: 21 business entries plus a frame rule, the back entry and another frame rule make 23 choices and 22 selectable; at `rows=23`, `pageSize=22`. The 22 selectable is slightly larger than the step of 21, so it decided to page, and ← emitted 21 `up` presses, wrapped from the first item around to the second-to-last and back one, landing on `e1`.

## Solution

A new constant `PAGE_SCROLL_RATIO = 1.5`; `pagingOf()` becomes:

```
selectable count ≥ items one screen holds × 1.5  →  emit arrow keys, one page
otherwise                                        →  jump to the first / last item
```

This is the criterion the user supplied, adopted as given. `pageStepOf()` and `selectableCount()` are unchanged.

## Approach

**The criterion has to compare length against capacity, not count how many items overflow.** "Does it fit" has only two states, and near the boundary a page's displacement is indistinguishable from moving one item. The ratio criterion puts that whole borderline range into "jump to an end", where ← clearly means the first item and → the last.

**1.5× is the threshold the user gave; I did not go looking for another.** It corresponds to "one press crosses at least half a screen"; below that magnitude the word "page" no longer describes what happens.

**Both paths remain necessary.** At 1.5× and above the step is necessarily smaller than the selectable count, so a relative page turn cannot land where it started; below 1.5× relative movement produces the wrap-around described above. The two paths cover the two ranges with no gap between them.

**Seven shapes measured**:

- Ratios from 1.03 to 1.05 (`rows`/items of 23/21, 26/24, 30/20, 37/36, 40/36): all jump to an end, ← reaching the first item and → the last.
- Ratio 1.95 (`rows=20`, 36 items): emits arrow keys, → lands on `e19`, the first item after one screen.
- Ratio 3.21 (`rows=20`, 60 items): emits arrow keys, → lands on `e19` and ← on `e42`.

## Additional benefit

`PAGE_SCROLL_RATIO` turns the trigger condition into a named constant at the top of the file, alongside `MIN_PAGE_SIZE` and `RESIZE_DEBOUNCE_MS`; adjusting the feel later is a one-line change.
