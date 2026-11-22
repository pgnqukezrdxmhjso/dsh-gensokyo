# The startup health check becomes its own module and repairs hand-broken default markers

## Direct cause

Two things:

1. **Startup cleanup was scattered across both startup paths.** `runMenu` and `startDirect` each called `desktopState.pruneStale()` once, each with a duplicated comment. Adding another check meant touching both paths again.
2. **Hand-edited configuration breaks what the code assumes by default.** Normal operation keeps several conditions true through the writing methods; hand edits bypass them:
   - a disabled desktop app is never the default launch target
   - only one profile per instance carries the default marker
   - only one instance in the whole base folder is the default

   When configuration violates these, the menu and `-r` compute wrong conclusions from the assumptions — `-r` reads only `desktop.isDefault` and never `enabled`, so an edit setting `enabled: false` with `isDefault: true` launches a desktop app the user had disabled.

## Solution

A new `src/health.ts` exports `HealthCheck`:

```ts
async run(): Promise<void>
```

It performs four checks, once at startup, in a single pass over the instances:

| No. | Check | Repair |
|---|---|---|
| 1 | `desktop.enabled` false while `desktop.isDefault` true | `handDefaultBack` returns the default to a profile |
| 2 | more than one profile marked default | keep the first in configuration order, clear the rest |
| 3 | desktop app and a profile both marked default | the desktop app wins, clear the profile side |
| 4 | more than one instance marked default | keep the first seen, clear the rest |

`desktopState.pruneStale()` folds in as a fifth, record-level check. Both startup paths now call `await this.health.run()`.

## Reasoning

**A startup health check belongs in one place rather than a paragraph per startup branch.** What these checks share is "something outside the manager made persisted data stale", and that can only arise in two ways: a hand-edited config, or a user deleting things around the manager. Both happen before startup. Same criteria, same timing, therefore one entry point; scattered copies mean every added check must touch every path, and one missed path is a bug that appears only there.

**Startup only, not inside the menu loop.** Every runtime mutation goes through its own writing method (`setDesktopEnabled`, `setDefaultProfile`, `setDesktopDefault`), which keeps those conditions true itself, so rechecking inside the loop only re-reads the disk. Once at startup costs a directory scan the user never notices.

**One pass, not two.** The per-instance default markers and the single-default-instance rule both use the same `listSpaces()` result. The earlier version scanned twice, reading every instance's `space.json` twice for nothing.

**Nothing is written when the configuration is already valid.** `repairSpace` returns `undefined` when it changed nothing and the caller skips `writeConfig`; measured, the file timestamp is unchanged on the second startup. That is not merely saving I/O — a write bumps the mtime of `space.json`, so a user with the file open in an editor would see it "change" without touching anything.

**The repair order follows dependencies, not the numbering.** "Disabled yet default" is handled first because it clears the desktop marker; then "several profiles marked default"; only then "desktop and profile both marked default" — if the previous step already cleared the desktop marker, the last step must not touch the profile side, or it would clear a correct default profile. A wrong order introduces new errors.

**`-r` keeps reading only `isDefault`.** Adding an `enabled` check would guard against hand edits, but that is a guard at every consumer; repairing those conditions right after reading makes `isDefault` mean "usable" for every consumer at once.

## Verification

| Case | Result |
|---|---|
| Configuration violating three conditions at once | All repaired: the desktop marker flips to false, extra profile markers cleared, `web` kept as default |
| Two instances both marked default | The one sorting first is kept, the other flips to false |
| Restarting with valid configuration | File timestamp unchanged, nothing written |
| Both startup paths | Both call `health.run()`; `pruneStale` no longer appears in startup code |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | Passes |
| `pnpm verify` | 11 checks pass |
