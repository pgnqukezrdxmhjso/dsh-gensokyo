# Every probe after a directory listing must tolerate "the entry is already gone"

## Direct cause

Both places left an unprotected window between "list the directory" and "probe each entry".

**1. `lstatSync` in `listLocalVersions`.**

```ts
const candidates = names
  .filter(name => name !== currentFolder)
  .map(name => ({ name, path: join(root, name) }))
  .filter(entry => lstatSync(entry.path).isDirectory())
```

`readdirSync` is wrapped in `try`; `lstatSync` is not. Measured: delete one directory after `readdirSync` and `lstatSync` throws:

```
ENOENT: no such file or directory, lstat '...\versions\b'
```

**2. `readdirSync` in `listSpaceProfiles`.**

```ts
if (existsSync(root)) {
  for (const name of readdirSync(root)) {
```

`existsSync` passed, but the directory is gone by the time `readdirSync` runs, which throws `ENOENT` as well.

Both trigger in the same situations: the user cleaning up in Explorer, a running `git clean`, or another instance's delete flow running at the same time. The exception reaches the top of `main.ts` and the process exits.

Two other loops of the same kind in this project were already protected: the `statSync` in `space.ts` is wrapped in `try`, and so is the `readdirSync` in `plugins.ts`. Only these two were missed.

## Solution

`environment.ts` becomes an explicit loop with a `try` per probe:

```ts
const candidates: Array<{ name: string; path: string }> = []
for (const name of names) {
  if (name === currentFolder) continue
  const path = join(root, name)
  try {
    if (lstatSync(path).isDirectory()) candidates.push({ name, path })
  } catch {
    // The directory is gone; it should not appear in the list anyway.
  }
}
```

`profiles.ts` wraps the listing itself:

```ts
let listed: string[] = []
try {
  listed = readdirSync(root)
} catch {
  // Treat it as "nothing on disk", and still list the names from the config.
}
for (const name of listed) {
```

## Reasoning

**"List first, probe each afterwards" carries a window by construction, because a system call sits between the two steps.** Nothing between them is locked or prevents an external delete. So the rule cannot be "it was listed a moment ago, therefore it is still there"; it can only be "check whether it is there at the moment of the probe".

**Both layers need protection; fixing one is not enough.** In `profiles.ts`, the `existsSync(root)` and `readdirSync(root)` pair has a window too, and the `statSync` inside the loop is a third layer. Three independent positions; patching only the middle one still crashes.

**The exception must not reach the top, because this is not the program's fault.** A directory deleted from outside is normal usage, and the handling is "it is gone, skip it". That is the same stance as the existing `catch` around `readdirSync` in `environment.ts`: "the path was replaced by a file, or is exclusively locked, between the check and the listing: treat it as no versions at all".

**The failure result must match "really nothing", so callers see no difference.** `environment.ts` skips the vanished directory and `profiles.ts` falls back to listing only the names from the config; both produce a list the caller can use directly, without having to distinguish "empty" from "went wrong".

## Verification

| Case | Before | After |
|---|---|---|
| Directory deleted after `readdirSync` (`environment.ts`) | throws ENOENT, process exits | that entry is skipped, the rest list normally |
| Directory deleted after `existsSync` (`profiles.ts`) | throws ENOENT, process exits | treated as no profiles on disk, config names still listed |
| All directories present | normal | normal, behaviour unchanged |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
