/* ============================================================
   src/battle/legion.js — NPC WAR: THE LEGION, IN THE FLESH.

   core/infantry.js (THE LINE OF BATTLE) has always known how an ancient army
   fights: centuries in ranks, the shields locked under fire, two volleys of
   throwing spears, the run in, the press, the relief. This is what it looks
   like: the men's iron and wool, the shield, sword and spears in their hands,
   and what is left lying on the field.

     WHO        of(team): the row of core/countries.js that says what such an
                army carries, or null for everybody else's
     WHERE      place / begin: a century is eighty men, ten files of eight,
                centuries side by side and line behind line
     KIT        dress: iron bands laid on the body's own section
                (CBZ.bodySection), shoulder plates cast onto his shoulders, a
                belt with its apron, a tunic whose skirt goes with his thighs,
                the helmet (entities/headwear.js "galea"; a centurion's has a
                crest). One geometry for every man of one build
     HANDS      pose: what his place in the line has him do (the core's stc):
                shield at his side on the march, before him in the wall, over
                his head in the testudo; the spear thrown, the sword out, the
                stab over the shield and under it. Laid over the animator's
                own pose by acting.js, like every other act
     GROUND     every spear in the air (the core flies them) and every one
                that missed; the shields and swords of those who fell or ran
     FAR        the same kit and the same poses baked into the crowd
                (massdraw.js), so a cohort half a mile off is a cohort

   Lengths are metres where they are the shield's, the sword's and the
   spear's; what is worn is in the body's own units (0.695 of a metre).
============================================================ */
(function () {
  if (window.CBZ && CBZ.npcwar && CBZ.npcwar.onBoot) CBZ.npcwar.onBoot(legion); else legion();
  function legion() {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, W = CBZ && CBZ.warActing;
  if (!CBZ || !THREE || !W || !W.rig || !CBZ.countries) return;
  const K = W.rig, clamp = K.clamp, lerp = K.lerp, ss = K.ss, hash = K.hash, V3 = THREE.Vector3, TAU = Math.PI * 2;
  const CARRY = 0, WALL = 1, ROOF = 2, FIGHT = 3, CHARGE = 4, THROW = 5, SIDE = 7;       // (core/infantry.js STC)
  const CENTURY = 80, FILES = 10, CREST = 5, TIP = 1.06, UNIT = 0.695;
  const IRON = 0xa3a9af, DARK = 0x6f757b, BRASS = 0xb48c3e, HIDE = 0x4a2f1c, WOOD = 0x8a6a42, STEEL = 0xc3c9cf;

  /* ============================================================ WHAT IT IS MADE OF */
  function Sheets() { this.p = []; this.c = []; this.uv = []; this.i = []; }
  // rows of points, each the same length; outward is where top to bottom and left to right say (flip: the other way)
  Sheets.prototype.sheet = function (rows, closed, col, flip, uv) {
    const n = rows[0].length, b0 = this.p.length / 3, c = new THREE.Color();
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < n; i++) {
      const q = rows[j][i], h = typeof col === "function" ? col(i, j) : col;
      this.p.push(q[0], q[1], q[2]);
      if (Array.isArray(h)) this.c.push(h[0], h[1], h[2]); else { c.setHex(h); this.c.push(c.r, c.g, c.b); }
      if (uv) { const t = uv(i, j); this.uv.push(t[0], t[1]); } else this.uv.push(0.5, 0.004);
    }
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = b0 + j * n + i, b = b0 + j * n + (i + 1) % n, d = a + n, e = b + n;
      if (flip) this.i.push(a, b, d, b, e, d); else this.i.push(a, d, b, b, d, e);
    }
    return this;
  };
  // turned on a lathe about +Z: [z, radius] from the butt to the point (n 4: squared iron)
  Sheets.prototype.lathe = function (prof, n, col, sx, sy) {
    const rows = prof.map(function (q) { const L = []; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; L.push([Math.cos(a) * q[1] * (sx || 1), Math.sin(a) * q[1] * (sy || 1), q[0]]); } return L; });
    return this.sheet(rows, true, typeof col === "function" ? function (i, j) { return col(j); } : col, true);
  };
  // a flat bar along a line of points, w wide (across `side`) and as thick as nothing
  Sheets.prototype.strap = function (pts, side, w, col) {
    return this.sheet(pts.map(function (q) { return [[q[0] - side[0] * w / 2, q[1] - side[1] * w / 2, q[2] - side[2] * w / 2], [q[0] + side[0] * w / 2, q[1] + side[1] * w / 2, q[2] + side[2] * w / 2]]; }), false, col);
  };
  Sheets.prototype.done = function (name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere(); g._shared = true; g.name = name;
    return g;
  };
  let M_ = null;
  function mats() {
    if (M_) return M_;
    M_ = {};
    M_.iron = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.44, metalness: 0.5, envMap: CBZ.ENV || null, envMapIntensity: 0.8, side: THREE.DoubleSide });
    M_.wool = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    M_.board = [0, 1].map(function (k) { return new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: painted(k) }); });
    M_.plain = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    [M_.iron, M_.wool, M_.plain].concat(M_.board).forEach(function (m) { m._shared = true; });
    M_.iron._cbzPbr = true; M_.iron.name = "legion-iron"; if (CBZ.pbrTwins) CBZ.pbrTwins.push(M_.iron);
    return M_;
  }

  /* THE SHIELD'S FACE: eagle's wings and a thunderbolt in yellow on its cohort's ground,
     a border round it. (u, v): -1..1 across and up. The near shields wear it as a picture,
     the far ones have it in their corners. */
  const GROUND = [[0.50, 0.085, 0.07], [0.11, 0.17, 0.33]], GOLD = [0.80, 0.60, 0.18];
  function paint(u, v, k) {
    const a = Math.abs(u), b = Math.abs(v);
    let on = a > 0.93 && a < 0.975 || b > 0.955 && b < 0.98;
    for (let i = 0; i < 3 && !on; i++) on = a > 0.22 && a < 0.84 - 0.13 * i && Math.abs(b - (0.12 + 0.13 * i + 0.24 * a * a)) < 0.030 + 0.012 * (1 - a);
    if (!on && b > 0.24 && b < 0.80) { const z = ((b * 5) % 1 + 1) % 1; on = Math.abs(u - (z < 0.5 ? z : 1 - z) * 0.30 + 0.075) < 0.050; }
    if (!on && b >= 0.78) on = a < (0.93 - b) * 1.3;
    if (!on) on = a * a * 0.36 + v * v < 0.040 && a * a * 0.36 + v * v > 0.026;                 // (the ring about the boss)
    return on ? GOLD : GROUND[k];
  }
  function painted(k) {
    try {
      const w = 160, h = 264, c = document.createElement("canvas"); c.width = w; c.height = h + 4;
      const g = c.getContext("2d"), im = g.createImageData(w, h + 4), D = im.data;
      for (let y = 0; y < h + 4; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4; let q = [1, 1, 1], s = 1;
        // (worn: the paint is thin at the edges and scraped across the middle)
        if (y < h) { const u = (x + 0.5) / w * 2 - 1, v = 1 - (y + 0.5) / h * 2; q = paint(u, v, k); s = 0.93 + 0.10 * hash(x >> 1, y >> 1) - (Math.abs(u + 0.4 * v - 0.3) < 0.006 || Math.abs(u * 0.7 - v + 0.45) < 0.004 ? 0.28 : 0); }
        D[i] = q[0] * s * 255; D[i + 1] = q[1] * s * 255; D[i + 2] = q[2] * s * 255; D[i + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t._shared = true;
      return t;
    } catch (e) { return null; }
  }
  const GEO = {};
  /* THE SCUTUM: 1.06 by 0.64, bent on a radius of 0.40, an iron boss over the hand, brass round
     the edge. Its middle is where the hand has it, its face is +Z. far: the crowd's, painted corner by corner */
  function scutum(k, far) {
    const id = "scutum" + (far ? k : "");
    if (GEO[id]) return GEO[id];
    const S = new Sheets(), nx = far ? 9 : 10, ny = far ? 14 : 2, R = 0.40, A = 0.927, H = 0.53;
    const at = function (u, v, off) { const a = u * A; return [Math.sin(a) * (R + off), v * H, Math.cos(a) * (R + off) - R]; }, face = [], back = [];
    for (let j = 0; j <= ny; j++) { const f = [], b = []; for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1, v = 1 - j / ny * 2; f.push(at(u, v, 0)); b.push(at(u, v, -0.011)); } face.push(f); back.push(b); }
    S.sheet(face, false, function (i, j) { return far ? paint(i / nx * 2 - 1, 1 - j / ny * 2, k) : 0xffffff; }, false, function (i, j) { return [i / nx, 1 - j / ny * 0.985]; });
    S.sheet(back, false, 0x7d6140, true);
    // the edge: brass, folded over the boards
    const rim = [];
    for (let i = 0; i <= 8; i++) rim.push([i / 4 - 1, 1]); for (let i = 1; i <= 2; i++) rim.push([1, 1 - i]); for (let i = 1; i <= 8; i++) rim.push([1 - i / 4, -1]); for (let i = 1; i <= 1; i++) rim.push([-1, -1 + i]);
    const ring = [[], [], []];
    rim.forEach(function (q) { ring[0].push(at(q[0] * 0.965, q[1] * 0.978, 0.004)); ring[1].push(at(q[0] * 1.012, q[1] * 1.007, -0.005)); ring[2].push(at(q[0] * 0.965, q[1] * 0.978, -0.015)); });
    S.sheet(ring, true, BRASS, true);
    // the boss on its plate, and the grip behind it
    S.lathe([[0.004, 0.115], [0.010, 0.108], [0.013, 0.085], [0.045, 0.076], [0.068, 0.050], [0.078, 0.020], [0.079, 0.001]], far ? 7 : 14, function (j) { return j < 2 ? BRASS : IRON; });
    if (!far) S.sheet([[[-0.12, 0.014, -0.022], [0.12, 0.014, -0.022]], [[-0.12, 0, -0.036], [0.12, 0, -0.036]], [[-0.12, -0.014, -0.022], [0.12, -0.014, -0.022]]], false, WOOD, true);
    return (GEO[id] = S.done("npcwar-scutum"));
  }
  // the short sword: the hand is at the origin, the point is +Z
  function gladius() {
    if (GEO.sword) return GEO.sword;
    const S = new Sheets();
    S.lathe([[-0.100, 0.002], [-0.094, 0.018], [-0.074, 0.026], [-0.054, 0.017], [-0.046, 0.012]], 9, WOOD);
    S.lathe([[-0.046, 0.013], [-0.022, 0.016], [0, 0.0135], [0.022, 0.016], [0.046, 0.013]], 8, 0xcabfa2);
    S.lathe([[0.046, 0.012], [0.050, 0.033], [0.066, 0.033], [0.072, 0.008]], 10, WOOD, 1.05, 0.72);
    S.lathe([[0.070, 0.027], [0.30, 0.0255], [0.47, 0.027], [0.60, 0.0008]], 4, function (j) { return j ? STEEL : IRON; }, 1.41 * 1, 0.24);
    return (GEO.sword = S.done("npcwar-gladius"));
  }
  // the throwing spear: a metre and a quarter of ash, a foot and a half of soft iron shank
  function pilum() {
    if (GEO.pilum) return GEO.pilum;
    const S = new Sheets();
    S.lathe([[-0.94, 0.001], [-0.85, 0.013]], 5, DARK);
    S.lathe([[-0.85, 0.012], [-0.2, 0.015], [0.35, 0.016]], 6, WOOD);
    S.lathe([[0.33, 0.017], [0.355, 0.031], [0.42, 0.029], [0.445, 0.009]], 4, function (j) { return j === 1 || j === 2 ? 0x7a5a36 : DARK; });
    S.lathe([[0.43, 0.0068], [0.99, 0.0052]], 5, DARK);
    S.lathe([[0.975, 0.004], [0.99, 0.0115], [TIP, 0.0006]], 4, STEEL);
    return (GEO.pilum = S.done("npcwar-pilum"));
  }

  /* ============================================================ WHAT HE WEARS
     ch.torsoShape says where this body's waist, chest and shoulders are; CBZ.bodySection says how
     far out it goes at any height, all the way round. Everything is cut off those, once a build. */
  const FIT = new Map();
  function fit(ch) {
    const T = ch.torsoShape, B = CBZ.bodySection;
    if (!T || !B || !ch.body) return null;
    const key = (T.key || "") + "|" + [T.hipY, T.pTop, T.shoulderY, T.yN, T.W, T.D, T.AX].map(function (x) { return x == null ? "" : (+x).toFixed(3); }).join("|");
    let F = FIT.get(key);
    if (F) return F;
    const S = new Sheets(), N = 24, wst = T.pTop, arm = T.shoulderY;
    const ringAt = function (y, off) { const L = B.outline(ch, y), o = []; for (let i = 0; i < N; i++) { const th = i / N * TAU, p = B.at(L, th), n = B.normal(L, th); o.push([p[0] + n[0] * off, y, p[1] + n[2] * off]); } return o; };
    // THE GIRTH HOOPS: five of them, each over the top of the one below, laced down the middle in front
    const y0 = wst + 0.02, y1 = arm - 0.175, h = (y1 - y0) / 5;
    for (let j = 0; j < 5; j++) {
      const top = y1 - j * h, bot = top - h - 0.012, shade = [0.96, 1, 0.94, 0.99, 0.95][j];
      const tone = new THREE.Color(IRON).multiplyScalar(shade), c = [tone.r, tone.g, tone.b], d = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.56];
      S.sheet([ringAt(top, 0.018), ringAt(lerp(top, bot, 0.5), 0.030), ringAt(bot + 0.008, 0.036), ringAt(bot, 0.026)], true, function (i, r) { return r === 3 ? d : c; });
      const f = B.outline(ch, (top + bot) / 2)[0][1] + 0.036;
      for (const s of [-1, 1]) S.sheet([[[s * 0.030 - 0.010, top - 0.014, f], [s * 0.030 + 0.010, top - 0.014, f]], [[s * 0.030 - 0.010, bot + 0.018, f + 0.004], [s * 0.030 + 0.010, bot + 0.018, f + 0.004]]], false, BRASS);
    }
    /* WHAT IS ON HIS SHOULDERS, measured: a ray from outside at the middle of the shoulder, against
       his own trunk and his own arm hanging, so the plates lie on him whatever he is built like */
    const la = ch.parts.la, q0 = la.quaternion.clone(), solid = [], ray = new THREE.Raycaster(), I4 = new THREE.Matrix4(), a = new V3(), b = new V3();
    la.quaternion.identity(); ch.group.updateMatrixWorld(true);
    ch.body.traverse(function (o) { if (o.isMesh && o.visible && !/legion|kit/.test(o.name)) { let n = false; for (let p = o; p; p = p.parent) if (p === ch.neck) n = true; if (!n) solid.push(o); } });
    I4.copy(ch.body.matrixWorld).invert();
    const over = function (x, phi, off) {
      const dy = Math.sin(phi), dz = Math.cos(phi), yc = arm - 0.16;
      a.set(x, yc + dy * 0.9, dz * 0.9).applyMatrix4(ch.body.matrixWorld); b.set(x, yc, 0).applyMatrix4(ch.body.matrixWorld).sub(a).normalize();
      ray.set(a, b); let hit = null; try { hit = ray.intersectObjects(solid, false)[0]; } catch (e) {}
      if (hit) { b.copy(hit.point).applyMatrix4(I4); return [x, b.y + dy * off, b.z + dz * off]; }
      return [x, yc + dy * (0.25 + off), dz * (0.17 + off)];
    };
    const PH = []; for (let i = 0; i <= 10; i++) PH.push(lerp(-0.10, Math.PI + 0.10, i / 10));
    const base = T.nRx + 0.012, step = (T.AX + 0.055 - base) / 4, lie = [0, 1, 2, 3].map(function (j) { const x0 = base + step * j, x1 = x0 + step * 1.16, lift = 0.034 - 0.003 * j; return PH.map(function (p) { return [over(x0, p, lift), over(x1, p, lift - 0.004)]; }); });
    for (const s of [1, -1]) {
      // the four strips of each shoulder, front to back over the top, each lapping the next one out
      for (let j = 0; j < 4; j++) {
        const L = lie[j].map(function (q) { return [[s * q[0][0], q[0][1], q[0][2]], [s * q[1][0], q[1][1], q[1][2]]]; });
        S.sheet(L, false, function (i, r) { return r === 0 || r === PH.length - 1 ? BRASS : j & 1 ? IRON : 0x99a0a6; }, s > 0);
      }
      // the breast plate and the one behind it, from the collar to the first hoop, and the hinge between
      for (const f of [1, -1]) {
        const rows = [];
        for (let r = 0; r < 4; r++) { const y = lerp(T.yN - 0.055, y1 - 0.004, r / 3), Lo = B.outline(ch, Math.min(y, T.yN - 0.02)), row = []; for (let i = 0; i < 5; i++) { const x = lerp(0.012, T.W * 0.80, i / 4) * (r === 0 ? 0.62 : 1), th = Math.atan2(x, f * 0.16), p = B.at(Lo, th); let z = p[1]; for (let e = 0; e < 3; e++) { const t2 = Math.atan2(x, z || f * 0.1), p2 = B.at(Lo, t2); z = p2[1]; } row.push([s * x, y, z + f * (0.026 + 0.004 * r)]); } rows.push(row); }
        S.sheet(rows, false, function (i, r) { return r === 3 ? DARK : IRON; }, s * f < 0);
      }
    }
    la.quaternion.copy(q0);
    // THE BELT: hide with brass plates, a buckle in front
    const yb = wst - 0.012;
    S.sheet([ringAt(yb + 0.036, 0.030), ringAt(yb + 0.030, 0.040), ringAt(yb - 0.030, 0.040), ringAt(yb - 0.036, 0.030)], true, HIDE);
    const Lb = B.outline(ch, yb);
    for (let i = 0; i < 16; i++) {
      const th = i / 16 * TAU, w = i ? 0.034 : 0.044, p = B.at(Lb, th), n = B.normal(Lb, th), tx = n[2], tz = -n[0], hh = i ? 0.023 : 0.033, o = 0.044;
      const cx = p[0] + n[0] * o, cz = p[1] + n[2] * o;
      S.sheet([[[cx - tx * w, yb + hh, cz - tz * w], [cx + tx * w, yb + hh, cz + tz * w]], [[cx - tx * w, yb - hh, cz - tz * w], [cx + tx * w, yb - hh, cz + tz * w]]], false, i ? BRASS : 0xc9a24c);
    }
    // THE SCABBARD at his right hip, thin side out, on two straps from the belt
    const side = B.at(Lb, -Math.PI / 2)[0], X = side - 0.066, tube = [];
    [[yb + 0.030, 0.050], [yb - 0.10, 0.049], [yb - 0.44, 0.046], [yb - 0.62, 0.047], [yb - 0.80, 0.004]].forEach(function (q) { tube.push([[X, q[0], q[1]], [X + 0.018, q[0], 0], [X, q[0], -q[1]], [X - 0.018, q[0], 0]]); });
    S.sheet(tube, true, function (i, r) { return r === 0 || r >= 3 ? BRASS : 0x3b2416; });
    for (const y of [yb - 0.045, yb - 0.17]) S.sheet([[[X, y + 0.012, 0.055], [X + 0.024, y + 0.012, 0], [X, y + 0.012, -0.055], [X - 0.024, y + 0.012, 0]], [[X, y - 0.012, 0.055], [X + 0.024, y - 0.012, 0], [X, y - 0.012, -0.055], [X - 0.024, y - 0.012, 0]]], true, BRASS);
    for (const z of [0.05, -0.05]) S.strap([[side - 0.030, yb, z * 1.5], [X + 0.012, yb - 0.045, z]], [0, 0, 1], 0.018, HIDE);
    F = { iron: S.done("npcwar-lorica"), wool: skirt(ch, T, B, yb), hang: [X, yb + 0.030, 0], arm: T.AX, seat: T.hipY };
    FIT.set(key, F);
    return F;
  }
  /* THE TUNIC BELOW THE BELT, its scarf at the neck and the studded straps before it. The first `n` corners go with his
     thighs (drape); the scarf does not. w: how much of a corner is the leg's; k: how much of that is the left one's */
  function skirt(ch, T, B, yb) {
    const S = new Sheets(), N = 28, hem = T.hipY - 0.47, L = B.span(ch, T.pBot - 0.12, T.pTop, 6), rows = [], R = 5;
    for (let j = 0; j < R; j++) {
      const t = j / (R - 1), y = lerp(yb - 0.01, hem, t), row = [];
      for (let i = 0; i < N; i++) { const th = i / N * TAU, p = B.at(L, th), n = B.normal(L, th), o = 0.016 + 0.050 * t + (i & 1 ? 1 : -1) * 0.011 * t; row.push([p[0] + n[0] * o, y, p[1] + n[2] * o]); }
      rows.push(row);
    }
    // (the corner colour is a shade: the side's own dye is multiplied in, dye())
    S.sheet(rows, true, function (i, j) { const s = (i & 1 ? 1 : 0.86) * (j === R - 1 ? 0.8 : 1); return [s, s, s]; });
    const dyeN = S.p.length / 3;
    // the apron: four straps of hide from the belt, a brass plate at the end of each
    for (let q = 0; q < 4; q++) {
      const x = (q - 1.5) * 0.040, z = B.at(L, x * 4)[1] + 0.060, pts = []; for (let j = 0; j < 4; j++) pts.push([x * (1 + j * 0.05), lerp(yb - 0.02, T.hipY - 0.30, j / 3), z + 0.014 * j]);
      S.strap(pts, [1, 0, 0], 0.030, function (i, j) { return j === 3 ? BRASS : j ? 0x5a3a22 : HIDE; });
    }
    const n = S.p.length / 3, W_ = [], K_ = [];
    for (let i = 0; i < n; i++) { W_.push(ss(-0.02, 0.26, T.hipY - S.p[i * 3 + 1])); K_.push(ss(-0.10, 0.10, S.p[i * 3])); }
    // the scarf: wool round his neck, so the iron does not cut it, its ends tucked in front
    const sc = [];
    for (let j = 0; j < 4; j++) { const a = j / 3 * 2.6 - 0.9, row = []; for (let i = 0; i < 14; i++) { const th = i / 14 * TAU, r = 0.026 + 0.026 * Math.cos(a); row.push([Math.sin(th) * (T.nRx + r), T.yN - 0.012 - 0.032 * Math.sin(a) + 0.018 * Math.cos(th) * -1, (T.nZc || 0) + Math.cos(th) * (T.nRz + r)]); } sc.push(row); }
    S.sheet(sc, true, 0xb9a883);
    const g = S.done("npcwar-tunic"); g.computeBoundingSphere(); g.boundingSphere.radius = 1.2;
    return { geo: g, n: n, dyeN: dyeN, w: new Float32Array(W_), k: new Float32Array(K_), rest: new Float32Array(S.p), dyed: {} };
  }
  // the same cloth in a side's dye (corner colours: one material for everybody)
  function dye(w, hex) {
    let a = w.dyed[hex];
    if (!a) { const c = new THREE.Color(hex), s = w.geo.attributes.color.array, o = new Float32Array(s); for (let i = 0; i < w.dyeN; i++) { o[i * 3] *= c.r; o[i * 3 + 1] *= c.g; o[i * 3 + 2] *= c.b; } a = w.dyed[hex] = new THREE.BufferAttribute(o, 3); }
    return a;
  }

  /* ============================================================ HIS THINGS, HUNG ON HIM */
  const LG = CBZ.warLegion = {};
  const side = function (team) { return team === "blue" ? 1 : 0; };
  LG.of = function (team) { return CBZ.countries.ancient(nationOf(team)); };
  const cent = function (i) { return i % CENTURY === 0; };
  LG.uniform = function (an, team, trId, i) {
    const k = [0.92, 1, 1.07][(i * 7 + 3) % 3], c = shade(an.tunic, k), h = CBZ.heritageRoll ? CBZ.heritageRoll(null, "cast|" + trainingOf(trId).role + "|" + (i * 2 + (team === "red" ? 0 : 1))) : null;
    // (bare legs and forearms; marching sandals)
    return { torso: c, collar: c, arms: c, shortSleeve: true, legs: h ? h.skin : 0xc9a07a, shoes: 0x5a3e24, footwear: "sandal" };
  };
  function helmet(ch, an, crest, lod) {
    const HW = CBZ.headwear; if (!HW || !HW.wear) return null;
    try { if (lod != null && HW.setLod) HW.setLod(ch, lod); HW.wear(ch, null, { owner: "outfit" }); return HW.wear(ch, an.helmet, { owner: "armor", variant: crest ? "crest" : "", accent: an.crest }); } catch (e) { return null; }
  }
  function worn(ch, an, far) {
    const F = fit(ch); if (!F) return null;
    const M = mats(), iron = new THREE.Mesh(F.iron, M.iron), w = F.wool, g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(w.rest), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(w.geo.attributes.normal.array), 3));
    g.setAttribute("color", dye(w, an.tunic)); g.setIndex(w.geo.index); g.boundingSphere = w.geo.boundingSphere;
    const wool = new THREE.Mesh(g, M.wool); iron.name = "legion-iron"; wool.name = "legion-wool"; iron.receiveShadow = wool.receiveShadow = true;
    ch.body.add(iron); ch.body.add(wool);
    if (far) return { iron: iron, wool: wool };
    // (his loincloth and what is under the tunic: cloth, not skin)
    try { CBZ.human.regions(ch).pelvis.forEach(function (m) { m.material = CBZ.cmat(shade(an.tunic, 0.8)); }); } catch (e) {}
    if (CBZ.humanArmGear && ch.profile) CBZ.humanArmGear(ch, "legion", (ch.profile.armOutZ || 0) + 0.07);      // (his arms hang clear of the iron)
    return { iron: iron, wool: wool, F: F, last: new Float32Array(12) };
  }
  // the shield, the sword (drawn, and in its scabbard), the spear in his hand and the one behind the shield
  function carried(ch, k, F, far) {
    const M = mats(), mk = function (g, m, to) { const o = new THREE.Mesh(g, m); o.castShadow = !far; o.name = "legion-held"; to.add(o); return o; };
    const L = { k: k, sh: mk(scutum(k, far), far ? M.plain : M.board[k], ch.group), sw: mk(gladius(), M.iron, ch.group), pi: mk(pilum(), M.iron, ch.group), pb: null, sb: null, far: !!far,
      v: new Float32Array(10), h: new Float32Array(6), fresh: true, out: 0, tT: -99, sT: -99, sk: 0, jT: -99, jk: 0, lay: 0, lost: false };
    L.pb = mk(pilum(), M.iron, L.sh); L.pb.position.set(0.10, 0.02, -0.055); L.pb.rotation.set(-Math.PI / 2, 0, 0);
    if (!far && F) { const o = L.sb = mk(gladius(), M.iron, ch.body), s = 1 / UNIT; o.scale.setScalar(s); o.position.set(F.hang[0], F.hang[1] + 0.072 * s, F.hang[2]); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(0, 0, 1), new V3(-1, 0, 0), new V3(0, -1, 0))); }
    return L;
  }
  LG.dress = function (m, team, i) {
    const ch = m.char, an = LG.of(team), k = worn(ch, an);
    m.role = cent(i) ? "centurion" : "legionary"; m.kitSpeed = 1;
    m.armour = CBZ.armour ? CBZ.armour.issue({ soft: an.body, helmet: an.helmet }) : null;
    helmet(ch, an, cent(i));
    if (!k) return;
    ch._warWool = k;
    if (m.steel) { m._leg = carried(ch, side(team), k.F, false); show(m._leg, false, 0, 0); }
  };
  function show(L, shield, pil, sword) {
    L.sh.visible = shield; L.pi.visible = pil === 1 || pil === 3; L.pb.visible = pil === 2 || pil === 3; L.sw.visible = sword === 1; if (L.sb) L.sb.visible = sword === 0 && !L.lost;
  }

  /* THE SKIRT GOES WITH HIS THIGHS (acting.js, after everything that moves him): each corner between where the belt has it
     and where the thigh under it does. In front it is pushed out by a leg coming forward and hangs when one goes back;
     behind, the other way about. */
  const _bi = new THREE.Matrix4(), _lm = [new THREE.Matrix4(), new THREE.Matrix4()], _now = new Float32Array(12);
  function joints(o, i) { const q = o.quaternion; _now[i] = q.x; _now[i + 1] = q.y; _now[i + 2] = q.z; _now[i + 3] = o.position.z; }
  function drape(ch, k, soft) {
    const P = ch.parts, R = K.of(ch); if (!R) return;
    const b = ch.body, l = P[R.lf], r = P[R.rt], T = k.last;
    joints(l, 0); joints(r, 4); joints(b, 8);
    let d = 0; for (let i = 0; i < 12; i++) d += Math.abs(_now[i] - T[i]);
    if (d < 0.012) return;                                  // (he is standing still, or lying there)
    T.set(_now);
    b.updateMatrix(); l.updateMatrix(); r.updateMatrix(); _bi.copy(b.matrix).invert(); _lm[0].multiplyMatrices(_bi, l.matrix); _lm[1].multiplyMatrices(_bi, r.matrix);
    const w = k.F.wool, A = w.rest, O = k.wool.geometry.attributes.position.array, E = _lm[0].elements, D = _lm[1].elements, hx = Math.abs(l.position.x), hy = R.hipM;
    for (let i = 0, j = 0; i < w.n; i++, j += 3) {
      const u = w.w[i]; if (u <= 0) continue;
      const x = A[j], y = A[j + 1], z = A[j + 2], s = w.k[i], dy = y - hy, xl = x - hx, xr = x + hx;
      const lx = E[0] * xl + E[4] * dy + E[8] * z + E[12], ly = E[1] * xl + E[5] * dy + E[9] * z + E[13], lz = E[2] * xl + E[6] * dy + E[10] * z + E[14];
      const rx = D[0] * xr + D[4] * dy + D[8] * z + D[12], ry = D[1] * xr + D[5] * dy + D[9] * z + D[13], rz = D[2] * xr + D[6] * dy + D[10] * z + D[14];
      let px = lx * s + rx * (1 - s), py = ly * s + ry * (1 - s), pz = lz * s + rz * (1 - s);
      if (z > 0 ? pz < z : pz > z) { pz = lerp(z, pz, 0.35); py = lerp(y, py, 0.35); }
      O[j] = lerp(x, px, u * 0.9); O[j + 1] = lerp(y, py, u); O[j + 2] = lerp(z, pz, u);
    }
    k.wool.geometry.attributes.position.needsUpdate = true;
    if (soft) k.wool.geometry.computeVertexNormals();
  }
  LG.cloth = function (list, cam) {
    for (let i = 0; i < list.length; i++) {
      const m = list[i], k = m.char && m.char._warWool; if (!k || !m.group || !m.group.visible) continue;
      const x = m.pos.x - cam.x, z = m.pos.z - cam.z, d2 = x * x + z * z; if (d2 < 60 * 60) drape(m.char, k, d2 < 22 * 22);
    }
  };

  /* ============================================================ HOW HE STANDS IN THE LINE
     By what the core has him doing. The shield's middle: metres to his left, up, ahead; which way its face is turned
     (+ to his left) and tipped (- to the sky). His own: hips over full height, chest forward, chest round, feet. */
  const SH = [], BO = [];
  SH[CARRY] = [0.35, 0.86, 0.09, 0.98, 0.05]; SH[WALL] = [0.05, 0.92, 0.45, 0, -0.06]; SH[ROOF] = [0.00, 1.88, 0.12, 0, -1.46]; SH[FIGHT] = [0.11, 0.93, 0.48, 0.10, -0.07];
  SH[CHARGE] = [0.13, 0.98, 0.42, 0.16, -0.10]; SH[THROW] = [0.29, 0.92, 0.28, 0.60, 0.02]; SH[6] = SH[CARRY]; SH[SIDE] = [0.36, 0.97, 0.06, 1.45, 0];
  BO[CARRY] = [1, 0.02, 0, 0.05, -0.04]; BO[WALL] = [0.955, 0.10, 0, 0.22, -0.18]; BO[ROOF] = [0.965, 0.05, 0, 0.16, -0.12]; BO[FIGHT] = [0.93, 0.12, -0.36, 0.30, -0.27];
  BO[CHARGE] = [0.95, 0.16, -0.18, 0.30, -0.25]; BO[THROW] = [0.955, 0.02, -0.50, 0.34, -0.31]; BO[6] = BO[CARRY]; BO[SIDE] = [0.965, 0.04, 0, 0.12, -0.10];
  // where the point goes: under the shield's edge, over it, and past the side of it
  const STAB = [[-0.27, 0.86, 0.68, 0.16, -0.18, 1], [-0.20, 1.56, 0.56, 0.14, -0.40, 1], [-0.28, 1.12, 0.70, 0.18, 0.02, 1]];
  const S_ = { stc: 0, spd: 0, pil: 0, shd: 1, thr: 9, wind: 0, tT: 99, sT: 99, sk: 0, jT: 99, jk: 0, side: 1, t: 0, ty: 0, tp: 0 };
  const _t = new Float32Array(10), _h = [0, 0, 0, 0, 0, 1], P0 = new V3(), P1 = new V3(), D0 = new V3(), ZZ = new V3(0, 0, 1), GI = new THREE.Matrix4(), E0 = new THREE.Euler(0, 0, 0, "YXZ"), Q0 = new THREE.Quaternion();
  function seat(o, x, y, z, dx, dy, dz) { o.position.set(x, y, z); D0.set(dx, dy, dz).normalize(); o.quaternion.setFromUnitVectors(ZZ, D0); }
  // where his hand has got to, in his own metres
  function palm(ch, l, out) { if (!(CBZ.verbs && CBZ.verbs.handPoint && CBZ.verbs.handPoint(ch, l ? "l" : "r", out))) K.joint((l ? ch.sockets.leftHand : ch.sockets.rightHand), out); return out.applyMatrix4(GI); }
  function stand(m, ch, R, r, S, anim, dt, L, twin) {
    const c = SH[S.stc] ? S.stc : CARRY, now = S.t;
    // what he is about to throw, what he has just thrown, a blow going in, one he has just taken
    const back = ss(0.80, 0.26, S.thr), whip = ss(0.16, 0.0, S.thr), gone = S.tT < 1.0 ? 1 - ss(0.22, 0.95, S.tT) : 0;
    const hit = S.sT < 0.6 ? ss(0, 0.09, S.sT) * (1 - ss(0.15, 0.44, S.sT)) : 0, jolt = S.jT < 0.5 ? Math.exp(-S.jT * 10) * S.jk : 0;
    // ---- the shield and the trunk, brought to where they belong
    const a = SH[c], b = BO[c]; for (let i = 0; i < 5; i++) { _t[i] = a[i]; _t[5 + i] = b[i]; }
    if (c === SIDE && S.side < 0) { _t[0] = -0.33; _t[2] = 0.19; _t[3] = -1.42; }
    if (c === CARRY && S.spd > 0.4) _t[2] += 0.02 * Math.sin((ch.phase || 0));                // (it swings a little with his step)
    _t[7] += -0.30 * back * (1 - whip) + 0.85 * whip + (S.thr > 8 ? 0.85 * gone : 0); _t[6] += -0.10 * back * (1 - whip) + 0.20 * Math.max(whip, gone);
    const f = L.fresh ? 1 : 1 - Math.exp(-dt * 9), q = L.fresh ? 1 : 1 - Math.exp(-dt * (whip > 0 || gone > 0.6 ? 22 : 13));
    for (let i = 0; i < 10; i++) L.v[i] += (_t[i] - L.v[i]) * (i === 7 ? q : f);
    const v = L.v, push = hit * (S.sk === 3 ? 1 : 0.25), still = 1 - ss(0.2, 0.95, S.spd), br = 0.010 * Math.sin(now * 1.7 + r);
    const lean = v[6] + br + 0.07 * hit - 0.07 * jolt, yaw = v[7] + 0.55 * hit;
    if (still > 0) {
      K.trunk(ch, R, R.hip * v[5] - 0.015 * hit, lean, yaw, 0);
      K.leg(ch, R, true, v[8] + 0.05 * hit, R.ha, 0.07); K.leg(ch, R, false, v[9], R.ha, 0.12);
      if (still < 1) K.mix(R.J, anim, still);
    }
    if (still < 1) {
      // on the move his legs are the animator's; his chest still goes where the shield and the spear want it
      const o = ch.body, w = 1 - still; P0.set(0, R.hipM, 0).applyEuler(o.rotation); o.rotation.x += (lean - 0.02) * 0.7 * w; o.rotation.y += yaw * 0.6 * w; P1.set(0, R.hipM, 0).applyEuler(o.rotation); o.position.add(P0).sub(P1);
    }
    if (c !== CARRY || still > 0.5) ch.neck.rotation.set(clamp(-lean * 0.7 + S.tp, -0.5, 0.4) + 0.10 * jolt, clamp(S.ty - ch.body.rotation.y, -0.9, 0.9), 0);
    K.up(ch); GI.copy(ch.group.matrixWorld).invert();
    // ---- the left hand has the shield
    if (S.shd) {
      const x = v[0] + (S.sk === 3 ? 0 : 0.08 * hit), y = v[1] + 0.03 * push, z = v[2] + 0.15 * push - 0.09 * jolt;
      E0.set(v[4] - 0.12 * jolt + 0.05 * push, v[3], 0); Q0.setFromEuler(E0);
      P0.set(0, 0, -0.03).applyQuaternion(Q0); K.loc(ch, x + P0.x, y + P0.y, z + P0.z, P1);
      const roof = clamp((y - 1.3) * 2, 0, 1); // (his elbow keeps behind the boards: out to the side when it is before him, back when he has it at his side)
      const off = clamp((v[3] - 0.1) * 1.4, 0, 1);
      K.touch(m, true, P1, "grip", 1, lerp(lerp(0.75, 0.05, off), 1.0, roof), lerp(-0.6, -0.2, roof), lerp(lerp(-0.2, -0.9, off), 0.3, roof));
      palm(ch, true, P1); L.sh.position.set(P1.x - P0.x, P1.y - P0.y, P1.z - P0.z); L.sh.quaternion.copy(Q0);
    }
    // ---- the right hand: a spear, or the sword; out of the scabbard and back into it
    const want = c === FIGHT || S.pil <= 0 && (c === WALL || c === CHARGE || c === SIDE || c === ROOF) ? 1 : 0;
    L.out = L.fresh ? want : clamp(L.out + (want ? dt : -dt) / 0.55, 0, 1);
    const sword = L.out >= 0.5, spear = !sword && S.pil > 0 && !(S.tT < 0.75), draw = L.out > 0 && L.out < 1 ? Math.sin(L.out * Math.PI) : 0;
    let has = true;
    if (sword) { _h[0] = -0.31; _h[1] = c === ROOF ? 0.86 : 1.00; _h[2] = 0.15; _h[3] = 0.10; _h[4] = c === CHARGE ? 0.30 : 0.10; _h[5] = 1; }
    else if (spear) {
      if (c === WALL) { _h[0] = -0.35; _h[1] = 1.06; _h[2] = 0.13; _h[3] = 0.05; _h[4] = 1; _h[5] = 0.28; }
      else if (c === CHARGE || c === THROW) { _h[0] = -0.38; _h[1] = 1.22; _h[2] = 0.02; _h[3] = 0.04; _h[4] = 0.22; _h[5] = 1; }
      else if (c === ROOF) { _h[0] = -0.31; _h[1] = 0.80; _h[2] = 0.05; _h[3] = 0.02; _h[4] = 0.04; _h[5] = 1; }
      else { _h[0] = -0.34; _h[1] = 1.02; _h[2] = 0.20; _h[3] = 0.02; _h[4] = 1; _h[5] = 0.10; }
      if (back > 0) { const T = whip; _h[0] = lerp(_h[0], lerp(-0.40, -0.22, T), back); _h[1] = lerp(_h[1], lerp(1.58, 1.80, T), back); _h[2] = lerp(_h[2], lerp(-0.30, 0.34, T), back); _h[3] = 0.03; _h[4] = lerp(_h[4], 0.26, back); _h[5] = 1; }
    } else if (S.tT < 0.75) { _h[0] = lerp(-0.12, -0.28, ss(0.2, 0.7, S.tT)); _h[1] = lerp(1.24, 0.98, ss(0.2, 0.7, S.tT)); _h[2] = lerp(0.62, 0.14, ss(0.2, 0.7, S.tT)); _h[3] = 0; _h[4] = 0; _h[5] = 1; }
    else if (draw > 0 || c !== CARRY || still > 0.6) { _h[0] = -0.25; _h[1] = 1.02; _h[2] = 0.03; _h[3] = 0; _h[4] = -1; _h[5] = 0.05; has = draw > 0 || still > 0.6; }      // (his hand on the hilt)
    else has = false;
    for (let i = 0; i < 6; i++) L.h[i] += (_h[i] - L.h[i]) * q;
    if (has || draw > 0) {
      const h = L.h, T = STAB[S.sk > 2 ? 0 : S.sk], e = S.sk === 3 ? 0 : hit, w = sword ? S.wind * (1 - hit) : 0;
      // (drawn across from his own right hip: up out of it, and round)
      let x = lerp(h[0], -0.24, draw), y = lerp(h[1], 1.02, draw) + 0.10 * draw * (L.out > 0.5 ? 1 : 0), z = lerp(h[2], 0.04, draw) - 0.22 * w;
      let dx = h[3], dy = lerp(h[4], -0.9, draw), dz = lerp(h[5], 0.2, draw);
      x = lerp(x, T[0], e); y = lerp(y, T[1], e); z = lerp(z, T[2], e); dx = lerp(dx, T[3], e); dy = lerp(dy, T[4], e); dz = lerp(dz, T[5], e);
      K.loc(ch, x, y, z, P1);
      const high = clamp((y - 1.25) * 2.5, 0, 1); K.touch(m, false, P1, "grip", 1, lerp(0.55, 0.9, high), lerp(-0.8, 0.1, high), lerp(-0.6, -0.3, high));
      palm(ch, false, P1); const o = sword ? L.sw : L.pi; seat(o, P1.x, P1.y, P1.z, dx, dy, dz);
    } else K.grip(m, false, "relaxed");
    show(L, !!S.shd, (spear ? 1 : 0) + (S.shd && (S.pil > 1 || S.pil === 1 && !spear) ? 2 : 0), sword ? 1 : 0);
    L.fresh = false;
    if (twin) for (const n of ["sh", "sw", "pi"]) { twin[n].position.copy(L[n].position); twin[n].quaternion.copy(L[n].quaternion); }
  }
  /* ONE OF THE BATTLE'S (acting.js, his turn in the frame): what the core says of row r now */
  LG.pose = function (m, ch, R, C, r, anim, dt, now) {
    const L = m._leg, S = S_, tg = C.tgt[r];
    if (L.lay) { L.fresh = true; L.lay = 0; L.lost = false; put(ch, L); }
    if (gone_[r] && C.shd[r]) gone_[r] = 0;                // (patched up and on his feet: he has picked his own up again)
    S.stc = C.stc[r]; S.spd = m.speed; S.pil = C.pil[r]; S.shd = C.shd[r]; S.t = now; S.side = C.bsx[r] < 0 ? -1 : 1;
    S.thr = S.pil > 0 && C.thrT[r] > now - 0.06 ? Math.max(0, C.thrT[r] - now) : 9;
    S.wind = C.eng[r] && C.swT[r] < 0.32 ? 1 - Math.max(0, C.swT[r]) / 0.32 : 0;
    S.tT = now - L.tT; S.sT = now - L.sT; S.sk = L.sk; S.jT = now - L.jT; S.jk = L.jk;
    S.ty = S.tp = 0;
    if (tg >= 0) { let d = Math.atan2(C.x[tg] - C.x[r], C.z[tg] - C.z[r]) - m.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 1.3) { S.ty = d; S.tp = clamp((C.y[r] - C.y[tg]) * 0.1, -0.2, 0.2); } }
    stand(m, ch, R, r, S, anim, dt, L, null);
  };
  /* HE IS NOT IN THE LINE: he runs, he is at something else, he is down. Sword away, spears gone; the shield on his back
     if he is on his feet, by him on the ground if he is sitting on it, and nowhere if he has let it go. */
  function put(ch, L) { if (L.sh.parent !== ch.group) { ch.group.add(L.sh); L.sh.scale.setScalar(1); } }
  LG.aside = function (m, C, r, low) {
    const L = m._leg, ch = m.char, sh = C && C.shd[r] && !C.down[r] && !m.dead && !gone_[r], how = !sh ? 3 : low ? 2 : 1;
    if (L.lay === how) return;
    L.lay = how; L.out = 0;
    show(L, !!sh, 0, m.dead || C && C.down[r] ? 2 : 0);
    if (how === 1) { ch.body.add(L.sh); const s = 1 / UNIT; L.sh.scale.setScalar(s); L.sh.position.set(0, 1.66, -0.40); L.sh.rotation.set(0.06, Math.PI, 0.10); }
    else { put(ch, L); L.sh.position.set(0.62, 0.17, 0.05); L.sh.rotation.set(-Math.PI / 2, 0, 0.3); }
  };

  /* ============================================================ WHAT THE CORE SAID (mass.js massEvents) */
  let gone_ = new Uint8Array(0);
  const row = function (r) { const m = STORE.ref[r]; return m && m._leg ? m : null; };
  function grow(r) { if (r >= gone_.length) { const g = new Uint8Array(Math.max(r + 1, STORE.cap, 64)); g.set(gone_); gone_ = g; } }
  LG.threw = function (r) { const m = row(r); if (m) { m._leg.tT = simT; K.snd(m, "whoosh", 0.7); } };
  LG.strikes = function (a, b, v) { const m = row(a); if (!m || simT - m._leg.sT < 0.3) return; const L = m._leg; L.sT = simT; L.sk = v === 0.5 && L.sk !== 3 && lcg() < 0.3 ? 3 : (lcg() * 3) | 0; if (v === 0) K.snd(m, "whoosh", 0.3); };
  LG.struck = function (b, v) { const m = row(b); if (!m) return; const L = m._leg; L.jT = simT; L.jk = v >= 3 ? 1.4 : v > 0 ? 1 : 0.4; if (v === 0.5) K.snd(m, lcg() < 0.5 ? "metal_hit" : "thud", 0.5); };
  // his shield is on the ground: there is a spear in it, or he is running
  LG.shieldGone = function (r) { drop(r, "shield"); };
  LG.runs = function (r) { if (hash(r, 31) < 0.4) drop(r, "sword"); };
  LG.falls = function (r) {
    grow(r); if (gone_[r]) return;
    if (STORE.cols.shd[r]) drop(r, "shield");
    const let_ = hash(r, 33) < 0.7; if (let_) drop(r, "sword");
    gone_[r] = 1;
    const m = row(r); if (m) { show(m._leg, false, 0, let_ ? 2 : 0); m._leg.lay = 3; }
  };
  /* LET GO OF: from his hand to the ground beside him, and there it stays */
  const LIE = [], FALLING = [];
  let cut = true, cutX = 1e9, cutZ = 0, cutN = 0, cutT = 0;
  function drop(r, what) {
    const C = STORE.cols, m = row(r), L = m && m._leg, h = C.heading[r], left = what === "shield" ? 0.45 : -0.40, j = hash(r, 35) - 0.5, q = hash(r, 36) - 0.5;
    const x = C.x[r] + Math.cos(h) * left + Math.sin(h) * (0.25 + j * 0.5), z = C.z[r] - Math.sin(h) * left + Math.cos(h) * (0.25 + j * 0.5), y = HOST.groundAt(x, z), a = h + q * 5;
    const nx = -(HOST.groundAt(x + 0.3, z) - y) / 0.3, nz = -(HOST.groundAt(x, z + 0.3) - y) / 0.3, o = { sw: what !== "shield", k: C.side[r] ? 1 : 0, p: new V3(x, y + (what === "shield" ? 0.165 : 0.03), z), q: new THREE.Quaternion(), p0: null, q0: null, t: 0, at: null, n: 0 };
    // (a shield falls on its hollow side, a sword on its flat)
    D0.set(nx, 1, nz).normalize(); P0.set(Math.sin(a), 0, Math.cos(a)); P1.crossVectors(D0, P0).normalize(); P0.crossVectors(P1, D0);
    if (o.sw) o.q.setFromRotationMatrix(GI.makeBasis(P1, D0, P0)); else o.q.setFromRotationMatrix(GI.makeBasis(P0, P1, D0));
    const held = L && m.group.visible ? (o.sw ? (L.sw.visible ? L.sw : L.sb) : L.sh) : null;
    if (held && held.visible) { held.updateWorldMatrix(true, false); o.p0 = new V3(); o.q0 = new THREE.Quaternion(); held.matrixWorld.decompose(o.p0, o.q0, P1); FALLING.push(o); }
    if (LIE.length < 4000) LIE.push(o);
    cut = true;
    if (L && o.sw) L.lost = true;
    if (L && !o.sw) { L.sh.visible = false; K.snd(m, "door_close", 0.4); }
  }

  /* ============================================================ WHAT IS IN THE AIR AND ON THE GROUND */
  let F_ = null;
  const NEAR = 170, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _one = new V3(1, 1, 1), _p = new V3();
  function field() {
    if (F_) return F_;
    const M = mats(), mk = function (g, mat, n) { const o = new THREE.InstancedMesh(g, mat, n); o.count = 0; o.frustumCulled = false; o.name = "npcwar-legion"; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); CBZ.scene.add(o); return o; };
    F_ = { fly: mk(pilum(), M.iron, 640), stuck: mk(pilum(), M.iron, 1500), sword: mk(gladius(), M.iron, 700), shield: [mk(scutum(0), M.board[0], 700), mk(scutum(1), M.board[1], 700)] };
    F_.fly.castShadow = F_.shield[0].receiveShadow = F_.shield[1].receiveShadow = true;
    return F_;
  }
  // a spear with its point there, going that way
  function spear(o, n, x, y, z, dx, dy, dz) { D0.set(dx, dy, dz).normalize(); _q.setFromUnitVectors(ZZ, D0); _p.set(x - D0.x * TIP, y - D0.y * TIP, z - D0.z * TIP); o.setMatrixAt(n, _m.compose(_p, _q, _one)); }
  // where it is now: at rest, or on its way down, turning over and faster as it goes
  function lying(o) {
    if (o.p0) { const u = Math.min(1, o.t / 0.42); _p.set(lerp(o.p0.x, o.p.x, u), lerp(o.p0.y, o.p.y, u * u), lerp(o.p0.z, o.p.z, u)); _q.copy(o.q0).slerp(o.q, ss(0, 0.95, u)); _m.compose(_p, _q, _one); }
    else _m.compose(o.p, o.q, _one);
    o.at.setMatrixAt(o.n, _m);
  }
  function lay(all) {
    const F = field(), c = CBZ.camera.position, I = MASS.I, near = function (x, z) { return (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < NEAR * NEAR; };
    const n = [0, 0, 0];
    for (let i = 0; i < LIE.length; i++) {
      const o = LIE[i], k = o.sw ? 2 : o.k; o.at = null;
      if (n[k] >= 700 || !near(o.p.x, o.p.z)) continue;
      o.at = o.sw ? F.sword : F.shield[k]; o.n = n[k]++; lying(o);
    }
    F.shield[0].count = n[0]; F.shield[1].count = n[1]; F.sword.count = n[2];
    F.shield[0].instanceMatrix.needsUpdate = F.shield[1].instanceMatrix.needsUpdate = F.sword.instanceMatrix.needsUpdate = true;
    if (!all) return;
    // the ones that missed stand where they fell; the ones that did not lie by him, or stand in his shield
    let s = 0; const Q2 = I.stuck, SF = I.SF, N = Math.min(I.nStuck, I.SCAP);
    for (let i = 0; i < N && s < 1500; i++) {
      const q = ((I.nStuck - 1 - i) % I.SCAP + I.SCAP) % I.SCAP * SF, x = Q2[q], z = Q2[q + 2], k = Q2[q + 6]; if (!near(x, z)) continue;
      const g = HOST.groundAt(x, z), dx = Q2[q + 3], dy = Q2[q + 4], dz = Q2[q + 5];
      if (k === 1) spear(F.stuck, s++, x + dx * 0.9, g + 0.035, z + dz * 0.9, dx, 0, dz);
      else if (k === 2) spear(F.stuck, s++, x, g - 0.02, z, dx * 0.6, -0.8, dz * 0.6);
      else spear(F.stuck, s++, x + dx * 0.16, g - 0.16, z + dz * 0.16, dx, Math.min(dy, -0.25), dz);
    }
    F.stuck.count = s; F.stuck.instanceMatrix.needsUpdate = true;
  }
  LG.frame = function (dt) {
    if (!MASS.on || !MASS.I || !MASS.I.ancN) return;
    const I = MASS.I, J = I.javs(), c = CBZ.camera.position, age = clamp(simT - (MASS.lastStepT || simT), 0, 0.12), F = field();
    let n = 0;
    for (let i = 0; i < J.n && n < 640; i++) {
      const q = i * J.F, B = J.buf, x = B[q] + B[q + 3] * age, z = B[q + 2] + B[q + 5] * age;
      if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) > 320 * 320) continue;
      spear(F.fly, n++, x, B[q + 1] + B[q + 4] * age - 4.9 * age * age, z, B[q + 3], B[q + 4] - 9.8 * age, B[q + 5]);
    }
    if (n || F.fly.count) { F.fly.count = n; F.fly.instanceMatrix.needsUpdate = true; }
    cutT -= dt;
    const moved = Math.hypot(c.x - cutX, c.z - cutZ) > 12, all = moved || cutN !== I.nStuck && cutT <= 0;
    if (cut || all) { cut = false; lay(all); if (all) { cutX = c.x; cutZ = c.z; cutN = I.nStuck; cutT = 0.12; } }
    for (let i = FALLING.length - 1; i >= 0; i--) { const o = FALLING[i]; o.t += dt; if (o.t >= 0.42) { o.p0 = o.q0 = null; FALLING.splice(i, 1); } if (o.at) { lying(o); o.at.instanceMatrix.needsUpdate = true; } }
    orders(I);
  };
  /* THE CENTURION. What the century is told, by the man in its front rank who tells it: when it changes. */
  const SAY = []; let was = new Uint8Array(0);
  function orders(I) {
    const B = I.blocks, M = I.BM, C = STORE.cols;
    if (!SAY.length) { SAY[M.testudo] = ["Testudo!", "Testudo! Shields!"]; SAY[M.quick] = ["Close up! Quick step!", "Keep the line!"]; SAY[M.volley] = ["Pila! Throw!", "Ready! Throw!"]; SAY[M.charge] = ["Swords! Forward!", "At them!"]; SAY[M.melee] = ["Hold the line!", "Stand! Hold!"]; }
    if (was.length < B.n) { const w = new Uint8Array(B.n + 8); w.set(was); was = w; }
    for (let b = 0; b < B.n; b++) {
      const k = B.mode[b]; if (k === was[b]) continue; was[b] = k;
      const L = SAY[k]; if (!L || !B.nf[b]) continue;
      for (let f = 0; f < B.files[b]; f++) { const r = B.mem[b * I.BCAP + f], m = r >= 0 && C.life[r] === 1 && !C.down[r] ? row(r) : null; if (m && m.puppet) { K.say(m, L, 1.2); break; } }
    }
  }

  /* ============================================================ WHERE THEY FORM UP
     A century is ten files of eight, a small force as many files as make a front of it. Centuries stand side by side, a line
     of them behind the next one's gaps. Man i of n: the file and the rank he keeps in the core's block. */
  function post(n, i, A) {
    const c = (i / CENTURY) | 0, j = i % CENTURY, m = Math.min(CENTURY, n - c * CENTURY), files = m >= CENTURY ? FILES : clamp(Math.ceil(Math.sqrt(m * 1.7)), 1, FILES), ranks = Math.ceil(m / files);
    const all = Math.ceil(n / CENTURY), wide = Math.max(1, Math.min(all, Math.max(Math.ceil(Math.sqrt(all * 2)), 6)));
    return { c: c, f: j % files, k: (j / files) | 0, files: files, ranks: ranks, col: c % wide, line: (c / wide) | 0, inLine: Math.min(wide, all - ((c / wide) | 0) * wide), pitch: FILES * A.fileW + 6 };
  }
  function drill(team, i) { const I = MASS.I, u = massUnitType(team, i), t = I.types[u.typ]; return t.A || CBZ.battleInfantry.ANC.elite; }
  LG.place = function (team, i, n) {
    const A = drill(team, i), p = post(n, i, A), s = team === "red" ? -1 : 1;
    const lat = (p.f - (p.files - 1) / 2) * A.fileW + (p.col - (p.inLine - 1) / 2 + (p.line & 1 && p.inLine > 1 ? 0.5 : 0)) * p.pitch, back = p.k * A.rankD + p.line * 32;
    return { x: HOST.cx + s * ((HOST.gap || 150) / 2 + 8 + back), z: HOST.cz + s * lat };
  };
  // the rows are on the field (mass.js begin): each into his place in his century
  LG.begin = function () {
    const C = STORE.cols, I = MASS.I, made = {}; if (!C.anc) return;
    grow(STORE.rows); gone_.fill(0);
    let b = I.blocks.n;
    for (let r = 0; r < STORE.rows; r++) {
      if (!C.anc[r] || C.life[r] !== 1 || C.blk[r] >= 0) continue;
      const s = C.side[r] ? 1 : 0, team = s ? "blue" : "red", p = post(s ? SET.blueN : SET.redN, C.spawnI[r], drill(team, C.spawnI[r])), key = s + ":" + p.c;
      if (made[key] == null) { made[key] = b; I.block(b++, s, p.files, p.ranks); }
      I.setBlock(r, made[key], p.f, p.k);
    }
  };
  // one who comes onto the field by himself (out of a hull): a century of one, or he would stand where he landed
  LG.alone = function (r) { const C = STORE.cols, I = MASS.I; if (!C.anc || !C.anc[r] || C.blk[r] >= 0) return; const b = I.blocks.n; I.block(b, C.side[r] ? 1 : 0, 1, 1); I.setBlock(r, b, 0, 0); };
  LG.reset = function () {
    LIE.length = FALLING.length = 0; cut = true; cutX = 1e9; cutN = 0; gone_.fill(0); was.fill(0);
    if (F_) { [F_.fly, F_.stuck, F_.sword].concat(F_.shield).forEach(function (o) { o.removeFromParent(); o.dispose(); }); F_ = null; }
  };

  /* ============================================================ YOU, IN THE LINE (player.js)
     The one button throws while there is a spear and nobody at arm's length, and stabs after that. The spear leaves the hand
     the way you are looking, with the arc that carries it to whoever stands in that line; the blow is the core's. */
  LG.yours = function (m, I_, sdt, yaw, pitch) {
    const C = STORE.cols, I = MASS.I, r = m.row, L = m._leg; if (!L || r == null || !C.anc || !C.anc[r]) return false;
    let foe = -1, fd = 1e9, mark = 0, md = 1e9; const x = m.pos.x, z = m.pos.z, fx = Math.sin(yaw), fz = Math.cos(yaw), bx = Math.sin(m.yaw), bz = Math.cos(m.yaw);
    for (let o = 0; o < STORE.rows; o++) {
      if (C.side[o] === C.side[r] || C.life[o] !== 1) continue;
      const dx = C.x[o] - x, dz = C.z[o] - z, big = C.ext[o] === 2 ? C.extW[o] * 0.32 : 0, d = Math.sqrt(dx * dx + dz * dz) - big;
      if (d > 45) continue;
      if (d < fd && (dx * bx + dz * bz) / (d + big + 0.01) > 0.3) { fd = d; foe = o; }
      const along = dx * fx + dz * fz, off = Math.abs(dx * fz - dz * fx); if (along > 3 && off < 1.2 + big && along < md) { md = along; mark = C.y[o] - m.pos.y; }
    }
    const crouch = m.stance === "crouch";
    C.stc[r] = I_.run && m.speed > 5 ? (fd < 12 ? CHARGE : CARRY) : crouch ? WALL : fd < 5 || C.pil[r] <= 0 ? FIGHT : C.thrT[r] > simT ? THROW : fd < 30 ? THROW : CARRY;
    C.tgt[r] = fd < 14 ? foe : -1; C.eng[r] = fd < 2.4 ? 1 : 0; C.swT[r] = Math.max(0, m.cool);
    if (C.thrT[r] > 0 && simT >= C.thrT[r]) {
      // let go: from his hand
      C.thrT[r] = -99; palm(m.char, false, P0.set(0, 0, 0)); K.loc(m.char, P0.x, P0.y, P0.z, P0);
      const v = 20, D = md < 45 ? md : 20, h = md < 45 ? mark + 1.1 - (P0.y - m.pos.y) : -1.5, k = v * v * v * v - 9.81 * (9.81 * D * D + 2 * h * v * v);
      const up = clamp((k > 0 ? Math.atan((v * v - Math.sqrt(k)) / (9.81 * D)) : 0.7) - (pitch - 0.24) * 0.5, -0.4, 0.9);
      if (I.hurl(r, P0.x, P0.y, P0.z, fx * Math.cos(up) * v, Math.sin(up) * v, fz * Math.cos(up) * v)) LG.threw(r);
      m.cool = 0.9;
    }
    if (!I_.edge && !(I_.atk && m.cool <= -0.15) || m.cool > 0 || C.thrT[r] > 0) return true;
    if (C.pil[r] > 0 && fd > 3.0) { C.thrT[r] = simT + 0.42; m.cool = 0.5; return true; }
    L.sT = simT; L.sk = (L.sk + 1) % 3; m.cool = 0.55; K.snd(m, "whoosh", 0.4);
    if (foe >= 0 && fd < 1.9) I.strike(r, foe);
    return true;
  };

  /* ============================================================ THE FAR ONES (massdraw.js, before the crowd is baked)
     The kit is gear class 8 + CREST of the crowd's; the things in his hands are a rifle's, so what takes a dead man's rifle
     away takes them. Every clip is the pose above, held or walked through. */
  LG.gear = CREST;
  const tag = function (o, cls) { o.traverse(function (q) { if (q.isMesh) { q.visible = true; q.userData.cgGear = cls; q.userData.cgSlot = 6; } }); };
  LG.bakeKit = function (ch, an) {
    const k = worn(ch, an, true); if (k) { tag(k.iron, 8 + CREST); tag(k.wool, 8 + CREST); }
    const g = helmet(ch, an, false, 1); if (!g) return;
    CBZ.headwear.wear(ch, null, { owner: "armor" }); ch.neck.add(g); g.scale.multiplyScalar(1.03); tag(g, 8 + CREST);
  };
  LG.bakeHeld = function (ch, cls, team) { const L = carried(ch, side(team), null, true); L.pb.visible = false; [L.sh, L.sw, L.pi].forEach(function (o) { tag(o, cls); }); (ch._warHeld || (ch._warHeld = [])).push(L); };
  // [the crowd's name for it, frames, seconds, the animator's pace under it, the core's word, which side of the testudo he is on]
  LG.CLIPS = [["legStand", 4, 4, 0, CARRY], ["legMarch", 16, 1.1, 1.25, CARRY], ["legWall", 4, 3, 0, WALL], ["legRoof", 4, 3, 0, ROOF], ["legRoofWalk", 16, 1.4, 1.0, ROOF], ["legSide", 16, 1.4, 1.0, SIDE], ["legSideR", 16, 1.4, 1.0, SIDE, -1],
    ["legFight", 20, 1.7, 0, FIGHT], ["legCharge", 16, 0.7, 3.6, CHARGE], ["legThrow", 18, 1.8, 0, THROW]];
  LG.pace = function (id) { for (let i = 0; i < LG.CLIPS.length; i++) if (LG.CLIPS[i][0] === id) return LG.CLIPS[i][3]; return 0; };
  LG.still = function (m, ch, R, id, t, anim) {
    const H = ch._warHeld; if (!H || !H.length) return;
    let q = LG.CLIPS[0]; for (let i = 0; i < LG.CLIPS.length; i++) if (LG.CLIPS[i][0] === id) q = LG.CLIPS[i];
    const S = S_, L = H[0]; S.stc = q[4]; S.spd = q[3]; S.t = t * TAU / 1.7; S.shd = 1; S.side = q[5] || 1; S.thr = S.tT = S.sT = S.jT = 99; S.wind = S.jk = S.ty = S.tp = 0; S.sk = 0;
    S.pil = q[4] === FIGHT || q[4] === CHARGE ? 0 : 1;
    if (q[4] === FIGHT) { const u = t * 2 % 1 * 0.85; S.sk = t < 0.5 ? 1 : 0; S.wind = ss(0.42, 0.68, u); S.sT = u; }
    if (q[4] === THROW) { const u = t * 1.8; S.thr = u < 0.85 ? 0.85 - u : 99; S.tT = u >= 0.85 ? u - 0.85 : 99; if (S.tT > 0.7 && S.tT < 90) S.tT = 99; }
    L.fresh = true; stand(m, ch, R, 1, S, anim, 1 / 30, L, H[1]);
    // (a clip cannot take a thing out of his hand: what he has not got is as small as nothing)
    for (let i = 0; i < H.length; i++) { const p = H[i]; p.sw.scale.setScalar(L.sw.visible ? 1 : 1e-3); p.pi.scale.setScalar(L.pi.visible ? 1 : 1e-3); p.pb.visible = false; p.sh.visible = p.sw.visible = p.pi.visible = true; }
  };
  }
})();
