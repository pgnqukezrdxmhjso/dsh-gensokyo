# The clone choices drop the redundant cancel and the question returns to written form

## Direct cause

Measured by the user, the list read:

```
? 克隆 v0.2.2-rc.1 之后做什么?
❯ 1. 构建本体
  2. 构建本体和客户端
  3. 不构建
  4. 取消
  5. Q 返回
```

Two problems: the question "之后做什么" is colloquial, and "取消" has the same outcome as "Q 返回".

## Solution

`CLONE_CANCEL` and its `cancel` branch are gone, leaving three choices; the question became "克隆 <版本> 后构建哪一部分?".

## Approach

**"Cancel" and "back" cannot sit side by side.** Every list gets a "Q 返回" appended by `askChoice`, which already means "not cloning"; adding "取消" makes the user take the same decision twice in one place, since both land back on the tag list. A fourth item is not a fourth capability, only a fourth choice. My earlier reason for splitting them — "cancelling should return cleanly" — does not hold, because "back" already returns cleanly.

**Questions use written form.** "之后做什么" is colloquial, while the other questions in the interface follow written patterns such as "是否…" and "…哪一部分".

## Measured

Question and choices now read:

```
克隆 v0.2.2-rc.1 后构建哪一部分?
  1. 构建本体
  2. 构建本体和客户端
  3. 不构建
  4. Q 返回
```
