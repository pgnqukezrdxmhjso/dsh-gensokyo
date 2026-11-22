# Tighten all interface copy: wording, terminology, markers, headings, prompts

## Direct cause

This day was spent tightening interface copy in one continuous effort, set off by two things:

1. The user asked to "tidy the interface wording" — trim every prompt and drop redundant words;
2. The user then set a general rule: "drop every trailing period; this is UI, not prose".

After that the user repeatedly asked to "check again", "check the wording once more", "keep checking", each round approaching from a different angle: first word length, then pairing menu entries with their echoes, then heading structure, parenthesised markers, terminology consistency, comment sync, and finally screen-by-screen reconstruction and a full audit.

These rounds are merged into one record because they share **one goal, one set of criteria, and one target** (user-facing strings). Split into a dozen records they read as fragments, and a reader would have to reassemble them to learn what the interface now looks like.

## Solution

### 1. Tighter wording

- **All Enter prompts become `回车返回`** (25 places): they used to say `回车返回 tag 列表……`, `回车返回版本管理……`, but the interface already shows where back goes.
- **Redundant words removed**: constructions like `删除失败：X 已不存在` that fused two sentences were split; the trailing "，配置未改动" on directory-operation failures was pure noise and is gone; heading decorations were cut.
- **`⏎` became `Enter`** because the user found the symbol unreadable.
- **The `q` explanation stayed** because removing it left the letter unexplained.

### 2. Terminology unified on 「构建」

One action (`pnpm run build`) used to be called both 「编译」 and 「构建」 in the UI. It is now **构建**, with **重新构建** likewise. Menu entries, logs, and markers all follow, and source comments were synced (11 places in code, several in docs).

"Compiled artifact" style wording stays: it names `apps/cli/lib/bin.js`, a concrete thing rather than an action. The unification targets the action; artifact names are unaffected.

### 3. Every trailing period removed

Per the user's rule, all user-facing strings lost their trailing period. The `……` ellipsis remains.

It took two passes: the first swept by the rule, the second caught four leftovers.

### 4. Delete confirmations unified

The three confirmations (version, profile, instance) had three different forms. All are now **`确认删除 <name>？`**, without a type word.

### 5. Parenthesised markers reduced to a two-character state

"Default" used to be written three ways:

| Location | Before | After |
|---|---|---|
| profile list marker | `已设为默认启动` | `默认` |
| profile action menu entry | `已是默认启动` / `设为默认启动` | unchanged (menu entries are full sentences) |
| instance list marker | `默认` | `默认` |

The rule: **markers are short (`默认`, `已固定`, `不可启动`, `可启动`); menu entries are full sentences (`已是默认实例` / `设为默认实例`)**.

### 6. 「不可启动」 and 「新建」

- `不可直接启动` → **`不可启动`** (six characters down to four). The `-r --profile` example was **removed from the interface**: those profile types are not an intended usage of this manager, and printing an example turns it into a recommended path.
- Profile creation is **`已新建 profile X`** / `未能新建 profile X`; instances keep 「创建」 (the menu entry says 「创建」), the two objects deliberately distinguished.

### 7. Rename echoes

`修改名称` / `修改成功，名称已改为 X` / `修改失败，目录可能已不存在` now share a root, matching the menu entry.

Echoes drop the object name (`已删除实例 X` → `已删除`) because **the user has just acted on that object and the name is redundant**. Notices that cross contexts (launch failure, unreadable config) must name it.

### 8. Heading structure unified

- The profile list heading gained a "choose…" clause;
- "为 X 选择要绑定的版本" became the **`object: description`** form (`X：选择绑定的版本`);
- The version-level 「从本地删除」 became **`删除`**: this project never mentions managing git, so 「本地」 had nothing to contrast with.

### 9. Launch log and log view title switched to fields

```
正在启动 qwe (profile: web，版本: v0.2.1-rc.2，端口: 3082)
Harness workspace: D:\...\instances\qwe\data
```

The log view title takes the same form, dropping the port field when none is found.

The three result lines on the same screen (`已中止`, `已退出`, `启动失败`) used the hyphen form `qwe-web`, inconsistent with the field-based title. They now share `who = "${space} (profile: ${profile})"`. The hyphen form stays for list entries, where a dozen rows would crowd if spelled out.

The three-field assembly was extracted into `launchLabel()` in `local.ts`, so the title and the launch log share one definition instead of drifting apart.

### 10. Comments aligned with the implementation

- **`直启` split by context**: the three `-r` occurrences stay (there it means "launch directly, skipping the menu", which is accurate); the eighteen profile-context occurrences became 「启动」, since `launchable` describes a capability with no 「直」 to contrast with.
- **Reading all 1241 source lines** fixed ten comments that disagreed with the code: eleven 「编译」 leftovers, three stale `runVersion` references, one pointer to a nonexistent "plan §3.2", one describing an approach never implemented (claiming `version` passed as an empty string removes the field), and one still teaching the rejected `-r` usage.
- **Two misplaced JSDoc blocks**: converting `logview.ts` and `pager.ts` to Bean methods left their JSDoc above the class declaration, so the methods themselves documented nothing and `@param`/`@returns` never surfaced.

### 11. Key hints removed from menu prompts

Fourteen menu titles lost `（↑↓ 选 · Enter 确认 · q 返回）`. Arrows and Enter are the list component's standard operations; repeating them on every screen says nothing. Key hints remain only in the **log view and the reader**, where the keys (paging, `Home`/`End`, `q`) are not standard and would otherwise be undiscoverable.

The text input keeps `:q 退出`: it has no "back" entry, so without the hint the only escape is pressing Ctrl+C twice, which the user would have to discover by trial.

### 12. 「固定到首页」 became 「固定到主菜单」

The level's own title reads 「主菜单：选择实例或功能」 while the menu entry said 「固定到首页」 — a reader goes looking for a place called "home page" that does not exist. That word appeared exactly once in the whole interface.

## Approach

**The merges rest on these changes forming one continuous process.** Every round followed the same rhythm: list candidates, get a ruling on each, edit, check again. Left as separate records they read as fragments and the reader must reconstruct the current interface themselves. Their criteria are in fact few — short, precise, one name per concept, standard operations left unstated. Merged, those rules and their results appear together, which is the only way the consistency shows.

**Convergence came from a full dump and screen reconstruction, not from scanning another angle.** Each early round took one angle (word length → menu/echo pairing → heading structure → markers → terminology → comments) and each surfaced a few items, but they do not overlap: changing the heading format immediately makes the result lines on the same screen inconsistent, which the next round's angle then catches. Two developments turned it: dumping all 205 Chinese strings and running twelve criteria at once, proving the mechanical layer clean; and reconstructing the screen the user actually sees, where 「固定到首页」 only becomes visible when compared against the title above it. Sampling by angle can never prove a set clean.

**Markers and menu entries differ in tone because each position constrains differently.** The same state reads differently in the two positions, correctly: a marker is an inline annotation where length crowds the row (`默认`, `已固定`), while a menu entry is an action the user must understand in full (`已是默认实例` / `设为默认实例`). That is not inconsistency; each position has its own constraint.

**Echoes carry a name only when they cross contexts.** The user just clicked "delete v0.2.0" and confirmed, then sees `已删除` and knows what went; repeating the name is waste. But a launch failure or an unreadable config surfaces in another context (perhaps launched straight from the main menu, perhaps through `-r`), where the name is the only way to know which instance is meant.

**Refusing to teach the `-r` escape is a deliberate trade.** The moment the interface prints `dsh-version-manager -r -t X -- --profile headless`, that becomes a recommended path, while the manager explicitly does not support those types. The choice is to explain why it cannot be done rather than how to work around it: the workaround is outside this tool's responsibility.
