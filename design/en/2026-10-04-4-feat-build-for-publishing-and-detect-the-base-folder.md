# 2026-10-04-4-feat-build-for-publishing-and-detect-the-base-folder

## Direct cause

The user wanted to prepare for publishing, raising "add a build so it works once released", and that immediately surfaced a problem that had to be solved along with it: once compiled, the manager is no longer at `versions/current/packages/my/`, so the base folder can no longer be derived from the script's own location.

## Solution

Two changes delivered together:

- Building for publishing: `tsconfig.json` becomes an emitting config (`rewriteRelativeImportExtensions`, `outDir: dist`, `rootDir: src`, `declaration`, dropping `noEmit` and `allowImportingTsExtensions`); `package.json` gains `bin` (`./dist/main.js`), `main`, `types`, `build` and `prepack`; `files` becomes `dist/*`; `.gitignore` gains `dist/`.
- Base folder: `baseRoot` in `src/environment.ts` turns from a constant into a function, and its criterion changes from "walk six levels up from the script's location" to "walk up from the command's invocation directory to the first directory containing `versions/`, falling back to the invocation directory itself"; `versionsRoot`/`dataRoot`/`managerRoot` become functions with it, and every call site gets its parentheses.
- A new `--root` argument overrides the automatic lookup explicitly (requiring the directory to exist), parsed in `src/args.ts` and applied in `src/main.ts` before any path is read.
- `pnpm manager` stays as the development entry (still through `tsx`), with `pnpm build` added beside it.

## Reasoning

- The goal is for one repository to both run its sources directly during development and publish as a tool a user invokes with a single command; those two have opposite requirements for where the base folder comes from, so the criterion had to change first — otherwise finishing the build step would only make the tool less usable.

- **Building is mandatory, not an optional optimisation**: Node flatly refuses to strip types from TypeScript under `node_modules` (measured: raises `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`), and the sources of an installed package land exactly there; without a build, what gets published installs but cannot run. This was confirmed by measurement before any code changed, and neither `--experimental-strip-types` nor `--experimental-transform-types` gets around it.

- **Import suffixes are rewritten at compile time rather than in the sources**: the `.ts` suffixes in the sources are what `tsx` needs to run them directly (native ESM demands full extensions), so removing them would break development first; `rewriteRelativeImportExtensions` rewrites `.ts` to `.js` at compile time, serving both ways of running. Measured, the emitted `import { parseArgs } from "./args.js"` is rewritten correctly and loads under plain node.

- **`prepack` rather than `prepare`**: this directory is still in the dsh root workspace's member list, and `prepare` fires when `pnpm install` runs at the dsh root, which would run a compile inside someone else's installation; `prepack` only runs before packing and publishing.

- **The base-folder criterion has to be independent of how it is run**: `src/` and `dist/` happen to sit at the same depth, so "walk six levels up" coincidentally still holds after compiling; but that is a coincidence that hardcodes one layout's depth into the code, and any layout change makes it point wrong. The invocation directory was chosen instead because "where the manager was invoked from this time" means the same thing in development and after publishing.

- **`versions/` as the marker**: it is the one directory this tool requires, and both a dsh checkout root and a published working location have it. Measured along the development path, only the outermost level (`deepseek-harness`) has a `versions/` among the plugin directory, `my`, `packages`, `current`, `versions` and the root, so there is no misdetection.

- **Falling back to the invocation directory rather than failing**: a first-time user who runs it in an empty directory gets a tree built there instead of having to create directories by hand first.

- **`--root` is required**: the automatic lookup cannot tell that an unrelated `versions/` simply happens to sit in an ancestor directory, and in that case it silently picks the wrong base folder, after which every operation lands in the wrong tree. Measured, running under `…\trap-root\deep\child` selects `trap-root`, and `--root` corrects it to the intended directory. Requiring the directory to exist rather than creating it, because a path that does not exist is more likely a typo.

- **Argument-parsing and base-folder failures print one line only**: both are "what you passed is wrong", and a stack tells the user nothing; failures inside `main` still throw, because those are defects whose stack matters.

- **Two pieces of wording caught by the same change were fixed with it**: the usage comment at the top of the entry file read `node --import tsx/esm src/main.ts [...]`, which is the development entry and no longer holds after publishing, so it now names the command and notes that `pnpm manager` is the in-repository development route; and the notice shown when the launch target does not exist read "use `pnpm manager` to enter the menu", which a published user has no `pnpm manager` for, so it no longer names a specific invocation. Both were cases of wording hardcoding one way of running, where the two ways must now coexist.

## Additional gains

- The fragile point in the base folder disappears with it: "walk six levels up" matching the shared depth of `src` and `dist` was a coincidence, and the new criterion no longer depends on any layout depth.
- With the script's location decoupled from the base folder, the tool no longer has to sit under `packages/my/` to locate the checkout root.

## Verification

- Artifact chain: `npm pack` triggers `prepack` to build automatically, and the 20 files in the tarball are only `dist/`, the READMEs, the LICENSE and `package.json`.
- After installing into a fresh directory, `.bin` holds `dsh-version-manager` along with its `.CMD` and `.ps1` platform wrappers, and invoking that command fetched 26 tags and rendered the main menu.
- The base folder resolves correctly in all three ways of running: development sources (plugin directory) → `deepseek-harness`; compiled output (plugin directory) → the same; installed at `D:\dsh-vm-probe` with no `versions/` anywhere in its ancestor chain → that directory itself (no walk up to `D:\`, and `D:\versions` does not exist).
- `--root` takes effect and a nonexistent directory exits 1 with an error; `-t` without a value and an unknown argument both exit 1 with an error; arguments after `--` are not parsed here.
- On the `-r` path the daily check writes `state.json` under `manager/` in the user's base folder, and a second run the same day skips the upstream check.
- `pnpm typecheck` and `pnpm build` both report 0 errors; oxlint reports 0 warnings and 0 errors across 8 files under 90 rules; `pnpm verify` passes 11/11.

## Files involved

- [tsconfig.json](../../tsconfig.json): becomes an emitting config
- [package.json](../../package.json): `bin`/`main`/`types`/`build`/`prepack`/`files`, and `typescript` as a development dependency
- [.gitignore](../../.gitignore): ignores `dist/`
- [src/environment.ts](../../src/environment.ts): `baseRoot` becomes a function with a new criterion, `setBaseRoot` is added, and the three derived directories become functions with it
- [src/args.ts](../../src/args.ts): `--root` is added
- [src/main.ts](../../src/main.ts): `prepare` is added (parsing and setting the base folder, swallowing the stacks of those two steps), `baseRoot` becomes a call, and the usage comment and the launch-failure notice stop hardcoding one way of running
- [src/local.ts](../../src/local.ts), [src/versions.ts](../../src/versions.ts), [src/state.ts](../../src/state.ts): call sites get their parentheses
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): installation, the `--root` argument and an example, and the build step under secondary development
- Project state docs (one Chinese, one English): the overview, two new sections for determining the base folder and publishing as a command, and the direct-launch and dependencies sections
