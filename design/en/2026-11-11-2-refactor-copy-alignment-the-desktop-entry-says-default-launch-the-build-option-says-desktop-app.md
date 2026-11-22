# Copy alignment: the desktop entry says "default launch", the build option says "desktop app"

## Direct cause

Two labels did not match what they actually do.

**One: the desktop entry read "设为默认" but it sets the default *launch*.** The same instance level also has a "设为默认" for the instance itself (deciding which instance `-r` launches), so identical wording made the two indistinguishable.

**Two: the clone option read "构建本体和客户端", but what gets built is the desktop app.** This tool has no concept called "客户端"; the build produces `apps/desktop`, which is called "桌面版" everywhere else.

## Solution

1. `DESKTOP_SET_DEFAULT`: `设为默认` → `设为默认启动`; `DESKTOP_ALREADY_DEFAULT`: `已是默认` → `已是默认启动`.
2. `CLONE_BUILD_ALL`: `构建本体和客户端` → `构建本体和桌面版`.
3. Comments in `controllers.ts` and `space.ts` quoting those labels, plus the matching passages in `current.md` (both languages), are updated.

## Reasoning

**Paired labels must stay symmetric.** Changing only "设为默认" would leave the screen showing "已是默认" and "设为默认启动" — one state, two names. Both constants change together.

**"默认" is already an ambiguous word in this tool.** There is a default instance, a default profile, and a default launch target — all sharing the word. Adding "启动" to the desktop entry at least separates it from "默认实例": it picks which target launches, not which environment exists.

**"客户端" comes from outside this repository.** dsh's `apps/desktop` is called "桌面版" (`DESKTOP_TITLE`) everywhere else; giving the clone option a different name suggests it builds something else. The "客户端" in historical change records is left alone — those record the wording of that time, and changing them would stop them being records.

## Verification

| Check | Result |
|---|---|
| Desktop submenu | "设为默认启动" / "已是默认启动" |
| Clone options | "构建本体" / "构建本体和桌面版" / "不构建" |
| Search user-facing copy for "客户端" | 0 matches |
