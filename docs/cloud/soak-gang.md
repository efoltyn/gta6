# Long play in Gang City

No long soak finished: all were stopped on the coordinator's word. Leaks were found by reading, then proved with short loops in Node (phone profile, no drawing, no graphics memory).

## Fixed
- **The dead never left.** A body taken by the ambulance stayed on `cityPeds` for good, whole body included. Now everybody leaves by one way out: `peds.js` `cityPedOff`, `cityFreeBody`, reaped after the walk; `police.js` and `occupy.js` use it.
  - 30 dead walkers and 30 dead officers collected: roster 267 → 334 before; with 15 + 15, 173 → 173 after.
  - Still in memory after removal: 30 of 30 before, 2 of 30 after.
- **People stood down from a post** stayed in the crowd brain's list: 15 of 15 before, 3 of 15 after (their queued work was run first).
- `reactions.js`: a record of everybody ever near you, never dropped. Gone when he leaves the world.
- `gore.js`: a blood pool held its owner's body.
- **Burnt cars**: paint caches kept every burnt car's materials (`crashdeform.js`, `crashfx.js`, `strike.js`, `pedinstance.js`, `airport_kit.js`, `tattoo.js`). 40 blasts used to leave 756 body meshes, 24 now leave none listed. Part of the 756 may be the test's: Node never draws, and drawing also lets go.
- `inventory.js`: a dropped gun was modelled twice; now once, same size (5 guns).
- **Into prison** (`wanted.js` `jailSteps`, `prison_bridge.js`, `state.js`): longest turn, first time, 32.9 s → 3.9 s, behind the black. A direct transfer now also counts as an arrest.
- `folks.js`: furnishing a house no longer rewrites 33,700 rows (`tools/test-folks-register.mjs`: 60 changes, same result).
- `gangmansion.js`: men wait for their car's look, at most 5 s. Longest car step 0.74–1.43 s → 0.21 s; the earlier runs were on a busier machine.

## Looked at, no leak found
Prison and back 8 times: updaters, callbacks, inmates, guards flat; the last three trips added 9 MB of heap. Two districts back and forth: colliders flat, buffers slowing (569, 581, 585, 593 MB). Death and respawn 8 times: updaters and callbacks flat. Dropped guns, owned cars, dogs, jets, missiles, wall damage, armour: nothing kept.

## Not checked
- Any play over a few minutes; Chromium, WebKit, a real iPhone; graphics memory.
- Multiplayer: read only. A host's collected bodies now leave its list, so guests should be told "gone".
- Frontier: only start, the people loop and 12 s of steps, no errors logged.
- The repo's test suites were not run after these changes.
- Police chases: a short loop, heap still rising (629 → 707 MB) while the city streamed in; not settled.

## Left
- Single prison builders (guards, inmates, gunroom) still take up to 3.9 s behind the black.
- First car of a look for a gang: up to 0.21 s.
- `gore.js` `dbOwners` stops taking new trim boxes at 65,535 owners; not seen reached.
