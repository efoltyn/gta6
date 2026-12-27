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
  function Part() { return { p: [], uv: [], ix: [] }; }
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
  const BODY = Object.create(null);
  /* The BODY map for a head form. Built from character.js's own geometry
     (CBZ.human.geometry) laid out exactly as makeCharacter lays it out in the
     neck frame (head at +0.30, brow at y 0.448 z 0.303 hanging below its
     origin, lips at y 0.16), falling back to the analytic head when the body
     file is not loaded (a props-only page). */
  const BROW_Y = 0.448, BROW_Z = 0.303, BROW_RAISE = 0.013, LIP_Y = 0.16;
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
        try { const a = geoArrays(G.brow(form, ex)); ras(M, a.pos, a.ix, 0, BROW_Y + dy, BROW_Z); } catch (e) { /* older body file */ }
      }
      if (G.lip) for (const w of ["U", "L"]) {
        yield;
        try {
          const g = G.lip(w, "n"), p = g.attributes.position.array, q = new Float32Array(p.length);
          // the fullest lips any face wears (f form x heritage 'lips')
          for (let i = 0; i < p.length; i += 3) { q[i] = p[i]; q[i + 1] = p[i + 1] * 1.4; q[i + 2] = p[i + 2]; }
          ras(M, q, g.index ? g.index.array : null, 0, LIP_Y, 0);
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
  function toGeometry(part) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(part.p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(part.uv, 2));
    const n = part.p.length / 3;
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(part.ix, 1) : new THREE.Uint16BufferAttribute(part.ix, 1));
    g.computeVertexNormals();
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
  // Seated lower on the brow & temples so caps hug the head instead of perching on top
  const CAP_BAND = band([[0, 0.474], [0.9, 0.452], [1.57, 0.408], [2.3, 0.376], [PI, 0.360]]);

  function buildBallcap(lod, form, v) {
    const H = Head(form), P = parts();
    const rot = v === "back" ? PI : 0;              // worn backward: every feature turns, the band does not
    const snap = v === "snap" || v === "trucker";                       // a snapback: tall structured front buckram, crisp flat brim
    const flat = v === "snap";                       // (a trucker's bill is bent like any other)
    const seg = Q(lod, 48, 24);
    const openW = 0.40;                              // the snapback opening, half-width (rad)
    const arch = (ac) => sm01(1 - Math.abs(wrapA(ac - PI)) / openW);
    const bandY = (a) => CAP_BAND(a) + 0.072 * arch(a - rot);
    // True rounded 6-panel cranial dome (eliminates the flat box top)
    const rx = snap ? 0.370 : 0.360, ry = snap ? 0.390 : 0.372, rz = snap ? 0.382 : 0.368;
    const cy = snap ? 0.022 : 0.015, cz = rot ? -0.008 : (snap ? 0.014 : 0.006);
    const G = crownGrid(H, {
      seg, rowsT: Q(lod, [0, 0.06, 0.16, 0.28, 0.4, 0.52, 0.64, 0.76, 0.88, 1], [0, 0.2, 0.45, 0.7, 1]), band: bandY,
      radial(a, t, d, R) {
        const ac = a - rot;
        const fw = Math.pow(Math.max(0, Math.cos(ac)), 1.35);
        // Structured front buckram panel rises steeply above the brow
        const frontRise = (snap ? 0.072 : 0.044) * fw * Math.sin(PI * Math.min(1, t * 1.12)) * (1 - 0.18 * t);
        let r = domeCrown(d, R, t, O_SOFT, O_SOFT + 0.002, rx, ry, rz, cy, cz, 0.26) + frontRise;
        if (!lod) for (let s = 0; s < 6; s++) {          // six panels: crisp seam crease on every panel line
          const dd = wrapA(ac - s * PI / 3);
          r -= 0.0032 * Math.exp(-(dd / 0.042) * (dd / 0.042)) * sm01(t * 5) * (1 - sm01((t - 0.90) * 12));
        }
        return r;
      },
    });
    if (v === "trucker") {                           // a front of foam, a net behind it
      const front = (i) => Math.abs(wrapA((i + 0.5) / seg * TAU)) < 1.02;
      addGrid(P("main"), G, true, HINT_OUT, (i) => !front(i)); addGrid(P("accent"), G, true, HINT_OUT, (i) => front(i));
    } else addGrid(P("main"), G, true, HINT_OUT);
    lipUnder(P("under"), H, G, 0.0012);
    // the bill: wider lateral sweep (compensates HEAD_SX=0.76), natural curved arch or crisp flat flatback visor
    const cols = Q(lod, 17, 7), inner = [];
    for (let i = 0; i < cols; i++) {
      const u = i / (cols - 1) * 2 - 1, a = u * 1.15 + rot;
      const e = H.bandE(a, CAP_BAND(a)), p = H.hitAE(a, e), n = H.normal(p);
      inner.push(V.add(V.add(p, V.mul(n, O_SOFT - 0.002)), [0, 0.003, 0]));
    }
    const yC = inner[(cols - 1) >> 1][1];
    brim(P, inner, function (i) {
      const u = i / (cols - 1) * 2 - 1, phi = u * PI / 2 * 0.97;
      let x = (flat ? 0.43 : 0.40) * Math.sin(phi), z = 0.12 + (flat ? 0.47 : 0.45) * Math.cos(phi);
      if (rot) { x = -x; z = -z; }
      return [x, 0, z];
    }, Q(lod, 5, 3), false, flat ? 0.015 : 0.013, { top: "main", bottom: "under", edge: "main" }, function (i, vv, pi) {
      const u = i / (cols - 1) * 2 - 1;
      if (flat) return lerp(pi[1], yC - 0.012 - 0.006 * u * u, vv);
      const yo = yC - (rot ? -0.016 : 0.036) - (rot ? 0.025 : 0.095) * u * u;
      return lerp(pi[1], yo, vv) - 0.008 * Math.sin(PI * vv) * (1 - u * u);
    });
    if (!lod) {
      // the top squatchee button where the six panels meet
      const top = G[G.length - 1][0], n = H.normal(H.hitAE(0, PI / 2 - 0.01));
      ellipsoidPart(P("main"), V.add(top, V.mul(n, 0.005)), n, [0, 0, 1], 0.028, 0.028, 0.013, 8);
      // the snapback / adjuster strap across the back opening
      const pts = [], nr = [];
      for (let k = 0; k <= 8; k++) {
        const ac = PI - openW * 1.05 + (k / 8) * openW * 2.1, a = ac + rot;
        const pr = H.project(H.hitAE(a, H.bandE(a, CAP_BAND(a) + 0.010)), O_SOFT);
        pts.push(pr.p); nr.push(pr.n);
      }
      tube(P(snap ? "hard" : "under"), pts, nr, 0.026, 0.009, false, 4);
      // small metal/polymer clasp on the back strap
      const mid = pts[4], mn = nr[4];
      boxPart(P(snap ? "hard" : "metal"), mid, mn, [0, 1, 0], 0.036, 0.028, 0.010);
    }
    return { P, cover: { band: CAP_BAND, room: (a, y) => HA_HAIR + 0.03 * arch(a - rot) * sm01((y - CAP_BAND(a) - 0.026) / 0.012) * (1 - sm01((y - (CAP_BAND(a) + 0.072 * arch(a - rot) - 0.02)) / 0.012)) } };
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

  // slip: pulled on by somebody who did not look, half off behind; bobble: a ski hat's; fisher: a sailor's, above the ears
  function* buildBeanie(lod, form, v) {
    const slip = v === "slip", bob = v === "bobble", fisher = v === "fisher";
    const H = Head(form, { ears: true }), P = parts();
    const seg = Q(lod, 60, 24), ribs = 34;
    const B0 = fisher ? band([[0, 0.488], [1.57, 0.448], [PI, 0.392]]) : band([[0, 0.452], [1.1, 0.405], [1.6, 0.328], [2.3, 0.272], [PI, 0.256]]);
    const B = slip ? (a) => B0(a) + 0.052 * Math.max(0, Math.cos(a)) + 0.070 * Math.sin(a) * (0.6 + 0.4 * Math.cos(a)) - 0.040 * Math.max(0, -Math.cos(a)) : B0;
    const tc = 0.28;
    // Rounded knit dome with authentic thick folded-up ribbed cuff + gentle rear slouch
    const G = yield* crownSteps(H, {
      seg, rowsT: Q(lod, [0, 0.03, 0.10, 0.18, 0.255, tc, tc + 0.015, 0.36, 0.48, 0.60, 0.72, 0.82, 0.91, 1], [0, tc, tc + 0.02, 0.5, 0.75, 1]), band: B,
      radial(a, t, d, R) {
        let r = domeCrown(d, R, t, O_SOFT + 0.004, O_SOFT + 0.004, 0.364, 0.376, 0.378, 0.018, -0.014, 0.30);
        const rib = lod ? 0 : Math.cos(ribs * a);
        // Thick double-layer folded cuff with crisp top fold lip
        if (t <= tc + 1e-6) r += 0.018 + 0.0038 * rib + 0.006 * Math.sin(PI * t / tc);
        else r += 0.0022 * rib * (1 - sm01((t - 0.82) * 5.5));
        // Natural gentle slouch at the back crown
        const pole = sm01((1 - t) / 0.30);                       // (all round the crown meets in one point: it was slit there)
        r += (slip ? 0.115 : fisher ? 0.004 : 0.034) * pole * sm01((t - 0.38) * 1.9) * Math.max(0, -Math.cos(a - (slip ? 0.5 : 0))) * 0.9;
        if (slip) r += 0.040 * sm01((t - 0.3) * 2) * (1 - t) + (lod ? 0 : 0.010 * pole * Math.sin(3 * a + 7 * t) * sm01((t - 0.3) * 4));
        return r;
      },
    });
    addGrid(P("main"), G, true, HINT_OUT);
    yield;
    lipUnder(P("under"), H, G, 0.0012);
    if (bob) {                                          // a ball of cut wool
      const top = G[G.length - 1][0], g = new THREE.SphereGeometry(1, lod ? 8 : 14, lod ? 6 : 10), q = g.attributes.position;
      for (let i = 0; i < q.count; i++) { const k = 0.90 + 0.16 * Math.abs(Math.sin(q.getX(i) * 9 + 1) * Math.sin(q.getY(i) * 11) * Math.sin(q.getZ(i) * 10 + 2)); q.setXYZ(i, q.getX(i) * k, q.getY(i) * k, q.getZ(i) * k); }
      addGeo(P("accent"), g, frameAt([top[0], top[1] + 0.045, top[2]], [0, 0, 1], [0, 1, 0], 0.098, 0.074, 0.078));
      addGrid(P("accent"), G.slice(0, Q(lod, 5, 2)).map((r, j) => r.map((p) => V.add(HC, V.mul(V.sub(p, HC), 1.014)))), true, HINT_OUT);
    }
    return { P, cover: { band: B, room: () => HA_HAIR } };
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
  /* CORNROWS: hair, not a hat, and a hat's way of lying on a skull: rows from the brow over the
     crown, close as a cap, and their ends in the neck. */
  function buildCornrows(lod, form) {
    const H = Head(form), P = parts(), seg = Q(lod, 64, 26), n = 9;
    const B = band([[0, 0.490], [0.55, 0.478], [1.05, 0.400], [1.35, 0.330], [1.75, 0.300], [2.4, 0.190], [PI, 0.140]]);
    const G = crownGrid(H, { seg, rowsT: Q(lod, [0, 0.08, 0.2, 0.33, 0.46, 0.6, 0.74, 0.88, 1], [0, 0.4, 0.8, 1]), band: B, radial(a, t, d, R) { const x = d[0] * R; return R + 0.0045 + (lod ? 0.006 : 0.017 * Math.pow(Math.abs(Math.cos(x / 0.60 * n * PI)), 0.8) * (0.85 + 0.15 * Math.sin((d[1] + d[2]) * R * 90))); } });
    addGrid(P("main"), G, true, HINT_OUT); lipUnder(P("under"), H, G, 0.0008);
    if (!lod) for (let i = 0; i < 6; i++) { const a = PI + (i / 5 * 2 - 1) * 0.62, y = B(a) + 0.02, r = H.ring(a, y) + 0.008, p = [Math.sin(a) * r, y, Math.cos(a) * r]; tube(P("main"), [p, [p[0] * 1.03, y - 0.07, p[2] * 1.05], [p[0] * 1.02, y - 0.15, p[2] * 1.03]], [[p[0], 0, p[2]], [p[0], 0, p[2]], [p[0], 0, p[2]]], (t) => 0.026 * (1 - 0.45 * t), 0.022, false, 5); }
    return { P, cover: { hide: true } };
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
  /* A KERCHIEF: a square folded over, tied under the chin, its corner down the neck. */
  function buildKerchief(lod, form) {
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 44, 22);
    const B = band([[0, 0.515], [0.8, 0.44], [1.25, 0.26], [1.6, 0.155], [2.3, 0.130], [PI, 0.085]]);
    const G = crownGrid(H, { seg, rowsT: Q(lod, [0, 0.05, 0.14, 0.26, 0.40, 0.55, 0.70, 0.85, 1], [0, 0.25, 0.55, 1]), band: B, radial(a, t, d, R) { return R + 0.017 + 0.016 * Math.max(0, -Math.cos(a)) * (1 - t) + (lod ? 0 : 0.0045 * Math.sin(9 * a) * (1 - t) * (0.4 + 0.6 * Math.abs(Math.sin(a)))); } });
    addGrid(P("main"), G, true, HINT_OUT); lipUnder(P("under"), H, G, 0.0014);
    const K = [0, -0.062, 0.236];
    for (const s of [-1, 1]) {
      const pts = [], nr = []; for (let k = 0; k <= 8; k++) { const t = k / 8, a = s * lerp(1.42, 0.10, Math.pow(t, 1.5)), y = lerp(0.205, -0.030, Math.pow(t, 0.55)), pr = H.project([Math.sin(a) * 0.30, y, Math.cos(a) * 0.30], 0.006);      /* (down behind the cheek and along under the jaw: it stood off the face like a bridle) */ pts.push(k === 8 ? K : pr.p); nr.push(pr.n); }
      tube(P("main"), pts, nr, (t) => lerp(0.125, 0.045, t), 0.018, false, 6);
      tube(P("main"), [K, [K[0] + s * 0.045, K[1] - 0.035, K[2] + 0.020], [K[0] + s * 0.075, K[1] - 0.115, K[2] + 0.012]], [[0, 0, 1], [0, 0, 1], [0, 0, 1]], (t) => lerp(0.030, 0.070, t), 0.012, false, 5);
    }
    ellipsoidPart(P("main"), K, [0, 0, 1], [0, 1, 0], 0.034, 0.028, 0.024, lod ? 6 : 10);
    // the corner behind
    const T = []; for (let j = 0; j <= 4; j++) { const t = j / 4, row = []; for (let i = 0; i < 7; i++) { const a = PI + (i / 6 * 2 - 1) * 0.95 * (1 - 0.92 * t), y = lerp(0.115, -0.150, t), r = Math.max(0.20, H.ring(a, Math.max(0.02, y))) + 0.030 + 0.02 * t; row.push([Math.sin(a) * r, y, Math.cos(a) * r]); } T.push(row); }
    slab(P, T, false, 0.010, (i, j, p) => [p[0], 0, p[2]], { top: "main", bottom: "under", edge: "main" });
    return { P, cover: { band: (a) => B(a) - 0.01, room: () => HA_HAIR } };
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

  function buildDurag(lod, form) {
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 48, 24);
    const B = band([[0, 0.492], [1.0, 0.455], [1.57, 0.398], [2.4, 0.238], [PI, 0.172]]);
    // Smooth rounded satin dome (eliminates flat box top) + authentic raised center seam
    const G = crownGrid(H, {
      seg, rowsT: Q(lod, linRows(15), linRows(6)), band: B,
      radial(a, t, d, R) {
        let r = domeCrown(d, R, t, HA + 0.003, HA + 0.003, 0.348, 0.352, 0.356, 0.008, -0.006, 0.36);
        const x = d[0] * r;
        if (!lod) r += 0.0035 * Math.exp(-(x / 0.011) * (x / 0.011)) * sm01(t * 3);
        return r;
      },
    });
    addGrid(P("main"), G, true, HINT_OUT);
    lipUnder(P("main"), H, G, 0.0012);
    // the ties: wide flat satin straps wrapping round the forehead and crossing at the nape
    const pts = [], nr = [];
    const TB = band([[0, 0.510], [1.57, 0.420], [PI, 0.295]]);
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, pr = H.project(H.hitAE(a, H.bandE(a, TB(a))), HA + 0.006);
      pts.push(pr.p); nr.push(pr.n);
    }
    tube(P("main"), pts, nr, 0.042, 0.005, true, 4);
    // the cape/flap down the back of the neck, and the two tie tails
    const Hn = Head(form, { neck: true });
    const flap = [];
    for (let j = 0; j < 6; j++) {
      const v = j / 5, y = lerp(0.20, -0.04, v), row = [];
      for (let i = 0; i < 9; i++) {
        const u = i / 8 * 2 - 1, a = PI + u * lerp(0.66, 0.46, v);
        const r = Math.max(Hn.ring(a, y), 0.14) + 0.013 + 0.015 * v + (lod ? 0 : 0.005 * Math.cos(3 * PI * u) * v);
        row.push([Math.sin(a) * r, y, Math.cos(a) * r]);
      }
      flap.push(row);
    }
    slab(P, flap, false, 0.006, (i, j, p) => [p[0], 0, p[2]], { top: "main", bottom: "under", edge: "main" });
    if (!lod) for (const s of [-1, 1]) {
      const tp = [], tn = [];
      for (let k = 0; k <= 5; k++) {
        const v = k / 5, a = PI + s * 0.12 + s * 0.1 * v, y = lerp(0.3, 0.05, v);
        const r = Math.max(Hn.ring(a, y), 0.14) + 0.03 + 0.01 * v;
        tp.push([Math.sin(a) * r, y, Math.cos(a) * r]); tn.push([Math.sin(a), 0, Math.cos(a)]);
      }
      tube(P("tail"), tp, tn, 0.036, 0.0045, false, 4);
    }
    // a durag is worn over short hair, waves or braids: it takes all of it
    return { P, cover: { band: (a) => B(a) - 0.3, rim: B, room: () => HA_HAIR, hideLong: true } };
  }

  function buildBandana(lod, form, v) {
    // a cotton square tied over the head: smooth rounded crown + folded brow hem + knot & tails
    const H = Head(form), P = parts(), seg = Q(lod, 48, 22);
    const B = band([[0, 0.484], [1.57, 0.410], [PI, 0.324]]);
    const G = crownGrid(H, {
      seg, rowsT: Q(lod, linRows(11), linRows(4)), band: B,
      radial(a, t, d, R) {
        let r = domeCrown(d, R, t, O_SOFT, O_SOFT, 0.354, 0.358, 0.362, 0.010, -0.008, 0.34);
        // subtle folded forehead band + organic tied cloth ripples toward the knot
        if (t < 0.18) r += 0.005 * Math.sin(PI * t / 0.18);
        if (!lod) r += 0.0032 * Math.sin(6 * a + 10 * t) * sm01(t * 3) * (1 - t);
        return r;
      },
    });
    addGrid(P("main"), G, true, HINT_OUT);
    lipUnder(P("under"), H, G, 0.0012);
    const kn = H.project([0, B(PI) + 0.01, -0.4], O_SOFT + 0.014);
    ellipsoidPart(P("main"), kn.p, kn.n, [0, 1, 0], 0.048, 0.034, 0.025, 8);
    const Hn = Head(form, { neck: true });
    for (const s of [-1, 1]) {
      const tp = [], tn = [];
      for (let k = 0; k <= 5; k++) {
        const v = k / 5, a = PI + s * (0.1 + 0.30 * v), y = lerp(kn.p[1], kn.p[1] - 0.15, v);
        const r = Math.max(Hn.ring(a, y), 0.15) + 0.032 + 0.014 * v;
        tp.push([Math.sin(a) * r, y, Math.cos(a) * r]); tn.push([Math.sin(a), 0, Math.cos(a)]);
      }
      tube(P("tail"), tp, tn, (u) => lerp(0.056, 0.032, u), 0.0055, false, 4);
    }
    if (v === "mask") faceRag(P, form, lod);
    return { P, cover: { band: B, room: () => HA_HAIR, hideBeard: v === "mask" } };
  }

  // tied over the nose and mouth: a point of cloth down to the throat, folds from
  // the bridge, its top edge turned over (the "mask" of a bandana and of a hood)
  function faceRag(P, form, lod) {
    const H = Head(form, { nose: true, neck: true }), nx = Q(lod, 16, 8), ny = Q(lod, 10, 5), G = [];
    for (let j = 0; j <= ny; j++) {
      const t = j / ny, row = [];
      for (let i = 0; i <= nx; i++) {
        const u = i / nx * 2 - 1, au = Math.abs(u), y = lerp(0.262 - 0.045 * au * au, -0.085 + 0.205 * Math.pow(au, 1.4), t), a = u * (1.42 - 0.12 * t);
        const p = H.project([Math.sin(a) * 0.4, y, Math.cos(a) * 0.4], 0.012 + 0.016 * Math.sin(PI * t) * (1 - 0.6 * au) + (lod ? 0 : 0.0035 * Math.sin(u * 9 + t * 7)) + (j === 0 ? 0.004 : 0)).p;
        // (it hangs from the nose and the cheekbones: it does not go in under them)
        if (t > 0.45 && a > -1.1 && a < 1.1) { const z0 = G[Math.floor(ny * 0.45)][i][2]; p[2] = Math.max(p[2], lerp(z0, z0 - 0.06, (t - 0.45) / 0.55) * (1 - 0.5 * au * au) + p[2] * 0.5 * au * au); }
        row.push(p);
      }
      G.push(row);
    }
    addGrid(P("accent"), G, false, (i, j, p) => [p[0], 0, p[2]]);
  }

  function buildHeadband(lod, form) {
    // a rolled bandana across the forehead: the hair shows above it
    const H = Head(form), P = parts(), seg = Q(lod, 40, 20);
    const B = band([[0, 0.49], [1.57, 0.445], [PI, 0.415]]);
    const pts = [], nr = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, pr = H.project(H.hitAE(a, H.bandE(a, B(a))), HA + 0.006);
      pts.push(pr.p); nr.push(pr.n);
    }
    tube(P("main"), pts, nr, 0.05, 0.02, true, 8);
    const kn = H.project([0.08, B(PI - 0.3), -0.4], HA + 0.02);
    ellipsoidPart(P("main"), kn.p, kn.n, [0, 1, 0], 0.03, 0.026, 0.02, 8);
    const Hn = Head(form, { neck: true });
    for (const s of [-1, 1]) {
      const tp = [], tn = [];
      for (let k = 0; k <= 4; k++) {
        const v = k / 4, a = PI - 0.25 + s * 0.14 * v, y = lerp(kn.p[1], kn.p[1] - 0.15, v);
        const r = Math.max(Hn.ring(a, y), 0.15) + 0.04 + 0.01 * v;
        tp.push([Math.sin(a) * r, y, Math.cos(a) * r]); tn.push([Math.sin(a), 0, Math.cos(a)]);
      }
      tube(P("tail"), tp, tn, (u) => lerp(0.04, 0.026, u), 0.005, false, 4);
    }
    return { P, cover: { slice: [(a) => B(a) - 0.03, (a) => B(a) + 0.03], room: () => HA + 0.004 } };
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

  /* THE TURBAN: a length of cloth WOUND round the head, not a cap. Under it a
     full body of cloth (the "under" shell, darker, which is all that shows in
     the creases between passes) standing well above the skull and peaking at
     the front; on it, the passes themselves: ribbons each laid a little
     proud of the one below (upper passes overlap lower ones like shingles),
     rising from the nape to the forehead, alternately crossing left and
     right across the front so they meet in the front V, and the last end
     run diagonally up the left side and tucked in. Each pass has a rounded,
     heavier lower edge (the fold) and a thin upper edge that runs under the
     next pass, so the shading reads as cloth. It sits low on the forehead
     and over the tops of the ears. */
  function buildTurban(lod, form) {
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 56, 24);
    const B = band([[0, 0.468], [1.0, 0.44], [1.6, 0.372], [2.3, 0.27], [PI, 0.22]]);
    // the cloth body's outer surface, as a radius from HC along (a, t)
    const bodyR = (a, t, R) => R + 0.02 + 0.046 * sm01(t * 1.3)
      + 0.036 * Math.pow(Math.max(0, Math.cos(a)), 1.5) * sm01((t - 0.1) * 2.2) * (1 - sm01((t - 0.72) * 3.5));
    const G = crownGrid(H, { seg, rowsT: Q(lod, linRows(14), linRows(6)), band: B, radial: (a, t, d, R) => bodyR(a, t, R) });
    addGrid(P("under"), G, true, HINT_OUT);
    lipUnder(P("under"), H, G, 0.0012);
    // a point on (or `off` proud of) the cloth body at azimuth a, row t
    const ebA = (a) => H.bandE(a, B(a));
    const eb = []; for (let i = 0; i < seg; i++) eb.push(ebA(i / seg * TAU));
    const at = (a, e0, t, off) => {
      t = cl01(t);
      const d = H.dirAE(a, e0 + (PI / 2 - 0.002 - e0) * t), r = bodyR(a, t, H.hitDir(d)) + off;
      return [HC[0] + d[0] * r, HC[1] + d[1] * r, HC[2] + d[2] * r];
    };
    // a pass's cross-section: heavy rounded fold below (u = -1), thin above;
    // both edges run just under the body so no raw edge ever shows
    const prof = (u, lift) => -0.003 + (0.0105 + lift) * Math.pow(Math.max(0, 1 - u * u), 0.5) * (1 - 0.45 * u);
    const NF = Q(lod, 7, 4), dc = Q(lod, 0.1, 0.17), wt = Q(lod, 0.075, 0.1);
    const across = Q(lod, [-1, -0.8, -0.45, 0, 0.5, 1], [-1, -0.3, 1]);
    for (let k = 0; k < NF; k++) {
      const sg = k % 2 ? -1 : 1, c0 = 0.1 + k * dc;
      // the centre line: level with the band, a touch higher over the brow,
      // and across the front it climbs to one side (alternating), so
      // neighbouring passes cross in an X and stack into the front V
      const tc = (a) => c0 + 0.06 * Math.cos(a) + sg * 0.28 * Math.sin(a) * Math.exp(-(a / 0.9) * (a / 0.9));
      const Gk = across.map((u) => {
        const row = [];
        for (let i = 0; i < seg; i++) {
          const a = wrapA(i / seg * TAU);
          row.push(at(a, eb[i], Math.min(0.93, Math.max(0.004, tc(a) + u * wt)), prof(u, k * 0.0022)));
        }
        return row;
      });
      addGrid(P("main"), Gk, true, HINT_OUT);
    }
    if (!lod) {
      // the tucked end: the last pass leaves the wrap on the left, runs up
      // across the others and is pushed in under them
      const cols = 10, T = [];
      for (const u of [-1, -0.4, 0.3, 1]) {
        const row = [];
        for (let s = 0; s < cols; s++) {
          const v = s / (cols - 1), a = lerp(-0.55, -1.75, v), t0 = lerp(0.42, 0.8, v);
          const w = 0.06 * lerp(1, 0.35, v), fade = Math.pow(Math.sin(PI * lerp(0.06, 1, v)), 0.6);
          row.push(at(a, ebA(a), t0 + u * w, -0.003 + (prof(u, NF * 0.0022) + 0.006) * fade));
        }
        T.push(row);
      }
      addGrid(P("main"), T, false, HINT_OUT);
    }
    return { P, cover: { band: B, room: () => HA + 0.01 } };
  }

  function buildShemagh(lod, form, v) {
    // the wrap over the crown, cloth hanging beside the face and down the
    // back of the neck; the agal cord when there is an accent; a face cloth
    // when v === "veil"
    const H = Head(form, { ears: true }), P = parts(), seg = Q(lod, 48, 24);
    const B = band([[0, 0.492], [1.2, 0.445], [1.57, 0.41], [PI, 0.37]]);
    const G = crownGrid(H, {
      seg, rowsT: Q(lod, linRows(10), linRows(4)), band: B,
      radial(a, t, d, R) {
        return R + 0.02 + 0.016 * sm01(t) + (lod ? 0 : 0.005 * Math.sin(7 * a + 11 * t) * sm01(t * 4) * (1 - t));
      },
    });
    addGrid(P("main"), G, true, HINT_OUT);
    lipUnder(P("main"), H, G, 0.0012);
    // the drape: from the band at the temples round the back, hanging
    const Hc = Head(form, { ears: true, neck: true });
    const i0 = Math.round(1.12 / TAU * seg), n = seg - 2 * i0 + 1;
    const rows = Q(lod, 6, 3), M = [];
    for (let j = 0; j < rows; j++) {
      const vv = j / (rows - 1), row = [];
      for (let k = 0; k < n; k++) {
        const i = (i0 + k) % seg, a = i / seg * TAU, top = G[0][i];
        // (a square of cloth folded corner to corner: it hangs in a point behind,
        // in folds; cut straight across it was a board)
        const bk = Math.max(0, -Math.cos(a)), yb = lerp(0.075, -0.150, bk * bk) + 0.012 * Math.sin(5 * a);
        const y = lerp(top[1] + 0.01, yb, vv);
        const r0 = Math.hypot(top[0], top[2]) + 0.004;
        let r = lerp(r0, r0 + 0.03 + 0.025 * Math.max(0, -Math.cos(a)), vv) + (lod ? 0 : 0.016 * Math.sin(9 * a) * vv);
        r = Math.max(r, Hc.ring(a, y) + 0.016);
        row.push([Math.sin(a) * r, y, Math.cos(a) * r]);
      }
      M.push(row);
    }
    slab(P, M, false, 0.008, (i, j, p) => [p[0], 0, p[2]], { top: "main", bottom: "under", edge: "main" });
    if (v === "agal") {
      for (const dy of [0.02, 0.05]) {
        const pts = [], nr = [];
        for (let i = 0; i < seg; i++) {
          const a = i / seg * TAU, row = G[2][i], nn = V.norm(V.sub(row, HC));
          pts.push(V.add(row, [0, dy, 0])); nr.push(nn);
        }
        tube(P("trim"), pts, nr, 0.02, 0.016, true, 6);
      }
    }
    if (v === "veil") {
      const Hf = Head(form, { nose: true, neck: true }), cols = Q(lod, 17, 9), vr = Q(lod, 6, 3), F = [];
      for (let j = 0; j < vr; j++) {
        const row = [];
        for (let i = 0; i < cols; i++) {
          // (over the bridge of the nose, down past the chin, up to where it is tucked in at the side)
          const u = i / (cols - 1) * 2 - 1, a = u * 1.45, t = j / (vr - 1), y = lerp(0.275 - 0.03 * u * u, -0.075 + 0.16 * u * u, t);
          const r = Math.max(Hf.ring(a, y), 0.17) + 0.02 + 0.014 * t + (lod ? 0 : 0.006 * Math.sin(8 * u + 5 * t));
          row.push([Math.sin(a) * r, y, Math.cos(a) * r]);
        }
        F.push(row);
      }
      slab(P, F, false, 0.007, (i, j, p) => [p[0], 0, p[2]], { top: "main", bottom: "under", edge: "main" });
      // and once round the neck with what is left of it
      const pts = [], nr = [], nn = Q(lod, 20, 10);
      for (let i = 0; i < nn; i++) { const a = i / nn * TAU, y = -0.085 - 0.020 * Math.cos(a) + 0.008 * Math.sin(3 * a), r = Math.max(Hf.ring(a, y), 0.15) + 0.042; pts.push([Math.sin(a) * r, y, Math.cos(a) * r]); nr.push([Math.sin(a), 0, Math.cos(a)]); }
      tube(P("main"), pts, nr, 0.085, 0.060, true, Q(lod, 7, 5));
    }
    // the drape hangs over the sides and the nape: the hair there goes under it
    return { P, cover: { band: band([[0, 0.492], [0.95, 0.44], [1.2, 0.12], [PI, -0.02]]), rim: B, room: () => HA_HAIR + 0.004, hideBeard: v === "veil" } };
  }

  function buildHijab(lod, form) {
    // one shell round the whole head from the face opening back, over the
    // ears and under the chin, flaring over the neck onto the shoulders
    const F = formOf(form), P = parts();
    const C2 = [0, 0.25, -0.02];
    const sdf = (x, y, z) => {
      let d = skullSdf(F, x, y, z);
      d = smin(d, earSdf(F, x, y, z), 0.03);
      d = Math.min(d, neckSdf(F, x, y, z)) - 0.022;
      // the drape volume under the jaw, flaring to the shoulders
      const ry = 0.2 + Math.max(0, 0.06 - y) * 0.9;
      const cone = Math.max(Math.hypot(x, (z + 0.02) * 1.05) - ry, y - 0.06, -0.12 - y);
      return smin(d, cone, 0.05);
    };
    const cast = (d) => {
      const at = (m) => sdf(C2[0] + d[0] * m, C2[1] + d[1] * m, C2[2] + d[2] * m);
      let lo = 0, hi = 0.9, gl = 0, gh = 0; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2, g = at(m); if (g < 0) { lo = m; gl = g; } else { hi = m; gh = g; } }
      return through(at, lo, hi, gl || at(lo), gh || at(hi));
    };
    const dirTP = (th, ph) => [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    const pt = (th, ph) => { const d = dirTP(th, ph), t = cast(d); return [C2[0] + d[0] * t, C2[1] + d[1] * t, C2[2] + d[2] * t]; };
    const inOpen = (p) => p[2] > 0 && (p[0] / 0.228) ** 2 + ((p[1] - 0.285) / 0.265) ** 2 < 1;
    const seg = Q(lod, 44, 22), rows = Q(lod, 16, 7), G = [];
    const th0 = [];
    for (let i = 0; i < seg; i++) {
      const ph = i / seg * TAU;
      let lo = 0.01, hi = PI / 2 + 0.3;
      for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (inOpen(pt(m, ph))) lo = m; else hi = m; }
      th0.push(hi);
    }
    for (let j = 0; j <= rows; j++) {
      const row = [];
      for (let i = 0; i < seg; i++) {
        const ph = i / seg * TAU, th = lerp(th0[i], PI - 0.002, j / rows);
        let p = pt(th, ph);
        // the hem: anything under the drape's bottom edge folds onto it
        if (p[1] < -0.115) { const r = 0.2 + 0.18 * 0.9, h = Math.atan2(p[0], p[2] + 0.02); p = [Math.sin(h) * r, -0.115, Math.cos(h) * r / 1.05 - 0.02]; }
        row.push(p);
      }
      G.push(row);
    }
    addGrid(P("main"), G, true, outFrom(C2));
    // the tucked edge round the face
    const H = Head(form, { ears: true, neck: true });
    addGrid(P("under"), [G[0], G[0].map((p) => H.project(p, 0.002).p)], true, () => [0, 0, 1]);
    return { P, cover: { hide: true, hideBeard: true } };
  }

  // a knitted mask: the whole head and throat in one tube of wool, a slot for the eyes
  function* buildBalaclava(lod, form) {
    const F = formOf(form), P = parts(), C2 = [0, 0.27, -0.01];
    const sdf = (x, y, z) => { let d = smin(skullSdf(F, x, y, z), earSdf(F, x, y, z), 0.04); d = smin(d, noseSdf(F, x, y, z), 0.05); return smin(d, neckSdf(F, x, y, z), 0.05) - 0.014; };
    const cast = (d) => {
      const at = (m) => sdf(C2[0] + d[0] * m, C2[1] + d[1] * m, C2[2] + d[2] * m);
      let lo = 0, hi = 0.03, gl = -1, gh = at(hi); while (hi < 0.7 && gh < 0) { lo = hi; gl = gh; hi += 0.03; gh = at(hi); }
      return gh < 0 ? hi : through(at, lo, hi, gl, gh);
    };
    const pt = (th, ph) => { const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)], t = cast(d); return [C2[0] + d[0] * t, C2[1] + d[1] * t, C2[2] + d[2] * t]; };
    // the slot: brow to the bridge of the nose, corner to corner of the eyes
    const inOpen = (p) => p[2] > 0 && Math.pow(Math.abs(p[0]) / 0.215, 2.6) + Math.pow(Math.abs(p[1] - 0.312) / 0.058, 2.6) < 1;
    const seg = Q(lod, 48, 24), rows = Q(lod, 16, 8), G = [], th0 = [];
    for (let i = 0; i < seg; i++) { if (i % 4 === 0) yield; const ph = i / seg * TAU; let lo = 0.0, hi = PI / 2 + 0.3; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (inOpen(pt(m, ph))) lo = m; else hi = m; } th0.push(hi); }
    for (let j = 0; j <= rows; j++) { yield; const row = []; for (let i = 0; i < seg; i++) { const ph = i / seg * TAU, p = pt(lerp(th0[i], PI - 0.002, j / rows), ph), w = j === 0 ? 0.010 : j === 1 ? 0.018 : 0; row.push([C2[0] + (p[0] - C2[0]) * (1 + w), C2[1] + (p[1] - C2[1]) * (1 + w), C2[2] + (p[2] - C2[2]) * (1 + w)]); } G.push(row); }
    addGrid(P("main"), G, true, outFrom(C2));
    const H = Head(form, { ears: true, neck: true }); addGrid(P("inside"), [G[0], G[0].map((p) => H.project(p, 0.002).p)], true, () => [0, 0, 1]);
    return { P, cover: { hide: true, hideBeard: true } };
  }

  /* ---- A HOOD, UP ------------------------------------------------------
     The hood of a coat pulled over the head: one bag of cloth from the
     shoulders over the crown, its rim standing out in front of the face and
     hanging at the brow, so the face is at the end of a short tunnel. The
     inside is lined back to the skin, dark. Hair is in it; a beard is not. */
  function* buildHood(lod, form, v) {
    const F = formOf(form), P = parts(), C2 = [0, 0.27, -0.03];
    const sdf = (x, y, z) => {
      let d = smin(skullSdf(F, x, y, z), earSdf(F, x, y, z), 0.05) - 0.034;
      // pulled forward: the same head again, a hand's breadth further out and
      // lower, so the line runs from the crown down and hangs over the brow (at
      // one height with the skull it was a lid, flat from front to back)
      d = smin(d, skullSdf(F, x * 1.02, y + 0.085, z - 0.140) - 0.030, 0.11);
      // round over the crown, the slack of it behind
      const px = x / 0.27, py = (y - 0.40) / 0.285, pz = (z + 0.075) / 0.330;
      d = smin(d, (Math.sqrt(px * px + py * py + pz * pz) - 1) * 0.27, 0.07);
      // down past the ears and the nape in one line: cloth does not go in under a
      // jaw (and a ray from the middle must leave it once, or the sheet tears)
      return smin(d, Math.max(Math.hypot(x, (z + 0.040) * 0.90) - lerp(0.262, 0.302, sm01(y / 0.26)) + 0.060 * sm01((0.10 - y) / 0.16) * sm01((z + 0.02) / 0.10), y - 0.36, -0.07 - y), 0.05);
    };
    // the FIRST way out (a skull's field is only true near the skull: far off it
    // dips below nothing again, and halving the whole ray found that as well)
    const cast = (d) => {
      const at = (m) => sdf(C2[0] + d[0] * m, C2[1] + d[1] * m, C2[2] + d[2] * m);
      let lo = 0, hi = 0.03, gl = -1, gh = at(hi); while (hi < 0.95 && gh < 0) { lo = hi; gl = gh; hi += 0.03; gh = at(hi); }
      return gh < 0 ? hi : through(at, lo, hi, gl, gh);
    };
    const pt = (th, ph) => { const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)], t = cast(d); return [C2[0] + d[0] * t, C2[1] + d[1] * t, C2[2] + d[2] * t]; };
    // the opening: narrow at the chin, its top edge hanging at the brow
    const inOpen = (p) => { const y = p[1] - 0.185, r = y > 0 ? 0.190 : 0.225; return p[2] > 0 && (p[0] / 0.205) ** 2 + (y / r) ** 2 < 1; };
    const seg = Q(lod, 44, 22), rows = Q(lod, 15, 7), G = [];
    const th0 = [];
    for (let i = 0; i < seg; i++) {
      if (i % 4 === 0) yield;
      const ph = i / seg * TAU;
      let lo = 0.01, hi = PI / 2 + 0.3;
      for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (inOpen(pt(m, ph))) lo = m; else hi = m; }
      th0.push(hi);
    }
    for (let j = 0; j <= rows; j++) {
      yield;
      const row = [];
      for (let i = 0; i < seg; i++) {
        const ph = i / seg * TAU, t = j / rows;
        let p = pt(lerp(th0[i], PI - 0.002, t), ph);
        // (it hangs in folds from the crown, and the rim is rolled)
        const w = 1 + 0.018 * Math.sin(ph * 11 + 2 * Math.sin(ph * 3)) * sm01(t * 3) * (1 - sm01((t - 0.75) * 4)) + (j === 0 ? 0.012 : j === 1 ? 0.020 : 0);
        p = [C2[0] + (p[0] - C2[0]) * w, C2[1] + (p[1] - C2[1]) * w, C2[2] + (p[2] - C2[2]) * w];
        row.push(p);
      }
      G.push(row);
    }
    yield;
    addGrid(P("main"), G, true, outFrom(C2));
    // and the yoke it is sewn to, out over the shoulders and hanging in folds:
    // its own sheet, from inside the bag (under the opening in front) down
    const Y = [], cols = Q(lod, 36, 18);
    for (let j = 0; j <= 5; j++) {
      const t = j / 5, row = [];
      for (let i = 0; i < cols; i++) {
        const a = i / cols * TAU, c = Math.cos(a), y0 = lerp(0.075, -0.045, sm01(c * 0.8 + 0.4)), y = lerp(y0, -0.190 - 0.008 * Math.sin(a * 5) * t, t), r = lerp(0.250, 0.425, Math.pow(t, 1.5)) + 0.007 * Math.sin(a * 9 + 1) * t;
        row.push([Math.sin(a) * r, y, c * r * 0.98 - 0.030]);
      }
      Y.push(row);
    }
    addGrid(P("main"), Y, true, (i, j, p) => [p[0], 0.3, p[2]]);
    const H = Head(form, { ears: true, neck: true }), rim = G[0], back = rim.map((p) => H.project([p[0] * 0.96, p[1], p[2] - 0.10], 0.002).p);
    addGrid(P("inside"), [rim, rim.map((p, i) => V.lerp(p, back[i], 0.45)), back], true, (i, j, p) => [-p[0], 0.27 - p[1], 0.10]);
    if (v === "mask") faceRag(P, form, lod);
    return { P, cover: { hide: true, hideBeard: v === "mask" } };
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
  /* THE GALEA: a legionary's iron helmet (the Imperial Gallic pattern). A bowl low on the
     nape, a brass bar across the brow against a downward cut, a wide neck guard, the ears
     free, and a hinged guard on each cheek that leaves the eyes and the mouth. "crest": a
     centurion's, a brush of red horsehair from ear to ear. */
  const GALEA_RIM = band([[0, 0.456], [0.5, 0.452], [0.95, 0.424], [1.25, 0.384], [1.57, 0.362], [1.9, 0.322], [2.3, 0.240], [PI, 0.204]]);
  function* buildGalea(lod, form, v) {
    const H = Head(form, { ears: true }), Hs = Head(form, { neck: true, ears: true }), P = parts(), seg = Q(lod, 40, 20);
    H.form = form;
    const shellR = (a, t, d, R) => domeCrown(d, R, t, 0.044, 0.040, 0.396, 0.402, 0.418, 0.024, -0.014, 0.24);
    const at = (a, up, extra) => { const e0 = H.bandE(a, GALEA_RIM(a) + up), d = H.dirAE(a, e0), r = shellR(a, up * 1.6, d, H.hitDir(d)) + (extra || 0); return { p: [HC[0] + d[0] * r, HC[1] + d[1] * r, HC[2] + d[2] * r], n: d }; };
    const G = yield* crownSteps(H, { seg, rowsT: Q(lod, [0, 0.05, 0.12, 0.24, 0.38, 0.52, 0.66, 0.8, 1], [0, 0.12, 0.45, 1]), band: GALEA_RIM, radial: shellR });
    addGrid(P("main"), G, true, HINT_OUT);
    lipUnder(P("trim"), H, G, 0.0045);
    yield;
    // the bar across the brow, and a boss at each temple
    const n = Q(lod, 16, 8), bp = [], bn = [];
    for (let i = 0; i <= n; i++) { const q = at((i / n * 2 - 1) * 1.22, 0.034, 0.002); bp.push(q.p); bn.push(q.n); }
    tube(P("metal"), bp, bn, 0.034, 0.030, false, lod ? 4 : 6);
    if (!lod) for (const s of [-1, 1]) for (const [a, y, r] of [[1.42, 0.075, 0.021], [2.05, 0.10, 0.017], [0.55, 0.12, 0.017]]) { const q = at(s * a, y, 0); ellipsoidPart(P("metal"), q.p, q.n, [0, 1, 0], r, r, 0.010, 8); }
    // the neck guard: a shelf of iron round the back, a little down
    const cols = Q(lod, 15, 9), NG = [[], [], []];
    for (let i = 0; i < cols; i++) {
      const u = i / (cols - 1), a = lerp(1.80, TAU - 1.80, u), q = at(a, 0.006, -0.004).p, f = Math.pow(Math.max(0, Math.sin(PI * u)), 0.55);
      for (let j = 0; j < 3; j++) { const w = 0.135 * f * j / 2; NG[j].push([q[0] + Math.sin(a) * w, q[1] - 0.006 - 0.036 * f * Math.pow(j / 2, 1.5), q[2] + Math.cos(a) * w]); }
    }
    slab(P, NG, false, 0.008, () => [0, 1, 0], { top: "main", bottom: "main", edge: "metal" });
    yield;
    // the cheek guards: wide at the hinge, scooped for the eye and the mouth, to the point of the jaw
    const cut = lod ? [[0.445, 1.12, 0.27], [0.20, 1.04, 0.28], [0.065, 0.84, 0.22]] : [[0.445, 1.12, 0.27], [0.375, 1.08, 0.29], [0.30, 1.07, 0.29], [0.225, 0.98, 0.34], [0.16, 1.00, 0.29], [0.105, 0.90, 0.31], [0.060, 0.80, 0.20]];
    for (const s of [-1, 1]) {
      const M = cut.map(([y, c, h]) => { const r = []; for (let i = 0; i < 5; i++) { const a = s * (c + h * (i / 2 - 1)); r.push(Hs.project([Math.sin(a) * 0.34, y, Math.cos(a) * 0.34], 0.016).p); } return r; });
      slab(P, M, false, 0.007, (i, j, p) => [p[0], 0, p[2]], { top: "main", bottom: "trim", edge: "metal" });
    }
    if (v === "crest") {
      const m = Q(lod, 22, 10), C = [[], [], []];
      for (let i = 0; i <= m; i++) {
        const g = (i / m * 2 - 1) * 1.28, d = V.norm([Math.sin(g), Math.cos(g), -0.06]), r = shellR(0, 1, d, H.hitDir(d)), h = 0.165 * Math.pow(Math.max(0.05, Math.cos(g * 1.08)), 0.35);
        for (let j = 0; j < 3; j++) C[j].push(V.add(HC, V.mul(d, r + 0.022 + h * j / 2 + (j === 2 && i & 1 ? 0.007 : 0))));
      }
      slab(P, C, false, (i, j) => (j === 2 ? 0.080 : 0.058), () => [0, 0, 1], { top: "accent", bottom: "accent", edge: "accent" });
      tube(P("metal"), C[0].map((p) => V.lerp(p, HC, 0.03)), C[0].map((p) => V.norm(V.sub(p, HC))), 0.040, 0.014, false, 4);
    }
    return { P, cover: { band: GALEA_RIM, room: () => HA + 0.02 } };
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
      return (CACHE[key] = { kind: k, geos: geos, cover: bare.cover });
    }
    coarseOf(yield* bodyMapSteps(f, bg));
    yield;
    let out = BUILDERS[k](lod ? 1 : 0, f, variant || "");
    if (typeof out.next === "function") out = yield* out;          // (the big ones pause inside)
    yield;
    const cut = STRAPPED[k] && out.P.map.strap, strap = cut && cut.p.length ? { p: cut.p.slice(), uv: cut.uv.slice(), ix: cut.ix.slice() } : null;      // (as it was cut, for whoever has a beard)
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

  /* ---- MATERIALS: shared PBR + procedural surface micro-textures (CBZ_LOOK) ---
     Every hat & helmet material carries CBZ.lookMat so authored blacks (riot /
     moto shells, patent cap peaks) and vivid colours (hard hats, caps) never
     wash out to pale grey/cream. Tiny cached 128x128 procedural bump/albedo
     textures give cloth, wool felt, chunky knit, woven straw, satin and matte
     composite helmets real tactile surface breakup while staying 100% poolable. */
  function shade(hex, k) {
    const r = Math.round(((hex >> 16) & 255) * k), g = Math.round(((hex >> 8) & 255) * k), b = Math.round((hex & 255) * k);
    return (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
  }
  const _surfTex = Object.create(null);
  function surfTex(name) {
    if (!name) return null;
    if (name in _surfTex) return _surfTex[name];
    if (typeof document === "undefined" || !document.createElement) return (_surfTex[name] = null);
    const sz = 128;
    const cv = document.createElement("canvas");
    cv.width = sz; cv.height = sz;
    const ctx = cv.getContext && cv.getContext("2d");
    if (!ctx) return (_surfTex[name] = null);
    const img = ctx.createImageData(sz, sz), d = img.data;
    const hash = (x, y) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
    for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
      let v = 128;
      if (name === "twill") {
        const diag = ((x + y) & 7) < 4 ? 1 : -1;
        const warp = Math.sin(x * 1.57) * 0.4 + Math.sin(y * 1.57) * 0.4;
        v = 128 + diag * 16 + warp * 12 + (hash(x, y) - 0.5) * 18;
      } else if (name === "felt") {
        const n1 = hash(x, y), n2 = hash((x >> 1) + 17, (y >> 1) + 31);
        v = 128 + (n1 - 0.5) * 54 + (n2 - 0.5) * 38;
      } else if (name === "knit") {
        // Pronounced vertical ribbed knit with V-stitch grain
        const col = (x % 8) / 8;
        const rib = Math.cos(col * TAU) * 44;
        const vy = (y + Math.abs(col - 0.5) * 8) % 6;
        const stitch = Math.sin(vy / 6 * TAU) * 20;
        v = 128 + rib + stitch + (hash(x, y) - 0.5) * 18;
      } else if (name === "straw") {
        // Braided horizontal straw plaits
        const row = y % 8;
        const braid = Math.sin(row / 8 * PI) * 34;
        const plait = Math.cos((x + (y >> 3) * 5) / 10 * TAU) * 22;
        v = 128 + braid + plait + (hash(x, y) - 0.5) * 16;
      } else if (name === "composite") {
        // Matte ballistic Kevlar/aramid fine pebble stipple
        const n1 = hash(x, y), n2 = hash((x >> 1) + 5, (y >> 1) + 9);
        v = 128 + (n1 - 0.5) * 46 + (n2 - 0.5) * 30;
      } else if (name === "satin") {
        const weave = Math.sin(x * 1.2) * 8 + Math.cos(y * 2.4) * 6;
        v = 128 + weave + (hash(x, y) - 0.5) * 10;
      } else if (name === "leather") {
        const cx = (x >> 2), cy = (y >> 2);
        const cell = hash(cx * 3 + 7, cy * 5 + 11);
        v = 128 + (cell - 0.5) * 36 + (hash(x, y) - 0.5) * 22;
      }
      const c = Math.max(0, Math.min(255, v | 0));
      const idx = (y * sz + x) * 4;
      d[idx] = d[idx + 1] = d[idx + 2] = c; d[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const rep = name === "knit" ? [10, 5] : name === "straw" ? [8, 5] : name === "composite" ? [8, 6] : [7, 4];
    tex.repeat.set(rep[0], rep[1]);
    tex.needsUpdate = true;
    return (_surfTex[name] = tex);
  }
  // Subtle micro-weave albedo modulation texture so cloth hats aren't flat single-RGB fills
  const _albedoTex = Object.create(null);
  function albedoTex(name) {
    if (!name || name === "satin" || name === "leather") return null;
    if (name in _albedoTex) return _albedoTex[name];
    if (typeof document === "undefined" || !document.createElement) return (_albedoTex[name] = null);
    const sz = 128;
    const cv = document.createElement("canvas");
    cv.width = sz; cv.height = sz;
    const ctx = cv.getContext && cv.getContext("2d");
    if (!ctx) return (_albedoTex[name] = null);
    const img = ctx.createImageData(sz, sz), d = img.data;
    const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
      let v = 244;
      if (name === "twill") {
        const diag = ((x + y) & 7) < 4 ? 5 : -5;
        v = 242 + diag + (hash(x, y) - 0.5) * 14;
      } else if (name === "felt") {
        v = 240 + (hash(x, y) - 0.5) * 20 + (hash((x >> 1) + 9, (y >> 1) + 13) - 0.5) * 14;
      } else if (name === "knit") {
        const col = (x % 8) / 8;
        v = 236 + Math.cos(col * TAU) * 18 + (hash(x, y) - 0.5) * 12;
      } else if (name === "straw") {
        const row = y % 8;
        const plait = Math.cos((x + (y >> 3) * 5) / 10 * TAU) * 14;
        v = 236 + Math.sin(row / 8 * PI) * 14 + plait + (hash(x, y) - 0.5) * 12;
      } else if (name === "composite") {
        v = 244 + (hash(x, y) - 0.5) * 16;
      }
      const c = Math.max(195, Math.min(255, v | 0));
      const idx = (y * sz + x) * 4;
      d[idx] = d[idx + 1] = d[idx + 2] = c; d[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const rep = name === "knit" ? [10, 5] : name === "straw" ? [8, 5] : name === "composite" ? [8, 6] : [7, 4];
    tex.repeat.set(rep[0], rep[1]);
    tex.needsUpdate = true;
    return (_albedoTex[name] = tex);
  }
  const _hwMatCache = new Map();
  function hwMat(hex, opts, fused) {
    opts = opts || {};
    const r = opts.rough != null ? opts.rough : 0.90;
    const mt = opts.metal != null ? opts.metal : 0.02;
    const sf = opts.surf || "";
    const bs = opts.bump != null ? opts.bump : 0.008;
    const envI = opts.envI != null ? opts.envI : (r < 0.35 ? 0.95 : 0.45);
    const k = hex + "|" + r + "|" + mt + "|" + sf + "|" + bs + "|" + envI + (fused ? "|f" : "");
    let m = _hwMatCache.get(k);
    if (m) return m;
    const bm = sf ? surfTex(sf) : null;
    const am = sf ? albedoTex(sf) : null;
    m = new THREE.MeshStandardMaterial({
      color: hex,
      roughness: r,
      metalness: mt,
      bumpMap: bm || null,
      bumpScale: bm ? bs : 0,
      map: am || null,
      envMap: CBZ.ENV || null,
      envMapIntensity: envI,
    });
    if (fused) m.vertexColors = true;
    if (CBZ.lookMat) CBZ.lookMat(m);
    m._shared = true;
    m._cbzPbr = true;
    if (CBZ.pbrTwins) CBZ.pbrTwins.push(m);
    _hwMatCache.set(k, m);
    return m;
  }
  const cm = (hex, o) => (CBZ.cmat ? (CBZ.bodyMat || CBZ.cmat)(hex, o) : new THREE.MeshLambertMaterial({ color: hex }));
  const SURF_OF = {
    ballcap:   { surf: "twill", rough: 0.91, metal: 0.01, bump: 0.009 },
    peaked:    { surf: "twill", rough: 0.88, metal: 0.02, bump: 0.008 },
    milcap:    { surf: "twill", rough: 0.92, metal: 0.01, bump: 0.010 },
    bucket:    { surf: "twill", rough: 0.92, metal: 0.01, bump: 0.010 },
    bandana:   { surf: "twill", rough: 0.91, metal: 0.01, bump: 0.009 },
    headband:  { surf: "twill", rough: 0.91, metal: 0.01, bump: 0.009 },
    turban:    { surf: "twill", rough: 0.90, metal: 0.01, bump: 0.010 },
    shemagh:   { surf: "twill", rough: 0.92, metal: 0.01, bump: 0.011 },
    hijab:     { surf: "twill", rough: 0.88, metal: 0.01, bump: 0.007 },
    hood:      { surf: "twill", rough: 0.95, metal: 0.00, bump: 0.012 },
    toque:     { surf: "twill", rough: 0.93, metal: 0.00, bump: 0.006 },
    firehat:   { surf: "leather", rough: 0.42, metal: 0.05, bump: 0.005, envI: 0.7 },
    tophat:    { surf: "satin", rough: 0.38, metal: 0.04, bump: 0.003, envI: 0.75 },
    plume:     { surf: "satin", rough: 0.60, metal: 0.02, bump: 0.004, envI: 0.55 },
    balaclava: { surf: "knit",  rough: 0.96, metal: 0.00, bump: 0.018 },
    fedora:    { surf: "felt",  rough: 0.95, metal: 0.00, bump: 0.012 },
    trilby:    { surf: "felt",  rough: 0.95, metal: 0.00, bump: 0.012 },
    cowboy:    { surf: "felt",  rough: 0.94, metal: 0.00, bump: 0.013 },
    campaign:  { surf: "felt",  rough: 0.94, metal: 0.00, bump: 0.012 },
    beret:     { surf: "felt",  rough: 0.95, metal: 0.00, bump: 0.012 },
    beanie:    { surf: "knit",  rough: 0.96, metal: 0.00, bump: 0.020 },
    sun:       { surf: "straw", rough: 0.92, metal: 0.00, bump: 0.016 },
    straw:     { surf: "straw", rough: 0.92, metal: 0.00, bump: 0.016 },
    trapper:   { surf: "felt",  rough: 0.96, metal: 0.00, bump: 0.014 },
    flatcap:   { surf: "twill", rough: 0.94, metal: 0.00, bump: 0.012 },
    cornrows:  { surf: "knit",  rough: 0.80, metal: 0.00, bump: 0.020 },
    kerchief:  { surf: "twill", rough: 0.92, metal: 0.00, bump: 0.008 },
    durag:     { surf: "satin", rough: 0.42, metal: 0.06, bump: 0.004, envI: 0.72 },
    ballistic: { surf: "composite", rough: 0.78, metal: 0.04, bump: 0.009 },
    pasgt:     { surf: "composite", rough: 0.80, metal: 0.04, bump: 0.009 },
    b6b47:     { surf: "twill", rough: 0.90, metal: 0.02, bump: 0.010 },
    galea:     { surf: null, rough: 0.38, metal: 0.70, bump: 0, envI: 0.95 },
    hardhat:   { surf: null, rough: 0.24, metal: 0.04, bump: 0, envI: 0.95 },
    riot:      { surf: null, rough: 0.28, metal: 0.06, bump: 0, envI: 0.95 },
    moto:      { surf: null, rough: 0.18, metal: 0.08, bump: 0, envI: 1.05 },
    race:      { surf: null, rough: 0.16, metal: 0.10, bump: 0, envI: 1.10 },
    jockey:    { surf: "satin", rough: 0.44, metal: 0.02, bump: 0.003, envI: 0.55 },
  };
  const DEFAULTS = {
    galea: [0x9aa1a8, 0xb3261e],
    ballcap: [0x22262e], peaked: [0x1b2233, 0x0e0f12], milcap: [0x44503a], fedora: [0x3b3a38, 0x151414], trilby: [0x5a5550, 0x1b1a19],
    cowboy: [0x8a6a44, 0x3a2615], bucket: [0x6b7152], sun: [0xe6d3a3, 0x3a2e24], campaign: [0x8a7752, 0x4a3218], hardhat: [0xe8c020],
    jockey: [0xb3202a, 0xeeeae0], straw: [0xd6bd84, 0x3a2615], trapper: [0x4a3a2a, 0x9a8260], flatcap: [0x4a463e], kerchief: [0x7a2f35], cornrows: [0x17120f],
    beanie: [0x2a2d33], beret: [0x6a1a1e], durag: [0x121316], bandana: [0xa0282a], headband: [0xa0282a], turban: [0x1f3a6b],
    shemagh: [0xd9d2c0, 0x121212], hijab: [0x2b2d3a], hood: [0x2f3136], balaclava: [0x17181b], toque: [0xf4f2ec], firehat: [0x17181a, 0xd9b24a], tophat: [0x141518, 0x7a1b2c], plume: [0xd9b24a, 0xf0ece2], ballistic: [0x4a4d3a], pasgt: [0x4c5236], b6b47: [0x55593f, 0x3b3d2e], riot: [0x14161b], moto: [0x121417, 0xc02828], race: [0xe8e8e8, 0xc41e1e],
  };
  function roleMat(kind, role, color, accent) {
    const def = DEFAULTS[kind] || [0x333333];
    const main = color != null ? color : def[0];
    const acc = accent != null ? accent : (def[1] != null ? def[1] : shade(main, 0.55));
    const sf = SURF_OF[kind] || { surf: "twill", rough: 0.90, metal: 0.01, bump: 0.008 };
    switch (role) {
      case "main": return hwMat(main, sf);
      case "under": return hwMat(shade(main, 0.68), { surf: sf.surf || "twill", rough: Math.min(0.96, sf.rough + 0.08), metal: 0.01, bump: sf.bump || 0.007 });
      case "inside": return hwMat(shade(main, 0.30), sf);                              // (the inside of a hood: no light gets there)
      case "accent": return hwMat(acc, kind === "cowboy" || kind === "straw" || kind === "campaign" ? { surf: "leather", rough: 0.58, metal: 0.04, bump: 0.006 } : kind === "galea" ? { surf: "knit", rough: 0.96, metal: 0, bump: 0.02 } : sf);      // (its crest is hair, not iron)
      case "accent2": return visorMat("iridium");                                     // an iridium race visor
      case "trim": return hwMat(kind === "shemagh" ? acc : 0x131518, { surf: "leather", rough: 0.56, metal: 0.04, bump: 0.006 });
      case "hard": return hwMat(0x1a1c20, { surf: null, rough: 0.56, metal: 0.10, bump: 0, envI: 0.65 });
      case "strap": return hwMat(0x1a1c1e, { surf: "twill", rough: 0.88, metal: 0.02, bump: 0.007 });
      case "metal": return hwMat(0xd4ad4a, { surf: null, rough: 0.28, metal: 0.82, bump: 0, envI: 1.1 });
      case "peak": return hwMat(0x0b0c10, { surf: null, rough: 0.14, metal: 0.10, bump: 0, envI: 1.1 });
      case "smoke": return visorMat("smoke");
      case "clear": return clearMat();
      case "tail": return hwMat(main, sf);
      case "stain": return hwMat(shade(main, 0.76), sf);
      case "lamp": return hwMat(0xf4efd2, { surf: null, rough: 0.12, metal: 0.05, bump: 0, envI: 1.1 });
    }
    return hwMat(main, sf);
  }
  const SILVER = () => hwMat(0xc8cfd8, { surf: null, rough: 0.24, metal: 0.85, bump: 0, envI: 1.1 });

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
    const shell = cover.shell ? cover.shell(tails) : null, body = shell ? bodyMap(form) : null;
    const out = geo.clone();
    // a hat holds the hair still: no follow morphs on the compressed copy
    // (character.js hairFollowSync then keeps every influence at 0)
    out.morphAttributes = {}; out.morphTargetsRelative = false;
    const pos = out.attributes.position;
    const BL = 0.045;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / k, y = pos.getY(i) / k, z = pos.getZ(i) / k;
      const a = Math.atan2(x, z);
      let w = 0;
      if (cover.slice) {
        const y0 = cover.slice[0](a), y1 = cover.slice[1](a);
        w = y < y0 ? sm01((y - (y0 - BL * 0.6)) / (BL * 0.6)) : (y > y1 ? 1 - sm01((y - y1) / (BL * 0.6)) : 1);
      } else {
        const yb = cover.band(a);
        w = sm01((y - (yb - BL)) / BL);
      }
      const dx = x - HC[0], dy = y - HC[1], dz = z - HC[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (r < 1e-6) continue;
      const d = [dx / r, dy / r, dz / r];
      let nr = r;
      if (w > 0) {
        // 1. the smooth squeeze under the band (the shape of hair under a hat)
        const R = H.hitDir(d);
        let room = cover.room ? cover.room(a, y) : HA_HAIR;
        let allowed = R + room + (1 - w) * (1 - w) * 0.6;
        if (r > allowed) {
          // pulled in along the ray the vertex drops: the room where it LANDS
          // may be tighter (a strap under a cap's opening), so take the smaller
          if (cover.room) {
            const y1 = HC[1] + d[1] * allowed;
            const room1 = cover.room(a, y1);
            if (room1 < room) { room = room1; allowed = R + room + (1 - w) * (1 - w) * 0.6; }
          }
          nr = Math.max(R + 0.001, allowed);
        }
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
  /* ONE HAT, ONE PART. The cloth, the underside of its brim, the dark inside of
     a hood, the band, its binding and its buckle were up to five meshes on every
     head: a hundred draws on a street where everybody has a hat. A WORN hat is
     one mesh with its colours in its corners. A hat of one colour carries only
     the depths (white, and the shades roleMat gives an underside and an inside),
     so its colour stays the material's and every colour shares the shape; one
     with a band in another colour carries both, and is shared by everybody in
     those two. Whatever shines or is seen through (a patent peak, a badge, a
     shell, a visor) stays a part of its own, and a hat on a shelf (build) keeps
     them all. */
  const DEPTH = { main: 1, stain: Math.pow(0.76, 2.2), under: Math.pow(0.68, 2.2), inside: Math.pow(0.30, 2.2) };
  const BANDED = { accent: 1, trim: 1, metal: 1, lamp: 1 }, SHINY = { peak: 1, hard: 1, smoke: 1, clear: 1, accent2: 1, strap: 1 };
  const _fc = new THREE.Color();
  function banded(entry) {
    if (entry.isBanded == null) { const G = entry.geos; entry.isBanded = !!G.main && !!G.accent && !Object.keys(G).some((r) => SHINY[r]) && !/^(peaked|milcap|firehat|hardhat|galea)$/.test(entry.kind); }
    return entry.isBanded;
  }
  function fused(entry, opts) {
    const two = banded(entry), L = ROLE_ORDER.filter((r) => entry.geos[r] && (DEPTH[r] || (two && BANDED[r])));
    if (L.length < 2 || L[0] !== "main") return null;
    const key = two ? [opts.color, opts.accent, opts.metal].join() : "", C = entry.fused || (entry.fused = Object.create(null));
    if (C[key]) return C[key];
    const p = [], u = [], n = [], c = [], ix = [], parts = {}; let at = 0;                    // parts: role -> [first index, how many]
    for (const r of L) {
      const g = entry.geos[r], A = g.attributes, N = A.position.count;
      if (two) _fc.copy((r === "metal" && opts.metal === "silver" ? SILVER() : roleMat(entry.kind, r, opts.color, opts.accent)).color); else _fc.setRGB(DEPTH[r], DEPTH[r], DEPTH[r]);
      for (let i = 0; i < N; i++) c.push(_fc.r, _fc.g, _fc.b);
      for (let i = 0; i < N * 3; i++) { p.push(A.position.array[i]); n.push(A.normal.array[i]); }
      for (let i = 0; i < N * 2; i++) u.push(A.uv.array[i]);
      parts[r] = [ix.length, g.index.count];
      for (let i = 0; i < g.index.count; i++) ix.push(g.index.array[i] + at);
      at += N;
    }
    const g = new THREE.BufferGeometry();
    for (const [k, a, w] of [["position", p, 3], ["normal", n, 3], ["uv", u, 2], ["color", c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, w));
    g.setIndex(at > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1));
    g.computeBoundingBox(); g.computeBoundingSphere(); g._shared = true; g.name = "hat~" + entry.kind; g.userData.banded = two; g.userData.parts = parts;
    return (C[key] = g);
  }
  // (a buckle, an edge binding, a chin strap: under a pixel on a light body; an agal is not)
  const FINE = { metal: 1, trim: 1, strap: 1 }, fine = (kind, role) => !!FINE[role] && kind !== "shemagh";
  function partOf(entry, role, opts) {
    const f = fused(entry, opts);
    if (role === "main") return f || entry.geos.main;
    return f && (DEPTH[role] || (banded(entry) && BANDED[role])) ? null : entry.geos[role];
  }
  function wornMat(kind, g, role, opts) {
    if (role === "metal" && opts.metal === "silver") return SILVER();
    if (role === "main" && g.attributes.color) return hwMat(g.userData.banded ? 0xffffff : opts.color != null ? opts.color : (DEFAULTS[kind] || [0x333333])[0], SURF_OF[kind] || { surf: "twill", rough: 0.90, metal: 0.01, bump: 0.008 }, true);
    return roleMat(kind, role, opts.color, opts.accent);
  }
  function makeMeshes(group, entry, kind, opts, worn, lod) {
    const meshes = [];
    for (const role of ROLE_ORDER) {
      const g = worn ? partOf(entry, role, opts) : entry.geos[role];
      if (!g) continue;
      let mat = worn ? wornMat(entry.kind, g, role, opts) : roleMat(entry.kind, role, opts.color, opts.accent);
      if (role === "metal" && opts.metal === "silver") mat = SILVER();
      const m = new THREE.Mesh(g, mat);
      m.name = "hat-" + role;
      m.castShadow = role === "main";
      m.receiveShadow = false;
      m.userData.hatRole = role;
      if (lod && fine(entry.kind, role)) m.visible = false;
      m.userData.clothingPart = "headwear";
      if (SEE_THROUGH[role]) { m.renderOrder = 2; m.castShadow = false; }   // glass after the head it shows
      group.add(m);
      meshes.push(m);
    }
    return meshes;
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
        const was = geometry(k, rig.headForm || "m", variant, st.lod, prev.beard);
        for (const m of prev.meshes) { const role = m.userData.hatRole, g = was && partOf(was, role, opts); if (g) m.geometry = g; m.material = wornMat(k, m.geometry, role, opts); }
        prev.color = opts.color; prev.accent = opts.accent; prev.metal = opts.metal;
      }
      resolve(rig);
      return prev.group;
    }
    if (prev) detachLayer(prev);
    const form = rig.headForm || "m";
    const beardGeo = beardOf(rig);
    const entry = geometry(k, form, variant, st.lod, beardGeo);
    if (!entry) return null;
    const hs = (rig.profile && rig.profile.headSize) || 0.6;
    const group = new THREE.Group();
    group.name = "headwear-" + k;
    group.scale.setScalar(hs / 0.6);
    group.userData.headwear = k;
    const meshes = makeMeshes(group, entry, k, opts, true, st.lod);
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
      for (const m of L.meshes) { const role = m.userData.hatRole, g = partOf(entry, role, L); if (g && !(lod && fine(L.kind, role))) { m.geometry = g; m.material = wornMat(L.kind, g, role, L); m.visible = true; } else m.visible = false; }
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
    makeMeshes(g, entry, entry.kind, opts);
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
