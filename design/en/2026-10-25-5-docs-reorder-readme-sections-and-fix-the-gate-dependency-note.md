# Reorder README sections and move the gate dependency note into secondary development

## Direct cause

The user raised two points. First, "Usage" sat after "Features", so a reader meets a long list of features before learning how to run anything, when the command is what they came for. Second, the old "Development dependencies" section said `pnpm verify` only works when the repository sits under a checkout's `packages/my/`, which states the causality backwards — `dsh-pgnqukezrdxmhjso-base` is the author's own separate repository that happens to be placed beside the plugin, not something that appears from being put under `packages/my/`.

## Solution

Two changes, mirrored in both languages:

| Change | Content |
|---|---|
| Section order | "Usage" (with options and examples) moves ahead of "Features", right after "Installation" |
| Old "Development dependencies" | removed from under "Installation" |
| New "Gate checks" | added under "Secondary Development", describing the side-by-side layout with a directory tree |

The new order is Installation → Usage → Features → Instances → Profiles → dsh version used for development → Secondary Development. The heading line numbers match across languages (Installation and 安装 both at line 17, Usage and 使用 both at 48, Features and 功能 both at 120).

The new section describes the actual situation: `pnpm verify` runs `pnpm -C ../dsh-pgnqukezrdxmhjso-base run verify`, that is, it calls the sibling repository by relative path, so the requirement is "clone it next to this repository" and the parent directory can be named anything.

## Approach

**Sections follow the reader's search order, not the information's logical hierarchy.** "Features" holds three tables and over a hundred lines — the longest stretch in the document. It earns its place when someone is deciding whether to use the tool or looking up what an entry does, but whoever opens the README first wants to run it. Moving "Usage" forward means installation flows straight into a command; anyone who wants depth keeps reading. Nothing is lost, only the entry point is brought forward.

**That old paragraph was making two claims at once, and conflating them is what made it wrong.** It wanted to say both "what `pnpm verify` requires" and "is this dependency installed with the tool". The real answer to the first is "a sibling `dsh-pgnqukezrdxmhjso-base` repository"; the answer to the second is "no, it is a development-time gate only". The original sentence treated "being under `packages/my/`" as a precondition, which implies that directory layout belongs to this project — when it is really the author's own working arrangement. Split apart, it states only facts: which repository, where it goes, what breaks without it.

**It belongs under "Secondary Development" rather than "Installation".** Someone using the tool never needs `pnpm verify`; it is for changing code or before committing. Leaving it in Installation suggests it is a usage prerequisite and adds a doubt about whether something was missed.

**A directory tree instead of a sentence about position.** The word "sibling" can be read as "under the same parent" or as "on the same level". A drawing settles both readings, and it removes any need to mention `packages/my/`, a path irrelevant to this project.
