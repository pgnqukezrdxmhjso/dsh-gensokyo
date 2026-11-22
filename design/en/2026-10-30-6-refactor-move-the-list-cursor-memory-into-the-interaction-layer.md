# Move the list cursor memory down into the interaction layer

## Direct cause

"Coming back from a child layer puts the cursor on the item it was on" was split out to every call site to maintain: the `Cursor` / `restoreCursor` / `rememberCursor` functions in `controllers.ts` were module-level, yet each menu layer still had to write four lines of boilerplate — create an empty memory, hand it to `askChoice` each round, write the selection back afterwards. Twelve loop lists copied it twelve times, and four more lists (the tag operation level, the desktop build menu, picking a built version, and picking a data source when creating an instance) had none of it at all, so those four always dropped the cursor back to the first item when returning from a child.

## Solution

Move the cursor memory down into `Prompt.askChoice`; call sites just hand over one memory object.

- `prompt.ts` exports `ListEntry` (`{ label, key }` plus whatever payload an entry carries), `Cursor` (identity plus index) and `listCursor(initialKey?)` (creates one).
- `askChoice` becomes `askChoice(message, entries, backLabel, framed, dividerAfter, cursor?)`; inside, it restores the cursor from the memory and writes the selected identity and index back into it.
- The return value changes from "one-based ordinal" to **the selected entry itself**; a generic type parameter carries any payload back untouched.
- An entry's `value` is the entry object itself, and the library's `default` is that same object; the two are compared with `===` (`select/dist/index.js:71`), so no index conversion is needed at all.
- `BACK` changes from the number `0` to a unique symbol: the return value is no longer a number, so "zero versus positive" can no longer separate "back" from a real entry.
- `controllers.ts` loses `Cursor`, `restoreCursor`, `rememberCursor`, `splitEntries` and `ProfileAction`; all 16 call sites dispatch on `key`, and any object they need comes from the entry's payload.
- The hardcoded index check `picked.value === 1` in `versionManagement` disappears with them (it had only just been corrected by hand when `VERSION_MENU` went from two items to one).

## Approach

**Whether a list remembers the cursor should not be the call site's decision.** The need behind it — "return to the parent at the item you left" — holds for every list; no layer is an exception. Leaving it optional means some call sites have it and some do not: four were missing it, and those four neither threw nor warned, they simply had no memory, and a single arrow press worked around it, which is why nobody noticed for so long. Once restoring and recording live inside `askChoice`, "forgetting to write it" cannot happen, because the call site has nothing left to write.

**The memory is still held by each layer's local variable, with no global table.** The requirement is explicitly "only coming back from a child has memory; this level itself has none". A process-wide `Map` keyed by `message` or anything else would break that: leaving Version management and entering it again would restore the old cursor, whereas today it starts fresh. A local variable gives exactly the required semantics — empty on first entry, so the list starts on the first item; populated only after a child returned; discarded with the stack frame on return, so the parent inherits nothing from the child. That also removes the need for any explicit clearing, since "the original item is gone, fall back to the previous index" already covers changed option lists.

**Returning the entry instead of an ordinal exists to eliminate index arithmetic.** Call sites used to write `versions[picked.value - VERSION_MENU.length - 1]`, `launchable[picked.value - 1]`, `plugins[picked.value - 1 - offset]`; each of those couples a position to three numbers — the visible ordinal, the count of fixed items, and an offset caused by an item appearing conditionally. Any change to one of them (adding or removing a fixed item, making an entry conditional) has to be mirrored in every such expression, and a missed one shows up as "I selected this item and it ran that one", silently. With the entry returned, branches switch on `key` and objects ride along on the entry, so there is no arithmetic left. That also removes a second class of latent defect besides the four lists with no memory, and so it was done in the same round rather than split.

**`BACK` became a symbol because the return value is no longer a number.** It used to be "zero means back, positive means which item", relying on the numeric range. Once entries are objects that convention has nothing to stand on; keeping a numeric sentinel would force a `typeof` test inside `settle`, which is more roundabout than a symbol. A symbol can never equal an entry object, so the check collapses to a single `===`.

**The payload rides on the entry rather than in a parallel array.** Same reason as pairing label with identity: two arrays rely on a human keeping them aligned, and one missing entry shifts everything after it without throwing. Riding on the same item, both come from one `map`, so misalignment has no room to occur.

## Additional benefit

The desktop build menu previously needed `as 'all' | 'app' | 'runtime' | 'electron'` to turn a string back into a union type; with entries carrying a `step` field and `key` serving only as identity, the assertion is gone and the type flows from the entry all the way into the executor.
