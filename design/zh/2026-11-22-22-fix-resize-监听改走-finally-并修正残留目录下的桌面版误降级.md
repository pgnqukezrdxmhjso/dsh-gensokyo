# resize 监听改走 finally，残留目录场景下不再误降级桌面版

## 直接原因

两处都是「条件只在某一种时序下成立」。

**一、`selectFrom` 的 `resize` 监听在异常路径上泄漏。**

```ts
const unwatch = this.terminal.watchResize(still)
const picked = await this.settle(...)   // 这里可能抛错
unwatch()                                // 抛错时跳过
```

而 `settle` 明确会重抛非预期错误：

```ts
if (name !== EXIT_PROMPT_ERROR) throw error
```

一旦抛出，`unwatch()` 被跳过，`resize` 监听留在 `process.stdout` 上。本层已退出，但回调仍指着这一帧的闭包，下一次尺寸变化会往已废弃的 `config` 上写。

同一项目里另外两处 `watchResize` 都是安全的：`pager.ts` 的撤销在 Promise 的 `finish` 里，`logview.ts` 的撤销在 `teardown` 里且有 `torn` 保护。只有这一处是裸写的配对。

**二、`cloneTag` 在残留目录场景下把「构建本体和桌面版」静默降级。**

| 步骤 | 代码 | 结果 |
|---|---|---|
| 1 | `stale = existsSync(target) && !await isCloneComplete(target)` | 判定为残留 |
| 2 | `rmSync(target)` | **目录被删掉** |
| 3 | `hasDesktop(target)` 查 `target/apps/desktop/package.json` | 目录已不存在，必然 false |
| 4 | `mode = 'build'` | 用户的选择被降级 |
| 5 | 提示「这个版本不含桌面版」 | **说错了** |

第 5 步的提示是错的：那个版本本来有桌面版，只是被打断的克隆没下下来。用户会以为这个 tag 就是不支持桌面版。

`design/zh/2026-11-06-1-feat-克隆选项改成四选一并分辨克隆是否完成.md` 的记录证明这个场景真实发生过（`v0.2.2-rc.1` 的 `.git` 建好但 `objects` 为空）。

## 解决方案

撤销走 `finally`：

```ts
let picked: PromptResult<T | symbol>
try {
  picked = await this.settle(...)
} finally {
  unwatch()
}
```

残留场景跳过桌面版检查：

```ts
const desktopAvailable = stale || this.desktop.hasDesktop(target)
```

## 思路

**释放语句的位置必须覆盖所有退出路径，包括异常。** 三个 `watchResize` 里只有这一个用裸的「注册 → await → 撤销」，因为另外两处天然有个收尾函数可挂。`finally` 是最小的改动：不改结构，只把撤销挪到无论正常还是异常都会经过的地方。

**残留目录的内容本来就不可信，据此判断等于拿废数据下结论。** `stale` 的定义是「目录在，但克隆没完成」，那种目录里的 `apps/desktop` 可能只下了一半、也可能根本没下到。用它判断「这个版本有没有桌面版」得不到任何可靠结论，而判断又发生在目录被删之后——必然得到 false。

**跳过检查而不是换一个检查源。** 另一个办法是克隆前先探远端（问 GitHub 那个 tag 有没有 `apps/desktop`），但那要多一次网络请求、还要处理请求失败；而真没有桌面版时，构建那一步会自己失败并说明，用户看到的结论一样准确。

## 验证

| 场景 | `mode` | 「不含桌面版」提示 |
|---|---|---|
| 目录完整且有桌面版 | `all` | 否 |
| 目录完整但无桌面版 | `build` | 是（正确） |
| 目录是残留（已删） | `all` | 否（修复前误报） |
| 选构建本体 + 残留 | `build` | 否 |

| 检查项 | 结果 |
|---|---|
| `settle` 抛错时 `unwatch` 是否执行 | 执行（`finally`） |
| `npx tsc --noEmit` | 0 错误 |
| `npx oxlint src` | 0 警告 0 错误 |
| `pnpm verify` | 11 项全过 |
