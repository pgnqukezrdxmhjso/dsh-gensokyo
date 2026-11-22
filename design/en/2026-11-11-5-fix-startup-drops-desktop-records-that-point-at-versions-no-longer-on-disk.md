# Startup drops desktop records that point at versions no longer on disk

## Direct cause

`manager/desktop.json` can keep entries whose version directory is gone — the user deleted something under `versions/` by hand, or copied in an incomplete version tree. Those entries are harmless in effect (`isReady` also checks the artifacts, so they never read as ready), but the file gets dirtier over time and stops being a trustworthy list of which versions have records.

The entry that *should* be dropped on a version delete is handled by `forget`; what escapes is "directories removed outside the manager", which has no moment that would trigger a cleanup.

## Solution

1. `DesktopStateStore` gains `pruneStale()`: iterate the records, drop the ones whose version directory does not exist, keep the rest, and write back only when something was dropped. It returns how many entries were removed.
2. `MenuController.runMenu()` and `startDirect()` each call it at the start — the former right before entering the menu, the latter on the `-r` direct-launch path, which also consults readiness.

## Reasoning

**Only at startup, not during the run.** Deleting a version while running goes through `forget`, so no orphan is left behind; and checking directories on every frame would spread a cost that should be paid once over every redraw.

**The criterion is whether the directory exists, not whether the artifacts do.** Missing artifacts are a different state: `isReady` reports not ready and preparation runs again, while the record itself is still valid and the version becomes usable once the artifacts are restored. Dropping the record here would force a full rebuild for that recovery.

**The `-r` path needs it too.** That path also consults desktop readiness and may report "not prepared" because of it; carrying a file full of orphans down that path gives a correct error but leaves the records no cleaner.

**It returns a count rather than `void`**, so a future menu could report "cleaned N stale records"; nothing reads it today, and leaving it costs nothing.

## Verification

| Case | Result |
|---|---|
| A record whose version does not exist | That entry is dropped, the rest kept |
| Every recorded version still exists | 0 removed, file not written |
| Two consecutive startups | The second removes 0 (idempotent) |
| Recorded as ready, directory present, artifacts deleted | Entry kept and `isReady` reports not ready |
