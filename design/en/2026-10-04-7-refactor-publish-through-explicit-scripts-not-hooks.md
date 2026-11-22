# 2026-10-04-7-refactor-publish-through-explicit-scripts-not-hooks

## Direct cause

The user asked for the manager to stop depending on lifecycle hooks and to match the explicit `pack`/`pub` scripts of the three sibling plugin repositories.

## Solution

`package.json` drops `prepack` and gains two explicit scripts:

```json
"pack": "pnpm run build && pnpm pack --pack-destination dist",
"pub": "pnpm run build && pnpm login --registry=https://registry.npmjs.org && pnpm publish --registry=https://registry.npmjs.org --no-git-checks"
```

## Reasoning

- The goal is that both packing and publishing necessarily pass through the build, with that guarantee independent of the package manager's hook mechanism and of the user's local configuration.

- **A hook can be skipped silently**: measured under `ignoreScripts=true`, `pnpm pack` does not run `prepack` and the tarball it produces holds only `LICENSE`, `package.json` and the two READMEs, with no `dist/`. `prepack` is supported by pnpm (its documentation lists it under Life Cycle Scripts); the problem is that whether it runs depends on the user's local configuration, whereas a script chained on the command line depends on nothing.

- **Explicit scripts bring the repository in line with its siblings**: all three plugin repositories build with `tsc -b && tsdown` and write `pack`/`pub` with a leading `pnpm run build &&`; the manager's `prepack` was the only hook usage in the whole set, which made it the odd one out.

- **A `pack` script collides with a command of the same name, so it must be invoked as `pnpm run pack`**: `pnpm pack` is pnpm's built-in command and takes precedence over a script of that name. Measured, running `pnpm pack` bare skips the script and packs a tarball with no `dist/` in it, while `pnpm run pack` runs the script. This is recorded in both READMEs, because the two invocations are nearly impossible to tell apart by eye and the consequence is shipping a broken package.

- **`--pack-destination dist` rather than `lib`**: the plugins' artifact directory is `lib/` and the manager's is `dist/`, so each keeps its own established name. A tarball landing inside `dist/` does not pack itself — measured, the `dist/*` glob in `files` did not match the `.tgz`, and the manifest still listed the expected 6 entries.

- **`prepack` is deleted rather than kept**: keeping it would leave two guarantees in place, one of which does not take effect on this machine, and a reader would assume the publish path is covered. With it gone there is exactly one guarantee, from a clearly stated source.

## Additional gains

- The manager's script set now matches the three plugin repositories, so all four share one publish usage.

## Verification

- After deleting `dist/`, `pnpm run pack` output shows `tsc --noEmit -p tsconfig.json && tsdown` running first, then packing; `dist/main.mjs` and `dist/main.d.mts` are regenerated.
- The tarball produced by `pnpm run pack` holds 6 entries: `LICENSE`, `package.json`, the two READMEs, `dist/main.mjs` and `dist/main.d.mts`.
- A control experiment confirms the collision: after deleting `dist/`, running `pnpm pack` bare (the built-in command) yields a tarball holding only `LICENSE`, `package.json` and the two READMEs, with no `dist/`.
- `pnpm run build` rebuilds `dist/main.mjs` after `dist/` is deleted.
- `pnpm typecheck` 0 errors; oxlint reports 0 warnings and 0 errors across 8 files under 90 rules; `pnpm verify` passes 11/11.

## Files involved

- [package.json](../../package.json): drops `prepack`, adds `pack` and `pub`
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): a new packaging-and-publishing section covering the two commands and why `pnpm run pack` is required
- Project state docs (one Chinese, one English): the solution and approach of the publishing-as-a-command section
