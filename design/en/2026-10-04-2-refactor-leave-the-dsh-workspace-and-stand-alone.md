# 2026-10-04-2-refactor-leave-the-dsh-workspace-and-stand-alone

## Direct cause

The user asked for the manager's dependencies to leave the dsh workspace so that it becomes a project that can run on its own.

## Solution

Add a `pnpm-workspace.yaml` in the manager directory declaring that this directory is not a member of the dsh workspace (`packages: []`). From then on a `pnpm install` run in this directory installs only this directory's dependencies and writes only this directory's `pnpm-lock.yaml`, independently of the dsh checkout root.

## Reasoning

- The goal is for this repository to stop being parasitic: its own lockfile and `node_modules` should decide what gets installed and at which version. It stays under `packages/my/`, because managing the versions under `versions/` requires it to be there; `verify` stays too, depending on the sibling base repository, as a gate for plugin developers that a plain user does not need.
- The problem is the root's member list. The root `pnpm-workspace.yaml`'s `packages/*/*` glob also matches this directory, so pnpm treats it as a workspace member: dependencies go to the dsh checkout root and are managed by the root lockfile, leaving this directory's `node_modules` full of symlinks pointing at the root's `.pnpm`. Away from dsh, it cannot be installed or run.
- The rule that "the nearest `pnpm-workspace.yaml` is the workspace root" solves it. An empty member list here makes pnpm treat this directory as its own root. That fits the intent better than telling pnpm to ignore the workspace: declaring "this is an independent root" states what this directory is, whereas `ignore-workspace` states that the configuration outside is to be disregarded, which is a workaround.
- That declaration reaches only as far as commands started inside this directory. A `pnpm install` started at the dsh root still scans by the root's member list and does register this directory in the root lockfile — membership is decided by the root and a subdirectory cannot change it. So "this directory installs and runs on its own" and "the root lockfile still lists this directory" hold at the same time; they do not contradict each other.
- Whether it is genuinely independent is judged from the **absolute path** `require.resolve` returns, not from the relative link target inside `node_modules`. A relative link such as `…\.pnpm\semver@7.8.5\…` is written identically under this directory and under the dsh root, so it cannot tell you where the package actually lives — a point that was read the wrong way once during the investigation. Likewise, running `pnpm ls -r` from the root does list this directory, but that only scans directories by glob and says nothing about where dependencies are installed, so it is no evidence of having stayed a member.
- The judgement itself: `tsx` resolves under `packages/my/dsh-version-manager/node_modules/.pnpm/tsx@…/…` (this directory installs 4.23.15, while the root's copy is 4.22.4).
- The migration left traces in the dsh checkout root: the root `package.json` had gained a line for `@types/semver` (from an earlier `pnpm add -w` used to bring in a type declaration for base, where pnpm also re-sorted the whole `devDependencies` alphabetically), which in turn produced 600-odd lines of change in the root `pnpm-lock.yaml` including a workspace entry pointing at this directory. The `package.json` was restored; the root lockfile keeps the version listing the projects under `packages/my/`, because that reflects the state in which those projects have been installed in this checkout, and restoring it would go back to a state where they are not registered at all.

## Verification

- Standalone install: after `pnpm install` in this directory, `require.resolve('tsx/package.json')` returns an absolute path under this directory, and this directory has its own `pnpm-lock.yaml` (649 lines) and `node_modules/.pnpm`.
- Isolation comparison, with one shared starting point (delete every `node_modules` under `packages/my/`, restore the root lockfile, then install one project at a time, restoring the root lockfile before each):

  | Project | `pnpm-workspace.yaml` | Root lockfile | Own `.pnpm` |
  | --- | --- | --- | --- |
  | dsh-pgnqukezrdxmhjso-base | no | changed | no |
  | **dsh-version-manager** | **yes** | **unchanged** | **yes** |
  | dsh-ui-fortifier | no | changed | no |
  | dsh-prompt-file-injector | no | changed | no |
  | dsh-llm-codebuddy-power | no | changed | no |

  The dividing line is exactly that file: only this directory leaves the root lockfile alone when installing itself, and only this directory has its own `.pnpm`.
- The two asymmetric halves (with this directory having no `node_modules`): running `pnpm install` here does not touch the root lockfile, while running `pnpm install` at the dsh root does register this directory in it. The first shows the declaration works for itself; the second shows it cannot govern a scan started at the root.
- Control experiment (to identify which file does the work): deleting `pnpm-workspace.yaml` as well sends `tsx` back to `versions/current/node_modules/.pnpm/tsx@4.22.4/…` (the root-hoisted version), that is, back to being parasitic.
- Type checking 0 errors; oxlint reports 0 warnings and 0 errors across 8 files under 90 rules; `pnpm verify` passes 11/11; `pnpm versions` runs normally.

## Files involved

- [pnpm-workspace.yaml](../../pnpm-workspace.yaml): new, declaring this directory is not a dsh workspace member
- [pnpm-lock.yaml](../../pnpm-lock.yaml): new, this repository's own pinned dependency versions
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the installation and secondary-development notes now install in this directory
- Project state docs (one Chinese, one English): the overview records the standalone-project fact
