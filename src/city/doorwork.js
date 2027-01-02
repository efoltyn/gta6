/* ============================================================
   city/doorwork.js   CBZ.doorwork: WHAT A SHUT DOOR DOES WHEN IT IS STRUCK.

   Owner: "I can punch and my arm goes thru the door glitchy", "breaking down
   door is really fake looking". Both were one fault: nothing in the game knew
   where a leaf was. A fist was aimed at nobody and went through it, a boot
   was a sound and a counter, and on the last one the door swung open whole on
   its hinges, as if somebody had turned the knob.

   A door in the city is one of two records: a street door (city/buildings.js
   makeDoorPanel, one leaf or two) and a door inside (interior_programs.js
   cityUnitDoors). Who may open them, what the lock is worth and who hears it
   stays with them and with city/door_contact.js (CBZ.doorTerms). This file is
   the wood: for both kinds, and for whoever strikes, with whatever.

     leaves(d)     its leaves as they hang shut: hinge, way to the latch, size,
                   thickness, the handle
     ray(...)      the shut leaf a straight line meets: its face, to the
                   centimetre (the collider of a street door is four times as
                   thick as the door)
     hit(d, q)     a blow at a point: it shudders on its hinges, the paint
                   cracks there, splinters jump, it is heard; the blows add up
                   (d._doorWear against the terms of its lock); and at the
                   last one it is
     burst(d, q)   broken: the lock tears out of the frame, the leaf is thrown
                   in on its hinges, the upper one tears, then the lower, and
                   it goes down on the floor as the thirty kilos it is
                   (systems/loosebody.js) and lies there. Of two leaves the
                   other swings back on hinges that held.
     mend(d)       hung again (a new game, a motel's morning, a shop opening)

   A broken door is broken for everybody: whoever strikes tells the others the
   blow and its number, each of them draws the same one, and where the leaf
   came to lie is said once it lies. Who joins later is told by the host what
   is not as it was hung.
============================================================ */
(function () {
  "use strict";
  const C = window.CBZ, T = window.THREE;
  if (!C || !T || C.doorwork) return;
  const hyp = Math.hypot, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const PHONE = C.deviceClass === "phone", G = function () { return C.game; };
  const now = function () { return (C.now || 0) / 1000; };
  const isObj = function (o) { return !!o && !!o.isObject3D; };
  const street = function (d) { return d.wx != null; };
  function rng(seed) { let s = (seed | 0) % 2147483647; if (s <= 0) s += 2147483646; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

  // ---------------------------------------------------------------- the leaves
  /* L: { d, i, pv its pivot (or none yet), x, z the hinge line, ux, uz from it to the latch, nx, nz across it,
          L, H, t (half its thickness), y0 its foot, stuff "wood"|"glass"|"steel", grip { x, y, out, bar } } */
  const STORE = new WeakMap();
  function leaves(d) {
    let A = STORE.get(d); if (!A) STORE.set(d, A = []);
    if (street(d)) {
      if (d.sliding || !isObj(d.pivot)) { A.length = 0; return A; }
      const n = d.pivot2 ? 2 : 1, w = d.w - 0.16, s0 = d.maxAng > 0 ? -1 : 1, tx = -d.inz, tz = d.inx, H = d.leafH || 2.1;
      A.length = n;
      for (let i = 0; i < n; i++) {
        const s = i ? -s0 : s0, l = A[i] || (A[i] = { d: d, i: i }), pv = i ? d.pivot2 : d.pivot, e = pv.parent ? pv.parent.matrixWorld.elements : null;
        l.pv = pv; l.x = d.wx + tx * w / 2 * s; l.z = d.wz + tz * w / 2 * s; l.ux = -tx * s; l.uz = -tz * s;
        l.L = n > 1 ? w / 2 : w; l.H = H; l.t = d.leafT || 0.05; l.y0 = (e ? e[13] : 0) + (l.home ? l.home.p.y : pv.position.y) - H / 2;
        l.gap = 0.05; l.stuff = d.stuff || (d.glazed ? "glass" : "wood"); l.grip = d.grip || { x: l.L - 0.07, y: 1.0, out: 0.06 };
      }
    } else {
      if (!(d.w > 0.3)) { A.length = 0; return A; }
      const dir = d.dirX != null && d.dirZ != null, ax = dir ? d.dirX : d.runX ? 1 : 0, az = dir ? d.dirZ : d.runX ? 0 : 1, hs = d.hinge || -1;
      A.length = 1; const l = A[0] || (A[0] = { d: d, i: 0 });
      l.pv = d.pivot || null; l.x = d.x + ax * hs * d.w / 2; l.z = d.z + az * hs * d.w / 2; l.ux = -ax * hs; l.uz = -az * hs;
      l.L = d.w - 0.04; l.H = (d.h || 2.15) - 0.02; l.t = 0.0225; l.y0 = d.floorY || 0; l.gap = 0.012;
      l.stuff = d.leaf || d.noForce && !d.kit ? "steel" : "wood";
      l.grip = l.grip || { x: 0, y: 0, out: 0.05 }; l.grip.x = d.knob ? d.knob.x : l.L - (d.leaf ? 0.08 : 0.12); l.grip.y = d.knob ? d.knob.y : 1.02;
    }
    for (const l of A) { l.nx = -l.uz; l.nz = l.ux; }
    return A;
  }
  function shut(d) {
    if (!d || d._broken || d.demolished || d.open || d.t > 0.02) return false;
    return street(d) ? !d.sliding && d.colIn !== false : true;
  }
  const _near = [];
  function nearDoors(x, z, r, y) {
    _near.length = 0;
    const S = C.cityDoorsNear ? C.cityDoorsNear() : null, U = C.cityUnitDoors;
    if (S) for (let i = 0; i < S.length; i++) { const d = S[i]; if (Math.abs(d.wx - x) < r + 2 && Math.abs(d.wz - z) < r + 2) _near.push(d); }
    if (U && U.near) U.near(x, z, r + 1.2, y, _near);
    return _near;
  }
  /* A straight line from (ox, oy, oz) along the unit way (dx, dy, dz): the first shut leaf within `far`.
     -> { d, L, t (metres along it), x, y, z on the face, nx, nz out of it towards where the line comes from, a, v (along and up the leaf) } */
  const _ray = { d: null, L: null, t: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0, a: 0, v: 0 };
  function ray(ox, oy, oz, dx, dy, dz, far, slack) {
    if (!G() || G().mode !== "city") return null;
    const N = nearDoors(ox, oz, far, oy); let hit = null; slack = slack || 0.02;
    for (let k = 0; k < N.length; k++) {
      const d = N[k]; if (!shut(d)) continue;
      for (const l of leaves(d)) {
        const den = dx * l.nx + dz * l.nz; if (Math.abs(den) < 0.12) continue;
        const s = (ox - l.x) * l.nx + (oz - l.z) * l.nz, side = s < 0 ? -1 : 1; if (den * side > 0) continue;
        const t = (side * l.t - s) / den; if (t < -0.12 || t > (hit ? hit.t : far)) continue;
        const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t, a = (px - l.x) * l.ux + (pz - l.z) * l.uz, v = py - l.y0;
        if (a < -slack || a > l.L + slack || v < -0.02 || v > l.H + slack) continue;
        hit = _ray; hit.d = d; hit.L = l; hit.t = Math.max(0, t); hit.x = px; hit.y = py; hit.z = pz; hit.nx = l.nx * side; hit.nz = l.nz * side; hit.a = a; hit.v = v;
      }
    }
    return hit;
  }
  // the leaf of d that is before a body at p, and where: a along it, s metres off its middle, side of it he is on
  function before(d, p, out) {
    out = out || {}; let best = null, bs = 1e9;
    for (const l of leaves(d)) { const a = (p.x - l.x) * l.ux + (p.z - l.z) * l.uz, off = Math.max(0, -a, a - l.L); if (off < bs) { bs = off; best = l; out.a = a; } }
    if (!best) return null;
    const s = (p.x - best.x) * best.nx + (p.z - best.z) * best.nz;
    out.L = best; out.side = s < 0 ? -1 : 1; out.s = Math.abs(s); out.off = bs; out.nx = best.nx * out.side; out.nz = best.nz * out.side; return out;
  }
  // a place on its face: a along the leaf, y up from its foot, out: metres off the face, on the side given
  function spot(l, side, a, y, out) { const o = side * (l.t + (out || 0)); return { x: l.x + l.ux * a + l.nx * o, y: l.y0 + y, z: l.z + l.uz * a + l.nz * o, nx: l.nx * side, nz: l.nz * side }; }

  // ---------------------------------------------------------------- hung on it
  // the real leaf up (a door inside is a painted slab until somebody is near) and where its pivot stands when it is shut
  function hang(d) {
    if (!street(d) && C.cityUnitDoors && C.cityUnitDoors.hang) C.cityUnitDoors.hang(d);
    const A = leaves(d);
    for (const l of A) if (isObj(l.pv) && (!l.home || l.homeOf !== l.pv)) { l.homeOf = l.pv; l.home = { p: l.pv.position.clone() }; }
    return A.length && isObj(A[0].pv) ? A : null;
  }
  const _m = new T.Matrix4(), _m2 = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1), UP = new T.Vector3(0, 1, 0);
  // the pivot's frame in the world with the door shut
  function shutFrame(l, out) { l.pv.parent.updateWorldMatrix(true, false); return out.makeTranslation(l.home.p.x, l.home.p.y, l.home.p.z).premultiply(l.pv.parent.matrixWorld); }
  /* something of its own fixed to the leaf (to) or to the wall round it: at a world place, turned so that its +z is
     the way (fx, fz) and its y is up */
  function fix(l, o, x, y, z, fx, fz, roll, onLeaf) {
    _q.setFromAxisAngle(UP, Math.atan2(fx, fz)); if (roll) _q.multiply(new T.Quaternion().setFromAxisAngle(_p.set(0, 0, 1), roll));
    _m.compose(_p.set(x, y, z), _q, _s);
    if (onLeaf) shutFrame(l, _m2); else { l.pv.parent.updateWorldMatrix(true, false); _m2.copy(l.pv.parent.matrixWorld); }
    _m.premultiply(_m2.invert()); const sc = o.scale.clone(); _m.decompose(o.position, o.quaternion, o.scale); o.scale.copy(sc);
    o.userData.mover = o.userData.transient = o.userData.noHit = true; o.castShadow = false; o.receiveShadow = true; o.raycast = CBZ.noRay;
    (onLeaf ? l.pv : l.pv.parent).add(o); (l.d._doorBits || (l.d._doorBits = [])).push(o); return o;
  }

  // ---------------------------------------------------------------- the marks
  const TEX = new Map(), MATS = new Map();
  let quad = null;
  // one canvas a kind, painted at the first blow: 256 across, the grain upright
  function paint(kind, n) {
    const k = kind + n; if (TEX.has(k)) return TEX.get(k);
    const cv = document.createElement("canvas"); cv.width = cv.height = 256; const x = cv.getContext && cv.getContext("2d"); if (!x) { TEX.set(k, null); return null; }
    const r = rng(7919 * (n + 1) + kind.length * 131), g = function (cx, cy, rr, a, b) { const q = x.createRadialGradient(cx, cy, 0, cx, cy, rr); q.addColorStop(0, a); q.addColorStop(1, b); return q; };
    // one split: a ribbon that wanders up the grain, wide where it was struck: bare wood, and the gap in it
    const split = function (x0, y0, len, dirY, wide, lean) {
      const P = []; let px = x0, py = y0; const N = 9 + (r() * 5 | 0); for (let i = 0; i <= N; i++) { P.push([px, py]); px += (r() - 0.5) * 9 + lean * len / N; py += dirY * len / N * (0.7 + r() * 0.6); }
      const rib = function (w, off, c) { x.fillStyle = c; x.beginPath(); for (let i = 0; i <= N; i++) { const e = 1 - i / N, ww = w * e * (0.55 + 0.7 * r()); x[i ? "lineTo" : "moveTo"](P[i][0] + off - ww, P[i][1]); } for (let i = N; i >= 0; i--) { const e = 1 - i / N, ww = w * e * (0.55 + 0.7 * r()); x.lineTo(P[i][0] + off + ww, P[i][1]); } x.closePath(); x.fill(); };
      rib(wide * 2.1, wide * 0.5, "rgba(214,180,128,.96)"); rib(wide * 1.1, wide * 1.1, "rgba(176,136,88,.9)"); rib(wide * 0.8, -wide * 0.25, "rgba(20,12,7,.97)");
    };
    if (kind === "dent") {                                              // sheet metal: pushed in, its lower lip catches the light
      x.fillStyle = g(120, 112, 84, "rgba(8,10,12,.62)", "rgba(8,10,12,0)"); x.fillRect(0, 0, 256, 256); x.fillStyle = g(140, 158, 62, "rgba(240,244,248,.34)", "rgba(240,244,248,0)"); x.fillRect(0, 0, 256, 256);
      x.strokeStyle = "rgba(225,230,235,.5)"; x.lineWidth = 2; for (let i = 0; i < 5; i++) { x.beginPath(); const a = 90 + r() * 70, b = 90 + r() * 70; x.moveTo(a, b); x.lineTo(a + r() * 26, b + 8 + r() * 20); x.stroke(); }
    } else if (kind === "glass") {                                      // a pane struck: a white crumb where, and the lines out of it
      x.fillStyle = g(128, 128, 20, "rgba(255,255,255,.95)", "rgba(235,246,250,0)"); x.fillRect(0, 0, 256, 256); const A = []; const m = 15; for (let i = 0; i < m; i++) A.push((i + r() * 0.7) / m * 6.283);
      for (const w of [[3.4, "rgba(20,34,40,.35)", 1.5], [1.7, "rgba(248,253,255,.95)", 0]]) { x.strokeStyle = w[1]; x.lineWidth = w[0]; const q = rng(5 + n); for (const a of A) { let px = 128, py = 128, an = a; x.beginPath(); x.moveTo(px + w[2], py + w[2]); const L = 70 + q() * 55; for (let s = 0; s < 6; s++) { an += (q() - 0.5) * 0.35; px += Math.cos(an) * L / 6; py += Math.sin(an) * L / 6; x.lineTo(px + w[2], py + w[2]); } x.stroke(); }
        for (let R = 16; R < 90; R += 15 + q() * 12) for (let i = 0; i < m; i++) if (q() < 0.6) { x.beginPath(); x.moveTo(128 + Math.cos(A[i]) * R, 128 + Math.sin(A[i]) * R); const b = A[(i + 1) % m], R2 = R * (0.92 + q() * 0.2); x.lineTo(128 + Math.cos(b) * R2, 128 + Math.sin(b) * R2); x.stroke(); } }
    } else {
      const boot = kind === "boot", latch = kind === "latch";
      if (!latch) { x.fillStyle = g(128, 132, boot ? 92 : 50, "rgba(12,8,6,.5)", "rgba(12,8,6,0)"); x.fillRect(0, 0, 256, 256); }
      if (boot) { x.save(); x.translate(128, 128); x.rotate((r() - 0.5) * 0.5); x.fillStyle = "rgba(196,186,170,.30)"; for (let i = 0; i < 9; i++) { const w = 27 + 9 * Math.sin((i + 1) / 10 * 3.14); x.fillRect(-w, -80 + i * 17, w * 2, 8); } x.restore(); }
      const N = latch ? 5 : boot ? 5 : 3, R = latch ? 26 : boot ? 40 : 15;
      for (let i = 0; i < N; i++) { const px = 128 + (r() - 0.5) * 2 * R, py = 128 + (r() - 0.5) * R, wide = latch ? 3 + r() * 3.4 : boot ? 2.6 + r() * 3 : 1.6 + r() * 1.6; split(px, py, latch ? 66 + r() * 50 : boot ? 46 + r() * 62 : 26 + r() * 34, 1, wide, (r() - 0.5) * 0.24); split(px, py, latch ? 66 + r() * 50 : boot ? 40 + r() * 60 : 22 + r() * 34, -1, wide, (r() - 0.5) * 0.24); }
      // the bits that are gone out of it
      for (let i = 0; i < (boot || latch ? 6 : 3); i++) { const cx = 128 + (r() - 0.5) * 2 * R, cy = 128 + (r() - 0.5) * 1.6 * R, h = (boot || latch ? 12 : 6) + r() * 12, w = 3 + r() * 5; x.fillStyle = "rgba(30,19,11,.9)"; x.beginPath(); x.moveTo(cx - w, cy - h); x.lineTo(cx + w * 0.7, cy - h * 0.4); x.lineTo(cx + w, cy + h); x.lineTo(cx - w * 0.6, cy + h * 0.7); x.fill(); x.fillStyle = "rgba(222,190,140,.95)"; x.beginPath(); x.moveTo(cx - w + 2, cy - h + 4); x.lineTo(cx + w * 0.7, cy - h * 0.3); x.lineTo(cx + w * 0.8, cy + h - 5); x.fill(); }
    }
    const t = new T.CanvasTexture(cv); t.anisotropy = 4; if (T.SRGBColorSpace && C.renderer && C.renderer.outputColorSpace === T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; TEX.set(k, t); return t;
  }
  function markMat(kind, n) {
    const k = kind + n; if (MATS.has(k)) return MATS.get(k); const t = paint(kind, n);
    const m = t ? new T.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) : null; if (m) m._shared = true; MATS.set(k, m); return m;
  }
  const MARKS = PHONE ? 7 : 14;
  function mark(l, side, a, v, kind, w, h, n) {
    const m = isObj(l.pv) && l.home ? markMat(kind, n % 3) : null; if (!m) return null;
    const own = l.d._doorMarks || (l.d._doorMarks = []); if (own.length >= MARKS) { const o = own.splice(1, 1)[0]; drop(l.d, o); }
    a = clamp(a, w * 0.32, l.L - w * 0.32); v = clamp(v, h * 0.4, l.H - h * 0.4);
    if (!quad) { quad = new T.PlaneGeometry(1, 1); quad._shared = true; }
    const o = new T.Mesh(quad, m), q = spot(l, side, a, v, 0.0025 + 0.0004 * own.length); o.scale.set(w * (n & 1 ? 1 : -1), h, 1); o.renderOrder = 2; o.userData.decal = true;
    // (nothing of it hangs over the edge of the leaf)
    fix(l, o, q.x, q.y, q.z, q.nx, q.nz, 0, true); own.push(o); return o;
  }
  function drop(d, o) { if (!o) return; if (o.parent) o.parent.remove(o); if (o.geometry && !o.geometry._shared) o.geometry.dispose(); const A = d._doorBits; if (A) { const i = A.indexOf(o); if (i >= 0) A.splice(i, 1); } }

  /* TORN WOOD: a strip where a plate was screwed on and is not any more. The bare wood under the paint, hollow in the
     middle, and what stands out of it: long thin splinters up and down the grain. x: out of the edge it is on, y up,
     z: across the thickness. */
  function torn(seed, h, w, z, n) {
    const r = rng(seed), P = [], K = [], PALE = [[0.86, 0.71, 0.50], [0.78, 0.60, 0.39], [0.92, 0.79, 0.60], [0.66, 0.48, 0.30]];
    const tri = function (a, b, c, k) { P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let i = 0; i < 3; i++) K.push(k[0], k[1], k[2]); };
    // the hollow: a ragged ribbon, light at its rims and dark in its bed
    const m = 9; let L0 = null; for (let i = 0; i <= m; i++) { const y = -h / 2 + h * i / m, e = Math.sin(Math.PI * clamp((i + 0.35) / (m + 0.7), 0, 1)), a = -z * (0.25 + 0.75 * e) * (0.7 + 0.5 * r()), b = z * (0.25 + 0.75 * e) * (0.7 + 0.5 * r()), Q = [[0.004, y, a], [0.0015, y + (r() - 0.5) * 0.02, a * 0.35], [0.0015, y, b * 0.4], [0.004, y + (r() - 0.5) * 0.02, b]];
      if (L0) for (let j = 0; j < 3; j++) { const k = j === 1 ? [0.23, 0.15, 0.09] : PALE[(i + j) % 4]; tri(L0[j], Q[j], Q[j + 1], k); tri(L0[j], Q[j + 1], L0[j + 1], k); } L0 = Q; }
    for (let i = 0; i < n; i++) {
      const up = r() < 0.5 ? -1 : 1, y = (r() - 0.5) * h * 0.86, l = 0.05 + 0.17 * r() * r(), b = 0.004 + 0.009 * r(), zz = (r() - 0.5) * 1.7 * z, out = w * (0.12 + 0.9 * r()) * (l / 0.2), lean = (r() - 0.5) * 0.05, k = PALE[r() * 4 | 0], dk = [k[0] * 0.72, k[1] * 0.68, k[2] * 0.62];
      const A = [0, y - b * up, zz - b], B = [0, y - b * up, zz + b], D = [b * 1.6, y - b * up, zz], E = [out, y + l * up, zz + lean]; tri(A, D, E, k); tri(D, B, E, dk); tri(B, A, E, dk);
    }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); g.setAttribute("color", new T.Float32BufferAttribute(K, 3)); g.computeVertexNormals(); return g;
  }
  let tornMat = null, plateMat = null;
  function wood() { if (!tornMat) { tornMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); tornMat._shared = true; } return tornMat; }
  function plate() { if (!plateMat) { plateMat = new T.MeshPhongMaterial({ color: 0x9a9c9e, shininess: 40, specular: 0x55585c }); plateMat._shared = true; } return plateMat; }
  function wound(l, a, y, h, face, seed, onLeaf, n) {      // face: +1 it is on an edge that looks towards the latch, -1 towards the hinge
    const o = new T.Mesh(torn(seed, h, 0.075, Math.max(0.018, l.t * 0.9), n), wood());
    // (its x is the way along the wall that the edge looks: +z of a thing turned that way is a quarter round from it)
    const fx = -l.uz * face, fz = l.ux * face; return fix(l, o, l.x + l.ux * a, l.y0 + y, l.z + l.uz * a, fx, fz, 0, onLeaf);
  }
  function box(l, a, y, off, sx, sy, sz, roll, onLeaf) { const o = new T.Mesh(new T.BoxGeometry(sx, sy, sz), plate()); return fix(l, o, l.x + l.ux * a + l.nx * off, l.y0 + y, l.z + l.uz * a + l.nz * off, l.nx, l.nz, roll, onLeaf); }

  // ---------------------------------------------------------------- what is heard and flies
  function snd(name, x, y, z, vol, mine) { try { if (mine && C.sfxAt) C.sfxAt(name, x, z, { y: y, volume: vol, force: true }); else if (C.worldSfx) C.worldSfx(name, x, z, { y: y, ref: 11, volume: vol }); } catch (e) {} }
  function eyes(x, z) { const c = C.camera && C.camera.position; return c ? hyp(c.x - x, c.z - z) : 0; }
  // chips of wood out of a place: along (bx, bz), a share of them upright splinters
  function chips(x, y, z, bx, bz, n, v, tall, r, color, owner) {
    const D = C.debris; if (!D || !D.bit || eyes(x, z) > 45) return; if (PHONE) n = Math.ceil(n * 0.4);
    for (let i = 0; i < n; i++) {
      const s = v * (0.35 + 0.9 * r()), a = (r() - 0.5) * 1.5, ca = Math.cos(a), sa = Math.sin(a);
      D.bit(x + (r() - 0.5) * 0.06, y + (r() - 0.5) * tall, z + (r() - 0.5) * 0.06, { shape: r() < 0.42 ? "plank" : "flake", kind: "wood", color: color && r() < 0.4 ? color : [0xd9bb86, 0xc79f68, 0xe2c899][r() * 3 | 0], size: 0.03 + 0.13 * r() * r(), vel: { x: (bx * ca - bz * sa) * s, y: 0.3 + 2.2 * r(), z: (bz * ca + bx * sa) * s }, owner: owner || "door" });
    }
  }
  function dust(x, y, z, bx, bz, n, tall, op) { const P = C.gpuParticles; if (P && P.emit && eyes(x, z) < 45) P.emit("dust", { x: x, y: y, z: z, n: n, r: 0.2, rUp: tall, vx: bx * 0.6, vy: -0.05, vz: bz * 0.6, vr: 0.3, life: 1.1, size: 0.1, grow: 0.5, color: 0xb9b0a2, op: op, drag: 2.5, buoy: 0 }); }
  function hexOf(l) { let h = null; if (isObj(l.pv)) l.pv.traverse(function (o) { if (h == null && o.isMesh && o.material && o.material.color && !o.userData.mover && !(o.material.map && o.material.map.isCanvasTexture)) h = o.material.color.getHex(); }); return h == null || h === 0xffffff ? 0x6b4a30 : h; }

  // ---------------------------------------------------------------- a blow
  const WEIGHT = { fist: 0.28, boot: 1, shoulder: 1.5, shield: 1.35, tool: 0.7, shot: 0.16 };
  const strong = function (me) { return me && C.careerBuild && C.careerBuild.stats ? C.careerBuild.stats().strength || 1 : 1; }, isMe = function (by) { return !!by && (by === C.player || by.isPlayer === true); };
  // would this blow be the last one
  function would(d, kind, by) { const me = isMe(by), T0 = C.doorTerms ? C.doorTerms(d, me) : { hits: 3 }; return (d._doorWear || 0) + (WEIGHT[kind] || 0.28) * strong(me) + 1e-4 >= T0.hits; }
  /* hit(d, q): a blow on a shut leaf.
       q  x, y, z  where on it      bx, bz  the way of the blow      kind  "fist" "boot" "shoulder" "shield" "tool" "shot"
          power    of its kind (1: a grown man's; WEIGHT says what each kind is worth against a lock)
          by       who, or nothing   gives  true / false: the caller has decided (a police ram, a man told to fail)
          then(gave)
     -> "gave", "held", or null: that is not a shut door */
  function hit(d, q) {
    if (!shut(d)) return null;
    const me = isMe(q.by), T0 = C.doorTerms ? C.doorTerms(d, me) : { hits: 3, locked: false };
    const kind = WEIGHT[q.kind] ? q.kind : "fist", load = (d._doorWear || 0) + WEIGHT[kind] * (q.power == null ? 1 : q.power) * strong(me), gives = q.gives != null ? !!q.gives : load + 1e-4 >= T0.hits;
    d._doorWear = gives ? 0 : load; d._loudT = now();
    const seed = (Math.abs(Math.sin((q.x || 0) * 12.9 + (q.z || 0) * 78.2 + (d.kickN = (d.kickN || 0) + 1) * 3.71)) * 1e6 | 0) + 1;
    const m = { x: q.x, y: q.y, z: q.z, bx: q.bx, bz: q.bz, kind: kind, r: Math.min(1, load / T0.hits), gives: gives, seed: seed, me: me, by: q.by || null };
    // (whose door it was, and who hears it, while it is still a door)
    if (T0.told) try { T0.told(gives, kind, q.by); } catch (e) {}
    if (gives && T0.gave) try { T0.gave(q.by); } catch (e) {}
    const l = show(d, m); say(d, m, l);
    if (q.then) q.then(gives);
    return gives ? "gave" : "held";
  }
  // the blow as it is seen and heard, here or told by another player's game
  function show(d, m) {
    const A = hang(d), r = rng(m.seed); let bl = hyp(m.bx || 0, m.bz || 0);
    if (!A) {                                              // (no leaf to be had: it is opened, that is all there is)
      if (m.gives) { if (street(d)) { d.open = true; d.hold = 2.5; } else { d.forced = true; if (C.cityUnitDoors && C.cityUnitDoors.setOpen) C.cityUnitDoors.setOpen(d, true, "kick", m.by || undefined); } }
      snd("punch", m.x, m.y, m.z, 0.9, m.me); return null;
    }
    let l = A[0]; if (A.length > 1) { const a = (m.x - l.x) * l.ux + (m.z - l.z) * l.uz; if (a > l.L) l = A[1]; }
    const way = ((m.bx || 0) * l.nx + (m.bz || 0) * l.nz) < 0 ? -1 : 1, bx = l.nx * way, bz = l.nz * way, a = clamp((m.x - l.x) * l.ux + (m.z - l.z) * l.uz, 0.04, l.L - 0.04), v = clamp(m.y - l.y0, 0.05, l.H - 0.05);
    void bl; m.way = way; m.a = a; m.v = v; m.leaf = l.i;
    const fist = m.kind === "fist", shot = m.kind === "shot", big = !fist && !shot, f = spot(l, -way, a, v, 0.01);
    // on its hinges: away from the blow, back against the stop, and again
    if (!m.gives) { d.shakeL = l.i; d.shakeT = 0.5; d.shakeA = -way * (shot ? 0.004 : fist ? 0.010 + 0.006 * m.r : 0.030 + 0.030 * m.r); d._ajar = -way * (big ? 0.030 : 0.012) * m.r * m.r; }
    const far = eyes(m.x, m.z);
    if (far < 60) {
      const glass = l.stuff === "glass" && v > 0.35 && v < l.H - 0.2 && a > 0.12 && a < l.L - 0.12;
      snd(l.stuff === "steel" ? "metal_hit" : m.gives ? "door_break" : fist ? "door_knock" : shot ? "door_knock" : "door_kick", m.x, m.y, m.z, m.gives ? 1 : fist ? 0.75 : shot ? 0.5 : 1, m.me);
      if (glass && !shot) {
        const P = l.i ? d.pane2 : d.pane; if (P && P.visible) {
          if (big && (d["_pane" + l.i] || m.gives) || d["_pane" + l.i] >= 3) smash(d, l, way, v, m.me); else { d["_pane" + l.i] = (d["_pane" + l.i] || 0) + (big ? 3 : 1); mark(l, -way, a, v, "glass", big ? 0.72 : 0.42, big ? 0.72 : 0.42, m.seed); snd("glass", m.x, m.y, m.z, 0.35, m.me); }
        }
      } else if (l.stuff === "wood") {
        if (!shot) mark(l, -way, a, v, big ? "boot" : "fist", big ? 0.44 : 0.19, big ? 0.50 : 0.21, m.seed);
        // half way there the wood has parted by the lock as well, and shows on the other face
        if (big && m.r > 0.45 && !(d._latchCut & (1 << l.i))) { d._latchCut = (d._latchCut | 0) | 1 << l.i; for (const s of [-1, 1]) mark(l, s, l.grip.x - 0.03, l.grip.y, "latch", 0.24, 0.62, m.seed + s); }
        if (big) mark(l, way, a, v, "fist", 0.26, 0.34, m.seed + 1);
        chips(f.x, f.y, f.z, -bx, -bz, big ? 5 : shot ? 2 : 2, big ? 1.7 : 1.1, 0.14, r, hexOf(l));
      } else if (!shot) mark(l, -way, a, v, "dent", big ? 0.34 : 0.17, big ? 0.34 : 0.17, m.seed);
      if (!shot) { const J = spot(l, 0, l.L, 1.1, 0); dust(J.x, J.y, J.z, -bx, -bz, big ? 3 : 1, 0.8, big ? 0.16 : 0.09); if (big) dust(f.x, f.y, f.z, -bx, -bz, 2, 0.1, 0.14); }
    }
    if (m.gives) burst(d, l, m);
    return l;
  }
  // the pane out of a glazed leaf
  function smash(d, l, way, v, me) {
    const P = l.i ? d.pane2 : d.pane; if (!P || !P.visible) return; P.visible = false; if (C.losRemoveMany) try { C.losRemoveMany([P]); } catch (e) {}
    (d._doorMarks || []).slice().forEach(function (o) { if (o.parent === l.pv) { drop(d, o); d._doorMarks.splice(d._doorMarks.indexOf(o), 1); } });
    const c = spot(l, 0, l.L / 2, clamp(v, 0.6, 1.7), 0), D = C.debris; if (D && D.glassSpray && eyes(c.x, c.z) < 60) for (const y of [0.7, 1.35]) try { D.glassSpray(c.x, l.y0 + y, c.z, { style: "tempered", dir: { x: l.nx * way, y: 0.1, z: l.nz * way }, power: 1.1, count: PHONE ? 14 : 40, spread: l.L * 0.7 }); } catch (e) {}
    snd("glass", c.x, c.y, c.z, 0.9, me);
  }

  // ---------------------------------------------------------------- it gives way
  const LIVE = [];                              // the doors that are broken: { d, st }
  function clearWay(d) {                        // nothing stands in the doorway from here on
    d._ajar = 0; d.shakeT = 0;
    if (street(d)) {
      d.open = true; d.t = 1; d.tv = 0; d.demolished = d.blown = true; d._kicked = true; d.stay = false; d._who = null;
      if (d.colIn && C.colliderRemove) C.colliderRemove(d.col); d.colIn = false; if (C.doorLeaf) C.doorLeaf.set(d, null, false); if (C.losRemoveMany) C.losRemoveMany([d.leaf, d.leaf2].filter(Boolean));
      for (const p of [d.brass, d.brass2, d.pivot, d.pivot2]) if (p) p.visible = true;
    } else if (C.cityUnitDoors && C.cityUnitDoors.broke) C.cityUnitDoors.broke(d);
  }
  // the lock: out of the frame with a hand of wood on it. What is left on the jamb, what the leaf took along
  function lockOut(l, way, seed, charge, r) {
    const d = l.d, bx = l.nx * way, bz = l.nz * way, g = l.grip.y, wood_ = l.stuff !== "glass", lone = leaves(d).length < 2;
    if (eyes(l.x, l.z) > 45 || !wood_ && !lone) return;
    const J = lone ? l.L + (street(d) ? 0.072 : 0.018) : 0;
    if (lone && wood_) { wound(l, J, g + 0.02, 0.66, -1, seed + 3, false, PHONE ? 9 : 22); const p = box(l, J - 0.012, g + 0.07, way * (l.t + 0.02), 0.004, 0.13, 0.028, 0.5 * (r() < 0.5 ? -1 : 1), false); p.rotateY(0.6 * way); }
    if (wood_) { wound(l, l.L, g, 0.44, 1, seed + 5, true, PHONE ? 7 : 16); box(l, l.L + 0.012, g, 0, 0.034, 0.022, 0.012, 0.22, true); for (const s of [-1, 1]) mark(l, s, l.grip.x - 0.05, g, "latch", 0.30, 0.86, seed + 7 + s); }
    const w = spot(l, 0, l.L, g, 0); chips(w.x, w.y, w.z, bx, bz, wood_ ? 30 : 6, charge ? 7 : 3.6, 0.6, r, hexOf(l)); dust(w.x, w.y, w.z, bx, bz, 6, 0.9, 0.22);
  }
  // a crowbar in the crack: the lock goes, the hinges do not (his hand opens it then)
  function pry(d) {
    const A = shut(d) && hang(d); if (!A) return; const l = A[0], p = spot(l, 0, l.L, l.grip.y, 0), P = C.player && C.player.pos, way = P && (P.x - l.x) * l.nx + (P.z - l.z) * l.nz > 0 ? -1 : 1;
    snd("door_break", p.x, p.y, p.z, 0.7, true); lockOut(l, way, (d.kickN = (d.kickN || 0) + 1) * 37 + 5, false, rng(d.kickN * 53 + 11));
  }
  /* m: as in hit (way, a, v, seed, kind); kind "charge": blown off, not kicked in */
  function burst(d, l, m) {
    const A = leaves(d), r = rng(m.seed + 17), charge = m.kind === "charge", way = m.way || 1;
    const st = d._broken = { seed: m.seed, way: way, leaf: l.i, charge: charge, at: now(), bodies: [], rest: [], me: !!m.me, mine: !m.told };
    clearWay(d); LIVE.push(d); if (l.stuff === "glass") smash(d, l, way, m.v || 1, m.me);
    lockOut(l, way, m.seed, charge, r);
    if (m.me && C.shake) C.shake(charge ? 0 : 0.34);
    for (const k of A) loosen(d, k, st, k === l || charge, r);
    if (!st.bodies.length) lay(d, st);
  }
  function loosen(d, l, st, falls, r) {
    // (two leaves hang from two sides: what is in for the one is out for the other)
    const LB = C.looseBody, l0 = leaves(d)[st.leaf] || l, way = st.way * (l.nx * l0.nx + l.nz * l0.nz < 0 ? -1 : 1); if (!LB || !isObj(l.pv) || eyes(l.x, l.z) > 140) return;
    const hx = l.L / 2, hy = l.H / 2, hz = l.t, P = []; for (const x of [-hx + 0.06, 0, hx - 0.01]) for (const y of [-hy, 0, hy]) for (const z of [-hz, hz]) P.push([x, y, z]);
    const cx = l.x + l.ux * hx, cz = l.z + l.uz * hx, cy = l.y0 + hy, yaw = Math.atan2(-l.uz, l.ux), foot = l.y0 - l.gap, inward = !street(d) || way * (l.nx * d.inx + l.nz * d.inz) > 0;
    const PM = l.pv.parent, inv = (PM.updateWorldMatrix(true, false), new T.Matrix4().copy(PM.matrixWorld).invert()), rel = new T.Matrix4().makeRotationY(yaw).setPosition(cx, cy, cz).invert().multiply(shutFrame(l, _m2));
    const pins = falls && st.charge ? [] : [1, -1].map(function (s) { return { p: [-hx, s * hy * 0.74, 0], x: l.x, y: cy + s * hy * 0.74, z: l.z, on: true }; });
    // what one walks on round here, and how much higher than under the shut leaf the boards of the room lie (they are laid on it)
    const DK = (C.platforms || []).filter(function (k) { return k.minX < l.x + 4 && k.maxX > l.x - 4 && k.minZ < l.z + 4 && k.maxZ > l.z - 4 && k.top < foot + 0.16 && k.top > foot - 2.5; }), ix = cx + l.nx * way * 0.9, iz = cz + l.nz * way * 0.9;
    let deck = street(d) ? foot : d.floorY || foot; for (const k of DK) if (k.top > deck && ix > k.minX && ix < k.maxX && iz > k.minZ && iz < k.maxZ) deck = k.top;
    const rises = Math.max(0, deck + 0.024 - foot); let rise = 0;
    let top = 0, was = 0, slapped = false, a1 = 0.26 + 0.2 * r(), hinge = 0;
    const b = LB.add({
      half: [hx, hy, hz], mass: l.stuff === "glass" ? 38 : l.stuff === "steel" ? 60 : 27, points: P, rad: 0.012, quiet: true, owner: d, pins: pins,
      at: function () { return { x: cx, y: cy, z: cz, yaw: yaw }; },
      // (inside, the floor is the one it stood on; blown out of a house it is whatever lies out there)
      floor: function (x, z) {
        if (inward) return foot + rise; let f = C.floorAt ? +C.floorAt(x, z, foot + 0.3) : foot; if (!isFinite(f) || f < foot - 2.5) f = foot;
        for (const k of DK) if (k.top > f && x > k.minX && x < k.maxX && z > k.minZ && z < k.maxZ) f = k.top; return Math.min(f, foot);
      },
      draw: function (q) { const R = q.R; _m.set(R[0], R[1], R[2], q.x, R[3], R[4], R[5], q.y, R[6], R[7], R[8], q.z, 0, 0, 0, 1).multiply(rel).premultiply(inv); _m.decompose(l.pv.position, l.pv.quaternion, _p); },
      tick: function (q, dt) {
        const R = q.R, a = Math.acos(clamp(R[0] * l.ux + R[6] * l.uz, -1, 1)), tilt = Math.abs(R[4]);
        if (falls) rise = rises * clamp((0.75 - tilt) / 0.5, 0, 1);
        if (pins.length && falls) {
          /* THE HINGES GO ONE AFTER THE OTHER. The upper one first: the boot lifts the leaf as it throws it, and the
             screws up there have only the thin of the frame. Then for a moment it stands on the lower one, going
             over; and then that one is out too. */
          if (pins[0].on && (a > a1 || q.t > 0.5)) { pins[0].on = false; top = q.t; unhinge(l, 1, st, way, r); const k = 1.7; q.wx += k * way * l.nz * 0.9; q.wz -= k * way * l.nx * 0.9; q.wy *= 0.42; }
          else if (!pins[0].on && pins[1].on && (q.t - top > 0.07 + 0.06 * hinge || a > 1.1)) { pins[1].on = false; unhinge(l, 0, st, way, r); q.wy *= 0.55; q.vy += 0.25; const al = q.vx * l.ux + q.vz * l.uz; q.vx -= al * 0.75 * l.ux; q.vz -= al * 0.75 * l.uz; }      // (it goes on in, the way it was kicked, more than round)
        } else if (pins.length) {                                           // (hinges that held: they are not oiled, and there is a wall beside them)
          let k = Math.max(0, 1 - 1.6 * dt); if (a > 1.56 && a > was) { k = -0.22; if (Math.abs(q.wy) > 0.8) snd("door_knock", q.x, q.y, q.z, 0.6, st.me); }
          q.wy *= k; if (k < 0) { q.vx *= k; q.vz *= k; } was = a;
        }
        if (!slapped && tilt < 0.34 && q.y < foot + hx * 0.55) { slapped = true; slap(l, q, foot + rise, st); }
        // (it lands on the air under it: a flat leaf comes up a finger's width and is down again)
        if (slapped) { const k = Math.max(0, 1 - 9 * dt); q.wx *= k; q.wz *= k; if (q.vy > 0.3) q.vy = 0.3; }
      },
      rest: function (q) { st.rest[l.i] = [q.x, q.y, q.z, q.q[0], q.q[1], q.q[2], q.q[3]].map(function (v) { return Math.round(v * 1e4) / 1e4; }); lies(d, l, st, q); },
    });
    b.leaf = l; st.bodies.push(b); hinge = r();
    const w = falls ? (st.charge ? 2.5 : 7.4) : 3.6, v = st.charge ? 8.5 : w * hx, bx = l.nx * way, bz = l.nz * way;
    // (round the hinge line: the way of the blow is minus n for a turn the way y counts)
    if (!LB.wake(b, { vx: bx * v, vy: st.charge ? 1.4 : 0, vz: bz * v, wx: st.charge ? bz * 2.6 : 0, wy: -way * w * (st.charge ? r() - 0.5 : 1), wz: st.charge ? -bx * 2.6 : 0 }, "burst")) { LB.remove(b); st.bodies.pop(); }
  }
  // a hinge out of its jamb: its own small hole, the leaf of brass left hanging, a snap
  function unhinge(l, up, st, way, r) {
    const y = up ? l.H - 0.27 : 0.25, p = spot(l, 0, 0, y, 0); if (eyes(p.x, p.z) > 45) return;
    if (l.stuff === "wood") { wound(l, street(l.d) ? -0.072 : -0.018, y, 0.20, 1, st.seed + 11 + up, false, PHONE ? 4 : 8); chips(p.x, p.y, p.z, l.nx * way, l.nz * way, 7, 2.2, 0.12, r, null); }
    box(l, street(l.d) ? -0.05 : 0.0, y, way * (l.t + 0.012), 0.034, 0.085, 0.003, 0.35 * (up ? 1 : -1), false); snd("door_kick", p.x, p.y, p.z, 0.45, st.me);
  }
  // flat on the floor: the slap of it, and the air it drives out from under
  function slap(l, q, foot, st) {
    snd("door_fall", q.x, foot + 0.1, q.z, 1, st.me); const e = eyes(q.x, q.z); if (e > 45) return; if (e < 7 && C.shake) C.shake(0.22 * (1 - e / 8));
    const R = q.R; for (let i = 0; i < 8; i++) { const a = [-1, -0.33, 0.33, 1][i & 3] * q.hx, s = i < 4 ? -1 : 1, x = q.x + R[0] * a + R[1] * s * q.hy, z = q.z + R[6] * a + R[7] * s * q.hy, h = hyp(x - q.x, z - q.z) || 1; dust(x, foot + 0.05, z, (x - q.x) / h * 1.8, (z - q.z) / h * 1.8, PHONE ? 1 : 2, 0.05, 0.17); }
  }
  const LEAN = [];
  // it lies still: whoever runs into one that only leans has it down; one on its hinges is a wall where it stands
  function lies(d, l, st, q) {
    const up = Math.abs(q.R[4]) > 0.4; if (st.bodies.some(function (b) { return b.o.pins.some(function (p) { return p.on; }) && b === q; })) { if (C.doorLeaf) C.doorLeaf.set(st, [l.pv], true); }
    else if (up && LEAN.indexOf(q) < 0) LEAN.push(q);
    tell(d, st);
  }
  // no body for it (far off, a machine with its hands full, told by somebody else): it is laid down
  function lay(d, st) {
    const A = hang(d); if (!A) return; for (const l of A) {
      const R = st.rest[l.i], falls = l.i === st.leaf || st.charge, pv = l.pv, PM = pv.parent; if (!PM) continue; PM.updateWorldMatrix(true, false); const inv = new T.Matrix4().copy(PM.matrixWorld).invert(), hx = l.L / 2, hy = l.H / 2, way = st.way, yaw = Math.atan2(-l.uz, l.ux);
      const rel = new T.Matrix4().makeRotationY(yaw).setPosition(l.x + l.ux * hx, l.y0 + hy, l.z + l.uz * hx).invert().multiply(shutFrame(l, _m2)), W = new T.Matrix4();
      if (R) W.compose(new T.Vector3(R[0], R[1], R[2]), new T.Quaternion(R[3], R[4], R[5], R[6]), _s);
      else if (falls) W.makeRotationFromQuaternion(new T.Quaternion().setFromAxisAngle(new T.Vector3(l.ux, 0, l.uz), way * Math.PI / 2 * 0.99)).multiply(new T.Matrix4().makeRotationY(yaw)).setPosition(l.x + l.ux * hx + l.nx * way * (hy + 0.35), l.y0 - l.gap + l.t + 0.012, l.z + l.uz * hx + l.nz * way * (hy + 0.35));
      else { const a = -way * 1.3; W.makeRotationY(yaw + a).setPosition(l.x + Math.cos(yaw + a) * hx, l.y0 + hy, l.z - Math.sin(yaw + a) * hx); }
      W.multiply(rel).premultiply(inv).decompose(pv.position, pv.quaternion, _p); if (!falls && C.doorLeaf) C.doorLeaf.set(st, [pv], true);
    }
  }
  function loose(d, st) { for (const b of st.bodies) { if (C.looseBody) C.looseBody.remove(b); const i = LEAN.indexOf(b); if (i >= 0) LEAN.splice(i, 1); } st.bodies.length = 0; if (C.doorLeaf) C.doorLeaf.set(st, null, false); }
  // the building it was in is gone (streamed out, torn down): the leaf goes with it, what is known of it stays
  function gone(d) { const st = d && d._broken; if (!st) return; loose(d, st); d._broken = null; const i = LIVE.indexOf(d); if (i >= 0) LIVE.splice(i, 1); }
  // hung again, as it was
  function mend(d, quiet) {
    if (!d) return; const st = d._broken; if (st) loose(d, st);
    for (const o of (d._doorBits || []).slice()) drop(d, o); d._doorBits = null; d._doorMarks = null; d._doorWear = 0; d._latchCut = 0; d._ajar = 0; d._pane0 = d._pane1 = 0;
    for (const p of [d.pane, d.pane2]) if (p) p.visible = true;
    if (!quiet) { const k = keyOf(d); STATE.delete(k); }
    if (!st) return; d._broken = null; const i = LIVE.indexOf(d); if (i >= 0) LIVE.splice(i, 1);
    for (const l of leaves(d)) if (isObj(l.pv) && l.home) { l.pv.position.copy(l.home.p); l.pv.quaternion.identity(); l.pv.rotation.set(0, 0, 0); }
    d.open = false; d.t = 0; d.tv = 0;
    if (street(d)) { d.blown = d.demolished = d._kicked = false; d.hold = 0; for (const l of [d.leaf, d.leaf2]) if (l && C.losAdd) C.losAdd(l); if (!d.colIn && C.colliderAdd) { if (C.colliders.indexOf(d.col) < 0) C.colliderAdd(d.col); d.colIn = true; } }
    else { d.forced = false; if (C.cityUnitDoors && C.cityUnitDoors.reshut) C.cityUnitDoors.reshut(d); }
  }

  // ---------------------------------------------------------------- every frame
  /* A LEAF THAT ONLY LEANS on something goes over when a body walks into it. And a door somebody has had hung again
     (its record says it is not forced any more: a motel's morning, a shop that opens, your landlord) is hung again,
     when nobody is looking at it. */
  let slow = 0;
  const bodies = function () { return [C.cityPeds, C.cityCops]; };
  function push(b, p, vx, vz) {
    if (!p || !p.pos && !p.x) return false; const q = p.pos || p, R = b.R, dx = q.x - b.x, dz = q.z - b.z; if (dx * dx + dz * dz > 2.6 || Math.abs((q.y || 0) + 0.9 - b.y) > 1.6) return false;
    const a = clamp(dx * R[0] + dz * R[6], -b.hx, b.hx), ux = R[1], uz = R[7], c = clamp(dx * ux + dz * uz, -b.hy, b.hy), ex = dx - R[0] * a - ux * c, ez = dz - R[6] * a - uz * c; if (ex * ex + ez * ez > 0.2) return false;
    const v = hyp(vx, vz); if (v < 0.3) return false; const f = b.m * Math.min(2.4, 0.7 + v * 0.5); C.looseBody.shove(b, b.x + R[1] * b.hy * 0.7, b.y + Math.abs(R[4]) * b.hy * 0.7, b.z + R[7] * b.hy * 0.7, vx / v * f, 0, vz / v * f); return true;
  }
  if (C.onUpdate) C.onUpdate(34.42, function (dt) {
    if (!G() || G().mode !== "city") return;
    for (let i = LEAN.length - 1; i >= 0; i--) {
      const b = LEAN[i]; if (b.dead || Math.abs(b.R[4]) < 0.4) { LEAN.splice(i, 1); continue; } if (b.awake) continue;
      const P = C.player; if (P && P.pos && !P.dead && push(b, P, P.moveX || 0, P.moveZ || 0)) continue;
      for (const L of bodies()) if (L) for (const p of L) if (p && !p.dead && !p.culled && p._mv && push(b, p, p._mv.vx || 0, p._mv.vz || 0)) break;
    }
    if ((slow -= dt || 0.016) > 0) return; slow = 0.5;
    const P = C.player && C.player.pos;
    for (let i = LIVE.length - 1; i >= 0; i--) { const d = LIVE[i], x = street(d) ? d.wx : d.x, z = street(d) ? d.wz : d.z; if ((street(d) ? !d._kicked : !d.forced) && now() - d._broken.at > 5 && (!P || hyp(P.x - x, P.z - z) > 26) && (!C.unseen || C.unseen({ x: x, z: z, y: street(d) ? d.doorY : d.floorY, r: 3, h: 2.6 }))) mend(d); }
    again();
  });

  // ---------------------------------------------------------------- the same door for everybody
  const STATE = new Map();          // key -> { w wear, b [way, leaf, seed, charge], r rest, o open }: every door that is not as it was hung
  const _tell = [];
  function keyOf(d) { return street(d) ? "s" + d.wx.toFixed(1) + "," + d.wz.toFixed(1) + (d.doorY != null ? "," + Math.round(d.doorY) : "") : "u" + d.id + "@" + Math.round(d.floorY || 0); }
  let units = null, unitN = -1;
  function find(k) {
    if (k[0] === "s") { const L = C.cityDoorsGet ? C.cityDoorsGet() : []; for (let i = 0; i < L.length; i++) if (keyOf(L[i]) === k) return L[i]; return null; }
    const U = C.cityUnitDoors; if (!U || !U.all) return null; const n = U.count ? U.count() : -2; if (!units || n !== unitN) { unitN = n; units = new Map(); for (const d of U.all()) { const q = keyOf(d); if (!units.has(q)) units.set(q, d); } } const d = units.get(k); return d || null;
  }
  const net = function () { const n = C.net; return n && n.active && n.sendEv ? n : null; };
  const R2 = function (v) { return Math.round((v || 0) * 100) / 100; };
  function note(k) { let s = STATE.get(k); if (!s) STATE.set(k, s = { w: 0, b: 0, r: 0, o: 0 }); return s; }
  let hearing = 0;
  function say(d, m, l) {
    const k = keyOf(d), s = note(k); s.w = R2(d._doorWear || 0); if (m.gives) { s.b = [m.way || 1, l ? l.i : 0, m.seed, m.kind === "charge" ? 1 : 0]; s.w = 0; }
    const n = net(); if (!n || hearing || !n.players || !n.players.size) return;
    n.sendEv({ e: "door", k: k, p: [R2(m.x), R2(m.y), R2(m.z), R2(m.bx), R2(m.bz)], c: m.kind, w: s.w, g: m.gives ? 1 : 0, r: R2(m.r), s: m.seed });
  }
  // where it came to lie: from him who broke it, once every leaf of it lies still
  function tell(d, st) {
    if (st.bodies.some(function (b) { return !st.rest[b.leaf.i]; })) return; const k = keyOf(d), s = note(k); if (st.mine || !s.r) s.r = st.rest.slice(); if (!s.b) s.b = [st.way, st.leaf, st.seed, st.charge ? 1 : 0];
    const n = net(); if (st.mine && n && n.players && n.players.size) n.sendEv({ e: "door", k: k, r: s.r.map(function (q) { return q || 0; }) });
  }
  // the player has opened it, or shut it, and it stays so
  function moved(d, open) {
    if (hearing || d._broken) return; const k = keyOf(d), s = note(k); s.o = open ? 1 : 0; if (!open && !s.w && !s.b) STATE.delete(k);
    const n = net(); if (n && n.players && n.players.size) n.sendEv({ e: "door", k: k, o: s.o });
  }
  function setOpen(d, open) {
    hearing++; try { if (street(d)) { d.open = d.stay = d._staySaid = !!open; d.hold = open ? 1.8 : 0; } else if (C.cityUnitDoors) C.cityUnitDoors.setOpen(d, !!open, "told"); } finally { hearing--; }
  }
  // what is known of it, done to it without a word (it has only now come into this world, or its house has come back)
  function relay(d, s) {
    if (s.b && !d._broken) { const A = hang(d); if (!A) return; const st = d._broken = { seed: s.b[2], way: s.b[0], leaf: s.b[1], charge: !!s.b[3], at: now(), bodies: [], rest: (s.r || []).map(function (q) { return q || undefined; }), me: false, mine: false }; clearWay(d); if (!street(d)) d.forced = true; for (const p of [d.pane, d.pane2]) if (p && A[st.leaf] && A[st.leaf].stuff === "glass" && p === (st.leaf ? d.pane2 : d.pane)) p.visible = false; LIVE.push(d); lay(d, st); }
    else if (!s.b) { if (s.w > (d._doorWear || 0)) d._doorWear = s.w; if (s.o != null && !!s.o !== !!d.open && s.told) setOpen(d, s.o); }
    s.told = 0;
  }
  let look = 0;
  function again() { if (!STATE.size) return; if (++look > 1e9) look = 0; STATE.forEach(function (s, k) { if (!s.told && !s.b) return; const d = find(k); if (d && (s.told || !d._broken)) relay(d, s); }); }
  function wire() {
    const n = C.net; if (!n || !n.onEv || n._doorwork) return; n._doorwork = true;
    n.onEv("door", function (m) {
      if (typeof m.k !== "string" || m.k.length > 90 || (G() && G().mode !== "city")) return; const s = note(m.k), d = find(m.k);
      if (Array.isArray(m.r)) { s.r = m.r.slice(0, 2).map(function (q) { return Array.isArray(q) && q.length === 7 && q.every(Number.isFinite) ? q : 0; }); settle(d, s); return; }
      if (m.o != null) { s.o = m.o ? 1 : 0; if (d && !!d.open !== !!s.o) setOpen(d, s.o); else if (!d) s.told = 1; return; }
      if (!Array.isArray(m.p) || m.p.length !== 5 || !m.p.every(Number.isFinite)) return;
      s.w = +m.w || 0; const B = { x: m.p[0], y: m.p[1], z: m.p[2], bx: m.p[3], bz: m.p[4], kind: WEIGHT[m.c] || m.c === "charge" ? m.c : "fist", r: clamp(+m.r || 0, 0, 1), gives: !!m.g, seed: (Math.abs(+m.s) | 0) + 0 || 1, me: false, told: true };
      if (m.g) s.b = [1, 0, B.seed, m.c === "charge" ? 1 : 0]; if (!d) { s.told = 1; return; }
      if (d._broken) return; if (!shut(d)) { if (!m.g) return; setOpen(d, false); d.open = false; d.t = 0; }
      d._doorWear = s.w; const l = B.kind === "charge" ? blast(d, { x: B.x, y: B.y, z: B.z }, B) : show(d, B); if (!street(d) && m.g) d.forced = true; if (l && m.g) s.b = [B.way || 1, l.i, B.seed, s.b[3]];
    });
    n.onEv("doors", function (m) { if (!Array.isArray(m.l) || m.id !== n.hostId) return; for (const q of m.l) if (Array.isArray(q) && typeof q[0] === "string") { const s = note(q[0]); s.w = +q[1] || 0; s.b = Array.isArray(q[2]) ? q[2] : 0; s.r = Array.isArray(q[3]) ? q[3] : 0; s.o = q[4] ? 1 : 0; s.told = 1; } });
    n.on("join", function (m) {
      if (!n.isHost || !n.isHost() || !STATE.size) return; const l = []; STATE.forEach(function (s, k) { l.push([k, s.w, s.b || 0, s.r ? s.r.map(function (q) { return q || 0; }) : 0, s.o]); });
      for (let i = 0; i < l.length; i += 24) n.sendEv({ e: "doors", to: m.id, l: l.slice(i, i + 24) });
    });
  }
  // the other game's leaf lies a hand from mine: mine is drawn over to it once it is still
  function settle(d, s) { const st = d && d._broken; if (!st || st.mine) return; const put = function () { if (d._broken !== st) return; if (st.bodies.some(function (b) { return b.awake; }) && now() - st.at < 6) { setTimeout(put, 400); return; } st.rest = s.r.map(function (q) { return q || undefined; }); loose(d, st); lay(d, st); }; put(); }
  wire(); if (C.onAlways) { let w = 0; C.onAlways(46.32, function () { if (!w && C.net && C.net.onEv) { w = 1; wire(); } }); }

  // ---------------------------------------------------------------- shots and charges
  /* A ROUND INTO A LEAF is a blow too, a small one, but two hands round the lock it is the lock that takes it: a
     shotgun there is how doors are opened. (Every mark a bullet leaves goes through one call. With others in the
     game only the host counts them: he sees every shot.) */
  function shot(p, n) {
    if (!p || !isFinite(p.x) || !G() || G().mode !== "city") return; const N0 = C.net; if (N0 && N0.active && N0.isHost && !N0.isHost()) return;
    const L = nearDoors(p.x, p.z, 1.2, p.y); for (let i = 0; i < L.length; i++) {
      const d = L[i]; if (!shut(d)) continue; for (const l of leaves(d)) {
        const s = (p.x - l.x) * l.nx + (p.z - l.z) * l.nz, a = (p.x - l.x) * l.ux + (p.z - l.z) * l.uz, v = p.y - l.y0; if (Math.abs(s) > l.t + 0.09 || a < 0 || a > l.L || v < 0 || v > l.H) continue;
        const lock = Math.abs(a - l.grip.x) < 0.17 && Math.abs(v - l.grip.y) < 0.24, w = n && isFinite(n.x) && Math.abs(n.x * l.nx + n.z * l.nz) > 0.2 ? -Math.sign(n.x * l.nx + n.z * l.nz) : -Math.sign(s) || 1; hit(d, { x: p.x, y: p.y, z: p.z, bx: l.nx * w, bz: l.nz * w, kind: "shot", power: lock ? 2.6 : 1 }); return;
      }
    }
  }
  let wired = 0;
  if (C.onUpdate) C.onUpdate(0.34, function () { if (wired || !C.bulletImpact) return; wired = 1; const f = C.bulletImpact; C.bulletImpact = function (p, n) { const r = f.apply(this, arguments); shot(p, n); return r; }; for (const k in f) C.bulletImpact[k] = f[k]; });
  // a charge stuck to it (city/explosives.js): off its hinges and into the room, both leaves of two
  function blast(d, p, told) {
    if (!d || d._broken || d.demolished && !told || d.sliding) return null; const A = hang(d); if (!A) return null; const b = before(d, p), l = b.L, m = { x: p.x, y: p.y, z: p.z, bx: -b.nx, bz: -b.nz, kind: "charge", r: 1, gives: true, seed: told ? told.seed : (Math.abs(Math.sin(p.x * 12.9 + p.z * 78.2) * 1e6) | 0) + 1, way: -b.side, v: clamp(p.y - l.y0, 0.1, l.H), a: b.a, me: false, told: !!told };
    burst(d, l, m); if (!told) say(d, m, l); return l;
  }

  C.doorwork = { pry: pry, leaves: leaves, ray: ray, would: would, before: before, spot: spot, shut: shut, hang: hang, hit: hit, blast: blast, mend: mend, gone: gone, moved: moved, key: keyOf, find: find, state: STATE, broken: LIVE,
    reset: function () { for (const d of LIVE.slice()) mend(d); STATE.clear(); units = null; } };
})();
