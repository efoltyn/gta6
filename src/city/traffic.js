/* ============================================================
   city/traffic.js — the ROAD SYSTEM brain: traffic-light cycle +
   traffic-law enforcement, plus the living-city layer on top of the
   ambient car AI that vehicles.js drives (order 37).

   Lights: all intersections share one phase clock (readable: every
   light flips green/red together by axis). Driving through a red, or
   recklessly mowing the sidewalk, earns a little heat if it's seen —
   the gateway crime that can start a chase from nothing.

   THE LIVING-CITY LAYER (new):
     • DENSITY that scales with city area + UPKEEP that respawns culled
       cars far from you so streets never go dead (GTA "population pool").
     • DRIVER PERSONALITIES — cautious / normal / aggressive / reckless —
       tagged onto ambient cars and read here for road behaviour.
     • HONKING + ROAD RAGE — a car stuck behind a dawdler on a green leans
       on the horn; an aggressive driver who's been blocked too long
       SNAPS and rams (hands the target to vehicles.js's road-rage code).
     • QUEUES THAT DISSOLVE — every driver (even a cautious one, just
       later) eventually pulls around a dead obstacle — a wreck, an
       abandoned car, YOUR parked car — but only when the oncoming lane
       is actually clear. WHY: a queue at a red reads as law; a queue
       that flows around your dumped getaway car reads as a LIVING city,
       and blocking a street with it stays a stunt, not a softlock.
     • EMERGENCY RESPONSE — an AMBULANCE rolls to fresh bodies and a FIRE
       TRUCK screams to burning cars, sirens + flashing bars, then leaves.

   We never rewrite vehicles.js's per-car movement (order 37). We tag
   fields it already understands (driver.aggr, reckless, baseV,
   roadRageTarget/roadRageT) and own our own emergency meshes.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const FOOT_PUSH_O = { posture: "stand", cars: false, clearRadius: 0.38 };
  const g = CBZ.game;
  const THREE = window.THREE;

  const CYCLE = 14;          // seconds for a full N–S / E–W cycle
  // clock in SECONDS (CBZ.now is performance.now() in ms) so the signal
  // actually dwells green/red for real seconds instead of flickering.
  function clock() { return ((CBZ.now || 0) / 1000) % CYCLE; }
  // segment boundaries within the cycle
  function phase() {
    const t = clock();
    if (t < 5) return { ns: "green", ew: "red" };
    if (t < 6.5) return { ns: "yellow", ew: "red" };
    if (t < 7) return { ns: "red", ew: "red" };
    if (t < 12) return { ns: "red", ew: "green" };
    if (t < 13.5) return { ns: "red", ew: "yellow" };
    return { ns: "red", ew: "red" };
  }
  CBZ.cityPhase = phase;
  // is travel along this axis facing a red? (vertical road = N–S travel)
  // how long this axis still has green (0: it has not)
  CBZ.cityGreenLeft = function (vertical) { const t = clock(); return vertical ? Math.max(0, 5 - t) : t >= 7 ? Math.max(0, 12 - t) : 0; };
  CBZ.cityIsRed = function (vertical) { const p = phase(); return (vertical ? p.ns : p.ew) !== "green"; };

  function lampSet(lamp, on, color) {
    if (!lamp) return;
    // instanced bulb (props.js SIGNAL_INSTANCED): one pooled instanceColor
    // write instead of three material mutations — only on a real state change.
    if (lamp.sigPool) {
      if (lamp.lit !== !!on && CBZ.citySignalSet) CBZ.citySignalSet(lamp, on, color);
      return;
    }
    if (!lamp.material) return;
    lamp.lit = !!on;   // shared lit-state read (props.js glow/light-pool sync)
    lamp.material.emissiveIntensity = on ? 1.0 : 0.04;
    lamp.material.color.setHex(on ? color : 0x20242a);
    if (lamp.material.emissive) lamp.material.emissive.setHex(color);
  }
  // light a whole signal AXIS to one state. `axis` is either an ARRAY of heads
  // (one per real approach — the current props.js, multiple faces per axis) or
  // a single {red,yel,grn} head (legacy single-head path). Either way the three
  // lamps of every head on that axis show the same colour, so the cross street
  // reads RED while the main runs GREEN exactly like a real 4-way.
  function axisSet(axis, state) {
    if (!axis) return;
    const heads = Array.isArray(axis) ? axis : [axis];
    for (let h = 0; h < heads.length; h++) {
      const head = heads[h];
      if (!head) continue;
      lampSet(head.red, state === "red", 0xff3b3b);
      lampSet(head.yel, state === "yellow", 0xffcf3b);
      lampSet(head.grn, state === "green", 0x39ff66);
    }
  }

  let lightT = 0, ticketCD = 0, prevInside = false;

  CBZ.onThird(36, function (dt) {
    // Gang City's grid, or an island town's signalled crossings
    // (world/island_town.js: the same phase clock, the same law)
    if (!(CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city")) return;
    const A = g.mode === "city" ? CBZ.city.arena : (CBZ.econArena ? CBZ.econArena() : null);
    if (!A || !A.intersections) return;

    // drive the lamp colours (throttled — the colour only changes a few times
    // per cycle, but cheap enough to refresh a couple of times a second)
    lightT -= dt;
    if (lightT <= 0) {
      lightT = 0.25;
      const p = phase();
      for (const it of A.intersections) {
        const L = it.light; if (!L) continue;
        // each axis (an array of approach heads, or a single legacy head) shows
        // its own state — the cross street is red while the main runs green,
        // exactly like a real 4-way signal. ns governs N–S travel, ew E–W.
        axisSet(L.ns || L, p.ns);
        axisSet(L.ew, p.ew);
      }
    }

    // ---- red-light / reckless-driving enforcement ----
    if (ticketCD > 0) ticketCD -= dt;
    const P = CBZ.player;
    if (!P.driving || !P._vehicle) { prevInside = false; return; }
    const v = P._vehicle;
    const it = A.nearestIntersection(P.pos.x, P.pos.z);
    // highways / arterials (the new mini-city + island network) have no city-grid
    // intersection, so this can be null while you drive a causeway — you're never
    // "inside" one out there (avoids a null deref + a phantom red-light ticket).
    // (the junction's own box: its two streets' half widths, world.js it.hx / it.hz)
    const inside = it != null && Math.abs(P.pos.x - it.x) < (it.hx || A.ROAD / 2) + 1.5 && Math.abs(P.pos.z - it.z) < (it.hz || A.ROAD / 2) + 1.5;
    // count it once, on entry, while moving with a red against your heading
    if (inside && !prevInside && Math.hypot(v.vx || 0, v.vz || 0) > 6) {
      const vertical = Math.abs(v.vz || 0) > Math.abs(v.vx || 0);
      if (!it.noSignal && CBZ.cityIsRed(vertical) && ticketCD <= 0) {
        ticketCD = 4;
        // only a problem if a cop is around to see it (unseen = no narration —
        // the red light you blew through tells its own story)
        const seen = anyCopNear(P.pos.x, P.pos.z, 34);
        if (seen) { CBZ.cityCrime && CBZ.cityCrime(22, { type: "red-light" }); CBZ.city && CBZ.city.note("A cop saw you run the light.", 2); }
      }
    }
    prevInside = inside;
  });

  function anyCopNear(x, z, r) {
    const r2 = r * r;
    for (const c of CBZ.cityCops) { if (c.dead) continue; const dx = c.pos.x - x, dz = c.pos.z - z; if (dx * dx + dz * dz < r2) return true; }
    return false;
  }

  /* ============================================================
     LIVING-CITY LAYER  (everything below only runs in city mode and
     never touches the light cycle / enforcement above)
  ============================================================ */
  if (!THREE) return;

  const TR = () => (CBZ.CITY && CBZ.CITY.traf) || {};
  // multi-lane geometry: lane index → signed lateral offset from the centreline.
  // dir is ±1, idx in [0..lanesPerDir-1]. ROAD-AWARE via CBZ.roadLaneCenter(r,..)
  // so lane targets honour a road's real 3+3 + median cross-section; guard-called
  // fallback keeps the old global-2-lane math. laneWidth() stays global — it's a
  // proximity threshold for "car ahead in my lane" gates, not a lane target.
  const lanesPerDir = (r) => (CBZ.roadLanesPerDir ? CBZ.roadLanesPerDir(r) : Math.max(1, (TR().lanesPerDir != null ? TR().lanesPerDir : 2) | 0));
  const laneWidth = () => (TR().laneW != null ? TR().laneW : 3.6);
  const laneOffset = (r, dir, idx) => CBZ.roadLaneCenter(r, dir, idx);   // config.js: keep right on every axis
  // a record of another vehicle world stacked on these coordinates is not
  // traffic here (Gang City's fleet while you are on the islands, and back)
  const here = (c) => (c._world || "city") === g.mode && !(CBZ.islandTownForeign && CBZ.islandTownForeign(c));
  // the street world the pool runs on: Gang City's arena, or the island in
  // force as a town (world/island_town.js)
  function streetArena() {
    if (g.mode === "city") return (CBZ.city && CBZ.city.arena) || null;
    return CBZ.econArena ? CBZ.econArena() : null;
  }

  // ---- driver personalities ---------------------------------------------
  // A car's aggression stat already lives on c.driver.aggr (0..1) and c.reckless.
  // We bucket it into a readable archetype the moment we first see a car, then
  // use that for honking patience, horn-happiness and road-rage temper. The
  // buckets line up with GTA's vehicleaihandling tiers: timid → menace.
  // ragePatience = seconds blocked before pulling around the obstacle — EVERY
  // tier goes eventually (so queues dissolve and the city never gridlocks);
  // the temperament only sets HOW SOON and HOW ANGRILY.
  const ARCH = {
    cautious:   { honkPatience: 3.2, horny: 0.10, ragePatience: 4.8, cruiseMul: 0.86 },
    normal:     { honkPatience: 1.9, horny: 0.34, ragePatience: 2.6, cruiseMul: 1.0 },
    aggressive: { honkPatience: 0.9, horny: 0.72, ragePatience: 1.6, cruiseMul: 1.12 },
    reckless:   { honkPatience: 0.5, horny: 0.92, ragePatience: 0.9, cruiseMul: 1.2 },
  };
  function classify(c) {
    const a = c.driver ? (c.driver.aggr || 0) : 0;
    if (c.reckless || a >= 0.78) return "reckless";
    if (a >= 0.52) return "aggressive";
    if (a <= 0.22) return "cautious";
    return "normal";
  }
  function tagDriver(c) {
    if (c.trafArch) return;
    c.trafArch = classify(c);
    c.honkCD = 0.5 + Math.random() * 2;
    c.blockedT = 0;            // how long we've been stuck behind a dawdler
  }

  // ---- honk: a real two-note horn (distance-attenuated). The floating "HONK!"
  //      WORD over the car broke the fourth wall and was removed — a horn is a
  //      SOUND, not a label. The pool/liveHonks below stay (now always empty) so
  //      the reset/teardown paths keep working without edits elsewhere. ---------
  const honkPool = [];
  const liveHonks = [];
  function honkAt(c) {
    if (c.honkCD > 0) return;
    const arch = ARCH[c.trafArch] || ARCH.normal;
    c.honkCD = arch.honkPatience + 0.4 + Math.random() * 0.8;
    // only spend a sound if you're near enough to hear it
    const cam = CBZ.camera.position;
    const dd = (c.pos.x - cam.x) * (c.pos.x - cam.x) + (c.pos.z - cam.z) * (c.pos.z - cam.z);
    if (dd > 60 * 60) return;
    if (CBZ.road && CBZ.road.horn) CBZ.road.horn(c);          // (and whoever stands before it hears it)
    if (dd < 34 * 34 && CBZ.sfx && Math.random() < 0.6) CBZ.sfx("horn", { dist: Math.sqrt(dd) });   // a real two-note horn, distance-attenuated
  }
  function updateHonks(dt) {
    for (let i = liveHonks.length - 1; i >= 0; i--) {
      const h = liveHonks[i];
      h.t += dt;
      h.s.position.y = 2.9 + h.t * 1.4;
      if (h.s.material) h.s.material.opacity = Math.max(0, 1 - h.t / h.life);
      if (h.t >= h.life) {
        h.s.visible = false;
        if (h.s.parent) h.s.parent.remove(h.s);
        honkPool.push(h.s);
        liveHonks.splice(i, 1);
      }
    }
  }

  /* WHAT IS IN MY LANE. Both of these used to match on `o.road === c.road`,
     the ROAD RECORD a car was spawned or turned onto. The things a queue most
     needs to see never carry the right one: the car you dumped (its record is
     whatever road it was on when you stole it, blocks ago), a burnt-out husk
     (`dead`, so filtered out entirely), a spun-out wreck that slid across the
     box. vehicles.js's IDM brakes for them because it tests GEOMETRY, so the
     queue stopped behind them forever while this layer, which is the one that
     pulls around, could not see them and never built any patience. Both tests
     are geometry now: a body in the lane, whoever it is. */
  function inLaneFrame(c, o) {
    if (o === c || (o.dead && !o._husk) || o._heldBy) return false;
    return true;
  }
  // is `c` stuck right behind something physically in its lane? Counts
  // same-direction dawdlers, a head-on blocker, parked/dumped cars and husks.
  // `gap` is the BUMPER gap. It used to be centre-to-centre, tested `< 5`, and
  // vehicles.js's IDM parks a queue at a 2 m bumper gap, which is ~6.4 m
  // centre-to-centre for two saloons: no car was ever "stuck", so none of the
  // honking, patience or pulling-around below ever ran on a stopped queue.
  function halfLen(o) { const d = o._visualDims || o.dims; return ((d && d.length) || 4.4) * 0.5; }
  const _blk = { car: null, gap: 0 };
  function blockedAhead(c) {
    if (!c.road) return null;
    const vert = c.road.vertical, fx = vert ? 0 : c.dirSign, fz = vert ? c.dirSign : 0;
    const latTol = laneWidth() * 0.7, myHalf = halfLen(c);
    let best = null, bg = 1e9;
    const cars = CBZ.cityCars;
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (!inLaneFrame(c, o)) continue;
      const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z;
      const along = dx * fx + dz * fz;
      if (along < 0.4 || along > 16) continue;
      if (Math.abs(dx * fz - dz * fx) > latTol) continue;
      const gap = along - myHalf - halfLen(o);
      if (gap < bg) { bg = gap; best = o; }
    }
    if (!best) return null;
    _blk.car = best; _blk.gap = bg;       // scratch: read immediately by the one caller
    return _blk;
  }

  // is the lane at lateral offset `targetLat` on `c`'s road clear enough to pull
  // into? Checks a window behind->ahead for anything sitting in (or barrelling
  // down) that lane, on any road record: a husk or a dumped car counts.
  function laneFree(c, targetLat) {
    if (!c.road) return false;
    const vert = c.road.vertical, half = laneWidth() * 0.6;
    const cars = CBZ.cityCars;
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (!inLaneFrame(c, o)) continue;
      const oLat = vert ? o.pos.x - c.road.x : o.pos.z - c.road.z;
      if (Math.abs(oLat - targetLat) > half) continue;    // not in the target lane
      const along = vert ? (o.pos.z - c.pos.z) * c.dirSign : (o.pos.x - c.pos.x) * c.dirSign;
      // an ONCOMING car in that lane closes fast: give it more room ahead
      const ahead = o.ai && o.dirSign === -c.dirSign && o.road && !!o.road.vertical === !!vert ? 30 : 14;
      if (along > -8 && along < ahead) return false;
    }
    return true;
  }
  // pick an adjacent SAME-DIRECTION lane to overtake into (idx±1 within
  // [0..lanesPerDir-1]); returns the target lateral offset or null if boxed in.
  function overtakeLane(c) {
    const dir = c.dirSign || 1;
    const idx = c.laneIdx != null ? c.laneIdx : 0;
    const cand = [];
    if (idx + 1 < lanesPerDir(c.road)) cand.push(idx + 1);   // prefer pulling outboard
    if (idx - 1 >= 0) cand.push(idx - 1);
    for (const ni of cand) {
      const lat = laneOffset(c.road, dir, ni);
      if (laneFree(c, lat)) return { idx: ni, lat };
    }
    return null;
  }

  /* ============================================================
     THE TRAFFIC BUBBLE — how many cars are round you, and where new ones
     come from and go.

     OWNER, 2026-12-21 (iPhone, Frontier): "cars don't spawn in nearly
     enough, and spawn in in view, which looks dumb — it should be not in
     view, way way way farther from player, behind, in front, I don't care."
     His screenshot: an empty four-lane highway.

     WHAT WAS HERE. GTA's population pool: a fixed fleet, and when fewer than
     a target were within 80 m of the camera, the farthest idle car was
     teleported onto a road 50-120 m from the player outside a widened view
     cone. That is the screenshot, three ways:
       - Frontier's fleet was 16 cars (frontier/world.js) for a map ~10 km
         across with ~40 km of highway, and the target was derived from it.
       - 50-120 m is inside every ring a car is drawn in, so a turn of the
         camera found a car standing where none had been; and nothing was
         ever put AHEAD of a car doing 35 m/s (ahead is where the camera
         looks), so on a highway every new car was behind you, slower than
         you, and never seen at all.
       - and it could not reach the highway anyway: the pick passed
         spread: 90, which pins a spot to the middle 180 m of its record,
         and Frontier's highway records are ~2 km long (roadPick then threw
         the spot away as 120 m+ off). Unless you stood near a record's
         middle, no car came at all.
       - the far seeders dropped cars on any outlying road 140 m+ from the
         camera with no view test: on a straight highway, in plain sight.

     WHAT IT IS NOW. One ring, from the EYE (city/roadrules.js
     CBZ.trafficRing): a car is only ever PUT where it is hidden
     (CBZ.roadSpotHidden: 150 m+ off, and either past the ring a moving car
     is drawn in — vehicles.js CBZ.carMoverD2, out in the fog — or off the
     padded screen), and only ever TAKEN from outside the bubble where it is
     hidden too. The population is counted in a circle round the player (the
     whole bubble, ring.bubble, on open country; smaller in a dense grid)
     against a target that is the open road actually inside it times a
     per-device density, so an empty highway gets its share and a downtown
     grid its cap. Moving fast, most cars are put AHEAD past the drawn ring:
     they come out of the fog toward you, or you come up behind them. A
     phone builds a moving car's body before the pools can draw it
     (vehicles.js pumpPhoneDeferred). CBZ.trafficAudit() and
     CBZ.trafficSpawnLog are the evidence.
  ============================================================ */
  let upkeepT = 0, lastArena = null, _farSeedT = 0, _kmT = 0, _km = 0, _countR = 0, target = 0, inBubble = 0;
  // ---- TIME-OF-DAY DENSITY (GTA popcycle pattern, PROCGEN.md roadmap #4) ----
  // WHY: a city that's equally busy at 3am and at rush hour doesn't read as
  // alive — real streets swell for the commute and go quiet overnight. Feature-
  // detects schedule.js's cached sun-hour clock (CBZ.citySunHour(), 0..24,
  // 8Hz-cached off CBZ.sunAngle) so this degrades to a flat 1.0 multiplier if
  // schedule.js hasn't loaded (headless / older build). Runtime-only density —
  // no rng() draw, no effect on the deterministic world build.
  function hourDensityMul() {
    const h = CBZ.citySunHour ? CBZ.citySunHour() : null;
    if (h == null) return 1.0;
    if ((h >= 7 && h < 9) || (h >= 16 && h < 19)) return 1.25;   // rush hour
    if (h >= 2 && h < 5) return 0.35;                            // deep night
    if (h >= 19 || h < 2) return 0.8;                            // evening (19:00-02:00)
    return 1.0;                                                  // day (5:00-7:00, 9:00-16:00)
  }
  // the far traffic's lamps (core/lodlights.js) thin out on the same clock
  CBZ.trafficHourDensity = hourDensityMul;

  /* HOW MANY, AND IN HOW BIG A CIRCLE. Cars per km of open road (a 2+2
     highway counts its length once, a one-lane-each-way street half), up to
     the most one device holds round the player. On open country that is
     the whole bubble: Frontier's highway gets its share out to the fog. In a
     dense grid the cap is reached long before the bubble's edge, so the
     circle the population is counted in shrinks (never below the floor +
     150 m) until the road inside it holds the cap at that density: Gang
     City stays as packed round you as it was, an empty highway is no longer
     empty. A phone's cap is the bodies vehicles.js may build for moving
     traffic at once (CBZ.phoneTrafficBodies): a car past it would be a car
     with no body. The quality governor trims the others.
     Before this the target was a count within 80 m of the camera (a phone
     6-40, a desktop up to 56) that no fleet could reach, so in Gang City the
     recycle simply ran without end, and Frontier had 16 cars in all. */
  const BUBBLE = {
    phone:   { perKm: 8,  cap: 14, min: 5 },
    tablet:  { perKm: 9,  cap: 30, min: 6 },
    desktop: { perKm: 11, cap: 60, min: 8 },
  };
  function bubbleSpec() {
    const b = BUBBLE[CBZ.deviceClass] || BUBBLE.desktop;
    if (CBZ.deviceClass === "phone") return { perKm: b.perKm, cap: Math.min(b.cap, CBZ.phoneTrafficBodies || b.cap), min: b.min };
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
    const qm = q <= 1 ? 0.6 : (q === 2 ? 0.8 : 1);
    return { perKm: b.perKm, cap: Math.max(b.min, Math.round(b.cap * qm)), min: b.min };
  }
  // km of open road (lane-weighted) inside each of several circles round one
  // point, in one pass: each axis-aligned record clipped to each circle.
  // roadsNear may list a long record twice: deduped.
  const _bRoads = [], _bSeen = new Set(), RADII = [1, 0.75, 0.55, 0.4, 0.3], _kmAt = [0, 0, 0, 0, 0];
  function roadKmIn(A, x, z, R) {
    const list = CBZ.roadsNear ? CBZ.roadsNear(x, z, R, _bRoads) : (A.roads || []);
    _bSeen.clear();
    for (let k = 0; k < RADII.length; k++) _kmAt[k] = 0;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || _bSeen.has(r)) continue;
      _bSeen.add(r);
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
      const off = r.vertical ? x - r.x : z - r.z;
      const hl = (r.len || 0) / 2, c = r.vertical ? z - r.z : x - r.x;
      const lw = Math.max(0.5, Math.min(1.5, lanesPerDir(r) / 2));
      for (let k = 0; k < RADII.length; k++) {
        const Rk = R * RADII[k];
        if (Math.abs(off) >= Rk) break;                        // the radii only get smaller
        const half = Math.sqrt(Rk * Rk - off * off);
        const lo = Math.max(-hl, c - half), hi = Math.min(hl, c + half);
        if (hi > lo) _kmAt[k] += (hi - lo) * lw / 1000;
      }
    }
    return _kmAt;
  }
  // the counting circle and the target in it, from the road round the player
  function measure(A, ring) {
    const P = CBZ.player.pos, B = bubbleSpec(), hour = hourDensityMul();
    const km = roadKmIn(A, P.x, P.z, ring.bubble);
    const minR = ring.floor + 150;
    let k = 0;
    while (k < RADII.length - 1 && km[k] * B.perKm * hour > B.cap * 1.15 && ring.bubble * RADII[k + 1] >= minR) k++;
    _countR = Math.max(minR, ring.bubble * RADII[k]);
    _km = km[k];
  }
  function computeTarget(A) {
    // an island town keeps most of its own small pool round you
    if (A.noGrid) return Math.max(2, Math.round(islandTarget() * 0.6));
    const B = bubbleSpec();
    return Math.max(B.min, Math.min(B.cap, Math.round(_km * B.perKm * hourDensityMul())));
  }

  // a car the camera could see is never moved: the ring's own test, at the car
  function hiddenCar(c, ring) { return CBZ.roadSpotHidden ? CBZ.roadSpotHidden(c.pos.x, c.pos.z, ring) : true; }
  // healthy, idle street traffic that may be relocated
  function takeable(c) {
    if (!c.ai || c.dead || c.owned || c.player || !c.road || c._patrolCar || !here(c)) return false;   // never yank a police patrol cruiser
    if (c.abandoned || c.wreckT > 0 || c.turning && !(c._rush && c.turning.poly) || c.npcDriver || c.pullover || c.roadRageTarget || c._routeDrive || c._driveby || (c._rageT || 0) > 0 || c._round || c._drvOut || c._knock || c._uturn) return false;
    if ((c.crumple || 0) > 0.05 || c._onFire || c._smoking) return false;   // don't teleport visible wrecks
    // NEVER TELEPORT A CAR WITH PEOPLE IN IT (vehicles.js CAR_OCCUPANCY_REAL).
    // A car near enough to hold real seated rigs is by definition near the
    // player, and a car somebody has already been dragged out of is a scene
    // in progress, not spare rolling stock.
    if (c._occRigged || (c.occ && c.occ.jacked)) return false;
    return true;
  }
  function countBubble(R2) {
    const P = CBZ.player.pos;
    let n = 0;
    for (const c of CBZ.cityCars) {
      if (!c.ai || c._rush || c.dead || c.owned || c.player || !c.road || c.abandoned || !here(c)) continue;
      const dx = c.pos.x - P.x, dz = c.pos.z - P.z;
      if (dx * dx + dz * dz < R2) n++;
    }
    return n;
  }
  // (a commuter is the highway's: rush, below)
  // the farthest takeable car OUTSIDE the bubble that nobody can see
  function farCar(R2, ring) {
    const P = CBZ.player.pos;
    let pick = null, pd = R2;
    for (const c of CBZ.cityCars) {
      if (c._rush || !takeable(c)) continue;
      const dx = c.pos.x - P.x, dz = c.pos.z - P.z, d = dx * dx + dz * dz;
      if (d > pd && hiddenCar(c, ring)) { pd = d; pick = c; }
    }
    return pick;
  }

  /* WHERE. Always inside the counting circle (else the next beat counts it
     missing and moves another), at least the floor from the eye, and hidden.
     Moving (>12 m/s) with room past the drawn ring (open country): out
     there, 80% on the side of the player he is heading for, so the car
     comes out of the fog toward him or he comes up behind it. Otherwise
     (slow, or a grid whose circle is small): first the near band (the floor
     to 250 m past it: behind, beside, round the block, off the screen),
     then anywhere hidden in the circle, ahead still preferred. */
  const SPAWN_LOG = CBZ.trafficSpawnLog = [];
  let placedN = 0, failedN = 0;
  function logSpawn(spot, why, ring) {
    const cam = CBZ.camera && CBZ.camera.position;
    const d = cam ? Math.hypot(spot.x - cam.x, spot.z - cam.z) : -1;
    const P = CBZ.player.pos;
    const rec = { t: +((CBZ.now || 0) / 1000).toFixed(2), why: why, x: Math.round(spot.x), z: Math.round(spot.z),
      dEye: Math.round(d), dPlayer: Math.round(Math.hypot(spot.x - P.x, spot.z - P.z)),
      onScreen: !!(CBZ.sightCanSee && CBZ.sightCanSee(spot.x, null, spot.z, 3)),
      floor: Math.round(ring.floor), drawR: Math.round(ring.drawR) };
    // the rule, re-asked at the spot after the fact: too near, or on screen inside the drawn ring
    rec.bad = rec.dEye >= 0 && (rec.dEye < ring.floor || (rec.onScreen && rec.dEye <= ring.drawR + ring.pad));
    if (SPAWN_LOG.length >= 64) SPAWN_LOG.shift();
    SPAWN_LOG.push(rec);
    placedN++;
  }
  function spotFor(ring) {
    if (!CBZ.roadPick) return null;
    const P = CBZ.player.pos;
    const ah = CBZ.sightAhead ? CBZ.sightAhead(6) : null;
    const fast = !!(ah && ah.speed > 12);
    const head = fast ? { hx: ah.hx, hz: ah.hz, p: 0.8 } : null;
    const farMin = ring.drawR + ring.pad, maxR = Math.max(ring.floor + 40, Math.min(ring.out, (_countR || ring.bubble) - 15));
    if (CBZ.roadPickUsed) CBZ.roadPickUsed("traffic:bubble");
    let spot = null;
    if (fast && maxR >= farMin + 60) spot = CBZ.roadPick({ near: P, minDist: farMin, maxDist: maxR, hidden: ring, tries: 16, ahead: head });
    if (!spot) spot = CBZ.roadPick({ near: P, minDist: ring.floor, maxDist: Math.min(maxR, ring.floor + 250), hidden: ring, tries: 12, ahead: head });
    if (!spot && maxR > ring.floor + 250) spot = CBZ.roadPick({ near: P, minDist: ring.floor, maxDist: maxR, hidden: ring, tries: 12, ahead: head });
    if (!spot) failedN++;
    return spot;
  }
  // one hidden car from outside the bubble onto a hidden spot inside it
  function recycleOne(ring, R2) {
    const pick = farCar(R2, ring);
    if (!pick) return false;
    const spot = spotFor(ring);
    if (!spot || !CBZ.roadPlace(pick, spot)) return false;
    // A RELOCATED CAR IS A DIFFERENT CAR. Its occupancy is a fact latched at
    // the point it was populated (vehicles.js), so a car teleported across
    // town re-decides its crew there rather than carrying a stale one — the
    // hour and the district it now sits in are what should answer.
    if (CBZ.carOccupancyReseat) CBZ.carOccupancyReseat(pick);
    logSpawn(spot, "recycle", ring);
    return true;
  }

  /* A CAR THAT HAS NO BODY AND GETS NONE GOES ELSEWHERE (phone: vehicles.js gives the nearest fourteen
     theirs). It drove about unseen in the middle of a town, and appeared when it had come near enough:
     nobody sees it go, so it goes, to a road outside the bubble. */
  function sendOff(ring) {
    const P = CBZ.player.pos, cap = CBZ.phoneTrafficBodies || 14, R2 = (ring.drawR + 90) * (ring.drawR + 90); let bodies = 0, pick = null, pd = R2;
    for (const c of CBZ.cityCars) {
      if (!c.ai || c._rush || c.dead || c.player || !(c.road || c._routeDrive) || !here(c)) continue;
      if (!c._deferred) { bodies++; continue; }
      const dx = c.pos.x - P.x, dz = c.pos.z - P.z, d = dx * dx + dz * dz; if (d < pd && takeable(c) && (!(CBZ.farForms && CBZ.farForms.has(c)) || hiddenCar(c, ring))) { pd = d; pick = c; }          // (with a far form it IS seen)
    }
    if (bodies < cap || !pick) return false;
    const spot = CBZ.roadPick({ near: P, minDist: ring.bubble + 40, maxDist: 6000, tries: 14 });
    return !!spot && !!CBZ.roadPlace(pick, spot);
  }

  /* A STREET IS CLOSED (a crowd at the gate: president_public.js streetShut). Whoever was driving down it carried on to the
     end and sat there with ten thousand people round him. He leaves: somewhere else at once if nobody sees him or the crowd
     stands there already (now), otherwise he turns round where he is. out: the way out of it. */
  CBZ.trafficLeave = function (r, out, now) {
    const ring = CBZ.trafficRing(), P = CBZ.player.pos; let n = 0;
    for (const c of CBZ.cityCars) {
      if (c._plan && c._plan.road === r && c.road !== r) c._plan = null;            // (he was going to turn in)
      if (c.road !== r || !c.ai || c.dead || c.player || c.owned || c._patrolCar || c.abandoned || c._routeDrive || c._motorcade || c._presPublic || c.pullover || c.npcDriver && !c._occOwnsDriver) continue; n++;
      if (!(c.wreckT > 0) && (now || hiddenCar(c, ring))) {                     // (nobody sees it go: those with people in them too)
        const spot = CBZ.roadPick({ near: P, minDist: ring.floor, maxDist: 6000, hidden: ring, tries: 24 });
        if (spot) { c._uturn = c._plan = null; c._mustTurn = false; if (c._occRigged && CBZ.carOccupancyClear) CBZ.carOccupancyClear(c); }
        if (spot && CBZ.roadPlace(c, spot)) { if (CBZ.carOccupancyReseat) CBZ.carOccupancyReseat(c); continue; }
      }
      if (!c._uturn && !c.turning && Math.sin(c.heading) * out.x + Math.cos(c.heading) * out.z < 0 && CBZ.road && CBZ.road.canTurn(c)) CBZ.road.turn(c);
      // (right before the barrier there is no room for it in a minute: a few lengths back first)
      const U = c._uturn, left = r.len / 2 - (r.vertical ? c.pos.z - r.z : c.pos.x - r.x) * c.dirSign;
      if (U && !U.far && U.u < 0.6 && left < 26) { U.far = true; U.rev = 28 - left; }
    }
    return n;
  };

  /* ---- THE POOL NEVER GOT ITS CARS BACK ------------------------------------
     The ambient fleet is a FIXED pool, and every way a car leaves traffic is
     one-way: you steal it and dump it (ai off for good), its driver is shot or
     bails from gunfire, a gang drive-by leaves it at the kerb. The recycle
     only ever moves HEALTHY ai cars, so after an hour of play the streets
     were measurably emptier and nothing refilled them. This returns one clean
     abandoned ambient car at a time to the road network, only once it is
     outside the bubble and hidden, onto a hidden spot, with a fresh crew.
     Damaged, burnt, shot-up, owned, parked-dressing and scripted cars are
     left exactly where they are: those are evidence, not stock. */
  function reclaimable(c, R2, ring) {
    if (c.player || c.dead || c.ai || c.owned || c._persist || c._propParked || c._heldBy || c.hold || !here(c)) return false;
    if (CBZ.cashBags && CBZ.cashBags.inVehicle && CBZ.cashBags.inVehicle(c).length > 0) return false;
    if (!(c.baseV > 0) || !(c.abandoned || c._playerLeft)) return false;   // was ambient traffic once
    if (c._patrolCar || c._emergency || c._raceCar || c._cineLocked || c.npcDriver) return false;
    if ((c.crumple || 0) > 0.05 || c._onFire || c._smoking || c._flats || (c.engineHp != null && c.engineHp < 70)) return false;
    if (c._occRigged || (c.wreckT || 0) > 0) return false;
    const P = CBZ.player.pos, px = c.pos.x - P.x, pz = c.pos.z - P.z;
    return px * px + pz * pz >= R2 && hiddenCar(c, ring);
  }
  let _reclaimScan = 0;
  function reclaimOne(ring, R2) {
    if (!CBZ.roadPick || !CBZ.roadPlace) return false;
    const cars = CBZ.cityCars, n = cars.length;
    if (!n) return false;
    let pick = null;
    for (let k = 0; k < Math.min(n, 24) && !pick; k++) {    // a slice per beat: flat cost
      _reclaimScan = (_reclaimScan + 1) % n;
      if (reclaimable(cars[_reclaimScan], R2, ring)) pick = cars[_reclaimScan];
    }
    if (!pick) return false;
    const spot = spotFor(ring);
    if (!spot) return false;
    pick.abandoned = false; pick._playerLeft = false; pick.stolen = false;
    pick.wreckT = 0; pick.spin = 0; pick._runaway = false; pick.pullover = 0; pick.npcWanted = 0;
    pick.roadRageTarget = null; pick.roadRageT = 0; pick._routeDrive = null; pick._rrDrive = null; pick._panicT = 0; pick._panicBailed = false;
    pick.vx = 0; pick.vz = 0; pick.blockedT = 0; pick._rageT = 0;
    if (pick._rageBoost) { pick.baseV = Math.max(2, pick.baseV - pick._rageBoost); pick._rageBoost = 0; }
    if (!CBZ.roadPlace(pick, spot)) return false;
    pick.ai = true;
    if (pick.occ) pick.occ.jacked = false;          // a new crew; the jack happened to somebody else
    if (CBZ.carOccupancyReseat) CBZ.carOccupancyReseat(pick);
    logSpawn(spot, "reclaim", ring);
    return true;
  }

  // ---- DISTRICT DISTRIBUTION (traffic-district-distribution + TRAF-1) --------
  // The bubble keeps the roads AROUND the player alive; these keep the far
  // highways, islands and outlying towns from being dead the moment you
  // arrive. They pull an idle car from outside the bubble, hidden, onto an
  // OUTLYING tagged road that is itself outside the bubble (so far off it is
  // never in view), at a hidden spot.

  // a tagged outlying segment is anything NOT a plain core-grid road (grid roads
  // are pushed WITHOUT a district in world.js; everything outlying is tagged).
  function isOutlying(r) {
    const d = r && r.district;
    // ADOPTED: a segment the traffic-access law has CLOSED (its span lies
    // inside the airport airside / military perimeter / a bunker shell) is not
    // an outlying road that deserves seeding — it is a road nobody may use.
    if (CBZ.roadOpen && !CBZ.roadOpen(r)) return false;
    return d === "highway" || d === "island" || d === "town" || d === "bridge" ||
           d === "desert" || d === "snow" || d === "forest" || d === "farmland";
  }
  // nearest distance² from the player to any point of a segment
  function segD2(r) {
    const P = CBZ.player.pos, hl = (r.len || 0) / 2;
    const ax = r.vertical ? r.x : Math.max(r.x - hl, Math.min(r.x + hl, P.x));
    const az = r.vertical ? Math.max(r.z - hl, Math.min(r.z + hl, P.z)) : r.z;
    return (ax - P.x) * (ax - P.x) + (az - P.z) * (az - P.z);
  }
  // one car onto an explicit road r, at a hidden spot on it
  function placeOnRoad(c, r, ring, why) {
    if (!CBZ.roadPick || !CBZ.roadPlace || (CBZ.roadOpen && !CBZ.roadOpen(r))) return false;
    if (CBZ.roadPickUsed) CBZ.roadPickUsed("traffic:placeOnRoad");
    const spot = CBZ.roadPick({ tries: 8, hidden: ring, filter: function (s) { return s === r; } });
    if (!spot || !CBZ.roadPlace(c, spot)) return false;
    if (CBZ.carOccupancyReseat) CBZ.carOccupancyReseat(c);   // new place, new crew — see recycleOne
    logSpawn(spot, why, ring);
    return true;
  }
  // does a region already have a car near it? (so we only seed EMPTY
  // outlying segments, never pile cars onto one)
  function segHasCar(r, rad2) {
    for (const c of CBZ.cityCars) {
      if (!c.ai || c.dead || c.player || c.owned || !c.road || !here(c)) continue;
      const dx = c.pos.x - r.x, dz = c.pos.z - r.z;
      if (dx * dx + dz * dz < rad2) return true;
    }
    return false;
  }
  // ONGOING low-rate far-seeder: at most ONE car per call, onto a random EMPTY
  // outlying segment wholly outside the bubble. Off during a hot pursuit.
  let _outScan = 0;
  function seedFarRegions(A, ring, R2) {
    if (!A.roads || !A.roads.length) return false;
    let tgt = null;
    for (let tries = 0; tries < 6 && !tgt; tries++) {
      _outScan = (_outScan + 1 + ((Math.random() * 7) | 0)) % A.roads.length;
      const r = A.roads[_outScan];
      if (!isOutlying(r) || segD2(r) < R2) continue;             // inside the bubble: the bubble covers it
      if (segHasCar(r, 70 * 70)) continue;                       // already has traffic
      tgt = r;
    }
    if (!tgt) return false;
    const pick = farCar(R2, ring);                               // a car nobody's watching, from outside the bubble
    return !!pick && placeOnRoad(pick, tgt, ring, "seed");
  }
  // ONE-TIME arena-bind seed (TRAF-1): a car onto ~1-in-3 of the HIGHWAY
  // segments so every highway starts alive when you arrive. Bounded (<= 8),
  // runs once per bind, hidden spots only.
  function seedHighwaysOnBind(A, ring) {
    if (!A.roads || !A.roads.length) return;
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
    if (q <= 1) return;                                          // weak GPU: skip far seeding
    const cap = q >= 3 ? 8 : 5;
    let seeded = 0;
    for (let i = 0; i < A.roads.length && seeded < cap; i++) {
      const r = A.roads[i];
      if (r.district !== "highway") continue;
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;            // closed to ambient traffic
      if (Math.random() > 0.34) continue;                        // ~1 in 3 highways
      if (segHasCar(r, 60 * 60)) continue;
      const pick = farCar(0, ring);                              // any hidden idle car
      if (!pick) break;
      if (placeOnRoad(pick, r, ring, "bind")) seeded++;
    }
  }

  /* ---- RUSH HOUR: THE HIGHWAY IS FULL ------------------------------------
     From half past six to ten and from half past three to eight (fullest from half past seven to nine and from half past
     four to seven) every lane of the highway one is on carries a car each twenty metres (where they come from; of those who drive off a quarter, on the others one sees a fifth): whoever is on the way to work.
     They are cars like any other: they follow, change lanes, brake, crash and can be stolen. What makes so many of them cheap:
       - only those within a hundred metres have a body (vehicles.js byForm), the others are drawn by their far form, all of
         them in one draw;
       - they are put on, and taken off, where nobody can see it: past where a car is drawn, or behind everybody's back. So the
         highway fills from its ends and empties towards them.
     Nobody goes on the road as the clock strikes: the gaps get smaller for an hour, and larger again.
     A lane is filled where it has a hole of `gap` both ways, whatever made it: he drives on, they turn off, the light is red.
     (random places with a least gap end up a third further apart than that: hence 0.75.)
     ?cfg_RUSH_HOUR=1 is always, 0 is never. CBZ.rushAudit() says what there is. */
  const RUSH_MOST = { phone: 300, tablet: 320, desktop: 420 }[CBZ.deviceClass] || 420, RUSH_GAP = 20, RUSH_TICK = 0.25;
  const rushLane = new Map(), rushSeg = [], rushEye = [], rushNear = [], rushFree = [], rushTail = [], rushSpot = {};
  let rushFit = 1, rushWork = 12, rushT = 0, rushN = 0, rushKm = 0, rushGap = 0, rushPut = 0, rushGone = 0;
  // (on a highway full of people nobody goes over the middle to get past, nor turns round on it: two who did stood across both sides)
  function fullRoad(c) { return rushN > 40 && c.road.district === "highway" && lanesPerDir(c.road) > 1; }
  function rushMost() { return +CBZ.CONFIG.RUSH_MOST || Math.round(RUSH_MOST * rushFit); }
  CBZ.trafficFull = fullRoad; CBZ.trafficRush = function () { return rushN; };
  function rushLevel() {
    const f = CBZ.CONFIG.RUSH_HOUR; if (f != null && f !== true) return Math.max(0, Math.min(1, +f || 0));
    const h = CBZ.citySunHour ? CBZ.citySunHour() : 12;
    return Math.max(0, Math.min(1, Math.max(Math.min(h - 6.5, 10 - h), Math.min(h - 15.5, 20 - h))));
  }
  function rush(A, ring) {
    const level = rushLevel(); if (!level && !rushN) { rushFit = 1; rushWork = 12; return; }
    /* AS MANY AS THE MACHINE CARRIES, AT SIXTY PICTURES A SECOND. The figures above are what a good phone does. A second has
       sixty pictures of 16.7 ms: one that works more than fifteen of them, or shows fewer than fifty-three a second whatever holds
       it up (its card has the cars to draw as well), is given fewer, down to a third, and more again when it has room for them: they
       go where nobody sees them go. (It was twenty-four ms: a phone that did sixty was let down to forty before anybody asked.
       A steady thirty is a screen that shows no more, not a load.) A figure somebody set (?cfg_RUSH_MOST) is that figure. */
    if (!CBZ.cardUp) {
      const Q = CBZ.qualityAutoStats, fps = Q && Q.fps || 60, thirty = fps > 27.5 && fps < 31.5 && Q.p95 < 37, slow = fps < 53 && !thirty;
      rushWork += (Math.min(60, CBZ.frameWorkMs || 12) - rushWork) / 16;
      rushFit = Math.max(0.35, Math.min(1, rushFit + (rushWork > 15 || slow ? -0.02 : rushWork < 12.5 && (thirty || fps > 56) ? 0.01 : 0)));
    }
    const MOST = rushMost();
    // whose road it is: where he looks from, and where each guest stands
    const cam = CBZ.camera.position, P = CBZ.player.pos, card = !!CBZ.cardUp; rushEye.length = rushSeg.length = rushFree.length = rushTail.length = 0; rushLane.clear(); rushKm = 0;
    rushEye.push([cam.x, cam.z, ring.drawR + ring.pad + 90]);
    if (CBZ.net && CBZ.net.isHost && CBZ.net.isHost() && CBZ.netRemoteList) for (const Q of CBZ.netRemoteList([])) if (Q.pos) rushEye.push([Q.pos.x, Q.pos.z, 500]);
    if (level) for (const e of rushEye) {
      const x = e[0], z = e[1], R = e[2], feed = new Map(), near = CBZ.roadsNear(x, z, R, rushNear);
      // (who comes round a bend onto the road one is on comes from the road before the bend: that side of it is full as well)
      for (const r of near) if (r && r.district === "highway" && CBZ.roadBendFor && Math.abs(r.vertical ? x - r.x : z - r.z) < 90) for (let d = -1; d < 2; d += 2) { const b = CBZ.roadBendFor(r, d); if (b && !b.own) feed.set(b.exit, -b.exitDir); }
      for (const r of near) {
        if (!r || r.district !== "highway" || r.len < 200 || lanesPerDir(r) < 2 || CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
        const off = r.vertical ? x - r.x : z - r.z; if (Math.abs(off) >= R) continue;
        // (its record goes on past where the asphalt bends away: whoever was put there stood across the bend, against those who came round it)
        const c = r.vertical ? r.z : r.x, half = r.len / 2 - 12, ch = Math.sqrt(R * R - off * off), at = r.vertical ? z : x, B = CBZ.roadBendFor, b0 = B && B(r, -1), b1 = B && B(r, 1),
          lo = Math.max(c - half, at - ch, b0 && !b0.own ? b0.along + 8 : -1e9), hi = Math.min(c + half, at + ch, b1 && !b1.own ? b1.along - 8 : 1e9);
        /* (full where one can tell the cars apart, and all the way out on the side they COME from: nobody can be put on in
           view, so what drives past him is what was put on out there. Those who drive away thin out; a fifth on the others) */
        const n = lanesPerDir(r), on = Math.abs(off) < 90;
        for (let d = -1; d < 2; d += 2) for (const [a, b, w] of on ? [[Math.max(lo, at - 350), Math.min(hi, at + 350), 1], [lo, Math.min(hi, at - 350), d > 0 ? 1 : 0.25], [Math.max(lo, at + 350), hi, d < 0 ? 1 : 0.25]] : [[lo, hi, feed.get(r) === d ? 1 : 0.2]]) {
          if (b - a < 20 || rushSeg.some(function (s) { return s.r === r && s.d === d && s.lo <= a + 1 && s.hi >= b - 1; })) continue;      // (the list may have it twice)
          rushSeg.push({ r, d, lo: a, hi: b, n, w }); rushKm += (b - a) * n * w / 1000;
        }
        if (!rushLane.has(r)) rushLane.set(r, Array.from({ length: n * 2 }, function () { const q = []; q.slow = []; return q; }));
      }
    }
    // who is on it, and who of them is to spare
    rushN = 0;
    for (const c of CBZ.cityCars) {
      if (!c || c.dead) continue;
      const L = c.ai && rushLane.get(c.road);
      if (L) { const Q = L[(c.dirSign > 0 ? 0 : L.length >> 1) + Math.min(c.laneIdx | 0, (L.length >> 1) - 1)], a = c.road.vertical ? c.pos.z : c.pos.x; Q.push(a); if ((c.v || 0) < 4) Q.slow.push(a); }
      if (!c._rush) continue; rushN++;
      let near = false; for (const e of rushEye) { const dx = c.pos.x - e[0], dz = c.pos.z - e[1], R = L ? e[2] + 40 : ring.floor; if (dx * dx + dz * dz < R * R) { near = true; break; } }
      // (and whoever has stood for half a minute with nobody looking, dented or not, is off the road again: he held up all behind him)
      c._rushStood = (c.v || 0) < 0.5 ? (c._rushStood || 0) + RUSH_TICK : 0;
      const off = c._rushStood > 30 && !c.owned && !c.player && !c._occRigged && ((c.crumple || 0) > 0.03 || !c.road);
      // (his road ends in a town ahead of him: he has arrived. All of them turned round there, or went up one narrow street)
      const r = c.road, there = L && level && r.len / 2 - (r.vertical ? c.pos.z - r.z : c.pos.x - r.x) * c.dirSign < 130 && !(CBZ.roadContinuation && CBZ.roadContinuation(r, c.dirSign)) && !(CBZ.roadBendFor && CBZ.roadBendFor(r, c.dirSign));
      if ((!near || there) && takeable(c) && hiddenCar(c, ring)) rushFree.push(c);
      else if (off) { if (hiddenCar(c, ring)) c._rushOff = true; }
      // (who stands unseen at a light two hundred metres off is worth more on the empty road before one: the queues at both ends had them all)
      // (and so is he who drives away and can be seen from nowhere any more)
      else if (level && takeable(c) && !rushEye.some(function (e) { const dx = c.pos.x - e[0], dz = c.pos.z - e[1], d = Math.hypot(dx, dz); return d < 200 || (c.v || 0) >= 4 && (d < ring.drawR + ring.pad || dx * Math.sin(c.heading) + dz * Math.cos(c.heading) < 0); }) && hiddenCar(c, ring)) rushTail.push(c);
    }
    // his gaps
    rushGap = level && rushKm ? Math.max(RUSH_GAP / level, rushKm * 1000 / MOST) : 1e9;
    let left = card ? MOST : 8;
    if (rushGap < 1000) for (let s = 0, k = (Math.random() * rushSeg.length) | 0; s < rushSeg.length && left > 0; s++) {
      const S = rushSeg[(s + k) % rushSeg.length], r = S.r, L = rushLane.get(r), least = rushGap / S.w * 0.75;      // (by its share: see above)
      for (let idx = 0; idx < S.n && left > 0; idx++) {
        const d = S.d, Q = L[d > 0 ? idx : S.n + idx], lane = CBZ.roadLaneCenter(r, d, idx); Q.sort(function (a, b) { return a - b; });
        let q = 0, at = S.lo + Math.random() * least;
        while (at < S.hi && left > 0) {
          while (q < Q.length && Q[q] <= at - least) q++;
          if (q < Q.length && Q[q] < at + least) { at = Q[q] + least * (1 + Math.random() * 0.6); continue; }
          const x = r.vertical ? r.x + lane : at, z = r.vertical ? at : r.z + lane, here = at; at += least * (1 + Math.random() * 0.6);
          // (nobody joins the end of a queue: whoever stands three hundred metres on would only have him behind them)
          let queue = 0; for (const a of Q.slow) { const to = (a - here) * d; if (to > -10 && to < 300) queue++; } if (queue > 5) continue;
          if (card ? Math.hypot(x - P.x, z - P.z) < 30 : !CBZ.roadSpotHidden(x, z, ring)) continue;
          if (CBZ.roadPointOpen && !CBZ.roadPointOpen(x, z) || CBZ.roadJunctionAt && CBZ.roadJunctionAt(x, z, 14)) continue;
          if (CBZ.cityCars.some(function (o) { return !o.dead && Math.abs(o.pos.x - x) < 11 && Math.abs(o.pos.z - z) < 11 && (r.vertical ? Math.abs(o.pos.x - x) : Math.abs(o.pos.z - z)) < 3; })) continue;
          if (rushPutOne(r, x, z, lane, idx, d, ring)) { left--; Q.splice(q, 0, here); q++; }
        }
      }
    }
    // and whoever is not needed goes home
    const want = rushGap < 1000 ? MOST : 0;
    for (let k = 0; k < 4 && rushFree.length && (rushN > want || rushFree.length > 12); k++) { rushFree.pop()._rushOff = true; }
    if (rushN) for (let i = CBZ.cityCars.length - 1; i >= 0; i--) { const c = CBZ.cityCars[i]; if (c && c._rushOff) { c._rushOff = false; rushN--; rushGone++; CBZ.cityScrapCar(c); } }
  }
  function rushPutOne(r, x, z, lane, idx, d, ring) {
    let c = rushFree.pop() || (rushN >= rushMost() ? rushTail.pop() : null); const h = r.vertical ? (d > 0 ? 0 : Math.PI) : (d > 0 ? Math.PI / 2 : -Math.PI / 2);
    if (!c) {
      if (rushN >= rushMost() || !CBZ.cityMakeCarNote) return false;
      const E = CBZ.cityEcon; try { c = CBZ.cityMakeCarNote(x, z, h, !!r.vertical, E && E.pickCar ? E.pickCar(Math.random() < 0.08) : null, 0.15 + Math.random() * 0.3); } catch (e) { return false; }
      if (!c) return false;
      c._rush = true; c.ai = true; c._cruiseTuned = true; rushN++;
    }
    const S = rushSpot; S.road = r; S.vertical = !!r.vertical; S.dirSign = d; S.lane = lane; S.laneIdx = idx; S.x = x; S.z = z; S.heading = h;
    c.baseV = 11.5 + 1.8 * (lanesPerDir(r) - 1 - idx) + Math.random() * 1.6;      // (the lane by the median goes fastest)
    CBZ.roadPlace(c, S); c.v = c.baseV * 0.9; c.reckless = false;
    if (CBZ.carOccupancyReseat) CBZ.carOccupancyReseat(c);
    logSpawn(S, "rush", ring); rushPut++;
    return true;
  }
  CBZ.rushAudit = function () { return { level: +rushLevel().toFixed(2), cars: rushN, laneKm: +rushKm.toFixed(2), gap: Math.round(rushGap), put: rushPut, gone: rushGone, most: rushMost(), work: +rushWork.toFixed(1) }; };

  /* ---- THE ISLAND'S OWN FLEET -------------------------------------------
     An island town (world/island_town.js) starts with no traffic at all: the
     city's pool is built with the city. So the island in force gets a pool of
     its own size (a handful on a phone, a dozen on a desktop, swelling and
     thinning with the hour like the city's), every car put on a HIDDEN road
     spot, one at a time, through the same CBZ.roadPick / CBZ.cityMakeCar the
     city uses, and driven by the same lane keeper. When another island takes
     over, the last island's cars and cruisers leave the world where nobody can
     see them go (an island dropped behind you takes the rest with it:
     CBZ.islandTownDrop). The bubble above then keeps you surrounded, exactly
     as it does downtown. */
  const ISLE_SMALL = CBZ.deviceClass === "phone" || CBZ.deviceClass === "tablet";
  let _isleT = 0, _isleSweepT = 0;
  function islandTarget() {
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
    const base = ISLE_SMALL ? 6 : 12;
    return Math.max(2, Math.round(base * (q <= 1 ? 0.6 : 1) * hourDensityMul()));
  }
  function islandPool(A, dt, ring) {
    _isleSweepT -= dt;
    if (_isleSweepT <= 0) {
      _isleSweepT = 0.5;
      // the last island's fleet goes where nobody sees it go
      const cars = CBZ.cityCars, P = CBZ.player;
      for (let i = cars.length - 1; i >= 0; i--) {
        const c = cars[i];
        if (!c || c._world !== g.mode || c._islandCar || c._persist || c.player || (P && P._vehicle === c)) continue;
        if (CBZ.cashBags && CBZ.cashBags.inVehicle && CBZ.cashBags.inVehicle(c).length > 0) continue;
        // only the street's own: the pool, the force's units, a car on the lane AI
        if (!(c._isleTraffic || c._cruiser || c._patrolCar || c._rbBar || c.ai)) continue;
        if (!CBZ.islandTownForeign || !CBZ.islandTownForeign(c)) continue;
        if (!hiddenCar(c, ring)) continue;
        if (CBZ.cityScrapCar) CBZ.cityScrapCar(c);
      }
    }
    if (g.state !== "playing" || !CBZ.cityMakeCar || !CBZ.roadPick) return;
    _isleT -= dt;
    if (_isleT > 0) return;
    _isleT = 0.6;
    let n = 0;
    for (const c of CBZ.cityCars) if (c && c._isleTraffic === A.root && !c.dead) n++;
    if (n >= islandTarget()) return;
    const spot = spotFor(ring);
    if (!spot) return;
    const econ = CBZ.cityEcon;
    const reckless = Math.random() < (TR().recklessFrac != null ? TR().recklessFrac : 0.18) * 0.6;
    const aggr = reckless ? 0.65 + Math.random() * 0.35 : 0.15 + Math.random() * 0.35;
    let c = null;
    try { c = CBZ.cityMakeCar(spot.x, spot.z, spot.heading, spot.vertical, econ && econ.pickCar ? econ.pickCar(Math.random() < 0.08) : null, aggr); } catch (e) { c = null; }
    if (!c) return;
    CBZ.roadPlace(c, spot);
    const lim = (A.roads[0] && A.roads[0].speedLimit) || 25;
    const cruise = lim * 0.447;                                  // the posted limit, in m/s
    c.baseV = cruise * (0.82 + Math.random() * 0.3) * (reckless ? 1.35 : 1);
    c.v = c.baseV * 0.6; c.reckless = reckless; c.ai = true;
    c._isleTraffic = A.root;
    logSpawn(spot, "island", ring);
  }

  // what the bubble is doing right now (the probe's and the coordinator's read)
  CBZ.trafficAudit = function () {
    const ring = CBZ.trafficRing ? CBZ.trafficRing() : null;
    const P = CBZ.player && CBZ.player.pos;
    let pool = 0, bodies = 0;
    for (const c of CBZ.cityCars || []) {
      if (!c.ai || c.dead || c.player || !c.road || !here(c)) continue;
      pool++;
      if (!c._deferred) bodies++;
    }
    return {
      ring: ring ? { floor: Math.round(ring.floor), drawR: Math.round(ring.drawR), out: Math.round(ring.out), bubble: Math.round(ring.bubble) } : null,
      countR: Math.round(_countR), roadKm: +_km.toFixed(2), target: target, inBubble: ring && P && _countR > 0 ? countBubble(_countR * _countR) : inBubble,
      pool: pool, bodies: bodies, placed: placedN, failed: failedN, device: CBZ.deviceClass || "desktop",
    };
  };

  // ---- behaviour + density tick (order 36.5: after lights, before AI 37) --
  let beh = 0;
  CBZ.onThird(36.5, function (dt) {
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
    // (no streets in force, the open sea between the isles: let go of the last)
    const A = streetArena(); if (!A) { lastArena = null; return; }
    const ring = CBZ.trafficRing ? CBZ.trafficRing() : null;
    if (ring && !(_countR > 0)) _countR = ring.bubble;
    const R2 = ring ? _countR * _countR : 0;
    if (A !== lastArena) {
      lastArena = A; _kmT = 0;
      if (ring && !A.noGrid) seedHighwaysOnBind(A, ring);   // TRAF-1: every highway starts visibly alive on arrival
      _farSeedT = 2;             // stagger the first ongoing far-seed a beat after bind
    }
    if (A.noGrid && ring) islandPool(A, dt, ring);

    updateHonks(dt);

    rushT -= dt; if (rushT <= 0 && ring && !A.noGrid && CBZ.roadsNear) { rushT = RUSH_TICK; rush(A, ring); }

    // density upkeep — twice a second, a recycle (two when far short) per
    // beat. Skip during a hot pursuit (player driving + wanted) so we never
    // yank a car the chase logic might be using or pop traffic into a tense
    // moment. The road inside the bubble is re-measured every 2 s.
    upkeepT -= dt;
    if (upkeepT <= 0 && ring) {
      upkeepT = 0.5;
      _kmT -= 0.5;
      if (_kmT <= 0) { _kmT = 2; if (A.noGrid) _countR = ring.bubble; else measure(A, ring); }
      target = computeTarget(A);
      if (!(CBZ.player.driving && (g.wanted | 0) >= 2)) {
        inBubble = countBubble(_countR * _countR);
        const moves = target - inBubble >= 4 ? 2 : (inBubble < target ? 1 : 0);
        for (let m = 0; m < moves; m++) {
          // a dumped car goes back into traffic before a healthy one is moved
          if (!reclaimOne(ring, _countR * _countR) && !recycleOne(ring, _countR * _countR)) break;
        }
        if (CBZ.deviceClass === "phone") for (let k = 0; k < 2; k++) if (!sendOff(ring)) break;
      }
    }

    // ONGOING far-region seeder (traffic-district-distribution): a much SLOWER
    // beat than the bubble — every ~2.5s, ONE car onto an empty outlying road
    // outside the bubble, so the towns you AREN'T in still carry life. Off
    // during a hot pursuit, and only on mid/strong GPUs (the governor).
    _farSeedT -= dt;
    if (_farSeedT <= 0 && ring) {
      _farSeedT = 2.5;
      const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : 2;
      if (q > 1 && !(CBZ.player.driving && (g.wanted | 0) >= 2)) seedFarRegions(A, ring, R2);
    }

    // per-car behaviour: time-sliced honking + road-rage temper. We only look at
    // a slice of cars each frame so it scales to a big pool.
    const cars = CBZ.cityCars;
    if (!cars.length) return;
    const SLICE = 22;
    for (let k = 0; k < SLICE; k++) {
      beh = (beh + 1) % cars.length;
      const c = cars[beh];
      if (!c || c.player || c.dead || !c.ai || !c.road || c.owned || !here(c)) continue;
      tagDriver(c);
      if (c.honkCD > 0) c.honkCD -= dt * (cars.length / SLICE);   // compensate slicing
      const arch = ARCH[c.trafArch] || ARCH.normal;

      // give cautious/aggressive drivers a slightly different cruise so traffic
      // isn't a uniform train (vehicles.js owns baseV; we only nudge it once).
      if (!c._cruiseTuned && c.baseV) {
        c._cruiseTuned = true;
        c.baseV *= arch.cruiseMul;
      }

      // don't honk/road-rage while crashing, turning, fleeing, pulled over, or
      // while vehicles.js is already driving a carjacker's rage chase.
      // a driver fleeing gunfire (vehicles.js _panicT) leans on the horn the whole way
      if ((c._panicT || 0) > 0 && c.honkCD <= 0 && Math.random() < 0.55) honkAt(c);
      if (c.wreckT > 0 || c.turning || c.pullover || c._routeDrive || (c.npcDriver && c.roadRageTarget)) { c.blockedT = 0; continue; }

      const slice = cars.length > SLICE ? cars.length / SLICE : 1;
      const RS = CBZ.road;
      // going round something: until he is truly past it (city/roadsense.js)
      if (RS && c._round) { if (RS.past(c, dt * slice)) { if (c._prevLane != null) { c.lane = c._prevLane; c.laneIdx = c._prevLaneIdx; c._prevLane = null; } c._rageT = 0; } continue; }
      if (c._drvOut || c._uturn || c._knock) continue;
      const blk = blockedAhead(c);
      const stuck = blk && Math.abs(blk.car.v || 0) < 1.5 && blk.gap < 4.5;   // bumper gap; IDM parks at 2
      const onGreen = CBZ.cityIsRed && !CBZ.cityIsRed(c.road.vertical);
      // a DEAD obstacle (wreck, abandoned car, somebody's parked car) is not a
      // queue — waiting behind it is never lawful, so patience runs even on red.
      // (the car the PLAYER is sitting in is a dawdler, not an obstacle: you
      // might just be waiting at the light, so it builds patience on green only)
      const deadAhead = stuck && (blk.car.abandoned || blk.car.dead || (blk.car.wreckT || 0) > 0 || blk.car._standing || (!blk.car.ai && !blk.car.player));
      if (RS) {
        // SOMEBODY OR SOMETHING THAT WILL NOT MOVE. The first to stop at a man on the ground gets out;
        // the others go round, slowly, by the other lane or the other side; after five seconds the
        // other side lets them; and whoever finds no way in twenty seconds turns round.
        const bar = c._barred === "body", W = RS.way(c), man = W && c.v < 0.8 && W.d < (bar ? 32 : 7.5) ? W : null; RS.stopped(c, W, dt * slice);
        const waits = deadAhead || !!man, O = waits && !c._drvOut ? RS.obstacle(c, deadAhead ? blk : null, man) : null;
        if (waits) c._waitT = (c._waitT || 0) + dt * slice; else c._waitT = Math.max(0, (c._waitT || 0) - dt * slice * 2);
        if (stuck || man || (blk && blk.gap < 9 && Math.abs(c.v) < 0.5)) c._stuckT = (c._stuckT || 0) + dt * slice; else c._stuckT = 0;
        if (waits && !c._barred && c.honkCD <= 0 && (!man || (!man.down && c._waitT > 2.5)) && Math.random() < arch.horny) honkAt(c);      // (at a thing, and at him who only stands there; never at one who lies)
        // (nobody goes round a man on the ground before somebody has stopped for him)
        if (O && !(O.p && man && man.down && !O.p._aid && c._waitT < 4) && (c._waitT > ((O.p ? O.p._passed : O.car && O.car._passed) ? 0.7 : arch.ragePatience * (O.p ? 0.8 : 1)))) {
          const dir = c.dirSign || 1, idx = c.laneIdx || 0, per = lanesPerDir(c.road); let to = null;
          if (!RS.over(c, O)) continue;          // (over a crossing only when it is his turn, and he can be over it in time)
          // (over a crossing he goes by a man's width; on the open street he takes the whole other lane: astride the line he would only be in both)
          if (bar || RS.crosses(c, O)) for (const l of RS.beside(c, O)) if (to == null && RS.free(c, O, l)) to = { l: l, k: idx };
          for (const k of [idx + 1, idx - 1]) if (to == null && k >= 0 && k < per) { const l = laneOffset(c.road, dir, k); if (RS.free(c, O, l)) to = { l: l, k: k }; }
          if (!to && !c.road.oneWay && !fullRoad(c)) { const l = laneOffset(c.road, -dir, 0); if (idx === 0 || per === 1) { if (RS.free(c, O, l)) to = { l: l, k: 0 }; else if (c._waitT > 5) RS.ask(c, O); } }
          if (to) { RS.begin(c, O, to.l, to.k); continue; }
        }
        if (c.v < 0.4 && !c.road.oneWay && !fullRoad(c) && ((waits && O && (c._stuckT > 45 || (c._stuckT > 18 && RS.shut(c, O)))) || (c._stuckT > 1.5 && RS.walled(c))) && RS.canTurn(c)) { RS.turn(c, waits && O && RS.shut(c, O) ? O : null); continue; }
        if (waits) { c.blockedT = 0; continue; }
      }
      if (stuck) {
        // HONK at whoever's dawdling right in front of us, harder if it's a green.
        if (c.honkCD <= 0 && Math.random() < arch.horny * (onGreen || deadAhead ? 1 : 0.5)) honkAt(c);
        // blocking on a GREEN — or by a dead obstacle — builds real
        // "why won't you MOVE" patience-loss; a queue at a red doesn't.
        // Patience only runs against something that is not itself queueing: a
        // car in a line pulling away on green is the IDM start-up wave, and
        // losing patience with it had every car in the queue swerve lanes.
        const dawdler = !blk.car.ai || blk.car.player || !!blk.car.pullover;
        if ((onGreen && dawdler) || deadAhead) c.blockedT += dt * slice; else c.blockedT = Math.max(0, c.blockedT - dt);
        // blocked past this driver's patience → PULL AROUND, but only if the
        // opposing lane is actually clear (no head-on swerves). Everyone goes
        // eventually — that's how a queue behind a wreck dissolves — but an
        // aggressive/reckless driver does it as ROAD RAGE: floors it, stays
        // hot (reckless), while a calm one just eases around and tucks back.
        // We only touch fields vehicles.js's lane-keeper already honors
        // (lane flips, a brief baseV boost), so the order-37 loop stays in sync.
        if (c.blockedT > arch.ragePatience && (c._rageT || 0) <= 0) {
          let ot = overtakeLane(c);
          // RECKLESS-LAYER OVERTAKE (reckless-layer-overtake): a maniac who is
          // BOXED IN on every same-direction lane plays chicken — he swings
          // ACROSS the centreline into the oncoming inner lane to blast past,
          // but ONLY when that lane is actually clear (no suicidal head-on). It
          // is a SHORT, hot deviation ON TOP of the keep-right baseline; the
          // restore at lines below (driven by _prevLane) yanks him back to the
          // right the instant the rage timer expires. WHY: the owner loves the
          // recklessness — a truly stuck lunatic crossing into traffic to
          // overtake reads as the city's worst driver, not a polite queue.
          // AND ANYONE behind a DEAD obstacle (a wreck, a husk, your dumped car)
          // goes round it the same way once the oncoming lane is clear. Before,
          // a calm driver boxed in behind one on a one-lane-each-way street had
          // no move at all and sat honking behind it until the car was recycled.
          if (!ot && !fullRoad(c) && (deadAhead || c.trafArch === "reckless" || (c.driver && c.driver.aggr >= 0.82))) {
            const dir = c.dirSign || 1;
            const onLat = laneOffset(c.road, -dir, 0);     // oncoming INNER lane (across the centreline)
            if (laneFree(c, onLat)) ot = { idx: 0, lat: onLat, oncoming: true };
          }
          if (!ot) {
            c.blockedT = arch.ragePatience * 0.6;          // boxed in — keep honking, retry soon
            if (c.honkCD <= 0) honkAt(c);
          } else {
            const angry = c.trafArch === "aggressive" || c.trafArch === "reckless";
            // an ONCOMING-lane pass is a SHORTER deviation — you don't loiter in
            // the wrong lane; you blast past and dive back right immediately.
            c._rageT = ot.oncoming ? (1.5 + Math.random() * 0.8)
                     : angry ? 3 + Math.random() * 2 : 2.2 + Math.random();
            c._prevLane = c.lane; c._prevLaneIdx = c.laneIdx != null ? c.laneIdx : 0;
            c.lane = ot.lat; c.laneIdx = ot.idx;   // pull into an adjacent lane (same-dir, or oncoming for a reckless chicken-pass) to pass
            c._rageBoost = (c.baseV || 8) * (angry ? 0.6 : 0.3);
            c.baseV = (c.baseV || 8) + c._rageBoost;
            c.blockedT = 0;
            if (angry) {
              c.reckless = true;
              honkAt(c);
              // (no toast — the horn + swerve ARE the road rage)
            }
          }
        }
      } else {
        c.blockedT = Math.max(0, c.blockedT - dt * 2 * slice);
      }
      // wind the overtake back down so the car settles into its normal lane/cruise.
      if ((c._rageT || 0) > 0) {
        c._rageT -= dt * slice;
        if (c._rageT <= 0) {
          if (c._rageBoost) { c.baseV = Math.max(2, (c.baseV || 8) - c._rageBoost); c._rageBoost = 0; }
          // pull back into our own lane after passing
          if (c._prevLane != null) { c.lane = c._prevLane; c.laneIdx = c._prevLaneIdx; c._prevLane = null; }
        }
      }
    }
  });

  /* ============================================================
     EMERGENCY VEHICLES — real fleet bodies (city/emergencykit.js) that drive to incidents.
       AMBULANCE  → a body on the ground. WHO DECIDES which body: under
                    EMS_RESPONSE, city/morgue.js. This file keeps everything
                    that makes an ambulance an ambulance — the road router,
                    the kerb park, the siren, the lightbar, the fact that it
                    is a real registered stealable CBZ.cityCars record — and
                    stops being the dispatcher. It had to: its own scan
                    grabbed ONE body at a time with no clustering, no staging
                    against a live firefight, and no idea whether the player
                    had witnessed the death, and its 3.5 s "work" beat expired
                    long before any crew could load anybody.
       FIRE TRUCK → a burning car (extinguishes it if it reaches it in time;
                    otherwise works the smoking scene afterward). Unchanged —
                    this file remains its only dispatcher.
     Bodies through CBZ.cityMakeCar (merged, LOD, instanced), a hard cap, culling.
  ============================================================ */
  // 2 ambulances, not 1: the morgue clusters deaths, so one unit already
  // serves a whole scene — the second exists so a second incident across town
  // is not queued behind a shootout's clean-up. (Owner's cap: 2-3.)
  const EMG_MAX = { ambulance: 2, firetruck: 1 };
  // Gang City and the islands (CBZ.economyMode): the street systems' worlds
  function emgOn() { return !!g && (CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city"); }
  function morgueOwnsEms() {
    return !!(CBZ.CONFIG && CBZ.CONFIG.EMS_RESPONSE !== false && CBZ.morgueUnitScene);
  }
  const emg = [];
  let emgScanT = 0;

  /* THE BODIES are city/emergencykit.js's — a Type III ambulance (an E-450
     cutaway cab and a 14 ft module) and a custom-cab pumper — built by the
     same CBZ.cityMakeCar pipeline as every car in the city: merged into its
     material buckets, doors baked, far LOD, instanced when parked, a driver
     in the seat. This file used to stack ~60 scaled unit cubes per truck on a
     5.4 m "van" footprint; that is gone. A unit here is that cityCars record
     with the dispatch state written onto it (one identity, as before). */
  function emgModel(kind) {
    const EK = CBZ.emergencyKit;
    return (EK && EK.models && EK.models[kind]) || null;
  }
  // the unit's light rig (police_lightbar / lb_red / lb_blue / lb_mid), found
  // once the body exists; false = a body with no rig (never searched again)
  function emgBar(e) {
    if (e._emgBar == null && !e._deferred && CBZ.emergencyKit) e._emgBar = CBZ.emergencyKit.barOf(e.group) || false;
    return e._emgBar || null;
  }

  // Is (x,z) off the downtown grid (outside its box by more than a road)?
  // The grid router below only knows the downtown's avenue lines.
  function offDowntown(A, x, z) {
    const m = A.ROAD || 18;
    return A.minX != null && (x < A.minX - m || x > A.maxX + m || z < A.minZ - m || z > A.maxZ + m);
  }
  // OUT IN THE WORLD (a metro street, a town, a mini-city): the unit comes up
  // the real road nearest the scene, starting ~150 m back along it, instead of
  // from the end of a random road that could be kilometres away (and then
  // being steered by the downtown's grid lines and clamped to its edge).
  // Returns {road, dir, sx, sz, along} or null.
  const _emgNear = [];
  // the stretch of a record its asphalt covers, from its middle: past the start of a bend it runs on over grass
  function deckSpan(r, pad) {
    const m = r.vertical ? r.z : r.x, h = r.len / 2;
    return [Math.max(-h, r.deckLo != null ? r.deckLo - m : -h) + pad, Math.min(h, r.deckHi != null ? r.deckHi - m : h) - pad];
  }
  function roadApproach(A, tx, tz) {
    if (!CBZ.roadsNear) return null;
    const list = CBZ.roadsNear(tx, tz, 140, _emgNear);
    let best = null, bd = 1e9;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || r.elevated || !Number.isFinite(r.len) || r.len < 60) continue;
      if (CBZ.roadOpen && !CBZ.roadOpen(r)) continue;
      const along = r.vertical ? tz - r.z : tx - r.x, perp = Math.abs(r.vertical ? tx - r.x : tz - r.z);
      const s = deckSpan(r, 6); if (along < s[0] || along > s[1]) continue;
      if (perp < bd) { bd = perp; best = r; }
    }
    if (!best || bd > 140) return null;
    const r = best, ta = r.vertical ? tz - r.z : tx - r.x, span = deckSpan(r, 4), on = function (a) { return Math.max(span[0], Math.min(span[1], a)); };
    // start 150 m back on whichever side has the road for it (the longer side)
    let sa = on(ta + (ta > 0 ? -150 : 150));
    // never materialise in plain view of the player: take the other side
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam && CBZ.roadInView) {
      const px = r.vertical ? r.x : r.x + sa, pz = r.vertical ? r.z + sa : r.z;
      if (Math.hypot(px - cam.x, pz - cam.z) < 140 && CBZ.roadInView(px, pz)) sa = on(ta + (ta > 0 ? 150 : -150));
    }
    const dir = ta >= sa ? 1 : -1;
    const lane = laneOffset(r, dir, 0);
    return { road: r, dir: dir, along: ta,
             sx: r.vertical ? r.x + lane : r.x + sa, sz: r.vertical ? r.z + sa : r.z + lane };
  }

  /* THE ISLANDS (world/island_town.js: no grid, a town of straight runs).
     A unit rolls out of its own station (world/island_emergency.js: the
     fire station's engine bay, the hospital's ambulance bay), on the road
     in front of its door, and drives the island's streets to the scene:
     a route of road records, turning at each junction (steerEmergency).
     No station on the island, or one in plain view of you: it comes up the
     road nearest the scene from out of sight, as out in the world. */
  function nearestRoad(A, x, z, pad) {
    let best = null, bd = 1e9;
    for (const r of A.roads || []) {
      const along = r.vertical ? z - r.z : x - r.x, perp = Math.abs(r.vertical ? x - r.x : z - r.z);
      if (Math.abs(along) > r.len / 2 - (pad || 0)) continue;
      if (perp < bd) { bd = perp; best = r; }
    }
    return best && bd < 40 ? best : null;
  }
  function crosses(a, b) {
    if (a.vertical === b.vertical) return false;
    const v = a.vertical ? a : b, h = a.vertical ? b : a;
    return Math.abs(v.x - h.x) <= h.len / 2 + 1 && Math.abs(h.z - v.z) <= v.len / 2 + 1;
  }
  function roadRoute(A, from, to) {
    if (from === to) return [from];
    const R = A.roads || [], prev = new Map([[from, null]]), q = [from];
    while (q.length) {
      const r = q.shift();
      if (r === to) break;
      for (const o of R) if (!prev.has(o) && crosses(r, o)) { prev.set(o, r); q.push(o); }
    }
    if (!prev.has(to)) return null;
    const out = [];
    for (let r = to; r; r = prev.get(r)) out.unshift(r);
    return out;
  }
  function alongOf(r, x, z) { return r.vertical ? z - r.z : x - r.x; }
  // the along coordinate this leg of a route runs to: the next junction, or
  // (the last leg) the point abreast of the scene
  function legGoal(e, tx, tz) {
    const rr = e.road, R = e.route;
    if (R && e.routeI < R.length - 1) { const n = R[e.routeI + 1]; return alongOf(rr, n.vertical ? n.x : rr.x, n.vertical ? rr.z : n.z); }
    return alongOf(rr, tx, tz);
  }
  function stationStart(A, kind, tx, tz) {
    const EM = CBZ.islandEmergency;
    const st = EM && EM.station ? EM.station(kind === "firetruck" ? "fire" : "ambulance") : null;
    if (!st) return null;
    const r0 = nearestRoad(A, st.x, st.z, 6), r1 = nearestRoad(A, tx, tz, 3);
    if (!r0 || !r1) return null;
    const route = roadRoute(A, r0, r1);
    if (!route) return null;
    const lim = r0.len / 2 - 4;
    const sa = Math.max(-lim, Math.min(lim, alongOf(r0, st.x, st.z)));
    const probe = { road: r0, route: route, routeI: 0 };
    const ga = legGoal(probe, tx, tz);
    const dir = ga >= sa ? 1 : -1, lane = laneOffset(r0, dir, 0);
    const sx = r0.vertical ? r0.x + lane : r0.x + sa, sz = r0.vertical ? r0.z + sa : r0.z + lane;
    // a truck does not appear out of nothing in front of you
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam && CBZ.roadInView && Math.hypot(sx - cam.x, sz - cam.z) < 140 && CBZ.roadInView(sx, sz)) return null;
    return { road: r0, dir: dir, sx: sx, sz: sz, route: route };
  }

  /* PARKED AT ITS STATION (the islands, world/island_emergency.js): a real
     unit standing in the station's bay, enterable and stealable like any
     car, until a call comes; then it is the one that rolls out. */
  const parked = [];
  CBZ.cityEmergencyPark = function (kind, x, z, heading) {
    if (!emgOn() || !CBZ.cityMakeCar) return null;
    const model = emgModel(kind); if (!model) return null;
    let e = null;
    try { e = CBZ.cityMakeCar(x, z, heading, Math.abs(Math.cos(heading)) > 0.7, model, 0.2); } catch (er) { e = null; }
    if (!e) return null;
    e.ai = false; e.v = 0; e.baseV = 0; e._persist = true; e._emergency = kind; e.kind = kind;
    e.state = "parked"; e.heading = heading; e._parkedUnit = true;
    parked.push(e);
    return e;
  };
  CBZ.cityEmergencyUnpark = function (e) {
    const i = parked.indexOf(e); if (i < 0) return;
    parked.splice(i, 1);
    if (!e.player && !e.stolen) despawnEmergency(e);
  };
  // the parked unit of that kind on this street, ready to roll
  function takeParked(A, kind) {
    for (let i = 0; i < parked.length; i++) {
      const e = parked[i];
      if (e.kind !== kind || e.dead || e._reap || e.player || e.stolen || !e.group || !e.group.parent) continue;
      if (A.root && !CBZ.islandTownUnder(e, A.root)) continue;
      parked.splice(i, 1);
      e._parkedUnit = false;
      return e;
    }
    return null;
  }
  function rollOut(e, A, tx, tz) {
    const r0 = nearestRoad(A, e.pos.x, e.pos.z, 4), r1 = nearestRoad(A, tx, tz, 3);
    const route = r0 && r1 ? roadRoute(A, r0, r1) : null;
    if (!route) return false;
    e.road = r0; e.route = route; e.routeI = 0;
    const ga = legGoal(e, tx, tz), pa = alongOf(r0, e.pos.x, e.pos.z);
    e.roadDir = ga >= pa ? 1 : -1;
    e.tx = tx; e.tz = tz; e.v = 0;
    e.state = "drive"; e.t = 0; e.beaconT = Math.random() * 2; e.siren = 0; e.target = null;
    e.cx = null; e.cz = null; e.stuckT = 0; e.ai = false; e._emgBar = null; e.grp = e.group;
    emg.push(e);
    return true;
  }

  /* DOWNTOWN, WHERE A UNIT COMES FROM. It was the far end of a road drawn from every road
     there is, and since the map has a metro and highways that was six kilometres off: it was
     called at once and nobody ever saw it. An ambulance leaves from the street its hospital
     stands in, if that is within KM; any other unit from 260 m or so away. On an avenue of
     the grid (that is what steers it), and never into being before your eyes. */
  const KM = 1000;
  function downtownStart(A, kind, tx, tz) {
    const m = A.ROAD || 18, inside = (x, z) => x > A.minX - m && x < A.maxX + m && z > A.minZ - m && z < A.maxZ + m, cam = CBZ.camera && CBZ.camera.position; let H = null, hd = KM, best = null, bs = 1e9;
    if (kind === "ambulance") for (const S of [A.shopLots, A.lots]) for (const l of S || []) if (l && l.kind === "hospital" && !l.demolished && l.building) { const d = Math.hypot(l.cx - tx, l.cz - tz); if (d < hd) { hd = d; H = l; } }
    for (const r of A.roads) {
      if (!r || r.elevated || !(r.len >= 60) || (CBZ.roadOpen && !CBZ.roadOpen(r))) continue; const lim = r.len / 2 - 6, c = r.vertical ? tz - r.z : tx - r.x, h0 = H ? (r.vertical ? H.cz - r.z : H.cx - r.x) : 0, L = H ? [h0, h0 + 14, h0 - 14, h0 + 30, h0 - 30] : [c - 260, c + 260, 0];
      for (let s of L) {
        s = Math.max(-lim, Math.min(lim, s)); const x = r.vertical ? r.x : r.x + s, z = r.vertical ? r.z + s : r.z; if (!inside(x, z)) continue; const d = Math.hypot(x - tx, z - tz); if (d < (H ? 40 : 120)) continue;
        if (cam && CBZ.roadInView && Math.hypot(x - cam.x, z - cam.z) < 160 && CBZ.roadInView(x, z)) continue;
        const k = H ? Math.hypot(x - H.cx, z - H.cz) : Math.abs(d - 260); if (k >= bs) continue; const dir = c >= s ? 1 : -1, lane = laneOffset(r, dir, 0);
        // (whoever left his car at the hospital's kerb: it stood behind it with the siren on and never left)
        const X = r.vertical ? r.x + lane : x, Z = r.vertical ? z : r.z + lane; if ((CBZ.cityCars || []).some((q) => q.pos && !q.dead && Math.abs(r.vertical ? q.pos.x - X : q.pos.z - Z) < 2.8 && Math.abs(r.vertical ? q.pos.z - Z : q.pos.x - X) < 10)) continue;
        bs = k; best = { road: r, dir: dir, sx: r.vertical ? r.x + lane : x, sz: r.vertical ? z : r.z + lane };
      }
    }
    return best;
  }
  function spawnEmergency(kind, tx, tz) {
    const A = streetArena(); if (!A || !CBZ.cityMakeCar) return null;
    const model = emgModel(kind); if (!model) return null;
    const isle = !!A.noGrid;
    // the islands: the unit standing at the station drives out first
    if (isle) {
      const u = takeParked(A, kind);
      if (u) { if (rollOut(u, A, tx, tz)) return u; despawnEmergency(u); }
    }
    // DOWNTOWN: the engine standing in Engine Co. 7's bay (city/firehouse.js)
    // is the one that answers. It leaves from the street in front of its door
    // when nobody is watching the station (it does not drive itself out of
    // the bay past you); its bay is refilled the same way later.
    if (!isle && kind === "firetruck" && CBZ.cityFirehouseExit && !offDowntown(A, tx, tz)) {
      for (let i = 0; i < parked.length; i++) {
        const u = parked[i];
        if (!u._firehouse || u.kind !== kind || u.dead || u._reap || u.player || u.stolen || !u.group || !u.group.parent) continue;
        const X = CBZ.cityFirehouseExit(u);
        if (!X) break;
        const cam = CBZ.camera && CBZ.camera.position;
        if (cam && Math.hypot(u.pos.x - cam.x, u.pos.z - cam.z) < 140 && CBZ.roadInView && (CBZ.roadInView(u.pos.x, u.pos.z) || CBZ.roadInView(X.x, X.z))) break;
        parked.splice(i, 1); u._parkedUnit = false;
        u.pos.x = X.x; u.pos.z = X.z; u.heading = X.heading;
        if (u.group) { u.group.position.x = X.x; u.group.position.z = X.z; }
        if (rollOut(u, A, tx, tz)) return u;
        despawnEmergency(u);
        break;
      }
    }
    const ap = isle ? (stationStart(A, kind, tx, tz) || roadApproach(A, tx, tz)) : offDowntown(A, tx, tz) ? roadApproach(A, tx, tz) : null;
    if (isle && !ap) return null;                 // no road reaches it: nobody drives through the houses
    // downtown: off the avenue nearest its hospital, or two streets away
    const dt = ap ? null : downtownStart(A, kind, tx, tz), r = ap ? ap.road : dt ? dt.road : A.roads[(Math.random() * A.roads.length) | 0];
    const dir = ap ? ap.dir : dt ? dt.dir : (Math.random() < 0.5 ? 1 : -1);
    const lane = laneOffset(r, dir, 0);   // emergency runs the inner lane
    let sx, sz;
    if (ap || dt) { sx = (ap || dt).sx; sz = (ap || dt).sz; }
    else if (r.vertical) { sx = r.x + lane; sz = r.z - dir * (r.len / 2 - 4); }
    else { sx = r.x - dir * (r.len / 2 - 4); sz = r.z + lane; }
    const heading = r.vertical ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    let e = null;
    try { e = CBZ.cityMakeCar(sx, sz, heading, !!r.vertical, model, 0.2); } catch (er) { e = null; }
    if (!e) return null;
    // the dispatch state, on the car record itself
    e.kind = kind; e.grp = e.group;
    e.tx = tx; e.tz = tz; e.heading = heading; e.v = 0;
    e.state = "drive"; e.t = 0; e.beaconT = Math.random() * 2; e.siren = 0; e.target = null;
    e.cx = null; e.cz = null; e.stuckT = 0; e.give = dt ? 14 + Math.hypot(sx - tx, sz - tz) / 9 : 0;
    // road-bound unit (an off-grid scene): it drives THIS record, in lane
    e.road = ap ? ap.road : null; e.roadDir = ap ? ap.dir : 0;
    e.route = ap && ap.route ? ap.route : null; e.routeI = 0;
    // the bespoke dispatch AI below keeps the wheel while it is on duty
    // (ai false: vehicles.js's lane AI never fights it), and a traffic reset
    // never reaps a unit mid-call (despawnEmergency owns its teardown)
    e.ai = false; e._persist = true; e._emergency = kind;
    e._emgBar = null;
    emg.push(e);
    return e;
  }

  function despawnEmergency(e) {
    if (e._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(e);
    const grp = e.group || e.grp;
    if (grp && grp.parent) grp.parent.remove(grp);
    // dispose what is this car's own (the body's geometries and fleet
    // materials are _shared templates; a respray's paint clone is not)
    if (grp) grp.traverse(function (o) {
      if (o.isSprite) return;
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) o.geometry.dispose();
      const m = o.material;
      if (Array.isArray(m)) m.forEach(function (x) { if (x && !x._shared && x.dispose) x.dispose(); });
      else if (m && !m._shared && m.dispose) m.dispose();
    });
    // drop the cityCars registration with the truck, or a ghost record keeps
    // colliding/getting offered as enterable
    if (CBZ.cityCars) { const ci = CBZ.cityCars.indexOf(e); if (ci >= 0) CBZ.cityCars.splice(ci, 1); }
  }
  // stolen units: no longer dispatch-driven (vehicles.js owns them as ordinary
  // cars), but their beacons keep flashing — a lit-up stolen ambulance IS the joke.
  const stolenEmg = [];
  CBZ.cityEmergencyReset = function () {
    for (let i = emg.length - 1; i >= 0; i--) despawnEmergency(emg[i]);
    emg.length = 0;
    for (let i = parked.length - 1; i >= 0; i--) if (!parked[i].player) despawnEmergency(parked[i]);
    parked.length = 0;
    // stolen units: despawn any the player ISN'T currently driving (they're
    // cityCars records — but persist:true means clearCars won't reap them, so
    // this reset owns their teardown). A player-driven one stays with the
    // player; vehicles.js owns that lifecycle from here.
    for (let i = stolenEmg.length - 1; i >= 0; i--) { const e = stolenEmg[i]; if (!e.player) despawnEmergency(e); }
    stolenEmg.length = 0;
    for (let i = liveHonks.length - 1; i >= 0; i--) { const s = liveHonks[i].s; if (s && s.parent) s.parent.remove(s); }
    liveHonks.length = 0;
  };

  function countKind(kind) { let n = 0; for (const e of emg) if (e.kind === kind) n++; return n; }

  // THE UNITS ON DUTY, read-only. medics.js needs to know a van is parked and
  // working before it can step a crew out of one, and city/morgue.js needs to
  // hold a scene against the unit it dispatched. Handing back the live array
  // (never a copy) keeps the record identity — the ambulance IS a cityCars
  // record — so a consumer can compare against e.player/e.dead/e.state exactly
  // as this file does. Nobody outside owns the lifecycle; despawnEmergency
  // still does.
  CBZ.cityEmergencyUnits = function () { return emg; };
  // a unit somebody else drives for a while (city/rescue.js: you are lying in it); given back, it drives off as after any call
  CBZ.cityEmergencyLend = function (e, on) {
    if (!e || e.dead) return;
    e._lent = !!on; if (on) return;
    const i = stolenEmg.indexOf(e); if (i < 0) return;
    stolenEmg.splice(i, 1); e.ai = false; e._routeDrive = null; e.npcDriver = null; e.road = null; e.target = null; e.state = "leave"; e.t = 0; emg.push(e);
  };
  CBZ.cityEmergencyParked = function () { return parked; };

  function incidentTarget(kind, x, z, opts) {
    opts = opts || {};
    return {
      pos: { x: x, y: opts.y || 0, z: z },
      dead: kind === "ambulance",
      collected: false, culled: false,
      _onFire: kind === "firetruck", _smoking: kind === "firetruck",
      _exploded: false, _majorIncident: true, _emgClaimed: true,
    };
  }

  // Public 911-style dispatch for systems whose incident is not represented by
  // an ordinary burning-car/dead-ped record (notably an aircraft into a tower).
  // Re-task the existing unit when the hard cap is occupied; a major impact
  // must not be ignored because one engine was finishing a minor car fire.
  CBZ.cityDispatchEmergencyAt = function (kind, x, z, opts) {
    if (kind !== "firetruck" && kind !== "ambulance") return null;
    if (!emgOn() || !streetArena()) return null;
    // RE-TASK ONLY WHAT IS ACTUALLY FREE. This loop used to grab the first unit
    // of the right kind, full stop — which was harmless while the cap was ONE
    // and this was the only dispatcher, and is not now: a second call would
    // walk an ambulance off a scene where a crew was mid-carry, leaving two
    // paramedics standing over a body next to nothing. A unit committed to a
    // city/morgue.js scene is skipped in favour of spawning a fresh one, and is
    // only ever stolen as the LAST resort (below), so the old "a major impact
    // must not be ignored because one truck was busy" contract still holds.
    let e = null, busy = null;
    for (let i = 0; i < emg.length; i++) {
      const u = emg[i];
      if (!u || u.kind !== kind || u.player || u.dead) continue;
      if (u._morgueScene) { if (!busy) busy = u; continue; }
      e = u; break;
    }
    const target = incidentTarget(kind, x, z, opts);
    if (!e && countKind(kind) < (EMG_MAX[kind] || 1)) e = spawnEmergency(kind, x, z);
    if (!e && busy) {                       // at the cap and every unit is on a scene
      if (CBZ.morgueReleaseUnit) CBZ.morgueReleaseUnit(busy);
      busy._morgueScene = null;
      e = busy;
    }
    if (!e) return null;
    if (e.target) e.target._emgClaimed = false;
    e.target = target; e.tx = x; e.tz = z; e.state = "drive"; e.t = 0; e.stuckT = 0;
    // (one called from across town needs the time for the way: it turned back after 28 s, and nobody came)
    e.give = Math.max(e.give || 0, 14 + Math.hypot(e.pos.x - x, e.pos.z - z) / 6);
    return e;
  };

  CBZ.cityReportMajorIncident = function (x, y, z, opts) {
    opts = opts || {};
    const fire = CBZ.cityDispatchEmergencyAt("firetruck", x, z, { y: y });
    const ambulance = CBZ.cityDispatchEmergencyAt("ambulance", x, z, { y: y });
    CBZ.cityLastMajorIncident = {
      kind: opts.kind || "aircraft-impact", x: x, y: y, z: z,
      severity: opts.severity || 1, fireDispatched: !!fire, ambulanceDispatched: !!ambulance,
      at: g.elapsed || 0,
    };
    if (CBZ.cityEvent) {
      try {
        CBZ.cityEvent("disaster", {
          label: "Major aircraft impact", panic: 12 + 8 * (opts.severity || 1),
          damage: 8 + 8 * (opts.severity || 1), fire: 1, emergency: 18,
          confidence: -4,
        }, { throttle: 4 });
      } catch (e) {}
    }
    return CBZ.cityLastMajorIncident;
  };

  // find a fresh body that has nobody responding yet
  function findBodyIncident() {
    const peds = CBZ.cityPeds; if (!peds) return null;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!(p.dead && !p.collected && !p.culled)) continue;
      if (p._emgClaimed) continue;
      // only roll for ones that have been down a moment (not mid-combat chaos)
      if ((p.deadT || 0) < 2) continue;
      return p;
    }
    return null;
  }
  // find a burning / freshly-wrecked car nobody's responding to
  function findFireIncident() {
    const cars = CBZ.cityCars; if (!cars) return null;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.player) continue;
      if (c._emgClaimed || !here(c)) continue;
      if (c._onFire || (c._smoking && (c.engineHp != null && c.engineHp < 30))) return c;
    }
    return null;
  }

  function dispatchScan() {
    // gate by wanted level a touch: in a hot pursuit the streets are chaos and
    // a slow truck just gets in the way — but still respond to fires.
    if (countKind("firetruck") < EMG_MAX.firetruck) {
      const f = findFireIncident();
      if (f) {
        const e = spawnEmergency("firetruck", f.pos.x, f.pos.z);
        if (e) { e.target = f; f._emgClaimed = true; }   // (no toast — the siren announces it)
      }
    }
    // AMBULANCES: the morgue is the dispatcher when it is live (it clusters,
    // it prioritises what you actually witnessed, and it STAGES against a hot
    // scene). Two dispatchers fighting over one body is how you get a truck
    // that turns around at the kerb, so this scan stands down entirely rather
    // than being merged. Degrade-safe: no morgue.js → the original scan runs.
    if (!morgueOwnsEms() && countKind("ambulance") < EMG_MAX.ambulance) {
      const b = findBodyIncident();
      if (b) {
        const e = spawnEmergency("ambulance", b.pos.x, b.pos.z);
        if (e) { e.target = b; b._emgClaimed = true; }   // (no toast — the siren announces it)
      }
    }
  }

  // nearest road grid line to a coordinate (arena.xLines/zLines are the
  // centre-lines of every avenue / cross-street)
  function nearestLine(lines, v) {
    let best = lines[0];
    for (let i = 1; i < lines.length; i++) if (Math.abs(lines[i] - v) < Math.abs(best - v)) best = lines[i];
    return best;
  }

  // ---- ROAD ROUTER + WALL CONTRACT (root-cause fix, user-filmed) -----------
  // steerEmergency used to beeline at the incident along arbitrary dominant-axis
  // legs with NO collider resolution at all — ambulances/fire trucks drove
  // straight through buildings to mid-block scenes. Now:
  //   • the goal is snapped to the CURB — the nearest point ON the road grid to
  //     the scene (real ambulances park outside),
  //   • the route follows actual road lines (cross-street → avenue → curb)
  //     instead of cutting the block diagonal,
  //   • the hull resolves against CBZ.colliders through the SAME oriented path
  //     every driven car uses (vehicles.js cityCollideVehicle: body circle +
  //     front probe), so a wall is a wall even when the steering is wrong,
  //   • a truck that still gets pinned (wreck in the lane, blocked street)
  //     accrues e.stuckT — the drive state parks it at the curb instead of
  //     letting it grind through geometry.
  function steerEmergency(e, dt, A) {
    const tx = e.tx, tz = e.tz;
    const dx = tx - e.pos.x, dz = tz - e.pos.z;
    const dist = Math.hypot(dx, dz);
    // CURB GOAL: nearest point on the road grid to the scene
    let cx = tx, cz = tz, curbVert = false;
    const onGrid = !e.road && !!(A.xLines && A.xLines.length && A.zLines && A.zLines.length);
    if (onGrid) {
      const xl = nearestLine(A.xLines, tx), zl = nearestLine(A.zLines, tz);
      if (Math.abs(tx - xl) <= Math.abs(tz - zl)) { cx = xl; cz = tz; curbVert = true; }
      else { cx = tx; cz = zl; curbVert = false; }
    }
    e.cx = cx; e.cz = cz;
    // this frame's aim point: a 3-leg Manhattan route along real roads
    // (steering round something it is off the line, not off the street: city/roadsense.js thread)
    const near = 2.5 + Math.abs(e._off || 0);
    let aimX, aimZ;
    if (e.road) {
      // A ROUTE (the islands): at the junction with the next road of it, turn
      // onto that road, heading for the junction after (or the scene)
      if (e.route && e.routeI < e.route.length - 1) {
        const ja = legGoal(e, tx, tz), pa0 = alongOf(e.road, e.pos.x, e.pos.z);
        if (Math.abs(ja - pa0) < 3.5) {
          e.routeI++; e.road = e.route[e.routeI];
          const ga = legGoal(e, tx, tz), pa1 = alongOf(e.road, e.pos.x, e.pos.z);
          e.roadDir = ga >= pa1 ? 1 : -1;
        }
      }
      const via = !!(e.route && e.routeI < e.route.length - 1);
      // ROAD-BOUND: keep the lane of its own record and run to the point on it
      // abreast of the target (the kerb there); past the record's end, stop.
      const rr = e.road, lane = laneOffset(rr, e.roadDir, 0), sp = deckSpan(rr, 3), on = (a) => Math.max(sp[0], Math.min(sp[1], a));
      const ta = via ? legGoal(e, tx, tz) : on(rr.vertical ? tz - rr.z : tx - rr.x);
      cx = rr.vertical ? rr.x + lane : rr.x + ta; cz = rr.vertical ? rr.z + ta : rr.z + lane;
      // (a junction on the way is not the kerb it parks at)
      e.cx = via ? null : cx; e.cz = via ? null : cz;
      e._legX = cx; e._legZ = cz;
      // aim a few metres ahead along the lane (steady heading), or at the kerb once close
      const pa = rr.vertical ? e.pos.z - rr.z : e.pos.x - rr.x;
      const ahead = on(pa + e.roadDir * 12);
      const useCurb = (ta - pa) * e.roadDir < 12;
      aimX = useCurb ? cx : (rr.vertical ? rr.x + lane : rr.x + ahead);
      aimZ = useCurb ? cz : (rr.vertical ? rr.z + ahead : rr.z + lane);
    } else if (!onGrid) {
      // no grid (shouldn't happen in city) — old dominant-axis fallback
      if (Math.abs(dx) > Math.abs(dz) + 2) { aimX = tx; aimZ = e.pos.z; }
      else if (Math.abs(dz) > Math.abs(dx) + 2) { aimX = e.pos.x; aimZ = tz; }
      else { aimX = tx; aimZ = tz; }
    } else if (curbVert) {
      // curb sits on the avenue x=cx → run a cross-street over, then the avenue
      if (Math.abs(e.pos.x - cx) > near) {
        const zr = nearestLine(A.zLines, e.pos.z);
        if (Math.abs(e.pos.z - zr) > near) { aimX = e.pos.x; aimZ = zr; }   // get onto a cross-street
        else { aimX = cx; aimZ = zr; }                                     // run it to the avenue
      } else { aimX = cx; aimZ = cz; }                                     // run the avenue to the curb
    } else {
      // curb sits on the cross-street z=cz → run an avenue over, then the street
      if (Math.abs(e.pos.z - cz) > near) {
        const xr = nearestLine(A.xLines, e.pos.x);
        if (Math.abs(e.pos.x - xr) > near) { aimX = xr; aimZ = e.pos.z; }   // get onto an avenue
        else { aimX = xr; aimZ = cz; }                                     // run it to the street
      } else { aimX = cx; aimZ = cz; }                                     // run the street to the curb
    }
    // OUT OF ITS BAY FIRST (world/island_emergency.js: a unit that stood in a
    // fire station's engine bay): straight out of the door, at a crawl, to
    // the street's near lane before it takes its own; never across the jambs.
    // (A unit nowhere near its bay, driven off and left, forgets it.)
    let outOfBay = false;
    if (e._bayExit) {
      const bd = Math.hypot(e._bayExit.x - e.pos.x, e._bayExit.z - e.pos.z);
      if (bd < 2 || bd > 40) e._bayExit = null;
      else { aimX = e._bayExit.x; aimZ = e._bayExit.z; outOfBay = true; }
    }
    const T0 = e._thread; e._thread = null;
    if (CBZ.road && !outOfBay && (e.state === "drive" || e.state === "leave") && dist > 12) {
      // (only while what it is after lies ahead of it: called back for somebody behind, it turns round first)
      const hx = Math.round(Math.sin(e.heading)), hz = Math.round(Math.cos(e.heading)), run = (aimX - e.pos.x) * hx + (aimZ - e.pos.z) * hz;
      if (Math.abs(hx) + Math.abs(hz) === 1 && run > 9) {
        const T = e._thread = CBZ.road.thread(e, { x: aimX, z: aimZ }, dt, e.kind === "ambulance" && T0 && T0.men ? 60 : 22)          /* (over the kerb round cars; not round somebody who lies there: its people get out) */, nose = e.v < 2 ? 2.6 : e.v < 5 ? 4.5 : 9;
        aimX = (hx ? e.pos.x + hx * nose : aimX) + hz * T.off; aimZ = (hz ? e.pos.z + hz * nose : aimZ) - hx * T.off;
      }
    }
    const adx = aimX - e.pos.x, adz = aimZ - e.pos.z;
    const want = Math.atan2(adx, adz);
    e.heading = CBZ.lerpAngle ? CBZ.lerpAngle(e.heading, want, 1 - Math.pow(0.0009, dt * Math.min(1, Math.abs(e.v || 0) / 4))) : want;          // (wheels turn a van that rolls: never on the spot)
    // emergency vehicles roll fast — they have right of way (ignore the lights)
    let topV = Math.max(11, (TR().cruise ? TR().cruise[1] : 12) * 1.3);
    // a road-bound unit rolls up to its kerb point instead of overshooting it
    if (e.road && e.state === "drive") topV = Math.min(topV, (e.cx == null ? 6 : 2) + Math.hypot(e._legX - e.pos.x, e._legZ - e.pos.z) * 0.6);
    if (outOfBay) topV = Math.min(topV, 5);
    // ...but it stops for people as everybody does (city/roadsense.js), and finds its way between
    // the cars: they draw to the kerb for it, it threads what is left
    if (CBZ.road) {
      const W = CBZ.road.way(e); if (W) topV = Math.min(topV, W.cap); CBZ.road.shoo(e, W, dt);
      // ...and it ARRIVES: its nose stops two and a half metres short of whoever it was called for,
      // where it used to be "there" at six metres and twelve metres a second
      if (e.state === "drive" && !(e.route && e.routeI < e.route.length - 1)) topV = Math.min(topV, Math.sqrt(9 * Math.max(0, dist - CBZ.road.half(e).l - 2.5)) + 0.4);
      if (dist > 12 && !outOfBay && e._thread) topV = Math.min(topV, Math.max(e._thread.free > e._thread.gap + 6 && e._thread.gap > 0.5 ? 1.4 : 0, (e._thread.gap - 1.6) * 1.1));
    }
    // nose against something with the way free beside it: back a length, and out
    if (CBZ.road && (e.state === "drive" || e.state === "leave") && CBZ.road.backs(e, dt)) e._revT = 1.9;
    if (e._revT > 0) { e._revT -= dt; topV = -3; } else if (!e._thread && e._off) e._off *= Math.pow(0.2, dt);
    e.v += Math.max(-26 * dt, Math.min(14 * dt, topV - e.v));
    const px = e.pos.x, pz = e.pos.z;
    e.pos.x += Math.sin(e.heading) * e.v * dt;
    e.pos.z += Math.cos(e.heading) * e.v * dt;
    // WALLS ARE WALLS: the same oriented resolution every driven car gets
    if (CBZ.cityCollideVehicle) CBZ.cityCollideVehicle(e);
    else if (CBZ.collide) CBZ.collide(e.pos, 1.3);
    if (A.clampToCity && !e.road) A.clampToCity(e.pos, 1.6);   // a road-bound unit is out past the downtown
    // pinned against geometry? (commanded a real step, the body barely moved)
    const stepped = Math.hypot(e.pos.x - px, e.pos.z - pz);
    if (e.v > 2 && stepped < e.v * dt * 0.35) { e.stuckT = (e.stuckT || 0) + dt; e.v *= Math.pow(0.05, dt); }
    else e.stuckT = Math.max(0, (e.stuckT || 0) - dt * 2);
    // out in the world the ground is not the downtown's y = 0 plane
    const gy = e.road && CBZ.cityCarGroundY ? (+CBZ.cityCarGroundY(e.pos.x, e.pos.z, null, e) || 0) : 0;
    e.grp.position.set(e.pos.x, gy, e.pos.z);
    e.grp.rotation.y = e.heading;
    return dist;
  }

  // ---- EMERGENCY VEHICLES ARE SOLID -----------------------------------------
  // They live in their own list (not cityCars), so the normal car↔player pass
  // never saw them: ambulances and fire trucks phased straight through you on
  // foot AND through your car (user-filmed). Same treatment as every other
  // vehicle now: an oriented-box push-out, a real run-down when they're moving,
  // and a shove + bleed-off when they meet your car.
  let emgRunCD = 0;
  function emgCollide(e, dt) {
    emgRunCD -= dt;
    const P = CBZ.player;
    if (!P || P.dead) return;
    const speed = Math.abs(e.v || 0);
    if (!P.driving) {
      emgFootPush(e, speed);
      return;
    }
    // every unit is a real cityCars record: vehicles.js resolveCars owns
    // truck-vs-car separation and crashes (a hand-rolled push here would
    // double-shove the player's car every frame)
  }
  function emgFootPush(e, speed) {
    const P = CBZ.player;
    {
      const dm = e.dims || {};
      const hw = (dm.width || 2.2) / 2 + (P.radius || 0.45), hl = (dm.length || 5.4) / 2 + (P.radius || 0.45);
      const s = Math.sin(e.heading), c = Math.cos(e.heading);
      const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) return;
      const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
      // out of the truck's box through the one mover (systems/bodymove.js):
      // never shoved through the wall behind you
      let mx, mz;
      if (px < pz) { const d = lx >= 0 ? px : -px; mx = d * c; mz = -d * s; }
      else { const d = lz >= 0 ? pz : -pz; mx = d * s; mz = d * c; }
      if (CBZ.bodyMove) CBZ.bodyMove(P, mx, 0, mz, FOOT_PUSH_O);
      else { P.pos.x += mx; P.pos.z += mz; }
      if (speed > 6 && emgRunCD <= 0) {
        emgRunCD = 0.9;
        // "firetruck" stays ONE word on purpose: killfeed.js buckets a death by
        // matching the cause string, and its earlier /\bfire\b/ test would
        // mis-file "fire truck" (two words) as an EXPLOSION; "firetruck" dodges
        // that boundary and its `truck` rule files it as a vehicle death.
        if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(Math.min(140, 8 + speed * 4.5), e.pos.x, e.pos.z, "run down by " + (e.kind === "firetruck" ? "a firetruck" : "an ambulance"), false, null, speed < 14, { car: e, speed: speed });
        if (CBZ.body && CBZ.body.knockdown && CBZ.city && CBZ.city.playerActor && !CBZ.body.busy(CBZ.city.playerActor)) {
          CBZ.body.knockdown(CBZ.city.playerActor, { fromX: e.pos.x, fromZ: e.pos.z, force: Math.min(10, speed * 0.5), t: 1.1 });
        }
      }
      return;
    }
  }

  // the same named-layer flasher every police unit uses (emergencykit.js)
  function flashBeacon(e, dt) {
    e.beaconT = (e.beaconT || 0) + dt;
    const bar = emgBar(e);
    if (bar && CBZ.emergencyKit) CBZ.emergencyKit.flash(bar, e.beaconT);
  }

  function emergencyArrive(e) {
    if (e.kind === "firetruck") {
      const c = e.target;
      if (c && !c.dead && !c._exploded) {
        // douse it: restore engine HP above the fire threshold + clear fire state
        if (c.engineHp != null) c.engineHp = Math.max(c.engineHp, 35);
        c._onFire = false; c._smoking = false; c._fuse = 0;
        if (CBZ.cityShatter) {}  // (no glass needed)
        // (no toast either way — the smoke clearing / the cold wreck tells it)
      }
    } else {
      // AMBULANCE ARRIVED. The truck is at the kerb; from here it is a crew
      // problem, and medics.js owns the crew. Two pools, because the owner's
      // ask names both: "even those cops" — cop corpses live in CBZ.cityCops
      // and were never flagged here at all, which is a second reason an
      // officer's body could only ever be cleared by the 8 s delete.
      const RT2 = 14 * 14, RS2 = 12 * 12;
      const pools = [CBZ.cityPeds, CBZ.cityCops];
      for (let q = 0; q < pools.length; q++) {
        const arr = pools[q]; if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const p = arr[i];
          if (!(p.dead && !p.collected && !p.culled)) continue;
          // near the TRUCK — or near the SCENE it parked at the kerb for (the
          // kerb stop can leave the body a block-interior walk away; the
          // on-foot crew covers that last leg, not the truck)
          const dT = (p.pos.x - e.pos.x) * (p.pos.x - e.pos.x) + (p.pos.z - e.pos.z) * (p.pos.z - e.pos.z);
          const dS = (p.pos.x - e.tx) * (p.pos.x - e.tx) + (p.pos.z - e.tz) * (p.pos.z - e.tz);
          if (dT < RT2 || dS < RS2) {
            p.needsPickup = true;
            // register any body the morgue has not logged yet (one that died
            // before its first tick, or through a path nothing sweeps) so the
            // crew that is already standing here collects it on this stop
            // rather than it costing a second dispatch later.
            if (CBZ.morgueReportDeath) CBZ.morgueReportDeath(p);
          }
        }
      }
      // (no toast — the crew stepping out of the van IS the scene)
    }
  }

  let emgLastElapsed = 0, emgArena = null, emgN = 0;
  const _emgRem = [];
  CBZ.onUpdate(36.7, function (dt) {
    if (!emgOn()) { if (emg.length || liveHonks.length) CBZ.cityEmergencyReset(); return; }
    const A = streetArena();
    // (no streets in force: the open sea between the isles. The last island's
    // units go with it, and so does this module's hold on it)
    if (!A) { if (emgArena) { if (emg.length || parked.length) CBZ.cityEmergencyReset(); emgArena = null; } return; }
    // a new island in force (or back to Gang City): the units of the last go
    if (emgArena && emgArena !== A && (emg.length || parked.length)) CBZ.cityEmergencyReset();
    emgArena = A;
    // new life / replay wipes the arena root out from under us → drop our refs
    if (g.elapsed + 0.001 < emgLastElapsed) CBZ.cityEmergencyReset();
    emgLastElapsed = g.elapsed;

    const emgNoSim = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    if (emgNoSim && !emg.length && !parked.length && !stolenEmg.length) return;
    // dispatch scan (cheap, ~ every 1.5s; 3.0s when calm)
    if (!emgNoSim) {
      emgScanT -= dt;
      if (emgScanT <= 0) { emgScanT = (!emg.length && !(g.wanted | 0)) ? 3.0 : 1.5; dispatchScan(); }
    }

    // a unit at its station that was taken (you drove it off) or wrecked is
    // nobody's to dispatch: an ordinary stolen truck from then on
    for (let i = parked.length - 1; i >= 0; i--) {
      const e = parked[i];
      if (e.player || e.stolen) { parked.splice(i, 1); e._parkedUnit = false; stolenEmg.push(e); }
      else if (e.dead || e._reap || !e.group || !e.group.parent) parked.splice(i, 1);
    }
    // stolen trucks: dispatch AI is off them — just keep the lightbar alive.
    for (let i = stolenEmg.length - 1; i >= 0; i--) {
      const e = stolenEmg[i];
      if (!e.grp || !e.grp.parent || e.dead || e._reap) { stolenEmg.splice(i, 1); continue; }   // chopped / exploded / cleared
      flashBeacon(e, dt);
    }
    const cm = CBZ.camera ? CBZ.camera.matrixWorld.elements : null, dtF = dt;
    let _emgRemN = 0;
    if (emg.length > 0 && cm && CBZ.net && CBZ.net.isHost && CBZ.net.isHost() && CBZ.netRemoteList) {
      _emgRem.length = 0;
      CBZ.netRemoteList(_emgRem);
      _emgRemN = _emgRem.length;
    }
    emgN++;
    for (let i = emg.length - 1; i >= 0; i--) {
      const e = emg[i];
      // (one behind you and not near — nor near a guest — takes one step in three, on the time it sat out)
      dt = dtF;
      if (cm && e.pos && !e.dead && !e._reap) {
        const ex = e.pos.x - cm[12], ez = e.pos.z - cm[14];
        let farAll = ex * ex + ez * ez > 3600 && ex * cm[8] + ez * cm[10] > 0;
        if (farAll && _emgRemN) {
          for (let ri = 0; ri < _emgRemN; ri++) {
            const R = _emgRem[ri], q = R && (R.pos || (R.group && R.group.position));
            if (!q) continue;
            const rx = e.pos.x - q.x, rz = e.pos.z - q.z;
            if (rx * rx + rz * rz <= 3600) { farAll = false; break; }
          }
        }
        if (farAll) {
          e._emBank = Math.min(0.15, (e._emBank || 0) + dtF);
          if ((i + emgN) % 3) continue;
          dt = e._emBank;
        } else if (e._emBank) dt = Math.min(0.15, dtF + e._emBank);
        e._emBank = 0;
      }
      // DESTROYED while on duty (splash damage at a car fire → explodeCar sets
      // dead/_reap and the order-38 reaper pulls it from cityCars): stop
      // driving the corpse — release the scene and drop the record.
      if (e.dead || e._reap) {
        if (e.target) { e.target._emgClaimed = false; e.target = null; }
        emg.splice(i, 1);
        continue;
      }
      // STOLEN (player grabbed it, or it got jacked flagged): hand the wheel to
      // vehicles.js for good — release the scene claim so another unit can
      // respond, and stop steering/parking/despawning it from here.
      if (e.player || e.stolen || e._lent) {
        if (e.target) { e.target._emgClaimed = false; e.target = null; }
        e.road = null;   // the dispatch lane is ours, not the lane keeper's: vehicles.js owns it now
        stolenEmg.push(e);
        emg.splice(i, 1);
        continue;
      }
      flashBeacon(e, dt);
      if (emgNoSim) continue;
      // wail the siren on a long cooldown while en route (one-shot in the bank)
      e.siren -= dt;
      if (e.state === "drive" && e.siren <= 0) {
        e.siren = 2.6;
        if (CBZ.sfxAt) CBZ.sfxAt("siren", e.pos.x, e.pos.z);
      }

      if (e.state === "drive") {
        // re-aim at a moving / still-valid target
        if (e.target) {
          if (e.kind === "firetruck" && (e.target.dead || e.target._exploded || (!e.target._onFire && !e.target._smoking))) {
            // fire's already out / car blew — bail
            e.state = "leave"; e.t = 0;
          } else if (e.kind === "ambulance" && (e.target.collected || e.target.culled || !(e.target.dead || e.target._needsMedic)) &&
                     !(CBZ.morgueUnitBusy && CBZ.morgueUnitBusy(e))) {
            // ONE body being collected is not the scene being over. The morgue
            // re-points e.target at the next body every half-second; without
            // this guard a truck en route to a five-body scene turned around
            // the instant the FIRST of them was cleared by something else.
            e.state = "leave"; e.t = 0;
          } else {
            e.tx = e.target.pos.x; e.tz = e.target.pos.z;
          }
        }
        if (e.state === "drive") {
          const d = steerEmergency(e, dt, A);
          e.t += dt;
          // ARRIVE at the scene itself — or PARK at the curb nearest it (a
          // mid-block body can't be reached by road; real ambulances park outside)
          const atCurb = e.cx != null && Math.hypot(e.pos.x - e.cx, e.pos.z - e.cz) < 3.5;
          const enRoute = !!(e.route && e.routeI < e.route.length - 1);
          // (a road-bound unit's kerb can be further from a mid-superblock
          // scene: the metro's local streets are not road records, so the
          // arterial kerb IS the nearest a truck gets — the crew walks it)
          const PM = CBZ.perimeter, short_ = !!(PM && PM.keepBack && PM.keepBack(e.pos.x, e.pos.z, e.tx, e.tz));     // a crowd at a gate: it stops short of them
          const reach = CBZ.road ? Math.max(6, CBZ.road.half(e).l + 4.2) : 6;
          if (CBZ.road && CBZ.road.held(e, dt)) { emergencyArrive(e); e.state = "work"; e.t = 0; e.stuckT = 0; }          // (somebody lies in its way and there is no other: he is first)
          else if ((d < reach && !enRoute) || (atCurb && (d < 60 || e.road)) || short_) { emergencyArrive(e); e.state = "work"; e.t = 0; e.stuckT = 0; }
          else if (e.stuckT > 2.5) {
            // wedged (wreck/queue in the lane): a real unit stops where it is and
            // works the scene from there — never grinds through geometry.
            if (d < 45) emergencyArrive(e);
            e.state = d < 45 ? "work" : "leave"; e.t = 0; e.stuckT = 0;
          }
          else if (e.t > (e.route ? 75 : Math.max(28, e.give || 0))) { e.state = "leave"; e.t = 0; }   // gave up / blocked (a station run is a longer drive)
        }
      } else if (e.state === "work") {
        e.t += dt; e.v *= Math.pow(0.1, dt);
        // AN AMBULANCE WAITS FOR ITS CREW. 3.5 s is a fire truck's beat (hose
        // the car, go); a body has to be walked to, worked and carried back,
        // and if the scene is still hot the crew is STAGING and has not got out
        // of the van at all. morgueUnitBusy answers both — bodies left, or a
        // scene not yet declared safe — and is capped its own end (UNIT_TTL) so
        // a truck can never park forever. Degrade-safe: no morgue → old 3.5 s.
        const held = CBZ.morgueUnitBusy ? CBZ.morgueUnitBusy(e) : false;
        if (!held && e.t > 3.5) { e.state = "leave"; e.t = 0; if (e.target) e.target._emgClaimed = false; }
      } else { // leave: roll off ALONG A ROAD toward the nearest edge, then despawn
        e.t += dt;
        e.route = null;
        if (e.road) {
          // road-bound: carry on down its own record, then vanish once out of
          // sight (never pop out in front of the player)
          const rr = e.road;
          e.tx = rr.vertical ? rr.x : rr.x + e.roadDir * rr.len / 2;
          e.tz = rr.vertical ? rr.z + e.roadDir * rr.len / 2 : rr.z;
          steerEmergency(e, dt, A);
          const cam = CBZ.camera.position;
          // gone only where the camera cannot see it (core/sight.js), not at 175 m
          const far = Math.hypot(e.pos.x - cam.x, e.pos.z - cam.z) > 175 && !(CBZ.sightCanSee && CBZ.sightCanSee(e.pos.x, (e.pos.y || 0) + 1.5, e.pos.z, 5));
          const pa = rr.vertical ? e.pos.z - rr.z : e.pos.x - rr.x;
          const sp = deckSpan(rr, 8), atEnd = e.roadDir > 0 ? pa > sp[1] : pa < sp[0];
          if (far || ((atEnd || e.stuckT > 3 || e.t > 20) && !(CBZ.roadInView && CBZ.roadInView(e.pos.x, e.pos.z)))) {
            if (e.target) e.target._emgClaimed = false; despawnEmergency(e); emg.splice(i, 1); continue;
          }
          emgCollide(e, dt);
          continue;
        }
        // exit along the dominant axis, but down a real road line (the router
        // snaps the lateral coordinate to the nearest avenue/cross-street, so
        // the exit run never cuts a block diagonal through buildings)
        if (Math.abs(e.pos.x - A.center.x) > Math.abs(e.pos.z - A.center.z)) {
          e.tx = (e.pos.x > A.center.x ? A.maxX + 20 : A.minX - 20);
          e.tz = (A.zLines && A.zLines.length) ? nearestLine(A.zLines, e.pos.z) : e.pos.z;
        } else {
          e.tz = (e.pos.z > A.center.z ? A.maxZ + 20 : A.minZ - 20);
          e.tx = (A.xLines && A.xLines.length) ? nearestLine(A.xLines, e.pos.x) : e.pos.x;
        }
        steerEmergency(e, dt, A);
        const outX = e.pos.x < A.minX - 14 || e.pos.x > A.maxX + 14;
        const outZ = e.pos.z < A.minZ - 14 || e.pos.z > A.maxZ + 14;
        // stuckT: clampToCity pins the truck at the rim, so "wedged at the edge"
        // is the real despawn cue out there (plus the old timeout)
        if (outX || outZ || e.t > 14 || e.stuckT > 3) { if (e.target) e.target._emgClaimed = false; despawnEmergency(e); emg.splice(i, 1); continue; }
      }

      emgCollide(e, dt);   // solid to the player, on foot or behind the wheel

      // drawn out to the eye's fog (core/sight.js), not hidden at 170 m
      e.grp.visible = !CBZ.sightSees || CBZ.sightSees(e.pos.x, e.pos.z, 6);
    }
  });
})();
