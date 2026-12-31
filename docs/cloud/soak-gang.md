# Long play in Gang City

No long soak finished (stopped by the coordinator). Leaks were found by reading, then checked with short loops in Node: phone profile, no drawing.

## Fixed
- **Collected dead stayed on `cityPeds`, body included.** One way out now: `peds.js:3043` `cityPedOff`, `:3052` `cityFreeBody`, `:10625`; used by `police.js:4520`, `occupy.js`. Roster after 30 collected: 267 → 334 before; after 15: 173 → 173 now. Still in memory: 60 of 60 before, 2 of 30 now.
- **People stood down** stayed in the brain's list: 15 of 15 before, 3 of 15 now, once their queued work had run.
- `reactions.js:1240`: records of everybody ever near you. `gore.js:4729`: pools held bodies.
- **Burnt cars**: paint caches let go (`crashdeform.js:622`, `crashfx.js`, `strike.js`, `pedinstance.js`, `airport_kit.js`, `tattoo.js`). 40 blasts left 756 body meshes; 24 now leave none in the top 45 rows. Part of the 756 may be the test's own: drawing also frees them.
- `inventory.js:339`: a dropped gun was modelled twice, now once, same size.
- **Into prison** (`wanted.js:2803`, `prison_bridge.js:47`, `state.js`): longest turn 32.9 s → 3.9 s, behind the black. A direct transfer now counts as an arrest.
- `folks.js:132`: a furnished house no longer rewrites 33,700 rows (`tools/test-folks-register.mjs`: 60 changes, same result).
- `gangmansion.js:349`: men wait for the car's look, 5 s at most. Longest car step 0.74–1.43 s → 0.21 s (earlier runs on a busier machine).

## No leak found
- Prison and back, 8 trips: updaters, callbacks flat; last three +9 MB heap.
- Two districts back and forth: colliders flat, buffers slowing (569, 581, 585, 593 MB).
- 8 deaths: updaters, callbacks flat.
- Guns, owned cars, dogs, jets, missiles, wall damage, armour: nothing kept.

## Not checked
- Play beyond minutes; Chromium, WebKit, iPhone; graphics memory.
- Multiplayer: read only. Collected bodies leave the host's list, so guests should be told "gone".
- Frontier: only start, the people loop, 12 s of steps; no errors logged.
- Repo test suites.
- Police chase: heap still rising (629 → 707 MB) while the city streamed in; unsettled.

## Left
- Single prison builders: up to 3.9 s, behind the black.
- A gang's first car of a look: up to 0.21 s.
- `gore.js` `dbOwners` ignores new trim after 65,535 owners; not seen reached.
