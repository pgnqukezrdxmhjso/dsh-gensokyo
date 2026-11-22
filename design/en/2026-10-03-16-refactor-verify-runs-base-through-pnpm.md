# 2026-10-03-16-refactor-verify-runs-base-through-pnpm

## Direct cause

Base rewrote `verify` in TypeScript and moved it under `src/`, which broke this repository's command pointing at `../dsh-pgnqukezrdxmhjso-base/verify.mjs`. The user asked for the plugin-side invocation to become a pnpm command, leaving base to own the command's contents.

## Solution

Change the `verify` command from `node ../dsh-pgnqukezrdxmhjso-base/verify.mjs` to `pnpm -C ../dsh-pgnqukezrdxmhjso-base run verify`.

## Reasoning

- The goal is for this one command to stop changing whenever base's internals change.
- The previous form wrote base's **file name** into this repository: base merely renaming `verify.mjs`, moving it under `src/` or switching it to TypeScript forced a matching change here. With the pnpm invocation this repository only says "run base's verify", and whether that is a `.mjs` or a `.ts`, at the root or under `src/`, needing tsx or not, is entirely base's business.
- `bin` (something like `dsh-verify`) is not used because it requires declaring base as a dependency, and the user explicitly ruled out adding one. That is the only constraint on the approach here.
- Base reads the plugin under check from `INIT_CWD` rather than the working directory: under pnpm the working directory becomes base, and only `INIT_CWD` retains the directory of this repository that started the run, so attribution stays correct.

## Verification

- `pnpm verify` prints `verify: 11 check(s) passed` with exit code 0.
- Attribution: the first line verify prints is `verify: packages/my/dsh-version-manager`, confirming that this repository is what gets checked rather than base.

## Files involved

- [package.json](../../package.json): the `verify` command becomes a pnpm invocation
