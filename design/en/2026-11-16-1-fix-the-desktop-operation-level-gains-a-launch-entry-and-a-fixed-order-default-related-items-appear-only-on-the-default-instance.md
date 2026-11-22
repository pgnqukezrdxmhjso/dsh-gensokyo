# The desktop operation level gains a launch entry and a fixed order; default-related items appear only on the default instance

## Direct cause

Three problems were crowded into one menu level:

1. **The desktop app had no launch entry.** After that entry in the instance submenu changed from "launch directly" to "open the operation level", the level only held enable, set as default launch, delete data and plugins — launching was gone from both places.
2. **The disabled state contradicted the menu.** "Launch" and "set as default launch" were still listed while disabled, yet a disabled desktop app never appears in the main menu's launch entries.
3. **Non-default instances managed "default" too.** The list carried a "default" mark and the submenu a "set as default launch" entry, but that mark only means something on the default instance — `-r` without `-t` takes the default instance's target, and on any other instance it affects no command.

## Solution

1. The desktop operation level gains "launch", with the order: launch, set as default launch, plugins, enable/disable, delete data.
2. Both "launch" and "set as default launch" are listed only while enabled.
3. "Set as default launch" adds one more precondition: the instance itself is the default instance.
4. The "default" mark in lists follows the same rule: `describeProfile` and `describeDesktop` each gain a `showDefault` parameter, with callers passing `config.isDefault`.
5. The profile operation level order becomes: launch, set as default launch, plugins, edit launch args, rename, delete.

## Reasoning

**Launching is what this level is most often entered for, so it comes first, in the same position as the profile operation level.** Keeping both levels shaped alike lets experience from one carry over to the other.

**Launch is hidden while disabled because that state contradicts reality.** A disabled desktop app never appears in the main menu's launch entries (`pinnedLaunches` requires `config.desktop.enabled`), so offering a launch here would be saying two different things. By the same token, setting as default something invisible on the main menu accomplishes nothing.

**"Default" belongs to the instance, not to a profile or the desktop app.** Its only function is answering "who does `-r` without `-t` launch", and `-r` looks solely at the default instance's target. On other instances the mark is never read and cannot take effect through any command, so showing it implies a usefulness it does not have. Hiding the entry keeps the user from setting something inert.

**"Plugins" sits in the middle rather than last.** It belongs with the first entries — "what this object can do" — whereas the last two (enable/disable, delete data) change its existence and switch. The order follows purpose, not danger.

## Verification

| Case | Result |
|---|---|
| Desktop enabled, instance is default | Launch, set as default launch, plugins, enable/disable, delete data |
| Desktop enabled, instance is not default | Launch, plugins, disable, delete data (no "set as default launch") |
| Desktop disabled | Plugins, enable, delete data (no launch, no "set as default launch") |
| Profile list (default instance) | Carries the "默认" mark |
| Profile list (non-default instance) | Carries no "默认" mark |
| Profile operation level (non-default instance) | No "set as default launch" |
| Launchable / non-launchable profile | The latter carries "不可启动", the former carries no mark |
