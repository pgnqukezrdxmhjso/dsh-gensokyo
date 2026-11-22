# Every file delete and copy is wrapped in try, failures reported through the return value

## Direct cause

`rmSync` and `cpSync` were called bare at eight sites:

| Location | Operation |
|---|---|
| `space.ts` `renameSpace` | clear the target after a failed copy, then delete the source |
| `space.ts` `removeSpace` | delete the whole instance directory |
| `space.ts` `createSpace` | clear the directory after a failed data copy |
| `profiles.ts` `renameProfileDir` | clear the target, delete the source |
| `profiles.ts` `removeProfileDir` | delete the profile directory |
| `desktop.ts` `removeUserData` | delete the Electron data |
| `local.ts` `deleteVersion` | delete the version directory |
| `controllers.ts` `cloneTag` | remove clone residue |

Their failure modes are concrete: a file held by another process (Electron, a running dsh, a file manager with the directory open), insufficient permission, a full disk. And every method involved **returns a boolean**, with callers choosing which message to show from that value.

Called bare, a failure throws all the way to the top-level `catch` in `main.ts` and the process exits with code 1. Instead of "delete failed: directory still in use" the user sees the program crash.

## Solution

Wrap each in `try` and return according to meaning:

```ts
try {
  rmSync(root, { recursive: true, force: true })
} catch {
  return false
}
```

Cleanup-style calls (removing residue, removing the source directory) do not return `false` on failure; they note the case in a comment and continue:

```ts
try {
  rmSync(source, { recursive: true, force: true })
} catch {
  // If it cannot be removed, leave it; the rename still counts as a success.
}
```

## Reasoning

**The return type forces the catch.** These eight methods are typed `boolean` or `Promise<boolean>`, and every call site reads `if (ok) success else report a failure`. One path returning `false` while another throws turns one user action into two different behaviours, and the throwing path also takes the whole program down.

**Cleanup and primary operations must be treated differently, because they affect the outcome differently.**

- A failed instance deletion means the instance is still there and the user's click did nothing, which must be stated plainly.
- A failed source deletion during a rename means the target already exists and the rename looks complete. Reporting a failure would make the user think it did not happen and retry, copying everything again.
- A failed residue cleanup after a failed clone occurs in a round that already failed; the residue at most makes the next clone report "already present".

**`force: true` already swallows "does not exist", so only real faults can throw.** There is no need to check `existsSync` before the `try`; that would add a system call and still not distinguish the failure reason.

**The `try` wraps one statement only.** Including the surrounding checks would make "the file does not exist" and "the delete failed" share one exit, leaving a reader unable to tell which produced the `false`.

## Verification

| Case | Before | After |
|---|---|---|
| Instance directory in use, deletion fails | Exception reaches the top, exit code 1 | Returns `false`, shows "delete failed: directory still in use" |
| Source directory in use during a rename | Process exits, two copies left behind | Treated as success, source remains |
| Residue cannot be removed after a failed clone | Process exits | The failure message is shown, residue awaits the next attempt |
| Directory does not exist | No exception (`force: true`) | Same |
| Bare `rmSync` / `cpSync` across the project | 8 | 0 |
| `npx tsc --noEmit` | | 0 errors |
| `npx oxlint src` | | 0 warnings, 0 errors |
| `pnpm verify` | | all 11 checks pass |
