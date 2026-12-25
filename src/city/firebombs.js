/* city/firebombs.js — TWO BOMBS THAT ARE NOT ONE BANG: a cluster of small ones, and fire.

   Rows of the one ordnance table (systems/impactbus.js), each with a picture of its own:

     CBZ.detonate(x, y, z, "cluster", {dirx, dirz, byPlayer})   the case has opened above: a carpet of little charges along the way
         the plane flew, seventy metres by twenty-six, from the near end to the far one in under two seconds, each a
         hand grenade's crack and grey dust. (202 of them on a field of 200 by 400 in truth; the ones that matter are drawn)
     CBZ.detonate(x, y, z, "napalm", {dirx, dirz, byPlayer})    no blast at all: a wall of fire that rolls out along that way,
         sixty metres by fourteen in a second and a half, black smoke over it; the ground burns on (city/fuel_hazards.js's
         burning fuel, which burns whoever is in it)

   The B-2 carries both (city/strategic.js). All of it goes by a queue, a few pieces a frame. */
(function () {
  "use strict";
  const CBZ = window.CBZ, I = CBZ && CBZ.impact;
  if (!I || !I.define || !I.fx || CBZ.fireBombs) return;
  const PHONE = CBZ.deviceClass === "phone", Q = [];      // {t, fn} still to come
  let clock = 0, seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function floor(x, z) { const y = CBZ.floorAt ? +CBZ.floorAt(x, z) : 0; return isFinite(y) ? y : 0; }
  function later(t, fn) { Q.push({ t: clock + t, fn: fn }); }
  // which way it came: the plane's, or any
  function way(o) { const x = +o.dirx || 0, z = +o.dirz || 0, l = Math.hypot(x, z); return l > 1e-3 ? { x: x / l, z: z / l } : { x: 0, z: 1 }; }

  I.define("cluster", { power: 0.5, radius: 5, struct: 0, charge: 0, fire: 0.05, fx: "cluster", shake: 0.5 });
  I.define("napalm", { power: 0.8, radius: 10, struct: 0, charge: 0, fire: 0.9, fx: "napalm", shake: 0.35 });

  I.fx("cluster", function (x, y, z, row, o) {
    const d = way(o), n = PHONE ? 18 : 34;
    for (let k = 0; k < n; k++) {
      // (from the near end to the far one, never in step)
      const a = (k + rnd()) / n, u = (a - 0.5) * 70, v = (rnd() + rnd() - 1) * 13, px = x + d.x * u + d.z * v, pz = z + d.z * u - d.x * v;
      later(a * 1.6 + rnd() * 0.25, function () { if (CBZ.cityExplosion) CBZ.cityExplosion(px, pz, { power: 0.5, radius: 6, y: floor(px, pz) + 0.2, byPlayer: !!o.byPlayer, noDamage: !!o.noDamage, kind: "grenade", ordnance: "cluster", _impact: true }); });
    }
  });

  I.fx("napalm", function (x, y, z, row, o) {
    const d = way(o), F = CBZ.fuelHazards, V = CBZ.volfx, n = PHONE ? 9 : 14;
    for (let k = 0; k < n; k++) {
      const a = k / (n - 1), u = (a - 0.35) * 60, t = a * 1.35;
      const at = function (w) { const v = (rnd() - 0.5) * w; return [x + d.x * u + d.z * v, z + d.z * u - d.x * v]; };
      later(t, function () {
        const p = at(6), gy = floor(p[0], p[1]), r = 4.2 + rnd() * 1.8;
        // (every third piece is fuel that lies there and burns on: each costs a hundred flames a second)
        if (F && F.spawnOilPuddle && k % (PHONE ? 4 : 3) === 1) F.spawnOilPuddle(p[0], p[1], { radius: r, startR: r * 0.75, ignite: true, byPlayer: !!o.byPlayer });
        // (the wall itself: flame three times a man's height, thrown on the way it flew, and what goes up black from it)
        if (V && V.fire && (!PHONE || k % 2 === 0)) { const s = k % 2 ? 2.6 : 3.5; V.fire(p[0], gy, p[1], { size: s, dur: 9 + rnd() * 5 }); }
        for (let j = 0; j < (PHONE ? 1 : 2); j++) if (CBZ.cityCrashSmoke) { const q = at(13); CBZ.cityCrashSmoke(q[0], gy + 1 + j * 2.5, q[1], { count: 2, scale: 2.2, shade: 0.05, flame: true }); }
        if (!o.noDamage && CBZ.crowds && CBZ.crowds.crush) CBZ.crowds.crush(p[0], p[1], 6.2, { cause: "fire", byPlayer: !!o.byPlayer, pk: 0.5 });
        if (CBZ.sfxAt && k % 3 === 0) { try { CBZ.sfxAt("fire", p[0], p[1], { volume: 1 }); } catch (e) {} }
      });
      // black smoke stands over it for a while
      for (let j = 1; j <= (PHONE ? 3 : 6); j++) later(t + j * 1.7 + rnd(), function () { const p = at(10); if (CBZ.cityCrashSmoke) CBZ.cityCrashSmoke(p[0], floor(p[0], p[1]) + 3, p[1], { count: 1, scale: 2.2, shade: 0.05, column: true }); });
    }
  });

  if (CBZ.onUpdate) CBZ.onUpdate(39.1, function (dt) {
    clock += Math.min(0.1, dt || 0); if (!Q.length) return; let n = 0;
    for (let i = 0; i < Q.length && n < 3; i++) if (Q[i].t <= clock) { const q = Q.splice(i--, 1)[0]; n++; try { q.fn(); } catch (e) { console.error("[firebombs]", e); } }
  });
  if (CBZ.onReset) CBZ.onReset(function () { Q.length = 0; });
  CBZ.fireBombs = { pending: function () { return Q.length; } };
})();
