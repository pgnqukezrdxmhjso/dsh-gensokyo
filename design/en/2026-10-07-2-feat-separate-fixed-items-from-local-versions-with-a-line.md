# Separate the fixed items from the local versions with a line in version management

## Direct cause

The "Version management" list placed the two fixed items (read release notes, clone a tag locally) alongside the local versions with nothing between them. The local versions read like a third and fourth feature continuing the numbering, when they are something else entirely.

## Solution

Draw a line between the two fixed items and the local versions. The change lives in [main.ts](../../src/main.ts) (passing `VERSION_MENU.length` as the divider position to `askChoice`) and [prompt.ts](../../src/prompt.ts) (`askChoice` gains a `dividerAfter` parameter that inserts a `Separator`; the constant formerly used only for the back region's framing is renamed to `FRAME_LINE`, since it now has two uses).

## Approach

Conclusion: **insert a line between the two kinds of entries using the library's existing `Separator`, with the position chosen by the caller and drawn only when local versions exist.**

- The divider is needed because the two kinds take different objects — one faces an upstream tag, the other a directory already on disk. Without the distinction, local versions read as "feature 3, feature 4", a standing they do not share with the two items above.
- `Separator` is used rather than padding a line of box-drawing characters into an entry's text because that type carries the semantics: rendering, selection and numbering all skip it correctly. A hand-rolled line would be treated as a selectable entry the cursor could land on, and it would consume an ordinal.
- The position is a parameter rather than a fixed rule inside the interaction layer because deciding which two groups to separate is each list's own business: `prompt.ts` only draws the line, and should not know that "Version management" divides after its second item, or every new divider would mean editing the interaction layer.
- The line is drawn **only when local versions exist**: with none it would sit right against the back region's framing line, and the two lines merging would look like a drawing mistake.
- There is no need to worry that it disturbs the numbering (the caller looks versions up by index): the library accumulates `separatorCount` while rendering and computes the visible number as `index + 1 - separatorCount`, and number-key jumping skips separators per its own `ignoring separators` comment. Both live in `@inquirer/select`, so `picked.value` keeps its meaning with the line inserted.
- The constant is renamed along the way: `BACK_FRAME` described only "framing the back entry", a name no longer complete once a divider shares the character, so `FRAME_LINE` covers both uses.
