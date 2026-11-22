# Two entries that can never take effect are removed from the reserved-name table, and the alpha check becomes case-insensitive

## Direct cause

Both mismatched the rule against what it actually needs to catch.

**1. `CONIN$` and `CONOUT$` are already rejected at the allowlist layer.**

```ts
const VALID_NAME = /^[A-Za-z0-9_-]+$/

export function isValidName(name: string): boolean {
  if (!VALID_NAME.test(name)) return false
  return !RESERVED_DEVICE_NAMES.includes(name.toUpperCase())
}
```

The allowlist runs first, the reserved-name table second. Since `$` is not in `[A-Za-z0-9_-]`, `CONIN$` and `CONOUT$` return `false` before the second line is reached. Measured:

| Name | Passes allowlist | Final result | Stopped by |
|---|---|---|---|
| `CONIN$` | false | false | allowlist |
| `CONOUT$` | false | false | allowlist |
| `CON` | true | false | reserved-name table |
| `COM1` | true | false | reserved-name table |

Those two entries in the table can never take effect.

**2. `isAlphaTag` is case-sensitive while the format it judges is not.**

```ts
return versionOfTag(tag).includes('-alpha')
```

`semver` prerelease identifiers are **case-sensitive**: `0.1.7-ALPHA.2` is a valid version and `semver.prerelease()` parses it as `['ALPHA', 2]`. So the same "alpha version" has two spellings, and this check only recognised the lowercase one.

## Solution

Remove those two entries and record the reason in the comment:

```ts
/**
 * **`CONIN$` and `CONOUT$` are not listed here.** Windows reserves them too, but they contain `$`, and
 * {@link VALID_NAME} has no `$` in its allowlist — such names are rejected before reaching this table,
 * and listing them here would lead readers to believe `$` is an allowed character.
 * Upper forms such as `COM¹` are the same: `¹` is not in the allowlist, so listing 1-9 suffices.
 */
const RESERVED_DEVICE_NAMES: readonly string[] = [
  'CON', 'PRN', 'AUX', 'NUL',
  ...Array.from({ length: 9 }, (_unused, index) => `COM${String(index + 1)}`),
  ...Array.from({ length: 9 }, (_unused, index) => `LPT${String(index + 1)}`),
]
```

The alpha check folds to lowercase first:

```ts
export function isAlphaTag(tag: string): boolean {
  return versionOfTag(tag).toLowerCase().includes('-alpha')
}
```

## Reasoning

**The reserved-name table's job is the names the allowlist admits but the system still forbids; anything beyond that is out of place.** `CON` and `COM1` are all alphanumerics, the allowlist admits them, and only this table can stop them. `CONIN$` is a different case: it cannot even pass the allowlist. Mixing the two kinds in one table makes readers believe `$` is an allowed character, and they will then get it wrong elsewhere, for example in user-facing copy that lists the allowed characters.

**The comment must say why the entries are absent, not merely that they are.** Deleting two entries alone makes it likely the next reader adds them back. Stating that the allowlist already excludes `$` is what marks where the boundary lies.

**On case, the check should follow the specification, not the repository's current state.** The repository's own tags are all lowercase, so nothing breaks today; but `semver` permits uppercase prereleases, and directory names under `versions/` may come from elsewhere. Folding to lowercase costs nothing, while a missed match is a quiet error: an extra alpha version is treated as an upgrade target.

**Folding to lowercase introduces no reverse risk.** Neither `rc`/`RC` nor `beta` contains `alpha`; only real alphas match. Eight spellings were measured and all behaved as expected.

## Verification

### `isValidName`

| Name | Before | After |
|---|---|---|
| `web` / `dsh` / `my-profile` / `a_b` | true | true |
| `CON` / `con` / `NUL` / `COM1` / `LPT9` | false | false |
| `CONIN$` / `CONOUT$` | false (allowlist) | false (allowlist, unchanged) |
| empty / `.` / `..` / `a/b` / `a b` | false | false |

All 16 cases pass.

### `isAlphaTag`

| Tag | Before | After |
|---|---|---|
| `dsh-v0.1.7-alpha.2` | true | true |
| `dsh-v0.1.7-ALPHA.2` | **false** | **true** |
| `dsh-v0.1.7-Alpha.2` | **false** | **true** |
| `dsh-v0.1.7-alpha` | true | true |
| `dsh-v0.1.7-rc.2` | false | false |
| `dsh-v0.1.7-RC.2` | false | false |
| `dsh-v0.1.7` | false | false |
| `dsh-v0.1.7-alphabeta.1` | true | true |

All 8 cases pass.

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
