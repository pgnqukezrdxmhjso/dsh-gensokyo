# Walking up for the base folder must confirm versions is a directory

## Direct cause

`detectBaseRoot` walks up from the launch location and takes the first directory containing `versions/`:

```ts
if (existsSync(join(dir, 'versions'))) return dir
```

`existsSync` only reports whether the path exists, and a **regular file** of the same name counts as existing.

The consequence chain:

1. An ancestor directory happens to contain a file named `versions` (a data file or an export, both plausible names)
2. The walk stops there and treats it as the base folder
3. `versionsRoot()` returns `join(that directory, 'versions')` — a **file path**
4. `readdirSync(root)` in `listLocalVersions` throws `ENOTDIR`
5. The exception reaches the top of `main.ts` and the process exits with code 1

Measured:

| Actual type of `versions` | `existsSync` | `statSync().isDirectory()` |
|---|---|---|
| Directory | true | true |
| Regular file | **true** | false |
| Absent | false | false |

## Solution

A small type-checking helper, used by `detectBaseRoot`:

```ts
function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}
```

`readdirSync` in `listLocalVersions` gains its own `try` as a second line of defence — the path may be replaced by a file or locked between the check and the enumeration.

## Reasoning

**"Exists" and "usable as a directory" are two different facts, and this code needs the second.** `existsSync` answers "is there something at this path"; it does not answer "can this thing be treated as a directory". Anywhere the next step is a `readdir`, a write into it, or joining a child path, the test has to be the second one.

**The failure surfaces far from its cause, which is what makes it expensive to diagnose.** The user sees "it crashes on startup", the stack points at `readdirSync` raising `ENOTDIR`, and the real problem is a file of that name somewhere in an ancestor directory. Three layers sit in between — the walk, the path join, the version enumeration — so the message cannot be traced back.

**Walking up is a guess, and a wrong guess should degrade rather than crash.** The function's job is to infer which tree the user probably works in, and an inference carries no authority. Falling back to the launch location and creating a fresh tree there is already its designed fallback; meeting a file of that name should therefore continue upward or take the fallback, not accept it and crash on the next step.

**The second line of defence cannot be dropped, because the filesystem changes underneath.** One function call separates the check from the enumeration, and another process modifying the tree (a branch switch, a cleanup script, a sync tool) has enough of a window to change the type. The first line catches the common case; the second guarantees no exception reaches the top.

## Verification

| Actual type of `versions` | `detectBaseRoot` result |
|---|---|
| Directory | returns it (normal) |
| Regular file | keeps walking up (before: accepted it) |
| Absent | keeps walking up, returns the launch location at the root |

| Case | Before | After |
|---|---|---|
| An ancestor has a `versions` file | `readdirSync` raises ENOTDIR, exit code 1 | starts normally |
| `versionsRoot()` replaced by a file after the check | exception reaches the top | empty list, treated as no local versions |
| `npx tsc --noEmit` | | 0 errors |
| `npx oxlint src` | | 0 warnings, 0 errors |
| `pnpm run build` | | passes |
| `pnpm verify` | | all 11 checks pass |
