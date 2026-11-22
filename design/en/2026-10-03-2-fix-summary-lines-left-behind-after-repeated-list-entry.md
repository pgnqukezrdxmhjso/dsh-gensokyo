# 2026-10-03-2-fix-summary-lines-left-behind-after-repeated-list-entry

## Direct cause

After running `pnpm versions` and entering and leaving feature 1 repeatedly, the user saw this accumulate on screen:

```
主菜单：
✔ 选择功能 查看 tag 的 release 说明

✔ 选择要查看 release 的 tag（共 25 个，可按序号数字直达） ← 返回上一级

主菜单：
✔ 选择功能 查看 tag 的 release 说明
...
```

The tag list itself never rendered; only "completed" summary lines remained, one more set per entry.

## Solution

Pass `clearPromptOnDone: true` to every interactive component, so the library erases its own rendering on completion instead of leaving a summary line behind.

## Reasoning

**Conclusion: the library by default leaves a `✔ summary` line on screen after completion, and repeated entries stack them one by one; the library provides a switch to clear it, and turning it on is the fix.**

**Where the summary line comes from.** A `@inquirer/core` component renders its status as `done` on completion and prints the chosen item's `short` text, producing a line like `✔ 选择功能 查看 tag 的 release 说明` that stays on screen permanently. That is the library's default and is fine for a single use; but this script is an **interactive loop** that repeatedly enters and leaves the menu, and each round leaves two such lines (one for the menu, one for the list), so they pile up and crowd out the list the library actually renders.

**They mixed with the script's own output.** The script prints a heading with `console.log('主菜单：')` at the start of each round, and the library's summary line lands between that heading and the next render, so the two alternate — looking exactly like "a record of the previous choice under the heading". The user's output, where `主菜单：` and `✔ ...` alternate, is precisely that.

**Where the fix comes from.** `create-prompt.js` line 93 is `screen.done({ clearContent: Boolean(context.clearPromptOnDone) })` — the library natively supports controlling whether content is cleared at completion through the call context's `clearPromptOnDone`. Measured side by side: without it, completion writes `✔ summary text`; with `true`, completion writes `<ESC>[2K<ESC>[G` (erase the whole line) and then restores the cursor. This is the library's own supported switch, not a way around it.

**`waitEnter` needs it too.** Its prompt is "press Enter to return to the main menu…", whose only purpose is to pause so the user can read what is on screen; it should disappear once Enter is pressed. Without the flag it leaves `✔ 回车返回主菜单……` behind, mixing with later output just the same.

**All three call sites rather than patching only the list.** All three components (two `select`s and one `input`) are called inside the same repeating loop, so as long as one of them leaves a summary line the piling-up continues. Passing one shared context constant removes the accumulation and keeps a future interaction from missing the flag.

## Verification

Driving the real `prompt.ts` with a fake TTY and expanding the raw stdout writes step by step:

- **After the fix**: one round of interaction produces only three writes — #1 renders the list, #2 writes `✔ 选择功能 查看`, #3 immediately writes `<ESC>[2K<ESC>[G` to erase that same line and restore the cursor. The summary line is **erased and does not remain on screen**.
- **Control**: without `clearPromptOnDone`, the completion write is `✔ summary text<ESC>[G<ESC>[?25h` with no erase action at all, so the summary necessarily remains.
- **Erase count**: three consecutive rounds recorded 18 `<ESC>[2K<ESC>[G` completions (6 per round, matching the number of component calls), showing an erase ran at every component completion.
- **One corrected judgement**: the first measurement counted "does the raw stream ever contain `✔` text", yielding 6 and wrongly suggesting no fix; in fact the library renders the summary and erases it immediately after, so the text necessarily appears in the stream. Judging instead by "does the erase cover that line" confirmed the fix. The lesson is recorded here to avoid repeating the misreading.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): adds `PROMPT_CONTEXT`, passed as `clearPromptOnDone: true` to all three interactive components
