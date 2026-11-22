# Launcher buffers are sized from what they hold

## Direct cause

In `c/launcher.c`, `g_cmd` was `BUF` (520) just like `g_exe`, yet it holds the executable path **plus** the script name: `lstrcpyW(g_cmd, g_exe)` followed by `lstrcatW(g_cmd, L"dsh-gensokyo.cmd")`.

`g_exe` can hold up to 519 characters, so appending the 16-character script name writes to 521–535, past the 520 boundary. Nothing in the code prevents it.

## Solution

All three buffers now derive their length from their contents instead of being written by hand:

```c
#define CMD L"dsh-gensokyo.cmd"
#define CMD_MAX (sizeof(CMD) / sizeof(CMD[0]))
#define ARGS_PREFIX 8
#define ARGS_SUFFIX 3
#define ARGS_MAX (ARGS_PREFIX + BUF + CMD_MAX + ARGS_SUFFIX)

static wchar_t g_exe[BUF];
static wchar_t g_cmd[BUF + CMD_MAX];
static wchar_t g_comspec[BUF];
static wchar_t g_args[ARGS_MAX];
static char g_narrow[(BUF + CMD_MAX) * 3];
```

`g_narrow` and the capacity argument to `WideCharToMultiByte` both use `sizeof(g_narrow)` rather than the hardcoded `2048`.

## Reasoning

**The trigger is a path length in the 504–519 range.** Below 504 `BUF` suffices; above 519 `GetModuleFileNameW` truncates and returns 520, and the `n >= BUF` check exits — both ends are covered, only the middle is not.

**Ordinary installs cannot reach it, but that is not the same as impossible.** `MAX_PATH` is 260, so everyday paths fall far short of 504. This code's protection should not rest on "the user's path will not be that long": once long-path support is enabled, `GetModuleFileNameW` returns the real long path and the gap opens.

**The fix computes capacity from content rather than raising 520.** Raising it only moves the boundary, and how much is enough stays unanswerable; `BUF + CMD_MAX` states "the longest own path, plus the script name", which holds by definition at any path length.

**`g_args` and `g_narrow` are the same kind of problem and are computed the same way.** `g_args` was `BUF + 16`, where 16 was a guessed number; what it actually holds is `/s /c ""` plus `g_cmd` plus the closing quotes and terminator, and only summing those segments says it clearly. `g_narrow` hardcoded 2048, and for a long path `WideCharToMultiByte` silently truncated — no overrun, but the user sees half a path.

**The hardcoded script name becomes a macro along the way.** `g_cmd`'s length depends on the script name's length, so writing the name in two places means a rename must remember both, and missing one is a fresh overrun.

## Verification

| Case | Result |
|---|---|
| Compilation | Passes, producing `c/dsh-gensokyo.exe` |
| Capacity versus worst case | `g_cmd` 537 ≥ 536, `g_args` 548 ≥ 547, `g_narrow` 1611 ≥ 1608 |
| exe run alone (no cmd) | Reports the full path and the pairing requirement, exit code 1 |
| exe beside its cmd | Launches cmd and returns its exit code 0 unchanged |
