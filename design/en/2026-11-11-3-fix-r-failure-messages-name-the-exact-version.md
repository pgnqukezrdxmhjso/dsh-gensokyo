# `-r` failure messages name the exact version

## Direct cause

Starting an instance whose desktop app is not prepared used to say:

```
实例 sb 的桌面版尚未准备，无法通过 -r 启动
无参数启动管理器 -> 进入「版本管理」选中该版本，执行「构建桌面版」
```

The second line says "select that version" without saying which. Version management lists several versions at once, so the user arrives there unable to tell which one to pick — the message points at a route but not the destination.

`spaceNotBuilt` (the instance's dsh version is not built) had the same flaw: its second line only said "please build it in version management", leaving "it" to be inferred from the line above.

## Solution

1. `desktopNotReadyForRun` takes a `versionName` parameter and renders `进入「版本管理」选中 ${versionName}，执行「构建桌面版」`; the caller passes `config.version`.
2. `spaceNotBuilt`'s second line names the version too: `进入「版本管理」选中 ${versionName} 构建`; `SPACE_NO_VERSION_HINT` is deleted.
3. **The version appears exactly once**, on the second line in both cases; the first line only says what blocked the launch.

## Reasoning

**The version belongs to the "where to fix it" line, not the "what blocked it" line.** The first line's job is to let the user recognise that the desktop app, not the profile, is what stopped the launch; the second line's job is to give the concrete route. Writing it on both only says one value twice and costs two more columns on a wide terminal.

**Name the version instead of saying "that version".** A pronoun asks the user to build the connection themselves, and this screen is a terminal error — the user reads it to learn where to click next, not to perform another inference.

**Both fixed together.** In the same tool, having one message name the version and the next gesture at it makes the second feel like it is missing information.

## Verification

| Case | Output |
|---|---|
| Desktop app not prepared | `实例 sb 的桌面版尚未准备，无法通过 -r 启动` / `无参数启动管理器 -> 进入「版本管理」选中 v0.2.1-rc.2，执行「构建桌面版」` |
| Bound dsh version not built | `实例 sb 的 dsh 尚未构建` / `无参数启动管理器 -> 进入「版本管理」选中 v0.2.1-rc.2 构建` |
