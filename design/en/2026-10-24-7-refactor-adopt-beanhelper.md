# Adopt BeanHelper for object management and lifecycle

## Direct cause

The user asked: "看 dsh-llm-codebuddy-power/src/index.ts 学里面的 BeanHelper 用法 把本项目也改成用BeanHelper", and after follow-up questions explicitly chose "严格 OO：main.ts 拆成 Controller 类" (strict OO: split main.ts into Controller classes).

The project was purely functional: 14 modules exporting functions, state scattered in module-level `let` bindings (`baseRootOverride`, `launchCwdOverride` in `environment.ts`; `ownedRows`, `cursorOnLastRow`, `owning` in `terminal.ts`), no classes at all, and no unified create/destroy path.

## Solution

- Add `dsh-pgnqukezrdxmhjso-base` to **`devDependencies`**.
- Stateful modules become classes extending `BeanHelper.BeanType`: `Environment`, `Terminal`, `StateStore`, `SpaceStore`, `ProfileStore`, `LocalOperations`.
- `main.ts` splits into `VersionController`, `ProfileController`, `SpaceController`, `MenuController`.
- `prompt.ts` gains `useContainer()` plus `terminalOf()` / `environmentOf()` so the module-level functions in `pager.ts`, `logview.ts`, and `versions.ts` reach the same instances the container holds.
- `tsdown.config.ts` disables `dts` generation; `package.json` drops the `types` field.

## Approach

**A `devDependencies` entry is inlined into the bundle by default, which is the arrangement chosen here.** The user asked "能不能在 dev 依赖 然后打包的时候打包到代码里" — yes, and that is the correct arrangement. Measured, tsdown derives its default external set from `dependencies` + `peerDependencies` + `optionalDependencies` (`format-*.mjs:220-224`) and **not** from `devDependencies`, so a dev dependency is inlined by default. Three independent pieces of evidence confirm the result: the artifact is 182.02 KB, the build log prints `Detected dependencies in bundle: dsh-pgnqukezrdxmhjso-base`, and `grep "from 'dsh-pgnqukezrdxmhjso-base'" dist/main.mjs` finds nothing — inlined, not a runtime dependency.

**`main.ts` had to be rewritten wholesale because no intermediate state compiles.** `writeLines`, `clearLines` and friends are called about 60 times in `main.ts`, and also in `pager.ts`, `logview.ts`, and `prompt.ts`. The moment `terminal.ts` became a class, every call site broke at once (measured: `tsc` reported 7 TS2305 errors in one pass). Functional code has no `this`, so reaching a Bean means moving the whole call chain into a class; the change is atomic.

**`prompt.ts` stayed functional with only a container accessor because wrapping it buys nothing.** The user scoped strict OO to `main.ts`. `askChoice`/`askText`/`askConfirm`/`waitEnter` are stateless interaction functions; wrapping them would make 30+ call sites each fetch an instance for zero benefit. But the four module-level functions outside `main.ts` (`pager`, `logview`, `versions`) genuinely need the terminal and environment, so `useContainer()` lets the entry point deposit the container and those modules fetch the **same** instances. "Same" is the point: each calling `new Terminal()` would split area bookkeeping into separate copies, so `writeLines` and `clearLines` would stop accounting for each other's lines and residue would remain on screen. Verified: `terminalOf() === helper.instance(Terminal)` is `true`.

**`MenuController`'s entry method cannot be called `start` because the signature must match the lifecycle hook.** `BeanType` declares `start(): void | Promise<void>` as a lifecycle hook that the container calls with no arguments. The first version named it `start(options)`, and `tsc` reported TS2416/TS4114 (incompatible signature, missing `override`). Renaming to `runMenu()` removes the collision. This is a constraint worth knowing when using BeanType.

**`dts` was disabled because the dependency ships no declaration file.** The first build failed with `UNLOADABLE_DEPENDENCY` for a missing `BeanHelper.d.ts`. Verified, `dsh-pgnqukezrdxmhjso-base` ships plain `.ts` sources (`exports` points at `./src/common/*`, `files` is only `src/**/*`) with **no `.d.ts`**, while tsdown reads that nonexistent declaration when emitting `main.d.mts`. This package is a CLI (only a `bin`), so consumers importing its types means nothing; disabling `dts` and removing `types` beats declaring a file that does not exist.

**The top-level fallback resolves `helper.instance(Terminal)` rather than calling `new Terminal()`.** `BeanType`'s constructor takes `beanHelper`, so a bare `new` leaves `this.beanHelper` undefined and any sibling lookup throws. The container therefore lives at module scope and the `finally` block resolves `helper.instance(Terminal)` to reset the terminal — that path runs on every exit and must touch the same object.

**`args.ts`, `github.ts`, `versions.ts`, and `keys.ts` keep module-level exports because none of them has a lifecycle.** The first three are pure (argument parsing, HTTP, version comparison) with no lifecycle, and `keys.ts` holds only constants and string concatenation. Wrapping them would add a proxy layer and string keys with no lifecycle benefit.
