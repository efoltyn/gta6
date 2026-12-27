/* ============================================================
   city/shopglow.js — A LIT SHOP LIGHTS THE PAVEMENT IN FRONT OF IT.
   (Gang City, Frontier)

   Windows glowed after dark and lit nothing: a bar with its lights on stood
   over a pavement exactly as black as the one before the empty lot next door.
   Now every storefront that is lit throws a wash of its own light out of its
   door and window: a pool on the ground (the street's own additive pools,
   city/street_hardware.js lightPools: instanced, chunked, no light object,
   nothing recompiled) in the colour of what is inside, and an entry in the
   lamp list of systems/nightsight.js, so a man standing in it is seen.

   AND THE LAMPS OF LATE TOWNS. city/props.js lays a pool, a real-light slot and
   a far light for every town lamp standing when the city's props go down. A
   town raised after that (an expansion, a far settlement) got none of them:
   its lamp heads glowed white over a black road. Whatever has been added to
   city._townLampHeads since is served here, the same three ways.

   AND THE LAMPS OF THE STATE'S HOUSES (city/govcomplex.js CBZ.estateLamps):
   the standards on their drives, the lantern in the portico, those beside the
   door. The same three ways again, with a round pool.

   Two in three are lit at night, by a hash of the door, and the ones that do
   their business after dark always are. Built once per world, a few seconds
   into its first dusk; the night ramp is one uniform. A shop that has shut
   (city/shopnight.js) lights nothing: its pool goes out with its window.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onAlways) return;
  // what is inside, by the colour it throws. Anything else: a warm white.
  const TINT = {
    bar: 0xffa45c, club: 0xff5f9e, motel: 0xffb56a, food: 0xffc27a, casino: 0xffcf6a, stripclub: 0xff5f9e,
    pharmacy: 0xd8ffe8, hospital: 0xe4f2ff, jewelry: 0xfff6e4, electronics: 0xcfe4ff, bank: 0xf2f4ff, police: 0xdfe8ff, gas: 0xf4f6ff,
  };
  const LATE = { bar: 1, club: 1, motel: 1, food: 1, casino: 1, stripclub: 1, hospital: 1, police: 1, gas: 1 };
  const WARM = 0xffd6a0, GAIN = 0.34;
  const NEAR = CBZ.isMobileDevice ? 160 : 300;      // m: past that a nine-metre wash is a smear under a lit window
  const one = [];

  // which of them are lit now: the pool by its colour, the sensor's list and the glass (wetmirror.js) by who is in it
  let SHOPS = [], shopT = 0;
  function shut(l) { return !!(CBZ.household && CBZ.household.shopLit && CBZ.household.shopLit(l) === false); }
  function hours() {
    let turned = false;
    for (let i = 0; i < SHOPS.length; i++) { const q = SHOPS[i], off = shut(q.l); if (off === q.off) continue; q.off = off; turned = true; if (set) CBZ.streetHW.setPoolColor(set, i, q.c, off ? 0 : GAIN); }
    if (!turned) return;
    const on = SHOPS.filter(function (q) { return !q.off; }); fronts = on.map(function (q) { return q.front; });
    if (CBZ.nightSight) CBZ.nightSight.shopfronts(on.map(function (q) { return q.lit; }));
  }
  let cullT = 0, world = null, set = null, wait = 0, last = -1, count = 0, fronts = [];     // fronts: the lit glass itself (city/wetmirror.js)
  function build(A) {
    const HW = CBZ.streetHW, NV = CBZ.cityNav, items = [], lit = [];
    fronts = []; SHOPS = [];
    if (!HW || !HW.lightPools || !NV || !NV.doorFor) return;
    const seen = new Set(), lots = (A.shopLots || []).concat(A.annex && A.annex.shopLots || []);
    for (const l of lots) {
      if (!l || seen.has(l) || !l.building || l.building.park) continue;
      seen.add(l);
      const d = NV.doorFor(l);
      if (!d || d.nx == null) continue;
      const kind = (l.building.shop && l.building.shop.kind) || l.kind || "";
      const h = CBZ.hash01 ? CBZ.hash01(d.x, d.z, 7731) : 0;
      if (!LATE[kind] && h > 0.66) continue;
      // out of the door (its normal points in), a stride onto the pavement
      const x = d.x - d.nx * 1.9, z = d.z - d.nz * 1.9, ry = Math.atan2(-d.nx, -d.nz);
      const y = HW.seatY(A, x, z, ry, 9, 6.5), gy = A.groundHeightAt ? +A.groundHeightAt(x, z) || 0 : y;
      // a door that is not on the street's own level (a terrace, a deck) lights nothing we know of
      if (!(Math.abs(y - gy) < 1.2)) continue;
      items.push({ x: x, y: y, z: z, ry: ry, sx: 9, sz: 6.5, color: TINT[kind] || WARM, k: GAIN, nz: 0, h: 0 });
      lit.push({ x: x, y: y + 2.4, z: z, r: 7, v: 0.55 });
      fronts.push({ x: d.x, y: y + 1.55, z: d.z, c: TINT[kind] || WARM });
      SHOPS.push({ l: l, off: false, c: TINT[kind] || WARM, front: fronts[fronts.length - 1], lit: lit[lit.length - 1] });
    }
    count = items.length;
    if (count) { set = HW.lightPools(items); if (set) { set.name = "shop-glow"; set.maxDist = NEAR; one[0] = set; set.addTo(A.root); } }
    if (CBZ.nightSight) CBZ.nightSight.shopfronts(lit);
  }
  const late = [];                    // the pool sets of the towns that came later
  let served = -1, lateT = 0, lateOn = -1, estates = 0;
  function estateLamps(A) {
    const E = CBZ.estateLamps || [], HW = CBZ.streetHW, LL = CBZ.lodLights;
    if (E.length <= estates || !HW || !HW.lightPools) return;
    const P = HW.LAMP, items = [], far = [], wall = [], from = estates;
    for (let i = from; i < E.length; i++) {
      const t = E[i]; let y = HW.seatY(A, t.x, t.z, 0, t.wide, t.wide);
      // (a portico has a floor of its own over the ground: the pool lies on that)
      if (CBZ.floorAt) { const f = +CBZ.floorAt(t.x, t.z) || 0; if (f + 0.02 > y && f < t.y - 1.5) y = f + 0.02; }
      items.push({ x: t.x, y: y, z: t.z, ry: 0, sx: t.wide, sz: t.wide, color: P ? P.hex : WARM, k: P ? P.k : GAIN, nz: 0, h: Math.max(2.2, t.y - y) });
      (t.wide < 10 ? wall : far).push({ x: t.x, y: t.y, z: t.z, c: 0xffd29a, s: t.wide < 10 ? 0.5 : 0.9, g: t.wide < 10 ? 5 : 8, f: 60 });
      if (A._lightCandidates) A._lightCandidates.push({ x: t.x, y: t.y, z: t.z, kind: "lamp", ref: t });
    }
    estates = E.length; lateOn = -1;
    const p = HW.lightPools(items);
    if (p) { p.name = "estate-lamp-pools"; p.addTo(A.root); late.push(p); }
    // (a lantern beside a door is no street lamp: nightsight.js counts what is called "town-lamps", sixteen metres of it)
    if (LL && far.length) LL.lights("town-lamps-estate:" + from, far);
    if (LL && wall.length) LL.lights("estate-lanterns:" + from, wall);
  }
  function lateLamps(A) {
    const heads = A._townLampHeads || [], HW = CBZ.streetHW, LL = CBZ.lodLights;
    if (served < 0) served = LL && LL.count ? LL.count("town-lamps") : heads.length;
    if (heads.length <= served || !HW || !HW.LAMP) return;
    const P = HW.LAMP, items = [], far = [], from = served;
    for (let i = from; i < heads.length; i++) {
      const t = heads[i], k = Math.max(0.5, Math.min(1, (t.h - (A.groundHeightAt ? +A.groundHeightAt(t.x, t.z) || 0 : 0)) / 8.4));
      const al = P.along * k, ac = P.across * k, sh = P.shift * k, x = t.x + Math.sin(t.ang) * sh, z = t.z + Math.cos(t.ang) * sh;
      const y = HW.seatY(A, x, z, t.ang, al, ac);
      items.push({ x: x, y: y, z: z, ry: t.ang, sx: al, sz: ac, color: P.hex, k: P.k, nz: -sh, h: Math.max(3, t.y - y) });
      far.push({ x: t.x, y: t.y - 0.1, z: t.z, c: 0xffd29a, s: 1.3, g: 10, f: 60 });
      if (A._lightCandidates) A._lightCandidates.push({ x: t.x, y: t.y, z: t.z, kind: "lamp", ref: t });
    }
    served = heads.length; lateOn = -1;
    const p = HW.lightPools(items);
    if (p) { p.name = "town-lamp-pools"; p.addTo(A.root); late.push(p); }
    if (LL) LL.lights("town-lamps-late:" + from, far);
  }

  CBZ.onAlways(7.4, function (dt) {
    const g = CBZ.game, A = g && g.mode === "city" && CBZ.city && CBZ.city.arena;
    if (!A || !A.root) return;
    if (A !== world) { world = A; set = null; wait = 3; last = -1; count = 0; late.length = 0; fronts = []; SHOPS = []; served = -1; estates = 0; if (CBZ.nightSight) CBZ.nightSight.shopfronts(null); }
    const n = CBZ.litAmount || 0;
    if (wait > 0) {
      if (n < 0.1 || g.state !== "playing") return;
      wait -= dt || 0;
      if (wait <= 0) { try { build(A); } catch (e) { console.error("[shopglow]", e); } }
      return;
    }
    if ((lateT -= dt || 0) <= 0) { lateT = 2; try { lateLamps(A); estateLamps(A); } catch (e) { console.error("[shopglow] town lamps", e); } }
    if ((shopT -= dt || 0) <= 0) { shopT = 1.1; hours(); }
    let again = (cullT -= dt || 0) <= 0;
    if (late.length && Math.abs(n - lateOn) >= 0.02) {
      lateOn = n; again = true;
      for (let i = 0; i < late.length; i++) CBZ.streetHW.setPoolIntensity(late[i], n * 0.9);
    }
    if (set && Math.abs(n - last) >= 0.02) { last = n; again = true; CBZ.streetHW.setPoolIntensity(set, Math.max(0, n - 0.1) / 0.9); }
    // which cells are near enough to draw, as you move. (It was asked only when
    // the hour changed: every lit front of the town within sight stayed a draw
    // all night, and one you walked up to since dusk could be missing.)
    if (again && n > 0) { cullT = 0.5; const cam = CBZ.camera && CBZ.camera.position; if (late.length) CBZ.streetHW.cullSets(late, cam); if (set) CBZ.streetHW.cullSets(one, cam); }
  });
  CBZ.shopGlow = { count: function () { return count; }, fronts: function () { return fronts; }, late: function () { return { towns: late.length, lamps: late.reduce(function (n, p) { return n + p.count; }, 0) }; } };
})();
