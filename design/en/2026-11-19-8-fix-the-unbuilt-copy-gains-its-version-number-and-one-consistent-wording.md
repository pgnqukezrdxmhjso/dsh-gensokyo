# The "未构建" copy gains its version number and one consistent wording

## Direct cause

`spaceNotBuilt`'s conclusion line dropped the version number even though the same function takes it as an equal argument:

```ts
`实例 ${spaceName} 的 dsh 尚未构建`,
`无参数启动管理器 -> 进入「版本管理」选中 ${versionName} 构建`,
```

The first line reads "实例 asd 的 dsh 尚未构建" — you cannot tell which version is unbuilt, and the version in the second line's "选中 v0.2.1-rc.2 构建" therefore has nothing to refer back to.

The same state also appeared under two spellings: "未构建" (three places) and "尚未构建" (four, including this one).

## Solution

1. The conclusion line gains its version number.
2. Everything unifies on "未构建", including two comments and the one-line failure reason in `local.ts`.

```ts
`实例 ${spaceName} 的 dsh ${versionName} 未构建`,
```

## Reasoning

**A parameter that arrives must be used.** `versionName` is already an argument of this function, yet the first line ignored it while the second used it as an object — the two lines therefore did not connect. In diagnostic copy, "which thing failed" is the primary fact; without it the user has to go compare for themselves.

**Parallel sentences must survive being read interchangeably.** One tool describes "this instance's version lacks some capability" in three ways: no desktop app, unbuilt, and does not support `--from-default-profile`. Two of them carried a version and one did not, so the unbuilt one read as if it were about the whole instance rather than one version.

**"尚未" and "未" mean the same thing; keep one.** Both negate; mixing them only makes the reader work harder. "未构建" is the more common spelling here, so it wins.

## Verification

| Case | Result |
|---|---|
| Launching an instance bound to an unbuilt version | Conclusion reads "实例 asd 的 dsh v0.2.1-rc.2 未构建", path reads "…选中 v0.2.1-rc.2 构建" |
| `-r` direct launch, same case | Logged failure reads "实例 asd 的 dsh v0.2.1-rc.2 未构建，缺少 <路径>，请先在「版本管理」构建" |
| Searching for `尚未构建` | 0 hits |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | Passes |
| `pnpm verify` | 11 checks pass |
