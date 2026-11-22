# Changing the dsh version lists only versions with a desktop app and returns straight to the menu

## Direct cause

Two things, both on the "change the dsh version" path.

**One: after picking a version the user still had to press Enter.** The version was chosen and the configuration already written, yet a "修改成功" line sat on screen waiting for confirmation. The next menu's title already carries the new version number, so that line and the title say the same thing.

**Two: an instance with the desktop app enabled could switch to a version without it.** The desktop launch entry then pointed at a directory that does not exist; to avoid leaving that dead path, the code moved the "default launch is the desktop app" flag back to some profile and announced "默认启动已改回 xxx". The user chose a version and received a notification about something else.

## Solution

1. `changeSpaceVersion` drops the `waitEnter` after writing, returns `true` right after writing the config, and writes only "修改成功".
2. `pickBuiltVersion` gains a `requireDesktop` parameter that, when true, lists only versions that have `apps/desktop`.
3. `changeSpaceVersion` passes `config.desktop.enabled`; the instance-creation path passes nothing and is unaffected.
4. The previous `desktopGone` check, the `handDefaultBack` compensation and the `desktopDefaultMoved` notice are removed — those situations can no longer be reached.

## Reasoning

**Move the constraint before the choice instead of compensating afterwards.** Compensating requires first allowing a state that should not exist, then repairing it, then explaining the repair. In that whole sequence the user did one thing (pick a version) but was told about two, one of them unrequested. If those versions never appear in the list, there is no state to repair and nothing to explain.

**It has to be a filter, not an error after selection.** An error also arrives after the user has committed to an action, wasting that choice; with fewer entries the user simply sees "these are the options".

**Passing no `requireDesktop` keeps the old behaviour.** When creating an instance there is no desktop configuration yet, so "requires a desktop build" is meaningless there; the default of `false` leaves the creation path entirely unaffected.

**"修改成功" stays, without the version number.** The user picked that version one screen ago and the menu title shows it immediately; this line only confirms the action succeeded.

## Verification

| Case | Result |
|---|---|
| Change the version of an instance with the desktop app enabled | Only versions with a desktop app are listed; after selection it returns to the instance submenu without Enter |
| Change the version of an instance without the desktop app | Every built version is listed |
| No built version has a desktop app while the instance has it enabled | Reports "versions 下没有已构建的版本", unchanged |
| Pick a version when creating an instance | Every built version is listed (unaffected by the new parameter) |
