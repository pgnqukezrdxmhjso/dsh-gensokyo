# One copy of the launcher exe, read from c/ at generation

## Direct cause

Seeing `c/dsh-version-manager.exe` and `src/launcher-exe.ts` side by side, the user asked why the second file existed at all when `c/` already holds the exe. Checking confirmed the same 4096 bytes then lived in three places: the exe under `c/`, the base64 in `src/launcher-exe.ts`, and the copy inlined into `dist/main.mjs` at bundle time.

## Solution

`src/launcher-exe.ts` is deleted; generating a launcher now reads the exe straight from the package:

| Change | Content |
|---|---|
| `launcher.ts` | drops its dependency on `launcher-exe.ts` and gains `launcherExeSource()`, returning `join(import.meta.dirname, '..', 'c', 'dsh-version-manager.exe')` |
| `controllers.ts` | `generateLauncher()` checks the source with `existsSync` before writing anything, then writes with `readFileSync(exeSource)` verbatim |
| `c/build.mjs` | gzip, base64 and the `.ts` writer are gone; it only compiles `c/dsh-version-manager.exe` |
| `package.json` | `files` gains `c/dsh-version-manager.exe` |
| `c/launcher.c` | the header comment now says generation reads this artifact directly |

`launcherExeSource()` uses `import.meta.dirname` rather than the execution directory: the file belongs to the installed package and has nothing to do with which tree the user works in. `src/` and `dist/` both sit one level below the package root, so going up one and into `c/` holds in both development and published layouts, as measured in each.

The missing-exe branch precedes both the overwrite confirmation and the writes: the two files belong together, and a directory holding only the cmd looks usable while double-clicking the exe finds nothing. In that case it reports the full path and says to reinstall or run `pnpm build:exe` in this package, writing no files at all.

## Approach

**The embedded copy's only benefit did not hold, while its cost was continuous.** Its stated reason, in `build.mjs`'s comment, was that a separately copied `dist/main.mjs` could still generate. Nobody copies a CLI entry file off on its own — without the package it has no dependencies and no `c/`, so it is already incomplete. The cost was two copies kept in sync by hand: change `launcher.c` and forget `build:exe`, and the next generation writes a stale exe with no warning. Removing it leaves one chain — edit the `.c`, run `pnpm build:exe`, generation reads the result — which cannot desynchronize because there is only one thing.

**`dist/main.mjs` is no longer self-sufficient, and that loss is acceptable.** Installing the package, `pnpm manager` and `npm publish` are all unaffected: `files` now lists `dist/*`, `c/launcher.c` and `c/dsh-version-manager.exe` together, so an installed package carries both. The only casualty is "copy `dist/main.mjs` somewhere else and run it", a usage this tool never supported.

**The exe must be added to `files` — the easiest step to miss here.** Previously the bytes were embedded in the JS, so shipping `dist/` sufficed; now it is a disk file read by path at runtime, and leaving it out of `files` drops it from the published package so "Generate launcher" reports that the packaged launcher exe is missing. The point is recorded in `design/zh/current.md` as a reminder for anyone touching this.

**`import.meta.dirname` rather than `process.cwd()` or `argv[1]`.** `process.cwd()` is where the user happens to be, unrelated to where the package lives. `argv[1]` is `src/main.ts` in development and `dist/main.mjs` when published — the package root can be derived from it, but only through another path conversion (`managerEntryOf` already does one of those). `import.meta.dirname` gives this module's own directory, and since `src` and `dist` both sit one level under the package root, going up one covers both layouts with a single rule.

**A missing exe must be caught before any file is written.** Doing it after, or relying on a try/catch around the writes, leaves half a result: the cmd is on disk and the exe is not. Seeing `dsh-version-manager.cmd` in the directory, the user concludes generation succeeded, then finds no exe to double-click.
