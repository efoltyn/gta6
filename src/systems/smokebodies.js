/* ============================================================
   systems/smokebodies.js — WHAT SMOKE THERE IS (CBZ.smokeBodies).

   systems/smokeair.js draws smoke as part of the air; this file knows where it
   comes from and what it does then: how it grows, drifts, sinks, thins, and what it
   does to whoever stands in it. Everything that makes smoke says so in one call and
   forgets about it:

     blast(o)     the dust and smoke a detonation leaves: { x, y, z, R0, gy, dust,
                  soot, style, room } (systems/volfx.js; room: the box it is shut in)
     fall(o)      the wall of dust of a house that comes down: { x, y, z, R, power,
                  color } (city/collapse.js, every landing)
     gas(o)       a canister of tear gas: { x, z, r, ttl } (city/mob.js) -> handle
     bank(o)      a smoke grenade: { x, y, z, color, ttl; R, H, k: how wide, high,
                  thick } (city/throwns.js; the dye in a bag of money, city/stickup.js) -> handle
     ash(fall, dark, wx, wz)   the ash falling where the eye is (systems/disasters.js)
     clearAll()

   Looked up by itself, near the eye only: burning storeys (city/roomfire.js), open
   fires (systems/volfx.js fire), a wildfire's front (systems/wildfire.js), and the
   lamps that burn in it (every real light of the scene, headlamps, burning rooms).

   Numbers: extinction in 1/m. One sees about 3 / K metres (film/refs/smoke.md).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, A = CBZ && CBZ.smokeAir;
  if (!A || CBZ.smokeBodies) return;
  const PHONE = CBZ.deviceClass === "phone";
  let seed = 7013; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, sm = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const floorAt = (x, z, y) => CBZ.floorAt ? CBZ.floorAt(x, z, y) || 0 : 0;
  const W = { x: 1, z: 0, s: 2 };                              // which way the wind goes, metres a second near the ground
  function wind() { if (!CBZ.weatherWind) return; try { const w = CBZ.weatherWind(); if (w && isFinite(w.x + w.z)) { const l = Math.hypot(w.x, w.z) || 1; W.x = w.x / l; W.z = w.z / l; W.s = clamp((isFinite(+w.speed) ? +w.speed : 3) * 0.35, 0.3, 6); } } catch (e) {} }
  const eye = () => (CBZ.camera && CBZ.camera.position) || { x: 0, y: 0, z: 0 };

  // ------------------------------------------------------------------ a body that lives and dies
  const LIVE = [], MAX = PHONE ? 10 : 18;
  // the light in the open: the sky, all of it for a small thing, less at the foot of a street
  function open(r, k) { r.ar = A.sky.r * k; r.ag = A.sky.g * k; r.ab = A.sky.b * k; r.sun = 1; }
  function live(kind, step, o) {
    const r = Object.assign(A.blank(), o), b = { kind: kind, r: r, t: 0, step: step, done: false };
    r.ox = rnd() * 40; r.oy = rnd() * 40; r.oz = rnd() * 40; r.k = 0;
    if (LIVE.length >= MAX) { let w = null; for (const q of LIVE) if (!w || q.r.k * q.r.hx < w.r.k * w.r.hx) w = q; end(w); }
    LIVE.push(b); A.put(r); return b;
  }
  function end(b) { b.done = true; A.drop(b.r); const i = LIVE.indexOf(b); if (i >= 0) LIVE.splice(i, 1); }
  // the noise goes with the wind and rolls upward (the shader reads w - o: what is added here moves the pattern along)
  function drift(r, dt, v, up) { r.ox += W.x * v * dt; r.oz += W.z * v * dt; r.oy += up * dt; }

  // ------------------------------------------------------------------ a detonation's dust and smoke
  /* WHAT IS IN IT. While it is thick, whoever stands in it has more than a colour before his eyes: flakes and grains that go
     past with the push of it, and bits that come down out of it, hail on the road. */
  function grit(q, r, t, dt) {
    const GP = CBZ.gpuParticles, e = eye(), k = A.thick(e.x, e.y, e.z); if (!GP || k < 0.12) return; q.gr = (q.gr || 0) + dt * (PHONE ? 14 : 42) * Math.min(1, k * 1.6) * (t < 9 ? 1 : 0.35); const dx = e.x - q.x, dz = e.z - q.z, l = Math.hypot(dx, dz) || 1, v = 9 * Math.exp(-t / 2.4) + 0.5;
    for (; q.gr > 1; q.gr--) {
      const a = rnd() * 6.283, d = 0.7 + rnd() * 3.2, x = e.x + Math.sin(a) * d - dx / l * v * 0.2, z = e.z + Math.cos(a) * d - dz / l * v * 0.2;
      GP.emit("ash", { x: x, y: e.y - 0.7 + rnd() * 1.7, z: z, n: 1, r: 0.05, vx: dx / l * v + W.x * W.s * 0.5, vy: -0.25 - rnd() * 0.4, vz: dz / l * v + W.z * W.s * 0.5, vr: 0.5, life: 1.8, size: 0.006 + 0.012 * rnd(), grow: 0.012, op: 0.9 });
    }
    if (t < 7 && CBZ.debris && CBZ.debris.chips && (q.hail = (q.hail || 0) + dt) > (PHONE ? 0.7 : 0.28)) { q.hail = 0; const a = rnd() * 6.283, d = 1.5 + rnd() * 5; try { CBZ.debris.chips(e.x + Math.sin(a) * d, e.y + 3.5 + rnd() * 2, e.z + Math.cos(a) * d, { kind: "concrete", count: 3, power: 0.25, size: 0.05, dust: false }); } catch (x) {} }
  }
  function dustStep(b, dt) {
    const r = b.r, q = b.q, t = b.t, go = 1 - Math.exp(-t / q.tau), old = sm(0, q.T2, t);
    r.hx = r.hz = q.R * (0.18 + 0.82 * go) * (1 + 0.55 * old); r.hy = q.H * (0.45 + 0.55 * go) * (1 + 0.5 * old);
    q.x += W.x * W.s * 0.55 * dt * sm(0, q.tau * 6, t); q.z += W.z * W.s * 0.55 * dt * sm(0, q.tau * 6, t);
    r.x = q.x; r.z = q.z; r.y = q.gy + r.hy * (0.12 + 0.25 * old);
    r.k = q.k * sm(0, q.tau * 0.5, t) * ((1 - q.rest) * Math.exp(-t / q.T1) + q.rest * Math.exp(-t / q.T2)) * (1 - sm(q.T2 * 2.2, q.T2 * 3, t));
    r.edge = (q.R > 14 ? 0.5 : 0.34) + 0.6 * sm(0, q.T1 * 1.4, t); r.rag = 1.25 - 0.35 * old; r.leak = 0.12 + 0.3 * old;
    // fast at first (the front rolls), then with the wind
    drift(r, dt, W.s * 0.5, 0.35 + 1.6 * q.R * 0.12 * Math.exp(-t / q.tau)); open(r, 1.05); r.sun = 0.5; grit(q, r, t, dt);
    if (t > q.T2 * 3) end(b);
  }
  // the smoke of the charge itself: a dark hard ball in the first instant, that rolls up out of the dust, pales and goes with the wind
  function ballStep(b, dt) {
    const r = b.r, q = b.q, t = b.t, go = 1 - Math.exp(-t / 0.09), w = Math.sqrt(Math.max(0, t));
    q.x += (W.x * W.s * 0.6 * sm(0.3, 3, t) + q.nx * 5 * Math.exp(-t * 5)) * dt; q.z += (W.z * W.s * 0.6 * sm(0.3, 3, t) + q.nz * 5 * Math.exp(-t * 5)) * dt; q.y += q.up * Math.exp(-t / 1.6) * dt;
    r.hx = r.hz = q.R * (0.35 + 0.65 * go) * (1 + 0.42 * w); r.hy = r.hx * (0.92 - 0.12 * sm(0, 4, t)); r.x = q.x; r.y = q.y; r.z = q.z;
    r.k = q.k * sm(0, 0.03, t) / Math.pow(1 + 0.42 * w, 2.4) * (1 - sm(q.T * 0.35, q.T, t)); r.edge = 0.28 + 0.8 * sm(0.5, q.T * 0.8, t); r.rag = 1.35;
    drift(r, dt, W.s * 0.5, 0.5 + 3.5 * Math.exp(-t * 2)); open(r, 1); const p = sm(0, q.T * 0.7, t) * 0.5; r.r = q.c[0] + (q.d[0] - q.c[0]) * p; r.g = q.c[1] + (q.d[1] - q.c[1]) * p; r.b = q.c[2] + (q.d[2] - q.c[2]) * p; r.sun = 0.7;
    if (t > q.T) end(b);
  }
  function merge(x, z, R, kind) { for (const b of LIVE) if (b.kind === kind && b.t < b.q.T1 * 3 && Math.hypot(b.q.x - x, b.q.z - z) < (b.q.R + R) * 0.45) return b; return null; }
  function blast(o) {
    const R0 = o.R0, D = o.dust || [0.42, 0.4, 0.37], S = o.soot || [0.08, 0.07, 0.07], big = R0 > 4;
    if (/airburst|volcano/.test(o.style || "")) return null;
    if (o.room) return fillRoom(o);
    const fuel = /fuel|car|aircraft/.test(o.style || ""), R = R0 * (big ? 3.9 : 4.4), H = R0 * (big ? 1.25 : 1.5), k = fuel ? 0.25 : big ? 0.95 : 1.05;
    if (!fuel && !big) { const c4 = o.style === "c4", n = o.nrm, b = live("ball", ballStep, { grain: clamp(3.4 / R0, 0.9, 2.6) }); b.q = { x: o.x, y: o.y + R0 * 0.35, z: o.z, nx: n ? n.x : 0, nz: n ? n.z : 0, R: R0 * (c4 ? 1.55 : 1.25), k: c4 ? 2.6 : 3.4, up: R0 * (c4 ? 0.7 : 0.95), sun: 0.7, T: 7 + 3 * R0, c: c4 ? [0.40, 0.39, 0.375] : [S[0] + 0.09, S[1] + 0.085, S[2] + 0.078], d: D }; }
    if (o.high > R0 * 3) return true;                            // (up on a wall: there is no ground for the dust to roll over)
    const at = merge(o.x, o.z, R, "dust");
    if (at) { const q = at.q, w = 0.5; q.x += (o.x - q.x) * w * 0.5; q.z += (o.z - q.z) * w * 0.5; q.R = Math.min(q.R * 1.7, Math.max(q.R, R) + Math.hypot(o.x - q.x, o.z - q.z) * 0.6); q.H = Math.max(q.H, H); q.k = Math.min(1.6, q.k * 1.15); at.t = Math.min(at.t, q.tau * 0.8); return at; }
    const mix = fuel ? 0.35 : 0.88, col = (i) => clamp((S[i] * (1 - mix) + D[i] * mix) * [1.14, 1.06, 0.95][i], 0, 0.6);
    const b = live("dust", dustStep, { r: col(0), g: col(1), b: col(2), grain: clamp(10.5 / R, 0.2, 1.5) });
    b.q = { x: o.x + (o.nrm ? o.nrm.x * R * 0.45 : 0), z: o.z + (o.nrm ? o.nrm.z * R * 0.45 : 0), gy: o.gy, R: R, H: H, k: k, tau: big ? 0.35 * Math.sqrt(R0) + 0.5 : 0.28, T1: big ? 2.3 * Math.sqrt(R0) : 2.6, T2: big ? 16 * Math.sqrt(R0) : 9, rest: big ? 0.07 : 0.22 };      // (a big one: blind for a quarter of a minute, haze for a minute. A share of 0.22 over a cloud of 220 m was a night)
    return b;
  }

  // ------------------------------------------------------------------ a house that falls: the wall of dust down the street
  function fallStep(b, dt) {
    const r = b.r, q = b.q, t = b.t; q.R += (q.toR - q.R) * (1 - Math.exp(-dt / q.tau)); q.H += (q.toH - q.H) * (1 - Math.exp(-dt / (q.tau * 1.3)));
    const old = sm(Math.min(20, q.T2 * 0.4), q.T2 * 1.5, t);
    q.x += W.x * W.s * 0.4 * dt * sm(8, 30, t); q.z += W.z * W.s * 0.4 * dt * sm(8, 30, t);
    r.hx = r.hz = q.R * (1 + 0.5 * old); r.hy = q.H * (1 + 0.35 * old); r.x = q.x; r.z = q.z; r.y = q.gy + r.hy * 0.08;
    r.k = q.k * sm(0, 1.2, t) * (0.72 * Math.exp(-t / q.T1) + 0.28 * Math.exp(-t / q.T2)) * (1 - sm(q.T2 * 2.4, q.T2 * 3.2, t));
    r.edge = 0.3 + 0.75 * sm(6, q.T1 * 2, t); r.rag = 1.3 - 0.4 * old; r.leak = 0.1 + 0.35 * old;
    drift(r, dt, W.s * 0.45, 0.4 + 2.2 * Math.exp(-t / q.tau)); open(r, 1.05); r.sun = 0.5; grit(q, r, t, dt);
    if (t > q.T2 * 3.2) end(b);
  }
  function fall(o) {
    // (of: the cubic metres that came down. A block fills the street for minutes, a two storey house for half of one)
    const m = o.of ? clamp(Math.cbrt(o.of / 11000), 0.38, 1) : 1, m2 = m * m, P = clamp(o.power || 1, 0.25, 2.4), R = m * (15 + 13 * P) + Math.min(30, (o.R || 6) * 1.1) * m, H = m * (6 + 6.5 * P + Math.min(9, (o.R || 6) * 0.35));
    const at = merge(o.x, o.z, R, "fall");
    if (at) { const q = at.q; q.toR = Math.min(PHONE ? 80 : 105, Math.max(q.toR, R) + 2.2 * P * m2); q.toH = Math.min(38, Math.max(q.toH, H) + 0.7 * P * m2); q.k = Math.min(1.35, q.k + 0.07 * P * m); at.t = Math.min(at.t, 2); q.T1 = Math.min(34, q.T1 + 0.8 * m2); q.T2 = Math.min(210, q.T2 + 5 * m2); return at; }
    const c = o.color == null ? 0xb6ada0 : o.color, L = (s) => Math.pow(((c >> s) & 255) / 255, 2.2), l = (L(16) + L(8) + L(0)) / 3 || 0.3, f = 0.46 / l, col = (s, w) => clamp((L(s) * f * 0.5 + 0.5 * w), 0, 0.72);
    const b = live("fall", fallStep, { r: col(16, 0.50), g: col(8, 0.46), b: col(0, 0.40), grain: 0.3 });
    b.q = { x: o.x, z: o.z, gy: o.y, R: Math.max(4, (o.R || 6) * 0.8), toR: R, H: 4, toH: H, k: 0.55 + 0.3 * P, tau: 3.6 * Math.sqrt(m), T1: m * (14 + 6 * P), T2: m2 * (60 + 45 * P) };
    return b;
  }

  // ------------------------------------------------------------------ gas, and a smoke grenade's bank
  // a jet that curls over close to the can, and the bank it feeds: lying down the wind, a tail on it
  function bankStep(b, dt) {
    const q = b.q, r = b.r, t = b.t, on = q.stop ? 0 : sm(0, 0.8, t) * (1 - sm(q.ttl - 4, q.ttl, t)), full = 1 - Math.exp(-t / q.fill);
    if (q.follow) { const p = q.follow; q.x = p.x; q.y = p.y; q.z = p.z; if (p.gone) q.follow = null; }
    q.on = on; q.m += (on * full * 1.06 - q.m) * (1 - Math.exp(-dt / (on > 0.1 ? 1.4 : 11)));
    const age = Math.max(0, t - q.ttl), lie = (0.35 + 0.3 * Math.min(2.4, W.s)) * full;
    q.away += W.s * 0.45 * dt * sm(0, 6, age); q.c += (W.x - q.c) * dt * 0.3; q.s += (W.z - q.s) * dt * 0.3; const l = Math.hypot(q.c, q.s) || 1;
    r.c = q.c / l; r.s = -q.s / l;                               // its long side down the wind
    const hx = q.R * (0.16 + 0.84 * full) * (1 + 0.32 * lie) * (1 + age * 0.03); r.hx = hx; r.hz = q.R * (0.16 + 0.70 * full) * (1 + age * 0.025); r.hy = q.H * (0.4 + 0.6 * full) * (1 + age * 0.012);
    r.x = q.x + q.c / l * (hx * 0.42 * lie + q.away); r.z = q.z + q.s / l * (hx * 0.42 * lie + q.away); r.y = q.y + r.hy * 0.18;
    r.k = q.k * q.m; r.edge = 0.42 + 0.5 * sm(0, 14, age) + 0.12 * full; r.rag = 1.2; r.leak = 0.9; drift(r, dt, W.s * 0.45, 0.5); open(r, 1);
    if (b.jet) {
      const j = b.jet, a = t * 0.5; j.k = 5.5 * on * sm(0.15, 0.9, t); j.hx = 0.55 + 0.5 * full; j.hz = 0.45 + 0.35 * full; j.hy = 0.5 + 0.55 * full; j.c = r.c; j.s = r.s;
      j.x = q.x + q.c / l * 0.45 + Math.sin(a) * 0.08; j.z = q.z + q.s / l * 0.45 + Math.cos(a * 1.3) * 0.08; j.y = q.y + j.hy * 0.75; j.ox += W.x * 1.6 * dt; j.oz += W.z * 1.6 * dt; j.oy += 2.4 * dt; j.ar = r.ar; j.ag = r.ag; j.ab = r.ab;
      if (on <= 0 && t > 2) { A.drop(j); b.jet = null; }
    }
    if (t > q.ttl + 60 || (t > q.ttl && r.k < 0.004)) { if (b.jet) A.drop(b.jet); end(b); }
  }
  function bankOf(o, k, R, H, fill, col, grain, harm) {
    const b = live(harm, bankStep, { r: col[0], g: col[1], b: col[2], grain: grain });
    b.q = { x: o.x, y: o.y != null ? o.y : floorAt(o.x, o.z, 2), z: o.z, R: R, H: H, k: k, fill: fill, ttl: o.ttl, m: 0, on: 0, away: 0, c: W.x, s: W.z, follow: o.follow || null, stop: false };
    b.stop = () => { b.q.stop = true; b.q.ttl = Math.min(b.q.ttl, b.t); };
    if (o.jet !== false) b.jet = A.put(Object.assign(A.blank(), { r: col[0] * 0.96, g: col[1] * 0.96, b: col[2] * 0.96, edge: 0.4, rag: 1.3, grain: 4.2, k: 0, sun: 1 }));
    return b;
  }
  const COLOURS = { white: [0.88, 0.88, 0.87], red: [0.56, 0.11, 0.085], yellow: [0.80, 0.58, 0.05], green: [0.10, 0.42, 0.12], violet: [0.32, 0.10, 0.48], blue: [0.07, 0.17, 0.52], orange: [0.80, 0.26, 0.03] };
  const bank = (o) => bankOf(Object.assign({ ttl: 72 }, o), o.k || 1.9, o.R || 6.2, o.H || 2.7, 4.2, Array.isArray(o.color) ? o.color : COLOURS[o.color] || COLOURS.white, 1.25, "screen");
  const gas = (o) => bankOf(Object.assign({ ttl: 20 }, o), 0.62, (o.r || 6.5) * 1.05, 2.5, 3.6, [0.80, 0.79, 0.71], 1.15, "gas");

  // ------------------------------------------------------------------ a room that fills
  // S: how full (0 clear .. 1 to the floor), K: how thick. What makes smoke fills it; openings hold the underside at the height of their heads.
  const ROOMS = new Map();
  function roomBody(key, x, y, z, hx, hy, hz, c, s) {
    let q = ROOMS.get(key); if (q) return q;
    const r = A.put(Object.assign(A.blank(), { kind: 1, x: x, y: y, z: z, hx: hx, hy: hy, hz: hz, c: c, s: s, grain: 1.5, soft: 0.2, low: 0.02, sun: 1, r: 0.27, g: 0.235, b: 0.20 }));
    r.ox = rnd() * 30; r.oz = rnd() * 30; r.oy = rnd() * 30;
    q = { key: key, r: r, S: 0, K: 0, toS: 0, toK: 0, up: 26, even: 0, t: 0, vent: 0.3, day: 1, spare: 0, soot: 1, power: 1, glow: 0, heat: 0 }; ROOMS.set(key, q); return q;
  }
  function roomStep(q, dt) {
    const r = q.r; q.t += dt; const less = q.toK < q.K;
    // it fills fast, it clears slowly: through broken windows in a minute, shut in for many
    q.S += (q.toS - q.S) * (1 - Math.exp(-dt / (q.toS > q.S ? q.up : 30 / (0.25 + q.vent)))); q.K += (q.toK - q.K) * (1 - Math.exp(-dt / (less ? 22 / (0.25 + q.vent) : q.up * 0.8)));
    q.even += ((q.burst ? 1 : 0) - q.even) * (1 - Math.exp(-dt / 9)); r.k = q.K; r.yl = r.hy * (1 - 2 * q.S); r.soft = 0.10 * r.hy + 0.15 * r.hy * q.S; r.low = Math.max(0.02 + 0.11 * q.S * q.S, q.even);
    r.ox += (0.10 + 0.25 * q.S) * dt; r.oz += 0.07 * dt; r.oy -= 0.05 * dt;
    // the light in it: what comes in at the windows, the lamps under the ceiling while there is current, and the fire,
    // that goes through all of it brown and orange and never stands still
    const n = clamp(CBZ.nightAmount || 0, 0, 1), w = (0.30 - 0.12 * q.S * q.soot) * q.day, l = 0.26 * q.power * (q.lamps || 0.7), T = performance.now() / 1000;
    q.glow += ((q.heat || 0) - q.glow) * (1 - Math.exp(-dt / 2.5)); const f = q.glow * (0.86 + 0.09 * Math.sin(T * 7.3 + r.x) * Math.sin(T * 4.1) + 0.05 * Math.sin(T * 13.7));
    r.ar = A.sky.r * w + 0.020 * n + l + 0.145 * f; r.ag = A.sky.g * w + 0.017 * n + l * 0.94 + 0.084 * f; r.ab = A.sky.b * w + 0.014 * n + l * 0.84 + 0.042 * f; r.sun = q.power;
    if (q.K < 0.006 && q.toK <= 0.001 && q.t > 3) { A.drop(r); ROOMS.delete(q.key); }
  }
  function fillRoom(o) {
    const B = o.room, hx = (B.x1 - B.x0) / 2, hz = (B.z1 - B.z0) / 2, hy = (B.y1 - B.y0) / 2, D = o.dust || [0.42, 0.4, 0.37], key = "b" + Math.round(B.x0) + "," + Math.round(B.y0) + "," + Math.round(B.z0);
    const q = roomBody(key, B.x0 + hx, B.y0 + hy, B.z0 + hz, hx + 0.12, hy + 0.04, hz + 0.12, 1, 0), v = 8 * hx * hy * hz;
    // the same dust in a small room is a wall, in a hall a haze
    q.toK = q.K = clamp(o.R0 * 260 / Math.max(40, v), 0.25, 3.2) * 0.35 + q.K; q.toK *= 2.2; q.S = q.toS = 1; q.even = 1; q.burst = true; q.up = 0.5; q.soot = 0.2; q.vent = 0.9; q.spare = 1.1; q.day = 1; q.r.soft = hy;
    q.r.r = D[0] * 1.1; q.r.g = D[1] * 1.1; q.r.b = D[2] * 1.1; return q;
  }
  /* THE CURRENT GOES. Half a minute into it something in the wall burns through: the lamps stutter, spit, and that was it, in the whole house. */
  const POWER = new Map();
  function current(b, f) {
    let p = POWER.get(b); if (!p) { if (POWER.size > 30) POWER.delete(POWER.keys().next().value); POWER.set(b, p = { at: f.hot ? 5 : 26 + 9 * rnd(), k: 1, f: f }); } const t = p.f.t - p.at;
    p.k = t < 0 ? 1 : t > 2.2 ? 0 : Math.sin(t * 31) + Math.sin(t * 17.3 + 1) > 0.35 * t ? 1 : 0.12;
    if (t > 0 && !p.spat) { p.spat = true; const GP = CBZ.gpuParticles, e = eye(), FH = b.FH || 3.2, a = Math.atan2(b.ox - e.x, b.oz - e.z); if (GP && Math.hypot(b.ox - e.x, b.oz - e.z) < 40) for (let i = 0; i < 3; i++) { const d = 3 + i * 2.2, w = a + (i - 1) * 0.5; GP.emit("spark", { x: e.x + Math.sin(w) * d, y: (b.gy || 0) + (p.f.f + 1) * FH - 0.25, z: e.z + Math.cos(w) * d, n: 16, r: 0.05, vx: 0, vy: -0.6, vz: 0, vr: 2.4, life: 0.9, size: 0.03 }); } if (CBZ.sfx) try { CBZ.sfx("tase", { volume: 0.4 }); } catch (x) {} }
    return p;
  }
  const powerless = (b) => { const p = b && POWER.get(b); return !!p && p.k < 0.5; };
  function powerlessAt(x, y, z) { if (!POWER.size) return false; let r = false; POWER.forEach((p, b) => { if (r || p.k >= 0.5) return; const a = b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), X = x - b.ox, Z = z - b.oz; if (Math.abs(c * X - s * Z) < b.w / 2 && Math.abs(s * X + c * Z) < b.d / 2) r = true; }); return r; }
  /* WHAT BURNS IN THERE. city/roomfire.js draws a fire as the street sees it, in the windows; whoever is inside sees it stand on
     the floor: small where it began, then as high as the ceiling, then in a second and a third place. */
  const H = { x: 0, y: 0, z: 0, k: 0, on: false };
  function hearths(b, f, y, h, e) {
    if (!CBZ.volfx || !CBZ.volfx.fire) return; const L = f.hearth || (f.hearth = []), near = Math.hypot(b.ox - e.x, b.oz - e.z) < Math.max(b.w, b.d) / 2 + 14 && Math.abs(y + 1.5 - e.y) < 4; if (!near) return;
    if (!f.inAt) {                                             // where: at the place it was lit, else two metres in from the first window to go
      let x = f.sx, z = f.sz; const c = f.C.slice().sort((p, q) => p.at - q.at)[0]; if (c && Math.hypot(c.x - x, c.z - z) < 1.2) { x = c.x - c.nx * 2.2; z = c.z - c.nz * 2.2; } f.inAt = [{ x: x, z: z, t: 0 }];
      for (const q of f.C.slice().sort((p, q) => p.at - q.at)) { const X = q.x - q.nx * 2.2, Z = q.z - q.nz * 2.2; if (f.inAt.length < (PHONE ? 2 : 4) && f.inAt.every((o) => Math.hypot(o.x - X, o.z - Z) > 4.5)) f.inAt.push({ x: X, z: Z, t: Math.max(24, q.at + q.grow * 0.5) }); }
    }
    f.inAt.forEach((o, i) => {
      if (f.out || f.t < o.t + 1) return; const a = L[i], age = f.t - o.t, big = age > 16 ? 1 : 0; if (a && a.h.alive && a.big === big) return; if (a && a.h.alive && a.big) return; if (f.t > f.end * 0.7) return;
      const hd = CBZ.volfx.fire(o.x + (big ? 0.3 : 0), y + 0.05, o.z, { size: big ? 1.75 : 0.95, dur: big ? 70 : 30, smoke: 0 }); if (hd) { hd.hearth = true; L[i] = { h: hd, big: big }; }
    });
    const GP = CBZ.gpuParticles; for (const a of L) if (a && a.h.alive) { const k = a.h.size * (a.h.level || 0) * (0.62 + 0.38 * (a.h.flicker || 0.8)), d = Math.hypot(a.h.x - e.x, a.h.z - e.z); fires.push({ x: a.h.x, y: a.h.y + 0.55 * a.h.size, z: a.h.z, k: Math.min(1.5, k), d: d }); if (!H.on || d < H.d) { H.on = true; H.d = d; H.x = a.h.x; H.y = a.h.y + 0.5 + 0.5 * a.h.size; H.z = a.h.z; H.k = Math.min(1.5, k); }
      if (GP && rnd() < 0.25) GP.emit("spark", { x: a.h.x, y: a.h.y + a.h.size, z: a.h.z, n: 1, r: 0.4, vx: (rnd() - 0.5) * 1.5, vy: 1.8, vz: (rnd() - 0.5) * 1.5, vr: 0.8, life: 2.2, size: 0.03, buoy: 0.8 }); }
  }
  // the burning storeys of the houses near the eye, and those over them
  let look = 0; const fires = [];
  function storeys(dt) {
    const RF = CBZ.roomFire, F = RF && RF.floors ? RF.floors() : null, e = eye(), want = new Set(); fires.length = 0; H.on = false;
    if (F) for (const f of F) {
      const b = f.b, FH = b.FH || 3.2, gy = b.gy || 0, y = gy + f.f * FH, d = Math.hypot(b.ox - e.x, b.oz - e.z, (y - e.y) * 0.7); if (d > 70 + Math.max(b.w, b.d)) continue;
      const yaw = b.frameYaw || 0, c = Math.cos(yaw), s = Math.sin(yaw); let gone = 0, hot = 0, top = null; for (const q of f.C) { if (q.broke || q.gone) gone++; if (q.heat > 0.05) { hot += Math.min(1, q.heat); if (!top || q.heat > top.heat) top = q; } }
      const open1 = f.C.length ? gone / f.C.length : 0, h = f.C.length ? hot / f.C.length : f.heat;
      const P = current(b, f), put = (n, k) => {
        const key = "s" + Math.round(b.ox) + "," + Math.round(b.oz) + ":" + n, q = roomBody(key, b.ox, gy + n * FH + FH / 2 - 0.06, b.oz, (b.w || 10) / 2 - 0.22, FH / 2 - 0.1, (b.d || 10) / 2 - 0.22, c, s); want.add(key);
        q.vent = n === f.f ? 0.15 + open1 : 0.12; const load = clamp((h + (f.out ? 0 : f.t > 4 ? 0.10 : 0)) * 2.4, 0, 1) * k;
        const S = load <= 0 ? 0 : (n === f.f ? 0.34 + 0.42 * load - 0.12 * open1 : 0.24 + 0.4 * load), K = load <= 0 ? 0 : 0.5 + 1.75 * load * load + 0.55 * load;      // (a man's arm is still to be seen; and there is air along the floor)
        if (S > q.toS || q.by === f || q.fresh !== look) { q.toS = S; q.toK = K; q.by = f; } q.fresh = look; q.up = f.hot ? 7 : 24; q.power = P.k; q.heat = n === f.f ? clamp(0.18 * sm(1, 9, f.t) * (f.out ? 0 : 1) + h * 1.5, 0, 1) : 0.12 * h;
      };
      put(f.f, 1); const N = b.storeys || 1, late = sm(20, 70, f.t); if (f.f + 1 < N && late > 0) put(f.f + 1, 0.75 * late); if (f.f + 2 < N && f.t > 60) put(f.f + 2, 0.4 * sm(60, 130, f.t));
      hearths(b, f, y, h, e);
      if (h > 0.02) { let n = 0; for (const q of f.C) if (q.heat > 0.12 && n < 3) { n++; fires.push({ x: q.x - q.nx * 1.3, y: q.y + 0.5, z: q.z - q.nz * 1.3, k: Math.min(1, q.heat), d: Math.hypot(q.x - e.x, q.z - e.z) }); } }
    }
    look++;
    ROOMS.forEach((q, key) => { if (key[0] === "s" && !want.has(key)) { q.toK = 0; q.toS = Math.min(q.S, 0.3); } });
  }

  // ------------------------------------------------------------------ open fires, a wildfire, the ash
  const REEK = [];                                             // smoke that leans off a fire at the height of a man's head
  function reek(dt) {
    const L = CBZ.volfx && CBZ.volfx.fires ? CBZ.volfx.fires() : [], e = eye(); let n = 0;
    const c = []; for (const f of L) { if (!f.alive || f.room || f.hearth || f.y - e.y > 12) continue; const d = Math.hypot(f.x - e.x, f.z - e.z); if (d < 70 && f.size > 0.7) c.push([d, f]); }
    for (const f of L) if (f.alive && f.room && !f.hearth && Math.hypot(f.x - e.x, f.z - e.z) < 60) {         // a fire shut in by four walls fills them
      const B = f.room, hx = (B.x1 - B.x0) / 2, hz = (B.z1 - B.z0) / 2, hy = (B.y1 - B.y0) / 2, q = roomBody("v" + Math.round(B.x0) + "," + Math.round(B.z0), B.x0 + hx, B.y0 + hy, B.z0 + hz, hx + 0.12, hy + 0.04, hz + 0.12, 1, 0);
      const k = clamp(f.size * f.size * 26 / (4 * hx * hz), 0, 1) * clamp(f.level || 0, 0, 1); q.vent = 0.45; q.up = 16; q.fed = look; q.toS = 0.3 + 0.6 * k; q.toK = 0.3 + 3 * k; fires.push({ x: f.x, y: f.y + 0.5 * f.size, z: f.z, k: Math.min(1, f.size * 0.6), d: Math.hypot(f.x - e.x, f.z - e.z) });
    }
    ROOMS.forEach((q, key) => { if (key[0] === "v" && q.fed !== look) { q.toK = 0; q.toS = Math.min(q.S, 0.3); } });
    c.sort((a, b) => a[0] - b[0]);
    for (const [, f] of c.slice(0, 3)) {
      let q = REEK.find((q) => q.f === f) || REEK.find((q) => Math.hypot(q.r.x - f.x, q.r.z - f.z) < 6 && q.seen !== look);
      if (!q) { q = { f: f, r: A.put(Object.assign(A.blank(), { r: 0.055, g: 0.05, b: 0.048, edge: 0.9, rag: 1.2, grain: 0.9, k: 0, leak: 0.35 })), seen: 0 }; q.r.ox = rnd() * 30; REEK.push(q); }
      q.f = f; q.seen = look; const s = f.size, r = q.r, lean = Math.min(3, W.s) * 0.8; n++;
      r.c = W.x; r.s = -W.z; r.hx = 2.6 * s + 1.8 * lean; r.hz = 1.5 * s + 0.6; r.hy = 1.8 * s + 0.6; r.x = f.x + W.x * r.hx * 0.72; r.z = f.z + W.z * r.hx * 0.72; r.y = f.y + 1.1 * s + r.hy * 0.62; q.to = 0.9 * clamp(f.level != null && f.level > 0 ? f.level : 1, 0.2, 1);
    }
    for (let i = REEK.length - 1; i >= 0; i--) { const q = REEK[i], r = q.r; if (q.seen !== look) q.to = 0; r.k += (q.to - r.k) * (1 - Math.exp(-dt / (q.to ? 2 : 5))); r.ox += W.x * (1.2 + W.s * 0.5) * dt; r.oz += W.z * (1.2 + W.s * 0.5) * dt; r.oy += 1.3 * dt; open(r, 0.8); if (!q.to && r.k < 0.01) { A.drop(r); REEK.splice(i, 1); } }
  }
  let HAZE = null, hz = 0; const wood = { k: 0, x: 0, y: 0, z: 0 };
  function woods(dt) {
    const S = CBZ.wildfire && CBZ.wildfire.sources ? CBZ.wildfire.sources() : null, e = eye(); let w = 0, x = 0, z = 0;
    if (S) for (const s of S) { const dx = e.x - s.x, dz = e.z - s.z, d = Math.hypot(dx, dz); if (d > 90) continue; const down = d > 1 ? (dx * W.x + dz * W.z) / d : 1, k = (s.w || 1) * Math.exp(-d / 26) * (0.35 + 0.65 * Math.max(0, down)); w += k; x += s.x * k; z += s.z * k; }
    hz += (clamp(w * 0.10, 0, 1) - hz) * (1 - Math.exp(-dt / 3)); if (!HAZE) { if (hz < 0.01) return; HAZE = A.put(Object.assign(A.blank(), { r: 0.50, g: 0.44, b: 0.37, edge: 1.2, rag: 0.8, grain: 0.16, leak: 0.5 })); HAZE.x = e.x; HAZE.z = e.z; }
    const r = HAZE; if (w > 0) { wood.x = x / w; wood.z = z / w; } r.hx = r.hz = 46; r.hy = 15; const f = 1 - Math.exp(-dt / 5);
    r.x += ((wood.x + e.x) * 0.5 + W.x * 8 - r.x) * f; r.z += ((wood.z + e.z) * 0.5 + W.z * 8 - r.z) * f; r.y = floorAt(r.x, r.z) + 3; r.k = 0.34 * hz; drift(r, dt, W.s * 1.2, 0.8); open(r, 0.85); wood.k = hz; wood.y = r.y - 2;
    if (hz < 0.004 && !w) { A.drop(r); HAZE = null; }
  }
  let ASH = null, ashTo = 0, ashDark = 0, ashT = 0, awx = 1, awz = 0;
  function ash(fallK, dark, wx, wz) { ashTo = clamp(fallK || 0, 0, 1); ashDark = clamp(dark || 0, 0, 1); ashT = 0.6; if (wx != null) { awx = wx; awz = wz; } }
  function ashStep(dt) {
    ashT -= dt; if (ashT <= 0) ashTo = 0;
    const e = eye(); if (!ASH) { if (ashTo < 0.01) return; ASH = A.put(Object.assign(A.blank(), { kind: 2, r: 0.42, g: 0.42, b: 0.42, edge: 1.1, rag: 0.7, grain: 0.13, leak: 0.12 })); ASH.sunk = 0; }
    const r = ASH; r.x = e.x; r.z = e.z; r.y = e.y + 8; r.hx = r.hz = 170; r.hy = 95; r.k += (0.012 * ashTo + 0.20 * ashTo * ashTo - r.k) * (1 - Math.exp(-dt / 4)); if (ashTo === 0 && r.k < 0.001) { A.drop(r); ASH = null; return; }
    r.ox += awx * 1.1 * dt; r.oz += awz * 1.1 * dt; r.oy -= 1.1 * dt;      // (it comes down)
    // (as bright as the haze the game has there already: one air)
    const f = CBZ.scene && CBZ.scene.fog && CBZ.scene.fog.color; const dim = (1 - 0.6 * ashDark * ashDark) / 0.42; if (f) { r.ar = f.r * dim; r.ag = f.g * dim; r.ab = f.b * dim; } r.sun = 0;
  }

  // ------------------------------------------------------------------ the lamps in it
  const POOL = []; let used = 0;
  function glow(x, y, z, r, g, b, k, size) { let q = POOL[used]; if (!q) { q = { x: 0, y: 0, z: 0, k: 0 }; POOL.push(q); A.lamp(q); } used++; q.x = x; q.y = y; q.z = z; q.r = r; q.g = g; q.b = b; q.k = k; q.size = size || 0.5; q.cone = 0; return q; }
  function lamps() {
    used = 0; const e = eye(), n = clamp(Math.max(CBZ.nightAmount || 0, ashDark), 0, 1);
    if (A.list.length) {
      fires.sort((a, b) => a.d - b.d); const T = performance.now() / 1000; for (const f of fires.slice(0, 3)) glow(f.x, f.y, f.z, 5.6, 2.1, 0.42, f.k * (0.8 + 0.2 * Math.sin(T * 9.1 + f.x) * Math.sin(T * 5.7 + f.z)), 1.1);
      for (const q of REEK) if (q.r.k > 0.02) glow(q.f.x, q.f.y + 0.7 * q.f.size, q.f.z, 5.2, 1.6, 0.25, 0.9 * q.f.size * (0.7 + 0.3 * (q.f.flicker || 0.5)), 0.6);
      if (wood.k > 0.05) glow(wood.x, wood.y, wood.z, 60, 19, 3, wood.k, 30);
      const P = CBZ.lightPinReal ? CBZ.lightPinReal() : null;           // every real light of the scene that burns now
      if (P) for (const l of P) {
        const m = l.matrixWorld.elements, x = m[12], y = m[13], z = m[14], d = Math.hypot(x - e.x, y - e.y, z - e.z); if (d > 45 || !(l.intensity > 0.01)) continue;
        const k = Math.min(4, l.intensity) * (l.isSpotLight ? 0.9 : 0.75), q = glow(x, y, z, l.color.r, l.color.g, l.color.b, k, 0.35);
        if (l.isSpotLight && l.target) { const t = l.target.matrixWorld.elements, dx = t[12] - x, dy = t[13] - y, dz = t[14] - z, L = Math.hypot(dx, dy, dz) || 1; q.dx = dx / L; q.dy = dy / L; q.dz = dz / L; q.cone = Math.cos(l.angle || 0.5); }
      }
      if (n > 0.2) { const C = CBZ.cityCars || CBZ.survCars || []; let c = 0; for (let i = 0; i < C.length && c < (PHONE ? 1 : 3); i++) { const v = C[i]; if (!v || !v._lampsOn || !v.pos) continue; const d = Math.hypot(v.pos.x - e.x, v.pos.z - e.z); if (d > 50) continue; c++; const h = v.heading || 0, dx = Math.sin(h), dz = Math.cos(h), q = glow(v.pos.x + dx * 2.1, (v.pos.y || 0) + 0.7, v.pos.z + dz * 2.1, 1, 0.93, 0.78, 24 * n, 0.12); q.dx = dx; q.dy = -0.05; q.dz = dz; q.cone = 0.9; } }
    }
    for (let i = used; i < POOL.length; i++) POOL[i].k = 0;
  }

  // the house he is in: what hangs in the street is thinner in there
  let hcd = 0;
  function hold(dt) {
    hcd -= dt; if (hcd > 0) return; hcd = 0.4; const H = A.hold, S = CBZ.structure, e = eye(); H.on = false; if (!S || !S.lotAt || !LIVE.length && !HAZE && !ASH) return;
    let lot = null; try { lot = S.lotAt(e.x, e.z, 0.5); } catch (x) {} const b = lot && lot.building; if (!b || !(b.w > 0) || lot.demolished) return; const top = (b.gy || 0) + (b.storeys || 1) * (b.FH || 3.2); if (e.y > top) return;
    const y = b.frameYaw || 0; H.on = true; H.x = b.ox; H.z = b.oz; H.hx = b.w / 2; H.hz = b.d / 2; H.c = Math.cos(y); H.s = Math.sin(y); H.top = top;
  }

  // ------------------------------------------------------------------ the clock
  let ms = 0;
  function step(dt) {
    if (!(dt > 0)) return; dt = Math.min(dt, 0.1); const t0 = performance.now(); wind(); if (LIVE.length || ROOMS.size) A.light();
    for (let i = LIVE.length - 1; i >= 0; i--) { const b = LIVE[i]; b.t += dt; b.step(b, dt); }
    storeys(dt); ROOMS.forEach((q) => { if (q.burst && q.t > q.spare) { q.toK = 0; q.burst = false; } roomStep(q, dt); });
    reek(dt); woods(dt); ashStep(dt); hold(dt); lamps(); ms += (performance.now() - t0 - ms) * 0.05;
  }
  function clearAll() { for (const b of LIVE.slice()) { if (b.jet) A.drop(b.jet); end(b); } ROOMS.forEach((q) => A.drop(q.r)); ROOMS.clear(); POWER.clear(); for (const q of REEK) A.drop(q.r); REEK.length = 0; if (HAZE) A.drop(HAZE); if (ASH) A.drop(ASH); HAZE = ASH = null; hz = ashTo = 0; A.hold.on = false; }
  // what there is to breathe at a place: { k: per metre, kind }
  const _b = { k: 0, kind: "" };
  function breath(x, y, z) {
    _b.k = 0; _b.kind = ""; if (!A.list.length) return _b; _b.k = A.thick(x, y, z); if (_b.k < 0.02) return _b; let m = 0; _b.kind = "smoke";
    for (const b of LIVE) { const r = b.r, d = Math.hypot((x - r.x) / r.hx, (y - r.y) / r.hy, (z - r.z) / r.hz); if (d < 1 && r.k > m) { m = r.k; _b.kind = b.kind; } } if (_b.kind === "smoke" && ASH && ASH.k > m) _b.kind = "ash"; return _b;
  }
  CBZ.smokeBodies = { hearth: () => H.on ? H : null, powerless: powerless, powerlessAt: powerlessAt, blast: blast, fall: fall, gas: gas, bank: bank, ash: ash, clearAll: clearAll, breath: breath, step: step, COLOURS: COLOURS, live: LIVE, rooms: ROOMS, stats: () => ({ live: LIVE.map((b) => b.kind + " " + b.r.k.toFixed(2)), rooms: ROOMS.size, reek: REEK.length, ms: +ms.toFixed(3) }) };
  if (CBZ.onAlways) CBZ.onAlways(94.7, function (dt) { if (!CBZ.game || CBZ.game.state !== "playing") { if (LIVE.length && CBZ.game && CBZ.game.state === "menu") clearAll(); return; } step(dt); });
})();
