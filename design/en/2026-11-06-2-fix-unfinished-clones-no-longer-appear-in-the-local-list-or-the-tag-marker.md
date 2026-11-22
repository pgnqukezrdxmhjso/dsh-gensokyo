# Unfinished clones no longer appear in the local list or the tag marker

## Direct cause

Measured by the user: `v0.2.2-rc.1`, left behind by an interrupted clone, still appeared in the local list, the tag list still marked it "already local", and entering it revealed nothing had been cloned at all.

The previous round changed only the guard at `cloneTag`'s entry, **not the source of the decision**. `listLocalVersions` still tested the directory's existence alone, and the local list, the tag's "already local" marker and the tag operation level's "already cloned" test all derive from it — so the leftovers were consistently treated as a valid version in all three places.

## Solution

The test moved out of `LocalOperations` into a module-level `isCloneComplete(versionRoot)` in `naming.ts`, shared by `Environment.listLocalVersions` and `controllers.ts`; `listLocalVersions` now skips directories whose clone never finished.

## Approach

**When one decision has three consumers it must live upstream of all of them.** Last round put the test in `LocalOperations`, where only the clone entry point could reach it; the enumeration lives in `Environment`, and `LocalOperations` already depends on `Environment`, so reaching back would form a cycle. Placing it in the pure-function module `naming.ts` lets both beans use it without a new dependency.

**Exclude rather than label.** The leftover directory holds not one file, so it is not a "version"; labelling it "clone unfinished" would still invite the user to click it. Excluded, it counts as "not local", and pressing clone goes straight to the rebuild path (`cloneTag` finds the leftovers, deletes them and clones again). One thing should not have two entry points.

## Measured

| Directory | Clone complete | In the list |
|---|---|---|
| `v0.1.0-rc.7` | yes | yes |
| `v0.2.1-rc.2` | yes | yes |
| `v0.2.2-rc.1` | **no** | **no** |

The list returns `v0.2.1-rc.2, v0.1.0-rc.7`, with zero occurrences of the leftover.
