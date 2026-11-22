# The startup check also repairs an enabled desktop whose bound version has no apps/desktop

## Direct cause

The startup check introduced in `2026-11-19-10` counted only one cause for "the desktop cannot be the default launch target": the user disabled it.

```ts
if (next.desktop.isDefault && !next.desktop.enabled) { /* hand the default back */ }
```

There is a second cause: the desktop is enabled while the dsh version the instance binds lacks `apps/desktop`. That is equally "the default target cannot launch", yet it slips past that condition, so `-r` tries to start a desktop app that does not exist.

Three routes produce the state:

- A hand-edited config pointing `version` at a version without the desktop app
- A hand-edited `desktop.enabled` set to `true` on a version that never had it
- The `apps/desktop` directory deleted from the version by hand

The normal version-switch path refuses to switch to such a version, so this holds only for hand edits and manual cleanup — exactly the same scope as the check's other rules.

## Solution

Change the test from "is it enabled" to "can it serve as the target right now":

```ts
private desktopTargetUsable(config: SpaceConfig): boolean {
  if (!config.desktop.enabled) return false
  return this.desktop.hasDesktop(join(this.env.versionsRoot(), config.version))
}
```

`repairSpace` uses it.

## Reasoning

**Both causes share the outcome, so the test should be one.** Whether the desktop was disabled or has no code at all, `-r` fails to launch it. The check exists to hold one invariant — the default target can always launch — so it has to test the result rather than the reason.

**The test belongs in the startup check, not on the `-r` path.** `-r` exists to launch quickly, and probing a version directory on every launch would slow each one down. The check is a single scan that runs once per start, which is where this class of state belongs.

**It must use `hasDesktop` rather than just reading `enabled`, because the version directory changes outside the manager.** A user may delete `apps/desktop` (disk pressure, a mistake, half a directory copied from elsewhere), and in that case `enabled: true` is not lying at all — it is enabled, the code is simply gone. The test has to rest on the disk fact.

**The version-switch path already guards once; this is the second guard.** `changeSpaceVersion` refuses outright when switching to a version without `apps/desktop`. But that covers only switches made through the manager, and reaches neither hand-edited configs nor manual directory deletion. The two guards cover different surfaces rather than duplicating each other.

## Verification

| Initial config | Disk state | After the fix |
|---|---|---|
| `desktop.enabled=true`, `isDefault=true`, version lacks `apps/desktop` | no desktop code | Default handed back to a profile |
| `desktop.enabled=true`, `isDefault=true`, version has `apps/desktop` | complete | untouched |
| `desktop.enabled=false`, `isDefault=true` | any | Default handed back (existing behaviour) |
| `desktop.isDefault=false` | any | untouched |

| Check | Result |
|---|---|
| Config already valid | not a single write |
| Before `-r` launches | the check has run, the default target is usable |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
