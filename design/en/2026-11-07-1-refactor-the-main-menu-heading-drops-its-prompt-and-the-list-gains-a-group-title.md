# The main-menu heading drops its prompt and the list gains an "实例" group title

## Direct cause

Two things.

**First, "选择实例或功能" in the heading was redundant.** The list's first section is already "select to launch", so that sentence restated what the list already said; without it the parenthesised path and version conclusion follow the colon and read as one sentence.

**Second, the main menu needed a group title marking what the first section is.** The `instance(version)：profile` rows at the top sit among the management entries and settings, and only reading them reveals that they behave differently.

## Solution

1. `mainMenuTitle`'s primary part became `主菜单：`, with the parenthesised detail directly after the colon: `主菜单：（<路径>；<版本结论>）`.
2. `askChoice` gains a `heading` parameter, carried by a `Separator` (which is likewise unselectable and excluded from numbering).
3. The main menu passes `'实例'` as that heading when launch entries exist; the row's own rules are what separate it from the entries below. One further divider follows the launch entries (`dividerAfter` gets one position). With no launch entries neither the heading nor that divider is drawn.

## Approach

**The group title rides on a `Separator` rather than being drawn directly.** The library treats a `Separator` exactly as it treats a divider: unselectable, skipped by the arrow keys, and subtracted from numeric jumps via `separatorCount`. Drawing the row by hand would require separately answering how many rows it occupies and how paging accounts for it, and it would not line up with the library's render order.

**The heading's rules and the divider are two different things.** The former says "what this section is" on the same row as its content; the latter merely separates two sections and carries no text. They are therefore not merged into one kind of entry.

**The heading is not drawn when there are no launch entries.** It would sit against the top of the list with nothing beneath it and look like a mistake.

## Measured

| Case | List |
|---|---|
| launch entries present | `── 实例 ──` heading row / launch entries / divider / spaces, versions, launcher, settings / Q 返回 |
| no launch entries | spaces, versions, launcher, settings / Q 返回 |

Heading: with a version conclusion it is `主菜单：（D:\data\code\deepseek-harness；发现新版本：v0.2.1-rc.2 -> v0.2.2-rc.1）`; without one it is `主菜单：（D:\data\code\deepseek-harness）`.
