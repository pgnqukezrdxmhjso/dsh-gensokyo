# 2026-10-03-15-refactor-源码目录改为src

## 直接原因

用户指出：门禁里的 oxlint 只校验 `src`，而本仓库的代码放在 `scripts/` 下，导致 oxlint 那一步一直被跳过；把目录改名为 `src` 即可让它真正检查代码。

## 解决方案

六个脚本由 `scripts/` 移到 `src/`；`tsconfig.json` 的 `include`、`package.json` 的 `files` 与 `versions` 脚本、两份 README、源代码注释与全部设计文档的引用同步改为 `src/`。同时修掉 oxlint 在 `src/` 下报出的 5 个问题。

## 思路

- 目标有两个：让 oxlint 真的覆盖本仓库代码，以及让代码通过它。两者必须一起做，只改目录会让 verify 立刻变红。
- 目录名决定 oxlint 是否检查，这是实测出来的。仓库根 `.oxlintrc.json` 的 overrides 只匹配 `packages/*/*/src/**`，`verify.mjs` 又用 `skip` 跳过了没有 `src/` 的仓库；因此同一份代码放在 `scripts/` 下报 0 errors（根本没跑），放进 `src/` 立刻报出 108 errors。那 108 个全是类型信息未解析导致的 `no-unsafe-*`，根因是我的 `tsconfig.json` 里 `include` 还写着旧的 `scripts/**/*.ts`——把 `include` 改成 `src/**/*.ts` 后降到 5 个真实问题。**`include` 必须跟着目录改，否则 typeAware 的规则拿不到类型，会报出一堆假问题。**
- 那 5 个问题里有两个是我此前写的类型错误，起因是类型声明与运行时不符：`@types/node` 把 `process.stdout.rows` 声明为必填的 `number`，而 stdout 不是 TTY 时该属性在运行时并不存在。实测确认：重定向到文件、接进管道、以及当前环境直接运行时，`process.stdout.rows` 都取到 `undefined`。也就是说，我原先写的「取不到高度就退回 `FALLBACK_PAGE_SIZE`」在运行时是**必要**的，只是在旧类型声明下被判定为永远走不到的分支。
- 因此没有删掉兜底，而是加了一个 `terminalRows()` 如实读出运行时值：按 `unknown` 读出再判断 `typeof`，让类型与运行时一致，兜底分支重新可达。这比删掉兜底更贴近事实——终端高度确实可能取不到，只是类型声明说得太肯定。
- 另一处是 `currentVersion()` 里读 `package.json` 的 `version`：`JSON.parse` 返回 `any`，直接取属性会触发 `no-unsafe-member-access`。改为先按 `unknown` 接住，判断是对象后再取字段，与文件里其它 JSON 读取的写法一致。
- 另外两个是多余的 `as number` / `as boolean` 断言：`select` 从 choices 的字面量已经推出返回类型，断言不改变类型。这是转型为 TS 时留下的多余写法，删掉即可。
- 门禁那边顺带确认了一条：`src/invariant.ts` 是 `verify-package-invariants` 唯一认的 companion 路径（`package-invariants.ts:58`），而不是「存在 `src/` 就算有 companion」。因此这次改名不会给本仓库增添 companion 要求。改名后完整 verify 仍为 11/11 通过。

## 验证

- oxlint 真正生效：改名前 `verify` 里 oxlint 那一步是 `skip oxlint (no src directory, skipped)`；改名后为 `ok oxlint`，直接运行 `oxlint src` 报 0 warnings 0 errors（90 条规则）。
- 5 个问题全部消除：改动前 `oxlint src` 报 5 errors，修完后 0 errors。
- 类型检查：`tsc --noEmit -p tsconfig.json` 报 0 errors。
- 完整 verify：`verify: 11 check(s) passed`、退出码 0，其中 `ok oxlint`（这是本轮的主要目的）。
- 运行：`node --import tsx/esm src/main.ts` 拉取到 26 个 tag、报出更新结论、渲染四个功能的主菜单。
- 打包内容：`npm pack --dry-run` 列出 `src/` 下六个文件、`tsconfig.json` 与三份仓库级文档。
- 基础目录常量：`src/` 与 `scripts/` 同为包目录下一级，上溯级数不变，运行输出的基础文件夹仍为 `D:\data\code\deepseek-harness`。
- 链接有效性：遍历 `design/` 下全部 Markdown 的相对链接，逐个解析为绝对路径后检查存在性，失效数 0。
- 历史事实核对：机械替换一度把**从未存在过的路径** `src/dsh-versions/` 写进历史叙述与验证记录（见下），逐处改回 `scripts/dsh-versions/`，残留数为 0。

## 涉及文件

- [src/](../../src/)：六个脚本由 `scripts/` 移入
- [src/prompt.ts](../../src/prompt.ts)：新增 `terminalRows()` 如实读出终端高度，让兜底分支可达；删掉两处多余断言
- [src/versions.ts](../../src/versions.ts)：读 `package.json` 的 `version` 改为按 `unknown` 接住后再取字段
- [src/environment.ts](../../src/environment.ts)：基础目录注释里的路径层级说明
- [src/main.ts](../../src/main.ts)：用法注释改为新路径
- [package.json](../../package.json)：`files` 与 `versions` 脚本改为 `src/`
- [README.md](../../README.md)、[README.zh.md](../../README.zh.md)：运行命令与二次开发说明的路径
- 项目状态文档（中文、英文各一份）与 24 对变更记录：指向脚本的链接改为 `src/`；其中 4 对记录里叙述历史路径与验证命令的文字保持 `scripts/dsh-versions/` 原貌，因为那是当时的事实
