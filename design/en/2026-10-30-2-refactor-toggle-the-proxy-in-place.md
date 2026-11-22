# Toggle the proxy in place

## Direct cause

Toggling "Follow system proxy" on the main menu took two keypresses: one to select it, then a screen that printed "proxy closed" or "proxy enabled (system settings) · address: …" and waited for another Enter before returning to the menu. The menu row already carries that state — by the time you are back it reads "follow system proxy (closed)" or "follow system proxy (enabled · http://…)" — so the report page was saying the same thing.

## Solution

`toggleProxy()` now does three things: flip the state, write it back, and apply the result to the current process and the child processes it starts. The clear-screen, the printed result and the wait for Enter are gone, along with the five texts that only served that screen: `PROXY_CLOSED_DONE`, `PROXY_ON_NO_ADDRESS`, `PROXY_ON_NO_ADDRESS_NOTE`, `proxyOnSource` and `proxyOnAddress`. The function no longer needs `async` (nothing is awaited), and `await handler()` at the call site works the same on a synchronous return value, so the caller is untouched.

## Approach

**Whether the toggle can happen in place depends on whether the menu recomputes that row each round.** `menuLoop` is a `for (;;)` that calls `settingEntries()` every iteration, which reads `followSystemProxy()` and the current system proxy address. Changing the state therefore changes the text drawn on the next round — in-place toggling already worked; the screen was an extra report layer on top.

**That layer duplicated the menu label in all three cases, only with different words.** Closing printed "proxy closed" while the menu says "follow system proxy (closed)"; enabling with an address printed "proxy enabled (system settings) · address: …" while the menu says "follow system proxy (enabled · http://…)"; enabling without one printed "no system proxy address found, this run is unaffected" while the menu says "follow system proxy (enabled · no system proxy configured)". The third wording is a little more explicit, but the user still sees "no system proxy configured" in the menu, and keeping a whole screen plus an extra Enter for that one sentence costs more than it returns.

**What was removed is text, not behaviour, so the texts that are no longer referenced had to go with it.** Those five were used only by that screen and would be dead code; `PROXY_OFF` and `proxyOn()` are still used by `settingEntries()` and stay. The build shrank from 324.74 kB to 323.76 kB.
