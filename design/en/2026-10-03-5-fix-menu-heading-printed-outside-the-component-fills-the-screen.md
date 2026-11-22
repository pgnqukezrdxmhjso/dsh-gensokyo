# 2026-10-03-5-fix-menu-heading-printed-outside-the-component-fills-the-screen

## Direct cause

After entering and leaving the features repeatedly, the user's screen had accumulated six "主菜单：" lines, each pair separated by a blank line, while only one copy of the menu itself was on screen.

## Solution

The menu heading moves out of `console.log('主菜单：')` and into the component's message as `? 主菜单：选择功能`; the `printBlank()` calls at feature entry points and the one after cloning are removed; a single blank line is printed once before the menu loop.

## Reasoning

**Conclusion: `clearPromptOnDone` erases only the lines the component itself rendered; lines printed outside the component stay on screen forever.**

**Only the heading accumulated, not the menu.** `done()` in `screen-manager.js` erases by `this.height`, and that height records how tall the component's own last render was. The menu is rendered by the component, so it is wiped clean every time it finishes; "主菜单：" is printed by `console.log` outside the component and is not part of that height, so not one of its lines is erased.

**It accumulated in pairs.** Each turn of the main loop had three prints outside the component: `printBlank()` at the top of the loop, `console.log('主菜单：')` right after it, and a `printBlank()` once a feature was entered. The first two run before the feature and run again when the loop comes back, so every entry and exit left behind one heading line plus one blank line. Six pairs means six entries.

**The heading moved into the message rather than being erased by the script itself.** The script cannot know how many lines the component will render, so positioning the cursor itself would mean reimplementing the library's screen management, and any miscount would misalign the display. Handing the heading to the component puts it inside `this.height`, leaving erasure to the library and the script with nothing to track.

**The blank lines at feature entry points were removed.** They sat right after the already-erased menu and were meant to separate output from what came before, but once the menu is erased there is nothing there to separate from. Keeping them only left one blank line permanently behind per feature entry.

**Two `printBlank()` calls were kept.** The remaining two follow permanent output — the version report from `loadTags` and the "正在获取" line from `releaseBodyOf` — where they separate blocks of permanent output from each other. They are off the loop path and cannot accumulate.

**`settle`'s exception handling was left alone.** This round briefly suspected that six turns of the menu meant components were ending abnormally, which the user clarified was simply normal repeated entry. `settle` treating every exception as cancellation does hide failures, but that is a separate problem and was not changed without confirmation.

## Verification

- Smoke run (stdin at EOF immediately): the output is the version report, one blank line, then `? 主菜单：选择功能` with its five entries — the heading printed outside the component no longer appears.
- Accumulation removed: `console.log('主菜单：')` no longer exists; `printBlank()` calls dropped from 8 to 2, and both remaining ones are off the loop path.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files.
- Heading rendering: the message reads `? 主菜单：选择功能` and belongs to the same component as the list, so it is erased along with it.

## Files involved

- [src/main.ts](../../src/main.ts): menu heading moved into the message, blank-line prints outside the component removed
- Project state docs (one Chinese, one English): the interaction-layer approach gains the "heading rendered by the component" item
