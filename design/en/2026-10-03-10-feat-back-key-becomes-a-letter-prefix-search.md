# 2026-10-03-10-feat-back-key-becomes-a-letter-prefix-search

## Direct cause

The user reported that lists offered no way back besides the arrow keys and asked for a single-key shortcut on every function's back entry.

## Solution

The back entry's text now begins with `q` (`q 返回上一级`, and `q 退出脚本` on the main menu), so typing `q` lets `select`'s letter prefix search jump to it, confirmed with Enter. `askChoice`'s default covers the four functions and the main menu passes its own label. Feature 1's prompt, whose "jump by index digit" wording had become inaccurate, now says "press q to go back".

## Reasoning

- The goal is to let the user go back without walking to the end of the list with the arrow keys, without introducing any listener — a listener is exactly what broke the terminal in the previous round.
- Between writing a component and borrowing an existing library capability, the latter won. None of the library's 11 components supports confirming a selection with a single key; `select`'s key branches handle only enter, arrow keys, digits, backspace and search, with no extension point (`keybindings` accepts only the `vim` and `emacs` presets to extend the up/down keys, not a general hook). Genuinely owning the keys would mean writing a component with `createPrompt`, at the cost of a new direct dependency on `@inquirer/core` (currently transitive — measured, importing it raises `ERR_MODULE_NOT_FOUND`), redoing list rendering and pagination, and Esc still carrying readline's ~500 ms `escapeCodeTimeout` delay. The user does not accept a hand-written component, so that path is closed.
- The only remaining workable paths are the library's own key branches. `select` moves the cursor without the arrow keys in exactly two places: the digit branch and the letter branch. The letter branch matches item names with `startsWith` (`select/index.js:127-140`), so making the back entry begin with `q` means typing `q` jumps to it. That path goes entirely through the library's key handling and installs no listener, so it carries neither the forced resume nor the mid-dispatch interface close.
- The letter is `q` rather than anything else: every tag in this repository looks like `dsh-v…`, so `q` collides with no entry's first letter, and `q` is the conventional quit key in terminal programs.
- The numeric index is not used for the same purpose. A 700 ms timer clears the input line after the digit branch (`select/index.js:120-122`), so both keystrokes of a two-digit index must land inside one window. Measured: typing `2`, waiting 1.2 s and typing `6` jumps to item 6 rather than item 26, while typing `q` just as slowly and pressing Enter still returns correctly. The letter path is stable under a long pause and the digit path is not, so the letter wins.
- The letter has to come first in the entry text, because the match is a prefix one: a `← 返回上一级` beginning with `o` could never match `q`.
- Feature 1's prompt was corrected in passing. It read "jump by index digit", but the digit path jumps to the wrong place under slow input, so continuing to advertise it would lead users straight into that instability; the prompt now mentions `q`, which is the reliable path.

## Verification

- All five lists are covered (a fake TTY driving the real `askChoice`, each typing `q` then Enter): feature 1's "选择要查看 release 的 tag", feature 2's "选择要克隆的 tag", feature 3's "选择要启动的版本", feature 4's "选择要设为 current 的版本" and the main menu's "q 退出脚本" all return `value` of `undefined`, meaning every one landed on its back entry.
- Slow-input comparison (a 25-item list): typing `q`, waiting 1.2 s and pressing Enter returns correctly; typing `2`, waiting 1.2 s, typing `6` and pressing Enter jumps to item 6, confirming the digit path is unusable.
- The digit path still works inside its window (control): typing `3` and Enter yields `value=3`, and a fast `2` then `6` yields the back entry, confirming this is a 700 ms window issue rather than a broken key.
- Syntax and oxlint: `node --check` passes for all six files; oxlint reports 0 warnings and 0 errors.
- Both current-state descriptions updated: the cancellation entry now says the back entry "can be reached by typing `q`", and records why the digit path is not used.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): `askChoice`'s `backLabel` default becomes `q 返回上一级`, with the file header and `@param` documenting the letter shortcut and its mechanism
- [src/main.ts](../../src/main.ts): the main menu's back entry becomes `q 退出脚本`, and feature 1's prompt mentions `q`
- Project state docs (one Chinese, one English): the cancellation entry
