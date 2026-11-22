# The main menu groups entries by instance, and profile ordering matches the instance submenu

## Direct cause

Both places list "what can be launched", yet they looked different:

1. **The main menu squeezed instance and profile onto one line**, as `instance(version)：profile`. With three instances holding three targets each, the first half of nine rows repeated itself entirely.
2. **The main menu's ordering did not match the instance submenu**: the submenu put `web` first and the rest by name, while the main menu sorted profiles by name and always left the desktop app last.

## Solution

1. The main menu inserts a title row per instance — `instance(version)`, without a horizontal rule — and the rows beneath it carry only the profile name.
2. `orderProfiles` is extracted: `web` first, the rest by name. Both the instance submenu and the main menu use it.
3. The desktop app comes first in the instance submenu (right after "Create") and is likewise the first row of its instance on the main menu.
4. `ListEntry` gains `plainHeading`: a title that shows text only, with no rule.
5. `pinnedLaunches` labels change from `instance(version)：profile` to the profile name alone.

## Reasoning

**The old `instance(version)：profile` pressed two levels into one line, and the repetition grew with the instance count.** With three instances holding `桌面版`, `web` and `test`, the prefix appeared nine times while the real information was only the trailing word. Splitting into a title row and entry rows makes the prefix appear once per instance.

**The title row carries no rule because it needs no separation.** The outermost `── 实例 ──` does carry one: it divides "selecting launches immediately" from the management entries below, whose behaviour differs, so a visual break is warranted. An instance name is merely a label for the rows under it; with several instances, a rule on each would slice the screen into strips and hide the grouping.

**Both places must order alike, so it lives in one method.** The same objects appearing in two orders suggests two different things, and two hand-written sorts guarantee one will be missed when the other changes. `web` comes first because every instance has it, and a fixed position can be reached from muscle memory.

**The desktop app precedes profiles, matching the instance submenu.** There it sits right after "Create" as the first thing this level can act on; the main menu keeps the same position so experience carries between the two lists.

## Verification

| Case | Result |
|---|---|
| One instance with three targets | Title row `dsh(v0.2.1-rc.2)`, then `桌面版`, `web`, `test` |
| Two instances | One title row each, independent of the other |
| Nothing launchable | Not even the `── 实例 ──` title is drawn |
| Moving the cursor | Both kinds of title row are skipped, and neither is numbered |
| Only some profiles launchable | The remaining ones never reach the main menu |
