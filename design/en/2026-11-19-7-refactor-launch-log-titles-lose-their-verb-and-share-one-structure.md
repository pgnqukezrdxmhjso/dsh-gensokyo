# Launch log titles lose their verb and share one structure

## Direct cause

Both launch log views — one for a profile, one for the desktop app — carried the verb "启动" in their titles:

```
启动 asd (profile: web，版本: v0.2.1-rc.2，端口: 3081)
桌面版 asd（v0.2.1-rc.2）
```

Both views stay open long after the target is up: a web service never exits on its own, and the Electron window lasts until it is closed. The title is fixed the moment `openLogView(title)` runs and never changes afterwards, so the service has long been running while the title still says "启动". The bottom status line simultaneously reads `运行中 · 跟随`, and the two disagree about the same fact.

The structures differed too: the profile line read "instance + details in parentheses", the desktop line "type + instance + version".

## Solution

1. `launchTitle` loses its `启动 ` prefix. That reduces it to an identity function, so it is deleted outright and the call site uses `launchLabel(...)` directly.
2. `desktopLogTitle` becomes `${spaceName} ${DESKTOP_TITLE}（${versionName}）`, with the instance name first.

```
asd (profile: web，版本: v0.2.1-rc.2，端口: 3081)
asd 桌面版（v0.2.1-rc.2）
```

## Reasoning

**The title says what this is; the status line owns tense.** The bottom row already carries the full process state (`运行中 · 跟随` / `已完成` / `出错` / `已中止`). Repeating "启动" in the title is redundant, and it turns stale once the service is up. Removing the verb from the title stops the two from contradicting each other.

**Only these two change; the other fifteen log titles keep their verbs.** Cloning, building, preparing, creating and upgrading all end. A title reading "克隆 v0.2.1-rc.2" describes what this run does, and paired with `已完成` it reads correctly; those views also do not linger after the operation finishes. Launching is the only view that keeps running afterwards, so only it needs the verb gone.

**Both lines now start with the instance name.** Within one tool, one launch view opening with an instance name and the other with a type reads like two different things when seen one after another. Both now follow "instance + target (type or profile details) + version in parentheses".

**`launchTitle` is deleted rather than kept as an identity function.** Its whole job was assembling a prefix; with the prefix gone there is no logic left, and a `return label` wrapper only adds a meaningless layer at the call site.

## Verification

| Case | Result |
|---|---|
| Launching a profile | Title reads `asd (profile: web，版本: v0.2.1-rc.2，端口: 3081)` |
| Launching the desktop app | Title reads `asd 桌面版（v0.2.1-rc.2）` |
| After it ends | Title unchanged; the status line becomes `已完成` / `出错` / `已中止` |
| Other log views | Fifteen titles unchanged, verbs intact |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | Passes |
