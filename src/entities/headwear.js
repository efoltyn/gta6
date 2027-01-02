/* ============================================================
   entities/headwear.js — HATS, CAPS, HELMETS, HOODS, SCARVES AND MASKS.

   What anybody has on his head comes from here, in every game. Each kind
   is cut in the millimetres of a real one on the measured head
   (entities/faces.js): the panels, seams and rows of stitches the real one
   has, a thickness at every edge, its own cloth (FABRICS).

   THE FIT
     · A cap, a brim, a shell is cut on the widest head of a form (m f t c)
       and goes on everybody of it. What lies on a face, a mask, a chin
       strap, the edge of a scarf, is cut on the form's mean head and
       carried onto each wearer's own (onFace).
     · Then every triangle of it is held against the head and goes out where
       it is too near (clearHead, exactSteps, and clearNeck on a neck).
     · Hair is cut at the hat's edge and pressed under it (HAIR UNDER THE
       HAT); what hangs lower still hangs. A beard is pressed under straps
       and cloth (beardUnder).
     · A near face stands in its shade: what a brim, a shell or a hood keeps
       of the sky from it lies in the skin's own record (shadeFace).

   COST: a shape is made once for a kind, a form, a variant and a distance.
   A hat is one to five meshes, all but the see-through glass pooled by
   entities/pedinstance.js. The far one has fewer corners and comes with the
   far body.

   API (CBZ.headwear):
     wear(rig, kind|null, {owner, color, accent, variant, metal, backward})
         put a hat on, or take the owner's off. Whoever ranks highest shows
         (PRIO): armor > warlord > outfit > shop > bandana. Returns the group.
     setHidden(rig, why, on)  nothing on the head for a reason (swimming)
     setLod(rig, lod)         1 near, 2 far: the hat's and the hair's
     faceDress(rig)           he has another head on: his hat for that one
     beardUnder(rig, beard)   his beard's shape under what he wears
     build(kind, opts)        a hat by itself, for a shelf or a vehicle
     plain(kind, form, variant, opts, headId)
                              the far one as plain coloured shapes
     geometry(kind, form, variant, lod, beard), ahead(list), steps(...)
     kindFor(text)            a job or a role -> the kind it wears
     kinds                    every kind there is
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const PI = Math.PI, TAU = PI * 2;
  const cl01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  const sm01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrapA = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };

  /* ---- THE HEAD WE FIT -------------------------------------------------
     entities/faces.js has the skin of every head. Its scalp, ears and neck are a FORM's (m f t c), the same on everybody;
     the face is a person's own. So a form has two heads here:
       "+m"  the widest: everybody's goes into it. A cap, a brim, a shell is cut on it, one size for all
       "m"   its mean one. What touches a face (a mask, a chin strap, the edge of a hijab) is cut on it and then carried
             onto each wearer's own (onFace)
     The neck frame at k = 1: y from the chin (0) to the crown (0.60), x = z = 0 the axis, the face toward +z. HC is where
     every ray starts. */
  const FC = CBZ.faces, HC = [0, 0.30, 0], formOf = (f) => (f === "f" || f === "c" || f === "t" ? f : "m");
  const HA = 0.005;          // compressed hair under a hat (3.5 mm at HUMAN_SCALE)
  // where the compressed hair is allowed to reach under a hat: well inside the
  // crown's inner face, so tessellation and oblique rays never let it through
  const HA_HAIR = 0.0025;
  // hair stays this far inside a hat's real inner surface (2.5 mm at HUMAN_SCALE)
  const HAIR_M = 0.0035;

  /* A band line: keys [[a, y], ...] for a in [0, PI] (front to back),
     mirrored left/right, Catmull-Rom through the keys. */
  function band(keys) {
    return function (a) {
      const x = Math.abs(wrapA(a));
      let i = 1;
      while (i < keys.length - 1 && x > keys[i][0]) i++;
      const k1 = keys[i - 1], k2 = keys[i];
      const k0 = keys[i - 2], k3 = keys[i + 1], x0 = k0 ? k0[0] : -k2[0], y0 = k0 ? k0[1] : k2[1], x3 = k3 ? k3[0] : 2 * k2[0] - k1[0], y3 = k3 ? k3[1] : k1[1];
      const t = cl01((x - k1[0]) / ((k2[0] - k1[0]) || 1));
      const m1 = (k2[1] - y0) / ((k2[0] - x0) || 1) * (k2[0] - k1[0]);
      const m2 = (y3 - k1[1]) / ((x3 - k1[0]) || 1) * (k2[0] - k1[0]);
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * k1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * k2[1] + (t3 - t2) * m2;
    };
  }

  /* ---- MESH ASSEMBLY ---------------------------------------------------
     A Part accumulates one material role's triangles. Grids are emitted with
     their OWN vertices, so each grid is smooth inside and creased where it
     meets the next (a brim's edge, a band's seam). */
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]),
    norm: (a) => { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  };
  function Part() { return { p: [], uv: [], ix: [], sh: [], fx: [], fab: [], sm: [], weld: [] }; }
  function parts() {
    const P = {};
    const fn = function (role) { return P[role] || (P[role] = Part()); };
    fn.map = P;
    return fn;
  }

  /* ---- THE HEAD, AS A MAP OF DISTANCES ---------------------------------
     From HC, a grid of directions (round x up and down) holds:
       BODY map  the farthest point of the head that way: its skin at every
                 distance it is drawn for, ears, neck, brows raised or not.
       SHELL map the nearest side of a hat that way.
     A hat goes out until each of its triangles, sampled inside and not only
     at its corners, clears the BODY map; hair comes in until it is under the
     SHELL map. One measure for both. */
  const SA = 256, SE = 128;                  // 1.4 degrees a cell
  // which way a cell looks: round and up apart (all of them together were 384 KB), put together to the same bits
  const SINA = new Float64Array(SA), COSA = new Float64Array(SA), SINE = new Float64Array(SE), COSE = new Float64Array(SE);
  for (let i = 0; i < SA; i++) { const a = (i + 0.5) / SA * TAU - PI; SINA[i] = Math.sin(a); COSA[i] = Math.cos(a); }
  for (let j = 0; j < SE; j++) { const e = (j + 0.5) / SE * PI - PI / 2; SINE[j] = Math.sin(e); COSE[j] = Math.cos(e); }
  const fr = Math.fround;
  // ray from HC along cell direction (dx,dy,dz) against triangle abc: t or -1
  function rayTri(dx, dy, dz, a, b, c) {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-12 && det < 1e-12) return -1;
    const inv = 1 / det;
    const tx = HC[0] - a[0], ty = HC[1] - a[1], tz = HC[2] - a[2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < -1e-6 || u > 1 + 1e-6) return -1;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < -1e-6 || u + v > 1 + 1e-6) return -1;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > 1e-6 ? t : -1;
  }
  const _cell = [0, 0, 0];      // (the answer, till the next question; o: one of your own)
  function cellOf(x, y, z, o = _cell) {
    const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
    const a = Math.atan2(dx, dz), e = Math.asin(Math.max(-1, Math.min(1, dy / r)));
    o[0] = (a + PI) / TAU * SA; o[1] = (e + PI / 2) / PI * SE; o[2] = r; return o;
  }
  /* Rasterize triangles (flat xyz array + index) into map M: max (body) or
     min (shell) hit distance per cell. Vertices are splatted too, so a sliver
     thinner than a cell still counts. */
  function sphRaster(M, pos, ix, isMax, ox, oy, oz) {
    ox = ox || 0; oy = oy || 0; oz = oz || 0;
    const put = (k, t) => { if (isMax ? t > M[k] : t < M[k]) M[k] = t; };
    const n = ix ? ix.length : pos.length / 3;
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], T3 = [A, B, C], cs = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let f = 0; f < n; f += 3) {
      for (let q = 0; q < 3; q++) {
        const vi = ix ? ix[f + q] : f + q, P3 = T3[q];
        P3[0] = pos[vi * 3] + ox; P3[1] = pos[vi * 3 + 1] + oy; P3[2] = pos[vi * 3 + 2] + oz;
        const c = cellOf(P3[0], P3[1], P3[2], cs[q]);
        const ia = Math.min(SA - 1, c[0] | 0), ie = Math.min(SE - 1, Math.max(0, c[1] | 0));
        put(ie * SA + ia, c[2]);
      }
      if (!isMax) {
        // a SHELL seen edge-on from HC (a helmet's under-lip at eye height is a
        // sliver thinner than a cell): splat points along its edges too, so a
        // ray that crosses it still finds it
        for (let q = 0; q < 3; q++) {
          const P0 = T3[q], P1 = T3[(q + 1) % 3];
          const len = Math.hypot(P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]), ns = Math.min(16, Math.ceil(len / 0.007));
          for (let s = 1; s < ns; s++) {
            const t = s / ns, c = cellOf(P0[0] + (P1[0] - P0[0]) * t, P0[1] + (P1[1] - P0[1]) * t, P0[2] + (P1[2] - P0[2]) * t);
            put(Math.min(SE - 1, Math.max(0, c[1] | 0)) * SA + Math.min(SA - 1, c[0] | 0), c[2]);
          }
        }
      }
      let a0 = Math.min(cs[0][0], cs[1][0], cs[2][0]), a1 = Math.max(cs[0][0], cs[1][0], cs[2][0]);
      if (a1 - a0 > SA / 2) {                        // straddles the back seam
        const u = cs.map((c) => (c[0] < SA / 2 ? c[0] + SA : c[0]));
        a0 = Math.min(u[0], u[1], u[2]); a1 = Math.max(u[0], u[1], u[2]);
      }
      let e0 = Math.min(cs[0][1], cs[1][1], cs[2][1]), e1 = Math.max(cs[0][1], cs[1][1], cs[2][1]);
      if (a1 - a0 > SA / 2) {                        // it goes round a pole
        a0 = 0; a1 = SA - 1;
        if (e0 + e1 > SE) e1 = SE - 1; else e0 = 0;
      }
      const i0 = Math.floor(a0) - 1, i1 = Math.floor(a1) + 1;
      const j0 = Math.max(0, Math.floor(e0) - 1), j1 = Math.min(SE - 1, Math.floor(e1) + 1);
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        const i = ((ii % SA) + SA) % SA, k = j * SA + i;
        const t = rayTri(fr(SINA[i] * COSE[j]), fr(SINE[j]), fr(COSA[i] * COSE[j]), A, B, C);
        if (t > 0) put(k, t);
      }
    }
  }
  // the map at a direction: the worst of the 2 x 2 cells round it
  function sphGet(M, x, y, z, isMax) {
    const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
    const q = dy / r;
    const u = (Math.atan2(dx, dz) + PI) * (SA / TAU) - 0.5, v = (Math.asin(q < -1 ? -1 : q > 1 ? 1 : q) + PI / 2) * (SE / PI) - 0.5;
    const i0 = Math.floor(u), j0 = Math.floor(v);
    let best = isMax ? 0 : Infinity;
    for (let dj = 0; dj < 2; dj++) {
      const j = Math.max(0, Math.min(SE - 1, j0 + dj));
      for (let di = 0; di < 2; di++) {
        const i = (((i0 + di) % SA) + SA) % SA, t = M[j * SA + i];
        if (isMax ? t > best : t < best) best = t;
      }
    }
    return best;
  }
  // the one cell a direction falls in (no neighbours: at a silhouette — the
  // top edge of a brow seen from HC — the 2 x 2 worst case would read the
  // brow's FRONT and throw a brim centimetres off it)
  function sphCell(M, x, y, z) {
    const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
    const q = dy / r;
    const i = Math.min(SA - 1, ((Math.atan2(dx, dz) + PI) * (SA / TAU)) | 0);
    const j = Math.max(0, Math.min(SE - 1, ((Math.asin(q < -1 ? -1 : q > 1 ? 1 : q) + PI / 2) * (SE / PI)) | 0));
    return M[j * SA + i];
  }
  function geoArrays(g) {
    const p = g.attributes.position.array;
    return { pos: p, ix: g.index ? g.index.array : null };
  }
  const BODY = Object.create(null), BODY_PTS = new WeakMap(), BODY_RAW = new WeakMap();      // BODY_PTS: the same body as points (xyz), for the exact pass below
  /* The BODY map of a head ("m", "+m", ...): the skin faces.js draws near, in the middle and far off (a coarse one cuts corners
     that a fine one goes round), ears and neck and all, in the neck frame. beard: a style, what the wearer has on it: a strap
     lies in it, not on the tips of it (beardUnder presses the rest down). */
  function bodyMap(head, beard) { const it = bodyMapSteps(head, beard); let r; do r = it.next(); while (!r.done); return r.value; }
  function* bodyMapSteps(head, beard) {
    const bkey = head + (beard ? "|" + beard : ""), f = head[head.length - 1];
    if (BODY[bkey]) return BODY[bkey];
    const pts = [];
    if (beard) {
      const base = yield* bodyMapSteps(head), M = new Float32Array(base), a = geoArrays(CBZ.human.geometry.beard(beard, f, 1)), bp = BODY_RAW.get(base);
      const p = new Float32Array(a.pos); for (let i = 0; i < p.length; i += 3) { const b = sphCell(base, p[i], p[i + 1], p[i + 2]), r = Math.hypot(p[i] - HC[0], p[i + 1] - HC[1], p[i + 2] - HC[2]), q = r > b ? (b + Math.min((r - b) * 0.45, 0.013)) / r : 1; for (let k = 0; k < 3; k++) p[i + k] = HC[k] + (p[i + k] - HC[k]) * q; }
      for (let i = 0; i < bp.length; i++) pts.push(bp[i]);
      sphRaster(M, p, a.ix, true); for (let i = 0; i < p.length; i++) pts.push(p[i]);
      yield; BODY_RAW.set(M, pts); BODY_PTS.set(M, yield* outerPts(M, pts));
      return (BODY[bkey] = M);
    }
    const M = new Float32Array(SA * SE), P = head.length > 1 ? FC.widest(f) : FC.FORM[f], U = FC.D.unit[f];
    for (const g of [0, 1, 2]) {
      const L = FC.layout(g), F = FC.whole(P, L, null); for (let i = 0; i < F.length; i++) F[i] /= U[i % 3];
      // (in slices: a cell keeps the farthest, whatever the order)
      for (let i = 0; i < L.tri.length; i += 2400) { sphRaster(M, F, L.tri.subarray(i, i + 2400), true); yield; }
      for (let i = 0; i < F.length; i++) pts.push(F[i]);
    }
    // (an open eye is a hole in the skin: there the head's own solid says where it would be)
    const T = FC.solid(head).face; for (let k = 0; k < SA * SE; k++) if (!M[k]) { const i = k % SA, j = (k / SA) | 0; M[k] = reach(T, fr(SINA[i] * COSE[j]), fr(SINE[j]), fr(COSA[i] * COSE[j])); }
    yield; BODY_RAW.set(M, pts); BODY_PTS.set(M, yield* outerPts(M, pts));
    return (BODY[bkey] = M);
  }
  // from HC along a unit direction to the skin of a solid (faces.js), in head units: its level is nearly straight along a ray
  function reach(T, dx, dy, dz) {
    let a = 0, ga = -1, b = 0.36, gb = FC.level(T, HC[0] + dx * b, HC[1] + dy * b, HC[2] + dz * b), t = b;
    for (let i = 0; i < 10; i++) {
      t = b - gb * (b - a) / (gb - ga || 1e-9); if (!(t > 0.02)) t = 0.02; else if (t > 0.9) t = 0.9;
      const g = FC.level(T, HC[0] + dx * t, HC[1] + dy * t, HC[2] + dz * t);
      if (Math.abs(t - b) < 1e-6) break; a = b; ga = gb; b = t; gb = g;
    }
    return t;
  }
  // the same read off a map of it, 2.25 degrees a cell, felt out where somebody asks: for hair, which has thousands of corners
  const FELT = new WeakMap(), FA = 160, FE = 80;
  function feel(M, T, i, j) {
    const k = j * (FA + 1) + i; let r = M[k];
    if (r !== r) { const a = (i / FA - 0.5) * TAU, e = (j / FE - 0.5) * PI, c = Math.cos(e); r = M[k] = reach(T, Math.sin(a) * c, Math.sin(e), Math.cos(a) * c); }
    return r;
  }
  function skinAt(T, dx, dy, dz) {
    let M = FELT.get(T); if (!M) FELT.set(T, M = new Float32Array((FA + 1) * (FE + 1)).fill(NaN));
    const u = (Math.atan2(dx, dz) / TAU + 0.5) * FA, v = (Math.asin(dy > 1 ? 1 : dy < -1 ? -1 : dy) / PI + 0.5) * FE, i = Math.min(FA - 1, u | 0), j = Math.min(FE - 1, v | 0), p = u - i, q = v - j;
    return (feel(M, T, i, j) * (1 - p) + feel(M, T, i + 1, j) * p) * (1 - q) + (feel(M, T, i, j + 1) * (1 - p) + feel(M, T, i + 1, j + 1) * p) * q;
  }
  /* THE EXACT PASS, after the map passes: every real body VERTEX (an ear's
     corner, a brow's tip, the nose) against the hat's actual triangles, binned
     by direction. Any triangle that crosses the ray from HC to a body vertex
     short of it (+ margin) is pushed out by the difference. The map passes do
     the bulk; this catches what falls between their cells. */
  const XA = 128, XE = 64;                   // the exact pass's direction bins
  /* The body points worth testing: only the OUTERMOST along their direction
     (a far-LOD skull vertex inside the near skull, an eye socket's floor can
     never touch a hat), deduplicated, with their direction and bin. */
  function* outerPts(M, pts) {
    const seen = new Set(), out = new CBZ.Row(Float32Array);
    for (let i = 0; i < pts.length; i += 3) {
      if (i % 9000 === 8997) yield;
      const x = pts[i], y = pts[i + 1], z = pts[i + 2];
      const kk = ((Math.round(x * 5e3) + 16384) * 32768 + Math.round(y * 5e3) + 16384) * 32768 + Math.round(z * 5e3) + 16384;
      if (seen.has(kk)) continue;
      seen.add(kk);
      const c = cellOf(x, y, z), r = c[2];
      if (r < sphCell(M, x, y, z) - 0.006) continue;
      const k = Math.min(XE - 1, Math.max(0, (c[1] / SE * XE) | 0)) * XA + Math.min(XA - 1, (c[0] / SA * XA) | 0);
      out.push((x - HC[0]) / r, (y - HC[1]) / r, (z - HC[2]) / r, r, k);
    }
    const all = new Float32Array(out.all()); out.over(); return all;
  }
  function* exactSteps(P, M, margin) {
    const pts = BODY_PTS.get(M), C0 = coarseOf(M), still = P.still || null;
    if (!pts || !pts.length) return;
    const roles = Object.keys(P.map);
    const key = (x, y, z) => (Math.round(x * 2e4) + 50000) * 1e10 + (Math.round(y * 2e4) + 50000) * 1e5 + (Math.round(z * 2e4) + 50000);
    const BA = XA, BE = XE;
    for (let pass = 0; pass < 3; pass++) {
      // bin every hat triangle that could reach the head by the directions it spans
      // (cell: the last triangle put in each, cellNext: the one before it there. Ten thousand little lists a hat otherwise)
      // (tris: whose it is, by its place among the roles, and where its three corners are)
      const cell = new Int32Array(BA * BE).fill(-1), triR = new CBZ.Row(Int32Array), nextR = new CBZ.Row(Int32Array), trisR = new CBZ.Row(Int32Array);
      for (let ro = 0; ro < roles.length; ro++) {
        const part = P.map[roles[ro]], p = part.p, ix = part.ix, nv = p.length / 3;
        const U = new Float32Array(nv), W = new Float32Array(nv), R = new Float32Array(nv), CB = new Float32Array(nv);
        for (let v = 0; v < nv; v++) {
          const c = cellOf(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
          U[v] = c[0] / SA * BA; W[v] = c[1] / SE * BE; R[v] = c[2];
          CB[v] = C0[Math.min(CE - 1, Math.max(0, (c[1] / SE * CE) | 0)) * CA + Math.min(CA - 1, (c[0] / SA * CA) | 0)];
        }
        for (let f = 0; f < ix.length; f += 3) {
          const va = ix[f], vb = ix[f + 1], vc = ix[f + 2];
          const r0 = Math.min(R[va], R[vb], R[vc]);
          const ed = Math.max(Math.abs(R[va] - R[vb]), Math.abs(R[vb] - R[vc]), Math.abs(R[vc] - R[va]),
            Math.hypot(p[va * 3] - p[vb * 3], p[va * 3 + 1] - p[vb * 3 + 1], p[va * 3 + 2] - p[vb * 3 + 2]));
          if (ed < 0.06 && r0 - ed * ed / (4 * Math.max(0.1, r0)) > Math.max(CB[va], CB[vb], CB[vc]) + margin) continue;
          const id = trisR.length;
          trisR.push(ro, va * 3, vb * 3, vc * 3);
          const ua = U[va], ub = U[vb], uc = U[vc];
          let e0 = Math.min(W[va], W[vb], W[vc]), e1 = Math.max(W[va], W[vb], W[vc]);
          let a0 = Math.min(ua, ub, uc), a1 = Math.max(ua, ub, uc);
          if (a1 - a0 > BA / 2) { const wa = ua < BA / 2 ? ua + BA : ua, wb = ub < BA / 2 ? ub + BA : ub, wc = uc < BA / 2 ? uc + BA : uc; a0 = Math.min(wa, wb, wc); a1 = Math.max(wa, wb, wc); }
          if (a1 - a0 > BA / 2) { a0 = 0; a1 = BA - 1; if (e0 + e1 > BE) e1 = BE - 1; else e0 = 0; }
          for (let j = Math.max(0, Math.floor(e0) - 1); j <= Math.min(BE - 1, Math.floor(e1) + 1); j++)
            for (let ii = Math.floor(a0) - 1; ii <= Math.floor(a1) + 1; ii++) {
              const k = j * BA + ((ii % BA) + BA) % BA;
              nextR.push(cell[k]); cell[k] = triR.length; triR.push(id);
            }
        }
        CBZ.giveBack(U, W, R, CB);
      }
      if (!trisR.length) break;
      const cellTri = triR.all(), cellNext = nextR.all(), tris = trisR.all(), parts = roles.map((role) => P.map[role]);
      const push = new Map();
      const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
      yield;
      for (let i = 0, rays = 0; i < pts.length; i += 5) {
        const first = cell[pts[i + 4]];
        if (first < 0) continue;
        if (rays > 9000) { rays = 0; yield; }
        const dx = pts[i], dy = pts[i + 1], dz = pts[i + 2], r = pts[i + 3];
        if (still && still(HC[0] + dx * r, HC[1] + dy * r, HC[2] + dz * r)) continue;
        for (let q = first; q >= 0; q = cellNext[q]) {
          rays++; const id = cellTri[q], p = parts[tris[id]].p, ia = tris[id + 1], ib = tris[id + 2], ic = tris[id + 3];
          A[0] = p[ia]; A[1] = p[ia + 1]; A[2] = p[ia + 2]; B[0] = p[ib]; B[1] = p[ib + 1]; B[2] = p[ib + 2]; C[0] = p[ic]; C[1] = p[ic + 1]; C[2] = p[ic + 2];
          const t = rayTri(dx, dy, dz, A, B, C);
          if (t <= 0 || t >= r + margin) continue;
          const need = r + margin - t;
          for (let e = 1; e < 4; e++) {
            const i3 = tris[id + e], kk = key(p[i3], p[i3 + 1], p[i3 + 2]);
            if (!(push.get(kk) >= need)) push.set(kk, need);
          }
        }
      }
      triR.over(); nextR.over(); trisR.over();
      if (!push.size) break;
      for (const role of roles) {
        const p = P.map[role].p;
        for (let i = 0; i < p.length; i += 3) {
          const D = push.get(key(p[i], p[i + 1], p[i + 2]));
          if (!D || (still && still(p[i], p[i + 1], p[i + 2]))) continue;
          const dx = p[i] - HC[0], dy = p[i + 1] - HC[1], dz = p[i + 2] - HC[2], r = Math.hypot(dx, dy, dz) || 1;
          const s = (r + D * 1.1) / r;
          p[i] = HC[0] + dx * s; p[i + 1] = HC[1] + dy * s; p[i + 2] = HC[2] + dz * s;
        }
      }
    }
  }
  // a coarse, dilated copy of a BODY map (11 degree cells, each the max of
  // itself and its neighbours): a cheap upper bound, so the hat triangles
  // nowhere near the head (a brim's rim, a helmet's crown) cost nothing
  const CA = 32, CE = 16, COARSE = new WeakMap();
  function coarseOf(M) {
    let C = COARSE.get(M);
    if (C) return C;
    const raw = new Float32Array(CA * CE);
    for (let j = 0; j < SE; j++) for (let i = 0; i < SA; i++) {
      const k = ((j * CE / SE) | 0) * CA + ((i * CA / SA) | 0);
      if (M[j * SA + i] > raw[k]) raw[k] = M[j * SA + i];
    }
    C = new Float32Array(CA * CE);
    for (let j = 0; j < CE; j++) for (let i = 0; i < CA; i++) {
      let m = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const jj = Math.max(0, Math.min(CE - 1, j + dj)), ii = (i + di + CA) % CA;
        if (raw[jj * CA + ii] > m) m = raw[jj * CA + ii];
      }
      // a cell touching a pole sees every azimuth round it
      if (j <= 1 || j >= CE - 2) for (let ii = 0; ii < CA; ii++) {
        const jj = j <= 1 ? 0 : CE - 1;
        if (raw[jj * CA + ii] > m) m = raw[jj * CA + ii];
      }
      C[j * CA + i] = m;
    }
    COARSE.set(M, C);
    return C;
  }
  /* PUSH THE HAT OFF THE HEAD: every triangle of every role is sampled on a
     barycentric grid (denser on big triangles: an ear's corner can poke
     between the corners of a drape triangle 4 cm across); wherever a sample
     sits inside the body map (+ margin) all three corners move out along their
     own rays from HC by the deficit. Vertices at the same spot in different
     grids (a crown and its lip, a brim and its edge roll) get the same push,
     so no seam opens. A few passes, re-checking only what moved.
     P.still(x, y, z): this place is under the jaw or on the neck. From HC the neck is seen along its length, and a push of a
     hair's breadth off it would be a hand's breadth down it: there a cloth is kept off from the neck's own axis (clearNeck). */
  function clearHead(P, M, margin) {
    const C = coarseOf(M), still = P.still || null;
    const roles = Object.keys(P.map);
    const key = (x, y, z) => (Math.round(x * 2e4) + 50000) * 1e10 + (Math.round(y * 2e4) + 50000) * 1e5 + (Math.round(z * 2e4) + 50000);
    const coarseAt = (x, y, z) => {
      const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const i = Math.min(CA - 1, ((Math.atan2(dx, dz) + PI) / TAU * CA) | 0);
      const j = Math.max(0, Math.min(CE - 1, ((Math.asin(Math.max(-1, Math.min(1, dy / r))) + PI / 2) / PI * CE) | 0));
      return C[j * CA + i];
    };
    let moved = null;                          // the spots pushed last pass
    for (let pass = 0; pass < 6; pass++) {
      const push = new Map();
      for (const role of roles) {
        const part = P.map[role], p = part.p, ix = part.ix, nv = p.length / 3;
        const m = role === "strap" ? CLEAR_M + 0.001 : margin;
        // per vertex, once a pass: its distance, the body under it, the coarse bound
        const Rv = new Float32Array(nv), Bv = new Float32Array(nv), Cv = new Float32Array(nv);
        for (let v = 0; v < nv; v++) {
          const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
          Rv[v] = Math.hypot(x - HC[0], y - HC[1], z - HC[2]);
          Cv[v] = coarseAt(x, y, z);
          Bv[v] = -1;                                  // looked up lazily
        }
        const skin = (x, y, z) => (still && still(x, y, z) ? 0 : sphCell(M, x, y, z));
        const bAt = (v) => (Bv[v] >= 0 ? Bv[v] : (Bv[v] = skin(p[v * 3], p[v * 3 + 1], p[v * 3 + 2])));
        for (let f = 0; f < ix.length; f += 3) {
          const va = ix[f], vb = ix[f + 1], vc = ix[f + 2], ia = va * 3, ib = vb * 3, ic = vc * 3;
          if (moved && !moved.has(key(p[ia], p[ia + 1], p[ia + 2])) && !moved.has(key(p[ib], p[ib + 1], p[ib + 2])) && !moved.has(key(p[ic], p[ic + 1], p[ic + 2]))) continue;
          const ed = Math.max(Math.hypot(p[ia] - p[ib], p[ia + 1] - p[ib + 1], p[ia + 2] - p[ib + 2]),
            Math.hypot(p[ib] - p[ic], p[ib + 1] - p[ic + 1], p[ib + 2] - p[ic + 2]),
            Math.hypot(p[ic] - p[ia], p[ic + 1] - p[ia + 1], p[ic + 2] - p[ia + 2]));
          // cheap reject: a small triangle whose corners are all well clear of the coarse bound
          const r0 = Math.min(Rv[va], Rv[vb], Rv[vc]);
          if (ed < 0.06 && r0 - ed * ed / (4 * Math.max(0.1, r0)) > Math.max(Cv[va], Cv[vb], Cv[vc]) + m) continue;
          // the corners (cached), then the inside on a barycentric grid (the
          // cell itself: the exact pass after this one catches an ear corner
          // between cells; a 2 x 2 worst case here would throw a brim off a
          // brow's front and a liner off the skull it should touch)
          let need = Math.max(bAt(va) + m - Rv[va], bAt(vb) + m - Rv[vb], bAt(vc) + m - Rv[vc], 0);
          const n = Math.min(8, Math.ceil(ed / 0.016));
          if (n >= 2) for (let si = 0; si <= n; si++) for (let sj = 0; si + sj <= n; sj++) {
            if (si === n || sj === n || si + sj === 0) continue;       // a corner
            const w0 = si / n, w1 = sj / n, w2 = 1 - w0 - w1;
            const x = p[ia] * w0 + p[ib] * w1 + p[ic] * w2;
            const y = p[ia + 1] * w0 + p[ib + 1] * w1 + p[ic + 1] * w2;
            const z = p[ia + 2] * w0 + p[ib + 2] * w1 + p[ic + 2] * w2;
            const r = Math.hypot(x - HC[0], y - HC[1], z - HC[2]);
            const b = skin(x, y, z);
            if (b > 0 && b + m - r > need) need = b + m - r;
          }
          if (need > 1e-5) {
            for (let e = 0; e < 3; e++) {
              const i3 = ix[f + e] * 3, kk = key(p[i3], p[i3 + 1], p[i3 + 2]);
              if (!(push.get(kk) >= need)) push.set(kk, need);
            }
          }
        }
      }
      if (!push.size) break;
      moved = new Set();
      for (const role of roles) {
        const p = P.map[role].p;
        for (let i = 0; i < p.length; i += 3) {
          const D = push.get(key(p[i], p[i + 1], p[i + 2]));
          if (!D || (still && still(p[i], p[i + 1], p[i + 2]))) continue;
          const dx = p[i] - HC[0], dy = p[i + 1] - HC[1], dz = p[i + 2] - HC[2], r = Math.hypot(dx, dy, dz) || 1;
          // a touch over, so the next pass converges instead of creeping
          const s = (r + D * 1.15) / r;
          p[i] = HC[0] + dx * s; p[i + 1] = HC[1] + dy * s; p[i + 2] = HC[2] + dz * s;
          moved.add(key(p[i], p[i + 1], p[i + 2]));
        }
      }
    }
  }
  /* The skin under the jaw and on the neck (of a head as faces.js solves it: corners P, what leans to a side, its unit), its
     corners and three steps along each edge, against the cloth beside it, level: where cloth is short of it all that hangs there
     goes out by as much, layer over layer, and a finger round it goes along. (It only ever goes out: what is clear stays so) */
  let NECK = null;      // (the corners and the edges of a head that can be there, the same on every head)
  function clearNeck(map, P, off, U, bare, margin) {
    const H = 0.015, J0 = 32, J1 = 42, SX = 24, NA = 72, NH = 48, Y0 = -0.42, DH = 0.0125, L = FC.layout(0), F = FC.whole(P, L, off), B = [], at = (v, k) => F[v * 3 + k] / U[k], put = (x, y, z) => { const r = Math.hypot(x, z); B.push(y, r, x / r, z / r, (Math.atan2(x, z) / TAU + 0.5)); };
    if (!NECK) { NECK = { v: [], e: [] }; const seen = new Set(); for (let t = 0; t < L.tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = L.tri[t + k], b = L.tri[t + (k + 1) % 3], q = Math.min(a, b), w = Math.max(a, b), key = q * 65536 + w; if (Math.min(at(a, 1), at(b, 1)) > 0.16 || seen.has(key)) continue; seen.add(key); NECK.e.push(q, w); for (const v of [q, w]) if (!seen.has(-1 - v)) { seen.add(-1 - v); NECK.v.push(v); } } }
    const is = new Uint8Array(F.length / 3); for (const v of NECK.v) { const x = at(v, 0), y = at(v, 1), z = at(v, 2); if (y < 0.12 && bare(x, y, z)) { is[v] = 1; put(x, y, z); } }
    for (let i = 0; i < NECK.e.length; i += 2) { const a = NECK.e[i], b = NECK.e[i + 1]; if (is[a] || is[b]) for (let f = 0.25; f < 1; f += 0.25) { const x = lerp(at(a, 0), at(b, 0), f), y = lerp(at(a, 1), at(b, 1), f), z = lerp(at(a, 2), at(b, 2), f); if (is[a] && is[b] || bare(x, y, z)) put(x, y, z); } }
    // the cloth by height and bearing, which stay what they are
    const parts = Object.values(map).map(({ p, ix }) => {
      const bins = [], T = new Float32Array(p.length / 3), was = new Float32Array(T.length); for (let i = 0; i < T.length; i++) T[i] = (Math.atan2(p[i * 3], p[i * 3 + 2]) / TAU + 0.5) * SX;
      for (let t = 0; t < ix.length; t += 3) {
        const y0 = p[ix[t] * 3 + 1], y1 = p[ix[t + 1] * 3 + 1], y2 = p[ix[t + 2] * 3 + 1], j0 = Math.max(0, Math.floor(Math.min(y0, y1, y2) / H) + J0), j1 = Math.min(J1 - 1, Math.floor(Math.max(y0, y1, y2) / H) + J0); if (j0 > j1) continue;
        let a = T[ix[t]], b = T[ix[t + 1]], c = T[ix[t + 2]]; if (Math.max(a, b, c) - Math.min(a, b, c) > SX / 2) { if (a < SX / 2) a += SX; if (b < SX / 2) b += SX; if (c < SX / 2) c += SX; }
        for (let j = j0; j <= j1; j++) for (let i = Math.floor(Math.min(a, b, c)); i <= Math.floor(Math.max(a, b, c)); i++) { const q = j * SX + i % SX; (bins[q] || (bins[q] = [])).push(t); }
      }
      return { p, ix, bins, T, was };
    });
    let left = []; for (let i = 0; i < B.length; i += 5) left.push(i);
    const out = new Float32Array(NA * NH), on = new Float32Array(NA * NH);
    for (let pass = 0; pass < 5 && left.length; pass++) {
      const short = [];
      for (const i of left) {
        const y = B[i], r = B[i + 1], dx = B[i + 2], dz = B[i + 3], bin = (Math.floor(y / H) + J0) * SX + Math.min(SX - 1, B[i + 4] * SX | 0); let need = 0, far = 0;
        for (let e = 0; e < parts.length; e++) for (let p = parts[e].p, ix = parts[e].ix, cell = parts[e].bins[bin], o = 0; cell && o < cell.length; o++) {
          const t = cell[o]; let x0 = 0, z0 = 0, s0 = 0, n = 0;
          for (let k = 0; k < 3; k++) {
            const a = ix[t + k] * 3, b = ix[t + (k + 1) % 3] * 3, u = p[a + 1] - y, w = p[b + 1] - y; if (u * w > 0 || u === w) continue;
            const f = u / (u - w), x = p[a] + (p[b] - p[a]) * f, z = p[a + 2] + (p[b + 2] - p[a + 2]) * f, s = x * dz - z * dx;
            if (n++ && s * s0 <= 0 && s !== s0) { const g = s0 / (s0 - s), at = (x0 + (x - x0) * g) * dx + (z0 + (z - z0) * g) * dz, q = r + margin - at; if (q < 0.05 && at > 0) { if (q > need) need = q; if (at > far) far = at; } break; }
            x0 = x; z0 = z; s0 = s;
          }
        }
        if (need > 1e-4) short.push(i, need, far);
      }
      // (one step for a place, however many corners are short there)
      const want = new Map(); left = [];
      for (let e = 0; e < short.length; e += 3) { const i = short[e], q = Math.max(0, Math.min(NH - 1, (B[i] - Y0) / DH | 0)) * NA + (B[i + 4] * NA | 0) % NA, w = want.get(q); left.push(i); if (w === undefined || short[e + 1] > w[0]) want.set(q, [short[e + 1], short[e + 2]]); }
      const put = []; for (const [q, [need, far]] of want) put.push(q, out[q] + need * 1.05, far);
      for (let e = 0; e < put.length; e += 3) {
        const u = put[e] % NA, v = put[e] / NA | 0, to = put[e + 1], far = put[e + 2], cu = TAU / NA * far, na = Math.ceil(0.055 / cu);
        for (let j = Math.max(0, v - 4); j <= Math.min(NH - 1, v + 4); j++) for (let k = u - na; k <= u + na; k++) { const h = to * sm01((0.055 - Math.hypot((k - u) * cu, (j - v) * DH * 1.25)) / 0.033), q = j * NA + ((k % NA) + NA) % NA; if (h > out[q]) { out[q] = h; on[q] = far; } }
      }
      if (left.length) for (const { p, T, was } of parts) for (let i = 0; i < T.length; i++) {
        const v = (p[i * 3 + 1] - Y0) / DH - 0.5; if (v < 0 || v >= NH - 1) continue;
        const u = T[i] / SX * NA - 0.5, a = Math.floor(u), b = v | 0, f = u - a, h = v - b, a0 = (a + NA) % NA, a1 = (a + 1) % NA, d = out[b * NA + a0] * (1 - f) * (1 - h) + out[b * NA + a1] * f * (1 - h) + out[(b + 1) * NA + a0] * (1 - f) * h + out[(b + 1) * NA + a1] * f * h; if (!(d > 0)) continue;
        const r = Math.hypot(p[i * 3], p[i * 3 + 2]) || 1, w = d * sm01((Math.max(on[b * NA + a0], on[b * NA + a1]) + 0.05 - r) / 0.03), s = (r + w - was[i]) / r; was[i] = w; p[i * 3] *= s; p[i * 3 + 2] *= s;
      }
    }
  }
  // the SHELL map of a built hat: nearest surface per direction. Straps (they
  // lie on the skin by design), the riot's clear visor and hanging tails (they
  // hang BEHIND long hair, see fitHair) do not cover anything.
  // (nor does a hood's lining: it is the dark BEHIND a face, a beard hangs over it)
  const NO_COVER = { strap: 1, clear: 1, inside: 1, lip: 1 };
  function shellMap(geos, tails) {
    const M = new Float32Array(SA * SE).fill(Infinity);
    for (const role in geos) {
      if (NO_COVER[role] || (role === "tail" && !tails)) continue;
      const a = geoArrays(geos[role]);
      sphRaster(M, a.pos, a.ix, false);
    }
    return M;
  }
  // a part's corners as a shape. shade, how light each is, waits in userData for whoever colours it (baked)
  function toGeometry(part) {
    const g = new THREE.BufferGeometry(), n = part.p.length / 3, by = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    // (corners in one place are there to the last digit, a sheet's first column and its last as well: a face takes them along together)
    g.setAttribute("position", new THREE.Float32BufferAttribute(part.p.map((v) => Math.round(v * 1048576) / 1048576 + 0), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(part.uv, 2));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(part.ix, 1) : new THREE.Uint16BufferAttribute(part.ix, 1));
    g.computeVertexNormals();
    const N = g.attributes.normal.array;
    for (const w of part.weld) {
      let x = 0, y = 0, z = 0; for (const i of w) { x += N[i * 3]; y += N[i * 3 + 1]; z += N[i * 3 + 2]; }
      const l = Math.hypot(x, y, z); if (l > 1e-6) for (const i of w) { N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; }
    }
    const fx = new Uint8Array(n * 4), fab = new Uint8Array(n * 4), sm = new Int16Array(n * 4), sh = new Float32Array(n), mm = (v) => Math.max(-32000, Math.min(32000, Math.round(v * 100)));
    for (let i = 0; i < n; i++) {
      sh[i] = part.sh.length > i ? part.sh[i] : 1;
      const f = i * 3, w = i * 4;
      fx[w] = by(part.fx[f] || 0); fx[w + 2] = by(part.fx[f + 1] || 0); fx[w + 3] = 128 + Math.round(cl01(part.fx[f + 2] || 0) * 63);      // (128: it has the record; over it, how much it shines)
      for (let k = 0; k < 4; k++) { fab[w + k] = by(k === 3 ? 1 - (part.fab[w + 3] || 0) : part.fab[w + k] || 0); sm[w + k] = mm(part.sm[w + k] || 0); }
    }
    g.setAttribute("bodyFx", new THREE.BufferAttribute(fx, 4, true)); g.setAttribute("hatFab", new THREE.BufferAttribute(fab, 4, true));
    if (sm.some((v) => v !== 0)) g.setAttribute("hatSm", new THREE.BufferAttribute(sm, 4));      // (no seam on it: baked() leaves the noughts it starts with)
    g.userData.shade = sh;
    if (part.hang) { const H = g.userData.hang = new Float32Array(n * 4).fill(-1); part.hang.forEach((v, i) => { H[i] = v; }); }      // (faces.js carry)
    FC.bounds(g); g._shared = true;
    return g;
  }

  /* ---- THE KIT, IN MILLIMETRES -----------------------------------------
     A hat is cut on a head of 232 mm, chin to crown: x across, y up from under
     the chin, z to the face. The neck frame's three axes are not equally long
     (a head is narrower and shallower than the block it is drawn in, the
     profile's headX and headZ), so put() turns every corner into it at the very
     end, and what is round here is round when worn. */
  const UY = 0.6 / 232, PROP = { c: [0.80, 0.94] }, PROP0 = [0.74, 0.87], MID = 116;
  const SKULLS = Object.create(null);
  /* NUMBERS REMEMBERED BY A NUMBER, in two lists of eight bytes a place (a Map took some 200 bytes each). get: undefined if not
     known. set: only for one get did not know; past `most` all is forgotten. */
  function memo(most) {
    let K = null, W = null, n = 0, mask = 0;
    const slot = (k) => { let i = Math.imul((k % 0x40000000) | 0, 0x9E3779B1) >>> 7 & mask; while (K[i] === K[i] && K[i] !== k) i = (i + 1) & mask; return i; };
    const room = (cap) => { const k0 = K, w0 = W; K = new Float64Array(cap).fill(NaN); W = new Float64Array(cap); mask = cap - 1; if (k0) for (let i = 0; i < k0.length; i++) if (k0[i] === k0[i]) { const j = slot(k0[i]); K[j] = k0[i]; W[j] = w0[i]; } };
    room(256);
    return {
      get(k) { const i = slot(k); return K[i] === k ? W[i] : undefined; },
      set(k, v) { if (n > most) { K = null; n = 0; room(256); } if (++n > (mask + 1) * 0.7) room((mask + 1) * 2); const i = slot(k); K[i] = k; W[i] = v; },
    };
  }
  // own: the form's mean head, for what lies on a face; else its widest
  function skullOf(form, own) {
    form = formOf(form); const id = (own ? "" : "+") + form;
    if (SKULLS[id]) return SKULLS[id];
    const as = PROP[form] || PROP0, ux = UY / as[0], uz = UY / as[1], T = FC.solid(id).face;
    const L = (x, y, z) => FC.level(T, x * ux, y * UY, z * uz);
    // how far from (x, y, z), inside, along a unit direction the skin is
    function out(x, y, z, dx, dy, dz) {
      let lo = 0, hi = 50, gl = L(x, y, z);
      if (gl >= 0) return 0;
      let gh = L(x + dx * hi, y + dy * hi, z + dz * hi);
      while (gh <= 0 && hi < 230) { lo = hi; gl = gh; hi += 35; gh = L(x + dx * hi, y + dy * hi, z + dz * hi); }
      let side = 0, was = -1, m = hi;
      for (let i = 0; i < 18; i++) {
        m = lo + (hi - lo) * gl / (gl - gh);
        if (Math.abs(m - was) < 0.004) break;
        was = m; const g = L(x + dx * m, y + dy * m, z + dz * m);
        if (g < 0) { lo = m; gl = g; if (side < 0) gh *= 0.5; side = -1; } else { hi = m; gh = g || 1e-12; if (side > 0) gl *= 0.5; side = 1; }
      }
      return m;
    }
    function n(p) {
      const e = 0.6, x = L(p[0] + e, p[1], p[2]) - L(p[0] - e, p[1], p[2]), y = L(p[0], p[1] + e, p[2]) - L(p[0], p[1] - e, p[2]), z = L(p[0], p[1], p[2] + e) - L(p[0], p[1], p[2] - e);
      return V.norm([x, y, z]);
    }
    const top = MID + out(0, MID, 0, 0, 1, 0);
    // level with y, how far from the axis the skin is on the side a; past the crown, nothing
    const ringOf = memo(6000);
    function rho(a, y) {
      if (y >= top - 0.05) return 0;
      const k = Math.round(a * 1e4) * 1e5 + Math.round(y * 100); let r = ringOf.get(k);
      if (r === undefined) ringOf.set(k, r = L(0, y, 0) < 0 ? out(0, y, 0, Math.sin(a), 0, Math.cos(a)) : from(a, y));
      return r;
    }
    // (under the mouth the axis runs through the throat, which is not in it: the chin is met from outside)
    function from(a, y) {
      const x = Math.sin(a), z = Math.cos(a); let t = 140; while (t > 12 && L(x * t, y, z * t) >= 0) t -= 6;
      if (t <= 12) return 0;
      let lo = t, hi = t + 6; for (let i = 0; i < 11; i++) { const m = (lo + hi) / 2; if (L(x * m, y, z * m) < 0) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }
    const skin = (a, y) => { const r = rho(a, y); return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    // out to the skin, seen from the middle of the head, and `off` over it
    function clear(p, off) {
      const dx = p[0], dy = p[1] - MID, dz = p[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, R = out(0, MID, 0, dx / r, dy / r, dz / r) + off;
      if (r >= R) return p;
      const k = R / r; return [dx * k, MID + dy * k, dz * k];
    }
    // off the skin at (a, y) by k mm, along the skin's own slope
    function off(a, y, k) { const p = skin(a, y), q = n(p); return [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k]; }
    // the ear, off the skin itself: its top and its lobe, its front and back edge, its middle, where it meets the head (x) and how far out it stands
    const E = CBZ.human.earSpot(CBZ.human.headForms[form]), Y = CBZ.charHeadSurface(form), U = FC.D.unit[form], FP = FC.FORM[form], lip = FP[FC.D.seam[1][0] * 3 + 1] / U[1];
    const ear = { x: E.x0 / ux, out: 0, top: -1e9, bot: 1e9, front: -1e9, back: 1e9, z: E.zc / uz };
    for (let v = 0; v < FC.N; v++) if (FC.KIND[v] === 3) { const y = FP[v * 3 + 1] / U[1] / UY; ear.top = Math.max(ear.top, y); ear.bot = Math.min(ear.bot, y); ear.out = Math.max(ear.out, FP[v * 3] / U[0] / ux); const z = FP[v * 3 + 2] / U[2] / uz; ear.front = Math.max(ear.front, z); ear.back = Math.min(ear.back, z); }
    ear.y = (ear.top + ear.bot) / 2; ear.h = ear.top - ear.bot; ear.a = Math.atan2(ear.x, ear.z);
    // nape(a, y): how far from the axis the neck's own skin is, and the jaw's over it, read off its triangles every five degrees and every 3 mm up from its foot to the lobe of the ear; 0 elsewhere
    const NR = 72, NY = 45, NB = -72, ring = new Float32Array(NR * NY); {
      const Y0 = FC.layout(0), B = FC.whole(FP, Y0, null), q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], hs = [0, 0, 0], X = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let t = 0; t < Y0.tri.length; t += 3) {
        for (let k = 0; k < 3; k++) { const v = Y0.tri[t + k] * 3, o = q[k]; o[0] = B[v] / U[0] / ux; o[1] = B[v + 1] / U[1] / UY; o[2] = B[v + 2] / U[2] / uz; hs[k] = (o[1] - NB) / 3; }
        const h0 = Math.min(hs[0], hs[1], hs[2]), h1 = Math.max(hs[0], hs[1], hs[2]); if (h0 > NY - 1) continue;
        for (let j = Math.max(0, Math.ceil(h0)); j <= Math.min(NY - 1, Math.floor(h1)); j++) {
          let nx = 0; for (let k = 0; k < 3; k++) { const u = hs[k] - j, w = hs[(k + 1) % 3] - j; if (u * w > 0 || u === w) continue; const a = q[k], b = q[(k + 1) % 3], f = u / (u - w), o = X[nx++]; o[0] = a[0] + (b[0] - a[0]) * f; o[1] = a[1] + (b[1] - a[1]) * f; o[2] = a[2] + (b[2] - a[2]) * f; }
          for (let k = 1; k < nx; k++) { const A = X[0], C = X[k]; let a = Math.atan2(A[0], A[2]) / TAU * NR, b = Math.atan2(C[0], C[2]) / TAU * NR; if (b - a > NR / 2) b -= NR; if (a - b > NR / 2) a -= NR;
            for (let i = Math.ceil(Math.min(a, b)); i <= Math.max(a, b); i++) { const f = b === a ? 0 : (i - a) / (b - a), r = Math.hypot(lerp(A[0], C[0], f), lerp(A[2], C[2], f)), o = j * NR + ((i % NR) + NR) % NR; if (r > ring[o]) ring[o] = r; } }
        }
      }
    }
    const nape = (a, y) => { const u = wrapA(a) / TAU * NR, v = (y - NB) / 3, i = Math.floor(u), j = Math.floor(v), get = (x, k) => (k < 0 || k >= NY ? 0 : ring[k * NR + ((x % NR) + NR) % NR]), mix = (m, n, f) => (m && n ? lerp(m, n, f) : Math.max(m, n)); return mix(mix(get(i, j), get(i + 1, j), u - i), mix(get(i, j + 1), get(i + 1, j + 1), u - i), v - j); };
    // jaw(a): where the chin or the jaw turns under. all(a, y): the skin at any height: head, the underside of the jaw, the neck
    const edges = new Map(), jaw = (a) => { const k = Math.round(Math.abs(wrapA(a)) * 200); let y = edges.get(k); if (y === undefined) { const b = k / 200, r = rho(b, 48) * 0.80; y = 46; while (y > -10 && rho(b, y - 1) > r) y--; edges.set(k, y); } return y; };
    const all = (a, y) => { const e = jaw(a); return Math.max(y >= e ? rho(a, y) : rho(a, e) - (e - y) * 2, nape(a, y)); };
    /* CLOTH DRAWN OVER A HEAD does not go into its hollows: it goes from the brow to the nose to the lip, and from ear to
       cheek. The far side of everything on the head (bodyMap), each hollow bridged and the whole of it ironed */
    let over = null;
    function drapeMap() {
      if (over) return over;
      const M = bodyMap(id), PAD = 72, RW = SA + PAD * 2, R = new Float32Array(RW * SE), H = new Float32Array(SA * SE), W = new Float32Array(SA * SE);
      // (a step round is as long at every height: more cells near the crown. R: the rows, their two ends lapped)
      const ST = Array.from({ length: SE }, (_, k) => Math.max(1, Math.min(6, Math.round(1 / Math.max(0.17, Math.cos((k + 0.5) / SE * PI - PI / 2))))));
      const lap = (s) => { for (let k = 0; k < SE; k++) { const o = k * RW, q = k * SA; R.set(s.subarray(q + SA - PAD, q + SA), o); R.set(s.subarray(q, q + SA), o + PAD); R.set(s.subarray(q, q + PAD), o + PAD + SA); } };
      const row = (k) => (k < 0 ? 0 : k > SE - 1 ? SE - 1 : k), G = [1, 2, 3].map((k) => Math.exp(-k * k / 5)), g0 = 1 / (1 + 2 * (G[0] + G[1] + G[2])), g1 = G[0] * g0, g2 = G[1] * g0, g3 = G[2] * g0;
      const iron = (s, d) => {
        lap(s);
        for (let k = 0; k < SE; k++) { const t = ST[k]; for (let c = 0, o = k * RW + PAD, q = k * SA; c < SA; c++, o++, q++) H[q] = R[o] * g0 + (R[o - t] + R[o + t]) * g1 + (R[o - 2 * t] + R[o + 2 * t]) * g2 + (R[o - 3 * t] + R[o + 3 * t]) * g3; }
        for (let k = 0; k < SE; k++) { const a = row(k - 1) * SA, b = row(k + 1) * SA, e = row(k - 2) * SA, f = row(k + 2) * SA, u = row(k - 3) * SA, v = row(k + 3) * SA, q = k * SA; for (let c = 0; c < SA; c++) d[q + c] = H[q + c] * g0 + (H[a + c] + H[b + c]) * g1 + (H[e + c] + H[f + c]) * g2 + (H[u + c] + H[v + c]) * g3; }
      };
      // a line across every hollow no wider than a span of cells: up and down, and round
      lap(M);
      for (let k = 0; k < SE; k++) { const t = ST[k]; for (let c = 0, q = k * SA; c < SA; c++, q++) W[q] = M[q]; for (let n = 2; n <= 12; n += 2) {
        const h = 0.5 * Math.cos(n * 0.0245), z = n * t, up = row(k + n) * RW + PAD, dn = row(k - n) * RW + PAD, on = k * RW + PAD; for (let c = 0, q = k * SA; c < SA; c++, q++) { const v = h * Math.max(R[on + c - z] + R[on + c + z], R[dn + c] + R[up + c], R[dn + c - z] + R[up + c + z], R[up + c - z] + R[dn + c + z]); if (v > W[q]) W[q] = v; }
      } }
      const A = new Float32Array(SA * SE); iron(W, A); iron(A, W);
      for (let k = 0; k < W.length; k++) if (M[k] > W[k]) W[k] = M[k];
      iron(W, A);
      return (over = A);
    }
    // the point of that cloth on the ray through p, k mm off it
    const clothAt = (M, a, b) => M[Math.max(0, Math.min(SE - 1, b)) * SA + ((a % SA) + SA) % SA];
    function drape(p, k) {
      const M = drapeMap(), x = p[0] * ux, y = p[1] * UY - HC[1], z = p[2] * uz, r = Math.sqrt(x * x + y * y + z * z) || 1e-9;
      const u = (Math.atan2(x, z) + PI) * (SA / TAU) - 0.5, v = (Math.asin(Math.max(-1, Math.min(1, y / r))) + PI / 2) * (SE / PI) - 0.5, i = Math.floor(u), j = Math.floor(v);
      const R = lerp(lerp(clothAt(M, i, j), clothAt(M, i + 1, j), u - i), lerp(clothAt(M, i, j + 1), clothAt(M, i + 1, j + 1), u - i), v - j) / r, qx = p[0] * R, qy = MID + (p[1] - MID) * R, qz = p[2] * R, l = Math.hypot(qx, qy - MID, qz) || 1, h = 1 + k / l;
      return [qx * h, MID + (qy - MID) * h, qz * h];
    }
    // out as far as that cloth, if it is further in
    function over_(p, k) { const q = drape(p, k), a = p[0] * p[0] + (p[1] - MID) * (p[1] - MID) + p[2] * p[2], b = q[0] * q[0] + (q[1] - MID) * (q[1] - MID) + q[2] * q[2]; return a >= b ? p : q; }
    const S = { ux, uz, n, rho, skin, jaw, all, clear, off, drape, over: over_, cloth: drapeMap, ear, top, brow: Y.brow.restY / UY, eye: Y.eye.y / UY, mouth: lip / UY };
    S.front = rho(0, S.brow + 20); S.back = rho(PI, S.ear.y);
    if (!own) Object.defineProperty(S, "own", { get: () => skullOf(form, true) }); else S.own = S;
    return (SKULLS[id] = S);
  }
  /* THREE POINTS HOLD A HAT: how far over the brows it sits, over the ears, and how far under or over their tops at the
     back. The line through them is a plane, bent only as much as the ears ask. */
  function seat(S, front, side, back) {
    const f = S.brow + front, b = S.ear.top + back, ae = S.ear.a, s2 = Math.sin(ae) * Math.sin(ae);
    const c = (S.ear.top + side - (f + b) / 2 - (f - b) / 2 * Math.cos(ae)) / s2;
    return (a) => (f + b) / 2 + (f - b) / 2 * Math.cos(a) + c * Math.sin(a) * Math.sin(a);
  }

  /* WHAT IT IS MADE OF: how much of each cloth in the fabric picture (twill, felt, knit, straw), how many millimetres of it
     one tile is, and its gloss */
  const FAB = {
    plain:  { w: [0, 0, 0, 0], tile: 10, gloss: 0 },
    twill:  { w: [1, 0, 0, 0], tile: 9, gloss: 0 },
    cotton: { w: [0.55, 0, 0, 0], tile: 5, gloss: 0 },
    satin:  { w: [0.22, 0, 0, 0], tile: 5, gloss: 0.75 },
    felt:   { w: [0, 1, 0, 0], tile: 46, gloss: 0 },
    leather:{ w: [0, 0.75, 0, 0], tile: 15, gloss: 0.45 },
    shell:  { w: [0, 0.5, 0, 0], tile: 20, gloss: 0.30 },
    knit:   { w: [0, 0, 1, 0], tile: 11, gloss: 0 },
    braid:  { w: [0, 0, 1, 0], tile: 22, gloss: 0.15 },
    fine:   { w: [0, 0, 0.45, 0], tile: 6, gloss: 0 },
    straw:  { w: [0, 0, 0, 1], tile: 24, gloss: 0.12 },
    ribbon: { w: [0.5, 0, 0, 0], tile: 6, gloss: 0.30 },
    web:    { w: [1, 0, 0, 0], tile: 14, gloss: 0.05 },
    mesh:   { w: [0, 0, 1, 0], tile: 4.6, gloss: 0 },
    print:  { w: [0.5, 0, 0, 0], tile: 9, gloss: 0 },
    wool:   { w: [0, 1, 0, 0], tile: 30, gloss: 0 },
    tweed:  { w: [0.85, 0.75, 0, 0], tile: 16, gloss: 0 },
    barb:   { w: [0, 0.25, 0.55, 0], tile: 7, gloss: 0 },
  };
  const PL_ = { fab: FAB.plain };
  /* A SHEET of G[j][i] points in mm (rows j, columns i) into a part. hint(i, j, p) -> the way it should look. A:
       fab    what it is made of (FAB)
       wrap   its last column is its first again (its normals are one)
       pole   its last row is one point
       panel  cut to a point: the cloth keeps its size up the panel (else it goes round once, in whole tiles, or whole reps of them)
       uvs    (i, j, p, q) -> where on the cloth it is, mm (else it goes round and up)
       sh     (i, j, p, q) -> how light, 1 the cloth's own colour
       fx     (i, j, p, q) -> [crease, folds, gloss]
       sm     (i, j, p, q) -> [mm from a seam, mm along it, mm to the first row of stitches, rows apart; under 0: one row and a groove]
       skip   (i, j) -> a quad left out
     q = { l, L, m, M }: mm along its row and the row's length, mm up its column and the column's */
  const NONE4 = [0, 0, 0, 0];
  function sheet(part, S, G, hint, A) {
    A = A || {};
    const rows = G.length, cols = G[0].length, base = part.p.length / 3, F = A.fab || FAB.twill, T = F.tile;
    if (rows < 2 || cols < 2) return base;
    const RL = [], CL = [], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let wide = 0, tall = new Float64Array(rows);
    for (let j = 0; j < rows; j++) {
      const r = new Float64Array(cols), c = new Float64Array(cols);
      for (let i = 0; i < cols; i++) { if (i) r[i] = r[i - 1] + dist(G[j][i], G[j][i - 1]); if (j) { c[i] = CL[j - 1][i] + dist(G[j][i], G[j - 1][i]); tall[j] += c[i] / cols; } }
      RL.push(r); CL.push(c); wide = Math.max(wide, r[cols - 1]);
    }
    const rp = A.rep || 1, round = A.wrap ? Math.max(1, Math.round(wide / T / rp)) * rp : wide / T, last = CL[rows - 1], q = { l: 0, L: 0, m: 0, M: 0 };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const v = G[j][i], L = RL[j][cols - 1];
      q.l = RL[j][i]; q.L = L; q.m = CL[j][i]; q.M = last[i];
      part.p.push(v[0] * S.ux, v[1] * UY, v[2] * S.uz);
      if (A.uvs) { const w = A.uvs(i, j, v, q); part.uv.push(w[0] / T, w[1] / T); } else if (A.panel) part.uv.push((q.l - L / 2) / T, CL[j][i] / T); else part.uv.push(i / (cols - 1) * round, (A.up ? CL[j][i] : tall[j]) / T);
      part.sh.push(A.sh == null ? 1 : typeof A.sh === "number" ? A.sh : A.sh(i, j, v, q));
      const f = A.fx ? A.fx(i, j, v, q) : null;
      part.fx.push(f ? f[0] : 0, f ? f[1] : 0, f && f[2] != null ? f[2] : F.gloss);
      part.fab.push(F.w[0], F.w[1], F.w[2], F.w[3]);
      const s = A.sm ? A.sm(i, j, v, q) || NONE4 : NONE4;
      part.sm.push(s[0], s[1], s[2], s[3]);
      if (A.hang) { const w = A.hang(i, j), H = part.hang || (part.hang = []), at = (base + j * cols + i) * 4; H[at] = w[0][0] * S.ux; H[at + 1] = w[0][1] * UY; H[at + 2] = w[0][2] * S.uz; H[at + 3] = w[1]; }
    }
    let flip = false;
    if (hint) {
      let vote = 0;
      const s1 = Math.max(1, (rows - 1) >> 3), s2 = Math.max(1, (cols - 1) >> 3);
      for (let jj = 0; jj < rows - 1; jj += s1) for (let ii = 0; ii < cols - 1; ii += s2) {
        const a = G[jj][ii], b = G[jj][ii + 1], d = G[jj + 1][ii], c = G[jj + 1][ii + 1], x0 = c[0] - a[0], x1 = c[1] - a[1], x2 = c[2] - a[2], y0 = d[0] - b[0], y1 = d[1] - b[1], y2 = d[2] - b[2], to = hint(ii, jj, a), l = V.len(to) || 1;
        vote += (x1 * y2 - x2 * y1) * (to[0] / l) + (x2 * y0 - x0 * y2) * (to[1] / l) + (x0 * y1 - x1 * y0) * (to[2] / l);
      }
      flip = vote < 0;
    }
    const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      if (A.skip && A.skip(i, j)) continue;
      const a = base + j * cols + i, b = a + 1, d = a + cols, c = d + 1, A0 = G[j][i], B0 = G[j][i + 1], C0 = G[j + 1][i + 1], D0 = G[j + 1][i];
      // (the shorter way across: a long way across a bent quad is a crease)
      if (dist(A0, C0) <= dist(B0, D0) + 1e-6) {
        if (!same(A0, B0) && !same(B0, C0)) { if (flip) part.ix.push(a, c, b); else part.ix.push(a, b, c); }
        if (!same(C0, D0) && !same(A0, D0)) { if (flip) part.ix.push(a, d, c); else part.ix.push(a, c, d); }
      } else {
        if (!same(A0, B0) && !same(A0, D0)) { if (flip) part.ix.push(a, d, b); else part.ix.push(a, b, d); }
        if (!same(B0, C0) && !same(C0, D0)) { if (flip) part.ix.push(b, d, c); else part.ix.push(b, c, d); }
      }
    }
    if (A.wrap) for (let j = 0; j < rows; j++) part.weld.push([base + j * cols, base + j * cols + cols - 1]);
    if (A.pole) { const w = []; for (let i = 0; i < cols; i++) w.push(base + (rows - 1) * cols + i); part.weld.push(w); }
    return base;
  }
  // closed(n, f): n columns round and the first one again
  const round = (n, f) => { const r = []; for (let i = 0; i < n; i++) r.push(f(i / n * TAU, i)); r.push(r[0].slice()); return r; };
  const turns = (n) => { const r = []; for (let i = 0; i <= n; i++) r.push(i / n * TAU); return r; };
  // smooth noise, -1..1, the same everywhere for ever
  function lat(x, y, z) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; }
  function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = sm01(x - xi), fy = sm01(y - yi), fz = sm01(z - zi);
    const xj = xi + 1, yj = yi + 1, zj = zi + 1;
    return lerp(lerp(lerp(lat(xi, yi, zi), lat(xj, yi, zi), fx), lerp(lat(xi, yj, zi), lat(xj, yj, zi), fx), fy), lerp(lerp(lat(xi, yi, zj), lat(xj, yi, zj), fx), lerp(lat(xi, yj, zj), lat(xj, yj, zj), fx), fy), fz);
  }
  const bell = (x) => Math.exp(-x * x);
  // a smooth line through numbers k at t 0..1, flat at its ends if it is asked for
  const knot = (k, j, x) => (x === undefined ? k[j] : k[j][x]);
  function spline(k, t, x) {
    const n = k.length - 1, f = cl01(t) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
    const b = knot(k, i, x), c = knot(k, i + 1, x), a = i ? knot(k, i - 1, x) : 2 * b - c, d = i + 2 <= n ? knot(k, i + 2, x) : 2 * c - b;
    return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  }
  /* A CLOTH HUNG OVER A NET: K[r][c] points in mm, r from its edge back, c from the middle line outwards on the +x side (the
     other side is its mirror). at(s, u): s 0..1 from the edge back, u -1..1 from hem to hem over the middle */
  function netOf(K) {
    return function (s, u) {
      const c = Math.abs(u), m = K.map((row) => [spline(row, c, 0), spline(row, c, 1), spline(row, c, 2)]);
      return [spline(m, s, 0) * (u < 0 ? -1 : 1), spline(m, s, 1), spline(m, s, 2)];
    };
  }
  const MIDP = [0, MID, 0], OUTM = (i, j, p) => V.sub(p, MIDP), UPM = () => [0, 1, 0], DOWNM = () => [0, -1, 0];

  /* A CROWN OF CLOTH, from its band to its top: straight up at first and over in a curve, squarer (n) or rounder. at(a, t) is a
     point of it. o: B band line; gap off the skin at the band; rise over the skull; top z; n(a); min off the skin; bump(a, t, p) mm out */
  function crownOf(S, o) {
    const yT = S.top + o.rise, zT = o.z || 0, base = new Map();
    const at0 = (a) => { let b = base.get(a); if (!b) { const y = o.B(a), p = S.skin(a, y), q = S.n(p), h = Math.hypot(q[0], q[2]) || 1; base.set(a, b = [Math.hypot(p[0] + q[0] / h * o.gap, p[2] + q[2] / h * o.gap), y, Math.atan2(p[0] + q[0] / h * o.gap, p[2] + q[2] / h * o.gap)]); } return b; };
    function raw(a, f) {
      const b = at0(a), e = 2 / (typeof o.n === "function" ? o.n(a) : o.n), u = Math.pow(Math.max(0, Math.cos(f)), e), w = Math.pow(Math.sin(f), e);
      return [Math.sin(b[2]) * b[0] * u, b[1] + (yT - b[1]) * w, Math.cos(b[2]) * b[0] * u + zT * w];
    }
    // t 0..1 from the band to the top; h: an opening is cut that many mm up from the band, and what is lower lies on its edge
    function at(a, t, h) {
      let f = PI / 2 * t;
      if (h > 0) { const b = at0(a), e = 2 / (typeof o.n === "function" ? o.n(a) : o.n); f = Math.max(f, Math.asin(Math.min(1, Math.pow(h / (yT - b[1]), 1 / e)))); }
      const k = Math.min(o.min, 1.2 + (o.min - 1.2) * sm01(t * 6)); let p = o.over ? S.over(raw(a, f), k) : S.clear(raw(a, f), k);
      if (o.bump) { const k = o.bump(a, t, p); if (k) { const d = V.norm([p[0], (p[1] - MID) * 0.8, p[2]]); p = [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k]; } }
      return p;
    }
    // the t of the point h mm over the band
    function up(a, h) { const b = at0(a), e = 2 / (typeof o.n === "function" ? o.n(a) : o.n); return Math.asin(Math.min(1, Math.pow(Math.max(0, h) / (yT - b[1]), 1 / e))) / (PI / 2); }
    return { at, up, yT, zT };
  }
  /* THE EDGE OF A CROWN, turned under and in to the skin: the loop `row` of its lowest corners. th: how thick the cloth is
     there. deep: how far up inside it goes (what is seen of the sweatband) */
  function hem(part, S, row, th, A, deep) {
    const G = [[], [], [], []];
    for (let i = 0; i < row.length; i++) {
      const p = row[i], a = Math.atan2(p[0], p[2]), r = Math.hypot(p[0], p[2]) || 1, d = [p[0] / r, 0, p[2] / r], q = S.off(a, p[1] + 1.2, 0.9), h = S.off(a, p[1] + (deep || 9), 0.7);
      G[0].push(p); G[1].push([p[0] - d[0] * th * 0.45, p[1] - th * 0.55, p[2] - d[2] * th * 0.45]); G[2].push(q); G[3].push(h);
    }
    if (A && A.open) G.pop();
    const sh = [0.96, 0.78, 0.5, 0.36];
    sheet(part, S, G, DOWNM, Object.assign({ wrap: true, sh: (i, j) => sh[j] }, A));
  }
  /* A PEAK: a stiff leaf sewn to the band from temple to temple, bent over the brow like a roof tile. o: B band line; rot
     (worn backward); a0 half its angle at the band; wide half its width; out how far it stands off the brow; sag its bend;
     drop how far its tip is below its root; belly mm it is domed; th; rows of stitches so far apart; roles */
  function peakLeaf(P, S, o) {
    const n = o.cols, M = [], rot = o.rot || 0, cr = Math.cos(rot), sr = Math.sin(rot), rows = o.rows;
    const at = (a) => { const y = o.B(a + rot) + (o.up || 1.5), p = S.off(a + rot, y, o.gap != null ? o.gap : 2.4); return [p[0] * cr - p[2] * sr, p[1], p[0] * sr + p[2] * cr]; };
    const mid = at(0), end = at(o.a0), W = o.wide, zT = mid[2] + o.out, zc = end[2], I = [], O = [];
    for (let i = 0; i <= n; i++) {
      const w = i / n * 2 - 1, u = Math.sign(w) * (1 - Math.pow(1 - Math.abs(w), 1.15)), f = u * PI / 2, k = sm01((Math.abs(u) - 0.62) / 0.38), p = at(u * o.a0);
      const x = W * Math.sin(f) - Math.sign(u) * (W - Math.abs(end[0]) - 1) * k, z = zc + (zT - zc) * Math.pow(Math.max(0, Math.cos(f)), o.square || 0.86);
      I.push(p); O.push([x, mid[1] - o.drop - o.sag * (x / W) * (x / W) + (o.drop * 0.8) * sm01((zT - z) / (zT - zc) * 0.9), z]);
    }
    for (let j = 0; j <= rows; j++) {
      const v = Math.pow(j / rows, 0.9);
      M.push(I.map((p, i) => { const q = O[i], w = (i / n * 2 - 1), y = lerp(p[1], q[1], v) + (o.belly || 0) * Math.sin(PI * v) * (1 - w * w); return [lerp(p[0], q[0], v), y, lerp(p[2], q[2], v)]; }));
    }
    leaf(P, S, M.map((r) => r.map((p) => [p[0] * cr + p[2] * sr, p[1], -p[0] * sr + p[2] * cr])), o);
  }
  /* A LEAF WITH A THICKNESS from its middle M[j][i], root (j 0) to rim: its top, its underside, and a round edge. o: th; wrap;
     roles {top, under, edge}; fab, underFab; rows (mm between rows of stitches, 0 none), first (mm from the rim to the first); sh, underSh;
     out: the way its top looks (or a hint(i, j, p)); seam: its root is the line where its two halves are sewn together */
  function leaf(P, S, M, o) {
    const R = M.length, C = M[0].length, wrap = !!o.wrap, N = [], th = (i, j) => (typeof o.th === "function" ? o.th(i, j) : o.th) / 2;
    for (let j = 0; j < R; j++) { const row = []; for (let i = 0; i < C; i++) {
      const a = M[j][wrap && i === C - 1 ? 1 : Math.min(C - 1, i + 1)], b = M[j][wrap && i === 0 ? C - 2 : Math.max(0, i - 1)], c = M[Math.min(R - 1, j + 1)][i], d = M[Math.max(0, j - 1)][i];
      const x0 = a[0] - b[0], x1 = a[1] - b[1], x2 = a[2] - b[2], y0 = c[0] - d[0], y1 = c[1] - d[1], y2 = c[2] - d[2], q = [x1 * y2 - x2 * y1, x2 * y0 - x0 * y2, x0 * y1 - x1 * y0]; let l = V.len(q);
      if (l < 1e-6) { const u = j ? N[j - 1][i] : null; q[0] = u ? u[0] : 0; q[1] = u ? u[1] : 1; q[2] = u ? u[2] : 0; l = V.len(q); } l = l || 1; q[0] /= l; q[1] /= l; q[2] /= l; row.push(q);
    } N.push(row); }
    const face = o.out || [0, 1, 0], faceOf = typeof face === "function" ? (j, i) => V.norm(face(i, j, M[j][i])) : () => face; let up = 0; for (let j = 1; j < R; j++) for (let i = 0; i < C; i++) up += V.dot(N[j][i], faceOf(j, i)); if (up < 0) for (const r of N) for (const q of r) { q[0] = -q[0]; q[1] = -q[1]; q[2] = -q[2]; }
    if (o.seam) for (const q of N[0]) { q[0] = 0; const l = V.len(q) || 1; q[1] /= l; q[2] /= l; }
    const side = (k) => M.map((r, j) => r.map((p, i) => { const t = th(i, j) * k, q = N[j][i]; return [p[0] + q[0] * t, p[1] + q[1] * t, p[2] + q[2] * t]; }));
    const top = side(1), bot = side(-1), roles = o.roles || {}, st = o.stitch ? (i, j, p, q) => [q.M - q.m, edgeLen(M, i), o.first || 5, o.stitch] : null;
    const edgeLen = (function () { let L = null; return function (M, i) { if (!L) { L = [0]; for (let k = 1; k < C; k++) L.push(L[k - 1] + V.len(V.sub(M[R - 1][k], M[R - 1][k - 1]))); } return L[i]; }; })();
    const A = { fab: o.fab, wrap: wrap, up: o.up, sm: st, sh: o.sh, fx: o.fx, panel: o.panel, uvs: o.uvs }, B = { fab: o.underFab || o.fab, wrap: wrap, up: o.up, sm: st, sh: o.underSh != null ? o.underSh : 0.9, fx: o.underFx, panel: o.panel, uvs: o.uvs };
    const b1 = sheet(P(roles.top || "main"), S, top, (i, j) => N[j][i], A), b2 = sheet(P(roles.under || "under"), S, bot, (i, j) => V.mul(N[j][i], -1), B);
    if (o.seam) for (let i = 0; i < C / 2; i++) { P(roles.top || "main").weld.push([b1 + i, b1 + C - 1 - i]); P(roles.under || "under").weld.push([b2 + i, b2 + C - 1 - i]); }
    // the rim, and an open leaf's two ends, rolled
    const roll = (pts, k3) => {
      const G = []; const K = o.round || 3;
      for (let k = 0; k <= K; k++) { const f = k / K * PI; G.push(pts.map((e) => { const c = Math.cos(f) * e.t, s = Math.sin(f) * e.t * (o.bulge || 1); return [e.p[0] + e.n[0] * c + e.o[0] * s, e.p[1] + e.n[1] * c + e.o[1] * s, e.p[2] + e.n[2] * c + e.o[2] * s]; })); }
      sheet(P(roles.edge || roles.top || "main"), S, G, (i) => pts[i].o, { fab: o.edgeFab || o.fab, wrap: k3, sh: o.edgeSh != null ? o.edgeSh : 1.0, fx: o.fx ? (i, j, p, q) => o.fx(i, R - 1, p, q) : null });
    };
    const outOf = (p, q, n) => { let d = V.sub(p, q); d = V.sub(d, V.mul(n, V.dot(d, n))); return V.norm(d); };
    const rim = (j, j2) => { const e = []; for (let i = 0; i < C; i++) { const p = M[j][i], q = V.len(V.sub(p, M[j2][i])) > 0.02 ? M[j2][i] : M[0][Math.max(1, Math.min(C - 2, i))]; e.push({ p: p, n: N[j][i], o: outOf(p, q, N[j][i]), t: th(i, j) }); } roll(e, wrap); };
    rim(R - 1, R - 2); if (o.both) rim(0, 1);
    if (!wrap && o.ends) for (const i of [0, C - 1]) { const e = []; for (let j = 0; j < R; j++) e.push({ p: M[j][i], n: N[j][i], o: outOf(M[j][i], M[j][i ? C - 2 : 1], N[j][i]), t: th(i, j) }); roll(e, false); }
    return { top, bot, N };
  }
  /* A BAND ROUND SOMETHING: pts[i] a point on it (mm), nrm[i] out of it, w its height (up: the way it stands), t its thickness.
     Four faces and soft corners, open or closed. */
  function strip(part, S, pts, nrm, up, w, t, A, closed) {
    const n = pts.length, G = [[], [], [], [], [], [], []], W = typeof w === "function" ? w : () => w;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = nrm[i], u = typeof up === "function" ? up(i) : up, h = W(i / (n - 1)) / 2, c = Math.min(0.8, t * 0.45, h * 0.4), at = (y, o) => [p[0] + u[0] * y + q[0] * o, p[1] + u[1] * y + q[1] * o, p[2] + u[2] * y + q[2] * o];
      G[0].push(at(-h, 0)); G[1].push(at(-h, t - c)); G[2].push(at(-h + c, t)); G[3].push(at(0, t)); G[4].push(at(h - c, t)); G[5].push(at(h, t - c)); G[6].push(at(h, 0));
    }
    sheet(part, S, G, (i) => nrm[i], Object.assign({ wrap: !!closed }, A));
    if (!closed) for (const i of [0, n - 1]) { const d = V.norm(V.sub(pts[i], pts[i ? n - 2 : 1])); sheet(part, S, [[G[0][i], G[1][i], G[2][i]], [G[6][i], G[5][i], G[4][i]]], () => d, A); }
  }
  /* A FLAT BAND OF CLOTH ROUND A HEAD, lying on whatever is there: path = [[a, y], ...] its middle, w(k) its width, t thick, off
     mm off the head, k of the way along 0..1. A.back: with an inner side, where it stands far enough off for one to see it */
  function sash(part, S, path, w, t, off, A, closed) {
    const n = path.length, G = [], F = [-1, -0.94, -0.45, 0, 0.45, 0.94, 1], W = typeof w === "function" ? w : () => w, O = typeof off === "function" ? off : () => off;
    for (let j = -1; j <= F.length; j++) { const u = F[Math.max(0, Math.min(6, j))], in_ = j < 0 || j === F.length; G.push(path.map(([a, y], i) => { const k = i / (n - 1), h = y + u * W(k) / 2, r = Math.max(48, S.rho(a, Math.min(S.top - 6, Math.max(34, h)))); return S.drape([Math.sin(a) * r, h, Math.cos(a) * r], O(k) + (in_ ? 0 : t)); })); }
    const in_ = A && A.back ? G.push(G[0]) - 2 : 99;
    sheet(part, S, G, (i, j) => (j > in_ ? V.sub(MIDP, G[4][i]) : V.sub(G[4][i], MIDP)), Object.assign({ wrap: !!closed }, A));
  }
  // a round cord along pts lying on what nrm looks out of, r thick
  function cord(part, S, pts, nrm, r, sides, A, closed) {
    const n = pts.length, G = []; for (let s = 0; s <= sides; s++) G.push([]);
    for (let i = 0; i < n; i++) {
      const T = V.norm(V.sub(pts[closed && i === n - 1 ? 1 : Math.min(n - 1, i + 1)], pts[closed && i === 0 ? n - 2 : Math.max(0, i - 1)])), N0 = V.norm(V.sub(nrm[i], V.mul(T, V.dot(nrm[i], T)))), B = V.cross(T, N0), k = typeof r === "function" ? r(i / (n - 1)) : r;
      for (let s = 0; s <= sides; s++) { const f = s / sides * TAU, c = Math.cos(f) * k, d = Math.sin(f) * k; G[s].push([pts[i][0] + N0[0] * (k + c) + B[0] * d, pts[i][1] + N0[1] * (k + c) + B[1] * d, pts[i][2] + N0[2] * (k + c) + B[2] * d]); }
    }
    const M = pts.map((p, i) => V.add(p, V.mul(nrm[i], typeof r === "function" ? r(i / (n - 1)) : r)));
    const base = sheet(part, S, G, (i, j, p) => V.sub(p, M[i]), A);
    if (!closed) for (const i of [0, n - 1]) { const d = V.norm(V.sub(pts[i], pts[i ? n - 2 : 1])); sheet(part, S, [G.map((g) => g[i]), G.map(() => M[i])], () => d, A); }
    return base;
  }
  // a dome on a surface: a button, a rivet, a stud. sq: how flat its top is
  function stud(part, S, p, n, r, h, seg, A) {
    const z = V.norm(n), x = V.norm(V.cross(Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], z)), y = V.cross(z, x), G = [];
    for (const f of [0, 0.4, 0.75, 1]) { const u = Math.cos(f * PI / 2) * r, w = Math.sin(f * PI / 2) * h; G.push(turns(seg).map((a) => { const c = Math.cos(a) * u, s = Math.sin(a) * u; return [p[0] + x[0] * c + y[0] * s + z[0] * w, p[1] + x[1] * c + y[1] * s + z[1] * w, p[2] + x[2] * c + y[2] * s + z[2] * w]; })); }
    sheet(part, S, G, () => z, Object.assign({ wrap: true, pole: true }, A));
  }
  // a ring sewn round a hole: a cap's eyelet
  function eyelet(part, S, p, n, r, A) {
    const z = V.norm(n), x = V.norm(V.cross([0, 1, 0], z)), y = V.cross(z, x), at = (u, w) => turns(8).map((a) => { const c = Math.cos(a) * u, s = Math.sin(a) * u; return [p[0] + x[0] * c + y[0] * s + z[0] * w, p[1] + x[1] * c + y[1] * s + z[1] * w, p[2] + x[2] * c + y[2] * s + z[2] * w]; });
    const sh = [0.86, 1.05, 0.9, 0.16];
    sheet(part, S, [at(r, 0), at(r * 0.72, 0.8), at(r * 0.42, 0.55), at(0.01, -0.2)], () => z, Object.assign({ wrap: true, sh: (i, j) => sh[j] }, A));
  }
  // any three.js shape given in mm, by a matrix in mm
  function solid(part, S, geo, m, A) {
    A = A || {};
    const F = A.fab || FAB.plain, g = geo.index ? geo.toNonIndexed() : geo, pos = g.attributes.position, uv = g.attributes.uv, base = part.p.length / 3, v = new THREE.Vector3(), flip = m.determinant() < 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m); part.p.push(v.x * S.ux, v.y * UY, v.z * S.uz);
      part.uv.push(uv ? uv.getX(i) * (A.reps || 1) : 0, uv ? uv.getY(i) * (A.reps || 1) : 0); part.sh.push(A.sh == null ? 1 : A.sh); part.fx.push(0, 0, A.gloss != null ? A.gloss : F.gloss); part.fab.push(F.w[0], F.w[1], F.w[2], F.w[3]); part.sm.push(0, 0, 0, 0);
    }
    for (let i = 0; i < pos.count; i += 3) if (flip) part.ix.push(base + i, base + i + 2, base + i + 1); else part.ix.push(base + i, base + i + 1, base + i + 2);
    if (g !== geo) g.dispose(); geo.dispose();
  }
  /* A FLAT THING WITH AN OUTLINE lying on a surface: a badge, a buckle, a patch. line: [x, y] in mm round it, d thick, b its bevel;
     on(p, o): what it is screwed to, so that its foot meets it (bend: all of it is bent to it) */
  function plate(part, S, p, n, up, line, d, b, A) {
    const z = V.norm(n), x = V.norm(V.cross(up, z)), y = V.cross(z, x), at = (u, v, w) => [p[0] + x[0] * u + y[0] * v + z[0] * w, p[1] + x[1] * u + y[1] * v + z[1] * w, p[2] + x[2] * u + y[2] * v + z[2] * w];
    let cx = 0, cy = 0; for (const q of line) { cx += q[0] / line.length; cy += q[1] / line.length; }
    const on = A && A.on, ring = (k, w) => { const r = line.map((q) => { const u = cx + (q[0] - cx) * k, v = cy + (q[1] - cy) * k; return on && (A.bend || w <= 0) ? on(at(u, v, 0), w <= 0 ? -1 : w) : at(u, v, w); }); r.push(r[0].slice()); return r; };
    let big = 1; for (const q of line) big = Math.max(big, Math.hypot(q[0] - cx, q[1] - cy));
    const k = 1 - (b || 0) / big, G = [ring(1, 0), ring(1, d - (b || 0)), ring(k, d)], O = Object.assign({ wrap: true }, A);
    sheet(part, S, G, (i, j, q) => V.sub(q, p), O);
    sheet(part, S, [ring(k, d), ring(0.001, d + ((A && A.dome) || 0))], () => z, O);
  }
  const box2 = (w, h, r) => { const o = [], c = r == null ? 1 : r; for (const [sx, sy, f0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (const f of [0, 45, 90]) { const t = (f0 + f) * PI / 180; o.push([sx * (w / 2 - c) + Math.cos(t) * c, sy * (h / 2 - c) + Math.sin(t) * c]); } return o; };
  // a wire frame round a strap
  function buckle(part, S, p, n, up, w, h, r) {
    const z = V.norm(n), x = V.norm(V.cross(up, z)), y = V.cross(z, x), L = box2(w, h, 3), pts = [], nr = [];
    for (const q of L) { pts.push([p[0] + x[0] * q[0] + y[0] * q[1], p[1] + x[1] * q[0] + y[1] * q[1], p[2] + x[2] * q[0] + y[2] * q[1]]); nr.push(z); }
    pts.push(pts[0].slice()); nr.push(z);
    cord(part, S, pts, nr, r / 2, 5, { fab: FAB.plain, wrap: false }, true);
  }

  /* =====================================================================
     THE KINDS. Each builder: (lod, form, variant) -> { P, cover }.
     Roles: main (the hat's colour), under (underbrim / a darker shade of
     main), accent (band / ribbon / stripe), trim (black edging / cord),
     hard (polymer furniture), strap (webbing), metal (badge, buttons),
     peak (a glossy black visor), smoke (a tinted helmet visor), clear (a
     transparent face shield).
     cover: what the hat does to hair under it — band(a) the band line,
     room(a, y) the hair allowed above the scalp under it, or slice / hide.
     ===================================================================== */
  const Q = (lod, near, far) => (lod ? far : near);
  /* A BALL CAP: six panels, the seams between them, eyelets, a button; a stiff front (snap, trucker: tall buckram, else it lies
     closer); a peak with rows of stitches; a gap behind with its strap, and hair to be seen in it. back: the whole of it
     turned round, the band stays where a head has it. */
  function buildBallcap(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod;
    const rot = v === "back" ? PI : 0, truck = v === "trucker", tall = v === "snap" || truck, flat = v === "snap";
    const B = rot ? seat(S, 33, 12, -8) : seat(S, tall ? 27 : 24, 12, -9);
    const wrink = (p, k) => k * (noise3(p[0] / 26 + 3, p[1] / 13, p[2] / 26) + 0.5 * noise3(p[0] / 11, p[1] / 8 + 7, p[2] / 11));
    const C = crownOf(S, {
      B: B, gap: 3.4, rise: tall ? 21 : 16, z: rot ? -7 : 5, min: 6,
      n: (a) => { const c = Math.cos(a - rot); return tall ? 2.5 + 0.6 * Math.max(0, c) : 2.4 + 0.3 * Math.max(0, c) - 0.15 * Math.max(0, -c); },
      bump: (a, t, p) => { const c = Math.cos(a - rot); return tall && c > 0 ? 3.5 * c * Math.sin(PI * Math.min(1, t * 1.1)) : 0; },
    });
    // the gap: an arch over the strap
    const aw = 43, ah = 44, rb = S.rho(PI + rot, B(PI + rot)) + 3, open = (ac) => { const x = Math.sin(wrapA(ac - PI)) * rb; return Math.abs(wrapA(ac - PI)) < 1 && Math.abs(x) < aw ? ah * Math.pow(1 - x * x / (aw * aw), 0.5) : 0; };
    const R = Q(lod, 11, 5), near = Q(lod, 8, 4), six = PI / 3, rim = [], seams = [];
    for (let k = 0; k < 6; k++) {
      // (columns at the feet of the arch, or its curve is a flight of steps)
      let A = []; for (let i = 0; i <= near; i++) A.push(k * six + i / near * six);
      const wA = Math.asin(aw / rb);
      if (k === 2 || k === 3) {
        A = [k * six]; const st = far ? 2 : 3, run = six - wA, go = [];
        for (let i = 1; i < st; i++) go.push(i / st * run);
        for (const f of far ? [90, 50, 0] : [90, 80, 66, 50, 34, 17, 0]) go.push(six - Math.asin(aw * Math.sin(f * PI / 180) / rb));
        A = k === 2 ? A.concat(go.map((x) => k * six + x)) : go.map((x) => (k + 1) * six - x).reverse().concat([(k + 1) * six]);
      }
      const front = k === 0 || k === 5, net = truck && !front, G = [], n = A.length - 1, mid = (k + 0.5) * six;
      for (let j = 0; j <= R; j++) {
        const t = Math.pow(j / R, 0.92);
        G.push(A.map((ac) => {
          const a = ac + rot, h = open(ac), p = C.at(a, t, h), u = wrapA(ac - mid) / (six / 2), w = 1 - u * u;
          const puff = (far ? 0.8 : 1) * (tall && front ? 0.7 : 1.7) * w * Math.sin(PI * Math.min(1, 0.12 + t * 0.9)) + (far ? 0 : wrink(p, tall && front ? 0.25 : front ? 0.7 : 1.25) * w * (1 - t * 0.5));
          const d = V.norm([p[0], (p[1] - MID) * 0.8, p[2]]);
          return [p[0] + d[0] * puff, p[1] + d[1] * puff, p[2] + d[2] * puff];
        }));
      }
      sheet(P(net ? "accent" : "main"), S, G, OUTM, {
        fab: net ? FAB.mesh : FAB.twill, panel: true,
        sm: far ? null : (i, j, p, q) => [Math.min(q.l, q.L - q.l), q.m, 3.4, -9],
        sh: (i, j, p) => (0.95 + 0.05 * j / R) * (0.985 + 0.03 * noise3(p[0] / 30, p[1] / 30, p[2] / 30)) * (j === 0 ? 0.95 : 1),
      });
      for (let i = 0; i < n; i++) rim.push(G[0][i]);
      seams.push(G);
    }
    rim.push(rim[0].slice());
    hem(P("under"), S, rim, 2.4, { fab: FAB.cotton });
    // the peak
    const cols = Q(lod, 20, 10);
    peakLeaf(P, S, {
      B: B, rot: rot, a0: 1.10, wide: flat ? 90 : 85, out: flat ? 74 : 69, sag: flat ? 5 : truck ? 16 : 22, drop: flat ? 5 : 10, belly: flat ? 0.6 : 2.6, th: 3.4, square: flat ? 0.70 : 0.82,
      cols: cols, rows: Q(lod, 6, 3), roles: { top: truck ? "accent" : "main", under: "under", edge: truck ? "accent" : "main" }, fab: FAB.twill,
      stitch: far ? 0 : 7, first: 5.5, round: Q(lod, 3, 2),
      sh: (i, j) => [0.80, 0.93][j] || 1, underSh: (i, j) => [0.66, 0.84, 0.95][j] || 1,
    });
    if (!far) {
      const top = seams[0][R][0], up = [0, 1, 0];
      stud(P("main"), S, [top[0], top[1] - 0.6, top[2]], V.norm([0, 1, top[2] / 260]), 6.4, 4.2, 10, { fab: FAB.twill, sh: 1.02 });
      for (let k = 0; k < 6; k++) if (!(truck && k > 0 && k < 5)) {
        const G = seams[k], m = k === 2 ? 2 : k === 3 ? G[0].length - 4 : (G[0].length >> 1) - (k === 0 ? 0 : 1), a = G[6][m], b = G[6][m + 1], c = G[7][m + 1], d = G[7][m];
        let nn = V.norm(V.cross(V.sub(c, a), V.sub(d, b))); if (nn[1] < 0) nn = V.mul(nn, -1);
        eyelet(P("main"), S, V.mul(V.add(V.add(a, b), V.add(c, d)), 0.25), nn, 4.6, { fab: FAB.cotton });
      }
      // the strap across the gap: a cap of cloth has cloth and a buckle, a snapback two leaves of plastic with their pegs
      const wS = Math.asin(aw / rb) + 0.10, pts = [], nr = [], K = 14;
      for (let k = 0; k <= K; k++) { const a = PI + rot - wS + k / K * 2 * wS, y = B(a) + 9.5, p = S.off(a, y, lerp(1.0, 3.4, sm01(Math.min(k, K - k) / 3))); pts.push(p); nr.push(V.norm([p[0], 0, p[2]])); }
      strip(P(tall ? "trim" : "main"), S, pts, nr, [0, 1, 0], tall ? 17 : 16, tall ? 1.8 : 2.2, { fab: tall ? FAB.plain : FAB.twill, sh: tall ? 1 : 0.92, sm: tall ? null : (i, j, p, q) => [Math.min(q.m, q.M - q.m), q.l, 2.4, -9] });
      const mid = K >> 1;
      if (tall) for (let k = 3; k <= K - 3; k++) stud(P("trim"), S, V.add(pts[k], V.mul(nr[k], 1.6)), nr[k], 2.3, 1.3, 6, { fab: FAB.plain, sh: 1.25 });
      else buckle(P("metal"), S, V.add(pts[mid + 2], V.mul(nr[mid + 2], 1.8)), nr[mid + 2], up, 15, 19, 1.7);
    }
    const room = (a, y) => { const ac = a - rot, h = open(ac), over = y / UY - B(a); return h > 0 && over < h ? HA_HAIR + 0.0055 + 0.0175 * sm01((over - 19) / 5) * (1 - sm01((over - h + 10) / 6)) : HA_HAIR; };
    return { P, cover: { band: (a) => B(a) * UY, room: room, gap: [PI + rot, [-3, -2, -1, 0, 1, 2, 3].map((q) => [0, q / 3 * Math.asin(aw / rb)]).concat([20, 30, 41].map((y) => [1, y * UY]))] } };
  }

  // an outline from its right half: [x, y] from the bottom to the top, and its mirror
  const both = (h) => h.concat(h.slice().reverse().filter((p) => Math.abs(p[0]) > 0.01).map((p) => [-p[0], p[1]]));
  const SHIELD = both([[0, -27], [8, -23], [15, -16], [19, -6], [19.5, 3], [18, 9], [21, 13.5], [16, 17.5], [9.5, 15.5], [4.5, 18.5], [0, 19.5]]);
  const EAGLE = both([[0, 15], [4, 17], [6, 20.5], [13, 19], [21, 22], [26, 28], [20, 29.5], [12, 28.5], [6, 27], [3.6, 31], [0, 32.5]]);
  const starLine = (n, R, r) => { const o = []; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU + PI / 2, k = i & 1 ? r : R; o.push([Math.cos(a) * k, Math.sin(a) * k]); } return o; };
  const ringLine = (n, r, q) => { const o = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; o.push([Math.cos(a) * r, Math.sin(a) * (q || r)]); } return o; };
  /* A CAP BADGE, stamped: shield (a city's police: an eagle over it, a scroll, the seal in its middle), star (a sheriff's, balls
     on its points), crest (wings of laurel round a shield), k times its size */
  function capBadge(part, S, lod, p, n, style, k) {
    const z = V.norm(n), x = V.norm(V.cross([0, 1, 0], z)), y = V.cross(z, x), sc = (L) => L.map((q) => [q[0] * k, q[1] * k]), at = (u, v, w) => [p[0] + (x[0] * u + y[0] * v + z[0] * w) * k, p[1] + (x[1] * u + y[1] * v + z[1] * w) * k, p[2] + (x[2] * u + y[2] * v + z[2] * w) * k], O = { fab: FAB.plain };
    const flat = (L, d, b, w, up, A) => plate(part, S, w ? at(w[0], w[1], w[2] || 0) : p, z, up || [0, 1, 0], sc(L), d * k, b * k, Object.assign({}, O, A));
    if (lod) { flat(style === "star" ? starLine(6, 23, 12) : style === "crest" ? ringLine(8, 24, 17) : both([[0, -27], [17, -12], [19, 12], [0, 30]]), 2.4, 1.6); return; }
    if (style === "shield") {
      flat(SHIELD, 2.0, 1.4); flat(SHIELD.map((q) => [q[0] * 0.82, (q[1] + 2) * 0.82 - 2]), 2.9, 0.8); flat(EAGLE, 2.8, 1.6);
      flat(ringLine(14, 9.6), 3.9, 0.9, [0, 1]); stud(part, S, at(0, 1, 3.6), z, 6.6 * k, 1.8 * k, 10, O);
      flat(box2(29, 5, 1.4), 4.0, 0.9, [0, 13]); flat(box2(22, 4.6, 1.2), 4.0, 0.9, [0, -13]);
    } else if (style === "star") {
      const N = 6; flat(starLine(N, 23, 12.5), 2.2, 1.7, null, null, { dome: 1.2 * k }); flat(ringLine(18, 12), 3.6, 0.9); flat(ringLine(14, 8.2), 4.4, 0.8); stud(part, S, at(0, 0, 4.2), z, 5.4 * k, 1.6 * k, 8, O);
      for (let i = 0; i < N; i++) { const a = i / N * TAU + PI / 2; stud(part, S, at(Math.cos(a) * 23, Math.sin(a) * 23, 0), z, 2.9 * k, 3.2 * k, 6, O); }
    } else {
      // two sprays of leaves, crossed below, a shield in them and a star over it
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
        const a = -PI / 2 + s * (0.30 + i * 0.36), px = Math.cos(a) * 25, py = Math.sin(a) * 18 - 1, d = a + s * (PI / 2 - 0.35), L = [[0, 0], [2.6, 3.4], [2.3, 7], [0, 10.5], [-2.3, 7], [-2.6, 3.4]], c = Math.cos(d - PI / 2), q = Math.sin(d - PI / 2);
        flat(L.map((t) => [t[0] * c - t[1] * q + px, t[0] * q + t[1] * c + py]), 2.2, 1.1);
      }
      const L = both([[0, -13], [6, -9], [9, -2], [9.4, 6], [5, 8.4], [0, 7]]); flat(L, 3.0, 1.2); flat(L.map((q) => [q[0] * 0.72, q[1] * 0.72 - 0.6]), 4.0, 0.8); flat(starLine(5, 6.5, 2.8), 3.4, 1.2, [0, 17.5]);
    }
  }
  /* A RIBBON'S BOW on a band that is r round there: at p, facing n: two loops w long and h high, gathered in a knot and lying flat */
  function bow(part, S, p, n, up, w, h, r) {
    const z = V.norm(n), x = V.norm(V.cross(up, z)), y = V.cross(z, x), at = (a, b, c) => { const d = c - a * a / (2 * r); return [0, 1, 2].map((k) => p[k] + x[k] * a + y[k] * b + z[k] * d); };
    for (const s of [-1, 1]) {
      const T = [0, 0.12, 0.28, 0.5, 0.75, 0.93, 1, 1.01], mid = [], G = T.map((t) => {
        const e = t > 1, H = h / 2 * lerp(0.34, 1, sm01(t / 0.7)), D = e ? 0 : 0.9 + 4.4 * Math.sin(PI * Math.min(1, 0.12 + 0.84 * t)), c = 0.5 + 0.9 + 4.4 * Math.sin(PI * Math.min(1, 0.12 + 0.84 * Math.min(1, t))); mid.push(at(s * (3 + t * w), 0, c));
        return turns(12).map((f) => at(s * (3 + t * w + (e ? 0 : 1.2 * Math.cos(f * 2) * t)), H * Math.cos(f), c + D * Math.sin(f) * (1 + 0.22 * Math.cos(f * 6) * (1 - t))));
      });
      sheet(part, S, G, (i, j, q) => V.sub(q, mid[j]), { fab: FAB.ribbon, wrap: true, sh: (i, j) => [0.62, 0.80, 0.96, 1.04, 1.06, 1.0, 0.86, 0.7][j] });
    }
    plate(part, S, p, z, up, box2(10, h * 0.66, 3), 7.4, 3, { fab: FAB.ribbon, sh: 1.08 });
  }
  /* A SHORT PEAK sewn to a cap band and falling away from it: at(a) a point on the band; a0 half its angle; len in the middle,
     running out to nothing at its ends; slope, slope1 how steeply it falls in the middle and at its ends */
  function visor(P, S, o) {
    const M = [], n = o.cols, m = o.rows;
    for (let j = 0; j <= m; j++) { const t = j / m, row = []; for (let i = 0; i <= n; i++) {
      const u = i / n * 2 - 1, w = Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.2)), a = w * o.a0, p = o.at(a), d = Math.max(1.2, o.len * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(w), 2.3)), 0.62)) * t, s = lerp(o.slope, o.slope1, w * w), f = a * (o.fan || 0.62), run = d * Math.cos(s), fall = d * Math.sin(s) - (o.belly || 0) * Math.sin(PI * t) * (1 - w * w);
      row.push([p[0] + Math.sin(f) * run, p[1] - fall, p[2] + Math.cos(f) * run]);
    } M.push(row); }
    leaf(P, S, M, o);
    return M;
  }
  /* A PEAKED CAP: a stiff band, four quarters going out and up to a wire in the rim, a round top; high in front, low at the
     sides. police: a black braid band, silver; captain: a white top, gold, leaves on the peak; officer: the army's; chauffeur:
     plain, all in one cloth */
  function buildPeaked(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, gold = v === "captain" || v === "officer", plain = v === "chauffeur";
    const B = seat(S, 27, 14, 6), hb = plain ? 39 : 45, n = Q(lod, 48, 24), A = turns(n), bandRole = plain ? "main" : "accent", big = v === "officer" ? 1.12 : plain ? 0.90 : 1;
    const r0 = new Map(), root = (a) => { let r = r0.get(a); if (r === undefined) { const p = S.off(a, B(a), 3.7), q = S.off(a, B(a) + 18, 3.0); r0.set(a, r = Math.max(Math.hypot(p[0], p[2]), Math.hypot(q[0], q[2]))); } return r; };
    const bandAt = (a, h, o) => { const r = root(a) + 0.05 * h + (o || 0); return [Math.sin(a) * r, B(a) + h, Math.cos(a) * r]; };
    // the wire
    const rim = (a) => { const c = Math.cos(a), s = Math.sin(a), f = Math.max(0, c), b = Math.max(0, -c), p = bandAt(a, hb); return [p[0] + s * 34 * big, B(a) + hb + 41 + 10 * Math.pow(f, 1.5) - 3 * b, p[2] + (c > 0 ? 21 : 26) * c * big]; };
    const yT = Math.max(S.top + 13, rim(0)[1] - 20);
    const rows = Q(lod, 7, 4), G = [], wrink = (p, k) => (far ? 0 : k * (noise3(p[0] / 21 + 3, p[1] / 34, p[2] / 21) + 0.5 * noise3(p[0] / 9, p[1] / 15 + 7, p[2] / 9)));
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      G.push(A.map((a) => { const b = bandAt(a, hb - 2.5, 0.6), e = rim(a), k = Math.pow(t, 0.80), f = Math.max(0, Math.cos(a)), o = 4.5 * Math.sin(PI * Math.min(1, t * 1.25)) * (1 - 0.7 * f) + wrink(b, 1.5) * Math.sin(PI * t) * (1 - 0.7 * f), y = lerp(b[1], e[1], Math.pow(t, 1.12)); return S.clear([lerp(b[0], e[0], k) + Math.sin(a) * o, y - 2.2 * Math.sin(PI * t) * (1 - f), lerp(b[2], e[2], k) + Math.cos(a) * o], 4); }));
    }
    // (the quarters are sewn at the four corners)
    const seam = (a) => { const q = ((a / (PI / 2) - 0.5) % 1 + 1) % 1; return Math.min(q, 1 - q) * (PI / 2) * 108; };
    sheet(P("main"), S, G, OUTM, { fab: FAB.twill, wrap: true, sm: far ? null : (i, j, p, q) => [seam(A[i]), q.m, 3.0, -9], sh: (i, j, p) => (j ? 0.97 : 0.70) + 0.03 * noise3(p[0] / 30, p[1] / 20, p[2] / 30) });
    const T = [], qs = far ? [1, 0.72, 0.38, 0] : [1, 0.975, 0.90, 0.76, 0.56, 0.32, 0];
    for (const q of qs) T.push(A.map((a) => { const e = rim(a), w = wrink([e[0] * q, 0, e[2] * q], 1.6) * (1 - q * q) * 2, y = lerp(yT, e[1], Math.pow(q, 2.1)) + (q < 1 ? 1.6 * (1 - q) : 0); return S.clear([e[0] * q, y + w, e[2] * q - 3 * (1 - q)], 4); }));
    sheet(P("main"), S, T, UPM, { fab: FAB.twill, wrap: true, pole: true, sh: 1 });
    if (!far) { const pts = A.map(rim), nr = pts.map((p) => V.norm([p[0], 30, p[2]])); cord(P(v === "officer" ? "accent" : "main"), S, pts.map((p, i) => V.add(p, V.mul(nr[i], -2.2))), nr, 2.1, 5, { fab: FAB.twill, sh: 0.92 }, true); }
    // the band, of ribbed black braid (or the cap's own cloth)
    const hs = far ? [0, hb] : [0, 1.4, hb / 2, hb - 1.6, hb];
    sheet(P(bandRole), S, hs.map((h, j) => A.map((a) => bandAt(a, h, !far && (j === 0 || j === hs.length - 1) ? -0.4 : j === 2 ? 0.7 : 0.4))), OUTM, { fab: plain ? FAB.twill : FAB.ribbon, wrap: true, sh: (i, j) => (far ? 1 : [0.75, 0.96, 1.05, 0.96, 0.75][j]) });
    hem(P("under"), S, A.map((a) => bandAt(a, 0, -0.4)), 2.6, { fab: FAB.cotton });
    // the peak: patent leather, black and shining above, dull below
    const M = visor(P, S, { at: (a) => bandAt(a, 2.5, -0.6), a0: 1.10, len: plain ? 47 : 53, slope: 0.66, slope1: 1.12, belly: 2.2, th: 2.6, cols: Q(lod, 22, 10), rows: Q(lod, 5, 3), roles: { top: "peak", under: "trim", edge: "peak" }, fab: FAB.plain, round: Q(lod, 3, 2), underSh: (i, j) => [0.7, 0.9][j] || 1.1 });
    if (v === "captain") {
      // gold leaves worked on the peak, in two sprays from its middle
      const m = M.length - 1, nn = M[0].length - 1, on = (u, w) => { const x = u * nn, y = w * m, i = Math.min(nn - 1, Math.floor(x)), j = Math.min(m - 1, Math.floor(y)), f = x - i, g = y - j; return V.lerp(V.lerp(M[j][i], M[j][i + 1], f), V.lerp(M[j + 1][i], M[j + 1][i + 1], f), g); };
      for (const s of [-1, 1]) for (let k = 0; k < Q(lod, 7, 3); k++) {
        const u = 0.5 + s * (0.035 + k * (far ? 0.115 : 0.052)), w = 0.60 + 0.10 * (k & 1), p = on(u, w), q = on(u + s * 0.03, w), r = on(u, w + 0.12), z = V.norm(V.cross(V.sub(r, p), V.sub(q, p))), nu = z[1] < 0 ? V.mul(z, -1) : z, c = far ? 1.8 : 1;
        plate(P("metal"), S, V.add(p, V.mul(nu, 1.2)), nu, V.norm(V.sub(q, p)), both([[0, -2 * c], [3.6 * c, 3 * c], [3.0 * c, 8 * c], [0, 13 * c]]).map(([x, y]) => [x * Math.cos(k & 1 ? 0.6 : -0.6) - y * Math.sin(k & 1 ? 0.6 : -0.6), x * Math.sin(k & 1 ? 0.6 : -0.6) + y * Math.cos(k & 1 ? 0.6 : -0.6)]), 1.5, 0.9, { fab: FAB.plain });
      }
    }
    if (!far) {
      // the strap over it, from button to button
      const aB = 1.17, pts = [], nr = [], K = 18, hS = (a) => 9 + 4 * Math.pow(Math.abs(a) / aB, 2);
      for (let k = 0; k <= K; k++) { const a = lerp(-aB, aB, k / K), p = bandAt(a, hS(a), 0.4); pts.push(p); nr.push(V.norm([p[0], 0, p[2]])); }
      if (gold || v === "police") cord(P("metal"), S, pts, nr, (t) => 2.7, 6, { fab: FAB.plain }, false); else strip(P("peak"), S, pts, nr, [0, 1, 0], 11, 2.0, { fab: FAB.plain }, false);
      if (gold) cord(P("metal"), S, pts.map((p) => [p[0], p[1] + 5.4, p[2]]), nr, () => 2.7, 6, { fab: FAB.plain }, false);
      for (const a of [-aB, aB]) { const p = bandAt(a, hS(a) + (gold ? 2.5 : 0), 1.2), q = V.norm([p[0], 0, p[2]]); stud(P("metal"), S, p, q, 7.4, 4.6, 12, { fab: FAB.plain }); }
    }
    if (!plain) {
      const j = Q(lod, 3, 2), f = G[j][0], up = V.norm(V.sub(G[j + 1][0], G[j - 1][0])), nn = V.norm(V.cross([1, 0, 0], up)), z = nn[2] < 0 ? V.mul(nn, -1) : nn;
      capBadge(P("metal"), S, lod, [0, f[1] + (v === "police" ? -6 : -9), f[2] + 1.2], V.norm([0, z[1] * 0.6, z[2]]), v === "police" ? "shield" : "crest", v === "police" ? 1.04 : 0.98);
    }
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA_HAIR } };
  }

  /* A PATROL CAP: a wall of two thicknesses with a flat top sewn on it, crushed a little out of round; a short bent peak */
  function buildMilcap(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, B = seat(S, 20, 10, -4), n = Q(lod, 48, 24), A = turns(n);
    const r0 = new Map(), root = (a) => { let r = r0.get(a); if (r === undefined) { r = 0; for (const h of [0, 14, 28]) { const p = S.off(a, B(a) + h, 3.4); r = Math.max(r, Math.hypot(p[0], p[2])); } r0.set(a, r); } return r; };
    const top = (a) => S.top + 7 + 6 * Math.cos(a) - 2 * Math.sin(a) * Math.sin(a), soft = (x, y, z, k) => (far ? 0.5 : 1) * k * noise3(x / 31 + 2, y / 24, z / 31);
    const at = (a, h, o) => { const f = Math.max(0, Math.cos(a)), y0 = B(a), y = y0 + h * (top(a) - y0), x = Math.sin(a), z = Math.cos(a), k = Math.sin(PI * Math.min(1, h)), r = root(a) * (1 - 0.045 * h) + (o || 0) + k * (2.0 + soft(x * 90, y, z * 90, 3.4) * (1 - 0.5 * f)); return S.clear([x * r, y + (h > 0.98 ? soft(x * 90, 0, z * 90, 3.0) : 0), z * r], 3.4); };
    // the band sewn round the foot of it, as high as a hand is broad
    const hf = 0.52, lo = far ? [[0, 1.6], [hf, 1.6]] : [[0, 0.8], [0.02, 1.9], [0.26, 2.1], [hf - 0.02, 1.9], [hf, 0.2]], up = far ? [[hf - 0.03, 0], [0.78, 0], [1, 0]] : [[hf - 0.04, 0], [0.64, 0], [0.78, 0], [0.90, 0], [0.975, 0.3], [1, -1.2]];
    const side = (i, q) => { const d = Math.min(...[0.28, 0.72].map((f) => Math.abs(i / n - f))) * TAU * 82; return d; };
    const G = lo.map(([h, o]) => A.map((a) => at(a, h, o))), U = up.map(([h, o]) => A.map((a) => at(a, h, o)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.twill, wrap: true, sm: far ? null : (i, j, p, q) => [q.M - q.m, q.l, 4.2, -40], sh: (i, j, p) => (far ? 1 : [0.86, 0.97, 1, 1, 0.90][j]) * (0.97 + 0.05 * noise3(p[0] / 26, p[1] / 20, p[2] / 26)) });
    sheet(P("main"), S, U, OUTM, { fab: FAB.twill, wrap: true, sm: far ? null : (i, j, p, q) => (j < 4 ? [side(i, q), q.m, 2.8, -9] : [q.M - q.m, q.l, 3.6, -40]), sh: (i, j, p) => (far ? 1 : [0.62, 0.92, 1, 1, 1.02, 0.94][j]) * (0.97 + 0.05 * noise3(p[0] / 26, p[1] / 20, p[2] / 26)) });
    const rimRow = U[U.length - 1], yT = S.top + 9, T = [];
    for (const q of far ? [1, 0.55, 0] : [1, 0.955, 0.80, 0.55, 0.28, 0]) T.push(rimRow.map((p) => S.clear([p[0] * q, lerp(yT, p[1], q * q) + (q < 1 ? soft(p[0] * q, 0, p[2] * q, 3.2) * (1 - q * q * 0.6) + 1.0 : 0), p[2] * q], 3.4)));
    sheet(P("main"), S, T, UPM, { fab: FAB.twill, wrap: true, pole: true, sm: far ? null : (i, j, p, q) => [q.m, q.l, 4.4, -40], sh: (i, j) => (j ? 1 : 0.88) });
    hem(P("under"), S, G[0], 2.4, { fab: FAB.cotton });
    peakLeaf(P, S, { B: B, a0: 1.02, wide: 82, out: 62, sag: 19, drop: 13, belly: 3, th: 3.2, square: 0.74, cols: Q(lod, 20, 10), rows: Q(lod, 6, 3), roles: { top: "main", under: "under", edge: "main" }, fab: FAB.twill, stitch: far ? 0 : 7.5, first: 5, round: Q(lod, 3, 2), sh: (i, j) => [0.78, 0.93][j] || 1, underSh: (i, j) => [0.66, 0.84, 0.95][j] || 1 });
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA_HAIR } };
  }

  /* ---- HATS WITH A BRIM ------------------------------------------------
     A hat is made off the head, on a block: a flat brim and a crown that stands square on it. So it is drawn in its own frame
     (x across, v up from the brim's plane, w to the front) and put on as one stiff thing: its plane goes through two points, one
     over the brows and one over the ears' tops at the back.
     Every kind is the same felt, straw or cloth: h how high its crown is, front and back, over the brim; n how square its shoulders;
     taper in front, at the sides, behind; crease what was pressed into its top, deep mm; pinch how far its front was pinched in;
     brim how broad; curl how far its sides are rolled up (radians at the edge); front, back the slope of its brim there; band its
     band's height */
  const BLOCKS = {
    fedora:   { on: [12, 16], h: [110, 106], n: 4.8, taper: [0.15, 0.11, 0.08], crease: "drop", deep: 30, pinch: 12, brim: 60, front: [-0.10, -0.16], back: [0.10, 0.42], side: [0.06, 0.16], band: 37, bow: 1 },
    trilby:   { on: [15, 17], h: [100, 98], n: 4.6, taper: [0.20, 0.14, 0.12], crease: "drop", deep: 25, pinch: 13, brim: 42, front: [-0.16, -0.22], back: [0.25, 1.05], side: [0.08, 0.40], band: 30, bow: 1 },
    cowboy:   { on: [11, 18], h: [118, 116], n: 4.6, taper: [0.12, 0.10, 0.06], crease: "cattle", deep: 30, pinch: 8, brim: 100, front: [-0.10, -0.14], back: [-0.06, -0.10], curl: 1.32, band: 17, buckle: 1 },
    campaign: { on: [13, 21], h: [126, 124], n: 2.9, taper: [0.05, 0.05, 0.05], crease: "montana", deep: 25, pinch: 0, brim: 78, front: [0, 0], back: [0, 0], side: [0, 0], band: 23, buckle: 1, th: 3.4 },
  };
  // what one tells a man by at thirty metres is the outline of his hat
  const COWBOY = {
    cattleman: {},
    gus:   { h: [104, 146], taper: [0.24, 0.13, 0.03], deep: 27, pinch: 15, brim: 104, curl: 0.95 },                  // high behind, sloped to the brow
    open:  { h: [136, 136], n: 2.9, taper: [0.02, 0.02, 0.02], crease: "", pinch: 0, brim: 108, curl: 0.50 },         // never creased
    tele:  { h: [100, 98], n: 7.5, taper: [0.03, 0.03, 0.03], crease: "gutter", deep: 13, pinch: 0, brim: 112, curl: 0.34, band: 30 },
    pinch: { h: [116, 122], taper: [0.30, 0.15, 0.05], crease: "drop", deep: 32, pinch: 20, brim: 94, curl: 1.45, band: 14 },
    boss:  { h: [152, 150], n: 5.2, taper: [0.07, 0.05, 0.03], deep: 38, pinch: 9, brim: 116, curl: 1.5, band: 22, bind: 1 },
    flat:  { h: [100, 100], n: 9, taper: [0.05, 0.05, 0.05], crease: "", pinch: 0, brim: 92, curl: 0, front: [0, 0], back: [0, 0], band: 30, bow: 1, buckle: 0, bind: 1 },
    old:   { h: [108, 110], taper: [0.15, 0.13, 0.09], deep: 33, pinch: 11, brim: 100, curl: 0.42, front: [-0.18, -0.34], back: [-0.10, -0.24], worn: 1, band: 8, buckle: 0 },
    lady:  { h: [106, 106], taper: [0.16, 0.13, 0.08], deep: 25, pinch: 12, brim: 88, curl: 1.52, band: 12 },
  };
  function onHead(S, front, back, gap) {
    const f = S.brow + front, b = S.ear.top + back, zf = S.rho(0, f) + gap, zb = -(S.rho(PI, b) + gap), k = (f - b) / (zf - zb), y0 = f - k * zf, t = Math.atan(k), c = Math.cos(t), s = Math.sin(t);
    const level = (a) => { let y = (f + b) / 2; for (let i = 0; i < 4; i++) y = y0 + k * Math.cos(a) * (S.rho(a, y) + gap); return y; };
    // a place in the hat's frame, on the head
    const at = (x, v, w) => [x, y0 + w * s + v * c, w * c - v * s];
    // round the head in the plane of the brim
    const foot = (a) => { const p = S.off(a, level(a), gap); return [p[0], (p[2] - 0) / c]; };
    return { at, foot, level, top: (S.top - y0) * c };
  }
  function buildBrimmed(lod, form, kind, v) {
    if (kind === "bucket" || kind === "sun") return buildSoftBrim(lod, form, kind);
    if (kind === "tophat") return buildTophat(lod, form);
    if (kind === "firehat") return buildFirehat(lod, form);
    const S = skullOf(form), P = parts(), far = !!lod, straw = kind === "straw", D = Object.assign({}, BLOCKS[straw ? "cowboy" : kind], straw || kind === "cowboy" ? COWBOY[v] : null), F = straw ? FAB.straw : FAB.felt;
    const H = onHead(S, D.on[0], D.on[1], 3.4), n = Q(lod, 48, 24), A = turns(n), ring = A.map(H.foot), Rx = Math.max(...ring.map((p) => p[0])), Rw = Math.max(...ring.map((p) => Math.abs(p[1]))), old = !!D.worn;
    const side = D.curl != null ? null : D.side || [0, 0], hOf = (c) => lerp(D.h[1], D.h[0], 0.5 + 0.5 * c);
    // a place on the crown: i its column, u how much of the foot's breadth is left, h how high (0..1 of the crown there)
    function crown(i, u, h, o) {
      const a = A[i], [x0, w0] = ring[i], c = Math.cos(a), T = D.taper, tp = (c > 0 ? lerp(T[1], T[0], c * c) : lerp(T[1], T[2], c * c)) * h;
      const X = x0 / Rx * u, Z = w0 / Rw * u, up = sm01((h - 0.52) / 0.36), r = Math.hypot(X, Z), hh = hOf(Z);
      let x = x0 * u * (1 - tp) * (1 + (o || 0) / 80), w = w0 * u * (1 - tp) * (1 + (o || 0) / 95), y = h * hh;
      if (D.crease === "cattle") y -= up * (D.deep * bell(X / 0.29) * sm01((1.04 - Math.abs(Z + 0.02)) / 0.42) + D.deep * 0.55 * bell((Math.abs(X) - 0.66) / 0.21) * bell((Z - 0.12) / 0.62));
      else if (D.crease === "drop") y -= up * D.deep * bell(X / lerp(0.42, 0.24, sm01((Z + 0.6) / 1.3))) * sm01((Z + 0.98) / 0.40) * sm01((1.0 - Z) / 0.42);
      else if (D.crease === "gutter") y -= up * D.deep * bell((r - 0.70) / 0.17);
      else if (D.crease === "montana") { const q = Math.pow(Math.sin(2 * a), 2), k = bell((h - 0.80) / 0.27) * q; x *= 1 - 0.38 * k; w *= 1 - 0.38 * k; y -= D.deep * 0.45 * k; }
      if (D.pinch) { const k = D.pinch * bell((Math.abs(wrapA(a)) - 0.68) / 0.30) * sm01((h - 0.28) / 0.55) * sm01(r / 0.5); x -= Math.sign(x) * Math.min(Math.abs(x), k); w -= k * 0.25; }
      if (old) { x += 5 * noise3(X * 1.7, h * 2.2, Z * 1.7) * h; y += 6 * noise3(X * 1.4 + 5, h, Z * 1.4) * up; w += 5 * noise3(X * 1.6, h * 2 + 9, Z * 1.6) * h; }
      else if (!far) y += 0.9 * noise3(X * 3 + 2, 0, Z * 3) * up;
      return S.clear(H.at(x, y, w), 3);
    }
    const rows = [];
    // (up the wall by how high it is, over the top by how far it is from the middle)
    for (const h of far ? [0, 0.42, 0.80] : [0, 0.07, 0.22, 0.42, 0.60, 0.74, 0.85]) rows.push([Math.pow(1 - Math.pow(h, D.n), 1 / D.n), h]);
    const u1 = rows[rows.length - 1][0]; for (const q of far ? [0.72, 0.42, 0] : [0.95, 0.84, 0.70, 0.55, 0.40, 0.24, 0.10, 0]) { const u = Math.min(u1 * 0.99, q); if (u < rows[rows.length - 1][0] - 0.01 || q === 0) rows.push([u, Math.pow(1 - Math.pow(u, D.n), 1 / D.n)]); }
    const G = rows.map(([u, h]) => A.map((a, i) => crown(i, u, h)));
    // years of sweat come up through the felt in a tide; a hat's folds are rubbed pale and hold dust
    const tide = (i, h) => { const y = h * D.h[0], e = 34 + 11 * noise3(Math.sin(A[i]) * 2, 1, Math.cos(A[i]) * 2) + 5 * noise3(Math.sin(A[i]) * 6, 3, Math.cos(A[i]) * 6); return y < e ? lerp(0.70, 0.60, sm01((y - e + 14) / 14)) : lerp(0.72, 1, sm01((y - e) / 9)); };
    const tone = (i, j, p) => (0.97 + 0.07 * noise3(p[0] / 27, p[1] / 27, p[2] / 27) + (old ? 0.10 * noise3(p[0] / 12, p[1] / 16, p[2] / 12) : 0)) * (old ? tide(i, rows[j][1]) : 1);
    sheet(P("main"), S, G, OUTM, { fab: F, wrap: true, pole: true, sh: (i, j, p) => (j ? 1 : 0.8) * tone(i, j, p) });
    // the brim: out from the foot, its slope changing on the way
    const K = Q(lod, 8, 4), M = [], W = D.brim, slope = (a, s) => {
      const c = Math.cos(a), sd = Math.pow(Math.abs(Math.sin(a)), D.curl != null ? 1.5 : 2), E = c > 0 ? D.front : D.back, fb = E[0] + E[1] * s, f = D.curl != null ? 0.07 + D.curl * (1 + 0.05 * Math.sign(Math.sin(a))) * Math.pow(s, 1.7) : side[0] + side[1] * s * s;
      return lerp(fb, f, sd) + (old ? 0.34 * noise3(Math.sin(a) * 1.8, 7, Math.cos(a) * 1.8) * s - 0.10 * s : 0) + (far || D.crease === "montana" ? 0 : 0.03 * Math.sin(3 * a + 1) * s);
    };
    for (let j = 0; j <= K; j++) M.push([]);
    A.forEach((a, i) => { const [x, w] = ring[i], nx = x / (Rx * Rx), nw = w / (Rw * Rw), l = Math.hypot(nx, nw) || 1; let d = -1.2, y = 0; for (let j = 0; j <= K; j++) { M[j].push(H.at(x + nx / l * d, y, w + nw / l * d)); const t = slope(a, (j + 0.5) / K) , st = W / K; d += Math.cos(t) * st; y += Math.sin(t) * st; } });
    for (const r of M) r[n] = r[0].slice();
    leaf(P, S, M, { th: D.th || (straw ? 2.2 : 2.7), wrap: true, fab: F, round: Q(lod, 3, 2), roles: { top: "main", under: "under", edge: D.bind ? "accent" : "main" }, sh: (i, j, p) => ([0.70, 0.88, 0.97][j] || 1) * (0.97 + 0.06 * noise3(p[0] / 30, p[1] / 30, p[2] / 30)) * (old ? lerp(0.72, 1, sm01((j / K - 0.12) / 0.3)) * (1 + 0.10 * noise3(p[0] / 14, 1, p[2] / 14)) : 1), underSh: (i, j) => [0.52, 0.74, 0.90][j] || 1, edgeSh: old ? 0.86 : 0.95, stitch: D.crease === "montana" && !far ? 4.5 : 0, first: 3.5 });
    // the leather that is next to the head
    hem(P("under"), S, G[0].map((p, i) => H.at(ring[i][0] * 0.985, -1.4, ring[i][1] * 0.985)), 1.2, { fab: FAB.leather }, 16);
    // its band
    const wall = (i, h, o) => { const f = h / hOf(ring[i][1] / Rw), u = Math.pow(1 - Math.pow(f, D.n), 1 / D.n), p = crown(i, u, f), a = A[i], q = H.at(ring[i][0] * u, h, ring[i][1] * u), d = V.norm(V.sub(q, H.at(0, h, 0))); return [p[0] + d[0] * o, p[1] + d[1] * o, p[2] + d[2] * o]; };
    if (D.band) {
      const h0 = 2.4, h1 = h0 + D.band, rib = !!D.bow, t = rib ? 1.2 : 2.4, L = (far ? [[h0, t], [h1, t]] : [[h0, 0], [h0 + 0.6, t], [(h0 + h1) / 2, t + 0.3], [h1 - 0.6, t], [h1, 0]]).map(([h, o]) => A.map((a, i) => wall(i, h, o)));
      sheet(P("accent"), S, L, OUTM, { fab: rib ? FAB.ribbon : FAB.leather, wrap: true, sm: far || rib ? null : (i, j, p, q) => [Math.min(q.m, q.M - q.m), q.l, 4.2, -40], sh: (i, j) => (far ? 1 : [0.7, 0.98, 1, 0.98, 0.7][j]) });
      // (its bow or its buckle is on the wearer's left)
      const i0 = Math.round(n * 0.29), mid = (h0 + h1) / 2, place = (di, o) => { const i = i0 + di, p = wall(i, mid, o), q = V.norm(V.cross(V.sub(wall(i + 1, mid, 0), wall(i - 1, mid, 0)), V.sub(wall(i, h1, 0), wall(i, h0, 0)))); return [p, V.dot(q, V.sub(p, MIDP)) < 0 ? V.mul(q, -1) : q]; }, up = V.norm(V.sub(H.at(0, 1, 0), H.at(0, 0, 0)));
      if (!far && rib) {
        const b = D.band, [p, q] = place(0, t - 0.4), e = [[-31, -b / 2 + 1.5], [-24, 0], [-31, b / 2 - 1.5], [0, b / 2 - 2.6], [29, b / 2 - 1.2], [31, 0], [29, -b / 2 + 1.2], [0, -b / 2 + 2.6]];
        plate(P("accent"), S, p, q, up, e, 2.6, 1.6, { fab: FAB.ribbon, sh: 0.92 }); plate(P("accent"), S, p, q, up, box2(9.5, b + 0.8, 2), 4.4, 1.6, { fab: FAB.ribbon, sh: 1.08 });
      } else if (!far && D.buckle) {
        const b = D.band, [p, q] = place(0, t - 0.2); buckle(P("metal"), S, V.add(p, V.mul(q, 1.4)), q, up, 19, b + 4, 3.2);
        const [p2, q2] = place(-1, t); plate(P("metal"), S, p2, q2, up, box2(5.4, b + 1.4, 1.2), 1.8, 0.8, { fab: FAB.plain }); const [p3, q3] = place(-2, t); plate(P("metal"), S, p3, q3, up, [[-6, -b / 2 + 1], [3, -b / 2 + 1], [8, 0], [3, b / 2 - 1], [-6, b / 2 - 1]], 1.6, 0.8, { fab: FAB.plain });
      }
    }
    if (kind === "campaign" && !far) {
      const e = V.norm(V.sub(wall(0, 62, 0), wall(0, 44, 0))), z = V.norm(V.cross([1, 0, 0], e)), q = z[2] < 0 ? V.mul(z, -1) : z, p = wall(0, 53, 0.4);
      if (v === "sheriff") capBadge(P("metal"), S, 0, p, q, "star", 1.02);
      // the cord over the band, its two acorns on the brim in front
      const pts = A.map((a, i) => wall(i, 27.5, 1)), nr = pts.map((s) => V.norm(V.sub(s, [0, s[1], 0]))); cord(P("metal"), S, pts, nr, () => 1.9, 5, { fab: FAB.plain }, true);
      const out = V.norm(V.sub(M[3][0], M[1][0])), lie = V.norm(V.cross(out, [1, 0, 0]));
      for (const s of [-1, 1]) {
        const c = V.add(M[1][0], V.add(V.mul(out, s < 0 ? 13 : 9), [s * 7.5, 0, 0])), q = V.add(c, V.mul(lie, 4.6)), T = new THREE.Vector3(...out), Y = new THREE.Vector3(...lie), X = new THREE.Vector3().crossVectors(Y, T), put = (d, r, l) => new THREE.Matrix4().makeBasis(X, Y, T).scale(new THREE.Vector3(r, r, l)).setPosition(q[0] + out[0] * d, q[1] + out[1] * d, q[2] + out[2] * d);
        solid(P("metal"), S, new THREE.SphereGeometry(1, 8, 6), put(0, 3.4, 5.6)); solid(P("metal"), S, new THREE.SphereGeometry(1, 8, 5), put(-3, 4.2, 2.8));
        const e = wall(0, 27.5, 1.4), L = [V.add(e, [s * 1.5, 0, 0]), V.add(wall(0, 12, 3.2), [s * 2.6, 0, 0]), V.add(wall(0, 4, 4.4), [s * 4.4, 0, 0]), V.add(q, V.mul(out, -5))]; cord(P("metal"), S, L, L.map(() => V.norm(V.add(q, V.mul(MIDP, -1)))), () => 1.5, 5, { fab: FAB.plain }, false);
      }
    }
    return { P, cover: { band: (a) => H.level(a) * UY, room: () => HA_HAIR } };
  }
  /* SEWN AND SOFT: a fisherman's bucket of cotton, a woman's sun hat of straw. A crown pulled on, a brim that hangs from it */
  function buildSoftBrim(lod, form, kind) {
    const S = skullOf(form), P = parts(), far = !!lod, sun = kind === "sun", B = sun ? seat(S, 22, 14, 2) : seat(S, 23, 9, -7), n = Q(lod, 48, 24), A = turns(n), rows = Q(lod, 11, 6), fab = sun ? FAB.straw : FAB.twill;
    const C = crownOf(S, { B: B, gap: sun ? 4 : 5, rise: sun ? 17 : 13, z: -3, min: 5, n: sun ? 2.5 : 3.7, bump: (a, t, p) => (sun ? 0 : (far ? 0.5 : 1) * 2.4 * noise3(p[0] / 30 + 4, p[1] / 22, p[2] / 30) * Math.sin(PI * Math.min(1, t * 1.6))) });
    // (the bucket: a wall, sewn to a round top)
    const tS = Math.round(rows * 0.60) / rows, G = []; for (let j = 0; j <= rows; j++) G.push(A.map((a) => C.at(a, j / rows)));
    sheet(P("main"), S, G, OUTM, { fab: fab, wrap: true, pole: true, sm: far || sun ? null : (i, j, p, q) => { return [q.m - CLen(G, i, rows * tS), q.l, 3.2, -9]; }, sh: (i, j, p) => (j ? 1 : 0.86) * (0.96 + 0.07 * noise3(p[0] / 24, p[1] / 24, p[2] / 24)) });
    const W = sun ? 128 : 60, K = Q(lod, sun ? 9 : 7, 4), M = []; for (let j = 0; j <= K; j++) M.push([]);
    A.forEach((a, i) => { const q = C.at(a, 0), nx = q[0] / 6100, nz = q[2] / 9600, h = Math.hypot(nx, nz); let d = -1, y = 0; const wave = sun ? 0.16 * Math.sin(3 * a + 0.8) + 0.10 * Math.sin(5 * a + 2) : 0.10 * Math.sin(2 * a + 0.6) + 0.07 * Math.sin(5 * a + 1); for (let j = 0; j <= K; j++) { const s = (j + 0.5) / K; M[j].push([q[0] + nx / h * d, q[1] + 0.6 + y, q[2] + nz / h * d]); const t = sun ? -0.10 - 0.26 * s + wave * s * 1.5 : lerp(-0.62, -0.86, s) + (Math.cos(a) > 0 ? 0.27 * Math.cos(a) : 0) + wave * s; d += Math.cos(t) * W / K; y += Math.sin(t) * W / K; } });
    for (const r of M) r[n] = r[0].slice();
    leaf(P, S, M.map((r, j) => r.map((p) => (j ? S.over(p, 3) : p))), { th: sun ? 2.2 : 2.8, wrap: true, fab: fab, round: Q(lod, 3, 2), roles: { top: "main", under: "under", edge: "main" }, stitch: far || sun ? 0 : 7, first: 4, sh: (i, j) => [0.72, 0.92][j] || 1, underSh: (i, j) => [0.5, 0.7, 0.86][j] || 0.96 });
    hem(P("under"), S, G[0].map((p) => [p[0], p[1] - 1, p[2]]), 1.4, { fab: FAB.cotton }, 12);
    if (sun) {
      const at = (a, h, o) => { const p = C.at(a, C.up(a, h)), d = V.norm([p[0], 0, p[2]]); return [p[0] + d[0] * o, p[1], p[2] + d[2] * o]; }, b = 34;
      sheet(P("accent"), S, (far ? [[2, 1.4], [b, 1.4]] : [[2, 0], [2.6, 1.3], [b / 2, 1.8], [b - 0.6, 1.3], [b, 0]]).map(([h, o]) => A.map((a) => at(a, h, o))), OUTM, { fab: FAB.ribbon, wrap: true, sh: (i, j) => (far ? 1 : [0.7, 0.98, 1.03, 0.98, 0.7][j]) });
      if (!far) {
        const a = 2.5, p = at(a, b / 2, 1.4); bow(P("accent"), S, p, V.norm([p[0], 6, p[2]]), [0, 1, 0], 34, b * 0.92, 88);
      }
    }
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA_HAIR } };
  }
  // how long column i of a sheet is up to its row j (which may lie between two)
  function CLen(G, i, j) { let l = 0; for (let k = 1; k <= Math.floor(j); k++) l += V.len(V.sub(G[k][i], G[k - 1][i])); const f = j - Math.floor(j), k = Math.floor(j); if (f > 0 && k + 1 < G.length) l += f * V.len(V.sub(G[k + 1][i], G[k][i])); return l; }
  // SILK ON BUCKRAM: a straight crown a little waisted, a flat top, a short brim rolled at the sides, bound, its band as high as three fingers
  function buildTophat(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, H = onHead(S, 13, 19, 3.2), n = Q(lod, 48, 24), A = turns(n), ring = A.map(H.foot), Rx = Math.max(...ring.map((p) => p[0])), Rw = Math.max(...ring.map((p) => Math.abs(p[1]))), T = 142;
    const wall = (i, h, o) => { const t = h / T, k = 1 - 0.055 * Math.sin(PI * Math.min(1, t * 1.08)) + 0.055 * t * t + (o || 0) / 88; return S.clear(H.at(ring[i][0] * k, h, ring[i][1] * k), 3); };
    const hs = far ? [0, T * 0.5, T] : [0, 14, 40, 66, 92, 116, 134, T - 1.6, T], G = hs.map((h, j) => A.map((a, i) => wall(i, h, !far && j === hs.length - 1 ? -1.6 : 0)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.satin, wrap: true, sh: (i, j) => (j ? 1 : 0.8), fx: () => [0, 0, 0.9] });
    const e = G[G.length - 1]; sheet(P("main"), S, (far ? [1, 0] : [1, 0.94, 0.5, 0]).map((q) => e.map((p) => { const c = H.at(0, T + 1.5, 0); return V.lerp(c, p, q); })), UPM, { fab: FAB.satin, wrap: true, pole: true, sh: 0.96, fx: () => [0, 0, 0.9] });
    const K = Q(lod, 6, 3), W = 47, M = []; for (let j = 0; j <= K; j++) M.push([]);
    A.forEach((a, i) => { const [x, w] = ring[i], nx = x / (Rx * Rx), nw = w / (Rw * Rw), l = Math.hypot(nx, nw); let d = -1, y = 0; for (let j = 0; j <= K; j++) { M[j].push(H.at(x + nx / l * d, y, w + nw / l * d)); const s = (j + 0.5) / K, sd = Math.pow(Math.abs(Math.sin(a)), 1.6), t = lerp(-0.06 - 0.10 * s, 0.06 + 1.35 * Math.pow(s, 1.8), sd); d += Math.cos(t) * W / K; y += Math.sin(t) * W / K; } });
    for (const r of M) r[n] = r[0].slice();
    leaf(P, S, M, { th: 3, wrap: true, fab: FAB.satin, round: Q(lod, 3, 2), roles: { top: "main", under: "under", edge: "main" }, edgeFab: FAB.ribbon, edgeSh: 0.9, sh: (i, j) => [0.7, 0.9][j] || 1, underSh: (i, j) => [0.55, 0.8][j] || 1, fx: () => [0, 0, 0.7] });
    hem(P("under"), S, ring.map(([x, w]) => H.at(x * 0.985, -1.5, w * 0.985)), 1.2, { fab: FAB.leather }, 16);
    sheet(P("accent"), S, (far ? [[2, 1.3], [42, 1.3]] : [[2, 0], [2.6, 1.3], [22, 1.5], [41.4, 1.3], [42, 0]]).map(([h, o]) => A.map((a, i) => wall(i, h, o))), OUTM, { fab: FAB.ribbon, wrap: true, sh: (i, j) => (far ? 1 : [0.7, 0.98, 1, 0.98, 0.7][j]) });
    return { P, cover: { band: (a) => H.level(a) * UY, room: () => HA_HAIR } };
  }
  /* A FIREMAN'S LEATHER HELMET: eight ribs from the rim to the top, a brim that runs out long behind, a shield in front held by a
     brass eagle's beak */
  function buildFirehat(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, H = onHead(S, 16, 2, 7), n = Q(lod, 64, 32), A = turns(n), ring = A.map(H.foot), Rx = Math.max(...ring.map((p) => p[0])), Rw = Math.max(...ring.map((p) => Math.abs(p[1]))), T = H.top + 25, rows = Q(lod, 11, 6), G = [];
    const at = (i, t, o) => { const f = PI / 2 * t, e = 2 / 2.35, u = Math.pow(Math.max(0, Math.cos(f)), e), h = T * Math.pow(Math.sin(f), e), a = A[i], rib = 5.2 * Math.pow(Math.abs(Math.cos(4 * a)), 26) * sm01(t * 9) * (1 - sm01((t - 0.90) / 0.10)), k = 1 + ((o || 0) + rib) / 90 * (1 - t * 0.6); return S.clear(H.at(ring[i][0] * u * k, h + rib * t, ring[i][1] * u * k), 6); };
    for (let j = 0; j <= rows; j++) G.push(A.map((a, i) => at(i, j / rows)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.leather, wrap: true, pole: true });
    const K = Q(lod, 6, 3), M = []; for (let j = 0; j <= K; j++) M.push([]);
    A.forEach((a, i) => { const [x, w] = ring[i], nx = x / (Rx * Rx), nw = w / (Rw * Rw), l = Math.hypot(nx, nw), b = Math.max(0, -Math.cos(a)), f = Math.max(0, Math.cos(a)), W = 36 + 78 * Math.pow(b, 2.4) + 6 * f; let d = -1, y = 1; for (let j = 0; j <= K; j++) { M[j].push(H.at(x + nx / l * d, y, w + nw / l * d)); const s = (j + 0.5) / K, t = lerp(-0.30, -0.42, b) - 0.30 * s * (1 - f) + 0.20 * Math.pow(Math.abs(Math.sin(a)), 3) * s; d += Math.cos(t) * W / K; y += Math.sin(t) * W / K; } });
    for (const r of M) r[n] = r[0].slice();
    leaf(P, S, M, { th: 4.4, wrap: true, fab: FAB.leather, round: Q(lod, 3, 2), roles: { top: "main", under: "under", edge: "main" }, underSh: (i, j) => [0.6, 0.85][j] || 1 });
    hem(P("trim"), S, ring.map(([x, w]) => H.at(x * 0.98, -1.5, w * 0.98)), 2, { fab: FAB.leather }, 14);
    // the shield, and what holds it
    const z = V.norm([0, 0.34, 1]), p = H.at(0, 51, Rw * 0.92 + 5), L = both([[0, -46], [22, -40], [31, -30], [33, 6], [30, 30], [16, 38], [0, 34]]);
    plate(P("accent"), S, p, z, [0, 1, 0], L, 3.4, 1.4, { fab: FAB.leather });
    if (!far) {
      plate(P("trim"), S, V.add(p, V.mul(z, 3.2)), z, [0, 1, 0], L.map(([x, y]) => [x * 0.80, (y + 4) * 0.80 - 4]), 1.0, 0.5, { fab: FAB.leather, sh: 1.6 });
      for (const [x, y, w, h] of [[-9, -6, 5, 30], [9, 5, 17, 5], [9, -9, 17, 5], [9, -21, 17, 5], [2.6, -2, 5, 12], [15.6, -15, 5, 12]]) plate(P("accent"), S, V.add(p, [x, y * 0.95 + 1.3, 3.8 - y * 0.32]), z, [0, 1, 0], box2(w, h, 1), 1.4, 0.6, { fab: FAB.plain, sh: 1.1 });
      const g = at(0, 0.62, 3), q = V.add(p, [0, 37, -8]), pts = [], nr = []; for (let i = 0; i <= 8; i++) { const t = i / 8, m = V.lerp(g, q, t); pts.push([0, m[1] + 13 * Math.sin(PI * Math.pow(t, 0.8)) - 7 * sm01((t - 0.85) / 0.15), m[2] + 3 * t]); nr.push([0, 1, 0.3]); } cord(P("metal"), S, pts, nr, (t) => 4.6 - 2.4 * t, 7, { fab: FAB.plain }); stud(P("metal"), S, g, V.norm(V.sub(g, MIDP)), 10, 5, 10, { fab: FAB.plain });
    }
    return { P, cover: { band: (a) => H.level(a) * UY, room: () => HA_HAIR } };
  }

  /* A HARD HAT: a moulded shell with three ribs over it, a gutter round it and a short peak, standing off the head on a cradle whose
     band and wheel show under it. lamp: a miner's, a lamp on a plate in front, its cable over the crown */
  function buildHardhat(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, n = Q(lod, 48, 28), A = turns(n), B = seat(S, 27, 20, 5), PL = { fab: FAB.shell };
    const H = shellOf(S, { x: 106, zf: 127, zb: 123, top: S.top + 41, cz: -2, n: 2.22, rim: B }), rows = far ? [0, 0.2, 0.44, 0.7, 1] : [0, 0.08, 0.2, 0.34, 0.48, 0.62, 0.76, 0.89, 1], G = rows.map((t) => A.map((a) => H.at(a, t)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.shell, wrap: true, pole: true });
    // ribs: swelling out of the shell and going down into it again
    const over = (x, t) => { const f = lerp(-1.16, 1.22, t) , y = 150 + 130 * Math.cos(f), z = -130 * Math.sin(f); return H.drop([x, y, z], 0); };
    for (const [x, w, h] of far ? [[0, 34, 12]] : [[0, 27, 8.5], [-33, 19, 4.6], [33, 19, 4.6]]) {
      const K = Q(lod, 20, 9), C = Q(lod, 6, 4), R = []; for (let c = 0; c <= C; c++) R.push([]);
      for (let k = 0; k <= K; k++) { const t = k / K, e = sm01(t / 0.10) * sm01((1 - t) / 0.10); for (let c = 0; c <= C; c++) { const u = c / C * 2 - 1, p = over(x + u * w / 2, t), q = V.norm(V.sub(p, MIDP)), d = h * e * Math.pow(Math.cos(u * PI / 2), 2) - (far ? 4 : 0.25); R[c].push([p[0] + q[0] * d, p[1] + q[1] * d, p[2] + q[2] * d]); } }
      sheet(P("main"), S, R, OUTM, PL);
    }
    // the gutter, and the peak
    const K = Q(lod, 5, 3), M = []; for (let j = 0; j <= K; j++) M.push([]);
    A.forEach((a, i) => { const p = G[0][i], c = Math.cos(a), f = Math.pow(Math.max(0, c), 2.6), l = Math.hypot(p[0] / 11236, p[2] / 16129), nx = p[0] / 11236 / l, nz = p[2] / 16129 / l, W = 9 + 41 * f; for (let j = 0; j <= K; j++) { const s = j / K, d = s * W - 1.2; M[j].push([p[0] + nx * d * (1 - 0.35 * f), p[1] - 1 + lerp(1.5 * s * s * 2, -10 * s - 3 * s * s, f) - f * 6 * Math.pow(Math.abs(Math.sin(a)), 2) * s, p[2] + nz * d]); } });
    leaf(P, S, M, { th: 2.8, wrap: true, fab: FAB.shell, round: Q(lod, 3, 2), roles: { top: "main", under: "under", edge: "main" }, underSh: (i, j) => [0.5, 0.75][j] || 0.92 });
    shellRim(P, S, lod, G[0].map((p) => [p[0] * 0.99, p[1] - 1.5, p[2] * 0.99]), 4);
    // the cradle's band, its wheel behind
    const by = (a) => B(a) - 7, pts = A.map((a) => S.off(a, by(a), 1.4)), nr = pts.map((p) => V.norm([p[0], 0, p[2]])); strip(P("trim"), S, pts, nr, [0, 1, 0], 23, 2.4, { fab: FAB.plain, sh: 1.5 }, true);
    if (!far) {
      const w = S.off(PI, by(PI) - 1, 3.6); stud(P("hard"), S, w, [0, 0, -1], 14, 9, 12, { fab: FAB.plain, sh: 1.2 });
      for (const s of [-1, 1]) { const a = s * 1.48, p = H.at(a, H.up(a, 17), -0.4); plate(P("main"), S, p, H.nrm(a, H.up(a, 17)), [0, 1, 0], box2(33, 15, 3), 3.2, 1.4, Object.assign({ on: H.drop }, PL)); plate(P("hard"), S, V.add(p, V.mul(H.nrm(a, H.up(a, 17)), 3.3)), H.nrm(a, H.up(a, 17)), [0, 1, 0], box2(23, 4.5, 1), 0.5, 0.2, { fab: FAB.plain, sh: 0.5 }); }
    }
    if (v === "lamp") {
      const d = H.up(0, 44), p = H.at(0, d, 0), z = V.norm(V.add(H.nrm(0, d), [0, -0.35, 0.25])), seg = Q(lod, 16, 8), q = V.add(p, V.mul(z, 9)), at = (r, h) => turns(seg).map((a) => { const y = V.norm(V.cross(z, [1, 0, 0])); return [q[0] + Math.sin(a) * r, q[1] + y[1] * Math.cos(a) * r + z[1] * h, q[2] + y[2] * Math.cos(a) * r + z[2] * h]; });
      plate(P("hard"), S, p, H.nrm(0, d), [0, 1, 0], box2(46, 50, 7), 8, 2, { fab: FAB.plain, on: H.drop });
      sheet(P("hard"), S, [at(24, -6), at(27, 0), at(27, 22), at(30, 25), at(30, 31), at(27, 32.5), at(25, 29)], (i, j, r) => (j > 4 ? z : V.sub(r, q)), { fab: FAB.plain, wrap: true, sh: (i, j) => [0.8, 1, 1, 1.25, 1.25, 1.3, 0.6][j] });
      sheet(P("lamp"), S, [at(25.2, 28.6), at(17, 30.6), at(9, 31.4), at(0.01, 31.8)], () => z, { fab: FAB.plain, wrap: true, pole: true });
      if (!far) { const c = [], cn = []; for (let k = 0; k <= 22; k++) { const e = over(17, lerp(0.10, 1.0, k / 22)); c.push(e); cn.push(V.norm(V.sub(e, MIDP))); } cord(P("hard"), S, c, cn, 2.3, 6, { fab: FAB.plain }); const e = c[21]; plate(P("hard"), S, V.add(e, V.mul(cn[21], -1)), cn[21], [0, 1, 0], box2(18, 13, 2), 7, 1.5, { fab: FAB.plain, sh: 1.2 }); }
    }
    return { P, cover: { band: (a) => (by(a) - 11) * UY, room: () => HA + 0.020 } };
  }

  /* A KNITTED CAP, ribbed, with its edge turned up: pulled down to the ears; fisher: short, clear of them; slip: too big, half
     off behind; bobble: a ski cap, a band of the second colour and a ball of cut wool */
  function buildBeanie(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, slip = v === "slip", bob = v === "bobble", fisher = v === "fisher";
    const B = fisher ? seat(S, 36, 13, 0) : slip ? seat(S, 46, 4, -30) : seat(S, 21, -9, -28), cuff = fisher ? 38 : slip ? 0 : 56;
    const C = crownOf(S, {
      B: B, over: true, gap: 2.6, rise: slip ? 17 : fisher ? 8 : bob ? 24 : 15, z: slip ? -30 : -8, min: 3.2, n: (a) => 2.12 + 0.16 * Math.cos(a),
      bump: (a, t, p) => {
        const up = sm01((1 - t) / 0.16), b = Math.max(0, -Math.cos(a)); let k = 1.7 * Math.cos(9 * a) * sm01((t - 0.55) / 0.3) * up;      // (drawn together at the top)
        k += (slip ? 21 : fisher ? 1 : 6) * b * Math.sin(PI * cl01((t - 0.18) / 0.8));
        k += (slip ? 4.2 : 1.6) * noise3(p[0] / 34 + 1, p[1] / (slip ? 13 : 19), p[2] / 34) * sm01((t - 0.2) / 0.2) * up;
        return k;
      },
    });
    const cols = turns(Q(lod, 40, 20)), t0 = cols.map((a) => (cuff ? C.up(a, cuff - 9) : 0)), rows = Q(lod, 11, 6), G = [];
    for (let j = 0; j <= rows; j++) { const t = Math.pow(j / rows, 0.95); G.push(cols.map((a, i) => C.at(a, lerp(t0[i], 1, t)))); }
    const seen = cuff ? 9 : 0, light = (i, j, p, q) => (cuff ? lerp(0.62, 1, sm01((q.m - seen) / 13)) : [0.9, 1][j] || 1) * (0.97 + 0.05 * noise3(p[0] / 25, p[1] / 25, p[2] / 25)) * (1 - 0.10 * sm01((j / rows - 0.86) / 0.14));
    sheet(P("main"), S, G, OUTM, { fab: FAB.knit, wrap: true, pole: true, sh: light });
    if (cuff) {
      // (up the inside of the turn, round the bottom of it, up the outside, over its top and in again)
      const R = far ? [[2, -2], [-1.5, 1], [2, 4.6], [cuff * 0.5, 5.6], [cuff - 2, 4.4], [cuff - 4, -0.5]] : [[9, -2.2], [1, -1.8], [-2.2, 1.2], [0.6, 4.2], [6, 5.4], [cuff * 0.36, 6.0], [cuff * 0.7, 5.7], [cuff - 5, 5.2], [cuff - 0.6, 3.6], [cuff - 1.2, 1.0], [cuff - 5, -0.8]];
      const K = R.map(([h, o]) => cols.map((a) => { const p = C.at(a, C.up(a, Math.max(0, h))), d = V.norm([p[0], (p[1] - MID) * 0.35, p[2]]), w = o + (far ? 0 : 0.8 * noise3(p[0] / 40, h / 30, p[2] / 40)); return [p[0] + d[0] * w, p[1] + d[1] * w + Math.min(0, h), p[2] + d[2] * w]; }));
      const sh = far ? [0.5, 0.8, 1, 1, 1, 0.8] : [0.42, 0.55, 0.8, 0.96, 1, 1, 1, 1.02, 0.96, 0.8, 0.6];
      const mid = cols.map((a) => { const p = C.at(a, C.up(a, cuff / 2)), d = V.norm([p[0], 0, p[2]]); return V.add(p, V.mul(d, 2)); });
      sheet(P("main"), S, K, (i, j, p) => V.sub(p, mid[i]), { fab: FAB.knit, wrap: true, sh: (i, j) => sh[j] });
    } else hem(P("under"), S, G[0], 2.6, { fab: FAB.knit });
    if (bob) {
      const h0 = cuff + 7, K = [];
      for (const [h, o] of far ? [[0, 0.4], [22, 0.4]] : [[-1, -0.6], [0.5, 1], [7, 1.3], [14, 1.3], [21, 1], [22.5, -0.6]]) K.push(cols.map((a) => { const p = C.at(a, C.up(a, h0 + h)), d = V.norm([p[0], p[1] - MID, p[2]]); return V.add(p, V.mul(d, o)); }));
      sheet(P("accent"), S, K, OUTM, { fab: FAB.knit, wrap: true });
      const top = C.at(0, 1), n = Q(lod, 16, 9), m = Q(lod, 11, 6), O = [top[0], top[1] + 17, top[2]], W = [];
      for (let j = 0; j <= m; j++) W.push(turns(n).map((a, i) => { const e = -PI / 2 + j / m * PI, k = 25 * (1 + (far ? 0.05 : 0.13) * noise3((i % n) * 1.7, j * 1.9, 5)); return [O[0] + Math.sin(a) * Math.cos(e) * k, O[1] + Math.sin(e) * k * 0.92, O[2] + Math.cos(a) * Math.cos(e) * k]; }));
      sheet(P("accent"), S, W, (i, j, p) => V.sub(p, O), { fab: FAB.wool, wrap: true, pole: true, sh: (i, j) => 0.72 + 0.28 * sm01(j / m * 1.6) + 0.13 * lat(i % n, j, 3) });
    }
    return { P, cover: { band: (a) => B(a) * UY } };
  }

  /* TWO ENDS OF CLOTH and the knot they come out of: at p, out of n, tied. long, wide in mm; lie: down on what is under them, so many mm off the head */
  function knotted(P, S, a, y, o) {
    const k = S.over(S.skin(a, y), o.off || 5), n = V.norm([Math.sin(a), 0.1, Math.cos(a)]), x = V.norm(V.cross([0, 1, 0], n)), at = (u, v, w) => [k[0] + x[0] * u + n[0] * w, k[1] + v + n[1] * w, k[2] + x[2] * u + n[2] * w];
    const fab = o.fab || FAB.print, s = o.size || 1, G = [], m = Q(o.lod, 6, 4), c = Q(o.lod, 10, 6);
    for (let j = 0; j <= m; j++) { const e = -PI / 2 + j / m * PI, ce = Math.cos(e); G.push(turns(c).map((f) => at(Math.cos(f) * ce * 12 * s * (1 + 0.10 * Math.sin(3 * f)), Math.sin(e) * 9.5 * s + 2.2 * s * Math.sin(2 * f) * ce, Math.sin(f) * ce * 9 * s + 3 * s))); }
    sheet(P(o.role || "main"), S, G, (i, j, p) => V.sub(p, k), { fab: fab, wrap: true, pole: true, sh: (i, j) => 0.80 + 0.2 * (j / m) });
    for (const side of [-1, 1]) {
      const L = (side < 0 ? 1 : 0.86) * (o.long || 78), W = o.wide || 25, M = [], R = Q(o.lod, 7, 3), Cn = Q(o.lod, 4, 2);
      for (let j = 0; j <= R; j++) {
        const t = j / R, w = lerp(8, W, sm01(t * 1.5)) * (1 - 0.55 * sm01((t - 0.72) / 0.28)) * s, cx = side * (6 + (o.spread || 16) * Math.pow(t, 0.8)), cy = -L * (0.12 * t + 0.88 * t * t * (1.4 - 0.4 * t)) + 3, row = [];
        for (let i = 0; i <= Cn; i++) { const u = i / Cn * 2 - 1, f = 2.6 * Math.sin(u * 3.1 + t * 4 + side) * (1 - t * 0.4), q = at(cx + side * 0.25 * L * t * 0.4 + u * w / 2, cy + side * u * w * 0.12, 7 * (1 - t) + 4 + f); row.push(o.lie ? S.drape(q, lerp(13, o.lie, sm01(t * 3)) + f * 0.4) : S.over(q, 2.4 + 1.2 * (1 - u * u))); }
        M.push(row);
      }
      leaf(P, S, M, { th: 1.3, ends: true, round: 1, fab: fab, roles: { top: "tail", under: "tail", edge: "tail" }, sh: (i, j) => [0.7, 0.86][j] || 1, underSh: 0.85, out: n });
    }
  }
  // a cotton square tied over the head: folded at the brow, drawn back to a knot under the occiput. mask: another over the face
  function buildBandana(lod, form, v) {
    const S = skullOf(form), P = parts(), B = seat(S, 27, 8, -20), kn = B(PI) + 8;
    const C = crownOf(S, { B: B, over: true, gap: 1.6, rise: 5, z: -6, min: 2.0, n: 2.12, bump: (a, t, p) => {
      const w = Math.abs(wrapA(a - PI)), pull = Math.exp(-w * 1.1) * sm01(1 - t * 1.25), d = Math.atan2(p[1] - kn, w * 95);
      return (lod ? 0 : 1.5 * Math.sin(d * 13) * pull + 0.9 * noise3(p[0] / 22, p[1] / 15, p[2] / 22) * (1 - t * 0.6)) + 0.9 * (1 - sm01((p[1] - B(a) - 19) / 4));
    } });
    const cols = turns(Q(lod, 36, 20)), hs = lod ? [0, 24] : [0, 6, 17, 21, 24], G = hs.map((h) => cols.map((a) => C.at(a, C.up(a, h)))), n = Q(lod, 9, 5);
    for (let j = 1; j <= n; j++) G.push(cols.map((a) => { const t = C.up(a, hs[hs.length - 1]); return C.at(a, lerp(t, 1, j / n)); }));
    sheet(P("main"), S, G, OUTM, { fab: FAB.print, rep: 20, wrap: true, pole: true, sh: (i, j, p) => (lod ? 1 : [0.94, 1, 1.02, 0.86, 0.95][j] || 1) * (0.98 + 0.05 * noise3(p[0] / 20, p[1] / 20, p[2] / 20)), sm: lod ? null : (i, j, p, q) => [q.m - 1.5, q.l, 1.4, -9] });
    hem(P("under"), S, G[0], 1.6, { fab: FAB.cotton }, 6);
    knotted(P, S, PI, kn, { lod: lod, off: 4, role: "tail" });
    if (v === "mask") faceRag(P, S.own, lod);
    return { P, cover: { band: (a) => B(a) * UY, hideBeard: v === "mask" } };
  }
  /* TIED OVER THE NOSE AND MOUTH: a cloth folded to a point, from the bridge of the nose and under the eyes round to the ears,
     down over the chin to the throat. It hangs from the nose and the cheekbones and does not go in under them. */
  function faceRag(P, S, lod, o) {
    o = o || {}; const nx = Q(lod, 22, 10), ny = Q(lod, 11, 5), M = [], yN = S.eye - 15, yE = S.ear.y + 4, role = o.role || "accent", tip = o.low != null ? o.low : -26, yL = S.ear.bot - 4 + (o.low != null ? tip * 0.7 : 0), wideA = o.wide || 1.62;
    for (let j = 0; j <= ny; j++) {
      const t = j / ny, row = [];
      for (let i = 0; i <= nx; i++) {
        const u = i / nx * 2 - 1, w = Math.abs(u), a = u * (wideA - 0.10 * t), top = lerp(yN - 6 * sm01(w / 0.30), yE, sm01((w - 0.25) / 0.75)), low = lerp(tip, yL, Math.pow(sm01(w / 0.92), 0.8)), y = lerp(top, low, t);
        const fold = lod ? 0 : (1.6 * Math.sin((y - w * 46) / 6.2) + 1.2 * noise3(u * 5, t * 7, 2)) * Math.sin(PI * Math.min(1, t * 1.3 + 0.08)) * (0.35 + 0.65 * (1 - w));
        const r = S.rho(Math.min(1.5, Math.abs(a)) * Math.sign(a), Math.max(30, y)) || 60;
        let p = S.drape([Math.sin(a) * r, y, Math.cos(a) * r], 1.9 + fold + 5 * t * t * (1 - w * w));
        // (under the nose it falls: what is lower is no further in than what holds it, but for a little)
        if (j) { const q = M[j - 1][i], d = Math.max(0, q[1] - p[1]); p[2] = Math.max(p[2], q[2] - d * (0.12 + 0.55 * t + 1.6 * w * w)); }
        row.push(p);
      }
      M.push(row);
    }
    leaf(P, S, M, { th: 1.4, ends: false, round: 2, fab: FAB.print, panel: true, roles: { top: role, under: role, edge: role }, sh: (i, j) => 1 - 0.10 * Math.abs(Math.sin((M[j][i][1] - Math.abs(i / nx * 2 - 1) * 46) / 6.2 - 0.8)) * (lod ? 0 : 1), underSh: 0.6, out: [0, 0, 1], stitch: 0 });
    // its top edge, turned over once; and its two ends, folded narrow, over the ears to a knot behind
    const K = Q(lod, 16, 8), e = []; for (let i = 0; i <= K; i++) { const p = M[0][Math.round(i / K * nx)]; e.push([Math.atan2(p[0], p[2]), p[1] - 3.2]); }
    sash(P(role), S, e, 7, 1.0, 2.2, { fab: FAB.print, sh: 0.98 });
    if (o.tie === false) return;
    const b = [], y1 = S.ear.y - 18, end = (k) => Math.pow(Math.abs(k * 2 - 1), 3); for (let i = 0; i <= K; i++) { const k = i / K; b.push([lerp(1.50, TAU - 1.50, k), lerp(y1, (yE + yL) / 2 - 1, end(k))]); }
    sash(P(role), S, b, (k) => lerp(15, yE - yL - 4, end(k)), 1.0, (k) => 1.4 + 6 * Math.sin(PI * k), { fab: FAB.print, sh: 0.92, back: !lod });
    knotted(P, S, PI, y1, { lod: lod, role: role, off: 9, size: 0.8, long: 58 });
  }
  // SATIN, tight as skin: a seam from brow to nape, the ties crossed round the forehead, the cape down the neck
  function buildDurag(lod, form) {
    const S = skullOf(form), P = parts(), B = seat(S, 30, 8, -44), rows = Q(lod, 12, 6), n = Q(lod, 18, 10);
    const C = crownOf(S, { B: B, over: true, gap: 1.0, rise: 2.6, z: -4, min: 1.5, n: 2.1, bump: (a, t, p) => (lod ? 0 : 0.5 * Math.sin((p[1] + Math.abs(p[0]) * 0.5) / 5.5) * sm01((p[1] - 150) / 30 * -1 + 1) * Math.max(0, -Math.cos(a) + 0.3)) });
    for (const side of [0, 1]) {
      const G = []; for (let j = 0; j <= rows; j++) { const r = []; for (let i = 0; i <= n; i++) { const a = side * PI + i / n * PI, p = C.at(a, j / rows), k = 0.9 * bell(p[0] / 4) * sm01(j / 2), d = V.norm(V.sub(p, MIDP)); r.push(V.add(p, V.mul(d, k))); } G.push(r); }
      sheet(P("main"), S, G, OUTM, { fab: FAB.satin, panel: true, sm: lod ? null : (i, j, p, q) => [Math.min(q.l, q.L - q.l), q.m, 2.6, -9], sh: (i, j) => 0.96 });
    }
    hem(P("under"), S, round(Q(lod, 36, 20), (a) => C.at(a, 0)), 1.1, { fab: FAB.satin, open: true });
    // the ties: wide and flat, twice round, one over the other at the brow, on the cloth and over its seam
    for (const [f, up, o] of [[1, 0, 1.2], [-1, 7, 3.0]]) {
      const G = [], K = Q(lod, 36, 18), F = lod ? [-1, 0, 1] : [-1, -0.94, 0, 0.94, 1];
      for (let j = -1; j <= F.length; j++) { const u = F[Math.max(0, Math.min(F.length - 1, j))], in_ = j < 0 || j === F.length, r = []; for (let k = 0; k <= K; k++) { const t = k / K, a = PI + f * t * TAU, h = 15 + up * Math.cos(a) * 0.6 + 6 * f * Math.sin(a) + u * (14 - 3.5 * bell((t - 0.5) * 2.4)), p = C.at(a, C.up(a, Math.max(0.4, h))); r.push(V.add(p, V.mul(V.norm(V.sub(p, MIDP)), in_ ? -0.5 : o))); } G.push(r); }
      sheet(P("main"), S, G, OUTM, { fab: FAB.satin, sh: 0.98 });
    }
    const M = [], R = Q(lod, 7, 4), Cn = Q(lod, 10, 5); P.still = P.bare = underJaw(S);
    for (let j = 0; j <= R; j++) { const t = j / R, row = []; for (let i = 0; i <= Cn; i++) { const u = i / Cn * 2 - 1, a = PI + u * lerp(0.80, 0.52, t), y = lerp(B(PI) + 14, -16, t), r = Math.max(50, S.rho(a, Math.max(34, y))); row.push(S.drape([Math.sin(a) * r, y, Math.cos(a) * r], 2.6 + 3 * t + (lod ? 0 : 2.6 * Math.cos(u * 8.5) * t))); } M.push(row); }
    leaf(P, S, M, { th: 1, ends: true, round: 1, fab: FAB.satin, roles: { top: "main", under: "under", edge: "main" }, out: [0, 0, -1], sh: (i, j) => 0.88 + 0.12 * (0.5 + 0.5 * Math.cos((i / Cn * 2 - 1) * 8.5)), underSh: 0.7 });
    if (!lod) knotted(P, S, PI, B(PI) + 16, { lod: lod, off: 5, fab: FAB.satin, size: 0.7, long: 120, wide: 22, spread: 12, lie: 9.5 });
    return { P, cover: { band: (a) => B(a) * UY, ties: true } };
  }
  // the same square rolled to a rope and tied round the brow, the hair standing over it
  function buildHeadband(lod, form) {
    const S = skullOf(form), P = parts(), B = seat(S, 34, 24, 10), n = Q(lod, 44, 24), m = Q(lod, 9, 6), G = [];
    for (let j = 0; j <= m; j++) G.push(turns(n).map((a) => { const f = j / m * TAU, w = 3.6 + (lod ? 0 : 0.7 * Math.sin(f * 2 + a * 9) + 0.5 * Math.sin(f * 3 - a * 14)), h = 14.5 + (lod ? 0 : 1.6 * Math.sin(a * 5 + 1)), p = S.off(a, B(a) + Math.sin(f) * h, 0.5 + w + Math.cos(f) * w); return p; }));
    sheet(P("main"), S, G, (i, j, p) => { const q = S.off(Math.atan2(p[0], p[2]), B(Math.atan2(p[0], p[2])), 4); return V.sub(p, q); }, { fab: FAB.print, rep: 20, wrap: true, sh: (i, j) => 0.97 + 0.07 * Math.sin(j / m * TAU * 2 + i / n * TAU * 9 + 0.8) });
    knotted(P, S, PI - 0.25, B(PI) + 2, { lod: lod, off: 6, long: 92, wide: 22 });
    return { P, cover: { slice: [(a) => (B(a) - 15) * UY, (a) => (B(a) + 14) * UY] } };
  }

  /* FUR: a roll of it along pts, r thick, and hairs that stand out of its edge. nrm the way it stands off what it lies on */
  function furRoll(part, S, lod, pts, nrm, r, A) {
    const n = pts.length, seg = Q(lod, 8, 5), G = [], at = (i, f, k) => { const T = V.norm(V.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])), N = V.norm(V.sub(nrm[i], V.mul(T, V.dot(nrm[i], T)))), B = V.cross(T, N), c = Math.cos(f) * k * r, s = Math.sin(f) * k * r; return [pts[i][0] + N[0] * c + B[0] * s, pts[i][1] + N[1] * c + B[1] * s, pts[i][2] + N[2] * c + B[2] * s]; };
    for (let j = 0; j <= seg; j++) { const row = []; for (let i = 0; i < n; i++) row.push(at(i, j / seg * TAU, (i === 0 || i === n - 1 ? 0.3 : 1) * (1 + (lod ? 0.08 : 0.17) * lat(i * 3, j % seg, 21)))); G.push(row); }
    sheet(part, S, G, (i, j, p) => V.sub(p, pts[i]), Object.assign({ fab: FAB.wool, sh: (i, j) => 0.86 + 0.20 * lat(i, j % seg, 5) }, A));
    if (lod) return;
    for (const f of [0.30, 0.62]) { const L = []; for (let i = 0; i < n; i++) L.push([at(i, f * TAU, 0.86), V.norm(V.sub(at(i, f * TAU, 1.6), pts[i])), V.norm(V.sub(at(i, f * TAU, 1), pts[i]))]); fringe(part, S, L, r * 0.95, A); }
  }
  /* A PELT over the sheet G (its rows from the bottom up): blades of fur laid the way it is brushed, down and a little outward,
     each over the roots of the ones below it, dark where it grows and light at its tip */
  function pelt(part, S, G, hint, o) {
    const J = G.length - 1, K = G[0].length - 1, at = (u, v) => { const x = u * K, y = v * J, i = Math.min(K - 1, x | 0), j = Math.min(J - 1, y | 0), f = x - i, g = y - j; return V.lerp(V.lerp(G[j][i], G[j][i + 1], f), V.lerp(G[j + 1][i], G[j + 1][i + 1], f), g); };
    let k = 0; for (let r = 0; r < o.rows; r++) for (let c = 0; c < o.cols; c++, k++) {
      const v = cl01((r + 0.5 + 0.7 * (lat(k, r, 31) - 0.5)) / o.rows), u = cl01((c + (r & 1) * 0.5 + 0.8 * (lat(k, c, 32) - 0.5)) / o.cols), p = at(u, v), q = at(Math.min(1, u + 0.01), v), w = at(u, Math.max(0, v - 0.02)), X = V.norm(V.sub(q, p)), N = V.norm(hint(p)), D0 = V.sub(w, p), D = V.norm(V.add(V.norm(D0), V.mul(X, (u - 0.5) * 0.9 + 0.8 * (lat(k, r, 33) - 0.5))));
      const l = o.len * (0.7 + 0.6 * lat(k, r, 34)), b = o.wide * (0.75 + 0.5 * lat(k, r, 35)), sh = 0.92 + 0.16 * lat(k, r, 36), W = V.norm(V.cross(N, D)), pt = (t, e, up) => [0, 1, 2].map((x) => p[x] + D[x] * l * t + W[x] * b * e + N[x] * up), lift = o.lift * (0.6 + 0.8 * lat(k, r, 37));
      sheet(part, S, [[pt(0, -0.5, -0.4), pt(0, 0.5, -0.4)], [pt(0.5, -0.42, lift * 0.8), pt(0.5, 0.42, lift * 0.8)], [pt(1, 0, lift), pt(1, 0, lift)]], () => N, { fab: FAB.wool, sh: (i, j) => sh * [0.70, 0.97, 1.10][j] });
    }
  }
  /* THE LOCKS ON AN EDGE of fur: L[i] = [a point of the edge, out of it, the way the fur looks there]; short blades close together,
     each leaning a little its own way */
  function fringe(part, S, L, len, A) {
    let k = 0; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], d = V.len(V.sub(b[0], a[0])), m = Math.max(1, Math.round(d / 3.1)), along = V.norm(V.sub(b[0], a[0])); for (let c = 0; c < m; c++, k++) {
      const t = (c + 0.5) / m, p = V.lerp(a[0], b[0], t), o = V.lerp(a[1], b[1], t), n = V.norm(V.lerp(a[2], b[2], t)), l = len * (0.72 + 0.42 * lat(k, i, 1)), w = 2.5, sl = 0.75 * lat(k, i, 2), e = [0, 1, 2].map((x) => p[x] + (o[x] + along[x] * sl) * l + n[x] * l * 0.10), A0 = V.add(p, V.mul(along, -w)), B0 = V.add(p, V.mul(along, w)), sh = 0.95 + 0.13 * lat(k, i, 3);
      for (const s of [1, -1]) { const g = V.mul(n, -0.35 * (s < 0 ? 1 : 0)); sheet(part, S, [[V.add(A0, g), V.add(B0, g)], [e, e]], () => V.mul(n, s), Object.assign({ fab: FAB.wool }, A, { sh: s > 0 ? sh : sh * 0.8 })); }
    } }
  }
  /* A TRAPPER'S CAP: a crown of four quarters of cloth, a slab of fur turned up on the brow, a flap each side down over the ear and
     the nape between them, lined with it. "one": one of them has lost its string and stands out. */
  function buildTrapper(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, B = seat(S, 25, 10, -10), n = Q(lod, 48, 24), A = turns(n), rows = Q(lod, 10, 5);
    const C = crownOf(S, { B: B, gap: 8, rise: 23, z: -4, min: 8, n: 2.5, bump: (a, t, p) => (far ? 0 : 2.6 * Math.abs(Math.sin(2 * a)) * Math.sin(PI * Math.min(1, t * 1.05)) + 2.2 * noise3(p[0] / 24, p[1] / 18, p[2] / 24) * Math.sin(PI * Math.min(1, t * 1.3))) });
    const G = []; for (let j = 0; j <= rows; j++) G.push(A.map((a) => C.at(a, j / rows)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.twill, wrap: true, pole: true, sm: far ? null : (i, j, p) => [Math.min(Math.abs(p[0]), Math.abs(p[2] + 4)), p[1], 3.2, -9], sh: (i, j, p) => 0.95 + 0.08 * noise3(p[0] / 20, p[1] / 20, p[2] / 20) });
    // its fleece, turned in against the brow and the temples
    const lap = []; for (let i = 0; i <= Q(lod, 18, 8); i++) lap.push(lerp(-1.25, 1.25, i / Q(lod, 18, 8)));
    sheet(P("accent"), S, [lap.map((a) => C.at(a, 0)), lap.map((a) => S.off(a, B(a) + 1, 4.5)), lap.map((a) => S.off(a, B(a) + 7, 1.2))], (i, j, p) => [-p[0] * 0.01, -1, -p[2] * 0.01], { fab: FAB.wool, sh: (i, j) => 0.62 - 0.12 * j });
    // the fur on the brow: thick, its top edge away from the crown
    const K = Q(lod, 22, 9), J = Q(lod, 6, 3), half = 1.06, face = [], back = [];
    for (let j = 0; j <= J; j++) {
      const row = [], bk = []; for (let i = 0; i <= K; i++) {
        const u = i / K * 2 - 1, a = u * half, w = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 6)), 0.25), mid = B(a) + 31, h = (j / J * 2 - 1) * 33 * (0.35 + 0.65 * w), p = C.at(a, C.up(a, Math.max(0, mid + h - B(a)))), d = V.norm([p[0], 0, p[2]]), e = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(j / J * 2 - 1), 3))) * (0.3 + 0.7 * w), o = 3 + 17 * e + (far ? 0 : 3.2 * lat(i, j, 11)) + 5 * (j / J);
        row.push([Math.sin(a) * (Math.hypot(p[0], p[2]) + o), mid + h, Math.cos(a) * (Math.hypot(p[0], p[2]) + o)]); bk.push(V.add([p[0], mid + h, p[2]], V.mul(d, 1)));
      } face.push(row); back.push(bk);
    }
    const FUR = { fab: FAB.wool, sh: (i, j) => 0.88 + 0.20 * lat(i, j, 6) };
    sheet(P("accent"), S, face, (i, j, p) => [p[0], 0, p[2]], FUR);
    for (const j of [0, J]) sheet(P("accent"), S, [face[j], back[j]], () => [0, j ? 1 : -1, 0], { fab: FAB.wool, sh: j ? 0.9 : 0.55 });
    if (!far) {
      const lock = (j, i, x, y) => { const p = face[j][i], z = V.norm([p[0], 0, p[2]]), t = [z[2], 0, -z[0]]; return [p, V.norm([t[0] * x, y, t[2] * x]), z]; }, round_ = [];
      for (let i = 0; i <= K; i++) round_.push(lock(J, i, (i / K * 2 - 1) * 0.6, 1)); for (let j = J - 1; j > 0; j--) round_.push(lock(j, K, 1, (j / J * 2 - 1) * 0.7)); for (let i = K; i >= 0; i--) round_.push(lock(0, i, (i / K * 2 - 1) * 0.6, -1)); for (let j = 1; j <= J; j++) round_.push(lock(j, 0, -1, (j / J * 2 - 1) * 0.7));
      fringe(P("accent"), S, round_, 8.5); pelt(P("accent"), S, face, (p) => [p[0], 6, p[2]], { rows: 11, cols: 44, len: 14, wide: 4.8, lift: 1.5 });
    }
    // the skirt: the flaps and the nape
    const c0 = 1.04, N = Q(lod, 34, 16), R = Q(lod, 7, 4), low = (a) => { const w = Math.abs(wrapA(a)); return 86 - 50 * bell((w - 1.42) / 0.36); }, skirt = [];
    for (let j = 0; j <= R; j++) { const row = []; for (let i = 0; i <= N; i++) {
      const a = lerp(c0, TAU - c0, i / N), t = j / R, y = lerp(B(a) + 7, low(a), t), aa = wrapA(a), cl = Math.sign(aa) * (Math.abs(aa) < 1.8 ? lerp(Math.abs(aa), lerp(1.42, Math.abs(aa), 0.62), t * t) : Math.abs(aa)), r = Math.max(56, S.rho(cl, Math.max(40, y))); let p = S.over([Math.sin(cl) * r, y, Math.cos(cl) * r], 9);
      const d = V.norm([p[0], 0, p[2]]), open = v === "one" && aa > 0 && aa < 1.95 ? 1 : 0; p = V.add(p, V.mul(d, 2 + (far ? 0 : 1.6 * noise3(p[0] / 20, y / 16, p[2] / 20)) + open * 62 * t * t)); if (open) p[1] += 26 * t * t; row.push(p);
    } skirt.push(row); }
    leaf(P, S, skirt, { th: 6, ends: true, round: Q(lod, 2, 1), fab: FAB.twill, underFab: FAB.wool, roles: { top: "main", under: "accent", edge: "accent" }, out: (i, j, p) => [p[0], 0, p[2]], underSh: 0.72, stitch: far ? 0 : 60, first: 9 });
    const edge = [], en = []; const put = (p) => { edge.push(p); en.push(V.norm([p[0], -30, p[2]])); };
    for (let j = 1; j <= R; j++) put(skirt[j][0]); for (let i = 1; i < N; i++) put(skirt[R][i]); for (let j = R; j >= 1; j--) put(skirt[j][N]);
    furRoll(P("accent"), S, lod, edge, en, 6.5);
    if (!far) for (const s of [-1, 1]) { const i = s > 0 ? Math.round(N * 0.095) : N - Math.round(N * 0.095), p = skirt[R][i], q = [], qn = []; for (let k = 0; k <= 6; k++) { const t = k / 6; q.push(S.over([p[0] * (1 - 0.10 * t), p[1] - 62 * t, p[2] + 6 * Math.sin(t * 3)], 4)); qn.push(V.norm([p[0], 0, p[2]])); } cord(P("trim"), S, q, qn, 1.9, 5, { fab: FAB.braid, sh: 1.6 }); stud(P("trim"), S, q[6], [0, -1, 0], 3.6, 6, 6, { fab: FAB.braid, sh: 1.6 }); }
    return { P, cover: { band: (a) => { const w = Math.abs(wrapA(a)); return (w > 1.04 ? low(a) + 6 : B(a)) * UY; }, room: () => HA_HAIR } };
  }
  /* A FLAT CAP of tweed: one soft top, sewn to two sides that meet behind, fuller in front, where it is pressed down on its short
     peak; low at the back */
  function buildFlatcap(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, B = seat(S, 25, 13, -4), n = Q(lod, 48, 24), A = turns(n), rows = Q(lod, 14, 7), G = [], cloth = (i, j, p) => 0.95 + 0.06 * noise3(p[0] / 18, p[1] / 18, p[2] / 18) + (far ? 0 : 0.05 * lat(i * 7, j * 5, 4));
    for (let j = 0; j <= rows; j++) G.push(new Array(n + 1));
    A.forEach((a, i) => {
      const p = S.off(a, B(a), 3.2), r = Math.hypot(p[0], p[2]), c = Math.cos(a), f = Math.max(0, c), b = Math.max(0, -c), s = Math.abs(Math.sin(a)), o = 31 * Math.pow(f, 1.4) + 17 * Math.pow(s, 1.5) + 5 * b, h = 15 * f * f + 33 * s * s + 40 * b * b, yT = S.top + 13;
      const K = [[r - 0.4, B(a) + 1], [r + o * 0.62, B(a) + h * 0.34], [r + o, B(a) + h], [r + o * lerp(0.80, 0.55, f), lerp(B(a) + h, yT, lerp(0.52, 0.42, f))], [(r + o) * 0.66, lerp(B(a) + h, yT, lerp(0.88, 0.76, f))], [(r + o) * 0.32, yT - 1.5], [0, yT]];
      for (let j = 0; j <= rows; j++) {
        const t = j / rows, R = Math.max(0, spline(K, t, 0)), y = spline(K, t, 1), q = [Math.sin(a) * R, y, c * R - 14 * sm01((t - 0.45) / 0.55)], g = far ? 0 : (2.6 * noise3(q[0] / 27 + 1, q[1] / 17, q[2] / 27) + 1.3 * noise3(q[0] / 11, q[1] / 9, q[2] / 11)) * Math.sin(PI * Math.min(1, t * 1.25)), d = V.norm(V.sub(q, MIDP));
        G[j][i] = S.over([q[0] + d[0] * g, q[1] + d[1] * g, q[2] + d[2] * g], t < 0.1 ? 2.4 : 4);
      }
    });
    sheet(P("main"), S, G, OUTM, { fab: FAB.tweed, wrap: true, pole: true, sm: far ? null : (i, j, p) => [j > 3 ? Math.abs(p[0]) - 56 - 0.10 * p[2] : 99, p[2], 2.6, -40], sh: (i, j, p) => (j ? 1 : 0.82) * cloth(i, j, p) });
    hem(P("under"), S, G[0], 1.8, { fab: FAB.satin }, 9);
    visor(P, S, { at: (a) => S.off(a, B(a) + 2, 2.8), a0: 0.98, len: 51, slope: 0.40, slope1: 1.05, belly: 2.6, th: 3.2, cols: Q(lod, 18, 9), rows: Q(lod, 5, 3), round: Q(lod, 3, 2), fab: FAB.tweed, underFab: FAB.cotton, roles: { top: "main", under: "under", edge: "main" }, sh: (i, j) => [0.6, 0.74, 0.9][j] || 1, underSh: (i, j) => [0.6, 0.8][j] || 0.95 });
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA_HAIR } };
  }

  /* A BERET: one round of felted wool on a leather edge, standing up over the left eye where its badge is and drawn down over the
     right ear (-x). plain: a painter's, no edge, no badge, worn further back */
  function buildBeret(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, plain = v === "plain", B = plain ? seat(S, 44, 14, -10) : seat(S, 25, 10, 2), n = Q(lod, 48, 24), A = turns(n), rows = Q(lod, 15, 7), G = [];
    // where its edge comes to on each side: how far out over the band, how high
    const fallTo = -1.95, lie = (a) => 0.5 + 0.5 * Math.cos(a - fallTo);
    const prof = (a) => {
      const p = S.off(a, B(a), 3.4), r = Math.hypot(p[0], p[2]), w = Math.pow(lie(a), 1.5), f = Math.max(0, Math.cos(a - 0.5)), out = lerp(3, 47, w) + 5 * f, y = B(a) + lerp(39, -7, Math.pow(lie(a), 0.9)) - (plain ? 6 : 0);
      return [[r - 0.4, B(a) + 5], [r + lerp(0.6, 14, w), B(a) + lerp(17, 4, w)], [r + out * 0.72, lerp(B(a) + 6, y, 0.62)], [r + out, y + 5], [r + out * lerp(0.70, 0.62, w), y + lerp(17, 48, w)], [r * lerp(0.62, 0.72, w) + 4, S.top + lerp(8, -9, w)], [0, S.top + 10]];
    };
    for (let j = 0; j <= rows; j++) G.push(new Array(n + 1));
    A.forEach((a, i) => {
      const K = prof(a), x = Math.sin(a), z = Math.cos(a);
      for (let j = 0; j <= rows; j++) {
        const t = Math.pow(j / rows, 0.92), r = Math.max(0, spline(K, t, 0)), y = spline(K, t, 1), q = [x * r + (t > 0.6 ? -7 * sm01((t - 0.6) / 0.4) : 0), y, z * r - 4 * sm01((t - 0.5) / 0.5)], g = far ? 0 : (3.4 * noise3(q[0] / 34 + 1, q[1] / 22, q[2] / 34) + 1.6 * Math.sin(8 * wrapA(a - 0.5) + t * 5) * bell((t - 0.35) / 0.22) * bell(wrapA(a - 0.4) / 1.3)) * Math.sin(PI * Math.min(1, t * 1.4));
        const d = V.norm(V.sub(q, MIDP)); const e = [q[0] + d[0] * g, q[1] + d[1] * g, q[2] + d[2] * g]; G[j][i] = t > 0.18 ? S.over(e, 3.4) : S.clear(e, 2.6);
      }
    });
    sheet(P("main"), S, G, OUTM, { fab: FAB.felt, wrap: true, pole: true, sh: (i, j, p) => (j ? 0.97 : 0.8) + 0.05 * noise3(p[0] / 22, p[1] / 22, p[2] / 22) });
    // its edge
    const h = plain ? 7 : 11, lo = A.map((a) => S.off(a, B(a), 2.0)), hi = A.map((a) => S.off(a, B(a) + h, 2.4)), lean = lo.map((p, i) => V.norm(V.sub(hi[i], p))), nr = lo.map((p, i) => { const o = [p[0], 0, p[2]]; return V.norm(V.sub(o, V.mul(lean[i], V.dot(o, lean[i])))); });
    strip(P(plain ? "main" : "trim"), S, lo.map((p, i) => V.lerp(p, hi[i], 0.5)), nr, (i) => lean[i], (k) => { const i = Math.round(k * n); return V.len(V.sub(hi[i], lo[i])); }, 2.6, { fab: plain ? FAB.felt : FAB.leather, sh: plain ? 0.9 : 1.1 }, true);
    hem(P(plain || far ? "under" : "trim"), S, lo.map((p, i) => V.add(p, V.mul(nr[i], 2.0))), 2, { fab: plain ? FAB.cotton : FAB.leather }, 7);
    if (!plain) {
      const a = 0.40, i = Math.round(a / TAU * n), j = Q(lod, 4, 2), p = V.mul(V.add(G[j][i], G[j + 1][i]), 0.5), e = V.sub(G[j + 1][i], G[j][i]), s = V.sub(G[j][i + 1], G[j][i - 1]), q = V.norm(V.cross(s, e)), z = V.dot(q, V.sub(p, MIDP)) < 0 ? V.mul(q, -1) : q;
      capBadge(P("metal"), S, lod, V.add(p, V.mul(z, 0.8)), z, "crest", 0.82);
    }
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA_HAIR } };
  }

  /* A CROWN out of a party shop: a band of gold card round the brow and nine points cut into its upper edge, open at the top
     with the hair standing in it. Stiff: it goes straight up and a little out, whatever the head under it does. */
  function buildCrown(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, B = seat(S, 40, 26, 14), N = 9, per = far ? 2 : 6, n = N * per, A = turns(n), mid = (B(0) + B(PI)) / 2;
    const tooth = (i) => 1 - Math.abs((i % per) / per * 2 - 1), top = (i) => 27 + 31 * tooth(i);
    const wall = (i, k, o) => { const f = S.off(A[i], B(A[i]), 4), r = Math.hypot(f[0], f[2]) + 0.09 * k * top(i) + o; return [Math.sin(A[i]) * r, lerp(f[1], mid, 0.5 * k) + k * top(i), Math.cos(A[i]) * r]; };
    const face = (o) => [0, 0.45, 1].map((k) => A.map((a, i) => wall(i, k, o)));
    sheet(P("main"), S, face(0), OUTM, { fab: FAB.satin, wrap: true, sh: (i, j) => [0.86, 1, 1.1][j] });
    sheet(P("main"), S, face(-0.9), (i, j, p) => [-p[0], 0, -p[2]], { fab: FAB.satin, wrap: true, sh: () => 0.7 });
    if (!far) for (let t = 0; t < N; t++) { const i = t * per + per / 2, p = wall(i, 0.42, 0.8), z = V.norm([p[0], 0, p[2]]); stud(P(t % 2 ? "accent" : "metal"), S, p, z, 6, 3, 8, { fab: FAB.plain }); }
    return { P, cover: { slice: [(a) => (B(a) - 6) * UY, (a) => (B(a) + 60) * UY] } };
  }

  // A COOK'S HAT: a tall starched band, and the top gathered into it in pleats, blown up over it and sunk to one side
  function buildToque(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, B = seat(S, 27, 12, -12), pl = 24, n = far ? 24 : pl * 4, A = turns(n), foot = A.map((a) => S.off(a, B(a), 3.2)), hb = 58, mid = (B(0) + B(PI)) / 2, G = [];
    const wall = (i, h, o) => { const p = foot[i], r = Math.hypot(p[0], p[2]) + 0.045 * h + (o || 0); return S.clear([Math.sin(A[i]) * r, lerp(p[1], mid, 0.45 * h / hb) + h, Math.cos(A[i]) * r - 0.04 * h], 3); };
    for (const [h, o] of far ? [[0, 0], [hb, 0]] : [[0, 0], [2, 1.6], [hb * 0.5, 2.0], [hb - 2, 1.6], [hb, 0]]) G.push(A.map((a, i) => wall(i, h, o)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.cotton, wrap: true, sm: far ? null : (i, j, p, q) => [Math.min(q.m, q.M - q.m), q.l, 4, -40], sh: (i, j) => (far ? 1 : [0.8, 1, 1, 1, 0.86][j]) });
    hem(P("under"), S, G[0], 1.6, { fab: FAB.cotton }, 14);
    const prof = [[-3, 0.985], [8, 1.05], [24, 1.21], [44, 1.33], [66, 1.33], [84, 1.19], [96, 0.90], [101, 0.50], [102, 0]], T = [];
    for (let j = 0; j < prof.length; j++) T.push(A.map((a, i) => { const [h, k] = prof[j], p = wall(i, hb, 0), t = h / 102, fold = far ? 0 : 0.052 * Math.sin(pl * a) * (1 - 0.35 * t) * (j ? 1 : 0.3), sag = 7 * noise3(Math.sin(a) * 1.4 + 3, t * 1.5, Math.cos(a) * 1.4) * Math.min(1, t * 2) * Math.min(1, (1 - t) * 3), r = Math.hypot(p[0], p[2]) * k * (1 + fold); return [Math.sin(a) * r + 15 * t * t + sag, p[1] * (1 - t) + (mid + hb) * t + h - 9 * Math.sin(PI * t) * Math.sin(a) + sag * 0.7, Math.cos(a) * r - 5 * t]; }));
    sheet(P("main"), S, T, OUTM, { fab: FAB.cotton, wrap: true, pole: true, sh: (i, j) => ([0.72, 0.9][j] || 1) * (far ? 1 : 1 + 0.10 * Math.sin(pl * A[i]) * (j < 6 ? 1 : 0.4)) });
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA_HAIR - 0.0012 } };
  }

  /* PLUMES: a band of stones across the brow and ostrich feathers standing up behind it, a fan of them (a showgirl's) or one at
     the temple (v "one", a flapper's). A feather is a quill and the long soft barbs that fall from both sides of it */
  function buildPlume(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, one = v === "one", B = seat(S, one ? 40 : 34, 30, 14), n = Q(lod, 44, 22), A = turns(n), h = one ? 15 : 24, pts = A.map((a) => S.off(a, B(a), 4.2)), nr = pts.map((p) => V.norm([p[0], 10, p[2]]));
    strip(P("main"), S, pts, nr, [0, 1, 0], h, 3, { fab: FAB.satin }, true);
    if (!far) {
      const st = [], L = one ? 30 : 22; for (let k = -L; k <= L; k++) st.push(k * (one ? 0.055 : 0.075));
      for (const a of st) for (const dy of one ? [0] : [-6.5, 6.5]) { const p = S.off(a, B(a) + dy, 7), q = V.norm([p[0], 10, p[2]]); stud(P("metal"), S, p, q, one ? 3.0 : 3.8, 2.2, 5, { fab: FAB.plain }); }
      const p = S.off(0, B(0) + (one ? 0 : 6), 7.2), q = V.norm([0, 0.2, 1]); if (!one) { plate(P("metal"), S, p, q, [0, 1, 0], ringLine(12, 13, 19), 3.4, 1.2, { fab: FAB.plain }); stud(P("lamp"), S, V.add(p, V.mul(q, 3)), q, 9, 6, 8, { fab: FAB.plain }); }
    }
    const list = one ? [[0.42, 190, 1]] : far ? [-0.95, -0.48, 0, 0.48, 0.95].map((g) => [g, 285 - 55 * Math.abs(g), 0]) : [-1.14, -0.76, -0.38, 0, 0.38, 0.76, 1.14].map((g) => [g, 285 - 52 * Math.abs(g), 0]);
    list.forEach(([g, L, side], k) => {
      const root = side ? S.off(1.05, B(1.05) + 2, 8) : [Math.sin(g) * 46, S.brow + 58 - 10 * g * g, 62 - 26 * Math.abs(g)], K = Q(lod, 18, 7), W = one ? 31 : 42, dx = Math.sin(side ? 0.30 : g), dy = Math.cos(side ? 0.30 : g), line = [];
      // (the quill goes up, leans back, and its tip falls over to the front)
      for (let j = 0; j <= K; j++) { const t = j / K, c = t * t; line.push([root[0] + dx * L * (t - 0.10 * c), root[1] + dy * L * (t - 0.20 * c * t), root[2] + L * (side ? -0.10 * Math.sin(PI * t) + 0.18 * c * t : -0.22 * Math.sin(PI * t * 0.9) + 0.34 * c * t * t)]); }
      const wide = [], U = far ? [-1, 0, 1] : [-1, -0.82, -0.45, 0, 0.45, 0.82, 1], M = line.map((p, j) => {
        const t = j / K, w = W * Math.pow(Math.sin(PI * Math.min(1, 0.06 + 0.88 * t)), 0.62), T = V.norm(V.sub(line[Math.min(K, j + 1)], line[Math.max(0, j - 1)])), X = V.norm(V.cross(T, [0, 0, 1])), Z = V.cross(X, T); wide.push(w);
        return U.map((u) => { const e = Math.abs(u), a = u * w * (1 + (far || e < 0.9 ? 0 : 0.10 * (j & 1 ? 1 : -1) + 0.10 * lat(j, k, u > 0 ? 4 : 5))), back = e * e * w * 0.55 + (far ? 0 : 1.6 * noise3(j * 0.6, u * 3, k)), d = 0.0062 * a * a + (far ? 0 : 1.8 * noise3(j * 0.8 + 4, u * 2, k)); return [p[0] + X[0] * a - Z[0] * d - T[0] * back, p[1] + X[1] * a - Z[1] * d - T[1] * back - 0.0060 * a * a * dy, p[2] + X[2] * a - Z[2] * d - T[2] * back]; });
      });
      const barbs = (i, j) => [j / K * L + Math.abs(U[i]) * wide[j] * 1.1, U[i] * wide[j]], tone = (k0) => (i, j) => k0 * (U[i] === 0 ? 0.86 : Math.abs(U[i]) < 0.5 ? 0.93 : 1.02) * (far ? 1 : 1 + 0.06 * lat(i, j, k)) * lerp(0.74, 1.02, Math.min(1, j / K * 2.2));
      leaf(P, S, M, { th: 0.8, round: 1, ends: false, fab: FAB.barb, roles: { top: "accent", under: "accent", edge: "accent" }, out: [0, 0, 1], sh: tone(1), underSh: tone(0.94), uvs: barbs });
      if (!far) cord(P("accent"), S, line.slice(0, -2), line.slice(0, -2).map(() => [0, 0, 1]), (t) => lerp(1.9, 0.7, t), 4, { fab: FAB.plain, sh: 0.86 });
    });
    return { P, cover: { slice: [(a) => (B(a) - h / 2) * UY, (a) => (B(a) + h / 2) * UY] } };
  }

  /* A HOOD, UP: two halves sewn down the middle behind, its edge turned in over the cord and stitched, standing off the brow;
     deep inside, dark. It comes out of the shoulders, not off the head. mask: a cloth over the face as well. */
  const HOOD_NET = [
    [[0, 211, 97], [42, 204, 93], [73, 177, 81], [85, 131, 67], [81, 68, 65], [59, 6, 71], [24, -36, 74], [5, -66, 84]],
    [[0, 226, 78], [46, 219, 74], [82, 186, 62], [95, 130, 46], [92, 62, 44], [74, -4, 52], [44, -50, 62], [30, -77, 84]],
    [[0, 243, 38], [50, 235, 34], [89, 194, 26], [102, 128, 16], [99, 56, 16], [88, -12, 24], [76, -57, 36], [76, -80, 62]],
    [[0, 250, -12], [50, 241, -14], [89, 196, -20], [103, 124, -26], [100, 50, -22], [94, -13, -14], [102, -56, -4], [116, -78, 10]],
    [[0, 241, -66], [46, 232, -66], [81, 188, -70], [93, 118, -74], [89, 46, -66], [86, -12, -54], [96, -54, -48], [116, -76, -46]],
    [[0, 214, -108], [28, 204, -110], [49, 168, -116], [55, 108, -116], [51, 40, -100], [51, -14, -88], [58, -54, -92], [68, -78, -98]],
    [[0, 200, -122], [0, 186, -127], [0, 152, -133], [0, 96, -130], [0, 34, -110], [0, -16, -98], [0, -56, -104], [0, -80, -112]]];
  // a leaf over a net: rows from its middle line behind (s 1) to its edge (s 0), the rows at sAt[]
  function hung(P, S, K, sAt, C, o) {
    const at = netOf(K), M = sAt.map((s) => { const row = []; for (let i = 0; i <= C; i++) { const u = i / C * 2 - 1; row.push(o.shape(at(s, u), s, u)); } return row; });
    leaf(P, S, M, Object.assign({ ends: true, round: 2, out: OUTM, up: true, seam: true }, o));
    return M;
  }
  function buildHood(lod, form, v) {
    const S = skullOf(form), P = parts(), k = (S.top + 6) / 237, C = Q(lod, 40, 20), R = lod ? [1, 0.86, 0.70, 0.52, 0.34, 0.17, 0.05, 0] : [1, 0.985, 0.95, 0.90, 0.84, 0.78, 0.72, 0.66, 0.60, 0.54, 0.48, 0.42, 0.36, 0.30, 0.235, 0.17, 0.105, 0.05, 0];
    const wave = (x) => { const y = 0.5 + 0.5 * Math.sin(x); return y * y * (3 - 2 * y) * 2 - 1; };
    const M = hung(P, S, HOOD_NET, R, C, {
      th: 3.2, fab: FAB.cotton, roles: { top: "main", under: "inside", edge: "main" },
      shape: (p, s, u) => {
        const w = Math.abs(u), e = sm01(s / 0.16) * sm01((1 - s) / 0.10), d = V.norm([p[0], (p[1] - 90) * 0.5, p[2] * 0.7]), sd = u > 0 ? 1.7 : 0;
        /* (it hangs from the crown and is held at the chin: folds fan out from there, up over the ear and back to the nape,
           and behind the neck the slack of it lies in heaps) */
        const f = Math.atan2((0.97 - w) * 1.35, s + 0.04), far = Math.hypot((0.97 - w) * 1.35, s + 0.04), fan = wave(f * 9.5 + sd + 2.0 * noise3(s * 3, w * 3, sd)) * sm01((far - 0.10) / 0.2) * sm01((0.86 - far) / 0.4);
        const heap = wave(w * 42 - s * 5 + sd + 1.6 * noise3(s * 4, w * 2, 3 + sd)) * bell((w - 0.72) / 0.15) * sm01((s - 0.45) / 0.35);
        const g = (3.2 * fan + 4.4 * heap + 5 * noise3(s * 3 + sd, w * 4, 1)) * e;
        return S.over([(p[0] + d[0] * g), (p[1] + d[1] * g) * (p[1] > 0 ? k : 1), p[2] + d[2] * g], 5);
      },
      stitch: lod ? 0 : -60, first: 21,
      sh: (i, j, p) => (0.95 + 0.07 * noise3(p[0] / 24, p[1] / 24, p[2] / 24)) * (lod ? 1 : [0.70, 0.96][j] || 1), fx: () => [0, 0.6, 0], underSh: (i, j) => lerp(1.9, 0.55, R[j]),
    });
    if (!lod) for (const s of [-1, 1]) {            // the cord, out of its eyelets
      const e = M[R.length - 2][s < 0 ? 6 : C - 6], pts = [], nr = [];
      for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push([e[0] * (1 + 0.10 * t) + s * 2 * Math.sin(t * 5), e[1] - 78 * t, e[2] + 5 + 17 * t]); nr.push([0, 0, 1]); }
      cord(P("main"), S, pts, nr, (t) => (t > 0.86 ? 2.7 : 1.7), 5, { fab: FAB.cotton, sh: (i) => (i > 5 ? 0.5 : 1.18) });
      eyelet(P("main"), S, V.add(e, [0, 0, 3.4]), [s * 0.3, 0.1, 1], 5, { fab: FAB.cotton });
    }
    if (v === "mask") faceRag(P, S.own, lod);
    return { P, cover: { band: () => -0.6, room: (a, y) => 0.010 + 0.022 * sm01((y - 0.36) / 0.1), hideBeard: v === "mask", hood: true } };
  }

  /* A SHELL OF KNIT OR CLOTH OVER THE WHOLE HEAD with a hole in it for the eyes or the face. o: slot {top, bot, a, pow}: how high
     its edges are in front, how far round it goes, how square it is; low: where it ends on the neck; gap, rise */
  function maskShell(P, S, lod, o) {
    const cols = [], sa = o.slot.a, N = Q(lod, 40, 22), inN = Q(lod, 7, 4);
    // (columns close together in the corners of the hole)
    for (let i = -inN; i <= inN; i++) cols.push(sa * Math.sin(i / inN * PI / 2));
    const out = N - inN * 2; for (let i = 1; i < out; i++) cols.push(sa + (TAU - 2 * sa) * i / out); cols.push(TAU - sa);
    const open = (a) => { const w = Math.abs(wrapA(a)); return w >= sa - 1e-6 ? 0 : Math.pow(1 - w * w / (sa * sa), o.slot.pow || 0.5); };
    const my = (a) => { const w = Math.abs(wrapA(a)); return lerp(o.slot.mid, o.back != null ? o.back : o.slot.mid, sm01((w - sa) / (PI - sa))); };
    const top = (a) => my(a) + (o.slot.top - o.slot.mid) * open(a), bot = (a) => my(a) - (o.slot.mid - o.slot.bot) * open(a);
    const C = crownOf(S, { B: top, over: true, gap: o.gap, rise: o.rise, z: -5, min: o.gap + 0.5, n: 2.1, bump: o.bump });
    const G = [], tuck = o.tuck ? 1 : 0, D = Q(lod, o.down || 12, o.downFar || 6) + tuck, U = Q(lod, 11, 6), at = (a, y) => {
      // (a face it is drawn over, the underside of a jaw and a neck it lies on)
      const r = Math.max(24, S.all(a, y)), q = [Math.sin(a) * r, y, Math.cos(a) * r], h = 1 + (o.hang ? o.gap + 0.4 : lerp(o.gap + 0.4, 0.8, sm01((8 - y) / 16))) / r, d = [q[0] * h, y, q[2] * h];
      const u = y - S.jaw(a) - 9;
      return u < 0 ? d : u > 20 ? S.drape(q, o.gap + 0.4) : V.lerp(d, S.drape(q, o.gap + 0.4), u / 20);
    };
    for (let j = 0; j <= D; j++) G.push(new Array(cols.length));
    // (from the hole down: o.hang(a, y, r, up) says how far out it is there, up the point over it as [r, y]; its last row, o.tuck lower, is tucked in on the skin)
    cols.forEach((a, i) => { let up = null; for (let j = D; j >= 0; j--) { const y = lerp(typeof o.low === "function" ? o.low(a) : o.low, bot(a), Math.pow(Math.max(0, j - tuck) / (D - tuck), 0.85)) - (j < tuck ? o.tuck : 0), p = at(a, y); let r = Math.hypot(p[0], p[2]); if (o.hang) r = o.hang(a, y, r, up); if (o.fold) r += o.fold(a, y); up = [r, y]; G[j][i] = [Math.sin(a) * r, o.hang ? y : p[1], Math.cos(a) * r]; } });
    /* (drawn tight it goes straight over what is hollow, with a little give: in front from the nose to the chin, and from the
       chin down to the breast looser; at the sides and behind from the ear and the back of the head to its hem) */
    const taut = (G) => cols.forEach((a, i) => {
      const A = Math.abs(wrapA(a)), side = sm01((A - 0.85) / 0.45), chin = S.jaw(a) + 1, Y = G.map((r) => r[i][1]), R = G.map((r) => Math.hypot(r[i][0], r[i][2]));
      const span = (lo, hi, w) => {
        if (w <= 0) return; const was = R.slice(), on = (j) => j >= tuck && Y[j] >= lo && Y[j] <= hi;
        for (let j = 0; j <= D; j++) if (on(j)) { let r = was[j]; for (let p = 0; p < j; p++) if (on(p)) for (let q = j + 1; q <= D; q++) if (on(q)) { const f = (Y[j] - Y[p]) / (Y[q] - Y[p]); if (f > 0 && f < 1) r = Math.max(r, lerp(was[p], was[q], f)); } R[j] = lerp(was[j], r, w); }
      };
      span(lerp(chin, -99, side), 999, o.taut * Math.max(sm01((1.25 - A) / 0.45), side)); span(-99, chin + 8, 0.6 * (1 - side));
      for (let j = 0; j <= D; j++) { const c = G[j][i], h = R[j] / (Math.hypot(c[0], c[2]) || 1); G[j][i] = [c[0] * h, c[1], c[2] * h]; }
    });
    if (o.taut) taut(G);
    const edge = G[D].map((p, i) => Math.hypot(p[0], p[2]));
    for (let j = 0; j <= U; j++) G.push(cols.map((a, i) => { let p = C.at(a, j || open(a) > 0.02 ? j / U : 0.35 / U); if (!j) p = S.over(p, o.gap + 0.4); const r = Math.hypot(p[0], p[2]), k = open(a) > 0.02 ? 0 : (edge[i] - r) * bell(j / U / 0.35); return k > 0 ? [p[0] * (1 + k / r), p[1], p[2] * (1 + k / r)] : p; }));
    const at0 = sheet(P("main"), S, G, OUTM, { fab: o.fab, wrap: true, pole: true, skip: (i, j) => j === D && Math.abs(wrapA((cols[i] + cols[i + 1]) / 2)) < sa, sh: o.sh });
    // (moved off a head, the cloth under an ear stands in a step over what is below it: tight again)
    if (o.taut) P.tight = () => { const p = P("main").p, n = cols.length, W = []; for (let j = 0; j <= D; j++) W.push(cols.map((a, i) => { const q = (at0 + j * n + i) * 3; return [p[q] / S.ux, p[q + 1] / UY, p[q + 2] / S.uz]; })); taut(W); W.forEach((r, j) => r.forEach((c, i) => { if (j === D) return; const q = (at0 + j * n + i) * 3; p[q] = c[0] * S.ux; p[q + 2] = c[2] * S.uz; })); };
    // the hole's own edge, a roll of the same
    const far = (p, q) => V.len(V.sub(G[p[0]][p[1]], G[q[0]][q[1]])) > 0.5, L = [];
    for (let i = 0; i <= inN * 2; i++) L.push([D, i]); for (let i = inN * 2; i >= 0; i--) L.push([D + 1, i]);
    const turn = L.filter((q, i) => !i || far(q, L[i - 1])); if (!far(turn[0], turn[turn.length - 1])) turn.pop(); turn.push(turn[0]);
    const ring = turn.map(([j, i]) => G[j][i]), nr = ring.map((p) => V.norm(V.sub(p, MIDP)));
    cord(P("main"), S, ring.map((p, i) => V.add(p, V.mul(nr[i], -0.4 * (o.edge || 2.2)))), nr, o.edge || 2.2, 6, { fab: o.fab, sh: 0.94 }, true);
    // behind it the cloth is turned in, level, until it lies on the skin: under a chin back to the throat (once the rest is off the head)
    if (o.lip && !lod) P.tight = () => {
      const p = P("main").p, edge = turn.map(([j, i], k) => { const q = (at0 + j * cols.length + i) * 3; return V.add([p[q] / S.ux, p[q + 1] / UY, p[q + 2] / S.uz], V.mul(nr[k], 0.6 * (o.edge || 2.2))); });      // (from the middle of the roll)
      const skin = edge.map((e) => { const d = V.norm(V.sub([0, Math.max(20, e[1]), 10], e)); let q = e; for (let k = 2; k <= o.lip && S.clear(q, 0.4) === q; k += 2) q = V.add(e, V.mul(d, k)); return q; });
      sheet(P("lip"), S, [edge, skin], (i, j, q) => V.sub([0, 90, 150], q), { fab: o.fab, wrap: true, sh: (i, j) => (j ? 0.45 : 0.8) });
    };
    return { G, cols, top, bot };
  }
  const underJaw = (S) => (x, y, z) => y < 0.12 && y / UY < S.jaw(Math.atan2(x / S.ux, z / S.uz)) - 3;
  function buildBalaclava(lod, form) {
    // (down the neck into a shirt's collar, which stands close to it and higher behind: a finger under the edge of most of them)
    const S = skullOf(form, true), P = parts(), neckEnd = band([[0, -68], [0.35, -67], [0.7, -62], [1.05, -54], [1.31, -46], [1.57, -35], [1.83, -25], [2.1, -21], [2.6, -17], [PI, -16]]);
    P.still = underJaw(S); P.bare = (x, y, z) => P.still(x, y, z) && y / UY > neckEnd(Math.atan2(x / S.ux, z / S.uz)) - 5;
    maskShell(P, S, lod, {
      slot: { mid: S.eye + 3, top: S.brow + 5, bot: S.eye - 18, a: 0.76, pow: 0.40 }, back: S.eye - 4, low: neckEnd, tuck: 9, down: 16, taut: 0.85, gap: 1.6, rise: 4, fab: FAB.fine,
      fold: (a, y) => (lod ? 0 : 1.6 * Math.sin(y / 4.4 + 0.7 * Math.sin(a * 2)) * sm01((26 - y) / 26) * sm01((y - neckEnd(a) - 8) / 16)),
      bump: (a, t, p) => (lod ? 0 : 0.8 * noise3(p[0] / 24, p[1] / 15, p[2] / 24) * (1 - t)),
      sh: (i, j, p) => 0.95 + 0.07 * noise3(p[0] / 28, p[1] / 20, p[2] / 28),
    });
    return { P, cover: { hide: true, hideBeard: true } };
  }
  /* A SCARF ROUND HEAD AND NECK, the face left free from the hairline to under the chin: smooth over the head, a pin's worth of
     folds under the jaw, and the cloth crossed on the breast */
  function buildHijab(lod, form) {
    const S = skullOf(form, true), P = parts();
    maskShell(P, S, lod, {
      slot: { mid: 76, top: S.brow + 41, bot: -6, a: 0.88, pow: 0.5 }, back: 90, low: -112, down: 20, downFar: 9, gap: 3.0, rise: 9, fab: FAB.cotton, edge: 1.6, lip: 30,
      /* (it comes off the ears and the back of the head nearly straight down, goes in under the chin, and lies out over the
         shoulders) */
      hang: (a, y, r, up) => { const c = Math.cos(a), f = Math.max(0, c), dy = up ? up[1] - y : 0, sh = lerp(74 + 62 * Math.pow(sm01((14 - y) / 120), 0.8) - 14 * c * c * sm01((14 - y) / 120), 70 + 36 * sm01((-34 - y) / 84), f * f); return Math.max(r, up ? up[0] - dy * lerp(0.13, 1.7, f * f) : 0, y < 14 ? sh : 0); },
      fold: (a, y) => (lod ? 0 : 2.6 * Math.sin((y + 34 * Math.abs(wrapA(a - 0.5))) / 6.4 + 2.2 * noise3(Math.sin(a) * 2, y / 26, Math.cos(a) * 2)) * sm01((40 - y) / 46) * sm01((y + 108) / 40) + 3.4 * Math.sin(a * 8 + y / 40) * sm01((-50 - y) / 40)),
      bump: (a, t, p) => (lod ? 0 : 1.0 * Math.sin((p[1] - Math.abs(p[0]) * 0.5 + p[2] * 0.4) / 7.5) * sm01(1 - Math.abs(t - 0.25) * 3)) + 4 * Math.max(0, -Math.cos(a)) * Math.sin(PI * t),
      sh: (i, j, p) => 0.95 + 0.06 * noise3(p[0] / 26, p[1] / 14, p[2] / 26),
    });
    // the long end of it, brought under the chin from one ear and thrown over the other shoulder
    const n = Q(lod, 26, 14), m = Q(lod, 8, 4), M = [];
    for (let j = 0; j <= m; j++) { const v = j / m, row = []; for (let i = 0; i <= n; i++) { const t = i / n, a = lerp(1.55, -2.5, t), c = Math.cos(a), f = Math.max(0, c), y0 = lerp(58, -6, sm01(t * 2.6)) - 18 * f - 16 * sm01((t - 0.62) / 0.38), w = lerp(26, 64, sm01(t * 2)), y = y0 - w * v, r = lerp(71 + 60 * Math.pow(sm01((6 - y) / 120), 0.85), 76 + 36 * sm01((-34 - y) / 84), f * f), g = (lod ? 0 : 3.4 * Math.sin(v * 17 + t * 4) * (1 - 0.4 * v)) + 5 * sm01(t * 4), q = Math.max(S.all(a, y) + 6 + (y > 30 ? 14 * sm01((y - 30) / 30) * Math.abs(Math.sin(a)) : 0), r) + g; row.push([Math.sin(a) * q, y, c * q]); } M.push(row); }
    leaf(P, S, M, { th: 2, ends: true, both: true, round: 2, fab: FAB.cotton, roles: { top: "main", under: "inside", edge: "main" }, out: OUTM, panel: true, sh: (i, j) => (j ? 0.95 : 0.86) + 0.08 * Math.sin(j / m * 17 + i / n * 4), underSh: 1.4 });
    return { P, cover: { hide: true, hideBeard: true } };
  }
  // A HEADSCARF: a square folded to a point, tied behind under the hair, its corner down the back of the neck
  function buildKerchief(lod, form) {
    const S = skullOf(form, true), P = parts(), B = seat(S, 41, 3, -46), kn = B(PI) + 12;
    const C = crownOf(S, { B: B, over: true, gap: 3.4, rise: 9, z: -12, min: 4.2, n: 2.1, bump: (a, t, p) => {
      const w = Math.abs(wrapA(a - PI)), d = Math.atan2(p[1] - kn, w * 90); return (lod ? 0 : 1.7 * Math.sin(d * 12 + 1) * Math.exp(-w * 0.9) * sm01(1.1 - t) + 1.0 * noise3(p[0] / 24, p[1] / 17, p[2] / 24)) + 7 * Math.max(0, -Math.cos(a)) * Math.sin(PI * cl01(t * 1.2)) + 4.2 * sm01((1.2 - w) / 0.25) * sm01(1 - t / 0.2); } });
    const cols = turns(Q(lod, 36, 20)), n = Q(lod, 11, 6), G = []; for (let j = 0; j <= n; j++) G.push(cols.map((a) => C.at(a, Math.pow(j / n, 1.1))));
    sheet(P("main"), S, G, OUTM, { fab: FAB.cotton, wrap: true, pole: true, sh: (i, j, p) => (j ? 1 : 0.94) * (0.97 + 0.07 * noise3(p[0] / 22, p[1] / 15, p[2] / 22)), sm: lod ? null : (i, j, p, q) => [q.m, q.l, 7, -40] });
    hem(P("under"), S, G[0], 1.5, { fab: FAB.cotton, open: true });
    // (its corner comes out from under its edge. That and its ends hang under long hair, and are not seen there)
    const M = [], R = Q(lod, 7, 4), Cn = Q(lod, 8, 4);
    for (let j = 0; j <= R; j++) { const t = j / R, row = []; for (let i = 0; i <= Cn; i++) { const u = i / Cn * 2 - 1, a = PI + u * lerp(1.0, 0.06, Math.pow(t, 0.9)), y = lerp(B(PI) + 16 + 10 * u * u, -34, t), r = Math.max(52, S.rho(a, Math.max(34, y))); row.push(S.drape([Math.sin(a) * r, y, Math.cos(a) * r], 5.4 + 7 * t * t + (lod ? 0 : 2 * Math.cos(u * 7) * t))); } M.push(row); }
    leaf(P, S, M, { th: 1.3, ends: true, round: 1, fab: FAB.cotton, out: [0, 0, -1], roles: { top: "tail", under: "tail", edge: "tail" }, sh: 0.97, underSh: 0.7 });
    knotted(P, S, PI, kn - 12, { lod: lod, role: "tail", off: 8, fab: FAB.cotton, size: 0.9, long: 60, lie: 16 });
    return { P, cover: { band: (a) => B(a) * UY, over: true } };
  }
  /* A TURBAN: a long cloth wound round, each turn laid over the last and pulled up to one side of the brow, then to the other,
     so the turns cross in front */
  function buildTurban(lod, form) {
    const S = skullOf(form), P = parts(), B = seat(S, 22, -5, -18), cols = Q(lod, 48, 24), N = Q(lod, 7, 4);
    const body = crownOf(S, { B: B, over: true, gap: 5, rise: 30, z: -10, min: 8, n: 2.05, bump: (a, t, p) => 13 * Math.sin(PI * Math.pow(t, 0.8)) + 7 * Math.max(0, Math.cos(a)) * bell((t - 0.42) / 0.25) + (lod ? 0 : 1.5 * Math.sin(p[1] / 5.4 + Math.abs(wrapA(a)) * 5) * sm01((t - 0.45) / 0.2) * sm01((1 - t) / 0.25)) });
    const n = Q(lod, 11, 6), G = []; for (let j = 0; j <= n; j++) G.push(turns(cols).map((a) => body.at(a, j / n)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.cotton, wrap: true, pole: true, sh: (i, j) => 0.80 + 0.18 * (j / n) }); hem(P("under"), S, G[0], 3, { fab: FAB.cotton }, 7);
    const H = body.yT - B(0), across = lod ? [-1, -0.2, 1] : [-1, -0.9, -0.5, 0.1, 0.65, 1];
    /* Its turns lie one over the other like the leaves of a book, high in the middle of the brow and coming down to both
       ears, so that they meet over the nose in points, one within the other, over a corner of the first turn. */
    for (let k = N - 1; k >= 0; k--) {
      const w = H * 0.115, T = across.map((u) => turns(cols).map((a) => {
        const s = wrapA(a), f = Math.sqrt(s * s + 0.004), up = 0.40 * H * Math.pow(Math.max(0, 1 - f / 1.5), 1.15), h = 6 + up * (1 - k / N * 0.45) + k * H * 0.072 + (Math.cos(s) < 0 ? 8 * Math.cos(s) * Math.cos(s) : 0) + u * w, t = Math.min(0.97, Math.max(0.001, body.up(a, h))), p = body.at(a, t), d = V.norm(V.sub(p, MIDP));
        const o = -0.8 + (3.6 + 0.9 * (N - k)) * Math.pow(Math.max(0, 1 - u * u), 0.5) * (1 - 0.45 * u) + (lod ? 0 : 0.7 * Math.sin(h / 1.7 + 3 * noise3(a * 2, k, 1)) * (1 - u * u));
        return [p[0] + d[0] * o, p[1] + d[1] * o, p[2] + d[2] * o];
      }));
      sheet(P("main"), S, T, OUTM, { fab: FAB.cotton, wrap: true, sh: (i, j) => [0.62, 0.92, 1.02, 1, 0.92, 0.76][lod ? j * 2 : j] });
    }
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA + 0.006 } };
  }
  /* A KEFFIYEH. (none) over the head, held by its own rolled edge, and wound once round the neck; agal: held by the black cord,
     loose on the shoulders; veil: drawn over the nose as well, the eyes left */
  const DRAPE_NET = [
    [[0, 171, 101], [40, 171, 89], [67, 164, 60], [85, 128, 34], [89, 68, 28], [90, 8, 32], [98, -42, 42], [106, -86, 54]],
    [[0, 206, 82], [44, 202, 70], [75, 182, 42], [92, 132, 12], [98, 66, 2], [104, 4, 2], [116, -44, 8], [126, -90, 14]],
    [[0, 236, 30], [46, 229, 24], [80, 190, 8], [93, 130, -20], [99, 62, -32], [107, 0, -34], [122, -48, -32], [134, -94, -32]],
    [[0, 240, -30], [44, 231, -34], [77, 187, -46], [86, 124, -62], [86, 58, -72], [90, -2, -74], [100, -52, -80], [110, -100, -86]],
    [[0, 217, -84], [34, 206, -87], [57, 167, -95], [60, 112, -101], [56, 52, -99], [56, -4, -99], [62, -56, -110], [68, -106, -120]],
    [[0, 200, -101], [0, 184, -107], [0, 150, -115], [0, 100, -115], [0, 46, -107], [0, -6, -105], [0, -58, -118], [0, -110, -130]]];
  function buildShemagh(lod, form, v) {
    const S = skullOf(form, v === "veil"), P = parts(), agal = v === "agal", veil = v === "veil", R = lod ? [1, 0.86, 0.70, 0.52, 0.34, 0.17, 0.06, 0] : [1, 0.98, 0.93, 0.87, 0.80, 0.73, 0.66, 0.59, 0.52, 0.45, 0.38, 0.31, 0.24, 0.17, 0.10, 0.045, 0], C = Q(lod, 40, 20), wind = !agal, dy = S.brow + 22 - 171;
    const B = seat(S, 31, 34, 34), n = Q(lod, 44, 24);
    hung(P, S, DRAPE_NET, R, C, {
      th: 1.6, fab: FAB.print, roles: { top: "main", under: "inside", edge: "main" },
      shape: (p, s, u) => {
        const w = Math.abs(u), low = sm01((w - 0.42) / 0.5), f = lod ? 0.5 : 1, d = V.norm([p[0], 0, p[2] + 6]), e = sm01((1 - s) / 0.08);
        const g = e * f * (8.5 * Math.sin(s * 21 + (u > 0 ? 1 : 3) + 2 * noise3(s * 3, w * 3, 4)) * low + 1.6 * Math.sin(s * 34 + w * 9) * sm01((w - 0.2) / 0.3) * (1 - low) + 2.2 * noise3(s * 6, w * 8, u > 0 ? 5 : 2));
        // (wound round the neck it goes in under the jaw; loose, it stands out from it)
        const tuck = wind ? 1 - 0.30 * bell((p[1] + 22) / 42) : 1;
        let q = [p[0] * tuck + d[0] * g, p[1] + dy * (1 - low), p[2] * tuck + d[2] * g];
        if (wind && q[1] < 6) { const k = sm01((6 - q[1]) / 60), r = Math.hypot(q[0], q[2]) || 1, w = lerp(r, 66, k) / r; q = [q[0] * w, 6 - 34 * k, q[2] * w]; }
        // where it is tied it lies on the head
        const a = Math.atan2(q[0], q[2]), h = q[1] - B(a) - (agal ? 5 : -2), k = 0.96 * bell(h / (h > 0 ? 40 : 19)); if (k > 0.02 && q[1] > 60) { const r = S.rho(a, Math.min(S.top - 4, q[1])); if (r > 20) { const t = S.drape([Math.sin(a) * r, q[1], Math.cos(a) * r], 2.8); q = [lerp(q[0], t[0], k), q[1], lerp(q[2], t[2], k)]; } }
        // (over a covered face its front edges are drawn in against the temples and the cheeks)
        if (veil) { const b = Math.abs(Math.atan2(q[0], q[2])), m = 0.94 * sm01((S.ear.a + 0.10 - b) / 0.34) * sm01((q[1] + 14) / 26); if (m > 0.02) { const r = S.all(Math.atan2(q[0], q[2]), q[1]) + 7 + 0.3 * g, h = r / (Math.hypot(q[0], q[2]) || 1); q = [lerp(q[0], q[0] * h, m), q[1], lerp(q[2], q[2] * h, m)]; } }
        return S.over(q, 2.6);
      },
      sh: (i, j, p) => (0.95 + 0.09 * noise3(p[0] / 18, p[1] / 40, p[2] / 18)) * (agal ? 1 - 0.22 * bell((p[1] - B(Math.atan2(p[0], p[2])) + 6) / 8) : 1), underSh: (i, j) => lerp(1.7, 0.8, R[j]),
    });
    if (agal) for (const [y, r] of [[0, 4.6], [9.6, 4.3]]) {
      const pts = [], nr = []; for (const a of turns(n)) { const p = S.over(S.skin(a, B(a) + y), 5.0); pts.push(p); nr.push(V.norm([p[0], 25, p[2]])); }
      cord(P("trim"), S, pts, nr, (t) => r * (lod ? 1 : 1 + 0.05 * Math.sin(t * TAU * 60)), 7, { fab: FAB.wool }, true);
    } else {
      const m = Q(lod, 8, 5), G = []; for (let j = 0; j <= m; j++) G.push(turns(n).map((a) => { const f = j / m * TAU, w = 5 + (lod ? 0 : 0.9 * Math.sin(f * 2 + a * 10)), h = 12.5 + (lod ? 0 : 1.6 * Math.sin(a * 5)), y = B(a) - 2 + Math.sin(f) * h; return S.over(S.off(a, y, 6 + w + Math.cos(f) * w), 4.0); }));
      sheet(P("main"), S, G, (i, j, p) => { const a = Math.atan2(p[0], p[2]); return V.sub(p, S.off(a, B(a) - 2, 9)); }, { fab: FAB.print, wrap: true, sh: (i, j) => 0.94 + 0.10 * Math.sin(j / m * TAU * 2 + i / n * TAU * 10) });
      cowl(P, S, lod, FAB.print);
      // the point of the cloth, out from under it and down between the shoulders
      const M = [], m2 = Q(lod, 8, 4), n2 = Q(lod, 10, 5);
      for (let j = 0; j <= m2; j++) { const t = j / m2, row = []; for (let i = 0; i <= n2; i++) { const u2 = i / n2 * 2 - 1, w = 92 * (1 - Math.pow(t, 1.25)) + 3, y = -20 - 128 * t; row.push([18 + u2 * w + 6 * t, y - 14 * (1 - t) * u2 * u2, -(76 + 34 * sm01(t * 2.4) + 22 * t) + 20 * u2 * u2 * (1 - t) - (lod ? 0 : 4.5 * Math.sin(u2 * 8 + 1) * sm01(t * 3) * (1 - t * 0.6))]); } M.push(row); }
      leaf(P, S, M, { th: 1.6, ends: true, round: 1, fab: FAB.print, panel: true, out: [0, 0.4, -1], roles: { top: "main", under: "under", edge: "main" }, sh: (i, j) => [0.66, 0.9][j] || 1, underSh: 0.85 });
    }
    if (veil) faceRag(P, S, lod, { role: "main", low: -40, wide: 1.86, tie: false });
    return { P, cover: { band: () => -0.6, room: () => 0.006, hideBeard: veil, hood: true } };
  }
  // CLOTH WOUND ROUND A NECK: turns of it, slack, lower in front, one end over the other
  function cowl(P, S, lod, fab) {
    const n = Q(lod, 44, 22), m = Q(lod, 20, 8), at = (a, f) => {
      const c = Math.cos(a), x = Math.sin(a), g = Math.max(0, c), slack = lod ? 0 : 1, q = f / PI, r0 = 70 + 5 * c * c, y0 = -24 - 17 * g * g + 6 * x;
      const w = 15 + 5 * g + slack * (4.6 * Math.sin(q * 11 + 2.2 * Math.sin(a + 0.6) + 1.2 * Math.sin(2 * a)) + 1.4 * Math.sin(q * 23 - a * 4)), h = 25 + 7 * g;
      return [x * (r0 + Math.cos(f) * w), y0 + Math.sin(f) * h, c * (r0 + Math.cos(f) * w) * 0.98 - 4 + 12 * g];
    };
    const G = []; for (let j = 0; j <= m; j++) G.push(turns(n).map((a) => at(a, lerp(-2.0, 2.7, j / m))));
    sheet(P("main"), S, G, (i, j, p) => { const a = i / n * TAU, c = Math.cos(a), g = Math.max(0, c), r = 70 + 5 * c * c; return V.sub(p, [Math.sin(a) * r, -24 - 17 * g * g + 6 * Math.sin(a), c * r * 0.98 - 4 + 12 * g]); }, { fab: fab, wrap: true, sh: (i, j) => { const q = lerp(-2.0, 2.7, j / m) / PI, a = i / n * TAU; return (lod ? 0.95 : 0.88 + 0.14 * Math.sin(q * 11 + 2.2 * Math.sin(a + 0.6) + 1.2 * Math.sin(2 * a))) * (q > 0.6 ? 0.72 : 1); } });
  }

  /* ---- HELMETS --------------------------------------------------------- */
  /* A SHELL STANDING OFF A HEAD on its pads: an egg, x wide, zf before and zb behind the middle, its top at top; n how square it is;
     rim(a) where its edge runs. at(a, t, o): t 0 the edge .. 1 the top, o mm out */
  function shellOf(S, o) {
    const cy = o.cy || 148, cz = o.cz || 0, ry = o.top - cy, n = o.n || 2.2;
    // how far out from the middle line it is at a height, on a side
    const wide = (a, y) => { const c = Math.cos(a), s = Math.sin(a), z = c > 0 ? o.zf : o.zb, h = y > cy ? (y - cy) / ry : (cy - y) / (o.low || 190), k = Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, h), n)), 1 / n); return k / Math.pow(Math.pow(Math.abs(s) / o.x, n) + Math.pow(Math.abs(c) / z, n), 1 / n); };
    function at(a, t, off) {
      const y0 = o.rim(a), h0 = (y0 - cy) / ry, e0 = h0 > 0 ? Math.asin(Math.min(1, Math.pow(h0, n / 2))) : 0; let y, r;
      if (y0 < cy) { const L = (cy - y0) * 1.0, U = ry * 1.35, d = t * (L + U); if (d < L) { y = y0 + d; r = wide(a, y); } else { const f = (d - L) / U * PI / 2; y = cy + ry * Math.pow(Math.sin(f), 2 / n); r = wide(a, cy) * Math.pow(Math.max(0, Math.cos(f)), 2 / n); } }
      else { const f = lerp(e0, PI / 2, t); y = cy + ry * Math.pow(Math.sin(f), 2 / n); r = wide(a, cy) * Math.pow(Math.max(0, Math.cos(f)), 2 / n); }
      if (o.flare) r += o.flare(a, Math.max(0, y - y0));
      let p = [Math.sin(a) * r, y, Math.cos(a) * r + cz * (1 - 0)];
      if (off) { const q = V.norm([p[0] / (o.x * o.x), Math.max(0, y - cy) / (ry * ry), (p[2] - cz) / ((p[2] > cz ? o.zf * o.zf : o.zb * o.zb))]); p = [p[0] + q[0] * off, p[1] + q[1] * off, p[2] + q[2] * off]; }
      return p;
    }
    const nrm = (a, t) => { const p = at(a, t), y = p[1]; return V.norm([p[0] / (o.x * o.x), Math.max(0, y - cy) / (ry * ry), (p[2] - cz) / (p[2] > cz ? o.zf * o.zf : o.zb * o.zb)]); };
    // the t that is d mm up from the edge
    const up = (a, d) => { const y0 = o.rim(a); return y0 < cy ? d / ((cy - y0) + ry * 1.35) : d / (ry * 1.35 * (1 - Math.asin(Math.min(1, Math.pow((y0 - cy) / ry, n / 2))) / (PI / 2)) + 1e-6); };
    // the point of it that p stands over (seen from its middle), o mm off
    function drop(p, off) {
      const x = p[0], z = p[2] - cz, a = Math.atan2(x, z), e = Math.atan2(p[1] - cy, Math.hypot(x, z)); let lo = 0, hi = 1;
      for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, q = at(a, m); if (Math.atan2(q[1] - cy, Math.hypot(q[0], q[2] - cz)) < e) lo = m; else hi = m; }
      return at(a, (lo + hi) / 2, off);
    }
    return { at, nrm, up, cz, drop };
  }
  // a band round a shell, lift(a) mm up from its edge, lying on its slope
  function girdle(part, S, H, A, lift, w, t, o, B) {
    const g = (a, d) => H.at(a, H.up(a, d), o), up = A.map((a) => V.norm(V.sub(g(a, lift(a) + w / 2), g(a, lift(a) - w / 2)))), pts = A.map((a) => V.mul(V.add(g(a, lift(a) + w / 2), g(a, lift(a) - w / 2)), 0.5)), closed = Math.abs(A[A.length - 1] - A[0]) > 6;
    const nr = up.map((u, i) => { const T = V.sub(pts[closed && i === A.length - 1 ? 1 : Math.min(A.length - 1, i + 1)], pts[closed && i === 0 ? A.length - 2 : Math.max(0, i - 1)]), q = V.norm(V.cross(T, u)); return V.dot(q, V.sub(pts[i], [0, pts[i][1] - 20, 0])) < 0 ? V.mul(q, -1) : q; });
    strip(part, S, pts, nr, (i) => up[i], w, t, B, closed);
  }
  // how loose a cover is, 0..1: a band that lies d mm up from the edge holds it flat on the shell
  const girded = (H, a, t, d) => sm01((Math.abs(t / H.up(a, 1) - d) - 11) / 10);
  // a piece of tape or cloth w x h mm lying on a shell: bent as the shell is, d thick
  function patch(part, S, H, p, n, up, w, h, r, d, A) {
    const z = V.norm(n), x = V.norm(V.cross(up, z)), y = V.cross(z, x), nu = Math.max(2, Math.round(w / 16)), vs = [-h / 2, -h / 2 + r, 0, h / 2 - r, h / 2], at = (u, v, o) => H.drop([p[0] + x[0] * u + y[0] * v, p[1] + x[1] * u + y[1] * v, p[2] + x[2] * u + y[2] * v], o), half = (j) => w / 2 - (j === 0 || j === 4 ? r : 0);
    const G = vs.map((v, j) => { const row = []; for (let i = 0; i <= nu; i++) row.push(at((i / nu * 2 - 1) * half(j), v, d)); return row; });
    sheet(part, S, G, () => z, Object.assign({ sm: (i, j, q, k) => [Math.min(k.l, k.L - k.l, k.m, k.M - k.m), k.l + k.m, 2.4, -40] }, A));
    const line = []; for (let i = 0; i <= nu; i++) line.push([(i / nu * 2 - 1) * half(0), vs[0]]); for (const j of [1, 2, 3]) line.push([half(j), vs[j]]); for (let i = nu; i >= 0; i--) line.push([(i / nu * 2 - 1) * half(4), vs[4]]); for (const j of [3, 2, 1]) line.push([-half(j), vs[j]]); line.push(line[0]);
    sheet(part, S, [line.map((q) => at(q[0], q[1], -0.6)), line.map((q) => at(q[0], q[1], d))], (i, j, q) => V.sub(q, p), Object.assign({}, A, { sh: 0.8, sm: null, wrap: true }));
  }
  // a cloth's picture laid over a dome from its top down, so that it has no seam and no pole: mm
  const overTop = (S, H) => (i, j, p) => { const dx = p[0], dz = p[2] - H.cz, r = Math.hypot(dx, dz) || 1e-6, f = Math.atan2(r, Math.max(-60, p[1] - 150)) * 112; return [dx / r * f, dz / r * f]; };
  /* THE EDGE OF A SHELL: rubber round it, its thickness, and the dark of the pads in it. row its lowest corners */
  function shellRim(P, S, lod, row, th, o) {
    const inn = (p, d, y) => { const r = Math.hypot(p[0], p[2]) || 1, k = 1 - d / r; return [p[0] * k, p[1] + y, p[2] * k]; };
    if (o && o.rubber && !lod) { const pts = row, nr = pts.map((p) => V.norm([p[0], 0, p[2]])), G = [[0.3, 7], [1.9, 6.4], [2.2, 2], [1.4, -1.6], [-1.6, -2.6], [-th, -1.8]].map(([d, y]) => pts.map((p) => inn(p, -d, y))); sheet(P("trim"), S, G, (i, j, p) => (j > 3 ? [0, -1, 0] : nr[i]), { fab: FAB.plain, wrap: true, sh: 1.25 }); }
    const G = [row, row.map((p) => inn(p, th * 0.5, -1.8)), row.map((p) => inn(p, th, 0)), row.map((p) => { const a = Math.atan2(p[0], p[2]), q = S.over(S.skin(a, Math.max(40, p[1] + 14)), 2.4), m = inn(p, th + 6, 10); return Math.hypot(q[0], q[2]) > Math.hypot(m[0], m[2]) ? m : q; })];
    sheet(P(o && o.role || "under"), S, G, (i, j, p) => (j > 1 ? [-p[0], -20, -p[2]] : [0, -1, 0]), { fab: FAB.cotton, wrap: true, sh: (i, j) => [0.9, 0.6, 0.34, 0.16][j] });
  }
  /* THE DARK IN A SHELL, for an eye that looks in past a cheek: its own inner side, coarse. G its outside; js, is the rows and
     columns kept of it; hole(i, j) the cells it is open at */
  function shellIn(P, S, G, js, is, hole) {
    js = js || [1, 3, 5, 7, G.length - 1]; is = is || Array.from({ length: 13 }, (_, i) => Math.round(i * (G[0].length - 1) / 12));
    sheet(P("inside"), S, js.map((j) => is.map((i) => { const p = G[j][i], l = V.len(V.sub(p, MIDP)) || 1; return V.lerp(p, MIDP, 5 / l); })), (i, j, p) => V.sub(MIDP, p), { fab: FAB.cotton, wrap: true, pole: true, skip: hole, sh: 0.35 });
  }
  /* A CHIN STRAP: webbing from the shell in front of the ear (and behind it) to a buckle under the ear's lobe, and along the jaw
     to a cup on the chin. It is drawn tight: from the shell to the buckle it runs straight, whatever cheek is behind it, so on
     another face only its lower end goes with the jaw (hang). H its shell; o.fa, o.ra the two places on its edge; o.single: only
     the one in front; o.bare: a strap under the chin and no cup */
  function chinstrap(P, S, H, lod, o) {
    S = S.own; const n = Q(lod, 9, 4), w0 = o.w || 16, aC = 0.37, yC = S.jaw(aC) + w0 / 2 + 4, E = S.ear, zF = E.front + w0 / 2 + 1.5, yJ = E.bot - 19;
    // where the skin is z mm forward of the ears' line, at that height
    const round_ = (z, y) => { let a = 1.5; for (let i = 0; i < 5; i++) a = Math.acos(Math.max(-1, Math.min(1, z / (S.rho(a, y) || 60)))); return a; };
    const aJ = round_(zF - 5, yJ);
    const web = (pts, nr, w, hang) => {
      const m = pts.length - 1, G = []; for (const [u, d] of [[-1, 0], [-1, 1.3], [0, 1.8], [1, 1.3], [1, 0]]) G.push(pts.map((p, i) => { const T = V.norm(V.sub(pts[Math.min(m, i + 1)], pts[Math.max(0, i - 1)])), X = V.norm(V.cross(T, nr[i])); return [p[0] + X[0] * u * w / 2 + nr[i][0] * d, p[1] + X[1] * u * w / 2 + nr[i][1] * d, p[2] + X[2] * u * w / 2 + nr[i][2] * d]; }));
      sheet(P("strap"), S, G, (i) => nr[i], { fab: FAB.web, hang, sm: lod ? null : (i, j, p, q) => [Math.min(q.m, q.M - q.m), q.l, 2.4, -40], sh: (i, j) => (j === 0 || j === 4 ? 0.7 : 0.98) });
    };
    // webbing hung through these points, on the skin where it would go in, or the hair in front of the ear
    const hung_ = (K, w, keep, hold) => { const pts = [], nr = []; for (let i = 0; i <= n; i++) { let p = [0, 1, 2].map((x) => spline(K, i / n, x)); if (keep) p = keep(p); p = S.clear(p, 2.2 + 1.4 * sm01((p[1] - E.bot) / 14)); pts.push(p); nr.push(V.norm([p[0], (p[1] - 60) * 0.2, p[2] * 0.5])); } web(pts, nr, w, (i) => hold(i / n)); };
    for (const s of [-1, 1]) {
      const J = S.off(s * aJ, yJ, 2.2), nJ = S.n(S.skin(s * aJ, yJ)), pts = [], nr = [], m = Q(lod, 10, 5);
      // down in front of the ear; and up again behind it, from under the lobe
      const A = H.at(s * o.fa, H.up(s * o.fa, 12), -7); hung_([A, V.lerp(A, J, 0.5), J], w0, (p) => (p[1] > E.bot - 8 && p[2] < zF ? [p[0], p[1], zF] : p), (t) => [J, t]);
      if (!o.single) { const at = (z, y, k) => { const a = round_(z, y); return S.off(s * a, y, k); }; hung_([J, at(E.z + 6, E.bot - w0 / 2 - 5, 2.4), at(E.back - w0 / 2 + 2, E.bot + 8, 2.8), H.at(s * o.ra, H.up(s * o.ra, 14), -7)], w0, null, (t) => [J, Math.max(0, 1 - 2.2 * t)]); }
      for (let i = 0; i <= m; i++) { const t = i / m, a = lerp(aJ, aC, t), y = Math.max(lerp(yJ, yC, Math.pow(t, 0.8)), S.jaw(a) + w0 / 2 + 2), q = S.skin(s * a, y), d = S.n(q); pts.push(V.add(q, V.mul(d, 1.6))); nr.push(V.norm([d[0], d[1] * 0.4, d[2]])); }
      web(pts, nr, w0);
      // (its buckles are of the strap: they lie on his jaw with it)
      if (!lod) { plate(P("strap"), S, V.add(J, V.mul(nJ, 1.0)), nJ, [0, 1, 0], box2(w0 + 5, w0 + 6, 3), 3.6, 1.4, { fab: FAB.shell, sh: 0.74 }); plate(P("strap"), S, V.add(pts[3], V.mul(nr[3], 1.0)), nr[3], V.norm(V.cross(V.sub(pts[4], pts[2]), nr[3])), box2(11, w0 + 5, 2.5), 3.0, 1.2, { fab: FAB.shell, sh: 0.95 }); }
    }
    // the cup: on the point of the chin, under the lip, and a little way in under the jaw
    const y0 = S.jaw(0), C = Q(lod, 12, 6), G = [[], [], [], [], []];
    for (let i = 0; i <= C; i++) {
      const u = i / C * 2 - 1, e = Math.pow(Math.abs(u), 1.5), a = u * (aC + 0.05), hi = lerp(S.mouth - 17, yC + w0 / 2 - 1, e), lo = Math.max(lerp(y0 + 1, yC - w0 / 2 + 1, e), S.jaw(a) + 0.5), thick = lerp(4.4, 2.2, e);
      [[0, 0.8], [0.14, thick * 0.86], [0.55, thick], [1, thick * 0.9]].forEach(([v, d], j) => { const q = S.skin(a, lerp(hi, lo, v)), z = S.n(q); G[j].push(V.add(q, V.mul(V.norm([z[0], z[1] * 0.25, z[2]]), d))); });
      const p = G[3][i], k = 1 - 0.13 * (1 - e); G[4].push([p[0] * k, p[1] - 4.5 * (1 - e) - 0.4, p[2] * k]);
    }
    sheet(P("strap"), S, G, (i, j, p) => [p[0], 0, p[2]], { fab: FAB.cotton, sh: (i, j) => [0.8, 1, 1, 0.92, 0.6][j], sm: lod ? null : (i, j, p, q) => [Math.min(q.m, q.M - q.m - 7), q.l, 3, -40] });
  }
  /* THE HELMET OF A SOLDIER AND OF A SWAT TEAM. (none) the army's, cut to the middle of the ear, in a cover of the uniform's cloth,
     tucked and sewn in three panels, a bracket for his night glasses in front; swat: bare and cut high over the ears, rails along
     its sides, hook tape on its crown, a battery behind */
  function* buildBallistic(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, swat = v === "swat", n = Q(lod, 48, 28), A = turns(n);
    const keys = swat ? [[0, S.brow + 15], [0.75, S.brow + 11], [1.15, S.ear.top + 14], [1.50, S.ear.top + 13], [1.90, S.ear.top + 2], [2.30, S.ear.y - 6], [2.7, S.ear.y - 17], [PI, S.ear.y - 20]]
      : [[0, S.brow + 15], [0.70, S.brow + 11], [1.05, S.ear.top + 6], [1.35, S.ear.y + 12], [1.75, S.ear.y + 1], [2.15, S.ear.y - 12], [2.6, S.ear.y - 21], [PI, S.ear.y - 23]];
    const line = band(keys), H = shellOf(S, { x: 101, zf: 126, zb: 128, top: S.top + 28, cz: -3, n: 2.2, rim: line, flare: (a, d) => (swat ? 0 : 4.5 * Math.pow(Math.abs(Math.sin(a)), 2) * bell(d / 34)) });
    const rows = far ? [0, 0.16, 0.36, 0.58, 0.80, 1] : [0, 0.035, 0.08, 0.16, 0.26, 0.38, 0.50, 0.62, 0.74, 0.87, 1], G = [];
    // (the cover: loose on the crown, drawn in by its cord at the edge, in small tucks)
    const loose = (a, t, p) => (swat || far ? 0 : 1.6 * noise3(p[0] / 26 + 1, p[1] / 19, p[2] / 26) * Math.sin(PI * Math.min(1, t * 1.6)) + 1.1 * Math.sin(a * 27 + 3 * noise3(p[0] / 20, 1, p[2] / 20)) * bell((t - 0.05) / 0.09));
    for (const t of rows) { G.push(A.map((a) => H.at(a, t, loose(a, t, H.at(a, t))))); yield; }
    sheet(P("main"), S, G, OUTM, swat ? { fab: FAB.shell, wrap: true, pole: true, uvs: overTop(S, H), sh: (i, j, p) => 0.98 + 0.05 * noise3(p[0] / 19, p[1] / 19, p[2] / 19) }
      : { fab: FAB.twill, wrap: true, pole: true, uvs: overTop(S, H), fx: () => [0, 0.35, 0], sm: far ? null : (i, j, p) => [Math.abs(p[0]) - 47, p[2] - p[1], 3.2, -9], sh: (i, j, p) => (j ? 1 : 0.86) * (0.96 + 0.07 * noise3(p[0] / 22, p[1] / 22, p[2] / 22)) });
    yield;
    shellRim(P, S, lod, G[0], 9, { rubber: swat, role: swat ? "trim" : "under" }); if (!far) shellIn(P, S, G);
    if (!far) {
      const on = (a, d, o) => H.at(a, H.up(a, d), o || 0), nn = (a, d) => H.nrm(a, H.up(a, d)), PL = { fab: FAB.plain };
      if (swat) {
        for (const s of [-1, 1]) {
          yield;
          // a rail along the side: its body, its two lips, the slots between them
          const K = 14, body = [], top = [], bot = [], nr = []; for (let k = 0; k <= K; k++) { const a = s * lerp(0.92, 2.22, k / K); body.push(on(a, 25, 0.5)); top.push(on(a, 36, 1)); bot.push(on(a, 14, 1)); nr.push(nn(a, 25)); }
          strip(P("hard"), S, body, nr, [0, 1, 0], (k) => 24 * (1 - 0.45 * Math.pow(Math.abs(k * 2 - 1), 6)), 4.4, PL); for (const L of [top, bot]) strip(P("hard"), S, L.slice(1, K), nr.slice(1, K), [0, 1, 0], 4.6, 7.6, { fab: FAB.plain, sh: 1.12 });
          for (let k = 2; k < K - 1; k += 2) { const a = s * lerp(0.92, 2.22, (k + 0.5) / K); plate(P("trim"), S, on(a, 25, 4.6), nn(a, 25), [0, 1, 0], box2(6.5, 11, 1.4), 0.7, 0.3, { fab: FAB.plain, sh: 0.55 }); }
          for (const a of [0.92, 2.22]) stud(P("hard"), S, on(s * a, 25, 2.6), nn(s * a, 25), 5.2, 3.4, 8, { fab: FAB.plain, sh: 1.2 });
          // hook tape
          patch(P("under"), S, H, H.at(s * 1.55, 0.60), H.nrm(s * 1.55, 0.60), [0, 1, 0], 76, 38, 8, 1.7, { fab: FAB.wool, sh: 0.88 });
        }
        const tp = H.at(0, 0.84); patch(P("under"), S, H, tp, H.nrm(0, 0.84), [0, 0, -1], 84, 54, 10, 1.7, { fab: FAB.wool, sh: 0.88 });
        const q = on(PI, 58, 0.5), z = nn(PI, 58); plate(P("main"), S, q, z, [0, 1, 0], box2(90, 48, 9), 17, 7, { fab: FAB.twill, sh: 0.9, on: H.drop }); plate(P("trim"), S, V.add(q, V.mul(z, 16.6)), z, [0, 1, 0], box2(80, 15, 2), 1.6, 0.6, { fab: FAB.web, sh: 1.1 });
      } else {
        // his name on the tape behind, two eyes of light
        const T = []; for (let k = 0; k <= 8; k++) T.push(PI + lerp(-0.34, 0.34, k / 8)); girdle(P("under"), S, H, T, () => 38, 26, 1.6, 0.8, { fab: FAB.web, sh: 0.86 });
        for (const s of [-1, 1]) plate(P("lamp"), S, on(PI + s * 0.17, 38, 2.4), nn(PI + s * 0.17, 38), [0, 1, 0], box2(18, 11, 2), 0.7, 0.3, PL);
      }
      yield;
      // the bracket in front: a plate on the shell with a dovetail in it
      const BOLTED = { fab: FAB.plain, on: H.drop, bend: 1 }, a0 = on(0, swat ? 40 : 34, 0.2), z = nn(0, swat ? 40 : 34); plate(P("hard"), S, a0, z, [0, 1, 0], swat ? both([[0, -29], [12, -29], [20, -29], [25, -24], [25, -10], [25, 2], [20, 15], [15, 26], [9, 30], [0, 30]]) : both([[0, -22], [11, -22], [19, -22], [22, -18], [22, -2], [22, 14], [16, 20], [8, 20], [0, 20]]), 5.0, 1.6, BOLTED);
      plate(P("trim"), S, V.add(a0, V.add(V.mul(z, 5.4), [0, -4, 0])), z, [0, 1, 0], both([[0, -14], [10, -14], [13, 13], [0, 13]]), 1.2, 0.4, { fab: FAB.plain, sh: 0.6 });
      for (const [x, y] of swat ? [[-17, -20], [17, -20], [0, 22]] : [[-15, 13], [15, 13]]) stud(P("metal"), S, V.add(a0, V.add(V.mul(z, 5.2), [x, y * z[2], -y * z[1]])), z, 2.6, 1.1, 7, PL);
    }
    yield;
    chinstrap(P, S, H, lod, { fa: 1.06, ra: 2.30 });
    return { P, cover: { band: (a) => line(a) * UY, room: () => HA + 0.030 } };
  }
  /* THE RUSSIAN ONE: rounder, down over half the ear, in a cloth cover with a belt round it, a bracket in front and a weight behind */
  function* build6b47(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, n = Q(lod, 48, 28), A = turns(n);
    const line = band([[0, S.brow + 14], [0.7, S.brow + 10], [1.05, S.ear.top + 2], [1.35, S.ear.y + 6], [1.75, S.ear.y - 4], [2.15, S.ear.y - 15], [2.6, S.ear.y - 23], [PI, S.ear.y - 25]]);
    const H = shellOf(S, { x: 103, zf: 125, zb: 130, top: S.top + 27, cz: -3, n: 2.08, rim: line, flare: (a, d) => 8 * Math.pow(Math.abs(Math.sin(a)), 2) * bell(d / 40) });
    const rows = far ? [0, 0.16, 0.36, 0.58, 0.80, 1] : [0, 0.035, 0.08, 0.135, 0.18, 0.26, 0.38, 0.50, 0.62, 0.74, 0.87, 1], G = [];
    const loose = (a, t, p) => (far ? 0 : (1.9 * noise3(p[0] / 24 + 1, p[1] / 17, p[2] / 24) * Math.sin(PI * Math.min(1, t * 1.5)) + 1.3 * Math.sin(a * 23 + 3 * noise3(p[0] / 20, 1, p[2] / 20)) * bell((t - 0.05) / 0.08)) * girded(H, a, t, 30));
    for (const t of rows) { G.push(A.map((a) => H.at(a, t, loose(a, t, H.at(a, t))))); yield; }
    sheet(P("main"), S, G, OUTM, { fab: FAB.twill, wrap: true, pole: true, uvs: overTop(S, H), fx: () => [0, 0.35, 0], sm: far ? null : (i, j, p) => [Math.min(Math.abs(p[0]), 60), p[2] - p[1], 3.2, -9], sh: (i, j, p) => (j ? 1 : 0.86) * (0.96 + 0.07 * noise3(p[0] / 22, p[1] / 22, p[2] / 22)) });
    yield;
    shellRim(P, S, lod, G[0], 9); if (!far) shellIn(P, S, G);
    const on = (a, d, o) => H.at(a, H.up(a, d), o || 0), nn = (a, d) => H.nrm(a, H.up(a, d));
    girdle(P("stain"), S, H, A, () => 30, 23, 2.0, far ? 0.4 : 0.9, { fab: FAB.web, sm: far ? null : (i, j, p, q) => [Math.min(q.m, q.M - q.m), q.l, 3, -40] });
    if (!far) {
      for (const a of [0.62, -0.62, 1.5, -1.5, 2.45, -2.45]) patch(P("main"), S, H, on(a, 30), nn(a, 30), [0, 1, 0], 15, 33, 2, 4.2, { fab: FAB.twill, sh: 0.95 });
      const a0 = on(0, 40, 0.4), z = nn(0, 40); plate(P("hard"), S, a0, z, [0, 1, 0], both([[0, -24], [8, -24], [15, -24], [19, -19], [19, -3], [19, 12], [12, 22], [6, 22], [0, 22]]), 6.2, 2, { fab: FAB.plain, on: H.drop, bend: 1 }); plate(P("trim"), S, V.add(a0, V.add(V.mul(z, 6.4), [0, -2, 0])), z, [0, 1, 0], both([[0, -13], [8, -13], [10, 11], [0, 11]]), 1, 0.4, { fab: FAB.plain, sh: 0.6 });
      const q = on(PI, 66, 0), w = nn(PI, 66); plate(P("main"), S, q, w, [0, 1, 0], box2(86, 46, 9), 15, 6, { fab: FAB.twill, sh: 0.93, on: H.drop }); plate(P("main"), S, V.add(q, V.add(V.mul(w, 13.6), [0, 13, 0])), w, [0, 1, 0], box2(80, 21, 5), 3.0, 1.2, { fab: FAB.twill, sh: 0.98 });
    }
    yield;
    chinstrap(P, S, H, lod, { fa: 1.12, ra: 2.30 });
    return { P, cover: { band: (a) => line(a) * UY, room: () => HA + 0.026 } };
  }
  /* THE OLD KEVLAR POT: low over the ears and flared there, a short bill over the brow, a cloth cover, a green elastic round it with
     two eyes of light behind */
  function* buildPasgt(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, n = Q(lod, 48, 28), A = turns(n);
    const line = band([[0, S.brow + 13], [0.62, S.brow + 11], [1.0, S.ear.top + 4], [1.32, S.ear.y - 6], [1.75, S.ear.y - 14], [2.2, S.ear.y - 22], [2.6, S.ear.y - 27], [PI, S.ear.y - 29]]);
    const H = shellOf(S, { x: 102, zf: 124, zb: 130, top: S.top + 28, cz: -3, n: 2.15, rim: line, flare: (a, d) => (13 * Math.pow(Math.abs(Math.sin(a)), 1.6) + 7 * Math.max(0, -Math.cos(a))) * bell(d / 36) + 15 * Math.pow(Math.max(0, Math.cos(a)), 5) * bell(d / 13) });
    const rows = far ? [0, 0.10, 0.30, 0.54, 0.78, 1] : [0, 0.03, 0.07, 0.12, 0.18, 0.26, 0.38, 0.50, 0.62, 0.74, 0.87, 1], G = [];
    const lift = (a) => 24 + 12 * Math.max(0, -Math.cos(a)), on = (a, d, o) => H.at(a, H.up(a, d), o || 0), nn = (a, d) => H.nrm(a, H.up(a, d));
    const loose = (a, t, p) => (far ? 0 : (1.8 * noise3(p[0] / 25 + 1, p[1] / 18, p[2] / 25) * Math.sin(PI * Math.min(1, t * 1.5)) + 1.2 * Math.sin(a * 25 + 3 * noise3(p[0] / 20, 1, p[2] / 20)) * bell((t - 0.05) / 0.08)) * girded(H, a, t, lift(a)));
    for (const t of rows) { G.push(A.map((a) => H.at(a, t, loose(a, t, H.at(a, t))))); yield; }
    sheet(P("main"), S, G, OUTM, { fab: FAB.twill, wrap: true, pole: true, uvs: overTop(S, H), fx: () => [0, 0.35, 0], sm: far ? null : (i, j, p) => [Math.abs(p[0]) - 44, p[2] - p[1], 3.2, -9], sh: (i, j, p) => (j ? 1 : 0.86) * (0.96 + 0.07 * noise3(p[0] / 22, p[1] / 22, p[2] / 22)) });
    yield;
    shellRim(P, S, lod, G[0], 9); if (!far) shellIn(P, S, G);
    girdle(P("stain"), S, H, A, lift, 24, 2.0, far ? 0.6 : 1.0, { fab: FAB.web, sh: 0.92, sm: far ? null : (i, j, p, q) => [Math.min(q.m, q.M - q.m), q.l, 3, -40] });
    if (!far) for (const s of [-1, 1]) plate(P("lamp"), S, on(PI + s * 0.20, lift(PI), 3.3), nn(PI + s * 0.20, lift(PI)), [0, 1, 0], box2(19, 12, 2), 0.7, 0.3, { fab: FAB.plain });
    yield;
    chinstrap(P, S, H, lod, { fa: 1.20, single: true });
    return { P, cover: { band: (a) => line(a) * UY, room: () => HA + 0.020 } };
  }
  /* THE GALEA: a legionary's iron helmet, the Imperial Gallic pattern: a bowl low on the nape, two brows raised in the iron, a brass
     bar over them against a downward cut, a broad guard behind the neck, the ears free under their arches, and a hinged guard on
     each cheek cut round the eye and the mouth, brass at its edge. crest: a centurion's, a brush of dyed horsehair from ear to ear. */
  function buildGalea(lod, form, v) {
    const S = skullOf(form), P = parts(), far = !!lod, n = Q(lod, 56, 28), A = turns(n), PL = { fab: FAB.plain }, HARD = { fab: FAB.shell };
    const line = band([[0, S.brow + 16], [0.55, S.brow + 15], [0.95, S.ear.top + 19], [1.25, S.ear.top + 11], [1.60, S.ear.top + 9], [1.95, S.ear.top - 6], [2.3, S.ear.bot + 6], [PI, S.ear.bot - 2]]);
    const H = shellOf(S, { x: S.rho(PI / 2, S.brow + 28) + 19, zf: S.rho(0, S.brow + 28) + 17, zb: S.rho(PI, S.brow + 28) + 19, top: S.top + 24, cz: 0, n: 2.16, rim: line, low: 260 });
    const rows = far ? [0, 0.14, 0.34, 0.6, 0.82, 1] : [0, 0.05, 0.12, 0.22, 0.34, 0.46, 0.60, 0.74, 0.88, 1], M0 = rows.map((t) => A.map((a) => H.at(a, t)));
    const on = (a, d, o) => H.at(a, H.up(a, d), o || 0), nn = (a, d) => H.nrm(a, H.up(a, d));
    sheet(P("main"), S, M0, OUTM, { fab: FAB.shell, wrap: true, pole: true });
    shellRim(P, S, lod, M0[0], 6); if (!far) shellIn(P, S, M0);
    // the bar over the brow, and the brows and the ribs behind, beaten up out of the iron
    const bar = [], bn = [], nb = Q(lod, 22, 10); for (let i = 0; i <= nb; i++) { const a = (i / nb * 2 - 1) * 1.34; bar.push(on(a, 17 - 5 * a * a * 0.5, 2.5)); bn.push(nn(a, 17)); }
    strip(P("metal"), S, bar, bn, [0, 1, 0], 11, 9, PL);
    if (!far) {
      for (const s of [-1, 1]) for (const [h, r] of [[36, 3.4], [46, 2.6]]) { const p = [], q = []; for (let i = 0; i <= 16; i++) { const t = i / 16, a = s * lerp(0.10, 1.12, t), y = h + 15 * Math.sin(PI * Math.pow(t, 0.75)) - 9 * t; p.push(on(a, y, -1.4)); q.push(nn(a, y)); } cord(P("main"), S, p, q, (t) => r * (0.35 + 0.65 * Math.sin(PI * Math.min(1, t * 1.1 + 0.05))), 7, HARD); }
      for (const h of [16, 27, 38]) { const p = [], q = []; for (let i = 0; i <= 18; i++) { const a = PI + lerp(-0.95, 0.95, i / 18); p.push(on(a, h, -1.3)); q.push(nn(a, h)); } cord(P("main"), S, p, q, (t) => 3.0 * Math.pow(Math.sin(PI * Math.max(0.02, Math.min(0.98, t))), 0.4), 7, HARD); }
      for (const s of [-1, 1]) for (const [a, d, r] of [[1.36, 40, 8.5], [2.02, 44, 7], [0.98, 62, 6]]) { stud(P("metal"), S, on(s * a, d, -0.4), nn(s * a, d), r, r * 0.42, 14, PL); stud(P("metal"), S, on(s * a, d, r * 0.36), nn(s * a, d), r * 0.3, r * 0.25, 7, PL); }
      const e = H.at(0, 1, 0); plate(P("metal"), S, e, [0, 1, 0], [0, 0, 1], box2(26, 40, 4), 2.4, 1, PL);
    }
    // over each ear, a brass lip on the iron
    for (const s of [-1, 1]) { const p = [], q = [], k = Q(lod, 12, 5); for (let i = 0; i <= k; i++) { const a = s * lerp(1.10, 1.98, i / k), x = on(a, 0, 0.5); p.push(x); q.push(V.norm([x[0], -30, 0])); } strip(P("metal"), S, p, q, [s, 0.25, 0], 9, 3, PL); }
    // the guard behind the neck: a shelf, a little down, a rolled brass edge
    const c = Q(lod, 26, 12), K = Q(lod, 5, 3), M = []; for (let j = 0; j <= K; j++) M.push([]);
    for (let i = 0; i <= c; i++) { const u = i / c, a = lerp(1.93, TAU - 1.93, u), b = H.at(a, 0, -1.5), w = 58 * Math.pow(Math.max(0.0001, Math.sin(PI * u)), 0.52) + 2, x = Math.sin(a), z = Math.cos(a), l = Math.hypot(x, z * 1.25); for (let j = 0; j <= K; j++) { const t = j / K; M[j].push([b[0] + x / l * w * t, b[1] + 1 - 17 * Math.pow(t, 1.4) * w / 60, b[2] + z * 1.25 / l * w * t]); } }
    leaf(P, S, M, { th: 1.8, ends: true, fab: FAB.shell, round: 1, roles: { top: "main", under: "under", edge: "main" }, underSh: (i, j) => [0.45, 0.7][j] || 0.9 });
    const R = M[K], rn = R.map((p, i) => V.norm(V.sub(p, M[K - 1][i]))); cord(P("metal"), S, R.map((p, i) => V.add(p, V.mul(rn[i], -1.6))), rn, 2.0, far ? 4 : 6, PL);
    // the cheek guards: from their hinge to under the corner of the jaw, cut round the eye and the mouth
    const front = band([[0, 0.93], [0.16, 0.99], [0.30, 0.94], [0.42, 0.75], [0.52, 0.70], [0.68, 0.88], [0.80, 0.86], [0.92, 0.66], [1, 0.62], [PI, 0.62]]), aE = Math.atan2(S.ear.x, S.ear.front), back = band([[0, aE - 0.06], [0.3, aE - 0.05], [0.55, aE + 0.02], [0.75, aE + 0.02], [0.9, 1.10], [1, 0.84], [PI, 0.84]]);
    const hi = S.ear.top + 21, lo = S.mouth - 34, rs = Q(lod, 13, 7), cs = Q(lod, 7, 3);
    for (const s of [-1, 1]) {
      const W = []; for (let j = 0; j <= rs; j++) { const t = j / rs, y = lerp(hi, lo, t), f = front(t), b = back(t), r = []; for (let i = 0; i <= cs; i++) { const a = s * lerp(f, b, i / cs), q = S.drape([Math.sin(a) * 80, y, Math.cos(a) * 80], lerp(6.5, 5, t)); r.push([q[0], y, q[2]]); } W.push(r); }
      leaf(P, S, W, { th: 1.7, ends: true, both: true, round: 1, fab: FAB.shell, roles: { top: "main", under: "under", edge: "metal" }, underSh: () => 0.6, out: (i, j, p) => [p[0], 0, p[2] * 0.6] });
      if (far) continue;
      for (const [j, i, r] of [[3, 3.6, 6.5], [8, 3.4, 7.5], [11, 3.6, 5]]) { const g = Math.floor(i), p = V.lerp(W[j][g], W[j][g + 1], i - g), z = V.norm([p[0], 0, p[2] * 0.6]); stud(P("metal"), S, V.add(p, V.mul(z, 0.6)), z, r, r * 0.45, 12, PL); }
      const e = W[0], z = e.map((p) => V.norm([p[0], 0.2, p[2]])); strip(P("metal"), S, e.map((p, i) => V.add(p, V.mul(z[i], 1.6))), z, [0, 1, 0], 7, 3.4, PL);
      // the thong that ties the two together under the chin
      const T = [], tn = []; for (let k = 0; k <= 9; k++) { const u = k / 9, a = s * lerp(0.70, 0, u), y = lo + 6 - 13 * u, r = Math.max(S.all(a, y), S.all(a, y + 6) * 0.93) + 2; T.push([Math.sin(a) * r, y, Math.cos(a) * r]); tn.push([Math.sin(a), -0.4, Math.cos(a)]); } cord(P("trim"), S, T, tn, 2.2, 6, { fab: FAB.leather, sh: 2.2 });
    }
    if (v === "crest") {
      // its box, and the hair standing in it: locks, not a board
      const m = Q(lod, 58, 16), G = 1.30, B = [], bnn = [], C = [[], [], [], []];
      for (let i = 0; i <= m; i++) {
        const u = i / m * 2 - 1, g = u * G, a = g < 0 ? -PI / 2 : PI / 2, q = H.drop([Math.sin(g) * 130, 148 + Math.cos(g) * 130, 2], 9), d = V.norm([Math.sin(g), Math.cos(g), 0]), l = far ? 0 : lat(i, 3, 77), h = 74 * Math.pow(Math.max(0.03, 1 - Math.pow(Math.abs(u), 5)), 0.6) + l * 3.2 + (far ? 0 : (i & 1 ? 2.2 : -2.2));
        B.push(q); bnn.push(d); for (let j = 0; j < 4; j++) { const t = j / 3; C[j].push(V.add(q, V.add(V.mul(d, 2 + h * t), [0, 0, (far ? 0 : lat(i, 9, 77) * 2.4) * t * t - 5 * t * t]))); }
      }
      leaf(P, S, C, { th: (i, j) => 15 + 13 * (j / 3) + (far ? 0 : lat(i, 7, 77) * 1.5), ends: true, round: far ? 1 : 2, fab: FAB.felt, roles: { top: "accent", under: "accent", edge: "accent" }, out: () => [0, 0, 1], sh: (i, j) => (0.60 + 0.12 * j) * (far ? 1 : 0.92 + 0.30 * lat(i, 5, 77)), underSh: (i, j) => (0.60 + 0.12 * j) * (far ? 1 : 0.92 + 0.30 * lat(i, 5, 77)) });
      strip(P("metal"), S, B.map((p, i) => V.add(p, V.mul(bnn[i], -1.5))), bnn, [0, 0, 1], 19, 7, PL);
    }
    return { P, cover: { band: (a) => line(a) * UY, room: () => HA + 0.020 } };
  }
  let _clearMat = null;
  function clearMat() {
    if (_clearMat) return _clearMat;
    _clearMat = new THREE.MeshStandardMaterial({ color: 0xd8eaf4, roughness: 0.08, metalness: 0.12, transparent: true, opacity: 0.30, depthWrite: false, envMap: CBZ.ENV || null, envMapIntensity: 1.1 });
    _clearMat._shared = true;
    if (CBZ.pbrTwins) CBZ.pbrTwins.push(_clearMat);
    return _clearMat;
  }
  /* A full-face visor is tinted glass, not paint: dark smoke (moto) or a blue
     iridium mirror (race), glossy, and see-through so the rider's face reads
     behind it. Transparent, so the crowd instancer leaves it a real mesh. */
  const _visor = {};
  function visorMat(kind) {
    if (_visor[kind]) return _visor[kind];
    const m = kind === "iridium"
      ? new THREE.MeshStandardMaterial({ color: 0x243b6e, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.50, depthWrite: false, envMap: CBZ.ENV || null, envMapIntensity: 1.2 })
      : new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.06, metalness: 0.18, transparent: true, opacity: 0.44, depthWrite: false, envMap: CBZ.ENV || null, envMapIntensity: 1.1 });
    m._shared = true;
    if (CBZ.pbrTwins) CBZ.pbrTwins.push(m);
    return (_visor[kind] = m);
  }
  const SEE_THROUGH = { smoke: 1, accent2: 1, clear: 1 };
  /* A RIOT HELMET: a round lacquered shell down over the ears, a padded roll across the nape, and a sheet of clear plastic before
     the face from the brow to under the chin, on two wheels at the temples, a rubber along its top that lies on the shell */
  function buildRiot(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, n = Q(lod, 48, 28), A = turns(n), PL = { fab: FAB.plain };
    const line = band([[0, S.brow + 21], [0.80, S.brow + 15], [1.10, S.ear.top - 4], [1.34, S.ear.bot + 3], [1.75, S.ear.bot - 5], [2.3, S.ear.bot - 11], [PI, S.ear.bot - 14]]);
    const H = shellOf(S, { x: 106, zf: 127, zb: 131, top: S.top + 31, cz: -3, n: 2.15, rim: line, low: 230 }), rows = far ? [0, 0.12, 0.30, 0.52, 0.76, 1] : [0, 0.05, 0.12, 0.22, 0.34, 0.46, 0.60, 0.74, 0.88, 1], G = rows.map((t) => A.map((a) => H.at(a, t)));
    sheet(P("main"), S, G, OUTM, { fab: FAB.shell, wrap: true, pole: true });
    shellRim(P, S, lod, G[0], 9, { rubber: 1, role: "trim" }); if (!far) shellIn(P, S, G);
    // the roll across the nape
    const nk = Q(lod, 18, 9), roll = [], rn = []; for (let k = 0; k <= nk; k++) { const a = PI + lerp(-1.22, 1.22, k / nk), p = H.at(a, 0, -8); roll.push([p[0], p[1] - 5, p[2]]); rn.push([Math.sin(a), 0, Math.cos(a)]); }
    cord(P("trim"), S, roll.map((p, k) => V.add(p, V.mul(rn[k], -10))), rn, (t) => 6 + 5 * Math.sin(PI * t), Q(lod, 8, 5), { fab: FAB.leather, sh: 1.2 });
    // the shield
    const C = Q(lod, 24, 12), R = Q(lod, 7, 4), half = 1.36, M = [], yT = (u) => S.brow + 35 - 9 * u * u, yB = (u) => 6 + 30 * Math.pow(Math.abs(u), 5), sh = (u, y, o) => { const a = u * half, t = cl01((S.brow + 35 - y) / 145), c = Math.cos(a), s = Math.sin(a), q = H.at(a, Math.max(0, H.up(a, S.brow + 30 - line(a)))), rx = 114, rz = 132 + 26 * Math.sin(t * PI * 0.62), r = Math.max(1 / Math.sqrt(s * s / (rx * rx) + c * c / (rz * rz)), lerp(Math.hypot(q[0], q[2] + 3) + 6, 0, t * 3)) + (o || 0); return [s * r, y, c * r - 3]; };
    for (let j = 0; j <= R; j++) { const row = []; for (let i = 0; i <= C; i++) { const u = i / C * 2 - 1; row.push(sh(u, lerp(yT(u), yB(u), j / R))); } M.push(row); }
    leaf(P, S, M, { th: 2.6, ends: true, round: 1, fab: FAB.plain, roles: { top: "clear", under: "clear", edge: "clear" }, out: (i, j, p) => [p[0], 0, p[2]] });
    const top = M[0].map((p) => [p[0], p[1] - 3, p[2]]), tn = M[0].map((p) => V.norm([p[0], 0, p[2]])); strip(P("hard"), S, top.map((p, i) => V.add(p, V.mul(tn[i], 1.2))), tn, [0, 1, 0], 13, 3.4, PL);
    strip(P("trim"), S, top.map((p, i) => V.add(p, V.mul(tn[i], -9))), tn, [0, 1, 0], 9, 8, { fab: FAB.plain, sh: 1.1 });
    if (!far) { const low = M[R], ln = low.map((p) => V.norm([p[0], 0, p[2]])); strip(P("trim"), S, low.map((p, i) => V.add(p, V.mul(ln[i], -2))), ln, [0, 1, 0], 4, 4, PL); }
    for (const s of [-1, 1]) {
      const p = sh(s * 0.985, S.brow + 6, -5), z = V.norm([s, 0, 0.18]); stud(P("hard"), S, p, z, 19, 10, Q(lod, 14, 7), PL); if (far) continue;
      stud(P("metal"), S, V.add(p, V.mul(z, 9)), z, 6, 3, 8, PL); const e = []; for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; e.push(V.add(p, [z[0] * 4, Math.sin(a) * 17.5, Math.cos(a) * 17.5])); } for (const q of e) stud(P("hard"), S, q, z, 2.6, 3.4, 4, PL);
    }
    chinstrap(P, S, H, lod, { fa: 1.30, single: true });
    return { P, cover: { band: (a) => line(a) * UY, room: () => HA + 0.02 } };
  }
  /* A JOCKEY'S: a skull cap under its silk (the owner's colours, gathered at the edge, a ball of wool on top), a soft short peak,
     the strap under his chin, and the goggles over his eyes on their elastic. */
  function buildJockey(lod, form) {
    const S = skullOf(form), P = parts(), far = !!lod, n = Q(lod, 48, 24), A = turns(n), B = seat(S, 24, 16, -4), H = shellOf(S, { x: 92, zf: 117, zb: 114, top: S.top + 27, cz: -3, n: 2.2, rim: B });
    const rows = far ? [0, 0.2, 0.46, 0.74, 1] : [0, 0.05, 0.12, 0.24, 0.38, 0.54, 0.70, 0.86, 1], G = rows.map((t) => A.map((a) => { const p = H.at(a, t), k = far ? 0 : 1.2 * Math.sin(a * 24 + 2 * noise3(p[0] / 20, 0, p[2] / 20)) * bell((t - 0.06) / 0.10) + 1.5 * noise3(p[0] / 26, p[1] / 20, p[2] / 26) * Math.sin(PI * t); return H.at(a, t, k); }));
    sheet(P("main"), S, G, OUTM, { fab: FAB.satin, wrap: true, pole: true, sm: far ? null : (i, j, p, q) => [q.m - 9, q.l, 2.4, -40], sh: (i, j, p) => (far ? 1 : ([0.8, 0.94][j] || 1) * (0.97 + 0.05 * noise3(p[0] / 22, p[1] / 22, p[2] / 22))) });
    shellRim(P, S, lod, G[0], 8); if (!far) shellIn(P, S, G);
    visor(P, S, { at: (a) => { const p = H.at(a, 0, -1.5); return [p[0], p[1] + 2, p[2]]; }, a0: 0.92, len: 50, slope: 0.46, slope1: 1.0, belly: 3, th: 3, cols: Q(lod, 18, 9), rows: Q(lod, 5, 3), round: Q(lod, 3, 2), fab: FAB.satin, roles: { top: "main", under: "under", edge: "main" }, sh: (i, j) => [0.8, 0.94][j] || 1, underSh: (i, j) => [0.6, 0.8][j] || 0.95 });
    const top = H.at(0, 1), O = [top[0], top[1] + 11, top[2]], bs = Q(lod, 12, 7), W = []; for (let j = 0; j <= Q(lod, 8, 5); j++) W.push(turns(bs).map((a, i) => { const e = -PI / 2 + j / Q(lod, 8, 5) * PI, k = 15 * (1 + (far ? 0.04 : 0.12) * lat(i % bs, j, 6)); return [O[0] + Math.sin(a) * Math.cos(e) * k, O[1] + Math.sin(e) * k * 0.9, O[2] + Math.cos(a) * Math.cos(e) * k]; }));
    sheet(P("accent"), S, W, (i, j, p) => V.sub(p, O), { fab: FAB.wool, wrap: true, pole: true, sh: (i, j) => 0.80 + 0.22 * sm01(j / 5) + 0.10 * lat(i % bs, j, 3) });
    // the goggles: a smoked sheet in a soft frame, foam from it to his face
    const yG = S.eye + 5, aG = 0.93, on = (u, w, off) => { const a = u * aG, nose = 13 * bell(u / 0.20), y = yG + (w > 0 ? w * 25 : w * (25 - nose)) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 0.35), r = Math.max(60, S.rho(a, y)); return S.over([Math.sin(a) * r, y, Math.cos(a) * r], off); };
    const c = Q(lod, 24, 12), M = []; for (let j = 0; j <= 4; j++) { const row = []; for (let i = 0; i <= c; i++) row.push(on((i / c * 2 - 1) * 0.985, 1 - j / 2, 15)); M.push(row); }
    sheet(P("smoke"), S, M, (i, j, p) => [p[0], 0, p[2]], PL_);
    const m = Q(lod, 48, 24), ring = (off, k) => { const r = []; for (let i = 0; i <= m; i++) { const f = i / m * TAU, cu = Math.cos(f), su = Math.sin(f), u = Math.sign(cu) * Math.pow(Math.abs(cu), 0.55), w = Math.sign(su) * Math.pow(Math.abs(su), 0.40); r.push(on(u * k, w * k, off)); } return r; };
    sheet(P("hard"), S, [ring(0.6, 1.06), ring(9, 1.06), ring(15.5, 1.05), ring(17.5, 1.0), ring(15.5, 0.93), ring(12, 0.93)], (i, j, p) => (j < 3 ? V.sub(p, [0, yG, 60]) : [p[0], 0, p[2]]), { fab: FAB.plain, wrap: true, sh: (i, j) => [0.55, 0.7, 1, 1.15, 0.9, 0.5][j] });
    // its elastic, up over the cap's edge and round the back of it: over whatever is in its width, and straight past what is hollow
    const K = Q(lod, 40, 18), E = []; for (let i = 0; i <= K; i++) {
      const t = i / K, a = lerp(aG + 0.02, TAU - aG - 0.02, t), y = yG + 34 * Math.sin(PI * Math.min(1, Math.min(t, 1 - t) * 2.6)) * (0.55 + 0.45 * Math.sin(PI * t)), q = S.over(S.skin(a, y), 10 * bell(Math.min(t, 1 - t) / 0.05) + 1.5); let r = Math.hypot(q[0], q[2]);
      for (const d of [-11, -4, 4, 11]) if (y + d > B(a) - 3) { const w = H.at(a, H.up(a, Math.max(0, y + d - B(a))), 1); r = Math.max(r, Math.hypot(w[0], w[2])); }
      E.push([a, y, r]);
    }
    const pts = E.map(([a, y, r], i) => { for (let p = Math.max(0, i - 8); p < i; p++) for (let q = i + 1; q <= Math.min(K, i + 8); q++) { const f = Math.sin(E[q][0] - E[p][0]); if (f > 0.02) r = Math.max(r, E[p][2] * E[q][2] * f / (E[p][2] * Math.sin(a - E[p][0]) + E[q][2] * Math.sin(E[q][0] - a))); } return [Math.sin(a) * r, y, Math.cos(a) * r]; });
    strip(P("trim"), S, pts, E.map(([a]) => V.norm([Math.sin(a), 0.15, Math.cos(a)])), [0, 1, 0], 20, 1.8, { fab: FAB.web, sh: 1.3 });
    chinstrap(P, S, H, lod, { fa: 1.20, single: true, w: 14 });
    return { P, cover: { band: (a) => B(a) * UY, room: () => HA + 0.02 } };
  }
  /* A FULL-FACE HELMET: moto a rider's, race a driver's. One lacquered shell, its chin bar before the mouth, a wide port with its
     rubber, a tinted visor on two wheels, vents, the padding of the neck; a driver's has a smaller port, a strip across the top of
     the visor, a lip behind and the two posts of his neck brace */
  function buildFullface(lod, form, kind) {
    const S = skullOf(form), P = parts(), far = !!lod, race = kind === "race", PL = { fab: FAB.plain }, SH = { fab: FAB.shell }, cy = 121, cz = 5, O = [0, cy, cz], e = 2.3;
    const Rx = race ? 119 : 121, up = S.top + 36 - cy, dn = 168, zf = 141, zb = race ? 150 : 144;
    const rOf = (d) => { const k = Math.pow(Math.abs(d[0]) / Rx, e) + Math.pow(Math.abs(d[1]) / (d[1] > 0 ? up : dn), e) + Math.pow(Math.abs(d[2]) / (d[2] > 0 ? zf : zb), e); let r = Math.pow(k, -1 / e); const f = Math.max(0, d[2]), b = Math.max(0, -d[2]); r += 21 * Math.pow(f, 5) * bell((d[1] + 0.46) / 0.24) - 9 * Math.pow(f, 3) * bell((d[1] - 0.10) / 0.30) + (race ? 13 : 6) * Math.pow(b, 3) * bell((d[1] - 0.22) / 0.22); return r; };
    const d = [0, 0, 0], at = (a, y, off) => { let lo = -1.35, hi = 1.5707; const s = Math.sin(a), c = Math.cos(a); let r = 0; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2, ce = Math.cos(m); d[0] = s * ce; d[1] = Math.sin(m); d[2] = c * ce; r = rOf(d); if (cy + d[1] * r < y) lo = m; else hi = m; } r += off || 0; return [d[0] * r, cy + d[1] * r, cz + d[2] * r]; };
    const along = (d, off) => { const q = V.norm(d), r = rOf(q) + (off || 0); return [q[0] * r, cy + q[1] * r, cz + q[2] * r]; };
    const rim = band([[0, 12], [0.6, 14], [1.2, 27], [1.8, 40], [PI, 47]]), aw = race ? 1.12 : 1.18, yM = S.eye + 8, h1 = S.brow + (race ? 17 : 23) - yM, h0 = yM - S.eye + (race ? 25 : 31), bow = (a) => Math.max(0.40, Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(a) / aw), 5)), 0.2)), y0 = (a) => yM - h0 * bow(a), y1 = (a) => yM + h1 * bow(a);
    // columns: across the port, and round behind; rows: up to the port, past it, over the crown
    const np = Q(lod, 26, 12), nb = Q(lod, 28, 14), A = []; for (let i = 0; i <= np; i++) { const u = i / np * 2 - 1; A.push(aw * Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.25))); } for (let i = 1; i <= nb; i++) A.push(aw + i / nb * (TAU - 2 * aw));
    const nl = Q(lod, 6, 3), nm = Q(lod, 4, 2), nu = Q(lod, 9, 4), G = [];
    for (let j = 0; j <= nl; j++) G.push(A.map((a) => at(a, lerp(rim(a), y0(wrapA(a)), j / nl))));
    for (let j = 1; j <= nm; j++) G.push(A.map((a) => at(a, lerp(y0(wrapA(a)), y1(wrapA(a)), j / nm))));
    for (let j = 1; j <= nu; j++) G.push(A.map((a) => { const p = at(a, y1(wrapA(a))), f = Math.atan2(p[1] - cy, Math.hypot(p[0], p[2] - cz)), g = lerp(f, PI / 2, Math.pow(j / nu, 0.9)); return along([Math.sin(a) * Math.cos(g), Math.sin(g), Math.cos(a) * Math.cos(g)]); }));
    sheet(P("main"), S, G, (i, j, p) => V.sub(p, O), { fab: FAB.shell, wrap: true, pole: true, skip: (i, j) => i < np && j >= nl && j < nl + nm });
    if (!far) shellIn(P, S, G, [0, 3, 6, 8, 10, 12, 15, 19], [0, 3, 6, 10, 13, 16, 20, 23, 26, 30, 34, 38, 42, 46, 50, 54], (i, j) => i < 8 && (j === 2 || j === 3));
    // the port's rubber, and how thick the shell is
    const edge = []; for (let i = 0; i <= np; i++) edge.push(G[nl][i]); for (let j = nl + 1; j <= nl + nm; j++) edge.push(G[j][np]); for (let i = np - 1; i >= 0; i--) edge.push(G[nl + nm][i]); for (let j = nl + nm - 1; j >= nl; j--) edge.push(G[j][0]);
    const into = (p, d) => { const q = V.norm([p[0] * 0.55, p[1] - yM - 4, p[2] - 20]), l = V.norm([p[0], 0, p[2]]); return [p[0] - l[0] * d - (d > 6 ? q[0] * 5 : 0), p[1] - (d > 6 ? q[1] * 7 : 0), p[2] - l[2] * d]; };
    sheet(P("trim"), S, [[0, 1.6], [1, 2.4], [4, 1.2], [14, 0], [34, 0]].map(([d, o]) => edge.map((p) => { const q = into(p, d), l = V.norm([p[0], 0, p[2]]); return [q[0] + l[0] * o, q[1], q[2] + l[2] * o]; })), (i, j, p) => (j < 2 ? V.sub(p, O) : V.sub([0, yM, p[2]], p)), { fab: FAB.plain, sh: (i, j) => [1.2, 1.2, 0.8, 0.45, 0.2][j] });
    // the lining at the neck
    const nk = (a, y, o) => { const r = Math.max(S.rho(a, Math.max(30, y)), 58) + o; return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    sheet(P("trim"), S, [G[0], G[0].map((p, i) => { const l = Math.hypot(p[0], p[2]); return [p[0] * (1 - 5 / l), p[1] - 4, p[2] * (1 - 5 / l)]; }), G[0].map((p, i) => { const l = Math.hypot(p[0], p[2]); return [p[0] * (1 - 19 / l), p[1] - 6, p[2] * (1 - 19 / l)]; }), G[0].map((p, i) => { const q = nk(A[i], p[1] + 20, 8), l = Math.hypot(p[0], p[2]), m = Math.hypot(q[0], q[2]); return m > l - 24 ? [p[0] * (1 - 26 / l), p[1] + 6, p[2] * (1 - 26 / l)] : q; })], (i, j, p) => (j > 1 ? [-p[0], -60, -p[2]] : [0, -1, 0]), { fab: FAB.cotton, wrap: true, sh: (i, j) => [1.1, 1.25, 0.9, 0.3][j] });
    // the visor
    const va = aw + 0.13, cv = Q(lod, 30, 14), rv = Q(lod, 5, 3), M = []; for (let j = 0; j <= rv; j++) { const row = []; for (let i = 0; i <= cv; i++) { const u = i / cv * 2 - 1, a = u * va, b = Math.max(0.24, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 0.2)); row.push(at(a, yM + lerp(-(h0 + 8) * b, (h1 + 8) * b, j / rv), 3.4)); } M.push(row); }
    const tint = race ? "accent2" : "smoke"; sheet(P(tint), S, M, (i, j, p) => V.sub(p, O), PL);
    const vl = [], vn = []; for (let i = 0; i <= cv; i++) vl.push(M[0][i]); for (let j = 1; j <= rv; j++) vl.push(M[j][cv]); for (let i = cv - 1; i >= 0; i--) vl.push(M[rv][i]); for (let j = rv - 1; j >= 0; j--) vl.push(M[j][0]); for (const p of vl) vn.push(V.norm(V.sub(p, O)));
    cord(P("hard"), S, vl.map((p, i) => V.add(p, V.mul(vn[i], -2.2))), vn, 1.5, 4, { fab: FAB.plain, sh: 0.8 }, true);
    if (race) { const T = [0, 1].map((k) => { const r = []; for (let i = 1; i < cv; i++) { const u = i / cv * 2 - 1, b = Math.max(0.24, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 0.2)); r.push(at(u * va, yM + (h1 + 7) * b - k * 13 * b, 4.2)); } return r; }); sheet(P("accent"), S, T, (i, j, p) => V.sub(p, O), PL); }
    for (const s of [-1, 1]) { const a = s * (va - 0.02), p = at(a, yM + 3, 1.5), z = V.norm(V.sub(p, [0, p[1], cz])); stud(P("hard"), S, p, z, race ? 14 : 18, 5.5, Q(lod, 14, 7), PL); if (!far) stud(P("metal"), S, V.add(p, V.mul(z, 5.0)), z, 5, 1.6, 8, PL); }
    if (!far) {
      const drop = (p, o) => along(V.sub(p, O), o), chin = at(0, 47), cz_ = V.norm(V.sub(chin, [0, 62, 30]));
      // vents: the mouth's, the brow's, the ones behind
      plate(P("hard"), S, chin, cz_, [0, 1, 0], both([[0, -9], [24, -9], [33, -3], [31, 8], [18, 11], [0, 11]]), 1.2, 0.4, { fab: FAB.plain, on: drop, bend: 1, sh: 0.45 }); for (const y of [-4.2, 1.4, 7]) { const b = []; const bn = []; for (let k = 0; k <= 8; k++) { const q = drop([lerp(-25, 25, k / 8), chin[1] + y, chin[2]], 1.4); b.push(q); bn.push(V.norm(V.sub(q, O))); } strip(P("hard"), S, b, bn, [0, 1, 0], 2.2, 2.2, { fab: FAB.plain, sh: 1.25 }); }
      const dome = (x, y, z, sx, sy, sz) => { const p = drop([x, y, z], -1.5), q = V.norm(V.sub(p, O)), t = V.norm(V.sub([0, 0, -1], V.mul(q, -q[2]))), m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...V.cross(q, t)), new THREE.Vector3(...q), new THREE.Vector3(...t)); m.scale(new THREE.Vector3(sx, sy, sz)).setPosition(p[0], p[1], p[2]); solid(P("hard"), S, new THREE.SphereGeometry(1, 12, 8, 0, TAU, 0, PI / 2), m, { sh: 1.1 }); };
      for (const s of [-1, 1]) { dome(s * 32, 255, 78, 13, 7, 27); dome(s * 40, 225, -125, 12, 6, 22); }
      // its lip behind
      const L = [], lw = race ? 0.74 : 0.62; for (let j = 0; j <= 3; j++) { const row = []; for (let i = 0; i <= 14; i++) { const u = i / 14 * 2 - 1, a = PI + u * lw, p = at(a, 214, 0), q = V.norm([p[0], 0, p[2] - cz]), w = (race ? 19 : 12) * Math.pow(Math.max(0, 1 - u * u * u * u), 0.6) * j / 3; row.push([p[0] + q[0] * (w - 2), p[1] + 0.22 * w, p[2] + q[2] * (w - 2)]); } L.push(row); }
      leaf(P, S, L, { th: (i, j) => lerp(race ? 17 : 11, 3, j / 3), fab: FAB.shell, round: 2, roles: race ? { top: "accent", under: "accent", edge: "accent" } : { top: "main", under: "main", edge: "main" } });
      // the paint: two bands over the crown, a wing along each side; their edges go down into the shell, whose flats lie a little under its curve
      const lay = (f, K, role) => { const R = [[], [], [], []]; for (let k = 0; k <= K; k++) { const [a, b] = f(k / K); [a(-1.5), a(0.9), b(0.9), b(-1.5)].forEach((q, c) => R[c].push(q)); } sheet(P(role), S, R, (i, j, p) => V.sub(p, O), SH); };
      for (const s of [-1, 1]) {
        lay((t) => { const g = lerp(0.60, PI + 0.32, t), w = lerp(8, 17, Math.sin(PI * t)), x = lerp(9, 13, Math.sin(PI * t)), p = (xx) => (o) => along([xx / 140, Math.sin(g), Math.cos(g)], o); return [p(s * x), p(s * (x + w))]; }, 24, "accent");
        lay((t) => { const a = s * lerp(0.42, 2.72, t), y = lerp(34, 128, Math.pow(t, 1.35)) , w = 27 * Math.pow(Math.sin(PI * Math.min(1, t * 0.86 + 0.10)), 1.2); return [(o) => at(a, y - w * 0.35, o), (o) => at(a, y + w * 0.65 + 1, o)]; }, 22, "accent");
        if (race) { const p = at(s * 1.95, 72, -0.5), z = V.norm(V.sub(p, [0, 72, 0])); stud(P("hard"), S, p, z, 8, 2.5, 10, PL); stud(P("metal"), S, V.add(p, V.mul(z, 2)), z, 3.6, 4.5, 8, PL); }
      }
    }
    return { P, cover: { hideBeard: true, band: (a) => rim(a) * UY, room: () => HA_HAIR + 0.004 } };
  }

  const BUILDERS = {
    ballcap: (l, f, v) => buildBallcap(l, f, v),
    peaked: (l, f, v) => buildPeaked(l, f, v || "police"),
    milcap: (l, f) => buildMilcap(l, f),
    fedora: (l, f, v) => buildBrimmed(l, f, "fedora", v),
    trilby: (l, f, v) => buildBrimmed(l, f, "trilby", v),
    cowboy: (l, f, v) => buildBrimmed(l, f, "cowboy", v),
    bucket: (l, f, v) => buildBrimmed(l, f, "bucket", v),
    sun: (l, f, v) => buildBrimmed(l, f, "sun", v),
    tophat: (l, f, v) => buildBrimmed(l, f, "tophat", v),
    plume: (l, f, v) => buildPlume(l, f, v),
    toque: (l, f) => buildToque(l, f),
    firehat: (l, f, v) => buildBrimmed(l, f, "firehat", v),
    campaign: (l, f, v) => buildBrimmed(l, f, "campaign", v),
    straw: (l, f, v) => buildBrimmed(l, f, "straw", v),
    hardhat: (l, f, v) => buildHardhat(l, f, v),
    beanie: (l, f, v) => buildBeanie(l, f, v),
    trapper: (l, f, v) => buildTrapper(l, f, v),
    flatcap: (l, f) => buildFlatcap(l, f),
    kerchief: (l, f) => buildKerchief(l, f),
    beret: (l, f, v) => buildBeret(l, f, v),
    crown: (l, f) => buildCrown(l, f),
    durag: (l, f) => buildDurag(l, f),
    bandana: (l, f, v) => buildBandana(l, f, v),
    headband: (l, f) => buildHeadband(l, f),
    turban: (l, f) => buildTurban(l, f),
    shemagh: (l, f, v) => buildShemagh(l, f, v),
    hijab: (l, f) => buildHijab(l, f),
    hood: (l, f, v) => buildHood(l, f, v),
    balaclava: (l, f) => buildBalaclava(l, f),
    ballistic: (l, f, v) => buildBallistic(l, f, v),
    pasgt: (l, f) => buildPasgt(l, f),
    b6b47: (l, f) => build6b47(l, f),
    galea: (l, f, v) => buildGalea(l, f, v),
    riot: (l, f) => buildRiot(l, f),
    moto: (l, f) => buildFullface(l, f, "moto"),
    race: (l, f) => buildFullface(l, f, "race"),
    jockey: (l, f) => buildJockey(l, f),
  };
  // legacy / role aliases
  const ALIAS = { cap: "ballcap", snapback: "ballcap", patrol: "peaked", police: "peaked", visor: "peaked", captain: "peaked",
    helmet: "ballistic", mich: "ballistic", swat: "ballistic", kpot: "pasgt", ratnik: "b6b47", "6b47": "b6b47", ach: "ballistic", ech: "ballistic", rag: "headband", sunhat: "sun", smokey: "campaign",
    stetson: "cowboy", scarf: "hijab", headscarf: "hijab", keffiyeh: "shemagh", fullface: "moto", motorcycle: "moto" };
  const VARIANT_OF = { captain: "captain", snapback: "snap" };
  function canon(kind) { return BUILDERS[kind] ? kind : (ALIAS[kind] || null); }

  // every geometry, cached: kind|form|variant|lod -> { geos: {role: geo}, cover }
  const CACHE = Object.create(null);
  // the kinds whose chinstrap runs under the jaw: built per beard, so the cup sits on it
  const STRAPPED = { ballistic: 1, pasgt: 1, b6b47: 1, riot: 1, jockey: 1 };
  /* WHAT LIES ON A FACE and not on a scalp: these parts are cut on the form's mean head, and carried onto the face of whoever
     wears them (onFace). "*": the whole of it */
  const FACED = { balaclava: "*", hijab: "*", kerchief: "*", "bandana:mask": ["accent"], "hood:mask": ["accent"], "shemagh:veil": "*" };
  const facedOf = (k, variant) => FACED[k + ":" + variant] || FACED[k] || (STRAPPED[k] ? ["strap"] : null);
  // beard: the style the wearer has on his chin, or nothing (a rig's faceRest.beard)
  function toEnd(it) { let r; do r = it.next(); while (!r.done); return r.value; }
  function geometry(kind, form, variant, lod, beard) {
    const k = canon(kind); if (!k) return null;
    const c = CACHE[keyOf(k, form, variant, lod, beard)]; if (c) return c;
    if (CBZ.cutFirst) CBZ.cutFirst(() => geometry(k, form, variant, lod, beard), () => geometrySteps(k, form, variant, lod, beard));      // (whoever dresses him in pieces has it cut first)
    return toEnd(geometrySteps(k, form, variant, lod, beard));
  }
  // (the same with pauses, for whoever makes them beforehand: the head's map, the hat, its fitting)
  function keyOf(k, form, variant, lod, beard) { return k + "|" + formOf(form) + "|" + (variant || "") + "|" + (lod ? 1 : 0) + (STRAPPED[k] && beard ? "|" + beard : ""); }
  const only = (P, f) => { const map = {}; for (const r in P.map) if (f(r)) map[r] = P.map[r]; return { map: map, still: P.still, bare: P.bare, tight: P.tight }; };
  function* geometrySteps(kind, form, variant, lod, beard) {
    const k = canon(kind);
    if (!k) return null;
    const f = formOf(form), key = keyOf(k, f, variant, lod, beard);
    let c = CACHE[key];
    if (c) return c;
    /* UNDER A BEARD ONLY THE STRAP LIES ELSEWHERE. The shell, its rails and its rim came out the same to
       the last bit, cut again for every cut of beard: he has the bare chin's helmet, and a strap of his own. */
    if (STRAPPED[k] && beard) {
      const bare = yield* geometrySteps(k, f, variant, lod); if (!bare) return null;
      if (!bare.strap) return (CACHE[key] = bare);
      const M = yield* bodyMapSteps(f, beard); coarseOf(M);
      yield;
      const Q1 = parts(), st = Q1("strap"); for (const q in bare.strap) st[q] = bare.strap[q].slice();
      clearHead(Q1, M, CLEAR_M);
      yield;
      yield* exactSteps(Q1, M, CLEAR_M * 0.5);
      if (CACHE[key]) return CACHE[key];
      const geos = {}; for (const role of ROLE_ORDER) if (role === "strap") geos.strap = toGeometry(st); else if (bare.geos[role]) geos[role] = bare.geos[role];
      return (CACHE[key] = { kind: k, form: f, faced: bare.faced, geos: geos, cover: bare.cover, base: bare });
    }
    const faced = facedOf(k, variant || ""), wide = faced === "*" ? null : yield* bodyMapSteps("+" + f), own = faced ? yield* bodyMapSteps(f) : null;
    yield;
    let out = BUILDERS[k](lod ? 1 : 0, f, variant || "");
    if (typeof out.next === "function") out = yield* out;          // (the big ones pause inside)
    yield;
    // (its lines were drawn round a head in millimetres; hair asks in head units, where the same side of the head is another angle)
    const C = out.cover, as = PROP[f] || PROP0, at = (line) => line && ((a, y) => line(Math.atan2(Math.sin(a) * as[0], Math.cos(a) * as[1]), y));
    C.band = at(C.band); C.room = at(C.room); if (C.slice) C.slice = C.slice.map(at);
    const cut = STRAPPED[k] && out.P.map.strap, strap = cut && cut.p.length ? Object.fromEntries(Object.entries(cut).map((e) => [e[0], e[1].slice()])) : null;      // (as it was cut, for whoever has a beard)
    // off the real head, each part off the one it was cut on
    for (const [M, P] of [[wide, wide && only(out.P, (r) => !faced || !faced.includes(r))], [own, own && only(out.P, (r) => faced === "*" || faced.includes(r))]]) {
      if (!M) continue;
      const m = (M === own && !out.cover.over) || out.cover.slice ? CLEAR_M : HAIR_ROOM;
      clearHead(P, M, m); yield;
      yield* exactSteps(P, M, m * 0.5);
      if (P.bare) clearNeck(P.map, FC.FORM[f], null, FC.D.unit[f], P.bare, NECK_M);
      if (P.tight) P.tight();
    }
    if (CACHE[key]) return CACHE[key];                 // (somebody could not wait for it)
    const geos = {};
    // a stable role order so a hat's meshes always come out the same way round
    const P = out.P;
    for (const role of ROLE_ORDER) {
      const part = P(role);
      if (part.p.length) geos[role] = toGeometry(part);
    }
    // (the lists it was cut in are all in the shapes now; the hat's own lines, kept in `cover`, would hold them for good)
    for (const role in P.map) delete P.map[role];
    c = CACHE[key] = { kind: k, form: f, faced: faced, geos: geos, cover: out.cover, strap: strap, bare: faced === "*" ? out.P.bare : null };
    // the hair under it is pulled in under THIS geometry (lazily: a prop hat never needs it)
    // (tails: whether hanging tails show, i.e. over short hair; see fitHair)
    if (!lod) out.cover.sky = (steps) => steps ? skySteps(c) : skyRound(c);      // (steps: made ready, with pauses)
    out.cover.shell = function (tails) {
      tails = !!(tails && geos.tail);
      // (124 KB a hat, asked when somebody is given one: kept as an array of corners is, which lies packed while nobody asks, core/heldpack.js)
      const k = tails ? "shellT" : "shell"; return (c[k] || (c[k] = new THREE.BufferAttribute(shellMap(geos, tails), 1))).array;
    };
    return c;
  }
  // how far every hat surface stays off the head (1 mm at HUMAN_SCALE)
  const CLEAR_M = 0.0015;
  // and what is pulled on over hair, for the hair: pressed flat it is as thick as a coin
  const HAIR_ROOM = 0.0050;
  // cloth on a neck, which moves more
  const NECK_M = 0.0056;
  const ROLE_ORDER = ["main", "under", "inside", "lip", "stain", "accent", "accent2", "trim", "hard", "strap", "metal", "lamp", "peak", "smoke", "clear", "tail"];

  /* ---- WHAT HATS ARE MADE OF -------------------------------------------
     Cloth, felt, knit, straw, leather and matt shells wear the clothes' own
     material (Lambert with the people's look, world/materials.js), so a cap is
     lit as the shirt under it is. What tells them apart is one picture, FABRICS,
     a weave in each of its four channels, bound as the look's `specularMap` (a
     Lambert reads that slot for a mirror it does not have): the shader below is
     there where a look material has one. Each corner says how much of each weave
     it is (hatFab), and where it stands to a seam in hundredths of a millimetre
     (hatSm: from the seam, along it, to the first row of stitches, rows apart;
     below nought: one row, and the groove two cloths make). So a stitch is as
     sharp as the lens is near, and gone where it is thinner than a dot.
     What is smooth and shines by itself (patent leather, badges, lacquer, glass)
     is a Standard material with the sky in it. */
  const HAT_ON = "defined( CBZ_LOOK ) && defined( USE_SPECULARMAP )";
  /* A CLOTH WITH A PATTERN PRINTED ON IT has that as its `alphaMap` (an opaque material has no other use for one): white on a
     dark cloth, black on a pale one, so how light a corner of it is is kept apart from its colour, where felt has its share.
     ink: how much of the cloth is ink, which is all that is left of it far off */
  const PRINTS = { bandana: ["paisley", 0.24], headband: ["paisley", 0.24], shemagh: ["net", 0.30] };
  (function installFabric() {
    const SC = THREE.ShaderChunk;
    if (!SC || typeof SC.specularmap_fragment !== "string" || SC.specularmap_fragment.indexOf("vHatFab") >= 0) return;
    SC.color_pars_vertex += "\n#if " + HAT_ON + "\n\tattribute vec4 hatFab;\n\tattribute vec4 hatSm;\n\tvarying vec4 vHatFab;\n\tvarying vec4 vHatSm;\n#endif\n";
    // (an array that is not there reads 0, 0, 0, 1: no weave and no seam)
    SC.color_vertex += "\n#if " + HAT_ON + "\n\tvHatFab = vec4( hatFab.xyz, 1.0 - hatFab.w );\n\tvHatSm = hatSm * 0.01;\n#endif\n";
    SC.color_pars_fragment += "\n#if " + HAT_ON + "\n\tvarying vec4 vHatFab;\n\tvarying vec4 vHatSm;\n\tfloat cbzHatH = 0.0;\n#endif\n";
    // (a step softer than the lens asks for, and no relief where a stitch is a few dots wide or the cloth turns away: a knit is a
    // fine even pattern, and dances)
    const TEXEL = "vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );";
    SC.specularmap_fragment = SC.specularmap_fragment.replace(TEXEL, "#if " + HAT_ON + "\n\tvec4 texelSpecular = texture2D( specularMap, vSpecularMapUv, 0.8 );\n\t#else\n\t" + TEXEL + "\n\t#endif");
    SC.specularmap_fragment += "\n#if " + HAT_ON + "\n\t{\n" +
      "\t\tvec4 t = ( texelSpecular - 0.5 ) * vHatFab;\n\t\tvec3 c = diffuseColor.rgb;\n" +
      "\t\t#ifdef USE_ALPHAMAP\n\t\tc = mix( c, dot( c, vec3( 0.30, 0.59, 0.11 ) ) > 0.20 ? vec3( 0.014 ) : vec3( 0.60, 0.58, 0.54 ), diffuseColor.a * step( 0.25, vHatFab.x ) );\n\t\tdiffuseColor.a = 1.0;\n\t\tfloat sh = vHatFab.y * 1.25;\n\t\tc *= sh * sh * ( 0.35 + 0.65 * sh );\n\t\tt.y = 0.0;\n\t\t#endif\n" +
      // a cloth that has been worn: a little paler here, a little dirtier there
      "\t\tfloat n = cbzNoise( vBodyP * 26.0 + 5.0 ) + 0.5 * cbzNoise( vBodyP * 71.0 ) - 0.75;\n" +
      "\t\tc *= 1.0 + dot( t, vec4( 0.60, 0.42, 0.95, 0.85 ) ) + 0.16 * n;\n" +
      "\t\tvec2 dots = fwidth( vSpecularMapUv );\n" +
      "\t\tcbzHatH = dot( t * ( 1.0 - smoothstep( 0.10, 0.27, max( dots.x, dots.y ) * vec4( 16.0, 24.0, 4.0, 5.0 ) ) ), vec4( 0.00022, 0.00016, 0.0014, 0.0013 ) );\n" +
      "\t\tfloat d = abs( vHatSm.x ), w = fwidth( vHatSm.x ) + 0.02, u = fwidth( vHatSm.y ), on = step( 0.05, vHatSm.z ), p = max( 0.5, abs( vHatSm.w ) ), one = step( vHatSm.w, -0.05 );\n" +
      "\t\tfloat k = d - vHatSm.z, r = mix( k < - 0.5 * p ? p : abs( mod( k + 0.5 * p, p ) - 0.5 * p ), abs( k ), one );\n" +
      "\t\tfloat g = ( 1.0 - smoothstep( 0.2, 0.9 + w, d ) ) * min( 1.0, 1.2 / w ) * on * one;\n" +
      "\t\tfloat l = ( 1.0 - smoothstep( 0.28, 0.50 + w, r ) ) * min( 1.0, 0.9 / w ) * on, q = ( 1.0 - smoothstep( 0.4, 1.7 + w, r ) ) * min( 1.0, 1.6 / w ) * on;\n" +
      "\t\tl *= mix( smoothstep( -0.45, 0.0, sin( vHatSm.y * 2.1 ) ), 0.70, smoothstep( 0.5, 1.5, u ) );\n" +
      "\t\tc *= 1.0 - 0.34 * g - 0.18 * q;\n\t\tc = mix( c, c * 1.30 + 0.012, l );\n" +
      "\t\tcbzHatH += 0.00034 * l - 0.00040 * q - 0.0009 * g;\n\t\t#ifdef DOUBLE_SIDED\n\t\tc *= gl_FrontFacing ? 1.0 : 0.42;\n\t\t#endif\n\t\tdiffuseColor.rgb = c;\n\t}\n#endif\n";
    SC.normal_fragment_maps += "\n#if " + HAT_ON + " && ! defined( FLAT_SHADED )\n\t{\n" +
      "\t\tvec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition ), r1 = cross( sy, normal ), r2 = cross( normal, sx );\n\t\tfloat det = dot( sx, r1 );\n" +
      "\t\tvec3 g = ( dFdx( cbzHatH ) * r1 + dFdy( cbzHatH ) * r2 ) * ( sign( det ) / max( abs( det ), 1.0e-9 ) );\n" +
      "\t\tg *= smoothstep( 0.04, 0.40, abs( dot( normal, normalize( vViewPosition ) ) ) );\n" +
      "\t\tnormal = normalize( normal - g * min( 1.0, 0.9 / max( length( g ), 1.0e-4 ) ) );\n\t}\n#endif\n";
  })();
  /* FABRICS: red twill, green felt (and the grain of leather, and dust), blue rib knit, alpha plaited straw; each a height round
     one half, so that far away, where the picture is its own mean, nothing is left of it */
  let _fabric = null;
  function fabrics() {
    if (_fabric) return _fabric;
    const N = 256, D = new Uint8Array(N * N * 4), H = [0, 1, 2, 3].map(() => new Float32Array(N * N)), TW = TAU / N;
    // value noise that repeats after N, c cells across
    const vn = (x, y, c, s) => {
      const X = x / N * c, Y = y / N * c, i = Math.floor(X), j = Math.floor(Y), u = sm01(X - i), w = sm01(Y - j), o = s * 57;
      const i0 = ((i % c) + c) % c + o, i1 = (((i + 1) % c) + c) % c + o, j0 = ((j % c) + c) % c, j1 = (((j + 1) % c) + c) % c;
      return lerp(lerp(lat(i0, j0, s), lat(i1, j0, s), u), lerp(lat(i0, j1, s), lat(i1, j1, s), u), w);
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = y * N + x, fine = lat(x, y, 9);
      // (a rib of twill is 0.6 mm: sixteen in a tile of nine, each a row of turns of yarn)
      const rib = Math.sin((13 * x + 9 * y) * TW), yarn = Math.sin((9 * x - 26 * y) * TW);
      H[0][k] = 0.62 * rib + 0.26 * yarn * (0.6 + 0.4 * rib) + 0.18 * fine + 0.25 * vn(x, y, 24, 1);
      H[1][k] = 0.42 * vn(x, y, 9, 2) + 0.40 * vn(x, y, 27, 3) + 0.42 * vn(x, y, 80, 4) + 0.34 * fine;
      const rx = (x / N * 2) % 1 * 2 - 1, env = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(rx) * 1.02, 3))), leg = Math.cos(TAU * (y / N * 4 + Math.abs(rx) * 0.55 + 0.1)), ply = Math.cos(TAU * (y / N * 16 - rx * 3));
      H[2][k] = env * (1.0 + 0.42 * leg + 0.10 * ply) * 1.3 - 0.95 + 0.10 * fine;
      const row = y / N * 4, f = row - Math.floor(row), b = Math.sqrt(Math.max(0, Math.sin(PI * f))), ph = x / N * 5 + Math.floor(row) * 0.37, s1 = Math.sin(TAU * (ph + f * 0.5)), s2 = Math.sin(TAU * (ph - f * 0.5) + 1.2);
      H[3][k] = b * (0.75 + 0.55 * Math.max(s1, s2)) * 1.5 - 1.0 + 0.16 * vn(x, y, 64, 5) + 0.12 * fine;
    }
    // hairs lying on the felt (and plain counting below: a for..of over numbers in a typed array makes an object of each, half a million here, 24 MB)
    for (let i = 0; i < 900; i++) { let x = (lat(i, 1, 77) + 1) * N / 2, y = (lat(i, 2, 77) + 1) * N / 2, a = lat(i, 3, 77) * PI; const up = lat(i, 4, 77) * 0.5, c = lat(i, 5, 77) * 0.06; for (let s = 0; s < 26; s++) { H[1][(((y | 0) % N + N) % N) * N + ((x | 0) % N + N) % N] += up * Math.sin(PI * s / 26); x += Math.cos(a); y += Math.sin(a); a += c; } }
    for (let c = 0; c < 4; c++) { const h = H[c]; let m = 0, s = 0; for (let k = 0; k < h.length; k++) m += h[k] / (N * N); for (let k = 0; k < h.length; k++) s = Math.max(s, Math.abs(h[k] - m)); for (let k = 0; k < N * N; k++) D[k * 4 + c] = Math.max(0, Math.min(255, Math.round(127.5 + (H[c][k] - m) / Math.min(s, 1.5) * 120))); }
    const T = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); T.name = "hat fabrics";
    T.wrapS = T.wrapT = THREE.RepeatWrapping; T.magFilter = THREE.LinearFilter; T.minFilter = THREE.LinearMipmapLinearFilter; T.generateMipmaps = true; T.anisotropy = 2; T.needsUpdate = true;
    return (_fabric = T);
  }
  function shade(hex, k) {
    const r = Math.round(((hex >> 16) & 255) * k), g = Math.round(((hex >> 8) & 255) * k), b = Math.round((hex & 255) * k);
    return (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
  }
  const _mats = new Map(), _pc = new THREE.Color(), _pk = new THREE.Color();
  const _prints = Object.create(null);
  function printed(name) {
    if (name in _prints) return _prints[name];
    const cv = typeof document !== "undefined" && document.createElement ? document.createElement("canvas") : null, x = cv && cv.getContext ? cv.getContext("2d") : null;
    if (!x) return (_prints[name] = null);
    const N = cv.width = cv.height = name === "net" ? 128 : 512;
    x.fillStyle = "#000"; x.fillRect(0, 0, N, N); x.strokeStyle = x.fillStyle = "#fff"; x.lineJoin = "round";
    if (name === "net") {
      // the hooks and squares of a keffiyeh, four to a tile
      const q = N / 4; x.lineWidth = N / 34;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const u = i * q, v = j * q, f = (i + j) % 2; x.fillRect(u + q * 0.30, v + q * 0.30, q * 0.40, q * 0.40); x.beginPath(); if (f) { x.moveTo(u, v); x.lineTo(u + q * 0.36, v + q * 0.36); x.moveTo(u + q * 0.64, v + q * 0.64); x.lineTo(u + q, v + q); } else { x.moveTo(u + q, v); x.lineTo(u + q * 0.64, v + q * 0.36); x.moveTo(u + q * 0.36, v + q * 0.64); x.lineTo(u, v + q); } x.stroke(); }
    } else {
      // drops, flowers and dots, over the edges and in again on the other side
      const all = (px, py, f) => { for (const a of [-N, 0, N]) for (const b of [-N, 0, N]) { if (Math.abs(px + a - N / 2) > N * 0.75 || Math.abs(py + b - N / 2) > N * 0.75) continue; x.save(); x.translate(px + a, py + b); f(); x.restore(); } };
      const drop = (r) => { x.beginPath(); x.moveTo(r * 0.30, -r * 1.15); x.bezierCurveTo(-r * 0.10, -r * 1.35, -r * 0.95, -r * 0.55, -r * 0.85, r * 0.20); x.bezierCurveTo(-r * 0.75, r * 0.95, r * 0.60, r * 1.00, r * 0.72, r * 0.15); x.bezierCurveTo(r * 0.78, -r * 0.45, r * 0.05, -r * 0.45, r * 0.10, -r * 0.85); x.bezierCurveTo(r * 0.12, -r * 1.05, r * 0.25, -r * 1.02, r * 0.30, -r * 1.15); x.closePath(); };
      const D = [[0.18, 0.22, 46, 0.3], [0.62, 0.14, 40, 2.4], [0.86, 0.52, 48, 4.1], [0.42, 0.52, 44, 5.4], [0.14, 0.72, 42, 1.4], [0.60, 0.84, 46, 3.3]];
      for (const [u, v, r, t] of D) all(u * N, v * N, () => { x.rotate(t); x.lineWidth = 4; drop(r); x.stroke(); x.lineWidth = 2.5; drop(r * 0.74); x.stroke(); x.save(); x.scale(0.42, 0.42); drop(r); x.fill(); x.restore(); for (let i = 0; i < 15; i++) { const f = i / 15 * TAU; x.beginPath(); x.arc(Math.cos(f) * r * 1.16 - r * 0.05, Math.sin(f) * r * 1.22 - r * 0.1, 3.4, 0, TAU); x.fill(); } });
      for (let i = 0; i < 26; i++) { const px = (lat(i, 1, 31) + 1) / 2 * N, py = (lat(i, 2, 31) + 1) / 2 * N; if (D.some(([u, v, r]) => { const a = Math.abs(((u * N - px) + N * 1.5) % N - N / 2), b = Math.abs(((v * N - py) + N * 1.5) % N - N / 2); return Math.hypot(a, b) < r * 1.55; })) continue; all(px, py, () => { for (let p = 0; p < 6; p++) { x.rotate(TAU / 6); x.beginPath(); x.ellipse(0, 9, 3.6, 6, 0, 0, TAU); x.fill(); } }); }
      for (let i = 0; i < 90; i++) { const px = (lat(i, 3, 31) + 1) / 2 * N, py = (lat(i, 4, 31) + 1) / 2 * N; all(px, py, () => { x.beginPath(); x.arc(0, 0, 1.7, 0, TAU); x.fill(); }); }
    }
    const T = new THREE.CanvasTexture(cv); T.wrapS = T.wrapT = THREE.RepeatWrapping; T.name = "print " + name; T.generateMipmaps = true; T.minFilter = THREE.LinearMipmapLinearFilter; T.anisotropy = 4;
    const r = 9 / (name === "net" ? 45 : 180); T.repeat.set(r, r);          // (the weave's tile is nine millimetres: FAB.print)
    return (_prints[name] = T);
  }
  // (one looks into these past a temple or a jaw: their cloth has an inner side, darker)
  const SEEN_INTO = { balaclava: 1, hijab: 1, durag: 1, kerchief: 1 };
  // cloth in a colour; its corners carry the light and dark of it. far: without weave or stitches, so a crowd's hats go in one list (core/drawpack.js)
  function clothMat(hex, far, kind) {
    const pr = PRINTS[kind], ink = pr && printed(pr[0]);
    if (far && ink) { const c = _pc.setHex(hex), k = 0.30 * c.r + 0.59 * c.g + 0.11 * c.b > 0.5 ? 0.13 : 0.86; hex = c.lerp(_pk.setRGB(k, k, k), pr[1]).getHex(); }
    const two = !far && SEEN_INTO[kind], k = hex + (far ? "|f" : ink ? "|" + pr[0] : two ? "|2" : ""); let m = _mats.get(k); if (m) return m;
    m = new THREE.MeshLambertMaterial({ color: hex, vertexColors: true, specularMap: far ? null : fabrics(), alphaMap: far ? null : ink });
    if (two) { m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; }
    if (CBZ.lookMat) CBZ.lookMat(m);
    m.name = far ? "hat far" : "hat"; m._shared = true; _mats.set(k, m); return m;
  }
  function hardMat(hex, rough, metal, env, flat) {
    const k = [hex, rough, metal, env].join("|"); let m = _mats.get(k); if (m) return m;
    m = new THREE.MeshStandardMaterial({ color: hex, vertexColors: true, roughness: rough, metalness: metal, envMap: CBZ.ENV || null, envMapIntensity: env });
    if (CBZ.lookMat) CBZ.lookMat(m);
    m._shared = true; m._cbzPbr = true; if (CBZ.pbrTwins) CBZ.pbrTwins.push(m); _mats.set(k, m); return m;
  }
  /* A HAT THAT IS ITSELF A HARD SHELL: how rough, how much metal, how much sky */
  const SHELL = { galea: [0.36, 0.62, 0.95], hardhat: [0.34, 0.02, 0.85], firehat: [0.46, 0.02, 0.7], riot: [0.30, 0.04, 0.9], moto: [0.16, 0.06, 1.05], race: [0.15, 0.08, 1.1] };
  const DEFAULTS = {
    galea: [0x9aa1a8, 0xb3261e],
    ballcap: [0x22262e], peaked: [0x1b2233, 0x0e0f12], milcap: [0x44503a], fedora: [0x3b3a38, 0x151414], trilby: [0x5a5550, 0x1b1a19],
    cowboy: [0x8a6a44, 0x3a2615], bucket: [0x6b7152], sun: [0xe6d3a3, 0x3a2e24], campaign: [0x8a7752, 0x4a3218], hardhat: [0xe8c020],
    jockey: [0xb3202a, 0xeeeae0], straw: [0xd6bd84, 0x3a2615], trapper: [0x4a3a2a, 0x9a8260], flatcap: [0x4a463e], kerchief: [0x7a2f35],
    beanie: [0x2a2d33], beret: [0x6a1a1e], durag: [0x121316], bandana: [0xa0282a], headband: [0xa0282a], turban: [0x1f3a6b],
    shemagh: [0xd9d2c0, 0x121212], hijab: [0x2b2d3a], hood: [0x2f3136], balaclava: [0x17181b], toque: [0xf4f2ec], firehat: [0x17181a, 0xd9b24a], tophat: [0x141518, 0x7a1b2c], plume: [0xd9b24a, 0xf0ece2], ballistic: [0x4a4d3a], pasgt: [0x4c5236], b6b47: [0x55593f, 0x3b3d2e], riot: [0x14161b], moto: [0x121417, 0xc02828], race: [0xe8e8e8, 0xc41e1e],
  };
  // the hat's own colour, more or less of it
  const DEPTH = { main: 1, under: 0.94, inside: 0.40, lip: 1, stain: 0.74, tail: 1 };
  const BLACKS = { trim: 0x17181b, hard: 0x212327, strap: 0x2b2c2a, peak: 0x101114, lamp: 0xf4efd2 };
  // the colour of a part of it
  function roleHex(kind, role, o) {
    const def = DEFAULTS[kind] || [0x333333], main = o.color != null ? o.color : def[0];
    if (DEPTH[role]) return DEPTH[role] === 1 ? main : shade(main, DEPTH[role]);
    if (role === "accent") return o.accent != null ? o.accent : def[1] != null ? def[1] : shade(main, 0.55);
    if (role === "metal") return o.metal === "silver" ? 0xc3cad2 : o.metal === "black" ? 0x2a2c30 : 0xdcb55c;
    if (role === "trim" && kind === "shemagh") return roleHex(kind, "accent", o);
    return BLACKS[role] != null ? BLACKS[role] : main;
  }
  // what shines, or is seen through
  function hardOf(kind, role, o) {
    if (role === "smoke") return visorMat("smoke");
    if (role === "accent2") return visorMat("iridium");
    if (role === "clear") return clearMat();
    const c = roleHex(kind, role, o), S = SHELL[kind];
    if (role === "metal") return o.metal === "black" ? hardMat(c, 0.5, 0.3, 0.6) : hardMat(c, 0.36, 0.42, 1.1);
    if (role === "peak") return hardMat(c, 0.13, 0.06, 1.05);
    if (role === "lamp") return hardMat(c, 0.12, 0.05, 1.1);
    return hardMat(c, S ? S[0] : 0.5, S ? S[1] : 0.05, S ? S[2] : 0.7);
  }
  /* ONE HAT, ONE PART. Its cloth, the underside of its brim, its band, its buckram and its black buckles are one mesh with
     their light and dark in their corners. A hat of one colour keeps that colour in its material, so that every colour of it
     shares the shape; one with a second colour carries both, and is shared by everybody in those two. What shines (a patent
     peak, a badge, a lacquered shell) and what is seen through stay parts of their own while he is near. Far off all of it
     is one mesh, in plain colours, that goes in one list with the rest of the crowd. */
  const CLOTHS = ["main", "under", "inside", "lip", "stain", "accent", "trim", "hard"], SHINES = ["metal", "lamp", "peak"];
  // (a buckle, a binding, a chin strap: under a pixel on a far body; an agal is not)
  const FINE = { metal: 1, trim: 1, strap: 1 }, fine = (kind, role) => !!FINE[role] && kind !== "shemagh" && kind !== "peaked";
  function drawList(entry, far) {
    if (entry.draw) return entry.draw;
    const G = entry.geos, shell = !!SHELL[entry.kind], has = (r) => !!G[r] && !(far && fine(entry.kind, r)), D = [], put = (roles, how) => { if (roles.length) D.push({ role: roles[0], roles: roles, how: how }); };
    let C = CLOTHS.filter(has); if (far) C = C.concat(SHINES.filter(has));
    // (a rag over the mouth goes with his face, and the cloth on his head was cut on another: onFace)
    if (!far && Array.isArray(entry.faced)) { const on = C.filter((r) => entry.faced.includes(r)); C = C.filter((r) => !on.includes(r)); put(on, "both"); }
    if (shell) { if (G.main) put(["main"], "hard"); put(C.filter((r) => r !== "main"), "both"); }
    else if (G.accent) put(C, "both");
    else { put(C.filter((r) => DEPTH[r]), "own"); put(C.filter((r) => !DEPTH[r]), "both"); }
    if (has("strap")) put(["strap"], "both");
    if (G.tail) put(["tail"], "own");
    for (const r of ["metal", "lamp", "peak", "smoke", "accent2", "clear"]) if (has(r) && !C.includes(r)) put([r], "hard");
    return (entry.draw = D);
  }
  const _fc = new THREE.Color();
  function baked(entry, d, o, far) {
    const E = entry.base && d.role !== "strap" ? entry.base : entry, G = E.geos, B = E.baked || (E.baked = Object.create(null));
    const key = d.roles.join() + (d.how === "both" && (G.accent || SHELL[E.kind] || d.role === "metal") ? "|" + roleHex(E.kind, "main", o) + "|" + roleHex(E.kind, "accent", o) + "|" + (o.metal || "") : "");
    if (B[key]) return B[key];
    let nv = 0, ni = 0; for (const r of d.roles) { nv += G[r].attributes.position.count; ni += G[r].index.count; }
    const cloth = d.how !== "hard", weave = cloth && !far, ink = weave && !!PRINTS[E.kind] && !!printed(PRINTS[E.kind][0]), p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), c = new Float32Array(nv * 3), fx = new Uint8Array(nv * 4), ix = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), fab = weave ? new Uint8Array(nv * 4) : null, sm = weave ? new Int16Array(nv * 4) : null, parts = {};
    let at = 0, io = 0, hang = null;
    for (const r of d.roles) {
      const g = G[r], A = g.attributes, N = A.position.count, X = g.index.array, sh = g.userData.shade;
      const deep = ink && DEPTH[r] ? DEPTH[r] : 1;
      if (d.how === "both") _fc.setHex(roleHex(E.kind, deep < 1 ? "main" : r, o)); else { const k = d.how === "own" && !ink ? DEPTH[r] : 1; _fc.setRGB(k, k, k); }
      p.set(A.position.array, at * 3); n.set(A.normal.array, at * 3); u.set(A.uv.array, at * 2); fx.set(A.bodyFx.array, at * 4);
      if (weave) { fab.set(A.hatFab.array, at * 4); if (A.hatSm) sm.set(A.hatSm.array, at * 4); }
      for (let i = 0; i < N; i++) { let k = sh ? sh[i] : 1; const q = (at + i) * 3; if (ink) { fab[(at + i) * 4 + 1] = Math.min(255, Math.round(k * deep * 204)); k = 1; } c[q] = _fc.r * k; c[q + 1] = _fc.g * k; c[q + 2] = _fc.b * k; }
      parts[r] = [io, X.length];
      if (g.userData.hang) { hang = hang || new Float32Array(nv * 4).fill(-1); hang.set(g.userData.hang, at * 4); }
      for (let i = 0; i < X.length; i++) ix[io++] = X[i] + at;
      at += N;
    }
    const g = new THREE.BufferGeometry(), set = (k, a, w, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, w, norm));
    set("position", p, 3); set("normal", n, 3); set("uv", u, 2); set("color", c, 3); set("bodyFx", fx, 4, true);
    if (weave) { set("hatFab", fab, 4, true); set("hatSm", sm, 4); }
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    FC.bounds(g); g._shared = true; g.name = "hat~" + E.kind; g.userData.parts = parts; if (hang) g.userData.hang = hang;
    return (B[key] = g);
  }
  const matOf = (kind, d, o, far) => (d.how === "hard" ? hardOf(kind, d.role, o) : clothMat(d.how === "own" ? roleHex(kind, "main", o) : 0xffffff, far, kind));
  /* ONTO HIS OWN FACE. A hat is cut for everybody of a form. Near enough to have a face of his own (character.js faceDress), he
     wears it as it sits on him: its band goes in to his brow and his temples, and what lies on a face lies on his and moves
     with his jaw. In a crowd only what lies on a face is laid on the crowd's. */
  /* What was cut clear of a form's head is carried onto a bigger nose and fuller lips than that head has: where such a face would
     come through, the cloth goes out over it. overSkin: which of its triangles lie over which corner of the skin, seen from the
     middle of the face, and which way from there each of its own corners is (once for a shape) */
  const OVER = new WeakMap(), MID_F = [0, 90, 8], GA = 144, GE = 80;
  const azOf = (x, z) => (Math.atan2(x, z) / TAU + 0.5) * GA, elOf = (x, y, z) => (Math.atan2(y, Math.hypot(x, z)) / PI + 0.5) * GE;
  function overSkin(g, base) {
    let W = OVER.get(g); if (W) return W;
    const f = base[base.length - 1], U = FC.D.unit[f], L = FC.layout(0), B = FC.whole(base === f ? FC.FORM[f] : FC.widest(f), L, null), p = g.attributes.position.array, ix = g.index.array, n = p.length / 3, bins = new Int32Array(GA * GE).fill(-1), more = new Int32Array(L.nf), last = new Int32Array(GA * GE), P = new Float32Array(n * 3), D = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) P[i * 3 + k] = p[i * 3 + k] * U[k] - MID_F[k]; D[i * 2] = azOf(P[i * 3], P[i * 3 + 2]); D[i * 2 + 1] = elOf(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }
    for (let v = 0; v < L.nf; v++) { const x = B[v * 3], y = B[v * 3 + 1] - MID_F[1], z = B[v * 3 + 2] - MID_F[2]; if (FC.KIND[L.half[v]] || z < -25 || y > 118 || y < -112) continue; const b = Math.min(GE - 1, elOf(x, y, z) | 0) * GA + ((azOf(x, z) | 0) % GA); if (bins[b] < 0) bins[b] = v; else more[last[b]] = v; more[v] = -1; last[b] = v; }
    // (eight numbers a hit: the place, three corners and how much of each, how far out. `first` and `next`: those of one place, in a chain)
    const first = new Int32Array(L.nf).fill(-1), lip = g.userData.parts && g.userData.parts.lip; let hit = new Float64Array(8192), next = new Int32Array(1024), nh = 0;
    for (let t = 0; t < ix.length; t += 3) {
      if (lip && t >= lip[0] && t < lip[0] + lip[1]) continue;      // (that is to lie on it)
      const a = ix[t], b = ix[t + 1], c = ix[t + 2], ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2]; if (az < -40 && bz < -40 && cz < -40) continue;
      const A0 = D[a * 2], A1 = D[b * 2], A2 = D[c * 2], H0 = D[a * 2 + 1], H1 = D[b * 2 + 1], H2 = D[c * 2 + 1], a0 = Math.min(A0, A1, A2), a1 = Math.max(A0, A1, A2); if (a1 - a0 > GA / 2) continue;
      const mx = by * cz - bz * cy, my = bz * cx - bx * cz, mz = bx * cy - by * cx, det = ax * mx + ay * my + az * mz; if (Math.abs(det) < 1) continue;
      const px = cy * az - cz * ay, py = cz * ax - cx * az, pz = cx * ay - cy * ax, qx = ay * bz - az * by, qy = az * bx - ax * bz, qz = ax * by - ay * bx;
      for (let j = Math.max(0, Math.min(H0, H1, H2) | 0); j <= Math.min(GE - 1, Math.max(H0, H1, H2) | 0); j++) for (let i = Math.max(0, a0 | 0); i <= Math.min(GA - 1, a1 | 0); i++) for (let v = bins[j * GA + i]; v >= 0; v = more[v]) {
        const dx = B[v * 3], dy = B[v * 3 + 1] - MID_F[1], dz = B[v * 3 + 2] - MID_F[2], b0 = (dx * mx + dy * my + dz * mz) / det, b1 = (dx * px + dy * py + dz * pz) / det, b2 = (dx * qx + dy * qy + dz * qz) / det, s = b0 + b1 + b2; if (!(s > 0.6 && s < 1.3) || Math.min(b0, b1, b2) < -0.01 * s) continue;
        if (nh === next.length) { const H = new Float64Array(nh * 16), N = new Int32Array(nh * 2); H.set(hit); N.set(next); hit = H; next = N; }
        const o = nh * 8; hit[o] = v; hit[o + 1] = a; hit[o + 2] = b; hit[o + 3] = c; hit[o + 4] = b0 / s; hit[o + 5] = b1 / s; hit[o + 6] = b2 / s; hit[o + 7] = Math.hypot(dx, dy, dz) * (1 / s - 1);
        next[nh] = first[v]; first[v] = nh++;
      }
    }
    // (of cloth in layers the outer one covers it: a brow has to stay under that, and is free to go into a hem. The others stay as
    // far off as they were cut, a millimetre at the most. A peak or a brim further out is no cover)
    const E = new Float32Array(nh * 8), row = []; let ne = 0;      // (whole numbers and shares of a triangle: four bytes hold them)
    for (let v = 0; v < L.nf; v++) {
      let m = 0; for (let h = first[v]; h >= 0; h = next[h]) row[m++] = h; if (!m) continue;
      // (from the innermost out; the chain is the last one first)
      for (let i = 0, j = m - 1; i < j; i++, j--) { const q = row[i]; row[i] = row[j]; row[j] = q; }
      for (let i = 1; i < m; i++) { const q = row[i], d = hit[q * 8 + 7]; let j = i; while (j > 0 && hit[row[j - 1] * 8 + 7] - d > 0) { row[j] = row[j - 1]; j--; } row[j] = q; }
      let k = 0; while (k + 1 < m && hit[row[k + 1] * 8 + 7] - hit[row[k] * 8 + 7] < 6) k++;
      for (let i = 0; i < m; i++, ne += 8) { const o = row[i] * 8; for (let e = 0; e < 7; e++) E[ne + e] = hit[o + e]; E[ne + 7] = i === k ? 9 : Math.max(0, Math.min(1.3, hit[o + 7])); }
    }
    OVER.set(g, W = { E, D }); return W;
  }
  /* All that lies over one place of the skin goes out by the same way, cap and tie and hem, so that none of it comes through
     another, and a finger round that place goes with it. What stands off further (a peak) stays.
     tier: how far a brow stands out of the skin, drawn hair by hair, or as the one dark mark a far head has */
  // (its sheets, lent: it is asked for each face, and nothing in it stops halfway)
  const _off = {}, sheet_ = (k, T, n) => { let a = _off[k]; if (!a || a.length < n) a = _off[k] = new T(n); return a; };
  function keepOff(g, base, o, id, tier) {
    const W = overSkin(g, base), K = FC.solve(id), S = FC.whole(K.P, FC.layout(0), K.off, sheet_("S", Float32Array, FC.layout(0).nf * 3)), P = o.attributes.position.array, n = P.length / 3, U = K.U, D = W.D, Q = sheet_("Q", Float32Array, n * 3), R = sheet_("R", Float32Array, n), H = sheet_("H", Float32Array, n).fill(0), brow = (tier | 0) === 1 ? 4.9 : 3.4, E = W.E, left = sheet_("left", Int32Array, E.length / 8), at = sheet_("at", Int32Array, GA * GE); let put = sheet_("put", Float64Array, 768), many = E.length / 8; for (let i = 0; i < many; i++) left[i] = i * 8;
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) Q[i * 3 + k] = P[i * 3 + k] * U[k] - MID_F[k]; R[i] = Math.hypot(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]); }
    let up = null, on = null;      // by direction: how far out, and how far off what covers the skin there is
    for (let pass = 0; pass < 5; pass++) {
      let short = 0, np = 0; at.fill(0);      // (put: where, how much is wanted there, how far out it is; at: which of them is this direction's)
      for (let l = 0; l < many; l++) {
        const e = left[l], v = E[e], a = E[e + 1], b = E[e + 2], c = E[e + 3], wa = E[e + 4], wb = E[e + 5], wc = E[e + 6], own = E[e + 7];
        const x = S[v * 3], y = S[v * 3 + 1], z = S[v * 3 + 2], A = wa * (1 + H[a] / R[a]), B = wb * (1 + H[b] / R[b]), C = wc * (1 + H[c] / R[c]), far = Math.hypot(A * Q[a * 3] + B * Q[b * 3] + C * Q[c * 3], A * Q[a * 3 + 1] + B * Q[b * 3 + 1] + C * Q[c * 3 + 1], A * Q[a * 3 + 2] + B * Q[b * 3 + 2] + C * Q[c * 3 + 2]);
        const need = Math.hypot(x, y - MID_F[1], z - MID_F[2]) + (own < 9 ? own : y > 132 && y < 168 && Math.abs(x) < 68 ? brow : 1.3) - far; if (need <= 0.02) continue;
        const q = Math.min(GE - 1, elOf(x, y - MID_F[1], z - MID_F[2]) | 0) * GA + (azOf(x, z - MID_F[2]) | 0) % GA, w = at[q]; left[short++] = e; if (!w) { if (np + 3 > put.length) { const more = new Float64Array(put.length * 2); more.set(put); put = _off.put = more; } at[q] = np + 1; put[np] = q; put[np + 1] = need; put[np + 2] = far; np += 3; } else if (need > put[w]) { put[w] = need; put[w + 1] = far; }
      }
      if (!short) break; many = short;
      if (!up) { up = sheet_("up", Float32Array, GA * GE).fill(0); on = sheet_("on", Float32Array, GA * GE).fill(0); }
      for (let t = 0; t < np; t += 3) put[t + 1] = up[put[t]] + put[t + 1];
      for (let t = 0; t < np; t += 3) {
        const u = put[t] % GA, w = (put[t] / GA) | 0, to = put[t + 1], far = put[t + 2], ce = Math.max(0.2, Math.cos(((w + 0.5) / GE - 0.5) * PI)) * TAU / GA * far, ch = PI / GE * far, na = Math.ceil(24 / ce), ne = Math.ceil(24 / ch);
        for (let j = Math.max(0, w - ne); j <= Math.min(GE - 1, w + ne); j++) for (let i = u - na; i <= u + na; i++) { const h = to * sm01((24 - Math.hypot((i - u) * ce, (j - w) * ch)) / 15), q = j * GA + ((i % GA) + GA) % GA; if (h > up[q]) { up[q] = h; on[q] = far; } }
      }
      for (let i = 0; i < n; i++) {
        const u = D[i * 2] - 0.5, w = Math.max(0, Math.min(GE - 1.001, D[i * 2 + 1] - 0.5)), a = Math.floor(u), b = w | 0, f = u - a, h = w - b, a0 = (a + GA) % GA, a1 = (a + 1) % GA, r = up[b * GA + a0] * (1 - f) * (1 - h) + up[b * GA + a1] * f * (1 - h) + up[(b + 1) * GA + a0] * (1 - f) * h + up[(b + 1) * GA + a1] * f * h;
        H[i] = r > 0 ? r * sm01((on[b * GA + a0] + 15 - R[i]) / 10) : 0;
      }
    }
    if (up) for (let i = 0; i < n; i++) if (H[i] > 0) { const h = 1 + H[i] / R[i]; for (let k = 0; k < 3; k++) P[i * 3 + k] = (Q[i * 3 + k] * h + MID_F[k]) / U[k]; }
    return o;
  }
  /* CLOTH ON A NECK or on the shoulders stays with the body when the head turns or nods on it, as the neck's own skin does: five
     more ways to move, after the face's (faces.js nods, twist). character.js neckWeights sets them with the neck's */
  const ON_NECK = { balaclava: 1, hijab: 1, hood: 1, shemagh: 1 };
  function onNeck(g, U) {
    const p = g.attributes.position, q = g.attributes.normal, n = p.count, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), M = g.morphAttributes, had = M.position || [], put = FC.delta, none = put(new Float32Array(n * 3));
    for (let i = 0; i < n; i++) { P[i * 3] = p.getX(i); P[i * 3 + 1] = p.getY(i) - HC[1]; P[i * 3 + 2] = p.getZ(i); Q[i * 3] = q.getX(i); Q[i * 3 + 1] = q.getY(i); Q[i * 3 + 2] = q.getZ(i); }
    const nod = FC.nods(P, null, true).map(put), [c, s] = FC.twist(P, Q, U, true);
    M.position = had.concat(nod, put(c[0]), put(s[0])); M.normal = had.map(() => none).concat(none, none, none, put(c[1]), put(s[1]));
    g.morphTargetsRelative = true; g.userData.neck = true; return FC.bounds(g, 0.12);
  }
  const RIGID = { galea: 1, ballistic: 1, pasgt: 1, b6b47: 1, riot: 1, moto: 1, race: 1, jockey: 1 };      // (on pads; a hard hat's cradle is drawn up to the head)
  function onFace(rig, entry, d, g, lod) {
    const R = rig && rig.faceRest, faced = entry.faced && (entry.faced === "*" || d.roles.some((r) => entry.faced.includes(r)));
    if (!R || R.id == null || !R.v2 || (!faced && (lod || RIGID[entry.kind]))) return g;
    const own = R.near && !R.mid ? rig.head && rig.head.geometry && rig.head.geometry._cbzFace : null, base = faced ? entry.form : "+" + entry.form;
    const on = (o, id, tier) => { keepOff(g, base, o, id, tier); if (entry.bare) { const K = FC.solve(id); clearNeck({ main: { p: o.attributes.position.array, ix: o.index.array } }, K.P, K.off, K.U, entry.bare, NECK_M); } return o; };
    if (own) return own.get("hat" + g.uuid, () => { const o = on(FC.carry(g, base, R.id, !!faced, faced ? 0 : 34), R.id); return ON_NECK[entry.kind] ? onNeck(o, FC.solve(R.id).U) : o; });      // (it goes when his face does)
    if (!faced) return g;
    const id = R.near ? FC.midOf(R.id) : FC.farOf(R.id), M = g.userData.crowd || (g.userData.crowd = Object.create(null)), key = id + (R.near ? "m" : "f");
    return M[key] || (M[key] = Object.assign(on(FC.carry(g, base, id, false), id, R.near ? 2 : 1), { _shared: true, name: g.name }));
  }
  /* A BEARD UNDER A CHIN STRAP, or under cloth that lies on a cheek: pressed down where it is covered, and standing up again a
     finger from the edges. character.js beardFit asks for it every time it puts a beard on him; g: the one he would have without */
  const PRESSED = new WeakMap(), LID = new WeakMap(); let _beside = null;
  // the inner side of a hat's part from HC, a hair's breadth in: what lies under it ends there
  function lidMap(g) {
    if (!LID.has(g)) { if (CBZ.cutFirst) CBZ.cutFirst(() => lidMap(g), () => lidSteps(g)); toEnd(lidSteps(g)); }
    return LID.get(g);
  }
  function* lidSteps(g) {
    const M = new Float32Array(SA * SE).fill(Infinity); const at = g.userData.parts, ix = g.index.array;
    if (at) { for (const r in at) if (r !== "inside" && r !== "tail") sphRaster(M, g.attributes.position.array, ix.subarray(at[r][0], at[r][0] + at[r][1]), false); } else sphRaster(M, g.attributes.position.array, ix, false);
    for (let i = 0; i < M.length; i++) M[i] -= 0.0012;
    yield;
    // out from its edges what lies there may rise, half as much again as it is away
    if (!_beside) { _beside = []; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i || j) _beside.push([i, j, Math.hypot(i, j) * PI / SE]); }
    const R = new Float32Array(M); for (let j = 5; j < SE * 0.55; j++) { if (j % 8 === 0) yield; for (let i = 0; i < SA; i++) { const r = R[j * SA + i]; if (!(r < Infinity)) continue; for (let q = 0; q < _beside.length; q++) { const B = _beside[q], a = B[0], b = B[1], w = B[2], k = (j + b) * SA + ((i + a) % SA + SA) % SA, to = r + Math.max(0, w * r - 0.002) * 1.5; if (to < M[k]) M[k] = to; } } }
    LID.set(g, M);
  }
  // over: below the chin it hangs over what is worn, instead of under it
  function pressBeard(g, hat, over) {
    let W = PRESSED.get(g); if (!W) PRESSED.set(g, W = new WeakMap()); let o = W.get(hat); if (o) return o; if (!LID.has(hat)) lidMap(hat); if (CBZ.cutFirst) CBZ.cutFirst(() => pressBeard(g, hat, over));
    const M = lidMap(hat), P = g.attributes.position.array.slice(); let any = false;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] - HC[0], y = P[i + 1] - HC[1], z = P[i + 2] - HC[2], r = Math.hypot(x, y, z), top = sphGet(M, P[i], P[i + 1], P[i + 2], false), base = top - 0.014, f = over ? sm01((P[i + 1] + 0.01) / 0.03) : 1; if (!(r > base) || !f) continue;
      const q = lerp(1, (base + (top - base) * Math.tanh((r - base) / (top - base))) / r, f); any = true; P[i] = HC[0] + x * q; P[i + 1] = HC[1] + y * q; P[i + 2] = HC[2] + z * q;
    }
    if (!any) { W.set(hat, g); return g; }
    o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, k === "position" ? new THREE.BufferAttribute(P, 3) : g.attributes[k]);
    o.setIndex(g.index); o.morphTargetsRelative = g.morphTargetsRelative; for (const k in g.morphAttributes) o.morphAttributes[k] = g.morphAttributes[k];
    o.boundingBox = g.boundingBox; o.boundingSphere = g.boundingSphere; o._shared = g._shared; o.name = g.name; o.userData = g.userData; o._cbzFrom = g;      // (character.js geoHold)
    W.set(hat, o); return o;
  }
  // (besides the straps: the kinds whose cloth or shell comes down over a beard)
  const ON_BEARD = { trapper: 1, shemagh: 1, hood: 1, b6b47: 1 };
  function beardUnder(rig, g) {
    const st = rig._hw, L = st && !st.lod && st.active; if (!L || !L.group.visible) return g;
    for (const m of L.meshes) if (m.visible && (m.userData.hatRole === "strap" || (m.userData.hatRole === "main" && ON_BEARD[L.kind]))) g = pressBeard(g, m.geometry, L.kind === "shemagh");
    return g;
  }
  function dressed(rig, m, entry, d, o, lod) {
    const g = onFace(rig, entry, d, baked(entry, d, o, lod), lod);
    if (m.geometry !== g) { m.geometry = g; m.morphTargetInfluences = undefined; m.updateMorphTargets(); }
    m.material = matOf(entry.kind, d, o, lod);
  }
  function hatMesh(rig, entry, d, o, lod) {
    const m = new THREE.Mesh(onFace(rig, entry, d, baked(entry, d, o, lod), lod), matOf(entry.kind, d, o, lod));
    m.name = "hat-" + d.role; m.castShadow = d.role === "main"; m.receiveShadow = false;
    m.userData.hatRole = d.role; m.userData.clothingPart = "headwear";
    if (SEE_THROUGH[d.role]) { m.renderOrder = 2; m.castShadow = false; }   // glass after the head it shows
    return m;
  }
  function makeMeshes(group, entry, opts, lod, rig) {
    return drawList(entry, lod).map((d) => { const m = hatMesh(rig, entry, d, opts, lod); group.add(m); return m; });
  }
  // the same meshes in another colour, cut for the other distance, or on another face
  function redress(rig, L, entry, lod) {
    const D = drawList(entry, lod);
    for (const m of L.meshes) { const d = D.find((q) => q.role === m.userData.hatRole); if (d) dressed(rig, m, entry, d, L, lod); m.visible = !!d; }
    for (const d of D) if (!L.meshes.some((m) => m.userData.hatRole === d.role)) { const m = hatMesh(rig, entry, d, L, lod); L.group.add(m); L.meshes.push(m); }
    if (L.tucked) for (const m of L.meshes) if (m.userData.hatRole === "tail") m.visible = false;
  }
  // character.js faceDress: he has another head on now, his own or a crowd's
  function faceDress(rig, preview = false) {
    const st = rig && rig._hw; if (!st) return;
    if (preview) {
      // Check the new fit without fitting the old one again. Straps can
      // press a beard, so probe that against the prospective hat geometry.
      const previous = [];
      try {
        for (const o in st.layers) {
          const L = st.layers[o], entry = geometry(L.kind, rig.headForm || "m", L.variant, st.lod, L.beard);
          if (!entry) continue;
          for (const d of drawList(entry, st.lod)) {
            const g = onFace(rig, entry, d, baked(entry, d, L, st.lod), st.lod);
            const m = L.meshes.find(m => m.userData.hatRole === d.role);
            if (m && m.geometry !== g) { previous.push(m, m.geometry); m.geometry = g; }
          }
        }
        shadeFace(rig);
        if (st.active && !st.lod) fitHair(rig, 0);
        CBZ.human.beardFit(rig, true);
      } finally {
        for (let i = previous.length - 2; i >= 0; i -= 2) previous[i].geometry = previous[i + 1];
      }
      return;
    }
    for (const o in st.layers) { const L = st.layers[o], entry = geometry(L.kind, rig.headForm || "m", L.variant, st.lod, L.beard); if (entry) redress(rig, L, entry, st.lod); }
    faceMoves(rig); shadeFace(rig); if (st.active && !st.lod) fitHair(rig);
  }
  /* THE SKY A HAT KEEPS FROM A FACE. Under a brim a forehead is darker than the chin, sun or no sun, and a hat without that shade
     hangs before a face instead of sitting on it. How much of the light from all round each place of the skin has lost to the
     brim, the crown and the cloth beside it: once for a kind of hat, on its form's mean head, 0..1 */
  const LETS_BY = { strap: 1, metal: 1, lamp: 1, smoke: 1, clear: 1, tail: 1, inside: 1, lip: 1, stain: 1 };      // (straps, glass, what lies inside)
  const ROUND = 24, BANDS = [[-75, 30, 0.5], [-45, 30, 0.5], [-15, 30, 0.5], [7.5, 15, 1], [22.5, 15, 1], [37.5, 15, 1], [52.5, 15, 1], [67.5, 15, 1], [82.5, 15, 1]], EL = BANDS.length;      // (how high, how wide, how light: the ground gives half of what the sky does)
  const EDGES = BANDS.map((b) => Math.tan((b[0] - b[1] / 2) * PI / 180));
  // a way round, 0..ROUND: by the square, not the circle, which costs nothing
  const roundOf = (x, z) => { const q = z / (Math.abs(x) + Math.abs(z) + 1e-6); return (x < 0 ? 1 + q : 3 - q) * ROUND / 4; };
  let _from = null, _spots = Object.create(null);
  // the skin of a form's mean head: the way each corner looks, and the places, a finger's breadth apart, they stand at
  function skinSpots(f) {
    if (_spots[f]) return _spots[f]; const L = FC.layout(0), F = FC.whole(FC.FORM[f], L, null), N = FC.normals(F, L.tri, L.nf), of = new Uint16Array(L.nf), at = new Map(), S = [];
    for (let v = 0; v < L.nf; v++) {
      const o = v * 3, l = 1 / (Math.hypot(N[o], N[o + 1], N[o + 2]) || 1), y = F[o + 1], w = y > 130 ? 11 : 22, k = (Math.round(F[o] / w) + 40) * 10000 + (Math.round(y / w) + 40) * 100 + Math.round(F[o + 2] / w) + 40 + (w > 11 ? 1e6 : 0);
      for (let i = 0; i < 3; i++) N[o + i] *= l; if (y > 225) { of[v] = 65535; continue; }
      let i = at.get(k); if (i == null) { at.set(k, i = S.length); S.push([0, 0, 0, 0, 0, 0, 0]); } of[v] = i; const s = S[i]; for (let q = 0; q < 3; q++) { s[q] += F[o + q]; s[q + 3] += N[o + q]; } s[6]++;
    }
    for (const s of S) { const l = 1 / (Math.hypot(s[3], s[4], s[5]) || 1); for (let i = 0; i < 3; i++) { s[i] /= s[6]; s[i + 3] *= l; } }
    return (_spots[f] = { of, S, F, N, tri: L.tri });
  }
  function* skySteps(E) { skinSpots(E.form); yield; if (!E.sky) yield* skyKeptSteps(E); yield; skyRound(E); }
  function skyKept(E) { return E.sky || toEnd(skyKeptSteps(E)); }
  function* skyKeptSteps(E) {
    if (E.sky) return E.sky;
    if (!_from) { _from = []; const q = (t) => (t < 2 ? [Math.abs(t - 1) - 1, t - 1] : [1 - Math.abs(t - 3), 3 - t]); for (let b = 0; b < ROUND; b++) for (const [e, w, l] of BANDS) { const a = b / ROUND * 4, [x, z] = q(a + 2 / ROUND), h = Math.hypot(x, z), u = q(a), v = q(a + 4 / ROUND), t = e * PI / 180, c = Math.cos(t); _from.push(c * x / h, Math.sin(t), c * z / h, c * w * l * Math.abs(wrapA(Math.atan2(u[0], u[1]) - Math.atan2(v[0], v[1])))); } }
    const U = FC.D.unit[E.form], { of, S, F, N, tri } = skinSpots(E.form), H = [], had = new Set(), low = new Float32Array(ROUND * EL), edge = new Float32Array(ROUND), shut = new Float32Array(S.length * ROUND * EL);      // (half a megabyte, gone with this hat: kept for the next it was held for good)
    for (const r in E.geos) if (!LETS_BY[r]) { const p = E.geos[r].attributes.position.array; for (let i = 0; i < p.length; i += 3) { const x = p[i] * U[0], y = p[i + 1] * U[1], z = p[i + 2] * U[2]; if (y > 215) continue; const k = (Math.round(x / 17) + 50) * 10000 + (Math.round(y / 17) + 50) * 100 + Math.round(z / 17) + 50; if (!had.has(k)) { had.add(k); H.push(x, y, z); } } }
    for (let s = 0; s < S.length; s++) {
      if ((s & 7) === 7) yield;
      const q0 = S[s], x = q0[0], y = q0[1], z = q0[2], nx = q0[3], ny = q0[4], nz = q0[5]; low.fill(99);      // (what lies along the skin, or behind it, takes nothing)
      for (let i = 0; i < H.length; i += 3) { const dx = H[i] - x, dy = H[i + 1] - y, dz = H[i + 2] - z, r = dx * dx + dz * dz, out = dx * nx + dy * ny + dz * nz - 4; if (out < 0 || out * out < 0.03 * (r + dy * dy)) continue; const t = dy / Math.sqrt(r + 1); let j = EL - 1; while (j && t < EDGES[j]) j--; const k = Math.min(ROUND - 1, roundOf(dx, dz) | 0) * EL + j; if (t < low[k]) low[k] = t; }
      // from straight up down to where the hat ends, whichever way one looks: over its edge all is hat
      for (let b = 0; b < ROUND; b++) { let t = 99, gap = -9; for (let j = EL - 1; j >= (t < 99 ? 0 : 3) && gap < 2; j--) { const q = low[b * EL + j]; if (q < 99) { t = q; gap = 0; } else gap++; } edge[b] = t; }
      for (let b = 0, d = s * ROUND * EL; b < ROUND; b++) { const e = Math.atan(Math.min(edge[b], Math.max(edge[(b + ROUND - 1) % ROUND], edge[(b + 1) % ROUND]))) * 180 / PI; for (let j = 0; j < EL; j++) shut[d++] = cl01((BANDS[j][0] - e) / BANDS[j][1] + 0.5); }
    }
    let sky = new Float32Array(of.length); const n = ROUND * EL;
    for (let v = 0; v < sky.length; v++) {
      if ((v & 127) === 127) yield;
      if (of[v] === 65535) { sky[v] = 1; continue; } const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2], d = of[v] * n; let all = 0, lost = 0;
      for (let i = 0, q = 0; i < n; i++, q += 4) { const c = _from[q] * nx + _from[q + 1] * ny + _from[q + 2] * nz; if (c > 0) { const w = c * _from[q + 3]; all += w; lost += w * shut[d + i]; } }
      sky[v] = lost / (all || 1);
    }
    for (let k = 0; k < 2; k++) { const a = new Float32Array(sky.length), w = new Float32Array(sky.length); for (let t = 0; t < tri.length; t += 3) { const m = (sky[tri[t]] + sky[tri[t + 1]] + sky[tri[t + 2]]) / 3; for (let i = 0; i < 3; i++) { a[tri[t + i]] += m; w[tri[t + i]]++; } } for (let v = 0; v < a.length; v++) a[v] = w[v] ? a[v] / w[v] : sky[v]; sky = a; }      // (a shade has no corners)
    // (a face that is all in the shade, in a closed helmet, is looked at with other eyes: a third of it is seen)
    let t = 0, c = 0; for (let v = 0; v < sky.length; v++) if (F[v * 3 + 2] > 40 && F[v * 3 + 1] > 15 && F[v * 3 + 1] < 150) { t += sky[v]; c++; } const seen = 1 - 0.65 * sm01((t / (c || 1) - 0.3) / 0.45); for (let v = 0; v < sky.length; v++) sky[v] *= seen;
    return (E.sky = sky);
  }
  // the same by bearing and height, for the hair beside the skin: [what is lost, 24 round, 16 high from 130 mm under the chin up]
  const RB = 24, RH = 16, RY = 22.5, R0 = -130;
  function skyRound(E) {
    if (E.round) return E.round; const sky = skyKept(E), F = skinSpots(E.form).F, a = new Float32Array(RB * RH), w = new Float32Array(RB * RH);
    for (let v = 0; v < sky.length; v++) { const j = Math.floor((F[v * 3 + 1] - R0) / RY); if (j < 0 || j >= RH) continue; const q = j * RB + Math.floor((Math.atan2(F[v * 3], F[v * 3 + 2]) + PI) / TAU * RB) % RB; a[q] += sky[v]; w[q]++; }
    for (let q = 0; q < a.length; q++) if (w[q]) a[q] /= w[q];
    for (let more = true, n = 0; more && n < 24; n++) { more = false; const had = w.slice(); for (let j = 0; j < RH; j++) for (let b = 0; b < RB; b++) { const q = j * RB + b; if (had[q]) continue; let t = 0, c = 0; for (const [i, e] of [[(b + 1) % RB, j], [(b + RB - 1) % RB, j], [b, j + 1], [b, j - 1]]) if (e >= 0 && e < RH && had[e * RB + i]) { t += a[e * RB + i]; c++; } if (c) { a[q] = t / c; w[q] = 1; } else more = true; } }
    return (E.round = a);
  }
  // hair in the shade of the brim over it
  function shadeHair(g, cover, form, k) {
    const M = cover.sky(), U = FC.D.unit[form], p = g.attributes.position.array, R = g.attributes.bodyFx.array.slice(), at = (b, j) => M[Math.max(0, Math.min(RH - 1, j)) * RB + (b + RB) % RB];
    for (let i = 0, o = 0; i < p.length; i += 3, o += 4) {
      const x = p[i] / k * U[0], y = p[i + 1] / k, z = p[i + 2] / k * U[2], b = (Math.atan2(x, z) + PI) / TAU * RB - 0.5, j = (y * U[1] - R0) / RY - 0.5, b0 = Math.floor(b), j0 = Math.floor(j), u = b - b0, v = j - j0;
      let s = lerp(lerp(at(b0, j0), at(b0 + 1, j0), u), lerp(at(b0, j0 + 1), at(b0 + 1, j0 + 1), u), v); if (y > cover.band(Math.atan2(p[i], p[i + 2]))) s = Math.min(s, 0.45);      // (what one sees through an opening of it has light from there)
      R[o] = Math.max(R[o], R[o] + (255 - R[o]) * 0.85 * s);
    }
    g.setAttribute("bodyFx", new THREE.BufferAttribute(R, 4, true));
  }
  // his own skin in that shade: a second record on the same corners and the same moving parts, so what he is doing with his face stays
  function shadeFace(rig) {
    const h = rig.head, st = rig._hw, g = h && h.geometry, own = g && g._cbzFace; if (!own) return;
    const bare = g._cbzBare || g, L = st.active, E0 = L && L.group.visible && !st.lod ? geometry(L.kind, rig.headForm || "m", L.variant, 0, L.beard) : null, E = E0 && (E0.base || E0);
    if (!E) { if (g !== bare) h.geometry = bare; return; }
    if (CBZ.cutFirst && !E.sky) CBZ.cutFirst(() => skyKept(E), () => skySteps(E));
    const o = own.get("under a hat " + bare.id, () => {
      const c = new THREE.BufferGeometry(); for (const k in bare.attributes) c.setAttribute(k, bare.attributes[k]);
      c.setIndex(bare.index); c.morphAttributes = bare.morphAttributes; c.morphTargetsRelative = true; c.boundingBox = bare.boundingBox; c.boundingSphere = bare.boundingSphere; c.parameters = bare.parameters; c.name = bare.name; c._cbzBare = bare; return c;
    });
    if (o._under !== E) {
      const sky = skyKept(E), src = FC.layout(0).src, R = bare.attributes.bodyFx.array.slice();
      for (let i = 0; i < src.length; i++) { const x = R[i * 4]; R[i * 4] = Math.max(x, Math.min(240, x + (255 - x) * sky[src[i]])); }      // (over .97 it is the inside of a mouth)
      o.setAttribute("bodyFx", new THREE.BufferAttribute(R, 4, true)); o._under = E;
    }
    if (o !== g) h.geometry = o;
  }
  // what of it moves with his mouth (character.js facePose sets these with his beard's), and what stays on his neck (neckWeights)
  function faceMoves(rig) {
    const st = rig._hw, L = st && st.active, W = L ? L.meshes.filter((m) => m.morphTargetInfluences) : [], face = W.filter((m) => m.morphTargetInfluences.length >= FC.CARRY.length), neck = W.filter((m) => m.geometry.userData.neck);
    rig.faceHang = face.length ? face : null; if (rig.neck) rig.neck._cloth = neck.length ? neck : null;
  }

  /* ---- HAIR UNDER THE HAT ---------------------------------------------- */
  // (by the cut, the hat and the head. One shelf, and what nobody wears any more goes from it: character.js geoForget. They hung on
  //  the cut they were made from, for as long as anybody wore that under whatever hat)
  const HAIR_GEO = Object.create(null); let COVERS = 0;
  (CBZ.wornShelves || (CBZ.wornShelves = [])).push(HAIR_GEO);
  /* (a grown person's cut is one shape at every size of head: it is pressed once, and sized, character.js _cbzSize; its strands
     keep the light they had. wide: 1, for a crowd: onto the widest head, as its hats are; 2, for cloth that lies on the crowd's own
     faces, and for far hair, too coarse to go round the widest temples under a hat: onto the mean head in there, and clear of the
     widest from the edge down; 0: onto the mean one, from which hairOnFace carries it to one man's own) */
  const hairKey = (geo, cover, form, k, tails, wide) => geo.uuid + "|" + (cover._n || (cover._n = ++COVERS)) + "|" + (+wide || "") + form + "|" + k.toFixed(4) + (tails ? "|t" : "");
  function compressHair(geo, cover, form, k, tails, wide) {
    if (!geo || !cover) return geo;
    const it = HAIR_GEO[hairKey(geo, cover, form, k, tails, wide)]; if (it) { it._cbzWornAt = performance.now(); return it; }
    if (CBZ.cutFirst) CBZ.cutFirst(() => compressHair(geo, cover, form, k, tails, wide), () => compressSteps(geo, cover, form, k, tails, wide));      // (a piece of its own: character.js faceSoon)
    return toEnd(compressSteps(geo, cover, form, k, tails, wide));
  }
  // (the same with pauses: a woman's long hair under a hat is 40 to 60 ms on this machine)
  function* compressSteps(geo, cover, form, k, tails, wide) {
    if (!geo || !cover) return geo;
    const ck = hairKey(geo, cover, form, k, tails, wide); if (HAIR_GEO[ck]) return HAIR_GEO[ck];
    if (cover.shell && !cover.slice) { cover.shell(tails); yield; shutIn(cover.shell(tails)); yield; }
    const unit = geo._cbzSize, pressed = unit ? yield* compressSteps(unit.geo, cover, form, 1, tails, wide) : null, cut = pressed ? null : cutForHat(geo, cover, k, tails), src = pressed || cut, out = new THREE.BufferGeometry();
    yield;
    // a hat holds the hair still: no follow morphs on the compressed copy
    // (character.js hairFollowSync then keeps every influence at 0)
    for (const n in src.attributes) out.setAttribute(n, n !== "position" ? src.attributes[n] : pressed ? CBZ.human.scaled(src.attributes.position, unit.L.elements[0]) : src.attributes.position.clone());
    out.setIndex(src.index); out.userData = Object.assign({}, geo.userData, { on: null }); out._shared = true;      // (on: which skin each corner lies on, faces.js carry)
    if (!pressed) { const on = +wide === 1 && !cut._few ? "+" + form : form, p = out.attributes.position; yield* pressHair(p, cover, form, k, tails, on, !wide); yield* offSkin(cut, p, cover, form, k, tails, on, !wide); if (cover.sky && cover.band && !cover.slice && !cut._few) { yield* cover.sky(true); yield; shadeHair(out, cover, form, k); } }
    yield; if (HAIR_GEO[ck]) return HAIR_GEO[ck];               // (somebody could not wait for it)
    if (!pressed) CBZ.human.evened(out.attributes.position.array);
    FC.bounds(out); if (pressed) CBZ.human.letGo(out.attributes.position); CBZ.putAway(out);
    // (its middle tier draws the same corners by a shorter list: character.js hairMid)
    const mid = src._cbzMid ? CBZ.human.hairMid(out, src._cbzMid.index) : null;
    if (pressed) { out._cbzUnit = { geo: pressed, L: unit.L }; if (mid) mid._cbzUnit = { geo: pressed._cbzMid || pressed, L: unit.L }; }
    out._cbzFrom = geo; return (HAIR_GEO[ck] = out);
  }
  /* THE HAIR A HAT SHUTS IN IS NOT DRAWN. shutIn: the directions in which the hat lies over the hair, and for 19 degrees round
     them too, so all that one can look in at, under an edge of it or through an opening, stays */
  const SHUT = new WeakMap(), SHA = 64, SHE = 32;
  const shutAt = (x, y, z) => Math.min(SHE - 1, Math.floor((Math.atan2(y, Math.sqrt(x * x + z * z)) / PI + 0.5) * SHE)) * SHA + Math.min(SHA - 1, Math.floor((Math.atan2(x, z) + PI) / TAU * SHA));      // (from HC)
  function shutIn(shell) {
    let D = SHUT.get(shell); if (D) return D;
    SHUT.set(shell, D = new Uint8Array(SHA * SHE));
    for (let j = 0; j < SHE; j++) for (let i = 0; i < SHA; i++) {
      const e = ((j + 0.5) / SHE - 0.5) * PI, a = (i + 0.5) / SHA * TAU - PI, d0 = Math.sin(a) * Math.cos(e), d1 = Math.sin(e), d2 = Math.cos(a) * Math.cos(e), A0 = Math.cos(a), A2 = -Math.sin(a), B0 = -A2 * d1, B1 = A2 * d0 - A0 * d2, B2 = A0 * d1;
      let shut = 1;
      for (let q = 0; q < 17 && shut; q++) { const r = q ? (q & 1 ? 0.34 : 0.18) : 0, f = q * PI / 8, x = Math.cos(f) * Math.sin(r), y = Math.sin(f) * Math.sin(r), z = Math.cos(r); if (!(sphGet(shell, HC[0] + d0 * z + A0 * x + B0 * y, HC[1] + d1 * z + B1 * y, HC[2] + d2 * z + A2 * x + B2 * y, false) < Infinity)) shut = 0; }
      D[j * SHA + i] = shut;
    }
    return D;
  }
  // how far from the head's axis the inside of a hat's edge is, by bearing (9: none there). Hair that comes out from under it starts inside that
  const HEMS = new WeakMap();
  function hemOf(cover, shell) {
    let W = HEMS.get(shell); if (W) return W;
    HEMS.set(shell, W = new Float32Array(97));
    for (let j = 0; j < 97; j++) {
      const b = (j / 48 - 1) * PI, h = cover.band(b) + 0.012; let w = 0.27, s = 0;
      for (let n = 0; n < 3; n++) { const X = Math.sin(b) * w, Z = Math.cos(b) * w; s = sphGet(shell, X, h, Z, false); if (!(s < Infinity)) break; w = s * w / Math.hypot(X, h - HC[1], Z); }
      W[j] = s < Infinity && s > 0 ? w : 9;
    }
    return W;
  }
  const hemAt = (W, a) => W[Math.round((wrapA(a) / PI + 1) * 48)];
  /* A cut as it goes under a hat: without what the hat shuts in, and with a corner more just inside its edge and just outside of
     it wherever hair crosses that, so that it goes in there, and not through the hat a finger higher. A band round the head has
     two such edges.
     few: far hair, in triangles as long as a finger. Of that no more than a strip is left inside the hat, or it would lie across
     its edge; and it is cut where it comes to lie, for what stands far out comes down on its way in */
  function cutForHat(geo, cover, k, tails) {
    const P0 = geo.attributes.position.array, n0 = P0.length / 3, few = n0 < 800, R = cover.slice, shell = cover.shell && !R ? cover.shell(tails) : null, D = shell ? shutIn(shell) : null, W = few && D && cover.band ? hemOf(cover, shell) : null, hid = new Uint8Array(n0), H = new Array(n0).fill(0);      // H: how high over the hat's edge, or a band's middle
    if (R) for (let i = 0; i < n0; i++) { const a = Math.atan2(P0[i * 3], P0[i * 3 + 2]); H[i] = P0[i * 3 + 1] / k - (R[0](a) + R[1](a)) / 2; }
    else if (D) for (let i = 0; i < n0; i++) {
      const x = P0[i * 3] / k, y = P0[i * 3 + 1] / k - HC[1], z = P0[i * 3 + 2] / k, a = Math.atan2(x, z);
      hid[i] = D[shutAt(x, y, z)]; H[i] = HC[1] + y * (W ? Math.min(1, hemAt(W, a) / Math.sqrt(x * x + z * z)) : 1) - cover.band(a);
    }
    // corners that were not there: each between two that were, [one, other, how far]. It goes by the height at which hair is cut
    const born = []; let between = null, level = 0, F = H, G = null, only = null;      // F: H, or G, how far round from the middle of a cap's opening
    const split = (i, j) => { const a = i < j ? i : j, b = i < j ? j : i, q = a * 65536 + b; let v = between.get(q); if (v === undefined) { const t = (F[a] - level) / (F[a] - F[b]); v = H.length; born.push(a, b, t); H.push(F === H ? level : H[a] + (H[b] - H[a]) * t); if (G) G.push(F === G ? level : G[a] + (G[b] - G[a]) * t); between.set(q, v); } return v; };
    // (lists of whole numbers of the length they need, or little over it: each is a few thousand, and there are up to a dozen of each cut)
    const cutAt = (I) => {
      let n = I.length, m = 0; for (let t = 0; t < I.length; t += 3) { const u = F[I[t]] > level; if (u !== F[I[t + 1]] > level || u !== F[I[t + 2]] > level) n += 6; }
      if (n === I.length) return I; const o = new Uint32Array(n);
      for (let t = 0; t < I.length; t += 3) {
        let a = I[t], b = I[t + 1], c = I[t + 2]; const u = F[a] > level, v = F[b] > level, w = F[c] > level;
        if (u === v && v === w || only && !only(a, b, c)) { o[m++] = a; o[m++] = b; o[m++] = c; continue; }
        if (u === w) { const q = a; a = b; b = c; c = q; } else if (u === v) { const q = c; c = b; b = a; a = q; }      // (a: the one that is alone on its side)
        const p = split(a, b), q = split(a, c); o[m++] = a; o[m++] = p; o[m++] = q; o[m++] = p; o[m++] = b; o[m++] = c; o[m++] = p; o[m++] = c; o[m++] = q;
      }
      return o.subarray(0, m);
    };
    const without = (I, gone) => { const o = new Uint32Array(I.length); let m = 0; for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (!gone(a, b, c)) { o[m++] = a; o[m++] = b; o[m++] = c; } } return o.subarray(0, m); };
    let L = [geo.index.array, CBZ.human.hairMidFlat(geo)].map((I) => without(I, (a, b, c) => hid[a] && hid[b] && hid[c]));
    const half = R ? (R[1](0) - R[0](0)) / 2 : 0, STRIP = 0.045, at = (v, e) => { if (v < n0) return P0[v * 3 + e]; const o = (v - n0) * 3, p = at(born[o], e); return p + (at(born[o + 1], e) - p) * born[o + 2]; };
    for (const at of R ? [half + 0.012, half - 0.004, 0.004 - half, -half - 0.012] : D ? (few ? [STRIP, 0.003, -0.012] : [0.003, -0.012]) : []) { level = at; between = new Map(); L = L.map(cutAt); }
    if (D && few) { const mid = (a, b, c, e) => (at(a, e) + at(b, e) + at(c, e)) / 3 / k - HC[e]; L = L.map((I) => without(I, (a, b, c) => Math.min(H[a], H[b], H[c]) >= STRIP && D[shutAt(mid(a, b, c, 0), mid(a, b, c, 1), mid(a, b, c, 2))])); }
    // (what one sees through a cap's opening lies as close to the scalp as under the cap: in pieces small enough to go round it)
    if (D && cover.gap) {
      const over = (v) => H[v] > 0.0029 && Math.abs(G[v]) < 1.2;
      G = H.map((h, v) => wrapA(Math.atan2(at(v, 0), at(v, 2)) - cover.gap[0])); only = (a, b, c) => over(a) && over(b) && over(c);
      for (const [Y, at] of cover.gap[1]) { F = Y ? H : G; level = at; between = new Map(); L = L.map(cutAt); }
    }
    if (R) { const in_ = (v) => Math.abs(H[v]) < half - 0.0035; L = L.map((I) => without(I, (a, b, c) => in_(a) && in_(b) && in_(c))); }
    const to = new Int32Array(H.length).fill(-1), from = [], g = new THREE.BufferGeometry(); L = L.map((I) => { const o = new Uint16Array(I.length); for (let t = 0; t < I.length; t++) { const v = I[t]; if (to[v] < 0) { to[v] = from.length; from.push(v); } o[t] = to[v]; } return new THREE.BufferAttribute(o, 1); });
    for (const name in geo.attributes) {
      const S = geo.attributes[name], w = S.itemSize, src = S.array, out = new src.constructor(from.length * w), fresh = new Float32Array(born.length / 3 * w), n = n0 * w;
      for (let i = 0, o = 0; i < born.length; i += 3) for (let e = 0; e < w; e++, o++) { const a = born[i] * w + e, b = born[i + 1] * w + e, p = a < n ? src[a] : fresh[a - n], q = b < n ? src[b] : fresh[b - n]; fresh[o] = p + (q - p) * born[i + 2]; }
      for (let i = 0, o = 0; i < from.length; i++) { const f = from[i] * w; for (let e = 0; e < w; e++, o++) out[o] = f < n ? src[f + e] : fresh[f + e - n]; }
      g.setAttribute(name, new THREE.BufferAttribute(out, w, S.normalized));
    }
    // (hair cut close is drawn a millimetre nearer to the eye than it is, world/materials.js, and thin cloth lies closer over it than that: in there it counts as long)
    if (D) { const F = g.attributes.bodyFx.array; for (let i = 0; i < from.length; i++) if (H[from[i]] > 0.0031 || hid[from[i]]) { const o = i * 4 + 2, x = F[o] / 127.5 - 1, y = (F[o + 1] - 128) / 63, l = Math.hypot(x, y); if (l < 0.8) { F[o] = Math.round(127.5 + 127.5 * (l > 0.02 ? x / l : 1) * 0.8); F[o + 1] = Math.round(128 + 63 * (l > 0.02 ? y / l : 0) * 0.8); } } }
    g.setIndex(L[0]); CBZ.human.hairMid(g, L[1]); g._few = few; return g;
  }
  // the hat's inner surface on that side. WIDE: as it stands to the mean head T, which hair is pressed on before it is carried to
  // his face: before the ears the two go apart from one another
  function lidOver(shell, WIDE, T, x, y, z, dx, dy, dz) {
    const s = sphGet(shell, x, y, z, false); if (!WIDE || !(s < Infinity)) return s;
    return s - 0.0024 - 0.0046 * sm01((z + 0.09) / 0.07) - 0.004 * sm01((z - 0.10) / 0.06) - (z > 0 ? Math.max(0, skinAt(WIDE, dx, dy, dz) - skinAt(T, dx, dy, dz)) : 0);
  }
  // which way the upper half of an ear lies
  const earWay = (S) => V.norm([(S.ear.x + S.ear.out) / 2 * S.ux, (S.ear.top - 0.22 * S.ear.h) * UY - HC[1], S.ear.z * S.uz]);
  // (on: the head it is pressed on; own: it goes on to his own face from there)
  function* pressHair(pos, cover, form, k, tails, on, own) {
    const T = FC.solid(on).face, WIDE = own ? FC.solid("+" + form).face : null, S = skullOf(form, on === form);
    const shell = cover.shell ? cover.shell(tails) : null, body = shell ? bodyMap(on) : null, ironed = shell ? S.cloth() : null;
    const e = earWay(S);
    /* HOW FAR HAIR MAY STAND OFF THE SCALP: under the hat what the hat leaves (`room`); below its edge a little more with
       every millimetre, as hair that was pressed flat up there comes out from under a band, not all of it at once in a shelf */
    const flare = (d) => (d <= 0.010 ? 0 : (d - 0.010) * (0.30 + 3.6 * (d - 0.010)));
    const W = shell && cover.band ? hemOf(cover, shell) : null;
    yield;
    for (let i = 0; i < pos.count; i++) {
      if ((i & 255) === 255) yield;
      const x = pos.getX(i) / k, y = pos.getY(i) / k, z = pos.getZ(i) / k;
      const a = Math.atan2(x, z);
      const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (r < 1e-6) continue;
      const d0 = dx / r, d1 = dy / r, d2 = dz / r;
      // (a band is tied round it: in at every height towards the axis, so that none of it lands on the band, and free a finger from its edges)
      if (cover.slice) {
        const q = Math.max(0, cover.slice[0](a) - y, y - cover.slice[1](a)), X = x / S.ux, Z = z / S.uz, h = Math.hypot(X, Z), b = q < 0.09 && h > 1 ? S.rho(Math.atan2(X, Z), y / UY) : 0, room = (0.005 + q * (0.8 + 26 * q)) / UY;
        if (b > 0 && h > b) { const to = (b + room * Math.tanh((h - b) / room)) / h; pos.setXYZ(i, x * to * k, y * k, z * to * k); }
        continue;
      }
      // it lies between `base` and `top`, and what lay over it still does: hair is many layers, and none of them comes out of the hat
      const q = cover.band(a) - y, more = flare(q), least = 0.003 + 0.09 * Math.max(0, q - 0.02), by = sm01((Math.abs(d0) * e[0] + d1 * e[1] + d2 * e[2] - 0.84) / 0.10) * sm01((q + 0.002) / 0.006), below = Math.max(sm01((q - 0.012) / 0.040), by);
      const lid = shell && q > -0.004 && q < 0.13 ? (hemAt(W, a) - 0.003 + (q < 0.02 ? 0.12 * Math.max(0, q) : 0.34 * q - 0.0044)) / Math.max(0.3, Math.hypot(d0, d2)) : 9; let base = 0, top = Infinity;
      if (more < 0.5) {
        base = skinAt(T, d0, d1, d2);
        top = base + (cover.room ? cover.room(a, y) : HA_HAIR) + more;
        // (pulled in along its ray it lands lower, where there may be less room: a strap under a cap's opening)
        if (r > top && cover.room) top = Math.min(top, base + cover.room(a, HC[1] + d1 * top) + more);
        top = Math.max(base + least, Math.min(top, lid));
        // (never in under what is on the head: over an ear, and a finger below the band, not into the hollow behind the ear either)
        if (r > top && body) {
          let skin = sphCell(body, x, y, z), floor = skin + 0.0018;
          if (below > 0) { const o = Math.max(sphGet(ironed, x, y, z, true), sphGet(body, x, y, z, true)); floor = Math.max(floor, Math.min(lerp(lid, Math.max(lid, o + 0.010), by), lerp(floor, o + 0.0045 + 0.006 * by, below))); if (r > o) skin = Math.max(skin, o); }
          if (floor > top) { top = Math.min(r, floor); base = Math.max(base, Math.min(skin, top - 0.0015)); }
        }
      }
      if (shell) {
        // the guarantee: whatever the band says, no hair beyond the hat's own inner surface (a bill's sides over the temples, a
        // reversed bill over long hair, a neck curtain over a ponytail)
        const s = lidOver(shell, WIDE, T, x, y, z, d0, d1, d2);
        if (s < Infinity && Math.min(r, top) > s - HAIR_M) {
          // (over its edge it stays in it, even where an ear stands out further than the hat does)
          const b = sphGet(body, x, y, z, true); top = b > s && cover.band && y > cover.band(a) + 0.002 ? Math.min(s - 0.0006, Math.max(s - HAIR_M, (base || skinAt(T, d0, d1, d2)) + 0.0030)) : Math.max(s - HAIR_M, Math.min(b + 0.0005, (s + b) * 0.5)); base = Math.min(base || b, top - 0.001);
          // (at its edge not deeper than the skin, which would show under the band: a hat stands farther off that than this on any face)
          if (cover.band && y < cover.band(a) + 0.02) { const q = skinAt(T, d0, d1, d2); if (top < q + 0.0022) { top = q + 0.0022; base = q + 0.0010; } }
        }
      }
      if (!(top < Infinity) || r <= base) continue;
      const nr = base + (top - base) * Math.tanh((r - base) / (top - base));
      pos.setXYZ(i, (HC[0] + d0 * nr) * k, (HC[1] + d1 * nr) * k, (HC[2] + d2 * nr) * k);
    }
    pos.needsUpdate = true;
  }
  // hair pressed this thin would cut through the skin between two of its corners, or let the rim of an ear out: up with them, as far as the hat lets them
  function* offSkin(g, pos, cover, form, k, tails, on, own) {
    const T = FC.solid(on).face, body = bodyMap(on), e = earWay(skullOf(form, on === form)), WIDE = own ? FC.solid("+" + form).face : null, OUT = !own && on === form && cover.band ? FC.solid("+" + form).face : null, shell = cover.shell ? cover.shell(tails) : null, n = pos.count, P = new Float32Array(n * 3), up = new Float32Array(n), low = new Uint8Array(n), was = g.attributes.position.array;
    for (let i = 0; i < n; i++) { const x = P[i * 3] = pos.getX(i) / k - HC[0], y = P[i * 3 + 1] = pos.getY(i) / k - HC[1], z = P[i * 3 + 2] = pos.getZ(i) / k - HC[2], r = Math.sqrt(x * x + y * y + z * z); low[i] = (Math.abs(x) * e[0] + y * e[1] + z * e[2]) / r > 0.90 ? 2 : r - skinAt(T, x / r, y / r, z / r) < 0.012 ? 1 : 0; }
    const see = (a, b, c, u, v, w) => {
      const x = P[a * 3] * u + P[b * 3] * v + P[c * 3] * w, y = P[a * 3 + 1] * u + P[b * 3 + 1] * v + P[c * 3 + 1] * w, z = P[a * 3 + 2] * u + P[b * 3 + 2] * v + P[c * 3 + 2] * w, r = Math.sqrt(x * x + y * y + z * z); let q = skinAt(OUT && y + HC[1] < cover.band(Math.atan2(x, z)) ? OUT : T, x / r, y / r, z / r) + 0.0026 - r;
      // (what lay over an ear still does; what is tied back behind it stays there)
      if (low[a] > 1 || low[b] > 1 || low[c] > 1) { const o = sphGet(body, x + HC[0], y + HC[1], z + HC[2], true) + 0.0055 - r; if (o < 0.026 && o > q) { const a3 = a * 3, b3 = b * 3, c3 = c * 3; if (Math.hypot((was[a3] * u + was[b3] * v + was[c3] * w) / k - HC[0], (was[a3 + 1] * u + was[b3 + 1] * v + was[c3 + 1] * w) / k - HC[1], (was[a3 + 2] * u + was[b3 + 2] * v + was[c3 + 2] * w) / k - HC[2]) > r + o - 0.0055) q = o; } }
      if (q > 0 && q < 0.03) { if (q > up[a]) up[a] = q; if (q > up[b]) up[b] = q; if (q > up[c]) up[c] = q; }
    };
    // (an ear's rim is a narrow thing: over it every corner, and a long triangle every four millimetres. The middle list has most of the
    //  near one's triangles again)
    for (let i = 0; i < n; i++) if (low[i] > 1) see(i, i, i, 1, 0, 0);
    yield;
    const near = g.index.array, mid = g._cbzMid.index.array, first = new Int32Array(n).fill(-1), next = new Int32Array((near.length + mid.length) / 3), corner = (q) => (q < near.length ? near[q] : mid[q - near.length]), apart = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
    for (let list = 0; list < 2; list++) for (let t = 0, I = list ? mid : near, T0 = list ? near.length : 0; t < I.length; t += 3) {
      if (t % 768 === 765) yield;
      const a = I[t], b = I[t + 1], c = I[t + 2], me = (T0 + t) / 3; if (low[a] + low[b] + low[c] < 2) continue;
      // (done: those that begin at one corner hang in a chain on it)
      let had = first[a]; while (had >= 0 && !(corner(had * 3 + 1) === b && corner(had * 3 + 2) === c)) had = next[had]; if (had >= 0) continue; next[me] = first[a]; first[a] = me;
      if (a < b) see(a, b, b, 0.5, 0.5, 0); if (b < c) see(b, c, c, 0.5, 0.5, 0); if (c < a) see(c, a, a, 0.5, 0.5, 0); see(a, b, c, 1 / 3, 1 / 3, 1 / 3);      // (every edge once: its other triangle runs along it the other way)
      if (low[a] < 2 && low[b] < 2 && low[c] < 2) continue;
      // (from its shortest side to its far corner)
      const ab = apart(a, b), bc = apart(b, c), ca = apart(c, a), side = ab <= bc && ab <= ca ? 0 : bc <= ca ? 1 : 2, o0 = side ? side > 1 ? c : b : a, o1 = side ? side > 1 ? a : c : b, o2 = side ? side > 1 ? b : a : c, wide = Math.sqrt(Math.min(ab, bc, ca)), m = Math.min(7, Math.ceil(Math.sqrt(Math.max(ab, bc, ca)) / 0.011)); if (m < 3) continue;
      for (let v = 1; v < m; v++) { const f = v / m, w = Math.ceil(wide * (1 - f) / 0.011); for (let u = 0; u <= w; u++) see(o0, o1, o2, (1 - f) * (1 - u / w), (1 - f) * u / w, f); }
    }
    // (nor out through the hat between two corners, where it goes in again over its band: down with the one that stands higher)
    const down = new Float32Array(n), high = (i) => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], r = Math.sqrt(x * x + y * y + z * z); return r - skinAt(T, x / r, y / r, z / r); };
    if (shell && cover.band) for (let t = 0, I = g.index.array; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + (e + 1) % 3]; if (a > b || (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 < 4e-4) continue;
      for (let f = 0.25; f < 0.8; f += 0.25) {
        const x = lerp(P[a * 3], P[b * 3], f), y = lerp(P[a * 3 + 1], P[b * 3 + 1], f), z = lerp(P[a * 3 + 2], P[b * 3 + 2], f), r = Math.sqrt(x * x + y * y + z * z);
        if (!(r > sphGet(shell, x + HC[0], y + HC[1], z + HC[2], false) - 0.018) || y + HC[1] < cover.band(Math.atan2(x, z)) + 0.012) continue;
        const s = lidOver(shell, WIDE, T, x + HC[0], y + HC[1], z + HC[2], x / r, y / r, z / r); if (!(r > s - 0.0012)) continue;
        const A = high(a) > high(b), i = A ? a : b, q = (r - s + 0.0012) / (A ? 1 - f : f); if (q > down[i]) down[i] = q;
      }
    }
    for (let i = 0; i < n; i++) if (up[i] > 0 || down[i] > 0) {
      const o = i * 3, r = Math.sqrt(P[o] * P[o] + P[o + 1] * P[o + 1] + P[o + 2] * P[o + 2]), d0 = P[o] / r, d1 = P[o + 1] / r, d2 = P[o + 2] / r; let to = r + up[i];
      if (down[i] > 0) { const q = Math.max(Math.min(r, skinAt(T, d0, d1, d2) + 0.0026), r - down[i]); pos.setXYZ(i, (HC[0] + d0 * q) * k, (HC[1] + d1 * q) * k, (HC[2] + d2 * q) * k); continue; }
      // (over an ear that stands out further than the hat's edge above it, it goes with the ear)
      if (shell && !(low[i] > 1 && cover.band && P[o + 1] + HC[1] < cover.band(Math.atan2(P[o], P[o + 2])) - 0.008 && sphCell(shell, P[o] + HC[0], P[o + 1] + HC[1] - 0.006, P[o + 2] + HC[2]) === Infinity)) { const s = lidOver(shell, WIDE, T, P[o] + HC[0], P[o + 1] + HC[1], P[o + 2] + HC[2], d0, d1, d2); if (s < Infinity) to = Math.max(r, Math.min(to, Math.max(s - 0.0004 - 0.0031 * sm01((P[o + 2] + HC[2] - 0.02) / 0.08), g._few ? 0 : skinAt(T, d0, d1, d2) + 0.0030))); }
      pos.setXYZ(i, (HC[0] + d0 * to) * k, (HC[1] + d1 * to) * k, (HC[2] + d2 * to) * k);
    }
  }
  // pressed hair on his own face: the temples it lies on are his
  const HAIR_UNIT = new WeakMap();
  function hairOnFace(rig, geo, cover, form, k, tails) {
    const R = rig.faceRest, own = R && R.id != null && R.near && !R.mid ? rig.head && rig.head.geometry && rig.head.geometry._cbzFace : null; if (!own) return compressHair(geo, cover, form, k, tails, true);
    const U = geo._cbzSize, g = compressHair(U ? U.geo : geo, cover, form, U ? 1 : k, tails, false);
    return own.get("hair" + g.uuid + "|" + k.toFixed(4), () => {
      let u = g; if (!U && Math.abs(k - 1) > 1e-6) { u = HAIR_UNIT.get(g); if (!u) { u = g.clone(); u.attributes.position.array.forEach((v, i, a) => { a[i] = v / k; }); HAIR_UNIT.set(g, u); } }
      const o = FC.carry(u, form, R.id, false, 26), P = o.attributes.position.array; if (k !== 1) for (let i = 0; i < P.length; i++) P[i] *= k;
      for (const n in g.attributes) if (n !== "position") o.setAttribute(n, g.attributes[n]);
      o.setIndex(g.index); FC.bounds(o); o._cbzFrom = g;
      if (g._cbzMid && CBZ.human.hairMid) CBZ.human.hairMid(o, g._cbzMid.index);
      return o;
    });
  }
  /* character.js keeps each hair mesh's near/far pair in userData.hairLods
     (the near one with its middle tier) and its wearHair swaps between them. Under a hat
     this REPLACES the pair with compressed versions (keeping the originals
     in hairLods0) and puts the right one on now; taking the hat off puts the
     originals back. */
  function hairPair(m, styleOverride) {
    const ud = m.userData;
    if (!ud.hairLods0) ud.hairLods0 = ud.hairLods || { near: m.geometry, far: m.geometry };
    const hairFn = CBZ.human && CBZ.human.geometry && CBZ.human.geometry.hair;
    if (styleOverride === "short" && ud.hairCoils) styleOverride = "short+";
    if (styleOverride && hairFn && ud.hairS > 0) {
      try { return { near: hairFn(styleOverride, ud.hairS, false, ud.hairYoke), far: hairFn(styleOverride, ud.hairS, true, ud.hairYoke) }; } catch (e) { if (CBZ.cutAsked && CBZ.cutAsked()) throw e; }
    }
    return ud.hairLods0;
  }
  // styles that hang or stand off the scalp: the hanging tails of a cloth go behind them
  const styled = (id) => (CBZ.human && CBZ.human.hairInfo ? CBZ.human.hairInfo(id) : {});
  // and what they are under a cloth that is tied down over all of them (cover.ties): rows, short curls, or gathered up
  const TIED = { locs: "cornrows", braids: "cornrows", afro: "curly", curls: "curly" };
  // hide / show a mesh for the hat without fighting the NPC detail LOD, which
  // re-shows its members unless they carry _cbzDetailSuppressed
  function hwHide(m, on) {
    const ud = m.userData;
    if (on) { if (!ud._hwHid) { ud._hwHid = true; ud._hwSup = !!ud._cbzDetailSuppressed; } ud._cbzDetailSuppressed = true; m.visible = false; }
    else if (ud._hwHid) { ud._hwHid = false; ud._cbzDetailSuppressed = ud._hwSup; delete ud._hwSup; m.visible = true; }
  }
  /* Everything on the head that a hat changes: the hair (compressed under the
     crown and clamped under the hat's real inner surface at BOTH LODs, or
     hidden), the beard under a face veil, and the hanging tails of a bandana
     or headband (they fall behind long hair, not through it). */
  // (ahead: the hair for that distance is pressed and kept, nothing on him changes)
  // (next: ..under a hat he is about to be given)
  function fitHair(rig, ahead, next) {
    const st = rig._hw, S = rig.skinSlots || {}, hair = S.hair || [];
    const act = next || st && st.active, hidden = st && st.hidden && Object.keys(st.hidden).length;
    const cover = act && !hidden ? act.cover : null;
    const form = rig.headForm || "m";
    const k = ((rig.profile && rig.profile.headSize) || 0.6) / 0.6;
    const far = !!(ahead !== undefined ? ahead : st && st.lod);
    // the cover of each LOD's own geometry: near hair under the near hat, far under far
    const hide = !!(cover && cover.hide);
    // (the cut it is under this hat, if not his own. An afro stands through any crown, and so does what is tied up high)
    const worn = (id) => { const s = styled(id); return !cover || cover.slice ? null : cover.ties && s.long ? TIED[id] || "bun" : s.hat; };
    let longShown = false;
    if (!hide && !(cover && cover.ties)) for (const m of hair) if (m && m.isMesh) { const id = m.userData.hairStyle, w = worn(id); if (styled(id).long && !(w && !styled(w).long && w !== "knot")) longShown = true; }
    for (let i = 0; i < hair.length; i++) {
      const m = hair[i];
      if (!m || !m.isMesh) continue;
      const ud = m.userData;
      if (ahead === undefined) hwHide(m, hide);
      if (hide) continue;
      if (!cover && !ud.hairLods0) continue;                 // never touched, nothing to undo
      const base = hairPair(m, worn(ud.hairStyle));
      // Only the LOD on screen is compressed: character.js's setHairLod always
      // goes through headwear.setLod -> fitHair first, which fills the other
      // slot for real before it is ever shown (the hat's far geometry is not
      // even built for a body that never leaves the near tier).
      let pair = base;
      if (cover) {
        const E = geometry(act.kind, form, act.variant, far ? 1 : 0, act.beard) || {}, cv = E.cover || cover;
        const own = !far && rig.faceRest && rig.faceRest.near && !rig.faceRest.mid, g = own ? hairOnFace(rig, base.near, cv, form, k, !longShown) : compressHair(far ? base.far : base.near, cv, form, k, !longShown, E.faced === "*" ? 2 : 1);
        // (far, whatever fits is drawn as one)
        if (CBZ.bodyKin && far) CBZ.bodyKin(g, "hair " + ud.hairStyle + " far");
        pair = far ? { near: base.near, far: g } : { near: g, far: base.far };
      }
      if (ahead !== undefined) continue;
      ud.hairLods = pair; if (!far) { const g = pair.near; if (!g._cbzFace) ud.hairCrowd = g; }      // (what he goes back to when you look away: character.js geoSee)
      m.geometry = far ? pair.far : (rig._hairMid && pair.near._cbzMid) || pair.near;
    }
    if (ahead !== undefined) return;
    const beard = S.beard || [];
    for (let i = 0; i < beard.length; i++) if (beard[i] && beard[i].isMesh) hwHide(beard[i], !!(cover && cover.hideBeard));
    if (beard.length && CBZ.human.beardFit) CBZ.human.beardFit(rig);
    if (act) { act.tucked = longShown; for (const m of act.meshes) if (m.userData.hatRole === "tail") m.visible = !longShown; }
  }

  /* ---- WEARING --------------------------------------------------------- */
  let SEQ = 0;
  // shop: the hat the player chose to wear. Under any uniform / role hat (a
  // cop in his peaked cap stays a cop), over the gang rag (the chosen hat is
  // the look; the rag is the default when there is none).
  const PRIO = { armor: 4, warlord: 3, warlordKit: 3, outfit: 2, role: 2, beach: 2, player: 2, shop: 1.5, bandana: 1 };
  function detachLayer(L) { if (L && L.group && L.group.parent) L.group.parent.remove(L.group); }
  function syncCapSlot(rig) {
    // skinSlots.cap = the meshes of the ROLE headwear (outfit/player/beach
    // layer) — the array other systems hold a reference to, edited in place
    const s = rig.skinSlots;
    if (!s) return;
    const arr = s.cap || (s.cap = []);
    arr.length = 0;
    const st = rig._hw;
    if (!st) return;
    for (const o of ["outfit", "player", "beach", "role"]) {
      const L = st.layers[o];
      if (L) for (const m of L.meshes) arr.push(m);
    }
  }
  function resolve(rig) {
    const st = rig._hw;
    if (!st) return;
    let best = null;
    for (const o in st.layers) {
      const L = st.layers[o];
      // the higher owner wins; between equals, the one put on last
      if (!best || L.prio > best.prio || (L.prio === best.prio && L.seq > best.seq)) best = L;
    }
    st.active = best;
    const hidden = st.hidden && Object.keys(st.hidden).length > 0;
    for (const o in st.layers) {
      const L = st.layers[o];
      L.group.visible = L === best && !hidden;
    }
    faceMoves(rig); shadeFace(rig);
    fitHair(rig);
    if (rig._ew && CBZ.eyewear) CBZ.eyewear.faceDress(rig);        // (a strap lies on what is on his head)
  }
  // the style of beard a rig wears (character.js faceRest.beard)
  const beardOf = (rig) => (rig && rig.faceRest && rig.faceRest.beard) || null;
  function wear(rig, kind, opts) {
    if (!rig) return null;
    opts = opts || {};
    const owner = opts.owner || "outfit";
    const st = rig._hw || (rig._hw = { layers: Object.create(null), active: null, lod: rig._hairLod >= 2 ? 1 : 0, hidden: null });
    const prev = st.layers[owner];
    const k = kind ? canon(kind) : null;
    if (!k) {
      if (prev) { detachLayer(prev); delete st.layers[owner]; syncCapSlot(rig); resolve(rig); }
      return null;
    }
    const variant = opts.variant != null ? opts.variant : (opts.backward ? "back" : (VARIANT_OF[kind] || ""));
    const key = k + "|" + variant;
    const host = rig.neck;
    if (!host) return null;
    if (prev && prev.key === key) {
      prev.seq = ++SEQ;
      if (prev.color !== opts.color || prev.accent !== opts.accent || prev.metal !== opts.metal) {
        prev.color = opts.color; prev.accent = opts.accent; prev.metal = opts.metal;
        const was = geometry(k, rig.headForm || "m", variant, st.lod, prev.beard); if (was) redress(rig, prev, was, st.lod);
      }
      resolve(rig);
      return prev.group;
    }
    const form = rig.headForm || "m", beard = beardOf(rig);
    const entry = geometry(k, form, variant, st.lod, beard);
    if (!entry) return null;
    // (dressed in pieces, his hair is pressed for it before he has it on: he keeps what he wears until all of it is there)
    if (CBZ.cutFirst && CBZ.cutAsked && CBZ.cutAsked()) fitHair(rig, st.lod, { kind: k, variant: variant, beard: beard, cover: entry.cover });
    if (prev) detachLayer(prev);
    const hs = (rig.profile && rig.profile.headSize) || 0.6;
    const group = new THREE.Group();
    group.name = "headwear-" + k;
    group.scale.setScalar(hs / 0.6);
    group.userData.headwear = k;
    const meshes = makeMeshes(group, entry, opts, st.lod, rig);
    host.add(group);
    st.layers[owner] = { owner, kind: k, variant, key, group, meshes, cover: entry.cover, beard: beard, prio: PRIO[owner] != null ? PRIO[owner] : 2,
      color: opts.color, accent: opts.accent, metal: opts.metal, seq: ++SEQ };
    syncCapSlot(rig);
    resolve(rig);
    return group;
  }
  function setHidden(rig, why, on) {
    if (!rig) return;
    const st = rig._hw || (rig._hw = { layers: Object.create(null), active: null, lod: rig._hairLod >= 2 ? 1 : 0, hidden: null });
    st.hidden = st.hidden || {};
    if (on) st.hidden[why] = true; else delete st.hidden[why];
    resolve(rig);
  }
  /* CUT BEFORE HE PUTS IT ON (character.js lodReady, which asks here): the hat of the other distance, and the hair pressed under
     it, `ms` of them a call. It was one step, 35 ms and more, the first time a kind of hat came near on a kind of head.
     -> true when all of it lies ready */
  const COMING = new Map(), FITTED = new WeakMap(); let pressing = null, pressN = 0;
  function lodReady(rig, lod, ms) {
    const st = rig && rig._hw; lod = lod >= 2 ? 1 : 0;
    if (!st || st.lod === lod) return true;
    const form = rig.headForm || "m", t = performance.now();
    for (const o in st.layers) {
      const L = st.layers[o], key = keyOf(L.kind, form, L.variant, lod, L.beard); if (CACHE[key]) continue;
      if (!(ms > 0)) return false;
      let it = COMING.get(key); if (!it) COMING.set(key, it = geometrySteps(L.kind, form, L.variant, lod, L.beard));
      for (;;) { if (it.next().done) { COMING.delete(key); break; } if (performance.now() - t >= ms) return false; }
    }
    if (FITTED.get(rig) === lod || !st.active || !rig.skinSlots) return true;
    // (pressed and kept: putting it on finds it. What is missing for it is cut a pause at a time, whoever's head the next call is for)
    for (;;) {
      if (performance.now() - t >= ms) return false;
      if (!pressing) { const f = CBZ.charTry(() => fitHair(rig, lod)); if (!f || ++pressN > 60) { pressN = 0; if (f) fitHair(rig, lod); FITTED.set(rig, lod); return performance.now() - t < ms; } pressing = f.steps ? f.steps() : (function* () { f(); })(); continue; }
      if (pressing.next().done) pressing = null;
    }
  }
  function setLod(rig, lod) {
    const st = rig && rig._hw;
    lod = lod >= 2 ? 1 : 0;              // the body's LOD: 1 near, 2 far
    if (!st || st.lod === lod) return;
    st.lod = lod; FITTED.delete(rig);
    const form = rig.headForm || "m";
    for (const o in st.layers) {
      const L = st.layers[o], entry = geometry(L.kind, form, L.variant, lod, L.beard);
      if (!entry) continue;
      redress(rig, L, entry, lod);
    }
    faceMoves(rig);
    fitHair(rig);
  }
  function worn(rig) { const st = rig && rig._hw; return st && st.active ? st.active.kind : null; }

  let _liner = null;
  const linerGeo = () => _liner || (_liner = Object.assign(new THREE.SphereGeometry(1, 16, 12), { _shared: true }));
  // a standalone hat for props, racks and vehicle dummies (adult 0.60 head frame)
  function build(kind, opts) {
    opts = opts || {};
    const entry = geometry(kind, opts.form || "m", opts.variant || "", opts.lod || 0);
    if (!entry) return null;
    const g = new THREE.Group();
    g.name = "headwear-" + entry.kind;
    makeMeshes(g, entry, opts, opts.lod ? 1 : 0);
    // a prop full-face lid (a dummy rider) has no head inside to see through
    // the visor: fill it with the dark padded liner
    if (entry.kind === "moto" || entry.kind === "race") {
      const m = new THREE.Mesh(linerGeo(), CBZ.cmat(0x0b0c0e));
      m.name = "hat-liner"; m.position.set(0, 0.29, 0.015); m.scale.set(0.36, 0.38, 0.40);
      g.add(m);
    }
    return g;
  }

  /* ---- ROLE -> KIND: one table, so the same job always wears the same hat */
  const ROLE_KIND = [
    [/swat|tactical|counter.?sniper|breach/i, "ballistic"],
    [/riot/i, "riot"],
    [/soldier|army|infantry|marine|troop|militia|recruit/i, "milcap"],
    [/sheriff|deputy|ranger|trooper|warden'?s? deputy/i, "campaign"],
    [/construction|builder|hardhat|roadwork|quarry|miner|site/i, "hardhat"],
    [/pilot|captain|first officer|aviator|mariner|skipper|officer's|admiral/i, "peaked:captain"],
    [/chauffeur|limo|driver/i, "peaked:chauffeur"],
    [/police|cop|officer|patrol|guard|warden|corrections|security/i, "peaked:police"],
    [/lifeguard|fisher|angler/i, "bucket"],
    [/hunter|pit ?crew|marshal|ground ?crew|airside|delivery|courier|mechanic|farmer/i, "ballcap"],
    [/cowboy|rancher|wrangler/i, "cowboy"],
    [/biker|rider|motorcycl/i, "moto"],
    [/racer|race driver|nascar|f1/i, "race"],
    [/jockey/i, "jockey"],
  ];
  function kindFor(text) {
    if (!text) return null;
    for (const [re, k] of ROLE_KIND) if (re.test(text)) return k;
    return null;
  }
  // "peaked:police" -> { kind, variant }
  function parseKind(s) {
    if (!s) return { kind: null, variant: "" };
    const i = s.indexOf(":");
    return i < 0 ? { kind: s, variant: "" } : { kind: s.slice(0, i), variant: s.slice(i + 1) };
  }

  CBZ.headwear = {
    clothMaterial: () => clothMat(0xffffff, false, "bucket"),
    beardUnder,
    kinds: Object.keys(BUILDERS),
    wear: function (rig, kind, opts) {
      if (typeof kind === "string" && kind.indexOf(":") > 0) {
        const pk = parseKind(kind);
        opts = Object.assign({}, opts || {}, { variant: (opts && opts.variant) || pk.variant });
        kind = pk.kind;
      }
      return wear(rig, kind, opts);
    },
    // the shape of the hat this body would be given, made with pauses (then `wear` finds it)
    steps: function* (rig, kind, opts) {
      let variant = opts && opts.variant;
      if (typeof kind === "string" && kind.indexOf(":") > 0) { const pk = parseKind(kind); variant = variant || pk.variant; kind = pk.kind; }
      if (!rig || !kind || !canon(kind)) return;
      yield* geometrySteps(canon(kind), rig.headForm || "m", variant != null ? variant : VARIANT_OF[kind] || "", rig._hw ? rig._hw.lod : rig._hairLod >= 2 ? 1 : 0, beardOf(rig));
    },
    /* AHEAD OF NEED, with pauses: hats [kind, variant] near and far, for a man's head and a woman's, and the inner
       surface hair is pressed under. Whoever is then given one is given it whole, in the step he is dressed. */
    ahead: function* (list) {
      for (const h of list) for (const f of ["m", "f"]) for (const lod of [1, 0]) {
        const e = yield* geometrySteps(canon(h[0]), f, h[1] || "", lod); yield;
        if (e && e.cover && e.cover.shell && !e.cover.hide) { e.cover.shell(false); yield; }
      }
    },
    // `build`, its shape cut with pauses
    buildSteps: function* (kind, opts) { yield* geometrySteps(canon(kind), (opts && opts.form) || "m", (opts && opts.variant) || "", (opts && opts.lod) || 0); return build(kind, opts); },
    setHidden, setLod, faceDress, lodReady, worn, build, kindFor, parseKind, canon,
    geometry, compressHair, fitHair,
    // his far hat on the crowd's head `id`, as shapes and the colours to paint them, for whoever writes a person into one mesh
    // (city/vehicles.js occGeo): { cover, parts: [{ geo, hex }] }, `cover` what compressHair presses hair under
    plain: function (kind, form, variant, o, id) {
      const e = geometry(kind, form, variant, 1), R = { faceRest: { id: id, v2: true, near: true, mid: true } }; if (!e) return null; o = o || {};
      return { cover: e.cover, parts: drawList(e, 1).map((d) => ({ geo: onFace(R, e, d, baked(e, d, o, 1), 1), hex: SEE_THROUGH[d.role] || d.role === "accent2" ? 0x151a22 : d.how === "both" ? 0xffffff : roleHex(e.kind, d.how === "own" ? "main" : d.role, o) })) };
    },
    // is something of what he wears on his head that way, seen from its middle (x, y, z in the head's units)?
    covers: function (rig, x, y, z) { const L = rig._hw && rig._hw.active, s = L && L.group.visible && L.cover && L.cover.shell && L.cover.shell(false); return !!s && sphCell(s, x, y, z) < Infinity; },
    // for tools/headwear-check.mjs
    _fit: { HC, skull: skullOf, body: bodyMap },
  };
})();
