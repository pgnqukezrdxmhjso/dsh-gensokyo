# The project is renamed to dsh-gensokyo

## Direct cause

The package name `dsh-version-manager` is already taken on npm, so it cannot be published. The user decided to rename the whole project.

## Solution

1. The package directory `packages/my/dsh-version-manager/` becomes `packages/my/dsh-gensokyo/`.
2. `package.json`: `name` becomes `dsh-gensokyo`, the `homepage`／`repository`／`bugs` URLs follow, the `bin` key becomes `dsh-gensokyo`, and the exe path in `files` becomes `c/dsh-gensokyo.exe`; `description` moves from "a multi-version manager" to "an instance manager", and the `version-manager` keyword becomes `instance-manager`.
3. Literals in the sources: the three filenames in `launcher.ts`, the usage comments in `main.ts` and `args.ts`, the example command shown to users in `text.ts`, the comment written into the generated temp file in `desktop.ts`, and the User-Agent in `upstream.ts`.
4. The `dsh-gensokyo.cmd` hardcoded in the launcher `c/launcher.c` and the artifact name in `c/build.mjs`, after which `c/dsh-gensokyo.exe` is rebuilt and the old exe deleted.
5. The development entry script in `package.json` goes from `pnpm manager` to `pnpm gensokyo`, with the source comments and documentation references updated to match.
6. Every reference across both READMEs and both `design/*/current.md` files.

**The historical change records under `design/*/2026-10-*` are left untouched**: they describe the repository name as it was at the time, and rewriting them would falsify history.

## Reasoning

**The name has to change everywhere a user types, sees, or depends on it.** Changing only `package.json`'s `name` leaves the installed command under the old name; changing the sources but not the launcher source means a rebuilt exe looks for a cmd that no longer exists and fails on double-click. The scope therefore follows "who references this name", not "which file is most visible".

**The description and keywords change because they were already wrong.** The old `description` read "multi-version manager: fetch upstream tags, view releases, clone and build a version, launch an existing version, switch current" — where "switch current" is a concept the instance system has long since replaced, and leaving it misleads. It now reads "isolates a runtime per instance, each instance binding one dsh version".

**History does not follow the rename.** A change record says what was done at the time, not what is true now. Replacing the repository name inside an old record would contradict the migration it describes — a record that plainly says "create `packages/my/dsh-version-manager/`".

**The directory migration compares, then copies, rather than moving and trusting the result.** `Move-Item` fails partway when a file is held by a process yet still reports partial success: thirty files stayed behind under `src/`, `node_modules` split across both locations, and `.git` had already moved. Comparing file lists (path plus byte count) before copying, then discarding and reinstalling `node_modules` — it is regenerable, and stitching together two halves is not worth it.

## Verification

| Case | Result |
|---|---|
| `pnpm install` | Succeeds, dependencies complete |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | Passes |
| `pnpm run build:exe` | Produces `c/dsh-gensokyo.exe` |
| Searching the old name outside historical records | 0 hits |
| git repository | Moved with the directory, history intact |
