# Desktop readiness also checks the artifacts: missing either one counts as not ready

## Direct cause

`manager/desktop.json` only records "that full build succeeded once", while the build outputs live in the version directory where the user may clean up `apps/desktop/lib`, `.desktop-build` or the Electron cache at any time.

After such a cleanup the record still says `ready: true`, so the interface keeps reporting ready and "launch desktop" skips preparation — selecting it fails outright with a missing-module error, and nothing tells the user this is connected to the directory they cleaned.

## Solution

1. `DesktopOperations` gains `artifactsPresent(versionRoot)`: artifacts exist only when both `apps/desktop/lib` and `apps/desktop/.desktop-build` exist.
2. `DesktopStateStore.isReady` becomes the conjunction: the record says ready **and** the artifacts are present. `DesktopStateStore` therefore depends on `DesktopOperations` (which only depends on `Environment`, so there is no cycle).
3. `readState` caches its result in an instance field, updated by `writeState`.
4. `markReady` writes on a copy instead of mutating the cached object.

## Reasoning

**The record is a necessary condition, not a sufficient one.** It answers "succeeded in the past", while launching needs "works now". In normal use the two coincide, but they diverge once the user cleans a directory, and the cost of divergence is an interface claiming it works while selecting it fails.

**Only the existence of two directories is checked, not their contents.** Directory names are far more stable than their contents: probing for something like `lib/index.js` would copy the upstream build layout into this tool's own criteria, and an upstream change would silently skew it — possibly toward "it works but we say it does not", which is worse than the current defect. Probing directories goes wrong only under drastic restructuring.

**Both directories are what the launch path itself needs.** `lib` is produced by `apps/desktop`'s `pnpm run build` (`tsc -b && tsdown`), and `.desktop-build` is `dev.ts`'s `BUILD_ROOT`; without either, `dev.ts` cannot run. The criterion therefore shares its source with "can it launch" rather than being an outside inference.

**Caching is required because the version list checks readiness per row.** `describeLocalVersion` calls `isReady` once per version, and `readState` reads and parses the whole file; without caching, twenty versions cost twenty reads per frame. Only this tool writes the file, so the cache cannot go stale.

**`markReady` must write on a copy.** Once cached, `readState` returns the cached object itself, so mutating it would leave memory updated even when the write fails, and the next `isReady` would report readiness that does not exist on disk.

## Verification

| Case | Result |
|---|---|
| Record says ready, both directories exist | `isReady` is true |
| Record says ready, `lib` or `.desktop-build` removed | `isReady` is false and preparation runs before launch |
| No record, artifacts complete | `isReady` is false (the record is still necessary) |
| Real version `v0.2.1-rc.2` | Both `lib` and `.desktop-build` exist; judged ready |
| `markReady` called while the directory is missing | Still judged not ready |
