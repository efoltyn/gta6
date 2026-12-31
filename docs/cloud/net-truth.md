# Multiplayer truth (branch cloud/net-truth)

`node tools/net/truth.mjs [--frontier] [--only "shot car,police"]`: two or three real Chromium pages, local broker, questions in `truths.mjs`. Run in batches; **the whole table never ran start to finish on the final code.**

## Changed this round
- **One car for everybody:** `net/netcars.js` (new). Rounds hit body, glass and tyres of another player's car, and of the host's cars for a guest. The owner takes the damage and tells everyone the motor, tyres, lamps, glass, smoke, fire. Riders are hit only where metal does not cover them. Damage stays when a car changes hands. Hooks: `systems/fpsmode.js` `findCarHit`/`resolveShot`, `city/vehicles.js` `cityDamageCar`.
- Motorcycles and boats are asked metal by metal, not by their box. Single player too.
- Tyres can be shot on raised roads (`vehicles.js` `tireAt` compared absolute height). Found by reading, not measured. Single player too.
- **Chairlifts** run on the room's clock: `core/daynight.js` `ropeTime`, sent in `net/netseen.js`.
- **Far guest's street:** `city/streetlife.js` `embody`; he sees a new body only when not looking (`networld.js` `unseen`).
- `city/television.js` threw every frame once a set's room was torn down.
- Stubs of `net-airgun`, `net-flight-track`: both pass.

## Measured
- Shot at a remote car: before, nothing. Now door 100 to 94 on both, driver whole, tyre flat, rear window gone, fire and explosion on both. Both directions, both worlds.
- Guest at host's street car: 80/79.84 hp. Its driver through the glass: 12 hp on the host. Guest took and returned a damaged car: 85 hp and one flat kept.
- Chairs: 0.13-0.16 m apart. Frontier rider 0.43 m from a chair on the other's screen.
- Bodies round a far guest: about 1 a second before, 4-5 now, at 7 frames a second; first ones after some 6 s. 74 came, 0 in view (one run, Gang City).

## Passed
- **Gang City:** police, dead line, crashes, third player, locked phone, seat, shots in vehicles, swimming, lift.
- **Frontier:** seat, gun, broken, arrest, pause/map/settings, locked phone, third player, every kind of shot.

## Unproven
- The tyre question failed once in about ten runs; cause not found.
- Locked phone is Chromium's frozen page, not a real iPhone. No WebKit, phone layout or real network.
- Not tested: rockets into a remote car, a driver whose line dies in a damaged car, three players round one car.
- Frontier was not rerun after the last small fixes (television, tyre height, far motorcycles).
- Gang City seat, shots passed again; police, crash, third player did not rerun after them.
- `net-browser`, one `net-return` line fail on base; other suites not run.
