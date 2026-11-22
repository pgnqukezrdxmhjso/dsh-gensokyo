# Fix askText leaving its prompt line on screen after exiting a feature

## Direct cause

After exiting a TUI feature such as `实例管理 → 创建`, the prompts from earlier screens (`启动参数`, `新 profile 的名字`, `新的名字（当前 default）`, `实例名`) stayed on screen and kept stacking. Every one of those strings is printed by `askText` (`src/prompt.ts`).

## Solution

Make `askText` pass `PROMPT_CONTEXT` (`clearPromptOnDone: true`) on submit, exactly like `waitEnter`, `askChoice` and `askConfirm` already do. Update its JSDoc to state that it now erases the line on submit.

## Approach

Conclusion: an `input` line that is **not** cleared behaves like a leak here, so `askText` must erase itself like the other prompts.

- The other three prompt functions already pass `PROMPT_CONTEXT`, so each erases its own rendered line on submit. Only `askText` omitted it — its original comment argued the typed text should stay visible so the user could check what they entered.
- That rationale no longer holds at any call site: every `askText` is immediately followed by an echo of the value — instance name → `已创建实例 ${name}`, launch args → `…已更新为「${text}」`, rename → `已把 ${old} 改名为 ${name}`; the only caller without an immediate echo (`新 profile 的名字`) is followed by the subprocess log view, which overwrites the screen anyway.
- It cannot be left lingering because the `input` component renders its line **outside** the owned area tracked by `terminal.ts` (`eraseOwned` only counts lines written through `writeLines`). `clearLines()` therefore never touches it. With `clearPromptOnDone` off, each `input` line is only erased by the *next* `input` submitting — so the last `askText` in `创建` (followed by selecting `q 返回` to the menu) has no successor to erase it, and `clearLines()` on return wipes only the empty owned area, leaving those lines stacked above the menu. Enabling `clearPromptOnDone` makes every `input` erase itself on submit, so nothing survives back to the menu.
- This matches `waitEnter`, which already passes `PROMPT_CONTEXT` for the same reason (its line is a pause, not persistent content), so `askText` is simply brought in line with it.
