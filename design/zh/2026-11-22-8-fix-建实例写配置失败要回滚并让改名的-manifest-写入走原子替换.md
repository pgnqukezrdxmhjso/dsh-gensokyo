# 建实例写配置失败要回滚，改 profile 名写 manifest 要原子替换

## 直接原因

两处写入的失败处理与同文件的其它写入不一致。

`createSpace` 有两条失败路径，处理方式不同：

```ts
try {
  cpSync(copyFrom, data, ...)
} catch {
  rmSync(this.spaceRootOf(name), { recursive: true, force: true })
  return false
}
...
await this.writeConfig(name, { ... })   // 没有任何保护
```

复制失败会回滚并返回 `false`，写配置失败则把异常抛给调用方。而调用方是按布尔值决定提示哪一句的，异常会冒到 `main.ts` 顶层、进程以退出码 1 结束。留下的是一个目录已建好、配置没写的实例：`listSpaces` 会把它列出来，点进去显示「配置读取不出来」。

`syncManifestName` 用 `writeFileSync` 直接写 `package.json`：

```ts
writeFileSync(path, `${JSON.stringify({ ...parsed, name: `dsh-profile-${name}` }, null, 2)}\n`, 'utf8')
```

而 `plugins.ts` 的 `writeManifest` 写的是**同一个文件**，用的是 `writeJsonAtomic`，它那里的注释写明了理由：「直接 `writeFileSync` 会先截断再写，中途断电或进程被杀就留下半个 JSON，而那个文件是 dsh 启动时必读的 manifest」。

## 解决方案

`createSpace` 的写配置包进 `try`，失败时按复制失败同样的方式回滚：

```ts
try {
  await this.writeConfig(name, { ... })
} catch {
  rmSync(this.spaceRootOf(name), { recursive: true, force: true })
  return false
}
```

`syncManifestName` 改用 `writeJsonAtomic`，并因此变成异步；它的调用点 `renameProfileDir` 一并改异步，两处外部调用点补 `await`。

## 思路

**两条失败路径必须对称，否则调用方无从判断。** `createSpace` 的返回类型是 `Promise<boolean>`，两个调用点都写成 `if (await createSpace(...)) 成功 else 失败`。一条路径返回 `false`、另一条抛异常，同一个失败在调用方那里就成了两种表现。

**回滚的理由与复制失败完全相同。** 留下一个没有配置的实例目录，与留下一个复制了一半的数据目录，对用户是同一件事：列表里多出一个打不开的条目。既然复制失败要清，写配置失败也要清。

**`syncManifestName` 改用原子写，不是因为它的内容更重要，而是因为它是同一个文件。** 同一份 `package.json` 由两个模块写，其中一个做了原子替换、另一个直接截断，那么「断电时会不会留下半个 JSON」这件事就取决于最后写它的是谁。这种不一致本身就是缺陷。

**`syncManifestName` 失败仍然不报错。** 那个字段不影响 dsh 解析（dsh 按目录名认 profile），目录已经搬好了，为了 manifest 里一个给人看的名字让整个改名失败并不划算。改用原子写只是降低「写坏」的概率，不改变失败的处置方式。

**两处 `await` 是异步化的必要连带。** `renameProfileDir` 从同步改异步后，`const moved = ... ? renameProfileDir(...) : true` 里的 `moved` 会变成 Promise，`!moved` 恒为 `false`，改名失败的提示永远不会显示。这类位置类型检查不报错。

## 验证

| 情形 | `createSpace` 结果 |
|---|---|
| 正常 | `true`，目录与配置都在 |
| 复制数据失败 | `false`，目录被清掉 |
| 写配置失败 | `false`，目录被清掉（修复前：抛异常） |

| 情形 | `syncManifestName` 结果 |
|---|---|
| manifest 正常 | 用原子替换写入 `name` |
| manifest 缺失或坏掉 | 静默跳过，改名仍算成功 |
| 写入中途进程被杀 | 磁盘上要么是旧内容要么是新内容，不会是半个 JSON |

| 检查项 | 结果 |
|---|---|
| 全项目 `writeFileSync` 剩余 | 5 处，均为启动脚本、exe 复制、临时脚本、git 配置 |
| `renameProfileDir` 的两处调用点 | 都有 `await`，oxlint 不报警 |
| `npx tsc --noEmit` | 0 错误 |
| `npx oxlint src` | 0 警告 0 错误 |
| `pnpm run build` | 通过 |
| `pnpm verify` | 11 项全过 |
