# The launch log drops its duplicate target line, and the working directory returns to both paths

## Direct cause

Launching a profile from the menu printed the same line twice in the log view:

```
── 启动 asd (profile: web，版本: v0.2.1-rc.2，端口: 3081) ──
正在启动 asd (profile: web，版本: v0.2.1-rc.2，端口: 3081)
Harness home: D:\...\instances\asd\data
```

The title came from `launchTitle(launchLabel(...))`, and the first body line wrote the same `launchLabel(...)` again. One sentence, twice.

The same site carried a second problem: the `cwd:` line was written only on the `-r` path (gated by `reportCwd`), never from the menu, with the stated reason "the title and result line already say which instance". But a working directory is not a property of an instance — it is the directory this launch actually runs in, and it decides which project dsh opens.

## Solution

1. "正在启动 …" now appears only on the `-r` path, gated by the former `reportCwd`.
2. The `cwd:` line moves out of the condition and is written on both paths.
3. The parameter `reportCwd` becomes `reportTarget`, since its role is now "whether to write the launch target" and has nothing to do with cwd.

```ts
if (reportTarget) runner.note(`正在启动 ${launchLabel(space, profile, config.version, launch.port)}`)
runner.note(`Harness home: ${home}`)
runner.note(`cwd: ${cwd ?? process.cwd()}`)
```

## Reasoning

**Only one of the title and the body may carry "what this launch is".** A menu launch has a title bar naming the instance, profile, version and port; repeating it in the body puts one sentence on screen twice. `-r` opens no log view and therefore has no title, so those body lines are its only account and stay.

**The working directory and the launch target are different facts and cannot be dropped together.** The reason written for the target line last round — "the title already says which instance" — holds for the target and fails for the directory. The directory depends on where the user started the manager (the subprocess inherits the manager's working directory when `--cwd` is absent), which neither the instance name nor the version can tell; and a profile like `headless` uses the launch directory as its workspace, so the user reading the log needs to know where it landed.

**Under the menu path `cwd` always equals `process.cwd()`, and that is still useful.** `launchCwd()` returns only the `--cwd` override, and the menu never reads the command line, so it is always undefined there. What gets written is the manager's own starting directory — a value that is not obvious and depends on which window the command was typed in.

**The parameter is renamed with its meaning, leaving no name that lies.** It no longer controls whether cwd is printed, and keeping `reportCwd` would tell the next reader that flipping it reveals the directory.

## Verification

| Case | Result |
|---|---|
| Menu launch | Title carries instance, profile, version, port; body is `Harness home` and `cwd`, no duplicate |
| `-r` direct launch | Body is "正在启动", `Harness home`, `cwd` |
| `-r` with `--cwd` | `cwd` prints that value |
| Menu launch (no `--cwd`) | `cwd` prints `process.cwd()` |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | Passes |
