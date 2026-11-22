# Add a GitHub proxy setting and let the address inputs clear with `:e`

## Direct cause

`git clone` and `dsh plugin add github:…` frequently cannot reach GitHub on this machine, and the tool offered no way to configure an alternative route. Measured, a direct connection to `github.com` succeeded roughly once in six attempts, the rest failing with `SSL_ERROR_SYSCALL` during the TLS handshake. Worse, connection-level failures also reach the credential path, so a login window pops up in a CLI environment for what is a read-only operation on a public repository.

## Solution

A third setting, "GitHub proxy", is added to the main menu. It writes the prefix into the `[url "…"]` section of `manager/gitconfig` and hands that file to every child process through `GIT_CONFIG_GLOBAL`:

- `state.ts` gains a `githubProxy` field whose read/write semantics match `electronMirror` (absent means write a region-based default once; `''` is an explicit choice of no proxy).
- New `src/gitconfig.ts` with `GitProxyConfig`: it maintains only the `[url "…"]` section and preserves everything else, and clearing removes just that section while leaving the file in place.
- `base/proxy.ts` gains `githubProxyDefault()` (`https://gh-proxy.org/` inside China) and `gitProxyEnvironment()`, which besides `GIT_CONFIG_GLOBAL` writes `credential.helper=''`, `GIT_TERMINAL_PROMPT=0`, `GIT_ASKPASS=echo`, and `GCM_INTERACTIVE=never`.
- `applyProxy()` calls both at its end, alongside the existing `ELECTRON_MIRROR`, so `git clone` and pnpm's git resolution are covered together.
- `prompt.ts`'s `askText` gains a `clearable` parameter and a `TextResult` return type that recognises `:e`; `mirrorPromptNote` and the new `githubProxyPromptNote` both mention `:e`.

## Approach

**Only git configuration covers both download paths.** `git clone` is issued by git itself and `dsh plugin add` by pnpm's internal git resolution; neither passes through this tool's code, so rewriting URLs in code covers only the `fetch` calls this tool makes. `GIT_CONFIG_GLOBAL` points child processes at a separate config file, covering both without reading or writing the user's `~/.gitconfig`.

**A separate config file, not `git config --global`.** Writing global configuration affects every git repository the user has and survives a hard kill of the tool; a separate file scopes the change strictly to this tool's child processes and leaves nothing behind on a crash, because it already lives inside the tool's own directory.

**Maintain one section and keep the file when clearing.** A user may want to add a mirror or other settings to this file, and overwriting it would wipe those edits. Adding and removing are therefore confined to the `[url "…"]` section, and clearing keeps the file so that "this tool writes here" stays visible on disk.

**Suppressing the login prompt comes from clearing `credential.helper`, not from `GIT_CONFIG_NOSYSTEM`.** The latter treats the whole system configuration as absent, taking `core.autocrlf` (Windows line endings), `filter.lfs` (LFS files), and `sslCAInfo` (certificate path) with it — measured, the LFS filter disappears entirely after masking, so a repository using LFS would check out pointer files. The command-line `GIT_CONFIG_COUNT/KEY_0/VALUE_0` overrides only `credential.helper`, and measured, `core.autocrlf` and `filter.lfs` both survive. Both approaches block the credential manager that raises the window, so the one with the smaller footprint wins.

**The three no-login variables are unconditional, independent of any proxy.** When the network is flaky, connection-level failures reach the credential path too, and whether the user configured a proxy has nothing to do with that. All four variables are therefore written even when the proxy is empty.

**The prefix is prepended directly, so the trailing character must be spelled out.** The form is `<prefix>https://github.com/`: this covers both prefix-style proxies (`https://gh-proxy.org/`) and query-parameter proxies (`https://xx.com/?url=`). Omitting the trailing character builds a malformed address with no error anywhere along the way, so "must end with / or =" is stated above the input rather than left as a trap for the user to discover.

**`:e` and "Enter on an empty line" must be two different things.** Enter on an empty line means "restore the region default"; `:e` means "set to empty". Inside China the two differ (a default exists versus an empty string) and outside China they coincide — precisely because they differ inside China, they cannot be collapsed into one action. `askText` therefore returns a `TextResult` carrying a `cleared` flag instead of inferring from an empty `value`.

**`:e` works only in inputs that opt in with `clearable`.** An empty name is invalid, so recognising `:e` there would only create a dead end; for a proxy or a mirror, empty is itself a meaningful value.

## Additional benefit

`editElectronMirror` previously did not recompute the environment after changing the value — that happened only inside `applyProxy()`, which runs at startup and when toggling the proxy. A changed mirror therefore took effect only after a restart. It now calls `applyProxy()` as well, so the change applies to subsequent child processes immediately.
