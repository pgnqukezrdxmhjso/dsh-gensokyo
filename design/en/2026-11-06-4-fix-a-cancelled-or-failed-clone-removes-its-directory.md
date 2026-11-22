# A cancelled or failed clone removes its directory; a later failure does not

## Direct cause

After a clone was cancelled or errored, half a repository stayed in the target directory. Such a directory made the version count as "already exists" permanently — selectable in the local list, marked "already local" in the tag list, answered with "nothing changed" on clone — while in fact it held not one file. The user had to delete the folder under `versions/` by hand before trying again.

## Solution

When the clone result is not `ok`, `cloneTag` runs `rmSync(target, { recursive: true, force: true })` and appends "残留目录已删除" to the log conclusion. Failures in the build stage do not take this path.

## Approach

**Only the clone stage's leftovers are deleted.** The test is whether the clone step succeeded, not whether the whole run did. Once the clone succeeds the directory holds a complete repository: a failed build only means no artifacts came out, and the repository itself still has value — it can be rebuilt, or opened and read. Deleting it would throw away a clone the user already waited minutes for, and starting over costs another wait.

**Deleting beats keeping it.** The only consequence of keeping the leftovers is that the version counts as "already exists", and once that holds, pressing clone does nothing at all and the user must go dig through the filesystem. Deleted, the version returns to "not local" and can be retried at any time.

**Say it in the log.** Deleting without telling the user leaves the next observation as "why did it go back after finishing", indistinguishable from "nothing happened at all". Both conclusions therefore carry "残留目录已删除".

## Measured

| Situation | Directory | Log conclusion |
|---|---|---|
| Clone cancelled by the user | **deleted** | `v0.2.2-rc.1 克隆已中止，残留目录已删除` |
| Clone errored | **deleted** | `v0.2.2-rc.1 克隆失败（exit 128），残留目录已删除` |
| Clone succeeded, build failed | **kept** | the existing build-failure conclusion, with no deletion note |
