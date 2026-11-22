# 2026-10-02-5-fix-readline冲突导致取消失效与ctrl-c崩溃

## 直接原因

用户报告三个现象：功能1 按 Esc 没反应、列表里按 Ctrl+C 直接报 `Error [ERR_USE_AFTER_CLOSE]: readline was closed`、看不到分割线。上一轮把取消后的输入流接续当作是 TTY 状态问题，实际判断错误——真正的根因是脚本同时使用 `node:readline` 与 `@inquirer/prompts`，两套 readline 接口争抢同一个 stdin。

## 解决方案

交互层全部改用 `@inquirer/prompts`，不再持有任何 `node:readline` 实例：翻页与「回车返回主菜单」由 `waitEnter` 用库的 `input` 实现。`settle` 统一处理组件结果并记录是否由 Ctrl+C 中断，四个功能返回布尔值表示是否留在菜单，Ctrl+C 中途发生时结束脚本。

## 思路

**结论：两个 readline 接口不能同时挂在同一个 stdin 上，而上一轮的修法是在错误的方向上给症状打补丁。**

**根因在 `@inquirer/core` 的实现里。** `create-prompt.js` 第 56 行是 `readline.createInterface({ terminal: true, input, output })`——每个组件渲染时都**新建**一个 readline 接口挂在 `process.stdin` 上，并在自己的 `finally` 里 `output.end()`、关闭接口。脚本的 `waitEnter` 用的 `node:readline/promises`，其接口在模块加载时创建并长期存活。两个接口同时监听同一个 stdin 的数据流：库在收尾时关闭自己那个接口后，stdin 的状态已被它改动，脚本那个长期存活的接口随之失效。上一轮以为「按 Esc 后需要再收一次输入」，实际是 `rl` 对象本身已经不可用，再对它 `question()` 只会抛 `ERR_USE_AFTER_CLOSE`——这正是用户看到的 Ctrl+C 报错，也解释了 Esc 为什么毫无反应（异常被 `catch {}` 吞掉后返回一个假取消，界面却没有任何反馈）。

**库的 SIGINT 处理正说明了这一点。** `create-prompt.js` 第 111 行注册了 `listenTo(rl, 'SIGINT', () => rejectPrompt(new ExitPromptError(...)))`，注释写明「SIGINT must be explicitly handled by the prompt so the ExitPromptError can be handled. Otherwise, the prompt will stop and in some scenarios never resolve」。也就是说 Ctrl+C 本该由库转成 `ExitPromptError` 被调用方接住；用户看到原始报错，说明报错的不是库的接口而是被库连带弄坏的那个——脚本自己的。

**全部交互都必须走库，不能只换掉一部分。** 只要脚本还持有那个长期存活的 readline 接口，它就会与每个新建的组件接口冲突；分段修复等于把冲突挪到别处。因此 `prompt.ts` 里 `node:readline` 的导入与 `closePrompt` 一并删除，`waitEnter` 改用库的 `input`（回车即空串提交，正好是「看完这页继续」的语义）。

**Ctrl+C 要与 Esc 区分。** 库的 `errors.js` 里 `ExitPromptError` 是 Esc 与 Ctrl+C 共用的同一个类，从错误对象分不出两者。但 Ctrl+C 在进程层面还会发出 SIGINT，而库的监听器只挂在它自己的 rl 上、不影响进程级信号。因此脚本注册 `process.on('SIGINT')` 置位，`settle` 在捕获到异常时读这个标志并在读完后清零，两个行为就此分开。

**功能返回布尔值而不是各自判断。** Ctrl+C 应当结束脚本，Esc 应当回到菜单，这个区别需要在功能之间传递。让四个功能各自返回「用户是否应当继续留在菜单里」，`menuLoop` 只需一句判断就能决定去留，不必在每处重复比对中断标志；主菜单则直接按「取消即退出」处理，因为那里没有上一层可返回。

**`input` 而非库的其它组件实现「回车继续」。** 库里没有「按任意键」组件，`input` 的语义是读一行文本，用户直接按回车即为空串提交——恰好就是「看完这页继续」。它会显示光标，但这是可接受的代价，换来的是整套交互由同一个库统一管理输入流生命周期，不再有实例冲突。

## 验证

- 真实启动（stdin 立即 EOF）：脚本正常拉取 25 个 tag、比对出「当前 0.1.7-rc.2，上游最新 dsh-v0.2.0-rc.2」、渲染主菜单五行选项。**输出中不再出现 `ERR_USE_AFTER_CLOSE`**。EOF 结束时 Node 报 `Warning: Detected unsettled top-level await`，这是非 TTY 环境下的正常表现，不是错误。
- oxlint：6 个文件 0 warnings 0 errors。
- 语法检查：`node --check` 对六个文件全部通过；补齐了 `main.ts` 与 `prompt.ts` 缺失的行末换行。
- 模块导出：`prompt.ts` 导出 `DEFAULT_LIST_SIZE, askChoice, askConfirm, printBlank, printPaged, waitEnter`，`closePrompt` 已随 readline 一并移除，`main.ts` 的导入与之匹配。
- 库源码确认：读过 `@inquirer/core/dist/lib/create-prompt.js`（第 56 行的 `readline.createInterface`、第 111 行的 SIGINT 处理）与 `errors.js`（`ExitPromptError` 无区分字段）。

## 涉及文件

- [src/prompt.ts](../../src/prompt.ts)：移除 `node:readline`，`waitEnter` 改用库的 `input`，新增 `settle` 与 Ctrl+C 标志
- [src/main.ts](../../src/main.ts)：四个功能返回布尔值，`menuLoop` 据此判断退出
