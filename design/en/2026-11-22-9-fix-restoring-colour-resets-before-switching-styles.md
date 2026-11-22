# Restoring colour now resets before switching styles

## Direct cause

The log view hands the subprocess's ANSI output to `@xterm/headless`, reads each cell's attributes back, assembles SGR sequences, and passes them to `writeLines`. Assembly emitted a sequence only when the style **changed**:

```ts
if (style !== open) {
  if (style !== '') text += style
  open = style
}
```

The reason was sound: one continuous run of same-coloured text needs a single sequence at its start, and re-emitting per character inflates the escape count to the same order as the character count.

The problem is that SGR attributes **accumulate**. `\u001B[31m` sets only the foreground colour; the earlier `\u001B[1m` (bold) remains in effect. So going from "bold" to "plain red" emitted only `\u001B[31m`, and the B read back still carried bold — text meant to be merely red rendered red and bold.

## Solution

Reset first, then emit the new style:

```ts
if (style !== open) {
  if (open !== '') text += '\u001B[0m'
  if (style !== '') text += style
  open = style
}
```

The end-of-line reset stays as it was.

## Reasoning

**An explicit reset is required rather than relying on the new sequence to overwrite, because SGR means "set" rather than "replace the whole state".** Each parameter affects only its own attribute; anything unmentioned keeps its previous value. Making the new sequence fully determine the style means clearing first.

**`open !== ''` rather than `style !== ''` decides whether to reset.** An empty previous style means default style, so no attribute is open and an extra reset would be pointless. Conversely, whenever the previous style is non-empty a reset is required regardless of the new style — including the case where the new style is also empty (returning to default), where the reset alone is the whole output.

**The change does not alter the order of magnitude of sequence count.** One sequence per style change becomes at most two (reset plus new style), still one per run of text, and nowhere near per-character.

**The end-of-line reset cannot be dropped.** A line that ends with an open style would carry that style into the beginning of the next line. That is a separate concern from in-line switching, and both are needed.

**Verification has to use a real emulator rather than inspecting the assembled string.** The symptom is "the attribute read back does not match expectation", which only shows up after feeding the generated sequences to `@xterm/headless` and reading attributes again. A hand-written assertion easily mistakes "the sequence contains `\u001B[0m`" for a pass, while what actually matters is the reset's **position**.

## Verification

Generated sequences fed to `@xterm/headless`, then attributes read back per cell:

| Original output | Before | After |
|---|---|---|
| `\u001B[1mA\u001B[31mB` | B red **and bold** | B red only |
| `\u001B[1mA\u001B[0mB` | B default style | B default style |
| `\u001B[31mA\u001B[1mB` | B red and bold | B red and bold (correct as-is) |
| Style left open at end of line | Next line starts with it | Already reset |

| Check | Result |
|---|---|
| Continuous same-colour text emits one sequence | yes |
| Sequences per style change | 1 or 2, not degraded to per-character |
| `npx tsc --noEmit` | 0 errors |
| `npx oxlint src` | 0 warnings, 0 errors |
| `pnpm run build` | passes |
