# When reading a fact from the environment, the check must not cover only half of it

## Direct cause

All three read a value too narrowly, or stated a fact too narrowly.

**1. `terminalRows` does not treat `0` as unreadable.**

```ts
return typeof rows === 'number' ? rows : undefined
```

Its neighbour `terminalColumns` does test `columns > 0`:

```ts
return typeof columns === 'number' && columns > 0 ? columns : undefined
```

The consequence for `columns = 0` is obvious, which is why the check exists: `wrappedRows(line, 0)` wraps every character and the row count explodes.

The consequence for `rows = 0` is just as concrete, it simply went unnoticed:

| Call site | Result at `rows = 0` | Has a floor |
|---|---|---|
| `pageSizeOf` in `prompt.ts` | `Math.max(rows, MIN_PAGE_SIZE)` | yes |
| `viewParams` in `logview.ts` | `Math.max(rows - CHROME_LINES, 1)` | yes |
| `writeLines` in `terminal.ts` | `limit = 0`, first line goes to `clipToRows(line, columns, 0)` | **no** |

`clipToRows` has a budget of `columns * 0 = 0`, breaks on the first iteration and returns an empty string. The whole owned region is then drawn blank, exactly the outcome the earlier `clipToRows` fix was meant to prevent.

**2. `readEnvironmentProxy` only recognises lowercase variable names.**

```ts
const url = withScheme(process.env.https_proxy ?? process.env.http_proxy ?? '')
```

`curl`, `wget` and `git` all accept both `HTTPS_PROXY` and `https_proxy`, with uppercase taking precedence. Exporting `HTTPS_PROXY=…` in a shell is a standard practice; recognising only lowercase means not reading it at all.

The path is real: on non-Windows platforms `readRegistryProxy` returns `undefined` immediately, so `resolveSystemProxy` necessarily falls through to `readEnvironmentProxy`, and `package.json` does not restrict `os`.

**3. The timezone comment understated the facts.**

It said "the first two are the standard forms", while measurements show:

| Identifier | Accepts by ICU |
|---|---|
| `Asia/Shanghai` | yes |
| `China Standard Time` | **no** (`new Intl.DateTimeFormat` throws `RangeError`); it is the Windows timezone name |
| `Asia/Chongqing` / `Asia/Harbin` / `PRC` | yes, all resolving to `Asia/Shanghai` |
| `Asia/Urumqi` | yes, UTC+6 |

## Solution

Height and width share one check:

```ts
export function terminalRows(): number | undefined {
  const rows: unknown = process.stdout.rows
  return typeof rows === 'number' && rows > 0 ? rows : undefined
}
```

Environment variables take the first non-empty value from an ordered list, accepting both cases:

```ts
function firstEnvironmentValue(names: readonly string[]): string {
  for (const name of names) {
    const value = process.env[name]
    if (value !== undefined && value.trim() !== '') return value.trim()
  }
  return ''
}

export function readEnvironmentProxy(): { url: string; bypass: string } | undefined {
  const url = withScheme(firstEnvironmentValue(['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy']))
  if (url === '') return undefined
  return { url, bypass: firstEnvironmentValue(['NO_PROXY', 'no_proxy']) }
}
```

The timezone comment is rewritten from the measurements, and explains why `China Standard Time` stays:

```
 * Only `Asia/Shanghai` is the IANA name ICU recognises; the rest are aliases of the same region, also
 * accepted by ICU, all resolving to `Asia/Shanghai`.
 *
 * **`China Standard Time` is different: ICU does not accept it, it is Windows' own timezone name.** It is
 * listed only for the `TZ` path in `currentTimeZone` - a user who sets `TZ` to the name their system UI
 * shows should be treated as being in China.
```

## Reasoning

**Two directions of the same value need the same check.** `columns` and `rows` are twin properties; one got `> 0` and the other did not, which leads readers to assume "height may be zero" was a deliberate design. That asymmetry is itself a defect signal, even when both sides currently agree.

**`0` has two meanings that must be told apart: "the measured size really is 0", or "nothing was read".** A terminal cannot be 0 rows, so `0` can only be the latter, and it should be handled exactly like `undefined`. The `??` operator only catches `null`/`undefined` and lets `0` through, so the check has to be tightened inside the function.

**Accepting both spellings aligns with the established convention in this domain.** Not honouring `HTTPS_PROXY` is not "supporting one fewer form"; it means the user configured a proxy the standard way and the program silently bypasses it. That failure produces no error and no message, only slowness.

**"Uppercase wins" only means something on Unix-like systems, and the comment has to say so.** On Windows `process.env` is case-insensitive: `HTTPS_PROXY` and `https_proxy` are the same key (measured: after setting both, `Object.keys` contains only the lowercase one, with the later value). Without that note, a reader who tests on Windows will find uppercase has no effect and conclude the code is wrong.

**The timezone comment must match ICU's actual behaviour, or it misleads the next maintainer.** The phrase "standard forms" implies ICU accepts all six; in fact only the first is an IANA name. Describing `China Standard Time` separately as "serves only the `TZ` pass-through path" is what explains why it differs from the other five.

## Verification

### `terminalRows` and `terminalColumns`

| Value | `terminalRows` | `terminalColumns` |
|---|---|---|
| `undefined` | `undefined` | `undefined` |
| `0` | **`undefined`** (returned `0` before) | `undefined` |
| `24` / `80` | `24` / `80` | `24` / `80` |

### `readEnvironmentProxy`

| Case | Result |
|---|---|
| Only `HTTPS_PROXY` | read |
| Only `https_proxy` | read |
| Only `HTTP_PROXY` / `http_proxy` | read |
| Neither | `undefined` |
| `NO_PROXY` / `no_proxy` | bypass passed through |
| Value with surrounding spaces | trimmed |

### Timezone identifiers

| Identifier | ICU accepts | In `CHINA_TIME_ZONES` |
|---|---|---|
| `Asia/Shanghai` | yes | yes |
| `China Standard Time` | no | yes (for the `TZ` path only) |
| `Asia/Chongqing` / `Asia/Harbin` / `PRC` | yes | yes |
| `Asia/Urumqi` | yes | yes |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
