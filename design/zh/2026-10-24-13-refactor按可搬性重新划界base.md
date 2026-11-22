# 按「能否整体搬到另一个插件」重新划界 base 文件夹

## 直接原因

用户先指出「args.ts也不base啊」，随即给出可操作的做法：「github.ts你可以把参数拆除去吗」。

上一轮我只按「有没有状态」把文件塞进 `base/`，结果把 `args.ts`、`keys.ts`、`naming.ts`、`semver.ts`、`github.ts` 都放了进去。这些文件虽然无状态，却全是**本项目专属知识**：`args.ts` 解析本工具独有的 `-r`/`-t`/`--root`/`--cwd`，`keys.ts` 是中文界面文案，`naming.ts` 有 `BUILTIN_PROFILE_NAMES` 与默认实例名，`semver.ts` 围绕 `dsh-` 这个上游 tag 前缀，`github.ts` 写死了仓库地址。

## 解决方案

按隔壁 `dsh-llm-codebuddy-power/src/base/` 的实际判据重新划界——那个项目的 `wireProtocol.ts` 写明「**只放与业务无关的那部分**……三个文件放在一起即可整体搬到另一个插件，不需要改动」。

**`base/` 只剩三个文件**（可整体搬走、不需要改动）：

| 文件 | 内容 |
|---|---|
| `terminal.ts` | 终端行列数读取、`charWidth`、`titleBar`、`wrappedRows`、`listBudgetRows` |
| `runner.ts` | `RunRequest`/`RunOutcome`/`LogRunner` 协议，与 `captureRunner`/`inheritRunner` 两个工厂 |
| `github.ts` | GitHub REST 封装，**仓库与 User-Agent 提成 `RepoRef` 参数** |

**移回顶层**：`args.ts`、`keys.ts`、`naming.ts`、`semver.ts`、`github.ts` 的仓库常量改为新增的 `upstream.ts`（`UPSTREAM: RepoRef`）。

## 思路

**「无状态」不足以作为 `base/` 的判据，因为它说不出「搬走还能不能用」。** 无状态只说明它不持有跨调用的数据，但 `args.ts` 里 `-r`/`-t`/`--root`/`--cwd` 这组参数是本工具自己定义的契约，换个工具就是纯噪音；`keys.ts` 的「已到顶」「已到底」是中文界面文案，搬到别的插件要么不适用、要么得翻译。把这类文件放进 `base/`，会让「基础件」这一层充满只对本项目成立的假设——而基础件存在的意义恰恰是「搬走就能用」。

**判据因此是：把文件整个复制到另一个插件，不改一行能否工作。** `terminal.ts` 能（终端就是终端）、`runner.ts` 能（子进程日志去向与业务无关）、`github.ts` 在把仓库参数化后能。

**`github.ts` 值得参数化而不是移回顶层，因为它封装的是 GitHub 侧的共性。** 它封装的是 GitHub REST 的两个通用动作——「列某个仓库的 tag」「取某个 release 的正文」，翻页、`User-Agent`、`Accept: application/vnd.github+json`、401/403 的错误体处理都与本项目无关。把这层留在 `base/` 有实际价值：将来别的插件要读 release 正文不必重写。代价只是调用方多传一个 `RepoRef`，而那本来就该由调用方决定。

**`upstream.ts` 单独成一个文件，为的是把「配置」从「编排」里分出来。** 「本工具绑定的上游仓库」是一个独立的事实，控制器只是使用它；写成模块级常量后，将来若要支持 `--repo` 之类的参数，改这一处即可。放 `controllers.ts` 里则会让那个文件同时承担两种职责。

**`semver.ts` 移回顶层，因为它的三个函数都绑在 `dsh-` 这个前缀上。** `versionOfTag` 剥这个前缀、`isAlphaTag` 判 `-alpha`、`latestStableTag` 组合两者。若不剥前缀它就无事可做，而那前缀是本项目上游仓库的发布命名。要让它通用就得把前缀也提成参数，那就成了一个三行函数带一个必填参数的形状，不值当；不如老实留在顶层。

**可机械检查的不变量**：`base/*.ts` 里不出现 `export class`、`BeanHelper`，也不出现 `deepseek-harness`、`BUILTIN_PROFILE_NAMES`、`DEFAULT_SPACE_NAME` 这类本项目专属名字（JSDoc 示例也不例外）。
