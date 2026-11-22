# Show "deleting" while a directory is removed, and stop offering cloning for tags already present

## Direct cause

**One: the screen was empty during removal.** The user measured it: "版本管理 删除过程中屏幕完全没有任何东西 还以为卡了". All four removals (version, instance, profile, desktop data) run "confirm → wipe the screen → remove synchronously → write the outcome only afterwards", and `rmSync` may delete a tree of hundreds of thousands of files; the event loop is blocked throughout and not a character on screen moves. Most of the screen sat empty in between, which looks exactly like a freeze.

**Two: a tag already present locally could still be cloned.** The tag list already marked it `本地已存在`, yet the operation level still offered "Clone locally"; selecting it yielded only "already exists, nothing was changed" — the list stated one thing, and the level still let the user attempt something that cannot be done.

## Solution

- A new text constant `DELETE_IN_PROGRESS = '删除中'`. All four removals call `writeLines([DELETE_IN_PROGRESS])` before `rmSync`, and the following outcome line overwrites it (`writeLines` erases its own previous frame, so no `clearLines` is needed first).
- A new `TAG_MENU_CLONED` holding only "Release notes". Each round of `manageTag()` compares `versionOfTag(tag)` against the local version names and passes `TAG_MENU_CLONED` when it is present, `TAG_MENU` otherwise. The tag operation level itself is kept and not skipped just because one entry remains.

## Approach

**One line, no percentage.** `rmSync` is synchronous and blocks the event loop for its whole duration, so `setInterval` never fires and not even a spinner can move. Reporting real progress leaves two routes, neither worth it:

- Walk the whole tree once to count entries, then delete — double the I/O for a number on screen.
- Switch to `fs.promises.rm` and report per entry — hundreds of thousands of reports are themselves the cost, and could be slower than the removal.

All the user needs is "it is not stuck", and one line is enough. So there is no progress bar here, and none is pretended.

**All four places, not just the one reported.** The other three have the same wording and the same synchronous `rmSync`: an instance directory holds its own data and documents, a profile directory holds plugins and dependencies, and the desktop's `electron-user-data` may hold a hundred megabytes of cache. Fixing one would produce "some removals say something, some do not", and the user would read the silent ones as freezes next time just the same.

**The line goes up before the removal, not after.** Reversed, the removal happens first and the message only flashes past a screen that has already been blank — as good as not writing it.

**No `clearLines()` first.** `writeLines` erases its previous frame before drawing, so an extra call only adds another write.

**The tag operation level is kept rather than skipped for having one entry.** This differs from the previous round's "run the full flow directly when the desktop is unprepared", and the difference is what each menu describes:

- The desktop level describes a fixed three steps; while unprepared there is genuinely no choice, and a fourth step will never appear.
- The tag level describes what can be done with this tag. It holds two things today and will gain more; collapsing it for "only one entry left" would mean squeezing every future entry back into the level above, whose meaning is "which tag" rather than "what to do with this tag".

So it stays, at the cost of one Enter press.

**The clone entry is hidden by "already present locally", judged from the same source as the list marker.** Both compare `versionOfTag(tag)` against the local version names, so the list can never mark a tag that can still be cloned. The "target directory already exists" check inside `cloneTag()` stays: user keystroke time passes between the local judgement and the actual clone, so the directory can appear in between — a real window, not a duplicated guard.

**Local version names are re-read every round, not once on entering the level.** The user may have just cloned from this very level and pressed `q` to come back, at which point "Clone locally" must disappear at once; otherwise they would think the clone did not happen.
