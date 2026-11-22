# fix 退出功能后 askText 的提示行残留屏幕

## 直接原因

退出「实例管理 → 创建」这类 TUI 功能后，更早几屏的提示语（`启动参数`、`新 profile 的名字`、`新的名字（当前 default）`、`实例名`）留在屏幕上且层层叠加。这些文字全部由 `askText`（`src/prompt.ts`）打印。

## 解决方案

让 `askText` 在提交时传 `PROMPT_CONTEXT`（`clearPromptOnDone: true`），与 `waitEnter`、`askChoice`、`askConfirm` 已经做的完全一致。更新它的 JSDoc，写明现在提交即擦除本行。

## 思路

结论：不擦除的 `input` 在这里表现成泄漏，因此 `askText` 必须和其他提示一样自行擦除。

- 另外三个提示函数都传了 `PROMPT_CONTEXT`，提交时各自擦掉自己渲染的行。唯独 `askText` 没传——它原先的注释主张保留输入行，让用户看清自己刚输了什么。
- 这个理由在每个调用点都已失效：每条 `askText` 之后都会立刻回显值——实例名 → `已创建实例 ${name}`、启动参数 → `…已更新为「${text}」`、改名 → `已把 ${old} 改名为 ${name}`；唯一不立即回显的调用方（`新 profile 的名字`）紧接着就是子进程日志界面，本就会覆盖屏幕。
- 它不能留着，是因为 `input` 组件渲染的那一行落在 `terminal.ts` 记账的「自有区域」**之外**（`eraseOwned` 只数经由 `writeLines` 写出的行）。于是 `clearLines()` 永远擦不到它。关掉 `clearPromptOnDone` 时，每条 `input` 行只能等**下一条** `input` 提交时擦掉——「创建」里最后一条 `askText` 之后选 `q 返回` 退回菜单，后面没有 `input` 来擦它，退回时的 `clearLines()` 又只擦空白的自有区域，这些行便叠在菜单上方。打开 `clearPromptOnDone` 后每条 `input` 提交即自擦，退回菜单时便无一残留。
- 这与 `waitEnter` 一致：它本就为此传了 `PROMPT_CONTEXT`（那行只是停一下、不是持久内容），于是 `askText` 只是被拉回到同一行为上。
