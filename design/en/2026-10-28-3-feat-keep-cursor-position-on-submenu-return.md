# Keep the cursor position when returning from a submenu

## Immediate cause

Every menu layer created a fresh `select` component on entry without an initial selection, so the cursor always landed on the first item. Entering item 5 of instance management and pressing `q` to return jumped the cursor back to item 1; selecting the eighth version in version management and coming back meant scrolling all the way down again.

## Solution

`askChoice` in `prompt.ts` gains a `defaultIndex` parameter (zero-based) forwarded to the library's `default`; `controllers.ts` gains a `Cursor` type and two pure functions, `restoreCursor` and `rememberCursor`, and each of the eight menu layers holds one `Cursor`, restoring it before a redraw and recording it after a selection.

## Reasoning

**The cursor must remember which item, not just which position.** List contents change constantly: a version row's marks shift from "not built" to "ready", an instance row gains "pinned", and the proxy entry carries the current address. Filling by position alone puts the cursor on a different item as soon as one row disappears, so `Cursor` records both the identity and the index.

**Locate by identity while the item exists, fall back to the position only when it is gone.** When the user returns from a layer the item is usually still there — even if its marks changed, even if rows before it were removed and its position moved, the identity finds it. Only a genuinely missing item (a deleted version) falls back to the old position, where the cursor lands on a neighbouring item and one arrow key corrects it.

**Identity is what the item stands for, never how it is displayed.** Versions use their directory name, instances their name, profiles their name, and fixed action entries a function code (`toggle`, `default`, `deleteData`, and `build` shared by "Build" and "Rebuild"). Display text changes with state, so using it as identity means every redraw fails to find anything.

**Labels and identities form one paired array rather than two parallel arrays.** They started as separate `items` and `keys` arrays kept aligned by hand; one missing entry shifts every identity after it, and that mistake does not throw — it just parks the cursor on the neighbouring item. The first response was a length check that threw when the counts differed, **which was wrong**: a cursor one row off is a nuisance fixed with one arrow key, while throwing exits the whole manager and is far worse than the original problem. With `{ label, key }` pairs the two arrays come from one `map`, so their lengths are necessarily equal, no check is needed, and misalignment becomes impossible.

**`manageVersion` is covered too.** It does not return to its own layer after choosing "Build", but a failed build leaves the user in the log view, and pressing `q` there should bring the cursor back where it was.

**The library's `default` matches by `value`, not by index.** The source of `@inquirer/select` does `items.findIndex(item => item.value === config.default)` while `askChoice` assigns `index + 1` as each entry's `value`. The two differ by one, and mixing them parks the cursor exactly one item off. The conversion lives inside `askChoice`, which keeps the public parameter zero-based so callers never have to remember it.

## Additional benefit

The `MENU` constant in `menuLoop` is gone: the three management entries are written directly into the paired array, and `settingLabels()` became `settingEntries()`, which returns entries. That removes an indirection where the order came from an array while the branching was written as fixed numbers.
