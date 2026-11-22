# 2026-10-03-3-remove-obsolete-compiled-version-launcher

## Direct cause

The multi-version management scripts already cover everything `start-dsh.ts` did: they likewise set `DSH_HOME` for the child process only, use `stdio: 'inherit'`, and abort rather than building when `apps/cli/lib/bin.js` is absent — plus they add version selection and per-version ports. On that basis the user decided to delete the script and asked for the docs to be synchronised.

## Solution

Delete `start-dsh.ts` and remove its feature section and every reference to it from the design docs' current-state description. The "each version owns its home" rationale that belonged to that script moves into the multi-version section, since the new script relies on the same mechanism and the rationale still holds.

A single 2684-character approach line is also split into subheadings with bullet points.

## Reasoning

**Conclusion: deleting the script costs no functionality, but the "each version owns its home" rationale must stay.**

**Deletion is safe.** The two scripts' launch behaviour coincides item by item: `DSH_HOME` set for the child process only (leaving the caller's shell untouched), `stdio: 'inherit'`, and aborting with a hint rather than building when the CLI entry is absent. The multi-version script adds two things — a separate home per version directory, and a port chosen by whether `current` points at that version. There is therefore no capability gap after deletion, only a duplicate implementation gone.

**The isolation rationale moves with the feature.** `$DSH_HOME/profiles/node_modules` is one shared module-fallback directory whose link targets dsh rewrites on every launch to point at the installation currently running (`healProfilesModuleFallback`). The old script's home was `.dsh` under its own directory and the new script's is `data/<directory name>`; the locations differ but the rationale is identical. Without migrating it, a later reader would see "every version gets its own home" and not know it is required rather than a style choice.

**The `.dsh/` rule in `.gitignore` goes too.** That entry only meant anything while the old script existed. No script will create `.dsh/` again, so keeping it would be a rule with no corresponding entity — removed per "do not add entities without need". It is replaced by ignoring `node_modules/`, which base has gained from installing its dependencies.

**The old change record is left alone.** `2026-09-23-1` (both languages) records the fact that the script was added at the time, which is a historical increment; change records only hold increments and are never retroactively edited, and that file is already pushed to the remote, so the rules forbid touching it. The links in it that point at the now-deleted file therefore stay as they are.

**The approach line was split.** The original was a single 2684-character line packing a dozen mutually independent topics — version comparison, the interaction layer, list configuration, API source — with no way to look one up. Grouped subheadings with bullet points put a topic's conclusions next to each other and keep each entry short.

## Verification

- Deletion: `start-dsh.ts` no longer exists; searching the whole repository for `start-dsh` leaves only `versions/current/docs/user/guide/github-review.i18n.yaml`, an unrelated documentation anchor.
- Docs synchronised: neither current-state description has the "Compiled-version launcher" feature section or any link to the file; the feature sections went from three to two (multi-version scripts, gate aggregation).
- Rationale retained: the `healProfilesModuleFallback` explanation appears under the multi-version section's "Each version owns its home" subheading.
- Approach line length: split into 16 bullets, the longest 365 characters.
- oxlint: no code changed this round; the six script files are untouched.

## Files involved

- `start-dsh.ts`: deleted
- [.gitignore](../../.gitignore): drops the `.dsh/` rule, adds the end-of-file newline
- [package.json](../../package.json): description no longer mentions the compiled-version launcher
- Project state docs (one Chinese, one English): feature section removed, isolation rationale migrated, over-long approach line split
