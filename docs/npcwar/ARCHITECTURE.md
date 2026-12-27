# NPC War: the architecture (wave A)

NPC War is the battle sim at `games/battle.html`. It is not Desert Warlord. The goal is an
ultra-realistic battle sim where about 50 agents work at once, each in its own files: every
animal, every vehicle, men, melee, player control, armour, weapons, AI, terrain, water,
physics and performance.

This file is the contract. If you are an agent working on NPC War, read it first. Edit only
the files your role owns (see "Who owns what"), and keep `node tools/npcwar-check.mjs` passing.

---

## 1. The shape

```
games/battle.html            a thin page: the war room markup + the script list (nothing else)
src/battle/battle.css        the page's styles
src/battle/npcwar.js         the kernel: CBZ.npcwar.onBoot / runBoot (loaded first)
src/battle/core/             THE BATTLE CORE: page-independent, no DOM, no page globals
src/units/                   THE UNITS: one registry, one file per species / per vehicle, shared kits
src/battle/*.js              NPC War, the host: menu, HUD, cameras, arenas, and today's sim
```

**Two hosts, one core.** NPC War is one host of the battle sim. Gang City is the other: a war's
battle, a coup, martial law and Fort Brandt's alarm put the same men, vehicles, squads and flown
rounds on the city's real streets (`src/city/army.js`, §8). The sim files are NOT forked for it:
Gang City compiles the same `src/battle/*.js` files into a private scope (a REALM,
`src/battle/core/realm.js`) between its own page layer and its glue, on its own ground and
walls. Everything under `src/battle/core/` and `src/units/` is page-free, and the sim files reach
the world only through `HOST` (§8) and their page only through the names in `PAGE_NAMES`
(§8, "The page layer").

**The shared scope (src/battle/\*.js).** The old page was one 8,400-line closure. It is now
split along its seams into files that share ONE classic-script scope: a top-level `function`,
`let` or `const` in one battle file is visible in every other one. Nothing was renamed. The
files are loaded in the order `games/battle.html` lists them.

- Functions and plain literal tables sit at the top of their file and are live as soon as the
  file runs.
- Anything that needs THREE, the studio's packs or the war room's DOM is wrapped in
  `CBZ.npcwar.onBoot(function () { ... })`. `main.js` loads the packs and the armoury and then
  runs every onBoot function once, in file order. This is exactly the order the old inline
  `.then()` body ran in.
- A name declared twice breaks everybody. A second `let x` kills the page, and a second
  `function x` silently replaces the first. `tools/npcwar-check.mjs` catches both.
- **New shared state belongs to a namespace, not a new global.** Use your own `CBZ.<thing>` or a
  property on an existing object. The shared scope is the old closure, kept so that nothing
  changed behaviour. Don't grow it.

The split was verified behaviour-identical: `tools/npcwar-headless.mjs` printed output
byte-for-byte identical to main's before and after (35/35).

---

## 2. File map: who owns what

The **Owner** column says which agent role edits the file. "core" means the architecture owner:
change it only in coordination.

### The page and the kernel
| file | what | owner |
|---|---|---|
| `games/battle.html` | markup + script list. Add a `<script>` only for a new battle file | core |
| `src/battle/npcwar.js` | `CBZ.npcwar.onBoot/runBoot` | core |
| `src/battle/main.js` | the kick: packs, then the armoury, then `runBoot()` | core |
| `src/battle/load.js` | `NEED` packs, the `ARMOURY` list, `withUnits()` (lazy unit files) | core / performance |
| `src/battle/settings.js` | `SET` (URL + saved setup), `STUDIO` (the studio as the sim asks for it), revert switches, URL params (§6) | core |
| `src/battle/state.js` | the live battle state: `men`, `MAP`, `HOST`, `STORE`, clocks, ledgers | core |

### The battle core (page-independent)
| file | what | owner |
|---|---|---|
| `src/battle/core/roster.js` | `CBZ.battleRoster`: the roster grammar (§6) | core |
| `src/battle/core/sides.js` | `CBZ.battleSides`: a side's identity (name, nation, flag, colour) | core |
| `src/battle/core/countries.js` | `CBZ.countries`: the real countries, forces and armed groups a side can be (flag design, service rifle + model look, default training, kit, mark) | core |
| `src/battle/core/series.js` | `CBZ.battleSeries`: best of 1/3/5/7 | core |
| `src/battle/core/host.js` | `CBZ.battleHost`: the host interface (§8): `fromArena` (NPC War), `fromCity` (Gang City) | core |
| `src/battle/core/realm.js` | `CBZ.battleRealm`: the sim compiled into a second host's private scope; `SIM` (the files), `PAGE_NAMES` (what a host's page layer declares) (§8) | core |
| `src/battle/core/store.js` | `CBZ.battleStore`: the unit store, typed arrays, one row per unit (§9) | performance / scale |
| `src/battle/core/lod.js` | `CBZ.battleLod`: tier rules, budgets, the squad scheduler (§9) | performance / scale |
| `src/battle/core/infantry.js` | `CBZ.battleInfantry`: THE INFANTRY: every rifleman at every scale (§9) | AI / weapons / scale |
| `src/battle/core/flow.js` | `CBZ.battleFlow`: the one flow-field solver | physics / scale |
| `src/battle/mass.js`, `massdraw.js` | the infantry core's host: rows, the host's bodies, the seam, the puppets, the crowd draw (§9) | performance / scale |
| `src/battle/colours.js` | `COLOURS`: each army's flag bearers (one in thirty, the flag on a back staff, down when he falls) and the top-of-screen tally | page |
| `src/battle/settingspanel.js` | `SETTINGS`: the settings panel and AUTO quality (§9) | performance / scale |
| `src/battle/core/tactics.js` | `CBZ.battleTactics`: THE SQUAD BRAIN — fire teams, formations, tasks, posts, threat/focus, squad morale, per-tier cost ledger (§9b) | AI |

### The units
| file | what | owner |
|---|---|---|
| `src/units/unitkit.js` | `CBZ.unitKit`: THE registry (species + vehicles), lazy loader, labels | core |
| `src/units/manifest.js` | every unit id: name, plural, real collective noun, `needs` | core (add a row for a new unit) |
| `src/units/species/<id>.js` | **one per species**: stats, body, gait, fight | that species' agent |
| `src/units/vehicles/<id>.js` | **one per vehicle**: stats, armour, crew, weapons, body, drive | that vehicle's agent |
| `src/units/kit/loft.js` | `CBZ.loftKit`: lofted, vertex-coloured, skinned shells | animal agents (coordinate) |
| `src/units/kit/quadrig.js` | `CBZ.quadRig`: quadruped skeleton, bind points, 2-bone IK, leg posing | animal agents (coordinate) |
| `src/units/kit/gait.js` | `CBZ.quadGait`: planted-foot gait solver, footfall tables (a table may carry its own cadence curve `fOf(v, K)`) | animal agents (coordinate) |
| `src/units/kit/felid.js` | `CBZ.felidKit.hooks(spec)`: one cat engine (lofted body + pattern shader, rotary gallop with a flexing spine, stalk/sprint/leap brain, trip/throat/pin/nape/grapple fight, ragdoll markers, takeover moves). The cheetah and snow leopard files are pure data on it; any cat can be | cheetah / snow leopard agent (coordinate) |
| `src/units/kit/vehicle.js` | vehicle drive / turret / armour / crew helpers | vehicle agents (coordinate) |
| `src/units/kit/hull.js` | `CBZ.hullKit`: wheeled-vehicle bodies (Humvee, M35): geometry buckets, nation/ground camouflage + flag decals, tyres, the M2, crew figures, particle FX, and `WheeledRig` (Ackermann steer, per-wheel suspension, sprung body, turret + scan, recoil, dust, exhaust, damage, wreck) implementing `mark / fire / damage / muzzleWorld / aimTurret`, plus `hullKit.animate` for a def's `animate`. Load it through the manifest row's `needs` | vehicle agents (coordinate) |
| `src/units/kit/moves.js` | `CBZ.unitMoves`: what a possessed animal does on ATTACK (the `moves` hook) | player control (species files override) |
| `src/units/kit/drone.js` | `CBZ.droneKit`: the drone warheads BY ID (`WARHEAD`: PG-7VL, OG-7V, Switchblade 600 / 300, Shahed-136; move it whole into the shared weapons table when that lands), Switchblade cradles on other hulls (`CARRIERS`), weak spots per hull (`WEAK`), the drone palette, prop blades, the folding-wing Switchblade family, the operator's goggles / radio / ground station | drones |

### The sim and the page (NPC War's host layer today)
| file | what | owner |
|---|---|---|
| `src/battle/menu.js` | the war room: matchups (`MATCHUPS`), grounds, sides, best-of | menu / UX |
| `src/battle/teams.js` | the two slots, `SIDES`, `refreshSides()`, nation marks, flags | core |
| `src/battle/arms.js` | the guns on the menu, the mixed issue, punch per training | weapons |
| `src/battle/men.js` | `makeMan`, uniforms; `kitUp` dresses each man through `CBZ.combatKit` (§9a) | humans / armour |
| `src/battle/beasts.js` | `makeBeast`, `animateBeast`, `beastFight`: the animal unit, routed through `CBZ.unitKit` | core (species agents edit their species file instead) |
| `src/battle/vehicles.js` | `makeVehicle`, the vehicle sim, crew mount/dismount | vehicles / armour |
| `src/battle/hulls.js` | `CBZ.npcwar.machines` (M): what a round breaks inside a hull (each part where it is), thrown tracks, fire and its bottles, stowed rounds going off, the crew climbing out, the squad down the ramp. `M.parts` = per-step hooks, `M.busy` = every hull with something going on, wrecks included (`PHYS.hulls` holds only the living). NPC War's page only: the shared sim files ask for it guardedly | vehicles / armour |
| `src/battle/crewposes.js` | the poses of men climbing out and serving a mortar (`CBZ.charPoses`) | animation |
| `src/battle/gunnery.js` | tank and autocannon rounds that fly (`M.ke`): scatter, ranging in, ricochets, the blast on the ground, torn turf | vehicles / weapons |
| `src/battle/veil.js` | `CBZ.npcwar.veil`: smoke that blocks sight for everyone (grenade salvos, burning hulls), missiles that lose their mark in it, `veil.wind` | terrain / vehicles |
| `src/battle/airloss.js` | how an aircraft goes down: autorotation, spin, roll, ejection seats and canopies | air |
| `src/battle/voices.js` | engines, tracks and rotors as heard from the lens (distance, side, Doppler); a shell on its way down | sound |
| `src/battle/mortars.js` | `CBZ.npcwar.mortars`: two 81 mm tubes a side, spotter, ranging, fire for effect, counter fire (`?rs=mortar`) | weapons |
| `src/battle/conditions.js` | `CBZ.npcwar.sky`: dusk, night, rain and storm (`?light=`): how far a man sees, flares, headlamps, mud, bogged trucks | terrain / AI |
| `src/battle/flames.js` | the nearest burning hulls get volumetric fire (`CBZ.volfx.fire`); farther ones keep the particles | performance / vehicles |
| `src/battle/wrecks.js` | a wreck as cover, as an obstacle, and as something a heavier tracked hull pushes aside (`M.open`, `M.push`, `M.mayShove`) | vehicles / physics |
| `src/battle/convoyhost.js` | THE CONVOY ORDER (`?ac=1` / `?bc=1`): NPC War's host for `CBZ.convoy` (hulls, riders walking to their doors, the senses), §9d | convoy |
| `src/systems/convoy.js` | `CBZ.convoy`: THE ONE COLUMN DRIVER, both games (order of march, intervals, drills, mount/dismount, LOD, the army's "move along route"), §9d | convoy |
| `src/systems/roadgraph.js` | `CBZ.roadGraph`: THE ONE ROUTER, both games (the road graph out of any map's road records, lanes, closures, the drive path, the terrain planner), §9d | convoy (Gang City's motorcade and map arrows route on it) |
| `src/battle/drones.js` | THE DRONES (`drive: "drone"`): stowed kit, who flies it (a carrier's cell, a man, or off the map), the operator teams (goggles, out of their squads, back in a hole no hull can see), launch / transit / loiter / attack / terminal, the weak-zone strike, shot down and the crash, `droneSpotted` / `droneTrackK` (counter-drone), `DRONES.audit` | drones |
| `src/battle/damage.js` | `hurtMan`: the one damage funnel (asks `CBZ.armour.resolve`, §9a), reachability | armour / weapons |
| `src/battle/death.js` | a beast dies, a man dies, the sinking dead | physics / humans |
| `src/battle/physics.js` | the grid, body separation (split by mass), pinned pairs, momentum (`bodyKg`, `contactImpulse`, `addKnock`, `stepKnock`), bodies in the air (`flingBody`, `stepTossed`), the blast (`blastBodies`), hull strikes (`hullForStrike`), the flow field (`NAV`), COM (§9c) | physics |
| `src/battle/fire.js` | the trigger (aimed / suppressive fire, pairs, bursts, reloads, stoppages, grenades, the gun's stance), flown rounds, penetration, ricochets, wounds, bleeding, rockets, backblast | weapons |
| `src/weapons/ballistics.js` | `CBZ.ballistics`: cartridges, guns, materials, flight / drop / zero / penetration maths, body zones, species anatomy (node-loadable, shared with Gang City) | weapons |
| `src/weapons/munitiontable.js` | `CBZ.munitionTable`: EVERY munition's real data (calibre, mass, fill, W, pen, fuze, guidance, speed, range, lethal radius), derived blast numbers, `blastOn`, `arm(w)` (§9d; node-loadable, shared with Gang City) | weapons |
| `src/systems/strike.js` | `CBZ.strike`: THE impact resolver (`studio.boom` is it): fuze, picture, people and hulls, buildings, parked hardware, observers; `strike.sweep` the swept round test (§9d) | weapons |
| `src/battle/air.js` | air support: bombers, the nuke run, airstrikes | weapons / vehicles (air) |
| `src/battle/ai/think.js` | one unit's decision (target, slot, cover) | AI |
| `src/battle/ai/morale.js` | morale, stance, hull-down | AI |
| `src/battle/ai/orders.js` | hold / advance, the centre of mass, the hunt | AI |
| `src/battle/ai/squad.js` | the squad brain's page half: the adapter, the tick, `squadThink`, stances + the cover cycle, `soldierRig` (entities/soldier.js), the wounded, surrender, grenades, vaults, danger close, `tacticsVehicle` (§9b) | AI |
| `src/battle/step.js` | one unit's body for one tick: locomotion, the strike bubble, the punch exchange | AI / melee / physics |
| `src/battle/player.js` | YOU: taking over a man (and a crew seat) | player control |
| `src/battle/camera/camera.js` | the director (hero, charge, establish, general, tripod, round), follow, lock / first person, the point man | camera |
| `src/battle/camera/story.js` | the war reporter: finds what is happening on the field (a crew getting out, a tube firing, a hull pushing a wreck) and films it; after the war, the field | camera |
| `src/battle/camera/feel.js` | the operator: handheld sway by shot, recoil kick from the unit on the lens, blast concussion that lands at the speed of sound, first-person ride (tracks, rotor, head bob); `?feel=0/1` | camera |
| `src/battle/camera/ride.js` | `RIDE`: one soldier's eyes for a whole battle (`?cam=ride`, `ride:a`, `ride:b`, the SOLDIER button, R): first person where his head is drawn, his breath, his flinch, his wounds, down with him when he dies and on in the nearest mate. A page opened as a ride (or `?gap=N`, 100 or less) forms the sides up 60 m apart with one ridge between them (arenas/erg.js `RIDGE`, its own turned twin through the centre) and squads 22 m apart (mass.js `massFormation`); every other battle keeps its map's distance. It opens on contact, leaves a man who has nothing in front of him, and cuts forward over quiet stretches by running the battle on behind a dark picture (loop.js `warRoll`; `?skip=0` leaves them in). It never changes what a man decides; cutting forward does change how the page slices its own timers, so only a `skip=0` ride is the same battle to the round | camera |
| `src/battle/camera/study.js` | the study desk (one body, locked) | camera |
| `src/battle/camera/killcam.js` | the kill cam | camera |
| `src/battle/hud.js` | the lens card, camera modes, pointer input, render resolution | HUD |
| `src/battle/clock.js` | speed dial, controls | HUD |
| `src/battle/scoring.js` | the end card, the series, `warURL` | menu / UX |
| `src/battle/begin.js` | raise the field, spawn the armies, `?cam` / `?freeze` | core |
| `src/battle/spawn.js` | `SPAWN_BOOK` (a side booked in forces: roster, training, gun, force per segment of spawn indices), `unitIdAt` / `trainAt` / `gunChoiceAt` / `spawnHeading` / `bookUnit`, `spawnOne` / `drainSpawns`: unit id -> `makeMan` / `makeBeast` / `makeVehicle` | core |
| `src/battle/tick.js` | `simSubStep(sdt)` (one sub-step of the whole sim) and `animFrame(dt, realDt)` (the pose pass): what every host's frame runs | performance / core |
| `src/battle/loop.js` | `frame()`: NPC War's loop: the clock dial, keys, sub-steps through `tick.js`, camera, chrome, the win check | performance / core |
| `src/battle/bench.js` | `?bench=1`: how many this machine can show | performance |
| `src/battle/probe.js` | `window.__battle`: the tools' seam, restage | tools |
| `src/battle/core.js` | `CBZ.now`, `CBZ.floorAt` shims | core |
| `src/battle/arenas/maps.js` | `MAPS`: every ground the page offers | terrain |
| `src/battle/arenas/field.js` | `buildMap(id)`: raise a ground, return the MAP record (spawn, ground, sight) | terrain |
| `src/battle/arenas/erg.js` | the open dunes / snow / fields / wood: the height forms (barchan + transverse dunes off one wind, snow drifts, rolling ground), the crest table, the parcels (a pushed grid, never a quilt), the skin and its per-surface shader (centimetre ripples, sastrugi, litter + dapple, crops, earth banks); THE SKIN IS THE GROUND: the window is sampled into height grids (1 m over the fighting ground, 4 m to the window's edge, chunked), the triangles are built from them and `battleGround.bake` makes `MAP.groundAt` read the same grids with the same triangle split, so a foot never sinks into or floats over the drawn surface; `FOLD`: the war window is one half turned 180 degrees about the centre, so both start lines get the same ground, cover and sight lines (`foldEmit` / `foldSeg` place every prop, tree, bank and drift in turned pairs while the field is dressed) | terrain |
| `src/battle/arenas/cover.js` | `CBZ.battleCover`: every cover point (props, walls, crests, crater lips), hit points, destruction; `MAP.coverNear/coverFrom` | terrain |
| `src/battle/arenas/dress.js` | `CBZ.battleDress`: the real objects (sandbags, hesco, jersey, burnt cars, boulders, logs, dry walls, bales), instanced, and where they go: `outpost` (a side's dug-in position on sand and snow: berm, two foxholes, a hesco gun corner), `open` (rock outcrops on the dunes' pans; NOTHING else is scattered on open ground or on a raised venue: no stray sedans, barriers, sandbag walls, containers or rubble), `city` (burnt cars at the kerbs, barricades, corner nests of a fought-over downtown). The HESCO basket is `world/basekit.js`'s (`CBZ.baseKit.hescoGeo`, loaded before this file), the same one Fort Brandt's revetments use; the MILITARY ISLAND venue is laid out by that kit's base planner | terrain |
| `src/battle/arenas/ground.js` | `CBZ.battleGround`: earthworks + craters in groundAt, prints and tracks, scorch, blast spray, blowing sand, the baked dead (remains) | terrain |
| `src/battle/arenas/woods.js` | `CBZ.battleWoods`: THE WOOD (canopy, understory, bracken, deadfall, canopy map) and the snow's spruce groves | terrain |
| `src/battle/arenas/fields.js` | `CBZ.battleFields`: farmland (hedgerows on banks, dry walls, wheat, maize, bales, pasture) | terrain |
| `src/battle/arenas/sea.js` | open water: swell, reef, fleet, depth | water |
| `src/battle/arenas/yard.js` | the kill box (containers and jersey runs in turned pairs about the centre, like the erg), plus `apron` (bare earth out to the fog around a raised venue or the downtown) and `seaPlate` / `seabed` | terrain |

| `src/battle/melee.js` | men with bare hands: men round an animal (`mobThink`, `mobHold`: the ring, a few going in, hanging on, thrown off), `stepFists` (combat_iq's IQ.melee, damage x `IQ.lastBlow(m).dmgMul`), `knockedDown` (a man on the floor is not steered) | melee |

Melee is shared with every game. The fighter brain is `systems/melee.js` (`CBZ.melee`, in the
`verbs` pack, which is in `NEED`). combat_iq's `IQ.melee` hands NPC fist fights to it, and the
possessed man goes through `CBZ.melee.drive` (`youMelee` in `player.js`). Everything is
feature-detected, so the page works before that layer lands on main.

---

## 3. The unit registry

One registry for every kind of unit: `CBZ.unitKit` (`src/units/unitkit.js`). It is not one
registry per kind. `CBZ.speciesKit` and `CBZ.vehicleKit` are thin views over it: `register`
presets the kind, and `get` / `ids` filter by kind.

```js
CBZ.unitKit.register(id, def)      // one unit file = one call
CBZ.unitKit.get(id)                // the registered def, or null
CBZ.unitKit.has(id) / ids(kind?)   // kind: "species" | "vehicle"
CBZ.unitKit.kindOf(id)             // "men" | "species" | "vehicle" | null
CBZ.unitKit.meta(id)               // the manifest row
CBZ.unitKit.label(id, n)           // "40 gorillas", "1 Bengal tiger", "3 M1 Abrams"
CBZ.unitKit.groupNoun(id, n)       // "troop", "pride", "company"... or null
CBZ.unitKit.build(id, ctx)         // the unit file's build, else the bestiary's
CBZ.unitKit.stat(id, key, dflt)    // the unit file's number, else the bestiary row's
CBZ.unitKit.need(ids) -> Promise   // load the files a roster needs (plus each row's `needs`)
CBZ.unitKit.fileOf(id)             // "units/species/<id>.js" | "units/vehicles/<id>.js"
```

**Species definition** (every hook is optional; a missing one means "the shared default"):

```js
CBZ.unitKit.register("bengal_tiger", {
  kind: "species",
  stats: { hp, spd, danger, bite, scale,            // what it IS (written back onto the bestiary row)
           chase, march, dmg, rate, brave, prey },  // how NPC War fights it
  build(ctx)            -> THREE.Group   // feet at y=0, nose +X, metres. ctx = { THREE, mat, rng, id, seed }
  animate(unit, dt)     // the per-frame pose: replaces the shared gait or swim rig
  fight(unit, tgt, dt, opts) -> result   // the close fight: replaces CBZ.creatureFight(unit, tgt, dt, opts)
  moves(unit, tgt, ctx) -> move | id | null   // what it does when a PLAYER presses attack (below)
});
```

**Possessed animals: the `moves` hook** (`src/units/kit/moves.js`, `CBZ.unitMoves`). A player can
take over any unit (tap it). A possessed animal has MOVE and ATTACK; ATTACK asks the species
file's `moves(unit, tgt, ctx)` which move to throw, and falls back to the shared picker
`CBZ.unitMoves.pick` (by family: cats pounce from a sprint, swipe close, throat-bite the
downed; canids/bears leap and maul; sharks lunge; rhinos/bison ram then gore; elephants
trunk-grab and throw what they can lift; hoofed animals kick and trample; the gorilla uses
`ape_combat`'s own repertoire). `ctx = { dist, reach, sprint, speed, chase, downed, crowd, n,
water, heavy }`. A move is `{ id, style, pow, dur, rng, leap, cd, grab }`; `style` is
creature_combat's grammar, or return an id from `CBZ.unitMoves.MOVES`. The driver latches the
move on the body (`_atkAnim = 0`, `_apeStyle`, `_atkDur`, `_atkPow`) and then calls your
`fight` (or `CBZ.creatureFight`) every step, with `opts.youMove` set: a fight built on
creatureFight plays it with no extra work.

- **The fallbacks today.** The body is the bestiary's `build()` (`src/city/wildlife/*.js`).
  Legs walk on `CBZ.wildlifeRig.buildGait/animateGait`, swimmers on
  `CBZ.buildSwimRig/animateSwim`. The close fight is `CBZ.creatureFight` (pounce, maul, gore,
  ram, stomp, lunge), with the gorilla's extra move set in `systems/ape_combat.js`.
- **One truth per number.** When a species file registers, its `hp spd danger bite scale` are
  written onto the bestiary row (`CBZ.WILDLIFE_SPECIES[id]`). The battle, `creature_combat` and
  the wildlife rig all read the same numbers.
- **Where the numbers came from.** The 50 species files were generated from the bestiary rows
  plus battle.html's old derived `beastTuning()`. The values are baked exactly, so behaviour did
  not move. `beasts.js` still holds the formula as the fallback for a species with no file.
- **`opts` in `fight`** carries the battle's seams. `opts.move(a, dx, dz, step)` walks on this
  host's walls and ground and stops at the mouth. `opts.onHit(dmg)` lands in the damage funnel.
  `opts.reach`, `opts.rate`, `opts.dmg` and `opts.speed` are this individual's numbers after
  size and hunger.
- **The worked example is `src/units/species/dog.js`.** It is the one species with no bestiary
  row. The war room's "100 LIONS v 1000 DOGS" used to put a hundred lions on an empty field. The
  dog file builds `city/dogmodel.js`'s skinned 24-bone body, drives `dogModel.animate` from the
  battle's own motion and defines its species row. Its `needs` load the kit and dogmodel first.

**Vehicle definition** (`kind: "vehicle"`). See §4 and the header of each vehicle file:

```js
CBZ.unitKit.register("m1_abrams", {
  kind: "vehicle", domain: "ground" | "air", drive: "tracked" | "wheeled" | "rotor" | "jet",
  stats:   { hp, mass, speed, turn, armour: { front, side, rear, top },  // armour in mm RHA
             grip,                     // wheeled, opt-in, in g: the driver slows for corners, lock limited at speed
             plates: [{ box: [x0, y0, z0, x1, y1, z1], armour: { front, side, rear, top } }],  // optional: armour BY PLACE (below)
             dismountAt,               // keep it above 1.15 x standoff, or the carrier parks with its men aboard
             alt, standoff, nap, popAlt, climb, popWindow, popShots,     // aircraft: see "Flight"
             ingress },                // aircraft: spawn this far back (m) so a bomber's first pass is a real run
  crew:    [{ seat: "driver" | "gunner" | "commander" | "loader" | "pilot", pos: [x, y, z] }],
  passengers, passengerPos: [[x, y, z], ...],                          // optional: each bench seat in hull space
  weapons: [{ id, seat, kind: "cannon" | "autocannon" | "mg" | "rockets" | "missile" | "sam" | "bombs",
              mun, heMun,          // weapons/munitiontable.js ids: the numbers are the table's (§9d)
              rof, dmg, range, minRange, ammo, burst, pause, salvo, reload, vs, needs, indirect,
              mount: "turret" | "slew" | "fixed" | "free", arc, yawMax, tol,       // facing, below
              guided, basket, alt, dive, pullOut,                                // air weapons
              stick }],                // unguided bombs: the stick's ground length (m), rippled across the mark
  build(ctx) -> { group, rig, footW, footL, height },
  animate(veh, dt, ctx),                                // optional: the unit's own look
  tactics: { role, engage, priorities, hullDown, faceThreat, reverseOut, screen, ... },  // for the AI
});
```

#### The vehicle contract: the hooks the battle calls

`src/battle/vehicles.js` is the only caller. Every hook is optional; a missing one means the
shared default. A unit file never needs to know the runtime's internals.

**`build(ctx)`** is called once per hull. `ctx` = `{ THREE, mat, rng, seed, id, side, team,
nation, flagId, flag, color, ground, sideInfo }`. `side` is the slot (`"red"`/`"blue"`). `nation` is
the `city/flags.js` id the side fights for (null for a side with no army). `flag` is that
nation's design (paint it with `CBZ.flags.paint(g2d, ctx.flag, w, h)`). `color` is the side's mark colour. Markings, roundels and fin flags
come from here. Return `{ group, rig }`, where `group` has its feet at y = 0 and nose on +Z.
`ground` is what the hull is painted for: the open maps' skin (`sand`, `snow`, `grass`) or the
map id (`city`, `island`, `field`, `arena`, `water`...).

**`rig.mark(nation, ground, side)`** is called by the battle right after `build`, when the rig
has it. It sets the paint scheme for the ground and puts the nation's flag on. The battle calls
it, so a unit does not also paint from `ctx` in `build`.

**`def.tactics`** is exposed on the hull as `veh.tactics`, for the AI layer (`src/battle/ai/*`)
to read: role, engagement ranges, target priorities, hull-down, keep the front toward the
threat, reverse out under fire, infantry screen. The runtime itself does not act on it yet.

**`animate(veh, dt, ctx)`** is called by the battle **every sim step, on the battle clock**,
for every vehicle kind, alive or wrecked. It stops when the battle is paused and follows the
speed dial. Distance LOD applies: a far hull is animated every 2nd or 4th step with the summed
`dt`. `veh.rig` is what `build` returned. `ctx` is one object per hull, reused:

| field | what |
|---|---|
| `t`, `dt` | sim time, this call's dt |
| `dead`, `wreck`, `burning` | damage state (`dead` = knocked out: wind rotors down, kill lights) |
| `air`, `agl`, `speed`, `vy`, `yawRate`, `gamma` | motion: height over the ground, forward m/s, climb m/s, rad/s, flight-path angle |
| `steer`, `throttle`, `turret` | the drive's controls and `{ yaw, elev }` of the turret |
| `target`, `phase` | the mark, and an aircraft's flight phase (`transit mask pop drop` / `in out`) |
| `firing` | the shot fired since the last animate (the `shot` below), else null |
| `side`, `nation`, `groundAt` | who it fights for; `groundAt(x, z)` |
| `shared(dt)` | run the shared default from inside your own |

With no `animate`, the shared default runs: `rig.update(dt, v, w, steer)`, and for aircraft
`CBZ.milAirDrive` (control surfaces, props, gear).

**The shot.** Every round, launch and bomb is described by one object per weapon, reused:
`shot = { wid, wi, n, w, kind, mount, target }` (`wid` = the weapon's id, `wi` its index in
`weapons`, `n` the round number on that weapon since spawn). Every rig hook below receives it.
Do not read `w.needs` as a "which weapon" signal (the old getter hack): use `shot.wid`.

| rig hook | when |
|---|---|
| `muzzleWorld(out, shot) -> Vector3` | where this round leaves (the gun, the next tube or rail; for a bomb, its bay clip or wing rack) |
| `fire(shot, from)` | every round of every weapon. A rig with `fire` owns its effects (recoil, flash, the store leaving its rail): the runtime draws none |
| `fired(scale, shot)` / `spend(i, shot)` | **legacy** (a rig with no `fire`; the M1A2's still uses `fired`): `fired` for cannon (1) and autocannon (0.3) rounds, `spend` for a launch with `i` = the rig's own `loaded - 1` when it keeps one, else `shot.n` |
| `reload(shot)` | a salvo's reload has finished: put the rounds back |
| `launched(rocket, shot, target)` | an HE round / rocket (`vehFireHE`) has just been put in flight: the rig may fly it its own way (velocity, `grav`, `life`, `homing` mark `{ pos, dead }`, warhead `w`, a `mesh`); fire.js `stepRockets` flies whatever it set. The HIMARS uses it for guided GMLRS |
| `store(shot) -> Object3D` | a released bomb's falling mesh (in the scene, at `muzzleWorld`); the runtime flies it and hands it to `CBZ.munitions.release` on impact, so take it from `CBZ.munitions.acquire` |
| `canFire(shot) -> bool` | false holds this weapon this step (a TOW only with the launcher up and the hull still) |
| `damage(vs, res)` | every hit that lands (`vs` = the damage state, `res` = `vehicleDrive.resolve`'s result: `zone pen dmg mobility firepower burning wreck`, plus `hx hy hz`, the hull-space point a flown round struck, when it has one): show the drooped gun, the thrown track, the fire, the strike on the plate |
| `aimError(shot) -> rad` | how far a `slew` mount still is from the line; the runtime holds fire until it is under `w.tol` (0.06) |
| `aimTurret(yaw, elev, dt)`, `aimLauncher(yaw, elev, dt)`, `settle()`, `update(dt, v, w, steer)` | as before |

A model can also carry `userData.chinGun = { yaw, pitch }` (the names of two empty nodes). The
runtime lays them on the mark with `CBZ.milAirAim` and the rig follows them at its own rates.

**Facing is per weapon.** `mount` says what has to be on the line before a weapon fires:

| mount | fires when | default for |
|---|---|---|
| `turret` | the vehicle's turret has slewed onto the mark (`tol`, 0.05 rad) | `turret: true` |
| `slew` | the mark is within `yawMax` (default 1.9 rad) of the nose and `rig.aimError` is under `tol` | `chin: true` / `slew: true` |
| `fixed` | the NOSE is within `arc` of the mark (missile/sam 0.35, rockets 0.05, guns 0.06); a jet's gun and rockets also check the dive angle | an aircraft's non-MG weapons |
| `free` | always (pintle, door gun, indirect launcher, bombs) | everything else |

When a `fixed` or `slew` weapon is out of arc, the aircraft turns its nose onto the mark.

**Weapons need their seat crewed.** A weapon fires only when its `seat` has a man in it (or the
implicit crew of a hull nobody was assigned to). A weapon with no seat needs any crew, and a
`remote` airframe is always crewed. There is one exception: a crewman whose own seat works no
weapon (the driver) can climb over to the MAIN gun's seat (weapon 0's) once the hull has
stopped. He never works the loader's or the commander's machine gun. You, at the controls, are
the crew.

**Armour by place.** `stats.armour` is per face. `stats.plates` (optional) refines it by WHERE the
round struck: boxes in hull space (x left, y up from the ground, z forward), first match wins, else
the face table. A flown round (`fire.js armsHit`) hands its impact point to the hull (`imp.at`); a
blast or a table hit has none and takes the face table, so make the face table the right fallback.
The FMTV is the worked example: its LTAS cab stops rifle ball on every face, the bed behind it is
sheet steel and canvas.

**Crew casualties by seat.** A penetration comes in through the face it hit, on the line from
whoever fired it, and its spall carries on through the hull. Each man in a seat (crew or
passenger, at the seat's `pos` in hull space) is killed with
`p = min(0.9, beh / 600) x exp(-distance from the line / 1.1 m)`. When nobody is left alive in
the hull, the vehicle is out of the fight (abandoned). The bail-out after a knockout is
unchanged.
The player's weapon pick (`vehYouSeatWeapon`) uses the same fit rules (`vehWeaponFits`) and
puts weapons that cannot bear on the mark second.

**Flight.** Aircraft fly a doctrine (`stepRotor`, `stepJet` in `src/battle/vehicles.js`):

- **Helicopters** (`drive: "rotor"`) fight from battle positions. The stand-off is the
  weapon for the mark's `range x 0.75`, capped by `stats.standoff`. The position is on its
  own side of the mark, where ground or buildings hide it at `nap` m (default 10) but a climb to
  no more than `popAlt` (default max(alt, 60)) clears the line. Closer rings are tried when
  nothing sees the mark. The phases are `transit` (nap of the earth, terrain-following), `mask`
  (hover hidden until a weapon is ready), `pop` (climb at `climb` m/s, default 8, nose on the
  mark, fire for `popWindow` s, default 7; this is cut short after `popShots` rounds, when hit,
  or when blind), and `drop` (back down, then sidestep to a new position). With no mask (flat
  ground) it still shoots and scoots. A transport (`dismountAt`) flies low to a landing short
  of the enemy and sets down. A rotor transport never unloads in flight: it picks the landing
  zone (0.8 x `dismountAt` short of the mark, fixed once it is within 150 m), flares into it and
  either lands and unloads (phase `insert`), or, with `stats.fastRope` (m), hovers at that height
  and puts the men down two ropes, one man per rope every `ropeEvery` s after `ropeDelay` plus
  `fastRope / ropeSpeed` (the rig can draw the same schedule off `ctx.phase === "insert"`). A hit
  that penetrates an airborne transport does not throw its passengers out. With
  `stats.broadside` (rad) a door-gun aircraft turns that far off the mark at its battle position
  so a side gun bears (alternating sides with the sidestep).
- **Vehicles and `moves`.** A vehicle file may define `moves(veh, tgt, ctx) -> weapon id`: the
  weapon a PLAYER's attack works on this mark (`vehYouSeatWeapon` asks it first; the UH-60 names
  the door gun on the mark's side).
- **Jets** fly attack runs at real heights. Level bombing is flown at the weapon's `alt` (else
  `stats.alt`) and released where the fall lands on the mark. A `guided` bomb is released
  inside a basket of `basket` (0.15) x its fall distance and homes all the way down (`homing`
  on the rocket, `fire.js`). Missiles are fired at cruise inside 0.85 x range with the nose on,
  and the jet breaks off inside its own stand-off. Gun and rocket runs are DIVES down a line of
  `dive` rad (0.3) from `alt` (default min(cruise, 1500)), firing inside range and pulling out
  at `pullOut` m (250). The jet then flies a racetrack out past the mark, wide enough for its
  turn circle, and comes in again. It never flies below 60 m. The heights today: F-35 4.6 km
  (gun dive from 1.5 km), MQ-9 4.5 km, B-52 9 km, B-2 12 km, A400M drop 380 m.

### Lazy loading and cache keys

Unit files are not on the page. `withUnits()` (`load.js`) asks `CBZ.unitKit.need()` for the ids
in both rosters at START. A men-only war loads none of them and begins on the same tick it always
did. A manifest row's `needs` are engine files loaded first (deduplicated by path, and skipped
when the host page already carries them).

Unit files ride **unitkit.js's own `?v=` key**, the same way studio packs ride studio.js's. Bump
`units/unitkit.js?v=` in `games/battle.html` and every unit file re-fetches. There is no per-unit
key, so 50 agents never edit one shared line.

---

## 4. Adding a unit

**A species.**
1. Add a row to `src/units/manifest.js`: `my_id: S("name", "plural", "real collective noun or omit")`.
2. Create `src/units/species/my_id.js` that calls `CBZ.unitKit.register("my_id", {...})`. It must
   load without THREE: build only inside `build()`.
3. If the bestiary has no row for it, define one in your file with `CBZ.defineSpecies` (see
   `dog.js`).
4. It appears in the war room's WHO list (land or water) automatically.
5. `node tools/npcwar-check.mjs` checks that the file parses, loads without THREE, registers
   exactly its id and has its manifest row.

**Redrawing an animal (the animal agents' path).** Build the body as a lofted, skinned shell on
a real skeleton with the shared kit, the way `src/city/dogmodel.js` builds the dog:

- `CBZ.loftKit`: `geo()`, `loft(G, stations, segments, colourFn, opts)`, `ellipsoid(...)`,
  `toGeometry(G, {boundingSphere})`, `sharedSkinMaterial()`. A station's `hk` blends toward the
  extra bone `hkBone` (the dog's hackles).
- `CBZ.quadRig`: `bones(spec)` gives the bone table (neck/tail chain lengths, ears, hackle,
  hump), `makeSkeleton(table, D)`, `skinnedMesh(geo, mat, rig)`, `ik2(...)` (2-bone sagittal IK),
  `poseLegs(rig, G, D, body, opts)`.
- `CBZ.quadGait`: `create(D, table)`, `step(G, dt, v, turn, gx, gz, h, ground, gy)`, `reset`,
  `mix`. Every foot PLANTS and cannot slide in stance. `TABLES` holds DOG (exact),
  plus CAT / HORSE / ELEPHANT / BEAR as starting points to tune.
- `tools/units-kit-check.mjs` proves the kit (no foot slip, the dog reproduced bit for bit).

`src/city/dogmodel.js` is built on this kit, so there is one implementation, not two. Each
animal agent writes `build` and `animate` in its own species file, and reuses the kit instead
of writing its own.

**A vehicle.** Add a manifest row with `V(name, plural, domain, needs)` and create
`src/units/vehicles/my_id.js`. Shared drive, turret and armour maths go in
`src/units/kit/vehicle.js` (`CBZ.vehicleDrive`: tracked/wheeled drive, ground-follow
suspension, rate-limited turret laying, ballistics, armour zones, penetration, damage states,
the crew seat book; pure maths, node-loadable). The battle side (crew, AI, firing, damage
states, wrecks, player driving) is `src/battle/vehicles.js`.

The vehicles today. Every one draws itself in its own file; `needs` is the shared kit it builds
on (`units/kit/hull.js`, or `city/mil_air.js`'s loft kit for the airframes). Gang City's Fort
Brandt parks these same units on its stands (see "Gang City parks the units" in section 8):

| id | name | builder | crew | weapons | armour F/S/R/T (mm) |
|---|---|---|---|---|---|
| m1_abrams | M1A2 Abrams | its own file (redrawn: tracks, turret, the 120 mm's blast) | commander, gunner, loader, driver | 120 mm, coax, .50 | 800/120/50/40 |
| bradley_ifv | M2A3 Bradley (6 dismounts) | its own file (redrawn) | driver, gunner, commander | 25 mm, TOW, coax | 60/30/20/15 |
| stryker_apc | Stryker (9) | its own file (redrawn) | driver, commander | .50 RWS | 20/14/12/8 |
| hmmwv | Humvee (2) | its own file (hull kit) | driver, gunner | .50 | 10/10/8/5 |
| maxxpro_mrap | Navistar MaxxPro MRAP (6) | its own file on units/kit/hull.js (V-hull capsule, O-GPK, rear door) | driver, gunner, commander | .50 ring | 30/26/26/12, belly 260 (blast) |
| jltv | Oshkosh L-ATV JLTV (1) | its own file on units/kit/hull.js (TAK-4i travel, CROWS) | driver, gunner, commander | .50 CROWS | 22/16/14/9, belly 200 |
| m35_truck | M35 (16) | its own file (hull kit) | driver, commander | M2 .50 ring | 2/0/0/0 |
| fmtv | FMTV M1083A1 (16; convoy truck) | its own file (hull kit: LTAS cab, 6x6 singles with CTIS, troop seats, bows and canvas) | driver, commander (stands in the cab ring) | M2 .50 ring | cab 11/11/11/6 by `plates`, bed 1 (soft) |
| m270_mlrs | M142 HIMARS (redrawn on the hull kit: FMTV 6x6, launcher module, one GMLRS pod) | its own file | driver, gunner, commander | 6 x M31A1 GMLRS per pod, guided, reload by pod (18 carried) | 12/9/5/5 |
| patriot_launcher | Patriot (HEMTT + M903, 12 PAC-3 MSE cells) | its own file on the hull kit | driver, commander | PAC-3 MSE (air only), M2 .50 ring | 10/4/2/2 |
| technical | MG technical | stand-in in its file (warlord's builder needs CBZ.warlord) | driver, gunner | MG | 1/0/0/0 |
| ah64_apache | AH-64E | its own file on the mil_air loft kit | pilot, gunner | 30 mm, Hellfire, Hydra | 20/15/10/8 |
| uh60_black_hawk | UH-60M (11, fast rope) | its own file (redrawn) | pilot, copilot, gunner, crew chief | 2 x M240H door guns | 3/2/2/2 (unarmoured, hp 820) |
| f35 | F-35A | its own file (redrawn: chined airframe, internal bays) | pilot | 2 x AIM-120C + 2 x GBU-31 (soft marks) or 8 x GBU-39 (armour), 182 x 25 mm | 3/2/2/2 |
| mq9_reaper | MQ-9A | its own file on the mil_air loft kit | remote | Hellfire | 0 |
| b52 | B-52H (redrawn: skinned flexing wing) | its own file | pilot, copilot, radar nav, nav, EWO | 27 x Mk-82 stick (bay), 12 x GBU-31 JDAM (HSABs) | 3/2/2/2 (unarmoured, hp 1800) |
| b2_spirit | B-2A Spirit | its own file (redrawn: real planform, hinged surfaces, two bays with rotary launchers) | pilot, commander | 8 GBU-31 BLU-109 (armour), 8 GBU-31 Mk 84 | 3/2/2/2 (unarmoured) |
| a400m | A400M (airdrops 116) | its own file (redrawn: the real hold, ramp and doors) | 3 | none | 0 |
| fpv_drone | FPV strike drone (7-inch quad) | its own file (drone kit) | a pilot on the ground (goggles) | PG-7VL 93 mm HEAT or OG-7V frag (every third) | 0 (hp 6) |
| switchblade_600 | Switchblade 600 (tube-launched loiterer) | drone kit family | a gunner with the ground station, or a carrier's crew | Javelin-class tandem HEAT, top attack | 1 (hp 14) |
| switchblade_300 | Switchblade 300 Block 20 | drone kit family | as the 600 | frag (men, soft vehicles) | 0 (hp 6) |
| shahed_136 | Shahed-136 / Geran-2 (one-way attack) | its own file | none (GNSS) | ~50 kg HE-frag, dive | 1 (hp 45) |
| shahed_launcher | KamAZ-43118 five-cell Shahed rack truck | its own file (hull kit) | driver, commander | launches its Shaheds (`def.launches`) | 2/1/1/1 |

**Drones** (`src/battle/drones.js`). A drone unit is kit until it flies (out of `men`). Its numbers
are `def.drone` (cls fpv / loiter / owa, frame quad / wing, launch hand / tube / rail, link, range,
endurance, cruise, dash, accel or turn, heights, perOp, prep, warheads by id, carriers), its AI
`def.tactics` (priorities by warhead, weak zones, operator back distance). Counter-drone lives in the
existing paths: `vehicleCanTarget` / `vehPickTarget` (seen or heard inside `stats.detect`, half that
for a crew under armour; an incoming drone first; jets ignore them), `vehWeaponFits` (no SAM below
`w.minRcs` (0.05 m2) of `stats.rcs`, no ATGM on a small drone), `vehFight` (1-3 s to acquire one;
a coax only to the main gun's elevation), `fireShot` (`droneTrackK`: the sight picture on a small
fast drone). JAMMING is not modelled (no EW unit exists); `droneLink()` is where it would answer.

**The belly.** A charge under a hull (`imp.cause` `"ied"` / `"mine"`, threat class `ied`, 160 mm
of blast loading) lands on the zone `"belly"`, and so does any ground blast inside the footprint
of a hull that rates its floor (`stats.armour.belly`: a V-hull). A hull without a belly figure
takes it on its roof's armour. The MaxxPro and the JLTV live through it; a Humvee does not.

**Crew rules.** A side's men fill seats in roster order: drivers and pilots first, then gunners,
copilots, commanders, loaders, then passenger benches. Seated men are off the field (hidden, not
targets). A vehicle nobody on its side was assigned to gets its full crew implicitly. A one-man
crew stops to shoot, and a cannon with no loader fires 1.6x slower. Passengers dismount at the
vehicle's dismount range, or when the hull is penetrated or immobilised, and transports airdrop.
A knocked-out vehicle's crew bails out as wounded men: 85% survive, 30% if it blew up. Rifles,
teeth and fists do nothing to thick plate.

**Player.** Tap/click a vehicle (or the rifle button G on a side with one). W/S throttle, A/D
steer (or the touch stick), the look lays the turret and is pulled onto the auto-target, attack
(LMB / J / the touch button) fires the right gun for the mark (main gun at armour, MG at men; X
picks a seat by hand). The round waits until the turret is on. The chase cam rides the turret
while you gun. G hands it back. In aircraft you work the guns while the AI flies. Your gun
line is the weapon's mount: the turret, the look (slew within its arc, free), or the nose.

**Take over / camera (player.js, camera/*.js, hud.js).** Any unit, either side: tap it.
MOVE + ATTACK only (men: CBZ.melee grammar with fists, auto-aimed fire with a gun, rifle butt up
close; animals: the `moves` hook above; vehicles: drive + seat weapon). Death while possessed: a
slow beat on the body, then you hop to the nearest ally. Camera modes: `auto` (the director:
interest score over fights, deaths, charges, big guns, explosions; shots `hero` `charge`
`establish` `general`, `tripod` (a long lens planted on the ground ahead of a moving hull or under
an aircraft, panning as it goes by) and `round` (riding a bomb, rocket or missile down, then the
beat on what it did); it does not hand the lens back to the subject that just had it; slow-motion on knockouts, kills on the lens, explosions; `?slowmo=0/1`,
off by default under `probe=1`), `follow`, `study/under/surface`, `kill`, `you` (chase cam),
`youdead`, `lock` (T: one unit on rails, drag orbits it, T / Shift+T walk the roster) and `fp`
(Y: its eyes, hatch or cockpit), `free` (drag orbit, right-drag / two fingers pan, wheel / pinch zoom). The lens never
enters walls, ground, dunes or bodies (camApply). Probe seams: `__battle.take(sel)`,
`youDrive({ax,az,run,atk,yaw})`, `youState()`, `director()`. Shot service: `--cams lens` shoots
the game's own camera.

**Known gaps.** There is no per-track split on the
rig. Aircraft fly the doctrine above, not `studio.fly`. The `drive` / `aim` / `fight` unit
hooks are not called yet: a unit drives on the shared tracked / wheeled / air model. In node,
strategic.js and the A400M build fall back to stand-ins (browser untested).

### Seeing your work: the shot service

Never launch Chrome yourself. Ask the warm capture pool (`tools/shot/`), which shoots your
working tree as it is, uncommitted edits included:

```
node tools/shot/req.mjs --preset turntable --setup 'species=bengal_tiger' --wait
node tools/shot/req.mjs --preset gait --setup 'species=dog' --wait            (also walk|trot|run|attack|death|glance)
node tools/shot/req.mjs --preset matchup --setup 'a=m1_abrams&b=men&n=1v30' --wait
node tools/shot/req.mjs --preset matchup --setup 'a=ah64_apache&b=men&n=1v30&arena=dunes&cam=ah64_apache' --wait
node tools/shot/req.mjs --preset turntable --setup 'species=lion' --ba --wait  (origin/main vs you, one sheet)
```

It prints a sheet path: Read it. `--setup` takes the matchup URL names (`a b n=AvB aw at arena`)
as well as the stage keys (`species unit vs vn pose speed heading stage grid ruler cam`). Any other
key goes on the page URL. `cam` is the battle page's lens name (`a`, `b`, `a:3`, or a unit id).
In a full battle every frame frames THAT body (re-found per frame, so the sheet follows it), not
the whole field. `wide` takes in its mark when that is close, `hot` is a close 3/4, and `lens`
shoots the game's own camera, which `cam` also points at the body (`__battle.camFollow`). On the
battle page itself, `?cam=<unit id>` rides the unit closely (the study desk: a hull is followed
off its rear quarter) and finds the next of its kind if it falls. A change that touches only `src/units/species|vehicles|kit/*.js` (or
the bestiary's `src/city/wildlife/*.js`) is hot-swapped into a warm page, so a glance takes 1-2 s.
The stage loads the unit's file and its `needs` through `CBZ.unitKit.need()` first. A glance is
not a test: look, fix, look.

---

## 5. Sides are identities, not colours

A side is what is ON it, made by `CBZ.battleSides.make()` from the roster:

- **The label is a number and the real name of the thing:** "40 gorillas", "1 Bengal tiger",
  "200 soldiers", "1 man + 1 M1 Abrams". It is never "RED" and never a made-up army name. Men are
  "men", "soldiers" (elite) or "SWAT officers" by training.
- **An army** (men or machines) fights for a **nation**: a name, a flag and a colour from
  `src/city/flags.js`, the game's one flag system, loaded in the armoury. The war room has a FLAG
  row per side. The defaults are Kesh (crimson) on the first side and the Republic (blue) on the
  second. Two sides that say the same thing ("30 soldiers" v "30 soldiers") are named by their
  nations.
- **Collective nouns** live in `src/units/manifest.js` (`group`), and only where a real one
  exists: a troop of gorillas, a pride of lions, a streak of tigers, a pack of wolves, a herd of
  elephants, a crash of rhinos, a sloth of bears, a pod of orcas. Men take a unit word by size
  (squad, platoon, company, battalion, brigade, division). Labels never need a noun. A preset may
  use one where it is correct ("a troop of silverbacks").
- The menu, the end card ("40 GORILLAS WIN", "KINGDOM OF KESH WINS") and the
  chrome colours (`--sc-red/--sc-blue`) all come from `SIDES`.
- `"red"` and `"blue"` survive only as **slot keys**: ledgers, `ORDER`, Gang City's
  theatre slots and the node tools key on them. A player never reads them.

---

## 6. Spawn a matchup by URL

```
games/battle.html?a=bengal_tiger&b=lion&n=1v1&arena=dunes&cam=bengal_tiger&freeze=1
```

| param | meaning |
|---|---|
| `a`, `b` | the roster of side A / side B (aliases of the old `ru` / `bu`) |
| `n` | `1v1`, `100v1`, or one number for both sides (old: `red`, `blue`) |
| `arena` | the ground: `dunes` `water` `snow` `grass` `arena` `city` `island` `field` ... (alias of `map`) |
| `aw at as` / `bw bt bs` | weapon / training / air support per side (old: `rw rt rs`) |
| `af`, `bf` | the nation an army fights for: `republic` `kesh` `veridia` `solara` `mbeya` |
| `bo`, `sa`, `sb` | best of 1/3/5/7, rounds already won by A / B |
| `cam` | the lens once the field is up: `a` / `b` (follow that side), a unit id (study the first one), `a:3` (side A's body #3) |
| `hold` | `a` / `b`: that side holds its ground whatever the numbers (an ambush waits) |
| `ac`, `bc` | `1`: that side's vehicles move as a CONVOY, riders aboard, along a route past the enemy (§9d) |
| `aco`, `acp`, `acs` | the convoy's objective `aco` m right of the line of march and `acp` m (350) past the enemy; it forms up `acs` m (700 on open ground) short of him |
| `freeze=1` | stop the clock once the field is up (visual checks) |
| `auto=1` | skip the war room (implied by any tool use, as before) |

**Roster grammar** (`CBZ.battleRoster`):
- `men`: one kind, with its count from `n`.
- `men|dolphin`: kinds alternating over `n` bodies (divers and dolphins).
- `m1_abrams*3,men*20`: **counted** entries, in spawn order. The side's size is the sum, whatever
  `n` said.

Ids are `men`, any species id or any vehicle id.

Examples:
```
?a=men&b=gorilla&n=100v1&aw=fists&at=civ&arena=dunes&auto=1
?a=m1_abrams*1,men*1&b=men&n=2v200&arena=dunes&auto=1              (1 man + 1 tank v 200 men)
?a=m1_abrams*3&b=gorilla&n=3v20&arena=dunes&cam=m1_abrams&auto=1
?a=orca&b=megalodon&n=8v1&arena=water&cam=megalodon&freeze=1&auto=1
?a=men&b=men&n=30v30&af=veridia&bf=solara&bo=5&auto=1
```

---

## 7. The match format

`CBZ.battleSeries` covers best of 1, 3, 5 or 7. A round is one battle to its end. A round
nobody wins is replayed, not scored. The series goes to the first side to `ceil(bo/2)`. The war
room has a BEST OF row, and the end card shows the score and, once the series is decided,
"X TAKE(S) THE SERIES". Its button reads NEXT ROUND until then and REMATCH after.

**Rounds reset the field cleanly.** The next round reloads the page with the score in the URL
(`?bo=5&sa=2&sb=1`). This is the only reset that is clean by construction: blood decals, bullet
holes, ragdoll pools, ordnance and every ledger start from nothing. An in-page reset would need
clear APIs on gunfx/gore/ragdoll first. `__battle.restage()` is the closest thing that exists
today, and it leaves the decals.

---

## 8. The host interface (for Gang City)

`CBZ.battleHost` (`src/battle/core/host.js`) defines what the battle core may ask of the world:

```
id, cx, cz, gap, water, terrainTrue, terrainLos, scene
groundAt(x, z)            the surface height (land, or the swell)
bodyY(unit, x, z)         where THIS body sits (a shark: surface minus its depth)
camFloor(x, z)            the lowest a lens may go
spawnAt(side, i, r)       a free start spot for body i of a side
resolveCircle(pos, r, y, h)            push a body out of the walls
segmentBlocked(ax,ay,az, bx,by,bz)     the geometry between two points (sight, fire)
queryColliders(x, z, r, out)           colliders near a point (cover search)
colliderContains(c, x, z, pad)
rayColliders(ox,oy,oz, dx,dy,dz, maxT, out, opts)   the first box along a ray (a flown round)
```

Optional (feature-detect them): `coverNear(x, z, r, out, opts)` returns cover points
`{ x, z, y, nx, nz, h, low, kind, rec }` (the cover is on the -n side; `opts.threat {x,z}`
keeps only points that hide you from it), and `coverFrom(x, z, tx, tz, r)` returns the one a
man would run to. Kinds: `crest drift fold crater wall tree hedge sandbags hesco jersey hulk
boulder log drywall bale rubble container`. Props have hit points; a blast that beats one
takes its collider and its points away (rubble keeps a low set).

- `fromArena(MAP, CBZ.micro, CBZ.scene)` is NPC War's host: `buildMap()`'s record plus
  microboot's collision world, using the same function objects with no wrapper. `begin.js` sets
  the page's `HOST`.
- `fromCity({id, cx, cz, gap, spawnAt, scene, floorAt})` is Gang City's host (wired, `city/armyrealm.js`):
  the floor is `CBZ.floorAt` (systems/solidground.js), the walls `CBZ.collide` /
  `CBZ.queryCollidersNear` / `CBZ.rayColliders` (systems/physics.js; `segmentBlocked` is a ray with
  `any`, `colliderContains` exact on a turned box). Each member reads the city's function when it is
  called, so later wraps are honoured. The city adds `spawnHeading(side, i)` and `targets`.
- `rayColliders(ox,oy,oz, dx,dy,dz, maxT, out, opts)` is in the contract (a flown round's path,
  fire.js `armsTraceWorld`): microboot's and physics.js's share it.
- `targets(unit, range, out, spot)` (optional): the host's own people who are in this war, pushed as
  `(mark, d2)` pairs into `pickTarget` and `vehPickTarget`. A mark with `hostActor: true` takes its
  hits through its own `hurt(dmg, imp)` (damage.js `hurtMan`): Gang City's player.
- `validate(host)` lists missing members.

**Gang City parks the units.** Fort Brandt's machines are these unit files, not a second set of
models (`city/island_military.js`): each basekit stand kind names its unit (tank `m1_abrams`, ifv
`bradley_ifv`, apc `stryker_apc`, light vehicles `hmmwv` / `jltv` / `maxxpro_mrap`, trucks `fmtv`
/ `m35_truck`, `m270_mlrs`, `patriot_launcher`, `f35`, `ah64_apache`, `uh60_black_hawk`,
`mq9_reaper`, `b52`, `a400m`; the B-2 is still `city/strategic.js`'s own). They load through
`CBZ.army.loadUnits` when the player comes within 900 m of the wire (or the air response, the
pilot origin or the war room asks for one), and park one hull a frame. `unitBuild(id)` is
`makeVehicle` in miniature: `build(ctx)` for the republic on the `city` ground, `rig.mark`, and a
battle-shaped hull record (`group.userData.unitVeh`: `ds`, `tur`, `vs`, `seats`, `wpn`, `actx`)
so the unit's own `animate(veh, dt, ctx)` runs unchanged (`CBZ.cityAnimateUnit`). Stolen and
driven (`city/militaryvehicles.js`), a ground hull drives on `stats` (speed, reverse, accel,
turn), lays its turret with `aimTurret`, and its heaviest weapon fires through the city's
ordnance with the rig's `muzzleWorld(out, shot)` / `fire(shot, from)` / `canFire(shot)`: a
`cannon` is the tank shot, an `autocannon` / `mg` a burst of the weapon's own length and rate, a
`sam` the map-targeted Patriot (over the tail, once emplaced), `rockets` with `indirect` the
HIMARS ripple. A flown airframe's look is `group.userData.unitDrive`, reached through
`CBZ.milAirDrive(group, { thr, agl, speed, vy }, dt)`. `CBZ.milModels.<kind>()` hands the same
units to any page (null until `milModels.load(kinds)` has brought the file).

**The sim asks HOST.** Every sim file reads the world through `HOST.*` (no `MAP.*`, no
`CBZ.micro.*`) and the studio through `STUDIO.*` (no `CBZ.studio.*`). On battle.html `HOST` is
`fromArena(MAP, ...)` (the same function objects) and `STUDIO` is `CBZ.studio`, so the page is
the page it was.

### The realm and the page layer (one sim, a second host)

`CBZ.battleRealm` (`src/battle/core/realm.js`) compiles `[the host's page file] + SIM + [the
host's glue]` into one function scope, the same shared scope the files have on battle.html, with
its own boot kernel. `SIM` is battle.html's sim files in order (teams, arms, state, men, beasts,
damage, morale, death, physics, vehicles, orders, fire, air, think, squad, step, melee, spawn,
mass, massdraw, tick); NPC War's war room, arenas, camera, HUD, player, probe and loop are its page
and are not in it.

`PAGE_NAMES` is every name a sim file reads from a non-sim battle file (`el STUDIO Q SET PROBE
BATTLE_SEED CORPSE_MAX DEATH_OLD FIRE_OLD SEP_OLD SHARE_OLD STEER_OLD SWIM_OLD MAPS SEA cruiseDepth
stepDepth killCam STUDY YOU stepYou youDown youInput youRetarget warEvent QUAL SETTINGS
HAS_BEASTS`). A host's page file declares each with its own meaning. `tools/npcwar-check.mjs`
computes the set from the code (tools/lib/realm-names.mjs), holds `PAGE_NAMES` to it, holds Gang
City's `city/armypage.js` to declare every one, and compiles the city realm. **A sim file that
starts reading a new page global fails that check**: give the name a meaning in the city's page
layer (or, better, move it into the sim).

### Gang City's army (`src/city/army.js`, `CBZ.army`)

- **Lazy.** Only `city/army.js` (API + loader) is on index.html. `loadUnits(ids)` brings the unit
  kit and the unit files (Fort Brandt's motor pool, a force with hulls); `load()` brings the core
  (`core/stage.js`, roster, sides, host, store, lod, flow, infantry, tactics, realm) as scripts and
  the sim + `city/armypage.js` + `city/armyrealm.js` as text, compiled into the realm. Every lazy
  file rides army.js's `?v=` key.
- **Forces.** `spawnForce({ side, nation, hostile, stars, units, training, gun, at, heading, face,
  order })` -> a handle at once. A side is a belligerent (a nation id, or "coup"); a theatre holds
  two (slots red / blue). A force is a booked segment of its side (`SPAWN_BOOK`): its own roster,
  training, guns, crew plan (its men crew its hulls), formation (hulls on a leading line 14 m apart,
  men behind in ranks of ten) and order. Its riflemen are rows of the infantry core (rigs only
  near the lens, puppets of their rows: `mass.js`); its vehicles and their crews
  are FULL at once. Fresh forces rebase their side's morale books.
- **Orders.** `orderForce(force, { type, at, heading, face, route })`: `attack` (march on `at`,
  not the enemy's centre: `objectiveOf`, `farObjective`), `hold` / `move` / `withdraw` (each
  unit's home is its formation slot round `at`: `holding()`), and `route`. FULL units read
  `m.order` (ai/orders.js, the squad adapter's `order(team, S)` / `enemyCOM(team, S)`); rows read
  the infantry core's squad orders (`I.squadOrder`: advance / move / hold on a point).
- **THE CONVOY SEAM.** A `route` order (`{ type: "route", route: [{x, z}, ...] }`) is handed to the
  driver registered with `CBZ.army.routeDriver(fn)`: `fn(force, order, api) -> { step(dt), stop() }`
  with `api = { move(at, o), hold(at), status(), units(), vehicles(), done() }`. With no driver the
  force walks the points (`arrived` -> next) and emits `route-done`.
- **The player.** `hostile: "never" | "always" | "wanted"` (stars >= `stars`); shooting at or
  blowing up a side makes it hostile for two minutes. His rounds land through
  `CBZ.army.shot` (systems/fpsmode.js scans `CBZ.cityArmy`); city blasts through
  `CBZ.army.blast` (city/crashfx.js applyBlastDamage) -> `blastBodies` + `MASS.blast`; the
  army's own detonations are `CBZ.cityExplosion` (STUDIO.boom in the city).
- **Callers.** `city/frontline.js` (each day of war: two forces at the front, the holder holds and
  the attacker attacks; the field is called when a side breaks, after 360 s of contact, or 600 s
  with none; the dead come off polwar one for one), `city/statecraft.js` (martial law: a squad on
  two JLTVs routed from Fort Brandt's gate to the point and back), `city/fortresponse.js` (a
  roused site turns out a quick-reaction section: attack the mark, hold the gate, march back in).
- **Checks.** `node tools/army-headless.mjs` boots the core with the city host over stub city terrain
  in node (a street fight, orders, the player both ways, an Abrams with its riflemen, the route
  seam, disband). `node tools/front-sim.mjs`: polwar + frontline over a stub army.
- **Gaps.** No sim worker in the city (the tiers run in-page). One theatre: a third belligerent
  while two hold the field is refused. City peds and cops are not marks for the army (the player
  is). Fort Brandt's resident troopers are still city peds (they crew the aircraft through
  aircraft.js's boarding); the base's fighting answer is the army's section.

---

## 9. The infantry: one sim at every scale

Every armed rifleman on the field is a row of the infantry core, `src/battle/core/infantry.js`
(`CBZ.battleInfantry`), from a 1 v 1 to a million a side. There are no tiers of brain. A man near
the lens and a man two kilometres off are the same sim, by the same rules. Scale comes from data
layout and exact shortcuts. It never comes from simpler rules far from the lens.

(Before 2026-10-28 there were three tiers. FULL was the page brain. MID and FAR were
`core/tiersim.js`: a hit chance, a damage multiplier and a 12% head roll in place of rounds. A
battle over 320 men was fought by MID and FAR. That system and its worker are deleted.)

**The files**

| file | what |
|---|---|
| `core/infantry.js` | the infantry core: doctrine, sight, posture, cover, the trigger, flown rounds, wounds, suppression, squads, army morale |
| `core/store.js` | the unit store: typed columns, one row per unit (the core adds its own columns) |
| `core/lod.js` | caps and the rig scheduler (who gets a rig near the lens; nothing else) |
| `src/battle/mass.js` | the core's host on this page (and in Gang City's realm): rows, the host's bodies, the seam, the puppets, the rounds on screen |
| `src/battle/massdraw.js` | every man without a rig, drawn by `entities/crowdgpu.js` in his posture (standing, kneeling, prone, crawling, running) |

**What a man does** (`core/infantry.js` header has the full list):
- **Sees.** Detection is a hazard: the enemy's exposed area (sight lines from the eye to points on
  his body, over the real ground and cover, in his real posture), over the range squared, times
  movement, his muzzle flash, the observer's skill and optic, and his own suppression.
- **Reacts.** At contact he goes to something solid if there is any within a short run
  (`coverSpot`, over the cover grid), else he takes the lowest posture that still has the line.
  Close in he kneels and shoots first.
- **Works his cover** (`workSpot`). A spot is a `lip` (up to 1.4 m: he shoots over it and ducks
  behind it) or a `corner` (he takes one step out to shoot). Up while he has something to shoot
  at, down to change magazines, to let the fire pass, or after a shot. The columns `cvk cvp cvl
  cvx cvz cpx cpz up duck` say what he is doing; the eye, the rounds, the wounds, the rigs and
  the crowd all read them.
- **Has a body** (`moveAll`). He turns at a man's rate, sets off and pulls up over a few strides,
  goes round walls and mates, vaults what he can (0.55-1.3 m), and never walks through either.
  `heading` is where his body faces, always; `face` is where he wants it.
- **Comes up to where he can see** (`lipGoal`): with nobody in sight for a few seconds and the enemy
  over a crest, he goes up his own lane to the first place he would see their ground from, two or
  three of a squad at a time. Before, both sides stopped 28 m short of a ridge and one man in ten
  had anybody to shoot at.
- **Runs in with the mass** (`massOf`): militia, sixty or more, three to one or better.
- **Keeps to the street** (`I.lane`, from `HOST.street`): a close fight in the city is two sides at the
  ends of one street with wrecks between them (arenas/field.js `STREET`, dress.js `street`).
- **Whole bodies**: a close battle has at most 120 of them (tablet 72, phone 40; `MASS.closeCap`,
  `MASS.govern`), but any squad with a man inside 22 m is whole whatever the cap says.
  `tools/npcwar-heads-check.mjs` measures the biggest stand-in head in view.
  Where the crowd's near body is the light one with a face (`crowdGPU.tier().d0`), settingspanel.js
  keeps it out to 46 m at every quality, so the blank head starts past where a face can be seen.
- **Falls in the crowd**: three clips given to `CBZ.crowdGPU.addClip` (massdraw.js `addFalls`), where
  the crowd takes clips; `tools/npcwar-falls-check.mjs` bakes and measures them.
- **Lies behind his rifle**: the shared hold (`CBZ.gunHold`) levels a prone man's gun; tick.js
  `proneHold` asks for it when he is not aiming, gives it the slope ahead, and lifts the reload and
  crawl arms off the ground. `tools/npcwar-prone-check.mjs`.
- **Is looked out of by his gun**: camera/ride.js `rideHold` turns the ridden man, for that one
  picture, until his rifle is square to the lens; `rideLens` puts the eye by the gun's own sight;
  `rideBody` leaves his chest, legs and upper arms undrawn. `tools/npcwar-view-check.mjs` draws it.
- **Throws a grenade** (`throwNade`, `stepNades`) at a man his rifle cannot reach; the men where it
  lands get away from it or get flat. The page draws it from `I.nadeFx` (mass.js `massNadeFx`).
- **Never shoots through a mate** (`clearShot`, `mateInLane`): a lane as wide as he sprays, looked
  down before every round. With a man in the way he holds, then moves to where he can shoot.
- **Aims and fires.** Acquisition, then an aim that settles. The shot is pressed when the aim is
  as settled as his discipline asks. Every round is flown on `weapons/ballistics.js`: the gun's
  group, his hold in his posture, recoil not yet recovered, his range estimate (corrected after a
  miss he sees strike), his lead on a mover, the wind (held off by what he reads), and suppression.
  **And the fight itself** (`DOCTRINE.fear`, mil): while rounds are passing his squad, and at 60%
  from the moment an enemy who knows he is there is in his sights, every shot carries a combat
  aiming error on top of the range-day hold (elite 6 mil, pro 8.5, thug 13). Rifle fire at range
  pins and wears down; it kills when somebody closes. A 30 v 30 between equals from 400 m is two
  to four minutes, decided inside 150 m (it was 28 s at six rounds a hit, nobody moving).
  `node tools/npcwar-timeline.mjs` prints a fight every few seconds: fighting, dead, down, ran,
  prone, pinned, the gap, rounds and hits.
- **Hits.** A round is traced through the ground and cover at launch. When it arrives it is traced
  through the bodies near its line: ballistics zones in each man's posture, and real plate boxes
  where plates are worn (`CBZ.armour.versus`). A near miss rattles everyone it passes.
- **Is hurt.** He has capacity, not an hp bar. A wound takes what it takes now and then bleeds.
  Under half capacity he is down. Most of the downed drag themselves toward cover. A mate goes to
  one who is bleeding, drags him out of the enemy's sight and treats him. Only a brain hit kills
  outright.
- **Breaks.** Squad morale is its losses plus its men's stress. Army morale (`CBZ.brain.morale`,
  the one every army shares) weighs on every squad in the army. A broken army (half of it
  running, or its morale under 0.2 leaving out the shock of the last deaths) goes: a shaken
  squad runs, a steady one pulls out by bounds and keeps going. A runner is off the field 400 m
  from the enemy. Riflemen who see armour their rounds cannot go through take it as a threat,
  not a mark, and it frightens them.
- **The squad.** It has a leader and two fire teams. It advances in a wedge, uses bounding
  overwatch inside 300 m of the enemy, and shares contact (with a bearing) on a hit and across
  the platoon. It sets a base of fire before the first bound and makes no bound without one, and
  goes back to it between bounds until it is winning (the men it shoots at have their heads down)
  or out of patience. In a bound one team goes, a man at a time, each up his own lane. It
  uses fire and movement, assaults inside 45 m, flanks when it cannot fight from where it is,
  breaks contact by bounds, and routs.

**Training is doctrine, not a multiplier.** `DOCTRINE` (one row per TRAININGS id) holds detection,
acquisition, settle, hold by posture, recoil recovery, trigger discipline, burst habit, range
estimation and correction, lead, drop and rise times, rush length, how far he looks for cover,
how much a crack rattles him, when his head stays down, reload, nerve, buddy aid and fire on the
move. Every body is 100 hp. A country's training, issue optic and kit are `core/countries.js`.

**The host's bodies.** Some bodies stay the page's own objects: animals, hulls and their crews,
a man with bare hands, a launcher, a shotgun, the man YOU are, and Gang City's player. Each of
them is an EXTERNAL row, written every step (`massSyncExt`). The core's men see them, shoot at
them and are shot by them. The core's rounds that reach one come back in `I.extHits`, and
`armsHit` (fire.js's own anatomy and armour) flies them into it. The page's rounds go through
the rows by the core's rules (`resolveRound` -> `MASS.traceRows` -> `I.traceRound`). A bite, a
crush or a blow on a man of the core lands as a wound (`I.wound`). A blast goes through
`MASS.blast` to the core's own blast (charge W: overpressure inside Z 1.5, fragments by the area
a man shows; calibrated on the M67).

**The puppets.** A rig near the lens (`makeMan`) shows its row and decides nothing: its place,
facing, posture, the rifle on the mark, the shot (`massShots`: the muzzle, the report, the round
drawn along the line it was really flown on, to where it stopped), the reload, the flinch and the
fall (`killMan` with `imp.core`). A battle fought with no rigs at all comes out identical, to the
round. `stepMan`, the separation and the page's rounds all skip puppets. YOU taking a man turns
his rig into the page's own man (`MASS.release`), and handing him back gives him to the core
where you left him (`MASS.adopt`).

**Faces.** A crowd body has no eyes or mouth, so nobody near the lens may be one. A rig that drops
out of range is parked, not destroyed (`massPark`); a battle that fits under the cap has every man
built in its first seconds (`MASS.ahead`); after a cut the bodies are settled for the new lens
before the frame is drawn (`MASS.lensMoved`, loop.js); a corpse the lens walks up to gets a rig
(`massRaiseDead`). A man the crowd draws falls with a baked clip (`massDraw.fell`, needs
`CBZ.crowdGPU.addClip`; without it he is laid flat, but never blinks out).

**The clock.** The core steps on its own fixed clock (`MASS.DT`: 1/30 s up to 20,000 men, 0.05 s
up to 200,000, 0.1 s past that; its rules run on their own timers, so the step only spreads the
work). Each man thinks on his own clock (0.25 s in contact, 0.6 s out of it), each squad twice a
second at a phase of its own. The draws carry each man along his velocity in between. A machine
that cannot keep up runs the battle slower, never coarser.

**Scale, measured** (`node tools/npcwar-infantry-bench.mjs`: fronts in contact, one core, node):

| a side | ms per 0.1 s step | real time |
|---|---|---|
| 1,000 | 3 | 36x |
| 10,000 | 11 | 9x |
| 100,000 | 56 | 1.8x |
| 1,000,000 | 379 | 0.26x |

(2026-10-28, on a shared Mac at load 7; the 100k and 1M rows measured 45 and 276 ms on a
quieter machine before the squads moved onto their own clocks.)

How it gets there, all exact:
- The store's columns are read through one fixed-shape literal.
- The body grid is hashed, so it follows the men and not the field.
- A round walks the band of cells within 3.2 m of its path.
- Sight lines sphere-trace bare ground against a per-cell slope bound, and skip cells the line
  clears.
- A man's view of his mark is reused until something changed. He keeps his candidate list for a
  1.5 s scan cycle and glances at one more man every half second.
- One pass covers thinks and triggers, and men are walked in alternating order each step.

**Checks.**
- `tools/npcwar-duel-check.mjs`: 1 v 1 by range. `--ladder` isolates training. `--check` is the
  gate.
- `tools/npcwar-squad-check.mjs`: 10 / 30 / 100 a side, and ratios.
- `tools/npcwar-watch-check.mjs`: what a watcher would call stupid or broken, per man-minute:
  shooting through mates, standing bare, walking through walls, posture flips, snap turns, firing
  sideways. `--why` says what they were doing; `NPCWAR_ROOT=<tree>` runs another tree.
- `tools/npcwar-draw-check.mjs`: the same men as drawn: blinking out, faceless near the lens, a
  jump when a rig and a crowd body swap, feet off the ground, snapping flat when killed.
- `tools/npcwar-ride-check.mjs`: a whole battle ridden in one soldier's eyes.
- `tools/npcwar-mob-check.mjs`: men with bare hands round an animal: a ring or a pile.
- `tools/npcwar-infantry-bench.mjs`: 1k-1M.
- `tools/npcwar-scale-bench.mjs`: the page around the core.
- `tools/npcwar-headless.mjs` and `tools/army-headless.mjs`: the page and Gang City.

**Settings** (`SETTINGS`, saved as `cbz-npcwar-settings`) cover the army cap, rigs near the
lens, the radius, quality, shadows, draw distance and auto quality. URL keys win for tools:
`?fullcap=N ?fullr=M`.

## 9a. Kit and armour (shared with Gang City)

A soldier's kit is part of the one human body, not of this page:

| file | what |
|---|---|
| `src/entities/combatkit.js` | `CBZ.combatKit`: plate carrier (front/back plate bags on the body's own chest/back, cummerbund round `CBZ.bodySection`, straps over the trapezius crest, MOLLE), role pouches, radio, hydration, IFAK, tourniquet, sling; helmet (`entities/headwear.js` `ballistic` = ACH/ECH, `b6b47` = 6B47, `pasgt`), eye pro (`entities/eyewear.js` `eyepro`), gloves, knee pads, combat boots, ID tape; the nation's camouflage as a triplanar uniform material |
| `src/warlord/camo.js` | `CBZ.camo`: the camouflage library (OCP, MultiCam, woodland M81, EMR, digital desert, flecktarn, three-colour desert, ...) |
| `src/systems/armour.js` | `CBZ.armour`: zones, pieces, rounds, `resolve(hit)` |

**Who wears what.** `CBZ.combatKit.roleFor({ tier, wid, i, nation })`: `civ` = civilian (no kit),
`thug` (or an irregular faction) = militia (chest rig, no plates, no helmet), `swat` = police
tactical, else by gun and squad slot: `lmg` = machine gunner (100-round box pouches), `sniper` =
marksman (single 7.62 pouches, rangefinder), every 30th man an officer (admin pouch, manpack radio
with whip, handset), every squad's tenth a medic (aid bag, IFAK, armband), the rest riflemen
(three mag pouches, radio, hydration). `pro` wears second-line plates (`grade: "second"`).

**Nations** (`CBZ.combatKit.NATIONS`, by `city/flags.js` id; one look per nation, always):
republic = OCP + ACH + coyote kit + ESAPI/ESBI; kesh = digital desert + 6B47 + tan + 6B45 Gr.6;
veridia = flecktarn + ACH + olive + ESAPI; solara = EMR + 6B47 + ranger green + Gr.6; mbeya =
woodland M81 + PASGT + olive drab + Level III steel. Both arms carry ID tape in the side's mark.

**The armour rules** (`CBZ.armour.resolve(hit) -> res`, documented in full in the file header):
- A hit lands in a zone: skull, face, neck, thorax, abdomen, side, armpit, pelvis, upper arm,
  forearm, thigh, shin (area-weighted, or the caller's `zone` / `region` / `headshot`).
- A zone is covered by a piece or not: plates cover 86% of the thorax and the top of the abdomen,
  soft armour the rest of the torso, side plates or the soft cummerbund the flanks, the helmet 92%
  of the skull. The face, neck, armpits, pelvis and limbs are bare: that is where wounds happen.
- Threat v rating on one NIJ-like scale (9 mm 1.0, IIIA 2.2, 5.56 3.4, 7.62x51 3.7, Level III
  plate 3.75, ESAPI 4.8, .50 BMG 6.5): a logistic P(pen). Stopped = blunt trauma (10-20% of the
  damage), a stagger (`CBZ.soldier.hit`) and a winded man (`res.winded` s: half speed). Beaten = the
  round goes on with 72-90% of its damage and leaves a `CBZ.soldier.wound`.
- Helmets turn ~23% of rifle rounds (a deflection: stopped, hard stagger).
- Plates crack: every stop costs integrity in proportion to the energy, and a cracked ceramic
  plate's rating falls, so a burst into one plate gets through.
- Blasts are cut by the share of the body the kit covers; blows, bites and crushes keep their
  own numbers, a plate or helmet only takes some off.
- Unarmoured, the zone multipliers average exactly 1 for the body and 2.2 for the head, so balance
  moves only where there is armour.

**The hooks for weapons.** Two doors, one rule book (`systems/armour.js`):
- **A flown round** (§9b, `fire.js` armsHit): `CBZ.battleArmour.layer(unit, zone, { cart, v, v0, dx, dz })
  -> {mat, mm} | null`, asked for the ballistics zone the round enters (`head`, `torso`, `gut`; a
  limb returns null). It rolls which piece covers the point, decides plate v cartridge with the
  rules above (the round's steel penetration at its speed against the piece's cracked rating as mm
  of steel, `CBZ.armour.rateMM`; aramid is cut by anything over ~600 m/s; a helmet's deflection),
  cracks the piece, and answers in ballistics' language: a stop is a layer thicker than the round
  can cross (ballistics then deals the blunt trauma), a defeat is a layer it crosses losing speed.
  The stagger and winded seconds are left on `unit.armour.last`, and `hurtMan` (which sees
  `imp.bullet` and does not resolve again) winds the man.
- **Anything else** through `hurtMan(m, dmg, imp)`: `CBZ.armour.resolve` runs when `imp.kind` is
  given or inferred (bomb = blast, beast = bite, hull = blast, fist = blow) and returns `res`. A
  caller with no ballistics passes `{ kind: "bullet", round: "556" | { threat, energy }, wid, zone? }`.
- **Gang City's hitscan** (`systems/fpsmode.js` cityGunHit) asks `CBZ.armour.resolve` with
  `raw: true` (its own head and limb multipliers already applied) for a soldier wearing kit; a stop
  is a spark and no lethal headshot.

**Gang City.** `city/outfits.js`'s `soldier` fit is `kit: "rifleman", nation: "republic"`;
recolorRig wears it (and strips it for any other fit). `entities/crowdgpu.js` bakes a third body,
the kitted soldier: `look({ soldier: true, shirt, pants, shoes })` (`CBZ.combatKit.crowdLook(spec)`
gives the colours), and `dressRig` puts the kit on the promoted rig.

`node tools/combatkit-check.mjs`: the fit on 8 bodies x 6 loadouts (nothing inside the torso, the
plates rest on the body, knee pads on the shins, the arms clear the carrier through idle, walk,
run and the rifle carries) and the armour rules.
## 9b. Weapons: the round is flown, not rolled

Every round any gun on this page fires (a man's rifle, YOUR rifle, a vehicle's machine gun) goes
through `fireShot(m, tgt, {mode})` in `src/battle/fire.js` on the numbers in
`src/weapons/ballistics.js`. There is no hit chance anywhere.

- **The aim.** The shooter picks a point (the chest of a man, the heart behind an animal's
  shoulder, the middle of a hull), leads a mover by its measured velocity times the round's
  time of flight (training sets how well), and holds over for range past his zero (training
  sets how well he guesses the range; a sniper dials).
- **The dispersion.** One angular error in mil from the gun (MOA), the man's hold in his stance
  (standing / kneeling / prone / bipod / a vehicle mount), his training, his feet, how long he
  has held on this mark, being shot at (`m.supp`) and the recoil the last shots left on the
  muzzle (it recovers on the training's time constant).
- **The flight.** `v = v0 e^(-kt)`: the round arrives a real time of flight later and drops.
  It is traced against the colliders (with their material, thickness along the line, `hollow`
  or `fill`) and the ground at launch, and against the BODIES when it arrives. A wall or a body
  it can go through costs it velocity; one it cannot stops it; a grazing hit on something hard
  can skip it off (a ricochet keeps flying and can still hit somebody).
- **The wound.** A hit is a path through a body's zones (`MAN` standing / kneeling / prone,
  `QUAD`, `FISH`, in the measured box of the animal: `bodyL bodyW bodyH bodyX0 bodyY0` from
  beasts.js). What it reached (brain, spine, heart and lungs, gut, a limb) and the energy it
  left decide the damage now and the bleeding after. Big animals are deep: a 5.56 does not
  reach an elephant's heart through its side; a .50 does.
- **Species numbers** (optional, in a species file's `stats`): `mass` (kg), `hide` (mm),
  `skull` (mm of bone in front of the brain), `ribs` (mm over the heart), `plan`
  (`"quad"` | `"fish"`). Missing ones come from `CBZ.ballistics.SPECIES`, then from size.
- **Collider materials** (arena owners): `addBoxCollider(..., { mat, hollow, fill })`.
  `mat` is one of `wood sand dirt snow cinder brick concrete steel rha`; `hollow` = wall
  thickness of a box with air in it (a container, a hull); `fill` = the solid share (a crate).
  Untagged colliders are concrete.
- **Armour hook** (the armour agent): `CBZ.battleArmour.layer(unit, zone) -> {mat, mm}` is
  asked for the zone a round enters; a plate it cannot defeat stops it (blunt trauma only).
- **For the AI** (read, do not duplicate): `CBZ.battleArms.band(m)` = `{eff, area, max, cls}`;
  `CBZ.battleArms.liveGrenades()` = `[{x, z, t}]`; `m.supp` rises with every round that cracks
  past inside its cartridge's suppression radius; `CBZ.battleArms.audit()` has the ledger,
  including `why` (why a man whose gun was ready did not fire: slot, unseen, ducked, ...),
  `shotsAt` / `hitsAt` by range band, organs hit, penetrations, ricochets, grenades.
- **The gun's stance**: `weaponStance()` (asked by stepMan) puts an LMG or a sniper prone past
  25 m and a rifleman on a knee past 60 m, when he has stopped to fight a mark he can see; the
  AI's own stances (cover, the fold, a pinned man's crouch) win wherever it has one.

`node tools/ballistics-check.mjs` prints the weapon table and holds the physics to published
figures (time of flight, drop, zero, penetration of sand / cinder block / steel, the elephant's
skull and heart, the lion's lungs, hit odds by stance).

---

## 9b. The squad brain (the page's own men)

**Scope since 2026-10-28.** This brain drives only the page's own men: crews, dismounted
riders, bare hands, launchers and shotguns. Every rifleman is a row of the infantry core
(§9), with its own squad tactics in `core/infantry.js`. The tiers below were FULL / MID / FAR.
The rows have none now, and a page man is always tier 0.

Armed men fight as **squads** (the page's `squads[team][sq]`, ten men): a leader, two fire
teams, and one task at a time decided on the squad's own clock. The brain is
`src/battle/core/tactics.js` (`CBZ.battleTactics`, page-free: it reads unit fields and asks the
world through an adapter `A` — Gang City hands it the city's); `src/battle/ai/squad.js` is NPC
War's adapter and what each man does with the answer.

- **Tasks** (`S.task`): `march` (column far off, wedge near, 4.5-6 m spacing), `bound` (one team
  moves to the next cover while the other watches; swap), `fight` (a base of fire from posts),
  `flank` (alpha fixes, bravo swings 70° round on the side with more cover), `assault`,
  `pinned` (two in five of its men flat under fire: nobody moves until it slackens), `fallback` (to cover/a crest behind,
  then `hold`), `hold` (the page's ORDER: each man on his own formed-up spot, snapped to cover),
  `drill` (an animal: a firing line across its approach, reloads staggered), `screen` (riding a
  friendly tank's rear quarters; the tank waits for its infantry: `tacticsVehicle`).
- **Posts** (`m.post`): cover first (a collider between him and the threat, the hide point past
  it; a tall wall gets a peek point at its edge), then the terrain's reverse slope (`hullDown`,
  budgeted), then open ground. The line's centre is pulled toward the nearest cover before it is
  laid. The **platoon**: a side's squads take sectors of one front, side by side (a second line
  40 m back past 320 m of front).
- **The man** (`squadThink`): the squad's focus if he can see it (≤60% of the guns; a man with a
  closer or comparable mark keeps his), never rifle ball at armour, combat_iq's aim clocks, the
  lowest stance with the shot, the cover cycle (down / up over or out round it / down to reload,
  blind fire when the fire is too heavy), reflexes before orders (a grenade at his feet, an
  animal charging him, panic only from real cues).
- **Casualties are not only the dead**: a bad hit can put a man DOWN (`m.downed`: bleeding,
  crawling, out of the fight; a mate drags him to cover, which stops the bleeding); a beaten brawler
  quits and runs (systems/melee.js `quit`). **At arm's length** a rifleman of the core with an empty
  gun (or half way through a magazine change) strikes: the stock, the knife, a fist; the rig throws
  it with entities/meleeposes.js. **Ammunition runs out**: every man carries his weapon's real load
  (180 rounds for a carbine, 150 for an AK, 500 for an LMG); dry, he takes a magazine off a mate
  who can spare one, goes in by hand when nobody is shooting, or keeps his head down. Nobody surrenders in NPC War (removed 2026-11-10: it was
  a dice roll that knelt men down mid-firefight; a cornered man makes his last stand).
- **Tiers**: every unit gets `m.aiTier` (0 FULL / 1 MID / 2 FAR) from `m.lod` when the scale
  scheduler sets it, else the lens distance through `CBZ.battleLod.tierOf`. A MID man thinks on
  `BUDGET.think.mid`, a FAR man on `.far`, with fewer sight lines per target search; the squad
  ticks at `K.SQUAD_TICK[tier]` with fold searches `FOLDS[tier]` (FAR: none — its posts are the
  line and open ground). `CBZ.battleTactics.COST` holds measured ms per tier (`full/mid/far` per
  think, `sqFull/sqMid/sqFar` per squad tick); `__battle.tactics()` reads them with the tasks
  fired and the counts above.
- **Revert**: `?tac=old` turns the whole layer off (the old march column, combat_iq posture, the
  old stance rules) in the same build — the before of every measurement.
- **Measured**: `node tools/npcwar-ai-metrics.mjs` (seeded, node only): walking into fire in the
  open, standing still being shot, bunching, oscillation, shots at nothing, rounds through a
  mate, friendly hits, stuck, idle, a firing line going silent on an animal. `--old` is the
  same cases with `?tac=old`.

---

## 9c. Physics: bodies have mass

`src/battle/physics.js` is the one place that knows what a body weighs and what happens when it
is hit. `node tools/npcwar-physics-check.mjs` holds it (fists v hide, 100 men v a bull, a
charge, a tank in a crowd, a blast, a throw).

- **Mass.** `bodyKg(m)`: a hull's `stats.mass`; a species file's own individual (`m._mass`, the
  number `systems/bodymass.js` reads too); else the anatomy row (`CBZ.ballistics.anatomyOf`)
  x the individual's size cubed. A man is 80 kg.
- **Contact.** Separation splits every overlap by mass (each body gives way in proportion to
  the other's mass). Equal masses split exactly as before, bit for bit. A heavy body MOVING
  into a light one (masses 3x apart) is a collision: `J = (1 + 0.2) v m1 m2 / (m1 + m2)`, each
  takes `J / own mass`. Speeds are what a body did under its own legs this sub-step
  (`physPre` / `physMid`), never the separation's corrections.
- **Knocks.** `addKnock(b, dvx, dvz, by, {hurt, vy})`: a living body slides on that velocity
  against friction (0.8 g standing, 0.6 g down); a man past 2.5 m/s goes down (verbs
  knockdown, else `m.ko`); past 5.5 m/s (or lifted) a body under 450 kg flies. A wall at
  speed is a second impact.
- **Flight.** `flingBody(b, vx, vy, vz, {by, carry, lift, dmg})` and `stepTossed`: ballistic
  at 9.81, swept through the walls, bowls whoever it arrives at by momentum, and the landing
  speed is the injury. The elephant's possessed trunk throw is an energy (2.7 kJ): a man
  leaves at ~8 m/s, a lion at ~5.
- **Injury from a velocity change.** `impactDmg(b, dv) = maxHp x 0.0085 x (dv - 3)²`: nothing
  under 3 m/s, half a man at 11 m/s (a 6 m fall), all of him at 14. A share of the body's own
  hp, because hp already carries a body's size.
- **Death impulse.** `deathDv(m, imp)` (the killing blow's `imp.J / kg`, or the slide or
  flight it died in) sets the ragdoll's kick, and `imp.dvx/dvz` its direction. A damage source
  that moved the body passes `J` (kg m/s) and `dvx, dvz` on the `imp`.
- **Blasts.** NPC War owns its detonation (`blast` on the mode, `damage.js`): damage
  `420 x power x (0.55 / Z)²` with `Z = d / R`, tapering to 0 at R; delta-v
  `9 x power x (0.55 / Z)^1.5 x (80 / kg)^(1/3)`. A man at the core dies and flies; a bull
  elephant at the core takes ~440 and rocks at 2 m/s. Corpses go first through
  `CBZ.ragdollBlast`; loose debris is kicked (`CBZ.debris.impulse`). R and power are the
  munition's (§9d). Hulls, parked or flying, are answered by the charge W: the blast's loading
  on the plate at the hull's distance (`munitionTable.blastOn`) through its own armour.
- **Debris is real, never cubes.** One system: `systems/debris.js` grit, shaped by what
  broke (stone, soil clod, flake, glass shard, torn plate, track shoe, road wheel, hatch lid),
  instanced per shape, capped per device and ring-recycled. Ground hits: `ground.js` digs
  the crater, scorches, sprays grain and dust, and throws clods of that ground in the crater
  wall's colour, all sized by the charge (`munitionTable.ejecta`: a 25 mm flicks grains, a
  Mk 84 throws half-metre clods; a burst in the open builds no rubble) (`clods`; crashfx's generic grit stands down via `CBZ.groundOwnsEjecta`). A
  tank round that misses into ground or a wall throws clods or broken stone
  (`fire.js missImpact(.., heavy)`). Hulls: `vehHitFx` (sparks, plate torn off in the hull's
  own paint, shoes and a road wheel when the track goes) and `vehKillFx` (a knockout sheds
  plate, shoes, wheels, hatches, some burning, the first few starting ground fires); the rig
  itself throws its real turret. Cover breaks into its own stuff (`dress.js breakUp`, trees
  `woods.js splinter`). Men throw nothing: blood and gore only.
- **Hulls.** `vehCrush` (vehicles.js): the face of a moving hull is a collision by momentum
  (the hull loses `J / M` of its speed: a Humvee into a bull stops, a tank into a man does
  not notice); a body the hull outweighs 12:1 that is down goes UNDER it (pushVehicle stands
  down) and the running gear goes over. A man it kills is handed to `city/carstrike.js`
  (`CBZ.ragdollStrike`, the hull's real profile drives his ragdoll), and `CBZ.cityCars` lists
  the moving hulls so a corpse in a tank's path is driven over. `hullForStrike(u)` gives a
  hull the names carstrike reads (`v` is the drive's own speed).
- **Fists.** `systems/bodymass.js` (shared with the city): a hide is a THRESHOLD the blow's
  force has to clear (`hide / 30` of a full punch), not a divisor with a floor. A man on a bull
  elephant is 0.009 (it was floored at 0.28); on a gorilla 0.41; on a man 1.0. Teeth, claws
  and tusks put the blow on a point (`meleeAbsorb(target, attacker)`).
- **Water.** On OPEN WATER a body that dies goes to `world/water_float.js`: a man floats awash
  and goes under in ~40 s, sharks sink, whales, orcas and dolphins float on their side, other
  fish float belly up, land animals float and slowly waterlog.

---

## 9d. Convoys: one column driver, one router (both games)

`src/systems/roadgraph.js` (`CBZ.roadGraph`) is the only road router in either game. It was
Gang City's motorcade router (`city/motorcade.js` §1-§2), lifted out whole and made
map-agnostic; the motorcade and the map arrows (`systems/navigation.js`, which had a second,
O(nodes x roads) graph of its own) both route on it now. It builds a graph from whatever road
records the map has (axis-aligned `{x, z, vertical, len, w}` or any-heading `{ax, az, bx, bz, w}`),
routes with the highway preferred, gives the right-hand lane, closes a road or bridge
(`close(G, x, z, r)`, `G.ver`), fillets the drive path with its speed profile, and where there
are no roads plans across open ground: an A* on the map's own `groundAt` that keeps off water,
walls and anything steeper than the column's worst climber.

`src/systems/convoy.js` (`CBZ.convoy`) drives military columns through a HOST (the world and
the vehicles; every member optional). Doctrine (FM 4-01.45): lead security vehicle, armour,
carriers with the protected gun trucks among the soft ones, rear security; 25-50 m intervals,
25 m in towns; the slowest vehicle's march speed; regroup when it stretches; every vehicle
steered and throttled through its own drive model (pure pursuit). Contact = fired on, or an
enemy inside 150 m: a near ambush is driven through, a far one is fought from the halt (face
the threat, gunners engage, sections out on the side away from the fire, remount when clear);
an IED is halted on, cordoned at 35 m and re-routed round; a destroyed road is re-routed round.
Contact is reported (`on("contact")`) and air support requested (`on("air")`: a listener that
returns true has answered). Out of contact and far from the lens (`battleLod.RULES.CONVOY_R`)
the column is markers advancing at road speed on its route; near, each vehicle drives on from
there. Every change of state is an order (`CBZ.convoy.order(cv, {kind})`).

- **NPC War**: `src/battle/convoyhost.js` is the host. `?ac=1`
  makes side A's vehicles a column once the field is up; riders the roster put
  on the benches walk to their carriers and get in (`men.js` keeps them on the field,
  `ai/think.js` / `step.js` walk their `cvTask`), `vehicles.js` takes the convoy's controls
  through `vehMove`, reports every hit, and puts dismounts on the lee side. At the objective
  every hull goes back to `thinkVehicle`. `__battle.convoy()` is the readout.
- **Gang City**: `city/army.js` compiles the sim into the city's war realm
  (`battle/core/realm.js`), `convoyhost.js` included. There it registers itself as the army's
  route driver (`CBZ.army.routeDriver`): `orderForce(force, { type: "route", route })` makes
  the force's vehicles a column on the city's roads (the realm's own hulls and `HOST`), its
  men on foot follow the order to the route's end, and the driver calls `api.done()` there.
- **Known gaps**: the AI's riflemen hold their fire on armour, so a far ambush of riflemen
  alone rarely opens fire on a column (an RPG team inside 200 m does); infantry put out at
  200 m on the dunes rarely get a shot. No war-room button for the order yet (the URL carries
  it).
## 9d. Munitions: one table, one resolver (shared with Gang City)

Every round, rocket, missile, bomb and drone warhead in every game is ONE row in
`src/weapons/munitiontable.js` (`CBZ.munitionTable`), and every impact is resolved by ONE
function, `src/systems/strike.js` (`CBZ.strike`). Nothing else may carry a copy of a
munition's numbers.

**The row** (real data, sources in the file): `name, cls` (ke heat hedp he bomb pen blast frag
sam aam torp), `cal` mm, `mass` kg, `fill` kg + `filler` (its RE) -> **W kg TNT-eq**, `ke` / `ce`
mm RHA, `jet` (m of concrete a shaped jet perforates), `conc` (m of reinforced concrete a
penetrating case goes through before its delay fuze), `fuze`, `guide`, `attack` (direct top dive
lob), `v` m/s, `range` m, `killR` m (published lethal radius), `look`, `shape`. A guidance kit
on a bomb is the bomb (`base: "mk84"`). `ALIAS` maps every other name a file uses for the
same warhead ("rpg", "jdam", "buster", "gbu31_jdam", "iron"...).

**Derived** (`fx(id)`): `W`, `R` (battle blast radius, lethal core 0.55 R = killR), `power`
(0.9 + 0.35 W^(1/3)), `pen` and `beh` for a direct hit, `craterR` (0.8 W^(1/3)), `visPower`
(the fireball's picture scale). `blastOn(W, d)` is the blast against a hull at distance d
(220 Z^-1.5 mm RHA-eq, Z = d / W^(1/3)): every hull, parked jet, boat and drone is answered by
it. `ejecta(W, surface)` sizes a ground burst's crater and clods.

**Unit weapon rows name their munitions**, never their numbers:
`{ id: "m256_120mm", kind: "cannon", mun: "m829a3", heMun: "m830a1", rof, range, ammo... }`.
`munitionTable.arm(w)` (called by vehicles.js at spawn) fills `w.pen, w.beh, w.speed, w.he =
{ pen, beh, blast, power, W, mun }, w.heSpeed, w.top, w.keCls`. A unit file that types
`he: { pen: ... }` is a second copy: delete it.

**The resolver.** `CBZ.studio.boom(pos, { mun, by, direct, struck, dirx, dirz, contact })` IS
`CBZ.strike(mun, pos, opts)`:
1. the fuze: a penetrating case into a building bursts inside, storeys down (it holes the slabs
   it went through);
2. the picture (crashfx, sized by the charge) and the sound;
3. people and hulls: the mode's blast verb (modecaps -> NPC War's `blastBodies`, handed `W`; a
   hull answers `blastOn` through its own armour; aircraft in the air are hulls too);
4. the built world, `strike.structure`: the wall is carved by the law (`fracture.blastAt` ->
   `buildings.js carveHole`), a roof burst opens the roof (`cityCarveShaft`), storeys inside
   the law's gut radius are blown out (`collapse.gut`), and a building whose banked damage
   passes its capacity (12 + 7 storeys + plan/26) or that a charge guts across its whole plan
   comes down (`collapse.play`: its own shell falls as pieces of itself; the building, its
   colliders and its floors are pulled at the swap). Ruins burn. In the city, the city's own
   ledger (`blastBuildings` -> `structural.js`) does this with the same law. A burst in the open
   touches no building and piles no rubble;
5. the parked hardware, `strike.hardware`: a collider whose ref is a group with
   `userData.hwKind` / `milKind` (island_military.js stands: plane, heli, tank, ground,
   patriot, mlrs, drone) takes `blastOn` against its skin; past its hit points it is a wreck
   (charred, sat down, burning, shedding plate). Gang City's bus (`CBZ.detonate`) calls the
   same half;
6. observers, `CBZ.strike.on(fn)`: `arenas/ground.js` digs the crater and throws the ground's
   own clods at the charge's size.

**Flown rounds are swept.** `CBZ.strike.sweep(ax,ay,az, bx,by,bz)` is the first thing a
round's path for this step meets: every collider at its OWN height (a band-less one is as
tall as its record), the roofs and floors (platforms) a falling store comes down through, and
the ground sampled under the segment and refined. `fire.js stepRockets` sweeps every HE round,
rocket and bomb, then the bodies on the segment (`rocketBody`: a hull's box, a man's column);
a direct hit on a hull is first its own penetration (`imp.threat`), then the burst. Guided
missiles (`stepVehShots`) sweep their path too. A direct-fire HE round is laid on the
target's centre (`vehHEAim`), not on the ground under it.

**Gang City.** `index.html` loads the table before `systems/breach.js` (whose `CHARGES` are
now the table's) and `systems/strike.js` after the collapse engine. `CBZ.detonate(x, y, z,
kind)` accepts any table id (a row is made on first use, priced by the table); in city mode
`CBZ.strike` hands off to it. `systems/ordnance.js` kinds name their munition (`iron` = Mk 82,
`heavy` = Mk 84, `rocket` = M31A1) and size their blast from its W; `city/arsenal_data.js`
payloads name theirs.

**Drone warheads** for the drone builder: `switchblade300`, `switchblade600`, `fpv_pg7vl`,
`fpv_og7v`, `fpv_tm62`, `drop_vog17`, `drop_rkg3`, `lancet3`, `shahed136`. A drone's weapon
row names one (`mun`), and its terminal dive lands it through `studio.boom({ mun })`.
**Naval** rows for the boats: `mk45_he`, `oto76_he`, `mk295`, `mk149`, `rgm84`, `nsm`, `sm2`,
`essm`, `rim116`, `mk48`, `mk54`. Also `javelin`, `m795` / `m982`, mortars, `tomahawk`,
`gbu28`, `gbu57`.


---

## 10. Checks: node only, no browser

**These are instruments, not gates** (owner, 2026-11-10: "stop with the gates... run ultra fast,
ultra custom, ultra slim tests for very specific things if you need to"). Do not run this list
before a commit or a push, and do not report pass counts. Reach for ONE of them, or a ten-second
script of your own, when you need a specific number about the thing you just changed.

```
node tools/npcwar-check.mjs        <1 s. Every page file parses; no top-level name in two battle
                                   files; every unit file registers exactly its id and has its
                                   manifest row; every manifest row has its file.
node tools/npcwar-headless.mjs     the page's own sim in node: war room, hold, the
                                   rifle, snow/fields, calibration, held v met, vehicles, sides +
                                   series + URL.   node tools/npcwar-headless.mjs 3  runs one.
node tools/units-kit-check.mjs     the animal kit: planted feet never slide; the dog bit for bit.
node tools/combatkit-check.mjs     soldier kit fit (every body, every loadout, every carry) + armour rules.
node tools/npcwar-duel-check.mjs    1 v 1 by range, N seeded duels (§9); --ladder: training alone; --check: the gate
node tools/npcwar-squad-check.mjs   squads, platoons, companies (§9)
node tools/npcwar-infantry-bench.mjs the core alone at 1k / 10k / 100k / 1M a side (§9)
node tools/npcwar-scale-bench.mjs  the page around the core: 1k / 10k / 100k a side
node tools/army-headless.mjs      Gang City's army: the core on the city host over stub terrain (§8).
node tools/front-sim.mjs           the city's wars (polwar + frontline) over a stub army.
node tools/npcwar-ai-metrics.mjs   the soldiers' dumb-behaviour numbers (§9b); --old = ?tac=old.
node tools/ballistics-check.mjs    the weapon table, and flight / penetration / wounds vs published figures.
node tools/npcwar-arena.mjs        BALANCE: a matchup over N seeds in parallel workers (real bestiary,
                                   creature_combat, ape_combat, bodymass): win %, time, casualties, who
                                   dealt what (shots by gun, bites by move, fists, blasts), wound zones,
                                   morale. Bands in data/npcwar/expectations.json; findings in
                                   docs/npcwar/BALANCE.md.  --only tiger   --a lion --b men --n 1v10 --gap 12
node tools/npcwar-balance-check.mjs the fast subset; FAILS when a win rate's whole 95% interval is
                                   outside its real-world band. Testbus node check.
node tools/npcwar-physics-check.mjs mass, momentum, knocks, flight, blasts, hulls, fists v hide (9c).
```

`tools/npcwar-headless.mjs` lifts the page's `src/battle` / `src/units` script tags out of
`games/battle.html` and runs each one as its own script in one vm context, as the browser does.
Unit files a roster asks for (and their `needs`) run for real.

Ship hygiene: bump the `?v=` of every page script you touch (unit files ride `unitkit.js`'s key),
then `node tools/build-disaster-page.mjs` must print "wrote disaster.html".

---

## 11. Rules for the fifty

1. **Own your file.** An animal agent edits `src/units/species/<id>.js`. A vehicle agent edits
   `src/units/vehicles/<id>.js`. A kit change (`src/units/kit/*`) is shared: keep it backward
   compatible and say so in your report.
2. **Search before you build.** The kit, the bestiary, `creature_combat`, `ape_combat`, the
   wildlife rig, `combat_iq`, `CBZ.human`, `crowdstore`/`crowdgpu`, `mil_air` (the airframe loft
   kit) and `flags.js` already exist. Don't stand up a second one.
3. **No made-up names, no red/blue on screen.** Labels come from the manifest. Text never uses
   em dashes or middle dots.
4. **Speed never costs looks.** Perf means instancing, culling, tiers and sleeping, never a
   visibly worse model.
5. **The core stays page-free.** Nothing under `src/battle/core/` or `src/units/` may touch the
   DOM or battle.html globals. That is what lets Gang City host the same war.
