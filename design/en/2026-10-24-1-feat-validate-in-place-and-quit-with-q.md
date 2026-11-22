# Validate input in place, and exit with `:q`

## Direct cause

Two reports from the user's own testing:

- "创建实例 实例不能为空后能不能继续输入 然后输入过程中可以退出" — after the empty-name error, let me keep typing, and let me exit while typing.
- "创建profile 空回车没任何提示就返回了" — pressing Enter on an empty new-profile name returns with no message at all.

Both point at the same gap: the name prompt offered exactly one attempt, and a failed check dropped the user out of the flow. Leaving the instance name empty in 创建 showed "实例名不能为空。", then Enter landed back on the **instance management menu** rather than the name field — continuing meant re-picking 创建, re-picking a version, and re-picking the data source. New profile was worse: an empty name hit `return true` and silently returned to the profile list with no output, so the screen just flickered.

## Solution

- `askText` now takes a validation callback and hands it to the library's `validate`, which checks **in place**: Enter does not end the component, the error renders under the message, the typed value is written back into the line, and the user keeps editing. No "drop out and start over" step.
- The callers' "print the error → `waitEnter` → return to the parent list" branches are gone; their checks moved into the callback.
- `askText` gains a `:q` exit signal: submitting `:q` means "go back one level" (`value` undefined, `interrupted` false), so double-Ctrl+C is no longer the only way out.

## Approach

The library's own `validate` is used instead of a hand-rolled `for (;;)` re-ask loop because `@inquirer/input` defaults to `validationFailureMode: 'keep'`: when Enter fails validation it writes the current value back into the line and keeps the component alive, which is exactly the "keep typing" shape needed. A hand-rolled loop would go destroy the component → `clearLines` → print an error line → `waitEnter` → reopen the component; that error line lands outside the owned area tracked by `terminal.ts`, so `clearLines` cannot reach it — reintroducing the very leftover-line problem just fixed — and it costs the user an extra Enter before they can type again.

The exit signal is `:q` rather than Esc because the library's `input` has no Esc handling at all (`escape` has zero hits across the `@inquirer` js files; `key.js` tests only enter, arrow keys, digits, and backspace). An earlier version bolted Esc on by installing a keypress listener on `process.stdin` that called the component's `cancel()`, and that listener ran `cancel()` synchronously inside readline's own key dispatch, closing the interface before dispatch finished — visible as "after cancelling once, re-entering the list turns the arrow keys into literal `^[[B` echoes". That path is a dead end, so a plain text signal is used instead: it only travels the component's normal submit path, installs no listener, and never touches terminal state. `:q` was chosen because a real name never starts with `:` (`spaceNameAvailable` and `profileNameAvailable` already reject such names) so it cannot collide, and it matches vim's quit binding, so there is nothing new to learn.

Detection lives in `askText`, applied once after validation passes, rather than being repeated per caller: all five input sites need this ability, and scattered checks would inevitably miss one, silently reverting that site to "double-Ctrl+C only". The value is trimmed before comparison, so `':q '` and `':q'` behave the same.

Trimming also moved into `askText` as part of this. Previously each caller called `trim()` itself; now the value is trimmed before it is returned, so callers no longer repeat it. This is not incidental tidying: `validate` receives the trimmed value and returns the trimmed value, so a caller trimming again is pure duplication — and if any caller forgot, the value checked and the value persisted would differ (`'  a  '` passing validation but saved as `'a'`), which is a real bug rather than a style issue.
