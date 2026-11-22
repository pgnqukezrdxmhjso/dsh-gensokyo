# Make the build progress redraw in place instead of stacking lines

## Direct cause

Building a version inside the manager scrolled thousands of lines of `pnpm install` progress: installing 923 packages gave every package its own line, drowning the screen and pushing the real output out of the 5000-line window. The same build run in the user's own terminal redraws its progress in place, but turns into appended lines once it moves into the manager.

## Solution

Both steps in `buildVersion` now pass an explicit `--reporter=default`, placed **before** the subcommand:

```
pnpm --reporter=default install
pnpm --reporter=default run build
```

The change is one call site in one file, [local.ts](../../src/local.ts).

## Approach

Conclusion: **this is pnpm's own deliberate choice, not the log view mishandling multi-line output, so it is solved with a command-line flag rather than by changing the log view's rendering.**

- pnpm carries a decision: when its output is not a terminal it switches the reporter from `default` to `append-only`.
  - The source is `pnpm.mjs` (bundled inside `@pnpm/exe`): `if (config.ci || !process.stdout.isTTY) return 'append-only'`.
  - `append-only` is implemented as a bare `console.log` per frame (the `appendOnly` branch of `initDefaultReporter` in the same file), so every progress update becomes a new line; `default` goes through `ansi-diff` and emits cursor-movement sequences, redrawing in place.
- The log view has to feed the subprocess through a pipe (to scroll while it runs and to abort it), and under a pipe `isTTY` is false, so it lands exactly in that decision. In the user's own terminal `isTTY` is true, which is why the same command behaves differently in the two places.
- Fixing it without touching the log view means bypassing that decision with a flag: the `config.reporter` check sits **before** the TTY check and is taken as given when supplied. Measurement confirmed it — the same `pnpm install` produced 44 cursor-up sequences with the flag and 0 without it.
- The position is forced to come before the subcommand because `pnpm run <script> <args>` forwards everything after the script name to the script: written as `pnpm run build --reporter=default` it hands `tsc` an argument it does not recognise and fails (measured exit code 9). The same position works for `pnpm install`, so both commands share one spelling instead of two rules to remember.
- The flag is not folded into the `steps` array but concatenated onto `runner.run`'s `args`: the log line "正在执行 pnpm install……" should show the command the user recognises, and `pnpm --reporter=default install` is noise to a reader. Display and actual arguments are therefore kept apart.
- The resulting cursor-movement sequences **need no extra handling in the log view**: the first alternative of `CONTROL_PATTERN` is already the CSI sequence `\u001B\[[0-9;?]*[ -/]*[@-~]`, which covers both cursor-up and erase-line, so they are stripped before entering the log text. Erase-line sequences measured 0, and even if present they fall inside that pattern, so `logview.ts` is left alone this time.
