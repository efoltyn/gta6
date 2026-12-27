/* ============================================================
   entities/riotshield.js   CBZ.riotShield: THE RIOT SHIELD.

   One shield for everybody: the prison's response team, the city's police and
   SWAT, the police of NPC War, the player, the racks, the ground.

   Two of them:
     clear      24 x 36 in of curved 4.5 mm polycarbonate, rubber round its edge
     ballistic  a black fibre shield with a thick window, for SWAT

   THE OBJECT   model(kind, {word}) -> a group. Its frame: +Z the way it faces, +Y up,
                +X the left hand of the man behind it, the middle of the sheet at 0.
                userData.shield: its wear { kind, hp, marks, gone }, which stays with
                it from hand to hand.
   HOLDING      take(ch, obj | kind, o)   on his left arm: forearm in the strap, fist round the grip (o.sling: on his back)
                guard(ch, on)             up before him, or low at his side
                sling(ch, on)             on his back, or off it again
                drop(ch, v)  setDown(ch)  out of his hand, it falls as itself; stood down before him, against the wall there
                clear(ch)  hide(ch, on)   gone without falling; his, and not drawn
                of(ch)  held(ch)          how he has it, or null; the same, only on his arm and whole
   LYING ABOUT  rack(root, kind, word, list), put(obj, ...), fall(obj, ...), nearest(x, y, z, r)
   STOPPING     ray(o, d, reach, skip)    the nearest held shield a line meets
                meets(ch, a, b, r)        does this step of a fist, a bat, a bottle meet his
                hit(ch | obj, h)          h { s, y, round | melee, dir } -> how much of it goes on, 0..1
                against(ch, x, z, what, by, o)     a hurt somebody else decided: what of it reaches him, 0..1
                stops(ch, x, y, z, dx, dy, dz, what)     something flung: true when the sheet had it
                faces(ch, x, z)           1 from before him .. 0 from the side
                shock(ch, dx, dz, k)      a blast
                shatter(ch | obj)         in pieces, now
   A BLOW       BLOWS (entities/shieldarm.js), thrown by systems/verbs_strike.js
   ONLINE       onHit, onBreak, onDrop, onBlow: hooks of systems/shieldhand.js

   Units: metres, in the frame of the upper body (character.js `body`), as entities/carry.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.riotShield) return;
  const V3 = THREE.Vector3, QT = THREE.Quaternion, M4 = THREE.Matrix4;
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x), sm = (k) => k * k * (3 - 2 * k), lerp = (a, b, t) => a + (b - a) * t;
  const step = (a, b, x) => sm(cl((x - a) / (b - a), 0, 1));
  const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
  function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---- the two of them ---------------------------------------------------------------
  /* s: along the sheet's curve, y: up it. win: the window of the ballistic one [s0, s1, y0, y1] */
  const KINDS = {
    clear: { id: "clear", w: 0.61, h: 0.915, R: 0.95, t: 0.0045, rr: 0.055, rim: 1, kg: 3.0, hp: 100, word: "POLICE" },
    ballistic: { id: "ballistic", w: 0.53, h: 0.87, R: 1.7, t: 0.016, rr: 0.05, rim: 1.35, kg: 8.5, hp: 100, word: "POLICE", win: [-0.135, 0.135, 0.205, 0.305] },
  };
  /* THE ARM BEHIND IT. The bar he grips, and the line of his forearm from the wrist to the elbow:
     across the back of the sheet, the elbow a little lower than the fist. */
  const gripOf = (K) => new V3(-0.075, 0.095, -0.0875 - K.t), FORE = new V3(0.982, -0.17, -0.075).normalize(), LIFT = 0.026;   // (LIFT: the forearm runs this much nearer the sheet than the bar)
  for (const k in KINDS) KINDS[k].grip = gripOf(KINDS[k]);
  const PAD = [0.12, 0.27];                                       // (where the pad and the strap are along it, from the bar)

  function at(K, s, y, d, out) { const a = s / K.R; return out.set(Math.sin(a) * (K.R + d), y, Math.cos(a) * (K.R + d) - K.R); }
  function outline(K) {
    const w = K.w / 2, h = K.h / 2, r = K.rr, P = [], n = 5, arc = (cx, cy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI / 2) * i / n; P.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
    const along = (x0, y0, x1, y1, m) => { for (let i = 1; i < m; i++) P.push([lerp(x0, x1, i / m), lerp(y0, y1, i / m)]); };
    arc(w - r, h - r, 0); along(w - r, h, -w + r, h, 9); arc(-w + r, h - r, Math.PI / 2); along(-w, h - r, -w, -h + r, 9);
    arc(-w + r, -h + r, Math.PI); along(-w + r, -h, w - r, -h, 9); arc(w - r, -h + r, Math.PI * 1.5); along(w, -h + r, w, h - r, 9);
    return P;
  }
  const cut = (P, nx, ny, c) => {                                  // the part of a convex outline where nx s + ny y <= c
    const O = [];
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c; if (da <= 0) O.push(a); if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); O.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } }
    return O;
  };
  /* THE PIECES IT BREAKS INTO: the sheet is made of them from the start, so what flies off is what is missing. */
  function pieces(K) {
    const rnd = dice(K.win ? 77 : 41), O = outline(K), w = K.w / 2, h = K.h / 2, C = [];
    const field = (P, x0, x1, y0, y1, nx, ny) => {
      const S = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) S.push([lerp(x0, x1, (i + 0.5 + (rnd() - 0.5) * 0.8) / nx), lerp(y0, y1, (j + 0.5 + (rnd() - 0.5) * 0.8) / ny)]);
      for (const a of S) { let Q = P; for (const b of S) { if (a === b) continue; const nx2 = b[0] - a[0], ny2 = b[1] - a[1]; Q = cut(Q, nx2, ny2, (b[0] * b[0] + b[1] * b[1] - a[0] * a[0] - a[1] * a[1]) / 2); if (Q.length < 3) break; } if (Q.length > 2) C.push(Q); }
    };
    if (!K.win) field(O, -w, w, -h, h, 4, 5);
    else {
      const [s0, s1, y0, y1] = K.win;
      field(cut(O, 0, -1, -y1), -w, w, y1, h, 3, 1); const mid = cut(cut(O, 0, 1, y1), 0, -1, -y0); field(cut(mid, 1, 0, s0), -w, s0, y0, y1, 1, 1); field(cut(mid, -1, 0, -s1), s1, w, y0, y1, 1, 1);
      field(cut(O, 0, 1, y0), -w, w, -h, y0, 3, 3);
    }
    return C.map((P) => { let x = 0, y = 0; for (const p of P) { x += p[0]; y += p[1]; } return { P, x: x / P.length, y: y / P.length }; });
  }

  // ---- geometry ------------------------------------------------------------------------
  const EDGE_V = 0.012, FACE = (v) => 0.03 + 0.97 * v;              // (the lowest strip of the picture is the colour of a broken edge)
  const _p = new V3(), _q0 = new V3(), _n = new V3();
  function sheetOf(K, C) {
    const pos = [], nor = [], uv = [], idx = [], face = [], wall = [], w = K.w, h = K.h, T = K.t;
    const put = (s, y, d, back) => { at(K, s, y, d, _p); const a = s / K.R, k = back ? -1 : 1; pos.push(_p.x, _p.y, _p.z); nor.push(Math.sin(a) * k, 0, Math.cos(a) * k); uv.push(s / w + 0.5, FACE((y / h + 0.5) * (back ? 0.46 : 1))); return pos.length / 3 - 1; };
    for (const c of C) {
      const from = idx.length, fan = (d, back) => { const m = put(c.x, c.y, d, back), r = c.P.map((p) => put(p[0], p[1], d, back)); for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; back ? idx.push(m, r[j], r[i]) : idx.push(m, r[i], r[j]); } };
      fan(0, false); if (K.win) fan(-T, true);
      face.push([from, idx.length - from]); const w0 = idx.length;
      for (let i = 0; i < c.P.length; i++) {
        const a = c.P[i], b = c.P[(i + 1) % c.P.length], ox = b[1] - a[1], oy = a[0] - b[0], l = Math.hypot(ox, oy) || 1, i0 = pos.length / 3;
        for (const [p, d] of [[a, 0], [b, 0], [b, -T], [a, -T]]) { at(K, p[0], p[1], d, _p); const an = p[0] / K.R; pos.push(_p.x, _p.y, _p.z); nor.push(ox / l * Math.cos(an), oy / l, -ox / l * Math.sin(an)); uv.push(p[0] / w + 0.5, EDGE_V); }
        idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
      }
      wall.push([w0, idx.length - w0]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    return { g, idx, face, wall };
  }
  const RUBBER = 0x07080a, STEEL = 0x1a1c1f, FOAM = 0x0b0b0c, WEB = 0x0f1012, GRIPC = 0x08090a, BOLT = 0x2c2f33;   // (as light: colour management is off, 0x14 is a mid grey in the sun)
  const _c = new THREE.Color(), _m = new M4(), _m2 = new M4(), _e = new THREE.Euler();
  // solid parts in one colour each, in one mesh
  function Parts() {
    const pos = [], nor = [], col = [], idx = [];
    return {
      pos, nor, col, idx,
      add(g, hex, m) {
        const from = idx.length, b = pos.length / 3, P = g.attributes.position, N = g.attributes.normal; _c.setHex(hex); const nm = new THREE.Matrix3().getNormalMatrix(m || _m2.identity());
        for (let i = 0; i < P.count; i++) { _p.fromBufferAttribute(P, i); if (m) _p.applyMatrix4(m); _n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); pos.push(_p.x, _p.y, _p.z); nor.push(_n.x, _n.y, _n.z); col.push(_c.r, _c.g, _c.b); }
        if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(b + g.index.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(b + i);
        return [from, idx.length - from];
      },
      geo() { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); return g; },
    };
  }
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), rod = (r, h, n) => new THREE.CylinderGeometry(r, r, h, n || 8);
  const place = (x, y, z, rx, ry, rz) => new M4().makeRotationFromEuler(_e.set(rx || 0, ry || 0, rz || 0)).setPosition(x, y, z);
  // the frame of the forearm: x from the wrist to the elbow, z at the sheet
  function armFrame(K) { const GRIP = K.grip; const z = new V3(0, 0, 1).addScaledVector(FORE, -FORE.z).normalize(), y = new V3().crossVectors(z, FORE); return new M4().makeBasis(FORE, y, z).setPosition(GRIP.x, GRIP.y, GRIP.z + LIFT); }
  // the U of rubber round it, one length of it to each step of the outline
  const SECTION = [[-0.013, 0.0068], [0.0015, 0.0078], [0.0062, 0.0045], [0.0062, -0.0045], [0.0015, -0.0078], [-0.013, -0.0068]];
  function edgeOf(K, U, sect, skip) {
    const O = outline(K), L = [], n = O.length, z0 = K.win ? -K.t / 2 : 0;
    for (let i = 0; i < n; i += skip) L.push(O[i]);
    const m = L.length, ring = L.map((p, i) => { const a = L[(i + m - 1) % m], b = L[(i + 1) % m], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; return { p, o: [ty / l, -tx / l] }; });
    const segs = [];
    for (let i = 0; i < m; i++) {
      const A = ring[i], B = ring[(i + 1) % m], pos = [], nor = [], idx = [], k = K.rim, ns = sect.length;
      for (const R of [A, B]) for (let j = 0; j < ns; j++) {
        const q = sect[j], q0 = sect[Math.max(0, j - 1)], q1 = sect[Math.min(ns - 1, j + 1)]; at(K, R.p[0] + R.o[0] * q[0] * k, R.p[1] + R.o[1] * q[0] * k, z0 + q[1] * k, _p); const an = R.p[0] / K.R, na = -(q1[1] - q0[1]), nb = q1[0] - q0[0], l = Math.hypot(na, nb) || 1;
        pos.push(_p.x, _p.y, _p.z); const ox = R.o[0] * na / l, oy = R.o[1] * na / l, oz = nb / l; nor.push(ox * Math.cos(an) + oz * Math.sin(an), oy, oz * Math.cos(an) - ox * Math.sin(an));
      }
      for (let j = 0; j < ns - 1; j++) idx.push(j, j + ns, j + 1, j + 1, j + ns, j + ns + 1);
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
      segs.push({ r: U.add(g, RUBBER), s: (A.p[0] + B.p[0]) / 2 - (A.o[0] + B.o[0]) * 0.006, y: (A.p[1] + B.p[1]) / 2 - (A.o[1] + B.o[1]) * 0.006 });
    }
    return segs;
  }
  const within = (P, x, y) => { for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < -1e-9) return false; } return true; };
  const pieceAt = (C, x, y) => { let best = 0, bd = 1e9; for (let i = 0; i < C.length; i++) { if (within(C[i].P, x, y)) return i; const d = (C[i].x - x) ** 2 + (C[i].y - y) ** 2; if (d < bd) { bd = d; best = i; } } return best; };
  function backOf(K, U, far) {
    const back = K.win ? -K.t : -K.t, R = [], add = (g, c, m) => R.push(U.add(g, c, m)), GRIP = K.grip, A = armFrame(K), gy = GRIP.y, gx = GRIP.x, gz = GRIP.z;
    const skin = (x) => at(K, x, 0, back, _q0).z;                    // (the back of the sheet at x)
    if (far) { add(box(0.03, 0.17, 0.03), GRIPC, place(gx, gy, gz)); add(box(0.15, 0.11, 0.05), FOAM, new M4().multiplyMatrices(A, place((PAD[0] + PAD[1]) / 2, 0, 0.03))); return R; }
    // the bar, ribbed, on two arms off an alloy plate
    const pts = [[0, -0.066], [0.0125, -0.066], [0.0168, -0.061]]; for (let i = 0; i < 9; i++) { const y = -0.050 + i * 0.0125; pts.push([0.0162, y - 0.004], [0.0150, y], [0.0162, y + 0.004]); } pts.push([0.0168, 0.061], [0.0125, 0.066], [0, 0.066]);
    add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), 12), GRIPC, place(gx, gy, gz));
    const z1 = skin(gx) - 0.004;
    for (const s of [-1, 1]) { const y = gy + s * 0.073; add(box(0.020, 0.014, z1 - gz + 0.018), STEEL, place(gx, y, (z1 + gz - 0.014) / 2)); add(rod(0.0062, 0.018, 6), BOLT, place(gx, gy + s * 0.070, gz)); }
    add(box(0.040, 0.205, 0.004), STEEL, place(gx, gy, z1 + 0.002, 0, gx / K.R, 0));
    // the pad his forearm lies against and the strap round it
    const L = PAD[1] - PAD[0], mid = (PAD[0] + PAD[1]) / 2, on = (g, c, m) => add(g, c, new M4().multiplyMatrices(A, m));
    on(box(L * 0.80, 0.070, 0.010), STEEL, place(mid, 0, 0.0700));
    for (let i = -2; i <= 2; i++) { const a = i * 0.50; on(box(L, 0.031, 0.015), FOAM, place(mid, -Math.sin(a) * 0.0565, Math.cos(a) * 0.0565, a, 0, 0)); }
    const at0 = mid + 0.012, r = 0.0600, n = 11, a0 = 1.18, a1 = Math.PI * 2 - 1.18, da = (a1 - a0) / n;
    for (let i = 0; i < n; i++) { const a = a0 + (i + 0.5) * da; on(box(0.046, r * da * 1.16, 0.0028), WEB, place(at0, -Math.sin(a) * r, Math.cos(a) * r, a, 0, 0)); }
    { const a = Math.PI * 1.32; on(box(0.052, 0.030, 0.007), GRIPC, place(at0, -Math.sin(a) * (r + 0.003), Math.cos(a) * (r + 0.003), a, 0, 0)); }
    // the bolts: washers and domes on the face, nuts behind
    const bolts = [[gx, gy - 0.088], [gx, gy + 0.088], [gx, gy - 0.052], [gx, gy + 0.052]]; for (const x of [mid - 0.045, mid + 0.045]) { _q0.set(x, 0, 0.07).applyMatrix4(A); for (const s of [-1, 1]) bolts.push([_q0.x, _q0.y + s * 0.026]); }
    for (const b of bolts) { const an = b[0] / K.R, f = at(K, b[0], b[1], 0.0015, new V3()); add(rod(0.0100, 0.0016, 10), K.win ? 0x101113 : STEEL, place(f.x, f.y, f.z, Math.PI / 2, 0, -an)); at(K, b[0], b[1], 0.0040, f); add(new THREE.SphereGeometry(0.0068, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), K.win ? 0x33363a : BOLT, place(f.x, f.y, f.z - 0.0015, Math.PI / 2, 0, -an)); }
    R.win = R.length;
    if (K.win) {
      // the frame of the window, proud of the face, its screws, and the foam behind the panel
      const [s0, s1, y0, y1] = K.win, bar = (s, y, w, h, d, t, c) => { const a = s / K.R, f = at(K, s, y, d, new V3()); add(box(w, h, t), c, place(f.x, f.y, f.z, 0, a, 0)); };
      for (const [d, t] of [[0.004, 0.012], [-K.t - 0.004, 0.012]]) { bar(0, y0 - 0.011, s1 - s0 + 0.044, 0.024, d, t, 0x0c0d0f); bar(0, y1 + 0.011, s1 - s0 + 0.044, 0.024, d, t, 0x0c0d0f); bar(s0 - 0.011, (y0 + y1) / 2, 0.024, y1 - y0, d, t, 0x0c0d0f); bar(s1 + 0.011, (y0 + y1) / 2, 0.024, y1 - y0, d, t, 0x0c0d0f); }
      for (let i = 0; i < 6; i++) for (const y of [y0 - 0.011, y1 + 0.011]) bar(lerp(s0 - 0.008, s1 + 0.008, i / 5), y, 0.009, 0.009, 0.0108, 0.003, 0x24272a);
      bar(0.02, -0.18, 0.36, 0.30, -K.t - 0.006, 0.012, 0x0d0e0f);
    }
    return R;
  }
  const LIB = {};
  function lib(kind) {
    let G = LIB[kind]; if (G) return G;
    const K = KINDS[kind] || KINDS.clear, C = pieces(K), S = sheetOf(K, C), U = Parts(), segs = edgeOf(K, U, SECTION, 1), hard = backOf(K, U, false), g = U.geo();
    const U2 = Parts(); edgeOf(K, U2, [[-0.012, 0.006], [0.006, 0.0055], [0.006, -0.0055], [-0.012, -0.006]], 3); backOf(K, U2, true); const low = U2.geo(); low.setIndex(U2.idx);
    for (const s of segs) s.c = pieceAt(C, s.s, s.y);
    // what stays on the bolts when the rest is gone
    const GRIP = K.grip, keep = C.map((c) => (c.x - GRIP.x - 0.07) ** 2 / 0.028 + (c.y - GRIP.y) ** 2 / 0.016 < 1); keep[pieceAt(C, GRIP.x, GRIP.y)] = true;
    // the pieces of each corner, the outermost first: +s +y, -s +y, -s -y, +s -y
    const corner = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => C.map((c, i) => [i, Math.hypot(c.x - a * K.w / 2, c.y - b * K.h / 2)]).filter((q) => !keep[q[0]]).sort((p, q) => p[1] - q[1]).slice(0, K.win ? 1 : 2).map((q) => q[0]));
    let pane = null; if (K.win) { const [s0, s1, y0, y1] = K.win; pane = new THREE.BoxGeometry(s1 - s0, y1 - y0, K.t * 1.4).translate(0, (y0 + y1) / 2, -K.t / 2); }
    return (LIB[kind] = { K, C, S, U, segs, hard, parts: g, low, keep, corner, pane, made: new Map() });
  }
  // the sheet and the solid parts without the pieces that are gone (bit i of gone: piece i)
  function shaped(G, gone, broken) {
    const key = gone * 2 + (broken ? 1 : 0); let r = G.made.get(key); if (r) return r;
    const share = (g, idx) => { const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(idx); o.computeBoundingSphere(); return o; };
    const a = [], b = [], pick = (from, list, q) => { for (let i = 0; i < q[1]; i++) list.push(from[q[0] + i]); };
    for (let i = 0; i < G.C.length; i++) if (!(gone >> i & 1)) { pick(G.S.idx, a, G.S.face[i]); if (broken) pick(G.S.idx, a, G.S.wall[i]); }
    for (const s of G.segs) if (!(gone >> s.c & 1)) pick(G.U.idx, b, s.r);
    const rest = G.C.every((c, i) => G.keep[i] || (gone >> i & 1));      // (in pieces: the window's frame and the panel went with them)
    G.hard.forEach((h, i) => { if (!rest || i < G.hard.win) pick(G.U.idx, b, h); });
    r = { sheet: share(G.S.g, a), parts: share(G.parts, b) };
    if (G.made.size > 24) { const k = G.made.keys().next().value; if (k > 1) G.made.delete(k); }      // (not disposed: one of them may still be drawn)
    G.made.set(key, r); return r;
  }
  function pieceGeo(G, i) {
    const L = G.one || (G.one = []); if (L[i]) return L[i];
    const c = G.C[i], K = G.K, S = G.S, src = S.g.attributes, map = new Map(), pos = [], nor = [], uv = [], idx = [], o = at(K, c.x, c.y, -K.t / 2, new V3());
    for (const q of [S.face[i], S.wall[i]]) for (let j = 0; j < q[1]; j++) { const v = S.idx[q[0] + j]; let n = map.get(v); if (n == null) { n = map.size; map.set(v, n); pos.push(src.position.getX(v) - o.x, src.position.getY(v) - o.y, src.position.getZ(v) - o.z); nor.push(src.normal.getX(v), src.normal.getY(v), src.normal.getZ(v)); uv.push(src.uv.getX(v), src.uv.getY(v)); } idx.push(n); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    return (L[i] = { g, o });
  }

  // ---- what it is painted with ---------------------------------------------------------
  const ink = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
  function word(x, text, cx, cy, w, h, col) {                       // a word sprayed through a stencil, worn
    const [c, k] = ink(w, h), rnd = dice(text.length * 131 + 7); k.fillStyle = col; k.textAlign = "center"; k.textBaseline = "middle"; let px = h * 0.86; k.font = "bold " + px + "px Arial, Helvetica, sans-serif"; const m = k.measureText(text).width; k.save(); k.translate(w / 2, h * 0.54); k.scale(w * 0.93 / m, 1); k.lineJoin = "round"; k.lineWidth = h * 0.13; k.strokeStyle = "rgba(16,20,28,0.92)"; k.strokeText(text, 0, 0); k.fillText(text, 0, 0); k.restore();
    k.globalCompositeOperation = "destination-out"; k.lineCap = "round";
    const n = text.length; for (let i = 0; i < n; i++) k.fillRect((i + 0.5) / n * w - w * 0.004, 0, w * 0.009, h);
    for (let i = 0; i < 46; i++) { k.globalAlpha = 0.35 + rnd() * 0.6; k.lineWidth = 0.6 + rnd() * 2.2; k.beginPath(); const px2 = rnd() * w, py = rnd() * h, a = -0.5 + rnd() * 0.5, l = 5 + rnd() * 46; k.moveTo(px2, py); k.lineTo(px2 + Math.cos(a) * l, py + Math.sin(a) * l); k.stroke(); }
    for (let i = 0; i < 70; i++) { k.globalAlpha = 0.5 + rnd() * 0.5; k.beginPath(); k.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 2.6, 0, 7); k.fill(); }
    x.drawImage(c, cx - w / 2, cy - h / 2);
  }
  const PAINT = {};
  function paint(kind, text) {
    const key = kind + "|" + text; if (PAINT[key]) return PAINT[key];
    const K = KINDS[kind], W = 512, H = 768, [c, x] = ink(W, H), rnd = dice(kind === "clear" ? 9 : 23), Y = (y) => (1 - FACE(y / K.h + 0.5)) * H, clear = !K.win;
    if (clear) {
      x.fillStyle = "rgba(186,214,218,0.105)"; x.fillRect(0, 0, W, H);
      const edge = (x0, y0, x1, y1, a, b, w, h) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, "rgba(128,186,186,0.34)"); g.addColorStop(1, "rgba(150,200,200,0)"); x.fillStyle = g; x.fillRect(a, b, w, h); }, e = 34;
      edge(0, 0, e, 0, 0, 0, e, H); edge(W, 0, W - e, 0, W - e, 0, e, H); edge(0, 0, 0, e, 0, 0, W, e); edge(0, H * 0.97, 0, H * 0.97 - e, 0, H * 0.97 - e, W, e);
      for (let i = 0; i < 16; i++) { const px = rnd() * W, py = H * (0.3 + rnd() * 0.7), r = 30 + rnd() * 90, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, "rgba(226,236,238," + (0.03 + rnd() * 0.06) + ")"); g.addColorStop(1, "rgba(226,236,238,0)"); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); }
    } else {
      x.fillStyle = "#0b0c0e"; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 9000; i++) { const v = 8 + rnd() * 13 | 0; x.fillStyle = "rgba(" + v + "," + (v + 1) + "," + (v + 3) + ",0.6)"; x.fillRect(rnd() * W, rnd() * H, 1.5, 1.5); }
      for (let i = 0; i < 30; i++) { const s = rnd() < 0.5, px = s ? (rnd() < 0.5 ? rnd() * 16 : W - rnd() * 16) : rnd() * W, py = s ? rnd() * H : (rnd() < 0.3 ? rnd() * 18 : H * 0.97 - rnd() * 40); x.fillStyle = "rgba(54,56,58," + (0.10 + rnd() * 0.25) + ")"; x.beginPath(); x.ellipse(px, py, 2 + rnd() * 12, 1 + rnd() * 5, rnd() * 3, 0, 7); x.fill(); }
    }
    // scuffs: many short fine ones, more of them low down and at the edges; a few long
    x.lineCap = "round";
    for (let i = 0; i < (clear ? 210 : 130); i++) { const low = rnd() < 0.55, px = rnd() * W, py = (low ? 0.55 + rnd() * 0.42 : rnd()) * H, a = rnd() * Math.PI, l = i % 23 === 0 ? 70 + rnd() * 110 : 5 + rnd() * 34, b = (rnd() - 0.5) * 14; x.strokeStyle = (clear ? "rgba(240,247,248," : "rgba(128,132,136,") + (0.08 + rnd() * (clear ? 0.30 : 0.22)) + ")"; x.lineWidth = 0.5 + rnd() * 0.9; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l / 2 + b, py + Math.sin(a) * l / 2 - b, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    if (text) word(x, text, W / 2, Y(clear ? -0.095 : 0.09), clear ? 372 : 340, clear ? 98 : 78, "rgba(244,247,248,0.96)");
    // the maker's plate, low in the corner
    x.fillStyle = clear ? "rgba(238,242,242,0.62)" : "rgba(170,174,176,0.7)"; x.fillRect(W - 122, Y(-K.h / 2 + 0.10), 76, 34); x.fillStyle = "rgba(24,28,32,0.8)"; for (let i = 0; i < 4; i++) x.fillRect(W - 116, Y(-K.h / 2 + 0.10) + 5 + i * 7, i ? 34 + rnd() * 28 : 60, i ? 1.6 : 3);
    x.clearRect(0, H * 0.976, W, H); x.fillStyle = clear ? "rgba(206,244,244,0.74)" : "#6f6a5a"; x.fillRect(0, H * 0.976, W, H);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; return (PAINT[key] = t);
  }
  /* WHAT A HIT LEAVES. Eight pictures: 0 1 stars in clear sheet, 2 a hole through it, 3 a long crack, 4 lead on the
     black one, 5 a dent with the fibre showing, 6 a cut, 7 a scuff. */
  let MARKS = null;
  function marksMap() {
    if (MARKS) return MARKS; const Q = 256, [c, x] = ink(Q * 4, Q * 2), rnd = dice(5150);
    const crack = (px, py, a, l, w, al, kids) => { let X0 = px, Y0 = py; const n = 5 + (l / 16 | 0); for (let i = 0; i < n; i++) { a += (rnd() - 0.5) * 0.5; const s = l / n, X1 = X0 + Math.cos(a) * s, Y1 = Y0 + Math.sin(a) * s, k = 1 - i / n; x.strokeStyle = "rgba(246,252,253," + (al * (0.25 + 0.75 * k)) + ")"; x.lineWidth = Math.max(0.5, w * k); x.beginPath(); x.moveTo(X0, Y0); x.lineTo(X1, Y1); x.stroke(); if (kids && rnd() < 0.26) crack(X1, Y1, a + (rnd() < 0.5 ? 0.7 : -0.7), l * 0.35 * k, w * 0.6, al * 0.8, false); X0 = X1; Y0 = Y1; } };
    const blob = (r, stops) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); for (const [k, v] of stops) g.addColorStop(k, v); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); };
    const star = (hole, reach, n) => {
      blob(46, [[0, "rgba(250,253,253,0.95)"], [0.35, "rgba(240,247,248,0.75)"], [0.7, "rgba(226,238,240,0.28)"], [1, "rgba(226,238,240,0)"]]);
      for (let i = 0; i < n; i++) crack(0, 0, i / n * Math.PI * 2 + (rnd() - 0.5) * 0.4, reach * (0.5 + rnd() * 0.5), 2.6, 0.92, true);
      for (let r = 20; r < reach * 0.6; r += 13 + rnd() * 9) for (let a = rnd() * 2; a < 6.2; a += 0.7 + rnd() * 1.1) { x.strokeStyle = "rgba(244,250,251," + (0.5 - r / 260) + ")"; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, r, a, a + 0.25 + rnd() * 0.5); x.stroke(); }
      if (hole) { x.fillStyle = "rgba(10,14,17,0.92)"; x.beginPath(); for (let a = 0; a < 6.28; a += 0.5) x.lineTo(Math.cos(a) * (11 + rnd() * 4), Math.sin(a) * (11 + rnd() * 4)); x.fill(); x.strokeStyle = "rgba(255,255,255,0.95)"; x.lineWidth = 3; x.stroke(); }
      else { x.fillStyle = "rgba(255,255,255,0.95)"; x.beginPath(); for (let a = 0; a < 6.28; a += 0.45) x.lineTo(Math.cos(a) * (9 + rnd() * 6), Math.sin(a) * (9 + rnd() * 6)); x.fill(); }
    };
    x.lineCap = "round"; const cell = (i, f) => { x.save(); x.translate((i % 4 + 0.5) * Q, ((i / 4 | 0) + 0.5) * Q); x.beginPath(); x.rect(-Q / 2 + 2, -Q / 2 + 2, Q - 4, Q - 4); x.clip(); f(); x.restore(); };
    cell(0, () => star(false, 96, 11)); cell(1, () => star(false, 122, 15)); cell(2, () => star(true, 116, 13));
    cell(3, () => { crack(-120, 6, 0, 246, 3.4, 0.95, true); crack(-30, 4, 0.8, 90, 2, 0.8, true); crack(30, 0, -0.9, 80, 2, 0.8, true); });
    cell(4, () => { for (let i = 0; i < 44; i++) { const a = rnd() * 6.28, r0 = 10 + rnd() * 16, r1 = r0 + rnd() * rnd() * 84; x.strokeStyle = "rgba(176,180,184," + (0.15 + rnd() * 0.5) + ")"; x.lineWidth = 0.8 + rnd() * 2.4; x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); x.stroke(); } blob(34, [[0, "rgba(206,209,212,1)"], [0.6, "rgba(150,154,158,0.95)"], [1, "rgba(110,114,118,0)"]]); x.fillStyle = "rgba(60,62,66,0.95)"; x.beginPath(); x.arc(1, 2, 8, 0, 7); x.fill(); });
    cell(5, () => { blob(64, [[0, "rgba(12,12,12,1)"], [0.34, "rgba(30,28,24,1)"], [0.55, "rgba(148,134,98,0.95)"], [0.75, "rgba(96,90,74,0.6)"], [1, "rgba(60,60,60,0)"]]); for (let i = 0; i < 40; i++) { const a = rnd() * 6.28, r = 22 + rnd() * 10; x.strokeStyle = "rgba(196,180,132," + (0.4 + rnd() * 0.5) + ")"; x.lineWidth = 1.2; x.beginPath(); x.moveTo(Math.cos(a) * r, Math.sin(a) * r); x.lineTo(Math.cos(a + 0.2) * (r + 8 + rnd() * 22), Math.sin(a + 0.2) * (r + 8 + rnd() * 22)); x.stroke(); } });
    cell(6, () => { for (const [y, w, a] of [[0, 3.2, 0.95], [3.5, 1.2, 0.5], [-4, 1, 0.4]]) { x.strokeStyle = "rgba(246,250,251," + a + ")"; x.lineWidth = w; x.beginPath(); x.moveTo(-118, y + 6); x.quadraticCurveTo(0, y - 8, 118, y + 2); x.stroke(); } });
    cell(7, () => { blob(104, [[0, "rgba(236,243,244,0.62)"], [0.5, "rgba(230,240,241,0.30)"], [1, "rgba(230,240,241,0)"]]); for (let i = 0; i < 26; i++) { x.strokeStyle = "rgba(250,252,252," + (0.12 + rnd() * 0.4) + ")"; x.lineWidth = 0.8 + rnd() * 1.6; const px = (rnd() - 0.5) * 120, py = (rnd() - 0.5) * 90; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 14 + rnd() * 44, py + (rnd() - 0.5) * 16); x.stroke(); } });
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; return (MARKS = t);
  }
  /* CLEAR SHEET. It lets the light through but shows the sky and the room at a slant, and its own edge glows: what it
     reflects is worked out from the light that is there (no picture of the surroundings), so it is dark in a dark cell. */
  function glassy(m, k) {
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `
        vec3 rsV = normalize( vViewPosition ), rsN = normalize( vNormal ); if ( dot( rsN, rsV ) < 0. ) rsN = - rsN;
        float rsF = pow( 1. - clamp( dot( rsN, rsV ), 0., 1. ), 3.5 );
        vec3 rsR = inverseTransformDirection( reflect( - rsV, rsN ), viewMatrix );
        float rsS = smoothstep( - 0.12, 0.42, rsR.y ), rsB = smoothstep( 0.30, 0.36, rsR.y ) * smoothstep( 0.62, 0.50, rsR.y );
        vec3 rsL = ambientLightColor;
        #if NUM_HEMI_LIGHTS > 0
          for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) rsL += mix( hemisphereLights[ i ].groundColor, hemisphereLights[ i ].skyColor, 0.7 );
        #endif
        vec3 rsE = rsL * ( mix( 0.16, 0.72, rsS ) + 0.35 * rsB ) * ( ${(0.045 * k).toFixed(3)} + ${(0.85 * k).toFixed(3)} * rsF ) + reflectedLight.directSpecular;
        float rsA = clamp( max( rsE.r, max( rsE.g, rsE.b ) ), 0., 0.92 ), rsT = diffuseColor.a + rsA * ( 1. - diffuseColor.a );
        outgoingLight = ( ( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse ) * diffuseColor.a + rsE ) / max( rsT, 0.001 ); diffuseColor.a = rsT;
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => "riotshield" + k; return m;
  }
  const MAT = {};
  const keep = (m) => { m._shared = true; return m; };
  function matOf(kind, text) {
    const key = kind + "|" + text; if (MAT[key]) return MAT[key];
    const K = KINDS[kind]; MAT.solid = MAT.solid || keep(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 24, specular: 0x0f1011 }));
    MAT.marks = MAT.marks || keep(new THREE.MeshLambertMaterial({ map: marksMap(), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const sheet = keep(K.win ? new THREE.MeshPhongMaterial({ map: paint(kind, text), shininess: 22, specular: 0x0c0d0e }) : glassy(new THREE.MeshPhongMaterial({ map: paint(kind, text), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, shininess: 110, specular: 0x3a3c3e }), 1));
    if (K.win) MAT.pane = MAT.pane || keep(glassy(new THREE.MeshPhongMaterial({ color: 0x6f8a86, transparent: true, opacity: 0.30, depthWrite: false, shininess: 110, specular: 0x3a3c3e }), 1.2));
    return (MAT[key] = { sheet, solid: MAT.solid, marks: MAT.marks, pane: MAT.pane });
  }

  // ---- one of them -----------------------------------------------------------------------
  let serial = 0;
  function model(kind, o) {
    o = o || {}; if (!KINDS[kind]) kind = "clear"; const G = lib(kind), K = G.K, text = o.word != null ? o.word : K.word, M = matOf(kind, text), g = new THREE.Group(), F = shaped(G, 0, false); g.name = "riotshield";
    const add = (geo, mat, cast) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !!cast; m.userData.dynamic = true; g.add(m); return m; };
    const parts = add(F.parts, M.solid, true), sheet = add(F.sheet, M.sheet, !!K.win); sheet.receiveShadow = !!K.win;
    const S = { kind, K, G, M, word: text, seed: o.seed || (++serial * 7919), hp: o.hp != null ? o.hp : K.hp, gone: 0, broken: false, n: 0, stage: 0, obj: g, sheet, parts, pane: null, marks: null, far: false, last: [0, 0] };
    if (G.pane) S.pane = add(G.pane, M.pane, false);
    g.userData.shield = S; g.userData.dynamic = true; g.userData.worldRoot = false; g.userData.hold = { kg: K.kg, box: [K.w, K.h, 0.12], mid: [0, 0, -0.03] };
    return g;
  }
  const recOf = (x) => (x && x.userData ? x.userData.shield : x && x._rsh ? x._rsh.S : x && x.sheet ? x : null);
  function lod(S, far) { if (S.far === far) return; S.far = far; const F = shaped(S.G, S.gone, S.broken); S.parts.geometry = far && !S.gone ? S.G.low : F.parts; if (S.marks) S.marks.visible = !far; }
  function reshape(S) { const F = shaped(S.G, S.gone, S.broken); S.sheet.geometry = F.sheet; S.parts.geometry = S.far && !S.gone ? S.G.low : F.parts; if (S.pane && S.broken && S.G.K.win) S.pane.visible = S.stage < 4; }

  // ---- the marks on it: one mesh, drawn over the sheet, that grows by a patch a hit
  const CAP = 30, N = 4;
  function mark(S, s, y, size, pic, rot, wide) {
    const K = S.K; let m = S.marks;
    if (!m) {
      const g = new THREE.BufferGeometry(), v = CAP * N * N, I = []; for (let q = 0; q < CAP; q++) for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = q * N * N + j * N + i; I.push(a, a + 1, a + N, a + 1, a + N + 1, a + N); }
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(v * 3), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(v * 2), 2)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new V3(), 0.6);
      m = S.marks = new THREE.Mesh(g, S.M.marks); m.userData.dynamic = true; m.visible = !S.far; S.obj.add(m);
    }
    const g = m.geometry, k = S.n % CAP, P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv, c = Math.cos(rot), q = Math.sin(rot), hw = K.w / 2 - 0.006, hh = K.h / 2 - 0.006; S.n++;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      // (held to the sheet: past its edge there is nothing to mark)
      const u = i / (N - 1) - 0.5, v = j / (N - 1) - 0.5, sx = size * (wide || 1), s1 = cl(s + (u * sx * c - v * size * q), -hw, hw), y1 = cl(y + (u * sx * q + v * size * c), -hh, hh), du = s1 - s, dv = y1 - y, u1 = (du * c + dv * q) / sx, v1 = (-du * q + dv * c) / size, id = k * N * N + j * N + i;
      at(K, s1, y1, K.win ? 0.0016 : 0.0008, _p); P.setXYZ(id, _p.x, _p.y, _p.z); const a = s1 / K.R; Nn.setXYZ(id, Math.sin(a), 0, Math.cos(a));
      U.setXY(id, (pic % 4 + 0.5 + cl(u1, -0.49, 0.49)) / 4, 1 - ((pic / 4 | 0) + 0.5 - cl(v1, -0.49, 0.49)) / 2);
    }
    P.needsUpdate = Nn.needsUpdate = U.needsUpdate = true; g.setDrawRange(0, Math.min(S.n, CAP) * (N - 1) * (N - 1) * 6);
  }

  const RS = CBZ.riotShield = { KINDS, FORE, model, rec: recOf, lib, mark, lod, reshape, shaped, pieceGeo, pieceAt, at, matOf, step, armFrame,
    of: () => null, held: () => null };       // (nobody has one until entities/shieldarm.js is there)

})();
