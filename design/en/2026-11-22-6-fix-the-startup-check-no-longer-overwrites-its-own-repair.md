# The startup check no longer overwrites its own repair

## Direct cause

`HealthCheck.run` works in two steps: it repairs each instance's internal default marks and writes them, then it ensures the whole working root has exactly one default instance.

```ts
const spaces = this.spaceStore.listSpaces()
for (const space of spaces) {
  const fixed = this.repairSpace(space.config)
  if (fixed !== undefined) await this.spaceStore.writeConfig(space.name, fixed)
}
await this.repairDefaultSpace(spaces)
```

`spaces` is a snapshot from `listSpaces()`. The first step changes the disk, while `space.config` inside the snapshot still holds the old value. The second step then writes `{ ...space.config, isDefault: false }`, restoring exactly what the first step had just repaired.

The consequence is that the repair never takes effect, and it replays on every start.

## Solution

The first step keeps the repaired configs, and the second reads those instead of the snapshot:

```ts
const repaired = new Map<string, SpaceConfig>()
for (const space of spaces) {
  if (space.config === undefined) continue
  const fixed = this.repairSpace(space.config)
  if (fixed === undefined) { repaired.set(space.name, space.config); continue }
  repaired.set(space.name, fixed)
  await this.spaceStore.writeConfig(space.name, fixed)
}
await this.repairDefaultSpace(spaces, repaired)
```

## Reasoning

**The overwrite needs both repairs to hit the same instance, which is why it was never noticed.** For it to happen, one instance must both carry duplicate default marks and be a surplus default instance. Testing either condition alone passes; only both together reproduce.

**A Map instead of writing back into `space.config`.** The `spaces` array is returned by `listSpaces()` and its elements are mutable, but changing them would make the snapshot stop representing the disk. If a third or fourth step were ever added, each would have to reason about this mutated snapshot. A separate map of repaired configs keeps the intent clear and does not tempt a later reader to mutate the snapshot.

**`repaired` deliberately holds both kinds of entries.** Instances that needed no repair must be present too; otherwise the second step cannot find their config and would treat them as absent.

**The second step uses the repaired config as its base because it only changes one field.** It touches neither `profiles` nor `desktop`; it only demotes surplus default instances. Had it needed to change anything else, reading fresh from disk would be required rather than reusing any snapshot.

## Verification

An instance carrying both problems at once, observed through both phases:

| Phase | That instance's `profiles` |
|---|---|
| Initial | `web.isDefault=true`, `api.isDefault=true` (duplicate) |
| After the first write | `web.isDefault=true`, `api.isDefault=false` |
| After the second write, before the fix | `api.isDefault` is `true` again |
| After the second write, after the fix | `api.isDefault` stays `false` |

| Check | Result |
|---|---|
| Surplus default instance demoted | yes |
| First-step repair preserved | yes |
| Config already valid | not a single write |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
