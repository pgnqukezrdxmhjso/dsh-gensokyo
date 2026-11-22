# Cleanup must not hang off the success entry only; re-check after deleting; keep one copy of the exit handling

## Direct cause

All three differ in how careful the start and the end of one action are.

**1. The `resize` listener in `pager.ts` only covers the key-driven exit path.**

```ts
const unwatch = this.terminal.watchResize((): void => { render() })
return await new Promise<PagerOutcome>((resolve) => {
  const finish = (outcome: PagerOutcome): void => { ...; unwatch(); ... }   // only keys reach this
  ...
  render()      // if this throws -> the promise rejects -> unwatch is skipped
})
```

Both the first `render()` and the redraw on resize can throw (a failed stdout write, unexpected input inside `wrappedRows`). When they do, the `resize` listener stays on `process.stdout`: the layer has exited while the callback still points at this frame's closure.

**2. `removeSpace` in `space.ts` does not re-check after deleting.**

```ts
try {
  rmSync(root, { recursive: true, force: true })
} catch {
  return false
}
return true            // no throw means true
```

While `removeProfileDir` in `profiles.ts` does:

```ts
try {
  rmSync(dir, { recursive: true, force: true })
} catch {
  return false
}
return !existsSync(dir)
```

Both are "delete a directory, report a boolean", yet the verdicts differ. `rmSync` not throwing is weaker than "the directory is gone" (concurrent writers can leave a partial delete), so without the re-check the UI says "deleted" while the entry is still listed.

**3. `main.ts` wrote the exit path twice.**

```ts
await helper.getByName<Exiter>('exit').quit(error instanceof ExitRequested ? error.code : 1)
...
await helper.getByName<Exiter>('exit').quit(0)
```

One sentence in two places; editing one easily misses the other.

## Solution

`pager.ts` wraps the promise in `try/finally`:

```ts
try {
  return await new Promise<PagerOutcome>((resolve) => { ... })
} finally {
  unwatch()
}
```

`removeSpace` re-checks before reporting:

```ts
return !existsSync(root)
```

`main.ts` extracts `exitWith`:

```ts
async function exitWith(code: number): Promise<never> {
  return await helper.getByName<Exiter>('exit').quit(code)
}
```

## Reasoning

**Cleanup must live where every path passes, not behind one entry.** Once a resource is acquired on entry, its release has to cover every way of leaving: normal return, explicit exit, and throw. `finish` handles the "user pressed a key" entry and cannot cover exceptions.

**Releasing twice inside `finally` is safe, provided the release is idempotent.** That was verified: the unhook returned by `watchResize` in `terminal.ts` tolerates a repeated `removeListener` and `clearTimeout`. So both the call inside `finish` (immediate on the normal path) and the one in `finally` (the safety net for exceptions) can stay.

**A successful `rmSync` says less than "the path no longer exists".** It means "no exception was thrown", which under concurrent writes, permissions or a network drive may still mean a partial delete. One `existsSync` before reporting turns that into a checkable fact.

**Two functions with the same signature in one project should share one verdict.** The difference between `removeSpace` and `removeProfileDir` is not a business difference, it is an omission. A reader who finds two functions doing the same thing with different shapes will assume there is a reason they did not understand.

**Duplicate teardown statements should be extracted, because they stand for a convention.** Both places matching today is a coincidence; after `exitWith` exists, "every exit goes through it" has a name, and a third exit is unlikely to forget it.

## Verification

### `pager.ts`

| Path | Does `unwatch` run |
|---|---|
| `q` / Esc | yes (`finish`) |
| `Ctrl+C` | yes (`finish`) |
| `Ctrl+H` | yes (`finish`) |
| First `render()` throws | **yes (no before)** |
| Resize redraw throws | **yes (no before)** |

### `removeSpace`

| Case | Before | After |
|---|---|---|
| Directory deleted normally | `true` | `true` |
| Directory in use, `rmSync` throws | `false` | `false` |
| `rmSync` did not throw but the directory survives | **`true`** | **`false`** |

### `paginate` boundaries (inlined in `pager.ts`)

| Input | Result |
|---|---|
| 10 lines / limit 3 | 3+3+3+1 |
| One line of 5 / limit 3 | `[1]` (an oversized single line still gets its own page) |
| Empty input | `[[]]` (never zero pages) |
| Everything fits | 1 page |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
