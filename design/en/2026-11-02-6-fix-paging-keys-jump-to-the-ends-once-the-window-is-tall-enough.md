# Paging keys jump to the ends once the window is dragged tall enough

## Direct cause

The previous round added resize redraws, but only the list's height followed the window: which paging path to take was still fixed at the moment the list opened.

So this happened: a list that did not fit and needed paging, once the terminal was dragged tall enough to show it in one screen, still emitted a screen's worth of arrow keys on ←/→. With a screen's worth no smaller than the item count, that many presses goes exactly once around and lands back where it started — the key looks completely dead.

## Solution

`settle`'s third parameter changes from `paging?: Paging` to `pagingOf?: () => Paging`, evaluated on every key press inside `onKey`; `selectFrom` passes `pagingOf()`, which re-decides "does not fit" versus "fits" from the `listPageSize()` in force at that moment. The `askConfirm` call site becomes `() => ({ ends: [true, false] })`.

`pageSize` is folded into the same `pageSizeOf()`: both the `config` initialisation and `still()` call it, so the value has one source.

## Approach

**The decision must be "does it fit right now", not "did it fit on entry".** Those two differ after the window is dragged, and the two paths' preconditions are mutually exclusive: when the list does not fit, moving one screen relatively is correct (the step is smaller than the item count, so the landing position necessarily changes); when it does fit, moving one screen relatively is a full lap (the step is not smaller), and only jumping to an end means anything. Binding the choice to a single decision made on entry assumes the terminal size never changes — and the previous round had just acknowledged that it does.

**Passing a function needs no extra state.** `pagingOf` is pure: it reads `listPageSize()` and the item count, both available on the spot. Writing a module-level variable from `still()` instead would add a piece of state that must be kept in sync with the size, which is exactly the shape this bug came in.

**`pageSize` and the paging step must share a source.** They are the same value (items per screen) used for two things — how many rows to draw and how far a page moves. Folding both into `pageSizeOf()` means that if the formula ever changes, the two cannot drift apart.

**Three cases measured.** With a 40-item list: after dragging to `rows=80`, → lands on the last item (the back entry); → then ← returns to `item0`; without dragging, → lands on `item19` (a relative move of 19 items), so existing behaviour is unchanged.
