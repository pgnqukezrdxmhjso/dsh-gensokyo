# Make the quit signal case-insensitive and reject illegal filename characters

## Direct cause

Testing the new validation flow, the user typed `:Q` (capital):

```
── 新建 profile qwe-:Q ──────
Error: ENOENT: no such file or directory, mkdtemp
  '...\instances\qwe\data\profiles\.:Q.staging-XXXXXX'
```

Two defects collapsed onto one path:

- `:Q` was not recognized as the quit signal — only lowercase `:q` matched — so it was submitted as an ordinary name.
- `:Q` then passed `profileNameAvailable`, and `:` is an illegal filename character on Windows, so dsh crashed only once it reached `mkdtemp`.

## Solution

- The quit signal becomes case-insensitive: a new `isExitSentinel` lowercases before comparing, so `:q` and `:Q` both exit.
- New `nameHasIllegalChars` (in `environment.ts`) rejects `< > : " | ? *` and control characters per Windows filename rules. Both `spaceNameAvailable` and `profileNameAvailable` call it.
- The two failure messages now mention path separators and illegal characters (`< > : " | ? *`).

## Approach

Why the quit signal must ignore case: it is typed by a person, and the input field's Shift state is not under this tool's control. Demanding exact lowercase attaches an invisible precondition to quitting — the user believes they quit while actually submitting a name. That is not something to solve by asking users to remember a case, and the cost is one `toLowerCase()` before comparison, so it is relaxed outright. The trade-off is that names like `:Q` become unusable too, but the character check below already forbids them, so nothing is lost.

Why illegal characters are rejected here rather than left to dsh: dsh's `resolveProfileDir` rejects only the empty string, `/`, `\`, `.`, `..`, and `node_modules` (`packages/boot/app-boot/src/profile.ts`); it never looks at Windows illegal characters. It splices the name straight into the staging directory path and therefore crashes in `mkdtemp`, with a message containing only that path, so the user cannot tell the name was wrong. The manager is the sole source of that name, which leaves the manager as the only place to catch it — caught here, the user edits one character and continues; left to dsh, it is an opaque stack trace.

The character set is Windows' rather than the current platform's: configuration produced here can be copied to another machine, and a directory built on Linux with `:` in its name can never be built on Windows — leaving the user with "it worked yesterday". Rejecting them everywhere costs a handful of unusable characters and buys a name that holds on every platform.

`nameHasIllegalChars` lives in `environment.ts` rather than `profiles.ts` because both instance names and profile names need it, and `profiles.ts` already imports `space.ts`; exporting it from `profiles.ts` back to `space.ts` would create a cycle. `environment.ts` is the shared lower layer both already depend on, so either side can import it without introducing a new dependency direction.
