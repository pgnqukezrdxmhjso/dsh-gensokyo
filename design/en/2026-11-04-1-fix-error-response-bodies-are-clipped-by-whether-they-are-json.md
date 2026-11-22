# Error response bodies are clipped by whether they are JSON, not by a flat count

## Direct cause

The full error printed after `获取 tag 失败` was still being cut off:

```
GitHub API 403：{"message":"API rate limit exceeded for …","documentation_url":"htt
```

The trailing `htt` is the cut point.

Both error constructions in `base/github.ts` wrote `body.slice(0, 200)`, and that rate-limit body is **276 characters** — slicing exactly through the middle of `documentation_url`'s URL. The user could neither read GitHub's explanation nor reach the help link.

## Solution

A new `failureReason(body)`:

- **JSON (starting with `{` or `[`) is kept whole**, with runs of whitespace collapsed to single spaces.
- **Non-JSON is clipped at 200 characters**, with `…` appended when longer.

Both `fetchJson` and `releaseBodyOf` now use it.

## Approach

**The clip exists to stop an HTML page from flooding the screen, not to stop JSON.** On failure GitHub may return a whole HTML page (a proxy interception page, a gateway error page), and a few thousand characters in the error message would squeeze the menu's own text off the screen; a GitHub JSON error body is only a few hundred characters, so keeping it whole costs nothing. Governing both unlike things with one character limit applies the anti-HTML measure to JSON by mistake.

**The JSON carries the concrete link the user needs.** `documentation_url` is the only authoritative explanation for this failure, and cutting it deletes the most valuable part. The criterion therefore belongs at "is this a structured error" rather than "how long is it".

**Collapsing whitespace is necessary.** The error ends up in the terminal history via `console.log`, and JSON may contain `\n` (a multi-line message, for instance); without collapsing, one error would be split across several lines, which also conflicts with the "print the full cause once, wait for one Enter" flow.

**Two cases measured.** The real 403 body: 276 characters in, 276 out, `documentation_url` intact, no newline. A constructed 502 HTML page: 962 characters in, 197 out, with an ellipsis and no newline.

## Additional benefit

`failureReason` lives in one place, so the two call sites can no longer diverge — previously each had its own copied `slice`.
