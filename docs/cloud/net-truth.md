# Multiplayer truth (branch cloud/net-truth)

`node tools/net/truth.mjs [--frontier] [--only crash,police]`: two or three real Chromium pages, local broker, questions in `truths.mjs`.

**Never run from start to finish on the final code.** Each result is from its own run; no full "before" run exists.

## Changed
- The host's pause, hidden tab, lost picture or locked phone no longer stops the world: `core/loop.js:620`, `net/rooms.js`.
- Riders of motorcycles and aircraft, and swimmers, can be hit: `net/netactors.js`, `net/netair.js:65`, `systems/fpsmode.js`.
- Broken glass, tills, guns same for both; holes no longer vanish when the host's politics arrive: `net/netseen.js:341`, `networld.js:1053`.
- Prison leaves the room and returns to it: `net/net.js:265`.
- Guest's money and place: `net/netnation.js:71`, `sim/currency.js:324`, `city/origins.js:489`. The currency fix is for single-player saves too.
- People round a guest far off: `city/regionlife.js` (rewritten), `city/streetlife.js:134`.
- Police are asked for until a car is free: `net/netcases.js:169`.

## Before / after (real pages)
- Frontier guest killed and back: 4321 became 40; now same money, place, one body. Host too.
- Frontier guest 850 m off: 0-1 people; now 20, police car beside him within 74 s.

## Passed, both directions
- **Gang City:** shot on foot, driving, passenger, motorcycle, helicopter, boat, roof, ski lift, in a house the other never loaded; both shoot at once; death; one seat, gun, loot; broken out of sight; arrest. Host pause/map/settings, hidden tab (one direction).
- **Frontier:** shot on foot, one shop's loot, 20 s dead line, both crashes. Hidden tab, police (one direction).

## Small Node checks
Street alone: same draws as before. Friend's road wanting 40: 4 before, 40 after. No free car at first: 0 sent before, 1 after.

## Unchecked
- Locked phone and third player: both worlds.
- Gang City: dead line, crashes, police. Swimming ran without a reported failure, line not seen.
- Frontier: other shots, seat, gun, broken, arrest, pause/map/settings.
- Phone layout, WebKit, real iPhone, real network.
- Gang City was not rerun after the last five fixes.

## Tests
`net-airgun`, `net-flight-track` pass on base and FAIL here: their stubs lack `THREE`/`makeCharacter`; not updated. `net-browser` and one `net-return` line fail on base too. `net-land`, `net-pursuit` timed out at 40 s, not compared. Suites not rerun since.

## Left
- Bodies round a far guest appear about one a second (one queue on the host; software rendering).
- Chairlift position is each page's own. A remote player's car takes no bullet damage and stops no rounds.
