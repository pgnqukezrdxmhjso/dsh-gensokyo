# 2026-10-03-11-move-multi-version-scripts-into-their-own-repository

## Direct cause

The multi-version management scripts previously shared the `dsh-pgnqukezrdxmhjso-base` repository with the gate aggregation script, and the two share no code. The user asked for the scripts and their change records to move into a separate repository named `dsh-version-manager`.

## Solution

Create `packages/my/dsh-version-manager/`, move the whole `scripts/dsh-versions/` directory into it with the directory levels unchanged, move the 20 change-record pairs for `2026-10-02-*` and `2026-10-03-*` along with it, and write a new `package.json`, English and Chinese READMEs and two project state documents. The seven-level upward walk in `baseRoot` and every relative link in the records therefore need no change.

## Reasoning

- The goal is for two mutually independent tools to each have their own repository, without the move breaking any existing reference.
- The directory levels had to stay exactly as they were, `scripts/dsh-versions/`. `environment.ts` derives the base folder by walking seven levels up, so any change to a level means updating that constant; and the hundred-plus `../../scripts/dsh-versions/...` links in the 20 record pairs were written against the relationship "records live in `design/<language>/`, scripts live in `scripts/dsh-versions/`". Keeping the levels leaves both untouched and reduces the verification cost of the move to a single check that the link targets still exist.
- Change records are attributed by which repository's changes they describe, but the user asked for everything from 10-02 onward to move. Among those, `10-03-3` and `10-03-4` describe changes to the base directory (deleting base's launcher, editing base's `package.json` and current-state description) and by attribution should have stayed; once moved, the `package.json` and `.gitignore` they reference no longer exist in this repository, so the links in their files-involved sections became plain text, keeping the historical facts without leaving dead links.
- `10-02-1` references `start-dsh.ts`, which was already deleted in a later round and is certainly outside this repository after the move; that link likewise became plain text with a note that the file was removed.
- The READMEs and project state documents were rewritten rather than copied. The two documents in base describe "one repository holding two scripts", which does not match the fact that this repository holds a single whole; and this repository needs its own name `dsh-version-manager`, its own repository URL and a `pnpm versions` entry point. The feature sections sit directly at the top level in the new documents, because this repository has one whole and needs no intermediate layer.
- `package.json` gains a `verify` script pointing at base's aggregation script, matching how the other plugins under `packages/my/` are wired.
- The dependencies stay `@inquirer/prompts` and `semver` with unchanged version ranges; this repository sits inside the dsh checkout's pnpm workspace, so the repository-root `pnpm install` installs both packages into this directory's `node_modules` and this repository produces no lock file of its own.

## Verification

- Base folder resolution: after loading the module, `baseRoot` reads `D:\data\code\deepseek-harness` with `versionsRoot` and `dataRoot` correct, confirming the seven-level walk still holds at the new location.
- Link validity: every relative link in the Markdown files under `design/` was resolved to an absolute path and checked for existence, giving 0 dead links (including the hundred-plus links to scripts across the 20 record pairs).
- End to end: `node scripts/dsh-versions/main.ts` fetched 25 tags, reported "current 0.1.7-rc.2, newest upstream dsh-v0.2.0-rc.2" and rendered the four-feature main menu.
- Syntax and oxlint: `node --check` passes for all six script files; oxlint reports 0 warnings and 0 errors under 137 rules.
- Packed contents: `npm pack --dry-run` lists the six files under `scripts/dsh-versions/` plus the three repository-level documents, so the `files` field's `scripts/*` already covers subdirectories.
- Independent repository: after `git init`, `.gitignore` excludes `node_modules/` and the first `git add` stages 54 files.

## Files involved

- [src/](../../src/): moved in from base as a whole directory, contents unchanged
- [package.json](../../package.json): new, declaring repository metadata, the `versions` and `verify` scripts, and the two dependencies
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): new
- Project state docs (one Chinese, one English): new, with feature sections directly at the top level
- 20 change-record pairs: moved in from base, with dead links in `10-02-1` and `10-03-3` turned into plain text
