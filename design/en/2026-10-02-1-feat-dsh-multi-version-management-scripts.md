# 2026-10-02-1-feat-dsh-multi-version-management-scripts

## Direct cause

Several dsh versions are needed locally, but the since-removed `start-dsh.ts` served a single fixed checkout: `DSH_SOURCE_ROOT` defaults to `D:\data\code\dsh`, with no way to obtain a new version and no ability to choose among several checkouts. The user asked for a menu-driven script covering fetching upstream tags, cloning, compiling, switching current, and launching.

## Solution

Add a `scripts/dsh-versions/` directory that splits "fetch tags", "read release", "clone", "build", "switch", and "launch" into six single-responsibility files, with `main.ts` as the entry point responsible only for fetching tags, reporting updates, printing the menu, and dispatching. The base directory `deepseek-harness/` is derived by walking seven levels up from the script; `versions/` holds each version's checkout and `data/<version directory name>/` holds that version's Harness home. The launch check compares the highest non-alpha upstream version against the version of `versions/current`, and the four features are: read a release, clone with optional compilation, launch an existing version, and make a compiled version the `current`.

## Reasoning

**Version comparison goes to `semver` instead of hand-written code.** Tags look like `v0.2.0-rc.2`, and the prerelease ordering is precisely defined: `rc.2 > rc.1`, `0.2.0-rc.2 < 0.2.0`, `0.2.0 > 0.2.0-rc.2`. Writing these relations by hand is not hard to get right once, but missing any one of them yields a wrong "there is a newer version" or "there is not" conclusion, and such an error is silent — the script keeps running and only the conclusion is inverted. `semver` exists for exactly this and is the script's only runtime dependency.

**Interaction uses `node:readline` rather than a menu package.** The script needs three kinds of input: a menu number, a yes/no confirmation, and a page-advance keystroke. Menu packages (arrow-key navigation, type-ahead filtering) offer better feel, but none of that capability applies to these three inputs, and the price is a dependency plus its transitive dependencies. This is a development-time tool with low interaction frequency, where typed numbers are entirely adequate.

**The tag list comes from the REST API rather than `git ls-remote`.** `git ls-remote --tags` yields tag names but not release bodies, and feature 1 displays exactly those release bodies. With the REST API, one `GET /tags` and one `GET /releases` cover both "list the tags" and "fetch one tag's body", instead of drawing them from two different sources.

**Paging rather than printing the body straight after the selection.** Measured upstream release bodies run from 3800 to 8000 characters (`dsh-v0.2.0-rc.2` is 3833 characters, 59 lines). Printing that at once floods the terminal window and cannot be revisited, whereas paging lets the reader set their own pace. Listing the 10 most recent tags rather than all 25 by default is because tags greatly outnumber releases and what people usually want is the recent ones; the earlier ones stay available on request.

**A failed fetch continues into the menu instead of aborting.** Only feature 1 needs the tag list; features 2, 3, and 4 are all local operations (reading the `versions/` directory, running git, running pnpm, changing the junction). Aborting the whole script on a network problem or API rate limit would make all three unusable, and they are precisely the parts that do not depend on the network. A failed fetch therefore prints the error and continues, leaving the user able to launch an existing version or switch current.

**Enumerating `versions/` excludes the `current` entry.** Feature 4 turns `versions/current` into a junction to one of the version directories, so `readdirSync('versions/')` then returns both `current` and the version it points at, and the same version appears twice in the list. Enumeration therefore leaves `current` out and instead marks the version currently in use.

**"Is this the current version" is decided by comparing resolved real paths rather than directory names.** The junction name is fixed as `current` while the directory it points at is named after the version, so the two differ by construction; and cloning names the directory after the version, while switching does not rename it. Comparing both sides after `realpathSync` is the only criterion that does not depend on a naming convention.

**Feature 4 lists only compiled versions.** The feature exists to point `current` at something that runs directly. Listing uncompiled directories only lets the user pick a version whose `apps/cli/lib/bin.js` is absent and whose launch must fail. The compiled-state test follows `start-dsh.ts` in checking whether that entry file exists, because it is the direct product of `pnpm run build`.

**Switching current uses a directory junction rather than renaming or copying.** Renaming swaps the two version directory names, and the name `current` does not exist at some point in between — if dsh is running then, its working directory would vanish. A directory junction (Windows's `junction` type) needs no administrator rights, removing the junction removes only the junction and not its target, and recreating it points `current` at the new version immediately.

**The switch runs only when `current` already is a junction.** On first use `versions/current` is a real git checkout, not a junction. Deleting it there would delete the whole working copy — the very directory the running dsh is using. So the script aborts with an explanation when it detects a non-junction `current` and leaves that decision to the user.

**The launch port depends on whether the version is current.** `versions/current` is the version the user's running instance uses, so 3080 avoids colliding with an instance already up; every other version goes to 3082. The two are not interchangeable — starting another version on current's port collides, and starting current on 3082 costs the user the address they are already using.

**The base directory is derived from the script's own location rather than written as a constant.** A hardcoded path stops working the moment the script moves. Walking seven levels up from `import.meta.dirname` (past dsh-versions, scripts, the plugin directory, my, packages, current, versions) reaches `deepseek-harness/`, matching how `start-dsh.ts` derives its own location from `dirname(fileURLToPath(import.meta.url))`.

**Installing dependencies needs `pnpm install --ignore-workspace`.** base sits under `packages/my/` in the dsh repository, and that path is covered by `packages/*/*` in the dsh repository's `pnpm-workspace.yaml`, so a plain `pnpm install` in base is taken as an install of the whole dsh workspace (measured: 339 workspace projects) and attempts to purge the root `node_modules`, which aborts without a TTY. With `--ignore-workspace` the install stays inside base, producing its own `pnpm-lock.yaml` and `node_modules/` without touching the dsh repository's dependency tree.

## Additional benefit

The split of `versions/` and `data/` isolates each version's Harness home for free: every version owns `data/<version directory name>`, so the shared module-fallback directory `$DSH_HOME/profiles/node_modules`, whose link targets dsh rewrites on every launch, is never rewritten by one installation on behalf of another (the same reason `start-dsh.ts` isolates its home). The launch check doubles as a display of the local version list, so opening the script already shows how far the local versions are from the latest upstream one.

## Verification

- Module loading and path derivation: `baseRoot` resolves to `D:\data\code\deepseek-harness`, and `versionsRoot` and `dataRoot` both exist; `listLocalVersions()` returns an empty array (`versions/` currently holds only `current`), and `currentIsJunction()` is false, matching the real directory.
- GitHub API (live calls): 25 tags fetched, the first three being `dsh-v0.2.0-rc.2`, `dsh-v0.2.0-rc.1`, `dsh-v0.1.7-rc.2`; `versionOfTag` strips the `dsh-` prefix correctly; `isAlphaTag('dsh-v0.1.7-alpha.2')` is true; `latestStableTag` returns `dsh-v0.2.0-rc.2`; `currentVersion()` reads `0.1.7-rc.2`; `checkUpdate` returns `{newer: true, latest: 'dsh-v0.2.0-rc.2', current: '0.1.7-rc.2'}`.
- Release retrieval: the `dsh-v0.2.0-rc.2` body is 3833 characters; a nonexistent tag returns undefined.
- Paging: a 95-line text splits into pages of 40/40/15, whose concatenation equals the original with nothing lost; the real release body of 59 lines splits into 2 pages.
- Syntax check: `node --check` passes for all six files.
- oxlint: run with the repository's style (2-space indent, single quotes, no semicolons, trailing commas, end-of-file newline, 140-column limit) over 6 files with 0 errors; the remaining 8 `no-await-in-loop` findings are warnings at the menu loop, the pager, and git paging, where sequential semantics are required (the menu runs one feature at a time, the pager advances page by page) and are deliberately not turned into `Promise.all`.
- Six files were missing an end-of-file newline (the oxlint errors); these were added and the error count reached zero.
- **Not executed**: cloning, compiling, switching current, and launching a version were never run — `versions/current` is the working directory the live dsh instance is using, which is destructive, so those are left to the user.

## Files involved

- [src/main.ts](../../src/main.ts): entry point, update check and menu dispatch
- [src/environment.ts](../../src/environment.ts): path constants, local version enumeration, junction operations
- [src/versions.ts](../../src/versions.ts): version parsing, non-alpha filtering, version comparison
- [src/github.ts](../../src/github.ts): reading tags and releases from the GitHub REST API
- [src/prompt.ts](../../src/prompt.ts): numbered selection, confirmation, paging
- [src/local.ts](../../src/local.ts): clone, build, switch current, launch a version
- [package.json](../../package.json): added, declaring the `semver` dependency and the `versions` script
