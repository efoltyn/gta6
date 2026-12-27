/* ============================================================
   city/rec_kit.js — what people play, train and keep their guns on.

   One of each, added to CBZ.officeKit and stood the same way (stand / put in
   city/office_kit.js; B.kit in the fit-out): all pieces are
   (box, x, y, z, fx, fz, o) with their front to +z, y the floor.

     pooltable   long side along local x; o.len, o.wide (outer), o.cloth, o.wood
     cuerack     on a wall behind it (back to -z), six cues
     barlight    y is the ceiling; o.drop to the shades' mouths, o.len
     piano       a grand, keyboard to +z; the bench is the caller's (its seat)
     treadmill   the runner steps on at +z and faces -z
     weightbench the bar over its head end at -z
     gunrack     four long guns standing in a wall rack, back to -z
     floorsafe   a strongbox off the item factory
     generator   0.6 x 1.05 m, its panel at local -x
     duffel      long side along x; o.open leaves its mouth gaping
     respirator  lying on its face, o.hang on a hook
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.officeKit) return;
  const O = CBZ.officeKit, stand = O.stand;
  const few = function () { return !!CBZ.isMobileDevice; };
  const face = function (fx, fz) { return Math.atan2(fx, fz); };
  const PI = Math.PI;

  // a flat outline [[x, z], ...] with its holes, `h` thick, its top at y
  function slab(k, out, holes, y, h, color, kind, ease) {
    const S = new THREE.Shape(out.map(function (p) { return new THREE.Vector2(p[0], p[1]); })), e = few() ? 0 : ease || 0;
    for (const q of holes || []) S.holes.push(new THREE.Path(q.map(function (p) { return new THREE.Vector2(p[0], p[1]); })));
    const g = new THREE.ExtrudeGeometry(S, { depth: h - 2 * e, bevelEnabled: e > 0, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: few() ? 1 : 2, steps: 1 });
    g.translate(0, 0, e); g.rotateX(PI / 2);
    k.push(g, color, kind || "solid", 0, y, 0);
  }
  function roundRect(hx, hz, r, n) {
    const o = [];
    for (let q = 0; q < 4; q++) for (let i = 0; i <= n; i++) { const a = q * PI / 2 + i / n * PI / 2; o.push([(q === 0 || q === 3 ? 1 : -1) * (hx - r) + Math.cos(a) * r, (q < 2 ? 1 : -1) * (hz - r) + Math.sin(a) * r]); }
    return o;
  }

  // ---- THE POOL TABLE -------------------------------------------------------
  // the playfield hx by hz with a round bite at each corner and in the middle
  // of each long side: what the wood of the rails is cut to
  function pocketed(hx, hz, rc, rs, n) {
    const o = [], C = 0.012;                              // the corner pockets' centres sit a little outside the corner
    const bite = function (cx, cz, r, a0, a1) { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
    const t = Math.asin(C / rc), w = Math.asin(0.024 / rs);
    bite(hx + C, hz + C, rc, -PI / 2 - t, PI + t - 0);     // (each bite the long way round, outside the field)
    bite(0, hz + 0.024, rs, -w, PI + w);
    bite(-hx - C, hz + C, rc, -t, 1.5 * PI + t);
    bite(-hx - C, -hz - C, rc, PI / 2 - t, 2 * PI + t);
    bite(0, -hz - 0.024, rs, PI - w, 2 * PI + w);
    bite(hx + C, -hz - C, rc, PI - t, 2.5 * PI + t);
    return o;
  }
  const BALL = [0xe3b21c, 0x1f4fae, 0xc42a22, 0x55267f, 0xe0701a, 0x1c6e42, 0x7c1b1b, 0x101113];
  function ball(k, x, y, z, n, sg) {
    const r = 0.0286, w = 0xf5f1e4, c = BALL[(n - 1) % 8], S = THREE.SphereGeometry, a = n * 1.7, b = n * 2.3;
    if (n < 9) k.push(new S(r, sg, sg >> 1, 0, PI * 2, 0, 2.3), n ? c : w, "gloss", x, y + r, z);      // (nobody sees what it stands on)
    else for (const q of [[0, 1.0, w], [1.0, PI - 2, c], [PI - 1.0, 1.0, w]]) k.push(new S(r, sg, sg > 9 ? 2 : 1, 0, PI * 2, q[0], q[1]), q[2], "gloss", x, y + r, z, a, 0, b);
    if (n && sg > 9) for (const e of [0, PI]) k.push(new S(r * 1.03, 7, 1, 0, PI * 2, 0, 0.42), w, "gloss", x, y + r, z, a + PI / 2 + e, 0, b);
  }
  function cue(k, x0, y0, z0, x1, y1, z1, wood) {        // butt to tip
    const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), L = d.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().multiplyScalar(1 / L)));
    const part = function (a, b, ra, rb, c) { const g = new THREE.CylinderGeometry(rb, ra, (b - a) * L, few() ? 5 : 7, 1, a > 0 && b < 1); g.translate(0, (a + b) / 2 * L, 0); k.push(g, c, "gloss", x0, y0, z0, e.x, e.y, e.z); };
    part(0, 0.02, 0.0135, 0.0145, 0x0d0d0e); part(0.02, 0.2, 0.0145, 0.0135, wood || 0x4a2416); part(0.2, 0.21, 0.0136, 0.0134, 0xe9e4d2); part(0.21, 0.42, 0.0132, 0.0118, 0x17181a); part(0.42, 0.43, 0.0122, 0.012, 0xc9ced2);
    part(0.43, 0.985, 0.0114, 0.0066, 0xd9b67c); part(0.985, 0.995, 0.0066, 0.0065, 0xf2efe4); part(0.995, 1, 0.0063, 0.0058, 0x2f6fae);
  }
  function pooltable(box, x, y, z, fx, fz, o) {
    o = o || {};
    const L = o.len || 2.54, W = o.wide || 1.4, CL = o.cloth == null ? 0x1f6b4a : o.cloth, WD = o.wood == null ? 0x4a2a1a : o.wood;
    return !!stand(box, ["pooltable", L, W, CL, WD].join("|"), function (k) {
      const m = few(), sg = m ? 6 : 12, n = m ? 3 : 6, hx = L / 2 - 0.16, hz = W / 2 - 0.16, BED = 0.79, TOP = 0.842, BR = 0xb99a56, DK = 0x070708;
      // six turned legs on brass feet, a cabinet that draws in under the rails, its moulding
      for (const a of L > 2.6 ? [-1, 0, 1] : [-1, 1]) for (const c of [-1, 1]) {
        const lx = a * (L / 2 - 0.27), lz = c * (W / 2 - 0.25);
        k.lathe(lx, 0.024, lz, m ? [[0.045, 0], [0.036, 0.06], [0.078, 0.31], [0.054, 0.43], [0.086, 0.5]] : [[0.046, 0], [0.05, 0.036], [0.036, 0.061], [0.05, 0.106], [0.078, 0.29], [0.07, 0.406], [0.052, 0.431], [0.078, 0.456], [0.09, 0.5]], WD, "gloss", sg);
        k.lathe(lx, 0, lz, [[0.04, 0], [0.037, 0.026]], BR, "metal", sg);
      }
      const side = [[-(W / 2 - 0.15), 0.52], [W / 2 - 0.15, 0.52], [W / 2 - 0.05, 0.75], [-(W / 2 - 0.05), 0.75]]; k.prof(side, -(L / 2 - 0.07), L / 2 - 0.07, WD, "gloss", m ? 0 : 0.004);
      k.box(0, 0.745, 0, L - 0.06, 0.022, W - 0.06, 0x2c1810, "gloss"); k.box(0, 0.525, 0, L - 0.12, 0.018, W - 0.28, 0x2c1810, "gloss");
      k.box(0, 0.62, W / 2 - 0.092, 0.2, 0.05, 0.004, BR, "metal", -0.41);                                              // the maker's plate
      // slate and cloth, the rails cut to the pockets, the cushions between them
      k.box(0, BED - 0.018, 0, L - 0.2, 0.036, W - 0.2, CL);
      const wood = pocketed(hx + 0.05, hz + 0.05, 0.064, 0.058, n);
      slab(k, roundRect(L / 2, W / 2, 0.09, m ? 2 : 6), [wood.slice().reverse()], TOP, 0.082, WD, "gloss", 0.007);
      const nose = function (x0, z0, x1, z1, nx, nz) {      // a cushion's plan: long against the wood, mitred to the pockets
        const tx = Math.sign(x1 - x0), tz = Math.sign(z1 - z0), q = [[x0, z0], [x1, z1], [x1 - tx * 0.045 + nx * 0.052, z1 - tz * 0.045 + nz * 0.052], [x0 + tx * 0.045 + nx * 0.052, z0 + tz * 0.045 + nz * 0.052]];
        slab(k, q, null, TOP - 0.004, m ? 0.048 : 0.022, CL, "solid"); if (m) return; const f = function (p) { return [p[0] - nx * 0.014, p[1] - nz * 0.014]; }; slab(k, [q[0], q[1], f(q[2]), f(q[3])], null, TOP - 0.02, 0.034, CL);
      };
      const cx = hx + 0.052, cz = hz + 0.052;
      for (const s of [-1, 1]) { nose(-hx + 0.03, s * cz, -0.06, s * cz, 0, -s); nose(0.06, s * cz, hx - 0.03, s * cz, 0, -s); nose(s * cx, -hz + 0.03, s * cx, hz - 0.03, -s, 0); }
      const P = []; for (const c of [-1, 1]) { for (const a of [-1, 1]) P.push([a * (hx + 0.062), c * (hz + 0.062), 0.0625, 0]); P.push([0, c * (hz + 0.074), 0.0565, 1]); }
      for (const p of P) {
        // the hole, its leather, the brass casting round the wood
        k.push(new THREE.CircleGeometry(p[2], sg).rotateX(-PI / 2), DK, "solid", p[0], BED + 0.0035, p[1]);
        k.lathe(p[0], BED + 0.004, p[1], [[p[2], 0], [p[2] - 0.006, 0.02], [p[2] - 0.001, 0.034]].reverse(), 0x24140d, "gloss", sg);
        const arc = p[3] ? PI * 0.95 : PI * 1.35, g = new THREE.TorusGeometry(p[2] + 0.004, 0.006, m ? 3 : 4, m ? 6 : 12, arc); g.rotateZ(-arc / 2); g.rotateX(PI / 2);
        k.push(g, BR, "metal", p[0], TOP - 0.001, p[1], 0, -(p[3] ? Math.sign(p[1]) * PI / 2 : Math.sign(p[1]) * (p[0] > 0 ? PI / 4 : PI * 0.75)), 0);
      }
      const sight = function (a, b, along) { k.push(new THREE.CircleGeometry(0.0085, 4).rotateX(-PI / 2), 0xeee6cc, "gloss", a, TOP + 0.0012, b, 0, 0, 0, along ? 1 : 0.6, 1, along ? 0.6 : 1); };
      // the sights, a triangle's worth of balls on the foot spot, the cue ball, two cues, chalk
      for (const c of [-1, 1]) { for (let i = -3; i <= 3; i++) if (i) sight(i * hx / 4, c * (W / 2 - 0.055), 1); for (let i = -1; i <= 1; i++) sight(c * (L / 2 - 0.055), i * hz / 2, 0); }
      const ORD = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15], bs = m ? 7 : 11; let i = 0;
      for (let r = 0; r < 5; r++) for (let q = 0; q <= r; q++) ball(k, hx / 2 + r * 0.0497, BED, (q - r / 2) * 0.0574, ORD[i++], bs);
      ball(k, -hx / 2, BED, 0.06, 0, bs);
      cue(k, -L / 2 + 0.2, TOP + 0.014, -W / 2 + 0.09, L / 2 - 0.92, BED + 0.008, 0.12); k.box(L * 0.21, TOP + 0.011, W / 2 - 0.05, 0.022, 0.022, 0.022, 0x2f6fae); k.box(L * 0.21, TOP + 0.0225, W / 2 - 0.05, 0.017, 0.002, 0.017, 0x1f4f80);
    }, x, y, z, face(fx, fz), [[0, 0, 0, L, 0.84, W]]);
  }
  function cuerack(box, x, y, z, fx, fz, o) {
    const WD = (o && o.wood) || 0x4a2a1a;
    return !!stand(box, "cuerack|" + WD, function (k) {
      const e = few() ? 0 : 0.004;
      k.pill(0, 1.13, 0.011, 0.72, 1.36, 0.022, WD, "gloss", 0, 4, 0.06, 0, 0, e); k.pill(0, 1.13, 0.024, 0.6, 1.2, 0.006, 0x2c1810, "gloss", 0, 4, 0.04);
      k.pill(0, 0.5, 0.075, 0.72, 0.13, 0.05, WD, "gloss", -PI / 2, 3, 0.03, 0, 0, e); k.pill(0, 1.62, 0.055, 0.72, 0.09, 0.03, WD, "gloss", -PI / 2, 3, 0.02, 0, 0, e);
      for (let i = 0; i < 6; i++) if (i !== 4) cue(k, -0.275 + i * 0.11, 0.526, 0.085, -0.275 + i * 0.11, 1.97, 0.055, [0x4a2416, 0x1a1a1c, 0x5c1a1a, 0x23324a, 0, 0x6a4a22][i]);
      const t = 0.165; for (let i = 0; i < 3; i++) { const a = i * PI * 2 / 3 + PI / 2; k.box(Math.cos(a + PI / 3) * t * 0.5, 1.12 + Math.sin(a + PI / 3) * t * 0.5, 0.032, t * 1.74, 0.012, 0.03, 0x17181a, "gloss", 0, 0, a + PI / 3 + PI / 2); }
      for (const s of [-1, 1]) k.cyl(s * 0.31, 1.13, 0.024, 0.008, 0.008, 0.006, 0xb99a56, "metal", PI / 2, 0, 0, 10);
    }, x, y, z, face(fx, fz));
  }
  function barlight(box, x, y, z, fx, fz, o) {
    o = o || {}; const drop = Math.round((o.drop || 1.1) * 10) / 10, L = Math.round((o.len || 1.5) * 10) / 10, SH = o.shade == null ? 0x1a4b34 : o.shade;
    return !!stand(box, ["barlight", drop, L, SH].join("|"), function (k) {
      const BR = 0xb99a56, sg = few() ? 14 : 28, b = -drop + 0.26; k.pill(0, -0.012, 0, L * 0.62, 0.1, 0.024, BR, "metal", PI / 2, 4, 0.03);
      for (const s of [-1, 1]) { k.cyl(s * L * 0.26, b / 2, 0, 0.0055, 0.0055, -b, BR, "metal", 0, 0, 0, 8); k.sphere(s * L * 0.5, b, 0, 0.02, BR, "metal"); }
      k.cyl(0, b, 0, 0.012, 0.012, L, BR, "metal", 0, 0, PI / 2, 12);
      for (let i = -1; i <= 1; i++) {
        const u = i * L * 0.36; k.cyl(u, b - 0.03, 0, 0.022, 0.03, 0.06, BR, "metal", 0, 0, 0, 14);
        k.lathe(u, -drop, 0, [[0.165, 0], [0.163, 0.012], [0.15, 0.06], [0.115, 0.12], [0.06, 0.165], [0.03, 0.18], [0, 0.182]], SH, "gloss", sg); k.lathe(u, -drop, 0, [[0, 0.172], [0.055, 0.155], [0.11, 0.112], [0.145, 0.055], [0.16, 0.001]], 0xf3efe2, "glow", sg); k.torus(u, -drop + 0.001, 0, 0.164, 0.003, BR, "metal", PI / 2, 0, 0, null, sg);
        k.sphere(u, -drop + 0.085, 0, 0.035, 0xfff6dc, "glow");
      }
    }, x, y, z, face(fx, fz));
  }

  // ---- THE GRAND: the bass side straight, the tail round, the treble side curving in to the keys
  function wing(i) {
    const o = [], n = few() ? 6 : 14, xL = -0.75 + i, xR = 0.75 - i, zt = -1.28 + i, bez = function (a, b, c, d) { for (let q = 1; q <= n; q++) { const t = q / n, u = 1 - t; o.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]); } };
    o.push([xL, 0.72], [xL, zt + 0.3]); bez([xL, zt + 0.3], [xL, zt + 0.02], [xL + 0.18, zt], [xL + 0.36, zt]); bez([xL + 0.36, zt], [0.12 - i, zt], [0.02 - i, -0.66], [0.3 - i, -0.42]); bez([0.3 - i, -0.42], [0.55 - i, -0.22], [xR, -0.06], [xR, 0.22]); o.push([xR, 0.72]);
    return o;
  }
  function piano(box, x, y, z, fx, fz) {
    return !!stand(box, "piano", function (k) {
      const m = few(), B = 0x0c0c0e, BR = 0xb99a56, sg = m ? 10 : 20, e = 0.005;
      slab(k, wing(0), [wing(0.035).reverse()], 1.0, 0.3, B, "gloss", e); slab(k, wing(0.004), null, 0.74, 0.03, B, "gloss"); slab(k, wing(0.035), null, 0.9, 0.012, 0xb98a4c, "gloss");      // rim, bottom, soundboard
      // the iron plate: struts from the pin block to the tail, the strings over it
      k.box(0, 0.925, 0.5, 1.4, 0.03, 0.26, 0xb39245, "metal"); for (const s of [[-0.66, -0.9], [-0.3, -1.1], [0.02, -0.72], [0.33, -0.36]]) { const d = 0.4 - s[1]; k.box(s[0] - 0.02, 0.93, 0.4 - d / 2, 0.03, 0.022, d, 0xb39245, "metal"); }
      for (let i = 0; i < (m ? 14 : 34); i++) { const u = -0.69 + i * 1.34 / (m ? 14 : 34), t = u < 0.02 ? -1.08 + Math.max(0, u + 0.35) * 0.5 : -0.72 + (u - 0.02) * 1.32; k.box(u, 0.952, (0.46 + t) / 2, i % 3 ? 0.002 : 0.0035, 0.002, 0.46 - t, u < -0.3 ? 0xa8683a : 0xcfd2d4, "metal"); }
      for (let i = 0; i < (m ? 0 : 44); i++) k.cyl(-0.66 + i * 0.03, 0.95, 0.5 + (i % 3) * 0.03, 0.0035, 0.0035, 0.02, 0xd4d7d9, "metal", 0, 0, 0, 5);
      // the lid up on its stick, its front leaf folded back over it
      const LID = 0.68, lift = function (g, y0) { g.translate(0.75, y0, 0); g.rotateZ(LID); g.translate(-0.75, 1.012, 0); return g; };
      const S = new THREE.Shape(wing(-0.012).map(function (p) { return new THREE.Vector2(p[0], Math.min(p[1], 0.36)); })), lg = new THREE.ExtrudeGeometry(S, { depth: 0.018, bevelEnabled: false }); lg.rotateX(PI / 2); k.push(lift(lg, 0.018), B, "gloss");
      { const g = new THREE.BoxGeometry(1.5, 0.018, 0.36); g.translate(0, 0, 0.18); k.push(lift(g, 0.029), B, "gloss"); }
      { const x1 = -0.75 + 1.4 * Math.cos(LID), y1 = 1.012 + 1.4 * Math.sin(LID), dx = x1 - 0.7, dy = y1 - 0.99; k.cyl((x1 + 0.7) / 2, (y1 + 0.99) / 2, 0.1, 0.01, 0.012, Math.hypot(dx, dy), B, "gloss", 0, 0, -Math.atan2(dx, dy), 10); }
      // the keyboard between its cheeks, the fall board leaning back, the desk and a score
      k.box(0, 0.735, 0.86, 1.5, 0.05, 0.3, B, "gloss"); for (const s of [-1, 1]) { k.prof([[0.7, 0.71], [1.0, 0.71], [1.0, 0.81], [0.9, 0.86], [0.72, 1.0], [0.7, 1.0]], s > 0 ? 0.665 : -0.75, s > 0 ? 0.75 : -0.665, B, "gloss", m ? 0 : 0.004); }
      k.box(0, 0.745, 1.0, 1.33, 0.07, 0.014, B, "gloss"); k.box(0, 0.885, 0.755, 1.33, 0.17, 0.014, B, "gloss", -0.2); k.box(0, 0.93, 0.756, 0.16, 0.014, 0.004, BR, "metal", -0.2); k.box(0, 0.79, 0.79, 1.32, 0.012, 0.01, 0x7a1f22);
      const kw = 1.32 / 52; for (let i = 0; i < 52; i++) k.box(-0.66 + (i + 0.5) * kw, 0.774, 0.917, kw - 0.0016, 0.024, 0.148, 0xf6f2e6, "gloss");
      for (let i = 0; i < 51; i++) { const q = i % 7; if (q === 1 || q === 4) continue; k.box(-0.66 + (i + 1) * kw, 0.791, 0.892, 0.011, 0.024, 0.096, 0x0a0a0b, "gloss"); }
      k.box(0, 1.012, 0.6, 1.42, 0.012, 0.24, B, "gloss"); k.pill(0, 1.13, 0.58, 0.72, 0.23, 0.014, B, "gloss", -0.24, 4, 0.05); k.box(0, 1.028, 0.62, 0.72, 0.02, 0.05, B, "gloss");
      for (const s of [-1, 1]) { k.box(s * 0.106, 1.14, 0.595, 0.21, 0.29, 0.004, 0xf4f0e2, "solid", -0.24, s * 0.05); for (let i = 0; i < (m ? 3 : 6); i++) for (let j = 0; j < 2; j++) k.box(s * 0.106, 1.24 - i * 0.043 - j * 0.012, 0.6 + 0.029 - i * 0.0105 - 0.0 - j * 0.003 - 0.004, 0.17, 0.003, 0.001, 0x4a4a4c, "solid", -0.24, s * 0.05); }
      // three legs on brass castors, the lyre with its pedals
      for (const q of [[-0.6, 0.66], [0.6, 0.66], [-0.36, -0.9]]) { k.lathe(q[0], 0.09, q[1], [[0.03, 0], [0.034, 0.02], [0.04, 0.3], [0.062, 0.52], [0.066, 0.56], [0.078, 0.57], [0.078, 0.63]], B, "gloss", sg); k.cyl(q[0], 0.03, q[1], 0.03, 0.03, 0.02, BR, "metal", 0, 0, PI / 2, 14); k.lathe(q[0], 0.045, q[1], [[0.02, 0], [0.034, 0.03], [0.034, 0.05]], BR, "metal", 14); }
      for (const s of [-1, 1]) { k.tube([[s * 0.05, 0.71, 0.56], [s * 0.1, 0.52, 0.56], [s * 0.05, 0.32, 0.56], [s * 0.1, 0.17, 0.56]], 0.014, B, "gloss", 14, 8); k.tube([[s * 0.09, 0.15, 0.52], [s * 0.05, 0.45, 0.38], [0, 0.71, 0.26]], 0.005, BR, "metal", 6, 6); }
      k.pill(0, 0.13, 0.57, 0.3, 0.1, 0.09, B, "gloss", 0, 4, 0.02); for (let i = -1; i <= 1; i++) k.pill(i * 0.075, 0.1, 0.665, 0.032, 0.12, 0.009, BR, "metal", -PI / 2 + 0.1, 5, 0.015);
    }, x, y, z, face(fx, fz), [[0, 0.12, 0, 1.5, 1.0, 1.8], [-0.25, -1.03, 0, 0.9, 1.0, 0.5]]);
  }

  // ---- THE GYM ----------------------------------------------------------------
  function treadmill(box, x, y, z, fx, fz) {
    return !!stand(box, "treadmill", function (k) {
      const G = 0x2b2f34, S = 0xb9bfc5, D = 0x121315, m = few(), e = m ? 0 : 0.008, sg = m ? 10 : 18;
      for (const s of [-1, 1]) { k.pill(s * 0.345, 0.135, 0.14, 0.1, 1.66, 0.07, S, "metal", -PI / 2, 3, 0.03, 0, 0, e); k.box(s * 0.345, 0.1715, 0.16, 0.06, 0.004, 1.5, D); k.cyl(s * 0.33, 0.05, 0.86, 0.05, 0.05, 0.04, D, "solid", 0, 0, PI / 2, sg); k.cyl(s * 0.36, 0.035, -0.78, 0.035, 0.035, 0.07, D, "solid", 0, 0, 0, sg); }
      k.box(0, 0.1, 0.12, 0.62, 0.06, 1.6, 0x1c1e21); k.box(0, 0.15, 0.14, 0.54, 0.012, 1.58, D); for (const q of [-0.65, 0.93]) k.cyl(0, 0.125, q, 0.032, 0.032, 0.54, D, "solid", 0, 0, PI / 2, sg); k.box(0, 0.1566, 0.14, 0.004, 0.0012, 1.56, 0x3a3d40);
      k.prof([[-0.98, 0.06], [-0.6, 0.06], [-0.6, 0.18], [-0.68, 0.24], [-0.88, 0.26], [-0.98, 0.18]], -0.38, 0.38, G, "gloss", m ? 0 : 0.015);                                    // the motor's hood
      for (const s of [-1, 1]) { k.tube([[s * 0.385, 0.12, -0.72], [s * 0.4, 0.6, -0.8], [s * 0.4, 1.02, -0.86], [s * 0.36, 1.16, -0.86]], 0.032, S, "metal", 14, m ? 6 : 10); k.tube([[s * 0.385, 1.0, -0.84], [s * 0.385, 1.02, -0.6], [s * 0.385, 0.98, -0.24]], 0.02, D, "solid", 8, 8); k.sphere(s * 0.385, 0.98, -0.24, 0.021, D, "solid"); }
      k.pill(0, 1.24, -0.86, 0.84, 0.36, 0.07, G, "gloss", -0.32, 4, 0.05, 0, 0, e); k.box(0, 1.262, -0.8215, 0.42, 0.24, 0.004, "vitals", "screen", -0.32);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.pill(s * 0.3, 1.33 - i * 0.05, -0.826 + (1 - i) * -0.016 + 0.012, 0.09, 0.03, 0.008, i === 3 && s > 0 ? 0xc22a22 : 0x555b61, "gloss", -0.32, 2, 0.008);
      k.box(0, 1.08, -0.755, 0.5, 0.05, 0.05, G, "gloss", -0.32); k.box(0, 1.1, -0.725, 0.06, 0.02, 0.02, 0xd0261f, "gloss"); k.tube([[0, 1.09, -0.72], [0.04, 0.98, -0.66], [0.09, 0.9, -0.62]], 0.0025, 0xd0261f, "solid", 6, 4);
      k.cyl(0.24, 1.03, -0.79, 0.04, 0.036, 0.11, D, "gloss", 0, 0, 0, sg); k.lathe(0.24, 1.0, -0.79, [[0.028, 0], [0.032, 0.01], [0.032, 0.15], [0.02, 0.17], [0.016, 0.195], [0, 0.195]], 0x3a7fb8, "gloss", sg);
    }, x, y, z, face(fx, fz), [[0, 0.05, 0, 0.8, 0.24, 1.9], [0, -0.84, 0.24, 0.86, 1.2, 0.2]]);
  }
  function plate(k, x, y, z, r, w, c, sg) {               // an iron disc on a bar along x
    k.lathe(x - w / 2, y, z, [[0.026, 0], [r * 0.34, 0], [r * 0.38, w * 0.2], [r * 0.78, w * 0.2], [r * 0.84, 0], [r * 0.97, 0], [r, w * 0.15], [r, w * 0.85], [r * 0.97, w], [r * 0.84, w], [r * 0.78, w * 0.8], [r * 0.38, w * 0.8], [r * 0.34, w], [0.026, w]], c, "gloss", sg, 0, 0, -PI / 2);
  }
  function dumbbell(k, x, y, z, ry, s) {
    const c = Math.cos(ry), d = Math.sin(ry); k.cyl(x, y, z, 0.014, 0.014, 0.15, 0xc3c8cd, "metal", 0, ry, PI / 2, 10);
    for (const e of [-1, 1]) { k.cyl(x + e * c * 0.1, y, z - e * d * 0.1, 0.055 * s, 0.055 * s, 0.062, 0x141517, "gloss", 0, ry, PI / 2, 6); k.cyl(x + e * c * 0.133, y, z - e * d * 0.133, 0.03, 0.03, 0.006, 0xaab0b6, "metal", 0, ry, PI / 2, 12); }
  }
  function weightbench(box, x, y, z, fx, fz) {
    return !!stand(box, "weightbench", function (k) {
      const F = 0x2b2f34, m = few(), sg = m ? 14 : 28, P = 0x17181b, S = 0xc3c8cd;
      k.pill(0, 0.445, 0.3, 0.28, 1.22, 0.065, P, "gloss", -PI / 2, 5, 0.09, 0, 0, m ? 0 : 0.012); k.box(0, 0.395, 0.3, 0.07, 0.05, 1.1, F, "gloss"); k.box(0, 0.4135, 0.3, 0.24, 0.012, 1.1, 0x5a4a38);
      for (const q of [-0.2, 0.78]) { k.box(0, 0.2, q, 0.06, 0.36, 0.06, F, "gloss"); k.box(0, 0.03, q, 0.52, 0.05, 0.06, F, "gloss"); for (const e of [-1, 1]) k.box(e * 0.255, 0.03, q, 0.025, 0.055, 0.066, 0x0e0e0f); }
      for (const e of [-1, 1]) {
        k.box(e * 0.5, 0.56, -0.36, 0.06, 1.08, 0.06, F, "gloss"); k.box(e * 0.5, 0.03, -0.3, 0.06, 0.05, 0.62, F, "gloss"); for (let i = 0; i < 9; i++) k.cyl(e * 0.5, 0.5 + i * 0.065, -0.3295, 0.009, 0.009, 0.002, 0x0a0a0b, "solid", PI / 2, 0, 0, 8);
        k.box(e * 0.5, 0.93, -0.295, 0.05, 0.05, 0.08, S, "metal"); k.box(e * 0.5, 0.965, -0.26, 0.05, 0.08, 0.014, S, "metal"); k.box(e * 0.5, 0.76, -0.23, 0.045, 0.035, 0.2, F, "gloss"); k.box(e * 0.5, 0.79, -0.14, 0.045, 0.05, 0.02, F, "gloss");
        plate(k, e * 0.72, 0.972, -0.29, 0.225, 0.045, 0x1c1d1f, sg); plate(k, e * 0.77, 0.972, -0.29, 0.225, 0.045, 0x1c1d1f, sg); plate(k, e * 0.812, 0.972, -0.29, 0.16, 0.034, 0x1c1d1f, sg); k.cyl(e * 0.86, 0.972, -0.29, 0.032, 0.032, 0.03, 0xb03024, "gloss", 0, 0, PI / 2, 14);
        k.cyl(e * 0.87, 0.972, -0.29, 0.025, 0.025, 0.42, S, "metal", 0, 0, PI / 2, 16); k.cyl(e * 0.67, 0.972, -0.29, 0.038, 0.038, 0.03, S, "metal", 0, 0, PI / 2, 16);
      }
      k.box(0, 0.35, -0.36, 1.0, 0.05, 0.05, F, "gloss"); k.cyl(0, 0.972, -0.29, 0.0145, 0.0145, 1.36, S, "metal", 0, 0, PI / 2, 12); for (const e of [-1, 1]) k.cyl(e * 0.36, 0.972, -0.29, 0.0152, 0.0152, 0.3, 0x8d9399, "metal", 0, 0, PI / 2, 12);
      dumbbell(k, 0.42, 0.055, 0.42, 0.5, 1); dumbbell(k, 0.5, 0.055, 0.66, -0.2, 1);
      k.lathe(-0.44, 0, 0.5, [[0.026, 0.004], [0.2, 0.004], [0.225, 0.012], [0.225, 0.036], [0.21, 0.044], [0.08, 0.044], [0.075, 0.04], [0.026, 0.04]], 0x1c1d1f, "gloss", sg);
    }, x, y, z, face(fx, fz), [[0, 0.3, 0, 0.5, 0.48, 1.24], [0, -0.33, 0, 1.1, 1.08, 0.16]]);
  }

  // ---- GUNS AND CASH ------------------------------------------------------------
  // the weapon factory's own long guns, muzzle up in notched rests
  function gunrack(box, x, y, z, fx, fz, o) {
    const G = (o && o.guns) || ["ak47", "carbine", "shotgun", "ak47"];
    return !!stand(box, "gunrack|" + G.join(), function (k) {
      const W = 0x5a3a24, D = 0x3a2416, m = few(), e = m ? 0 : 0.006, seat = CBZ.storeFixtureKit.seat;
      k.pill(0, 0.76, 0.012, 1.4, 1.48, 0.024, W, "gloss", 0, 3, 0.03, 0, 0, e); for (let i = 1; i < 5; i++) k.box(-0.7 + i * 0.28, 0.76, 0.0245, 0.004, 1.44, 0.002, D);
      k.box(0, 0.09, 0.15, 1.4, 0.03, 0.26, D, "gloss"); k.box(0, 0.13, 0.275, 1.4, 0.07, 0.02, W, "gloss"); for (const s of [-1, 1]) k.prof([[0.02, 0], [0.28, 0], [0.28, 0.16], [0.2, 0.2], [0.02, 0.34]], s * 0.69 - 0.012, s * 0.69 + 0.012, W, "gloss");
      k.box(0, 1.02, 0.06, 1.36, 0.05, 0.075, D, "gloss");
      for (let i = 0; i < G.length; i++) {
        const u = -0.51 + i * 0.34; for (const s of [-1, 1]) k.cyl(u + s * 0.036, 1.02, 0.115, 0.012, 0.012, 0.06, 0x23150d, "gloss", PI / 2, 0, 0, 10); k.box(u, 0.108, 0.16, 0.09, 0.008, 0.16, 0x33452f);
        let g = null; try { g = CBZ.buildActorWeapon && CBZ.buildActorWeapon(G[i]); } catch (err) { g = null; }
        if (!g || !seat) continue;
        g.rotation.set(0, 0, 0); g.position.set(0, 0, 0); g.scale.setScalar((CBZ.weaponWorldScale && CBZ.weaponWorldScale(g.userData.weaponId || G[i])) || 0.95);
        k.absorb(seat(g, function (t, mm) { mm.rotation.set(PI / 2, -PI / 2, 0, "YXZ"); }, "min"), u, 0.113, 0.15, -0.05, 0, 0);
      }
    }, x, y, z, face(fx, fz), [[0, 0.15, 0, 1.4, 1.5, 0.3]]);
  }
  function floorsafe(box, x, y, z, fx, fz, o) {
    const W = (o && o.w) || 0.62, H = (o && o.h) || 0.75, D = (o && o.d) || 0.58;
    return !!stand(box, ["floorsafe", W, H, D].join("|"), function (k) {
      let s = null; try { s = CBZ.itemAssetBaked && CBZ.itemAssetBaked(null, null, null, { kind: "safe", w: W, h: H, d: D, grade: "office" }); } catch (e) { s = null; }
      if (s) k.absorb(s, 0, 0, 0); else k.pill(0, H / 2, 0, W, H, D, 0x2e3236, "gloss", 0, 3, 0.02);
    }, x, y, z, face(fx, fz), [[0, 0, 0, W, H, D]]);
  }
  function generator(box, x, y, z, fx, fz) {
    return !!stand(box, "generator", function (k) {
      const T = 0x1c1e21, Y = 0xd9a21b, E = 0x3a3f44, A = 0xa9afb5, m = few(), sg = m ? 12 : 24, q = m ? 6 : 9, L = 0.5, D = 0.27, e = m ? 0 : 0.014;
      // the frame: two bent hoops tied across, the barrow handles, wheels and feet
      for (const s of [-1, 1]) { const c = s * D; k.tube([[-L + 0.06, 0.1, c], [L - 0.06, 0.1, c], [L, 0.16, c], [L, 0.62, c], [L - 0.06, 0.68, c], [-L + 0.06, 0.68, c], [-L, 0.62, c], [-L, 0.16, c], [-L + 0.06, 0.1, c]], 0.0165, T, "gloss", m ? 24 : 60, q); k.tube([[-L, 0.6, c], [-L - 0.16, 0.6, c], [-L - 0.34, 0.6, c]], 0.0125, T, "gloss", 4, q); k.cyl(-L - 0.29, 0.6, c, 0.019, 0.019, 0.12, 0x0d0d0e, "solid", 0, 0, PI / 2, 12);
        k.cyl(0.36, 0.115, s * 0.33, 0.115, 0.115, 0.06, 0x131314, "solid", PI / 2, 0, 0, sg); k.cyl(0.36, 0.115, s * 0.3605, 0.06, 0.06, 0.004, 0xc3c8cd, "metal", PI / 2, 0, 0, 16); k.box(-0.4, 0.05, s * 0.22, 0.05, 0.1, 0.05, 0x0f0f10); }
      k.cyl(0.36, 0.115, 0, 0.01, 0.01, 0.66, A, "metal", PI / 2, 0, 0, 8); for (const u of [-0.42, 0.42]) for (const h of [0.1, 0.68]) k.cyl(u, h, 0, 0.0145, 0.0145, D * 2, T, "gloss", PI / 2, 0, 0, q);
      // the tank with its cap and gauge, the engine with its fins and pull start, the alternator, the silencer
      k.pill(0, 0.585, 0, 0.84, 0.48, 0.17, Y, "gloss", -PI / 2, 5, 0.07, 0, 0, e * 2.2); k.lathe(-0.2, 0.665, 0.06, [[0.05, 0], [0.05, 0.02], [0.044, 0.03], [0, 0.03]], 0x141416, "gloss", sg); k.cyl(0.05, 0.668, 0.06, 0.02, 0.02, 0.008, 0xe9ecee, "gloss", 0, 0, 0, 14); k.box(0, 0.585, 0.2415, 0.3, 0.05, 0.002, 0x141416);
      k.box(0.13, 0.24, 0, 0.26, 0.2, 0.28, E, "gloss"); k.cyl(0.16, 0.42, -0.02, 0.07, 0.07, 0.14, E, "metal", 0, 0, 0, sg); for (let i = 0; i < 6; i++) k.pill(0.16, 0.36 + i * 0.022, -0.02, 0.22, 0.21, 0.006, 0x565c62, "metal", -PI / 2, 3, 0.03);
      k.lathe(0.13, 0.27, 0.14, [[0.12, 0], [0.12, 0.05], [0.1, 0.075], [0.04, 0.082], [0, 0.082]], 0x1b1d20, "gloss", sg, PI / 2); for (let i = 0; i < 10; i++) { const a = i * PI / 5; k.box(0.13 + Math.cos(a) * 0.072, 0.27 + Math.sin(a) * 0.072, 0.2175, 0.05, 0.008, 0.006, 0x050506, "solid", 0, 0, a); } k.pill(0.2, 0.4, 0.2, 0.09, 0.022, 0.022, 0x0f0f10, "gloss", 0, 4); k.tube([[0.2, 0.39, 0.2], [0.19, 0.36, 0.215]], 0.004, 0x0f0f10, "solid", 2, 5);
      k.lathe(-0.33, 0.27, 0, [[0.06, 0], [0.13, 0.012], [0.14, 0.03], [0.14, 0.25], [0.15, 0.255], [0.15, 0.275], [0.12, 0.31]], A, "metal", sg, 0, 0, -PI / 2); for (let i = 0; i < 12; i++) { const a = i * PI / 6; k.box(-0.18, 0.27 + Math.sin(a) * 0.141, Math.cos(a) * 0.141, 0.18, 0.01, 0.01, 0x868d93, "metal", a); }
      k.pill(0.4, 0.42, -0.08, 0.13, 0.32, 0.13, 0x6a7076, "metal", -PI / 2, 5, 0.05, 0, 0, e); k.tube([[0.4, 0.42, -0.24], [0.4, 0.43, -0.29], [0.42, 0.45, -0.31]], 0.014, 0x4a4f54, "metal", 6, 8);
      // the panel at the end: outlets, breaker, meter, running lamp
      k.pill(-0.47, 0.36, 0, 0.42, 0.24, 0.05, 0x26292d, "gloss", 0, 3, 0.02, -PI / 2, 0, 0.004); for (let i = 0; i < 3; i++) { const c = -0.13 + i * 0.1; k.cyl(-0.4975, 0.32, c, 0.032, 0.032, 0.008, 0x0d0e10, "gloss", 0, 0, PI / 2, 18); for (const s of [-1, 1]) k.box(-0.502, 0.32, c + s * 0.01, 0.002, 0.012, 0.004, 0x9aa0a6, "metal"); }
      k.box(-0.4975, 0.42, -0.12, 0.008, 0.045, 0.05, 0xeef0ea, "gloss"); k.box(-0.5, 0.42, 0.0, 0.016, 0.03, 0.02, 0xc22a22, "gloss"); k.cyl(-0.4975, 0.42, 0.08, 0.008, 0.008, 0.006, CBZ.screens ? CBZ.screens.lamp(0x48e07a) : 0x48e07a, "glow", 0, 0, PI / 2, 10);
    }, x, y, z, face(fx, fz), [[0, 0, 0, 1.05, 0.7, 0.6]]);
  }
  function duffel(box, x, y, z, fx, fz, o) {
    const open = !!(o && o.open), C = (o && o.color) || 0x2d3128;
    return !!stand(box, ["duffel", open, C].join("|"), function (k) {
      const WB = 0x17180f, m = few(), n = m ? 12 : 26, sg = m ? 12 : 22, H = 0.31, R = 0.17;
      // a soft tube along x: flat where it lies, sagging in the middle, gathered at the ends
      const P = [], N = [], U = [], idx = [], ring = function (t) { return 0.86 + 0.14 * Math.sin(t * PI) - 0.05 * Math.sin(t * PI * 3); };
      for (let i = 0; i <= n; i++) for (let j = 0; j <= sg; j++) { const t = i / n, a = j / sg * PI * 2, w = ring(t), c = Math.cos(a), s = Math.sin(a), wr = 1 + 0.018 * Math.sin(i * 2.1 + (j % sg) * 1.3) * (s > -0.3 ? 1 : 0); P.push((t - 0.5) * 0.84, Math.max(0.004, H / 2 + Math.sign(s) * Math.pow(Math.abs(s), 0.72) * H / 2 * w * wr - (open && s > 0.86 ? 0.035 * Math.sin(t * PI) : 0)), Math.sign(c) * Math.pow(Math.abs(c), 0.8) * R * w * wr); N.push(0, 1, 0); U.push(0, 0); }
      for (let i = 0; i < n; i++) for (let j = 0; j < sg; j++) { const a = i * (sg + 1) + j, b = a + sg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      for (const i of [0, n]) { const c = P.length / 3, a = i * (sg + 1); P.push((i / n - 0.5) * 0.84, H / 2, 0); N.push(0, 1, 0); U.push(0, 0); for (let j = 0; j < sg; j++) i ? idx.push(a + j, c, a + j + 1) : idx.push(a + j, a + j + 1, c); }      // its ends, shut
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(idx); g.computeVertexNormals();
      { const q = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3(); for (let i = 0; i <= n; i++) { const a = i * (sg + 1), b = a + sg; v.fromBufferAttribute(q, a).add(w.fromBufferAttribute(q, b)).normalize(); q.setXYZ(a, v.x, v.y, v.z); q.setXYZ(b, v.x, v.y, v.z); } }
      k.push(g, C, "solid");
      for (const s of [-1, 1]) { const e = new THREE.SphereGeometry(1, sg, 8, 0, PI * 2, 0, PI / 2); e.rotateZ(-s * PI / 2); k.push(e, C, "solid", s * 0.42, H / 2 - 0.004, 0, 0, 0, 0, 0.035, H * 0.43, R * 0.86); k.pill(s * 0.456, 0.15, 0, 0.17, 0.14, 0.012, 0x22251f, "solid", 0, 3, 0.03, PI / 2); k.torus(s * 0.418, H / 2, 0, 0.138, 0.006, WB, "solid", 0, PI / 2, 0, null, sg); k.tube([[s * 0.452, 0.24, -0.05], [s * 0.482, 0.25, 0], [s * 0.452, 0.24, 0.05]], 0.009, WB, "solid", 6, 6); }
      const band = function (u) { const q = []; for (let j = 0; j <= 14; j++) { const a = -0.35 + j / 14 * (PI + 0.7), c = Math.cos(a), s = Math.sin(a); q.push([H / 2 + Math.sign(s) * Math.pow(Math.abs(s), 0.72) * H / 2 * 1.035, Math.sign(c) * Math.pow(Math.abs(c), 0.8) * R * 1.03]); } for (let j = 0; j < 14; j++) { const a = q[j], b = q[j + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (open && Math.abs(a[1] + b[1]) < 0.09) continue; k.box(u, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.036, 0.005, L + 0.004, WB, "solid", Math.atan2(-(b[0] - a[0]), b[1] - a[1])); } };
      band(-0.19); band(0.19);
      for (const s of [-1, 1]) k.tube([[-0.19, 0.27, s * 0.115], [-0.16, 0.345, s * (open ? 0.15 : 0.07)], [0, open ? 0.33 : 0.385, s * (open ? 0.2 : 0.03)], [0.16, 0.345, s * (open ? 0.15 : 0.07)], [0.19, 0.27, s * 0.115]], 0.0085, WB, "solid", 18, 6);
      if (open) { const s = new THREE.CircleGeometry(1, 24); s.rotateX(-PI / 2); k.push(s, 0x090908, "solid", 0, 0.305, 0, 0, 0, 0, 0.3, 1, 0.07); for (let i = 0; i < 6; i++) { let c = null; try { c = CBZ.itemAsset && CBZ.itemAsset("", null, { kind: "cashstack", n: 2 + i % 2 }); } catch (e) {} if (c) k.absorb(c, -0.21 + i * 0.084, 0.292 + (i % 3) * 0.006, 0, 0.08 * (i % 3 - 1), (i % 2 ? 0.1 : -0.14), 0); } }
      else { k.box(0, H + 0.002, 0, 0.66, 0.006, 0.014, 0x55584f); for (let i = 0; i < (m ? 0 : 36); i++) k.box(-0.32 + i * 0.0183, H + 0.006, 0, 0.006, 0.003, 0.009, 0x9a9d98, "metal"); k.box(0.31, H + 0.009, 0.016, 0.012, 0.004, 0.036, 0xc3c8cd, "metal"); k.pill(0, 0.385, 0, 0.12, 0.09, 0.02, 0x24261f, "solid", -PI / 2, 3, 0.02); }
    }, x, y, z, face(fx, fz), [[0, 0, 0, 0.84, 0.3, 0.34]]);
  }
  function respirator(box, x, y, z, fx, fz, o) {
    const hang = !!(o && o.hang);
    return !!stand(box, "respirator" + hang, function (k) {
      const R = 0x34383c, sg = few() ? 10 : 18, P = 0xc9607f; const T = function (a, b, c) { return hang ? [a, b, c] : [a, c + 0.01, -b + 0.06]; }, rx = hang ? 0 : -PI / 2;
      const put = function (g, c, kind, a, b, d, x2, y2, z2) { g.rotateX(x2 || 0); if (y2) g.rotateY(y2); if (z2) g.rotateZ(z2); const q = T(a, b, d); k.push(g, c, kind, q[0], q[1], q[2], rx); };
      const L = function (pts) { return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), sg); };
      { const g = L([[0.066, 0], [0.07, 0.006], [0.062, 0.03], [0.045, 0.058], [0.026, 0.074], [0.001, 0.078]]); g.scale(0.92, 1, 1.12); put(g, R, "gloss", 0, 0.05, 0, PI / 2); }
      put(L([[0.022, 0], [0.024, 0.014], [0.018, 0.022], [0.001, 0.022]]), 0x15171a, "gloss", 0, 0.035, 0.066, PI / 2 + 0.25);
      for (const s of [-1, 1]) { put(L([[0.016, 0], [0.018, 0.02], [0.044, 0.024], [0.046, 0.03], [0.046, 0.042], [0.04, 0.047], [0.001, 0.047]]), P, "solid", s * 0.036, 0.045, 0.034, PI / 2, s * 0.95); put(L([[0.019, 0.004], [0.022, 0.018], [0.018, 0.02]]), 0x15171a, "gloss", s * 0.036, 0.045, 0.034, PI / 2, s * 0.95); }
      for (const s of [-1, 1]) { const q = [[s * 0.058, 0.075, 0.012], [s * 0.09, 0.12, -0.05], [s * 0.05, hang ? 0.24 : 0.15, -0.04], [0, hang ? 0.28 : 0.16, -0.03]].map(function (p) { return hang ? p : [p[0] * 1.15, 0.008 + Math.max(0, p[2]) * 0.3, -p[1] + 0.06]; }); k.tube(q, 0.0045, 0x1a1b1d, "solid", 12, 5); }
      if (hang) { k.box(0, 0.285, -0.035, 0.03, 0.06, 0.008, 0xb8bdc2, "metal"); k.tube([[0, 0.27, -0.03], [0, 0.262, -0.005], [0, 0.28, 0.004]], 0.004, 0xb8bdc2, "metal", 6, 6); }
    }, x, y, z, face(fx, fz));
  }

  Object.assign(O, { pooltable: pooltable, cuerack: cuerack, barlight: barlight, piano: piano, treadmill: treadmill, weightbench: weightbench,
    gunrack: gunrack, floorsafe: floorsafe, generator: generator, duffel: duffel, respirator: respirator });
})();
