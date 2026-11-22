# 2026-10-04-5-refactor-ship-a-single-bundled-file

## Direct cause

The user asked "the build produces scattered files; can it produce a single file?".

## Solution

Introduce the `tsdown` bundler: a new `tsdown.config.ts` turns the output from 8 `.js` files plus 8 `.d.ts` files under `dist/` into the single file `dist/main.mjs` (with `main.d.mts` beside it).

- `tsconfig.json` returns to type checking only: `noEmit` and `allowImportingTsExtensions` come back, and the `outDir`/`rootDir`/`declaration`/`rewriteRelativeImportExtensions` added in the previous round for emitting are dropped.
- `package.json`: `build` changes from `tsc -p tsconfig.json` to `tsdown`; `bin`/`main` point at `./dist/main.mjs` and `types` at `./dist/main.d.mts`; `tsdown` joins the development dependencies.
- Runtime dependencies (`semver`, `@inquirer/prompts`) stay external rather than inlined.

## Reasoning

- The goal is to turn the published artifact from a pile of files into one file, which requires a bundler: `tsc` emits file by file and has no merging ability of its own.

- **`tsc --outFile` is unusable**: measured, it reports `TS6082: Only 'amd' and 'system' modules are supported alongside --outFile`, and `TS5101` notes the option is deprecated in TypeScript 6 and will be removed entirely in 7.0. `tsc` therefore cannot produce a single ESM file, which closes that route off, and an external bundler is required.

- **`tsdown` was chosen because the dsh repository already uses it**: the root `package.json`'s `build` is `tsx scripts/build.ts`, driven by `tsdown` internally; reusing the same toolchain avoids introducing a second build system for one CLI.

- **Dependencies are left external rather than inlined with it**: two variants were measured — 44 KB external, 163 KB fully inlined. Inlining buys a zero-dependency artifact at the cost of storing `semver` and `@inquirer/prompts` a second time when they ship with the package anyway, and the user chose the external variant. This was decided after measuring, not by feel.

- **The `.ts` suffixes in the sources stay**: they are what `tsx` needs to run the sources directly (native ESM demands full extensions) and removing them would break development first; the bundler resolves them itself at bundle time, so the `rewriteRelativeImportExtensions` added for `tsc` in the previous round is no longer needed and goes with `tsconfig.json`.

- **`tsdown` must be run inside the manager's directory, with the config kept there**: measured, run from the dsh root it picks up every `tsdown.config.ts` in the workspace (the root, `apps/cli`, `apps/desktop-host`, `vendor/*`, the various `packages/*` and more), which amounts to rebuilding all of dsh. Run inside the manager's directory with the config kept there, it builds only the one entry specified.

- **`main`/`types` are kept**: this tool is a pure CLI, the bundled `main.d.mts` contains only `export { };`, and nothing consumes `types`, but the package-规范 rules require both fields, so they are written rather than omitted.

## Additional gains

- The published package drops from 20 files to 6, and `dist/` no longer holds 16 intermediate files.
- `tsconfig.json` returns to the single responsibility of type checking, with all emitting handed to the bundler, so the two no longer overlap.

## Verification

- `pnpm build` produces `dist/main.mjs` (44.31 kB) and `dist/main.d.mts`; the log shows it granting the file execute permission automatically.
- The artifact's first line is `#!/usr/bin/env node`; searching confirms no `from "./` remains (all own modules merged), leaving only the two external imports `import semver from "semver"` and `import { Separator, input, select } from "@inquirer/prompts"`.
- Running the artifact under plain node: the menu path fetched 26 tags and rendered the menu; the `-r -t nope` path reported the error correctly and exited 1.
- `npm pack` triggers `prepack` to build automatically, and the 6 files in the tarball are `LICENSE`, `package.json`, the two READMEs, `dist/main.mjs` and `dist/main.d.mts`.
- After installing into a fresh directory, `.bin` holds `dsh-version-manager` with its `.CMD`/`.ps1` wrappers, and invoking the command succeeded.
- Isolation check: installed at `D:\dsh-vm-probe2` (no `versions/` in its ancestor chain) and invoked through the command, the base folder was correctly resolved to that directory itself.
- `pnpm typecheck` 0 errors; oxlint reports 0 warnings and 0 errors across 8 files under 90 rules; `pnpm verify` passes 11/11.
- The dsh repository is uncontaminated: `git status` still shows only the pre-existing `pnpm-lock.yaml` modification and `temp/`.

## Files involved

- [tsdown.config.ts](../../tsdown.config.ts): added, the bundling configuration
- [tsconfig.json](../../tsconfig.json): returns to type checking only, dropping the previous round's emitting options
- [package.json](../../package.json): `build` becomes `tsdown`, `bin`/`main`/`types` point at `.mjs`/`.d.mts`, `tsdown` joins the development dependencies
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the secondary-development build notes and the artifact's form
- Project state docs (one Chinese, one English): the overview's description of the sources, the publishing-as-a-command section, and the dependencies section
