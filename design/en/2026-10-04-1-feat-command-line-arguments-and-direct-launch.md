# 2026-10-04-1-feat-command-line-arguments-and-direct-launch

## Direct cause

The user asked for command-line arguments: `-r` to launch directly, `-t <version>` to select a version (defaulting to current), and `--` to separate this manager's own arguments from those forwarded to dsh.

## Solution

Add [args.ts](../../src/args.ts) to parse the arguments and [state.ts](../../src/state.ts) to record the daily check; add `managerRoot` to `environment.ts`; change the update judgement in `versions.ts` to use the highest local version; add `resolveTarget` to `local.ts`, let `runVersion` accept forwarded arguments, and have `switchCurrent` carry the Harness home over; branch on `-r` in `main.ts`.

## Reasoning

- The goal has three constraints pulling against each other: `-t` must stay reusable by future features, forwarded arguments must actually reach dsh, and the daily check must not slow down every launch.
- `-t` names a general "target" rather than a subordinate of `-r`, because other features will want it later. But it **cannot stand alone**: only `-r` consumes it today, so a lone `-t` has no action that would use the value, and ignoring it silently would let the user believe the argument took effect, so that combination is an error.
- Forwarded arguments **replace** the built-in defaults rather than concatenating with them. The built-in `web --no-open --port <port>` is the fallback for "the user has no opinion", and bolting explicit arguments onto it would repeat the same named argument twice with the winner decided by something other than this script; rather than guess, explicit arguments take full control.
- Nothing after `--` is parsed. Otherwise a `-r` or `-t` among the forwarded arguments would be swallowed here, when it belongs to dsh.
- The update judgement moved from `versions/current` to **the highest of all local versions**. The old judgement compared only against current, yet the user may already have cloned and built something higher than current, and reporting "an update exists" then would be wrong. The directory name *is* the version number (the tag minus its prefix, applied at clone time), so valid version numbers are taken straight from the directory names, with current's version folded in to cover the case where current is a real checkout directory.
- The daily check is a state file rather than an in-memory flag because `-r` starts a **fresh process every time**, and an in-memory flag cannot cross processes. The state file sits in `manager/`, alongside `data/`: that directory holds runtime data dsh itself reads and writes, and mixing the manager's own state into it would make it be read as dsh's. An unreadable state file means "check", since the file only backs an optimisation like skipping one fetch — reading it failing at worst costs one extra fetch and must never fail a launch.
- Dates are taken in **local time**, not UTC. The question being answered is whether the user has seen the result today, which follows the user's own calendar; UTC would count a user in some time zones as being on the next day during the evening.
- The `current` target resolves to the directory name it **actually points at**, so `-t current` takes the same path and shares the same Harness home as naming a version directly. Two separate names each growing their own home would leave one version with two mutually unaware sets of session state. When current is a real directory (not a junction), its own version number is read, so the home is still split by version rather than by the literal string `current`.
- The home is carried over **only on an upgrade**. Whoever downgrades usually wants the previous version's own state back, and copying the newer home over it would overwrite exactly that. The whole home is copied rather than a chosen few files because what a home contains is decided by dsh itself and this script does not hold that list, so picking files would eventually miss one. The copy has to happen before the `current` junction is removed, because "which version was previous" is answered by what `current` points at right now.
- The copy uses `force: false` and does not overwrite existing files: the goal is to fill in what is missing, not to let old state overwrite new.

## Verification

- Argument parsing (13 combinations measured one by one): no arguments enters the menu; a lone `-t` raises "-t needs -r"; `-r -t 0.1.7-rc.2` parses correctly; `-r -- web --port 3000` yields `forwarded=[web --port 3000]`; in `-- -r -t` the `-r` and `-t` are not swallowed and land in the forwarded list verbatim; both `-x` and `-t` with no value raise errors; `-r -r` is idempotent; `-t a -t b -r` keeps the last value `b`.
- Target resolution: `resolveTarget()` yields `{name: "0.1.7-rc.2", root: ...\versions\current}`, meaning current resolves to a version number rather than the literal `current`; `resolveTarget('9.9.9')` yields undefined.
- Update check: `checkUpdate(['dsh-v0.9.9', 'dsh-v0.2.0-rc.2'])` yields `newer: true, current: "0.1.7-rc.2"`, confirming the judgement uses the highest local version.
- State file: initially (no file) a check is needed; after `markChecked()` the same day needs none; setting the date back one day makes it needed again. Test artefacts were deleted, leaving no `manager/` in the base folder.
- Home migration judgement (6 cases): upgrade copies, downgrade does not, same version does not, missing source does not, existing destination does not — all as expected; a real copy into a temporary directory additionally confirmed the contents arrive.
- Type checking 0 errors; oxlint reports 0 warnings and 0 errors across 8 files under 90 rules; `pnpm verify` passes 11/11.
- Running with no arguments still enters the menu, with output now reading "highest local 0.1.7-rc.2, newest upstream dsh-v0.2.0-rc.2".

## Files involved

- [src/args.ts](../../src/args.ts): new, parsing `-r` / `-t` / `--`
- [src/state.ts](../../src/state.ts): new, reading and writing the daily-check state
- [src/environment.ts](../../src/environment.ts): new `managerRoot`
- [src/versions.ts](../../src/versions.ts): new `highestLocalVersion`, used by `checkUpdate`
- [src/local.ts](../../src/local.ts): new `resolveTarget`; `runVersion` accepts forwarded arguments; `switchCurrent` carries the home over
- [src/main.ts](../../src/main.ts): the entry branches on `-r`, with a new `startDirect`
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the feature table, the options table and invocation examples
- Project state docs (one Chinese, one English): four sections — the update judgement, direct launch, the once-a-day check and the home carry-over
