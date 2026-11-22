# Add the profile level, launch by profile, and let dsh create profile directories

## Direct cause

The instance level gathered "which version" and "which data" into one object, but **the launch arguments belonged to the instance itself**: one instance had exactly one launch command line, so running on a different port, running headless, or running two web instances at once all meant overwriting that one copy. dsh is already organized by profile (`$DSH_HOME/profiles/<name>/` describes which plugin bundles to boot), so "which bundle stack to boot with which arguments" is one thing on dsh's side and had been flattened here into a port field plus an argument array on the instance.

## Solution

Introduce a **profile level** inside the instance: each profile is a directory under `data/profiles/<name>/` that belongs to dsh, while the manager stores only **one line of argument text** for it and whether it is the default.

```
Main menu
  <every launchable profile of the pinned instances>   ← one row per `instance-profile`, selected to launch
  ──────────────────────
  Instance management
  Version management

Instance
  <the launchable profiles>
  ──────────────────────
  Profile management
  Change bound version
  Rename
  Unpin / pin
  Already the default / set as default
  Remove

Profile management
  Add
  ──────────────────────
  <every profile>
```

The `port` and `args` fields of `space.json` are deleted outright and replaced by `profiles`:

```json
{
  "version": "v0.2.0-rc.2",
  "pinned": true,
  "isDefault": true,
  "profiles": {
    "web": { "args": "--port 3080", "isDefault": true },
    "work": { "args": "--port 3081" }
  }
}
```

The change lives in the new [profiles.ts](../../src/profiles.ts) plus [space.ts](../../src/space.ts), [main.ts](../../src/main.ts), [local.ts](../../src/local.ts), [args.ts](../../src/args.ts) and [environment.ts](../../src/environment.ts).

## Approach

Conclusion: **the manager writes none of dsh's profile format — creating and changing are handed to dsh, and this tool only does the two things that touch no format: reading the bundle list and moving a directory.**

- Writing a profile directory in dsh's format was not an option because that is a private layout (`dsh.profile.bundles` in `package.json`, `cordis.patch.yml`, `pnpm-workspace.yaml`). Copying it would turn a structure that changes into an interface of this tool's own, and every change on dsh's side would have to be followed here; and this path exists only to give the user one more way to launch, which is not worth taking on that kind of trailing obligation.
- There is a way not to write it because dsh itself offers two exits: a built-in name is initialized from the built-in template the first time dsh is started with it, while a custom name is created by `dsh --profile <name> --from-default-profile web --help`, where `--help` makes it exit without booting. dsh's own end-to-end test measures exactly this (`built-bin.e2e.ts`: asserting exit code 0, that `profiles/rescue/package.json` was written, and that a second run reports `profile "rescue" already exists`). The manager therefore neither writes files nor has to boot a service to create a profile.
- The default profile is named `web` because `--profile web` hits dsh's built-in template table and dsh initializes the directory itself on the first launch — a freshly created instance is launchable immediately while the manager still writes not one byte of profile files.
- Support for `--from-default-profile` has to be probed because older versions lack it (measured: zero hits in `v0.1.0-rc.7`'s option table) while an instance may bind any version. The probe **asks that version's own `--help`**: reading its `lib/` sources instead would make an internal file layout and writing style into an interface, and a future move of the option definitions would misread as "unsupported". The exit code cannot decide — measured, both versions return 0 for `--help` — so only the text is read. The probe has no side effects: pointed at an empty `DSH_HOME`, it leaves no file behind.
- When the flag is unsupported, adding a profile is refused outright without even asking for a name, because that flag is the only way this can be implemented and typing a name only to fail wastes the typing. The entry still shows in the list and explains itself when selected: hiding it would look like the tool is broken, whereas the explanation tells the user that binding a different version would fix it.
- Launchability is decided by reading `dsh.profile.bundles` for the web app rather than by the profile's name, because a user may change which bundles a profile carries; a name-based test would then disagree with the facts while the bundle list always agrees. When the directory does not exist yet — true for the default `web` before its first launch — the name decides instead, since there is nothing to read.
- Built-in names may be neither renamed nor removed, both because dsh reserves them (`--from-default-profile` refuses a shipped name as its target) and for a subtler reason: dsh's `normalizeShippedProfile` matches built-in templates **by directory name** and silently rewrites a profile's bundles when one matches, so renaming a custom profile to `headless` would have its bundles rewritten on the next launch. Forbidding the rename of `web` also blocks the way around "`web` cannot be removed" — rename it and delete the new name.
- Profiles that cannot be launched are offered neither argument editing nor a default setting, because this tool never launches them and such a setting would never take effect; showing it would only imply otherwise. They are run through `-r`'s `--` escape, where the user writes those arguments directly.
- The argument text is split on whitespace with quotes understood because Windows paths often contain spaces, and `--patch "D:\my projects\x.yml"` split into two items would make dsh report an error unrelated to the real cause. Escapes are unsupported because this text is ultimately handed to dsh as it is and every extra escaping rule is one more behaviour the user has to guess; an unclosed quote takes the rest of the text as its content rather than erroring, since a missing quote is a common slip.
- A `--profile` inside the argument text is refused when saving because this tool always sends its own, and two of them make dsh fail outright — measured, `select a profile only once` when both sit among the launcher's flags, and `unknown option '--profile'` when the user's lands in the app's arguments. Validating on save rather than before launching is because the point is to tell the user, at the moment they type it, that this is not where it goes; **no pre-launch re-check is done**, since dsh rejects the duplicate itself and a re-check would only replace an error dsh already prints with a differently worded one.
- The port became a piece of that argument text instead of its own field because what the user sees as "launch arguments" is what the final command line looks like, and a separate port setting would mean assembling it from two places. Allocation scans **every instance's** text rather than only this one: several instances can run at once, and a collision stops the later one from starting.
- `isDefault` lives inside each profile's object rather than in a sibling `defaultProfile` field, because that field would be a second home for one fact — renaming would have to change both the key and that value, and missing one leaves the configuration contradicting itself — and because a bare string can express a state the object form cannot (pointing at a nonexistent name), which every reader would then have to defend against. The cost is that "only one default" must be enforced by sweeping every entry, exactly as `setDefaultSpace` already does for instances.
- A profile that exists on disk but not in the configuration is still listed, since otherwise it would be invisible while occupying a name. It shows with empty arguments and is written into the configuration on first edit; when it is web-style and has no port of its own yet, one is allocated so that it does not fight another instance over the default port.
- Renaming changes both the directory name and the `name` field in that directory's `package.json`. The field is only written by dsh's `initProfile` and dsh resolves a profile by **directory name** (`loadProfileDirectory` takes `basename(dir)`), so it works either way; it is updated because a manifest carrying the old name misleads anyone who opens it. `dsh.profile.bundles` is left untouched — that is the profile's identity, and renaming does not change which plugins it uses.
- `--cwd <directory>` was added along the way because looking into "which profile to launch" turned up a problem that had been there all along: `runVersion` passed no `cwd`, so the launched dsh inherited the manager process's directory, while the manager itself uses the same `process.cwd()` to walk up and find `versions/` and never changes it — the two working directories are therefore one value and cannot be separated. It surfaced on `headless`, whose workspace is `fs.processPath(resolve('.'))` falling back to `process.cwd()`: making the manager find the right base folder also made headless's workspace that same tree. Web-style profiles never showed it because their workspace is not obviously significant. `--cwd` decides only the launched dsh's directory; the base folder still comes from the manager's own `process.cwd()`. Left unset it inherits as before, so existing web usage is unchanged, and a nonexistent directory is an error rather than a silent fallback.
