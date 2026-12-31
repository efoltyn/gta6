# Long play in Frontier: what grew, what was fixed

Node, phone profile, after forced collections, compressed laps. No phone or browser.

## Memory per lap
| | before | now |
|---|---|---|
| Arrest and release, heap | about +30 MB | +9 MB (653 -> 688, laps 2-6) |
| Tour of six towns, heap | about +20 MB | +15 MB (634 -> 695, laps 2-6) |
| Buffers, either | about +30 MB | flat (280-333 MB) |
| Standing still | not measured | flat (570-574 MB) |

**So growth is much smaller, not gone.** No single holder of the rest was found. Part of "before" was a fault of the bench (`tools/lib/city-node.mjs`, fixed).

## Who held it
- **Each old jail**: its doors (`src/systems/bodydoors.js`), minds and leaders (`brain.js`), beds, chairs and hooks (`src/core/prisonlazy.js`, `src/entities/guards.js`), route map (`navgrid.js`), benches (`pieces.js`). On main each arrest leaves 118 doors and about 114 minds behind; now 0.
- **Towns**: flags (`src/city/flags.js`, `buildings.js`) and a parked jet (`airport_kit.js`) belonged to no parcel. One more stood there after each visit.
- **People**: whoever waited for the shoe file (`footwear.js`).
- **Blood boxes** (`gore.js`): 123,000 -> 6,000 after 40 streets.
- Exceptions after an arrest: `television.js`, `heldpack.js`.

## Prison
- Heap 499 -> 313 MB when joined (230 before entering); build peak 474 -> 340 MB.
- Longest step 2204 -> about 490 ms on the first arrest, 911 -> about 290 ms later. The merge still has steps of 100-200 ms.
- Same triangles, same order of every list, 41 guards and 97 prisoners.
- Still built whole. The remaining 80 MB is mostly people and doors; building by sight would risk pop-in.

## Arriving on time
- Jail guards, prisoners, crowds of Wick and Belton: same frames as main.
- **My earlier change made posted men late**: a gang man came after 440 frames in Frontier, 736 in Gang City (already on main). `src/city/peds.js:1727` moves him up after 0.7 s: 88-112 frames.
- Not seen: a whole bodyguard shift, a gang house party.

## Not proven
- A real iPhone; a browser since these changes; a long uninterrupted run. The old 861 -> 1366 MB (Chromium) was not repeated in Chromium.
- Multiplayer guests, sleep, ski, storm.
- The release package builds; it was not played.

## Left
- Waking a sleeper 166-182 ms; first gun store 309 ms.
- `units/species/bison.js`, `horse.js`: `LIVE` lists never shrink (battle, warlord).
