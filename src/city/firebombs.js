/* city/firebombs.js — TWO BOMBS THAT ARE NOT ONE BANG: a cluster of small ones, and fire.

   Rows of the one ordnance table (systems/impactbus.js), each with a picture of its own:

     CBZ.detonate(x, y, z, "cluster", {dirx, dirz, byPlayer})   the case has opened above: a carpet of little charges along the way
         the plane flew, seventy metres by twenty-six, from the near end to the far one in under two seconds, each a
         hand grenade's crack and grey dust. (202 of them on a field of 200 by 400 in truth; the ones that matter are drawn)
     CBZ.detonate(x, y, z, "napalm", {dirx, dirz, byPlayer})    no blast at all: a wall of fire that rolls out along that way,
         sixty metres by fourteen in a second and a half; the ground burns on in patches (city/fuel_hazards.js's burning
         fuel, which burns whoever is in it), each under its own black column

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

  /* THE FIRE. In the first second and a half the fuel burns in the air as it is thrown: balls of flame that run into one
     another along the way it flew, a curtain of it between them low over the ground. Then what is left lies in patches, each
     burning by itself, each with its own black column (city/airfire.js column: the one volume every big fire here has), for
     half a minute. Who was in it is dead or on the ground; a few come out of it alight, run, and go down. */
  const COLS = []; let colN = 0;      // {key, x, y, z, w, t, end}
  I.fx("napalm", function (x, y, z, row, o) {
    const d = way(o), F = CBZ.fuelHazards, V = CBZ.volfx, A = CBZ.airFire, GP = CBZ.gpuParticles, LEN = 60, fast = 1.25;
    const at = function (u, w) { const v = (rnd() - 0.5) * w; return [x + d.x * u + d.z * v, z + d.z * u - d.x * v]; };
    if (CBZ.cityWince) CBZ.cityWince(x, z, 9, 130, 4);
    if (CBZ.cityEvent) for (const k of [0, 1]) later(k * 0.75, function () { const p = at((k ? 0.5 : 0) * LEN, 0); CBZ.cityEvent("explosion", { x: p[0], z: p[1], panic: 16, byPlayer: !!o.byPlayer, cause: "fire" }); });
    const mpAct = !!(CBZ.net && CBZ.net.active);
    const balls = (PHONE || mpAct) ? 3 : 6;
    for (let k = 0; k < balls; k++) {
      const a = (k + 0.5) / balls;
      later(a * fast, function () { const p = at((a - 0.35) * LEN, 5), gy = floor(p[0], p[1]), R = ((PHONE || mpAct) ? 10 : 8) * (0.85 + 0.3 * rnd()); if (A && A.ball) A.ball(p[0], gy + 1.6, p[1], R, { floorY: gy, life: 6 + 2 * rnd(), vel: { x: d.x * 11, y: 0, z: d.z * 11 }, velDrag: 1.6 }); });
    }
    const n = PHONE ? 8 : 15;
    for (let k = 0; k < n; k++) {
      const a = k / (n - 1), u = (a - 0.35) * LEN, t = a * fast;
      for (let j = 0; j < (PHONE ? 2 : 4); j++) later(t + j * 0.28, function () {
        if (!GP || !GP.emit) return; const p = at(u + j * 1.5, 9);
        GP.emit("fire", { x: p[0], y: floor(p[0], p[1]) + 1.1, z: p[1], n: PHONE ? 5 : 9, r: 2.6, rUp: 0.45, vx: d.x * (7 - j * 1.6), vy: 2.4, vz: d.z * (7 - j * 1.6), vr: 2.2, buoy: 5, life: 0.95, lifeR: 0.35, size: 2.1, grow: 3.4, temp: 0.95 - j * 0.09, op: 0.85 });
      });
      later(t, function () {
        const p = at(u, 6);
        if (!o.noDamage && CBZ.crowds && CBZ.crowds.crush) CBZ.crowds.crush(p[0], p[1], 6.2, { cause: "fire", byPlayer: !!o.byPlayer, pk: 0.5 });
        if (!o.noDamage && k % 3 === 1) alight(p[0], p[1], PHONE ? 1 : 2);
        if (CBZ.sfxAt && k % 3 === 0) { try { CBZ.sfxAt("fire", p[0], p[1], { volume: 1 }); } catch (e) {} }
      });
    }
    // what lies there and burns on
    const m = PHONE ? 3 : 5;
    for (let k = 0; k < m; k++) {
      const a = (k + 0.2 + 0.6 * rnd()) / m, u = (a - 0.35) * LEN, r = 3.4 + rnd() * 2.2;
      later(a * fast + 0.35, function () {
        const p = at(u, 8), gy = floor(p[0], p[1]);
        if (F && F.spawnOilPuddle) F.spawnOilPuddle(p[0], p[1], { radius: r, startR: r * 0.8, ignite: true, byPlayer: !!o.byPlayer });
        if (V && V.fire && (!PHONE || k === 1)) V.fire(p[0], gy, p[1], { size: 1.5 + rnd() * 0.9, dur: 16 + rnd() * 8 });
        if (A && A.column) { if (COLS.length > 9) { const c = COLS.shift(); A.column(c.key, 0, 0, 0, 0); } COLS.push({ key: "firebomb" + (colN = (colN + 1) % 40), x: p[0], y: gy + 2.2, z: p[1], w: 0.16 + 0.05 * r * (0.7 + 0.5 * rnd()), t: 0, end: 24 + rnd() * 9 }); }
      });
    }
  });
  function columns(dt) {
    const A = CBZ.airFire;
    for (let i = COLS.length - 1; i >= 0; i--) {
      const c = COLS[i]; c.t += dt; const k = Math.min(1, c.t / 2.2) * Math.max(0, Math.min(1, (c.end - c.t) / 7));
      if (c.t >= c.end) { if (A) A.column(c.key, 0, 0, 0, 0); COLS.splice(i, 1); } else if (A) A.column(c.key, c.x, c.y, c.z, Math.max(0.02, c.w * k));
    }
  }
  // the ones who come out of it burning: rows of the store, seen from where the street is (nobody near the lens, no detail)
  const LIT = [];
  function alight(x, z, n) {
    const ST = CBZ.crowds, C = CBZ.camera && CBZ.camera.position; if (!ST || !ST.S || !ST.flee || LIT.length >= 10) return; const S = ST.S;
    for (let i = 0, hi = ST.hi(); i < hi && n > 0; i++) {
      if (S.life[i] !== ST.ALIVE || S.hide[i] || S.prot && S.prot[i]) continue; const wx = S.wx[i], wz = S.wz[i], q = Math.hypot(wx - x, wz - z); if (q < 6 || q > 9.5 || rnd() > 0.2) continue;
      if (C && Math.hypot(wx - C.x, wz - C.z) < 14) continue;
      ST.flee(i, x, z, 12); LIT.push({ i: i, t: 0, end: 2.4 + 2.6 * rnd(), e: 0 }); n--;
    }
  }
  function burning(dt) {
    const ST = CBZ.crowds, GP = CBZ.gpuParticles; if (!ST) { LIT.length = 0; return; } const S = ST.S;
    for (let k = LIT.length - 1; k >= 0; k--) {
      const L = LIT[k], i = L.i; L.t += dt; L.e -= dt; const down = L.t > L.end;
      if (S.life[i] === 0 || L.t > L.end + 5) { LIT.splice(k, 1); continue; }
      if (down && !L.fell) { L.fell = true; if (S.life[i] === ST.ALIVE && ST.hurt) ST.hurt(i, "fire", {}); }
      if (L.e <= 0 && GP && GP.emit) { L.e = PHONE ? 0.16 : 0.08; const f = L.fell ? Math.max(0.2, 1 - (L.t - L.end) / 5) : 1; GP.emit("fire", { x: S.wx[i], y: (S.wy[i] || 0) + (L.fell ? 0.25 : 0.95), z: S.wz[i], n: 2, r: 0.28, rUp: L.fell ? 0.3 : 1.7, vx: (S.vx[i] || 0) * 0.5, vy: 0.9, vz: (S.vz[i] || 0) * 0.5, vr: 0.3, life: 0.4, size: 0.42 * f, grow: 0.3, temp: 0.8, op: 0.8 }); }
    }
  }

  let _lastFbMs = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(39.1, function (dt) {
    const wdt = (CBZ.wallDt != null ? CBZ.wallDt : (dt || 0));
    const nowMs = typeof performance !== "undefined" ? performance.now() : 0;
    const raw = (_lastFbMs && nowMs) ? (nowMs - _lastFbMs) * 0.001 : wdt;
    _lastFbMs = nowMs;
    const h = raw > 1.0 ? Math.min(0.5, wdt) : Math.min(0.5, Math.max(0, raw));
    clock += h; if (COLS.length) columns(h); if (LIT.length) burning(h); if (!Q.length) return; let n = 0;
    const cap = (CBZ.net && CBZ.net.active) ? 3 : 8;
    for (let i = 0; i < Q.length && n < cap; i++) if (Q[i].t <= clock) { const q = Q.splice(i--, 1)[0]; n++; try { q.fn(); } catch (e) { console.error("[firebombs]", e); } }
  });
  if (CBZ.onReset) CBZ.onReset(function () { Q.length = 0; LIT.length = 0; _lastFbMs = 0; for (const c of COLS) if (CBZ.airFire) CBZ.airFire.column(c.key, 0, 0, 0, 0); COLS.length = 0; });
  CBZ.fireBombs = { pending: function () { return Q.length; } };
})();
