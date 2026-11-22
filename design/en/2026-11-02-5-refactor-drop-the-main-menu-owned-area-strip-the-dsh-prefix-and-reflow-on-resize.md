# Drop the main menu's owned area, strip the `dsh-` prefix from tags, and reflow all three views on terminal resize

## Direct cause

Three things:

1. The main menu drew two rows of its own at the top, "base folder: …" and "new version: …". They take screen height while the list renders below them, and once the two together exceed the terminal it scrolls — and scrolling puts the area's top row into the scrollback where it can never be erased. The request was to fold both into the prompt and drop that area entirely.
2. The tag list and the tag operation level's heading showed the full tag name, `dsh-v0.2.1-rc.5`. That `dsh-` comes with the upstream tag (`TAG_PREFIX` in `semver.ts`; it is exactly what the GitHub API returns), so displaying it hands the repository's naming convention to the user.
3. After dragging the terminal window to change its height, the list kept its old size until the view was left and re-entered. The first version wired up the listener and still did not grow — see "the spread copy" in the approach below.

## Solution

- A new `mainMenuTitle(baseRoot, update?)` builds `主菜单：选择实例或功能（<path>；<verdict>）`, keeping only the path when there is no verdict. `TagLoad`'s `report` field becomes `banner` (the passage inside the prompt's parentheses), and `menuLoop` no longer calls `writeLines` for startup information; it calls `clearLines()` each round to erase what the previous round left.
- New `updateNewerShort()` / `updateLatestShort()` write only the version numbers and an arrow, for use inside the prompt. Every version number in `loadTags()` now goes through `versionOfTag()` first.
- `tagList()` builds entry labels from `versionOfTag(tag)` (the `key` stays the full tag), and `manageTag()` passes the stripped version to the heading as well.
- New `Terminal.watchResize(redraw)` registers a size-change callback and returns its undo, with a 150 ms debounce inside. All three views hook into it: the list mutates its config's `pageSize` and emits a cancelling `down`/`up` pair, the reader moves pagination inside `render()` so it recomputes every time, and the log view simply calls `render()`.
- Removed what became dead with it: `MAIN_MENU_TITLE`, `baseRootLine`, `listBudgetRows`, `USEFUL_PAGE_SIZE`, `LIST_CHROME_LINES`.

## Approach

**Dropping the main menu's owned area removes a hard constraint rather than saving two rows.** Once the owned area and the list together exceed the terminal the screen scrolls, and scrolling is irreversible: the area's top row enters the scrollback and can never be erased again. With this level drawing no owned content at all, the list can safely take the whole screen, and that risk is gone at the main menu — which matters far more than saving two rows.

**The short form inside the prompt is about one thing having one name, not about fitting.** The full sentence ("local highest X, upstream latest Y") is meant to be read slowly; folded into parentheses, a long form in one place and a short one in another would read like two different things. So the short form is its own function, living beside the full sentence, each serving one location.

**`banner` and `directReport` are kept apart.** The `-r` direct-launch path still prints the full sentence, having no parentheses to put it in. Both read the same `checkUpdate` result and differ only in wording, so the two cannot disagree about the verdict.

**The tag list changes only what is displayed, never the identity.** An entry's `key` must be the full tag, because `git clone --branch` needs exactly that. So only the `label` is stripped and the `key` keeps its original value. The tag operation level's heading changed too: a full name in one place and a version number in another would read like two different things.

**One shared `watchResize` with exactly one callback.** Only one view draws at a time (list, reader or log view), so whoever is drawing registers. Keeping several callbacks would make a view that is no longer on screen redraw for no reason when the size changes.

**Debouncing is forced by measurement.** The probe recorded 95 `resize` events from a single drag of the window, the row count tracking all the way from 51 down to 18. Redrawing each time makes the screen flash repeatedly during the drag; waiting 150 ms keeps it still while the hand moves and reflows one frame once it stops. The timer is `unref()`ed so it never holds the process open.

**The list's only redraw entry point is "mutate the config and emit a cancelling arrow-key pair", and the object mutated must be the one the library actually holds.** The library exposes no redraw API, but it reads `pageSize` from the config object on every render (`select/dist/index.js:51`), so holding that object and mutating it in place is enough. The trigger pair was measured not to drift: 10 rounds each on the first item, the last item and a middle item left the landing position unchanged, and shrinking `pageSize` from 10 to 2 left the current item exactly where it was.

**The first version did nothing because it passed a `{...config}` spread copy.** The spread object is a snapshot taken at the moment it enters `select`, and every later render reads that one; mutating the original has no effect on it. Measured: with the spread copy, changing `pageSize` from 19 to 40 left the list at 19 entries (only the cancelling arrow pair moved it by one); with the same object passed through, `rows=80` renders 40 entries and `rows=30` renders 29. `default` (the paging start item) consequently also mutates a field on that same object instead of assembling a new one each round.

**The reader must re-paginate on every redraw.** Height decides how many lines fit per screen and width decides wrapping, so a change in either requires re-slicing. Pages used to be computed once on entry, and a shrunk window then let later pages overflow. When the page count changes the current page can fall out of range, so the redraw clamps it back to the last page; otherwise `pages[index]` is undefined and the screen goes blank for a frame.

**The log view needs no separate paging work.** `layout()` inside `render()` already recomputes from the current rows and columns, so being woken up is enough.

**Everything removed has a stated reason.** `MAIN_MENU_TITLE` is superseded by `mainMenuTitle`; `baseRootLine` was used only by the menu; `listBudgetRows`, `USEFUL_PAGE_SIZE` and `LIST_CHROME_LINES` existed to work out a budget before drawing an owned area, and once the main menu draws none there is no caller left.

## Additional benefit

Dragging the window is fixed along the way: the list, the reader and the log view all reflow now, where before only leaving and re-entering took effect.
