# Continue, and the ten groups

## What Continue lost
Everything the game can say about itself was written down before a save and again after Continue (`node tools/continue-audit.mjs live|back|diff <dir>`).
These did not come back, and now do:

1. the two crowds at the gate: who they are, how many, where they stand, how angry
2. the gate itself: the shield line, the captain, what they came about, whether you have picked a side
3. rallies and crowds elsewhere in the streets
4. the clock and the day (every promise, rent and election counts from it)
5. the people you know by name, with their money
6. the city council
7. the billionaires' families
8. company owners (each Continue hired a new one)
9. the royal house (each Continue gave the king a second wife and three more children)
10. the Magnate, the Don and the other VIPs (a new one each time)
11. the news
12. calls, missed calls and messages
13. the papers on the President's desk
14. the stores that pay you
15. house, drug and car prices
16. price charts, food prices and how much of each thing was bought
17. where you live and your garage
18. everybody's own life: it ran on the computer's clock, so a night away from the game was two days of wages, meals and hunger for the whole city

One way to keep something now: `CBZ.cityKeep(key, save)` in `src/city/worldstate.js`. Nothing is written for a world its owner has not read yet: the
first autosave after Continue used to wipe what was about to be restored.

The loading card stays up till everybody near you has a body (`CBZ.cardWaits`, `src/systems/state.js`). `node tools/continue-page.mjs <dir>` proves it in a browser.

## The groups (`politics.js`, `causes.js`, `movement.js`)
Every President governs with a coalition that has the seats, and it is who his partners are that decides who he backs.
When you are not President: find a group where it meets, join, do what its leader asks, rise, take it over, buy rifles, and call everybody to the White House.
`node --max-old-space-size=6000 tools/movement-check.mjs [--gang] [--fast]` plays all of it.

## Running for office

You run by posting it. Write "I'm running for president" (or mayor, governor, senator) on Holler, from anywhere, and you are on
the ballot that minute. It costs nothing. The line under the post says what it will do before you send it. "I'm dropping out"
takes you off again.

Money buys ads and nothing else. Holler has a page for it, and Nora Quill sells them too: type any sum. Each dollar is worth a
little less than the one before, and a country costs more to reach than a town. Your face goes up on billboards near the count
and strangers see your post.

The board outside city hall only shows who is in office, who is running and when votes are counted. The fee, the "your name
here" box and the sign-up at two clerks' windows are gone. What you have spent, and your billboards, come back with Continue.

Check: `node --max-old-space-size=6000 tools/running-check.mjs [--gang]`.
