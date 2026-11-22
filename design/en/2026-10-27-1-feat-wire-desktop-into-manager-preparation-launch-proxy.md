# Wire the desktop app into the manager: preparation, launch, and proxy/mirror settings

## Immediate cause

The manager had only an empty desktop entry: selecting it printed "launch method not wired yet" and two manual commands. Making the desktop genuinely usable required solving three things — how to prepare it (build artifacts, runtime, Electron binary), how to launch it, and how to download dependencies on mainland-China networks.

## Solution

`src/desktop.ts` (project-specific, depends on dsh's `apps/desktop` layout) handles preparation, rewriting the start script, and spawning Electron; `src/base/region.ts` and `src/base/proxy.ts` (portable pieces) handle time-zone detection and system-proxy discovery; `state.ts` gains `followSystemProxy` and `electronMirror`; `space.ts` adds `ready` to `DesktopConfig` plus `setDefaultDesktop`, `setDesktopEnabled`, and `setDesktopReady` (with `setDefaultProfile` clearing the desktop flag); `profiles.ts` excludes `desktop` from the profile list; `controllers.ts` gains two main-menu settings, the desktop and build submenus, a real `launchDesktop`, and desktop wiring across the instance menu, main menu, and `-r`; `local.ts` gains `runDesktop`, which assembles `DSH_HOME` and the user-data directory.

## Reasoning

**Confirm that "skip runtime preparation" works before wiring anything.** The trigger was `dev.ts` rerunning `preparePrimaryRuntime` on every launch, which unpacks three archives, copies 6137 files into the target, then runs five smoke processes. Timing the two phases separately gave exact numbers: 28.4 seconds for `preparePrimaryRuntime` against 1.86 seconds for `prepareDevelopmentProject`, and skipping the former brought preparation down to 2110 ms with the window fully functional. That the 28 seconds account for over ninety percent is what makes rewriting `dev.ts` worthwhile.

**Rewrite `dev.ts` rather than reimplementing the launch.** Building the launch command by hand means reproducing the code that assembles `DesktopRelease`, calls `prepareDevelopmentProject`, and composes the environment — code bound to several internal dsh conventions that shift whenever dsh does. The rewrite touches two places and inherits everything else from upstream.

**Append a function declaration at the end; hoisting replaces the original, so the call site is never touched.** This is what the user asked for: add a same-named empty function at the end of the file so that preparation call becomes a no-op. One detail must be chosen correctly — **only a `function` declaration works, not a `const` assignment**. `dev.ts` ends with a top-level `await main()`, so when execution reaches that point the module body has not finished evaluating and the `const` is still uninitialized (observed: `Cannot access 'preparePrimaryRuntime' before initialization`); a `function` declaration hoists to the top of the module, so it is found wherever the call sits.

**Rewriting the call site to `Promise.resolve()` is not done, because that bets on a single spelling.** Upstream currently writes `await preparePrimaryRuntime()`, but nothing guarantees it stays that way — it could be `preparePrimaryRuntime()`, `void preparePrimaryRuntime()`, or `await preparePrimaryRuntime().then(...)`. Rewriting the call site requires first recognising which form it is, and a misrecognition produces a syntax or behaviour error; appending a declaration sidesteps all of it, with all four forms verified.

**Remove only the entry inside the braces; the statement and its structure stay.** This came from the user: deleting the statement would also drop anything that module might export later. The rewrite therefore takes only `preparePrimaryRuntime` out of `import { ... } from './prepare-primary-runtime.ts'`, leaving `import { } from './prepare-primary-runtime.ts'` — ESM allows empty braces, which behaves like a side-effect import while keeping the brace structure. When that module later exports more, one entry goes inside the braces.

**Without that `import` statement the original `dev.ts` runs.** This covers a missing `dev.ts`, a changed import path, and braces that no longer contain that entry. Falling back costs about 28 seconds, while a wrong rewrite means incorrect launch behavior.

**The temporary script must stay under `apps/desktop/scripts/`.** `dev.ts` is full of relative imports (`./development-project.ts`, `../src/host-protocol.ts`) and `import.meta.dirname`, so moving it into `manager/` or `.desktop-build/` breaks the whole file. Verified: with the name `nyu2oa_desktop-start.ts` in that directory, tsx loads it, every relative import resolves, and `APP_ROOT` computes correctly. The long name keeps it from overwriting a user's file; it is written before launch and removed after the child exits.

**The proxy reads the registry first because the environment variables are rewritten in practice.** On this machine `http_proxy` points at `127.0.0.1:17078`, which tracing the port shows is dsh's own web process (`apps/cli/src/bin.ts web`), while the real proxy `127.0.0.1:8889` is v2ray's registry entry. Trusting the environment sends requests to a service that is not a proxy, and dsh's port changes on every launch.

**China detection moved from "UTC+8" to "time-zone identifier".** The user pointed out that `UTC+8` also covers Taiwan, Hong Kong, Macau, Singapore, Malaysia, the Philippines, and Western Australia, where npmmirror brings no benefit. It now accepts only `Asia/Shanghai`, `China Standard Time`, and four historical aliases inside China, ignoring language and offset.

**`NODE_USE_ENV_PROXY` is used only as a switch; the address must be supplied separately.** Three controlled runs: the switch alone with `http_proxy` cleared times out, and only the switch plus the address connects. The implementation therefore emits both from `proxyEnvironment()` so no caller can set half of it.

**`build:artifacts` joins the desktop build step, while the submenu still offers four items.** The user asked for four; the `apps/desktop` build alone does not produce `apps/desktop-host/lib/index.js`, and without it the launch reports `missing built artifact`. The two therefore run as one step while the menu still shows four. **No `pnpm install` is added**: an instance can only bind a version that has already been built (changing the bound version lists built versions only), so dependencies are necessarily installed and checking again would be redundant defence.

**Only the full flow sets `ready`; neither enabling nor deleting data writes it.** No single step alone yields a launchable state: without the runtime a window opens but Python tools fail, without Electron nothing opens. Counting "one step ran" as ready lets the next launch walk into a state guaranteed to fail. **Deleting data leaves it alone too**: what that removes is user data (window state, localStorage, caches), while `ready` refers to the version's artifacts (build, runtime, Electron) being prepared — different concepts, and deleting user data does not affect the artifacts.

**When not ready, both enabling and launching run the full flow directly, with no confirmation prompt.** Enabling the desktop means wanting to use it, and sending the user to the build menu afterwards splits one action into two; asking "run it now?" only postpones the wait to the next click.

**The desktop and profiles share that one "default" slot, and `-r` launches the desktop too.** `-r` has exactly one target, so two defaults would leave no answer; `setDefaultProfile` and `setDefaultDesktop` therefore clear each other's flag. When `-r` reaches the desktop it hands the terminal over to Electron (`inheritRunner`) without occupying the screen, matching `-r` for profiles — but **when not ready it reports and exits rather than running the full preparation**, since `-r` is a direct-launch path and waiting tens of seconds to minutes contradicts that.

**The manager points Electron's user-data directory into the instance.** Otherwise dsh's default lands inside the version tree at `.desktop-build/development/electron-user-data`, leaving "delete data" without a definite target and letting several instances of the same version share one set of window state and caches. Pointing it at `instances/<name>/electron-user-data` gives that operation a clear boundary, and deletion clears that plus `profiles/desktop`.

**The desktop entry appears only when the bound version has `apps/desktop`.** Older versions (the `v0.1.0-rc.7` kind) have no desktop at all, and offering an entry that can only report an error leaves users to discover the limitation themselves. The profile list, main menu, and instance menu all follow this, while the name `desktop` joins the builtin-name table to block hand-creating a profile that collides with it.

**The proxy affects this run only; user-level variables are never written.** Nothing is left behind after the manager exits and no other program is affected; writing user-level variables is a system-wide change beyond letting this tool reach the network. Turning the switch off deletes the three variables individually rather than merely stopping to set them — `process.env` may already hold values from a previous run or the user's terminal, and leaving them means it cannot be turned off.

## Additional benefit

The registry reader and `proxyEnvironment()` in `base/proxy.ts` are independent of dsh, so another plugin needing Windows proxy handling can carry them over unchanged.
