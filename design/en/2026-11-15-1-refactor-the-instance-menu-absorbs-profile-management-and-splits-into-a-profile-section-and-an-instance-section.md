# The instance menu absorbs profile management and splits into a profile section and an instance section

## Direct cause

The instance submenu had a "profile 管理" entry that opened a list of just "新建、桌面版、各 profile", while the instance's own operations (change version, rename, pin, default, delete) sat right below it. Launching a profile meant picking it in the parent list, and creating or editing one meant entering yet another level — the same objects were scattered across two menus at different depths.

## Solution

1. The instance submenu becomes two sections, each with a group title:
   - `── profile ──`: 新建, 桌面版, every profile
   - `── 实例 ──`: 修改 dsh 版本, 修改名称, 固定, 默认, 删除
2. The whole `profileManagement` level is deleted, together with the `profileManage` branch, `profileManagementTitle` and `SPACE_PROFILE_MANAGE`.
3. `ListEntry` gains a `heading` flag: such an entry renders as `── label ──────`, cannot be selected, is excluded from numbering, and the arrow keys cannot pass through it.
4. Selecting a profile enters `manageProfile` (its own operation level) instead of launching it.
5. `manageProfile` gains a "启动" entry, placed first.
6. `manageProfile` drops the positive "可启动" mark and keeps only "不可启动".
7. The desktop entry now opens `manageDesktop` (its operation level), and its criterion is whether the version has `apps/desktop`, not whether it is enabled.

### Group titles live on entries, not on the `askChoice` parameter

`askChoice` already had a `heading` parameter, but it can only put a title **at the very front** of a list. This level needs two sections with titles at different positions, which that parameter cannot express. Marking entries lets a title appear anywhere, with the caller assembling the array directly.

`rememberedEntry` changed with it: the cursor must not land on a title row, so a `find` hit is skipped.

### Selecting a profile enters management, and launch moves inside it

Before the merge, "select a profile" meant two different things in two places: enter the operation level inside `profileManagement`, launch directly inside the instance submenu. After the merge only one can remain. It is "enter the operation level", because that level both launches and edits, whereas launching directly blocks the edit route — those three `profileManagement` entries are exactly what moved up, and keeping direct launch would make the operation level unreachable.

Launch becomes the first entry of `manageProfile`: entering that level is most often about running it, and it is now the only launch entry.

### Both mistakes in the desktop entry needed fixing

- **Wrong criterion.** It started as `config.desktop.enabled && hasDesktop(...)`, so instances with the desktop app disabled never saw the entry — yet enabling is exactly what that level does, so a disabled instance could never get in. It now checks only `hasDesktop`, hiding the entry just when the version itself has no `apps/desktop`.
- **Wrong action.** `key === 'desktop'` ran `launchDesktop` (a direct launch), the meaning it had when the instance submenu served as a launch list; once moved into the profile section it is a management entry, so it now runs `manageDesktop`.

### The "可启动" mark is gone

Being launchable is the norm, so marking it hangs a "normal" label on every entry. Everywhere else in the project the convention is **to mark only negative states** (version rows show only "未构建").

## Reasoning

**The objects of this level are "things inside this instance", not "operations on this instance".** Profiles and the desktop app are the former; changing the version, renaming, pinning, defaulting and deleting are the latter. Split into two sections, each sorted by purpose, the user's first thought — "am I touching a profile or the instance" — maps onto the two titles.

**A group title must carry text, not be a bare line.** A bare line separates without explaining, leaving the user to infer each section's name from its contents; a titled line states what the section is, exactly like the main menu's `── 实例 ──`.

## Verification

| Case | Result |
|---|---|
| Entering an instance | Two titled sections, profiles above, instance operations below |
| Moving the cursor | Stops at title rows and cannot pass them; numbering excludes them |
| Selecting a profile | Enters its operation level, whose first entry is "启动" |
| Selecting "桌面版" | Enters the desktop operation level (enable, set as default launch, delete data, plugins) |
| Instance with the desktop app disabled | "桌面版" still listed, and can be entered to enable it |
| Version without `apps/desktop` | "桌面版" not listed |
| A launchable profile | Title carries no mark |
| A non-launchable profile | Title carries "不可启动" |
