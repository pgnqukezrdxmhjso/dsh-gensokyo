# A failed config write when creating an instance rolls back, and a rename writes its manifest atomically

## Direct cause

Two writes handled failure differently from the other writes in the same files.

`createSpace` has two failure paths that behaved unlike each other:

```ts
try {
  cpSync(copyFrom, data, ...)
} catch {
  rmSync(this.spaceRootOf(name), { recursive: true, force: true })
  return false
}
...
await this.writeConfig(name, { ... })   // no protection at all
```

A failed copy rolled back and returned `false`; a failed config write threw at the caller. Callers decide which message to show from a boolean, so the exception travelled to the top of `main.ts` and exited with code 1, leaving an instance whose directory exists but whose config does not. `listSpaces` lists it, and opening it reports that the configuration cannot be read.

`syncManifestName` wrote `package.json` through `writeFileSync`:

```ts
writeFileSync(path, `${JSON.stringify({ ...parsed, name: `dsh-profile-${name}` }, null, 2)}\n`, 'utf8')
```

`writeManifest` in `plugins.ts` writes **the same file** through `writeJsonAtomic`, and its comment states the reason: a direct `writeFileSync` truncates before writing, so a power loss or a killed process leaves half a JSON file, and that file is the manifest dsh reads on every start.

## Solution

Wrap the config write in `createSpace` and roll back exactly as the copy failure does:

```ts
try {
  await this.writeConfig(name, { ... })
} catch {
  rmSync(this.spaceRootOf(name), { recursive: true, force: true })
  return false
}
```

Switch `syncManifestName` to `writeJsonAtomic`, which makes it asynchronous; its caller `renameProfileDir` becomes asynchronous too, and its two external call sites gain `await`.

## Reasoning

**The two failure paths must be symmetric, otherwise the caller cannot tell them apart.** `createSpace` returns `Promise<boolean>`, and both call sites read `if (await createSpace(...)) success else failure`. One path returning `false` while the other throws turns a single kind of failure into two different behaviours at the caller.

**Rolling back for the same reason the copy failure does.** Leaving an instance directory with no config and leaving half-copied data are the same thing from the user's side: an entry in the list that cannot be opened. If the copy failure is cleaned up, so must the config failure.

**`syncManifestName` moves to atomic writing not because its content matters more, but because it is the same file.** When one module replaces atomically and another truncates in place, the question "does a power loss leave half a JSON file" depends on which module wrote last. That inconsistency is the defect.

**A `syncManifestName` failure still stays silent.** That field does not affect how dsh resolves a profile (dsh uses the directory name), the directory has already been moved, and failing the whole rename over a field that only humans read is not a good trade. Atomic writing lowers the chance of a corrupt write without changing how the failure is handled.

**The two `await`s are a required consequence of the asynchronous change.** Once `renameProfileDir` returns a promise, `const moved = ... ? renameProfileDir(...) : true` makes `moved` a promise, `!moved` is permanently `false`, and the rename-failure message never appears. Type checking does not report this class of position.

## Verification

| Case | `createSpace` result |
|---|---|
| Normal | `true`, directory and config both present |
| Copying data fails | `false`, directory removed |
| Config write fails | `false`, directory removed (before the fix: throws) |

| Case | `syncManifestName` result |
|---|---|
| Manifest normal | `name` written through atomic replacement |
| Manifest missing or corrupt | silently skipped, rename still succeeds |
| Process killed mid-write | disk holds either the old or the new content, never half a JSON file |

| Check | Result |
|---|---|
| `writeFileSync` remaining in the project | 5, all for launch scripts, exe copying, a temporary script, and git config |
| Both `renameProfileDir` call sites | carry `await`, oxlint silent |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
| `pnpm verify` | all 11 checks pass |
