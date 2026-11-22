# Local tarball paths gain absolute and relative handling

## Direct cause

`pluginSource` decides in order: strip a `file:`/`link:` prefix, exclude bare paths, detect git forms, and treat whatever remains as an npm package name. The trouble sits in the second step:

```ts
if (trimmed.startsWith('.') || /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith('/')) return 'other'
```

That line maps every local path to `other`, including the ones ending in `.tgz`. A source of `other` yields no version list at all, so the user sees "no versions available" without knowing why.

It also misses two forms:

| Input | Before | Consequence |
|---|---|---|
| `/abs/pkg-1.0.0.tgz` | `other` | An absolute local package gets no version list |
| `D:\a\pkg.tgz` | `other` | Same for a Windows absolute path |
| `./pkg-1.0.0.tgz` | `npm` | Treated as a package name and queried against the registry |

The third is the worst: `./pkg-1.0.0.tgz` falls through to the final `return 'npm'`, so the view queries the registry for a nonexistent package and reports that no versions were found, disguising a malformed spec as a network problem.

## Solution

Two explicit branches before the npm fallback, reusing the already-computed `isTarball`:

```ts
if (isAbsolute(trimmed)) return isTarball ? 'fileTgz' : 'other'
if (trimmed.startsWith('.')) return isTarball ? 'fileTgz' : 'other'
```

## Reasoning

**An absolute path is valid input, so `other` is wrong.** dsh's `parseInstallSpec` accepts local references either with a `file:` prefix or as an absolute path, and only absolute ones (it rejects relative paths outright). A `.tgz` recorded as an absolute path is therefore perfectly normal, and that source should list versions and support upgrades.

**A relative path must be caught explicitly, because its fallback destination is npm.** The chain ends with `return 'npm'`, so anything not matched earlier lands there. `./x.tgz` fails `isAbsolute`, and without this branch it slides all the way into npm, turning an obvious path into a package name.

**Neither branch inspects anything beyond `isTarball`, because that value already accounts for prefixes and `#` suffixes.** `tarballPathOf` strips `file:`/`link:` and `#` before testing the suffix, so a pnpm ref such as `./x.tgz#abc` is still recognised.

**Relative paths map to `fileTgz` rather than `other` so they reach the same-directory scan.** `tgzVersions` then tries to resolve `dirname`; when that degenerates to `.` its own `isAbsolute` check returns an empty list, so the manager's working directory is never scanned by mistake.

## Verification

| Input | Before | After |
|---|---|---|
| `file:/abs/x-1.0.0.tgz` | fileTgz | fileTgz |
| `/abs/x-1.0.0.tgz` | other | fileTgz |
| `D:\a\x.tgz` | other | fileTgz |
| `./x-1.0.0.tgz` | npm | fileTgz |
| `../x-1.0.0.tgz` | npm | fileTgz |
| `./localdir` | npm | other |
| `semver` | npm | npm |
| `@scope/pkg` | npm | npm |
| `github:o/r` | github | github |
| `git+https://github.com/o/r` | github | github |
| `https://example.com/x.tgz` | other | other |
| `file:/abs/pkg` | other | other |
| `npx tsc --noEmit` | | 0 errors |
| `npx oxlint src` | | 0 warnings, 0 errors |
