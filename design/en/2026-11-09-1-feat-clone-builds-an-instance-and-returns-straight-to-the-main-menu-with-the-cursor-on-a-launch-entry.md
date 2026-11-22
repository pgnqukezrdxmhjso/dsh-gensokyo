# Clone builds an instance and returns straight to the main menu with the cursor on a launch entry

## Direct cause

After a clone auto-creates the default instance, the user is still on the tag submenu and has to press `Q` once to get back, then arrow down to the entry that was just created. What they just did was "bring a whole environment up from nothing", and the only thing they want next is to launch it; parking them on a "what else can this tag do" level makes them climb out by hand.

The log view also used to require one more keypress to close: that pause is for "read a chunk of output", but here the user pressed "clone and build", not "show me the log", so the extra step buys nothing.

## Solution

1. `LogView` gains `finish()`: it settles the log view and closes it without waiting for a keypress. It shares the same teardown with `close()`, differing only in not letting user input pick the destination.
2. `VersionController.cloneTag` calls `view.finish()` instead of `view.close()` once an instance was auto-created, then writes the `cloneAutoSpace(...)` line and returns `'toMain'`.
3. `VersionController` gains the field `pendingLaunchKey` and `markPendingLaunchKeyConsumed()`; creating an instance records either `desktop:<instance>` or `launch:<instance>:web` depending on whether the desktop build was produced.
4. `MenuController.menuLoop` takes `markPendingLaunchKeyConsumed()` once per round and uses it as the starting entry only when the cursor is not yet positioned (`cursor.key === undefined`).

## Reasoning

**Leave a pending cursor position rather than adding a menu parameter.** `menuLoop` works by returning up a level in a loop, so a parameter would have to thread through every layer it passes; the cursor position is already something it handles at the top of each round (see `listCursor`), so putting it there costs two lines.

**Only use it while the cursor is unpositioned.** Once the user has moved the cursor inside the menu themself, the preset position is stale; overriding unconditionally would drag it back.

**Desktop build parks on the desktop entry, otherwise on web.** An instance's bound profile is `web`, and when the desktop build exists `desktop` is its default launch (see `desktopEnabled` in `createSpace`). Either way the cursor lands on the entry where Enter launches it.

## Verification

| Case | Teardown |
|---|---|
| Clone succeeded, instance created, desktop built | No keypress; back to the main menu with the cursor on `desktop:<instance>` |
| Clone succeeded, instance created, no desktop | No keypress; back to the main menu with the cursor on `launch:<instance>:web` |
| Clone succeeded, no instance created | Still the log view; `q` or Enter picks the destination |
