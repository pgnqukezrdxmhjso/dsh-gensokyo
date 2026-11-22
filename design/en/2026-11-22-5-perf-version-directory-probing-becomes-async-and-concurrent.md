# Version directory probing becomes asynchronous and concurrent, with four call sites fixed

## Direct cause

`isCloneComplete` used `spawnSync('git', ...)` to decide whether a version directory holds a complete clone, and `listLocalVersions` called it once per directory.

A single `spawnSync` measured about 100 milliseconds, and the number of version directories is unbounded: each cloned tag adds one. Eight directories meant 800 milliseconds during which the event loop was fully occupied and the interface answered no keys.

At the same time `currentVersion` in `versions.ts` parsed JSON without protection. A hand-edited, corrupt `versions/current/package.json` threw an exception that travelled up to the `catch` in `loadTags` and was reported as a network failure — "fetching tags failed: Unexpected token…" — sending the user to investigate the network.

## Solution

`isCloneComplete` becomes asynchronous `spawn`, probed concurrently through `Promise.all`:

```ts
export function isCloneComplete(versionRoot: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const probe = spawn('git', ['-C', versionRoot, 'rev-parse', '--verify', 'HEAD'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
    let complete = false
    let settled = false
    const settle = (value: boolean): void => { if (settled) return; settled = true; resolve(value) }
    probe.stdout.on('data', (chunk: Buffer) => { if (chunk.toString('utf8').trim() !== '') complete = true })
    probe.on('error', () => { settle(false) })
    probe.on('close', (code: number | null) => { settle(code === 0 && complete) })
  })
}
```

```ts
const complete = await Promise.all(candidates.map(entry => isCloneComplete(entry.path)))
```

`currentVersion` swallows corrupt JSON internally and falls back to `git describe`:

```ts
try {
  const parsed: unknown = JSON.parse(readFileSync(manifest, 'utf8'))
  ...
} catch {
  // Corrupt JSON: let git describe take over.
}
```

`highestLocalVersion`, `checkUpdate`, and `hasBuiltVersion` become asynchronous too, and twelve call sites gain `await`.

## Reasoning

**Concurrency rather than sequencing, because the probes are independent.** Each directory starts one git process and depends on no other, so the total cost when started together is that of the slowest one. Measured: eight directories drop from about 800 milliseconds to 134.

**No concurrency cap, because the count is bounded already.** The number of version directories equals the number of dsh versions the user cloned by hand, at most a dozen in practice. Thirty concurrent probes measured 542 milliseconds, still acceptable, so introducing a semaphore pool would be over-engineering.

**`stderr` must be ignored explicitly.** git writes one error line to stderr for a non-repository directory, and nothing here reads that end of the pipe; a full buffer would block the child process and therefore the probe.

**`error` and `close` both fire, so only the first may count.** A failed spawn emits `error` and then `close`; a second `resolve` would be a no-op, but the intent should be spelled out with `settled`, otherwise a reader cannot tell which result takes effect.

**Corrupt JSON is absorbed inside `currentVersion`, not distinguished in `loadTags`.** That `catch` is responsible for "fetching tags failed"; by the time it runs the error has lost its context and cannot separate a network problem from a local file problem. Absorbing at the source leaves the worst case as a missing version number, which is far better than sending the user to check the network.

**The easy thing to miss when going asynchronous is `await` at the call sites, and type checking does not report it.** After the change, positions such as `!this.hasBuiltVersion()` and `!isCloneComplete(...)` are valid expressions either way, but the former is permanently `false` — the branch never runs, with no compiler warning. Two such spots were in fact missed and were caught by oxlint's `no-misused-promises` and `no-unnecessary-condition`.

## Additional benefit

Every `JSON.parse` in `versions.ts` now has protection, so the `catch` in `loadTags` can only receive genuine network errors.

## Verification

| Case | Result |
|---|---|
| One valid directory | true |
| A directory that does not exist | false |
| Eight directories concurrently | 134 ms, all true |
| Eight directories sequentially (control) | 687 ms |
| Thirty directories concurrently | 542 ms |
| Corrupt `package.json` | No exception, falls back to `git describe` |
| Empty file / no `version` field / file missing | All fall back to `git describe` |
| `!hasBuiltVersion()` and `!isCloneComplete()` | Both missing `await`s fixed, oxlint silent |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
