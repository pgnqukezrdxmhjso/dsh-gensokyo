# Order the local version list newest-first by version number

## Direct cause

The version list under `versions/` was ordered alphabetically by directory name, so `v0.10.0` came **before** `v0.2.0` even though it is the later version; the list also put older entries first, the opposite direction from the upstream tag list.

## Solution

`listLocalVersions` sorts by `semver` newest-first instead of by `localeCompare` (a new internal `compareVersionsDescending`). The change is confined to [environment.ts](../../src/environment.ts).

## Approach

Conclusion: **sort by the version number itself, in the same direction as the upstream tag list.**

- Alphabetical order is wrong because it compares characters while a version number's digit count varies: the fourth character of `v0.10.0` is `1` and of `v0.2.0` is `2`, so the former is judged smaller. This kind of error only surfaces once a number reaches two digits, which is exactly why it is better fixed properly than left for the user to report.
- The direction is newest-first rather than oldest-first so it matches the upstream tag list: a user who sees newest-first in "Read a tag's release notes" would read a reversal inside version management as two different sorting rules. The newest version is also the one most likely to be operated on.
- Prerelease precedence (`rc.2 > rc.1`, `0.2.0-rc.2 < 0.2.0`) is handed to `semver` rather than hand-written: this repository's tags carry `rc` and `alpha` segments in quantity, hand-written comparisons go wrong at the edges, and that is what `semver` exists for (`versions.ts` already made the same choice).
- Directory names that do not parse are placed last and sorted alphabetically among themselves rather than dropped: a directory may have been made by hand or copied in, and having it vanish from the list suggests it was deleted. They are not version numbers and have no order, so keeping them together at the end neither disturbs the ordering of versions nor lets it jitter with whatever order `readdir` returns.
- The sorting sits in `listLocalVersions` rather than at each call site: all three lists (version management, launch a version, switch current) take their data from there, so one change at the source covers them and a future list cannot miss it.
