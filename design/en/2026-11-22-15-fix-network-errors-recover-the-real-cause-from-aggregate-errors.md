# Network errors recover the real cause from aggregate errors too

## Direct cause

The purpose of `describeNetworkError` is to replace undici's uninformative `fetch failed` with the actual reason. It reads `error.cause`, but only one level deep:

```ts
const cause = error instanceof Error ? error.cause : undefined
if (cause instanceof Error && cause.message !== '') return cause.message
```

When a hostname resolves to several addresses (a `localhost` with both `127.0.0.1` and `::1`, or any dual-stack domain), undici wraps each address's failure in an `AggregateError` whose `message` is an **empty string** and whose details live in `errors`.

So `cause.message !== ''` is false, the function falls back to `error.message`, and the user sees exactly the `fetch failed` the comment set out to avoid.

Measured:

| Case | `describeNetworkError` |
|---|---|
| Single cause | `getaddrinfo ENOTFOUND example.com` |
| Both dual-stack addresses unreachable (`AggregateError`) | `fetch failed` |

## Solution

When `cause` is an `AggregateError`, descend into `errors` and take the first child with a message:

```ts
export function describeNetworkError(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined
  const detail = cause instanceof AggregateError
    ? firstMessageOf(cause.errors)
    : undefined
  if (detail !== undefined) return detail
  if (cause instanceof Error && cause.message !== '') return cause.message
  if (error instanceof Error && error.message !== '') return error.message
  return String(error)
}

function firstMessageOf(errors: readonly unknown[]): string | undefined {
  for (const item of errors) {
    if (item instanceof Error && item.message !== '') return item.message
  }
  return undefined
}
```

## Reasoning

**The details of an aggregate error sit one level further down, and "read one level of cause" misses them.** A common wrapping shape is "outer message empty, inner list carries the content", and `AggregateError` is a standard example. The habit of reading one level arises because the single-cause case works perfectly.

**Take the first entry rather than joining all of them.** On dual-stack the two children usually say the same thing (`ECONNREFUSED`, different addresses). Joining turns one line of error into two, and the second adds nothing to "is this the proxy, DNS, or the target site". The first entry already establishes the nature.

**`firstMessageOf` is extracted so the main function keeps its shape of "try in priority order".** Three `if`s and a fallback read as a straight line; a loop of variable length in the middle breaks that.

**An empty `errors` list falls back to the outer layer.** When no child yields a message, `fetch failed` at least says "the network did not work", which beats throwing or returning an empty string.

## Verification

| Case | Before | After |
|---|---|---|
| Both dual-stack addresses unreachable | `fetch failed` | `connect ECONNREFUSED 127.0.0.1:7890` |
| Single cause | `getaddrinfo ENOTFOUND x.com` | same |
| Empty `AggregateError` | `fetch failed` | `fetch failed` |
| No cause | `fetch failed` | `fetch failed` |
| Non-Error value | string form of the value | same |
| `npx tsc --noEmit` | | 0 errors |
| `npx oxlint src` | | 0 warnings, 0 errors |
