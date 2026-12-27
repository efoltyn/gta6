/* ============================================================
   modes/surv_fire.js: THE FIRE ENGINE, AND WATER ON THE FIRE.

   Fires on this island burned until they were done. Three of the hundred now
   have turnout gear and an engine at the kerb by the camp, and they go to
   what is burning (systems/wildfire.js sources: houses, cars, trees):

     into the cab, down the streets with the siren, as near as a street goes;
     down backward off the step; one to the pump panel, one takes the nozzle
     and walks out with it while the hose pays off the engine behind him, one
     comes along behind him carrying the weight of it;
     he plants his feet and opens it; the water leaves at a speed and falls
     like anything thrown, on to the highest floor that is alight; that floor
     goes back to a smoulder and out, then the next one down
     (wildfire.drench), then the next thing within reach of the hose;
     and when it is out, he walks the hose back in.

   And when nothing is alight they go to whoever is caught under something
   (survivorlife.js traps), get down round him and dig, faster than anybody.

   Nothing here puts a fire out by being near it. If the hose cannot reach, or
   the smoke turns on them, or the sea comes, it burns.

   THE HOSE is the path he walked: a flat line of points in the street, drawn
   as one tube that is rebuilt while it moves. THE JET is a ballistic arc: the
   solid part of it one tapering tube, the broken part of it drops flying the
   same arc, and mist where it lands.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const clamp = C.clamp, smooth = C.smooth, MV = () => CBZ.moves, WF = () => CBZ.wildfire;
  const PHONE = CBZ.deviceClass === "phone";
  const F = CBZ.survFire = { T: null, crew: [], state: "off", t: 0, fire: null, wait: 0, out: 0 };
  const REACH = 44, PZ = 1.13, OZ = 1.385;                      // metres of hose; the pump panel along the body, the outlet on it

  /* ---- the hose --------------------------------------------------------------- */
  const HN = PHONE ? 44 : 64, HS = 6, HR = 0.034;
  const H = { trail: [], mesh: null, side: 1, dirty: 0, full: 0, held: false, tip: { x: 0, y: 0, z: 0 } };
  const _q = { x: 0, z: 0 }, _t = { x: 0, z: 0 }, _p = new THREE.Vector3(), _r = new THREE.Vector3(), _l = new THREE.Vector3();
  function hoseMesh() {
    const g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(HN * HS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(HN * HS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < HN - 1; i++) for (let k = 0; k < HS; k++) { const a = i * HS + k, b = i * HS + (k + 1) % HS; idx.push(a, a + HS, b, b, a + HS, b + HS); }
    g.setIndex(idx); g.setDrawRange(0, 0);
    const m = new THREE.Mesh(g, CBZ.cmat ? CBZ.cmat(0xd9b321) : new THREE.MeshLambertMaterial({ color: 0xd9b321 }));
    m.frustumCulled = false; m.visible = false; m.castShadow = true;
    return m;
  }
  const L3 = [];                                                 // the line in three dimensions, reused
  for (let i = 0; i < HN; i++) L3.push(new THREE.Vector3());
  function outlet(out) { F.T.at(H.side * (F.T.hw + 0.15), OZ, _q); out.set(_q.x, F.T.car.group.position.y + 1.0, _q.z); return out; }
  /* pump -> down to the road -> the way he walked -> up into two pairs of hands.
     `hands` = [backup's, nozzle's] world points, or null when it lies there. */
  function drawHose(hands) {
    const tr = H.trail, m = H.mesh; if (!m) return;
    if (tr.length < 2) { m.visible = false; return; }
    m.visible = true;
    let len = 0; for (let i = 1; i < tr.length; i++) len += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].z - tr[i - 1].z);
    const rise = hands ? 3.2 : 0, run = Math.max(0.5, len - rise * 0.55), tail = hands ? 3 : 0, body = HN - 4 - tail;
    outlet(L3[0]);
    // a bend out of the coupling and down
    F.T.at(H.side * (F.T.hw + 0.42), OZ, _q); L3[1].set(_q.x, L3[0].y - 0.12, _q.z);
    F.T.at(H.side * (F.T.hw + 0.60), OZ, _q); L3[2].set(_q.x, (L3[0].y + C.ground(_q.x, _q.z)) * 0.42, _q.z);
    F.T.at(H.side * (F.T.hw + 0.66), OZ, _q); L3[3].set(_q.x, C.ground(_q.x, _q.z) + HR, _q.z);
    let seg = 1, at = 0, sl = Math.hypot(tr[1].x - tr[0].x, tr[1].z - tr[0].z);
    for (let i = 0; i < body; i++) {
      const s = run * (i + 1) / body;
      while (seg < tr.length - 1 && at + sl < s) { at += sl; seg++; sl = Math.hypot(tr[seg].x - tr[seg - 1].x, tr[seg].z - tr[seg - 1].z); }
      const u = clamp((s - at) / (sl || 1), 0, 1), a = tr[seg - 1], b = tr[seg];
      let x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u;
      // slack lies in curves; the water in it pulls it straight
      const w = (0.16 - 0.12 * H.full) * Math.sin(s * 1.35 + 0.6) * Math.min(1, (run - s) / 1.5) * Math.min(1, s / 1.2);
      x += -(b.z - a.z) / (sl || 1) * w; z += (b.x - a.x) / (sl || 1) * w;
      L3[4 + i].set(x, C.ground(x, z) + HR, z);
    }
    if (hands) {
      const a = L3[3 + body], b = hands[0] || hands[1], n = hands[1];
      L3[4 + body].set((a.x + b.x) / 2, Math.min(a.y + 0.22, b.y), (a.z + b.z) / 2);
      L3[5 + body].copy(b); L3[6 + body].copy(n);
    }
    const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, R = HR * (0.72 + 0.28 * H.full);
    for (let i = 0; i < HN; i++) {
      const a = L3[Math.max(0, i - 1)], b = L3[Math.min(HN - 1, i + 1)];
      let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z; const q = Math.hypot(tx, ty, tz) || 1; tx /= q; ty /= q; tz /= q;
      let sx = tz, sz = -tx; const sm = Math.hypot(sx, sz); if (sm < 0.05) { sx = 1; sz = 0; } else { sx /= sm; sz /= sm; }
      const ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx;    // t x s, up when it lies flat
      const c = L3[i];
      for (let k = 0; k < HS; k++) {
        const an = k / HS * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an), nx = sx * cs + ux * sn, ny = uy * sn, nz = sz * cs + uz * sn, j = i * HS + k;
        P.setXYZ(j, c.x + nx * R, c.y + ny * R, c.z + nz * R); N.setXYZ(j, nx, ny, nz);
      }
    }
    P.needsUpdate = N.needsUpdate = true;
    m.geometry.setDrawRange(0, (HN - 1) * HS * 6);
  }
  // he walks, it pays out; he walks back along it, it comes in
  function pay(x, z) {
    const tr = H.trail, n = tr.length;
    for (let i = 0; i < n - 3; i++) if (Math.hypot(tr[i].x - x, tr[i].z - z) < 0.9) { tr.length = i + 1; break; }
    const e = tr[tr.length - 1];
    if (!e || Math.hypot(e.x - x, e.z - z) > 0.85) tr.push({ x, z });
    H.dirty = 0;
  }
  function hoseLen() { let l = 0; const tr = H.trail; for (let i = 1; i < tr.length; i++) l += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].z - tr[i - 1].z); return l; }

  /* ---- the nozzle and what comes out of it ------------------------------------------- */
  const DN = PHONE ? 60 : 120, CN = 16, CS = 5, G = 9.8;
  const J = { on: 0, t: 0, v: 20, el: 0.2, T: 1, d: 10, drops: null, core: null, nozzle: null, p: new THREE.Vector3(), yaw: 0, hit: new THREE.Vector3(), mist: 0, rnd: [] };
  function jetMeshes(root) {
    const B = C.build();
    B.cyl(0.034, 0.16, 0, 0, 0.08, 0x23262a, Math.PI / 2); B.cyl(0.045, 0.05, 0, 0, 0.02, 0xc9a227, Math.PI / 2);
    B.cyl(0.040, 0.12, 0, 0, 0.24, 0x3a3f45, Math.PI / 2); B.cyl(0.052, 0.05, 0, 0, 0.32, 0x9b1c1c, Math.PI / 2);
    B.box(0.028, 0.11, 0.035, 0, -0.075, 0.09, 0x23262a, 0.25); B.box(0.055, 0.02, 0.02, 0, 0.065, 0.13, 0xc9a227); for (const s of [-1, 1]) B.box(0.008, 0.06, 0.02, s * 0.026, 0.04, 0.13, 0xc9a227);
    J.nozzle = B.mesh(); J.nozzle.visible = false; root.add(J.nozzle);
    const w = new THREE.MeshLambertMaterial({ color: 0xdde9ee, transparent: true, opacity: 0.62, depthWrite: false });
    J.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 4), w, DN); J.drops.frustumCulled = false; J.drops.visible = false; J.drops.castShadow = false; root.add(J.drops);
    const g = new THREE.BufferGeometry(), idx = [], col = new Float32Array(CN * CS * 4);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(CN * CS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(CN * CS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < CN; i++) for (let k = 0; k < CS; k++) { const j = (i * CS + k) * 4; col[j] = col[j + 1] = col[j + 2] = 1; col[j + 3] = 0.92 * Math.pow(1 - i / (CN - 1), 0.8); }
    g.setAttribute("color", new THREE.BufferAttribute(col, 4));
    for (let i = 0; i < CN - 1; i++) for (let k = 0; k < CS; k++) { const a = i * CS + k, b = i * CS + (k + 1) % CS; idx.push(a, a + CS, b, b, a + CS, b + CS); }
    g.setIndex(idx);
    J.core = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xe6f0f4, vertexColors: true, transparent: true, depthWrite: false })); J.core.frustumCulled = false; J.core.visible = false; root.add(J.core);
    J.rnd.length = 0;
    for (let i = 0; i < DN; i++) { const h = CBZ.hash01 || (() => 0.5); J.rnd.push({ f: h(i, 3, 0x1f), a: h(i, 7, 0x2f) * Math.PI * 2, r: Math.sqrt(h(i, 9, 0x3f)), s: 0.7 + 0.6 * h(i, 5, 0x4f) }); }
  }
  // the low arc that lands on it, or more pressure until there is one
  function solve(d, h) {
    let v = 19;
    for (let i = 0; i < 6; i++, v += 2.5) { const q = v * v * v * v - G * (G * d * d + 2 * h * v * v); if (q > 0) { J.v = v; J.el = Math.atan((v * v - Math.sqrt(q)) / (G * d)); J.T = d / (v * Math.cos(J.el)); return true; } }
    J.v = v; J.el = Math.PI / 4; J.T = d / (v * Math.cos(J.el)); return false;
  }
  const _m = new THREE.Matrix4(), _qt = new THREE.Quaternion(), _sc = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _dir = new THREE.Vector3(), _c = new THREE.Vector3();
  function jetTick(dt) {
    if (!J.drops) return;
    const live = J.on > 0.01;
    J.drops.visible = J.core.visible = live;
    if (!live) return;
    J.t += dt;
    const sx = Math.sin(J.yaw), sz = Math.cos(J.yaw), vh = J.v * Math.cos(J.el) * J.on, vy = J.v * Math.sin(J.el) * J.on, rx = -sz, rz = sx, TT = J.T * J.on;
    const P = J.core.geometry.attributes.position, N = J.core.geometry.attributes.normal;
    for (let i = 0; i < CN; i++) {
      const u = i / (CN - 1), t = TT * 0.72 * u, x = J.p.x + sx * vh * t, z = J.p.z + sz * vh * t, y = J.p.y + vy * t - G * t * t / 2, ey = vy - G * t, q = Math.hypot(vh, ey) || 1;
      const ux = -sx * ey / q, uy = vh / q, uz = -sz * ey / q, r = 0.017 + 0.10 * u * u + 0.006 * Math.sin(J.t * 31 - i * 1.7) * u;
      for (let k = 0; k < CS; k++) { const a = k / CS * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = rx * c + ux * s, ny = uy * s, nz = rz * c + uz * s, j = i * CS + k; P.setXYZ(j, x + nx * r, y + ny * r, z + nz * r); N.setXYZ(j, nx, ny, nz); }
    }
    P.needsUpdate = N.needsUpdate = true;
    for (let i = 0; i < DN; i++) {
      const D = J.rnd[i], u = (D.f + J.t / Math.max(0.3, TT)) % 1, t = TT * u, ey = vy - G * t, w = J.d * 0.045 * Math.pow(u, 1.6) * D.r + 0.01;
      _c.set(J.p.x + sx * vh * t + rx * Math.cos(D.a) * w, J.p.y + vy * t - G * t * t / 2 + Math.sin(D.a) * w - 0.25 * w, J.p.z + sz * vh * t + rz * Math.cos(D.a) * w);
      _dir.set(sx * vh, ey, sz * vh).normalize(); _qt.setFromUnitVectors(_z, _dir);
      const r = (0.012 + 0.035 * u) * D.s; _sc.set(r, r, (0.50 - 0.38 * u) * D.s);
      J.drops.setMatrixAt(i, _m.compose(_c, _qt, _sc));
    }
    J.drops.instanceMatrix.needsUpdate = true;
    J.mist -= dt;
    if (J.mist <= 0 && J.on > 0.6) {
      J.mist = PHONE ? 0.22 : 0.12;
      C.puff("smoke", { x: J.hit.x, y: J.hit.y, z: J.hit.z, n: 2, r: 0.5, vx: -sx * 1.4, vy: 0.5, vz: -sz * 1.4, vr: 1.4, life: 0.8, lifeR: 0.3, size: 0.4, grow: 1.7, tone: 0, temp: 0, buoy: 0 });
      if (F.left > 0) C.puff("smoke", { x: J.hit.x, y: J.hit.y + 0.4, z: J.hit.z, n: 2, r: 0.9, vy: 2.2, vr: 0.8, life: 2.6, lifeR: 0.8, size: 0.8, grow: 3.6, tone: 0.06, temp: 0.55 });
    }
  }

  /* ---- who and what, tonight ------------------------------------------------------------ */
  const GEAR = { legs: 0xb09a6e, torso: 0xb09a6e, collar: 0xe8d44a, arms: 0xb09a6e, shoes: 0x16110d };
  function start(A) {
    F.T = null; F.crew = []; F.N = F.B = F.op = null; F.state = "off"; F.fire = null; F.left = 0; F.out = F.dug = 0; F.spray && F.spray.stop(); F.pump && F.pump.stop(); F.spray = F.pump = null; H.trail.length = 0; J.on = 0;
    if (!A._survHose) { A._survHose = new THREE.Group(); A.root.add(A._survHose); H.mesh = hoseMesh(); A._survHose.add(H.mesh); jetMeshes(A._survHose); }
    H.mesh.visible = J.drops.visible = J.core.visible = J.nozzle.visible = false;
    const S = CBZ.survCamp && CBZ.survCamp.bay ? CBZ.survCamp.bay("firetruck") : null; if (!S || !WF() || !WF().drench) return;
    const T = C.truck("firetruck", S.x, S.z, S.h); if (!T) return;
    F.T = T; T.S = S;
    F.crew = C.enlist(3, S, GEAR, (ch) => {
      if (CBZ.cityApplyClothes) CBZ.cityApplyClothes(ch, "firefighter");
      if (CBZ.headwear) CBZ.headwear.wear(ch, "firehat", { owner: "outfit", color: 0x1a1b1d, accent: 0xd9b24a });
      if (CBZ.wornKit) CBZ.wornKit.wear(ch, "airtank");
    }, "fire");
    set("base"); F.wait = 5;
  }
  function set(s) { F.state = s; F.t = 0; F.k = 0; }
  const LIVE = [];
  function crew() { LIVE.length = 0; for (const b of F.crew) if (!b.dead && CBZ.bots.indexOf(b) >= 0) LIVE.push(b); return LIVE; }

  /* ---- what is burning, and where to stand to it -------------------------------------------- */
  const seen = new WeakMap();
  function near(o, x, z, out) {                                    // the point of it nearest (x, z)
    if (o.b) { out.x = clamp(x, o.b.x - o.b.w / 2, o.b.x + o.b.w / 2); out.z = clamp(z, o.b.z - o.b.d / 2, o.b.z + o.b.d / 2); } else { out.x = o.x; out.z = o.z; }
    return out;
  }
  const _k = {};
  function choose() {
    const L = WF().sources() || [], T = F.T; let best = null, bs = 0.25;
    for (let i = 0; i < L.length; i++) {
      const s = L[i]; if (s.kind === 1 || s.w < 0.12) continue;
      const k = C.kerb(s.x, s.z, _k); if (!k || k.d > 30) continue;
      if (C.danger(k.x, k.z) > 0.42) continue;
      const far = Math.hypot(k.x - T.car.pos.x, k.z - T.car.pos.z), key = s.b || null;
      if (key && (seen.get(key) || 0) > F.clock) continue;
      const v = (s.kind === 2 ? 3 : s.kind === 3 ? 1.4 : 0.8) * Math.min(1.5, s.w) / (1 + far / 90);
      if (v > bs) { bs = v; best = best || {}; best.x = s.x; best.z = s.z; best.b = s.b || null; best.kind = s.kind; best.kx = k.x; best.kz = k.z; }
    }
    return best;
  }
  /* SOMEBODY UNDER SOMETHING (entities/survivorlife.js traps: a slab, a boulder,
     what came off a roof). When nothing is alight, or he is nearer than the fire,
     the engine goes to him, and all three of them get down and dig. */
  function trapped() {
    const L = CBZ.survLife ? CBZ.survLife.traps : null, T = F.T; let best = null, bd = 1e9;
    if (L) for (const t of L) {
      if (t.done || t.b.dead || (seen.get(t) || 0) > F.clock || C.danger(t.sx, t.sz) > 0.42) continue;
      const k = C.kerb(t.sx, t.sz, _k); if (!k || k.d > 60) continue;
      const d = Math.hypot(k.x - T.car.pos.x, k.z - T.car.pos.z) + k.d; if (d < bd) { bd = d; best = { trap: t, x: t.sx, z: t.sz, kx: k.x, kz: k.z, far: d }; }
    }
    return best;
  }
  const _dg = { x: 0, z: 0 };
  function dig(L, t) {
    const K = CBZ.survLife;
    for (let i = 0; i < L.length; i++) {
      const b = L[i]; if (b._ride || b.life && b.life.act) continue;                 // (down on his knees at it already)
      K.digSpot(t, i, _dg);
      if (C.go(b, _dg.x, _dg.z, { speed: 3.8, face: Math.atan2(t.sx - _dg.x, t.sz - _dg.z) }) < 0.7) { C.stop(b); K.digAt(b, t); }
    }
  }
  // what they go to next: a fire, unless there is somebody closer than it with his legs under a wall
  function next() { const s = choose(), t = trapped(); if (!s) return t; return t && t.far < 0.5 * Math.hypot(s.kx - F.T.car.pos.x, s.kz - F.T.car.pos.z) ? t : s; }
  // somewhere to stand to it: a dozen places round it, the one with a clear throw nearest the engine
  function stance(o) {
    const T = F.T, tx = T.car.pos.x, tz = T.car.pos.z, tall = o.b ? Math.min(6, (o.b._wf ? o.b._wf.storeys : 2)) : 1, S = 7.5 + tall * 0.9;
    let best = null, bd = 1e9;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, cx = o.x + Math.sin(a) * 60, cz = o.z + Math.cos(a) * 60;
      near(o, cx, cz, _q);
      const x = _q.x + Math.sin(a) * S, z = _q.z + Math.cos(a) * S;
      if (C.inHouse(x, z, 0.6) || C.wet(x, z) > 0.25 || C.blocked(x, z, _q.x, _q.z, o.b)) continue;
      const d = Math.hypot(x - tx, z - tz); if (d < 5.2 || d > REACH - 8) continue;
      if (C.ground(x, z) < (C.arena().oceanY || -0.8) + 0.5) continue;
      const v = d + C.danger(x, z) * 60; if (v < bd) { bd = v; best = { x, z }; }
    }
    return best;
  }
  // the next thing alight that the hose already out there can reach
  function another(x, z) {
    const L = WF().sources() || []; let best = null, bd = 1e9;
    for (let i = 0; i < L.length; i++) {
      const s = L[i]; if (s.kind === 1 || s.w < 0.12) continue;
      const d = Math.hypot(s.x - x, s.z - z), e = Math.hypot(s.x - F.T.car.pos.x, s.z - F.T.car.pos.z);
      if (d < 30 && e < REACH && d < bd && !(s.b && (seen.get(s.b) || 0) > F.clock)) { bd = d; best = s; }
    }
    return best ? { x: best.x, z: best.z, b: best.b || null, kind: best.kind } : null;
  }
  // where on it the water goes: the highest floor alight, the side he is on
  function aim(o, x, z, out) {
    near(o, x, z, _q);
    const q = o.b && o.b._wf; let top = 0;
    if (q) for (let f = 0; f < q.storeys; f++) if (q.fl[f].s === 1) top = f;
    const sw = Math.sin(F.clock * 0.9) * (o.b ? Math.min(2.2, o.b.w * 0.18) : 0.6), a = Math.atan2(_q.x - x, _q.z - z);
    return out.set(_q.x + Math.cos(a) * sw, q ? q.gy + q.FH * (top + 0.55) + 0.25 * Math.sin(F.clock * 2.1) : C.ground(_q.x, _q.z) + (o.kind === 0 ? 2.6 : 0.8), _q.z - Math.sin(a) * sw);
  }

  /* ---- it has turned on them --------------------------------------------------------------------- */
  function shutOff() { J.want = 0; if (F.spray) { F.spray.stop(); F.spray = null; } }
  function scatter() {
    shutOff(); J.on = 0; F.op = null; if (F.pump) { F.pump.stop(); F.pump = null; } H.full = 0; H.held = false; J.nozzle.visible = false;
    if (H.trail.length > 1) drawHose(null);
    for (const b of F.crew) if (!b.dead) C.free(b);
    if (F.T) { F.T.siren = F.T.lights = false; F.T.halt(); }
    F.fire = null; set("scattered");
  }
  function lines(b, s, secs) { if (b) C.say(b, s, secs || 1.9); }

  /* ---- the work ------------------------------------------------------------------------------------- */
  function tick(dt) {
    const T = F.T; if (!T || F.state === "off") return;
    F.t += dt; F.clock = (F.clock || 0) + dt;
    const L = crew(), N = F.N = L[0] || null, B = F.B = L.length > 2 ? L[1] : null, O = L.length > 1 ? L[L.length - 1] : null;
    if (!N) { shutOff(); T.siren = T.lights = false; T.halt(); F.state = "off"; return; }
    if (!T.ok()) {                                                    // she is gone: three people in heavy coats
      shutOff(); J.on = 0; J.nozzle.visible = false; H.trail.length = 0; H.mesh.visible = false; if (F.pump) F.pump.stop(); F.pump = null;
      for (const b of L) if (b._svc === "fire") C.free(b);
      F.state = "off"; return;
    }
    if (F.state !== "scattered") for (const b of L) if (C.danger(b.pos.x, b.pos.z) > 0.72 || (!b._ride && !C.up(b)) || b._inj || b._svc !== "fire") return scatter();
    const o = F.fire;
    switch (F.state) {
      case "scattered":
        if (F.t < 4 || C.shut()) return;
        for (const b of L) if (C.danger(b.pos.x, b.pos.z) > 0.15 || !C.up(b) || b._inj || b.swim || (b._svc && b._svc !== "fire")) return;
        for (const b of L) C.claim(b, "fire");
        set(H.trail.length > 1 ? "fetch" : "away"); return;
      case "base": {
        T.siren = T.lights = false;
        for (let i = 0; i < L.length; i++) loiter(L[i], i);
        F.wait -= dt; if (F.wait > 0 || C.shut()) return;
        F.wait = 0.9;
        const s = next(); if (!s) return;
        F.fire = s; lines(N, s.trap ? "Somebody's trapped! Mount up!" : s.b ? "House fire! Mount up!" : "Something's burning. Mount up!");
        set(Math.hypot(s.kx - T.car.pos.x, s.kz - T.car.pos.z) < 12 ? "stop" : "board"); return;
      }
      case "board":
        if (C.board(T, L)) { T.siren = T.lights = true; if (T.goTo(o.kx, o.kz, () => { if (F.state === "roll") set("stop"); })) set("roll"); else { T.siren = T.lights = false; giveUp(o); } }
        else if (F.t > 18) { giveUp(o); }
        return;
      case "roll": if (F.t > 45) { T.halt(); set("stop"); } return;
      case "stop": {
        T.siren = false; T.lights = true;
        if (!C.alight(T, L)) return;
        if (o.trap) { set("dig"); return; }
        const st = stance(o); if (!st) { giveUp(o); return; }
        F.at = st; near(o, st.x, st.z, _q);
        T.at(1, 0, _t); const lx = (_t.x - T.car.pos.x) * (st.x - T.car.pos.x) + (_t.z - T.car.pos.z) * (st.z - T.car.pos.z);
        H.side = lx > 0 ? 1 : -1; H.trail.length = 0; H.full = 0; F.left = 1; F.dry = 0;
        set("take"); return;
      }
      case "dig": {
        const t = o.trap;
        if (!t.done && !t.b.dead && F.t < 75 && C.danger(t.sx, t.sz) < 0.6) { if (F.t > 4 && !F.k) { F.k = 1; lines(N, t.kind === "snow" ? "Get that snow off! Dig!" : "On three. Lift!"); } dig(L, t); return; }
        if (!t.done) seen.set(t, F.clock + 40); else if (!t.b.dead) { F.dug = (F.dug || 0) + 1; lines(N, "That's it, you're out! Stay still."); }
        for (const b of L) { const a = b.life && b.life.act; if (a && a.k === "dig") CBZ.survLife.stop(b); C.stop(b); }
        F.fire = null; set("away"); return;
      }
      case "take": {                                                   // the line off the crosslay, and the pump
        T.at(H.side * (T.hw + 0.66), OZ + 0.3, _t);
        const d = C.go(N, _t.x, _t.z, { speed: 3.4, face: T.yaw() - H.side * Math.PI / 2 });
        operator(O, dt);
        if (d > 0.55 && F.t < 12) return;
        if (!F.k) { F.k = 1; F.kt = F.t; C.stop(N); C.hold(N); if (CBZ.sfxAt) CBZ.sfxAt("metal_hit", N.pos.x, N.pos.z, { volume: 0.25 }); }
        C.pose(N, dt, 0);
        if (F.t - F.kt < 0.9) return;
        C.let(N); T.at(H.side * (T.hw + 0.68), OZ, _t); H.trail.push({ x: _t.x, z: _t.z }); H.held = true; J.nozzle.visible = true;
        lines(N, "Line's out! Give me water!"); set("walk"); return;
      }
      case "walk": {                                                    // out with it, the other man behind him
        operator(O, dt); behind(B, dt);
        const d = C.go(N, F.at.x, F.at.z, { speed: H.full > 0.3 ? 1.5 : 2.5, face: Math.atan2(o.x - F.at.x, o.z - F.at.z) });
        pay(N.pos.x, N.pos.z);
        if (hoseLen() > REACH) { set("water"); return; }               // that is all there is of it: from here, then
        if (d < 0.6 || F.t > 26) set("water");
        return;
      }
      case "water": {
        operator(O, dt); behind(B, dt);
        if (!C.held(N)) { C.stop(N); C.hold(N); }
        if (!F.pump) { F.pump = C.wail("diesel"); F.pump.revs = 0.2; }
        aim(o, N.pos.x, N.pos.z, J.hit);
        const ty = Math.atan2(J.hit.x - N.pos.x, J.hit.z - N.pos.z), dy = MV().wrap(ty - N.group.rotation.y);
        N.group.rotation.y += clamp(dy, -1.5 * dt, 1.5 * dt);
        C.pose(N, dt, 0);
        H.full = Math.min(1, H.full + dt / 1.3);                         // the line fills before anything comes out of it
        if (H.full >= 1 && Math.abs(dy) < 0.25) { J.want = 1; if (!F.spray) F.spray = C.wail("spray"); }
        if (J.on > 0.85) {
          F.tick = (F.tick || 0) - dt;
          if (F.tick <= 0) { F.tick = 0.25; F.left = WF().drench(J.hit.x, J.hit.z, 3.4, 1.05); }
          if (F.left > 0) F.dry = 0; else F.dry += dt;
        }
        const reach = Math.hypot(J.hit.x - N.pos.x, J.hit.z - N.pos.z) < 34;
        if (F.dry > 1.4 || F.t > 55 || !reach) {
          shutOff(); if (F.dry > 1.4) { F.out++; lines(N, F.out & 1 ? "That's got it." : "Fire's out. Next one."); } else if (o.b) seen.set(o.b, F.clock + 40);
          const n = another(N.pos.x, N.pos.z), st = n && stance(n);
          if (st) { F.fire = n; F.at = st; F.left = 1; F.dry = 0; C.let(N); set("walk"); }
          else { F.fire = null; C.let(N); set("pack"); }
        }
        return;
      }
      case "fetch": {                                                     // it was dropped where they ran from: back for it
        const e = H.trail[H.trail.length - 1]; T.lights = true;
        if (C.go(N, e.x, e.z, { speed: 3 }) < 1 || F.t > 25) { H.held = true; J.nozzle.visible = true; set("pack"); }
        return;
      }
      case "pack": {                                                        // back along it, and it comes in ahead of him
        H.full = Math.max(0, H.full - dt / 1.5);
        operator(H.full > 0 ? O : null, dt);
        const tr = H.trail;
        if (B) { C.let(B); loiter(B, 1); }
        if (tr.length > 1 && F.t < 40) {
          const e = tr[tr.length - 1];
          if (C.go(N, e.x, e.z, { speed: 2.5 }) < 1.0) { tr.pop(); H.dirty = 0; }
          return;
        }
        tr.length = 0; H.held = false; H.mesh.visible = false; J.nozzle.visible = false; if (F.pump) { F.pump.stop(); F.pump = null; }
        for (const b of L) if (C.held(b)) C.let(b);
        set("away"); return;
      }
      case "away": {                                                          // somewhere else alight, or home
        T.lights = false; if (F.pump) { F.pump.stop(); F.pump = null; }
        for (const b of L) if (C.held(b) && !b._ride) C.let(b);
        if (!F.k) { if (L.some((b) => b.life && b.life.act)) return; const s = !C.shut() && next(); if (s) { F.fire = s; set("board"); return; } F.k = 1; }
        if (Math.hypot(T.car.pos.x - T.S.x, T.car.pos.z - T.S.z) < 14) { F.wait = 3; set("base"); return; }
        if (C.board(T, L)) { if (T.goTo(T.S.x, T.S.z, () => { if (F.state === "home") F.k = 2; })) { set("home"); F.k = 1; } else { F.wait = 5; set("park"); } }
        else if (F.t > 24) { F.wait = 5; set("park"); }
        return;
      }
      case "home": if (F.k === 2 || F.t > 60) { T.halt(); set("park"); } return;
      case "park": if (C.alight(T, L)) { F.wait = 4; set("base"); } return;
    }
  }
  function giveUp(o) { if (o && (o.b || o.trap)) seen.set(o.b || o.trap, F.clock + 30); F.fire = null; set("away"); }
  // the one at the panel: a hand on a valve, his eyes on the gauges
  function operator(b, dt) {
    if (!b || b === F.N) return;
    const T = F.T; T.at(H.side * (T.hw + 0.55), PZ - 0.2, _t);
    const f = T.yaw() - H.side * Math.PI / 2;
    if (!C.held(b)) { if (C.go(b, _t.x, _t.z, { speed: 3, face: f }) < 0.5) { C.stop(b); C.hold(b); } return; }
    b.pos.x += (_t.x - b.pos.x) * Math.min(1, dt * 4); b.pos.z += (_t.z - b.pos.z) * Math.min(1, dt * 4);
    b.group.rotation.y += MV().wrap(f - b.group.rotation.y) * Math.min(1, dt * 6);
    C.pose(b, dt, 0); F.op = b;
  }
  // the weight of it: two paces back along the hose with it under his arm
  function behind(b, dt) {
    if (!b) return;
    const N = F.N; if (!N) return;
    const tr = H.trail; let x = N.pos.x, z = N.pos.z, left = 1.9;
    for (let i = tr.length - 1; i > 0 && left > 0; i--) { const e = tr[i], d = Math.hypot(e.x - x, e.z - z); if (d >= left) { x += (e.x - x) * left / d; z += (e.z - z) * left / d; left = 0; } else { left -= d; x = e.x; z = e.z; } }
    const f = Math.atan2(N.pos.x - x, N.pos.z - z), d = C.dist(b, x, z);
    if (C.held(b)) { if (d > 0.9) { C.let(b); return; } b.group.rotation.y += MV().wrap(f - b.group.rotation.y) * Math.min(1, dt * 5); C.pose(b, dt, 0); return; }
    if (left <= 0 && C.go(b, x, z, { speed: d > 3 ? 3.2 : 1.8, face: f }) < 0.35 && F.state === "water") { C.stop(b); C.hold(b); }
  }
  function loiter(b, i) {
    const T = F.T; if (b._ride) { if (!C.climbing(b)) C.climb(b, T, b._seat, true); return; } if (C.held(b)) return;
    const s = (T.S.side || -1); T.at(s * (1.9 + 0.25 * i), 2.2 - i * 1.7, _t);
    if (C.dist(b, _t.x, _t.z) > 0.8) C.go(b, _t.x, _t.z, { speed: 1.7, face: T.yaw() + s * (0.9 + i * 0.5) });
  }

  /* ---- hands, feet and the thing they are holding ------------------------------------------------------ */
  const HANDS = [null, null], hb = new THREE.Vector3(), hn = new THREE.Vector3();
  C.late(function (dt) {
    const T = F.T; if (!F.crew.length || !H.mesh) return;
    J.on += clamp((J.want || 0) - J.on, -dt / 0.35, dt / 0.6);
    const N = F.N;
    if (H.held && N && !N.dead && N.char && T && T.ok()) {
      const ch = N.char, y = N.group.rotation.y, fx = Math.sin(y), fz = Math.cos(y), rx = -fz, rz = fx, work = F.state === "water", k = J.on;
      const kick = k * 0.010 * Math.sin(F.clock * 43);
      if (work) {
        // braced against the push of it: front knee bent, back leg long, his weight over the nozzle
        const w = smooth(H.full), P = ch.parts, L = ch.low || {};
        P.ll.rotation.x = -0.46 * w; P.rl.rotation.x = 0.34 * w; if (L.ll) { L.ll.rotation.x = 0.52 * w; L.rl.rotation.x = 0.16 * w; }
        if (ch.model) ch.model.position.y = -0.055 * w;
        ch.body.rotation.x = 0.17 * w + kick; if (ch.neck) ch.neck.rotation.x = -0.16 - J.el * 0.35;
        ch.group.updateMatrixWorld(true);
        const d = Math.hypot(J.hit.x - N.pos.x, J.hit.z - N.pos.z);
        J.d = d; J.yaw = y; solve(Math.max(2, d - 0.8), J.hit.y - (N.pos.y + 1.12));
      } else J.el = -0.12;
      // (right hand on the grip by his hip, left out along the barrel)
      const ce = Math.cos(J.el), se = Math.sin(J.el), gx = N.pos.x + fx * 0.27 + rx * 0.17, gy = N.pos.y + (work ? 1.03 : 0.94) + kick, gz = N.pos.z + fz * 0.27 + rz * 0.17;
      J.nozzle.position.set(gx, gy + 0.075, gz); _dir.set(fx * ce, se, fz * ce); J.nozzle.quaternion.setFromUnitVectors(_z, _dir);
      _r.set(gx + _dir.x * 0.08, gy + _dir.y * 0.08, gz + _dir.z * 0.08); _l.set(gx + _dir.x * 0.27 - rx * 0.03, gy + 0.05 + _dir.y * 0.27, gz + _dir.z * 0.27 - rz * 0.03);
      C.reach(ch, _r, "r", 1); if (work) C.reach(ch, _l, "l", 1);
      if (ch.setHandPose) { ch.setHandPose("r", "grip"); if (work) ch.setHandPose("l", "grip"); }
      J.p.set(gx + _dir.x * 0.36, gy + 0.075 + _dir.y * 0.36, gz + _dir.z * 0.36);
      // and it hangs off the back of the grip, past his hip, to the man behind
      hn.set(gx - fx * 0.05, gy + 0.05, gz - fz * 0.05);
      const B = F.B; let two = null;
      if (B && !B.dead && B.char && B._svc === "fire" && B !== N && C.dist(B, N.pos.x, N.pos.z) < 3.1) {
        const c2 = B.char, y2 = B.group.rotation.y, f2 = Math.sin(y2), g2 = Math.cos(y2);
        hb.set(B.pos.x + f2 * 0.24 - g2 * 0.20, B.pos.y + 0.90 + kick, B.pos.z + g2 * 0.24 + f2 * 0.20); two = hb;
        if (work) { c2.body.rotation.x = 0.24; c2.group.updateMatrixWorld(true); }
        C.reach(c2, hb, "r", 1); _l.copy(hb).lerp(hn, 0.22); _l.y -= 0.03; C.reach(c2, _l, "l", 1);
        if (c2.setHandPose) { c2.setHandPose("l", "grip"); c2.setHandPose("r", "grip"); }
      }
      HANDS[0] = two; HANDS[1] = hn;
      H.dirty -= dt; if (H.dirty <= 0) { H.dirty = work ? 0.12 : PHONE ? 0.07 : 0.033; drawHose(HANDS); }
    }
    const O = F.op;
    if (O && !O.dead && O.char && C.held(O) && O._svc === "fire" && T && T.ok() && (F.state === "water" || F.state === "walk" || F.state === "take" || F.state === "pack")) {
      const a = 0.5 + 0.5 * Math.sin(F.clock * 0.8), g0 = T.car.group.position.y;
      T.at(H.side * (T.hw + 0.09), PZ + 0.12, _q); _r.set(_q.x, g0 + 1.31 - 0.02 * a, _q.z); T.at(H.side * (T.hw + 0.09), PZ - 0.12, _q); _l.set(_q.x, g0 + 1.31, _q.z);
      const rt = H.side > 0 ? _l : _r, lf = H.side > 0 ? _r : _l;           // which valve is on his right
      C.reach(O.char, rt, "r", 1); C.reach(O.char, lf, "l", F.state === "walk" ? 1 : 0.4 + 0.6 * a);
      if (O.char.setHandPose) O.char.setHandPose("r", "grip"); if (O.char.neck) O.char.neck.rotation.x = 0.05 - 0.2 * a;
    }
    jetTick(dt);
    if (F.spray) F.spray.set(J.p.x, J.p.z, J.on); if (F.pump && T) { F.pump.set(T.car.pos.x, T.car.pos.z, 0.9); F.pump.revs += ((J.on > 0.3 ? 1 : 0.25) - F.pump.revs) * Math.min(1, dt); }
  });

  C.onMatch(start);
  CBZ.onUpdate(24.4, function (dt) { if (C.on()) tick(dt); });
})();
