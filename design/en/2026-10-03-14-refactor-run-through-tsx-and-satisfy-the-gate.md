# 2026-10-03-14-refactor-run-through-tsx-and-satisfy-the-gate

## Direct cause

The user asked for the sources to run through `tsx`, and for the invariants sentence to be added at the end of both READMEs after a horizontal rule.

## Solution

The `versions` script changes from `node src/main.ts` to `node --import tsx/esm src/main.ts`, with `tsx` added to this repository's `devDependencies`; both READMEs gain a trailing `---` and the declaration sentence; and base receives the `tsconfig.json`, README declaration and `README.zh.md` it was missing, so `verify-package-invariants` no longer fails for either repository.

## Reasoning

- The goal was to let `tsc` cover the full TypeScript syntax and to turn that permanently failing gate green.
- `tsx` was chosen over continuing with Node's native stripping. Native stripping supports only syntax that needs no code generation, and `enum`, `namespace` and constructor parameter properties all throw `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`; `tsx` performs full transformation, it already sits in the harness repository root's `devDependencies` (`^4.22.4`), and the harness's own gate scripts launch through `--import tsx/esm`, so this matches the established practice. The cost is one dependency and one module load, which is irrelevant for an interactive script.
- Supplying the two files the gate wants is the main fix here. `verify-package-invariants` scans `packages/*/*/package.json`, meaning every package in the whole harness repository, and it reads `${package directory}/tsconfig.json` without first checking that the file exists, so **any package missing it makes the gate throw ENOENT**. It used to crash on base; once base was fixed it immediately crashed on `dsh-version-manager` — hence both repositories need one.
- The `tsconfig.json` contents do not matter to the gate, which checks only two things: that the file exists, and that `references` does **not** contain `runtime-diagnostics/invariants` (since this repository has no `src/invariant.ts`). Neither config has `references`, so both satisfy it.
- The README sentence is the gate's other requirement. It matches `No (?:(?:runtime )?invariant )?companion is published(?: because|[.:;—])\s+\S`, that is, a sentence saying why no companion is published, which must be followed by real content to count. Placing it at the end of the file after a `---` matches how the other plugins under `packages/my/` do it.
- Base's `tsconfig.json` enables `checkJs` and type-checks `verify.mjs` rather than being an empty file added only to appease the gate: if the file is going to exist, base's JS may as well get one type check too. It immediately reported 4 problems, one of them a genuine type inconsistency — `skip` exists only on the oxlint entry of the `Check` array, so reading `check.skip` did not hold up in the type system; adding a `@typedef` resolved it.
- Base's README, previously a single heading, was filled out into an English and a Chinese pair. The rules require at least the project name, the badge area, a link to the other language, a summary, a link to `current.md`, installation and a feature list, and only the first of those was present.

## Verification

- Gate turns green: `node --import tsx/esm src/verify-package-invariants.ts` at the repository root prints `verify-package-invariants: 38 hand-owned package companion(s) conform.` instead of throwing ENOENT.
- Full verify: `verify.mjs` run in both `dsh-version-manager` and `dsh-pgnqukezrdxmhjso-base` prints `verify: 11 check(s) passed` with exit code 0, and `verify-package-invariants` reads `ok` (it was FAIL before the change).
- Run mode: `node --import tsx/esm src/main.ts` fetched 26 tags, reported the update conclusion and rendered the four-feature main menu.
- Type checking: `tsc --noEmit` in both repositories reports 0 errors; base had 4 before the change.
- Neither `tsconfig.json` contains a `references` field, satisfying the gate's requirement for a package without a companion.

## Files involved

- [package.json](../../package.json): `versions` runs through `tsx`, `devDependencies` gains `tsx`
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the run command becomes the `tsx` form, the surrounding prose follows, and a trailing rule plus invariants sentence is added
- [src/main.ts](../../src/main.ts): the usage comment uses the `tsx` form
- [tsconfig.json](../../tsconfig.json): unchanged (it already existed this round)
- Project state docs (one Chinese, one English): the run-mode description
- The other repository `dsh-pgnqukezrdxmhjso-base` (a cross-repository change, not linked from here): a new `tsconfig.json`, a filled-out `README.md` plus a new `README.zh.md`, a `@typedef` and parameter types in `verify.mjs`, and `typecheck` plus a `files` entry in `package.json`
