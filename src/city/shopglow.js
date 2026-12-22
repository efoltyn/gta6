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

   Two in three are lit at night, by a hash of the door, and the ones that do
   their business after dark always are. Built once per world, a few seconds
   into its first dusk; the night ramp is one uniform.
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

  let world = null, set = null, wait = 0, last = -1, count = 0;
  function build(A) {
    const HW = CBZ.streetHW, NV = CBZ.cityNav, items = [], lit = [];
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
    }
    count = items.length;
    if (count) { set = HW.lightPools(items); if (set) { set.name = "shop-glow"; set.addTo(A.root); } }
    if (CBZ.nightSight) CBZ.nightSight.shopfronts(lit);
  }
  CBZ.onAlways(7.4, function (dt) {
    const g = CBZ.game, A = g && g.mode === "city" && CBZ.city && CBZ.city.arena;
    if (!A || !A.root) return;
    if (A !== world) { world = A; set = null; wait = 3; last = -1; count = 0; if (CBZ.nightSight) CBZ.nightSight.shopfronts(null); }
    const n = CBZ.nightAmount || 0;
    if (wait > 0) {
      if (n < 0.1 || g.state !== "playing") return;
      wait -= dt || 0;
      if (wait <= 0) { try { build(A); } catch (e) { console.error("[shopglow]", e); } }
      return;
    }
    if (!set || Math.abs(n - last) < 0.02) return;
    last = n;
    CBZ.streetHW.setPoolIntensity(set, Math.max(0, n - 0.1) / 0.9);
    CBZ.streetHW.cullSets([set], CBZ.camera && CBZ.camera.position);
  });
  CBZ.shopGlow = { count: function () { return count; } };
})();
