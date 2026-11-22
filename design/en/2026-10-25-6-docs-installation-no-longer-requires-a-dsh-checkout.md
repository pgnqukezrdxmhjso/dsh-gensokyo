# The installation notes no longer require a dsh checkout

## Direct cause

The user pointed out that the README line "place it at `packages/my/dsh-version-manager/` inside a DeepSeek Harness checkout, install dependencies in this directory" is wrong — this project does not depend on dsh.

## Solution

Three pieces of wording, mirrored in both languages:

| Where | Before | After |
|---|---|---|
| Installation · running from the repository | place it at `packages/my/dsh-version-manager/` inside a DeepSeek Harness checkout | clone it into any directory |
| Installation · running from the repository (added sentence) | none | it works from wherever you put it; no DeepSeek Harness checkout is needed first, because this tool is a standalone project and `pnpm install` installs only this directory's dependencies |
| Usage · running from source | Run from a checkout instead | Run from the cloned repository instead |

The Chinese version carries the same three changes; there the phrase was 「在仓库里改用」, now 「在克隆出来的仓库里改用」.

## Approach

**The line's mistake was turning a development-time placement into a usage prerequisite.** "Place it under `packages/my/`" describes the author's own working arrangement, but it reads as a requirement. Three verified facts say otherwise: `pnpm-workspace.yaml` declares `packages: []`, making this directory its own workspace root so the dsh root's `packages/*/*` never sweeps it in; `dsh-pgnqukezrdxmhjso-base` is listed in `devDependencies` with a version (`^0.2.0`) rather than a path, so it comes from npm; and `pnpm install` only touches this directory. Together those mean it installs anywhere.

**Deleting half the sentence was not enough, so a clarifying sentence was added.** Remove only "under `packages/my/`", and "runs from the repository" stays vague — the reader cannot tell whether a dsh tree has to exist first. Stating outright that no DeepSeek Harness checkout is needed closes the question, and that is precisely where a reader would hesitate.

**Measured rather than assumed.** `package.json`, `src/`, `c/` and friends were copied to `D:\data\dshvm-standalone-probe`, entirely outside dsh. `pnpm install` there installed `dsh-pgnqukezrdxmhjso-base 0.2.0` and exited 0; `pnpm run build` produced `dist/main.mjs` at 195.71 kB; `node dist/main.mjs -r -t __nope__` ran through to "no such instance" and exited 1. All three hold outside dsh, which is what earns the sentence. The directory was deleted after the check.

**"Run from a checkout instead" had to change too, being equally vague.** It follows the global install, and its intent is "run the cloned copy of the sources". But "checkout" here could mean the dsh checkout or this repository; "the cloned repository" removes the ambiguity — hence both languages moved.
