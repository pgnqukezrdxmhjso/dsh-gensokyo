# Switching the dsh version can pick an upstream tag and clones and builds it automatically

## Direct cause

"Change the dsh version" listed only **locally built** versions. To switch to a version that was not cloned yet, the user had to go to version management, find that tag, clone it, build it, then come back and switch — one task split across two trips, with the added burden of remembering which version they had just built.

## Solution

1. `askChoice` entries support `disabled` (`ListEntry` gains the field and passes it through to the library's `Choice.disabled`). The library's handling is exactly what is wanted: rendered as usual, reachable by the arrow keys, and rejected on Enter with a message.
2. New `pickSpaceVersion`: the first entry is always "tag 列表", followed by every local version; when the instance has the desktop app enabled, versions without `apps/desktop` are marked `disabled`.
3. New `switchThroughTagList`: lists every upstream tag, marking the ones already local; entries that are local and lack `apps/desktop` are `disabled`. Selecting one goes straight into the switch flow without another menu level.
4. New `switchSpaceVersionTo`: **the single switch flow** — clone when the version is not local, build when it is not built (plus the desktop full flow when the instance has it enabled), and write the config only when everything succeeded.
5. New `ENTRY_DISABLED` copy overrides the library's English `disabledError`.

## Reasoning

**The two lists are only entry points for choosing a version; after selecting, one flow runs.** The only variable is whether the target version exists locally: if it does, build it when needed; if not, clone and then build. Writing them as two flows would duplicate the same build logic, and a change to one would be missed in the other.

**The desktop check has to come after cloning.** For a version that is not local, only the clone reveals whether it has `apps/desktop`; checking before selection is impossible. It cannot wait until after the build either — building a desktop app that cannot be used wastes minutes. The check therefore sits between "cloned" and "start building".

**Write the config only on success.** Any failure in cloning or building keeps the original version. Switching partway through leaves the instance pointing at an incomplete directory, which blows up at launch time when the cause is no longer visible.

**Entries without a desktop app are shown, not hidden.** Hiding them makes the list silently shorter and the user never learns the version exists; showing and rejecting tells them it exists and why it cannot be used right now. That is why `ListEntry` gained `disabled` — the library supports it, this project's wrapper simply did not pass it through.

**Every failure returns to the list rather than reporting success.** `switchSpaceVersionTo` uses `'again'` for "did not switch, the user should pick again": clone failure, build failure, and a desktop app that never became ready all use it. Returning `true` would make the caller believe the switch happened, and the instance submenu title would still show the old version, saying something different.

**The abort message format depends on whether a log view was opened during this attempt.** Cloning always opens one, so the reason reads naturally inside it; a version that was already local never opened one, and a full log screen for two lines would be out of place.

## Verification

| Case | Result |
|---|---|
| Already built locally | Switches directly |
| Local but not built | Builds the runtime first (plus the desktop full flow when enabled), switches only on success |
| Not local (via tag list) | Clone → build (as above) → switch only on success |
| Desktop enabled, target version lacks `apps/desktop` | Aborts without switching; stays in the log view if one was opened, otherwise shows a single notice |
| Clone or build fails | No switch; returns to the list |
| A local version without `apps/desktop` | Shown but not selectable, with the reason on Enter |
