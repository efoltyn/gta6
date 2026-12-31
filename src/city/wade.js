/* ============================================================
   city/wade.js: CBZ.wade, A LAND ANIMAL IN WATER.

   Out at sea the ground under everything answers 0, which is above the waves,
   so a horse ridden off a beach galloped away over the top of them. Here he
   walks in on the bed until it is deeper than his chest, and then he floats:
   back awash, neck out, legs going. Whoever moves an animal gives the floor he
   was going to stand it on and gets back the one it has.

     wade(a, x, z, floor) -> y     and a._wade = { d, k, y, sea } while he is wet
       d    depth of the water, m     k  0 on his feet .. 1 afloat
       y    where his feet are        sea  the surface

   Left out there by his rider he makes for where he last stood dry.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), LEFT = new Set();
  // how deep he sits in it when he floats: four fifths of his height at the shoulder
  function draft(a) { if (a._draft) return a._draft; const g = a.group, r = g && g.userData.beast; if (!r || !r.D) return .9; return (a._draft = r.D.withers * (r.mesh ? r.mesh.scale.x : 1) * (g.scale.x || 1) * .80); }
  function wade(a, x, z, floor) {
    const W = a._wade, now = CBZ.now || 0; if (!W && a._dryT > now) return floor;
    const sea = CBZ.citySeaHeightAt && CBZ.cityWaterAt && CBZ.cityWaterAt(x, z) ? CBZ.citySeaHeightAt(x, z) : null, d = sea == null || floor > sea + .9 ? 0 : (CBZ.cityWaterDepthAt ? CBZ.cityWaterDepthAt(x, z) : 0) || 0;      // (a floor well over the sea is a deck, a pier, a bridge)
    if (!(d > .04)) {
      a._dryX = x; a._dryZ = z; if (!W) { a._dryT = now + (a.ridden ? 60 : 260 + 200 * Math.random()); return floor; }
      W.y += (floor - W.y) * .22; if (Math.abs(floor - W.y) < .02) { a._wade = null; return floor; } W.d = 0; W.k = 0; return W.y;
    }
    const D = draft(a), w = W || (a._wade = { d: 0, k: 0, y: floor, sea: sea }), to = sea - Math.min(d, D); w.d = d; w.sea = sea; w.D = D; w.k = clamp((d / D - .86) / .16, 0, 1); w.y += (to - w.y) * .16;
    if (a.ridden) LEFT.add(a); return w.y;
  }
  // how fast the water lets him go: v is what he would do on land
  wade.speed = (a, v) => { const w = a._wade; if (!w || !(w.d > .25)) return v; const k = clamp((w.d - .25) / (w.D * .8), 0, 1); return Math.min(v, 7.5 + (2.3 - 7.5) * Math.sqrt(k)); };
  wade.foot = (a) => { const w = a._wade; return w ? (w.f || (w.f = () => w.y)) : null; };
  if (CBZ.onUpdate) CBZ.onUpdate(46.5, function (dt) {
    for (const a of LEFT) {
      const w = a._wade; if (!w || a.dead || !a.group || !a.group.parent) { LEFT.delete(a); continue; } if (a.ridden || a._dryX == null) continue;
      const p = a.group.position, dx = a._dryX - p.x, dz = a._dryZ - p.z, L = Math.hypot(dx, dz); const h = L < .6 && a._outH != null ? a._outH : (a._outH = Math.atan2(dz, dx));      // (past the spot he goes on the same way till he is out of it)
      const v = wade.speed(a, 3.5) * dt; a.heading = a.faceH = h; p.x += Math.cos(h) * v; p.z += Math.sin(h) * v; if (L < .6) { a._dryX += Math.cos(h) * v * 1.01; a._dryZ += Math.sin(h) * v * 1.01; } p.y = wade(a, p.x, p.z, 0); a.group.rotation.y = -h; if (a.home) { a.home.x = p.x; a.home.z = p.z; }
    }
  });
  CBZ.wade = wade;
})();
