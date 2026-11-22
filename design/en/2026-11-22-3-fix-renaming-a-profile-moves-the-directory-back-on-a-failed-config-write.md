# Renaming a profile moves the directory back when the config write fails

## Direct cause

`renameExistingProfile` renames in two steps: it moves the directory, then rewrites the key in `space.json`.

```ts
const moved = profile.onDisk ? await this.profileStore.renameProfileDir(...) : true
if (!moved) { /* report and return */ }
await this.spaceStore.renameProfileKey(space.name, config, profile.name, name)
```

The second step has no protection. When the write fails the exception reaches the top-level `catch` in `main.ts`, the process exits with code 1, and at that moment the directory already carries the new name while the config still holds the old one.

On the next start `listSpaceProfiles` takes the union of both sources, so one profile shows up twice: the old name has a full config entry but no directory (not launchable), and the new name has a directory but no config entry (every argument empty). Neither is usable.

## Solution

Wrap the second step in `try` and move the directory back on failure:

```ts
try {
  await this.spaceStore.renameProfileKey(space.name, config, profile.name, name)
} catch {
  if (profile.onDisk) await this.profileStore.renameProfileDir(space.name, name, profile.name)
  this.terminal.writeLines([PROFILE_RENAME_ROLLED_BACK])
  ...
}
```

When the rollback itself fails, the same single line is reported: the config could not be written and the directory is unchanged. Nothing is said about which directory failed to move back.

## Reasoning

**The rollback very likely succeeds, because the same capability was just proven.** Reaching this point means the copy and delete inside `renameProfileDir` both succeeded, so disk access, free space, and path validity were all just verified. The rollback performs the same kind of operation, so its failure probability is far below a cold attempt.

**Even a failed rollback is no worse than no rollback.** In the worst case what remains is a new-named directory beside an old-named config entry, exactly the state produced without any rollback. The step can therefore only improve the outcome; it cannot introduce a new failure shape.

**The user is not told which directory failed to move back.** The directory name and the config key are two pieces of internal data, and that relationship is not something the user should know; telling him about it gives him no means to act. Reporting a plain "did not change" and repainting the list leaves him seeing the old name still present, which is the truth he can work with.

**Both failure shapes share one line of copy.** "The directory was restored" is false when there was no directory to move (a default profile before its first launch), while "the directory is unchanged" is accurate in both cases.

## Verification

| Case | Directory | Config key | What the user sees |
|---|---|---|---|
| Normal | new name | new name | Back to the list, name changed |
| Config write fails, rollback succeeds | old name | old name | Rename failed: config not written, directory unchanged |
| Config write fails, rollback fails | new name | old name | Same as above (identical to no rollback) |
| No directory to move | — | old name | Same as above |
| Directory move fails | old name | old name | Rename failed: the directory may no longer exist |
| `npx tsc --noEmit` | | | 0 errors |
| `npx oxlint src` | | | 0 warnings, 0 errors |
| `pnpm run build` | | | passes |
