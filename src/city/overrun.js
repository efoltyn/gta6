/* ============================================================
   city/overrun.js — A HULL MEETS A CAR: OVER IT, OR INTO IT.

   Your tank, the army's (city/armyrealm.js), a lorry that is no car of the
   street (city/warlorry.js). They used to throw every car about and scale it
   flat as a picture. Now sixty tonnes on tracks go up: the hull is a stiff
   beam on two tracks with a belly between them, resting on whatever of the car
   is under it. The car carries it and gives way, place by place
   (car._parts.press, crashphys.js PRESS), so the nose rises, the roof comes
   down, the hull rolls level over it and drops off the far side; the metal is
   city/crashdeform.js's. Whoever has not got out is dead when the roof meets
   the seats. What a hull cannot climb (a bus; anything, for a lorry on wheels)
   it runs into by the law two cars crash by (vehicles.js carLaw).

     CBZ.overrun.step(H, dt) -> H.ride { y, p, r }: how far up, nose up, +x side up
        H = { pos, heading, v, w (turning, rad/s), kg, W, L, tracked, self, own, ride }   it changes H.v
     CBZ.overrun.lay(group, ride)   the group, standing on the ground, onto it
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.crashPhys) return;
  const CP = CBZ.crashPhys, Q = CP.PRESS, G9 = 9.81, NS = 9, BELLY = 0.42, FLAT = 0.34, RISE = 0.75;
  const Z = [new Float32Array(NS), new Float32Array(NS), new Float32Array(NS)], REST = [{ h: 0, p: 0 }, { h: 0, p: 0 }, { h: 0, p: 0 }];
  const _A = { m: 1, I: 1, x: 0, z: 0, vx: 0, vz: 0, w: 0, low: 0 }, _s = { pen: 0, nx: 0, nz: 0, own: 1, px: 0, pz: 0 };
  let _hb = null, _cb = null;
  // the underside of a hull along it: flat on the ground, and up to its idlers at both ends
  const under = (s, L) => Math.max(0, Math.abs(s) - FLAT * L) * RISE;
  const seen = (p, r) => { const c = CBZ.camera && CBZ.camera.position; return !!c && (p.x - c.x) * (p.x - c.x) + (p.z - c.z) * (p.z - c.z) < r * r; };
  function newRide() { return { y: 0, p: 0, r: 0, vy: 0, vp: 0, vr: 0, up: false, t: 0, near: [], on: 0 }; }

  // whom it can reach in the next moment
  function look(H, R, law) {
    const cars = CBZ.cityCars || [], v = Math.abs(H.v), far = H.L / 2 + 3 + v * 0.8; R.near.length = 0;
    for (let i = 0; i < cars.length && R.near.length < 8; i++) {
      const c = cars[i]; if (!c || !c.pos || c === H.self) continue; const dx = c.pos.x - H.pos.x, dz = c.pos.z - H.pos.z, r = far + ((c.dims && c.dims.length) || 5) / 2;
      if (dx * dx + dz * dz > r * r || Math.abs((c.pos.y || 0) - H.pos.y) > 2.4 || !law.solid(c) || c._heldBy || (CBZ.landingCraft && CBZ.landingCraft.onDeck && CBZ.landingCraft.onDeck(c, H))) continue;
      R.near.push(c);
    }
  }
  function climbs(H, c, law, d) {
    const G = c._parts && c._parts.press; if (G && G[10] < 0.6) return true;                    // (it is a sheet on the road by now)
    return !!H.tracked && law.kg(c) < H.kg * 0.14 && (d.height || 1.5) < 2.9;
  }
  // still the same time over it
  const on = (c, R, now) => c._under === R && now - (c._overAt || 0) < 700;
  const gridOf = (c, d) => { const P = CP.partsOf(c); return P.press || (P.press = Q.fresh(d.length || 4.6, d.height || 1.5)); };

  function step(H, dt) {
    const law = CBZ.carLaw, R = H.ride || (H.ride = newRide()); if (!law || !(dt > 0)) return R; dt = Math.min(dt, 0.05);
    if ((R.t -= dt) <= 0) { R.t = 0.12; look(H, R, law); }
    if (!R.near.length && !R.up) return R;
    if (!_hb) { _hb = law.VC.box(); _cb = law.VC.box(); }
    const s = Math.sin(H.heading), k = Math.cos(H.heading), W = H.W, L = H.L, half = W / 2 - 0.32, now = CBZ.now || 0; let any = false;
    for (let l = 0; l < 3; l++) for (let i = 0; i < NS; i++) Z[l][i] = 0;
    for (let n = 0; n < R.near.length; n++) {
      const c = R.near[n]; if (!c.group || !c.group.parent || !law.solid(c)) continue; const d = law.dims(c);
      law.VC.setCarBox(_hb, H.pos.x, H.pos.z, H.heading, W / 2, L / 2); law.box(c, _cb);
      const pen = law.VC.sat(_hb, _cb, false, 0, 0, _s);
      if (pen <= 0) {
        if (c._under === R) { c._under = null; if (c._press) crunch(H, c, d, true); }
        // half a second off: its panels are opened for it, so that the first metre is seen
        else if (H.tracked && Math.abs(H.v) > 0.5 && !c._parts && seen(c.pos, 60) && ahead(H, c, s, k, L) && climbs(H, c, law, d)) { gridOf(c, d); CBZ.carDents && CBZ.carDents.show(c); }
        continue;
      }
      const nx = -_s.nx, nz = -_s.nz; law.VC.contact(_hb, _cb, _s.nx, _s.nz, _s.own, _s);                                             // hull -> car
      const vx = s * H.v + H.w * (_s.pz - H.pos.z), vz = k * H.v - H.w * (_s.px - H.pos.x), into = vx * nx + vz * nz;
      _A.m = H.kg; _A.I = CP.yawI(H.kg, W, L); _A.x = H.pos.x; _A.z = H.pos.z; _A.vx = s * H.v; _A.vz = k * H.v; _A.w = H.w || 0;
      const F = H.tracked ? CP.HULL : CP.faceOf("truck", "front", 0);
      if (!on(c, R, now) && !(into > 0.4 && climbs(H, c, law, d))) {
        // it is run into, or it runs into us: the lighter one makes room
        const o = law.meet(_A, _hb, c, nx, nz, _s.px, _s.pz, F, 1, H.own); if (o) H.v += (o.ax - _A.vx) * s + (o.az - _A.vz) * k;
        const m = law.kg(c); law.shift(c, nx * pen * H.kg / (H.kg + m), nz * pen * H.kg / (H.kg + m), dt); continue;
      }
      if (!on(c, R, now)) {
        c._under = R; c._kept = true; c._crunch = 0; c._crunchT = 0;
        if (!(c._overAt > now - 4000)) law.meet(_A, _hb, c, nx, nz, _s.px, _s.pz, F, 0.3, H.own);     // (the track takes hold and climbs: most of the blow goes up, not along)
        law.overrun(c, H.own);
      }
      c._overAt = now; any = true; press(H, R, c, d, law, s, k, half, dt);
      law.hold(c, dt);
    }
    ride(H, R, any, half, dt);
    return R;
  }
  function ahead(H, c, s, k, L) { const f = ((c.pos.x - H.pos.x) * s + (c.pos.z - H.pos.z) * k) * Math.sign(H.v), u = Math.abs((c.pos.x - H.pos.x) * k - (c.pos.z - H.pos.z) * s); return f > 0 && f < L / 2 + 3 + Math.abs(H.v) && u < H.W / 2 + 2; }

  // what of this car is under the hull: how high it carries (Z), and how far it goes down now
  function press(H, R, c, d, law, s, k, half, dt) {
    const G = gridOf(c, d), W = d.width || 1.9, L = d.length || 4.6, hc = c.heading || 0, cs = Math.sin(hc), ck = Math.cos(hc), tp = Math.tan(R.p), tr = Math.tan(R.r), top = d.height || 1.5;
    const low = Math.max(0.36, Math.min(0.75, 0.4 * Math.pow(60000 / H.kg, 0.25) * Math.pow(law.kg(c) / 1400, 0.3))), rate = 1 - Math.exp(-dt * 4), wide = H.W / 2 + Math.max(0.15, L / 12 - 0.03); let down = 0;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 3; i++) {
      const x = (i / 2 - 0.5) * W * 0.96, z = (j / 6 - 0.5) * L * 0.98, dx = c.pos.x + x * ck + z * cs - H.pos.x, dz = c.pos.z - x * cs + z * ck - H.pos.z, f = dx * s + dz * k, u = dx * k - dz * s;
      if (Math.abs(f) > H.L * 0.5 || Math.abs(u) > wide) continue;
      // (under the belly it lies on a broad plate, not on two narrow tracks: it holds longer, and more of it is left)
      const mid = Math.abs(u) < half - 0.6, lo = mid ? low + 0.12 : low, at = Math.max(lo, R.y + f * tp + u * tr + under(f, H.L) + (mid ? BELLY : 0)), g = j * 3 + i, was = G[g]; if (was <= lo) continue;
      let to = was; const tall = Math.max(0, was - 0.8);
      // (the pillars go at once; the body under them holds a moment, and that is what lifts the hull)
      if (was > at) to = Math.max(at, was - dt * (mid ? 0.7 : 1.1) - dt * 5 * tall); if (was > at - 0.07) to = Math.min(to, was - (was - lo - tall) * rate * (mid ? 0.5 : 1) - tall * 12 * dt - dt * 0.1);
      if ((to = Math.max(lo, to)) < was - 0.0005) { G[g] = Math.round(to * 1000) / 1000; down += was - G[g]; }
    }
    for (let l = 0; l < 3; l++) for (let i = 0; i < NS; i++) {
      const u = (l - 1) * half, f = (i / (NS - 1) - 0.5) * H.L * 0.96, dx = H.pos.x + u * k + f * s - c.pos.x, dz = H.pos.z - u * s + f * k - c.pos.z, x = dx * ck - dz * cs, z = dx * cs + dz * ck;
      if (Math.abs(x) > W / 2 + 0.1 || Math.abs(z) > L / 2 + 0.05) continue; const y = Q.at(G, x, z, W, L); if (y > Z[l][i]) Z[l][i] = y;
    }
    if (!(down > 0)) return;
    // (a hundred and sixty kilojoules to fold a saloon flat: a tank at a walk feels it, at speed it does not)
    const E = down / 21 / Math.max(0.5, top - low) * 160 * Math.max(1, law.kg(c) / 1400), v = Math.abs(H.v); if (v > 0.05) H.v -= Math.sign(H.v) * Math.min(v * 0.5, E / (H.kg / 1000 * Math.max(0.8, v)));
    R.work = (R.work || 0) + E; harm(H, c, d, G, law, W, L, top); c._crunch = (c._crunch || 0) + down; c._crunchT -= dt; if (c._crunchT <= 0 && c._crunch > 0.9) crunch(H, c, d, false);
  }
  // what goes with it, once each
  function harm(H, c, d, G, law, W, L, top, why) {
    const P = c._parts, C = c._press || (c._press = { in: 0, motor: 0 }); let shown = false;
    P.roof = Math.max(P.roof, Math.min(1, 1 - G[10] / top)); 
    for (let i = 0; i < 4; i++) if (P.rub[i] < 1 && Q.at(G, (i & 1 ? -1 : 1) * W * 0.42, (i & 2 ? -1 : 1) * L * 0.3, W, L) < 0.62) { P.rub[i] = 1; P.cam[i] = 0.6; c._flats = (c._flats | 0) | 1 << i; P.flats = c._flats; shown = true; }
    const f = Math.min(G[18], G[19], G[20]), b = Math.min(G[0], G[1], G[2]);
    if (f < 0.62 && (P.lamps & 3) !== 3) { P.lamps |= 3; shown = true; } if (b < 0.62 && (P.lamps & 12) !== 12) { P.lamps |= 12; shown = true; }
    if (G[10] < top * 0.7 && P.mirrors !== 3) { P.mirrors = 3; P.gap = 1; shown = true; }
    if (!C.in && Math.min(G[7], G[10], G[13]) < top * 0.6) { C.in = 1; law.inside(c, H.own, why); }
    if (!C.motor && (law.rear(c) ? b : f) < 0.6) { C.motor = 1; P.cool = 1; P.oil = Math.max(P.oil, 0.8); law.motor(c); shown = true; }
    if (!C.tank && b < 0.55) { C.tank = 1; P.fuel = Math.max(P.fuel, 0.6); shown = true; }
    if (shown) law.show(c);
  }
  // heard, and seen: glass, sparks, the dust off it. (cityCarImpact is also how the others are told, net/netseen.js: they get the car as it is now)
  function crunch(H, c, d, last) {
    c._crunchT = 0.32; const big = Math.min(1, c._crunch / 4); c._crunch = 0; const y = (c.group.position.y || 0) + (c._parts.press ? c._parts.press[10] : 0.6), P = CBZ.player && CBZ.player.pos, dist = P ? Math.hypot(P.x - c.pos.x, P.z - c.pos.z) : 60;
    if (CBZ.cityCarImpact && (last || (c._crunchN = (c._crunchN || 0) + 1) < 5)) CBZ.cityCarImpact(c, { x: c.pos.x, y: y, z: c.pos.z }, { x: 0, y: -1, z: 0 }, 4.4, { r: 0.6, depth: 0.05 });
    if (last) return;
    if (CBZ.carAudio && CBZ.carAudio.crash) CBZ.carAudio.crash(3 + 5 * big, H.own ? null : { dist: dist });
    if (dist < 70) { if (CBZ.bulletImpact) CBZ.bulletImpact({ x: c.pos.x, y: y, z: c.pos.z }, { x: 0, y: 1, z: 0 }, { kind: "spark", power: 1 }); if (CBZ.cityDustKick) CBZ.cityDustKick(c.pos.x, y * 0.5, c.pos.z, 0.4 + big * 0.5); }
    if (CBZ.shake && dist < 25) CBZ.shake(H.own ? 0.12 + 0.2 * big : 0.25 * big * (1 - dist / 25));
  }

  /* HOW IT LIES. On each track and on the belly: the line over everything under it that carries its middle, that is, of all
     pairs of points before and behind the middle the one that lies highest there. Then the two tracks (or the belly, if the
     car is between them) hold it, and it gets there with its own weight: up as fast as it is pushed, down no faster than it falls. */
  function rest(l, L, off) {
    const q = REST[l], z = Z[l], m = (NS - 1) / 2, st = L * 0.96 / (NS - 1); q.h = -1; q.p = 0;
    for (let i = 0; i <= m; i++) for (let j = m; j < NS; j++) {
      const a = (i - m) * st, b = (j - m) * st, ya = z[i] - under(a, L) - off, yb = z[j] - under(b, L) - off, h = i === j ? ya : ya + (yb - ya) * -a / (b - a), p = i === j ? 0 : (yb - ya) / (b - a);
      if (h > q.h + 1e-4) { q.h = h; q.p = p; } else if (h > q.h - 1e-4 && Math.abs(p) < Math.abs(q.p)) q.p = p;
    }
    return q;
  }
  function ride(H, R, any, half, dt) {
    let y = 0, p = 0, r = 0;
    if (any) {
      const a = rest(0, H.L, 0), b = rest(1, H.L, BELLY), c = rest(2, H.L, 0), t = (Math.max(0, a.h) + Math.max(0, c.h)) / 2; r = Math.atan((Math.max(0, c.h) - Math.max(0, a.h)) / (2 * half));
      if (b.h > t) { y = b.h; p = Math.atan(b.p); r *= 0.5; } else { y = t; p = Math.atan((a.p + c.p) / 2); }
    }
    const f = R.vy, g = -G9 * 1.1, sp = (x, v, to) => (to - x) * 110 - v * 19;
    R.vy += Math.max(g, sp(R.y, R.vy, y)) * dt; R.y += R.vy * dt; const q = G9 * 3 / H.L, lim = (x) => x < -q ? -q : x > 3 * q ? 3 * q : x;
    R.vp += lim(sp(R.p, R.vp, p)) * dt; R.p += R.vp * dt; R.vr += lim(sp(R.r, R.vr, r)) * dt; R.r += R.vr * dt;
    if (R.y < 0) { R.y = 0; R.vy = 0; }
    if (f < -0.9 && R.vy > f * 0.6 && H.own && CBZ.shake) CBZ.shake(Math.min(0.6, -f * 0.22));                  // (down off it)
    H.v -= G9 * Math.sin(R.p) * 0.5 * dt;
    R.up = any || R.y > 0.004 || Math.abs(R.p) > 0.002 || Math.abs(R.r) > 0.002 || Math.abs(R.vy) > 0.02; if (!R.up) R.y = R.p = R.r = R.vy = R.vp = R.vr = 0;
  }
  function lay(g, R) { if (!R || !R.up) return; g.position.y += R.y; if (g.rotation.order !== "YXZ") g.rotation.order = "YXZ"; g.rotation.x -= R.p; g.rotation.z += R.r; }

  /* SOMETHING FALLS ON A CAR: a = [x0, x1, y0, z0, z1] of it, its kilos and how fast it comes down. The car's share of its
     weight goes into the roof where it lies, by the same hundred and sixty kilojoules a saloon takes to fold flat: a hand
     of bricks dents it, a storey flattens it. True: it is flat. */
  function fall(c, a, kg, v) {
    const law = CBZ.carLaw; if (!law || !law.solid(c)) return false;
    const d = law.dims(c), W = d.width || 1.9, L = d.length || 4.6, top = d.height || 1.5, G = gridOf(c, d), hc = c.heading || 0, cs = Math.sin(hc), ck = Math.cos(hc), at = [], low = 0.4;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 3; i++) { const x = (i / 2 - 0.5) * W * 0.96, z = (j / 6 - 0.5) * L * 0.98, X = c.pos.x + x * ck + z * cs, Y = c.pos.z - x * cs + z * ck; if (X > a[0] - 0.4 && X < a[1] + 0.4 && Y > a[3] - 0.4 && Y < a[4] + 0.4) at.push(j * 3 + i); }
    if (!at.length) return false;
    const m = kg * Math.min(1, W * L * at.length / 21 / Math.max(0.5, (a[1] - a[0]) * (a[4] - a[3]))), cap = 160 * Math.max(1, law.kg(c) / 1400) / 21 / Math.max(0.5, top - low); let E = m / 1000 * (0.5 * v * v + 9.81 * 0.4), down = 0;
    for (let n = 0; n < 4 && E > 0.2; n++) { const each = E / at.length / cap; for (const g of at) { const to = Math.max(low, G[g] - each), s = G[g] - to; G[g] = Math.round(to * 1000) / 1000; down += s; E -= s * cap; } }
    if (!(down > 0.02)) return false;
    const keep = law.kg(c) / (law.kg(c) + m); c.v = (c.v || 0) * keep; c.vx = (c.vx || 0) * keep; c.vz = (c.vz || 0) * keep;
    if (down > 0.4) law.show(c); harm(_fell, c, d, G, law, W, L, top, "crushed by a falling building"); c._crunch = (c._crunch || 0) + down; crunch(_fell, c, d, false);
    return G[10] < 0.8;
  }
  const _fell = { own: false };

  CBZ.overrun = { step: step, lay: lay, fall: fall };
})();
