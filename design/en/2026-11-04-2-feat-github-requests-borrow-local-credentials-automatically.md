# GitHub requests borrow local credentials automatically

## Direct cause

Anonymous access to the GitHub REST API is limited to 60 requests per hour, exhausted after a few tag fetches, after which every network feature hits 403.

Most machines already hold a git-logged-in credential (a token in Git Credential Manager) that could simply be borrowed — but no code went looking for it, so even with a credential present the requests stayed anonymous.

## Solution

A new `resolveGithubToken()` in `src/base/credentials.ts`, resolving in three steps:

1. The `GITHUB_TOKEN`/`GH_TOKEN` environment variables
2. `git credential-manager get` (`GCM_INTERACTIVE=never` plus a 2-second timeout)
3. An empty string (anonymous)

`RepoRef` gains a `token` field, headers are assembled once by the new `headersOf()`, and `upstream.ts` changes from the `UPSTREAM` constant to `async upstream()` that caches the resolved token.

## Approach

**`git credential fill` must never be used.** This was the one real difficulty, and the comparison comes from measurement (each with a 5–8 second timeout):

| Command | Host with a credential | Host without one |
|---|---|---|
| `git credential fill` | returns immediately | **waits for the interactive window** |
| `git credential-manager get` | returns immediately | returns immediately with `fatal: Cannot prompt…`, non-zero exit |

The crucial point is that with no credential, `fill` **ignores both `GCM_INTERACTIVE=never` and `GIT_TERMINAL_PROMPT=0`** (still waiting after 8 seconds). `get` under the same switches fails and exits, which is exactly the "no credential" meaning. Using `fill` would let the manager pop a window or hang on startup — worse than staying anonymous.

**Both layers are needed.** The interactivity switches ensure no window appears; the 2-second timeout ensures that if a switch fails to hold, startup is still not dragged. Any failure (git missing, helper absent, timeout) degrades to anonymity rather than reporting an error, because having no credential is normal.

**Environment variables outrank git.** A variable the user set explicitly says "for this tool", while a credential in git is for git and the user may not want other programs borrowing it. The order reflects how deliberate the intent is.

**The token lives in `RepoRef` rather than as another parameter.** Every request needs it and `RepoRef` is already passed to each call; an extra parameter would add a formal to both request functions and invite a missed one. Headers are pulled into `headersOf()` so the two request sites cannot diverge.

**Resolve once, then cache.** `git credential-manager get` starts a child process, so re-running it on every fetch is pointless. A failed resolution caches the empty string too, avoiding repeated retries.

**Nothing is shown in the UI.** The user does not need to know which credential was used. Having a token is a way to make failure less likely, not a decision for them, and a failure message already states the nature of the quota.

## Additional benefit

`upstream.ts` was a constant and is now a function; if "let the user configure their own repository in the menu" is ever wanted, the structure no longer needs changing.

## Measured

| Case | Quota | Result |
|---|---|---|
| Anonymous (quota exhausted) | 0/60 | 403 failure |
| With a token | **5000/5000** | ✅ all 37 tags fetched |
| Anonymous again | 0/60 | 403 failure |

End to end through `pnpm run manager`: the main menu showed "发现新版本：v0.2.1-rc.2 -> v0.2.1-rc.5" normally, with no 403.
