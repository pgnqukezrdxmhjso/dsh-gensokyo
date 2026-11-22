# Remove the global container registry; stateful modules become Beans

## Direct cause

The user asked: "useContainer(helper) 又是什么怪东西", then set the rule: "我只接受2种 被BeanHelper管理的实例 无状态的基础工具".

`useContainer` was exactly the third category: a module-level mutable `let container` in `prompt.ts`, written once by the entry, so the module-level functions of `prompt.ts`, `pager.ts`, `logview.ts`, and `versions.ts` could reach `Terminal` / `Environment`. It had three problems:

- `prompt.ts` should be a stateless module but carried global mutable state;
- `terminalOf()` / `environmentOf()` needed a runtime `container === undefined` check that threw, inventing an error state that should not exist;
- any module could call `useContainer(something else)` to overwrite it — a registry, not dependency injection.

## Solution

Following the user's classification, the stateful modules become Beans and `useContainer` plus its accessors are deleted:

| New Bean | Takes over | Dependency field |
|---|---|---|
| `Prompt` | `askChoice`, `askConfirm`, `askText`, `waitEnter`, `settle`, `selectFrom` in `prompt.ts` | `terminal` |
| `Pager` | `pageThrough` in `pager.ts` | `terminal` |
| `LogViews` | `openLogView` in `logview.ts` | `terminal` |
| `VersionQuery` | `currentVersion`, `highestLocalVersion`, `checkUpdate` in `versions.ts` | `env` |

Stateless base tools stay as module-level exports: `versionOfTag`, `isAlphaTag`, `latestStableTag` in `versions.ts`; `listBudgetRows`, `isExitSentinel`, and the constants in `prompt.ts`; `captureRunner`, `inheritRunner` in `logview.ts`; plus `args.ts`, `github.ts`, `keys.ts`.

The 52 call sites in `controllers.ts` become `this.prompt.askChoice(...)`, `this.pager.pageThrough(...)`, `this.logViews.openLogView(...)`, `this.versionQuery.checkUpdate(...)`, with each controller gaining the fields it needs. `main.ts` drops its `useContainer(helper)` line.

## Approach

**A registry is not dependency injection because it hides the dependency inside function bodies.** Injection means each consumer's declaration states what it depends on; `useContainer` was the opposite — that `Prompt` needs `Terminal` was visible neither in its signature nor its class body, only discoverable by reading the function bodies and finding they interrogate a global, and when that global gets filled, and by whom, held only at runtime. With fields, `private readonly terminal = this.beanHelper.instance(Terminal)` is both declaration and implementation, readable in the first lines of the class.

**`listPageSize` changed too because it was the only reason `prompt.ts` needed `Terminal`.** It is the only reader of `ownedAreaRows()`. Passing it as `listPageSize(itemCount, ownedRows)` and calling it from `Prompt`'s methods keeps `listPageSize` a pure function, with `Prompt` the only layer needing state.

**`listBudgetRows` stays module-level because it touches no instance state.** It reads only `terminalRows()` (a pure read of `process.stdout.rows`) and a few constants; it is a stateless base tool, and wrapping it as a Bean buys nothing.

**Only half of `versions.ts` became a Bean because only half needs `Environment`.** `versionOfTag`, `isAlphaTag`, and `latestStableTag` do string and semver arithmetic only, so they are pure; only `currentVersion`, `highestLocalVersion`, and `checkUpdate` read the `versions/` directory, and those paths depend on the base folder that `--root` establishes, so they must take the same `Environment` from the container — re-detecting per call would diverge from `--root`.

**One naming collision required aliasing the import.** `logview.ts` destructures its own `Terminal` (the terminal emulator) from `@xterm/headless`, colliding with the new Bean. The import is aliased to `ScreenTerminal` to avoid shadowing. Separately, `render` inside `openLogView` is a nested `function` where `this` is untyped, so the method captures `const screen = this.terminal` once at its top for that closure.
