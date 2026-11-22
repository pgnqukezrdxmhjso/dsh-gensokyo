# The two names extracted from a GitHub spec pass a character whitelist

## Direct cause

`githubSlug` uses four regular expressions to extract `owner` and `repo` from a spec, and `[^/]+` permits any non-slash character. The result is assembled into an address:

```
https://raw.githubusercontent.com/<owner>/<repo>/HEAD/package.json
```

After URL parsing, a malformed name redirects the address elsewhere. Measured:

| Input | Extracted | Parsed address |
|---|---|---|
| `github:owner/..` | `owner` / `..` | `raw.githubusercontent.com/HEAD/package.json` (the repo name is consumed) |
| `github:owner/.` | `owner` / `.` | same |
| `github:owner/repo?x=1` | `owner` / `repo?x=1` | the path stops at `/owner/repo`, `?x=1` becomes the query |

Both **quietly query a different address**: no error, only a version number belonging to something else, or a 404 treated as "not found".

The second is the more likely in real input: writing a dependency with a trailing `?` is a common habit.

## Solution

All four regular expressions hand their result to one validator:

```ts
function slugOf(owner: string | undefined, repo: string | undefined): string | undefined {
  if (owner === undefined || repo === undefined) return undefined
  const allowed = /^[A-Za-z0-9._-]+$/
  if (!allowed.test(owner) || !allowed.test(repo)) return undefined
  // `.` and `..` are not repository names, yet they satisfy the whitelist above, so they are
  // rejected separately: they change the URL's path level.
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return undefined
  return `${owner}/${repo}`
}
```

## Reasoning

**GitHub account and repository names have a defined character set, so anything outside it is a malformed spec.** Account names allow letters, digits and hyphens; repository names additionally allow underscores and dots. A `?`, a space or a `#` therefore does not indicate "an unusual repository name" but a broken input. Judging it unextractable is closer to the truth than assembling a wrong address.

**`.` and `..` need their own rejection because they satisfy the whitelist.** Both consist only of dots, so they pass the character test, yet as path segments they carry special meaning and replace the previous level. This is the class of "legal characters, dangerous semantics" that a whitelist cannot catch.

**Returning undefined rather than throwing, because "unextractable" already has a destination in this call chain.** `githubVersion` sees undefined and skips to the next plugin, the same behaviour as "the network is down". A dedicated exception type would only add a branch to the caller without telling the user anything more.

**One validator for all four regular expressions, because the cut-off point is identical.** They differ only in how they strip the two names out of the various forms; what happens to the parts afterwards is exactly the same. Written separately, a future character-set rule would have to be applied four times.

## Verification

| Input | Before | After |
|---|---|---|
| `github:owner/repo` | `owner/repo` | `owner/repo` |
| `github:owner/repo.git` | `owner/repo` | `owner/repo` |
| `github:my-org/my_repo.js` | `my-org/my_repo.js` | `my-org/my_repo.js` |
| `github:owner/repo#frag` | `owner/repo` | `owner/repo` |
| `github:owner/..` | `owner/..` | undefined |
| `github:owner/.` | `owner/.` | undefined |
| `github:owner/repo?x=1` | `owner/repo?x=1` | undefined |
| `github:own er/repo` | `own er/repo` | undefined |
| `git@github.com:owner/repo.git` | `owner/repo` | `owner/repo` |
| `git+https://github.com/owner/repo` | `owner/repo` | `owner/repo` |
| `https://github.com/owner/repo` | `owner/repo` | `owner/repo` |
| `https://github.com/owner/repo/tree/main` | undefined | undefined |
| `npx tsc --noEmit` | | 0 errors |
| `npx oxlint src` | | 0 warnings, 0 errors |
| `pnpm verify` | | all 11 checks pass |
