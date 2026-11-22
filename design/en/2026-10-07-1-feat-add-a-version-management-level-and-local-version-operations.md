# Add a version-management level and gather local version operations into it

## Direct cause

As features multiplied, the main menu became four peer items flattened into one level: read release notes, clone a tag, launch an existing version, switch current. The first two take upstream tags as their subject and the last two act on local versions, so mixing them in one level showed no grouping and left nowhere for the local versions' own operations (build, remove).

## Solution

The main menu narrows to two levels, and the local versions are listed directly inside "Version management":

```
Main menu
  1. Version management               ← new
  2. Launch a version already in versions
  3. Point a built version at current

Version management
  1. Read a tag's release notes       ← was the first main-menu entry
  2. Clone a tag locally              ← was the second, renamed
  3. <local version 1>                ← follows the two items directly
  4. <local version 2>
  ...

<a chosen version>
  1. Build / Rebuild                  ← one entry, named and acting by build state
  2. Remove from the local disk
```

The change lives in [main.ts](../../src/main.ts) (menu definitions, `versionManagement()`, `manageVersion()`, and `menuLoop`'s dispatch) and [local.ts](../../src/local.ts) (new `rebuildVersion()` and `removeVersion()`).

## Approach

Conclusion: **merge "acts on a tag" and "acts on a local version" into one level's single list, with the local versions following the two fixed items directly; entering a version opens its own operation level.**

- Reaching the goal of "one glance tells you what kinds of work exist" requires grouping like with like, and four peers flattened together is not a grouping. "Version management" is the name that holds reading notes and cloning — their subject is upstream tags.
- The local versions are **listed on this same level** rather than wrapped in a further "local version list" entry because they are what this level exists to list: the extra step would turn "build this version" from two levels into three, and that middle level would hold nothing but one entry. Entering a version opens its own operation level, and that is the only level that earns its place.
- That list is needed because building and removing must **target one specific version**: they had no place to land, since the main menu has no spot for "choose a version". Listing them and entering one is what gives those actions an object.
- With no local version at all this level does not break: the list simply keeps the two fixed items and needs no separate branch; once a clone finishes, the new version appears below on the next redraw.
- The build entry changes its name and action by state because "first build" and "rebuild" are genuinely different: the former has nothing to clean, while the latter would fold the previous build's leftovers into this one's output. **The wording must match the action** — showing "Build" while quietly cleaning, or "Rebuild" without cleaning, would not add up when reading the log. The judgement reuses the `built` value behind the "（未编译）" marker in the list, so the two read from one source and cannot contradict each other.
- Rebuild adds no `pnpm install` because `clean` does not delete `node_modules` (`scripts/clean.ts` states package-local `node_modules` must be preserved), so dependencies remain; and if any were missing, `pnpm run` refills them itself (established in the same session: pnpm's `verify-deps-before-run` defaults to `install`). **The "Build" step keeps its explicit `install` all the same**: on that path `node_modules` very likely does not exist, and writing it out makes the step visible in the log so the user knows what is happening.
- Removal sits in the version operation level rather than the main menu because removal targets one version, which must be chosen first. It asks once with `askConfirm` rather than two Ctrl+C presses: the latter means "end the whole script" in this tool (see "Shared interaction layer"), and borrowing it for "confirm deletion" would give one action two meanings inside one tool.
- Removal explicitly refuses directory links because `versions/current` is also a directory entry that points at another version, and recursing through it would delete that other version too. The `lstatSync` check inside the function does not depend on the caller passing the right name.
- Removal returns to the version list rather than staying in the operation level because that version no longer exists, leaving neither action there meaningful for it.
- A finished build returns to the list as well, for a different reason: the version is still there, and the list redraws by its new state — a version that has just been built stops being marked "（未编译）", and that entry should read "Rebuild" instead of "Build"; staying on the old frame would show a name that no longer matches the action.
- The rename (`克隆一个 tag 到 versions` → `克隆一个 tag 到本地`) sets the two kinds of entries in this list apart in wording: one speaks of tags, the other of local versions, so the names alone say which side each one faces.
- Source comments that referred to the old numbering ("功能1", "功能2" and so on) were changed to name the features directly. Under the new structure the old numbers no longer point anywhere, and leaving them would send the next reader to the wrong place.
