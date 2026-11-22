# Merge tag cloning and release reading into one list

## Direct cause

"Version management" listed "Read a tag's release notes" and "Clone a tag locally" as two separate fixed entries, each opening the tag list again. Both act on the same tag, so a user who wanted to read the notes before deciding whether to clone had to pick a tag in one list, go back a level, and pick the same tag again in another list — the same question asked twice.

## Solution

Merge the two into one "tag list" entry; entering a tag opens that tag's operation level with "Clone locally" and "Release notes".

- `VERSION_MENU` drops from two items to one (`controllers.ts`), so the local versions' index offset goes from 2 to 1, and the divider position and `manageVersion`'s lookup index follow.
- New `manageTag(tag)` and `TAG_MENU`: the former is the tag operation level, the latter its two items with their identities (`tag:clone` / `tag:release`).
- The old `showRelease(tags)` and `cloneAndBuild(tags)` each owned the "list the tags" step; that step moves up into `tagList(tags)`, and the two become `showReleaseOf(tag)` (which already existed) and `cloneTag(tag)`, each taking one tag.
- Wording: `VERSION_MENU_RELEASE`, `VERSION_MENU_CLONE`, `PICK_RELEASE_TAG` and `PICK_CLONE_TAG` are gone; `VERSION_MENU_TAGS`, `PICK_TAG`, `TAG_CLONE`, `TAG_RELEASE` and `tagMenuTitle(tag)` are added.

## Approach

**The test for merging is "both actions sit one level below the same thing".** Cloning and reading have no dependency on each other; nothing one produces feeds the other. Their only shared element is which tag, so the tag is the correct level for this structure, and making it the parent cuts picking a tag from twice to once without adding a step to either side.

**Both actions return to the tag's level rather than dropping straight back to the tag list.** The user has just selected "this tag" and usually stays around it (reading the notes to decide whether to clone). Moving on to another tag takes one more `q`, which is an explicit step. Landing directly on the tag list after reading would save a keystroke on the surface, but it costs `q` its meaning: `q` would have to mean "go back two levels", and the user would lose the "go back one level" action that is consistent everywhere else — every list in this tool has a "back" that goes back exactly one level.

**The tag list keeps its cursor.** Walking the tags one release note at a time is the common case, and restarting from the top every time would force repeated arrow presses. The implementation reuses the existing `Cursor` / `restoreCursor` / `rememberCursor`, the same mechanism every other level uses, so no new bookkeeping was added.

**The `NO_TAGS` branch and the `askChoice` call go from two copies to one.** Before the merge each entry wrote out "no tags, show a message, wait for Enter" and called `askChoice` once. The two copies were identical word for word, and changing one without the other would have made the two entries behave differently. Only one copy remains now, and that is not incidental tidying — it is what the merge itself produces.

**"Clone locally" comes before "Release notes".** Cloning is the main way a tag becomes a usable version; reading the notes is secondary, and the first entry of a menu is usually the one picked most often.

## Additional benefit

The tag list is now a place a user can enter and leave repeatedly with the cursor staying on the previous tag. That was not possible before the merge, because both entries were "pick and leave", so there was nothing worth remembering.
