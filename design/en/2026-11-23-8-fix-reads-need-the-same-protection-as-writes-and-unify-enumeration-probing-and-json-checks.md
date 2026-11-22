# Reads need the same protection as writes; enumeration and per-entry probing must both assume an entry can vanish; one JSON check project-wide

## Direct cause

All three protect only half of the operation.

**1. `readFileSync` in `gitconfig.ts` sits outside `try`.**

```ts
const existing = existsSync(path) ? readFileSync(path, 'utf8') : ''
```

The write in the same function is protected, and the comment even says "a failed write must not make startup fail … throwing here takes the whole program down", but the read was missed.

Measured, with `manager/gitconfig` mistakenly created as a directory:

```
existsSync(directory) = true
readFileSync throws EISDIR: illegal operation on a directory, read
```

That takes the whole program down, for a file whose only job is to say whether a proxy is in effect.

**2. Two directory enumerations and their per-entry probes are unprotected.**

`listSpaces` in `space.ts`:

```ts
if (!existsSync(root)) return []
for (const name of readdirSync(root)) {     // no try
```

The `lstatSync` inside `listLocalVersions` in `environment.ts` is the same. Both are the "`existsSync` passed, but the directory was deleted by the time of the next syscall" case, which throws `ENOENT` up to the top.

**3. Of the 7 JSON checks in the project, 3 lacked `Array.isArray`.**

| Location | Before |
|---|---|
| `readConfig` in `space.ts` | missing |
| `releaseBodyOf` in `base/github.ts` | missing |
| `readState` in `state.ts` | missing (patched in an earlier round) |
| the other 4 | present |

None of these three misbehave (an array has no `version` or `body` property, so the later checks yield `undefined`), but one thing should have one form.

## Solution

Wrap the read:

```ts
let existing = ''
try {
  if (existsSync(path)) existing = readFileSync(path, 'utf8')
} catch {
  // Unreadable counts as empty; the file is rewritten below anyway.
}
```

Wrap the enumeration and each probe:

```ts
let listed: string[] = []
try {
  listed = readdirSync(root)
} catch {
  // Treat it as none at all.
}
for (const name of listed) {
  try {
    if (lstatSync(path).isDirectory()) candidates.push({ name, path })
  } catch {
    // The directory is gone.
  }
}
```

Unify the JSON check:

```ts
if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return ...
```

## Reasoning

**The reason "a failed write must not stop the program" applies to reads just as well.** A failed read or write of a proxy config should both degrade, neither should exit the process. Protecting only the write side shows the judgement was made from the operation's kind (writes are riskier) rather than its actual role (both are just config I/O).

**An enumeration returns a snapshot whose lifetime ends at the next syscall.** Nothing locks the gap, so anything can be deleted from outside. The rule therefore cannot be "it was listed a moment ago", only "is it there at the moment of the probe". The two layers (the listing itself, each probe) are independent and both need protection.

**The result has to match "really nothing" so callers can use it directly.** Skipping vanished entries and falling back to the names in the config both produce a list that can be consumed as-is, with no need for the caller to distinguish "empty" from "went wrong".

**One thing should have one form even when the current results agree.** The sites missing `Array.isArray` are correct only because "nothing downstream happens to iterate the value". If someone later adds `for (const x of parsed)`, an array becomes an iterable that expands, and the omission lets that change go unnoticed. An explicit check pins the conclusion at the entry point.

## Verification

### The three `gitconfig` inputs

| Case | Result |
|---|---|
| Empty file + set proxy | `[url "..."]` section written correctly |
| User content + clear proxy | user content preserved, `[url]` section removed |
| Path is a directory | **does not crash** (threw `EISDIR` before), new content written |

### JSON check consistency

| Location | After |
|---|---|
| `desktop-state.ts` | present |
| `plugins.ts` | present |
| `profiles.ts` (two sites) | present |
| `space.ts` | present |
| `state.ts` | present |
| `base/github.ts` | present |

All 7 agree.

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
