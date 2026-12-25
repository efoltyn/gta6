/* ============================================================
   city/airfire.js — WHAT AN AIRCRAFT'S END LOOKS LIKE ROUND THE AIRCRAFT.

   city/airbreak.js has the machine and its pieces; this has the fuel, the dust,
   the loose light things and the smoke that stands there for minutes. The order
   is the real one (NIST NCSTAR 1-5A on two airliners, NASA TP-2589 on one that
   was crashed on purpose; numbers in the film references, air.md):

     a tower   a flash on the skin for a frame or two; a puff of the wall's own
               dust where the wings mark it; the machine is inside in a fifth of
               a second; glass and dust out of the side and the back; only then
               fire, inside that dust, and it grows for two seconds and burns for
               four to eight: a small ball at the entry, the big ones where the
               fuel came out. It turns black from the outside in and climbs on.
     the ground a flame that runs with the hull: three clouds one after another
               along the way it slides, not one ball. Steep and fast: one bang
               and a fan of earth thrown ahead.
     the sea   no fire: a wall of white water as wide as the wings, then rain.
     the air   sparks and a white puff of fuel mist. It burns only where a tank is
               torn, as a flame behind the machine.

   A cloud's size is the fuel's: 5.8 m x kg^(1/3) across, 0.45 s x kg^(1/3) long.
   Paper, insulation and cushions fall at a metre or two a second and drift with
   the wind for minutes. All out of the pools there are (volfx, gpufx, crashfx);
   the paper is one mesh, the standing smoke one volume (systems/smokeplume.js).

   PUBLIC  CBZ.airFire = { strike(o), ground(o), water(o), air(o), loose(o),
                           column(key, x, y, z, w) (w 0: it dies), reset(), stats() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || CBZ.airFire) return;
  const PHONE = !!CBZ.isMobileDevice || CBZ.deviceClass === "phone", PAPER = PHONE ? 110 : 320;
  let seed = 9173; function rnd() { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; } function sr() { return rnd() * 2 - 1; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; } function safe(f, d) { try { return f(); } catch (e) { return d; } }
  function floor(x, z) { const f = CBZ.floorAt ? +CBZ.floorAt(x, z) : 0; return isFinite(f) ? f : 0; }
  function ground(x, z, y) { const g = floor(x, z); if (!CBZ.surfaceTopAt) return g; const s = safe(function () { return CBZ.surfaceTopAt(x, z, y, 0); }, g); return s > g ? s : g; }
  function eye() { return CBZ.camera && CBZ.camera.position || { x: 0, y: 0, z: 0 }; }
  function root() { return CBZ.vehicleRoot ? CBZ.vehicleRoot() : CBZ.city && CBZ.city.arena && CBZ.city.arena.root || CBZ.scene || null; }
  const LATER = []; function later(t, f) { if (t <= 0.01) safe(f); else LATER.push({ t: t, f: f }); }
  const W = { x: 1.5, z: 0.7 }; function wind() { const w = CBZ.weatherWind ? safe(function () { return CBZ.weatherWind(); }, null) : null; if (w && isFinite(w.x + w.z)) { const l = Math.hypot(w.x, w.z) || 1, v = clamp(1.2 + (+w.speed || 0) * 0.8, 1.2, 11); W.x = w.x / l * v; W.z = w.z / l * v; W.l = Math.hypot(w.x, w.z) > 1e-4 ? v : 1.6; } else { W.x = 1.5; W.z = 0.7; W.l = 1.6; } return W; }

  // ---------------------------------------------------------------- the fuel
  const FUEL = { small: 0.18, jet: 0.3, airliner: 0.25 }, SHARE = { small: 0.5, jet: 0.22, airliner: 0.18 };
  // how wide the whole cloud gets (radius, m) from what the machine weighs
  function cloudR(cls, mass) { return 2.9 * Math.cbrt(Math.max(4, mass * (FUEL[cls] || 0.2) * (SHARE[cls] || 0.3))); }
  const BLACK = [0.022, 0.020, 0.019], SKIN = [0.07, 0.06, 0.052];          // (burnt kerosene is nearly black; what is pale at its skin is only thinner)
  // one burning cloud that ends R metres in radius. nrm: the front it came out of
  function ball(x, y, z, R, o) {
    o = o || {}; const V = CBZ.volfx, R0 = clamp(R / 1.85, 1.6, 19), fs = 1.3, kg = 0.9 * Math.pow(R0 / (2.05 * fs), 3), ts = Math.sqrt(Math.cbrt(kg / 0.9)); let ok = false;
    if (V && V.blast) ok = safe(function () { return V.blast(x, y, z, { heavy: true, kg: kg, P: 2, style: o.style || "fuel", fireSize: fs, merge: false, floorY: o.floorY, life: o.life || clamp(8 + 4.8 * ts, 9, 21), soot: BLACK, dust: o.dust || SKIN, dustOn: !!o.dustOn, dustShare: o.dustShare, nrm: o.nrm || null, vel: o.vel, velDrag: o.velDrag, velTaper: o.velTaper, velFall: o.velFall }); }, false);
    if (!ok && CBZ.cityCrashSmoke) for (let i = 0; i < 3; i++) safe(function () { CBZ.cityCrashSmoke(x + sr() * R * 0.4, y + rnd() * R * 0.4, z + sr() * R * 0.4, { count: 6, scale: 2.2, flame: true }); });
    if (V && V.glare) safe(function () { V.glare(x, y + R0 * 0.3, z, { r: R0 * 3.4, peak: 0.55, hold: 0.05 * ts, tau: 0.22 * ts, col: [1, 0.74, 0.42] }); }); if (CBZ.blastFlash) safe(function () { CBZ.blastFlash(x, y + R0 * 0.4, z, clamp(1.5 + R0 * 0.35, 1.5, 7), clamp(R * 4.2, 24, 170)); });
    if (V && V.sparks) safe(function () { V.sparks(x, y, z, PHONE ? 6 : 14, { ember: true, floorY: o.floorY, speed: 10 + R0 }); }); return ok;
  }
  // fuel that bursts out of a hole at speed: it hangs together with the hole, widens outward and turns up
  function gush(x, y, z, nx, nz, R, v, gy) { const l = Math.hypot(nx, nz) || 1; return ball(x, y, z, R, { style: "fuel", floorY: gy, vel: { x: nx / l * v, y: 3, z: nz / l * v }, velDrag: 2.3, velTaper: -0.3, velFall: -0.3 }); }
  const GP = function (look, o) { const G = CBZ.gpuParticles; if (G && G.emit) safe(function () { G.emit(look, o); }); };
  // what comes out of a house is plaster and concrete, whatever its front is painted: a dark steel tower smoked black balls
  const PALE = 0x918a80;
  // the wall's own dust: it jumps out, then hangs and sinks down the front in the wind
  function wallDust(x, y, z, nx, nz, col, k, fast) {
    GP("dust", { x: x, y: y, z: z, n: Math.round((PHONE ? 3 : 6) * k), r: 3 * k, rUp: 0.7, vx: nx * fast, vy: 0.4, vz: nz * fast, vr: 5.5, life: 4.2, lifeR: 0.45, size: 2.2, grow: 9 * Math.sqrt(k), color: PALE, op: 0.26, over: 0.25, drag: 1.3, buoy: -0.6 });
    GP("dust", { x: x, y: y - 2 * k, z: z, n: Math.round((PHONE ? 1 : 3) * k), r: 3 * k, vx: nx * fast * 0.25, vy: -6, vz: nz * fast * 0.25, vr: 3, life: 8, lifeR: 0.4, size: 2.4, grow: 11 * Math.sqrt(k), color: PALE, op: 0.15, over: 0.9, drag: 0.6, buoy: -2 });
  }
  function bangFar(x, y, z, vol) { const e = eye(), d = Math.hypot(e.x - x, e.y - y, e.z - z); if (CBZ.sfx) safe(function () { CBZ.sfx("explosion", { dist: d, delay: Math.min(6, d / 343), volume: vol, pitch: 0.8, ghost: true }); }); }

  /* A TOWER. o { x,y,z entry; dx,dz the way; v; cls; mass; span; len; through, across: the building along and across the way;
       roll; color of the front; drawn: whoever called has drawn a ball at the entry } */
  function strike(o) {
    const V = CBZ.volfx, dx = o.dx, dz = o.dz, sx = -dz, sz = dx, big = o.cls !== "small", v = Math.max(20, o.v), tin = clamp(o.len / v, 0.06, 0.7), R = cloudR(o.cls, o.mass), col = o.color != null ? o.color : 0x9d968a, half = o.span * 0.5, cr = Math.cos(o.roll || 0), srl = Math.sin(o.roll || 0), gy = floor(o.x, o.z);
    if (V && V.sparks) safe(function () { V.sparks(o.x, o.y, o.z, PHONE ? 16 : 34, { speed: 26, nrm: { x: -dx, y: 0.1, z: -dz }, floorY: gy, life: 0.7 }); V.glare && V.glare(o.x - dx, o.y, o.z - dz, { r: big ? 9 : 4, peak: 0.8, hold: 0.02, tau: 0.05, col: [1, 0.8, 0.5] }); });
    // the wings mark the front from the root out as they come to it (they are swept)
    const n = PHONE ? 2 : big ? 4 : 2; for (let s = -1; s <= 1; s += 2) for (let i = 0; i < n; i++) { const a = (i + 0.6) / n * half * s, t = tin * (0.35 + 0.3 * (i + 1) / n); later(t, function () { wallDust(o.x + sx * a * cr - dx * 0.8, o.y - a * srl, o.z + sz * a * cr - dz * 0.8, -dx, -dz, col, big ? 1 : 0.55, 5 + v * 0.06); if (V && V.sparks) safe(function () { V.sparks(o.x + sx * a, o.y - a * srl, o.z + sz * a, PHONE ? 4 : 9, { speed: 17, nrm: { x: -dx, y: 0, z: -dz }, floorY: gy, life: 0.6 }); }); }); }
    wallDust(o.x - dx, o.y, o.z - dz, -dx, -dz, col, big ? 1.5 : 0.8, 6 + v * 0.05);
    if (!big) { later(0.12, function () { ball(o.x - dx * R * 0.35, o.y + 0.5, o.z - dz * R * 0.35, R * 0.8, { nrm: { x: -dx, y: 0, z: -dz }, floorY: gy }); }); burn(o, [{ x: o.x - dx, z: o.z - dz, nx: -dx, nz: -dz, w: 0.45, at: 0.6 }], 90); vent(o, [{ x: o.x, z: o.z, nx: -dx, nz: -dz, half: 2.2, k: 0.6, at: 0.4 }], 40); loose({ x: o.x - dx * 2, y: o.y, z: o.z - dz * 2, vx: -dx * 4, vz: -dz * 4, n: 40, spread: 5, what: "office", tell: o.tell }); return; }
    for (let i = 1; i < 5; i++) later(i * 0.2, function () { const q = o.tell && o.tell.house; if (q && q.open > i * 0.2) wallDust(o.x + sx * sr() * half * 0.6 - dx, o.y + sr() * 2, o.z + sz * sr() * half * 0.6 - dz, -dx, -dz, 0, 1.4, 6); });
    // inside in tin; out again where the fuel finds a way: the back, one side, and a little out of the hole
    const thr = o.through > 4 ? o.through : 30, acr = o.across > 4 ? o.across : 30, tout = clamp(thr / (v * 0.62), 0.18, 0.75), side = rnd() < 0.5 ? 1 : -1, open = thr < 72, qx = o.x + dx * thr * 0.55 + sx * side * (acr * 0.5 + 1.5), qz = o.z + dz * thr * 0.55 + sz * side * (acr * 0.5 + 1.5);
    // (the house knows whether it comes out at the back, and where: city/structural.js airHit. Its answer is there before the first of these is due)
    let bx = o.x + dx * (thr + 1.5), bz = o.z + dz * (thr + 1.5); const back = function (t, f) { later(t, function () { const q = o.tell && o.tell.house; if (q && !q.exit) return; if (q) { bx = q.exit[0] + dx * 1.5; bz = q.exit[2] + dz * 1.5; } f(); }); };
    if (open) { for (let i = -1; i <= 1; i++) back(tout * 0.75 + rnd() * 0.12, function () { wallDust(bx + sx * i * o.span * 0.2, o.y + sr() * 2, bz + sz * i * o.span * 0.2, dx, dz, col, 1.4, 17); }); back(tout, function () { if (CBZ.cityShatter) safe(function () { CBZ.cityShatter(bx, bz, 16); }); }); }
    later(tout * 0.55, function () { wallDust(qx, o.y, qz, sx * side, sz * side, col, 1.3, 13); if (CBZ.cityShatter) safe(function () { CBZ.cityShatter(qx, qz, 13); }); });
    if (!o.drawn) later(tin + 0.18, function () { gush(o.x + dx * 2, o.y + 1, o.z + dz * 2, -dx, -dz, R * 0.44, 34, gy); });
    if (open) { back(tout + 0.12, function () { gush(bx - dx * 4, o.y + 1.5, bz - dz * 4, dx, dz, R * 0.6, 62, gy); bangFar(bx, o.y, bz, 1); }); if (!PHONE) back(tout + 0.42, function () { gush(bx - dx * 3 + sx * side * o.span * 0.2, o.y - 1, bz - dz * 3 + sz * side * o.span * 0.2, dx * 0.9 + sx * side * 0.4, dz * 0.9 + sz * side * 0.4, R * 0.42, 40, gy); }); }
    later(tout * 0.8 + 0.16, function () { gush(qx - sx * side * 4, o.y + 1, qz - sz * side * 4, sx * side + dx * 0.35, sz * side + dz * 0.35, R * (open ? 0.48 : 0.6), 46, gy); });
    // and it goes on burning, on the struck floors, for as long as there are floors: flames at the holes, black smoke out of each
    burn(o, [{ x: o.x - dx * 1.2, z: o.z - dz * 1.2, nx: -dx, nz: -dz, w: 1.7, at: tin + 0.7 }].concat(open ? [{ x: bx, z: bz, nx: dx, nz: dz, w: 1.7, at: tout + 0.9 }] : [], [{ x: qx, z: qz, nx: sx * side, nz: sz * side, w: 1.1, at: tout + 0.6 }]), PHONE ? 200 : 420);
    vent(o, [{ x: o.x, z: o.z, nx: -dx, nz: -dz, half: Math.min(half * 0.62, acr * 0.42), at: tin + 0.3 }].concat(open ? [{ x: bx, z: bz, nx: dx, nz: dz, half: Math.min(4.6, acr * 0.35), at: tout + 0.4, back: true }] : [], [{ x: qx, z: qz, nx: sx * side, nz: sz * side, half: 6, k: 0.7, at: tout + 0.3 }]), 25);
    later(0.25, function () { loose({ x: o.x - dx * 3, y: o.y, z: o.z - dz * 3, vx: -dx * 6, vz: -dz * 6, n: 60, spread: 9, what: "office", tell: o.tell }); }); if (open) back(tout + 0.1, function () { loose({ x: bx + dx * 3, y: o.y, z: bz + dz * 3, vx: dx * 16, vz: dz * 16, n: 140, spread: 9, what: "office", tell: o.tell }); });
  }
  /* AND THEN IT SMOKES OUT OF THE HOLES, from the first second, black, and climbs up the front: between the burst and the time the
     floors themselves burn (city/roomfire.js, structural.js) there was nothing, and the clouds hung in the air by themselves. */
  const VENT = []; function vent(o, holes, secs) { for (const h of holes) VENT.push({ x: h.x, y: o.y, z: h.z, nx: h.nx, nz: h.nz, half: h.half, k: h.k || 1, t: -h.at, secs: secs, s: 0, f: 0, lot: o.lot, tell: h.back ? o.tell : null }); if (VENT.length > 9) VENT.splice(0, VENT.length - 9); }
  function stepVents(dt) {
    for (let i = VENT.length - 1; i >= 0; i--) {
      const h = VENT[i]; if ((h.t += dt) < 0) continue; const q = h.tell && h.tell.house; if (h.t > h.secs || h.lot && h.lot.demolished || q && !q.exit) { VENT.splice(i, 1); continue; } const e = eye(), d = Math.hypot(e.x - h.x, e.z - h.z), k = h.k * clamp(h.t * 3 + 0.3, 0, 1) * clamp((h.secs - h.t) / (h.secs * 0.5), 0, 1); if (d > 2600) continue;
      const at = function () { const a = sr() * h.half; return [h.x - h.nz * a + h.nx * 0.8, h.y + sr() * 2.4, h.z + h.nx * a + h.nz * 0.8]; };
      h.s += dt * (PHONE ? 3.5 : 9) * k; while (h.s >= 1) { h.s--; const p = at(); GP("smoke", { x: p[0], y: p[1], z: p[2], n: 1, r: 0.8, vx: h.nx * (2 + rnd() * 3), vy: 3 + rnd() * 2, vz: h.nz * (2 + rnd() * 3), vr: 1.4, life: PHONE ? 7 : 11, lifeR: 0.3, size: 1.9, grow: 13, tone: 0.96, op: 0.8, temp: 0.5, buoy: 3.6, drag: 0.55, turb: 1.7, ground: -1e4 }); }
      if (d < 1400) { h.f += dt * (PHONE ? 7 : 20) * k; while (h.f >= 1) { h.f--; const p = at(); GP("fire", { x: p[0], y: p[1], z: p[2], n: 1, r: 0.5, vx: h.nx * (2 + rnd() * 3), vy: 2.5, vz: h.nz * (2 + rnd() * 3), vr: 1, life: 0.9, lifeR: 0.4, size: 1.5, grow: 2.6, op: 0.85, drag: 1.2, buoy: 6, turb: 0.5, ground: -1e4 }); } }
    }
  }
  const WOUND = [];
  function burn(o, holes, secs) { for (const h of holes) WOUND.push({ x: h.x, y: o.y, z: h.z, nx: h.nx, nz: h.nz, w: h.w, t: -h.at, secs: secs * (0.8 + rnd() * 0.4), lick: 0, fire: false, lot: o.lot, span: o.span, tell: o.tell }); if (WOUND.length > 12) WOUND.splice(0, WOUND.length - 12).forEach(function (h) { column(h, 0, 0, 0, 0); }); }
  function stepWounds(dt) {
    for (let i = WOUND.length - 1; i >= 0; i--) {
      const h = WOUND[i]; if ((h.t += dt) < 0) continue; if (h.tell && h.tell.house) { column(h, 0, 0, 0, 0); WOUND.splice(i, 1); continue; }      // (the house burns by itself, floor by floor: city/structural.js airHit)
      const g = h.lot && h.lot.building && h.lot.building.group, C = CBZ.collapse, left = g && C && C.left ? safe(function () { return C.left(g); }, null) : null; if (h.t > h.secs || h.lot && h.lot.demolished || left != null && left < 0.45) { column(h, 0, 0, 0, 0); WOUND.splice(i, 1); continue; }
      const k = clamp(h.t / 2.5, 0, 1) * clamp((h.secs - h.t) / 40, 0, 1), e = eye(), d = Math.hypot(e.x - h.x, e.z - h.z); if (d > 4000) continue; column(h, h.x + h.nx * 1.5, h.y + 2.5, h.z + h.nz * 1.5, h.w * k);
      if (!h.fire && CBZ.volfx && CBZ.volfx.fire) { h.fire = true; safe(function () { CBZ.volfx.fire(h.x + h.nx * 1.2, h.y - 1, h.z + h.nz * 1.2, { size: clamp(h.w * 2, 0.8, 3.4), dur: h.secs * 0.8 }); }); }
      if ((h.lick -= dt) <= 0 && d < 900 && CBZ.cityCrashSmoke) { h.lick = PHONE ? 0.4 : 0.16; const a = sr() * h.span * 0.24; safe(function () { CBZ.cityCrashSmoke(h.x + h.nx * 0.8 - h.nz * a, h.y - 1.5 + rnd() * 3.5, h.z + h.nz * 0.8 + h.nx * a, { count: 0, flame: true, scale: 1.6 + rnd() * 0.6 }); }); }
    }
  }
  /* OPEN GROUND. o { x,y,z, dx,dz, v, sink, cls, mass, span, kind "flat"|"steep", soil colour, drawn } */
  function groundFire(o) {
    const V = CBZ.volfx, R = cloudR(o.cls, o.mass), dx = o.dx, dz = o.dz, gy = ground(o.x, o.z, (o.y || 0) + 2), soil = o.color != null ? o.color : 0x6f5b41, c = [(soil >> 16 & 255) / 255 * 0.8, (soil >> 8 & 255) / 255 * 0.8, (soil & 255) / 255 * 0.8];
    const earth = function (x, z, k, fwd, up) { if (V && V.clods) safe(function () { V.clods(x, gy + 0.2, z, Math.round((PHONE ? 22 : 60) * k), { speed: up, size: 0.3 + 0.25 * k, col: c, floorY: gy, cone: 0.7, hot: 0.12, nrm: { x: dx * 0.55, y: 0.8, z: dz * 0.55 } }); }); GP("dust", { x: x, y: gy + 0.8, z: z, n: Math.round((PHONE ? 6 : 16) * k), r: 2.5 * k, rUp: 0.4, vx: dx * fwd, vy: up * 0.3, vz: dz * fwd, vr: 5, life: 9, lifeR: 0.35, size: 1.6, grow: 8.5 * Math.sqrt(k), color: soil, op: 0.5, drag: 0.9, buoy: -0.7 }); };
    // ONE FIRE, ALONG HER WAY: the tanks open where she touches and empty as she goes on. (Three clouds beside one another were three bombs.)
    const run = function (r, v, dusty) { ball(o.x - dx * 2, gy + r * 0.2, o.z - dz * 2, r, { floorY: gy, dust: dusty ? c : undefined, dustShare: 0.16, vel: { x: dx * v, y: 0, z: dz * v }, velDrag: 1.15, velTaper: -0.15, velFall: 0 }); if (o.cls !== "small" && !PHONE) later(0.5, function () { const s = v * 0.42; ball(o.x + dx * s - dz * r * 0.5, gy + r * 0.15, o.z + dz * s + dx * r * 0.5, r * 0.5, { floorY: gy, vel: { x: dx * v * 0.5 - dz * 6, y: 0, z: dz * v * 0.5 + dx * 6 }, velDrag: 1.6, velTaper: -0.2, velFall: 0 }); }); };
    if (o.kind === "steep") {
      earth(o.x, o.z, 1.5, o.v * 0.12, clamp(16 + o.v * 0.12, 18, 44)); later(0.05, function () { if (!o.drawn) run(R * 0.78, clamp(o.v * 0.36, 18, 46), true); }); later(0.22, function () { earth(o.x + dx * 7, o.z + dz * 7, 1, o.v * 0.2, 20); });
      loose({ x: o.x, y: gy + 4, z: o.z, vx: dx * 14, vy: 15, vz: dz * 14, n: 60, spread: 6, what: "cabin" }); return;
    }
    // it slides, and the flame runs with it
    const go = Math.min(o.v * 0.62, 70); if (!o.drawn) later(0.08, function () { run(R * 0.74, go, true); });
    earth(o.x, o.z, clamp(o.v / 90, 0.5, 1.2), o.v * 0.3, clamp(8 + (o.sink || 6) * 0.6, 8, 22)); for (let i = 1; i < 4; i++) later(i * 0.2, function () { const d = go * i * 0.2; earth(o.x + dx * d, o.z + dz * d, 0.55, o.v * 0.25, 9); });
    loose({ x: o.x + dx * 8, y: gy + 3, z: o.z + dz * 8, vx: dx * o.v * 0.3, vy: 9, vz: dz * o.v * 0.3, n: o.cls === "small" ? 22 : 80, spread: 8, what: "cabin" });
  }
  /* THE SEA. o { x,z, dx,dz, v, sink, span, cls, soft: he set her down on it } */
  function water(o) {
    const y = CBZ.citySeaHeightAt ? +safe(function () { return CBZ.citySeaHeightAt(o.x, o.z); }, -0.48) : -0.48, k = clamp(o.span / 30, 0.35, 1.2) * (o.soft ? 0.55 : 1), dx = o.dx, dz = o.dz, sx = -dz, sz = dx, go = o.v * 0.55;
    // the wings throw it up along their whole length, the hull runs on and keeps throwing
    const wing = o.cls === "small" ? 1 : PHONE ? 2 : 4; for (let s = -1; s <= 1; s += 2) for (let i = 0; i < wing; i++) { const a = (i + 0.5) / wing * o.span * 0.5 * s; later(0.04 + i * 0.05, function () { spray(o.x + sx * a, y, o.z + sz * a, k, dx * go * 0.4 + sx * s * 5, dz * go * 0.4 + sz * s * 5, 13 * Math.sqrt(k) + o.sink * 0.35); }); }
    const run = o.soft ? 9 : 6; for (let i = 0; i < run; i++) { const t = 0.12 + i * 0.16, d = go * t * (1 - 0.32 * t); later(t, function () { spray(o.x + dx * d, y, o.z + dz * d, k * (1 - i / run * 0.6), dx * go * 0.5, dz * go * 0.5, (o.soft ? 7 : 11) * Math.sqrt(k)); if (CBZ.waterHit && i % 2 === 0) safe(function () { CBZ.waterHit(o.x + dx * d, y, o.z + dz * d, { kind: "vehicle", mass: 3000 * k * k, speed: Math.max(8, o.v * 0.3), vx: dx * go * 0.5, vz: dz * go * 0.5 }); }); }); }
    if (!o.soft) loose({ x: o.x, y: y + 3, z: o.z, vx: dx * 12, vy: 10, vz: dz * 12, n: 40, spread: 8, what: "cabin" });
  }
  function spray(x, y, z, k, vx, vz, up) {
    GP("smoke", { x: x, y: y + 0.4, z: z, n: Math.round((PHONE ? 5 : 11) * k) + 1, r: 1.8 * k, rUp: 0.5, vx: vx, vy: up, vz: vz, vr: 3.5, life: 2.9, lifeR: 0.35, size: 1.1 * Math.sqrt(k), grow: 6 * Math.sqrt(k), color: 0xeef3f5, wet: true, buoy: -7.5, drag: 0.42, turb: 0.4, op: 0.62 });
    GP("smoke", { x: x, y: y + 0.5, z: z, n: PHONE ? 1 : 3, r: 2.4 * k, vx: vx * 0.4, vy: up * 0.3, vz: vz * 0.4, vr: 1.5, life: 6.5, size: 2.4 * Math.sqrt(k), grow: 9 * Math.sqrt(k), color: 0xe6edf0, wet: true, buoy: -0.7, drag: 0.9, op: 0.2 });
  }
  /* IN THE AIR. o { x,y,z, vx,vy,vz, tank: a tank is torn, R } */
  function air(o) {
    const V = CBZ.volfx, k = o.k || 1; if (V && V.sparks) safe(function () { V.sparks(o.x, o.y, o.z, PHONE ? 20 : 46, { speed: 42, floorY: o.y - 300, life: 0.9 }); }); if (V && V.glare) safe(function () { V.glare(o.x, o.y, o.z, { r: 8 * k, peak: 0.75, hold: 0.02, tau: 0.06, col: [1, 0.86, 0.62] }); });
    // fuel mist: white, and it keeps the machine's own way for a moment
    GP("smoke", { x: o.x, y: o.y, z: o.z, n: Math.round((PHONE ? 6 : 14) * k), r: 2 * k, vx: o.vx * 0.8, vy: o.vy * 0.7, vz: o.vz * 0.8, vr: 16, life: 2.6, lifeR: 0.6, size: 0.8, grow: 6 * k, tone: 0.06, temp: 0, buoy: -0.02, drag: 1.5, op: 0.26 });
    if (o.tank) later(0.14, function () { ball(o.x + o.vx * 0.1, o.y + o.vy * 0.1, o.z + o.vz * 0.1, (o.R || 9) * 0.62, { style: "airfuel", life: 7, vel: { x: o.vx, y: o.vy, z: o.vz } }); });
    loose({ x: o.x, y: o.y, z: o.z, vx: o.vx * 0.5, vy: o.vy * 0.4 + 2, vz: o.vz * 0.5, n: Math.round((o.small ? 26 : 150)), spread: 5 * k, what: "cabin" }); bangFar(o.x, o.y, o.z, 0.9);
  }

  // ---------------------------------------------------------------- paper, insulation, cushions: one mesh, the oldest go when there are too many
  let P = null; const INK = { office: [[0.86, 0.85, 0.8], [0.8, 0.79, 0.74], [0.9, 0.9, 0.88], [0.62, 0.66, 0.7], [0.42, 0.4, 0.37]] };
  const BAG = [[0.1, 0.1, 0.11], [0.45, 0.1, 0.09], [0.16, 0.2, 0.3], [0.5, 0.42, 0.3], [0.72, 0.72, 0.7]];
  function build() {
    if (P) return P; const g = new THREE.BufferGeometry(), n = PAPER * 12; g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m._shared = true; m.name = "airfire-paper"; P = { m: new THREE.Mesh(g, m), L: [], next: 0, live: 0 }; P.m.name = "aircraft-paper"; P.m.frustumCulled = false; P.m.visible = false; P.m.userData.dynamic = true; P.m.userData.noHit = true; P.m.raycast = function () {}; for (let i = 0; i < PAPER; i++) P.L.push(null); return P;
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "airfire", order: 47, make: function () { return [build().m]; } });
  function loose(o) {
    if (o.what === "office" && o.tell && o.tell.house) return;      // (its paper and glass are the house's)
    build(); const A = root(); if (!A) return; if (P.m.parent !== A) A.add(P.m); P.m.visible = true; const n = Math.round(o.n * (PHONE ? 0.35 : 1)), C = P.m.geometry.attributes.color, e = eye(); if (Math.hypot(e.x - o.x, e.z - o.z) > 1500) return;
    for (let i = 0; i < n; i++) {
      // skin (big, white, or the airline's colour), the yellow wool behind it, seats, bags and clothes, paper; out of a house paper only
      const s = P.next, u = rnd(), kind = o.what === "office" ? 4 : u < 0.2 ? 0 : u < 0.42 ? 1 : u < 0.5 ? 2 : u < 0.66 ? 3 : 4, c = kind === 0 ? (rnd() < 0.3 ? [0.2, 0.34, 0.62] : rnd() < 0.4 ? [0.5, 0.52, 0.5] : [0.84, 0.85, 0.86]) : kind === 1 ? [0.8, 0.66 + rnd() * 0.1, 0.34] : kind === 2 ? [0.12, 0.16, 0.27] : kind === 3 ? BAG[rnd() * BAG.length | 0] : INK.office[rnd() * 5 | 0], f = 0.75 + rnd() * 0.35;
      const w = [0.22 + rnd() * rnd() * 0.75, 0.16 + rnd() * 0.4, 0.24, 0.12 + rnd() * 0.16, 0.07 + rnd() * 0.06][kind], vt = [7 + rnd() * 7, 1.6 + rnd() * 1.6, 22, 9 + rnd() * 8, 0.8 + rnd() * rnd() * 2.2][kind]; P.next = (P.next + 1) % PAPER; if (!P.L[s] || P.L[s].lies) P.live++;
      P.L[s] = { x: o.x + sr() * o.spread, y: o.y + sr() * o.spread * 0.6, z: o.z + sr() * o.spread, vx: (o.vx || 0) * (0.3 + rnd()) + sr() * 5, vy: (o.vy || 0) * (0.3 + rnd()) + rnd() * 3, vz: (o.vz || 0) * (0.3 + rnd()) + sr() * 5, vt: vt, a: rnd() * 6.3, b: rnd() * 6.3, wa: sr() * (vt > 6 ? 9 : 5), wb: sr() * 3, w: w, l: w * (kind === 2 ? 1.25 : kind === 4 ? 1.4 : 0.7 + rnd() * rnd() * 2.6), cut: kind < 2 ? 0.25 + rnd() * 0.75 : 1, t: rnd() * 6, g: -1e9, gt: 0, lies: false };
      for (let k = 0; k < 12; k++) C.setXYZ(s * 12 + k, c[0] * f, c[1] * f, c[2] * f);
    } C.needsUpdate = true;
  }
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = [0, 1, 2, 3].map(function () { return new THREE.Vector3(); }), _n = new THREE.Vector3(), T = [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2];
  function stepLoose(dt) {
    if (!P || !P.live) return; const w = wind(), A = P.m.geometry.attributes.position.array, N = P.m.geometry.attributes.normal.array; let live = 0;
    for (let i = 0; i < PAPER; i++) {
      const s = P.L[i]; if (!s || s.lies) continue; live++; s.t += dt; const am = Math.min(2.8, 6 / s.vt), hz = 1.5 + (i % 7) * 0.24, ph = s.t * hz + i, sw = Math.sin(ph) * am, rx = s.vx - w.x - sw * (i & 1 ? 1 : 0.5), ry = s.vy, rz = s.vz - w.z - sw * (i & 1 ? 0.5 : -1), sp = Math.sqrt(rx * rx + ry * ry + rz * rz), k = 1 / (1 + 9.8 * sp / (s.vt * s.vt) * dt); s.vx += rx * (k - 1); s.vz += rz * (k - 1); s.vy = (s.vy - 9.8 * dt) * k;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const tw = Math.min(1, sp * 0.3 + 0.35); s.b += s.wb * dt * tw; if (s.vt > 4 || sp > 9) s.a += s.wa * dt * tw; else { const to = Math.sin(ph + 0.9) * 0.85; s.a += (to - s.a) * Math.min(1, dt * 5); }      // (what is light swings from side to side as it sinks, what is heavy tumbles)
     
      if ((s.gt -= dt) <= 0) { s.gt = s.y - s.g > 12 ? 0.6 : 0.12 + (i % 7) * 0.01; s.g = ground(s.x, s.z, s.y + 1); if (CBZ.cityWaterAt && CBZ.cityWaterAt(s.x, s.z)) s.g = Math.max(s.g - 0.5, -0.45); } if (s.y < s.g + 0.03) { s.y = s.g + 0.03; s.lies = true; s.a = sr() * 0.12; live--; }
      _e.set(s.a, s.b, 0, "YXZ"); _q.setFromEuler(_e); _p[0].set(-s.w, 0, -s.l); _p[1].set(s.w * s.cut, s.w * 0.25, -s.l); _p[2].set(s.w, 0, s.l * s.cut); _p[3].set(-s.w, s.w * 0.25, s.l); for (let j = 0; j < 4; j++) _p[j].applyQuaternion(_q); _n.set(0, 1, 0).applyQuaternion(_q);
      for (let j = 0; j < 12; j++) { const q = _p[T[j]], o = (i * 12 + j) * 3, f = j < 6 ? -1 : 1; A[o] = q.x + s.x; A[o + 1] = q.y + s.y; A[o + 2] = q.z + s.z; N[o] = _n.x * f; N[o + 1] = _n.y * f; N[o + 2] = _n.z * f; }
    } P.live = live; P.m.geometry.attributes.position.needsUpdate = true; P.m.geometry.attributes.normal.needsUpdate = true;
  }

  // WHAT FALLS WITH NOBODY FLYING IT has a house in its way as well, and that house is made ready as for anybody (key: whoever falls, dt: its step)
  function ahead(key, p, vx, vy, vz, span, fus, dt) {
    const S = CBZ.structure; if (!S || !S.airAhead || (key._aheadT = (key._aheadT || 0) - dt) > 0) return; key._aheadT = 0.1; const v = Math.hypot(vx, vy, vz); if (v < 28) return;
    safe(function () { S.airAhead(p.x, p.y, p.z, vx / v, vy / v, vz / v, { v: v, span: span, fus: fus, roll: 0 }); });
  }

  // ---------------------------------------------------------------- the smoke that stands there: whoever burns says so every step (airbreak.js stepSite)
  const COL = new Map(); let plume = null, tried = false;
  function column(key, x, y, z, w) {
    const S = CBZ.structure; if (S && S.smoke && (!CBZ.game || CBZ.game.mode === "city")) { if (w > 0) S.smoke(key, { x: x, y: y, z: z, w: w, kind: 2, h: 45 + 65 * w }); else S.smoke(key, null); return true; }      // (one volume for every fire there is: city/structural.js)
    if (!(w > 0)) { COL.delete(key); return !!plume; } let c = COL.get(key); if (!c) COL.set(key, c = { x: x, y: y, z: z, w: w, kind: 2, t: 0 }); c.x = x; c.y = y; c.z = z; c.w = w; c.t = 0; return !!plume || !tried; }
  function stepColumn(dt) {
    if (!plume) { if (!COL.size || tried) return; tried = true; if (CBZ.smokePlumes && CBZ.scene) plume = safe(function () { return CBZ.smokePlumes.create(CBZ.scene); }, null); if (!plume) return; } if (CBZ.scene && plume.mesh.parent !== CBZ.scene) CBZ.scene.add(plume.mesh);
    if (!COL.size && !plume.mesh.visible) return; const L = []; COL.forEach(function (c, k) { if ((c.t += dt) > 1) COL.delete(k); else L.push(c); }); const w = wind(), l = Math.hypot(w.x, w.z) || 1; plume.update(dt, L, w.x / l, w.z / l, w.l, 0.85);
  }
  function step(dt) { dt = Math.min(dt || 0, 0.05); for (let i = LATER.length - 1; i >= 0; i--) if ((LATER[i].t -= dt) <= 0) { const f = LATER[i].f; LATER.splice(i, 1); safe(f); } stepLoose(dt); stepWounds(dt); stepVents(dt); stepColumn(dt); }
  function reset() { WOUND.forEach(function (h) { column(h, 0, 0, 0, 0); }); WOUND.length = VENT.length = 0; LATER.length = 0; COL.clear(); if (P) { for (let i = 0; i < PAPER; i++) P.L[i] = null; P.live = 0; P.m.geometry.attributes.position.array.fill(0); P.m.geometry.attributes.position.needsUpdate = true; P.m.visible = false; if (P.m.parent) P.m.parent.remove(P.m); } if (plume) { plume.dispose(); plume = null; } tried = false; }
  if (CBZ.onUpdate) CBZ.onUpdate(33.72, step);
  CBZ.airFire = { strike: strike, ground: groundFire, water: water, air: air, loose: loose, column: column, ahead: ahead, ball: ball, cloudR: cloudR, step: step, reset: reset, stats: function () { return { later: LATER.length, loose: P ? P.live : 0, columns: COL.size, burning: WOUND.length, plume: !!plume }; } };
})();
