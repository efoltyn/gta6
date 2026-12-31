/* ============================================================
   city/caratelier.js — WHAT A COACHBUILDER HAS ON TOP OF THE BENCH.

   city/carbench.js makes bars, turned parts and strips that lie on a section. A car
   with a file of its own (city/carcouronne.js, carkanzler.js, carlido.js ...) wants
   edges that curve: a panel with a hole of any shape in a skin of
   any shape, a rod bent along a line, a blade, a pillow. All of it goes into a Bench.

     panel   a flat drawing (ring, holes) laid on a surface at(u, v), cut fine enough
             that it bends with it, and shaded as the surface is
     port    a hole of any shape in the body's side: a lamp, a mouth for air
     rod     a round, oval or half-round bar bent along points
     rail    the same along the body: points are [z, point of the section]
     end     the nose or the tail as one curved skin; mouth: an opening in it; lip: the blade under it; skirt: the one along the sill
     foil    a wing out of profiles
     twoTone a second colour on the shell, behind a line drawn on its side
     mirror, cup, tip, arm   a door mirror; the bowl of a lamp; the end of a pipe; a wheel's spoke, its nut;  jamb: rubber in a door's gap
     fix     the corners of a mesh get the places of a small picture (carbon, turned steel)
     hull    the shape of a car out of a few lines along it
     spline  a curve through [z, v] whose bend never jumps: what a reflection runs along without a kink
     over    the skin seen from above: a point at x, z and which way it faces
     polish  the skin faces along the car as its lines say, not as the nearest corners do: no pleats in what it mirrors
     sign    a disc, a number: a flat drawing laid on the skin
     script  a name in one bent wire, letter by letter

   Metres; +z nose, y from the road, +x left.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.carBench; if (!K || !THREE) return;
  const { P, lerp, clamp, V, sub, add, cross, dot, unit, mixV } = K, thin = K.phone;

  // a smooth line through points of any number of coordinates; t runs 0 .. n - 1 (0 .. n when closed)
  function through(L, t, closed) {
    const n = L.length, at = (i) => (closed ? L[((i % n) + n) % n] : L[clamp(i, 0, n - 1)]);
    const i = Math.min(closed ? n - 1 : n - 2, Math.max(0, Math.floor(t))), u = t - i, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), u2 = u * u, u3 = u2 * u;
    return b.map((q, k) => 0.5 * (2 * q + (c[k] - a[k]) * u + (2 * a[k] - 5 * q + 4 * c[k] - d[k]) * u2 + (3 * q - a[k] - 3 * c[k] + d[k]) * u3));
  }
  // the same line as n + 1 points (n when closed); what is not a number is taken from the point before
  function line(L, n, closed) { const o = [], T = closed ? L.length : L.length - 1; for (let i = 0; i < n + (closed ? 0 : 1); i++) o.push(through(L, i / n * T, closed)); return o; }

  /* PANEL. at([u, v]) is where the drawing's point lies; `out` the side one looks at it from
     (a direction, or one for each place). step: how large a piece stays flat. */
  function split(poly, k, c) {
    const a = [], b = [];
    for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], fp = p[k] - c, fq = q[k] - c; if (fp >= 0) a.push(p); if (fp <= 0) b.push(p); if (fp * fq < 0) { const t = fp / (fp - fq), m = [lerp(p[0], q[0], t), lerp(p[1], q[1], t)]; m[k] = c; a.push(m); b.push(m); } }
    return [a, b];
  }
  function panel(B, mat, ring, holes, at, out, step, nrm) {
    if (!mat) return;
    const v2 = (L) => L.map((q) => new THREE.Vector2(q[0], q[1])), T = THREE.ShapeUtils.triangulateShape(v2(ring), (holes || []).map(v2)), all = ring.concat(...(holes || []));
    const s = (Array.isArray(step) ? step : [step, step]).map((q) => q * (thin ? 3.2 : 1.3)), e = [s[0] * 0.05, s[1] * 0.05], memo = new Map();
    const place = (q) => { const key = Math.round(q[0] * 2e4) + "," + Math.round(q[1] * 2e4); let r = memo.get(key); if (!r) { const p = at(q), a = sub(at([q[0] + e[0], q[1]]), at([q[0] - e[0], q[1]])), b = sub(at([q[0], q[1] + e[1]]), at([q[0], q[1] - e[1]])), o = typeof out === "function" ? out(q, p) : out; let n = nrm ? nrm(q) : unit(cross(a, b)); if (dot(n, o) < 0) n = [-n[0], -n[1], -n[2]]; memo.set(key, r = { p: p, n: n, o: o }); } return r; };
    for (const t of T) {
      let L = [[all[t[0]], all[t[1]], all[t[2]]]];
      for (const k of [0, 1]) { const next = []; for (let poly of L) { let lo = 1e9, hi = -1e9; for (const q of poly) { lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]); } for (let c = Math.floor(lo / s[k]) + 1; c * s[k] < hi - 1e-6; c++) { const r = split(poly, k, c * s[k]); if (r[1].length > 2) next.push(r[1]); poly = r[0]; if (poly.length < 3) break; } if (poly.length > 2) next.push(poly); } L = next; }
      for (const poly of L) for (let i = 1; i + 1 < poly.length; i++) { const a = place(poly[0]), b = place(poly[i]), c = place(poly[i + 1]); if (Math.abs((poly[i][0] - poly[0][0]) * (poly[i + 1][1] - poly[0][1]) - (poly[i][1] - poly[0][1]) * (poly[i + 1][0] - poly[0][0])) < 1e-9) continue; B.tri(mat, a.p, b.p, c.p, a.n, a.n, b.n, c.n); }
    }
  }

  /* A GRID OF POINTS with its own soft normals; round = the second index comes back to its start.
     from(i, j): any point inside of it, there */
  function grid(B, mat, R, round, from) {
    if (!mat) return;
    const n = R.length, m = R[0].length, N = R.map((r, i) => r.map((q, j) => { const a = R[Math.max(0, i - 1)][j], b = R[Math.min(n - 1, i + 1)][j], c = r[round ? (j + m - 1) % m : Math.max(0, j - 1)], d = r[round ? (j + 1) % m : Math.min(m - 1, j + 1)]; let k = cross(sub(b, a), sub(d, c)); const o = sub(q, from(i, j, q)); k = Math.hypot(k[0], k[1], k[2]) < 1e-12 ? unit(o) : unit(k); return dot(k, o) < 0 ? [-k[0], -k[1], -k[2]] : k; }));
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < m - (round ? 0 : 1); j++) { const k = (j + 1) % m, a = R[i][j], b = R[i + 1][j], c = R[i + 1][k], d = R[i][k], q = add(add(N[i][j], N[i + 1][k]), add(N[i + 1][j], N[i][k])), big = (x, y, z) => { const e = cross(sub(y, x), sub(z, x)); return e[0] * e[0] + e[1] * e[1] + e[2] * e[2] > 1e-16; }; if (big(a, b, c)) B.tri(mat, a, b, c, q, N[i][j], N[i + 1][j], N[i + 1][k]); if (big(a, c, d)) B.tri(mat, a, c, d, q, N[i][j], N[i + 1][k], N[i][k]); }
  }

  /* ROD. L: points it is bent through; size: its thickness, [across, up], or a function of 0..1 along it.
     o: { n pieces, k sides, up (which way is up: a direction, or a function of (0..1, point)), closed, half (flat below, for what
     lies on a skin), square (how boxy: 2 round .. 8 a bar with soft edges), caps } */
  // (a phone sees every second point of a line that has many)
  const few = (L, cl) => (!thin || L.length < 7 ? L : L.filter((q, i) => i % 2 === 0 || (!cl && i === L.length - 1)));
  function rod(B, mat, L, size, o) {
    if (!mat) return; o = o || {}; const cl = !!o.closed, n = Math.max(1, Math.round((o.n || L.length * 4) * (thin ? 0.35 : 0.8))), k = thin ? (o.half ? 3 : 4) : Math.min(8, o.k || 8), C = o.raw ? few(L, cl) : line(L, n, cl), N = C.length, pw = 2 / (o.square || 2), S = typeof size === "function" ? size : () => size, rows = [], mids = [];
    for (let i = 0; i < N; i++) {
      const a = C[cl ? (i + N - 1) % N : Math.max(0, i - 1)], b = C[cl ? (i + 1) % N : Math.min(N - 1, i + 1)], d = unit(sub(b, a)), t = i / (cl ? N : N - 1); let u = typeof o.up === "function" ? o.up(t, C[i]) : o.up || [0, 1, 0]; u = unit(sub(u, [d[0] * dot(u, d), d[1] * dot(u, d), d[2] * dot(u, d)])); const s = cross(u, d), z = S(t), w = (Array.isArray(z) ? z[0] : z) / 2, h = (Array.isArray(z) ? z[1] : z) / (o.half ? 1 : 2), r = [];
      const count = o.half ? k + 1 : k; for (let j = 0; j < count; j++) { const q = o.half ? Math.PI * j / k : j / k * 6.28319, c = Math.cos(q), e = Math.sin(q); r.push(add(add(C[i], s, Math.sign(c) * Math.pow(Math.abs(c), pw) * w), u, Math.sign(e) * Math.pow(Math.abs(e), pw) * h)); }
      rows.push(r); mids.push(o.half ? add(C[i], u, -h * 0.2) : C[i]);
    }
    if (cl) { rows.push(rows[0]); mids.push(mids[0]); }
    grid(B, mat, rows, !o.half, (i) => mids[i]);
    if (!cl && !thin && o.caps !== false) for (const e of [0, N - 1]) { const d = unit(sub(C[e], C[e ? e - 1 : 1])), r = rows[e]; for (let j = 0; j + (o.half ? 1 : 0) < r.length; j++) B.tri(mat, C[e], r[j], r[(j + 1) % r.length], d); }
  }

  // where a point [z, t] of the section lies on the body, and which way is out there; the section's corners rounded off for the light
  function skinAt(S, sec, s) {
    const at = (z, t) => { const p = sec(z).pts, i = clamp(Math.floor(t), 0, P.RC - 1), u = t - i, a = p[i], b = p[i + 1], x = lerp(a[0], b[0], u), y = lerp(a[1], b[1], u); return V(s * x, y, z + (S.sweep ? S.sweep(x, z, y) : 0)); };
    const out = (z, t) => { const a = at(z - 0.02, t), b = at(z + 0.02, t), c = at(z, Math.max(3, t - 0.45)), d = at(z, Math.min(P.RC, t + 0.45)), n = unit(cross(sub(b, a), sub(d, c))), q = at(z, t); return dot(n, [q[0], q[1] - 0.45, 0]) < 0 ? [-n[0], -n[1], -n[2]] : n; };
    return { at: at, out: out };
  }
  // which point of the section is y high there, from the sill to the middle of the roof
  function tOf(sec, z, y) { const p = sec(z).pts; for (let i = P.R; i < P.RC; i++) if (y >= p[i][1] && y <= p[i + 1][1]) return i + (y - p[i][1]) / Math.max(1e-6, p[i + 1][1] - p[i][1]); return y < p[P.R][1] ? P.R : P.RC; }
  /* RAIL: a half-round bar on the skin. path: [z, t] points, or [z, null, y] for a height; o as for rod, and lift */
  function rail(B, mat, S, sec, s, path, size, o) {
    o = o || {}; const A = skinAt(S, sec, s), L = path.map((q) => [q[0], q[1] == null ? tOf(sec, q[0], q[2]) : q[1]]), C = line(L, Math.max(2, Math.round((o.n || L.length * 5) * (thin ? 0.45 : 1))), !!o.closed), U = C.map((q) => A.out(q[0], q[1])), pts = C.map((q, i) => add(A.at(q[0], q[1]), U[i], o.lift || -0.001)), n = pts.length;
    rod(B, mat, pts, size, Object.assign({ half: true, k: 6, square: 2.6 }, o, { raw: true, up: (t) => U[Math.min(n - 1, Math.round(t * (o.closed ? n : n - 1)))] }));
  }

  /* AN END OF THE CAR as a curved skin (S.openNose, S.openTail2): (x, t) with t from the lower edge (-90 degrees) to the upper; the skin
     swells by D in the middle and turns into the body's own at the edge. dir: +1 the nose, -1 the tail */
  const HP = Math.PI / 2;
  function end(S, sec, dir, D) { const sweep = S.sweep;
    const z = dir * S.L / 2, p = sec(z).pts, up = [], lo = []; for (let i = P.R; i <= P.RC; i++) up.push(p[i]); up.reverse(); for (const i of [P.C0, P.Lip, P.R]) lo.push(p[i]); const xe = Math.min(p[P.R][0], p[P.F][0]);
    const y = (L, x) => { x = Math.min(Math.abs(x), xe); for (let i = 1; i < L.length; i++) if (x <= L[i][0]) return lerp(L[i - 1][1], L[i][1], (x - L[i - 1][0]) / Math.max(1e-6, L[i][0] - L[i - 1][0])); return L[L.length - 1][1]; }, up2 = up.filter((q, i) => i === 0 || q[0] >= up[i - 1][0]);
    const chord = (L, x) => { x = Math.min(Math.abs(x), xe); for (let i = 1; i < L.length; i++) if (x <= L[i][0]) return lerp(sweep(L[i - 1][0], z), sweep(L[i][0], z), (x - L[i - 1][0]) / Math.max(1e-6, L[i][0] - L[i - 1][0])); return sweep(x, z); };
    const q2 = sec(z - dir * 0.05).pts, up3 = []; for (let i = P.G0; i <= P.RC; i++) up3.push(q2[i]); up3.reverse(); const fall = (x) => { x = Math.min(Math.abs(x), up3[up3.length - 1][0]); return (y(up2, x) - y(up3, x)) / 0.05; }, m0 = (fall(0) + fall(p[P.G0][0] * 0.6)) / 2;
    const yt = (x) => y(up2, x), yb = (x) => y(lo, x), swell = (x) => D * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x) / xe, 3)));
    const at = (q, d) => { const x = q[0], a = yb(x), b = yt(x), c = Math.max(0, Math.cos(q[1])), s = Math.sin(clamp(q[1], -HP, HP)), e = c < 1e-3 ? chord(s > 0 ? up2 : lo, x) : lerp(chord(s > 0 ? up2 : lo, x), sweep(x, z), Math.min(1, c * 2.5)); return V(x, (a + b) / 2 + (b - a) / 2 * s + m0 * swell(x) * c * Math.max(0, s), z + e + dir * (swell(x) * c + (d || 0))); };
    const of = (x, h) => { const a = yb(x), b = yt(x); return [x, Math.asin(clamp((h - (a + b) / 2) / ((b - a) / 2), -1, 1))]; }, on = (x, h, d) => at(of(x, h), d);
    const ring = []; for (const q of lo) ring.push([q[0], -HP]); if (ring[ring.length - 1][0] < xe - 1e-6) ring.push([xe, -HP]); const half = ring.slice(); for (const q of up2.slice().reverse()) if (q[0] <= xe + 1e-6) half.push([q[0], HP]);
    return { at: at, of: of, on: on, yt: yt, yb: yb, xe: xe, ring: half.slice(1).concat(K.flip(half)).filter((q, i, L) => { const a = L[(i || L.length) - 1]; return Math.hypot(q[0] - a[0], q[1] - a[1]) > 1e-6; }) };
  }
  // a mouth in such a skin: its walls, what is at the end of it, a wire mesh, and a rod round its edge
  function mouth(B, E, L, deep, C, o) {
    const m = L.length, edge = L.map((q) => E.on(q[0], q[1])), cx = L.reduce((a, q) => a + q[0], 0) / m, cy = L.reduce((a, q) => a + q[1], 0) / m, dir = Math.sign(edge[0][2]), back = L.map((q, i) => V(lerp(cx, q[0], 0.90), lerp(cy, q[1], 0.90), edge[i][2] - dir * deep)), c = back.reduce((a, q) => add(a, q, 1 / m), [0, 0, 0]);
    B.wall(o.wall || C.dark, edge, back, V(c[0], c[1], c[2] + dir * deep * 0.5)); for (let i = 0; i < m; i++) B.tri(C.deep, c, back[i], back[(i + 1) % m], [0, 0, dir]);
    if (o.cell) K.comb(B, C.rib, L.map((q) => [lerp(cx, q[0], 0.97), lerp(cy, q[1], 0.97)]), o.cell * (thin ? 2.4 : 1), o.wire || 0.0042, (q) => { const e = E.on(q[0], q[1]); return V(e[0], e[1], e[2] - dir * (o.sunk || 0.045)); }, 0, [0, 0, dir]);
    if (o.rim) rod(B, o.rim, edge, o.w || 0.014, { closed: true, raw: true, k: o.k || 8, up: [0, 0, dir] });
    return { edge: edge, c: c };
  }
  /* PORT: a hole of any shape in the body. H: the cells S.holes left out there (b0..b1, z0..z1); ring: its edge, [z, v], v from 0 to 1
     across those cells as a tape measure would lie. What of the cells is outside the ring is skin again; its walls go `deep` in to a
     floor a little smaller. Gives back on(z, v, d): the place d over the skin there (less than nothing: in the hole), out, edge */
  function port(B, S, sec, s, H, ring, paint, m, deep) {
    const W = skinAt(S, sec, s), t0 = H.b0, t1 = H.b1 + 1, tv = (z, v) => { const p = sec(z).pts, l = [0]; for (let i = t0; i < t1; i++) l.push(l[l.length - 1] + Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1])); const want = clamp(v, 0, 1) * l[l.length - 1]; for (let i = 0; i + 1 < l.length; i++) if (want <= l[i + 1] + 1e-9) return t0 + i + (want - l[i]) / Math.max(1e-9, l[i + 1] - l[i]); return t1; };
    let R = []; const pts = ring.map((q) => [q[0], tv(q[0], q[1])]); pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], up = b[1] > a[1], C = []; R.push(a); for (let k = t0 + 1; k < t1; k++) { const u = (k - a[1]) / (b[1] - a[1]); if (Math.abs(b[1] - a[1]) > 1e-9 && u > 0.02 && u < 0.98) C.push([lerp(a[0], b[0], u), k]); } if (!up) C.reverse(); R.push(...C); });
    const zc = (H.z0 + H.z1) / 2, out = W.out(zc, tv(zc, 0.5)), box = [[H.z0, t0], [H.z1, t0], [H.z1, t1], [H.z0, t1]];
    panel(B, paint, box, [R], (q) => W.at(q[0], q[1]), out, [0.055, 1 / (thin ? 3.2 : 1.3)], (q) => W.out(q[0], q[1]));
    const edge = R.map((q) => W.at(q[0], q[1])); let c = [0, 0, 0]; for (const e of edge) c = add(c, e, 1 / edge.length); const low = edge.map((e) => add(mixV(e, c, 0.10), out, -deep)), f = low.reduce((a, q) => add(a, q, 1 / low.length), [0, 0, 0]);
    B.wall(m.wall, edge, low, add(c, out, -deep / 2)); for (let i = 0; i < low.length; i++) B.tri(m.floor, f, low[i], low[(i + 1) % low.length], out);
    if (m.lens) panel(B, m.lens, R, null, (q) => W.at(q[0], q[1]), out, [0.07, 1 / 1.3], (q) => W.out(q[0], q[1])); if (m.rim) rod(B, m.rim, edge, m.w || 0.008, { closed: true, raw: true, k: 5, up: out });
    return { out: out, c: c, edge: edge, on: (z, v, d) => add(W.at(z, tv(z, v)), out, d || 0) };
  }
  /* THE LIP: a blade under the whole nose from arch to arch, a hand deep in the middle, a thread of another stuff
     in its edge. mid, side: how far it stands out there; wide: at the arch; up: how far its ends turn up */
  function lip(B, S, sec, mat, edge, o) {
    const zN = S.L / 2, zA = S.axles[0] + S.wheelR + S.archGap + 0.05, L = [], X = sec(zN).pts[P.Lip][0]; for (const k of thin ? [0, 0.55, 0.94] : [0, 0.25, 0.5, 0.75, 0.94]) { const x = X * k; L.push([x, zN + S.sweep(x, zN), S.yB + S.noseLift, lerp(o.mid, o.side, k), k * 0.40]); }
    for (let i = 0; i < 6; i += thin ? 2.5 : 1) { const t = i / 5, z = lerp(zN, zA, t), p = sec(z).pts, x = p[P.Lip][0] + 0.02; L.push([x, z + S.sweep(x, z), p[P.C0][1] + (o.up || 0) * t * t, lerp(o.side, o.wide, t), 0.70 + 0.55 * t]); }
    const all = L.slice(1).reverse().map((q) => [-q[0], q[1], q[2], q[3], -q[4]]).concat(L), R = all.map((q) => { const n = [Math.sin(q[4]), 0, Math.cos(q[4])], c = V(q[0], q[2] - 0.004, q[1]), e = q[3], t = o.thick || 0.013; return [add(c, n, -0.09), add(add(c, n, e - 0.004), [0, 0.001, 0]), add(add(c, n, e), [0, -t / 2, 0]), add(add(c, n, e - 0.004), [0, -t, 0]), add(add(c, n, -0.09), [0, -t, 0])]; });
    for (const [a, b, d] of [[0, 1, 1], [1, 3, 0], [3, 4, -1]]) if (d >= 0 || !thin) B.skin(mat, R.map((r) => r.slice(a, b + 1)), (q) => [d ? 0 : q[0], d, d ? 0 : 1]); if (!thin) rod(B, edge, R.slice(2, -2).map((r) => add(mixV(r[0], r[1], 0.93), [0, 0.003, 0])), 0.0045, { n: 30, k: 4 });
  }

  /* THE SKIRT between the wheels: a shelf that comes out toward the rear one, from a to b metres, its last foot turned
     up by o.up; o.at: the point of the section it hangs from; o.edge: a thread of another stuff along it */
  function skirt(B, S, sec, s, mat, a, b, o) {
    o = o || {}; const z0 = S.axles[0] - S.wheelR - 0.060, z1 = S.axles[1] + S.wheelR + 0.060, i = o.at == null ? P.Lip : o.at, n = thin ? 3 : 10, R = [];
    for (let k = 0; k <= n; k++) { const t = k / n, z = lerp(z0, z1, t), p = sec(z).pts, x = p[i][0], y = p[P.C0][1] + 0.004, w = lerp(a, b, t * t * (3 - 2 * t)), u = (o.up || 0) * Math.pow(Math.max(0, (t - 0.80) / 0.20), 2); R.push([V(s * (x - 0.05), y, z), V(s * (x + w - 0.005), y + u, z), V(s * (x + w), y + u + 0.008, z), V(s * (x + w - 0.007), y + u + 0.017, z), V(s * (x - 0.002), y + 0.046, z)]); }
    B.skin(mat, R, (q) => [s * 0.6, q[1] > sec(q[2]).pts[P.C0][1] + 0.012 ? 1 : -1, 0]); if (o.edge && !thin) rod(B, o.edge, R.map((r) => r[2]), 0.0060, { raw: true, k: 5 });
  }

  /* FOIL: a wing. secs: [{ o: its leading edge, c: how deep it is, t: how thick, a: how it is tilted (radians, tail up), up }] from
     tip to tip; the profile is flat below. */
  function foil(B, top, low, secs, k) {
    k = thin ? 4 : k || 7; const X = []; for (let i = 0; i <= k; i++) X.push((1 - Math.cos(Math.PI * i / k)) / 2);
    const th = (x) => 5 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x), make = (side) => secs.map((q) => X.map((x) => { const y = th(x) * q.t * (side > 0 ? 1 : -0.35) + (side > 0 ? 0 : 0) + (q.camber || 0) * x * x, c = Math.cos(q.a || 0), n = Math.sin(q.a || 0), z = -x * q.c; return add(q.o, [0, y * c - z * n, z * c + y * n]); }));
    const A = make(1), D = make(-1); grid(B, top, A, false, (i, j, q) => [q[0], q[1] - 1, q[2] - (j === 0 ? 0.4 : 0)]); grid(B, low, D, false, (i, j, q) => [q[0], q[1] + 1, q[2]]);
    for (const e of [0, secs.length - 1]) for (let j = 0; j < k; j++) B.quad(low, A[e][j], A[e][j + 1], D[e][j + 1], D[e][j], [e ? secs[e].o[0] - secs[0].o[0] : secs[0].o[0] - secs[secs.length - 1].o[0], 0, 0]);
    for (let e = 0; e + 1 < secs.length; e++) B.quad(low, A[e][k], A[e + 1][k], D[e + 1][k], D[e][k], [0, 0, -1]);
  }


  /* TWO COLOURS. What of the painted shell lies on the far side of a line gets another coat: f(x, y, z) > 0. The cut runs
     through the triangles, so the edge is as smooth as the line. */
  function twoTone(root, f, mat) {
    for (const m of root.children.slice()) {
      if (!m.isMesh || !m.userData.loftShell || !m.userData.paintZone) continue; const g = m.geometry, p = g.attributes.position.array, n = g.attributes.normal.array, keep = [[], []], far = [[], []];
      const put = (T, poly) => { for (let i = 1; i + 1 < poly.length; i++) for (const q of [poly[0], poly[i], poly[i + 1]]) { T[0].push(q[0], q[1], q[2]); T[1].push(q[3], q[4], q[5]); } };
      for (let t = 0; t < p.length; t += 9) {
        const v = [0, 3, 6].map((k) => { const q = [p[t + k], p[t + k + 1], p[t + k + 2], n[t + k], n[t + k + 1], n[t + k + 2]]; q.f = f(q[0], q[1], q[2]); return q; }), s = v.filter((q) => q.f > 0).length;
        if (!s || s === 3) { put(s ? far : keep, v); continue; } const a = [], b = []; for (let i = 0; i < 3; i++) { const q = v[i], r = v[(i + 1) % 3]; (q.f > 0 ? a : b).push(q); if ((q.f > 0) !== (r.f > 0)) { const u = q.f / (q.f - r.f), w = q.map((x, k) => lerp(x, r[k], u)); a.push(w); b.push(w); } } put(far, a); put(keep, b);
      }
      const make = (T) => { const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(T[0], 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(T[1], 3)); G.computeBoundingSphere(); G._shared = true; return G; };
      if (!far[0].length) continue; m.geometry = make(keep); const M = mat.dye ? mat.of : mat, G = make(far), q = new THREE.Mesh(G, M); if (mat.dye) { const c = new Float32Array(far[0].length); for (let i = 0; i < c.length; i++) c[i] = mat.dye[i % 3]; G.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
      q.castShadow = false; q.userData.noSeal = true; q.userData.loftShell = true; q.userData.bodyZone = m.userData.paintZone; root.add(q);
    }
  }
  // stations between the loft's own on each wheel's circle: an arch without corners
  function arches(S) { const R = S.wheelR + S.archGap, t = Math.asin(clamp((S.yB - S.wheelR) / R, -0.99, 0.99)), o = []; for (const z of S.axles) for (let i = 1; i < 9; i++) o.push(z + R * Math.cos(t + (Math.PI - 2 * t) * (i + 0.5) / 10)); return o; }
  // how far (y, z) lies outside a closed line on the car's side: more than nothing outside, less inside
  function outside(L) {
    return (z, y) => { let c = false, d = 1e9; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = L[i], b = L[j], u = b[0] - a[0], v = b[1] - a[1], t = clamp(((z - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1), 0, 1); d = Math.min(d, Math.hypot(z - a[0] - t * u, y - a[1] - t * v)); if ((a[1] > y) !== (b[1] > y) && z < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c ? -d : d; };
  }

  /* CARBON AND TURNED STEEL. Two small pictures; a material of its own each, so only where one stands close enough to
     see a thread. On a phone it is what the bench has. */
  const pics = new Map();
  function picture(name, size, tile, draw, o) {
    let m = pics.get(name); if (m) return m; const c = document.createElement("canvas"); c.width = c.height = size; draw(c.getContext("2d"), size);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; m = new THREE.MeshStandardMaterial(Object.assign({ map: t, color: 0xffffff, envMapIntensity: 1.0 }, o)); m.name = "hero-" + name; m._shared = true; if (tile) m.userData.tile = tile; if (CBZ.ENV) m.envMap = CBZ.ENV; else if (CBZ.pbrTwins) CBZ.pbrTwins.push(m); if (CBZ.envGrade) CBZ.envGrade(m); pics.set(name, m); return m;
  }
  // two over, two under
  const carbon = (room) => (thin ? K.lacquer(0x0e0f12) : picture(room ? "carbon-room" : "carbon", 64, 0.030, (g, n) => { const q = n / 8; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const warp = ((x + y) & 3) < 2, G = warp ? g.createLinearGradient(x * q, 0, (x + 1) * q, 0) : g.createLinearGradient(0, y * q, 0, (y + 1) * q), a = warp ? ["#202226", "#34373d", "#1c1e22"] : ["#0b0c0e", "#16181b", "#090a0c"]; G.addColorStop(0, a[0]); G.addColorStop(0.5, a[1]); G.addColorStop(1, a[2]); g.fillStyle = G; g.fillRect(x * q, y * q, q, q); } }, room ? { roughness: 0.30, metalness: 0.2, color: 0x6e7278, envMapIntensity: 0.30 } : { roughness: 0.20, metalness: 0.35 }));      // (room: under a roof, where less of the sky is in it)
  // a brush of steel set down again and again, each round half over the last
  const turned = () => (thin ? K.metal(0xa9adb2) : picture("turned", 256, 0.088, (g, n) => {
    g.fillStyle = "#8d9196"; g.fillRect(0, 0, n, n); const N = 4, d = n / N;
    for (let y = -1; y <= N; y++) for (let x = -1; x <= N; x++) { const cx = (x + (y & 1 ? 0.5 : 0) + 0.5) * d, cy = (y + 0.5) * d, r = d * 0.66; g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.clip(); for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832, l = 0.5 + 0.5 * Math.pow(Math.abs(Math.sin(a * 2 + 0.6)), 1.6); g.fillStyle = "rgb(" + [l * 214 + 24, l * 217 + 26, l * 221 + 30].map(Math.round).join(",") + ")"; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, a, a + 0.15); g.fill(); } g.lineWidth = 1; for (let i = 1; i < 7; i++) { g.strokeStyle = i & 1 ? "rgba(255,255,255,0.20)" : "rgba(20,22,26,0.22)"; g.beginPath(); g.arc(cx, cy, r * i / 7, 0, 6.2832); g.stroke(); } g.strokeStyle = "rgba(20,22,26,0.55)"; g.beginPath(); g.arc(cx, cy, r - 0.5, 0, 6.2832); g.stroke(); g.restore(); }
  }, { roughness: 0.34, metalness: 0.55, envMapIntensity: 0.9 }));
  /* the places of a picture on everything of its material in a group: laid on along whichever axis a face looks most */
  function fix(g) {
    g.traverse((o) => { const tile = o.isMesh && o.material && o.material.userData && o.material.userData.tile; if (!tile || o.geometry.attributes.uv) return; const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, u = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i += 3) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += n.getX(i + k); y += n.getY(i + k); z += n.getZ(i + k); } x = Math.abs(x); y = Math.abs(y); z = Math.abs(z); for (let k = i; k < i + 3; k++) { const a = p.getX(k), b = p.getY(k), c = p.getZ(k), q = x > y && x > z ? [c, b] : y > z ? [a, c] : [a, b]; u[k * 2] = q[0] / tile; u[k * 2 + 1] = q[1] / tile; } }
      o.geometry.setAttribute("uv", new THREE.BufferAttribute(u, 2)); });
    return g;
  }

  // two wipers at rest on the foot of the glass, one after the other: a blade that lies on it, an arm down to its nut in the grille (S.wipers = false: not the common ones)
  function wipers(B, S, sec, mat) {
    const z = S.zCowl, p = sec(z - 0.05).pts, tx = (x) => { for (let i = P.G1; i < P.RC; i++) if (p[i + 1][0] <= x) return i + (p[i][0] - x) / Math.max(1e-6, p[i][0] - p[i + 1][0]); return P.RC; }, W = p[P.G1][0], on = (x, d) => { const s = x < 0 ? -1 : 1, K_ = skinAt(S, sec, s), t = tx(Math.abs(x)); return [K_.at(z - d, t), K_.out(z - d, t)]; };
    for (const [a, b] of [[-0.90, -0.02], [0.06, 0.90]]) {
      const L = [], m = thin ? 3 : 8; for (let i = 0; i <= m; i++) { const x = lerp(a, b, i / m) * W, q = on(x, 0.034 + 0.030 * (1 - Math.pow(x / W, 2)) * (i / m)); L.push(add(q[0], q[1], 0.006)); } rod(B, mat, L, [0.010, 0.014], { raw: true, k: 4, up: [0, 0.7, 0.7] });
      const n = on(lerp(a, b, 0.02) * W, -0.016), h = L[Math.round(m * 0.5)], q = on(lerp(a, b, 0.26) * W, 0.020); B.lathe(mat, n[0], n[1], [[0.014, -0.004], [0.014, 0.010], [0.008, 0.014], [0, 0.014]], thin ? 6 : 10); rod(B, mat, [add(n[0], n[1], 0.010), add(q[0], q[1], 0.013), add(h, q[1], 0.008)], [0.014, 0.007], { n: 6, k: 4, up: q[1] });
    }
  }

  /* A DOOR MIRROR: a shell, an arm it stands on, a glass set back in a dark edge. o: { s side, foot where the arm leaves the
     body, at the middle of the glass, w h d half as wide, half as high, how deep, e how boxy (1 an egg, 0.5 a box), taper how
     much lower its outer end is, yaw how far that end stands forward }; m: { shell arm glass edge lamp } */
  function mirror(B, m, o) {
    const s = o.s, k = thin ? 8 : 16, e = o.e || 0.7, c = o.at, D = thin ? [[0, 0.95], [0.30, 1], [0.78, 0.68], [1, 0]] : [[0, 0.95], [0.06, 0.992], [0.36, 0.96], [0.68, 0.78], [0.88, 0.52], [0.97, 0.26], [1, 0]];
    const at = (j, d, q) => { const a = j / k * 6.28319, x = Math.cos(a), y = Math.sin(a), X = Math.sign(x) * Math.pow(Math.abs(x), e), Y = Math.sign(y) * Math.pow(Math.abs(y), e); return V(c[0] + s * (X * o.w * q - d * o.d * 0.10), c[1] + Y * o.h * q * (1 - (o.taper || 0) * X) + X * q * o.h * (o.rise || 0), c[2] + d * o.d + X * q * o.w * (o.yaw || 0)); }, R = D.map(([d, q]) => { const L = []; for (let j = 0; j < k; j++) L.push(at(j, d, q)); return L; });
    grid(B, m.shell, R, true, (i) => V(c[0], c[1], c[2] + Math.min(0.72, D[i][0]) * o.d));
    const edge = R[0], lip = edge.map((q, j) => add(at(j, 0, 0.86), [0, 0, 0.007])), mid = V(c[0], c[1], c[2] + 0.007); for (let j = 0; j < k; j++) { const n = (j + 1) % k; if (!thin) B.quad(m.edge, edge[j], edge[n], lip[n], lip[j], [0, 0, -1]); const a = thin ? edge : lip; B.tri(m.glass, mid, a[j], a[n], [0, 0, -1]); }
    const f = o.foot, i = V(c[0] - s * o.w * 0.62, c[1] - o.h * 0.72, c[2] + o.d * 0.42); rod(B, m.arm, [f, add(mixV(f, i, 0.5), [s * 0.012, -0.010, 0]), i, add(i, [s * 0.05, 0.012, 0])], (t) => [lerp(o.arm || 0.060, (o.arm || 0.060) * 0.66, t), 0.016], { n: 7, k: 6, square: 3 });
    if (m.lamp && !thin) { const L = []; for (let i = 1; i < 5; i++) L.push(at(k - 0.9, D[i][0], D[i][1])); rod(B, m.lamp, L, [0.0065, 0.0045], { n: 12, k: 5, up: (t) => [s * (1 - t * 0.7), 0, t], caps: false }); }
  }
  /* A WHEEL'S SPOKE for a car's own wheel.draw(k): bent through points [r, angle, y, width], with a ridge down its face.
     o: { t how thick, ridge, face, side: [colour, channel], back } */
  function arm(k, L, o) {
    if (thin && L.length > 2) L = [L[0], L[L.length - 1]]; const c = L.map((q) => [q[0] * Math.cos(q[1]), q[0] * Math.sin(q[1])]), h = thin ? 0 : o.ridge || 0;
    const R = L.map((q, i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(L.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l * q[3] / 2, (b[0] - a[0]) / l * q[3] / 2], p = (u, y) => [c[i][0] + n[0] * u, y, c[i][1] + n[1] * u]; return { n: n, p: [p(-1, q[2] - o.t), p(-1, q[2]), p(0, q[2] + h), p(1, q[2]), p(1, q[2] - o.t)] }; }), f = o.face, s = o.side || f;
    for (let i = 0; i + 1 < R.length; i++) { const a = R[i].p, b = R[i + 1].p, n = R[i].n, l = Math.hypot(n[0], n[1]) || 1, m = [n[0] / l, 0, n[1] / l], w = [-m[0], 0, -m[2]], q = (j, e, to, z) => k.acc.quadFlat(a[j], b[j], b[e], a[e], to, z[0], z[1]); q(0, 1, w, s); if (h) { q(1, 2, [w[0] * 0.3, 1, w[2] * 0.3], f); q(2, 3, [m[0] * 0.3, 1, m[2] * 0.3], f); } else q(1, 3, [0, 1, 0], f); q(3, 4, m, s); if (o.back) q(0, 4, [0, -1, 0], s); }
  }
  // one nut in the middle of a wheel: six flats, a hollow in it, a ring under it
  function nut(k, col) { const { acc, rHub: r, yH: y, lathe, pt, COL, CH } = k; if (!thin) lathe(acc, [pt(r * 0.80, y + 0.004, COL.face, CH.face), pt(r * 0.78, y + 0.012, COL.face, CH.face), pt(r * 0.66, y + 0.012, COL.face, CH.face, true)], 24); lathe(acc, [pt(r * 0.62, y + 0.004, col, CH.gloss), pt(r * 0.60, y + 0.034, col, CH.gloss, true), pt(r * 0.42, y + 0.039, col, CH.gloss, true), pt(r * 0.36, y + 0.024, COL.pocket, CH.pocket, true), pt(0, y + 0.024, COL.pocket, CH.pocket)], 6, { smooth: false }); }
  /* A LAMP'S CUP: a ring, a stepped bowl turned out of one piece, a ball of glass at the bottom that gives the light.
     o its mouth, look where it shines, r, deep; m: { bright dark lit } */
  function cup(B, m, o, look, r, deep, k) {
    k = thin ? 8 : k || 24; const d = deep; if (thin) { B.lathe(m.bright, o, look, [[r * 1.10, -0.010], [r * 1.04, 0.003], [r * 0.66, -d * 0.5]], k); B.disc(m.lit, add(o, unit(look), -d * 0.5), look, r * 0.70, k, d * 0.42); return; }
    B.lathe(m.bright, o, look, [[r * 1.11, -0.014], [r * 1.10, 0.001], [r * 1.05, 0.0045], [r * 0.99, 0.001], [r * 0.94, -d * 0.34]], k); B.lathe(m.dark, o, look, [[r * 0.94, -d * 0.34], [r * 0.86, -d * 0.36]], k); B.lathe(m.bright, o, look, [[r * 0.86, -d * 0.36], [r * 0.72, -d * 0.86], [r * 0.60, -d]], k);
    B.lathe(m.lit, o, look, [[r * 0.60, -d], [r * 0.565, -d * 0.72], [r * 0.44, -d * 0.44], [r * 0.24, -d * 0.29], [0, -d * 0.24]], k);
  }
  /* A PIPE'S END: rolled over at the lip, a wall one can see, dark a way in. rx, ry; e as for the mirror; o its mouth, out the way it points */
  function tip(B, m, o, out, rx, ry, len, e, k) {
    k = thin ? 8 : k || 24; e = e || 1; const n = unit(out), sd = unit(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)), up = cross(n, sd), t = Math.min(0.0085, rx * 0.16), ring = (q, d) => { const L = []; for (let j = 0; j < k; j++) { const a = j / k * 6.28319, x = Math.cos(a), y = Math.sin(a); L.push(add(add(add(o, sd, Math.sign(x) * Math.pow(Math.abs(x), e) * (rx - q)), up, Math.sign(y) * Math.pow(Math.abs(y), e) * (ry - q)), n, d)); } return L; };
    const P2 = thin ? [[0, -len], [0, 0], [t * 1.8, -len * 0.5]] : [[0, -len], [0, -0.006], [t * 0.15, -0.0015], [t * 0.5, 0], [t * 0.85, -0.0015], [t, -0.006], [t * 1.5, -len * 0.7]], half = ring(t * 0.5, 0); grid(B, m.bright, P2.map((q) => ring(q[0], q[1])), true, (i, j) => add(half[j], n, Math.min(-0.006, P2[i][1])));
    const d = P2[P2.length - 1], L = ring(d[0] - 0.001, d[1] + 0.001), c = add(o, n, d[1] + 0.001); for (let j = 0; j < k; j++) B.tri(m.deep, c, L[j], L[(j + 1) % k], n);
  }
  // a thread of dark rubber in the gap of a door at z: without it the crack has the colour of the room
  function jamb(B, S, sec, s, z, mat, t0, t1) {
    t0 = t0 == null ? P.R : t0; t1 = t1 == null ? P.G0 : t1; const A = skinAt(S, sec, s), n = Math.max(1, Math.round((t1 - t0) * (thin ? 1 : 2))), L = []; for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n), o = A.out(z, t); L.push([add(A.at(z - 0.0042, t), o, 0.0022), add(A.at(z + 0.0042, t), o, 0.0022), o]); }
    for (let i = 0; i < n; i++) B.quad(mat, L[i][0], L[i][1], L[i + 1][1], L[i + 1][0], L[i][2]);
  }

  function spline(k) {
    const n = k.length, h = [], c = new Array(n).fill(0), u = [0], w = [0]; k = k.slice().sort((a, b) => a[0] - b[0]); for (let i = 0; i + 1 < n; i++) h.push(k[i + 1][0] - k[i][0]);
    for (let i = 1; i + 1 < n; i++) { const l = 2 * (h[i - 1] + h[i]) - h[i - 1] * u[i - 1]; u[i] = h[i] / l; w[i] = (3 * ((k[i + 1][1] - k[i][1]) / h[i] - (k[i][1] - k[i - 1][1]) / h[i - 1]) - h[i - 1] * w[i - 1]) / l; }
    for (let i = n - 2; i > 0; i--) c[i] = w[i] - u[i] * c[i + 1];
    return function (z) { if (z <= k[0][0]) return k[0][1]; if (z >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (z > k[i + 1][0]) i++; const d = z - k[i][0], b = (k[i + 1][1] - k[i][1]) / h[i] - h[i] * (2 * c[i] + c[i + 1]) / 3; return k[i][1] + d * (b + d * (c[i] + d * (c[i + 1] - c[i]) / (3 * h[i]))); };
  }
  function over(S, sec) {
    const at = (x, z) => { const y = CBZ.carBody.upperY(sec(z), Math.abs(x)); return V(x, y, z + (S.sweep ? S.sweep(x, z, y) : 0)); }, out = (x, z) => { const n = unit(cross(sub(at(x, z + 0.02), at(x, z - 0.02)), sub(at(x + 0.02, z), at(x - 0.02, z)))); return n[1] < 0 ? [-n[0], -n[1], -n[2]] : n; };
    return { at: (x, z, h) => (h ? add(at(x, z), out(x, z), h) : at(x, z)), out: out };
  }
  /* HULL: a sculpt (city/carbody.js) out of lines along the car. sill, low, hip, sho: its half widths from the road up;
     yLow, yHip: how high the middle two lie; inn: how far the edge of hood and glass lies inside the shoulder; rise: how much
     higher the shoulder stands than that edge; vale, crown: how deep the hood sinks beside it and how high its middle
     comes up again. tuck: from here on forward the chin draws in; hood: where the hood begins; nar: how much the roof tapers aft; flush: behind here no
     rubber lies between glass and shoulder */
  function hull(F) {
    return function (z, p, q) {
      const free = 1 - q.a, flat = 1 - q.g, ease = K.ease, top = q.ye + F.rise(z); p[P.Lip][0] = F.sill(z) - 0.045 * free - 0.012; p[P.R][0] = F.sill(z) - 0.012 * free; p[P.F][0] = F.low(z); p[P.M][0] = F.hip(z); p[P.S][0] = F.sho(z);
      if (z > F.tuck) p[P.R][1] = lerp(p[P.R][1], p[P.Lip][1] + 0.045, ease((z - F.tuck) / 0.15) * free);
      p[P.S][1] = top; p[P.F][1] = Math.max(F.yLow(z), p[P.R][1] + 0.02); p[P.M][1] = clamp(F.yHip(z), p[P.F][1] + 0.02, top - 0.03);
      if (q.a > 0) { const b = p[P.Lip][1], t = [0.014, 0.030, 0.048, 0.070]; p[P.R][1] = lerp(p[P.R][1], b + t[0], q.a); for (let i = 1; i < 4; i++) p[P.R + i][1] = Math.max(p[P.R + i][1], b + t[i]); }
      const g0 = F.sho(z) - F.inn(z), k = g0 / Math.max(0.2, p[P.G0][0]) * (1 - (F.nar || 0) * ease((0.05 - z) / 1.9) * q.g); p[P.G0][0] = g0; for (let i = P.G0b; i <= P.R2; i++) p[i][0] *= k; p[P.G0b][0] = g0 - 0.008; if (z < F.flush) { p[P.G0b][0] = g0 - 0.001; p[P.G0b][1] = q.ye + 0.001; }
      if (z > F.hood && flat > 0) { const v = F.vale(z) * flat, c = F.crown(z), X = [[0.84, 0.35], [0.62, 0.90], [0.34, 1.0], [0, 0.72]]; for (let i = 0; i < 4; i++) { const o = p[P.G1 + i]; o[0] = lerp(o[0], g0 * X[i][0], flat); o[1] = q.ye + (0.010 + c * (1 - X[i][0] * X[i][0])) * flat - v * X[i][1] + (o[1] - q.ye) * q.g; } p[P.G0b][0] = lerp(p[P.G0b][0], g0 - 0.030, flat); p[P.G0b][1] = lerp(p[P.G0b][1], q.ye + 0.006 - v * 0.10, flat); }
    };
  }
  // a row: the section's points x, y, x, y ... and after them those of the sections 2 cm behind and ahead. How its side k faces, and how long it is
  const NR = (P.RC + 1) * 2, faceOf = (r, k) => Math.atan2(r[2 * k] - r[2 * k + 2], r[2 * k + 3] - r[2 * k + 1]), wideOf = (r, k) => Math.hypot(r[2 * k] - r[2 * k + 2], r[2 * k + 3] - r[2 * k + 1]);
  function polish(root, S, sec) {
    const rows = new Map(); let pts;
    const lay = (r, z, o) => { pts = sec(z, pts).pts; for (let i = 0; i <= P.RC; i++) { r[o++] = pts[i][0]; r[o++] = pts[i][1]; } };
    const row = (z) => { const k = Math.round(z * 2000); let r = rows.get(k); if (!r) { rows.set(k, r = new Array(NR * 3)); lay(r, z, 0); lay(r, z - 0.02, NR); lay(r, z + 0.02, NR * 2); } return r; }, sw = S.sweep || (() => 0);
    root.traverse((m) => {
      const g = m.geometry; if (!m.isMesh || !(m.userData.loftShell || m.userData.paintZone) || g._polished) return; g._polished = true;
      const p = g.attributes.position.array, n = g.attributes.normal.array, o = m.parent === root ? [0, 0, 0] : [m.parent.position.x, m.parent.position.y, m.parent.position.z];
      for (let i = 0; i < p.length; i += 3) {
        if (Math.abs(n[i + 2]) > 0.75) continue; const x = Math.abs(p[i] + o[0]), y = p[i + 1] + o[1], z1 = p[i + 2] + o[2], z = z1 - sw(x, z1, y), r = row(z); let best = 1e9, at = 0, u = 0;
        for (let k = P.R; k < P.RC; k++) { const ax = r[2 * k], ay = r[2 * k + 1], dx = r[2 * k + 2] - ax, dy = r[2 * k + 3] - ay, l = dx * dx + dy * dy || 1e-9, t = clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1), ex = ax + dx * t - x, ey = ay + dy * t - y; if (ex * ex + ey * ey > best * best) continue; const d = Math.hypot(ex, ey); if (d < best - 1e-6) { best = d; at = k; u = t; } }
        if (best > 0.02) continue; const b = NR + 2 * at, c = b + NR, dx = (lerp(r[c], r[c + 2], u) - lerp(r[b], r[b + 2], u)) / 0.04, dy = (lerp(r[c + 1], r[c + 3], u) - lerp(r[b + 1], r[b + 3], u)) / 0.04; if (Math.abs(dx) > 1 || Math.abs(dy) > 1.4) continue;
        const j = u > 0.98 ? at + 1 : u < 0.02 ? at : -1;
        // round the car: at a corner of the section the mean of the two sides, or one of them where it is meant to be sharp
        if (j > P.R && j < P.RC) {
          const sg = p[i] + o[0] < 0 ? -1 : 1, lo = faceOf(r, j - 1), hi = faceOf(r, j), is = Math.atan2(n[i + 1], n[i] * sg), l0 = wideOf(r, j - 1), l1 = wideOf(r, j);
          if (z < S.even && j >= P.S && j <= P.G0b) {                            // (S.even: from here back the glasshouse grows out of the shoulder without an edge)
            const e0 = j === P.S ? 6 : 7, e1 = j === P.S ? 7 : 9, w0 = wideOf(r, e0), w1 = wideOf(r, e1), w = (faceOf(r, e0) * w0 + faceOf(r, e1) * w1) / (w0 + w1 + 1e-6); n[i] = Math.cos(w) * sg; n[i + 1] = Math.sin(w);
          } else if (l0 > 1e-4 && l1 > 1e-4 && Math.abs(hi - lo) < 1.6 && is > Math.min(lo, hi) - 0.1 && is < Math.max(lo, hi) + 0.1) { const f = Math.abs(hi - lo) < 1e-3 ? 0.5 : (is - lo) / (hi - lo), w = f < 0.06 ? lo : f > 0.94 ? hi : (lo * l0 + hi * l1) / (l0 + l1); n[i] = Math.cos(w) * sg; n[i + 1] = Math.sin(w); }
        }
        else if (j === P.RC && n[i + 1] > 0.8) n[i] = 0;                        // (no ridge down the middle)
        const dz = 1 + (sw(x + dx * 0.02, z + 0.02, y + dy * 0.02) - sw(x - dx * 0.02, z - 0.02, y - dy * 0.02)) / 0.04, sx = p[i] + o[0] < 0 ? -1 : 1, nz = -(n[i] * sx * dx + n[i + 1] * dy) / dz, l = Math.hypot(n[i], n[i + 1], nz); if (l < 0.2) continue; n[i] /= l; n[i + 1] /= l; n[i + 2] = nz / l;
      }
      g.attributes.normal.needsUpdate = true;
    });
  }
  // which way the skin looks at (z, t) with its corners rounded for the light as polish does it
  function soft(S, sec, s) {
    const turn = (p, k) => { const f = (i) => Math.atan2(p[i][0] - p[i + 1][0], p[i + 1][1] - p[i][1]), w = (i) => Math.hypot(p[i][0] - p[i + 1][0], p[i + 1][1] - p[i][1]) + 1e-6; return k >= P.RC ? HP : (f(k - 1) * w(k - 1) + f(k) * w(k)) / (w(k - 1) + w(k)); }, at = skinAt(S, sec, s).at;
    return (z, t) => { const p = sec(z).pts, k = clamp(Math.floor(t), P.F, P.RC - 1), a = lerp(turn(p, k), turn(p, k + 1), t - k), b = at(z - 0.02, t), c = at(z + 0.02, t), x = Math.cos(a) * s, y = Math.sin(a); return unit([x, y, -(x * (c[0] - b[0]) + y * (c[1] - b[1])) / (c[2] - b[2])]); };
  }
  /* SIGN: drawings laid on the skin a little proud of it. at: "side" (z, y the middle of it) or "top" (z, x). L: [material, ring] one
     over the other, in metres, as one reads them: u to the right, v up. A sign on top reads from the end it lies at. */
  function sign(B, S, sec, s, at, z, o, L, lift) {
    const E = skinAt(S, sec, s), T = over(S, sec), aft = z < 0 ? -1 : 1;
    L.forEach(([mat, ring], i) => {
      const h = (lift || 0.007) + i * 0.005, on = at === "side" ? (q) => { const zz = z - s * q[0], t = tOf(sec, zz, o + q[1]); return add(E.at(zz, t), E.out(zz, t), h); }
        : (q) => T.at(o + aft * q[0], z - aft * q[1], h);
      panel(B, mat, ring, null, on, at === "side" ? [s, 0.25, 0] : [0, 1, 0], 0.07);
    });
  }
  /* SCRIPT. at(x, y): where a point of the line of writing lies, x to the left as one stands before it; h the height of a capital */
  const LETTER = { M: [[[0, 0], [0.1, 1], [0.5, 0.2], [0.9, 1], [1, 0]]], a: [[[1, 0.55], [0.6, 0.62], [0.1, 0.4], [0.15, 0.05], [0.6, 0], [1, 0.3], [1, 0.6], [1.05, 0]]], r: [[[0.2, 0], [0.25, 0.6], [0.3, 0.35], [0.7, 0.62], [0.95, 0.55]]], t: [[[0.5, 0.95], [0.4, 0.15], [0.7, 0], [0.95, 0.1]], [[0.1, 0.62], [0.95, 0.62]]],
    o: [[[0.5, 0.62], [0.1, 0.35], [0.4, 0], [0.9, 0.2], [0.8, 0.55], [0.5, 0.62]]], n: [[[0.15, 0], [0.2, 0.6], [0.25, 0.35], [0.7, 0.62], [0.9, 0.4], [0.95, 0]]], e: [[[0.15, 0.32], [0.9, 0.36], [0.65, 0.62], [0.2, 0.45], [0.2, 0.08], [0.6, 0], [0.95, 0.12]]], i: [[[0.45, 0.6], [0.4, 0.1], [0.65, 0]], [[0.52, 0.84], [0.54, 0.92]]], d: [[[0.95, 0.5], [0.55, 0.62], [0.1, 0.35], [0.35, 0], [0.8, 0.15], [1.05, 1.0]], [[0.97, 0.6], [0.92, 0.1], [1.1, 0]]] };
  function script(B, mat, word, at, h, up) { const W = (c) => h * (c === "M" ? 1.06 : c === "i" ? 0.44 : 0.70), gap = h * 0.235; let x = ([...word].reduce((a, c) => a + W(c) + gap, 0) - gap) / 2; for (const c of word) { const w = W(c); for (const L of LETTER[c] || []) rod(B, mat, L.map((q) => at(x - q[0] * w, q[1] * h)), h * 0.125, { n: L.length * 3, k: 4, up: up }); x -= w + gap; } }
  const round = (r, n) => { const o = []; for (let i = 0; i < n; i++) { const t = i / n * 6.28319; o.push([Math.cos(t) * r, Math.sin(t) * r]); } return o; };

  CBZ.carAtelier = { hull: hull, spline: spline, over: over, polish: polish, soft: soft, sign: sign, script: script, disc: round, wipers: wipers, mirror: mirror, arm: arm, nut: nut, cup: cup, tip: tip, jamb: jamb, through: through, line: line, panel: panel, grid: grid, rod: rod, rail: rail, port: port, skinAt: skinAt, tOf: tOf, end: end, mouth: mouth, lip: lip, skirt: skirt, foil: foil, twoTone: twoTone, arches: arches, outside: outside, carbon: carbon, turned: turned, fix: fix, picture: picture };
})();
