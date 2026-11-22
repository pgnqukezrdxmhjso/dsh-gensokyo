# Cleanup must cover every exit, reads need the same protection as writes, and deletes must be re-checked

## Direct cause

All three protected only half of the operation.

**1. The `resize` listener in `pager.ts` only covers the key-driven exit path.**

```ts
const unwatch = this.terminal.watchResize((): void => { render() })
return await new Promise<PagerOutcome>((resolve) => {
  const finish = (outcome: PagerOutcome): void => { ...; unwatch(); ... }   // only keys reach this
  ...
  render()      // if this throws -> the promise rejects -> unwatch is skipped
})
```

Both the first `render()` and the redraw on resize can throw (a failed stdout write, unexpected input inside `wrappedRows`). When they do, the listener stays on `process.stdout`: the layer has exited while the callback still points at this frame's closure.

**2. `readFileSync` sits outside `try` in `gitconfig.ts` and `desktop.ts`.**

```ts
const existing = existsSync(path) ? readFileSync(path, 'utf8') : ''      // gitconfig
const original = readFileSync(source, 'utf8')                            // desktop
```

Both wrap their writes in `try`, and the comments even say "a failed write must not make startup fail … throwing here takes the whole program down", but the reads were missed.

Measured, with `manager/gitconfig` mistakenly created as a directory:

```
existsSync(directory) = true
readFileSync throws EISDIR: illegal operation on a directory, read
```

**3. Three delete functions did not re-check after deleting.**

| Function | Before |
|---|---|
| `removeVersion` (`local.ts`) | `return true` |
| `removeSpace` (`space.ts`) | `return true` |
| `removeProfileDir` (`profiles.ts`) | `return !existsSync(dir)` (always correct) |

`rmSync` not throwing is weaker than "the path is gone" (concurrent writers can leave a partial delete). Without the re-check the UI says "deleted" while the entry is still listed.

## Solution

`pager.ts` wraps the promise in `try/finally`:

```ts
try {
  return await new Promise<PagerOutcome>((resolve) => { ... })
} finally {
  unwatch()
}
```

Wrap the read:

```ts
let existing = ''
try {
  if (existsSync(path)) existing = readFileSync(path, 'utf8')
} catch {
  // Unreadable counts as empty.
}
```

Re-check before reporting the delete:

```ts
return !existsSync(root)
```

## Reasoning

**Cleanup must live where every path passes, not behind one entry.** Once a resource is acquired on entry, its release has to cover every way of leaving: normal return, explicit exit, and throw. `finish` handles the "user pressed a key" entry and cannot cover exceptions.

**Releasing twice inside `finally` is safe, provided the release is idempotent.** Verified: the unhook returned by `watchResize` in `terminal.ts` tolerates a repeated `removeListener` and `clearTimeout`. So both the call inside `finish` (immediate on the normal path) and the one in `finally` (the safety net) can stay.

**"A failed write must not stop the program" applies to reads just as well.** A failed read or write of a config should both degrade, neither should exit the process. Protecting only the write side shows the judgement was made from the operation's kind (writes are riskier) rather than its actual role (both are config I/O).

**A successful `rmSync` says less than "the path no longer exists".** It means "no exception was thrown". One `existsSync` before reporting turns that into a checkable fact.

**Two functions with the same signature in one project should share one verdict.** The difference between `removeSpace` and `removeProfileDir` was an omission, not a business distinction. All 6 delete functions now agree.

**Not every `rmSync` needs the re-check.** Three other sites in the project are intentionally left alone:

| Location | Meaning | Why no re-check |
|---|---|---|
| `profiles.ts`, deleting the source after a rename | target already built; failing to delete the source still counts as a successful rename | it promises "rename done", not "directory gone" |
| `space.ts`, same | same | same |
| `space.ts`, rollback after a failed create | the main return value is already `false` from the `catch` | rollback is best-effort |

## Verification

### `pager.ts`

| Path | Does `unwatch` run |
|---|---|
| `q` / Esc / `Ctrl+C` / `Ctrl+H` | yes (`finish`) |
| First `render()` throws | **yes (no before)** |
| Resize redraw throws | **yes (no before)** |

### `gitconfig` / `desktop`

| Case | Before | After |
|---|---|---|
| Config path is a directory | throws `EISDIR`, process dies | treated as empty, writes normally |
| `dev.ts` unreadable | throws, process dies | falls back to the original entry |
| Empty file + set proxy | works | unchanged |
| User content + clear proxy | user content preserved | unchanged |

### Delete functions

| Case | Before | After |
|---|---|---|
| Directory deleted normally | `true` | `true` |
| Directory in use, `rmSync` throws | `false` | `false` |
| `rmSync` did not throw but the directory survives | **`true`** | **`false`** |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
