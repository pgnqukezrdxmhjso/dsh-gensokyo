# 2026-10-04-2-refactor-脱离dsh工作区成为独立项目

## 直接原因

用户要求让管理器的依赖脱离 dsh 工作区，使它成为一个能单独运行的项目。

## 解决方案

在管理器目录新增 `pnpm-workspace.yaml`，声明本目录不是 dsh 工作区的成员（`packages: []`）。此后本目录里执行的 `pnpm install` 只装本目录的依赖、只写本目录的 `pnpm-lock.yaml`，与 dsh 检出根互不影响。

## 思路

- 目标是本仓库不再寄生：改由本仓库自己的 lock 与 `node_modules` 决定装什么、装哪个版本。位置仍留在 `packages/my/`，因为要在 `versions/` 里管理版本就必须在这里；`verify` 也留在这里，它依赖同级 base，是给插件开发者的门禁，普通使用者不需要。
- 问题出在 dsh 根的成员表。根 `pnpm-workspace.yaml` 的 `packages/*/*` glob 也会匹配到本目录，pnpm 因此把本目录当作工作区成员：依赖装到 dsh 检出根部、由根 lock 统一管理，本目录的 `node_modules` 里的条目全是指向根 `.pnpm` 的符号链接。脱离了 dsh 就无法安装与运行。
- 用「离得最近的 `pnpm-workspace.yaml` 即工作区根」这一规则解决。在本目录放一份空的成员表，pnpm 就把本目录当作独立根。这比让 pnpm 忽略工作区更贴合意图：声明「这里是独立根」说的是本目录是什么，而 `ignore-workspace` 说的是不理会外面的配置，属于绕过。
- 这个声明的作用范围**只限本目录内发起的命令**。从 dsh 根发起的 `pnpm install` 仍按根的成员表扫描，会把本目录登记进根 lock —— 成员归属由根决定，子目录改不了。因此「本目录能独立安装运行」与「根 lock 里仍有本目录」是同时成立的两件事，不矛盾。
- 判断是否真的独立，看 `require.resolve` 给出的**绝对路径**，而不是 `node_modules` 里的相对链接目标。相对链接 `…\.pnpm\semver@7.8.5\…` 在本目录与 dsh 根下写法相同，无法据此区分依赖实体在哪（这一点在排查中先看错了一次）。同理，从根执行 `pnpm ls -r` 会把本目录列出来，但那只是按 glob 扫描目录，不反映依赖的安装归属，不能作为未脱离的证据。
- 判断依据：`tsx` 解析到 `packages/my/dsh-version-manager/node_modules/.pnpm/tsx@…/…`（本目录装的是 4.23.15，dsh 根那份是 4.22.4）才算独立。
- 迁移过程中曾在 dsh 检出根留下痕迹：根 `package.json` 里多了一行 `@types/semver`（由早期为 base 引入类型声明时用 `pnpm add -w` 造成，pnpm 顺带按字母序重排了整个 `devDependencies`），根 `pnpm-lock.yaml` 因此出现 600 余行改动并含一条指向本目录的工作区条目。`package.json` 已还原；根 lock 保留登记了 `packages/my/` 下各项目的那一份，因为那反映「这些项目已在本检出里安装过」的实际状态，还原反而会退回未登记的状态。

## 验证

- 独立安装：在本目录执行 `pnpm install` 后，`require.resolve('tsx/package.json')` 得到本目录下的绝对路径，本目录有 `pnpm-lock.yaml`（649 行）与自己的 `node_modules/.pnpm`。
- 隔离对照（统一初始条件：删光 `packages/my/` 下全部 `node_modules`、把根 lock 还原，然后一次只装一个项目、每次装前重新还原根 lock）：

  | 项目 | 有 `pnpm-workspace.yaml` | 根 lock | 自身 `.pnpm` |
  | --- | --- | --- | --- |
  | dsh-pgnqukezrdxmhjso-base | 无 | 被改动 | 无 |
  | **dsh-version-manager** | **有** | **未改动** | **有** |
  | dsh-ui-fortifier | 无 | 被改动 | 无 |
  | dsh-prompt-file-injector | 无 | 被改动 | 无 |
  | dsh-llm-codebuddy-power | 无 | 被改动 | 无 |

  分界线恰好是这个文件：只有本目录在自身安装时不改动根 lock，也只有本目录有自己的 `.pnpm`。
- 不对称的两半（本目录无 `node_modules` 时）：在本目录执行 `pnpm install` 不影响根 lock；从 dsh 根执行 `pnpm install` 会把本目录登记进根 lock。前者说明声明对自身生效，后者说明它管不了从根发起的扫描。
- 对照实验（确认是哪个文件起作用）：同时删掉 `pnpm-workspace.yaml` 后，`tsx` 解析回 `versions/current/node_modules/.pnpm/tsx@4.22.4/…`（根 hoist 的版本），即退回寄生状态。
- 类型检查 0 errors；oxlint 在 90 条规则下 8 个文件 0 warnings 0 errors；`pnpm verify` 11/11 通过；`pnpm versions` 正常运行。

## 涉及文件

- [pnpm-workspace.yaml](../../pnpm-workspace.yaml)：新增，声明本目录不是 dsh 工作区成员
- [pnpm-lock.yaml](../../pnpm-lock.yaml)：新增，本仓库自己的依赖版本锁定
- [README.md](../../README.md)、[README.zh.md](../../README.zh.md)：安装与二次开发的说明改为在本目录安装
- 项目状态文档（中文、英文各一份）：宏观描述补上「独立项目」这一事实
