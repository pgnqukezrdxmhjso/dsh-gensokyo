# The paging step counts selectable entries instead of treating dividers as a slot

> The conclusion here is wrong: it subtracts the whole list's decorative rows, while only the decorative
> rows appearing on the current screen should come off. See the same-day correction in
> `2026-11-02-8-fix-the-paging-step-subtracts-only-this-screens-decoration.md`.

## Direct cause

Lists with a divider paged too far. The main menu is one: a divider separates the launchable entries from the three management entries, and the back entry carries a frame rule above and below.

The step took `pageSize`, which is **how many rows fit on one screen**, and that includes the rows the divider and frame rules occupy. But the library's arrow keys only land on selectable entries (`isNavigable` skips `Separator`; see `@inquirer/select`'s `select/dist/index.js:20-22`), so every decorative row silently eats one key press. The more decorative rows, the further it drifts.

## Solution

The step inside `pagingOf()` becomes `pageSize − decorative rows`:

- `selectable = selectableCount(choices)`: how many entries the cursor can land on.
- `separators = choices.length − selectable`: pure decoration (divider plus frame rules).
- Step = `pageSize − separators`, floored at 1.
- "Is paging needed at all" changes from `pageSize < choices.length` to `selectable > step`, counting only selectable entries too.

A new `selectableCount()` helper decides through the library's own `Separator.isSeparator`, sharing its criterion.

## Approach

**`pageSize` and the paging step are two different quantities.** The first is "how many rows to draw on a screen", the second "how many selectable entries one page covers". They are equal while no decorative rows exist, which is why using `pageSize` as the step went unnoticed; the moment a divider appears they diverge. A difference that holds only by coincidence must not be relied on.

**The criterion comes from `Separator.isSeparator`, not hand counting.** That is exactly what the library uses to decide which rows the cursor can stop on (`isNavigable`), so the step and the movement cannot end up on two different definitions. This tool's divider is `new Separator(FRAME_LINE)`, the same type the library recognises.

**"Is paging needed" must use the same criterion.** Judged by rows, a boundary case appears where paging is deemed necessary while the step already equals the selectable count: one press then goes exactly once around and nothing moves. With `selectable > step`, the decision and the step come from one subtraction.

**Four cases measured.** 40 items at `rows=30` (`pageSize=29`):

- With the two frame rules only: step 29−2=27, and → lands on `item27`.
- Adding one divider: step 29−3=26, and → lands on `item26`.
- → then ←: back to `item0`.
- ↓ twice: `item2`, so item-by-item movement is unaffected.
