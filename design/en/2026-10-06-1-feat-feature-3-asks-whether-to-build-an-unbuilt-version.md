# Feature 3 asks whether to build an unbuilt version

## Direct cause

Feature 3 lists every version under `versions/`, unbuilt ones included, but picking one of those only produced "not built yet, …\apps\cli\lib\bin.js is missing, pick 2 in the main menu to clone and build it", followed by a return to the menu. The user picked that version and got an instruction to go somewhere else.

## Solution

Picking an unbuilt version now asks "launching X needs a build first — build it?" before the log view opens:

- "Yes" → runs `pnpm install` then `pnpm run build` in the log view and, on success, **continues to launch** that version in the same log view.
- "No" → nothing is launched; the menu returns.
- Build failure or Ctrl+C → **stays in the log view**, stating "not launched", until the user presses `q`.

The change is confined to `runExisting()` in [main.ts](../../src/main.ts): `buildVersion` and `askConfirm` already existed and `LocalVersion.built` was already there, so `local.ts` and `environment.ts` are untouched.

## Approach

Conclusion: **settle "an unbuilt version cannot run" at the moment the user picks it, rather than sending the user back to the menu.**

- Reaching the goal of "the version the user picked actually runs" means adding the build step before launching; a build is a subprocess lasting minutes, so it belongs in the log view — otherwise the user can see no progress and cannot abort it.
- Because the build runs inside the log view and "should it build?" is an interactive component that must live outside it, the question can only sit between the two: after the pick, before the log view. That is the same reason feature 2 asks before cloning — asking up front lets the user walk away instead of waiting for the action to finish before answering.
- Because picking the version meant wanting to run it, a successful build continues to the launch rather than stopping there: stopping would make the user pick the same version twice. That is also what feature 2 does, building right after cloning without returning to the menu.
- A failed or aborted build deliberately **does not return to the menu automatically**, because the reason sits in the lines that just scrolled past: leaving would carry the scene away and leave only a conclusion. Staying until `q` keeps the log visible. The cost is that this path closes the view separately from the others ("no" and "launched and exited").
- Answering "no" launches nothing, because an unbuilt version cannot run anyway; no log view opens (there is no subprocess to run), so it prints one line and waits for Enter, matching feature 3's other early returns.
- Unbuilt versions are **still listed** rather than filtered out: they are something the user holds, and hiding them would suggest the versions were lost. What needed fixing was "picking it accomplishes nothing", not "it shows up in the list".
