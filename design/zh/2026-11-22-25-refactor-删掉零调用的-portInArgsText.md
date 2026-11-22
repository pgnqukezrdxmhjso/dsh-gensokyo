# 删掉零调用的 portInArgsText

## 直接原因

`space.ts` 里有一个 `portInArgsText(text: string)`：接收参数文本，内部先 `splitArgsText` 再取 `--port`。

全项目搜索确认：**只有它自己的定义，零调用**。

而真正生效的是 `base/port.ts` 的 `portInArgs(args: string[])`，由 `local.ts` 的 `applyPort` 使用。两者功能重复、签名不同：

| 位置 | 签名 | 是否在用 |
|---|---|---|
| `space.ts` `portInArgsText` | `(text: string)` | 否 |
| `base/port.ts` `portInArgs` | `(args: string[])` | 是 |

## 解决方案

删除 `portInArgsText`。

## 思路

**留着它不只是「多一段无用代码」，还会误导后续修改。** 有一轮修 `base/port.ts` 的 `portInArgs`（把「取第一个 `--port`」改成「取最后一个」，与 dsh 用的 commander 一致）时，这两个函数的存在意味着：有人若误改了没在用的那个，改动看似完成、行为一点没变；反过来若只修了在用的那个而没删这个，下一个读到它的人会以为「取第一个」才是本项目的规则。

**判据按 `import` 语句与调用点，不按文本出现次数。** 这个函数名在 `space.ts` 内部出现一次（定义处），全项目其他地方一次都没有，因此不是「跨文件无人用但本文件内还在用」的情形——那就是死代码。

## 验证

| 检查项 | 结果 |
|---|---|
| 全项目 `portInArgsText` 出现次数 | 0（删除后） |
| `base/port.ts` 的 `portInArgs` 仍被 `local.ts` 使用 | 是 |
| `npx tsc --noEmit` | 0 错误 |
| `npx oxlint src` | 0 警告 0 错误 |
| `pnpm run build` | 通过 |
| `pnpm verify` | 11 项全过 |
