# GitHub spec 里取出的两段名字要过字符白名单

## 直接原因

`githubSlug` 用四条例正则从 spec 里取出 `owner` 与 `repo`，而 `[^/]+` 允许任何非斜杠字符。取出的结果会被拼成地址：

```
https://raw.githubusercontent.com/<owner>/<repo>/HEAD/package.json
```

交给 URL 解析后，畸形的名字会把地址解析到别处。实测：

| 输入 | 取出的两段 | 解析出的地址 |
|---|---|---|
| `github:owner/..` | `owner` / `..` | `raw.githubusercontent.com/HEAD/package.json`（仓库名被吃掉） |
| `github:owner/.` | `owner` / `.` | 同上 |
| `github:owner/repo?x=1` | `owner` / `repo?x=1` | 路径只到 `/owner/repo`，`?x=1` 变成 query |

两种都是**安静地查了别的地址**：不报错，只是取回的版本号属于另一个东西，或者干脆 404 被当成「查不到」。

第二种在真实输入里更容易出现——用户手写依赖时带 `?` 是常见习惯。

## 解决方案

四条例正则的结果统一交给一个校验函数：

```ts
function slugOf(owner: string | undefined, repo: string | undefined): string | undefined {
  if (owner === undefined || repo === undefined) return undefined
  const allowed = /^[A-Za-z0-9._-]+$/
  if (!allowed.test(owner) || !allowed.test(repo)) return undefined
  // `.` 与 `..` 不是仓库名，但它们符合上面那条白名单，因此单独挡掉——它们会改变 URL 的路径层级。
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return undefined
  return `${owner}/${repo}`
}
```

## 思路

**GitHub 的账号名与仓库名有明确字符集，超出它的一定是 spec 写错了。** 账号名只允许字母、数字、连字符；仓库名另外允许下划线与点。因此出现 `?`、空格、`#` 这类字符时，不是「有个特殊的仓库名」，而是输入本身有问题。判成「取不出」比拼一个错地址更接近事实。

**`.` 与 `..` 必须单独挡，因为它们在白名单里。** 这两个串由 `.` 组成，天然通过字符白名单，但它们作为路径段有特殊含义，会把上一级取代掉。这是「字符合法但语义危险」的一类，白名单挡不住。

**返回 undefined 而不是抛错，因为「取不出」在这个调用链上已有去处。** `githubVersion` 拿到 undefined 就跳过这个插件继续下一个，行为与「网络不通」一致。加一个异常类型只会让调用方多一层判断，而它对用户没有额外信息。

**四条例正则共用一个校验，是因为截断点相同。** 它们的差异只在「怎么从各种写法里剥出两段」，剥出来之后该怎么用是完全一样的。分开写会让将来加字符集规则时要改四处。

## 验证

| 输入 | 修复前 | 修复后 |
|---|---|---|
| `github:owner/repo` | `owner/repo` | `owner/repo` |
| `github:owner/repo.git` | `owner/repo` | `owner/repo` |
| `github:my-org/my_repo.js` | `my-org/my_repo.js` | `my-org/my_repo.js` |
| `github:owner/repo#frag` | `owner/repo` | `owner/repo` |
| `github:owner/..` | `owner/..` | undefined |
| `github:owner/.` | `owner/.` | undefined |
| `github:owner/repo?x=1` | `owner/repo?x=1` | undefined |
| `github:own er/repo` | `own er/repo` | undefined |
| `git@github.com:owner/repo.git` | `owner/repo` | `owner/repo` |
| `git+https://github.com/owner/repo` | `owner/repo` | `owner/repo` |
| `https://github.com/owner/repo` | `owner/repo` | `owner/repo` |
| `https://github.com/owner/repo/tree/main` | undefined | undefined |
| `npx tsc --noEmit` | | 0 错误 |
| `npx oxlint src` | | 0 警告 0 错误 |
| `pnpm verify` | | 11 项全过 |
