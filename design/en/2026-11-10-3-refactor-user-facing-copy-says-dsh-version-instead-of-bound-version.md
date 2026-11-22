# User-facing copy says "dsh version" instead of "bound version"

## Direct cause

The interface kept saying "绑定的版本", "修改绑定版本" and "选择新的绑定版本" ("bound version" in various forms). "Binding" is this implementation's word for an internal relationship; what the user faces is "which dsh this instance uses". Two terms for one thing only add comprehension cost.

## Solution

Every user-facing "绑定版本" in `text.ts` and `local.ts` is replaced:

| Location | Before | After |
|---|---|---|
| `spaceMenuTitle` | `plain（绑定 v0.2.1-rc.2）：选择 profile 或操作` | `plain（v0.2.1-rc.2）：选择 profile 或操作` |
| `SPACE_CHANGE_VERSION` | `修改绑定版本` | `修改 dsh 版本` |
| Version picker titles | `选择新的绑定版本` / `选择绑定的版本` | `选择 dsh 版本` |
| `desktopMissing` | `实例 X 绑定的版本 Y 没有桌面版` | `实例 X 的 dsh Y 没有桌面版` |
| `spaceNotBuilt` | `实例 X 绑定的版本 Y 尚未构建` | `实例 X 的 dsh Y 尚未构建` |
| `profileCreateUnsupported` | `实例 X 绑定的版本 Y 不支持 …` | `实例 X 的 dsh Y 不支持 …` |
| `cloneAutoSpace` | `已创建默认实例 X（绑定 v…）` | `已创建默认实例 X（v…）` |
| `spaceCreated` | ` · 绑定版本 v…` | ` · v…` |
| `spaceVersionChanged` | `X 现在绑定 v…` | `修改成功` |
| `local.ts` run failure reason | `实例 X 绑定的版本 Y 尚未构建，…` | `实例 X 的 dsh Y 尚未构建，…` |

`VERSION_DELETE_BLOCKED` (`存在已绑定实例，禁止删除`) keeps "绑定": that sentence says the version is held by instances, replacing it with "dsh" does not read, and there is no better wording.

Two constants that ended up with identical copy were also merged: creating an instance and rebinding both ask "选择 dsh 版本", so `PICK_BIND_VERSION` and `PICK_REBIND_VERSION` collapsed into `PICK_DSH_VERSION`.

## Reasoning

**The parentheses keep only the version name, without "绑定".** The instance submenu title's parentheses already say which version this instance corresponds to, so `（v0.2.1-rc.2）` is enough; adding the two characters increases no information, costs two more columns, and wraps sooner on a narrow terminal.

**The success conclusion is just "修改成功", without even the instance name.** That line appears above the instance submenu, whose title already carries the instance name; repeating it says the same thing twice on one screen.

**Merge rather than keep two constants with identical copy.** Both places ask the same question (pick a built version), so identical wording should be one piece of copy: with two constants, changing one wording is guaranteed to leave one behind.

## Verification

| Check | Result |
|---|---|
| Search user-facing copy for "绑定" | Only `存在已绑定实例，禁止删除` remains |
| Instance submenu title | `plain（v0.2.1-rc.2）：选择 profile 或操作` |
| Conclusion after changing the version | `修改成功` |
