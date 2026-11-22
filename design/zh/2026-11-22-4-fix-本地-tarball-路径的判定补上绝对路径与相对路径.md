# 本地 tarball 路径的判定补上绝对路径与相对路径

## 直接原因

`pluginSource` 的判定顺序是：先看 `file:`／`link:` 前缀，再排除裸路径，然后判 git 写法，最后剩下的当 npm 包名。问题出在第二段的判据：

```ts
if (trimmed.startsWith('.') || /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith('/')) return 'other'
```

这一条把本地路径**一律**判成 `other`，包括以 `.tgz` 结尾的那些。而 `other` 来源在界面上拿不到任何版本列表，用户看到「没有可选的版本」，不知道原因。

同时它又漏掉两种写法：

| 输入 | 修复前 | 后果 |
|---|---|---|
| `/abs/pkg-1.0.0.tgz` | `other` | 绝对路径的本地包没有版本列表 |
| `D:\a\pkg.tgz` | `other` | Windows 绝对路径同理 |
| `./pkg-1.0.0.tgz` | `npm` | 被当成包名拿去 registry 查 |

第三条最糟：`./pkg-1.0.0.tgz` 落在最后的 `return 'npm'`，界面会拿这串字符去 registry 查一个不存在的包，报「查不到可用版本」——把 spec 写错伪装成了网络问题。

## 解决方案

在 npm 兜底之前加两条显式分支，并复用已经算好的 `isTarball`：

```ts
if (isAbsolute(trimmed)) return isTarball ? 'fileTgz' : 'other'
if (trimmed.startsWith('.')) return isTarball ? 'fileTgz' : 'other'
```

## 思路

**绝对路径本来就是合法输入，`other` 是错的。** dsh 的 `parseInstallSpec` 接受 `file:` 或绝对路径两种本地写法，且只接受绝对路径（相对路径会被它直接拒绝）。因此 `dependencies` 里出现绝对路径的 `.tgz` 是完全正常的，那种来源该能列版本、能升级。

**相对路径必须显式拦下，因为它的兜底去向是 npm。** 判定链的最后一句是 `return 'npm'`，任何没被前面几条命中的输入都会落进去。`./x.tgz` 不满足 `isAbsolute`，若不加这条分支就会一路滑到 npm，把一个明显的路径当成包名。

**两条分支都不判 `isTarball` 以外的细节，是因为 `isTarball` 已经剥过前缀与 `#` 后缀。** `tarballPathOf` 先去掉 `file:`／`link:` 和 `#` 之后才判后缀，因此 `./x.tgz#abc` 这种带 pnpm ref 的写法也能认出来。

**相对路径判成 `fileTgz` 而不是 `other`，是为了让它走到「扫同目录」那条路。** 那样 `tgzVersions` 会尝试从 `dirname` 解析目录；虽然相对路径下 `dirname` 可能是 `.`，但那条路径自身已有 `isAbsolute` 检查会直接返回空列表，不会误扫管理器的工作目录。

## 验证

| 输入 | 修复前 | 修复后 |
|---|---|---|
| `file:/abs/x-1.0.0.tgz` | fileTgz | fileTgz |
| `/abs/x-1.0.0.tgz` | other | fileTgz |
| `D:\a\x.tgz` | other | fileTgz |
| `./x-1.0.0.tgz` | npm | fileTgz |
| `../x-1.0.0.tgz` | npm | fileTgz |
| `./localdir` | npm | other |
| `semver` | npm | npm |
| `@scope/pkg` | npm | npm |
| `github:o/r` | github | github |
| `git+https://github.com/o/r` | github | github |
| `https://example.com/x.tgz` | other | other |
| `file:/abs/pkg` | other | other |
| `npx tsc --noEmit` | | 0 错误 |
| `npx oxlint src` | | 0 警告 0 错误 |
