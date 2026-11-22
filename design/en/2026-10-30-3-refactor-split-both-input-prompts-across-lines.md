# Split both input prompts across lines

## Direct cause

The Electron mirror address input packed three things into one prompt: what is being edited, the current value, and where Enter and the quit key lead. With the npmmirror address stored, that sentence measured 105 columns and wrapped on an 80-column terminal, with the continuation starting at column 1 and reading like a separate message. The startup-argument input had the same flaw: its prompt was a template string inlined in `controllers.ts`, so a long argument wrapped just the same.

## Solution

Both now follow "the input shows only a title; the current value and the operating hint go on two lines above it":

- Mirror: `mirrorPrompt()` takes no parameter any more, and a new `mirrorPromptNote(current)` returns `current <address>` plus "enter to leave blank restores the default, :q to quit".
- Startup arguments: new `profileArgsPrompt()` and `profileArgsPromptNote(current)`, whose second line is "enter to leave blank keeps it unchanged, :q to quit"; the template string that used to be inlined in `controllers.ts` is gone.

Empty values no longer produce a stitched "current not set"; each says it in a full sentence — "no mirror address set yet", "no startup arguments set yet". The longest line drops from 105 columns to 44.

## Approach

**The wrapping was not the problem; the loss of ownership after wrapping was.** The input component renders its prompt as one line; when it overflows, the terminal wraps it and the continuation starts at column 1. The wrapped-off fragment has no visual connection to the line above, so the sentence reads as two.

**Moving the hint into the owned area is what gets its height accounted for.** `terminal.writeLines()` counts rows with `wrappedRows()`, which measures display width (two columns per CJK character), and erases by that count. Lines the component renders fall outside the owned area and `clearLines()` cannot reach them, so once they wrap they stack up verbatim after returning to the parent menu. Text of unpredictable length therefore belongs in the owned area.

**Two lines rather than one, because the current value alone can be long.** Keeping "current value plus operating hint" together still measured 84 columns and wrapped anyway; with the hint moved off, the value line is at most 44 columns, and both states (value present, empty) stay inside 80.

**Dropping the quotes around the value follows the wording the project already uses.** The line "new name (current xxx, :q to quit)" has long been used by both the profile rename and the instance rename prompts; it puts `current ` directly before the value, with no quotes and no parentheses. The new hint lines follow that, so one batch of copy no longer carries two punctuation styles.

**An empty value is rewritten as a whole sentence rather than forced onto "current".** "Current not set" bolts a prefix onto a state: each half reads fine, the pair does not. With no value there is nothing to be "current" about, so it simply says "no mirror address set yet", which also matches the existing "not prepared yet" and "not built yet" phrasing in the project.

**The verbs in the hint became written register.** The original "press Enter directly to submit empty content and restore the default" was colloquial in three ways: "directly" is a redundant adverb, "submit empty content" turns an input box into a form submission, and "restore the default" was missing its condition. "Enter to leave blank restores the default" fixes all three and matches the sibling line "enter to leave blank keeps it unchanged".
