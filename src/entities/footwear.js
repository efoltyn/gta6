/* ============================================================
   entities/footwear.js — SHOES AS REAL OBJECTS, and the ANKLE they hang on.

   Owner, 2026-09-28: "shoes and where they meet with legs. When a guy is on
   the ground and his feet are up, his heels show his legs, so his legs go
   through his shoes." And overall: "it's like a little kid drew everything
   and you're redrawing it."

   WHAT WAS WRONG. Every body in every game wore ONE shoe: a rounded box
   squeezed at the top, rigidly parented to the SHIN at a fixed offset (there
   was no ankle), with the lower-leg tube running on INSIDE it all the way
   down to the sole line. Measured in plain node: the trouser tube's end dome
   came out 0.04 of a shoe-height THROUGH THE SOLE and its back ran within a
   few mm of the rounded heel; a bare shin's dome sat exactly on the sole's
   bottom face. Stood up, the sole hides it. Lie the man on his back with his
   feet toward the camera and you are looking at the bottom of the heel, and
   what you see there is his trouser leg. That is the owner's picture.

   WHAT IT IS NOW.
     · THE ANKLE IS A JOINT. character.js hangs a `foot` group (rig
       leg.userData.foot) at the ankle pivot inside the knee group; the shoe
       lives in it and rotates with it. The shin ENDS at that pivot (bare) or
       at the trouser hem (clothed), so the leg always ends INSIDE the shoe:
       nothing runs past the collar to the sole any more.
     · THE LEG IS SHORTENED TO THE SHOE, not the shoe fitted round the leg:
       the lower-leg loft is re-baked to end at the pivot (bare skin) or at
       this style's hem: a trouser breaks OVER a low shoe's collar, and tucks
       INTO a boot's shaft (a boot is built wide enough to take it).
     · THE FOOT POSES. character.js's ankle solve keeps the sole flat on the
       floor while a body is upright (stand, walk, sit, crouch, kneel), lets a
       swinging foot hang, and lets a lying body's feet fall into relaxed
       plantar flexion (toes pointing away) instead of standing straight up.
       Each style clamps the range (a cowboy boot barely flexes).
     · SHOES BY ROLE, as objects: every style is a lofted upper, a separate
       sole unit (welt, midsole, heel block, toe spring) in the sole's own
       material, laces or pull tabs or straps, and for the open styles a real
       bare foot with five toes.
         sneaker   cupsole with toe spring, padded collar + heel tab, tongue, laces
         combat    8-inch lace-up shaft, lug sole, trousers bloused into it
         work      6-inch lace-up, round toe, dark lug sole
         cowboy    tall scalloped shaft, pull tabs, pointed toe, underslung heel
         oxford    sleek closed lacing, thin welted sole, a real stacked heel
         loafer    low vamp, penny strap, moc-toe seam, thin sole + heel
         slipon    prison-issue canvas slip-on, white rubber sole
         sandal    a bare foot on a footbed, two straps + a heel strap
         flipflop  a bare foot on a thin sole, a Y strap round the big toe
         bare      the swimmers' bare foot (a "shoe" the colour of the skin)

   SLOTS (unchanged contract). leg.userData.cap and skinSlots.shoes are the
   UPPER mesh (the part outfits paint); the sole unit and a sandal's bare foot
   are its CHILDREN (so hiding the slot hides the shoe), in their own shared
   materials. Unit space: x -0.5..0.5 (x W), y 0 = sole bottom .. 1 = a low
   shoe's collar (x H), z -0.5 heel .. 0.5 toe (x D); the ankle pivot sits at
   (0, ANKLE_Y, ANKLE_Z). Geometry is shared per (style, lod, side).

   API (CBZ.footwear):
     fit(leg, style, color, skin, side)   dress a leg built by character.js
     restyle(rig, rec, colors)            the wardrobe dressed this body
     styleFor(c, rec, rig)                the style a person wears, by role
     lod(rig, lod)                        near (1) / far (2) geometry
     geometry(style, lod, side)           {upper, trim, skin} (tools)
     STYLES, ANKLE_Y, ANKLE_Z
   tools/shoe-check.mjs sweeps every style x body x pose.
============================================================ */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const CBZ = root.CBZ = root.CBZ || {};
  const THREE = root.THREE;
  if (!THREE) return;

  const ANKLE_Y = 0.52;     // the pivot, in shoe heights above the sole's bottom
  const ANKLE_Z = -0.20;    // the pivot along the shoe (the leg's axis)

  // ------------------------------------------------------------ helpers
  const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
  const spow = (v, e) => (v < 0 ? -Math.pow(-v, e) : Math.pow(v, e));
  function curve(keys, z) {
    if (z <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (z <= b[0]) return lerp(a[1], b[1], sstep((z - a[0]) / (b[0] - a[0])));
    }
    return keys[keys.length - 1][1];
  }

  /* A little mesh kit: positions + index. Every triangle is emitted with a
     point known to be INSIDE its solid and flipped if it faces that point,
     so winding is right by construction whatever the parameterisation. */
  function Kit() { this.P = []; this.I = []; }
  Kit.prototype.v = function (x, y, z) { this.P.push(x, y, z); return this.P.length / 3 - 1; };
  Kit.prototype.tri = function (a, b, c, ix, iy, iz) {
    const P = this.P;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-16) return;           // degenerate (a collapsed end ring)
    const cx = (ax + P[b * 3] + P[c * 3]) / 3 - ix, cy = (ay + P[b * 3 + 1] + P[c * 3 + 1]) / 3 - iy, cz = (az + P[b * 3 + 2] + P[c * 3 + 2]) / 3 - iz;
    if (nx * cx + ny * cy + nz * cz >= 0) this.I.push(a, b, c); else this.I.push(a, c, b);
  };
  Kit.prototype.append = function (g) {           // an indexed BufferGeometry, already outward
    const o = this.P.length / 3, p = g.attributes.position.array;
    for (let i = 0; i < p.length; i++) this.P.push(p[i]);
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i++) this.I.push(idx[i] + o);
    g.dispose();
  };
  Kit.prototype.geo = function (name) {
    const g = new THREE.BufferGeometry();
    const n = this.P.length / 3;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.P), 3));
    const uv = new Float32Array(n * 2).fill(0.5);
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1));
    g.computeVertexNormals();
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.name = name;
    g._shared = true; g.userData._shared = true;
    return g;
  }

  /* A SECTION across the foot at z: a flat-bottomed, round-shouldered outline
     whose half-width is x0 up to the widest line ym and draws in to xt at the
     top (a collar hugging an ankle, an instep under laces). */
  function secPt(S, th, out) {
    const c = Math.cos(th), s = Math.sin(th);
    let y, e;
    if (s >= 0) { e = 2 / S.nt; y = S.ym + (S.yt - S.ym) * Math.pow(s, e); }
    else { e = 2 / S.nb; y = S.ym - (S.ym - S.yb) * Math.pow(-s, e); }
    let hw = S.x0;
    if (y > S.ym && S.yt > S.ym + 1e-6) hw = S.x0 + (S.xt - S.x0) * Math.pow((y - S.ym) / (S.yt - S.ym), 1.4);
    out[0] = S.cx + hw * spow(c, e); out[1] = y; out[2] = S.z;
    return out;
  }
  // loft sections (heel -> toe) into the kit; the end sections collapse to points
  function loftZ(kit, secs, M) {
    const base = kit.P.length / 3, pt = [0, 0, 0];
    for (let i = 0; i < secs.length; i++) {
      for (let k = 0; k < M; k++) { secPt(secs[i], (k / M) * Math.PI * 2, pt); kit.v(pt[0], pt[1], pt[2]); }
    }
    for (let i = 0; i < secs.length - 1; i++) {
      const S = secs[i], T = secs[i + 1];
      const ix = (S.cx + T.cx) / 2, iy = (S.ym + T.ym) / 2, iz = (S.z + T.z) / 2;
      for (let k = 0; k < M; k++) {
        const a = base + i * M + k, b = base + i * M + (k + 1) % M, c = a + M, d = b + M;
        kit.tri(a, b, c, ix, iy, iz); kit.tri(b, d, c, ix, iy, iz);
      }
    }
  }
  /* A vertical tube (a boot shaft) round the leg's axis: rows {y, hx, hz},
     capped top and bottom. `dip(th)` lowers the top row (a cowboy scallop). */
  function tubeY(kit, rows, M, cz, dip) {
    const base = kit.P.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      for (let k = 0; k < M; k++) {
        const th = (k / M) * Math.PI * 2;
        const y = r[0] - (i === rows.length - 1 && dip ? dip(th) : 0);
        kit.v(r[1] * spow(Math.sin(th), 0.8), y, cz + r[2] * spow(Math.cos(th), 0.8));
      }
    }
    const bot = kit.v(0, rows[0][0], cz), top = kit.v(0, rows[rows.length - 1][0] - (dip ? dip(Math.PI / 2) * 0.5 : 0), cz);
    for (let i = 0; i < rows.length - 1; i++) {
      const iy = (rows[i][0] + rows[i + 1][0]) / 2;
      for (let k = 0; k < M; k++) {
        const a = base + i * M + k, b = base + i * M + (k + 1) % M, c = a + M, d = b + M;
        kit.tri(a, b, c, 0, iy, cz); kit.tri(b, d, c, 0, iy, cz);
      }
    }
    const L = base + (rows.length - 1) * M, y0 = rows[0][0], y1 = rows[rows.length - 1][0];
    for (let k = 0; k < M; k++) {
      kit.tri(bot, base + (k + 1) % M, base + k, 0, y0 + 0.05, cz);
      kit.tri(top, L + k, L + (k + 1) % M, 0, y1 - 0.08, cz);
    }
  }
  /* A strap / lace / tab: a flat rectangular band swept through pts, lying
     ON a surface (normals ns point out of it), `w` half-width along dirs ws,
     `t` its thickness. Closed at both ends. */
  function band(kit, pts, ns, ws, w, t) {
    const base = kit.P.length / 3, n = pts.length;
    for (let j = 0; j < n; j++) {
      const p = pts[j], nn = ns[j];
      let ww = ws && ws[j];
      if (!ww) {
        const a = pts[Math.max(0, j - 1)], b = pts[Math.min(n - 1, j + 1)];
        const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        ww = nrm([nn[1] * t[2] - nn[2] * t[1], nn[2] * t[0] - nn[0] * t[2], nn[0] * t[1] - nn[1] * t[0]]);
      }
      const lo = -0.35 * t, hi = t;
      for (const [sw, sn] of [[-1, lo], [1, lo], [1, hi], [-1, hi]]) {
        kit.v(p[0] + ww[0] * w * sw + nn[0] * sn, p[1] + ww[1] * w * sw + nn[1] * sn, p[2] + ww[2] * w * sw + nn[2] * sn);
      }
    }
    const mid = (j) => { const p = pts[j], nn = ns[j]; return [p[0] + nn[0] * t * 0.3, p[1] + nn[1] * t * 0.3, p[2] + nn[2] * t * 0.3]; };
    for (let j = 0; j < n - 1; j++) {
      const m0 = mid(j), m1 = mid(j + 1), ix = (m0[0] + m1[0]) / 2, iy = (m0[1] + m1[1]) / 2, iz = (m0[2] + m1[2]) / 2;
      for (let k = 0; k < 4; k++) {
        const a = base + j * 4 + k, b = base + j * 4 + (k + 1) % 4, c = a + 4, d = b + 4;
        kit.tri(a, b, c, ix, iy, iz); kit.tri(b, d, c, ix, iy, iz);
      }
    }
    for (const j of [0, n - 1]) {
      const m = mid(j), o = base + j * 4, dj = j === 0 ? 1 : -1;
      const q = mid(j + dj), ix = m[0] + (q[0] - m[0]) * 0.1, iy = m[1] + (q[1] - m[1]) * 0.1, iz = m[2] + (q[2] - m[2]) * 0.1;
      kit.tri(o, o + 1, o + 2, ix, iy, iz); kit.tri(o, o + 2, o + 3, ix, iy, iz);
    }
  }
  function blob(kit, x, y, z, rx, ry, rz, seg) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(3, seg - 2));
    g.scale(rx, ry, rz); g.translate(x, y, z);
    kit.append(g);
  }
  // a normalised copy
  const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

  // ------------------------------------------------------------ the styles
  // The foot's plan (half-width at the widest line, unit): heel, waist, ball, toe.
  // (W is the shin's box, nineteen centimetres: at that width every shoe was a snow boot. A man's sole is eleven at the
  // ball, seven at the heel, eight in the waist: SLIM)
  const PLAN = [[-0.5, 0.235], [-0.38, 0.275], [-0.2, 0.272], [0.02, 0.250], [0.22, 0.325], [0.36, 0.310], [0.5, 0.245]], SLIM = 0.72;
  /* Per style:
       top      the upper's top line along z (the collar / tongue / instep / toe)
       topW     half-width of the top (the collar hugging the ankle)
       wide     plan multiplier;   heelR/toeR, heelP/toeP  end rounding (length, squareness)
       sole     {heel, fore, spring, welt, arch, color, n} thicknesses in shoe heights
       laces    z list along the instep (and shaft heights)
       shaft    [top, hx, hz] a boot shaft round the leg; scallop / tabs
       hem      where a trouser leg ends (unit y); tuck = inside the shaft
       flex     [dorsi, plantar] the ankle's range in this shoe (radians) */
  const STYLES = {
    sneaker: {
      top: [[-0.5, 0.90], [-0.46, 1.0], [-0.41, 0.95], [-0.25, 0.92], [-0.08, 0.95], [0.02, 1.04], [0.10, 0.92], [0.22, 0.72], [0.34, 0.52], [0.42, 0.45], [0.5, 0.40]],
      topW: [[-0.5, 0.25], [-0.3, 0.30], [-0.1, 0.30], [0.05, 0.25], [0.2, 0.31], [0.4, 0.30], [0.5, 0.26]],
      wide: 1.0, heelR: 0.09, heelP: 2.6, toeR: 0.17, toeP: 2.0,
      sole: { heel: 0.25, fore: 0.16, spring: 0.10, welt: 0.035, arch: 0, color: 0xeeebe3, n: 5 },
      laces: { z: [0.05, 0.12, 0.19, 0.26], w: 0.020, color: 0xeeebe3 },
      hem: 0.84, fall: 0.66, over: 84, flex: [-0.35, 0.70],
    },
    combat: {
      top: [[-0.5, 1.0], [-0.1, 1.02], [0.06, 1.0], [0.16, 0.86], [0.28, 0.64], [0.40, 0.52], [0.5, 0.46]],
      topW: [[-0.5, 0.30], [0.05, 0.32], [0.3, 0.32], [0.5, 0.28]],
      wide: 1.02, heelR: 0.08, heelP: 2.8, toeR: 0.18, toeP: 2.2,
      sole: { heel: 0.26, fore: 0.18, spring: 0.05, welt: 0.04, arch: 0.03, color: 0x151618, n: 7 },
      shaft: [1.45, 0.47, 0.34], laces: { z: [0.10, 0.19], y: [0.72, 0.88, 1.04, 1.20, 1.34], w: 0.022, color: 0x141416 },
      hem: 1.12, tuck: true, flex: [-0.10, 0.16],
    },
    work: {
      top: [[-0.5, 1.0], [-0.1, 1.0], [0.06, 0.98], [0.16, 0.86], [0.28, 0.68], [0.40, 0.58], [0.5, 0.52]],
      topW: [[-0.5, 0.30], [0.05, 0.32], [0.3, 0.34], [0.5, 0.30]],
      wide: 1.04, heelR: 0.08, heelP: 2.6, toeR: 0.20, toeP: 2.0,
      sole: { heel: 0.24, fore: 0.17, spring: 0.05, welt: 0.05, arch: 0.02, color: 0x2a2019, n: 7 },
      shaft: [1.22, 0.46, 0.33], laces: { z: [0.10, 0.19], y: [0.76, 0.94, 1.10], w: 0.022, color: 0x3a2a1c },
      hem: 0.90, tuck: true, flex: [-0.14, 0.24],
    },
    cowboy: {
      top: [[-0.5, 1.0], [0.0, 1.0], [0.12, 0.82], [0.28, 0.56], [0.42, 0.40], [0.5, 0.32]],
      topW: [[-0.5, 0.30], [0.05, 0.32], [0.3, 0.26], [0.5, 0.14]],
      wide: 0.94, heelR: 0.07, heelP: 2.8, toeR: 0.30, toeP: 1.35,
      sole: { heel: 0.36, fore: 0.07, spring: 0.03, welt: 0.03, arch: 0.13, color: 0x3a2616, n: 7 },
      shaft: [2.50, 0.53, 0.40], scallop: 0.26, tabs: true,            // (a foot high: half way up the calf)
      hem: 2.04, tuck: true, flex: [-0.08, 0.14],
    },
    // a jockey's: thin as a glove. Only the foot of it: the leg of the boot hangs on his shin (tack.js boots), or it would stand off the calf with his heel down
    jockey: {
      top: [[-0.5, 1.0], [0.0, 1.0], [0.12, 0.80], [0.28, 0.54], [0.42, 0.38], [0.5, 0.31]],
      topW: [[-0.5, 0.27], [0.05, 0.29], [0.3, 0.25], [0.5, 0.17]],
      wide: 0.90, heelR: 0.07, heelP: 2.6, toeR: 0.24, toeP: 1.7,
      sole: { heel: 0.18, fore: 0.05, spring: 0.03, welt: 0.02, arch: 0.08, color: 0x0e0e10, n: 7 },
      shaft: [1.00, 0.45, 0.33], hem: 0.86, tuck: true, flex: [-0.30, 0.35],
    },
    oxford: {
      top: [[-0.5, 0.74], [-0.3, 0.78], [-0.1, 0.80], [0.04, 0.84], [0.14, 0.74], [0.26, 0.56], [0.38, 0.40], [0.5, 0.33]],
      topW: [[-0.5, 0.24], [-0.3, 0.29], [-0.1, 0.29], [0.1, 0.26], [0.3, 0.27], [0.5, 0.20]],
      wide: 0.93, heelR: 0.08, heelP: 2.4, toeR: 0.22, toeP: 1.9,
      sole: { heel: 0.21, fore: 0.07, spring: 0.05, welt: 0.035, arch: 0.10, color: 0x17110d, n: 9 },
      laces: { z: [0.04, 0.09, 0.14], w: 0.012, color: 0x120d0a },
      hem: 0.70, fall: 0.60, over: 54, flex: [-0.30, 0.60],
    },
    loafer: {
      top: [[-0.5, 0.70], [-0.3, 0.74], [-0.1, 0.78], [0.0, 0.76], [0.06, 0.68], [0.2, 0.56], [0.36, 0.40], [0.5, 0.32]],
      topW: [[-0.5, 0.24], [-0.3, 0.29], [-0.05, 0.28], [0.1, 0.27], [0.3, 0.27], [0.5, 0.20]],
      wide: 0.93, heelR: 0.08, heelP: 2.4, toeR: 0.21, toeP: 2.0,
      sole: { heel: 0.19, fore: 0.07, spring: 0.04, welt: 0.03, arch: 0.09, color: 0x1d1510, n: 9 },
      strap: 0.08, moc: true,
      hem: 0.66, fall: 0.58, over: 54, flex: [-0.30, 0.60],
    },
    // a woman's court shoe, a low heel
    court: {
      top: [[-0.5, 0.66], [-0.3, 0.62], [-0.12, 0.52], [0.0, 0.44], [0.12, 0.38], [0.28, 0.33], [0.42, 0.28], [0.5, 0.22]],
      topW: [[-0.5, 0.20], [-0.3, 0.24], [-0.05, 0.24], [0.15, 0.25], [0.32, 0.22], [0.5, 0.10]],
      wide: 0.84, heelR: 0.06, heelP: 2.4, toeR: 0.28, toeP: 1.5,
      sole: { heel: 0.40, fore: 0.05, spring: 0.03, welt: 0.012, arch: 0.17, color: 0x14110f, n: 7 },
      hem: 0.66, fall: 0.60, over: 54, flex: [-0.20, 0.60],
    },
    // for the night: a high heel, and a sole two fingers thick under the ball
    platform: {
      top: [[-0.5, 0.98], [-0.3, 0.92], [-0.12, 0.80], [0.0, 0.70], [0.12, 0.62], [0.28, 0.54], [0.42, 0.46], [0.5, 0.38]],
      topW: [[-0.5, 0.22], [-0.3, 0.26], [-0.05, 0.27], [0.15, 0.27], [0.32, 0.25], [0.5, 0.14]],
      wide: 0.86, heelR: 0.05, heelP: 2.4, toeR: 0.24, toeP: 1.7,
      sole: { heel: 0.74, fore: 0.27, spring: 0.02, welt: 0.0, arch: 0.25, color: 0x17151a, n: 7 },
      strapY: 1, hem: 0.90, flex: [-0.15, 0.50],
    },
    slipon: {
      top: [[-0.5, 0.80], [-0.3, 0.80], [-0.1, 0.80], [0.02, 0.83], [0.12, 0.72], [0.25, 0.56], [0.38, 0.46], [0.5, 0.40]],
      topW: [[-0.5, 0.26], [-0.3, 0.30], [0.0, 0.29], [0.3, 0.30], [0.5, 0.26]],
      wide: 0.98, heelR: 0.10, heelP: 2.2, toeR: 0.20, toeP: 2.0,
      sole: { heel: 0.21, fore: 0.21, spring: 0.04, welt: 0.02, arch: 0, color: 0xe7e3d8, n: 6 },
      gore: true,
      hem: 0.72, fall: 0.60, over: 54, flex: [-0.35, 0.70],
    },
    // what is left of a trainer, wound round with tape
    taped: {
      top: [[-0.5, 0.86], [-0.46, 0.94], [-0.41, 0.88], [-0.25, 0.90], [-0.08, 0.92], [0.02, 0.98], [0.10, 0.90], [0.22, 0.76], [0.34, 0.60], [0.42, 0.50], [0.5, 0.42]],
      topW: [[-0.5, 0.27], [-0.3, 0.31], [-0.1, 0.31], [0.05, 0.28], [0.2, 0.33], [0.4, 0.31], [0.5, 0.26]],
      wide: 1.03, heelR: 0.10, heelP: 2.4, toeR: 0.18, toeP: 2.0,
      sole: { heel: 0.20, fore: 0.13, spring: 0.03, welt: 0.02, arch: 0, color: 0x8b9096, n: 5 },
      tape: [0.02, 0.17, 0.31], hem: 0.80, fall: 0.66, over: 84, flex: [-0.35, 0.70],
    },
    // a carrier bag for a sock and for a shoe, twisted shut round the ankle
    bags: {
      top: [[-0.5, 0.86], [-0.40, 0.98], [-0.2, 1.0], [0.0, 0.98], [0.14, 0.82], [0.28, 0.66], [0.40, 0.55], [0.5, 0.46]],
      topW: [[-0.5, 0.30], [-0.2, 0.33], [0.1, 0.33], [0.3, 0.35], [0.5, 0.30]],
      wide: 1.12, heelR: 0.13, heelP: 1.9, toeR: 0.18, toeP: 1.7,
      sole: { heel: 0.07, fore: 0.06, spring: 0.04, welt: -0.04, arch: 0, color: 0x6d675c, n: 5 },
      shaft: [1.62, 0.46, 0.35], crumple: 0.050, tie: 1.10, hem: 1.24, tuck: true, flex: [-0.25, 0.50],
    },
    // strips of blanket round and round a bare foot, the toes out of the end
    rags: { foot: 0.03, footbed: 0x3a332a, straps: "rags", hem: 0.96, flex: [-0.30, 0.70] },
    sandal: { foot: 0.13, footbed: 0x5c4130, straps: "sandal", hem: 0.86, fall: 0.66, over: 38, flex: [-0.35, 0.85] },
    flipflop: { foot: 0.08, footbed: 0x26272b, straps: "thong", hem: 0.84, fall: 0.66, over: 38, flex: [-0.35, 0.85] },
    bare: { foot: 0, hem: 0.80, flex: [-0.35, 0.85] },
  };
  /* BOOTS WITH WORK IN THEM: the cowboy boot again, with `art` on it (buildArt): shaft: its own colour;
     rows: stitching, one colour a row; inlay "rose" | "star" | "shoe"; toe: a tip of other hide (metal: a
     silver one); croc: the foot is scales; low: a roper's short shaft and flat heel. */
  const bootOf = (id, art, more) => { STYLES[id] = Object.assign({}, STYLES.cowboy, { art: art }, more); STYLES[id].sole = Object.assign({}, STYLES.cowboy.sole, more && more.sole); };
  bootOf("boot_roper", { rows: [0xb98a4a] }, { shaft: [2.05, 0.51, 0.38], scallop: 0.10, toeR: 0.20, toeP: 1.9, hem: 1.62, sole: { heel: 0.24, arch: 0.06, color: 0x1c1917 } });
  bootOf("boot_work", { shaft: 0x7a5a38, rows: [0xd8c49a, 0xd8c49a] }, { toeR: 0.21, toeP: 2.0 });
  bootOf("boot_stitch", { shaft: 0x2f3f52, rows: [0xe6d7b4, 0xc9763a, 0xe6d7b4, 0x7aa0b8], bug: 0xe6d7b4 });
  bootOf("boot_red", { shaft: 0x7a1f1f, rows: [0xf0e4c8, 0x1a1412, 0xf0e4c8], inlay: "shoe", ink: 0xf0e4c8, toe: 0x7a1f1f, bug: 0xf0e4c8 });
  bootOf("boot_rose", { shaft: 0x15110f, rows: [0xb9893c, 0xb9893c], inlay: "rose", ink: 0xa8252f, bug: 0xb9893c });
  bootOf("boot_star", { shaft: 0x1f3357, rows: [0xf0ece0, 0xa32a2a, 0xf0ece0], inlay: "star", ink: 0xf0ece0, bug: 0xf0ece0 });
  bootOf("boot_croc", { shaft: 0x3a2214, rows: [0xb9893c, 0x6d4a2a, 0xb9893c], croc: 1 });
  bootOf("boot_silver", { shaft: 0x100e0d, rows: [0x9aa0a8, 0x9aa0a8, 0x9aa0a8], inlay: "rose", ink: 0xb6bac1, croc: 1, toe: 0xb6bac1, metal: 1, heel: 0xb6bac1 });
  /* Under chaps that close behind, a tall boot is its foot and no more: the shaft is stiff and turns with
     the ankle, and in a stirrup it came out through the leather behind his calf. */
  for (const k of Object.keys(STYLES)) if (STYLES[k].shaft && STYLES[k].shaft[0] > 1.6 && !STYLES[k].crumple) STYLES[k + "_under"] = Object.assign({}, STYLES[k], { shaft: [1.12, 0.45, 0.33], scallop: 0, tabs: false, hem: 0.90 }, STYLES[k].art ? { art: Object.assign({}, STYLES[k].art, { rows: [], inlay: undefined }) } : null);
  const under = (style, rec) => (rec && rec.chaps && CBZ.chaps && CBZ.chaps.closed(rec.chaps) && STYLES[style + "_under"] ? style + "_under" : style);
  /* REAL SHOES (entities/shoepack.js: scans, a photograph each). Near, the style is that shoe, one mesh and one
     picture, and a foot in it where a leg is bare; far off and until the pack is here it is `base`, drawn in the
     shoe's own colours (hue, sole). kx, ky: wider and higher than the scan by so much. */
  const real = (id, base, hue, sole, more) => { STYLES["real_" + id] = Object.assign({}, STYLES[base], { scan: id, base: base, hue: hue, sole: Object.assign({}, STYLES[base].sole, { color: sole }), kx: 1.12, ky: 1.08, tuck: false }, more); };
  const LOW = { hem: 0.70, fall: 0.62, over: 84 }, BOOT = { hem: 0.96, fall: 0.82, over: 84, flex: [-0.20, 0.40] };
  real("court", "sneaker", 0xe9e8e4, 0xe6e6e8, LOW); real("canvas", "sneaker", 0xe6e6e0, 0xd9dde2, LOW); real("canvas-black", "sneaker", 0x232326, 0xd9dde2, LOW);
  real("runner", "sneaker", 0x5f5b58, 0xd9d2cc, LOW); real("runner-blue", "sneaker", 0x5b5d63, 0xcfd3da, LOW);
  real("highs", "sneaker", 0xb5202a, 0xe0e0e2, BOOT); real("blackhi", "sneaker", 0x35373a, 0xe2e4e4, BOOT);
  real("slipon", "slipon", 0xa8492f, 0xd9d2bd, LOW); real("slipon-black", "slipon", 0x222226, 0xd9d2bd, LOW); real("deck", "loafer", 0x3c3c4a, 0xcfcac0, LOW);
  real("penny", "loafer", 0x2a2d30, 0x1f2226, LOW); real("tassel", "loafer", 0x45403c, 0x23272a, LOW); real("oxford", "oxford", 0x231f1d, 0x201915, LOW); real("wingtip", "oxford", 0x4d3a32, 0xb4562a, LOW);
  real("chukka", "oxford", 0x9a7f55, 0x8a6a4c, BOOT); real("wheat", "work", 0xb98046, 0xb09067, BOOT); real("lace", "combat", 0x33362f, 0x2a2c28, BOOT);
  real("heel", "court", 0x9c2a72, 0xa86a94, { kx: 1.05, ky: 0.84, hem: 0.72, fall: 0.66, open: true }); real("heel-black", "court", 0x1f1d22, 0x2a272e, { kx: 1.05, ky: 0.84, hem: 0.72, fall: 0.66, open: true }); real("ankle", "work", 0x9a6a38, 0x9c8063, Object.assign({}, BOOT, { kx: 1.10, ky: 0.88 }));
  for (const k in STYLES) STYLES[k].id = k;
  // which of them one who wears `style` in this colour has on (h: his own number, 0..1)
  function realOf(style, hex, h) {
    if (!CBZ.shoepack || CBZ.CONFIG && CBZ.CONFIG.REAL_SHOES === false) return style;
    const r = (hex >> 16 & 255) / 255, g = (hex >> 8 & 255) / 255, b = (hex & 255) / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), sat = hi ? (hi - lo) / hi : 0, L = 0.3 * r + 0.59 * g + 0.11 * b, warm = r > b * 1.12, of = (...a) => "real_" + a[Math.min(a.length - 1, Math.floor(h * a.length))];
    switch (style) {
      case "sneaker": return sat > 0.45 && L > 0.12 ? (r > b && r > g * 1.6 ? of("highs", "slipon") : b > r ? of("runner-blue") : of("chukka", "wheat")) : L > 0.62 ? of("court", "canvas", "court", "highs", "canvas") : L > 0.28 ? of("runner", "runner-blue", "deck") : of("canvas-black", "blackhi", "runner", "canvas-black", "slipon-black", "blackhi");
      case "work": return L < 0.14 && h < 0.6 ? "real_lace" : of("wheat", "chukka", "wheat");
      case "oxford": return warm && sat > 0.3 && L > 0.12 || L > 0.2 ? "real_wingtip" : "real_oxford";
      case "loafer": return L > 0.3 ? "real_deck" : of("penny", "tassel");
      case "court": return sat > 0.4 && L > 0.12 && r > g ? "real_heel" : L < 0.3 ? "real_heel-black" : style;
      case "slipon": return sat > 0.45 && r > b ? "real_slipon" : L < 0.35 ? "real_slipon-black" : style;
    }
    return style;
  }
  /* A FOOT OF EACH KIND: who has one boot, and who found the other in a bin.
     [right, left], each a style and the colour it has instead of the outfit's
     ("skin": his own, and the ground's). */
  const ODD = {
    oneshoe: [["work", 0x3d2f22], ["bare", "skin"]],
    onebag: [["bags", 0xb9b7ab], ["taped", 0x4c4a48]],
    pair: [["work", 0x2f2a24], ["taped", 0x6b3f36]],
    twobags: [["bags", 0xb9b7ab], ["bags", 0x5d6f63]],
    ragbag: [["rags", 0x6f6552], ["bags", 0x54707e]],
    barefoot: [["bare", "skin"], ["bare", "skin"]],
    tworags: [["rags", 0x5d5444], ["rags", 0x4f4a40]],
    twotaped: [["taped", 0x4a4644], ["taped", 0x5b4a3d]],
  };
  const dirty = (h) => { const f = (n, k) => Math.round(((h >> n) & 255) * 0.62 + k * 0.24) << n; return f(16, 52) | f(8, 42) | f(0, 32); };
  const legStyle = (style, leg) => (ODD[style] ? ODD[style][leg && leg.position && leg.position.x < 0 ? 0 : 1][0] : style);

  // the sole's top line (unit y) along z, for a style
  function soleLine(st, z) {
    const s = st.sole;
    const heelK = 1 - sstep((z + 0.20) / 0.26);                       // 1 under the heel .. 0 by the ball
    const spring = s.spring * Math.pow(sstep((z - 0.26) / 0.24), 1.6);
    const arch = s.arch * Math.sin(Math.PI * clamp01((z + 0.20) / 0.40)) * (z > -0.2 && z < 0.2 ? 1 : 0);
    const yb = spring + arch;
    const thick = Math.max(0.05, lerp(s.fore, s.heel, heelK) - arch * 0.85);
    return { yb, yt: yb + thick };
  }
  function endG(z, z0, z1, hr, hp, tr, tp) {
    let g = 1;
    const dh = z - z0, dt = z1 - z;
    if (dh < hr) { const u = 1 - dh / hr; g = Math.min(g, Math.pow(Math.max(0, 1 - Math.pow(u, hp)), 1 / hp)); }
    if (dt < tr) { const u = 1 - dt / tr; g = Math.min(g, Math.pow(Math.max(0, 1 - Math.pow(u, tp)), 1 / tp)); }
    return g;
  }
  // z samples heel -> toe, denser at both ends
  function zSamples(z0, z1, n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(z0 + (z1 - z0) * (1 - Math.cos(Math.PI * i / (n - 1))) / 2);
    return out;
  }

  // the upper's section at z (null style fields = foot)
  function upperSec(st, z) {
    const g = endG(z, -0.5, 0.5, st.heelR, st.heelP, st.toeR, st.toeP);
    const sl = soleLine(st, z);
    const yb0 = sl.yt - 0.035, yt0 = Math.max(yb0 + 0.12, curve(st.top, z));
    const ym0 = yb0 + (yt0 - yb0) * (z > 0.25 ? 0.45 : 0.36);
    const heel = z < 0;
    const gy = heel ? Math.pow(g, 0.35) : Math.pow(g, 0.8);
    const x0 = curve(PLAN, z) * st.wide;
    return {
      z, cx: 0, nb: 5, nt: 2.4,
      x0: x0 * g, xt: Math.min(x0, curve(st.topW, z) * SLIM) * g,
      ym: ym0, yt: ym0 + (yt0 - ym0) * gy, yb: ym0 - (ym0 - yb0) * Math.pow(gy, 0.25),
    };
  }
  function soleSec(st, z, g) {
    const sl = soleLine(st, z);
    const x0 = (curve(PLAN, z) * st.wide + st.sole.welt) * g;
    const ym = (sl.yb + sl.yt) / 2, gy = Math.pow(g, 0.5);
    return { z, cx: 0, nb: 7, nt: 7, x0, xt: x0 * 0.97, ym, yt: ym + (sl.yt - ym) * gy, yb: ym - (ym - sl.yb) * gy };
  }

  // ---- the bare foot (skin): heel, arch, instep, ball, five toes ----------
  const FOOT_TOP = [[-0.5, 0.46], [-0.40, 0.72], [-0.26, 0.88], [-0.10, 0.90], [0.03, 0.76], [0.16, 0.54], [0.28, 0.39], [0.40, 0.30]];
  const FOOT_TOPW = [[-0.5, 0.24], [-0.35, 0.34], [-0.05, 0.35], [0.2, 0.32], [0.4, 0.33]];
  function footSec(lift, z) {
    const g = endG(z, -0.5, 0.40, 0.16, 2.0, 0.10, 2.0);
    const yb0 = lift, yt0 = lift + curve(FOOT_TOP, z);
    const ym0 = yb0 + (yt0 - yb0) * 0.34;
    const x0 = curve(PLAN, z) * (z < 0.05 ? 0.95 : 0.90);
    const gy = z < 0 ? Math.pow(g, 0.5) : Math.pow(g, 0.9);
    return { z, cx: 0, nb: 3.2, nt: 2.2, x0: x0 * g, xt: Math.min(x0, curve(FOOT_TOPW, z) * SLIM) * g,
             ym: ym0, yt: ym0 + (yt0 - ym0) * gy, yb: ym0 - (ym0 - yb0) * Math.pow(gy, 0.3) };
  }
  // side: +1 = the big toe on +x (the body's right leg, which hangs at -x)
  const TOES = [[0.20, 0.435, 0.100, 0.125, 0.115], [0.05, 0.450, 0.072, 0.100, 0.095], [-0.07, 0.435, 0.066, 0.092, 0.088],
                [-0.18, 0.410, 0.061, 0.086, 0.082], [-0.28, 0.370, 0.056, 0.080, 0.074]];
  function footKit(kit, lift, side, lod) {
    const zs = zSamples(-0.5, 0.40, lod >= 2 ? 7 : 11);
    loftZ(kit, zs.map((z) => footSec(lift, z)), lod >= 2 ? 8 : 12);
    const seg = lod >= 2 ? 4 : 5;
    for (const t of (lod >= 2 ? [TOES[0], TOES[2], TOES[4]] : TOES)) {
      const k = lod >= 2 && t !== TOES[0] ? 1.35 : 1;
      blob(kit, side * (t[0] + 0.02) * SLIM, lift + t[3] * 0.92, t[1], t[2] * k * SLIM, t[3], t[4], seg);
    }
  }

  // ------------------------------------------------------------ builders
  const SHAFT_X = 0.86, SHAFT_Z = 0.86;
  function buildShoe(st, lod) {
    const far = lod >= 2;
    const M = far ? 8 : 12, N = far ? 7 : 12;
    const up = new Kit(), tr = new Kit();
    const zs = zSamples(-0.5, 0.5, N);
    const secs = zs.map((z) => upperSec(st, z));
    loftZ(up, secs, M);
    // the sole unit: welt + midsole/outsole + heel, flat underneath, toe spring
    const soleZ = zSamples(-0.515, 0.515, far ? 7 : 11);
    loftZ(tr, soleZ.map((z) => soleSec(st, z, endG(z, -0.515, 0.515, st.heelR, st.heelP, st.toeR + 0.01, st.toeP))), far ? 8 : 12);
    const cz = ANKLE_Z;
    if (st.shaft) {
      const [top, hx, hz] = [st.shaft[0], st.shaft[1] * SHAFT_X, st.shaft[2] * SHAFT_Z], s = st.scallop || 0;
      // the shaft rises out of the foot slim at the ankle and opens toward
      // the top, where the tucked trouser leg has to fit inside it
      const rows = [[0.55, hx * 0.80, hz * 0.84], [0.85, hx * 0.86, hz * 0.90], [Math.min(top - 0.3, st.hem + 0.02), hx * 0.97, hz * 0.98], [top - 0.12, hx * 1.01, hz], [top - 0.04, hx * 1.05, hz * 1.04], [top, hx * 1.03, hz * 1.02]];
      tubeY(up, far ? [rows[0], rows[2], rows[4]] : rows, M, cz, s ? (th) => s * Math.pow(Math.abs(Math.cos(th)), 3) : null);
      if (st.tabs && !far) {
        for (const sx of [-1, 1]) {
          const x = sx * (hx * 1.03 + 0.012);
          band(tr, [[x, top - 0.26, cz], [x, top + 0.05, cz]], [[sx, 0, 0], [sx, 0, 0]], [[0, 0, 1], [0, 0, 1]], 0.05, 0.025);
        }
      }
    }
    const pt = [0, 0, 0];
    if (st.crumple) {                                   // (a bag has no shape of its own: it is pushed in here and stands out there)
      for (let i = 0; i < up.P.length; i += 3) { const x = up.P[i], y = up.P[i + 1], z = up.P[i + 2], w = Math.sin(z * 23 + y * 9) * Math.sin(y * 17 + x * 13 + 1) + 0.6 * Math.sin(x * 29 + z * 31), k = 1 + st.crumple * w * clamp01((y - 0.10) / 0.2); up.P[i] = x * k; up.P[i + 1] = y + (y > 0.2 ? 0.018 * w : 0); up.P[i + 2] = (z - cz) * k + cz; }
    }
    if (st.tie) for (const dy of far ? [0] : [0, 0.05]) { const pts = [], ns = [], ws = []; for (let k = 0; k <= 12; k++) { const th = k / 12 * Math.PI * 2, s = Math.sin(th), c = Math.cos(th); pts.push([0.43 * SHAFT_X * spow(s, 0.8), st.tie + dy, cz + 0.335 * SHAFT_Z * spow(c, 0.8)]); ns.push([s, 0, c]); ws.push([0, 1, 0]); } band(tr, pts, ns, ws, 0.022, 0.035); }
    if (st.tape) for (const z of st.tape) {
      const pts = [], ns = [], ws = []; for (let i = 0; i <= (far ? 5 : 9); i++) { const zz = z + 0.03 * Math.sin(i * 0.9 + z * 20), S = upperSec(st, zz), th = -0.25 + (Math.PI + 0.5) * i / (far ? 5 : 9), q = [0, 0, 0]; secPt(S, th, pt); secPt(S, th + 0.02, q); let n = nrm([q[1] - pt[1], -(q[0] - pt[0]), 0]); if (n[0] * Math.cos(th) + n[1] * Math.sin(th) < 0) n = [-n[0], -n[1], 0]; pts.push([pt[0], pt[1], zz]); ns.push(n); ws.push([0, 0, 1]); }
      band(tr, pts, ns, ws, 0.052, 0.030);
    }
    if (st.laces && !far) {
      const L = st.laces;
      // across the instep: each rung follows the section's top curve
      for (const z of L.z) {
        const S = upperSec(st, z), Sb = upperSec(st, z + 0.02);
        const slope = (Sb.yt - S.yt) / 0.02;
        const wv = nrm([0, slope, 1]);
        const pts = [], ns = [], ws = [];
        for (const th of [Math.PI / 2 - 0.62, Math.PI / 2 - 0.22, Math.PI / 2 + 0.22, Math.PI / 2 + 0.62]) {
          secPt(S, th, pt);
          const q = secPt(S, th + 0.01, [0, 0, 0]);
          const tx = q[0] - pt[0], ty = q[1] - pt[1];
          const n = nrm([ty, -tx, 0]);
          if (n[1] < 0) { n[0] = -n[0]; n[1] = -n[1]; }
          const nn = nrm([n[0], n[1] - slope * 0.4 * n[1], -slope * 0.3]);
          pts.push([pt[0], pt[1], pt[2]]); ns.push(nn); ws.push(wv);
        }
        band(tr, pts, ns, ws, L.w, 0.03);
      }
      // up the shaft front
      if (L.y && st.shaft) {
        const hx = st.shaft[1] * SHAFT_X, hz = st.shaft[2] * SHAFT_Z;
        const top = st.shaft[0], y2 = Math.min(top - 0.3, st.hem + 0.02);
        for (const y of L.y) {
          const kx = y < 0.85 ? lerp(0.80, 0.86, (y - 0.55) / 0.30) : y < y2 ? lerp(0.86, 0.97, (y - 0.85) / (y2 - 0.85)) : lerp(0.97, 1.01, clamp01((y - y2) / (top - 0.12 - y2)));
          const kz = kx + 0.03 * (1 - kx) / 0.2;
          const pts = [], ns = [], ws = [];
          for (const th of [-0.55, -0.18, 0.18, 0.55]) {
            const sx = Math.sin(th), cc = Math.cos(th);
            pts.push([hx * kx * spow(sx, 0.8), y, cz + hz * kz * spow(cc, 0.8)]);
            ns.push(nrm([sx / hx, 0, cc / hz])); ws.push([0, 1, 0]);
          }
          band(tr, pts, ns, ws, L.w * 0.9, 0.028);
        }
      }
    }
    // a loafer's penny strap and moc-toe seam; a slip-on's elastic gore
    if (st.strap && !far) {
      const S = upperSec(st, st.strap), pts = [], ns = [], ws = [];
      for (let i = 0; i <= 6; i++) {
        const th = 0.15 + (Math.PI - 0.30) * i / 6;
        secPt(S, th, pt);
        pts.push([pt[0], pt[1], pt[2]]); ns.push(nrm([Math.cos(th) / Math.max(0.05, S.x0), Math.sin(th) / Math.max(0.05, S.yt - S.ym), 0])); ws.push([0, 0, 1]);
      }
      band(up, pts, ns, ws, 0.035, 0.03);
    }
    if (st.moc && !far) {
      // a U of raised seam over the toe box: down each side, round the front
      const pts = [], ns = [];
      const path = [[0.62, 0.12], [0.62, 0.24], [0.58, 0.33], [0.42, 0.40], [0.0, 0.435], [-0.42, 0.40], [-0.58, 0.33], [-0.62, 0.24], [-0.62, 0.12]];
      for (const [da, z] of path) {
        const S = upperSec(st, z), th = Math.PI / 2 - da;
        secPt(S, th, pt);
        pts.push([pt[0], pt[1], pt[2]]);
        ns.push(nrm([Math.cos(th) / Math.max(0.05, S.x0), Math.sin(th) / Math.max(0.05, S.yt - S.ym), 0.25 * Math.max(0, z - 0.3) / 0.1]));
      }
      band(up, pts, ns, null, 0.012, 0.022);
    }
    if (st.gore && !far) {
      for (const sx of [-1, 1]) {
        const S = upperSec(st, 0.02), pts = [], ns = [], ws = [];
        for (const th of [Math.PI / 2 - sx * 0.95, Math.PI / 2 - sx * 0.55]) { secPt(S, th, pt); pts.push([pt[0], pt[1], pt[2]]); ns.push(nrm([Math.cos(th), Math.sin(th) * 0.5, 0])); ws.push([0, 0, 1]); }
        band(up, pts, ns, ws, 0.03, 0.015);
      }
    }
    return {
      upper: up.geo("shoe~" + st.id + "~" + lod),
      trim: tr.I.length ? tr.geo("shoe-sole~" + st.id + "~" + lod) : null,
      trimColor: st.sole.color,
      skin: null,
      art: st.art && !far ? buildArt(st) : null,
    };
  }
  // (a foot is skin, world/materials.js: the toes, the heel and the sole redder, the heel dry)
  function inSkin(g, lift) {
    if (!CBZ.skinRec) return g;
    const P = g.attributes.position, F = new Uint8Array(P.count * 4), near = (d, w) => Math.exp(-(d / w) * (d / w));
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) - lift, z = P.getZ(i), heel = near(z + 0.5, 0.12); F.set(CBZ.skinRec(0.25 * near(y, 0.05), 0.16 * near(z - 0.46, 0.09) + 0.14 * heel + 0.10 * near(y, 0.10), -0.5 * heel), i * 4); }
    g.setAttribute("bodyFx", new THREE.BufferAttribute(F, 4, true)); return g;
  }
  // open styles: the slot (painted) is the straps; the sole is trim; the foot is skin
  function buildOpen(st, lod, side) {
    const far = lod >= 2;
    const lift = st.foot;
    const foot = new Kit();
    footKit(foot, lift, side, lod);
    if (st.id === "bare") return { upper: inSkin(foot.geo("foot~" + side + "~" + lod), lift), trim: null, trimColor: 0, skin: null };
    const bed = new Kit();
    const zs = zSamples(-0.52, 0.56, far ? 7 : 11);
    loftZ(bed, zs.map((z) => {
      const g = endG(z, -0.52, 0.56, 0.16, 2.0, 0.20, 2.0);
      const x0 = (curve(PLAN, z) * 0.95 + 0.03) * g, ym = lift * 0.5;
      return { z, cx: 0, nb: 8, nt: 8, x0, xt: x0, ym, yt: ym + lift * 0.5 * Math.pow(g, 0.5), yb: ym - lift * 0.5 * Math.pow(g, 0.5) };
    }), far ? 8 : 12);
    const straps = new Kit();
    const pt = [0, 0, 0];
    const over = (z, a0, a1, n, off) => {
      const S = footSec(lift, z), pts = [], ns = [], ws = [];
      for (let i = 0; i <= n; i++) {
        const th = a0 + (a1 - a0) * i / n;
        secPt(S, th, pt);
        const q = secPt(S, th + 0.01, [0, 0, 0]);
        const nn = nrm([q[1] - pt[1], -(q[0] - pt[0]), 0]);
        if (nn[0] * Math.cos(th) + nn[1] * Math.sin(th) < 0) { nn[0] = -nn[0]; nn[1] = -nn[1]; }
        pts.push([pt[0] + nn[0] * off, pt[1] + nn[1] * off, z]); ns.push(nn); ws.push([0, 0, 1]);
      }
      return [pts, ns, ws];
    };
    const n = far ? 3 : 5;
    if (st.straps === "rags") {
      for (const z of far ? [0.20, 0.04, -0.14] : [0.26, 0.17, 0.08, -0.02, -0.13, -0.26]) { const b = over(z, -0.35, Math.PI + 0.35, far ? 4 : 7, 0.010 + 0.014 * Math.abs(Math.sin(z * 31))); band(straps, b[0].map((q, i) => [q[0], q[1], q[2] + 0.035 * Math.sin(i * 1.1 + z * 40)]), b[1], b[2], far ? 0.10 : 0.066, 0.035); }
      for (const [y, a, b] of far ? [[0.92, 0.36, 0.30]] : [[0.74, 0.37, 0.32], [0.88, 0.35, 0.30], [1.02, 0.36, 0.31]]) { const pts = [], ns = [], ws = []; for (let k = 0; k <= (far ? 8 : 14); k++) { const th = k / (far ? 8 : 14) * Math.PI * 2, s = Math.sin(th), c = Math.cos(th); pts.push([a * SLIM * spow(s, 0.9), y + 0.03 * Math.sin(th + y * 9), ANKLE_Z + b * spow(c, 0.9)]); ns.push([s, 0, c]); ws.push([0, 1, 0]); } band(straps, pts, ns, ws, far ? 0.16 : 0.085, 0.040); }
    } else if (st.straps === "sandal") {
      for (const z of [0.22, 0.08]) { const b = over(z, 0.02, Math.PI - 0.02, n, 0.012); band(straps, b[0], b[1], b[2], 0.05, 0.04); }
      // the heel strap: round the back at ankle-bone height
      const pts = [], ns = [], ws = [];
      const yh = lift + 0.40;
      for (let i = 0; i <= n + 2; i++) {
        const ph = -Math.PI / 2 + Math.PI * i / (n + 2);
        const S = footSec(lift, -0.30);
        const ax = S.x0 * 0.98 + 0.03, az = 0.22;
        pts.push([ax * Math.sin(ph) * -1, yh, -0.30 - az * Math.cos(ph) * 1]);
        ns.push(nrm([-Math.sin(ph) / ax, 0, -Math.cos(ph) / az])); ws.push([0, 1, 0]);
      }
      band(straps, pts, ns, ws, 0.05, 0.035);
    } else {
      // the thong: a post between the big and second toe, a strap to each side
      const px = side * 0.13 * SLIM, pz = 0.37;
      const top = [px, lift + 0.20, pz - 0.02];
      band(straps, [[px, lift + 0.004, pz], [px, lift + 0.21, pz - 0.021]], [[0, 0, 1], [0, 0, 1]], [[1, 0, 0], [1, 0, 0]], 0.02, 0.03);
      for (const sx of [-1, 1]) {
        const S = footSec(lift, 0.02), pts = [[top[0] + sx * 0.006, top[1], top[2]]], ns = [[0, 1, 0]], ws = [[0, 0, 1]];
        for (let i = 1; i <= (far ? 2 : 4); i++) {
          const k = i / (far ? 2 : 4);
          const z = lerp(pz - 0.02, 0.0, k);
          const Sz = footSec(lift, z);
          const th = Math.PI / 2 - sx * lerp(0.2, 1.45, k);
          secPt(Sz, th, pt);
          const nn = nrm([Math.cos(th), Math.sin(th), 0]);
          pts.push([pt[0] + nn[0] * 0.015, pt[1] + nn[1] * 0.015, z]); ns.push(nn); ws.push(nrm([0.4 * sx, 0, 1]));
        }
        void S;
        band(straps, pts, ns, ws, 0.03, 0.035);
      }
    }
    return {
      upper: straps.geo("strap~" + st.id + "~" + side + "~" + lod),
      trim: bed.geo("footbed~" + st.id + "~" + lod),
      trimColor: st.footbed,
      skin: inSkin(foot.geo("foot~" + side + "~" + lod + "~" + lift), lift),
    };
  }
  /* THE WORK ON A BOOT, one mesh with its own colours laid on the leather: what the shaft is made of, rows of
     stitching round a flame before and behind, roses let into it, a stitched bug on the instep, a tip on the toe. */
  function buildArt(st) {
    const A = st.art, P = [], C = [], I = [], cz = ANKLE_Z, top = st.shaft[0], hx = st.shaft[1] * SHAFT_X, hz = st.shaft[2] * SHAFT_Z, y2 = Math.min(top - 0.3, st.hem + 0.02), sc = st.scallop || 0;
    const put = (p, hex, k) => { k = k || 1; P.push(p[0], p[1], p[2]); C.push(Math.min(1, (hex >> 16 & 255) / 255 * k), Math.min(1, (hex >> 8 & 255) / 255 * k), Math.min(1, (hex & 255) / 255 * k)); return P.length / 3 - 1; };
    const quad = (a, b, c, d, n) => { const v = (i, j) => P[i * 3 + j], u = [0, 1, 2].map((j) => v(b, j) - v(a, j)), w = [0, 1, 2].map((j) => v(d, j) - v(a, j)), x = (u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2]; if (x >= 0) I.push(a, b, d, b, c, d); else I.push(a, d, b, b, d, c); };
    // on the shaft: th round it from the front, y up it, off proud of it
    const kOf = (y) => (y < 0.85 ? lerp(0.80, 0.86, clamp01((y - 0.55) / 0.30)) : y < y2 ? lerp(0.86, 0.97, (y - 0.85) / (y2 - 0.85)) : y < top - 0.12 ? lerp(0.97, 1.01, (y - y2) / (top - 0.12 - y2)) : lerp(1.01, 1.05, clamp01((y - top + 0.12) / 0.08)));
    const on = (th, y, off) => { const k = kOf(y), sn = Math.sin(th), c = Math.cos(th), n = nrm([sn / hx, 0, c / hz]); return { p: [hx * k * spow(sn, 0.8) + n[0] * off, y, cz + hz * (k + 0.03 * (1 - k) / 0.2) * spow(c, 0.8) + n[2] * off], n }; };
    const lip = (th) => top - sc * Math.pow(Math.abs(Math.cos(th)), 3);
    // on the foot: z along it, th over it (0 and PI the two sides, PI/2 the top)
    const foot = (z, th, off) => { const S = upperSec(st, z), q = secPt(S, th, [0, 0, 0]), r = secPt(S, th + 0.02, [0, 0, 0]), t = upperSec(st, z + 0.02), v = secPt(t, th, [0, 0, 0]), a = [r[0] - q[0], r[1] - q[1], r[2] - q[2]], b = [v[0] - q[0], v[1] - q[1], v[2] - q[2]]; let n = nrm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]); if (n[0] * Math.cos(th) + n[1] * Math.sin(th) < 0) n = [-n[0], -n[1], -n[2]]; return { p: [q[0] + n[0] * off, q[1] + n[1] * off, q[2] + n[2] * off], n }; };
    const cord = (Q, w, hex) => { let a0 = -1, b0 = -1; Q.forEach((q, i) => { const a = Q[Math.max(0, i - 1)].p, b = Q[Math.min(Q.length - 1, i + 1)].p, t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], s = nrm([q.n[1] * t[2] - q.n[2] * t[1], q.n[2] * t[0] - q.n[0] * t[2], q.n[0] * t[1] - q.n[1] * t[0]]), k = i & 1 ? 1.08 : 0.80, x = put([q.p[0] - s[0] * w, q.p[1] - s[1] * w, q.p[2] - s[2] * w], hex, k), y = put([q.p[0] + s[0] * w, q.p[1] + s[1] * w, q.p[2] + s[2] * w], hex, k); if (i) quad(a0, b0, y, x, q.n); a0 = x; b0 = y; }); };
    const skin = (f, U, V, hex, wrap) => { const id = []; for (let i = 0; i <= U; i++) { const r = []; for (let j = 0; j <= V; j++) { const q = f(i / U, j / V); r.push(put(q.p, q.hex != null ? q.hex : hex, q.k)); if (i && j) quad(id[i - 1][j - 1], r[j - 1], r[j], id[i - 1][j], q.n); } id.push(r); } void wrap; };
    if (A.shaft != null) skin((u, v) => { const th = u * Math.PI * 2, y = lerp(0.94 + 0.10 * Math.cos(th), lip(th), v), q = on(th, y, 0.006); q.k = v < 0.02 || v > 0.93 ? 0.72 : 1; return q; }, 32, 12, A.shaft);
    for (const s of [-1, 1]) cord(Array.from({ length: 9 }, (_, i) => on(s * Math.PI / 2, lerp(0.70, lip(s * Math.PI / 2) + 0.02, i / 8), 0.016)), 0.016, A.rows[0]);
    const H = top - 0.98;                             // (the flame: nested rows, a point at the top, a waist, a round foot)
    (A.rows || []).forEach((hex, j) => { for (const back of [0, Math.PI]) { const k = 1 - j * 0.20, Q = []; for (let i = 0; i <= 30; i++) { const u = i / 30 * 2 - 1, e = Math.abs(u), w = Math.sin(Math.PI * Math.pow(1 - e, 0.72)) * (1.16 * k) + 0.05, y = 1.04 + j * 0.10 + H * k * (0.92 * Math.pow(1 - e, 0.9) - 0.13 * Math.sin(Math.PI * 2 * (1 - e))); Q.push(on(back + Math.sign(u) * w * (u ? 1 : 0), Math.min(y, lip(back) - 0.07 - j * 0.12), 0.013)); } cord(Q, 0.0100, hex); } });
    const patch = (th, y, pts, hex, k) => { const c = on(th, y, 0.030), m = put(c.p, hex, (k || 1) * 1.12), id = pts.map(([a, b]) => put(on(th + a, y + b, 0.021).p, hex, k)); for (let i = 0; i < id.length; i++) { const a = id[i], b = id[(i + 1) % id.length]; quad(m, a, b, b, c.n); } };
    const rosette = (th, y, r) => { for (let i = 0; i < 5; i++) { const g = i / 5 * 6.283 + 0.3; patch(th + Math.cos(g) * r * 1.5, y + Math.sin(g) * r * 0.62, Array.from({ length: 7 }, (_, q) => [Math.cos(q * 0.898) * r * 1.25, Math.sin(q * 0.898) * r * 0.52]), A.ink, 0.86 + 0.07 * i); } patch(th, y, Array.from({ length: 6 }, (_, q) => [Math.cos(q * 1.047) * r * 0.7, Math.sin(q * 1.047) * r * 0.3]), A.ink, 1.25); };
    const leaf = (th, y, a, l) => patch(th + Math.cos(a) * l, y + Math.sin(a) * l * 0.42, [[-1, 0], [-0.3, 0.34], [1, 0], [-0.3, -0.34]].map(([u, v]) => [(u * Math.cos(a) - v * Math.sin(a)) * l, (u * Math.sin(a) + v * Math.cos(a)) * l * 0.42]), A.metal ? 0x8f959d : 0x2f6a3e);
    for (const b of [0, Math.PI]) {
      if (A.inlay === "rose") { rosette(b, 1.72, 0.150); for (const [a, l] of [[0.6, 0.34], [2.5, 0.34], [3.9, 0.32], [5.5, 0.32]]) leaf(b, 1.72, a, l); rosette(b, 1.28, 0.085); rosette(b + Math.PI / 2, 1.95, 0.110); for (const a of [1.57, 4.71]) leaf(b + Math.PI / 2, 1.95, a, 0.30); }
      if (A.inlay === "star") for (const [th, y, r] of [[b, 1.70, 0.62], [b + Math.PI / 2, 2.0, 0.36]]) patch(th, y, Array.from({ length: 10 }, (_, i) => { const g = i / 10 * 6.283 + 1.571, q = i & 1 ? 0.42 : 1; return [Math.cos(g) * r * q, Math.sin(g) * r * q * 0.42]; }), A.ink);
      if (A.inlay === "shoe") { cord(Array.from({ length: 15 }, (_, i) => { const g = (i / 14 - 0.5) * 4.9 - 1.571; return on(b + Math.cos(g) * 0.42, 1.72 + Math.sin(g) * 0.21, 0.017); }), 0.030, A.ink); rosette(b, 1.72, 0.055); }      // (a horseshoe)
    }
    // the foot: scales, the tip, the bug
    if (A.croc) skin((u, v) => { const z = lerp(-0.49, A.metal ? 0.42 : 0.485, u), th = lerp(-0.18, Math.PI + 0.18, v), q = foot(z, th, 0.010), i = Math.round(u * 34), j = Math.round(v * 26); q.k = (i % 3 === 0 || (j + (Math.floor(i / 3) & 1)) % 3 === 0) ? 0.45 : 1.12; q.p[1] += q.k > 1 ? 0.006 : 0; return q; }, 34, 26, A.shaft != null ? A.shaft : 0x3a2214);
    if (A.toe != null) skin((u, v) => { const th = lerp(-0.2, Math.PI + 0.2, v), z = lerp(A.metal ? 0.395 : 0.27 + 0.09 * Math.abs(Math.cos(th)), 0.492, u), q = foot(z, th, A.metal ? 0.020 : 0.010); q.k = A.metal ? 0.8 + 0.35 * Math.pow(Math.sin(th), 2) - (u < 0.05 ? 0.3 : 0) : u < 0.08 ? 0.6 : 1; return q; }, 8, 14, A.toe);
    if (A.heel != null) skin((u, v) => { const th = lerp(-0.5, 0.5, u) * 3.6 + Math.PI, S = 0.262, y = lerp(0.03, 0.30, v); return { p: [Math.sin(th) * S * 0.92, y, -0.30 + Math.cos(th) * 0.225], n: [Math.sin(th), 0, Math.cos(th)], k: v < 0.1 || v > 0.9 ? 0.7 : 0.9 + 0.2 * Math.abs(Math.sin(u * 9)) }; }, 16, 4, A.heel);
    if (A.bug != null) for (const w of [0, 1]) cord(Array.from({ length: 17 }, (_, i) => { const u = i / 16 * 2 - 1, e = Math.abs(u); return foot(0.30 - w * 0.045 - 0.15 * Math.pow(e, 1.5) + 0.045 * Math.cos(u * 9.4), Math.PI / 2 + u * (1.0 - w * 0.16), 0.012); }), 0.0075, A.bug);
    const g = new THREE.BufferGeometry(), n = P.length / 3, f = new Uint8Array(n * 4); for (let i = 0; i < n; i++) f[i * 4 + 3] = 128;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3)); g.setAttribute("bodyFx", new THREE.BufferAttribute(f, 4, true)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); g.name = "shoe-art~" + st.id; g._shared = true; g.userData._shared = true; return g;
  }
  const GEO = Object.create(null);
  function geometry(style, lod, side) {
    const st = STYLES[style] || STYLES.sneaker;
    lod = lod >= 2 ? 2 : 1;
    if (st.scan) {
      const near = lod < 2 && CBZ.shoepack && CBZ.shoepack.ready(), key = st.id + (near ? "|near|" : "|far|") + (side < 0 ? -1 : 1); if (GEO[key]) return GEO[key];
      const G = near ? CBZ.shoepack.worn(st.scan, side < 0 ? -1 : 1, st.kx, st.ky) : null, B = G ? null : geometry(st.base, 2, side);
      return (GEO[key] = G ? { upper: G.upper, trim: null, trimColor: 0, skin: G.foot, photo: true } : { upper: B.upper, trim: B.trim, trimColor: st.sole.color, skin: null });
    }
    side = st.foot != null ? (side < 0 ? -1 : 1) : 0;
    const key = st.id + "|" + lod + "|" + side;
    return GEO[key] || (GEO[key] = st.foot != null ? buildOpen(st, lod, side) : buildShoe(st, lod));
  }

  // ------------------------------------------------------------ materials
  // a shoe is cloth on a body: the look-marked shared material (world/materials.js)
  function trimMat(hex) { const f = CBZ.bodyMat || CBZ.cmat; return f ? f(hex) : new THREE.MeshLambertMaterial({ color: hex }); }

  // ------------------------------------------------------------ fitting
  // what is stitched on it (a boot of the western store's), or nothing
  function artOn(m, G) {
    let a = m.userData.art; if (!G.art) { if (a) a.visible = false; return; }
    if (!a) { a = m.userData.art = new THREE.Mesh(G.art, CBZ.wornKit ? CBZ.wornKit.material(true, null) : new THREE.MeshLambertMaterial({ vertexColors: true })); a.name = "shoe_art"; a.receiveShadow = true; m.add(a); }
    a.geometry = G.art; a.visible = true;
  }
  /* A real shoe is the colour it is: its photograph near, its own hue far off, whatever the outfit paints
     (world/materials.js paintMesh asks here first: userData.scan). */
  function paint(m, hex) {
    const st = STYLES[m.userData.shoeStyle]; if (!st || !st.scan) return false;
    if (hex != null) m.userData.asked = hex;
    m.material = m.geometry.userData.shoe ? CBZ.shoepack.material() : trimMat(st.hue); return true;
  }
  // (put on before the pack was here: it is put on again)
  let bare = null; const RIG = new WeakMap();
  function later(rig) { if (!CBZ.shoepack || !CBZ.shoepack.coming()) return; if (!bare) { bare = []; CBZ.shoepack.whenReady(() => { const L = bare; bare = null; for (const w of L) { const r = w.deref(); if (!r) continue; r._fwWaits = false; r._fw.lod = 0; setLod(r, r._fwLod || 1); } }); } if (!rig._fwWaits) { rig._fwWaits = true; bare.push(new WeakRef(rig)); } }      // (weakly: while the file was on its way, or had failed, everybody who had ever walked by stayed in memory)
  /* Put `style` on a leg character.js built (leg.userData.foot is the ankle
     pivot group, foot.userData.dims its size). Reuses the slot mesh if there
     is one, so skinSlots.shoes / leg.userData.cap keep their identity. */
  function fit(leg, style, color, skin, side) {
    const foot = leg && leg.userData && leg.userData.foot;
    if (!foot) return null;
    const st = STYLES[legStyle(style, leg)] || STYLES.sneaker;
    const d = foot.userData.dims;
    const lod = foot.userData.lod || 1;
    const G = geometry(st.id, lod, side);
    let m = leg.userData.cap && leg.userData.cap.name === "shoe" ? leg.userData.cap : null;
    if (!m) {
      m = new THREE.Mesh(G.upper, trimMat(color));
      m.name = "shoe";
      m.castShadow = false; m.receiveShadow = true;
      foot.add(m);
      leg.userData.cap = m;
    } else m.geometry = G.upper;
    m.scale.set(d.W, d.H, d.D);
    m.position.set(0, -ANKLE_Y * d.H, -ANKLE_Z * d.D);
    m.userData.shoeStyle = st.id; m.userData.scan = !!st.scan;
    if (st.scan) paint(m); else if (m.material && m.material.name === "shoes") m.material = trimMat(m.userData.asked != null ? m.userData.asked : color);
    m.userData.shoeSide = side;
    m.userData.skinHex = skin;
    // children: the sole unit (its own colour) and a sandal's bare foot (skin)
    let tr = m.userData.trim, sk = m.userData.skinFoot;
    if (G.trim) {
      if (!tr) { tr = new THREE.Mesh(G.trim, trimMat(G.trimColor)); tr.name = "shoe_sole"; tr.castShadow = false; tr.receiveShadow = true; m.add(tr); m.userData.trim = tr; }
      tr.geometry = G.trim; tr.material = trimMat(G.trimColor); tr.visible = true;
    } else if (tr) tr.visible = false;
    if (G.skin && !(G.photo && !bareIn(leg))) {
      dressFoot(m, G.skin, skin);
    } else if (sk) sk.visible = false;
    artOn(m, G);
    if (st.scan && lod < 2 && !G.photo) { const r = RIG.get(foot); if (r) later(r); }
    foot.userData.flex = st.flex.slice();
    foot.userData.style = st.id;
    shin(leg);
    return m;
  }
  function dressFoot(m, geo, skin) {
    if (!geo) return; let sk = m.userData.skinFoot;
    if (!sk) { sk = new THREE.Mesh(geo, trimMat(skin)); sk.name = "shoe_foot"; sk.castShadow = false; sk.receiveShadow = true; m.add(sk); m.userData.skinFoot = sk; }
    sk.geometry = geo; sk.material = trimMat(skin); sk.visible = true;
  }
  // does one see a foot in it: a bare shin, a stocking. (A trouser hangs over the opening)
  function bareIn(leg) { const f = leg.userData.foot, S = f && STYLES[f.userData.style], l = leg.userData.lower, s = l && l.userData.limb; return !s || !!(S && S.open) || s.variant === "bare" || s.as === "hose"; }
  // WHERE THE LEG ENDS: bare skin at the ankle pivot, a trouser leg at this style's hem (inside a
  // boot, close to the ankle over a low shoe), one that hangs on the laces and behind the heel (fall, over)
  /* THE HEM LIES ON THE SHOE. A trouser leg was cut off level all round, and the laces, the tongue and the eyelets stood out
     through its front. How much higher the shoe holds it, at 0, 30, 60, 90 and 120 degrees round from the front, in hundredths
     of the shin: read off the shoe itself, once for a shoe and a cut of leg. */
  const LIFT = new Map();
  function lifted(leg, st, side) {
    const foot = leg.userData.foot, d = foot.userData.dims, low = leg.userData.lower, sp = low.userData.limb, G = geometry(st.id, 1, side), sx = Math.abs(low.scale.x) || 1, sz = Math.abs(low.scale.z) || 1;
    const key = [st.id, G.photo ? 1 : 0, side, String(sp.shape || "").split(",").slice(0, 3).join(","), Math.round(d.H / d.W * 30), Math.round(sp.w / d.W * 30), Math.round(sp.d / d.D * 30), Math.round(sp.len / d.W * 12), Math.round(sx * 25), Math.round(sz * 25)].join("|"); let L = LIFT.get(key); if (L !== undefined) return L;
    // The two hem samples at each angle are visited for every shoe triangle.
    // A flat buffer avoids a nested array iterator for each of those passes.
    const pts = new Float64Array(41 * 2 * 5), h = [0, 0, 0], y0 = foot.position.y - ANKLE_Y * d.H, z0 = foot.position.z - ANKLE_Z * d.D, up = [0, 0, 0, 0, 0], room = 0.0075;
    for (let k = -20, j = 0; k <= 20; k++) for (let m = 0; m < 2; m++, j += 5) {
      const al = k * Math.PI / 30, r = m ? 0.95 : 1.02; if (!CBZ.humanHemAt(leg, al, h)) return null;
      pts[j] = h[0] * r * sx / d.W; pts[j + 1] = (h[1] - y0) / d.H; pts[j + 2] = (h[2] * r * sz - z0) / d.D;
      pts[j + 3] = Math.abs(al); pts[j + 4] = -9;
    }
    for (const g of [G.upper, G.trim]) {
      if (!g || !g.attributes.position) continue; const P = g.attributes.position, X = g.index, n = X ? X.count : P.count;
      for (let i = 0; i < n; i += 3) {
        const a = X ? X.getX(i) : i, b = X ? X.getX(i + 1) : i + 1, c = X ? X.getX(i + 2) : i + 2, ax = P.getX(a), az = P.getZ(a), bx = P.getX(b) - ax, bz = P.getZ(b) - az, cx = P.getX(c) - ax, cz = P.getZ(c) - az, D = bx * cz - bz * cx; if (Math.abs(D) < 1e-9) continue;
        const ay = P.getY(a), by = P.getY(b) - ay, cy = P.getY(c) - ay;
        for (let j = 0; j < pts.length; j += 5) {
          const x = pts[j] - ax, z = pts[j + 2] - az, u = (x * cz - z * cx) / D, v = (bx * z - bz * x) / D;
          if (u < -0.02 || v < -0.02 || u + v > 1.04) continue;
          const y = ay + u * by + v * cy; if (y > pts[j + 4]) pts[j + 4] = y;
        }
      }
    }
    for (let j = 0; j < pts.length; j += 5) {
      if (pts[j + 4] < -8) continue;
      const need = ((pts[j + 4] - pts[j + 1]) * d.H + room) / sp.len, at = pts[j + 3] * 6 / Math.PI;
      for (let i = 0; i < 5; i++) if (Math.abs(at - i) < 0.75) up[i] = Math.max(up[i], need);
    }
    L = up.map((v) => Math.min(12, Math.ceil(v * 100))); for (let i = 3; i >= 0; i--) L[i] = Math.max(L[i], L[i + 1] - 1); L = L.some((v) => v > 0) ? L.join(",") : null; LIFT.set(key, L); return L;
  }
  function shin(leg) {
    const foot = leg && leg.userData.foot, st = foot && STYLES[foot.userData.style], lower = leg && leg.userData.lower, spec = lower && lower.userData.limb;
    if (!st || !spec || !CBZ.humanLegCut) return;
    // (a leg gathered at the ankle ends over the shoe's collar: it hangs on nothing)
    const hose = spec.as === "hose", hangs = st.fall && spec.end !== "rib" && spec.end !== "elas" && spec.as !== "close" && !hose && /^(cloth|suit)[MF]/.test(spec.shape || "");
    const d = foot.userData.dims, endY = spec.variant === "bare" || hose ? ANKLE_Y : hangs ? st.fall : st.hem;          // unit y above the sole
    CBZ.humanLegCut(leg, { tuck: !!st.tuck, over: hangs ? st.over : 0, len: Math.max(0.05, -(d.sole + endY * d.H)), lift: hangs ? (l) => lifted(l, st, sideOf(l)) : null });
    const m = leg.userData.cap, sk = m && m.userData.skinFoot;      // (a trouser leg turned up, or changed for shorts)
    if (st.scan && m && m.geometry.userData.shoe) { const G = geometry(st.id, 1, m.userData.shoeSide).skin; if (G && bareIn(leg)) dressFoot(m, G, m.userData.skinHex); else if (sk) sk.visible = false; }
  }

  /* WHO WEARS WHAT. `rec` = an outfit record (city/outfits.js CAT, the prison
     fits, a warlord kit) when the wardrobe dressed them; else the build
     colours. Deterministic per body (the rig's own phase seeds the roll). */
  function hash01(n, salt) {
    let h = ((n | 0) ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const BY_ID = {
    inmate: "slipon", inmate_cap: "slipon", inmate_tank: "slipon", inmate_orderly: "slipon", inmate_chapel: "slipon",
    corrections: "combat", warden: "oxford", swat: "combat", soldier: "combat", tactical: "combat", ski_patrol: "combat",
    firefighter: "combat", hunter: "work", ranger: "work", sheriff: "cowboy",
    construction: "work", hivis: "work", farmer: "cowboy", coveralls: "work", groundcrew: "work", pitcrew: "sneaker",
    fisherman: "work", janitor: "work", hiker: "work", marshal: "work", security: "combat", police: "combat",
    suit: "oxford", detail: "oxford", tuxedo: "oxford", office: "oxford", pilot: "oxford", waiter: "oxford",
    bartender: "oxford", driver: "oxford", cabincrew: "loafer", doctor: "loafer", mariner: "loafer", valet: "oxford",
    mailman: "sneaker", busdriver: "oxford", chef: "slipon", housekeeping: "slipon", scrubs: "sneaker", ems: "combat",
    lifeguard: "flipflop", athletic: "sneaker", racer: "sneaker", ski: "work", vendor: "sneaker",
    dress: "loafer", sundress: "sandal", blouse: "loafer", designer: "sneaker", leather: "combat",
    street: "sneaker", hoodie: "sneaker", tracksuit: "sneaker", wifebeater: "sneaker", puffer: "sneaker",
    denim_jacket: "work", varsity: "sneaker",
    onesie: "sneaker", pyjamas: "sneaker", romper: "sneaker", kidtee: "sneaker", kidhoodie: "sneaker",
    school: "oxford", schoolgirl: "loafer", pinafore: "loafer",
  };
  function styleFor(c, rec, rig) {
    c = c || {};
    const skin = rig && rig._fw ? rig._fw.skin : c.skin;
    if (c.shoes != null && skin != null && c.shoes === skin) return "bare";
    if (c.footwear && (STYLES[c.footwear] || ODD[c.footwear])) return c.footwear;
    // same person, same shoes: seeded by what they are wearing, not by chance
    const seed = ((c.shoes | 0) * 31 + (c.legs | 0) * 7 + (c.torso | 0) + (c.skin | 0) * 3) | 0;
    const R = (s) => hash01(seed, s);
    if (rec) {
      if (rec.footwear && (STYLES[rec.footwear] || ODD[rec.footwear])) return rec.footwear;
      const id = String(rec.id || "");
      if (/^gang:/.test(id)) return R(3) < 0.8 ? "sneaker" : "work";
      if (/^biz:/.test(id)) return R(3) < 0.75 ? "oxford" : "loafer";
      if (BY_ID[id]) {
        const s = BY_ID[id];
        if (s === "oxford" && rec.tier === "money" && R(4) < 0.35) return "loafer";
        if (s === "combat" && id === "police" && R(4) < 0.35) return "oxford";
        return s;
      }
      if (rec.camo || rec.kit || rec.belt) return "combat";
      if (rec.formal) return "oxford";
      if (rec.tier === "institution") return "slipon";
      if (rec.tier === "law") return "combat";
      if (rec.tier === "money" || rec.tier === "apex") return R(4) < 0.6 ? "oxford" : "loafer";
      if (rec.tier === "work") return R(4) < 0.6 ? "work" : "sneaker";
      if (rec.tier === "kid") return "sneaker";
      if (rec.tier === "fit") return R(4) < 0.5 ? "sneaker" : R(6) < 0.5 ? "loafer" : "oxford";
      return R(4) < 0.7 ? "sneaker" : "work";          // street, gang, a kit nobody named
    }
    if (c.stripes) return "slipon";
    if (c.badge) return "combat";
    if (c.gloss) return "oxford";
    if (rig && (rig.child || (rig.ageYears != null && rig.ageYears < 14))) return "sneaker";
    const r = R(5);
    return r < 0.55 ? "sneaker" : r < 0.75 ? "work" : r < 0.9 ? "oxford" : "loafer";
  }

  function sideOf(leg) { return leg && leg.position && leg.position.x < 0 ? 1 : -1; }   // the big toe points to the body's midline
  // his own (bought) shoes, or what goes with the outfit, and of those the real one
  function choose(rig, rec, c) {
    const own = rig._fw.own; if (own && STYLES[own] && !(rec && (rec.kit || rec.camo))) return own;
    const s = under(styleFor(c, rec, rig), rec), n = ((c.shoes | 0) * 31 + (c.legs | 0) * 7 + (c.torso | 0) + (c.skin | 0) * 3) | 0;
    return realOf(s, c.shoes != null ? c.shoes : 0x2b2b2b, hash01(n, 11));
  }
  /* THE SHOES HE BOUGHT: `id` one of shoepack's (null: off again), over whatever the outfit has for the feet. */
  function own(rig, id) {
    if (!rig || !rig._fw) return; const s = id && STYLES["real_" + id] ? "real_" + id : null; if ((rig._fw.own || null) === s) return;
    rig._fw.own = s; const c = rig._fw.c || { shoes: 0x2b2b2b, skin: rig._fw.skin }; rig._fw.style = null; restyle(rig, rig._fw.rec, c);
    for (const leg of [rig.parts.ll, rig.parts.rl]) if (leg.userData.cap && CBZ.paintMesh) CBZ.paintMesh(leg.userData.cap, c.shoes != null ? c.shoes : 0x2b2b2b);
  }
  // build-time: character.js calls this per rig
  function dress(rig, c) {
    if (!rig || !rig.parts) return;
    const skin = c.skin != null ? c.skin : 0xc99b80;
    rig._fw = { skin, style: null, lod: rig.parts.ll.userData.foot?.userData.lod || 1 };
    if (c.shoes == null) return;
    const style = choose(rig, null, c);
    rig._fw.style = style;
    for (const leg of [rig.parts.ll, rig.parts.rl]) { if (leg.userData.foot) RIG.set(leg.userData.foot, rig); fit(leg, style, c.shoes, skin, sideOf(leg)); }
    rig.skinSlots.shoes = [rig.parts.ll.userData.cap, rig.parts.rl.userData.cap].filter(Boolean);
  }
  // the wardrobe dressed this body: the right shoe for the job
  function restyle(rig, rec, colors) {
    if (!rig || !rig.parts || !rig._fw) return false;
    const c = colors || (rec && rec.colors) || {};
    rig._fw.rec = rec || null; rig._fw.c = c;
    const style = choose(rig, rec, c);
    if (style === rig._fw.style) return false;
    rig._fw.style = style;
    for (const leg of [rig.parts.ll, rig.parts.rl]) {
      const cap = leg.userData.cap;
      fit(leg, style, c.shoes != null ? c.shoes : 0x2b2b2b, rig._fw.skin, sideOf(leg));
      void cap;
    }
    return true;
  }
  // (after the outfit has painted both feet alike: each its own colour)
  function eachFoot(rig) {
    const O = rig && rig._fw && ODD[rig._fw.style]; if (!O) return;
    for (const leg of [rig.parts.ll, rig.parts.rl]) { const m = leg.userData.cap, hex = O[leg.position.x < 0 ? 0 : 1][1]; if (m && hex != null) m.material = trimMat(hex === "skin" ? dirty(rig._fw.skin) : hex); if (m && m.userData.shoeStyle === "rags" && m.userData.skinFoot) m.userData.skinFoot.material = trimMat(dirty(rig._fw.skin)); }
  }
  function setLod(rig, lod) {
    if (!rig || !rig._fw || !rig._fw.style) return;
    lod = lod >= 2 ? 2 : 1; rig._fwLod = lod;
    if (rig._fw.lod === lod) return;
    rig._fw.lod = lod;
    for (const leg of [rig.parts.ll, rig.parts.rl]) {
      const foot = leg.userData.foot, m = leg.userData.cap;
      if (!foot || !m) continue;
      foot.userData.lod = lod;
      const id = legStyle(rig._fw.style, leg), G = geometry(id, lod, sideOf(leg)), tr = m.userData.trim, sk = m.userData.skinFoot;
      m.geometry = G.upper;
      if (STYLES[id] && STYLES[id].scan) {
        paint(m); if (lod < 2 && !G.photo) later(rig);
        if (G.trim) { if (tr) { tr.geometry = G.trim; tr.material = trimMat(G.trimColor); tr.visible = true; } else fit(leg, id, m.userData.asked || 0, rig._fw.skin, sideOf(leg)); } else if (tr) tr.visible = false;
        if (G.skin && bareIn(leg)) dressFoot(m, G.skin, rig._fw.skin); else if (sk) sk.visible = false;
        continue;
      }
      if (tr && G.trim) tr.geometry = G.trim;
      if (sk && G.skin) sk.geometry = G.skin;
      artOn(m, G);
    }
  }

  CBZ.footwear = {
    version: 1,
    STYLES, ANKLE_Y, ANKLE_Z,
    geometry, fit, shin, dress, restyle, own, paint, realOf, eachFoot, ODD, styleFor, lod: setLod,
    styles: function () { return Object.keys(STYLES).filter((k) => !/_under$/.test(k)); },
  };
})();
