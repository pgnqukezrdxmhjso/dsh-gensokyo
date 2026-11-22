# Hand the log view's output to a terminal emulator and keep the subprocess's own colour

## Direct cause

Building on `v0.1.0-rc.7`, the progress in the log collapsed into a splice of digits: a run like `9326733899453509416892604263974739` that is neither a line number nor a progress value.

## Solution

Replace "strip the control sequences ourselves" with letting a `@xterm/headless` terminal emulator interpret the subprocess output, and rebuild colour and style cell by cell when reading rows back. The change lives in [logview.ts](../../src/logview.ts) (the hand-written line buffer and parser go away in favour of the emulator plus a full sync), [terminal.ts](../../src/terminal.ts) (`wrappedRows` strips ANSI before measuring width) and [package.json](../../package.json) (a new dependency).

## Approach

Conclusion: **hand the whole job of understanding control sequences to a terminal emulator rather than patching our own side further.**

- It started from one concrete symptom: `pnpm`'s progress rewrites the previous row in place using a **cursor-up** (`ESC[1A`) rather than a carriage return. In the real output captured for this, `\r` appears **0 times** while `ESC[1A` appears **2262 times** — the earlier implementation deleted every CSI sequence, which deleted the "go back one row and rewrite" information with it, so each frame degraded into an append and hundreds of refreshes chained into one ever-growing line.
- The fix for that alone would have been to parse cursor movement; but doing it properly means writing a terminal emulator on our side — column addressing, erase-line, erase-display, wrapping, wide characters. **Those are exactly what a terminal emulator already does**, and it parses colour as a by-product (it renders from those attributes in the first place).
- `@xterm/headless` was chosen over the alternatives because it is the headless build of the official xterm.js, whose author is the VS Code terminal maintainer, and interpreting control sequences is its job rather than a side feature. The other candidate, `node-ansiterminal`, last shipped in 2016 and never left a beta version, so it was not adopted.
- **`convertEol` must be enabled**, and this was measured rather than inferred from documentation: the output comes from a pipe rather than a PTY, and on a real terminal the PTY translates `\n` into CRLF while pnpm relies on that — after `ESC[1A` it sends no `\r`, and the cursor being at the start of the row is the terminal's guarantee. With the option off, the measurement gave 99 misaligned row starts, 19 same-frame overlays and 2 splices; enabled, all three are zero.
- It was also confirmed that the result is **insensitive to column count** (80 through 500 all come out right), so the width the subprocess assumed never has to be guessed — which is the parameter most likely to be wrong in this approach, and it is avoided rather than tuned.
- **The emulator's viewport is kept small**: it counts "viewport + scrollback" together as readable content, so a viewport larger than the `scrollback` puts content straight into the viewport instead of the scrollback and drops the excess (measured: `rows: 200` left only 200 lines).
- Colour is rebuilt **only for what the subprocess itself emitted**, with no `FORCE_COLOR`: pnpm measured zero colour sequences through a pipe, and they appear only with `FORCE_COLOR=1`. Showing colour would therefore require forcing it to produce colour, which would apply to every subprocess alike (tsc, vite and tsdown all turn colourful), and that is not this tool's decision to make.
- ANSI is emitted **only where the style changes**: a run of same-coloured text needs one sequence at its start. Emitting per character is functionally correct but multiplies the sequence count to roughly the number of characters — which is what the first version did, measurably emitting a full `\u001b[38;5;0;48;5;3m` before every single character.
- `wrappedRows` **strips ANSI before measuring width**: the sequences must be printed as they are but occupy no cells, and counting them inflates every coloured row's width, makes the wrapped-row count too large, leaves the owned area's height bookkeeping too short, and lets the trailing newline push the cursor past the last row into a scroll.
