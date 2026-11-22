# The log view disposes its terminal emulator on teardown

## Direct cause

Every `openLogView` in `logview.ts` constructs a `@xterm/headless` `Terminal`, which holds a 5000-line scrollback (one array of characters and one of styles). Yet `teardown` only removes listeners, clears the timer and resets raw mode — it **never calls `term.dispose()`**.

That is not a long-lived reference: `LogViews` stores no views and the whole object becomes collectable once the closure ends. But `dispose()` clears the internal disposables and fires `_onDispose`, and skipping it hands the release timing to the GC, while the number of log views opened in one session has no upper bound (every clone, build, plugin operation and launch opens one).

## Solution

One line in `teardown`, placed **before** the `if (!interactive) return` check:

```ts
term.dispose()
```

The non-interactive path (output redirected) constructs a `Terminal` too, it just does not take over the screen, so the call cannot sit after that check.

## Reasoning

**Explicit release beats waiting for the GC.** What the `Terminal` holds is two arrays of thousands of rows by hundreds of columns — a few megabytes per instance once full. Without `dispose()` those arrays wait until V8 decides the whole closure is unreachable; `dispose()` instead clears `_disposables`, sets `line = -1` and fires the disposal event, releasing its own resources up front. For an object that is opened repeatedly, an explicit release is far more predictable.

**It goes before the `interactive` check because the emulator has nothing to do with taking over the screen.** With redirected output the code still runs `new Terminal(...)`; it merely does not draw or read keys. Writing `dispose()` after that check would miss the non-interactive path entirely.

**Only this one site is the same kind of problem.** Every created resource in the project was checked: `Terminal` has exactly one construction site; the timers in `logview` and `terminal` are cleared by their own cleanup functions; `captureRunner`'s `chunks` array has no bound, but it serves only the one-shot "create profile" action and is discarded when it finishes, so nothing accumulates across operations.

## Verification

| Case | Result |
|---|---|
| Opening a log view and leaving with `q` | `teardown` reaches `term.dispose()` |
| Output redirected (not a TTY) | `term.dispose()` runs as well, since it precedes the `interactive` check |
| `teardown` called twice | The `torn` flag blocks the second call; no double dispose |
| Searching `new Terminal` and `.dispose(` globally | One of each, construction paired with release |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | Passes |
