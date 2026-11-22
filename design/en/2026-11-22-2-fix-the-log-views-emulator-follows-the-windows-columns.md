# The log view's terminal emulator follows the window's columns

## Direct cause

When `logview.ts` creates a `@xterm/headless` `Terminal`, `cols` is assigned once:

```ts
const term = new Terminal({
  cols: terminalColumns() ?? FALLBACK_COLUMNS,
  ...
})
```

The `watchResize` callback only calls `render()` and never updates the emulator's column count. Once the terminal is widened the emulator still wraps at the old width, the buffer keeps the old wrapping, and `syncLines` therefore reports more rows than there should be.

Measured (10 lines of 200 characters each):

| Case | Non-empty rows |
|---|---|
| Created and written at 80 columns, terminal widened to 160, no resize | 30 |
| Same, after `resize(160)` | 20 |
| Created and written at 160 columns directly | 20 |

A 50% overcount. When the user pages through, leftover half-lines appear: the buffer split them at the old width while the display re-wraps at the new one.

## Solution

The `watchResize` callback syncs the emulator size first, then repaints:

```ts
unwatchResize = this.terminal.watchResize((): void => {
  term.resize(terminalColumns() ?? FALLBACK_COLUMNS, EMULATOR_ROWS)
  render()
})
```

## Reasoning

**Use `resize` rather than rebuilding the emulator.** A rebuild would discard every byte received so far: `term` holds the subprocess's complete record up to this moment, and only the display layer is being redrawn. `@xterm/headless`'s `Terminal.resize(columns, rows)` re-wraps the existing buffer at the new column count, which is exactly what is wanted, with nothing lost.

**The row count passed is `EMULATOR_ROWS`, not the terminal's real height.** Viewport rows only affect this component's own bookkeeping here: how many rows to display is computed separately in `viewParams`, for the reason given in the `EMULATOR_ROWS` comment. The column count is the part that genuinely needs updating, because it decides wrapping.

**The defect is visible only when widening; narrowing hides it.** Narrowing leaves old wrapping shorter than the new width, the display wraps again, and the result looks roughly right. Widening leaves old wrapping longer than needed, and the excess is what surfaces as half-lines. Testing only the narrowing direction therefore cannot find it; the measurement has to go in the widening direction.

## Verification

| Case | Result |
|---|---|
| 10 lines created and written at 80 columns, widened to 160 | 30 rows becomes 20, matching a direct 160-column create and write |
| Terminal height changes | Does not affect wrapping; `EMULATOR_ROWS` is fixed |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | 331.11 kB, passes |
| `pnpm verify` | all 11 checks pass |
