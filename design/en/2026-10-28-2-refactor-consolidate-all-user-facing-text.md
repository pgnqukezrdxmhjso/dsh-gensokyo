# All user-facing text consolidated into text.ts

## Immediate cause

The previous round collected only the desktop and proxy/mirror text into `text.ts`, leaving the rest of the interface wording scattered across logic files: `controllers.ts` alone held 114 Chinese literals, with more in `logview.ts`, `prompt.ts`, and `local.ts`, plus a separate `keys.ts` for pager key hints. The same sentence was written repeatedly — "回车返回" in 29 places, "q 返回" in 4, "删除失败，目录仍然存在" in 2, "只用字母、数字、下划线、连字符" in 2 — so changing one phrase meant changing a dozen places, and one missed spot produced two names for the same thing on one screen.

## Solution

`text.ts` grows from 384 to 1217 lines and from 78 to 215 exports, organised by feature (main menu, version management, instance management, profiles, log view, launcher, launch and `-r`, confirmation, paging); the six items in `keys.ts` move in and that file is deleted, with `logview.ts` and `pager.ts` importing from `text.ts`; presentation text in `logview.ts`, `prompt.ts`, and `local.ts` all reference it.

## Reasoning

**Move only what users see; leave three categories in place.** Exceptions thrown for developers (`args.ts`'s `-t needs -r`) need no internationalization by rule; comments written into generated code (the `STUB` in `desktop.ts`) are never seen by users and are part of the artifact; `RunOutcome.detail` is data that callers compose into their own sentences. After the move, the remaining Chinese literals outside the text file drop from 186 to 7, all belonging to those three categories.

**Merging duplicates is about not diverging, not about tidiness.** With "回车返回" written 29 times, a change of wording means 29 edits; miss one and two paths give different hints. After merging, each phrase has exactly one source.

**Interpolated text becomes a function; fixed text becomes a constant.** A placeholder is only available at call time, and baking it into a template constant fixes the parameters here and now. This was settled last round and carries over.

**Colloquial phrasing became written phrasing, with the actor put back in place.** This is the bulk of the change: "没有可用的 tag" → "未找到可用的 tag", "找不到实例 X" → "未找到实例 X", "不能删除默认 profile" → "默认 profile 不可删除", "名字不能为空" → "名称不可为空", "出错" → "出现错误", "读不出本地版本号" → "未能读取本地版本号". More than tone changed: "不能删除默认 profile" reads like a refusal, when it actually states a rule, and "不可删除" puts it right.

**Two places that branched on display text were changed.** `manageProfile` used to keep the menu-label array and compare `items[picked.value - 1]` against constants to decide the branch. That makes visible text carry control flow: changing one character changes behaviour, and TypeScript cannot see the connection — no compile error, and the mistake only shows when someone picks the wrong action at runtime. It now stores `{ label, action }` per entry and branches on `action`, with an explicit `none` in `ProfileAction` instead of relying on falling through every branch.

**The leading " · " decoration goes through `bulletLine()`.** Several such continuation lines already existed as constants in `text.ts`, while `controllers.ts` still hand-wrote three templates. A single `bulletLine(text)` closes that gap so changing the decoration cannot update only part of it.

**`SPACE_NO_VERSION_HINT` stays private.** It is used only by the adjacent `spaceNotBuilt()`, and exporting it would offer outsiders a half-sentence that should never stand alone.

## Additional benefit

`text.ts` becomes the only file to touch: adding internationalization later means handling one file instead of hunting for quotes across two thousand lines of `controllers.ts`, and small fragment files like `keys.ts` no longer need maintaining.
