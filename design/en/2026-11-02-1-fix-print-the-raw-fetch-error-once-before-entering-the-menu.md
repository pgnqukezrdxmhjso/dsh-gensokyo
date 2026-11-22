# Print the raw fetch error once before entering the menu when tag fetching fails

## Direct cause

When GitHub returned 403, the user saw only one truncated line above the menu: `获取 tag 失败：GitHub API 403：{"message":"API rate limit exceeded for 5.34.220.16. (But here's the good news: Authenticated requests get a higher rate limit. Check out the documentation for more details.)","documentation_url":"htt`.

That line sits above the menu and must be clipped to the remaining height — the library's list renders below the owned area, and once the two together exceed the terminal it scrolls, after which the top row of the owned area falls into the scrollback and can never be erased. A long error is therefore always cut in half, and half an error is worse than none: the user learns neither the full cause nor whether more text followed.

## Solution

The failure result from `loadTags` is split in two:

- `report` keeps only `获取 tag 失败`, for the line above the menu.
- A new `TagLoad.failure` carries the full cause, which `runMenu` prints into the terminal history with `console.log`.

`runMenu` now runs in the order "fetch → print the full cause → wait for one Enter → enter the alternate screen → open the menu". A new `describeNetworkError` (`base/fetch.ts`) extracts the raw error text from `error.cause`.

## Approach

**The full cause belongs in the terminal history, not in the menu area.** The menu area is the manager's own canvas and is bounded by screen height; the terminal history is not. Each carries one job: the menu says "it failed", the history says "why".

**Printing is not enough on its own; it must also wait for one Enter.** The first attempt merely moved `console.log` before `takeOverScreen()`, assuming that put it in the history. The user measured otherwise — the failure message never appeared before the menu. The reason is that entering the alternate screen sends `ESC 7 + ?47h + 2J + H`, and that `2J` clears the screen, wiping what was just printed. So ordering needs a pause as well: `waitEnter` erases only the line it rendered (`clearPromptOnDone`) and leaves the error above it intact.

**No Enter on success.** There is nothing for the user to confirm, so one more keystroke would be pure overhead.

**`cause` must be read, or only a useless sentence remains.** undici always throws `TypeError: fetch failed` for connection-level failures and puts the real reason in `error.cause`. Reading only `message` gives the user `fetch failed` at exactly the moment they need the cause most — which says nothing. Measured across three cases: an unreachable proxy port yields `connect ECONNREFUSED <host>:<port>`, a nonexistent host yields `getaddrinfo ENOTFOUND <host>`, and a connection dropped during the TLS handshake yields `Client network socket disconnected before secure TLS connection was established`.

**What is printed is the raw error, unprocessed and unexplained.** Along the way I appended `（代理不可达）` to `ECONNREFUSED` and `（经代理 <地址>）` to proxy-path failures — both were substitute wording of my own invention. The user wants the error as it is, because that is what tells them whether the problem is the proxy, DNS, or the target site. Any substitution or added interpretation makes that judgement for them.

**The `本地版本的构建、删除不受影响` line is gone.** It was a reassurance note, and the cause itself already covers what matters; one more explanatory line costs the very row above the menu that was scarce.

## Additional benefit

The `-r` direct-launch path benefits too: it already printed the failure through `directReport`, which used to hold the same pre-assembled `获取 tag 失败：…` sentence. It now shares one raw source with the menu path, so the two can no longer drift apart.
