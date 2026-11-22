# 无状态代码移入 base 文件夹

## 直接原因

用户定下分类：「我只接受2种 被BeanHelper管理的实例 无状态的基础工具」，随后要求「无状态的代码放base文件夹」。

此前 `src/` 顶层混着两类东西：受容器管理的 Bean 文件，与整体无状态的工具文件（`args.ts`、`github.ts`、`keys.ts`），以及同一文件里既有 Bean 又有纯函数的混装（`versions.ts`、`prompt.ts`、`logview.ts`、`terminal.ts`、`environment.ts`、`space.ts`、`profiles.ts`）。

## 解决方案

新建 `src/base/`，把无状态工具全部移入；顶层只留 Bean。

| `base/` 文件 | 内容 | 来源 |
|---|---|---|
| `args.ts` | 命令行解析 | 整个文件搬入 |
| `github.ts` | tag 列表与 release 正文的 REST 请求 | 整个文件搬入 |
| `keys.ts` | 翻页界面的键位文案与 `pageHints` | 整个文件搬入 |
| `semver.ts` | `versionOfTag`、`isAlphaTag`、`latestStableTag` | 从 `versions.ts` 拆出 |
| `terminal.ts` | 终端行列数读取、`charWidth`、`titleBar`、`wrappedRows`、`listBudgetRows` | 从 `terminal.ts` 与 `prompt.ts` 拆出 |
| `runner.ts` | `RunRequest`、`RunOutcome`、`LogRunner`、`captureRunner`、`inheritRunner` | 从 `logview.ts` 拆出 |
| `naming.ts` | `isValidName`、`currentFolder`、`cliEntryOf`、`LocalVersion`、`DEFAULT_SPACE_NAME`、`DEFAULT_PROFILE_NAME`、`BUILTIN_PROFILE_NAMES` | 从 `environment.ts`、`space.ts`、`profiles.ts` 拆出 |

顶层保留的全是 Bean：`Environment`、`Terminal`、`StateStore`、`SpaceStore`、`ProfileStore`、`LocalOperations`、`Prompt`、`Pager`、`LogViews`、`VersionQuery`、四个 Controller，加 `main.ts`。

## 思路

**`base/` 的准入标准是「有没有实例状态」，不是「是不是函数」。** 上一轮定的两分法是「受容器管理的实例」与「无状态基础工具」，而后者与「是不是一个函数」并非同一件事：`isValidName` 是纯函数，`BUILTIN_PROFILE_NAMES` 是常量，`LoginVersion` 是接口，`RunRequest` 是协议——它们形态各异，共同点是**不持有任何跨调用存活的状态**。

**`LogRunner` 这类接口也进 `base/`，因为它描述的是能力而非视图。** 它是「日志去向」这个能力的协议，两个实现（`captureRunner`、`inheritRunner`）本身是无状态工厂，每次调用造一个新对象、不保留字段。协议与它的无状态实现放在一起，`local.ts`、`profiles.ts` 只依赖这一层就能跑子进程，不必知道日志界面怎么按键翻页。真正有状态的是 `LogViews`（视口、跟随位置、按键监听），它留在顶层。

**`LogView` 与 `LogCloseOutcome` 没进 `base/`，因为它们携带业务语义。** `LogView` 描述的是「屏幕上那个可翻的视图」，它的 `close()` 要等用户按键、`interrupted` 表示要结束整个脚本——这是有状态视图的契约，不是无状态工具。放进 `base/` 会让「无状态」这一层反过来携带业务语义。

**`listBudgetRows` 搬到 `base/terminal.ts` 后依赖方向仍是「有状态 → 无状态」。** 它只读 `process.stdout.rows` 与三个常量，不碰任何实例——是典型的无状态计算。搬到 `base/terminal.ts` 后，`base/` 内部自洽（它已经在那个文件里读 `FALLBACK_ROWS`），`prompt.ts` 反向 import 它，没有倒挂。

**`Terminal` 类与终端尺寸计算必须分开，因为同一个文件里一半该进 `base/`、一半不该。** 两者原本在同一个 `terminal.ts`：`terminalRows`、`charWidth`、`wrappedRows` 是纯计算，`Terminal` 管备用屏幕的进出与自有区域记账（持有 `ownedRows`、`cursorOnLastRow`、`owning` 三个字段）。这是本次拆分里最实质的一刀。导入时 `logview.ts` 还需要给 Bean 起别名 `ScreenTerminal`，因为它自己的 `@xterm/headless` 解构出了同名 `Terminal`。

**这次结构的可机械检查的不变量是两条计数为零。** `base/*.ts` 里 `export class` 与 `BeanHelper` 的出现次数为 0（即不持有状态、不依赖容器）；顶层文件的 `export function`/`export const` 为 0（即没有残留的无状态导出）。
