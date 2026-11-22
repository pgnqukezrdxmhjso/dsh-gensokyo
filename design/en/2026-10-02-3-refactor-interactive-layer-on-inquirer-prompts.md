# 2026-10-02-3-refactor-interactive-layer-on-inquirer-prompts

## Direct cause

The user asked whether this was the best interactive library available and what Vue uses, and after learning that `@inquirer/prompts` is the current de facto standard, chose it. The previous interactive layer was hand-written numbered input on `node:readline`: feature 1's 25-item tag list was navigated by typing a digit, as were the version lists in features 2, 3 and 4 — none with arrow-key movement or type-ahead filtering.

## Solution

Install `@inquirer/prompts`; in `prompt.ts`, list selection moves to its `select` component and yes/no confirmation to its `confirm` component. All five list selections in `main.ts` (main menu, feature 1's tags, feature 2's tags, feature 3's versions, feature 4's versions) become dropdowns, and the cancel key changes from `q` / `0` to Esc. Paging and "press Enter to return to the menu" stay on `node:readline`'s `question`.

## Reasoning

**Conclusion: selection and confirmation go to the library, paging and Enter go to `node:readline`; the two have different jobs and each uses what suits it.**

**Paging does not use the library.** `@inquirer/prompts` has no "press any key to continue" component; the nearest is `input`, but that is a text field: it shows a cursor and requires typing before submitting. At both paging points the user's intent is simply "finished this page, continue", and being asked to type is the wrong semantics. `readline.question` is exactly "print a prompt, read one line", so pressing Enter suffices. Both interactions are trivial (read one line), so handing them to a library is worse; two sources therefore coexist, each responsible for what it does well.

**`@inquirer/prompts` rather than `inquirer`.** Measured, `inquirer` 14.2.2's dependencies include `@inquirer/prompts ^8.7.2` — the package itself is now only a wrapper around the newer components. The two have no capability difference any more, and depending on the latter removes a layer of indirection.

**Neither `prompts` nor `@clack/prompts`.** `prompts` has the highest weekly downloads (74 million) but only a handful of basic components; `@clack/prompts` is the flashiest and suits the welcome screen of a product-grade CLI. What this script needs is `select`'s arrow keys and filtering plus `confirm`, which is exactly what `@inquirer/prompts` provides.

**The cancel key changed from `q` and `0` to Esc.** With `select` the library takes over key events, and Esc is its default cancel key; handling `q` and `0` ourselves would then clash with the library's filter input, since a user typing to filter would have `q` read as a filter term rather than a cancel. Letting Esc alone carry cancellation is clearer and matches the library's own hints.

**Esc at the main menu means exit rather than "cancel and stay put".** The menu is the top level of the script and has no parent to return to; if Esc returned undefined and the loop continued, the user would find Esc does nothing at the main menu — which is genuinely having no way out. Esc is therefore equivalent to the "exit" entry in the list; both end the script.

**`printList` and the numbering are removed entirely.** The `select` component renders the list and its highlight itself, so printing a second numbered copy would put the same content on screen twice. The old `askIndex` (returning an index) is likewise replaced by `askChoice`, which still returns a 1-based index so callers keep their `choices[index - 1]` form.

## Verification

- oxlint: 6 files, 0 warnings, 0 errors (added the missing end-of-file newline in `prompt.ts`).
- Syntax check: `node --check` passes for all six files.
- Module loading: `prompt.ts` exports `DEFAULT_LIST_SIZE, askChoice, askConfirm, closePrompt, printBlank, printPaged, waitEnter`, matching `main.ts`'s imports.
- Confirmed exports: `@inquirer/prompts` actually exports `Separator, checkbox, confirm, editor, expand, input, number, password, rawlist, search, select`; `select` and `confirm` are functions and directly callable.
- Install: `pnpm add @inquirer/prompts` succeeded with `+22` packages; `package.json` lists `@inquirer/prompts ^8.7.2` and `semver ^7.7.2` under dependencies, recorded in the dsh repository root `pnpm-lock.yaml`.

## Files involved

- [src/prompt.ts](../../src/prompt.ts): switches to `select` and `confirm`, keeps `readline`'s `question` for paging
- [src/main.ts](../../src/main.ts): five list selections become dropdowns; `printList` and the numbered prompts are removed
- [package.json](../../package.json): adds the `@inquirer/prompts` dependency
