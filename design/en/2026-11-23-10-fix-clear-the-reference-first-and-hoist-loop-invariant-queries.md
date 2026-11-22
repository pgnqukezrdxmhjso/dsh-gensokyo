# Clear the reference before building the replacement, and compute loop-invariant expensive queries once

## Direct cause

Both were wrong in ordering or placement, so the same value ended up misused.

**1. `agentFor` is ordered "close the old one, build the new one, record the new one".**

```ts
void current?.agent.close()              // the old agent is now closed
const agent = new ProxyAgent(proxyUrl)   // this line can throw
current = { agent, url: proxyUrl }        // so this line never runs
```

And `new ProxyAgent` throws on invalid addresses (measured: four spellings throwing `TypeError: Invalid URL` and `InvalidArgumentError`). That leaves a complete failure chain:

| Step | Action | `current` state |
|---|---|---|
| 1 | User sets valid proxy A | `{agentA, A}` |
| 2 | Switches to invalid proxy B | **`agentA` has been closed**, but `current` is still `{agentA, A}` |
| 3 | The caller swallows the error (the `catch` in `plugins.ts` does this) | - |
| 4 | Switches back to A | `agentFor` sees `current.url === A` and **returns the closed agentA** |
| 5 | Request | throws `TypeError: The client is destroyed` |

What the user observes is "the proxy just will not work", and switching back does not recover it.

**2. `githubVersion` re-reads the proxy settings on every iteration of the upgrade loop.**

```ts
const prefix = await this.stateStore.githubProxy(...)
const proxy = (await this.stateStore.followSystemProxy(...)) ? (resolveSystemProxy()?.url ?? '') : ''
```

These three calls run inside the `for (const entry of plugins)` loop of "upgrade all plugins", and `resolveSystemProxy()` starts a `reg query` child process on Windows. Measured: **57 ms** per call.

| Plugin count | Before | After |
|---|---|---|
| 20 github sources | 20 × 57 = **1140 ms** | 1 × 57 = **57 ms** |

And these three values do not change during one upgrade round.

## Solution

Clear the reference first, then construct:

```ts
const previous = current
current = undefined
void previous?.agent.close()
const agent = new ProxyAgent(proxyUrl)
current = { agent, url: proxyUrl }
```

The caller computes the proxy settings once, outside the loop:

```ts
async readProxySettings(): Promise<ProxySettings> {
  const china = isChinaTimeZone()
  const githubProxy = await this.stateStore.githubProxy(china ? githubProxyDefault() : '')
  const follow = await this.stateStore.followSystemProxy(china)
  return { githubProxy, systemProxy: follow ? (resolveSystemProxy()?.url ?? '') : '' }
}
```

How the four call sites are handled:

| Location | Handling |
|---|---|
| Single upgrade | one inline call |
| Upgrade-all main loop | **once outside, reused inside** |
| Prerelease re-check | reuses the main loop's value |
| Prerelease round | **re-reads**, because a user prompt sits in between and the user may have changed settings |

## Reasoning

**"Destroy, then acquire" is only safe when acquisition cannot fail.** Here it can, and after the failure what remains is "the reference is there, the resource is released". Clearing the reference makes the intermediate state explicit: either a live resource or nothing, never a dead one.

**Do not reuse a closed connection pool, because its failure is silent.** After `ProxyAgent.close()` the object is still there, its methods still answer, its properties are still readable, and only an actual request throws. That is the hardest failure to diagnose, especially after passing through "set a wrong value and set it back", by which point nothing on screen points at the proxy.

**Rebuilding the pool once is a cost worth paying.** After the fix, switching back builds a new agent rather than reusing one, losing previously established tunnels. That only happens after the setting was changed to something invalid, at which point the connections were already broken.

**An external query repeated in a loop should be hoisted when its result is invariant across the loop.** The test is not "is the call expensive" but "can the result change mid-loop". The proxy settings change only when the user edits them, and during one upgrade round the user is watching the log. The reasoning is recorded in the comment so the next reader knows the hoist is safe.

**The one re-read must be handled explicitly.** A "confirm upgrade to those versions?" prompt sits between the prerelease round and the main loop, and the user may well change proxy settings then. Reusing the earlier value would apply stale configuration. This kind of "user interaction in between" position cannot take the same optimisation.

## Verification

### The `agentFor` state machine (three steps replayed)

| Step | Before | After |
|---|---|---|
| Set valid proxy A | builds agentA | builds agentA |
| Set invalid proxy B (throws) | `current` still points at the closed agentA | `current` is `undefined` |
| Switch back to A | **reuses the closed agentA** | builds a fresh agent |

### `readProxySettings` call placement

| Location | Calls per plugin (before) | After |
|---|---|---|
| Main loop | 1 | once per round (1 total) |
| Prerelease re-check | 1 | 0 (reused) |
| Prerelease round | 1 | once per round (1 total) |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
