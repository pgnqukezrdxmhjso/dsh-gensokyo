# Resize callbacks move into closures and the rules become fixed-length

## Direct cause

Two things.

**One: unregistering one layer wipes the redraw callback of the layer below.** `watchResize` stored the callback in the instance field `onResize`, while interfaces nest: an older layer registers first, a newer layer registers after, and when the older layer exits it runs `onResize = undefined`, clearing the callback the newer layer just registered. The symptom was "after resizing the terminal and entering a submenu, that submenu no longer follows size changes."

**Two: the group heading rule did not line up with the divider rule.** The heading used `titleBar`, which fills the whole row, while the divider is a fixed 26 cells, leaving a gap of dozens of cells; and when filling the whole row, if the reported column count is still stale at the moment the window narrows, the row wraps into two lines.

## Solution

1. Both the callback and the timer in `watchResize` become local variables inside the closure instead of instance fields; the returned unregister function only clears its own copy.
2. New `LINE_WIDTH = 26`, `lineWidth()`, `lineOf()`, and `headingOf()`: every rule is `min(26, terminal width - 1)` cells, and a group heading's rule is padded to match the divider's length. The `FRAME_LINE` constant is removed.

## Reasoning

**The callback goes into a closure because "only one interface draws at a time" is already the caller's agreement and does not need a field to enforce it.** Storing it in a field looks like it expresses "keep only one", but it actually makes two layers share a single slot, so an exiting older layer cannot tell whether the slot currently holds its own callback. A closure makes each layer able to clear only its own copy: the agreement still holds, and breaking it becomes impossible.

**Subtracting one cell leaves room for the space the library adds.** `Separator` writes one more space before the item (` ${item.separator}`), so a rule exactly as wide as the terminal wraps.

**Fixed length 26 rather than proportional.** The heading originally filled the row via `titleBar`, landing dozens of cells off the fixed-length divider and failing to line up; and when filling the whole row, a stale column count at the moment the window narrows makes it wrap into two lines. A fixed rule with margin avoids both.

## Verification

| Check | Result |
|---|---|
| Register A, register B, unregister A, then emit `resize` | B is still called (before the change it received no call at all) |
| Right edges of the heading row and the divider | Aligned at widths 20 / 40 / 80 / 120, none wraps |
