# Dependencies become class fields instead of inline Bean lookups

## Direct cause

The user pointed out: "我发现大量的 在业务代码里this.beanHelper.instance 你到底有没有好好看隔壁项目 this.beanHelper.instance 应该放在类变量里啊".

When the project moved to the Bean architecture in the previous round, I opened each business method with a local like `const terminal = this.beanHelper.instance(Terminal)` — 73 occurrences across the project (`main.ts` 61, `profiles.ts` 5, `local.ts` 3, `space.ts` 2, `state.ts` 2). That was wrong: the neighbouring `dsh-llm-codebuddy-power` declares dependencies as class fields initialized once, and business methods use only names like `this.storage` and `this.renewal`.

## Solution

- Every Bean class gains dependency fields of the form `private readonly env = this.beanHelper.instance(Environment)`.
- Every in-method `this.beanHelper.instance(...)` is removed in favour of the named field.
- Same-named locals that existed only to hold a Bean (`const spaces = ...`, `const profileStore = ...`) are deleted, so one dependency never has two names inside one method.

## Approach

This is not merely "the neighbour does it that way". Fetching a Bean inside a method re-walks the container's `classPool.find(...)` every time, whereas a field is resolved once at construction and is afterwards a property read on the object. More important is **naming**: locals get ad-hoc names, so the same dependency ends up called `spaces`, `spaceStore`, and `profiles` in different methods, and a reader must trace where each came from before knowing what it is. Fields concentrate "what this class depends on" at the top of the class body, readable in one pass, and leave the method bodies free of dependency-fetching noise.

The initialization timing is safe: `BeanType`'s constructor is `constructor(protected beanHelper: BeanHelper)`, parameter properties are assigned after `super()`, and instance field initializers run immediately after, so `this.beanHelper` is always available there. `instance()` returns a lazy proxy, so fetching one does not actually construct the sibling; A's field fetching B while B's field fetches A therefore cannot recurse during construction — verified, `stateStore.needsDailyCheck()` (which reaches `Environment` through its field) and `local.runVersion` both work.

Two previously inconsistent shapes were unified along the way: the chained `this.beanHelper.instance(SpaceStore).listSpaces()...` in `pinnedSpaces()` and the multi-line `await this.beanHelper.instance(LocalOperations).runVersion(...)` in `launchProfile()` now read `this.spaceStore` / `this.local`; the duplicate local (`const store = ...`) that `renameProfileDir` kept alongside the field is gone too.

**Left unchanged**: the three `helper.instance(...)` calls in `run()` and the top-level `finally`. Those are module-level functions with no `this`, and that is precisely where the container is created and should be the only place fetching directly; forcing them into some class's field would only raise the question of *which* object's container to use.
