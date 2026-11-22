# 改 profile 名时写配置失败要把目录改回去

## 直接原因

`renameExistingProfile` 分两步改名：先搬目录，再改 `space.json` 里的键。

```ts
const moved = profile.onDisk ? await this.profileStore.renameProfileDir(...) : true
if (!moved) { /* 报错返回 */ }
await this.spaceStore.renameProfileKey(space.name, config, profile.name, name)
```

第二步没有任何保护。写盘失败时异常冒到 `main.ts` 的顶层 `catch`，进程以退出码 1 结束，而此刻磁盘上目录已经叫新名字、配置里还是旧名字。

下次启动时 `listSpaceProfiles` 取两者的并集，于是同一个 profile 显示成两条：旧名那条配置齐全但目录不在（不可启动），新名那条目录在但配置里没有（参数全空）。两条都不是可用的状态。

## 解决方案

把第二步包进 `try`，失败时把目录改回去：

```ts
try {
  await this.spaceStore.renameProfileKey(space.name, config, profile.name, name)
} catch {
  if (profile.onDisk) await this.profileStore.renameProfileDir(space.name, name, profile.name)
  this.terminal.writeLines([PROFILE_RENAME_ROLLED_BACK])
  ...
}
```

回滚失败时同样只报「修改失败：配置未能写入，目录未改动」，不向用户说明是哪个目录没改回去。

## 思路

**回滚大概率成功，因为刚刚验证过一次同样的能力。** 走到这一步意味着 `renameProfileDir` 里的复制与删除都成功了，磁盘的读写权限、可用空间、路径合法性刚刚都被验证过。回滚做的是同一批操作，失败概率远低于冷启动时直接尝试。

**即使回滚也失败，结果不比不回滚更差。** 极端情况下留下的仍是「目录新名 + 配置旧名」，与完全不做回滚时一模一样。因此这一步只可能改善结果，不存在引入新失败形态的风险。

**不告诉用户哪个目录没改回去。** 目录名与配置键是两份内部数据，这层关系不该让用户知道；说出去他也没有处置手段。统一按「没改成」报告，下一轮列表照常重画，用户看到的就是旧名字还在。

**两种失败用同一句文案。** 「目录已还原」在「本来就没有目录」（默认 profile 首次启动前）的情况下并不成立，而「目录未改动」两种情形都准确。

## 验证

| 情形 | 磁盘目录 | 配置键 | 用户看到 |
|---|---|---|---|
| 正常 | 新名 | 新名 | 回列表，名字已变 |
| 写配置失败、回滚成功 | 旧名 | 旧名 | 修改失败：配置未能写入，目录未改动 |
| 写配置失败、回滚也失败 | 新名 | 旧名 | 同上（与不回滚时相同） |
| 目录不存在（无目录可搬） | — | 旧名 | 同上 |
| 搬目录就失败 | 旧名 | 旧名 | 修改失败：目录可能已不存在 |
| `npx tsc --noEmit` | | | 0 错误 |
| `npx oxlint src` | | | 0 警告 0 错误 |
| `pnpm run build` | | | 通过 |
