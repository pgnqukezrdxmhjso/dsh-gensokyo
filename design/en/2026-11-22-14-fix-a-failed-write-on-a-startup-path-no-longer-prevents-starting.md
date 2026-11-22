# A failed write on a startup path no longer prevents the program from starting

## Direct cause

Four startup paths write to disk in their first step, none of them guarded, and a failure throws to the top of `main.ts` and exits with code 1:

| Location | When it writes | What it writes |
|---|---|---|
| `state.ts` `followSystemProxy` / `electronMirror` / `githubProxy` | first read of that setting, recording the default | `manager/state.json` |
| `state.ts` `markChecked` | after the daily update check | same |
| `health.ts` `run` | on every startup path | each instance's `space.json` |
| `desktop-state.ts` `pruneStale` | called by the check | `manager/desktop.json` |
| `gitconfig.ts` `apply` | called by `applyProxy` | the proxy config file |

None of these is the main feature. Recording a default only saves recomputing it, the check's product is a more correct configuration, and a missing proxy config means the proxy is not in effect. Yet any of them failing takes the whole program down.

An unwritable `manager/` directory is not exotic in practice: read-only mounts, insufficient permissions, a full disk, a file locked by security software.

## Solution

`state.ts` splits into two write paths:

```ts
private async rememberDefault(state: State): Promise<void> {
  try {
    await this.write(state)
  } catch {
    // Read-only mount, insufficient permission, full disk: keep the computed default, do not persist.
  }
}
```

| Method | Which path | On failure |
|---|---|---|
| `followSystemProxy` / `electronMirror` / `githubProxy` (recording defaults) | `rememberDefault` | swallowed, recomputed next time |
| `markChecked` | `rememberDefault` | swallowed, checked next time |
| `setFollowSystemProxy` / `setElectronMirror` / `setGithubProxy` (user-initiated) | `write` | still throws |

The per-instance write and `repairDefaultSpace` in `health.ts`, `pruneStale` in `desktop-state.ts`, and `apply` in `gitconfig.ts` each gain their own `try`, so one failure does not affect the rest.

## Reasoning

**"User-initiated setting" and "program records a default" must be separate paths.** When the first fails the user has to know it did not take effect, otherwise he believes it worked. When the second fails it only means one more computation next time, and the user need not know at all. One `write` serving both meanings collapses two kinds of failure into one behaviour.

**One instance failing to write must not stop the others.** The original loop awaited bare, so the first failure aborted the whole pass and no remaining instance was repaired. Since the check runs as the first step of every startup path, aborting means "this launch repaired nothing".

**On a startup path, degrading beats terminating.** The user opens the manager to use its features: clone, build, launch. With a read-only config directory he can still list instances and launch existing ones; what he cannot do is change configuration. Refusing to start takes away even the ability to see what is going on.

**The name `rememberDefault` names the meaning, not the mechanism.** Calling it an "silent write" or "safe write" invites the reader to think it does something else. "Remember the default" states that it persists a computed value, and the failure policy follows from that meaning.

## Verification

| Case | Before | After |
|---|---|---|
| `manager/` read-only, first launch | throws, exit code 1 | continues with the computed defaults, settings menu usable |
| `manager/` read-only, daily check | throws, exit code 1 | skips the record, checks again next launch |
| `manager/` read-only, startup check | throws, exit code 1 | skips the write, other instances still repaired |
| `manager/` read-only, setting a proxy | throws | throws (user-initiated, as intended) |
| One of several instances read-only | first failure aborts | remaining instances still repaired |
| `npx tsc --noEmit` | | 0 errors |
| `npx oxlint src` | | 0 warnings, 0 errors |
| `pnpm run build` | | passes |
| `pnpm verify` | | all 11 checks pass |
