# Fix a comment that pointed at a file which does not exist

## Direct cause

The file header of `versions.ts` said:

```ts
* {@link Environment}. The pure functions doing only string and semver arithmetic live in `base/semver.ts`.
```

But `base/` actually contains 8 files:

```
credentials.ts  fetch.ts  github.ts  port.ts
proxy.ts  region.ts  runner.ts  terminal.ts
```

`semver.ts` lives at `src/semver.ts`, not under `base/`.

## Solution

Drop the `base/` prefix from the path:

```ts
* {@link Environment}. The pure functions doing only string and semver arithmetic live in `semver.ts`.
```

## Reasoning

**A path in a comment is a signpost; pointing wrong is worse than not pointing.** A reader who wants the semver code would look under `src/base/` and find nothing. The split between `src/` and `src/base/` is itself a layering convention in this project (`base/` holds general code that can be lifted out wholesale), so the wrong path also misstates that convention.

**Only this line changed; no other comments were reshuffled.** This was the only incorrect path in the file. The other three `base/xxx.ts` references were checked and all exist:

| Location | Reference | Exists |
|---|---|---|
| `controllers.ts:402` | `base/fetch.ts` | yes |
| `terminal.ts:11` | `base/terminal.ts` | yes |
| `upstream.ts:10` | `base/github.ts` | yes |

## Verification

| Check | Result |
|---|---|
| Files under `src/base/` | 8, no `semver.ts` |
| Does `src/semver.ts` exist | yes |
| Occurrences of `base/semver` across the project (after fix) | 0 |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
