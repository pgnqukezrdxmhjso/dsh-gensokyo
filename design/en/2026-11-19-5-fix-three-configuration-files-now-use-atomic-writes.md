# Three configuration files now use atomic writes

## Direct cause

`writeConfig` in `space.ts`, `write` in `state.ts` and `writeState` in `desktop-state.ts` all wrote JSON through a bare `writeFileSync`. `writeManifest` in `plugins.ts` had already been switched to "write a temp file, then rename", with the reason spelled out in a comment: `writeFileSync` truncates before writing, so a power cut or a killed process leaves half a file.

Two approaches coexisted in one project, and only one of them was protected.

## Solution

The neighbouring `dsh-pgnqukezrdxmhjso-base` already ships `common/AtomicWrite.ts`, exporting `writeJsonAtomic(path, value)` and `writeFileAtomic(path, content)`: a randomly suffixed temp filename, a `rename` replacement, temp-file cleanup on failure, plus per-path queuing, automatic parent-directory creation and a `0600` tightening on filesystems that support it.

All four call sites use it — `space.ts`, `state.ts` and `desktop-state.ts` switch over, and the inline copy inside `plugins.ts`'s `writeManifest` is deleted in favour of the shared function.

Because it is asynchronous, the call chain became asynchronous with it: `writeConfig`, `write`, `writeState`, `writeManifest`, `setProfileArgs`, `setDefaultProfile`, `setDefaultDesktop`, `setDesktopEnabled`, `removeProfile`, `renameProfileKey`, `createSpace`, `setDefaultSpace`, `unsetDefaultSpace`, `markChecked`, `markReady`, `forget`, `pruneStale`, `followSystemProxy`, `electronMirror`, `githubProxy`, `setFollowSystemProxy`, `setElectronMirror`, `setGithubProxy`, `applyProxy`, `settingEntries`, `toggleProxy`, `activeProxyUrl` and `setEnabled` gained `async`／`Promise`, along with `runDesktopBuild`'s `beforeClose` callback, and roughly thirty call sites gained `await`.

## Reasoning

**These files matter as much as the manifest does.** `space.json` holds an instance's bound version and profile list; when it breaks, the menu shows that instance as "配置读不出来" and the user has to hunt down the file and repair JSON by hand. `desktop.json` holds the desktop readiness record; when it breaks, a build that took tens of minutes must be repeated. `state.json` holds global state. All three surface in the same "interrupted halfway" scenario.

**Read-side tolerance is not a substitute for write-side atomicity.** `readConfig` already returns undefined on a parse failure without crashing, which looks like the problem is handled. But it turns corruption into "the configuration cannot be read" — the user sees a broken instance rather than "the last operation did not save". The file should never be able to sit in a half-written state at all.

**Shared function rather than four copies.** The essentials are the temp filename, the exclusive flag and the failure cleanup; missing any one degrades it to a plain write, and with four copies every future edit misses three. The inline copy in `plugins.ts` is the proof: it was entirely correct, and the other three sites still did not have it.

**Reuse the neighbouring implementation rather than writing another.** A synchronous `src/base/atomic.ts` was written first, and only then was `common/AtomicWrite.ts` found in `dsh-pgnqukezrdxmhjso-base` — more complete, with per-path queuing, parent-directory creation and `0600`. Two copies of the same logic drift apart by definition, so the local one was deleted, the neighbour adopted, and the call chain made asynchronous.

**The risk of async propagation is that a missing `await` compiles.** The type checker only complains where the value is used (`const next = await ...`); a bare `this.write(...)` in statement position passes as written while meaning "carry on without waiting for the write". After the change every call site of the state-writing methods was scanned, turning up twenty missing `await`s — and `!this.stateStore.followSystemProxy(...)` inside `activeProxyUrl()` was the dangerous one, since `!Promise` is always false and that branch could never be taken.

## Verification

| Case | Result |
|---|---|
| Target holds old content | Replaced wholesale, 2-space indent and trailing newline |
| Directory after the write | No `.tmp` left behind |
| Target does not exist | Created normally |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | Passes |
| `pnpm verify` | 11 checks pass |
| Built artifact runs | Enters the menu normally, no errors |
| Rescan of state-writing call sites | No missing `await` |
