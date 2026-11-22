# "Do not build" is refused when there is neither an instance nor a local version

## Direct cause

The clone options include "do not build". Choosing it clones the tag successfully, and the code still creates a default instance bound to that version — whether an instance is created depends only on whether one exists yet, not on the build choice.

So a first-time user could end up with an instance bound to an unbuilt version: launching reports "尚未构建", and that instance is the only thing on the machine.

## Solution

`cloneTag` decides once, before showing the options:

```js
const willCreateSpace = this.spaceStore.listSpaces().length === 0
const mustBuild = willCreateSpace && this.env.listLocalVersions().length === 0
const cloneOptions = mustBuild
  ? CLONE_AFTER_MENU.filter(option => option.key !== 'none')
  : CLONE_AFTER_MENU
```

`willCreateSpace` used to be computed separately further down; it is now computed here and reused.

## Reasoning

**Blocking before the choice is clearer than reporting after it.** Allowing "do not build" would make the user wait through a clone, create an instance, try to launch it, and only then learn they walked into a dead end — and the error would be talking about something else than the choice they made.

**Only this one combination is blocked, not "do not build" itself.** Once an instance or any local version exists, "do not build" is meaningful: the user may simply want the source now and the build later, and they still have something that runs. Only with zero instances and zero local versions does "do not build" turn the machine's one usable thing into a broken instance.

**The check uses two `length === 0` rather than asking "can anything launch now".** The former is a fact settled before this step; the latter would inspect each instance's bound version and build output, costing more and growing with the instance count.

## Verification

| Instances | Local versions | Clone options |
| --- | --- | --- |
| none | none | build the runtime, build the runtime and the desktop app |
| none | some | all three |
| some | none | all three |
| some | some | all three |
