# Move stateless code into the base folder

## Direct cause

The user set the classification — "我只接受2种 被BeanHelper管理的实例 无状态的基础工具" — and then asked to put the stateless code in a `base` folder ("无状态的代码放base文件夹").

The `src/` top level mixed two kinds of thing: files managed by the container, and wholly stateless tool files (`args.ts`, `github.ts`, `keys.ts`), plus files holding both a Bean and pure functions (`versions.ts`, `prompt.ts`, `logview.ts`, `terminal.ts`, `environment.ts`, `space.ts`, `profiles.ts`).

## Solution

Create `src/base/` and move every stateless tool into it; the top level keeps only Beans.

| File in `base/` | Content | Source |
|---|---|---|
| `args.ts` | command-line parsing | moved whole |
| `github.ts` | REST requests for tags and release bodies | moved whole |
| `keys.ts` | pager key labels and `pageHints` | moved whole |
| `semver.ts` | `versionOfTag`, `isAlphaTag`, `latestStableTag` | split out of `versions.ts` |
| `terminal.ts` | terminal row/column reads, `charWidth`, `titleBar`, `wrappedRows`, `listBudgetRows` | split out of `terminal.ts` and `prompt.ts` |
| `runner.ts` | `RunRequest`, `RunOutcome`, `LogRunner`, `captureRunner`, `inheritRunner` | split out of `logview.ts` |
| `naming.ts` | `isValidName`, `currentFolder`, `cliEntryOf`, `LocalVersion`, `DEFAULT_SPACE_NAME`, `DEFAULT_PROFILE_NAME`, `BUILTIN_PROFILE_NAMES` | split out of `environment.ts`, `space.ts`, `profiles.ts` |

What remains at the top level is all Beans: `Environment`, `Terminal`, `StateStore`, `SpaceStore`, `ProfileStore`, `LocalOperations`, `Prompt`, `Pager`, `LogViews`, `VersionQuery`, the four controllers, plus `main.ts`.

## Approach

**The entry criterion for `base/` is "holds instance state", not "is a function".** The two-way split defined earlier is "container-managed instances" and "stateless base tools", and the latter is not the same as "is a function": `isValidName` is a pure function, `BUILTIN_PROFILE_NAMES` is a constant, `LocalVersion` is an interface, `RunRequest` is a protocol — different shapes whose common property is that **none of them retains state across calls**.

**Interfaces like `LogRunner` belong in `base/` because they describe a capability rather than a view.** It is the protocol for the "log sink" capability, and its two implementations (`captureRunner`, `inheritRunner`) are stateless factories that build a fresh object per call and keep no fields. Protocol and stateless implementations sit together, so `local.ts` and `profiles.ts` can run subprocesses depending only on that layer, without knowing how the log view handles keys. What actually holds state is `LogViews` (viewport, follow position, key listener), which stays at the top level.

**`LogView` and `LogCloseOutcome` did not move because they carry business semantics.** `LogView` describes the on-screen paging view: its `close()` waits for a keystroke, and `interrupted` means the whole script should end — the contract of a stateful view, not a stateless tool. Putting it in `base/` would make the stateless layer carry business semantics.

**`listBudgetRows` moved to `base/terminal.ts` without inverting the dependency.** It reads only `process.stdout.rows` and three constants, touching no instance — a textbook stateless computation. Inside `base/terminal.ts` it is self-consistent (that file already reads `FALLBACK_ROWS`), and `prompt.ts` imports it back, so the dependency still points from stateful to stateless.

**The `Terminal` class and the size arithmetic had to separate because half of one file belonged in `base/` and half did not.** Both lived in one `terminal.ts`: `terminalRows`, `charWidth`, `wrappedRows` are pure computation, while `Terminal` owns alternate-screen entry/exit and owned-area bookkeeping (holding `ownedRows`, `cursorOnLastRow`, `owning`). This was the most substantive cut of the change. `logview.ts` also aliases the Bean to `ScreenTerminal`, since its own `@xterm/headless` destructuring yields a `Terminal` of the same name.

**The structure has two mechanically checkable invariants, both zero counts.** `base/*.ts` contains zero occurrences of `export class` or `BeanHelper` (it holds no state and does not touch the container), and the top-level files contain zero `export function`/`export const` (no stateless exports left behind).
