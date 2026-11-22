# Drop the tag-count line from the main menu

## Direct cause

The main menu's startup information had three lines: "base folder: …", "35 tags total", and the update verdict. The middle one is only the total number of upstream tags and does nothing for the decision "should I upgrade" — the last line is what answers it. It still occupied a line, and the startup information is redrawn every round the menu clears the screen.

## Solution

`loadTags()` no longer assembles that line and `tagCountLine()` is gone. The menu's startup information is now two lines: the base folder and the version verdict. The `-r` path never had this line, so it is unaffected.

## Approach

**What decided this line's fate, from its introduction to its removal, is which decision it helps the user make — not whether it is a fact.** The total number of upstream tags is a fact, but it affects neither the upgrade decision nor any operation: a user who wants to clone a tag enters the tag list, where all of them are visible. The startup information is the one thing that permanently occupies the top of the menu, so every line should carry a basis for a judgement: "base folder" answers "which tree am I working in", and the verdict answers "should I upgrade". A number wedged between them answers neither.

**Checking whether the removal has side effects means asking whether anything else consumes the information.** `tagCountLine()` was called exactly once, from `loadTags()`; `tags.length` itself is still used by `checkUpdate()` and by the two version-management features. What is gone is only the act of rendering the total as a line of text, and the tag list as data loses nothing.

**The division of labour between the `-r` and menu reports survives unchanged.** The difference between the two used to be "base folder plus tag count" versus "neither"; it is now "base folder" versus "neither" — a smaller difference but the same structure, because the menu still needs a standing reminder of its location while `-r` is a one-shot passing output.
