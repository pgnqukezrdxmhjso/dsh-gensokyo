# 2026-10-02-3-refactor-交互层改用inquirer-prompts

## 直接原因

用户问「这个库是最好的一个交互库吗，Vue 什么的用的哪个」，在得知 `@inquirer/prompts` 是当前事实标准后决定换成它。原先的交互层是 `node:readline` 手写的序号输入，功能1 的 25 项 tag 列表要靠数字定位，功能2/3/4 的版本列表同理，都没有方向键移动与输入过滤。

## 解决方案

安装 `@inquirer/prompts`，`prompt.ts` 中列表选择改用其 `select` 组件、是/否确认改用 `confirm` 组件；`main.ts` 的五处列表选择（主菜单、功能1 的 tag、功能2 的 tag、功能3 的版本、功能4 的版本）全部改为下拉选择，取消键从 `q` / `0` 换成 Esc。翻页与「回车返回主菜单」保留 `node:readline` 的 `question`。

## 思路

**结论：选择与确认交给库，翻页与回车留给 `node:readline`，两处职责不同各用各的。**

**翻页不用库。** `@inquirer/prompts` 没有「按任意键继续」这类组件，最接近的是 `input`，但它是文本输入框：会显示光标、要求敲入内容后才能提交。用户在这两处的意图只是「看完这页，继续」，被要求输入内容就是错的语义。而 `readline.question` 恰好是「打印提示、读一行」的语义，按回车即过。这两处交互本身极简（一次读一行），交给库反而更差，因此两个来源并存，各自负责自己擅长的部分。

**用 `@inquirer/prompts` 而不是 `inquirer`。** 实测 `inquirer` 14.2.2 的依赖里含 `@inquirer/prompts ^8.7.2`——本体现在只是新版组件的一层包装。两者能力已经没有区别，用后者少一层间接依赖。

**不用 `prompts` 或 `@clack/prompts`。** `prompts` 周下载量最高（7400 万）但只有基础几样组件；`@clack/prompts` 样式最花哨，适合产品级 CLI 的欢迎界面。脚本需要的是 `select` 的方向键与过滤，以及 `confirm`，`@inquirer/prompts` 提供的正是这组能力。

**取消键从 `q` 与 `0` 换成 Esc。** 换用 `select` 后由库接管按键事件，Esc 是它的默认取消键；此时自己的 `q` 与 `0` 处理会与库的过滤输入冲突（用户打字过滤时 `q` 会被当成过滤词而不是取消）。让 Esc 独立承担取消，语义更清晰也与库的提示一致。

**主菜单的 Esc 映射为退出而不是「取消后留在原地」。** 菜单是脚本顶层，没有上一层可返回；若 Esc 返回 undefined 后继续循环，用户会发现主菜单按 Esc 不管用——那才是真的没有出口。因此 Esc 与列表里的「退出」项同义，都结束脚本。

**`printList` 与序号编号全部移除。** `select` 组件自己渲染列表并显示高亮光标，再打印一份带序号的列表会造成屏幕上出现两遍同样的内容。原来的 `askIndex`（返回序号）也随之被 `askChoice` 取代，返回值仍是 1 起的序号，让调用方的 `choices[index - 1]` 取法不变。

## 验证

- oxlint：6 个文件 0 warnings 0 errors（补齐了 `prompt.ts` 缺失的行末换行）。
- 语法检查：`node --check` 对六个文件全部通过。
- 模块加载：`prompt.ts` 导出 `DEFAULT_LIST_SIZE, askChoice, askConfirm, closePrompt, printBlank, printPaged, waitEnter`，`main.ts` 的导入与之对应。
- 依赖导出确认：`@inquirer/prompts` 实际导出 `Separator, checkbox, confirm, editor, expand, input, number, password, rawlist, search, select`；`select` 与 `confirm` 为函数，可直接调用。
- 安装：`pnpm add @inquirer/prompts` 成功，`+22` 个包；`package.json` 的 `dependencies` 为 `@inquirer/prompts ^8.7.2` 与 `semver ^7.7.2`，依赖记录进 dsh 仓库根 `pnpm-lock.yaml`。

## 涉及文件

- [src/prompt.ts](../../src/prompt.ts)：改用 `select` 与 `confirm`，保留 `readline` 的 `question` 供翻页
- [src/main.ts](../../src/main.ts)：五处列表选择改为下拉，移除 `printList` 与序号提示
- [package.json](../../package.json)：新增 `@inquirer/prompts` 依赖
