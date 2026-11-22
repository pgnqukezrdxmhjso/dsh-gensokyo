# 2026-10-05-1-refactor-layered-screen-clearing-and-a-loop-inside-feature-1

## Immediate Cause

The user raised two problems:

1. After reading one tag's release notes, feature 1 dropped straight back to the main menu, so reading the next tag meant walking the whole main menu again.
2. The interface drifted further down the terminal the longer it ran: each new screen was written below whatever the previous one had left behind instead of starting at the terminal's first line.

## Solution

- Added `clearScreen()`, called when entering each round of the main menu, every feature list, and both levels of feature 1; it clears only the visible area (`2J`), not the scrollback (`3J`).
- Feature 1 became a loop between the tag list and the release view: choosing "back" after a release returns to the tag list, and only `q` returns to the main menu.
- The startup report (base folder, tag count, update-check result) is now returned by `loadTags()` and redrawn after each menu clear, instead of being printed once before entering the menu.
- `printPaged` now splits by wrapped rows and fills one screen with the terminal's height; every screen offers "continue to the next screen" and "q 返回 tag 列表", with the last screen offering only "back".
- Ctrl+C now takes two presses to exit: the first appends a warning to the message and rebuilds the component to ask again.
- Six empty-state branches changed from `await waitEnter(...); return true` to returning the interruption flag faithfully: a double Ctrl+C there should not return to the menu.

## Approach

- The goal is for every layer's content to start at the terminal's first line and for any screen to be leavable, rather than requiring the whole body to be read.

- **Clearing between two layers is the only safe moment for it.** The library creates one `ScreenManager` per component with `height` starting at 0 (inside the `prompt` closure in `create-prompt.js`), and it erases the lines it rendered according to `this.height`; clearing the screen while a component is already rendered would make its next repaint erase a stale number of lines and take someone else's lines with them. Measured, the teardown order is cleanups, then `screen.done()`, then `rl.close()` inside `create-prompt.js`'s `.finally`, and that `.finally` hangs off the promise and runs before the caller's `await` resumes — so clearing after an `await` finds no live `ScreenManager` on screen and cannot conflict with any component's bookkeeping.

- **Only the visible area is cleared.** `2J` rather than `3J`: what was on screen before stays in the scrollback and can be scrolled back to. That is what lets "one screen at a time" be appended output — erasing history would leave the user in feature 1 with no way to compare against the previous tag's notes.

- **Subprocess output is never cleared.** The `pnpm install`, `pnpm run build` and launched-dsh output is the only progress feedback, and clearing it would leave nothing to look at; `dsh web` is a long-running foreground interface besides. Clearing happens only at layer transitions, which avoids all of them.

- **Feature 1 returns to the tag list, not the main menu.** The tag list is this feature's entry point and whoever reads one release note usually wants the next one; going back to the main menu would mean walking the whole way again every time.

- **Screens are split by wrapped rows, not text lines.** Release bodies carry long links, and a 300-character line occupies 4 rows in an 80-column terminal; counting lines alone would make one screen overflow the terminal and push its top into the scrollback, defeating the requirement. The width test uses `codePointAt` rather than `charCodeAt`, because the latter splits anything outside the BMP into two surrogates at one cell each. The test itself is an approximation by ranges rather than the real East Asian Width property — Node offers no way to ask for a character's display width, and these ranges cover the bodies this tool actually meets.

- **Any screen can be left, without reading the whole body.** The last screen's question lists only "back", while every other screen offers both "continue to the next screen" and "back".

- **The question is a list rather than "press any key to continue".** "Any key" lands exactly in the keystroke-discarding window of the tick a component is created (the comment in `create-prompt.js` reads "silently discarded"), a cost this repository has already paid once; arrow keys plus Enter go through no character input and avoid it from the root.

- **Two-press Ctrl+C is possible inside `settle()` because the library has finished its teardown before throwing.** `create-prompt.js`'s `.finally` runs the cleanups, `screen.done()` and then `rl.close()`, so after catching the first press there is no live component on screen and stdin has left raw mode, making a fresh component the same clean path the menu walks every time it re-enters, with no input listener installed outside the library. The count is scoped to one question: choosing anything normally returns, so the next call starts at "first press" again and a stray press half an hour ago never arms the exit.

- **That this protection cannot be complete is a fact of the mechanism, not an implementation choice.** Once a subprocess such as `git clone`, `pnpm install`, `pnpm run build` or `dsh web` is running, the terminal delivers Ctrl+C to the whole process group, the child dies at once and the manager only sees a non-zero exit code; that cannot be caught and should not be. Between components there is also a gap of about one `setImmediate` tick where stdin is not in raw mode and Ctrl+C is a real signal, and this script deliberately registers no `process.on('SIGINT')` (registering one brings back "I pressed Ctrl+C and it still ran to completion"), so a press in that instant terminates through Node's default behaviour. A human cannot hit that window.

- **The empty-state interruption behaviour is an incidental consistency fix.** Those six branches read `await waitEnter(...); return true` and returned to the menu even on Ctrl+C, while `menuLoop` already stated that "a feature returning false means the user pressed Ctrl+C twice, and the script ends rather than returning to the menu". The two disagreed, so they now return the interruption flag faithfully.

- **The alternate screen (`?1049h`) was not adopted.** The user chose clearing only. The alternate screen would restore the terminal exactly on exit and keep history out of the scrollback, but it would swallow subprocess output with it and leave it unreachable after exit, whereas clearing keeps the scrollback and costs only the last screen remaining on the terminal after exit.

## Additional Benefits

- The startup report is redrawn with every menu round, so the "base folder" line no longer disappears after repeated navigation and there is no need to exit and re-enter to confirm which tree is being managed.
- With clearing in place every layer's message starts at the terminal's first line, so the menu heading no longer has to be smuggled into the component's message to avoid leftovers.

## Verification

- `pnpm typecheck` (`tsc --noEmit -p tsconfig.json`): 0 errors.
- `npx oxlint packages/my/dsh-version-manager/src`: 8 files, 90 rules, 0 warnings, 0 errors. The first run reported one `no-unnecessary-boolean-literal-compare` (`process.stdout.isTTY !== true`), which passed after being rewritten as `!process.stdout.isTTY`.
- `pnpm build`: `tsc --noEmit` passed, then tsdown produced `dist/main.mjs` (52.84 kB) and `dist/main.d.mts` (0.01 kB), 2 files totalling 52.85 kB. Re-run after the final comment edit, confirming both the type check and the build still pass.
- Read back and checked: no remaining references to `printBlank` or `PAGE_LINES` under `src`; the single `printPaged` call site passes `backLabel`.

## Files Touched

- [src/prompt.ts](../../src/prompt.ts): added `clearScreen`, `pageRows`, `wrappedRows`, `charWidth`, `askNextPage` and `warnMessage`; `settle` now takes two Ctrl+C presses and rebuilds the component; rewrote `printPaged`; removed `PAGE_LINES` and `printBlank`
- [src/main.ts](../../src/main.ts): `loadTags` returns the report lines; `showRelease` became a loop around `showReleaseOf`; every feature entry and each menu round clears the screen; six empty states return the interruption flag faithfully
- Project state documents (Chinese and English): introduction, "Read a tag's release notes", "Shared interaction layer"
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the release-notes and back-behaviour rows of the feature table
