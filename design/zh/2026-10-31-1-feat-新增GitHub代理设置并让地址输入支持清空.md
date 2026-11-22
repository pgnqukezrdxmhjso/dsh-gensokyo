# 新增 GitHub 代理设置，两个地址输入框支持 `:e` 清空

## 直接原因

`git clone` 与 `dsh plugin add github:…` 在本机常常连不上 GitHub，而工具里没有任何地方能设置替代通道。实测直连 `github.com` 约每 6 次只有 1 次成功，其余在 TLS 握手阶段就以 `SSL_ERROR_SYSCALL` 失败。更糟的是这类连接层失败也会走到凭据询问那条路上，于是 CLI 环境里会弹出登录窗口，而用户对公开仓库的只读操作本来不需要认证。

## 解决方案

主菜单新增第三项设置「GitHub 代理」，把前缀写进 `manager/gitconfig` 的 `[url "…"]` 节，并通过 `GIT_CONFIG_GLOBAL` 指给所有子进程：

- `state.ts` 新增 `githubProxy` 字段，读写语义与 `electronMirror` 一致（缺字段按地区给默认值，`''` 是显式选择不用代理）。
- 新增 `src/gitconfig.ts` 的 `GitProxyConfig`：只维护 `[url "…"]` 一节，其余内容原样保留；清空时只删这一节、文件留着。
- `base/proxy.ts` 新增 `githubProxyDefault()`（中国区 `https://gh-proxy.org/`）与 `gitProxyEnvironment()`，后者除 `GIT_CONFIG_GLOBAL` 外还写入 `credential.helper=''`、`GIT_TERMINAL_PROMPT=0`、`GIT_ASKPASS=echo`、`GCM_INTERACTIVE=never`。
- `applyProxy()` 末尾调用这两者，与既有的 `ELECTRON_MIRROR` 同一处，因此 `git clone` 与 pnpm 的 git 解析一起覆盖。
- `prompt.ts` 的 `askText` 新增 `clearable` 参数与 `TextResult` 返回类型，认 `:e`；`mirrorPromptNote` 与新的 `githubProxyPromptNote` 都把 `:e 清空` 写进说明。

## 思路

**只有 git 配置能同时覆盖两条下载路径。** `git clone` 由 git 自己发请求，`dsh plugin add` 由 pnpm 内部的 git 解析发请求，两者都不经过本工具的代码——在代码里改 URL 只能覆盖本工具自己发的 `fetch`。而 `GIT_CONFIG_GLOBAL` 把一份独立配置指给子进程，既覆盖两者，又不必读写用户的 `~/.gitconfig`。

**用独立配置文件而不是 `git config --global`。** 写全局配置会影响用户所有 git 仓库，且工具被强杀时留在那里；独立文件的作用范围严格限定在本工具的子进程内，崩溃也不会留下痕迹——因为它本来就在工具自己的目录里。

**只维护一节、清空时留文件。** 用户可能想自己往这份配置里加镜像或别的设置，覆盖整个文件等于把他的改动冲掉。因此增删都限定在 `[url "…"]` 这一节；清空时文件保留，让「这里被本工具写过」在磁盘上可见。

**不弹登录靠清空 `credential.helper`，不靠 `GIT_CONFIG_NOSYSTEM`。** 后者把系统配置整体当不存在，连带丢掉 `core.autocrlf`（Windows 行尾转换）、`filter.lfs`（LFS 大文件）与 `sslCAInfo`（证书路径）——实测屏蔽后 LFS 过滤器直接消失，仓库若用 LFS 会检出成指针文件。而命令行的 `GIT_CONFIG_COUNT/KEY_0/VALUE_0` 只覆盖 `credential.helper` 一项，实测 `core.autocrlf` 与 `filter.lfs` 都还在。两者都能挡住那个会弹窗的 credential manager，因此选影响小的。

**三个「不弹登录」的变量与代理无关，无条件设置。** 网络不稳时连接层失败也会走到凭据询问上，而用户是否配了代理与这件事无关。因此即使代理为空，这四个变量也照写。

**前缀直接前置，所以末尾符号必须交代清楚。** 拼法是 `<前缀>https://github.com/`：前缀式代理（`https://gh-proxy.org/`）与查询参数式代理（`https://xx.com/?url=`）都靠这一条覆盖。少了结尾符号会拼出畸形地址，且一路不会有任何报错，因此把「末尾需带 / 或 =」写进输入框上方的说明，而不是让它成为用户自己踩出来的坑。

**`:e` 与「留空回车」必须是两件事。** 留空回车要的是「恢复地区默认值」，`:e` 要的是「设成空」。中国区这两者结果不同（默认有值 vs 空串），非中国区相同——正因为在中国区不同，才不能把它们做成一件事。`askText` 因此返回一个带 `cleared` 标志的 `TextResult`，而不只看 `value` 是否为空串。

**`:e` 只在明确打开 `clearable` 的输入框里生效。** 名字类输入框的空是非法值，认了 `:e` 只会造出一条走不通的路；而代理与镜像的「空」本身就是有意义的值。

## 额外收益

`editElectronMirror` 原先改完值不重算环境变量，要等下一次 `applyProxy()`——而那只在启动时和切代理时调用。因此改了镜像不重启就不生效。这次一并调用了 `applyProxy()`，改完立即作用于后续子进程。
