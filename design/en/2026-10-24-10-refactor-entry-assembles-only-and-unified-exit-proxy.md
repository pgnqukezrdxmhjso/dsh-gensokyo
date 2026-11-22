# The entry file only assembles the container; exits go through a container-held exit proxy

## Direct cause

The user asked: "能不能把main下放一层 入口文件里只写beanHelper组装 然后退出cli的代码也别原地退 在入口文件里给beanHelper里加个退出代理 退出的地方调用这个退出代理 然后退出代理需要调用beanHelper销毁 销毁完成后退出程序".

`main.ts` was 1230 lines: four controller classes lived beside the entry code, and exiting was scattered across five `process.exitCode = 1` sites plus one `process.exit(1)`, each ending in place with no shared teardown.

## Solution

- The four controllers, their constants, and `TagLoad` move down into a new `controllers.ts` (1195 lines); `main.ts` keeps only 42 lines of assembly.
- **The exit proxy is written inline in the entry**: `helper.proxy<Exiter>(() => ({ async quit(code) { ... } }), 'exit')`, with no separate file; the `Exiter` interface is declared in `controllers.ts`, the only place that consumes it by type.
- The entry registers it with `helper.proxy(...)`, and business code reaches it via `this.beanHelper.getByName<Exiter>('exit')` held in a class field.
- The five `process.exitCode = 1` sites become `return await this.exit.quit(1)`.
- `prepare()` becomes `MenuController.prepare()`; a synchronous method cannot `await`, so it throws `ExitRequested(code)`, which the entry catches and hands to the exit proxy.
- `Terminal` gains `override destroy(): void { this.restoreTerminal() }`.

## Approach

**Exiting must be a proxy because in-place exits repeat the teardown at every site.** Exiting in place means repeating the teardown at every exit, and the price of missing one is a terminal left in raw mode or on the alternate screen — the user sees arrow keys echoing as `^[A` or the command line covered by a full-screen UI. Collapsing them into one path leaves a single teardown implementation that a new exit site cannot bypass.

**The exit proxy uses `proxy()` because a Bean would tear down itself.** `BeanHelper.proxy()` only pushes an entry into the pool and returns a lazy proxy; it does **not** take part in the `start()` / `destroy()` traversal, which only handles entries that are `instanceof BeanType`. The exit proxy's whole job is to destroy the container, so if it were itself a Bean, teardown would traverse into the thing doing the tearing down — self-reference. Registered via `proxy`, a plain object is reachable from the container while never being destroyed by it.

**The implementation lives in the entry because the user asked for it there and it is a few lines.** The user's words were "在入口文件里给 beanHelper 里加个退出代理" — add the exit proxy inside the entry file — and a separate `exit.ts` merely passed `helper` around as a parameter, adding a layer for nothing. The `Exiter` interface stays in `controllers.ts` because that is the only place consuming it by type; the entry is the implementation and merely imports the type.

**`quit()` closes over `helper` because the lazy proxy rebinds `this`.** When the lazy proxy's `get` trap returns a function, it binds it to the proxy target (`buildLazyProxyHandler` does `res.get(obj, key)` followed by `res.bind(args[1])`). So `this` inside the method body is not the object you expect; the closed-over `helper` is the reliable one.

**Teardown hangs off `Terminal.destroy()` because resetting after `destroy()` inside `quit()` ran too late.** This is the one genuinely risky part of the change, and my first attempt had it wrong: `BeanHelper.destroy()` ends with `this.classPool.length = 0`, and afterwards `helper.instance(Terminal)` returns a **fresh** instance whose `owning` is `false`, so `cedeScreen()` returns immediately and the alternate screen is never left. Hanging the reset on `Terminal.destroy()` puts it at the naturally correct moment: teardown first, pool clearing after. Verified: `restoreTerminal()` runs once during `destroy()` and `getByName('Terminal')` is `undefined` afterwards.

**A failing teardown still exits.** `quit()` runs `try { await helper.destroy() } catch {}` and then unconditionally `process.exit(code)`. The process is already on its way out, and letting a teardown exception strand the terminal is worse than exiting; in the user's words, "就算异常了也要退".

**`prepare()` throws `ExitRequested` because a synchronous method cannot await the teardown.** Argument parsing is synchronous while `quit()` must await container teardown, and a synchronous method cannot await. Throwing "we should exit, with this code" up to the entry — which already wraps the whole flow in a `try` — puts the asynchronous teardown at the only suitable place. Calling `process.exit` there directly would skip container destruction, which is exactly what this change removes.

**Call sites read `return await this.exit.quit(1)` so TypeScript marks the rest unreachable.** `quit()` returns `Promise<never>`, but only the `return await` form makes TypeScript treat everything after that branch as unreachable. Without it, the dozen lines following the `space === undefined` exit in `startDirect()` all report "`space` is possibly undefined", because the type system has no idea the process ended.
