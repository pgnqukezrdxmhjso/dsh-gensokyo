# 2026-10-03-13-refactor-源码改用TypeScript

## 直接原因

用户希望用完整 TypeScript 功能编写这套脚本，同时保留「直接命令行运行、无需构建」的体验。

## 解决方案

六个脚本由 `.mjs` 改为 `.ts`，源码仍由 Node 直接运行（类型剥离），不引入打包器也不预编译；新增 `tsconfig.json` 供 `tsc --noEmit` 做类型检查；`package.json` 增加 `typecheck` 脚本与两个 `@types` 开发依赖。

## 思路

- 目标有两项且要同时满足：拿到类型安全，以及保住改完就能跑的开发体验。
- 「完整 TypeScript」与「无需构建」在 Node 上并不冲突。实测 Node 24 的类型剥离对 `interface`、`type`、泛型、类型注解、`as const` 全部支持，只有 `enum`、`namespace`、构造函数参数属性这类**需要代码生成**的语法会抛 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`。本项目的代码没有用到它们，因此原生 `node src/main.ts` 即可运行——同一份代码分别用原生与 `tsx` 驱动，功能行为实测一致。
- 既然原生够用就不引入 `tsx`。`tsx` 同样能跑完整 TS，但它是一个额外依赖，而本项目并不需要它换取的能力；按「如无必要勿增实体」，选了不额外引入工具链的原生路径。（注：运行期依赖 `@inquirer/prompts` 与 `semver` 是本项目一直就有的，与此处说的是否再引入 `tsx` 无关。）
- 类型检查必须单独做，因为**类型剥离不做任何类型校验**：只把后缀改成 `.ts` 得到的是「带类型注解的 JS」，类型写错照样运行。因此新增 `tsconfig.json` 与 `tsc --noEmit`——只检查、不产出文件，与运行完全解耦。这也是本次改动的真正收益所在：首次运行类型检查就报出 26 处问题，其中包含两处真实的接口不一致（见下）。
- `tsconfig.json` 里 `allowImportingTsExtensions` 必须打开：相对导入写 `.ts` 后缀是 tsx 与原生剥离共同要求的运行时写法，而 tsc 默认禁止它。
- `verbatimModuleSyntax` 打开后，仅类型导入必须写 `import type`。这不只是风格要求：类型剥离逐文件进行，无法判断某个导入的名字是类型还是值，不写 `type` 会在运行时报「does not provide an export named」。
- 类型检查暴露的两处真实问题：`selectFrom` 的 `numbered` 参数此前恒传 `true`，是死参数，本次借类型收敛把它改为按调用方取值；`versions.ts` 里 `described.split('-g')[0]` 在 `noUncheckedIndexedAccess` 下可能为 `undefined`，补了判断。这两处原本就在，只是 JS 下无从发现。
- 顺手把 `PromptResult` 做成泛型 `PromptResult<T>`，让 `askChoice` 返回 `number`、`askConfirm` 返回 `boolean`，调用方不再需要面对 `unknown`。
- `@types/semver` 与 `@types/node` 写进本仓库的 `devDependencies`：前者是 `import semver from 'semver'` 能通过类型检查的前提，后者提供 `process`、`node:fs` 等全局类型。

## 验证

- 类型检查：`tsc --noEmit -p tsconfig.json` 报 0 errors（改动前 26 处，逐条修完后清零）。
- 直接运行：`node src/main.ts` 拉取到 26 个 tag、报出更新结论、渲染出四个功能的主菜单；与 `node --import tsx/esm src/main.ts` 的输出逐行一致。
- 交互行为（假 TTY 驱动真实组件，原生与 tsx 各跑一遍，结果相同）：正常选中得 `value=1, interrupted=false`；敲 `q` 再回车得 `undefined, false`，即落到「返回」条目。
- 剥离边界（探针，已删除）：`enum` 抛 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`、仅类型 import 不加 `type` 抛「does not provide an export named」；而本项目代码不含这两类写法。
- 后缀与引用：六个文件均已改为 `.ts`，仓库内不再有指向 `.mjs` 的活动引用。
- 依赖：`pnpm versions` 与 `pnpm typecheck` 两个脚本可直接执行。

## 涉及文件

- [src/](../../src/)：六个文件由 `.mjs` 改为 `.ts`，并补上参数与返回值类型
- [src/prompt.ts](../../src/prompt.ts)：`PromptResult` 改为泛型，去掉 `selectFrom` 的死参数
- [src/versions.ts](../../src/versions.ts)：补 `noUncheckedIndexedAccess` 下的空值判断
- [tsconfig.json](../../tsconfig.json)：新增，供 `tsc --noEmit` 与编辑器使用
- [package.json](../../package.json)：`versions` 改为运行 `.ts`，新增 `typecheck`、两个 `@types` 开发依赖与 `files` 里的 `tsconfig.json`
- [README.md](../../README.md)、[README.zh.md](../../README.zh.md)：运行命令与二次开发说明
- 项目状态文档（中文、英文各一份）与 10 个含脚本后缀引用的变更记录：后缀同步为 `.ts`
