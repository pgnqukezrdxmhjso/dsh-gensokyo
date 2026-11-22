# Write a double-clickable exe alongside the generated launcher

## Direct cause

The previous version generated only `dsh-version-manager.cmd`. The user asked whether a static exe pointing at the cmd could be generated — they want something in the directory they can double-click, without opening a terminal first.

## Solution

`generateLauncher()` now writes a matching `dsh-version-manager.exe` after the cmd on Windows:

| File | Content |
|---|---|
| `dsh-version-manager.cmd` | Unchanged: bakes in the manager entry and the base folder |
| `dsh-version-manager.exe` | A 4096-byte launcher holding no paths, which finds the neighbouring cmd by its own location |

The exe takes its own directory, builds the path of `dsh-version-manager.cmd` beside it, hands that to `%COMSPEC%` as `/s /c ""<path>""`, waits, and returns the exit code unchanged. With no cmd beside it, it prints two lines and exits 1.

The overwrite confirmation now **names every file that already exists** before asking (`确认覆盖 dsh-version-manager.cmd 与 dsh-version-manager.exe？`), and the success echo lists both files.

New `src/launcher-exe.ts`: `launcherExeBytes()` returns the embedded exe bytes (gzip plus base64, 4096 bytes once decompressed). `launcher.ts` gains `launcherExeName()`, which returns undefined off Windows.

## Approach

**The exe holds no paths because all it needs is the neighbouring cmd.** Baking the manager entry and base folder into it as well would create two copies of the same configuration that must be kept in sync — whatever the user edits in the cmd, the exe would still carry the old value. And a double-clickable exe presupposes exactly one thing: that it sits beside the cmd. Making it do only "find the neighbour and run it" means the cmd's contents can change without any recompile here.

**The exe is stored as a build artifact rather than as C source.** Generating a launcher must not require a compiler on the target machine; this machine has MSVC, but an ordinary user's will not. The source lives at [c/launcher.c](../../c/launcher.c), and the rebuild procedure plus the full reasoning behind that decision are in [Add the c directory for launcher sources](2026-10-25-3-refactor-add-the-c-directory-for-launcher-sources.md).

**Written in C, linking no runtime.** C# was tried first: `csc.exe` produced 4608 bytes, but it depends on the .NET Framework runtime, which trimmed Windows images and containers may lack, while the whole job is a single CreateProcess. Three link modes were measured for C: default 127 KB (KERNEL32 plus VCRUNTIME), `/MT` likewise 127 KB, and `/NODEFAULTLIB` 4096 bytes (KERNEL32 only). The third wins because size decides how much room it takes in the repository. It charges two prices: the compiler emits a `memset` call for clearing a structure, so one is written by hand, and a large local array drags in the runtime's `__chkstk`, so every buffer became a static.

**The path reaches cmd as `/s /c ""<path>""`.** Six directory names against four forms were measured:

| Directory name | `/c "<path>"` | `/s /c ""<path>""` | `/c call "<path>"` |
|---|---|---|---|
| `a b` | passes | passes | passes |
| `a & b` | **broken** | passes | passes |
| `a ^ b` | **broken** | passes | fails |
| `a (b)` | passes | passes | passes |
| `a %PATH% b` | fails | fails | fails |

The `%` column is a dead end: cmd expands `%VAR%` before it sees the path, and `%%`, `^%` and 8.3 short paths all failed when measured. The exe therefore adds no branch for it — cmd itself prints `The filename, directory name, or volume label syntax is incorrect`, and such a directory name is rare enough not to warrant a second message.

**`CreateProcessW` rather than ShellExecute.** ShellExecute was tried: it launches correctly under every directory name including `%`, but yields no child handle and therefore no exit code, so the success or failure of `-r` could not be reported back. The exit code matters more than `%` support.

**The overwrite confirmation names both files.** Naming only one hides what is about to be replaced — the exe is a binary, and no user is going to diff it.
