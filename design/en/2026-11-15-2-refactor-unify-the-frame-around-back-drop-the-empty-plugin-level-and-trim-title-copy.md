# Unify the frame around "返回", drop the empty plugin level, and trim title copy

## Direct cause

Three things, all of them "the same kind of screen looks different from layer to layer":

1. **Inconsistent frames.** The "Q 返回" entry in the desktop operation level had no divider above it while the profile operation level did. The difference came from `askChoice`'s fourth parameter `framed`, passed `false` in four places: the desktop operation level, the version build step menu, the plugin version list, and the clone options.
2. **An empty plugin list still opened a menu.** With zero plugins under a profile, the code printed "profile 内没有插件" and then still drew a full list containing no entries except "Q 返回", with the `web：插件管理` title occupying a line. Nothing could be done there but press one more key.
3. **Titles carried meaningless suffixes.** "：选择操作", "：选择功能或实例", "：选择功能或版本" and "：选择 profile 或操作" all restate what the list contains, while the list itself is right below.

## Solution

1. All four `framed` values become `true`, matching the profile operation level. The main menu stays `false` — its last entry is "退出" rather than "返回", so a frame there would express something else.
2. With no plugins, the reason is reported and the level is skipped; two `plugins.length > 0` checks that had become always-true were removed with it.
3. Six titles lose their suffix:
   - `版本管理：选择功能或版本` → `版本管理`
   - `实例管理：选择功能或实例` → `实例管理`
   - `dsh（v0.2.1-rc.2）：选择 profile 或操作` → `dsh（v0.2.1-rc.2）`
   - `v0.2.1-rc.2：选择操作` (version operation level) → `v0.2.1-rc.2`
   - `v0.2.1-rc.2：选择操作` (tag operation level) → `v0.2.1-rc.2`
   - `dsh-web（不可启动）：选择操作` → `dsh-web（不可启动）`
4. The desktop operation level title changes from `dsh：桌面版` to `dsh-桌面版`, matching `profileMenuTitle`'s `实例名-条目名`.
5. The `PROFILE_LAUNCHABLE` constant and its import are deleted (the previous change removed its only use).

## Reasoning

**A frame is part of "how this layer exits" and should not vary by layer.** Two dividers bracket the back action; drawing them the same way everywhere keeps the user's visual experience continuous across levels. The main menu is an exception rather than an omission: its last entry exits the whole manager, which is not the same action as returning one level, and framing it alike would suggest they are.

**When a list is empty, entering that layer accomplishes nothing.** It holds only "返回" while the title takes a line — the user enters, looks, and presses another key, three steps for one sentence. Reporting it directly removes that round trip, the same trade-off as "a level is not created when only one entry remains".

**A title names which layer this is, not what it can do.** The latter is fully redundant once the list is on screen: the user sees the entries and does not need a line reciting them. The main menu has worked this way for a while (a comment in `text.ts` records that it was once "主菜单：选择实例或功能" too); the other layers simply had not caught up, and this change finishes it.

**The remaining "something: some action" titles stay.** "`v0.2.1-rc.2：构建桌面版`" and "`web：插件管理`" state **what this layer is about to do**, which is information before entering, unlike the restatement in "选择操作".

## Verification

| Case | Result |
|---|---|
| Entering the desktop operation level | "Q 返回" has a divider above and below, matching the profile operation level |
| Entering the version build step, plugin version list, clone options | Same |
| Main menu | Still unframed |
| A profile with no plugins | Only the line "profile 内没有插件"; Enter returns, no empty list or title |
| A profile with plugins | The menu appears normally, first entry "升级所有插件" |
| Titles across layers | Only the name, no "选择…" suffix |
| Desktop operation level title | `dsh-桌面版`, same shape as `dsh-web` |
| Launchable vs non-launchable profile | The latter carries "不可启动", the former carries no mark |
