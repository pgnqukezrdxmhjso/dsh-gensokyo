# Clone teardown: create a default instance and downgrade by desktop availability

## Direct cause

The user asked for three things:

1. When the clone flow finishes and the machine has no instance at all, create a default one.
2. Choosing to build the desktop also enables that instance's desktop.
3. Choosing to build the desktop for a version that has none downgrades to building the runtime only.

## Solution

Inside `cloneTag`:

1. The build action is renamed from the option's three values to `'build' | 'all' | 'none'` (the option's `runtime` maps to `'build'`).
2. Before cloning, `desktop.hasDesktop(target)` decides whether the version ships `apps/desktop`; a `'all'` choice on a version without it downgrades to `'build'` and says so in the log.
3. When the clone succeeds and `desktopState.isReady(version)` holds (meaning the `'all'` flow built successfully), the version is marked desktop-ready.
4. After the log view closes, an empty `listSpaces()` triggers `createSpace(DEFAULT_SPACE_NAME, version)`; if the desktop was built and succeeded, `setDesktopEnabled(..., true)` follows.

## Approach

**The downgrade target must be `'build'`, never the desktop mode's `'runtime'`.** I first wrote `mode = 'runtime'`, assuming it meant "build the runtime". Reading `desktop.ts` showed that `'runtime'` maps to `prepare:primary-runtime` — downloading Python, Node, pnpm and that batch of Python libraries — and **does not build the runtime at all**. "Build the runtime" on the clone path means `pnpm install` plus `pnpm run build` (`local.buildVersion`). The two names are close and the semantics are not, so sharing one set of values necessarily takes the wrong branch. The build action therefore has its own three values, separate from the desktop's four.

**The condition for the automatic instance is "no instance at all", not "no instance bound to this version".** An instance is a data-isolation container: one instance is enough to launch any built version by rebinding it, so the system only needs to step in when the user has none. Creating another while one exists would impose an isolation choice the user did not make.

**Enable the desktop, do not launch it.** Enabling means putting the entry in the main menu — configuration. Launching means opening a window now — the user's decision at that moment. One action should not stand in for the other. The user's words were "no launching needed; creating the instance and enabling the desktop is enough".

## Measured

Downgrade test (`v0.1.0-rc.7` has no `apps/desktop`, `v0.2.1-rc.2` does):

| Choice | Desktop present | Actually runs |
|---|---|---|
| `build` | yes / no | `build` |
| `all` | yes | `all` |
| `all` | no | `build` (downgraded) |
| `none` | yes / no | `none` |

This machine currently has zero instances, so the next successful clone creates the `dsh` instance.
