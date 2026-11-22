# Fix `enabled` being lost when disabling the desktop app, and tidy several main-menu displays

## Direct cause

1. **Disabling only cleared the default.** With both enable and default true, choosing "disable" changed only `isDefault`, leaving `enabled` true, so a second press was needed to actually disable it.
2. **An aborted build left the log mid-output.** After Ctrl+C the last line read "已请求中止，正在结束子进程……" even though the process had already been killed, making it look like it was still running.
3. **The main menu used a directory name as a label.** The desktop row read `dsh(v0.2.1-rc.2)：desktop`, where `desktop` is the directory name dsh hardcodes.
4. **One state, two words.** Lists said "未就绪" while the `-r` error said "尚未准备".
5. **The proxy setting carried an extra state word.** It read "已开启" while the other two read "name (current value)".
6. **A failed enable left the config contradicting reality.** Enabling wrote the config before building, so a cancelled or failed build left `enabled: true`.

## Solution

1. `setDesktopEnabled` passes the already-updated config to `handDefaultBack` instead of the original.
2. Aborting no longer writes "closing down" before killing; a "子进程已结束" line is added in the `close` handler instead.
3. The main-menu label uses `DESKTOP_TITLE` ("桌面版") while the `profile` field keeps `desktop`, which is what `--profile` needs.
4. Everything is unified on "未就绪", including the `-r` error and the pre-launch notice.
5. The proxy row drops "已开启", matching the mirror and GitHub proxy rows.
6. Enabling becomes "write the config only after the build succeeds": `runDesktopBuild` gains an optional callback run before the log view closes, writing the config and appending "已启用".

## Reasoning

**`handDefaultBack` rebuilds from whatever config it is given.** Internally it produces `{ ...config, profiles, desktop: {...} }`, so passing the original silently restores the old `enabled`. A function that rebuilds from its argument requires the latest version at the call site, or earlier edits vanish without a word.

**The abort notice must follow the abort itself.** It used to precede `spawnSync('taskkill', ...)`, which blocks until the tree is gone — so the text said "closing down" while the process was already dead, and it stayed at the end of the log, contradicting the status line's "已中止". Writing it in the `close` handler aligns the moment with the fact.

**A directory name is not a display name.** `desktop` is dsh's hardcoded `profiles/desktop` and is exactly what `--profile` needs; the screen should say "桌面版". The two are kept apart: `label` uses the latter, `profile` keeps the former.

**One state, one word.** "未就绪" and "尚未准备" read as two different conditions to a user — especially with one as a mark and the other as an error, which suggests they describe different things. The list mark is the reference.

**Parentheses hold the current value only.** The mirror and GitHub proxy rows read "name (current value)"; the extra "已开启" both differed in form and repeated what the closed-state wording already distinguishes.

**Enabling waits for a successful build; disabling writes immediately.** Enabling asserts "it works now", and what makes it work is the build output; writing first means a failure leaves the menu claiming it is enabled and the main menu listing a launch that cannot run. Disabling has no precondition, so writing first creates no false state.

## Verification

| Case | Result |
|---|---|
| Disabling with both enable and default true | Both fields become false, the default hands over to a profile |
| Ctrl+C during a build | The last log line is "子进程已结束"; the status line is "已中止" |
| The desktop row on the main menu | Shows "桌面版" and still launches with `--profile desktop` |
| `-r` hitting an unprepared desktop app | Reports "桌面版未就绪" |
| Proxy following the system proxy | Shows only the address, without "已开启" |
| Enable whose build is cancelled or fails | Config unchanged, still disabled |
| Enable whose build succeeds | Config records the enable, log ends with "已启用" |
