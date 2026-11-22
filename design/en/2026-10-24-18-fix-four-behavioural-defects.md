# Fix four behavioural defects: wasted port probe, empty log view, half-made instance, rename crash

## Direct cause

The user asked: "都是文档问题吗" (are they all documentation problems?).

That question exposed a real issue: **the previous round's ten findings were all comments**, which shows my review had stayed at the text level and never examined what the code actually does. The user had asked me to "check the wording" for several rounds, and I followed that thread ever more finely without ever distinguishing "copy" from "behaviour" — and behavioural defects matter far more than phrasing errors.

So this round I read the logic in `local.ts`, `space.ts`, and `profiles.ts`, found four behavioural defects, and the user ruled that all four be fixed.

## The four defects and their fixes

**A1 + A2: an unbuilt version wasted a port probe and opened a log view holding one error line**

`launchProfile` used to run: `prepareLaunch` (probes the port) → `openLogView` → `runPrepared` (only then discovering the missing `cliEntry`).

Two consequences:

- Probing really binds a socket; when the version is unbuilt this path must fail, so that probe is a wasted network round trip;
- The user got an **empty log view** containing one line, "尚未构建", and had to press `q` to leave. Every other failure in the same file (unreadable config) writes two lines and waits for Enter.

Fix: check `existsSync(cliEntryOf(versionRoot))` before `prepareLaunch`; when unbuilt, report and wait for Enter directly.

**A3: a failed copy in `createSpace` left an instance with a directory but no config**

The old order was `mkdirSync(data)` → `cpSync(copyFrom, data)` → `writeConfig(...)`. When `cpSync` failed the exception propagated, but `data` already existed.

`listSpaces` recognises directories, so this half-made instance showed up in the list and displayed "配置读不出来" when entered. I confirmed it by measurement: create an instance directory with no `space.json`, and `listSpaces` really does list it.

Fix: wrap `cpSync` in `try`; on failure `rmSync` the whole instance root and return `false`.

**A4: `renameSpace` / `renameProfileDir` crashed on failure while callers expected a boolean**

Both used `cpSync` + `rmSync` with no `try`. The caller `renameExistingSpace` wrote:

```ts
const renamed = this.spaceStore.renameSpace(space.name, name)
...renamed ? [`修改成功，名称已改为 ${name}`] : ['修改失败，目录未能改名']
```

When `cpSync` throws, no `false` is returned — the whole program crashes, and that "修改失败" branch is unreachable.

Worse, the comment in `space.ts` says "on failure it is better to be incomplete than to leave half a state, so the source is deleted only after a successful copy", yet the code neither caught the exception nor cleaned up the partially copied destination.

Fix: wrap `cpSync` in `try`; on failure delete the destination and return `false`, consistently in both places.

## Measured

- **A3**: with a file posing as the copy source (so `cpSync` fails), `createSpace` returns `false`, no instance directory remains, and `listSpaces` shows no half-made entry.
- **A4**: with a file occupying the destination so `cpSync` fails, `renameSpace` returns `false`, throws nothing, and the source directory is intact.

## Approach

**Checking only copy came from a review method structurally limited to text.** The instruction was to check wording, and I obeyed it, going ever finer (wording, punctuation, comments). That created a blind spot: the copy can be right while the code is wrong. My review method — dump strings, apply criteria, read each one — is structurally limited to text. The previous round's ten comment-only findings were already a clear signal, and the user's question finally made it explicit.

**A1/A2 are defects on a common path, not details to let pass.** An unbuilt version is a common state (cloned but not built, or a failed build). Every mistaken click meant an empty screen, a `q` press, and having to guess the cause — when the right behaviour is one explanatory line and Enter. Not a performance matter (though the wasted probe is a cost), but a defect on a common path.

**A3/A4 are genuine bugs whose triggers are exactly what happens in real environments.** Both trigger on "a file operation fails": a full disk, insufficient permissions, concurrent operations, cross-volume copies. A3 leaves invisible bad data (an instance listed but unreadable); A4 crashes outright. The comments already stated the intent — "better incomplete than half a state" — while the code did not achieve it. That kind of gap between comment and code is far worse than simple comment drift, because whoever reads the comment believes it is handled.
