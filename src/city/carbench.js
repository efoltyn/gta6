/* ============================================================
   city/carbench.js — THE BENCH the cars with a file of their own are made on
   (city/carfuria.js, city/carkanzler.js, city/carvista.js).

   A car of its own registers itself in CBZ.carHero[style]:
     spec(S, b)            before the shell is lofted: sculpt, sweep, holes (city/carbody.js)
     dress(root, S, loft, M)   what stands on the shell; M: paint trim glass front tail chrome
     cabin                 its room's colours (city/playercars.js)
     pit(I, who)           a group for the cabin, there only while somebody is near
     who(car)              whose it is: a word; each has a room of its own (city/carvista.js)
     mine(car, body)       once for every such car: what only this one has
     near(pit, car, body)  once each time its room comes: what else is there with it
     sway(pit, car, dt)    every frame while somebody is near: what hangs or nods
     livery(root)          what a fleet paints on it (the cab's squares)
     plateY                how high the number plate sits at the back
     engine                { kind, fit(group, size) }: an engine one sees through glass, near only
     well                  the name of the group under that glass (it goes when the lid is up)
     voice                 its engine's voice (systems/audio.js ENGINES)
     handles               its doors have pulls of their own
     door                  [open, shut]: what its doors sound like (systems/audio.js)
   All of it goes into the car's own mesh, so dents, lids, plates, lamps and the far
   copy treat it like the rest of the car. Metres; +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const PHONE = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone"), HERO = CBZ.carHero || (CBZ.carHero = {}), P = { C0: 0, A: 1, Wi: 2, Lip: 3, R: 4, F: 5, M: 6, S: 7, G0: 8, G0b: 9, G1: 10, R1: 11, R2: 12, RC: 13 };
  // straight from key to key: planes meet in an edge
  const line = (K) => (z) => { if (z <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (z <= K[i][0]) { const a = K[i - 1], b = K[i]; return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); } return K[K.length - 1][1]; };
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // ---- MAKING THINGS ------------------------------------------------------------------
  const V = (x, y, z) => [x, y, z], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k) => [a[0] + b[0] * (k == null ? 1 : k), a[1] + b[1] * (k == null ? 1 : k), a[2] + b[2] * (k == null ? 1 : k)], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mixV = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  /* (a material that is null is one this device does without: nothing is laid) */
  /* A bench: everything of one material lies in one heap and becomes one mesh.
     tri / quad: flat, facing `to`; poly: a flat polygon with holes; bar: a beam from
     a to b; tube: a round one; wall: the inside of a hole, from loop to loop */
  /* CHROME ONE CAN SEE EVERYWHERE. A mirror shows what is round it: on the two lowest
     graphics tiers there is nothing round it (core/gfx.js takes the sky away) and a mirror
     is black; on the others an upright face shows the road, which is nearly black too. So
     chrome here is light grey, half metal, and carries its own reflection: bright where it
     looks up at the sky, light where it looks ahead, a hard dark edge just under the
     horizon, a little light again from the road. */
  function sheen(y) { return y > 0.35 ? 1 : y > -0.03 ? lerp(0.84, 1, (y + 0.03) / 0.38) : y > -0.16 ? lerp(0.30, 0.84, (y + 0.16) / 0.13) : lerp(0.30, 0.42, clamp((-0.16 - y) / 0.84, 0, 1)); }
  const chromes = new Map(); function chrome(name, color, rough, metal) { let m = chromes.get(name); if (!m) { m = std(name, color, rough, metal); m.vertexColors = true; m.userData.sheen = true; chromes.set(name, m); } return m; }
  const bright = () => chrome("hero-chrome", 0xc6ccd2, 0.20, 0.50);
  // the same metal at one brightness, whichever way it looks: the two sides of a bar
  const tone = (m, k) => ({ of: m, dye: [k, k, k] });
  function Bench() { this.h = new Map(); }
  Bench.prototype = {
    m: function (mat) { const M = mat.dye ? mat.of : mat; let q = this.h.get(M); if (!q) this.h.set(M, q = { p: [], n: [], c: mat.dye || M.userData.sheen ? [] : null }); return q; },
    tri: function (mat, a, b, c, to, na, nb, nc) { if (!mat) return; let n = unit(cross(sub(b, a), sub(c, a))); if (to && dot(n, to) < 0) { const t = b; b = c; c = t; const u = nb; nb = nc; nc = u; n = [-n[0], -n[1], -n[2]]; } const q = this.m(mat); q.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (const k of [na || n, nb || n, nc || n]) { q.n.push(k[0], k[1], k[2]); if (mat.dye) { const t = mat.sheen ? sheen(k[1]) : 1; q.c.push(mat.dye[0] * t, mat.dye[1] * t, mat.dye[2] * t); } else if (mat.userData && mat.userData.sheen) { const t = sheen(k[1]); q.c.push(t, t, t); } } },
    quad: function (mat, a, b, c, d, to) { this.tri(mat, a, b, c, to); this.tri(mat, a, c, d, to); },
    poly: function (mat, ring, holes, at, to) { const v2 = (L) => L.map((q) => new THREE.Vector2(q[0], q[1])), A = v2(ring), H = (holes || []).map(v2), T = THREE.ShapeUtils.triangulateShape(A, H), all = ring.concat(...(holes || [])); for (const t of T) this.tri(mat, at(all[t[0]]), at(all[t[1]]), at(all[t[2]]), to); },
    bar: function (mat, a, b, w, h, up) { const d = unit(sub(b, a)), s = unit(cross(d, up || (Math.abs(d[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0]))), u = cross(s, d), c = (p, i, j) => add(add(p, s, i * w / 2), u, j * h / 2), A = [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], B = [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, m = mixV(mixV(A[i], A[j], 0.5), mixV(B[i], B[j], 0.5), 0.5); this.quad(mat, A[i], A[j], B[j], B[i], sub(m, mixV(a, b, 0.5))); } if (PHONE && w * h < 6e-4) return; this.quad(mat, A[0], A[1], A[2], A[3], [-d[0], -d[1], -d[2]]); this.quad(mat, B[0], B[1], B[2], B[3], d); },      // (on a phone a thin one has no ends)
    tube: function (mat, a, b, r0, r1, n, inside) { const d = unit(sub(b, a)), s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d), c = (p, r, t) => add(add(p, s, Math.cos(t) * r), u, Math.sin(t) * r), nn = (t) => { const q = add([s[0] * Math.cos(t), s[1] * Math.cos(t), s[2] * Math.cos(t)], u, Math.sin(t)); return inside ? [-q[0], -q[1], -q[2]] : q; }; for (let i = 0; i < n; i++) { const t0 = i / n * 6.2832, t1 = (i + 1) / n * 6.2832, A = c(a, r0, t0), B = c(a, r0, t1), C = c(b, r1, t1), D = c(b, r1, t0), q = nn((t0 + t1) / 2); this.tri(mat, A, B, C, q, nn(t0), nn(t1), nn(t1)); this.tri(mat, A, C, D, q, nn(t0), nn(t1), nn(t0)); } },
    ribbon: function (mat, a, b, w, to) { const d = unit(sub(b, a)), s = cross(d, unit(to)), h = w / 2; this.quad(mat, add(a, s, h), add(b, s, h), add(b, s, -h), add(a, s, -h), to); },
    disc: function (mat, o, d, r, n, dome) { d = unit(d); const s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d), top = add(o, d, dome || 0); for (let i = 0; i < n; i++) { const t0 = i / n * 6.2832, t1 = (i + 1) / n * 6.2832, c = (t) => add(add(o, s, Math.cos(t) * r), u, Math.sin(t) * r); this.tri(mat, top, c(t0), c(t1), d); } },
    // from loop A to loop B, seen from inside it
    wall: function (mat, A, B, mid) { for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length, m = mixV(mixV(A[i], A[j], 0.5), mixV(B[i], B[j], 0.5), 0.5); this.quad(mat, A[i], A[j], B[j], B[i], sub(mid, m)); } },
    hang: function (root, zone, off) { for (const [mat, q] of this.h) { if (off) for (let i = 0; i < q.p.length; i += 3) { q.p[i] -= off[0]; q.p[i + 1] -= off[1]; q.p[i + 2] -= off[2]; } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(q.n, 3)); if (q.c) g.setAttribute("color", new THREE.Float32BufferAttribute(q.c, 3)); const m = new THREE.Mesh(g, mat); m.castShadow = false; m.userData.noSeal = true;      // (the same flags as the shell: then the merge lays paint to paint and black to black)
      if (zone) m.userData.bodyZone = zone(mat); root.add(m); } },
  };
  // honeycomb over a polygon (x, y): thin ribs, laid by `at`
  function comb(B, mat, ring, cell, t, at, deep, to) {
    const inside = (x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const q of ring) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } const dx = cell * 1.732, dy = cell * 1.5;
    for (let j = 0, y = y0; y <= y1 + dy; y += dy, j++) for (let x = x0 + (j & 1) * dx / 2; x <= x1 + dx; x += dx) { const v = (k) => [x + Math.sin(k * 1.0472) * cell, y + Math.cos(k * 1.0472) * cell]; for (const k of [0, 1, 2]) { const a = v(k), b = v(k + 1); if (!inside((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) || (!inside(a[0], a[1]) && !inside(b[0], b[1]))) continue; B.ribbon(mat, at(a), at(b), t, to); } }
  }
  const flip = (L) => L.map((q) => [-q[0], q[1]]).reverse();


  // a ring of points round the middle, in order
  function orderRing(L) { let x = 0, y = 0; for (const q of L) { x += q[0] / L.length; y += q[1] / L.length; } const o = L.slice().sort((a, b) => Math.atan2(a[1] - y, a[0] - x) - Math.atan2(b[1] - y, b[0] - x)); return o.filter((q, i) => { const n = o[(i + 1) % o.length]; return Math.hypot(q[0] - n[0], q[1] - n[1]) > 1e-3; }); }

  // a polygon (x, y) with its corners rounded: r everywhere, or one for each corner
  function round(L, r, n) { const o = []; n = n || 4; for (let i = 0; i < L.length; i++) { const a = L[(i + L.length - 1) % L.length], b = L[i], c = L[(i + 1) % L.length], ab = Math.hypot(a[0] - b[0], a[1] - b[1]), cb = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(Array.isArray(r) ? r[i] : r, ab * 0.49, cb * 0.49), p = [b[0] + (a[0] - b[0]) / ab * k, b[1] + (a[1] - b[1]) / ab * k], q = [b[0] + (c[0] - b[0]) / cb * k, b[1] + (c[1] - b[1]) / cb * k]; if (k < 1e-4) { o.push(b); continue; } for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; o.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]); } } return o; }
  /* A SOFT SKIN over a grid of points, rows[i][j]: the normals are the surface's own,
     so it has no facets. `mid`: any point it bulges away from (or a direction, as fn) */
  Bench.prototype.skin = function (mat, rows, mid) {
    const n = rows.length, m = rows[0].length, N = rows.map((r, i) => r.map((q, j) => { const a = rows[Math.max(0, i - 1)][j], b = rows[Math.min(n - 1, i + 1)][j], c = r[Math.max(0, j - 1)], d = r[Math.min(m - 1, j + 1)]; let k = unit(cross(sub(b, a), sub(d, c))); if (!isFinite(k[0]) || Math.abs(k[0]) + Math.abs(k[1]) + Math.abs(k[2]) < 0.5) k = [0, 1, 0]; const o = typeof mid === "function" ? mid(q) : sub(q, mid); return dot(k, o) < 0 ? [-k[0], -k[1], -k[2]] : k; }));
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j + 1 < m; j++) { const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1], q = add(add(N[i][j], N[i + 1][j + 1]), add(N[i + 1][j], N[i][j + 1])); this.tri(mat, a, b, c, q, N[i][j], N[i + 1][j], N[i + 1][j + 1]); this.tri(mat, a, c, d, q, N[i][j], N[i + 1][j + 1], N[i][j + 1]); }
  };
  // a flat polygon with holes laid on a curved face z = f(x, y), shaded as the curve is; look: +1 forward, -1 aft
  Bench.prototype.sheet = function (mat, ring, holes, f, look) {
    const A = ring.map((q) => new THREE.Vector2(q[0], q[1])), H = (holes || []).map((h) => h.map((q) => new THREE.Vector2(q[0], q[1]))), T = THREE.ShapeUtils.triangulateShape(A, H), all = ring.concat(...(holes || [])), e = 0.004, at = (q) => V(q[0], q[1], f(q[0], q[1])), nn = (q) => { const dx = (f(q[0] + e, q[1]) - f(q[0] - e, q[1])) / (2 * e), dy = (f(q[0], q[1] + e) - f(q[0], q[1] - e)) / (2 * e); return unit([-dx * look, -dy * look, look]); };
    // (an edge that runs far across the bow is halved, by the same rule on both sides of it: no seam, and no triangle cuts through the curve)
    const wide = (a, b) => Math.abs(a[0] - b[0]) > (PHONE ? 0.36 : 0.16), half = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], put = (a, b, c) => { if (wide(a, b)) { const m = half(a, b); put(a, m, c); put(m, b, c); return; } if (wide(b, c)) return put(b, c, a); if (wide(c, a)) return put(c, a, b); this.tri(mat, at(a), at(b), at(c), [0, 0, look], nn(a), nn(b), nn(c)); };
    for (const t of T) put(all[t[0]], all[t[1]], all[t[2]]);
  };
  /* CUT GLASS: a brilliant with eight sides. The light comes out of its table and every
     other facet; the facets between mirror what is round it. */
  Bench.prototype.gem = function (lit, cut, o, look, r, h, squash) {
    look = unit(look); const s = unit(cross(Math.abs(look[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], look)), u = cross(look, s), k = squash || 1, pt = (a, q, d) => add(add(add(o, s, Math.cos(a) * q * k), u, Math.sin(a) * q), look, d), E = 0.7854;
    const top = [], mid = [], low = []; for (let i = 0; i < 8; i++) { top.push(pt((i + 0.5) * E, r * 0.42, h)); mid.push(pt(i * E, r * 0.76, h * 0.62)); low.push(pt((i + 0.5) * E, r, 0)); }
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; this.tri(lit, pt(0, 0, h), top[i], top[j], look); this.tri(i & 1 ? lit : cut, mid[i], top[i], top[(i + 7) % 8], look); this.tri(cut, top[i], mid[i], mid[j], look); this.tri(i & 1 ? cut : lit, mid[i], low[i], low[(i + 7) % 8], look); this.tri(cut, low[i], mid[i], mid[j], look); }
  };

  /* ---- SHUT LINES. Where two panels meet: a dark line as wide as a finger is thin, on
     the skin, along stations and points of the section; the edges either side of it
     are turned, so it catches a thread of light. */
  function seam(B, S, sec, M, C, s, path) {
    const at = (q) => { const p = sec(q[0]).pts, i = Math.floor(q[1]), t = q[1] - i, a = p[i], b = p[Math.min(P.RC, i + 1)], x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t); return V(s * x, y, q[0] + (S.sweep ? S.sweep(x, q[0], y) : 0)); };
    const out = (q) => { const e = 0.012, a = at(q), b = at([q[0] + e, q[1]]), i = Math.floor(q[1]), c = at([q[0], q[1] - i > 0.5 ? q[1] - 0.2 : q[1] + 0.2]), n = unit(cross(sub(b, a), sub(c, a))), o = [a[0], a[1] - 0.45, 0]; return dot(n, o) < 0 ? [-n[0], -n[1], -n[2]] : n; };
    for (let k = 0; k + 1 < path.length; k++) { const A = path[k], E = path[k + 1], n = Math.max(1, Math.ceil(Math.abs(E[0] - A[0]) / (PHONE ? 0.16 : 0.09) + Math.abs(E[1] - A[1]) * (PHONE ? 0.8 : 1))); for (let j = 0; j < n; j++) { const f = (t) => [lerp(A[0], E[0], t), lerp(A[1], E[1], t)], a = f(j / n), b = f((j + 1) / n), m = out(f((j + 0.5) / n)), pa = at(a), pb = at(b), d = unit(sub(pb, pa)), w = cross(d, m); B.ribbon(C.deep, add(pa, m, 0.0022), add(pb, m, 0.0022), 0.0055, m); if (!PHONE) for (const g of [1, -1]) B.quad(M.paint, add(add(pa, m, 0.0024), w, g * 0.0027), add(add(pb, m, 0.0024), w, g * 0.0027), add(add(pb, m, 0.0003), w, g * 0.0075), add(add(pa, m, 0.0003), w, g * 0.0075), add(m, w, g * 0.8)); } }
  }
  // where on a section the skin is y high (between rocker and belt): a station's path point
  function atY(sec, z, y) { const p = sec(z).pts; for (let i = P.R; i < P.G0; i++) if (y >= p[i][1] && y <= p[i + 1][1]) return i + (y - p[i][1]) / Math.max(1e-6, p[i + 1][1] - p[i][1]); return y < p[P.R][1] ? P.R : P.G0; }
  /* A STRIP standing on the skin along a path of [z, point]: chrome round the glass, a
     blade along the sill. w across, h proud. A point may say how high it lies instead,
     [z, null, y]: then the strip keeps that height over whatever the skin does between. */
  function strip(B, mat, S, sec, s, path, w, h) {
    const at = (q) => { const p = sec(q[0]).pts, i = Math.min(P.RC - 1, Math.floor(q[1])), t = q[1] - i, a = p[i], b = p[i + 1], x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t); return V(s * x, y, q[0] + (S.sweep ? S.sweep(x, q[0], y) : 0)); };
    const out = (q) => { const a = at(q), b = at([q[0] + 0.012, q[1]]), c = at([q[0], q[1] % 1 > 0.5 ? q[1] - 0.2 : q[1] + 0.2]), n = unit(cross(sub(b, a), sub(c, a))); return dot(n, [a[0], a[1] - 0.45, 0]) < 0 ? [-n[0], -n[1], -n[2]] : n; };
    for (let k = 0; k + 1 < path.length; k++) { const A = path[k], E = path[k + 1], n = Math.max(1, Math.ceil(Math.abs(E[0] - A[0]) / (PHONE ? 0.34 : 0.14) + (A[2] != null ? 0 : Math.abs(E[1] - A[1]) * (PHONE ? 0.7 : 1.5)))); for (let j = 0; j < n; j++) { const f = (t) => { const z = lerp(A[0], E[0], t); return [z, A[2] != null && E[2] != null ? atY(sec, z, lerp(A[2], E[2], t)) : lerp(A[1], E[1], t)]; }, a = f(j / n), b = f((j + 1) / n), na = out(a), nb = out(b), pa = at(a), pb = at(b), d = unit(sub(pb, pa)), wa = unit(cross(d, na)), q = (o, m, v, y) => add(add(o, wa, v * w / 2), m, y);
      // three faces, the outer one rounded by its normals
      const L = [[pa, na], [pb, nb]].map(([o, m]) => [q(o, m, -1, -0.002), q(o, m, -0.7, h), q(o, m, 0.7, h), q(o, m, 1, -0.002)]), nl = (m, v) => unit(add(m, wa, v));
      B.tri(mat, L[0][1], L[1][1], L[1][2], na, nl(na, -0.8), nl(nb, -0.8), nl(nb, 0.8)); B.tri(mat, L[0][1], L[1][2], L[0][2], na, nl(na, -0.8), nl(nb, 0.8), nl(na, 0.8));
      if (!PHONE || w > 0.03) for (const [i0, i1, v] of [[0, 1, -1], [3, 2, 1]]) B.quad(mat, L[0][i0], L[1][i0], L[1][i1], L[0][i1], add(na, wa, v * 2)); } }
  }

  /* A POCKET IN THE SKIN where S.holes left cells out (b0..b1, z0..z1): its dark walls
     and floor, clear glass where the skin would be with two bands of sky on it, a rim.
     Gives back at(u, v, h): u along it toward the nose, v across it toward the middle of
     the car, h out of its floor; c its middle, out its way out. */
  function pocket(B, S, sec, s, H, deep, C) {
    const q = (z, i) => { const p = sec(z).pts, k = Math.min(P.RC - 1, Math.floor(i)), t = i - k, x = lerp(p[k][0], p[k + 1][0], t), y = lerp(p[k][1], p[k + 1][1], t); return V(s * x, y, z + (S.sweep ? S.sweep(x, z, y) : 0)); }, b0 = H.b0, b1 = H.b1 + 1, zs = [H.z0, (H.z0 + H.z1) / 2, H.z1], edge = [], oval = [];
    /* H.oval: the hole in the shell has corners; what one sees is an egg cut into the paint (C.paint; C.face(z, t): which way it looks there), blunt
       toward the tail. The skin round it is laid where the shell's was, and shaded as it was. */
    if (H.oval) { const n = PHONE ? 12 : 28, zc = zs[1], hz = (H.z1 - H.z0) / 2, ic = (b0 + b1) / 2, hi = (b1 - b0) / 2, nn = C.face || ((z, i) => { const a = q(z, Math.min(b1 - 0.02, i)), u = q(z + 0.01, Math.min(b1 - 0.02, i)), v = q(z, Math.min(b1, i + 0.2)), m = unit(cross(sub(u, a), sub(v, a))); return dot(m, [s * 0.4, 1, 0.4]) < 0 ? [-m[0], -m[1], -m[2]] : m; }), R = []; for (let k = 0; k < n; k++) { const t = k / n * 6.28319, c = Math.cos(t), d = Math.sin(t), m = 1 / Math.max(Math.abs(c), Math.abs(d)), w = 0.94 - 0.10 * Math.max(0, c); oval.push([zc + c * hz * 0.95, ic + d * hi * w]); R.push([zc + c * m * hz, ic + d * m * hi]); }
      for (let k = 0; k < n; k++) { const j = (k + 1) % n, A = R[k], E = R[j], F = oval[j], D = oval[k], na = nn(A[0], A[1]), ne = nn(E[0], E[1]), nf = nn(F[0], F[1]), nd = nn(D[0], D[1]); if (Math.abs(A[0] - E[0]) > 1e-6 && Math.abs(A[1] - E[1]) > 1e-6) { const K_ = [Math.abs(A[0] - zc) > hz - 1e-6 ? A[0] : E[0], Math.abs(A[1] - ic) > hi - 1e-6 ? A[1] : E[1]]; B.tri(C.paint, q(A[0], A[1]), q(K_[0], K_[1]), q(E[0], E[1]), na, na, nn(K_[0], K_[1]), ne); } B.tri(C.paint, q(A[0], A[1]), q(E[0], E[1]), q(F[0], F[1]), na, na, ne, nf); B.tri(C.paint, q(A[0], A[1]), q(F[0], F[1]), q(D[0], D[1]), na, na, nf, nd); edge.push(q(D[0], D[1])); } }
    else {
    for (let i = b0; i <= b1; i++) edge.push(q(H.z1, i)); edge.push(q(zs[1], b1)); for (let i = b1; i >= b0; i--) edge.push(q(H.z0, i)); edge.push(q(zs[1], b0)); }
    let c = [0, 0, 0]; for (const e of edge) c = add(c, e, 1 / edge.length); let out = unit(cross(sub(q(H.z1, b0), q(H.z0, b1)), sub(q(H.z1, b1), q(H.z0, b0)))); if (dot(out, [s * 0.4, 1, 0.4]) < 0) out = [-out[0], -out[1], -out[2]];
    const low = edge.map((e) => add(mixV(e, c, 0.12), out, -deep)); B.wall(C.wall, edge, low, add(c, out, -0.03)); for (let i = 1; i + 1 < low.length; i++) B.tri(C.floor, low[0], low[i], low[i + 1], out);
    if (C.lens) { if (H.oval) for (let i = 0; i < edge.length; i++) B.tri(C.lens, add(q(zs[1], (b0 + b1) / 2), out, 0.008), add(edge[i], out, 0.001), add(edge[(i + 1) % edge.length], out, 0.001), out); else for (let k = 0; k < 2; k++) for (let i = b0; i < b1; i++) B.quad(C.lens, add(q(zs[k], i), out, 0.001), add(q(zs[k], i + 1), out, 0.001), add(q(zs[k + 1], i + 1), out, 0.001), add(q(zs[k + 1], i), out, 0.001), out);
      if (C.glint && !H.oval) for (const [t0, w] of [[0.58, 0.14], [0.47, 0.04]]) for (let k = 0; k < 2; k++) { const g = (z, t) => add(q(z, b0 + t * (b1 - b0)), out, 0.004), m = t0 + 0.12 * k; B.quad(C.glint, g(zs[k], m), g(zs[k], m + w), g(zs[k + 1], m + w + 0.12), g(zs[k + 1], m + 0.12), out); } }
    if (C.rim) B.loop(C.rim, edge.map((e) => add(e, out, 0.001)), 0.009, 0.007, out);
    const fo = unit(sub(mixV(q(H.z1, b0), q(H.z1, b1), 0.5), mixV(q(H.z0, b0), q(H.z0, b1), 0.5))), ac = unit(cross(out, fo)), k = ac[0] * s < 0 ? 1 : -1;
    return { c: c, out: out, fo: fo, edge: edge, at: (u, v, h) => add(add(add(c, fo, u), ac, v * k), out, h) };
  }

  // (the city's plastic and chrome are one material each, whatever colour is asked for: this car brings its own)
  function std(name, color, rough, metal) { const m = new THREE.MeshStandardMaterial({ color: color, roughness: rough, metalness: metal, envMapIntensity: metal > 0.5 ? 1.1 : 0.6 }); m.name = name; m._shared = true; if (CBZ.ENV) m.envMap = CBZ.ENV; else if (CBZ.pbrTwins) CBZ.pbrTwins.push(m); return CBZ.envGrade ? CBZ.envGrade(m) : m; }
  let lens = null;
  function lensMat() { if (!lens) { lens = new THREE.MeshStandardMaterial({ color: 0xd8e4ec, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0, depthWrite: false }); if (CBZ.ENV) lens.envMap = CBZ.ENV; else if (CBZ.pbrTwins) CBZ.pbrTwins.push(lens); lens.name = "hero-lens"; lens._shared = lens._lampGlass = true; if (CBZ.envGrade) CBZ.envGrade(lens); } return lens; }
  // what of the sky lies on a pane: as bright as the day is, dark with the night
  let glint = null; function glintMat() { if (!glint) { glint = new THREE.MeshLambertMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.34, depthWrite: false }); glint.name = "hero-glint"; glint._shared = glint._lampGlass = true; } return glint; }
  /* SOFT THINGS IN A ROOM: hide, wool, thread, cloth. One material for all of them, the
     colour in the points, and the lift of a roofed room in that colour, which goes with the day. dye(hex) is what a Bench takes for a material. */
  let cloth = null; function dye(hex, glow) {
    // (lit exactly as the hide of the cabin it lies in: playercars.js cabinHook)
    if (!cloth) {
      cloth = new THREE.MeshLambertMaterial({ color: 0x383838, emissive: 0x42444a, vertexColors: true }); cloth.name = "hero-soft"; cloth._shared = true; cloth.userData.glowByColor = true; cloth.customProgramCacheKey = () => "hero-soft2";
      cloth.onBeforeCompile = function (sh) { sh.uniforms.cabDay = CBZ.cabinDay || { value: 1 }; sh.fragmentShader = "uniform float cabDay;\n" + sh.fragmentShader.replace("#include <color_fragment>", "\tvec3 cabA = vec3( 0.05 );\n#ifdef USE_COLOR\n\tcabA = vColor.rgb * ( vColor.rgb * 0.88 + 0.12 );\n#endif\n\tdiffuseColor.rgb *= cabA;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= cabA * cabDay;"); };
    }
    const k = glow || 1; return { of: cloth, dye: [(hex >> 16) / 255 * k, (hex >> 8 & 255) / 255 * k, (hex & 255) / 255 * k] };
  }
  /* A CAR IN TWO MATERIALS. What a car of its own wears besides paint, glass and light is
     one of two things: something that shines (chrome, brass, steel, lacquer, carbon under
     its varnish) or something that does not (the dark of a mouth, rubber, mesh). One
     material each for all such cars, the colour in the points: two draws, however many
     colours there are. metal(hex): with the reflection of sky and road in it (see CHROME
     above); lacquer(hex): the same varnish, one even colour; matte(hex): no shine. */
  let shine = null, dull = null; const rgb = (hex) => [(hex >> 16) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
  function shiny() { if (!shine) { shine = std("hero-shine", 0xffffff, 0.22, 0.50); shine.vertexColors = true; } return shine; }
  const metal = (hex) => ({ of: shiny(), dye: rgb(hex), sheen: true }), lacquer = (hex) => ({ of: shiny(), dye: rgb(hex) });
  function matte(hex) { if (!dull) { dull = flat("hero-dull", 0xffffff); dull.vertexColors = true; } return { of: dull, dye: rgb(hex) }; }
  /* TURNED THINGS: a line of [radius, along] swung round the axis d through o, soft along
     the line where it bends less than a third of a right angle and an edge where it bends more. */
  Bench.prototype.lathe = function (mat, o, d, L, n, inside) {
    d = unit(d); const s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d), at = (q, t) => add(add(add(o, d, q[1]), s, Math.cos(t) * q[0]), u, Math.sin(t) * q[0]), k = inside ? -1 : 1, N = [];
    for (let i = 0; i + 1 < L.length; i++) { const r = L[i + 1][0] - L[i][0], a = L[i + 1][1] - L[i][1], l = Math.hypot(r, a) || 1; N.push([a / l * k, -r / l * k]); }
    const soft = (i, j) => { const a = N[i], b = N[j]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.86) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; }, nn = (q, t) => unit(add(add([d[0] * q[1], d[1] * q[1], d[2] * q[1]], s, Math.cos(t) * q[0]), u, Math.sin(t) * q[0]));
    for (let i = 0; i + 1 < L.length; i++) { const a = soft(i, i - 1), b = soft(i, i + 1); for (let j = 0; j < n; j++) { const t0 = j / n * 6.28319, t1 = (j + 1) / n * 6.28319, f = nn(N[i], (t0 + t1) / 2); if (L[i][0] > 1e-5) this.tri(mat, at(L[i], t0), at(L[i], t1), at(L[i + 1], L[i + 1][0] > 1e-5 ? t1 : t0), f, nn(a, t0), nn(a, t1), nn(b, L[i + 1][0] > 1e-5 ? t1 : t0)); if (L[i + 1][0] > 1e-5) this.tri(mat, at(L[i], t0), at(L[i + 1], t1), at(L[i + 1], t0), f, nn(a, t0), nn(b, t1), nn(b, t0)); } }
  };
  // a frame along a closed line of points: w across, h proud, facing n (one way, or one for each point)
  Bench.prototype.loop = function (mat, L, w, h, n, open) { const m = L.length; for (let i = 0; i < m - (open ? 1 : 0); i++) this.bar(mat, L[i], L[(i + 1) % m], w, h, Array.isArray(n[0]) ? n[i] : n); };
  function flat(name, color) { const m = new THREE.MeshLambertMaterial({ color: color }); m.name = name; m._shared = true; return m; }

  /* ---- THERE WHILE SOMEBODY IS NEAR. A cockpit and an engine under glass are worth
     their triangles where they can be told from none: four times a second, by the rule
     that hangs the car's whole cabin in place of its light one (playercars.js). */
  const near = (d, was) => CBZ.cabinFar.whole(d * d, was, CBZ.camera), engines = new Map(), pits = new Map();
  function engineFor(H, style, stage) {
    const key = style + stage; if (engines.has(key)) return engines.get(key); const E = CBZ.engineBay, m = E && E.motor ? E.motor(H.engine.kind, stage) : null; if (m) { H.engine.fit(m, m.userData.size); m.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.userData.engineBay = true; } }); } engines.set(key, m); return m;
  }
  function pitFor(H, style, I, who) { const key = style + (who || ""); let p = pits.get(key); if (!p) { p = H.pit(I, who); p.name = "hero_pit"; p.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.geometry._shared = true; } }); pits.set(key, p); } return p; }
  const alive = [];
  function tend(cam) {
    alive.length = 0; const L = CBZ.cityCars || []; for (let i = 0; i < L.length; i++) {
      const c = L[i], g = c && c.group, style = g && g.userData && g.userData.carStyle, H = style && HERO[style]; if (!H || !(H.pit || H.engine)) continue; const v = g.userData.carVisual || g, dx = c.pos.x - cam.x, dy = (c.pos.y || 0) - cam.y, dz = c.pos.z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), F = c._hero || (c._hero = { on: null, stage: -1, well: null });
      if (F.root !== v) { F.root = v; if (H.mine) H.mine(c, v); F.well = null; F.on = null; F.pit = null; if (H.well) v.traverse((o) => { if (o.name === H.well) F.well = o; }); }
      const I = v.userData && v.userData.cabinInfo, sit = !!(H.pit && I) && !c._husk && (c.player || near(d, !!F.pit)); // (on foot beside it: its cabin a piece at a time, and the rest of it when that stands. It was 16 ms in the step he came within ten metres)
      if (sit && !F.pit && !c.player && CBZ.isMobileDevice && CBZ.ensureCabin && !(v.userData && v.userData._cabinBuilt)) { CBZ.ensureCabin(c, true); if (!v.userData._cabinBuilt) { F.wait = true; } else F.wait = false; } else F.wait = false;
      if (F.wait) { /* next time */ } else if (sit && !F.pit) { if (CBZ.isMobileDevice && CBZ.ensureCabin) CBZ.ensureCabin(c); F.pit = pitFor(H, style, I, H.who && H.who(c)).clone(); v.add(F.pit); if (H.near) H.near(F.pit, c, v); } else if (!sit && F.pit) { v.remove(F.pit); F.pit = null; } if (F.pit && H.live && !c.player) H.live(F.pit, c); if (F.pit && (H.sway || H.live && c.player)) alive.push(c);
      if (!H.engine) continue; const E = CBZ.engineBay, open = !!(E && E.get && E.get(c, "rear")), P_ = c._parts, gone = !!(P_ && P_.motor), show = !open && !gone && !c._husk && near(d, !!F.on), st = show && E && E.stageOf ? E.stageOf(c) : -1;
      if (F.well) F.well.visible = !open; if (show && (!F.on || F.stage !== st)) { if (F.on) v.remove(F.on); const m = engineFor(H, style, st); F.on = m ? m.clone() : null; F.stage = st; if (F.on) { F.on.name = "hero_engine"; F.on.userData.engineBay = true; v.add(F.on); } } else if (!show && F.on) { v.remove(F.on); F.on = null; F.stage = -1; }
    }
  }
  let tendT = 0; if (CBZ.onUpdate) CBZ.onUpdate(37.94, function (dt) { for (const c of alive) { const F = c._hero, H = F && F.pit && HERO[c.group && c.group.userData.carStyle]; if (H && H.sway) H.sway(F.pit, c, dt); if (H && H.live) H.live(F.pit, c.player ? c : null); }      // (a clock is right for anybody; whoever drives sees its needles move, not step)
    if ((tendT -= dt) > 0 || !CBZ.camera) return; tendT = 0.25; tend(CBZ.camera.position); });

  /* THE HANDS OF A DIAL A CAR'S OWN FILE DRAWS. Each is a group called hand_ and what it reads: h and m the time (CBZ.clock); fuel, water, oil,
     boost, rpm and speed the car, off the one reading of it (city/cardash.js). Nought stands at his lower left, all of it at his lower right;
     top says where the figures of rpm (thousands) and speed (mph) end. readHands is a hero's live().
     clockHands lays them on a dial at o that looks along n (back at the seats): [length, width, how far off o] each, with a tail behind the pin. */
  function clockHands(G, mat, o, n, tail, two, names) {
    two.forEach(([len, w, off], i) => { const b = new Bench(), g = new THREE.Group(), p = add(o, n, off); b.bar(mat, V(0, -tail, 0), V(0, len, 0), w, 0.0012, [0, 0, 1]); b.hang(g); g.name = "hand_" + (names || ["h", "m"])[i]; g.position.set(p[0], p[1], p[2]); g.rotation.x = Math.atan2(n[1], -n[2]); G.add(g); });      // (no half turn: a clone keeps the turn as a quaternion, and read back that one comes out upside down)
  }
  const PART = {
    fuel: (s) => (s.on ? s.fuel : 0), water: (s) => (s.on ? (s.temp - 40) / 90 : 0), oil: (s) => (s.run ? s.oil * (0.24 + 0.5 * clamp((s.rpm - 600) / 3400, 0, 1)) : 0),
    boost: (s) => (s.run ? 0.76 * s.thr * clamp((s.rpm - 1100) / Math.max(1, s.red * 0.8 - 1100), 0, 1) : 0), rpm: (s, top) => s.rpm / 1000 / (top || 8), speed: (s, top) => s.mph / (top || 160),
  };
  function readHands(pit, car, top) {
    const u = pit.userData; if (!u.handsOf) { u.handsOf = []; pit.traverse((o) => { if (o.name.slice(0, 5) === "hand_") u.handsOf.push(o); }); }
    const H = CBZ.clock.hands(); let s = null;
    for (const g of u.handsOf) {
      const k = g.name.slice(5), f = PART[k]; if (f && !s) s = car && CBZ.carDash ? CBZ.carDash.read(car) : null; if (f && !s) continue;
      const a = f ? clamp(f(s, top && top[k]), 0, 1) * 4.712 - 2.356 : k === "h" ? H.h : H.m; g.rotation.z = f ? g.rotation.z + (a - g.rotation.z) * 0.35 : a;
    }
  }
  // the figures on such a dial: list of { o, r, text }, o the middle of a face that looks aft. They are printed, all on one small sheet
  const prints = new Map();
  function figures(G, name, ink, list) {
    const n = list.length, S = CBZ.isMobileDevice ? 128 : 256; let m = prints.get(name);
    if (!m) {
      const c = document.createElement("canvas"); c.width = S * n; c.height = S; const x = c.getContext("2d"); x.fillStyle = ink; x.textAlign = "center"; x.textBaseline = "middle";
      list.forEach((d, i) => { x.font = "700 " + Math.round(S * 0.085) + "px 'Helvetica Neue', Arial, sans-serif"; d.text.forEach((t, j) => { const a = 2.356 - j / (d.text.length - 1) * 4.712; x.fillText(t, S * (i + 0.5) - Math.sin(a) * S * 0.31, S * 0.5 - Math.cos(a) * S * 0.31); }); x.font = "600 " + Math.round(S * 0.062) + "px 'Helvetica Neue', Arial, sans-serif"; x.fillText(d.what, S * (i + 0.5), S * 0.80); });
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; m = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); m.name = "hero-" + name; m._shared = true; prints.set(name, m);
    }
    const pos = [], nor = [], uv = [], idx = []; list.forEach((d, i) => { const k = i * 4; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(d.o[0] + (0.5 - u) * 2 * d.r, d.o[1] + (v - 0.5) * 2 * d.r, d.o[2]); nor.push(0, 0, -1); uv.push((i + u) / n, v); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const q = new THREE.Mesh(g, m); q.castShadow = false; q.userData.noSeal = true; q.renderOrder = 1; G.add(q);
  }

  CBZ.carBench = { clockHands: clockHands, readHands: readHands, figures: figures, P: P, line: line, lerp: lerp, clamp: clamp, ease: ease, V: V, sub: sub, add: add, cross: cross, dot: dot, unit: unit, mixV: mixV, Bench: Bench, comb: comb, flip: flip, orderRing: orderRing, round: round, seam: seam, strip: strip, pocket: pocket, atY: atY, std: std, flat: flat, dye: dye, chrome: chrome, bright: bright, tone: tone, metal: metal, lacquer: lacquer, matte: matte, phone: PHONE, lens: lensMat, glint: glintMat, tend: tend };
})();
