# A blocked delete of the default instance stays on the instance submenu

## Direct cause

Choosing "删除" in the instance submenu while that instance is the default showed "默认实例不可删除", but pressing Enter dropped straight back to "实例管理" instead of staying on the level the user was on.

## Solution

In `manageSpace` (`controllers.ts`), that blocked branch changes from `return` to returning for `toMain` and `interrupted` as before, and `continue`ing otherwise.

## Reasoning

**Being blocked is not a terminal action, so it must not take the terminal-action path.** In the same block, "delete succeeded" uses `return` correctly — that instance no longer exists, so the instance submenu has nothing to show. When the delete is blocked the instance is still there, and the user most likely wants to unset the default first and then delete, or simply pressed the wrong entry; dropping a level forces them to re-enter the instance and find that entry again.

**Both escape hatches stay.** `Ctrl+H` must still reach the main menu and a double `Ctrl+C` must still exit; neither should be overridden by staying put.

## Verification

| Case | Result |
|---|---|
| Choose "删除" on the default instance | Shows "默认实例不可删除"; after Enter the instance submenu is still on screen |
| Choose "删除" on a non-default instance and confirm | Deleted; after Enter it returns to "实例管理" (unchanged) |
| Press `Ctrl+H` while blocked | Returns to the main menu |
