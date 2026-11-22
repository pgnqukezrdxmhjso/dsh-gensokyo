# Creating the default instance asks about copying global data, and the desktop becomes the default launch

## Direct cause

Three problems on the "create a default instance after cloning" path.

**First, copying data was never offered.** Creating an instance by hand lists "复制本机全局数据（`~/.dsh`）", but the automatic path called `createSpace(name, version)` without a third argument and produced an empty instance. With no instance at all, `~/.dsh` is precisely the only copyable source — every other candidate at that level is an instance, and there are none.

**Second, the desktop switch was written twice.** `createSpace(...)` created the instance with `desktop.enabled` always `false`, then the code read the config back from disk and called `setDesktopEnabled`. Disk therefore held an intermediate "created but switch still false" state.

**Third, an enabled desktop did not become the default launch.** The written config was `desktop: { enabled: true, isDefault: false }`, leaving the default on `web`. The user chose "build the runtime and client", then the thing they just built sat aside while `-r` started `web`.

## Solution

1. After the clone options are chosen, if there is no instance at all and `~/.dsh` exists, ask `将创建默认实例，是否复制本机全局数据（…）？`.
2. `createSpace` gains `desktopEnabled = false`; writing the config sets both `desktop.enabled` and `desktop.isDefault` from it, with `web`'s `isDefault` inverted.
3. The call site computes `desktopReady = mode === 'all' && desktopState.isReady(version)` once and passes it.

## Approach

**The copy question must be asked together with the other options.** Once the build choice is made the user can walk away, and should come back to something launchable; asking after the clone finishes would call them back for one more decision. The condition (whether an instance will be created) is therefore computed up front, and a failed clone simply voids the answer without copying anything.

**Ask only when there is no instance at all.** No instance will be created otherwise, so asking whether to copy would be a question without consequences.

**Switch and default are written in the same pass.** `desktop.enabled` is one field of the instance config file, and its availability is already known at creation time (the desktop was chosen and its full flow succeeded); creating first and rewriting after leaves an intermediate state on disk that has no reason to exist.

**Enabling the desktop hands it the default.** Same reason as `setDefaultDesktop`: choosing "build the runtime and client" means wanting the desktop, only one may be default, and keeping `web` aside leaves the freshly built thing unused.

## Measured

The config `createSpace` writes under both values (created under a temporary `DSH_HOME`, then read back):

| `desktopEnabled` | `desktop.enabled` | `desktop.isDefault` | `web.isDefault` |
|---|---|---|---|
| `false` | false | false | **true** |
| `true` | true | **true** | false |

The question's condition measured on this machine: zero instances and `~/.dsh` present → it asks.
