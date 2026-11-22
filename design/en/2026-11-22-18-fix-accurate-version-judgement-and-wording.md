# Accurate version judgement and accurate wording

## Direct cause

Neither is a behaviour defect; both are statements that do not match reality.

**1. `isAlphaTag`'s comment called "contains `-alpha`" equivalent to prerelease.** The original text said checking whether a tag contains `-alpha` is equivalent to checking semver's prerelease flag.

That does not hold. The repository also uses `rc` (`dsh-v0.1.7-rc.2`), and `rc` is a prerelease that does not contain `-alpha`.

**2. `UPDATE_NO_COMPARABLE` handed a half-technical word to the user.**

```ts
export const UPDATE_NO_COMPARABLE = '未找到可比较的非 alpha 版本，跳过版本检查'
```

## Solution

The comments on `isAlphaTag` and `latestStableTag` now state the facts, including why `rc` stays a candidate:

> "Can upgrade to" means not alpha. `rc` remains a candidate: it is older than the final release of the same version but newer than a lower final release (measured: `v0.1.7-rc.2` beats `v0.1.6`). The main-menu line answers "is there anything newer than what I have"; hiding `rc` would require explaining "there is something newer but you may not have it", which costs more than it buys.

The copy becomes:

```ts
export const UPDATE_NO_COMPARABLE = '上游暂无正式版本，跳过版本检查'
```

## Reasoning

**Treating `rc` as an upgrade target is intentional, established by an existing acceptance record.** The verification section of `design/zh/2026-10-02-1-feat-dsh多版本管理脚本.md` states that `latestStableTag` returns `dsh-v0.2.0-rc.2` and `checkUpdate` returns `{newer: true, latest: 'dsh-v0.2.0-rc.2'}`. That was the accepted result, so **the behaviour is unchanged** and only the misstatement was corrected.

**The name `latestStableTag` does not match the behaviour, and was still not renamed.** A rename would desynchronise both the call sites and the wording of the historical record, and the gain from fixing one name is smaller than the surface it touches. More to the point, a rename departs from an established design and belongs to the project owner's decision.

**"Equivalent" is a dangerous word in a comment.** A reader treats "A is equivalent to B" as a premise and derives other cases from it; a single counterexample turns the comment from a shortcut into a trap. Listing what is covered and what is not lets anyone verify it directly.

**User-facing copy carries no internal classification words.** `alpha` is a stage label from the release process. When the user meets it, his situation is "the check ran and reached no conclusion", and the word gives him nothing to decide with; he cannot act on it. Stating the outcome tells him the same thing without requiring him to learn a term.

## Verification

| Call | Result |
|---|---|
| `isAlphaTag('dsh-v0.1.7-alpha.2')` | true |
| `isAlphaTag('dsh-v0.1.7-rc.2')` | false |
| `latestStableTag(['dsh-v0.1.7-rc.2', 'dsh-v0.1.6'])` | `dsh-v0.1.7-rc.2` (matches the historical record) |

| Check | Result |
|---|---|
| Behaviour changed | no |
| `alpha` remaining in user-facing copy | comments only |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
