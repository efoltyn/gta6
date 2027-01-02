/* ============================================================
   city/facades/house_parts.js — THE HOUSE PARTS: one carpentry for every
   domestic grammar (brickhouse, queenanne, victorian, ranch, spanish, manor,
   plantation, romanvilla, techhouse, machiya, greekrev, adobe, desertmod).

   WHY ONE FILE. The thirteen house grammars used to carry thirteen private
   copies of the same five things — a roof, an eave, a window surround, a
   porch, a chimney — each solved differently and each wrong in its own way:
   porch decks laid through the door carve (a notch cut out of the deck in
   front of every front door), roofs that were a stack of lids with no eave,
   no fascia and no soffit, window "surrounds" that were boxes painted over the
   wall with the real window somewhere else, a frieze band of the shell's own
   colour between the windows and the roof. A style is a set of PROPORTIONS
   and MATERIALS. The carpentry that turns those into boxes is the same for a
   Georgian and a ranch, so it lives here once and the grammars only say what
   they are.

   WHAT THE HOST GIVES US (city/facade_kit.js contract): ctx in, emitter calls
   out. Straight members are axis-aligned boxes through ctx.lbox, merged per
   colour; the host reads its windows off them. What a box cannot be (a roof
   slope, a barge board, a gutter, a downpipe, a hip) is drawn where the host
   really builds (H.free: city/buildings.js, not the dry runs that only
   measure): into ONE vertex-coloured mesh a house (H.mesh), and what covers
   the walls and the roof into the street's one pool of surfaces
   (city/facades/house_skin.js). Everywhere else the same roof is its stack of
   courses, one box each, which is also what the crown is measured by.

   THE RULES THESE PARTS KEEP (each one is a bug that used to ship):
     • EVERYTHING GOES THROUGH ctx.lbox. dressFacade's door carve wraps dbox
       only; it cuts every box on the entrance face that crosses a 1.9 m x
       2.4 m window round the door down to its stubs — a porch deck, a step,
       the skin beside the door. These parts leave the doorway open
       themselves (H.doorHole), so nothing needs carving.
     • WINDOWS ARE HOLES. The host reads the openings off where the grammar
       LEFT THE WALL OPEN (FO.scan) and builds a real framed window there. So
       a wall is a SKIN with holes (H.skin, cut with FO.solidRects), the trim
       stands round the hole, never in it, and every storey of every face is
       given enough window that the host's "clad solid" fallback never cuts a
       window of its own through a chimney (H.need).
     • THE PARAPET IS BURIED. The shell always builds a 0.55-1.05 m parapet
       and an 8 cm coping round the roof. A pitched roof's eave base is solved
       from it (H.eaveBase) so the coping is inside the roof mass and the
       soffit sits right on the wall: no frieze band, no coping ledge.
     • NO SHARED PLANES. Trim stands 1-3 cm off the skin it rides, a casing
       stops 1.5 cm short of the reveal, a gable core stands 11 cm proud (past
       the coping). Same-normal faces never lie in one plane.
     • DEPTH STAYS ON THE LOT. Nothing reaches more than its part says
       (eave <= 0.75, porch depth from the caller); facadeReach measures it
       and the host sizes the shell to fit.
     • DETERMINISM: variation only through ctx.hash.

   Faces: 0 = -z, 1 = +z, 2 = -x, 3 = +x. A face box is given in face terms:
   t along the face (local x on 0/1, local z on 2/3), y up, o out from the
   wall's outer plane (o < 0 is inside the wall).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function shade(hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0));
    const g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0));
    const b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  }
  function mix(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return ((((ar + (br - ar) * t) | 0) << 16) | (((ag + (bg - ag) * t) | 0) << 8) | ((ab + (bb - ab) * t) | 0));
  }

  // [a0,a1]x[y0,y1] minus holes, as rects. facade_openings.js has the real one
  // (a grid over the hole edges, runs merged); this is its fallback.
  function solidRects(a0, a1, y0, y1, hs) {
    const FO = CBZ.facadeOpenings;
    if (FO && FO.solidRects) return FO.solidRects(a0, a1, y0, y1, hs);
    const mine = hs.filter(function (h) { return h.a1 > a0 && h.a0 < a1 && h.y1 > y0 && h.y0 < y1; });
    if (!mine.length) return [[a0, a1, y0, y1]];
    const xs = [a0, a1];
    for (const h of mine) xs.push(Math.max(a0, h.a0), Math.min(a1, h.a1));
    xs.sort(function (p, q) { return p - q; });
    const out = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const u0 = xs[i], u1 = xs[i + 1];
      if (u1 - u0 < 0.004) continue;
      const um = (u0 + u1) / 2;
      const cut = mine.filter(function (h) { return um > h.a0 && um < h.a1; }).map(function (h) { return [h.y0, h.y1]; });
      cut.sort(function (p, q) { return p[0] - q[0]; });
      let y = y0;
      for (const c of cut) { if (c[0] > y) out.push([u0, u1, y, Math.min(c[0], y1)]); y = Math.max(y, c[1]); }
      if (y < y1) out.push([u0, u1, y, y1]);
    }
    return out;
  }

  // 1-D: [a0,a1] minus the intervals in `cuts` ([[c0,c1]])
  function spans(a0, a1, cuts) {
    let out = [[a0, a1]];
    for (const c of cuts) {
      const nx = [];
      for (const r of out) {
        if (c[1] <= r[0] || c[0] >= r[1]) { nx.push(r); continue; }
        if (c[0] > r[0]) nx.push([r[0], c[0]]);
        if (c[1] < r[1]) nx.push([c[1], r[1]]);
      }
      out = nx;
    }
    return out.filter(function (r) { return r[1] - r[0] > 0.03; });
  }

  // how far a colour reads as fired clay
  function roofMat(o) {
    if (o.mat) return o.mat;
    const c = o.roof, r = (c >> 16) & 255, b = c & 255;
    return r > 120 && r - b > 52 ? "tile" : "slate";
  }

  /* THE FREE MESH: quads and polygons in building-local metres, one colour a
     corner, one mesh a house. at() gives the corner; the winding is set from
     the way the face has to look. lite (a phone): the edges of a board under HAIR are
     left out, so a board keeps its front and loses its edge, and what is round
     is round enough. */
  const HAIR = 0.055;
  /* what of a flat piece lies on this side of the neighbours' walls: beside = how far from the middle the ground to z-, z+, x- and x+
     is ours (1e4: nobody there). Two houses that share a wall laid their belts round its end into each other, face in face. */
  function within(pts, beside) {
    if (!beside) return pts;
    for (let s = 0; s < 4 && pts.length > 2; s++) {
      const L = beside[s], a = s < 2 ? 2 : 0, g = s & 1 ? 1 : -1;
      if (L > 9e3 || !pts.some(function (p) { return p[a] * g > L + 1e-4; })) continue;
      const q = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], n = pts[(i + 1) % pts.length], u = p[a] * g - L, v = n[a] * g - L;
        if (u <= 0) q.push(p);
        if (u < 0 && v > 0 || u > 0 && v < 0) { const t = u / (u - v); q.push(p.map(function (c, k) { return k === a ? L * g : c + (n[k] - c) * t; })); }
      }
      pts = q;
    }
    return pts;
  }
  /* DRESSED STONE. What a grammar calls "stone" (F.faced(ctx, colour, "stone")) among these pieces is drawn by core/wallskin.js: lintels and
     sills each one stone, what is longer butted end to end. The same corners, in a mesh of their own till the house is merged with its
     neighbours (core/batch.js: a mesh says what it is made of). An upright piece leans the normals of its corners LEAN to its upper and its
     lower edge: that is how the material knows where the edges are, and it stands them up again. */
  const LEAN = 0.25, LONG = 2.4;
  function Mesh3(lite, beside, stone) {
    const Row = CBZ.Row, D = Float64Array, P = new Row(D), N = new Row(D), C = new Row(Float32Array), X = new Row(Uint32Array), R = [];      // (R: the boxes, and the sheets that are no box's, for apart)
    const K = new Row(Uint8Array), E = new Row(D), kinds = new Set();                     // (a corner's material, 0 paint; how far up its stone it is, -1..1; the materials there are)
    let boxed = false;
    const grade = function (h) { return CBZ.cityGradeHex ? CBZ.cityGradeHex(h) : h; };
    const M = { count: function () { return X.length / 3; } };
    // pts: a convex polygon; n: roughly the way it faces; k: a shade a corner, or one, or none
    M.poly = function (pts, n, col, k) {
      if (beside) { const each = Array.isArray(k); pts = within(each ? pts.map(function (p, i) { return [p[0], p[1], p[2], k[i]]; }) : pts, beside); if (each) k = pts.map(function (p) { return p[3]; }); }
      if (pts.length < 3) return null;
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
      }
      const L = Math.hypot(nx, ny, nz);
      if (!(L > (lite ? 0.006 : 1e-6))) return null;
      const flip = nx * n[0] + ny * n[1] + nz * n[2] < 0 ? -1 : 1, g = grade(col);
      nx *= flip / L; ny *= flip / L; nz *= flip / L;
      const r = ((g >> 16) & 255) / 255, gg = ((g >> 8) & 255) / 255, b = (g & 255) / 255, i0 = P.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i], kk = k == null ? 1 : typeof k === "number" ? k : k[i];
        P.push(q[0], q[1], q[2]); N.push(nx, ny, nz); C.push(Math.min(1, r * kk), Math.min(1, gg * kk), Math.min(1, b * kk));
      }
      const WK = ny > -0.6 && stone && stone(col);                 // (an underside is in the dark)
      if (WK) {
        let lo = 1e9, hi = -1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const q of pts) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
        const k0 = Math.hypot(x1 - x0, z1 - z0) > LONG ? WK.band : WK.pier, up = Math.abs(ny) < 1e-3;
        kinds.add(k0); for (const q of pts) { K.push(k0); E.push(up ? 2 * (q[1] - lo) / (hi - lo) - 1 : 0); }
      } else for (let i = 0; i < pts.length; i++) { K.push(0); E.push(0); }
      for (let i = 1; i < pts.length - 1; i++) { if (flip > 0) X.push(i0, i0 + i, i0 + i + 1); else X.push(i0, i0 + i + 1, i0 + i); }
      if (!boxed && Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz)) > 0.999) {
        const b6 = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (const q of pts) for (let a = 0; a < 3; a++) { b6[a * 2] = Math.min(b6[a * 2], q[a]); b6[a * 2 + 1] = Math.max(b6[a * 2 + 1], q[a]); }
        R.push(null, b6, 0, 0, col);
      }
      return [nx, ny, nz];
    };
    // a round (seg sides) member from a to b, its end at b closed when cap
    M.tube = function (a, b, ra, rb, col, seg, cap) {
      if (beside) for (let s = 0; s < 4; s++) { const L = beside[s], q = s < 2 ? 2 : 0, g = s & 1 ? 1 : -1, u = a[q] * g - L, v = b[q] * g - L; if (u >= 0) return; if (v > 0) { const t = u / (u - v), a0 = a; b = b.map(function (c, k) { return a0[k] + (c - a0[k]) * t; }); } }
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]);
      if (!(L > 1e-4)) return;
      if (lite) { const r = Math.max(ra, rb); if (r < 0.007 || L < 0.045 && r < 0.12) return; seg = Math.min(seg, r < 0.03 ? 3 : r < 0.09 ? 4 : 6); if (r < 0.05) cap = 0; }
      d[0] /= L; d[1] /= L; d[2] /= L;
      const u = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let v = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]];
      const vl = Math.hypot(v[0], v[1], v[2]); v = [v[0] / vl, v[1] / vl, v[2] / vl];
      const w = [d[1] * v[2] - d[2] * v[1], d[2] * v[0] - d[0] * v[2], d[0] * v[1] - d[1] * v[0]];
      const g = grade(col), cr = ((g >> 16) & 255) / 255, cg = ((g >> 8) & 255) / 255, cb = (g & 255) / 255, i0 = P.length / 3;
      for (let i = 0; i < seg; i++) {
        const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n = [v[0] * c + w[0] * s, v[1] * c + w[1] * s, v[2] * c + w[2] * s];
        P.push(a[0] + n[0] * ra, a[1] + n[1] * ra, a[2] + n[2] * ra, b[0] + n[0] * rb, b[1] + n[1] * rb, b[2] + n[2] * rb);
        N.push(n[0], n[1], n[2], n[0], n[1], n[2]); C.push(cr, cg, cb, cr, cg, cb); K.push(0, 0); E.push(0, 0);
        const p = i0 + i * 2, q = i0 + ((i + 1) % seg) * 2;
        X.push(p, q, p + 1, q, q + 1, p + 1);
      }
      if (cap) {
        const pts = [];
        for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t) * rb, s = Math.sin(t) * rb; pts.push([b[0] + v[0] * c + w[0] * s, b[1] + v[1] * c + w[1] * s, b[2] + v[2] * c + w[2] * s]); }
        M.poly(pts, d, col, typeof cap === "number" ? cap : 1);
      }
    };
    // an axis-aligned box; skip: the faces nobody sees, of "x-x+y-y+z-z+"
    M.box = function (x0, x1, y0, y1, z0, z1, col, skip) {
      skip = skip || "";
      if (beside) { x0 = Math.max(x0, -beside[2]); x1 = Math.min(x1, beside[3]); z0 = Math.max(z0, -beside[0]); z1 = Math.min(z1, beside[1]); if (x1 - x0 < 0.005 || z1 - z0 < 0.005) return; }
      if (lite) {
        const X1 = x1 - x0, Y1 = y1 - y0, Z1 = z1 - z0;
        if (Math.max(X1, Y1, Z1) < 0.08) return;
        const e = X1 + Y1 + Z1 - Math.min(X1, Y1, Z1) - Math.max(X1, Y1, Z1) > 0.08 ? HAIR : 0.012;      // (a stick keeps its sides)
        if (Math.min(Y1, Z1) < e) skip += "x-x+"; if (Math.min(X1, Z1) < e) skip += "y-y+"; if (Math.min(X1, Y1) < e) skip += "z-z+";
      }
      const v0 = P.length / 3; boxed = true;
      if (skip.indexOf("x-") < 0) M.poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], col);
      if (skip.indexOf("x+") < 0) M.poly([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], col);
      if (skip.indexOf("y-") < 0) M.poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], col);
      if (skip.indexOf("y+") < 0) M.poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], col);
      if (skip.indexOf("z-") < 0) M.poly([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], col);
      if (skip.indexOf("z+") < 0) M.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], col);
      boxed = false; R.push(P, N, v0, P.length / 3, col);          // (the rows themselves: their numbers are put in when all are there)
    };
    // boards: [x, y, z, w, h, d, colour] of the house's boxes, drawn by another hand (city/buildings.js lbox)
    M.geometry = function (boards) {
      const own = R.length, p = P.all(), m = N.all();
      for (let i = 0; i < own; i += 5) if (R[i]) { R[i] = p; R[i + 1] = m; }
      for (const r of boards || []) R.push(null, [r[0] - r[3] / 2, r[0] + r[3] / 2, r[1] - r[4] / 2, r[1] + r[4] / 2, r[2] - r[5] / 2, r[2] + r[5] / 2], 0, 0, r[6]);
      if (CBZ.facadeOpenings) CBZ.facadeOpenings.apart(R);                                         // (no box's face in the plane of another's, or of a sheet or board of the house)
      M.stands = function () { return CBZ.facadeOpenings ? CBZ.facadeOpenings.standing(R, own) : []; };      // (every piece as it stands now, a box each)
      return [0].concat(Array.from(kinds).filter(Boolean).sort()).map(function (k) { return { kind: k, geo: only(k) }; }).filter(function (q) { return q.geo; });
    };
    M.over = function () { for (const r of [P, N, C, X, K, E]) r.over(); R.length = 0; };
    // the pieces of one material
    const only = function (k) {
      const T = window.THREE, P1 = P.all(), N1 = N.all(), C1 = C.all(), K1 = K.all(), E1 = E.all(), X1 = X.all(); let n = 0, nx = 0;
      for (let i = 0; i < K1.length; i++) if (K1[i] === k) n++;
      for (let i = 0; i < X1.length; i++) if (K1[X1[i]] === k) nx++;
      if (!nx) return null;
      const G = new T.BufferGeometry(), at = new Uint32Array(K1.length), p = new Float32Array(n * 3), m = new Float32Array(n * 3), c = new Float32Array(n * 3), x = n > 65535 ? new Uint32Array(nx) : new Uint16Array(nx); n = nx = 0;
      for (let i = 0; i < K1.length; i++) {
        if (K1[i] !== k) continue;
        const a = i * 3, e = E1[i] * LEAN, l = Math.hypot(1, e), b = n * 3; at[i] = n++;
        p[b] = P1[a]; p[b + 1] = P1[a + 1]; p[b + 2] = P1[a + 2]; m[b] = N1[a] / l; m[b + 1] = (N1[a + 1] + e) / l; m[b + 2] = N1[a + 2] / l; c[b] = C1[a]; c[b + 1] = C1[a + 1]; c[b + 2] = C1[a + 2];
      }
      for (let i = 0; i < X1.length; i++) if (K1[X1[i]] === k) x[nx++] = at[X1[i]];
      G.setAttribute("position", new T.BufferAttribute(p, 3)); G.setAttribute("normal", new T.BufferAttribute(m, 3)); G.setAttribute("color", new T.BufferAttribute(c, 3));
      G.setIndex(new T.BufferAttribute(x, 1));
      return G;
    };
    return M;
  }
  // a convex polygon of [u, v, y, and whatever else a corner carries] kept where its axis (0 u, 1 v) is >= or <= at
  function clipPoly(pts, axis, at, keepAbove) {
    const out = [], ins = function (p) { return keepAbove ? p[axis] >= at - 1e-6 : p[axis] <= at + 1e-6; };
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ia = ins(a), ib = ins(b);
      if (ia) out.push(a);
      if (ia !== ib) { const t = (at - a[axis]) / (b[axis] - a[axis]); out.push(a.map(function (v, k) { return v + (b[k] - v) * t; })); }
    }
    return out;
  }
  const near2 = function (a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.004; };

  const HP = {};
  HP.roofMat = roofMat;
  let VC = null;
  HP.vcMat = function () {
    if (!VC) { VC = new window.THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); VC._shared = true; }
    return VC;
  };
  HP.clamp = clamp; HP.shade = shade; HP.mix = mix; HP.spans = spans;

  /* WHAT THIS HOUSE IS PAINTED. A grammar publishes its body / trim / roof
     colours against the building's world origin, so whatever is built round
     the house afterwards (city/house_yard.js: its garage wing, its fence)
     wears the house's own palette instead of guessing one. Deterministic: the
     same position always publishes the same colours (a dry run included). */
  const PAL = new Map();
  const palKey = function (x, z) { return Math.round(x * 4) + "," + Math.round(z * 4); };
  HP.palAt = function (x, z) { return PAL.get(palKey(x, z)) || null; };
  /* An estate's paint (p.own: city/facades/estate_house.js) goes to the lights as it is written, this kit's through cityGradeHex: the same
     paint for a wing built with this kit, and the kit's names for the estate's coverings. */
  const COVER = { stucco: "stucco", clap: "lap", ashlar: "stone", rubble: "stone", brick: "brick", tile: "tile", slate: "slate", seam: "seam", shingle: "shake" };
  function ungrade(hex) {
    const G = CBZ.cityGradeHex; if (!G) return hex;
    const ch = function (h) { return [h >> 16 & 255, h >> 8 & 255, h & 255]; }, want = ch(hex), c = want.slice(), put = function () { return (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]); };
    for (let i = 0; i < 14; i++) { const got = ch(G(put())); for (let k = 0; k < 3; k++) c[k] = Math.max(0, Math.min(255, c[k] + (want[k] - got[k]) * 0.7)); }
    return put();
  }
  HP.asOwn = function (p) {
    return p.own ? Object.assign({}, p, { body: ungrade(p.body), trim: ungrade(p.trim), roof: ungrade(p.roof), mat: COVER[p.own.lay] || "stucco", roofMat: COVER[p.own.rl] }) : p;
  };

  /* ---- THE BUILDER -----------------------------------------------------------
     H = HP.begin(ctx, F): the house's own numbers and the part emitters,
     bound to this ctx. Every part below hangs off H. */
  HP.begin = function (ctx, F) {
    const H = {};
    H.ctx = ctx; H.F = F;
    H.W = ctx.w; H.D = ctx.d; H.FH = ctx.FH || 3.2;
    H.ST = Math.max(1, ctx.storeys | 0);
    H.rTop = ctx.rTop != null ? ctx.rTop : H.ST * H.FH;
    H.PP = ctx.pp != null ? ctx.pp : 0.8;
    H.doorSide = ctx.doorSide | 0;
    H.noDoor = !!ctx.noDoor;
    H.doorW = ctx.doorW || 1.6;
    H.doorT = ctx.doorT || 0;                   // the door's place along its face, from the middle
    H.doorH = ctx.doorH || 2.25;
    H.driveIn = !!(ctx.showroom || ctx.garageGround);
    H.unit = Math.min(H.W, H.D);
    H.faces = [0, 1, 2, 3].map(function (s) { return F.face(ctx, s); });
    H.df = H.faces[H.doorSide];
    H.hash = function (salt) { return ctx.hash ? ctx.hash(salt) : 0.42; };
    H.pick = function (salt, arr) { return arr[Math.min(arr.length - 1, (H.hash(salt) * arr.length) | 0)]; };
    H.range = function (salt, lo, hi) { return lo + (hi - lo) * H.hash(salt); };
    H.sign = function (salt) { return H.hash(salt) < 0.5 ? -1 : 1; };
    H.face = function (s) { return H.faces[s]; };
    // the wall colour this street is painted in, for a light mix-in only
    H.plan = CBZ.houseLot && CBZ.houseLot.plannedAt ? CBZ.houseLot.plannedAt(ctx.ox || 0, ctx.oz || 0) : null;       // its lot's, where it has one: { garage: the face a wing is built on }
    H.base = (ctx.pal && ctx.pal.wall) || ctx.color || 0x9a948a;
    H.tint = function (hex, t) { return mix(hex, H.base, t == null ? 0.08 : t); };
    H.publish = function (p) {
      if (ctx.grid || !isFinite(ctx.ox) || !isFinite(ctx.oz)) return;
      if (ctx.dry && PAL.has(palKey(ctx.ox, ctx.oz))) return;      // (somebody asks what it would look like: what it is stays)
      if (PAL.size > 20000) PAL.clear();
      p.roofs = H.roofs; p.bands = H.bands;
      p.floors = H.floors;                                      // (filled as they are built; city/house_yard.js keeps its beds and its carport off them)
      PAL.set(palKey(ctx.ox, ctx.oz), p);
    };
    const emit = typeof ctx.lbox === "function" ? ctx.lbox : ctx.dbox;
    const SK = CBZ.houseSkin;
    H.free = !!(ctx.late && ctx.part && ctx.crown && SK && !ctx.grid);
    const mesh = H.mesh = H.free ? Mesh3(ctx.lite, ctx.beside, CBZ.wallSkin ? function (col) { return ctx.__faced && ctx.__faced[col] === "stone" ? CBZ.wallSkin.KIND : null; } : null) : null;
    // how this house is kept: 0 painted last spring .. 3 let go
    // (money keeps a house painted, and on a poor street one in seven still is)
    H.wear = (function (h) {
      const t = H.plan && H.plan.tier;
      h = H.W * H.D > 240 || t === "rich" ? h * 0.6 : t === "poor" ? 0.22 + 0.78 * h : h;
      return h < 0.34 ? 0 : h < 0.70 ? 1 : h < 0.90 ? 2 : 3;
    })(H.hash(0x3ea7));
    const covers = [], last = [];
    H.late = function (fn) { if (H.free) last.push(fn); };

    // a roof course that is only measured: the crown's own record of it
    let ghost = false;
    const course = function (x0, x1, y0, y1, z0, z1) { if (y1 > H.rTop - 0.3) ctx.crown.boxes.push([x0, x1, y0, y1, z0, z1]); };

    /* COVER a polygon (building-local corners, n the way it faces) in a
       material of city/facades/house_skin.js, with the plain colour a centimetre
       under it: the pool may be gone from the air before the house is. */
    H.cover = function (pts, n, mat, col, o) {
      if (!H.free) return;
      pts = within(pts, ctx.beside); if (pts.length < 3) return;
      covers.push({ pts: pts, n: n, mat: mat, col: col, o: o || null });
      if (!o || !o.bare) {
        const l = Math.hypot(n[0], n[1], n[2]) || 1, d = 0.012;
        mesh.poly(pts.map(function (p) { return [p[0] - n[0] / l * d, p[1] - n[1] / l * d, p[2] - n[2] / l * d]; }), n, col);
      }
    };
    const walls = [];
    function finish(holes) {
      for (const fn of last) fn(holes);
      const ox = ctx.ox, oz = ctx.oz;
      let host = ctx.group || null;
      if (mesh.count()) {
        for (const q of mesh.geometry(ctx.boards ? ctx.boards() : null)) {
          const m = ctx.part(q.geo, 0xffffff, 0, 0, 0); if (!m) continue;
          m.material = q.kind ? CBZ.wallSkin.mat(0xffffff, q.kind, true) : CBZ.cmat ? CBZ.cmat(0xffffff, { vc: true }) : m.material;
          if (!m.material.vertexColors) m.material = HP.vcMat();
          m.name = q.kind ? "house-stone" : "house-shell"; m.castShadow = !!H.casts; host = m.parent;
        }
        if (ctx.stands) ctx.stands(mesh.stands());
      }
      if (mesh) mesh.over();
      if (!host) return;
      const oy = ctx.oy || 0, W = function (p) { return [p[0] + ox, p[1] + oy, p[2] + oz]; }, MAT = SK.MAT;
      for (const c of covers) {
        let pts = c.pts, nx = 0, ny = 0, nz = 0;
        for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
        if (nx * c.n[0] + ny * c.n[1] + nz * c.n[2] < 0) pts = pts.slice().reverse();
        let low = pts[0]; for (const p of pts) if (p[1] < low[1] - 1e-4) low = p;
        const o = { wear: c.o && c.o.wear != null ? c.o.wear : H.wear, at: W(c.o && c.o.at ? c.o.at : low) }, hex = CBZ.cityGradeHex ? CBZ.cityGradeHex(c.col) : c.col;
        for (let i = 1; i < pts.length - 1; i++) SK.tri(host, W(pts[0]), W(pts[i]), W(pts[i + 1]), MAT[c.mat] | 0, hex, o);
      }
      for (const w of walls) {
        const f = w.f, hs = w.holes.slice(), hex = CBZ.cityGradeHex ? CBZ.cityGradeHex(w.col) : w.col, o = f.out * (f.halfN + w.proj + 0.006);
        for (const h of holes) if (h.s === f.s && h.y1 > w.y0 && h.y0 < w.y1) hs.push({ a0: h.t0, a1: h.t1, y0: h.y0, y1: h.y1 });
        const bs = ctx.beside;
        const lay = function (t0, t1, y0, y1, zone) {
          if (bs) { t0 = Math.max(t0, -bs[f.horiz ? 2 : 0]); t1 = Math.min(t1, bs[f.horiz ? 3 : 1]); }
          if (t1 - t0 < 0.02 || y1 - y0 < 0.02) return;
          // U runs so that U x up points out of the wall
          const fwd = f.horiz ? f.out > 0 : f.out < 0, a = fwd ? t0 : t1, d = fwd ? t1 - t0 : t0 - t1;
          const P = f.horiz ? [a + ox, y0 + oy, o + oz] : [o + ox, y0 + oy, a + oz];
          SK.quad(host, P, f.horiz ? [d, 0, 0] : [0, 0, d], [0, y1 - y0, 0], MAT[w.mat] | 0, hex, { wear: w.wear, zone: zone, at: [0, w.at + oy, 0] });
        };
        // under every sill the rain has run
        const runs = [];
        if (w.wear > 0 || w.mat === "stucco" || w.mat === "adobe") for (const h of w.holes) if (!h.door && h.y0 - w.y0 > 0.5) {
          const d = Math.min(h.y0 - w.y0 - 0.02, 0.55 + 0.3 * w.wear);
          if (!w.holes.some(function (q) { return q !== h && q.a1 > h.a0 && q.a0 < h.a1 && q.y1 > h.y0 - d && q.y0 < h.y0; })) runs.push({ a0: h.a0, a1: h.a1, y0: h.y0 - d, y1: h.y0 });
        }
        const foot = w.foot ? Math.min(w.y1, w.y0 + 0.5) : w.y0, eave = w.eave ? Math.max(foot, w.y1 - 0.6) : w.y1;
        const all = hs.concat(runs);
        if (foot > w.y0) for (const r of solidRects(w.t0, w.t1, w.y0, foot, all)) lay(r[0], r[1], r[2], r[3], r[2] < w.y0 + 0.02 && r[3] > foot - 0.02 ? "foot" : null);
        for (const r of solidRects(w.t0, w.t1, foot, eave, all)) lay(r[0], r[1], r[2], r[3], null);
        if (eave < w.y1) for (const r of solidRects(w.t0, w.t1, eave, w.y1, all)) lay(r[0], r[1], r[2], r[3], r[3] > w.y1 - 0.02 && r[2] < eave + 0.02 ? "eave" : null);
        for (const q of runs) for (const r of solidRects(q.a0, q.a1, q.y0, q.y1, hs)) lay(r[0], r[1], r[2], r[3], "sill");
      }
    }
    if (H.free) ctx.late.push(finish);

    // a local AABB
    H.ab = function (x0, x1, y0, y1, z0, z1, col) {
      if (x1 - x0 < 0.004 || y1 - y0 < 0.004 || z1 - z0 < 0.004) return;
      if (ghost) { course(x0, x1, y0, y1, z0, z1); return; }
      emit((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col);
    };
    // a box in face terms
    H.fb = function (f, t0, t1, y0, y1, o0, o1, col) {
      if (t1 - t0 < 0.004 || y1 - y0 < 0.004 || o1 - o0 < 0.004) return;
      const n0 = f.out * (f.halfN + o0), n1 = f.out * (f.halfN + o1);
      const nc = (n0 + n1) / 2, nd = Math.abs(n1 - n0);
      if (ghost) { if (f.horiz) course(t0, t1, y0, y1, Math.min(n0, n1), Math.max(n0, n1)); else course(Math.min(n0, n1), Math.max(n0, n1), y0, y1, t0, t1); return; }
      const tc = (t0 + t1) / 2, tw = t1 - t0, yc = (y0 + y1) / 2, yh = y1 - y0;
      if (f.horiz) emit(tc, yc, nc, tw, yh, nd, col);
      else emit(nc, yc, tc, nd, yh, tw, col);
    };
    // a face point -> local {x, z}
    H.pt = function (f, t, o) {
      const n = f.out * (f.halfN + o);
      return f.horiz ? { x: t, z: n } : { x: n, z: t };
    };
    // a face point as a corner of the free mesh, and the way the face looks
    H.at = function (f, t, y, o) { const n = f.out * (f.halfN + o); return f.horiz ? [t, y, n] : [n, y, t]; };
    H.nrm = function (f) { return f.horiz ? [0, 0, f.out] : [f.out, 0, 0]; };
    // a small box on a face, into the free mesh, its back left out
    H.mb = function (f, t0, t1, y0, y1, o0, o1, col, skip) {
      if (!H.free) { H.fb(f, t0, t1, y0, y1, o0, o1, col); return; }
      if (skip === "side") skip = f.horiz ? "x-x+" : "z-z+";                    // (its ends run into something)
      // (a phone: a ledge has no ends, over one's head no top, under the eye no underside)
      if (ctx.lite && o1 - o0 < 0.16 && y1 < H.rTop) skip = (skip || "") + (t1 - t0 > 0.3 ? f.horiz ? "x-x+" : "z-z+" : "") + (y0 > 1.7 ? "y+" : y1 < 1.4 ? "y-" : "");
      const n0 = f.out * (f.halfN + o0), n1 = f.out * (f.halfN + o1), back = (f.horiz ? "z" : "x") + (f.out > 0 ? "-" : "+");
      if (f.horiz) mesh.box(t0, t1, y0, y1, Math.min(n0, n1), Math.max(n0, n1), col, back + (skip || ""));
      else mesh.box(Math.min(n0, n1), Math.max(n0, n1), y0, y1, t0, t1, col, back + (skip || ""));
    };
    // a block on face f covered like a wall (its front, ends and top; its underside is plain)
    H.clad = function (f, t0, t1, y0, y1, o0, o1, mat, col) {
      if (!H.free) { H.fb(f, t0, t1, y0, y1, o0, o1, col); return; }
      const P = function (t, y, o) { return H.at(f, t, y, o); }, n = H.nrm(f), e = f.horiz ? [1, 0, 0] : [0, 0, 1];
      H.cover([P(t0, y0, o1), P(t1, y0, o1), P(t1, y1, o1), P(t0, y1, o1)], n, mat, col);
      H.cover([P(t0, y0, o0), P(t0, y0, o1), P(t0, y1, o1), P(t0, y1, o0)], [-e[0], 0, -e[2]], mat, col);
      H.cover([P(t1, y0, o0), P(t1, y0, o1), P(t1, y1, o1), P(t1, y1, o0)], e, mat, col);
      H.cover([P(t0, y1, o0), P(t1, y1, o0), P(t1, y1, o1), P(t0, y1, o1)], [0, 1, 0], mat, col);
      mesh.poly([P(t0, y0, o0), P(t1, y0, o0), P(t1, y0, o1), P(t0, y0, o1)], [0, -1, 0], col, 0.7);
    };
    H.tubeF = function (f, a, b, r, col, seg, cap) { if (H.free) mesh.tube(H.at(f, a[0], a[1], a[2]), H.at(f, b[0], b[1], b[2]), r, r, col, seg || 6, cap); };
    // a walk surface in face terms
    H.floors = [];                                                 // every one of them that lies on the ground before a wall { s, t0, t1, o }
    H.platF = function (f, t0, t1, o0, o1, top) {
      if (top > 0.1 && top < 0.6 && o1 > 0.3) H.floors.push({ s: f.s, t0: t0, t1: t1, o: o1 });
      if (!ctx.plat) return;
      const a = H.pt(f, t0, o0), b = H.pt(f, t1, o1);
      ctx.plat(Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z), top);
    };
    // a collider in face terms (buildings.js only; a no-op elsewhere)
    H.solidF = function (f, t0, t1, y0, y1, o0, o1) {
      if (!ctx.solid) return;
      const a = H.pt(f, t0, o0), b = H.pt(f, t1, o1);
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
      try { ctx.solid((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0); } catch (e) {}
    };
    // a fitting of world/wallfix.js: o out from the wall's plane to the surface it is bolted to
    H.fix = function (f, kind, t, y, o, q) {
      if (!ctx.fix) return;
      const p = H.pt(f, t, o); ctx.fix(kind, p.x, y, p.z, f.horiz ? 0 : f.out, f.horiz ? f.out : 0, q);
    };
    // the lantern of a porch whose ceiling is at yC: twice the size under a ceiling two storeys up, its foot 3 m over the porch floor there, a head's height at least
    H.lantern = function (yC) {
      const s = clamp((yC - H.DECK) / 3, 0.85, 1.9), foot = H.DECK + (yC - H.DECK > 4 ? 3 : 2.2);
      return { s: s, drop: Math.max(0.12, yC - foot - 0.55 * s) };
    };
    // a piece of face f (out to o) that a number or a lantern is not to be hung on
    H.taken = function (f, t0, t1, y0, y1, o) {
      if (!ctx.taken) return;
      const a = H.pt(f, t0, 0), b = H.pt(f, t1, o); ctx.taken(Math.min(a.x, b.x), Math.max(a.x, b.x), y0, y1, Math.min(a.z, b.z), Math.max(a.z, b.z));
    };
    H.lamp = function (f, t, y, o, r, col) {
      if (!ctx.lamp) return;
      const p = H.pt(f, t, o);
      ctx.lamp(p.x, y, p.z, r, col);
    };
    H.columnF = function (f, t, o, y, r, h, col, seg) {
      if (!ctx.column) { H.fb(f, t - r, t + r, y, y + h, o - r, o + r, col); return; }
      const p = H.pt(f, t, o);
      ctx.column(p.x, y, p.z, r, h, col, seg || 12);
    };

    /* THE DOOR COLOUR. dressFacade tints the real door leaf from the colours a
       grammar laid on the entrance face through dbox (everything here goes
       through lbox, so that list is otherwise empty). One swatch, inside the
       wall where nothing sees it, makes the door the colour the style wants.
       If the kit's tint rule rejects it (too close to the street's wall
       tone), the kit falls back to a darkened wall, which is still a door. */
    H.doorColour = function (col) {
      if (H.noDoor || typeof ctx.dbox !== "function") return;
      const f = H.df;
      const t1 = f.span / 2 - 0.12, t0 = t1 - 0.5;
      const n0 = f.out * (f.halfN - 0.24), n1 = f.out * (f.halfN - 0.012);
      if (f.horiz) ctx.dbox((t0 + t1) / 2, 1.5, (n0 + n1) / 2, 0.5, 2.4, Math.abs(n1 - n0), col);
      else ctx.dbox((n0 + n1) / 2, 1.5, (t0 + t1) / 2, Math.abs(n1 - n0), 2.4, 0.5, col);
    };

    // ---- the storey grid ----------------------------------------------------
    // a window may run from 0.6 m over a floor to 0.5 m under the next (the
    // host's scan band) — clamped here so what we draw is what it finds
    H.band = function (k) { return [k * H.FH + 0.6, (k + 1) * H.FH - 0.5]; };
    H.win = function (f, k, t, w, sill, head) {
      const b = H.band(k);
      const y0 = clamp(k * H.FH + sill, b[0], b[1] - 0.6);
      const y1 = clamp(k * H.FH + head, y0 + 0.6, b[1]);
      return { s: f.s, f: f, k: k, t: t, w: w, t0: t - w / 2, t1: t + w / 2, y0: y0, y1: y1 };
    };
    // the door's hole and the band a window must keep off it
    H.doorHole = function () {
      if (H.noDoor || H.driveIn) return null;
      return { s: H.doorSide, f: H.df, k: -1, door: true, t: H.doorT, w: H.doorW, t0: H.doorT - H.doorW / 2 - 0.02, t1: H.doorT + H.doorW / 2 + 0.02, y0: -0.4, y1: H.doorH + 0.02 };
    };
    H.DOOR_CLEAR = H.doorW / 2 + 0.85;          // the host splits windows round +-(doorW/2 + 0.75)
    // the window width a storey of a face needs so the host never forces one
    H.need = function (f) {
      const span = 2 * (f.span / 2 - 0.45);
      const want = Math.max(1, Math.floor((span + 3.1 - 1.1) / 3.1));
      return want * 1.1 * 0.55 + 0.12;
    };
    /* A ROW OF WINDOWS: n bays across face f on storey k (through F.bays, so a
       host's own bay grid — the metro's painted windows — is honoured), each
       w wide, minus any bay `skip(t, w)` vetoes. Widened until the storey
       carries H.need(f) of glass. */
    H.row = function (f, k, o) {
      const per = o.per || 3.0;
      let n = o.n != null ? o.n : F.bayCount(f, per, o.min || 1, o.max || 9);
      if (o.odd && !ctx.grid && n % 2 === 0) n = Math.max(1, n + (f.span / n > per ? 1 : -1));
      const bays = F.bays(f, n, o.margin != null ? o.margin : 0.9);
      const out = [];
      let w = o.w;
      for (let pass = 0; pass < 4; pass++) {
        out.length = 0;
        let have = 0;
        for (const b of bays) {
          const ww = Math.min(w, b.w - 0.5);
          if (ww < 0.55) continue;
          if (f.s === H.doorSide && k === 0 && !H.noDoor && Math.abs(b.t) < H.DOOR_CLEAR + ww / 2) continue;
          if (o.skip && o.skip(b.t, ww, b)) continue;
          out.push(H.win(f, k, b.t, ww, o.sill, o.head));
          have += ww;
        }
        if (have >= H.need(f) || o.fixed) break;
        w = Math.min(w * 1.25, 2.6);
      }
      return out;
    };

    /* ---- THE SKIN: a wall material laid over a face with holes in it ---------
       f, y0..y1, holes (any list; those of this face are used), col, proj.
       o.ext: run past the corner (default: proj on faces 0/1 so the four skins
       meet at the corners without a notch and without overlap), o.t0/t1 to
       limit it, o.margin to grow the holes (a stone surround's rebate).
       o.cover: the boxes are somebody else's, only the material is laid. */
    H.skin = function (f, y0, y1, holes, col, proj, o) {
      o = o || {};
      if (ctx && ctx.grid && !o.keepOnGrid) return;
      if (y1 - y0 < 0.02) return;
      const ext = o.ext != null ? o.ext : (f.horiz ? proj : 0);
      const a0 = o.t0 != null ? o.t0 : -f.span / 2 - ext, a1 = o.t1 != null ? o.t1 : f.span / 2 + ext;
      const m = o.margin || 0;
      const hs = [];
      for (const h of holes || []) if (h && h.s === f.s && h.y1 > y0 && h.y0 < y1) hs.push({ a0: h.t0 - m, a1: h.t1 + m, y0: h.y0 - m, y1: h.y1 + m, door: !!h.door });
      if (!o.cover) for (const r of solidRects(a0, a1, y0, y1, hs)) H.fb(f, r[0], r[1], r[2], r[3], o.o0 || 0, proj, col);
      if (H.free && o.mat) walls.push({ f: f, t0: a0, t1: a1, y0: y0, y1: y1, holes: hs, col: col, proj: proj, mat: o.mat, at: o.at != null ? o.at : y0,
        wear: o.wear != null ? o.wear : H.wear, foot: o.foot != null ? o.foot : y0 < 0.45, eave: o.eave != null ? o.eave : y1 > H.rTop - 0.05 });
    };
    // the same skin on every face
    H.skinAll = function (y0, y1, holes, col, proj, o) { H.bands.push([col, y0, y1]); for (const f of H.faces) H.skin(f, y0, y1, holes, col, proj, o); };
    H.bands = [];                                               // (which paint from where to where: its far copy's too)
    /* COURSES: horizontal relief laid on a skin — a clapboard drip, a brick
       string, a shingle butt line. h tall, standing `proj` off the wall, every
       `pitch` metres, cut round the holes (with a 2 cm margin so a casing
       covers the cut end). */
    H.courses = function (f, y0, y1, holes, pitch, h, proj, col, o) {
      o = o || {};
      const ext = o.ext != null ? o.ext : (f.horiz ? proj : 0);
      const a0 = o.t0 != null ? o.t0 : -f.span / 2 - ext, a1 = o.t1 != null ? o.t1 : f.span / 2 + ext;
      let i = 0;
      for (let y = y0 + pitch; y < y1 - h * 0.5; y += pitch, i++) {
        const cuts = [];
        for (const hh of holes || []) if (hh && hh.s === f.s && y + h > hh.y0 - 0.02 && y < hh.y1 + 0.02) cuts.push([hh.t0 - 0.02, hh.t1 + 0.02]);
        const c = o.alt && (i % 2) ? o.alt : col;
        for (const r of spans(a0, a1, cuts)) H.fb(f, r[0], r[1], y, y + h, o.o0 != null ? o.o0 : proj - 0.02, proj, c);
      }
    };
    // a band round the house at y (a string course, a water table, a belt),
    // `proj` off the wall, cut round holes
    H.belt = function (y0, y1, holes, proj, col, o) {
      o = o || {};
      for (const f of (o.faces || H.faces)) {
        const ext = f.horiz ? proj : 0;
        const cuts = [];
        for (const hh of holes || []) if (hh && hh.s === f.s && y1 > hh.y0 && y0 < hh.y1) cuts.push([hh.t0 - 0.015, hh.t1 + 0.015]);
        for (const r of spans(-f.span / 2 - ext, f.span / 2 + ext, cuts)) H.fb(f, r[0], r[1], y0, y1, o.o0 || 0, proj, col);
      }
    };
    // a board/pier up each corner of the house, on both meeting faces
    H.cornerBoards = function (y0, y1, wid, proj, col) {
      for (const f of H.faces) for (const sg of [-1, 1]) {
        const e = f.span / 2 + (f.horiz ? proj : 0);
        H.fb(f, sg > 0 ? e - wid - (f.horiz ? 0 : 0) : -e, sg > 0 ? e : -e + wid, y0, y1, 0, proj, col);
      }
    };
    // QUOINS: alternating long and short dressed blocks up every corner
    H.quoins = function (y0, y1, len, h, proj, col, col2) {
      let k = 0;
      if (ctx.lite) h *= 1.5;
      for (let y = y0; y + h <= y1 + 0.01; y += h, k++) {
        for (const f of H.faces) for (const sg of [-1, 1]) {
          const longOn = f.horiz ? (k % 2) === 1 : (k % 2) === 0;
          const ll = longOn ? len : len * 0.55;
          const e = f.span / 2 + (f.horiz ? proj : 0);
          const c = (k % 2) ? col : (col2 != null ? col2 : col);
          if (ctx.lite && H.free) H.mb(f, sg > 0 ? e - ll : -e, sg > 0 ? e : -e + ll, y + 0.012, y + h - 0.012, 0, proj, c, "y-y+" + (f.horiz ? "x" : "z") + (sg > 0 ? "+" : "-"));
          else H.fb(f, sg > 0 ? e - ll : -e, sg > 0 ? e : -e + ll, y + 0.012, y + h - 0.012, 0, proj, c);
        }
      }
    };

    /* ---- A WINDOW'S TRIM -------------------------------------------------------
       op: an opening (H.win). o:
         skin   the skin's proj (the trim stands on it)
         cw     casing width; cp casing proj past the skin; col
         head   "flat" | "cap" (a moulded cornice) | "ped" (a pediment) |
                "seg" (a segmental brick arch) | "jack" (a flat jack arch with a
                keystone) | "none"
         sill   { h, proj, over, col } | null
         shut   { col, w (fraction of the window width), louvre } | null
         apron  true: a panel under the sill
         key    keystone colour                                             */
    H.trim = function (op, o) {
      const f = op.f || H.faces[op.s];
      const sk = o.skin || 0.04, cw = o.cw != null ? o.cw : 0.11, cp = o.cp != null ? o.cp : 0.03;
      const col = o.col, oA = sk - (H.free ? 0.0015 : 0.012), oB = sk + cp, B = H.free ? H.mb : H.fb;
      const t0 = op.t0 - 0.015, t1 = op.t1 + 0.015, y0 = op.y0, y1 = op.y1, tm = (t0 + t1) / 2;
      if (cw > 0) {
        B(f, t0 - cw, t0, y0, y1, oA, oB, col);
        B(f, t1, t1 + cw, y0, y1, oA, oB, col);
      }
      const head = o.head || "flat";
      const hc = o.headCol != null ? o.headCol : col;
      if (head === "flat" && cw > 0) {
        B(f, t0 - cw, t1 + cw, y1 + 0.015, y1 + 0.015 + cw, oA, oB, col);
        if (H.free) B(f, t0 - cw - 0.025, t1 + cw + 0.025, y1 + 0.015 + cw, y1 + 0.033 + cw, oA, oB + 0.03, col);       // the drip cap
      } else if (head === "cap") {
        // (without a casing it is a lintel: a hand's breadth into the wall each side)
        const x = cw || 0.1, y = y1 + 0.015 + (cw ? cw * 1.3 : 0.17);
        B(f, t0 - x, t1 + x, y1 + 0.015, y, oA, oB, cw ? col : hc);
        B(f, t0 - x - 0.06, t1 + x + 0.06, y, y + 0.06, oA, oB + 0.06, hc);
        if (!ctx.lite) B(f, t0 - x - 0.03, t1 + x + 0.03, y + 0.06, y + 0.1, oA, oB + 0.035, hc);
      } else if (head === "ped") {
        B(f, t0 - cw, t1 + cw, y1 + 0.015, y1 + 0.015 + cw, oA, oB, col);
        H.pediment(f, tm, t1 - t0 + 2 * cw + 0.16, y1 + 0.015 + cw, oA, oB + 0.05, hc);
      } else if (head === "seg" || head === "jack") {
        // brick voussoirs over the head: a jack (flat, splayed) or a
        // segmental arch, with a keystone in the trim colour
        const hh = o.archH || 0.24, hw = (t1 - t0) / 2 + 0.03, seg = head === "seg" ? 0.1 : 0;
        if (H.free) {
          const n = ctx.lite ? 1 : Math.max(5, Math.round(hw * 2 / 0.115)) | 1, nn = H.nrm(f), o1 = sk + 0.02, sp = 0.09, dark = mix(hc, 0xcfc8ba, 0.35);
          const lo = function (u) { return y1 + 0.012 + seg * (1 - u * u) * 0.2; }, hi = function (u) { return y1 + hh + seg * (1 - u * u); };
          const P = function (u, top, d) { return H.at(f, tm + u * (hw + (top ? sp : 0)), top ? hi(u) : lo(u), d); };
          for (let v = 0; v < n; v++) {
            const a = -1 + 2 * v / n + 0.008 / hw, b = -1 + 2 * (v + 1) / n - 0.008 / hw;
            mesh.poly([P(a, 0, o1), P(b, 0, o1), P(b, 1, o1), P(a, 1, o1)], nn, hc, 0.9 + 0.2 * H.hash(0x3f01 + v * 7 + Math.round(op.t * 9)));
          }
          if (!ctx.lite) mesh.poly([P(-1, 0, o1 - 0.008), P(0, 0, o1 - 0.008), P(1, 0, o1 - 0.008), P(1, 1, o1 - 0.008), P(0, 1, o1 - 0.008), P(-1, 1, o1 - 0.008)], nn, dark);
          for (const sg of [-1, 1]) mesh.poly([P(sg, 0, o1), P(sg, 1, o1), P(sg, 1, oA), P(sg, 0, oA)], f.horiz ? [sg, 0, 0] : [0, 0, sg], hc, 0.9);
          mesh.poly([P(-1, 1, o1), P(1, 1, o1), P(1, 1, oA), P(-1, 1, oA)], [0, 1, 0], hc);
        } else {
          const n = 5, vw = (t1 - t0 + 0.2) / n;
          for (let v = 0; v < n; v++) { const ta = t0 - 0.1 + v * vw, rise = seg ? 0.08 * (2 - Math.abs(v - 2)) : 0; H.fb(f, ta + 0.008, ta + vw - 0.008, y1 + 0.012, y1 + hh + rise, oA, sk + 0.022, hc); }
        }
        if (o.key != null) B(f, tm - 0.08, tm + 0.08, y1 + 0.012, y1 + hh + seg + 0.05, oA, sk + 0.05, o.key);
      }
      if (o.sill) {
        const S = o.sill, h = S.h || 0.07, x = S.over || 0.05, p = sk + (S.proj || 0.07), sc = S.col != null ? S.col : col;
        B(f, t0 - cw - x, t1 + cw + x, y0 - 0.045 - h, y0 - 0.045, oA, p, sc);
        // washed: it falls away from the sash, so the rain does
        if (H.free) mesh.poly([H.at(f, t0 - cw - x, y0 - 0.045, p), H.at(f, t1 + cw + x, y0 - 0.045, p), H.at(f, t1 + cw + x, y0 - 0.012, sk - 0.005), H.at(f, t0 - cw - x, y0 - 0.012, sk - 0.005)], [H.nrm(f)[0], 1, H.nrm(f)[2]], sc, 1.05);
      }
      if (o.apron) B(f, t0, t1, y0 - 0.42, y0 - 0.14, oA, sk + 0.018, col);
      H.taken(f, t0 - cw - 0.03, t1 + cw + 0.03, y0 - 0.15, y1 + 0.02 + Math.max(cw, 0.1), oB);
      // a pair of shutters, both leaves as wide as there is wall for on the tighter side: clear of the doorcase and its number, and of the corner
      let sw = o.shut ? clamp((op.t1 - op.t0) * (o.shut.w || 0.5), 0.3, 0.7) : 0;
      if (sw) for (const e of [t0 - cw - 0.02, -(t1 + cw + 0.02)]) {
        sw = Math.min(sw, e + f.span / 2 - 0.1);
        if (f.s === H.doorSide && !H.noDoor && y0 < H.doorH && e > 0) sw = Math.min(sw, e - H.doorW / 2 - 0.42);
      }
      if (sw > 0.27 && shutterRoom(op, f, cw, o.shut.w || 0.5)) {
        const S = o.shut;
        const so0 = sk + 0.005, so1 = sk + 0.045, rc = S.rail != null ? S.rail : shade(S.col, 1.22), ym = (y0 + y1) / 2;
        for (const sg of [-1, 1]) {
          const ta = sg < 0 ? t0 - cw - 0.02 - sw : t1 + cw + 0.02, tb = ta + sw;
          if (o.shutClip && !o.shutClip(ta, tb)) continue;
          H.taken(f, ta, tb, y0, y1, so1);
          if (!H.free) {
            H.fb(f, ta, tb, y0 + 0.02, y1 - 0.02, so0, so1, S.col);
            H.fb(f, ta + 0.04, tb - 0.04, ym - 0.03, ym + 0.03, so1 - 0.005, so1 + 0.012, rc);
            continue;
          }
          if (ctx.lite) {
            const a = y0 + 0.02, b = y1 - 0.02, nn = H.nrm(f), dk = shade(S.col, 0.78);
            B(f, ta, tb, a, b, so0, so1, S.col);
            for (const e of [[a + 0.09, ym - 0.04], [ym + 0.04, b - 0.07]]) mesh.poly([H.at(f, ta + 0.05, e[0], so1 + 0.004), H.at(f, tb - 0.05, e[0], so1 + 0.004), H.at(f, tb - 0.05, e[1], so1 + 0.004), H.at(f, ta + 0.05, e[1], so1 + 0.004)], nn, dk);
            continue;
          }
          // stiles and rails, and between them a bank of slats or a fielded panel
          const a = y0 + 0.02, b = y1 - 0.02, w = 0.05, nn = H.nrm(f), dk = shade(S.col, 0.72);
          mesh.poly([H.at(f, ta, a, so1 - 0.018), H.at(f, tb, a, so1 - 0.018), H.at(f, tb, b, so1 - 0.018), H.at(f, ta, b, so1 - 0.018)], nn, dk);
          for (const e of [[ta, ta + w], [tb - w, tb]]) B(f, e[0], e[1], a, b, so0, so1, S.col);
          for (const e of [[a, a + 0.09], [ym - 0.04, ym + 0.04], [b - 0.07, b]]) B(f, ta + w, tb - w, e[0], e[1], so1 - 0.02, so1, S.col, "side");
          for (const e of [[a + 0.09, ym - 0.04], [ym + 0.04, b - 0.07]]) {
            if (S.louvre) { const n = Math.max(3, Math.round((e[1] - e[0]) / 0.075)); for (let i = 0; i < n; i++) { const y = e[0] + (e[1] - e[0]) * (i + 0.5) / n; mesh.poly([H.at(f, ta + w, y - 0.022, so1 - 0.004), H.at(f, tb - w, y - 0.022, so1 - 0.004), H.at(f, tb - w, y + 0.022, so1 - 0.017), H.at(f, ta + w, y + 0.022, so1 - 0.017)], [nn[0], 0.7, nn[2]], S.col, 1.08); } }
            else mesh.poly([H.at(f, ta + w + 0.025, e[0] + 0.025, so1 - 0.006), H.at(f, tb - w - 0.025, e[0] + 0.025, so1 - 0.006), H.at(f, tb - w - 0.025, e[1] - 0.025, so1 - 0.006), H.at(f, ta + w + 0.025, e[1] - 0.025, so1 - 0.006)], nn, S.col, 1.04);
          }
        }
      }
    };
    // is there wall enough on this face for every window's open shutters, with a hand of wall between one pair and the next?
    // (all of a face's windows have them, or none; one over 1.7 m wide never does)
    const shutterRoom = function (op, f, cw, frac) {
      const L = (H.openings || []).filter(function (h) { return h.s === f.s; }), wide = function (h) { return !h.door && h.t1 - h.t0 <= 1.7; };
      const leaf = function (h) { return wide(h) ? cw + 0.035 + clamp((h.t1 - h.t0) * frac, 0.3, 0.7) : cw; };
      const fits = function (a) {
        if (Math.min(a.t0 + f.span / 2, f.span / 2 - a.t1) < leaf(a) + 0.1) return false;
        return !L.some(function (h) { return h !== a && h.y1 > a.y0 && h.y0 < a.y1 && Math.max(h.t0 - a.t1, a.t0 - h.t1) < leaf(a) + leaf(h) + 0.15; });
      };
      return L.length ? L.every(function (h) { return !wide(h) || fits(h); }) : fits(op);
    };
    // half a ring standing on the wall, springing from y: a fanlight's or a door's arch
    H.archBand = function (f, tc, y, r0, r1, oA, oB, col) {
      const n = 10, nn = H.nrm(f), P = function (a, r, o) { return H.at(f, tc + Math.cos(a) * r, y + Math.sin(a) * r, o); };
      for (let i = 0; i < n; i++) {
        const a = Math.PI * i / n, b = Math.PI * (i + 1) / n, m = (a + b) / 2, c = Math.cos(m), u = Math.sin(m), out = f.horiz ? [c, u, 0] : [0, u, c];
        mesh.poly([P(a, r0, oB), P(b, r0, oB), P(b, r1, oB), P(a, r1, oB)], nn, col, i % 2 ? 0.97 : 1.02);
        mesh.poly([P(a, r1, oA), P(b, r1, oA), P(b, r1, oB), P(a, r1, oB)], out, col);
        mesh.poly([P(a, r0, oA), P(b, r0, oA), P(b, r0, oB), P(a, r0, oB)], [-out[0], -out[1], -out[2]], col, 0.8);
      }
    };
    // a low gable over an opening: the tympanum set back in its raking mould
    H.pediment = function (f, tc, span, y, oA, oB, col, k) {
      const rise = clamp(span * (k || 0.22), 0.18, 0.62), h = span / 2;
      if (!H.free) { const n = 4; for (let i = 0; i < n; i++) { const hh = h * (1 - i / n); H.fb(f, tc - hh, tc + hh, y + i * rise / n, y + (i + 1) * rise / n, oA, oB, col); } return; }
      const n = H.nrm(f), b = clamp(rise * 0.28, 0.05, 0.1), od = oB - Math.min(0.05, (oB - oA) * 0.6), s = b * h / rise;
      const P = function (u, v, o) { return H.at(f, tc + u, y + v, o); };
      mesh.poly([P(-h + s, b * 0.8, od), P(h - s, b * 0.8, od), P(0, rise - b, od)], n, col, 0.92);
      mesh.poly([P(-h, 0, oB), P(h, 0, oB), P(h - s * 0.2, b * 0.8, oB), P(-h + s * 0.2, b * 0.8, oB)], n, col);
      mesh.poly([P(-h, 0, oA), P(h, 0, oA), P(h, 0, oB), P(-h, 0, oB)], [0, -1, 0], col, 0.7);
      for (const sg of [-1, 1]) {
        mesh.poly([P(sg * h, 0, oB), P(0, rise, oB), P(0, rise - b, oB), P(sg * (h - s), 0, oB)], n, col, 1.03);
        mesh.poly([P(sg * h, 0, oA), P(sg * h, 0, oB + 0.02), P(0, rise, oB + 0.02), P(0, rise, oA)], f.horiz ? [sg * 0.3, 1, 0] : [0, 1, sg * 0.3], col, 1.05);
        mesh.poly([P(sg * h, 0, oB + 0.02), P(0, rise, oB + 0.02), P(0, rise - b * 0.45, oB + 0.02), P(sg * (h - s * 0.45), 0, oB + 0.02)], n, col, 1.05);
      }
    };

    /* ---- THE PARAPET RULE --------------------------------------------------------
       Where a pitched roof's eave may sit (the underside of its lowest course
       at the wall line) so the shell's parapet AND its 8 cm coping are inside
       the roof: low enough that the coping is behind the eave, high enough
       that the slope clears the coping's top 10 cm out. */
    H.eaveBase = function (pitch, eave) {
      const top = H.rTop + H.PP + 0.12;              // the coping's top, with a margin
      const lo = top - pitch * Math.max(0, eave - 0.14);
      const hi = H.rTop + H.PP - 0.005;
      return Math.max(H.rTop + 0.05, Math.min(hi, lo));
    };

    /* ---- THE ROOF -------------------------------------------------------------------
       A coursed roof over a rectangle. Everything is written in roof space:
         u  along the ridge, v across it. put(u0,u1,v0,v1,y0,y1,col) maps it.
       H.roof(o) maps it onto the building (o.axis "x" | "z": the ridge
       direction; o.rect {x0,x1,z0,z1}: the wall rectangle, default the
       house). H.roofF(f, o) maps it onto a face (u = t, v = o: a porch roof).
       o:
         kind    "gable" | "hip" | "shed" (falls toward +v) | "pyr"
         base    eave base y (underside of the first course at the wall line)
         pitch   rise / run; step course rise (m); eave, rake overhangs
         roof, roof2   course colours (alternating: the lap line)
         core    gable infill colour (the gable wall); coreAlt (alternating:
                 shingled gable); coreProj (default 0.11: past the coping)
         soffit, fascia, gutter, ridge   colours (null = none)
         rakeBoard    true: a barge board stepping down each verge
         hipCaps      true: hip-ridge tiles down each hip
         v0clip, v1clip, u0clip, u1clip   clip the roof (a wall, a party wall)
       Returns { top, base, run, eave, hv(y) (half-width across at y) }.  */
    /* one solid of it, for the far copy (tools/lib/far-over.mjs reads them off the palette): [colour, foot x0 x1 z0 z1, y0, y1, top x0 x1 z0 z1] */
    H.roofs = [];
    function prism(at, kind, uc, vc, A, C, eave, rake, base, pitch, R, o, K) {
      const shed = kind === "shed", hip = kind === "hip" || kind === "pyr", hu = A + (hip ? eave : rake), hv = C + eave;
      const lo = [uc - hu, shed ? R.v0 : vc - hv], hi = [uc + hu, shed ? R.v1 + eave : vc + hv];
      const cu = function (u) { return clamp(u, K[0], K[1]); }, cv = function (v) { return clamp(v, K[2], K[3]); };
      let run = shed ? hi[1] - lo[1] : hip ? Math.min(hu, hv, o.maxH != null ? o.maxH / pitch : 1e9) : hv;
      // (cut short of its ridge by a wall: it is as high as it gets there)
      if (!shed) run = Math.min(run, Math.max(0, Math.min(K[3] - (vc - hv), vc + hv - K[2])));
      const ru = hip ? hu - run : hu, rv = shed ? 0 : hv - run, side = K[2] > vc ? 1 : K[3] < vc ? -1 : 0;
      const a = at(cu(lo[0]), cv(lo[1]), base), b = at(cu(hi[0]), cv(hi[1]), base + 0.07 + run * pitch);
      const t0 = shed ? lo[1] : side ? vc + side * rv : vc - rv, t1 = shed ? lo[1] : side ? t0 : vc + rv, c = at(cu(uc - ru), cv(t0), 0), d = at(cu(uc + ru), cv(t1), 0);
      const m = Math.min, M = Math.max;
      return [o.roof, m(a[0], b[0]), M(a[0], b[0]), m(a[2], b[2]), M(a[2], b[2]), a[1], b[1], m(c[0], d[0]), M(c[0], d[0]), m(c[2], d[2]), M(c[2], d[2])];
    }
    function stack(put, R, o) {
      const pitch = o.pitch, step = o.step || 0.15, run = step / pitch;
      const eave = o.eave != null ? o.eave : 0.45, rake = o.rake != null ? o.rake : eave * 0.7;
      const kind = o.kind || "gable";
      const uc = (R.u0 + R.u1) / 2, vc = (R.v0 + R.v1) / 2;
      const A = (R.u1 - R.u0) / 2, C = (R.v1 - R.v0) / 2;
      const base = o.base;
      const roof = o.roof, roof2 = o.roof2 != null ? o.roof2 : shade(o.roof, 0.9);
      const rh = o.ridgeHalf != null ? o.ridgeHalf : 0.07;
      const cp = o.coreProj != null ? o.coreProj : 0.11;
      const clipU0 = o.u0clip != null ? o.u0clip : -1e9, clipU1 = o.u1clip != null ? o.u1clip : 1e9;
      const clipV0 = o.v0clip != null ? o.v0clip : -1e9, clipV1 = o.v1clip != null ? o.v1clip : 1e9;
      const P = function (u0, u1, v0, v1, y0, y1, col) {
        u0 = Math.max(u0, clipU0); u1 = Math.min(u1, clipU1); v0 = Math.max(v0, clipV0); v1 = Math.min(v1, clipV1);
        if (u1 - u0 < 0.01 || v1 - v0 < 0.01 || y1 - y0 < 0.004) return;
        put(u0, u1, v0, v1, y0, y1, col);
      };
      // the slopes themselves: drawn as slopes where they can be, and there the courses are only counted
      const smooth = H.free && !!put.at;
      const Q = smooth ? function (u0, u1, v0, v1, y0, y1, col) { ghost = true; try { P(u0, u1, v0, v1, y0, y1, col); } finally { ghost = false; } } : P;
      const res = { base: base, run: run, eave: eave, top: base };
      const fasc = o.fascia, gut = smooth ? null : o.gutter, sof = o.soffit;
      const fH = o.fasciaH || 0.2;
      if (kind === "gable") {
        const hv0 = C + eave;
        const n = Math.max(1, Math.ceil((hv0 - rh) / run));
        const thick = Math.max(run * 1.5, 0.22);
        const uo = A + rake;
        for (let i = 0; i < n; i++) {
          const y0 = base + i * step, y1 = y0 + step;
          const hv = Math.max(rh, hv0 - i * run);
          const col = (i % 2) ? roof2 : roof;
          if (hv - thick > 0.02 && o.core != null) {
            Q(uc - uo, uc + uo, vc + hv - thick, vc + hv, y0, y1, col);
            Q(uc - uo, uc + uo, vc - hv, vc - hv + thick, y0, y1, col);
            const cc = o.coreAlt != null && (i % 2) ? o.coreAlt : o.core;
            Q(uc - A - cp, uc + A + cp, vc - hv + thick, vc + hv - thick, y0, y1, cc);
          } else {
            Q(uc - uo, uc + uo, vc - hv, vc + hv, y0, y1, col);
          }
          if (o.rakeBoard && fasc != null && !smooth) {
            const bw = Math.min(hv, run + 0.07);
            for (const su of [-1, 1]) {
              const ua = su > 0 ? uc + uo : uc - uo - 0.035, ub = ua + 0.035;
              P(ua, ub, vc + hv - bw, vc + hv, y0 - 0.02, y1, fasc);
              P(ua, ub, vc - hv, vc - hv + bw, y0 - 0.02, y1, fasc);
            }
          }
        }
        res.top = base + n * step;
        if (o.ridge != null) Q(uc - uo - 0.02, uc + uo + 0.02, vc - rh - 0.07, vc + rh + 0.07, res.top - 0.03, res.top + 0.08, o.ridge);
        for (const sv of [-1, 1]) {
          const vin = vc + sv * C, vout = vc + sv * hv0;
          if (sof != null) P(uc - uo, uc + uo, Math.min(vin, vout), Math.max(vin, vout), base - 0.03, base, sof);
          if (fasc != null) P(uc - uo - 0.035, uc + uo + 0.035, sv > 0 ? vout : vout - 0.035, sv > 0 ? vout + 0.035 : vout, base - fH + step, base + (smooth ? fasciaTop(pitch) : step + 0.02), fasc);
          if (gut != null) P(uc - uo, uc + uo, sv > 0 ? vout + 0.035 : vout - 0.15, sv > 0 ? vout + 0.15 : vout - 0.035, base - 0.03, base + 0.1, gut);
        }
        res.hv = function (y) { return hv0 - (y - base) / pitch; };
        res.uo = uo;
      } else if (kind === "hip" || kind === "pyr") {
        const hv0 = C + eave, hu0 = A + eave;
        // the courses stop when the SHORTER side closes: the ridge runs along
        // the longer one (a pyramid when they are equal)
        let n = Math.max(1, Math.ceil((Math.min(hu0, hv0) - rh) / run));
        // a truncated hip (a mansard's lower slope): stop at maxH
        if (o.maxH != null) n = Math.min(n, Math.max(1, Math.round(o.maxH / step)));
        for (let i = 0; i < n; i++) {
          const y0 = base + i * step, y1 = y0 + step;
          const hv = Math.max(rh, hv0 - i * run), hu = Math.max(rh, hu0 - i * run);
          const col = (i % 2) ? roof2 : roof;
          Q(uc - hu, uc + hu, vc - hv, vc + hv, y0, y1, col);
          if (o.hipCaps && o.ridge != null && hv > 0.25 && hu > 0.25 && !smooth) {
            for (const su of [-1, 1]) for (const sv of [-1, 1]) {
              const ua = uc + su * hu, va = vc + sv * hv;
              P(Math.min(ua, ua - su * 0.13), Math.max(ua, ua - su * 0.13), Math.min(va, va - sv * 0.13), Math.max(va, va - sv * 0.13), y0, y1 + 0.03, o.ridge);
            }
          }
        }
        res.top = base + n * step;
        const hu = Math.max(rh, hu0 - n * run), hvT = Math.max(rh, hv0 - n * run);
        res.huTop = Math.max(rh, hu0 - (n - 1) * run); res.hvTop = Math.max(rh, hv0 - (n - 1) * run); res.uc = uc; res.vc = vc;
        if (o.ridge != null && o.maxH == null) Q(uc - hu - 0.04, uc + hu + 0.04, vc - hvT - 0.06, vc + hvT + 0.06, res.top - 0.03, res.top + 0.08, o.ridge);
        // the eave ring: soffit, fascia, gutter on all four sides
        const ring = function (col, d0, d1, ya, yb) {
          // d0..d1: offsets from the roof's outer edge (negative = inward)
          P(uc - hu0 - d1, uc + hu0 + d1, vc + hv0 + d0, vc + hv0 + d1, ya, yb, col);
          P(uc - hu0 - d1, uc + hu0 + d1, vc - hv0 - d1, vc - hv0 - d0, ya, yb, col);
          P(uc + hu0 + d0, uc + hu0 + d1, vc - hv0 - d0, vc + hv0 + d0, ya, yb, col);
          P(uc - hu0 - d1, uc - hu0 - d0, vc - hv0 - d0, vc + hv0 + d0, ya, yb, col);
        };
        if (sof != null) {
          P(uc - hu0, uc + hu0, vc + C, vc + hv0, base - 0.03, base, sof);
          P(uc - hu0, uc + hu0, vc - hv0, vc - C, base - 0.03, base, sof);
          P(uc + A, uc + hu0, vc - C, vc + C, base - 0.03, base, sof);
          P(uc - hu0, uc - A, vc - C, vc + C, base - 0.03, base, sof);
        }
        if (fasc != null) ring(fasc, 0, 0.035, base - fH + step, base + (smooth ? fasciaTop(pitch) : step + 0.02));
        if (gut != null) ring(gut, 0.035, 0.15, base - 0.03, base + 0.1);
        res.hv = function (y) { return hv0 - (y - base) / pitch; };
      } else if (kind === "shed") {
        // high side at v0 (into a wall), falls toward v1
        const hv1 = R.v1 + eave, v0 = R.v0 - (o.back != null ? o.back : 0);
        const n = Math.max(1, Math.ceil((hv1 - v0 - 0.12) / run));
        const uo = A + rake;
        for (let i = 0; i < n; i++) {
          const y0 = base + i * step, y1 = y0 + step;
          const v1 = hv1 - i * run;
          if (v1 - v0 < 0.06) break;
          Q(uc - uo, uc + uo, v0, v1, y0, y1, (i % 2) ? roof2 : roof);
          if (o.rakeBoard && fasc != null && !smooth) for (const su of [-1, 1]) {
            const ua = su > 0 ? uc + uo : uc - uo - 0.035;
            P(ua, ua + 0.035, Math.max(v0, v1 - run - 0.07), v1, y0 - 0.02, y1, fasc);
          }
        }
        res.top = base + n * step;
        if (sof != null) P(uc - uo, uc + uo, R.v1, hv1, base - 0.03, base, sof);
        if (fasc != null) P(uc - uo - 0.035, uc + uo + 0.035, hv1, hv1 + 0.035, base - fH + step, base + (smooth ? fasciaTop(pitch) : step + 0.02), fasc);
        if (gut != null) P(uc - uo, uc + uo, hv1 + 0.035, hv1 + 0.15, base - 0.03, base + 0.1, gut);
      }
      if (smooth) H.roofs.push(prism(put.at, kind, uc, vc, A, C, eave, rake, base, pitch, R, o, [clipU0, clipU1, clipV0, clipV1]));
      if (smooth) slopes(put.at, R, o, { kind: kind, pitch: pitch, eave: eave, rake: rake, uc: uc, vc: vc, A: A, C: C, base: base, cp: cp,
        clips: [[0, clipU0, true], [0, clipU1, false], [1, clipV0, true], [1, clipV1, false]] });
      return res;
    }

    /* THE SAME ROOF, SLOPED. at(u, v, y) -> a corner. The covering lies TH over
       the line the courses climb (the deck and one lap), its butt end hangs
       3 cm past the fascia; under it the barge boards, the gable walls, the
       ridge and hip caps, the gutter. */
    const TH = 0.07, DRIP = function (pitch) { return Math.min(0.06, 0.09 / pitch); };
    const fasciaTop = function (pitch) { return clamp(TH - 0.012 - 0.035 * pitch, -0.03, 0.05); };
    function slopes(at, R, o, g) {
      const mat = roofMat(o), roof = o.roof, uc = g.uc, vc = g.vc, A = g.A, C = g.C, base = g.base, pitch = g.pitch, drip = DRIP(pitch);
      const cap = o.ridge != null ? o.ridge : shade(roof, 0.86), fasc = o.fascia, metal = mat === "seam" || mat === "corrugated";
      // (the hips and the ridge are capped in the roof's own shingles; o.capMetal: in rolled lead or zinc, the ridge colour)
      const shingled = !o.capMetal && (mat === "slate" || mat === "asphalt" || mat === "shake"), capCol = shade(roof, 0.93);
      const cut = function (pts) { for (const c of g.clips) { if (Math.abs(c[1]) < 1e8) pts = clipPoly(pts, c[0], c[1], c[2]); if (pts.length < 3) return null; } return pts; };
      const W = function (p) { return at(p[0], p[1], p[2]); };
      const dir = function (u, v, y) { const a = at(0, 0, 0), b = at(u, v, y); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
      const cover = function (pts, n, m, col, from, bare) {
        const q = cut(pts); if (!q) return;
        const L = q.map(W).filter(function (p, i, a) { return !near2(p, a[(i + 1) % a.length]); });
        if (L.length > 2) H.cover(L, dir(n[0], n[1], n[2]), m, col, { at: from ? W(from) : null, bare: bare });
      };
      const face = function (pts, n, col, k) {
        const each = Array.isArray(k), q = cut(each ? pts.map(function (p, i) { return [p[0], p[1], p[2], k[i]]; }) : pts);
        if (q) mesh.poly(q.map(W), dir(n[0], n[1], n[2]), col, each ? q.map(function (p) { return p[3]; }) : k);
      };
      // a cap over the line p-q where two slopes with normals n1, n2 meet
      const ridgeCap = function (p, q, n1, n2, wid) {
        const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(d[0], d[1], d[2]);
        if (l < 0.15) return;
        for (const n of [n1, n2]) {
          const nl = Math.hypot(n[0], n[1], n[2]);
          let w = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]];
          const wl = Math.hypot(w[0], w[1], w[2]) || 1, dn = w[2] > 0 ? -1 : 1;              // down the slope
          w = [w[0] / wl * dn * wid, w[1] / wl * dn * wid, w[2] / wl * dn * wid];
          const up = 0.035, off = 0.014, e = [n[0] / nl * off, n[1] / nl * off, n[2] / nl * off];
          const leaf = [[p[0], p[1], p[2] + up], [q[0], q[1], q[2] + up], [q[0] + w[0] + e[0], q[1] + w[1] + e[1], q[2] + w[2] + e[2]], [p[0] + w[0] + e[0], p[1] + w[1] + e[1], p[2] + w[2] + e[2]]];
          if (shingled) cover(leaf, n, mat, capCol, null); else face(leaf, n, cap, [1.06, 1.06, 0.92, 0.92]);
        }
      };
      // the gutter along v = vo (sv: which way is out), and where a downpipe can leave it
      const gutter = function (axis, vo, sg, a0, a1) {
        const c = o.gutter; if (c == null) return;
        const pt = function (a, d, y) { return axis ? [a, vo + sg * d, y] : [vo + sg * d, a, y]; }, no = function (d, y) { return axis ? [0, sg * d, y] : [sg * d, 0, y]; };
        const y0 = base - 0.075, y1 = base + 0.045, d0 = 0.036, d1 = 0.10, d2 = 0.145;
        face([pt(a0, d1, y0), pt(a1, d1, y0), pt(a1, d2, y1 - 0.02), pt(a0, d2, y1 - 0.02)], no(1, -0.4), c, [0.9, 0.9, 1, 1]);
        face([pt(a0, d2, y1 - 0.02), pt(a1, d2, y1 - 0.02), pt(a1, d2, y1), pt(a0, d2, y1)], no(1, 0), c, 1.08);
        face([pt(a0, d0, y0), pt(a1, d0, y0), pt(a1, d1, y0), pt(a0, d1, y0)], no(0, -1), c, 0.7);
        face([pt(a0, d0, y1 - 0.045), pt(a1, d0, y1 - 0.045), pt(a1, d2, y1 - 0.045), pt(a0, d2, y1 - 0.045)], no(0, 1), shade(c, 0.42));
        for (const e of [[a0, -1], [a1, 1]]) face([pt(e[0], d0, y0), pt(e[0], d1, y0), pt(e[0], d2, y1), pt(e[0], d0, y1)], axis ? [e[1], 0, 0] : [0, e[1], 0], c, 0.86);
      };
      if (g.kind === "gable") {
        const hv0 = C + g.eave, uo = A + g.rake, top = base + TH + hv0 * pitch, ov = hv0 + drip, yo = base + TH - drip * pitch, uu = uo + (fasc != null ? 0.05 : 0);
        const u0 = o.oneEnd ? uc - A : uc - uu, u1 = uc + uu;
        for (const sv of [-1, 1]) {
          cover([[u0, vc + sv * ov, yo], [u1, vc + sv * ov, yo], [u1, vc, top], [u0, vc, top]], [0, sv * pitch, 1], mat, roof, [uc, vc + sv * ov, yo]);
          // the butt of the first course
          face([[u0, vc + sv * ov, yo - 0.022], [u1, vc + sv * ov, yo - 0.022], [u1, vc + sv * ov, yo], [u0, vc + sv * ov, yo]], [0, sv, 0], shade(roof, 0.6));
          for (const su of o.oneEnd ? [1] : [-1, 1]) {
            const ue = uc + su * uo, ui = uc + su * (A + g.cp - 0.005), dn = 0.09;
            // under the verge
            face([[ue, vc + sv * hv0, base + TH - dn], [ui, vc + sv * hv0, base + TH - dn], [ui, vc, top - dn], [ue, vc, top - dn]], [0, -sv * pitch, -1], o.soffit != null ? o.soffit : fasc != null ? fasc : shade(roof, 0.7), 0.72);
            if (fasc != null) {
              const w = o.rakeW || (o.rakeBoard ? 0.19 : 0.13), uf = ue + su * 0.035;
              face([[uf, vc + sv * (hv0 + 0.035), base + TH - w], [uf, vc + sv * (hv0 + 0.035), base + TH - 0.035 * pitch - 0.004], [uf, vc, top - 0.004], [uf, vc, top - w]], [su, 0, 0], fasc);
              face([[ue, vc + sv * (hv0 + 0.035), base + TH - w], [uf, vc + sv * (hv0 + 0.035), base + TH - w], [uf, vc, top - w], [ue, vc, top - w]], [0, 0, -1], fasc, 0.66);
            } else face([[uc + su * uu, vc + sv * ov, yo - 0.05], [uc + su * uu, vc + sv * ov, yo], [uc + su * uu, vc, top], [uc + su * uu, vc, top - 0.05]], [su, 0, 0], shade(roof, 0.62));
          }
          gutter(1, vc + sv * hv0, sv, u0 + 0.03, u1 - 0.03);
        }
        if (o.core != null) for (const su of o.oneEnd ? [1] : [-1, 1]) {
          const ug = uc + su * (A + g.cp), h1 = base + TH + g.eave * pitch - 0.05, n = [su, 0, 0];
          cover([[ug, vc - C, base], [ug, vc + C, base], [ug, vc + C, h1], [ug, vc, top - 0.05], [ug, vc - C, h1]], n, o.coreMat || "paint", o.core, [ug, vc - C, base]);
          if (g.cp > 0.03) {
            face([[ug, vc - C, base], [ug, vc + C, base], [uc + su * A, vc + C, base], [uc + su * A, vc - C, base]], [0, 0, -1], o.core, 0.6);
            for (const sv of [-1, 1]) face([[ug, vc + sv * C, base], [uc + su * A, vc + sv * C, base], [uc + su * A, vc + sv * C, h1], [ug, vc + sv * C, h1]], [0, sv, 0], o.core, 0.8);
          }
        }
        if (o.ridge !== null || !metal) ridgeCap([u0, vc, top], [u1, vc, top], [0, pitch, 1], [0, -pitch, 1], mat === "tile" ? 0.17 : 0.14);
      } else if (g.kind === "hip" || g.kind === "pyr") {
        const hv0 = C + g.eave + drip, hu0 = A + g.eave + drip, y0 = base + TH - drip * pitch, k = Math.min(Math.min(hu0, hv0), o.maxH != null ? o.maxH / pitch + drip : 1e9), top = y0 + k * pitch, ru = hu0 - k, rv = hv0 - k;
        for (const s1 of [-1, 1]) {
          cover([[uc - hu0, vc + s1 * hv0, y0], [uc + hu0, vc + s1 * hv0, y0], [uc + ru, vc + s1 * rv, top], [uc - ru, vc + s1 * rv, top]], [0, s1 * pitch, 1], mat, roof, [uc, vc + s1 * hv0, y0]);
          cover([[uc + s1 * hu0, vc - hv0, y0], [uc + s1 * hu0, vc + hv0, y0], [uc + s1 * ru, vc + rv, top], [uc + s1 * ru, vc - rv, top]], [s1 * pitch, 0, 1], mat, roof, [uc + s1 * hu0, vc, y0]);
          face([[uc - hu0, vc + s1 * hv0, y0 - 0.022], [uc + hu0, vc + s1 * hv0, y0 - 0.022], [uc + hu0, vc + s1 * hv0, y0], [uc - hu0, vc + s1 * hv0, y0]], [0, s1, 0], shade(roof, 0.6));
          face([[uc + s1 * hu0, vc - hv0, y0 - 0.022], [uc + s1 * hu0, vc + hv0, y0 - 0.022], [uc + s1 * hu0, vc + hv0, y0], [uc + s1 * hu0, vc - hv0, y0]], [s1, 0, 0], shade(roof, 0.6));
          for (const s2 of [-1, 1]) ridgeCap([uc + s1 * hu0, vc + s2 * hv0, y0], [uc + s1 * ru, vc + s2 * rv, top], [s1 * pitch, 0, 1], [0, s2 * pitch, 1], mat === "tile" ? 0.15 : 0.12);
          gutter(1, vc + s1 * (hv0 - drip), s1, uc - hu0 - 0.09, uc + hu0 + 0.09);
          gutter(0, uc + s1 * (hu0 - drip), s1, vc - hv0 - 0.005, vc + hv0 + 0.005);
        }
        if (o.maxH != null || ru > 0.02 && rv > 0.02) face([[uc - ru, vc - rv, top], [uc + ru, vc - rv, top], [uc + ru, vc + rv, top], [uc - ru, vc + rv, top]], [0, 0, 1], roof, 0.8);
        else if (ru > 0.1) ridgeCap([uc - ru, vc, top], [uc + ru, vc, top], [0, pitch, 1], [0, -pitch, 1], mat === "tile" ? 0.17 : 0.14);
        else if (rv > 0.1) ridgeCap([uc, vc - rv, top], [uc, vc + rv, top], [pitch, 0, 1], [-pitch, 0, 1], mat === "tile" ? 0.17 : 0.14);
        if (o.soffit == null) face([[uc - hu0, vc - hv0, base], [uc + hu0, vc - hv0, base], [uc + hu0, vc + hv0, base], [uc - hu0, vc + hv0, base]], [0, 0, -1], shade(roof, 0.55));
      } else if (g.kind === "shed") {
        const v0 = R.v0 - (o.back != null ? o.back : 0), hv1 = R.v1 + g.eave, ov = hv1 + drip, yo = base + TH - drip * pitch, hi = base + TH + (hv1 - v0) * pitch, uo = A + g.rake, uu = uo + (fasc != null ? 0.05 : 0);
        cover([[uc - uu, ov, yo], [uc + uu, ov, yo], [uc + uu, v0, hi], [uc - uu, v0, hi]], [0, pitch, 1], mat, roof, [uc, ov, yo]);
        face([[uc - uu, ov, yo - 0.022], [uc + uu, ov, yo - 0.022], [uc + uu, ov, yo], [uc - uu, ov, yo]], [0, 1, 0], shade(roof, 0.6));
        const under = o.soffit != null ? o.soffit : fasc != null ? fasc : shade(roof, 0.6), end = o.core != null ? o.core : fasc != null ? fasc : shade(roof, 0.7);
        face([[uc - uo, v0, base + 0.004], [uc + uo, v0, base + 0.004], [uc + uo, hv1, base + 0.004], [uc - uo, hv1, base + 0.004]], [0, 0, -1], under, 0.72);
        for (const su of [-1, 1]) {
          const ue = uc + su * uo, uf = ue + su * 0.035, w = 0.15;
          face([[uc + su * (A + 0.004), v0, base], [uc + su * (A + 0.004), hv1, base], [uc + su * (A + 0.004), hv1, base + 0.05], [uc + su * (A + 0.004), v0, hi - TH - 0.02]], [su, 0, 0], end, 0.9);
          face([[ue, hv1, base - 0.02], [ue, v0, hi - 0.11], [uc + su * A, v0, hi - 0.11], [uc + su * A, hv1, base - 0.02]], [0, -pitch, -1], under, 0.7);
          if (fasc != null) face([[uf, hv1 + 0.035, base + TH - w], [uf, hv1 + 0.035, base + TH - 0.035 * pitch - 0.004], [uf, v0, hi - 0.004], [uf, v0, hi - w]], [su, 0, 0], fasc);
          else face([[uc + su * uu, ov, yo - 0.05], [uc + su * uu, ov, yo], [uc + su * uu, v0, hi], [uc + su * uu, v0, hi - 0.05]], [su, 0, 0], shade(roof, 0.62));
        }
        // the flashing where it meets the wall
        if (o.flash !== false) face([[uc - uu, v0 + 0.05, hi - 0.05 * pitch + 0.012], [uc + uu, v0 + 0.05, hi - 0.05 * pitch + 0.012], [uc + uu, v0 + 0.025, hi + 0.10], [uc - uu, v0 + 0.025, hi + 0.10]], [0, 1, 0.3], 0x7d8286);
        gutter(1, hv1, 1, uc - uo, uc + uo);
      }
    }
    H.stack = stack;
    H.roof = function (o) {
      if (H.ctx && H.ctx.openRoof) {
        const base = (o && o.base != null) ? o.base : H.rTop;
        const step = (o && o.step) || 0.15, pitch = (o && o.pitch) || 0.6;
        const eave = (o && o.eave != null) ? o.eave : 0.45;
        if (F && F.parapet && (!o || !o.rect) && !H._openParapet) {
          H._openParapet = true;
          const wall = (o && o.core != null) ? o.core : H.base;
          const cap = (o && (o.fascia != null ? o.fascia : o.ridge)) != null ? (o.fascia != null ? o.fascia : o.ridge) : shade(wall, 0.8);
          F.parapet(H.ctx, Math.max(0.6, H.PP || 0.75), 0.3, wall, cap);
        }
        return { base: base, run: step / pitch, eave: eave, top: base, hv: function () { return 0; }, uo: 0, huTop: 0, hvTop: 0 };
      }
      const R0 = o.rect || { x0: -H.W / 2, x1: H.W / 2, z0: -H.D / 2, z1: H.D / 2 };
      const ax = o.axis || "x";
      let put, R, at = ax === "x" ? function (u, v) { return [u, v]; } : function (u, v) { return [v, u]; };
      if (ax === "x") {
        put = function (u0, u1, v0, v1, y0, y1, col) { H.ab(u0, u1, y0, y1, v0, v1, col); };
        put.at = function (u, v, y) { return [u, y, v]; };
        R = { u0: R0.x0, u1: R0.x1, v0: R0.z0, v1: R0.z1 };
      } else {
        put = function (u0, u1, v0, v1, y0, y1, col) { H.ab(v0, v1, y0, y1, u0, u1, col); };
        put.at = function (u, v, y) { return [v, y, u]; };
        R = { u0: R0.z0, u1: R0.z1, v0: R0.x0, v1: R0.x1 };
      }
      if (o.flipShed) {
        // a shed falling toward -v: mirror v
        const put0 = put;
        put = function (u0, u1, v0, v1, y0, y1, col) { put0(u0, u1, -v1, -v0, y0, y1, col); };
        put.at = function (u, v, y) { return put0.at(u, -v, y); };
        R = { u0: R.u0, u1: R.u1, v0: -R.v1, v1: -R.v0 };
      }
      const r = stack(put, R, o);
      if (!o.rect || o.main) {
        const kind = o.kind || "gable", hip = kind === "hip" || kind === "pyr", uc = (R.u0 + R.u1) / 2, vc = (R.v0 + R.v1) / 2, A = (R.u1 - R.u0) / 2 + r.eave, C = (R.v1 - R.v0) / 2 + r.eave;
        H._main = { axis: ax, kind: kind, base: o.base, eave: r.eave, rake: o.rake, pitch: o.pitch, gutter: o.gutter, roof: o.roof, top: r.top, mat: roofMat(o),
          yAt: function (x, z) { const u = ax === "x" ? x : z, v = ax === "x" ? z : x; let k = C - Math.abs(v - vc); if (hip) k = Math.min(k, A - Math.abs(u - uc)); return o.base + 0.07 + Math.max(0, k) * o.pitch; } };
      }
      return r;
    };
    // a roof in face terms: u = t along the face, v = o out from it (a shed
    // over a porch falls away from the wall). Clipped at the wall plane.
    H.roofF = function (f, t0, t1, o0, o1, o) {
      const put = function (u0, u1, v0, v1, y0, y1, col) { H.fb(f, u0, u1, y0, y1, v0, v1, col); };
      put.at = function (u, v, y) { return H.at(f, u, y, v); };
      return stack(put, { u0: t0, u1: t1, v0: o0, v1: o1 }, Object.assign({ v0clip: o.v0clip != null ? o.v0clip : -0.02 }, o));
    };
    /* A CROSS GABLE: a gable whose ridge runs OUT through face f, its
       gable end standing in that face's plane (o.coreProj proud). tc, wg: its
       centre and width along the face; it runs `back` metres into the house
       (where the main roof swallows it), and o.out metres before the wall (a
       portico's). Same options as H.roof. */
    H.crossGable = function (f, tc, wg, back, o) {
      if (H.ctx && H.ctx.openRoof) {
        const base = (o && o.base != null) ? o.base : H.rTop;
        return { base: base, run: 0.2, eave: 0.2, top: base, hv: function () { return 0; }, uo: 0 };
      }
      const put = function (u0, u1, v0, v1, y0, y1, col) { H.fb(f, v0, v1, y0, y1, u0, u1, col); };
      put.at = function (u, v, y) { return H.at(f, v, y, u); };
      return stack(put, { u0: -back, u1: (o && o.out) || 0, v0: tc - wg / 2, v1: tc + wg / 2 }, Object.assign({ kind: "gable", oneEnd: true }, o));
    };
    // a flat roof's edge: a deep fascia slab oversailing the walls by `ov`,
    // `h` thick, its top at y (desert modern, the tech house, a porch deck)
    H.slab = function (y, h, ov, col, rect, edgeCol) {
      const R = rect || { x0: -H.W / 2, x1: H.W / 2, z0: -H.D / 2, z1: H.D / 2 };
      H.ab(R.x0 - ov, R.x1 + ov, y - h, y, R.z0 - ov, R.z1 + ov, col);
      if (edgeCol != null) H.ab(R.x0 - ov - 0.02, R.x1 + ov + 0.02, y - h - 0.02, y - h + 0.06, R.z0 - ov - 0.02, R.z1 + ov + 0.02, edgeCol);
    };

    /* ---- A DORMER on a gable or hip slope ----------------------------------------
       r: the roof H.roof returned; axis: its ridge axis; side +-1 (which
       slope), u: position along the ridge, w: window width, h: window height,
       cols { cheek, trim, roof, roof2, glass }. The dormer's face stands
       `set` metres inside the wall line; its own little gable ridges run
       back into the main slope. */
    H.dormer = function (r, axis, side, u, w, h, cols, o) {
      if (H.ctx && H.ctx.openRoof) return { ySill: H.rTop, yTop: H.rTop };
      o = o || {};
      // C: the wall line's distance from the ridge on this slope; vc: where the
      // ridge line is (a roof over a gallery is not centred on the house)
      const C = o.C != null ? o.C : (axis === "x" ? H.D : H.W) / 2;
      const vc = o.vc || 0;
      const set = o.set != null ? o.set : 0.35;
      const vF = C - set;                                   // the dormer face, from the ridge line
      const ySill = r.base + (C + r.eave - vF) * (o.pitch || 0.8) + 0.12;
      const jw = 0.12, ow = w + 2 * jw;
      const yTop = ySill + h + 0.16;
      const pitchM = o.pitch || 0.8;
      // how far back the cheeks must run before the main slope swallows them
      const back = (yTop + 0.25 - r.base) / pitchM - (C + r.eave - vF);
      const dep = Math.max(0.6, back + 0.2);
      const putV = function (u0, u1, v0, v1, y0, y1, col) {
        // v measured from the ridge line toward this slope's eave
        const va = vc + (side > 0 ? v0 : -v1), vb = vc + (side > 0 ? v1 : -v0);
        if (axis === "x") H.ab(u0, u1, y0, y1, va, vb, col); else H.ab(va, vb, y0, y1, u0, u1, col);
      };
      // the cheeks + front wall
      putV(u - ow / 2, u + ow / 2, vF - dep, vF, ySill - 0.3, yTop, cols.cheek);
      // the trim frame, glass and sill on the front
      putV(u - ow / 2 - 0.02, u - w / 2, vF, vF + 0.04, ySill, yTop - 0.02, cols.trim);
      putV(u + w / 2, u + ow / 2 + 0.02, vF, vF + 0.04, ySill, yTop - 0.02, cols.trim);
      putV(u - ow / 2 - 0.02, u + ow / 2 + 0.02, vF, vF + 0.04, yTop - 0.14, yTop, cols.trim);
      // (proud of the front wall, which runs across the whole dormer: 2 cm
      // behind it nobody ever saw the window, only its frame round a blank panel)
      putV(u - w / 2, u + w / 2, vF - 0.03, vF + 0.012, ySill + 0.02, yTop - 0.14, cols.glass);
      if (!ctx.lite) putV(u - w / 2, u + w / 2, vF - 0.01, vF + 0.03, (ySill + yTop - 0.14) / 2 - 0.025, (ySill + yTop - 0.14) / 2 + 0.025, cols.trim);
      if (!ctx.lite) putV(u - ow / 2 - 0.06, u + ow / 2 + 0.06, vF - 0.02, vF + 0.08, ySill - 0.06, ySill + 0.02, cols.trim);
      // its roof: a little gable, ridge running back into the slope
      const put2 = function (uu0, uu1, vv0, vv1, y0, y1, col) { putV(vv0, vv1, uu0, uu1, y0, y1, col); };
      put2.at = function (uu, vv, y) { const v = vc + (side > 0 ? uu : -uu); return axis === "x" ? [vv, y, v] : [v, y, vv]; };
      // in put2, u is "back along the dormer" (the main v), v is across it (the main u)
      const kind = o.kind || "gable";
      if (kind === "shed") {
        putV(u - ow / 2 - 0.12, u + ow / 2 + 0.12, vF - dep, vF + 0.22, yTop, yTop + 0.14, cols.roof);
        putV(u - ow / 2 - 0.12, u + ow / 2 + 0.12, vF + 0.18, vF + 0.22, yTop - 0.1, yTop + 0.14, cols.trim);
      } else {
        stack(put2, { u0: vF - dep, u1: vF, v0: u - ow / 2, v1: u + ow / 2 }, {
          kind: kind === "hip" ? "hip" : "gable", base: yTop, pitch: o.dPitch || 1.0, step: 0.12, eave: 0.14, rake: 0.18,
          roof: cols.roof, roof2: cols.roof2, core: cols.cheek, coreProj: 0.02, fascia: ctx.lite ? null : cols.trim, rakeBoard: !ctx.lite, oneEnd: true, mat: o.mat, coreMat: o.coreMat, u1clip: vF + 0.24 });
      }
      return { ySill: ySill, yTop: yTop };
    };

    /* ---- A CHIMNEY -------------------------------------------------------------------
       Exterior (o.f set: a breast up a gable end at tangent t, `dp` deep, with
       weathered shoulders) or interior (o.x, o.z: a stack rising out of the
       roof). top: the cap's top (keep it 0.6-0.9 m over the ridge).
       cols { brick, cap, pot }.                                            */
    H.chimney = function (o) {
      if (!o.f && H.ctx && H.ctx.openRoof) return;
      const w = o.w || 0.9, dp = o.dp || 0.6, top = o.top, brick = o.brick, cap = o.cap != null ? o.cap : shade(brick, 1.12);
      const pot = o.pot != null ? o.pot : 0x7a4a36;
      let box;
      if (o.f) {
        const f = o.f, t = o.t || 0;
        box = function (hw, y0, y1, d0, d1, col) { H.fb(f, t - hw, t + hw, y0, y1, d0, d1, col); };
        const sh = o.shoulder != null ? o.shoulder : H.rTop - 0.8;    // where the breast narrows
        // the breast, wide to the shoulder, then the stack
        box(w * 0.68, 0, sh, 0, dp + 0.12, brick);
        for (let i = 0; i < 3; i++) box(w * 0.68 - (w * 0.18) * (i + 1) / 3, sh + i * 0.14, sh + (i + 1) * 0.14, 0, dp + 0.12 - 0.04 * (i + 1), shade(brick, 0.94));
        box(w / 2, sh + 0.42, top - 0.3, 0, dp, brick);
        box(w / 2 + 0.07, top - 0.3, top - 0.16, -0.04, dp + 0.07, cap);
        box(w / 2 + 0.035, top - 0.16, top - 0.06, -0.02, dp + 0.035, shade(cap, 0.92));
        const nPot = o.pots != null ? o.pots : (w > 0.8 ? 2 : 1);
        for (let i = 0; i < nPot; i++) {
          const tt = nPot === 1 ? 0 : (i ? 1 : -1) * w * 0.22;
          if (H.free) mesh.tube(H.at(f, t + tt, top - 0.07, dp * 0.5), H.at(f, t + tt, top + 0.3, dp * 0.5), 0.12, 0.095, pot, 8, 0.25);
          else H.fb(f, t + tt - 0.1, t + tt + 0.1, top - 0.06, top + 0.32, dp * 0.5 - 0.1, dp * 0.5 + 0.1, pot);
        }
        if (H.free && o.mat !== null) {
          const m = o.mat || "brick", wd = w * 0.68, d1 = dp + 0.12, q = function (t0, t1, y0, y1, oo) { H.cover([H.at(f, t0, y0, oo), H.at(f, t1, y0, oo), H.at(f, t1, y1, oo), H.at(f, t0, y1, oo)], H.nrm(f), m, brick, { bare: true }); };
          const side = function (sg, hw, y0, y1, d) { H.cover([H.at(f, t + sg * hw, y0, 0.02), H.at(f, t + sg * hw, y0, d), H.at(f, t + sg * hw, y1, d), H.at(f, t + sg * hw, y1, 0.02)], f.horiz ? [sg, 0, 0] : [0, 0, sg], m, brick, { bare: true }); };
          q(t - wd, t + wd, 0.3, sh, d1 + 0.006); q(t - w / 2, t + w / 2, sh + 0.42, top - 0.3, dp + 0.006);
          for (const sg of [-1, 1]) { side(sg, wd + 0.006, 0.3, sh, d1); side(sg, w / 2 + 0.006, sh + 0.42, top - 0.3, dp); }
        }
        H.fb(f, t - w * 0.68 - 0.05, t + w * 0.68 + 0.05, 0, 0.3, 0, dp + 0.18, shade(brick, 0.8));
      } else {
        const x = o.x, z = o.z, y0 = o.y0 != null ? o.y0 : H.rTop;
        const hx = (o.alongX !== false ? w : dp) / 2, hz = (o.alongX !== false ? dp : w) / 2;
        H.ab(x - hx, x + hx, y0, top - 0.3, z - hz, z + hz, brick);
        H.ab(x - hx - 0.07, x + hx + 0.07, top - 0.3, top - 0.16, z - hz - 0.07, z + hz + 0.07, cap);
        H.ab(x - hx - 0.035, x + hx + 0.035, top - 0.16, top - 0.06, z - hz - 0.035, z + hz + 0.035, shade(cap, 0.92));
        const nPot = o.pots != null ? o.pots : (w > 0.8 ? 2 : 1);
        for (let i = 0; i < nPot; i++) {
          const off = nPot === 1 ? 0 : (i ? 1 : -1) * Math.max(hx, hz) * 0.45;
          const px = o.alongX !== false ? x + off : x, pz = o.alongX !== false ? z : z + off;
          if (H.free) mesh.tube([px, top - 0.07, pz], [px, top + 0.3, pz], 0.12, 0.095, pot, 8, 0.25);
          else H.ab(px - 0.1, px + 0.1, top - 0.06, top + 0.32, pz - 0.1, pz + 0.1, pot);
        }
        if (H.free) {
          const c = [[0, 1], [0, -1], [1, 0], [-1, 0]], yb = Math.max(y0, H.rTop + 0.1);
          for (const n of c) {
            const a = n[0] ? [[x + n[0] * (hx + 0.006), z - hz], [x + n[0] * (hx + 0.006), z + hz]] : [[x - hx, z + n[1] * (hz + 0.006)], [x + hx, z + n[1] * (hz + 0.006)]];
            const nn = [n[0], 0, n[1]];
            if (o.mat !== null) H.cover([[a[0][0], yb, a[0][1]], [a[1][0], yb, a[1][1]], [a[1][0], top - 0.3, a[1][1]], [a[0][0], top - 0.3, a[0][1]]], nn, o.mat || "brick", brick, { bare: true });
          }
          // lead round its foot, where the slope meets it
          const R = H._main;
          if (R) for (const n of c) {
            const at = function (px, pz) { return R.yAt(px, pz); }, d = 0.02;
            const p = n[0] ? [[x + n[0] * (hx + d), z - hz - d], [x + n[0] * (hx + d), z + hz + d]] : [[x - hx - d, z + n[1] * (hz + d)], [x + hx + d, z + n[1] * (hz + d)]];
            mesh.poly([[p[0][0], at(p[0][0], p[0][1]) - 0.03, p[0][1]], [p[1][0], at(p[1][0], p[1][1]) - 0.03, p[1][1]], [p[1][0], at(p[1][0], p[1][1]) + 0.15, p[1][1]], [p[0][0], at(p[0][0], p[0][1]) + 0.15, p[0][1]]], [n[0], 0.1, n[1]], 0x767c80);
          }
        }
      }
    };

    /* ---- A RAIL between t0 and t1 at offset o (a porch balustrade, a
       balcony): a top rail, a bottom rail, balusters at `pitch`. */
    const barPitch = function (p) { return (p || 0.16) * (ctx.lite ? 1.5 : 1); };
    const bar = function (f, t, o, ya, yb, col) {
      if (!H.free) { H.fb(f, t - 0.022, t + 0.022, ya, yb, o - 0.022, o + 0.022, col); return; }
      const a = H.pt(f, t, o); mesh.box(a.x - 0.022, a.x + 0.022, ya, yb, a.z - 0.022, a.z + 0.022, col, "y-y+");
    };
    H.rail = function (f, t0, t1, o, y0, h, col, pitch, wid) {
      const rw = wid || 0.08;
      H.fb(f, t0, t1, y0 + h - 0.07, y0 + h, o - rw / 2 - 0.01, o + rw / 2 + 0.01, col);
      H.fb(f, t0, t1, y0 + 0.08, y0 + 0.14, o - rw / 2, o + rw / 2, col);
      const n = Math.max(1, Math.round((t1 - t0) / barPitch(pitch)));
      for (let i = 1; i < n; i++) bar(f, t0 + (t1 - t0) * i / n, o, y0 + 0.14, y0 + h - 0.07, col);
    };
    // the same rail running OUT from the wall (a porch's end rail): along o
    H.railOut = function (f, t, o0, o1, y0, h, col, pitch) {
      H.fb(f, t - 0.05, t + 0.05, y0 + h - 0.07, y0 + h, o0, o1, col);
      H.fb(f, t - 0.04, t + 0.04, y0 + 0.08, y0 + 0.14, o0, o1, col);
      const n = Math.max(1, Math.round((o1 - o0) / barPitch(pitch)));
      for (let i = 1; i < n; i++) bar(f, t, o0 + (o1 - o0) * i / n, y0 + 0.14, y0 + h - 0.07, col);
    };

    /* ---- A PORCH on face f, t0..t1, `dep` deep. ---------------------------------
       The deck's top is a finger over the host's door sill (0.13; the leaf
       swings in) and over a kerbed street's lawn (0.125), which else covers it. Posts at real spacing (o.bay,
       ~2.4 m), never in the doorway; a beam; a roof (shed / hip / flat / none);
       a rail on the open bays (o.railCol); steps where the walk meets the
       door. o:
         deckCol, postCol, beamCol, post (width) | round (radius: a turned
         or classical column), beamB (beam underside), beamH, roof {...stack
         options, kind}, railCol, skirtCol, ceilCol, noSteps                  */
    H.DECK = 0.15;
    H.porch = function (f, t0, t1, dep, o) {
      const deck = H.DECK;
      H.porches.push({ f: f, t0: t0, t1: t1, dep: dep });
      const dc = o.deckCol, pc = o.postCol, bc = o.beamCol != null ? o.beamCol : pc;
      // deck + its nosing + the skirt under it
      H.fb(f, t0, t1, -0.3, deck - 0.03, 0, dep, o.skirtCol != null ? o.skirtCol : shade(dc, 0.7));
      H.fb(f, t0 - 0.03, t1 + 0.03, deck - 0.03, deck, 0, dep + 0.03, dc);
      H.platF(f, t0, t1, 0, dep, deck);
      if (o.boards) { H.cover([H.at(f, t0 - 0.03, deck + 0.006, 0.02), H.at(f, t1 + 0.03, deck + 0.006, 0.02), H.at(f, t1 + 0.03, deck + 0.006, dep + 0.03), H.at(f, t0 - 0.03, deck + 0.006, dep + 0.03)], [0, 1, 0], "plank", dc, { bare: true }); }
      // posts: at the corners and every ~bay, never in the doorway
      const pw = o.post || 0.16;
      const span = t1 - t0, nb = Math.max(1, Math.round(span / (o.bay || 2.4)));
      const pts = [];
      for (let i = 0; i <= nb; i++) {
        const t = t0 + pw / 2 + 0.04 + (span - pw - 0.08) * i / nb;
        if (f.s === H.doorSide && !H.noDoor && Math.abs(t) < H.doorW / 2 + 0.35 + pw / 2) continue;
        pts.push(t);
      }
      const beamB = o.beamB != null ? o.beamB : Math.min(H.FH - 0.35, 2.75);
      const beamH = o.beamH || 0.24;
      const po = dep - pw / 2 - 0.06;
      for (const t of pts) {
        if (o.round) {
          H.columnF(f, t, po, deck + 0.18, o.round, beamB - deck - 0.18 - 0.14, pc, 12);
          H.fb(f, t - o.round - 0.05, t + o.round + 0.05, deck, deck + 0.18, po - o.round - 0.05, po + o.round + 0.05, pc);
          H.fb(f, t - o.round - 0.06, t + o.round + 0.06, beamB - 0.14, beamB, po - o.round - 0.06, po + o.round + 0.06, pc);
        } else {
          H.fb(f, t - pw / 2, t + pw / 2, deck, beamB, po - pw / 2, po + pw / 2, pc);
          H.fb(f, t - pw / 2 - 0.04, t + pw / 2 + 0.04, deck, deck + 0.22, po - pw / 2 - 0.04, po + pw / 2 + 0.04, pc);
          H.fb(f, t - pw / 2 - 0.03, t + pw / 2 + 0.03, beamB - 0.12, beamB - 0.02, po - pw / 2 - 0.03, po + pw / 2 + 0.03, pc);
          if (o.brackets && H.free) for (const sg of [-1, 1]) {
            // sawn out of a board: a quarter curve from the post to the beam
            const a = 0.34, c = [H.at(f, t + sg * pw / 2, beamB, 0)], n = ctx.lite ? 2 : 5, nn = H.nrm(f), P = function (i, d) { const g = Math.PI / 2 * i / n; return H.at(f, t + sg * (pw / 2 + a * (1 - Math.cos(g))), beamB - a * (1 - Math.sin(g)) - 0.03, d); };
            for (const d of [po + 0.022, po - 0.022]) for (let i = 0; i < n; i++) mesh.poly([H.at(f, t + sg * pw / 2, beamB, d), P(i, d), P(i + 1, d)], d > po ? nn : [-nn[0], 0, -nn[2]], o.brackets);
            for (let i = 0; i < n; i++) mesh.poly([P(i, po - 0.022), P(i + 1, po - 0.022), P(i + 1, po + 0.022), P(i, po + 0.022)], f.horiz ? [sg, -1, 0] : [0, -1, sg], o.brackets, 0.85);
            void c;
          } else if (o.brackets) for (const sg of [-1, 1]) {
            H.fb(f, t + sg * pw / 2 + (sg > 0 ? 0 : -0.22), t + sg * pw / 2 + (sg > 0 ? 0.22 : 0), beamB - 0.1, beamB, po - 0.03, po + 0.03, o.brackets);
            H.fb(f, t + sg * pw / 2 + (sg > 0 ? 0 : -0.1), t + sg * pw / 2 + (sg > 0 ? 0.1 : 0), beamB - 0.28, beamB - 0.1, po - 0.03, po + 0.03, o.brackets);
          }
        }
        H.solidF(f, t - pw / 2, t + pw / 2, deck, beamB, po - pw / 2, po + pw / 2);
      }
      // no room for a post either side of the door: the roof is carried off the wall, on a knee brace at each end
      if (!pts.length) for (const t of [t0 + 0.12, t1 - 0.12]) {
        const w = 0.05, foot = beamB - Math.min(0.85, dep * 0.62), reach = Math.min(dep - 0.12, (beamB - foot) * 1.05);
        H.fb(f, t - w, t + w, foot - 0.1, beamB, 0.02, 0.15, pc);
        if (H.free) H.tubeF(f, [t, foot + 0.05, 0.13], [t, beamB - 0.02, reach], 0.052, pc, 4);
        else H.fb(f, t - w, t + w, beamB - 0.35, beamB, 0.15, reach * 0.5, pc);
        H.fb(f, t - w, t + w, beamB - 0.1, beamB, 0.15, dep - pw - 0.08, pc);
      }
      // a spindle frieze hung under the beam between the posts
      if (o.frieze != null) {
        H.fb(f, t0 + 0.05, t1 - 0.05, beamB - 0.32, beamB - 0.27, po - 0.025, po + 0.025, o.frieze);
        for (let t = t0 + 0.2; t < t1 - 0.15; t += ctx.lite ? 0.4 : 0.2) {
          if (f.s === H.doorSide && !H.noDoor && Math.abs(t) < H.doorW / 2 + 0.2) continue;
          if (H.free) { H.mb(f, t - 0.013, t + 0.013, beamB - 0.27, beamB, po - 0.013, po + 0.013, o.frieze, "y-"); H.mb(f, t - 0.024, t + 0.024, beamB - 0.165, beamB - 0.115, po - 0.024, po + 0.024, o.frieze); }
          else H.fb(f, t - 0.018, t + 0.018, beamB - 0.27, beamB, po - 0.018, po + 0.018, o.frieze);
        }
      }
      // the beam (fascia of the porch), and the ceiling boards
      H.fb(f, t0, t1, beamB, beamB + beamH, dep - pw - 0.08, dep, bc);
      if (o.ceilCol != null) H.fb(f, t0, t1, beamB + beamH - 0.03, beamB + beamH, 0.02, dep - pw - 0.08, o.ceilCol);
      // the rail on every open bay, broken at the steps
      if (o.railCol != null) {
        const ro = po;
        const all = [t0 + 0.04].concat(pts).concat([t1 - 0.04]).sort(function (a, b) { return a - b; });
        for (let i = 0; i < all.length - 1; i++) {
          const a = all[i] + pw / 2, b = all[i + 1] - pw / 2;
          if (b - a < 0.3) continue;
          if (f.s === H.doorSide && !H.noDoor && a < H.doorW / 2 + 0.4 && b > -H.doorW / 2 - 0.4) continue;   // the steps
          H.rail(f, a, b, ro, deck, 0.86, o.railCol, 0.15);
        }
        if (o.endRails !== false) for (const tt of [t0 + pw / 2 + 0.04, t1 - pw / 2 - 0.04]) H.railOut(f, tt, 0.15, po - pw / 2, deck, 0.86, o.railCol, 0.15);
      }
      // steps down to the walk in front of the door
      if (!o.noSteps && f.s === H.doorSide) {
        const sw = Math.min(span - 0.2, H.doorW + 0.8);
        H.fb(f, -sw / 2, sw / 2, -0.3, deck * 0.5, dep, dep + 0.32, o.stepCol != null ? o.stepCol : dc);
        H.platF(f, -sw / 2, sw / 2, dep, dep + 0.32, deck * 0.5);
      }
      // the roof
      let r = null;
      if (o.roof) {
        const R = o.roof;
        const top = beamB + beamH;
        if (R.kind === "flat") {
          H.fb(f, t0 - 0.12, t1 + 0.12, top, top + (R.h || 0.18), -0.02, dep + 0.14, R.roof);
          if (R.fascia != null) H.fb(f, t0 - 0.14, t1 + 0.14, top - 0.02, top + (R.h || 0.18) + 0.02, dep + 0.14, dep + 0.17, R.fascia);
          if (R.rail != null) H.rail(f, t0 - 0.05, t1 + 0.05, dep + 0.05, top + (R.h || 0.18), 0.9, R.rail, 0.15);
          r = { top: top + (R.h || 0.18) };
        } else if (R.kind === "hip") {
          r = H.porchHip(f, t0, t1, dep, top, R);
        } else {
          r = H.roofF(f, t0, t1, 0, dep, Object.assign({ base: top, kind: "shed", eave: 0.22, rake: 0.18 }, R));
        }
      }
      return { beamB: beamB, top: r ? r.top : beamB + beamH, posts: pts, roof: r };
    };
    // a hip roof over a porch: mirror the rectangle into the house so the
    // ridge lands on the wall, and clip at the wall plane
    H.porchHip = function (f, t0, t1, dep, base, o) {
      return H.roofF(f, t0, t1, -dep, dep, Object.assign({ base: base, kind: "hip", eave: 0.25, v0clip: -0.02 }, o));
    };

    /* ---- WHAT A HOUSE STANDS ON: the foundation course, out of the ground to
       `top`, `proj` off the wall, with a sloped ledge that throws the rain
       clear and the vents of the crawl space under the floor. */
    H.porches = [];
    H.foundation = function (holes, o) {
      const top = o.top || 0.32, proj = o.proj != null ? o.proj : 0.08, col = o.col != null ? o.col : 0x8f8b82, sk = o.skin || 0.04;
      for (const f of H.faces) H.skin(f, -0.3, top, holes, col, proj, { mat: o.mat || "block", at: 0 });
      const lc = o.ledge;
      if (lc != null) {
        if (!H.free) { H.belt(top, top + 0.05, holes, proj + 0.025, lc); return; }
        for (const f of H.faces) {
          const ext = f.horiz ? proj + 0.03 : 0, cuts = [];
          for (const h of holes) if (h && h.s === f.s && h.y0 < top + 0.09 && h.y1 > top) cuts.push([h.t0 - 0.015, h.t1 + 0.015]);
          for (const r of spans(-f.span / 2 - ext, f.span / 2 + ext, cuts)) {
            const p = proj + 0.03, e0 = r[0], e1 = r[1], n = H.nrm(f);
            mesh.poly([H.at(f, e0, top - 0.045, p), H.at(f, e1, top - 0.045, p), H.at(f, e1, top + 0.01, p), H.at(f, e0, top + 0.01, p)], n, lc);
            mesh.poly([H.at(f, e0, top + 0.01, p), H.at(f, e1, top + 0.01, p), H.at(f, e1, top + 0.06, sk - 0.01), H.at(f, e0, top + 0.06, sk - 0.01)], [n[0], 1, n[2]], lc, 1.04);
            mesh.poly([H.at(f, e0, top - 0.045, p), H.at(f, e1, top - 0.045, p), H.at(f, e1, top - 0.045, proj - 0.01), H.at(f, e0, top - 0.045, proj - 0.01)], [0, -1, 0], lc, 0.6);
          }
        }
      }
      if (H.free && o.vents !== false && top > 0.26) for (const f of H.faces) {
        const n = Math.max(1, Math.round(f.span / 4.5)), y1 = top - 0.07, y0 = Math.max(0.06, y1 - 0.19);
        for (let i = 0; i < n; i++) {
          const t = -f.span / 2 + f.span * (i + 0.5) / n + 0.35;
          if (holes.some(function (h) { return h.s === f.s && h.y0 < y1 && t + 0.35 > h.t0 && t - 0.35 < h.t1; }) || f.s === H.doorSide && !H.noDoor && Math.abs(t) < H.doorW / 2 + 0.6) continue;
          H.mb(f, t - 0.21, t + 0.21, y0, y1, proj, proj + 0.018, 0x2b2b29);
          H.mb(f, t - 0.19, t + 0.19, (y0 + y1) / 2 - 0.014, (y0 + y1) / 2 + 0.014, proj + 0.018, proj + 0.026, 0x6b6a64);
        }
      }
    };
    /* EARTH WALLS (H.free only): laid as mud is, SK thick to a coping about parTop.
       o.rise: how much higher that stands over the street door. */
    H.mudWalls = function (holes, SK, parTop, earth, o) {
      o = o || {};
      const earthD = shade(earth, 0.88), earthL = shade(earth, 1.06);
      // one skin of mud from the ground to the coping, its corners a hand's curve, swelling at the foot
      const RC = 0.38, ext = SK - RC, bh = 0.84, bo = 0.13;
      for (const f of H.faces) H.skin(f, -0.3, parTop - 0.25, holes, earth, SK, { mat: "adobe", ext: ext, eave: false, foot: false });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const X = sx * (H.W / 2 + ext), Z = sz * (H.D / 2 + ext), n = 5, a0 = sx > 0 ? (sz > 0 ? 0 : -Math.PI / 2) : (sz > 0 ? Math.PI / 2 : Math.PI);
        const P = function (i, r, y) { const a = a0 + Math.PI / 2 * i / n; return [X + Math.cos(a) * r, y, Z + Math.sin(a) * r]; };
        for (let i = 0; i < n; i++) {
          const m = a0 + Math.PI / 2 * (i + 0.5) / n, nn = [Math.cos(m), 0, Math.sin(m)];
          H.cover([P(i, RC + bo, -0.02), P(i + 1, RC + bo, -0.02), P(i + 1, RC + 0.004, bh), P(i, RC + 0.004, bh)], [nn[0], 0.15, nn[2]], "adobe", earthD);
          H.cover([P(i, RC, bh), P(i + 1, RC, bh), P(i + 1, RC, parTop + 0.24), P(i, RC, parTop + 0.24)], nn, "adobe", earth);
          mesh.poly([P(i, RC, parTop + 0.24), P(i + 1, RC, parTop + 0.24), P(i + 1, RC - 0.12, parTop + 0.36), P(i, RC - 0.12, parTop + 0.36)], [nn[0], 1, nn[2]], earthL);
        }
        const cap = []; for (let i = 0; i <= n; i++) cap.push(P(i, RC - 0.12, parTop + 0.36)); cap.push([X, parTop + 0.37, Z]);
        mesh.poly(cap, [0, 1, 0], earthL);
      }
      for (const f of H.faces) {
        const e = f.span / 2 + ext, nn = H.nrm(f), cuts = holes.filter(function (h) { return h.s === f.s && h.y0 < bh; }).map(function (h) { return [h.t0 - 0.02, h.t1 + 0.02]; });
        for (const r of spans(-e, e, cuts)) {
          H.cover([H.at(f, r[0], -0.02, SK + bo), H.at(f, r[1], -0.02, SK + bo), H.at(f, r[1], bh, SK + 0.004), H.at(f, r[0], bh, SK + 0.004)], [nn[0], 0.15, nn[2]], "adobe", earthD);
          for (const q of [0, 1]) if (Math.abs(Math.abs(r[q]) - e) > 0.05) mesh.poly([H.at(f, r[q], -0.02, SK + bo), H.at(f, r[q], bh, SK + 0.004), H.at(f, r[q], -0.02, SK - 0.01)], f.horiz ? [q ? 1 : -1, 0, 0] : [0, 0, q ? 1 : -1], earthD);
        }
        // the coping: no two feet of it level, rising to the corners and over the door, rounded over by hand
        const N = Math.max(8, Math.round(f.span / 0.8)), yb = parTop - 0.25;
        const yt = function (i) { const t = -e + 2 * e * i / N, u = Math.min(t + e, e - t); return parTop + 0.24 * Math.exp(-u * u * 1.3) + (f.s === H.doorSide && o.rise || 0.16) * Math.exp(-t * t * (f.s === H.doorSide && o.rise ? 0.42 : 1.1)) + (i > 0 && i < N ? 0.09 * (H.hash(0xad40 + f.s * 31 + i) - 0.5) : 0); };
        for (let i = 0; i < N; i++) {
          const a = -e + 2 * e * i / N, b = -e + 2 * e * (i + 1) / N, ya = yt(i), y2 = yt(i + 1);
          H.cover([H.at(f, a, yb, SK), H.at(f, b, yb, SK), H.at(f, b, y2, SK), H.at(f, a, ya, SK)], nn, "adobe", earth, { at: [0, 0, 0] });
          mesh.poly([H.at(f, a, ya, SK), H.at(f, b, y2, SK), H.at(f, b, y2 + 0.11, SK - 0.12), H.at(f, a, ya + 0.11, SK - 0.12)], [nn[0], 0.8, nn[2]], earth, 1.03);
          mesh.poly([H.at(f, a, ya + 0.11, SK - 0.12), H.at(f, b, y2 + 0.11, SK - 0.12), H.at(f, b, y2 + 0.07, -0.16), H.at(f, a, ya + 0.07, -0.16)], [0, 1, 0], earthL);
          mesh.poly([H.at(f, a, ya + 0.07, -0.16), H.at(f, b, y2 + 0.07, -0.16), H.at(f, b, yb - 0.2, -0.2), H.at(f, a, yb - 0.2, -0.2)], [-nn[0], 0.2, -nn[2]], earth, 0.9);
        }
      }
    };
    // the frieze: a board under the soffit, a bed mould in the angle over it
    H.frieze = function (y1, h, sk, col, faces) {
      H.belt(y1 - h, y1 - 0.045, [], sk + 0.022, col, { faces: faces });
      for (const f of faces || H.faces) {
        if (!H.free) continue;
        const e = f.span / 2 + (f.horiz ? sk + 0.06 : 0);
        mesh.poly([H.at(f, -e, y1 - 0.06, sk + 0.018), H.at(f, e, y1 - 0.06, sk + 0.018), H.at(f, e, y1 - 0.002, sk + 0.075), H.at(f, -e, y1 - 0.002, sk + 0.075)], [H.nrm(f)[0], -0.8, H.nrm(f)[2]], col, 0.86);
      }
    };

    /* ---- THE RAIN GOES DOWN: a downpipe from the main roof's gutter at two
       corners, on the wall face it falls past: the elbow under the eave, the
       straps, the shoe that kicks it off the foundation. At a house let go
       one has lost its foot, and the wall under it shows where the water
       went. Laid when the openings are known, clear of them and the porch. */
    H.downpipes = function (sk, o) {
      H.late(function (holes) {
        // o { y, col }: no gutter to be seen, it lies behind the cornice: the pipe comes out under it. o { only }: on that face alone
        const only = o && o.only != null ? o.only : null; if (only != null) o = null;
        const R = o ? { kind: "hip", base: o.y, gutter: o.col } : H._main;
        if (!R || R.gutter == null) return;
        const fs = H.faces.filter(function (f) { return only != null ? f.s === only : R.kind !== "gable" || (R.axis === "x") === f.horiz; });
        const clear = function (f, t) {
          if (holes.some(function (h) { return h.s === f.s && t + 0.12 > h.t0 - 0.13 && t - 0.12 < h.t1 + 0.13; })) return false;
          if (H.busy.some(function (h) { return h.s === f.s && t + 0.1 > h.t0 && t - 0.1 < h.t1; })) return false;
          return !H.porches.some(function (p) { return p.f.s === f.s && t > p.t0 - 0.3 && t < p.t1 + 0.3; });
        };
        const col = R.gutter, s0 = H.sign(0x3ea9), r = 0.038;
        let n = 0;
        for (const f of fs) {
          if (n >= 2) break;
          if (H.plan && H.plan.garage === f.s) continue;
          const sg = n ? -s0 : s0;
          let t = null;
          for (const q of [sg, -sg]) { const c = q * (f.span / 2 - 0.24); if (clear(f, c)) { t = c; break; } }
          if (t == null) continue;
          n++;
          const y = R.base - 0.07, o1 = sk + 0.065, o0 = o ? o1 : R.eave + 0.085, ye = y - Math.max(0.16, (o0 - o1) * 0.7);
          const broken = H.wear > 2 && n === 2, foot = broken ? 1.15 : 0.17;
          if (o) H.mb(f, t - 0.13, t + 0.13, ye - 0.02, R.base - 0.02, sk, o1 + 0.09, col);          // the rainwater head
          else { H.tubeF(f, [t, y + 0.02, o0], [t, y - 0.05, o0], r, col, 6); H.tubeF(f, [t, y - 0.045, o0], [t, ye, o1], r, col, 6); }
          H.tubeF(f, [t, ye + 0.01, o1], [t, foot, o1], r, col, 6);
          if (!broken) H.tubeF(f, [t, foot + 0.015, o1], [t, 0.08, o1 + 0.2], r, col, 6, 0.3);
          for (const yy of [ye - 0.25, (ye + foot) / 2, foot + 0.3]) H.mb(f, t - 0.062, t + 0.062, yy - 0.016, yy + 0.016, sk + 0.005, o1 + r + 0.006, shade(col, 0.86));
        }
      });
    };

    /* ---- WHAT IS SCREWED TO A HOUSE where the street does not look first: the
       electric meter and its service pipe, a gas meter, a tap and its hose,
       a dryer vent, a dish. Each finds bare wall between the openings on a
       side or the back. busy: stretches of wall that are taken. */
    H.busy = [];
    H.bare = function (holes, f, wid, y0, y1, t0) {
      if (H.plan && H.plan.garage === f.s) return null;               // (inside the garage)
      const e = f.span / 2 - 0.45 - wid / 2, dir = t0 < 0 ? 1 : -1;
      for (let i = 0; i < 40; i++) {
        const t = clamp(t0, -e, e) + dir * i * 0.25;
        if (t < -e - 0.001 || t > e + 0.001) break;
        const hit = function (h) { return h.s === f.s && t + wid / 2 + 0.1 > h.t0 && t - wid / 2 - 0.1 < h.t1 && y1 + 0.08 > h.y0 && y0 - 0.08 < h.y1; };
        if (holes.some(hit) || H.busy.some(hit) || H.porches.some(function (p) { return p.f.s === f.s && t + wid / 2 > p.t0 - 0.2 && t - wid / 2 < p.t1 + 0.2; })) continue;
        H.busy.push({ s: f.s, t0: t - wid / 2, t1: t + wid / 2, y0: y0, y1: y1 });
        return t;
      }
      return null;
    };
    H.utilities = function (sk, o) {
      o = o || {};
      H.late(function (holes) {
        if (H.noDoor) return;
        const back = H.faces.filter(function (f) { return f.horiz === H.df.horiz && f.s !== H.doorSide; })[0], sides = H.faces.filter(function (f) { return f.horiz !== H.df.horiz; });
        const s0 = sides[H.plan && H.plan.garage >= 0 ? (H.plan.garage === sides[0].s ? 1 : 0) : H.hash(0x3eb0) < 0.5 ? 0 : 1], s1 = s0 === sides[0] ? sides[1] : sides[0], lite = ctx.lite;
        const front = function (f) { return H.df.out * (f.span / 2 - 1.1); };          // the end of a side wall by the street
        if (H.hash(0x3eb2) < (o.ac || 0)) {
          // a cooler in a sleeve through the wall under a window's sill (in the sash it would stand in the glass)
          const op = (H.openings || []).filter(function (q) { return !q.door && q.s !== H.doorSide && q.k === 0 && q.t1 - q.t0 > 0.6 && q.y0 > 0.8 && !(H.plan && H.plan.garage === q.s) && !H.busy.some(function (b) { return b.s === q.s && b.t1 > q.t - 0.5 && b.t0 < q.t + 0.5; }); })[0];
          if (op) {
            const f = op.f, tc = (op.t0 + op.t1) / 2, y = op.y0 - 0.56, o1 = sk + 0.3;
            H.mb(f, tc - 0.35, tc + 0.35, y - 0.035, y + 0.415, sk, sk + 0.03, 0x9b978c);
            H.mb(f, tc - 0.31, tc + 0.31, y, y + 0.38, sk + 0.03, o1, 0xcfccc0);
            for (let i = 0; i < 6; i++) H.mb(f, tc - 0.27, tc + 0.27, y + 0.045 + i * 0.05, y + 0.07 + i * 0.05, o1, o1 + 0.008, 0x77766e);
            H.busy.push({ s: f.s, t0: tc - 0.4, t1: tc + 0.4, y0: y - 0.05, y1: y + 0.45 });
          }
        }
        let t = H.bare(holes, s0, 0.45, 0.9, 2.3, front(s0) * 0.72);
        if (t != null) {
          const g = 0x8b9094, top = H._main ? H._main.base - 0.05 : H.rTop - 0.1;
          H.mb(s0, t - 0.15, t + 0.15, 1.28, 1.78, sk, sk + 0.13, g);
          H.tubeF(s0, [t, 1.6, sk + 0.12], [t, 1.6, sk + 0.21], 0.085, 0xb9c2c4, 8, 0.75);
          H.tubeF(s0, [t, 1.77, sk + 0.06], [t, top, sk + 0.06], 0.026, g, 5);
          H.tubeF(s0, [t, 0.05, sk + 0.06], [t, 1.29, sk + 0.06], 0.022, g, 5);
        }
        t = H.bare(holes, s1, 0.7, 0.05, 1.1, front(s1) * 0.35);
        if (t != null && !lite) {
          const g = 0x9a9c98;
          H.mb(s1, t - 0.02, t + 0.24, 0.5, 0.78, sk + 0.06, sk + 0.24, g);
          H.tubeF(s1, [t + 0.03, 0.02, sk + 0.14], [t + 0.03, 0.52, sk + 0.14], 0.02, g, 5);
          H.tubeF(s1, [t + 0.19, 0.77, sk + 0.14], [t + 0.19, 0.95, sk + 0.14], 0.02, g, 5);
          H.tubeF(s1, [t + 0.19, 0.95, sk + 0.15], [t + 0.19, 0.95, sk - 0.02], 0.02, g, 5);
        }
        t = H.bare(holes, back, 0.8, 0.25, 1.15, back.out * back.span * 0.2);
        if (t != null) {
          H.tubeF(back, [t, 0.62, sk], [t, 0.62, sk + 0.09], 0.016, 0xa08a4a, 5, 1);
          // the hose, coiled on its hanger: a ring
          const c = H.hash(0x3eb1) < 0.6 ? 0x3f6b3a : 0x5a5c58, seg = 10, R = 0.25, w = 0.075, tc = t + 0.32, yc = 0.78;
          for (let i = 0; i < seg; i++) {
            const a = i / seg * 6.2832, b = (i + 1) / seg * 6.2832, P = function (an, rr, oo) { return H.at(back, tc + Math.cos(an) * rr, yc + Math.sin(an) * rr * 1.12, oo); };
            mesh.poly([P(a, R - w, sk + 0.1), P(b, R - w, sk + 0.1), P(b, R, sk + 0.1), P(a, R, sk + 0.1)], H.nrm(back), c, i % 2 ? 0.92 : 1.04);
            mesh.poly([P(a, R, sk + 0.02), P(b, R, sk + 0.02), P(b, R, sk + 0.1), P(a, R, sk + 0.1)], [H.nrm(back)[2] ? Math.cos((a + b) / 2) : 0, Math.sin((a + b) / 2), H.nrm(back)[0] ? Math.cos((a + b) / 2) : 0], c, 0.8);
          }
          H.mb(back, tc - 0.05, tc + 0.05, yc + 0.08, yc + 0.2, sk, sk + 0.13, 0x3a3a38);
        }
        t = H.bare(holes, back, 0.25, 0.4, 0.7, -back.out * back.span * 0.15);
        if (t != null && !lite) { H.mb(back, t - 0.09, t + 0.09, 0.45, 0.62, sk, sk + 0.02, 0xd8d6ce); mesh.poly([H.at(back, t - 0.08, 0.61, sk + 0.02), H.at(back, t + 0.08, 0.61, sk + 0.02), H.at(back, t + 0.08, 0.5, sk + 0.1), H.at(back, t - 0.08, 0.5, sk + 0.1)], [H.nrm(back)[0], 0.6, H.nrm(back)[2]], 0xd8d6ce); }
      });
    };

    /* ---- ON THE ROOF: the soil pipe and its collar, a box vent, on the slope
       away from the street; an aerial or a dish on some. */
    H.roofBits = function (o) {
      o = o || {};
      H.late(function () {
        const R = H._main;
        if (!R || H.noDoor || R.kind === "shed") return;
        const hb = -H.df.out, across = R.axis === "x" ? H.D : H.W, along = R.axis === "x" ? H.W : H.D;
        // u along the ridge, v down the slope looking away from the street (or, where the gable faces it, either)
        const P = function (u, v) { const x = R.axis === "x" ? u : v, z = R.axis === "x" ? v : u; return [x, R.yAt(x, z), z]; };
        const sv = (R.axis === "x") === H.df.horiz ? hb : H.sign(0x3ec1);
        const a = P(along * (0.12 + 0.2 * H.hash(0x3ec2)) * H.sign(0x3ec3), sv * across * 0.24);
        mesh.tube([a[0], a[1] - 0.05, a[2]], [a[0], a[1] + 0.42, a[2]], 0.05, 0.05, 0xb9b7ae, 6, 0.4);
        mesh.tube([a[0], a[1] - 0.05, a[2]], [a[0], a[1] + 0.1, a[2]], 0.13, 0.06, 0x3c3d3e, 6);
        const b = P(-along * 0.16 * H.sign(0x3ec3), sv * across * 0.17), g = shade(R.roof, 0.72);
        mesh.box(b[0] - 0.2, b[0] + 0.2, b[1] - 0.12, b[1] + 0.17, b[2] - 0.2, b[2] + 0.2, g, "y-");
        if (!ctx.lite && H.hash(0x3ec4) < (o.aerial != null ? o.aerial : 0.4)) {
          const m = P(along * 0.36 * H.sign(0x3ec5), sv * 0.12), h = 1.5, c = 0x8f9396;
          mesh.tube([m[0], m[1] - 0.05, m[2]], [m[0], m[1] + h, m[2]], 0.018, 0.018, c, 4);
          for (let i = 0; i < 5; i++) { const y = m[1] + h - 0.06, x = -0.5 + i * 0.25, l = 0.42 - i * 0.05; mesh.box(m[0] - l, m[0] + l, y - 0.008, y + 0.008, m[2] + x - 0.008, m[2] + x + 0.008, c, "x-x+"); }
          mesh.box(m[0] - 0.011, m[0] + 0.011, m[1] + h - 0.085, m[1] + h - 0.062, m[2] - 0.55, m[2] + 0.55, c);
        }
        if (H.wear > 2 && H.hash(0x3ec6) < 0.5 && R.mat !== "tile") {
          // a tarpaulin over the leak, held down with battens
          const u0 = along * (0.05 + 0.15 * H.hash(0x3ec7)) * H.sign(0x3ec8), v0 = across * 0.12, v1 = across * 0.37, sf = -sv, q = [P(u0 - 1.2, sf * v0), P(u0 + 1.1, sf * v0), P(u0 + 1.25, sf * v1), P(u0 - 1.1, sf * v1)].map(function (p) { return [p[0], p[1] + 0.03, p[2]]; });
          const n = R.axis === "x" ? [0, 1, sf * R.pitch] : [sf * R.pitch, 1, 0];
          mesh.poly(q, n, 0x3f6f9c, [0.95, 1.05, 0.9, 1.08]);
          for (const k of [0.12, 0.86]) { const l = q.map(function (p) { return p; }), A = [0, 1, 2].map(function (i) { return l[0][i] + (l[3][i] - l[0][i]) * k; }), B = [0, 1, 2].map(function (i) { return l[1][i] + (l[2][i] - l[1][i]) * k; }); mesh.tube([A[0], A[1] + 0.02, A[2]], [B[0], B[1] + 0.02, B[2]], 0.025, 0.025, 0x8a7355, 4); }
        }
      });
    };

    // a louvred vent in a gable's peak (yc: its middle), in a frame
    H.gableVent = function (f, yc, w, h, col, dark, pr) {
      const p = pr != null ? pr : 0.11;
      H.mb(f, -w / 2 - 0.07, w / 2 + 0.07, yc - h / 2 - 0.07, yc + h / 2 + 0.07, p, p + 0.025, col);
      H.mb(f, -w / 2, w / 2, yc - h / 2, yc + h / 2, p + 0.025, p + 0.03, dark != null ? dark : 0x2c2b29);
      const n = Math.max(2, Math.round(h / 0.09));
      for (let i = 0; i < n; i++) {
        const y = yc - h / 2 + h * (i + 0.5) / n;
        if (H.free) mesh.poly([H.at(f, -w / 2, y - 0.03, p + 0.052), H.at(f, w / 2, y - 0.03, p + 0.052), H.at(f, w / 2, y + 0.03, p + 0.031), H.at(f, -w / 2, y + 0.03, p + 0.031)], [H.nrm(f)[0], 0.5, H.nrm(f)[2]], col, 0.94);
      }
    };

    /* ---- WHERE THE POST COMES AND FEET ARE WIPED: a mat, a letter box on the
       wall, a pot with something in it or a chair, by the door. y: what they
       stand on. */
    H.doorstep = function (sk, o) {
      o = o || {};
      if (!H.free || H.noDoor || H.driveIn) return;
      const f = H.df, hw = H.doorW / 2, y = o.y != null ? o.y : H.DECK, sg = o.side || H.sign(0x3ed1), kept = H.wear < 2;
      const mat = H.pick(0x3ed2, [0x5a4a36, 0x3a3c3a, 0x6b3a30, 0x7a6a4c]);
      H.mb(f, -0.38, 0.38, y, y + 0.026, (o.matO || 0.16), (o.matO || 0.16) + 0.46, mat, "y-");
      if (o.box !== false) {
        const t = sg * (hw + (o.clear || 0.3) + 0.16), c = H.pick(0x3ed3, [0x23262a, 0x7a2f28, 0xb8b4a6, 0x3a4a3e]);
        H.mb(f, t - 0.15, t + 0.15, 1.2, 1.5, sk, sk + 0.1, c); H.mb(f, t - 0.16, t + 0.16, 1.44, 1.53, sk, sk + 0.115, shade(c, 1.15));
      }
      if (o.pot !== false && H.hash(0x3ed4) < 0.75) {
        const t = -sg * (hw + (o.potClear || 0.42)), oo = sk + 0.3, c = H.pick(0x3ed5, [0xa8613f, 0x8e8a80, 0x3e4c58]), g = kept ? 0x4f7a3a : 0x8a7a4c;
        mesh.tube(H.at(f, t, y, oo), H.at(f, t, y + 0.3, oo), 0.11, 0.165, c, 8, 0.4);
        // three cones of leaf
        for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.4, d = 0.07; mesh.tube(H.at(f, t + Math.cos(a) * d, y + 0.26, oo + Math.sin(a) * d), H.at(f, t + Math.cos(a) * 0.17, y + 0.5 + 0.14 * (i % 2), oo + Math.sin(a) * 0.15), 0.085, 0.012, shade(g, 0.85 + 0.12 * i), 5); }
        if (kept && H.hash(0x3ed6) < 0.6) { const fl = H.pick(0x3ed7, [0xc8453a, 0xe0c04a, 0xd98ab0, 0xe8e4dc]); for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.4, p = H.at(f, t + Math.cos(a) * 0.17, y + 0.5 + 0.14 * (i % 2), oo + Math.sin(a) * 0.15); mesh.box(p[0] - 0.035, p[0] + 0.035, p[1] - 0.03, p[1] + 0.035, p[2] - 0.035, p[2] + 0.035, fl, "y-"); } }
      }
    };
    // a chair on a porch, its back to the wall: t along the face, o out from it to the back legs
    H.chair = function (f, t, o, y, col) {
      if (!H.free) return;
      const w = 0.28, c2 = shade(col, 0.86);
      for (const sg of [-1, 1]) { H.mb(f, t + sg * w - 0.025, t + sg * w + 0.025, y, y + 0.62, o + 0.5, o + 0.55, c2, "y-"); H.mb(f, t + sg * w - 0.025, t + sg * w + 0.025, y, y + 0.4, o + 0.02, o + 0.07, c2, "y-"); H.mb(f, t + sg * w - 0.045, t + sg * w + 0.045, y + 0.6, y + 0.63, o + 0.02, o + 0.6, col); }
      const n = H.nrm(f);
      mesh.poly([H.at(f, t - w, y + 0.4, o + 0.55), H.at(f, t + w, y + 0.4, o + 0.55), H.at(f, t + w, y + 0.34, o + 0.1), H.at(f, t - w, y + 0.34, o + 0.1)], [0, 1, 0], col);
      H.mb(f, t - w, t + w, y + 0.33, y + 0.4, o + 0.53, o + 0.56, c2);
      for (let i = 0; i < 5; i++) { const a = t - w + (2 * w) * i / 5 + 0.012, b = a + 2 * w / 5 - 0.024, h = y + 1.0 + (i === 2 ? 0.07 : i % 2 ? 0.045 : 0); mesh.poly([H.at(f, a, y + 0.36, o + 0.12), H.at(f, b, y + 0.36, o + 0.12), H.at(f, b, h, o - 0.04), H.at(f, a, h, o - 0.04)], [n[0], 0.2, n[2]], col, i % 2 ? 0.94 : 1.03); mesh.poly([H.at(f, a, y + 0.36, o + 0.10), H.at(f, b, y + 0.36, o + 0.10), H.at(f, b, h, o - 0.06), H.at(f, a, h, o - 0.06)], [-n[0], 0, -n[2]], c2); }
    };
    /* a round part, covered: from radius r0 at y0 to r1 at y1 about (x, z) */
    H.drum = function (x, z, y0, y1, r0, r1, mat, col, seg) {
      if (!H.free) return;
      const n = seg || 12, P = function (i, r, y) { const a = i / n * 6.2832; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
      for (let i = 0; i < n; i++) {
        const m = (i + 0.5) / n * 6.2832, nn = [Math.cos(m), (r0 - r1) / Math.max(0.01, y1 - y0), Math.sin(m)];
        const pts = r1 < 0.03 ? [P(i, r0, y0), P(i + 1, r0, y0), [x, y1, z]] : r0 < 0.03 ? [[x, y0, z], P(i + 1, r1, y1), P(i, r1, y1)] : [P(i, r0, y0), P(i + 1, r0, y0), P(i + 1, r1, y1), P(i, r1, y1)];
        if (mat) H.cover(pts, nn, mat, col, { at: [x, y0, z] }); else mesh.poly(pts, nn, col);
      }
    };
    // paint that has faded: what a colour has come to at this house
    H.aged = function (col, k) { const w = H.wear * (k != null ? k : 1); return w ? mix(shade(col, 1 - 0.035 * w), 0xa39d8f, 0.055 * w) : col; };
    // the house's openings, for what is hung on them later
    H.hang = function (holes) { H.openings = holes; };

    /* ---- THE ENTRANCE: a doorcase round the shell's real door ------------------
       kind: "casing" (flat boards), "pilaster" (pilasters + entablature),
       "ped" (pilasters + a pediment), "fan" (an arched fanlight surround),
       "arch" (a round-headed stone arch), "none". o: { col, skin, w (board),
       cap colour, lamp: {col, side} | null, step: {col, w, d} | null } */
    H.doorcase = function (kind, o) {
      if (H.noDoor || H.driveIn) return;
      const f = H.df, sk = o.skin || 0.04, col = o.col, cw = o.w || 0.16;
      const hw = H.doorW / 2 + 0.015, top = H.doorH + 0.02;
      const oA = sk - 0.012;
      // where the digits go: on this wall's own face, clear of the casing
      ctx.__number = { t: hw + (kind === "none" ? 0.2 : cw) + 0.24, n: Math.max(0.12, sk + 0.02) };
      if (kind === "casing" || kind === "pilaster" || kind === "ped" || kind === "fan") {
        const pp = kind === "casing" ? 0.035 : 0.09;
        for (const sg of [-1, 1]) {
          const a = sg < 0 ? -hw - cw : hw;
          H.fb(f, a, a + cw, 0.02, top, oA, sk + pp, col);
          if (kind !== "casing") {
            H.fb(f, a - 0.03, a + cw + 0.03, 0.02, 0.24, oA, sk + pp + 0.03, col);                 // plinth
            H.fb(f, a - 0.03, a + cw + 0.03, top - 0.14, top, oA, sk + pp + 0.03, col);           // capital
          }
        }
        H.fb(f, -hw - cw, hw + cw, top, top + (kind === "casing" ? cw : 0.3), oA, sk + pp, col);   // head / frieze
        if (kind !== "casing") {
          ctx.__numberY = top + 0.15;                    // (the frieze is where the house's number goes)
          H.fb(f, -hw - cw - 0.08, hw + cw + 0.08, top + 0.3, top + 0.4, oA, sk + pp + 0.1, o.cap != null ? o.cap : col);
        }
        if (kind === "ped") H.pediment(f, 0, 2 * (hw + cw + 0.08), top + 0.4, oA, sk + pp + 0.08, o.cap != null ? o.cap : col, 0.24);
        if (H.free && kind !== "casing") for (const sg of [-1, 1]) for (const u of [0.28, 0.5, 0.72]) {
          // fluted
          const t = sg * hw + sg * cw * u; H.mb(f, t - 0.012, t + 0.012, 0.32, top - 0.22, sk + pp, sk + pp + 0.006, shade(col, 0.74), "side");
        }
        if (kind === "fan") {
          // a semicircular fanlight head over the door (stepped), with radiating bars
          const R = hw + cw, n = H.free ? 0 : 5;
          if (H.free) {
            const nn = H.nrm(f), pts = [], g = 0x232b31;
            for (let i = 0; i <= 10; i++) pts.push(H.at(f, Math.cos(Math.PI * i / 10) * (R - 0.1), top + 0.4 + Math.sin(Math.PI * i / 10) * (R - 0.1), sk + 0.012));
            mesh.poly(pts, nn, g);
            H.archBand(f, 0, top + 0.4, R - 0.12, R + 0.04, oA, sk + pp, col);
            H.archBand(f, 0, top + 0.4, 0.14, 0.2, oA, sk + pp - 0.02, col);
            for (let i = 1; i < 6; i++) { const a = Math.PI * i / 6, c = Math.cos(a), u = Math.sin(a), w = 0.014, q = function (r, e) { return H.at(f, c * r - u * e, top + 0.4 + u * r + c * e, sk + 0.04); }; mesh.poly([q(0.19, -w), q(R - 0.11, -w), q(R - 0.11, w), q(0.19, w)], nn, col); }
          }
          for (let i = 0; i < n; i++) {
            const u = (i + 0.5) / n, half = R * Math.sqrt(1 - u * u);
            H.fb(f, -half - 0.04, -half + 0.12, top + 0.4 + i * R / n, top + 0.4 + (i + 1) * R / n, oA, sk + pp, col);
            H.fb(f, half - 0.12, half + 0.04, top + 0.4 + i * R / n, top + 0.4 + (i + 1) * R / n, oA, sk + pp, col);
          }
          H.fb(f, -0.1, 0.1, top + 0.4 + R - 0.1, top + 0.5 + R, oA, sk + pp + 0.04, o.cap != null ? o.cap : col);
        }
      } else if (kind === "arch") {
        const R = hw + 0.02;
        for (const sg of [-1, 1]) H.fb(f, sg < 0 ? -hw - cw : hw, sg < 0 ? -hw : hw + cw, 0.02, top, oA, sk + 0.06, col);
        const n = H.free ? 0 : 6;
        if (H.free) { const nn = H.nrm(f); H.archBand(f, 0, top, R, R + cw, oA, sk + 0.06, col); for (const sg of [-1, 1]) { const c = []; c.push(H.at(f, sg * (R + cw), top + R + cw, sk + 0.03)); for (let i = 0; i <= 5; i++) { const a = Math.PI / 2 * i / 5; const q = H.at(f, sg * Math.cos(a) * (R + cw * 0.5), top + Math.sin(a) * (R + cw * 0.5), sk + 0.03); if (i) mesh.poly([c[0], c[1], q], nn, col, 0.95); c[1] = q; } } }
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n, half = R * Math.sqrt(1 - u * u);
          H.fb(f, -R - cw, -half, top + i * R / n, top + (i + 1) * R / n, oA, sk + 0.06, col);
          H.fb(f, half, R + cw, top + i * R / n, top + (i + 1) * R / n, oA, sk + 0.06, col);
        }
        H.fb(f, -R - cw, R + cw, top + R, top + R + cw, oA, sk + 0.06, col);
      }
      if (o.lamp) {
        const side = o.lamp.side || 1, t = side * (hw + cw + 0.32), y = Math.min(H.doorH + 0.05, 2.1);
        H.fix(f, o.lamp.kind || "lantern", t, y, sk, { flat: sk });
      }
      if (o.step) {
        const S = o.step, sw = S.w || H.doorW + 0.7, sd = S.d || 0.4;
        H.fb(f, -sw / 2, sw / 2, -0.3, H.DECK, 0, sd, S.col);
        H.platF(f, -sw / 2, sw / 2, 0, sd, H.DECK);
      }
    };
    return H;
  };

  CBZ.HOUSE_PARTS = HP;
})();
