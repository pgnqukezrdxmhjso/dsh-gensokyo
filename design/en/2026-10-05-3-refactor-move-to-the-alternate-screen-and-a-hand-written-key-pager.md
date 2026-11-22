# 2026-10-05-3-refactor-move-to-the-alternate-screen-and-a-hand-written-key-pager

## Immediate Cause

The user reported that the terminal history was damaged after leaving the manager, in three specifics:

1. After typing a run of `echo` commands, running the manager and exiting, the `echo` output was gone.
2. After reading release notes, most of the first release page appeared in the terminal history.
3. The startup report ("基础文件夹: …", "共 26 个 tag。", "发现新版本: …") was left in the terminal history.

## Solution

- Added `terminal.ts`: terminal size and width helpers, `clearScreen`, `enterFullScreen`/`leaveFullScreen` and `restoreTerminal`. The menu path enters the alternate screen and every exit path leaves it.
- Added `pager.ts`: a key-driven paging reader that redraws each screen from the top, leaves with `q`/Esc, and ends the script on Ctrl+C.
- `prompt.ts` gave up the terminal capabilities and the old `printPaged`/`askNextPage`, keeping only the library components and Ctrl+C handling.
- `main.ts` gained `outsideFullScreen`: leave the alternate screen around a subprocess, then switch back.

## Approach

- The goal is for the manager's own output to stay out of the user's terminal history entirely, without sacrificing subprocess diagnostics.

- **All three symptoms share one root cause: clearing the visible area does not match where the erased content went.** Clearing with `2J` erases only the visible area, and what it erases **never enters the scrollback — it vanishes outright**; output past one screen, meanwhile, scrolls into the scrollback normally and stays there forever. So both ends were wrong at once: the `echo` output was still in the visible area at the menu's first clear and had never entered the scrollback, so it was lost; the first release page was pushed into the scrollback by the second, so it survived; the startup report was pushed there by the tag list and the body, likewise. This is not a matter of tuning — clearing repeatedly on one screen buffer while appending long output makes the two goals fight each other.

- **The alternate screen (`?1049h`) is the only way to satisfy both.** The manager draws on a separate screen buffer, and `?1049l` on exit restores the terminal exactly: command output from before is still there and not one character the manager drew enters the history. This is the option listed in the first implementation round and rejected at the time because "subprocess output could not be scrolled back to"; that cost is now handled separately by `outsideFullScreen` below.

- **Subprocess output goes to the normal screen.** The alternate screen usually has **no scrollback** (the scrollbar is disabled), so confining `pnpm install`, `pnpm run build` and the launched dsh to it would make a failed build impossible to scroll back through. `outsideFullScreen` switches screen buffers around the call, so those logs land on the normal screen and stay in the terminal history. The user first chose "subprocesses inside the alternate screen too" and changed to keeping them outside after learning that the alternate screen has no scrollback.

- **Every screen is redrawn from the top rather than appended.** Redrawing is possible on the alternate screen, which makes paging backwards possible — something appended output cannot do, since the previous screen has already been pushed out of view. The body is first split by wrapped rows into screens, then the current one is redrawn on demand.

- **Screens are still split by wrapped rows** rather than text lines, for the same reason as before: the body carries long links, and a 300-character line occupies 4 rows in an 80-column terminal, so counting lines alone would make one screen overflow.

- **Reading keys by hand is a necessary cost, so the teardown must be strict.** Every library component confirms with Enter, and pressing Enter for each screen while reading a long body is tedious, so `emitKeypressEvents` plus raw mode is the only option. This is the one place in the repository that manages input itself, and it must remove its listener, turn raw mode off and `pause()` the stream, or a library component taking over would inherit a broken input stream. **This was verified by measurement**: after reading keys this way and tearing down, library components still create, respond to arrow keys and confirm with Enter.

- **Ctrl+C inside the reader simply exits the program, with no special treatment.** The user asked for exactly that. The pager manages raw mode itself, so `\x03` never becomes a process signal and can only be handled here — unlike the two-press exit inside components, this is an inconsistency the user accepted.

- **Raw mode is reset by calling `setRawMode(false)` directly rather than testing `isRaw` first.** This was a real fragility found during review: the original `if (process.stdin.isRaw) setRawMode(false)` would skip the teardown when it read `false` while the terminal was in fact still raw, which is precisely what the backstop exists to prevent. Both `pager.ts` and `terminal.ts` were changed to reset unconditionally (a repeated call is a no-op). It surfaced because a probe's fake TTY did not implement `isRaw`, exposing that the test was redundant in the first place.

- **Capital `G` is distinguished by `shift`, not by letter case.** This was a real defect caught during review: the original test was `name === 'G'`, but measured, pressing Shift+g makes readline report `name='g', shift=true`, so `name` is never `'G'`. The consequence was that branch never fired at all, and because the lowercase `g` branch came first, **pressing Shift+g jumped to the first page**. The fix distinguishes first/last inside the `g` branch via `key.shift`. This could only be found by measuring key parsing — reading the code shows nothing about what `name` is set to, and the documentation already promised "g/G first/last", making it exactly the kind of error that goes silently wrong.

- **The tag fetch before startup stays outside the alternate screen.** It is not interaction, its output belongs in the history, and it may take seconds — showing progress beats facing a blank screen.

- **`restoreTerminal` gained "leave the alternate screen".** The library knows nothing about the alternate screen, and missing it would leave the terminal stuck there; it is attached to `main()`'s `finally`, so every exit path (including Ctrl+C and exceptions) restores it.

- **No empty interface such as `CtrlCGuard` was introduced.** The guard parameter passed to `create` was read by no caller, making it "an entity added without necessity", so it became a local of `settle`.

## Additional Benefits

- Release reading can now page backwards (`b`/↑/PgUp/`k`), which appended output could not do.
- Reading no longer costs an Enter press per screen.

## Verification

- Integration verification driving the real `src/pager.ts` and `src/terminal.ts` with a fake TTY feeding keys:
  - `?1049h`/`?1049l` are emitted as a pair, each only once across repeated calls.
  - Paging: 3 redraws after `↓`, 3 after two spaces, 2 after `g`, 1 after `q` alone; Enter does not page (2 redraws, i.e. the first frame plus one redraw for an ineffective key).
  - After `q`, the keypress listener count is 0 and rawMode is back to false.
  - Ctrl+C returns `interrupted`.
  - Without a TTY it degrades to printing the whole body once and reads no keys.
- Handing stdin back: after reading keys with `emitKeypressEvents` and raw mode and tearing down, the library's `select` still renders its first frame, responds to an arrow key and confirms with Enter.
- `pnpm typecheck` 0 errors; `npx oxlint packages/my/dsh-version-manager/src` 10 files, 90 rules, 0 warnings, 0 errors; `pnpm build` produced `dist/main.mjs` at 59.04 kB.
- Read back and checked: `prompt.ts` has no leftover definitions of `printPaged`/`clearScreen`/`restoreTerminal`/`askNextPage`; `main.ts` takes `clearScreen` and `restoreTerminal` from `terminal.ts`.

## Files Touched

- [src/terminal.ts](../../src/terminal.ts): new
- [src/pager.ts](../../src/pager.ts): new
- [src/prompt.ts](../../src/prompt.ts): terminal capabilities and `printPaged`/`askNextPage` removed; file header rewritten
- [src/main.ts](../../src/main.ts): `outsideFullScreen` added; the menu enters and leaves the alternate screen; feature 1 uses the pager
- Project state documents (Chinese and English): introduction, "Read a tag's release notes", "Shared interaction layer"
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the line about terminal history in the introduction
