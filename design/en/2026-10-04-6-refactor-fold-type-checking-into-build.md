# 2026-10-04-6-refactor-fold-type-checking-into-build

## Direct cause

The user asked for type checking to be folded into `build`.

## Solution

`build` in `package.json` changes from `tsdown` to `tsc --noEmit -p tsconfig.json && tsdown`. The `typecheck` script stays as it is and still runs on its own.

## Reasoning

- The goal is that no entry point can run a build and skip type checking, without introducing a new command or dependency.

- **The bundler cannot carry type checking**: measured on the same code and the same type error (`export const x: number = 'str'`), `tsdown` builds successfully with exit code 0 and even writes the wrong annotation into its declaration output (`declare const x: number`), while `tsc` reports `TS2322` and exits 2. A bundler only parses syntax and bundles; it does no type inference, and no configuration grants that ability (`tsdown --help` has no type-check flag at all).

- **The check must come from `tsc --noEmit` rather than `tsc -b`**: the plugins in dsh use `tsc -b && tsdown` because their `tsc` also carries two other jobs — emitting `lib/types/*.js` for tsdown to read, and emitting `.d.ts` for `exports.types` to publish. The manager needs neither: its tsdown entry is `src/main.ts` directly, and nothing consumes its `.d.ts` (whose content is only `export { }`). What is wanted here is therefore the check alone, and `--noEmit` writes nothing, which is cleaner than `-b`.

- **Folded into `build` rather than left a separate command**: `build` is what `prepack` invokes, so folding the check in means both the manual-build path and the npm pack/publish path necessarily pass it, and there is no entry point that can skip it. Leaving the check only in `typecheck` makes it a command someone has to remember to run.

- **Check first, bundle second**: a type error should produce no artifact at all. Measured after planting a type error, the `dist` timestamp stayed at the previous successful build, showing `tsdown` never ran and left no half-finished output.

- **The `typecheck` script is kept**: `build` now includes it, but running it alone is still useful when you want to validate types without producing files, and it shares the same `tsconfig.json` as `build`, so the two never disagree on the criteria.

## Additional gains

- The 11 gates of `pnpm verify` do not include type checking, so the check previously hung on a `typecheck` command that had to be remembered; every build now carries it, and that window for a missed check is gone.

## Verification

- With a type error planted, `pnpm build` prints `error TS2322` and fails with exit code 2; the `dist` timestamp remains that of the previous successful build, confirming `tsdown` did not run.
- After restoring the source, `pnpm build` exits 0 and produces `dist/main.mjs` (44.31 kB) and `dist/main.d.mts`.
- `npm pack` triggers `prepack`, whose output shows `tsc --noEmit -p tsconfig.json && tsdown` running first, and the tarball still holds 6 files (`LICENSE`, `package.json`, the two READMEs, `dist/main.mjs`, `dist/main.d.mts`).
- `pnpm typecheck` 0 errors; oxlint reports 0 warnings and 0 errors across 8 files under 90 rules; `pnpm verify` passes 11/11.

## Files involved

- [package.json](../../package.json): `build` gains the `tsc --noEmit` prefix
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the secondary-development build notes and the artifact's form
- Project state docs (one Chinese, one English): the solution and approach of the publishing-as-a-command section
