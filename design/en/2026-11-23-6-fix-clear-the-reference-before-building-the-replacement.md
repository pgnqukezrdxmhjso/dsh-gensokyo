# Clear the reference before building the replacement, so a failed construction cannot leave a dead resource behind

## Direct cause

`agentFor` is ordered "close the old one, build the new one, record the new one":

```ts
function agentFor(proxyUrl: string): ProxyAgent {
  if (current !== undefined && current.url === proxyUrl) return current.agent
  void current?.agent.close()          // the old agent is now closed
  const agent = new ProxyAgent(proxyUrl)   // this line can throw
  current = { agent, url: proxyUrl }        // so this line never runs
  return agent
}
```

And `new ProxyAgent` throws on invalid addresses:

| Input | Throws |
|---|---|
| `not-a-url` | `TypeError: Invalid URL` |
| `http://` | `TypeError: Invalid URL` |
| `://x` | `TypeError: Invalid URL` |
| `ftp://x.com` | `InvalidArgumentError: the URL must start with http` |

That leaves a complete failure chain:

| Step | Action | `current` state |
|---|---|---|
| 1 | User sets valid proxy A | `{agentA, A}` |
| 2 | User switches to invalid proxy B | **`agentA` has been closed**, but `current` is still `{agentA, A}` |
| 3 | The caller swallows the error (the `catch` in `plugins.ts` does exactly this) | - |
| 4 | User switches back to A | `agentFor` sees `current.url === A` and **returns the closed agentA** |
| 5 | Request | throws `TypeError: The client is destroyed` |

What the user observes is "the proxy just will not work", and switching back to the original proxy does not recover it.

## Solution

Clear the reference first, then construct:

```ts
const previous = current
current = undefined
void previous?.agent.close()
const agent = new ProxyAgent(proxyUrl)
current = { agent, url: proxyUrl }
```

## Reasoning

**"Destroy the old resource, then acquire the new one" is only safe when acquisition cannot fail.** Here it can (invalid URL), so after the failure what remains is "the reference is there, the resource is released". Clearing the reference makes the intermediate state explicit: it either points at a live agent or at nothing, never at a dead one.

**Do not reuse a closed connection pool, because its failure is silent.** After `ProxyAgent.close()` the object is still there, its methods still answer, its properties are still readable, and only an actual request throws. That is the hardest kind of failure to diagnose, especially after the user has passed through "set a wrong value and set it back", by which point nothing on screen points at the proxy.

**The cost is rebuilding the pool once.** After the fix, switching back to the original address builds a new agent instead of reusing one, losing previously established tunnels. That situation only arises after the proxy setting was changed to something invalid, at which point the connections were already broken, so rebuilding is correct.

## Verification

The state machine replayed over three steps:

| Step | Before | After |
|---|---|---|
| Set valid proxy A | builds agentA | builds agentA |
| Set invalid proxy B (throws) | `current` still points at the closed agentA | `current` is `undefined` |
| Switch back to A | **reuses the closed agentA** | builds a fresh agent |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
