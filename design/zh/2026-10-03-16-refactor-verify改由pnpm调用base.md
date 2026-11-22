# 2026-10-03-16-refactor-verify改由pnpm调用base

## 直接原因

base 把 `verify` 改写成了 TypeScript 并移入 `src/`，本仓库原先指向 `../dsh-pgnqukezrdxmhjso-base/verify.mjs` 的指令随之失效。用户要求插件侧的调用改为 pnpm 命令，由 base 自己控制指令内容。

## 解决方案

`verify` 指令由 `node ../dsh-pgnqukezrdxmhjso-base/verify.mjs` 改为 `pnpm -C ../dsh-pgnqukezrdxmhjso-base run verify`。

## 思路

- 目标是这一个指令不再随 base 的内部结构变化而改动。
- 原来的写法把 base 的**文件名**写进了本仓库：base 只要把 `verify.mjs` 改名、移入 `src/` 或换成 TypeScript，本仓库就必须跟着改。改成 pnpm 调用后，本仓库只说「跑 base 的 verify」，至于它是 `.mjs` 还是 `.ts`、在根目录还是 `src/` 下、要不要 tsx，全是 base 的事。
- 不用 `bin`（如 `dsh-verify`）是因为它要求把 base 声明为依赖，而用户明确要求不引入依赖。这是本次唯一的方案限制。
- base 侧改用 `INIT_CWD` 而非工作目录取被校验的插件：经 pnpm 调用时工作目录会变成 base，只有 `INIT_CWD` 保留发起调用的本仓库目录，归属因此仍然正确。

## 验证

- `pnpm verify` 输出 `verify: 11 check(s) passed`、退出码 0。
- 归属正确性：verify 打印的首行为 `verify: packages/my/dsh-version-manager`，确认校验的是本仓库而不是 base。

## 涉及文件

- [package.json](../../package.json)：`verify` 指令改为 pnpm 调用
