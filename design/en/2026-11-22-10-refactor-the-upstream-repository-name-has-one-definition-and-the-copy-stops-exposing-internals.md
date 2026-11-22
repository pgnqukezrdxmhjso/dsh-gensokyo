# The upstream repository name has one definition and the copy stops exposing internals

## Direct cause

Both are the same kind of problem: one piece of knowledge written twice, so a change can miss one copy.

**The repository name was written twice.** `upstream.ts` held `deepseek-ai/deepseek-harness` (for the GitHub REST API) and `local.ts` held the full `https://github.com/deepseek-ai/deepseek-harness.git` (for git clone). Neither referred to the other.

If the repository were ever renamed and one copy missed, the result would be "the REST API queries repository A while git clone fetches repository B" — and nothing would error, it would simply make the fetched tags and the cloned content disagree.

**User-facing copy exposed internal details.** Sampling found these:

| Original | Problem |
|---|---|
| `this version lacks apps/desktop` | a directory path shown to the user |
| `no built versions under versions` | the directory name leaked |
| `does not support --from-default-profile` | an internal flag name leaked |
| `no readable package.json in the profile directory` | a file name leaked |
| `reinstall this tool, or run pnpm build:exe in this package` | asks the user to run a build command |
| `rename failed: directory already renamed to xxx, fix it by hand` | pushes an internal inconsistency onto the user |

## Solution

`upstream.ts` exports `REPO`, and `local.ts` builds its address from it:

```ts
export const REPO = 'deepseek-ai/deepseek-harness'
const UPSTREAM_REPO = `https://github.com/${REPO}.git`
```

Each line of copy became something the user can act on:

| Before | After |
|---|---|
| `this version lacks apps/desktop` | `use a dsh version that ships the desktop app` |
| `no built versions under versions` | `no built dsh version` |
| `does not support --from-default-profile` | `this version is too old to create a profile` |
| `no readable package.json in the profile directory` | `the profile's configuration cannot be read` |
| `or run pnpm build:exe in this package` | `the release is incomplete, reinstall this manager` |
| `directory already renamed to xxx, fix it by hand` | `the configuration could not be written, the directory is unchanged` |

## Reasoning

**The repository name falls under "two places that must always agree", and that kind of knowledge may exist only once.** The test is not "is there duplicated code" but "does changing one and missing the other produce an inconsistency". Two string literals carry no type relationship, so the compiler cannot help; the duplication has to be removed structurally.

**The test for copy is whether the user can act on it.** `apps/desktop`, `--from-default-profile`, and `package.json` are developer-facing words that give the user nothing to do and instead suggest he is expected to understand them. "The version is too old" and "the configuration cannot be read" tell him what he hit and what he can do.

**"Fix it by hand" is the worst of the set.** It assumes the user already understands the internal fact that the directory name and the config key are two separate pieces of data; without that, "fix" points at nothing. Since the fact should not be exposed at all, the user should not be asked to repair it.

**Copy whose purpose is to say where something lives keeps its path.** Lines such as `user data: <path>`, `failed to read the configuration of instance X: <path>`, and `location <path>` stay unchanged: they tell the user where things are, which is information rather than an instruction to act.

## Verification

| Check | Result |
|---|---|
| Places mentioning `deepseek-harness` | one definition in `upstream.ts`, the rest are comments |
| `apps/desktop` in copy | 0 |
| `pnpm build:exe` in copy | 0 |
| `--from-default-profile` in copy | 0 |
| "fix by hand" style copy | 0 |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
