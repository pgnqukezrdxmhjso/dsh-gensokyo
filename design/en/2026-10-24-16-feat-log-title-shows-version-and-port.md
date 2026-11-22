# Show the running version and port in the log view title

## Direct cause

The user's todo asked to "实例运行时的日志界面标题加上所运行的版本，便于同时跑多个版本时区分" (add the running version to the log view title so several versions stay distinguishable), then added "把端口也加了吧" (add the port too).

The title used to be just `启动 dsh-web`: with two instances running the same profile name, both log views showed identical titles and nothing told them apart — and the port is exactly what distinguishes them, since the browser is pointed at `127.0.0.1:<port>`.

## Solution

The title becomes `启动 <instance>-<profile> · <version> · 端口 <port>`, for example:

```
── 启动 qwe-web · v0.2.1-rc.2 · 端口 3082 ──────────────────────────────
```

To make that possible, "decide the port" was split out of "launch":

| Method | Responsibility |
|---|---|
| `prepareLaunch` | split the arguments and decide the port, returning `Launch { args, port, notes }`; does **not** launch |
| `runPrepared` | launch with a prepared `Launch`, writing its `notes` into the log |
| `runVersion` | the two composed, kept for callers that need no advance knowledge of the port (`-r` direct launch) |

`controllers.ts`'s `launchProfile` now calls `prepareLaunch`, builds the title from the port, opens the log view, and finally calls `runPrepared`.

## Approach

**The port decision had to move earlier because the title is fixed on the first row.** The title is fixed the moment `openLogView` is called (it is the first row of the log view and is never redrawn), whereas the port used to be probed inside `runVersion` — by then the view already existed, leaving no room for the real port. Splitting preparation from execution is the only approach that neither guesses the port nor rewrites the title afterwards: it yields the final port and avoids probing twice (a second probe could even land elsewhere, with the title saying 3081 while the process ran on 3082).

**`notes` travels inside `Launch` because no `runner` exists at probing time.** The "端口 3080 已被占用，改用 3082" line used to be emitted with `runner.note` during probing, but probing now happens **before** the log view exists, when there is no `runner` yet. Carrying it in `Launch` lets `runPrepared` write it into the log just before launching, preserving the order "explanation → subprocess output", and keeps the `-r` path (where `inheritRunner` uses `console.log`) and the menu path (log view) from each needing their own copy.

**The title separates three segments with `·` because it costs less width than parentheses or colons.** The three are coordinate identifiers (which profile of which instance, which version, which port); `·` keeps them individually readable. The title shares one row with the body, so shorter means less chance of wrapping in a narrow terminal. The instance and profile names keep their existing `-` join, matching the `instance-profile` form already used for menu entries.

**An unspecified port reads "端口未指定" rather than being omitted because omission cannot distinguish two cases.** Omitting it would look like a missing fragment, leaving the user unable to tell "nothing was probed" from "this title simply has no port yet". Spelling it out says plainly that no `--port` was passed this time, which corresponds to the path where 3080 through 65535 are all taken.

**`-r` gets no title because that path has no view.** It opens no log view; the terminal goes straight to dsh (`inheritRunner`), so there is no title. Its version and port already appear in the launch line: `正在启动实例 qwe 的 web（版本 v0.2.1-rc.2，端口 3082）`.
