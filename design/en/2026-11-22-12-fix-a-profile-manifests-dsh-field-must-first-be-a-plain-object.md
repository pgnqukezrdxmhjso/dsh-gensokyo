# A profile manifest's dsh field must first be a plain object

## Direct cause

`readManifest` normalises what it reads and writes it back, and it asserted `manifest.dsh` outright:

```ts
const dsh = manifest.dsh as { profile?: { bundles?: unknown } } | undefined
```

A type assertion answers for the declaration, not for what the JSON on disk actually holds. The return value then spreads it:

```ts
return { ...manifest, dependencies, dsh: { ...dsh, profile: { ...dsh?.profile, bundles } } }
```

Spreading a non-object behaves like this: a string spreads by index, numbers and booleans spread to nothing.

| Value of `dsh` | Result of `{ ...dsh }` |
|---|---|
| `'abc'` | `{"0":"a","1":"b","2":"c"}` |
| `['x','y']` | `{"0":"x","1":"y"}` |
| `42` / `true` / `null` | `{}` |

The first two write those three junk keys into the user's `package.json`. The trigger is specific: enabling or disabling a plugin in the plugin manager makes `setEnabled` write the normalised result back wholesale.

## Solution

A type guard before the assertion:

```ts
const rawDsh = manifest.dsh
const dsh = typeof rawDsh === 'object' && rawDsh !== null && !Array.isArray(rawDsh)
  ? rawDsh as { profile?: unknown }
  : undefined
```

Numbers, booleans, and `null` spread to an empty object anyway, but normalising them too keeps the later code from having to separate "not an object" from "an object with no profile".

## Reasoning

**This file is read in order to be written back, so every field is untrusted input.** If it were only read for display, a wrong assertion would at worst look ugly. But `setEnabled` writes the normalised result straight back to disk, so anything let through at this step is persisted and the user's hand-written content is permanently damaged.

**The guard uses three parts, and none can be dropped.** `typeof === 'object'` rejects strings and numbers; `!== null` stands alone because `typeof null` is also `'object'`; `!Array.isArray` rejects arrays, which are objects but cannot serve as key-value containers and spread into numeric indices.

**The assertion stays, after the guard, rather than being removed.** By then the value is narrowed to a plain object, so asserting a specific structure is safe: it tells the compiler what shape to read, while runtime safety is the guard's job. Removing it would degrade into a chain of `as Record<string, unknown>` reads that is harder to read.

**This data has two layers of the same problem, and this change fixes only the outer one.** The check for `dsh.profile` came in a separate round; both are instances of the same defect.

## Verification

| Value of `manifest.dsh` | Normalised `dsh` |
|---|---|
| `'abc'` | `{ profile: { bundles: [] } }` |
| `['x','y']` | `{ profile: { bundles: [] } }` |
| `42` | `{ profile: { bundles: [] } }` |
| `null` | `{ profile: { bundles: [] } }` |
| absent | `{ profile: { bundles: [] } }` |
| `{ profile: { bundles: ['a'] } }` | preserved |

| Check | Result |
|---|---|
| String spread into index keys | no longer happens |
| Array spread into index keys | no longer happens |
| The user's other fields | preserved by `...manifest` |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
