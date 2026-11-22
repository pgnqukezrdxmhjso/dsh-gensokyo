# Add the instance level, replacing "launch a version" and "point current at a version"

## Direct cause

Running dsh used to take two independent actions: "Launch a version already in versions" decided which version was bound but fixed the Harness home by version name under `data/<version>/`, while "Point current at a built version" decided which home was used but allowed only one `current`. The result was that **one version could not have two independent sets of data**, and **two different versions could not run at the same time** — each action supplied only half of what was needed.

## Solution

Introduce the **instance**: a named runtime that binds one built version and owns its own data directory and launch arguments.

```
Main menu
  <instances pinned here>     ← selecting one launches it
  ──────────────────────
  Instance management         ← new
  Version management

Instance management
  Create
  ──────────────────────
  <every instance>
```

Each instance is a directory under `instances/<name>/` holding `space.json` (bound version, port, forwarded arguments, pinned, default) and `data/` (that instance's DSH_HOME). **"Launch a version already in versions" and "Point current at a built version" are both deleted**, and the `versions/current` directory itself is left untouched, with the manager no longer operating on it.

The change lives in the new [space.ts](../../src/space.ts) (instance configuration and every operation) plus [main.ts](../../src/main.ts), [local.ts](../../src/local.ts), [environment.ts](../../src/environment.ts), [args.ts](../../src/args.ts) and [prompt.ts](../../src/prompt.ts).

## Approach

Conclusion: **gather "which version", "which data" and "which arguments" into one named object, because those three were always one thing.**

- Patching the old structure was not the answer because what was missing was not a field but a **subject**: there, "a version" was the subject and the home merely hung off it (derived from the version name), so one version could only ever have one set of data. Giving one version several sets of data requires something that can carry "version + data + arguments" together, and that is the instance.
- Replacing "point current at a version" at the same time follows because that action's only remaining job was "choose which home is in use", and that question is now answered by "which instance is launched" — no separate setting is needed. Direct launch changed with it, from "launch the current version" to "launch the default instance".
- The old `data/` is **not migrated**: it holds state the user has already signed into, and moving it automatically would make "which data is where" hard to trace afterwards; the home for `versions/current` is in use by dsh right now and should not be disturbed at this moment. The old directory stays as it is, visible to anyone who needs it, and the code no longer refers to it.
- **Ports are allocated automatically** (the first free value from 3080 that no other instance holds): instances may run concurrently, a collision makes the later one fail to start, and the user has no way to know what to change. The allocation is written into the configuration once and stays editable under "Change launch arguments", which checks for conflicts.
- **The port counts as part of the launch arguments**: what the user sees as "launch arguments" is what the final command line looks like, and separating the port into its own setting would mean assembling it from two places. The port is the part this tool guarantees collision-free; the rest is handed to dsh as it is.
- **Only built versions are offered when creating**: binding a version that cannot run produces a broken instance from the start. An unbuilt version must be built under "Version management" first — offering the build here would turn a pure selection into a multi-step interaction, and building already has an entry of its own.
- **The first instance is pinned and made the default automatically**: the main menu lists only pinned instances, so without pinning nothing would appear after creation and the user would think it failed; and `-r` needs a default instance. The default is unique (setting a new one clears the old), otherwise `-r` has several candidates and no way to choose.
- **Instance management lists every instance while the main menu lists only pinned ones**: the main menu's list serves launching, instance management serves managing, and an instance that was never pinned must still be findable and editable there.
- **An unreadable configuration does not drop the instance**: the file is something users may edit themselves, so corrupting it must not make the instance vanish from the list (that would look like deletion); it stays listed as "configuration invalid".
- **Rename copies then deletes rather than calling `rename`**: a rename may cross volumes (a user may keep `instances/` elsewhere), where `rename` fails; the directory holds user data, so the original is removed only after the copy succeeds.
- **A version bound by any instance cannot be removed**: once it is gone those instances' bound version is gone too, and the launch then fails with "entry file not found" long after the user has forgotten the connection.
- **`removeVersion` takes a whole `LocalVersion` instead of "name + path"**: a real accident surfaced during implementation — passing `name='v9.9.9'` with a `path` pointing at `v1.0.0` let the binding check clear it by name while a different version was what got deleted. The two values must point at the same version, and passing them separately invites exactly that mismatch, so they are tied into one object. This was not an anticipated risk; it was found because writing a test really did delete something.
- **Instance names reject path separators**: the name is used directly as a directory name, and a separator would write outside `instances/`.
- The directory is called `instances/`: it projects the feature's name directly, so the directory says what is inside it.
