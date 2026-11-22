# Desktop readiness moves to the version, presentation text moves to its own file

## Immediate cause

Whether the desktop was prepared was stored in the instance's `space.json`. But what gets prepared — build artifacts, the runtime, the Electron binary — all live inside the version directory, independent of any instance. When two instances bind the same version, instance A finishing a full preparation left instance B still marked "not ready", so B ran it again; and when an instance was deleted and recreated, the artifacts remained while the fresh instance's flag was `false`, so the work happened once more for nothing. The build entry itself sat on the wrong layer too: it lived in the instance's desktop submenu while building the version.

## Solution

New `src/desktop-state.ts` records readiness per version in `manager/desktop.json` through `isReady`, `markReady`, and `forget`; `space.ts` drops `ready` and `setDesktopReady` from `DesktopConfig` and extracts `handDefaultBack` to hand the default launch back to a profile; `controllers.ts` moves the build submenu from the instance to version management (`VersionController.desktopBuildMenu`), leaving the instance desktop submenu with enable/disable, set default, and delete data; new `src/text.ts` collects the desktop, proxy, and mirror presentation text so the three consuming files hold no literals.

## Reasoning

**Readiness is stored per version because what gets prepared belongs to the version directory.** The reason is not tidiness but that binding several instances to one version should require preparing it once: the artifacts sit under `versions/<version>/` and instances only hold a reference. Leaving the flag on the instance forces the second instance through the whole flow again, wasting tens of seconds to minutes; deleting and recreating an instance loses the flag while the artifacts remain.

**Record the outcome of the run, not the presence of artifact files.** The artifact layout is an internal dsh convention (`.desktop-build/targets/win-x64/runtime/...`, `node_modules/.pnpm/electron@*/dist/electron.exe`, `apps/desktop/lib/main.js`), and probing it would copy a structure that changes into this tool's own criteria — one path adjustment in dsh makes every judgment wrong. Only the fact "that full build succeeded once" is trusted here. An unreadable file, a missing entry, or a malformed one all read as not ready: the worst outcome is one redundant preparation, never a failure handed to the caller.

**The build entry follows the object being built.** What gets built are artifacts in the version directory, so the entry lives in version management: selecting a version now offers "Build / Rebuild", "Build desktop", and "Delete". The instance keeps only the choice of whether to use it — enabled, default.

**Not ready offers only the full flow; the three single steps appear once ready.** Not being ready means more than one thing is missing (artifacts, runtime, and Electron are not necessarily all present), and re-running any single step still leaves nothing launchable — listing them implies that would suffice. Single steps matter after readiness: having changed the mirror or cleared the Electron cache, the user wants to rerun just the affected step rather than starting over.

**The instance keeps no build entry.** Launching while not ready runs the full preparation automatically, so a user starting from the instance never needs to build by hand first; keeping an entry as well would be a second route to the same action, with both routes needing their own wording and hints maintained.

**"Desktop" becomes the `DESKTOP_TITLE` constant instead of appearing in a dozen literals.** The word shows up in menu items, list marks, log titles, and error messages; renaming it by hand-search leaves one missed spot and two names for one thing on the same screen. It is defined once and everything else composes from it.

**Supplementary notes that only restate context are gone.** "The previous default profile was cleared" and "it will be regenerated on the next launch" tell the user either what they just saw in the menu or what the next action makes obvious; keeping them is noise. One line stating the result of setting the default or deleting data is enough.

**Colloquial phrasing became written phrasing, with the actor put back in place.** "The instance's config cannot be read" makes the config the actor when in fact the reading failed, so it became "Reading the config of instance X failed". The same applied to "cannot find apps/desktop", "Electron did not provide an executable path", "marked as default", and "this step is done" — now "is missing", "failed to obtain", "is still the default launch target", and "this step is complete".

**Text names no operating system.** It used to say "Windows Settings → Network & Internet → Proxy → Manual proxy setup" and "Windows system proxy". The first points at a path that does not exist on macOS or Linux; the second is more fundamental: `readRegistryProxy()` begins by returning undefined when `process.platform !== 'win32'`, so non-Windows platforms only ever use environment variables and that option does not exist for them. Both became no guidance at all, plus the general name "system proxy settings".

**Disabling the desktop, or binding a version without `apps/desktop`, hands the default launch back to a profile.** `-r` has exactly one target, and pointing it at an unreachable path means having no target. Allowing those states to exist would force `-r` to write an error message for each; a message does not solve the problem, since the user still has to go into the menu and fix it. Eliminating the state where it is produced costs less than recognizing it where it is consumed, and the two corresponding checks in the `-r` branch disappear with it, leaving no unreachable code.

**Impossible states created by hand-editing the config get no defence.** `space.json` is user-editable and a broken field should not stop the manager from opening — that is the established handling. Likewise, hand-editing to "desktop is default but the version has no `apps/desktop`" and running `-r` reaches `desktop.launch`, where `writeStartScript` finds no `dev.ts` and returns undefined, falling back to the original script path handed to node, ending in `Cannot find module '...apps/desktop/scripts/dev.ts'`. The path is complete and a moment's inspection shows the desktop is missing; adding a check for that one hand-edit case costs more branches than it earns.

## Additional benefit

`text.ts` separates presentation text from logic files, so adding internationalization later means handling one file instead of hunting for quotes across two thousand lines of `controllers.ts`.
