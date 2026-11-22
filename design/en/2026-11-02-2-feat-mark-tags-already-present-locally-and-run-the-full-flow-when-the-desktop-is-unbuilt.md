# Mark tags already present locally, and run the full flow directly when the desktop is unbuilt

## Direct cause

Three places exposed the same problem: the state only became visible after the user had already walked into it.

1. The tag list showed only tag names. Which ones had been cloned could only be recalled from memory or matched against an impression across dozens of rows; selecting an existing tag and choosing "Clone locally" yielded merely "already exists, nothing was changed" — one click buying a fact that could have been shown beforehand.
2. The desktop marker on a version row read "未就绪". "Ready" is the manager's internal term, while the other marker on the same row reads "未构建" — one states a condition, the other an action, and the phrasing does not form a set. Worse, "未就绪" carries no subject, so sharing one pair of parentheses with the version's own build state makes it unclear which one it describes.
3. Selecting "Build desktop" while the desktop was unbuilt opened a menu containing exactly one entry, "full flow (three steps in order)". A menu with one entry offers no choice, and that Enter press was pure ceremony.

## Solution

- A new text constant `TAG_MARK_LOCAL = '本地已存在'`. The entry construction in `tagList()` moves inside the loop: each round reads `listLocalVersions()` once for the local version names, compares them through `versionOfTag(tag)`, and renders a hit as `dsh-v0.2.1-rc.2（本地已存在）`.
- `VERSION_DESKTOP_NOT_READY` changes from `'未就绪'` to `'桌面版未构建'`; `describeLocalVersion()` adds that item only when it is not ready and adds nothing when it is (the former `VERSION_DESKTOP_READY` is deleted).
- `desktopBuildMenu()` now sets `mode` to `'all'` directly and skips the question when `isReady` is false, then goes on to the existing no-proxy notice and `runVersionDesktopBuild()`; the four-entry menu appears only when it is ready. Those four entries move from inside the function to the module-level `BUILD_MENU`, shaped like `TAG_MENU`.

## Approach

**The mark compares directory names, not tag names.** A local directory name is `versionOfTag(tag)` with the `dsh-` prefix stripped, so tag names and directory names are not equal; comparing tag names directly would match nothing. Stripping the prefix is already `versionOfTag`'s job in `semver.ts`, and it is reused here rather than re-slicing the string.

**The names are re-read on every round of the list, not once on entering the level.** The user may have just cloned from this very level and pressed `q` to come back, at which point the new directory already exists; reading only on entry into `tagList()` would leave that tag unmarked in the list they returned to — precisely the moment they want to confirm it.

**Local version names are read in one batch rather than probing a directory per tag.** There are dozens of upstream tags, and one `existsSync` each would trade dozens of system calls for one boolean; `listLocalVersions()` already reads the directory once.

**The mark reads "本地已存在" rather than "已克隆".** The directory may also have been copied in by the user, which is not this tool's clone; "already present" states only what is on disk and does not recall the origin on the user's behalf.

**The desktop item spells out "桌面版未构建".** One row may carry two markers at once, one of them being the version's own "未构建"; with a bare "未就绪" the two words sit in the same parentheses and the user cannot tell which points at the version and which at the desktop.

**Nothing is marked when it is ready.** Only negative states are marked, matching the version's own "未构建": requiring both states to be marked would leave every healthy version trailing two "all ready" tags, when what the user needs to see is which one is not usable yet. It also removes a constant that was unconditionally positive.

**While unbuilt, no menu is opened and the full flow runs directly.** Being unbuilt means more than one piece is missing, so redoing any single step would not make it launchable, and that level therefore offered exactly one entry anyway. Where there is no choice to make, the user should not pay an Enter press for it; the four-entry menu means something only once it is ready, when the user has changed the mirror or cleared the Electron cache and needs to redo just the affected step.

**The no-proxy notice stays on both paths.** It speaks to "this step reaches the network and a slow download is hard to tell apart from a hang", which has nothing to do with which entry was chosen; running the full flow directly needs it more, because the user never saw the words "full flow" in a menu and does not know something is about to be downloaded.

**The four entries become a module-level `BUILD_MENU`.** Hoisted out of the function it no longer depends on a local variable, and its shape matches `TAG_MENU` and `VERSION_MENU` in the same file; each `key` is already the mode passed to `runVersionDesktopBuild`, so a selection needs no string-to-union conversion afterwards.
