/* ============================================================
   city/swim.js — BEING IN THE WATER (the WATER V2 swimmer).

   The city is ringed by ocean and the shoreline is a real signed field
   (city/waterfield.js), so leaving land has to put you IN the water — not
   standing on an invisible floor under a blue plane. It always did that
   much. What it did NOT do was feel like water:

     • the body's altitude was ASSIGNED (`P.pos.y = seaY - 1.28`) with a
       hardcoded sine bob and `P.vy = 0` every frame — no buoyancy, no
       momentum, nothing to dive with;
     • "in water" was a BOOLEAN, so wading off a beach snapped you from a
       6.4 m/s sprint into a 0.9 m/s paddle in one frame;
     • there was no vertical axis at all — you could not go under;
     • air was P.stamina, the same bar combat and sprinting spend, drained
       at 16.5/s and called drowning.

   THIS FILE NOW OWNS FOUR THINGS.

   1. GRADUATED SUBMERGENCE, NOT A FLAG. Every water decision reads a 0..1
      scalar `sub = clamp01((surfaceY - feetY) / BODY_H)` and derives
      `swimFactor = min(1, sub / SWIM_BLEND)` from it. Control, speed and
      drag are BLENDED by that factor, so wading into a beach slows you
      progressively instead of toggling a state. There is no frame where
      you are "half in" and behaving like you are fully out.

   2. REAL DYNAMICS. The swimmer carries its own velocity. Every frame:
      drag first (`v *= 1 - WATER_DRAG * sub * dt`), THEN stroke
      acceleration toward the desired velocity, capped by SWIM_ACCEL — so
      you glide when you let go and you keep the momentum you brought in
      off a bridge. Vertically it is a damped buoyancy oscillator around
      the live wave surface (`vy += G_WATER * (buoy * sub - 1) * dt`,
      `vy *= exp(-VDRAG * dt)`), which is unconditionally stable at any dt
      and self-centres on the float line: the head genuinely rides above
      and below the waterline as swells roll under you, and a dive comes
      back up on its own because a human body is positively buoyant.

   3. A VERTICAL AXIS. Hold the crouch key (Ctrl/C — free while swimming,
      the stance machine stands down) to dive, hold Space to rise. Both
      are acceleration-limited approaches, never instant. Depth is capped
      by waterfield's bathymetry so you cannot swim through the seabed.

   4. BREATH, NOT STAMINA. `P.breath` is its own resource (seconds of air,
      BREATH_MAX ≈ 28s — GTA V's published base) and only drains while the
      HEAD is actually under. It refills fast at the surface. Stamina still
      pays for hard strokes (the existing sprint economy in city/mode.js
      already drains it — we only cancel the idle regen), so tiring out and
      running out of air are finally two different things. Damage routes
      through the ONE pipeline, `CBZ.cityHurtPlayer(.., "drowned", ..)` —
      the substring "drown" is load-bearing for city/death.js's wound
      filter and modes/survival.js's feed colouring.

   HOW THIS COOPERATES WITH systems/physics.js (which we never edit): the
   main pass runs at order 45.8, AFTER movement/collision and BEFORE the
   camera (50) and the rigs read positions, so the water owns the final
   altitude and pose for the frame. Horizontal INTENT is recovered from
   the displacement physics applied this frame (pos - lastPos), which is
   why we anchor `lastX/lastZ` at the end of every pass. A second, tiny
   pass at order 9.9 runs just BEFORE physics purely to catch a fall into
   the sea: the walkable floor is flat y=0 EVERYWHERE over open water
   (only registered landmasses raise it), so physics would otherwise land
   a bridge dive on that phantom floor and bill it as fall damage. We take
   the entry a beat early, bank the impact speed as plunge momentum and
   zero `_fallPeak`.

   NEIGHBOUR SEAM — anything that needs to know about the swimmer (shark
   and predator AI, missions, HUD) should call ONE function:

       CBZ.citySwimState()  ->  { swimming, submergence, depth, breath,
                                  diving, treading, x, y, z,
                                  surfaceY, headUnder, speed }

   It is allocation-free (one reused object) and safe to call every frame
   from anywhere. `CBZ.citySwimming()` (bool) and the `CBZ.cityWaterAt`
   fallback are kept unchanged because other files already call them.

   FLAGS (all default ON, each an independent one-line revert):
     WATER_SWIM_V2 — the dynamics above. OFF -> the exact legacy direct-Y
                     swim, kept intact below as legacyStep().
     WATER_BREATH  — the breath meter. OFF -> the legacy stamina-as-air.
     WATER_DIVE    — the vertical axis. OFF -> you stay at the surface.
   `CFG.WATER_V2 === false` (world/water_spec.js) stands all three down.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  // ---- FLAGS ---------------------------------------------------------------
  // WATER_SWIM_V2 (owner: "water that is real to be IN"). ON → graduated
  // submergence, carried velocity + drag, buoyancy instead of an assigned Y,
  // momentum-preserving water entry, two animation moods.
  // Flip false (or ?cfg_WATER_SWIM_V2=0) for the exact prior swim.
  if (CFG.WATER_SWIM_V2 == null) CFG.WATER_SWIM_V2 = true;
  // WATER_BREATH. ON → P.breath is its own air meter; drowning damage starts
  // only after it empties and only while the head is under. OFF (or
  // ?cfg_WATER_BREATH=0) → the legacy behaviour: swimming drains P.stamina at
  // DRAIN/s and an empty stamina bar is what drowns you.
  if (CFG.WATER_BREATH == null) CFG.WATER_BREATH = true;
  // WATER_DIVE. ON → Ctrl/C dives, Space rises, depth capped by bathymetry.
  // OFF (or ?cfg_WATER_DIVE=0) → the swimmer is pinned to the surface as before.
  if (CFG.WATER_DIVE == null) CFG.WATER_DIVE = true;
  // WATER_BOARD_BOATS. ON → a floating hull in reach is a way OUT of the water:
  // the same "[Space] climb out" haul-up that gets you onto a quay also gets you
  // aboard a boat, over its transom. OFF → boats are not offered and the
  // haul-out considers only static land, exactly as before.
  //
  // WHY THIS EXISTS: every existing climbSpot() candidate is a piece of STATIC
  // land — the city quay, the bridge, the annex, a registered region shore. Swim
  // out to your own moored yacht and there was no way aboard at all; you could
  // buy a hull and then tread water beside it. A boat is also the first spot in
  // this function that can MOVE, which is why the record it returns carries its
  // own landing height and a hull reference instead of assuming CBZ.floorAt.
  if (CFG.WATER_BOARD_BOATS == null) CFG.WATER_BOARD_BOATS = true;
  // ---- A SWIMMER FLOATS ------------------------------------------------------
  // A person with air in the lungs floats: stop swimming and you ride at the
  // tread line (TREAD_DEPTH below) with the waterline at the chin. Space swims
  // up, Ctrl/C dives, and from under the water with no input the body comes
  // back up on its own. Only a body that has stopped swimming for good sinks:
  // the dead and the drowned leave this file, the unconscious go down here.
  // SWIM_CHUM — a wounded swimmer bleeds into the water and sharks smell it.
  // One-line revert: false and the goreChum handle is never opened, which is
  // byte-identical to the behaviour before this existed.
  if (CFG.SWIM_CHUM == null) CFG.SWIM_CHUM = true;

  function v2On() { return CFG.WATER_SWIM_V2 !== false && CFG.WATER_V2 !== false; }

  // ---- BODY + WATER CONSTANTS ---------------------------------------------
  const BODY_H = 1.7;          // matches physics.js BODY_H — the submergence unit
  const EYE_H = 1.55;          // head/eye height above P.pos.y (the feet)
  const CHEST_H = 0.95;        // where "depth" is measured from, for predators
  // How far ABOVE the live surface you can still be and count as entering.
  // (Kept from the previous implementation: it is the old absolute `y <= 0.6`
  // expressed relative to mean sea level, so calm-water behaviour is unchanged.)
  const WADE_ABOVE = 1.08;
  const QUAY = 28;             // land extends this far past the road grid (world.js)

  // ---- BOARDING A HULL FROM THE WATER -------------------------------------
  // The boarding point on any boat is the TRANSOM / swim platform — the one
  // place on a hull that sits at water level, and on a real motor yacht it is
  // literally the embarkation point (the tender ties up there). So we offer the
  // stern and land you a step FORWARD of it, in the cockpit, rather than on the
  // platform lip where the next swell would wash you back off.
  const BOARD_REACH = 3.2;     // m from the transom you can reach up and haul in
  const BOARD_MAX_V = 3.0;     // m/s — you cannot board a hull that is under way
  const BOARD_STEP_IN = 0.9;   // m forward of the transom the landing sits
  // ANY DECK IN ARM'S REACH (a pontoon, a pile jetty, a slipway, a gangway, a
  // boat's side deck, the steps at the root of a mole). The swimmer's centre
  // is held 0.55 m off a float by its side, so a 0.8 m marina finger spans
  // 0.55-1.35 m from you: the old single ring at 2.4 m always sampled the water
  // PAST it and you could never climb onto one. Rings from 0.75 m out, walked
  // from the inside, so each bearing answers with the nearest edge it meets.
  const DECK_RINGS = [0.75, 1.1, 1.5, 1.95, 2.45];
  const DECK_PROBES = 16;      // bearings — 22.5deg apart
  const DECK_REACH_UP = 1.9;   // m above the LIVE surface you can still haul up
                               // onto. Higher than this needs a ladder, and a
                               // superyacht's main deck is deliberately out of
                               // reach — you board it over the swim platform.

  // "Is this vehicle a boat" is written out identically in city/vehicles.js
  // (isMarineCar) and world/water_buoyancy.js (isMarine). world/water_hulls.js
  // publishes the single shared predicate; we consume THAT and keep the same
  // body inline as the degrade-safe fallback, so this file never adds a fourth
  // independent copy of the test.
  // ---- STANDING ON SOMETHING THAT FLOATS ----------------------------------
  // The wade test claims you the moment your feet drop below the LIVE surface
  // plus WADE_ABOVE. That is correct over open water and wrong the instant you
  // are standing on something floating ON it: a boat's cockpit sole sits only
  // ~0.7m over mean sea level, so the first swell crest that rolls under a
  // moored hull raises `surf` past your feet and the water claims a player who
  // is plainly standing on a deck — you would get dragged off your own yacht
  // every few seconds. Same for a marina's floating pontoon, which by
  // definition tracks the water it is floating on.
  //
  // The general answer, not a boat special case: if a moving-platform rig is
  // currently carrying you (systems/platforms_moving.js), a DECK owns your feet
  // this frame and the water does not get a vote. Feature-detected — with that
  // module absent this is always false and every water decision is byte-
  // identical to before.
  function onFloatingDeck() {
    return !!(CBZ.movingPlatformRiding && CBZ.movingPlatformRiding());
  }
  // Standing on something BUILT over the water (a pontoon, a jetty, a quay
  // step) is not being in the water, ridden or not: the ride test drops for a
  // frame whenever the deck moves faster than the feet, and that frame used to
  // throw you into a swim from a dry deck.
  // AND WHOEVER IS IN THE AIR OVER ONE COMES DOWN ON IT: however high he is.
  // It asked for feet within 0.3 m of the planks, so a jump on a pier (feet at
  // 0.5, a metre over the sea) was a swim, through the planks; and the claim
  // on a fall (order 9.9) never asked at all.
  function onBuiltDeck(P, surf) {
    // (a bridge's roadway and a raised quay are the ground's own height, not a platform)
    const f = CBZ.floorAt ? CBZ.floorAt(P.pos.x, P.pos.z, P.pos.y) : 0;
    if (f > 0.05 && f > surf - 0.35 && P.pos.y >= f - 0.3) return true;
    if (!CBZ.builtTopAt) return false;
    return CBZ.builtTopAt(P.pos.x, P.pos.z, P.pos.y + 0.1) > surf - 0.35;
  }

  function marineHull(car) {
    if (CBZ.isMarineHull) return !!CBZ.isMarineHull(car);
    if (!car) return false;
    const feel = car._playerCarFeel;
    if (feel) return !!feel.marine;
    return !!(car.model && car.model.body === "boat");
  }

  // Water column depth model near the coast. The rendered world has NO
  // queryable submerged geometry — the continent plate carves a seabed into
  // its vertices but CBZ.cityGroundHeightAt clamps every provider at 0, and
  // waterfield's own depthAt already starts at 1.1m AT the waterline. So the
  // wade band is synthesised from waterfield's signed shore distance:
  // SHELF_SLOPE metres of depth per metre out, capped by that bathymetry.
  // KEPT DELIBERATELY NARROW (~1.2m of wading): the same shore field describes
  // a vertical harbour seawall as well as a beach, and a wide synthetic shelf
  // would let you "stand" in open water beside a quay. The haul-out prompt is
  // therefore offered in the wade band too, so the seawall escape never
  // depends on being in the swim state.
  const SHELF_SLOPE = 1.10;    // ~1.2m of wading before you are off your feet
  const SWIM_DEPTH = 1.35;     // water this deep and you are swimming, not wading
  const STAND_DEPTH = 1.05;    // shallower than this and you get your feet back
  const SWIM_BLEND = 0.5;      // submergence at which control is FULLY aquatic

  // ---- SWIM DYNAMICS -------------------------------------------------------
  // Drag is what kills the floaty feel: applied BEFORE the stroke every frame,
  // so releasing the stick is a glide with a ~0.75s time constant rather than a
  // dead stop, and a sprint carried off a quay bleeds off in the water.
  const WATER_DRAG = 1.35;     // 1/s at full submergence
  const SWIM_ACCEL = 7.0;      // m/s^2 — how hard the stroke can change velocity
  const SWIM_SPEED = 1.35;     // m/s cruise (a real steady front crawl)
  const SWIM_SPEED_FAST = 2.15;// m/s while holding shift (costs stamina, below)
  const WADE_SLOW = 0.58;      // fraction of the walk step removed at full wade
  // Vertical. G_WATER is deliberately NOT the world's cartoon gravity (22):
  // everything underwater is slower, and this pairs with VDRAG to give a
  // ~2.4s bob period at damping ratio ~0.5 — an underdamped settle that reads
  // as a body riding a swell instead of a lift arriving at a floor.
  const G_WATER = 9.0;
  const VDRAG = 2.6;           // 1/s exponential damping on vertical velocity
  const DIVE_SPEED = 2.2, DIVE_ACCEL = 4.5;   // m/s, m/s^2 downward kick
  const RISE_SPEED = 2.0, RISE_ACCEL = 5.0;   // m/s, m/s^2 upward kick
  const DIVE_BUOY = 0.30;      // lungs emptied: buoyancy scale while actively diving
  // An unconscious body (lungs slack, nothing kicking) is slightly denser than
  // the water: terminal ~0.85 m/s down against the damping (1 - 0.85*VDRAG/G).
  const LIMP_BUOY = 0.7544;
  /* THE TREAD LINE. Treading water (Space held at the surface) a body rides
     upright with the waterline at the chin: the feet TREAD_DEPTH down and the
     eyes ~0.1 m clear. The positive-buoyancy body is neutral exactly there and
     the kick that brings you up from below fades out as you reach the line,
     so holding Space holds you IN the water. (It was the full float body plus
     a constant kick, which balanced with the feet ~0.57 m down: the chest and
     thighs out of the water, a body kneeling on the sea.) */
  const TREAD_DEPTH = 1.45;
  const TREAD_SUB = TREAD_DEPTH / BODY_H;          // 0.853
  const SURFACE_BUOY = 1 / TREAD_SUB;              // 1.172: neutral at the tread line
  const BED_CLEAR = 0.35;      // never let the feet go below the bed by more than this
  const ENTRY_KEEP = 0.45;     // fraction of the fall speed kept as plunge momentum
  const ENTRY_MAX = 6.5;       // m/s cap on that plunge (a bridge dive, not a torpedo)
  const ENTRY_HMAX = 4.0;      // m/s cap on the horizontal momentum carried in
  const FALL_GUARD = 3.0;      // metres above the surface at which we claim the fall
  const TELEPORT_V = 14;       // m/s of applied step above which we assume a teleport

  // ---- BREATH --------------------------------------------------------------
  const BREATH_MAX = 28;       // seconds of air (GTA V's published base ~25-30s)
  const BREATH_REFILL = 9.0;   // seconds-of-air recovered per second at the surface
  const BREATH_WARN = 0.30;    // fraction at which the warning starts flashing
  const DROWN_GRACE = 1.2;     // soft-fail window after the air runs out
  const DROWN_DPS = 6;         // hp/s once that window closes (applied per second)
  // The legacy (WATER_BREATH=0) numbers, unchanged.
  const DRAIN = 16.5;          // stamina/s — beats mode.js's 14/s regen by ~2.5
  const DROWN = 5;             // hp/s once the tank is empty
  // Swimming should tire you even when you are not sprinting. mode.js regens
  // 14/s whenever P.sprint is false, so this only has to cancel it and leave a
  // slow bleed; holding shift already drains 24/s through the existing sprint
  // economy (physics.js sets P.sprint at order 10, mode.js spends it at 31 —
  // we do not need, and must not add, a second drain for that).
  const SWIM_TIRE = 15;

  // ---- STATE ---------------------------------------------------------------
  let swimming = false;
  let px = 0, pz = 0;                  // last pass's position (the intent anchor)
  // The player's swimmer record. The ANIMATION half of it (stroke/tread/mood/
  // bob/beat/rate/thrash) is character.js's shared swim-cycle state — the very
  // same record entities/survivorbot.js gives every one of its ninety-nine
  // people — so there is one stroke cycle in this game and this is the player's
  // copy of it, not a second implementation with the same numbers typed twice.
  const S = Object.assign(CBZ.makeSwimAnim ? CBZ.makeSwimAnim() : {
    stroke: 0, tread: 0, mood: 0, treading: false, bob: 0, beat: 0, rate: 1, thrash: 0,
  }, {
    vx: 0, vz: 0, vy: 0,               // the swimmer's own velocity
    y: 0,                              // the altitude we own
    sub: 0, surf: 0, bed: 0,           // last sampled submergence / surface / depth
    diving: false, headUnder: false, sinking: false,
    hurtT: 0, drownT: 0, gaspAt: -9e9,
  });
  let drownDeaths = 0;          // real drownings this session
  let breath = BREATH_MAX;
  let climbPress = false;              // consumed keydown/tap edge (see below)
  let climbWait = 0;                   // how long a press has waited for the surface
  // The live haul-out offer, refreshed by climbStep and read by publish(). ""
  // means "no way out in reach"; otherwise it is the worded verb ("Climb out" /
  // "Climb aboard"), because WHERE the haul-up puts you is the thing the label
  // has to say when a quay and a moored hull are both within arm's length.
  let climbVerb = "";
  let touchVert = 0, touchVertT = -9;  // touch-driven dive/rise, with a stale sweep
  const swimCurrent = { x: 0, z: 0 };

  /* ============================================================
     THE DISASTER ISLAND IS WATER TOO (SURV_SHARED_SWIM).

     This module was gated to `g.mode === "city"` for its whole life, so the
     survival mode — the one whose headline event is a TSUNAMI — had no
     swimmer at all. systems/disasters.js had therefore hand-rolled a second
     one: a private buoyancy step, stamina-as-air, a duplicate stroke pose at
     order 46.5, and an 18 hp/s damage-over-time on anyone standing in more
     than 1.5 m of water. The owner's verdict on that was "when in water you
     just insta die it's so dumb", and he was describing a DOT with no breath
     meter, no surface to reach for and no decision in it.

     Nothing here is re-implemented for the island. The arena publishes the
     same three answers the city's waterfield publishes — CBZ.survSeaHeightAt
     (the shared swell table), CBZ.survFloodDepthAt, CBZ.survWaterAt — and the
     four seams below route to them. Everything else (graduated submergence,
     carried velocity, the buoyancy oscillator, the float, the 28 s breath
     tank, the climb-out) is the code the city already runs, untouched.

     SURV_SHARED_SWIM=false restores the old gate: no swimmer on the island.
     ============================================================ */
  if (CFG.SURV_SHARED_SWIM == null) CFG.SURV_SHARED_SWIM = true;
  function survOn() {
    return CFG.SURV_SHARED_SWIM !== false && CBZ.islandModeOn(g.mode) &&
      !!(CBZ.surv && CBZ.surv.arena && CBZ.survSeaHeightAt);
  }
  // A descriptor with the shape the rest of this file expects. `minX` must be
  // finite (every gate tests `A.minX == null`); the rect is the island's own
  // bounding box, and `surv` is what routes the four seams below.
  const _survA = { surv: true, minX: 0, maxX: 0, minZ: 0, maxZ: 0, A: null };
  function survArena() {
    const A = CBZ.surv.arena, c = A.center, r = A.radius;
    _survA.A = A;
    _survA.minX = c.x - r; _survA.maxX = c.x + r;
    _survA.minZ = c.z - r; _survA.maxZ = c.z + r;
    return _survA;
  }
  function arena() {
    if (survOn()) return survArena();
    return g.mode === "city" ? (CBZ.city && CBZ.city.arena) : null;
  }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  /* DROWNING GOES THROUGH THE MODE'S OWN DEATH PIPELINE, and there is exactly
     one of those per mode. In the city that is cityHurtPlayer -> death.js ->
     cityKillPlayer (which killfeed.js wraps). On the island it is
     CBZ.surv.hurt, which owns placement, the ragdoll death-cam and the
     spectate handover — routing an island drowning through cityHurtPlayer
     would kill the player without any of that. The CAUSE STRING is identical
     either way, because "drown" is what city/death.js's wound filter and
     modes/survival.js's feed colouring both pattern-match on. */
  /* A MOVING BODY OF WATER MOVES YOU. The city's current comes from
     waterfield.js (coastline-aware, so it drifts you along a beach but never
     conveyor-belts you through it). The island's comes from the ONE published
     disaster-water descriptor (water_spec.js's waterEventSample) — which is
     the tsunami's own flow, so being swept downstream in the inundation is
     the same code path as being carried by a tide. Neither one is a second
     current model; this function only chooses which field is speaking. */
  const _curSample = {};
  const _wsFlow = {};
  const _orb = { x: 0, z: 0 };
  /* THE WATER CARRIES YOU. With the sea's one water query present, a body in
     the water goes where the water goes: its flow (current, a tsunami's
     run-up and backwash, a flood down a street) moves you whole, and the
     waves' orbital motion surges you forward on a crest and back in a trough.
     Your stroke is through the water on top of that. Returns true when it
     spoke (the older current paths below then stand down). */
  function waterCarry(P, step) {
    if (typeof CBZ.waterSurfaceAt !== "function" || !CBZ.waterSample) return false;
    const w = CBZ.waterSample(P.pos.x, P.pos.z, _wsFlow, P);
    if (!w.wet) return true;
    let ox = 0, oz = 0;
    if (CBZ.waterOrbitalAt) { const o = CBZ.waterOrbitalAt(P.pos.x, P.pos.z, undefined, _orb); ox = +o.x || 0; oz = +o.z || 0; }
    P.pos.x += (w.vx + ox) * step;
    P.pos.z += (w.vz + oz) * step;
    return true;
  }
  function applyCurrent(P, step) {
    if (waterCarry(P, step)) return;
    // the waves' orbital surge, on the sea-only path
    if (CBZ.waterOrbitalAt) {
      const o = CBZ.waterOrbitalAt(P.pos.x, P.pos.z, undefined, _orb);
      P.pos.x += (+o.x || 0) * step; P.pos.z += (+o.z || 0) * step;
    }
    if (survOn()) {
      // a ROUTED flood (systems/flashflood.js) speaks for its own water: the
      // current is the solved one at this point, down whichever channel
      if (CBZ.groundWaterField && CBZ.groundWaterField() && CBZ.groundWaterFlowAt) {
        const f = CBZ.groundWaterFlowAt(P.pos.x, P.pos.z, swimCurrent);
        if (f.speed > 0.02) { P.pos.x += f.x * step * 0.34; P.pos.z += f.z * step * 0.34; return; }
      }
      if (!CBZ.waterEventSample) return;
      const s = CBZ.waterEventSample(P.pos.x, P.pos.z, null, _curSample);
      if (!s.active || !s.wet) return;
      const nx = P.pos.x + (s.currentX || 0) * step * 0.34;
      const nz = P.pos.z + (s.currentZ || 0) * step * 0.34;
      if (CBZ.survWaterAt(nx, nz)) { P.pos.x = nx; P.pos.z = nz; }
      return;
    }
    // a live disaster-water event (a CITY tsunami's undertow) outranks the
    // ambient coastal drift — same seam the island uses, one current model
    if (CBZ.waterEventSample) {
      const s = CBZ.waterEventSample(P.pos.x, P.pos.z, null, _curSample);
      if (s && s.active && s.wet && (s.currentX || s.currentZ)) {
        const nx = P.pos.x + (s.currentX || 0) * step * 0.34;
        const nz = P.pos.z + (s.currentZ || 0) * step * 0.34;
        if (!CBZ.waterField || !CBZ.waterField.isSurfaceWater || CBZ.waterField.isSurfaceWater(nx, nz, 0.5) || (CBZ.cityWaterAt && CBZ.cityWaterAt(nx, nz))) { P.pos.x = nx; P.pos.z = nz; }
        return;
      }
    }
    if (!CBZ.waterField || !CBZ.waterField.currentAt) return;
    const cur = CBZ.waterField.currentAt(P.pos.x, P.pos.z, undefined, swimCurrent);
    const nx = P.pos.x + cur.x * step * 0.34, nz = P.pos.z + cur.z * step * 0.34;
    if (CBZ.waterField.isSurfaceWater(nx, nz, 0.5)) { P.pos.x = nx; P.pos.z = nz; }
  }

  /* THE TORRENT (2026-10-20). Fast flood water is not a drift you swim
     against, it takes you: drag acts on your velocity RELATIVE to the water,
     so in a tsunami's run-up or backwash, or a flash flood's channel, you go
     toward the water's own speed in a second or two, the stroke buys a little
     steering and no more, and the eddies buffet you across the current and
     heave you up and down. Read off CBZ.waterTurbidAt (world/tsunami_silt.js),
     the same current the underwater medium grades by, so what you see go past
     and what carries you are one flow. Below ~0.8 m/s it is nothing at all. */
  const _torQ = {};
  let torT = 0;
  function torrent(P, fdt) {
    S.torrent = 0;
    // the sea's one water query carries the body whole (waterCarry): one flow
    if (!CBZ.waterTurbidAt || typeof CBZ.waterSurfaceAt === "function") return;
    const q = CBZ.waterTurbidAt(P.pos.x, P.pos.z, _torQ);
    const sp = q.speed;
    if (!(sp > 0.8)) return;
    const t = clamp01((sp - 0.8) / 3.2), k = t * t * (3 - 2 * t);
    torT += fdt;
    const a = 1 - Math.exp(-1.6 * k * fdt);
    S.vx += (q.u * 0.8 - S.vx) * a;
    S.vz += (q.v * 0.8 - S.vz) * a;
    const ux = q.u / sp, uz = q.v / sp;
    const n1 = Math.sin(torT * 1.9) * 0.6 + Math.sin(torT * 3.3 + 1.2) * 0.4;
    const n2 = Math.sin(torT * 1.3 + 2.1) * 0.6 + Math.sin(torT * 2.7 + 0.4) * 0.4;
    const n3 = Math.sin(torT * 1.6 + 4.0) * 0.6 + Math.sin(torT * 3.9 + 2.2) * 0.4;
    const g = sp * k * 1.1 * fdt;
    S.vx += (-uz * n1 + ux * n2 * 0.5) * g;
    S.vz += (ux * n1 + uz * n2 * 0.5) * g;
    S.vy += n3 * sp * k * 1.3 * fdt;
    S.torrent = k;
  }

  function hurtDrowning(P, dmg) {
    if (survOn() && CBZ.surv && CBZ.surv.hurt) {
      CBZ.surv.hurt(CBZ.surv.playerActor, dmg, { cause: "drowned" });
      return;
    }
    if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(dmg, P.pos.x, P.pos.z, "drowned", false, null, false);
  }

  // is (x,z) over open water? (outside every walkable land mass)
  let pool = null, poolExit = null;
  function waterAt(A, x, z) {
    // THE ISLAND: "water" is not a coastline test at all — the sea LEVEL moves
    // (CBZ.waterSurgeSet), so the only honest question is whether there is
    // water standing over the ground here. A flooded street answers yes.
    if (A && A.surv) return !!(CBZ.survWaterAt && CBZ.survWaterAt(x, z));
    // waterfield.js owns the rendered continent's exact signed coast.  Keep
    // the rect/circle branch only as a boot/legacy fallback.
    if (CBZ.waterField && CBZ.waterField.isSurfaceWater) {
      return CBZ.waterField.isSurfaceWater(x, z, 0);
    }
    if (x >= A.minX - QUAY && x <= A.maxX + QUAY && z >= A.minZ - QUAY && z <= A.maxZ + QUAY) return false;
    const B = A.bridge;
    if (B && x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ) return false;
    const I = A.annex;
    if (I && Math.hypot(x - I.cx, z - I.cz) <= I.radius + 1.5) return false;
    // worldmap.js islands & biomes are dry land too
    const regs = A.regions;
    if (regs && CBZ.cityRegionHit) {
      for (let i = 0; i < regs.length; i++) if (CBZ.cityRegionHit(regs[i], x, z, 0)) return false;
    }
    return true;
  }

  // Live surface Y at a point: the water's one query (swell, impact rings, a
  // tsunami bore, floodwater) plus every hull's wake reaching you, so a
  // speedboat passing lifts and drops you and a steep crest goes over your head.
  const _wsSurf = {};
  function surfAt(x, z) {
    if (CBZ.waterSample) return CBZ.waterSample(x, z, _wsSurf, CBZ.player).y;
    if (survOn()) return CBZ.survSeaHeightAt(x, z);
    return CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z)
      : (CBZ.waterSeaY ? CBZ.waterSeaY() : (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48));
  }

  // Metres of water over the bed. Near the waterline this is a synthesised
  // beach shelf (see SHELF_SLOPE above); offshore it defers to waterfield's
  // bathymetry. Never read CBZ.floorAt/groundAt out here: the walkable floor
  // is flat 0 over the whole sea, which is exactly the phantom floor this
  // module exists to stop you standing on.
  function bedDepthAt(x, z) {
    // THE ISLAND has a real, queryable bed — the arena's own height field —
    // so no synthetic shelf is needed or wanted here.
    //
    // MEAN, NOT THE LIVE CREST. The city's shelf (cityBedDepthAt, below) is
    // built from waterfield's static shore distance, so a wave rolling past
    // never changes how deep the water is here. The island's was being read off
    // the wavy surface, which made THIS number swing by metres at wave
    // frequency during a tsunami — and the swim/wade hysteresis right below
    // (enter at 1.35 m, leave at 1.05 m) turned that into several
    // enterWater/exitWater round-trips a second, each one a splash, an sfx, a
    // shake and a velocity reset. survFloodDepthMeanAt is the same water column
    // measured against mean sea level; the SURFACE query (surfAt) stays wavy.
    if (survOn()) {
      return Math.max(0, CBZ.survFloodDepthMeanAt
        ? CBZ.survFloodDepthMeanAt(x, z) : CBZ.survFloodDepthAt(x, z));
    }
    return cityBedDepthAt(x, z);
  }

  // THE CITY SEA'S WATER COLUMN, published so the world can be DRAWN from the
  // same model the swimmer is clamped against. world/terrain_overhaul.js reads
  // it to shape the visual shelf and world/water_underwater.js reads it to
  // grade the underwater colour, so "the bottom you can see" and "the bottom
  // you stop at" are one surface instead of two guesses 60 m apart. Pure
  // analytic field arithmetic — allocation-free, no rng.
  function cityBedDepthAt(x, z) {
    const wf = CBZ.waterField;
    let shelf = 99;
    if (wf && wf.shoreAt) shelf = Math.max(0, -wf.shoreAt(x, z)) * SHELF_SLOPE;
    const deep = CBZ.cityWaterDepthAt ? CBZ.cityWaterDepthAt(x, z) : 24;
    let d = Math.min(shelf, deep > 0 ? deep : 24);
    // THE BEACH HAS A DRAWN BED. Off the city beach the 1.1 m-per-metre shelf
    // above would put you chest deep one stride past the waterline, over sand
    // you can see sloping gently away under you. city/beach.js publishes the
    // sand it draws (mean sea level, never the live crest), and where it has
    // one the shallower of the two wins: you wade out the way the slope says.
    if (CBZ.cityBeachBedY) {
      const by = CBZ.cityBeachBedY(x, z);
      if (by != null && Number.isFinite(by)) {
        const bd = Math.max(0, (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48) - by);
        if (bd < d) d = bd;
      }
    }
    return Number.isFinite(d) ? Math.max(0, d) : 0;
  }
  CBZ.citySeaBedDepthAt = cityBedDepthAt;
  // World Y of that bed — what a renderer actually wants.
  CBZ.citySeaBedYAt = function (x, z) {
    const surf = CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z)
      : (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48);
    return surf - cityBedDepthAt(x, z);
  };

  // 0..1 body submergence at a feet position. Prefers the shared field if a
  // neighbour has published one; the inline form is the same definition.
  function submergenceAt(x, y, z, surf) {
    if (!pool && CBZ.waterSubmergenceAt) {
      const s = +CBZ.waterSubmergenceAt(x, y, z, BODY_H);
      if (Number.isFinite(s)) return clamp01(s);
    }
    return clamp01((surf - y) / BODY_H);
  }

  // nearest dry land in reach: REACH is measured to the water's EDGE (the
  // swimmer presses against the seawall collider and can never get closer
  // than that), but the LANDING point steps well past the wall's own collider
  // box so the haul-up can't be shoved straight back off the lip.
  /* THE ISLAND'S WAY OUT. The city's climb-out is closed-form because its land
     is a handful of declared rectangles; the island's is a height field over
     which the sea can stand at any level, so the answer has to be SAMPLED.
     Sixteen bearings x four ranges = 64 probes, run only while you are
     actually swimming and only against a cheap analytic height field.
     CBZ.groundAt is preferred over the bare terrain so a building floor, a
     stairwell landing or a roof standing clear of the flood is a way out —
     which is what makes climbing INTO a tower the answer to a tsunami. */
  // 12 bearings x 4 ranges is 48 probes; the answer is CACHED for a fifth of a
  // second and against movement, the same discipline city/tsunami.js's
  // nearestWaterDir uses. A haul-out point does not move quickly and being one
  // beat stale costs nothing.
  let _scT = -1e9, _scX = 0, _scZ = 0, _scR = null;
  function survClimbSpot(A, x, z, reach) {
    const now = CBZ.now || 0;
    if (now - _scT < 200 && Math.abs(x - _scX) < 1.2 && Math.abs(z - _scZ) < 1.2) return _scR;
    _scT = now; _scX = x; _scZ = z;
    const ground = A.A.groundHeightAt;
    const surf = surfAt(x, z);
    const step = Math.max(0.9, reach / 4);
    let best = null, bd = 1e9;
    for (let a = 0; a < 12; a++) {
      const th = (a / 12) * Math.PI * 2, dx = Math.cos(th), dz = Math.sin(th);
      for (let d = 1.2; d <= reach; d += step) {
        const sx = x + dx * d, sz = z + dz * d;
        let top = ground(sx, sz);
        // Only ask the platform stack where the bare terrain has NOT already
        // answered — a building floor, stairwell landing or roof standing
        // clear of the flood is a way out, and that is what makes climbing
        // INTO a tower the right answer to a tsunami.
        if (top < surf + 0.15 && CBZ.groundAt) {
          const t2 = CBZ.groundAt(sx, sz, surf + 1.2);
          if (t2 > top) top = t2;
        }
        if (top < surf + 0.15 || top > surf + DECK_REACH_UP) continue;
        if (d < bd) { bd = d; best = { x: sx + dx * 0.8, z: sz + dz * 0.8, y: top, deck: true }; }
        break;                        // this bearing has answered; try the next
      }
    }
    _scR = best;
    return best;
  }

  // THE DECK PROBE: the nearest walk surface in arm's reach of a swimmer, read
  // from the ground query physics will stand you on next frame. Cached for
  // 150 ms and a quarter metre of drift (this runs every frame you swim; a
  // dock edge does not move faster than that).
  let _dkT = -1e9, _dkX = 0, _dkZ = 0, _dkR = null;
  const _dkOut = { d: 0, spot: null };
  const _dkPos = { x: 0, z: 0 };
  // Only what somebody BUILT (physics.js CBZ.builtTopAt: static platforms and
  // moving decks) — the bare floor out here is the flat phantom y=0, which is
  // no way out, and a pontoon riding 6 cm below it is invisible to groundAt.
  function deckTopAt(px, pz, fromY, surf) {
    const top = CBZ.builtTopAt(px, pz, fromY);
    return (top > surf - 0.2 && top < surf + DECK_REACH_UP) ? top : null;
  }
  function deckSpot(x, z) {
    if (!CBZ.builtTopAt) return null;
    const now = CBZ.now || 0;
    if (now - _dkT < 150 && Math.abs(x - _dkX) < 0.25 && Math.abs(z - _dkZ) < 0.25) return _dkR;
    _dkT = now; _dkX = x; _dkZ = z; _dkR = null;
    const surf = surfAt(x, z);
    const fromY = surf + DECK_REACH_UP;
    let bestD = Infinity, bx = 0, bz = 0, by = 0, bux = 0, buz = 0;
    for (let a = 0; a < DECK_PROBES; a++) {
      const th = (a / DECK_PROBES) * Math.PI * 2, ux = Math.cos(th), uz = Math.sin(th);
      for (let r = 0; r < DECK_RINGS.length; r++) {
        const d = DECK_RINGS[r];
        if (d >= bestD) break;
        const top = deckTopAt(x + ux * d, z + uz * d, fromY, surf);
        if (top == null) continue;
        bestD = d; bx = x + ux * d; bz = z + uz * d; by = top; bux = ux; buz = uz;
        break;                                     // this bearing's nearest edge
      }
    }
    if (bestD === Infinity) return null;
    // Land a body's width ONTO the deck, not on the lip the next swell washes
    // over — if the deck carries on that far — and never inside a cleat, a
    // bollard or a pump standing on it: the walker's own resolve moves the
    // landing clear, and it is kept only if it is still on the same deck.
    let lx = bx, lz = bz, ly = by;
    const fx = bx + bux * 0.5, fz = bz + buz * 0.5, ft = deckTopAt(fx, fz, fromY, surf);
    if (ft != null && Math.abs(ft - by) < 0.3) { lx = fx; lz = fz; ly = ft; }
    if (CBZ.collide) {
      _dkPos.x = lx; _dkPos.z = lz;
      CBZ.collide(_dkPos, 0.4, ly + 0.42, ly + 1.7);
      const pt = deckTopAt(_dkPos.x, _dkPos.z, fromY, surf);
      if (pt != null && Math.abs(pt - ly) < 0.3) { lx = _dkPos.x; lz = _dkPos.z; ly = pt; }
    }
    _dkOut.d = bestD;
    _dkOut.spot = { x: lx, z: lz, y: ly, deck: true };
    _dkR = _dkOut;
    return _dkR;
  }

  // ---- A SOLID OVERHEAD IS A CEILING ---------------------------------------
  // The water's only ceiling was the air: come up from a dive under a pontoon,
  // a pier, a quay or a moored hull and your head rose straight through it.
  // Two kinds of thing hang over a swimmer and the engine already holds both:
  //  · a SOLID (a float's body, a quay's mass, a hull: a banded collider, a
  //    moving rig's wall, a marine hull). The body at its new height overlaps
  //    one it was clear of at the old height, so it rose into it from below.
  //  · a DECK with no body under it (a platform record: a jetty on piles, a
  //    pier, a gangway). Its underside came down past the head.
  // Either way the rise stops under it and the stroke is spent; you swim out
  // from under before you can come up.
  const DECK_T = 0.15;          // a deck with no declared body is at least its boards
  const _ovA = { x: 0, z: 0 };
  function bumpedAt(x, z, y) {
    _ovA.x = x; _ovA.z = z;
    // a point-sized probe: only something OVER the body stops the rise. A
    // wall beside it (a pontoon's float the swimmer is pressed against) is the
    // lateral resolver's business; probed at body width it read as a roof and
    // pinned the swimmer half a metre under, out of reach of the climb-out.
    const r = 0.08;
    if (CBZ.collide) CBZ.collide(_ovA, r, y + 0.25, y + BODY_H);
    if (CBZ.marineSwimmerCollide) CBZ.marineSwimmerCollide(_ovA, r, y + 0.25, y + BODY_H);
    return Math.abs(_ovA.x - x) + Math.abs(_ovA.z - z) > 1e-4;
  }
  function overhead(P, yWas) {
    const x = P.pos.x, z = P.pos.z;
    let lim = S.y;
    if (CBZ.builtTopAt) {
      // the highest deck whose underside the new head reaches
      const top = CBZ.builtTopAt(x, z, S.y + BODY_H + DECK_T - 0.45);
      if (top > yWas + BODY_H + DECK_T - 1e-3) lim = Math.min(lim, top - DECK_T - BODY_H);
    }
    if (lim > yWas && bumpedAt(x, z, lim) && !bumpedAt(x, z, yWas)) {
      // rose into a solid: find its underside to a centimetre (it is above yWas)
      let lo = yWas, hi = lim;
      for (let i = 0; i < 6 && hi - lo > 0.01; i++) {
        const mid = (lo + hi) / 2;
        if (bumpedAt(x, z, mid)) hi = mid; else lo = mid;
      }
      lim = lo;
    }
    if (lim < S.y) { S.y = Math.max(yWas, lim); if (S.vy > 0) S.vy = 0; }
  }

  // A WAY OUT LANDS ON SOMETHING. The closed-form candidates below assume the
  // water is OUTSIDE their shape (the city slab is a rectangle with the sea
  // round it), but the marina basin is water INSIDE the slab: from anywhere
  // in it the slab "edge" was the swimmer's own spot at distance 0, so it beat
  // every pontoon and quay, the haul-out stood you up over open water and you
  // fell straight back in. A landing counts only where it is not water, or
  // where something built or raised stands above the water there.
  function dryLanding(A, lx, lz) {
    if (!waterAt(A, lx, lz)) return true;
    const s = surfAt(lx, lz);
    if (CBZ.builtTopAt && CBZ.builtTopAt(lx, lz, Infinity) > s - 0.2) return true;
    return !!(CBZ.floorAt && CBZ.floorAt(lx, lz) > 0.05);   // a bridge, a raised quay
  }
  function climbSpot(A, x, z, reach) {
    if (A && A.surv) return survClimbSpot(A, x, z, reach);
    let best = null, bd = reach;
    function consider(ex, ez2, lx, lz) {
      const d = Math.hypot(ex - x, ez2 - z);
      if (d < bd && dryLanding(A, lx, lz)) { bd = d; best = { x: lx, z: lz }; }
    }
    // city slab: edge = the quay line, landing = 5.5 inside it
    const cxq = Math.max(A.minX - QUAY, Math.min(A.maxX + QUAY, x));
    const czq = Math.max(A.minZ - QUAY, Math.min(A.maxZ + QUAY, z));
    consider(cxq, czq,
      cxq + (cxq <= A.minX - QUAY + 0.01 ? 5.5 : cxq >= A.maxX + QUAY - 0.01 ? -5.5 : 0),
      czq + (czq <= A.minZ - QUAY + 0.01 ? 5.5 : czq >= A.maxZ + QUAY - 0.01 ? -5.5 : 0));
    const B = A.bridge;
    if (B) {
      const bx = Math.max(B.minX, Math.min(B.maxX, x)), bz = Math.max(B.minZ, Math.min(B.maxZ, z));
      consider(bx, bz, Math.max(B.minX + 1.5, Math.min(B.maxX - 1.5, x)), Math.max(B.minZ + 1.5, Math.min(B.maxZ - 1.5, z)));
    }
    const I = A.annex;
    if (I) {
      const d = Math.hypot(x - I.cx, z - I.cz) || 1;
      consider(I.cx + ((x - I.cx) / d) * I.radius, I.cz + ((z - I.cz) / d) * I.radius,
               I.cx + ((x - I.cx) / d) * (I.radius - 2.5), I.cz + ((z - I.cz) / d) * (I.radius - 2.5));
    }
    // worldmap.js islands/biomes: haul out onto the nearest registered shore
    const regs = A.regions;
    if (regs && CBZ.cityRegionClamp) {
      for (let i = 0; i < regs.length; i++) {
        const edge = CBZ.cityRegionClamp(regs[i], x, z, 0);
        const land = CBZ.cityRegionClamp(regs[i], x, z, 3.0);
        consider(edge.x, edge.z, land.x, land.z);
      }
    }
    // a quay or river embankment's deck (city/waterfield.js deck bands):
    // its face is the edge you grab, the deck behind it is where you land
    if (CBZ.waterDeckEdge) {
      const e = CBZ.waterDeckEdge(x, z, bd);
      if (e) consider(e.ex, e.ez, e.lx, e.lz);
    }
    // MOVING DECKS (WATER_BOARD_BOATS): a floating pontoon, a gangway, a yacht's
    // side deck — anything registered with systems/platforms_moving.js. Every
    // candidate above is a piece of STATIC land found by closed-form geometry;
    // a rig's deck is in its parent's local frame and only the rig can say where
    // it is right now. So we PROBE: ask the rig system's own ground query for a
    // deck at a ring of points around the swimmer, and take the nearest one that
    // is within haul-up reach of the water. Reusing CBZ.mpGroundAt rather than
    // reaching into the rig list means this keeps working for rig kinds that do
    // not exist yet, and costs nothing when no rigs are registered (the seam
    // early-outs on its own counter). Without that module this whole pass is
    // skipped and the haul-out is byte-identical to before.
    //
    // WITHOUT THIS you can fall off a floating dock and never get back on: the
    // static candidates know only the quay and the shore, so the nearest way out
    // of the water beside your own yacht was the beach.
    //
    // AND EVERY STATIC DOCK. The same holds for a deck that does not move: a
    // pile jetty, a slipway, a pier's landing, mole steps are CBZ.platforms
    // records, which none of the closed-form candidates above know about. So
    // the probe asks physics' OWN ground query (static platforms and moving
    // decks together) and keeps an answer only where a platform or deck
    // raised it above the bare floor: out here the floor is the flat phantom
    // y=0 under the whole sea and is not a way out.
    {
      const d = deckSpot(x, z);
      if (d && d.d < bd) { bd = d.d; best = d.spot; }
    }
    // OPEN HULLS (WATER_BOARD_BOATS): a boat with no walkable deck is not
    // something you stand ON — climbing aboard a runabout or a RIB means taking
    // the helm. Hulls that DO have a deck rig are already covered by the probe
    // above, so they are skipped here.
    // Scored on the same distance ladder as the land spots, so if you are two
    // metres off a quay and twenty off a yacht you still get offered the quay.
    if (CFG.WATER_BOARD_BOATS !== false && CBZ.cityCars) {
      const cars = CBZ.cityCars;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        // c.player: you are already aboard. c.dead: a swamped wreck is not a
        // refuge — it is the thing that just sank under you.
        if (!c || c.dead || c.player || !c.pos || !c.group) continue;
        // cheap reject first: this runs every frame you are in the water and
        // CBZ.cityCars is the whole fleet. BOARD_REACH is ~3m and the longest
        // hull is ~34m, so nothing beyond 40m of the origin can possibly reach.
        const rx = c.pos.x - x, rz = c.pos.z - z;
        if (rx * rx + rz * rz > 1600) continue;
        if (!marineHull(c)) continue;
        if (Math.abs(+c.v || 0) > BOARD_MAX_V) continue;   // no boarding a hull under way
        const hs = c._hullSpec;
        const dims = c._visualDims || c.dims;
        const len = (hs && +hs.loa > 1) ? +hs.loa
          : (dims && +dims.length > 1) ? +dims.length : 6.2;
        const h = +c.heading || 0;
        const fx = Math.sin(h), fz = Math.cos(h);        // vehicles.js forward convention
        const aft = (hs && Number.isFinite(+hs.sternOffset)) ? +hs.sternOffset : len * 0.5;
        // the transom itself — what you swim up to and grab
        const ex = c.pos.x - fx * aft, ez2 = c.pos.z - fz * aft;
        const d = Math.hypot(ex - x, ez2 - z);
        if (d >= bd || d > BOARD_REACH) continue;
        bd = d;
        // TWO KINDS OF BOARDING, and the hull decides which.
        //  • A hull with a WALKABLE DECK (world/water_hulls.js registers one
        //    through CBZ.movingPlatform — a cruiser, a yacht) hauls you out ONTO
        //    the deck: you stand up in the cockpit and can walk the boat.
        //  • An open hull (a RIB, the runabout) has no deck to stand on, so
        //    climbing aboard means taking the helm — the existing
        //    CBZ.cityEnterVehicle path, unchanged.
        // Without the deck branch we would haul you onto a hull that groundAt()
        // knows nothing about and you would drop straight back into the sea, so
        // the deck flag is REQUIRED, never assumed.
        // land a step INBOARD of the transom so the next swell can't wash you
        // straight back off the platform lip.
        const lx = ex + fx * BOARD_STEP_IN, lz = ez2 + fz * BOARD_STEP_IN;
        // Height comes from the RIG, never from a second guess: ask the same
        // ground query physics.js asks, so the deck we stand you on is the deck
        // you will actually be supported by next frame. A hull that claims a
        // deck rig but has no surface at the transom (a mis-authored spec) falls
        // through to the helm branch rather than dropping you in the sea.
        let deckY = null;
        if (c._deckRig && CBZ.mpGroundAt) {
          const surfL = surfAt(lx, lz);
          const t = CBZ.mpGroundAt(lx, lz, surfL + DECK_REACH_UP, -Infinity);
          if (t > surfL - 0.2 && t < surfL + DECK_REACH_UP) deckY = t;
        }
        best = (deckY != null)
          ? { x: lx, z: lz, y: deckY, boat: c, deck: true }
          : { x: lx, z: lz, boat: c, helm: true };
      }
    }
    return best;
  }

  // ---- the haul-out prompt -------------------------------------------------
  // A walk-up prompt element of our own (the city/storage.js pattern), NOT a
  // repeating city.note toast: the HUD doctrine reserves popups for the
  // killfeed, and the old code fired a note every 1.6s for as long as you were
  // near a wall. On touch the string becomes a tappable verb pill through the
  // shared layer (CBZ.touchActionPrompt) — no parallel touch handler.
  let _promptEl = null;
  function promptEl() {
    if (_promptEl) return _promptEl;
    if (typeof document === "undefined" || !document.body) return null;
    const d = document.createElement("div");
    d.id = "citySwimPrompt";
    d.style.cssText = "position:fixed;left:50%;bottom:118px;transform:translateX(-50%);" +
      "font:700 15px/1.4 ui-sans-serif,system-ui,sans-serif;color:#bfe2ff;text-align:center;" +
      "background:rgba(8,12,18,0.6);padding:7px 16px;border-radius:9px;border:1px solid rgba(120,180,255,0.35);" +
      "pointer-events:none;z-index:60;display:none;text-shadow:0 1px 3px #000";
    document.body.appendChild(d);
    _promptEl = d;
    return d;
  }
  function showPrompt(html) { const e = promptEl(); if (!e) return; if (e.style.display !== "block") e.style.display = "block"; if (e._h !== html) { e._h = html; e.innerHTML = html; } }
  // Hiding the prompt and withdrawing the offer are the same event — every
  // caller (left the water, went under, walked out of reach, hauled out) means
  // both — so the offer is retired HERE rather than at five call sites, one of
  // which would eventually be missed and leave a CLIMB OUT button standing over
  // open water. climbStep re-arms it after this runs.
  function hidePrompt() { climbVerb = ""; if (_promptEl && _promptEl.style.display !== "none") _promptEl.style.display = "none"; }

  // ---- input ---------------------------------------------------------------
  // Climb-out is an EDGE, latched from a real keydown rather than polled off
  // CBZ.keys, because a verb-pill tap synthesises a keydown+keyup in the same
  // tick (systems/touch.js CBZ.touchKeyTap) — a polled level would miss it.
  if (typeof addEventListener === "function") {
    addEventListener("keydown", function (e) {
      // Only while the haul-out prompt is actually up, so Space keeps meaning
      // "rise" underwater and "jump" everywhere else.
      if (e && e.key === " " && _promptEl && _promptEl.style.display === "block") climbPress = true;
    });
  }
  // Public one-liners so the touch layer (or a mission) can drive the swimmer
  // without reaching into this file: a verb pill can use "@citySwimClimbOut".
  CBZ.citySwimClimbOut = function () { climbPress = true; };
  // Hold-style vertical for touch: call every frame with -1 (dive) / +1 (rise)
  // / 0. It expires after 0.25s without a refresh, so a stale touch (the
  // failure mode systems/touch.js sweeps for) can never pin you underwater.
  CBZ.citySwimVertical = function (v) {
    touchVert = v > 0 ? 1 : (v < 0 ? -1 : 0);
    touchVertT = CBZ.now != null ? CBZ.now : (typeof performance !== "undefined" ? performance.now() : 0);
  };
  function touchVertical() {
    if (!touchVert) return 0;
    const now = CBZ.now != null ? CBZ.now : (typeof performance !== "undefined" ? performance.now() : 0);
    if (now - touchVertT > 250) { touchVert = 0; return 0; }
    return touchVert;
  }
  // -1 dive / +1 rise / 0. Reuses the game's existing vertical grammar (Space
  // is up everywhere, Ctrl/C is down everywhere); the stance machine stands
  // down while `player._swim` is set, so both keys are genuinely free here.
  function verticalInput() {
    const k = CBZ.keys;
    let v = touchVertical();
    if (!k) return v;
    if (k[" "]) v = 1;
    if (k["control"] || k["c"]) v = -1;
    return v;
  }

  // ---- entry / exit --------------------------------------------------------
  // `startY` is the feet altitude the swim should BEGIN at. It matters because
  // physics.js has already snapped P.pos.y up to the phantom flat floor (y=0)
  // by the time our main pass runs, so the caller passes the last altitude the
  // water actually owned; without it, walking off a beach popped you half a
  // metre into the air before buoyancy pulled you back down.
  function enterWater(P, fallSpeed, startY, hvx, hvz) {
    swimming = true;
    P._swim = true;
    if (CBZ.playerChar) CBZ.playerChar.swimming = true;
    const fall = Math.max(0, fallSpeed != null ? fallSpeed : -(P.vy || 0));
    /* The splash is the body's own mass at its real speed into the water,
       through the one door: a step off the quay barely dimples the surface,
       a fall off a bridge opens a cavity, throws a sheet and spreads rings. */
    if (pool) CBZ.cityPools.ripple(pool,P.pos.x,P.pos.z,Math.min(.48,.26+fall*.018));
    else if (CBZ.waterHit) {
      const hs = Math.hypot(hvx || 0, hvz || 0);
      CBZ.waterHit(P.pos.x, P.pos.y, P.pos.z, {
        kind: "body", mass: 78, speed: Math.max(2.2, Math.hypot(fall, hs)),
        vx: hvx || 0, vz: hvz || 0, src: P,
      });
    }
    // Carry the fall in as plunge momentum instead of discarding it: a dive
    // off the bridge should take you UNDER and let buoyancy bring you back.
    S.vy = -Math.min(ENTRY_MAX, fall * ENTRY_KEEP);
    // Carry the run/jump you arrived with as well — drag is what bleeds it off
    // over the next second, which is the whole point of having drag at all.
    const hm = Math.hypot(hvx || 0, hvz || 0);
    const hk = hm > ENTRY_HMAX ? ENTRY_HMAX / hm : 1;
    S.vx = (hvx || 0) * hk; S.vz = (hvz || 0) * hk;
    S.y = Number.isFinite(startY) ? Math.min(startY, P.pos.y) : P.pos.y;
    S.drownT = 0; S.hurtT = 0;
    climbPress = false;           // never carry a stale press into the water
    P.vy = 0;
    P._fallPeak = 0;              // the water caught you — never bill this as a fall
    px = P.pos.x; pz = P.pos.z;   // anchor the drag HERE — never against the
    // last on-land spot (a bail-out/teleport into water would snap you back)
    // BANK has no "splash" entry — the old call here logged
    // "[audio] unmapped sfx: splash" on every single water entry. BANK.water
    // is the real one, and its sample list already includes splash1.mp3.
    if (CBZ.sfx) { try { CBZ.sfx("water", { volume: Math.min(1.2, 0.7 + fall * 0.06), force: true }); } catch (e) {} }
    if (CBZ.shake) CBZ.shake(Math.min(0.6, 0.3 + fall * 0.02));
    // The island says nothing. In survival the water arriving IS the message
    // (SHOW DON'T TELL) — the splash, the shake and the breath bar are the
    // whole readout, and a line of prose over a tsunami is noise.
    if (!pool && !survOn() && CBZ.city && CBZ.city.note) CBZ.city.note("In the drink, swim to the seawall before you tire out", 2.6);
  }

  function exitWater(P, spot) {
    swimming = false;
    P._swim = false;
    chumStop();                  // out of the water is out of the food chain
    S.vx = S.vz = S.vy = 0;
    S.drownT = 0; S.hurtT = 0;
    P._fallPeak = 0;
    hidePrompt();
    if (CBZ.playerChar) CBZ.playerChar.swimming = false;
    // hauling out drags a sheet of water up with you — same bus, a body
    // leaving slowly rather than a body arriving fast.
    if (pool) CBZ.cityPools.ripple(pool,P.pos.x,P.pos.z,.17);
    else if (CBZ.waterHit) CBZ.waterHit(P.pos.x, P.pos.y, P.pos.z, { kind: "body", mass: 78, speed: 1.6, src: P });
    pool=null; poolExit=null;
    if (spot) {
      P.pos.x = spot.x; P.pos.z = spot.z;
      // A spot that carries its own height is a BOAT deck (climbSpot's boat
      // pass) — CBZ.floorAt is the flat y=0 phantom floor out here and knows
      // nothing about a hull, so trusting it would drop you through the boat
      // into the sea you just left. Land on the sole and settle, don't launch:
      // the quay haul-up needs +1.0/vy 2.2 to clear the seawall cap's height
      // gate (y1=0.8), a deck has no such lip to beat.
      if (Number.isFinite(spot.y)) {
        P.pos.y = spot.y + 0.05; P.vy = 0; P.grounded = true;
      } else {
        const gy = CBZ.floorAt ? (CBZ.floorAt(spot.x, spot.z) || 0) : 0;
        P.pos.y = gy + 1.0; P.vy = 2.2; P.grounded = false;
      }
      if (CBZ.sfx) { try { CBZ.sfx("water", { volume: 0.55 }); CBZ.sfx("step"); } catch (e) {} }
      // An open hull has no deck to stand on: climbing aboard IS taking the
      // helm. Routed through the existing enter path (which owns the crime
      // check, the visual promotion and the camera) — never a parallel one.
      // Deliberately last, and after P._swim is already false, so the vehicle
      // controller takes a body the water has finished with.
      if (spot.helm && spot.boat && !spot.boat.dead && CBZ.cityEnterVehicle) {
        try { CBZ.cityEnterVehicle(spot.boat); } catch (e) {}
      }
    }
    px = P.pos.x; pz = P.pos.z;
  }

  // ============================================================
  //  PRE-PHYSICS: claim a fall into the sea (order 9.9)
  // ============================================================
  // The walkable floor is flat y=0 across the whole ocean (only registered
  // landmasses raise CBZ.cityGroundHeightAt), so physics.js lands a bridge
  // dive on that phantom floor and bills it through cityFallLand BEFORE this
  // module's main pass ever runs. Claim the entry a few metres early: bank the
  // impact speed as plunge momentum, then zero the fall bookkeeping.
  CBZ.onUpdate(9.9, function () {
    const A = arena(), P = CBZ.player;
    // Physics resolves the ordinary solid deck each frame. Start that pass on
    // this storey so a submerged swimmer never collides with the room below.
    if (pool && P && P.pos && A && !A.surv && !P.dead && !P.driving &&
        CBZ.cityPools.at(P.pos,pool)===pool) P.pos.y=pool.y;
    if (!v2On() || swimming) return;
    if (!A || !P || A.minX == null || P.dead || P.driving || P._aircraft || P._doorArc || P._aquaticMount) return;
    if (P.grounded || (P.vy || 0) >= 0) return;
    const basin=!A.surv && CBZ.cityPools && CBZ.cityPools.at(P.pos,null,1.25);
    if (basin && basin.depth>=SWIM_DEPTH) pool=basin;
    else if (!waterAt(A, P.pos.x, P.pos.z)) return;
    const surf = pool ? pool.y : surfAt(P.pos.x, P.pos.z);
    if (P.pos.y - surf > FALL_GUARD) return;
    if (!pool && onBuiltDeck(P, surf)) return;                                // a pier, a quay, a boat's deck: physics lands him
    if (!pool && bedDepthAt(P.pos.x, P.pos.z) < SWIM_DEPTH) return;   // too shallow to break a fall
    const fall = Math.max(-(P.vy || 0), P._fallPeak || 0);
    const step = Math.max(1e-3, (CBZ.feelDt != null ? CBZ.feelDt : 0.016));
    const hvx = (P.pos.x - px) / step, hvz = (P.pos.z - pz) / step;
    P.pos.y = Math.min(P.pos.y, surf - 0.05);
    enterWater(P, fall, P.pos.y, hvx, hvz);
  });

  // ============================================================
  //  THE MAIN PASS (order 45.8)
  // ============================================================
  // Runs AFTER movement/collision and BEFORE the camera (50) and the rigs copy
  // positions for render, so the water owns the player's altitude cleanly.
  CBZ.onUpdate(45.8, function (dt) {
    const A = arena();
    const P = CBZ.player;
    if (!A || !P || A.minX == null) { bail(P, dt); return; }
    // The mounted creature owns the water-column root until dismount. Clearing
    // the swimmer's private state here prevents buoyancy from fighting it while
    // preserving the ordinary swim owner for the instant the rider lets go.
    if (P._aquaticMount) { bail(P, dt); P._swim = false; return; }
    if (P.dead || P.driving || P._aircraft) { bail(P, dt); return; }
    // HELD IN A SHARK'S JAWS. systems/predator.js places the body at the bite
    // and poses it; the water column follows it there, so the swim picks up
    // from where the jaws let go instead of snapping back to where it was.
    if (CBZ.predatorSeized && swimming && CBZ.predatorSeized(P)) {
      S.y = P.pos.y; S.vx = 0; S.vz = 0; S.vy = 0;
      px = P.pos.x; pz = P.pos.z;                            // (let go, he is where he was let go, not where he was taken)
      const surf = pool ? pool.y : surfAt(px, pz); S.surf = surf; S.sub = submergenceAt(px, S.y, pz, surf); S.tilt = 0;
      breathStep(P, surf, dt); publish(P);                   // (held under is under: his air, the camera, the ear)
      return;
    }
    if (pool && pool.kind==="yacht" && swimming && Math.hypot(P.pos.x-px,P.pos.z-pz)<2) {
      const shift=CBZ.cityPools.carry(pool,px,pz);
      if (shift) {
        px+=shift.dx; pz+=shift.dz; S.y+=shift.dy;
        P.pos.x+=shift.dx; P.pos.z+=shift.dz; P.pos.y+=shift.dy;
      }
    }
    const basin=!A.surv && CBZ.cityPools ? CBZ.cityPools.at(P.pos,pool) : null;
    if (pool && basin!==pool && swimming) exitWater(P,null);
    pool=basin;
    if (!pool && !v2On()) { legacyStep(A, P, dt); return; }
    v2Step(A, P, dt);
  });

  /* ==================================================================
     BLOOD IN THE WATER — a wounded swimmer is chum.

     OWNER: "sharks like blood that's a huge feature."

     The seam already existed and was almost unconsumed: gore.js publishes
     CBZ.goreChumList() (a live, allocation-free array of every bleeder in
     water), predator.js's chumNear() polls it at 2.5 Hz, and every shark's
     chumR is 200+ units — nearly twice its sense radius. But there were only
     TWO producers in the whole game (gore.js's own wet-kill branch and the
     ocean minigame), so the one thing that should obviously make a shark come
     for you — being hurt and then swimming — did nothing at all.

     This is that producer. It is deliberately NOT a new blood system: one
     goreChum handle, whose x/y/z are FUNCTIONS (the shape gore.js already
     supports at gore.js:545, `cval`), so the trail follows the swimmer for
     free and the plume/slick FX come from gore.js's own emitter.

     WHEN IT RUNS is the whole design, and it is a threshold, not a dice roll:
     below CHUM_HP of your health you are bleeding, and bleeding in water is a
     dinner bell. Above it you are not. That makes "can I make it to the boat"
     a decision you can actually reason about — which is the difference between
     a scare and a tax.

     `strength` scales with how badly you are hurt, so a scratch draws a shark
     that happens to be nearby and a near-death swim pulls one in from 220 u.

     This is also the FIRST caller of CBZ.goreChumStop anywhere in the repo —
     the handle is released the moment you leave the water or stop bleeding,
     rather than being left to time out inside gore.js's 12-slot cap.
  ================================================================== */
  const CHUM_HP = 0.72;                 // bleed below 72% health
  const CHUM_TTL = 6;                   // s — refreshed while it still applies
  let chumH = null, chumT = 0;
  function playerHurtFrac(P) {
    const g = CBZ.game;
    const hp = (P && P.hp != null) ? +P.hp : (g && g.health != null ? +g.health : 100);
    const max = (P && P.hpMax) || (g && g.healthMax) || 100;
    if (!(max > 0)) return 0;
    return Math.max(0, Math.min(1, 1 - hp / max));
  }
  function chumStop() {
    if (!chumH) return;
    if (CBZ.goreChumStop) { try { CBZ.goreChumStop(chumH); } catch (e) {} }
    chumH = null; chumT = 0;
  }
  function chumStep(P, dt, sub) {
    if (CFG.SWIM_CHUM === false || !CBZ.goreChum) { chumStop(); return; }
    // Genuinely IN the water — a wet ankle is not a blood trail.
    if (!P || P.dead || sub < 0.25) { chumStop(); return; }
    // systems/gore.js knows his wounds and lays their trail itself, at the rate
    // they run (CBZ.bleedOf): no second one here, and none for a man who is
    // only bruised. Health stands in for it where that is not to be had.
    if (CBZ.bleedOf) { chumStop(); return; }
    const hurt = playerHurtFrac(P);
    if (hurt < 1 - CHUM_HP) { chumStop(); return; }
    chumT -= dt;
    if (chumH && chumT > 0) return;
    chumStop();
    // rate 0.25 at the threshold, 1.0 at death's door
    const rate = Math.max(0.2, Math.min(1, (hurt - (1 - CHUM_HP)) / CHUM_HP * 1.4 + 0.22));
    chumH = CBZ.goreChum(
      function () { return P.pos.x; },
      function () { return P.pos.y + 0.35; },
      function () { return P.pos.z; },
      rate, CHUM_TTL);
    chumT = CHUM_TTL * 0.6;             // refresh well before it expires
  }
  // Anything that ends the swim ends the trail. Exported so a caller outside
  // the water column (a rescue, a mode change) can end it too.
  CBZ.citySwimChumStop = chumStop;
  CBZ.citySwimBleeding = function () {
    const b = CBZ.bleedOf ? CBZ.bleedOf(CBZ.player) : null;
    return !!chumH || !!(b && b.wet);
  };

  function bail(P, dt) {
    pool=null; poolExit=null;
    if (swimming) {
      swimming = false;
      if (P) { P._swim = false; S.vx = S.vz = S.vy = 0; }
      if (CBZ.playerChar) CBZ.playerChar.swimming = false;
      hidePrompt();
    }
    chumStop();
    S.sub = 0; S.headUnder = false; S.diving = false; S.treading = false;
    if (P && P.pos) { px = P.pos.x; pz = P.pos.z; S.y = P.pos.y; }
    // Death / a vehicle / leaving the mode all give you your air back.
    if (P && P.dead) breath = BREATH_MAX;
    else recoverBreath(P, dt);
    publish(P);
  }

  // Air comes back out of the water too — otherwise a dive leaves you on a
  // permanently empty tank until the next time you happen to float.
  function recoverBreath(P, dt) {
    if (CFG.WATER_BREATH === false || breath >= BREATH_MAX) return;
    breath = Math.min(BREATH_MAX, breath + BREATH_REFILL * (dt || 0));
    S.drownT = 0;
    if (P) P.breath = breath;
  }

  // ---- V2 ------------------------------------------------------------------
  let _dryOk = false, _dryX = NaN, _dryZ = NaN, _drySurge = 0, _dryAt = -1e9;
  function v2Step(A, P, dt) {
    // The LOCAL body integrates on the wall-clock delta (the cross-agent
    // feelDt contract) exactly like physics.js does, so the swimmer never
    // slides in slow-motion under load. Gameplay resources use `dt`.
    let fdt = CBZ.feelDt != null ? CBZ.feelDt : dt;
    if (!(fdt > 0)) fdt = dt;
    fdt = Math.min(0.1, Math.max(0.0005, fdt));

    let overWater;
    if (pool) {
      overWater = true; _dryOk = false;
    } else if (!swimming && !(A && A.surv)) {
      const surge = CBZ.waterSurge ? (+CBZ.waterSurge() || 0) : 0;
      const now = CBZ.now || 0;
      const dx = P.pos.x - _dryX, dz = P.pos.z - _dryZ;
      if (_dryOk && dx * dx + dz * dz < 1.0 && surge === _drySurge && now >= _dryAt && now - _dryAt < 500) {
        overWater = false;
      } else {
        overWater = waterAt(A, P.pos.x, P.pos.z);
        if (!overWater) { _dryOk = true; _dryX = P.pos.x; _dryZ = P.pos.z; _drySurge = surge; _dryAt = now; }
        else _dryOk = false;
      }
    } else {
      _dryOk = false;
      overWater = waterAt(A, P.pos.x, P.pos.z);
    }
    if (!swimming && !overWater && !pool && !(A && A.surv)) {
      S.sub = 0; S.headUnder = false; hidePrompt();
      S.y = P.pos.y;
      px = P.pos.x; pz = P.pos.z;
      recoverBreath(P, dt);
      publish(P);
      return;
    }
    const surf = pool ? pool.y : surfAt(P.pos.x, P.pos.z);
    let bed = pool ? pool.depth : bedDepthAt(P.pos.x, P.pos.z);
    // A BUILT FLOOR UNDER THE WATER (a slipway's ramp, a mole's steps, a
    // flooded deck or room) is the bed where it stands: you get your feet on
    // it and you cannot dive through it. The shelf and bathymetry above know
    // only the sea floor.
    if (!pool && CBZ.builtTopAt) {
      const bt = CBZ.builtTopAt(P.pos.x, P.pos.z, surf - 0.45);
      if (bt > -Infinity && surf - bt < bed) bed = Math.max(0, surf - bt);
    }
    S.surf = surf; S.bed = bed;

    // The wade test is measured against the LIVE surface at your feet (the
    // same swell the shader displaces), not a flat absolute height blind to
    // every wave rolling under you.
    const inWater = pool || (overWater && P.pos.y <= surf + WADE_ABOVE && !onFloatingDeck() && !(!swimming && onBuiltDeck(P, surf)));
    if (!inWater) {
      if (swimming) exitWater(P, null);
      else { S.sub = 0; S.headUnder = false; hidePrompt(); }
      S.y = P.pos.y;
      px = P.pos.x; pz = P.pos.z;
      recoverBreath(P, dt);
      publish(P);
      return;
    }

    // ---- the horizontal intent physics applied this frame -------------------
    let stepX = P.pos.x - px, stepZ = P.pos.z - pz;
    let stepLen = Math.hypot(stepX, stepZ);
    if (stepLen > TELEPORT_V * fdt) {                         // a bail-out / mission warp
      // RE-ANCHOR ON THE NEW SPOT. Zeroing the step alone was not enough: the
      // swim write below is `P.pos.x = px + S.vx * fdt`, so with px still on
      // the PRE-warp anchor and the velocity zeroed, the very next line put
      // the player straight back where they were teleported from — a mission
      // warp, a bail-out or a net correction into open water was silently
      // undone every time. Same for the altitude (P.pos.y = S.y below).
      px = P.pos.x; pz = P.pos.z; S.y = P.pos.y;
      stepX = stepZ = 0; stepLen = 0; S.vx = S.vz = S.vy = 0;
    }

    // Enter / leave the swim on the WATER COLUMN, not on the body's altitude:
    // physics has already stomped P.pos.y onto the phantom flat floor by now.
    // Hysteresis (1.35m in / 1.05m out) keeps the surf line from chattering.
    if (!swimming && bed >= SWIM_DEPTH) {
      enterWater(P, -(P.vy || 0), S.y, stepX / fdt, stepZ / fdt);
      stepX = stepZ = 0; stepLen = 0;          // enterWater re-anchored px/pz
    } else if (swimming && bed <= STAND_DEPTH) {
      exitWater(P, null);                      // feet back — wade out of the surf
      stepX = stepZ = 0; stepLen = 0;
    }

    if (!swimming) { wadeStep(A, P, stepX, stepZ, surf, bed, fdt, dt); return; }

    // ---- SWIMMING -----------------------------------------------------------
    const sub = submergenceAt(P.pos.x, S.y, P.pos.z, surf);
    S.sub = sub;
    const swimFactor = Math.min(1, sub / SWIM_BLEND);

    // 1. DRAG FIRST. This is the single biggest contributor to the feel: it is
    //    what turns "released the key, stopped dead" into a glide and what
    //    bleeds a sprint's momentum off over ~a second in the water.
    const drag = Math.max(0, 1 - WATER_DRAG * Math.max(0.25, sub) * fdt);
    S.vx *= drag; S.vz *= drag;

    // 2. THEN the stroke. Direction comes from what physics tried to move us;
    //    the magnitude is ours, so the water sets the pace, not the walk speed.
    // A hard stroke needs shift AND actual input: holding shift while treading
    // must not buy you mode.js's idle stamina regen for free.
    const hard = !!(CBZ.keys && CBZ.keys["shift"]) && stepLen > 1e-4 &&
      (P.stamina == null || P.stamina > 0);
    let want = (hard ? SWIM_SPEED_FAST : SWIM_SPEED) * swimFactor * (1 - 0.32 * Math.min(1, S.hurt || 0));      // (bitten: with what he has left)
    // swimming into the waves is slower: every crest pushes you back and you
    // spend strokes climbing it (up to a third of your pace in a 1.5 m sea)
    if (!pool && stepLen > 1e-4 && typeof CBZ.waterSeaState === "function") {
      const ss = CBZ.waterSeaState();
      if (ss && ss.windDir) {
        const into = -((stepX / stepLen) * (+ss.windDir.x || 0) + (stepZ / stepLen) * (+ss.windDir.z || 0));
        want *= 1 - 0.35 * Math.max(0, into) * clamp01((+ss.hs || 0) / 1.5);
      }
    }
    let desX = 0, desZ = 0;
    if (stepLen > 1e-4) { desX = (stepX / stepLen) * want; desZ = (stepZ / stepLen) * want; }
    let dvx = desX - S.vx, dvz = desZ - S.vz;
    const dm = Math.hypot(dvx, dvz);
    // in a torrent the stroke steers, it does not drive
    const amax = SWIM_ACCEL * fdt * (1 - 0.65 * (S.torrent || 0));
    if (dm > amax && dm > 1e-6) { dvx *= amax / dm; dvz *= amax / dm; }
    S.vx += dvx; S.vz += dvz;
    if (pool) S.torrent=0; else torrent(P, fdt);

    // 3. Position from OUR velocity, anchored at the pre-input spot, then a
    //    real wall resolve so the seawall/hull still stops you.
    P.pos.x = px + S.vx * fdt;
    P.pos.z = pz + S.vz * fdt;

    // A weak coastline-aware current makes the sea feel like a moving body of
    // water. waterfield removes any shoreward component near land, so it can
    // drift a swimmer along a beach but never conveyor-belt them through it.
    const cx0 = P.pos.x, cz0 = P.pos.z;
    if (!pool) applyCurrent(P, fdt);
    const carX = P.pos.x - cx0, carZ = P.pos.z - cz0;      // what the water did
    if (pool) poolExit=CBZ.cityPools.edge(pool,P.pos);
    else {
      if (CBZ.collideSlide) CBZ.collideSlide(P.pos, P.radius || 0.55, S.y + 0.25, S.y + BODY_H);
      else if (CBZ.collide) CBZ.collide(P.pos, P.radius || 0.55, S.y + 0.25, S.y + BODY_H);
      if (CBZ.marineSwimmerCollide) CBZ.marineSwimmerCollide(P.pos, P.radius || 0.55, S.y + 0.25, S.y + BODY_H);
    }
    // If a wall ate the step, the velocity has to lose it too — otherwise you
    // build up a spring against the seawall and shoot off when you slide free.
    // The water's own carry is not your velocity: it is re-applied each frame.
    S.vx = (P.pos.x - px - carX) / fdt; S.vz = (P.pos.z - pz - carZ) / fdt;

    // 4. VERTICAL — a damped buoyancy oscillator around the live surface.
    const vin = CFG.WATER_DIVE === false ? 0 : verticalInput();
    S.diving = vin < 0;
    // The body is neutral at the tread line, so with no input it rides there
    // and from depth it rises back at ~0.6 m/s; Space adds the kick up (it
    // fades out at the line), Ctrl/C empties the lungs and kicks down. An
    // unconscious body sinks.
    const limp = !!(P.unconscious || P.ko);
    let buoy = limp ? LIMP_BUOY : SURFACE_BUOY;
    if (S.diving) buoy *= DIVE_BUOY;                       // lungs emptied, kicking down
    S.sinking = limp;
    S.vy += G_WATER * (buoy * sub - 1) * fdt;
    if (vin < 0 && S.vy > -DIVE_SPEED) S.vy = Math.max(-DIVE_SPEED, S.vy - DIVE_ACCEL * fdt);
    if (vin > 0 && S.vy < RISE_SPEED) {
      const kick = clamp01((sub - TREAD_SUB) / 0.12);          // fades out at the line
      if (kick > 0) S.vy = Math.min(RISE_SPEED, S.vy + RISE_ACCEL * kick * fdt);
    }
    S.vy *= Math.exp(-VDRAG * fdt);                        // stable at ANY dt
    const yWas = S.y;
    S.y += S.vy * fdt;

    // The bed and the ceiling. Depth is capped by waterfield's bathymetry so
    // you cannot swim through the seabed, and nothing pins you to a plane at
    // the top — you break the surface and fall back through it.
    const bedY = surf - Math.max(SWIM_DEPTH, bed) + BED_CLEAR;
    if (S.y < bedY) { S.y = bedY; if (S.vy < 0) S.vy = 0; }
    const ceil = surf + 0.55;                              // a stroke can lift you clear
    if (S.y > ceil) { S.y = ceil; if (S.vy > 0) S.vy = 0; }
    if (S.y > yWas) overhead(P, yWas);

    // 5. Animation moods. Moving = the long glide-heavy stroke; stationary =
    //    a shorter, more vigorous tread with its own per-cycle bob.
    //    THE PHASES ARE NOT OWNED HERE ANY MORE. entities/character.js owns the
    //    one swim cycle in this game (CBZ.swimAnimStep advances S in place and
    //    hands back the tread's vertical pulse); `S` is simply this swimmer's
    //    copy of it. Same numbers, same ordering — the bob still lands in the
    //    position the pose is given, which is why this is two calls and not one.
    const spd = Math.hypot(S.vx, S.vz);
    /* UNDER WATER HE SWIMS UNDER WATER: a breaststroke with a long glide, no
       arms over his head, the whole body along the way he goes: head first
       down, head up towards the light. Up and down are swimming too, so he
       does not tread while he dives. */
    const under = S.headUnder ? 1 : 0, e = 1 - Math.exp(-4 * fdt), up = S.headUnder && (vin || Math.abs(S.vy) > 0.75) ? Math.abs(S.vy) : 0;
    S.breast = (S.breast || 0) + (under - (S.breast || 0)) * e;
    S.rate = 1 - 0.22 * S.breast * (hard ? 0 : 1);
    const tilt = under && Math.hypot(spd, up) > 0.35 ? Math.max(-1.25, Math.min(1.35, Math.atan2(-S.vy, Math.max(0.05, spd)))) : 0;
    S.tilt = (S.tilt || 0) + (tilt - (S.tilt || 0)) * (1 - Math.exp(-3.2 * fdt));
    if (S.hurt > 0) S.hurt = Math.max(0, S.hurt - fdt / 26);
    const treadBob = CBZ.swimAnimStep(S, Math.hypot(spd, up), fdt);
    P._swimPhase = S.stroke;

    P.pos.y = S.y + treadBob;
    P.vy = 0;                    // nothing outside this file integrates our Y
    P._fallPeak = 0;             // and nothing may bill the water as a fall
    P.grounded = false;          // NOT grounded: this is what stops physics.js
                                 // firing a jump (and its sfx) every frame you
                                 // hold Space to rise or to climb out.
    P.speed = spd;               // publish the REAL water speed, not the walk one

    px = P.pos.x; pz = P.pos.z;

    poseSwimmer(P, spd);
    strokeSplash(P, surf, sub);
    breathStep(P, surf, dt);
    tireStep(P, dt, hard);
    climbStep(A, P, dt, sub);
    if (!pool) chumStep(P, dt, sub); else chumStop();
    publish(P);
  }

  // Wading: still physics's body, just progressively heavier. We only own the
  // altitude (the feet ride the synthesised shelf) and scale the step.
  function wadeStep(A, P, stepX, stepZ, surf, bed, fdt, dt) {
    const bedY = surf - bed;
    // The world has no submerged geometry, and mean sea level sits ~0.5m below
    // the beach ramp, so crossing the waterline is a real step down. Ease the
    // feet onto the shelf over ~0.25s instead of teleporting them there.
    const targetY = pool ? bedY : Math.min(P.pos.y, Math.max(bedY, surf - BODY_H));
    const sub = submergenceAt(P.pos.x, targetY, P.pos.z, surf);
    S.sub = sub;
    const swimFactor = Math.min(1, sub / SWIM_BLEND);
    if (sub > 0.02) {
      S.y += (targetY - S.y) * (1 - Math.exp(-12 * fdt));
      const keep = 1 - WADE_SLOW * swimFactor;
      P.pos.x = px + stepX * keep;
      P.pos.z = pz + stepZ * keep;
      P.pos.y = S.y;
      P.speed = Math.hypot(stepX, stepZ) * keep / fdt;
      // A wave washing over you still costs air — but the legacy
      // stamina-as-air model only ever ran while genuinely swimming, so it
      // stays out of the wade band.
      if (CFG.WATER_BREATH !== false) breathStep(P, surf, dt);
    } else { S.y = P.pos.y; recoverBreath(P, dt); }
    S.vx = stepX / fdt; S.vz = stepZ / fdt; S.vy = 0;
    S.treading = false; S.diving = false;
    px = P.pos.x; pz = P.pos.z;
    // Thigh-deep against a harbour wall is still "in the drink" — the
    // synthesised shelf must never be the reason you cannot haul yourself out.
    if (!pool && sub > 0.25) climbStep(A, P, dt, 0);
    else { climbPress = false; hidePrompt(); }
    publish(P);
  }

  // ---- the two moods -------------------------------------------------------
  // Physics synced the rig before this pass, so without this the visible
  // character would stand on its pre-swim floor. Water owns the final pose and
  // transform for the frame.
  //
  // THE POSE ITSELF LIVES IN entities/character.js NOW (CBZ.poseSwimmer). It
  // was written here, for CBZ.playerChar, off this file's private phase record
  // — which is why the only body in this game that could swim was the player,
  // and why Shark Sim's beach crowd walked the seabed with a land gait. The
  // joints are identical; what moved is WHO may ask for them.
  function poseSwimmer(P, spd) {
    // the bots' swim pose (prone crawl, upright tread): the body is drawn round
    // the tread line, so at the surface the hips ride just under the water
    S.prone = true; S.floatD = TREAD_DEPTH;
    const ch = CBZ.playerChar, ok = CBZ.poseSwimmer(ch, S, { pos: P.pos, vy: S.tilt ? 0 : S.vy });
    // out of the jaws: from the way they held him into his own stroke
    if (freed.t < 1 && ch && ch.group && freed.q) {
      freed.t = Math.min(1, freed.t + 1 / 36);
      const k = freed.t * freed.t * (3 - 2 * freed.t);
      freed.to.copy(ch.group.quaternion); ch.group.quaternion.copy(freed.q).slerp(freed.to, k);
    }
    return ok;
  }
  const freed = { t: 1, q: null, to: null };
  // systems/predator.js: a sea animal has let go of him. q: how he was turned; part "leg" | "arm" | "torso", side +1 his left
  CBZ.citySwimFreed = function (q, part, side) {
    if (!q || !window.THREE) return;
    freed.q = (freed.q || new THREE.Quaternion()).copy(q); freed.to = freed.to || new THREE.Quaternion(); freed.t = 0;
    S.hurt = 1.15; S.hurtPart = part; S.hurtSide = side;
  };
  CBZ.citySwimShove = function (x, y, z) {
    if (!swimming) return false;
    S.vx = x; S.vz = z; S.vy = y;
    return true;
  };

  /* EVERY STROKE PUTS A HAND IN THE WATER, and until now the sea did not
     notice. world/water_impact.js is the one bus that sizes a splash and its
     audio from real momentum (sqrt(mass)*speed), and it had no swimmer on it
     at all: the whole of swimming produced exactly two splashes, one on entry
     and one on climbing out. A hand entering at ~2 m/s is a slap, not a
     cannonball, so the mass passed is a forearm's worth and not a body's —
     `body` is still the right vocabulary because what it wants to draw is a
     small crown and a ring, not a bullet's spike. */
  function strokeSplash(P, surf, sub) {
    if (!S.beat || (!pool && !CBZ.waterHit)) return;
    // A hand only breaks the surface if the body is AT the surface. Underwater
    // the same stroke is silent, which is the whole point of being under.
    if (sub > 0.95 || S.headUnder) return;
    if (pool) { CBZ.cityPools.ripple(pool,P.pos.x,P.pos.z,.14); return; }
    P._swimBeat = true;                     // the wake sweep puts the arm's rings in
    const hard = S.mood < 0.5;              // gliding crawl, not sculling
    CBZ.waterHit(P.pos.x, surf, P.pos.z, {
      kind: "body",
      mass: hard ? 7 : 4,
      speed: hard ? 2.4 : 1.6,
      src: P,
    });
  }

  // ---- breath --------------------------------------------------------------
  function breathStep(P, surf, dt) {
    if (CFG.WATER_BREATH === false) { legacyAir(P, dt); return; }
    if (P.breathMax !== BREATH_MAX) P.breathMax = BREATH_MAX;
    // Only the HEAD costs air. The band around the waterline is graded so
    // spluttering in the chop half-drains instead of flipping a switch.
    const headY = P.pos.y + EYE_H;
    const headSub = clamp01((surf - headY) / 0.35);
    S.headUnder = headSub > 0.5;
    if (headSub > 0) {
      breath = Math.max(0, breath - headSub * dt);
    } else if (breath < BREATH_MAX) {
      const was = breath;
      const nowMs = CBZ.now != null ? CBZ.now : 0;
      breath = Math.min(BREATH_MAX, breath + BREATH_REFILL * dt);
      // one gasp when you break the surface genuinely short of air
      if (was < BREATH_MAX * 0.55 && nowMs - S.gaspAt > 2500) {
        S.gaspAt = nowMs;
        if (CBZ.sfx) { try { CBZ.sfx("water", { volume: 0.5 }); } catch (e) {} }
      }
      S.drownT = 0;
    }
    P.breath = breath;
    if (breath > 0) { S.drownT = 0; return; }
    // Out of air: a soft-fail grace window, then health bleeds. Never instant.
    S.drownT += dt;
    if (S.drownT < DROWN_GRACE) return;
    S.hurtT += dt;
    if (S.hurtT >= 0.5) {
      S.hurtT = 0;
      if (CBZ.shake) CBZ.shake(0.3);
      // "drown" is load-bearing: city/death.js:183 and modes/survival.js:51
      // both pattern-match it.
      // ONE pipeline: cityHurtPlayer -> death.js -> cityKillPlayer, which
      // killfeed.js wraps. "drowned" survives normCause verbatim, so the corner
      // feed reads "You — drowned" with no bespoke toast of any kind here.
      const wasDead = !!P.dead;
      hurtDrowning(P, DROWN_DPS * 0.5);
      if (!wasDead && P.dead) drownDeaths++;
    }
  }

  // WATER_BREATH=0 — the exact prior model: stamina IS air.
  function legacyAir(P, dt) {
    if (P.stamina == null) return;
    P.stamina = Math.max(0, P.stamina - DRAIN * dt);
    if (P.stamina > 0) return;
    S.hurtT += dt;
    if (S.hurtT >= 1) {
      S.hurtT = 0;
      const wasDead = !!P.dead;
      hurtDrowning(P, DROWN);
      if (!wasDead && P.dead) drownDeaths++;
    }
  }

  // Surface swimming still tires you — but it is STAMINA, not air. Holding
  // shift already spends 24/s through the existing sprint economy
  // (physics.js order 10 -> mode.js order 31); all we add is enough bleed to
  // cancel the 14/s idle regen so a long crossing is genuinely draining.
  function tireStep(P, dt, hard) {
    if (CFG.WATER_BREATH === false || P.stamina == null) return;
    if (hard) return;                       // the sprint drain already owns this
    P.stamina = Math.max(0, P.stamina - SWIM_TIRE * dt);
  }

  // ---- the way out ---------------------------------------------------------
  function climbStep(A, P, dt, sub) {
    const spot = pool ? poolExit : climbSpot(A, P.pos.x, P.pos.z, 4.6);
    if (!spot) { climbPress = false; climbVerb = ""; hidePrompt(); return; }
    // Only offer (and consume) the haul-out at the surface: deep under a quay
    // the Space press belongs to the ascent. The margin clears the buoyancy
    // oscillator's own overshoot on a passing crest (a bob must not blink the
    // prompt), but not a deliberate duck under: the head clears the water
    // while sub < (BODY_H - EYE_H)/BODY_H = 0.912, so 0.90 is "you can see the
    // quay you are reaching for" and nothing else.
    //
    // RIDING THE SWELL IS STILL THE SURFACE. Treading sits at TREAD_SUB
    // (0.853) and a 10 cm crest in the marina lifts the water to 0.91, so at
    // 0.90 the prompt blinked with every wave and a Space pressed on a crest
    // was thrown away: you could tread beside a pontoon pressing Space and not
    // get out (swimming a stroke rides at 0.95). The gate is now the tread
    // line plus a swell (a deliberate dive still goes well past it), and a
    // press made on a crest waits a second for the trough instead of being
    // dropped.
    const atSurface = sub <= TREAD_SUB + 0.12;
    if (!atSurface) {
      if (climbPress && (climbWait += dt) > 1.0) climbPress = false;
      climbVerb = ""; hidePrompt(); return;
    }
    climbWait = 0;
    // A hull says "climb aboard", land says "climb out" — the verb tells you
    // WHERE the haul-up is about to put you, which matters when a moored boat
    // and a quay are both in reach.
    const aboard = !!spot.boat;
    const verb = aboard ? "Climb aboard" : "Climb out";
    // THE DISASTER MODE'S TOUCH VERB MOVED TO THE VERB DOCK (owner: "I want
    // climb out placed like" the throw/grab buttons). A centre-screen prompt
    // band is the right home for a walk-up verb you meet standing still, and
    // the wrong one for a verb you need while both thumbs are already busy
    // steering and diving — so in survival, systems/survival_interact.js puts
    // this in #survVerbs beside the right thumb, in the same .svbtn grammar as
    // Grab / Throw / Set down, off the `climb` flag published below.
    //
    // The CITY keeps the prompt-band pill: #survVerbs is a survival-only dock,
    // and a city swimmer with no pill would have no touch surface at all.
    // Desktop is untouched everywhere — same string, same place.
    const docked = !!CBZ.touchMode && survOn();
    if (docked) hidePrompt();
    // (in the city it is a word like every other, in the one place where they all stand: systems/interactions.js)
    else if (CBZ.prisonPrompt && CBZ.game && CBZ.game.mode === "city") { hidePrompt(); CBZ.prisonPrompt("swim-out", "@citySwimClimbOut", verb, { d2: 0, key: "Space", city: true }); }
    else showPrompt(CBZ.touchActionPrompt
      ? CBZ.touchActionPrompt("@citySwimClimbOut", verb, "[Space] " + verb.toLowerCase())
      : "[Space] " + verb.toLowerCase());
    climbVerb = verb;             // after hidePrompt(), which retires the offer
    if (climbPress) { climbPress = false; exitWater(P, spot); }
  }

  // ============================================================
  //  LEGACY PATH — WATER_SWIM_V2=0 (the prior direct-Y swim)
  // ============================================================
  // Dynamics, drag, drain and climb-out are the pre-V2 code verbatim; only the
  // limb poser is shared with V2 (its glide mood is the same cycle).
  // ============================================================
  let legacyHintT = 0;
  function legacyStep(A, P, dt) {
    const liveSurf = surfAt(P.pos.x, P.pos.z);
    const inWater = waterAt(A, P.pos.x, P.pos.z) && P.pos.y <= liveSurf + WADE_ABOVE && !onFloatingDeck() && !(!swimming && onBuiltDeck(P, liveSurf));
    if (inWater && !swimming) enterWater(P, -(P.vy || 0), P.pos.y);
    if (!swimming) { px = P.pos.x; pz = P.pos.z; publish(P); return; }
    if (!inWater) { exitWater(P, null); publish(P); return; }

    P.pos.x = px + (P.pos.x - px) * 0.45;
    P.pos.z = pz + (P.pos.z - pz) * 0.45;
    applyCurrent(P, dt);
    px = P.pos.x; pz = P.pos.z;
    P._swimPhase = (P._swimPhase || 0) + dt * (2.6 + Math.min(3, P.speed || 0) * 0.22);
    S.stroke = P._swimPhase; S.mood = 0;
    const seaY = surfAt(P.pos.x, P.pos.z);
    P.pos.y = seaY - 1.28 + Math.sin(P._swimPhase * 2) * 0.045;
    S.y = P.pos.y; S.surf = seaY; S.sub = submergenceAt(P.pos.x, S.y, P.pos.z, seaY);
    P.vy = 0; P.grounded = true; P.sprint = false;
    poseSwimmer(P, P.speed || 0);
    legacyAir(P, dt);

    const spot = pool ? poolExit : climbSpot(A, P.pos.x, P.pos.z, 4.6);
    if (spot) {
      legacyHintT -= dt;
      if (legacyHintT <= 0 && !survOn() && CBZ.city && CBZ.city.note) { legacyHintT = 1.6; CBZ.city.note("[Space] climb out", 1.4); }
      if (CBZ.keys && CBZ.keys[" "]) exitWater(P, spot);
    }
    climbPress = false;
    publish(P);
  }

  // ============================================================
  //  PUBLIC SURFACE
  // ============================================================
  CBZ.citySwimming = function () { return swimming; };
  // Explicit ownership hand-off from an aquatic mount. This is the same entry
  // function used by bridge dives, with mount momentum carried into the swim;
  // it is public only so riding does not grow a second buoyancy implementation.
  CBZ.citySwimBegin = function (opts) {
    const P = CBZ.player;
    if (!P || !P.pos || P.dead || P._aquaticMount) return false;
    const o = opts || {};
    if (swimming) swimming = false;
    const sy = surfAt(P.pos.x, P.pos.z);
    const startY = Math.min(Number.isFinite(o.y) ? o.y : P.pos.y, sy - 0.05);
    P.pos.y = startY;
    enterWater(P, Math.max(0, -(P.vy || 0)), startY,
      Number.isFinite(o.vx) ? o.vx : 0, Number.isFinite(o.vz) ? o.vz : 0);
    return true;
  };

  // THE neighbour seam. One allocation-free call with everything a predator,
  // a mission or a HUD needs. `depth` is measured from the surface down to the
  // swimmer's CHEST (what a shark should home on), `submergence` is the same
  // 0..1 scalar this file steers by, `breath` is 0..1 of a full tank.
  const _state = {
    swimming: false, submergence: 0, depth: 0, breath: 1,
    diving: false, treading: false, sinking: false, x: 0, y: 0, z: 0,
    surfaceY: 0, headUnder: false, speed: 0,
    // THE HAUL-OUT, PUBLISHED. climbStep already knew every frame whether a
    // way out was in reach and what it was called; it just kept the answer to
    // itself and spent it on a centre-screen prompt. Exported, the touch layer
    // can put the verb where every other touch verb lives — in the thumb
    // column beside DIVE/RISE — instead of the middle of the water.
    climb: false, climbVerb: "",
  };
  function publish(P) {
    if (CBZ.cityPools) CBZ.cityPools.occupy(pool);
    _state.pool = pool ? pool.kind : null;
    _state.swimming = swimming;
    _state.submergence = S.sub;
    _state.breath = CFG.WATER_BREATH === false
      ? (P && P.stamina != null ? P.stamina / 100 : 1)
      : breath / BREATH_MAX;
    _state.diving = swimming && S.diving;
    _state.sinking = swimming && S.sinking;
    _state.treading = swimming && S.treading;
    _state.headUnder = swimming && S.headUnder;
    _state.surfaceY = S.surf;
    _state.speed = swimming ? Math.hypot(S.vx, S.vz) : 0;
    _state.torrent = swimming ? (S.torrent || 0) : 0;   // 0..1 how hard the flood has you
    _state.climbVerb = swimming ? climbVerb : "";
    _state.climb = !!_state.climbVerb;
    if (P && CFG.WATER_BREATH !== false) { P.breath = breath; P.breathMax = BREATH_MAX; }
    if (P && P.pos) {
      _state.x = P.pos.x; _state.y = P.pos.y; _state.z = P.pos.z;
      _state.depth = Math.max(0, S.surf - (P.pos.y + CHEST_H));
    }
  }
  CBZ.citySwimState = function () { return _state; };

  /* ==================================================================
     CBZ.swimAudit() — the water column as numbers.

     sinkRate / ascendRate are the TERMINAL speeds the model actually
     produces, solved from the constants rather than re-typed beside them
     (a number typed twice is a number that drifts): the vertical solve is
     `vy += G_WATER*(buoy*sub - 1)*dt` damped by `vy *= exp(-VDRAG*dt)`, so
     terminal v = G_WATER*(buoy*sub - 1)/VDRAG at full submergence, and the
     ascent additionally floors at RISE_SPEED because the kick is a
     rate-limited approach. `drowned` counts real deaths routed through the
     ONE death pipeline this session — it is what proves the drown is not a
     stat fiction.
  ================================================================== */
  CBZ.swimAudit = function () {
    // terminal speeds from the constants: G*(buoy*sub - 1)/VDRAG at full submergence
    const riseRate = Math.max(0, G_WATER * (SURFACE_BUOY - 1) / VDRAG);
    const sinkRate = Math.max(0, G_WATER * (1 - LIMP_BUOY) / VDRAG);
    return {
      floatDepth: TREAD_DEPTH,                 // m of feet under the surface at rest
      riseRate: +riseRate.toFixed(2),          // m/s back up from depth with no input
      sinkRate: +sinkRate.toFixed(2),          // m/s down, an unconscious body only
      ascendRate: +Math.max(RISE_SPEED, riseRate).toFixed(2),   // m/s up holding Space
      breathSec: CFG.WATER_BREATH === false ? 0 : BREATH_MAX,
      drowned: drownDeaths,
      diveRate: DIVE_SPEED,                    // Ctrl/C, the deliberate dive
      breath: +(breath / BREATH_MAX).toFixed(3),
      swimming: swimming,
      // BLOOD IN THE WATER. `bleeding` is whether a live chum handle is open
      // right now; `chumOn` proves which side of the flag the build is on;
      // `chumSources` is gore.js's whole live bleeder list, so a probe can see
      // this producer land in the array predator.js actually reads.
      bleeding: !!chumH,
      chumOn: CFG.SWIM_CHUM !== false,
      chumSources: (function () { try { return CBZ.goreChumList ? CBZ.goreChumList().length : -1; } catch (e) { return -1; } })(),
    };
  };

  // is this point over open water? (humancontact's land clamp + anything else
  // that needs to leave a swimmer alone)
  // waterfield.js normally publishes this before swim.js loads. Preserve a
  // standalone fallback for old pages/tests that load only this module.
  /* ==================================================================
     AIR UNDER WATER — one instanced pool of bubbles (one draw call).
     CBZ.waterBubbles(x, y, z, n, r) lets go of n bubbles of about r metres
     radius at a point under the surface: a diver breathing out, a swimmer
     dragged under by a shark. Each rises at the terminal speed of an air
     bubble of its size (about 0.23 m/s for the millimetre bubbles, the
     Davies-Taylor 0.71*sqrt(g*d) for centimetre caps), wobbles, swells as
     the water above it thins (radius ~ (P(depth)/P(now))^(1/3), 10 kPa per
     metre on 101 kPa of air), and breaks at the surface with a ring.
  ================================================================== */
  const BUB_MAX = 192;
  const bubbles = [];
  let bubMesh = null;
  const _bm4 = window.THREE ? new window.THREE.Matrix4() : null;
  function bubEnsure() {
    if (bubMesh || !window.THREE || !CBZ.scene) return bubMesh;
    const T = window.THREE;
    const geo = new T.IcosahedronGeometry(1, 1);
    const mat = new T.MeshPhongMaterial({ color: 0xdff2f8, specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.55, depthWrite: false });
    bubMesh = new T.InstancedMesh(geo, mat, BUB_MAX);
    bubMesh.count = 0; bubMesh.frustumCulled = false; bubMesh.renderOrder = 5;
    bubMesh.name = "waterBubbles";
    CBZ.scene.add(bubMesh);
    return bubMesh;
  }
  function bubRise(r) {
    // terminal rise speed of an air bubble of radius r (m) in sea water
    if (r < 0.0007) return 0.10 + r * 150;            // small spheres, Stokes-like
    if (r < 0.006) return 0.23;                       // the wobbling plateau
    return Math.min(0.9, 0.71 * Math.sqrt(9.81 * r * 2));   // spherical caps
  }
  CBZ.waterBubbles = function (x, y, z, n, r) {
    if (!(n > 0) || !Number.isFinite(x + y + z)) return 0;
    const basin=pool && CBZ.cityPools.at({x,y,z},pool)===pool ? pool : null;
    const surf = basin ? basin.y : surfAt(x,z);
    if (y > surf - 0.15) return 0;                    // air only goes up from under water
    let made = 0;
    for (let i = 0; i < n && bubbles.length < BUB_MAX; i++) {
      const rr = Math.max(0.0015, (r || 0.004) * (0.45 + Math.random() * 1.1));
      bubbles.push({
        x: x + (Math.random() - 0.5) * 0.12, y: y + (Math.random() - 0.5) * 0.08, z: z + (Math.random() - 0.5) * 0.12,
        basin, r0: rr, d0: Math.max(0, surf - y), r: rr, ph: Math.random() * 6.283, age: 0,
      });
      made++;
    }
    return made;
  };
  CBZ.waterBubbleCount = function () { return bubbles.length; };
  CBZ.onUpdate(47.6, function (dt) {
    if (!bubbles.length) { if (bubMesh) bubMesh.count = 0; return; }
    const m = bubEnsure();
    let n = 0;
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.age += dt;
      const surf = b.basin ? b.basin.y : surfAt(b.x, b.z), depth = Math.max(0, surf - b.y);
      // the air swells as the water above it thins
      b.r = b.r0 * Math.cbrt((101 + 10 * b.d0) / (101 + 10 * depth));
      b.y += bubRise(b.r) * dt;
      b.ph += dt * (6 + 40 * Math.min(0.02, b.r));
      const wob = Math.min(0.02, b.r * 0.8);
      b.x += Math.sin(b.ph) * wob * dt * 6; b.z += Math.cos(b.ph * 1.3) * wob * dt * 6;
      if (b.y >= surf - b.r || b.age > 40) {
        if (!b.basin && b.r > 0.004 && CBZ.waterRippleAt) { try { CBZ.waterRippleAt(b.x, b.z, Math.min(0.6, b.r * 12)); } catch (e) {} }
        bubbles.splice(i, 1);
        continue;
      }
      if (m && _bm4) {
        _bm4.makeScale(b.r, b.r * 0.85, b.r).setPosition(b.x, b.y, b.z);
        m.setMatrixAt(n++, _bm4);
      }
    }
    if (m) { m.count = n; m.instanceMatrix.needsUpdate = true; }
  });
  // A DIVER BREATHES OUT. Under the surface the player lets go of a few
  // bubbles every second or so from the mouth (more when diving hard)
  let exhaleT = 1;
  CBZ.onUpdate(46.0, function (dt) {
    const P = CBZ.player;
    if (!swimming || !P || P.dead || !P.pos || !(dt > 0)) return;
    const mouthY = P.pos.y + EYE_H - 0.08, surf = pool ? pool.y : surfAt(P.pos.x, P.pos.z);
    if (mouthY > surf - 0.25) return;
    exhaleT -= dt * (S.diving ? 1.6 : 1);
    if (exhaleT > 0) return;
    exhaleT = 0.9 + Math.random() * 1.4;
    CBZ.waterBubbles(P.pos.x, mouthY, P.pos.z, 3 + Math.floor(Math.random() * 5), 0.003);
  });

  if (!CBZ.waterField) CBZ.cityWaterAt = function (x, z) {
    const A = arena();
    return !!(A && A.minX != null && waterAt(A, x, z));
  };
})();
