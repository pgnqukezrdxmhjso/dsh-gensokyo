# The title bar and status line yield the screen to the body in a short terminal

## Direct cause

Measured by the user: in a very short terminal the screen holds nothing but the title bar and the status line, with no body line at all — nothing readable.

Both of them wrap (the status line can take three or four rows in a narrow terminal), so together they easily consume more than half a screen. The shorter the terminal, the worse the ratio: in a four-row terminal three of the four rows are decoration and the body keeps one.

## Solution

A test inside `render`:

```
title bar rows + status line rows ≥ terminal height × 50%  →  draw neither
```

When the test holds, `titleRows` and `chrome` both become zero and the body takes the whole screen. Hiding changes the page count, the page count changes the status line's width (its text carries "第 N/M 屏"), so the decision is **re-evaluated once against the new page count**, and the layout is redone if the two disagree.

## Approach

**Content outranks decoration.** Both the title bar and the status line are supporting information: the title says which release is being read, the status line says which page and which keys. The body is the entire purpose of the screen. When the two conflict in a short terminal, dropping the supporting information is what preserves the purpose.

**Fifty percent is the threshold the user gave.** At that ratio the body is already too short to be worth reading — a four-row terminal leaves one body row, so a release takes a dozen or more turns to read; better to give the whole screen to the body. The test uses `≥ 50%` rather than `> 50%`: at exactly half the decoration is no smaller than the body and equally deserves to yield.

**Both are hidden together rather than the title alone.** Leaving the status line alone still costs two to four rows for little gain, and a lone key-hint line sitting by itself reads even less like body text. The user also asked explicitly for both to be hidden.

**The cost is losing the key hints and the page number entirely.** This was confirmed with the user before implementation, who chose "hide both completely". At that point the user can only rely on keys they already know.

**The test must be evaluated twice because it is self-referential.** Hiding changes the body budget → changes the page count → changes the status line's text width → changes the decoration rows → back to the test itself. So it is evaluated once from an estimated page count, then again from the real page count, and the layout is redone if they disagree. In practice it settles within two passes, since the height yields only "hide" or "show".

## Measured

| Height | Columns | Decoration rows | ≥50% | Hidden | limit | Frame rows |
|---|---|---|---|---|---|---|
| 4 | 40 | 3 | yes | **yes** | 4 | 4 |
| 4 | 80 | 2 | yes | **yes** | 4 | 4 |
| 6 | 40 | 3 | yes | **yes** | 6 | 6 |
| 6 | 80 | 2 | no | no | 4 | 6 |
| 8 | 40 | 3 | no | no | 5 | 8 |
| 8–24 | 40 / 80 | 2–3 | no | no | measured | equals height |

Every combination produces a frame exactly the terminal height, and at four rows and at six rows in 40 columns the body takes the whole screen.
