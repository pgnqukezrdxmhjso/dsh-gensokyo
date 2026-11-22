# Child processes settle once, and an option never takes a flag as its value

## Direct cause

Both are cases of behaviour drifting silently when input does not have the expected form.

**1. Neither `run` had a one-shot settlement guard.** `captureRunner` and `inheritRunner` listen for both `error` and `close`, each resolving on its own:

```ts
launched.on('error', (error: Error) => {
  resolve({ kind: 'failed', detail: error.message })
})
launched.on('close', (code: number | null) => {
  if (code === 0) resolve({ kind: 'ok', detail: '' })
  else resolve({ kind: 'failed', detail: `退出码 ${...}` })
})
```

A failed spawn fires both. Measured:

```
event order: error: spawn ... ENOENT -> close: code=-4058
resolve called: 2 times
```

A promise honours only the first, so **the result stays correct**. But `naming.ts` in the same project already documents "use `settled` so only the first counts"; these two did not.

**2. `parseArgs` accepted the next option as a value.**

```ts
if (value === undefined || value === '') {
  throw new Error(`${arg} 缺少值`)
}
```

Only emptiness was checked, so:

| Input | Before | Problem |
|---|---|---|
| `-t -r` | "`-t` requires `-r`" | the user did pass `-r`; the message points at the wrong thing |
| `--root --cwd x` | "unrecognized argument: x" | `--cwd` was eaten as `--root`'s value |
| `-r -t -r` | `target = '-r'`, **no error** | a flag silently accepted as an instance name |

The third is worst: no error at all, and the manager later looks for an instance named `-r` while the user has no idea he omitted a name.

## Solution

Extract a one-shot settler shared by both `run`s:

```ts
function onceSettler(resolve: (outcome: RunOutcome) => void): (outcome: RunOutcome) => void {
  let settled = false
  return (outcome: RunOutcome): void => {
    if (settled) return
    settled = true
    resolve(outcome)
  }
}
```

Add one condition to the value check in `parseArgs`:

```ts
if (value === undefined || value === '' || value.startsWith('-')) {
  throw new Error(`${arg} 缺少值`)
}
```

## Reasoning

**A correct result is not correct code: `settled` states which outcome counts.** The second `resolve` is a no-op at runtime, but a reader facing two parallel `resolve` calls cannot tell which wins without first knowing that promises honour only the first. Writing it out makes the code self-explanatory.

**Both sites must share one implementation because they express one rule.** I first wrote the closure twice, once per `run`, and `sonarjs/no-identical-functions` rejected it:

```
x sonarjs(no-identical-functions): Update this function so that its implementation
  is not identical to the one on line 70.
```

The rule is right: a guard duplicated verbatim will eventually be fixed in one place only.

**An option value cannot start with `-`, so this is safe to decide outright.** Instance names allow only letters, digits, underscores and hyphens (enforced by `isValidName`), and paths begin with a separator or a drive letter on both Windows and Unix. A leading `-` therefore always means "the user omitted the value", never "there is a legitimate value beginning with `-`".

**Report a missing value rather than an invalid one, because the user's action is to supply one.** "`-t` is missing a value" tells him to write a name after it; "`-r` is not a valid instance name" first makes him work out that he omitted a name.

## Additional benefit

A joined form like `--root --cwd x` now fails on `--root` immediately, instead of consuming a wrong value and then reporting an unrelated error against `x`.

## Verification

| Input | Before | After |
|---|---|---|
| `-t -r` | "`-t` requires `-r`" | "`-t` is missing a value" |
| `--root --cwd x` | "unrecognized argument: x" | "`--root` is missing a value" |
| `-r -t -r` | `target: '-r'` | "`-t` is missing a value" |
| `-t myinstance -r` | works | works |
| `-r -t dsh` | works | works |
| `-r --root D:/p -t a` | works | works |
| `-r -- -t x` | forwards `['-t','x']` | same (nothing parses after `--`) |
| `--root '' -r` | "`--root` is missing a value" | same |

| Child process case | Result |
|---|---|
| Command does not exist | `{kind:'failed', detail:'spawn ... ENOENT'}`, `settle` takes effect once |
| Normal exit | `{kind:'ok'}`, output captured in `chunks` |
| Non-zero exit code | `{kind:'failed', detail:'退出码 3'}` |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
