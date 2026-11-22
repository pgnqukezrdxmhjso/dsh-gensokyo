# 2026-10-03-14-refactor-改用tsx运行并补齐门禁要求

## 直接原因

用户要求：源码改用 `tsx` 运行，并在两份 README 末尾用分割线补上 invariants 声明。

## 解决方案

`versions` 脚本由 `node src/main.ts` 改为 `node --import tsx/esm src/main.ts`，`tsx` 加入本仓库的 `devDependencies`；两份 README 末尾加 `---` 分割线与声明句；同时给 base 补上它缺的 `tsconfig.json`、README 声明与 `README.zh.md`，使 `verify-package-invariants` 两个仓库都不再失败。

## 思路

- 目标是让 `tsc` 能覆盖完整 TypeScript 语法，并让那个一直必失败的门禁转绿。
- 改用 `tsx` 而不是继续用 Node 原生剥离。原生剥离只支持不需要代码生成的语法，`enum`、`namespace`、构造函数参数属性都会抛 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`；`tsx` 支持完整转换，且它已在 dsh 仓库根的 `devDependencies` 里（`^4.22.4`），dsh 自己的门禁脚本也正是用 `--import tsx/esm` 启动的，做法一致。代价是多一个依赖与一次模块加载，但对交互式脚本无关紧要。
- 门禁要求的两个文件都补齐了，这是本次的主要修复。`verify-package-invariants` 扫的是 `packages/*/*/package.json`，即整个 dsh 仓库的每个包，而它在读 `${包目录}/tsconfig.json` 时没有先判断文件存在，于是**任何一个缺该文件的包都会让它抛 ENOENT**。此前它崩在 base 上，base 补好后立刻崩在 `dsh-version-manager` 上——所以两个仓库都得有。
- `tsconfig.json` 的内容对门禁不重要，门禁只看两件事：文件存在，且 `references` 里**不含** `runtime-diagnostics/invariants`（因为本仓库没有 `src/invariant.ts`）。两份配置都没有 `references`，因此满足。
- README 的声明句是门禁的另一项要求。它匹配 `No (?:(?:runtime )?invariant )?companion is published(?: because|[.:;—])\s+\S`，即「一句话说明为何不发布 companion」，末尾必须紧跟实质内容才作数。放在文件末尾并用 `---` 分隔，与 `packages/my/` 下其它插件的写法一致。
- base 的 `tsconfig.json` 打开 `checkJs` 并对 `verify.mjs` 做类型检查，而不是放一个只为满足门禁的空文件：既然要加这个文件，就顺便让 base 的 JS 也受一次类型检查。它立刻报出 4 个问题，其中一个是真实的类型不一致——`Check` 数组里 `skip` 只存在于 oxlint 那一项，读取 `check.skip` 在类型上不成立，补上 `@typedef` 声明后消除。
- base 原本只有一行标题的 README 补齐为中英两份。规则要求 README 至少包含项目名称、徽章区、其他语言链接、简介、`current.md` 链接、安装方法与功能列表，而此前只有第一项。

## 验证

- 门禁转绿：`node --import tsx/esm src/verify-package-invariants.ts` 在仓库根执行输出 `verify-package-invariants: 38 hand-owned package companion(s) conform.`，不再抛 ENOENT。
- 完整 verify：`dsh-version-manager` 与 `dsh-pgnqukezrdxmhjso-base` 两个仓库各跑 `verify.mjs`，均输出 `verify: 11 check(s) passed`、退出码 0；其中 `verify-package-invariants` 为 `ok`（改动前是 FAIL）。
- 运行方式：`node --import tsx/esm src/main.ts` 拉取到 26 个 tag、报出更新结论并渲染四个功能的主菜单。
- 类型检查：两个仓库各跑 `tsc --noEmit`，均 0 errors；base 的改动前为 4 errors。
- 两个 `tsconfig.json` 均不含 `references` 字段，符合门禁对「无 companion 的包」的要求。

## 涉及文件

- [package.json](../../package.json)：`versions` 改用 `tsx` 运行，`devDependencies` 增加 `tsx`
- [README.md](../../README.md)、[README.zh.md](../../README.zh.md)：运行命令改为 `tsx` 形式，说明文字同步，末尾加分割线与 invariants 声明
- [src/main.ts](../../src/main.ts)：用法注释改为 `tsx` 形式
- [tsconfig.json](../../tsconfig.json)：不变（本轮已存在）
- 项目状态文档（中文、英文各一份）：运行方式的说明
- 另一仓库 `dsh-pgnqukezrdxmhjso-base`（跨仓库改动，不在此列链接）：新增 `tsconfig.json`、补齐 `README.md` 与新增 `README.zh.md`、`verify.mjs` 补 `@typedef` 与参数类型、`package.json` 增加 `typecheck` 与 `files` 项
