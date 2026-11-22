# Put a custom icon on the launcher exe

## Direct cause

The user added an `ico.ico` under `c/` and asked whether the exe could use it. The exe had no icon, so Explorer showed the generic program icon.

After it was attached, the user found the sizes wrong: "selecting an icon the exe and the ico look the same size, then switching to large icons the exe stays 64 while the ico becomes 96; with extra large, the exe is 64 and the ico is 96" — one ico file, yet the exe and the ico file behave differently across views, and neither is right. This round tracked the size question down and fixed it.

## Solution

New `c/launcher.rc`, declaring the icon resource in one line:

```
1 ICON "ico.ico"
```

`c/build.mjs`'s compile then goes from one step to two, chained in a single command:

```
rc /nologo /fo launcher.res launcher.rc   →   cl … launcher.c launcher.res /link …
```

The icon is **optional**: when `ico.ico` or `launcher.rc` is missing, the `rc` step is skipped and an icon-less exe is still produced without an error. The `.res` file is deleted right after compiling, and `.gitignore` gains `c/*.res`. `package.json`'s `files` gains `c/launcher.rc` and `c/ico.ico`.

The artifact grows from 4096 bytes to 163328 — the icon alone is 158688 bytes, the rest being the original code plus the new resource section.

## Approach

**`rc` plus the linker, rather than calling `LoadIcon` in C.** The former gives the **file icon**: what Explorer, the taskbar and a desktop shortcut display, and what you see on the exe itself. The latter only lets a program paint an icon into its own window at runtime, and this exe has no window — it is a shell that calls cmd and spends its whole life in the console. What was wanted is exactly "recognise this program at a glance in a directory", which only an embedded resource provides.

**The icon is optional because it is appearance, not function.** Failing hard when the ico is absent would block someone who changed one line of C and wanted a rebuild, purely because they had deleted the icon earlier. Measured by moving `ico.ico` away and running `build:exe`: a 4096-byte icon-less exe with exit code 0; moving it back and rerunning produced the sized artifact again. A missing source is different — then no exe exists at all and an error is required.

**`rc` and `cl` must be chained in one command.** Both need the environment `vcvars64.bat` sets up (`rc.exe` lives under the Windows SDK, `cl` under MSVC), so running them separately would mean preparing that environment twice. Chaining also fixes the order: if `rc` fails, `&&` stops `cl`, and the message stays on the `rc` step.

**The ico must carry all four of `16` / `32` / `48` / `256` — those are the sizes Windows actually requests.** The first ico held 32/64/96, small enough at 59310 bytes for a 64 KB exe, but the user's measurements showed "large icons" giving 64 for the exe and 96 for the ico, which matched no expectation. Querying each step through `IImageList`, the same path Explorer uses, gave small 16, medium 32, large 48, extra large 256 — **96 is never requested**. Windows' rule is "the smallest entry not smaller than the request", so a missing 48 makes the large view downscale 64, and a missing 256 leaves extra large upscaling 96. The final ico holds 16/32/48/256 (158688 bytes, 163328-byte exe), and all four were measured to extract at their native size.

**`.res` does not stay in the directory.** It is only an intermediate between `rc` and the linker with no use afterwards. Measured after `build:exe`: `c/` holds only `build.mjs`, `launcher.c`, `launcher.rc`, `ico.ico` and `dsh-version-manager.exe`.

**Reproducibility survives the resource.** `/Brepro` originally covered only code, so it needed checking once a resource was attached. Two consecutive builds produced the same exe hash (`7327A29F…`), and `rc` alone run twice produced identical output. The committed exe therefore does not show a diff on every build.
