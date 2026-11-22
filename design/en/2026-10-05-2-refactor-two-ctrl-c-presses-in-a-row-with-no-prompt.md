# 2026-10-05-2-refactor-two-ctrl-c-presses-in-a-row-with-no-prompt

## Immediate Cause

The user asked that exiting no longer show a prompt such as "press Ctrl+C again to exit", while keeping the "two presses to exit" guard against stray presses, and further confirmed that the condition is two presses **in a row**: pressing anything else in between means pressing twice again.

## Solution

`prompt.ts` drops `CTRL_C_HINT` and `warnMessage`, and `settle` now:

- Holds a per-question count variable, `armed` (a local of `settle`, in no interface).
- Attaches a passive keypress listener on `process.stdin` for the duration of the question: any non-Ctrl+C key resets `armed` to false, while Ctrl+C leaves it alone.
- Returns `interrupted: true` only when `armed` is already true and another `ExitPromptError` arrives; otherwise it sets `armed = true` and rebuilds the component.
- Removes the listener when the question ends, including on a throw.
- The four call sites no longer take a `warned` parameter and pass the original string as `message`.

## Approach

- The goal is "two Ctrl+C presses in a row to exit" with not one extra character on screen along the way.

- **That a prompt can only be rendered by the component itself, and rendering means rebuilding, is why dropping the prompt actually simplifies the implementation.** A prompt printed with `console.log` outside a component is never erased (`clearPromptOnDone` erases only the lines a component rendered itself) and stays on screen permanently; the only clean place to show it is the component's message. With the text gone, rebuilding behaves exactly as before, it just no longer has anything stuffed into it.

- **The count has to live in a rebuilt component.** The library destroys the component and throws `ExitPromptError` on Ctrl+C, and there is no "stay in this component and wait for the next press" path, so "remember that one press happened" can only come from the outer loop plus a fresh component. That also makes rebuilding necessary rather than a cosmetic nicety.

- **Clearing the count on any other key is done with a passive listener.** The test is `key.ctrl === true && key.name === 'c'` (measured, `\x03` is an ordinary keypress at the stream level, `name=c, ctrl=true`), and everything else clears. This listener only writes its own boolean and calls no library method, so it does not take the path that once corrupted the terminal — that listener called the component's `cancel()` synchronously in its handler, closing the interface in the middle of readline's key dispatch and leaving the terminal in raw mode.

- **An untrue old comment was corrected along the way.** The comment read "a listener outside the library forces the input stream to resume". Measured, that is not so: attaching a keypress listener alone leaves `readableFlowing` at `null` and the `data` listener count at 0; only the library's own `emitKeypressEvents` makes keys flow. The real cause of the earlier corruption was that synchronous `cancel()` described above. The comment now states the measurement.

- **The listener exists only while a question is open.** `try/finally` removes it at the end: while waiting for an HTTP response or a subprocess, keys should not be consumed or affected here.

- **The cost is recorded honestly: rebuilding drops the list cursor back to the first item.** Measured, a 6-item list sitting on item 4 returns to item 1 after a rebuild; in a 26-tag list that means one stray Ctrl+C sends the user back to the top. Rebuilding at the original position would mean reproducing `select`'s cursor logic (looping, the boundary line, numeric jumps, letter search) outside the library, and such a copy would drift silently, so it is not done. The user knows this and chose to keep the two-press guard.

- **Dropping the prompt also closed off a route that might otherwise have existed.** Reading the active item during a render through a `choices[i].description` getter was considered, so that a rebuild could restore the cursor position; measured, that getter is read only on the **first frame** (all three items, because `normalizeChoices` walks them) and not once on later arrow keys (`useMemo` remembers the normalized result), so it yields neither the active item nor a re-render opportunity, and the route does not work.

## Additional Benefits

- A cleaner screen: a stray Ctrl+C no longer adds a line to the interface, and repeated menu navigation accumulates no prompt lines.

## Verification

- Integration verification driving the real `src/prompt.ts` with a fake `process.stdin` feeding keys (not a simulated library): the first frame renders; the 1st Ctrl+C does not settle; a following unmatched letter `z` still does not settle; the 2nd Ctrl+C (after the `z`) still does not settle, **proving the count really was cleared by `z`**; the immediately following 3rd Ctrl+C settles as `{"interrupted":true}`. All four match the expectation.
- `pnpm typecheck` (`tsc --noEmit -p tsconfig.json`): 0 errors.
- `npx oxlint packages/my/dsh-version-manager/src`: 8 files, 90 rules, 0 warnings, 0 errors.
- `pnpm build`: tsdown produced `dist/main.mjs` and `dist/main.d.mts`.
- Read back and checked: no remaining references to `CTRL_C_HINT` or `warnMessage` under `src`; the four call sites' `settle` callbacks no longer take a parameter.

## Files Touched

- [src/prompt.ts](../../src/prompt.ts): removed `CTRL_C_HINT` and `warnMessage`; `settle` now uses a passive listener and two presses in a row (the count is its own local); the four call sites follow; file header and comments restated from measurement
- Project state documents (Chinese and English): introduction, "Shared interaction layer"
- [README.md](../../README.md), [README.zh.md](../../README.zh.md): the exit description in the introduction
