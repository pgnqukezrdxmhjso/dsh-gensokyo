# 2026-10-04-3-refactor-rename-the-entry-script-to-manager

## Direct cause

The user asked for the `pnpm versions` entry script to be renamed to the manager's English name.

## Solution

Rename `versions` to `manager` in `package.json`'s `scripts`; update both READMEs, the notice in the source, and the project state docs to match; leave the existing `pnpm versions` mentions in historical change records untouched.

## Reasoning

- The goal is for the entry point to be named after the project itself rather than after the directory it operates on.
- `versions` is the directory these scripts work with, so using it as the entry name blurs "what this tool is called" with "what it acts on"; the project is a version manager, hence `manager`.
- The `pnpm versions` mentions in historical change records stay. Each record describes that round's own increment, and the entry really was called that at the time; rewriting them to the new name would put the record at odds with the state it describes, which is rewriting history backwards.
- One notice in `src/main.ts` changes with it. That is a runtime message shown to the user, pointing at a currently valid command rather than at a historical state.
- Two other places mentioning `versions` are not part of this change: the "not found under `versions`" startup error refers to the `versions/` directory, not to the script name.

## Verification

- The new name works: `pnpm manager` fetched 26 tags and rendered the main menu.
- The old name is gone: `pnpm versions` reports `[ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL] Command "versions" not found`.
- `package.json`'s `scripts` holds `manager`, `verify` and `typecheck`.
- Searching the whole repository for live references: apart from historical change records, no `pnpm versions` or `"versions"` script entry remains.
- Type checking 0 errors; oxlint reports 0 warnings and 0 errors across 8 files under 90 rules; `pnpm verify` passes 11/11.

## Files involved

- [package.json](../../package.json): `versions` in `scripts` becomes `manager`
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the commands in the usage, examples and secondary-development notes
- [src/main.ts](../../src/main.ts): the command name in the notice shown when the launch target does not exist
- Project state docs (one Chinese, one English): unchanged this round, as they do not mention the entry script name
