# Drop the base folder and tag count from the `-r` output

## Direct cause

After running the generated `dsh-version-manager.cmd`, the user saw these lines:

```
正在获取上游 tag……
基础文件夹：D:\data\code\deepseek-harness
共 33 个 tag
发现新版本：本地最高 v0.2.1-rc.2，上游最新 dsh-v0.2.1-rc.3
```

The request was to remove the "base folder" and "共 N 个 tag" lines, leaving the rest untouched.

## Solution

`TagLoad` gains a `directReport` field alongside `report`:

| Field | Content | Consumer |
|---|---|---|
| `report` | base folder, tag count, version verdict | the menu (drawn above the main menu) |
| `directReport` | the version verdict only | `-r` (`startDirect`'s `console.log`) |

Inside `loadTags()` the verdict is assembled into a `verdict` array first, then combined with different prefixes into the two lists. Both the success and failure branches produce both lists: on a failed fetch each carries `获取 tag 失败：…` and `本地版本的构建、删除不受影响`.

`startDirect()` now iterates `loaded.directReport` instead of `loaded.report`.

## Approach

**Only `-r` changed rather than deleting those two lines outright, because the menu needs them.** The menu is a view the user stays in, and those two lines answer "which tree am I working in" and "how many tags does upstream have". `-r` is a passing output: reprinting where the base folder is on every dsh run carries no value. A single `loadTags()` serves both paths, so the lines cannot simply be deleted in place — they have to be split by purpose.

**The shared verdict is assembled once because writing the same sentence in two places inevitably drifts.** The verdict has four forms (check skipped / local version unreadable / newer version found / already current), each with interpolated values. Writing an `if`/`else` separately inside `report` and `directReport` would mean eight places to edit on any wording change. Folding it into a `verdict` array and then combining gives the four forms a single definition.

**Failure information must appear in both lists because "it did not happen" matters more than "it happened".** If `directReport` were empty on a failed fetch, the `-r` path would quietly skip the update check and the user would conclude upstream has nothing new, when the real cause is a broken network. The failure reason is as important on this path as the verdict itself.

**The lists are not sliced by position because the failure path has a different shape.** On success `report` is "base folder, tag count, verdict"; on failure it is "base folder, failure reason, impact note" — skipping the first two entries by index would throw the failure reason away with them. With two separate fields each path assembles its own list and no positional assumption is needed.
