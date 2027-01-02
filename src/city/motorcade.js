/* ============================================================
   city/motorcade.js — THE PRESIDENTIAL MOTORCADE, DRIVEN FOR REAL.

   WHAT THIS REPLACED. The old file put a chauffeur on the motor court whose
   E-card listed four destinations; you picked one, the screen went black for
   700 ms and you were standing at the other end of the country next to a car
   that had also teleported. The owner's word for that kind of thing is
   "gimmick". It is gone: no card of place names, no fade, no teleport.

   WHAT YOU SEE NOW
   ----------------
   In front of the Executive Mansion's steps a column stands on the motor
   court ring: a black advance car, a marked police cruiser, a black lead SUV,
   the STATE CAR (a darker-than-black Adler Kanzler with two small flags on
   its front fenders) and a black follow SUV. An agent in a dark suit stands
   at the state car's rear door.

   Walk up to him and he talks to you: "Car's ready, sir. Where to?" with two
   real answers (your next public appearance from the day's schedule if there
   is one, otherwise the Capitol or City Hall; and one other real place). Pick
   one and you walk to the door and get in. The column pulls out around the
   fountain, down the drive, through the gate and drives the actual road
   network to the place, in real time, with the camera riding along. Nobody
   types a coordinate: the route is the shortest path over the game's own
   road records (every road builder pushes the same axis-aligned segment onto
   city.roads; systems/roadgraph.js turns that flat list into a graph once per world, the same graph every convoy and the map arrows route on).

   On the way: police cruisers stand across the side streets at a few
   junctions with an officer or two beside each, the lights going; ambient
   traffic ahead is waved to the kerb. At the venue the column pulls up and
   stops; you get out the ordinary way. Get back in (walk to the agent again)
   and he asks where to next, and the column turns round and takes you.

   The helicopter on the Mansion helipad is still there for far trips (§10).

   THE NPC PRESIDENT RIDES THE SAME CARS. `CBZ.motorcade.run({ principal:
   ped, to })`, which the day's schedule (president_public.js) calls: the
   advance car leaves ~20 s early and the side-street police go up, he walks
   down the steps to the state car and is SEATED in its rear seat (a real,
   hittable body parented to the car, npclife's seat grammar), the column
   drives there, he gets out and walks to the spot, and after his dwell he
   walks back, rides home and walks inside. He stays the same ped the whole
   time, so a Hitman who shoots him through the glass, or blows up the car,
   has killed the President: a destroyed state car takes everyone in it with
   it through CBZ.cityKillPed(ped, imp, "explosion"). Bullets do not: the
   state car's glass is bulletproof (below), so it takes a bomb or a rocket.

   ARMOUR (the numbers). vehicles.js's damageEngine subtracts from
   `engineHp` (100 on a normal car; 0 = gutted/cook-off) after multiplying by
   max(0.55, 1 - armor * 1.25) for gunfire/blast and 1 - armor * 0.85 for a
   crash, with `armor` capped at 0.35 by that file. The state car gets
   engineHp 420 and armor 0.35: gunfire and blasts do x0.5625 of a normal
   car's damage against 4.2x the pool, so roughly 7.5x tougher than a normal
   car to guns and RPGs (about seven rockets instead of one). Escort SUVs get
   engineHp 170 and armor 0.25 (roughly 2.4x). THE GLASS IS BULLETPROOF:
   the state car is registered with CBZ.bulletproofCar (city/los.js), so no
   line of fire from outside reaches anyone seated in it (every NPC shooter
   asks clearLineOfFire first) and the player's rounds stop on the panel
   (fpsmode's findActorHit skips a rider of a bulletproof car; findCarHit
   already clamps the ray at the body). Blast and fire still kill.

   PANIC. Shots or an explosion within 45 m of the column, the state car
   taking damage, a car sitting in the road ahead for more than 3 s, or the
   principal being hit: `evacuate(reason)`. The column turns round, speeds up
   and drives the shortest road route home, and the escort shoves anything in
   its way aside. It rings CBZ.protection.alarm(x, z, reason) and emits
   presidency "security" {level:"evac"}.

   HOW IT DRIVES (read before touching §6). The column is RIGID ALONG ONE
   PATH: one arc-length `s` for the state car, every other car at s + a fixed
   offset (+38 advance while staged, +24 police, +12 lead, 0 state, -12
   follow). Speed is one scalar, capped by the tightest bend under ANY car,
   compound speed limits and the braking distance to the stop. Heading comes
   from the path tangent, ground height from vehicles.js's own parkSeat
   (order 37 re-seats a lane-less, AI-less car on the terrain every frame it
   moves). This is agency.js tickConvoy's approach, with a real route, real
   bends and a real speed profile. When the route has to go back the way it
   came, the path begins with the formation's own stretch of the old path and
   a U-turn off the lead car, so no car ever jumps.

   SEATS: city/carseats.js's one seat model, by its own ids. The agent
   driver sits in "driver", the door agent up front in "shotgun", the
   President (player or NPC) in the back on the kerb side, "rearR", which is
   where the right-hand door the detail opens actually is. seatIn() claims
   each chair in the car's occupancy map, so the player's seat shift and
   anybody else's boarding see the seat is taken.

   CARS SEAM (gaps in vehicles.js this file works around, not edits):
     - Riding works through passengerseat.js's chauffeur path: the state
       car's `npcDriver` carries `_cbzDriving`, so cityPaxChauffeured() is
       true, vehicles.js's player loop stands down and passengerseat.js seats
       the player and swings the camera. This file is the one integrator of
       the car's position (order 36.63, before passengerseat's 36.7).
     - cityEnterVehicle files a car theft for any car that is neither
       `stolen` nor `owned`; boarding your own state car flips `stolen` for
       the length of that one synchronous call.
     - No yield-to-convoy in the traffic AI: ambient cars ahead get
       `pullover = 2` (stop, no flee branch) and are slid sideways out of the
       column's lane, and cruisers park across the side streets.

   API: see §12 at the bottom (run / active / abort / evacuate / routeTo).
   Nothing runs per frame unless a column is actually moving or the
   President is walking to its door.
   LOAD: index.html, after presidency.js. Every CBZ.* read is guarded.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = (typeof window !== "undefined" && window.CBZ) || null;
  const BOARD_WALK_O = { posture: "stand", cars: false, clearRadius: 0.38 };
  if (!CBZ) return;
  const THREE = (typeof window !== "undefined" && window.THREE) || null;
  const g = CBZ.game;

  // ---- tuning -------------------------------------------------------------
  const STATE_MODEL = "Adler Kanzler", STATE_PAINT = 0x07080b;
  const SUV_MODEL = "Bison Frontier", SUV_PAINT = 0x101216;
  const STATE_HP = 420, STATE_STEEL = 0.9, SUV_HP = 170, SUV_STEEL = 0.5;       // (steel: built in, 0..1, vehicles.js steelOn: it folds less, and what it hits folds more)
  const FORM = [                                   // front to back, metres along the path
    { role: "police", off: 24 },
    { role: "lead", off: 12 },
    { role: "state", off: 0 },
    { role: "follow", off: -12 },
  ];
  const ADV_OFF = 38;                              // the advance car's staging slot
  const ADV_GAP = 10;                              // arc metres a column car keeps behind the advance car
  const RAM_HP = 12;                               // engine HP one crash must take off the state car to count as a ram
  /* HOW FAST A PRESIDENT IS DRIVEN. Eight kilometres at the 50 km/h of a town took
     ten minutes (page, 2026-12-22). On an open road an escorted column goes at a
     hundred; at a crossing, while the car in front holds the traffic, and where
     people stand at the kerb, it is a car in a town. */
  const V_ROAD = 27, V_TOWN = 14, V_CROSS = 12, V_EVAC = 34, V_YARD = 6;      // m/s
  const LAT_N = 3.0, LAT_E = 5.5;                  // lateral grip budget (m/s^2) for bend speed
  const BRAKE_N = 3.2, BRAKE_E = 5.0, ACC_N = 2.2, ACC_E = 4.0;
  const MAX_POSTS = 3;                             // side-street police posts per trip
  const STAGE_R = 500, STAGE_DROP_R = 650;         // build / drop the parked column
  const AGENT_R = 120;                             // door agent posted inside this
  const ASK_R = 5.0, ASK_RESET_R = 9;              // walk-up talk radius
  const SHOT_R = 45, BLOCK_T = 3;                  // panic triggers
  const ADVANCE_LEAD = 20;                         // s, scheduled (NPC) runs

  // ---- small helpers ------------------------------------------------------
  function playing() { return !!(g && g.mode === "city" && g.state === "playing"); }
  function arena() { return (CBZ.city && CBZ.city.arena) || null; }
  function arenaRoot() { const A = arena(); return (A && A.root) || null; }
  function floorY(x, z) { try { return CBZ.floorAt ? (+CBZ.floorAt(x, z) || 0) : 0; } catch (e) { return 0; } }
  function carGround(x, z) { try { if (CBZ.cityCarGroundY) { const y = +CBZ.cityCarGroundY(x, z); if (isFinite(y)) return y; } } catch (e) {} return floorY(x, z); }
  function d2(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  let SIMT = 0;                                    // engine-clock seconds (stepSim-safe)

  let presCache = null, presT = -1;
  function presidentNow() {
    if (presCache && SIMT - presT < 0.5 && presT >= 0) return presCache;
    presT = SIMT; presCache = presidentRead();
    return presCache;
  }
  function presidentRead() {
    const P = CBZ.presidency;
    if (P && typeof P.current === "function") { try { const c = P.current(); if (c) return c; } catch (e) {} }
    if (P && typeof P.seat === "function") { try { if (P.seat()) return { kind: "player", ped: CBZ.player }; } catch (e) {} }
    return { kind: "vacant", ped: null };
  }
  function playerPresident() { return presidentNow().kind === "player"; }
  function emit(evt, payload) {
    const P = CBZ.presidency;
    if (P && typeof P.emit === "function") { try { P.emit(evt, payload); } catch (e) {} }
  }
  function govSite(id) {
    const L = CBZ.govComplexes;
    if (!Array.isArray(L)) return null;
    for (let i = 0; i < L.length; i++) { const s = L[i]; if (s && s.id === id && s.rect && s.gate) return s; }
    return null;
  }
  function mansion() { return govSite("execmansion"); }
  function camPos() { return (CBZ.camera && CBZ.camera.position) || (CBZ.player && CBZ.player.pos) || null; }
  // somewhere a body or a car can appear/vanish without the player ever knowing:
  // protection.js's one rule for the President's people (offstage: never near
  // you, in the open only a hundred metres off and off your screen, or behind
  // the walls you are inside). It was "off the screen this instant, 24 m away":
  // you turned round and the policeman at the corner was gone. The yaw cone
  // below is the fallback on a page without it.
  function unseen(x, z) {
    if (CBZ.protection && CBZ.protection.offstage) {
      try { return !!CBZ.protection.offstage(x, z, 0, false) || indoorsOver(x, z); } catch (e) {}
    }
    if (CBZ.leave && CBZ.leave.unseen) { try { return !!CBZ.leave.unseen({ x: x, z: z }, { minDistance: 30, far: 1e6 }); } catch (e) {} }
    const c = camPos(); if (!c) return true;
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
    if (d < 30) return false;
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
    // the camera looks along (-sin yaw, -cos yaw) in this engine
    return (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d < -0.2;
  }

  // may a car be put down here now (core/sight.js: behind a wall, beyond the haze, off the screen and not near)
  function carHidden(q) {
    return unseen(q.x, q.z) || !!CBZ.unseen && CBZ.unseen({ x: q.x, z: q.z, r: 2.6, h: 1.6 });
  }
  // ... and a man at its wheel
  function manHidden(q) { return unseen(q.x, q.z) || !!CBZ.npcMintSafe && CBZ.npcMintSafe(q.x, q.z); }

  // you are inside one of the houses and its walls are between you and the court
  function indoorsOver(x, z) {
    const s = mansion(), F = s && s.security && s.security.footprints, p = CBZ.player && CBZ.player.pos;
    if (!F || !p) return false;
    for (let i = 0; i < F.length; i++) if (p.x > F[i].minX + 0.3 && p.x < F[i].maxX - 0.3 && p.z > F[i].minZ + 0.3 && p.z < F[i].maxZ - 0.3) return !!CBZ.protection.offstage(x, z, 0, true);
    return false;
  }

  /* ============================================================
     §1-§2  THE ROAD GRAPH AND THE DRIVE PATH live in systems/roadgraph.js
     (CBZ.roadGraph), the one router every vehicle in both games asks: the
     flat city.roads list as a graph (ends, crossings, docks), Dijkstra with
     the highway preferred, the right-hand lane polyline, and the filleted
     drive path with its speed profile. This file used to own all of it; it
     was lifted out whole so NPC War's convoys and the map arrows
     (navigation.js) route on the same graph instead of growing their own.
     What stays here is the motorcade's own speed numbers on that path.
     ============================================================ */
  const RG = CBZ.roadGraph;
  let LAST_G = null;
  const ROUTE_CACHE = new Map();
  function graph() {
    const c = CBZ.city; if (!c || !RG) return null;
    const A = c.arena && c.arena.roads ? c.arena : c;
    const G = RG.of(A.roads);
    if (G !== LAST_G) { LAST_G = G; ROUTE_CACHE.clear(); }
    return G;
  }
  // the road part of a trip: lane polyline + per-vertex fillet radius + junctions
  function roadRoute(from, to) {
    const G = graph();
    const key = Math.round(from.x) + "," + Math.round(from.z) + ">" + Math.round(to.x) + "," + Math.round(to.z) + "#" + (G ? G.ver : 0);
    if (ROUTE_CACHE.has(key)) return ROUTE_CACHE.get(key);
    let out = null;
    if (G) {
      let R = null;
      try { R = RG.route(G, from, to); } catch (e) { R = null; }
      if (R) { const L = RG.lanes(G, R); out = { pts: L.pts, radii: L.radii, junctions: R.junctions }; }
    }
    if (!out) out = { pts: [{ x: from.x, z: from.z }, { x: to.x, z: to.z }], radii: [0, 0], junctions: [] };
    if (ROUTE_CACHE.size > 48) ROUTE_CACHE.clear();
    ROUTE_CACHE.set(key, out);
    return out;
  }
  // the shared path, with the motorcade's two speed profiles on it
  function makePath(pts, radii, zones) {
    const P = RG.path(pts, radii, zones);
    P.capN = P.caps(V_ROAD, LAT_N, BRAKE_N, 1);
    P.capE = P.caps(V_EVAC, LAT_E, BRAKE_E, 1.5);
    return P;
  }
  function pathAt(P, s) { return RG.pathAt(P, s); }
  function capAt(P, s, panic) { return RG.capAt(P, s, panic ? P.capE : P.capN); }
  function projectS(P, x, z, s0, s1) { return RG.projectS(P, x, z, s0, s1); }
  function pathSlice(P, s0, s1) { return RG.pathSlice(P, s0, s1); }

  /* ============================================================
     §3  THE MANSION'S MOTOR COURT, from govcomplex.js's own layout
     (site-local): perron from cz-17 out to cz-8, a 34 m paved ring round a
     fountain at (cx, cz+18) whose collider is 8.2 m square, the drive down
     to the gate at rect.maxZ, the gatehouse booth at cx-8. The column turns
     one way round the fountain: it ARRIVES up the drive on x = -2.5, round the
     east side to the foot of the steps heading west (so the rear door the
     President uses faces the house), and LEAVES round the west side and down
     the drive on x = +2.5 — each lane on the approach road's matching lane.

     THE LINE ACROSS THE COURT. Under a hard regime president_regime.js lays a
     sandbag breastwork across the court at govcomplex.js's layout.barrierZ
     (40 m in front of the centre), with a gap on the axis for the drive. The
     column used to cut across the court corner to corner (from the drive at
     57 to the ring at 22 m out) and drove through the bags 13 m off the
     axis. Now each lane runs straight up the drive into the gap and bends to
     its side of the ring only as it clears the line: 1.8 m clear of the bags
     and 2.7 m clear of the island's kerb for a 2.2 x 6 m car on the filleted
     path (checked on roadgraph's own fillets, and by driving the column out).
     ============================================================ */
  const DOOR_L = { x: 0, z: -4.5 };
  function courtPoints(site, kind) {
    const cx = site.cx, cz = site.cz, G = site.gate.z - cz, gx = site.gate.x - cx;
    const W = function (x, z) { return { x: cx + x, z: cz + z }; };
    const ring = [[22, 28], [24, 8], [14, -3.5], [DOOR_L.x, DOOR_L.z], [-14, -3.5], [-24, 8], [-22, 28]];
    const LY = site.layout, bz = LY && isFinite(LY.barrierZ) ? LY.barrierZ - cz : 40;
    let L;
    if (Math.abs(site.gate.z - site.rect.maxZ) > 2 || G < 60) {
      // not the layout we know: a plain straight run from the steps to the gate
      L = kind === "dep"
        ? [[-30, DOOR_L.z], [0, DOOR_L.z], [gx, G - 6], [gx, G + 0.5]]
        : [[gx, G + 0.5], [gx, G - 6], [30, DOOR_L.z], [0, DOOR_L.z], [-40, DOOR_L.z]];
    } else if (kind === "dep") {
      L = ring.concat([[-4, bz - 5], [2.5, bz + 3], [gx + 2.5, 57], [gx + 2.5, G - 8], [gx + 2.5, G + 0.5]]);
    } else {
      L = [[gx - 2.5, G + 0.5], [gx - 2.5, G - 8], [gx - 2.5, 57], [-2.5, bz + 3], [4, bz - 5]].concat(ring);
    }
    return L.map(function (p) { return W(p[0], p[1]); });
  }
  function courtRadii(n) { const r = []; for (let i = 0; i < n; i++) r.push(i === 0 || i === n - 1 ? 0 : 8); return r; }
  function slowZones() {
    const out = [], L = CBZ.govComplexes || [];
    for (let i = 0; i < L.length; i++) {
      const s = L[i]; if (!s || !s.rect) continue;
      out.push({ minX: s.rect.minX - 2, maxX: s.rect.maxX + 2, minZ: s.rect.minZ - 2, maxZ: s.rect.maxZ + 2, v: V_YARD });
    }
    return out;
  }
  function doorWorld(site) { return { x: site.cx + DOOR_L.x, z: site.cz + DOOR_L.z }; }
  // the gate, and a point just outside it (where a trip joins the road graph)
  function gateOut(site, m) {
    let ox = site.gate.x - site.cx, oz = site.gate.z - site.cz;
    const d = Math.hypot(ox, oz) || 1; ox /= d; oz /= d;
    return { x: site.gate.x + ox * (m || 0), z: site.gate.z + oz * (m || 0) };
  }

  /* ============================================================
     §4  WHERE A PRESIDENT GOES. Every destination is a live lookup.
     ============================================================ */
  function inRect(site, x, z, pad) {
    const R = site && site.rect; if (!R) return false;
    pad = pad || 0;
    return x >= R.minX - pad && x <= R.maxX + pad && z >= R.minZ - pad && z <= R.maxZ + pad;
  }
  function isHome(to) {
    const s = mansion(); if (!s || !to) return false;
    const R = s.rect;
    return to.x >= R.minX - 20 && to.x <= R.maxX + 20 && to.z >= R.minZ - 20 && to.z <= R.maxZ + 30;
  }
  function seatOfPower(id, label) {
    const s = govSite(id);
    if (!s && id === "cityhall") { const h = CBZ.cityHallFront ? CBZ.cityHallFront() : null; return h ? { id: id, label: label || "City Hall", name: "City Hall", x: h.x, z: h.z } : null; }
    if (!s) return null;
    return { id: id, label: label || s.name, name: s.name, x: s.gate.x, z: s.gate.z, site: s };
  }
  function nextAppearance() {
    const PB = CBZ.presidentPublic;
    if (!PB || typeof PB.schedule !== "function") return null;
    let L = null;
    try { L = PB.schedule(); } catch (e) { L = null; }
    if (!Array.isArray(L)) return null;
    const now = CBZ.dayTime ? CBZ.dayTime() : 0;
    let best = null;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (!a || !a.place || !isFinite(a.place.x) || !isFinite(a.place.z)) continue;
      if (a.t1 != null && a.t1 < now) continue;
      if (isHome(a.place)) continue;
      if (!best || (a.t0 || 0) < (best.t0 || 0)) best = a;
    }
    if (!best) return null;
    const nm = best.place.name || "the appearance";
    return { id: "appt:" + (best.id || nm), label: nm, name: nm, x: best.place.x, z: best.place.z, appearance: best };
  }
  // exactly two real answers, in-fiction (§9 reads this)
  function choicesFor(here) {
    const out = [];
    const atHome = !here || isHome(here);
    const near = function (d) { return here && d && d2(here.x, here.z, d.x, d.z) < 150; };
    const pool = [nextAppearance(), seatOfPower("capitol", "The Capitol"), seatOfPower("cityhall", "City Hall"),
      seatOfPower("agency", "Bureau Headquarters"), seatOfPower("defence", "Defence Headquarters")];
    if (!atHome) {
      const s = mansion();
      if (s) out.push({ id: "home", label: "Back to the White House", name: "the White House", x: s.gate.x, z: s.gate.z });
    }
    for (let i = 0; i < pool.length && out.length < 2; i++) {
      const d = pool[i]; if (!d || near(d)) continue;
      let dup = false;
      for (let k = 0; k < out.length; k++) if (d2(out[k].x, out[k].z, d.x, d.z) < 60) dup = true;
      if (!dup) out.push(d);
    }
    return out;
  }
  function destById(id) {
    id = String(id || "").toLowerCase();
    if (id === "home" || id === "mansion" || id === "execmansion") { const s = mansion(); return s ? { id: "home", name: "the White House", x: s.gate.x, z: s.gate.z } : null; }
    if (id === "bureau") id = "agency";
    return seatOfPower(id);
  }

  /* ============================================================
     §5  CARS AND PEOPLE — the engine's own car factory and ped post.
     ============================================================ */
  // city/carseats.js seat ids (+X is the car's left, the driver's side).
  // The principal rides rear right, behind the door agent.
  const SEAT_DRIVER = "driver", SEAT_FRONT = "shotgun", SEAT_PRINCIPAL = "rearR", SEAT_REAR = "rearL";

  // the state car's two fender flags: city/flags.js's car flag, the
  // President's own national design, streaming aft off a chrome staff
  function addFlags(c) {
    if (!THREE || !c || !c.group || !CBZ.flags) return;
    if (c.group.userData && c.group.userData._mcFlags) return;
    const d = c.dims || (c.group.userData && c.group.userData.vehicleDims) || {};
    const W = d.width || 2, L = d.length || 4.9, H = d.height || 1.45;
    for (let s = -1; s <= 1; s += 2) {
      const f = CBZ.flags.car(c.group, { x: s * W * 0.40, y: H * 0.55, z: L * 0.41 });
      if (f) f.userData._mcFlag = true;
    }
    c.group.userData._mcFlags = true;
  }

  // what a car of that part of the column is (asked beforehand too: its look is made before it is on the road)
  function modelOf(role) {
    if (role === "police") return CBZ.cityCruiserModel ? CBZ.cityCruiserModel() : null;
    return role === "minister" ? "Voltra Ion" : role === "state" || role === "guest" || role === "envoy" ? STATE_MODEL : SUV_MODEL;
  }
  function spawnCar(role, x, z, h, model) {
    const A = arena(); if (!A || !A.root) return null;
    let c = null;
    if (role === "police") {
      let m = model || null;
      if (!m && CBZ.cityCruiserModel) { try { m = CBZ.cityCruiserModel(); } catch (e) { m = null; } }
      if (CBZ.cityMakeCar) { try { c = CBZ.cityMakeCar(x, z, h, false, m, 0.2); } catch (e) { c = null; } }
      if (c) {
        if (CBZ.cityMarkCruiser) { try { CBZ.cityMarkCruiser(c); } catch (e) {} }
        c._persist = true; c._propParked = true; c._arenaRoot = A.root; c._emergency = true;
      }
    } else {
      const state = role === "state" || role === "guest";      // (guest: another country's head of state, city/statevisit.js; he brings his own flags)
      // Ministry fleet blue, or a privately commissioned deep green saloon.
      const name = modelOf(role);
      const paint = role === "minister" ? 0x172942 : role === "envoy" ? 0x12392f : state ? STATE_PAINT : SUV_PAINT;
      if (CBZ.cityAddParkedCar) { try { c = CBZ.cityAddParkedCar(x, z, h, { modelName: name, color: paint, force: true }); } catch (e) { c = null; } }
      if (!c && CBZ.cityMakeCar) {
        let m = null;
        if (CBZ.cityEcon && CBZ.cityEcon.carByName) { try { m = CBZ.cityEcon.carByName(name); } catch (e) { m = null; } }
        try { c = CBZ.cityMakeCar(x, z, h, false, m ? Object.assign({}, m, { color: paint }) : null, 0); } catch (e) { c = null; }
        if (c) { c._persist = true; c._propParked = true; c._arenaRoot = A.root; }
      }
    }
    if (!c) return null;
    if (CBZ.carOccupancyClear) { try { CBZ.carOccupancyClear(c); } catch (e) {} }   // no invented blob crew
    c.ai = false; c.v = 0; c.vx = 0; c.vz = 0; c.baseV = 0; c.road = null; c.parked = true; c.stolen = false;
    c._motorcade = role;
    if (role === "state" || role === "guest") {
      c.name = "State Car"; c.engineHp = STATE_HP; c.steel = STATE_STEEL;
      if (CBZ.bulletproofCar) CBZ.bulletproofCar(c, true);
      if (role === "state") addFlags(c);
    } else if (role !== "police" && role !== "minister" && role !== "envoy") {
      c.engineHp = SUV_HP; c.steel = SUV_STEEL;
    }
    c._mcHp = c.engineHp == null ? 100 : c.engineHp;
    return c;
  }
  function carLive(c) {
    return !!(c && !c.dead && Array.isArray(CBZ.cityCars) && CBZ.cityCars.indexOf(c) >= 0 && c.group && c.group.parent);
  }
  function removeCar(c) {
    if (!c) return;
    if (c.player || (CBZ.player && CBZ.player._vehicle === c)) return;
    c._motorcade = null;
    const out = function () {
      const L = CBZ.cityCars;
      if (Array.isArray(L)) { const i = L.indexOf(c); if (i >= 0) L.splice(i, 1); }
      if (c.group && c.group.parent) c.group.parent.remove(c.group);
      if (CBZ.bulletproofCar) CBZ.bulletproofCar(c, false);
    };
    if (CBZ.cityCarGone) CBZ.cityCarGone(c, out); else out();      // (one he sees stands there until he does not)
  }

  const pedOpts = function (kind, opts) {
    return Object.assign({
      src: "motorcade", archetype: "security", job: kind === "cop" ? "police officer" : "secret service",
      armed: true, weapon: "Pistol", aggr: 0.55, wealth: 0.4, hp: 140,
      allowVisibleSpawn: true,      // drawn from his first frame: the place has been asked about (unseen)
    }, opts);
  };
  // (key: whoever asks again on the next beat; null then: he is being made, city/occupy.js cityPostBeat)
  function postPed(x, z, kind, opts, key, now) {
    if (!CBZ.cityPostNpc) return null;
    const o = pedOpts(kind, opts);
    let p = null;
    try { p = key ? (now ? CBZ.cityPostBeat.now : CBZ.cityPostBeat)(key, x, z, o) : CBZ.cityPostNpc(x, z, o); } catch (e) { p = null; }
    if (!p) return null;
    p._motorcade = true; p.maxHp = Math.max(p.maxHp || 0, 140);
    p._iOnly = true;              // on duty: the President's orders about a man (city/orders.js), never the street's verbs
    // dress comes from the job: outfits.js jobFit casts "police officer" as the
    // police uniform and "secret service" as the detail's black suit, at spawn
    // and on every re-dress (the old post-spawn dressCop was a second path).
    return p;
  }
  function unpost(p) {
    if (!p) return;
    if (p._cbzArc && CBZ.boarding) CBZ.boarding.alight(p);                                    // (on his way to the door: he is not getting in any more)
    ownSeat(p);
    if (p._mcCar && CBZ.carSeats) { try { CBZ.carSeats.releaseRef(p._mcCar, p); } catch (e) {} }
    if (p.dead) { p._motorcade = false; return; }        // a body stays where it fell
    if (p._cbzDriving && p._cbzDriving.motorcade) p._cbzDriving = null;
    if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); } catch (e) {} }
    p._motorcade = false;
  }
  function seatIn(p, c, slot) {
    if (!p || !c || !c.group || !CBZ.npcLife || !CBZ.npcLife.attach) return false;
    let a = null, parent = c.group;
    if (CBZ.carSeatPlacement) {
      try { const pl = CBZ.carSeatPlacement(c, slot); if (pl) { a = pl.anchor; parent = pl.parent; } } catch (e) { a = null; }
    }
    if (!a) {
      const side = (slot === SEAT_DRIVER || slot === SEAT_REAR) ? 1 : -1, rear = slot === SEAT_PRINCIPAL || slot === SEAT_REAR;
      a = { x: side * 0.42, y: 0.32, z: rear ? -0.85 : 0.15, pose: "sit", state: "sit" };
    }
    slot = a.carSeat || slot;
    // A failed claim must never leave another visible body in the chair.
    if (slot === SEAT_DRIVER && c.npcDriver && c.npcDriver !== p && !c.npcDriver.dead) return false;
    if (!claimSeat(p, c, slot)) return false;
    let ok = false;
    try { ok = !!CBZ.npcLife.attach(p, parent, a); } catch (e) { ok = false; }
    if (!ok) { CBZ.carSeats?.releaseRef?.(c, p); return false; }
    p.inCar = c; p.controlled = true; p._mcCar = c; p._mcSlot = slot; p.staffPost = null;
    return true;
  }
  // who got in by the door (city/boarding.js) is from then on the column's man in that seat, like one who sat there from the start
  function ownSeat(p) {
    const s = p._cbzSeat; if (!s) return false;
    if (s.veh._cbzCrew && s.veh._cbzCrew[s.id] === p) s.veh._cbzCrew[s.id] = null;
    p._cbzSeat = null; p._mcCar = s.veh; p._mcSlot = s.id; p.inCar = s.veh; p.controlled = true; p.staffPost = null;
    return true;
  }
  /* HE WALKS TO THE DOOR, OPENS IT AND GETS IN. -> true: he sits there. False: he is on his way, ask again on the next beat. */
  function getIn(p, c, slot) {
    if (p._cbzSeat && p._cbzSeat.veh === c) ownSeat(p);
    if (p._mcCar === c && p.inCar === c) return true;
    if (p._cbzArc || p.dead || !CBZ.boarding) return false;
    p.staffPost = null; p.controlled = true;
    if (CBZ.setCharPose && p.char) { try { CBZ.setCharPose(p.char, "stand"); } catch (e) {} }
    try { CBZ.boarding.board(p, c, { role: slot === SEAT_DRIVER ? "driver" : "guard", slot: slot }); } catch (e) {}
    return false;
  }
  // the one occupancy map (city/carseats.js): a body in a chair holds it
  function claimSeat(p, c, slot) {
    const S = CBZ.carSeats;
    if (!S?.claim || !c || !slot) return true;
    try { return S.claim(c, slot, { kind: "npc", ref: p }) !== false; } catch (e) { return false; }
  }
  function unseat(p, x, z) {
    if (!p) return;
    const S = CBZ.carSeats;
    if (S && p._mcCar) { try { S.releaseRef(p._mcCar, p); } catch (e) {} }
    p._mcSlot = null;
    if (CBZ.cityUnseat) { try { CBZ.cityUnseat(p, { x: x, z: z, state: p.dead ? "dead" : "walk" }); } catch (e) {} }
    else if (CBZ.npcLife && CBZ.npcLife.detach) {
      try { CBZ.npcLife.detach(p, { parent: arenaRoot(), state: "walk" }); } catch (e) {}
      if (p.pos) { p.pos.set(x, floorY(x, z), z); if (p.target && p.target.set) p.target.set(x, 0, z); }
    }
    p.inCar = null; p._mcCar = null;
  }
  function walkPed(p, x, z, run) {
    if (!p || p.dead) return;
    p.controlled = true; p.staffPost = null;
    const goal = { x: x, z: z };
    p.path = [goal]; p.finalGoal = goal;
    if (p.target && p.target.set) p.target.set(x, 0, z);
    p.state = run ? "flee" : "walk"; p.pause = 0;
  }
  function holdPed(p, face) {
    if (!p || p.dead) return;
    p.path = null; p.finalGoal = null; p.state = "idle"; p.speed = 0; p.pause = 2;
    if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
    if (face != null && p.group) p.group.rotation.y = face;
  }
  function placePed(p, x, z) {
    if (!p || !p.pos) return;
    p.pos.set(x, floorY(x, z), z);
    if (p.group) p.group.position.copy(p.pos);
    if (p.target && p.target.set) p.target.set(x, 0, z);
  }
  // car-frame points: right = (-cos h, sin h) (the car's local -X, the
  // passenger side), forward = (sin h, cos h)
  function carPoint(c, right, fwd) {
    const h = c.heading || 0;
    return { x: c.pos.x - Math.cos(h) * right + Math.sin(h) * fwd, z: c.pos.z + Math.sin(h) * right + Math.cos(h) * fwd };
  }

  /* ============================================================
     §6  THE COLUMN. One record for the parked column and the moving one.
     ============================================================ */
  const MC = {
    arena: null, sites: null,
    cars: [],                // { car, role, off, driver, crew:[], released }
    adv: null,               // { car, s, v, driver, parked }
    path: null, s: 0, v: 0,
    where: "none",           // "home" | "away" | "none"
    onCourt: false,          // MC.path is the Mansion departure court path
    phase: "none",           // "parked" | "hold" | "drive"
    stopS: 0, stopT: 0, lastBlockCheck: 0,
    doorAgent: null, strays: [], dismiss: [],
    come: null, missT: 0,    // the car on its way up to an empty place (comeUp), and how long the place has been empty in sight
    flashT: 0, flashOn: false,
  };
  let RUN = null;              // the live trip
  let BOARD = null;            // the player's walk to the door
  let runSeq = 0;
  const AUDIT = { runs: 0, evacs: 0, arrivals: 0, posts: 0, lastReason: null, lastDest: null, boarded: 0 };

  function fc(role) { for (let i = 0; i < MC.cars.length; i++) if (MC.cars[i].role === role) return MC.cars[i]; return null; }
  // the detail talks the way a detail talks: short radio calls over an
  // agent's head, never a word to the crowd about where the car is going
  const DETAIL = {
    depart: ["Moving, moving.", "Eagle is moving.", "Rolling. Keep it tight.", "Clear left. Go."],
    seated: ["Eagle is secure.", "Principal in. Doors.", "Package is in the car."],
    arrive: ["Arrival. Eyes up.", "Hands. Watch the hands.", "Rooftops, check your rooftops.", "Stay on him."],
    evac: ["Cover! Cover!", "Get him down!", "Shots fired! Moving!", "Evac, evac, evac!"],
  };
  function detailSay(kind) {
    if (!CBZ.citySay) return;
    const f = fc("state") || MC.cars[0];
    const crew = [];
    if (f && f.crew) for (let i = 0; i < f.crew.length; i++) if (f.crew[i] && !f.crew[i].dead) crew.push(f.crew[i]);
    if (!crew.length) return;
    const pool = DETAIL[kind];
    const a = crew[(Math.random() * crew.length) | 0];
    try { CBZ.citySay(a, pool[(Math.random() * pool.length) | 0], kind === "evac" ? "#ffd76a" : "#d8e6ff", 2.4); } catch (e) {}
  }
  function stateCar() { const f = fc("state"); return f && !f.released && carLive(f.car) ? f.car : null; }
  function liveCars() {
    const out = [];
    for (let i = 0; i < MC.cars.length; i++) { const f = MC.cars[i]; if (f.car && !f.released && carLive(f.car)) out.push(f); }
    return out;
  }
  function minOff() { let m = 0; const L = liveCars(); for (let i = 0; i < L.length; i++) m = Math.min(m, L[i].off); return m; }
  function maxOff() { let m = 0; const L = liveCars(); for (let i = 0; i < L.length; i++) m = Math.max(m, L[i].off); return m; }

  function poseCar(c, q, v) {
    if (!c || !c.pos) return;
    c.pos.x = q.x; c.pos.z = q.z; c.heading = q.h;
    if (c.group && c.group.position !== c.pos) { c.group.position.x = q.x; c.group.position.z = q.z; }
    v = v || 0;
    c.v = v; c.vx = Math.sin(q.h) * v; c.vz = Math.cos(q.h) * v;
    c.wreckT = 0; c._runaway = false; c.abandoned = false; c._playerLeft = false;
    c.ai = false; c.road = null; c.pullover = 0;
    if (c.player && c.group) {
      // vehicles.js stands down for a chauffeured car, so nobody else seats
      // this one on the ground: two probes along the body, pitch from them.
      const f = 1.9, fy = carGround(q.x + Math.sin(q.h) * f, q.z + Math.cos(q.h) * f), by = carGround(q.x - Math.sin(q.h) * f, q.z - Math.cos(q.h) * f);
      const y = (fy + by) / 2;
      c._terrY = y;
      c.group.position.y = y;
      c.group.rotation.set(clamp(-Math.atan2(fy - by, f * 2), -0.3, 0.3), q.h, 0);
    } else if (c.group) c.group.rotation.y = q.h;
  }
  function placeFormation() {
    const L = liveCars();
    for (let i = 0; i < L.length; i++) poseCar(L[i].car, pathAt(MC.path, MC.s + L[i].off), MC.v);
  }

  // ---- staging: the parked column in the motor court ------------------------
  function stale() { return MC.arena !== arena() || MC.sites !== CBZ.govComplexes; }
  function courtPath(site) {
    const pts = courtPoints(site, "dep");
    return makePath(pts, courtRadii(pts.length), slowZones());
  }
  function doorS(P, site) { const d = doorWorld(site); return projectS(P, d.x, d.z); }
  function ensureStaged(force) {
    const site = mansion(); if (!site || !arena()) return false;
    if (stale()) teardown(true);
    if (MC.where === "away") return true;
    if (MC.where === "none") {
      MC.path = courtPath(site); MC.onCourt = true;
      MC.s = doorS(MC.path, site); MC.v = 0; MC.where = "home"; MC.phase = "parked";
      MC.arena = arena(); MC.sites = CBZ.govComplexes;
      MC.cars = FORM.map(function (f) { return { car: null, role: f.role, off: f.off, driver: null, crew: [], released: false }; });
    }
    if (!MC.onCourt || MC.phase !== "parked" && MC.phase !== "hold") return true;
    // (re)fill empty slots, out of sight unless forced
    for (let i = 0; i < MC.cars.length; i++) {
      const f = MC.cars[i];
      if (f.car && carLive(f.car) && !f.released) continue;
      if (f.car && f.car.player) continue;                 // somebody drove off in it
      if (MC.come && MC.come.role === f.role) continue;    // it is on its way here (comeUp)
      const q = pathAt(MC.path, MC.s + f.off);
      if (!force && !carHidden(q)) continue;
      if (f.car && !carLive(f.car)) f.car = null;
      const c = spawnCar(f.role, q.x, q.z, q.h);
      if (c) { f.car = c; f.released = false; poseCar(c, q, 0); }
    }
    if (!MC.adv || !carLive(MC.adv.car)) {
      const q = pathAt(MC.path, MC.s + ADV_OFF);
      if (force || carHidden(q)) {
        const c = spawnCar("advance", q.x, q.z, q.h);
        if (c) { MC.adv = { car: c, s: MC.s + ADV_OFF, v: 0, driver: null, parked: true, staged: true }; poseCar(c, q, 0); }
      }
    }
    return true;
  }
  function teardown(hard) {
    const keep = [];
    const drop = function (c) { if (!c) return; if (hard || unseen(c.pos.x, c.pos.z)) removeCar(c); if (carLive(c) && !c.player) keep.push(c); };
    for (let i = 0; i < MC.cars.length; i++) { const f = MC.cars[i]; dropCrew(f, hard); drop(f.car); }
    if (MC.adv) {
      if (MC.adv.driver) { if (hard) unpost(MC.adv.driver); else MC.dismiss.push({ p: MC.adv.driver, car: MC.adv.car }); }
      drop(MC.adv.car);
    }
    for (let i = 0; i < MC.strays.length; i++) drop(MC.strays[i]);
    if (MC.come) { const J = MC.come; MC.come = null; if (hard) unpost(J.driver); else MC.dismiss.push({ p: J.driver, car: J.car }); drop(J.car); }
    if (MC.doorAgent) { if (hard) unpost(MC.doorAgent); else MC.dismiss.push({ p: MC.doorAgent, car: null }); }
    MC.cars = []; MC.adv = null; MC.strays = keep; MC.doorAgent = null; MC.sentOff = false;
    MC.path = null; MC.where = "none"; MC.phase = "none"; MC.onCourt = false; MC.v = 0;
    if (RUN) { dropPosts(RUN, !!hard); RUN.done = true; RUN = null; }
    darken();
  }
  function dropCrew(f, now) {
    const L = [f.driver, f.next].concat(f.crew || []);
    for (let i = 0; i < L.length; i++) if (L[i] && L[i] !== MC.doorAgent) {
      if (L[i]._cbzArc && CBZ.boarding) CBZ.boarding.alight(L[i]);
      if (now) unpost(L[i]); else MC.dismiss.push({ p: L[i], car: f.car });
    }
    if (f.car && f.car.npcDriver === f.driver) f.car.npcDriver = null;
    f.driver = null; f.next = null; f.crew = [];
  }

  /* A CAR THAT IS MISSING WHILE YOU LOOK AT ITS PLACE COMES UP THE DRIVE. One at a time, the state car first: put on the road to
     the gate where nobody can see it, its driver at the wheel, in through the gate, past the cars that stand there on the
     fountain's side of them, and into its place. */
  function emptySlot(f) { return !(f.car && (f.car.player || carLive(f.car) && !f.released)); }
  function comeUp(site) {
    if (MC.come || MC.yield || MC.where !== "home" || !MC.onCourt || MC.phase !== "parked") { MC.missT = 0; return; }
    const f = MC.cars.filter(emptySlot).sort(function (a, b) { return (b.role === "state") - (a.role === "state"); })[0];
    MC.missT = f ? (MC.missT || 0) + 1 : 0;
    if (MC.missT < 5) return;
    const G = gateOut(site, 1), arr = courtPoints(site, "arr"), RD = graph();
    let r = null, k = 0, far = null, fd = 0;
    for (let i = 0; RD && i < RD.nx.length; i++) { const e = d2(RD.nx[i], RD.nz[i], G.x, G.z); if (e > fd && e < 1500) { fd = e; far = { x: RD.nx[i], z: RD.nz[i] }; } }
    for (const from of choicesFor(null).concat(far || [])) {         // the last kilometre of the way here from somewhere
      r = roadRoute(from, G); k = r.pts.length - 1;
      let w = 0; for (; k > 0 && w < 1100; k--) w += d2(r.pts[k].x, r.pts[k].z, r.pts[k - 1].x, r.pts[k - 1].z);
      if (w > 400 && r.pts.length > 2) break;
    }
    if (!r) return;
    const pts = r.pts.slice(k).concat(arr), radii = r.radii.slice(k).concat(courtRadii(arr.length));
    radii[0] = 0; radii[r.pts.length - k] = 8;
    const P = makePath(pts, radii, slowZones()), d = doorWorld(site), dS = projectS(P, d.x, d.z, Math.max(0, P.len - 140)), gate = projectS(P, G.x, G.z, Math.max(0, dS - 220), dS);
    const near = function (q) { return (CBZ.cityCars || []).some(function (o) { return o && o.pos && d2(o.pos.x, o.pos.z, q.x, q.z) < 9; }); };
    let s = gate - 25; while (s > 8 && !(carHidden(pathAt(P, s)) && !near(pathAt(P, s)))) s -= 15;
    if (s <= 8) { MC.missT = 2; return; }                            // all of it in sight: again in three seconds
    const q = pathAt(P, s), kind = f.role === "police" ? "cop" : "agent", key = "motorcade:come";
    const car = !CBZ.cityCarAhead || CBZ.cityCarAhead(modelOf(f.role)), man = CBZ.cityPostBeat.ahead(key, q.x, q.z, pedOpts(kind, { controlled: true }));
    if (!car || !man) return;
    const c = spawnCar(f.role, q.x, q.z, q.h); if (!c) return;
    const J = { car: c, role: f.role, driver: null, P: P, s: s, v: 0, end: dS + f.off, dS: dS, gate: gate, row: null, look: 0, road: {}, clear: Infinity, man: Infinity, shutT: 0 };
    poseCar(c, q, 0);
    if (!seatDriver(J, kind, key)) { removeCar(c); return; }
    MC.come = J; MC.missT = 0;
  }
  // metres to whoever stands before its bumper; you count for more than the others (they are pushed aside at a walk in the end)
  function manAhead(c) {
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading), P = CBZ.player, out = { d: Infinity, you: false };
    const see = function (p) {
      if (!p || p.dead || p.inCar || !p.pos || Math.abs((p.pos.y || 0) - (c.pos.y || 0)) > 2) return;
      const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, a = dx * fx + dz * fz - 2.7;
      if (a > -0.6 && a < out.d && Math.abs(dx * fz - dz * fx) < 1.7) { out.d = a; out.you = p === P; }
    };
    if (P && !P.driving) see(P);
    const L = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) see(L[i]);
    return out;
  }
  const ease = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  function comeDrive(dt) {
    const J = MC.come, c = J.car, P = J.P, D = J.driver;
    if (!carLive(c) || c.player || D.dead || D.inCar !== c) {        // shot at the wheel, stolen, blown up: a car like any other now
      MC.come = null;
      if (carLive(c) && !c.player) { c._runaway = J.v > 1; c.wreckT = J.v > 1 ? 4 : 0; MC.strays.push(c); }
      if (!D.dead) MC.dismiss.push({ p: D, car: c });
      return;
    }
    if ((J.look -= dt) <= 0) {
      J.look = 0.1; J.clear = sweepRoad(P, J.s - 3, J.s + 3, 40, 0.1, J.road);
      const m = manAhead(c); J.shutT = m.d < 5 && J.v < 0.3 && !m.you ? J.shutT + 0.1 : m.d < 5 && !m.you ? J.shutT : 0;
      J.man = m.d;
    }
    if (!J.row && J.s > J.gate - 4) {                                // those who stand before its place: it goes round them all in one line
      const L = MC.where === "home" && MC.onCourt ? liveCars().map(function (f) { return J.dS + f.off; }).filter(function (s) { return s < J.end - 3; }) : [];
      J.row = L.length ? { a: Math.min.apply(null, L), b: Math.max.apply(null, L) } : { a: 1e9, b: -1e9 };
    }
    const shut = !!(CBZ.protection && CBZ.protection.gateUp && !CBZ.protection.gateUp());
    const stop = shut && J.s < J.gate - 3 ? J.gate - 9 : J.end, sc = stateCar();
    let vt = Math.min(V_TOWN, capAt(P, J.s, false), Math.sqrt(2 * BRAKE_N * Math.max(0, stop - J.s)));
    if (J.clear < 1e9) vt = Math.min(vt, Math.sqrt(2 * BRAKE_N * Math.max(0, J.clear - 5)));
    if (J.man < 1e9) vt = Math.min(vt, J.shutT > 6 ? 1.2 : Math.sqrt(2 * BRAKE_N * Math.max(0, J.man - 2.2)));
    if (RUN && RUN.phase === "drive" && sc && d2(sc.pos.x, sc.pos.z, c.pos.x, c.pos.z) < 60) vt = 0;       // (the column is rolling out: it waits for them)
    J.v = Math.max(0, J.v + clamp(vt - J.v, -BRAKE_N * 1.5 * dt, ACC_N * dt));
    J.s = Math.min(J.end, J.s + J.v * dt);
    const R = J.row, lat = function (s) { return R ? 3.2 * Math.min(ease((s - R.a + 12) / 7.5), ease((R.b + 12 - s) / 7.5)) : 0; };
    const q = pathAt(P, J.s), l = lat(J.s), h = q.h;
    poseCar(c, { x: q.x + Math.cos(h) * l, z: q.z - Math.sin(h) * l, h: h + Math.atan(lat(J.s + 0.5) - lat(J.s - 0.5)) }, J.v);
    if (J.s < J.end - 0.05 || J.v > 0.3) return;
    MC.come = null;
    const f = MC.where === "home" && MC.onCourt && (MC.phase === "parked" || MC.phase === "hold") ? MC.cars.filter(emptySlot).find(function (x) { return x.role === J.role; }) : null;
    if (f) { f.car = c; f.driver = D; f.crew = []; f.released = false; poseCar(c, pathAt(MC.path, MC.s + f.off), 0); }
    else { MC.strays.push(c); MC.dismiss.push({ p: D, car: c }); }
  }
  // (the column does not roll out while that car is on the court)
  function comingIn() { return !!(MC.come && MC.come.s > MC.come.gate - 12); }

  /* THE DRIVERS ARE IN THEIR CARS BEFORE YOU COME OUT. Five men used to come
     into being in the seats of five parked cars at the moment you got into
     yours, four of them in plain view through the glass. A parked column is
     crewed where nobody can see it done (you are upstairs, or away), one car a
     second, and the men stay at the wheel between rides. Where you can see it,
     he comes on foot from where you cannot, opens the door and gets in. */
  function columnCars() { return liveCars().concat(MC.adv && carLive(MC.adv.car) ? [MC.adv] : []); }
  function manCars() {
    if (MC.where !== "home" || !MC.onCourt || RUN) return;
    const L = columnCars();
    for (let i = 0; i < L.length; i++) if (!manCar(L[i], i)) return;
    const f = fc("follow");
    if (f && f.car && carLive(f.car) && !f.crew.length && manHidden(f.car.pos)) seatFollow(f, "motorcade:follow");
  }
  // -> true: somebody is at its wheel (or it is not ours to man). late: he cannot be waited for any longer
  function manCar(f, i, late) {
    const c = f.car, key = "motorcade:driver " + i, kind = f.role === "police" ? "cop" : "agent";
    if ((f.driver && !f.driver.dead) || (c.player && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(c)))) return true;
    if (f.next && (f.next.dead || !f.next.group || !f.next.group.parent)) f.next = null;
    if (!f.next && (late || manHidden(c.pos))) return seatDriver(f, kind, key, late);
    if (!f.next) f.next = walkUp(c, kind, key);
    if (!f.next || !getIn(f.next, c, SEAT_DRIVER)) return false;
    atWheel(f, f.next); f.next = null;
    return true;
  }
  // a man for a car somebody looks at: he starts where nobody does, in the house or round its corner
  function walkUp(c, kind, key) {
    const N = CBZ.navGrid, y = floorY(c.pos.x, c.pos.z);
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 4 + 0.3, r = 24 + 16 * (i >> 3), q = { x: c.pos.x + Math.sin(a) * r, z: c.pos.z + Math.cos(a) * r };
      if (!manHidden(q) || N && N.inWindow(q.x, q.z) && !N.standable(q.x, q.z) || Math.abs(floorY(q.x, q.z) - y) > 1.5) continue;
      return postPed(q.x, q.z, kind, { controlled: true }, key);
    }
    return null;
  }
  function atWheel(f, d) {
    f.driver = d; f.car.npcDriver = d;
    d._cbzDriving = { car: f.car, motorcade: true };   // boardingHolds + cityPaxChauffeured
  }
  function seatDriver(f, kind, key, now) {
    const c = f.car, p = carPoint(c, -2.2, 0), d = postPed(p.x, p.z, kind, { controlled: true }, key, now);
    if (!d) return false;
    if (!seatIn(d, c, SEAT_DRIVER)) { unpost(d); return false; }
    atWheel(f, d);
    return true;
  }
  function seatFollow(f, key, now) {
    const c = f.car, p = carPoint(c, 2.2, 0), a = postPed(p.x, p.z, "agent", { controlled: true, weapon: "SMG" }, key, now);
    if (a && seatIn(a, c, SEAT_PRINCIPAL)) f.crew.push(a); else if (a) unpost(a);
  }

  /* CREWED UP FOR A TRIP, asked on every beat while he boards. -> true: a man at every wheel, and the door agent in front of him in
     the state car (he walks round the open door and gets in; he used to be in the seat from one frame to the next). */
  function crewUp(R, late) {
    const L = columnCars(); let all = true;
    for (let i = 0; i < L.length; i++) if (!manCar(L[i], i, late)) all = false;
    const A = MC.adv;                                                // the advance car leaves as soon as somebody drives it
    if (A && !R.advOut && A.driver && !A.driver.dead && carLive(A.car)) { R.advOut = true; A.parked = false; A.staged = false; }
    const f = fc("state"), a = MC.doorAgent && !MC.doorAgent.dead ? MC.doorAgent : null;
    if (f && f.car && carLive(f.car) && !f.crew.length && a) {
      if (manHidden(a.pos) && !a._cbzArc ? seatIn(a, f.car, SEAT_FRONT) : getIn(a, f.car, SEAT_FRONT)) { f.crew.push(a); MC.doorAgent = null; }
      else if (!late) all = false;
    }
    return all;
  }

  // ---- building a trip's path from wherever the column is -------------------
  function uTurn(x, z, h) {
    const seg = CBZ.roadSegmentAt ? (function () { try { return CBZ.roadSegmentAt(x, z, 3); } catch (e) { return null; } })() : null;
    const fx = Math.sin(h), fz = Math.cos(h);
    let nx = -Math.cos(h), nz = Math.sin(h), o = 0, hw = 9;           // default: swing right
    if (seg) {
      hw = Math.max(4, (seg.w != null ? seg.w : 18) / 2);
      const lat = seg.vertical ? x - seg.x : z - seg.z;
      if (Math.abs(lat) > 0.4) { o = Math.abs(lat); nx = seg.vertical ? Math.sign(lat) : 0; nz = seg.vertical ? 0 : Math.sign(lat); }
    }
    const R = clamp(Math.max(o, 5), 3.5, Math.max(3.5, hw - 1.2));
    const W = function (a, l) { return { x: x + fx * a + nx * (l - o), z: z + fz * a + nz * (l - o) }; };
    const pts = [W(0, o), W(5, o)];
    if (R > o + 0.3) pts.push(W(9, R));
    const A0 = 13;
    for (let k = 1; k < 12; k++) { const ph = Math.PI * k / 12; pts.push(W(A0 + R * Math.sin(ph), R * Math.cos(ph))); }
    pts.push(W(A0 - 1, -R));
    pts.push(W(A0 - 6, -o));
    pts.push(W(A0 - 12, -o));
    return pts;
  }
  function buildTrip(to) {
    const site = mansion(); if (!site) return null;
    const home = isHome(to);
    let pts = [], radii = [], junctions = [], sState = 0;
    if (MC.where === "home" && MC.onCourt) {
      const dep = courtPoints(site, "dep");
      pts = dep.slice(); radii = courtRadii(dep.length);
      sState = MC.s;
      if (!home) {
        const r = roadRoute(dep[dep.length - 1], to);
        for (let i = 1; i < r.pts.length; i++) { pts.push(r.pts[i]); radii.push(r.radii[i]); }
        radii[dep.length - 1] = 6;
        junctions = r.junctions;
      }
    } else {
      // keep the formation where it is: its own stretch of the old path first
      const lo = MC.s + minOff() - 4, hi = MC.s + maxOff();
      const sl = pathSlice(MC.path, lo, hi);
      pts = sl.pts; radii = sl.radii;
      sState = MC.s - lo;
      const lead = pathAt(MC.path, hi);
      const target = home ? gateOut(site, 1) : to;
      let r = roadRoute(lead, target);
      // does the route leave forwards? if not, turn the column round first
      let fwd = true;
      for (let i = 1; i < r.pts.length; i++) {
        const dx = r.pts[i].x - lead.x, dz = r.pts[i].z - lead.z, d = Math.hypot(dx, dz);
        if (d > 8) { fwd = (dx * Math.sin(lead.h) + dz * Math.cos(lead.h)) / d > 0.1; break; }
      }
      let start = 1;
      if (!fwd) {
        const u = uTurn(lead.x, lead.z, lead.h);
        for (let i = 1; i < u.length; i++) { pts.push(u[i]); radii.push(0); }
        const e = u[u.length - 1];
        r = roadRoute(e, target);
        start = 1;
      }
      for (let i = start; i < r.pts.length; i++) { pts.push(r.pts[i]); radii.push(r.radii[i]); }
      junctions = r.junctions;
    }
    if (home) {
      const arr = courtPoints(site, "arr");
      for (let i = 0; i < arr.length; i++) { pts.push(arr[i]); radii.push(i === arr.length - 1 ? 0 : 8); }
    }
    radii[0] = 0; radii[radii.length - 1] = 0;
    const P = makePath(pts, radii, slowZones());
    P.poly = pts;
    let stopS;
    if (home) { const d = doorWorld(site); stopS = projectS(P, d.x, d.z, Math.max(0, P.len - 140)); }
    else stopS = Math.max(sState + 1, P.len - maxOff() - 14);          // the advance car parks at the very end
    P.junctions = [];
    for (let i = 0; i < junctions.length; i++) {
      const j = junctions[i], s = projectS(P, j.x, j.z);
      const q = pathAt(P, s);
      if (d2(q.x, q.z, j.x, j.z) < 14) P.junctions.push({ x: j.x, z: j.z, s: s });
    }
    return { P: P, sState: sState, stopS: stopS, home: home };
  }
  // back onto the parked court path (valid only while the column has not moved)
  function rebaseCourt() {
    const site = mansion(); if (!site || MC.where !== "home") return;
    MC.path = courtPath(site); MC.onCourt = true; MC.s = doorS(MC.path, site); MC.v = 0;
    MC.phase = "parked";
    advHome();
    placeFormation();
  }
  // the advance car on the court again: it stays where it stands. One that is out on the road goes when nobody looks
  function advHome() {
    const A = MC.adv; if (!A || !carLive(A.car)) return;
    const s = projectS(MC.path, A.car.pos.x, A.car.pos.z), q = pathAt(MC.path, s);
    if (s > MC.s + maxOff() + 6 && s < MC.s + ADV_OFF + 20 && d2(q.x, q.z, A.car.pos.x, A.car.pos.z) < 4 && A.v < 0.5) { A.s = s; A.v = 0; A.parked = true; A.staged = true; return; }
    MC.strays.push(A.car); if (A.driver) MC.dismiss.push({ p: A.driver, car: A.car }); MC.adv = null;
  }
  function adoptTrip(T) {
    MC.path = T.P; MC.s = T.sState; MC.stopS = T.stopS; MC.onCourt = false; MC.stopT = 0;
    // the advance car re-bases onto the new path by projection (it may be
    // anywhere ahead, or parked at the end of the last trip)
    if (MC.adv && carLive(MC.adv.car)) MC.adv.s = projectS(T.P, MC.adv.car.pos.x, MC.adv.car.pos.z);
  }

  /* ---- the public verb ----------------------------------------------------- */
  function makeHandle(R) {
    return {
      id: R.id,
      get phase() { return R.phase; },
      get done() { return !!R.done; },
      get route() { return R.route; },
      principal: R.principal, to: R.to,
      abort: function (why) { if (RUN === R) abort(why); },
      evacuate: function (why) { if (RUN === R) evacuate(why); },
      depart: function () { if (RUN === R && R.phase === "venue") R.dwellT = 0; },
    };
  }
  function run(opts) {
    opts = opts || {};
    if (!playing()) return null;
    const site = mansion(); if (!site || !arena()) return null;
    let principal = opts.principal;
    if (principal === "player" || principal === CBZ.player || principal == null) principal = "player";
    /* NOBODY ABOARD: the column makes room (yieldCourt below). It only ever went away where nobody looked, and a President who
       waited for his guest at the foot of the steps looked at his own five cars the whole time: they stood there, the guest
       never came, and after two minutes and a half the visit was called off. */
    if (opts.empty) principal = { name: "", empty: true };
    const npc = principal !== "player";
    if (npc && !opts.empty) {
      if (!principal || principal.dead || !principal.pos) return null;
      if (principal._agencyRiding || principal._agencyOp === "finale") return null;   // the Hitman finale owns him
    }
    if (RUN && !RUN.done) {
      if (RUN.phase === "drive" || RUN.phase === "evac" || RUN.phase === "onfoot") return null;
      if (RUN.phase === "board" && (RUN.npc || npc)) return null;
      if (RUN.npc && RUN.p && RUN.p.ped && !RUN.p.ped.dead && RUN.p.stage !== "inside") return null;
      finishRun(RUN, "replaced");
    }
    const to = opts.to && isFinite(opts.to.x) && isFinite(opts.to.z) ? { x: +opts.to.x, z: +opts.to.z }
      : (function () { const c = choicesFor(null)[0]; return c ? { x: c.x, z: c.z } : null; })();
    if (!to) return null;
    ensureStaged();
    if (!stateCar()) return null;                                // (it is coming up the drive: comeUp)
    if (isHome(to) && MC.where === "home") return null;          // already there
    const T = buildTrip(to); if (!T) return null;
    adoptTrip(T);
    const R = {
      empty: !!opts.empty, id: ++runSeq, principal: principal, npc: npc, to: to, name: opts.name || null, home: T.home,
      route: T.P.poly.map(function (p) { return { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 }; }),
      phase: "board", t: 0, panic: false, reason: null, posts: [], advT: opts.advance != null ? +opts.advance : (npc ? ADVANCE_LEAD : 0),
      dwell: opts.dwell != null ? +opts.dwell : 40, dwellT: 0, onArrive: opts.onArrive, onAbort: opts.onAbort, onDone: opts.onDone,
      p: null, lastHp: null, shotsSeen: 0,
    };
    R.handle = makeHandle(R);
    RUN = R; AUDIT.runs++; AUDIT.lastDest = opts.name || (to.x.toFixed(0) + "," + to.z.toFixed(0));
    MC.phase = "hold";
    crewUp(R);
    const sc = stateCar();
    R.lastHp = sc ? sc.engineHp : null;
    R.lastShot = sc ? (sc._shotDmg || 0) : null;
    if (!R.empty) planPosts(R);
    if (npc && !R.empty) startPrincipalBoard(R);
    if (!R.empty) emit("motorcade", { phase: "start", to: to, route: R.route, principal: npc ? "npc" : "player" });
    return R.handle;
  }

  function depart(R) {
    R.phase = "drive"; MC.phase = "drive"; MC.stopT = 0;
    MC.onCourt = false; MC.where = "away";                        // the column has left its stand
    MC.shutSaid = 0; MC.shutT = 0;
    if (R.empty) return;                                          // (five cars drive off the court: nobody announces it)
    detailSay("depart");
    if (CBZ.sfxAt) { const c = stateCar(); if (c) { try { CBZ.sfxAt("door_close", c.pos.x, c.pos.z, { volume: 0.5 }); } catch (e) {} } }
    emit("motorcade", { phase: "depart", to: R.to, route: R.route });
  }

  function finishRun(R, why) {
    if (!R || R.done) return;
    R.done = true; R.phase = "done";
    dropPosts(R, false);
    darken();
    if (R.p && R.p.saved && R.p.ped && !R.p.ped.dead && R.p.stage !== "inside") restorePrincipal(R, true);
    if (RUN === R) RUN = null;
    if (why === "abort" && typeof R.onAbort === "function") { try { R.onAbort(R.handle, R.reason); } catch (e) {} }
    if (typeof R.onDone === "function") { try { R.onDone(R.handle, why); } catch (e) {} }
    // (home again the drivers stay at the wheel: manCars)
  }

  /* PEOPLE IN THE ROAD. A crowd at the Mansion's gate stands on the road he
     leaves by. The column used to drive through it at the speed of the bend:
     a massacre, and every one of them on his account (page, 2026-12-22: a ride
     into town past the protest, and the President was taken from office and
     put in a cell). People who are only shouting make way for a car that comes
     at a walk; people who are angry stand where they are, and then this road
     is closed: the man in front says so, once, and the car waits. Under fire it
     goes at a pace that pushes people aside and puts nobody under a wheel. */
  const ROAD_SHUT = ["They've closed the road, sir. We're not getting out this way.", "They won't move, sir. The helicopter's on the pad."];
  function carSay(line) {
    const c = fc("state") || MC.cars[0], a = c && c.crew ? c.crew.filter(function (p) { return p && !p.dead; })[0] : null;
    if (a && CBZ.citySay) { try { CBZ.citySay(a, line, "#d8e6ff", 3.4); } catch (e) {} }
  }
  function throughCrowd(dt, panic) {
    MC.crowdT = (MC.crowdT || 0) - dt;
    if (MC.crowdT <= 0) {
      MC.crowdT = 0.2;
      const M = CBZ.mob, L = M && M.ahead ? liveCars() : [];
      const look = function (c, len, half) { return M.ahead(c.pos.x, c.pos.z, Math.sin(c.heading), Math.cos(c.heading), len, half); };
      const A = MC.adv;
      MC.advCap = Infinity;
      if (A && !A.parked && carLive(A.car) && !A.car.player && M && M.ahead) {
        const q = look(A.car, 16, 1.5), hot = q && (q.mood === "angry" || q.mood === "furious");
        MC.advCap = q ? (hot ? (q.d < 5 ? 0 : Math.sqrt(2 * BRAKE_N * (q.d - 4.5))) : 1.5) : look(A.car, 12, 4) ? 3.2 : Infinity;
      }
      MC.crowd = null; MC.beside = null;
      let f = L[0]; for (let i = 1; i < L.length; i++) if (L[i].off > f.off) f = L[i];
      if (f && f.car) MC.crowd = look(f.car, 9 + MC.v * 1.6, 1.5);
      // (until the last car of the column is out from among them)
      for (let i = 0; i < L.length && !MC.crowd && !MC.beside; i++) MC.beside = look(L[i].car, L[i] === f ? 12 + MC.v * 1.6 : 7, 4);
    }
    const q = MC.crowd, hot = !!q && (q.mood === "angry" || q.mood === "furious"), shut = !panic && MC.v < 0.4 && (MC.advCap === 0 || (hot && q.d <= 4.5));
    MC.shutT = shut ? (MC.shutT || 0) + dt : 0;
    if (MC.shutT > 3 && !MC.shutSaid) { MC.shutSaid = 1; carSay(ROAD_SHUT[0]); }
    if (MC.shutT > 12 && MC.shutSaid === 1 && heliAlive()) { MC.shutSaid = 2; carSay(ROAD_SHUT[1]); }
    if (!q) return MC.beside ? (panic ? 6 : 3.2) : Infinity;          // people either side of the lane: past them, not at them
    if (panic) return 2.1;
    if (!hot) return 1.5;
    if (q.d > 4.5) return Math.max(0.6, Math.sqrt(2 * BRAKE_N * (q.d - 4)));
    return 0;
  }

  // ---- the per-frame drive -------------------------------------------------
  function tickDrive(dt) {
    const R = RUN, P = MC.path;
    if (!P) return;
    if (MC.phase === "drive") {
      const panic = !!(R && R.panic);
      let vt = Infinity;
      const L = liveCars();
      for (let i = 0; i < L.length; i++) vt = Math.min(vt, capAt(P, MC.s + L[i].off, panic));
      const brake = panic ? BRAKE_E : BRAKE_N;
      vt = Math.min(vt, Math.sqrt(2 * brake * Math.max(0, MC.stopS - MC.s)));
      // the advance car is on the same path: the column never drives into it.
      // scanRoad ignores convoy cars, so this is the only thing that keeps a
      // column car off its bumper (the state car used to rear-end it at
      // 13 m/s, and the crash read as "the state car is under fire": an
      // evacuation home in the middle of every ride).
      const A0 = MC.adv;
      if (A0 && carLive(A0.car) && !A0.car.player) {
        let behind = -Infinity;                           // the column car nearest behind it
        for (let i = 0; i < L.length; i++) { const cs = MC.s + L[i].off; if (cs < A0.s && cs > behind) behind = cs; }
        if (behind > -Infinity) vt = Math.min(vt, Math.sqrt(2 * brake * Math.max(0, A0.s - behind - ADV_GAP)));
      }
      let held = vt < 0.5 ? (MC.stopS - MC.s < 1 ? "at its stop" : "the advance car or the road's own limit") : null;
      if (!panic) {
        vt = Math.min(vt, townCap(), MC.clear < 1e9 ? Math.sqrt(2 * BRAKE_N * Math.max(0, MC.clear - 9)) : Infinity);
        if (MC.blocked) { vt = 0; held = "something on the road"; }
      }
      const vc = throughCrowd(dt, panic);
      if (vc < vt) { vt = vc; if (vc < 0.5) held = "people on the road (" + (MC.crowd ? MC.crowd.mood : "?") + ")"; }
      MC.held = held;                               // for whoever asks (activeRead)
      const acc = panic ? ACC_E : ACC_N;
      MC.v += clamp(vt - MC.v, -brake * 1.5 * dt, acc * dt);
      if (MC.v < 0) MC.v = 0;
      MC.s += MC.v * dt;
      if (MC.s > MC.stopS) MC.s = MC.stopS;
      placeFormation();
      const hp = R && R.npc && R.p && R.p.ped;
      if (hp && hp._mcHidden && !hp.dead) { const c = stateCar(); if (c) { hp.pos.set(c.pos.x, c.pos.y || 0, c.pos.z); if (hp.group) hp.group.position.copy(hp.pos); } }
      if (MC.s >= MC.stopS - 0.05 && MC.v < 0.35) { MC.v = 0; placeFormation(); reached(); }
    }
    // the advance car: its own s on the same path, ahead, faster, parks at the end
    const A = MC.adv;
    if (A && !A.parked && carLive(A.car) && !A.car.player && P) {
      const end = P.len;
      let vt = Math.min(MC.phase === "drive" ? Math.max(16, MC.v * 1.15 + 1) : 16, capAt(P, A.s, false) * 1.15, Math.sqrt(2 * BRAKE_N * Math.max(0, end - A.s)), MC.advCap != null ? MC.advCap : Infinity);
      // never run into the back of the column (a new trip's path starts behind it)
      // Only a car wholly BEHIND the column (a new trip's path can start behind
      // it) holds back. One level with or ahead of any column car drives its
      // own profile and the column yields to it (tickDrive above). The old
      // rule slowed it to 0.9x the column whenever it was less than 14 m
      // ahead of the FRONT car, which included sitting between the lead car
      // and the state car: exactly when the column was closing on it.
      if (MC.phase === "drive" || MC.phase === "hold") { if (A.s < MC.s + minOff() - 2) vt = Math.min(vt, MC.phase === "drive" ? MC.v * 0.9 : 0); }
      A.v += clamp(vt - A.v, -BRAKE_N * 1.5 * dt, 3 * dt);
      if (A.v < 0) A.v = 0;
      A.s = Math.min(end, A.s + A.v * dt);
      poseCar(A.car, pathAt(P, A.s), A.v);
      if (A.s >= end - 0.05 && A.v < 0.3) { A.parked = true; A.v = 0; poseCar(A.car, pathAt(P, A.s), 0); }
    }
  }

  // the column has reached its stop
  function reached() {
    const R = RUN;
    MC.phase = "parked";
    if (!R) return;
    if (R.halting) { R.halting = false; R.phase = "halted"; return; }
    AUDIT.arrivals++;
    const site = mansion();
    if (R.home) {
      // back on the court: re-base onto the departure court path (the
      // arrival path's last stretch IS the departure path's first stretch)
      MC.where = "home";
      if (site) { MC.path = courtPath(site); MC.onCourt = true; MC.s = doorS(MC.path, site); placeFormation(); }
      advHome();
      emit("motorcade", { phase: "home", reason: R.panic ? R.reason : null });
      if (R.npc && R.p && R.p.ped && !R.p.ped.dead) { principalOut(R, true); R.phase = "home"; }
      else finishRun(R, R.panic ? "evac" : "home");
      return;
    }
    MC.where = "away";
    R.phase = "venue"; if (R.empty) return;
    emit("motorcade", { phase: "arrive", to: R.to });
    if (typeof R.onArrive === "function") { try { R.onArrive(R.handle); } catch (e) {} }
    if (R.npc && R.p && R.p.ped && !R.p.ped.dead) principalOut(R, false);
  }

  /* ---- the NPC principal: door to car to venue and back -------------------- */
  function startPrincipalBoard(R) {
    const p = R.principal, c = stateCar(), site = mansion();
    R.p = { ped: p, stage: "toCar", t: 0, saved: { staffPost: p.staffPost, controlled: p.controlled, x: p.pos.x, y: p.pos.y, z: p.pos.z, face: p.group ? p.group.rotation.y : 0 } };
    p._motorcadeRide = true;
    // a principal upstairs (the office) is brought down to the door out of sight
    if (site && Math.abs((p.pos.y || 0) - floorY(site.cx, site.cz - 8.5)) > 1.5) R.p.needsDown = true;
    if (c && !R.p.needsDown) { const d = carPoint(c, 1.9, -0.9); walkPed(p, d.x, d.z, false); }
  }
  function principalIn(R) {
    const c = stateCar(), p = R.p && R.p.ped;
    if (!c || !p || p.dead) return false;
    if (!seatIn(p, c, SEAT_PRINCIPAL)) {           // no seat anchor: ride hidden, pinned to the car
      p.controlled = true; p.staffPost = null; p._mcHidden = true;
      if (p.group) p.group.visible = false;
    }
    R.p.stage = "seated";
    detailSay("seated");
    if (CBZ.sfxAt) { try { CBZ.sfxAt("door_close", c.pos.x, c.pos.z, { volume: 0.5 }); } catch (e) {} }
    return true;
  }
  function principalOut(R, home) {
    const c = stateCar(), p = R.p && R.p.ped, site = mansion();
    if (!p || p.dead) return;
    const d = c ? carPoint(c, 1.9, -0.9) : { x: p.pos.x, z: p.pos.z };
    if (p._mcHidden) { p._mcHidden = false; if (p.group) p.group.visible = true; placePed(p, d.x, d.z); }
    else unseat(p, d.x, d.z);
    if (home && site) {
      R.p.stage = "toDoor"; R.p.t = 0;
      walkPed(p, site.cx, site.cz - 16, !!R.panic);
    } else {
      R.p.stage = "toVenue"; R.p.t = 0;
      // the spot: the place itself if a body can walk it, else the gate
      let vx = R.to.x, vz = R.to.z;
      if (d2(vx, vz, p.pos.x, p.pos.z) > 70) { const k = 60 / d2(vx, vz, p.pos.x, p.pos.z); vx = p.pos.x + (vx - p.pos.x) * k; vz = p.pos.z + (vz - p.pos.z) * k; }
      R.p.venue = { x: vx, z: vz };
      walkPed(p, vx, vz, false);
    }
  }
  function restorePrincipal(R, placeNow) {
    const p = R.p && R.p.ped; if (!p || p.dead) return;
    const S = R.p.saved;
    p._motorcadeRide = false;
    if (p._npcAttached) unseat(p, p.pos.x, p.pos.z);
    if (p._mcHidden) { p._mcHidden = false; if (p.group) p.group.visible = true; }
    if (placeNow && S) { p.pos.set(S.x, S.y, S.z); if (p.group) p.group.position.copy(p.pos); if (p.target && p.target.set) p.target.set(S.x, 0, S.z); }
    if (S) { p.staffPost = S.staffPost; p.controlled = S.controlled; holdPed(p, S.face); }
    R.p.stage = "inside";
  }
  // 4 Hz: the principal's legs
  function tickPrincipal(R, dt) {
    const P = R.p; if (!P || !P.ped) return;
    const p = P.ped, c = stateCar(), site = mansion();
    if (p.dead) {
      if (P.stage !== "dead") { P.stage = "dead"; if (!R.panic && R.phase !== "home") evacuate("the principal is down"); }
      return;
    }
    P.t += dt;
    if (P.stage === "toCar") {
      if (P.needsDown && site) {
        if (unseen(site.cx, site.cz - 9) || P.t > 8) { placePed(p, site.cx, site.cz - 9); P.needsDown = false; if (c) { const d = carPoint(c, 1.9, -0.9); walkPed(p, d.x, d.z, !!R.panic); } }
        return;
      }
      if (!c) return;
      const d = carPoint(c, 1.9, -0.9);
      if (d2(p.pos.x, p.pos.z, d.x, d.z) < 1.8 || P.t > 35) {
        if (P.t > 35) placePed(p, d.x, d.z);
        principalIn(R);
      } else if (P.t % 3 < dt) walkPed(p, d.x, d.z, !!R.panic);       // re-path now and then
      return;
    }
    if (P.stage === "toVenue") {
      const v = P.venue;
      if (d2(p.pos.x, p.pos.z, v.x, v.z) < 2 || P.t > 45) { holdPed(p, Math.atan2(R.to.x - p.pos.x, R.to.z - p.pos.z)); P.stage = "atVenue"; P.t = 0; R.dwellT = R.dwell; detailSay("arrive"); }
      return;
    }
    if (P.stage === "atVenue") {
      R.dwellT -= dt;
      if (R.dwellT <= 0) { P.stage = "backToCar"; P.t = 0; if (c) { const d = carPoint(c, 1.9, -0.9); walkPed(p, d.x, d.z, !!R.panic); } }
      return;
    }
    if (P.stage === "backToCar") {
      if (!c) return;
      const d = carPoint(c, 1.9, -0.9);
      if (d2(p.pos.x, p.pos.z, d.x, d.z) < 1.8 || P.t > 40) {
        if (P.t > 40) placePed(p, d.x, d.z);
        principalIn(R);
        headHome(R, !!R.panic);
      } else if (P.t % 3 < dt) walkPed(p, d.x, d.z, !!R.panic);
      return;
    }
    if (P.stage === "toDoor") {
      const S = P.saved;
      const dd = site ? d2(p.pos.x, p.pos.z, site.cx, site.cz - 16) : 0;
      const pl = CBZ.player && CBZ.player.pos;
      const lost = P.t > 20 && dd > 60 && unseen(p.pos.x, p.pos.z) && (!pl || d2(pl.x, pl.z, p.pos.x, p.pos.z) > 200);
      if (lost && S) { restorePrincipal(R, true); finishRun(R, "evac"); return; }
      if (dd >= 2.2 && !(dd < 60 && P.t > 30)) { if (site && P.t % 4 < dt) walkPed(p, site.cx, site.cz - 16, !!R.panic); return; }
      if (site) {
        if (S && Math.abs(S.y - (p.pos.y || 0)) > 1.5) {
          if (unseen(p.pos.x, p.pos.z) || P.t > 38) { restorePrincipal(R, true); finishRun(R, R.panic ? "evac" : "home"); }
        } else {
          if (S && d2(S.x, S.z, p.pos.x, p.pos.z) > 2) { walkPed(p, S.x, S.z, false); P.stage = "toPost"; P.t = 0; }
          else { restorePrincipal(R, false); finishRun(R, R.panic ? "evac" : "home"); }
        }
      }
      return;
    }
    if (P.stage === "toPost") {
      const S = P.saved;
      if (!S || d2(p.pos.x, p.pos.z, S.x, S.z) < 1.5 || P.t > 30) { restorePrincipal(R, P.t > 30); finishRun(R, R.panic ? "evac" : "home"); }
    }
  }

  function headHome(R, panic) {
    const site = mansion(); if (!site) return;
    if (panic) R.panic = true;
    // (he is bleeding on the back seat: to the hospital, not home. city/rescue.js carries him in)
    const H = panic && !R.npc && CBZ.cityRescue && CBZ.cityRescue.bound ? CBZ.cityRescue.bound() : null;
    const T = (H && buildTrip({ x: H.x, z: H.z })) || buildTrip({ x: site.gate.x, z: site.gate.z });
    if (!T) return;
    adoptTrip(T);
    R.home = !H; R.route = T.P.poly.map(function (p) { return { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 }; });
    R.phase = panic ? "evac" : "drive";
    MC.phase = "drive"; MC.stopT = 0;
    if (MC.adv && carLive(MC.adv.car)) { MC.strays.push(MC.adv.car); if (MC.adv.driver) MC.dismiss.push({ p: MC.adv.driver, car: MC.adv.car }); MC.adv = null; }
    emit("motorcade", { phase: panic ? "evac" : "return", route: R.route });
  }

  /* ============================================================
     §7  THREATS — shots, a hit on the car, a blocked road; and the panic.
     ============================================================ */
  const SHOTS = [];
  function wrapEvents() {
    const orig = CBZ.cityPostEvent;
    if (typeof orig !== "function" || orig._motorcade) return;
    const w = function (ev) {
      try {
        if (RUN && ev && ev.pos && /gun|shot|explo|blast|bomb/.test(String(ev.type || ""))) {
          SHOTS.push({ x: +ev.pos.x || 0, z: +ev.pos.z || 0, t: SIMT });
          if (SHOTS.length > 16) SHOTS.shift();
        }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
    for (const k in orig) { try { w[k] = orig[k]; } catch (e) {} }
    w._motorcade = true;
    CBZ.cityPostEvent = w;
  }
  function inConvoy(c) { return !!(c && c._motorcade); }

  // the road ahead of the front car, a point every six metres as far as it needs to stop in
  const LOOK = [];
  function lookAhead(s, len) {
    let n = 0;
    for (let d = 0; d <= len; d += 6, n++) { const q = pathAt(MC.path, s + d), o = LOOK[n] || (LOOK[n] = { x: 0, z: 0, h: 0, d: 0 }); o.x = q.x; o.z = q.z; o.h = q.h; o.d = d; }
    LOOK.n = n; return n;
  }
  function stopIn(v) { return 9 + v * v / (2 * BRAKE_N); }
  // what the road says: a crossing within reach, people at the kerb
  function townCap() {
    const P = MC.path, s = MC.s + maxOff(), J = P.junctions || [], v = MC.v;
    let cap = Infinity;
    for (let i = 0; i < J.length; i++) { const d = J[i].s - s; if (d > -(maxOff() - minOff()) - 10 && d < stopIn(v)) cap = Math.min(cap, Math.sqrt(V_CROSS * V_CROSS + 2 * BRAKE_N * Math.max(0, d - 12))); }
    if (MC.kerbN >= 3) cap = Math.min(cap, V_TOWN);
    return cap;
  }
  /* THE ROAD OF A COLUMN THAT IS NOT YOURS (city/statevisit.js), from its last car to `len` metres before its first: traffic by it goes
     to the kerb and stops, whoever is in its lane is waved out of it, and what nobody drives is pushed off it by the police car
     in front once it has stood there four seconds. -> how many metres are clear before the front car. (It looked at one point ahead of the
     first car only: a car came between the second and the third, and the guest of state arrived in flames.) */
  function sweepRoad(P, tail, front, len, dt, st) {
    const cars = CBZ.cityCars || [], q0 = pathAt(P, (tail + front) / 2), far = (front - tail) / 2 + len + 12; let clear = Infinity;
    const N = st.N || (st.N = []), n = Math.min(40, Math.ceil((front + len - tail) / 5) + 1);
    for (let j = 0; j < n; j++) { const q = pathAt(P, Math.max(0, Math.min(P.len, tail + j * 5))), o = N[j] || (N[j] = { x: 0, z: 0, h: 0 }); o.x = q.x; o.z = q.z; o.h = q.h; }
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i]; if (!o || !o.pos || inConvoy(o)) continue; const dx = o.pos.x - q0.x, dz = o.pos.z - q0.z; if (dx * dx + dz * dz > far * far) continue;
      let b = -1, bd = 81; for (let j = 0; j < n; j++) { const e = (o.pos.x - N[j].x) * (o.pos.x - N[j].x) + (o.pos.z - N[j].z) * (o.pos.z - N[j].z); if (e < bd) { bd = e; b = j; } } if (b < 0) continue;
      const q = N[b], hx = Math.sin(q.h), hz = Math.cos(q.h), rx = o.pos.x - q.x, rz = o.pos.z - q.z, at = tail + b * 5 + rx * hx + rz * hz - front, lat = rx * hz - rz * hx, al = Math.abs(lat), ai = o.ai && !o.player && !o.dead;
      if (al > 7) continue; if (ai && o.pullover !== 4) { o.pullover = 2; o.stopT = 0; }
      if (al >= 3.2 || !ai && at < 1.5) continue; if (at >= 1.5) clear = Math.min(clear, at);
      if (!ai && (o.player || o._propParked && o._govParked)) continue; const side = lat >= 0 ? 1 : -1; if (!ai) { if (at > 11) continue; o._swept = (o._swept || 0) + dt; if (o._swept < 4) continue; }
      const step = Math.min(3.3 - al, (ai ? 2.6 : 0.9) * dt); o.pos.x += hz * side * step; o.pos.z += -hx * side * step; if (ai) o.v = Math.min(o.v || 0, 1); else if (o.group && o.group.position !== o.pos) o.group.position.set(o.pos.x, o.group.position.y, o.pos.z);
    }
    return clear;
  }

  // 10 Hz while driving: what is in the road ahead, and waving traffic aside
  function scanRoad(dt) {
    const L = liveCars(); if (!L.length) { MC.blocked = null; return; }
    let front = L[0];
    for (let i = 1; i < L.length; i++) if (L[i].off > front.off) front = L[i];
    const c0 = front.car, h = c0.heading, fx = Math.sin(h), fz = Math.cos(h);
    const panic = !!(RUN && RUN.panic);
    const reach = 6 + MC.v * 0.9, len = Math.max(48, stopIn(MC.v) + 12), n = MC.path ? lookAhead(MC.s + front.off, len) : 0;
    let blocker = null, clear = Infinity;
    // people at the kerb of it (half the heads, twice a second)
    if ((MC.kerbT = (MC.kerbT || 0) - dt) <= 0) {
      MC.kerbT = 0.5; let k = 0; const Q = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || [], far = Math.min(n, 13);
      for (let i = 0; i < Q.length && k < 3; i++) { const q = Q[i]; if (!q || q.dead || q.inCar || !q.pos || q._motorcade || q._protRole) continue; if (Math.abs(q.pos.x - c0.pos.x) > 80 || Math.abs(q.pos.z - c0.pos.z) > 80) continue; for (let j = 0; j < far; j += 2) if (d2(q.pos.x, q.pos.z, LOOK[j].x, LOOK[j].z) < 11) { k++; break; } }
      MC.kerbN = k;
    }
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (!o || o.dead || inConvoy(o) || !o.pos) continue;
      // every car of the column checks its own nose when panicking (shove),
      // only the front car decides "blocked"
      const dx = o.pos.x - c0.pos.x, dz = o.pos.z - c0.pos.z;
      if (dx * dx + dz * dz > (len + 8) * (len + 8)) continue;
      // where on the road ahead he is (it bends), and how far off the middle of our lane
      let ahead = dx * fx + dz * fz, lat = dx * fz - dz * fx, hx = fx, hz = fz;
      if (n && (ahead > 8 || Math.abs(lat) > 7)) {
        let b = -1, bd = 12 * 12; for (let j = 1; j < n; j++) { const q = LOOK[j], e = (o.pos.x - q.x) * (o.pos.x - q.x) + (o.pos.z - q.z) * (o.pos.z - q.z); if (e < bd) { bd = e; b = j; } }
        if (b < 0) continue;
        const q = LOOK[b]; hx = Math.sin(q.h); hz = Math.cos(q.h); const rx = o.pos.x - q.x, rz = o.pos.z - q.z; ahead = q.d + rx * hx + rz * hz; lat = rx * hz - rz * hx;
      }
      if (ahead < -2 || ahead > len) continue;
      const al = Math.abs(lat);
      if (o.ai && !o.player && al < 7) {
        // the escort waves it to the kerb: stop, and out of our lane
        if (o.pullover !== 4) { o.pullover = 2; o.stopT = 0; }
        if (al < 3.4) {
          const side = lat >= 0 ? 1 : -1, step = Math.min(3.4 - al, 2.6 * dt);
          o.pos.x += hz * side * step; o.pos.z += -hx * side * step;
          o.v = Math.min(o.v || 0, 1);
        }
      }
      if (ahead > 1.5 && ahead < reach && al < 2.3) blocker = blocker || o;
      if (ahead > 1.5 && al < 2.3) clear = Math.min(clear, ahead);
    }
    const P = CBZ.player;
    if (!blocker && P && P.pos && !P.dead && !P.driving) {
      const dx = P.pos.x - c0.pos.x, dz = P.pos.z - c0.pos.z;
      const ahead = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx);
      if (ahead > 1 && ahead < reach && lat < 1.9) blocker = P;
    }
    if (panic) {
      // push through: anything at a convoy car's nose is shoved aside
      for (let k = 0; k < L.length; k++) {
        const cc = L[k].car, hx = Math.sin(cc.heading), hz = Math.cos(cc.heading);
        for (let i = 0; i < cars.length; i++) {
          const o = cars[i];
          if (!o || o.dead || inConvoy(o) || !o.pos || o.player) continue;
          const dx = o.pos.x - cc.pos.x, dz = o.pos.z - cc.pos.z;
          const ahead = dx * hx + dz * hz, lat = dx * hz - dz * hx;
          if (ahead < 0 || ahead > 5.5 || Math.abs(lat) > 2.4) continue;
          const side = lat >= 0 ? 1 : -1;
          o.pos.x += hz * side * 1.2 + hx * 0.6; o.pos.z += -hx * side * 1.2 + hz * 0.6;
          o.vx = (hz * side * 4 + hx * MC.v * 0.5); o.vz = (-hx * side * 4 + hz * MC.v * 0.5);
          o.wreckT = Math.max(o.wreckT || 0, 0.8); o.spin = (o.spin || 0) + side * 0.8;
          if (CBZ.cityDamageCar && !o._mcShoved) { try { CBZ.cityDamageCar(o, 6, { crumple: true }); } catch (e) {} }
          o._mcShoved = true;
        }
      }
      MC.blocked = null; MC.stopT = 0; MC.clear = Infinity;
      return;
    }
    MC.blocked = blocker; MC.clear = clear;
    if (blocker && MC.v < 0.8) MC.stopT += dt; else if (!blocker) MC.stopT = 0;
    if (MC.stopT > BLOCK_T) { MC.stopT = 0; evacuate("the road is blocked"); }
  }

  function threatCheck(R, dt) {
    const L = liveCars(), sc = stateCar();
    // the state car itself
    const f = fc("state");
    if (f && f.car && f.car.dead && !R.carLost) {
      R.carLost = true;
      stateCarDestroyed(R, f.car);
      return;
    }
    // Gunfire and blasts (vehicles.js damageEngine tallies them in _shotDmg)
    // are an attack at any amount; a CRASH is one only when it is a real ram.
    // Reading the raw engineHp drop called every scrape with a parked car
    // "the state car is under fire" and turned the ride round for home.
    if (sc) {
      const shot = sc._shotDmg || 0, hp = sc.engineHp;
      if (R.lastShot != null && shot > R.lastShot + 0.5) evacuate("the state car is under fire");
      else if (R.lastHp != null && hp != null && hp < R.lastHp - RAM_HP) evacuate("the state car was rammed");
      R.lastShot = shot; R.lastHp = hp;
    }
    // shots near any car of the column
    for (let i = SHOTS.length - 1; i >= 0; i--) {
      const s = SHOTS[i];
      if (SIMT - s.t > 1.5) break;
      for (let k = 0; k < L.length; k++) {
        const c = L[k].car;
        if (d2(s.x, s.z, c.pos.x, c.pos.z) < SHOT_R) { SHOTS.length = 0; evacuate("shots fired"); return; }
      }
    }
    // a column car somebody else is driving now
    for (let k = 0; k < MC.cars.length; k++) {
      const F = MC.cars[k];
      if (F.car && !F.released && F.car.player && F.role !== "state") { releaseCar(F); evacuate("a car was taken"); }
    }
    // the President and his state car
    if (sc && f && !R.npc) {
      const P = CBZ.player;
      const aboard = P && P._vehicle === sc;
      const pax = aboard && CBZ.cityPaxAboard && CBZ.cityPaxAboard(sc);
      if (aboard && !pax) {
        // he slid across and took the wheel: it is his car now
        if (f.driver && !f.driver.dead) { const d = carPoint(sc, -2.3, 0); unseat(f.driver, d.x, d.z); f.driver._cbzDriving = null; holdPed(f.driver); }
        sc.npcDriver = null;
        releaseCar(f);
        halt("the President took the wheel");
      } else if (!aboard && (R.phase === "drive" || R.phase === "evac")) {
        halt("the President left the car");
      }
    }
    // the state car's driver shot at the wheel: the car is disabled
    if (sc && f && f.driver && f.driver.dead && !f.released) {
      releaseCar(f);
      halt("the driver is down");
      evacuate("the state car's driver is down");
    }
  }
  // a car leaves the column's control and becomes an ordinary vehicle again
  function releaseCar(F) {
    if (!F || F.released) return;
    F.released = true;
    const c = F.car; if (!c) return;
    if (!c.player) { c.v = MC.v; c.vx = Math.sin(c.heading) * MC.v; c.vz = Math.cos(c.heading) * MC.v; c._runaway = MC.v > 1; c.wreckT = MC.v > 1 ? 4 : 0; }
  }
  function halt(why) {
    const R = RUN; if (!R || R.halting) return;
    if (MC.phase !== "drive") return;
    R.halting = true; R.reason = why;
    MC.stopS = Math.min(MC.stopS, MC.s + (MC.v * MC.v) / (2 * BRAKE_E) + 0.5);
  }
  function killAboard(p, c, byPlayer) {
    if (!p || p.dead) return;
    if (p._mcHidden) { p._mcHidden = false; if (p.group) p.group.visible = true; }
    try { if (CBZ.cityKillPed) CBZ.cityKillPed(p, { byPlayer: !!byPlayer, fromX: c.pos.x, fromZ: c.pos.z, force: 4 }, "explosion"); } catch (e) {}
  }
  function stateCarDestroyed(R, c) {
    const f = fc("state"), by = !!c._burnByPlayer;
    if (R.npc && R.p && R.p.ped && (R.p.stage === "seated")) killAboard(R.p.ped, c, by);
    if (f) { killAboard(f.driver, c, by); for (let i = 0; i < f.crew.length; i++) killAboard(f.crew[i], c, by); f.released = true; }
    AUDIT.lastReason = "the state car was destroyed";
    alarmAt(c.pos.x, c.pos.z, "the state car was destroyed");
    R.panic = true;
    halt("the state car was destroyed");
  }
  function alarmAt(x, z, why) {
    emit("security", { level: "evac", reason: why, at: { x: x, z: z } });
    const PR = CBZ.protection;
    if (PR && typeof PR.alarm === "function") { try { PR.alarm(x, z, why); } catch (e) {} }
  }

  function evacuate(reason) {
    const R = RUN;
    reason = reason || "threat";
    const sc = stateCar();
    const at = sc ? { x: sc.pos.x, z: sc.pos.z } : (mansion() ? { x: mansion().cx, z: mansion().cz } : { x: 0, z: 0 });
    if (!R) { alarmAt(at.x, at.z, reason); return false; }
    if (R.panic && R.phase === "evac") return false;
    if (R.lastEvac != null && SIMT - R.lastEvac < 8) return false;
    R.lastEvac = SIMT;
    AUDIT.evacs++; AUDIT.lastReason = reason;
    R.reason = reason;
    alarmAt(at.x, at.z, reason);
    if (CBZ.sfxAt && sc) { try { CBZ.sfxAt("siren", sc.pos.x, sc.pos.z, { volume: 0.7 }); } catch (e) {} }
    R.panic = true;
    detailSay("evac");
    const site = mansion();
    const fs = fc("state");
    if (fs && fs.released && R.npc && R.p && R.p.ped && !R.p.ped.dead && R.p.stage === "seated" && fs.car && !fs.car.dead) {
      // the car is dead in the road with him in it: out, and run for home
      const c = fs.car, d = carPoint(c, 1.9, -0.9);
      if (R.p.ped._mcHidden) { R.p.ped._mcHidden = false; if (R.p.ped.group) R.p.ped.group.visible = true; placePed(R.p.ped, d.x, d.z); }
      else unseat(R.p.ped, d.x, d.z);
      if (site) { R.p.stage = "toDoor"; R.p.t = 0; walkPed(R.p.ped, site.cx, site.cz - 16, true); }
      R.phase = "onfoot";
      return true;
    }
    if (!sc || R.carLost) return true;                       // nothing left to drive him in
    // still inside the grounds (boarding, or rolling out of the court): he
    // goes back indoors and the column stays put
    const insideYard = !!(site && (MC.onCourt || inRect(site, sc.pos.x, sc.pos.z, 10)));
    if (insideYard) {
      if (MC.phase === "drive") halt(reason);
      if (R.npc && R.p && R.p.ped && !R.p.ped.dead) {
        if (R.p.stage === "seated") principalOut(R, true);
        else if (R.p.stage === "toCar") { R.p.stage = "toDoor"; R.p.t = 0; walkPed(R.p.ped, site.cx, site.cz - 16, true); }
        R.phase = "home";
      } else if (!R.npc) { R.phase = "halted"; }
      if (MC.adv && !MC.adv.parked) MC.adv.parked = true;
      return true;
    }
    if (R.npc && R.p && R.p.ped && !R.p.ped.dead && R.p.stage !== "seated") {
      // he is on foot at the venue: run him back to the car, then go
      R.p.stage = "backToCar"; R.p.t = 0;
      const d = carPoint(sc, 1.9, -0.9); walkPed(R.p.ped, d.x, d.z, true);
      R.phase = "evac";
      return true;
    }
    if (!R.npc) {
      const P = CBZ.player;
      if (!(P && P._vehicle === sc)) {
        // he is not in it: the car holds, the agent calls him over
        if (MC.phase === "drive") halt(reason);
        const f = fc("state"), a = f && f.crew[0];
        if (a && CBZ.citySay) { try { CBZ.citySay(a, "Sir, get in the car!", "#ffd76a", 3); } catch (e) {} }
        return true;
      }
    }
    headHome(R, true);
    return true;
  }
  function abort(reason) {
    const R = RUN; if (!R) return false;
    R.reason = reason || "aborted";
    if (R.phase === "board") {
      rebaseCourt();
      // never left: the principal walks back in, the cars stay parked
      if (R.npc && R.p && R.p.ped && !R.p.ped.dead) {
        if (R.p.stage === "seated") principalOut(R, true);
        else { R.p.stage = "toDoor"; R.p.t = 0; const s = mansion(); if (s) walkPed(R.p.ped, s.cx, s.cz - 16, false); }
        R.phase = "home";
      } else finishRun(R, "abort");
      MC.phase = "parked";
      return true;
    }
    if (R.npc && R.p && R.p.ped && !R.p.ped.dead && R.p.stage !== "seated") {
      R.p.stage = "backToCar"; R.p.t = 0; R.dwellT = 0;
      return true;
    }
    headHome(R, false);
    if (typeof R.onAbort === "function") { try { R.onAbort(R.handle, R.reason); } catch (e) {} }
    return true;
  }

  /* ============================================================
     §8  THE ADVANCE TEAM'S WORK: police across the side streets.
     The advance car drives ahead of the column (§6 tickDrive); the posts go
     up at the junctions the route passes, out of sight, and come down after
     the column has gone by. A Hitman who scouts the route finds them.
     ============================================================ */
  function planPosts(R) {
    const P = MC.path, J = (P && P.junctions) || [];
    const lo = MC.s + 110, hi = MC.stopS - 60;
    const picks = [];
    const want = Math.min(MAX_POSTS, Math.max(0, Math.floor((hi - lo) / 220) + 1));
    if (want <= 0) return;
    for (let k = 0; k < want; k++) {
      const target = lo + (hi - lo) * (want === 1 ? 0.5 : k / (want - 1));
      let best = null, bd = Infinity;
      for (let i = 0; i < J.length; i++) {
        const j = J[i];
        if (j.s < lo || j.s > hi) continue;
        let clash = false;
        for (let q = 0; q < picks.length; q++) if (Math.abs(picks[q].s - j.s) < 160) clash = true;
        if (clash) continue;
        const d = Math.abs(j.s - target);
        if (d < bd) { bd = d; best = j; }
      }
      if (best) picks.push(best);
    }
    for (let i = 0; i < picks.length; i++) {
      const j = picks[i], q = pathAt(P, j.s);
      const nx = Math.cos(q.h), nz = -Math.sin(q.h), fx = Math.sin(q.h), fz = Math.cos(q.h);
      let side = 0;
      for (const sg of [1, -1]) {
        if (side) break;
        const tx = j.x + nx * sg * 16, tz = j.z + nz * sg * 16;
        let r = null;
        if (CBZ.roadSegmentAt) { try { r = CBZ.roadSegmentAt(tx, tz, 1); } catch (e) { r = null; } }
        if (r) side = sg;
      }
      if (!side) continue;
      const cx = j.x + nx * side * 12, cz = j.z + nz * side * 12;
      const ox = j.x + nx * side * 8.5, oz = j.z + nz * side * 8.5;
      R.posts.push({
        s: j.s, jx: j.x, jz: j.z, cx: cx, cz: cz, ch: q.h,
        officers: [{ x: ox + fx * 4.5, z: oz + fz * 4.5 }, { x: ox - fx * 4.5, z: oz - fz * 4.5 }].slice(0, i === 0 ? 2 : 1),
        face: Math.atan2(-nx * side, -nz * side), car: null, peds: [], state: "planned", t: 0,
      });
    }
  }
  function tickPosts(R, dt) {
    for (let i = 0; i < R.posts.length; i++) {
      const p = R.posts[i];
      p.t += dt;
      if (p.state === "planned") {
        if (MC.s + maxOff() > p.s - 25) { p.state = "gone"; continue; }   // too late, the column is on it
        let all = CBZ.cityCarAhead(p.model || (p.model = CBZ.cityCruiserModel ? CBZ.cityCruiserModel() : null));      // (a car and its two men in one step: made beforehand)
        for (let k = 0; k < p.officers.length; k++) all = CBZ.cityPostBeat.ahead("motorcade:post " + i + " " + k, p.officers[k].x, p.officers[k].z, pedOpts("cop", { pin: true, face: p.face })) && all;
        if (!all || !unseen(p.cx, p.cz)) continue;
        p.car = spawnCar("police", p.cx, p.cz, p.ch, p.model);
        if (p.car) poseCar(p.car, { x: p.cx, z: p.cz, h: p.ch }, 0);
        for (let k = 0; k < p.officers.length; k++) {
          const o = p.officers[k];
          const ped = postPed(o.x, o.z, "cop", { pin: true, face: p.face }, "motorcade:post " + i + " " + k);
          if (ped) p.peds.push(ped);
        }
        p.state = "live"; AUDIT.posts++;
      } else if (p.state === "live") {
        if (MC.s + minOff() > p.s + 50 || R.done) { p.state = "passed"; p.t = 0; }
      } else if (p.state === "passed") {
        if (unseen(p.cx, p.cz)) dropPost(p);
        else if (p.t > 25) standDownPost(p);
      }
    }
  }
  // a post whose column has passed but is still in view: the officers walk
  // off (systems/leave.js removes them unseen), the cruiser waits as a stray
  // (removed unseen, tickDismiss)
  function standDownPost(p) {
    if (!CBZ.leave) { dropPost(p); return; }
    for (let k = 0; k < p.peds.length; k++) {
      const q = p.peds[k];
      if (!q || q.dead) continue;
      q._motorcade = false;
      CBZ.leave.go(q, { tag: "motorcade:post", remove: unpost, away: 25, hidden: 6 });
    }
    p.peds = [];
    if (p.car && !p.car.player && carLive(p.car)) MC.strays.push(p.car);
    p.car = null; p.state = "done";
  }
  function dropPost(p) {
    for (let k = 0; k < p.peds.length; k++) unpost(p.peds[k]);
    p.peds = [];
    if (p.car && !p.car.player) removeCar(p.car);
    p.car = null; p.state = "done";
  }
  function dropPosts(R, now) {
    for (let i = 0; i < R.posts.length; i++) {
      const p = R.posts[i];
      if (p.state === "live") { p.state = "passed"; p.t = 0; }
      if (now || p.state === "planned") { if (p.state !== "done") dropPost(p); }
    }
    if (!now) {
      // posts still standing are handed to the upkeep so they come down unseen
      for (let i = 0; i < R.posts.length; i++) if (R.posts[i].state === "passed") LOOSE_POSTS.push(R.posts[i]);
    }
  }
  const LOOSE_POSTS = [];
  function darken() {
    const set = function (c) { const b = c && c._rbBar; if (!b) return; if (b.red) b.red.visible = false; if (b.blue) b.blue.visible = false; if (b.mid) b.mid.visible = false; };
    const f = fc("police"); if (f) set(f.car);
    for (let i = 0; i < LOOSE_POSTS.length; i++) set(LOOSE_POSTS[i].car);
  }
  function lights(dt) {
    MC.flashT += dt;
    if (MC.flashT < 0.22) return;
    MC.flashT = 0; MC.flashOn = !MC.flashOn;
    const on = !!RUN && !RUN.done;
    const set = function (c) {
      const b = c && c._rbBar; if (!b) return;
      if (b.red) b.red.visible = on && MC.flashOn;
      if (b.blue) b.blue.visible = on && !MC.flashOn;
      if (b.mid) b.mid.visible = on;
    };
    const f = fc("police"); if (f) set(f.car);
    if (RUN) for (let i = 0; i < RUN.posts.length; i++) set(RUN.posts[i].car);
  }

  /* ============================================================
     §9  THE PLAYER PRESIDENT: an agent at the door, a question, a seat.
     ============================================================ */
  function speaker() {
    const f = fc("state");
    const a = (MC.doorAgent && !MC.doorAgent.dead) ? MC.doorAgent : (f && f.crew[0] && !f.crew[0].dead ? f.crew[0] : null);
    return a;
  }
  // the kerb-side rear door, where the President gets in: the seat model's
  // own stand-off point (boarding.js), else the NPC principal's mark
  function doorStand(c) {
    const B = CBZ.boarding;
    const s = B && B.seatById ? (function () { try { return B.seatById(c, SEAT_PRINCIPAL); } catch (e) { return null; } })() : null;
    if (s && isFinite(s.outX) && isFinite(s.outZ)) {
      const h = c.heading || 0;
      return { x: c.pos.x + s.outX * Math.cos(h) + s.outZ * Math.sin(h), z: c.pos.z - s.outX * Math.sin(h) + s.outZ * Math.cos(h) };
    }
    return carPoint(c, 1.9, -0.9);
  }
  const DLG = { open: false, asked: false, token: 0 };
  // `by`: who asks (the driver when you ask him; else the agent at the door)
  function askWhere(by) {
    const UI = CBZ.campaignUI;
    const sc = stateCar();
    if (!UI || typeof UI.say !== "function" || !sc || BOARD) return false;
    const here = MC.where === "home" ? null : { x: sc.pos.x, z: sc.pos.z };
    const ch = choicesFor(here);
    if (!ch.length) return false;
    const a = by && by.group && !by.dead ? by : speaker();
    const name = (a && (CBZ.cityBadgeName && CBZ.cityBadgeName(a) || a.name)) || "Agent";
    const line = MC.where === "home" ? "Car's ready, sir. Where to?" : "Where to now, sir?";
    const tok = ++DLG.token;
    DLG.open = true; DLG.asked = true;
    let pr = null;
    // the places ride on whoever asked (E the first, hold E the second, the
    // wheel all of them); with nobody at the door, on the door itself
    const ds = doorStand(sc);
    try { pr = UI.say(name, line, ch.map(function (c, i) { return { id: "mc" + i, label: c.label }; }), a ? { actor: a } : { at: { x: ds.x, y: (sc.pos.y || 0) + 1.2, z: ds.z } }); } catch (e) { pr = null; }
    if (a && a.group && CBZ.player && CBZ.player.pos) a.group.rotation.y = Math.atan2(CBZ.player.pos.x - a.pos.x, CBZ.player.pos.z - a.pos.z);
    if (pr && typeof pr.then === "function") {
      pr.then(function (id) {
        if (tok !== DLG.token) return;
        DLG.open = false;
        if (!id) return;
        const c = ch[+String(id).slice(2)];
        if (c) startBoard(c);
      });
    }
    return true;
  }
  function closeAsk() {
    if (!DLG.open) return;
    DLG.open = false; DLG.token++;
    const UI = CBZ.campaignUI;
    if (UI && UI.clearDialogue) { try { UI.clearDialogue(); } catch (e) {} }
  }

  // the walk to the door, then the seat
  function startBoard(dest) {
    const sc = stateCar(), P = CBZ.player;
    if (!sc || !P || P.dead || P.driving) return false;
    BOARD = { dest: dest, t: 0, phase: "walk" };
    P._doorArc = true; P._doorArcOwner = "motorcade";
    const a = speaker();
    if (a && CBZ.citySay) { try { CBZ.citySay(a, "Yes, sir.", "#d8e6ff", 2); } catch (e) {} }
    return true;
  }
  function endBoard() {
    const P = CBZ.player;
    if (P && P._doorArcOwner === "motorcade") { P._doorArc = false; P._doorArcOwner = null; }
    BOARD = null;
  }
  function poseDoor(c, t) {
    const B = CBZ.boarding;
    if (B && B.door) { try { B.door(c, SEAT_PRINCIPAL, t); } catch (e) {} }
  }
  function tickBoard(dt) {
    const B = BOARD, P = CBZ.player, sc = stateCar();
    if (!P || P.dead || !sc || P.driving) { endBoard(); return; }
    B.t += dt;
    const w = doorStand(sc);
    if (B.phase === "walk") {
      const dx = w.x - P.pos.x, dz = w.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.25 && B.t < 4) {
        const step = Math.min(d, 3.4 * dt);
        // the walk to the door goes through the one mover (systems/bodymove.js):
        // walls stop it; the car he is walking to does not
        if (CBZ.bodyMove) CBZ.bodyMove(P, dx / d * step, 0, dz / d * step, BOARD_WALK_O);
        else { P.pos.x += dx / d * step; P.pos.z += dz / d * step; }
        const ch = CBZ.playerChar;
        if (ch && ch.group) {
          ch.group.position.x = P.pos.x; ch.group.position.z = P.pos.z;
          ch.group.rotation.y = Math.atan2(dx, dz);
          if (CBZ.animChar) { try { CBZ.animChar(ch, step / Math.max(dt, 1e-4), dt); } catch (e) {} }
        }
        poseDoor(sc, clamp((2.6 - d) / 1.9, 0, 1));
        return;
      }
      B.phase = "open"; B.t = 0;
      if (CBZ.sfxAt) { try { CBZ.sfxAt("door_open", sc.pos.x, sc.pos.z, { volume: 0.6 }); } catch (e) {} }
    }
    if (B.phase === "open") {
      poseDoor(sc, 1);
      if (B.t < 0.4) return;
      const dest = B.dest;
      endBoard();
      if (boardPlayer()) {
        if (CBZ.sfxAt) { try { CBZ.sfxAt("door_close", sc.pos.x, sc.pos.z, { volume: 0.6 }); } catch (e) {} }
        run({ principal: "player", to: { x: dest.x, z: dest.z }, name: dest.name });
      }
    }
  }

  /* Seat the President in the state car's back seat (rearR), chauffeured.
     This is the same seat the in-fiction walk ends in and the harness hook.
     cityEnterVehicle takes the wheel (and clears the driver's chair in the
     seat map), citySeatShift moves him into the back, then the agent driver
     is (re)seated and every crew chair is claimed again. */
  function boardPlayer() {
    if (!playing()) return false;
    ensureStaged();
    const sc = stateCar(), P = CBZ.player;
    if (!sc || !P || P.dead) return false;
    if (P._vehicle === sc) return true;
    if (P.driving || P._vehicle || P._aircraft) return false;
    if (!CBZ.cityEnterVehicle) return false;
    const f = fc("state");
    // cityEnterVehicle ejects any npcDriver (a jack) and files a theft for a
    // car that is neither stolen nor owned: hold both off for this one call
    const drv = sc.npcDriver; sc.npcDriver = null;
    const wasStolen = sc.stolen; sc.stolen = true;
    let ok = false;
    try { ok = CBZ.cityEnterVehicle(sc, { instant: true }) !== false; } catch (e) { ok = false; }
    sc.stolen = false; void wasStolen;
    if (!ok || P._vehicle !== sc) { sc.npcDriver = drv; return false; }
    // the back seat: free it of whoever sat there (an agent from an older
    // trip plan), then move across; "passenger" is the fallback for a body
    // with no rear row
    const S = CBZ.carSeats;
    if (S) {
      const o = S.occupant(sc, SEAT_PRINCIPAL);
      if (o && o.ref && o.ref !== P && o.ref._mcCar === sc) {
        const q = carPoint(sc, 2.2, -0.9);
        unseat(o.ref, q.x, q.z);
        if (f) { const k = f.crew.indexOf(o.ref); if (k >= 0) f.crew.splice(k, 1); }
        MC.dismiss.push({ p: o.ref, car: sc });        // he has got out in front of you: he walks off (tickDismiss)
      }
    }
    let seated = false;
    if (CBZ.citySeatShift) {
      try { seated = !!CBZ.citySeatShift({ to: SEAT_PRINCIPAL, quiet: true }); } catch (e) { seated = false; }
      if (!seated) { try { CBZ.citySeatShift({ to: "passenger", quiet: true }); } catch (e) {} }
    }
    // a driver at the wheel so the chauffeur path owns the car (cityEnterVehicle cleared his chair). Nobody there: crewUp sends one
    if (f && f.driver && !f.driver.dead) { claimSeat(f.driver, sc, f.driver._mcSlot || SEAT_DRIVER); atWheel(f, f.driver); }
    closeAsk(); DLG.asked = true;
    AUDIT.boarded++;
    return true;
  }

  // the E press beside a column car, for the President, is a word with the
  // agent, never a carjack (the ride router fires before any card)
  // the office's driver is the door agent (tickDoorAgent, president_staff.js's record)
  function wantsAgent() {
    const P = CBZ.player;
    if (!P || !P.pos || P.dead || P.driving || P._vehicle || BOARD) return false;
    if (!playerPresident() || (RUN && (RUN.phase === "drive" || RUN.phase === "evac"))) return false;
    const L = liveCars();
    for (let i = 0; i < L.length; i++) {
      const c = L[i].car;
      if (Math.abs((P.pos.y || 0) - (c.pos.y || 0)) < 3 && d2(P.pos.x, P.pos.z, c.pos.x, c.pos.z) < 5.2) return true;
    }
    return false;
  }

  let wired = false;
  function wireInteractions() {
    const I = CBZ.interactions;
    if (wired || !I || !I.registerZone) return;
    wired = true;
    I.registerZone({
      id: "motorcade-door", thumb: "armed", rides: true, kind: "motorcade", prio: 16, radius: 6,
      find: function (px, pz) {
        if (!playerPresident() || BOARD) return null;
        if (RUN && (RUN.phase === "drive" || RUN.phase === "evac")) return null;
        const sc = stateCar(), P = CBZ.player;
        if (!sc || !P || P.driving) return null;
        if (Math.abs((P.pos.y || 0) - (sc.pos.y || 0)) > 3) return null;
        const a = speaker();
        const at = a && a.pos && !a._npcAttached ? a.pos : doorStand(sc);
        if (d2(px, pz, at.x, at.z) > 4.6 && d2(px, pz, sc.pos.x, sc.pos.z) > 3.6) return null;
        return { x: at.x, z: at.z, kind: "motorcade" };
      },
      options: [{
        id: "motorcade-ride", slot: "e", ride: true, campaignSafe: true,
        label: "Get in",
        canShow: function () { return playerPresident() && !BOARD && !!stateCar(); },
        onSelect: function () { askWhere(); },
      }],
    });
    if (I.describe) { try { I.describe("motorcade", function () { return { label: "State car", note: "" }; }); } catch (e) {} }
    // No verb card: the one verb is F (ride:true above), pinned on nothing
    // but the agent at the door, who says "Where to?" when you press it.
  }

  /* ============================================================
     §10  THE HELICOPTER — Executive One on the Mansion helipad, the fast
     option for far trips. playeraircraft.js's VIP airframe (the lofted
     transport, not the missile gunship it used to borrow) registered on
     militaryvehicles.js's boardable registry; boarding it is not a theft.
     WHERE it parks is govcomplex.js's published layout (site.layout.heli):
     the raised pad's centre and deck height, nose toward the house.
     ============================================================ */
  const HELI = { rec: null, forArena: null, forSites: null };
  function buildHeli() {
    const root = arenaRoot(), site = mansion();
    const AB = CBZ.debugBuildAircraft;
    const make = AB && (AB.vip || AB.heli);
    if (!root || !site || !CBZ.cityRegisterMilitaryVehicle || !make) return false;
    let grp = null;
    try { grp = make(); } catch (e) { grp = null; }
    if (!grp) return false;
    const L = site.layout && site.layout.heli;
    const x = L ? L.x : site.cx + 74, z = L ? L.z : site.cz + 62;
    const belly = (grp.userData && +grp.userData.belly) || 1.2;
    grp.position.set(x, floorY(x, z) + belly, z);
    grp.rotation.y = L ? L.heading : Math.atan2(site.cx - x, site.cz - z);
    grp.userData.dynamic = true;
    root.add(grp);
    // THE AIRFRAME IS SOLID while it stands on the pad: one collider round the
    // fuselage (not the rotor disc), on the shared parked-collider protocol so
    // boarding it lifts the solid off and a re-park puts it back.
    const FW = 2.8, FL = 10.6, top = grp.position.y + 2.2;
    const a = grp.rotation.y, ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
    const ex = ca * FW / 2 + sa * FL / 2, ez = sa * FW / 2 + ca * FL / 2;
    const solid = { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, y0: floorY(x, z), y1: top, ref: null, _city: true };
    // parked nose-to-house on a quarter turn, the hull's REAL fore/aft extent
    // (the tail boom runs past the rotor mast) replaces the centred guess
    if (sa < 1e-3 || ca < 1e-3) {
      try {
        grp.updateMatrixWorld(true);
        const bb = CBZ.hullBox(grp);
        if (ca < 1e-3) { solid.minX = bb.min.x + 0.3; solid.maxX = bb.max.x - 0.3; }
        else { solid.minZ = bb.min.z + 0.3; solid.maxZ = bb.max.z - 0.3; }
      } catch (e) { /* keep the centred footprint */ }
    }
    if (CBZ.colliders) { CBZ.colliders.push(solid); if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} } }
    let rec = null;
    try {
      rec = CBZ.cityRegisterMilitaryVehicle({
        group: grp, kind: "heli", name: "Executive One",
        model: { name: "Executive One", value: 9000000, rarity: 0.02, body: "heli" },
        footW: 4.0, footL: 12.0, hot: false,
        // an unarmed transport: the flyable craft carries no missiles
        armed: false,
        collider: solid, colliderW: FW, colliderL: FL,
        // the group's origin rides `belly` over its wheels; the flight path
        // re-seats it on the ground by this, not by 0
        groundOffset: belly, modelYawOffset: 0,
      });
    } catch (e) { rec = null; }
    if (!rec) {
      if (grp.parent) grp.parent.remove(grp);
      const i = CBZ.colliders ? CBZ.colliders.indexOf(solid) : -1;
      if (i >= 0) CBZ.colliders.splice(i, 1);
      return false;
    }
    rec._motorcade = true;
    HELI.rec = rec; HELI.forArena = arena(); HELI.forSites = CBZ.govComplexes;
    return true;
  }
  function heliAlive() {
    const r = HELI.rec;
    return !!(r && !r.destroyed && Array.isArray(CBZ.cityMilitaryVehicles) && CBZ.cityMilitaryVehicles.indexOf(r) >= 0);
  }
  // may it be taken off the pad: nobody sees it (or it is in somebody's hands, or its world is gone)
  function heliUnwatched() {
    const r = HELI.rec;
    return !r || r.taken || !r.pos || HELI.forArena !== arena() || !CBZ.unseen || CBZ.unseen({ x: r.pos.x, y: r.pos.y, z: r.pos.z, r: 8, h: 5 });
  }
  function dropHeli() {
    const r = HELI.rec;
    HELI.rec = null; HELI.forArena = null; HELI.forSites = null;
    if (!r || r.taken) return;
    const L = CBZ.cityMilitaryVehicles;
    if (Array.isArray(L)) { const i = L.indexOf(r); if (i >= 0) L.splice(i, 1); }
    if (r.collider && CBZ.colliders) {
      const i = CBZ.colliders.indexOf(r.collider);
      if (i >= 0) { CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} } }
    }
    if (r.group && r.group.parent) r.group.parent.remove(r.group);   // shared assets: detach, never dispose
  }
  function heliPad() {
    const site = mansion(), L = site && site.layout && site.layout.heli;
    return L ? { x: L.x, z: L.z } : (site ? { x: site.cx + 74, z: site.cz + 62 } : null);
  }
  /* EXECUTIVE ONE LIVES ON ITS PAD. The city is built once per page and
     reused by every run, and so was this record: fly it once and it stayed
     wherever you set it down (playeraircraft.js parks a flown airframe where
     it landed), for the rest of that run AND every later run of the session.
     The pad sat empty and "no helicopter" was the President's whole morning.
     Now: an airframe he is not in, standing off its pad, is flown home by its
     crew while nobody is looking at either end, and a lost one (a wreck) is
     replaced on the pad the same way. The first one of a page just stands
     there. */
  function ensureHeli() {
    const fresh = HELI.forArena === arena() && HELI.forSites === CBZ.govComplexes;
    const pad = heliPad();
    if (heliAlive() && fresh) {
      const r = HELI.rec;
      if (r.taken || !pad || !r.pos) return true;                     // in use, or nowhere to go
      if (d2(r.pos.x, r.pos.z, pad.x, pad.z) < 14) return true;        // home
      if (!unseen(r.pos.x, r.pos.z) || !unseen(pad.x, pad.z)) return true;
      dropHeli();
      return buildHeli();
    }
    // lost (shot down, crashed): the replacement is on the pad, put down unseen
    if (HELI.rec && fresh && pad && !unseen(pad.x, pad.z)) return false;
    // the first one too: made President in sight of the pad, no helicopter grows out of it
    if (pad && CBZ.unseen && !CBZ.unseen({ x: pad.x, z: pad.z, r: 8, h: 5 })) return false;
    if (HELI.rec) dropHeli();
    return buildHeli();
  }
  /* THE RIDE INTERCEPT (city/interactions.js asks it first on every F, and
     systems/touch.js before a tapped car). Two interceptions, for the
     President only: his own helicopter boards through the same flyable path
     the theft path ends in, minus the four stars; and a column car is a word
     with the agent, not a carjack. Everything else is delegated untouched. */
  function wrapRide() {
    CBZ.cityRideIntercept = function () {
      try {
        const rec = HELI.rec, P = CBZ.player;
        if (rec && !rec.taken && !rec.destroyed && rec.pos && P && P.pos && !P.dead && !P._aircraft && !P._vehicle &&
            !P.driving && playing() && playerPresident() && CBZ.citySpawnFlyableFromProp &&
            d2(P.pos.x, P.pos.z, rec.pos.x, rec.pos.z) < 11) {
          rec.taken = true;
          let c = null;
          try { c = CBZ.citySpawnFlyableFromProp(rec); } catch (e) { c = null; }
          if (c) return true;
          rec.taken = false;
        }
        if (wantsAgent()) { askWhere(); return true; }
      } catch (e) { /* never break the ride key */ }
      return false;
    };
  }

  /* ============================================================
     §11  UPKEEP
     ============================================================ */
  function tickDoorAgent() {
    const sc = stateCar(), P = CBZ.player;
    const want = sc && MC.where === "home" && MC.onCourt && (!RUN || RUN.phase === "board") && P && P.pos &&
      d2(P.pos.x, P.pos.z, sc.pos.x, sc.pos.z) < AGENT_R && !(P._vehicle === sc);
    const a = MC.doorAgent;
    if (a && a.dead) { MC.doorAgent = null; return; }
    if (want && !a) {
      const p = carPoint(sc, 1.9, -1.0);
      if (!unseen(p.x, p.z)) return;   // never materialise in view at ANY renderable distance
      const ped = postPed(p.x, p.z, "agent", { pin: true, face: Math.atan2(-Math.cos(sc.heading), Math.sin(sc.heading)) }, "motorcade:door");
      if (ped) {
        MC.doorAgent = ped;
        if (CBZ.setCharPose && ped.char) { try { CBZ.setCharPose(ped.char, "foldarms"); } catch (e) {} }
        // ONE MAN FOR ONE JOB. The office's driver (city/president_staff.js
        // keeps his name and his record) IS this agent: he stands at the
        // door, asks where to, opens it, and takes the front seat for the
        // ride. There used to be a second body, a chauffeur posted beside
        // the same car with his own Drive button.
        const S = CBZ.presidentStaff;
        let rec = null; try { rec = S && S.driverRecord ? S.driverRecord() : null; } catch (e) { rec = null; }
        if (rec && rec.name) { ped.name = rec.name; ped.nameKnown = true; }
        ped._presStaff = "driver";
        if (CBZ.interactions && CBZ.interactions.registerFor) {
          CBZ.interactions.registerFor(ped, { id: "mc-door-drive", offer: true, slot: "e", ride: true, prio: 30, campaignSafe: true, forceYes: true, anyone: true,
            label: "Drive",
            canShow: function () { return !ped.dead && playerPresident() && !!stateCar() && !BOARD && !(RUN && (RUN.phase === "drive" || RUN.phase === "evac")); },
            onSelect: function () { askWhere(ped); } });
        }
      }
    } else if (!want && a && !a._npcAttached && P && P.pos && d2(P.pos.x, P.pos.z, a.pos.x, a.pos.z) > AGENT_R + 40 && unseen(a.pos.x, a.pos.z)) {
      unpost(a); MC.doorAgent = null;
    }
  }
  function tickAsk() {
    const P = CBZ.player, sc = stateCar();
    if (!P || !P.pos || !sc || !playerPresident()) { closeAsk(); return; }
    const parked = !RUN || RUN.phase === "venue" || RUN.phase === "halted" || RUN.phase === "board" || RUN.done;
    const d = d2(P.pos.x, P.pos.z, sc.pos.x, sc.pos.z);
    if (P.driving || P._vehicle || BOARD) { if (P._vehicle !== sc) DLG.asked = false; return; }
    if (d > ASK_RESET_R) { closeAsk(); DLG.asked = false; return; }
    if (parked && !DLG.asked && !DLG.open && d < ASK_R && Math.abs((P.pos.y || 0) - (sc.pos.y || 0)) < 3) askWhere();
  }
  function tickDismiss() {
    for (let i = MC.dismiss.length - 1; i >= 0; i--) {
      const q = MC.dismiss[i], p = q.p;
      if (!p || p.dead) { MC.dismiss.splice(i, 1); continue; }
      const at = p.pos || (q.car && q.car.pos);
      if (!at || unseen(at.x, at.z)) { unpost(p); MC.dismiss.splice(i, 1); }
      else if (!p.inCar && CBZ.leave) {
        // OFF DUTY ON FOOT: he walks off, he does not stand there until you look away
        MC.dismiss.splice(i, 1);
        p._motorcade = false;
        CBZ.leave.go(p, { tag: "motorcade:offduty", remove: unpost, away: 25, hidden: 6 });
      }
    }
    for (let i = MC.strays.length - 1; i >= 0; i--) {
      const c = MC.strays[i];
      if (!c || !carLive(c) || c.player) { MC.strays.splice(i, 1); continue; }
      if (unseen(c.pos.x, c.pos.z)) { removeCar(c); MC.strays.splice(i, 1); }
    }
    for (let i = LOOSE_POSTS.length - 1; i >= 0; i--) {
      const p = LOOSE_POSTS[i];
      p.t += 0.25;
      if (p.state === "done") { LOOSE_POSTS.splice(i, 1); continue; }
      if (unseen(p.cx, p.cz)) { dropPost(p); LOOSE_POSTS.splice(i, 1); }
      else if (p.t > 25) { standDownPost(p); LOOSE_POSTS.splice(i, 1); }
    }
  }

  let slowAcc = 99, fastAcc = 0, scanAcc = 0;
  function upkeep(dt) {
    wireInteractions(); wrapRide(); wrapEvents();
    const pres = presidentNow();
    const site = mansion();
    if (stale() && MC.where !== "none") teardown(true);
    if (pres.kind === "vacant" || !site) {
      if (!RUN && MC.where !== "none") teardown(false);
      if (HELI.rec && heliUnwatched()) dropHeli();
      return;
    }
    if (pres.kind === "player") ensureHeli(); else if (HELI.rec && !HELI.rec.taken && heliUnwatched()) dropHeli();
    const P = CBZ.player, pp = P && P.pos;
    // the parked column is staged while the estate can be seen (core/sight.js,
    // from the EYE), not 500 m from the body: from a heli or the far end of
    // the lawn it used to appear on the drive
    const SG = CBZ.sight ? CBZ.sight() : null;
    const dHome = Math.min(pp ? d2(pp.x, pp.z, site.cx, site.cz) : Infinity, SG ? d2(SG.x, SG.z, site.cx, site.cz) : Infinity);
    const stageR = Math.max(STAGE_R, SG ? SG.reach + 60 : 0), dropR = Math.max(STAGE_DROP_R, stageR + 150);
    if (!RUN && MC.yield) {                          // (the court is somebody else's this evening)
      MC.strays = MC.strays.filter(function (c) { if (!carLive(c)) return false; if (c.player || !unseen(c.pos.x, c.pos.z)) return true; removeCar(c); return false; });
      if (MC.where === "home") {
        const L = liveCars(); let seen9 = false; for (let i = 0; i < L.length && !seen9; i++) seen9 = !unseen(L[i].car.pos.x, L[i].car.pos.z);
        const G = gateOut(site, 1), ox = G.x - site.cx, oz = G.z - site.cz, l = Math.hypot(ox, oz) || 1;
        if (!seen9 || !run({ empty: true, advance: 1.5, to: { x: G.x + ox / l * 230, z: G.z + oz / l * 230 }, name: "the garage" })) teardown(false);
      } else if (MC.where === "away") { const L = liveCars(); let out = true; for (let i = 0; i < L.length; i++) if (!unseen(L[i].car.pos.x, L[i].car.pos.z)) out = false; if (out) teardown(false); }
    } else if (RUN && RUN.empty && RUN.phase !== "board" && RUN.phase !== "drive") { finishRun(RUN, "left"); MC.sentOff = true;      // (it stands where it was sent: from here it goes when nobody looks)
    } else if (!RUN) {
      if (MC.where === "home" || MC.where === "none") {
        if (dHome < stageR) { ensureStaged(); comeUp(site); }
        else if (dHome > dropR && MC.where !== "none") teardown(false);
      } else if (MC.where === "away") {
        const sc = stateCar();
        const far = !sc || !pp || d2(pp.x, pp.z, sc.pos.x, sc.pos.z) > 600;
        // a column left standing inside the grounds (halted on the drive) is
        // cleared away unseen and re-staged on the court
        let yard = false;
        if (sc && inRect(site, sc.pos.x, sc.pos.z, 10)) {
          yard = true;
          const L = liveCars();
          for (let i = 0; i < L.length; i++) if (!unseen(L[i].car.pos.x, L[i].car.pos.z)) yard = false;
        }
        if (MC.sentOff && liveCars().every(function (f) { return unseen(f.car.pos.x, f.car.pos.z); })) yard = true;
        if (far || yard) teardown(false);
      }
    } else if (RUN.done) {
      RUN = null;
    }
    // a column parked away with a player principal gone for good goes home
    if (RUN && !RUN.npc && (RUN.phase === "venue" || RUN.phase === "halted")) {
      const sc = stateCar();
      if (!sc || !pp || d2(pp.x, pp.z, sc.pos.x, sc.pos.z) > 600) { finishRun(RUN, "left"); teardown(false); }
    }
    if (RUN && RUN.npc && RUN.phase === "halted") {
      RUN.haltT = (RUN.haltT || 0) + 1;
      const st = RUN.p && RUN.p.stage;
      if (RUN.haltT > 45 && (!RUN.p || st === "dead" || st === "inside" || st === "seated")) {
        if (st === "seated") evacuate("the column is stopped");
        else finishRun(RUN, "abort");
      }
    }
    tickDoorAgent();
    if (CBZ.cityImpactAt == null || CBZ.cityImpactAt !== CBZ.now) manCars();
  }

  function fast(dt) {
    const R = RUN;
    if (R && !R.done) {
      R.t += dt;
      if (R.phase === "board") {
        // leave when the principal is aboard and the advance team has had its lead
        R.advT -= dt;
        const sc = stateCar(), P = CBZ.player;
        const aboard = R.empty ? true : R.npc ? (R.p && R.p.stage === "seated") : !!(sc && P && P._vehicle === sc);
        // his detail is still getting into the follow and lead cars: it goes with all of them, or half a minute later
        const wait = !R.npc && R.t < 32 && CBZ.protection && CBZ.protection.boardingNow && CBZ.protection.boardingNow();
        // and every car has its man at the wheel, and none is just coming in past them
        const crewed = crewUp(R, R.t > 30);
        if (aboard && R.advT <= 0 && R.t > 1.2 && !wait && crewed && (!comingIn() || R.t > 45)) depart(R);
      }
      if (R.npc && !R.empty) tickPrincipal(R, dt);
      tickPosts(R, dt);
      if (R.phase === "drive" || R.phase === "evac" || R.phase === "board" || R.phase === "venue") threatCheck(R, dt);
    }
    lights(dt);
    tickAsk();
    tickDismiss();
  }

  if (CBZ.onUpdate) {
    // per frame, and only while something is moving: before passengerseat's
    // ride sync (36.7), after boarding's driver loop (36.6), before the car
    // loop's parkSeat (37) which seats every column car on the terrain
    CBZ.onUpdate(36.63, function (dt) {
      dt = dt || 0;
      SIMT += dt;
      if (!playing()) { if (BOARD) endBoard(); return; }
      if (BOARD) tickBoard(dt);
      if (MC.come) comeDrive(dt);
      const moving = MC.phase === "drive" || (MC.adv && !MC.adv.parked && MC.path);
      if (!moving) return;
      tickDrive(dt);
      if (MC.phase === "drive") {
        scanAcc += dt;
        if (scanAcc >= 0.1) { const s = scanAcc; scanAcc = 0; scanRoad(s); }
      }
    });
    CBZ.onUpdate(41.915, function (dt) {
      if (!playing()) return;
      dt = dt || 0;
      slowAcc += dt; fastAcc += dt;
      if (slowAcc >= 1) { slowAcc = 0; try { upkeep(1); } catch (e) { if (window.console) console.error("[motorcade]", e); } }
      const busy = !!RUN || DLG.open || MC.dismiss.length || MC.strays.length || LOOSE_POSTS.length ||
        (MC.where !== "none" && CBZ.player && CBZ.player.pos && stateCar() && d2(CBZ.player.pos.x, CBZ.player.pos.z, stateCar().pos.x, stateCar().pos.z) < 30);
      if (busy && fastAcc >= 0.25) { const s = fastAcc; fastAcc = 0; try { fast(s); } catch (e) { if (window.console) console.error("[motorcade]", e); } }
      else if (!busy) fastAcc = 0;
    });
  }

  /* ============================================================
     §12  API
     ============================================================ */
  function routeTo(dest) {
    const site = mansion();
    if (!site || !dest || !isFinite(dest.x) || !isFinite(dest.z)) return [];
    const dep = courtPoints(site, "dep");
    const r = roadRoute(dep[dep.length - 1], dest);
    const out = dep.concat(r.pts.slice(1));
    return out.map(function (p) { return { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 }; });
  }
  function convoyList() {
    const out = [];
    for (let i = 0; i < MC.cars.length; i++) { const f = MC.cars[i]; if (f.car && carLive(f.car)) out.push({ car: f.car, role: f.role }); }
    if (MC.adv && carLive(MC.adv.car)) out.push({ car: MC.adv.car, role: "advance" });
    return out;
  }
  function activeRead() {
    const R = RUN;
    if (!R || R.done) return null;
    return {
      cars: convoyList(), stateCar: stateCar(), route: R.route, s: MC.s, principal: R.principal,
      phase: R.phase, panic: !!R.panic, reason: R.reason, to: R.to,
      v: MC.v, left: Math.max(0, MC.stopS - MC.s), column: MC.phase, held: MC.phase === "drive" ? MC.held || null : null,
      posts: R.posts.filter(function (p) { return p.state === "live"; }).map(function (p) { return { x: p.jx, z: p.jz, car: p.car, officers: p.peds.slice() }; }),
    };
  }

  CBZ.motorcade = {
    // contract
    run: run,
    active: activeRead,
    abort: abort,
    evacuate: evacuate,
    routeTo: routeTo,
    // reads
    destinations: function (here) { return choicesFor(here || null).map(function (d) { return { id: d.id, name: d.name, label: d.label, x: d.x, z: d.z }; }); },
    car: stateCar,
    coming: function () { return MC.come ? MC.come.car : null; },      // the one on its way up the drive (protection.js opens the gate for it)
    // "Where to, sir?" from whoever you asked (the driver), the places on him
    ask: function (by) { return playerPresident() ? askWhere(by) : false; },
    helicopter: function () { return HELI.rec; },
    standHelicopter: function () { return ensureHeli(); },      // now, not at the next look (playeraircraft.js: he was flying it when the game was left)
    // legacy verb (the old card's): a real ride now, never a teleport
    go: function (destId) {
      const d = destById(destId); if (!d) return { ok: false, why: "no such place" };
      if (!boardPlayer()) return { ok: false, why: "not boarded" };
      const h = run({ principal: "player", to: { x: d.x, z: d.z }, name: d.name });
      return { ok: !!h, dest: d.id };
    },
    audit: function () { return CBZ.motorcadeAudit(); },
    // harness hooks
    _boardPlayer: boardPlayer,
    _convoy: convoyList,
    _stage: function () { return ensureStaged(true); },
    _teardown: function () { teardown(true); },
    _math: { makePath: makePath, pathAt: pathAt, capAt: capAt, projectS: projectS, uTurn: uTurn },
    // the motor court's two drives (kind "arr" | "dep"), filleted as the column drives them
    _court: function (kind) {
      const s = mansion(); if (!s) return null;
      const pts = courtPoints(s, kind === "arr" ? "arr" : "dep");
      return makePath(pts, courtRadii(pts.length), slowZones());
    },
    // the column's parts, for a convoy that is not the President's
    // (city/hitman_m_army.js): a parked escort car, a car posed on a path, a
    // body in a seat and out of it, the road part of a trip
    kit: { sweepRoad: sweepRoad, spawnCar: spawnCar, modelOf: modelOf, removeCar: removeCar, carLive: carLive, poseCar: poseCar, seatIn: seatIn, unseat: unseat, roadRoute: roadRoute,
      // the motor court for a guest's column (city/statevisit.js): the two drives as points, a path over them with the grounds' own slow speed, and where the state car's door stands on it
      court: function (kind) { const s = mansion(); if (!s) return null; const pts = courtPoints(s, kind === "arr" ? "arr" : "dep"); return { pts: pts, radii: courtRadii(pts.length) }; },
      path: function (pts, radii) { const P = makePath(pts, radii, slowZones()); P.poly = pts; return P; }, pathAt: pathAt, capAt: capAt, projectS: projectS, carPoint: carPoint,
      // a column that turns round in the road: its own stretch of the old path, the turn, and the way to `to` (buildTrip's own steps). { P, s } with s the state car's place on it
      turned: function (P0, s, lo, hi, to) {
        const a = Math.max(0, s + lo - 4), sl = pathSlice(P0, a, s + hi), pts = sl.pts, rad = sl.radii, L = pathAt(P0, s + hi), u = uTurn(L.x, L.z, L.h); for (let i = 1; i < u.length; i++) { pts.push(u[i]); rad.push(0); }
        const r = roadRoute(u[u.length - 1], to); for (let i = 1; i < r.pts.length; i++) { pts.push(r.pts[i]); rad.push(r.radii[i] || 0); } rad[0] = 0; rad[rad.length - 1] = 0; const P = makePath(pts, rad, slowZones()); P.poly = pts; return { P: P, s: s - a };
      },
      door: function () { const s = mansion(); return s ? doorWorld(s) : null; }, gateOut: function (m) { const s = mansion(); return s ? gateOut(s, m) : null; } },
    /* THE COURT IS WANTED FOR SOMEBODY ELSE'S CARS. Your own column stands in front of the steps. While this is on it is not
       put there, and what stands there goes while nobody looks (city/statevisit.js). Answers true when the court is free. */
    yieldCourt: function (on) {
      MC.yield = !!on; if (!on) return true; const s = mansion(), mine = function (c) { return carLive(c) && s && inRect(s, c.pos.x, c.pos.z, 12); };
      if (RUN && !RUN.empty || MC.come) return false;                // (you are out with it yourself, or on your way to it; or one of its cars is just coming)
      return MC.where !== "home" && !(RUN && RUN.empty && RUN.phase === "board") && !convoyList().some(function (q) { return mine(q.car); }) && !MC.strays.some(mine);
    },
  };
  CBZ.motorcadeAudit = function () {
    const G = graph();
    return {
      car: !!stateCar(), cars: convoyList().length, where: MC.where, phase: RUN ? RUN.phase : MC.phase,
      destinations: choicesFor(null).map(function (d) { return d.id; }),
      helicopter: heliAlive(), runs: AUDIT.runs, rides: AUDIT.runs, arrivals: AUDIT.arrivals, evacs: AUDIT.evacs,
      posts: AUDIT.posts, boarded: AUDIT.boarded, lastReason: AUDIT.lastReason, lastDest: AUDIT.lastDest,
      graph: G ? { nodes: G.nx.length, segs: G.segs.length } : null,
      doorAgent: !!(MC.doorAgent && !MC.doorAgent.dead),
      // where the column is on its path (tools read this to tell "slow" from "stuck")
      drive: MC.path ? { s: Math.round(MC.s), stopS: Math.round(MC.stopS), len: Math.round(MC.path.len), v: +MC.v.toFixed(1),
        blocked: MC.blocked ? (MC.blocked === CBZ.player ? "player" : "car") : null, stopT: +(MC.stopT || 0).toFixed(1),
        adv: MC.adv && carLive(MC.adv.car) ? Math.round(MC.adv.s - MC.s) : null } : null,
    };
  };
})();
