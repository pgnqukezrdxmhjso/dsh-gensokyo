# Add the c directory for launcher sources so the exe can be rebuilt with one command

## Direct cause

The previous version kept the launcher exe's C source only inside a change record. The user asked whether a C-built launcher could still be rebuildable — and the problem was never whether it could, but that the source was not really source: it was in no build input and had no compile command, so the next change to the exe would mean copying code out of markdown, typing the compile line by hand, and pasting new bytes back into the `.ts`.

## Solution

A new `c/` directory holds the source and its artifact together:

| File | Role |
|---|---|
| `c/launcher.c` | the single source of truth for the exe |
| `c/build.mjs` | compiles it, then writes the bytes into `src/launcher-exe.ts` |
| `c/dsh-version-manager.exe` | the compiled artifact, committed |
| `src/launcher-exe.ts` | generated, with a "do not edit" note in its header (later removed; see [One copy of the launcher exe, read from c/ at generation](2026-10-25-4-refactor-one-copy-of-the-launcher-exe.md)) |

`package.json` gains `"build:exe": "node c/build.mjs"` and lists `c/launcher.c` under `files`, so whoever installs the package gets the source too. `.gitignore` gains `c/*.obj` so `cl`'s intermediate file stays out.

`build.mjs` works like this: locate `vcvars64.bat` through `vswhere.exe`, run `cl /nologo /O1 /GS- /utf-8 /Brepro /Fe:… /link /SUBSYSTEM:CONSOLE /NODEFAULTLIB /ENTRY:mainCRTStartup kernel32.lib`, gzip and base64 the result, then write `src/launcher-exe.ts` with its sha256 in the header.

With no `vcvars64.bat` it prints "install Visual Studio or Build Tools with Desktop development with C++" and exits 1, leaving the existing bytes untouched. A compile failure behaves the same way.

Moving the source out of the record came with two additions: the original comments were rewritten to state why each decision holds, and `say` and `mainCRTStartup` gained comments.

## Approach

**The source has to be a build input, otherwise it is not source.** The test is not whether a file exists but whether changing a line can bring the artifact up to date with one command. A change record cannot do that — a record is history and must not be edited, yet changing the exe's behaviour necessarily edits the source. With the source at `c/launcher.c`, `pnpm build:exe` covers compile-through-embed in one step, closing the causal chain between source and artifact.

**The exe is committed too, not just the bytes inside it.** With only the base64 in `src/launcher-exe.ts`, checking that those bytes really came from that source means compiling once first; committing the exe as well lets the two files be compared directly on one machine. They were measured byte-identical.

**The rebuild does not join `pnpm build`.** Compiling needs MSVC, which ordinary users and CI do not have, and all they need is the exe already built. Hanging it off `build` would break "clone, install, build" over a 4 KB shell, which is not a worthwhile trade. It stays a developer command run only when the exe changes, on the same footing as `pnpm run pack` and `pnpm run pub`.

**Compiling passes `/Brepro` because without it the artifact is not reproducible.** Two consecutive builds with the previous flags produced two different sha256 values for `c/dsh-version-manager.exe` — the PE header carries the compile time. That has two consequences: the committed exe goes dirty on every build, and the base64 plus the sha256 note inside `src/launcher-exe.ts` change with it, so a diff shows a large edit while no logic moved. With `/Brepro` two consecutive builds produce the same hash, as measured.

**The compile line must run through `shell: true` and must start with `call`.** Neither is optional, and both were found by measurement: the first version used `spawnSync(COMSPEC, ['/c', line])` and all four spellings (`call "…"`, `call "…" >nul`, `> nul`, a bare `"…"`) reported "not recognized as an internal or external command" — handing the whole line to cmd as an argument lets its quoting rules strip one layer of double quotes, splitting a path like `Program Files (x86)`. `shell: true` fixed it. `call` is required because executing a `.bat` directly makes cmd abort the rest of the command when the batch ends, so `cl` never runs.

**Every path reference is quoted, parentheses included.** The first version quoted only on a space, which did cover `Program Files (x86)`, but the check itself was wrong — it now quotes on a space or a parenthesis.
