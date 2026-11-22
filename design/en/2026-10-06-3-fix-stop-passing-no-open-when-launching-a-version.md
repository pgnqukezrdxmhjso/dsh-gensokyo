# Stop passing `--no-open` when launching a version

## Direct cause

Launching `v0.1.0-rc.7` exited immediately with `error: unknown option '--no-open'` and exit code 1, so the version never started.

## Solution

The built-in launch arguments changed from `web --no-open --port <port>` to `web --port <port>`, dropping that option. The change is one call site in `runVersion` in [local.ts](../../src/local.ts).

## Approach

Conclusion: **`--no-open` is an option only newer versions have, so putting it in the built-in defaults stops older versions from starting at all, while on those versions it never did anything — therefore drop it rather than branch on the version.**

- The goal is "any version under `versions/` can be launched", and the built-in arguments go to every version alike, so the argument set can only be the subset **all versions recognise**.
- To establish which side `--no-open` belongs to, the two versions' argument definitions were compared directly: the newer `web-app` has `.option('--no-open', …)` in `startup.ts`, while the same file in `v0.1.0-rc.7` offers only `--host`, `--port` and `--trusted-host`, with zero matches for `no-open` anywhere in it. It is therefore genuinely a newer option.
- Version-conditional passing was rejected because it would require knowing which arguments each version accepts, and that set evolves with releases while this script does not hold the list; a hardcoded condition breaks again whenever a future version renames something. Dropping the flag depends on no version knowledge at all.
- Dropping it is safe because the behaviour it turns off — opening the browser automatically — **does not exist** in the older version: `v0.1.0-rc.7`'s `web-app` contains no `openBrowser` code and only prints the URL. The flag therefore never did anything there, and removing it loses no behaviour.
- The cost is that newer versions open the browser themselves. That is accepted: it is exactly what running `dsh web` directly in a terminal does, and the script has no grounds to decide against it on the user's behalf; anyone who wants it off can forward the argument after `--`.
- `--port` is kept because it is defined in `startup.ts` in both versions, making it part of the shared subset.
