# The clone options use a heading instead of a question, and the leftover notice is gone

## Direct cause

Two copy problems.

**First, the clone options used a question** — `克隆 v0.2.2-rc.1 后构建哪一部分?` — while every other list at that level uses a heading ("版本管理：选择功能或版本", "实例管理：选择功能或实例"). A question reads like a different kind of surface.

**Second, the leftover notice was both unnecessary and mistimed**: `v0.2.2-rc.1 上次未克隆完，已删除残留目录并重新克隆` — the deletion happens before the clone starts, so "重新克隆" was written ahead of the clone it described.

## Solution

`cloneBuildConfirm` became `${versionName}：克隆选项`; `cloneStaleRemoved` and its call site in `cloneTag` are gone.

## Approach

**A heading matches the sibling lists.** This level's nature is "choose among the options for this thing", the same as version management and instance management, so it takes the same sentence form. Without the question mark, the items read as candidates under a heading: "v0.2.2-rc.1's clone options: build the runtime / build the runtime and client / do not build".

**The leftover notice should be removed entirely, not reworded.** Deleting the leftovers only restores the state to "not local", and the clone log the user sees next already says what is happening; a sentence in between reads like a report of an anomaly that was already handled, about something the user never asked to know.

## Measured

| Place | Current content |
|---|---|
| List heading | `v0.2.2-rc.1：克隆选项` |
| Leftover directory | no notice; deleted and re-cloned directly |
