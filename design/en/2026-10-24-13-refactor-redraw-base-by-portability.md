# Redraw the base folder boundary by portability

## Direct cause

The user first pointed out "args.ts也不base啊" and immediately gave the actionable fix: "github.ts你可以把参数拆除去吗".

The previous round filed files into `base/` purely by "does it hold state", which put `args.ts`, `keys.ts`, `naming.ts`, `semver.ts`, and `github.ts` there. They are stateless, but every one of them is **project-specific knowledge**: `args.ts` parses this tool's own `-r`/`-t`/`--root`/`--cwd`, `keys.ts` is Chinese UI copy, `naming.ts` carries `BUILTIN_PROFILE_NAMES` and the default instance name, `semver.ts` revolves around the `dsh-` upstream tag prefix, and `github.ts` hardcoded the repository.

## Solution

Redraw the boundary by the criterion the neighbouring `dsh-llm-codebuddy-power/src/base/` actually uses — its `wireProtocol.ts` states "**只放与业务无关的那部分**……三个文件放在一起即可整体搬到另一个插件，不需要改动" (only the business-independent part goes here; the three files can be moved to another plugin together without modification).

**`base/` now holds three files** (movable whole, no edits needed):

| File | Content |
|---|---|
| `terminal.ts` | terminal row/column reads, `charWidth`, `titleBar`, `wrappedRows`, `listBudgetRows` |
| `runner.ts` | the `RunRequest`/`RunOutcome`/`LogRunner` protocol plus the `captureRunner`/`inheritRunner` factories |
| `github.ts` | GitHub REST wrapper with **repo and User-Agent lifted into a `RepoRef` parameter** |

**Moved back to the top level**: `args.ts`, `keys.ts`, `naming.ts`, `semver.ts`, and the repository constant now in the new `upstream.ts` (`UPSTREAM: RepoRef`).

## Approach

**"Stateless" is not a sufficient test for `base/` because it says nothing about whether the file still works once carried away.** Statelessness only says a file retains no data across calls, but the `-r`/`-t`/`--root`/`--cwd` set in `args.ts` is a contract this tool defines for itself and is pure noise anywhere else; the "已到顶"/"已到底" strings in `keys.ts` are Chinese UI copy that would either not apply or need translating in another plugin. Filing such things under `base/` fills the foundation layer with assumptions that hold only here — and the whole point of a foundation is that it works when carried away.

**The test is therefore: copy the file wholesale into another plugin and see whether it works unchanged.** `terminal.ts` does (a terminal is a terminal), `runner.ts` does (a subprocess log sink is business-neutral), and `github.ts` does once the repository becomes a parameter.

**`github.ts` was worth parameterizing because it wraps GitHub-side commonalities.** It wraps two generic GitHub REST actions — "list a repo's tags" and "fetch a release body" — and the paging, the `User-Agent`, `Accept: application/vnd.github+json`, and the 401/403 error-body handling are all GitHub-side commonalities. Keeping that layer in `base/` has real value: another plugin needing release bodies will not rewrite it. The cost is one extra `RepoRef` argument, which the caller should be deciding anyway.

**`upstream.ts` is its own file so that configuration stays out of orchestration.** "The upstream repository this tool targets" is a standalone fact that the controller merely consumes. As a module-level constant, a future `--repo` flag would touch one place; inside `controllers.ts` that file would carry both orchestration and configuration.

**`semver.ts` moved back because all three of its functions are bound to the `dsh-` prefix.** `versionOfTag` strips it, `isAlphaTag` checks for `-alpha`, and `latestStableTag` composes both. Without stripping the prefix it has nothing to do, and that prefix is this project's upstream release naming. Making it generic would mean parameterizing the prefix, which reduces it to a three-line function with a mandatory argument — not worth it, so it honestly belongs at the top level.

**Mechanically checkable invariant**: `base/*.ts` contains no `export class`, no `BeanHelper`, and none of the project-specific names such as `deepseek-harness`, `BUILTIN_PROFILE_NAMES`, or `DEFAULT_SPACE_NAME` — not even inside JSDoc examples.
