# GitHub 请求自动借用本地凭据

## 直接原因

匿名访问 GitHub REST 只有每小时 60 次额度，拉 tag 几次就会耗尽，之后所有网络功能都撞 403。

而用户机器上通常已经有 git 登录过的凭据（Git Credential Manager 里存着 token），能够直接借用——但没有代码去拿，所以即使有凭据也仍走匿名。

## 解决方案

新增 `src/base/credentials.ts` 的 `resolveGithubToken()`，按三层顺序解析：

1. 环境变量 `GITHUB_TOKEN`／`GH_TOKEN`
2. `git credential-manager get`（`GCM_INTERACTIVE=never` + 2 秒超时）
3. 空串（匿名）

`RepoRef` 增加 `token` 字段，请求头由新的 `headersOf()` 统一组装。`upstream.ts` 从常量 `UPSTREAM` 改成 `async upstream()`，token 解析一次后缓存。

## 思路

**绝不能用 `git credential fill`。** 这是本次唯一的技术难点，实测（本机，各 5~8 秒超时）得出的对比：

| 命令 | 有凭据的主机 | 无凭据的主机 |
|---|---|---|
| `git credential fill` | 立即返回 | **一直等到交互窗口** |
| `git credential-manager get` | 立即返回 | 立即返回 `fatal: Cannot prompt…`，退出码非 0 |

关键在于 `fill` 在无凭据时**设了 `GCM_INTERACTIVE=never` 与 `GIT_TERMINAL_PROMPT=0` 也拦不住**（测了 8 秒仍在等）。而 `get` 在这两个开关下直接报错退出，正好是「没有凭据」这个语义。若用 `fill`，管理器启动时可能弹窗或卡死——那比匿名更糟。

**两层兜底都要。** 交互开关负责「不弹窗」，2 秒超时负责「开关失效也不拖住启动」。任何异常（git 未装、helper 不存在、超时）一律退化为匿名，不向用户报错——没有凭据是正常情况。

**环境变量优先于 git。** 用户显式设的环境变量表达的是「给这个工具用」，而 git 里的凭据是给 git 用的，未必愿意被其他程序借走。顺序反映的是意图明确程度。

**token 放进 `RepoRef` 而不是加参数。** 所有请求都要用它，而 `RepoRef` 本来就随每次调用传递；再加一个参数会让两个请求函数各多一个形参，且容易漏传。请求头收进 `headersOf()`，两个请求点不会再各写一份。

**解析一次就缓存。** `git credential-manager get` 要起一个子进程，每次拉 tag 都跑一遍没有意义。解析失败时把空串也记下来，避免反复重试。

**界面上不提。** 用户不需要知道本次用的是哪种凭据。用上 token 是缩小失败概率的手段，不是需要他决策的事；而真失败时错误信息里本来就会写明额度性质。

## 额外收益

`upstream.ts` 原本是一个常量，这次改成函数之后，将来若要支持「用户在菜单里填写自己的仓库」也不必再改结构。

## 实测

| 场景 | 额度 | 结果 |
|---|---|---|
| 匿名（额度已耗尽） | 0/60 | 403 失败 |
| 带 token | **5000/5000** | ✅ 取到 37 个 tag |
| 再匿名 | 0/60 | 403 失败 |

端到端跑 `pnpm run manager`：主菜单正常显示「发现新版本：v0.2.1-rc.2 -> v0.2.1-rc.5」，没有 403。
