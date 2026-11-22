# Restore two English change-record filenames to English

## Direct cause

The user pointed out that Chinese appeared under `design/en/` — in the filenames, not the prose.

## Solution

Two English records had Chinese filenames; both are renamed after the English headings already inside them:

| Before | After |
|---|---|
| `2026-10-02-3-refactor-交互层改用inquirer-prompts.md` | `2026-10-02-3-refactor-interactive-layer-on-inquirer-prompts.md` |
| `2026-10-02-5-fix-readline冲突导致取消失效与ctrl-c崩溃.md` | `2026-10-02-5-fix-readline-conflict-breaking-cancel-and-crashing-on-ctrl-c.md` |

The new names come straight from each file's first line (`# 2026-10-02-3-refactor-interactive-layer-on-inquirer-prompts` and `# 2026-10-02-5-fix-readline-conflict-breaking-cancel-and-crashing-on-ctrl-c`); the headings were already right and only the filenames had carried the Chinese over.

Checked afterwards: `design/en/` holds no filename containing Chinese; both languages have 83 records and pair one-to-one by their `date-index` prefix; `verify-md-links` passes, so nothing linked to the old names.

## Approach

**These two were missed when the directory was copied.** Change records are created in both languages, and early on this was done by copying the Chinese file into `design/en/` and then translating the prose. The body was translated and the heading followed it, but nobody went back to the filename — it does not affect reading, only what the directory looks like at a glance, so every earlier review passed over it.

**Only the filenames changed; not a word of the bodies.** Both bodies were already English, and the defect was purely at the filename layer. Under the "increments only" rule, prose that is not wrong should not be touched as a side effect, or the diff would carry material unrelated to this cause.

**The new names reuse the existing headings rather than inventing new ones.** Those headings were fixed during translation and agree with the surrounding prose; a fresh name would create a second way of saying the same thing and drift later. It also makes a point: the headings in these two records were correct all along, and the filename was the one that slipped through.

**Link checking came before renaming.** Records cite each other, so a rename can leave a dead link. Searching the old names across every design document and both READMEs returned zero hits, so nothing referenced them and the rename was safe; `verify-md-links` was rerun afterwards and passed.
