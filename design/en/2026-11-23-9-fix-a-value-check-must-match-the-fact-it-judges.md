# A value check must match the fact it judges

## Direct cause

All three checks were narrower than the fact: the check covered only part of it, and the rest fell into the wrong branch.

**1. `terminalRows` does not treat `0` as unreadable.**

```ts
return typeof rows === 'number' ? rows : undefined
```

Its neighbour `terminalColumns` tests `columns > 0`. The consequence for `columns = 0` is obvious, which is why that check exists: `wrappedRows(line, 0)` wraps every character.

The consequence for `rows = 0` is just as concrete, it simply went unnoticed:

| Call site | At `rows = 0` | Has a floor |
|---|---|---|
| `pageSizeOf` (`prompt.ts`) | `Math.max(rows, MIN_PAGE_SIZE)` | yes |
| `viewParams` (`logview.ts`) | `Math.max(rows - CHROME_LINES, 1)` | yes |
| `writeLines` (`terminal.ts`) | `limit = 0`, first line goes to `clipToRows(line, columns, 0)` | **no** |

`clipToRows` has a budget of `columns * 0 = 0`, breaks on the first iteration and returns an empty string. The whole owned region is drawn blank.

**2. The `isAlphaTag` check is "contains lowercase `-alpha`".**

```ts
return versionOfTag(tag).includes('-alpha')
```

But `semver` prerelease identifiers are **case-sensitive**: `0.1.7-ALPHA.2` is a valid version and `semver.prerelease()` parses it as `['ALPHA', 2]`. The same "alpha version" has two spellings; the check recognised one.

**3. `ProxyEnable` only recognised one spelling of "off".**

```ts
enabled = value !== '0x0' && value !== '0'
```

`reg query` emits DWORDs in several forms, and the zero-padded one is what Windows' own settings UI writes:

| Form | Meaning | Before |
|---|---|---|
| `0x0` | off | false |
| `0x00000000` | **off** | **true** |
| `00000000` | **off** | **true** |

So after the user turns the system proxy off, the manager still dials a port that no longer exists.

## Solution

Height and width share one check:

```ts
export function terminalRows(): number | undefined {
  const rows: unknown = process.stdout.rows
  return typeof rows === 'number' && rows > 0 ? rows : undefined
}
```

The alpha check folds to lowercase:

```ts
export function isAlphaTag(tag: string): boolean {
  return versionOfTag(tag).toLowerCase().includes('-alpha')
}
```

The DWORD is read numerically:

```ts
function isNonZeroDword(value: string): boolean {
  const text = value.trim()
  const parsed = text.startsWith('0x') || text.startsWith('0X')
    ? Number.parseInt(text.slice(2), 16)
    : Number.parseInt(text, 10)
  return Number.isFinite(parsed) && parsed !== 0
}
```

## Reasoning

**Two directions of the same value need the same check.** `columns` and `rows` are twins; one got `> 0`, the other did not, which leads readers to assume "height may be zero" was deliberate. That asymmetry is itself a signal, even when both sides currently agree.

**`0` has two meanings that must be told apart: "the measured size really is 0" or "nothing was measured".** A terminal cannot be 0 rows, so `0` can only be the latter, handled exactly like `undefined`. The `??` operator catches only `null`/`undefined` and lets `0` through, so the check must tighten inside the function.

**A string check's case sensitivity should follow the format it judges, not the repository's current state.** The repository's own tags are all lowercase, so nothing breaks today; but `semver` permits uppercase prereleases, folding costs nothing, and a missed match is a quiet error — an extra alpha version treated as an upgrade target.

**Folding introduces no reverse risk.** Neither `rc`/`RC` nor `beta` contains `alpha`; only real alphas match. Eight spellings were measured and all behaved as expected.

**A registry DWORD must be read numerically, never compared as text.** The same value has several textual forms depending on who wrote it. Any literal comparison covers only some of them, and the ones it misses are exactly what the system itself writes.

## Verification

### `terminalRows` / `terminalColumns`

| Value | `terminalRows` | `terminalColumns` |
|---|---|---|
| `undefined` | `undefined` | `undefined` |
| `0` | **`undefined`** (returned `0` before) | `undefined` |
| `24` / `80` | `24` / `80` | `24` / `80` |

### `isAlphaTag`

| Tag | Before | After |
|---|---|---|
| `dsh-v0.1.7-alpha.2` | true | true |
| `dsh-v0.1.7-ALPHA.2` | **false** | **true** |
| `dsh-v0.1.7-Alpha.2` | **false** | **true** |
| `dsh-v0.1.7-alpha` | true | true |
| `dsh-v0.1.7-rc.2` / `-RC.2` | false | false |
| `dsh-v0.1.7` | false | false |
| `dsh-v0.1.7-alphabeta.1` | true | true |

All 8 cases pass.

### `isNonZeroDword`

| Input | Before | After |
|---|---|---|
| `0x0` | false | false |
| `0x1` | true | true |
| `0x00000000` | **true** | **false** |
| `0x00000001` | true | true |
| `00000000` | **true** | **false** |
| `abc` / empty | true | false |

All 8 cases pass.

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
