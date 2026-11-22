# 上溯找基础文件夹时要确认 versions 是目录

## 直接原因

`detectBaseRoot` 从执行位置逐级上溯，取第一个含 `versions/` 的目录：

```ts
if (existsSync(join(dir, 'versions'))) return dir
```

`existsSync` 只看路径是否存在，同名的**普通文件**也算存在。

后果链：

1. 祖先目录里恰好有个名为 `versions` 的文件（某个项目的数据文件、导出文件都可能是这个名字）
2. 上溯在这里停下，把它当成基础文件夹
3. `versionsRoot()` 返回 `join(那个目录, 'versions')`——一个**文件路径**
4. `listLocalVersions` 的 `readdirSync(root)` 抛 `ENOTDIR`
5. 异常冒到 `main.ts` 顶层，进程以退出码 1 结束

实测：

| `versions` 的实际类型 | `existsSync` | `statSync().isDirectory()` |
|---|---|---|
| 目录 | true | true |
| 普通文件 | **true** | false |
| 不存在 | false | false |

## 解决方案

加一个判类型的辅助函数，`detectBaseRoot` 改用它：

```ts
function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}
```

`listLocalVersions` 的 `readdirSync` 另加一层 `try` 作为第二道防线——路径可能在判断与枚举之间被换成文件、或被独占。

## 思路

**「存在」与「是可用的目录」是两件事，而这里要的是后者。** `existsSync` 的语义就是「这个路径有没有东西」，它不回答「这东西能不能当目录用」。凡是接下来要 `readdir`、要往里写文件、要拼子路径的位置，判据都该是后者。

**这个错误的爆发点离原因很远，所以排查成本特别高。** 用户看到的是「启动就崩」，栈里是 `readdirSync` 的 `ENOTDIR`，而真正的问题是他某个祖先目录里有一个同名文件。中间隔着上溯、路径拼接、版本枚举三层，从报错信息推不回原因。

**上溯是「猜」，猜错时降级比崩溃好。** 这个函数的作用是推断「用户大概想在哪个树里干活」，推断本身没有权威性。找不到就返回执行位置、在本地新建一棵树，本来就是它设计的兜底方式；那么遇到「有个同名文件」时，正确做法是继续往上找或走兜底，而不是认下它然后在下一步崩掉。

**第二道防线不能省，因为文件系统随时可能变。** 判断与枚举之间隔着一次函数调用，在别的进程同时改目录结构时（换分支、清理脚本、同步工具）这段窗口足够让类型变掉。第一道拦住常见情形，第二道保证异常不会穿透到顶层。

## 验证

| `versions` 的实际类型 | `detectBaseRoot` 结果 |
|---|---|
| 目录 | 返回该目录（正常） |
| 普通文件 | 继续上溯（修复前：认下它） |
| 不存在 | 继续上溯，到根后返回执行位置 |

| 情形 | 修复前 | 修复后 |
|---|---|---|
| 祖先目录有 `versions` 文件 | `readdirSync` 抛 ENOTDIR，进程退出码 1 | 正常启动 |
| `versionsRoot()` 在判断后被换成文件 | 异常冒到顶层 | 返回空列表，当作没有本地版本 |
| `npx tsc --noEmit` | | 0 错误 |
| `npx oxlint src` | | 0 警告 0 错误 |
| `pnpm run build` | | 通过 |
| `pnpm verify` | | 11 项全过 |
