# 2026-10-02-10-feat-list-looping-and-newest-oldest-boundary

## Direct cause

The user raised two points: a long tag list is a chore to scroll to the end, and — clarifying an earlier request — the list looping was wanted all along, while the "divider" meant the boundary between the newest and the oldest.

## Solution

1. The list loops again (`loop: true`).
2. The boundary line moves to the very end of the tag list, with wording that states which end is newest, which is oldest, and where the wrap happens.
3. `askChoice`'s `groups` supports "insert at the end" (index equal to the item count).
4. The now-unused `DEFAULT_LIST_SIZE` and the "操作" divider are removed.

## Reasoning

**Conclusion: looping and the boundary line are two sides of one thing, and I had treated looping as the problem to fix — the wrong direction.**

**Turning looping off was wrong.** When the user reported "can't tell which end is which", I attributed it to looping and used `loop: false` to stop the arrow keys at the ends. But the cause of that confusion was the list having no marker, not the looping: disabling the wrap only stopped the cursor from coming back around at the ends and gave no information about which end is newest. What the user actually wanted was the looping (so a long list wraps back to the top instead of being scrolled back) plus a line marking the newest/oldest boundary. Only the two together make the list both convenient and hard to get lost in.

**The boundary line solves both at once.** The list runs newest to oldest with looping on, so "newest" and "oldest" are logically adjacent: continuing down past the oldest item at the bottom wraps back to the newest at the top. Drawing the line on that seam answers both "which end is newest and which is oldest" and "where does the wrap happen". That is precisely what the line is for — it keeps looping from costing the user their sense of position.

**The line goes at the very end of the tag list rather than the very beginning.** Placing it before the first item (above the newest) was tried first. Measurement showed that looping takes the modulo over the **entire item array** (`select` implements it as `(next + offset + items.length) % items.length`), so pressing up from the first item passes through the "back" entry. Putting the line at the end (between the tag list and "back") keeps the seam clearly inside the business items and puts the line between the user and "back", reducing accidental exits. A run did in fact reach the "back" entry by pressing up from the first item.

**`groups` needed to support an end index.** The original implementation inserted boundary lines only while iterating `choices.entries()`, whose indexes run from `0` to `length - 1`; an index equal to `length` was therefore never visited and an end-placed line was silently dropped (a run showed it absent from the rendered output entirely). That is an implementation defect rather than a usage problem, so the implementation was fixed: the end index is checked separately after the loop.

**The "操作" divider was removed.** Once the boundary line moved to the end of the tag list, the "back" entry follows it immediately, and adding the "操作" divider too put two rules right next to each other, which looks cluttered. The caller's boundary line already provides the separation, so it went.

**`DEFAULT_LIST_SIZE` was removed.** It existed for "show 10 by default and fold the rest", but feature 1 was changed in an earlier round to list everything at once, leaving the constant unreferenced; it is removed per "do not add entities without need".

**Getting through a very long list — jumping by number.** The "scrolling to the end is a chore" problem is real, but the arrow keys are not the only means: `select` natively supports **jumping by number** (the `isNumberKey` branch, where multi-digit input within 700ms accumulates into `rl.line` and is converted to an item index). No separate paging or search is needed for long lists, only visible indices (`indexMode: 'number'`) and a prompt mentioning that a number can be typed. Measured, a 40-item list jumps straight to item 37 by pressing `3` then `7`.

## Verification

Driving the real `prompt.ts` with a controllable input stream:

- **Looping works**: pressing up on the first item wrapped to the trailing "back" entry (returning `undefined`), confirming the ends are joined.
- **Boundary line renders**: with a 6-item list the line appears between item 6 and the "back" entry, correctly placed; before the end-index fix it did not render at all (reproducing that defect).
- **Number jumping**: on a 40-item list, pressing `9` and Enter yields item 5-equivalent single-digit behaviour and pressing `3` then `7` yields item 37 (multi-digit), both correct.
- **Layout**: with the "操作" divider removed, the boundary line sits next to the "back" entry with no redundant rule.
- **Residue check**: `DEFAULT_LIST_SIZE` is unreferenced and removed; `BOUNDARY_LABEL` is imported and used by `main.ts`.
- oxlint: 6 files, 0 warnings, 0 errors; `node --check` passes for all files; module exports are `BOUNDARY_LABEL, askChoice, askConfirm, printBlank, printPaged, waitEnter`.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): restores `loop: true`, exports `BOUNDARY_LABEL`, lets `askChoice` take an end boundary line, removes `DEFAULT_LIST_SIZE` and the "操作" divider
- [src/main.ts](../../src/main.ts): feature 1's boundary line moves to the end of the tag list and the prompt mentions jumping by number
