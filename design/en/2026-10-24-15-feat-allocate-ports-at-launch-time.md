# Allocate ports at launch time by actual occupancy

## Direct cause

The user's todo said "端口改为运行的时候根据占用动态自增" and then pinned down three rules:

1. profile creation no longer assigns a default port;
2. a port the user wrote by hand becomes the **starting point** for probing;
3. under `-r`, a profile without a port behaves exactly like a menu launch, while a port written in the arguments starts from that port.

Before this change ports were **not** allocated at launch: `createSpace` and both profile-creation paths wrote `--port 3080` straight into the profile's argument text, and launch sent it verbatim. That was only configuration-level de-duplication (`allocatePort` scanned every instance's argument text), which missed two things — a port held by some other program was invisible, and two profiles created at distant moments each computed the same value.

## Solution

**Added `base/port.ts`** (stateless, depends only on `node:net`):

| Export | Responsibility |
|---|---|
| `isPortFree(port)` | bind `0.0.0.0` then `127.0.0.1`; free only if both succeed |
| `findFreePort(from)` | scan upward from `from` to the first free port, stopping at 65535 |
| `portInArgs(args)` | the `--port` / `--port=` value in already-split arguments |
| `stripPort(args)` | drop `--port` and its value |

**`local.ts` gained `applyPort`**, deciding the port at launch with three priority tiers:

1. a port after `--` on the command line → used as-is, **no probing** (overriding it would make `--` meaningless);
2. a port in the profile's argument text → used as the **starting point** for probing;
3. neither → probe from 3080.

When the probe result differs from the written value (or nothing was written), `--port <result>` is appended; when occupancy forced an upward move the log says "端口 4100 已被占用，改用 4101". If 3080 through 65535 are all taken, no `--port` is passed, letting dsh report its own default.

**Configuration-level pre-filling was removed**: `space.ts`'s `allocatePort` is deleted entirely, `createSpace`'s default profile gets an empty argument string, and the two `controllers.ts` sites (the `changeProfileArgs` suggestion and the new-profile write) no longer write a port.

## Approach

**Both addresses must be probed because on Windows they do not cover each other.** Measured: while `127.0.0.1:34567` is held, binding `0.0.0.0:34567` still **succeeds**; and after holding `0.0.0.0`, binding `127.0.0.1` also succeeds. Probing a single address reports an occupied port as free and the launch then fights someone else for it. The probes run sequentially rather than concurrently: both try to bind the same port, so concurrent probes would each judge the other as an occupier.

**The starting point is the user's own port because writing `--port 4000` means "prefer 4000".** Using it when free and stepping up one place when taken matches that intent better than jumping back to 3080, and spares the user from repeatedly guessing to pin a range. **Upward only** follows from the same reasoning: scanning downward would produce a smaller number the user never wrote, which is harder to predict.

**A command-line port is not probed because that instruction is more specific than configuration.** What follows `--` is the user's direct instruction for this particular launch — more immediate and more specific than configuration. If it is occupied, letting dsh report `EADDRINUSE` is far more honest than the manager quietly substituting another number: the user asked for 4000 and should not receive 4001.

**There is no probing window because "nothing in the window is free" is a state the user cannot act on.** A "try at most N ports" window requires defining that state. Scanning to 65535 costs milliseconds, so finishing the scan is simpler.

**Ports left configuration because storing one only manufactures a mismatch.** A stored port is "the value that was free at creation time", unrelated to real occupancy at launch; keeping it only manufactures a mismatch where the file says 3080 while the process runs on 3081. A port is a per-launch runtime decision and belongs in runtime.

**`runVersion` became `async` because probing is asynchronous.** It waits for `listening`/`error`. The former synchronous early return for a missing entry became a plain `return`, no longer wrapped in `Promise.resolve`.
