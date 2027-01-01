/* ============================================================
   systems/impactbus.js — THE ORDNANCE BUS.

   OWNER DOCTRINE (CLAUDE.md, THE BLOCK LAW): "every feature I came up with
   was built as an add-on with all new code when really it just needed to
   reuse other shit and draw some new shit and animate it."

   This file is the answer for the IMPACT & DESTRUCTION domain. Before it,
   every ordnance site in the game hand-wrote the SAME four-to-six calls in a
   slightly different order with slightly different numbers:

     city/aircraft.js wreckImpact:   cityExplosion + cityDamageBuilding
                                     + cityShatter + cityCrashSmoke
     city/buildings.js blastBuildings: cityScorch + cityChunk
                                     + cityDamageBuilding + fracture.blastAt
     city/demolition.js destroy:     cityScorch + cityChunk x3 + sfx
     city/playeraircraft.js:         cityDamageBuilding x3
     city/vehicles.js / police.js / airtraffic.js: cityDamageBuilding

   Adding a bomb meant writing that fan-out a seventh time. So the fan-out
   moves HERE, once, and every warhead becomes a ROW IN A TABLE:

       CBZ.detonate(x, y, z, "jdam", { by: player });

   NEW ORDNANCE IS A TABLE ROW, NOT A FILE. That is the whole point. The nuke,
   the B2's bomb stick, the JDAM and a 747 into a tower are all rows below;
   they differ in numbers and in which FX composer they name, not in code.

   ------------------------------------------------------------------
   THE KINETIC LAW (the second thing this file owns — see the block above the
   crash rows for the derivation). A table row is a CONSTANT, and a constant
   cannot tell an airliner clipping a roof at taxi speed from the same airliner
   driven into a tower at 240 m/s. That is not a tuning problem — no value of
   the row fixes it, because raising it to make the dive catastrophic makes the
   bump catastrophic too. So mass and speed are first-class:

       CBZ.detonate(x, y, z, "crashAirliner", { mass, speed, frontal, dirx, dirz });

   E = 1/2 m v^2 against the row's declared `refE`, then TWO exponents:
   (E/refE)^(1/3) sizes the FX (Hopkinson-Cranz — blast radius goes as the cube
   root of yield) and (E/refE)^(2/3) sizes the damage (the wrecked footprint is
   that radius squared). `frontal` is the projectile's width in metres, which
   city/structural.js turns into a SEVER — the fraction of the struck floor's
   load-bearing cross-section that is simply gone. Geometry no energy number
   can express, and the thing that makes a wing different from a warhead.

   Rows with `refE: 0` — every chemical warhead — ignore mass and speed
   entirely, and a caller that passes neither gets exactly the numbers it got
   before this existed. Degrade-safe by construction.
   ------------------------------------------------------------------

   ------------------------------------------------------------------
   THE FIVE-POINT BLOCK LAW COMPLIANCE (CLAUDE.md):
   1. ONE-LINE ADOPTION. `CBZ.detonate(x,y,z,kind,opts)` replaces the caller's
      whole fan-out. No schema to declare, no type to register, no lifecycle.
   2. DEGRADE-SAFE. Every consumer adopts as
        `CBZ.detonate ? CBZ.detonate(...) : <the old inline calls>`
      and every sub-call in here is feature-detected, so a partial load can
      never throw into a caller.
   3. >=3 REAL CONSUMERS MIGRATED IN THE SAME CHANGE — city/demolition.js
      (structural HP), city/fracture.js (facade wound escalation),
      city/explosives.js (C4), plus the new ordnance in city/ordnance.js and
      the aircraft-impact case. `cityDamageBuilding` is additionally WRAPPED
      below, which migrates its eight external call sites for free without
      editing files this domain does not own.
   4. NAMED IN CLAUDE.md — see the report; the owner must paste the block.
   5. RATCHET COUNTER — `CBZ.impactAudit()` at the bottom of this file counts
      the structural-damage accumulators that are still INDEPENDENT of the
      shared ledger. It may only ever go DOWN. Pin it in the math gate.
   ------------------------------------------------------------------

   WHAT THIS FILE DOES *NOT* DO: it draws nothing. Every visual routes into
   the systems that already exist and are already pooled/capped —
   crashfx.js's cityExplosion / cityAirstrikeExplosion / cityChunk /
   cityDustKick / cityScorch, buildings.js's cityDamageBuilding / cityShatter,
   fracture.js's blastAt. The one genuinely new draw is the nuke composer,
   which lives in city/nukefx.js and registers itself HERE by name. Adding a
   spectacle is `CBZ.impact.fx("nuke", fn)`.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  if (CBZ.impact) return;                     // idempotent (family guard idiom)

  CBZ.CONFIG = CBZ.CONFIG || {};
  // (The IMPACT_BUS / IMPACT_STRUCTURAL / IMPACT_SHOCKWAVE / IMPACT_CAR_BLAST /
  // ORDNANCE_BUS_ALL revert switches are gone: their off-paths were dead
  // weight. Callers that still read ORDNANCE_BUS_ALL see `undefined`, which is
  // `!== false`, i.e. the bus. Git is the undo.)

  const I = (CBZ.impact = {});
  /* WHERE A DETONATION'S FRAME WENT. Each stage of CBZ.detonate adds its
     milliseconds here: calls, total and the worst single one, per stage. Read
     CBZ.impact.stageMs after a bombing run to see which stage held the frame;
     CBZ.impact.stageReset() zeroes it.

     THE COMPOSER IS SPLIT. `composer` is the whole blast chain (the picture,
     the props, the people, the glass and walls, the crater, the cars), and
     that one number was 33 ms a blast on the phone profile. Its direct parts
     are the `fx.*` stages (and `carSweep`), timed where they run:
       fx.visual     the fireball, flash, sparks, clods (crashfx blastVisual)
       fx.aftermath  scorch, grit, fires, the column (crashfx blastAftermath)
       fx.props      street furniture breaking (props.js cityPropsBlast)
       fx.damage     crowds, army, bodies, people (crashfx applyBlastDamage);
                     its own parts are dmg.crowds / dmg.army / dmg.ragdoll /
                     dmg.wake (far records made whole) / dmg.kills / dmg.pieces
       fx.event      the world-state ledger and its listeners
       fx.buildings  glass, a declared target, the wall (buildings.js
                     blastBuildings); its parts are bld.glass / bld.target /
                     bld.wall / bld.ledger
       fx.crater     the hole in the ground (systems/craters.js); the shaft's
                     parts are shaft.survey / shaft.build / shaft.clear /
                     shaft.mask
       carSweep      the cars in reach, billed
     `composer.rest` is what is left of the composer when those are taken
     out: every wrapper on the chain that has no timer of its own. So one
     probe run names what still costs. Work a blast hands to later frames is
     `later.*` (the queue below) and `glass.drain` (buildings.js).
     (A clock read a stage; nothing else.) */
  const stageMs = {};
  I.stageMs = stageMs;
  I.stageReset = function () { for (const k in stageMs) delete stageMs[k]; };
  let kidMs = 0, compDepth = 0;          // the composer's timed parts, summed while one runs
  function stageAdd(name, ms) {
    const e = stageMs[name] || (stageMs[name] = { n: 0, ms: 0, max: 0 });
    e.n++; e.ms = +(e.ms + ms).toFixed(2); if (ms > e.max) e.max = +ms.toFixed(1);
  }
  function stage(name, t0) {
    const ms = performance.now() - t0;
    stageAdd(name, ms);
    if (compDepth > 0 && (name === "carSweep" || (name.charCodeAt(0) === 102 && name.charCodeAt(1) === 120 && name.charCodeAt(2) === 46))) kidMs += ms;   // "fx."
    return ms;
  }
  I.stage = stage;                       // (crashfx, buildings, props, craters, the shaft, the aircraft strike and the collapse engine add theirs)

  // Re-entrancy depths (not booleans — blasts nest, and a boolean would be
  // cleared by the inner one). See the BLAST SCOPE block further down for the
  // full rationale; in short they are what stop the same warhead being counted
  // by two different legacy hooks.
  //   blastDepth — inside CBZ.cityExplosion / cityAirstrikeExplosion
  //   busDepth   — inside a CBZ.detonate FX composer
  let blastDepth = 0, busDepth = 0;
  // Frame counter + the frame a blast last ran on. A blast's cosmetic partner
  // calls are not always INSIDE the blast call — city/aircraft.js's
  // wreckImpact fires cityExplosion and THEN, sequentially, cityDamageBuilding,
  // by which point the depth is already back to zero. Both are the same event
  // in the same frame, so the suppression window is "this frame", not "this
  // call stack". A standalone cityDamageBuilding in a frame with no blast at
  // all (a car ramming a storefront) still counts, which is the case the
  // bridge exists for.
  let frameNo = 0, lastBlastFrame = -1;
  I.inBlast = function () { return blastDepth > 0 || lastBlastFrame === frameNo; };
  I.inBusBlast = function () { return busDepth > 0; };

  /* ============================================================
     THE ORDNANCE TABLE
     ------------------------------------------------------------
     Every field is optional; the DEFAULTS row below fills the gaps, so a new
     warhead can genuinely be `{ power: 4, radius: 22 }` and still get the
     whole fan-out. Fields:

       power     blast strength. Feeds cityExplosion's own `power` (which
                 already scales its FX, its ped lethality and its structural
                 coupling), so the numbers here are in the SAME units every
                 existing caller already tuned against: grenade ~1, RPG ~1.9,
                 airstrike ~3.
       radius    NEAR-FIELD metres. **TRAP: the legacy blast API multiplies
                 radius BY power internally** (crashfx.js: `R = radius*power`),
                 and we pass both straight through so migrated callers keep
                 their exact old numbers. So the effective near-field radius of
                 a row is `radius * power`, NOT `radius` — "rpg" is now
                 13*1.9 = 24.7m, matching the shared rocket path.
                 For anything carrying a `wave`, keep `radius` SMALL: it is only
                 the fireball, and it is also where the wave starts. The reach
                 of a nuke is `wave.maxR`, not this. Setting a nuke's radius to
                 its real blast reach would make the legacy path instantly kill
                 everything out to radius*power and there would be nothing left
                 for the wave to roll over — the whole point of the wave is that
                 you SEE it coming.
       fx        which composer draws it: "blast" (cityExplosion),
                 "heavy" (cityAirstrikeExplosion), or any name registered via
                 I.fx(name, fn) — that is how city/nukefx.js plugs the nuke in
                 without this file knowing anything about it.
       struct    structural-damage multiplier into city/structural.js. 0 = a
                 warhead that hurts people but not the city (flashbang, the
                 heli ember). 1 = ordinary ordnance. 6+ = building-killer.
       pen       PENETRATION energy. >0 means the warhead does not stop at the
                 facade: it drives a hole INTO the structure and deposits its
                 damage at depth (city/aircraftimpact.js and the JDAM use
                 this). 0 = surface burst.
       fire      ignition strength 0..1 fed to the structural ledger's fire
                 stage. Fuel-carrying ordnance (aircraft, incendiary) is high;
                 a shaped charge is ~0.
       carRadius optional FINAL vehicle-to-vehicle reach in metres. This is
                 deliberately not multiplied by `power`; use it when the
                 visible fireball is wider than the physically credible chain
                 reaction between vehicle fuel systems.
       wave      { speed, maxR } => the blast arrives as a PROPAGATING RING at
                 `speed` m/s out to `maxR` metres, instead of instantly. Only
                 the big stuff wants this; a grenade should not make you wait.
       shake     camera-shake amplitude override (else derived from power).
       quake     seconds of LOW rumble after the shake (nuke/collapse class).
       sfx       sound name. Defaults to the composer's own.
       flashbang if true, the full-screen flash fires regardless of distance
                 (the nuke's whiteout, which must read from across the map).
       refE      REFERENCE KINETIC ENERGY, joules. See THE KINETIC LAW below.
                 0 (the default) means this warhead's damage comes from its
                 chemistry, not its motion, so `opts.mass`/`opts.speed` are
                 ignored and the row behaves exactly as it always did.
       kmin,kmax clamp band for the kinetic multiplier (defaults 0.25 / 6).

     WHY THE ROWS ARE THE NUMBERS THEY ARE: the conventional rows below were
     read off the existing call sites so migration is behaviour-preserving —
     "rpg" is fpsmode's rocket, "crashSmall"/"crashJet" are aircraft.js's
     wreckImpact (power 1.5 street / 1.9 building), "airstrike" is
     cityAirstrikeExplosion's own default. The NEW rows (jdam..nuke) are the
     only invented numbers in the file.
     ============================================================ */
  const DEFAULTS = {
    power: 1, radius: 6, carRadius: 0, fx: "blast", struct: 1, pen: 0, fire: 0,
    wave: null, shake: null, quake: 0, sfx: null, flashbang: false,
    // debris/dust multiplier — the one knob a quality tier scales.
    debris: 1,
    // THE CHARGE (see I.define): kg TNT-equivalent; 0 = not chemistry.
    charge: 0, shaped: null, jetPen: null,
    // THE KINETIC LAW (see the block below the table). 0 = chemistry-driven.
    refE: 0, kmin: 0.25, kmax: 6,
  };

  const TABLE = Object.create(null);

  /* THE CHARGE. Every row that is chemistry carries `charge`, kg of
     TNT-equivalent — the ONE number systems/breach.js's law turns into the
     hole in the wall, the windows, the gutted storey, the severed frame and
     the crater. A row that does not state one inherits the law's reference
     table by id (CBZ.blastLaw.CHARGES), so a row another file defines —
     strategic.js's "buster" — is priced the same way. `shaped`/`jetPen`: a
     shaped-charge jet that perforates `jetPen` m of concrete. Rows with no
     charge (the nuke's field, the kinetic crash rows, weather) keep their own
     structural path. */
  I.define = function (id, spec) {
    const row = Object.assign({}, DEFAULTS, spec || {});
    row.id = id;
    const ref = CBZ.blastLaw && CBZ.blastLaw.CHARGES[id];
    if (!(row.charge > 0) && ref) {
      row.charge = ref.W;
      if (row.shaped == null) row.shaped = !!ref.shaped;
      if (row.jetPen == null) row.jetPen = ref.jetPen || 0;
    }
    TABLE[id] = row;
    return row;
  };
  /* EVERY MUNITION IS A ROW. A kind this table has not been told about but
     weapons/munitiontable.js knows ("gbu57", "m795", "javelin", a drone's
     "fpv_pg7vl") becomes a row on first use, with the numbers the battle
     uses for it: power 0.9 + 0.35 W^(1/3), a near field of radius x power =
     the munition's blast radius, its charge, its jet, a penetrating case's
     concrete as `pen`. One table, every game, no second copy. */
  function tableRow(kind) {
    const MT = CBZ.munitionTable;
    const f = MT && MT.fx(kind);
    if (!f || !(f.W > 0) || f.cls === "nuke") return null;
    if (TABLE[f.id]) { TABLE[kind] = TABLE[f.id]; return TABLE[f.id]; }
    const vis = Math.max(0.5, f.visPower);
    const row = I.define(f.id, {
      power: vis, radius: f.R / vis, struct: 6, charge: f.W, shaped: f.shaped, jetPen: f.shaped ? f.jet : 0,
      pen: f.conc > 0 ? Math.round(f.conc * 3) : f.shaped ? 2 : 1, fire: f.W >= 20 ? 0.3 : 0.1,
      fx: f.W >= 50 ? "heavy" : "blast", quake: f.W >= 80 ? Math.min(4, 0.4 * Math.cbrt(f.W)) : 0,
    });
    if (kind !== f.id) TABLE[kind] = row;
    return row;
  }
  I.row = function (id) { return TABLE[id] || tableRow(id) || null; };
  I.list = function () { return Object.keys(TABLE); };

  /* ---- conventional ordnance (migrated from existing call sites) ----------

     THESE SIX ROWS WERE DEFINED AND NEVER CALLED. They sat here for the whole
     life of this file while fpsmode's rocket, combat's grenade, the tank
     fallback, the aircraft missile pool, playeraircraft's fallback and
     vehicles.js's cook-off each hand-rolled power/radius straight into
     cityExplosion. Wiring the callers up (see the ORDNANCE_BUS_ALL flag)
     exposed that the rows had DRIFTED from the live numbers, every one of them
     downward — adopting them as written would have SHRUNK six explosions:

       row  →  live caller                            was      now
       rpg      fpsmode/weapon-data 1.9 x r13         8        13
       tank     militaryvehicles fallback 2.2 x r10   9        10
       missile  aircraft.js detonate() 3.0 x r16      2.6/11   3.0/16
       airstrike same call (5-star strike IS the      3.0/12   3.0/16
                 missile pool's detonate)
       carcook  vehicles.js explodeCar 1.15 x r6.5    0.9/5    1.15/6.5
       grenade  combat.js GREN 1.0 x r5.5             6        6 (kept — the
                 row was already the larger of the two)

     THE RULE THAT SETTLED EACH ONE: where the row and the live caller
     disagreed, THE LIVE CALLER WON. A migration that quietly makes the RPG's
     fireball 15 m instead of 25 m is not a migration, it is a nerf wearing a
     refactor's coat.

     WHAT A ROW DOES TO BUILDINGS IS ITS CHARGE, not its `struct`. Every row
     below that is chemistry carries `charge` (kg TNT-eq, from
     CBZ.blastLaw.CHARGES by id), and systems/breach.js's law prices the hole,
     the glass, the gut, the sever and the ledger deposit from it. `struct` is
     read only by rows with no charge (kinetic crashes, weather) and by the
     heavy-facade gate; on a charged row it is inert.
     ------------------------------------------------------------------------ */
  I.define("grenade",   { power: 1.0, radius: 6,  struct: 6,   fire: 0.05 });
  I.define("proximity", { power: 1.0, radius: 6, struct: 6, fire: 0.05, charge: TABLE.grenade.charge });
  I.define("c4",        { power: 1.4, radius: 7,  struct: 1.6, fire: 0.10 });
  I.define("rpg",       { power: 1.9, radius: 13, struct: 6,   fire: 0.12 });
  I.define("tank",      { power: 2.2, radius: 10, struct: 6,   pen: 3,  fire: 0.05 });
  I.define("missile",   { power: 3.0, radius: 16, struct: 6,   pen: 5,  fire: 0.15, fx: "heavy" });
  /* NAMED MUNITIONS. The charge column is the whole point: every building
     effect below is derived from it by the law (systems/breach.js), so these
     rows only have to say how big the FIREBALL is. Look/FX numbers sit on the
     same cube-root curve the conventional rows already follow. */
  I.define("tankHeat",  { power: 2.0, radius: 10, struct: 6,   pen: 3,  fire: 0.05 });
  I.define("hellfire",  { power: 2.6, radius: 12, struct: 6,   pen: 4,  fire: 0.15, fx: "heavy" });
  I.define("rocket227", { power: 3.0, radius: 16, struct: 6,   pen: 2,  fire: 0.25, fx: "heavy", quake: 1.0 });
  I.define("mk82",      { power: 3.0, radius: 16, struct: 6,   pen: 3,  fire: 0.30, fx: "heavy", quake: 1.0 });
  I.define("mk84",      { power: 2.4, radius: 20, struct: 6,   pen: 6,  fire: 0.30, fx: "heavy", quake: 1.2 });
  // the missile pool's munition types (city/aircraft.js MUNITION_BY_SITE), so a
  // round can name its own row: detonate(.., m.type) prices its real warhead
  I.define("atgm",      { power: 2.6, radius: 12, struct: 6,   pen: 4,  fire: 0.15, fx: "heavy" });
  I.define("shell",     { power: 2.0, radius: 10, struct: 6,   pen: 3,  fire: 0.05 });
  I.define("hydra",     { power: 1.6, radius: 10, struct: 6,   pen: 1,  fire: 0.10 });
  I.define("aam",       { power: 2.2, radius: 11, struct: 6,   pen: 1,  fire: 0.10 });
  I.define("patriot",   { power: 2.8, radius: 14, struct: 6,   pen: 1,  fire: 0.20, fx: "heavy" });
  I.define("airstrike", { power: 3.0, radius: 16, struct: 6,   fire: 0.20, fx: "heavy" });
  /* THE CAR COOK-OFF IS THE ONE CHEMICAL ROW THAT KNOWS ITS OWN SIZE.
     Every car in the game detonated with the identical 1.15 / 6.5 — a hatchback
     and a box van made the same fireball, which is the single loudest tell that
     the "explosion" was a constant and not an event. A cook-off is a FUEL
     event, and fuel load scales with the vehicle, so this row declares a
     reference energy and city/vehicles.js hands it the burning car's own mass
     factor. THE KINETIC LAW then does the rest for free and in the right
     proportions: the fireball rides the cube root (a 1.43x van is a 1.13x
     fireball, not a 1.43x one) and the damage the 2/3 power (1.27x). Nothing
     else in the file had to be told, and a hatchback still prices at exactly
     the numbers explodeCar always used.
     refE 8.4e6 J = 2 kg TNT-equivalent, the customary figure for a passenger
     car's tank deflagration — an order below the tank's chemical content
     because most of a car fire BURNS rather than detonating, which is also why
     this row's `fire` is its biggest field. kmin/kmax are deliberately tight:
     the whole spread from a coupe to an armoured van is under 2x, and a bad
     mass field must never be able to turn a saloon into a MOAB. */
  /* `fire: 0.24` IS ONE HUNDREDTH UNDER city/structural.js's FIRE_IGNITE_MIN
     (0.25), AND THAT IS DELIBERATE. `fire` does two jobs: it is the chance a
     blast lights a NEIGHBOURING CAR (systems/impactbus's vehicle coupling —
     the highest of any conventional row here, because a cook-off is the fuel
     event), and it is the term that lights a BUILDING FLOOR. The legacy path
     this row replaces passed `fire: 0`, so buildings have never caught from a
     car, and cars now cook off in CHAINS — one flipped character would have
     shipped "a parking-lot cascade can burn a block down" as a side effect of
     a migration. Raise it to 0.25 to turn that on deliberately, with the
     structural-fire arc in front of you. */
  I.define("carcook",   { power: 1.15, radius: 6.5, carRadius: 5, struct: 6, fire: 0.24,
                          refE: 8.4e6, kmin: 0.6, kmax: 1.9 });
  // cosmetic only — the helicopter ember. struct 0 so it can never wound a
  // facade (this is the `noDamage` case the legacy code special-cased inline).
  I.define("ember",     { power: 0.2, radius: 1.5, struct: 0, fire: 0 });

  /* ============================================================
     THE KINETIC LAW — mass x speed is ordnance.

     THE BUG THIS FIXES: before this block, a warhead's damage was a CONSTANT
     read off its table row. An airliner clipping a roof at taxi speed and an
     airliner driven into a tower at 240 m/s delivered the SAME number, because
     the table had no way to say "this one was going six times as fast". So the
     single most-wanted feature in the game — a plane into a skyscraper — could
     not be distinguished from a bird strike, and no amount of retuning the row
     could fix it: raising the row to make the dive catastrophic made the taxi
     bump catastrophic too.

     THE MODEL. E = 1/2 m v^2, in joules, compared against the row's declared
     REFERENCE energy `refE`. Two DIFFERENT exponents come out of it, and the
     asymmetry is the whole point:

       kPow = (E/refE)^(1/3)   -> FX size, blast radius, shake.
              Hopkinson-Cranz: for a given overpressure, blast RADIUS scales as
              the cube root of yield (R = R1 * Y^(1/3)). Our `power` multiplies
              `radius` inside the legacy blast path, so power IS a radius-like
              quantity and the cube root is its honest exponent. It is also what
              keeps the spectacle sane: 6x the energy is 1.8x the fireball, not
              6x, which is exactly the compression real explosions have.

       kStr = (E/refE)^(2/3)   -> damage into the structural ledger.
              The FOOTPRINT the blast wrecks is that radius squared, so damage
              (an area-like quantity) goes as the 2/3 power. 6.4x the energy is
              3.4x the structural damage.

     REAL NUMBERS this is calibrated against (kinetic energy only, before the
     fuel burns — the fuel is `fire`, a separate axis):
       car, 1500 kg @ 30 m/s          6.8e5 J       (0.16 kg TNT)
       Cessna, 1.1 t @ 34 m/s         6.4e5 J
       fighter, 24 t @ 250 m/s        7.5e8 J       (0.18 t TNT)
       767-class, 73 t @ 240 m/s      2.1e9 J       (0.50 t TNT)
       ...and the 20 kt device three rows down                8.4e13 J
     An airliner's KINETIC energy is about half a tonne of TNT — genuinely
     large, but four orders below its own FUEL load, which is precisely why the
     real sequence is "the impact does not fell the tower, the fire does". Our
     ledger reproduces that arc for free once the numbers are real: the strike
     severs the floor, `fire` burns the load path down over the next ~40 s, and
     city/structural.js's load-path check fells it. Get the energy wrong and
     that whole arc collapses into either a firecracker or an instant deletion.

     DEGRADE-SAFE (BLOCK LAW rule 2): a caller that passes no mass/speed gets
     multiplier 1.0 and byte-identical behaviour to before this block existed.
     A row with refE 0 (every chemical warhead) ignores mass/speed entirely.

     ADOPTION IS ONE PROPERTY: `CBZ.detonate(x,y,z,"crashAirliner", {mass, speed})`.
     ============================================================ */

  // ---- aircraft impacts --------------------------------------------------
  // A crash is a CONTAINED fuel fireball, NOT an airstrike (aircraft.js's
  // comment, preserved). What makes a plane strike catastrophic is not its
  // blast power — it is `pen` (it goes INSIDE), `fire` (jet fuel), and now
  // KINETIC ENERGY, which is exactly what the old numbers could not express.
  //
  // refE below is each class's NOMINAL impact energy, derived from the same
  // bounding-box mass model city/aircraftimpact.js authored (density x span x
  // length x height) at that class's nominal approach speed. That file used to
  // keep this arithmetic private and hand the bus a pre-chewed `scale`; the
  // reference now lives HERE, next to the row it calibrates, so a bomb dropped
  // from altitude, a meteor and a hijacked 767 all price their motion on one
  // scale instead of three.
  //   small    1109 kg @ 34 m/s
  //   jet     23725 kg @ 95 m/s
  //   airliner 72624 kg @ 95 m/s
  I.define("crashSmall",   { power: 1.5, radius: 7,  struct: 1.6, pen: 4,  fire: 0.55,
                             refE: 6.41e5,  kmax: 4 });
  I.define("crashJet",     { power: 1.9, radius: 9,  struct: 3.2, pen: 12, fire: 0.75, fx: "heavy",
                             refE: 1.071e8, kmax: 5 });
  I.define("crashAirliner",{ power: 2.6, radius: 14, struct: 9.0, pen: 26, fire: 1.00, fx: "heavy",
                             quake: 2.5, wave: { speed: 90, maxR: 70 },
                             refE: 3.277e8, kmax: 7 });

  // ---- NEW: real bombs ---------------------------------------------------
  // The RPG is the visual/gameplay baseline: 1.9*13 = 24.7 m. The B-2's
  // unguided weapon is explicitly a 2,000 lb Mk-84, while a JDAM is a guidance
  // kit around that same Mk-84/BLU-117 class warhead. Guidance changes where
  // the energy lands, not how much explosive exists, so their open-air blast
  // footprints now agree: 48 m and 51.2 m, roughly twice the RPG radius
  // (four times its area). The JDAM keeps its much greater penetration and
  // structural deposit; that is what accuracy/delay fuzing buys it.
  I.define("bomb",   { power: 2.4, radius: 20, struct: 4.0, pen: 6,  fire: 0.30, fx: "heavy" });
  I.define("jdam",   { power: 3.2, radius: 16, struct: 7.0, pen: 18, fire: 0.35, fx: "heavy",
                       quake: 1.2 });
  // The 18,700 lb H6 MOAB carries about twenty Mk-84 explosive fills. Cube-root
  // blast scaling makes its comparable-pressure radius about 2.7x larger, not
  // the old 1.25x. Its 120 m near field and 320 m pressure reach preserve that
  // relationship without pretending a conventional weapon is nuclear.
  // fx "moab" is city/nukefx.js's composer. Naming it here rather than leaving
  // "heavy" for that file to re-point is the preferred end state: the table is
  // the single declaration, and if nukefx never loads the lookup simply falls
  // through to COMPOSERS.heavy — which is the degrade path by construction.
  I.define("moab",   { power: 4.6, radius: 26, struct: 16,  pen: 10, fire: 0.60, fx: "moab",
                       quake: 4, wave: { speed: 140, maxR: 320 }, flashbang: true });

  // ---- NEW: the nuke -----------------------------------------------------
  // The biggest spectacle in the game. Its FX composer is city/nukefx.js,
  // registered by name; if that file is absent the row degrades to the heavy
  // composer and still works (rule 2). Gameplay consequences are compiled
  // once into the analytic field below, rather than discovered by a polling
  // ring or multiplied by the visual particle count.
  // `struct` is CALIBRATED AGAINST LEDGER CAPACITY, not picked for drama.
  // city/structural.js sizes a building at `12 + storeys*7 + (w*d)/26` — about
  // 23 for a corner shop, 55 for a fat 4-storey block, ~110 for an 11-storey.
  // struct*power = 495 at ground zero, so the core is unambiguously levelled;
  // the wave's squared falloff (see sweepRing) then gives the gradient the
  // spectacle actually needs — a flattened core, a ring of burning wrecks, and
  // a scorched-but-standing outer edge — instead of one uniform "everything
  // dies" radius. A struct in the hundreds would flatten the entire map out to
  // maxR and leave nothing to look at.
  // radius*power = 126m maximum visible fireball radius, matching the published
  // 50*W^(1/3) m relation at roughly a 16 kt event. The pressure front reaches
  // the researched 1 psi contour at 3,276 m on the analytic arrival curve. If
  // city/nukefx.js is absent this degrades to the "heavy" composer at that same
  // 126m — a very large airstrike plus a white flash, the right shape of wrong.
  I.define("nuke", {
    power: 9, radius: 14, struct: 55, pen: 0, fire: 1, fx: "nuke",
    quake: 14, flashbang: true, sfx: "explosion",
    /* THERMAL, RE-DERIVED AGAINST THE NEW maxR. The 1.25 this used to carry
       was a multiple of the OLD 900 m reach, and 900 m was the collapse
       radius wearing the name "reach" — so the multiplier read "ignition
       outranges destruction", which is true. maxR now means the 1 psi
       contour, so the same physical statement needs a different number:

         thermal ignition (light fuels catching, the firestorm boundary)
           Hiroshima's firestorm covered 11.4 km^2 => radius 1.9 km, and the
           spontaneous-ignition range for a 15 kt burst is ~2.0 km. Ours is
           2,016 m — the 2 psi contour, which is a coincidence of this yield
           and not a law.
         5 psi collapse contour                        1,109 m
         1 psi glass contour (= maxR)                  3,276 m

       => thermal = 2016 / 3276 = 0.615.
       The ordering the audit actually cares about is unchanged and is now
       stated in the right units: collapse 1,109 < ignition 2,016 < glass
       3,276. Ignition still outranges destruction by 1.82x; it just no
       longer outranges the whole wave, because the wave is bigger than the
       destruction now. This is gameplay only: nukefx deliberately draws no
       geometric ring or annulus on the terrain. */
    /* maxR IS NOW THE RESEARCHED 1 psi CONTOUR, not a framing number.
       city/nukefx.js inverts this row's own fireball radius back into a
       yield — W = (radius*power / 50)^3 = (126/50)^3 = 16.0 kt, a
       Hiroshima-class device — and Glasstone & Dolan's 1 kt surface-burst
       reference radii scaled by W^(1/3) = 2.520 give

           20 psi   200 m ->   504 m    total destruction
           10 psi   300 m ->   756 m    heavy structural failure
            5 psi   440 m -> 1,109 m    most ordinary buildings COLLAPSE
            2 psi   800 m -> 2,016 m    roofs and walls out, what is left burns
            1 psi 1,300 m -> 3,276 m    windows across the whole district

       900 m stopped inside the 2 psi ring — it was not even the collapse
       radius, let alone the reach. 3,276 m is where a 16 kt burst genuinely
       stops breaking things.

       ARRIVAL IS ANALYTIC, NOT AN ANIMATED 190 m/s GAMEPLAY RING. The nuclear
       field below uses the measured 20 kt timing shape (about 3 s at one mile,
       7.5 s at two) and cube-root scales it with yield. The same arrival owns
       pressure, people, vehicles, structures, glass and the audible shock.

       More importantly, every affected roster is compiled ONCE. The former
       190 m/s / 0.20 s loop re-scanned the entire city about 86 times per nuke;
       multiple detonations multiplied that work and then silently evicted the
       oldest wave at WAVE_MAX. The field stores finite target queues and drains
       them on arrival, so nothing is dropped and no world roster is polled. */
    // Structural work stops at the 2 psi wall/roof contour. maxR remains the
    // 1 psi glass-and-casualty contour, so the front still reaches the whole
    // district without manufacturing rubble from window-breaking pressure.
    // structK puts an ordinary ~55-cap block on the 5 psi collapse contour:
    // 55*9*(1-1109/2016)^2*0.55 ~= 55.
    wave: { model: "nuclear", speed: 343, maxR: 3276, thermal: 0.615,
            structR: 2016, structK: 0.55, lethal: "nuclear",
            // Four cumulative pressure receipts. The last reaches just beyond
            // the nominal 1 psi contour; cityShatter is capped internally and
            // skips panes already broken by an earlier receipt.
            glassK: [0.339, 0.615, 1.000, 1.250] },
  });

  // ---- environmental (city/disasters wiring) ------------------------------
  // A meteor is PURE kinetics — it has no chemistry at all — so it is the row
  // that most wants refE. Nominal: a 6 t stone at 200 m/s.
  I.define("meteor",  { power: 3.4, radius: 15, struct: 8, pen: 8, fire: 0.5, fx: "heavy", quake: 2,
                        refE: 1.2e8, kmax: 8 });
  I.define("tornado", { power: 1.2, radius: 9,  struct: 3.0, fire: 0, debris: 1.6 });

  // ---- NEW: the generic kinetic strike ------------------------------------
  // Anything heavy that hits a structure at speed and is not a warhead: a car
  // through a storefront, a train, a shipping container dropped off a crane, a
  // vehicle the tornado threw through a third-floor window. One row, priced by
  // mass and speed like everything else, so none of those cases ever needs its
  // own file. Nominal: a 1.5 t car at 30 m/s — a hard but survivable shunt.
  I.define("kinetic", { power: 0.8, radius: 4, struct: 0.9, pen: 1, fire: 0.05,
                        refE: 6.75e5, kmin: 0.15, kmax: 9 });

  /* ============================================================
     FX COMPOSER REGISTRY
     A composer is `fn(x, y, z, row, opts)` and owns ONLY drawing. Two are
     built in and simply forward to the pooled systems that already exist;
     anything else registers itself. city/nukefx.js does:
         CBZ.impact.fx("nuke", function (x, y, z, row, opts) { ... });
     ...and the "nuke" table row above starts working. No edit here.
     ============================================================ */
  const COMPOSERS = Object.create(null);
  I.fx = function (name, fn) { if (typeof fn === "function") COMPOSERS[name] = fn; };
  I.hasFx = function (name) { return !!COMPOSERS[name]; };

  function fxBlast(x, y, z, row, opts) {
    if (!CBZ.cityExplosion) return;
    CBZ.cityExplosion(x, z, {
      replay: opts.replay, by: opts.by,
      power: row.power * (opts.scale || 1),
      radius: row.radius,
      y: y,
      byPlayer: !!opts.byPlayer,
      noDamage: !!opts.noDamage,
      airburst: !!opts.airburst,
      // Carry the ordnance identity through the blast chain so every wrapper
      // downstream (demolition's onBlast, buildings' structuralBlast) can tell
      // a nuke from a car fire without re-deriving it from `power`.
      ordnance: row.id,
      noWallCarve: !!opts.cutMesh, surface: opts.surface, surfNormal: opts.surfNormal,
      // THE LOOK (city/crashfx.js blastVisual): which proportions of the one
      // explosion to draw, and which way to throw it. `fx.kind` lets a caller
      // name a look its row does not imply (a lava bomb is a "kinetic" row
      // but a "volcano" picture).
      kind: (opts.fx && opts.fx.kind) || opts.kind || row.id,
      dirx: opts.dirx, dirz: opts.dirz, normal: opts.normal || null,
      charge: opts.charge, shaped: opts.shaped, jetPen: opts.jetPen, contact: opts.contact,
      _impact: true,
    });
  }
  function fxHeavy(x, y, z, row, opts) {
    const fn = CBZ.cityAirstrikeExplosion || CBZ.cityExplosion;
    if (!fn) return;
    fn(x, z, {
      replay: opts.replay, by: opts.by,
      power: row.power * (opts.scale || 1),
      radius: row.radius,
      y: y,
      byPlayer: !!opts.byPlayer,
      noDamage: !!opts.noDamage,
      ordnance: row.id,
      noWallCarve: !!opts.cutMesh, surface: opts.surface, surfNormal: opts.surfNormal,
      kind: (opts.fx && opts.fx.kind) || opts.kind || row.id,
      dirx: opts.dirx, dirz: opts.dirz,
      charge: opts.charge, shaped: opts.shaped, jetPen: opts.jetPen, contact: opts.contact,
      _impact: true,
    });
  }
  COMPOSERS.blast = fxBlast;
  COMPOSERS.heavy = fxHeavy;

  /* ============================================================
     KINETIC RESOLVER — the arithmetic behind THE KINETIC LAW above.

     `CBZ.impact.kinetic(mass, speed)` is also public, because three different
     neighbours want to ASK the question without detonating anything: the
     cockpit HUD ("how bad would this be"), the tornado (what its debris is
     worth when it hits a wall) and mission logic (was that strike big enough
     to count). One answer, one place.
     ============================================================ */
  const TNT_J = 4.184e6;                          // joules per kg of TNT

  // Accepts (mass, speed) or (mass, {x,y,z} velocity) or a full opts object.
  I.kinetic = function (mass, speed) {
    const m = +mass;
    let v = speed;
    if (v && typeof v === "object") v = Math.hypot(+v.x || 0, +v.y || 0, +v.z || 0);
    v = +v;
    if (!(m > 0) || !(v > 0) || !isFinite(m) || !isFinite(v)) return { E: 0, tnt: 0, v: 0, m: 0 };
    const E = 0.5 * m * v * v;
    return { E: E, tnt: E / TNT_J, v: v, m: m };
  };

  // Pull the energy out of an opts bag, however the caller chose to express it.
  //   {mass, speed}            the normal form
  //   {mass, vel:{x,y,z}}      a caller holding a velocity vector
  //   {energy}                 a caller that already did the arithmetic
  function energyOf(opts) {
    if (opts.energy > 0) return +opts.energy;
    const v = opts.speed != null ? opts.speed : opts.vel;
    const k = I.kinetic(opts.mass, v);
    return k.E;
  }

  // Returns {pow, str, E} — the FX multiplier and the ledger multiplier.
  // Both are 1 when the caller said nothing about motion, which is what makes
  // every pre-existing call site byte-identical (BLOCK LAW rule 2).
  function kineticMul(row, opts) {
    if (!(row.refE > 0)) return null;
    const E = energyOf(opts);
    if (!(E > 0)) return null;
    const ratio = E / row.refE;
    if (!isFinite(ratio) || ratio <= 0) return null;
    const lo = row.kmin > 0 ? row.kmin : 0.25;
    const hi = row.kmax > 0 ? row.kmax : 6;
    // clamp the RATIO, then take the roots — clamping after the root would let
    // an absurd input (a NaN speed, a debug teleport) still distort the shape
    // of the pair relative to each other.
    const r = Math.max(lo * lo * lo, Math.min(hi * hi * hi, ratio));
    return { pow: Math.cbrt(r), str: Math.cbrt(r * r), E: E };
  }
  I.kineticMul = function (kind, opts) {
    const row = TABLE[kind];
    return row ? kineticMul(row, opts || {}) : null;
  };

  /* ------------------------------------------------------------------
     SEVER — how much of the struck floor's load-bearing cross-section the
     projectile actually took out. This is the one number that separates "a
     hole in a wall" from "the tower is now standing on a severed floor", and
     it is GEOMETRY, not damage: a 34 m wingspan cuts most of the way across a
     44 m tower whatever the speed, and a 2 m warhead into the same tower does
     not, however fast it is going. Damage models cannot express that, which is
     precisely why a plane strike never felt different from a big rocket.

     NIST's finding on the real case is the calibration: the impact severed
     roughly two thirds of the impacted face's perimeter columns.

     We emit the EFFECTIVE SEVERED WIDTH IN METRES and let city/structural.js
     divide by the building it actually resolved — only that file knows which
     lot was hit and how wide it is, and computing it here would mean guessing.

     `coupling` gates it on ABSOLUTE energy, not on the ratio to the row's own
     reference — and that distinction matters more than it looks. A relative
     gate would let a light aircraft arriving at its own nominal speed claim
     its full 11 m wingspan as a structural cut, and a Cessna into a shopfront
     would sever the building. It cannot: a light airframe is thin aluminium
     and it disintegrates against a structural frame. Severing columns takes
     energy in an absolute sense, so the curve saturates against a fixed
     constant instead:

         coupling = E / (E + SEVER_E_HALF)

     SEVER_E_HALF is the energy at which a projectile achieves half of its
     geometric cut. CALIBRATED AGAINST THIS GAME'S ACTUAL BUILDINGS, which is
     the step that matters and the one that is easy to skip: the first pass
     here used 2e8, reasoned against a 44 m tower — but a city lot in this
     world is `BLK 34 - 4 - 2 = 28 m` (config.js's BLK, world.js's lot inset).
     Against the real 28 m the airliner severed 100% (a clean decapitation
     rather than NIST's ~2/3) and, much worse, a FIGHTER landed at 0.383 —
     which clears the sudden-load bar of 0.6405 by 3.7% and condemned a
     52-storey tower. The file's own comment claimed "a hole, not a gutting"
     while the arithmetic was felling skyscrapers with an F-22.

     At 1.2e9 J (~287 kg TNT), against this game's 28 m cross-section:
         Cessna, 1.1 t @ 40 m/s     8.9e5 J -> 0.0007 coupling -> sever ~0.00
         fighter, 24 t @ 250 m/s    7.4e8 J -> 0.38   coupling -> sever  0.15
                                    (floor 0.85 vs a 0.64 bar — a hole. Stands.)
         767-class, 73 t @ 240 m/s  2.1e9 J -> 0.63   coupling -> sever  0.66
                                    (NIST's ~2/3 of the impacted face, exactly)
     Never more than the projectile's actual width: geometry is geometry.
     ------------------------------------------------------------------ */
  const SEVER_E_HALF = 1.2e9;
  function severOf(row, opts, mul) {
    const frontal = +opts.frontal;
    if (!(frontal > 0) || !isFinite(frontal)) return 0;
    const E = mul ? mul.E : energyOf(opts);
    if (!(E > 0)) return 0;
    return frontal * (E / (E + SEVER_E_HALF));        // METRES; resolved against the target in structural.js
  }

  /* ============================================================
     CBZ.detonate(x, y, z, kind, opts) — THE ONE ORDNANCE VERB.

     opts: {
       by        actor credited (player object, cop, "army", ...) — passed to
                 the kill bus so the killfeed attributes deaths correctly.
       byPlayer  boolean the legacy blast path already understands (crime,
                 wanted level).
       scale     multiply this shot's power (a half-fuelled airliner).
       dirx,dirz travel direction of the round. Drives the EJECTA CONE —
                 debris and the penetration path go DOWNRANGE, which is the
                 single biggest "this had a direction" cue a strike has.
       noDamage  cosmetic only.
       quiet     no sound / no shake (replays, net application, save load).
       lot       pre-resolved target lot, if the caller already knows it.

       mass      kg of the thing that hit. THE KINETIC LAW (see above).
       speed     m/s at impact. Or pass `vel: {x,y,z}` and we take its length,
                 or `energy` in joules if you already did the arithmetic.
                 Ignored entirely by any row with refE 0 (all chemistry-driven
                 warheads), so passing them is always safe.
       frontal   FRONTAL WIDTH IN METRES of the thing that hit — an airliner's
                 34 m wingspan, a car's 1.8 m. city/structural.js divides it by
                 the struck building's own cross-section to get the SEVER: how
                 much of that floor's load-bearing width is simply gone. This
                 is what makes a plane a plane and not just a big rocket, and
                 it is why the same airframe guts a narrow block and merely
                 wounds a fat one.
     }
     Returns { kind, x, y, z, lot, stage } for callers that want to chain —
     `stage` is the target building's resulting CBZ.structure.STAGE, or 0.
     ============================================================ */
  CBZ.detonate = I.detonate = function (x, y, z, kind, opts) {
    opts = opts || {};
    let row = TABLE[kind] || tableRow(kind);
    if (!row) {
      // Unknown warhead: never throw into a caller. Fall back to the plain
      // blast so a typo degrades to "something exploded" instead of silence.
      if (CBZ.cityExplosion) { try { CBZ.cityExplosion(x, z, { power: 1, radius: 6, y: y }); } catch (e) {} }
      return null;
    }
    if (y == null) y = (CBZ.floorAt ? CBZ.floorAt(x, z) : 0) + 1.2;

    // ---- 0) PRICE THE MOTION. One resolve, used by every stage below, so the
    //        FX, the ledger and the wave can never disagree about how hard this
    //        one arrived. Null (the overwhelmingly common case) means the
    //        caller said nothing about mass or speed and every number below is
    //        exactly what it was before THE KINETIC LAW existed.
    const kin = kineticMul(row, opts);
    const userScale = (opts.scale > 0 ? +opts.scale : 1);
    // FX ride the cube root; the ledger rides the 2/3 power. See THE KINETIC LAW.
    const fxScale = userScale * (kin ? kin.pow : 1);
    const strScale = userScale * (kin ? kin.str : 1);
    const sever = severOf(row, opts, kin);
    /* THE CHARGE of this detonation, kg TNT-eq — what the law prices every
       building effect with. A chemical row states it (scaled by the cube of
       `scale`, since `scale` multiplies power and power is a cube-root
       quantity); a kinetic row's is its impact energy in TNT (E / 4.184 MJ),
       so an airliner opens an airliner-sized wound. */
    let W = 0;
    if (row.charge > 0) W = row.charge * userScale * userScale * userScale;
    else if (row.refE > 0) W = (kin ? kin.E : row.refE) * userScale / TNT_J;
    if (opts.charge > 0) W = +opts.charge;                 // a caller that knows its own fill (C4 by the pound)
    // The composers read `opts.scale` (the FX-side number) and carry the
    // charge down the blast chain to buildings.js blastBuildings.
    const fxOpts = Object.assign({}, opts, { scale: fxScale, charge: W,
      shaped: row.shaped, jetPen: row.jetPen, ordnance: row.id });

    let surface = null;
    if (!opts.noDamage && !opts.airburst && !opts.noWallCarve && W >= 0.3 && row.charge > 0 &&
        (row.pen > 0 || row.shaped) && row.struct >= 6 && row.id !== "nuke" && CBZ.structure && CBZ.structure.impactSurface) {
      const tS = performance.now();
      // (a tank's round brings its speed as well: a third of it goes into the wall)
      const MT = CBZ.munitionTable, mr = MT && MT.get(row.id), mk = mr && /^(heat|he|ke|hedp)$/.test(mr.cls) ? (mr.sub || mr.mass || 0) * mr.v * mr.v * 0.5 / TNT_J : 0;
      surface = CBZ.structure.impactSurface(x, y, z, W, mk > 0 ? Object.assign({}, opts, { ke: Math.min(1.5, mk * 0.35) }) : opts);
      stage("surface", tS);
      if (surface) {
        fxOpts.cutMesh = true;
        fxOpts.surfNormal = surface.normal;
        fxOpts.surface = surface.surface;
      }
    }

    // ---- 1) DRAW. The composer owns every particle; we own no geometry. ---
    // The composer is raised inside the BUS SCOPE (see busDepth below). The
    // two built-in composers tag their opts `_impact` so demolition.js's blast
    // hook knows this warhead has already been accounted for; a THIRD-PARTY
    // composer (city/nukefx.js registers one) cannot be relied on to remember
    // that, so the scope makes it structural instead of a convention. Without
    // this, any custom composer that calls cityExplosion would have its
    // structural damage counted twice — once by the row, once by the wrap.
    const composer = COMPOSERS[row.fx] || COMPOSERS.heavy || COMPOSERS.blast;
    // ONE IDENTITY FOR THIS DETONATION, minted before anything draws. The
    // near-field vehicle pass runs inside the composer (it is a wrapper on the
    // blast primitives) and the wave runs seconds later off `opts`, so both
    // need the same number to agree they are the same event. `pendingCarId` is
    // the hand-off and is only ever read synchronously inside the composer —
    // the same discipline `busDepth` right below it relies on.
    opts._carBlastId = pendingCarId = ++carBlastSeq;
    // fxOpts can be a kinetics-scaled copy made above. Carry the identity onto
    // that copy too so the visual front can bind to this exact physical field
    // when several detonations coexist.
    fxOpts._carBlastId = opts._carBlastId;
    busDepth++;
    const kid0 = kidMs; kidMs = 0; compDepth++;
    const tC = performance.now();
    try { composer(x, y, z, row, fxOpts); } catch (e) {}
    finally { busDepth--; if (busDepth < 0) busDepth = 0; pendingCarId = 0; compDepth--; if (compDepth < 0) compDepth = 0; }
    const cMs = stage("composer", tC);
    stageAdd("composer.rest", Math.max(0, cMs - kidMs));
    kidMs = compDepth > 0 ? kid0 + cMs : 0;   // (a detonation inside a blast is a part of that blast)

    // ---- 2) FEEL. Shake / rumble / flash, scaled by camera distance so a
    //        strike across the map rumbles instead of slapping the lens. The
    //        blast composers already shake for their own power; we only ADD
    //        the ordnance-class extras (long rumble, forced whiteout).
    if (!opts.quiet) {
      const att = camAtten(x, y, z);
      if (row.shake != null && CBZ.shake) { try { CBZ.shake(row.shake * fxScale * att); } catch (e) {} }
      // A nuclear shock is not an immediate earthquake bed. Its one pressure
      // report is emitted by the field when the front reaches the listener.
      if (row.quake > 0 && row.id !== "nuke") addRumble(x, z, row.quake, row.power * fxScale, att);
      if (row.flashbang && CBZ.el && CBZ.el.flash) {
        try {
          const fl = CBZ.el.flash;
          fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go");
        } catch (e) {}
      }
      // SOUND LAGS LIGHT. You see a distant detonation, and the bang arrives
      // `distance / 343` seconds later. It is one extra argument and it is the
      // single cheapest cue in the game for making SCALE legible: a nuke seen
      // from two kilometres flashes in silence for six full seconds before it
      // reaches you, and no amount of geometry says "that was far away and
      // enormous" as clearly. `CBZ.sfx` already supports `delay` and `dist`
      // (dist drives its own attenuation + far-field muffle bus), so this is
      // reuse, not a new system. Capped so a bug can never schedule a cue
      // minutes out, and skipped entirely under ~40 m where it would just
      // read as a mistimed sound.
      if (row.sfx && row.id !== "nuke" && CBZ.sfx) {
        try {
          const d = camDist(x, y, z);
          const vol = blastVolume(row.power * fxScale);
          CBZ.sfx(row.sfx, d > 40 ? { delay: Math.min(9, d / 343), dist: d, volume: vol } : { dist: d, volume: vol });
        } catch (e) {}
      }
    }

    // (Glass, the wall and any door in reach were already answered inside the
    //  composer's blast by buildings.js blastBuildings, from the charge.)

    // ---- 3) STRUCTURE. One call. city/structural.js owns the ledger, the
    //        stage machine, the fire and the collapse choreography; this file
    //        only tells it what hit and how hard.
    //        A CHEMICAL row is priced by the charge law (S.charge): deposit,
    //        gut and sever all from W. A kinetic/weather row keeps its row
    //        number (struct x power, scaled by THE KINETIC LAW) and the
    //        airframe's geometric sever.
    let structResult = 0;
    const tK = performance.now();
    if (!opts.noDamage && row.id !== "nuke" && CBZ.structure) {
      try {
        const pen = row.pen * (kin ? Math.min(2.2, kin.pow) : 1);
        if (row.charge > 0 && W > 0 && CBZ.structure.charge) {
          structResult = CBZ.structure.charge(x, y, z, W, {
            kind: kind, fire: row.fire, pen: pen, severWidth: sever, cutMesh: !!surface,
            dirx: opts.dirx, dirz: opts.dirz, by: opts.by, byPlayer: opts.byPlayer, lot: surface ? surface.lot : opts.lot,
          });
        } else if (row.struct > 0) {
          structResult = CBZ.structure.hit(x, y, z, row.struct * row.power * strScale, {
            kind: kind, fire: row.fire,
            // Penetration DEPTH rides the cube root (Newton's impact-depth
            // limit: penetration saturates with speed rather than growing).
            pen: pen,
            // SEVER — the severed WIDTH IN METRES of the struck floor (only
            // geometry-carrying callers set `frontal`)
            severWidth: sever,
            // a strike is a SUDDEN load (NIST dynamic amplification ~1.8)
            sudden: true,
            dirx: opts.dirx, dirz: opts.dirz,
            by: opts.by, byPlayer: opts.byPlayer, lot: opts.lot,
          });
        }
      } catch (e) {}
    }

    // ---- 3b) THE FACADE REACTS. A bomb-class charge (or a building-killer
    //          row) that lands on a wall pours a debris avalanche down the face
    //          from the wound — the same collider-AABB scan cityBlastWall runs
    //          (facadeAt), skipped in open air so nothing floats off a building.
    const heavy = W >= 20 || row.struct >= 8;
    stage("structure", tK);
    if (!surface && !opts.noDamage && heavy && row.id !== "nuke" && CBZ.cityBlastWall) {
      const tF = performance.now();
      const face = facadeAt(x, y, z, 1.6);
      if (face) {
        try { CBZ.cityBlastWall(face, face.n, { power: row.power * fxScale }); } catch (e) {}
      }
      stage("facade", tF);
    }

    // ---- 4) WAVE. Big ordnance arrives over TIME. The ring below applies
    //        the far-field damage as it sweeps; the composer already covered
    //        the near field at t=0. Queued, tick-bounded, quality-capped.
    if (row.wave && !opts.noDamage) {
      queueWave(x, y, z, row, opts, fxScale, strScale);
    }

    // ---- 5) THE PARKED HARDWARE. A jet on its stand, a helicopter on its
    //        pad, a tank in the motor pool are props, not cars: the one
    //        resolver's hardware half (systems/strike.js) answers them by the
    //        same charge, so they are wrecked in the city as in NPC War.
    if (!opts.noDamage && W > 0 && CBZ.strike && CBZ.strike.hardware) {
      const tH = performance.now();
      try { CBZ.strike.hardware({ x: x, y: y, z: z }, W, CBZ.strike.numbers(row.id, { W: W }), opts); } catch (e) {}
      stage("hardware", tH);
    }

    // Return a SUMMARY, never the ledger's own record — handing callers a live
    // internal rec invites exactly the kind of outside mutation that makes a
    // shared block impossible to reason about later.
    return {
      kind: kind, x: x, y: y, z: z,
      lot: (structResult && structResult.lot) || null,
      stage: (structResult && structResult.stage) || 0,
    };
  };

  // Convenience shim so a caller holding a THREE.Vector3 / raycast hit does
  // not have to destructure. Same one-line adoption either way.
  I.at = function (pt, kind, opts) {
    if (pt && pt.point) pt = pt.point;
    if (!pt) return null;
    return CBZ.detonate(pt.x, pt.y, pt.z, kind, opts);
  };

  /* ============================================================
     CAMERA ATTENUATION + LOW RUMBLE
     The existing blast path already attenuates its own shake by camera
     distance (crashfx.js). We reuse the SAME curve so an ordnance row's extra
     rumble sits on the same scale as the blast it accompanies, rather than
     inventing a second distance model that disagrees with the first.
     ============================================================ */
  function camDist(x, y, z) {
    const cam = CBZ.camera;
    if (!cam || !cam.position) return 0;
    const d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z);
    return isFinite(d) ? d : 0;
  }
  function camAtten(x, y, z) {
    if (!CBZ.camera || !CBZ.camera.position) return 1;
    const d = camDist(x, y, z);
    return Math.max(0.08, Math.min(1, 1.25 - d / 420));   // gentler than the blast's /130: a nuke is felt a LONG way out
  }

  /* ------------------------------------------------------------------
     HOW LOUD IS A GIVEN PAYLOAD — the one curve, shared.

     A grenade and a JDAM made the IDENTICAL boom, because every explosion in
     the game called `CBZ.sfx("explosion")` with no options at all while
     systems/audio.js had supported `{dist, volume}` the whole time (and
     city/nukefx.js was the sole caller that had ever noticed). Scale is the
     cheapest thing an explosion can tell you and we were throwing it away.

     Sound pressure at a fixed range goes as roughly the cube root of yield —
     but `power` in this game is ALREADY a radius-like (cube-root) quantity
     (see THE KINETIC LAW), so pressure is close to linear in `power` and
     LOUDNESS, which is logarithmic in pressure, lands near its square root.
     Hence sqrt. Floored at 1 so nothing on the bus can ever get QUIETER than
     it is today — the distance term in audio.js is what makes far blasts
     recede, and that is a fade, not a nerf. Capped at 2.4 so a nuke saturates
     rather than clipping the bus.
     Exported because crashfx.js's two blast primitives feed the same curve —
     one answer, one place, and a legacy caller that never learned the bus
     still gets the right volume for its own `power`.
     ------------------------------------------------------------------ */
  function blastVolume(power) {
    const p = +power;
    if (!(p > 1) || !isFinite(p)) return 1;
    return Math.min(2.4, Math.sqrt(p));
  }
  I.volumeFor = blastVolume;
  CBZ.blastVolume = blastVolume;

  /* ------------------------------------------------------------------
     WHERE A GROUND-LEVEL DETONATION SITS — and the trap it exists to avoid.

     crashfx.js's cityExplosion reads `elevated = y > 3` and, above that,
     cancels its ground rings, its scorch, its road wash AND shrinks its damage
     footprint to `sqrt(R^2 - (y-1.2)^2)` — which goes IMAGINARY, i.e. NaN,
     i.e. no damage at all, once the seat is more than R above a standing
     chest. That test is an ABSOLUTE world height, and it has been correct for
     the whole life of the game only because every ground-level caller passed
     NO y and silently got 1.0.

     Now that cars sit on real terrain and towns stand on hills, a migrated
     caller that helpfully hands over `floorAt(x,z) + 1.2` would turn a grenade
     thrown on a 10 m rise into a silent dud. So a ground-level caller asks for
     its seat HERE: the real floor, so the fireball is on the hill rather than
     buried in it, hard-clamped strictly under the airburst line so it can
     never trip that branch. On flat ground it returns exactly the 1.0 every
     one of these call sites has always used.

     (The right long-term fix is for `elevated` to mean "above the LOCAL
     ground", not "above y=3" — but that is crashfx's contract and every
     airburst in the game is tuned against it, so it is not this wave's to
     move. Named here so the next person can find it.)
     ------------------------------------------------------------------ */
  I.groundSeat = CBZ.blastSeatY = function (x, z) {
    const f = CBZ.floorAt ? +CBZ.floorAt(x, z) : 0;
    return Math.min(2.9, (isFinite(f) && f > 0 ? f : 0) + 1.0);
  };

  /* ------------------------------------------------------------------
     DID THIS LAND ON A WALL, AND WHICH WAY DOES THAT WALL FACE?

     Not a raycast: a scan of the collider AABBs, which is the identical test
     `cityBlastWall` runs for its own parapet read and `cityBreach`/`cityScorch`
     use to find a facade. A detonation inside (or within `pad` of) a tall box
     is on that box's skin; the nearest of its four vertical faces is the one
     it hit, and that face's outward normal is the direction the debris should
     avalanche. Returns a point ON the face (so the wound is not stamped
     floating in the street) plus `n`, or null for open air.

     Cheap enough to run per heavy blast — one linear pass, no allocation
     beyond the two hoisted scratch objects, and gated so grenades never call
     it. Boxes shorter than a storey are furniture, not facades.
     ------------------------------------------------------------------ */
  const _facePt = { x: 0, y: 0, z: 0, n: { x: 0, y: 0, z: 0 } };
  const _faceCols = [];
  function facadeAt(x, y, z, pad) {
    if (!CBZ.colliders || !CBZ.colliders.length) return null;
    // the boxes within `pad` of the point, in the array's own order (it was a
    // pass over every collider in the city per heavy blast): systems/physics.js
    // collidersNearOrdered; same face, tools/impact-scan-check.mjs
    const cols = CBZ.collidersNearOrdered ? CBZ.collidersNearOrdered(x, z, pad, _faceCols) : CBZ.colliders;
    let best = null, bestPen = Infinity;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.minX == null) continue;
      const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 18;
      if (y1 - y0 < 3) continue;                       // a kerb/planter is not a facade
      if (y < y0 - pad || y > y1 + pad) continue;
      if (x < c.minX - pad || x > c.maxX + pad || z < c.minZ - pad || z > c.maxZ + pad) continue;
      // distance to each vertical face; the smallest is the skin we are on
      const dxn = Math.abs(x - c.minX), dxp = Math.abs(c.maxX - x);
      const dzn = Math.abs(z - c.minZ), dzp = Math.abs(c.maxZ - z);
      const m = Math.min(dxn, dxp, dzn, dzp);
      if (m >= bestPen) continue;
      bestPen = m;
      best = c;
      _facePt.y = Math.max(0.8, Math.min(y1 - 0.4, y));
      if (m === dxn)      { _facePt.x = c.minX; _facePt.z = z; _facePt.n.x = -1; _facePt.n.y = 0; _facePt.n.z = 0; }
      else if (m === dxp) { _facePt.x = c.maxX; _facePt.z = z; _facePt.n.x = 1;  _facePt.n.y = 0; _facePt.n.z = 0; }
      else if (m === dzn) { _facePt.x = x; _facePt.z = c.minZ; _facePt.n.x = 0;  _facePt.n.y = 0; _facePt.n.z = -1; }
      else                { _facePt.x = x; _facePt.z = c.maxZ; _facePt.n.x = 0;  _facePt.n.y = 0; _facePt.n.z = 1; }
    }
    return best ? _facePt : null;
  }

  // A rumble is a decaying low shake driven for `dur` seconds. One live rumble
  // at a time (the loudest wins) — stacking them just saturates the camera and
  // costs frames. This is the "ongoing aftershock" beat that separates a bomb
  // from a firecracker, and it is four numbers, not a system.
  let rumble = null;
  function addRumble(x, z, dur, power, att) {
    const amp = Math.min(2.6, 0.35 * power) * att;
    if (rumble && rumble.amp > amp && rumble.t < rumble.dur) return;
    rumble = { x: x, z: z, t: 0, dur: dur, amp: amp };
  }
  function stepRumble(dt) {
    if (!rumble) return;
    rumble.t += dt;
    if (rumble.t >= rumble.dur) { rumble = null; return; }
    const k = 1 - rumble.t / rumble.dur;
    // shake at ~6Hz rather than every frame: a per-frame call to CBZ.shake
    // re-triggers its own envelope and reads as a buzz, not a rumble.
    rumble.acc = (rumble.acc || 0) + dt;
    if (rumble.acc < 0.16) return;
    rumble.acc = 0;
    if (CBZ.shake) { try { CBZ.shake(rumble.amp * k * k); } catch (e) {} }
  }
  I.rumbling = function () { return rumble ? +(1 - rumble.t / rumble.dur).toFixed(3) : 0; };

  /* ============================================================
     PROPAGATING BLASTS

     Conventional large impacts retain the small legacy ring below. A nuclear
     event uses a different representation: a detonation field compiled once
     into finite arrival queues. Heat is admitted immediately; the pressure
     shock, body drag, cars, structures and listener sound all use one analytic
     arrival function. This removes both physical disagreement and the former
     `nukes * ticks * every entity in the city` cost.
     ============================================================ */
  const waves = [];
  const nuclearFields = [];
  /* WHERE ONE FELL, AND HOW BAD IT WAS THERE (0 to 1, the share it killed), for twenty minutes of play: whoever fills the streets asks.
     New people came walking into the crater out of the next side street while the dead still lay in it. */
  const SCORCHED = [];
  CBZ.nukedAt = function (x, z) {
    let k = 0; const t = CBZ.game && CBZ.game.elapsed || 0;
    for (let i = SCORCHED.length - 1; i >= 0; i--) {
      const q = SCORCHED[i], age = t - q.at; if (age < 0 || age > 1200) { SCORCHED.splice(i, 1); continue; }
      const v = CBZ.nukeLethalAt ? CBZ.nukeLethalAt(distance2D(q, x, z), q.r) : 0; if (v > k) k = v;
    }
    return k;
  };
  // hoisted billCar bag for the ring's vehicle pass — a wave ticks 20 Hz for
  // seconds, so this is the one place a per-car literal would actually add up.
  // `ignite: 0` is deliberate and permanent: the RING does not light cars, the
  // near-field pass does. A nuke's front rolling over a district must not be
  // able to seed a fire every 50 ms across the whole nuclear pressure zone.
  const _ringBill = { x: 0, y: 0, z: 0, byPlayer: false, sev: 1, ignite: 0, cause: "explosion" };
  let waveSeq = 0;
  const WAVE_MAX = 2;
  const WAVE_TICK = 0.05;               // default seconds between ring evaluations

  /* ---- NUCLEAR ARRIVAL + PRESSURE -----------------------------------------
     The 20 kt timing examples are about 3 s at one mile and 7.5 s at two.
     t = k*r^1.322 passes through both; distance and time then cube-root scale
     with the row's fireball radius (126 m is this game's 16 kt reference).
     Unlike a fixed 190 m/s animation, this is initially supersonic and tends
     toward an acoustic front as distance grows. */
  const NUCLEAR_FIRE_REF = 126;
  const NUCLEAR_TIME_EXP = 1.322;
  const NUCLEAR_TIME_DEN = 536 * Math.pow(1609, NUCLEAR_TIME_EXP - 1);

  function nuclearShockArrival(distance, fireR) {
    const d = Math.max(0, +distance || 0);
    const scale = Math.max(0.05, (+fireR || NUCLEAR_FIRE_REF) / NUCLEAR_FIRE_REF);
    const scaledD = d / scale;
    return scale * Math.pow(scaledD, NUCLEAR_TIME_EXP) / NUCLEAR_TIME_DEN;
  }
  function nuclearShockDistance(seconds, fireR) {
    const scale = Math.max(0.05, (+fireR || NUCLEAR_FIRE_REF) / NUCLEAR_FIRE_REF);
    const scaledT = Math.max(0, +seconds || 0) / scale;
    return scale * Math.pow(scaledT * NUCLEAR_TIME_DEN, 1 / NUCLEAR_TIME_EXP);
  }
  function ringsForNuclear(fireR) {
    if (CBZ.nukeRings) {
      try { return CBZ.nukeRings(fireR); } catch (e) {}
    }
    const k = Math.max(0.05, fireR / NUCLEAR_FIRE_REF);
    return { fireball: fireR, psi20: 504 * k, psi10: 756 * k,
      psi5: 1109 * k, psi2: 2016 * k, psi1: 3276 * k };
  }
  function nuclearPressureAt(distance, fireR) {
    const d = Math.max(0, +distance || 0), T = ringsForNuclear(fireR || NUCLEAR_FIRE_REF);
    const P = [
      [Math.max(1, T.fireball), 50], [T.psi20, 20], [T.psi10, 10],
      [T.psi5, 5], [T.psi2, 2], [T.psi1, 1],
    ];
    if (d <= P[0][0]) return P[0][1];
    for (let i = 1; i < P.length; i++) {
      if (d > P[i][0]) continue;
      const u = (d - P[i - 1][0]) / Math.max(1, P[i][0] - P[i - 1][0]);
      return Math.exp(Math.log(P[i - 1][1]) +
        (Math.log(P[i][1]) - Math.log(P[i - 1][1])) * u);
    }
    return Math.max(0, 1 - (d - T.psi1) / Math.max(1, T.psi1 * 0.8));
  }
  function nuclearDragAt(distance, fireR) {
    const psi = nuclearPressureAt(distance, fireR);
    if (psi < 0.65) return 0;
    // A standing 165 lb test dummy reached about 6.4 m/s at 5.3 psi. This is
    // horizontal blast-wind drag, not a vertical grenade launch.
    return Math.min(18, 6.4 * Math.pow(psi / 5.3, 0.72));
  }
  I.shockArrival = nuclearShockArrival;
  I.shockDistance = nuclearShockDistance;
  I.nuclearPressureAt = nuclearPressureAt;
  I.nuclearDragAt = nuclearDragAt;

  function distance2D(a, x, z) {
    return a && a.x != null ? Math.hypot(a.x - x, a.z - z) : Infinity;
  }
  function shelteredAt(pos) {
    if (!pos || !CBZ.strategicBunkerShelterAt) return false;
    try { return !!CBZ.strategicBunkerShelterAt(pos.x, pos.y || 0, pos.z); }
    catch (e) { return false; }
  }
  function nuclearDir(w, pos) {
    let dx = pos.x - w.x, dz = pos.z - w.z;
    const n = Math.hypot(dx, dz) || 1;
    dx /= n; dz /= n;
    return { x: dx, y: 0, z: dz };
  }
  function pedExposure(p) {
    if (!p) return 1;
    if (p.inCar) return 0.18;
    if (p._npcAttached) return 0.25;
    if (p.state === "sit" || (p.char && p.char.sitting)) return 0.55;
    return 1;
  }

  function compileNuclearField(x, y, z, row, opts, fxScale, strScale) {
    if (!(fxScale > 0)) fxScale = 1;
    if (!(strScale > 0)) strScale = 1;
    const fireR = Math.max(1, row.radius * row.power * fxScale);
    const maxR = row.wave.maxR * fxScale;
    const w = {
      x: x, y: y, z: z, kind: row.id, id: ++waveSeq,
      detonationId: opts._carBlastId || 0,
      fireR: fireR, maxR: maxR,
      thermal: row.wave.thermal ? maxR * row.wave.thermal : 0,
      structR: (row.wave.structR || row.wave.maxR) * fxScale,
      structK: row.wave.structK > 0 ? +row.wave.structK : 1,
      lethal: row.wave.lethal || "nuclear",
      power: row.power * fxScale,
      struct: row.struct * (strScale / fxScale), fire: row.fire,
      by: opts.by, byPlayer: !!opts.byPlayer, carBlastId: opts._carBlastId || 0,
      t: 0, r: 0,
      peds: [], pedHead: 0,
      cars: [], carHead: 0, structures: [], structHead: 0, thermalHead: 0,
      glass: [], glassHead: 0,
      playerAt: -1, playerHit: false, listenerAt: -1, listenerHit: false,
    };

    // Rich peds and cars are finite object rosters. Snapshot them once; later
    // frames only advance cursors through jobs whose shock time has arrived.
    // (a phone keeps far people as records off the roster: they are under it too, city/peds.js)
    // On MP guest, peds and cars are host-authoritative: skip those sweeps here.
    const isGuest = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    if (!isGuest) {
      const at = {}, each = CBZ.cityPersonsEach || function (fn) { (CBZ.cityPeds || []).forEach(function (p) { fn(p, false); }); };
      each(function (p, asleep) {
        if (!p || p.dead || !p.pos) return;
        const d = distance2D(asleep && CBZ.cityPersonXZ ? CBZ.cityPersonXZ(p, at) : p.pos, x, z);
        if (d <= maxR) w.peds.push({ ref: p, d: d, at: nuclearShockArrival(d, fireR) });
      });
      const cars = CBZ.cityCars || [];
      for (let i = 0; i < cars.length; i++) {
        const cv = cars[i];
        if (!cv || cv.dead || !cv.pos) continue;
        const d = distance2D(cv.pos, x, z);
        if (d <= maxR) w.cars.push({ ref: cv, d: d, at: nuclearShockArrival(d, fireR) });
      }
    }

    // THE CROWDS (entities/crowdstore.js): every row inside the 5 psi ring
    // dies at once, the rest by the same lethality curve, counted by ring and
    // reported with the city's own population under it. Time-sliced across
    // frames so thousands of rows never stall the detonation frame.
    if (CBZ.crowds && CBZ.crowds.nuke) {
      try {
        CBZ.crowds.nuke(x, z, {
          fireR: fireR, maxR: maxR,
          byPlayer: !!opts.byPlayer,
          by: typeof opts.by === "string" ? opts.by : null,
          visualOnly: isGuest,
          maxImmediate: isGuest ? 8 : 12,
        });
      } catch (e) {}
    }
    if (CBZ.structure && CBZ.structure.radialTargets) {
      // (from the ground up, whatever roof it went off on: a fireball of 126 m does not pass over the house beside it)
      try { w.structures = CBZ.structure.radialTargets(x, y == null ? null : Math.min(y, 6), z,
        Math.max(w.structR, w.thermal)) || []; } catch (e) { w.structures = []; }
      for (let i = 0; i < w.structures.length; i++) {
        w.structures[i].at = nuclearShockArrival(w.structures[i].d, fireR);
      }
    }
    const glassK = row.wave.glassK || [];
    for (let i = 0; i < glassK.length; i++) {
      const d = maxR * glassK[i];
      w.glass.push({ d: d, at: nuclearShockArrival(d, fireR) });
    }

    const byTime = function (a, b) { return a.at - b.at; };
    w.peds.sort(byTime); w.cars.sort(byTime); w.structures.sort(byTime);
    while (w.thermalHead < w.structures.length && w.structures[w.thermalHead].d <= w.thermal) w.thermalHead++;
    w.thermalEnd = w.thermalHead;
    w.thermalHead = 0;

    const P = CBZ.player;
    if (P && P.pos) {
      const pd = distance2D(P.pos, x, z);
      if (pd <= maxR) w.playerAt = nuclearShockArrival(pd, fireR);
      else w.playerHit = true;
    } else w.playerHit = true;
    const cam = CBZ.camera;
    if (cam && cam.position) {
      w.listenerDist = distance2D(cam.position, x, z);
      w.listenerAt = nuclearShockArrival(w.listenerDist, fireR);
    } else w.listenerHit = true;

    w.maxAt = nuclearShockArrival(maxR, fireR);
    const glassAt = w.glass.length ? w.glass[w.glass.length - 1].at : 0;
    w.endAt = Math.max(w.maxAt, glassAt, w.listenerAt > 0 ? w.listenerAt : 0);
    nuclearFields.push(w);
    SCORCHED.push({ x: x, z: z, r: fireR, at: CBZ.game && CBZ.game.elapsed || 0 }); if (SCORCHED.length > 12) SCORCHED.shift();
  }

  function applyNuclearPed(w, job) {
    const p = job.ref;
    if (!p || p.dead || !p.pos || shelteredAt(p.pos)) return;
    const exposure = pedExposure(p), psi = nuclearPressureAt(job.d, w.fireR);
    const drag = nuclearDragAt(job.d, w.fireR) * exposure;
    const dir = nuclearDir(w, p.pos);
    const pk = lethalFor(w, job.d);
    if (pk > 0 && hash01(p.pos.x, p.pos.z, (w.id | 0) + 7) < pk) {
      if (CBZ.cityKillPed) {
        // cityRagdoll treats force >=14 as a shotgun-style loft even when
        // fling is zero. Nuclear wind is a broad horizontal load, so keep the
        // death impulse on its topple branch instead of reintroducing lift.
        const corpseDrag = Math.min(13.5, drag);
        const how = { fromX: w.x, fromZ: w.z, dir: dir, force: corpseDrag, fling: 0, pressurePsi: psi, kind: "nuke", by: w.by, byPlayer: w.byPlayer };
        // (a far record dies as the row he is: no body is built for somebody nobody can see fall, city/peds.js dieAsRow)
        try { CBZ.cityKillPed(p, how, "nuclear blast"); } catch (e) {}
      }
      return;
    }
    // Survivors still experience the mechanism: horizontal drag and, above
    // roughly 2 psi while exposed, a knockdown. There is deliberately no fling.
    if (!p.inCar && !p._dormant && drag > 0.45 && CBZ.body && CBZ.body.hit) {
      try { CBZ.body.hit(p, { dir: dir, force: drag,
        knockdown: psi * exposure >= 2 ? 1.2 + Math.min(1.2, psi * 0.04) : 0 }); } catch (e) {}
    }
  }

  function applyNuclearCar(w, job) {
    const cv = job.ref;
    if (!cv || cv.dead || !cv.pos) return;
    const psi = nuclearPressureAt(job.d, w.fireR);
    const sev = Math.max(0, Math.min(1, (psi - 0.65) / 7));
    if (sev <= 0.01) return;
    _ringBill.x = w.x; _ringBill.y = w.y; _ringBill.z = w.z;
    _ringBill.byPlayer = w.byPlayer; _ringBill.sev = sev;
    _ringBill.cause = "nuclear blast";
    billCar(cv, w.carBlastId, 240 * sev, _ringBill);
  }

  function applyNuclearThermal(w, job) {
    if (!CBZ.structure || !CBZ.structure.hit || !(w.thermal > 0)) return;
    const k = Math.max(0, 1 - job.d / w.thermal);
    if (k <= 0) return;
    try { CBZ.structure.hit(job.x, job.y, job.z, 0.001, {
      kind: "nuke", fire: w.fire * k, sudden: false,
      by: w.by, byPlayer: w.byPlayer, lot: job.lot,
    }); } catch (e) {}
  }

  function applyNuclearStructure(w, job) {
    if (!CBZ.structure || !CBZ.structure.hit || job.d > w.structR) return;
    const k = Math.max(0, 1 - job.d / (w.structR + 0.01));
    const amount = w.struct * w.power * k * k * w.structK;
    if (!(amount > 0.001)) return;
    const n = Math.hypot(job.x - w.x, job.z - w.z) || 1;
    try { CBZ.structure.hit(job.x, job.y, job.z, amount, {
      kind: "nuke", fire: 0, sudden: true,
      dirx: (job.x - w.x) / n, dirz: (job.z - w.z) / n,
      by: w.by, byPlayer: w.byPlayer, lot: job.lot,
    }); } catch (e) {}
  }

  function applyNuclearGlass(w, job) {
    if (!CBZ.cityShatter) return;
    try { CBZ.cityShatter(w.x, w.z, job.d, { blast: true }); } catch (e) {}
  }

  function applyNuclearPlayer(w) {
    const P = CBZ.player;
    if (!P || P.dead || !P.pos || shelteredAt(P.pos)) return;
    const d = distance2D(P.pos, w.x, w.z);
    if (d > w.maxR) return;
    const psi = nuclearPressureAt(d, w.fireR), pk = lethalFor(w, d);
    const drag = nuclearDragAt(d, w.fireR), actor = CBZ.city && CBZ.city.playerActor;
    if (actor && CBZ.body && CBZ.body.hit && drag > 0.45) {
      try { CBZ.body.hit(actor, { dir: nuclearDir(w, P.pos), force: drag,
        knockdown: psi >= 2 ? 1.4 : 0 }); } catch (e) {}
    }
    if (CBZ.cityHurtPlayer) {
      const dmg = Math.max(1, Math.round(12 + 188 * pk + Math.max(0, psi - 1) * 1.5));
      try { CBZ.cityHurtPlayer(dmg, w.x, w.z, "killed by a nuclear blast",
        false, null, false); } catch (e) {}
    }
  }

  /* THE DRAINS ARE TIME-BUDGETED, NOT JUST ITEM-BUDGETED. The per-frame item
     caps (32 peds / 96 crowd / 24 cars / 16 structures) bound the EFFECT rate
     but not the COST: one crowd kill is gore + ragdoll + drops and one car is
     a vertex crater, so the first frame whose shock front reaches dense
     downtown used to apply a full budget of every category in one tick —
     measured 392 ms on an M-series Mac (tools/probe-nuke-perf.mjs,
     2026-08-02, seed 90210, second 2 of the wave). Nothing is ever
     discarded: an over-budget frame leaves the cursors where they are and
     the next frame continues, so the same queued truth lands a few frames
     later with no 1/3-second stall. The wave takes ~17 s to cross the city,
     so the slack is invisible. NUKE_DRAIN_BUDGET_MS = 0 restores the pure
     item-count behaviour (and tools/test-nuke-freeze-node.mjs's stubbed
     applies never reach the budget, so its contract is unchanged). */
  if (CBZ.CONFIG.NUKE_DRAIN_BUDGET_MS == null) CBZ.CONFIG.NUKE_DRAIN_BUDGET_MS = CBZ.isMobileDevice ? 1.5 : 5;
  /* THE SAME LAW FOR THE ORDINARY RING WAVES. Everything above was written for
     the nuke and applied only to it, but the cost it bounds is not nuclear:
     stepWaves() sweeps EVERY live wave every frame, and one sweepRing() call is
     a crowd annulus kill + a full ped scan + a full car scan + a structural
     sweep. Rockets, car bombs and a chained cook-off (a wave's own billCar can
     detonate a car, which queues another wave) put several of those in one
     frame with nothing but an item-count cap on the car drain to hold them
     back. WAVE_DRAIN_BUDGET_MS gives that path the identical deadline, the
     identical resume semantics and the identical rotation, through the SAME
     drainDeadline/drainOverBudget state — one budget mechanism in this file,
     not two. 0 or negative = the pre-2026-08-03 unbudgeted behaviour, order
     included. */
  if (CBZ.CONFIG.WAVE_DRAIN_BUDGET_MS == null) CBZ.CONFIG.WAVE_DRAIN_BUDGET_MS = CBZ.isMobileDevice ? 1.5 : 5;
  // performance.now with a Date.now fallback — headless VM harnesses
  // (tools/test-nuke-freeze-node.mjs) don't inject `performance`.
  const drainNow = (typeof performance !== "undefined" && performance.now)
    ? function () { return performance.now(); }
    : function () { return Date.now(); };
  let drainDeadline = 0;
  function drainOverBudget() {
    return drainDeadline > 0 && drainNow() > drainDeadline;
  }

  function drainNuclearJobs(key, headKey, budget, apply) {
    let advanced = true;
    while (budget > 0 && advanced) {
      if (drainOverBudget()) return;
      advanced = false;
      for (let i = 0; i < nuclearFields.length && budget > 0; i++) {
        const w = nuclearFields[i], a = w[key], h = w[headKey] | 0;
        if (!a || h >= a.length || a[h].at > w.t) continue;
        w[headKey] = h + 1;
        try { apply(w, a[h]); } catch (e) {}
        budget--; advanced = true;
        if (drainOverBudget()) return;
      }
    }
  }

  function drainNuclearThermal(budget) {
    let advanced = true;
    while (budget > 0 && advanced) {
      if (drainOverBudget()) return;
      advanced = false;
      for (let i = 0; i < nuclearFields.length && budget > 0; i++) {
        const w = nuclearFields[i];
        if (w.thermalHead >= w.thermalEnd) continue;
        const job = w.structures[w.thermalHead++];
        try { applyNuclearThermal(w, job); } catch (e) {}
        budget--; advanced = true;
        if (drainOverBudget()) return;
      }
    }
  }

  function stepNuclearFields(dt, sharedDeadline) {
    if (!nuclearFields.length) return;
    for (let i = 0; i < nuclearFields.length; i++) {
      const w = nuclearFields[i];
      w.t += dt;
      w.r = Math.min(w.maxR, nuclearShockDistance(w.t, w.fireR));
      if (!w.playerHit && w.playerAt >= 0 && w.t >= w.playerAt) {
        w.playerHit = true; applyNuclearPlayer(w);
      }
      if (!w.listenerHit && w.listenerAt >= 0 && w.t >= w.listenerAt) {
        w.listenerHit = true;
        const psi = nuclearPressureAt(w.listenerDist, w.fireR);
        if (CBZ.nuclearShock) {
          try { CBZ.nuclearShock({ dist: w.listenerDist, psi: psi,
            volume: blastVolume(w.power), kind: "nuke" }); } catch (e) {}
        } else if (CBZ.sfx) {
          try { CBZ.sfx("thunder", { dist: w.listenerDist, volume: 0.9 }); } catch (e) {}
        }
        if (CBZ.shake && psi > 0.25) {
          try { CBZ.shake(Math.min(8, 0.7 + psi * 0.26)); } catch (e) {}
        }
      }
    }

    // Global budgets, shared by every simultaneous detonation. More bombs add
    // finite queued truth, not a larger per-frame spike and not discarded waves.
    // The category ORDER rotates each frame so the shared ms budget cannot
    // permanently starve whichever drain happens to be listed last.
    const budgetMs = Number(CBZ.CONFIG.NUKE_DRAIN_BUDGET_MS) || 0;
    const ownDeadline = budgetMs > 0 ? drainNow() + budgetMs : 0;
    drainDeadline = sharedDeadline > 0
      ? (ownDeadline > 0 ? Math.min(ownDeadline, sharedDeadline) : sharedDeadline)
      : ownDeadline;
    if (!drainOverBudget()) {
      const mob = !!CBZ.isMobileDevice;
      const DRAINS = [
        // thermal also marks the structural ledger, so it lives under the same
        // eight-per-frame law as the pressure hits below.
        () => drainNuclearThermal(mob ? 1 : 8),
        () => drainNuclearJobs("peds", "pedHead", mob ? 2 : 32, applyNuclearPed),
        () => drainNuclearJobs("cars", "carHead", mob ? 2 : 24, applyNuclearCar),
        // 8, not 16: the doctrine's "maximum eight structural hits per frame"
        // law — tools/test-nuke-freeze-node.mjs measures the ledger delta and
        // this drain marks damage at admission, so its budget IS the burst.
        () => drainNuclearJobs("structures", "structHead", mob ? 1 : 8, applyNuclearStructure),
        () => drainNuclearJobs("glass", "glassHead", mob ? 1 : 2, applyNuclearGlass),
      ];
      const start = frameNo % DRAINS.length;
      for (let i = 0; i < DRAINS.length; i++) DRAINS[(start + i) % DRAINS.length]();
    }
    drainDeadline = 0;

    for (let i = nuclearFields.length - 1; i >= 0; i--) {
      const w = nuclearFields[i];
      if (w.t < w.endAt || w.pedHead < w.peds.length || w.carHead < w.cars.length ||
          w.structHead < w.structures.length || w.thermalHead < w.thermalEnd ||
          w.glassHead < w.glass.length) continue;
      nuclearFields.splice(i, 1);
    }
  }

  function queueWave(x, y, z, row, opts, fxScale, strScale) {
    if (row.wave && row.wave.model === "nuclear") {
      compileNuclearField(x, y, z, row, opts, fxScale, strScale);
      return;
    }
    if (waves.length >= WAVE_MAX) waves.shift();      // oldest wave gives way
    const q = CBZ.qScale ? CBZ.qScale(0.45, 1) : 1;
    if (!(fxScale > 0)) fxScale = 1;
    if (!(strScale > 0)) strScale = 1;
    waves.push({
      x: x, y: y, z: z,
      r: row.radius,                                   // start at the fireball rim — the composer already killed inside it
      // REACH is a radius, so it rides the cube root (Hopkinson-Cranz: for a
      // given overpressure, R = R1 * Y^(1/3)). This is the same law the FX
      // multiplier is built on, which is why one wave and one fireball always
      // stay in proportion however hard the thing that made them arrived.
      maxR: row.wave.maxR * q * fxScale,
      // THERMAL REACH. A row may declare `wave.thermal` as a MULTIPLE of maxR
      // (0.615 for this nuke's 2 psi ignition edge inside its 1 psi reach).
      // Absent, it is 0
      // and the extra sweep in stepWaves never fires, so every existing row is
      // byte-for-byte unchanged.
      thermal: row.wave.thermal ? row.wave.maxR * q * fxScale * row.wave.thermal : 0,
      // A row may carry people/glass farther than meaningful structural
      // pressure. Absent fields preserve the legacy full-wave sweep exactly.
      structR: (row.wave.structR || row.wave.maxR) * q * fxScale,
      structK: row.wave.structK > 0 ? +row.wave.structK : 1,
      speed: row.wave.speed,
      // Radius still advances by speed*elapsed. This changes query cadence,
      // never propagation speed or the final footprint.
      tick: Math.max(WAVE_TICK, +row.wave.tick || WAVE_TICK),
      /* THE LETHALITY MODEL AND THE YIELD KEY IT NEEDS. `lethal` names which
         casualty curve this wave runs (only the nuke row declares one, so
         every other wave keeps the legacy boolean). `fireR` is the row's
         EFFECTIVE fireball radius — radius*power, the same product this
         file's own nuke comment cites — and it is what city/nukefx.js
         inverts the yield back out of. Passing it means the casualty
         fractions follow the row: retune power or radius and the rings, the
         cloud and the death toll all move together, because there is exactly
         one number underneath all three. */
      lethal: row.wave.lethal || null,
      fireR: Math.max(1, (row.radius || 14) * (row.power || 1)) * fxScale,
      power: row.power * fxScale,
      struct: row.struct * (strScale / fxScale),       // the ledger's 2/3 power, net of the power term below

      fire: row.fire,
      kind: row.id,
      by: opts.by, byPlayer: !!opts.byPlayer,
      // Unique per wave. city/structural.js stamps each building it damages
      // with this so one wave can never bite the same building twice as its
      // slow-moving front crawls across a wide footprint. See the ONE HIT PER
      // BUILDING PER WAVE block there for what that bug actually cost.
      id: ++waveSeq,
      // WHICH DETONATION THIS WAVE BELONGS TO. The near-field car pass (the
      // 8th wrapper) already billed the vehicles inside the fireball at t=0;
      // this ring starts at row.radius and the two bands overlap, so without a
      // shared identity a nuke would hit the same car twice on its way out.
      carBlastId: opts._carBlastId || 0,
      // Cars admitted by a coarse nuclear band are drained 24/frame. Keeping
      // the old 24-per-BAND cap while widening a band 4x would silently spare
      // the 25th car in a parking lot; a finite queue preserves every admitted
      // car without executing the whole lot in one frame.
      carQueue: [], carHead: 0,
      // Last frame this wave was stepped; the budgeted, rotating stepWaves()
      // loop reads it so a mid-frame queue mutation can never step one wave
      // twice. Seeded with the CURRENT frameNo, which reproduces the old
      // descending loop exactly: a wave born from a cook-off DURING stepWaves
      // (frameNo already incremented at the top of the 34.4 tick) waits for the
      // next frame like it always did, while a wave queued by an explosion
      // earlier in this frame — before 34.4 ran, so frameNo is still the
      // previous one — still sweeps immediately.
      _stepFrame: frameNo,
      acc: 0, done: false,
    });
  }

  function drainWaveCars(w) {
    if (!w.carQueue || w.carHead >= w.carQueue.length) return;
    let budget = CBZ.isMobileDevice ? 4 : 24;          // the established per-frame ceiling
    while (budget-- > 0 && w.carHead < w.carQueue.length) {
      // Over budget: stop where we are. w.carHead is the cursor, so next frame
      // resumes at the same car and the queue keeps every admitted vehicle.
      if (drainOverBudget()) break;
      const job = w.carQueue[w.carHead++], cv = job.cv, frac = job.frac;
      _ringBill.x = w.x; _ringBill.y = w.y; _ringBill.z = w.z;
      _ringBill.byPlayer = w.byPlayer; _ringBill.sev = frac;
      _ringBill.cause = w.kind === "nuke" ? "nuclear blast" : "explosion";
      billCar(cv, w.carBlastId, 240 * frac, _ringBill);
    }
    if (w.carHead >= w.carQueue.length) {
      w.carQueue.length = 0;
      w.carHead = 0;
    } else if (w.carHead > 96 && w.carHead * 2 >= w.carQueue.length) {
      w.carQueue.splice(0, w.carHead);
      w.carHead = 0;
    }
  }

  /* ONE WAVE'S FRAME. Split out of stepWaves so the ms budget can stop between
     waves, and so a deferred wave is deferred as a WHOLE tick rather than
     half-swept: the only state a skipped wave loses is a frame of `acc`
     accumulation, which it does not lose at all — `acc` keeps summing dt and
     the next tick's band is simply [r0, r1) with a wider r1. Deferral is
     therefore EXACTLY a slow frame, which this function has always handled
     (`step = w.speed * w.acc`), and the bands stay contiguous: nothing between
     the old r and the new one is ever skipped, so the set of people, cars and
     lots the front eventually reaches is unchanged — only WHICH FRAME the
     verdict lands on moves, and the ped/crowd/structure verdicts are position
     hashes and per-wave ids, not frame-dependent rolls. */
  function stepWave(w, dt) {
    drainWaveCars(w);
    if (w.done) return;
    w.acc += dt;
    // 12 × 1/60 is microscopically below 0.2 in binary floating point.
    // Epsilon keeps a declared 5 Hz row at 5 Hz instead of silently making
    // it ~4.6 Hz / 41 m bands.
    if (w.acc + 1e-9 < w.tick) return;
    // The budget is checked AFTER `acc` has taken this frame's dt, never
    // before: a deferred ring must not lose elapsed time, or the front would
    // physically slow down under load instead of arriving a frame late.
    if (drainOverBudget()) return;
    const step = w.speed * w.acc;
    const r0 = w.r, r1 = Math.min(w.maxR, w.r + step);
    w.acc = 0;
    w.r = r1;
    try { sweepRing(w, r0, r1); } catch (e) {}
    // ---- THE THERMAL FRONT OUTRUNS THE BLAST FRONT --------------------
    // Blast radius scales as Y^0.33 and thermal as Y^0.41 (Glasstone &
    // Dolan), so at nuclear yield the two genuinely diverge and the IGNITION
    // zone is meaningfully WIDER than the destruction zone — at very high
    // yield a burn victim is out where the blast can do little more than
    // break windows. This is intentionally NOT painted as an outer ring;
    // world fires are the visual receipt. The wave carries `fire`
    // only as far as maxR, so the game's burn zone WAS its blast zone and
    // the two zones could never disagree.
    //
    // A row whose ignition zone reaches PAST its own blast reach gets one
    // extra sweep out there: amount ~0 (nothing that far out is knocked
    // down — that is the whole point) with the fire term intact. It IGNITES
    // without wounding, which is what a thermal pulse does, and it leaves
    // irregular world fires outside the flattened core instead of a fake
    // circular decal.
    // AS OF 2026-07-28 NO SHIPPING ROW TAKES THIS BRANCH: the nuke's
    // ignition radius (2,016 m) is now INSIDE its 1 psi reach (3,276 m),
    // so its thermal boundary acts as the ceiling in sweepRing instead.
    // The branch is kept because it is the correct handling of the other
    // case and a future high-yield row will take it — Y^0.41 vs Y^0.33
    // means ignition really does overtake blast as yield climbs. It is NOT
    // dead code pretending to be a feature: `thermal` is read on every
    // sweep either way, which is what stops it being a stat fiction.
    if (w.thermal > w.maxR && !w.burned && r1 >= w.maxR) {
      w.burned = true;
      if (CBZ.structure && CBZ.structure.sweep) {
        try {
          CBZ.structure.sweep(w.x, w.z, w.maxR, w.thermal, 0.001, {
            kind: w.kind, fire: w.fire * 0.5, by: w.by, byPlayer: w.byPlayer,
            waveId: w.id, y: w.y, dirx: 0, dirz: 0, radial: true,
          });
        } catch (e) {}
      }
    }
    if (r1 >= w.maxR) w.done = true;
  }

  /* THE FRAME. Same shared deadline the nuclear drains use (drainDeadline /
     drainOverBudget above), same rotation law: the ms budget can only stop the
     sweeps if whichever wave it stopped at is FIRST next frame, otherwise a
     two-wave frame would starve the same wave forever. The rotation is applied
     ONLY when the budget is on, so WAVE_DRAIN_BUDGET_MS = 0 keeps the legacy
     newest-first order byte for byte.

     Removal moved to a second pass because the loop no longer walks the array
     backwards: a wave's own car bill can cook off a car, which detonates,
     which queues (and at WAVE_MAX shifts) another wave WHILE we iterate — so
     the loop bounds-checks every index and refuses to step the same wave twice
     in one frame instead of relying on descending indices to absorb it. */
  function stepWaves(dt, sharedDeadline) {
    if (!waves.length) return;
    const budgetMs = Number(CBZ.CONFIG.WAVE_DRAIN_BUDGET_MS) || 0;
    const ownDeadline = budgetMs > 0 ? drainNow() + budgetMs : 0;
    drainDeadline = sharedDeadline > 0
      ? (ownDeadline > 0 ? Math.min(ownDeadline, sharedDeadline) : sharedDeadline)
      : ownDeadline;
    const n = waves.length;
    const start = (n - 1) + (budgetMs > 0 ? frameNo % n : 0);
    for (let k = 0; k < n; k++) {
      if (drainOverBudget()) break;      // the rest resume next frame, fronts intact
      const w = waves[(start - k) % n];
      if (!w || w._stepFrame === frameNo) continue;
      w._stepFrame = frameNo;
      stepWave(w, dt);
    }
    drainDeadline = 0;
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      if (w.done && !w.carQueue.length) waves.splice(i, 1);
    }
  }

  // Everything whose distance from ground zero falls in [r0, r1) is caught by
  // the front THIS tick. Linear falloff on the OUTER radius, so the edge of a
  // nuke's reach knocks you down and the middle of it does not.
  /* ---- the two helpers the graded sweep below asks -----------------------
     hash01: this repo's determinism primitive. A death must be identical on
     every client, so the casualty roll is a POSITION HASH and never
     Math.random. Degrades to Math.random only if seed.js is absent, which is
     single-player-only territory anyway.
     lethalFor: the ONE lethality answer. A row that declares
     `wave.lethal:"nuclear"` gets city/nukefx.js's researched USSBS curve;
     everything else gets the pre-2026-07-28 boolean, byte for byte, so this
     change cannot reach any warhead but the nuke. */
  function hash01(x, z, salt) {
    if (CBZ.hash01) { try { return CBZ.hash01(x, z, salt); } catch (e) {} }
    return Math.random();
  }
  function lethalFor(w, r) {
    if (w.lethal === "nuclear" && CBZ.nukeLethalAt) {
      try { return CBZ.nukeLethalAt(r, w.fireR || 126); } catch (e) {}
    }
    // legacy: the flat cliff at 0.75 * maxR
    return (1 - r / (w.maxR + 0.01)) > 0.25 ? 1 : 0;
  }
  function sweepRing(w, r0, r1) {
    const frac = 1 - r1 / (w.maxR + 0.01);            // 1 at ground zero -> 0 at the rim
    const bite = w.power * frac;
    if (bite <= 0.02) return;
    // the crowds in this band (entities/crowdstore.js: one pass, the same curve)
    if (CBZ.crowds && CBZ.crowds.ring && w.kind !== "nuke" && r1 > r0) {
      try { CBZ.crowds.ring(w.x, w.z, r0, r1, lethalFor(w, r1), { cause: "explosion", byPlayer: w.byPlayer, salt: (w.id | 0) + 0x63 }); } catch (e) {}
    }

    // (a) PEOPLE. Route through the shared blast-damage path the whole game
    //     already uses (crashfx.js's applyBlastDamage, reached via a tiny
    //     cosmetic-free cityExplosion) rather than re-implementing crowd/ped/
    //     cop/player iteration a second time. `noDamage:false` + power tuned
    //     to the ring's bite; radius is the ring band.
    //     WHY NOT a direct crowd sweep: because applyBlastDamage already
    //     encodes the lethal-core rule (0.55R) the owner tuned after filming
    //     "kills a huge amount of people", and duplicating it here would let
    //     the two drift apart. Reuse beats re-derive.
    if (CBZ.cityPeds && CBZ.cityKillPed) {
      const peds = CBZ.cityPeds;
      const paceKill = !!(CBZ.isMobileDevice && I.later);
      const cause = w.kind === "nuke" ? "nuclear blast" : "explosion";
      const killOpt = { fromX: w.x, fromZ: w.z, force: 14 * frac, fling: 10 * frac, byPlayer: w.byPlayer };
      let syncKilled = 0;
      const late = paceKill ? [] : null;
      const nPeds = peds.length;
      for (let i = 0; i < nPeds; i++) {
        const p = peds[i];
        if (!p || p.dead || !p.pos) continue;
        const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
        if (d < r0 || d >= r1) continue;
        const pk = lethalFor(w, d);
        if (pk > 0 && hash01(p.pos.x, p.pos.z, (w.id | 0) + 7) < pk) {
          if (!paceKill || syncKilled < 2) {
            try { CBZ.cityKillPed(p, killOpt, cause); } catch (e) {}
            syncKilled++;
          } else {
            late.push(p);
          }
        }
      }
      if (late && late.length) {
        for (let k = 0; k < late.length; k += 2) {
          const p0 = late[k], p1 = k + 1 < late.length ? late[k + 1] : null;
          I.later("ring.kill", function () {
            if (p0 && !p0.dead) try { CBZ.cityKillPed(p0, killOpt, cause); } catch (e) {}
            if (p1 && !p1.dead) try { CBZ.cityKillPed(p1, killOpt, cause); } catch (e) {}
          });
        }
      }
    }
    /* THE PLAYER IS NOT ROLLED FOR. A dice roll that silently ends a run is
       the worst thing this could do, so the researched fraction becomes a
       DAMAGE CURVE instead: 100% fatality means damage that will certainly
       kill an unarmoured player, 22% means a mauling you can survive with
       health, and the far rim stings. Same curve, honest gradient, and the
       player's own health/armour/shelter still decide the outcome. */
    const PL = CBZ.player;
    if (PL && !PL.dead && PL.pos && CBZ.cityHurtPlayer) {
      const d = Math.hypot(PL.pos.x - w.x, PL.pos.z - w.z);
      if (d >= r0 && d < r1) {
        const pk = lethalFor(w, d);
        const dmg = w.lethal ? Math.round(30 + 190 * pk) : Math.round(120 * frac);
        if (dmg > 0) { try { CBZ.cityHurtPlayer(dmg, w.x, w.z, w.kind === "nuke" ? "killed by a nuclear blast" : "caught in an explosion", false, null, false); } catch (e) {} }
      }
    }

    // (a2) VEHICLES. A blast wave that levels a district and leaves the parked
    //      cars showroom-fresh is the single loudest tell that nothing real
    //      happened. Nothing in the shared blast path touched them:
    //      crashfx.js's applyBlastDamage covers crowd/peds/cops/player and
    //      stops there, so the ONLY warhead in the game that ever hurt a car
    //      was the nuke, through a private 130 m loop hand-rolled inside
    //      city/strategic.js. That loop is now redundant — every wave-carrying
    //      warhead gets this, and strategic.js can delete its copy.
    //
    //      Routed through CBZ.cityDamageCar, which already owns the whole
    //      arc (engine HP -> smoke -> fire -> cook-off -> the kill bus for
    //      whoever was inside) and is already wrapped by armored.js and
    //      modshop.js for armour and mods. Re-deriving any of that here would
    //      be exactly the second implementation this file exists to prevent.
    //      Bounded: admission scans the roster once per ring; actual vehicle
    //      damage drains from the wave queue at 24/frame, so a nuke over a car
    //      park cannot spike a frame or silently spare cars past the old cap.
    //      SHARED BILLING (2026-07-27): the per-car work moved into `billCar`
    //      below so this ring pass and the near-field wrapper cannot disagree
    //      about what a blast does to a vehicle — and, more importantly, so a
    //      wave-carrying warhead cannot bill the same car TWICE (once at t=0
    //      through the fireball, again as its own ring rolls over the same
    //      metres). `w.carBlastId` is the detonation's identity; billCar
    //      refuses a second bite from it. Nothing about the ring band, the CAP
    //      or the 240*frac amount moved.
    if (CBZ.cityDamageCar && CBZ.cityCars && frac > 0.15) {
      const cars = CBZ.cityCars;
      for (let i = 0; i < cars.length; i++) {
        const cv = cars[i];
        if (!cv || cv.dead || !cv.pos) continue;
        const d = Math.hypot(cv.pos.x - w.x, cv.pos.z - w.z);
        if (d < r0 || d >= r1) continue;
        if (cv._impactWaveQueued === w.id) continue;
        cv._impactWaveQueued = w.id;
        w.carQueue.push({ cv: cv, frac: frac });
      }
    }

    // (b) STRUCTURE. The ring wounds every building it crosses, which is what
    //     turns a nuke from a light show into a levelled district. Delegated —
    //     one call, the ledger decides what stage that pushes each lot to.
    //
    //     SQUARED falloff here, linear above for people. That asymmetry is
    //     deliberate and is what gives the blast a readable SHAPE: buildings
    //     need several times a shop's capacity to come down, so a linear ramp
    //     would either level everything to the rim or leave the core standing.
    //     Squaring produces the three bands you actually want to fly over —
    //     flattened core, burning middle, scorched-but-standing edge — while
    //     people keep the gentler linear curve so the far rim still knocks
    //     them down rather than sparing them outright.
    const structR = Math.min(w.maxR, w.structR || w.maxR);
    if (r0 < structR && CBZ.structure && CBZ.structure.sweep) {
      try {
        /* THE IGNITION BOUNDARY IS A CEILING NOW, NOT ONLY A FLOOR — and
           this is a real fault the maxR retune exposed rather than caused.
           `thermal` was only ever read as "ignite BEYOND the reach", because
           for its whole life it was a multiple GREATER than 1 of a maxR that
           was really the collapse radius. maxR is now the 1 psi contour and
           the researched ignition radius (2,016 m) sits INSIDE it, so the
           branch below can no longer fire and the fire term would instead
           have carried ignition out to ~2,457 m — where the fire coefficient
           finally falls under structural.js's FIRE_IGNITE_MIN — a full
           kilometre past where a 16 kt burst can actually light anything.
           One expression fixes both readings: a row's `thermal` is now the
           edge of its ignition zone in EITHER direction. Rows that declare
           no thermal, or declare one outside their reach, are untouched. */
        // Structural falloff is measured against its own pressure contour,
        // not the wider glass/casualty reach. That keeps the researched 1 psi
        // outer wave without treating every broken window as a condemned lot.
        const sr1 = Math.min(r1, structR);
        const sfrac = 1 - sr1 / (structR + 0.01);
        CBZ.structure.sweep(w.x, w.z, r0, sr1,
          w.struct * w.power * sfrac * sfrac * (w.structK || 1), {
          kind: w.kind,
          fire: (w.thermal > 0 && sr1 > w.thermal) ? 0 : w.fire * sfrac,
          by: w.by, byPlayer: w.byPlayer,
          sudden: true,                     // a shock front is THE sudden load
          waveId: w.id,                     // one bite per building per wave
          // A nuclear band can admit scores of lots in one evaluation. The
          // ledger discovers them now but executes the hit/stage/fire work
          // through its bounded per-frame queue.
          defer: w.kind === "nuke",
          // Seat the ring at the DETONATION HEIGHT. structural.js restored a
          // height gate for exactly this ("an airburst 300 m up must not wound
          // every footprint beneath its ground projection") and then never
          // received the number, so the gate was dead on its only caller and
          // an airburst MOAB was damaging ground floors underneath it.
          y: w.y,
          dirx: 0, dirz: 0, radial: true,
        });
      } catch (e) {}
    }
  }

  I.waveCount = function () { return waves.length + nuclearFields.length; };
  I.waveState = function () {
    const out = waves.map(function (w) {
      return { kind: w.kind, r: +w.r.toFixed(1), maxR: +w.maxR.toFixed(1),
               structR: +(w.structR || w.maxR).toFixed(1), tick: w.tick,
               detonationId: w.carBlastId || 0, model: "ring" };
    });
    for (let i = 0; i < nuclearFields.length; i++) {
      const w = nuclearFields[i];
      out.push({ kind: w.kind, r: +w.r.toFixed(1), maxR: +w.maxR.toFixed(1),
        structR: +w.structR.toFixed(1), tick: 0,
        detonationId: w.detonationId || 0, model: "nuclear",
        t: +w.t.toFixed(3), arrival: +w.maxAt.toFixed(3) });
    }
    return out;
  };
  I.clearWaves = function () { waves.length = 0; nuclearFields.length = 0; rumble = null; };

  /* ============================================================
     LEGACY BRIDGE — migrate eight call sites without editing their files.

     `CBZ.cityDamageBuilding(x, y, z, power)` (city/buildings.js) is the
     pre-existing semi-consolidated building-damage entry: aircraft.js,
     playeraircraft.js, airtraffic.js, police.js, vehicles.js and crashfx.js
     all call it. Those files belong to other domains, so instead of editing
     them we WRAP the function, exactly the way buildings.js and demolition.js
     already wrap cityExplosion. Every one of those callers now feeds the
     shared structural ledger for free, with no edit and no behaviour change
     to what cityDamageBuilding itself draws.

     WRAPPER DISCIPLINE (CLAUDE.md, and the bug this repo has been bitten by):
     copy EVERY `*Wrapped` marker forward so a sibling's idempotence guard
     still holds, and make the added handler idempotent per event.
     ============================================================ */
  function wrapDamageBuilding() {
    const orig = CBZ.cityDamageBuilding;
    if (typeof orig !== "function" || orig._impactWrapped) return;
    const wrapped = function (x, y, z, power) {
      const r = orig.apply(this, arguments);
      if (CBZ.structure) {
        try {
          CBZ.structure.hit(x, y, z, (power || 1) * 1.0, { kind: "impact", legacy: true });
        } catch (e) {}
      }
      return r;
    };
    for (const k in orig) if (k.endsWith("Wrapped")) wrapped[k] = orig[k];
    wrapped._impactWrapped = true;
    CBZ.cityDamageBuilding = wrapped;
  }

  /* ------------------------------------------------------------------
     BLAST SCOPE — why the legacy bridge has to know a blast is in flight.

     Almost every cityDamageBuilding call in the game is the COSMETIC PARTNER
     of a blast that the ledger is already counting:

       cityExplosion(...)                      <- one rocket
         -> [buildings.js blastBuildings wrap] -> cityDamageBuilding(...)   (a)
         -> [demolition.js onBlast wrap]        -> structure.sweep(...)      (b)

     (a) and (b) are the SAME rocket. Letting both through makes every warhead
     stronger than its table row says, which is exactly the kind of silent
     drift the consolidation exists to kill.

     A timestamp/proximity heuristic cannot fix this, because the wrap chain
     runs (a) BEFORE (b) — at the moment the legacy call arrives there is
     nothing yet to dedupe against. So instead we mark the SCOPE: wrap both
     blast entry points purely to raise a re-entrancy depth for the duration
     of the call, and have structure.hit drop `legacy` hits while it is up.
     The bridge then does only what it was built for — catching the callers
     that stand ALONE (a car ramming a storefront, an ambient plane clipping a
     roof), which is where the eight-call-sites-for-free win actually lives.

     Depth, not a boolean: blasts nest (a chain detonation inside a blast
     handler), and a boolean would be cleared by the inner one.
     WRAPPER DISCIPLINE: every `*Wrapped` marker is copied forward, and the
     wrapper adds no behaviour of its own beyond the counter, so it is safe at
     any position in the chain.
     ------------------------------------------------------------------ */
  function wrapBlastScope(name) {
    const orig = CBZ[name];
    if (typeof orig !== "function" || orig._impactScopeWrapped) return;
    const wrapped = function () {
      blastDepth++;
      lastBlastFrame = frameNo;
      try { return orig.apply(this, arguments); }
      finally { blastDepth--; if (blastDepth < 0) blastDepth = 0; }
    };
    for (const k in orig) if (k.endsWith("Wrapped")) wrapped[k] = orig[k];
    wrapped._impactScopeWrapped = true;
    CBZ[name] = wrapped;
  }

  /* ============================================================
     THE 8TH WRAPPER — EVERY BLAST REACHES THE CARS.

     OWNER: "make cars blow up realistically."

     The census that preceded this found that `applyBlastDamage` (crashfx.js) —
     the shared path EVERY explosion in the game funnels its people-damage
     through — iterates crowd, peds, cops, the player and player-built pieces,
     and then stops. It has never touched `CBZ.cityCars`. So an RPG could land
     between two parked cars, kill everyone on the pavement, carve the wall
     behind them, and leave both cars showroom-fresh; the only warheads that
     ever hurt a vehicle were the three rows carrying a `wave` (nuke, MOAB, a
     falling airliner), through the ring pass in sweepRing above.

     THIS IS A WRAPPER AND NOT A CALL IN `detonate` ON PURPOSE. Half the
     explosions in this game do not come through the bus and never will —
     police C4, a scripted set-piece, a mod, anything a future file writes
     against `cityExplosion` because that is the primitive it found first.
     Wrapping the two primitives is what makes the coupling TOTAL without
     editing a file this domain does not own — the same reasoning
     `wrapDamageBuilding` above is built on, and the same reasoning
     aircraftimpact.js's wrapBoom uses.

     THE EXPLOSION-WRAPPER LAW (CLAUDE.md), all three clauses honoured below:
       * a FRESH marker (`_carBlastWrapped`) so no sibling's guard is aliased;
       * EVERY `*Wrapped` marker copied forward, so a sibling that installs
         after us (armored.js at 54.3) still fails its own idempotence test;
       * a per-event idempotency tag (`opts._carSeen`, demolition.js's
         `_demoSeen` idiom verbatim) plus the per-car `_carBlastId` stamp, so a
         chain that has been layered twice bills a car exactly once.
     ============================================================ */
  let carBlastSeq = 0;      // identity of the detonation currently being drawn
  let pendingCarId = 0;     // handed from detonate() to the composer, synchronously
  const CAR_CAP = 24;       // vehicles billed per blast (sweepRing's own number)
  const CAR_FUSE_CAP = 14;  // cars allowed to be cooking off at the same time

  // How many vehicles are already on fire. This is the hard stop on a chain
  // reaction: past it a blast still WRECKS the cars it reaches, it just stops
  // lighting new ones, so a nuke over a multi-storey car park cannot turn into
  // an unbounded cascade of detonations queued against each other.
  function carsCooking() {
    const cars = CBZ.cityCars;
    if (!cars) return 0;
    let n = 0;
    for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (c && c._onFire && !c._exploded) n++; }
    return n;
  }

  /* ONE CAR, ONE BLAST. Shared by the near-field wrapper and sweepRing's ring
     pass so the two can never drift, and so a wave-carrying warhead cannot
     bill the same vehicle in both.
       amount  engine-HP points, already distance-scaled by the caller
       o.sev   0..1 severity, drives the crater and the ignition roll
       o.ignite 0..1 chance this blast lights the car outright (the row's `fire`)
     Everything goes through CBZ.cityDamageCar / cityCarIgnite — never a raw
     `.hp -=` — so armour (armored.js), mods (modshop.js), the smoke/fire/cook
     ladder and the kill bus for whoever is inside all still apply. */
  let carSweepDepth = 0;
  /* A BLAST'S CARS ARE BILLED UNDER A BUDGET, NOT ALL IN ITS FRAME.
     One bill is a dent (crashdeform un-shares and deforms the body), crazed
     glass, the engine ladder and maybe a fire, and for a car whose body is
     not built (vehicles.js: a phone's parked car past the fog has SHED it; a
     car placed out of sight never had one) cityDamageCar's wakeCar first
     builds the whole body and seats its occupants: tens of ms each on the
     phone profile. A sweep bills up to CAR_CAP of them, so a bomb among
     parked cars held its updater for 90-230 ms a blast (strategic.js, bombs
     from 320 m: every car under a B-2 is asleep and shed) and a tank shell
     among cars for 339 ms (aircraft.js's missile pool carries the shell).
     Now a frame spends BILL_MS on bills: cars that have a body are billed at
     once until that is spent; the rest queue and are billed by the tick
     below, bodies first, under the same budget (always at least one a frame).
     A car with no body always queues: nothing was drawn there to see it wait.
     A queued car billed again (the next bomb of the stick) takes both in one
     bill, so the queue is never longer than the cars there are. Same damage,
     same fires, same kills; the far side of a big sweep lands a few frames
     later. CONFIG.BLAST_CAR_PACE = false bills everything in the blast's
     frame as before. CBZ.impact.carBills counts what happened. */
  if (CBZ.CONFIG.BLAST_CAR_PACE == null) CBZ.CONFIG.BLAST_CAR_PACE = true;
  const BILL_MS = CBZ.deviceClass === "phone" ? 1.5 : (CBZ.isMobileDevice ? 2 : 12);
  const billQ = [], billLate = [];      // waiting: cars with a body / cars with none
  let billQi = 0, billFrame = -1, billSpent = 0;
  const billStat = { now: 0, queued: 0, merged: 0, late: 0, dropped: 0, wokeBody: 0, pending: 0, maxPending: 0, maxBillMs: 0, maxDrainMs: 0 };
  const _drainBudget = { n: 0 };
  I.carBills = billStat;
  function billApply(cv, amount, o) {
    const t0 = performance.now(), noBody = !!cv._deferred;
    if (noBody && /nuclear/.test(o.cause || "") && CBZ.cityBlastCarUnbuilt && CBZ.cityBlastCarUnbuilt(cv, amount, o)) return;
    carSweepDepth++;
    try { billCarInner(cv, amount, o); }
    finally { carSweepDepth--; if (carSweepDepth < 0) carSweepDepth = 0; }
    const ms = performance.now() - t0;
    billSpent += ms;
    if (ms > billStat.maxBillMs) billStat.maxBillMs = +ms.toFixed(1);
    if (noBody) billStat.wokeBody++;
  }
  function billQueue(cv, amount, o) {
    const e = cv._billWait;
    if (e) {                              // already waiting: one bill for both blasts, the harder one's bearing
      e.amount += amount; billStat.merged++;
      if (o.sev > e.o.sev) { e.o.sev = o.sev; e.o.x = o.x; e.o.y = o.y; e.o.z = o.z; e.o.cause = o.cause; }
      if (o.ignite > e.o.ignite) e.o.ignite = o.ignite;
      if (o.byPlayer) e.o.byPlayer = true;
      return;
    }
    const q = { cv: cv, amount: amount, o: { x: o.x, y: o.y, z: o.z, byPlayer: !!o.byPlayer, sev: o.sev, ignite: o.ignite, budget: _drainBudget, cause: o.cause } };
    cv._billWait = q;
    (cv._deferred ? billLate : billQ).push(q);
    billStat.queued++;
    billStat.pending = (billQ.length - billQi) + billLate.length;
    if (billStat.pending > billStat.maxPending) billStat.maxPending = billStat.pending;
  }
  /* A CAR NOBODY HAS SEEN YET is billed when its look is made. The one longest in line has all hands at its look
     (vehicles.js overdue: only if a second and a half of steps have not finished it is the rest made at once); the others
     wait behind it. Each of them had four seconds by the wall clock, and on a slow machine that was twenty steps: 371 ms. */
  function nextLate() {
    for (let i = 0; i < billLate.length; i++) {
      const cv = billLate[i].cv;
      if (cv._deferred && !cv.dead && CBZ.cityCarLookReady && !CBZ.cityCarLookReady(cv.model, true) && (i || !CBZ.cityCarOverdue(cv))) continue;
      return billLate.splice(i, 1)[0];
    }
    return null;
  }
  function billDrain(sharedDeadline) {
    if (billQi >= billQ.length && !billLate.length) return;
    const t0 = performance.now();
    let n = 0;
    if (billFrame !== frameNo) { billFrame = frameNo; billSpent = 0; }     // (what this spends, a blast later in the frame does not spend again)
    _drainBudget.n = Math.max(0, CAR_FUSE_CAP - carsCooking());
    for (;;) {
      if (n && (performance.now() - t0 >= BILL_MS || (sharedDeadline && drainNow() >= sharedDeadline))) break;
      const q = billQi < billQ.length ? billQ[billQi++] : nextLate();
      if (!q) break;
      const cv = q.cv;
      cv._billWait = null;
      // gone since the blast (burnt out, scrapped, streamed away): nothing to bill
      if (cv.dead || cv._exploded || cv._husk || !cv.pos || !cv.group || !cv.group.parent) { billStat.dropped++; continue; }
      billApply(cv, q.amount, q.o); billStat.late++; n++;
    }
    if (billQi >= billQ.length) { billQ.length = 0; billQi = 0; }
    billStat.pending = (billQ.length - billQi) + billLate.length;
    const ms = performance.now() - t0;
    if (ms > billStat.maxDrainMs) billStat.maxDrainMs = +ms.toFixed(1);
  }
  function billForget() {
    for (let i = billQi; i < billQ.length; i++) billQ[i].cv._billWait = null;
    for (let i = 0; i < billLate.length; i++) billLate[i].cv._billWait = null;
    billQ.length = billLate.length = 0; billQi = 0; billStat.pending = 0;
  }
  /* WHAT A BLAST LEAVES TO THE NEXT FRAMES (CBZ.impact.later).
     A blast's own frame draws the flash and settles who it hurt. What it
     BUILDS is not owed in that frame: the hole in the ground (a shaft's wall,
     rim and dish are five new geometries and a sweep of the scene), the street
     furniture breaking into pieces, the far people it reaches being made
     whole to die. Each of those hands its work here as a named job and the
     tick below runs them in order under WORK_MS a frame, always at least one,
     so a stick of thirty bombs is thirty frames of one hole each instead of
     one frame of five. Nothing is skipped: the same holes, pieces and deaths,
     a frame or a few later, behind the fireball that is already on screen.
     Each consumer has its own flag (BLAST_CRATER_PACE, BLAST_PROP_PACE,
     BLAST_RECORD_PACE); with a flag off its work runs in the blast's frame as
     before. later() answers false when the job must run now (another world:
     its lists are not this tick's to hold). CBZ.impact.work counts. */
  const WORK_MS = CBZ.deviceClass === "phone" ? 1.5 : (CBZ.isMobileDevice ? 2 : 8);
  const laterQ = [];
  let laterQi = 0;
  const workStat = { queued: 0, ran: 0, dropped: 0, pending: 0, maxPending: 0, maxJobMs: 0, maxJob: "", maxDrainMs: 0 };
  I.work = workStat;
  I.later = function (name, fn) {
    if (typeof fn !== "function") return false;
    if (CBZ.game && CBZ.game.mode !== "city") return false;
    laterQ.push(name, fn);
    workStat.queued++;
    workStat.pending = (laterQ.length - laterQi) >> 1;
    if (workStat.pending > workStat.maxPending) workStat.maxPending = workStat.pending;
    return true;
  };
  function laterDrain(sharedDeadline) {
    const t0 = performance.now();
    let n = 0;
    while (laterQi < laterQ.length) {
      if (n && (performance.now() - t0 >= WORK_MS || (sharedDeadline && drainNow() >= sharedDeadline))) break;
      const name = laterQ[laterQi], fn = laterQ[laterQi + 1];
      laterQ[laterQi] = laterQ[laterQi + 1] = null; laterQi += 2;
      const tj = performance.now();
      try { fn(); } catch (e) { /* a job never breaks the tick */ }
      const ms = stage("later." + name, tj);
      if (ms > workStat.maxJobMs) { workStat.maxJobMs = +ms.toFixed(1); workStat.maxJob = name; }
      workStat.ran++; n++;
    }
    if (laterQi >= laterQ.length) { laterQ.length = 0; laterQi = 0; }
    workStat.pending = (laterQ.length - laterQi) >> 1;
    const ms = performance.now() - t0;
    if (ms > workStat.maxDrainMs) workStat.maxDrainMs = +ms.toFixed(1);
  }
  function laterForget() {
    workStat.dropped += (laterQ.length - laterQi) >> 1;
    laterQ.length = 0; laterQi = 0; workStat.pending = 0;
  }
  function billCar(cv, blastId, amount, o) {
    if (!cv || cv.dead || cv._exploded || cv._husk || !cv.pos) return false;
    if (!CBZ.cityDamageCar) return false;
    if (blastId && cv._carBlastId === blastId) return false;     // already billed by this detonation
    if (blastId) cv._carBlastId = blastId;
    if (CBZ.CONFIG.BLAST_CAR_PACE !== false) {
      if (billFrame !== frameNo) { billFrame = frameNo; billSpent = 0; }
      if (cv._billWait || cv._deferred || billSpent >= BILL_MS) { billQueue(cv, amount, o); return true; }
    }
    billApply(cv, amount, o); billStat.now++;
    return true;
  }
  // THE DEPTH LIVES ON billCar, not on the sweep, so BOTH entries are covered:
  // the near-field wrapper and the wave's ring pass. Damaging a car can cook it
  // off, a cook-off is a detonation, and a detonation re-enters the wrapper —
  // so without this a chain could recurse on the STACK instead of travelling
  // through each car's fuse. (It matters most on the CAR_COOKOFF_V2-off
  // degrade path, where a drained car still pops in the same frame.)
  function billCarInner(cv, amount, o) {
    const sev = Math.max(0, Math.min(1, o.sev == null ? 1 : o.sev));
    // (1) THE DENT. A car that "took blast damage" and is still geometrically
    //     pristine is a number, not an event — so the same vertex crater the
    //     crash path stamps goes on, driven from the blast bearing, and with
    //     it the whole consequence ladder crashdeform already owns (hood
    //     sprung, door hanging, glass crazed, wheel splayed, chassis bent).
    if (CBZ.cityCarImpact && sev > 0.08) {
      let ux = cv.pos.x - o.x, uz = cv.pos.z - o.z;
      const ul = Math.hypot(ux, uz);
      if (ul > 1e-3) { ux /= ul; uz /= ul; } else { ux = 0; uz = 1; }
      const half = ((cv.dims && cv.dims.width) || 2) * 0.5;
      try {
        CBZ.cityCarImpact(cv,
          { x: cv.pos.x - ux * half, y: 0.95, z: cv.pos.z - uz * half },
          { x: ux, y: -0.15, z: uz },                    // the metal moves AWAY from the blast
          Math.min(34, 4 + sev * 30),
          { vel: { x: -ux * 6 * sev, z: -uz * 6 * sev }, soon: true });      // (the metal follows a panel at a time: crashdeform.js)
      } catch (e) {}
    }
    // (2) THE GLASS. A pressure wave takes the windows before it takes the
    //     panels; the crater ladder only crazes glass once a panel is deeply
    //     caved, which is right for a kerb scrape and wrong for an overpressure.
    if (sev > 0.3 && CBZ.cityCarFrost) { try { CBZ.cityCarFrost(cv); } catch (e) {} }
    // (3) THE DAMAGE. `blast: true` is what tells vehicles.js this is
    //     overpressure and not a rifle round — a drained engine then cooks off
    //     on a short jittered fuse instead of popping in the same frame, which
    //     is the whole difference between one explosion and a rolling cascade.
    try {
      CBZ.cityDamageCar(cv, amount, {
        byPlayer: !!o.byPlayer, blast: true,
        fromX: o.x, fromZ: o.z,
        cause: o.cause || "explosion",
      });
    } catch (e) {}
    // (4) THE FIRE. Fuel-carrying ordnance lights what it does not kill. Rolled
    //     against the row's own `fire`, scaled by severity, and refused once
    //     the concurrent-cook budget is spent — `o.budget` is a live counter
    //     the caller seeds from carsCooking() once, so the cap holds ACROSS a
    //     whole sweep and not just per car.
    if (o.ignite > 0 && !cv._onFire && !cv.dead && CBZ.cityCarIgnite &&
        (!o.budget || o.budget.n > 0) && Math.random() < o.ignite * sev) {
      if (o.budget) o.budget.n--;
      try { CBZ.cityCarIgnite(cv, !!o.byPlayer); } catch (e) {}
    }
  }
  I.billCar = billCar;                 // probes read this; nothing else calls it

  // The near-field pass: every car inside the blast's own effective radius.
  // SQUARED falloff, deliberately — linear would flatten every car out to the
  // rim and leave no readable shape. An RPG (power 1.9, radius 13 => R 24.7 m)
  // therefore cooks off what is within ~10 m, heavily wounds to ~15 m, and
  // dents to ~20 m, which is the gradient a real blast leaves in a car park.
  const _fuseBudget = { n: 0 };            // hoisted: no per-blast allocation
  function carSweep(x, y, z, opts, defRadius, blastId) {
    const cars = CBZ.cityCars;
    if (!cars || !cars.length) return 0;
    // NO NESTED SWEEPS — see the depth block on billCar above. A 24-wide
    // fan-out that can re-enter itself is a frame-killer and, on the
    // CAR_COOKOFF_V2-off path, an unbounded one.
    if (carSweepDepth > 0) return 0;
    const row = opts && opts.ordnance ? TABLE[opts.ordnance] : null;
    const power = (opts && opts.power) || 1;
    // A car fireball can remain broad and readable without pretending its fuel
    // tank can detonate another vehicle across a lane or through a one-car gap.
    // `carRadius` is a final centre-to-centre coupling limit, not the legacy
    // radius*power blast footprint. Five metres still reaches a genuinely
    // adjacent parked car; the old saloon footprint reached about 7.5 m and a
    // large van reached farther still.
    const R = row && row.carRadius > 0
      ? row.carRadius
      : ((opts && opts.radius) || defRadius) * power;
    if (!(R > 0.5)) return 0;
    // A legacy blast declares no ordnance row; 0.10 is between the shaped
    // charge (0.05) and the fuel-carrying rows, i.e. the honest average of the
    // things that reach this path without a name.
    const fire = row ? row.fire : 0.10;
    const byPlayer = !!(opts && opts.byPlayer);
    _fuseBudget.n = Math.max(0, CAR_FUSE_CAP - carsCooking());
    const bill = {
      x: x, y: y, z: z, byPlayer: byPlayer, sev: 1, ignite: fire,
      budget: _fuseBudget,
      cause: row && row.id === "carcook" ? "burned in the car" : "explosion",
    };
    let hurt = 0;
    for (let i = 0; i < cars.length && hurt < CAR_CAP; i++) {
      const cv = cars[i];
      if (!cv || cv.dead || cv._exploded || !cv.pos) continue;
      const dx = cv.pos.x - x, dz = cv.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d >= R) continue;
      bill.sev = 1 - d / R;
      if (billCar(cv, blastId, 150 * power * bill.sev * bill.sev, bill)) hurt++;
    }
    return hurt;
  }

  function wrapCarBlast(name, defRadius) {
    const orig = CBZ[name];
    if (typeof orig !== "function" || orig._carBlastWrapped) return;
    const wrapped = function (x, z, opts) {
      const r = orig.apply(this, arguments);
      try {
        if (CBZ.cityCars &&
            (!CBZ.game || CBZ.game.mode === "city") &&
            !(opts && (opts.noDamage || opts._carSeen))) {
          if (opts) opts._carSeen = true;          // one blast, one bill (demolition's idiom)
          // A blast with no `ordnance` tag never came through CBZ.detonate.
          // Counted, not refused — see CBZ.blastAudit().unrowed.
          if (!(opts && opts.ordnance) && unrowedBlasts < 1e9) unrowedBlasts++;
          const y = opts && opts.y != null ? opts.y : 1.0;
          const tV = performance.now();
          carSweep(x, y, z, opts || {}, defRadius, pendingCarId || (++carBlastSeq));
          stage("carSweep", tV);
        }
      } catch (e) { /* a coupling failure must never break the shared blast chain */ }
      return r;
    };
    for (const k in orig) if (/Wrapped$/.test(k)) wrapped[k] = orig[k];
    wrapped._carBlastWrapped = true;
    CBZ[name] = wrapped;
  }

  /* ============================================================
     TICK. Order 34.4 — immediately BEFORE city/demolition.js's 34.5, so a
     wave that condemns a lot this frame is acted on by the demolition phase
     ticker in the SAME frame rather than one frame late. Early-outs to a
     couple of length checks when nothing is exploding.
     ============================================================ */
  if (CBZ.onUpdate) CBZ.onUpdate(34.4, function (dt) {
    // Lazy, idempotent installs. 34.4 sits AFTER buildings.js's own wrap
    // (order 0.01) and BEFORE demolition.js's (34.5), which is exactly the
    // position the scope needs: it must enclose buildings.js's
    // structuralBlast -> cityDamageBuilding call, and must NOT enclose
    // demolition.js's onBlast (which is a real, wanted accumulation).
    frameNo++;                            // drives the one-frame legacy-bridge window
    wrapDamageBuilding();
    wrapBlastScope("cityExplosion");
    wrapBlastScope("cityAirstrikeExplosion");
    // The vehicle coupling installs AFTER the scope wraps and is therefore
    // OUTSIDE them, which is what we want: it runs once the whole legacy chain
    // (buildings' structuralBlast, demolition's onBlast, the armour coupling)
    // has finished, so a car it cooks off cannot re-enter a half-finished
    // blast. The defaults mirror each primitive's own `opts.radius ||` value
    // in crashfx.js, so a caller that omits a radius gets the same R the
    // fireball itself used.
    wrapCarBlast("cityExplosion", 6);
    wrapCarBlast("cityAirstrikeExplosion", 12);
    const tBus0 = (CBZ.isMobileDevice || (CBZ.net && CBZ.net.active)) ? drainNow() : 0;
    const busDeadline = tBus0 ? tBus0 + 3.5 : 0;
    const busOver = function () { return !!(busDeadline && drainNow() >= busDeadline); };
    const waveFirst = !!(tBus0 && (frameNo & 1));
    if (!waveFirst) {
      // the cars the last blasts left waiting (see billCar); another world's cars are not billed here
      if (billQ.length || billLate.length) { if (!CBZ.game || CBZ.game.mode === "city") billDrain(busDeadline); else billForget(); }
      // the work the last blasts left for later frames (see CBZ.impact.later)
      if (laterQ.length && !busOver()) { if (!CBZ.game || CBZ.game.mode === "city") laterDrain(busDeadline); else laterForget(); }
    }
    if (waves.length || nuclearFields.length || rumble) {
      const d = dt > 0.25 ? 0.25 : dt;      // spike-cap: a stalled frame must not teleport the front
      if (tBus0 && (frameNo & 2)) {
        stepNuclearFields(d, busDeadline);
        if (!busOver()) stepWaves(d, busDeadline);
      } else {
        if (!busOver() || waveFirst) stepWaves(d, busDeadline);
        stepNuclearFields(d, busDeadline);
      }
      stepRumble(d);
    }
    if (waveFirst) {
      if (!busOver() && (billQ.length || billLate.length)) { if (!CBZ.game || CBZ.game.mode === "city") billDrain(busDeadline); else billForget(); }
      if (!busOver() && laterQ.length) { if (!CBZ.game || CBZ.game.mode === "city") laterDrain(busDeadline); else laterForget(); }
    }
  });

  /* ============================================================
     CBZ.impactAudit() — THE RATCHET (BLOCK LAW rule 5).

     Counts the structural-damage ACCUMULATORS in the game that are still
     independent of the shared ledger. Each one is a place where "how hurt is
     this building" is tracked separately and can therefore disagree with the
     others. Before this change there were three:

       1. city/demolition.js  `hp`      Map<lot, number>      -> MIGRATED
       2. city/fracture.js    `wounds`  Map<"b|face", score>  -> MIGRATED
       3. city/buildings.js   `wallDmg` Map<collider, rec>    -> still separate
          (per-WALL cosmetic escalation; buildings.js is owned by another
          domain, so it is the remaining legacy entry and the next target)

     A migrated file drops its `_legacyAccum` marker; this counter goes down.
     Pin it in tools/math-gate.mjs's PASS block at its current value. It may
     only ever DECREASE — copying CBZ.treeAudit()'s contract exactly.
     ============================================================ */
  CBZ.impactAudit = function () {
    // demolition.js's hp Map and fracture.js's facade wounds are DELETED (the
    // charge law + structural.js are the only books). What remains is
    // buildings.js's per-wall wound map for non-blast hits (rams, gunfire).
    let n = 0;
    if (CBZ._cityWoundWallRec) n++;
    return n;
  };

  /* ============================================================
     CBZ.blastAudit() — THE RATCHET FOR "EVERY PAYLOAD SPEAKS THE BUS".

     `impactAudit` counts duplicated structural LEDGERS. This counts duplicated
     ORDNANCE: the call sites that still hand-roll a power/radius pair straight
     into cityExplosion instead of naming a table row.

     ADOPTION IS DECLARED AT LOAD, NOT ON THE FIRST TRIGGER PULL — the same
     discipline city/playeraircraft.js's `CBZ.ordnanceSite` uses, and for the
     same reason: the audit must report what the world is WIRED with, not what
     has happened to be fired since boot. A migrated file's whole cost is one
     line next to its detonation:

         (CBZ.ordnanceBusSites = CBZ.ordnanceBusSites || []).push("fps:rocket");

     AN ARRAY AND NOT A FUNCTION, deliberately: index.html loads this file at
     754 and FOUR of the six migrated callers (fpsmode, aircraft,
     vehicles, playeraircraft) load BEFORE it. A `CBZ.ordnanceBusSite(...)`
     call at their load time would have found `undefined` and silently
     declared nothing, and the audit would have read a confident, wrong zero —
     which is precisely the "an audit nobody has executed is not a
     measurement" failure CLAUDE.md keeps catching. A plain array a caller
     creates-or-appends is order-free by construction.

     FIELDS
       busKinds       rows in the ordnance table
       busAdopted     declared sites, of KNOWN_SITES
       handRolled     KNOWN_SITES that have NOT declared. **MAY ONLY GO DOWN.**
       unrowed        blasts seen by the vehicle wrapper carrying no `ordnance`
                      tag since boot — the LIVE version of the same question,
                      and the one that catches a site nobody remembered to add
                      to KNOWN_SITES. Non-zero is not automatically a failure
                      (police C4, scripted set-pieces and mods legitimately
                      reach the primitives directly) but it is the number to
                      look at when asking "what is still not on the bus".
       carsCoupled    both blast primitives carry the vehicle wrapper
       husks          burnt-out car wrecks currently standing in the world
       chainDepthCap  how deep a cook-off cascade may nest ON THE STACK (1 —
                      chains travel through fuses, i.e. through TIME)
       wrappers       how many modules are layered on cityExplosion right now
     ============================================================ */
  const BUS_SITES = Object.create(null);
  let unrowedBlasts = 0;
  // The six hand-rolled detonations this domain owns. fpsmode's 40 mm grenade
  // launcher is deliberately NOT a seventh: it is byte-identical to the rocket
  // (weapon-data gives both 1.9/13) and shares the exact same `w.explosive`
  // branch, so one declaration covers both weapons and inventing a second id
  // would flatter the count.
  const KNOWN_SITES = ["fps:rocket", "combat:grenade", "armor:tank-fallback",
                       "air:missile-pool", "air:player-missile-fallback", "vehicles:carcook"];
  I.site = CBZ.ordnanceBusSite = function (id, kind) {
    if (id) BUS_SITES[id] = kind || true;
  };
  function drainSites() {
    const q = CBZ.ordnanceBusSites;
    if (!q || !q.length) return;
    for (let i = 0; i < q.length; i++) if (q[i]) BUS_SITES[q[i]] = true;
  }
  drainSites();                       // the four callers that load before us
  CBZ.blastAudit = function () {
    drainSites();                     // ...and anything declared since (idempotent)
    let adopted = 0;
    for (let i = 0; i < KNOWN_SITES.length; i++) if (BUS_SITES[KNOWN_SITES[i]]) adopted++;
    let wrappers = 0;
    const be = CBZ.cityExplosion;
    if (be) for (const k in be) if (/Wrapped$/.test(k)) wrappers++;
    return {
      busKinds: Object.keys(TABLE).length,
      busAdopted: adopted,
      handRolled: KNOWN_SITES.length - adopted,
      unrowed: unrowedBlasts,
      carsCoupled: !!(CBZ.cityExplosion && CBZ.cityExplosion._carBlastWrapped &&
                      CBZ.cityAirstrikeExplosion && CBZ.cityAirstrikeExplosion._carBlastWrapped),
      husks: CBZ.cityCarHusks ? CBZ.cityCarHusks() : 0,
      chainDepthCap: 1,
      wrappers: wrappers,
      sites: Object.keys(BUS_SITES),
    };
  };

  /* ============================================================
     DEV/QA surface — read live bus state from a CDP probe without rendering.
     (CLAUDE.md's closed loop is math over live state; these are the numbers.)
     ============================================================ */
  // What a given shot is actually worth, without firing it. This is the number
  // to read from a probe when asking "why did/didn't that tower come down".
  I.priceOf = function (kind, opts) {
    const row = TABLE[kind];
    if (!row) return null;
    opts = opts || {};
    const kin = kineticMul(row, opts);
    const us = (opts.scale > 0 ? +opts.scale : 1);
    const fx = us * (kin ? kin.pow : 1), st = us * (kin ? kin.str : 1);
    return {
      kind: kind, E: kin ? Math.round(kin.E) : 0,
      tnt: kin ? +(kin.E / TNT_J).toFixed(2) : 0,
      fxScale: +fx.toFixed(3), strScale: +st.toFixed(3),
      charge: row.charge > 0 ? +(row.charge * us * us * us).toFixed(2) : 0,
      amount: row.charge > 0 && CBZ.blastLaw
        ? +CBZ.blastLaw.deposit(row.charge * us * us * us).toFixed(2)
        : +(row.struct * row.power * st).toFixed(2),
      law: row.charge > 0 && CBZ.blastLaw ? CBZ.blastLaw.outcome(row.charge * us * us * us,
        { wall: { thick: 0.4, shaped: !!row.shaped, jetPen: row.jetPen || 0 } }) : null,
      fireball: +(row.radius * row.power * fx).toFixed(1),
      pen: +(row.pen * (kin ? Math.min(2.2, kin.pow) : 1)).toFixed(2),
      severWidth: +severOf(row, opts, kin).toFixed(2),
      reach: row.wave ? +(row.wave.maxR * fx).toFixed(1) : 0,
    };
  };

  I.debug = function () {
    return {
      rows: Object.keys(TABLE).length,
      kineticRows: Object.keys(TABLE).filter(function (k) { return TABLE[k].refE > 0; }),
      composers: Object.keys(COMPOSERS),
      waves: I.waveState(),
      rumble: I.rumbling(),
      audit: CBZ.impactAudit(),
    };
  };
})();
