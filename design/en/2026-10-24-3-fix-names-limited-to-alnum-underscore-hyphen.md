# Restrict instance and profile names to letters, digits, `_`, and `-`

## Direct cause

The user asked for a stricter naming rule outright: "实例名和profile名只允许 字母数字_- 得了".

The previous rule was a blacklist: reject the empty string, `.`, `..`, path separators, plus the Windows illegal characters `< > : " | ? *` and control characters. That approach had already proven leaky — the previous round's `:Q` slipped through it, was submitted as a name, and crashed dsh in `mkdtemp`.

## Solution

- `environment.ts` swaps the blacklist for a whitelist `VALID_NAME = /^[A-Za-z0-9_-]+$/` exported as `isValidName`; `nameHasIllegalChars` and `ILLEGAL_NAME_CHARS` are deleted.
- `isValidName` additionally rejects Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `CONIN$`, `CONOUT$`, `COM1`-`COM9`, `LPT1`-`LPT9`).
- `spaceNameAvailable` and `profileNameAvailable` now call only `isValidName` for characters, keeping their own business rules (duplicate names, built-in profile names, `node_modules`).
- Messages now state the rule positively: "只能用字母、数字、下划线、连字符".

## Approach

The whitelist replaces the blacklist because a blacklist cannot be complete. Both instance and profile names double as directory names, and "which names cannot be created as directories on the target filesystem" is not an enumerable character set: beyond the illegal characters there are trailing spaces and dots (which Windows silently strips, leaving configuration and directory disagreeing) and reserved device names like `CON` and `NUL` (perfectly legal characters, yet `mkdir CON` reports "参数错误" on Windows, verified by probe). Every gap landed on dsh's `mkdtemp`, whose message contains only a path and no hint that the name was wrong, while the user had merely typed a few characters. A whitelist shuts that whole class out at once, costing only names nobody would actually want for an instance.

Reserved device names must be rejected separately because they pass the whitelist: `CON` is all letters. This cannot be left to "users would not pick such a name" — `aux` and `nul` are natural abbreviations and look completely ordinary while typing. The check uppercases before comparing because Windows treats device names case-insensitively; `con` fails exactly like `CON`. Windows also reserves superscript forms such as `COM¹`, but `¹` is outside the whitelist, so listing 1-9 suffices without widening the list.

`isValidName` stays in `environment.ts` rather than `profiles.ts` for the same reason as the previous round: `profiles.ts` already imports `space.ts`, so exporting it back to `space.ts` would create a cycle, whereas `environment.ts` is the shared lower layer both depend on. This round replaces that function in place, so the dependency direction is unchanged.

The `:q` quit signal is unaffected by the tightening: `askText` checks `isExitSentinel` **before** handing the text to `validate`, so `:q` is not rejected for "containing `:` is not a legal name". That ordering was fixed in the previous round; this round only updates the comment's justification from "a real name never starts with `:`" to the whitelist.
