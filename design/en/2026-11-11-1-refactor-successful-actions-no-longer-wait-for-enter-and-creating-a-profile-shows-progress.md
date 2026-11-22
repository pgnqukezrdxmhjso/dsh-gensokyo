# Successful actions no longer wait for Enter, and creating a profile shows progress

## Direct cause

Two things, in opposite directions: one is **already finished yet still demands a keypress**, the other is **running with nothing on screen**.

The former: deleting a profile, renaming a profile, creating a profile, setting the desktop app as the default launch, deleting an instance, changing the Electron mirror, changing the GitHub proxy — the configuration is already written when these finish, yet a result line sits there waiting for Enter.

The latter: creating a profile starts a dsh subprocess (`--profile <name> --from-default-profile web --help`) that installs dependencies and writes directories, and the screen stays empty meanwhile. After typing the name the user sees nothing and cannot tell whether it is running or stuck.

## Solution

1. Seven successful paths drop `waitEnter` and their result line, returning straight to the parent level:
   - Rename a profile → back to profile management;
   - Delete a profile → back to profile management;
   - Create a profile → back to profile management;
   - Set the desktop app as the default launch → `continue` to refresh the level;
   - Delete an instance → `return true` to instance management on success;
   - Change the Electron mirror / GitHub proxy → back to the settings level.
2. `renameExistingProfile` becomes symmetric with `renameExistingSpace`: the return value changes from `Flow` to `{ flow, name }`, and the caller stays on the same level under the new name.
3. New `PROFILE_CREATE_IN_PROGRESS = '新建中'`, written before `createProfile` runs.
4. Copy with no remaining callers is deleted: `profileRenamed`, `profileCreated`, `PROFILE_DELETED`, `DESKTOP_DEFAULT_DONE`, `SPACE_DELETED`, `mirrorUpdated`, `MIRROR_RESTORED`, `githubProxyUpdated`, `GITHUB_PROXY_CLEARED`.

**Every failure message stays**: `PROFILE_DELETE_FAILED`, `PROFILE_RENAME_FAILED`, `SPACE_DELETE_FAILED`, `profileCreateFailed` and the rest still write a result line and wait for Enter.

## Reasoning

**The test for dropping the keypress is whether the next screen is itself the confirmation.** After a delete the entry is gone from the list, after a rename the list shows the new name, after a mirror change the menu label carries the new address — each is confirmation visible one frame later, and another line would say the same thing twice. The name of a newly created profile, the data directory of a created instance, and the path of a generated launcher are content the user must remember or copy, so those still stop.

**Failures cannot be dropped along with them.** On failure nothing on screen changes — the list looks exactly the same and the user assumes the keypress missed. Those paths keep both the line and the Enter, since that line is the only clue.

**"新建中" is four characters and no progress bar.** The subprocess is dsh's own and the manager cannot observe its progress; a fabricated percentage would be worse than none.

**Renaming has to update the caller's lookup key too.** This is the shared trap in both rename functions: the caller looks the item up by the name in its parameter, so after a successful rename `find` returns undefined and the level exits — the user sees "I renamed it and got bounced out". Both now keep the name in a mutable variable and update it on success.

## Verification

| Case | Result |
|---|---|
| Rename a profile successfully | Stays on profile management with the new name in the list |
| Delete a profile successfully | Returns to profile management with the entry gone |
| Create a profile | Shows "新建中" first, then returns to profile management with the new profile listed |
| Set the desktop app as the default launch | The label becomes "已是默认启动" immediately |
| Delete an instance successfully | Returns to instance management with the instance gone |
| Change the mirror / GitHub proxy | Returns to the settings level with the label carrying the new address |
| Any of the above failing | Still writes the failure line and waits for Enter |
