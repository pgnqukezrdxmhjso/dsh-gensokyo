# Extract the shared exit-event handling of the two log runners

## Direct cause

The `run` methods of `captureRunner` and `inheritRunner` each contained a verbatim copy of the exit-event handling:

```ts
launched.on('error', (error: Error) => {
  settle({ kind: 'failed', detail: error.message })
})
launched.on('close', (code: number | null) => {
  if (code === 0) settle({ kind: 'ok', detail: '' })
  else settle({ kind: 'failed', detail: `退出码 ${code === null ? '未知' : String(code)}` })
})
```

The two copies were identical character for character. The only difference between the runners is `stdio`: one uses `['ignore', 'pipe', 'pipe']` and collects output into `chunks`, the other uses `'inherit'` and hands the terminal over directly.

The problem with the duplication: the exit-code wording (`退出码 ${...}`) and the rule "report unknown when `code === null`" existed twice. Changing that sentence later (to something clearer, or to include a signal name) means remembering both places, and the one that gets missed gives no indication at all.

## Solution

Extract a named function, placed beside the existing `onceSettler`:

```ts
function attachExitEvents(launched: ChildProcess, settle: (outcome: RunOutcome) => void): void {
  launched.on('error', (error: Error) => {
    settle({ kind: 'failed', detail: error.message })
  })
  launched.on('close', (code: number | null) => {
    if (code === 0) settle({ kind: 'ok', detail: '' })
    else settle({ kind: 'failed', detail: `退出码 ${code === null ? '未知' : String(code)}` })
  })
}
```

Each `run` now has one call:

```ts
attachExitEvents(launched, settle)
```

## Reasoning

**This logic has nothing to do with where the output goes; it is about how a child process ends.** The ordering of `error` and `close`, the meaning of `code === null`, and how to describe an exit code are general child-process semantics. The two runners cannot reasonably disagree on them, so the overlapping part is one thing rather than two implementations that happen to match.

**It sits beside `onceSettler` because the two are a pair.** `onceSettler` guarantees "only the first outcome counts"; `attachExitEvents` is "which two events feed it". Reading them together makes the pair obvious, without having to assemble it from two `run` bodies.

**The two `spawn` argument sets stay separate.** `stdio` is the essential difference: a pipe collects output, `inherit` hands the terminal over. Extracting it too would turn the call sites into a pile of boolean switches, which is harder to read.

**The benefit is "one edit keeps both in sync", not "six fewer lines".** Six lines are worth little on their own; the value is that this sentence now has a single copy, and the number of copies determines the chance of missing one during a change.

## Verification

The three exit cases for `captureRunner` (run for real after the change):

| Case | `kind` | `detail` |
|---|---|---|
| Normal exit (`exit 0`) | `ok` | `""` |
| Non-zero exit (`exit 3`) | `failed` | `"退出码 3"` |
| Command not found | `failed` | non-empty (the `spawn` error message) |

`output()` also received the child output (`hello`) correctly.

`inheritRunner`'s `run` behaves exactly as before: `stdio: 'inherit'` unchanged, exit events go through the same `attachExitEvents`.

| Check | Result |
|---|---|
| Occurrences of the `close` listener in the file | 1 (was 2) |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
