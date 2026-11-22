# A profile manifest's dsh.profile is validated layer by layer

## Direct cause

`readManifest` normalises what it reads and then writes it back, so every spread point in it must already be known to be an object. The `dsh` layer had that check; the layer beneath it did not:

```ts
const dsh = typeof rawDsh === 'object' && rawDsh !== null && !Array.isArray(rawDsh)
  ? rawDsh as { profile?: { bundles?: unknown } }
  : undefined
```

The `as` assertion makes `dsh.profile` count as an object while its content can be anything. Normalisation then spreads it as `{ ...dsh?.profile, bundles }`, and spreading a non-object behaves like this:

| Value of `dsh.profile` | Spread result |
|---|---|
| `'abc'` | `{"0":"a","1":"b","2":"c"}` |
| `['a','b']` | `{"0":"a","1":"b"}` |
| `null` / `42` / `true` | `{}` |

The first two write those three junk keys back into the user's `package.json`.

## Solution

Validate `profile` as an unknown value as well, then hand it to the rest of the code:

```ts
const rawProfile = dsh?.profile
const profile = typeof rawProfile === 'object' && rawProfile !== null && !Array.isArray(rawProfile)
  ? rawProfile as { bundles?: unknown }
  : undefined
```

`rawBundles` and the return value both read from `profile` afterwards.

## Reasoning

**An `as` assertion answers for the declaration, not for the runtime.** The type `dsh: { profile?: { bundles?: unknown } }` exists for this file's own code; it does not verify that the JSON on disk actually looks that way. Any layer declared through `as` without a real check makes spreading beneath it unsafe.

**Each nesting layer needs its own check; an outer layer being valid says nothing about an inner one.** Only `dsh` was checked, so `dsh.profile` was missed. This is the usual failure mode of nested structures: fixing one layer invites the assumption that the whole chain is now safe.

**The check repeats the three-part shape used for `dsh`.** `typeof === 'object'`, `!== null`, and `!Array.isArray` are all required: `typeof null` is also `object`, and an array is an object but cannot serve as a key-value container. The `.filter` style used for arrays does not apply here, because the intent is to discard a non-object wholesale rather than to drop some of its items.

**The point of normalisation is safe writing, not pretty reading.** These checks are not about displaying data more nicely; `setEnabled` writes the normalised result straight back to disk. Anything let through at this step gets persisted.

## Verification

| Value of `dsh` | Normalised `dsh` |
|---|---|
| `{ profile: 'abc' }` | `{ profile: { bundles: [] } }` |
| `{ profile: ['a','b'] }` | `{ profile: { bundles: [] } }` |
| `{ profile: null }` | `{ profile: { bundles: [] } }` |
| `{ profile: { bundles: ['x','y'] } }` | `{ profile: { bundles: ['x','y'] } }` |
| `'str'` | `{ profile: { bundles: [] } }` |
| `{ profile: { bundles: [1,'ok',null] } }` | `{ profile: { bundles: ['ok'] } }` |

| Check | Result |
|---|---|
| String spread into index keys | no longer happens |
| Array spread into index keys | no longer happens |
| Valid configuration preserved | yes |
| Non-string bundle names filtered out | yes |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
