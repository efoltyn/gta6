# cloud/frames: script time per frame

**Changed** (branch `cloud/frames`, from `mem/cloud-base`)
- Walls changed by hand are compared with the grid and only differences filed: `src/systems/physics.js:144`. 145,000 boxes: 6.5 ms, was 26–53. Gang City: 2 full rebuilds, was 12.
- `CBZ.steps`: a build under way elsewhere is waited for a step at a time: `src/config.js:2131` (crowd walks: 288 ms).
- Made in pieces: crowd walks (`crowdgpu.js:305`), grips (`actorweapons.js`), car crews (`vehicles.js:2673`), a gang's cars (`gangmansion.js`), shop robbers (`interior_programs.js`), town model (`realtor_office.js:863`), beards under straps (`headwear.js:2666`), portrait programs (`mugshot.js:351`), hair, boxers, motorbikes, course staff, rail clothes, bank upstairs, followers.
- Repeated work gone: the crowd is cut once a picture (`facial.js`, `pedinstance.js`); a dead-end way is not asked for every frame (`navgrid.js:1354`); list names for a build piece, 0.77 to 0.17 ms (`citystream.js:293`); a dent on a car still folding waits its turn (`crashdeform.js:1275`).
- Old bug: the first shop robber never came, no shop has clear floor at 4.2 m. Now he steps deeper.
- `tools/frame-cost.mjs`.

**Old against new**, Gang City phone, one run each, side by side, software GL, no throttle, collection taken out, ms p50/p95/max:

| scene | old | new |
|---|---|---|
| shot | 162/215/228 | 143/193/198 |
| panic | 142/193/240 | 119/157/176 |
| explosion | 141/209/297 | 144/255/436 |
| police | 122/165/223 | 121/177/241 |
| drive | 138/211/571 | 139/244/450 |
| crash | 122/182/228 | 119/184/222 |
| building | 121/195/609 | 122/175/683 |
| death | 123/166/196 | 133/197/229 |
| respawn | 116/175/325 | 119/160/216 |

Mostly level: named hitches went, the steady frame is no cheaper. Explosion and death read worse; one run cannot tell why. Collection: 4.0 s in both. List-name, dent and second-robber edits came later; both worlds boot and play a few scenes with them, no errors.

**Costliest, ms a frame** (drive): drawing 38, people 18, streaming 11, car looks 4, `pedinstance` 4, collection 4, cars 3, batching 3, viewscope 2, buildings 2.

**Unchecked**: 4x throttle; Frontier old against new side by side; multiplayer guest and host; iPhone; looks of what is made in pieces; `headwear-check` unfinished. Run `tools/bump-keys.mjs` after merging: no `?v=` keys were changed.

**Left**: shader linking, full collections (300–400 ms); a room you are set down in is made at once (`fitout.js:2573`, on purpose); first hood opening 48 ms; a gun drawn before its grip is ready 50–70 ms.
