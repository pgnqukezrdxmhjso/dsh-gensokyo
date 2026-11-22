# 2026-10-05-4-fix-exiting-closed-the-terminal-window-and-switched-to-taking-over-the-screen

## Immediate Cause

The user reported that exiting the manager **closed the entire terminal window/tab**, taking the outer `pwsh` with it. It reproduced in both the VS Code integrated terminal and the legacy console (conhost), and also when launching through `pnpm run manager` instead of `mise run dshvm`.

The user then reported two more things: **residue was left on screen** after exiting, and **the manager did not start on the terminal's first line**.

## Solution

Dropped the terminal's alternate screen (`?1049h`/`?1049l`) in favour of "take over the screen, then erase only the rows the manager drew":

- `terminal.ts`: `enterFullScreen`/`leaveFullScreen` removed; added `takeOverScreen` (push the existing content into the scrollback, then start drawing from row 1), `cedeScreen` (hand the screen back and erase the owned area), `writeLines` (erase the previous content, then redraw from the area's first row), `clearLines`, `ownedAreaRows`, `listBudgetRows` and `wrappedRows`/`charWidth`.
- `pager.ts`: each screen now goes through `writeLines`, the `onExit` callback is gone, and wrapped-row counting reuses `terminal.ts`'s model.
- `main.ts`: `outsideFullScreen` removed; the menu calls `takeOverScreen` every round (idempotent); `outsideOwnedArea` pairs ceding and re-taking around a subprocess; every feature prompt goes through `writeLines`/`clearLines`; the menu trims its startup report to `listBudgetRows()`.
- `prompt.ts`: `listPageSize` subtracts `ownedAreaRows()` and `listBudgetRows` is exported, with the two sizing constants split apart.

## Approach

- The goal was to keep the manager's own text out of the user's terminal history without erasing the history that was already there, and without closing the window.

- **How it was located (the most time-consuming part, settled by measurement rather than reasoning).** The user ran eight experiments that eliminated the possibilities one cell at a time:

  | Experiment | Alternate screen | Library components | Own raw mode | Result |
  | --- | --- | --- | --- | --- |
  | Alternate screen sequence only | ✓ | — | — | fine |
  | Raw mode only | — | — | ✓ | fine |
  | Alternate screen + raw | ✓ | — | ✓ | fine |
  | Library components only | — | ✓ | — | fine |
  | Alternate screen + library | ✓ | ✓ | — | **window closed** |
  | Alternate screen + raw | ✓ | — | ✓ | **window closed** |
  | The real manager (bare node, bypassing tsx) | ✓ | ✓ | ✓ | **window closed** |

  **The alternate screen appears in every failing combination and in none of the passing ones**; it was also confirmed unrelated to tsx, unrelated to Ctrl+C (the "q 退出脚本" path contains no Ctrl+C and still closed the window), and unrelated to the terminal (both the VS Code integrated terminal and conhost reproduced). On that basis it was dropped.

- **No mechanism was invented.** The earlier explanation — "`signal-exit`'s `process.kill` hits the process group" — was wrong: `process.kill(process.pid, s)` only runs once a signal has already been received (re-sending it to itself so the process really dies), so a normal exit never reaches it and it cannot explain the q path. Being unable to name the mechanism, the measurement stands: the alternate screen is the only common factor, so it goes.

- **Why not go back to clearing with `2J`.** That was the earlier approach and the very cause of "the `echo` output was gone after exiting" and "release bodies stayed in the history": `2J` erases only the visible area, and what it erases never enters the scrollback — it vanishes — while output past one screen then scrolls into the scrollback normally and stays there forever.

- **The replacement is "erase only the rows I drew".** This is the same mechanism `@inquirer/core` already uses to redraw ( `screen-manager.js`'s `cursorDown(extraLines) + eraseLines(height)` ), and the library's components use it for their option lists, which the user's terminal was already measured to handle fine. So it is reused rather than reinvented. The upper bound of the erase is the owned row count, so it can never touch the user's history, and owned content always stays inside the screen without scrolling, so it never enters the scrollback.

- **The area's row count must be measured in wrapped rows, not text lines.** Chinese bodies and long links wrap; undercounting makes the area taller than recorded, the trailing newline pushes the cursor past the last row, and once the screen scrolls the area's top row enters the scrollback and can never be erased. `writeLines` does that measurement itself so no caller can get it wrong.

- **Going past the terminal height truncates rather than overflowing.** Extra rows scroll the screen, pushing the user's content into the scrollback, and the area's top row then cannot be erased cleanly either. Truncating merely draws fewer rows and never touches the user's content. This is what covers the terminal being resized smaller while running.

- **Erasing is abandoned when the area's top row has scrolled out of view.** Moving up then stops at the screen's first row, and erasing from there to the end cuts off only the lower half still on screen while the upper half (already in the scrollback) stays — neither clean nor safe, since it may damage the user's rows at the top. Abandoning the erase leaves the picture on screen and never touches the user's content.

- **The library's list size must subtract the owned area's height.** Components render below the area, and if the two together exceed the terminal the screen scrolls, at which point the area's top row enters the scrollback and can never be erased. This is the one invisible coupling in the change and the easiest thing to break when editing elsewhere, so it is spelled out in the comments on both `listPageSize` and `listBudgetRows`.

- **The menu trims its startup report to `listBudgetRows()`.** On a very short terminal, four report rows plus the list's fixed chrome overflow the screen. Showing fewer report rows is preferable to scrolling the whole screen: the report is constant information whose loss does not impede operation, while scrolling is irreversible.

- **`outsideOwnedArea` pairs "cede the screen" with "take it over again" around a subprocess.** Writing the pair in one place keeps every call site from having to remember to restore the full screen; the subprocess's output lands in an ordinary position and is pushed into the scrollback afterwards, staying in the terminal history — which the user needs in order to scroll back through a failed build, and precisely the reason the option "confine subprocesses to the alternate screen" was rejected earlier.

- **`restoreTerminal` now delegates to `cedeScreen`**: it erases the owned area and clears the "owning" state, attached to the module-level `finally` wrapping `main()`. That is the last step of "the manager leaves nothing behind in the terminal". The user's own content that the takeover pushed into the scrollback is left alone — it belongs to the user and must not be erased.

- **The cost of dropping the alternate screen.** It gave an unconditional guarantee (the terminal is fully restored on exit, down to the position of the user's visible content), which in-place redrawing cannot: when the screen is full, the user's visible content is pushed up into the scrollback (not lost, but moved). It was dropped because it closes the window on this user's terminal, not because the guarantee was insufficient.

- **Acceptance of the first implementation showed the direction was wrong, and two rounds of user feedback put it right.** The first implementation was designed around "preserve everything the user already had and draw below it". After testing, the user reported "it still left something behind" and "the manager is not on the terminal's first line". The terminal contents the user pasted were the decisive evidence:

  ```
  $ node --import tsx/esm src/main.ts     ← printed by pnpm, before the manager started
  正在获取上游 tag……                      ← printed by loadTags(), before the menu
  ```

  Both lines were emitted **before** the owned area existed, so the area could only start **below** them ("not on the first line"), and they always fell outside the erase range ("still left something behind"). What the user wants is "the manager takes over the whole screen and starts at row 1" — a full-screen program, not a block of appended output.

- **The replacement is "push into the scrollback first, then take over the screen".** `takeOverScreen` moves the cursor to the last row and then writes a full screen of newlines — each newline scrolls once, so every line that was on screen (pnpm's command line, `正在获取上游 tag……`, and the user's own `echo` output) lands in the scrollback without losing one, leaving nothing but blank rows; the cursor then returns home and everything the manager draws starts at row 1.
  - **Why not clear with `2J` instead**: clearing really does destroy what is visible at that moment, and it never entered the scrollback, so the user loses it outright — exactly the "the echo output was gone after exiting" they reported first. Scrolling first loses nothing; it only moves those lines into the scrollback.
  - Idempotent: it returns immediately when the screen is already owned. Otherwise the menu would push its own menu into the scrollback every round, manufacturing the very residue it exists to avoid.
  - `cedeScreen` pairs with it: the screen is handed back before a subprocess so its output prints normally, and it is re-taken immediately afterwards, pushing those logs into the scrollback where they **stay in the history** (the user can scroll back through a failed build) while the menu returns to row 1.

- **Two mistakes of mine, both where the probe's assumption was wrong rather than the user misreading.** First, the earlier screen model **never fed in pnpm's two lines or `正在获取`**, so it reported a false pass on "does the manager start at row 1" — it was testing a scenario that does not exist. Second, the model **did not implement `ESC[2K`** (erase entire line), which is exactly what the library's `eraseLines` uses to erase the rows it rendered (`ESC[2K` plus a cursor up), so "the library erased cleanly" was misjudged as residue and briefly produced the wrong conclusion that short terminals leave residue; after adding `K`, every height from 6 to 40 rows passed. **The lesson: a verdict flag must be read together with the actual screen contents; a single boolean does not tell the truth.**

- **One genuine height constraint**: `listPageSize` must subtract the owned area's rows and then one more row (every component render ends with a newline), with `listBudgetRows` letting a caller trim its own rows to the budget before drawing. This was already fixed right after the first implementation.

- **"How big the list should be" and "the bound that must never be overrun" are now two constants.** A single `MIN_PAGE_SIZE = 3` played both roles, which was the root of the defect above: as an **expectation** it is what the budget is derived from, and as a **lower bound** it overran the total height when space ran short. Now `USEFUL_PAGE_SIZE = 5` is used only by `listBudgetRows` to derive the budget, and `MIN_PAGE_SIZE = 1` is only the rendering floor.

- **On a short terminal the manager draws less of its own content rather than scrolling the whole screen.** When the budget is under one row the menu draws nothing at all (`writeLines([])` erases without writing), leaving the whole screen to the list — the list carries its own prompt, losing a startup line costs nothing, and scrolling is irreversible.

- **The code is not contorted for pathological heights.** Measured, the library component's own fixed chrome is 5 rows (message, one item, blank line, help line, scroll hint), so a terminal of 5 rows or fewer physically cannot hold the list. That is recorded in the comments as an unsupported height rather than gaining another layer of fallback logic.

## Verification

- **A minimal VT emulator** (feeding the real escape sequences the code emits into a screen model, **printing the actual screen contents frame by frame** alongside the verdict flag). It first seeds the real pre-entry screen — including pnpm's `$ node --import tsx/esm src/main.ts` and `正在获取上游 tag……` — then runs "take over → draw the startup report → open the list → select → go back → exit". Every height tried (6/8/10/11/12/14/24/40 rows) passed:
  - The screen is **blank** right after the takeover; the report starts at **row 1** and the list follows it.
  - After exit **nothing remains on screen**: pnpm's two lines, `正在获取上游 tag……` and the manager's own content are all gone.
  - Those lines **can be found in the scrollback** — not one is lost, the user just scrolls up.
  - The number of scrolls the takeover caused equals the terminal height, confirming the existing content was pushed away row by row rather than erased.
- **Exhaustive height check** (computing the hard constraint directly from the real functions): **no scroll at any height from 6 to 60 rows**; 5 rows and below cannot hold the component's own 5 rows of chrome and are recorded as unsupported.
- **Pager height check** (one process per height): peak row counts at 8/10/12/24/40 rows were 5/7/9/21/37 — **strictly below the terminal height in every case**.
- Driving the real `src/terminal.ts` and asserting each emitted escape sequence:
  - The first write emits no erase sequence; the second emits `ESC[1G ESC[2A ESC[J` (up two rows).
  - Wrapped-row counting: 11 CJK characters at 20 columns count as 2 rows, 40 ASCII cells as 2 rows, an empty line as 1 row.
  - **The wrapped count really drives the upshift**: replacing a 2-row CJK area emits `ESC[2A` (and not `ESC[1A`), while replacing it with a short ASCII line emits `ESC[1A` (and not `ESC[2A`).
  - Writing 50 rows on a 10-row terminal lands only 9 (one row of slack), and the area count is likewise 9.
  - After `clearLines` the count returns to zero and a second call emits nothing.
- Working alongside real library components: the area count is unchanged after a component renders (the library erases only its own rows), and redrawing lands exactly on the area's first row.
- **Four mistakes of mine** corrected while investigating — all probe defects rather than product problems, and the data above came only after fixing them:
  1. One probe used `?r=N` dynamic imports inside a loop, so `prompt.ts` internally referenced a different `terminal.ts` instance (`ownedAreaRows()` stuck at 0), computing too many items and producing uniformly false failures.
  2. Another reused a single stdin across many readline interfaces, so from the second iteration on the component never rendered and `rendered=0` made the verdict meaningless.
  3. The screen model **never fed in pnpm's two lines or `正在获取`**, so "does the manager start at row 1" was tested against a scenario that does not exist.
  4. The screen model **did not implement `ESC[2K`** (erase entire line), which is exactly what the library's `eraseLines` uses to erase the rows it rendered (`ESC[2K` plus a cursor up), so "the library erased cleanly" was misjudged as residue and briefly produced the wrong conclusion that short terminals leave residue.
  The lesson: **a verdict flag must be read together with the actual screen contents**; a single boolean does not tell the truth.
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 10 files, 90 rules, 0 warnings, 0 errors; `pnpm build` produced `dist/main.mjs` at 64.86 kB.
- Read back and checked: `terminal.ts` has no `enterFullScreen`/`leaveFullScreen`/`clearScreen`; `main.ts` has no `outsideFullScreen`; no `?1049` sequence remains anywhere; `pager.ts` has no `MIN_PAGE_ROWS`.

## Files Touched

- [src/terminal.ts](../../src/terminal.ts): alternate screen dropped in favour of taking over the screen and erasing only the manager's own rows
- [src/pager.ts](../../src/pager.ts): each screen written through `writeLines`
- [src/main.ts](../../src/main.ts): the menu takes over the screen every round; cede/re-take paired around subprocesses; the report is trimmed to its budget
- [src/prompt.ts](../../src/prompt.ts): list sizing subtracts the area height, `listBudgetRows` exported, the two sizing constants split apart
- Project state documents (Chinese and English): introduction, "Read a tag's release notes", "Shared interaction layer"
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the description of terminal history in the introduction
