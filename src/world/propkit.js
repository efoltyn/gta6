/* ============================================================
   world/propkit.js: WHAT EVERY OUTDOOR THING IS MADE WITH, in both games.

     CBZ.propBake()        a builder: parts are painted, turned and laid into one geometry of plain corners with a colour
                           each, so that every thing wears the one Lambert material of the street and all of them go
                           to the card together (core/drawpack.js). The last argument of a part is { g, b, clean }
                             g      how it shines, 0 matt to 0.49 polished paint, 0.5 to 1 bare metal (PROP_GLOSS). There
                                    is no light for it: the sky and the ground it would mirror are in its colour
                             b      the radius its edges are broken by, metres
                             clean  no dirt on its bottom quarter metre
                             hard   a colour that is a function is asked once a triangle: flakes and stains have edges
                           box cyl sph tor put    three's own shapes
                           lathe tube rod bar slab   turned; bent along points; between two points; a flat outline cut thick
                           cloth blob             a sheet (canvas, tarp); a lump (sack, stone, snow)
                           text                   letters in strokes on a face
                           at() / back()          the frame the next parts are laid in
                           role(role, kind)       what follows is a part of its own when the thing is hit (city/props.js)
                           geo({ ao })            the geometry; its corners are dark where the thing shades itself
     CBZ.PROP_MODELS       name => (b, o) laying that thing into b, foot on y 0, front to +z, metres
     CBZ.propModel(name, o)   its geometry, made once
     CBZ.propKind(name, o)    the same with its roles: { whole, parts: [{ geo, role, kind }], plain }
     CBZ.propPool(root, name, o, [[x, y, z, turn, scale] ...], { cast })   so many of it, one pool
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const PHONE = CBZ.deviceClass === "phone", PI = Math.PI, TAU = PI * 2, HP = PI / 2;
  const sides = function (n) { return PHONE && n > 6 ? Math.max(6, Math.ceil(n * 0.6)) : n; };
  const GLOSS = CBZ.PROP_GLOSS = { rubber: 0.1, wood: 0.12, cast: 0.2, paint: 0.3, enamel: 0.4, plastic: 0.32, glass: 0.49, galv: 0.66, iron: 0.6, steel: 0.76, alu: 0.84, chrome: 0.97, brass: 0.86 };

  // ---------------------------------------------------------------- the builder
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), W = new THREE.Matrix4(), N3 = new THREE.Matrix3();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const rgb = function (hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; };
  function Bake() { this.P = []; this.N = []; this.C = []; this.F = null; this.stack = []; this.roles = []; this.R = []; }
  const D = Bake.prototype; D.phone = PHONE;
  // the frame the next parts are laid in (s: one scale or three); frames nest until back()
  D.at = function (x, y, z, rx, ry, rz, s) {
    const m = new THREE.Matrix4().compose(V.set(x || 0, y || 0, z || 0), Q.setFromEuler(E.set(rx || 0, ry || 0, rz || 0)), Array.isArray(s) ? S.set(s[0], s[1], s[2]) : S.set(s || 1, s || 1, s || 1));
    if (this.F) m.premultiply(this.F); this.stack.push(this.F); this.F = m; return this;
  };
  D.back = function () { this.F = this.stack.pop() || null; return this; };
  D.each = function (list, fn) { for (let i = 0; i < list.length; i++) { const q = list[i]; this.at(q[0], q[1], q[2], q[3], q[4], q[5]); fn(this, i); this.back(); } return this; };
  // what a surface that shines has in it: sky above, the ground below, and a light and a dark streak as it goes round
  function mirror(g, x, y, z) {
    const a = Math.atan2(x, z); if (g < 0.5) return 1 + g * (0.26 * y + 0.12 * Math.cos(2 * a - 0.9));
    const k = (g - 0.5) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)); return 1 + (0.35 + 0.65 * k) * ((y > 0 ? 0.24 : 0.40) * y + r * (0.17 * Math.cos(2 * a - 0.9) + 0.10 * Math.cos(5 * a + 0.4)) - 0.04);
  }
  /* corners p, normals n (triples; every three a triangle), under the matrix m (its own place) and the frame. The bottom
     quarter metre of what stands in a street has the street on it. col may be a function (x, y, z) => hex. */
  D.lay = function (p, n, m, col, o) {
    const w = this.F ? W.multiplyMatrices(this.F, m) : W.copy(m), flip = w.determinant() < 0; N3.getNormalMatrix(w); const e = w.elements, k3 = N3.elements;
    this.R.push(this.P.length / 3, (typeof col === "function" ? "f" : col) + "|" + ((o && o.g) || 0));
    const one = typeof col === "function" ? null : rgb(col == null ? 0xffffff : col), hard = !one && o && o.hard, grime = !(o && o.clean), g = (o && o.g) || 0;
    for (let t = 0; t + 2 < p.length / 3; t += 3) for (let q = 0, a3 = t * 3, hc = hard ? rgb(col((p[a3] + p[a3 + 3] + p[a3 + 6]) / 3, (p[a3 + 1] + p[a3 + 4] + p[a3 + 7]) / 3, (p[a3 + 2] + p[a3 + 5] + p[a3 + 8]) / 3)) : null; q < 3; q++) {
      const i = (t + (flip ? 2 - q : q)) * 3, x = p[i], y = p[i + 1], z = p[i + 2], a = n[i], b = n[i + 1], c = n[i + 2];
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      let u = k3[0] * a + k3[3] * b + k3[6] * c, v = k3[1] * a + k3[4] * b + k3[7] * c, r = k3[2] * a + k3[5] * b + k3[8] * c; const l = Math.hypot(u, v, r) || 1; u /= l; v /= l; r /= l;
      this.P.push(wx, wy, wz); this.N.push(u, v, r);
      const h = one || hc || rgb(col(x, y, z)), k = (grime ? 1 - 0.18 * Math.max(0, 1 - wy / 0.25) : 1) * (g ? mirror(g, u, v, r) : 1); this.C.push(h[0] * k, h[1] * k, h[2] * k);
    }
    return this;
  };
  const place = function (x, y, z, rx, ry, rz, sx, sy, sz) { return M.compose(V.set(x || 0, y || 0, z || 0), Q.setFromEuler(E.set(rx || 0, ry || 0, rz || 0)), S.set(sx || 1, sy || 1, sz || 1)); };
  // any geometry; it is used up
  D.put = function (g, hex, x, y, z, rx, ry, rz, sx, sy, sz, o) {
    const src = g.index ? g.toNonIndexed() : g; if (!src.attributes.normal) src.computeVertexNormals();
    this.lay(src.attributes.position.array, src.attributes.normal.array, place(x, y, z, rx, ry, rz, sx, sy, sz), hex, o);
    if (src !== g) src.dispose(); g.dispose(); return this;
  };
  /* A box whose edges are broken (o.b): every corner keeps the normal of its own face, so the narrow strips between two
     faces turn from one to the other and catch the light as a rolled edge does. o.top: [sx, sz] its top against its foot. */
  const BOX = [[0, 1, 2], [1, 2, 0], [2, 0, 1]], BP = [], BN = [];
  D.box = function (w, h, d, hex, x, y, z, rx, ry, rz, o) {
    const H = [w / 2, h / 2, d / 2], b = PHONE ? 0 : Math.min((o && o.b) || 0, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9), T = o && o.top; BP.length = BN.length = 0;
    const c = function (s, a) { const v = [0, 0, 0]; for (let k = 0; k < 3; k++) v[k] = s[k] * (H[k] - (k === a ? 0 : b)); if (T) { const t = (v[1] + H[1]) / h; v[0] *= 1 + (T[0] - 1) * t; v[2] *= 1 + (T[1] - 1) * t; } return v; };
    const tri = function (P, Nn) { const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]], f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], q = Nn[0].map(function (k, i) { return k + Nn[1][i] + Nn[2][i]; }), ord = f[0] * q[0] + f[1] * q[1] + f[2] * q[2] < 0 ? [0, 2, 1] : [0, 1, 2]; for (const i of ord) { BP.push(P[i][0], P[i][1], P[i][2]); BN.push(Nn[i][0], Nn[i][1], Nn[i][2]); } };
    const nrm = function (s, a) { const v = [0, 0, 0]; v[a] = s[a]; if (T && a !== 1) { const l = H[a] * (1 - T[a ? 1 : 0]) / h, q = Math.hypot(1, l); v[a] /= q; v[1] = l / q; } return v; }, quad = function (p, n) { tri([p[0], p[1], p[2]], [n[0], n[1], n[2]]); tri([p[0], p[2], p[3]], [n[0], n[2], n[3]]); };
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
      const a = BOX[k][0], u = BOX[k][1], v = BOX[k][2]; if (o && o.open && a === 1 && s > 0) continue;
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (e) { const t = [0, 0, 0]; t[a] = s; t[u] = e[0]; t[v] = e[1]; return t; }); quad(q.map(function (t) { return c(t, a); }), q.map(function (t) { return nrm(t, a); }));
    }
    if (b > 0) {
      for (let k = 0; k < 3; k++) for (const s of [-1, 1]) for (const r of [-1, 1]) { const a = BOX[k][0], u = BOX[k][1], v = BOX[k][2], q = function (e) { const t = [0, 0, 0]; t[a] = e; t[u] = s; t[v] = r; return t; }, m = q(-1), n = q(1); quad([c(m, u), c(n, u), c(n, v), c(m, v)], [nrm(m, u), nrm(n, u), nrm(n, v), nrm(m, v)]); }
      for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) { const t = [i, j, k]; tri([c(t, 0), c(t, 1), c(t, 2)], [nrm(t, 0), nrm(t, 1), nrm(t, 2)]); }
    }
    return this.lay(BP, BN, place(x, y, z, rx, ry, rz), hex, o);
  };
  D.cyl = function (rt, rb, h, seg, hex, x, y, z, rx, ry, rz, o) {
    if (o && o.b && !o.open && !PHONE) { const b = Math.min(o.b, h * 0.4, rt * 0.6 || 1, rb * 0.6 || 1); return this.lathe([[0, -h / 2], [rb - b, -h / 2], [rb, -h / 2 + b], [rt, h / 2 - b], [rt - b, h / 2], [0, h / 2]], seg, hex, x, y, z, rx, ry, rz, o); }
    return this.put(new THREE.CylinderGeometry(rt, rb, h, sides(seg), 1, !!(o && o.open), (o && o.t0) || 0, (o && o.tl) || TAU), hex, x, y, z, rx, ry, rz, 1, 1, 1, o);
  };
  D.sph = function (r, ws, hs, hex, x, y, z, sx, sy, sz, o) { return this.put(new THREE.SphereGeometry(r, sides(ws), hs, 0, TAU, 0, (o && o.tl) || PI), hex, x, y, z, 0, 0, 0, sx, sy, sz, o); };
  D.tor = function (R, t, rs, ts, arc, hex, x, y, z, rx, ry, rz, o) { return this.put(new THREE.TorusGeometry(R, t, rs, sides(ts), arc), hex, x, y, z, rx, ry, rz, 1, 1, 1, o); };
  /* A turned profile [[r, y] ...] from the foot up. A corner of it sharper than o.crease (0.9 rad) stays sharp. */
  D.lathe = function (pts, seg, hex, x, y, z, rx, ry, rz, o) {
    seg = sides(seg || 12); const P = [], Nn = [], cr = Math.cos((o && o.crease) || 0.9), a0 = (o && o.t0) || 0, al = (o && o.tl) || TAU, dir = [];
    for (let i = 0; i + 1 < pts.length; i++) { const r = pts[i + 1][0] - pts[i][0], u = pts[i + 1][1] - pts[i][1], l = Math.hypot(r, u) || 1; dir.push([u / l, -r / l]); }      // (the outward normal of each length)
    const at = function (i, j) { const a = dir[i], b = dir[j]; if (!b || a[0] * b[0] + a[1] * b[1] < cr) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], n0 = at(i, i - 1), n1 = at(i, i + 1); if (p[0] <= 1e-6 && q[0] <= 1e-6) continue;
      for (let s = 0; s < seg; s++) {
        const a = a0 + al * s / seg, b = a0 + al * (s + 1) / seg, ca = Math.sin(a), sa = Math.cos(a), cb = Math.sin(b), sb = Math.cos(b);
        const v = function (r, c, k) { P.push(r[0] * c, r[1], r[0] * k); }, m = function (n, c, k) { Nn.push(n[0] * c, n[1], n[0] * k); };
        if (p[0] > 1e-6) { v(p, ca, sa); v(p, cb, sb); v(q, cb, sb); m(n0, ca, sa); m(n0, cb, sb); m(n1, cb, sb); }
        if (q[0] > 1e-6) { v(p, ca, sa); v(q, cb, sb); v(q, ca, sa); m(n0, ca, sa); m(n1, cb, sb); m(n1, ca, sa); }
      }
    }
    return this.lay(P, Nn, place(x, y, z, rx, ry, rz), hex, o);
  };
  /* A round bar bent along points. r a number or one a point; o.flat squashes it across, o.caps shuts its ends. */
  D.tube = function (pts, r, seg, hex, o) {
    seg = sides(seg || 6); const n = pts.length, shut = o && o.loop, P = [], Nn = [], R = [], X = [], Y = [], ra = typeof r === "number" ? function () { return r; } : function (i) { return r[i]; }, fl = (o && o.flat) || 1;
    let u = null; for (let i = 0; i < n; i++) {
      const a = pts[shut ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[shut ? (i + 1) % n : Math.min(n - 1, i + 1)]; A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (!u) u = Math.abs(A.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); u.addScaledVector(A, -u.dot(A)); if (u.lengthSq() < 1e-6) u.set(A.y, A.z, A.x).addScaledVector(A, -(A.x * A.y + A.y * A.z + A.z * A.x)); u.normalize(); B.crossVectors(A, u); X.push(u.clone()); Y.push(B.clone()); R.push(ra(i));
    }
    const p = function (i, k) { const a = TAU * k / seg, c = Math.cos(a) * fl, s = Math.sin(a), q = pts[i]; P.push(q[0] + (X[i].x * c + Y[i].x * s) * R[i], q[1] + (X[i].y * c + Y[i].y * s) * R[i], q[2] + (X[i].z * c + Y[i].z * s) * R[i]); const nc = Math.cos(a) / fl, l = Math.hypot(nc, s); Nn.push((X[i].x * nc + Y[i].x * s) / l, (X[i].y * nc + Y[i].y * s) / l, (X[i].z * nc + Y[i].z * s) / l); };
    for (let i = 0; i + 1 < n + (shut ? 1 : 0); i++) { const j = (i + 1) % n; for (let k = 0; k < seg; k++) { p(i, k); p(i, k + 1); p(j, k + 1); p(i, k); p(j, k + 1); p(j, k); } }
    if (!shut && (!o || o.caps !== false)) for (const e of [0, n - 1]) { const b = pts[e ? n - 2 : 1], q = pts[e]; A.set(q[0] - b[0], q[1] - b[1], q[2] - b[2]).normalize(); for (let k = 1; k + 1 < seg; k++) { const l = P.length; p(e, 0); p(e, e ? k : k + 1); p(e, e ? k + 1 : k); for (let t = 0; t < 3; t++) { Nn[l + t * 3] = A.x; Nn[l + t * 3 + 1] = A.y; Nn[l + t * 3 + 2] = A.z; } } }
    return this.lay(P, Nn, M.identity(), hex, o);
  };
  D.rod = function (ax, ay, az, bx, by, bz, r, seg, hex, o) { return this.tube([[ax, ay, az], [bx, by, bz]], r, seg, hex, o); };
  // a square bar from a to b, w across and h deep
  D.bar = function (a, b, w, h, hex, o) {
    A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const l = A.length() || 1e-4; A.divideScalar(l); Q.setFromUnitVectors(UP, A); E.setFromQuaternion(Q);
    return this.box(w, l, h == null ? w : h, hex, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, E.x, E.y, E.z, o);
  };
  /* A flat outline [[x, y] ...] cut d thick, its middle on z 0; o.holes more outlines; o.b breaks both rims. Where the outline
     bends by less than o.crease (0.6 rad) it is a curve, and shaded as one. */
  const area = function (L) { let a = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
  D.slab = function (pts, d, hex, x, y, z, rx, ry, rz, o) {
    const all = [pts].concat((o && o.holes) || []).map(function (L, i) { const back = area(L) < 0; return back !== i > 0 ? L.slice().reverse() : L; }), b = PHONE ? 0 : (o && o.b) || 0, h = d / 2, cr = Math.cos((o && o.crease) || 0.6), P = [], Nn = [], cap = [];
    for (const L of all) {
      const n = L.length, e = L.map(function (p, i) { const q = L[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });      // (outward, edge by edge)
      const mid = function (i) { const a = e[(i + n - 1) % n], c = e[i], l = Math.hypot(a[0] + c[0], a[1] + c[1]) || 1; return [(a[0] + c[0]) / l, (a[1] + c[1]) / l, Math.max(0.35, (a[0] * (a[0] + c[0]) + a[1] * (a[1] + c[1])) / l)]; };
      const at = function (i, k) { const a = e[i], c = e[(k + n) % n]; return a[0] * c[0] + a[1] * c[1] < cr ? a : mid(k > i ? (i + 1) % n : i); }, inn = b ? L.map(function (p, i) { const m = mid(i); return [p[0] - m[0] * b / m[2], p[1] - m[1] * b / m[2]]; }) : L; cap.push(inn);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, n0 = at(i, i - 1), n1 = at(i, i + 1), quad = function (p, q, z0, r, t, z1, f) { P.push(p[0], p[1], z0, q[0], q[1], z0, t[0], t[1], z1, p[0], p[1], z0, t[0], t[1], z1, r[0], r[1], z1); for (const v of [[n0, 0], [n1, 0], [n1, 1], [n0, 0], [n1, 1], [n0, 1]]) { const w = f ? f[v[1]] : 0; Nn.push(w ? 0 : v[0][0], w ? 0 : v[0][1], w); } };
        quad(L[i], L[j], -h + b, L[i], L[j], h - b); if (b) { quad(L[i], L[j], h - b, inn[i], inn[j], h, [0, 1]); quad(inn[i], inn[j], -h, L[i], L[j], -h + b, [-1, 0]); }
      }
    }
    const flat = [].concat.apply([], cap), v2 = function (q) { return new THREE.Vector2(q[0], q[1]); }, F = THREE.ShapeUtils.triangulateShape(cap[0].map(v2), cap.slice(1).map(function (L) { return L.map(v2); }));
    for (const s of [1, -1]) for (const f of F) for (const k of s > 0 ? [0, 1, 2] : [0, 2, 1]) { const q = flat[f[k]]; P.push(q[0], q[1], s * h); Nn.push(0, 0, s); }
    return this.lay(P, Nn, place(x, y, z, rx, ry, rz), hex, o);
  };
  /* A sheet: f(u, v) => [x, y, z], u and v from 0 to 1, smooth; o.thick gives it a back so far behind, without it both sides are drawn once each. */
  D.cloth = function (nu, nv, f, hex, o) {
    if (PHONE) { nu = Math.max(1, Math.ceil(nu * 0.6)); nv = Math.max(1, Math.ceil(nv * 0.6)); }
    const G = [], K = [], P = [], Nn = [], t = (o && o.thick) || 0.004, C2 = typeof hex === "function", cols = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { G.push(f(i / nu, j / nv)); K.push([0, 0, 0]); }
    const ix = function (i, j) { return j * (nu + 1) + i; }, face = function (a, b, c) { const p = G[a], q = G[b], r = G[c], u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const k of [a, b, c]) for (let e = 0; e < 3; e++) K[k][e] += n[e]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { face(ix(i, j), ix(i + 1, j), ix(i + 1, j + 1)); face(ix(i, j), ix(i + 1, j + 1), ix(i, j + 1)); }
    for (const n of K) { const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l; }
    const v = function (k, s) { const p = G[k], n = K[k], e = s < 0 ? -t : 0; P.push(p[0] + n[0] * e, p[1] + n[1] * e, p[2] + n[2] * e); Nn.push(n[0] * s, n[1] * s, n[2] * s); if (C2) cols.push([(k % (nu + 1)) / nu, Math.floor(k / (nu + 1)) / nv]); };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = ix(i, j), b = ix(i + 1, j), c = ix(i + 1, j + 1), d = ix(i, j + 1); for (const k of [a, b, c, a, c, d]) v(k, 1); if (!o || o.back !== false) for (const k of [a, c, b, a, d, c]) v(k, -1); }
    if (!C2) return this.lay(P, Nn, M.identity(), hex, o);
    const at = this.C.length, m = this.lay(P, Nn, M.identity(), 0xffffff, o); for (let i = 0; i < cols.length; i++) { const j = i - i % 3, h = rgb(o && o.hard ? hex((cols[j][0] + cols[j + 1][0] + cols[j + 2][0]) / 3, (cols[j][1] + cols[j + 1][1] + cols[j + 2][1]) / 3) : hex(cols[i][0], cols[i][1])); for (let e = 0; e < 3; e++) this.C[at + i * 3 + e] *= h[e]; } return m;
  };
  /* A lump: a ball pushed about. f(x, y, z) on the unit ball => its radius there, or a point. o.facet: broken, not worn. */
  D.blob = function (ws, hs, f, hex, x, y, z, rx, ry, rz, o) {
    const g = new THREE.SphereGeometry(1, sides(ws), PHONE ? Math.max(4, Math.ceil(hs * 0.7)) : hs), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), r = f(a, b, c); if (typeof r === "number") p.setXYZ(i, a * r, b * r, c * r); else p.setXYZ(i, r[0], r[1], r[2]); }
    // (the seam of the ball is two rows of corners: they share a normal, or it shows)
    if (o && o.facet) { const q = g.toNonIndexed(); g.dispose(); q.computeVertexNormals(); return this.put(q, hex, x, y, z, rx, ry, rz, 1, 1, 1, o); }
    g.computeVertexNormals(); const n = g.attributes.normal, w = sides(ws) + 1; for (let i = 0; i + w <= p.count + 1 && i + w - 1 < p.count; i += w) { const j = i + w - 1; A.set(n.getX(i) + n.getX(j), n.getY(i) + n.getY(j), n.getZ(i) + n.getZ(j)).normalize(); n.setXYZ(i, A.x, A.y, A.z); n.setXYZ(j, A.x, A.y, A.z); }
    return this.put(g, hex, x, y, z, rx, ry, rz, 1, 1, 1, o);
  };
  /* Letters: strokes on a grid of 4 by 6, one flat strip each, facing +z before they are turned. h is their height; the line is
     centred on x (o.left: begins there); o.w the stroke, o.wide the letter's width to its height, o.fit the longest the line may be. */
  const FONT = { A: "000516364540:0343", B: "00063645443303:3342413000", C: "4536160501103041", D: "00062645412000", E: "46060040:0333", F: "460600:0333", G: "45361605011030414323", H: "0006:0343:4046", I: "2026", J: "4641301001", K: "0006:4603:1440", L: "060040", M: "0006234640", N: "00064046", O: "010516364541301001", P: "00063645443303", Q: "010516364541301001:2240", R: "00063645443303:2340", S: "453616050413334241301001", T: "0646:2026", U: "060110304146", V: "062046", W: "0610233046", X: "0046:0640", Y: "062346:2320", Z: "06460040", 0: "010516364541301001", 1: "152620", 2: "05163645440040", 3: "0516364544334241301001", 4: "30360242", 5: "460603334241301001", 6: "36160501103041423303", 7: "064610", 8: "13040516364544331302011030414233", 9: "43130405163645413010", "-": "1333", ".": "2021", "/": "0046", "&": "401415363521011042", "$": "453616050413334241301001:2026", "!": "2623:2120", "'": "2625" };
  D.text = function (str, h, hex, x, y, z, rx, ry, rz, o) {
    if (o && o.fit) { const n = String(str).length, l = n * h * (o.wide || 0.62) + (n - 1) * h * 0.47; if (l > o.fit) return this.text(str, h * o.fit / l, hex, x, y, z, rx, ry, rz, Object.assign({}, o, { fit: 0, w: o.w ? o.w * o.fit / l : 0 })); }
    const u = h / 6, wide = (o && o.wide) || 0.62, sx = h * wide / 4, w = ((o && o.w) || h * 0.17) / 2, step = h * wide + w * 2 + h * 0.13, P = [], Nn = []; str = String(str).toUpperCase();
    let at = o && o.left ? w : -(str.length * step - h * 0.13 - w * 2) / 2;
    for (const ch of str) {
      const f = FONT[ch]; if (f) for (const line of f.split(":")) for (let i = 0; i + 3 < line.length; i += 2) {
        const ax = at + line[i] * sx, ay = (line[i + 1] - 3) * u, bx = at + line[i + 2] * sx, by = (line[i + 3] - 3) * u, l = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / l * w, dy = (by - ay) / l * w;
        const q = [[ax - dx + dy, ay - dy - dx], [bx + dx + dy, by + dy - dx], [bx + dx - dy, by + dy + dx], [ax - dx - dy, ay - dy + dx]]; for (const k of [0, 1, 2, 0, 2, 3]) { P.push(q[k][0], q[k][1], 0); Nn.push(0, 0, 1); }
      }
      at += step * (ch === " " ? 0.7 : 1);
    }
    return this.lay(P, Nn, place(x, y, z, rx, ry, rz), hex, Object.assign({ clean: true }, o));
  };
  // a hexagon head and its washer, proud of a face (+y before it is turned): nothing on a phone, where it is a third of a pixel
  const HEX = (function () { const P = [], Nn = []; for (let i = 0; i < 6; i++) { const a = i * PI / 3, b = a + PI / 3, m = a + PI / 6, c = Math.cos, s = Math.sin; P.push(s(a), 0, c(a), s(b), 0, c(b), s(b), 1, c(b), s(a), 0, c(a), s(b), 1, c(b), s(a), 1, c(a)); for (let k = 0; k < 6; k++) Nn.push(s(m), 0, c(m)); if (i && i < 5) { P.push(0, 1, 1, s(a), 1, c(a), s(b), 1, c(b)); Nn.push(0, 1, 0, 0, 1, 0, 0, 1, 0); } } return [P, Nn]; })();
  D.bolt = function (r, hex, x, y, z, rx, ry, rz, o) { return PHONE ? this : this.lay(HEX[0], HEX[1], place(x, y, z, rx, ry, rz, r, r * 0.8, r), hex, Object.assign({ g: GLOSS.galv }, o)); };

  /* WHERE A THING SHADES ITSELF. Its surface is marked in a grid of cells; each corner looks out a few cells in nine
     directions round its normal, and is as dark as what it meets. Under a bench, behind a slat, in a corner. */
  const LOOK = (function () { const L = [], g = PI * (3 - Math.sqrt(5)); for (let i = 0; i < 26; i++) { const y = 1 - (i + 0.5) / 13, r = Math.sqrt(1 - y * y); L.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r]); } return L; })();
  // (a generator, some of its surface or some of its corners a piece: a newsstand or a tractor was 50 to 130 ms in one step, on the way into a town)
  function* shade(P, N, C, k) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < lo[a]) lo[a] = P[i]; if (P[i] > hi[a]) hi[a] = P[i]; }
    const L = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); if (!(L > 0)) return; const c = Math.max(L / 44, 0.012), n = [0, 1, 2].map(function (a) { return Math.floor((hi[a] - lo[a]) / c) + 3; }), Z = new Uint8Array(n[0] * n[1] * n[2]);
    const id = function (x, y, z) { const i = Math.floor((x - lo[0]) / c) + 1, j = Math.floor((y - lo[1]) / c) + 1, q = Math.floor((z - lo[2]) / c) + 1; return i < 0 || j < 0 || q < 0 || i >= n[0] || j >= n[1] || q >= n[2] ? -1 : i + n[0] * (j + n[1] * q); };
    const mark = function (t) {
      const e = Math.max(Math.hypot(P[t + 3] - P[t], P[t + 4] - P[t + 1], P[t + 5] - P[t + 2]), Math.hypot(P[t + 6] - P[t], P[t + 7] - P[t + 1], P[t + 8] - P[t + 2]), Math.hypot(P[t + 6] - P[t + 3], P[t + 7] - P[t + 4], P[t + 8] - P[t + 5])), m = Math.min(60, Math.ceil(e / c * 1.2) || 1);
      for (let i = 0; i <= m; i++) for (let j = 0; j + i <= m; j++) { const u = i / m, v = j / m, w = 1 - u - v, q = id(P[t] * w + P[t + 3] * u + P[t + 6] * v, P[t + 1] * w + P[t + 4] * u + P[t + 7] * v, P[t + 2] * w + P[t + 5] * u + P[t + 8] * v); if (q >= 0) Z[q] = 1; }
    };
    const tired = CBZ.pacer(4); for (let t = 0; t < P.length; t += 9) { mark(t); if (tired()) { yield; tired(true); } }
    const memo = new Map();
    const corner = function (i) {
      // (corners in one place with one normal have one answer)
      const key = Math.round(P[i] * 400) + "," + Math.round(P[i + 1] * 400) + "," + Math.round(P[i + 2] * 400) + "," + Math.round(N[i] * 8) + "," + Math.round(N[i + 1] * 8) + "," + Math.round(N[i + 2] * 8); let f = memo.get(key);
      if (f === undefined) {
        const x = P[i] + N[i] * c * 1.5, y = P[i + 1] + N[i + 1] * c * 1.5, z = P[i + 2] + N[i + 2] * c * 1.5; let all = 0, hit = 0;
        for (const d of LOOK) { const w = d[0] * N[i] + d[1] * N[i + 1] + d[2] * N[i + 2]; if (w < 0.2) continue; all += w; for (let s = 1; s <= 7; s++) { const r = c * s * 1.15, yy = y + d[1] * r; if (yy < lo[1]) { if (lo[1] > -0.4 && lo[1] < 0.1) hit += w * 0.55; break; } const q = id(x + d[0] * r, yy, z + d[2] * r); if (q >= 0 && Z[q]) { hit += w * (1 - (s - 1) / 8.5); break; } } }
        f = 1 - k * Math.min(1, all ? hit / all : 0); memo.set(key, f);
      }
      C[i] *= f; C[i + 1] *= f; C[i + 2] *= f;
    };
    for (let i = 0; i < P.length; i += 3) { corner(i); if (i % 192 === 0 && tired()) { yield; tired(true); } }
  }
  const whole = function (it) { let q = it.next(); while (!q.done) q = it.next(); return q.value; };
  D.role = function (role, kind) { this.roles.push({ at: this.P.length, role: role, kind: kind || null }); return this; };
  // no part's face in the plane of another's, where the two would flicker through one another (city/facade_openings.js)
  D.settle = function () { return whole(this.settleSteps()); };
  D.settleSteps = function* () {
    const R = this.R, L = []; for (let i = 0; i < R.length; i += 2) { const e = i + 2 < R.length ? R[i + 2] : this.P.length / 3; if (e > R[i]) L.push(this.P, this.N, R[i], e, R[i + 1]); }
    this.R = []; if (!CBZ.facadeOpenings || L.length < 6) return;
    // (a big one stands out of doors and is seen from across a yard: the wider steps)
    const P = this.P; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < P.length; i += 3) { if (P[i] < a) a = P[i]; if (P[i] > b) b = P[i]; if (P[i + 2] < c) c = P[i + 2]; if (P[i + 2] > d) d = P[i + 2]; }
    yield* CBZ.facadeOpenings.apartSteps(L, Math.max(b - a, d - c) < 2.6, CBZ.pacer(4));
  };
  // (what is wider than four metres is looked at in cells too coarse to shade it by, unless it asks)
  D.shade = function (k) { return whole(this.shadeSteps(k)); };
  D.shadeSteps = function* (k) {
    yield* this.settleSteps(); yield;
    if (this.shaded || k === 0) return this; this.shaded = true;
    if (!k) { let a = 1e9, c = 1e9, d = -1e9, e = -1e9, h = 0; for (let i = 0; i < this.P.length; i += 3) { a = Math.min(a, this.P[i]); d = Math.max(d, this.P[i]); c = Math.min(c, this.P[i + 2]); e = Math.max(e, this.P[i + 2]); h = Math.max(h, this.P[i + 1]); } if (Math.max(d - a, e - c, h) > 4) return this; }
    yield* shade(this.P, this.N, this.C, k || 0.62); return this;
  };
  const geoOf = function (P, N, C) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere(); return g; };
  D.geo = function (o) { this.shade(o && o.ao); return geoOf(this.P, this.N, this.C); };
  /* WHAT NOBODY SEES of what was laid since `from` (b.P.length then): every triangle whose middle is in one of the boxes
     [x0, y0, z0, x1, y1, z1], and with `under` those that lie face down. */
  D.hide = function (from, boxes, under) {
    const P = this.P, N = this.N, C = this.C, R = this.R; let k = from, q = 0; while (q < R.length && R[q] * 3 < from) q += 2;
    for (let i = from; i < P.length; i += 9) {
      for (; q < R.length && R[q] * 3 <= i; q += 2) R[q] = k / 3;
      const x = (P[i] + P[i + 3] + P[i + 6]) / 3, y = (P[i + 1] + P[i + 4] + P[i + 7]) / 3, z = (P[i + 2] + P[i + 5] + P[i + 8]) / 3;
      if ((under && N[i + 1] + N[i + 4] + N[i + 7] < -2.2) || boxes.some(function (q) { return x > q[0] && x < q[3] && y > q[1] && y < q[4] && z > q[2] && z < q[5]; })) continue;
      if (k !== i) for (let j = 0; j < 9; j++) { P[k + j] = P[i + j]; N[k + j] = N[i + j]; C[k + j] = C[i + j]; }
      k += 9;
    }
    for (; q < R.length; q += 2) R[q] = k / 3; P.length = N.length = C.length = k; return this;
  };
  D.tris = function () { return this.P.length / 9; };
  CBZ.propBake = CBZ.kerbBake = function () { return new Bake(); };

  // ---------------------------------------------------------------- finished things
  const MAKE = CBZ.PROP_MODELS = Object.create(null), MADE = new Map(), KINDS = new Map();
  const bakeSteps = function* (name, o) { const f = MAKE[name]; if (!f) { console.error("[props] no such thing:", name); return null; } const b = new Bake(); f(b, o || {}); yield; return yield* b.shadeSteps(f.ao); };
  const bake = function (name, o) { return whole(bakeSteps(name, o)); };
  const plainOf = function (name, o) { const p = MAKE[name].plain; return typeof p === "function" ? p(o || {}) : p; };
  CBZ.propModel = function (name, o) {
    const g = MADE.get(name + (o ? JSON.stringify(o) : "")); if (g) return g;
    if (CBZ.cutFirst && MAKE[name]) CBZ.cutFirst(function () { CBZ.propModel(name, o); }, function () { return CBZ.propModelSteps(name, o); });          // (whoever draws in pieces has it made between two of them: entities/character.js charParts)
    return whole(CBZ.propModelSteps(name, o));
  };
  CBZ.propModelSteps = function* (name, o) {
    const k = name + (o ? JSON.stringify(o) : ""); let g = MADE.get(k); if (g) return g;
    const b = yield* bakeSteps(name, o); if (!b) return null; g = MADE.get(k); if (g) return g;      // (somebody could not wait)
    g = geoOf(b.P, b.N, b.C); g._shared = true; g.name = name; const p = plainOf(name, o); if (p) g.userData.plain = p; MADE.set(k, g); return g;
  };
  CBZ.propKind = function (name, o) {
    const k = name + (o ? JSON.stringify(o) : ""); let q = KINDS.get(k); if (q) return q;
    const b = bake(name, o); if (!b) return null; const R = b.roles.length ? b.roles : [{ at: 0, role: "main", kind: "metal" }]; R[0].at = 0;
    q = { whole: geoOf(b.P, b.N, b.C), parts: R.map(function (r, i) { const e = i + 1 < R.length ? R[i + 1].at : b.P.length; return { geo: geoOf(b.P.slice(r.at, e), b.N.slice(r.at, e), b.C.slice(r.at, e)), role: r.role, kind: r.kind }; }) };
    q.plain = plainOf(name, o); KINDS.set(k, q); return q;
  };
  // a pool of a finished thing has that thing's plain form past a few metres on a phone (core/drawpack.js plainForms), if it has one
  CBZ.propFar = function (im) { const p = im.geometry.userData.plain; if (p && CBZ.plainForms) CBZ.plainForms.add(im, p); return im; };
  // so many of one thing at [[x, y, z, turn, scale], ...]: one pool
  CBZ.propPool = function (root, name, o, at, opt) {
    const g = CBZ.propModel(name, o); if (!g || !at.length) return null; const im = new THREE.InstancedMesh(g, CBZ.propMaterial(), at.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    at.forEach(function (p, i) { im.setMatrixAt(i, m.compose(v.set(p[0], p[1], p[2]), q.setFromAxisAngle(up, p[3] || 0), s.setScalar(p[4] || 1))); });
    im.name = name; im.castShadow = !!(opt && opt.cast); im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; root.add(im); return CBZ.propFar(im);
  };
  /* What stands about a place, laid down for good: L [[geometry, Matrix4], ...]. Five or more of one kind are a pool, the rest are one mesh. */
  CBZ.propBatch = function (root, name, L) {
    const kinds = new Map(), some = [], mat = CBZ.propMaterial(); for (const q of L) if (kinds.has(q[0])) kinds.get(q[0]).push(q[1]); else kinds.set(q[0], [q[1]]);
    for (const [g, at] of kinds) { if (at.length < 5) { for (const m of at) some.push([g, m]); continue; }
      const im = new THREE.InstancedMesh(g, mat, at.length); at.forEach(function (m, i) { im.setMatrixAt(i, m); }); im.name = name + " " + g.name; im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); CBZ.propFar(im); }
    if (!some.length) return; const n = some.reduce(function (t, q) { return t + q[0].attributes.position.array.length; }, 0), A3 = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]; let k = 0;
    const set = some.map(function (q) { return q[0].clone().applyMatrix4(q[1]); }); if (CBZ.facadeOpenings) CBZ.facadeOpenings.apartGeos(set.map(function (g) { return [g]; }));      // (no side of one thing in the plane of another's)
    for (const g of set) { ["position", "normal", "color"].forEach(function (a, i) { A3[i].set(g.attributes[a].array, k); }); k += g.attributes.position.array.length; g.dispose(); }
    const G = new THREE.BufferGeometry(); ["position", "normal", "color"].forEach(function (a, i) { G.setAttribute(a, new THREE.BufferAttribute(A3[i], 3)); }); const m = new THREE.Mesh(G, mat); m.name = name; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
  };
  // a big thing seen from far off: the model near, the same with o.far from `away` metres (half that on a phone)
  CBZ.propLOD = function (root, name, o, x, y, z, turn, away) {
    const L = new THREE.LOD(); L.name = name; L.position.set(x, y, z); L.rotation.y = turn || 0; const far = away || 260;
    [o, Object.assign({}, o, { far: 1 })].forEach(function (q, i) { const m = new THREE.Mesh(CBZ.propModel(name, q), CBZ.propMaterial()); m.name = name; m.castShadow = !i; m.receiveShadow = true; L.addLevel(m, i ? (CBZ.deviceClass === "phone" ? far / 2 : far) : 0); });
    root.add(L); L.updateMatrixWorld(true); return L;
  };
  CBZ.propMaterial = function (two) { return CBZ.streetHW && CBZ.streetHW.hardwareMaterial ? CBZ.streetHW.hardwareMaterial(!!two) : new THREE.MeshLambertMaterial({ vertexColors: true, side: two ? THREE.DoubleSide : THREE.FrontSide }); };
})();
