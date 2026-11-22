# Add a "Generate launcher" menu entry

## Direct cause

The last remaining item in the `current.md` todo asked for an executable script in the working directory that launches the default instance directly.

The user asked for it on the main menu, only the current platform's file, a confirmation before overwriting with the full filename in the prompt, the manager entry pointing at `dist/main.mjs` in development, and generation allowed even with no instances. The filename was settled on the package name, `dsh-version-manager`: the script runs the manager, and calling it `dsh` would suggest it launches dsh directly.

## Solution

**New `src/launcher.ts`** with three pure functions:

| Function | Responsibility |
|---|---|
| `managerEntryOf(argv1)` | Converts the development entry `src/main.ts` into `dist/main.mjs` |
| `launcherFileName(platform)` | `dsh-version-manager.cmd` on Windows, `dsh-version-manager.sh` elsewhere |
| `launcherContent(platform, entry, baseRoot)` | Assembles the body, quoting each path per that platform's rules |

Windows output:

```cmd
@echo off
node "D:\...\dist\main.mjs" -r --root "D:\...\tree"
```

Unix-like output (with `chmod 0o755`):

```sh
#!/bin/sh
exec node '/path/dist/main.mjs' -r --root '/path/tree'
```

**Menu wiring**: `MENU` gains a third entry "Generate launcher", and `menuLoop`'s `handler` expands from a two-level ternary into three branches.

**`MenuController.generateLauncher()`** resolves the entry and target path → reports "build first" when the entry is missing → asks `确认覆盖 dsh-version-manager.cmd？` when the target exists → writes (setting the executable bit on Unix) → echoes `已生成 dsh-version-manager.cmd` / `位置 …` / `运行它即可启动默认实例`; a failed write reports `生成失败，没有写入权限`.

Docs: both `current.md` files drop that todo item and gain a "Generate launcher" feature section.

## Approach

**`--root` must be baked in as an absolute path because the script usually sits outside the version tree.** The manager walks up from the execution directory to the first directory containing `versions/`. Four positions were measured — the root, `instances/`, `instances/qwe/`, `instances/qwe/data/` — and all resolve to the root, but only because the script is inside that tree. This feature's main use is the opposite: giving some project directory a double-click entry while the tree lives elsewhere. Then the walk finds no root, `detectBaseRoot()` treats the execution directory as the base folder and creates an empty tree there, so "double-click to launch" yields "double-click to get an empty tree and a complaint about having no instance". Baking in the absolute path is the only way the script stays correct away from the tree.

**`--cwd` is omitted because inheriting the caller's directory is the wanted semantics.** A launched dsh without a working directory inherits the manager process's directory, which is exactly where the user stood when the script was invoked. Wherever the script goes, that is the workspace; baking the parameter in would pin the workspace to the generation location even after the script moves.

**A development entry must be converted because node cannot execute TypeScript.** `pnpm manager` runs `src/main.ts`, and copying that into the script yields a file that must fail. The conversion works by directory level — take two levels up and append `dist/main.mjs` — rather than replacing the `src` string in the path: a directory higher up may also be named `src` (as in `D:\src\proj\…`), where replacement would corrupt the path. Measured for that case: `D:\src\proj\dsh-version-manager\dist\main.mjs`, correct.

**No file is written when the entry is missing because what would be written must fail.** That happens when unbuilt, or when installed into a directory without `dist`. Reporting "build first" with the expected path is more honest than silently emitting a dud.

**Generation is allowed with no instances because no instance name is baked in.** The script uses the concept of "the default instance", so a tree configured later still works; running it then reports that there is no instance to start, matching what `-r` does in the same situation.

**Only the current platform's file is written because the other one is useless here.** Producing both would leave the user staring at two files unsure which to click, and the current platform's filename is self-explanatory without resorting to "generate everything" as a cross-platform signal.

**Overwriting asks first because the target name may belong to the user.** `dsh-version-manager.cmd` colliding with a hand-written script is not rare — especially when the user has already wrapped the same package — and silently overwriting would be deciding to delete on the user's behalf. The prompt carries the full filename (`确认覆盖 dsh-version-manager.cmd？`) so that even with only one file present the user knows exactly what is being replaced.

**The name is the package name rather than `dsh` because the script runs the manager, not dsh itself.** `dsh` would suggest it launches dsh directly, while it actually runs the manager first and the manager then starts the instance. If the working directory also holds a real `dsh` entry of the user's own, the two names become harder to tell apart.
