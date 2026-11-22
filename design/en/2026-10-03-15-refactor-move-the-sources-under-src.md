# 2026-10-03-15-refactor-move-the-sources-under-src

## Direct cause

The user observed that the gate's oxlint step only checks `src`, while this repository's code sat under `scripts/`, so that step was being skipped; renaming the directory to `src` makes it actually check the code.

## Solution

Move the six scripts from `scripts/` to `src/`, and update the `include` in `tsconfig.json`, the `files` and `versions` entries in `package.json`, both READMEs, the source comments and every design-document reference to match. Fix the 5 problems oxlint reports once the code sits under `src/`.

## Reasoning

- There were two goals: have oxlint actually cover this repository's code, and have the code pass it. They have to be done together, since changing only the directory turns verify red immediately.
- The directory name decides whether oxlint checks at all, and that was measured. The repository root's `.oxlintrc.json` overrides match only `packages/*/*/src/**`, and `verify.mjs` skips repositories without `src/`; so the same code reports 0 errors under `scripts/` (where it never ran) and 108 errors the moment it sits under `src/`. Those 108 were all `no-unsafe-*` from unresolved type information, and the root cause was that my `tsconfig.json` still had `include` pointing at the old `scripts/**/*.ts` — changing `include` to `src/**/*.ts` brought it down to 5 genuine problems. **`include` has to follow the directory, otherwise the type-aware rules get no types and report a pile of false problems.**
- Two of those 5 were type errors I had written earlier, caused by a declaration that disagrees with runtime: `@types/node` declares `process.stdout.rows` as a required `number`, yet the property does not exist at runtime when stdout is not a TTY. Measured: redirecting to a file, piping, and a plain run in this environment all give `undefined` for `process.stdout.rows`. So the "fall back to `FALLBACK_PAGE_SIZE` when the height cannot be read" branch I had written is in fact **necessary** at runtime, and was only judged unreachable under the old declaration.
- The fallback was therefore kept rather than deleted, and a `terminalRows()` was added that reads the runtime value honestly: read as `unknown`, then test `typeof`, so the type matches runtime and the fallback branch becomes reachable again. That is closer to the truth than deleting it — the terminal height genuinely can be unavailable, the declaration simply stated it too confidently.
- Another was reading `version` from `package.json` in `currentVersion()`: `JSON.parse` returns `any`, and reading a property off it trips `no-unsafe-member-access`. It now reads into `unknown` first and only takes the field once the value is known to be an object, matching how the rest of the file reads JSON.
- The other two were redundant `as number` / `as boolean` assertions: `select` already infers the return type from the `choices` literals, so the assertion changes nothing. They were leftovers from the move to TypeScript and simply went away.
- One thing about the gate was confirmed along the way: `src/invariant.ts` is the only companion path `verify-package-invariants` recognises (`package-invariants.ts:58`), rather than "having a `src/` counts as having a companion". So this rename adds no companion requirement to this repository. The full verify still passes 11/11 afterwards.

## Verification

- oxlint genuinely runs: before the rename the verify step read `skip oxlint (no src directory, skipped)`; after it reads `ok oxlint`, and running `oxlint src` directly reports 0 warnings and 0 errors under 90 rules.
- All 5 problems are gone: `oxlint src` reported 5 errors before the fixes and 0 after.
- Type checking: `tsc --noEmit -p tsconfig.json` reports 0 errors.
- Full verify: `verify: 11 check(s) passed` with exit code 0, including `ok oxlint` (the main point of this round).
- Run: `node --import tsx/esm src/main.ts` fetched 26 tags, reported the update conclusion and rendered the four-feature main menu.
- Packed contents: `npm pack --dry-run` lists the six files under `src/`, `tsconfig.json` and the three repository-level documents.
- Base folder constant: `src/` and `scripts/` are both one level below the package directory, so the walk depth is unchanged and the run still prints `D:\data\code\deepseek-harness` as its base folder.
- Link validity: every relative link in the Markdown files under `design/` was resolved to an absolute path and checked for existence, giving 0 dead links.
- Historical accuracy: the mechanical replacement briefly wrote a path that **never existed**, `src/dsh-versions/`, into historical prose and verification records (below); each occurrence was restored to `scripts/dsh-versions/`, leaving none.

## Files involved

- [src/](../../src/): the six scripts moved in from `scripts/`
- [src/prompt.ts](../../src/prompt.ts): a new `terminalRows()` that reads the terminal height honestly, making the fallback branch reachable; two redundant assertions removed
- [src/versions.ts](../../src/versions.ts): reading `version` from `package.json` now reads into `unknown` before taking the field
- [src/environment.ts](../../src/environment.ts): the path levels described in the base-folder comment
- [src/main.ts](../../src/main.ts): the usage comment points at the new path
- [package.json](../../package.json): `files` and the `versions` script point at `src/`
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): paths in the run command and the secondary-development note
- Project state docs (one Chinese, one English) and the 24 change-record pairs: links to the scripts updated to `src/`; in 4 of those pairs the prose narrating historical paths and the verification commands keep `scripts/dsh-versions/`, since that was the fact at the time
