# Unify the checks across three state files, and drop an unused return value and a misplaced field

## Direct cause

All three mismatched the form against its purpose.

**1. The manifest checks in `state.ts` and `profiles.ts` omit one condition their sibling sites have.**

| Location | Check |
|---|---|
| `state.ts:59` | `parsed === null \|\| typeof parsed !== 'object'` |
| `desktop-state.ts:59` | same **+ `\|\| Array.isArray(parsed)`** |
| `profiles.ts:70` (`isLaunchable`) | `parsed === null \|\| typeof parsed !== 'object'` |
| `profiles.ts:247` (`syncManifestName`) | same **+ `\|\| Array.isArray(parsed)`** |

Measurements confirm these sites **do not misbehave**: an array goes through the later field checks, all of which fail, and the result equals `{}`.

```
[]                -> {}
['a','b']         -> {}
{ lastCheckDate } -> {"lastCheckDate":"2026-11-22"}
null              -> {}
```

Without that condition, a reader must follow every later field check to conclude that an array also counts as unusable. With it, the conclusion is available on the spot.

**2. `pruneStale` returns a number nobody uses.**

```ts
async pruneStale(): Promise<number> { ... return removed }
```

Its only caller is the startup check:

```ts
await this.desktopState.pruneStale()
```

The return value is discarded. The design record `2026-11-11-5` says "returns the number of removed entries", but neither it nor the README says who would display that number.

**3. The `cache` field sits between two methods.**

```
32| export class DesktopStateStore extends ... {
33|   private readonly env = ...
34|   private readonly desktop = ...
35|
36|   private statePath(): string { ... }       <- method
...
78|   private cache: State | undefined          <- field, between readState and writeState
```

Fields belong at the top of the class body; between methods a reader assumes it belongs to the next one.

## Solution

All three sites adopt the check that includes `Array.isArray`:

```ts
if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
```

`pruneStale` becomes `Promise<void>`, with the reason recorded in the comment:

```ts
/**
 * Returns no count: the only caller is the startup check, which has nowhere to put such a number -
 * reporting it would need the log view, while the check runs before any view exists, and how many
 * entries were cleaned is "the file got tidier", not something the user needs to know.
 */
async pruneStale(): Promise<void> {
```

`cache` moves to the top of the class body, alongside the other two fields.

## Reasoning

**One check should have one form, even when two forms give the same result.** Here the equal result depends on "the later field checks happen to all fail", an indirect inference: if someone later adds `for (const entry of parsed)` to `readState` in `state.ts`, an array becomes an iterable that expands, and the missing condition would let that change happen silently. An explicit check pins the conclusion at the entry point.

**A return value is a promise; if nobody redeems it, withdraw it.** `Promise<number>` implies "how many were cleaned" is meaningful and might drive a decision, while in fact it is never read. With `void`, the method's job is only "make the file clean".

**The layout of fields and methods is itself a declaration.** A field between three methods leads readers scanning to `cache` to assume it belongs to the `readState` group. Moving it costs one edit and saves every new reader one confusion.

## Incidental note

While moving `cache` I first made an edit that added the new position without removing the old one, producing three identically named fields:

```
src/desktop-state.ts(81,11): error TS2300: Duplicate identifier 'cache'.
```

Two further edits were needed to settle it. That was my operational mistake; the final state has exactly one `cache` (at `L37`).

## Verification

| Case | Result |
|---|---|
| `state.json` is `[]` | treated as empty state, same as before |
| `state.json` is a normal object | read normally |
| `desktop.json` is `[]` | treated as no records |
| profile manifest is `[]` | judged not launchable, matching the sibling site |
| `pruneStale` caller | no return value to discard, signature matches |
| `cache` field | exactly one, at `L37`, at the top of the class body |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
