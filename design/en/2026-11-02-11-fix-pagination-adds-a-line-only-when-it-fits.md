# Pagination adds a line only when it fits, so body text is no longer dropped

## Direct cause

While paging through a release body the user saw screens holding noticeably less than they should, and the status line sat in the wrong place.

The root cause was `paginate` in `pager.ts`: it paged only once the current page had already used up `limit` rows (`used >= limit`). But a long bullet wraps, and wrapping can add **several rows at once**:

```
27 rows already used, limit = 28
the next bullet wraps to 2 rows
27 >= 28 is false  →  it goes onto the current page  →  that page becomes 29 rows
```

`render` then truncates to `reserved + limit`, so that line is silently dropped. It already belongs to this page, so paging backwards cannot bring it back.

An over-tall page also makes the whole frame exceed the screen, and `writeLines` truncates from the end, eating the status line first — which is where the misplaced status line came from.

## Solution

`paginate`'s test becomes `used + height > limit`: add the line only if it fits.

The truncation inside `render` stays as a backstop, with its comment now stating that it only applies to a single line taller than the whole limit.

## Approach

**Pagination and rendering must share one criterion.** Two separate notions of "does it fit" diverge the moment they disagree — one says it fits, the other does not, and the renderer neither reports nor complains, it simply does not draw. The user can never see what was lost and only notices that "this screen looks short". With one inequality, the two conclusions agree by definition.

**"Page once it is full" is wrong because it assumes every line occupies exactly one row.** That holds for short ASCII lines, while release bodies are all long bullets and long links. "Would adding this line exceed the limit" matches the space actually consumed.

**Dropped content cannot be recovered, which is what makes this defect so hard to describe.** It does not crash, report, or leave a trace; it just loses a line or two every time. The user senses something is off but cannot locate it — which is why this report said "something unknown" rather than naming a bullet.

**A line taller than the limit still gets its own page.** That is the one unavoidable case: a terminal only three rows tall, or an unbroken link wider than the screen. Rendering truncates it so its beginning shows; insisting on staying within the limit would mean dropping the line entirely, which is worse than showing half of it.

## Additional benefit

The status line's position settles down with it: the frame height now always equals the terminal height, `writeLines` no longer truncates from the end, and the status row naturally lands on the last line.
