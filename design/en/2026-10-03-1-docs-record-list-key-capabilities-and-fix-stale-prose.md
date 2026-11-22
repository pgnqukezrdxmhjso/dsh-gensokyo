# 2026-10-03-1-docs-record-list-key-capabilities-and-fix-stale-prose

## Direct cause

The user asked whether typing a number can only mean a line number. Answering it required establishing `select`'s key-dispatch rules, which turned up several capability boundaries never recorded before; reviewing the docs alongside that also surfaced two stale statements still left in the current-state description.

## Solution

Code behaviour is unchanged (after evaluating the options the user chose to keep `select` rather than switch to `search`). The design docs' current-state description is updated with the measured key capabilities and the stale prose is corrected.

## Reasoning

**Conclusion: `select`'s number keys serve only as indices and letter search is essentially unusable on this list; the `search` component does match substrings, but it loses both looping and number jumping, so the switch is not worth it.**

**What the number keys can and cannot do.** Digits take `select`'s `isNumberKey` branch, which converts `rl.line` into an item index and calls `setActive` (multi-digit input accumulates within 700ms, so a 40-item list reaches item 37 by pressing `3` then `7`). Two boundaries apply: the number branch **precedes** the search branch, so digits never reach search and cannot be used to search for digits inside a version, and an **out-of-range number is silently ignored** — measured, pressing `99` leaves the cursor where it was with neither an error nor a hint.

**Letter search is useless for version numbers.** `select`'s letter branch is a **prefix match** (`item.name.toLowerCase().startsWith(searchTerm)`). All 25 tags in this repository measured as **starting with `dsh-v`**, so typing `d`/`a`/`v` all match the first tag and effectively search nothing, typing `r` (intending rc) does nothing at all because the prefix does not match, and only typing the full `dsh-v0.1.7-a` from the start reaches the target — slower than the arrow keys. Content shaped like "a common prefix with the differences in the second half" is inherently unsuited to prefix search.

**The `search` component was rejected.** Its source hardcodes two things: `loop: false` at line 168, and up/down handling at lines 131-141 that stops at the ends. Measured confirmation: pressing up on the first item stays put and pressing down on the last item stays put, so there is **no looping**; and its number keys fall into the `setSearchTerm` branch (`else { setSearchTerm(rl.line) }`), so **number jumping is lost as well**. It does buy substring search (typing `0.1.7` filters to the version), but at the cost of both looping and number jumping — after weighing it the user chose not to switch, keeping `select`.

**The findings went into the docs rather than staying in the conversation.** None of these boundaries is visible from the README, which lists only `↑↓` and `⏎`: letter search is an implicit behaviour in the source, and the prefix-match nature, the silent out-of-range ignore, and `search`'s missing loop all required reading the source plus measuring. Unrecorded, the next person hitting "typing letters does nothing" would likely switch to `search` only to find the loop gone, and would run the same investigation again.

**The stale prose corrected.** The review found two statements in the current-state description that no longer match the implementation: one saying "the tag list inserts the library's `Separator` after the default 10 items (`groups[i]` means insert before item i, hence the index `DEFAULT_LIST_SIZE`)" — that grouping was long ago replaced by an end-of-list boundary line and `DEFAULT_LIST_SIZE` was deleted; the other the English "Esc returns to the menu" — Esc was removed in the previous round in favour of the "back" entry. Both were corrected to the current implementation.

## Verification

- **Number keys** (against the real 25 tags): pressing `3` yields item 3; pressing `2` then `5` yields item 25; pressing `0` and pressing `9` then `9` both leave the cursor put (confirming the silent out-of-range ignore).
- **Letter search** (real tags, all starting with `dsh-v`, measured `every(t => t.startsWith('dsh-v'))` is `true`): pressing `d`/`a`/`v`/`r` all leave the cursor on item 1; typing `dsh-v0.1.7-a` from the start yields item 5, `dsh-v0.1.7-alpha.2`.
- **The `search` component** (4 test items): pressing up on the first item stays on `aaa-1` and pressing down on the last stays on `ddd-4`, confirming no looping; pressing `3` filters to `ccc-3`, confirming digits are treated as a search term rather than an index.
- **Docs**: the two stale statements (`DEFAULT_LIST_SIZE` and "Esc returns to the menu") are absent from the current-state description.
- **Code**: unchanged this round; the six files are untouched.
