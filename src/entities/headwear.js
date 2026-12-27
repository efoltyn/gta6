/* ============================================================
   entities/headwear.js — EVERY HAT AND HELMET, ON EVERY HEAD, IN EVERY GAME.

   Owner (2026-09-28): "hats and helmets need to be worked on ... like a
   little kid drew everything that was there and you're redrawing stuff."

   WHAT IT WAS: five separate systems, all boxes. character.js's c.cap was a
   0.66 cube lid plus a 0.66 x 0.10 x 0.30 plank (every cop, guard, soldier,
   pilot, construction worker and ranger wore the SAME box, only the colour
   changed, and the hair under it was deleted so a policewoman went bald);
   c.hat (beach) was a box crown with a flat box brim; city/armor.js's SWAT
   helmet was a 0.70 x 0.46 x 0.70 box with box "rails"; warlord/outfits.js
   drew its rag / shemagh / cap / beret / helmet as boxes; clothes.js and
   bling.js each drew a gang rag as a box ring; player.js had its own box cap.

   WHAT IT IS: ONE library of real headwear, FITTED to the real head.
   character.js's head is a rounded box skull (per form m / f / c) with a
   forehead that leans back, a jaw that tapers, ears and a neck, authored at
   the adult 0.60 skull and scaled by headSize/0.60. This file carries the
   same surface as a signed distance field (skullSdf + ears + neck) and every
   hat is BUILT ONTO IT: a crown is the scalp surface offset outward along
   its own normal (a ball cap is 4 mm of hair allowance plus cloth, a
   ballistic helmet stands off on its pads), a band follows a real band line
   (above the brows at the front, over the ears at the side, on the occiput
   at the back), brims and peaks are thick slabs with rolled edges hung off
   that band, chinstraps are ribbons projected onto the jaw. So a hat sits
   ON the skull at the right height, by construction, on every form and size.

   HAIR UNDER A HAT is compressed, not deleted: compressHair() pulls every
   hair vertex the hat covers in to just outside the scalp (smoothly, over a
   blend under the band) so nothing pokes through a crown, and whatever
   hangs below the band (a ponytail through a cap's strap opening, long hair
   under a helmet) still falls out from under it.

   COST: every geometry is shared and cached per (kind, form, variant, lod);
   materials are the shared cmat/pbrMat caches; a hat is 2-5 meshes, all
   poolable by entities/pedinstance.js (no vertex colours, no transparency —
   except the see-through glass: the riot shield's clear visor and the moto /
   race tinted visors, which stay real meshes by design).
   A far LOD (fewer segments, no small furniture) swaps in with the body's.

   API (CBZ.headwear):
     wear(rig, kind|null, {owner, color, accent, variant, backward})
         put a hat on (or take the owner's off). Owners stack by priority —
         armor > warlord > outfit/player role > shop (a hat the player bought
         and wears, city/bling.js) > bandana — and only the top one shows, so
         a SWAT helmet over a patrol cap never double-draws. Returns the group.
     setHidden(rig, why, on)  hide all headwear for a reason (swimming).
     setLod(rig, lod)         the body's LOD (1 near, 2 far) — swaps hat + hair.
     build(kind, opts)        a standalone hat Group for props / vehicles
                              (adult 0.60 head frame, same geometry).
     kindFor(text)            a role/job string -> the kind that role wears.
     kinds                    every kind this file draws.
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
     Neck frame at k = 1 (the adult 0.60 skull): the skull spans y 0..0.60,
     centred on x = z = 0, face toward +z. character.js exports its live
     HEAD_FORMS + jawMul through CBZ.human; this fallback is a copy for pages
     that load this file first. HC is the skull centre every ray starts at. */
  const FORMS_FALLBACK = {
    m: { jaw: 0.60, brow: 0.026, round: 0.150, neck: [0.176, 0.194], nose: 1.00, ear: 1.00, chin: 0.012 },
    f: { jaw: 0.50, brow: 0.012, round: 0.170, neck: [0.160, 0.177], nose: 0.84, ear: 0.88, chin: 0.004 },
    c: { jaw: 0.72, brow: 0.004, round: 0.195, neck: [0.165, 0.180], nose: 0.70, ear: 0.95, chin: 0.000 },
  };
  function formOf(form) {
    const T = (CBZ.human && CBZ.human.headForms) || FORMS_FALLBACK;
    return T[form] || T.m || FORMS_FALLBACK.m;
  }
  function jawMul(F, u, z) {
    const front = cl01((z + 0.05) / 0.30);
    const jw = lerp(1 - (1 - F.jaw) * 0.55, F.jaw, front);
    return lerp(jw, 1, sm01(u / 0.32));
  }
  const HC = [0, 0.30, 0];
  const HA = 0.005;          // compressed hair under a hat (3.5 mm at HUMAN_SCALE)
  const CLOTH = 0.0045;      // soft cloth thickness
  const O_SOFT = HA + CLOTH; // a soft crown's outer surface off the scalp
  // where the compressed hair is allowed to reach under a hat: well inside the
  // crown's inner face, so tessellation and oblique rays never let it through
  const HA_HAIR = 0.0025;
  // hair stays this far inside a hat's real inner surface (2.5 mm at HUMAN_SCALE)
  const HAIR_M = 0.0035;

  function boxSdf(qx, qy, qz, bx, by, bz, r) {
    const dx = Math.abs(qx) - bx, dy = Math.abs(qy) - by, dz = Math.abs(qz) - bz;
    const ox = Math.max(dx, 0), oy = Math.max(dy, 0), oz = Math.max(dz, 0);
    return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(dx, dy, dz), 0) - r;
  }
  // character.js headGeometry's sculpt, inverted point-wise (base lift, jaw
  // taper, chin, forehead lean), then the rounded-box skull it started from.
  // (character.js publishes the skull itself since 2026-12-21, HEAD_ROWS; the
  // box below stands in on a page without it)
  function skullSdf(F, x, y, z) {
    if (F.sdf) return F.sdf(x, y, z);
    let u = y;
    const back = cl01(-z / 0.30), B = back * back;
    if (u < 0.24 && B > 0) u = (u - 0.12 * B) / (1 - 0.5 * B);
    const xx = x / jawMul(F, u, z);
    let zz = z;
    if (zz > 0.1 && u < 0.12) zz -= F.chin * (1 - u / 0.12);
    if (zz > 0) zz += F.brow * sm01((u - 0.40) / 0.20) * cl01(zz / 0.30);
    const b = 0.30 - F.round;
    return boxSdf(xx, u - 0.30, zz, b, b, b, F.round);
  }
  // the ears: character.js earGeometry / EAR_SPEC — an ear plane (a up, b to
  // the face, w out) at x0 0.290, centre y 0.305 z -0.035, tilted back 0.20
  // rad and swung out 0.35 rad about its front edge (b = 0.040*ear). Undo
  // both turns, then a rounded slab round the ear's relief (w 0..0.035*ear)
  function earSdf(F, x, y, z) {
    const s = F.ear || 1, ca = 0.9394, sa = 0.3429, cb = 0.9801, sb = 0.1987;
    const E = CBZ.human && CBZ.human.earSpot && F.sdf ? CBZ.human.earSpot(F) : null, ex = E ? E.x0 : 0.290, ey = E ? E.yc : 0.305;      // (each head's ears stand where its side is)
    const w2 = Math.abs(x) - ex, db2 = z + 0.035 - 0.040 * s;
    const db = db2 * ca - w2 * sa, w = db2 * sa + w2 * ca;
    const b1 = db + 0.040 * s, a1 = y - ey;
    const b = b1 * cb + a1 * sb, a = a1 * cb - b1 * sb;
    const r = 0.012;
    return boxSdf(w - 0.0175 * s, a, b, 0.0192 * s - r, 0.076 * s - r, 0.0540 * s - r, r);
  }
  function neckSdf(F, x, y, z) {
    // (character.js NECK_RINGS: the column runs 0.28 under the pivot now)
    const r = lerp(F.neck[1], F.neck[0], cl01((y + 0.22) / 0.38));
    const zz = (z + 0.025) / 0.95;
    return Math.max(Math.sqrt(x * x + zz * zz) - r, y - 0.16, -0.28 - y);
  }
  // the nose, as a bounding wedge, for the things that pass in front of it
  function noseSdf(F, x, y, z) {
    return boxSdf(x, y - 0.29, z - 0.335, 0.05 * F.nose + 0.01, 0.085, 0.05, 0.02);
  }
  function smin(a, b, k) { const h = cl01(0.5 + 0.5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); }

  /* WHERE A FIELD COMES THROUGH NOTHING between lo (inside) and hi (outside): walked
     down its slope, a handful of questions, where the bags of cloth below halved
     sixteen to thirty times (a hood is 1700 rays; the first man in one was 0.3 s
     of the first minute). To a ten-thousandth of a millimetre. */
  function through(at, lo, hi, gl, gh) {
    let side = 0, was = -1, m = hi;
    for (let i = 0; i < 24; i++) {
      const e = (hi - lo) * 1e-3;
      m = Math.max(lo + e, Math.min(hi - e, lo + (hi - lo) * gl / (gl - gh)));
      if (Math.abs(m - was) < 1e-7 || hi - lo < 1e-7) break;
      was = m; const g = at(m);
      if (g < 0) { lo = m; gl = g; if (side < 0) gh *= 0.5; side = -1; } else { hi = m; gh = g || 1e-12; if (side > 0) gl *= 0.5; side = 1; }
    }
    return m;
  }

  /* A head context: the sdf this hat fits against, ray casts from HC, the
     surface normal, band elevations, horizontal cross-section radii. */
  function Head(form, o) {
    o = o || {};
    const F = formOf(form);
    const ears = !!o.ears, neck = !!o.neck, nose = !!o.nose;
    const dist = sdf;
    function sdf(x, y, z) {
      let d = skullSdf(F, x, y, z);
      if (ears) d = smin(d, earSdf(F, x, y, z), 0.03);
      if (neck) d = Math.min(d, neckSdf(F, x, y, z));
      if (nose) d = smin(d, noseSdf(F, x, y, z), 0.02);
      return d;
    }
    // (on a skull alone the level's slope is the distance's, and asks a quarter of the questions)
    function normal(p) {
      const e = 0.0015, sdf = F.lev && !ears && !neck && !nose ? F.lev : dist;
      const nx = sdf(p[0] + e, p[1], p[2]) - sdf(p[0] - e, p[1], p[2]);
      const ny = sdf(p[0], p[1] + e, p[2]) - sdf(p[0], p[1] - e, p[2]);
      const nz = sdf(p[0], p[1], p[2] + e) - sdf(p[0], p[1], p[2] - e);
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      return [nx / l, ny / l, nz / l];
    }
    // distance from `o3` along unit `d` to the surface (o3 inside)
    /* INSIDE OR NOT is all a cast asks, and the skull's own level says that by itself:
       the distance is four of those. What is joined to a skull (ears, a neck, a nose) only
       makes it bigger, so inside the skull is inside. A hat's thousands of casts, thirty
       halvings each, were 22 ms in the step somebody put it on (phone profile, 2026-12-22). */
    const lev = F.lev, bare = !ears && !neck && !nose, earsOnly = ears && !neck && !nose;
    function cast(o3, d, maxT) {
      let lo = 0, hi = maxT || 0.9;
      /* (six halvings say WHERE it leaves the head, to a centimetre and a half; from there
         the level's own slope walks onto the skin in a handful of steps, where halving
         alone took two dozen more. The answer is the same to a thousandth of a millimetre.) */
      let gl = 0, gh = 0, side = 0, was = -1; const near = bare ? 6 : 8;          // (between an ear and the skull there are two ways out)
      for (let i = 0; i < 30; i++) {
        let m = (lo + hi) * 0.5;
        if (i >= near && gl < 0 && gh > 0) {
          m = lo + (hi - lo) * gl / (gl - gh);
          const e = (hi - lo) * 1e-3; if (m < lo + e) m = lo + e; else if (m > hi - e) m = hi - e;
        }
        const x = o3[0] + d[0] * m, y = o3[1] + d[1] * m, z = o3[2] + d[2] * m;
        let g = lev ? lev(x, y, z) : sdf(x, y, z);
        // (the level climbs some three times as fast as the distance. With no ear within reach, the way out is the skull's alone)
        if (lev && !bare) g = g < 0 || earsOnly && earSdf(F, x, y, z) > 0.06 + g * 0.5 ? g * 0.3 : sdf(x, y, z);
        if (g < 0) { if (i > near && side < 0) gh *= 0.5; side = -1; lo = m; gl = g; } else { if (i > near && side > 0) gl *= 0.5; side = 1; hi = m; gh = g; }
        if (i > near && (hi - lo < 1e-7 || Math.abs(m - was) < 1e-7)) return m;
        was = m;
      }
      return hi;
    }
    function dirAE(a, e) { const ce = Math.cos(e); return [Math.sin(a) * ce, Math.sin(e), Math.cos(a) * ce]; }
    function hitAE(a, e) {
      const d = dirAE(a, e), t = cast(HC, d);
      return [HC[0] + d[0] * t, HC[1] + d[1] * t, HC[2] + d[2] * t];
    }
    function hitDir(d) { return cast(HC, d); }
    // elevation (from HC) of the surface point at azimuth a whose height is y
    /* (HC stands on the axis: the point at that height lies on one level ray from it, and its
       elevation is the two sides of a triangle. It was felt for by halving the ANGLE, twenty-six
       casts of fifteen questions each for every point of every rim: two thirds of what a hat cost,
       the 30 to 45 ms in the step somebody was given one. Asked back once whether it is there.) */
    const bandOf = new Map();                              // (a helmet's rails ask for one angle six times)
    function bandE(a, y) {
      const k = a * 1e3 + y; let e = bandOf.get(k); if (e === undefined) bandOf.set(k, e = bandFor(a, y)); return e;
    }
    function bandFor(a, y) {
      let direct = null;
      if (y < 0.585 && y > 0.02) {
        const r = cast([0, y, 0], [Math.sin(a), 0, Math.cos(a)], 0.8), e = Math.atan2(y - HC[1], r);
        if (r > 0.01 && Math.abs(hitAE(a, e)[1] - y) < 2e-6) direct = e;
      }
      const w = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), byEar = ears && w > 1.15 && w < 2.35;       // (round an ear the outline passes a height twice: the halving says which)
      if (direct != null && !byEar) return direct;
      let lo = -1.45, hi = 1.5;
      for (let i = 0; i < 26; i++) {
        const m = (lo + hi) * 0.5;
        if (hitAE(a, m)[1] < y) lo = m; else hi = m;
        if (i === 9 && direct != null && direct > lo && direct < hi) return direct;
      }
      return (lo + hi) * 0.5;
    }
    // horizontal cross-section: distance from the vertical axis at height y
    function ring(a, y) {
      const d = [Math.sin(a), 0, Math.cos(a)];
      if (sdf(0, y, 0) >= 0) return 0;
      return cast([0, y, 0], d, 0.8);
    }
    // project an aim point onto the surface (ray from HC through it), + off
    function project(aim, off) {
      let d = [aim[0] - HC[0], aim[1] - HC[1], aim[2] - HC[2]];
      const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1;
      d = [d[0] / l, d[1] / l, d[2] / l];
      const t = cast(HC, d), p = [HC[0] + d[0] * t, HC[1] + d[1] * t, HC[2] + d[2] * t];
      const n = normal(p);
      return { p: [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off], n: n };
    }
    return { F, form, sdf, normal, cast, dirAE, hitAE, hitDir, bandE, ring, project };
  }

  /* A band line: keys [[a, y], ...] for a in [0, PI] (front to back),
     mirrored left/right, Catmull-Rom through the keys. */
  function band(keys) {
    return function (a) {
      const x = Math.abs(wrapA(a));
      let i = 1;
      while (i < keys.length - 1 && x > keys[i][0]) i++;
      const k1 = keys[i - 1], k2 = keys[i];
      const k0 = keys[i - 2] || [-k2[0], k2[1]], k3 = keys[i + 1] || [2 * k2[0] - k1[0], k1[1]];
      const t = cl01((x - k1[0]) / ((k2[0] - k1[0]) || 1));
      const m1 = (k2[1] - k0[1]) / ((k2[0] - k0[0]) || 1) * (k2[0] - k1[0]);
      const m2 = (k3[1] - k1[1]) / ((k3[0] - k1[0]) || 1) * (k2[0] - k1[0]);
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

  /* ---- THE REAL HEAD, AS A SPHERICAL DEPTH MAP -------------------------
     Owner 2026-09-28: "the helmet overlaps with the head weirdly". The hats
     were fitted to skullSdf, an analytic copy of the head sculpt, and only
     their VERTICES were kept off it. Three things got through that:
       - the triangles BETWEEN those vertices: a far-LOD crown (20-24 columns,
         4-5 rows) chords up to 12 mm into the skull between its vertices;
       - the face: the brows stand proud of the forehead (and rise 13 mm in a
         fear face) right under every peak and bill, and they are not in
         skullSdf at all;
       - the hair: compressHair squeezed it under a BAND LINE, so anything the
         hat covers below that line (a bill's drooping sides over the temple
         hair, a reversed bill over long hair, a riot helmet's neck curtain
         over a ponytail) went straight through.
     The fix measures instead of guessing. From the skull centre HC, a grid of
     directions (azimuth x elevation) stores:
       BODY map  the FARTHEST point of the real head along each direction: the
                 near AND far head meshes (every nose), both ears, the neck,
                 the brows at rest and fully raised, the lips — whatever
                 character.js builds today, read through CBZ.human.geometry.
       SHELL map the NEAREST hat surface along each direction (per hat).
     Every hat is pushed out until each of its triangles (sampled inside, not
     just at the corners) clears the BODY map, and every hair vertex is pulled
     in until it is under the SHELL map. One measurement, both directions. */
  const SA = 256, SE = 128;                  // 1.4 degrees a cell
  const SDIR = new Float32Array(SA * SE * 3);
  for (let j = 0; j < SE; j++) for (let i = 0; i < SA; i++) {
    const a = (i + 0.5) / SA * TAU - PI, e = (j + 0.5) / SE * PI - PI / 2, ce = Math.cos(e), k = (j * SA + i) * 3;
    SDIR[k] = Math.sin(a) * ce; SDIR[k + 1] = Math.sin(e); SDIR[k + 2] = Math.cos(a) * ce;
  }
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
  function cellOf(x, y, z) {
    const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
    const a = Math.atan2(dx, dz), e = Math.asin(Math.max(-1, Math.min(1, dy / r)));
    return [(a + PI) / TAU * SA, (e + PI / 2) / PI * SE, r];
  }
  /* Rasterize triangles (flat xyz array + index) into map M: max (body) or
     min (shell) hit distance per cell. Vertices are splatted too, so a sliver
     thinner than a cell still counts. */
  function sphRaster(M, pos, ix, isMax, ox, oy, oz) {
    ox = ox || 0; oy = oy || 0; oz = oz || 0;
    const put = (k, t) => { if (isMax ? t > M[k] : t < M[k]) M[k] = t; };
    const n = ix ? ix.length : pos.length / 3;
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], T3 = [A, B, C];
    for (let f = 0; f < n; f += 3) {
      const cs = [];
      for (let q = 0; q < 3; q++) {
        const vi = ix ? ix[f + q] : f + q, P3 = T3[q];
        P3[0] = pos[vi * 3] + ox; P3[1] = pos[vi * 3 + 1] + oy; P3[2] = pos[vi * 3 + 2] + oz;
        const c = cellOf(P3[0], P3[1], P3[2]);
        cs.push(c);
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
        const i = ((ii % SA) + SA) % SA, k = j * SA + i, d = k * 3;
        const t = rayTri(SDIR[d], SDIR[d + 1], SDIR[d + 2], A, B, C);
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
  const BODY = Object.create(null), FACE_AT = Object.create(null);
  /* The BODY map for a head form. Built from character.js's own geometry
     (CBZ.human.geometry) laid out exactly as makeCharacter lays it out in the
     neck frame (head at +0.30, brows and lips where faceAt has them), falling back to the analytic head when the body
     file is not loaded (a props-only page). */
  const BROW_Z = 0.303, BROW_RAISE = 0.013;
  // BODY_PTS: the same body as points (xyz, hat frame) for the exact pass below
  const BODY_PTS = new WeakMap(), BODY_RAW = new WeakMap();
  function bodyMap(form, beardGeo) { const it = bodyMapSteps(form, beardGeo); let r; do r = it.next(); while (!r.done); return r.value; }
  function* bodyMapSteps(form, beardGeo) {
    const bkey = form + (beardGeo ? "|" + beardGeo.uuid : "");
    if (BODY[bkey]) return BODY[bkey];
    const pts = [];
    const ras = (M, pos, ix, ox, oy, oz) => {
      sphRaster(M, pos, ix, true, ox, oy, oz);
      for (let i = 0; i < pos.length; i += 3) pts.push(pos[i] + (ox || 0), pos[i + 1] + (oy || 0), pos[i + 2] + (oz || 0));
    };
    if (beardGeo) {
      // the wearer's beard on top of the bare head: a chin cup rides ON it
      const base = yield* bodyMapSteps(form), M = Float32Array.from(base), a = geoArrays(beardGeo);
      const bp = BODY_RAW.get(base);
      if (bp) for (let i = 0; i < bp.length; i++) pts.push(bp[i]);
      ras(M, a.pos, a.ix);
      yield; BODY_RAW.set(M, pts); BODY_PTS.set(M, yield* outerPts(M, pts));
      return (BODY[bkey] = M);
    }
    const M = new Float32Array(SA * SE);
    const G = CBZ.human && CBZ.human.geometry;
    if (G && G.head) {
      for (const far of [false, true]) for (let n = 0; n < 3; n++) {
        const a = geoArrays(G.head(form, n, far));
        yield;
        // (in slices: a cell keeps the farthest, whatever the order)
        if (a.ix) { for (let i = 0; i < a.ix.length; i += 1200) { sphRaster(M, a.pos, a.ix.subarray(i, i + 1200), true, 0, 0.30, 0); yield; } for (let i = 0; i < a.pos.length; i += 3) pts.push(a.pos[i], a.pos[i + 1] + 0.30, a.pos[i + 2]); }
        else ras(M, a.pos, a.ix, 0, 0.30, 0);
        yield;
      }
      if (G.brow) for (const ex of ["n", "a", "f"]) for (const dy of [0, BROW_RAISE]) {
        yield;
        try { const a = geoArrays(G.brow(form, ex)); ras(M, a.pos, a.ix, 0, faceAt(form).brow + dy, BROW_Z); } catch (e) { /* older body file */ }
      }
      if (G.lip) for (const w of ["U", "L"]) {
        yield;
        try {
          const g = G.lip(w, "n"), p = g.attributes.position.array, q = new Float32Array(p.length);
          // the fullest lips any face wears (f form x heritage 'lips')
          for (let i = 0; i < p.length; i += 3) { q[i] = p[i]; q[i + 1] = p[i + 1] * 1.4; q[i + 2] = p[i + 2]; }
          ras(M, q, g.index ? g.index.array : null, 0, faceAt(form).mouth, 0);
        } catch (e) { /* older body file */ }
      }
    }
    else {
      // no body file on this page (props only): the analytic head the hats were built on
      const H = Head(form, { ears: true, neck: true, nose: true });
      for (let k = 0; k < SA * SE; k++) M[k] = H.cast(HC, [SDIR[k * 3], SDIR[k * 3 + 1], SDIR[k * 3 + 2]], 0.9);
    }
    yield; BODY_RAW.set(M, pts); BODY_PTS.set(M, yield* outerPts(M, pts));
    return (BODY[bkey] = M);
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
    const seen = new Set(), out = [];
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
    return Float32Array.from(out);
  }
  function* exactSteps(P, form, margin, beardGeo) {
    const M = bodyMap(form, beardGeo), pts = BODY_PTS.get(M), C0 = coarseOf(M);
    if (!pts || !pts.length) return;
    const roles = Object.keys(P.map);
    const key = (x, y, z) => (Math.round(x * 2e4) + 50000) * 1e10 + (Math.round(y * 2e4) + 50000) * 1e5 + (Math.round(z * 2e4) + 50000);
    const BA = XA, BE = XE;
    for (let pass = 0; pass < 3; pass++) {
      // bin every hat triangle that could reach the head by the directions it spans
      const bins = new Map(), tris = [];
      for (const role of roles) {
        const part = P.map[role], p = part.p, ix = part.ix, nv = p.length / 3;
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
          const id = tris.length;
          tris.push(part, va * 3, vb * 3, vc * 3);
          const us = [U[va], U[vb], U[vc]];
          let e0 = Math.min(W[va], W[vb], W[vc]), e1 = Math.max(W[va], W[vb], W[vc]);
          let a0 = Math.min(us[0], us[1], us[2]), a1 = Math.max(us[0], us[1], us[2]);
          if (a1 - a0 > BA / 2) { const w = us.map((u) => (u < BA / 2 ? u + BA : u)); a0 = Math.min(w[0], w[1], w[2]); a1 = Math.max(w[0], w[1], w[2]); }
          if (a1 - a0 > BA / 2) { a0 = 0; a1 = BA - 1; if (e0 + e1 > BE) e1 = BE - 1; else e0 = 0; }
          for (let j = Math.max(0, Math.floor(e0) - 1); j <= Math.min(BE - 1, Math.floor(e1) + 1); j++)
            for (let ii = Math.floor(a0) - 1; ii <= Math.floor(a1) + 1; ii++) {
              const k = j * BA + ((ii % BA) + BA) % BA;
              let L = bins.get(k); if (!L) bins.set(k, L = []);
              L.push(id);
            }
        }
      }
      if (!tris.length) break;
      const push = new Map();
      const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
      yield;
      for (let i = 0, rays = 0; i < pts.length; i += 5) {
        const L = bins.get(pts[i + 4]);
        if (!L) continue;
        if ((rays += L.length) > 9000) { rays = 0; yield; }
        const dx = pts[i], dy = pts[i + 1], dz = pts[i + 2], r = pts[i + 3];
        for (const id of L) {
          const part = tris[id], p = part.p, ia = tris[id + 1], ib = tris[id + 2], ic = tris[id + 3];
          A[0] = p[ia]; A[1] = p[ia + 1]; A[2] = p[ia + 2]; B[0] = p[ib]; B[1] = p[ib + 1]; B[2] = p[ib + 2]; C[0] = p[ic]; C[1] = p[ic + 1]; C[2] = p[ic + 2];
          const t = rayTri(dx, dy, dz, A, B, C);
          if (t <= 0 || t >= r + margin) continue;
          const need = r + margin - t;
          for (const i3 of [ia, ib, ic]) {
            const kk = key(p[i3], p[i3 + 1], p[i3 + 2]);
            if (!(push.get(kk) >= need)) push.set(kk, need);
          }
        }
      }
      if (!push.size) break;
      for (const role of roles) {
        const p = P.map[role].p;
        for (let i = 0; i < p.length; i += 3) {
          const D = push.get(key(p[i], p[i + 1], p[i + 2]));
          if (!D) continue;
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
     so no seam opens. A few passes, re-checking only what moved. */
  function clearHead(P, form, margin, beardGeo) {
    const M = bodyMap(form, beardGeo), C = coarseOf(M);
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
        const m = role === "strap" ? margin + 0.001 : margin;
        // per vertex, once a pass: its distance, the body under it, the coarse bound
        const Rv = new Float32Array(nv), Bv = new Float32Array(nv), Cv = new Float32Array(nv);
        for (let v = 0; v < nv; v++) {
          const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
          Rv[v] = Math.hypot(x - HC[0], y - HC[1], z - HC[2]);
          Cv[v] = coarseAt(x, y, z);
          Bv[v] = -1;                                  // looked up lazily
        }
        const bAt = (v) => (Bv[v] >= 0 ? Bv[v] : (Bv[v] = sphCell(M, p[v * 3], p[v * 3 + 1], p[v * 3 + 2])));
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
            const b = sphCell(M, x, y, z);
            if (b > 0 && b + m - r > need) need = b + m - r;
          }
          if (need > 1e-5) {
            for (const i3 of [ia, ib, ic]) {
              const kk = key(p[i3], p[i3 + 1], p[i3 + 2]);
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
          if (!D) continue;
          const dx = p[i] - HC[0], dy = p[i + 1] - HC[1], dz = p[i + 2] - HC[2], r = Math.hypot(dx, dy, dz) || 1;
          // a touch over, so the next pass converges instead of creeping
          const s = (r + D * 1.15) / r;
          p[i] = HC[0] + dx * s; p[i + 1] = HC[1] + dy * s; p[i + 2] = HC[2] + dz * s;
          moved.add(key(p[i], p[i + 1], p[i + 2]));
        }
      }
    }
  }
  // the SHELL map of a built hat: nearest surface per direction. Straps (they
  // lie on the skin by design), the riot's clear visor and hanging tails (they
  // hang BEHIND long hair, see fitHair) do not cover anything.
  // (nor does a hood's lining: it is the dark BEHIND a face, a beard hangs over it)
  const NO_COVER = { strap: 1, clear: 1, inside: 1 };
  function shellMap(geos, tails) {
    const M = new Float32Array(SA * SE).fill(Infinity);
    for (const role in geos) {
      if (NO_COVER[role] || (role === "tail" && !tails)) continue;
      const a = geoArrays(geos[role]);
      sphRaster(M, a.pos, a.ix, false);
    }
    return M;
  }
  /* G[j][i] (rows j, cols i). closedU wraps i. hint(i, j, p) -> the way the
     face should look; checked on a middle quad and the grid flipped to it.
     skip(i, j) -> true leaves quad (i, j) out. */
  function addGrid(part, G, closedU, hint, skip) {
    const rows = G.length, cols = G[0].length;
    if (rows < 2 || cols < 2) return;
    const base = part.p.length / 3;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const v = G[j][i];
      part.p.push(v[0], v[1], v[2]);
      part.uv.push(i / (closedU ? cols : cols - 1), j / (rows - 1));
    }
    const qi = closedU ? cols : cols - 1;
    let flip = false;
    if (hint) {
      let vote = 0;
      for (const jj of [0, (rows - 1) >> 1, rows - 2]) for (const ii of [0, qi >> 1, qi - 1]) {
        const a = G[jj][ii], b = G[jj][(ii + 1) % cols], d = G[jj + 1][ii], c = G[jj + 1][(ii + 1) % cols];
        let n = V.cross(V.sub(b, a), V.sub(d, a));
        if (V.len(n) < 1e-10) n = V.cross(V.sub(c, b), V.sub(d, b));
        if (V.len(n) < 1e-10) n = V.cross(V.sub(b, a), V.sub(c, a));
        vote += V.dot(n, hint(ii, jj, a)) < 0 ? -1 : 1;
      }
      flip = vote < 0;
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < qi; i++) {
      if (skip && skip(i, j)) continue;               // a hole (a helmet's eye port)
      const i2 = (i + 1) % cols;
      const a = base + j * cols + i, b = base + j * cols + i2, c = base + (j + 1) * cols + i2, d = base + (j + 1) * cols + i;
      if (flip) part.ix.push(a, c, b, a, d, c); else part.ix.push(a, b, c, a, c, d);
    }
  }
  const _m4 = () => new THREE.Matrix4();
  // any THREE BufferGeometry, transformed by m, into a part
  function addGeo(part, geo, m) {
    const g = geo.index ? geo : geo;
    const pos = g.attributes.position, base = part.p.length / 3, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m);
      part.p.push(v.x, v.y, v.z); part.uv.push(0.5, 0.5);
    }
    const flip = m.determinant() < 0;
    if (g.index) {
      for (let i = 0; i < g.index.count; i += 3) {
        const a = g.index.getX(i) + base, b = g.index.getX(i + 1) + base, c = g.index.getX(i + 2) + base;
        if (flip) part.ix.push(a, c, b); else part.ix.push(a, b, c);
      }
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        if (flip) part.ix.push(base + i, base + i + 2, base + i + 1); else part.ix.push(base + i, base + i + 1, base + i + 2);
      }
    }
    geo.dispose();
  }
  // a matrix that puts local +z along n, local +y along up-ish, at p
  function frameAt(p, n, up, sx, sy, sz) {
    const z = V.norm(n);
    let x = V.cross(up || [0, 1, 0], z);
    if (V.len(x) < 1e-6) x = V.cross([1, 0, 0], z);
    x = V.norm(x);
    const y = V.cross(z, x);
    const m = _m4();
    m.makeBasis(new THREE.Vector3(x[0], x[1], x[2]), new THREE.Vector3(y[0], y[1], y[2]), new THREE.Vector3(z[0], z[1], z[2]));
    m.scale(new THREE.Vector3(sx || 1, sy || 1, sz || 1));
    m.setPosition(p[0], p[1], p[2]);
    return m;
  }
  // a part's corners as a shape. shade, how light each is, waits in userData for whoever colours it (baked)
  function toGeometry(part) {
    const g = new THREE.BufferGeometry(), n = part.p.length / 3, by = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    g.setAttribute("position", new THREE.Float32BufferAttribute(part.p, 3));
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
    g.setAttribute("bodyFx", new THREE.BufferAttribute(fx, 4, true)); g.setAttribute("hatFab", new THREE.BufferAttribute(fab, 4, true)); g.setAttribute("hatSm", new THREE.BufferAttribute(sm, 4));
    g.userData.shade = sh;
    g.computeBoundingBox(); g.computeBoundingSphere();
    g._shared = true;
    return g;
  }

  /* A thick slab from a mid-surface grid M[j][i]: top (facing `up`), bottom,
     a rolled outer edge (the last row) and, if open, the two side edges.
     roles: {top, bottom, edge}. th = thickness (number or fn(i, j)). */
  function slab(P, M, closedU, th, upHint, roles, o) {
    o = o || {};
    const rows = M.length, cols = M[0].length;
    const N = [];
    for (let j = 0; j < rows; j++) {
      const row = [];
      for (let i = 0; i < cols; i++) {
        const iP = closedU ? (i + 1) % cols : Math.min(cols - 1, i + 1), iM = closedU ? (i - 1 + cols) % cols : Math.max(0, i - 1);
        const jP = Math.min(rows - 1, j + 1), jM = Math.max(0, j - 1);
        const du = V.sub(M[j][iP], M[j][iM]), dv = V.sub(M[jP][i], M[jM][i]);
        let n = V.norm(V.cross(du, dv));
        const h = upHint(i, j, M[j][i]);
        if (V.dot(n, h) < 0) n = V.mul(n, -1);
        row.push(n);
      }
      N.push(row);
    }
    const T = (i, j) => (typeof th === "function" ? th(i, j) : th) * 0.5;
    const top = M.map((r, j) => r.map((p, i) => V.add(p, V.mul(N[j][i], T(i, j)))));
    const bot = M.map((r, j) => r.map((p, i) => V.sub(p, V.mul(N[j][i], T(i, j)))));
    addGrid(P(roles.top), top, closedU, (i, j) => N[j][i]);
    addGrid(P(roles.bottom || roles.top), bot, closedU, (i, j) => V.mul(N[j][i], -1));
    // the rolled outer edge: top -> proud middle -> bottom
    const edgeRow = (j, outSign) => {
      const G = [[], [], []];
      for (let i = 0; i < cols; i++) {
        const jn = outSign > 0 ? Math.max(0, j - 1) : Math.min(rows - 1, j + 1);
        let out = V.norm(V.sub(M[j][i], M[jn][i]));
        // keep it perpendicular to the normal
        out = V.norm(V.sub(out, V.mul(N[j][i], V.dot(out, N[j][i]))));
        G[0].push(top[j][i]);
        G[1].push(V.add(M[j][i], V.mul(out, T(i, j) * 0.9)));
        G[2].push(bot[j][i]);
      }
      return G;
    };
    const eo = edgeRow(rows - 1, 1);
    addGrid(P(roles.edge || roles.top), eo, closedU, (i) => V.sub(eo[1][i], V.lerp(eo[0][i], eo[2][i], 0.5)));
    if (o.innerEdge) {
      const ei = edgeRow(0, -1);
      addGrid(P(roles.edge || roles.top), ei, closedU, (i) => V.sub(ei[1][i], V.lerp(ei[0][i], ei[2][i], 0.5)));
    }
    if (!closedU) {
      for (const side of [0, cols - 1]) {
        const G = [[], [], []];
        const sn = side === 0 ? 1 : cols - 2;
        for (let j = 0; j < rows; j++) {
          let out = V.norm(V.sub(M[j][side], M[j][sn]));
          out = V.norm(V.sub(out, V.mul(N[j][side], V.dot(out, N[j][side]))));
          G[0].push(top[j][side]); G[1].push(V.add(M[j][side], V.mul(out, T(side, j) * 0.9))); G[2].push(bot[j][side]);
        }
        // transpose so rows are the 3 layers along j
        addGrid(P(roles.edge || roles.top), G, false, (i2, j2) => V.sub(G[1][i2], V.lerp(G[0][i2], G[2][i2], 0.5)));
      }
    }
    return N;
  }

  /* A tube along a path of points with a guide normal per point (the surface
     it lies on). Cross-section: an ellipse w (along the surface) x h (off
     it), sitting ON the surface (its inner face at the path). */
  function tube(part, pts, nrm, w, h, closed, sides) {
    sides = sides || 6;
    const n = pts.length, G = [];
    for (let k = 0; k < n; k++) {
      const kp = closed ? (k + 1) % n : Math.min(n - 1, k + 1), km = closed ? (k - 1 + n) % n : Math.max(0, k - 1);
      const T = V.norm(V.sub(pts[kp], pts[km]));
      const N0 = V.norm(V.sub(nrm[k], V.mul(T, V.dot(nrm[k], T))));
      const S = V.norm(V.cross(T, N0));
      const ww = typeof w === "function" ? w(k / (n - 1)) : w, hh = typeof h === "function" ? h(k / (n - 1)) : h;
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const t = s / sides * TAU;
        const c = V.add(pts[k], V.mul(N0, hh * 0.5));
        ring.push(V.add(c, V.add(V.mul(S, Math.cos(t) * ww * 0.5), V.mul(N0, Math.sin(t) * hh * 0.5))));
      }
      G.push(ring);
    }
    // rows = along the path, cols = around
    const centre = (k) => V.add(pts[k], V.mul(V.norm(nrm[k]), (typeof h === "function" ? h(k / (n - 1)) : h) * 0.5));
    if (closed) G.push(G[0]);
    addGrid(part, G, true, (i, j, p) => V.sub(p, centre(Math.min(n - 1, j))));
    if (!closed) {
      for (const k of [0, n - 1]) {
        const c = centre(k);
        const fan = [G[k].map(() => c), G[k]];
        const dir = V.sub(pts[k], pts[k === 0 ? 1 : n - 2]);
        addGrid(part, fan, true, () => dir);
      }
    }
  }

  function ellipsoidPart(part, p, n, up, rx, ry, rz, seg) {
    addGeo(part, new THREE.SphereGeometry(1, seg || 8, Math.max(4, (seg || 8) - 2)), frameAt(p, n, up, rx, ry, rz));
  }
  function boxPart(part, p, n, up, w, h, d, r) {
    const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
    addGeo(part, g, frameAt(V.add(p, V.mul(V.norm(n), d * 0.5)), n, up, 1, 1, 1));
  }
  const SHAPES = {};
  function shapeGeo(kind) {
    const s = new THREE.Shape();
    if (kind === "star") {
      for (let i = 0; i < 14; i++) {
        const r = i % 2 ? 0.42 : 1, a = i / 14 * TAU;
        if (i) s.lineTo(Math.sin(a) * r, Math.cos(a) * r); else s.moveTo(0, r);
      }
    } else if (kind === "shield") {
      s.moveTo(0, 1); s.bezierCurveTo(0.35, 0.95, 0.7, 1.0, 0.85, 0.8); s.lineTo(0.8, 0.05);
      s.bezierCurveTo(0.7, -0.5, 0.25, -0.85, 0, -1); s.bezierCurveTo(-0.25, -0.85, -0.7, -0.5, -0.8, 0.05);
      s.lineTo(-0.85, 0.8); s.bezierCurveTo(-0.7, 1.0, -0.35, 0.95, 0, 1);
    } else {                                     // an oval crest
      for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU; if (i) s.lineTo(Math.sin(a) * 0.8, Math.cos(a)); else s.moveTo(0, 1); }
    }
    return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 6 });
  }
  function emblem(part, kind, p, n, size, depth) {
    addGeo(part, shapeGeo(kind), frameAt(p, n, [0, 1, 0], size, size, depth));
  }

  /* ---- THE CROWN SHELL -------------------------------------------------
     Rows from the band line (t = 0) to the crown pole (t = 1), columns round
     the head. Each point: the scalp point at (azimuth, elevation) pushed out
     along the scalp normal by off(a, t, p, n) — or, if o.radial is given,
     placed at radial distance radial(a, t, dir, R) from HC along the ray. */
  // Smooth cranial ovoid/ellipsoid exit distance from HC along unit ray d.
  // character.js's skull is a rounded cube whose top is a flat plateau; offsetting
  // it uniformly produces flat table-top helmets and caps. Blending upper rows
  // onto a true cranial dome gives every cap, beanie and helmet a natural rounded
  // crown while strictly clearing the skull underneath.
  function ellipExit(d, rx, ry, rz, cy, cz) {
    const oy = -(cy || 0), oz = -(cz || 0);
    const ix = 1 / (rx * rx), iy = 1 / (ry * ry), iz = 1 / (rz * rz);
    const A = d[0] * d[0] * ix + d[1] * d[1] * iy + d[2] * d[2] * iz;
    const B = 2 * (oy * d[1] * iy + oz * d[2] * iz);
    const C = oy * oy * iy + oz * oz * iz - 1;
    const disc = B * B - 4 * A * C;
    return disc > 0 ? (-B + Math.sqrt(disc)) / (2 * A) : Math.max(rx, ry, rz);
  }
  function domeCrown(d, R, t, bandOff, minOff, rx, ry, rz, cy, cz, blendT) {
    const r0 = R + bandOff;
    const rd = Math.max(R + minOff, ellipExit(d, rx, ry, rz, cy, cz));
    const w = sm01(t / (blendT || 0.32));
    return Math.max(R + minOff, lerp(r0, rd, w));
  }
  function crownGrid(H, o) { const it = crownSteps(H, o); let r; do r = it.next(); while (!r.done); return r.value; }
  // (a row at a time: a soldier's helmet, core/loop.js inPieces)
  function* crownSteps(H, o) {
    const seg = o.seg, rowsT = o.rowsT;
    const eb = [];
    for (let i = 0; i < seg; i++) { if (i % 12 === 11) yield; eb.push(H.bandE(i / seg * TAU, o.band(i / seg * TAU))); }
    const G = [];
    for (let j = 0; j < rowsT.length; j++) {
      yield;
      const t = rowsT[j], row = [];
      for (let i = 0; i < seg; i++) {
        const a = i / seg * TAU;
        const e = eb[i] + (PI / 2 - 0.002 - eb[i]) * t;
        const d = H.dirAE(a, e), R = H.hitDir(d);
        if (o.radial) {
          const r = o.radial(a, t, d, R);
          row.push([HC[0] + d[0] * r, HC[1] + d[1] * r, HC[2] + d[2] * r]);
        } else {
          const p = [HC[0] + d[0] * R, HC[1] + d[1] * R, HC[2] + d[2] * R];
          const n = H.normal(p), off = o.off(a, t, p, n);
          row.push(V.add(p, V.mul(n, off)));
        }
      }
      G.push(row);
    }
    return G;
  }
  function linRows(n, bias) { const r = []; for (let j = 0; j <= n; j++) r.push(Math.pow(j / n, bias || 1)); return r; }
  // the rim under a crown: from its band row in to the scalp (+ inset)
  function lipUnder(part, H, G, inset) {
    const row0 = G[0], inner = [];
    const M = H.form && CBZ.human && CBZ.human.geometry ? bodyMap(H.form) : null;
    for (let i = 0; i < row0.length; i++) {
      // the inner edge lands on the REAL head (character.js's skull and ears,
      // via the body map), not the analytic one: the analytic ear is a
      // smoothed box 8 mm proud of the real one, and a helmet skirt closed
      // onto it stood off the real ear
      const q = row0[i], dx = q[0] - HC[0], dy = q[1] - HC[1], dz = q[2] - HC[2], r = Math.hypot(dx, dy, dz) || 1;
      const b = M ? sphCell(M, q[0], q[1], q[2]) : 0;
      if (b > 0 && b + inset < r) inner.push([HC[0] + dx / r * (b + inset), HC[1] + dy / r * (b + inset), HC[2] + dz / r * (b + inset)]);
      else inner.push(H.project(q, inset).p);
    }
    addGrid(part, [row0, inner], true, () => [0, -1, 0]);
  }
  const outFrom = (c) => (i, j, p) => V.sub(p, c);
  const HINT_OUT = outFrom(HC);

  /* ---- LATHE CROWNS (a fedora / peaked cap / campaign hat crown is its
     own shape, not the skull's): rings round the vertical axis. */
  function ringPts(H, seg, yFn, pad) {
    const R = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, y = yFn(a), r = H.ring(a, y) + pad;
      R.push([Math.sin(a) * r, y, Math.cos(a) * r]);
    }
    return R;
  }

  // push a point out along the ray from the skull centre until it clears the
  // scalp by `off` — a lathe crown can never dip into the head it sits on
  function clearOut(H, p, off) {
    const d = [p[0] - HC[0], p[1] - HC[1], p[2] - HC[2]], r = V.len(d);
    if (r < 1e-6) return p;
    const u = [d[0] / r, d[1] / r, d[2] / r], R = H.hitDir(u) + off;
    return r >= R ? p : [HC[0] + u[0] * R, HC[1] + u[1] * R, HC[2] + u[2] * R];
  }

  /* ---- A BRIM ----------------------------------------------------------
     Mid-surface from an inner loop (the band) out to an outer rim. For a
     closed brim cols = seg round the head; for a bill, an arc. */
  function brim(P, inner, outerFn, rows, closedU, th, roles, yFn) {
    const M = [];
    for (let j = 0; j < rows; j++) {
      const v = j / (rows - 1), row = [];
      for (let i = 0; i < inner.length; i++) {
        const o = outerFn(i, v);
        const p = V.lerp(inner[i], o, v);
        if (yFn) p[1] = yFn(i, v, inner[i], o);
        row.push(p);
      }
      M.push(row);
    }
    return slab(P, M, closedU, th, () => [0, 1, 0], roles);
  }

  /* ---- THE KIT, IN MILLIMETRES -----------------------------------------
     A hat is cut on a head of 232 mm, chin to crown: x across, y up from under
     the chin, z to the face. The neck frame's three axes are not equally long
     (a head is narrower and shallower than the block it is drawn in, the
     profile's headX and headZ), so put() turns every corner into it at the very
     end, and what is round here is round when worn. */
  const UY = 0.6 / 232, PROP = { c: [0.80, 0.94] }, PROP0 = [0.74, 0.87], MID = 116;
  const SKULLS = Object.create(null);
  function skullOf(form) {
    if (SKULLS[form]) return SKULLS[form];
    const F = formOf(form), as = PROP[form] || PROP0, ux = UY / as[0], uz = UY / as[1];
    const L = F.lev ? (x, y, z) => F.lev(x * ux, y * UY, z * uz) : (x, y, z) => skullSdf(F, x * ux, y * UY, z * uz);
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
    const ringOf = new Map();
    function rho(a, y) {
      if (y >= top - 0.05) return 0;
      const k = Math.round(a * 1e4) * 1e5 + Math.round(y * 100); let r = ringOf.get(k);
      if (r === undefined) { if (ringOf.size > 6000) ringOf.clear(); ringOf.set(k, r = out(0, y, 0, Math.sin(a), 0, Math.cos(a))); }
      return r;
    }
    const skin = (a, y) => { const r = rho(a, y); return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    // the skin seen from the middle of the head, and how far out a point stands
    function hit(d) { return out(0, MID, 0, d[0], d[1], d[2]); }
    function clear(p, off) {
      const dx = p[0], dy = p[1] - MID, dz = p[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, R = out(0, MID, 0, dx / r, dy / r, dz / r) + off;
      if (r >= R) return p;
      const k = R / r; return [dx * k, MID + dy * k, dz * k];
    }
    // off the skin at (a, y) by k mm, along the skin's own slope
    function off(a, y, k) { const p = skin(a, y), q = n(p); return [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k]; }
    const E = CBZ.human && CBZ.human.earSpot && F.sdf ? CBZ.human.earSpot(F) : { x0: 0.29, yc: 0.305, zc: -0.035, H: 0.152, W: 0.108 }, ek = F.ear || 1;
    const ear = { x: E.x0 / ux, y: E.yc / UY, z: E.zc / uz, h: (E.H || 0.15) * ek / UY, w: (E.W || 0.10) * ek / uz };
    ear.top = ear.y + ear.h / 2; ear.bot = ear.y - ear.h / 2; ear.a = Math.atan2(ear.x, ear.z);
    const Y = faceAt(form);
    /* CLOTH DRAWN OVER A HEAD does not go into its hollows: it goes from the brow to the nose to the lip, and from ear to
       cheek. The far side of everything on the head (bodyMap), each hollow bridged and the whole of it ironed */
    let over = null;
    function drapeMap() {
      if (over) return over;
      const M = bodyMap(form), A = new Float32Array(SA * SE), W = new Float32Array(SA * SE), R1 = 3;
      const pass = (src, dst, f) => { for (let j = 0; j < SE; j++) { const e = (j + 0.5) / SE * PI - PI / 2, st = Math.max(1, Math.min(6, Math.round(1 / Math.max(0.17, Math.cos(e))))); for (let i = 0; i < SA; i++) dst[j * SA + i] = f(src, i, j, st); } };
      const mean = (s, i, j, st) => { let m = 0, w = 0; for (let b = -R1; b <= R1; b++) { const jj = Math.max(0, Math.min(SE - 1, j + b)); for (let a = -R1; a <= R1; a++) { const k = Math.exp(-(a * a + b * b) / 5); m += k * s[jj * SA + (((i + a * st) % SA) + SA) % SA]; w += k; } } return m / w; };
      // (a line across every hollow no wider than a span of cells: up and down, and round)
      const reach = (s, i, j, st) => { let m = s[j * SA + i]; for (const [da, db] of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (let n = 2; n <= 12; n += 2) { const ja = Math.max(0, Math.min(SE - 1, j - db * n)), jb = Math.max(0, Math.min(SE - 1, j + db * n)), v = 0.5 * (s[ja * SA + (((i - da * n * st) % SA) + SA) % SA] + s[jb * SA + (((i + da * n * st) % SA) + SA) % SA]) * Math.cos(n * 0.0245); if (v > m) m = v; } return m; };
      pass(M, W, reach); pass(W, A, mean); pass(A, W, mean);
      for (let k = 0; k < W.length; k++) W[k] = Math.max(W[k], M[k]);
      pass(W, A, mean);
      return (over = A);
    }
    // the point of that cloth on the ray through p, k mm off it
    function drape(p, k) {
      const M = drapeMap(), x = p[0] * ux, y = p[1] * UY - HC[1], z = p[2] * uz, r = Math.sqrt(x * x + y * y + z * z) || 1e-9;
      const u = (Math.atan2(x, z) + PI) * (SA / TAU) - 0.5, v = (Math.asin(Math.max(-1, Math.min(1, y / r))) + PI / 2) * (SE / PI) - 0.5, i = Math.floor(u), j = Math.floor(v), at = (a, b) => M[Math.max(0, Math.min(SE - 1, b)) * SA + ((a % SA) + SA) % SA];
      const R = lerp(lerp(at(i, j), at(i + 1, j), u - i), lerp(at(i, j + 1), at(i + 1, j + 1), u - i), v - j) / r, q = [p[0] * R, MID + (p[1] - MID) * R, p[2] * R], l = Math.hypot(q[0], q[1] - MID, q[2]) || 1, h = 1 + k / l;
      return [q[0] * h, MID + (q[1] - MID) * h, q[2] * h];
    }
    // out as far as that cloth, if it is further in
    function over_(p, k) { const q = drape(p, k), a = p[0] * p[0] + (p[1] - MID) * (p[1] - MID) + p[2] * p[2], b = q[0] * q[0] + (q[1] - MID) * (q[1] - MID) + q[2] * q[2]; return a >= b ? p : q; }
    const S = { form, F, ux, uz, L, out, n, rho, skin, hit, clear, off, drape, over: over_, cloth: drapeMap, ear, top, brow: Y.brow / UY, eye: Y.eye / UY, mouth: Y.mouth / UY };
    S.front = rho(0, S.brow + 20); S.back = rho(PI, S.ear.y);
    return (SKULLS[form] = S);
  }
  // where the face is laid out on this form (character.js): the middle of the brows, the eyes, the mouth, in the neck frame
  function faceAt(form) {
    let brow = 0.38, eye = 0.302, R = FACE_AT[form];
    try { const Q = CBZ.charHeadSurface && CBZ.charHeadSurface(form, 1); if (Q) { brow = Q.brow.restY; eye = Q.eye.y; } } catch (e) { /* a page without bodies */ }
    return { brow: brow, eye: eye, mouth: R ? R.mouth : form === "c" ? 0.118 : 0.124 };
  }

  /* THREE POINTS HOLD A HAT: how far over the brows it sits, over the ears, and how far under or over their tops at the
     back. The line through them is a plane, bent only as much as the ears ask. */
  function seat(S, front, side, back) {
    const f = S.brow + front, b = S.ear.top + back, ae = S.ear.a, s2 = Math.sin(ae) * Math.sin(ae);
    const c = (S.ear.top + side - (f + b) / 2 - (f - b) / 2 * Math.cos(ae)) / s2;
    return (a) => (f + b) / 2 + (f - b) / 2 * Math.cos(a) + c * Math.sin(a) * Math.sin(a);
  }
  // a line in mm as a band in the neck frame, for whoever fits hair to it
  const bandOfMm = (B) => (a, S) => B(a) * UY;

  /* WHAT IT IS MADE OF: how much of each cloth in the fabric picture (twill, felt, knit, straw), how many millimetres of it
     one tile is, and its gloss */
  const FAB = {
    plain:  { w: [0, 0, 0, 0], tile: 10, gloss: 0 },
    twill:  { w: [1, 0, 0, 0], tile: 9, gloss: 0 },
    cotton: { w: [0.55, 0, 0, 0], tile: 5, gloss: 0 },
    satin:  { w: [0.22, 0, 0, 0], tile: 5, gloss: 0.75 },
    felt:   { w: [0, 1, 0, 0], tile: 46, gloss: 0 },
    suede:  { w: [0, 0.8, 0, 0], tile: 24, gloss: 0.1 },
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
  };
  /* A SHEET of G[j][i] points in mm (rows j, columns i) into a part. hint(i, j, p) -> the way it should look. A:
       fab    what it is made of (FAB)
       wrap   its last column is its first again (its normals are one)
       pole   its last row is one point
       panel  cut to a point: the cloth keeps its size up the panel (else it goes round once, in whole tiles, or whole reps of them)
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
      if (A.panel) part.uv.push((q.l - L / 2) / T, CL[j][i] / T); else part.uv.push(i / (cols - 1) * round, (A.up ? CL[j][i] : tall[j]) / T);
      part.sh.push(A.sh == null ? 1 : typeof A.sh === "number" ? A.sh : A.sh(i, j, v, q));
      const f = A.fx ? A.fx(i, j, v, q) : null;
      part.fx.push(f ? f[0] : 0, f ? f[1] : 0, f && f[2] != null ? f[2] : F.gloss);
      part.fab.push(F.w[0], F.w[1], F.w[2], F.w[3]);
      const s = A.sm ? A.sm(i, j, v, q) || NONE4 : NONE4;
      part.sm.push(s[0], s[1], s[2], s[3]);
    }
    let flip = false;
    if (hint) {
      let vote = 0;
      const s1 = Math.max(1, (rows - 1) >> 3), s2 = Math.max(1, (cols - 1) >> 3);
      for (let jj = 0; jj < rows - 1; jj += s1) for (let ii = 0; ii < cols - 1; ii += s2) {
        const a = G[jj][ii], b = G[jj][ii + 1], d = G[jj + 1][ii], c = G[jj + 1][ii + 1], n = V.cross(V.sub(c, a), V.sub(d, b));
        vote += V.dot(n, V.norm(hint(ii, jj, a)));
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
    const at = (a, b, c) => lat(xi + a, yi + b, zi + c);
    return lerp(lerp(lerp(at(0, 0, 0), at(1, 0, 0), fx), lerp(at(0, 1, 0), at(1, 1, 0), fx), fy), lerp(lerp(at(0, 0, 1), at(1, 0, 1), fx), lerp(at(0, 1, 1), at(1, 1, 1), fx), fy), fz);
  }
  const bell = (x) => Math.exp(-x * x);
  // a smooth line through numbers k at t 0..1, flat at its ends if it is asked for
  function spline(k, t, x) {
    const n = k.length - 1, f = cl01(t) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i, at = (j) => (x === undefined ? k[j] : k[j][x]);
    const b = at(i), c = at(i + 1), a = i ? at(i - 1) : 2 * b - c, d = i + 2 <= n ? at(i + 2) : 2 * c - b;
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
      let q = V.cross(V.sub(a, b), V.sub(c, d)); if (V.len(q) < 1e-6) q = j ? N[j - 1][i] : [0, 1, 0]; q = V.norm(q); row.push(q);
    } N.push(row); }
    const face = o.out || [0, 1, 0], faceOf = typeof face === "function" ? (j, i) => V.norm(face(i, j, M[j][i])) : () => face; let up = 0; for (let j = 1; j < R; j++) for (let i = 0; i < C; i++) up += V.dot(N[j][i], faceOf(j, i)); if (up < 0) for (const r of N) for (const q of r) { q[0] = -q[0]; q[1] = -q[1]; q[2] = -q[2]; }
    if (o.seam) for (const q of N[0]) { q[0] = 0; const l = V.len(q) || 1; q[1] /= l; q[2] /= l; }
    const side = (k) => M.map((r, j) => r.map((p, i) => { const t = th(i, j) * k, q = N[j][i]; return [p[0] + q[0] * t, p[1] + q[1] * t, p[2] + q[2] * t]; }));
    const top = side(1), bot = side(-1), roles = o.roles || {}, st = o.stitch ? (i, j, p, q) => [q.M - q.m, edgeLen(M, i), o.first || 5, o.stitch] : null;
    const edgeLen = (function () { let L = null; return function (M, i) { if (!L) { L = [0]; for (let k = 1; k < C; k++) L.push(L[k - 1] + V.len(V.sub(M[R - 1][k], M[R - 1][k - 1]))); } return L[i]; }; })();
    const A = { fab: o.fab, wrap: wrap, up: o.up, sm: st, sh: o.sh, fx: o.fx, panel: o.panel }, B = { fab: o.underFab || o.fab, wrap: wrap, up: o.up, sm: st, sh: o.underSh != null ? o.underSh : 0.9, fx: o.underFx, panel: o.panel };
    const b1 = sheet(P(roles.top || "main"), S, top, (i, j) => N[j][i], A), b2 = sheet(P(roles.under || "under"), S, bot, (i, j) => V.mul(N[j][i], -1), B);
    if (o.seam) for (let i = 0; i < C / 2; i++) { P(roles.top || "main").weld.push([b1 + i, b1 + C - 1 - i]); P(roles.under || "under").weld.push([b2 + i, b2 + C - 1 - i]); }
    // the rim, and an open leaf's two ends, rolled
    const roll = (pts, k3) => {
      const G = []; const K = o.round || 3;
      for (let k = 0; k <= K; k++) { const f = k / K * PI; G.push(pts.map((e) => { const c = Math.cos(f) * e.t, s = Math.sin(f) * e.t * (o.bulge || 1); return [e.p[0] + e.n[0] * c + e.o[0] * s, e.p[1] + e.n[1] * c + e.o[1] * s, e.p[2] + e.n[2] * c + e.o[2] * s]; })); }
      sheet(P(roles.edge || roles.top || "main"), S, G, (i) => pts[i].o, { fab: o.edgeFab || o.fab, wrap: k3, sh: o.edgeSh != null ? o.edgeSh : 1.0, fx: o.fx ? (i, j, p, q) => o.fx(i, R - 1, p, q) : null });
    };
    const outOf = (p, q, n) => { let d = V.sub(p, q); d = V.sub(d, V.mul(n, V.dot(d, n))); return V.norm(d); };
    const rim = []; for (let i = 0; i < C; i++) { const p = M[R - 1][i], q = V.len(V.sub(p, M[R - 2][i])) > 0.02 ? M[R - 2][i] : M[0][Math.max(1, Math.min(C - 2, i))]; rim.push({ p: p, n: N[R - 1][i], o: outOf(p, q, N[R - 1][i]), t: th(i, R - 1) }); }
    roll(rim, wrap);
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
     mm off the head, k of the way along 0..1 */
  function sash(part, S, path, w, t, off, A, closed) {
    const n = path.length, G = [], F = [-1, -0.94, -0.45, 0, 0.45, 0.94, 1], W = typeof w === "function" ? w : () => w, O = typeof off === "function" ? off : () => off;
    for (let j = -1; j <= F.length; j++) { const u = F[Math.max(0, Math.min(6, j))], in_ = j < 0 || j === F.length; G.push(path.map(([a, y], i) => { const k = i / (n - 1), h = y + u * W(k) / 2, r = Math.max(48, S.rho(a, Math.min(S.top - 6, Math.max(34, h)))); return S.drape([Math.sin(a) * r, h, Math.cos(a) * r], O(k) + (in_ ? 0 : t)); })); }
    sheet(part, S, G, (i, j) => V.sub(G[4][i], MIDP), Object.assign({ wrap: !!closed }, A));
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
  /* A FLAT THING WITH AN OUTLINE lying on a surface: a badge, a buckle, a patch. line: [x, y] in mm round it, d thick, b its bevel */
  function plate(part, S, p, n, up, line, d, b, A) {
    const z = V.norm(n), x = V.norm(V.cross(up, z)), y = V.cross(z, x), at = (u, v, w) => [p[0] + x[0] * u + y[0] * v + z[0] * w, p[1] + x[1] * u + y[1] * v + z[1] * w, p[2] + x[2] * u + y[2] * v + z[2] * w];
    let cx = 0, cy = 0; for (const q of line) { cx += q[0] / line.length; cy += q[1] / line.length; }
    const ring = (k, w) => { const r = line.map((q) => at(cx + (q[0] - cx) * k, cy + (q[1] - cy) * k, w)); r.push(r[0].slice()); return r; };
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
    return { P, cover: { band: (a) => B(a) * UY, room: room } };
  }

  const PEAK_BAND = band([[0, 0.464], [1.57, 0.438], [PI, 0.418]]);
  function buildPeaked(lod, form, v) {
    // v: "police" (black band, silver), "captain" (black band, gold cord, crest),
    //    "chauffeur" (all one colour), "officer" (army: accent band, gold)
    const H = Head(form), P = parts(), seg = Q(lod, 44, 22);
    const bandH = 0.070, gold = v === "captain" || v === "officer";
    const bot = ringPts(H, seg, PEAK_BAND, O_SOFT);
    const topB = bot.map((p, i) => {
      const a = i / seg * TAU, y = p[1] + bandH, r = Math.max(Math.hypot(p[0], p[2]), H.ring(a, y) + O_SOFT);
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    });
    addGrid(P(v === "chauffeur" ? "main" : "accent"), [bot, topB], true, (i, j, p) => [p[0], 0, p[2]]);
    // the crown: soft saucer flare with rolled upper rim (not a rigid sharp tin-can corner)
    const rows = Q(lod, 7, 3), wall = [];
    const edge = (a) => {
      const rx = 0.420, rz = 0.428, c = Math.cos(a), s = Math.sin(a);
      const r = 1 / Math.sqrt((s * s) / (rx * rx) + (c * c) / (rz * rz));
      // natural saddle: proud front peak, gentle side droop, slight rear dip
      return [s * r, 0.702 + 0.068 * Math.pow(Math.max(0, c), 1.35) - 0.018 * s * s - 0.010 * Math.max(0, -c), c * r + 0.032];
    };
    for (let j = 0; j <= rows; j++) {
      const s = j / rows, row = [];
      for (let i = 0; i < seg; i++) {
        const a = i / seg * TAU, e = edge(a), b = topB[i];
        const k = Math.pow(s, 0.62) + 0.035 * Math.sin(PI * s);
        row.push([lerp(b[0], e[0], k), lerp(b[1], e[1], s), lerp(b[2], e[2], k)]);
      }
      wall.push(row);
    }
    for (const row of wall) for (let i = 0; i < row.length; i++) row[i] = clearOut(H, row[i], O_SOFT + 0.004);
    addGrid(P("main"), wall, true, (i, j, p) => [p[0], 0.35, p[2]]);
    const top = [];
    const tr = Q(lod, 5, 2);
    for (let j = 0; j <= tr; j++) {
      const q = 1 - j / tr, row = [];
      for (let i = 0; i < seg; i++) {
        const e = edge(i / seg * TAU), cy = 0.710;
        row.push([e[0] * q, lerp(cy + 0.018, e[1], Math.pow(q, 1.5)), lerp(0.032, e[2], q)]);
      }
      top.push(row);
    }
    for (const row of top) for (let i = 0; i < row.length; i++) row[i] = clearOut(H, row[i], O_SOFT + 0.004);
    addGrid(P("main"), top, true, () => [0, 1, 0]);
    lipUnder(P("accent"), H, [bot], 0.0012);
    // the peak: sculpted glossy black patent leather visor
    const cols = Q(lod, 15, 7), inner = [];
    for (let i = 0; i < cols; i++) {
      const u = i / (cols - 1) * 2 - 1, a = u * 1.22, r = H.ring(a, PEAK_BAND(a)) + O_SOFT - 0.003;
      inner.push([Math.sin(a) * r, PEAK_BAND(a) + 0.004, Math.cos(a) * r]);
    }
    brim(P, inner, function (i) {
      const u = i / (cols - 1) * 2 - 1, phi = u * PI / 2 * 0.96;
      return [0.365 * Math.sin(phi), 0, 0.13 + 0.36 * Math.cos(phi)];
    }, Q(lod, 5, 3), false, 0.012, { top: "peak", bottom: "peak", edge: "peak" }, function (i, vv, pi) {
      const u = i / (cols - 1) * 2 - 1;
      return pi[1] - vv * 0.095 - 0.028 * u * u * vv - 0.012 * vv * vv;
    });
    if (!lod) {
      // braided chin cord across the band over the peak, with twin buttons
      const pts = [], nr = [];
      for (let k = 0; k <= 14; k++) {
        const a = -1.32 + k / 14 * 2.64, y = PEAK_BAND(a) + 0.022, r = H.ring(a, y) + O_SOFT + 0.003;
        pts.push([Math.sin(a) * r, y, Math.cos(a) * r]); nr.push([Math.sin(a), 0, Math.cos(a)]);
      }
      tube(P(gold ? "metal" : "trim"), pts, nr, 0.018, 0.009, false, 6);
      for (const a of [-1.32, 1.32]) {
        const y = PEAK_BAND(a) + 0.022, r = H.ring(a, y) + O_SOFT + 0.005;
        ellipsoidPart(P("metal"), [Math.sin(a) * r, y + 0.006, Math.cos(a) * r], [Math.sin(a), 0, Math.cos(a)], [0, 1, 0], 0.016, 0.016, 0.009, 8);
      }
      // cap badge seated cleanly on the front peak panel
      const w0 = wall[2][0], w1 = wall[4][0];
      const n = V.norm(V.cross(V.sub(w1, w0), [1, 0, 0]));
      const nn = n[2] < 0 ? V.mul(n, -1) : n;
      emblem(P("metal"), v === "police" ? "shield" : (gold ? "crest" : "shield"), V.add(V.lerp(w0, w1, 0.35), V.mul(nn, 0.003)), nn, 0.048, 0.010);
    }
    return { P, cover: { band: PEAK_BAND, room: () => HA_HAIR } };
  }

  function buildMilcap(lod, form) {
    // BDU/OCP patrol cap: compact authentic height, subtle soft crown taper, curved bill
    const H = Head(form), P = parts(), seg = Q(lod, 40, 20);
    const MB = band([[0, 0.470], [1.57, 0.438], [PI, 0.416]]);
    const bot = ringPts(H, seg, MB, O_SOFT - 0.002);
    const rows = Q(lod, 4, 2), wall = [bot];
    const topY = (a) => 0.635 + 0.018 * Math.cos(a);
    for (let j = 1; j <= rows; j++) {
      const s = j / rows;
      wall.push(bot.map((p, i) => {
        const a = i / seg * TAU;
        const rBase = Math.hypot(p[0], p[2]);
        // subtle inward soft-cloth taper toward the top seam, never a giant tin can
        const r = Math.max(rBase * (1 + 0.012 * Math.sin(PI * s) - 0.03 * s * s), H.ring(a, lerp(p[1], topY(a), s)) + O_SOFT);
        return [Math.sin(a) * r, lerp(p[1], topY(a), s), Math.cos(a) * r + 0.008 * s];
      }));
    }
    for (const row of wall) for (let i = 0; i < row.length; i++) row[i] = clearOut(H, row[i], O_SOFT + 0.004);
    addGrid(P("main"), wall, true, (i, j, p) => [p[0], 0, p[2]]);
    const last = wall[wall.length - 1], top = [];
    for (let j = 0; j <= 3; j++) {
      const q = 1 - j / 3;
      top.push(last.map((p) => [p[0] * q, lerp(0.648, p[1], q * q), p[2] * q + (1 - q) * 0.008]));
    }
    for (const row of top) for (let i = 0; i < row.length; i++) row[i] = clearOut(H, row[i], O_SOFT + 0.004);
    addGrid(P("main"), top, true, () => [0, 1, 0]);
    lipUnder(P("under"), H, [bot], 0.0012);
    // curved patrol bill
    const cols = Q(lod, 13, 6), inner = [];
    for (let i = 0; i < cols; i++) {
      const u = i / (cols - 1) * 2 - 1, a = u * 1.12, r = H.ring(a, MB(a)) + O_SOFT - 0.003;
      inner.push([Math.sin(a) * r, MB(a) + 0.004, Math.cos(a) * r]);
    }
    brim(P, inner, function (i) {
      const u = i / (cols - 1) * 2 - 1, phi = u * PI / 2 * 0.95;
      return [0.36 * Math.sin(phi), 0, 0.13 + 0.34 * Math.cos(phi)];
    }, Q(lod, 4, 3), false, 0.012, { top: "main", bottom: "under", edge: "main" }, function (i, vv, pi) {
      const u = i / (cols - 1) * 2 - 1;
      return pi[1] - vv * 0.048 - 0.055 * u * u * vv;
    });
    return { P, cover: { band: MB, room: () => HA_HAIR } };
  }

  // lathe-crowned brimmed hats: fedora, trilby, cowboy, bucket, sun, campaign
  // Seated lower on the brow/occiput AND with sufficient crown headroom so the
  // skull never punches up through the crease, dome, or top of any hat.
  const HAT_BAND = band([[0, 0.468], [1.57, 0.436], [PI, 0.418]]);
  /* THE HATS OF THE COUNTRY. One block, creased and brimmed as each trade creases it:
     what one tells a man by at thirty metres is the outline of his hat.
       (none) cattleman   gus  high behind, sloped to the brow   open  never creased
       tele   low, a flat top with a rim to it, wide flat brim   pinch  pinched in front
       boss   ten gallons   flat  the preacher's, dead level     old  sat on, sweated through */
  const COWBOY = {
    cattleman: {},
    gus:   { hc: 0.400, rake: 0.185, taper: 0.17, side: 0.070, pinch: 0.062, crease: 0.050, reach: 0.245, curl: 0.120 },
    open:  { hc: 0.310, dome: 1, side: 0, pinch: 0, crease: 0, reach: 0.270, curl: 0.070 },
    tele:  { hc: 0.196, taper: 0.03, side: 0, pinch: 0, crease: 0, rim: 0.034, reach: 0.285, curl: 0.055, ribbon: 0.050 },
    pinch: { hc: 0.276, taper: 0.13, side: 0.018, pinch: 0.088, crease: 0.060, reach: 0.225, curl: 0.205, ribbon: 0.024 },
    boss:  { hc: 0.372, taper: 0.05, side: 0.070, pinch: 0.050, crease: 0.092, reach: 0.300, curl: 0.215, ribbon: 0.030 },
    flat:  { hc: 0.214, taper: 0.05, side: 0, pinch: 0, crease: 0, level: 1, reach: 0.235, curl: 0, plane: 1, ribbon: 0.042 },
    old:   { hc: 0.252, taper: 0.12, side: 0.052, pinch: 0.034, crease: 0.088, reach: 0.262, curl: 0.060, sag: 0.075, sweat: 1, ribbon: 0 },
    lady:  { hc: 0.250, taper: 0.11, side: 0.050, pinch: 0.050, crease: 0.056, reach: 0.215, curl: 0.225, ribbon: 0.022 },
  };
  function buildBrimmed(lod, form, kind, v) {
    const H = Head(form), P = parts(), seg = Q(lod, 48, 26);
    const S = {
      fedora:   { hc: 0.258, taper: 0.12, pinch: 0.072, crease: 0.052, reach: 0.165, lat: 1.24, snap: 1.1, ribbon: 0.046 },
      trilby:   { hc: 0.232, taper: 0.14, pinch: 0.060, crease: 0.044, reach: 0.095, lat: 1.22, snap: 1.7, ribbon: 0.038 },
      cowboy:   { hc: 0.288, taper: 0.09, pinch: 0.044, crease: 0.068, side: 0.058, reach: 0.255, lat: 1.24, curl: 0.180, ribbon: 0.032 },
      bucket:   { hc: 0.228, taper: 0.14, round: 1, reach: 0.146, lat: 1.18, slope: 0.072 },
      sun:      { hc: 0.262, dome: 1, reach: 0.34, lat: 1.18, droop: 0.092, wave: 0.018, ribbon: 0.040 },
      tophat:   { level: 1, hc: 0.430, taper: -0.03, reach: 0.105, lat: 1.18, curl: 0.075, ribbon: 0.060 },
      firehat:  { hc: 0.268, dome: 1, reach: 0.088, rear: 0.150, lat: 1.14, droop: 0.060, wave: 0, comb: 0.030, shield: 1 },
      campaign: { hc: 0.296, montana: 1, reach: 0.235, lat: 1.22, flat: 1, ribbon: 0.034 },
    }[kind];
    if (kind === "cowboy" && COWBOY[v]) Object.assign(S, COWBOY[v]);
    const bandY = kind === "bucket" || kind === "sun" ? band([[0, 0.460], [1.57, 0.436], [PI, 0.426]]) : HAT_BAND;
    const base = ringPts(H, seg, bandY, 0.012);
    const baseYAvg = base.reduce((s, p) => s + p[1], 0) / base.length;
    const rows = Q(lod, 10, 4), wall = [];
    for (let j = 0; j <= rows; j++) {
      const s = j / rows;
      wall.push(base.map((p, i) => {
        const a = i / seg * TAU, r0 = Math.hypot(p[0], p[2]);
        let r, y;
        if (S.dome) {
          // Smooth round dome crown cleanly clearing the skull plateau all around
          const ang = s * PI * 0.5;
          r = r0 * Math.pow(Math.cos(ang), 0.92);
          y = lerp(p[1], baseYAvg, 0.65 * s) + S.hc * Math.pow(Math.sin(ang), 0.92);
          if (S.comb) { const near = Math.exp(-Math.pow(Math.sin(a) * r / 0.045, 2)); y += S.comb * near * sm01(s * 3); r += 0.4 * S.comb * near * (1 - s); }     // (the ridge from brow to nape)
        } else if (S.montana) {
          // Crisp four-dent Montana peak
          const dent = 0.24 * sm01(s * 1.55) * (1 - Math.cos(4 * a)) / 2;
          // (it stands up from the brim, and is pinched at four corners near the top: it ran to a point like a witch's)
          const k = sm01((s - 0.62) / 0.38);
          r = r0 * (1.02 - 0.20 * s) * (1 - dent * (1 - 0.5 * k)) * (1 - 0.86 * k * k);
          y = p[1] + S.hc * (s < 0.62 ? s / 0.62 * 0.80 : 0.80 + 0.20 * Math.sin((s - 0.62) / 0.38 * PI / 2));
        } else {
          r = r0 * (1 - S.taper * s);
          if (S.pinch) r -= S.pinch * Math.exp(-Math.pow((Math.abs(wrapA(a)) - 0.52) / 0.26, 2)) * sm01((s - 0.30) / 0.65);
          if (S.side) r -= S.side * Math.exp(-Math.pow((Math.abs(wrapA(a)) - 1.38) / 0.38, 2)) * sm01((s - 0.40) / 0.55);
          if (S.round) r -= 0.036 * sm01((s - 0.68) / 0.32);
          const yRef = S.round ? lerp(p[1], baseYAvg, 0.72 * s) : S.level ? lerp(p[1], baseYAvg, s) : p[1];
          y = yRef + S.hc * s - (S.round ? 0.012 * sm01((s - 0.76) / 0.24) : 0) - (S.rake ? S.rake * s * (0.5 + 0.5 * Math.cos(a)) : 0);      // (rake: it falls away to the brow)
          if (S.sweat) y += 0.016 * Math.sin(3 * a + 1) * s;
        }
        return [Math.sin(a) * r, y, Math.cos(a) * r];
      }));
    }
    for (const row of wall) for (let i = 0; i < row.length; i++) row[i] = clearOut(H, row[i], O_SOFT + 0.004);
    addGrid(P("main"), wall, true, (i, j, p) => [p[0], 0.3, p[2]]);
    if (!S.dome && !S.montana) {
      // Sculpted crown top with real teardrop / cattleman center crease
      const last = wall[wall.length - 1], tr = Q(lod, 6, 3), top = [];
      for (let j = 0; j <= tr; j++) {
        const q = 1 - j / tr;
        top.push(last.map((p) => {
          const x = p[0] * q, z = p[2] * q - (1 - q) * 0.01;
          // Raised crown shoulder ridge around the perimeter, dipping smoothly into the center crease
          let y = lerp(p[1] + (S.round || S.plane ? 0.008 : 0.022), p[1], q * q);
          if (S.rim) y -= S.rim * sm01((1 - q) / 0.22) * (1 - 0.45 * sm01((0.35 - q) / 0.35));        // (a gutter round a flat crown)
          if (S.crease) {
            const w = kind === "cowboy" ? 0.072 : (0.058 + 0.038 * sm01((-z + 0.1) / 0.3));
            y -= S.crease * Math.exp(-(x / w) * (x / w)) * sm01((0.36 - Math.abs(z + 0.01)) / 0.14) * sm01((1 - q) / 0.25);
          }
          return [x, y, z];
        }));
      }
      for (const row of top) for (let i = 0; i < row.length; i++) row[i] = clearOut(H, row[i], O_SOFT + 0.004);
      addGrid(P("main"), top, true, () => [0, 1, 0]);
    }
    lipUnder(P("under"), H, [base], 0.0012);
    if (S.sweat) {                                      // years of sweat, come up through the felt in a tide
      const K = Math.min(rows, Q(lod, 4, 2)), G = [];
      for (let j = 0; j <= K; j++) G.push(wall[j].map((p, i) => { const r = Math.hypot(p[0], p[2]) + (j === K ? -0.002 : 0.0025), a = i / seg * TAU, y = p[1] + (j === K ? 0.014 * Math.sin(3 * a) + 0.007 * Math.sin(7 * a) : 0); return [Math.sin(a) * r, y, Math.cos(a) * r]; }));
      addGrid(P("stain"), G, true, (i, j, p) => [p[0], 0, p[2]]);
    }
    // ribbon / hatband on the crown base
    if (S.ribbon) {
      const lo = wall[0], hiRow = [];
      const sR = S.ribbon / S.hc;
      for (let i = 0; i < seg; i++) {
        const j = Math.min(wall.length - 1, Math.max(1, Math.round(sR * rows)));
        const f = Math.min(1, sR * rows / j);
        hiRow.push(V.lerp(lo[i], wall[j][i], f));
      }
      const push = (row) => row.map((p) => { const r = Math.hypot(p[0], p[2]) + 0.0045; const a = Math.atan2(p[0], p[2]); return [Math.sin(a) * r, p[1], Math.cos(a) * r]; });
      addGrid(P("accent"), [push(lo), push(hiRow)], true, (i, j, p) => [p[0], 0, p[2]]);
      if (!lod && (kind === "fedora" || kind === "trilby")) {
        // Layered grosgrain bow on the left side
        const a = PI / 2 + 0.25, p = push([lo[Math.round(a / TAU * seg) % seg]])[0];
        const nn = [Math.sin(a), 0, Math.cos(a)];
        boxPart(P("accent"), V.add(p, [0, S.ribbon * 0.5, 0]), nn, [0, 1, 0], 0.068, S.ribbon * 0.92, 0.009);
        boxPart(P("trim"), V.add(p, V.mul(nn, 0.005)).map((x, k) => k === 1 ? x + S.ribbon * 0.5 : x), nn, [0, 1, 0], 0.018, S.ribbon * 0.98, 0.008);
      }
      if (!lod && kind === "cowboy") {
        // Silver western buckle on the left leather hatband
        const a = PI / 2 + 0.18, p = push([lo[Math.round(a / TAU * seg) % seg]])[0];
        boxPart(P("metal"), V.add(p, [0, S.ribbon * 0.5, 0]), [Math.sin(a), 0, Math.cos(a)], [0, 1, 0], 0.036, S.ribbon * 0.85, 0.010);
      }
    }
    if (S.shield) {                                    // the front plate, leaning on the crown
      const p = wall[Math.min(2, wall.length - 1)][0], f = wall[0][0];
      boxPart(P("accent"), [0, f[1] + 0.105, Math.max(f[2], p[2]) - 0.006], V.norm([0, 0.22, 1]), [0, 1, 0], 0.150, 0.170, 0.012);
    }
    // the brim (lateral width boosted by S.lat to compensate HEAD_SX=0.76)
    const inner = base.map((p) => { const r = Math.hypot(p[0], p[2]) - 0.004, a = Math.atan2(p[0], p[2]); return [Math.sin(a) * r, p[1], Math.cos(a) * r]; });
    const yAvg = inner.reduce((s, p) => s + p[1], 0) / inner.length;
    const lat = S.lat || 1.15;
    brim(P, inner, function (i) {
      const a = i / seg * TAU, r = Math.hypot(inner[i][0], inner[i][2]);
      const sn = Math.sin(a), cs = Math.cos(a);
      const reach = (S.reach + (S.rear || 0) * Math.pow(Math.max(0, -cs), 1.6)) * (S.flat ? (1 + (lat - 1) * sn * sn) : (1 + (lat - 1.08) * sn * sn));
      return [sn * (r + reach), 0, cs * (r + reach) + (S.flat ? 0.01 : 0)];
    }, Q(lod, 6, 3), true, S.flat ? 0.015 : 0.012, { top: "main", bottom: "under", edge: "main" }, function (i, vv, pi) {
      const a = i / seg * TAU, c = Math.cos(a), sn = Math.sin(a);
      if (S.flat) return lerp(pi[1], yAvg - 0.004, vv) + 0.006 * vv * vv;
      let y = pi[1];
      if (S.snap) y += vv * S.reach * (-0.32 * S.snap * Math.pow(Math.max(0, c), 1.45) + 0.34 * S.snap * Math.max(0, -c)) + vv * vv * 0.024 * sn * sn;
      if (S.curl) y += S.curl * Math.pow(vv, 1.65) * Math.pow(Math.abs(sn), 1.6) - 0.052 * vv * Math.pow(Math.max(0, c), 1.6) - 0.032 * vv * Math.pow(Math.max(0, -c), 1.6);
      if (S.sag) y -= S.sag * vv * vv * (0.55 + 0.45 * Math.sin(2 * a + 0.7) + 0.30 * Math.sin(5 * a));       // (it has been rained on and sat on)
      if (S.slope) y -= S.slope * vv + 0.018 * vv * vv + (lod ? 0 : 0.003 * Math.sin(4 * PI * vv));
      if (S.droop) y -= S.droop * Math.pow(vv, 1.5) - S.wave * Math.sin(7 * a) * vv * vv;
      return y;
    });
    if (!lod && kind === "campaign" && v === "sheriff") {
      const p = wall[3][0], n = V.norm([0, 0.25, 1]);
      emblem(P("metal"), "star", V.add(p, [0, 0, 0.005]), n, 0.048, 0.008);
    }
    return { P, cover: { band: bandY, room: () => HA_HAIR } };
  }

  function buildHardhat(lod, form, v) {
    const H = Head(form), P = parts(), seg = Q(lod, 44, 22);
    const B = band([[0, 0.474], [1.57, 0.448], [PI, 0.425]]);
    // True high-dome rounded HDPE safety shell (NO flat box top)
    const G = crownGrid(H, {
      seg, rowsT: Q(lod, [0, 0.08, 0.2, 0.34, 0.48, 0.62, 0.76, 0.88, 1], [0, 0.3, 0.6, 1]), band: B,
      radial(a, t, d, R) {
        let r = domeCrown(d, R, t, 0.042, 0.036, 0.398, 0.415, 0.412, 0.022, -0.006, 0.24);
        const x = d[0] * r;
        // Classic raised V-gard stiffening center crest + side ribs
        r += 0.022 * Math.exp(-(x / 0.052) * (x / 0.052)) * sm01(t * 2.2) * (1 - 0.15 * Math.pow(1 - t, 2));
        r += 0.009 * Math.exp(-Math.pow((Math.abs(x) - 0.145) / 0.032, 2)) * sm01((t - 0.16) * 3);
        return r;
      },
    });
    addGrid(P("main"), G, true, HINT_OUT);
    // the brim: crisp angled safety peak at front + full-perimeter rain gutter lip
    const inner = G[0].map((p) => V.add(p, [0, 0.003, 0]));
    brim(P, inner, function (i) {
      const a = i / seg * TAU, c = Math.cos(a), sn = Math.sin(a), p = inner[i], r = Math.hypot(p[0], p[2]);
      const reach = 0.032 + 0.125 * Math.pow(Math.max(0, c), 2.0);
      return [sn * (r + reach * (1 + 0.15 * sn * sn)), 0, c * (r + reach)];
    }, Q(lod, 4, 3), true, 0.014, { top: "main", bottom: "under", edge: "main" }, function (i, vv, pi) {
      const c = Math.cos(i / seg * TAU);
      return pi[1] - vv * (0.022 * Math.max(0, c) + 0.005) + 0.005 * vv * vv * (1 - Math.max(0, c));
    });
    // visible internal suspension headband under the rim (hugs the head snugly)
    const pts = [], nr = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, y = B(a) - 0.004, r = H.ring(a, y) + HA - 0.0015;
      pts.push([Math.sin(a) * r, y, Math.cos(a) * r]); nr.push([Math.sin(a), 0, Math.cos(a)]);
    }
    tube(P("trim"), pts, nr, 0.034, 0.006, true, 4);
    lipUnder(P("trim"), H, G, 0.003);
    if (v === "lamp") {                                 // a miner's: the lamp on its plate, the cable over the crown
      const row = G[Math.min(G.length - 2, Q(lod, 3, 1))], p = row[0], n = V.norm([0, 0.10, 1]);
      boxPart(P("trim"), V.add(p, V.mul(n, 0.012)), n, [0, 1, 0], 0.105, 0.110, 0.030);
      addGeo(P("trim"), new THREE.CylinderGeometry(0.052, 0.044, 0.056, lod ? 8 : 14), frameAt(V.add(p, V.mul(n, 0.050)), [0, 1, 0], n, 1, 1, 1));
      ellipsoidPart(P("lamp"), V.add(p, V.mul(n, 0.076)), n, [0, 1, 0], 0.043, 0.043, 0.012, lod ? 8 : 12);
      if (!lod) { const pts = [], nr = []; for (let j = 4; j < G.length; j++) { pts.push(G[j][0]); nr.push(V.norm(V.sub(G[j][0], HC))); } for (let j = G.length - 2; j >= 0; j--) { const q = G[j][seg >> 1]; pts.push(q); nr.push(V.norm(V.sub(q, HC))); } tube(P("trim"), pts, nr, 0.014, 0.012, false, 5); }
    }
    return { P, cover: { band: B, room: () => HA + 0.022 } };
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

  /* TWO ENDS OF CLOTH and the knot they come out of: at p, out of n, tied. long, wide in mm */
  function knotted(P, S, a, y, o) {
    const k = S.over(S.skin(a, y), o.off || 5), n = V.norm([Math.sin(a), 0.1, Math.cos(a)]), x = V.norm(V.cross([0, 1, 0], n)), at = (u, v, w) => [k[0] + x[0] * u + n[0] * w, k[1] + v + n[1] * w, k[2] + x[2] * u + n[2] * w];
    const fab = o.fab || FAB.print, s = o.size || 1, G = [], m = Q(o.lod, 6, 4), c = Q(o.lod, 10, 6);
    for (let j = 0; j <= m; j++) { const e = -PI / 2 + j / m * PI, ce = Math.cos(e); G.push(turns(c).map((f) => at(Math.cos(f) * ce * 12 * s * (1 + 0.10 * Math.sin(3 * f)), Math.sin(e) * 9.5 * s + 2.2 * s * Math.sin(2 * f) * ce, Math.sin(f) * ce * 9 * s + 3 * s))); }
    sheet(P(o.role || "main"), S, G, (i, j, p) => V.sub(p, k), { fab: fab, wrap: true, pole: true, sh: (i, j) => 0.80 + 0.2 * (j / m) });
    for (const side of [-1, 1]) {
      const L = (side < 0 ? 1 : 0.86) * (o.long || 78), W = o.wide || 25, M = [], R = Q(o.lod, 7, 3), Cn = Q(o.lod, 4, 2);
      for (let j = 0; j <= R; j++) {
        const t = j / R, w = lerp(8, W, sm01(t * 1.5)) * (1 - 0.55 * sm01((t - 0.72) / 0.28)) * s, cx = side * (6 + (o.spread || 16) * Math.pow(t, 0.8)), cy = -L * (0.12 * t + 0.88 * t * t * (1.4 - 0.4 * t)) + 3, row = [];
        for (let i = 0; i <= Cn; i++) { const u = i / Cn * 2 - 1, f = 2.6 * Math.sin(u * 3.1 + t * 4 + side) * (1 - t * 0.4), q = at(cx + side * 0.25 * L * t * 0.4 + u * w / 2, cy + side * u * w * 0.12, 7 * (1 - t) + 4 + f); row.push(S.over(q, 2.4 + 1.2 * (1 - u * u))); }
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
    sheet(P("main"), S, G, OUTM, { fab: FAB.print, rep: 20, wrap: true, pole: true, sh: (i, j, p) => (lod ? 1 : [0.94, 1, 1.02, 0.86, 0.95][j] || 1) * (0.98 + 0.05 * noise3(p[0] / 20, p[1] / 20, p[2] / 20)), sm: lod ? null : (i, j, p, q) => (j < 5 ? [q.m - 1.5, q.l, 1.4, -9] : null) });
    hem(P("under"), S, G[0], 1.6, { fab: FAB.cotton }, 6);
    knotted(P, S, PI, kn, { lod: lod, off: 4 });
    if (v === "mask") faceRag(P, S, lod);
    return { P, cover: { band: (a) => B(a) * UY, hideBeard: v === "mask" } };
  }
  /* TIED OVER THE NOSE AND MOUTH: a cloth folded to a point, from the bridge of the nose and under the eyes round to the ears,
     down over the chin to the throat. It hangs from the nose and the cheekbones and does not go in under them. */
  function faceRag(P, S, lod, o) {
    o = o || {}; const nx = Q(lod, 22, 10), ny = Q(lod, 11, 5), M = [], yN = S.eye - 15, yE = S.ear.y + 4, role = o.role || "accent", tip = o.low != null ? o.low : -26, wideA = o.wide || 1.62;
    for (let j = 0; j <= ny; j++) {
      const t = j / ny, row = [];
      for (let i = 0; i <= nx; i++) {
        const u = i / nx * 2 - 1, w = Math.abs(u), a = u * (wideA - 0.10 * t), top = lerp(yN - 6 * sm01(w / 0.30), yE, sm01((w - 0.25) / 0.75)), low = lerp(tip, S.ear.bot - 4 + (o.low != null ? tip * 0.7 : 0), Math.pow(sm01(w / 0.92), 0.8)), y = lerp(top, low, t);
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
    const b = [], y1 = S.ear.y - 4; for (let i = 0; i <= K; i++) { const k = i / K; b.push([lerp(1.50, TAU - 1.50, k), y1 - 14 * Math.sin(PI * k)]); }
    sash(P(role), S, b, (k) => 15 + 15 * Math.pow(Math.abs(k * 2 - 1), 3), 1.0, (k) => 1.6 + 6 * Math.sin(PI * k), { fab: FAB.print, sh: 0.92 });
    knotted(P, S, PI, y1 - 14, { lod: lod, role: role, off: 9, size: 0.8, long: 58 });
  }
  // SATIN, tight as skin: a seam from brow to nape, the ties crossed round the forehead, the cape down the neck
  function buildDurag(lod, form) {
    const S = skullOf(form), P = parts(), B = seat(S, 30, 8, -44), rows = Q(lod, 12, 6), n = Q(lod, 18, 10);
    const C = crownOf(S, { B: B, over: true, gap: 1.0, rise: 2.6, z: -4, min: 1.5, n: 2.1, bump: (a, t, p) => (lod ? 0 : 0.5 * Math.sin((p[1] + Math.abs(p[0]) * 0.5) / 5.5) * sm01((p[1] - 150) / 30 * -1 + 1) * Math.max(0, -Math.cos(a) + 0.3)) });
    for (const side of [0, 1]) {
      const G = []; for (let j = 0; j <= rows; j++) { const r = []; for (let i = 0; i <= n; i++) { const a = side * PI + i / n * PI, p = C.at(a, j / rows), k = 0.9 * bell(p[0] / 4) * sm01(j / 2), d = V.norm(V.sub(p, MIDP)); r.push(V.add(p, V.mul(d, k))); } G.push(r); }
      sheet(P("main"), S, G, OUTM, { fab: FAB.satin, panel: true, sm: lod ? null : (i, j, p, q) => [Math.min(q.l, q.L - q.l), q.m, 2.6, -9], sh: (i, j) => 0.96 });
    }
    hem(P("under"), S, round(Q(lod, 36, 20), (a) => C.at(a, 0)), 1.1, { fab: FAB.satin }, 5);
    // the ties: wide and flat, twice round, one over the other at the brow
    for (const [f, up, o] of [[1, 0, 1.9], [-1, 7, 3.0]]) {
      const pts = [], K = Q(lod, 32, 18);
      for (let k = 0; k <= K; k++) { const a = PI + f * k / K * TAU; pts.push([a, B(a) + 14 + up * Math.cos(a) * 0.6 + 6 * f * Math.sin(a)]); }
      sash(P("main"), S, pts, (t) => 31 - 7 * bell((t - 0.5) * 2.4), 0.9, o, { fab: FAB.satin, sh: 0.98 });
    }
    const M = [], R = Q(lod, 7, 4), Cn = Q(lod, 10, 5);
    for (let j = 0; j <= R; j++) { const t = j / R, row = []; for (let i = 0; i <= Cn; i++) { const u = i / Cn * 2 - 1, a = PI + u * lerp(0.80, 0.52, t), y = lerp(B(PI) + 14, -16, t), r = Math.max(50, S.rho(a, Math.max(34, y))); row.push(S.drape([Math.sin(a) * r, y, Math.cos(a) * r], 2.6 + 3 * t + (lod ? 0 : 2.6 * Math.cos(u * 8.5) * t))); } M.push(row); }
    leaf(P, S, M, { th: 1, ends: true, round: 1, fab: FAB.satin, roles: { top: "main", under: "under", edge: "main" }, out: [0, 0, -1], sh: (i, j) => 0.88 + 0.12 * (0.5 + 0.5 * Math.cos((i / Cn * 2 - 1) * 8.5)), underSh: 0.7 });
    if (!lod) knotted(P, S, PI, B(PI) + 16, { lod: lod, off: 5, fab: FAB.satin, size: 0.7, long: 120, wide: 22, spread: 12 });
    // (worn over short hair, waves or braids: it takes all of it)
    return { P, cover: { band: (a) => B(a) * UY - 0.3, rim: B, hideLong: true } };
  }
  // the same square rolled to a rope and tied round the brow, the hair standing over it
  function buildHeadband(lod, form) {
    const S = skullOf(form), P = parts(), B = seat(S, 34, 24, 10), n = Q(lod, 44, 24), m = Q(lod, 9, 6), G = [];
    for (let j = 0; j <= m; j++) G.push(turns(n).map((a) => { const f = j / m * TAU, w = 3.6 + (lod ? 0 : 0.7 * Math.sin(f * 2 + a * 9) + 0.5 * Math.sin(f * 3 - a * 14)), h = 14.5 + (lod ? 0 : 1.6 * Math.sin(a * 5 + 1)), p = S.off(a, B(a) + Math.sin(f) * h, 0.5 + w + Math.cos(f) * w); return p; }));
    sheet(P("main"), S, G, (i, j, p) => { const q = S.off(Math.atan2(p[0], p[2]), B(Math.atan2(p[0], p[2])), 4); return V.sub(p, q); }, { fab: FAB.print, rep: 20, wrap: true, sh: (i, j) => 0.97 + 0.07 * Math.sin(j / m * TAU * 2 + i / n * TAU * 9 + 0.8) });
    knotted(P, S, PI - 0.25, B(PI) + 2, { lod: lod, off: 6, long: 92, wide: 22 });
    return { P, cover: { slice: [(a) => (B(a) - 15) * UY, (a) => (B(a) + 14) * UY], room: () => HA + 0.004 } };
  }


  /* A TRAPPER'S CAP: cloth over the crown, fur turned up on the brow, a flap each side
     down over the ear. "one": one of them has lost its string and stands out. */
  function buildTrapper(lod, form, v) {
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 44, 22);
    const B = band([[0, 0.462], [1.1, 0.420], [1.6, 0.372], [2.3, 0.292], [PI, 0.262]]);
    const G = crownGrid(H, { seg, rowsT: Q(lod, [0, 0.08, 0.2, 0.36, 0.52, 0.68, 0.84, 1], [0, 0.3, 0.65, 1]), band: B, radial(a, t, d, R) { return domeCrown(d, R, t, O_SOFT + 0.010, O_SOFT + 0.012, 0.366, 0.380, 0.380, 0.026, -0.006, 0.26) - (lod ? 0 : 0.004 * Math.exp(-Math.pow(wrapA(2 * a) / 0.10, 2)) * (1 - t)); } });
    addGrid(P("main"), G, true, HINT_OUT); lipUnder(P("under"), H, G, 0.0012);
    const fuzz = (i, j) => (lod ? 0 : 0.008 * Math.sin(i * 2.7 + j * 1.9) + 0.006 * Math.sin(i * 5.1 + j));
    // the brow: a slab of fur from temple to temple
    const n = Q(lod, 15, 7), brow = []; for (let j = 0; j <= 3; j++) { const t = j / 3, row = []; for (let i = 0; i < n; i++) { const a = lerp(-1.02, 1.02, i / (n - 1)), y = lerp(B(a) - 0.004, B(a) + 0.118 * (1 - 0.25 * Math.pow(Math.abs(a), 2)), t), r = H.ring(a, Math.min(y, 0.54)) + 0.030 + 0.012 * Math.sin(PI * t) + fuzz(i, j); row.push([Math.sin(a) * r, y, Math.cos(a) * r]); } brow.push(row); }
    slab(P, brow, false, 0.030, (i, j, p) => [p[0], 0, p[2]], { top: "accent", bottom: "accent", edge: "accent" }, { innerEdge: true });
    // the flaps, and the curtain of it behind
    const m = Q(lod, 8, 5);
    for (const s of [-1, 1]) {
      const out = v === "one" && s > 0, F = []; for (let j = 0; j <= m; j++) { const t = j / m, row = []; for (let i = 0; i < 7; i++) { const u = i / 6, a = s * lerp(1.12 + 0.20 * t, 2.55 - 0.72 * t, u), y = lerp(B(a) + 0.030, 0.115 + 0.05 * Math.abs(u - 0.5), t), r = Math.min(0.315, H.ring(a, Math.max(0.10, y))) + 0.030 + 0.012 * Math.sin(PI * t) + (out ? 0.34 * t * t : 0) + fuzz(i, j); row.push([Math.sin(a) * r, out ? y + 0.16 * t * t : y, Math.cos(a) * r]); } F.push(row); }
      slab(P, F, false, 0.030, (i, j, p) => [p[0], 0, p[2]], { top: "accent", bottom: "under", edge: "accent" });
      if (!lod && !out) { const q = F[m][3]; tube(P("trim"), [q, [q[0] * 0.98, q[1] - 0.05, q[2] + 0.012], [q[0] * 0.94, q[1] - 0.115, q[2] + 0.02]], [[s, 0, 0], [s, 0, 0], [s, 0, 0]], 0.010, 0.010, false, 5); }
    }
    return { P, cover: { band: (a) => (Math.abs(wrapA(a)) > 1.1 && Math.abs(wrapA(a)) < 2.4 ? 0.10 : B(a)), room: () => HA_HAIR } };
  }
  /* A FLAT CAP: a soft pancake pulled forward onto its own short peak. */
  function buildFlatcap(lod, form) {
    const H = Head(form), P = parts(), seg = Q(lod, 48, 24);
    const B = band([[0, 0.478], [1.57, 0.440], [PI, 0.392]]);
    const G = crownGrid(H, { seg, rowsT: Q(lod, [0, 0.06, 0.14, 0.24, 0.36, 0.50, 0.66, 0.84, 1], [0, 0.2, 0.5, 1]), band: B, radial(a, t, d, R) { const e = ellipExit(d, 0.386, 0.300, 0.462, 0.000, 0.066), w = sm01(t / 0.20); return Math.max(R + O_SOFT + 0.004, lerp(R + O_SOFT + 0.004, e + (lod ? 0 : 0.004 * Math.sin(4 * a + 5 * t) * (1 - t)), w)); } });
    addGrid(P("main"), G, true, HINT_OUT); lipUnder(P("under"), H, G, 0.0012);
    const cols = Q(lod, 15, 7), inner = []; for (let i = 0; i < cols; i++) { const a = (i / (cols - 1) * 2 - 1) * 0.84, r = H.ring(a, B(a)) + O_SOFT; inner.push([Math.sin(a) * r, B(a) + 0.012, Math.cos(a) * r]); }
    brim(P, inner, (i) => { const f = (i / (cols - 1) * 2 - 1) * PI / 2 * 0.95; return [0.300 * Math.sin(f), 0, 0.19 + 0.225 * Math.cos(f)]; }, Q(lod, 4, 3), false, 0.014, { top: "main", bottom: "under", edge: "main" }, (i, vv, pi) => { const u = i / (cols - 1) * 2 - 1; return pi[1] - vv * 0.040 - 0.050 * u * u * vv; });
    return { P, cover: { band: B, room: () => HA_HAIR } };
  }

  function buildBeret(lod, form, v) {
    const H = Head(form), P = parts(), seg = Q(lod, 48, 22);
    const B = band([[0, 0.478], [1.57, 0.432], [PI, 0.398]]);
    // Soft wool beret body: fuller draped disc pulled gracefully down over the right ear (-x)
    const E = [HC[0] - 0.095, HC[1] + 0.265, HC[2] - 0.015], ER = [0.46, 0.115, 0.42], tilt = 0.34;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const exitE = (d) => {
      const ox = HC[0] - E[0], oy = HC[1] - E[1], oz = HC[2] - E[2];
      const rx = (x, y) => [x * ct + y * st, -x * st + y * ct];
      const [ox2, oy2] = rx(ox, oy), [dx2, dy2] = rx(d[0], d[1]);
      const A = (dx2 / ER[0]) ** 2 + (dy2 / ER[1]) ** 2 + (d[2] / ER[2]) ** 2;
      const Bq = 2 * (ox2 * dx2 / ER[0] ** 2 + oy2 * dy2 / ER[1] ** 2 + oz * d[2] / ER[2] ** 2);
      const C = (ox2 / ER[0]) ** 2 + (oy2 / ER[1]) ** 2 + (oz / ER[2]) ** 2 - 1;
      const D = Bq * Bq - 4 * A * C;
      if (D < 0) return 0;
      return (-Bq + Math.sqrt(D)) / (2 * A);
    };
    const G = crownGrid(H, {
      seg, rowsT: Q(lod, [0, 0.05, 0.14, 0.26, 0.4, 0.55, 0.7, 0.85, 1], [0, 0.2, 0.5, 1]), band: B,
      radial(a, t, d, R) {
        const band0 = R + O_SOFT + 0.004;
        const body = exitE(d) + (lod ? 0 : 0.0045 * Math.sin(5 * a + 4 * t) * sm01(t * 2.5) * (1 - t));
        const w = sm01(t / 0.18);
        return Math.max(band0, lerp(band0, body, w));
      },
    });
    addGrid(P("main"), G, true, HINT_OUT);
    lipUnder(P("trim"), H, G, 0.0012);
    // leather edging band round the head
    const pts = [], nr = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, pr = H.project(H.hitAE(a, H.bandE(a, B(a) + 0.009)), O_SOFT);
      pts.push(pr.p); nr.push(pr.n);
    }
    tube(P("trim"), pts, nr, 0.025, 0.007, true, 4);
    if (!lod && v !== "plain") {
      // cap flash & metallic badge over the left eye
      const a = 0.42, row = G[2], i = Math.round(a / TAU * seg);
      const p = row[i], n = V.norm(V.sub(p, HC));
      emblem(P("metal"), "crest", V.add(p, V.mul(n, 0.003)), n, 0.040, 0.009);
    }
    return { P, cover: { band: B, room: () => HA_HAIR } };
  }





  // a cook's hat: a tall band, and the pleated top blown up over it
  function buildToque(lod, form) {
    const H = Head(form), P = parts(), seg = Q(lod, 40, 20), B0 = band([[0, 0.468], [1.57, 0.410], [PI, 0.340]]), base = ringPts(H, seg, B0, 0.016), rows = [];
    const prof = Q(lod, [[0, 1], [0.13, 1.0], [0.135, 1.03], [0.20, 1.22], [0.28, 1.34], [0.35, 1.28], [0.40, 1.02], [0.42, 0.62], [0.415, 0.02]], [[0, 1], [0.13, 1.0], [0.22, 1.28], [0.34, 1.26], [0.41, 0.70], [0.415, 0.02]]);
    const yA = base.reduce((s, p) => s + p[1], 0) / base.length;
    for (const [h, k] of prof) rows.push(base.map((p, i) => { const a = i / seg * TAU, r = Math.hypot(p[0], p[2]) * k * (h > 0.14 && !lod ? 1 + 0.045 * Math.sin(a * 12) * Math.min(1, (h - 0.13) / 0.08) : 1), y = lerp(p[1], yA, Math.min(1, h / 0.2)) + h + (h > 0.2 && k > 0.1 ? 0.02 * Math.sin(a * 2 + 1) : 0); return [Math.sin(a) * r, y, Math.cos(a) * r - 0.02 * h]; }));
    addGrid(P("main"), rows.map((r) => r.map((p) => clearOut(H, p, O_SOFT + 0.004))), true, (i, j, p) => [p[0], j > 5 ? 1 : 0.1, p[2]]);
    lipUnder(P("under"), H, [base], 0.0012);
    return { P, cover: { band: B0, room: () => HA_HAIR } };
  }

  /* PLUMES: a band of stones across the brow and feathers standing up behind it,
     a fan of them (a showgirl's) or one at the temple (v "one", a flapper's). */
  function buildPlume(lod, form, v) {
    const H = Head(form), P = parts(), seg = Q(lod, 40, 20), B = band([[0, 0.492], [1.57, 0.452], [PI, 0.430]]), pts = [], nr = [], one = v === "one";
    for (let i = 0; i < seg; i++) { const a = i / seg * TAU, pr = H.project(H.hitAE(a, H.bandE(a, B(a))), HA + 0.007); pts.push(pr.p); nr.push(pr.n); }
    tube(P("main"), pts, nr, one ? 0.030 : 0.042, 0.016, true, 6);
    const jewel = H.project([one ? 0.22 : 0, B(0) + 0.012, 0.3], HA + 0.016); ellipsoidPart(P("main"), jewel.p, jewel.n, [0, 1, 0], one ? 0.026 : 0.034, one ? 0.034 : 0.046, 0.016, 8);
    const list = one ? [[0.30, 0.25, 0.34]] : [-1.12, -0.84, -0.56, -0.28, 0, 0.28, 0.56, 0.84, 1.12].map((g) => [g, 0.44 - 0.10 * Math.abs(g), 0]);
    list.forEach(([g, L, side], n) => {
      const root = side ? H.project([side, B(1) + 0.02, 0.16], HA + 0.014).p : [Math.sin(g) * 0.13, 0.555 - 0.05 * g * g, -0.045], G = [], K = Q(lod, 9, 5);
      for (let j = 0; j <= K; j++) {
        const t = j / K, w = (one ? 0.045 : 0.066) * Math.pow(Math.sin(PI * Math.min(1, 0.10 + 0.88 * t)), 0.65), bend = 0.16 * t * t * (one ? 1.3 : 1), cx = root[0] + Math.sin(g) * L * t, cy = root[1] + Math.cos(g) * L * t - (one ? 0 : 0.05 * t * t), cz = root[2] - bend, row = [];
        for (const u of [-1, -0.5, 0, 0.5, 1]) { const ed = 1 + (lod ? 0 : 0.16 * Math.sin(j * 5.1 + u * 7 + n)); row.push([cx + Math.cos(g) * w * u * ed, cy - Math.sin(g) * w * u * ed - 0.016 * Math.abs(u), cz + 0.020 * u * u - (n & 1 ? 0.012 : 0)]); }
        G.push(row);
      }
      slab(P, G, false, 0.004, () => [0, 0, 1], { top: "accent", bottom: "accent", edge: "accent" });
    });
    return { P, cover: { slice: [(a) => B(a) - 0.026, (a) => B(a) + 0.026], room: () => HA + 0.004 } };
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
    if (v === "mask") faceRag(P, S, lod);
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
    const G = [], D = Q(lod, o.down || 12, o.downFar || 6), U = Q(lod, 11, 6), at = (a, y) => { const r = Math.max(46, S.rho(a, Math.max(30, y))); return S.drape([Math.sin(a) * r, y, Math.cos(a) * r], o.gap + 0.4); };
    for (let j = 0; j <= D; j++) G.push(new Array(cols.length));
    // (from the hole down: o.hang(a, y, r, up) says how far out it is there, up the point over it as [r, y])
    cols.forEach((a, i) => { let up = null; for (let j = D; j >= 0; j--) { const y = lerp(o.low, bot(a), Math.pow(j / D, 0.85)), p = at(a, y); let r = Math.hypot(p[0], p[2]); if (o.hang) r = o.hang(a, y, r, up); if (o.fold) r += o.fold(a, y); up = [r, y]; G[j][i] = [Math.sin(a) * r, o.hang ? y : p[1], Math.cos(a) * r]; } });
    const edge = G[D].map((p, i) => Math.hypot(p[0], p[2]));
    for (let j = 0; j <= U; j++) G.push(cols.map((a, i) => { let p = C.at(a, j / U); if (!j) p = S.over(p, o.gap + 0.4); const r = Math.hypot(p[0], p[2]), k = open(a) > 0.02 ? 0 : (edge[i] - r) * bell(j / U / 0.35); return k > 0 ? [p[0] * (1 + k / r), p[1], p[2] * (1 + k / r)] : p; }));
    sheet(P("main"), S, G, OUTM, { fab: o.fab, wrap: true, pole: true, skip: (i, j) => j === D && Math.abs(wrapA((cols[i] + cols[i + 1]) / 2)) < sa, sh: o.sh });
    // the hole's own edge, a roll of the same
    const L = [], nr = [];
    for (let i = 0; i <= inN * 2; i++) L.push(G[D][i]); for (let i = inN * 2; i >= 0; i--) L.push(G[D + 1][i]);
    const ring = L.filter((p, i) => !i || V.len(V.sub(p, L[i - 1])) > 0.5); if (V.len(V.sub(ring[0], ring[ring.length - 1])) > 0.5) ring.push(ring[0].slice()); else ring[ring.length - 1] = ring[0].slice();
    for (const p of ring) nr.push(V.norm(V.sub(p, MIDP)));
    cord(P("main"), S, ring.map((p, i) => V.add(p, V.mul(nr[i], -(o.edge || 2.2)))), nr, o.edge || 2.2, 6, { fab: o.fab, sh: 0.94 }, true);
    return { G, cols, top, bot };
  }
  function buildBalaclava(lod, form) {
    const S = skullOf(form), P = parts();
    maskShell(P, S, lod, {
      slot: { mid: S.eye + 3, top: S.brow + 4, bot: S.eye - 18, a: 0.70, pow: 0.42 }, back: S.eye - 4, low: -56, gap: 1.6, rise: 4, fab: FAB.fine,
      fold: (a, y) => (lod ? 0 : 1.6 * Math.sin(y / 4.4 + 0.7 * Math.sin(a * 2)) * sm01((26 - y) / 26)),
      bump: (a, t, p) => (lod ? 0 : 0.8 * noise3(p[0] / 24, p[1] / 15, p[2] / 24) * (1 - t)),
      sh: (i, j, p) => 0.95 + 0.07 * noise3(p[0] / 28, p[1] / 20, p[2] / 28),
    });
    return { P, cover: { hide: true, hideBeard: true } };
  }
  /* A SCARF ROUND HEAD AND NECK, the face left free from the hairline to under the chin: smooth over the head, a pin's worth of
     folds under the jaw, and the cloth crossed on the breast */
  function buildHijab(lod, form) {
    const S = skullOf(form), P = parts();
    maskShell(P, S, lod, {
      slot: { mid: 76, top: S.brow + 41, bot: -10, a: 0.88, pow: 0.5 }, back: 90, low: -112, down: 20, downFar: 9, gap: 3.0, rise: 9, fab: FAB.cotton, edge: 1.6,
      /* (it comes off the ears and the back of the head nearly straight down, goes in under the chin, and lies out over the
         shoulders) */
      hang: (a, y, r, up) => { const c = Math.cos(a), f = Math.max(0, c), dy = up ? up[1] - y : 0, sh = 74 + 62 * Math.pow(sm01((14 - y) / 120), 0.8) - 14 * c * c * sm01((14 - y) / 120) + 16 * f * sm01((-20 - y) / 60); return Math.max(r, up ? up[0] - dy * lerp(0.13, 1.5, f * f) : 0, y < 14 ? sh : 0); },
      fold: (a, y) => (lod ? 0 : 2.6 * Math.sin((y + 34 * Math.abs(wrapA(a - 0.5))) / 6.4 + 2.2 * noise3(Math.sin(a) * 2, y / 26, Math.cos(a) * 2)) * sm01((40 - y) / 46) * sm01((y + 108) / 40) + 3.4 * Math.sin(a * 8 + y / 40) * sm01((-50 - y) / 40)),
      bump: (a, t, p) => (lod ? 0 : 1.0 * Math.sin((p[1] - Math.abs(p[0]) * 0.5 + p[2] * 0.4) / 7.5) * sm01(1 - Math.abs(t - 0.25) * 3)) + 4 * Math.max(0, -Math.cos(a)) * Math.sin(PI * t),
      sh: (i, j, p) => 0.95 + 0.06 * noise3(p[0] / 26, p[1] / 14, p[2] / 26),
    });
    // the long end of it, brought under the chin from one ear and thrown over the other shoulder
    const n = Q(lod, 26, 14), m = Q(lod, 8, 4), M = [];
    for (let j = 0; j <= m; j++) { const v = j / m, row = []; for (let i = 0; i <= n; i++) { const t = i / n, a = lerp(1.55, -2.5, t), c = Math.cos(a), f = Math.max(0, c), y0 = lerp(58, -6, sm01(t * 2.6)) - 26 * f - 16 * sm01((t - 0.62) / 0.38), w = lerp(26, 64, sm01(t * 2)), y = y0 - w * v, r = 71 + 60 * Math.pow(sm01((6 - y) / 120), 0.85) + 9 * f, g = (lod ? 0 : 3.4 * Math.sin(v * 17 + t * 4) * (1 - 0.4 * v)) + 5 * sm01(t * 4), q = Math.max(S.rho(a, Math.max(30, y)) + 6 + (y > 30 ? 14 * sm01((y - 30) / 30) * Math.abs(Math.sin(a)) : 0), r) + g; row.push([Math.sin(a) * q, y, c * q]); } M.push(row); }
    leaf(P, S, M, { th: 2, ends: true, round: 2, fab: FAB.cotton, roles: { top: "main", under: "inside", edge: "main" }, out: OUTM, panel: true, sh: (i, j) => (j ? 0.95 : 0.86) + 0.08 * Math.sin(j / m * 17 + i / n * 4), underSh: 1.4 });
    return { P, cover: { hide: true, hideBeard: true } };
  }
  // A HEADSCARF: a square folded to a point, tied behind under the hair, its corner down the back of the neck
  function buildKerchief(lod, form) {
    const S = skullOf(form), P = parts(), B = seat(S, 41, 3, -46), kn = B(PI) + 12;
    const C = crownOf(S, { B: B, over: true, gap: 2.2, rise: 9, z: -12, min: 3.2, n: 2.1, bump: (a, t, p) => {
      const w = Math.abs(wrapA(a - PI)), d = Math.atan2(p[1] - kn, w * 90); return (lod ? 0 : 1.7 * Math.sin(d * 12 + 1) * Math.exp(-w * 0.9) * sm01(1.1 - t) + 1.0 * noise3(p[0] / 24, p[1] / 17, p[2] / 24)) + 7 * Math.max(0, -Math.cos(a)) * Math.sin(PI * cl01(t * 1.2)); } });
    const cols = turns(Q(lod, 36, 20)), n = Q(lod, 11, 6), G = []; for (let j = 0; j <= n; j++) G.push(cols.map((a) => C.at(a, Math.pow(j / n, 1.1))));
    sheet(P("main"), S, G, OUTM, { fab: FAB.cotton, wrap: true, pole: true, sh: (i, j, p) => (j ? 1 : 0.94) * (0.97 + 0.07 * noise3(p[0] / 22, p[1] / 15, p[2] / 22)), sm: lod ? null : (i, j, p, q) => (j < 3 ? [q.m, q.l, 7, -40] : null) });
    hem(P("under"), S, G[0], 1.5, { fab: FAB.cotton }, 6);
    // (its corner and its ends hang under long hair, and are not seen there)
    const M = [], R = Q(lod, 7, 4), Cn = Q(lod, 8, 4);
    for (let j = 0; j <= R; j++) { const t = j / R, row = []; for (let i = 0; i <= Cn; i++) { const u = i / Cn * 2 - 1, a = PI + u * lerp(1.0, 0.06, Math.pow(t, 0.9)), y = lerp(B(PI) + 16 + 10 * u * u, -34, t), r = Math.max(52, S.rho(a, Math.max(34, y))); row.push(S.drape([Math.sin(a) * r, y, Math.cos(a) * r], 3.4 + 9 * t + (lod ? 0 : 2 * Math.cos(u * 7) * t))); } M.push(row); }
    leaf(P, S, M, { th: 1.3, ends: true, round: 1, fab: FAB.cotton, out: [0, 0, -1], roles: { top: "tail", under: "tail", edge: "tail" }, sh: 0.97, underSh: 0.7 });
    knotted(P, S, PI, kn - 12, { lod: lod, role: "tail", off: 8, fab: FAB.cotton, size: 0.9, long: 60 });
    return { P, cover: { band: (a) => B(a) * UY } };
  }
  /* HAIR IN ROWS, braided close to the scalp from the brow to the nape, the skin showing in the partings; its ends hang free */
  function buildCornrows(lod, form) {
    const S = skullOf(form), P = parts(), n = 10, L = Q(lod, 20, 9), wide = 68 * PI / 180;
    const on = (b, f) => { const cb = Math.cos(b), d = [Math.sin(b), cb * Math.sin(f), cb * Math.cos(f)], r = S.hit(d); return [d[0] * r, MID + d[1] * r, d[2] * r]; };
    for (let k = 0; k < n; k++) {
      const c = (k - (n - 1) / 2) / ((n - 1) / 2), b0 = c * wide * 0.93, hw = wide / (n - 1) * 0.95 * 0.86, w = Math.abs(c);
      const f0 = lerp(46, 60, w * w) * PI / 180 + (w > 0.8 ? 0.12 : 0), f1 = (lerp(212, 188, w) + 6 * lat(k, 2, 5)) * PI / 180, G = [], U = lod ? [-1, 0, 1] : [-1, -0.6, 0, 0.6, 1];
      const mid = (t, u) => { const f = lerp(f0, f1, t), nip = Math.pow(Math.sin(PI * Math.min(0.5, 0.06 + t * 3)), 0.6) * (1 - 0.35 * sm01((t - 0.8) / 0.2)), b = b0 * (1 - 0.30 * sm01((t - 0.6) / 0.4)), p = on(b + u * hw * nip, f), q = S.n(p), h = 0.3 + 5.4 * nip * Math.sqrt(Math.max(0, 1 - u * u)) * (lod ? 1 : 0.94 + 0.10 * Math.sin(t * 60)); return S.over([p[0] + q[0] * h, p[1] + q[1] * h, p[2] + q[2] * h], 0.4); };
      for (const u of U) { const row = []; for (let i = 0; i <= L; i++) row.push(mid(i / L, u)); G.push(row); }
      // (the plait's weave runs down the row: the picture is turned)
      const m = P("main"), turned = (b, rows, cols, wide) => { for (let i = 0; i < rows * cols; i++) { const x = m.uv[(b + i) * 2]; m.uv[(b + i) * 2] = Math.floor(i / cols) / (rows - 1) * wide; m.uv[(b + i) * 2 + 1] = x; } };
      turned(sheet(m, S, G, OUTM, { fab: FAB.braid, sh: (i, j) => (j === 0 || j === U.length - 1 ? 0.62 : 1) }), U.length, L + 1, 0.5);
      // what is left of it hangs free down the neck
      if (w < 0.95) {
        const e = mid(1, 0), a = Math.atan2(e[0], e[2]), len = 62 + 26 * lat(k, 7, 5), pts = [], nr = [], K = Q(lod, 7, 3), sd = Q(lod, 6, 4);
        for (let i = 0; i <= K; i++) { const t = i / K, y = e[1] + 7 - len * t, p = S.drape([Math.sin(a) * 60, y, Math.cos(a) * 60], 0.6 + 7 * Math.sin(PI * Math.min(1, t * 0.8)) + 3 * lat(k, 9, 2) * t); pts.push(p); nr.push(V.norm([Math.sin(a), 0, Math.cos(a)])); }
        turned(cord(m, S, pts, nr, (t) => 4.4 * Math.min(1, 0.55 + t * 3) * (1 - 0.42 * t), sd, { fab: FAB.braid, sh: (i) => 0.80 + 0.2 * Math.min(1, i / 2) }), sd + 1, K + 1, 1);
      }
    }
    return { P, cover: { hide: true } };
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
    const S = skullOf(form), P = parts(), agal = v === "agal", veil = v === "veil", R = lod ? [1, 0.86, 0.70, 0.52, 0.34, 0.17, 0.06, 0] : [1, 0.98, 0.93, 0.87, 0.80, 0.73, 0.66, 0.59, 0.52, 0.45, 0.38, 0.31, 0.24, 0.17, 0.10, 0.045, 0], C = Q(lod, 40, 20), wind = !agal, dy = S.brow + 22 - 171;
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
  // High-cut Ops-Core FAST / ACH / MICH rim: low enough on the brow and occiput
  // to read protective, swept cleanly over the ears
  const MICH_RIM = band([[0, 0.462], [0.7, 0.448], [1.05, 0.422], [1.35, 0.408], [1.62, 0.414], [1.9, 0.378], [2.15, 0.295], [2.5, 0.232], [PI, 0.214]]);
  function chinstrap(P, H, rim, lod, o) {
    // 4-point harness: flat-profile webbing from front/rear anchors down past
    // the ear to a polymer slider buckle at the jaw angle, then under the jaw
    // to a contoured padded chin cup
    const Hs = Head(H.form, { neck: true, ears: true });
    const J = (s) => Hs.project([s * 0.3, 0.125, 0.02], 0.008);
    const cup = Hs.project([0, 0.008, 0.225], 0.006);
    for (const s of [-1, 1]) {
      const legs = [];
      const aF = s * (o && o.frontA || 1.3), aR = s * 2.25;
      legs.push([Hs.project(H.hitAE(aF, H.bandE(aF, rim(aF) + 0.012)), 0.006), Hs.project([s * 0.33, 0.27, 0.08], 0.006), J(s)]);
      if (!o || !o.single) legs.push([Hs.project(H.hitAE(aR, H.bandE(aR, rim(aR) + 0.012)), 0.006), Hs.project([s * 0.27, 0.17, -0.1], 0.006), J(s)]);
      legs.push([J(s), Hs.project([s * 0.21, 0.055, 0.12], 0.008), Hs.project([s * 0.1, 0.004, 0.2], 0.008), cup]);
      for (const L of legs) {
        const pts = [], nr = [];
        const steps = lod ? 4 : 8;
        for (let k = 0; k <= steps; k++) {
          const f = k / steps * (L.length - 1), i = Math.min(L.length - 2, Math.floor(f)), t = f - i;
          const aim = V.lerp(L[i].p, L[i + 1].p, t);
          const pr = Hs.project(aim, 0.005);
          pts.push(pr.p); nr.push(pr.n);
        }
        tube(P("strap"), pts, nr, 0.022, 0.0045, false, 4);
      }
      if (!lod) {
        const j = J(s);
        boxPart(P("hard"), j.p, j.n, [0, 1, 0], 0.034, 0.030, 0.011);
      }
    }
    if (!lod) ellipsoidPart(P("strap"), V.add(cup.p, V.mul(cup.n, 0.008)), cup.n, [1, 0, 0], 0.050, 0.027, 0.011, 8);
  }
  function* buildBallistic(lod, form, v) {
    // Ops-Core FAST / ACH / SWAT high-cut ballistic helmet: TRUE rounded ovoid
    // Kevlar dome (eliminates the flat box top), thick beveled rubber edging,
    // sculpted ARC side rails, 3-hole Wilcox NVG shroud, velcro loop panels,
    // rear counterweight pouch, 4-point harness
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 48, 24);
    H.form = form;
    const shellR = (a, t, d, R) => domeCrown(d, R, t, 0.056, 0.048, 0.408, 0.412, 0.425, 0.024, -0.014, 0.24);
    const shellPt = (a, t, extra) => {
      const e0 = H.bandE(a, MICH_RIM(a)), e = e0 + (PI / 2 - 0.002 - e0) * t;
      const d = H.dirAE(a, e), R = H.hitDir(d), r = shellR(a, t, d, R) + (extra || 0);
      return { p: [HC[0] + d[0] * r, HC[1] + d[1] * r, HC[2] + d[2] * r], n: d };
    };
    const rowsT = Q(lod, [0, 0.035, 0.07, 0.16, 0.28, 0.42, 0.56, 0.7, 0.84, 1], [0, 0.07, 0.35, 0.7, 1]);
    const G = yield* crownSteps(H, { seg, rowsT, band: MICH_RIM, radial: shellR });
    // thick rubber rim edging (first two rows slightly proud)
    const edge = G.slice(0, 3).map((r, j) => r.map((p) => j === 1 ? V.add(p, V.mul(V.norm(V.sub(p, HC)), 0.0045)) : p));
    addGrid(P("trim"), edge, true, HINT_OUT);
    // (far off the edging is not drawn, headwear FINE: the shell goes down to the rim itself. It began at the third row, which
    // far off is a third of the way up: every American past ten metres was a bald man with a strip of helmet on his crown)
    addGrid(P("main"), G.slice(lod ? 0 : 2), true, HINT_OUT);
    yield;
    lipUnder(P("trim"), H, G, 0.0045);
    yield;
    if (!lod) {
      // Sculpted ARC side rails: contoured main rail body + raised upper/lower picatinny flange
      for (const s of [-1, 1]) {
        yield;
        const pts = [], nr = [], ptsHi = [], ptsLo = [];
        for (let k = 0; k <= 10; k++) {
          const a = s * lerp(0.88, 2.28, k / 10);
          const q = shellPt(a, 0.14, 0.004);
          pts.push(q.p); nr.push(q.n);
          const qH = shellPt(a, 0.19, 0.007);
          const qL = shellPt(a, 0.095, 0.007);
          ptsHi.push(qH.p); ptsLo.push(qL.p);
        }
        tube(P("hard"), pts, nr, 0.042, 0.015, false, 6);
        tube(P("hard"), ptsHi, nr, 0.012, 0.010, false, 4);
        tube(P("hard"), ptsLo, nr, 0.012, 0.010, false, 4);
        // Side velcro loop panel above the rail
        const vp = shellPt(s * 1.62, 0.44, 0.001);
        boxPart(P("under"), vp.p, vp.n, [0, 1, 0], 0.12, 0.068, 0.006);
      }
      // 3-hole Wilcox-style NVG shroud: tapered conforming front plate + dovetail socket housing
      const plate = [];
      for (let j = 0; j < 4; j++) {
        const fj = j / 3, row = [];
        const halfA = lerp(0.24, 0.15, fj);
        for (let i = 0; i < 5; i++) {
          const a = (i / 4 * 2 - 1) * halfA;
          row.push(shellPt(a, lerp(0.04, 0.24, fj), 0.006).p);
        }
        plate.push(row);
      }
      slab(P, plate, false, 0.009, (i, j, p) => V.sub(p, HC), { top: "hard", bottom: "hard", edge: "hard" });
      const mp = shellPt(0, 0.12, 0.012);
      boxPart(P("hard"), mp.p, mp.n, [0, 1, 0], 0.082, 0.058, 0.026);
      boxPart(P("trim"), V.add(mp.p, V.mul(mp.n, 0.015)), mp.n, [0, 1, 0], 0.050, 0.036, 0.016);
      // Top IR strobe / velcro loop patch
      const topV = shellPt(0, 0.68, 0.001);
      boxPart(P("under"), topV.p, topV.n, [0, 0, -1], 0.13, 0.085, 0.006);
      // Rear counterweight / battery pack pouch (SWAT & tactical)
      if (v === "swat") {
        const bp = shellPt(PI, 0.22, 0.002);
        boxPart(P("hard"), bp.p, bp.n, [0, 1, 0], 0.16, 0.105, 0.042);
        boxPart(P("trim"), V.add(bp.p, V.mul(bp.n, 0.024)), bp.n, [0, 1, 0], 0.165, 0.028, 0.010);
      } else {
        const bp = shellPt(PI, 0.26, 0.001);
        boxPart(P("under"), bp.p, bp.n, [0, 1, 0], 0.15, 0.068, 0.006);
      }
    }
    yield;
    chinstrap(P, H, MICH_RIM, lod);
    return { P, cover: { band: MICH_RIM, room: () => HA + 0.035 } };
  }
  /* THE 6B47 "RATNIK": the Russian army's aramid helmet. Fuller cut than a
     MICH, smooth rounded dome under a cloth cover drawn in by an elastic band
     round the brim, front NVG bracket, rear counterweight pouch. */
  const RATNIK_RIM = band([[0, 0.464], [0.6, 0.456], [1.0, 0.428], [1.3, 0.362], [1.57, 0.328], [1.85, 0.320], [2.2, 0.262], [2.6, 0.226], [PI, 0.214]]);
  function* build6b47(lod, form) {
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 48, 24);
    H.form = form;
    // Smooth rounded ovoid dome — no flat cube top, no lumpy ear pinch
    const shellR = (a, t, d, R) => {
      const flare = 0.008 * (1 - sm01(t * 4.5)) * (1 - Math.pow(Math.max(0, Math.cos(a)), 2));
      return domeCrown(d, R, t, 0.056, 0.048, 0.408, 0.414, 0.425, 0.024, -0.014, 0.24) + flare;
    };
    const shellPt = (a, t, extra) => {
      const e0 = H.bandE(a, RATNIK_RIM(a)), e = e0 + (PI / 2 - 0.002 - e0) * t;
      const d = H.dirAE(a, e), R = H.hitDir(d), r = shellR(a, t, d, R) + (extra || 0);
      return { p: [HC[0] + d[0] * r, HC[1] + d[1] * r, HC[2] + d[2] * r], n: d };
    };
    const G = yield* crownSteps(H, { seg, rowsT: Q(lod, [0, 0.04, 0.09, 0.18, 0.3, 0.44, 0.58, 0.72, 0.86, 1], [0, 0.09, 0.4, 0.75, 1]), band: RATNIK_RIM, radial: shellR });
    addGrid(P("main"), G, true, HINT_OUT);
    yield;
    lipUnder(P("under"), H, G, 0.0045);
    // the cover's elastic band round the brim
    const bandRows = [G[1], G[2]].map((r) => r.map((p) => V.add(p, V.mul(V.norm(V.sub(p, HC)), 0.0045))));
    addGrid(P("accent"), bandRows, true, HINT_OUT);
    if (!lod) {
      // NVG bracket on the front
      const plate = [];
      for (let j = 0; j < 3; j++) {
        const row = [];
        for (let i = 0; i < 5; i++) {
          const a = (i / 4 * 2 - 1) * 0.20;
          row.push(shellPt(a, lerp(0.05, 0.22, j / 2), 0.006).p);
        }
        plate.push(row);
      }
      slab(P, plate, false, 0.008, (i, j, p) => V.sub(p, HC), { top: "hard", bottom: "hard", edge: "hard" });
      const mp = shellPt(0, 0.12, 0.011);
      boxPart(P("hard"), mp.p, mp.n, [0, 1, 0], 0.064, 0.044, 0.028);
      // counterweight pouch on the back of the cover
      const bp = shellPt(PI, 0.24, 0.004);
      boxPart(P("main"), bp.p, bp.n, [0, 1, 0], 0.14, 0.092, 0.038);
      boxPart(P("accent"), V.add(bp.p, V.mul(bp.n, 0.020)), bp.n, [0, 1, 0], 0.144, 0.024, 0.008);
    }
    yield;
    chinstrap(P, H, RATNIK_RIM, lod, { frontA: 1.4 });
    return { P, cover: { band: RATNIK_RIM, room: () => HA + 0.03 } };
  }
  function* buildPasgt(lod, form) {
    // Full-cut "K-pot": true rounded dome, low swept ear skirt, distinct forward brow bill
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 48, 24);
    H.form = form;
    const RIM = band([[0, 0.468], [0.55, 0.465], [0.95, 0.432], [1.57, 0.264], [2.3, 0.214], [PI, 0.196]]);
    const G = yield* crownSteps(H, {
      seg, rowsT: Q(lod, [0, 0.05, 0.12, 0.24, 0.38, 0.52, 0.66, 0.8, 1], [0, 0.12, 0.45, 1]), band: RIM,
      radial(a, t, d, R) {
        const brow = Math.pow(Math.max(0, Math.cos(a)), 2.6);
        const flare = (0.028 - 0.014 * brow) * (1 - sm01(t * 3.8)) + 0.022 * brow * (1 - sm01(t * 4.5));
        return domeCrown(d, R, t, 0.060, 0.050, 0.412, 0.416, 0.428, 0.024, -0.014, 0.24) + flare;
      },
    });
    addGrid(P("main"), G, true, HINT_OUT);
    yield;
    lipUnder(P("under"), H, G, 0.0045);
    // Elastic cat-eye helmet band round the shell
    if (!lod) {
      const bandRows = [G[2], G[3]].map((r) => r.map((p) => V.add(p, V.mul(V.norm(V.sub(p, HC)), 0.004))));
      addGrid(P("trim"), bandRows, true, HINT_OUT);
    }
    yield;
    chinstrap(P, H, RIM, lod, { single: true, frontA: 1.45 });
    return { P, cover: { band: RIM, room: () => HA + 0.02 } };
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
  function buildRiot(lod, form) {
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 48, 24);
    const RIM = band([[0, 0.468], [1.0, 0.432], [1.5, 0.295], [2.1, 0.210], [PI, 0.192]]);
    // True rounded spherical police riot dome (no flat box roof)
    const shellR = (a, t, d, R) => domeCrown(d, R, t, 0.060, 0.052, 0.412, 0.422, 0.426, 0.025, -0.012, 0.22);
    const G = crownGrid(H, { seg, rowsT: Q(lod, [0, 0.05, 0.14, 0.26, 0.4, 0.55, 0.7, 0.85, 1], [0, 0.14, 0.5, 1]), band: RIM, radial: shellR });
    addGrid(P("main"), G, true, HINT_OUT);
    lipUnder(P("trim"), H, G, 0.0045);
    // the face shield: curved polycarbonate visor from brow seal down past the chin
    const cols = Q(lod, 19, 9), rows = Q(lod, 7, 4), M = [];
    const vr = (a, y) => { const rx = 0.428, rz = 0.462 + 0.028 * cl01((0.45 - y) / 0.45), c = Math.cos(a), s = Math.sin(a); return 1 / Math.sqrt((s * s) / (rx * rx) + (c * c) / (rz * rz)); };
    for (let j = 0; j < rows; j++) {
      const vj = j / (rows - 1), row = [];
      for (let i = 0; i < cols; i++) {
        const u = i / (cols - 1) * 2 - 1, a = u * 1.38;
        // Curved bottom chin sweep (slightly higher at sides, protective over chin)
        const yBot = lerp(-0.04, 0.03, u * u);
        const y = lerp(0.515, yBot, vj), r = vr(a, y);
        row.push([Math.sin(a) * r, y, Math.cos(a) * r - 0.008]);
      }
      M.push(row);
    }
    slab(P, M, false, 0.007, (i, j, p) => [p[0], 0, p[2]], { top: "clear", bottom: "clear", edge: "hard" });
    // Sculpted aluminum/rubber brow seal & visor clamp bar across the top of the shield
    const seal = [M[0].map((p) => V.add(p, [0, 0.014, 0])), M[0].map((p) => {
      const a = Math.atan2(p[0], p[2]), e0 = H.bandE(a, RIM(a)), d = H.dirAE(a, e0 + 0.12);
      const r = shellR(a, 0.08, d, H.hitDir(d));
      return [HC[0] + d[0] * r, 0.525, HC[2] + d[2] * r];
    })];
    addGrid(P("hard"), seal, false, () => [0, 1, 0]);
    if (!lod) {
      // Visor top stiffening bar + side pivot arms & locking knobs
      const bPts = [], bNr = [];
      for (let i = 0; i < cols; i++) { bPts.push(M[0][i]); bNr.push(V.norm([M[0][i][0], 0.2, M[0][i][2]])); }
      tube(P("hard"), bPts, bNr, 0.022, 0.012, false, 4);
    }
    for (const s of [-1, 1]) {
      const a = s * 1.38, p = [Math.sin(a) * vr(a, 0.44), 0.44, Math.cos(a) * vr(a, 0.44) - 0.008];
      addGeo(P("hard"), new THREE.CylinderGeometry(0.040, 0.040, 0.024, 12), frameAt(p, [Math.sin(a), 0, Math.cos(a)], [0, 1, 0], 1, 1, 1).multiply(new THREE.Matrix4().makeRotationX(PI / 2)));
    }
    // Padded segmented ballistic neck curtain
    const Hn = Head(form, { neck: true }), NC = [];
    for (let j = 0; j < 4; j++) {
      const vv = j / 3, row = [];
      for (let i = 0; i < 13; i++) {
        const a = PI + (i / 12 * 2 - 1) * 1.15, top = G[0][Math.round(a / TAU * seg) % seg];
        const y = lerp(top[1] + 0.01, 0.02, vv), r = Math.max(Math.hypot(top[0], top[2]) - 0.008 + 0.032 * vv, Hn.ring(a, y) + 0.032);
        row.push([Math.sin(a) * r, y, Math.cos(a) * r]);
      }
      NC.push(row);
    }
    slab(P, NC, false, 0.010, (i, j, p) => [p[0], 0, p[2]], { top: "trim", bottom: "trim", edge: "trim" });
    return { P, cover: { band: RIM, room: () => HA + 0.02 } };
  }
  /* A JOCKEY'S: a skull cap under its silk (the owner's colours, a button on top, a short peak),
     the strap under his chin, and the goggles over his eyes on their elastic. */
  function buildJockey(lod, form) {
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 48, 24), B = band([[0, 0.462], [0.9, 0.440], [1.57, 0.392], [2.4, 0.330], [PI, 0.310]]);
    const R = (a, t, d, S) => domeCrown(d, S, t, 0.040, 0.036, 0.398, 0.412, 0.416, 0.020, -0.008, 0.24) + 0.0035 * Math.pow(Math.abs(Math.cos(a * 3)), 8) * sm01(t * 3) * sm01((1 - t) * 4);
    const G = crownGrid(H, { seg, rowsT: Q(lod, [0, 0.05, 0.14, 0.28, 0.44, 0.6, 0.75, 0.88, 1], [0, 0.2, 0.55, 1]), band: B, radial: R });
    addGrid(P("main"), G, true, HINT_OUT); lipUnder(P("trim"), H, G, 0.005);
    const inner = G[0].map((p) => V.add(p, [0, 0.004, 0]));
    brim(P, inner, function (i) { const a = i / seg * TAU, c = Math.cos(a), sn = Math.sin(a), p = inner[i], r = Math.hypot(p[0], p[2]), k = 0.004 + 0.105 * Math.pow(Math.max(0, c), 1.4) * sm01((c - 0.30) / 0.35); return [sn * (r + k * 0.85), 0, c * (r + k)]; }, Q(lod, 4, 3), true, 0.011, { top: "accent", bottom: "trim", edge: "accent" }, function (i, vv, pi) { const c = Math.max(0, Math.cos(i / seg * TAU)); return pi[1] - vv * 0.040 * c + 0.010 * vv * vv * c; });
    const top = G[G.length - 1][0]; addGeo(P("accent"), new THREE.SphereGeometry(0.030, 12, 8), new THREE.Matrix4().makeScale(1, 0.55, 1).setPosition(top[0] * 0, top[1] + 0.004, HC[2]));
    // the goggles: a smoked lens in a soft frame, close on his brow and cheeks
    const cols = Q(lod, 23, 11); const vr = (a, y) => { const rx = 0.340, rz = 0.408 + 0.012 * Math.cos((y - 0.30) * 12), c = Math.cos(a), s = Math.sin(a); return 1 / Math.sqrt((s * s) / (rx * rx) + (c * c) / (rz * rz)); };
    const spot = (u, v, off) => { const a = u * 0.90, hb = 0.064 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 4)), 0.5), nose = 0.026 * Math.exp(-u * u * 60), y = 0.318 + (v > 0 ? v * hb : v * (hb - nose)), r = vr(a, y) + off; return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    const M = []; for (let j = 0; j < 5; j++) { const row = []; for (let i = 0; i < cols; i++) row.push(spot(i / (cols - 1) * 2 - 1, 1 - j / 2, 0.012)); M.push(row); }
    slab(P, M, false, 0.004, (i, j, p) => [p[0], 0, p[2]], { top: "smoke", bottom: "smoke", edge: "hard" });
    const rp = [], rn = [], rm = Q(lod, 44, 20); for (let i = 0; i < rm; i++) { const k = i / rm * TAU, c = Math.cos(k), s = Math.sin(k), u = Math.sign(c) * Math.pow(Math.abs(c), 0.5), q = spot(u, 0, 0.006), t = spot(u, s >= 0 ? 1 : -1, 0.006); q[1] = Math.abs(u) > 0.985 ? q[1] + s * 0.03 : t[1]; q[0] = t[0]; q[2] = t[2]; rp.push(q); rn.push(V.norm([q[0], 0, q[2]])); }
    tube(P("hard"), rp, rn, 0.016, 0.022, true, 6);
    const sp = [], sn = [], cp = [], cn = []; for (let i = 0; i <= Q(lod, 26, 12); i++) { const a = 0.90 + i / Q(lod, 26, 12) * (TAU - 1.80), y = 0.318 + 0.075 * Math.sin(Math.PI * i / Q(lod, 26, 12)), rr = Math.max(H.ring(a, y) + 0.030, y > B(a) - 0.01 ? H.ring(a, y) + 0.050 : 0); sp.push([Math.sin(a) * rr, y, Math.cos(a) * rr]); sn.push([Math.sin(a), 0, Math.cos(a)]); }
    tube(P("strap"), sp, sn, 0.034, 0.006, false, 4);
    for (let i = 0; i <= 16; i++) { const u = i / 16 * 2 - 1, y = lerp(-0.020, 0.360, Math.pow(Math.abs(u), 1.6)), a = u * 1.50, x = Math.sin(u * 1.5) * 0.315, z = 0.10 + 0.15 * (1 - u * u); cp.push([x, y, z]); cn.push(V.norm([x, -0.5 * (1 - Math.abs(u)), z * 0.4])); }
    tube(P("strap"), cp, cn, 0.024, 0.006, false, 4);
    return { P, cover: { band: B, room: () => HA + 0.02 } };
  }
  function buildFullface(lod, form, kind) {
    // moto / race: aerodynamic sculpted shell with projecting chin bar, wide
    // curved wraparound open eyeport + thick rubber gasket, curved tinted visor,
    // chin intake & crown vents, lower padded neck roll, rear aero spoiler
    const P = parts(), seg = Q(lod, 48, 24), race = kind === "race";
    const Cm = [0, 0.295, 0.012], R3 = race ? [0.405, 0.410, 0.442] : [0.412, 0.415, 0.448], pw = 2.25;
    const rS = (d) => {
      let r = Math.pow(Math.pow(Math.abs(d[0] / R3[0]), pw) + Math.pow(Math.abs(d[1] / R3[1]), pw) + Math.pow(Math.abs(d[2] / R3[2]), pw), -1 / pw);
      // Aerodynamic chin bar projecting smoothly forward at jaw height + sleek rear aero tail
      const chinF = Math.pow(Math.max(0, d[2]), 2.6) * Math.exp(-Math.pow((d[1] + 0.42) / 0.34, 2));
      const rearF = Math.pow(Math.max(0, -d[2]), 2.2) * Math.exp(-Math.pow((d[1] - 0.12) / 0.42, 2));
      r += 0.062 * chinF + (race ? 0.048 : 0.022) * rearF;
      return r;
    };
    const dirAE = (a, e) => { const ce = Math.cos(e); return [Math.sin(a) * ce, Math.sin(e), Math.cos(a) * ce]; };
    const at = (a, e, extra) => { const d = dirAE(a, e), r = rS(d) + (extra || 0); return [Cm[0] + d[0] * r, Cm[1] + d[1] * r, Cm[2] + d[2] * r]; };
    const RIM = band([[0, -0.050], [1.2, -0.012], [1.8, 0.028], [PI, 0.072]]);
    const eAt = (a, y) => { let lo = -1.5, hi = 1.4; for (let k = 0; k < 26; k++) { const m = (lo + hi) / 2; if (at(a, m)[1] < y) lo = m; else hi = m; } return (lo + hi) / 2; };
    // Wide wraparound curved eyeport (slight brow arch, clean open view of eyes/brows)
    const aw = race ? 1.24 : 1.18;
    const y0At = (a) => (race ? 0.258 : 0.264) + 0.026 * Math.pow(Math.abs(a) / aw, 2);
    const y1At = (a) => (race ? 0.482 : 0.474) - 0.014 * Math.pow(Math.abs(a) / aw, 2);
    const np = Q(lod, 18, 8), vr = Q(lod, 5, 3), nLo = Q(lod, 5, 2), nHi = Q(lod, 7, 3);
    const A = [];
    for (let i = 0; i < seg; i++) A.push(i <= np ? -aw + i * 2 * aw / np : aw + (i - np) * (TAU - 2 * aw) / (seg - np));
    const eRim = A.map((a) => eAt(a, RIM(a)));
    const eLo = A.map((a) => eAt(a, Math.abs(a) <= aw ? y0At(a) : y0At(aw)));
    const eHi = A.map((a) => eAt(a, Math.abs(a) <= aw ? y1At(a) : y1At(aw)));
    const G = [];
    for (let j = 0; j <= nLo; j++) G.push(A.map((a, i) => at(a, lerp(eRim[i], eLo[i], j / nLo))));
    for (let j = 1; j < vr; j++) G.push(A.map((a, i) => at(a, lerp(eLo[i], eHi[i], j / (vr - 1)))));
    for (let j = 1; j <= nHi; j++) G.push(A.map((a, i) => at(a, lerp(eHi[i], PI / 2 - 0.002, Math.pow(j / nHi, 0.85)))));
    const jP0 = nLo, jP1 = nLo + vr - 1;
    addGrid(P("main"), G, true, outFrom(Cm), (i, j) => i < np && j >= jP0 && j < jP1);
    // Thick black rubber eyeport gasket turned into the shell
    const edge = [];
    for (let i = 0; i <= np; i++) edge.push(G[jP0][i]);
    for (let j = jP0 + 1; j <= jP1; j++) edge.push(G[j][np]);
    for (let i = np - 1; i >= 0; i--) edge.push(G[jP1][i]);
    for (let j = jP1 - 1; j > jP0; j--) edge.push(G[j][0]);
    const pc = at(0, eAt(0, 0.37), -0.08);
    const gIn = edge.map((p) => V.add(p, V.mul(V.norm(V.sub(Cm, p)), 0.030)));
    addGrid(P("trim"), [edge, gIn], true, (i, j, p) => V.sub(pc, p));
    // Lower rubber rim trim + padded neck roll
    const Hc = Head(form, { neck: true, ears: true });
    const inner = G[0].map((p, i) => {
      const a = A[i], y = p[1] + 0.012;
      const r = Math.max(Math.hypot(Math.sin(a) * 0.24, Math.cos(a) * 0.26 + 0.03), Hc.ring(a, y) + 0.012);
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    });
    addGrid(P("trim"), [G[0], inner], true, () => [0, -1, 0]);
    // Curved wraparound tinted polycarbonate visor seated just proud of the port
    const cols = np + 1, M = [];
    for (let j = 0; j < vr; j++) {
      const f = j / (vr - 1), row = [];
      for (let i = 0; i < cols; i++) {
        const u = i / (cols - 1) * 2 - 1, a = u * (aw + 0.06);
        const y = lerp(y0At(Math.min(aw, Math.abs(a))) - 0.014, y1At(Math.min(aw, Math.abs(a))) + 0.014, f);
        row.push(at(a, eAt(a, y), 0.008));
      }
      M.push(row);
    }
    slab(P, M, false, 0.006, (i, j, p) => V.sub(p, Cm), { top: race ? "accent2" : "smoke", bottom: race ? "accent2" : "smoke", edge: "hard" });
    if (!lod) {
      // Flush side visor pivot pods, angled chin intake vent, twin crown intake scoops
      for (const s of [-1, 1]) {
        const a = s * (aw + 0.14), p = at(a, eAt(a, 0.39), 0.005), n = V.norm(V.sub(p, Cm));
        addGeo(P("hard"), new THREE.CylinderGeometry(0.044, 0.048, 0.014, 14), frameAt(p, n, [0, 1, 0], 1, 1, 1).multiply(new THREE.Matrix4().makeRotationX(PI / 2)));
      }
      const cv = at(0, eAt(0, 0.11), 0.003);
      boxPart(P("hard"), cv, V.norm(V.sub(cv, Cm)), [0, 1, 0], 0.14, 0.058, 0.014);
      for (const s of [-1, 1]) {
        const a = s * 0.24, p = at(a, eAt(a, 0.59), 0.003);
        boxPart(P("hard"), p, V.norm(V.sub(p, Cm)), [0, 0, 1], 0.042, 0.095, 0.015);
      }
      // Clean twin racing stripes over the crown
      const stripe = (x0, x1) => {
        const S = [];
        for (let k = 0; k <= 14; k++) {
          const th = lerp(0.58, PI + 0.85, k / 14), row = [];
          for (const x of [x0, x1]) {
            const d = V.norm([x, Math.sin(th), Math.cos(th)]), r = rS(d) + 0.0035;
            row.push([Cm[0] + d[0] * r, Cm[1] + d[1] * r, Cm[2] + d[2] * r]);
          }
          S.push(row);
        }
        addGrid(P("accent"), S, false, outFrom(Cm));
      };
      if (race) { stripe(-0.20, -0.10); stripe(0.10, 0.20); } else { stripe(-0.085, -0.040); stripe(0.040, 0.085); }
      // Aerodynamic rear spoiler on race (and subtle lip on moto)
      const sp = at(PI, eAt(PI, 0.44), 0.002), sn = V.norm(V.sub(sp, Cm));
      boxPart(P(race ? "accent" : "hard"), sp, sn, [0, 1, 0], race ? 0.24 : 0.16, 0.028, race ? 0.072 : 0.032);
    }
    return { P, cover: { band: RIM, room: () => HA_HAIR + 0.004 } };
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
    straw: (l, f, v) => buildBrimmed(l, f, "cowboy", v),
    hardhat: (l, f, v) => buildHardhat(l, f, v),
    beanie: (l, f, v) => buildBeanie(l, f, v),
    trapper: (l, f, v) => buildTrapper(l, f, v),
    flatcap: (l, f) => buildFlatcap(l, f),
    kerchief: (l, f) => buildKerchief(l, f),
    cornrows: (l, f) => buildCornrows(l, f),
    beret: (l, f, v) => buildBeret(l, f, v),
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
  (CBZ.heldShelves = CBZ.heldShelves || []).push(CACHE);        // (core/heldpack.js: what waits here unread is packed)
  // the kinds whose chinstrap runs under the jaw: built per beard, so the cup sits on it
  const STRAPPED = { ballistic: 1, pasgt: 1, b6b47: 1 };
  function geometry(kind, form, variant, lod, beardGeo) { const it = geometrySteps(kind, form, variant, lod, beardGeo); let r; do r = it.next(); while (!r.done); return r.value; }
  // (the same with pauses, for whoever makes them beforehand: the head's map, the hat, its fitting)
  function keyOf(k, form, variant, lod, beardGeo) { return k + "|" + (form === "f" || form === "c" || form === "t" ? form : "m") + "|" + (variant || "") + "|" + (lod ? 1 : 0) + (STRAPPED[k] && beardGeo && beardGeo.attributes ? "|" + beardGeo.uuid : ""); }
  function* geometrySteps(kind, form, variant, lod, beardGeo) {
    const k = canon(kind);
    if (!k) return null;
    const f = form === "f" || form === "c" || form === "t" ? form : "m";
    const bg = STRAPPED[k] && beardGeo && beardGeo.attributes ? beardGeo : null;
    const key = keyOf(k, form, variant, lod, beardGeo);
    let c = CACHE[key];
    if (c) return c;
    /* UNDER A BEARD ONLY THE STRAP LIES ELSEWHERE. The shell, its rails and its rim came out the same to
       the last bit, cut again for every cut of beard: he has the bare chin's helmet, and a strap of his own. */
    if (bg) {
      const bare = yield* geometrySteps(k, form, variant, lod); if (!bare) return null;
      if (!bare.strap) return (CACHE[key] = bare);
      yield* bodyMapSteps(f, bg);
      yield;
      const Q1 = parts(), st = Q1("strap"); for (const q in bare.strap) st[q] = bare.strap[q].slice();
      clearHead(Q1, f, CLEAR_M, bg);
      yield;
      yield* exactSteps(Q1, f, CLEAR_M * 0.5, bg);
      if (CACHE[key]) return CACHE[key];
      const geos = {}; for (const role of ROLE_ORDER) if (role === "strap") geos.strap = toGeometry(st); else if (bare.geos[role]) geos[role] = bare.geos[role];
      return (CACHE[key] = { kind: k, geos: geos, cover: bare.cover, base: bare });
    }
    coarseOf(yield* bodyMapSteps(f, bg));
    yield;
    let out = BUILDERS[k](lod ? 1 : 0, f, variant || "");
    if (typeof out.next === "function") out = yield* out;          // (the big ones pause inside)
    yield;
    const cut = STRAPPED[k] && out.P.map.strap, strap = cut && cut.p.length ? Object.fromEntries(Object.entries(cut).map((e) => [e[0], e[1].slice()])) : null;      // (as it was cut, for whoever has a beard)
    // off the REAL head: skull, ears, nose, neck, brows (raised too), lips
    clearHead(out.P, f, CLEAR_M, bg);
    yield;
    yield* exactSteps(out.P, f, CLEAR_M * 0.5, bg);
    if (CACHE[key]) return CACHE[key];                 // (somebody could not wait for it)
    const geos = {};
    // a stable role order so a hat's meshes always come out the same way round
    const P = out.P;
    for (const role of ROLE_ORDER) {
      const part = P(role);
      if (part.p.length) geos[role] = toGeometry(part);
    }
    c = CACHE[key] = { kind: k, geos: geos, cover: out.cover, strap: strap };
    // the hair under it is pulled in under THIS geometry (lazily: a prop hat never needs it)
    // (tails: whether hanging tails show, i.e. over short hair; see fitHair)
    out.cover.shell = function (tails) {
      tails = !!(tails && geos.tail);
      return tails ? (c.shellT || (c.shellT = shellMap(geos, true))) : (c.shell || (c.shell = shellMap(geos, false)));
    };
    return c;
  }
  // how far every hat surface stays off the head (1 mm at HUMAN_SCALE)
  const CLEAR_M = 0.0015;
  const ROLE_ORDER = ["main", "under", "inside", "stain", "accent", "accent2", "trim", "hard", "strap", "metal", "lamp", "peak", "smoke", "clear", "tail"];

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
    SC.specularmap_fragment += "\n#if " + HAT_ON + "\n\t{\n" +
      "\t\tvec4 t = ( texelSpecular - 0.5 ) * vHatFab;\n\t\tvec3 c = diffuseColor.rgb;\n" +
      "\t\t#ifdef USE_ALPHAMAP\n\t\tc = mix( c, dot( c, vec3( 0.30, 0.59, 0.11 ) ) > 0.20 ? vec3( 0.014 ) : vec3( 0.60, 0.58, 0.54 ), diffuseColor.a * step( 0.25, vHatFab.x ) );\n\t\tdiffuseColor.a = 1.0;\n\t\tfloat sh = vHatFab.y * 1.25;\n\t\tc *= sh * sh * ( 0.35 + 0.65 * sh );\n\t\tt.y = 0.0;\n\t\t#endif\n" +
      // a cloth that has been worn: a little paler here, a little dirtier there
      "\t\tfloat n = cbzNoise( vBodyP * 26.0 + 5.0 ) + 0.5 * cbzNoise( vBodyP * 71.0 ) - 0.75;\n" +
      "\t\tc *= 1.0 + dot( t, vec4( 0.60, 0.42, 0.95, 0.85 ) ) + 0.16 * n;\n" +
      "\t\tcbzHatH = dot( t, vec4( 0.00022, 0.00016, 0.0014, 0.0013 ) );\n" +
      "\t\tfloat d = abs( vHatSm.x ), w = fwidth( vHatSm.x ) + 0.02, u = fwidth( vHatSm.y ), on = step( 0.05, vHatSm.z ), p = max( 0.5, abs( vHatSm.w ) ), one = step( vHatSm.w, -0.05 );\n" +
      "\t\tfloat k = d - vHatSm.z, r = mix( k < - 0.5 * p ? p : abs( mod( k + 0.5 * p, p ) - 0.5 * p ), abs( k ), one );\n" +
      "\t\tfloat g = ( 1.0 - smoothstep( 0.2, 0.9 + w, d ) ) * min( 1.0, 1.2 / w ) * on * one;\n" +
      "\t\tfloat l = ( 1.0 - smoothstep( 0.28, 0.50 + w, r ) ) * min( 1.0, 0.9 / w ) * on, q = ( 1.0 - smoothstep( 0.4, 1.7 + w, r ) ) * min( 1.0, 1.6 / w ) * on;\n" +
      "\t\tl *= mix( smoothstep( -0.45, 0.0, sin( vHatSm.y * 2.1 ) ), 0.70, smoothstep( 0.5, 1.5, u ) );\n" +
      "\t\tc *= 1.0 - 0.34 * g - 0.18 * q;\n\t\tc = mix( c, c * 1.30 + 0.012, l );\n" +
      "\t\tcbzHatH += 0.00034 * l - 0.00040 * q - 0.0009 * g;\n\t\tdiffuseColor.rgb = c;\n\t}\n#endif\n";
    SC.normal_fragment_maps += "\n#if " + HAT_ON + " && ! defined( FLAT_SHADED )\n\t{\n" +
      "\t\tvec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition ), r1 = cross( sy, normal ), r2 = cross( normal, sx );\n\t\tfloat det = dot( sx, r1 );\n" +
      "\t\tvec3 g = ( dFdx( cbzHatH ) * r1 + dFdy( cbzHatH ) * r2 ) * ( sign( det ) / max( abs( det ), 1.0e-9 ) );\n" +
      "\t\tnormal = normalize( normal - g * min( 1.0, 0.9 / max( length( g ), 1.0e-4 ) ) );\n\t}\n#endif\n";
  })();
  /* FABRICS: red twill, green felt (and the grain of leather, and dust), blue rib knit, alpha plaited straw; each a height round
     one half, so that far away, where the picture is its own mean, nothing is left of it */
  let _fabric = null;
  function fabrics() {
    if (_fabric) return _fabric;
    const N = 256, D = new Uint8Array(N * N * 4), H = [0, 1, 2, 3].map(() => new Float32Array(N * N)), TW = TAU / N;
    // value noise that repeats after N, c cells across
    const vn = (x, y, c, s) => { const X = x / N * c, Y = y / N * c, i = Math.floor(X), j = Math.floor(Y), u = sm01(X - i), w = sm01(Y - j), at = (a, b) => lat(((a % c) + c) % c + s * 57, ((b % c) + c) % c, s); return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), w); };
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
    // hairs lying on the felt
    for (let i = 0; i < 900; i++) { let x = (lat(i, 1, 77) + 1) * N / 2, y = (lat(i, 2, 77) + 1) * N / 2, a = lat(i, 3, 77) * PI; const up = lat(i, 4, 77) * 0.5, c = lat(i, 5, 77) * 0.06; for (let s = 0; s < 26; s++) { H[1][(((y | 0) % N + N) % N) * N + ((x | 0) % N + N) % N] += up * Math.sin(PI * s / 26); x += Math.cos(a); y += Math.sin(a); a += c; } }
    for (let c = 0; c < 4; c++) { let m = 0, s = 0; for (const h of H[c]) m += h / (N * N); for (const h of H[c]) s = Math.max(s, Math.abs(h - m)); for (let k = 0; k < N * N; k++) D[k * 4 + c] = Math.max(0, Math.min(255, Math.round(127.5 + (H[c][k] - m) / Math.min(s, 1.5) * 120))); }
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
  // cloth in a colour; its corners carry the light and dark of it. far: without weave or stitches, so a crowd's hats go in one list (core/drawpack.js)
  function clothMat(hex, far, kind) {
    const pr = PRINTS[kind], ink = pr && printed(pr[0]);
    if (far && ink) { const c = _pc.setHex(hex), k = 0.30 * c.r + 0.59 * c.g + 0.11 * c.b > 0.5 ? 0.13 : 0.86; hex = c.lerp(_pk.setRGB(k, k, k), pr[1]).getHex(); }
    const k = hex + (far ? "|f" : ink ? "|" + pr[0] : ""); let m = _mats.get(k); if (m) return m;
    m = new THREE.MeshLambertMaterial({ color: hex, vertexColors: true, specularMap: far ? null : fabrics(), alphaMap: far ? null : ink });
    if (CBZ.lookMat) CBZ.lookMat(m);
    m.name = far ? "hat far" : "hat"; m._shared = true; _mats.set(k, m); return m;
  }
  function hardMat(hex, rough, metal, env, flat) {
    const k = [hex, rough, metal, env].join("|"); let m = _mats.get(k); if (m) return m;
    m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, envMap: CBZ.ENV || null, envMapIntensity: env });
    if (CBZ.lookMat) CBZ.lookMat(m);
    m._shared = true; m._cbzPbr = true; if (CBZ.pbrTwins) CBZ.pbrTwins.push(m); _mats.set(k, m); return m;
  }
  /* A HAT THAT IS ITSELF A HARD SHELL: how rough, how much metal, how much sky */
  const SHELL = { hardhat: [0.34, 0.02, 0.85], firehat: [0.46, 0.02, 0.7], riot: [0.30, 0.04, 0.9], moto: [0.16, 0.06, 1.05], race: [0.15, 0.08, 1.1] };
  const DEFAULTS = {
    ballcap: [0x22262e], peaked: [0x1b2233, 0x0e0f12], milcap: [0x44503a], fedora: [0x3b3a38, 0x151414], trilby: [0x5a5550, 0x1b1a19],
    cowboy: [0x8a6a44, 0x3a2615], bucket: [0x6b7152], sun: [0xe6d3a3, 0x3a2e24], campaign: [0x8a7752, 0x4a3218], hardhat: [0xe8c020],
    jockey: [0xb3202a, 0xeeeae0], straw: [0xd6bd84, 0x3a2615], trapper: [0x4a3a2a, 0x9a8260], flatcap: [0x4a463e], kerchief: [0x7a2f35], cornrows: [0x17120f],
    beanie: [0x2a2d33], beret: [0x6a1a1e], durag: [0x121316], bandana: [0xa0282a], headband: [0xa0282a], turban: [0x1f3a6b],
    shemagh: [0xd9d2c0, 0x121212], hijab: [0x2b2d3a], hood: [0x2f3136], balaclava: [0x17181b], toque: [0xf4f2ec], firehat: [0x17181a, 0xd9b24a], tophat: [0x141518, 0x7a1b2c], plume: [0xd9b24a, 0xf0ece2], ballistic: [0x4a4d3a], pasgt: [0x4c5236], b6b47: [0x55593f, 0x3b3d2e], riot: [0x14161b], moto: [0x121417, 0xc02828], race: [0xe8e8e8, 0xc41e1e],
  };
  // the hat's own colour, more or less of it
  const DEPTH = { main: 1, under: 0.94, inside: 0.40, stain: 0.74, tail: 1 };
  const BLACKS = { trim: 0x17181b, hard: 0x212327, strap: 0x2b2c2a, peak: 0x101114, lamp: 0xf4efd2 };
  // the colour of a part of it
  function roleHex(kind, role, o) {
    const def = DEFAULTS[kind] || [0x333333], main = o.color != null ? o.color : def[0];
    if (DEPTH[role]) return DEPTH[role] === 1 ? main : shade(main, DEPTH[role]);
    if (role === "accent") return o.accent != null ? o.accent : def[1] != null ? def[1] : shade(main, 0.55);
    if (role === "metal") return o.metal === "silver" ? 0xc3cad2 : o.metal === "black" ? 0x2a2c30 : 0xcfa54a;
    if (role === "trim" && kind === "shemagh") return roleHex(kind, "accent", o);
    return BLACKS[role] != null ? BLACKS[role] : main;
  }
  // what shines, or is seen through
  function hardOf(kind, role, o) {
    if (role === "smoke") return visorMat("smoke");
    if (role === "accent2") return visorMat("iridium");
    if (role === "clear") return clearMat();
    const c = roleHex(kind, role, o), S = SHELL[kind];
    if (role === "metal") return o.metal === "black" ? hardMat(c, 0.5, 0.3, 0.6) : hardMat(c, 0.30, 0.82, 1.1);
    if (role === "peak") return hardMat(c, 0.13, 0.06, 1.05);
    if (role === "lamp") return hardMat(c, 0.12, 0.05, 1.1);
    return hardMat(c, S ? S[0] : 0.5, S ? S[1] : 0.05, S ? S[2] : 0.7);
  }
  /* ONE HAT, ONE PART. Its cloth, the underside of its brim, its band, its buckram and its black buckles are one mesh with
     their light and dark in their corners. A hat of one colour keeps that colour in its material, so that every colour of it
     shares the shape; one with a second colour carries both, and is shared by everybody in those two. What shines (a patent
     peak, a badge, a lacquered shell) and what is seen through stay parts of their own while he is near. Far off all of it
     is one mesh, in plain colours, that goes in one list with the rest of the crowd. */
  const CLOTHS = ["main", "under", "inside", "stain", "accent", "trim", "hard"], SHINES = ["metal", "lamp", "peak"];
  // (a buckle, a binding, a chin strap: under a pixel on a far body; an agal is not)
  const FINE = { metal: 1, trim: 1, strap: 1 }, fine = (kind, role) => !!FINE[role] && kind !== "shemagh" && kind !== "peaked";
  function drawList(entry, far) {
    if (entry.draw) return entry.draw;
    const G = entry.geos, shell = !!SHELL[entry.kind], has = (r) => !!G[r] && !(far && fine(entry.kind, r)), D = [], put = (roles, how) => { if (roles.length) D.push({ role: roles[0], roles: roles, how: how }); };
    let C = CLOTHS.filter(has); if (far) C = C.concat(SHINES.filter(has));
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
    let at = 0, io = 0;
    for (const r of d.roles) {
      const g = G[r], A = g.attributes, N = A.position.count, X = g.index.array, sh = g.userData.shade;
      const deep = ink && DEPTH[r] ? DEPTH[r] : 1;
      if (d.how === "both") _fc.setHex(roleHex(E.kind, deep < 1 ? "main" : r, o)); else { const k = d.how === "own" && !ink ? DEPTH[r] : 1; _fc.setRGB(k, k, k); }
      p.set(A.position.array, at * 3); n.set(A.normal.array, at * 3); u.set(A.uv.array, at * 2); fx.set(A.bodyFx.array, at * 4);
      if (weave) { fab.set(A.hatFab.array, at * 4); sm.set(A.hatSm.array, at * 4); }
      for (let i = 0; i < N; i++) { let k = sh ? sh[i] : 1; const q = (at + i) * 3; if (ink) { fab[(at + i) * 4 + 1] = Math.min(255, Math.round(k * deep * 204)); k = 1; } c[q] = _fc.r * k; c[q + 1] = _fc.g * k; c[q + 2] = _fc.b * k; }
      parts[r] = [io, X.length];
      for (let i = 0; i < X.length; i++) ix[io++] = X[i] + at;
      at += N;
    }
    const g = new THREE.BufferGeometry(), set = (k, a, w, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, w, norm));
    set("position", p, 3); set("normal", n, 3); set("uv", u, 2); set("color", c, 3); set("bodyFx", fx, 4, true);
    if (weave) { set("hatFab", fab, 4, true); set("hatSm", sm, 4); }
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.computeBoundingBox(); g.computeBoundingSphere(); g._shared = true; g.name = "hat~" + E.kind; g.userData.parts = parts;
    return (B[key] = g);
  }
  const matOf = (kind, d, o, far) => (d.how === "hard" ? hardOf(kind, d.role, o) : clothMat(d.how === "own" ? roleHex(kind, "main", o) : 0xffffff, far, kind));
  function makeMeshes(group, entry, opts, lod) {
    const meshes = [];
    for (const d of drawList(entry, lod)) {
      const m = new THREE.Mesh(baked(entry, d, opts, lod), matOf(entry.kind, d, opts, lod));
      m.name = "hat-" + d.role; m.castShadow = d.role === "main"; m.receiveShadow = false;
      m.userData.hatRole = d.role; m.userData.clothingPart = "headwear";
      if (SEE_THROUGH[d.role]) { m.renderOrder = 2; m.castShadow = false; }   // glass after the head it shows
      group.add(m); meshes.push(m);
    }
    return meshes;
  }
  // the same meshes in another colour, or cut for the other distance
  function redress(L, entry, lod, group) {
    const D = drawList(entry, lod);
    for (const m of L.meshes) { const d = D.find((q) => q.role === m.userData.hatRole); if (d) { m.geometry = baked(entry, d, L, lod); m.material = matOf(entry.kind, d, L, lod); } m.visible = !!d; }
    for (const d of D) if (!L.meshes.some((m) => m.userData.hatRole === d.role)) {
      const m = new THREE.Mesh(baked(entry, d, L, lod), matOf(entry.kind, d, L, lod)); m.name = "hat-" + d.role; m.castShadow = d.role === "main"; m.userData.hatRole = d.role; m.userData.clothingPart = "headwear"; if (SEE_THROUGH[d.role]) { m.renderOrder = 2; m.castShadow = false; }
      group.add(m); L.meshes.push(m);
    }
  }

  /* ---- HAIR UNDER THE HAT ---------------------------------------------- */
  const HAIR_CACHE = new WeakMap();
  function compressHair(geo, cover, form, k, tails) {
    if (!geo || !cover) return geo;
    let byCover = HAIR_CACHE.get(geo);
    if (!byCover) HAIR_CACHE.set(geo, byCover = new Map());
    const ck = form + "|" + k.toFixed(4) + (tails ? "|t" : "");
    let perForm = byCover.get(cover);
    if (!perForm) byCover.set(cover, perForm = Object.create(null));
    if (perForm[ck]) return perForm[ck];
    const H = Head(form);
    const shell = cover.shell ? cover.shell(tails) : null, body = shell ? bodyMap(form) : null, ironed = shell ? skullOf(form).cloth() : null;
    const out = geo.clone();
    // a hat holds the hair still: no follow morphs on the compressed copy
    // (character.js hairFollowSync then keeps every influence at 0)
    out.morphAttributes = {}; out.morphTargetsRelative = false;
    const pos = out.attributes.position;
    /* HOW FAR HAIR MAY STAND OFF THE SCALP: under the hat what the hat leaves (`room`); below its edge a little more with
       every millimetre, as hair that was pressed flat up there comes out from under a band, not all of it at once in a shelf */
    const BL = 0.045, flare = (d) => (d <= 0.006 ? 0 : (d - 0.006) * (0.42 + 2.6 * (d - 0.006)));
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / k, y = pos.getY(i) / k, z = pos.getZ(i) / k;
      const a = Math.atan2(x, z);
      const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (r < 1e-6) continue;
      const d = [dx / r, dy / r, dz / r];
      let nr = r, more;
      if (cover.slice) {
        const y0 = cover.slice[0](a), y1 = cover.slice[1](a), w = y < y0 ? sm01((y - (y0 - BL * 0.6)) / (BL * 0.6)) : (y > y1 ? 1 - sm01((y - y1) / (BL * 0.6)) : 1);
        more = w > 0 ? (1 - w) * (1 - w) * 0.6 : 9;
      } else more = flare(cover.band(a) - y);
      if (more < 0.5) {
        const R = H.hitDir(d);
        let allowed = R + (cover.room ? cover.room(a, y) : HA_HAIR) + more;
        // (pulled in along its ray it lands lower, where there may be less room: a strap under a cap's opening)
        if (r > allowed && cover.room) allowed = Math.min(allowed, R + cover.room(a, HC[1] + d[1] * allowed) + more);
        if (r > allowed) nr = Math.max(R + 0.001, allowed, body ? Math.min(r, more > 0 ? Math.max(sphGet(ironed, x, y, z, true), sphGet(body, x, y, z, true)) + 0.0045 : sphCell(body, x, y, z) + 0.0018) : 0);
      }
      if (shell) {
        // 2. the guarantee: whatever the band says, no hair beyond the hat's
        // own inner surface (a bill's sides over the temples, a reversed
        // bill over long hair, a neck curtain over a ponytail)
        const s = sphGet(shell, x, y, z, false);
        if (s < Infinity && nr > s - HAIR_M) {
          const b = sphGet(body, x, y, z, true);
          nr = Math.max(Math.min(nr, s - HAIR_M), Math.min(b + 0.0005, (s + b) * 0.5));
        }
      }
      if (nr !== r) pos.setXYZ(i, (HC[0] + d[0] * nr) * k, (HC[1] + d[1] * nr) * k, (HC[2] + d[2] * nr) * k);
    }
    pos.needsUpdate = true;
    out.computeVertexNormals();
    out.computeBoundingBox(); out.computeBoundingSphere();
    out._shared = true;
    perForm[ck] = out;
    return out;
  }
  /* character.js keeps each hair mesh's near/far pair in userData.hairLods
     and its setHairLod swaps between them with the body's LOD. Under a hat
     this REPLACES the pair with compressed versions (keeping the originals
     in hairLods0) and puts the right one on now; taking the hat off puts the
     originals back. */
  function hairPair(m, styleOverride) {
    const ud = m.userData;
    if (!ud.hairLods0) ud.hairLods0 = ud.hairLods || { near: m.geometry, far: m.geometry };
    const hairFn = CBZ.human && CBZ.human.geometry && CBZ.human.geometry.hair;
    if (styleOverride && hairFn && ud.hairS > 0) {
      try { return { near: hairFn(styleOverride, ud.hairS, false, ud.hairYoke), far: hairFn(styleOverride, ud.hairS, true, ud.hairYoke) }; } catch (e) { /* fall through */ }
    }
    return ud.hairLods0;
  }
  // styles that hang or stand off the scalp: a durag goes over short hair
  // only (long hair is tied away under it), and hanging tails go behind them
  const LONG_HAIR = { bob: 1, long: 1, pony: 1, bun: 1, pigtail: 1, locs: 1, afro: 1 };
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
  function fitHair(rig, ahead) {
    const st = rig._hw, S = rig.skinSlots || {}, hair = S.hair || [];
    const act = st && st.active, hidden = st && st.hidden && Object.keys(st.hidden).length;
    const cover = act && !hidden ? act.cover : null;
    const form = rig.headForm || "m";
    const k = ((rig.profile && rig.profile.headSize) || 0.6) / 0.6;
    const far = !!(ahead !== undefined ? ahead : st && st.lod);
    // the cover of each LOD's own geometry: near hair under the near hat, far under far
    const hides = (ud) => !!(cover && (cover.hide || (cover.hideLong && LONG_HAIR[ud.hairStyle])));
    let longShown = false;
    for (let i = 0; i < hair.length; i++) { const m = hair[i]; if (m && m.isMesh && !hides(m.userData) && LONG_HAIR[m.userData.hairStyle]) longShown = true; }
    for (let i = 0; i < hair.length; i++) {
      const m = hair[i];
      if (!m || !m.isMesh) continue;
      const ud = m.userData;
      const hide = hides(ud);
      if (ahead === undefined) hwHide(m, hide);
      if (hide) continue;
      if (!cover && !ud.hairLods0) continue;                 // never touched, nothing to undo
      // an afro stands through any crown: under a hat the base is the curly cut
      // (and a high ponytail stands where the crown is: under one it is tied at the nape)
      const base = hairPair(m, cover && !cover.slice ? { afro: "curly", pony: "ponylow", bun: "ponylow" }[ud.hairStyle] : null);
      // Only the LOD on screen is compressed: character.js's setHairLod always
      // goes through headwear.setLod -> fitHair first, which fills the other
      // slot for real before it is ever shown (the hat's far geometry is not
      // even built for a body that never leaves the near tier).
      let pair = base;
      if (cover) {
        const cv = (geometry(act.kind, form, act.variant, far ? 1 : 0, act.beard) || {}).cover || cover;
        const g = compressHair(far ? base.far : base.near, cv, form, k, !longShown);
        // (heads of one form differ in size alone: near, only the very same shape is shared; far, whatever fits)
        if (CBZ.bodyKin) CBZ.bodyKin(g, "hair " + ud.hairStyle + (far ? " far" : ""), far ? undefined : 0.002);
        pair = far ? { near: base.near, far: g } : { near: g, far: base.far };
      }
      if (ahead !== undefined) continue;
      ud.hairLods = pair;
      m.geometry = far ? pair.far : pair.near;
    }
    if (ahead !== undefined) return;
    const beard = S.beard || [];
    for (let i = 0; i < beard.length; i++) if (beard[i] && beard[i].isMesh) hwHide(beard[i], !!(cover && cover.hideBeard));
    if (act) for (const m of act.meshes) if (m.userData.hatRole === "tail") m.visible = !longShown;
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
    fitHair(rig);
  }
  // the beard a rig wears (character.js skinSlots.beard: one merged mesh)
  function beardOf(rig) {
    const b = rig && rig.skinSlots && rig.skinSlots.beard;
    return b && b[0] && b[0].geometry && b[0].geometry.attributes ? b[0].geometry : null;
  }
  function wear(rig, kind, opts) {
    if (!rig) return null;
    opts = opts || {};
    const owner = opts.owner || "outfit";
    const st = rig._hw || (rig._hw = { layers: Object.create(null), active: null, lod: 0, hidden: null });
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
        const was = geometry(k, rig.headForm || "m", variant, st.lod, prev.beard); if (was) redress(prev, was, st.lod, prev.group);
      }
      resolve(rig);
      return prev.group;
    }
    if (prev) detachLayer(prev);
    const form = rig.headForm || "m";
    if (rig.faceRest && !FACE_AT[form]) FACE_AT[form] = { mouth: rig.faceRest.mouthY };
    const beardGeo = beardOf(rig);
    const entry = geometry(k, form, variant, st.lod, beardGeo);
    if (!entry) return null;
    const hs = (rig.profile && rig.profile.headSize) || 0.6;
    const group = new THREE.Group();
    group.name = "headwear-" + k;
    group.scale.setScalar(hs / 0.6);
    group.userData.headwear = k;
    const meshes = makeMeshes(group, entry, opts, st.lod);
    host.add(group);
    st.layers[owner] = { owner, kind: k, variant, key, group, meshes, cover: entry.cover, beard: beardGeo, prio: PRIO[owner] != null ? PRIO[owner] : 2,
      color: opts.color, accent: opts.accent, metal: opts.metal, seq: ++SEQ };
    syncCapSlot(rig);
    resolve(rig);
    return group;
  }
  function setHidden(rig, why, on) {
    if (!rig) return;
    const st = rig._hw || (rig._hw = { layers: Object.create(null), active: null, lod: 0, hidden: null });
    st.hidden = st.hidden || {};
    if (on) st.hidden[why] = true; else delete st.hidden[why];
    resolve(rig);
  }
  /* CUT BEFORE HE PUTS IT ON (character.js lodReady, which asks here): the hat of the other distance, and the hair pressed under
     it, `ms` of them a call. It was one step, 35 ms and more, the first time a kind of hat came near on a kind of head.
     -> true when all of it lies ready */
  const COMING = new Map(), FITTED = new WeakMap();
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
    if (performance.now() - t >= ms) return false;
    fitHair(rig, lod); FITTED.set(rig, lod);          // (pressed and kept: putting it on finds it)
    return performance.now() - t < ms;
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
      redress(L, entry, lod, L.group);
    }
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
      const m = new THREE.Mesh(linerGeo(), cm(0x0b0c0e));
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
      yield* geometrySteps(canon(kind), rig.headForm || "m", variant != null ? variant : VARIANT_OF[kind] || "", rig._hw ? rig._hw.lod : 0, beardOf(rig));
    },
    /* AHEAD OF NEED, with pauses: hats [kind, variant] near and far, for a man's head and a woman's, and the inner
       surface hair is pressed under. Whoever is then given one is given it whole, in the step he is dressed. */
    ahead: function* (list) {
      for (const h of list) for (const f of ["m", "f"]) for (const lod of [1, 0]) {
        const e = yield* geometrySteps(canon(h[0]), f, h[1] || "", lod); yield;
        if (e && e.cover && e.cover.shell && !e.cover.hide) { e.cover.shell(false); yield; }
      }
    },
    setHidden, setLod, lodReady, worn, build, kindFor, parseKind, canon,
    geometry, compressHair, fitHair,
    // for tools/headwear-check.mjs
    _fit: { Head, skullSdf, earSdf, HC, HA, O_SOFT, formOf },
  };
})();
