# The default instance can be unset, and `-r` reports clearly when there is none

## Direct cause

Two things.

**One: "已是默认实例" was an entry that did nothing when selected.** It stayed selectable in the instance submenu, but choosing it produced no effect — the user presses it and is simply confused.

**Two: once the default flag was set there was no way back.** The only way to change it was to have "设为默认实例" override it, and there was no way to have no default at all.

## Solution

1. `text.ts`: `SPACE_ALREADY_DEFAULT` (already the default) becomes `SPACE_UNSET_DEFAULT` (取消默认); `SPACE_SET_DEFAULT` shrinks from "设为默认实例" to "设为默认".
2. `space.ts` gains `unsetDefaultSpace(name)`, which clears that one instance's flag.
3. `defaultSpace()` in `space.ts` drops the "fall back to the first one when none is marked" rule and only recognises `isDefault === true`.
4. `manageSpace` in `controllers.ts`: the entry reads "设为默认" or "取消默认" depending on the current state, and the `action === 'default'` branch toggles between setting and unsetting, then `continue`s straight to a menu refresh without writing a result line.
5. `text.ts`: `RUN_NO_SPACE` changes from "还没有任何实例，无法启动" to "没有默认实例，无法启动", with the hint updated to match.

## Reasoning

**Model it as the same kind of toggle as "固定／取消固定" rather than adding a separate "取消默认" entry.** The label itself says what pressing it will do, so the user does not have to read the current state and then pick the right one of two entries; it also saves a row.

**No "已取消默认" result line.** The menu label already shows the new state on the next frame; a result line would restate it and then hold the screen until Enter is pressed.

**`defaultSpace()` no longer falls back to the first instance.** Keeping that fallback would make unsetting invisible on the instance whose name sorts first — its flag really is cleared, yet `-r` still launches it. The user believes the change took effect when it did not. Better for `-r` to report clearly and send the user to set one.

**The profile default still falls back to the first, and the two decisions differ.** A profile is a launch target inside the instance, so falling back stays within the instance and the user still sees their own environment; the default instance decides which instance `-r` launches, so falling back there erases the user's action.

**The "default instance cannot be deleted" check keeps testing `config.isDefault`.** After unsetting, that instance is no longer `-r`'s target, deleting it has no consequence, and no block is needed.

## Verification

| Case | Result |
|---|---|
| Instance is the default | The entry reads "取消默认"; selecting it clears the flag and the menu refreshes immediately |
| Instance is not the default | The entry reads "设为默认" |
| Run `-r` after unsetting | Prints "没有默认实例，无法启动" and "无参数启动管理器 -> 实例管理 -> 设为默认" |
| Delete that instance after unsetting | Allowed (it is no longer `-r`'s target) |
