# 2026-10-04-3-refactor-入口脚本名改为manager

## 直接原因

用户要求把 `pnpm versions` 这个入口脚本名改成管理器的英文名。

## 解决方案

`package.json` 的 `scripts` 里 `versions` 改名为 `manager`；两份 README、源码里的提示文字与项目状态文档同步；历史变更记录里既有的 `pnpm versions` 保持原样。

## 思路

- 目标是入口的名字与这个项目本身的名字对应，而不是借它操作的目录名。
- `versions` 是这些脚本打交道的目录名，用它当入口名会让「这个工具叫什么」和「它操作什么」混在一起；项目本身叫 version manager，因此取 `manager`。
- 历史变更记录里的 `pnpm versions` 不改。那些记录描述的是各自那一轮的增量，当时入口确实叫这个名字；把它们改成新名字会让记录与当时的实际状态不符，属于反向改写历史。
- `src/main.ts` 里那处提示文字一并改。它是给用户的运行时提示，指向的是当前可用的命令，不是历史状态。
- 另外两处提到 `versions` 的地方不属于本次改动：启动路径报错里的「`versions` 下找不到」指的是 `versions/` 目录，不是脚本名。

## 验证

- 新名字可用：`pnpm manager` 拉取到 26 个 tag、渲染出主菜单。
- 旧名字已失效：`pnpm versions` 报 `[ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL] Command "versions" not found`。
- `package.json` 的 `scripts` 为 `manager`、`verify`、`typecheck` 三项。
- 全仓库检索活动引用：除历史变更记录外，不再有 `pnpm versions` 或 `"versions"` 脚本项。
- 类型检查 0 errors；oxlint 在 90 条规则下 8 个文件 0 warnings 0 errors；`pnpm verify` 11/11 通过。

## 涉及文件

- [package.json](../../package.json)：`scripts` 的 `versions` 改为 `manager`
- [README.md](../../README.md)、[README.zh.md](../../README.zh.md)：用法、示例与二次开发说明里的命令
- [src/main.ts](../../src/main.ts)：启动目标不存在时提示的命令名
- 项目状态文档（中文、英文各一份）：本次不改，其中未提及入口脚本名
