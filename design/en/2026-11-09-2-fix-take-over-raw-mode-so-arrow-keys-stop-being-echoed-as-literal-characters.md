# Take over raw mode so arrow keys stop being echoed as literal characters

## Direct cause

After the terminal window is resized, arrow keys in the menu get typed into the screen as literal `^[[B` / `^[[D` sequences, and the menu then stops responding to arrows until Enter is pressed once.

## Solution

`Terminal` gains `takeOverRawMode()`: it takes over `process.stdin.setRawMode` and turns any "set false" into "set true", so the library can no longer disable raw mode. It is called at the top of each `MenuController.menuLoop` round (a no-op when already taken over), and `restoreTerminal()` calls `releaseRawMode()` first to put the original method back before resetting.

## Reasoning

**Who disables raw mode has to be established before deciding where to patch it.** The library runs `screen.done()` → `rl.close()` when each component settles, and that calls `setRawMode(false)`; it does not turn it back on until the next `create()`. During that gap the terminal is in line mode, so an arrow key pressed then reaches no component and the console echoes it as literal characters — the long `^[[B^[[B^[[A^[[D` run the user saw hanging after the last framed line falls exactly in that window.

**Patching "set true" into each gap has no boundary.** It was first tried at the top of every `settle` round, at the end of `selectFrom`, and in the resize debounce callback: every component teardown, every rebuild, every level change opens a new gap, and missing one reproduces the bug. Worse, the moment before the patch has already echoed, so the characters are already on screen. It failed not because the patch points were wrong but because those points are unbounded.

**Making the "set false" not take effect removes the gap entirely.** The manager is a full-screen program; it should be in raw mode for its whole run, with all input going to components. The one place that genuinely needs line mode is exit, and that is done in `restoreTerminal()` after `releaseRawMode()`, so it is not swallowed by the takeover.

**The takeover is recorded in a field rather than decided by a flag argument.** `rawTakenOver` both means "already taken over" and lets `releaseRawMode()` decide whether to restore; with a local variable, each `menuLoop` round would wrap another layer over `setRawMode` and exit could only restore the last one.

## Verification

| Check | Result |
|---|---|
| Resize the window, enter a submenu, press arrows | No `^[[B`; arrows move the cursor normally |
| Resize the window, press left/right without entering a submenu | Same |
| Exit the manager | Terminal back to line mode with the cursor shown, no longer raw |
