# Offer the machine's global dsh data as a copy source when creating an instance

## Direct cause

The user asked: "创建实例的时候选复制文件夹的时候如果存在的话 可以选 ~/.dsh" — when choosing the folder to copy while creating an instance, allow `~/.dsh` if it exists.

The "where does the data come from" list previously offered only "new" and the existing instances, with no way to start from the machine's global dsh data.

## Solution

- `environment.ts` gains `userDshHome()` and `hasUserDshHome()`, resolving in the same order as dsh's own `resolveDshHome`: `$DSH_HOME` when non-blank, otherwise `~/.dsh`.
- `createSpace`'s `copyFrom` changes from an instance name to the source **directory path**: callers pass `spaceDataOf(name)` to copy an instance, or `userDshHome()` to copy the global data. A guard also skips the copy when source and destination are the same directory.
- `createNewSpace` appends "复制本机全局数据（<path>）" after the instances when the global directory exists, and keeps a `copyTargets` array the same length as the label list, in the same order, indexed directly instead of using `value - 2` style arithmetic.

## Approach

`copyFrom` became a path because the source now has two different natures: an instance (a name that locates `instances/<name>/data`) and a global directory (already a path). Keeping a name would require another boolean saying "is this an instance name or a special marker", and that marker ends up as a magic string folded into the name. What `createSpace` actually needs is "which directory to copy from", which the caller already knows, so passing the path is simplest. It also enables something the name form could not: detecting that source and destination are the same directory and skipping, instead of building a strange self-nested copy.

The directory is resolved by the `$DSH_HOME`/`~/.dsh` rule rather than hardcoding `~/.dsh`, because a user who set `DSH_HOME` does not use `~/.dsh` at all; hardcoding would point at a possibly empty directory and the "copy the global data" purpose would quietly fail — the user would get an empty instance and believe the copy worked. Following dsh's own rule copies exactly what dsh uses.

It is listed only when the directory exists, because otherwise choosing it produces an instance identical to "new", making the option misleading. The label also shows the resolved absolute path so the user can see which directory will be copied — someone who set `DSH_HOME` especially needs that glance, or they cannot tell whether the tool means what they think it means.

The copy is whole rather than filtered because the user explicitly chose "整份复制 ~/.dsh". The semantics support it too: both sources are called "copy data", and if one filtered out sessions/logs while the other did not, the labels would not reveal the difference while the results diverged. The cost is that the global directory is large (measured here: about 171 MB across 1750 files, including sessions and logs), so the copy takes noticeable time — that is the trade-off the user chose, and the tool does not decide it for them.

Labels and targets are two equally long arrays indexed in lockstep rather than continuing with `value - 1`/`value - 2` arithmetic: once the sources grew from "instances" to "instances plus the global directory", the last index no longer follows a simple formula, and being off by one would copy the wrong directory. Two arrays in one order with one index keep the only place that can misalign down to one.
