# 2026-10-03-8-refactor-boundary-line-becomes-a-plain-rule

## Direct cause

The user asked for the text on the tag list's boundary line to be removed, leaving only a plain horizontal rule.

## Solution

`BOUNDARY_LABEL` changes from `── 以上为最旧，↓ 继续绕回最新 ──` to a plain rule, and the two sentences in its JSDoc that described the text's meaning are updated to match.

## Reasoning

- The goal is a list with a visual separator and nothing else. The old sentence sat in the middle of the list, as wide as an entry, and read like a comment mistakenly added to the options.
- Both of the text's jobs are covered elsewhere. It meant to say which end is newest and which is oldest, but the list runs newest-first and every item carries an index, so the most recent sits at the top; it also meant to say where the wrap happens, but the wrap occurs naturally when the arrow keys continue past the last item and needs no advance notice.
- A plain rule is therefore enough: its job is to show that the tag list ends there and that the "back" entry below it is not part of the tag sequence. That job does not depend on the line's shape, and a plain rule carries it.
- Those two JSDoc sentences had to change with it, or the comment would keep claiming the line explains the ends and the wrap position while the actual text no longer carries that meaning. A comment that disagrees with the implementation misleads more than a missing comment.
- The length is 26 rule characters so that it spans the whole list: a separator renders as one indent character plus the text, while the longest entry line is cursor 1 + space 1 + `25. ` 4 + the longest tag at 18, or 24 columns, so the rule with its indent comes to 27 columns.

## Verification

- Value confirmed: `BOUNDARY_LABEL` is now `"──────────────────────────"` (26 characters).
- Rendering confirmed (driving the real component with a 5-item list): the rule appears between item 5 and the "back" entry, and the arrow keys skip over it (a `Separator` is not selectable).
- Syntax and exports: `node --check` passes; the module's exports are unchanged.
- Both current-state descriptions updated: the entry under list looping now reads "shows that the list ends there" instead of "says which end is newest and which is oldest".

## Files involved

- [src/prompt.ts](../../src/prompt.ts): `BOUNDARY_LABEL` becomes a plain rule, JSDoc updated to match
- Project state docs (one Chinese, one English): the looping-and-boundary entry now describes a plain rule
