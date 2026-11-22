# 2026-10-05-8-feat-remove-blank-lines-and-pin-the-bottom-hint-and-key-order

## Direct Cause

The user reported six things:

1. "Both modes and the list still have a blank line" — the list, the release reader and the log view each had one extra blank line.
2. "The main menu's quit should not have a rule" — the main menu's "quit script" entry should not be framed above and below.
3. "Can the bottom hint in both modes be pinned to the very bottom so it does not move when there is less content" — the reader's and the log's bottom hint drifted up and down with the amount of body text.
4. "Paging hints should be up first then down, and the top/bottom marker should replace the corresponding page-up/page-down text in place, rather than both being shown at the front" — the key order should be up then down, and at either end the marker should **take that direction's place**, not have both markers piled at the front.
5. "In the log view the running state should be shown before the line position" — `运行中`/the outcome should come before the position.
6. The list/confirm blank lines (the same as item 1).

## Solution

- [prompt.ts](../../src/prompt.ts): the library's help line is blanked (`theme.style.keysHelpTip: () => ''`), so the blank line the library inserts unconditionally is carried away by the `.trimEnd()` at the end of the render; the key hints therefore move into each message. `askChoice` gains a `framed` parameter, with the main menu passing `false` to drop the rules.
- [pager.ts](../../src/pager.ts): `CHROME_LINES` goes from 2 to 1 (the previous 2 included a separator blank line, now a separator that occupies no line); `statusLine` becomes "position → page-up/`已到顶` → page-down/`已到底` → the rest"; `render` pads the body out to a full screen with blank lines so the status line lands on the last row.
- [logview.ts](../../src/logview.ts): `CHROME_LINES` goes from 3 to 2 (dropping the separator blank line); `statusLine` moves the running state/outcome ahead of the position and switches to up-then-down with in-place replacement; `render` likewise pads to a full screen.
- [main.ts](../../src/main.ts): five `askChoice` calls and one `askConfirm` gain key hints in their messages; the main menu passes `framed = false`.

## Approach

- **The list's blank line cannot be deleted on its own; the help line has to go with it.** In the library's render function the third item of `[message, items, ' ', helpLine]` is an **unconditionally** hardcoded blank line, while the `.trimEnd()` at the end only removes it when the last item is empty — so "keep the blank line" and "keep the help line" are bound together in the library's implementation. The only workable route is to make the help line itself empty, which lets `trimEnd` carry the blank line away. The cost is losing the library's own `↑↓ navigate • ⏎ select`, so the key hints move into each message (this tool's keys are fewer and more fixed than the library's), leaving no net loss of information.

- **The three blank lines have different causes, so each is handled on its own terms.** The list's comes from the library's hardcoding (only the workaround above applies); the reader's and the log's are drawn by this tool, and that blank line was a separator I had added myself, so it simply comes out, one line each. Establishing the source before acting is safer than uniformly "drawing one line fewer" — that accounting comes back elsewhere as overflow.

- **Pinning the bottom hint is done by padding, not by drawing fewer lines.** If the status line's position drifts with the amount of body text, the user has to find it again on every page; pinned, its position becomes a dependable cue. Padding makes the body area look shorter, but how much body there is can be seen at a glance, whereas a hint that cannot be found is a real nuisance.

- **The keys are ordered up then down, with the marker replacing that direction in place at either end.** That way one position always expresses one thing: the second position answers "can I page up", the third answers "can I page down". A glance tells the user which end they have reached. Piling both markers at the front means reading the whole line to learn which direction is dead, and the position itself stops carrying meaning — exactly what the user pointed out.

- **The main menu having no rules is its only difference from the other lists.** Every other list has two sections, "entries → back", and the rules separate them; the main menu has only entries plus "quit", forming one screen with no other sections above or below, so a rule there is pure surplus. That difference therefore became a parameter of `askChoice` rather than a second function written for the main menu.

- **The running state is placed before the position.** The user first needs to know whether it is still running, and only then where they have scrolled; putting `运行中`/the outcome last hides the most important information in the least scannable spot.

## Additional Benefit

- The list and the confirm prompt each lost a line, and the reader and the log each lost a line, making all four interfaces more compact.
- The messages now carry their own key hints instead of relying on the library's help line, so changes to the library's help text no longer affect this tool's interface.

## Verification

- **All six requirements measured one by one** (21 assertions, all passing):
  - List: no extra blank line after the back entry; no leftover library help line; the rule immediately follows the entries.
  - Main menu: no rules at all; the quit entry is still there.
  - Reader: up before down; on the first page `已到顶` replaces page-up while page-down remains; on the last page `已到底` replaces page-down while page-up remains; with the first page, the last page, and a body of only one line, the status line **lands on line 15 in all three cases** (terminal of 16 rows, i.e. `rows − 1`).
  - Log: the running state precedes the position; no blank line (the status line is on the last row); `q 退出` is not listed while running; still no blank line after an abort; the outcome comes first.
  - Confirm prompt: no blank line; no leftover help line.
- **Regression** (16 of 16 passed): `q` does not exit while running, Ctrl+C aborts the subprocess while running, `q` exits only after the abort, ANSI escapes are stripped, carriage-return refresh leaves only the final state, content is visible, the tail is followed by default, the log status line is on line 19, `Home` jumps to the start and marks it, `End` returns to the end and marks it, the four list-looping navigation checks (initial item / down twice / onto the back entry / wrap to the first item), the two frame rules are still present, and the reader status line is on line 19.
- **One mistake of mine corrected along the way**: the first probe split frames on `ESC[2K`, while `writeLines` emits `ESC[1G + ESC[{n}A + ESC[J`, so 11 assertions failed falsely — the actual on-screen content was correct. Using the right erase sequence, all passed. **The two sequence families differ, and a probe must split on the one the code under test really emits.**
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 0 warnings and 0 errors across 11 files and 90 rules; `pnpm build` succeeds.

## Files

- [src/prompt.ts](../../src/prompt.ts): blank the library help line to drop its blank line; `askChoice` gains `framed`
- [src/pager.ts](../../src/pager.ts): drop the separator blank line; status line becomes up-then-down with in-place replacement; padding pins the position
- [src/logview.ts](../../src/logview.ts): drop the separator blank line; running state moves ahead of the position; in-place replacement; padding pins the position
- [src/main.ts](../../src/main.ts): key hints added to every message; the main menu is unframed
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the bottom hint's pinned position
- The project state documents (one Chinese, one English): the shared interaction layer and the subprocess log view
