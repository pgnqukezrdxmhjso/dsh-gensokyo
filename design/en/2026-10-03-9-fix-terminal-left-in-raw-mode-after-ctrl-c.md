# 2026-10-03-9-fix-terminal-left-in-raw-mode-after-ctrl-c

## Direct cause

The user deliberately forced a race by pressing Ctrl+C several times inside feature 1: after exiting to the shell the release body printed anyway, and the terminal was broken — typing landed in the middle of already-printed text and the arrow keys produced literal characters.

## Solution

1. Remove `process.on('SIGINT')` and the global `interrupted` flag; `settle` decides cancellation by error type instead.
2. Other exceptions are no longer treated as cancellation and are rethrown.
3. Add `restoreTerminal`, attached to `main()`'s `finally`, so every exit path turns raw mode off and shows the cursor.

## Reasoning

- The goal is for Ctrl+C to take one definite exit path whenever it lands, and for the terminal to be restored without fail.
- The symptoms — arrow keys becoming literal characters and input landing mid-line — correspond to exactly one state: the terminal left in raw mode. In raw mode the terminal neither interprets escape sequences nor resets the column, so arrow keys reach the shell as raw bytes and Enter does not return to column zero. It means the process died while the readline interface was still open, so `rl.close()` never ran.
- The old `process.on('SIGINT')` was a net negative in this scenario. The key fact is that while a component is active stdin is in raw mode, so the terminal does not generate a SIGINT at all: Ctrl+C is just a `\x03` byte consumed by readline, firing the library's own `rl` event, and the process-level listener hears nothing during that time. Its real window is the wait between components, which in feature 1 is the `await releaseBodyOf(tag)` HTTP request: the terminal is back in cooked mode there, Ctrl+C produces a genuine SIGINT, the listener catches it — and once Node has a SIGINT listener it no longer performs its default termination, so the process stayed alive and printed the body when the request returned. That is exactly the "I pressed Ctrl+C and the release notes printed afterwards" the user saw.
- The decision had to be replaced. The old code told "Ctrl+C" from "chose back" by that global flag, but the flag was only ever set in the bare window and nothing cleared it, so the next normal return was misread as an interruption. The library already distinguishes the two cases: Ctrl+C raises `ExitPromptError`, while choosing "back" returns `BACK` normally. Deciding by error type therefore lets the flag and the listener go.
- The error type is matched by name rather than `instanceof`, because `ExitPromptError` and `CancelPromptError` are exported by `@inquirer/core`, a transitive dependency of this package that cannot be imported directly (measured `ERR_MODULE_NOT_FOUND`). The library assigns `name` explicitly to both classes in `errors.js`, so matching on it avoids adding a new direct dependency.
- Exceptions are no longer silently treated as cancellation. The old `catch` ignored the error type, so a genuinely failing component became "the user chose back" and the script spun in place with the failure invisible. Only the library's two cancellation signals are recognised now, and everything else propagates.
- Restoring the terminal is a backstop, not a replacement for the library's teardown. The library turns raw mode off and shows the cursor when a component ends, but it depends on that teardown running; when the process is interrupted by a signal, or interrupted while waiting, teardown may never happen. Attaching to `main()`'s `finally` covers normal return, thrown exceptions and library cancellation alike, and `setRawMode(false)` is called only when the mode really is raw, so a cooked terminal is left alone.

## Verification

- Four settlement paths (a fake TTY driving the real components): a normal selection yields `value=1, interrupted=false`; choosing "back" yields `undefined, false`; `askConfirm` yields `true, false`; passing an invalid argument throws `TypeError` instead of being treated as cancellation.
- Terminal restore: in raw mode `restoreTerminal()` sets `isRaw` to `false` and writes the cursor-show sequence `\u001B[?25h`; when already cooked, `setRawMode` is called 0 times, adding no superfluous call.
- Listener check: searching the whole file for `SIGINT` and `interrupted`, `process.on('SIGINT')` is gone and `interrupted` appears only in the type definition and `settle`'s return values.
- Syntax and smoke: `node --check` passes for all six files; a launch smoke renders the main menu; module exports are `BOUNDARY_LABEL, askChoice, askConfirm, printBlank, printPaged, restoreTerminal, waitEnter`.
- oxlint: 6 files, 0 warnings, 0 errors.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): removes the SIGINT listener and global flag, has `settle` decide by error type and rethrow others, adds `restoreTerminal`
- [src/main.ts](../../src/main.ts): `main()` becomes `try/finally` and imports `restoreTerminal`
- Project state docs (one Chinese, one English): three interaction-layer entries on cancellation, exception handling and terminal restore
