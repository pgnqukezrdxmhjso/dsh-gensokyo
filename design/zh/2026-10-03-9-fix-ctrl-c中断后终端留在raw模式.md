# 2026-10-03-9-fix-ctrl-c-中断后终端留在raw模式

## 直接原因

用户刻意在功能1 里连按多次 Ctrl+C 逼出一个竞态：退出到终端后，release 正文才打印出来，且终端坏了——打字直接插在已打印文字的中间，方向键变成字面字符输入。

## 解决方案

1. 删掉 `process.on('SIGINT')` 与全局 `interrupted` 标志，`settle` 改为按错误类型判定取消。
2. 其余异常不再当作取消，改为抛出。
3. 新增 `restoreTerminal`，接在 `main()` 的 `finally` 上，任何退出路径都关掉 raw 模式并显示光标。

## 思路

- 目标是让 Ctrl+C 无论落在哪个时机都走同一条确定的退出路径，且终端必定被复位。
- 症状「方向键变成字面字符、输入插在文字中间」只对应一种状态：终端留在 raw 模式。raw 模式下终端不解析转义序列，也不做行首复位，因此方向键被当作原始字节交给 shell、回车不回到行首。这说明进程死时 readline 接口还开着，`rl.close()` 没执行。
- 原先的 `process.on('SIGINT')` 在这个场景里是负作用。关键在于组件活动时 stdin 处于 raw 模式，终端因此不产生 SIGINT 信号，Ctrl+C 只是 `\x03` 字节、由 readline 消费并触发库自己的 `rl` 事件；那个进程级监听器在组件活动期间根本收不到东西。它真正生效的时机是组件之间的等待窗口，也就是功能1 里 `await releaseBodyOf(tag)` 发 HTTP 请求的那一段：此时终端回到 cooked 模式，Ctrl+C 产生真 SIGINT，监听器捕获它，而 Node 一旦有 SIGINT 监听器就不再执行默认终止行为，进程继续活着，请求返回后正文照常打印——这正是用户看到的「按了 Ctrl+C，release 说明后显示出来」。
- 判定方式必须换掉。原先靠那个全局标志区分「Ctrl+C」与「选中返回」，而标志只在裸奔窗口被置位、且没人清零，下一次正常返回也会被误判成中断。库对这两种情况本来就给了不同结果：Ctrl+C 抛 `ExitPromptError`，选中「返回」是正常返回 `BACK`。因此直接按错误类型判定，删掉标志与监听器。
- 错误类型按名字判定而不是 `instanceof`，因为 `ExitPromptError` 与 `CancelPromptError` 由 `@inquirer/core` 导出，而它是本包依赖的传递依赖、无法直接 `import`（实测 `ERR_MODULE_NOT_FOUND`）。库在 `errors.js` 里给这两个类显式赋了 `name`，用它判定不引入新的直接依赖。
- 异常不再静默当作取消。原先的 `catch` 不区分错误类型，组件真出故障时会被当成「用户点了返回」并原地打转，故障完全不可见。改后只认库的两种取消信号，其余抛出。
- 复位终端做成兜底而非替代库的收尾。库在组件结束时自己会关 raw 模式并显示光标，但它依赖收尾代码跑到；进程被信号打断、或在等待期间被中断时，收尾可能来不及执行。接在 `main()` 的 `finally` 上可以覆盖正常返回、抛异常与库取消三条路径，且只在确实是 raw 模式时才调用 `setRawMode(false)`，不干扰已是 cooked 模式的情况。

## 验证

- 四条收尾路径（假 TTY 驱动真实组件）：正常选中得 `value=1, interrupted=false`；选中「返回」得 `undefined, false`；`askConfirm` 得 `true, false`；传入非法参数时抛出 `TypeError` 而非被当成取消。
- 终端复位：raw 模式下 `restoreTerminal()` 使 `isRaw` 变为 `false` 并写入显示光标序列 `\u001B[?25h`；已是 cooked 模式时 `setRawMode` 调用次数为 0，不产生多余调用。
- 监听器确认：全文件检索 `SIGINT` 与 `interrupted`，`process.on('SIGINT')` 已不存在，`interrupted` 仅出现在类型定义与 `settle` 的返回值里。
- 语法与冒烟：六个文件 `node --check` 通过；启动冒烟正常渲染主菜单；模块导出为 `BOUNDARY_LABEL, askChoice, askConfirm, printBlank, printPaged, restoreTerminal, waitEnter`。
- oxlint：6 个文件 0 warnings 0 errors。

## 涉及文件

- [src/prompt.ts](../../src/prompt.ts)：删除 SIGINT 监听器与全局标志，`settle` 按错误类型判定并抛出其它异常，新增 `restoreTerminal`
- [src/main.ts](../../src/main.ts)：`main()` 改为 `try/finally` 收尾并导入 `restoreTerminal`
- 项目状态文档（中文、英文各一份）：交互层的取消判定、异常处理与终端复位三条说明
