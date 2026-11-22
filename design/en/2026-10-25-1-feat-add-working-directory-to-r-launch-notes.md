# Add the working directory to the `-r` launch notes

## Direct cause

Running `-r`, the user saw only two pre-launch lines — `正在启动 …` and `Harness home: …` — and asked for one more line naming the working directory of the launched dsh, on this path only.

## Solution

`runPrepared` gains a trailing optional `reportCwd` (defaulting to `false`); when true it writes one more line after `Harness home:`:

```
cwd: D:\data\code\deepseek-harness
```

The value is `this.env.launchCwd() ?? process.cwd()` — the directory the child process actually uses: whatever `--cwd` gave, otherwise the manager's execution directory. `runVersion` (the `-r` path) passes `true`; a menu launch takes the default and its output is unchanged.

The "Direct launch" section under `design` gains an approach note for this line.

## Approach

**The line is written only on `-r` because that is the only path with nothing to page back through.** A menu launch collects its output in the log view, whose title and result line already name the instance, so a second path would only lengthen the log. `-r` is the opposite: the launch notes are its only account, since the whole terminal goes to dsh immediately afterwards and none of its own startup output is ever seen. That leaves the workspace directory as the one fact still unstated — and it decides which project this run of dsh opens.

**The value is the directory the child process actually uses, not `--cwd` alone.** Printing only `--cwd` would drop the line in the common case where the argument is absent, leaving the user still unsure where it works; filling that gap with prose like "inherits the current directory" would add a second wording to keep aligned with real behaviour. `launchCwd() ?? process.cwd()` mirrors how `runner.run` resolves `cwd`, so what is printed is what runs — no drift between the two.

**A switch rather than moving the line into `startDirect`.** Moving it out would mean rebuilding `launchCwd() ?? process.cwd()` in `controllers.ts`, while `runPrepared` already holds `env` and that resolved `cwd`. The switch costs one boolean parameter and keeps the resolution rule in a single place.
