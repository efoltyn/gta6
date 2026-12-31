# cloud/frames: script time per frame

**In short: the hitches below are cut up or gone. The ordinary frame is not measurably cheaper than main.** Merged with main 90a03da.

**Frame work** (first two already in main)
- Unmoved nodes skip the matrix walk: `core/matrixskip.js`, `three.r187.js`. No wrong matrix, both worlds.
- Routes to houses nobody can enter fail at once: `navgrid.js`. Search about 21 to 1 ms a frame on the street, 12 to 0.5 driving (one pair).
- Updater loop asks shared things once: `loop.js:133`. Same calls and dt as before over 600 steps.

**Hitches**
- Gun templates in pieces: `sidearm.js:97`. Ten guns identical to whole ones; 32–129 ms became steps of 11–36.
- Gun store displays: same pieces, `gunstore.js:1047`.
- Drawing, police fire and stowing wait up to 0.35 s for the grip: `actorweapons.js:2505`, `:2514`. After that it is made whole.
- Parked cars get no unseen crew: `vehicles.js:2729`. Two cars compared: driver identical once wanted; 13–37 ms became 4–5.
- Cabin hands, engine bays, woken cars: `playercars.js:2045`, `enginebay.js:966`, `impactbus.js:2126`. Bays equal old ones, every stage, on every model found in both.
- Clothes, crowd people, phones, billboards, airfields: `outfits.js`, `peds.js:3844`, `mob.js:2339`, `carry.js:319`, `streetprops_kit.js:71`, `airside.js:620`.
- Smoke pictures made early: `gpufx.js:377`. Byte-identical.

**Against main**, phone, software GL, four worlds at once, script ms a frame, two runs each (main; this):

| scene | Gang City | Frontier |
|---|---|---|
| enter car | 767, 441; 696, 465 | 325, 175; 293, 185 |
| street | 443, 403; 428, 392 | 238, 120; 244, 358 |
| police | 411, 345; 391, 324 | 214, 131; 205, 258 |
| drive | 438, 319; 459, 360 | 208, 187; 194, 236 |
| explosion | 545, 346; 503, 356 | 212, 185; 198, 200 |

Runs differ more than builds: no claim either way. Against d4f8d9f, before all of this, two runs were level too. Smoke-first and stow-wait came after the table; both worlds then played six scenes without errors.

**Still seen** (times inflated here): grip or low-ready solve past its wait 150–230, a car's brand face or police livery 80–230, woken car 442, airport dressing 519, hats 60–134, first debris, shader links.

**Unproven**: multiplayer guest or host; iPhone; 4x throttle; a whole gun store visit; by eye: hood stages, phones in hand, crowd people, police wait. No test suites run.

**After merging**: run `tools/bump-keys.mjs`; no keys were changed here.
