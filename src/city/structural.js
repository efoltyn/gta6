/* ============================================================
   city/structural.js — THE BUILDING STRUCTURAL LEDGER.

   OWNER BRIEF: "buildings when hit with a plane should have much more real
   reaction." The reaction was missing because damage had no MEMORY and no
   SHAPE. A blast carved a hole and the building went back to being a box; a
   jet flew into a tower and produced the same fireball as a burning taxi.

   This file gives a building a STATE that survives the hit and escalates:

     0 INTACT     nothing has touched it
     1 SCARRED    scorch, cracks, blown glass — cosmetic memory
     2 WOUNDED    real carved holes; the facade is open to the interior
     3 BURNING    fire has taken hold on one or more floors and is SPREADING;
                  fire is what converts a survivable hit into a fatal one,
                  exactly as in the real sequence (NIST: fireproofing stripped
                  by the impact, steel softens, floors sag)
     4 CRITICAL   load path failing. The bays around the wound are carved
                  open too and their own wall lies on the pavement in pieces.
                  The last beat where it is still standing.
     5 COLLAPSING the catastrophe, choreographed by city/collapse.js in
                  whatever grammar this building's material calls for
     6 RUBBLE     handed to city/demolition.js, which already owns the
                  aftermath calendar (rubble -> cleared -> scaffold -> rebuilt)

   ------------------------------------------------------------------
   WHAT THIS REPLACES (BLOCK LAW rule 3 — >=3 real consumers migrated):
   There were THREE independent "how hurt is this building" accumulators that
   could not see each other, so a building could be riddled with holes on one
   system's books and pristine on another's:

     city/demolition.js  hp      Map<lot, number>       -> delegates here
     city/fracture.js    wounds  Map<"bkey|face", n>    -> delegates here
     city/buildings.js   wallDmg Map<collider, rec>     -> still separate
                                 (per-wall cosmetic; another domain owns it)

   Plus every caller of CBZ.cityDamageBuilding is migrated for free by the
   wrapper in systems/impactbus.js. CBZ.impactAudit() counts what is left.
   ------------------------------------------------------------------

   RESEARCH THIS IMPLEMENTS (and what it deliberately does NOT):
   • Red Faction Geo-Mod 2.0's insight, cheaply: collapse is decided by a
     LOAD-PATH check (does the intact structure below still carry the mass
     above?), not by a fracture simulation. Ours is O(storeys) arithmetic over
     a per-floor integrity array — a few dozen adds, not a solver.
   • Teardown's author deliberately REFUSED global structural simulation
     because it takes control away from the player. We agree: a building only
     collapses when damage genuinely crosses its capacity, never ambiently.
   • Battlefield/Frostbite + Control: the collapse itself is a mesh swap
     hidden behind a dust curtain, not a rigid-body sim. This repo has no
     rigid-body engine and does not want one. The real building is batch-hidden
     at the exact frame the dust reaches full occlusion and a proxy performs
     the fall. THE PROXY AND THE FALL ARE city/collapse.js's — see that file
     for why the old one (ten flat grey boxes, one motion for every building
     in the game) was the thing that made a well-timed collapse read as fake.
   • Far Cry 2's fire model: a coarse cell automaton (here: one cell per
     FLOOR), wind-biased spread, finite burn lifetime, and cumulative heat
     exposure that eventually flips a floor's load-bearing flag.
   • NIST/Bazant numbers: collapse front at ~2/3 free-fall acceleration,
     visible tilt before the drop, air jets punching out BELOW the front.

   PERFORMANCE ENVELOPE (the brief says levelling a district must not kill a
   low-end machine):
   • The ledger only ever holds lots that have actually been hit.
   • Fire ticks at 4 Hz, not per frame, and only over burning floors.
   • Concurrent collapses are hard-capped (CBZ.qScale 1..4). Over the cap, a
     condemned building SNAPS straight to rubble through demolition.js — the
     same end state, no animation. Nothing queues up unbounded.
   • The proxy shell allocates no geometry at all (city/collapse.js scales one
     shared unit box) and no materials (every colour is a CBZ.cmat cache hit);
     a whole district coming down is bounded by the concurrency cap, not by
     district size.
   • Every particle call routes into crashfx.js's already-pooled, already-
     capped systems. This file adds no new particle pool.

   DETERMINISM: the ledger is runtime state, not generation, so FX may use
   Math.random. Anything that must agree across clients (which lot, which
   stage, the rubble pile itself) is coordinate-keyed and delegated to
   demolition.js, whose ledger already serialises and net-replays.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  if (CBZ.structure) return;                       // idempotent family guard

  CBZ.CONFIG = CBZ.CONFIG || {};

  /* ============================================================
     TUNING — every magic number in one block, with its reason.
     ============================================================ */
  // Capacity of a building, in the same damage units systems/impactbus.js
  // emits (struct * power). Calibrated so the pre-existing feel is preserved:
  // demolition.js's old curve was `2 + storeys*1.2 + (w*d)/300` against a raw
  // `power * prox` per blast. Our rows multiply struct*power, so an RPG
  // (2.0*1.9 = 3.8) still needs ~3 hits on a shop and ~6 on a fat block.
  /* EVERY NUMBER IN HERE IS DERIVED FROM b, AND b IS NOT ALWAYS COMPLETE.

     MEASURED, 2026-08-29: eighteen rockets into the base of the city's tallest
     tower (52 storeys, 166 m) left it at `cap: NaN, storeys: 1, floors: [NaN],
     collapsible: false`. The lot that `lotAt` resolved carries a building
     record with no `storeys`, so this expression returned NaN — and NaN is not
     a wrong number here, it is a DISABLED BUILDING: `bite = amount / cap` is
     NaN, the first hit writes NaN into the floor array, every later comparison
     against a threshold is false, `loadPathFailure` can never fire, and the
     tower burns forever at stage BURNING without ever being condemned. Two
     other NaN traps in this file are already written up (the `Math.floor()||0`
     seat guard and the `|| 12` height guard in beginCollapse); this is the
     third and it was silently switching off the whole feature for exactly the
     buildings the feature exists for.
     Derive what is missing rather than propagating NaN. */
  function storeysOf(b) {
    const st = Math.round(+b.storeys);
    if (st > 0) return st;
    const h = +b.h, fh = +b.FH > 0 ? +b.FH : 3.2;
    const fromH = Math.round(h / fh);
    return fromH > 0 ? fromH : 1;
  }
  function planOf(b) {
    const w = +b.w > 0 ? +b.w : 10, d = +b.d > 0 ? +b.d : 10;
    return w * d;
  }
  function capacityOf(b) {
    return 12 + storeysOf(b) * 7 + planOf(b) / 26;
  }

  /* A HOUSE IS A HOUSE BEFORE ITS SHELL STANDS. In a streamed world most of the
     ledger's lots are a record only: a name, a door, its storeys, and the parcel
     job (lot.job, core/citystream.js) that raises the shell when somebody comes
     near. Such a record has no ox, no oz and no h, and a shop's has no w or d:
     every distance taken from one was NaN, and NaN passed for "in reach" and for
     "amount zero" alike. A nuclear weapon dropped from an aeroplane, with nothing
     built below, therefore hurt no house of the town under it; whoever respawned
     there had the whole town, rooms and furniture, raised round him, intact. (And
     a ring wave anywhere put its damage on every unbuilt house in the country.)
       boxOf     what stands on a lot or will, in the shell's own words: the record
                 itself once it has had a shell, else the box its parcel will fill.
                 null: nobody has said what comes there
       hasShell  its shell is there now: to be cut, hidden, walked round in
       raising   its parcel is being put up at this moment, a piece a frame: what
                 is to happen to it waits until it stands
     What falls without a shell falls as a record: its heap lies there, the parcel
     leaves the lot out (city/towngen.js buildShell), and no wall, room or cut of
     it is ever made. */
  const PLANS = new WeakMap();
  function boxOf(lot) {
    const b = lot && lot.building;
    if (!b) return null;
    if (Number.isFinite(b.ox) && Number.isFinite(b.oz) && b.w > 0 && b.d > 0) return b;
    if (!lot.job || hasShell(lot)) return null;
    let q = PLANS.get(b);
    if (q) return q;
    if (!lot.demolished && lot.job.state !== "queued" && lot.job.state !== "building") return null;      // (its parcel stands, and left it empty)
    const F = b.far || {}, st = storeysOf(b), FH = +b.FH > 0 ? +b.FH : +F.fh > 0 ? +F.fh : 3.2;
    const num = function (v, e) { return Number.isFinite(v) ? v : e; };
    q = { plan: true, ox: num(b.x, lot.cx), oz: num(b.z, lot.cz), w: b.w > 0 ? b.w : lot.w, d: b.d > 0 ? b.d : lot.d,
      h: b.h > 0 ? b.h : st * FH, storeys: st, FH: FH, oy: lot.street && lot.street.yLot || 0,
      wallColor: F.color != null ? F.color : b.farWall, masonry: F.masonry || null, isHouse: !!(F.isHouse || b.isHouse) };
    if (!Number.isFinite(q.ox) || !Number.isFinite(q.oz) || !(q.w > 0) || !(q.d > 0)) return null;
    PLANS.set(b, q);
    return q;
  }
  function hasShell(lot) {
    const g = lot && lot.building && lot.building.group;
    return !!g && !(g.userData && g.userData._cbzFreed);
  }
  const raising = function (lot) { return !!(lot && lot.job && lot.job.state === "building"); };

  const STAGE = { INTACT: 0, SCARRED: 1, WOUNDED: 2, BURNING: 3, CRITICAL: 4, COLLAPSING: 5, RUBBLE: 6 };
  // Stage thresholds as a fraction of capacity. Wide bands on purpose: most
  // hits should visibly move the building without condemning it.
  const T_SCARRED = 0.08, T_WOUNDED = 0.30, T_CRITICAL = 0.72;
  // THE TELL: seconds of creak, sway and dust before anything moves. The
  // player gets this long to understand what is about to happen, which is what
  // makes the collapse read as a consequence rather than as a cut. The city
  // wants a full beat here; the disaster island passes ~0.3, because its quake
  // has been shaking the world for ten seconds already.
  const PRESHUDDER = 2.6;
  // The fall itself — its acceleration, its duration, its settle — belongs to
  // city/collapse.js now, along with the grammar that decides its SHAPE. This
  // file kept only the number it actually owns: how long the building spends
  // telling you.
  // Fire: one cell per floor. Far Cry 2 model — finite lifetime, neighbour
  // ignition, wind bias, cumulative structural exposure.
  const FIRE_TICK = 0.25;       // 4 Hz
  const FIRE_LIFE = 260;        // seconds a floor burns before it is spent (its rooms one after another: city/roomfire.js)
  const FIRE_WAS = 55;          // ... and what its drain on the structure was priced for
  const FIRE_SPREAD = 42;       // seconds of burning before a neighbour floor lights: the flames have to lick its windows
  const FIRE_STRUCT_DPS = 0.55; // structural damage per second per burning floor
  // Fire alone tops out at 85% of capacity, so the frac route can never be the
  // thing fire condemns a building by. Fire kills through the LOAD PATH or not
  // at all — which is both the real mechanism and the one the player can read.
  const FIRE_MAX_FRACTION = 0.85;
  // WHAT STARTS A FIRE. Below this, ordnance wounds but never ignites.
  // The line is physical and deliberate: fuel-carrying and incendiary warheads
  // (bomb .30, jdam .35, moab .60, carcook .25, buster .25, meteor .50, and
  // every aircraft crash row .55-1.0) set buildings alight; shaped charges and
  // kinetic rounds (grenade .05, tank .05, c4 .10, rpg .12, missile .15,
  // airstrike .20) do not. Without this line EVERY warhead in the table lit a
  // fire, and since fire drains the load path, every single C4 charge silently
  // condemned its building ~25s later. That is a balance rewrite by accident.
  const FIRE_IGNITE_MIN = 0.25;
  // Per-floor integrity lost per unit of damage fraction. THE CRITICAL NUMBER:
  // collapse is decided by loadPathFailure() over this array, NOT by the
  // damage total, so this is what actually sets "how many rockets".
  //   1-storey shop  (cap 22.8): legacy RPG = 11.4 -> bite .50 -> .275/hit.
  //   4-storey block (cap 55.4): legacy RPG          -> bite .21 -> .113/hit.
  // At 0.55 the load path survives longer than the damage total does, so
  // ORDNANCE condemns through `frac >= 1` (2 rockets for a shop, 5 for a
  // block — the pre-migration feel) and the load path is reserved for what it
  // actually models: the slow, wide integrity loss of FIRE. At the original
  // 2.2 a single rocket flattened a shop and two flattened a block.
  const IMPACT_INTEGRITY = 0.55;
  // A floor that has lost this much of itself cannot carry what is above it,
  // regardless of how little that is. Without the floor, `above*0.42` makes
  // high floors almost unfailable (a floor 3/4 up carries 25% of the tower, so
  // it would need to reach 10% integrity), which is exactly backwards for the
  // plane-strike case — the real failure is AT the impact floor.
  const LOADPATH_FLOOR = 0.35;

  /* ---- DISPROPORTIONATE COLLAPSE (the rule that gives a strike its SHAPE) --
     Engineering's own distinction, and the single most useful thing the
     research turned up: losing a member is NOT the same as losing a building.
     Codes since Murrah require an ALTERNATE LOAD PATH — remove one column and
     the neighbours take the load, the damage ARRESTS, and nothing else
     happens. Collapse is called "disproportionate" precisely when it does not
     arrest, and whether it arrests comes down to one thing: how much mass is
     above the failure versus how much structure is left to catch it.

     NIST's number for the real case: an intact floor system can absorb the
     SUDDEN arrival of about 6 floors' worth of load (about 11 if applied
     gradually — a dynamic amplification factor near 1.8). Fewer than that and
     it holds.

     WHAT THIS BUYS THE PLAYER, and it is the whole reason it is here: WHERE
     you hit a tower now matters. Clip the top four floors of the 52-storey
     flagship and you wound it — fire, sag, a shed facade, a permanent scar,
     but it stands, because four floors cannot overwhelm forty-eight. Put the
     same plane through floor 20 and there is nothing underneath that can catch
     what is above, and the whole thing comes down. That is a decision the
     player gets to make with a control stick, out of one arithmetic rule.

     The `max(2, ...)` floor keeps the pre-existing feel of small buildings
     exactly as it was: a one-storey shop can never be felled through the load
     path (only by out-damaging its capacity outright, which is the "two
     rockets for a shop" tuning), while a two-storey with its ground floor gone
     drops, as it should.
  ------------------------------------------------------------------------- */
  /* ---- DYNAMIC AMPLIFICATION (why a strike is worse than the same load) ---
     The other half of NIST's finding, and the reason `sudden` exists. The
     SAME load applied suddenly is roughly TWICE as destructive as one applied
     gradually: their intact floor system absorbs about 6 floors' worth
     arriving all at once, against about 11 applied slowly. Ratio 11/6 = 1.83.

     This is what separates a plane from a fire, physically and in play. Fire
     is the gradual load: it drains integrity for a minute and tests against
     the static threshold. A strike is the sudden one: everything above arrives
     on the surviving columns in a fraction of a second and they are judged
     against a bar nearly twice as high. It is why an airframe that removes
     "only" 61% of a floor's cross-section still condemns a 52-storey tower,
     while a fire that has quietly eaten the same 61% has not yet.

     Applied ONLY on the evaluation triggered by a sudden load. A later fire
     tick re-evaluates the same building against the static bar, which is
     correct: the shock is a moment, not a property.
  ------------------------------------------------------------------------- */
  const DYNAMIC_AMP = 1.83;

  const DISPROP_FLOORS = 6;
  function disproportionate(n, i) {
    const above = n - i;
    return above >= Math.max(2, Math.min(DISPROP_FLOORS, Math.ceil(n * 0.5)));
  }

  /* ---- SEVER (the kinetic cross-section cut) -----------------------------
     `opts.sever` is the fraction of the struck floor's load-bearing width the
     projectile physically removed — pure geometry, priced by
     systems/impactbus.js from the projectile's frontal width and its energy.
     A 34 m wingspan through a 44 m tower is ~0.7, which is the right
     neighbourhood: NIST found the real impact severed roughly two thirds of
     the impacted face's perimeter columns.

     A sever takes the floor straight past its failure threshold — that is what
     "the columns are gone" means, and clamping it back to the edge would make
     the number a lie. What stops the tower dropping in the same frame is not
     the sever, it is the YIELD below.
  ------------------------------------------------------------------------- */
  const SEVER_CRITICAL = 0.35;  // a cut this deep is visibly a catastrophe THIS instant

  /* ---- THE YIELD (why the tower stands there burning) --------------------
     An overloaded steel floor does not fail the instant its capacity is
     exceeded. It CREEPS: it sags, it pulls the perimeter inward, and it holds
     — for a long time — while it heats. That is not a game concession, it is
     the only full-scale observation anyone has: both towers absorbed their
     impact and STOOD, one for 56 minutes and one for 102, and the recorded
     mechanism was floor trusses sagging over two feet and dragging the
     perimeter columns in until THEY buckled.

     So the load path failing is a VERDICT, not an event. We latch how long the
     structure has left the moment it goes over, and the building spends that
     time visibly dying: burning, groaning, shedding, sagging. That wait is the
     drama. Deleting it would not make the feature bigger, it would make it a
     cut to black.

     Time left is set by HOW FAR past the edge it went, squared, so the shape
     is right at both ends:
       * a MOAB or a nuke leaves nothing of the floor (overload ~1) -> ~0 s,
         it goes now, which is what those weapons are for;
       * an airliner into a tower (overload ~0.33) -> ~30 s of catastrophe;
       * a fire that creeps a floor barely over the line (overload ~0.05) ->
         over a minute of sag before anything happens.

     LATCHED, not recomputed. Fire steadily eating the same floor does NOT
     shorten a countdown already running — the creep time was set by the
     initial overload. Only a NEW sudden load (a second plane, a bomb into the
     wound) re-latches, and then only downward. Without the latch, the fire
     that makes the arc dramatic would also collapse it to a couple of seconds.
  ------------------------------------------------------------------------- */
  const YIELD_MAX = 70;         // seconds a floor can creep when it is barely over the line

  /* ============================================================
     LEDGER
     rec = {
       lot, b,                 the lot and its building
       dmg, cap,               accumulated damage / capacity
       stage,                  STAGE.*
       floors: Float32Array,   per-floor integrity 1..0 (load-path model)
       fires: [{f, t, spread}] burning floors
       fireDmg,                damage fire has contributed so far (capped)
       wound: {x,y,z,nx,nz},   the worst wound — where the collapse initiates
       by,                     who is credited for the eventual collapse
       t,                      seconds in the current stage
       shell,                  the collapse proxy group (stage 5 only)
     }
     Keyed by the lot object itself (stable for the world's lifetime) with a
     coordinate key mirrored in for the net/save side, matching demolition.js's
     addressing so the two ledgers agree on identity.
     ============================================================ */
  const ledger = new Map();          // lot -> rec
  // Active subsets. The old tickers walked the ENTIRE damaged ledger every
  // frame to find countdowns and every 0.25 s to find fires. A nuclear wave
  // leaves thousands of scarred-but-inactive records, turning one event into a
  // permanent world-scan tax. Sets make cost follow active work instead.
  const yielding = new Set();        // recs with a live collapse countdown
  const burningRecs = new Set();     // recs with one or more live floor fires
  const collapsing = [];             // active collapse choreographies
  // Buildings condemned while the animated-collapse cap was full. Drained a
  // few per frame (see drainCondemned) so levelling a district costs a steady
  // trickle of geometry rather than one catastrophic frame.
  //
  // THE ARRAY STAYS (drainCondemned's nearest-first scan + swap-remove needs
  // indexable order); the Set is a pure MEMBERSHIP MIRROR. beginCollapse's
  // dedup used to be `condemned.indexOf(rec) < 0`, an O(n) scan on every push —
  // O(n^2) over a district nuke, which is exactly the shape that queues here
  // (a 329-lot city empties into this array a few hundred entries deep). Every
  // add/remove below keeps the two in lockstep; the Set is never iterated.
  const condemned = [];
  const condemnedSet = new Set();
  // A nuclear ring can discover a whole block in one admission pass. Discovery
  // is cheap; S.hit is not (ledger allocation, fire, stage FX and possible
  // condemnation). Deferred batches preserve the exact radial admission and
  // amount while limiting execution to a fixed number per frame.
  const deferredSweeps = [];
  let deferredSweepHead = 0, deferredSweepCount = 0;
  const deferredByWave = new Map();       // waveId -> Set<lot>, prevents re-queue while pending
  const S = (CBZ.structure = {});
  S.boxOf = boxOf; S.hasShell = hasShell; S.raising = raising;
  S.storeysOf = storeysOf;      // probes ask "what does the ledger think this is"
  S.STAGE = STAGE;
  S.onStage = null;                  // fn(rec, stage) — mission/HUD seam
  S.onCollapse = null;               // fn({x, z, lot, by, storeys}) — mission seam
  S.onFall = null;                   // fn(lot, floor, wound, controlled) — it cannot stand, and begins to fall (net/networld.js)

  function arena() { return CBZ.city && (CBZ.city.arena || CBZ.city); }
  function inCity() { return CBZ.game && CBZ.game.mode === "city"; }
  function maxCollapses() { return Math.max(1, Math.round(CBZ.qScale ? CBZ.qScale(1, 4) : 3)); }

  // Buildings that must never pancake — landmark tier, player infrastructure,
  // story anchors. They still take every other stage: holes, fire, sag, a
  // shed facade. They just do not come down.
  //
  // THIS PREDICATE MUST MIRROR city/demolition.js's `eligible()` EXACTLY.
  // finishCollapse() hands the lot to demolition.destroy() to lay the rubble
  // and run the rebuild calendar; if demolition refuses a lot we already
  // batch-hid, the block would be left as an invisible hole in the world with
  // no pile and no rebuild. The helipad/hangar/park exclusions below are
  // demolition's, copied verbatim so the two can never disagree.
  //
  // THE STOREY CAP WAS THE BUG THAT KILLED THE OWNER'S HEADLINE FEATURE.
  // This file hardcoded 11 to mirror what demolition.js hardcoded. demolition
  // has since been fixed to read CBZ.CONFIG.DEMO_MAX_STOREYS (default 64) — and
  // this mirror was left at 11, so the two disagreed and the ONLY buildings a
  // player would ever deliberately fly a plane into were exactly the ones that
  // could not be felled: the 52-storey mega-tower, the 15-storey island twins,
  // every office block over eleven floors. A plane into a skyscraper produced a
  // fireball, a fire, a sagging CRITICAL stage... and then nothing, forever.
  //
  // Read the SAME config value, live, every call — not a load-time copy — so a
  // `?cfg_DEMO_MAX_STOREYS=11` URL revert restores the old behaviour in BOTH
  // files at once and the two can never drift again.
  function maxCollapseStoreys() {
    const v = CBZ.CONFIG.DEMO_MAX_STOREYS;
    return (typeof v === "number" && v > 0) ? v : 64;
  }
  function collapsible(lot) {
    const b = lot && lot.building;
    // demolition.destroy() refuses outright when its master flag is off. If we
    // condemned a lot anyway we would batch-hide a building nobody will ever
    // lay rubble for or rebuild — a permanent invisible hole. Mirror the gate.
    if (!CBZ.CONFIG.CITY_DEMOLITION) return false;
    // (its shell, or the parcel that will raise one: see boxOf)
    if (!b || !(hasShell(lot) ? b.colliders && b.colliders.length : lot.job && boxOf(lot))) return false;
    if (b.storeys > maxCollapseStoreys()) return false;      // landmark tier, per demolition.js's own gate
    // Mirrors demolition.js's DEMO_LANDMARKS gate exactly. Same reason as the
    // storey cap above: this predicate and demolition's `eligible()` MUST agree
    // or we batch-hide a building demolition then refuses to lay rubble for.
    // The helipad/hangar refusal was the second exemption keeping the 52-storey
    // flagship — the one building this whole feature exists for — immune.
    if (!CBZ.CONFIG.DEMO_LANDMARKS && (b.helipad || b.hangar)) return false;
    if (lot.kind === "park") return false;
    if (lot.demolished) return false;
    if (CBZ.cityDemolition && CBZ.cityDemolition.has && CBZ.cityDemolition.has(lot)) return false;
    return true;
  }
  // ... and there is a shell of it to be cut (a wall opened, a slice taken out, a machine through it)
  const stands = function (lot) { return hasShell(lot) && !raising(lot); };
  const cuttable = function (lot) { return collapsible(lot) && stands(lot); };

  /* ============================================================
     LOT RESOLUTION — "what did this hit?"
     A blast at (x, z) belongs to the building whose XZ footprint it is inside
     or nearest to, within a margin. This is the same box-distance test
     demolition.js used, lifted here so there is exactly ONE answer to the
     question in the codebase.
     ============================================================ */
  // LOTS THAT ARE NOT THE ARENA'S: a metro building promoted out of its
  // merged tile into a real shell (city/metro_promote.js) registers its lot
  // here, so every blast, fire and collapse finds it the same way.
  S.extraLots = [];
  /* EVERY LOT THE LEDGER CAN HOLD: the arena's own, its ANNEX (the tower
     district east of downtown lives there: a 38-storey block on the annex was
     invisible to every blast, fire and plane strike because this file only
     ever walked A.lots), and the promoted metro lots. One list, rebuilt only
     when one of the three changes length — every walker below reads it. */
  let _allSig = "", _all = [], _allE = [];
  function allLots() {
    const A = arena();
    const L0 = (A && A.lots) || [];
    const L1 = (A && A.annex && Array.isArray(A.annex.lots)) ? A.annex.lots : null;
    const XL = S.extraLots;
    const sig = L0.length + ":" + (L1 ? L1.length : 0) + ":" + XL.length + ":" + (A && A.root ? A.root.uuid : "");
    // (a town let go and built again has as many lots as before, and none of them the same)
    const e0 = L0[0], e1 = L0[L0.length - 1], e2 = XL[XL.length - 1];
    const a0 = L1 && L1[0], a1 = L1 && L1[L1.length - 1];
    if (sig !== _allSig || e0 !== _allE[0] || e1 !== _allE[1] || e2 !== _allE[2] ||
        a0 !== _allE[3] || a1 !== _allE[4] || XL[0] !== _allE[5]) {
      _allSig = sig; _allE = [e0, e1, e2, a0, a1, XL[0]];
      _all = L0.slice();
      if (L1) for (let i = 0; i < L1.length; i++) _all.push(L1[i]);
      for (let i = 0; i < XL.length; i++) _all.push(XL[i]);
    }
    return _all;
  }
  S.allLots = allLots;
  // a point in the frame of a house that stands across the axes (b.frameYaw), about its middle
  const _t2 = { x: 0, z: 0 };
  function turned(b, dx, dz) {
    const a = +b.frameYaw || 0;
    if (!a) { _t2.x = dx; _t2.z = dz; return _t2; }
    const c = Math.cos(a), s = Math.sin(a);
    _t2.x = dx * c - dz * s; _t2.z = dx * s + dz * c;
    return _t2;
  }
  function lotAt(x, z, margin) {
    const LL = allLots();
    if (!LL.length) return null;
    margin = margin == null ? 3 : margin;
    let best = null, bd = 1e9;
    for (let i = 0; i < LL.length; i++) {
      const lot = LL[i], b = lot.demolished ? null : boxOf(lot);
      if (!b) continue;
      const t = turned(b, x - b.ox, z - b.oz), dx = Math.max(0, Math.abs(t.x) - b.w / 2), dz = Math.max(0, Math.abs(t.z) - b.d / 2);
      const d = Math.hypot(dx, dz);
      if (!(d >= 0) || d > margin || d >= bd) continue;
      bd = d; best = lot;
    }
    return best;
  }
  S.lotAt = lotAt;

  // Geometry only. The host uses this exact projection to check a reported
  // building footprint even when its own renderer has no shell for it.
  function surfaceContact(b, x, y, z, W) {
    const gy = b.gy || 0;
    const t = turned(b, x - b.ox, z - b.oz), tx = t.x, tz = t.z, dx = Math.abs(tx) - b.w / 2, dz = Math.abs(tz) - b.d / 2;
    const dy = y - gy - (b.h || storeysOf(b) * (b.FH || 3.2));
    if (y < gy - 0.5 || Math.hypot(Math.max(dx,0), Math.max(dy,0), Math.max(dz,0)) > 0.85) return null;
    const normal = dy >= Math.max(dx,dz) ? { x: 0, y: 1, z: 0 } :
      dx > dz ? { x: Math.sign(tx), y: 0, z: 0 } : { x: 0, y: 0, z: Math.sign(tz) };
    if (b.frameYaw && !normal.y) { const c = Math.cos(b.frameYaw), s = Math.sin(b.frameYaw), nx = normal.x, nz = normal.z; normal.x = nx * c + nz * s; normal.z = -nx * s + nz * c; }
    const radius = Math.min(7, 0.75 + CBZ.blastLaw.frameR(W) * 1.32);
    return { normal, radius };
  }
  S.surfaceContact = surfaceContact;

  // Give the cut mesh sole ownership of direct impacts, including while its
  // first cut is queued. The ledger still handles fire, credit and rebuilding.
  S.impactSurface = function (x, y, z, W, opts) {
    if (!inCity() || !CBZ.CONFIG.COLLAPSE_V2 || !CBZ.collapse || !CBZ.blastLaw) return null;
    const lot = opts.lot || lotAt(x, z, 0.85);
    if (!cuttable(lot)) {
      // A travelling player can be in a streamed district the host has never
      // visited. Retain the host's own impact parameters only for an absent
      // shell. A local refusal (landmark, demolition, etc.) remains final.
      if (!hasShell(lot) && !lot?.demolished && !lot?.building?._tornDown)
        CBZ.net?.missingSurface?.(x, y, z, W, opts);
      return null;
    }
    const b = lot.building, contact = surfaceContact(b, x, y, z, W);
    if (!contact) return null;
    const { normal, radius } = contact;
    const hit = CBZ.collapse.damage(b, { x, y, z }, radius, 4.2 * W, normal, { direct: true, W: W, ke: opts.ke || 0, dirx: opts.dirx, dirz: opts.dirz, door: !!opts.contact });
    if (!hit) return null;
    const color = b.wallColor;
    return { lot, normal, surface: typeof color === "number" ?
      [(color >> 16 & 255)/255, (color >> 8 & 255)/255, (color & 255)/255] : null };
  };

  /* WHAT A ROUND IS GOING TO HIT, or a gun is laid on, or a tank rolls at: the
     first building down the line is cut before anything touches it
     (collapse.js prepare). A box test on the lots' footprints, no colliders. */
  S.aimAt = function (x, y, z, dx, dy, dz, reach) {
    if (!inCity() || !CBZ.collapse || !CBZ.collapse.prepare) return null;
    const h = wayTo(x, y, z, dx, dy, dz, reach || 300, 0), best = h && h.lot;
    if (best && cuttable(best)) CBZ.collapse.prepare(best.building, h.y, 2);
    return best;
  };

  /* AN AEROPLANE COMES (city/aircraftimpact.js): the house on its way is cut in
     slices before it is there (airAhead, called again and again), and at contact
     it takes the machine's own shape (airHit; city/collapse.js C.air). */
  S.airAhead = function (x, y, z, dx, dy, dz, o) {
    if (!inCity() || !CBZ.collapse || !CBZ.collapse.prepare) return null;
    const v = Math.max(20, o && o.v || 80), hit = wayTo(x, y, z, dx, dy, dz, v * 3.5, Math.min(6, (o && o.fus || 3) * 0.6));
    if (!hit || !cuttable(hit.lot)) return null;
    CBZ.collapse.prepare(hit.lot.building, hit.y, (o && o.fus || 0) > 2.6 ? 6 : 1.5, 1, true);
    return { lot: hit.lot, t: hit.d / v };
  };
  // (o.own: his own, and nobody else's page has it: S.onStrike(lot, o) tells them, net/netseen.js. o.told: theirs, told to
  //  me; o.old: and long ago: the hole, without its fire)
  S.onStrike = null;
  S.airHit = function (lot, o) {
    if (!inCity() || !CBZ.collapse || !CBZ.collapse.air) return null;
    if (o.own && lot && typeof S.onStrike === "function") { try { S.onStrike(lot, o); } catch (e) {} }
    const here = cuttable(lot); if (!here && !(o.told && collapsible(lot))) return null;
    const b = here ? lot.building : boxOf(lot), q = Object.assign({}, o), rec = recFor(lot), FH = b.FH || 3.2, fl = Math.max(0, Math.floor((o.y - (b.gy || 0) - 0.2) / FH));
    const r = here ? CBZ.collapse.air(b, q) : null; if (here && !r) return null;
    const big = o.cls !== "small" && o.cls !== "heli", l = Math.hypot(o.dx, o.dz) || 1;
    if (here) rec.cutMesh = true; if (o.byPlayer) rec.byPlayer = true;
    /* WHETHER IT STANDS. A steel tower that takes an airliner stands, and burns. Whether the fire brings the part above down is
       settled by the place (every client the same), one in five, and not before the floors have burned for some minutes. */
    const again = !!rec.air;
    rec.air = { fl: fl, until: clock + (big ? 150 : 1e9), fall: clock + 170 + 130 * (CBZ.hash01 ? CBZ.hash01(b.oz, b.ox + fl, 0x5a1d) : 0.5), proof: !big || !again && (CBZ.hash01 ? CBZ.hash01(b.ox + fl, b.oz, 0x5a1c) : 0.5) > 0.2 };
    if (o.old) rec.air.proof = true;
    rec.wound = { x: o.x, y: o.y, z: o.z, nx: o.dx / l, nz: o.dz / l, floor: fl, amount: 1e3, depth: Math.min(20, (r ? r.through : Math.min(b.w, b.d)) * 0.6) };
    if (!r || o.old) return null;
    const fuel = o.fuel != null ? o.fuel : 0;
    if (fuel > 20 || big) for (const k of big ? [0, 1, -1] : [0]) { ignite(rec, fl + k, { x: o.x + o.dx / l * 3, z: o.z + o.dz / l * 3, hot: true, exit: big ? r.exit : null }); }
    // what the wind takes out of an open floor: paper for a minute and more, a sheet of the front now and then
    if (big) for (let i = 0; i < 26; i++) embers.push({ at: 0.3 + i * (1.2 + i * 0.09), rain: true, x: o.x, y: o.y, z: o.z, nx: -o.dx / l, nz: -o.dz / l, ex: r.through < 60 && i % 2 ? r.exit : null, n: i < 4 ? 40 : 9, t: 0.1 });
    return { through: r.through, exit: big && r.through < 60 ? r.exit : null, open: r.ready ? 0.12 : 0.9 };
  };
  function rain(e) {
    const q = e.ex, s = q ? -1 : 1, x = q ? q[0] : e.x, y = q ? q[1] : e.y, z = q ? q[2] : e.z, nx = e.nx * s, nz = e.nz * s, a = (Math.random() - 0.5) * 18, X = x + nx * 1.2 - nz * a, Z = z + nz * 1.2 + nx * a;
    // (the paper is the aircraft's own one mesh of light things, city/airfire.js)
    if (CBZ.airFire && CBZ.airFire.loose) CBZ.airFire.loose({ x: X, y: y, z: Z, vx: nx * 3, vz: nz * 3, n: CBZ.deviceClass === "phone" ? Math.ceil(e.n / 3) : e.n, spread: 7, what: "office" });
    if (CBZ.debris && CBZ.debris.chips) { CBZ.debris.chips(X, y, Z, { kind: "glass", count: 6, power: 0.7, dir: { x: nx, y: 0, z: nz }, spread: 5, dust: false }); if (Math.random() < 0.5) CBZ.debris.chips(X, y - 1, Z, { kind: "metal", shape: "plate", color: 0x5a5752, count: 1, size: 0.9, power: 0.6, dir: { x: nx, y: 0, z: nz }, dust: false }); }
  }
  // the first house down a line, and how far it is
  function wayTo(x, y, z, dx, dy, dz, reach, fat) {
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; let best = null, bt = reach; const LL = allLots();
    for (let i = 0; i < LL.length; i++) {
      const b = LL[i].building; if (!b || LL[i].demolished || !hasShell(LL[i])) continue;
      const hw = (b.w || 10) / 2 + fat, hd = (b.d || 10) / 2 + fat; let ox = b.ox - x, oz = b.oz - z, ux = dx, uz = dz;
      if (ox * dx + oz * dz < -hw - hd || Math.abs(ox * dz - oz * dx) > hw + hd) continue;
      if (b.frameYaw) { let t = turned(b, ox, oz); ox = t.x; oz = t.z; t = turned(b, dx, dz); ux = t.x; uz = t.z; }
      let a = 0, e = bt; for (const q of [[ux, ox - hw, ox + hw], [uz, oz - hd, oz + hd]]) { if (Math.abs(q[0]) < 1e-6) { if (q[1] > 0 || q[2] < 0) e = -1; continue; } const p = q[1] / q[0], r = q[2] / q[0]; a = Math.max(a, Math.min(p, r)); e = Math.min(e, Math.max(p, r)); }
      if (e < a || a >= bt) continue; const h = y + dy * a; if (h > (b.gy || 0) + (b.h || 12) + fat || h < (b.gy || 0) - 2) continue; bt = a; best = LL[i];
    }
    return best ? { lot: best, d: bt, y: y + dy * bt } : null;
  }

  /* A MACHINE AGAINST A HOUSE. (x, z) where its nose is, (dx, dz) the way it
     goes; o = { mass kg, v m/s, w, h m, byPlayer, push }. The share of its speed
     it keeps; 0: the wall holds it; -1: it holds it while the house is being cut. */
  S.ram = function (x, y, z, dx, dz, o) {
    if (!inCity() || !CBZ.collapse || !CBZ.collapse.ram) return 0;
    const lot = lotAt(x + dx * 0.4, z + dz * 0.4, 0.9);
    if (!lot || !cuttable(lot) || o.only && !o.only._cbzS && lot.building.colliders.indexOf(o.only) < 0) return 0;      // (only: a low thing, if it is a part of that house and not a planter before it)
    const k = CBZ.collapse.ram(lot.building, { x: x, y: y, z: z }, dx, dz, { w: o.w, h: o.h, mass: o.mass / 1000, v: Math.abs(o.v), push: o.push, F: o.F, E: o.E, out: o.out });
    if (k == null) return -1;
    if (!(k > 0) || k === 1) return k;
    const rec = recFor(lot);
    rec.cutMesh = true;
    S.hit(x, y + 1, z, Math.min(9, 0.9 * Math.sqrt(0.0005 * o.mass * o.v * o.v / 100 + 1)), { kind: "ram", lot: lot, dirx: dx, dirz: dz, byPlayer: !!o.byPlayer, cutMesh: true });
    if (CBZ.cityEvent) { try { CBZ.cityEvent("explosion", { x: x, z: z, panic: 6, damage: 6 }, { silent: true, noWanted: true }); } catch (e) {} }
    return k;
  };

  function recFor(lot) {
    let rec = ledger.get(lot);
    // A lot demolition.js has REBUILT (its rebuild calendar clears
    // lot.demolished) is a fresh building again. Without this the stale
    // stage-6 rec survives, hit()/sweep() early-out on
    // `stage >= COLLAPSING` forever, and the rebuilt block is permanently
    // immune to every future blast.
    if (rec && rec.stage >= STAGE.RUBBLE && !lot.demolished) { ledger.delete(lot); rec = null; }
    if (rec) return rec;
    const own = lot.building, b = boxOf(lot) || own;
    const n = Math.max(1, storeysOf(b));   // never 1-because-undefined: see capacityOf
    rec = {
      // (b: the box of the plan until the shell stands, the shell's own record from then on)
      lot: lot, get b() { return own === lot.building && boxOf(lot) || own; }, key: Math.round(lot.cx) + "," + Math.round(lot.cz),
      dmg: 0, cap: capacityOf(b), stage: STAGE.INTACT,
      floors: new Float32Array(n).fill(1),
      fires: [], fireDmg: 0, sever: 0, yield: null,
      byPlayer: false,
      wound: null, by: null, t: 0, shell: null,
    };
    ledger.set(lot, rec);
    return rec;
  }

  /* ============================================================
     THE LOAD-PATH CHECK (Red Faction, cheaply).
     A floor carries every floor above it. If a floor's integrity drops below
     the fraction of the tower it is holding up, the load path has failed
     THERE and that is where the collapse initiates. O(storeys) — for an
     11-storey block that is eleven multiplies.

     Returns the initiating floor index, or -1 if the building still stands.
     ============================================================ */
  // What fraction of itself floor `i` must retain to keep carrying the tower.
  // Split out of loadPathFailure so the SEVER brink rule and the failure test
  // can never use two different definitions of "the edge".
  function failThreshold(n, i) {
    // fraction of the building's mass this floor is holding up (1 at the
    // base, ~0 at the roof) — the "tributary load" a real column carries
    const above = (n - i) / n;
    // The 0.42 slack is what stops a single rocket from felling a tower: real
    // structures are massively over-engineered against their own static
    // weight, which is exactly why fire (a slow, wide integrity drain) is the
    // thing that actually brings buildings down.
    return Math.max(LOADPATH_FLOOR, above * 0.42);
  }

  function loadPathFailure(rec, amp) {
    const f = rec.floors, n = f.length;
    if (n < 1) return -1;
    if (!(amp > 0)) amp = 1;
    for (let i = 0; i < n; i++) {
      // A floor fails when what is left of it can no longer carry its load,
      // judged against a bar that a SUDDEN load raises (see DYNAMIC_AMP)...
      if (f[i] >= failThreshold(n, i) * amp) continue;
      // ...and the BUILDING only follows it down if what is above is enough to
      // overwhelm what is below. Otherwise the load redistributes, the damage
      // arrests, and we keep looking further down. See DISPROP_FLOORS above —
      // this is what makes "where you hit it" a real decision.
      if (disproportionate(n, i)) return i;
    }
    return -1;
  }
  // Published so a probe (or the cockpit HUD) can ask "how close is this one".
  S.loadPath = function (lot) {
    const rec = ledger.get(lot);
    if (!rec) return -1;
    return loadPathFailure(rec);
  };

  /* ============================================================
     CBZ.structure.hit(x, y, z, amount, opts) — THE ONE STRUCTURAL VERB.

     opts: {
       kind      ordnance id, for flavour + the kill-bus cause string
       pen       penetration energy. >0 drives damage INTO the building along
                 (dirx,dirz) instead of depositing it all on the facade —
                 the difference between a rocket scorching a wall and a jet
                 ending up in the middle of the floorplate.
       fire      0..1 ignition strength
       severWidth  METRES of the struck floor's load-bearing cross-section
                 physically REMOVED. Geometry, not damage — set only by callers
                 that carry a shape (an airframe, a flung vehicle), priced by
                 systems/impactbus.js as frontal width x energy coupling, and
                 resolved HERE against the building actually struck. See the
                 SEVER block near the top of this file for the brink rule.
       sever     the same thing pre-resolved to a 0..1 fraction, for a caller
                 that already knows its target's cross-section.
       sudden    the load arrived instantly (a strike) rather than gradually
                 (fire). Reserved by the bus; the disproportionate-collapse
                 rule already encodes the dynamic amplification this describes.
       dirx,dirz travel direction (ejecta + penetration axis)
       by        credited actor (kill bus)
       lot       pre-resolved lot
       legacy    set by the cityDamageBuilding wrapper — damage only, never
                 ignites and never initiates a collapse on its own, so
                 wrapping that function cannot change how the game already
                 played.
     }
     Returns the rec (or null).
     ============================================================ */
  S.hit = function (x, y, z, amount, opts) {
    opts = opts || {};
    /* A SEVER IS NEWS EVEN WITH NO DAMAGE ATTACHED. The carve that physically
       removes a wall already has its damage counted by the ordnance row that
       caused it; what the ledger has never been told is the GEOMETRY — how
       many metres of the struck floor's cross-section are now missing. That
       call arrives with amount 0 and a severWidth, and refusing it here is why
       `sever` read 0.000 after eighteen rockets through a tower's base. */
    const severOnly = !(amount > 0) && (opts.severWidth > 0 || opts.sever > 0);
    if (!inCity() || (!(amount > 0) && !severOnly)) return null;
    if (severOnly) amount = 0;
    // The legacy bridge (systems/impactbus.js's cityDamageBuilding wrapper) is
    // suppressed for the duration of a blast — see CBZ.impact.inBlast() there
    // for why. Checked HERE rather than in the wrapper so any future legacy
    // adopter inherits the same protection for free.
    if (opts.legacy && CBZ.impact && CBZ.impact.inBlast && CBZ.impact.inBlast()) return null;
    const lot = opts.lot || lotAt(x, z, opts.pen > 0 ? 6 : 4);
    if (!lot || !lot.building) return null;
    const rec = recFor(lot);
    if (rec.stage >= STAGE.COLLAPSING) return rec;      // already coming down
    const b = rec.b;

    if (opts.cutMesh) rec.cutMesh = true;
    // ---- PENETRATION -----------------------------------------------------
    // Exponential energy decay (the standard ballistics form E(x) = E0 e^-x/L)
    // decides how deep the warhead deposits its damage. A surface burst puts
    // everything on the facade; a penetrator carries most of it inside, which
    // is why a plane strike guts a floorplate and an RPG only remodels a wall.
    let depth = 0, carried = 1;
    if (opts.pen > 0) {
      const LAMBDA = 2.4;                  // metres of structure per e-fold
      // how far in the energy reaches before it is spent
      depth = Math.min(Math.max(b.w, b.d) * 0.55, LAMBDA * Math.log(1 + opts.pen));
      carried = Math.exp(-depth / (LAMBDA * (1 + opts.pen * 0.35)));
      // A penetrating hit spreads its damage across the floors it passes
      // through, rather than all landing on one.
    }

    // ---- FLOOR INTEGRITY -------------------------------------------------
    // Which floor did it hit? Impact height / floor height, clamped.
    const FH = b.FH || 3.2;
    const nF = rec.floors.length;
    // `|| 0` is a NaN TRAP, not style: a non-finite seat (a caller handing us a
    // NaN y) produced a NaN index, which a Float32Array silently swallows on
    // write — and then travelled into rec.wound.floor -> beginCollapse's initY
    // -> job.fall = NaN, so `k >= 1` was never true and that collapse job sat
    // in the concurrency cap FOREVER, wedging the whole feature after one bad
    // hit. Math.floor(NaN) || 0 === 0; Math.floor(n) || 0 === n for every real n.
    const hitFloor = Math.max(0, Math.min(nF - 1, Math.floor((y - 0.2) / FH) || 0));
    // damage in "capacity" units -> integrity loss on the struck floor and,
    // for a penetrator, its neighbours (a big airframe takes out more than one
    // floorplate: NIST found >50% of the impacted face's columns severed).
    const bite = amount / rec.cap;
    const spread = opts.pen > 6 ? 2 : opts.pen > 0 ? 1 : 0;
    for (let d = -spread; d <= spread; d++) {
      const f = hitFloor + d;
      if (f < 0 || f >= nF) continue;
      const falloff = d === 0 ? 1 : 0.45 / Math.abs(d);
      rec.floors[f] = Math.max(0, rec.floors[f] - bite * IMPACT_INTEGRITY * falloff);
    }

    // ---- SEVER ------------------------------------------------------------
    // Geometry, not damage: how much of the floor's cross-section is simply
    // GONE. This is what a wing does and a warhead cannot, and it is the whole
    // reason a plane strike now reads differently from a big rocket. See the
    // SEVER block up top for the brink rule and why it exists.
    let severed = 0;
    if ((opts.severWidth > 0 || opts.sever > 0) && !opts.legacy) {
      if (opts.sever > 0) {
        severed = Math.min(1, +opts.sever || 0);        // a caller that already knows the fraction
      } else {
        // Resolve METRES against THIS building's cross-section, measured
        // perpendicular to the travel axis: a plane flying along +x cuts
        // across the depth, one flying along +z cuts across the width. Only
        // this file knows which lot was hit, which is why the bus hands over a
        // width and not a fraction.
        let ax = Math.abs(opts.dirx || 0), az = Math.abs(opts.dirz || 0);
        const al = Math.hypot(ax, az);
        let cross;
        if (al > 1e-3) { ax /= al; az /= al; cross = ax * b.d + az * b.w; }
        else cross = Math.max(b.w, b.d);
        severed = Math.min(1, (+opts.severWidth || 0) / Math.max(4, cross));
      }
      const raked = severed >= 0.55 ? 2 : 1;     // a big airframe rakes the floors either side
      for (let d = -raked; d <= raked; d++) {
        const f = hitFloor + d;
        if (f < 0 || f >= nF) continue;
        const cut = d === 0 ? severed : severed * (0.5 / Math.abs(d));
        const target = 1 - cut;
        if (target < rec.floors[f]) rec.floors[f] = target;
      }
    }

    // ---- GUT ---------------------------------------------------------------
    // A charge whose gut radius (systems/breach.js: Z_GUT . W^(1/3)) is at least
    // a room guts the storeys it reaches: the partitions, the fit-out and the
    // facade infill inside that sphere are gone, and the floor plate inside it
    // has lost half its capacity. Vertically the slabs confine it, so it
    // reaches 0.4 gutR up and down; horizontally each storey loses the disc
    // the sphere cuts through it, as a fraction of its plan.
    let gutted = null;
    if (opts.gutR > 0 && !opts.legacy) {
      const plan = planOf(b);
      const span = Math.max(0, Math.floor(opts.gutR * 0.4 / FH));
      gutted = [];
      for (let d = -span; d <= span; d++) {
        const f = hitFloor + d;
        if (f < 0 || f >= nF) continue;
        const dy = d * FH, rh = Math.sqrt(Math.max(0, opts.gutR * opts.gutR - dy * dy));
        const frac = Math.min(1, Math.PI * rh * rh / plan);
        rec.floors[f] = Math.min(rec.floors[f], 1 - 0.5 * frac);
        gutted.push({ f: f, r: rh, frac: frac });
      }
      rec.gutted = rec.gutted || {};
      for (let i = 0; i < gutted.length; i++) rec.gutted[gutted[i].f] = Math.max(rec.gutted[gutted[i].f] || 0, gutted[i].frac);
    }

    rec.dmg += amount;
    if (severed > rec.sever) rec.sever = severed;
    if (opts.by && !rec.by) rec.by = opts.by;
    // CREDIT AND BLAME ARE DIFFERENT THINGS, and conflating them was a live
    // bug: `by` (who is named in the killfeed) was also being read as "was
    // this the player" for crime, wanted level and kill attribution. So ANY
    // environmental source that filled in `by` for flavour — a tornado naming
    // the storm, a fire naming the building it spread from — charged the
    // player with murder and lit their stars for every block the weather
    // flattened, and the only safe way to attribute a natural collapse was to
    // attribute it to nobody at all. They are two fields now.
    if (opts.byPlayer) rec.byPlayer = true;

    // remember the worst wound — the collapse initiates and tilts from HERE,
    // which is what makes a collapse look like a consequence of the hit
    // rather than a canned animation.
    if (!rec.wound || amount > rec.wound.amount) {
      let nx = opts.dirx || 0, nz = opts.dirz || 0;
      const nl = Math.hypot(nx, nz);
      if (nl > 1e-3) { nx /= nl; nz /= nl; } else { nx = x - b.ox; nz = z - b.oz; const l2 = Math.hypot(nx, nz) || 1; nx /= l2; nz /= l2; }
      rec.wound = { x: x, y: y, z: z, nx: nx, nz: nz, floor: hitFloor, amount: amount, depth: depth };
    }

    // ---- FIRE ------------------------------------------------------------
    // Fuel-carrying ordnance lights the floors it reached. This is the beat
    // that converts an impact into a catastrophe over the following minute.
    if (opts.fire >= FIRE_IGNITE_MIN && !opts.legacy) {
      const nLit = opts.fire >= 0.7 ? 3 : opts.fire >= 0.3 ? 2 : 1;
      for (let i = 0; i < nLit; i++) ignite(rec, hitFloor + i - ((nLit / 2) | 0));
    }
    // A GUTTED STOREY BURNS. Whatever the warhead carried, the fit-out it just
    // shredded is fuel, and it goes up — so the gutted floors smoke and burn out
    // of the openings the blast made (the vents below) for the next minute.
    if (gutted && gutted.length) {
      gutted.sort(function (a, c) { return c.frac - a.frac; });
      for (let i = 0; i < gutted.length && i < 3; i++) ignite(rec, gutted[i].f);
      if (!rec.cutMesh && hasShell(lot)) gutBeat(rec, gutted, x, y, z, opts);
    }

    // ---- PENETRATION EXIT ------------------------------------------------
    // Energy that survived the structure blows OUT the far side. This is the
    // single most recognisable read of a real strike, and it is one call into
    // the debris system that already exists.
    if (!rec.cutMesh && opts.pen > 0 && carried > 0.06 && !opts.legacy) {
      const ex = x + (rec.wound.nx * depth), ez = z + (rec.wound.nz * depth);
      exitPlume(ex, y, ez, rec.wound.nx, rec.wound.nz, carried * (1 + opts.pen * 0.2));
    }

    advance(rec, opts);
    return rec;
  };

  /* ============================================================
     CBZ.structure.charge(x, y, z, W, opts) — AN EXPLOSIVE OF W kg TNT-eq.
     The ledger's side of THE CHARGE LAW (systems/breach.js), used by the
     ordnance bus for every row that carries a charge and by the blast chain
     for bare explosions. From W alone:
       deposit   DEPOSIT_K . W^(2/3) — damage is an area quantity
       gut       Z_GUT . W^(1/3) >= a room: the struck storeys are gutted
       sever     a gutting charge takes the frame inside Z_FRAME . W^(1/3),
                 as a fraction of the building's width across the blast
     The struck building takes it in full at contact, falling off as the
     square of footprint distance over the gut radius; a bomb big enough to gut
     also wounds every OTHER footprint inside that radius (no gut, no sever —
     the blast wave, not the charge in the room). An RPG therefore wounds one
     wall's building and can never gut or collapse anything by itself.
     opts: kind, fire, pen, dirx, dirz, by, byPlayer, lot, severWidth (kinetic
     rows: an airframe's cut, added on top), scale (the kinetic multiplier).
     ============================================================ */
  S.charge = function (x, y, z, W, opts) {
    opts = opts || {};
    const L = CBZ.blastLaw;
    if (!L || !(W > 0) || !inCity()) return null;
    const gR = L.gutR(W), fR = L.frameR(W), guts = L.guts(W);
    const A = arena();
    const primary = opts.lot || lotAt(x, z, opts.pen > 0 ? 6 : Math.max(3, Math.min(gR, 8)));
    let out = null;
    if (primary && primary.building) {
      const b = boxOf(primary) || primary.building;
      const d = footDist(b, x, z);
      const fall = d <= 0.5 ? 1 : Math.pow(Math.max(0, 1 - d / Math.max(1, gR)), 2);
      // the width the blast has to cut across: perpendicular to travel when
      // the round had one, else the building's wider side
      let cross = Math.max(b.w || 10, b.d || 10);
      const al = Math.hypot(opts.dirx || 0, opts.dirz || 0);
      if (al > 1e-3) cross = (Math.abs(opts.dirx) * (b.d || 10) + Math.abs(opts.dirz) * (b.w || 10)) / al;
      const sev = d < fR ? L.sever(W, cross) * (1 - d / fR) : 0;
      const o = {
        kind: opts.kind, fire: opts.fire || 0, pen: opts.pen || 0, sudden: true,
        dirx: opts.dirx, dirz: opts.dirz, by: opts.by, byPlayer: opts.byPlayer, lot: primary,
        cutMesh: opts.cutMesh, gutR: guts && d < gR - 1 ? gR - d : 0,
      };
      if (opts.severWidth > 0) o.severWidth = opts.severWidth;
      else if (sev > 0) o.sever = sev;
      out = S.hit(x, y, z, L.deposit(W) * fall * (opts.scale > 0 ? opts.scale : 1), o);
    }
    // the blast wave on the NEIGHBOURS of a bomb-class charge
    if (guts && A) {
      const LL = allLots();
      for (let i = 0; i < LL.length; i++) {
        const lot = LL[i], b = lot === primary || lot.demolished ? null : boxOf(lot);
        if (!b) continue;
        if (y > (b.h || 12) + 4) continue;
        const d = footDist(b, x, z);
        if (!(d < gR)) continue;
        const k = Math.pow(1 - d / gR, 2);
        if (k < 0.02) continue;
        S.hit(b.ox, Math.max(0.5, Math.min((b.h || 12) - 0.5, y)), b.oz, L.deposit(W) * 0.5 * k, {
          kind: opts.kind, fire: 0, sudden: true, by: opts.by, byPlayer: opts.byPlayer, lot: lot,
          dirx: b.ox - x, dirz: b.oz - z,
        });
      }
    }
    return out;
  };
  function footDist(b, x, z) {
    const t = turned(b, x - b.ox, z - b.oz), dx = Math.max(0, Math.abs(t.x) - (b.w || 10) / 2), dz = Math.max(0, Math.abs(t.z) - (b.d || 10) / 2);
    const d = Math.hypot(dx, dz);
    return d >= 0 ? d : 1e9;
  }

  /* THE GUT, SEEN. The storeys the charge reached lose their facade inside the
     gut sphere — whole bays, floor to ceiling, blown out through the same carve
     every hole uses (their own material on the pavement, a charred pocket
     behind) — and those openings are where the fire and smoke come out.
     city/collapse.js resolves the bays (C.gut); the openings are remembered on
     the rec as VENTS for the fire plumes. */
  function gutBeat(rec, gutted, x, y, z, opts) {
    if (!CBZ.collapse || !CBZ.collapse.gut) return;
    const b = rec.b;
    let vents = null;
    try {
      vents = CBZ.collapse.gut({ ox: b.ox, oz: b.oz, w: b.w, d: b.d, FH: b.FH || 3.2, key: rec.key },
        gutted, { x: x, y: y, z: z }, { byPlayer: !!opts.byPlayer });
    } catch (e) { vents = null; }
    if (vents && vents.length) {
      rec.vents = (rec.vents || []).concat(vents);
      if (rec.vents.length > 12) rec.vents.splice(0, rec.vents.length - 12);
    }
  }

  /* ============================================================
     CBZ.structure.sweep(x, z, r0, r1, amount, opts)
     The RING form, used by the impact bus's propagating blast wave: damage
     every building whose footprint lies in the annulus [r0, r1). A nuke rolls
     outward through a district using this and nothing else.

     COST: one admission pass over lots per ring tick. Ordinary blast waves
     execute admitted hits immediately. A city-scale row passes `defer:true`:
     admission remains radial and exact, while the expensive S.hit work is
     queued in shared batches and drained at a fixed per-frame budget.
     ============================================================ */
  function applySweptLot(lot, x, z, amount, opts) {
    const b = boxOf(lot);
    if (!b || lot.demolished) return false;
    if (opts.waveId) {
      const rec0 = ledger.get(lot);
      if (rec0 && rec0.waveId === opts.waveId) return false;
    }
    // HEIGHT GATE (restored from the legacy demolition loop): a blast seated
    // well above the roofline never touched this building. Without it an
    // airburst 300m up wounds every footprint beneath its ground projection.
    if (opts.y != null && opts.y > b.h + 4) return false;
    let nx = b.ox - x, nz = b.oz - z;
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    // Seat the hit at the blast height where that is meaningful, so a rooftop
    // detonation damages the top floors and a street blast the bottom ones.
    const seatY = opts.y != null
      ? Math.max(0.5, Math.min(b.h - 0.5, opts.y))
      : Math.min(b.h * 0.5, 8);
    S.hit(b.ox, seatY, b.oz, amount, {
      kind: opts.kind, fire: opts.fire, dirx: nx, dirz: nz,
      // A shock front is the textbook sudden load. Passing it through gives a
      // nuke its flattened core, failing middle and wounded outer band.
      sudden: opts.sudden, by: opts.by, byPlayer: opts.byPlayer, lot: lot, pen: 0,
    });
    // Stamp AFTER the hit — S.hit creates the record on first contact.
    if (opts.waveId) {
      const rec = ledger.get(lot);
      if (rec) rec.waveId = opts.waveId;
    }
    return true;
  }

  /* One-shot target compilation for an analytic blast field. The old annulus
     API below must inspect every lot every time the animated ring advances.
     A nuclear event instead asks once which footprints intersect its maximum
     heat/pressure reach and stores their distance/seat in a finite arrival
     queue. impactbus still calls S.hit for the actual state transition, so this
     function exposes admission only and does not become a second ledger. */
  S.radialTargets = function (x, y, z, radius) {
    if (!inCity() || !(radius > 0)) return [];
    const out = [], LL = allLots();
    for (let i = 0; i < LL.length; i++) {
      const lot = LL[i], b = lot && !lot.demolished ? boxOf(lot) : null;
      if (!b) continue;
      if (y != null && y > b.h + 4) continue;
      const d = Math.hypot(b.ox - x, b.oz - z);
      const half = Math.max(b.w, b.d) * 0.5;
      if (d - half > radius) continue;
      out.push({ lot: lot, x: b.ox, z: b.oz, d: d,
        y: y == null ? Math.min(b.h * 0.5, 8) : Math.max(0.5, Math.min(b.h - 0.5, y)),
        at: 0 });
    }
    return out;
  };

  S.sweep = function (x, z, r0, r1, amount, opts) {
    opts = opts || {};
    if (!inCity() || !(amount > 0)) return 0;
    const LL = allLots();
    if (!LL.length) return 0;
    // Partial-load safety: without the shared updater there is nobody to drain
    // a queue, so execute immediately just as the pre-queue build did.
    const defer = !!opts.defer && !!opts.waveId && !!CBZ.onUpdate;
    let queued = null, pending = null, n = 0;
    if (defer) {
      pending = deferredByWave.get(opts.waveId);
      if (!pending) { pending = new Set(); deferredByWave.set(opts.waveId, pending); }
    }
    for (let i = 0; i < LL.length; i++) {
      const lot = LL[i], b = lot.demolished ? null : boxOf(lot);
      if (!b) continue;
      const d = Math.hypot(b.ox - x, b.oz - z);
      // the footprint straddles the front if the ring passes anywhere through it
      const half = Math.max(b.w, b.d) * 0.5;
      if (d + half < r0 || d - half >= r1) continue;
      /* ONE HIT PER BUILDING PER WAVE.

         The straddle test above is the right ADMISSION test — a building is
         caught the moment the front touches any part of its footprint, which
         is what makes a wide building at the rim get hit at all. Against a
         wide footprint there can be several consecutive ticks in which the
         SAME building straddles the SAME front and would eat a full ring's
         damage each time.

         Measured cost of the bug: a 4-storey block 40 m from an airliner
         strike took ~245 damage against a capacity of 70 — it was deleted
         instantly — where the intended figure is ~47, a wound it should
         survive and then burn from. Worse, every one of those repeats carried
         `sudden: true`, so it also re-ran the amplified load-path test three to
         seven times. The wave was quietly the strongest weapon in the game.

         The fix is a stamp, not a geometry change: the admission test keeps its
         shape (so nothing about WHICH buildings a wave reaches moves), and the
         ledger refuses a second bite. The deferred set extends that guarantee
         to the time between admission and execution. */
      if (opts.waveId) {
        const rec0 = ledger.get(lot);
        if (rec0 && rec0.waveId === opts.waveId) continue;
        if (pending && pending.has(lot)) continue;
      }
      if (opts.y != null && opts.y > b.h + 4) continue;
      if (defer) {
        if (!queued) queued = [];
        pending.add(lot);
        queued.push(lot);
      } else {
        applySweptLot(lot, x, z, amount, opts);
      }
      n++;
    }
    if (queued && queued.length) {
      // One batch object per ring, not one options object per building.
      deferredSweeps.push({
        lots: queued, i: 0, x: x, z: z, amount: amount,
        opts: opts, pending: pending,
      });
      deferredSweepCount += queued.length;
    } else if (defer && pending && !pending.size) {
      deferredByWave.delete(opts.waveId);
    }
    return n;
  };

  /* ============================================================
     STAGE ADVANCE — the visible escalation.
     Each stage change fires the ONE beat that stage is worth, using the
     pooled FX that already exist. No stage draws anything new.
     ============================================================ */
  function advance(rec, opts) {
    const frac = rec.dmg / rec.cap;
    let want = rec.stage;
    if (frac >= T_CRITICAL) want = STAGE.CRITICAL;
    else if (rec.fires.length) want = STAGE.BURNING;
    else if (frac >= T_WOUNDED) want = STAGE.WOUNDED;
    else if (frac >= T_SCARRED) want = STAGE.SCARRED;
    // A DEEP CUT IS A CATASTROPHE THE INSTANT IT LANDS, whatever the damage
    // total says. This is the read the owner is actually asking for: the frame
    // after a plane goes into a tower, that tower must be visibly finished —
    // sagging, shedding its facade, groaning — not "scarred". On a 52-storey
    // flagship an airliner's damage is only ~18% of capacity, so without this
    // line the biggest event in the game would announce itself as a scorch
    // mark and the tell would arrive a minute later, with the fire.
    if (rec.sever >= SEVER_CRITICAL && want < STAGE.CRITICAL) want = STAGE.CRITICAL;
    // a burning building that was already critical does not de-escalate
    if (want < rec.stage) want = rec.stage;

    // CONDEMNATION. A legacy (wrapped cityDamageBuilding) hit can raise stages
    // but must never be the thing that fells a tower — that would change how
    // the game already plays for callers that never opted in.
    if (!opts.legacy && rec.stage < STAGE.COLLAPSING && collapsible(rec.lot) && !(rec.air && (rec.air.proof || clock < rec.air.until))) {
      // OUT-DAMAGED OUTRIGHT: capacity is gone, there is nothing to creep. A
      // nuke, a MOAB, the sixth rocket into a corner shop. Immediate.
      if (frac >= 1) { beginCollapse(rec, rec.wound ? rec.wound.floor : 0); return; }
      const amp = opts.sudden ? DYNAMIC_AMP : 1;
      const f = loadPathFailure(rec, amp);
      // NEVER CLEARED once latched. Structure does not heal, and a gradual
      // re-evaluation must not be able to cancel a countdown a sudden load
      // started — that would let the very fire that makes the arc dramatic
      // also silently save the building on its next 4 Hz tick.
      if (f >= 0) latchYield(rec, f, !!opts.sudden, amp);
    }

    if (want === rec.stage) return;
    rec.stage = want; rec.t = 0;
    stageBeat(rec, want);
    if (typeof S.onStage === "function") { try { S.onStage(rec, want); } catch (e) {} }
  }

  /* ---- yield bookkeeping (see THE YIELD, up top) ------------------------ */
  function latchYield(rec, floor, sudden, amp) {
    const n = rec.floors.length;
    const thr = failThreshold(n, floor) * (amp > 0 ? amp : 1);
    const overload = Math.max(0, Math.min(1, (thr - rec.floors[floor]) / (thr || 1)));
    // squared: barely over the line creeps for a long time, nothing left goes now
    const left = YIELD_MAX * (1 - overload) * (1 - overload);
    if (!rec.yield || rec.yield.floor !== floor) {
      rec.yield = { floor: floor, left: left, t: 0, beat: 0 };
      yielding.add(rec);
      getOut(rec);
      return;
    }
    // Already counting down on this floor. A SUDDEN new load (another strike
    // into the same wound) may shorten it; the fire that is already eating it
    // may not — that time was set by the initial overload. See the latch note.
    if (sudden && left < rec.yield.left) rec.yield.left = left;
  }

  /* IT IS GOING: whoever is in it or under it makes for the street, and those
     in the street get away from it. (The unseen at home are residents.js's, at
     the fall.) */
  function getOut(rec) {
    const b = rec.b, L = CBZ.cityPeds;
    if (!L || !CBZ.cityFleeFrom) return;
    const w = rec.wound, x = w ? w.x : b.ox, z = w ? w.z : b.oz;
    let n = CBZ.deviceClass === "phone" ? 8 : 24;
    for (let i = 0; i < L.length && n > 0; i++) {
      const p = L[i];
      if (!p || p.dead || !p.pos || p.companion || p.controlled || p._parked || p.inCar || p.state === "flee") continue;
      const d = footDist(b, p.pos.x, p.pos.z);
      if (d > 9) continue;
      p.alarmed = Math.max(p.alarmed || 0, 10); p.fear = Math.min(10, (p.fear || 0) + 6);
      try { CBZ.cityFleeFrom(p, d > 0 ? b.ox : x, d > 0 ? b.oz : z); } catch (e) {}
      n--;
    }
  }

  /* WHAT A FALLEN BUILDING LEAVES ROUND IT (finishCollapse). The air of its
     floors takes the windows of the street; what stood within its reach is
     knocked about and pocked; it burns in the heap where it burned before, or
     where it was wood; the block has no power for some minutes; the engines
     and an ambulance come. */
  const outages = [], embers = [], todo = [];
  let sirenAt = -1e9, clock = 0;
  S.dark = function (lot) { for (let i = 0; i < outages.length; i++) { const o = outages[i]; if (Math.abs(lot.cx - o.x) < o.r && Math.abs(lot.cz - o.z) < o.r && Math.hypot(lot.cx - o.x, lot.cz - o.z) < o.r) return true; } return false; };
  function outage(x, z, r, secs) {
    for (const o of outages) if (Math.hypot(o.x - x, o.z - z) < r * 0.5) { o.t = Math.max(o.t, secs); return; }
    if (outages.length > 11) { const o = outages.shift(); if (CBZ.cityLampsOut) CBZ.cityLampsOut(o.x, o.z, o.r, false); }
    outages.push({ x: x, z: z, r: r, t: secs });
    if (CBZ.cityLampsOut) CBZ.cityLampsOut(x, z, r, true);
  }
  function wake(rec) {
    const b = rec.b, st = storeysOf(b), H = b.h > 0 ? +b.h : st * (b.FH || 3.2), R = Math.max(b.w || 10, b.d || 10) / 2, burnt = rec.burnt;
    const at = CBZ.collapse && CBZ.collapse.profile ? CBZ.collapse.profile({ w: b.w, d: b.d, h: H, storeys: st, FH: b.FH, style: styleOf(b), masonry: b.masonry }).material : "brick";
    // (a thing a frame: it lands in the frame the floors do)
    todo.push(function () { if (CBZ.cityShatter) CBZ.cityShatter(b.ox, b.oz, R + 10 + H * 0.35, { power: 1.3, blast: true }); });
    // the houses beside it
    const reach = 3 + H * 0.16, LL = allLots();
    let n = 0;
    for (let i = 0; i < LL.length && n < 6; i++) {
      const l = LL[i], q = l === rec.lot || l.demolished ? null : boxOf(l);
      if (!q || Math.abs(q.ox - b.ox) > R + reach + 40 || Math.abs(q.oz - b.oz) > R + reach + 40) continue;
      const d = footDist(b, q.ox, q.oz) - Math.min(q.w || 10, q.d || 10) / 2;
      if (d > reach) continue;
      n++;
      const dx = q.ox - b.ox, dz = q.oz - b.oz, L = Math.hypot(dx, dz) || 1, k = 1 - Math.max(0, d) / reach;
      todo.push(function () { S.hit(q.ox - dx / L * Math.min(q.w || 10, q.d || 10) * 0.45, 2 + H * 0.12, q.oz - dz / L * Math.min(q.w || 10, q.d || 10) * 0.45, Math.min(14, (1.5 + H * 0.16) * (0.3 + 0.7 * k)), { kind: "debris", lot: l, dirx: dx / L, dirz: dz / L, byPlayer: rec.byPlayer, legacy: true }); });
    }
    // (an owner's contractor: gas and power were off, nobody is in it, nobody rings the engines. The dust, and that is all)
    if (rec.controlled) return;
    // fire in the heap
    const fires = burnt ? 3 : at === "timber" ? 2 : Math.random() < 0.4 ? 1 : 0;
    for (let i = 0; i < fires; i++) {
      const a = Math.random() * 6.2832, r = Math.random() * R * 0.6, x = b.ox + Math.cos(a) * r, z = b.oz + Math.sin(a) * r, h = CBZ.ruins && CBZ.ruins.get(rec.key), y = (h ? h.y + h.h * 0.55 : b.gy || 0) + 0.2, dur = 60 + Math.random() * 60;
      embers.push({ x: x, y: y, z: z, t: dur, at: 2 + i * 1.5, w: 0.4 + 0.25 * fires });
    }
    { let n = 0; for (let i = embers.length - 1; i >= 0; i--) if (!embers[i].rain && !embers[i].call && ++n > 10) embers.splice(i, 1); }
    todo.push(function () { outage(b.ox, b.oz, 38 + R + H * 0.5, 200 + st * 8); });
    if (clock - sirenAt > 25 && CBZ.cityDispatchEmergencyAt) {
      sirenAt = clock;
      embers.push({ x: b.ox, y: 0, z: b.oz, t: 0.1, at: 6, call: true });
    }
    todo.push(function () { if (CBZ.cityPanic) CBZ.cityPanic(b.ox, b.oz, 3 + st * 0.4, null, true); });
  }
  function stepWake(dt) {
    clock += dt;
    if (todo.length) { try { todo.shift()(); } catch (e) {} }
    for (let i = outages.length - 1; i >= 0; i--) { const o = outages[i]; if ((o.t -= dt) <= 0) { outages.splice(i, 1); if (CBZ.cityLampsOut) CBZ.cityLampsOut(o.x, o.z, o.r, false); } }
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      if (e.at > 0) { if ((e.at -= dt) > 0) continue;
        if (e.rain) rain(e);
        else if (e.call) { try { CBZ.cityDispatchEmergencyAt("firetruck", e.x, e.z, {}); CBZ.cityDispatchEmergencyAt("ambulance", e.x, e.z, {}); } catch (er) {} }
        else if (CBZ.blastFire) CBZ.blastFire(e.x, e.y, e.z, e.t, 1.5); }
      if ((e.t -= dt) <= 0) embers.splice(i, 1);
    }
  }
  S.wakeState = function () { return { outages: outages.length, embers: embers.filter(function (e) { return !e.call && !e.rain; }).length }; };

  // Ticked from the main updater. The building spends this time visibly dying.
  //
  // BUDGET: one nuke can leave a district of buildings all counting down at
  // once. The countdown itself is four adds per building and is free; the TELL
  // is not, and un-budgeted it would be dozens of dust puffs and overlapping
  // "rumble" cues a second, which is both a frame cost and — worse — an audio
  // mush in which no individual building reads as dangerous any more. So the
  // tell is camera-gated and hard-capped per tick: the buildings near you
  // groan, the ones across the district just quietly come down later. Over the
  // cap we degrade by skipping the beat, never by queueing it.
  function stepYields(dt) {
    if (!yielding.size) return;
    let tells = Math.max(1, Math.round(CBZ.qScale ? CBZ.qScale(2, 5) : 4));
    const cam = CBZ.camera && CBZ.camera.position;
    const cull = (CBZ.cityCullRadius || 320);
    const fired = [];
    yielding.forEach(function (rec) {
      const y = rec.yield;
      if (!y || rec.stage >= STAGE.COLLAPSING) { yielding.delete(rec); return; }
      y.t += dt;
      // THE TELL. A structure about to go announces it: a groan of steel, dust
      // jetting out of the wound, a shiver through the block. Cadence tightens
      // as it runs out — the single clearest "get out from under this" cue the
      // game can give, and it costs two pooled calls every second or so.
      y.beat += dt;
      const k = Math.max(0.05, 1 - y.t / Math.max(0.001, y.left));
      const every = 0.7 + k * 2.0;
      if (y.beat >= every) {
        y.beat = 0;
        const b = rec.b, w = rec.wound;
        getOut(rec);
        const near = !cam || Math.hypot(b.ox - cam.x, b.oz - cam.z) < cull;
        if (near && tells > 0) {
          tells--;
          try {
            if (CBZ.shake) CBZ.shake(0.5 + (1 - k) * 0.9);
            if (CBZ.sfx) CBZ.sfx("rumble", { volume: 0.5 + (1 - k) * 0.4 });
            if (CBZ.cityDustKick) {
              const px = w ? w.x : b.ox, pz = w ? w.z : b.oz;
              CBZ.cityDustKick(px, (y.floor + 0.5) * (b.FH || 3.2), pz, 1.2 + (1 - k) * 1.4);
            }
          } catch (e) {}
        }
      }
      // Never mutate the ledger from inside its own forEach — collect and act
      // after. beginCollapse can reach demolition.js, which can touch the map.
      if (y.t >= y.left) {
        rec.yield = null;
        yielding.delete(rec);
        fired.push(rec);
      }
    });
    for (let i = 0; i < fired.length; i++) {
      const rec = fired[i];
      if (rec.stage >= STAGE.COLLAPSING) continue;
      if (collapsible(rec.lot)) beginCollapse(rec, rec.wound ? rec.wound.floor : 0);
    }
  }
  // Seam: seconds left before this building goes, or -1. Missions, the cockpit
  // HUD and "get out of the building" prompts all want this one number.
  S.doomedIn = function (lot) {
    const rec = ledger.get(lot);
    if (!rec || !rec.yield) return -1;
    return Math.max(0, +(rec.yield.left - rec.yield.t).toFixed(2));
  };
  S.doomed = function () {
    const out = [];
    yielding.forEach(function (rec) {
      if (rec.yield) out.push({ x: rec.b.ox, z: rec.b.oz, lot: rec.lot, secs: +(rec.yield.left - rec.yield.t).toFixed(2), floor: rec.yield.floor });
    });
    return out;
  };

  function stageBeat(rec, stage) {
    const b = rec.b, w = rec.wound;
    if (!w || rec.cutMesh || !hasShell(rec.lot)) return;      // (no wall there to be opened)
    /* ---- THE STANDING BUILDING HAS TO LOOK HIT ---------------------------
       "All stages of destruction." Every stage below COLLAPSING used to be
       pure FX: a puff of debris, a sound, and then the building went back to
       being a pristine box until the next hit. So an RPG produced a beautiful
       explosion in front of an untouched wall, which is exactly the fault the
       owner filmed — the blast looks real and its EFFECT does not.

       collapse.js's damage is the building's own wall, opened: at each
       transition the wall at the wound is carved (the same carve a rocket
       makes), its material leaves as pieces of itself and lands on the
       pavement, the floor plates show through the gap, and at CRITICAL the
       neighbouring bays and the floor above go too. Nothing is invented
       (the old skin hung boxes on the facade and a box apron on the kerb).
       It is keyed on the lot and each stage carves once.

       Nothing is painted ON the wall: the owner purged facade decals for a
       real reason (soot does not adhere to a vertical pane), and this obeys
       that — every piece of the skin is geometry that is genuinely missing
       or genuinely hanging. */
    if (CBZ.collapse && CBZ.collapse.skin) {
      try {
        CBZ.collapse.skin({
          root: (arena() && arena().root) || CBZ.scene,
          ox: b.ox, oz: b.oz, gy: 0, w: b.w, d: b.d,
          h: b.h || (b.storeys * (b.FH || 3.2)), storeys: b.storeys, FH: b.FH || 3.2,
          wall: b.wallColor, masonry: b.masonry, style: styleOf(b), key: rec.key,
          at: { x: w.x, y: w.y, z: w.z },
        }, stage, { nx: w.nx, nz: w.nz, floor: w.floor });
      } catch (e) {}
    }
    try {
      if (stage === STAGE.WOUNDED) {
        // the facade is genuinely open now — sheet debris down it and let the
        // wound smoke. cityWallRuin composes the whole read in one call.
        if (CBZ.cityWallRuin) CBZ.cityWallRuin(w.x, w.y, w.z, w.nx, w.nz, { power: 1.6, width: 3.2, top: w.y + 2, bottom: Math.max(0, w.y - 2) });
      } else if (stage === STAGE.CRITICAL) {
        // THE SAG. The last beat before it goes: a heavy section sloughs off
        // the facade and the whole block hears it. cityAirstrikeCollapse is
        // the existing partial-collapse composer and it self-throttles.
        if (CBZ.cityAirstrikeCollapse) CBZ.cityAirstrikeCollapse({ x: b.ox, z: b.oz }, { power: 2.4 });
        // SOUND NAMES ARE A CLOSED SET (systems/audio.js BANK). "boom" is NOT
        // in it — several files call it and it silently no-ops with a console
        // warning. The bank already has exactly the two cues this file wants:
        // "rumble" (the groan of a structure giving) and "collapse" (the pile
        // hitting the street). Use those; never invent a name.
        if (CBZ.sfx) CBZ.sfx("rumble");
      }
    } catch (e) {}
  }

  /* ============================================================
     FIRE — one cell per floor (Far Cry 2's automaton, one dimension).
     A floor burns for FIRE_LIFE seconds, drains the integrity of its own
     floor the whole time, and after FIRE_SPREAD seconds lights the floors
     above and below it (fire climbs faster than it falls, which is both true
     and the more dramatic read).
     ============================================================ */
  // its windows burn where there are windows, and as many storeys at a time as one can look at; the smoke and the harm are the ledger's
  const ROOMS = CBZ.deviceClass === "phone" ? 24 : 90;
  function roomOf(rec, floor, seat) { return CBZ.roomFire && hasShell(rec.lot) && !raising(rec.lot) && CBZ.roomFire.floors().length < ROOMS ? CBZ.roomFire.floor(rec.b, floor, seat) : null; }
  // at: { x, z where in the storey, hot: burning fuel, exit }
  function ignite(rec, floor, at) {
    const nF = rec.floors.length;
    if (floor < 0 || floor >= nF) return;
    for (let i = 0; i < rec.fires.length; i++) if (rec.fires[i].f === floor) return;
    if (rec.fires.length >= 8) return;               // bounded: a tower shows at most 8 burning floors
    if (rec.spent && rec.spent[floor]) return;       // (there is nothing left in it to burn)
    const w = rec.wound, seat = at || (w && Math.abs(w.floor - floor) < 3 ? { x: w.x, z: w.z } : {});
    rec.fires.push({ f: floor, t: 0, spread: 0, at: seat, room: roomOf(rec, floor, seat) });
    if (!burningRecs.has(rec)) { getOut(rec); if (clock - sirenAt > 25 && CBZ.cityDispatchEmergencyAt) { sirenAt = clock; embers.push({ x: rec.b.ox, y: 0, z: rec.b.oz, t: 0.1, at: 14, call: true }); } }
    burningRecs.add(rec);
    if (rec.stage < STAGE.BURNING) { rec.stage = STAGE.BURNING; rec.t = 0; if (typeof S.onStage === "function") { try { S.onStage(rec, rec.stage); } catch (e) {} } }
  }
  S.ignite = function (lot, floor) { const r = lot && ledger.get(lot); if (r) ignite(r, floor | 0); };
  /* ONE STOREY, SET ALIGHT BY HAND (city/comeback.js): it burns out of its own windows like any other and goes out
     again. It does not climb, and it does not fell the tower. */
  S.burnFloor = function (lot, floor, at) {                   // at: { x, z } where in it, or anywhere
    const r = lot && recFor(lot); if (!r) return false; const was = r.stage; ignite(r, floor | 0, at);
    const f = r.fires.find(function (q) { return q.f === (floor | 0); }); if (!f) return false; f.alone = true; f.was = was; return true;
  };

  let fireAcc = 0;
  /* THE SMOKE OF A BURNING BUILDING is a plume volume (systems/smokeplume.js):
     each burning building's highest burning storey is a black-smoke source
     that pours off its downwind face and climbs, bending with the wind, one
     draw for every fire in the city. The pooled sprites stay for the flame
     licks at the openings (light, not smoke), and are the whole receipt
     without the module. */
  let plumes = null, plumeSrc = [], plumeTried = false;
  const _pw = { x: 1, z: 0, s: 4 };
  function plumeWind() {
    let wx = 1, wz = 0, sp = 4;
    if (CBZ.weatherWind) { try { const w = CBZ.weatherWind(); if (w) { if (Number.isFinite(w.x)) wx = w.x; if (Number.isFinite(w.z)) wz = w.z; if (Number.isFinite(+w.speed)) sp = +w.speed; } } catch (e) {} }
    const l = Math.hypot(wx, wz) || 1;
    _pw.x = wx / l; _pw.z = wz / l; _pw.s = sp;
    return _pw;
  }
  /* ONE VOLUME FOR ALL BLACK SMOKE. Whoever else has something burning (a wreck, city/airfire.js) stands its column in it:
     o { x, y, z, w (0.4 a car, 1.5 a hull), kind, h: how high it may stand }, null: it is out. */
  const guests = new Map();
  S.smoke = function (id, o) { if (o) guests.set(id, o); else guests.delete(id); };
  function plumeSources() {
    plumeSrc.length = 0;
    guests.forEach(function (g) { if (g.w > 0.01) plumeSrc.push({ x: g.x, y: g.y, z: g.z, w: g.w, kind: g.kind != null ? g.kind : 2, h: g.h }); });
    const w = plumeWind();
    // (a heap smokes for a minute or two)
    for (const e of embers) if (!e.call && !e.rain && e.at <= 0) plumeSrc.push({ x: e.x, y: e.y + 1, z: e.z, w: e.w * Math.min(1, e.t / 15), kind: 2 });
    burningRecs.forEach(function (rec) {
      if (!rec.fires.length || rec.stage >= STAGE.COLLAPSING) return;
      const b = rec.b, FH = b.FH || 3.2;
      // where the most of it burns, and how many rooms of it: a storey of a tower is a column two hundred metres high
      let top = 0, burn = 0, y = 0;
      for (const f of rec.fires) { const h = f.room ? CBZ.roomFire.heat(f.room) * f.room.C.length : 5; burn += h; y += h * f.f; if (h > 2 && f.f > top) top = f.f; }
      if (burn < 0.6) return;
      y = Math.max(y / burn, top - 2);
      const e = (b.w || 10) * 0.5 * Math.abs(w.x) + (b.d || 10) * 0.5 * Math.abs(w.z);
      plumeSrc.push({ x: b.ox + w.x * e * 0.8, y: (b.gy || 0) + (y + 0.6) * FH + 1.5, z: b.oz + w.z * e * 0.8, w: 0.3 + Math.min(6, burn * 0.075), kind: 2 });
    });
  }
  function stepPlumes(dt) {
    if (!plumes && !plumeTried && (burningRecs.size || embers.length || guests.size) && CBZ.smokePlumes && CBZ.scene) {
      plumeTried = true;
      try { plumes = CBZ.smokePlumes.create(CBZ.scene); } catch (e) { plumes = null; }
    }
    if (!plumes) return;
    // a rebuilt world is a new scene: the plumes go with it
    if (CBZ.scene && plumes.mesh.parent !== CBZ.scene) CBZ.scene.add(plumes.mesh);
    const w = plumeWind();
    plumes.update(dt, plumeSrc, w.x, w.z, w.s, 0.6);
  }
  function stepFires(dt) {
    // the plumes run every frame, and on after the last fire so they fade
    stepPlumes(dt);
    if (!burningRecs.size) { if (guests.size || embers.length) { if ((fireAcc += dt) >= FIRE_TICK) { fireAcc = 0; plumeSources(); } } else plumeSrc.length = 0; return; }
    fireAcc += dt;
    if (fireAcc < FIRE_TICK) return;
    const step = fireAcc; fireAcc = 0;
    burningRecs.forEach(function (rec) {
      if (!rec.fires.length || rec.stage >= STAGE.COLLAPSING) {
        burningRecs.delete(rec);
        return;
      }
      const b = rec.b, FH = b.FH || 3.2;
      let structural = 0;
      for (let i = rec.fires.length - 1; i >= 0; i--) {
        const f = rec.fires[i];
        f.t += step; f.spread += step;
        if (!f.room) f.room = roomOf(rec, f.f, f.at);
        if (f.t >= FIRE_LIFE) { rec.fires.splice(i, 1); (rec.spent || (rec.spent = {}))[f.f] = true; if (f.alone && !rec.fires.length && rec.stage === STAGE.BURNING) rec.stage = f.was; continue; }
        // integrity drain on the burning floor — this is the mechanism that
        // eventually trips loadPathFailure() and fells the tower.
        // A floor that burns its FULL life loses 0.55*55/40 = 0.756 integrity.
        // That is deliberately just past the 0.35 load-path floor when combined
        // with any impact damage, and just short of it on its own — so fire
        // finishes what a strike started (the plane arc: ~40s from impact to
        // collapse) without a stray fire levelling an untouched block.
        if (!f.alone) { rec.floors[f.f] = Math.max(0, rec.floors[f.f] - FIRE_STRUCT_DPS * step * (FIRE_WAS / FIRE_LIFE) / 40); structural += FIRE_STRUCT_DPS * step * (FIRE_WAS / FIRE_LIFE); }
        // spread: up first (heat rises), then sometimes down.
        // DETERMINISM: the ignited floor set feeds loadPathFailure -> collapse
        // -> cityDemolition.destroy, whose ledger is SERIALISED and net-relayed.
        // Math.random here would have two clients on one seed fell different
        // buildings. Position-hashed on the lot + floor + burn generation, so
        // every client spreads the same fire.
        if (f.spread >= FIRE_SPREAD && !f.alone) {
          f.spread = 0;
          f.gen = (f.gen || 0) + 1;
          ignite(rec, f.f + 1, { x: f.at.x, z: f.at.z });
          const roll = CBZ.hash01 ? CBZ.hash01(b.ox + f.f, b.oz + f.gen, 0x1f12e) : 0.5;
          if (roll < 0.25) ignite(rec, f.f - 1, { x: f.at.x, z: f.at.z });
        }
      }
      if (structural > 0 && rec.fireDmg < rec.cap * FIRE_MAX_FRACTION) {
        rec.fireDmg += structural;
        rec.dmg += structural;
        advance(rec, {});
      }
      // the one in five (airHit): the floors it went through have softened, they give, and what is over them comes down
      const A = rec.air;
      if (A && !A.proof && clock > A.fall && !rec.yield && rec.fires.length > 2 && rec.stage < STAGE.COLLAPSING && collapsible(rec.lot)) {
        rec.floors[A.fl] = Math.min(rec.floors[A.fl] || 0, 0.05); rec.yield = { floor: A.fl, left: 14, t: 0, beat: 0 }; yielding.add(rec); getOut(rec);
      }
      if (!rec.fires.length) burningRecs.delete(rec);
    });
    plumeSources();
  }

  /* ============================================================
     THE COLLAPSE — this file's half of it.

     The beat sheet is city/collapse.js's now; what stays here is the three
     things only the ledger can answer:

       CONDEMNED   this function. The lot is committed, a concurrency slot is
                   taken (or the teardown is queued if they are all busy), and
                   the choreography is handed to the engine along with the
                   wound it should fall out of.
       THE SWAP    hideReal() — batch-hide the merged building, unregister its
                   colliders, platforms, LOS blockers and doors, and kill what
                   is standing inside it. Fired by the engine at the exact
                   frame the dust reaches full occlusion.
       IMPACT      finishCollapse() — the ground beat, the debris field on the
                   street, the kill radius, the city event, and the handoff to
                   demolition.js, which already owns the rubble pile and the
                   in-game rebuild calendar.

     Everything between those — how long the tell runs, what the shell looks
     like, whether this building pancakes or hinges over or shears along the
     hit, what it breaks into and where the pieces land — is the engine's, and
     is the same code the disaster island's earthquake runs.
     ============================================================ */
  function beginCollapse(rec, initFloor) {
    if (rec.stage >= STAGE.COLLAPSING) return;
    rec.stage = STAGE.COLLAPSING; rec.t = 0;
    const b = rec.b, lot = rec.lot;
    if (!rec.told) { rec.told = true; if (typeof S.onFall === "function") { try { S.onFall(lot, initFloor || 0, rec.wound, !!rec.controlled); } catch (e) {} } }
    getOut(rec);
    if (CBZ.roomFire) CBZ.roomFire.clear(b);

    // OVER THE CAP: skip the choreography and QUEUE the teardown.
    //
    // NOT a synchronous finishCollapse(): the nuke's blast wave sweeps a ring
    // every 50ms and a single ring can cross dozens of lots at once. Each
    // teardown runs demolition.js's buildRubble — a fractured rubble mound
    // plus a tween — so doing them inline meant hundreds of
    // geometry allocations inside one wave tick, 20x a second, for three
    // seconds. That is the exact frame cliff the brief forbids, and it is the
    // budget the old hand-rolled nuke used to enforce with its own "2 lots per
    // frame" loop before that loop was (correctly) deleted as duplication.
    // The budget belongs HERE, once, for every condemnation source.
    // (a house that is a record falls as one, and one being put up falls when it stands: both by the queue)
    if (!CBZ.collapse || !CBZ.CONFIG.COLLAPSE_V2 || collapsing.length >= maxCollapses() || !stands(lot)) {
      if (!condemnedSet.has(rec)) { condemnedSet.add(rec); condemned.push(rec); }
      return;
    }

    /* `|| 12` is a NaN TRAP of exactly the class the seat guard at the top of
       hit() documents (see the `Math.floor(...) || 0` note and why it exists).
       A lot whose building record carries NEITHER `h` NOR `storeys` — a stub
       from a mod, a partially-built record, a net-replayed lot — makes
       `b.storeys * FH` NaN. NaN then travels into the choreography's clock and
       the job holds one of the 1..4 concurrency slots FOREVER, wedging the
       whole feature after a single malformed record.
       12 m ~= a 4-storey block, the median of the city's lots. */
    const h = b.h || (b.storeys * (b.FH || 3.2)) || 12;
    const w = rec.wound || { nx: 1, nz: 0, floor: 0 };

    /* ---- THE CHOREOGRAPHY IS city/collapse.js's -------------------------
       This file owns WHETHER a building comes down: the per-floor integrity
       array, the load-path test, the fire that drains it and the seven-stage
       ledger. It does NOT own what the fall looks like, and it used to, in
       three hundred lines that produced ONE motion — a stack of flat grey
       boxes scaling downward — for a steel tower, a brick walk-up and a
       timber ranch house alike.

       collapse.js derives the material from the building's own facade
       grammar and picks a GRAMMAR to match: a frame pancakes, a slender
       masonry stack hinges at its base and falls across the street, a
       wounded mid-rise shears along the hit, timber folds, adobe crumbles.
       The shell it raises IS this building — its own walls, floor plates,
       facade and glass (b.group / b.losMeshes / b.windows, handed over
       below), cut into storey bands — so the swap behind the dust is a frame
       nobody can see, and every band that fails breaks into pieces of
       itself. That was the actual reason the old collapse read as fake
       however well it was timed.

       REVERT: ?cfg_COLLAPSE_V2=0 sends every condemnation down the same
       queue an over-the-cap one already takes — demolition.js's instant
       snap to rubble. That is the honest fallback: this file no longer
       carries a second animator to fall back TO, and the old one is not
       worth keeping alive as dead code to pretend otherwise. The disaster
       island's own fallback (systems/disasters.js) IS its old ticker, which
       still exists there.

       The three seams below are the whole contract, and each one is a thing
       only THIS file can do:
         onSwap   — hide the batched building, pull its colliders, kill what
                    is standing inside it
         onGround — the ground beat, the debris field and the handoff to
                    demolition.js's rubble + rebuild calendar
         onDone   — free the concurrency slot
    --------------------------------------------------------------------- */
    const job = CBZ.collapse.play({
      root: (arena() && arena().root) || CBZ.scene,
      ox: b.ox, oz: b.oz, gy: 0,
      w: b.w, d: b.d, h: h, storeys: b.storeys, FH: b.FH || 3.2,
      wall: b.wallColor, masonry: b.masonry, style: styleOf(b), key: rec.key,
      // THE BUILDING ITSELF, so the shell that falls is what was standing and
      // the pieces are cut out of its own walls, plates and glass
      group: b.group, solids: b.losMeshes, panes: b.windows,
      tight: !!rec.controlled,        // a contractor's drop stays in its footprint
    }, {
      wound: { nx: w.nx, nz: w.nz, floor: initFloor || 0 },
      preShudder: PRESHUDDER,
      mode: rec.controlled ? "pancake" : undefined,
      onSwap: function () { hideReal(rec); },
      onGround: function () { finishCollapse(rec, false); },
      onDone: function () {
        const i = collapsing.indexOf(job);
        if (i >= 0) collapsing.splice(i, 1);
      },
    });
    if (!job) {                                   // engine declined (flag off)
      if (!condemnedSet.has(rec)) { condemnedSet.add(rec); condemned.push(rec); }
      return;
    }
    job.rec = rec; job.lot = lot;
    collapsing.push(job);

    // the wound itself keeps spitting debris while the tell runs
    try {
      if (!rec.cutMesh && rec.wound && CBZ.cityChunk) {
        CBZ.cityChunk(rec.wound.x, rec.wound.y, rec.wound.z,
          { count: 8, force: 7, dirx: rec.wound.nx, dirz: rec.wound.nz, material: wallMatOf(b) });
      }
    } catch (e) {}
  }

  /* WHICH FACADE GRAMMAR IS THIS BUILDING WEARING? collapse.js asks the
     grammar what it is made of (city/facade_kit.js's `structure:` field), and
     the grammar can only be asked if we can name it. buildings.js resolves it
     the same two ways: an explicit {dress:{style}} at the call site, or the
     city-wide position hash. Ask the kit rather than re-deriving it here, so
     the building that COLLAPSES is made of what the building that was BUILT
     is made of. */
  // The wall this building is actually made of (collapse.js reads it off the
  // building's own solids), so chips and dust take its colour.
  function wallMatOf(b) {
    try {
      const r = CBZ.collapse && CBZ.collapse.materialsOf ? CBZ.collapse.materialsOf(b) : null;
      if (r && r.wall) return r.wall;
    } catch (e) {}
    return CBZ.cmat && b && b.wallColor != null ? CBZ.cmat(b.wallColor) : null;
  }
  function styleOf(b) {
    if (!b) return null;
    if (b.dress && b.dress.style) return b.dress.style;
    if (b.facadeStyle) return b.facadeStyle;
    if (!CBZ.facadePick) return null;
    try { return CBZ.facadePick(b.ox, b.oz, b.storeys, b.dress === false ? false : (b.dress || null)); } catch (e) { return null; }
  }

  S.forceCollapse = function (lot, opts) {
    if (!lot || !lot.building) return false;
    const rec = recFor(lot);
    if (rec.stage >= STAGE.COLLAPSING) return false;
    if (opts && opts.by) rec.by = opts.by;
    if (opts && opts.byPlayer) rec.byPlayer = true;   // credit vs blame — see hit()
    /* A CONTROLLED DEMOLITION (city/plots.js: the owner's contractor). Charges
       at the base, so the frame pancakes straight down into its own footprint
       instead of hinging across the street, and the debris field stays inside
       the lot the owner paid to clear: nobody on the sidewalk is buried by a
       job that was cordoned and legal. */
    if (opts && opts.controlled) rec.controlled = true;
    if (!collapsible(lot)) return false;
    beginCollapse(rec, 0);
    return true;
  };

  /* IT FALLS ON ANOTHER PLAYER'S SCREEN, so it falls here (net/networld.js "falls"), from the same floor and the same way.
     true: it is down or on its way; false: no such house can fall. */
  S.fall = function (lot, floor, nx, nz, controlled) {
    if (!lot || !lot.building) return false;
    if (lot.demolished) return true;
    const rec = recFor(lot), b = rec.b;
    if (rec.stage >= STAGE.COLLAPSING) return true;
    if (!collapsible(lot)) return false;
    rec.told = true; if (controlled) rec.controlled = true;
    floor = Math.max(0, Math.min(rec.floors.length - 1, floor | 0));
    if ((nx || nz) && !rec.wound) rec.wound = { x: b.ox - nx * b.w / 2, y: (b.gy || 0) + (floor + 0.5) * (b.FH || 3.2), z: b.oz - nz * b.d / 2, nx: nx, nz: nz, floor: floor, amount: rec.cap, depth: 1 };
    beginCollapse(rec, floor);
    return true;
  };
  S.falling = function (lot) { const rec = lot && ledger.get(lot); return !!rec && rec.stage === STAGE.COLLAPSING; };

  /* THE SHELL is city/collapse.js's (section 3). The real building's
     geometry is MERGED into shared static buffers by core/batch.js, so moving
     b.group would not move a single merged vertex: the collapse hides the
     real thing behind dust and animates a stand-in. That stand-in is now the
     building's own solids, read at the swap, not a stack of grey boxes. */

  /* ---- hide the real building (and kill what is inside) ----------------- */
  /* Remove every member of `set` from `arr`, IN PLACE, in one pass.

     WHY THIS EXISTS: the obvious form — `indexOf` + `splice` per item — is
     O(n*m), and the headline case is precisely the one where n and m are both
     large. A 52-storey curtain-walled tower carries hundreds of window panes
     and its own collider set, against a global `CBZ.colliders` array holding
     the whole city. Unregistering it pane-by-pane is hundreds of full-array
     scans plus hundreds of memmoves, all inside the single frame the building
     is swapped out — a visible hitch at exactly the moment the game is asking
     the player to look at something. One filter pass is O(n).

     Compacted in place rather than reassigned: `CBZ.colliders` /
     `CBZ.platforms` / `CBZ.losBlockers` are the shared arrays half the engine
     captured a reference to at boot, and swapping the identity out from under
     them is a much worse bug than the one being fixed. */
  function purge(arr, set) {
    if (!arr || !set.size) return;
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (set.has(v)) continue;
      if (w !== i) arr[w] = v;
      w++;
    }
    arr.length = w;
  }
  /* PUBLISHED, NOT COPIED (Block Law). city/demolition.js carried the exact
     disease this primitive was written for — indexOf+splice per window pane,
     per collider, per platform, per LOS mesh, against the same city-sized
     shared arrays (CBZ.colliders held 123,332 entries at seed 90210). Measured:
     ONE destroy() of the 52-storey flagship (831 colliders + 2,152 panes) cost
     432.9 ms; all 328 lots cost 5,679 ms — and a nuke pays that per condemned
     building per frame through finishCollapse() below, at the WORST case,
     because hideReal() has already purged those colliders so every indexOf is
     a full-length miss. This same loop measured 6.2 ms against indexOf+splice's
     36.9 ms on 3,000 removals.
     demolition.js resolves this LAZILY at call time (`CBZ.structuralPurge`),
     never at module scope: index.html loads demolition.js at line 862 and this
     file at 1133, so a load-time capture would always be undefined. It also
     keeps its own indexOf loops verbatim behind CBZ.CONFIG.DEMO_FAST_PURGE, so
     this file simply not being loaded degrades to the old behaviour. */
  CBZ.structuralPurge = purge;

  /* TAKE A BUILDING OUT OF THE WORLD'S THREE INDICES IN PLACE. The teardown
     used to compact the shared arrays and then call markCollidersDirty(), and
     the LOS and platform grids re-armed on the length change, so the NEXT
     query rebuilt all three from scratch: the ~142k-box collider grid (tens of
     ms and a few MB of fresh bucket arrays), every platform and every ~17k LOS
     wall. A nuke's condemnation queue tears a building down every frame for
     seconds, so that was three city-wide rebuilds a frame for the whole queue.
     The bulk removers (systems/physics.js, core/losgrid.js) unfile just this
     building's boxes and leave each grid exactly as a rebuild would make it.
     Published for city/demolition.js (resolved lazily there: it loads first). */
  function takeOut(cols, plats, los) {
    if (cols && cols.size) {
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(cols);
      else { purge(CBZ.colliders, cols); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    }
    if (plats && plats.size) {
      if (CBZ.platformRemoveMany) CBZ.platformRemoveMany(plats); else purge(CBZ.platforms, plats);
    }
    if (los && los.size) {
      if (CBZ.losRemoveMany) CBZ.losRemoveMany(los); else purge(CBZ.losBlockers, los);
    }
  }
  CBZ.structuralTakeOut = takeOut;

  function hideReal(rec, isSnap) {
    const b = rec.b;
    const lot = rec.lot || null;
    if (hasShell(lot)) try {
      if (CBZ.batchHideGroup) CBZ.batchHideGroup(b.group);
      if (CBZ.hideBuildingWorldPools) CBZ.hideBuildingWorldPools(b);
      b.group.visible = false;
      const deadCols = new Set(), deadPlats = new Set(), deadLos = new Set();
      for (const gp of b.windows || []) {
        if (gp.shattered) { if (CBZ.cityPaneHoleDrop) CBZ.cityPaneHoleDrop(gp); continue; }
        gp.shattered = true;
        if (gp.mesh) gp.mesh.visible = false;
        else if (CBZ._paneShow) CBZ._paneShow(gp, false);
        if (gp.col) deadCols.add(gp.col);
      }
      for (const c of b.colliders || []) deadCols.add(c);
      for (const p of b.platforms || []) deadPlats.add(p);
      for (const m of b.losMeshes || []) deadLos.add(m);
      for (const m of (b.group && b.group._losWalls) || []) deadLos.add(m);
      for (const dr of b.doors || []) {
        dr.demolished = true;
        if (dr.colIn) { deadCols.add(dr.col); dr.colIn = false; }
      }
      takeOut(deadCols, deadPlats, deadLos);
      b._tornDown = true;              // demolition.destroy() must not pay this again
      const realB = b.group && b.group.userData && b.group.userData.bld;
      if (realB && realB !== b) realB._tornDown = true;
      if (CBZ.markBuildingDown) {
        CBZ.markBuildingDown(lot, b);
        if (realB && realB !== b) CBZ.markBuildingDown(lot, realB);
      }
    } catch (e) {}
    // During an animated collapse, NEVER instant-kill the player at swap time (before
    // anything has fallen!): collapse.js crushes actors physically when falling chunks
    // actually hit them. Only run instant killInside() when snapping straight to rubble.
    if (isSnap) killInside(rec);
  }

  // Use the same local volume for a collapsed lot and a network occupant.
  // A passing aircraft, tunnel or pedestrian beside a rotated facade is outside.
  function insideBuilding(b, x, y, z, scale = 0.5) {
    const gy = b.gy || 0, height = b.h > 0 ? b.h : storeysOf(b) * (b.FH || 3.2);
    if (!(y >= gy - 0.35 && y < gy + height + 0.15)) return false;
    const t = turned(b, x - b.ox, z - b.oz);
    return Math.abs(t.x) < b.w * scale && Math.abs(t.z) < b.d * scale;
  }
  S.insideBuilding = insideBuilding;

  function killInside(rec, snap = true) {
    const b = rec.b, scale = snap ? 0.48 : 0.5;
    const contains = (x, y, z) => insideBuilding(b, x, y, z, scale);
    const cause = snap ? "crushed in the collapse" : "buried in the collapse";
    const byPlayer = !!rec.byPlayer;
    try {
      if (CBZ.residents) CBZ.residents.down(b, { byPlayer });
      CBZ.crowds?.crush?.(b.ox, b.oz, Math.hypot(b.w, b.d) * scale, { contains, cause, byPlayer });
      for (const p of (CBZ.cityPeds || []).slice()) {
        if (!p || p.dead || !p.pos || !contains(p.pos.x, p.pos.y, p.pos.z)) continue;
        CBZ.cityKillPed?.(p, { fromX: b.ox, fromZ: b.oz, force: snap ? 8 : 10, fling: snap ? 5 : 7, byPlayer }, cause);
      }
      // The animated path already uses falling chunks to test player contact.
      const PL = CBZ.player;
      if (snap && PL && !PL.dead && PL.pos && contains(PL.pos.x, PL.pos.y, PL.pos.z)) {
        CBZ.cityHurtPlayer?.(9999, b.ox, b.oz, cause, false, null, false);
      }
    } catch (e) {}
  }

  /* THE PER-FRAME CHOREOGRAPHY MOVED to city/collapse.js, which ticks its own
     jobs at update order 34.46 (immediately behind this file's 34.45, so a
     building condemned by a wave this frame starts falling the same frame).
     This file kept the parts only it can own: the concurrency cap, the swap,
     the aftermath handoff and the ledger. */

  /* ---- the ground impact + handoff to demolition.js ---------------------- */
  function finishCollapse(rec, snap) {
    const b = rec.b, lot = rec.lot, bare = !hasShell(lot);
    if (snap) hideReal(rec, true);              // the un-animated path still has to clear the block

    if (!snap) killInside(rec, false);

    rec.stage = STAGE.RUBBLE;
    // the wound dressing goes with the building it was hung on — demolition.js
    // owns the picture from here (rubble → cleared → scaffold → rebuilt)
    try { if (CBZ.collapse && CBZ.collapse.skinClear) CBZ.collapse.skinClear({ key: rec.key, ox: b.ox, oz: b.oz }); } catch (e) {}
    rec.burnt = rec.fires.length > 0;
    rec.fires.length = 0;
    rec.yield = null;
    burningRecs.delete(rec);
    yielding.delete(rec);

    // AFTERMATH IS demolition.js's JOB. It already owns the deterministic
    // rubble pile, the in-game-calendar rebuild arc, the save blob and the
    // net relay. We do NOT reimplement any of that — we hand it the lot.
    // `quiet` suppresses its own collapse FX (we just did a much bigger one)
    // and its own batch-hide is idempotent with ours.
    try {
      if (CBZ.cityDemolition && CBZ.cityDemolition.destroy) CBZ.cityDemolition.destroy(lot, { quiet: true });
    } catch (e) {}

    if (!snap) { try { wake(rec); } catch (e) {} } else if (!rec.controlled) outage(b.ox, b.oz, 45, 200);

    // MISSION SEAM — "bomb a city if you join the army" hangs off this.
    if (typeof S.onCollapse === "function") {
      try { S.onCollapse({ x: b.ox, z: b.oz, lot: lot, by: rec.by, byPlayer: !!rec.byPlayer, storeys: b.storeys, key: rec.key }); } catch (e) {}
    }
    // Post to the city event bus so panic/police/news react to a building
    // coming down the same way they react to any other atrocity.
    try {
      if (CBZ.cityEvent) CBZ.cityEvent("explosion", { x: b.ox, z: b.oz, panic: 60, damage: 40, collapse: true, storeys: b.storeys | 0 }, { silent: true, noWanted: !rec.byPlayer, throttle: bare ? 3000 : 0 });      // (a town far off is one piece of news, not three hundred)
    } catch (e) {}
  }

  /* ---- the exit plume (penetration read) --------------------------------- */
  // Energy that made it through the structure blows out the far side: a cone
  // of debris and dust downrange. One composed beat on the pooled systems.
  function exitPlume(x, y, z, nx, nz, strength) {
    const s = Math.min(3, strength);
    try {
      // cityEjectaCone (crashfx.js) is the composed EXIT read: spall thrown
      // downrange in a cone, a lance of hot gas ahead of it, directed slab dust
      // and a smoking mouth. Written for exactly this case — using it is the
      // difference between consolidating and quietly shipping a second one.
      // cityWallRuin is the WRONG read here: it pours everything DOWN the face
      // with a heap and rebar, which is a warhead that STOPPED.
      if (CBZ.cityEjectaCone) { CBZ.cityEjectaCone(x, y, z, nx, nz, 1.0 + s); return; }
      // fallback for a partial load (crashfx absent or older)
      if (CBZ.cityChunk) CBZ.cityChunk(x, y, z, { count: Math.round(5 + 6 * s), force: 8 + 6 * s, dirx: nx, dirz: nz });
      if (CBZ.cityDustKick) CBZ.cityDustKick(x + nx * 1.5, y, z + nz * 1.5, 1.4 + s);
    } catch (e) {}
  }
  S.exitPlume = exitPlume;

  /* ============================================================
     TICK — order 34.45: after systems/impactbus.js's wave sweep (34.4) and
     before city/demolition.js's phase ticker (34.5), so a building condemned
     by a wave this frame collapses and hands off within the same frame.
     Costs two length checks when nothing is damaged.
     ============================================================ */
  function drainDeferredSweeps() {
    if (!deferredSweepCount) return;
    // S.hit can allocate a ledger row, light floors, emit a stage beat and
    // condemn a building. Eight is the high-tier ceiling for all of that work
    // in one frame; low tiers drain two. The queue is finite: at most one entry
    // per lot per live wave.
    let budget = Math.max(1, Math.round(CBZ.qScale ? CBZ.qScale(2, 8) : 6));
    const mob = !!CBZ.isMobileDevice;
    const t0 = mob ? performance.now() : 0;
    let done = 0;
    while (budget-- > 0 && deferredSweepCount > 0) {
      if (mob && done >= 1 && performance.now() - t0 >= 2.5) break;
      let batch = deferredSweeps[deferredSweepHead];
      while (batch && batch.i >= batch.lots.length) {
        if (batch.pending && !batch.pending.size && batch.opts.waveId) {
          deferredByWave.delete(batch.opts.waveId);
        }
        deferredSweepHead++;
        batch = deferredSweeps[deferredSweepHead];
      }
      if (!batch) {
        deferredSweepCount = 0;
        break;
      }
      const lot = batch.lots[batch.i++];
      deferredSweepCount--;
      if (batch.pending) batch.pending.delete(lot);
      applySweptLot(lot, batch.x, batch.z, batch.amount, batch.opts);
      done++;
    }
    // Compact only after many completed batches. This never runs per lot and
    // keeps a long session from retaining old batch arrays.
    if (deferredSweepHead > 32 && deferredSweepHead * 2 >= deferredSweeps.length) {
      deferredSweeps.splice(0, deferredSweepHead);
      deferredSweepHead = 0;
    }
    if (!deferredSweepCount) {
      deferredSweeps.length = 0;
      deferredSweepHead = 0;
      deferredByWave.clear();
    }
  }

  // Drain the condemnation queue at a fixed budget per frame. Nearest-first,
  // so what the player can actually see comes down first and the far side of
  // the district catches up over the next second or two — the same priority
  // the deleted hand-rolled nuke loop used.
  function drainCondemned() {
    if (!condemned.length) return;
    let budget = CBZ.deviceClass === "phone" ? 1 : Math.max(1, Math.round(CBZ.qScale ? CBZ.qScale(1, 3) : 2));
    const mob = !!CBZ.isMobileDevice;
    const t0 = mob ? performance.now() : 0;
    let done = 0;
    const cam = CBZ.camera && CBZ.camera.position;
    while (budget > 0 && condemned.length) {
      if (mob && done >= 1 && performance.now() - t0 >= 2.5) break;
      // Select only the next visible-priority record. The old implementation
      // sorted the ENTIRE queue every frame, then shift() moved every remaining
      // element for each removal. A nuke made that O(frames*N log N). A bounded
      // nearest scan is O(budget*N), uses squared distance, and swap-removes in
      // O(1). Same nearest-first result, no repeated global reorder.
      // (one whose parcel is half up waits until it stands; and one he is looking at waits its turn to fall, for a while,
      //  before it is taken for a heap from one frame to the next)
      const busy = collapsing.length >= maxCollapses();
      let best = -1, bd = Infinity;
      for (let i = 0; i < condemned.length; i++) {
        const r = condemned[i];
        if (raising(r.lot)) continue;
        if (!cam) { best = i; break; }
        const b = r.b, dx = b.ox - cam.x, dz = b.oz - cam.z, d2 = dx * dx + dz * dz;
        if (best >= 0 && d2 >= bd) continue;
        if (busy && d2 < 9e4 && hasShell(r.lot) && CBZ.sightCanSee && CBZ.sightCanSee(b.ox, (b.h || 6) / 2, b.oz, Math.max(b.w, b.d) / 2)) {
          if (!(r.turn >= 0)) r.turn = clock + 40;
          if (clock < r.turn) continue;
        }
        bd = d2; best = i;
      }
      if (best < 0) break;
      const rec = condemned[best];
      condemned[best] = condemned[condemned.length - 1];
      condemned.pop();
      condemnedSet.delete(rec);                      // keep the membership mirror in lockstep
      if (!rec || rec.stage === STAGE.RUBBLE) continue;
      budget -= hasShell(rec.lot) ? 1 : 0.34;      // (a record: a heap, and nothing to take down)
      // Promote back to the animated path if a slot has opened since — the
      // spectacle is free when the budget allows it.
      if (CBZ.collapse && CBZ.CONFIG.COLLAPSE_V2 && collapsing.length < maxCollapses() && hasShell(rec.lot)) {
        rec.stage = STAGE.CRITICAL;                  // let beginCollapse re-enter cleanly
        beginCollapse(rec, rec.wound ? rec.wound.floor : 0);
      } else {
        finishCollapse(rec, true);
      }
      done++;
    }
  }

  if (CBZ.onUpdate) CBZ.onUpdate(34.45, function (dt) {
    if (!inCity()) { if (plumes) plumes.mesh.visible = false; return; }
    const d = dt > 0.25 ? 0.25 : dt;
    if (outages.length || embers.length || todo.length) stepWake(d); else clock += d;
    // (a wreck in a field has no house: its smoke stands all the same, and fades when it is out)
    if (!ledger.size && !collapsing.length && !condemned.length && !deferredSweepCount && !guests.size && !(plumes && plumes.mesh.visible) && !embers.length) return;
    if (deferredSweepCount) drainDeferredSweeps();
    if (condemned.length) drainCondemned();
    stepYields(d);
    stepFires(d);
  });

  /* ============================================================
     PUBLIC SURFACE — seams for neighbouring domains.
     ============================================================ */
  S.state = function (lot) {
    const rec = ledger.get(lot);
    if (!rec) return { stage: 0, dmg: 0, cap: lot && lot.building ? capacityOf(boxOf(lot) || lot.building) : 0, fires: 0 };
    return {
      stage: rec.stage, dmg: +rec.dmg.toFixed(2), cap: +rec.cap.toFixed(2),
      frac: +(rec.dmg / rec.cap).toFixed(3), fires: rec.fires.length,
      floors: Array.prototype.slice.call(rec.floors).map(function (v) { return +v.toFixed(3); }),
      // the numbers a probe needs to answer "why is/isn't it coming down"
      sever: +(rec.sever || 0).toFixed(3),
      loadPath: loadPathFailure(rec),
      doomedIn: rec.yield ? +(rec.yield.left - rec.yield.t).toFixed(2) : -1,
      woundFloor: rec.wound ? rec.wound.floor : -1,
      storeys: rec.floors.length,
      collapsible: collapsible(rec.lot),
      by: rec.by || null, byPlayer: !!rec.byPlayer,
    };
  };
  /* PERSISTENCE — damage is DATA keyed by lot ("x,z" of the lot centre), so a
     save, a guest joining, or a streamed slice coming back can re-apply it.
     Openings live in city/fracture.js's ledger (same keying); this carries the
     structure: damage, per-floor integrity, sever, which floors are gutted.
     Stages below COLLAPSING only — a collapsed lot is demolition.js's rubble
     record, which already persists. Burning is not restored (a fire is an
     event, not a state). */
  S.serialize = function () {
    const out = [];
    ledger.forEach(function (rec) {
      if (rec.stage >= STAGE.COLLAPSING) return;
      out.push({ k: rec.key, dmg: +rec.dmg.toFixed(2), sev: +(rec.sever || 0).toFixed(3),
        fl: Array.prototype.map.call(rec.floors, function (v) { return +v.toFixed(3); }),
        g: rec.gutted || null });
    });
    return { v: 1, r: out };
  };
  // A streamed guest already has the matching lot. Restore its ledger only,
  // without a second city scan, blast, player hit or structural transition.
  S.applyRow = function (row, lot) {
    if (!lot?.building || lot.demolished || row.k !== Math.round(lot.cx) + "," + Math.round(lot.cz)) return false;
    const rec = recFor(lot);
    if (rec.stage >= STAGE.COLLAPSING) return true;
    rec.dmg = Math.max(rec.dmg, +row.dmg || 0);
    rec.sever = Math.max(rec.sever || 0, +row.sev || 0);
    if (row.fl) for (let f = 0; f < rec.floors.length && f < row.fl.length; f++) rec.floors[f] = Math.min(rec.floors[f], +row.fl[f]);
    if (row.g) rec.gutted = Object.assign(rec.gutted || {}, row.g);
    const frac = rec.dmg / rec.cap;
    rec.stage = frac >= T_CRITICAL ? STAGE.CRITICAL : frac >= T_WOUNDED ? STAGE.WOUNDED : frac >= T_SCARRED ? STAGE.SCARRED : STAGE.INTACT;
    return true;
  };
  S.apply = function (blob) {
    const LL = allLots();
    if (!blob || !blob.r || !LL.length) return 0;
    const byKey = new Map();
    for (let i = 0; i < LL.length; i++) { const l = LL[i]; byKey.set(Math.round(l.cx) + "," + Math.round(l.cz), l); }
    let n = 0;
    for (const row of blob.r) if (row && S.applyRow(row, byKey.get(row.k))) n++;
    return n;
  };
  // a lot streamed out: drop its live record (the blob above is the memory)
  S.forgetLot = function (lot) { const rec = ledger.get(lot); if (rec && rec.stage < STAGE.COLLAPSING) { ledger.delete(lot); burningRecs.delete(rec); yielding.delete(rec); } };
  S.stateAt = function (x, z) { const lot = lotAt(x, z, 6); return lot ? S.state(lot) : null; };
  S.burning = function () {                                   // mission/HUD seam: every building on fire
    const out = [];
    burningRecs.forEach(function (rec) {
      if (rec.fires.length) out.push({ x: rec.b.ox, z: rec.b.oz, floors: rec.fires.length, stage: rec.stage });
    });
    return out;
  };
  // it has been condemned and its turn has not come: nobody raises it in the meantime (city/towngen.js, city/buildings.js)
  S.condemned = function (lot) { const rec = ledger.get(lot); return !!rec && rec.stage === STAGE.COLLAPSING && condemnedSet.has(rec); };
  S.collapsingCount = function () { return collapsing.length; };
  S.damagedCount = function () { return ledger.size; };
  S.list = function () {
    const out = [];
    ledger.forEach(function (rec) { out.push({ k: rec.key, stage: rec.stage, frac: +(rec.dmg / rec.cap).toFixed(3), fires: rec.fires.length }); });
    return out;
  };
  // Full restore for a new run — called alongside demolition.reset().
  //
  // A job that has passed its pre-shudder has ALREADY run hideReal(): the
  // building is batch-hidden and its colliders/platforms/LOS/doors are
  // unregistered, but it is not yet in demolition's ledger. Just dropping the
  // job would leave a permanently invisible, non-solid hole where a building
  // used to be, because demolition's own reset only rebuilds lots IT knows
  // about. So hand every in-flight teardown to demolition first — it lands in
  // that ledger, and the reset running immediately behind us rebuilds it.
  S.reset = function () {
    for (let i = collapsing.length - 1; i >= 0; i--) {
      const job = collapsing[i];
      // collapse.js owns the shell; its own reset() (called just below) frees
      // every shell and every fragment in flight in one pass.
      if (job.phase >= 1 && job.rec && job.rec.stage !== STAGE.RUBBLE) {
        try {
          if (CBZ.cityDemolition && CBZ.cityDemolition.destroy) CBZ.cityDemolition.destroy(job.lot, { quiet: true, silent: true });
        } catch (e) {}
      }
    }
    collapsing.length = 0;
    try { if (CBZ.collapse) CBZ.collapse.reset(); } catch (e) {}
    // queued-but-untouched condemnations never ran hideReal, so they just drop
    // (one its parcel has left out on that account is raised after all)
    for (const r of condemned) if (!hasShell(r.lot) && CBZ.cityDemolition && CBZ.cityDemolition.raise) CBZ.cityDemolition.raise(r.lot);
    condemned.length = 0;
    condemnedSet.clear();
    deferredSweeps.length = 0;
    deferredSweepHead = 0;
    deferredSweepCount = 0;
    deferredByWave.clear();
    yielding.clear();
    burningRecs.clear();
    for (const o of outages) if (CBZ.cityLampsOut) CBZ.cityLampsOut(o.x, o.z, o.r, false);
    outages.length = embers.length = todo.length = 0;
    ledger.clear();
    fireAcc = 0;
  };
  // dev/QA: read the whole system's numbers from a CDP probe, no rendering.
  S.debug = function () {
    return {
      damaged: ledger.size, collapsing: collapsing.length,
      queued: condemned.length, waveHitsPending: deferredSweepCount,
      maxConcurrent: maxCollapses(), burning: burningRecs.size, yielding: yielding.size,
      maxStoreys: maxCollapseStoreys(),
    };
  };

  // A fresh run should not inherit a burning skyline. cityGlassReset is the
  // existing run-reset chokepoint demolition.js already hangs off; wrap it the
  // same lazy, marker-copying way (CLAUDE.md's wrapper rule) so both resets
  // fire and neither clobbers the other.
  if (CBZ.onUpdate) CBZ.onUpdate(0.02, function () {
    const orig = CBZ.cityGlassReset;
    if (typeof orig !== "function" || orig._structResetWrapped) return;
    const wrapped = function () { try { S.reset(); } catch (e) {} return orig.apply(this, arguments); };
    for (const k in orig) if (k.endsWith("Wrapped")) wrapped[k] = orig[k];
    wrapped._structResetWrapped = true;
    CBZ.cityGlassReset = wrapped;
  });
})();
