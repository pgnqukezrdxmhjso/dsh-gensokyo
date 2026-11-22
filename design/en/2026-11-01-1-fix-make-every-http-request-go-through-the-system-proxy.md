# Make every HTTP request actually go through the system proxy

## Direct cause

The user reported that "reading a tag's release notes is slow" and that no GitHub request appeared in the proxy software's log. Checking it confirmed that **the "Follow system proxy" setting had never taken effect for any `fetch` request at all**.

The root cause is that Node reads `NODE_USE_ENV_PROXY` **once, at process start**. The manager only decides whether to follow the system proxy while running (the user flips the switch in the menu), so `applyProxy()` writes this process's `process.env` long after Node has done that single read — those `http_proxy` / `https_proxy` values have no effect on an already started process.

Measured in three situations, using a rejecting fake proxy to detect whether it was hit:

| Situation | Goes through the proxy |
|---|---|
| `NODE_USE_ENV_PROXY=1` and the address set before the process starts | yes |
| `process.env` written **after** the process starts | no |
| written after start, with another request made in between | no |

`git clone` and `dsh plugin add` are unaffected — they are freshly spawned child processes whose environment is already in place at startup.

"Changing environment variables at runtime does nothing" has one boundary, established later: after the change, calling `setGlobalProxyFromEnv()` (exported by `node:http`) does make it take effect, but that setting **cannot be revoked back to a direct connection**; the internal undici `EnvHttpProxyAgent` with `setGlobalDispatcher` can both take effect and be replaced, but it only loads with `--expose-internals`. Both carry an extra precondition, so neither was adopted — the first item under Approach gives the full reason for choosing the dispatcher.

## Solution

New [base/fetch.ts](../../src/base/fetch.ts) exporting `proxiedFetch(proxyUrl, url, init)`: when the proxy address is non-empty the request goes out with undici's `ProxyAgent` as its `dispatcher`, and directly when it is empty.

- New dependency `undici@^8.12.3`: Node bundles the undici runtime, but it neither exposes `undici` as an importable module name nor exports the internal `ProxyAgent`, so the package has to come from npm.
- `base/github.ts`'s `fetchJson` and `releaseBodyOf` each gain a `proxyUrl` parameter and route through `proxiedFetch`.
- `plugins.ts`'s `githubVersion` routes through `proxiedFetch`; it is affected by both the GitHub proxy prefix and the system proxy, which are independent layers.
- `controllers.ts`'s `VersionController` gains `activeProxyUrl()`: the same rule as `applyProxy()`, reading the address when the follow-system-proxy switch is on.
- The project no longer contains any bare `fetch` call.

## Approach

**The dispatcher route was chosen because the other two each carry a hard constraint.** The platform does provide a runtime entry point, but every one of them comes with a price:

| Route | Works at runtime | Reverts to direct | Precondition |
|---|---|---|---|
| Only writing `process.env` | no | — | — |
| `setGlobalProxyFromEnv()` (exported by `node:http`) | yes | **no — it sticks** | none |
| Internal `EnvHttpProxyAgent` + `setGlobalDispatcher` | yes | yes | **requires `--expose-internals`** |
| `ProxyAgent` as `dispatcher` (adopted) | yes | yes | needs the `undici` dependency |

`setGlobalProxyFromEnv()` cannot revert to a direct connection, while "follow system proxy" is a switch the user will turn off, so it cannot express that. The internal `EnvHttpProxyAgent` is functionally sufficient and dependency-free, but its path is `internal/deps/undici/undici`: the launch command must carry `--expose-internals`, and this tool is started by the user's own command or launcher script, where that flag cannot be guaranteed — when it is missing, the process throws at startup. A published tool should not make "change your launch command" a precondition for running, so one extra `undici` dependency on a public API was the better trade.

**It must be undici's own `fetch`; handing `ProxyAgent` to the global `fetch` does nothing.** The global `fetch` belongs to a different undici instance and only recognizes its own internal symbols. Measured with one and the same `ProxyAgent`: given to undici's `fetch`, the fake proxy immediately saw `CONNECT github.com:443`; given to the global `fetch`, the fake proxy saw nothing at all.

**The dispatcher is not hand-written.** `dispatcher` follows undici's internal protocol, and an implementation shaped to the public types still only ever produces `fetch failed` (measured). `ProxyAgent` is the supported path and also removes all the detail of handling the CONNECT tunnel.

**`ProxyAgent` is cached per address.** It maintains a connection pool internally, so creating one per request throws away every established tunnel. It is rebuilt only when the address changes, and the old one is `close()`d then, otherwise its connections stay open.

**The proxy layer and the URL-prefix layer are two independent mechanisms.** The GitHub proxy (`insteadOf` in `manager/gitconfig`, and prefix concatenation in `withGithubProxy`) rewrites the address; the system proxy rewrites the route. Both may be on at once — the user explicitly accepts double proxying — and either may be used alone, which is why `plugins.ts` reads the two independently rather than letting one stand in for the other.

## Additional benefit

`releaseBodyOf` was also changed to fetch by tag (`/releases/tags/<tag>`), cutting the transfer from 284 KB to 27 KB and the measured time from 3.1 s to 1.8 s at this scale. That part is unrelated to the proxy: `api.github.com` through gh-proxy returns 403 (the proxy shares one egress identity and the anonymous quota is long exhausted), so it can only be reached directly — reducing the payload is its only way to get faster.

The same round included two wording adjustments: the GitHub proxy hint now reads "git 链接将会直接拼接在后面，末尾需带 / 或 ="; the mirror and proxy hints were shortened from "留空回车则恢复默认" to "留空恢复默认", and the four setting conclusions were unified around "已取消 …" and "… 已设为 …".
