# Do not compute one number two ways; unify several checks and field placements

## Direct cause

Four sites had two ways of expressing one thing.

**1. `pageStepOf` numbers entries differently from the library.**

```ts
for (const [index, choice] of choices.entries()) {
  const cost = choiceRows(choice, index + 1, columns)   // array index + 1
```

The library numbers entries as `index + 1 - separatorCount`, counting **only visible entries**. The comment inside `selectFrom` in the same file (lines 595-597) already records this, but `pageStepOf` used the other convention.

For lists containing separators the two numbers differ by the number of separators:

| Location | Numbering |
|---|---|
| `pageStepOf` (before) | array index + 1, separators consume a number |
| library rendering | only business entries |

One extra digit narrows the label by one column. Only when a label sits exactly on the wrap boundary does this add a row, which then makes `selectable` one short and the page step one item short.

**2. Three JSON checks lacked `Array.isArray`.**

`state.ts`, `space.ts` and `base/github.ts` each had only `parsed === null || typeof parsed !== 'object'`, while four other sites in the project already carried `Array.isArray`. None of them misbehave (an array has none of those fields, so the later checks yield `undefined`), but one thing should have one form.

**3. Two fields in `terminal.ts` sat between methods.**

```
190| takeOverRawMode(): void { ... }
201| private rawTakenOver = false      <- field
204| private rawOriginal: ...          <- field
286| restoreTerminal(): void { ... }
```

**4. `eraseOwned` and `pruneStale` returned values nobody used.**

```ts
private eraseOwned(): boolean {
  if (this.ownedRows === 0) return true    // branch 1
  ...
  return true                               // branch 2
}
```

Both branches return `true`, and neither call site reads it. `pruneStale` returned a removed count that its only caller discarded.

## Solution

Number entries by visible-entry ordinal:

```ts
const cost = choiceRows(choice, selectable + 1, columns)
```

Unify the JSON check:

```ts
if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return ...
```

Move the fields to the top of the class body; make both functions `void`.

## Reasoning

**One number computed by two algorithms in one project is the root of this class of defect.** `pageStepOf` and the library each compute "how many rows the n-th entry takes"; both are reasonable alone, but together they are off by the separator count. The fix is to make the former follow the latter — the latter is external library behaviour this manager can only follow.

**One check should have one form even when the current results agree.** The sites missing `Array.isArray` are correct only because "nothing downstream happens to iterate the value". If someone adds `for (const x of parsed)`, an array becomes an iterable that expands, and the omission lets that change go unnoticed.

**The layout of fields and methods is itself a declaration.** Two fields between `takeOverRawMode` and `restoreTerminal` lead a reader scanning to them to assume they belong to that group of methods. Moving them costs one edit and saves every new reader a confusion.

**A return value that is always the same is misleading.** `eraseOwned(): boolean` implies a "failed to erase" branch exists, while two `return true` statements say it does not. As `void`, its job is only "erase the region".

## Verification

### `pageStepOf` numbering

10 entries plus 2 separators, labels 30 columns wide:

| Columns | `selectable` before | After |
|---|---|---|
| 34 | 9 | 9 |
| 35 | **9** | **10** |
| 36 | 10 | 10 |

### JSON check consistency

| Location | After |
|---|---|
| `desktop-state.ts` | present |
| `plugins.ts` | present |
| `profiles.ts` (two sites) | present |
| `space.ts` | present |
| `state.ts` | present |
| `base/github.ts` | present |

All 7 agree.

### Fields and return values

| Item | Result |
|---|---|
| Fields in `terminal.ts` | 4 together at lines 51-65 |
| `eraseOwned` signature | `void` |
| `pruneStale` signature | `Promise<void>` |

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
