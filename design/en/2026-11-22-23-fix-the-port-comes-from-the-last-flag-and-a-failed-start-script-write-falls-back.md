# The port comes from the last flag, and a desktop start script that cannot be written falls back to the original entry

## Direct cause

Both made "what the interface says" differ from "what actually happens".

**1. `portInArgs` reported the first `--port` while dsh uses the last.**

On the launch path, when the port is given on the command line, `args` is handed to dsh verbatim and may contain **several** `--port` flags. dsh parses them with commander, where a repeated option overrides the earlier one:

```
--port 3080 --port 3090  ->  { port: "3090" }
```

The old loop in `portInArgs` had a `return`, reporting the first (`3080`). So `Launch.port` was 3080 and the log title showed "port: 3080" while the process actually listened on 3090 — the user opening the URL from the title reaches an empty port.

**2. A failed `writeStartScript` made the desktop app unstartable.**

The `mkdirSync` / `writeFileSync` in `desktop.ts` had no guard. A read-only version directory, a full disk, or a file locked by antivirus threw all the way to the top of `main.ts`. That path is **shared** by `-r` and menu launching.

## Solution

`portInArgs` scans the whole argument list and keeps the last valid value:

```ts
let found: number | undefined
for (const [index, arg] of args.entries()) {
  const raw = arg === '--port' ? args[index + 1] : arg.startsWith('--port=') ? arg.slice(7) : undefined
  if (raw === undefined) continue
  const port = Number(raw)
  if (Number.isInteger(port) && port >= 1 && port <= MAX_PORT) found = port
}
return found
```

`writeStartScript` returns `undefined` on a failed write, taking the same fallback as "the import statement was not found":

```ts
try {
  mkdirSync(...)
  writeFileSync(destination, rewritten, 'utf8')
} catch {
  return undefined
}
```

## Reasoning

**The port rule must match the consumer, otherwise the display layer lies.** The manager does not interpret `--port`, it forwards it verbatim; but to compose the log title it has to guess which one takes effect. That guess must follow commander's rule of last-wins, otherwise it is worse than not guessing at all.

**An invalid entry should be skipped, not treated as the end of the search.** The original code returned `undefined` on the first invalid value, so `--port abc --port 3090` reported "no port given" while the user clearly wanted the second one.

**`writeStartScript` already has a fallback; there was no need to invent one.** It returns `undefined` when the import statement cannot be found, and the caller uses `??` to fall back to the original `dev.ts`. A failed write produces the same outcome: the tens of seconds saved by skipping runtime preparation are lost, and everything else works.

**A desktop start must not fail because an optimization failed.** Rewriting the script is a fast-path optimization, and the original `dev.ts` is always available. This path is shared by `-r` and the menu, so throwing there prevents the desktop app from opening at all.

## Verification

| Input | Before | After |
|---|---|---|
| `--port 3080 --port 3090` | 3080 | 3090 |
| `--port=3080 --port=3090` | 3080 | 3090 |
| `--port abc --port 3090` | undefined | 3090 |
| `--port 3090 --port abc` | 3090 | 3090 |
| `--port 99999` | undefined | undefined |
| `--port` (missing value) | undefined | undefined |

| Case | Result |
|---|---|
| Read-only version directory, launching the desktop app | falls back to the original `dev.ts`, works |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm verify` | all 11 checks pass |
