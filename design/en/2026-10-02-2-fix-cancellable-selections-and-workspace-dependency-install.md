# 2026-10-02-2-fix-cancellable-selections-and-workspace-dependency-install

## Direct cause

Two things: none of the script's seven interaction points could be cancelled or backed out of, so a misclick meant retyping "type a valid number" until a valid one came up, with no way to abandon the current operation; and the dependency install did not match what the user wanted — I decided on `pnpm install --ignore-workspace` on my own, while the user asked for an ordinary workspace install.

## Solution

`askIndex` accepts `q` and `0` and returns undefined, `askConfirm` accepts `q` and returns undefined, and each of the four features checks for undefined, prints "cancelled", and returns straight to the main menu instead of going through the "press Enter to return" step. Dependencies now use an ordinary `pnpm install`; base's own `node_modules` and `pnpm-lock.yaml` are deleted so the lock belongs to the dsh repository root.

## Reasoning

**`askIndex` treats `0` as cancellation too.** Both `q` and a number come readily to mind in a menu, and recognising only one leaves the other half of users trial-and-erroring; both are easy keys, so accepting both costs nothing to implement. `0` also reads as "none" by convention, so mapping it to cancel matches intuition.

**`askConfirm` recognises `q` but not `0`.** Both answers to a confirmation, `y` and `n`, are letters, so a user pressing 0 most likely means cancel rather than no — though treating 0 as n would not be wrong. Only `q` is recognised here to keep "skip this step" distinct from "answer no": in feature 2's build confirmation, n means "do not build, but the clone is finished", while q means "cancel the current selection".

**Cancelling returns immediately instead of waiting for Enter.** The normal path ends with "press Enter to return to the menu", so making cancellation go through that layer too would have the user press Enter again with nothing having happened, which reads as a hang. Returning to the menu at once is more direct feedback.

**`q` and `0` at the main menu mean exit rather than cancel.** The menu is the top level of the script, so "return to the previous level" has no meaning there. Letting `q` return undefined and continuing the loop would leave the user discovering that `q` does nothing at the main menu — that is genuinely having no way out. So the main menu treats undefined as equivalent to the exit item, and the menu text says "or press q", making the behaviour visible.

**Feature 1's "list the earlier tags too" question can also be cancelled.** Its question comes before the number selection, so a user changing their mind there previously had to answer n and then cancel at the next step; giving it cancellation lets them back out at any step rather than only at the number prompt.

**Cancelling does not refresh the tag list.** The list is fetched once before the menu and shared by all four features. Cancelling changes none of the fetched data and there is no reason to refetch; only restarting the script fetches again, which matches the expectation of "fetch once, use many times".

**Dependencies use an ordinary install.** The user explicitly said ignoring the workspace is not needed. base sits under `packages/my/` in the dsh repository, which falls under `packages/*/*` in `pnpm-workspace.yaml`, so an ordinary install means "install across the dsh repository's workspace": the dependency is recorded in the repository root `pnpm-lock.yaml` and base no longer holds its own lock or `node_modules`. Measured: the install succeeded (`semver 7.8.5`), `packages/my/dsh-pgnqukezrdxmhjso-base` is registered in the root lock, and the dsh repository root `node_modules` is intact at 40 entries, unchanged.

## Verification

- oxlint: 6 files, 0 warnings, 0 errors.
- Syntax check: `node --check` passes for all six files.
- Cancel branch coverage (reading `main.ts` branch by branch): feature 1's expand confirmation (`showAll === undefined`), feature 1's number, feature 2's number, feature 2's build confirmation, feature 3's number, feature 4's number, and the main menu (`chosen === undefined || chosen === exitChoice`) — 7 places in total, all handling undefined.
- Dependency install: `pnpm install` (without `--ignore-workspace`) succeeded with `+ semver 7.8.5`; `import('semver')` resolves under base and validates version numbers correctly; base's `pnpm-lock.yaml` is gone and a `packages/my/dsh-pgnqukezrdxmhjso-base` entry appears in the root lock; the dsh repository root `node_modules` entry count is unchanged.
- Logic regression: `checkUpdate` still returns `{newer: true, latest: 'dsh-v0.2.0-rc.2', current: '0.1.7-rc.2'}`.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): `askIndex` cancels on q and 0, `askConfirm` cancels on q
- [src/main.ts](../../src/main.ts): the four features and the main menu handle cancellation; the menu states that q exits
