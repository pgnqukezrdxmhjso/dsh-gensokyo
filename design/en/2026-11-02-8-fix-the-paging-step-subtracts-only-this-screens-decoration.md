# The paging step subtracts only this screen's decorative rows

## Direct cause

The previous record (same day, `2026-11-02-7`) changed the step to "`pageSize` minus the whole list's decorative rows" — the right direction, but it subtracted too much.

Measured by the user: 36 tags plus the trailing frame rule and back entry, `pageSize=36`, the screen shows 1–36, and paging should reach the 37th item (the back entry) but stopped at the 35th.

Those two frame rules sit at positions 37 and 39, **entirely off the current screen**, so subtracting them shortens the step for nothing.

## Solution

A new `pageStepOf(choices, pageSize)` counts decoration only among the **first `pageSize` choices** and subtracts that. `pagingOf()` calls it, while "is paging needed" still comes from `selectable > step`.

## Approach

**Paging moves relative to the current position, so only this screen's row count matters.** The step answers "how many more items until the first item of the next screen", and that is decided by how much this screen holds. Decoration that does not fit on this screen has nothing to do with that capacity.

**Subtracting the whole list makes the step systematically small, by however much decoration the tail holds.** Two trailing frame rules mean a flat 2 too few; dividers further in make it worse. The user's 36-item list was short by exactly 2 — "expected 37, got 35".

**"The first `pageSize` choices" approximates "the current screen" because the start position is item 1.** Paging starts from wherever the cursor is, and mid-list that approximation no longer matches the real screen. This is a known approximation: it only drifts when the decoration on the current screen differs from the first screen's, and a list usually holds one or two dividers, which bounds the error. Getting it exact would mean reproducing the library's paging and pointer logic (`usePointerPosition` in `use-pagination.js` derives the anchor from `pageSize`, `loop` and `active`) — exactly what this file has consistently refused to do, because reproducing a whole rendering pipeline for one page turn drifts silently. A possible one- or two-item difference when paging from mid-list in some lists is acceptable; every list being consistently short by N is not.

**Four shapes measured**, each landing on the item after the starting screen's last selectable entry:

- 36 tags plus the trailing frame rule (the user's case), `pageSize=36`, step 36 → the 37th item.
- 36 items plus a divider after the 10th, `pageSize=36`, step 35 → the 36th item.
- 20 items plus three dividers, `pageSize=24`, step 20 → the 21st item.
- 40 items plus the trailing frame rule, `pageSize=29`, step 29 → the 30th item.

Also verified: at `rows=37`, → lands on the back entry; → then ← returns to the first item; at `rows=20` the landing item is the 20th.

## Additional benefit

`selectableCount()` is now a reusable pure function on which both `pageStepOf()` and the "is paging needed" decision rest, so the two cannot diverge.
