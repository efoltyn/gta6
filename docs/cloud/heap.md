# Live heap (branch cloud/heap, base 81eb6c7)

## Changed
- `array` accessor: once on the class, not one per attribute (tools/three/build.mjs, three.r187.js, core/batch.js, heldpack, drawpack, citystream).
- city/continent.js ~2814, ~3140: waiting trees are number rows; planner's tables let go.
- city/folks.js ~125: account holders are typed arrays, not rows with strings.
- city/residents.js ~127: no diary per home. carparks.js ~94: a count, not a stall list. airspace.js ~95: records with getters.
- marina.js:737, arena_venue.js ~2348, interchange.js:245, entities/jewelry_kit.js:1244: build leftovers let go.
- metroplan.js, highwayboards.js: planning grids let go. highways.js, road_joins.js: tables trimmed to size.
- Cache keys: heap1231.

## Measured
WebKit heap snapshots, phone, rally spot, software rendering, one pair per world, base -> branch.

| | Gang (tick 216/214) | Frontier (tick 100/105) |
|---|---|---|
| cells | 2,862,322 -> 2,307,914 | 2,078,170 -> 1,983,664 |
| plain objects | 933,601 -> 576,131 | 447,508 -> 415,684 |
| GetterSetters | 52,918 -> 4,695 | 45,555 -> 5,749 |
| MB without compiled code, WebGL | 425 -> 392 | no fall shown |

**Frontier gains little.** Its total rose 667 -> 676 MB: typed arrays read ~11 MB higher. In a second pair the game's own count was 208 against 210 MB (ticks 115/90), so I take it for timing, not proven. The snapshots do not count plain arrays' storage.

## Checked, base against branch (own Node scripts, identical unless noted)
- Accounts, homes, staff, car parks, airspace, marina/arena/ramps, city plans, billboards, road heights (also a road built late): both worlds.
- Everything standing: Frontier phone (3,451 lines) and Gang desktop (9,913; 109 unnamed groups differ, and differ between two runs of base too). Gang phone: only up to the forest change.

## Unchecked
- A real iPhone; whether Safari still loses the tab.
- Host and guest in one live session (only test-net-phone ran, passed, before the later commits).
- Long play, screenshots, Frontier desktop. Arena seats and crowd were not confirmed to be in the arena check.
- Several repo checks fail on base too: frontier-audit, phase2c-pacing, shared-texture, stream-capture, one line of president-staff-check, four of politics-check.

## Left
- ~93k of ~118k Structures come from ~13k shapes of one-off data tables: no single cause.
- Rare preset fields on attributes: est. 1-2 MB, may slow scene walks.
- House listings 2.6 MB, limb shelf 3.6 MB, street and collider sets: read in play.
- No remaining owner of number-only objects holds over 0.8 MB.
