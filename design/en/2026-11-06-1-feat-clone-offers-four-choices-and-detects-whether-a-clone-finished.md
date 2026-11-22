# Clone offers four choices and detects whether a clone finished

## Direct cause

Two things needed changing.

**First, the post-clone choice was a yes/no on building**, while building comes in two kinds: the runtime alone, or the runtime plus the client. Crammed into a yes/no it takes two layers — first whether, then which.

**Second, an interrupted clone locked the version out permanently.** Measured by the user: they cancelled right after the clone started, and that version could never be cloned again.

`versions/v0.2.2-rc.1` was wrecked exactly this way — `.git` existed but `objects` was empty and the working tree held no file at all, while `cloneTag` guarded its entry with nothing but `existsSync(target)`. Every later attempt reported "already exists, nothing changed" and did nothing.

## Solution

**Four choices**: build the runtime / build the runtime and the client / do not build / cancel. Their keys are `runtime`, `all`, `none` and `cancel`: `runtime` runs the version's `pnpm run build`, while `all` runs the desktop full flow (runtime plus client).

**A new `LocalOperations.isCloneComplete(target)`** asks `git -C <dir> rev-parse --verify HEAD`. When the entry point finds a directory whose clone never finished, it deletes the leftovers and starts over, saying so on screen.

## Approach

**The only trustworthy test asks git whether a resolvable HEAD exists; everything else lies.**

`git status` does not work: a version that has had plugins installed has its lock files rewritten, so the working tree is permanently dirty no matter how the clone went.

Checking for key files (`package.json`, `packages/` and so on) does not work either: a half-finished clone may well have received exactly those files already and look complete.

HEAD differs **structurally**: a finished clone — even with `--depth 1` — always has a written HEAD, whereas an interrupted one has not written it yet, so `rev-parse --verify HEAD` necessarily fails. Measured across three directories: `v0.1.0-rc.7` and `v0.2.1-rc.2` resolve to real commits while `v0.2.2-rc.1` reports `Needed a single revision`.

**Delete automatically rather than asking first.** The leftover directory holds no user data — not a single file — so removing it loses nothing, and asking again about a state that was never usable only costs the user another sentence to read. Deleting and re-cloning matches what pressing clone meant.

**`cancel` is a separate key from "back".** Nothing has happened yet at that point, so cancelling should return cleanly to the tag list; merging the two costs the caller a distinction it may later need, for instance to print a note on cancel.

## Measured

`isCloneComplete` against real directories:

| Directory | Expected | Measured |
|---|---|---|
| `v0.1.0-rc.7` | complete | complete |
| `v0.2.1-rc.2` | complete | complete |
| `v0.2.2-rc.1` | incomplete (leftover) | incomplete |
| `current` | complete | complete |
| a directory that does not exist | incomplete | incomplete, no throw |

All five agree.
