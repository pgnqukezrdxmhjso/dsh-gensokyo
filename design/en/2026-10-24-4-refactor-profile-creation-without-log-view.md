# Stop using the log view for profile creation and trim several messages

## Direct cause

Four requests from the user:

- "profile创建的时候别用日志模式" — creating a profile opened the full-screen log view even on success, requiring `q` to get back, while the user has no need to watch dsh create a directory.
- "profile 目录有没有创建不需要显示" — the profile list and detail carried "目录已在 / 目录还没建出来".
- The default-profile deletion message should collapse from three lines to one: "不能删除默认的profile".
- The instance-creation success message should list instance name, version, and directory on separate lines, and "默认实例不许删除" should be added.

## Solution

- `logview.ts` gains `captureRunner()`: collects stdout/stderr in memory, takes over neither the screen nor the keyboard, and exposes `output()` for the collected text. `createNewProfile` uses it, and only on failure does it call `openLogView` to replay that output so the user can see what dsh itself said.
- The two directory markers are removed from `manageProfile`'s `marks` and from `describeProfile`.
- The default-profile deletion message becomes one line; the instance-creation success message becomes three lines; `manageSpace`'s delete branch gains a default-instance guard.

## Approach

The log view itself is not wrong; treating it as the universal wrapper for every subprocess was. Cloning, building, and launching dsh are processes whose progress *is* what the user wants (progress, compile errors, service logs), whereas the successful path of creating a profile has exactly one conclusion — it was created. Hiding that conclusion behind a screen that needs `q` to leave costs a keystroke to read one line. So the split is by whether the process is something the user wants to watch: `openLogView` when yes, `captureRunner` when only the result matters.

The failure path keeps the log view because failure is precisely when the user needs the process. By then the output is already accumulated in `captureRunner`, so `openLogView` plus a single `note()` replays it and the user can still page back through it — steadier than printing that output straight into the owned area, where lines beyond the terminal height get truncated and long wrapped error text is harder to locate. The added cost is one view open and one `q` press on failure, in exchange for skipping both on success.

Not taking over the screen has a second benefit: stdin stays out of raw mode while it runs, so Ctrl+C is delivered as a real signal to the whole process group and the child dies with it. Aborting mid-run therefore still has a path, just no progress to watch — acceptable for a path this short (dsh creating one profile directory).

Those two directory markers deserve removal because "目录还没建出来" is a **normal** state, not an anomaly: the default profile of a fresh instance has its directory created by dsh on first launch, so flagging it treats the ordinary flow as suspicious. The user can act on neither line and must read them repeatedly. The `onDisk` field stays — renames use it to decide whether there is a directory to move, which is its real purpose.

"默认实例不许删除" follows the same trade-off as "the default profile cannot be deleted": with no `-t`, `-r` picks the default instance, and with no profile it picks the default profile, so deleting either leaves that command without a target. Blocking before the delete lets the user continue after changing one setting (make another one default); letting it through means the failure surfaces only when `-r` later cannot find a target, by which point the cause is several screens away.
