/* ============================================================
   city/machinekit.js: MACHINES THAT ARE NOT CARS, DRAWN FROM THE PARTS REAL ONES HAVE.

   Motorbikes, airport tractors, forklifts, outboards: many small parts of many finishes. A bag takes every part in
   metres and hands back ONE mesh for all of its hard parts (vertex colours, and carfx's wheel ramp for how each is
   finished: rubber, cast metal, chrome, satin and gloss paint in one draw), plus one a material that must be its own:
   the body paint that takes the owner's colour, glass, lamps.

     const b = CBZ.machine.bag();
     b.box(F, w, h, d, x, y, z, { r, rx, ry, rz })   edges rounded by r (44 triangles, shaded as a true round)
     b.cyl(F, r, len, x, y, z, axis, { r2, seg })    b.rod(F, a, b, r0, r1, seg, caps)      b.bar(F, a, b, w, d, r)
     b.tube(F, points, r, { n, seg })                a bent pipe through the points
     b.lathe(F, [[r, along], ...], x, y, z, axis)    turned parts; a corner of the profile given twice is a sharp edge
     b.limb(F, a, b, r0, r1)                         a rod with round ends
     b.plate(F, [[z, y], ...], x, t)                 a flat sheet cut to an outline, standing across x
     const S = CBZ.machine.hoops([[z, [[x, y], ...]], ...])   a skin through half sections, middle first, mirrored
     b.shell(F, S, nu, nv, t)                        that skin as a panel t thick, open underneath
     b.patch(F, S, [[u,v] x4], nu, nv, lift)         a lamp, a vent, a stripe lying on that very skin
     b.line(F, S, [[u, v], ...], width, lift)        a seam or a pinstripe on it
     b.loft(F, [[y, half width, half depth, z, power], ...])   a solid through ovals or rounded boxes, up y
     b.guard(F, x, y, z, r, w, a0, a1)   a mudguard       b.hazard(w, h, x, y, z, { ry })   the yellow and black strip
     CBZ.machine.outline(y, top, arches)   a side view for b.plate with its wheel arches cut; CBZ.machine.wheelGeo(r, w, o)
     b.own(geometry)   a part some other bag made: a wheel  b.push(x, y, z, rx, ry, rz) ... b.pop()   b.along(a, b, fn)   draw standing on the line from a to b
     b.build(root, { paint: material, ... })

   F, a finish: a name of FIN, or [hex, "satin"] (a colour and a texel of the ramp), or the name of a material given to
   build(). Colours are typed as they should look on the screen (the ramp material takes vertex colours as linear).
   Frame: nose +z, y up, wheels on y 0. LOAD: anywhere after three; it reads carfx and carwheels when it is used.  */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {}), THREE = window.THREE;
  if (!THREE) return;
  const TAU = Math.PI * 2;
  const V3 = THREE.Vector3;

  const CH = CBZ.WHEEL_CH || { tread: 0, side: 1, alloy: 2, chrome: 3, rotor: 4, satin: 5, gloss: 6, dark: 7, groove: 8, shoulder: 9, face: 10, pocket: 11, hat: 12, lip: 13, silver: 14 };
  const FIN = {
    black: [0x1b1d20, "satin"], gloss: [0x141518, "gloss"], matte: [0x1a1b1d, "side"], rubber: [0x17181a, "side"], seat: [0x202124, "shoulder"],
    cast: [0x4b4f55, "hat"], castDk: [0x2c2f33, "hat"], case: [0x6d7278, "hat"], alloy: [0x9aa0a7, "silver"], brushed: [0xa9adb1, "silver"], steel: [0x7b8087, "pocket"],
    chrome: [0xd6dade, "lip"], disc: [0x8e9296, "rotor"], gold: [0xa9782a, "silver"], bronze: [0x7c6242, "silver"], hole: [0x08090a, "groove"], core: [0x141617, "groove"],
    white: [0xe4e5e2, "gloss"], red: [0xa3201b, "gloss"], amber: [0xe08a1c, "gloss"], yellow: [0xe2a90f, "gloss"], skin: [0xc49a78, "side"],
  };
  const lin = (h) => [16, 8, 0].map((s) => Math.pow(((h >> s) & 255) / 255, 2));
  const finCache = new Map();
  function finish(F) {
    const key = typeof F === "string" ? F : F[0] + "|" + F[1];
    let q = finCache.get(key);
    if (!q) { const d = typeof F === "string" ? FIN[F] : F; if (!d) return null; finCache.set(key, q = { c: lin(d[0]), u: ((CH[d[1]] || 0) + 0.5) / (CBZ.WHEEL_RAMP_W || 16) }); }
    return q;
  }
  // fewer facets on a phone: the same parts, the same outline
  const few = () => CBZ.deviceClass === "phone";
  // (b: a bag opened with { lean: true }, for what is small on the screen and there by the dozen: a boat's fittings)
  const seg = (n, b) => b && b.lean ? Math.max(4, Math.round(n * 0.4)) : few() ? Math.max(5, Math.round(n * 0.56)) : n;
  const div = (n, b) => b && b.lean ? Math.max(1, Math.round(n * 0.36)) : few() ? Math.max(1, Math.round(n * 0.55)) : n;

  // ---- SKINS -------------------------------------------------------------
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  // a smooth surface through rows of points: S(u along the rows, v across them, out) and S.n(u, v, out)
  function surf(rows, flip) {
    const nr = rows.length, nc = rows[0].length, W = nc + 2, D = new Float64Array((nr + 2) * W * 3), r = new Float64Array(4), p = new Float64Array(3);      // (the net with its rim doubled)
    for (let i = 0; i < nr + 2; i++) for (let j = 0; j < W; j++) for (let k = 0; k < 3; k++) D[(i * W + j) * 3 + k] = rows[Math.max(0, Math.min(nr - 1, i - 1))][Math.max(0, Math.min(nc - 1, j - 1))][k];
    const S = function (u, v, o) {
      const fu = Math.max(0, Math.min(1, u)) * (nr - 1), fv = Math.max(0, Math.min(1, v)) * (nc - 1), i = Math.min(nr - 2, Math.floor(fu)), j = Math.min(nc - 2, Math.floor(fv)), s = fu - i, t = fv - j;
      for (let k = 0; k < 3; k++) {
        for (let a = 0; a < 4; a++) { const q = ((i + a) * W + j) * 3 + k; r[a] = cr(D[q], D[q + 3], D[q + 6], D[q + 9], t); }
        p[k] = cr(r[0], r[1], r[2], r[3], s);
      }
      return (o || new V3()).set(p[0], p[1], p[2]);
    };
    const a = new V3(), b = new V3(), c = new V3(), d = new V3(), e = 0.004;
    S.n = function (u, v, o) {
      S(Math.min(1, u + e), v, a); S(Math.max(0, u - e), v, b); S(u, Math.min(1, v + e), c); S(u, Math.max(0, v - e), d);
      a.sub(b); c.sub(d); o = (o || new V3()).crossVectors(a, c);
      if (o.lengthSq() < 1e-16) {                                  // (rows that close to a point)
        const w = Math.abs(u - 0.5) > Math.abs(v - 0.5) ? [u > 0.5 ? u - 0.03 : u + 0.03, v] : [u, v > 0.5 ? v - 0.03 : v + 0.03];
        S(Math.min(1, w[0] + e), w[1], a); S(Math.max(0, w[0] - e), w[1], b); S(w[0], Math.min(1, w[1] + e), c); S(w[0], Math.max(0, w[1] - e), d); a.sub(b); c.sub(d); o.crossVectors(a, c);
      }
      o.normalize(); return flip ? o.negate() : o;
    };
    return S;
  }
  /* half sections along z, each from its top middle outward and down; the skin runs from the left hem over the top to
     the right hem (v 0 left, 0.5 the middle, 1 right), u from the first section to the last. Rows may run either way. */
  function hoops(rows) {
    const full = rows.map(function (r) {
      const z = r[0], h = r[1], L = [];
      for (let i = h.length - 1; i > 0; i--) L.push([-h[i][0], h[i][1], z + (h[i][2] || 0)]);
      if (h[0][0] > 1e-6) L.push([-h[0][0], h[0][1], z + (h[0][2] || 0)]);
      for (let i = 0; i < h.length; i++) L.push([h[i][0], h[i][1], z + (h[i][2] || 0)]);
      return L;
    });
    return surf(full, rows[rows.length - 1][0] < rows[0][0]);
  }

  // ---- THE BAG -----------------------------------------------------------
  function Bag(o) { this.B = new Map(); this.M = [new THREE.Matrix4()]; this.lean = !!(o && o.lean); }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _one = new V3(1, 1, 1), _n3 = new THREE.Matrix3(), _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3();
  const mtx = (x, y, z, rx, ry, rz, s) => new THREE.Matrix4().compose(_p.set(x || 0, y || 0, z || 0), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0)), s ? new V3(s, s, s) : _one);
  const AX = { y: [0, 0, 0], x: [0, 0, -Math.PI / 2], z: [Math.PI / 2, 0, 0] };
  const P = Bag.prototype;
  P.push = function (x, y, z, rx, ry, rz, s) { this.M.push(this.M[this.M.length - 1].clone().multiply(mtx(x, y, z, rx, ry, rz, s))); return this; };
  P.pop = function () { this.M.pop(); return this; };
  // everything ends here: triangles (positions, normals) into the bucket of their material
  P.raw = function (F, pos, nor, idx, local) {
    const fin = finish(F), key = fin ? "" : F, T = local ? _m.multiplyMatrices(this.M[this.M.length - 1], local) : this.M[this.M.length - 1];
    let k = this.B.get(key); if (!k) this.B.set(key, k = { p: [], n: [], c: [], u: [], r: [] }); const p0 = k.p.length / 3;
    _n3.getNormalMatrix(T); const flip = T.determinant() < 0, n = idx ? idx.length : pos.length / 3;
    for (let i = 0; i < n; i += 3) for (let j = 0; j < 3; j++) {
      const w = i + (flip && j ? 3 - j : j), v = (idx ? idx[w] : w) * 3;
      _a.set(pos[v], pos[v + 1], pos[v + 2]).applyMatrix4(T); _b.set(nor[v], nor[v + 1], nor[v + 2]).applyMatrix3(_n3).normalize();
      k.p.push(_a.x, _a.y, _a.z); k.n.push(_b.x, _b.y, _b.z); if (fin) { k.c.push(fin.c[0], fin.c[1], fin.c[2]); k.u.push(fin.u, 0.5); }
    }
    k.r.push(p0, k.p.length / 3, fin || key); return this;
  };
  P.geo = function (F, g, local) { const A = g.attributes; this.raw(F, A.position.array, A.normal.array, g.index && g.index.array, local); g.dispose && !g._shared && g.dispose(); return this; };

  // a part another bag made (its colours and finishes with it), drawn into this one
  P.own = function (g) {
    const A = g.attributes, k = this.B.get(""), at = k ? k.p.length / 3 : 0; this.raw("black", A.position.array, A.normal.array); const q = this.B.get("");
    for (let i = 0; i < A.position.count; i++) { for (let j = 0; j < 3; j++) q.c[(at + i) * 3 + j] = A.color.array[i * 3 + j]; q.u[(at + i) * 2] = A.uv.array[i * 2]; q.u[(at + i) * 2 + 1] = A.uv.array[i * 2 + 1]; } return this;
  };

  // six faces shaded flat, their edges and corners shaded from one face's normal to the next: a true round for 44 triangles
  P.box = function (F, w, h, d, x, y, z, o) {
    if (this.lean && w + h + d - Math.max(w, h, d) < 0.035) return this;                                       // (a hinge, a switch, a screw)
    o = o || {}; const thin = this.lean && Math.min(w, h, d) < 0.013 ? (w <= h && w <= d ? 0 : h <= d ? 1 : 2) : -1;     // (a leaf: its two faces)
    const W = [w / 2, h / 2, d / 2], mid = w + h + d - Math.max(w, h, d) - Math.min(w, h, d), r0 = Math.min(o.r == null ? 0.012 : o.r, W[0] * 0.9, W[1] * 0.9, W[2] * 0.9), r = r0 < (few() ? 0.006 : 0.0025) || (few() && mid < 0.2) || (this.lean && (r0 < 0.028 || mid < 0.36)) ? 0 : r0, pos = [], nor = [], L = mtx(x, y, z, o.rx, o.ry, o.rz);
    const taper = o.top || 0, tz = o.topz || 0;                        // (the top narrower by so much a side, moved so far along z)
    const pt = (s, ax) => { const v = [0, 0, 0], n = [0, 0, 0]; for (let k = 0; k < 3; k++) v[k] = s[k] * (k === ax ? W[k] : W[k] - r); n[ax] = s[ax]; const t = v[1] / h + 0.5; v[0] -= Math.sign(v[0]) * Math.min(Math.abs(v[0]), taper * t); v[2] += tz * t; return [v, n]; };
    const tri = (a, b, c) => {
      const ux = b[0][0] - a[0][0], uy = b[0][1] - a[0][1], uz = b[0][2] - a[0][2], vx = c[0][0] - a[0][0], vy = c[0][1] - a[0][1], vz = c[0][2] - a[0][2];
      const g = (uy * vz - uz * vy) * (a[1][0] + b[1][0] + c[1][0]) + (uz * vx - ux * vz) * (a[1][1] + b[1][1] + c[1][1]) + (ux * vy - uy * vx) * (a[1][2] + b[1][2] + c[1][2]);
      for (const q of g < 0 ? [a, c, b] : [a, b, c]) { pos.push(q[0][0], q[0][1], q[0][2]); nor.push(q[1][0], q[1][1], q[1][2]); }
    };
    const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
    for (let ax = 0; ax < 3; ax++) {
      if (thin >= 0 && ax !== thin) continue;
      const i = (ax + 1) % 3, j = (ax + 2) % 3, S = (sa, si, sj) => { const s = [0, 0, 0]; s[ax] = sa; s[i] = si; s[j] = sj; return s; };
      for (const sa of [-1, 1]) {
        if (!(o.open && o.open === (sa > 0 ? "+" : "-") + "xyz"[ax])) quad(pt(S(sa, -1, -1), ax), pt(S(sa, 1, -1), ax), pt(S(sa, 1, 1), ax), pt(S(sa, -1, 1), ax));
        if (r > 1e-4 && thin < 0) for (const si of [-1, 1]) quad(pt(S(sa, si, -1), ax), pt(S(sa, si, 1), ax), pt(S(sa, si, 1), i), pt(S(sa, si, -1), i));
      }
    }
    if (r > 1e-4 && thin < 0) for (let k = 0; k < 8; k++) { const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]; tri(pt(s, 0), pt(s, 1), pt(s, 2)); }
    return this.raw(F, pos, nor, null, L);
  };
  // turned about its axis; a profile point given twice in a row starts a new, sharp face
  P.lathe = function (F, prof, x, y, z, axis, o) {
    o = o || {}; let big = 0; if (this.lean) { for (const q of prof) big = Math.max(big, q[0]); if (big < 0.021 && Math.abs(prof[0][1] - prof[prof.length - 1][1]) < 0.05) return this; if (big < 0.03) o = Object.assign({}, o, { seg: 8 }); }
    const n = seg(o.seg || 18, this), a0 = o.a0 || 0, a1 = o.a1 == null ? TAU : o.a1, pos = [], nor = [], m = prof.length, sn = [];
    for (let i = 0; i < m - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy); sn.push(l > 1e-6 ? [dy / l, -dr / l] : null); }
    const nAt = (i, s) => { const k = i === s ? s - 1 : s + 1, a = sn[s], b = k >= 0 && k < m - 1 ? sn[k] : null; if (!b || a[0] * b[0] + a[1] * b[1] < 0.35) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    for (let i = 0; i < m - 1; i++) {
      if (!sn[i]) continue; const A = prof[i], C = prof[i + 1], na = nAt(i, i), nc = nAt(i + 1, i);
      for (let k = 0; k < n; k++) {
        const t0 = a0 + (a1 - a0) * k / n, t1 = a0 + (a1 - a0) * (k + 1) / n, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
        const put = (q, nn, c, s) => { pos.push(q[0] * c, q[1], q[0] * s); nor.push(nn[0] * c, nn[1], nn[0] * s); };
        if (C[0] > 1e-6) { put(A, na, c0, s0); put(C, nc, c0, s0); put(C, nc, c1, s1); }
        if (A[0] > 1e-6) { put(A, na, c0, s0); put(C, nc, c1, s1); put(A, na, c1, s1); }
      }
    }
    const r = AX[axis || "y"]; return this.raw(F, pos, nor, null, mtx(x, y, z, r[0], r[1], r[2]).multiply(mtx(0, 0, 0, o.rx, o.ry, o.rz)));
  };
  P.cyl = function (F, r, len, x, y, z, axis, o) {
    o = o || {}; const h = len / 2, r2 = o.r2 == null ? r : o.r2;
    return this.lathe(F, o.open ? [[r, -h], [r2, h]] : [[0, -h], [r, -h], [r, -h], [r2, h], [r2, h], [0, h]], x, y, z, axis, o);
  };
  function between(a, b) {                                            // +y runs a to b, x as near the world's x as it can
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _a.length() || 1e-6; _a.multiplyScalar(1 / L); _b.set(1, 0, 0); if (Math.abs(_b.dot(_a)) > 0.95) _b.set(0, 0, 1);
    _b.addScaledVector(_a, -_b.dot(_a)).normalize(); _c.crossVectors(_b, _a);
    return { L: L, m: new THREE.Matrix4().makeBasis(_b, _a, _c).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2) };
  }
  P.rod = function (F, a, b, r0, r1, n, caps) { const t = between(a, b); this.M.push(this.M[this.M.length - 1].clone().multiply(t.m)); this.cyl(F, r0, t.L, 0, 0, 0, "y", { r2: r1, seg: n || 10, open: !caps }); this.M.pop(); return this; };
  P.bar = function (F, a, b, w, d, r) { const t = between(a, b); this.M.push(this.M[this.M.length - 1].clone().multiply(t.m)); this.box(F, w, t.L, d, 0, 0, 0, { r: r == null ? Math.min(w, d) * 0.28 : r }); this.M.pop(); return this; };
  P.limb = function (F, a, b, r0, r1, n) {
    const t = between(a, b), h = t.L / 2, p = []; r1 = r1 == null ? r0 : r1;
    for (let i = 0; i <= 2; i++) { const q = -Math.PI / 2 + i * Math.PI / 4; p.push([r0 * Math.cos(q), -h + r0 * Math.sin(q)]); } for (let i = 0; i <= 2; i++) { const q = i * Math.PI / 4; p.push([r1 * Math.cos(q), h + r1 * Math.sin(q)]); }
    p[0][0] = p[5][0] = 0; this.M.push(this.M[this.M.length - 1].clone().multiply(t.m)); this.lathe(F, p, 0, 0, 0, "y", { seg: n || 10 }); this.M.pop(); return this;
  };
  /* a solid through rings along y, each a rounded oval: [y, half width, half depth, z, power (2 an ellipse, 8 a rounded
     box), x]. The same ring twice is a sharp edge. o.open leaves the ends off. */
  P.loft = function (F, rings, o) {
    o = o || {}; const n = this.lean ? Math.max(8, seg(o.seg || 16, this)) : seg(o.seg || 16), pos = [], idx = [], m = rings.length, se = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), 2 / p);
    for (const r of rings) for (let k = 0; k < n; k++) { const t = (k + 0.5) / n * TAU, p = r[4] || 2; pos.push((r[5] || 0) + r[1] * se(Math.cos(t), p), r[0], (r[3] || 0) + r[2] * se(Math.sin(t), p)); }
    for (let i = 0; i < m - 1; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n, c = b + n, d = a + n; if (rings[i + 1][0] === rings[i][0] && rings[i + 1][1] === rings[i][1] && rings[i + 1][2] === rings[i][2]) continue; rings[m - 1][0] > rings[0][0] ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); }
    const nor = new Array(pos.length).fill(0);
    for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3]; _a.set(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]); _b.set(pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]); _a.cross(_b); for (const v of [a, b, c]) { nor[v] += _a.x; nor[v + 1] += _a.y; nor[v + 2] += _a.z; } }
    for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
    if (!o.open) for (const e of [0, m - 1]) { const up = (rings[e][0] >= rings[e ? 0 : m - 1][0]) ? 1 : -1, s = pos.length / 3; pos.push(rings[e][5] || 0, rings[e][0], rings[e][3] || 0); nor.push(0, up, 0); for (let k = 0; k < n; k++) { const v = (e * n + k) * 3; pos.push(pos[v], pos[v + 1], pos[v + 2]); nor.push(0, up, 0); } for (let k = 0; k < n; k++) { const a = s + 1 + k, b = s + 1 + (k + 1) % n; up > 0 ? idx.push(s, b, a) : idx.push(s, a, b); } }
    return this.raw(F, pos, nor, idx);
  };
  // fn(length) draws in a frame at a whose +y runs to b
  P.along = function (a, b, fn) { const t = between(a, b); this.M.push(this.M[this.M.length - 1].clone().multiply(t.m).multiply(mtx(0, -t.L / 2, 0))); fn(t.L); this.M.pop(); return this; };
  P.ball = function (F, r, x, y, z, o) { o = o || {}; const g = new THREE.SphereGeometry(r, seg(o.seg || 12, this), seg(o.rows || 8, this)), L = mtx(x, y, z, o.rx, o.ry, o.rz); if (o.s) L.scale(_p.set(o.s[0], o.s[1], o.s[2])); return this.geo(F, g, L); };
  P.torus = function (F, R, r, x, y, z, axis, o) { if (this.lean && R < 0.045) return this; o = o || {}; const a = axis === "x" ? [0, Math.PI / 2, 0] : axis === "y" ? [Math.PI / 2, 0, 0] : [0, 0, 0]; return this.geo(F, new THREE.TorusGeometry(R, r, few() ? 3 : o.tube || 6, this.lean ? Math.max(9, seg(o.seg || 20, this)) : seg(o.seg || 20), o.arc || TAU), mtx(x, y, z, o.rx, o.ry, o.rz).multiply(mtx(0, 0, 0, a[0], a[1], a[2])).multiply(mtx(0, 0, 0, 0, 0, o.from || 0))); };
  // a pipe bent through its points; r one number or [r at the start, r at the end]
  P.tube = function (F, pts, r, o) {
    o = o || {}; const c = new THREE.CatmullRomCurve3(pts.map((q) => new V3(q[0], q[1], q[2])), !!o.closed, "centripetal"), nt = Math.max(this.lean ? Math.min(3, pts.length - 1) : 1, div(o.n || Math.max(4, (pts.length - 1) * 4), this)), ns = this.lean ? ((r.length ? r[0] : r) < 0.022 ? 3 : 5) : seg(o.seg || 8), r0 = r.length ? r[0] : r, r1 = r.length ? r[1] : r, f = c.computeFrenetFrames(nt, !!o.closed), pos = [], nor = [], idx = [];
    for (let i = 0; i <= nt; i++) { c.getPointAt(i / nt, _a); const rr = r0 + (r1 - r0) * i / nt; for (let k = 0; k <= ns; k++) { const t = k / ns * TAU, s = Math.sin(t), q = -Math.cos(t); _d.set(0, 0, 0).addScaledVector(f.normals[i], q).addScaledVector(f.binormals[i], s).normalize(); pos.push(_a.x + _d.x * rr, _a.y + _d.y * rr, _a.z + _d.z * rr); nor.push(_d.x, _d.y, _d.z); } }
    for (let i = 0; i < nt; i++) for (let k = 0; k < ns; k++) { const a = i * (ns + 1) + k, b = a + ns + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    if (!o.closed) for (const e of [0, nt]) { const base = pos.length / 3; c.getPointAt(e / nt, _a); c.getTangentAt(e / nt, _d); if (!e) _d.negate(); pos.push(_a.x, _a.y, _a.z); nor.push(_d.x, _d.y, _d.z); for (let k = 0; k <= ns; k++) { const v = (e * (ns + 1) + k) * 3; pos.push(pos[v], pos[v + 1], pos[v + 2]); nor.push(_d.x, _d.y, _d.z); } for (let k = 1; k <= ns; k++) idx.push(base, base + (e ? k + 1 : k), base + (e ? k : k + 1)); }
    return this.raw(F, pos, nor, fix(pos, nor, idx));
  };
  function fix(p, n, idx) {                                            // (each triangle turned to agree with its normals)
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      if ((uy * vz - uz * vy) * (n[a] + n[b] + n[c]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[c + 2]) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    }
    return idx;
  }
  // a sheet cut to an outline in the z, y plane, its middle at x
  P.plate = function (F, poly, x, t, o) {
    const s = new THREE.Shape(poly.map((q) => new THREE.Vector2(q[0], q[1]))); for (const h of (o && o.holes) || []) s.holes.push(new THREE.Path(h.map((q) => new THREE.Vector2(q[0], q[1]))));
    const b = o && o.bevel != null ? o.bevel : Math.min(0.004, t * 0.3), g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, t - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, steps: 1, curveSegments: 4 });
    g.translate(0, 0, -(t - 2 * b) / 2);
    const L = mtx(x, (o && o.y) || 0, (o && o.z) || 0, o && o.rx, o && o.ry, o && o.rz).multiply(new THREE.Matrix4().makeBasis(new V3(0, 0, 1), new V3(0, 1, 0), new V3(-1, 0, 0)));
    return this.geo(F, g, L);
  };
  function grid(S, nu, nv, uv, lift, face) {
    const pos = [], nor = [], idx = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const q = uv(i / nu, j / nv); S(q[0], q[1], _a); S.n(q[0], q[1], _d); pos.push(_a.x + _d.x * lift, _a.y + _d.y * lift, _a.z + _d.z * lift); nor.push(_d.x * face, _d.y * face, _d.z * face); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    return { p: pos, n: nor, i: fix(pos, nor, idx) };
  }
  // the skin as a panel: its outside F, its inside and its edges o.inner (black moulding unless told); o.solid: nobody sees its inside
  P.shell = function (F, S, nu, nv, t, o) {
    o = o || {}; const R = o.r || [0, 1, 0, 1], uv = (a, b) => [R[0] + (R[1] - R[0]) * a, R[2] + (R[3] - R[2]) * b], inn = o.inner || "matte"; nu = div(nu, this); nv = div(nv, this);
    const A = grid(S, nu, nv, uv, 0, 1); this.raw(F, A.p, A.n, A.i); if (!t) return this;
    const B = grid(S, nu, nv, uv, -t, -1); if (!o.solid) this.raw(inn, B.p, B.n, B.i);
    const pos = [], nor = [], idx = [], W = nv + 1, edge = (i, j, k, l, mi, mj) => {
      const a = (i * W + j) * 3, b = (k * W + l) * 3, c = (mi * W + mj) * 3, s = pos.length / 3; _d.set(A.p[a] - A.p[c], A.p[a + 1] - A.p[c + 1], A.p[a + 2] - A.p[c + 2]).normalize();
      for (const [Q, v] of [[A, a], [A, b], [B, b], [B, a]]) { pos.push(Q.p[v], Q.p[v + 1], Q.p[v + 2]); nor.push(_d.x, _d.y, _d.z); } idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
    };
    for (let j = 0; j < nv; j++) { edge(0, j, 0, j + 1, 1, j); edge(nu, j, nu, j + 1, nu - 1, j); }
    for (let i = 0; i < nu; i++) { edge(i, 0, i + 1, 0, i, 1); edge(i, nv, i + 1, nv, i, nv - 1); }
    return this.raw(o.edge || inn, pos, nor, fix(pos, nor, idx));
  };
  P.patch = function (F, S, q, nu, nv, lift) {
    const uv = (a, b) => [(q[0][0] * (1 - a) + q[1][0] * a) * (1 - b) + (q[3][0] * (1 - a) + q[2][0] * a) * b, (q[0][1] * (1 - a) + q[1][1] * a) * (1 - b) + (q[3][1] * (1 - a) + q[2][1] * a) * b];
    const A = grid(S, div(nu || 4, this), div(nv || 4, this), uv, lift == null ? 0.003 : lift, 1); return this.raw(F, A.p, A.n, A.i);
  };
  P.line = function (F, S, pts, w, lift, n) {
    const L = [], pos = [], nor = [], idx = []; n = div(n || 6, this); lift = lift == null ? 0.0025 : lift;
    for (let i = 0; i < pts.length - 1; i++) for (let k = i ? 1 : 0; k <= n; k++) L.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / n, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / n]);
    const C = L.map((q) => S(q[0], q[1])), N = L.map((q) => S.n(q[0], q[1], new V3()));
    for (let i = 0; i < L.length; i++) { _a.subVectors(C[Math.min(L.length - 1, i + 1)], C[Math.max(0, i - 1)]); _b.crossVectors(N[i], _a).normalize(); for (const s of [-1, 1]) { pos.push(C[i].x + N[i].x * lift + _b.x * s * w / 2, C[i].y + N[i].y * lift + _b.y * s * w / 2, C[i].z + N[i].z * lift + _b.z * s * w / 2); nor.push(N[i].x, N[i].y, N[i].z); } }
    for (let i = 0; i < L.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    return this.raw(F, pos, nor, fix(pos, nor, idx));
  };
  // a ring of bolt heads about an axis
  P.bolts = function (F, n, R, r, x, y, z, axis, h) { if (!few()) for (let i = 0; i < n; i++) { const t = i / n * TAU, c = Math.cos(t) * R, s = Math.sin(t) * R; this.cyl(F, r, h || r, x + (axis === "x" ? 0 : c), y + (axis === "x" ? c : axis === "y" ? 0 : s), z + (axis === "z" ? 0 : s), axis, { seg: 6 }); } return this; };

  let hardFb = null;
  function hardMat() {
    if (CBZ.vehicleMat) { const m = CBZ.vehicleMat("wheel"); if (m && m.isMaterial) return m; }
    if (!hardFb) { hardFb = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 }); hardFb._shared = true; }
    return hardFb;
  }
  P.geometry = function (key) {
    const k = this.B.get(key || ""); if (!k) return null; const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(k.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(k.n, 3));
    if (!key) { g.setAttribute("color", new THREE.Float32BufferAttribute(k.c, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(k.u, 2)); }
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  };
  // one mesh a material into root; mats: what the keys that are not finishes are drawn with
  P.build = function (root, mats, o) {
    o = o || {}; if (CBZ.facadeOpenings) { const L = []; for (const k of this.B.values()) for (let i = 0; i < k.r.length; i += 3) L.push(k.p, k.n, k.r[i], k.r[i + 1], k.r[i + 2]); CBZ.facadeOpenings.apart(L, o.room); }      // (no part's face in the plane of another's)
    for (const key of this.B.keys()) {
      const m = key ? mats && mats[key] : hardMat(); if (!m) throw new Error("machinekit: no material for " + key);
      const q = new THREE.Mesh(this.geometry(key), m); q.name = (o.name || "machine") + (key ? "-" + key : ""); q.castShadow = o.cast !== false && !m.transparent; q.receiveShadow = false; q.userData.noSeal = true; if (o.tag) o.tag(q, key); root.add(q);
    }
    this.B.clear(); return root;
  };
  P.count = function () { let n = 0; for (const k of this.B.values()) n += k.p.length / 9; return n; };

  /* A WORKING WHEEL: a deep tyre on a pressed steel disc with its hub, its nuts and its hand holes. Axis y, its face to
     +y; one geometry a size, drawn with hardMat(). o: rim (a finish), solid (a tyre with no air in it), twin. */
  const wheels = new Map();
  function wheelGeo(r, w, o) {
    o = o || {}; const rim = o.rim || "white", key = [r, w, rim, o.solid, few()].join("|"); let g = wheels.get(key); if (g) return g;
    const b = new Bag(), h = w / 2, q = r * (o.solid ? 0.62 : 0.6), n = 24, f = h * 0.55;
    b.lathe("rubber", [[q, -h * 0.8], [r * 0.82, -h], [r * 0.95, -h * 0.86], [r, -h * 0.62], [r, -h * 0.62], [r, h * 0.62], [r, h * 0.62], [r * 0.95, h * 0.86], [r * 0.82, h], [q, h * 0.8]], 0, 0, 0, "y", { seg: n });
    b.lathe(rim, [[q, h * 0.8], [q * 0.94, h * 0.84], [q * 0.9, h * 0.72], [q * 0.86, f * 0.5], [q * 0.62, f * 0.42], [q * 0.44, f], [q * 0.44, f], [q * 0.3, f]], 0, 0, 0, "y", { seg: n });
    b.lathe("cast", [[q * 0.3, f], [q * 0.28, f + r * 0.1], [q * 0.18, f + r * 0.13], [0, f + r * 0.13]], 0, 0, 0, "y", { seg: 12 }); b.cyl("black", q, 0.004, 0, -h * 0.7, 0, "y", { seg: 14 });
    b.bolts("steel", 6, q * 0.37, r * 0.035, 0, f + 0.004, 0, "y", 0.02);
    if (!few()) { for (let i = 0; i < 6; i++) { const t = i * TAU / 6 + 0.3; b.cyl("hole", q * 0.1, 0.004, q * 0.72 * Math.cos(t), f * 0.46 + 0.004, q * 0.72 * Math.sin(t), "y", { seg: 8 }); }
      if (!o.solid) for (let i = 0; i < 28; i++) { const t = i * TAU / 28; b.push(Math.cos(t) * r, (i % 2 ? 1 : -1) * h * 0.36, Math.sin(t) * r, 0, -t, 0); b.box("hole", 0.004, h * 0.6, r * 0.05, 0, 0, 0, { r: 0 }); b.pop(); } }
    g = b.geometry(""); g._shared = true; wheels.set(key, g); return g;
  }
  // a side view with its wheel arches cut out: top points from the back to the front, arches [z, radius, y of the hub]
  function outline(yb, top, arches) {
    const L = top.slice(), z1 = top[top.length - 1][0], z0 = top[0][0]; L.push([z1, yb]);
    for (const a of (arches || []).slice().sort((p, q) => q[0] - p[0])) { const n = few() ? 6 : 12, t0 = Math.asin(Math.max(-1, Math.min(1, (yb - a[2]) / a[1]))); for (let i = 0; i <= n; i++) { const t = t0 + (Math.PI - 2 * t0) * i / n; L.push([a[0] + a[1] * Math.cos(t), i && i < n ? a[2] + a[1] * Math.sin(t) : yb]); } }
    L.push([z0, yb]); return L;
  }
  // a mudguard: a strip of arc about a hub, w wide
  P.guard = function (F, x, y, z, r, w, a0, a1, t) { const n = few() ? 5 : 10, L = []; t = t || 0.018; for (let i = 0; i <= n; i++) { const q = a0 + (a1 - a0) * i / n; L.push([z + (r + t) * Math.cos(q), y + (r + t) * Math.sin(q)]); } for (let i = n; i >= 0; i--) { const q = a0 + (a1 - a0) * i / n; L.push([z + r * Math.cos(q), y + r * Math.sin(q)]); } return this.plate(F, L, x, w, { bevel: 0 }); };
  // yellow and black: a strip w by h on a face whose way out is +z of the frame it is drawn in
  P.hazard = function (w, h, x, y, z, o) {
    o = o || {}; this.push(x, y, z, o.rx, o.ry, o.rz); this.box(o.F || "yellow", w, h, 0.006, 0, 0, 0, { r: 0 }); const n = Math.max(2, Math.round((w - h) / (h * 1.3))), st = (w - h) / n, pos = [], nor = [], e = 0.0055;
    for (let i = 0; i < n; i++) { const a = -w / 2 + i * st + st * 0.1, c = a + st * 0.55; for (const v of [[a, -h / 2], [c, -h / 2], [c + h, h / 2], [a, -h / 2], [c + h, h / 2], [a + h, h / 2]]) { pos.push(Math.min(w / 2, v[0]), v[1], e); nor.push(0, 0, 1); } }
    this.raw("black", pos, nor); this.pop(); return this;
  };

  CBZ.machine = { outline: outline, wheelGeo: wheelGeo, bag: (o) => new Bag(o), surf: surf, hoops: hoops, FIN: FIN, hardMat: hardMat, few: few };
})();
