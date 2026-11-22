# 2026-10-03-12-refactor-drop-the-redundant-script-level

## Direct cause

This repository is already called `dsh-version-manager`, yet the scripts sat under `scripts/dsh-versions/`, where the `dsh-versions` level repeats the repository's own name. The user asked for it to go.

## Solution

Move the six scripts from `scripts/dsh-versions/` to `scripts/` and delete that level. The base-folder walk in `environment.ts` changes from seven levels to six, and the links to the scripts in `package.json`, both READMEs and every design document are updated to `scripts/`.

## Reasoning

- The goal is for the paths to reflect the actual structure. `scripts/dsh-versions/main.ts` reads as "the entry point under the dsh-versions subdirectory of the scripts directory", yet that level neither sits beside sibling directories nor does any grouping — it is only what remained from moving the original path across whole during the repository move.
- The `scripts/` level itself stays rather than flattening the six files into the repository root. The root already holds `package.json`, two READMEs, `design/` and `LICENSE`, and mixing code files in would erase the visual line between "repository configuration" and "the script"; `scripts/` is also the natural unit for the `files` field in `package.json` and for the `pnpm versions` script.
- The walk depth had to change with it, and that is the only hard dependency here. `baseRoot` uses `resolve(import.meta.dirname, ...)` to walk up to `deepseek-harness/`, so one fewer directory means one fewer `'..'`; missing it would make the script treat `packages/my/` as the base folder, pointing `versions/` and `data/` at the wrong places, and such a mistake only surfaces once a feature actually runs. The constant was therefore verified on its own immediately after the change.
- Descriptions of historical paths stay as they are. A change record captures that round's increment, and "the scripts were under `scripts/dsh-versions/` at the time" is a fact; only links pointing at files change, not prose that narrates a path.
- The `User-Agent` in `github.ts` changed from `dsh-versions` to `dsh-version-manager` at the same time. It was a repository name left unsynchronised during the move, and it belongs to the same concern as dropping the level: paths and names should match reality.

## Verification

- Base folder resolution (the key check this round): after loading the module, `baseRoot` is `D:\data\code\deepseek-harness` with `versionsRoot` and `dataRoot` correct, matching the values before the move.
- End to end: `node scripts/main.ts` fetched 25 tags, reported the update conclusion, and rendered the four-feature main menu.
- Link validity: every relative link in the Markdown files under `design/` was resolved to an absolute path and checked for existence, giving 0 dead links.
- Residue check: searching the repository (excluding `node_modules`) for `dsh-versions` leaves only prose narrating historical paths and file names, with no live link to a file.
- Syntax and oxlint: `node --check` passes for all six scripts; oxlint reports 0 warnings and 0 errors under 137 rules.

## Files involved

- [src/](../../src/): the six scripts moved up one level from `scripts/dsh-versions/`
- [src/environment.ts](../../src/environment.ts): `baseRoot` walks six levels instead of seven, JSDoc updated to match
- [src/github.ts](../../src/github.ts): `User-Agent` becomes the repository name
- [src/main.ts](../../src/main.ts): the usage comment points at the new path
- [package.json](../../package.json): the `versions` script becomes `node scripts/main.ts`
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): paths in the run command and the secondary-development note
- Project state docs (one Chinese, one English) and the 20 change-record pairs: links to the scripts updated to `scripts/`
