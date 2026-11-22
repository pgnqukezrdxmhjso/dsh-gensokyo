# 2026-10-03-13-refactor-sources-move-to-TypeScript

## Direct cause

The user wanted the scripts written with full TypeScript features while keeping the "run straight from the command line, no build" experience.

## Solution

Move the six scripts from `.mjs` to `.ts`, keep running the sources directly with Node (type stripping) with no bundler and no precompile, add a `tsconfig.json` for `tsc --noEmit` type checking, and give `package.json` a `typecheck` script plus two `@types` development dependencies.

## Reasoning

- There were two goals that had to hold at once: type safety, and keeping the edit-then-run development loop.
- "Full TypeScript" and "no build" do not actually conflict on Node. Measured, Node 24's type stripping supports `interface`, `type`, generics, type annotations and `as const`, and rejects only the syntaxes that need code generation — `enum`, `namespace` and constructor parameter properties — with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`. This project's code uses none of them, so plain `node src/main.ts` runs it; the same code driven natively and through `tsx` behaved identically in the measurements.
- Since the native path suffices, `tsx` was not introduced. It runs full TypeScript too, but it is an extra dependency and this project does not need the capability it buys; per "add no entity without need", the native path that adds no toolchain won. (Note: the runtime dependencies `@inquirer/prompts` and `semver` have always been part of this project and are unrelated to whether `tsx` is added here.)
- Type checking has to be separate, because **type stripping performs no type checking at all**: renaming the extension alone yields "JS with type annotations", and a wrong type still runs. Hence the `tsconfig.json` and `tsc --noEmit`, which only checks and emits nothing, fully decoupled from running. That is also where the real payoff of this change sits: the first type check reported 26 problems, including two genuine interface defects (below).
- `allowImportingTsExtensions` had to be enabled in `tsconfig.json`: writing `.ts` in relative imports is the runtime convention both tsx and native stripping require, while tsc forbids it by default.
- With `verbatimModuleSyntax` on, type-only imports must use `import type`. That is more than a style rule: stripping works file by file and cannot tell whether an imported name is a type or a value, so omitting `type` fails at runtime with "does not provide an export named".
- The two genuine defects the type check surfaced: `selectFrom`'s `numbered` parameter was always passed `true` and was therefore dead, now made a real parameter of the caller; and `described.split('-g')[0]` in `versions.ts` can be `undefined` under `noUncheckedIndexedAccess`, now guarded. Both predate this change and were simply invisible under JS.
- `PromptResult` became a generic `PromptResult<T>` along the way, so `askChoice` returns `number` and `askConfirm` returns `boolean` instead of leaving callers with `unknown`.
- `@types/semver` and `@types/node` go into this repository's `devDependencies`: the former is what lets `import semver from 'semver'` pass type checking, and the latter supplies the globals and module types for `process` and `node:fs`.

## Verification

- Type checking: `tsc --noEmit -p tsconfig.json` reports 0 errors (26 before the change, all resolved).
- Direct run: `node src/main.ts` fetched 26 tags, reported the update conclusion and rendered the four-feature main menu; its output matched `node --import tsx/esm src/main.ts` line for line.
- Interactive behaviour (a fake TTY driving the real components, run once natively and once through tsx, with identical results): a normal selection yields `value=1, interrupted=false`; typing `q` then Enter yields `undefined, false`, landing on the "back" entry.
- Stripping boundaries (probes, since deleted): `enum` throws `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`, and a type-only import without `type` throws "does not provide an export named", while this project's code contains neither form.
- Extensions and references: all six files are now `.ts`, and no live reference to `.mjs` remains in the repository.
- Dependencies: both the `pnpm versions` and `pnpm typecheck` scripts run.

## Files involved

- [src/](../../src/): the six files change from `.mjs` to `.ts`, with parameter and return types added
- [src/prompt.ts](../../src/prompt.ts): `PromptResult` becomes generic and `selectFrom`'s dead parameter is removed
- [src/versions.ts](../../src/versions.ts): a null guard for `noUncheckedIndexedAccess`
- [tsconfig.json](../../tsconfig.json): new, for `tsc --noEmit` and the editor
- [package.json](../../package.json): `versions` runs the `.ts` entry, plus a `typecheck` script, two `@types` development dependencies and `tsconfig.json` in `files`
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the run command and the secondary-development note
- Project state docs (one Chinese, one English) and the 10 change records carrying a script-extension reference: suffixes updated to `.ts`
