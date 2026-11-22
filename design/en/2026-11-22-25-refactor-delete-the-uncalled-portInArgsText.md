# Delete the uncalled portInArgsText

## Direct cause

`space.ts` carried a `portInArgsText(text: string)` that takes the argument text, runs `splitArgsText`, then extracts `--port`.

A project-wide search confirms **only its own definition — zero call sites**.

What actually runs is `portInArgs(args: string[])` in `base/port.ts`, used by `applyPort` in `local.ts`. The two overlap in purpose but differ in signature:

| Location | Signature | In use |
|---|---|---|
| `space.ts` `portInArgsText` | `(text: string)` | no |
| `base/port.ts` `portInArgs` | `(args: string[])` | yes |

## Solution

Delete `portInArgsText`.

## Reasoning

**Keeping it is not merely dead weight; it misleads later edits.** In one round `portInArgs` in `base/port.ts` was changed from "take the first `--port`" to "take the last", matching the commander behaviour dsh uses. With both functions present, someone editing the unused one would see the change completed while behaviour did not move at all; conversely, someone fixing only the used one and leaving the other would lead the next reader to believe "first wins" is this project's rule.

**The test is import statements and call sites, not how many times the name appears as text.** This name appears once inside `space.ts` (its definition) and nowhere else in the project, so it is not the "no cross-file use but still used inside its own file" case — it is dead code.

## Verification

| Check | Result |
|---|---|
| Occurrences of `portInArgsText` across the project | 0 (after deletion) |
| `portInArgs` in `base/port.ts` still used by `local.ts` | yes |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
