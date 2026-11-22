# 2026-10-03-4-refactor-layer-the-current-state-by-script-then-feature

## Direct cause

The Features area of the current-state description was using Approach as a feature list: under `### dsh multi-version management scripts` there were only Description, Files and Solution, while the script's actual behaviour — list height limit, looping and the boundary line, number jumping, how cancelling works, the Ctrl+C distinction — sat inside a dozen Approach bullets, and no feature heading existed at all. The user therefore asked for a "script first, then feature" layering.

## Solution

The Features area becomes two levels: `###` is a script, `####` is a feature.

- `### dsh multi-version management scripts` splits into five features: read a tag's release notes, clone a tag into versions, launch a version already in versions, make a compiled version the current, and the shared interaction layer.
- `### Plugin gate aggregation script` splits into "summarise the gate results".
- Every feature carries the four items — Description, Files, Solution, Approach — and the original Approach bullets moved into the feature they belong to.

Over-long lines were split at the same time: the Chinese file's longest line fell from 2684 characters to 282, the English one from 7104 to 480.

## Reasoning

**Conclusion: what was missing is the feature level itself, not an ordering problem. The old structure wrote behaviour under Approach, leaving no way to look anything up by feature.**

**The feature level had to be added rather than the order adjusted.** The old structure's fault was a missing level: no feature headings existed under the script heading, so the script's behaviour could only ride inside Approach bullets. To confirm "what happens when the build output is missing at launch", a reader had to walk a dozen bullets one by one. With the feature level in place, each feature's description, files, solution and approach sit together and can be located directly.

**The script level has to stay.** This repository differs from the other plugins under `packages/my/`: those are single wholes, so a feature heading can be a top-level `###` directly. This repository holds two mutually independent wholes — `scripts/dsh-versions/` and `verify.ts` — so the script name is a real grouping rather than an invented one. Dropping that level would place two unrelated feature sets side by side at the same level and hide the fact that they belong to different files.

**Feature headings dropping to level four still holds.** The design-doc rules require "a detailed description per feature (feature heading; description, implementation file location, solution, approach, etc.)", which asks that a feature have its own heading and expand those items, without fixing the heading level. The extra level comes from a real file grouping, so keeping the script level and putting features at level four meets that requirement without losing information.

**The shared interaction layer is its own section rather than spread across the four features.** The menu, list selection, Yes/No confirmation and Enter-to-page are shared by all four features and implemented in one file, `prompt.ts`. Spreading them out would repeat the same rationale four times; as one section, the four features' Approach entries only need to refer to it.

**List behaviour counts as a feature, not as approach.** The height limit, looping, the boundary line and number jumping are behaviour the user perceives directly, which makes them description; only the trade-offs behind them (why it caps at 16, why the boundary line sits at the end, why `select` was kept rather than swapped for `search`) are approach. The original mixed the two together, which is exactly what made the Features area look empty.

**Over-long lines were split.** The rules forbid one long, hard-to-read block of text. The Chinese file had a single 2684-character line packing a dozen independent topics together, and the English file's longest was 7104 characters. Grouping by topic and demoting long entries to sub-items puts a topic's conclusions next to each other and keeps each entry short.

## Verification

- Level structure: the Chinese file's headings run `## 简介`, `## 宏观描述`, `## todo`, `## 功能`, `### dsh 多版本管理脚本`, five `#### ` feature headings, `### 插件门禁汇总脚本`, `#### 汇总各门禁结果`; the English file is isomorphic.
- Content complete: every original Approach bullet is now inside some feature's Approach or description, with none dropped.
- Line length: Chinese longest 282 characters (88 lines), English longest 480 characters (96 lines).
- End-of-file newline: one newline in both files.
- oxlint: no code changed this round; the six script files and all sources are untouched.

## Files involved

- Project state docs (one Chinese, one English): the Features area becomes "script then feature", feature headings added, original Approach bullets moved to their features, over-long lines split
