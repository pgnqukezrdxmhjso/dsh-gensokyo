# Terminal width measurement gains colon sub-parameters and the extension planes

## Direct cause

Two ranges were too narrow, and both make the "how many rows does this line occupy" estimate drift from reality.

**1. The ANSI regex omits the colon.** `ANSI_PATTERN`'s CSI parameter set is `[0-9;?]*`, while true-colour sub-parameters are separated by colons:

```
ESC[38:2::255:0:0m
```

One missing colon leaves the whole 17-character sequence unmatched. It stays in the "text with escapes removed" and is measured as ordinary characters.

A line reading `build succeeded` (a true 15 columns):

| Columns | Rows before | Rows after | Correct |
|---|---|---|---|
| 40 | 1 | 1 | 1 |
| 20 | 2 | 1 | 1 |
| 10 | 3 | 2 | 2 |

**2. The lowest wide-character range above U+20000 was missing.** The two-column ranges stopped at `0x1f9ff`, while the CJK Extension B plane (rare Han characters) starts at `0x20000`:

| Character | Code point | Before | After |
|---|---|---|---|
| `𠮷` | U+20BB7 | 1 | 2 |
| First of Extension B | U+20000 | 1 | 2 |

## Solution

```ts
// add the colon to the parameter set
String.raw`\u001B\[[0-9;:?]*[ -/]*[@-~]`

// add the extension plane to the width ranges
|| (code >= 0x20000 && code <= 0x3fffd)
```

## Reasoning

**The two errors push in opposite directions but produce the same symptom.** The colon makes widths **too large** (an escape sequence measured as visible text); the extension plane makes them **too small** (two columns counted as one). The estimate decides how tall the owned region is recorded: too large pads with surplus blank rows, too small makes the frame shorter than reality. Either way the final newline pushes the cursor past the last row, scrolling the screen, and once the top row enters the scrollback it can never be erased.

**The colon belongs in the parameter set, not in a second alternative pattern.** The two forms are two syntaxes of the same sequence class. Matching them separately produces two near-identical rules, and a later change will miss one.

**The upper bound is `0x3fffd` rather than the end of the code space.** This range holds rare Han characters and some symbols, all displayed two columns wide; beyond it, up to `0xE0000`, lies a non-displaying reserved area that must not count.

**Both gaps come from writing ranges from the common cases.** Listing the familiar ranges (CJK base, Hangul, fullwidth) is the natural thing to do, and both the extension planes and the colon syntax belong to the part known only to people who have met it. Fixing that means checking what the syntax itself permits, not only the samples at hand.

## Verification

| Case | Result |
|---|---|
| `ESC[38:2::255:0:0m` at 20 columns | 1 row (2 before) |
| `ESC[38;2;255;0;0m` at 10 columns | 1 row |
| `ESC[38:2::255:0:0;48:2::0:0:0m`, multiple colon segments | 1 row |
| `𠮷` / first of Extension B | 2 columns (1 before) |
| CJK base `一` / Hangul `한` / fullwidth `Ａ` | 2 columns (unchanged) |
| Halfwidth `a` | 1 column |
| `\r` | 0 columns |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
