# The resize listener is released in finally, and a stale directory no longer downgrades the desktop choice

## Direct cause

Both defects depend on a condition that only holds in one particular ordering.

**1. The `resize` listener in `selectFrom` leaks on the error path.**

```ts
const unwatch = this.terminal.watchResize(still)
const picked = await this.settle(...)   // this can throw
unwatch()                                // skipped when it does
```

And `settle` deliberately rethrows unexpected errors:

```ts
if (name !== EXIT_PROMPT_ERROR) throw error
```

Once it throws, `unwatch()` is skipped and the listener stays on `process.stdout`. The layer has exited but the callback still points at that frame's closure, so the next resize writes into an abandoned `config`.

The other two `watchResize` sites in the project are safe: `pager.ts` releases inside the promise's `finish`, and `logview.ts` releases in `teardown` guarded by `torn`. Only this one used a bare pair.

**2. `cloneTag` silently downgrades "build runtime and desktop" on a stale directory.**

| Step | Code | Result |
|---|---|---|
| 1 | `stale = existsSync(target) && !await isCloneComplete(target)` | detected as residue |
| 2 | `rmSync(target)` | **the directory is deleted** |
| 3 | `hasDesktop(target)` reads `target/apps/desktop/package.json` | the directory no longer exists, so always false |
| 4 | `mode = 'build'` | the user's choice is downgraded |
| 5 | shows "this version has no desktop app" | **wrong** |

Step 5 is a false statement: that version does ship the desktop app, the interrupted clone simply never fetched it. The user concludes the tag does not support the desktop.

`design/zh/2026-11-06-1-feat-克隆选项改成四选一并分辨克隆是否完成.md` records that this scenario really happened (`v0.2.2-rc.1` had `.git` present but `objects` empty).

## Solution

Release in `finally`:

```ts
let picked: PromptResult<T | symbol>
try {
  picked = await this.settle(...)
} finally {
  unwatch()
}
```

Skip the desktop check for a stale directory:

```ts
const desktopAvailable = stale || this.desktop.hasDesktop(target)
```

## Reasoning

**A release statement must cover every exit path, including exceptions.** Of the three `watchResize` sites, only this one used a bare "register, await, release", because the other two happen to have a finishing function to hang the release on. `finally` is the smallest change: it leaves the structure alone and only moves the release to a place both the normal and the error path pass through.

**A stale directory's contents are untrustworthy by definition, so judging by them is judging with invalid data.** `stale` means "the directory exists but the clone never completed". Its `apps/desktop` may be half-downloaded or entirely absent. Asking it whether the version ships a desktop app yields no reliable answer — and the question is asked after the directory has been deleted, so the answer is always false.

**Skipping the check rather than finding another source.** The alternative is probing the remote before cloning (ask GitHub whether that tag has `apps/desktop`), which costs an extra network request plus failure handling; and when the desktop app really is absent, the build step fails and explains itself, so the user reaches the same accurate conclusion.

## Verification

| Case | `mode` | "no desktop app" note |
|---|---|---|
| Complete directory with desktop app | `all` | no |
| Complete directory without desktop app | `build` | yes (correct) |
| Stale directory (already deleted) | `all` | no (was a false report) |
| "build runtime" chosen, stale directory | `build` | no |

| Check | Result |
|---|---|
| `unwatch` runs when `settle` throws | yes (`finally`) |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
