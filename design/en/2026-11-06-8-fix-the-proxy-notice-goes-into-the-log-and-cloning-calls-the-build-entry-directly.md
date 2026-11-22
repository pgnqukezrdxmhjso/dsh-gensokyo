# The proxy notice goes into the log, and cloning calls the build entry directly

## Direct cause

Three problems on the "how the desktop build is invoked" path.

**First, the proxy notice needed its own screen and a keypress.** With no system proxy, `desktopBuildMenu` cleared the screen, printed one notice line and then waited on `waitEnter`. The user had to press a key for a hint that belongs to the build itself.

**Second, cloning reached the build through the menu function.** The clone teardown called `desktopBuildMenu`, which does one thing more: it shows a step-selection menu when the version is already ready. A freshly cloned version is never ready, so it "happened not to" show the menu — the behaviour worked by coincidence rather than by design.

**Third, the downgrade target was once the desktop mode's `'runtime'`.** That is `prepare:primary-runtime` (downloading Python, Node, pnpm and friends) and **does not build the runtime**; "build the runtime" is `pnpm install` plus `pnpm run build`. Similar names, different meaning.

## Solution

1. The notice became a `runner.note(BUILD_NO_PROXY_HINT)` inside `runVersionDesktopBuild` right after the log view opens; no keypress, and `BUILD_NO_PROXY_CONTINUE` is deleted.
2. The clone path calls `runVersionDesktopBuild` directly, never `desktopBuildMenu`.
3. The clone option's key was renamed from `runtime` to `build`, so the downgrade lands on `build` and the execution branch stays `mode === 'all' ? desktop full flow : local.buildVersion`.

## Approach

**The notice belongs to "this build", not to "which entrance the user came through".** The two layers must stay distinct: `desktopBuildMenu` owns interaction (whether to ask which step), and `runVersionDesktopBuild` owns execution (open the log, note the hint, run, record readiness). Placed in the execution layer, both entrances get it automatically; placed in the menu layer, the clone path can only obtain it by routing through the menu.

**Cloning should not pass through a menu function.** The intent behind calling a build is "run it", not "let the user choose". Sending the clone through the menu function and relying on its not showing a menu while unready puts correctness on a condition; if "also show the menu when unready" ever arrives, cloning would sprout an unexplained question.

**Downgrading "build the runtime" must land on the actual build command.** The desktop mode's `runtime` and "build the runtime" here are different things, so sharing one set of values necessarily takes the wrong branch. Naming the clone option's key `build` makes the name match the behaviour and removes the mapping layer entirely.

## Measured

| Check | Result |
|---|---|
| `BUILD_NO_PROXY_CONTINUE` | deleted, zero occurrences in source |
| Notice position | first line of the log body, no keypress |
| `runVersionDesktopBuild` call sites | 2: the menu and cloning |
| Clone path through `desktopBuildMenu` | 0 |
| Downgrade test (`v0.1.0-rc.7`, no desktop) | choosing `all` runs `build` |
