# Profile-creation copy consistently says "创建"

## Direct cause

One action carried two words in the interface: the entry in the instance submenu said "新建", while creating an instance had always said "创建" (`SPACE_CREATE = '创建'`). The user saw the same action described two ways, and the progress line and failure copy had split into two sets to match.

## Solution

1. The profile-section entry in the instance submenu: `新建` → `创建`.
2. The line shown while creating: `新建中` → `创建中`.
3. Three failure strings follow:
   - `不支持 --from-default-profile，无法新建 profile` → `…无法创建 profile`
   - The log view title `新建 profile <instance>-<profile> 失败` → `创建 profile <instance>-<profile> 失败`
   - The conclusion `未能新建 profile <name>` → `未能创建 profile <name>`
4. Comments reading "新建实例" / "新建 profile" were changed to "创建" as well, matching the new word.

### One site deliberately unchanged

The first entry of the data-source list when creating an instance stays `新建（不复制任何数据）`. That entry does not mean "create a profile"; it means "start empty instead of copying existing data", pairing with the other entry "copy some instance's data". Rewording it to "创建" would blend it with "create an instance" and make it less clear, not more.

## Reasoning

**One action, one word.** Both 新建 and 创建 express the same thing in Chinese, but showing two of them makes the user suspect two different things — especially since both sites create a runtime environment inside an instance, one level apart. Creating an instance has always said "创建", so everything moves to it.

**Failure copy has to follow.** With the menu entry reading "创建" and a failure flashing "未能新建 profile", the user has to decide whether those are the same operation. Such copy is the only clue after a failure, and inconsistent wording weakens its certainty.

**The data-source entry is split by meaning, not by spelling.** It describes "start fresh rather than copy", which is a different level from "create a profile"; unifying the spelling would make the option read as "create an instance without data", which is what its neighbours already do.

## Verification

| Case | Result |
|---|---|
| The profile section of the instance submenu | The first entry reads "创建" |
| While creating a profile | The screen shows "创建中" |
| A failed profile creation | Both the log title and the conclusion say "创建" |
| Version without `--from-default-profile` | The error message says "创建" |
| Choosing a data source when creating an instance | The first entry is still "新建（不复制任何数据）" |
| Remaining "新建" in the source | Only that one constant |
