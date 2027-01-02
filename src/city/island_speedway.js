/* ============================================================
   city/island_speedway.js — THE BULLRING, the place.

   The island's ground, the causeway that reaches it, and the stadium, built
   by the SAME modules games/race.html draws (race_core + race_track +
   race_venue), so there is one bowl and one circuit. The race itself is run
   IN THE WORLD by city/speedway_race.js: you walk in, get into a car with F
   and race on this track against the field.

   WHAT MAKES IT A PLACE YOU WALK, not a picture:
     - the banking is ground: CBZ.registerCityGroundHeight publishes the
       racing surface and the apron (race_core.surfaceY), so feet, parked
       cars and anything else that asks CBZ.floorAt stand on the 24 degree
       turns, not under them;
     - the way in is the drivers' tunnel (race_track.js tunnelSpec): the main
       gate in the back of the grandstand, a 1:8 ramp down under the stands,
       under the wall, the racing surface and pit road, and a flight of stairs
       up into the pass-through garage bay, whose roller door opens on pit
       road; a crew gap in the pit wall leads to the grid. Its floors and
       ceiling are solidground carvings (the lid over the tunnel is the track
       itself), its walls and rails are y-banded colliders, and the island's
       ground has the corridor cut out of it so you walk DOWN into it;
     - walls you cannot walk through: the outside of the stands (open only at
       the gate), the SAFER wall from the track side, the pit wall (but its
       crew gap), the garage block (but the pass-through bay), and the infield
       buildings once the stadium is built.

   Phone: the stadium is not built with the world. It is built the first time
   you come within BUILD_R and hidden past SHOW_R; the ground, the causeway
   and the colliders are cheap and built with the world.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const RACE = CBZ.race || {};
  const RC = RACE.core;

  // ---- footprint (the world layout, the desert strait, the causeway lane and
  //      the map are all planned around these numbers) ----
  const _WOFF = (CBZ.worldOff && CBZ.worldOff("speedway")) || { dx: 0, dz: 0 };
  const CX = 490 + _WOFF.dx, CZ = -350 + _WOFF.dz, R = 210;
  /* THE SITE: a superellipse round the bowl. Its north edge (CZ - 205) is
     where the access road and the north car parks are; its south edge used
     to run 10 m off the bowl's concourse (SITE_HZ 182, SITE_DZ -23), so a
     speedway that parks on every side had no room to park on its south
     side. It now runs down to CZ + 232, 12 m short of the county road that
     passes south of the site (z -100), and the south car park fills it.
     HARNESS TRAP: that road's line is read off the world as built (x 620
     north-south, z -100 east-west, 11 m wide), not computed here. */
  const SITE_HX = 214, SITE_HZ = 218.5, SITE_DZ = 13.5, SITE_POW = 2.45;
  const SOUTH_ROAD_Z = -100 + (CBZ.worldOff && CBZ.worldOff("speedway") ? CBZ.worldOff("speedway").dz : 0), SOUTH_ROAD_HW = 5.5;
  const ACCESS_Z = CZ - 190;
  const CW_X = 348;                          // the causeway lane (x 336..360)

  /* THE BOWL IN CITY COORDINATES. The race modules author the circuit with
     the front stretch toward +z (south). Here the public arrives from the
     north, so the venue is turned half a turn about its centre V:
       city = V - core      (the same formula both ways)
       city yaw = core yaw + PI                                            */
  const VX = CX, VZ = CZ + 12;
  const toCity = (x, z, o) => { o = o || {}; o.x = VX - x; o.z = VZ - z; return o; };
  const toCore = toCity;
  const yawToCity = (y) => { let a = y + Math.PI; if (a > Math.PI) a -= Math.PI * 2; return a; };

  // THE BOWL STANDS WHEREVER IT CAN BE SEEN (core/sight.js, owner 2026-10-11:
  // nothing may build in view). It was built 1300 m from the BODY and shown
  // to 2600, so from the air (a 4-11 km fog) the stadium assembled itself in
  // front of the camera. Now: built and shown while any of it is inside the
  // eye's reach (BOWL_R is the venue's own half-extent with its car parks),
  // the old numbers only as a floor on the ground.
  const BOWL_R = 420;
  function eyeD() { const S = CBZ.sight ? CBZ.sight() : null; return S ? Math.hypot(S.x - VX, S.z - VZ) : Infinity; }
  // (a phone builds it only when some of it can be seen: its fog is ~380 m,
  // and the 1300 m floor built the whole bowl at the downtown spawn)
  // (a phone measures from the bowl's real edge: what it builds, the track
  // and the venue, stands within ~240 m of the centre, measured; BOWL_R's car
  // parks are the site's ground, not the bowl. sight().build is the fog's end)
  const BUILT_R = 260;
  function buildR() {
    const S = CBZ.sight ? CBZ.sight() : null;
    if (CBZ.deviceClass === "phone") return Math.min(540, (S ? S.build : 380) + 160);
    if (CBZ.isMobileDevice) return S && S.build < S.reach ? S.build + BUILT_R : (S ? S.reach : 0) + BOWL_R + 150;
    return Math.max(1300, (S ? S.reach : 0) + BOWL_R + 150);
  }
  function showR() { return Math.max(2600, (CBZ.sight ? CBZ.sight().reach : 0) + BOWL_R); }
  const SHOW_R = 2600;          // (the floor; the race file reads it)
  const QUALITY = ("ontouchstart" in window) || navigator.maxTouchPoints > 0 ? "low" : "high";

  // ---- the causeway leaves the annex (expansion.js reads annexPorts) -------
  CBZ.annexPorts = (CBZ.annexPorts || []).filter(function (p) { return p && p.name !== "Diamond Causeway"; });
  CBZ.annexPorts.push({ name: "Diamond Causeway", side: "south", x: CW_X, half: 14.4 });
  let CW_START_Z = -585, CW_REC_Z = -585;
  function annexDock(city) {
    CW_START_Z = CW_REC_Z = -585;
    const S = city && city.annex && city.annex.streets && city.annex.streets.south;
    if (!S || !isFinite(S.z) || !isFinite(S.hw)) return;
    if (S.x0 > CW_X - 12 || S.x1 < CW_X + 12) return;
    CW_START_Z = S.z + S.hw;
    CW_REC_Z = S.z;
  }

  // ---- the site boundary (a superellipse: a campus cut into the country) --
  function siteEdge(a, m) {
    const ca = Math.cos(a), sa = Math.sin(a), p = 2 / SITE_POW;
    return {
      x: CX + Math.sign(ca) * Math.pow(Math.abs(ca), p) * (SITE_HX - m),
      z: CZ + SITE_DZ + Math.sign(sa) * Math.pow(Math.abs(sa), p) * (SITE_HZ - m),
    };
  }

  /* What the city needs to know about the stadium BEFORE it is built: where
     the outside of the stands is, the gate, and the tunnel. race_venue.js
     answers from the frame alone. */
  const VENUE_SPEC = RC && RACE.venue ? RACE.venue.spec(RC) : null;
  const TU = VENUE_SPEC ? VENUE_SPEC.tunnel : null;
  const D = RC ? RC.DIMS : null;

  /* THE ENTRANCE: where the venue says its public gate is, in city space,
     plus the point on the plaza you stand on in front of it. */
  let ENT = null;
  function entrance() {
    if (ENT) return ENT;
    if (!RC || !VENUE_SPEC) return null;
    const me = VENUE_SPEC.mainEntrance;
    const f = RC.frame(me.s), out = me.u + 7;
    const p = toCity(f.x + f.nx * out, f.z + f.nz * out);
    const door = toCity(f.x + f.nx * me.u, f.z + f.nz * me.u);
    ENT = { x: p.x, z: p.z, doorX: door.x, doorZ: door.z, heading: Math.atan2(door.x - p.x, door.z - p.z) };
    return ENT;
  }
  CBZ.speedwayGate = function () {
    const e = entrance();
    return e ? { x: e.x, z: e.z, heading: e.heading } : null;
  };

  // ====================================================================== //
  //  THE BANKING IS GROUND                                                  //
  // ====================================================================== //
  /* The racing surface, the apron and THE STANDS, as the city's ground height
     (the max of every registered landmass): a quick box reject for the whole
     world, then race_core's own nearest() with the last answer as the hint.

     WHY PEOPLE STOOD IN THE ASPHALT. This provider was always here, but its
     hint was one number shared by every caller (the player's feet, every
     ped's feet, the camera, the crowd), and race_core.nearest() searched only
     +-40 m round it: a ped across the bowl from the last caller got the
     nearest point of a 40 m window that did not contain him, a u that was
     wrong, and a floor of 0 (the infield grade) or another place's banking.
     race_core now refuses a window whose best sample is at its edge.

     THE STANDS (race_track.js kit: STAND / standSection, the numbers
     race_venue.js draws from): the walkway behind the catch fence at the
     wall top, the parapet lip, twenty rows, the cross-aisle, eighteen rows,
     the concourse. Their faces are colliders (buildWalls), so a step is a
     step and the fascia and the vom wall are walls. */
  const KIT = RACE.track && RACE.track.kit;
  const STAND = KIT ? KIT.STAND : null, SUITES = KIT ? KIT.SUITES : null;
  const OUT_MAX = STAND && SUITES ? STAND.uBack + SUITES.depth : (D ? D.WALL_U : 0);
  const BAND_X = RC ? D.bbox.x1 + OUT_MAX + 2 : 0, BAND_Z = RC ? D.bbox.z1 + OUT_MAX + 2 : 0;
  let hintS = null;
  const _nr = {}, _sec = {};
  /* the walking surface of the stands at (s, u), u past the SAFER wall face */
  function treadY(s,u,y) {
    const row=Math.floor(u/STAND.TREAD);
    return y+row*STAND.RISER+(STAD.venue?.seats?.seatRise(s,u-row*STAND.TREAD)||0);
  }
  function standY(s, u) {
    KIT.standSection(RC, s, _sec);
    if (u < STAND.U0 - 0.25) return _sec.wallTop;                    // wall top + the walkway behind the fence
    if (u < STAND.U0) return _sec.y0 + 0.95;                         // the parapet lip
    if (u < STAND.uC0) return treadY(s,u-STAND.U0,_sec.y0);
    if (u < STAND.uC1) return _sec.yX;                               // the cross-aisle
    if (u < STAND.uTop) return treadY(s,u-STAND.uC1,_sec.y2);
    return _sec.yConc;                                               // the concourse
  }
  /* where the stands end: the outer wall (and in front of the main gate's
     recess, which is ground level: the plaza and the tunnel mouth) */
  function standOuter(s) { return VENUE_SPEC.outerU(s) - 1.8; }
  function bowlAt(x, z) {
    const cx = VX - x, cz = VZ - z;
    if (cx > BAND_X || cx < -BAND_X || cz > BAND_Z || cz < -BAND_Z) return null;
    RC.nearest(cx, cz, hintS, _nr);
    if (Math.abs(_nr.u) > 40) RC.nearest(cx, cz, null, _nr);
    hintS = _nr.s;
    return _nr;
  }
  function bowlSurfaceY(x, z) {
    const n = bowlAt(x, z);
    if (!n || n.u < D.APRON_IN) return 0;
    if (n.u <= D.WALL_U) return RC.surfaceY(n.s, n.u);
    if (!STAND || n.u > standOuter(n.s)) return 0;
    return standY(n.s, n.u);
  }
  if (RC && CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(bowlSurfaceY, { name: "Bullring banking and stands" });

  /* WHO MAY BE PUT DOWN INSIDE THE BOWL. Nobody the street deals: no ambient
     walker, no corner dealer, on the racing surface, the apron, the pit lane,
     the infield or the stands. The people who belong there are placed by
     this file and city/speedway_race.js directly (the fans are the crowd in
     the seats, promoted near you), never through a spawner. A shaped zone:
     the rect is the broadphase, the test is the bowl's own (s, u). */
  CBZ.noSpawnTests = CBZ.noSpawnTests || Object.create(null);
  CBZ.noSpawnTests["speedway-bowl"] = function (x, z, pad) {
    const n = bowlAt(x, z);
    return !!(n && n.u < standOuter(n.s) + (pad || 0));
  };
  function noSpawnZone() {
    return { minX: VX - BAND_X, maxX: VX + BAND_X, minZ: VZ - BAND_Z, maxZ: VZ + BAND_Z, test: "speedway-bowl", label: "speedway-bowl" };
  }
  /* the racing surface alone (u from the apron's inside edge to the wall),
     for the race: a person standing here is a hazard to the field */
  CBZ.speedwayOnTrack = function (x, z) {
    const n = bowlAt(x, z);
    return !!(n && n.u > D.APRON_IN && n.u < D.WALL_U);
  };
  CBZ.speedwayFrame = function (x, z, out) {
    const n = bowlAt(x, z);
    if (!n) return null;
    out = out || {}; out.s = n.s; out.u = n.u;
    return out;
  };

  // ---- colliders (records carry ref "speedway" so a world rebuild can drop them) ----
  let myCols = [], myCarves = [], myPlats = [];
  function dropOwn() {
    if (CBZ.colliders && myCols.length) {
      const set = new Set(myCols);
      for (let i = CBZ.colliders.length - 1; i >= 0; i--) if (set.has(CBZ.colliders[i])) CBZ.colliders.splice(i, 1);
    }
    myCols = [];
    if (CBZ.platforms && myPlats.length) {
      const set = new Set(myPlats), a = CBZ.platforms;
      let w = 0;
      for (let i = 0; i < a.length; i++) if (!set.has(a[i])) a[w++] = a[i];
      a.length = w;
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    myPlats = [];
    if (CBZ.removeCarving) for (const c of myCarves) CBZ.removeCarving(c);
    myCarves = [];
  }
  /* a walk surface at `top` over a box footprint; obb for a turned one */
  function ownPlat(minX, minZ, maxX, maxZ, top, obb) {
    const p = { minX, maxX, minZ, maxZ, top, ref: "speedway" };
    if (obb) p.obb = obb;
    (CBZ.platforms || (CBZ.platforms = [])).push(p); myPlats.push(p);
    return p;
  }
  /* a wall between two city points, t thick, from y0 to y1 */
  function wallSeg(ax, az, bx, bz, t, y0, y1) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 0.05 || !CBZ.orientedCollider) return;
    const c = CBZ.orientedCollider((ax + bx) / 2, (az + bz) / 2, len / 2 + 0.05, t / 2, Math.atan2(-dz, dx), y0, y1);
    c.ref = "speedway";
    CBZ.colliders.push(c); myCols.push(c);
  }
  const _a = {}, _b = {}, _w = {};
  /* a wall along the circuit at offset u from s0 to s1, in pieces of <= step metres */
  function wallAlong(s0, s1, u, t, y0, y1, step) {
    const n = Math.max(1, Math.ceil((s1 - s0) / (step || 6)));
    for (let i = 0; i < n; i++) {
      const sa = s0 + (s1 - s0) * i / n, sb = s0 + (s1 - s0) * (i + 1) / n;
      const ua = typeof u === "function" ? u(sa) : u, ub = typeof u === "function" ? u(sb) : u;
      RC.toWorld(sa, ua, 0, _w); toCity(_w.x, _w.z, _a);
      RC.toWorld(sb, ub, 0, _w); toCity(_w.x, _w.z, _b);
      // a band that follows the banking: y0 / y1 may be functions of s (the
      // piece takes the lower bottom and the higher top of its two ends)
      const ya = typeof y0 === "function" ? Math.min(y0(sa), y0(sb)) : y0;
      const yb = typeof y1 === "function" ? Math.max(y1(sa), y1(sb)) : y1;
      wallSeg(_a.x, _a.z, _b.x, _b.z, t, ya, yb);
    }
  }
  /* a wall across the circuit at s from u0 to u1 */
  function wallAcross(s, u0, u1, t, y0, y1) {
    RC.toWorld(s, u0, 0, _w); toCity(_w.x, _w.z, _a);
    RC.toWorld(s, u1, 0, _w); toCity(_w.x, _w.z, _b);
    wallSeg(_a.x, _a.z, _b.x, _b.z, t, y0, y1);
  }
  /* the tunnel corridor, in city space: x across (d), z along (u) */
  const tx = (d) => VX - (TU.x + d), tz = (u) => VZ - (TU.z0 + u);

  function buildWalls() {
    const L = D.L, PIT = RC.PIT, H = VENUE_SPEC.height || 30, GATE = VENUE_SPEC.gate;
    // the outside of the stands, all the way round but the main gate. The gate's
    // recess is square to the S/F normal (core x = +-GATE.hw at s = 0), so the ring
    // stops where its line passes the jambs, not at s = +-GATE.hw along the curve.
    const ring = (s) => VENUE_SPEC.outerU(s) - 1.2;
    let sA = 0;
    while (sA < 40) { RC.toWorld(sA, ring(sA), 0, _w); if (_w.x >= GATE.hw + 0.3) break; sA += 0.25; }
    // (the suite block stands 9 m further out than the stands either side: the
    //  ring runs in three pieces with a wall across each step)
    const S1 = 78, S0 = L - 78, uBk = VENUE_SPEC.outerU(L / 2) - 1.2, uSu = VENUE_SPEC.outerU(0) - 1.2;
    wallAlong(sA, S1, uSu, 2.8, 0, H, 7);
    wallAlong(S1, S0, ring, 2.8, 0, H, 7);
    wallAlong(S0, L - sA, uSu, 2.8, 0, H, 7);
    wallAcross(S1, uBk - 1.4, uSu + 1.4, 1.2, 0, H);
    wallAcross(S0, uBk - 1.4, uSu + 1.4, 1.2, 0, H);
    // the gate recess: jambs, and the lit back wall either side of the tunnel mouth
    const uO = VENUE_SPEC.outerU(0), uR = uO - 1.5, z0 = TU.z0;
    const seg = (x0, zz0, x1, zz1, t) => { toCity(x0, zz0, _a); toCity(x1, zz1, _b); wallSeg(_a.x, _a.z, _b.x, _b.z, t, -0.3, H); };
    for (const x of [-GATE.hw - 0.25, GATE.hw + 0.25]) seg(x, z0 + uR - 0.45, x, z0 + uO + 0.3, 0.5);
    seg(-GATE.hw, z0 + uR - 0.25, TU.x - TU.hw, z0 + uR - 0.25, 0.5);
    seg(TU.x + TU.hw, z0 + uR - 0.25, GATE.hw, z0 + uR - 0.25, 0.5);
    // the SAFER wall and the catch fence on it, to the top rail wherever the
    // banking puts it (it was a flat 14 m: on the 24 degree turns the rail is
    // at 16.5). Over it is a climb (the fence ladders below), not a walk.
    const surfW = (s) => RC.surfaceY(s, D.WALL_U);
    wallAlong(0, L, D.WALL_U + 0.45, 0.9, (s) => surfW(s) - 0.3, (s) => surfW(s) + D.WALL_H + D.FENCE_H + 0.3, 4);
    // THE STANDS' FACES (the floors are the ground provider, standY): the
    // fascia under the front row with its parapet lip (a 3 m wall from the
    // walkway; from the front row a 0.95 m parapet you vault), and the vom
    // wall between the cross-aisle and the upper tier.
    if (STAND) {
      const sec = {};
      const at = (s, k) => { KIT.standSection(RC, s, sec); return sec[k]; };
      wallAlong(0, L, STAND.U0 - 0.13, 0.26, (s) => at(s, "wallTop") - 0.3, (s) => at(s, "y0") + 0.95, 4);
      wallAlong(0, L, STAND.uC1 - 0.15, 0.3, (s) => at(s, "yX") - 0.3, (s) => at(s, "y2") - 0.02, 4);
    }
    // the pit wall, with the crew gap in front of the pass-through bay
    wallAlong(PIT.s0 - 6, TU.pitGap[0], PIT.wallU, 0.6, -0.3, 1.05, 6);
    wallAlong(TU.pitGap[1], PIT.s1 + 6, PIT.wallU, 0.6, -0.3, 1.05, 6);
    // the garage block: solid but the pass-through bay, which is a room with a door
    const G = TU.garage, g0 = PIT.boxS(0) - PIT.boxLen / 2 - 3, g1 = PIT.boxS(PIT.boxes - 1) + PIT.boxLen / 2 + 3;
    const uMid = (G.uF + G.uB) / 2, depth = G.uF - G.uB;
    wallAlong(g0, TU.bayS0, uMid, depth, -0.3, G.H, 6);
    wallAlong(TU.bayS1, g1, uMid, depth, -0.3, G.H, 6);
    wallAcross(TU.bayS0, G.uF, G.uB, 0.3, -0.3, G.H);
    wallAcross(TU.bayS1, G.uF, G.uB, 0.3, -0.3, G.H);
    wallAlong(TU.bayS0, TU.bayS1, G.uB + 0.15, 0.3, -0.3, G.H, 12);
    wallAlong(TU.bayS0, TU.bayS - TU.doorHW, G.uF - 0.12, 0.3, -0.3, G.H, 12);
    wallAlong(TU.bayS + TU.doorHW, TU.bayS1, G.uF - 0.12, 0.3, -0.3, G.H, 12);
    // the tunnel: its side walls (full height under the stands, below the lid under
    // the track, and up to the rail round the stairwell in the garage), and the rail
    // across the stairwell over the tunnel's end
    const side = (u0, u1, y0, y1) => { for (const d of [-TU.hw - 0.2, TU.hw + 0.2]) wallSeg(tx(d), tz(u0), tx(d), tz(u1), 0.4, y0, y1); };
    side(TU.uRampEnd - 0.5, TU.uMouth, -4.5, 6.2);
    side(TU.uStairBot, TU.uRampEnd, -4.5, TU.lid - 0.05);
    side(TU.uStairTop, TU.uStairBot + 0.2, -4.5, 1.0);
    wallSeg(tx(-TU.hw - 0.2), tz(TU.uStairBot + 0.1), tx(TU.hw + 0.2), tz(TU.uStairBot + 0.1), 0.2, -0.45, 1.0);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }

  /* THE TUNNEL'S FLOORS AND CEILING. Three solidground boxes on one straight
     corridor: the ramp (open above, its floor the 1:8 slope), the run under
     the track (a LID: the racing surface, the apron and pit road stay solid
     over a 3.0 m room), and the stairwell (open, its floor the flight). */
  function buildCarvings() {
    if (!CBZ.addCarving) return;
    const u2z = (u) => VZ - TU.z0 - u, floorFn = function (x, z) { return TU.floorAt(VZ - TU.z0 - z); };
    const box = (u0, u1, o) => {
      const c = Object.assign({ kind: "box", cx: tx(0), cz: (u2z(u0) + u2z(u1)) / 2, hw: TU.hw, hd: Math.abs(u1 - u0) / 2, yaw: 0, dry: true, owner: "speedway", mode: "city" }, o);
      myCarves.push(CBZ.addCarving(c));
    };
    // the ramp is open to its own ceiling (3.0 m over the gate's floor), not to
    // the sky: the stands over it are ground now, and a slot through them to
    // y = 60 dropped anybody crossing those rows into the tunnel
    box(TU.uRampEnd, TU.uMouth, { y0: TU.floor - 0.5, y1: TU.clear, open: true, floorFn });
    box(TU.uStairBot, TU.uRampEnd, { y0: TU.floor, y1: TU.lid, open: false });
    box(TU.uStairTop, TU.uStairBot, { y0: TU.floor - 0.5, y1: 60, open: true, floorFn });
  }

  /* THE CAR PARKS. A 300-car grandstand on a superspeedway site had nowhere
     to leave a car: the race page's own parking lot is stripped off here
     ("Gang City is what is around it") and nothing took its place, so the
     ground between the access road and the bowl was mown grass, and the
     plaza was the only hard standing. What a speedway has instead is acres
     of surface parking off its access road, laid in aisles, with the coach
     bays nearest the gate. This lays them on the site's own ground, in
     whatever is left between the bowl's concourse and the site edge, in
     standard 2.6 x 5.4 m bays either side of 7 m aisles, each car park fed
     by a lane off the access road. Planned once from the bowl's own
     geometry (bowlAt / outerU), painted into the site's ground canvas, and
     given kerbs and lighting masts as merged meshes. */
  const BAY_W = 2.6, BAY_L = 5.4, AISLE = 7, STRIP = 2.4;
  const MODULE = AISLE + 2 * BAY_L + STRIP;          // 20.2 m: bays, aisle, bays, planted strip
  let PARKS = null;
  function siteInside(x, z, m) {
    const ax = Math.abs(x - CX) / (SITE_HX - m), az = Math.abs(z - (CZ + SITE_DZ)) / (SITE_HZ - m);
    return Math.pow(ax, SITE_POW) + Math.pow(az, SITE_POW) <= 1;
  }
  function bowlClear(x, z, clear) {
    const n = bowlAt(x, z);
    if (!n) return true;
    return n.u > VENUE_SPEC.outerU(n.s) + clear;
  }
  function planParks(E) {
    const parks = [];
    const plaza = { x0: Math.min(E.doorX - 38, CX - 80) - 10, x1: E.doorX + 38 + 10, z0: ACCESS_Z - 20, z1: E.doorZ + 10 };
    const inPlaza = (x, z) => x > plaza.x0 && x < plaza.x1 && z > plaza.z0 && z < plaza.z1;
    const ok = (x, z) => siteInside(x, z, 9) && bowlClear(x, z, 21) && !inPlaza(x, z);
    const z0 = ACCESS_Z + 12 + 6;                     // the first bay row clears the access road's kerb
    const zEnd = CZ + SITE_DZ + SITE_HZ - 8;
    for (const side of [-1, 1]) {
      const rows = [];
      for (let zm = z0; zm + MODULE - STRIP < zEnd; zm += MODULE) {
        const zA = zm + BAY_L / 2, zAisle = zm + BAY_L + AISLE / 2, zB = zm + BAY_L + AISLE + BAY_L / 2;
        // walk outward from the plaza on this side; the run is the bays that
        // are clear on both rows of the module (a half module is still kept)
        let run = [];
        const xs = [];
        for (let x = side < 0 ? plaza.x0 - BAY_W / 2 : plaza.x1 + BAY_W / 2; side < 0 ? x > CX - SITE_HX : x < CX + SITE_HX; x += side * BAY_W) xs.push(x);
        for (const x of xs) {
          const a = ok(x, zA - BAY_L / 2) && ok(x, zA + BAY_L / 2) && ok(x, zAisle);
          const b = ok(x, zB - BAY_L / 2) && ok(x, zB + BAY_L / 2) && ok(x, zAisle);
          if (a || b) run.push({ x, a, b });
          else if (run.length) break;
        }
        if (run.length < 8) { if (rows.length) break; else continue; }
        const xa = Math.min(run[0].x, run[run.length - 1].x) - BAY_W / 2, xb = Math.max(run[0].x, run[run.length - 1].x) + BAY_W / 2;
        rows.push({ zm, zA, zAisle, zB, x0: xa, x1: xb, bays: run });
      }
      if (!rows.length) continue;
      // the feeder lane down the car park's plaza-side end, off the access road
      const fx = side < 0 ? Math.max.apply(null, rows.map((r) => r.x1)) + AISLE / 2 : Math.min.apply(null, rows.map((r) => r.x0)) - AISLE / 2;
      const zLast = rows[rows.length - 1].zAisle;
      parks.push({ side, rows, feeder: { x: fx, z0: ACCESS_Z + 10, z1: zLast + AISLE / 2 } });
    }
    // coach bays: a lay-by on the plaza's side of the access road, nearest the gate
    const coach = { x0: plaza.x0 + 14, x1: plaza.x0 + 14 + 4 * 16, z: ACCESS_Z + 12 + 2.2, n: 4, len: 15 };
    let bays = 0; for (const P of parks) for (const r of P.rows) for (const b of r.bays) bays += (b.a ? 1 : 0) + (b.b ? 1 : 0);
    const PK = { parks, coach, plaza, bays };
    PK.south = planSouth(PK);
    return PK;
  }
  /* THE SOUTH CAR PARK. Modules of the same bay-aisle-bay section, laid
     east-west from the site's south edge northward until the bowl's
     concourse stops them, either side of one north-south feeder lane that
     comes in from the county road through a gate in the south fence and runs
     up to the concourse (the walk to the gate is the concourse apron round
     the bowl). A row is laid only while it still meets the feeder. */
  function planSouth(PK) {
    const zS = CZ + SITE_DZ + SITE_HZ;                  // the site's south edge
    const fx0 = CX - AISLE / 2, fx1 = CX + AISLE / 2;
    const ok = (x, z) => siteInside(x, z, 9) && bowlClear(x, z, 21);
    const rows = [];
    for (let zb = zS - 9; zb - 2 * BAY_L - AISLE > CZ; zb -= MODULE) {
      const zA = zb - BAY_L / 2, zAisle = zb - BAY_L - AISLE / 2, zB = zb - BAY_L - AISLE - BAY_L / 2;
      const sides = [];
      for (const side of [-1, 1]) {
        const run = [];
        for (let x = side < 0 ? fx0 - BAY_W / 2 : fx1 + BAY_W / 2; Math.abs(x - CX) < SITE_HX; x += side * BAY_W) {
          const a = ok(x, zA + BAY_L / 2) && ok(x, zA - BAY_L / 2) && ok(x, zAisle);
          const b = ok(x, zB + BAY_L / 2) && ok(x, zB - BAY_L / 2) && ok(x, zAisle);
          if (!a && !b) break;
          run.push({ x: x, a: a, b: b });
        }
        if (run.length >= 8) sides.push({ side: side, bays: run, x0: Math.min(run[0].x, run[run.length - 1].x) - BAY_W / 2, x1: Math.max(run[0].x, run[run.length - 1].x) + BAY_W / 2 });
      }
      if (sides.length < 2) break;                       // the bowl reached the feeder
      rows.push({ zb: zb, zm: zb - 2 * BAY_L - AISLE, zA: zA, zAisle: zAisle, zB: zB, sides: sides });
    }
    if (!rows.length) return null;
    const zTop = rows[rows.length - 1].zAisle - AISLE / 2;
    let bays = 0; for (const r of rows) for (const sd of r.sides) for (const b of sd.bays) bays += (b.a ? 1 : 0) + (b.b ? 1 : 0);
    return { rows: rows, feeder: { x0: fx0, x1: fx1, z0: zTop, z1: zS }, gate: { x: CX, z: zS }, road: { z0: zS, z1: SOUTH_ROAD_Z - SOUTH_ROAD_HW }, bays: bays };
  }
  // where a car stands in each bay of the south car park (the filler's stalls)
  function southSlots(SP) {
    const out = [];
    if (!SP) return out;
    for (const r of SP.rows) for (const sd of r.sides) for (const b of sd.bays) {
      if (b.a) out.push({ x: b.x, z: r.zA, h: 0 });           // nose in to the south kerb
      if (b.b) out.push({ x: b.x, z: r.zB, h: Math.PI });
    }
    return out;
  }
  function paintParks(c2, px, pz, PK) {
    const sc = (m) => m / (2 * (Math.max(SITE_HX, SITE_HZ + Math.abs(SITE_DZ)) + 4)) * 1024;
    for (const P of PK.parks) {
      c2.fillStyle = "#3d4044";
      for (const r of P.rows) c2.fillRect(px(r.x0), pz(r.zm), px(r.x1) - px(r.x0), sc(2 * BAY_L + AISLE));
      c2.fillRect(px(P.feeder.x - AISLE / 2), pz(P.feeder.z0), sc(AISLE), pz(P.feeder.z1) - pz(P.feeder.z0));
      // the feeder's mouth: an apron along the access road's end to the plaza
      const ax0 = Math.min(P.feeder.x - AISLE / 2, PK.plaza.x1 - 12), ax1 = Math.max(P.feeder.x + AISLE / 2, PK.plaza.x0 + 12);
      c2.fillRect(px(ax0), pz(ACCESS_Z - 6), px(ax1) - px(ax0), sc(18));
      // the bay lines
      c2.strokeStyle = "rgba(226,228,230,.55)"; c2.lineWidth = 1;
      for (const r of P.rows) {
        for (const b of r.bays) {
          const xl = px(b.x - BAY_W / 2);
          if (b.a) { c2.beginPath(); c2.moveTo(xl, pz(r.zm)); c2.lineTo(xl, pz(r.zm + BAY_L)); c2.stroke(); }
          if (b.b) { c2.beginPath(); c2.moveTo(xl, pz(r.zm + BAY_L + AISLE)); c2.lineTo(xl, pz(r.zm + 2 * BAY_L + AISLE)); c2.stroke(); }
        }
      }
    }
    const SP = PK.south;
    if (SP) {
      c2.fillStyle = "#3d4044";
      for (const r of SP.rows) for (const sd of r.sides) c2.fillRect(px(sd.x0), pz(r.zm), px(sd.x1) - px(sd.x0), sc(2 * BAY_L + AISLE));
      c2.fillRect(px(SP.feeder.x0), pz(SP.feeder.z0), sc(AISLE), pz(SP.feeder.z1 + 4) - pz(SP.feeder.z0));
      c2.strokeStyle = "rgba(226,228,230,.55)"; c2.lineWidth = 1;
      for (const r of SP.rows) for (const sd of r.sides) for (const b of sd.bays) {
        const xl = px(b.x - BAY_W / 2);
        if (b.a) { c2.beginPath(); c2.moveTo(xl, pz(r.zb - BAY_L)); c2.lineTo(xl, pz(r.zb)); c2.stroke(); }
        if (b.b) { c2.beginPath(); c2.moveTo(xl, pz(r.zm)); c2.lineTo(xl, pz(r.zm + BAY_L)); c2.stroke(); }
      }
      // the feeder's centre line
      c2.strokeStyle = "rgba(216,181,58,.7)"; c2.setLineDash([6, 6]);
      c2.beginPath(); c2.moveTo(px(CX), pz(SP.feeder.z0)); c2.lineTo(px(CX), pz(SP.feeder.z1)); c2.stroke(); c2.setLineDash([]);
    }
    const C = PK.coach;
    c2.fillStyle = "#44474c";
    c2.fillRect(px(C.x0 - 6), pz(C.z - 2.2), px(C.x1 + 6) - px(C.x0 - 6), sc(4.4));
    c2.strokeStyle = "rgba(216,181,58,.8)"; c2.lineWidth = 1;
    for (let k = 0; k <= C.n; k++) { const x = px(C.x0 + k * 16); c2.beginPath(); c2.moveTo(x, pz(C.z - 2.2)); c2.lineTo(x, pz(C.z + 2.2)); c2.stroke(); }
  }
  /* the hard parts: a kerb round every car park row block, a planted strip
     between modules, and a lighting mast (twin heads) every 40 m along the
     strips. Merged, one mesh per material; the masts are solid. */
  function* buildParkParts(root, PK) {
    const BGU = THREE.BufferGeometryUtils;
    if (!BGU || !BGU.mergeBufferGeometries) return;
    const kerb = [], grass = [], pole = [], head = [], lens = [];
    const put = (g, x, y, z, ry) => { if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
    const kerbRun = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.5) return;
      const g = new THREE.BoxGeometry(L, 0.15, 0.25);
      kerb.push(put(g, (x0 + x1) / 2, 0.075, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0)));
      // you stand on a kerb's drawn top, not the tarmac under it
      const ux = (x1 - x0) / L, uz = (z1 - z0) / L, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const ex = Math.abs(ux) * L / 2 + Math.abs(uz) * 0.125, ez = Math.abs(uz) * L / 2 + Math.abs(ux) * 0.125;
      ownPlat(cx - ex, cz - ez, cx + ex, cz + ez, 0.15, { cx, cz, ux, uz, hl: L / 2, hw: 0.125 });
    };
    const strip = (sx0, sx1, zc) => {
      grass.push(put(new THREE.BoxGeometry(sx1 - sx0, 0.14, STRIP - 0.3), (sx0 + sx1) / 2, 0.07, zc));
      ownPlat(sx0, zc - (STRIP - 0.3) / 2, sx1, zc + (STRIP - 0.3) / 2, 0.14);
    };
    const mast = (x, z) => {
      pole.push(put(new THREE.CylinderGeometry(0.11, 0.17, 10, 8), x, 5, z));
      pole.push(put(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6).rotateZ(Math.PI / 2), x, 9.9, z));
      for (const s of [-1, 1]) {
        head.push(put(new THREE.BoxGeometry(0.9, 0.16, 0.42), x + s * 1.3, 9.95, z));
        lens.push(put(new THREE.BoxGeometry(0.78, 0.02, 0.32), x + s * 1.3, 9.86, z));
      }
      const c = { minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2, ref: "speedway" };
      CBZ.colliders.push(c); myCols.push(c);
    };
    for (const P of PK.parks) {
      for (let i = 0; i < P.rows.length; i++) {
        yield;
        const r = P.rows[i], zt = r.zm, zb = r.zm + 2 * BAY_L + AISLE;
        kerbRun(r.x0, zt, r.x1, zt); kerbRun(r.x0, zb, r.x1, zb);
        // the planted strip under the next module, with its masts
        if (i + 1 < P.rows.length) {
          const n = P.rows[i + 1], sx0 = Math.max(r.x0, n.x0), sx1 = Math.min(r.x1, n.x1);
          if (sx1 - sx0 > 4) {
            strip(sx0, sx1, zb + STRIP / 2);
            for (let x = sx0 + 12; x < sx1 - 6; x += 40) mast(x, zb + STRIP / 2);
          }
        } else {
          for (let x = r.x0 + 12; x < r.x1 - 6; x += 40) mast(x, zb + 1.2);
        }
        // the far end of each module is kerbed; the plaza end is open onto the feeder
        const xf = P.side < 0 ? r.x0 : r.x1;
        kerbRun(xf, zt, xf, zb);
      }
    }
    const SP = PK.south;
    if (SP) {
      for (let i = 0; i < SP.rows.length; i++) {
        yield;
        const r = SP.rows[i], zs = r.zb, zn = r.zm;
        for (const sd of r.sides) {
          kerbRun(sd.x0, zs, sd.x1, zs); kerbRun(sd.x0, zn, sd.x1, zn);
          const xf = sd.side < 0 ? sd.x0 : sd.x1;                       // the outer end kerbed; the feeder end open
          kerbRun(xf, zs, xf, zn);
          // the planted strip north of the module, with masts, between it and the next
          const n = SP.rows[i + 1];
          const ns = n ? n.sides.find((q) => q.side === sd.side) : null;
          if (ns) {
            const sx0 = Math.max(sd.x0, ns.x0), sx1 = Math.min(sd.x1, ns.x1);
            if (sx1 - sx0 > 4) {
              strip(sx0, sx1, zn - STRIP / 2);
              for (let x = sx0 + 12; x < sx1 - 6; x += 40) mast(x, zn - STRIP / 2);
            }
          } else for (let x = sd.x0 + 12; x < sd.x1 - 6; x += 40) mast(x, zn - 1.2);
        }
      }
      // the feeder's kerbs either side, broken where each module's aisle meets it
      for (const sx of [SP.feeder.x0, SP.feeder.x1]) {
        let z = SP.feeder.z1;
        for (let i = 0; i < SP.rows.length; i++) {
          const r = SP.rows[i], a0 = r.zAisle + AISLE / 2, a1 = r.zAisle - AISLE / 2;
          if (z - a0 > 0.5) kerbRun(sx, z, sx, a0);
          z = a1;
        }
      }
    }
    const add = (geos, m, cast) => {
      if (!geos.length) return;
      const mesh = new THREE.Mesh(BGU.mergeBufferGeometries(geos), m);
      mesh.castShadow = !!cast; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.name = "speedway-carparks";
      root.add(mesh);
      for (const g of geos) g.dispose();
    };
    const lm = (c, o) => (CBZ.mat ? CBZ.mat(c, o) : new THREE.MeshLambertMaterial({ color: c }));
    yield; add(kerb, lm(0xb9b6ae), false);
    yield; add(grass, lm(0x4e6a38), false);
    yield; add(pole, lm(0x7d8186), true);
    yield; add(head, lm(0x55595e), true); yield;
    add(lens, CBZ.mat ? CBZ.mat(0xf4f1e2, { emissive: 0xf4f1e2, ei: 0.35 }) : lm(0xf4f1e2), false);
    // the coach lay-by's kerb and its shelter-less island
    const C = PK.coach, kz = C.z + 2.4, kh = Math.abs(C.x1 - C.x0) / 2 + 6;
    const g = [new THREE.BoxGeometry(kh * 2, 0.15, 0.25).translate((C.x0 + C.x1) / 2, 0.075, kz)];
    add(g, lm(0xb9b6ae), false);
    ownPlat((C.x0 + C.x1) / 2 - kh, kz - 0.125, (C.x0 + C.x1) / 2 + kh, kz + 0.125, 0.15);
  }

  // ====================================================================== //
  //  THE ISLAND (built with the world)                                      //
  // ====================================================================== //
  CBZ.addLandmass(function (city) {
    const root = city.root;
    if (!root || !RC || !VENUE_SPEC) return;
    annexDock(city);
    ENT = null;
    dropOwn();
    const L = D.L;

    // ---- the ground: country grass, a paved ring round the stadium, the
    //      entrance plaza and the approach apron; one canvas, one mesh ----
    const SPAN = Math.max(SITE_HX, SITE_HZ + Math.abs(SITE_DZ)) + 4;
    const E = entrance();
    PARKS = planParks(E);
    // (a piece at a time: 58 ms in one frame of a phone's drive)
    const raiseSpeedway3D = function* () {
      const phoneHalf = !!(CBZ.deviceClass === "phone" || CBZ.isMobileDevice);
      const TDIM = phoneHalf ? 512 : 1024;
      /* painted the first frame the ground is drawn, its canvas given back after
         the upload (core/texfree.js): capped to 512x512 on phone (5.6 -> 1.4 MB). */
      const paintGround = function (c2) {
        c2.save();
        if (phoneHalf) c2.scale(0.5, 0.5);
        const px = (x) => (x - (CX - SPAN)) / (2 * SPAN) * 1024;
        const pz = (z) => (z - (CZ - SPAN)) / (2 * SPAN) * 1024;
        c2.fillStyle = "#5f7a4a"; c2.fillRect(0, 0, 1024, 1024);
        c2.globalAlpha = 0.08; c2.fillStyle = "#3f5a33";
        for (let y = 0; y < 1024; y += 36) c2.fillRect(0, y, 1024, 16);
        c2.globalAlpha = 1;
        function ring(extra) {
          c2.beginPath();
          for (let i = 0; i <= 240; i++) {
            const s = i / 240 * L, f = RC.frame(s), u = VENUE_SPEC.outerU(s) + extra;
            const p = toCity(f.x + f.nx * u, f.z + f.nz * u);
            if (i === 0) c2.moveTo(px(p.x), pz(p.z)); else c2.lineTo(px(p.x), pz(p.z));
          }
          c2.closePath();
        }
        ring(16); c2.fillStyle = "#44474c"; c2.fill();                 // the concourse apron round the bowl
        ring(15); c2.strokeStyle = "rgba(230,232,236,.35)"; c2.lineWidth = 2; c2.stroke();
        // the plaza: from the approach road up to the main gate
        c2.fillStyle = "#55585d";
        const pzx0 = Math.min(E.doorX - 38, CX - 80), pzx1 = E.doorX + 38;
        c2.fillRect(px(pzx0), pz(ACCESS_Z - 14), px(pzx1) - px(pzx0), pz(E.doorZ + 2) - pz(ACCESS_Z - 14));
        c2.strokeStyle = "rgba(255,255,255,.08)"; c2.lineWidth = 1;
        for (let x = pzx0; x < pzx1; x += 6) { c2.beginPath(); c2.moveTo(px(x), pz(ACCESS_Z - 14)); c2.lineTo(px(x), pz(E.doorZ)); c2.stroke(); }
        if (PARKS) paintParks(c2, px, pz, PARKS);
        c2.restore();
      };
      let tex;
      if (CBZ.lazyCanvasTexture) tex = CBZ.lazyCanvasTexture(TDIM, TDIM, paintGround, { name: "speedway-ground" });
      else {
        const cv = document.createElement("canvas"); cv.width = cv.height = TDIM;
        paintGround(cv.getContext("2d"));
        tex = new THREE.CanvasTexture(cv);
        if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(tex);
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      yield;
      const shape = new THREE.Shape();
      for (let i = 0; i <= 192; i++) {
        const p = siteEdge(i / 192 * Math.PI * 2, 0);
        if (i === 0) shape.moveTo(p.x - CX, -(p.z - CZ)); else shape.lineTo(p.x - CX, -(p.z - CZ));
      }
      // the tunnel's corridor is cut out of the ground: you walk DOWN into it at the gate
      {
        const hole = new THREE.Path(), hx = TU.hw + 0.05;
        const pts = [[-hx, TU.uStairTop - 0.05], [hx, TU.uStairTop - 0.05], [hx, TU.uMouth + 0.05], [-hx, TU.uMouth + 0.05]];
        pts.forEach(([d, u], i) => { const x = tx(d) - CX, y = -(tz(u) - CZ); if (i === 0) hole.moveTo(x, y); else hole.lineTo(x, y); });
        hole.closePath();
        shape.holes.push(hole);
      }
      const geo = new THREE.ShapeGeometry(shape, 12);
      const pa = geo.attributes.position, uv = new Float32Array(pa.count * 2);
      for (let i = 0; i < pa.count; i++) {
        uv[i * 2] = (pa.getX(i) + SPAN) / (2 * SPAN);
        uv[i * 2 + 1] = (pa.getY(i) + SPAN) / (2 * SPAN);
      }
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal"]);
      const gm = new THREE.MeshLambertMaterial({ map: tex });
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(gm, 0.10);
      // 4 cm over the country plate (which the region's terrainGrade flattens
      // to 0 under it), and still pushed back behind the bowl's own infield
      gm.polygonOffset = true; gm.polygonOffsetFactor = 1; gm.polygonOffsetUnits = 2;
      const ground = new THREE.Mesh(geo, gm);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(CX, 0.04, CZ);
      ground.receiveShadow = true;
      ground.userData.terrain = true; ground.userData.worldSurface = true;
      // THE SITE IS ROUND-CORNERED, NOT ITS BOUNDING BOX. continent.js carves
      // the country out of every worldSurface mesh's AABB; this one is a
      // superellipse, so the four corners of that box were carved and left
      // bare: a white rectangle stood out behind the speedway's lawn from the
      // air. Declared non-rectangular, the country stays in the corners.
      ground.userData.nonRectSurface = true;
      ground.matrixAutoUpdate = false; ground.updateMatrix();
      root.add(ground);
      if (CBZ.registerCityGroundHeight) {
        const gz = CZ + SITE_DZ, had = (CBZ._cityGroundHeightProviders || []).some(function (r) { return r.meta && r.meta.name === "speedway grounds"; });
        if (!had) CBZ.registerCityGroundHeight(function (x, z) {
          return Math.pow(Math.abs(x - CX) / SITE_HX, SITE_POW) + Math.pow(Math.abs(z - gz) / SITE_HZ, SITE_POW) < 1 ? 0.04 : 0;
        }, { name: "speedway grounds", minX: CX - SITE_HX, maxX: CX + SITE_HX, minZ: gz - SITE_HZ, maxZ: gz + SITE_HZ });
      }

      yield;
      buildWalls(); yield;
      buildCarvings(); yield;
      if (PARKS) { yield* buildParkParts(root, PARKS); yield; }
      yield* buildSiteFence(root, PARKS, Math.min(E.doorX - 30, CX - 60));
      // THE BOWL'S FAR FORM IS PART OF THE SITE: made here, with the ground it
      // stands on, so wherever the site is drawn (this job on a phone, the
      // builder itself elsewhere) the bowl is on it, and where the streamer
      // has put the site away the bowl is away with it. (Not for a one-shot
      // studio page: that one stands the building itself, below.)
      yield;
      if (!CBZ.addLandmass._studioCollector) yield* buildFar(root);
    };
    const buildSpeedway3D = function () { const it = raiseSpeedway3D(); while (!it.next().done) {} };
    if (CBZ.deviceClass === "phone" && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt) {
      const sJob = CBZ.sliceAt(
        { minX: CX - SPAN, maxX: CX + SPAN, minZ: CZ - SPAN, maxZ: CZ + SPAN },
        buildSpeedway3D,
        { name: "speedway-3d", gen: raiseSpeedway3D }
      );
      if (sJob) sJob.noFree = true;
    } else {
      buildSpeedway3D();
    }

    // ---- the causeway, through to the plaza -----------------------------------
    const endX = Math.min(E.doorX - 30, CX - 60);
    if (CBZ.buildHighway) {
      CBZ.buildHighway(root, {
        path: [{ x: CW_X, z: CW_START_Z }, { x: CW_X, z: ACCESS_Z }, { x: endX, z: ACCESS_Z }],
        width: 24, lanesPerDir: 3, median: true, medianW: 1.2, laneW: 3.6, theme: "asphalt",
        guardrail: false, elevated: false, rng: CBZ.seedStream ? CBZ.seedStream("speedway") : null,
      });
    }

    // ---- the south gate: a lane in from the county road, on the traffic graph
    const SP = PARKS && PARKS.south;
    if (SP) {
      if (CBZ.buildHighway) {
        CBZ.buildHighway(root, {
          path: [{ x: CX, z: SP.road.z1 + 0.5 }, { x: CX, z: SP.gate.z - 5 }], width: AISLE + 1, lanesPerDir: 1, median: false, laneW: 3.6,
          theme: "asphalt", guardrail: false, elevated: false, registerRoads: false, owner: "speedway",
        });
      }
      if (city.roads) city.roads.push({ x: CX, z: (SP.road.z1 + SP.feeder.z0) / 2, vertical: true, len: SP.road.z1 - SP.feeder.z0, district: "highway",
        w: AISLE + 1, lanesPerDir: 1, laneW: 3.6, venueSite: "speedway", name: "Speedway South Gate" });
      // the south half of the site stands outside the region's graded disc
      if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: CX - SITE_HX, maxX: CX + SITE_HX, minZ: CZ + 110, maxZ: SP.road.z1, pad: 2, name: "speedway south car park" });
    }
    // ---- the cars: the shared car park filler (city/carparks.js) stands real
    // cars in the bays when the eye comes near, fullest by each lot's way to
    // the gate (it was 40 cars a third of the bays by the north gate, none south)
    if (CBZ.carParks && PARKS) {
      PARKS.parks.forEach(function (P) {
        const st = [];
        for (const r of P.rows) for (const b of r.bays) {
          if (b.a) st.push({ x: b.x, z: r.zA, h: Math.PI });
          if (b.b) st.push({ x: b.x, z: r.zB, h: 0 });
        }
        CBZ.carParks.register({ id: "speedway:" + (P.side < 0 ? "west" : "east"), stalls: st, door: { x: P.feeder.x, z: P.feeder.z0 } });
      });
      // the line that runs out here waits in the first of the coach bays, doors to the plaza
      if (CBZ.busKit) CBZ.busKit.stand("speedway:coach", [{ x: PARKS.coach.x0 + 8, z: PARKS.coach.z, h: Math.PI / 2, line: "speedway" }]);
      if (SP) CBZ.carParks.register({ id: "speedway:south", stalls: southSlots(SP), door: { x: CX, z: SP.feeder.z0 } });
    }

    // the bowl is closed to the street's spawners (see noSpawnTests above)
    if (CBZ.registerNoSpawnZone) CBZ.registerNoSpawnZone(city, noSpawnZone());

    // ---- regions and roads (the map, traffic, the biome) ---------------------
    CBZ.registerCityRegion(city, { name: "Diamond Speedway", subtitle: "The Bullring", biome: "speedway", kind: "circle", cx: CX, cz: CZ, r: R, pad: 6, underlay: true, terrainGrade: true });
    CBZ.registerCityRegion(city, { name: "Diamond Causeway", subtitle: "The Bullring", biome: "speedway", kind: "rect", minX: CW_X - 12, maxX: CW_X + 12, minZ: CW_START_Z, maxZ: ACCESS_Z + 12, pad: 1 });
    CBZ.registerCityRegion(city, { name: "Diamond Causeway", subtitle: "The Bullring", biome: "speedway", kind: "rect", minX: 336, maxX: endX + 12, minZ: ACCESS_Z - 12, maxZ: ACCESS_Z + 12, pad: 1 });
    if (city.roads) {
      city.roads.push({ x: CW_X, z: (CW_REC_Z + ACCESS_Z) / 2, vertical: true, len: ACCESS_Z - CW_REC_Z, district: "highway", w: 24, lanesPerDir: 3, laneW: 3.6, median: true, medianW: 1.2 });
      city.roads.push({ x: (348 + endX) / 2, z: ACCESS_Z, vertical: false, len: endX - 348, district: "highway", w: 24, lanesPerDir: 3, laneW: 3.6, median: true, medianW: 1.2, venueSite: "speedway" });
    }

    STAD.root = root; STAD.built = null;
    // a one-shot page raising this island (CBZ.studio.raise: NPC War's
    // speedway map) has no player walking up to it: build the bowl now
    if (CBZ.addLandmass._studioCollector) buildStadium();
  }, 20);

  /* THE SITE FENCE. The site's edge was a lawn ending in a line: nothing
     marked where the speedway's ground stops. A real venue site is fenced
     (2.1 m chain-link on galvanised posts) and the only ways in are its
     roads. Posts every 3 m along the superellipse 3 m inside the edge, a top
     and bottom rail, the mesh as one see-through skin; open where the access
     road comes in. Colliders every fourth panel. */
  function* buildSiteFence(root, PK, endX) {
    const BGU = THREE.BufferGeometryUtils;
    if (!BGU || !BGU.mergeBufferGeometries) return;
    const N = 420, pts = [];
    for (let i = 0; i <= N; i++) pts.push(siteEdge(i / N * Math.PI * 2, 3));
    const SG = PK && PK.south ? PK.south.gate : null;
    const open = (x, z) => {
      if (SG && Math.abs(x - SG.x) < AISLE / 2 + 1.5 && z > SG.z - 20) return true;  // the south gate
      return Math.abs(z - ACCESS_Z) < 16 && x < endX + 20;                     // the access road
    };
    const post = [], rail = [], skin = [];
    const H = 2.1;
    let run = [];
    const flush = function* () {
      if (run.length < 2) { run = []; return; }
      for (let k = 0; k < run.length; k++) {
        const p = run[k];
        if (k % 24 === 23) yield;
        post.push(new THREE.CylinderGeometry(0.045, 0.05, H, 6).translate(p.x, H / 2, p.z));
        if (k === 0) continue;
        const q = run[k - 1], L = Math.hypot(p.x - q.x, p.z - q.z), yaw = -Math.atan2(p.z - q.z, p.x - q.x);
        const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
        for (const y of [0.08, H - 0.03]) rail.push(new THREE.BoxGeometry(L, 0.04, 0.04).rotateY(yaw).translate(mx, y, mz));
        skin.push(new THREE.PlaneGeometry(L, H - 0.1).rotateY(yaw).translate(mx, H / 2, mz));
        if (k % 4 === 0 || k === run.length - 1) {
          const a = run[Math.max(0, k - 4)];
          if (CBZ.orientedCollider) {
            const c = CBZ.orientedCollider((a.x + p.x) / 2, (a.z + p.z) / 2, Math.hypot(p.x - a.x, p.z - a.z) / 2, 0.08, Math.atan2(-(p.z - a.z), p.x - a.x), 0, H);
            c.ref = "speedway"; CBZ.colliders.push(c); myCols.push(c);
          }
        }
      }
      run = [];
    };
    for (const p of pts) { if (open(p.x, p.z)) yield* flush(); else run.push(p); }
    yield* flush();
    const lm = (c) => (CBZ.mat ? CBZ.mat(c) : new THREE.MeshLambertMaterial({ color: c }));
    const add = (geos, m) => {
      if (!geos.length) return;
      const mesh = new THREE.Mesh(BGU.mergeBufferGeometries(geos), m);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = "speedway-site-fence";
      root.add(mesh); for (const g of geos) g.dispose();
    };
    yield; add(post, lm(0x9aa0a6));
    yield; add(rail, lm(0x9aa0a6)); yield;
    add(skin, new THREE.MeshLambertMaterial({ color: 0x8a9096, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  }

  CBZ.speedwayParks = function () {
    if (!PARKS) return null;
    const S = PARKS.south;
    return { parks: PARKS.parks.length + (S ? 1 : 0), rows: PARKS.parks.reduce((n, P) => n + P.rows.length, 0) + (S ? S.rows.length : 0),
      bays: PARKS.bays + (S ? S.bays : 0), southBays: S ? S.bays : 0, southRows: S ? S.rows.length : 0, coach: PARKS.coach.n,
      southGate: S ? { x: S.gate.x, z: S.gate.z } : null };
  };

  // ====================================================================== //
  //  THE STADIUM: ITS FAR FORM ALWAYS, THE BUILDING WHEN YOU COME NEAR       //
  // ====================================================================== //
  /* TWO FORMS OF ONE BUILDING (core/sight.js: anything in sight must already
     exist in some form that looks like itself).

     The stadium is ~92k triangles on a phone and ~159k on a desktop, 8..15 MB
     of geometry and a crowd; it is stood when you come near and, on a phone,
     given back when you leave. Until it stood there was NOTHING: from an
     aircraft a phone showed the speedway as its car park, a flat grey oval,
     because the phone (rightly) does not stand the building for a pass
     overhead. Every other gate here was a patch on that hole.

     So the bowl has a far form (race/race_venue.js far(): the same plan and
     paints, ~6k triangles, 4 draw calls, a quarter of a megabyte on a phone,
     vertex colour in place of every painted surface), built with the site's
     ground and kept as long as that is. It is drawn whenever the site is and
     the building is not, at any distance and altitude. The building
     comes up BEHIND it:
       - built in steps, a few ms a frame (buildSteps), never one long call
       - its programs queued and its buffers uploaded while still hidden
         (core/fxwarm.js shaderQueue / uploadSteps)
       - then the two dissolve into each other over FADE_S (core/sight.js
         sightFade: the far form's `ready` uniform), and back when it leaves.
     Nothing in play stands it in one call any more, not even a body dropped
     INSIDE the bowl with no building (a spawn at the gate, a bail-out over the
     infield): that only doubles the frame's share until it is whole.

     ?cfg_SPEEDWAY_FAR=0 (read every frame): no far form, the building pops in
     as it used to. */
  if (CBZ.CONFIG.SPEEDWAY_FAR == null) CBZ.CONFIG.SPEEDWAY_FAR = true;
  const STAD = { root: null, built: null, group: null, track: null, venue: null, shown: false, infieldCols: [],
    far: null, job: null, warm: null, cover: false, failedAt: -1e9 };
  const READY = { value: 0 };               // sightFade: 0 = the far form whole, 1 = wholly the building's
  const SWAP_NEVER = { value: 1e7 };        // (the far form has no distance swap: `ready` alone decides)
  const FADE_S = 0.5;
  const FAR_LIFT = 0.07;                    // the far form rides 7 cm up: clear of the site pad (0.04) at any angle
  const DROP_R = 750;                       // a phone gives the building back past this (its far form takes over)
  // a frame's share of the build, measured (world/archipelago.js's numbers:
  // 4 ms on a phone or tablet, 6 on a desktop; twice that for a body already inside)
  const STEP_MS = CBZ.isMobileDevice ? 4 : 6;

  function* buildFar(root) {
    if (STAD.far) { STAD.far.dispose(); STAD.far = null; }
    if (!RC || !RACE.venue || !RACE.venue.far || !root) return;
    const F = yield* RACE.venue.farSteps(THREE, RC, { quality: QUALITY }), grp = F.group;
    grp.name = "bullring-far";
    grp.position.set(VX, FAR_LIFT, VZ); grp.rotation.y = Math.PI;
    grp.matrixAutoUpdate = false; grp.updateMatrix();
    grp.userData.dynamic = true;             // batch, farcull, the slice prune and the freeze leave it whole
    if (CBZ.sightFade) for (const m of F.materials) CBZ.sightFade(m, "far", { anchor: "object", swap: SWAP_NEVER, ready: READY });
    for (const m of grp.children) m.raycast = CBZ.noRay;      // a picture: nothing aims at it or stands on it
    root.add(grp);
    STAD.far = F; STAD.cover = false;
    READY.value = 0;
  }
  // the far form wins its ties with the building while the two dissolve into each other
  function cover(on) {
    if (STAD.cover === on || !STAD.far) return;
    STAD.cover = on;
    for (const m of STAD.far.materials) { m.polygonOffset = on; m.polygonOffsetFactor = on ? -1 : 0; m.polygonOffsetUnits = on ? -4 : 0; }
  }

  /* the building, in steps: the track, then the venue (without the race page's
     own car park and skyline: Gang City is what is around it here) */
  function* stadiumSteps() {
    const track = yield* RACE.track.buildSteps(THREE, RC, { quality: QUALITY });
    let venue = null;
    try { venue = yield* RACE.venue.buildSteps(THREE, RC, { quality: QUALITY, surroundings: false, walkable: !!CBZ.addBreakableGlass }); }
    finally { if (!venue) track.dispose(); }      // (given up half way: the track goes back)
    return { track: track, venue: venue };
  }
  // Install the walkable geometry only after the stream job completes.
  // All authoring is in circuit metres, the city turns it half a turn.
  function stadiumRooms(grp, rooms) {
    const panes = STAD.panes = [], start = myPlats.length;
    const worldPt = (x,z) => [VX-x,VZ-z];
    const point = p => ({ x: VX-p[0], y: p[1], z: VZ-p[2] });
    const glass = new THREE.Group();
    glass.name = "bullring-glazing"; grp.add(glass);
    for (const q of rooms) {
      const {x,z} = point(q.p);
      if (q.kind === "stairs") {
        CBZ.stairs.flight({bottom:point(q.p),top:point(q.end),width:q.width,steps:q.steps,
          overlap:.12,owner:grp,kind:"stair",underside:true});
        continue;
      }
      const yaw = q.yaw + Math.PI;
      if (q.kind === "glass") {
        const recs = CBZ.addBreakableGlass(glass, {
          x:q.p[0],z:q.p[2],y:(q.bottom+q.top)/2,w:q.w,h:q.top-q.bottom,d:q.d,
          localYaw:q.yaw,localRx:q.rx || 0,yaw,worldPt,maxBayW:0,tempered:true,role:q.site,
        });
        panes.push(...recs);
        continue;
      }
      const c=CBZ.orientedCollider(x,z,q.w/2,q.d/2,yaw,q.bottom,q.top);
      c.ref="speedway";
      // A level box spanning a slope blocks the low end of its own ramp.
      if (!q.slope || Math.abs(q.slope[0]-q.slope[1])<.005) {
        CBZ.colliders.push(c); myCols.push(c);
      }
      if (q.kind === "floor") {
        const ux=Math.cos(yaw), uz=-Math.sin(yaw);
        const pl=ownPlat(c.minX,c.minZ,c.maxX,c.maxZ,q.top,{cx:x,cz:z,ux,uz,hl:q.w/2,hw:q.d/2});
        if (q.slope && Math.abs(q.slope[0]-q.slope[1])>=.005)
          pl.ramp={dir:true,ox:x-ux*q.w/2,oz:z-uz*q.w/2,dx:ux,dz:uz,len:q.w,y0:q.slope[0],y1:q.slope[1]};
      }
    }
    STAD.roomPlats=myPlats.slice(start);
    if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
  }
  function standStadium(S) {
    const grp = new THREE.Group(); grp.name = "bullring";
    grp.position.set(VX, 0, VZ); grp.rotation.y = Math.PI;
    STAD.track = S.track; STAD.venue = S.venue;
    grp.add(STAD.track.group); grp.add(STAD.venue.group);
    const sur = STAD.venue.surroundings;
    if (sur && sur.parent) sur.parent.remove(sur);
    grp.userData.dynamic = true;             // core/batch.js never bakes the bowl (it animates, and it is torn down)
    grp.visible = false;                     // the frame decides (below): warmed and faded in, or at once
    STAD.root.add(grp);
    STAD.group = grp; STAD.built = STAD.root; STAD.shown = false;
    STAD.venue.setLights(0, false);
    // the infield buildings are solid once they exist (the garage block has its own walls).
    // Each is drawn as a straight box square to the circuit at its s, so it is
    // registered as that box. Bending it round the turn at constant u shrank the
    // care and media centres to ~37% of what is drawn: you walked into them.
    const inf = (STAD.venue.stats && STAD.venue.stats.infield) || [];
    const n0 = myCols.length, fr = {};
    if (STAD.venue.stats?.rooms) stadiumRooms(grp, STAD.venue.stats.rooms);
    for (let i = 1; i < inf.length; i++) {
      if (inf[i][4] && STAD.venue.stats.rooms) continue;
      const [s, u, hl, hw] = inf[i];
      RC.frame(s, fr); RC.toWorld(s, u, 0, _w);
      toCity(_w.x - fr.tx * hl, _w.z - fr.tz * hl, _a); toCity(_w.x + fr.tx * hl, _w.z + fr.tz * hl, _b);
      wallSeg(_a.x, _a.z, _b.x, _b.z, hw * 2, -0.3, 8);
    }
    // the hand rail along the front of the cross-aisle (a 3 cm bar 1.0 up),
    // where the venue drew it: a bar you walk into, not a floor
    const rails = (STAD.venue.stats && STAD.venue.stats.crossRail) || [];
    if (STAND && rails.length) {
      const sec = {}, yX = (s) => KIT.standSection(RC, s, sec).yX;
      for (const [a, b] of rails) wallAlong(a, b, STAND.uC0 + 0.12, 0.1, (s) => yX(s) + 0.97, (s) => yX(s) + 1.03, 3);
    }
    STAD.infieldCols = myCols.slice(n0);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    // its programs and buffers go up while it is still hidden behind the far form
    STAD.warm = (function* () {
      try { if (CBZ.shaderQueue) CBZ.shaderQueue(grp, { full: true }); } catch (e) {}
      yield;
      if (CBZ.uploadSteps) { try { yield* CBZ.uploadSteps(grp, { bytes: CBZ.isMobileDevice ? 1.5e6 : 4e6 }); } catch (e) { console.error("[speedway upload]", e); } }
    })();
  }
  /* all of it, now, in one call: a studio page raising the island (no frames,
     no player, no far form) */
  function buildStadium() {
    if (STAD.group) disposeStadium();        // a world rebuild made a new root: the old bowl goes with the old world
    const it = STAD.job || stadiumSteps();
    STAD.job = null;
    standStadium(KIT.drain(it));
    // (and on show now: nobody is looking at a far form from in here)
    STAD.warm = null; READY.value = 1;
    STAD.group.visible = true; STAD.shown = true;
    if (STAD.far) STAD.far.group.visible = false;
  }
  function disposeStadium() {
    if (!STAD.group) return;
    if (STAD.panes) CBZ.cityGlassRelease(STAD.panes);
    STAD.panes = null;
    if (STAD.roomPlats) {
      const old = new Set(STAD.roomPlats);
      for (const list of [myPlats, CBZ.platforms]) {
        let count=0;
        for (const value of list) if (!old.has(value)) list[count++]=value;
        list.length=count;
      }
      CBZ.stairs.removeOwner(STAD.group);
      CBZ.markPlatformsDirty();
      STAD.roomPlats = null;
    }
    if (STAD.group.parent) STAD.group.parent.remove(STAD.group);
    try { if (STAD.track && STAD.track.dispose) STAD.track.dispose(); } catch (e) {}
    try { if (STAD.venue && STAD.venue.dispose) STAD.venue.dispose(); } catch (e) {}
    if (STAD.infieldCols && STAD.infieldCols.length && CBZ.colliders) {
      const rem = new Set(STAD.infieldCols);
      for (let i = CBZ.colliders.length - 1; i >= 0; i--) if (rem.has(CBZ.colliders[i])) CBZ.colliders.splice(i, 1);
      for (let i = myCols.length - 1; i >= 0; i--) if (rem.has(myCols[i])) myCols.splice(i, 1);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    STAD.group = null; STAD.track = null; STAD.venue = null; STAD.built = null;
    // (the fans' tick stops with the bowl, so its hold on the seats must go here: the seats' functions keep all the
    // venue was built from. The list stays: the next bowl's first tick lets them go, as before.)
    FANS.seats = null; FANS.grid = null;
    STAD.shown = false; STAD.infieldCols = []; STAD.warm = null;
  }
  /* MAY THE BUILDING BE STOOD? One rule. Inside the build ring, and on a
     phone or tablet not for an aircraft that is high or fast (a pass overhead
     is what the far form is for: the building's megabytes and its crowd are
     not worth it), nor from a lift or a rooftop. A desktop has no such veto:
     the build no longer stalls anything, so it stands whenever it is in reach. */
  function mayBuild(P, d, alt) {
    if (d > buildR()) return false;
    if (!CBZ.isMobileDevice) return true;
    if (P._aircraft && (alt > 50 || (CBZ.sight && (CBZ.sight().speed || 0) > 35))) return false;
    if (CBZ.deviceClass === "phone" && ((CBZ.liftPanel && CBZ.liftPanel.isOpen && CBZ.liftPanel.isOpen()) || (P.pos.y > 40 && !P._aircraft))) return false;
    return true;
  }
  CBZ.onUpdate(55.5, function (dt) {
    if (!g || g.mode !== "city" || !STAD.root || !RC) return;
    const P = CBZ.player; if (!P || !P.pos) return;
    const dh = Math.min(Math.hypot(P.pos.x - VX, P.pos.z - VZ), eyeD());
    const alt = Math.max(0, (CBZ.camera ? CBZ.camera.position.y : (P.pos.y || 0)) - 60);
    const d = alt > 40 ? Math.hypot(dh, alt) : dh;
    // (the far form counts only while it hangs in the world: the streamer puts it away with the site)
    const farOn = CBZ.CONFIG.SPEEDWAY_FAR !== false && !!(STAD.far && STAD.far.group.parent);
    const inside = dh < BUILT_R && alt < 40;       // a body in or at the bowl
    if (STAD.group && STAD.built !== STAD.root) disposeStadium();
    // ---- the building: stood in steps while it may be -----------------------------------
    if (!STAD.group) {
      if (!mayBuild(P, d, alt)) {
        // a build in hand waits (a lift, a rooftop, a step back over the ring's edge); it is
        // given up, and its arrays with it, only for a flight or well outside the ring
        if (STAD.job && (P._aircraft || CBZ.aloft(40) || d > buildR() + 150)) { STAD.job.return(); STAD.job = null; }
      } else if (!(performance.now() - STAD.failedAt < 10000)) {
        if (!STAD.job) STAD.job = stadiumSteps();
        const busy = !inside && !CBZ.cardUp && CBZ.net && CBZ.net.active && CBZ.frameWorkMs > 24;
        const until = performance.now() + (busy ? 2 : inside ? STEP_MS * 2 : STEP_MS);
        try {
          let r = STAD.job.next();
          while (!r.done && performance.now() < until) r = STAD.job.next();
          if (r.done) { STAD.job = null; standStadium(r.value); }
        } catch (e) {
          // (a build that threw is over: the far form stays, and it is tried again in ten seconds, not every frame)
          console.error("[speedway build]", e);
          STAD.job = null; STAD.failedAt = performance.now();
        }
      }
    }
    // ---- which form is drawn ---------------------------------------------------------------
    let show = false;
    if (STAD.group) {
      const rs = CBZ.speedwayRaceState ? CBZ.speedwayRaceState() : null, racing = !!(rs && rs.active);
      const drop = CBZ.deviceClass === "phone" && d > DROP_R && !racing;
      const keep = d < showR() && !drop;
      if (STAD.warm) {
        if (!farOn || !keep) STAD.warm = null;
        else { let w; try { w = STAD.warm.next(); } catch (e) { w = { done: true }; } if (w.done) STAD.warm = null; }
      }
      const target = keep && !STAD.warm ? 1 : 0;
      if (!farOn) READY.value = target;
      else READY.value = Math.max(0, Math.min(1, READY.value + (target ? dt : -dt) / FADE_S));
      if (drop && READY.value <= 0) disposeStadium();
      else show = target === 1 || READY.value > 0;
    } else READY.value = 0;
    if (STAD.far) {
      const fv = farOn && READY.value < 1;
      if (STAD.far.group.visible !== fv) STAD.far.group.visible = fv;
      cover(fv && show);
    }
    STAD.shown = show;
    if (!STAD.group) return;
    if (STAD.group.visible !== show) STAD.group.visible = show;
    if (!show) return;
    if ((P._aircraft || CBZ.aloft(40)) && d > 350) return;
    const rs = CBZ.speedwayRaceState ? CBZ.speedwayRaceState() : null;
    STAD.venue.update(dt, { excite: rs ? rs.excite : 0.05, flag: rs ? rs.flag : "green", leaderNumber: rs ? rs.leader : 0, board:rs?.board, trigger:rs?.trigger, focusS:rs?.focusS, camera: CBZ.camera });
    if (STAD.track.update) STAD.track.update(dt, CBZ.camera);
  });

  /* what city/speedway_race.js needs of the place: the transforms, the built
     stadium (its lights, pylon and skid marks) and the root to hang cars on */
  CBZ.speedway = {
    VX, VZ, CX, CZ, toCity, toCore, yawToCity, QUALITY, SHOW_R, spec: VENUE_SPEC, tunnel: TU,
    stadium: STAD, noSpawnZone,
    ready: function () { return !!(STAD.group && STAD.built === STAD.root); },
    /* which form is on screen, for a probe: the far form and the building, the
       crossfade between them, the build and the warm-up in hand */
    form: function () {
      const F = STAD.far;
      return { far: !!(F && F.group.visible && F.group.parent), farInWorld: !!(F && F.group.parent), building: !!STAD.shown,
        ready: +READY.value.toFixed(2), stepping: !!STAD.job, warming: !!STAD.warm, cover: STAD.cover,
        farStats: F ? { draws: F.stats.draws, tris: F.stats.tris, towers: F.stats.towers } : null };
    },
    distance: function (x, z) { return Math.hypot(x - VX, z - VZ); },
    /* where a grid box is in the city: the racer's origin stands you beside yours */
    gridPose: function (slot) {
      if (!RC) return null;
      const sl = RC.GRID.slot(slot), f = RC.frame(sl.s);
      const side = sl.u > 0 ? 1 : -1, u = sl.u - side * 2.3;          // beside the car, toward the middle of the track
      const p = toCity(f.x + f.nx * u, f.z + f.nz * u);
      const c = toCity(f.x + f.nx * sl.u, f.z + f.nz * sl.u);
      return { x: p.x, z: p.z, y: RC.surfaceY(sl.s, u), heading: Math.atan2(c.x - p.x, c.z - p.z), look: Math.atan2(-f.tx, -f.tz) };       // (look: down the track)
    },
  };

  // ====================================================================== //
  //  ON FOOT IN THE BOWL: over the fence, the fans in the seats, the house  //
  //  answering trouble                                                      //
  // ====================================================================== //
  const TOUCH = QUALITY === "low";
  const dsS = (a, b) => (RC ? RC.ds(a, b) : 0);
  function playerOnFoot() {
    const P = CBZ.player;
    return !!(P && P.pos && !P.dead && !P.driving && !P._vehicle && !P._aircraft);
  }

  /* ---- THE CATCH FENCE IS CLIMBED (systems/climb.js, an `over` climb).
     A chain-link fence is a ladder everywhere along it, so the climb is
     laid where you stand: within reach of the fence, the three ways over it
     are (re)registered at your s — from the track (up the SAFER wall and
     the fence, over the top rail, down into the front row), and back from
     the front row or the walkway behind the fence (over, down onto the
     banking). They move with you and go when you walk away. */
  const FENCE = { L: [], s: null, t: 0 };
  function fenceDrop() {
    if (!CBZ.climb) return;
    for (const L of FENCE.L) if (!L.climber) CBZ.climb.remove(L);
    FENCE.L = FENCE.L.filter((L) => L.climber);
    if (!FENCE.L.length) FENCE.s = null;
  }
  function fenceLay(s) {
    const f = RC.frame(s), sec = {};
    KIT.standSection(RC, s, sec);
    const yTop = RC.surfaceY(s, D.WALL_U) + D.WALL_H + D.FENCE_H;
    const at = (u, o) => toCity(f.x + f.nx * u, f.z + f.nz * u, o || {});
    // a core direction is the opposite city direction (city = V - core)
    const toTrack = { x: f.nx, z: f.nz }, toStands = { x: -f.nx, z: -f.nz };
    const rowLand = at(STAND.U0 + 0.45), trackLand = at(D.WALL_U - 1.1);
    const tag = "bullring-fence";
    const add = (spec) => { const L = CBZ.climb.add(Object.assign({ tag, name: "catch fence", mode: "city" }, spec)); if (L) FENCE.L.push(L); };
    // from the track
    const a = at(D.WALL_U);
    add({ x: a.x, z: a.z, nx: toTrack.x, nz: toTrack.z, y0: RC.surfaceY(s, D.WALL_U - 0.42), y1: yTop,
      over: { x: rowLand.x, y: sec.y0, z: rowLand.z } });
    // from the front row, and from the walkway behind the fence
    const b = at(D.WALL_U + 0.5);
    const rowFoot = at(STAND.U0 + 0.4), walkFoot = at(D.WALL_U + D.WALL_T + 0.5);
    add({ x: b.x, z: b.z, nx: toStands.x, nz: toStands.z, y0: sec.y0, y1: yTop, bottom: { x: rowFoot.x, z: rowFoot.z },
      over: { x: trackLand.x, y: RC.surfaceY(s, D.WALL_U - 1.1), z: trackLand.z } });
    add({ x: b.x, z: b.z, nx: toStands.x, nz: toStands.z, y0: sec.wallTop, y1: yTop, bottom: { x: walkFoot.x, z: walkFoot.z },
      over: { x: trackLand.x, y: RC.surfaceY(s, D.WALL_U - 1.1), z: trackLand.z } });
    FENCE.s = s;
  }
  function fenceTick(dt) {
    if (!CBZ.climb || !STAND) return;
    FENCE.t -= dt;
    if (FENCE.t > 0) return;
    FENCE.t = 0.12;
    if (CBZ.climb.playerOn()) return;                 // never move a fence out from under a climber
    const P = CBZ.player;
    const n = playerOnFoot() && STAD.shown ? bowlAt(P.pos.x, P.pos.z) : null;
    const near = n && n.u > D.WALL_U - 2.2 && n.u < STAND.U0 + 2.2;
    if (!near) { if (FENCE.L.length) fenceDrop(); return; }
    if (FENCE.s != null && Math.abs(dsS(FENCE.s, n.s)) < 0.5) return;
    fenceDrop();
    fenceLay(n.s);
  }

  /* ---- THE FANS NEAR YOU ARE PEOPLE. Every seat is a row of the one crowd
     store, drawn on the GPU (race_venue.js). The ones within reach become
     full rigs (CBZ.cityPostNpc, dressed in that row's own colours, in that
     seat: npcLife holds a seated body on the cushion) and the row is hidden;
     walk away and an undisturbed fan sits back down into the crowd. A fan
     who is hit, scared or who sees trouble gets up and the shared brain has
     him (flee, fight, film: CBZ.cityScare). A fan who dies is the crowd's
     count (crowdstore noteDead). */
  const FANS = { list: [], bySeat: new Map(), grid: null, t: 0, seats: null, made: 0 };
  const FAN_R = TOUCH ? 11 : 15, FAN_MAX = TOUCH ? 7 : 14, FAN_KEEP = FAN_R + 9;
  const FAN_JOBS = ["electrician", "teacher", "mechanic", "nurse", "truck driver", "plumber", "office worker", "student", "retiree", "welder", "cook", "farmer"];
  function fanGrid(seats) {
    // a 6 m bucket grid over the seats, in CITY coordinates
    const G = new Map(), C = 6;
    for (let i = 0; i < seats.n; i++) {
      const x = VX - seats.x[i], z = VZ - seats.z[i];
      const k = Math.floor(x / C) + "," + Math.floor(z / C);
      let b = G.get(k); if (!b) G.set(k, (b = [])); b.push(i);
    }
    return { G, C };
  }
  function fanRelease(rec, back) {
    const ST = CBZ.crowds, ped = rec.ped;
    FANS.bySeat.delete(rec.i);
    reactFan(rec,false);
    if (ped && !ped.dead && CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(ped); } catch (e) {} }
    if (back && ST && rec.r >= 0 && ST.life(rec.r) === ST.ALIVE) {
      ST.S.hide[rec.r] = 0;
      const G = FANS.seats && FANS.seats.group(); if (G) G.markDirty();
    }
  }
  function fanMake(i) {
    const seats = FANS.seats, ST = CBZ.crowds, CG = CBZ.crowdGPU;
    const r = seats.row(i);
    if (r < 0 || !ST || ST.life(r) !== ST.ALIVE || ST.S.hide[r]) return false;
    const x = VX - seats.x[i], z = VZ - seats.z[i], y = seats.y[i], yaw = yawToCity(seats.yaw[i]);
    const look = seats.look[i];
    const lo = CG && look >= 0 && CG.rigOpts ? CG.rigOpts(look) : {};
    let ped = null;
    try {
      ped = CBZ.cityPostNpc(x, z, Object.assign({
        job: FAN_JOBS[(i * 7 + 3) % FAN_JOBS.length], kind: "civilian", archetype: "resident",
        aggr: 0.2 + ((i * 37) % 100) / 100 * 0.6, wealth: 0.3 + ((i * 13) % 40) / 100,
        face: yaw, armed: false, src: "speedway:fan",
        allowVisibleSpawn: true,          // a hand-off: the GPU fan in this seat is already on screen (mob.js makeRig)
      }, lo));
    } catch (e) { ped = null; }
    if (!ped) return false;
    if (ped.char && CG && look >= 0 && CG.dressRig) { try { CG.dressRig(ped.char, look); } catch (e) {} }
    if (CBZ.citySetAttending) CBZ.citySetAttending(ped, "the races", "The Bullring");
    ped._speedwayFan = true;
    const seated = !seats.stand[i];
    if (seated && CBZ.npcLife && CBZ.npcLife.attach) {
      // the seat's cushion is the row's root (+0.45 over the tread): the chair solve folds him into it
      CBZ.npcLife.attach(ped, STAD.root || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root), {
        x, y, z, yaw, pose: "sit", state: "sit", cushionH: 0.45, floorBelow: 0.45,
      });
    } else {
      ped.pos.y = y;
      ped.staffPost = { x, z, face: yaw };           // a standing fan holds his place on the row
      ped.state = "idle"; ped.speed = 0;
    }
    ST.S.hide[r] = 1;
    const G = seats.group(); if (G) G.markDirty();
    const rec = { i, r, ped, hp0: ped.hp, loose: false, seated };
    FANS.list.push(rec); FANS.bySeat.set(i, rec);
    FANS.made++;
    return true;
  }
  /* trouble reaches him: out of the seat, and the brain decides */
  function reactFan(rec,up) {
    // The closest fans have full NPC rigs. Keep the chair solve on
    // their lower body when their section raises its hands.
    const ch=rec.ped.char;
    if(!ch)return;
    const key=rec.seated ? "sitPose" : "pose";
    if(up && (!ch[key] || ch[key]===rec.signal)){
      ch._pubPh=FANS.seats.phase[rec.i]*Math.PI*2;
      ch[key]=rec.signal=ch._pubPh>4.4 ? "pubFist" : "pubCheer";
    } else if(!up && rec.signal){
      if(ch[key]===rec.signal)ch[key]=null;
      rec.signal=null;
    }
  }
  function fanRouse(rec, threat) {
    reactFan(rec,false);
    const ped = rec.ped;
    rec.loose = true;
    ped.staffPost = null;
    if (ped._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(ped, { state: "walk" }); } catch (e) {} }
    else if (ped._npcAttached && CBZ.npcLife && CBZ.npcLife.detach) { try { CBZ.npcLife.detach(ped, { state: "walk" }); } catch (e) {} }
    if (ped.dead || ped.ko > 0) return;
    if (ped.rage) { ped.state = "fight"; return; }
    if (CBZ.cityScare) { try { CBZ.cityScare(ped, threat || (CBZ.city && CBZ.city.playerActor), { bias: 0.1 }); } catch (e) {} }
  }
  function fansTick(dt) {
    FANS.t -= dt;
    if (FANS.t > 0) return;
    FANS.t = 0.25;
    const seats = STAD.venue && STAD.venue.seats;
    if (seats !== FANS.seats) {                         // a rebuilt bowl: the old fans go with it
      for (const rec of FANS.list) fanRelease(rec, false);
      FANS.list.length = 0; FANS.bySeat.clear();
      FANS.seats = seats || null; FANS.grid = seats ? fanGrid(seats) : null;
    }
    if (!seats || !CBZ.cityPostNpc || !CBZ.crowds) return;
    // on foot only: from a car at racing speed the front rows would be made
    // and given back every lap for nobody
    const P = CBZ.player, here = !!(P && P.pos && STAD.shown && g.mode === "city" && playerOnFoot());
    const px = here ? P.pos.x : 1e9, pz = here ? P.pos.z : 1e9, py = here ? P.pos.y : 0;
    const ST = CBZ.crowds, pa = CBZ.city && CBZ.city.playerActor;
    // the ones we have
    for (let k = FANS.list.length - 1; k >= 0; k--) {
      const rec = FANS.list[k], ped = rec.ped;
      const d = Math.hypot(ped.pos.x - px, ped.pos.z - pz);
      if (ped.dead) {
        // his body is the rig's; the count is the crowd's
        if (rec.r >= 0) { try { ST.noteDead(rec.r, "violence", {}); } catch (e) {} }
        FANS.bySeat.delete(rec.i); FANS.list.splice(k, 1);
        continue;
      }
      if (!rec.loose) {
        const hurt = ped.hp < rec.hp0 || ped.ko > 0 || !!ped.rage;
        const shaken = (ped.alarmed || 0) > 2.5 || (ped.fear || 0) > 3 || ped.state === "flee" || ped.state === "fight";
        if (hurt || shaken) fanRouse(rec, pa);
        else reactFan(rec,seats.cheering[rec.i]);
      }
      // a seated fan goes back to his crowd row (a swap, nothing vanishes); a
      // LOOSE one (roused, out of his seat) has no row to go back to: he is
      // let go only where nobody can see him (systems/leave.js). "Far" here
      // is also "you got into a car" (px = 1e9), which says nothing of eyes.
      const go = rec.loose ? (d > 70 && (!CBZ.leave || CBZ.leave.unseen(ped.pos))) : d > FAN_KEEP;
      if (go) { fanRelease(rec, !rec.loose); FANS.list.splice(k, 1); }
    }
    if (!here || CBZ.citySpawnDraining) return;
    // the nearest seats within reach, two new rigs a tick
    const live = FANS.list.reduce((n, r) => n + (r.loose ? 0 : 1), 0);
    if (live >= FAN_MAX) return;
    const { G, C } = FANS.grid, cx = Math.floor(px / C), cz = Math.floor(pz / C), R = Math.ceil(FAN_R / C);
    const cand = [];
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const bucket = G.get((cx + a) + "," + (cz + b)); if (!bucket) continue;
      for (const i of bucket) {
        if (FANS.bySeat.has(i) || seats.row(i)<0) continue;
        const dx = VX - seats.x[i] - px, dz = VZ - seats.z[i] - pz, dy = seats.y[i] - py;
        const d2 = dx * dx + dz * dz;
        if (d2 > FAN_R * FAN_R || Math.abs(dy) > 9) continue;
        cand.push([i, d2]);
      }
    }
    cand.sort((p, q) => p[1] - q[1]);
    let made = 0;
    for (let k = 0; k < cand.length && made < 2 && live + made < FAN_MAX; k++) if (fanMake(cand[k][0])) made++;
  }

  /* ---- THE HOUSE ANSWERS. Every crime the city hears of (CBZ.cityCrime, the
     one crime bus) that happens in the bowl is the Bullring's: the news has
     it by the venue's name, and the track's own security comes for whoever
     did it, out of the nearest stairs (the wanted level and the police are
     the crime bus's own, as anywhere). */
  const HOUSE = { guards: [], newsT: {}, sendT: 0 };
  const GUARD_MAX = TOUCH ? 3 : 5;
  function headlineFor(type, onTrack) {
    if (/murder|cop-kill/.test(type)) return onTrack ? ["Man killed on the track at the Bullring", "Police say the race was running"] : ["Spectator killed at the Bullring", "A fan died in the stands"];
    if (/vehicular|reckless/.test(type)) return ["Car hits a man on the Bullring track", "The caution came out"];
    if (/shots|brandish|armed/.test(type)) return ["Shots fired at the Bullring", "Fans ran for the exits"];
    if (/assault|gang/.test(type)) return onTrack ? ["Fight on the track at the Bullring", "The race was under caution"] : ["Fan attacks spectators at the Bullring", "Security moved in on the stands"];
    if (/bomb|explos|terror/.test(type)) return ["Blast at the Bullring", "The stands were packed"];
    return ["Trouble at the Bullring", ""];
  }
  function guardsLive() {
    HOUSE.guards = HOUSE.guards.filter((p) => p && !p.dead && p.group && p.group.parent);
    return HOUSE.guards.length;
  }
  /* a guard comes out of the stands' stairs 14-26 m along the bowl from the
     trouble, on the same tier, where you are not looking; if you see them all, nobody comes */
  function sendGuards(x, z, n) {
    const nn = bowlAt(x, z); if (!nn || !STAND) return 0;
    const s0 = nn.s, u = Math.max(STAND.U0 + 0.5, Math.min(nn.u, STAND.uTop - 0.5));
    const tier = u < STAND.uC0 ? 0 : 1;
    const uPost = tier ? STAND.uC0 + STAND.CROSS * 0.5 : STAND.U0 + 0.6 + ((u - STAND.U0) | 0) % 3;
    let made = 0;
    for (let k = 0; k < 6 && made < n; k++) {
      const s = s0 + (k % 2 ? 1 : -1) * (14 + (k >> 1) * 6);
      const f = RC.frame(s), uu = tier ? uPost : Math.min(u, STAND.uC0 - 0.5);
      const p = toCity(f.x + f.nx * uu, f.z + f.nz * uu);
      if (CBZ.leave && !CBZ.leave.unseen({ x: p.x, y: bowlSurfaceY(p.x, p.z), z: p.z }, { minDistance: 10 })) continue;
      let ped = null;
      try {
        ped = CBZ.cityPostNpc(p.x, p.z, { job: "security guard", kind: "security", archetype: "worker", armed: false, aggr: 0.75,
          outfit: 0x1b1d22, src: "speedway:security", face: yawToCity(f.yaw) });
      } catch (e) { ped = null; }
      if (!ped) continue;
      ped.pos.y = bowlSurfaceY(p.x, p.z);
      if (CBZ.citySetAttending) CBZ.citySetAttending(ped, "working the races", "The Bullring");
      const pa = CBZ.city && CBZ.city.playerActor;
      ped.rage = pa; ped.mem = pa; ped.state = "fight"; ped.alarmed = 8;
      ped._speedwaySecurity = true;
      HOUSE.guards.push(ped);
      made++;
    }
    return made;
  }
  function houseHears(sev, info) {
    if (!info || g.mode !== "city") return;
    const P = CBZ.player;
    if (info.x == null || info.z == null) {
      // a crime with no place is the player's, where he stands
      if (!P || !P.pos) return;
      info = Object.assign({}, info, { x: P.pos.x, z: P.pos.z });
    }
    const n = bowlAt(info.x, info.z);
    if (!n || n.u >= standOuter(n.s)) return;
    const type = String(info.type || "");
    if (/^(speed|red-light|trespass|lying-to-police|dealing)$/.test(type)) return;
    const onTrack = n.u <= D.WALL_U;
    // the news, once per kind of trouble per few minutes
    const [h, sub] = headlineFor(type, onTrack);
    const now = (CBZ.now || 0) / 1000;
    if (CBZ.news && CBZ.news.push && !(HOUSE.newsT[h] > now - 240)) {
      HOUSE.newsT[h] = now;
      try { CBZ.news.push(h, { sub, cat: "Local", key: "bullring:" + h, hold: 240, kind: (sev >= 40 ? "breaking" : "story") }); } catch (e) {}
    }
    // the house's own answer: security for whoever did it (the player only: an
    // NPC's crime is the brains' and the police's business)
    if (info.byPlayer === false || sev < 10 || !playerOnFoot()) return;
    if (HOUSE.sendT > now - 6) return;
    const room = GUARD_MAX - guardsLive();
    if (room <= 0) return;
    HOUSE.sendT = now;
    sendGuards(info.x, info.z, Math.min(room, sev >= 40 ? 3 : 2));
  }
  function wrapCrime() {
    const c = CBZ.cityCrime;
    if (typeof c !== "function") return false;
    if (c._speedway) return true;
    const w = function (sev, info) {
      const r = c.apply(this, arguments);
      try { houseHears(sev, info || {}); } catch (e) {}
      return r;
    };
    for (const k in c) w[k] = c[k];
    w._speedway = true;
    CBZ.cityCrime = w;
    return true;
  }
  /* guards who lost you (or it is over) go back to the stairs */
  function houseTick(dt) {
    if (!HOUSE.guards.length) return;
    const P = CBZ.player;
    for (let k = HOUSE.guards.length - 1; k >= 0; k--) {
      const p = HOUSE.guards[k];
      if (!p || p.dead || !p.group || !p.group.parent) { HOUSE.guards.splice(k, 1); continue; }
      const d = P && P.pos ? Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) : 1e9;
      // (gone only where nobody can see him go: 160 m off a man still shows, and a dead man's eye is still on the place)
      if ((d > 160 || (P && P.dead)) && (p._goT = (p._goT || 0) - dt) <= 0 && (p._goT = 0.3) && (!CBZ.leave || CBZ.leave.unseen(p.pos))) { if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); } catch (e) {} } HOUSE.guards.splice(k, 1); }
    }
  }

  CBZ.onUpdate(55.6, function (dt) {
    if (!g || g.mode !== "city" || !RC || !STAD.group) return;
    if (!CBZ.cityCrime || !CBZ.cityCrime._speedway) wrapCrime();
    try { fenceTick(dt); } catch (e) { if (!fenceTick._e) { fenceTick._e = 1; console.error("[speedway fence]", e); } }
    try { fansTick(dt); } catch (e) { if (!fansTick._e) { fansTick._e = 1; console.error("[speedway fans]", e); } }
    try { houseTick(dt); } catch (e) {}
  });
  CBZ.speedwayPeopleAudit = function () {
    return {
      fence: FENCE.L.length, fenceS: FENCE.s,
      fans: FANS.list.length, fansSeated: FANS.list.filter((r) => !r.loose).length, fansMade: FANS.made,
      guards: HOUSE.guards.length, crimeHooked: !!(CBZ.cityCrime && CBZ.cityCrime._speedway),
    };
  };
  CBZ.speedwayHouse = { hears: houseHears, sendGuards, headlineFor, fenceLay, fenceDrop };
})();
