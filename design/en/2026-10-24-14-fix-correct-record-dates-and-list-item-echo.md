# Fix change-record filename dates and turn the creation echo into list items

## Direct cause

The user reported "记录的日期不对" (the recorded dates are wrong). Verified: the 14 pairs of change records under `design/zh` and `design/en` were named `2026-10-23-*`, but their actual creation times are **2026-10-24, between 00:03 and 02:18**.

A second point came from the previous round's screenshot feedback: "缩进不对：第二三行应更明显地对齐" — in the creation echo, the `绑定版本` and `数据目录` lines were indented by four spaces with no alignment reference to the title, so they looked detached.

## Solution

- Change the `2026-10-23-` filename prefix to `2026-10-24-` on all 14 pairs (28 files, 14 per language), leaving the sequence numbers unchanged.
- Turn the second and third lines of the creation echo into `  · ` list items.

## Approach

**The dates were wrong because each filename reused the previous working day from memory instead of reading the clock.** Those records were written back-to-back after midnight, and when naming each file I carried over the previous day's date rather than obtaining the current date every time. The rule requires obtaining the current date at creation time, and I skipped that step — so all 28 filenames were off by one day. The fix reads the filesystem's `CreationTime` to recover the real date rather than guessing a second time: measured, those files cluster between 00:03 and 02:18, consistent with continued work after midnight.

**Changing filenames sufficed because the record bodies assert no dates.** Only the filename prefix was wrong, and the sequence numbers (`-1-` through `-14-`) remain contiguous and unambiguous within the corrected day, so swapping the prefix suffices and not a word of content changes.

**The echo uses a `·` preface because space indentation cannot line up in a terminal.** Those four spaces were a visual indent, but Chinese glyphs and spaces do not scale proportionally in a terminal, so the indentation cannot line up with any character on the line above — leaving two lines floating under the title with no visible attachment. `·` is a visible marker that states "these two are properties of the line above" outright, depending on no count of spaces; it also matches the marker style already used for dividers and the back section in lists.
