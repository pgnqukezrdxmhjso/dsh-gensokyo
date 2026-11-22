# 2026-10-05-6-fix-blank-rows-in-lists-and-the-reader-and-frame-the-back-entry

## Direct Cause

The user reported three things:

1. The lists in feature 1 and feature 2 **looked inconsistent** — feature 1's "back" entry had a rule above it and feature 2's did not; they asked for the two to be unified and for the "back" entry to have a rule **both above and below**.
2. "The list height limit looks wrong, there are 3 blank rows below it."
3. "The release body reader also has 3 blank rows."

The user also noted that the log view has only "one blank row", and checking confirmed that **this one is correct behaviour** (that row is the slack `writeLines` needs for its trailing newline), so it needs no change.

## Solution

- [prompt.ts](../../src/prompt.ts): `LIST_CHROME_LINES` changes from 5 to 3; `BACK_FRAME` is added, and `selectFrom` now uniformly puts **one rule above and one below** the "back" entry; `askChoice` therefore no longer needs its `groups` parameter (and the `BOUNDARY_LABEL` export goes with it).
- [main.ts](../../src/main.ts): feature 1 no longer builds its own `groups` and takes the same path as every other list; its `askChoice` call and imports are updated.
- [pager.ts](../../src/pager.ts): `CHROME_LINES` changes from 4 to 2 (the old value contained both the title and one line of slack, while those are already carried by `reserved` and by the `- 1` in `limit`).

## Approach

- **The blank rows came from deducting the same thing twice (lists) or three times (the reader), not from a faulty height algorithm.** All three numbers line up with what the user saw:

  | | Formula | Actual occupancy | Blank rows |
  | --- | --- | --- | --- |
  | List | `rows − 1 − 5 − owned` | `rows − 3` | 3 |
  | Reader | `rows − 4 − reserved − 1` | `rows − 3` | 3 |
  | Log | `rows − 3 − 1` | `rows − 1` | 1 |

  All three match the user's observations exactly, which shows the quantity being computed is the same one — the problem was in the constants themselves.

- **`LIST_CHROME_LINES = 5` was written from a recollection of an older version.** In this version's `select` render function (`@inquirer/select`'s `index.js`) the render is "message 1 line + items + blank line 1 line + `description` + `errorMsg` + help line 1 line", where `description` and `errorMsg` are never passed by this tool and get filtered out by `.filter(Boolean)`, and **the older version's scroll-hint line does not exist**. That totals 3 lines. Overcounting by 2 means two fewer items per screen, and the leftover height simply sits there empty — exactly the "3 blank rows below it" the user described.

- **The reader's case was the same quantity computed twice.** The comment on `CHROME_LINES = 4` said it contained "title 1 line" and "one line of slack", while `pageThrough` added the title again as `reserved` and the `- 1` in `limit` was that slack again. Title and slack were each counted twice, making the body 3 lines short. After changing it to 2, every measured height occupies exactly `rows − 1` (leaving only the one row that must remain).

- **The frame rules are added by `prompt.ts`, not handed in by callers.** Feature 1 and feature 2 differed precisely because the rule was a caller-supplied parameter: feature 1 passed one and feature 2 did not. Every list ends with "back", so that structure is fixed, which makes the frame part of the list's own construction rather than an argument each caller has to remember. Adding it uniformly inside `selectFrom` left `askChoice`'s `groups` parameter with no purpose, so it was deleted — **one fewer parameter is one fewer place to forget or get wrong**.

- **The rule below the "back" entry is necessary, not symmetry for its own sake.** The back entry is the list's last row, and with only the upper rule it reads as a separated beginning rather than a bounded end; with both, the back area becomes a complete block, and the seam of the looping list falls between the two rules — **the upper one separates it from the entries, the lower one marks where the list ends**, one rule for each job.

- **The rules use `Separator` rather than an ordinary entry.** The library renders a `Separator` but neither lets the cursor rest on it nor select it (`isNavigable` returns false and the arrow keys' `do/while` skips it), so it occupies a line visually without taking part in navigation. Measured: continuing down from `gamma` stops on the back entry, continuing down again wraps to `alpha`, and the trailing rule **never traps the cursor**.

- **The log view's single blank row stays as it is.** The user reported it as only "one blank row", and checking confirmed it is the slack `writeLines` needs because every frame ends with a newline — without it, a full screen scrolls at that step and pushes the owned area into the scrollback where it can never be erased again. It is therefore **left unchanged** and is not a defect.

## Additional Benefit

- `askChoice` lost a parameter (`groups`), feature 1 and feature 2 now call it identically, and the `BOUNDARY_LABEL` export went with it — consistency is now guaranteed by structure rather than by every call site remembering to pass something.
- Both the list and the reader now fill the terminal height (each leaving the one row that must remain), where each previously wasted 3 rows.

## Verification

- **Measured list chrome**: at 12/20/30-row terminals the list rendered 11/19/29 lines, all equal to `rows − 1`, i.e. filling the screen with only the required row to spare.
- **Measured reader chrome**: at 10/12/16/24/40-row terminals it rendered 9/11/15/23/39 lines, **each exactly `rows − 1`**.
- **Measured the "back" frame rules** (inspecting the rendered output of all five lists): feature 1, feature 2 and the main menu each show **one rule above and one below** the back entry; the confirmation prompt (`askConfirm`) shows **no** rule (it has no back entry).
- **Measured looping navigation** (with the new non-selectable rule at the end): starts on the first item; down twice reaches `gamma`; down again rests on the back entry (**not trapped by the trailing rule**); down again wraps to the first item (**skipping the trailing rule**); up from the first item wraps to the back entry.
- **Measured a short terminal with a 60-item list** (8/10/14/20 rows): rendered line counts never exceeded `rows − 1` and never scrolled; the last line was always the key hint (never truncated away).
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 0 warnings and 0 errors across 11 files and 90 rules; `pnpm build` succeeds.

## Files

- [src/prompt.ts](../../src/prompt.ts): list chrome becomes 3 lines; the "back" entry is framed above and below uniformly; `askChoice` drops its `groups` parameter
- [src/main.ts](../../src/main.ts): feature 1 takes the unified path, dropping `groups` and `BOUNDARY_LABEL`
- [src/pager.ts](../../src/pager.ts): reader chrome becomes 2 lines
- The project state documents (one Chinese, one English): the shared interaction layer's list and reader sizing, and the looping-and-frame entries
