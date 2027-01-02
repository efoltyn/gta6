/* ============================================================
   city/airtraffic.js — AMBIENT CIVILIAN AIR TRAFFIC.

   A handful of deterministic civilian aircraft — light high-wing singles, the
   odd regional turboprop, and light twin helicopters in civil, news and
   medical colours (every airframe is city/airframes.js's real model) —
   orbiting the city on stacked altitude bands,
   banking into their turns at the physically-correct constant-radius bank
   angle (tan(bank) = v^2 / (R*g)). Since AIR_TRAFFIC_COLLIDE those bands are
   REAL: a craft whose hull reaches a building's collider does not pass through
   it, it dies there — the same explosion and the same tumbling wreck a craft
   shot out of the sky gets.

   They register no colliders of their own, carry no weapons, take no part in
   the wanted system and cannot be boarded — but they are no longer only
   scenery: a heavy-weapon blast can down one (the shoot-down arc at the
   bottom of the file; CBZ.CONFIG.AIRTRAFFIC_DAMAGE), and so can a tower
   (AIR_TRAFFIC_COLLIDE, which routes into that same arc).
   Everything about WHERE they fly and WHAT they look like is
   position-hash deterministic (CBZ.hash01 — never Math.random), so every
   client sees the same fleet in the same sky. The only per-frame state is
   one accumulated clock. Gated by CBZ.CONFIG.AIR_TRAFFIC_AMBIENT (one-line
   revert to an empty sky).

   The police/wanted air threat lives in aircraft.js; the player's own
   flyable birds in playeraircraft.js — this module touches neither.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  // OWNER, 2026-10-19: "planes fly too low, and they fly through buildings
  // instead of hitting a building 9/11-style."
  //
  // An earlier ruling ("not fly higher, blow up at current height") kept
  // these craft on 72-148 m bands with the city underneath unconsulted — and
  // the city grew: the Gang City flagship is 166 m, the Kingsbridge CBD runs
  // to 70 storeys. A light single circling the downtown at 72 m is not a sky,
  // it is a demolition schedule. So both halves now ship, which is what the
  // owner asked for this time:
  //   CLEARANCE  the REAL rule a pilot flies by (14 CFR 91.119(b)): over a
  //              congested area, 1,000 ft (305 m) above the highest obstacle
  //              within 2,000 ft (610 m) horizontally. Helicopters may go
  //              lower (91.119(d)) and do: 120 m above anything within
  //              150 m. "Anything" is every building in the world, near AND
  //              far (city/airspace.js), not only the colliders built round
  //              the camera.
  //   COLLIDE    a craft that still meets a building (shot down, falling, a
  //              tower raised under its circuit) hits it: the shared
  //              aircraft impact (city/aircraftimpact.js) at the wall it hit.
  if (CFG.AIR_TRAFFIC_CLEARANCE == null) CFG.AIR_TRAFFIC_CLEARANCE = true;
  if (CFG.AIR_TRAFFIC_COLLIDE == null) CFG.AIR_TRAFFIC_COLLIDE = true;

  function h01(i, salt) { return CBZ.hash01 ? CBZ.hash01(i * 17 + 3, i * 5 - 11, salt) : 0.5; }

  // ---- tunables -------------------------------------------------------------
  const N_TRAFFIC   = 4;                       // a handful — atmosphere, not an airshow
  // Stacked VFR bands. (The old comment here claimed these sat "all above the
  // police air (44/52)"; that stopped being true when Air-1 moved onto
  // CBZ.heliSpec's 150 m search / 85 m engaged postures. These bands are
  // deliberately UNCHANGED — this fleet is TRANSITING traffic, not air support
  // orbiting a point, so a low-level GA circuit crossing under and over a
  // police orbit is correct and is also what keeps these craft shootable.)
  // THEY ARE STILL THE TRACK, AND NOW THEY HAVE CONSEQUENCES. Under the
  // shipped AIR_TRAFFIC_COLLIDE these four numbers are exactly what they
  // always were — nothing raises them — but the city underneath is no longer
  // notional: buildings.js's 52-storey mega tower stands at 52 * FH(3.2) =
  // 166.4 m, above ALL FOUR of them, and a craft that meets it dies on it.
  // (Under the alternate AIR_TRAFFIC_CLEARANCE they become a FLOOR instead;
  // see ROOF CLEARANCE below.)
  // Stacked VFR levels, 1,000-1,300 ft for the fixed-wing (the congested-area
  // minimum and the three levels above it) and 500-650 ft for the helicopters.
  // These are FLOORS: the clearance rule below lifts a circuit higher still
  // wherever the skyline under it asks for more.
  const PLANE_BANDS = [305, 335, 365, 395];
  const HELI_BANDS  = [152, 168, 183, 198];
  const VIS_RING    = 520;                     // simulation ring (collision tests) around the player
  // DRAWN to the eye's fog, not 520 m from the player (core/sight.js): a
  // traffic aircraft is a big silhouette against the sky and popped into view
  // at 520 m inside a 560-1400 m fog, and kilometres inside it from the air.
  function drawRing2() { const r = CBZ.sight ? CBZ.sight().reach : VIS_RING; return r * r; }
  // GA accent stripes / heli bold bodies — classic civilian schemes
  const GA_ACCENTS  = [0x2d5fb0, 0xc0392b, 0xd8821f, 0x1f7a4d];
  const HELI_BODIES = [0xb33636, 0x1f5fa8, 0xd8a11f, 0x1f7a4d];
  // role liveries: a news bird in a bold channel colour, the air ambulance in
  // high-visibility red over white with a yellow line
  const HELI_ROLE = {
    civil: null,
    news: { body: 0x1f5fa8, belly: 0xe8eaec, accent: 0xf2c230 },
    medical: { body: 0xf2f2ef, belly: 0xc8262c, accent: 0xf2c230 },
  };

  // ---- THE AIRFRAMES -------------------------------------------------------
  // Every craft here is city/airframes.js's real model, built once per type
  // and shared (a livery is a material). The fleet flies them nose +Z, which
  // is the airframes' own frame.
  function buildCraft(kind, type, colour, variant) {
    if (kind === "heli") {
      const lv = HELI_ROLE[variant] || { body: colour, belly: 0xe8e8e4, accent: 0x1c2026 };
      return CBZ.airframes.build("heli", { variant: variant === "news" ? "news" : (variant === "medical" ? "medical" : "civil"), livery: lv });
    }
    const g = CBZ.airframes.build(type, { livery: colour });
    // a transiting fixed-wing is cleaned up: gear up (the single's is fixed)
    CBZ.airframes.poseGear(g, 0);
    return g;
  }

  // ---- fleet state -----------------------------------------------------------
  let fleet = null;        // [{ grp, kind, cx, cz, radius, alt, dir, speed, phase }]
  let fleetRoot = null;    // the arena root the fleet was built into
  let clock = 0;
  let crashes = 0;         // cumulative building strikes since this fleet was built

  /* ============================================================
     ROOF CLEARANCE      (CBZ.CONFIG.AIR_TRAFFIC_CLEARANCE — shipped)
     THE BANDS ARE REAL  (CBZ.CONFIG.AIR_TRAFFIC_COLLIDE — shipped)

     THE FAULT: the fleet's altitude was FOUR AUTHORED NUMBERS and the city
     was never consulted — and when it was (the collide mode), only through
     the colliders built round the camera, so a far tower was air. Now the
     cruise level of each circuit is the regulation (header) measured against
     every building in the world, and a craft that still meets one hits it.

     ONE PIECE OF MATH SERVES BOTH MODES, WHICH IS THE WHOLE REASON THE SECOND
     ONE IS CHEAP. These craft fly a FIXED CIRCLE, so "what does my track
     touch" has a stable answer that only has to be recomputed when the city
     changes. `scanRing` walks CBZ.colliders ONCE per craft on a slow
     round-robin and returns two things from the same pass: the tallest roof on
     the ring (which is all AIR_TRAFFIC_CLEARANCE ever needed) and a SHORTLIST
     of the colliders on that ring standing tall enough to be flown into. The
     annulus test is exact and allocation-free: the set of distances from the
     orbit centre to the points of an AABB is precisely the interval
     [near, far], so a padded circle of radius R touches the box iff
     near <= R+pad AND far >= R-pad — squared throughout, no sqrt, no trig.

     COLLIDE then costs almost nothing per frame. The shortlist is filtered to
     the handful of colliders whose vertical span actually brackets the level
     this craft flies at (`t.hits`, usually EMPTY — a ring that crosses nothing
     tall arms nothing at all), and the per-frame work is an exact hull-vs-AABB
     test against that tiny list at the craft's live position. There is no
     tunnelling to worry about: a candidate is a WHOLE TOWER, so the test is
     "am I inside this box", not "did I cross this plane", and at 26-43 m/s a
     craft spends many frames inside a 15-20 m footprint. Detection is
     therefore every frame for an armed craft and NEVER for an unarmed one,
     which is tighter than the coordinator's floor and cheaper than the slow
     cadence it replaces.

     THE CRASH IS NOT A NEW DEATH PATH. It calls `downTraffic`, the exact
     function a rocket or a rifle burst already calls — the lurch, the frozen
     crash heading, the death roll / flat spin, the smoke trail, `fallTraffic`'s
     ride-down and its terminal fireball, the kill-bus line for the occupants.
     A building strike only differs in the two ways it must: an impact blast at
     the WALL FACE it struck (byPlayer false — a plane the player never touched
     puts no heat on him and no attribution in the feed), and a shorter carried
     speed, because you leave a wall, you do not fly on through it.

     Degrade-safe: no colliders, or both flags off ⇒ no shortlist, no hits,
     cruise === the authored band.
  ============================================================ */
  const CLEARANCE = () => CFG.AIR_TRAFFIC_CLEARANCE === true;
  const COLLIDE   = () => CFG.AIR_TRAFFIC_COLLIDE !== false;
  // HULL_V — the airframe's vertical half-extent about its own origin, worst
  // case, WHILE BANKED (the orbit is flown at a bank clamped to 0.5 rad in the
  // update loop). It is SYMMETRIC for the honest reason that a banked wing
  // dips on one side by exactly what it rises on the other:
  //   plane — outboard tip of the 10.6 span moves 5.3*sin(0.5) = 2.54;
  //           gear at -1.58 and fin crown at +1.75 are both inside that.
  //   heli  — rotor tip 4.6*sin(0.5) = 2.20; skids -1.14, rotor hub +1.34.
  const HULL_V = 2.6;
  // HULL_SPAN — half the widest horizontal dimension, i.e. how far out the
  // thing that hits the wall is. A wing striking a tower IS a crash, so this
  // is the pad on the footprint test, not the fuselage radius.
  function hullSpan(t) { return t.halfSpan || (t.kind === "heli" ? 4.6 : 5.3); }
  // ROOFTOP HARDWARE THE COLLIDER SET DOES NOT CARRY. Roof gear is drawn as
  // decoration far more often than it is registered solid: expansion.js hangs
  // a beacon 1.0 above b.h with no collider, buildings.js's helipad mast is
  // 2.4 tall and unsolid, plant/aerials sit on top of that. 7 covers the
  // tallest of them and then some.
  const ROOF_GEAR = 7;
  // READ GAP — the daylight that makes it read as flying OVER rather than
  // skimming: ~5 storeys at buildings.js's FH of 3.2.
  const READ_GAP = 16;
  const ROOF_CLEAR = HULL_V + ROOF_GEAR + READ_GAP;         // 25.6 (the old skim margin; audit only)
  // THE REGULATION, per kind: clearance over the highest obstacle and the
  // horizontal radius that obstacle is searched in.
  const PLANE_CLEAR = 305, PLANE_CLEAR_R = 610;             // 1,000 ft within 2,000 ft
  const HELI_CLEAR = 120, HELI_CLEAR_R = 150;
  // FAIRNESS CEILING. aircraft.js states the law this obeys: a range is a
  // FAIRNESS invariant, not a gun stat. This fleet is shootable
  // (AIRTRAFFIC_DAMAGE, above), the sanctioned anti-air answer is the RPG at
  // 200 m and the longest gun in the game is the sniper at 240 m — so a
  // clearance clamp may push a craft up to 198 (still inside the RPG's reach
  // from the street) and never past it. The shipped skyline fits with room:
  // the 166.4 m mega tower asks for 192.0. A ring that asks for more than
  // this is a SKYLINE change, not an air-traffic change, and it surfaces as
  // `overCeil` in the audit rather than silently making a craft unreachable.
  // (The 198 m fairness ceiling that used to sit here kept every craft inside
  // the RPG's reach from the street. It was also the reason the fleet flew
  // through towers; the owner's ruling outranks it. A homing launcher still
  // reaches them; the ceiling is now only a sanity cap.)
  const CRUISE_CEIL = 900;
  const ROOF_CAP = 310;             // ignore absurd colliders (trafficRoofTop's own cap)
  const CLEAR_REFRESH = 4.0;        // seconds between one craft's re-scan (round-robin)
  let clearNext = 0, clearWho = 0;

  // A HELICOPTER IS NOT A PLANE, AND aircraft.js ALREADY SAID SO. HELI_SPECS
  // carries a `traffic` role (agl 122 — literally ALT_BANDS[2] — v 22, R 105,
  // roofClear 10) that was authored FOR this fleet and that this file has
  // never read; roofClear is the one number of it this change needs, so it is
  // asked for rather than re-typed. Rotorcraft are legitimately allowed to
  // cross a roof closer than a fixed-wing does, which is why the two differ.
  function roofClearFor(t) {
    return t.kind === "heli" ? HELI_CLEAR : PLANE_CLEAR;
  }
  function clearRadiusFor(t) { return t.kind === "heli" ? HELI_CLEAR_R : PLANE_CLEAR_R; }
  // the tallest roof the regulation counts for this circuit: the near
  // colliders on the ring (scanRing) and EVERY building in the world within
  // the regulation radius of it (city/airspace.js records, far ones included)
  function farRingRoof(t) {
    const AS = CBZ.airspace;
    if (!AS || !AS.ringTop) return 0;
    try { return AS.ringTop(t.cx, t.cz, t.radius, clearRadiusFor(t) + hullSpan(t)) || 0; } catch (e) { return 0; }
  }

  // THE ONE O(colliders) WALK. Returns the tallest collider top under this
  // craft's orbit RING and fills `t._tall` with every collider on that ring
  // standing high enough to be flown into. Exact annulus test (see the block
  // header), squared throughout, with a `y1 <= top && !tallEnough` early-out
  // that rejects essentially every short collider in the world after the first
  // tall one is found.
  const TALL_CAP = 256;      // shortlist ceiling — a ring crossing more is a forest of towers
  function scanRing(t) {
    const tall = t._tall || (t._tall = []);
    tall.length = 0;
    t.tallOverflow = false;
    const cols = CBZ.colliders;
    if (!cols || !cols.length) return 0;
    const cx = t.cx, cz = t.cz, R = t.radius;
    // half-span plus a wingtip of slop: candidates are deliberately OVER-
    // selected (the safe direction) because the hit test below is exact.
    const pad = hullSpan(t) + 3;
    const rp = R + pad, rm = R - pad;
    const rp2 = rp * rp, rm2 = rm > 0 ? rm * rm : 0;
    // Nothing whose top is below the craft's LOWEST possible level can ever be
    // struck: `alt` is never under the authored band in either mode.
    const reach = t.band - HULL_V;
    let top = 0;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.y1 == null || c.y1 > ROOF_CAP) continue;
      const tallEnough = c.y1 >= reach;
      if (c.y1 <= top && !tallEnough) continue;            // can't raise `top`, can't be hit
      const dx = Math.max(c.minX - cx, 0, cx - c.maxX);
      const dz = Math.max(c.minZ - cz, 0, cz - c.maxZ);
      if (dx * dx + dz * dz > rp2) continue;               // whole box outside the ring
      const fx = Math.max(Math.abs(c.minX - cx), Math.abs(c.maxX - cx));
      const fz = Math.max(Math.abs(c.minZ - cz), Math.abs(c.maxZ - cz));
      if (fx * fx + fz * fz < rm2) continue;               // whole box inside the ring
      if (c.y1 > top) top = c.y1;
      if (tallEnough) { if (tall.length < TALL_CAP) tall.push(c); else t.tallOverflow = true; }
    }
    return top;
  }

  // Of the tall things on the ring, the ones whose vertical span actually
  // brackets the level this craft flies at. Usually EMPTY, which is what makes
  // the per-frame test free for most of the fleet.
  function armHits(t) {
    const hits = t.hits || (t.hits = []);
    hits.length = 0;
    if (!COLLIDE() || !t._tall) return;
    const lo = t.alt - HULL_V, hi = t.alt + HULL_V;
    for (let i = 0; i < t._tall.length; i++) {
      const c = t._tall[i];
      if ((c.y0 == null ? 0 : c.y0) <= hi && c.y1 >= lo) hits.push(c);
    }
  }

  // EXACT hull-vs-collider test at a live position, over the tiny armed list.
  // A candidate is a whole tower, not a plane to be crossed, so there is
  // nothing to tunnel through: at 26-43 m/s a craft is inside a 15-20 m
  // footprint for many consecutive frames.
  function hullStrike(t, x, z) {
    const hits = t.hits;
    if (!hits || !hits.length) return null;
    const s = hullSpan(t), lo = t.alt - HULL_V, hi = t.alt + HULL_V;
    for (let i = 0; i < hits.length; i++) {
      const c = hits[i];
      if (x < c.minX - s || x > c.maxX + s || z < c.minZ - s || z > c.maxZ + s) continue;
      if (c.y1 < lo || (c.y0 == null ? 0 : c.y0) > hi) continue;
      return c;
    }
    return null;
  }

  // An armed candidate is a REFERENCE captured up to one full round-robin ago,
  // so a demolished tower could still be sitting in the list. The SAME
  // predicate is re-run against the LIVE collider array before an aircraft is
  // killed — O(colliders), but only ever on the single frame a craft actually
  // strikes something, and it also catches anything built since the last scan.
  function strikeConfirm(x, z, s, lo, hi) {
    const cols = CBZ.colliders || [];
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.y1 == null || c.y1 > ROOF_CAP) continue;
      if (c.y1 < lo || (c.y0 == null ? 0 : c.y0) > hi) continue;
      if (x < c.minX - s || x > c.maxX + s || z < c.minZ - s || z > c.maxZ + s) continue;
      return c;
    }
    return null;
  }

  // Re-measure one craft's circuit and publish its cruise altitude.
  // `snap` (fleet build) places it there outright; afterwards a REQUIRED CLIMB
  // is taken immediately and only a descent is flown at rate — you never
  // descend into a building, but you may take your time coming back down.
  // That asymmetry is what lets airTrafficAudit().clipping pin at 0.
  function refreshClear(t, snap) {
    if (!t || t.downed) return;
    const need = CLEARANCE() || COLLIDE();
    t.ringRoof = need ? scanRing(t) : 0;
    if (CLEARANCE()) t.ringRoof = Math.max(t.ringRoof, farRingRoof(t));
    if (!need && t._tall) t._tall.length = 0;
    if (CLEARANCE()) {
      const want = t.ringRoof > 0 ? t.ringRoof + roofClearFor(t) : 0;
      // THE CEILING IS A PREFERENCE, NOT A LICENCE TO CLIP. Staying inside the
      // RPG's reach is polish; not being inside a building is the fix, and the
      // fix outranks the polish. `noClip` is the lowest altitude at which no
      // part of the airframe is inside the roof — if the ceiling would sit
      // under it, the roof wins and `overCeil` records the trade instead of the
      // craft quietly going back through the tower.
      const noClip = t.ringRoof > 0 ? t.ringRoof + HULL_V + 1 : 0;
      t.overCeil = want > CRUISE_CEIL;
      t.cruise = Math.max(t.band, noClip, Math.min(CRUISE_CEIL, want));
    } else {
      t.overCeil = false;
      t.cruise = t.band;                 // the authored track, exactly as it shipped
    }
    if (snap || t.alt == null || t.cruise > t.alt) t.alt = t.cruise;
    armHits(t);                          // altitude is settled — arm what it can hit
  }
  /* AMBIENT TRAFFIC PICKS A CLEAR CIRCUIT (orchestrator, 2026-09-30: a plane
     flying into a tower during a normal drive was the drive's biggest
     garbage burst on the phone, and the city should not wreck itself while
     nobody is doing anything). A circuit whose ring crosses something tall at
     its level is moved: the same altitude band (the owner wanted the craft at
     their current heights, not raised), a ring shifted and resized until
     nothing on it can be struck. At the fleet build it is moved outright;
     later (streamed towers arrive) only while the craft is out of sight, past
     the fog, so nothing visibly jumps. A craft whose track is still armed in
     view keeps it: the collision itself stays what the owner asked for. */
  function avoidRing(t, salt, oneStep) {
    if (!t.hits || !t.hits.length) { t._avoidK = 0; return true; }
    const cx0 = t._cx0 != null ? t._cx0 : (t._cx0 = t.cx), cz0 = t._cz0 != null ? t._cz0 : (t._cz0 = t.cz), r0 = t._r0 != null ? t._r0 : (t._r0 = t.radius);
    if (oneStep) {
      const k = (t._avoidK | 0) + 1;
      if (k > 12) {
        t._avoidK = 0;
        t.cx = cx0; t.cz = cz0; t.radius = r0; refreshClear(t, false);
        return false;
      }
      t._avoidK = k;
      const a = (salt * 7.31 + k * 2.39996) % (Math.PI * 2), sh = 60 * k;
      t.cx = cx0 + Math.cos(a) * sh; t.cz = cz0 + Math.sin(a) * sh;
      t.radius = Math.max(60, r0 * (k % 2 ? 0.85 : 1.15));
      refreshClear(t, false);
      if (!t.hits.length) { t._avoidK = 0; return true; }
      return false;
    }
    for (let k = 1; k <= 12; k++) {
      const a = (salt * 7.31 + k * 2.39996) % (Math.PI * 2), sh = 60 * k;
      t.cx = cx0 + Math.cos(a) * sh; t.cz = cz0 + Math.sin(a) * sh;
      t.radius = Math.max(60, r0 * (k % 2 ? 0.85 : 1.15));
      refreshClear(t, false);
      if (!t.hits.length) { t._avoidK = 0; return true; }
    }
    t._avoidK = 0;
    t.cx = cx0; t.cz = cz0; t.radius = r0; refreshClear(t, false);
    return false;
  }
  function outOfSight(t) {
    const P = CBZ.player && CBZ.player.pos; if (!P || !t.grp) return true;
    const fe = ((CBZ.scene && CBZ.scene.fog && CBZ.scene.fog.far) || 760) + 100;
    const dx = t.grp.position.x - P.x, dz = t.grp.position.z - P.z;
    return dx * dx + dz * dz > fe * fe && Math.hypot(t.cx - P.x, t.cz - P.z) - t.radius > fe;
  }
  const CLIMB_DOWN = 4.5;           // m/s — a light single's honest rate of descent
  function easeClear(t, dt) {
    if (t.alt > t.cruise) t.alt = Math.max(t.cruise, t.alt - CLIMB_DOWN * dt);
  }

  /* CBZ.airTrafficAudit() — WHAT IS THE AMBIENT FLEET DOING TO THE CITY?

     Read the two headline numbers TOGETHER; each alone can be gamed.

       crashed  — cumulative building strikes since this fleet was built. In
                  the shipped COLLIDE world this is the FEATURE WORKING and it
                  is expected to climb off 0 as soon as a track that crosses a
                  tower is flown in view. It is not a ratchet in either
                  direction; it is proof the sky has consequences.
       clipping — RATCHET, must be 0. A craft that is being SIMULATED (inside
                  the ring cull, i.e. actually drawn) while its hull is inside
                  a building and it is still flying. Zero by construction: the
                  update loop kills such a craft on the same frame it draws it.
                  Culled craft are excluded on purpose — they are frozen, and
                  they die on the frame they resume.

     `armed`/`candidates` say how much of the fleet the detector is even
     watching, so a "fix" that silently stopped arming anything cannot hide
     behind clipping:0. `raised` is 0 whenever AIR_TRAFFIC_CLEARANCE is off,
     which is the one-line proof that the alternate mode is not secretly on. */
  CBZ.airTrafficAudit = function () {
    const out = {
      mode: COLLIDE() ? (CLEARANCE() ? "collide+clearance" : "collide")
                      : (CLEARANCE() ? "clearance" : "off"),
      clearance: CLEARANCE(), collide: COLLIDE(),
      craft: 0, planes: 0, helis: 0,
      crashed: crashes,          // cumulative strikes — the feature working
      clipping: 0,               // RATCHET: must be 0
      armed: 0, candidates: 0, overflow: false,
      raised: 0, overCeil: 0, minGap: null, maxAlt: 0,
      bands: { plane: PLANE_BANDS.slice(), heli: HELI_BANDS.slice() },
      roofClear: { plane: PLANE_CLEAR, heli: HELI_CLEAR }, ceiling: CRUISE_CEIL,
      colliders: (CBZ.colliders || []).length, list: [],
    };
    if (!fleet) return out;
    const P = CBZ.player;
    for (let i = 0; i < fleet.length; i++) {
      const t = fleet[i];
      if (!t || t.downed) continue;
      out.craft++;
      if (t.kind === "heli") out.helis++; else out.planes++;
      const nHits = (t.hits && t.hits.length) || 0;
      if (nHits) out.armed++;
      out.candidates += nHits;
      if (t.tallOverflow) out.overflow = true;
      // the craft's TRUE orbit position (the mesh transform is stale while a
      // craft is ring-culled, and reading it would report a ghost)
      const ang = t.phase + t.dir * (t.speed / t.radius) * clock;
      const x = t.cx + Math.cos(ang) * t.radius, z = t.cz + Math.sin(ang) * t.radius;
      const simmed = !P || ((x - P.pos.x) * (x - P.pos.x) + (z - P.pos.z) * (z - P.pos.z)) <= VIS_RING * VIS_RING;
      if (simmed && COLLIDE() && hullStrike(t, x, z)) out.clipping++;
      const roof = t.ringRoof || 0;
      const gap = (t.alt || 0) - HULL_V - roof;
      if (t.overCeil) out.overCeil++;
      if ((t.alt || 0) > t.band + 0.01) out.raised++;
      if (out.minGap == null || gap < out.minGap) out.minGap = +gap.toFixed(2);
      if ((t.alt || 0) > out.maxAlt) out.maxAlt = Math.round(t.alt || 0);
      out.list.push({ kind: t.kind, band: t.band, alt: Math.round(t.alt || 0),
                      roof: Math.round(roof), gap: +gap.toFixed(1),
                      r: Math.round(t.radius), armed: nHits });
    }
    return out;
  };

  // ---- studio hook: pure mesh builders for tools/studio.mjs expr shots ----
  CBZ.debugBuildAirTraffic = {
    plane: function (c) { return buildCraft("plane", "single", c != null ? c : GA_ACCENTS[0]); },
    turboprop: function (c) { return buildCraft("plane", "turboprop", c != null ? c : GA_ACCENTS[0]); },
    heli: function (c, v) { return buildCraft("heli", null, c != null ? c : HELI_BODIES[0], v || "civil"); },
  };

  function arenaRoot() {
    const a = CBZ.city && CBZ.city.arena;
    return a ? a.root : null;
  }

  // one in four fixed-wing is a regional turboprop; helis fly civil, news
  // and air-ambulance colours
  function kindOf(i) {
    const isHeli = h01(i, 80) < 0.3;
    return { isHeli: isHeli, type: isHeli ? "heli" : (h01(i, 83) < 0.25 ? "turboprop" : "single"), variant: isHeli ? ["civil", "news", "medical"][(h01(i, 84) * 3) | 0] : null };
  }
  // (each kind is cut once and copied: made where there is time for it, config.js CBZ.beforePlay)
  if (CBZ.beforePlay) for (let i = 0; i < N_TRAFFIC; i++) CBZ.beforePlay(function () {
    if (g.mode !== "city" || !arenaRoot() || CBZ.CONFIG.AIR_TRAFFIC_AMBIENT === false || !CBZ.airframes) return;
    const k = kindOf(i); CBZ.airframes.template(k.isHeli ? "heli-" + k.variant : k.type);
  });

  function buildFleet(root) {
    const arena = CBZ.city && CBZ.city.arena;
    const cx0 = arena && arena.center ? arena.center.x : 0;
    const cz0 = arena && arena.center ? arena.center.z : 0;
    const list = [];
    for (let i = 0; i < N_TRAFFIC; i++) {
      const { isHeli, type, variant } = kindOf(i);
      const acc = GA_ACCENTS[(h01(i, 81) * GA_ACCENTS.length) | 0];
      const bodyC = HELI_BODIES[(h01(i, 82) * HELI_BODIES.length) | 0];
      const grp = buildCraft(isHeli ? "heli" : "plane", type, isHeli ? bodyC : acc, variant);
      const dims = grp.userData.aircraftDims || {};
      const t = {
        grp,
        kind: isHeli ? "heli" : "plane",
        type: type,
        // collision half-span off the real airframe (a turboprop's wing is 13 m)
        halfSpan: isHeli ? 4.6 : Math.max(5.3, (dims.span || 10) / 2),
        afs: { gear: type === "single" ? 1 : 0, power: 0.75, running: true, lights: "on", landing: false },
        cx: cx0 + (h01(i, 71) * 2 - 1) * 180,
        cz: cz0 + (h01(i, 72) * 2 - 1) * 180,
        radius: (isHeli ? 70 : 95) + h01(i, 73) * 70,
        // `band` is the authored VFR level; `alt` is what the craft actually
        // flies, which is the band unless its own circuit crosses something
        // tall (see ROOF CLEARANCE). refreshClear() below fills cruise/alt.
        band: (isHeli ? HELI_BANDS : PLANE_BANDS)[i % 4],
        alt: (isHeli ? HELI_BANDS : PLANE_BANDS)[i % 4],
        cruise: (isHeli ? HELI_BANDS : PLANE_BANDS)[i % 4],
        ringRoof: 0,
        dir: h01(i, 76) < 0.5 ? 1 : -1,
        speed: (isHeli ? 18 : 27) + h01(i, 74) * (isHeli ? 8 : 16),
        phase: h01(i, 75) * Math.PI * 2,
        no: i,
      };
      // measure the circuit before the craft is ever drawn, so it is ARMED
      // (and, under the alternate clearance mode, already at its level) from
      // its very first frame. Reads only CBZ.colliders — a pure function of
      // the seeded world build — and draws no rng, so the fleet stays
      // byte-identical per seed.
      refreshClear(t, true);
      avoidRing(t, i + 1);
      root.add(grp);
      // SOMEBODY IS FLYING IT. The heliAudit census below has always reported
      // these craft as `crew: 1` on the argument that "a light single flown by
      // its owner IS a crewed aircraft" — which was true of the bookkeeping and
      // false of the world: the canopy was empty. One shared call
      // (playeraircraft.js AIR_PILOT_VISIBLE) seats the game's ordinary
      // character rig on the derived cockpit seat, so the claim and the
      // aeroplane now agree. Four craft, one body each, animated only while
      // the airframe is inside the visibility ring.
      if (CBZ.airEnsurePilot) {
        const like = {
          group: grp, airClass: isHeli ? "heli" : (type === "turboprop" ? "airliner" : "prop"),
          displayName: isHeli ? "Light Heli" : (type === "turboprop" ? "Turboprop" : "Light Single"), modelYawOffset: 0,
        };
        try {
          const rig = CBZ.airEnsurePilot(like);
          if (rig) { rig.group.visible = true; t.pilotRig = rig; }
        } catch (e) { /* a fleet must never fail to build over a passenger */ }
      }
      list.push(t);
    }
    return list;
  }

  function teardown() {
    if (!fleet) return;
    for (let i = 0; i < fleet.length; i++) {
      const grp = fleet[i].grp;
      if (grp.parent) grp.parent.remove(grp);
      grp.traverse(function (o) {
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
        const m = o.material;
        if (m && !m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
      });
    }
    fleet = null;
    fleetRoot = null;
  }
  CBZ.cityClearAirTraffic = teardown;
  CBZ.cityAirTrafficList = function () { return fleet ? fleet.slice() : []; };
  // CBZ.heliAudit() census provider (aircraft.js owns the audit; each fleet
  // pushes ONE of these). Ambient civil helis are deliberately reported as
  // crewed:1 — a light single flown by its owner IS a crewed aircraft, and
  // counting it as `uncrewed` would poison the number that must trend to 0.
  // Fixed-wing traffic is not a rotorcraft and is not reported here.
  CBZ.heliFleet = CBZ.heliFleet || [];
  CBZ.heliFleet.push(function () {
    if (!fleet) return null;
    const out = [];
    for (let i = 0; i < fleet.length; i++) {
      const t = fleet[i];
      if (!t || t.kind !== "heli" || !t.grp || !t.grp.parent) continue;
      const p = t.grp.position;
      const gy = CBZ.floorAt ? (+CBZ.floorAt(p.x, p.z) || 0) : 0;
      out.push({
        role: "traffic", x: p.x, y: p.y, z: p.z, agl: p.y - gy,
        speed: t.speed, orbitR: t.radius, crew: 1,
        roofTop: trafficRoofTop(p.x, p.z), downed: !!t.downed,
      });
    }
    return out;
  });

  // systems/lockon.js UNIVERSAL-acquisition seam (owner: "homing doesn't work
  // for small planes"): every ambient GA plane / light heli is a lockable
  // craft like any street car. Identity is the fleet record; the cached seek
  // getter goes null once the craft is ring-culled or the fleet tears down,
  // which breaks a live lock the same frame. cb(...) === false stops the walk
  // (candidate pool full). A homing hit now lands on a REAL damage model —
  // the AIRTRAFFIC_DAMAGE shoot-down arc below (cityAirTrafficSplash).
  function trafficLockSeek(t) {
    if (!t._lockSeek) {
      t._lockSeek = function () {
        return t.grp && t.grp.parent && t.grp.visible !== false
          ? { x: t.grp.position.x, y: t.grp.position.y, z: t.grp.position.z }
          : null;
      };
    }
    return t._lockSeek;
  }
  CBZ.cityAirTrafficEnumTargets = function (cb) {
    if (!fleet) return;
    for (let i = 0; i < fleet.length; i++) {
      const t = fleet[i];
      if (!t || !t.grp || !t.grp.parent || t.grp.visible === false) continue;
      const p = t.grp.position;
      if (cb(t, trafficLockSeek(t), p.x, p.y, p.z, t.kind === "heli" ? 2.6 : 3.2, "air-traffic") === false) return;
    }
  };

  // ============================================================
  //  SHOOT-DOWN (AIRTRAFFIC_DAMAGE): the lock seam above made these craft
  //  ACQUIRABLE, so a homing missile could ride all the way in and
  //  proximity-detonate — on a prop with no HP, for nothing. This closes
  //  that gap. Splash from the fpsmode detonation fan-out is the ONLY
  //  damage source (same call shape as cityAircraftSplash); ambient flight
  //  is untouched until a craft is actually wounded or downed. The fleet
  //  has no replenish cycle, so a destroyed craft simply leaves the sky one
  //  lighter until the next city rebuild re-seeds the full deterministic
  //  set. Death FX are runtime-only → Math.random is sanctioned here (the
  //  build path stays pure CBZ.hash01).
  // ============================================================
  const CRAFT_HP = { plane: 60, heli: 50 };    // light civilian airframes: one rocket kills
  function trafficHP(t) { return CRAFT_HP[t.kind] || 55; }

  CBZ.cityAirTrafficSplash = function (x, y, z, radius, dmg) {
    if (!fleet || (CBZ.CONFIG && CBZ.CONFIG.AIRTRAFFIC_DAMAGE === false)) return 0;
    let hit = 0;
    for (let i = 0; i < fleet.length; i++) {
      const t = fleet[i];
      // a ring-culled craft holds a STALE mesh position (the orbit math skips
      // it), so a blast can't meaningfully reach one — same visibility gate
      // the lock seam uses.
      if (!t || t.downed || !t.grp || !t.grp.parent || t.grp.visible === false) continue;
      const p = t.grp.position;
      // blast reaches the hull surface (island_airport grammar; hull radii
      // match the lock seam), and damage FALLS OFF with distance: a direct
      // hit wrecks the airframe, a near miss WOUNDS it into tier smoke.
      const hullD = Math.max(0, Math.hypot(p.x - x, p.y - y, p.z - z) - (t.kind === "heli" ? 2.6 : 3.2));
      if (hullD > radius) continue;
      let d = dmg * Math.max(0.3, 1 - hullD / radius);
      // NO SINGLE BLAST DOWNS A HELICOPTER (owner: "helicopters need two rpg
      // hits to come down"): rotorcraft cap any ONE explosive splash at 62%
      // of max hp — the first rocket wounds the bird into tier smoke (50hp
      // vs the 140 splash used to vaporise it), the second kills. Planes are
      // unchanged, and bullets (damageTraffic via the ray path) untouched.
      if (t.kind === "heli" && (!CBZ.CONFIG || CBZ.CONFIG.AIR_HELI_TWO_BLAST !== false)) d = Math.min(d, trafficHP(t) * 0.62);
      damageTraffic(t, d);
      hit++;
    }
    return hit;
  };

  function damageTraffic(t, dmg, quiet) {
    if (!t || t.downed || !(dmg > 0)) return;
    if (t.hp == null) t.hp = trafficHP(t);     // lazy — untouched craft carry no combat state
    t.hp -= dmg;
    // quiet = fpsmode already stamped the impact at the exact hull point (bullets);
    // skip this center spark so a sustained burst doesn't double every hit.
    if (!quiet && CBZ.bulletImpact) { try { CBZ.bulletImpact({ x: t.grp.position.x, y: t.grp.position.y, z: t.grp.position.z }, { x: 0, y: 1, z: 0 }, { kind: "spark", power: 1.1 }); } catch (e) {} }
    if (CBZ.airBreak && t.grp) CBZ.airBreak.hit(t.grp, { frac: dmg / trafficHP(t) });
    if (t.hp <= 0) downTraffic(t);
  }

  // ---- PLAIN-GUNFIRE HULL HIT (owner: "they also can't be shot") -------------
  // Like Air-1, the ambient fleet had a splash seam but no bullet ray-test, so
  // ordinary rounds passed through. Mirror the police-air / gunship ray-vs-sphere
  // idiom and route hits into the SAME damageTraffic pool → shared wounded-tier
  // smoke + shoot-down arc, idempotent behind `downed`. Flimsy civilian airframes
  // (hp 50/60) drop in a shorter burst than the police bird; a sniper takes one in
  // a couple. Ring-culled craft (520u+ away, stale mesh) are skipped, same gate as
  // the lock/splash seams. FX only → runtime Math.random elsewhere stays sanctioned.
  const TRAFFIC_BULLET_MULT = 0.28;   // w.damage × this per bullet (see POLICE_AIR_BULLET_MULT rationale)
  CBZ.cityAirTrafficRayTest = function (ox, oy, oz, dx, dy, dz, range) {
    if (!fleet || (CBZ.CONFIG && CBZ.CONFIG.AIRTRAFFIC_DAMAGE === false)) return null;
    let best = null, bestT = range, bestRec = null;
    for (let i = 0; i < fleet.length; i++) {
      const t = fleet[i];
      if (!t || t.downed || !t.grp || !t.grp.parent || t.grp.visible === false) continue;
      const p = t.grp.position;
      const rad = t.kind === "heli" ? 2.6 : 3.2;         // same hull radii the lock/splash seams use
      const cx = p.x - ox, cy = p.y - oy, cz = p.z - oz;
      const tt = cx * dx + cy * dy + cz * dz;            // projection of the hull onto the ray
      if (tt < 0 || tt >= bestT) continue;
      const ex = ox + dx * tt - p.x, ey = oy + dy * tt - p.y, ez = oz + dz * tt - p.z;
      if (ex * ex + ey * ey + ez * ez > rad * rad) continue;
      bestT = tt; bestRec = t; best = { x: ox + dx * tt, y: oy + dy * tt, z: oz + dz * tt, dist: tt };
    }
    if (!best) return null;
    best.rec = bestRec; best.hitBullet = trafficBullet;
    return best;
  };
  // per-bullet chip into the shared pool for the craft the ray struck (rec is
  // threaded from the hit record; quiet: fpsmode stamped the hull impact).
  function trafficBullet(dmg, fromX, fromZ, rec) {
    if (!rec || (CBZ.CONFIG && CBZ.CONFIG.AIRTRAFFIC_DAMAGE === false)) return;
    damageTraffic(rec, Math.max(1.5, (dmg || 0) * TRAFFIC_BULLET_MULT), true);
  }

  // somebody has flown into it: the part that was met is off (city/playeraircraft.js airMeet)
  CBZ.cityAirTrafficMeet = function (t, part) { downTraffic(t, { part: part, met: true }); };
  /* THE SAME AIRCRAFT IN EVERY GAME OF A ROOM (net/netseen.js). Where each is follows from the
     clock and nothing else, so the clock is all the host has to tell; and which came down. */
  CBZ.airTrafficNet = {
    onDown: null,
    clock: function (v) { if (v != null && isFinite(v)) { const d = v - clock; clock = Math.abs(d) > 1.5 ? +v : clock + d * 0.15; } return clock; },
    down: function (no, o) { for (const t of fleet || []) if (t.no === no) { downTraffic(t, { part: o.part, cause: o.cause, impact: o.at ? { x: +o.at[0], y: +o.at[1], z: +o.at[2] } : undefined, net: o }); return; } },
  };
  // opts.cause === "building" is the AIR_TRAFFIC_COLLIDE strike; everything
  // else (the default) is the gun/rocket path and is byte-identical to what it
  // always did. ONE die function, because "blow up like other plane" is a
  // statement about reuse, not about a new effect.
  function downTraffic(t, opts) {
    if (!t || t.downed) return;                // idempotent — one death per airframe
    opts = opts || {};
    const struck = opts.cause === "building";
    t.downed = true;
    t.hitWall = struck;
    // freeze the orbit tangent as the crash heading: the wreck flies ON where
    // it was pointed, it doesn't keep steering the circuit.
    const ang = t.phase + t.dir * (t.speed / t.radius) * clock;
    t.crashDir = { x: -Math.sin(ang) * t.dir, z: Math.cos(ang) * t.dir };
    t.crashHeading = Math.atan2(t.crashDir.x, t.crashDir.z);
    // a plane carries its speed into the dive (fallJet grammar); a heli mostly
    // drops where it was hit (fallHeli grammar). Both get the lurch-up beat.
    t.crashSpd = t.kind === "plane" ? t.speed + 6 : t.speed * 0.4;
    t.vy = t.kind === "plane" ? 1.2 : 2.2;
    t.rollRate = t.kind === "plane" ? (opts.part === "wingR" ? 1 : opts.part === "wingL" ? -1 : Math.random() < 0.5 ? -1 : 1) * (opts.part === "tail" ? 0.6 : 2.0 + Math.random() * 2) : 0;   // wing-loss death roll
    t.yawRate = t.kind === "heli" ? (Math.random() < 0.5 ? -1 : 1) * (3.5 + Math.random() * 3) : 0;     // tail-rotor-loss death spin
    t.rollDir = t.yawRate >= 0 ? 1 : -1;
    t.spinT = 0; t.fallT = 0; t.smokeCD = 0; t.jumpT = !struck && t.kind === "plane" && Math.random() < 0.75 ? 0.5 + Math.random() * 0.6 : 0;
    // what it rolls or spins for: a wing is off, or the tail (city/airbreak.js)
    if (!struck && CBZ.airBreak && t.grp) CBZ.airBreak.shed(t.grp, t.kind === "heli" ? "tail" : opts.part || (t.rollRate > 0 ? "wingR" : "wingL"), { x: t.crashDir.x * t.crashSpd, y: t.vy, z: t.crashDir.z * t.crashSpd });
    if (!struck && t.kind === "heli" && CBZ.heliShootDownBurst && t.grp) {
      try { CBZ.heliShootDownBurst(t.grp.position.x, t.grp.position.y, t.grp.position.z, { scale: 0.9 }); } catch (e) {}
    }
    if (struck) {
      // BLOW UP WHERE IT HIT. The impact grammar is the one fallTraffic
      // already uses when a wreck lands on a roof, fired at the WALL FACE
      // instead of at the ground under it — and byPlayer FALSE throughout,
      // because a plane the player never touched must put no heat on him.
      const q = opts.impact || t.grp.position;
      // what it hit, for city/aircraftimpact.js's building strike (which
      // claims the blast below): the collider, or a far building's record
      t._airHit = Object.assign({ x: q.x, y: q.y, z: q.z, building: true }, opts.hit || {});
      if (CBZ.cityExplosion) { try { CBZ.cityExplosion(q.x, q.z, { power: 1.6, radius: 8, byPlayer: false, y: q.y, kind: "aircraft" }); } catch (e) {} }
      if (CBZ.cityDamageBuilding) { try { CBZ.cityDamageBuilding(q.x, q.y, q.z, 1.8); } catch (e) {} }
      if (CBZ.cityShatter) { try { CBZ.cityShatter(q.x, q.z, 10); } catch (e) {} }
      if (CBZ.cityScorch) { try { CBZ.cityScorch(q.x, q.z, 3); } catch (e) {} }
      if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(q.x, q.y, q.z); } catch (e) {} }
      // you leave a wall, you do not fly on through it: the wreck drops down
      // the face instead of carrying its cruise speed into the building.
      t.crashSpd = t.kind === "plane" ? 8 : 4;
      t.vy = -1.0;
    }
    if (CBZ.sfx) CBZ.sfx("explosion");
    if (CBZ.shake) CBZ.shake(struck ? 0.35 : 0.3);
    const N = opts.net;                              // (it was brought down on another player's machine: it falls here as it falls there)
    if (N) { t.rollRate = +N.rr || 0; t.yawRate = +N.yr || 0; t.jumpT = +N.jt || 0; t.rollDir = t.yawRate >= 0 ? 1 : -1; return; }
    if (CBZ.airTrafficNet.onDown) CBZ.airTrafficNet.onDown(t.no, { part: opts.part, cause: opts.cause, at: opts.impact ? [opts.impact.x, opts.impact.y, opts.impact.z] : undefined, rr: t.rollRate, yr: t.yawRate, jt: t.jumpT });
    if (CBZ.cityFlavor) CBZ.cityFlavor(
      struck
        ? (t.kind === "heli" ? "A civilian helicopter has flown into a building!"
                             : "A civilian plane has flown into a building!")
        : (t.kind === "heli" ? "You shot down a civilian helicopter!"
                             : "You shot down a civilian plane!"),
      "#ff8b6b");
    // occupants die with the airframe — route through the KILL BUS so the
    // corner feed attributes it ("You killed <citizen> · plane crash"; the
    // bus generates the citizen name for a null victim). GA planes sometimes
    // carry a passenger, so a second line can follow the pilot's.
    // A BUILDING STRIKE HAS NO KILLER: `by` is null, so killfeed.js logs the
    // (still generated) victim name with no attribution — nobody did this, and
    // the player must not be credited with a death he had no part in.
    if (CBZ.cityKillFeed) {
      const n = t.jumpT > 0 ? 0 : t.kind === "plane" && Math.random() < 0.4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        try { CBZ.cityKillFeed(struck ? null : "You", null, t.kind === "heli" ? "helicopter crash" : "plane crash"); } catch (e) {}
      }
    }
  }

  // local collider-top scan (aircraft.js roofTopAt, per the builders-stay-
  // self-contained convention): a falling craft detonates ON the roof it
  // lands on, never the street six storeys below it.
  // Through the collider broadphase (the 8 m cell under the wreck holds every
  // box whose footprint + 1 m pad covers it — the same set the old walk of all
  // ~142k colliders found, every frame of every fall).
  const roofCols = [];
  function trafficRoofTop(x, z) {
    let topY = 0;
    const cols = CBZ.queryCollidersNear(x, z, 0, roofCols);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.y1 == null || c.y1 <= topY || c.y1 > 310) continue;
      if (x < c.minX - 1 || x > c.maxX + 1 || z < c.minZ - 1 || z > c.maxZ + 1) continue;
      topY = c.y1;
    }
    return topY;
  }

  // ballistic wreck ride-down — one function, both silhouettes (the plane
  // flies fallJet's carried-momentum roll, the heli fallHeli's flat spin).
  // Returns true once the wreck has impacted (caller removes the craft).
  const _fa = { x: 0, y: 0, z: 0 }, _fb = { x: 0, y: 0, z: 0 };
  // the pilot of a light aeroplane gets out if there is height for it, and hangs under a parachute (city/airwound.js)
  function pilotOut(t) {
    const W = CBZ.airWound, q = t.grp.position, up = q.y - (CBZ.floorAt ? +CBZ.floorAt(q.x, q.z) || 0 : 0); t.jumpT = 0; if (!W || !W.jump || !CBZ.cityPostNpc || up < 45) return; let p = null;
    try { p = CBZ.cityPostNpc(q.x, q.z, { src: "air:pilot", job: "Pilot" }); } catch (e) { p = null; } if (!p) return; const s = t.rollRate > 0 ? -1 : 1, d = t.crashDir;
    if (p.pos) p.pos.y = q.y; if (W.jump(p, q.x + d.z * s * 2.2, q.y + 0.4, q.z - d.x * s * 2.2, d.x * t.crashSpd + d.z * s * 5, Math.max(-6, t.vy), d.z * t.crashSpd - d.x * s * 5)) { if (t.pilotRig && t.pilotRig.group) t.pilotRig.group.visible = false; }
  }
  function fallTraffic(t, dt) {
    t.fallT = (t.fallT || 0) + dt; if (t.jumpT > 0 && (t.jumpT -= dt) <= 0) pilotOut(t);
    t.vy = Math.max(-28, t.vy - (t.kind === "heli" ? 13.5 : 17) * dt); // gravity + autorotation drag for helis
    const p = t.grp.position;
    _fa.x = p.x; _fa.y = p.y; _fa.z = p.z;
    if (t.kind === "plane") {
      t.crashSpd = Math.max(14, t.crashSpd - 22 * dt);      // momentum bleeds off
      p.x += t.crashDir.x * t.crashSpd * dt;
      p.z += t.crashDir.z * t.crashSpd * dt;
      t.grp.rotation.y = t.crashHeading;
      t.grp.rotation.x += dt * 0.5;                         // nose falls through the horizon
      t.grp.rotation.z += t.rollRate * dt;                  // death roll
    } else {
      t.crashSpd *= Math.exp(-0.24 * dt);
      const spiral = 2.0 * Math.min(1, t.fallT);
      p.x += (t.crashDir.x * t.crashSpd + Math.cos(t.grp.rotation.y) * spiral) * dt;
      p.z += (t.crashDir.z * t.crashSpd + Math.sin(t.grp.rotation.y) * spiral) * dt;
      t.grp.rotation.y += t.yawRate * (1 + Math.min(0.5, t.fallT * 0.2)) * dt;
      const targetPitch = Math.min(0.72, 0.20 + t.fallT * 0.25) + Math.sin(t.fallT * 5.8) * 0.15;
      t.grp.rotation.x += (targetPitch - t.grp.rotation.x) * Math.min(1, dt * 4.5);
      const targetBank = (t.rollDir || 1) * (0.38 + Math.min(0.50, t.fallT * 0.22)) + Math.sin(t.fallT * 7.2) * 0.20;
      t.grp.rotation.z += (targetBank - t.grp.rotation.z) * Math.min(1, dt * 4.0);
    }
    p.y += t.vy * dt;
    if (CBZ.airFire && CBZ.airFire.ahead && !t.hitWall) CBZ.airFire.ahead(t, p, t.crashDir.x * t.crashSpd, t.vy, t.crashDir.z * t.crashSpd, hullSpan(t) * 2, 2, dt);
    // A FALLING WRECK HITS WHAT IS IN ITS WAY. The ride-down used to test only
    // the roof under it, so a craft shot down beside a tower fell straight
    // through the tower's side. The step is swept against every building
    // (city/airspace.js: near colliders and far records) and a wreck that
    // meets a wall ends there, in the shared aircraft impact. (A craft that
    // already struck a wall is sliding down that face: not re-tested.)
    if (COLLIDE() && !t.hitWall && CBZ.airspace && CBZ.airspace.sweepAirframe) {
      _fb.x = p.x; _fb.y = p.y; _fb.z = p.z;
      let h = null;
      try { h = CBZ.airspace.sweepAirframe(_fa, _fb, { span: hullSpan(t) * 2, fuselage: 2 }); } catch (e) { h = null; }
      if (h) {
        p.set(h.x, h.y, h.z);
        t._airHit = { x: h.x, y: h.y, z: h.z, nx: h.nx, nz: h.nz, rec: h.rec, collider: h.collider, lot: h.lot, building: true };
        if (CBZ.cityExplosion) { try { CBZ.cityExplosion(h.x, h.z, { power: 1.5, radius: 7, byPlayer: false, y: h.y, kind: "aircraft" }); } catch (e) {} }
        if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(h.x, h.y, h.z); } catch (e) {} }
        if (CBZ.shake) CBZ.shake(0.5);
        crashes++;
        // (its pieces come down the wall: it was gone in the fireball)
        if (CBZ.airBreak && t.grp && !CBZ.airBreak.owns(t.grp)) { try { CBZ.airBreak.crash(t.grp, { x: h.x, y: h.y, z: h.z, vx: t.crashDir.x * t.crashSpd * 0.2, vy: t.vy, vz: t.crashDir.z * t.crashSpd * 0.2 }); } catch (e) {} }
        return true;
      }
    }
    if (t.kind === "plane" && CBZ.airWound && CBZ.airWound.trail) { try { CBZ.airWound.trail(t.wd || (t.wd = {}), p.x, p.y + 0.3, p.z, 0.7, dt); } catch (e) {} }
    // engine dead — everything windmills, the lights stay on
    t.afs.power = 0.12; t.afs.rotor = 0.45;
    CBZ.airframes.animate(t.grp, t.afs, dt);
    t.smokeCD -= dt;
    if (t.smokeCD <= 0) {
      t.smokeCD = 0.055;
      if (t.kind === "plane" && CBZ.airWound && CBZ.airWound.trail) t.smokeCD = 0; else if (t.kind === "heli" && CBZ.heliFallTrail) {
        try {
          CBZ.heliFallTrail(p.x, p.y, p.z, t.crashDir.x * t.crashSpd, t.vy, t.crashDir.z * t.crashSpd, { scale: 0.9 });
        } catch (e) {}
      } else if (CBZ.cityCrashSmoke) {
        try { CBZ.cityCrashSmoke(p.x, p.y, p.z); } catch (e) {}
      }
    }
    const groundRaw = CBZ.floorAt ? +CBZ.floorAt(p.x, p.z) : 0;
    const ground = isFinite(groundRaw) ? groundRaw : 0;
    // YOU CANNOT LAND ON A ROOF YOU ARE ALREADY BELOW. trafficRoofTop answers
    // "tallest collider top here" with no reference to the wreck's own height,
    // so a craft falling PAST a tower — or one that just flew into its 40th
    // storey — used to "impact" on that tower's ROOF, detonating dozens of
    // metres above itself. Discarding a roof the wreck is under can only ever
    // let it fall FURTHER; it can never carry one through a surface it was
    // above, because in that case p.y is greater and the clamp does nothing.
    let roof = trafficRoofTop(p.x, p.z);
    if (roof > p.y) roof = 0;
    const surf = Math.max(ground, roof);
    if (p.y > surf + 1.2) return false;
    // CONTAINED crash fireball (aircraft.js wreckImpact grammar at light-
    // airframe scale) + a scorch where it couples to true ground — never the
    // block-leveling airstrike blast.
    const onRoof = surf > ground + 0.5;
    if (CBZ.cityExplosion) {
      try {
        CBZ.cityExplosion(p.x, p.z, {
          power: onRoof ? 2.0 : 1.75, radius: onRoof ? 9.5 : 8.2, byPlayer: false,
          y: surf + 1.0, kind: "aircraft", charge: 12,
        });
      } catch (e) {}
    }
    if (onRoof && CBZ.cityDamageBuilding) { try { CBZ.cityDamageBuilding(p.x, surf + 1.0, p.z, 1.6); } catch (e) {} }
    if (CBZ.cityShatter) { try { CBZ.cityShatter(p.x, p.z, onRoof ? 11 : 9); } catch (e) {} }
    if (!onRoof && CBZ.cityScorch) { try { CBZ.cityScorch(p.x, p.z, 4.5); } catch (e) {} }
    if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(p.x, surf + 1.0, p.z); } catch (e) {} }
    if (t.kind === "heli" && CBZ.spawnHeliWreck && t.grp) {
      const adopted = CBZ.spawnHeliWreck(t.grp, p.x, surf, p.z, { heading: t.grp.rotation.y });
      if (adopted) t.grp = null;   // ownership handed to persistent wreck LRU; removeTraffic skips dispose
    }
    // (if no blast has claimed it as a crash already: city/aircraftimpact.js)
    else if (t.kind === "plane" && CBZ.airBreak && t.grp && !CBZ.airBreak.owns(t.grp)) { try { CBZ.airBreak.crash(t.grp, { x: p.x, y: surf + 0.6, z: p.z, vx: t.crashDir.x * t.crashSpd, vy: t.vy, vz: t.crashDir.z * t.crashSpd }); } catch (e) {} }
    if (CBZ.shake) CBZ.shake(0.55);
    return true;
  }

  // single-craft teardown (same dispose rules as teardown()); the parent
  // removal also nulls the cached lock seek, breaking any live lock.
  function removeTraffic(t) {
    const gi = fleet ? fleet.indexOf(t) : -1;
    if (gi >= 0) fleet.splice(gi, 1);
    if (!t.grp) return;
    if (t.grp.parent) t.grp.parent.remove(t.grp);
    t.grp.traverse(function (o) {
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
      const m = o.material;
      if (m && !m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
    });
  }

  CBZ.onUpdate(42.7, function (dt) {
    if (g.mode !== "city" || (CBZ.CONFIG && CBZ.CONFIG.AIR_TRAFFIC_AMBIENT === false)) {
      if (fleet) teardown();
      return;
    }
    const root = arenaRoot();                       // (a guest has them too: the same craft on the same circuits, by the host's clock, CBZ.airTrafficNet)
    if (!root) { if (fleet) teardown(); return; }
    if (fleet && fleetRoot !== root) teardown();     // city rebuilt → fresh fleet
    if (!fleet) { fleet = buildFleet(root); fleetRoot = root; clearNext = 0; clearWho = 0; crashes = 0; }
    clock += Math.min(dt, 0.05);
    // ROUND-ROBIN CIRCUIT RE-MEASURE: one craft every CLEAR_REFRESH seconds, so
    // a tower demolished (demolition.js) or raised (construction.js) under an
    // existing track re-arms (or disarms) that craft within one fleet-length of
    // refreshes, for the cost of a single collider walk. The whole fleet is
    // never scanned in one frame after the build. This is the SLOW half of the
    // detector — the fast half is the per-frame armed-list test in the loop
    // below, which is exactly why this can afford to be slow.
    if (fleet.length && clock >= clearNext) {
      const tt = fleet[clearWho % fleet.length];
      if (tt && tt._avoidK > 0) {
        if (outOfSight(tt)) avoidRing(tt, clearWho + 1, true);
        else tt._avoidK = 0;
        if (!(tt._avoidK > 0)) { clearNext = clock + (outOfSight(tt) ? 8.0 : CLEAR_REFRESH); clearWho++; }
      } else {
        refreshClear(tt, false);
        const oos = tt ? outOfSight(tt) : false;
        if (tt && tt.hits && tt.hits.length && oos) {
          avoidRing(tt, clearWho + 1, true);
          if (!(tt._avoidK > 0)) { clearNext = clock + 8.0; clearWho++; }
        } else {
          clearNext = clock + (oos ? 8.0 : CLEAR_REFRESH);
          clearWho++;
        }
      }
    }
    const P = CBZ.player;
    for (let i = 0; i < fleet.length; i++) {
      const t = fleet[i];
      // a downed craft is a ballistic wreck: no orbit math, and NO ring cull —
      // the fall must finish (and detonate) even if the player drives away.
      if (t.downed) {
        t.grp.visible = true;
        if (fallTraffic(t, dt)) { removeTraffic(t); i--; }
        continue;
      }
      const ang = t.phase + t.dir * (t.speed / t.radius) * clock;
      const x = t.cx + Math.cos(ang) * t.radius;
      const z = t.cz + Math.sin(ang) * t.radius;
      // altitude converges BEFORE the cull, so a craft that spends a lap out
      // of sight still arrives back holding the right level (and a required
      // CLIMB was already taken outright by refreshClear — only the descent
      // is flown at rate).
      easeClear(t, dt);
      // ring cull: traffic past the eye's fog neither draws nor animates
      if (P) {
        const SG = CBZ.sight ? CBZ.sight() : null;
        const dx = x - (SG ? SG.x : P.pos.x), dz = z - (SG ? SG.z : P.pos.z);
        if (dx * dx + dz * dz > drawRing2()) { t.grp.visible = false; t._px = null; continue; }
      }
      t.grp.visible = true;
      t.grp.position.set(x, t.alt, z);
      // ---- THE BUILDING IS REAL (AIR_TRAFFIC_COLLIDE) ---------------------
      // Tested AFTER the ring cull on purpose: a craft that is frozen and
      // undrawn should not detonate on the far side of the map, spend its FX
      // budget and empty the sky before the player has ever seen the fleet. It
      // resumes, and it dies on the frame it is drawn inside the tower — which
      // is also what makes this something you WATCH happen.
      if (COLLIDE() && t.hits && t.hits.length) {
        const s = hullSpan(t), lo = t.alt - HULL_V, hi = t.alt + HULL_V;
        // tiny armed-list test first; the O(colliders) live confirm runs only
        // on the one frame it says yes.
        if (hullStrike(t, x, z)) {
          const c = strikeConfirm(x, z, s, lo, hi);
          if (c) {
            // closest point of the box to the craft IS the wall face it struck
            const qx = Math.max(c.minX, Math.min(c.maxX, x));
            const qz = Math.max(c.minZ, Math.min(c.maxZ, z));
            const qy = Math.max(c.y0 == null ? 0 : c.y0, Math.min(c.y1, t.alt));
            crashes++;
            downTraffic(t, { cause: "building", impact: { x: qx, y: qy, z: qz }, hit: { collider: c } });
            continue;                    // the wreck arc owns it from here
          }
          t.hits.length = 0;             // stale candidate (demolished) — disarm until the next scan
        }
      }
      // THE FAR CITY. The armed list is the colliders built round the camera;
      // a tower that exists only as a far draw is a RECORD (city/airspace.js),
      // swept along this frame's step of the circuit. Above every roof under
      // it (the clearance rule's whole point) this is two Map lookups.
      if (COLLIDE() && CBZ.airspace && CBZ.airspace.sweepAirframe && t._px != null) {
        _fa.x = t._px; _fa.y = t._py; _fa.z = t._pz; _fb.x = x; _fb.y = t.alt; _fb.z = z;
        let h = null;
        try { h = CBZ.airspace.sweepAirframe(_fa, _fb, { span: hullSpan(t) * 2, fuselage: 2 }, { colliders: false }); } catch (e) { h = null; }
        if (h) {
          crashes++;
          t._px = null;
          downTraffic(t, { cause: "building", impact: { x: h.x, y: h.y, z: h.z }, hit: { rec: h.rec, lot: h.lot, nx: h.nx, nz: h.nz } });
          continue;
        }
      }
      t._px = x; t._py = t.alt; t._pz = z;
      // heading = the orbit tangent; bank = the constant-radius turn angle
      // (tan(bank) = v^2 / (R*g)), signed to lean INTO the turn (matches the
      // player model's roll→turn sign convention). THIS FILE'S OWN FORMULA is
      // now the shared one — CBZ.heliOrbitBank (city/aircraft.js) is exactly
      // this expression, and the police chopper and the military gunship fly
      // their orbits on it too instead of a decorative sin() wobble. Local
      // fallback kept so this module never depends on load order.
      const vx = -Math.sin(ang) * t.dir, vz = Math.cos(ang) * t.dir;
      const heading = Math.atan2(vx, vz);
      const bank = -t.dir * (CBZ.heliOrbitBank ? CBZ.heliOrbitBank(t.speed, t.radius)
                                               : Math.atan((t.speed * t.speed) / (t.radius * 9.8))) * 0.85;
      t.grp.rotation.set(0, heading, Math.max(-0.5, Math.min(0.5, bank)));
      // surfaces hold the bank (a little aileron into the turn, rudder
      // coordinating), engines at cruise, strobes and beacon flashing
      t.afs.ail = -t.dir * 0.12; t.afs.rud = -t.dir * 0.08;
      CBZ.airframes.animate(t.grp, t.afs, dt);
      // damage-tier smoke: a wounded engine streams smoke while the craft
      // still flies its circuit — a glancing blast visibly COUNTS.
      if (t.hp != null && t.hp <= trafficHP(t) * 0.5) {
        t.hurtSmokeCD = (t.hurtSmokeCD || 0) - dt;
        if (t.hurtSmokeCD <= 0) {
          t.hurtSmokeCD = 0.4 + Math.random() * 0.35;
          if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(x + (Math.random() - 0.5), t.alt - 0.2, z + (Math.random() - 0.5)); } catch (e) {} }
        }
      }
    }
  });
})();
