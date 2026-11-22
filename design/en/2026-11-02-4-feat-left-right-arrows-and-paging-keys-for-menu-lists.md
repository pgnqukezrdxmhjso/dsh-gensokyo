# Left/right arrows and paging keys for menu lists

## Direct cause

Menu lists only recognised ↑/↓; the left and right arrows did nothing meaningful. The request was to add paging: ←/PageUp up one page, →/PageDown down one page, with ↑/↓ keeping item-by-item movement.

While investigating, an existing defect surfaced: the library does not recognise `left`/`right`, so they fell into the letter-prefix search branch (`@inquirer/select/dist/index.js:127-140`), and an arrow key writes no character into the input line, leaving an empty search term, which matches the first item — so pressing left or right **bounced the cursor back to the top**. That is fixed here as well.

## Solution

Everything lives in the existing passive `keypress` listener of `settle()` in `prompt.ts`, which until now only handled `Ctrl+H`. Every list and every confirmation box therefore gets it automatically, with no per-level code.

Lists split by size, and neither path needs to know which item the cursor is on:

- **Does not fit on one screen**: the **received key object itself** is changed in place to `up`/`down`; the library's handler then sees the same object, takes the arrow-key branch, and moves one screen relative to the position it already tracks. The remaining presses are emitted as new objects.
- **Fits on one screen**: the component is aborted and rebuilt with the first or last item as its starting point (`abort(PAGE_REASON)`), drawn once.

The `Paging` type is a union of those two forms: `step` selects the first, `ends` the second. `settle` gains a generic parameter `S` for the starting item, and `create` is re-signed as `(signal, start)`.

## Approach

**The received key object must be mutated in place; emitting a fresh one is not equivalent.** This was measured, not reasoned: the first version emitted fresh objects, and `right`/`pagedown` all returned item 0 — no movement at all. The reason is that a fresh object does carry `up`/`down` as its name, but it triggers another dispatch round, and by the time it arrives the library has already made its arrow-key decision, so it falls into the letter-search branch (empty term, matching the first item). Mutating the same object made all six cases behave as intended: `right` once → item 5 (page size 5), `right` twice → item 10, `right` then `left` → back to 0, `left` from the top → item 25 (30 items minus 5, so looping holds), `down` twice → item 2 (item-by-item unaffected).

**The extra presses take one tick each.** A screen's worth of arrow keys cannot all be emitted in one tick: the library redraws on each one, and in a single tick it ends up processing only the last one's state. Measured, spreading them across ticks is what makes the landing position correct.

**Lists that fit on one screen cannot use the same trick.** A screen's worth is not smaller than the item count, so emitting that many wraps back to the start or overshoots — no movement. The only accurate targets there are the first and last items, so that path aborts and rebuilds with the target as its start. The library compares `item.value === config.default` to place the cursor (`@inquirer/select/dist/index.js:68-73`), and that route is already in use when returning to a parent level (`rememberedEntry` → `default` in `prompt.ts`).

**Paging and "back to the main menu" share `AbortPromptError` and are told apart by reason.** Both end the component through an `AbortController`, so they must be distinguished: one finishes the whole question and jumps away, the other asks again from a different starting item. The library copies `signal.reason` into `AbortPromptError.cause` (`@inquirer/core/dist/lib/errors.js:6`), so a `PAGE_REASON` symbol serves as the reason.

**No cursor index mirror.** A variant was considered that recorded the current position, computed a delta, and emitted that many keys. But the library exposes no position, a letter-prefix search or numeric jump would leave the mirror stale, and reproducing the library's cursor logic is exactly what `prompt.ts` already refused to do. Neither path here needs a position, so that route and its defect were both dropped.

**Text inputs take no paging keys.** `waitEnter` and `askText` use the library's `input`, where ←/→ move the text cursor; omitting the `paging` argument turns it off, the same reason `Ctrl+H` must be excluded from text inputs.

**Confirmation boxes count as lists.** They hold two items and fit on one screen, so ← selects "yes" and → selects "no", through the `ends` path.

## Additional benefit

The left and right arrows used to bounce the cursor back to the top; that defect no longer exists, because they are rewritten into arrow keys and take the normal branch.
