# The startup check can repair an instance with no profiles, and the proxy flag is read as a number

## Direct cause

Both functions silently did nothing for particular inputs.

**1. `repairSpace` could not repair the desktop default on an instance with zero profiles.**

```ts
if (next.desktop.isDefault && !this.desktopTargetUsable(next)) {
  next = this.spaceStore.handDefaultBack({ ...next, desktop: { ...next.desktop, isDefault: false } })
}
```

And `handDefaultBack` **returns the original object** when there is no profile to take the default:

```ts
const target = preferred ?? this.defaultProfileName(config)
if (target === undefined) return config   // same reference
```

So `next === config` reads as "nothing changed" (`return next === config ? undefined : next`) and the write is skipped.

The path is reachable:

| Step | User action | Result |
|---|---|---|
| 1 | create an instance | ships with the `web` profile |
| 2 | unset `web` as default | `profiles.web.isDefault = false` |
| 3 | delete `web` | `profiles = {}` |
| 4 | "set as default launch" in the desktop menu | `desktop.isDefault = true` |
| 5 | disable the desktop app | `handDefaultBack` has no target |

What remains is an instance whose desktop app is disabled but still the default launch target, so `-r` fails every time.

**2. `ProxyEnable` only recognised `0x0`, reading `0x00000000` as enabled.**

```ts
enabled = value !== '0x0' && value !== '0'
```

`reg query` emits DWORDs in several textual forms:

| Form | Meaning | Before |
|---|---|---|
| `0x0` | off | false |
| `0x00000000` | **off** | **true** |
| `00000000` | **off** | **true** |

The zero-padded form is what Windows' own settings UI writes. The consequence: after the user turns the system proxy off, the manager still dials a proxy port that no longer exists and every request fails.

## Solution

Clear `desktop.isDefault` even when there is no profile to hand it to:

```ts
const handed = this.spaceStore.handDefaultBack({ ...next, desktop: { ...next.desktop, isDefault: false } })
next = handed.desktop.isDefault
  ? { ...handed, desktop: { ...handed.desktop, isDefault: false } }
  : handed
```

Read `ProxyEnable` as a number:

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

**"Return the original object to mean nothing changed" requires every callee to honour it, but each callee has its own meaning.** `handDefaultBack`'s job is "hand the default back to some profile"; with no profile it has nothing to do and returns its input unchanged — entirely reasonable in its own terms. The caller uses reference equality as its "did anything change" test, and the two meanings collide. The fix removes the caller's dependence on that reference: it knows that in this case at least one flag must be cleared.

**The check's product is a more correct configuration, so "nowhere to hand it back" must still make progress.** Leaving `desktop.isDefault = true` violates exactly the invariant being checked — the default target must be usable. With no profile to take over, the correct outcome is "this instance has no default target", not "keep an unusable default target".

**`return next === config ? undefined : next` itself is fine; the problem is upstream.** Reference comparison is this file's only means of deciding whether to write, and it relies on every change producing a new object. Preserving that convention and fixing the upstream is simpler than replacing it with a field-by-field comparison.

**A registry DWORD must be read numerically, never compared as text.** The same value has several textual forms (`0x0`, `0x00000000`, `00000000`) depending on who wrote it. Any literal comparison covers only some of them.

## Verification

| Case | Changed | `desktop.isDefault` |
|---|---|---|
| Profiles present, desktop disabled | true | false |
| Zero profiles, desktop disabled | true (was false) | false |
| Zero profiles, version has no desktop app | true (was false) | false |
| Everything valid | false | true (untouched) |

| `ProxyEnable` | Before | After |
|---|---|---|
| `0x0` | false | false |
| `0x1` | true | true |
| `0x00000000` | **true** | **false** |
| `0x00000001` | true | true |
| `00000000` | **true** | **false** |
| `abc` / empty | true | false |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
