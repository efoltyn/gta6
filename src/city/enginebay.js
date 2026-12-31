/* ============================================================
   city/enginebay.js — UNDER THE HOOD.

   OWNER: "cars crashing like the hood pops up and there's no engine inside".

   WHAT WAS WRONG. A crash never opened anything. crashdeform.js bolted a flat
   painted slab over a body whose own hood was still there in one piece (the
   body is one lofted shell, carbody.js; its hood is a painted seam), so what
   stood under the "popped hood" was a second, closed hood. When the slab tore
   off, the car had an unbroken hood again.

   WHAT THIS IS. The hood is CUT OUT of the car's own body along the seam the
   body draws (carbody.js hoodCut: the same numbers), triangle by triangle, so
   the lid is the very metal that was there: its dents, its stripe, its scoop,
   its livery. The lid gets a pressed underside with ribs and a pad, and hangs
   on its real hinge. Under it stands a bay: inner wings, strut towers,
   firewall, slam panel and undertray made from the body's own section, so it
   cannot be wider or taller than the car it is in, and an engine by class.

   NOTHING IS BUILT FOR A CLOSED CAR. No mesh, no geometry, no per-frame work:
   the first time a hood opens near the camera this file cuts and builds.
   An open bay is 3 draws (inner wings, metal, dark parts), its lid 2 to 4,
   never more than 6 together.
   Bays are cached per body, engine and state, and copied only to be dented.

   THE ONE NUMBER is car.engineHp (vehicles.js: 100 whole, 45 smokes, 15 can
   burn, 0 dead; an armoured state car starts higher). What is seen under the
   hood is read off it: stage 0 clean, 1 below 85 the radiator is split (green
   coolant, steam, a pool), 2 at 60 and below oil over everything, belt off,
   3 at 15 and below, or burning, or burnt: soot. Everybody reads it through:
     CBZ.carEngine(car) -> { hp: 0..100, stage: 0..3, kind, ev, rear, runs,
                             leak, at: {x,y,z} world point of the engine }
   OPENING ONE (a shop, a mechanic):
     CBZ.carHoodPose(car, t [, "rear"])   0 shut .. 1 up; false = no hood
     CBZ.carHoodState(car)                "shut" | "open" | "bent" | "up" | "gone" | null
     CBZ.carHoodSpec(car [, "rear"])      { kind, z0, z1, halfX, y } or null
   crashdeform.js drives the crash side through CBZ.engineBay.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  // a fixed noise off a position: the same car wears the same dirt every time
  const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

  /* ---- 1. WHICH ENGINE ---------------------------------------------------
     By silhouette, then by marque where one silhouette is shared (a Vista and
     a Voltra Ion are both "tesla-3"; a 901, a Kaze and an Apex "porsche"). */
  const ENGINE = {
    hatch: "i4", vista: "i4", van: "i4", "tesla-3": "ev", "tesla-s": "ev", kanzler: "v8", "tesla-x": "ev", "tesla-y": "ev", cybertruck: "ev",
    suv: "v6", interceptor: "v6", ambulance: "v6", towtruck: "v6", pickup: "v8", pursuit: "v8", muscle: "v8c", lowrider: "v8c",
    bearcat: "v8", semi: "i6", armored: "i6", tanker: "i6", firetruck: "midi6",
    porsche: "flat6", ferrari: "mid8", enzo: "mid12", aventador: "mid12", veyron: "mid12",
    kestrel: "v12", vortice: "mid8", aurore: "mid12",
    saetta: "mid12g", obelisk: "v12", lido: "v12c", massiv: "v8t",
  };
  const BY_BRAND = {
    "tesla-3": { kotori: "i4", adler: "i4" }, "tesla-s": { bison: "v6" },
    "tesla-y": { bison: "v6" }, "tesla-x": { bison: "v6" }, porsche: { kotori: "v6", bison: "v8" },
  };
  for (const st in CBZ.carHero || {}) { const m = CBZ.carHero[st].motor; if (m) ENGINE[st] = m.kind; }      // (a car with a file of its own says which, and may draw it: motor { kind, draw(K, stage), opt })
  const isRear = (k) => /^(flat6|mid)/.test(k || "");
  /* WHAT LIES UNDER WHICH LID. An engine behind the seats leaves a box in the nose; a body
     whose cover is at the back and whose engine stands in front (a Kaze, an Apex on the
     901's shell) has its box under that cover. */
  function under(car, end) {
    const k = kindOf(car); if (!k) return null; if (end !== "rear") return isRear(k) ? "boot" : k; if (isRear(k)) return k;
    const st = styleOf(car); return st && !PLATE[st] && frameOf(st, "rear") ? "boot" : null;
  }
  function styleOf(car) { const u = car && car.group && car.group.userData; return (u && u.carStyle) || null; }
  function kindOf(car) {
    const st = styleOf(car), b = car && car.model && car.model.brand, B = BY_BRAND[st];
    return (B && b && B[b]) || ENGINE[st] || null;
  }

  /* ---- 2. THE FRAME: the hole and the room under it, per body -------------
     In the body's own metres (z along the car, y up). A lofted body answers
     from its own section function; the plate-built trucks from the numbers
     they were authored with. dir: +1 the free edge is ahead of the hinge.
       xo(z)     half width of the hole        rim(z)  its edge height
       top(x,z)  the skin's height             wall(z) the widest a part may be
       low(z)    half width between the wheel wells   shelf(z) well top or -1
       floor(z)  the undertray                                               */
  const frames = new Map();
  // plate trucks: ring tables [z, centre y, half width, half height] (the same
  // lofts armored.js and playercars.js makeSemi draw) or a flat top [z, y]
  const PLATE = {
    // the whole hood and grille tip forward over the bumper, as a long-nose tractor's do
    semi: { box: 1, bare: 1, tilt: 1, z0: 4.985, z1: 7.066, zw: 5.02, ze: 6.74, cut: [[4.9, 0.925], [7.1, 0.925]], xo: 0.665,
      ring: [[4.96, 1.48, 0.64, 0.56], [6.5, 1.47, 0.61, 0.55], [7.06, 1.46, 0.585, 0.54]], wall: 0.55, low: 0.52, floor: 0.60, rail: 0.45, axle: 6.15 },
    armored: { box: 1, z0: 1.735, z1: 2.99, zw: 1.76, ze: 2.98, cut: [[1.7, 1.26], [3.1, 1.41]], xo: 0.97, pow: 4,
      ring: [[1.70, 1.20, 0.95, 0.47], [2.55, 1.18, 0.93, 0.42], [3.08, 1.12, 0.88, 0.34]], wall: 0.80, low: 0.78, floor: 0.80, axle: 2.30 },
    bearcat: { z0: 1.60, z1: 2.84, zw: 1.56, ze: 2.89, xo: 0.93, flat: [[1.5, 1.74], [2.91, 1.56], [3.05, 1.42]], wall: 0.96, low: 0.86, floor: 1.05, axle: 2.10 },
    // (the semi's tractor on the tanker's frame: a shorter hood, the same section)
    tanker: { box: 1, bare: 1, tilt: 1, z0: 3.215, z1: 4.746, zw: 3.25, ze: 4.42, cut: [[3.1, 0.925], [4.8, 0.925]], xo: 0.665,
      ring: [[3.19, 1.48, 0.64, 0.56], [4.29, 1.47, 0.61, 0.55], [4.74, 1.46, 0.585, 0.54]], wall: 0.55, low: 0.52, floor: 0.60, rail: 0.45, axle: 3.92 },
  };
  function pw(tab, z, k) {
    k = k || 1;
    if (z <= tab[0][0]) return tab[0][k];
    for (let i = 1; i < tab.length; i++) if (z <= tab[i][0]) return lerp(tab[i - 1][k], tab[i][k], (z - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0]));
    return tab[tab.length - 1][k];
  }
  function plateFrame(p) {
    const top = p.ring ? function (x, z) {
      const hw = pw(p.ring, z, 2), u = Math.min(1, Math.abs(x) / hw);
      return pw(p.ring, z, 1) + pw(p.ring, z, 3) * Math.pow(Math.max(0, 1 - Math.pow(u, p.pow || 5)), 1 / (p.pow || 5));
    } : (x, z) => pw(p.flat, z) - (p.drop || 0) * Math.pow(x / p.xo, 2);
    // a deep hood is cut across its sides: the hole is as wide as it is at that height
    const hole = p.box && !p.bare ? (z) => { const r = pw(p.cut, z) + 0.004; let x = p.xo; while (x > 0.3 && top(x, z) < r) x -= 0.004; return x - 0.02; } : () => p.xo;
    return { box: !!p.box, bare: !!p.bare, tilt: !!p.tilt, dir: 1, z0: p.z0, z1: p.z1, zw: p.zw, ze: p.ze, axle: p.axle, rail: p.rail || 0,
      cutX: () => p.xo, xo: hole, top: top, rim: p.box ? (z) => pw(p.cut, z) : (z) => top(p.xo, z),
      wall: p.box && !p.bare ? (z) => Math.min(p.wall, hole(z)) : () => p.wall, low: p.box && !p.bare ? (z) => Math.min(p.low, hole(z) - 0.055) : () => p.low, shelf: () => -1, floor: () => p.floor };
  }
  function loftFrame(h, end) {
    const C = h.cut[end], B = CBZ.carBody;
    if (!C) return null;
    const SH = B.makeShape(h.S), P = B.P, memo = new Map(), dir = C.z1 > C.z0 ? 1 : -1, zs = h.zs, n = zs.length;
    // the skin is flat between the loft's stations: so is every answer here
    const at = (i) => { let s = memo.get(i); if (!s) memo.set(i, s = SH.section(zs[i])); return s; };
    const on = function (z, f) { let i = 0; while (i < n - 2 && zs[i + 1] < z) i++; const t = clamp((z - zs[i]) / (zs[i + 1] - zs[i]), 0, 1); return t < 1e-4 ? f(at(i)) : t > 0.9999 ? f(at(i + 1)) : lerp(f(at(i)), f(at(i + 1)), t); };
    const xo = (z) => on(z, (s) => s.xG0) * C.xk, top = (x, z) => on(z, (s) => B.upperY(s, x));
    const wall = (z) => on(z, (s) => { const p = s.pts; let m = p[P.G0][0]; for (let i = P.R; i <= P.G0; i++) m = Math.min(m, p[i][0]); return m; }) - 0.05;
    const axle = end === "rear" ? SH.zR : SH.zF, arch = (z) => Math.abs(z - axle) < SH.Ra + 0.035, inner = SH.section(axle).pts[P.A][0] - 0.015;
    /* A nose or tail that is BOWED: everything here is asked and built in the straight
       car of the loft's sections, bent on its way out (geoOf), and the car's own metal
       is straightened to be cut. bend: how far back a point stands; straight: its z before. */
    const sw = h.S.sweep, bend = sw ? (x, z, y) => sw(Math.abs(x), z, y) : null;
    const straight = sw ? function (x, z, y) { let s = z; for (let i = 0; i < 4; i++) s = z - sw(Math.abs(x), s, y); return s; } : null;
    return { bend: bend, straight: straight, box: false, dir: dir, z0: C.z0, z1: C.z1, zw: C.zw, ze: C.z1 + dir * 0.04, axle: axle, rail: 0, Ra: SH.Ra, zs: zs,
      cutX: xo, xo: xo, top: top, rim: (z) => top(xo(z), z), wall: wall,
      low: (z) => (arch(z) ? inner : Math.min(wall(z), xo(z) - 0.055)),
      // (the lip of the opening, on the body's own chords: down on the tray at the arch's ends)
      shelf: (z) => (arch(z) ? on(z, (s) => s.pts[P.Lip][1]) + 0.014 : -1),
      floor: (z) => on(z, (s) => s.pts[P.C0][1]) + 0.035 };
  }
  // the same functions on a grid: a body has ten thousand vertices to ask about
  function tabulate(F) {
    const a = Math.min(F.zw, F.ze, F.z0, F.z1) - 0.05, b = Math.max(F.zw, F.ze, F.z0, F.z1) + 0.05, N = 56, M = 12;
    let xm = 0; for (let i = 0; i <= N; i++) xm = Math.max(xm, F.cutX(lerp(a, b, i / N)));
    xm += 0.12;
    const T = new Float32Array((N + 1) * (M + 1)), one = {};
    ["cutX", "xo", "rim", "wall", "low", "floor"].forEach((k) => { one[k] = new Float32Array(N + 1); });
    for (let i = 0; i <= N; i++) {
      const z = lerp(a, b, i / N);
      for (const k in one) one[k][i] = F[k](z);
      for (let j = 0; j <= M; j++) T[i * (M + 1) + j] = F.top(xm * j / M, z);
    }
    const at = (z) => clamp((z - a) / (b - a) * N, 0, N - 1e-4);
    F.q = {};
    const pick = (A) => (z) => { let f = (z - a) / (b - a) * N; f = f < 0 ? 0 : f > N - 1e-4 ? N - 1e-4 : f; const i = f | 0; return A[i] + (A[i + 1] - A[i]) * (f - i); };
    for (const k in one) F.q[k] = pick(one[k]);
    F.q.top = function (x, z) {
      const f = at(z), i = f | 0, g = clamp(Math.abs(x) / xm * M, 0, M - 1e-4), j = g | 0, t = f - i, u = g - j, r = i * (M + 1) + j;
      return lerp(lerp(T[r], T[r + 1], u), lerp(T[r + M + 1], T[r + M + 2], u), t);
    };
    F.zMin = Math.min(F.z0, F.z1); F.zMax = Math.max(F.z0, F.z1);
    F.len = F.zMax - F.zMin;
    // the hinge line and where the free edge stands when the lid is up
    const hz = F.tilt ? F.z1 - 0.04 : F.z0;
    F.hinge = { y: F.tilt ? F.rim(F.z1) : F.top(0, F.z0) - 0.012, z: hz };
    F.sign = F.tilt ? 1 : -F.dir;                          // rotation.x that lifts the free edge
    F.open = F.tilt ? 0.95 : 1.02;
    F.latch = 0.055 / Math.max(0.3, F.len);                // the free edge on its safety catch
    return F;
  }
  function frameOf(style, end) {
    const key = style + "|" + end;
    let F = frames.get(key);
    if (F !== undefined) return F;
    F = null;
    if (end === "front" && PLATE[style]) F = plateFrame(PLATE[style]);
    else {
      const h = CBZ.carBody && CBZ.carBody.hoods && CBZ.carBody.hoods.get(style);
      if (!h) return null;                                 // its template is not built yet: ask again
      F = loftFrame(h, end);
    }
    if (F) { F.key = key; F.end = end; tabulate(F); }
    frames.set(key, F);
    return F;
  }
  function frameFor(car, end) {
    const st = styleOf(car);
    if (!st || !kindOf(car)) return null;
    return frameOf(st, end || "front");
  }

  /* ---- 3. THE KIT: shapes into three vertex-coloured channels -------------
     T inner wings (white = the car's paint), M bare metal, D everything
     plastic, rubber or painted. Undersides nobody can see are not made.     */
  function Kit() {
    this.ch = { T: { p: [], n: [], c: [], s: [] }, M: { p: [], n: [], c: [], s: [] }, D: { p: [], n: [], c: [], s: [] } };
    this.m = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); this.stack = [];
    this.stain = false;                                    // a fluid lies on a surface already placed: finish() leaves it there
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
  const _col = new THREE.Color(), _rot = new THREE.Matrix4();
  Kit.prototype.push = function (x, y, z, ry, k, rz, rx) {
    this.stack.push(this.m.clone());
    this.m.multiply(_rot.makeTranslation(x, y, z));
    if (ry) this.m.multiply(_rot.makeRotationY(ry));
    if (rz) this.m.multiply(_rot.makeRotationZ(rz));
    if (rx) this.m.multiply(_rot.makeRotationX(rx));
    if (k && k !== 1) this.m.multiply(_rot.makeScale(k, k, k));
    this.nm.getNormalMatrix(this.m);
    return this;
  };
  Kit.prototype.pop = function () { this.m.copy(this.stack.pop()); this.nm.getNormalMatrix(this.m); return this; };
  Kit.prototype.v = function (C, p, n, r, g, b) {
    _a.set(p[0], p[1], p[2]).applyMatrix4(this.m); C.p.push(_a.x, _a.y, _a.z);
    _b.set(n[0], n[1], n[2]).applyMatrix3(this.nm).normalize(); C.n.push(_b.x, _b.y, _b.z);
    C.c.push(r, g, b); C.s.push(this.stain ? 1 : 0);
  };
  Kit.prototype.tri = function (ch, col, a, b, c, na, nb, nc) {
    const C = this.ch[ch]; _col.setHex(col).convertSRGBToLinear();                                 // authored as seen; ColorManagement is off in this build
    /* A BAY IS GREY, NOT BLACK (photographed at noon: the dark parts were one
       black hole). Plastic, rubber and iron scatter the sky that falls in on
       them: the darker the part, the more it is lifted; colours stay. */
    let r = _col.r, g = _col.g, bl = _col.b;
    if (ch !== "T") {
      const M = ch === "M", top = M ? 0.34 : 0.14, lum = 0.3 * r + 0.55 * g + 0.15 * bl, up = (M ? 0.115 : 0.062) * Math.max(0, 1 - lum / top), k = M ? 1.3 : 1.1;
      r = Math.min(1, r * k + up); g = Math.min(1, g * k + up); bl = Math.min(1, bl * k + up * 1.04);
    }
    if (!na) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      na = nb = nc = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      if (na[0] * na[0] + na[1] * na[1] + na[2] * na[2] < 1e-14) return;
    }
    this.v(C, a, na, r, g, bl); this.v(C, b, nb || na, r, g, bl); this.v(C, c, nc || na, r, g, bl);
  };
  // a quad wound to face `dir`
  Kit.prototype.quad = function (ch, col, a, b, c, d, dir) {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (nx * dir[0] + ny * dir[1] + nz * dir[2] >= 0) { this.tri(ch, col, a, b, c); this.tri(ch, col, a, c, d); }
    else { this.tri(ch, col, a, c, b); this.tri(ch, col, a, d, c); }
  };
  // a box with its top edges broken (bev), no underside unless asked
  Kit.prototype.box = function (ch, col, x0, x1, y0, y1, z0, z1, bev, under) {
    const e = Math.min(bev || 0, (x1 - x0) * 0.4, (z1 - z0) * 0.4, (y1 - y0) * 0.6), ys = y1 - e;
    const B = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], S = [[x0, ys, z0], [x1, ys, z0], [x1, ys, z1], [x0, ys, z1]];
    const T = e ? [[x0 + e, y1, z0 + e], [x1 - e, y1, z0 + e], [x1 - e, y1, z1 - e], [x0 + e, y1, z1 - e]] : S;
    const N = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(ch, col, B[i], B[j], S[j], S[i], N[i]);
      if (e) this.quad(ch, col, S[i], S[j], T[j], T[i], [N[i][0], 1, N[i][2]]);
    }
    this.quad(ch, col, T[0], T[1], T[2], T[3], [0, 1, 0]);
    if (under) this.quad(ch, col, B[0], B[1], B[2], B[3], [0, -1, 0]);
    return this;
  };
  // Pressed ribs and perforations sit on a larger panel. A phone needs
  // their upper surface, but cannot resolve the 0.5–8 mm return edges.
  Kit.prototype.relief = function (ch, col, x0, x1, y0, y1, z0, z1) {
    if (!PHONE) return this.box(ch, col, x0, x1, y0, y1, z0, z1);
    this.quad(ch, col, [x0,y1,z0], [x1,y1,z0], [x1,y1,z1], [x0,y1,z1], [0,1,0]);
    return this;
  };
  // a round from a to b; caps: 1 the a end, 2 the b end
  const PHONE = CBZ.deviceClass === "phone" || CBZ.lowEnd;  // fewer sides on every round: the same bay in ~2,400 triangles
  Kit.prototype.cyl = function (ch, col, a, b, r0, r1, n, caps, capCol) {
    if (PHONE && n > 5) n = Math.max(5, Math.round(n * 0.65));
    _c.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = Math.abs(_c.y) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    _d.set(u[0], u[1], u[2]).cross(_c).normalize();
    const X = [_d.x, _d.y, _d.z]; _d.crossVectors(_c, _d);
    const Y = [_d.x, _d.y, _d.z], Z = [_c.x, _c.y, _c.z];
    const R = [], S = [], N = [];
    for (let i = 0; i < n; i++) {
      const t = i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), q = [0, 1, 2].map((k) => X[k] * c + Y[k] * s);
      N.push(q); R.push(a.map((v, k) => v + q[k] * r0)); S.push(b.map((v, k) => v + q[k] * r1));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.tri(ch, col, R[i], R[j], S[j], N[i], N[j], N[j]); this.tri(ch, col, R[i], S[j], S[i], N[i], N[j], N[i]);
    }
    const cc = capCol == null ? col : capCol, F = Z.map((v) => -v);
    for (let i = 1; i + 1 < n; i++) {
      if (caps & 1) this.tri(ch, cc, R[0], R[i + 1], R[i], F, F, F);
      if (caps & 2) this.tri(ch, cc, S[0], S[i], S[i + 1], Z, Z, Z);
    }
    return this;
  };
  // a hose, a pipe or a lead through points: n sides, s rings per span
  Kit.prototype.tube = function (ch, col, pts, r, n, s) {
    if (PHONE) { n = n > 5 ? n - 2 : Math.max(3, n - 1); s = Math.max(1, s - 1); }
    const P = [], K = pts.length;
    for (let i = 0; i < K - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(K - 1, i + 2)];
      for (let j = 0; j < s; j++) {
        const t = j / s, t2 = t * t, t3 = t2 * t;
        P.push([0, 1, 2].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    P.push(pts[K - 1]);
    let U = null; const rings = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      _c.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (!U) { U = new THREE.Vector3(Math.abs(_c.y) > 0.9 ? 1 : 0, Math.abs(_c.y) > 0.9 ? 0 : 1, 0); }
      U.addScaledVector(_c, -U.dot(_c)).normalize();
      _d.crossVectors(_c, U);
      const R = [];
      for (let k = 0; k < n; k++) {
        const t = k / n * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), w = [U.x * c + _d.x * q, U.y * c + _d.y * q, U.z * c + _d.z * q];
        R.push([[P[i][0] + w[0] * r, P[i][1] + w[1] * r, P[i][2] + w[2] * r], w]);
      }
      rings.push(R);
    }
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
      const j = (k + 1) % n, A = rings[i][k], B = rings[i][j], C = rings[i + 1][j], D = rings[i + 1][k];
      this.tri(ch, col, A[0], B[0], C[0], A[1], B[1], C[1]); this.tri(ch, col, A[0], C[0], D[0], A[1], C[1], D[1]);
    }
    return this;
  };
  // a belt round pulleys [x, y, r] in the plane z, w wide
  Kit.prototype.belt = function (pul, z, w) {
    const pts = [];
    for (const p of pul) for (let i = 0; i < 9; i++) { const t = i / 9 * Math.PI * 2; pts.push([p[0] + Math.cos(t) * p[2], p[1] + Math.sin(t) * p[2]]); }
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop();
    const H = lo.concat(up), cx = H.reduce((s, p) => s + p[0], 0) / H.length, cy = H.reduce((s, p) => s + p[1], 0) / H.length;
    for (let i = 0; i < H.length; i++) {
      const a = H[i], b = H[(i + 1) % H.length], out = [(a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0], sh = (p) => { const l = Math.hypot(p[0] - cx, p[1] - cy) || 1, f = (l - 0.007) / l; return [cx + (p[0] - cx) * f, cy + (p[1] - cy) * f]; };
      const ia = sh(a), ib = sh(b);
      this.quad("D", 0x141414, [a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + w], [a[0], a[1], z + w], out);
      this.quad("D", 0x141414, [a[0], a[1], z + w], [b[0], b[1], z + w], [ib[0], ib[1], z + w], [ia[0], ia[1], z + w], [0, 0, 1]);
    }
    return this;
  };
  Kit.prototype.pulley = function (x, y, z, r, col) {
    this.cyl("M", col || 0x6e7378, [x, y, z], [x, y, z + 0.024], r, r, 12, 2, 0x2b2d30);
    return this.cyl("M", 0xa4a9ae, [x, y, z + 0.024], [x, y, z + 0.032], r * 0.36, r * 0.3, 6, 2);
  };

  /* ---- 4. THE ENGINES -----------------------------------------------------
     Each in its own metres: x across, y up from the sump, +z the belt end.
     buildBay measures it, turns it and scales it to the space there is. */
  const IRON = 0x34373a, CAST = 0x73787c, ALU = 0x9ca1a6, PLAS = 0x101113, RUB = 0x0b0b0c, STEEL = 0x85898d, HV = 0xe0590a;
  // alternator, pump, pulleys and the belt on the front of an engine
  function belts(K, zf, P, broke) {
    const pul = P.map((p) => { K.pulley(p[0], p[1], zf, p[2], p[3]); return [p[0], p[1], p[2] + 0.004]; });
    if (!broke) K.belt(pul, zf + 0.003, 0.018);
    else K.tube("D", RUB, [[P[0][0], P[0][1] + P[0][2], zf + 0.02], [P[0][0] + 0.10, P[0][1] - 0.02, zf + 0.05], [P[0][0] + 0.04, 0.02, zf + 0.04]], 0.007, 4, 3);
    const a = P[1];                                        // the alternator behind its pulley
    K.cyl("M", 0xb0b4b8, [a[0], a[1], zf - 0.012], [a[0], a[1], zf - 0.125], 0.062, 0.062, 10, 3, 0x54585c);
    K.cyl("M", 0x8a5a2a, [a[0], a[1], zf - 0.045], [a[0], a[1], zf - 0.09], 0.0635, 0.0635, 10, 0);
  }
  const ENG = {
    // four cylinders in a row, set across the car: gearbox on the far end
    i4: { across: true, draw: function (K, st) {
      K.box("M", IRON, -0.13, 0.13, 0.05, 0.33, -0.17, 0.29, 0.01);
      K.box("M", CAST, -0.15, 0.15, 0.33, 0.45, -0.18, 0.30, 0.012);
      K.box("D", PLAS, -0.135, 0.135, 0.45, 0.545, -0.17, 0.27, 0.025);                       // the cam cover
      for (let i = 0; i < 4; i++) { const z = -0.105 + i * 0.105; K.box("D", 0x1d1f22, -0.03, 0.03, 0.545, 0.575, z - 0.018, z + 0.018, 0.006); K.tube("D", 0x232323, [[0, 0.57, z], [0.05, 0.6, z + 0.01], [0.1, 0.555, z + 0.03]], 0.006, 3, 2); }
      K.box("M", 0xc8ccd0, -0.11, -0.07, 0.546, 0.549, -0.12, 0.22);
      K.cyl("D", 0xb98a12, [0.075, 0.54, -0.12], [0.075, 0.575, -0.12], 0.026, 0.022, 8, 2);     // oil cap
      K.cyl("D", 0x17191b, [-0.29, 0.40, -0.17], [-0.29, 0.40, 0.25], 0.055, 0.055, 9, 3);       // intake plenum and its runners
      for (let i = 0; i < 4; i++) { const z = -0.12 + i * 0.105; K.tube("D", 0x1c1e20, [[-0.29, 0.44, z], [-0.22, 0.475, z], [-0.14, 0.41, z]], 0.026, 6, 2); }
      K.cyl("M", ALU, [-0.29, 0.40, -0.17], [-0.29, 0.40, -0.23], 0.042, 0.042, 9, 2);           // throttle body
      K.box("M", 0x8d8578, 0.15, 0.21, 0.26, 0.42, -0.15, 0.27, 0.02);                          // exhaust heat shield
      K.cyl("M", 0x4b423a, [0.19, 0.27, 0.05], [0.17, 0.05, 0.03], 0.045, 0.04, 8, 0);
      K.cyl("M", CAST, [0, 0.2, -0.17], [0, 0.2, -0.30], 0.17, 0.13, 12, 0);                     // bell housing, gearbox
      K.box("M", 0x5e6266, -0.11, 0.13, 0.06, 0.29, -0.50, -0.29, 0.03);
      belts(K, 0.30, [[0, 0.13, 0.07], [0.19, 0.30, 0.032], [-0.02, 0.40, 0.045], [-0.16, 0.18, 0.05]], st >= 2);
    } },
    // a V of two banks, lengthways. o.n per bank, o.carb: the old round air cleaner
    vee: { draw: function (K, st, o) {
      const n = o.n, half = 0.055 * n + 0.03;
      K.box("M", o.block || IRON, -0.15, 0.15, 0.04, 0.27, -half, half, 0.01);
      K.box("D", 0x1a1b1d, -0.12, 0.12, 0, 0.06, -half + 0.03, half - 0.05);
      [1, -1].forEach(function (s) {
        K.push(s * 0.03, 0.14, 0, 0, 1, -s * 0.72);
        K.box("M", o.block || IRON, -0.085, 0.085, 0.03, 0.17, -half, half, 0);
        K.box("M", CAST, -0.095, 0.095, 0.17, 0.27, -half - 0.01, half + 0.01, 0.01);
        K.box(o.carb ? "M" : "D", o.cover, -0.075, 0.075, 0.27, 0.345, -half + 0.005, half - 0.005, 0.022);
        for (let i = 0; i < 3; i++) K.box(o.carb ? "M" : "D", o.rib, -0.05 + i * 0.043, -0.036 + i * 0.043, 0.345, 0.352, -half + 0.04, half - 0.04);
        if (s > 0) K.cyl("D", 0x0c0c0d, [0, 0.34, half - 0.07], [0, 0.375, half - 0.07], 0.024, 0.02, 8, 2);
        K.pop();
        // exhaust: a runner from every port into one collector, and down
        for (let i = 0; i < n; i++) { const z = -half + 0.055 + i * (2 * half - 0.11) / (n - 1); K.tube("M", 0x6b5240, [[s * 0.255, 0.255, z], [s * 0.315, 0.225, z - 0.01], [s * 0.315, 0.165, z - 0.04]], 0.019, 5, 2); }
        K.cyl("M", 0x5b4636, [s * 0.315, 0.165, half - 0.09], [s * 0.315, 0.13, -half - 0.03], 0.027, 0.032, 7, 3);
      });
      if (o.carb) {
        // intake manifold, four-barrel carburettor, the round air cleaner, its lid and wing nut
        K.box("M", ALU, -0.10, 0.10, 0.27, 0.39, -half + 0.05, half - 0.05, 0.03);
        K.box("M", 0xa8915a, -0.06, 0.06, 0.39, 0.47, -0.09, 0.09, 0.01);
        K.cyl("D", 0x8a2416, [0, 0.47, 0], [0, 0.53, 0], 0.165, 0.165, 18, 1);
        K.cyl("M", 0xc9ced3, [0, 0.53, 0], [0, 0.545, 0], 0.178, 0.165, 18, 3);
        K.cyl("M", 0xc9ced3, [0, 0.545, 0], [0, 0.575, 0], 0.012, 0.02, 6, 2);
        K.cyl("D", 0x15171a, [0, 0.36, -half + 0.01], [0, 0.49, -half - 0.01], 0.045, 0.05, 8, 2);  // the distributor and its leads
        for (let i = 0; i < 2 * n; i += PHONE ? 3 : 1) {
          const s = i % 2 ? 1 : -1, z = -half + 0.055 + (i >> 1) * (2 * half - 0.11) / (n - 1);
          K.tube("D", o.lead || 0xb02a18, [[s * 0.03, 0.495, -half], [s * 0.19, 0.50, lerp(-half, z, 0.6)], [s * 0.275, 0.33, z]], 0.0065, 3, 3);
        }
      } else if (o.hot) {
        // the two turbos lie IN the valley, side by side under a shield with holes in it; the air comes in from both ends
        for (const s of [1, -1]) { K.cyl("M", 0x6a5546, [s * 0.062, 0.40, -0.13], [s * 0.062, 0.40, -0.02], 0.058, 0.062, 12, 1); K.cyl("M", 0xc3c7ca, [s * 0.062, 0.40, 0.005], [s * 0.062, 0.40, 0.085], 0.066, 0.046, 12, 3); K.tube("M", 0xc3c7ca, [[s * 0.062, 0.455, 0.03], [s * 0.16, 0.485, 0.07], [s * 0.25, 0.42, 0.12], [s * 0.30, 0.34, 0.20]], 0.026, 7, 3); K.box("D", 0x141517, Math.min(s * 0.17, s * 0.33), Math.max(s * 0.17, s * 0.33), 0.37, 0.46, -half + 0.01, half - 0.10, 0.028); K.box("M", 0xb9bdc1, Math.min(s * 0.20, s * 0.30), Math.max(s * 0.20, s * 0.30), 0.46, 0.466, -half + 0.06, half - 0.15); }
        K.box("M", 0x9ea3a7, -0.105, 0.105, 0.455, 0.475, -0.15, 0.00, 0.012); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) K.relief("D", 0x0c0c0d, -0.075 + j * 0.043, -0.055 + j * 0.043, 0.475, 0.4755, -0.13 + i * 0.043, -0.11 + i * 0.043);
      } else {
        // the modern one: plastic plenum over the valley, a duct to the front, coil packs under a cover
        const pc = o.plen ? "M" : "D";                       // a V6 wears its cast intake bare, a V8 a black cover with a silver lid
        K.box(pc, o.plen || 0x1d1f22, -0.125, 0.125, 0.33, 0.47, -half + 0.02, half - 0.04, 0.045);
        if (o.plen) for (let i = 0; i < 5; i++) { const z = lerp(-half + 0.07, half - 0.10, i / 4); K.relief("M", 0xd0d4d8, -0.10, 0.10, 0.47, 0.478, z - 0.008, z + 0.008); }
        else K.box("M", 0xaab0b6, -0.09, 0.09, 0.47, 0.485, -half + 0.06, half - 0.09, 0.01);
        K.box("M", 0xc2c6ca, -0.045, 0.045, 0.485, 0.489, -0.02, 0.02);
        for (let i = 0; i < n; i++) [1, -1].forEach(function (s) { const z = -half + 0.07 + i * (2 * half - 0.16) / (n - 1); K.tube("D", 0x1b1d20, [[s * 0.11, 0.42, z], [s * 0.165, 0.42, z], [s * 0.185, 0.355, z]], 0.024, 6, 2); });
        K.cyl("M", ALU, [0, 0.41, half - 0.05], [0, 0.41, half + 0.03], 0.045, 0.045, 10, 2);
      }
      belts(K, half + 0.025, [[0, 0.11, 0.075], [0.19, 0.36, 0.034], [-0.18, 0.35, 0.045], [0, 0.30, 0.055, 0x909499], [-0.2, 0.16, 0.045]], st >= 2);
      K.cyl("M", 0x606468, [0, 0.17, -half], [0, 0.15, -half - 0.16], 0.16, 0.10, 10, 0);
    } },
    // the truck diesel: six in a row, painted, turbo on the side
    i6: { draw: function (K, st, o) {
      const c = o.block || 0x8a6a12;
      K.box("M", c, -0.17, 0.17, 0.10, 0.60, -0.52, 0.48, 0.01);
      K.box("D", 0x18191b, -0.14, 0.14, 0, 0.11, -0.48, 0.40);
      K.box("M", c, -0.155, 0.155, 0.60, 0.78, -0.51, 0.46, 0.012);
      K.box("M", c, -0.115, 0.115, 0.78, 0.92, -0.49, 0.44, 0.035);
      for (let i = 0; i < 6; i++) { const z = -0.42 + i * 0.155; K.cyl("M", STEEL, [0.075, 0.90, z], [0.075, 0.935, z], 0.015, 0.015, 6, 2); K.tube("M", 0xa9adb1, [[-0.18, 0.50, z + 0.03], [-0.22, 0.68, z], [-0.14, 0.76, z]], 0.007, 4, 2); K.cyl("M", 0x54432f, [0.155, 0.69, z], [0.25, 0.69, z], 0.036, 0.032, 6, 0); }
      K.cyl("M", 0x54432f, [0.25, 0.69, -0.44], [0.25, 0.69, 0.39], 0.045, 0.045, 7, 3);          // exhaust log
      K.cyl("M", 0x4d4038, [0.29, 0.66, -0.12], [0.29, 0.66, -0.02], 0.11, 0.12, 12, 1);           // turbo: hot side, cold side, the pipes
      K.cyl("M", 0xb4b8bc, [0.29, 0.66, 0.02], [0.29, 0.66, 0.13], 0.125, 0.09, 12, 3);
      K.tube("M", 0xb4b8bc, [[0.29, 0.76, 0.06], [0.33, 0.95, 0.20], [0.30, 0.90, 0.46], [0.26, 0.80, 0.66]], 0.042, 8, 3);
      K.tube("D", 0x121314, [[0.29, 0.66, 0.13], [0.33, 0.69, 0.27], [0.36, 0.88, 0.24], [0.36, 0.93, -0.34]], 0.050, 8, 3);
      K.tube("M", 0x5b4636, [[0.29, 0.60, -0.10], [0.33, 0.42, -0.30], [0.33, 0.20, -0.52]], 0.05, 7, 3);
      K.cyl("D", 0xd8d9d6, [-0.27, 0.22, 0.02], [-0.27, 0.48, 0.02], 0.055, 0.055, 9, 3);          // filters, air compressor, fuel pump
      K.cyl("D", 0x1c3f7c, [-0.27, 0.22, 0.16], [-0.27, 0.46, 0.16], 0.055, 0.055, 9, 3);
      K.box("M", CAST, -0.32, -0.16, 0.44, 0.52, -0.04, 0.22, 0.01);
      K.box("M", 0x6c7074, -0.32, -0.17, 0.30, 0.56, -0.36, -0.14, 0.02);
      K.box("M", CAST, -0.30, -0.17, 0.62, 0.74, -0.46, 0.38, 0.03);                             // intake manifold
      K.tube("D", RUB, [[-0.19, 0.3, 0.42], [-0.26, 0.5, 0.5], [-0.12, 0.72, 0.5]], 0.028, 6, 3);
      belts(K, 0.50, [[0, 0.20, 0.10], [0.20, 0.52, 0.045], [-0.16, 0.50, 0.06], [0, 0.44, 0.08, 0x909499]], st >= 2);
      K.cyl("M", 0x606468, [0, 0.32, -0.52], [0, 0.32, -0.72], 0.24, 0.17, 12, 0);
    } },
    // the flat six behind the rear axle: wide, low, a big air box over it
    flat6: { tail: true, draw: function (K, st) {
      K.box("M", CAST, -0.16, 0.16, 0.05, 0.32, -0.24, 0.24, 0.02);
      [1, -1].forEach(function (s) {
        K.box("M", IRON, Math.min(s * 0.16, s * 0.36), Math.max(s * 0.16, s * 0.36), 0.08, 0.27, -0.22, 0.22, 0.01);
        K.box("D", 0x17191b, Math.min(s * 0.36, s * 0.44), Math.max(s * 0.36, s * 0.44), 0.09, 0.26, -0.22, 0.22, 0.02);
        for (let i = 0; i < 3; i++) K.tube("D", 0x1b1d20, [[s * 0.13, 0.40, -0.13 + i * 0.13], [s * 0.24, 0.40, -0.13 + i * 0.13], [s * 0.29, 0.27, -0.13 + i * 0.13]], 0.027, 6, 2);
        K.cyl("M", 0x8d9195, [s * 0.40, 0.33, 0.03], [s * 0.40, 0.33, 0.17], 0.075, 0.06, 10, 3);     // a turbo each side
        K.tube("M", 0xb4b8bc, [[s * 0.40, 0.38, 0.10], [s * 0.32, 0.45, 0.16], [s * 0.12, 0.42, 0.20]], 0.028, 7, 3);
      });
      K.box("D", 0x131416, -0.21, 0.21, 0.33, 0.46, -0.20, 0.14, 0.04);
      K.box("M", 0xbfc3c7, -0.09, 0.09, 0.46, 0.464, -0.05, -0.01);
      K.cyl("D", 0xb98a12, [0.14, 0.42, 0.20], [0.14, 0.47, 0.20], 0.024, 0.02, 8, 2);
      K.cyl("D", 0x1c1e21, [-0.13, 0.42, 0.20], [-0.13, 0.47, 0.20], 0.028, 0.024, 8, 2);
      belts(K, 0.25, [[0, 0.13, 0.07], [0.13, 0.33, 0.034], [-0.11, 0.31, 0.04]], st >= 2);
    } },
    /* the twelve of the sixties: two long banks of alloy, black crackle on the cam boxes with the ribs polished
       bare, and down the valley six twin carburettors, each with two trumpets of spun brass breathing the air
       that is there; two distributors at the back with their dozen leads, two oil filters standing in front */
    v12old: { draw: function (K, st) {
      const n = 6, half = 0.055 * n + 0.02, brass = 0xc79a4a;
      K.box("M", 0xa7abae, -0.14, 0.14, 0.05, 0.27, -half, half, PHONE ? 0 : 0.01); K.box("M", 0x8f9396, -0.11, 0.11, PHONE ? -0.012 : 0, 0.06, -half + 0.05, half - 0.08);
      if (!PHONE) for (let i = 0; i < 7; i++) { const z = -half + 0.05 + i * 0.1; K.box("M", 0xb7bbbe, -0.112, 0.112, -0.012, 0.0, z, z + 0.02); }        // fins on the sump
      [1, -1].forEach(function (s) {
        K.push(s * 0.03, 0.14, 0, 0, 1, -s * 0.52); K.box("M", 0xa7abae, -0.08, 0.08, 0.03, 0.20, -half, half, 0); K.box("M", 0xb4b8bb, -0.09, 0.09, 0.20, 0.27, -half - 0.006, half + 0.006, PHONE ? 0 : 0.008);
        K.box("D", 0x141416, -0.066, 0.066, 0.27, 0.335, -half + 0.01, half - 0.03, 0.020); for (let i = 0; i < 5; i++) K.relief("M", 0xc9cdd0, -0.044 + i * 0.020, -0.038 + i * 0.020, 0.335, 0.341, -half + 0.05, half - 0.07); K.pop();
        for (let b = 0; b < 2; b++) { for (let i = 0; i < 3; i++) { const z = -half + 0.07 + (b * 3 + i) * 0.112; K.tube("M", 0xc8c0b0, [[s * 0.225, 0.29, z], [s * 0.30, 0.25, z - 0.02], [s * 0.305, 0.14, z - 0.05 + (1 - i) * 0.03]], 0.018, PHONE ? 5 : 6, PHONE ? 2 : 3); } K.cyl("M", 0xc8c0b0, [s * 0.305, 0.15, -half + 0.12 + b * 0.33], [s * 0.29, 0.03, -half + 0.03 + b * 0.33], 0.034, 0.030, 8, 0); }      // three into one, twice a side
        K.cyl("D", 0x17181a, [s * 0.075, 0.30, -half + 0.03], [s * 0.095, 0.41, -half - 0.05], 0.036, 0.041, PHONE ? 5 : 9, 2); for (let i = 0; i < 6; i += PHONE ? 3 : 1) { const z = -half + 0.09 + i * 0.105; K.tube("D", 0x1d1d20, [[s * 0.095, 0.42, -half - 0.05], [s * 0.15, 0.415, lerp(-half, z, 0.5)], [s * 0.172, 0.345, z]], 0.005, 3, PHONE ? 2 : 3); }
        K.cyl("M", 0xc65a14, [s * 0.075, 0.22, half + 0.02], [s * 0.075, 0.36, half + 0.02], 0.045, 0.045, PHONE ? 5 : 11, PHONE ? 2 : 3);
      });
      K.box("M", 0xb0b4b7, -0.055, 0.055, 0.26, 0.335, -half + 0.05, half - 0.09, PHONE ? 0 : 0.012);
      // Retain all twelve intake mouths. At phone scale a single tapered
      // brass casting carries each dark bore, without a second lip ring.
      for (let i = 0; i < 6; i++) {
        const z = -half + 0.085 + i * 0.108;
        K.box("M", 0xaaaeb0, -0.050, 0.050, 0.335, 0.405, z - 0.036, z + 0.036, PHONE ? 0 : 0.008);
        if (!PHONE) K.cyl("M", 0xcfd3d6, [-0.052, 0.355, z], [-0.075, 0.355, z], 0.014, 0.010, 6, 2);
        for (const s of [1, -1]) {
          const x = s * 0.023;
          if (!PHONE) K.cyl("M", brass, [x, 0.405, z], [x, 0.452, z], 0.0165, 0.019, 9, 0);
          K.cyl("M", brass, [x, PHONE ? 0.405 : 0.452, z], [x, 0.466, z], PHONE ? 0.0165 : 0.019, 0.0235, PHONE ? 5 : 9, 2, 0x050505);
        }
      }
      if (PHONE) K.cyl("M", brass, [0.062, 0.375, -half + 0.05], [0.062, 0.375, half - 0.10], 0.005, 0.005, 4, 0);
      else K.tube("M", brass, [[0.062, 0.375, -half + 0.05], [0.062, 0.375, 0], [0.062, 0.375, half - 0.10]], 0.005, 5, 3);
      belts(K, half + 0.01, [[0, 0.11, 0.07], [0.17, 0.27, 0.034], [0, 0.31, 0.050, 0x909499]], st >= 2); K.cyl("M", 0x9b9fa2, [0, 0.17, -half], [0, 0.15, -half - 0.20], 0.16, 0.09, 12, 0);
    } },
    // the exotic, lengthways between the seats and the rear axle
    mid: { draw: function (K, st, o) {
      const n = o.n, half = 0.055 * n + 0.03, red = o.crackle || 0x8c1410, rib = o.crackle ? 0xc9a24a : 0xa82018;
      K.box("M", CAST, -0.16, 0.16, 0.03, 0.26, -half, half, 0.01);
      [1, -1].forEach(function (s) {
        K.push(s * 0.02, 0.13, 0, 0, 1, -s * 0.72);
        K.box("M", CAST, -0.09, 0.09, 0.03, 0.26, -half, half, 0.01);
        K.box("D", red, -0.075, 0.075, 0.26, 0.33, -half + 0.01, half - 0.01, 0.02);
        for (let i = 0; i < 2; i++) K.box(o.crackle ? "M" : "D", rib, -0.03 + i * 0.04, -0.016 + i * 0.04, 0.33, 0.338, -half + 0.05, half - 0.05);
        K.pop();
        K.cyl("D", red, [s * 0.10, 0.45, -half + 0.03], [s * 0.10, 0.45, half - 0.03], 0.062, 0.062, 10, 3);     // a crackle-red plenum along each bank
        for (let i = 0; i < n; i++) { const z = -half + 0.06 + i * (2 * half - 0.12) / (n - 1); K.tube("M", ALU, [[s * 0.10, 0.44, z], [s * 0.0, 0.40, z + 0.012], [-s * 0.12, 0.33, z + 0.012]], 0.018, 5, 2); K.tube("M", 0x8a7460, [[s * 0.25, 0.24, z], [s * 0.33, 0.21, z], [s * 0.34, 0.13, z - 0.04]], 0.018, 5, 2); }
        K.cyl("M", 0x7a6653, [s * 0.34, 0.13, half - 0.08], [s * 0.30, 0.13, -half - 0.10], 0.032, 0.04, 7, 3);
        K.box("D", 0x141517, Math.min(s * 0.32, s * 0.45), Math.max(s * 0.32, s * 0.45), 0.34, 0.47, 0.02, half + 0.02, 0.03);        // carbon air boxes
        K.tube("D", 0x141517, [[s * 0.38, 0.42, 0.02], [s * 0.33, 0.47, -0.10], [s * 0.12, 0.47, -half + 0.02]], 0.04, 7, 3);
      });
      K.box("M", 0xc2c6ca, -0.035, 0.035, 0.42, 0.424, -half + 0.08, half - 0.08);
      K.box("M", CAST, -0.14, 0.14, 0.04, 0.28, -half - 0.40, -half, 0.03);                      // the gearbox toward the tail
      belts(K, half + 0.02, [[0, 0.11, 0.07], [0.15, 0.30, 0.034], [-0.15, 0.30, 0.045], [0, 0.30, 0.045]], st >= 2);
    } },
    // no engine: the drive unit's cover, the inverter on it, orange cable
    ev: { draw: function (K, st) {
      K.box("M", 0x7d8286, -0.34, 0.34, 0.02, 0.22, -0.25, 0.25, 0.02);
      K.cyl("M", 0x8b9094, [-0.30, 0.16, 0.05], [0.30, 0.16, 0.05], 0.16, 0.16, 14, 3);           // motor and reduction gear casings
      K.box("D", 0x16181a, -0.31, 0.31, 0.22, 0.36, -0.27, 0.13, 0.05);                          // the moulded cover
      for (let i = 0; i < 4; i++) K.box("D", 0x1f2225, -0.24 + i * 0.13, -0.15 + i * 0.13, 0.36, 0.368, -0.20, 0.06, 0.006);
      K.box("M", 0xa6abaf, -0.17, 0.27, 0.27, 0.42, 0.15, 0.30, 0.012);                          // the inverter: finned casting, a yellow warning plate
      for (let i = 0; i < 7; i++) K.box("M", 0xb4b9bd, -0.15 + i * 0.062, -0.142 + i * 0.062, 0.42, 0.44, 0.165, 0.285);
      K.box("D", 0xd9a800, 0.02, 0.10, 0.33, 0.39, 0.30, 0.302);
      for (let i = 0; i < 3; i++) { const x = -0.13 + i * 0.045; K.tube("D", HV, [[x, 0.36, 0.17], [x - 0.02, 0.46, 0.08], [x - 0.05, 0.42, -0.12], [x - 0.09, 0.34, -0.30]], 0.015, 6, 3); K.cyl("D", HV, [x, 0.34, 0.2], [x, 0.385, 0.17], 0.022, 0.02, 7, 2); }
      K.tube("D", HV, [[0.24, 0.32, 0.30], [0.33, 0.33, 0.35], [0.38, 0.2, 0.30]], 0.013, 6, 3);
      K.cyl("M", 0x9ca1a6, [0.38, 0.16, 0.10], [0.38, 0.16, 0.30], 0.065, 0.065, 10, 3);           // electric A/C compressor
    } },
  };
  const ENG_OF = {
    i4: ["i4", {}], v6: ["vee", { n: 3, cover: 0x2c2f34, rib: 0x5b6067, plen: 0xb3b8bd }], v8: ["vee", { n: 4, cover: 0x7d838a, rib: 0xa5abb1 }],
    v8c: ["vee", { n: 4, carb: 1, cover: 0xb8bcc0, rib: 0x7a7e82, block: 0x9a3410 }], i6: ["i6", {}], midi6: ["i6", {}],      // (a pumper's: across its tail, behind the hatch there, emergencykit.js)
    flat6: ["flat6", {}], mid8: ["mid", { n: 4 }], mid12: ["mid", { n: 6 }], ev: ["ev", {}],
    // the Saetta's: black crackle, the ribs in gold. The Obelisk's: twelve under one long lid of satin alloy. The Massiv's: a turbo each, in the valley
    mid12g: ["mid", { n: 6, crackle: 0x17181b }], v12: ["vee", { n: 6, cover: 0x2a2c30, rib: 0xc8ccd0, plen: 0xc2c5c8 }], v12c: ["v12old", {}], v8t: ["vee", { n: 4, cover: 0x1b1d20, rib: 0xa12018, hot: 1 }],
  };

  for (const st in CBZ.carHero || {}) { const m = CBZ.carHero[st].motor; if (m && m.draw) { ENG[m.kind] = m; ENG_OF[m.kind] = [m.kind, m.opt || {}]; } }
  const sizes = new Map();
  function sizeOf(kind) {
    let S = sizes.get(kind); if (S) return S;
    const K = new Kit(), b = [9, -9, 9, -9, 9, -9]; ENG[ENG_OF[kind][0]].draw(K, 0, ENG_OF[kind][1]);
    for (const ch in K.ch) { const P = K.ch[ch].p; for (let i = 0; i < P.length; i++) { const k = (i % 3) * 2; if (P[i] < b[k]) b[k] = P[i]; if (P[i] > b[k + 1]) b[k + 1] = P[i]; } }
    sizes.set(kind, S = { W: b[1] - b[0], H: b[3], L: b[5] - b[4], cx: (b[0] + b[1]) / 2, cz: (b[4] + b[5]) / 2 });
    return S;
  }

  /* ---- 5. THE BAY: the room, the engine set in it, what stands round it ---- */
  function stagesOf(hp, burnt) { return burnt ? 3 : hp <= 15 ? 3 : hp <= 60 ? 2 : hp < 85 ? 1 : 0; }

  // the inner wings, firewall, slam panel and undertray: read off the frame
  function drawTub(K, F, boot) {
    const d = F.dir, zs = [], WHITE = 0xffffff, BLACK = 0x141415, FELT = 0x3a3a3d;
    const lo = Math.min(F.zw, F.ze), hi = Math.max(F.zw, F.ze);
    const add = (z) => { if (z > lo + 0.004 && z < hi - 0.004) zs.push(z); };
    zs.push(lo, hi);
    if (F.zs) { F.zs.forEach(add); }     // the body's own stations: the wings follow its arches
    else for (let i = 1; i < 6; i++) add(lerp(lo, hi, i / 6));
    add(F.zMin); add(F.zMax);
    zs.sort((a, b) => a - b);
    const Z = []; zs.forEach((z) => { if (!Z.length || z - Z[Z.length - 1] > (PHONE ? 0.055 : 0.009)) Z.push(z); });
    const inHole = (z) => z >= F.zMin - 0.003 && z <= F.zMax + 0.003;
    const sec = Z.map(function (z) {
      const hole = inHole(z), xo = F.xo(z), r = F.rim(z) - (hole ? (F.box ? 0.004 : 0) : 0.022), sh = F.shelf(z), lw = Math.min(F.low(z), xo - 0.055);
      let fl = F.floor(z);
      if (boot) fl = Math.min(fl + 0.05, r - 0.10);
      const g = sh > 0 ? clamp((r - sh) / 0.05, 0.16, 1) : 1;                                       // over the wheel of a low car the gutter is all there is
      const y1 = sh > 0 ? clamp(sh, fl + 0.002, r - 0.008) : Math.max(fl + 0.02, r - 0.12);
      // (a hood that lies in a valley between its fenders is lower inboard than at its edge)
      const under = (x, y) => (F.box ? y : Math.min(y, F.top(x, z) - 0.009)), x3 = Math.min(xo - 0.05, F.wall(z));
      return [[xo, r], [xo, r - 0.02 * g], [xo - 0.036, under(xo - 0.036, r - 0.03 * g)], [x3, under(x3, y1)], [lw, under(lw, y1)], [lw, fl]];
    });
    // on a phone a station that lies within 6 mm of the line past it is left out: a long bonnet has a dozen of them
    if (PHONE) {
      const keep = [0], n = Z.length - 1, edge = (i) => Math.abs(Z[i] - F.zMin) < 0.01 || Math.abs(Z[i] - F.zMax) < 0.01;
      const straight = (a, b) => { for (let i = a + 1; i < b; i++) { const t = (Z[i] - Z[a]) / (Z[b] - Z[a]); if (edge(i) || sec[i].some((q, k) => Math.hypot(q[0] - lerp(sec[a][k][0], sec[b][k][0], t), q[1] - lerp(sec[a][k][1], sec[b][k][1], t)) > 0.006)) return false; } return true; };
      for (let a = 0; a < n;) { let b = a + 1; while (b < n && straight(a, b + 1)) b++; keep.push(b); a = b; }
      const z = keep.map((i) => Z[i]), q = keep.map((i) => sec[i]); Z.length = sec.length = 0; Z.push(...z); sec.push(...q);
    }
    for (let i = 0; i + 1 < Z.length; i++) for (let k = 0; k < 5; k++) [1, -1].forEach(function (s) {
      const A = sec[i][k], B = sec[i][k + 1], C = sec[i + 1][k + 1], D = sec[i + 1][k];
      const up = k === 1 || k === 3;
      K.quad(boot && k > 1 ? "D" : "T", boot && k > 1 ? (k === 2 ? 0x2c2c2e : FELT) : k === 1 && PHONE ? BLACK : k === 4 ? 0xd8d8d8 : WHITE, [s * A[0], A[1], Z[i]], [s * B[0], B[1], Z[i]], [s * C[0], C[1], Z[i + 1]], [s * D[0], D[1], Z[i + 1]], up ? [0, 1, 0] : [-s, 0.001, 0]);
      if (k === 1 && !PHONE) {                                                                       // the rubber seal the lid shuts on
        const at = (P, i, u, h) => { const x = P[0] - u; return [s * x, F.box ? P[1] + h : Math.min(P[1] + h, F.top(x, Z[i]) - 0.004), Z[i]]; };
        K.quad("T", BLACK, at(A, i, 0.008, 0.002), at(A, i, 0.024, 0.008), at(D, i + 1, 0.024, 0.008), at(D, i + 1, 0.008, 0.002), [0, 1, 0]);
      }
    });
    for (let i = 0; i + 1 < Z.length; i++) { const a = sec[i][5], b = sec[i + 1][5]; K.stain = true; K.quad("D", boot ? 0x333336 : 0x5c5e61, [-a[0], a[1], Z[i]], [a[0], a[1], Z[i]], [b[0], b[1], Z[i + 1]], [-b[0], b[1], Z[i + 1]], [0, 1, 0]); K.stain = boot; }
    // the two end walls, following the skin across the car
    [[0, 1], [Z.length - 1, -1]].forEach(function (e) {
      const z = Z[e[0]], S = sec[e[0]], N = PHONE ? 4 : 8, fire = Math.abs(z - F.zw) < 0.01, hole = inHole(z);
      const yTop = (x) => Math.min(F.top(x, z), F.box ? F.rim(z) + 0.10 : 9) - (hole ? 0.03 : 0.024), yBot = (x) => (Math.abs(x) > S[4][0] + 1e-4 ? S[3][1] : S[5][1]);
      const xs = []; for (let i = 0; i <= N; i++) xs.push(lerp(-S[2][0], S[2][0], i / N));
      xs.push(S[4][0], -S[4][0]); xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i], b = xs[i + 1]; if (b - a < 1e-4) continue;
        const m = (a + b) / 2, y0 = yBot(m), ym = Math.max(y0, yTop(m) - 0.16);
        K.stain = true; K.quad("D", boot ? FELT : fire ? 0x9a9da1 : 0x3c3e40, [a, y0, z], [b, y0, z], [b, ym, z], [a, ym, z], [0, 0, e[1]]); K.stain = boot;     // the heat mat, and the painted strip over it
        K.quad("T", WHITE, [a, ym, z], [b, ym, z], [b, yTop(b), z], [a, yTop(a), z], [0, 0, e[1]]);
      }
    });
    // the edge of the hole at the hinge, and the slam panel under the free edge
    const across = function (z0, z1, y0, y1, col, dirv) {
      const x = Math.min(F.xo(z0), F.xo(z1)) - 0.002, N = PHONE ? 5 : 8;
      for (let i = 0; i < N; i++) { const a = lerp(-x, x, i / N), b = lerp(-x, x, (i + 1) / N); K.quad("T", col, [a, y0(a), z0], [b, y0(b), z0], [b, y1(b), z1], [a, y1(a), z1], dirv); }
    };
    const T0 = (x) => F.top(x, F.z0), T1 = (x) => Math.min(F.top(x, F.z1), F.box ? F.rim(F.z1) : 9), W = boot ? 0.05 : Math.min(0.11, F.len * 0.12);
    across(F.z0, F.z0, T0, (x) => T0(x) - 0.03, WHITE, [0, 0, d]);
    across(F.z0, F.zw, (x) => T0(x) - 0.03, (x) => F.top(x, F.zw) - 0.036, BLACK, [0, 1, 0]);
    across(F.z1, F.z1, T1, (x) => T1(x) - 0.028, WHITE, [0, 0, -d]);
    across(F.z1, F.z1 - d * W, (x) => T1(x) - 0.028, (x) => T1(x) - 0.032, WHITE, [0, 1, 0]);
    across(F.z1 - d * W, F.z1 - d * W, (x) => T1(x) - 0.032, (x) => T1(x) - 0.085, WHITE, [0, 0, -d]);
    if (boot) return;
    // what the floor is made of: the two chassis legs the nose hangs on, the cross-member under the engine, the anti-roll bar across in front of it
    { let w = 9, f = -9; sec.forEach((S, i) => { if (Z[i] > lo + 0.05 && Z[i] < hi - 0.05) { w = Math.min(w, S[4][0]); f = Math.max(f, S[5][1]); } });
      const xi = w - 0.115, za = lo + 0.03, zb = hi - 0.05, zc = clamp(F.axle, lo + 0.2, hi - 0.35);
      if (xi > 0.18 && zb - za > 0.45) {
        [1, -1].forEach((s) => K.box("T", 0xc4c4c4, Math.min(s * xi, s * (xi + 0.085)), Math.max(s * xi, s * (xi + 0.085)), f + 0.004, f + 0.075, za, zb, PHONE ? 0 : 0.01));
        K.box("M", 0x6d7176, -xi, xi, f + 0.004, f + 0.05, zc - 0.07, zc + 0.07, 0);
        const zr = zc + d * 0.30; if (zr > lo + 0.1 && zr < hi - 0.12) K.cyl("M", 0x74787d, [-xi - 0.04, f + 0.095, zr], [xi + 0.04, f + 0.095, zr], 0.013, 0.013, PHONE ? 5 : 8, 0);
      } }
    // strut towers on the wheel wells: a domed top, its bolts
    const zt = clamp(F.axle, lo + 0.12, hi - 0.3), sy = F.shelf(zt);
    if (sy > 0) [1, -1].forEach(function (s) {
      const y0 = Math.min(sy, F.rim(zt) - 0.045), x = s * (F.low(zt) + Math.max(0.05, (F.xo(zt) - 0.05 - F.low(zt)) / 2)), y1 = Math.min(y0 + 0.075, F.q.top(x, zt) - 0.062);
      if (y1 - y0 < 0.012) return;
      K.cyl("T", WHITE, [x, y0, zt], [x, y1, zt], 0.088, 0.072, 14, 2);
      K.cyl("M", 0x2f3235, [x, y1, zt], [x, y1 + 0.006, zt], 0.04, 0.034, 10, 2);
      if (!PHONE) for (let i = 0; i < 3; i++) { const t = i * 2.094 + 0.5; K.cyl("M", 0xb9b48a, [x + Math.cos(t) * 0.054, y1, zt + Math.sin(t) * 0.054], [x + Math.cos(t) * 0.054, y1 + 0.009, zt + Math.sin(t) * 0.054], 0.008, 0.007, 5, 2); }
    });
  }

  // the radiator behind the slam panel, its shroud and fan; broken from stage 1
  function drawRadiator(K, F, zR, yTop, st, ev) {
    const d = F.dir, hw = Math.min(F.low(zR) - 0.02, F.xo(zR) - 0.08, 0.46), y0 = F.floor(zR) + (F.bare ? 0.18 : 0.02), y1 = yTop, H = y1 - y0;
    if (H < 0.12) return null;
    const b = st >= 1 ? 0.045 : 0, zc = (x) => zR - d * b * Math.max(0, 1 - Math.abs(x) / (hw * 0.7));      // bent in at the middle when it is broken
    const N = b ? 6 : 1, zb = (x) => zc(x) - d * 0.045;
    for (let i = 0; i < N; i++) {
      const a = lerp(-hw, hw, i / N), c = lerp(-hw, hw, (i + 1) / N);
      K.quad("M", 0x3c4043, [a, y0, zb(a)], [c, y0, zb(c)], [c, y1 - 0.045, zb(c)], [a, y1 - 0.045, zb(a)], [0, 0, -d]);
      K.quad("M", 0x3c4043, [a, y0, zc(a)], [c, y0, zc(c)], [c, y1 - 0.045, zc(c)], [a, y1 - 0.045, zc(a)], [0, 0, d]);
      K.quad("D", 0x141517, [a, y1, zc(a) + d * 0.006], [c, y1, zc(c) + d * 0.006], [c, y1, zb(c) - d * 0.006], [a, y1, zb(a) - d * 0.006], [0, 1, 0]);     // the header tank
      K.quad("D", 0x191b1d, [a, y1 - 0.045, zb(a) - d * 0.006], [c, y1 - 0.045, zb(c) - d * 0.006], [c, y1, zb(c) - d * 0.006], [a, y1, zb(a) - d * 0.006], [0, 0, -d]);
    }
    const cx = hw * 0.55;
    K.cyl("M", 0xb0a878, [cx, y1, zb(cx) + d * 0.022], [cx, y1 + 0.014, zb(cx) + d * 0.022], 0.024, 0.02, 8, 2);
    // shroud: a plate with a round hole, the fan turning in it
    const zs = zR - d * (0.062 + b), r = Math.min(hw * 0.78, H * 0.44), fy = y0 + H * 0.48, n = PHONE ? 12 : 16;
    const edge = (t) => { const c = Math.cos(t), s = Math.sin(t), k = Math.min((hw - 0.01) / Math.max(1e-3, Math.abs(c)), (s > 0 ? y1 - 0.05 - fy : fy - y0) / Math.max(1e-3, Math.abs(s))); return [c * k, fy + s * k, zs]; };
    for (let i = 0; i < n; i++) {
      const t0 = i / n * Math.PI * 2 + 0.2, t1 = (i + 1) / n * Math.PI * 2 + 0.2, a = [Math.cos(t0) * r, fy + Math.sin(t0) * r, zs], c = [Math.cos(t1) * r, fy + Math.sin(t1) * r, zs];
      K.quad("D", PLAS, a, c, edge(t1), edge(t0), [0, 0, -d]);
      K.quad("D", 0x1b1d1f, a, c, [c[0], c[1], zs - d * 0.02], [a[0], a[1], zs - d * 0.02], [-a[0], fy - a[1], 0]);
    }
    const bl = ev ? 5 : 7;
    for (let i = 0; i < bl; i++) {
      if (st >= 1 && (i === 1 || i === 2 || i === 4)) continue;                                    // blades it lost
      const t = i / bl * Math.PI * 2, w = 0.34, q = (a, rr, z) => [Math.cos(a) * rr, fy + Math.sin(a) * rr, z];
      const A = q(t - w * 0.5, r * 0.22, zs + d * 0.004), B = q(t + w * 0.5, r * 0.22, zs - d * 0.012), C = q(t + w * 0.62, r * 0.94, zs - d * 0.012), D = q(t - w * 0.3, r * 0.94, zs + d * 0.004);
      K.quad("D", 0x232528, A, B, C, D, [0, 0, -d]);
    }
    K.cyl("D", 0x1d1f22, [0, fy, zs + d * 0.01], [0, fy, zs - d * 0.05], r * 0.24, r * 0.2, 10, 2);
    for (let i = 0; i < 3; i++) { const t = i * 2.094 + 0.9; K.quad("D", 0x15171a, [Math.cos(t - 0.12) * r * 0.2, fy + Math.sin(t - 0.12) * r * 0.2, zs - d * 0.022], [Math.cos(t + 0.12) * r * 0.2, fy + Math.sin(t + 0.12) * r * 0.2, zs - d * 0.022], [Math.cos(t + 0.03) * r, fy + Math.sin(t + 0.03) * r, zs - d * 0.022], [Math.cos(t - 0.03) * r, fy + Math.sin(t - 0.03) * r, zs - d * 0.022], [0, 0, -d]); }
    if (st >= 1) {
      // the crack down the header tank and the coolant that ran out of it
      const G = 0x4f6038;
      K.quad("D", 0x050505, [-0.05, y1 + 0.002, zc(0)], [-0.035, y1 + 0.002, zc(0)], [0.012, y1 + 0.002, zb(0)], [0.0, y1 + 0.002, zb(0)], [0, 1, 0]);
      K.quad("D", G, [-0.07, y1 - 0.002, zb(0) - d * 0.008], [0.09, y1 - 0.002, zb(0) - d * 0.008], [0.05, y0 + 0.05, zb(0) - d * 0.012], [-0.03, y0 + 0.02, zb(0) - d * 0.012], [0, 0, -d]);
      K.quad("D", G, [-0.16, F.floor(zR) + 0.006, zR - d * 0.10], [0.2, F.floor(zR) + 0.006, zR - d * 0.08], [0.13, F.floor(zR) + 0.006, zR - d * 0.36], [-0.09, F.floor(zR) + 0.006, zR - d * 0.30], [0, 1, 0]);
    }
    return { y: y1, z: zR - d * 0.05, hw: hw, back: zs - d * 0.055 };
  }

  /* WHAT CAME OUT OF IT. Coolant blown over the slam panel and the wing by the
     radiator (from stage 1), oil thrown out of the split cover up the firewall
     and both wings (from 2). On painted metal, where it shows. */
  function drawMess(K, F, st, eng) {
    const d = F.dir, GREEN = 0x4c5a38, OIL = 0x15100b;
    K.stain = true;
    // an uneven blot on the plane u, v facing n, and the drops round it
    const blot = function (col, at, u, v, n, r, seed) {
      for (let j = 0; j < (PHONE ? 1 : 3); j++) {
        const N = j ? 6 : 11, q = j ? r * (0.16 + 0.16 * hash(seed, j, 1)) : r, t0 = hash(seed, j, 8) * 6.28, far = j ? r * (1.15 + 0.5 * hash(seed, j, 2)) : 0;
        const O = [0, 1, 2].map((k) => at[k] + u[k] * Math.cos(t0) * far + v[k] * Math.sin(t0) * far), P = [];
        for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2, w = q * (0.78 + 0.34 * hash(i, seed, j)); P.push([0, 1, 2].map((k) => O[k] + u[k] * Math.cos(t) * w + v[k] * Math.sin(t) * w)); }
        for (let i = 1; i + 1 < N; i++) K.quad("D", col, P[0], P[i], P[i + 1], P[i + 1], n);
      }
    };
    // a run down the inner wing from under the seal
    const run = function (col, s, z, w, len) {
      const x = F.q.xo(z) - 0.041, y = F.q.rim(z) - 0.045, y1 = Math.max(F.shelf(z) > 0 ? F.shelf(z) + 0.004 : 0, y - len), xi = x - 0.013;
      if (y - y1 < 0.02) return;
      K.quad("D", col, [s * x, y, z - w], [s * x, y, z + w * 0.8], [s * xi, y1, z + w * 0.15], [s * xi, y1, z - w * 0.4], [-s, 0.2, 0]);
    };
    if (!F.bare && F.end === "front") {
      const W = Math.min(0.11, F.len * 0.12), zs = F.z1 - d * W * 0.5;
      for (let i = 0; i < 3; i++) { const x = -0.24 + i * 0.17 + 0.05 * hash(i, 2, 5); blot(GREEN, [x, Math.min(F.top(x, F.z1), F.box ? F.rim(F.z1) : 9) - 0.0275, zs], [1.7, 0, 0], [0, 0, 1], [0, 1, 0], W * 0.27, i + 11); }
      run(GREEN, -1, F.z1 - d * 0.16, 0.05, 0.12); run(GREEN, -1, F.z1 - d * 0.26, 0.025, 0.2);
    }
    if (st < 2 || F.bare) { K.stain = false; return; }
    const z0 = F.zw + d * 0.004;
    for (let i = 0; i < 6; i++) { const x = eng.x + (hash(i, 7, 1) - 0.5) * 0.7, y = F.q.top(x, F.zw) - 0.075 - 0.09 * hash(i, 3, 9); blot(OIL, [x, y, z0], [1, 0, 0], [0, 1, 0], [0, 0, d], 0.035 + 0.05 * hash(i, 5, 2), i + 31); }
    for (let i = 0; i < 4; i++) { run(OIL, i % 2 ? 1 : -1, eng.z + (hash(i, 9, 4) - 0.5) * 0.5, 0.05 + 0.07 * hash(i, 1, 6), 0.14 + 0.28 * hash(i, 8, 8)); }
    K.stain = false;
  }

  // `out`: the engine is not in it (the chop shop has it on a stand): its mounts, its hoses and a hole
  function buildBay(F, kind, st, away) { const it = baySteps(F, kind, st, away); let q; while (!(q = it.next()).done); return q.value; }
  function* baySteps(F, kind, st, away) {
    const K = new Kit(), d = F.dir, boot = kind === "boot";
    const lo = Math.min(F.zw, F.ze), hi = Math.max(F.zw, F.ze);
    const topQ = F.q.top, CLR = 0.062;
    const out = { at: [0, 0, 0], parts: [] };
    const note = (name, x, y, z, hx, y0, hz) => out.parts.push([name, x, y, z, hx, y0, hz]);
    if (!F.bare) { K.stain = boot; drawTub(K, F, boot); K.stain = false; yield; }                          // (a felt liner IS the wing: finish() leaves it where it lies)
    const zA = F.zw + d * 0.05;
    // the lowest the lid comes over a box centred (x, z), half sizes hx hz
    const lid = (x, z, hx, hz) => { let y = 9; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) y = Math.min(y, topQ(x + i * hx, clamp(z + j * hz, lo, hi))); return y - CLR; };
    const lowOver = (z0, z1) => { let x = 9; for (let i = 0; i <= 8; i++) x = Math.min(x, F.q.low(lerp(z0, z1, i / 8))); return x; };
    // a box part that stands on something: its foot runs down to the shelf, the wing or the tray
    const stand = function (name, x, z, hx, hz, h, draw) {
      const y1 = lid(x, z, hx, hz), over = (e) => (F.shelf(z + e * hz) > 0 && Math.abs(x) + hx > F.low(z + e * hz) ? F.shelf(z + e * hz) : -1);
      const foot = Math.max(F.q.floor(z), over(-1), over(-0.5), over(0), over(0.5), over(1));             // the wheel well's top is under it
      let y0 = Math.max(foot, y1 - h);
      if (y1 - y0 < 0.05) return null;
      if (y0 - foot > 0.01) K.box("D", 0x0d0e0f, x - hx * 0.8, x + hx * 0.8, foot, y0, z - hz * 0.8, z + hz * 0.8);
      draw(y0, y1);
      note(name, x, y1, z, hx, y0, hz);
      return [y0, y1];
    };
    const battery = (x, z, turn) => stand("battery", x, z, turn ? 0.12 : 0.088, turn ? 0.088 : 0.12, 0.19, function (y0, y1) {
      const hx = turn ? 0.12 : 0.088, hz = turn ? 0.088 : 0.12, t = y1 - 0.022;
      K.box("D", 0x121315, x - hx, x + hx, y0, t, z - hz, z + hz, 0.008);
      K.box("D", 0x2a2c2f, x - hx + 0.012, x + hx - 0.012, t, t + 0.006, z - hz + 0.012, z + hz - 0.012);
      const e = turn ? [[0.075, -0.05], [-0.075, -0.05]] : [[-0.05, 0.075], [-0.05, -0.075]];
      K.box("D", st >= 3 ? 0x2a0c08 : 0xa31710, x + e[0][0] - 0.02, x + e[0][0] + 0.02, t, y1, z + e[0][1] - 0.02, z + e[0][1] + 0.02, 0.006);
      K.cyl("M", 0xb8bcc0, [x + e[1][0], t, z + e[1][1]], [x + e[1][0], t + 0.018, z + e[1][1]], 0.011, 0.009, 6, 2);
      K.box("M", 0x4c5054, x - hx - 0.004, x + hx + 0.004, t + 0.004, t + 0.012, z - 0.012, z + 0.012);        // the clamp across it
      if (st < 3) { K.tube("D", 0x8f1510, [[x + e[0][0], y1 - 0.008, z + e[0][1]], [x * 0.75, y1 - 0.02, z - d * 0.12], [x * 0.55, y1 - 0.10, z - d * 0.16]], 0.009, 5, 3); K.tube("D", RUB, [[x + e[1][0], y1 - 0.01, z + e[1][1]], [x + e[1][0] + Math.sign(x) * 0.05, y1 - 0.03, z + e[1][1] + 0.05], [x + Math.sign(x) * 0.10, y0, z + 0.12]], 0.009, 5, 3); }
    });
    // the see-through bottle: green to its mark, dry once the radiator is split
    const bottle = (name, x, z, cap, fluid) => stand(name, x, z, 0.062, 0.075, 0.17, function (y0, y1) {
      const m = lerp(y0, y1, st >= 1 && fluid ? 0.08 : 0.55), t = y1 - 0.028;
      if (fluid) K.box("D", 0x6f7a45, x - 0.06, x + 0.06, y0, m, z - 0.073, z + 0.073);
      K.box("D", fluid ? 0xb9bbb0 : 0x17191b, x - 0.062, x + 0.062, fluid ? m : y0, t, z - 0.075, z + 0.075, 0.02);
      K.cyl("D", cap, [x, t, z], [x, y1, z], 0.027, 0.025, 8, 2);
    });
    const block = (name, x, z, hx, hz, h, col) => stand(name, x, z, hx, hz, h, function (y0, y1) {
      K.box("D", col, x - hx, x + hx, y0, y1, z - hz, z + hz, 0.014);
      for (let i = 0; i < 3; i++) K.box("D", 0x24272a, x - hx * 0.8, x + hx * 0.8, y1, y1 + 0.004, z - hz * 0.6 + i * hz * 0.5, z - hz * 0.6 + i * hz * 0.5 + 0.01);
    });

    if (boot) {
      /* THE FRONT BOOT of a car whose engine is behind you: a felt-lined tub,
         what people keep in it, and the fluid caps under the screen. */
      const zc = F.zw + d * 0.055;
      { const w = Math.min(0.5, F.q.low(zc) - 0.04), y = lid(0, zc, w, 0.03) - 0.02;                    // one cover across the bulkhead, two caps in it
        K.box("D", 0x202123, -w, w, y - 0.13, y, Math.min(F.zw, zc + d * 0.05), Math.max(F.zw, zc + d * 0.05), 0.014, true);
        [[w * 0.62, 0xe6e6e0], [-w * 0.55, 0x2b62c8]].forEach((c) => K.cyl("D", c[1], [c[0], y, zc], [c[0], y + 0.022, zc], 0.027, 0.025, 9, 2)); }
      const load = function (name, x, t, hx, hz, h, fn) {
        const z = lerp(F.zw, F.z1, t), y0 = Math.min(F.q.floor(z) + 0.05, F.q.rim(z) - 0.10) + 0.003, y1 = Math.min(y0 + h, lid(x, z, hx, hz) - 0.01);
        if (y1 - y0 > 0.04) { fn(y0, y1, z); note(name, x, y1, z, hx, y0, hz); }
      };
      load("bag", 0.17, 0.42, 0.18, 0.13, 0.20, function (y0, y1, z) { K.box("D", 0x6b3a1c, -0.01, 0.35, y0, y1, z - 0.13, z + 0.13, 0.05); K.tube("D", 0x351b0c, [[0.07, y1 - 0.02, z - 0.05], [0.10, y1 + 0.012, z - 0.05], [0.24, y1 + 0.012, z - 0.05], [0.27, y1 - 0.02, z - 0.05]], 0.009, 5, 2); K.box("M", 0xb09a5a, 0.16, 0.18, y1, y1 + 0.004, z - 0.02, z + 0.02); });
      load("tools", -0.24, 0.40, 0.12, 0.10, 0.10, function (y0, y1, z) { K.cyl("D", 0x15161a, [-0.36, (y0 + y1) / 2, z], [-0.12, (y0 + y1) / 2, z], (y1 - y0) / 2, (y1 - y0) / 2, 9, 3); [-0.31, -0.17].forEach((x) => K.cyl("D", 0x7a1414, [x - 0.01, (y0 + y1) / 2, z], [x + 0.01, (y0 + y1) / 2, z], (y1 - y0) / 2 + 0.003, (y1 - y0) / 2 + 0.003, 9, 0)); });
      out.at = [0, F.q.floor(lerp(F.zw, F.z1, 0.5)) + 0.15, lerp(F.zw, F.z1, 0.5)];
      yield; return yield* finish(K, F, st, out);
    }

    const front = F.end === "front", E = ENG[ENG_OF[kind][0]], o = ENG_OF[kind][1], Z = sizeOf(kind);
    // -- the radiator, under the slam panel (a rear engine's stays in the nose)
    let R = null, zE = F.ze - d * 0.05;
    if (front) {
      const zR = F.bare ? F.ze - d * 0.02 : F.z1 - d * 0.035, W = Math.min(0.11, F.len * 0.12);
      const yR = F.bare ? F.top(0, zR) - 0.12 : Math.min(F.top(0, F.z1), F.box ? F.rim(F.z1) : 9, F.top(Math.min(0.4, F.xo(F.z1) - 0.1), F.z1)) - 0.060;
      R = drawRadiator(K, F, zR, yR, st, kind === "ev");
      zE = R ? R.back - d * 0.015 : zR - d * W;
      if (R) note("radiator", 0, R.y, R.z, R.hw, F.floor(zR), 0.05);
      // the latch on the slam panel, and the prop rod lying in its clip
      if (!F.bare) { const zl = F.z1 - d * W * 0.5, yl = F.top(0, F.z1) - 0.031; if (!F.box) { K.box("M", 0x8a8e92, -0.035, 0.035, yl, yl + 0.012, zl - 0.022, zl + 0.022); K.box("M", 0x232528, -0.012, 0.012, yl + 0.012, yl + 0.02, zl - 0.018, zl + 0.018); } }
    }
    yield;
    // -- the engine, turned and scaled to the room between the wells
    const LA = Math.abs(zE - zA), XA = lowOver(zA, zE) - 0.015, len = E.across ? Z.W : Z.L, wid = E.across ? Z.L : Z.W;
    const yF = F.q.floor((zA + zE) / 2) + 0.01;
    // (a tractor's engine is as long as it is: under a short hood its tail runs back beneath the cowl, and finish() ends it at the firewall)
    const LE = F.bare ? Math.max(LA, 1.46) : LA;
    let k = clamp(Math.min(LE / len, XA * 2 / wid), 0.42, F.len > 1.05 && XA > 0.6 ? 1.26 : 1.12), zc = (zA + zE) / 2, yT = 9;
    for (let it = 0; it < 3; it++) {
      const hl = len * k / 2, hw = wid * k / 2 * 0.55;
      zc = hl * 2 > LA && F.bare ? zE - d * hl : lerp(zA + d * hl, zE - d * hl, E.across ? 0.6 : front ? 0.42 : 0.35);
      yT = lid(0, zc, hw, hl * 0.9);
      const kh = (yT - yF) / Z.H;
      if (k > kh * 1.25) k = Math.max(0.42, kh * 1.25);                                            // a sump may stand in the tray's well, no deeper
      yT = Math.min(yT, yF + Z.H * k + (F.bare ? 0 : 0.10));                                       // and it hangs low, not up under the lid
    }
    const yb = yT - Z.H * k, xc = E.across ? clamp(-0.05, -(XA - wid * k / 2), XA - wid * k / 2) : 0;
    // across: the belts face the right wing, the gearbox the left (offside left out of the light)
    if (!away) {
      K.push(xc, yb, zc, E.across ? -Math.PI / 2 : E.tail ? Math.PI : 0, k);
      K.push(-Z.cx, 0, -Z.cz);
      E.draw(K, st, o);
      K.pop(); K.pop();
      note("engine", xc, yT, zc, wid * k / 2, Math.max(yF, yb), len * k / 2);
    }
    out.at = [xc, yT - 0.12, zc]; out.k = k;
    // its mounts, out to the wings (or down to the frame rails of a tractor)
    [1, -1].forEach(function (s) {
      const y = Math.max(yF, yb) + (F.rail ? 0 : 0.13), xi = s * (E.across ? wid * k / 2 * 0.55 : 0.13 * k), z = zc + d * len * k * 0.12, xo = s * (F.rail ? F.rail + 0.05 : Math.min(F.low(z - 0.05), F.low(z), F.low(z + 0.05)) - 0.003);
      K.box("M", 0x26282b, Math.min(xi, xo), Math.max(xi, xo), F.rail ? 0.80 : y, F.rail ? 0.86 : y + 0.05, z - 0.05, z + 0.05, 0.01);
      K.cyl("D", RUB, [xo * 0.86, F.rail ? 0.86 : y + 0.05, z], [xo * 0.86, (F.rail ? 0.86 : y + 0.05) + 0.03, z], 0.032, 0.03, 8, 2);
    });
    yield;
    if (st >= 1 && st < 3 && !away) drawMess(K, F, st, { x: xc, z: zc });
    const eng = { x0: xc - wid * k / 2, x1: xc + wid * k / 2, top: yT, z0: zc - len * k / 2, z1: zc + len * k / 2, front: zc + d * len * k / 2, rear: zc - d * len * k / 2 };

    if (front) {
      const LX = (z, w) => Math.max(F.q.low(z) - w - 0.012, 0.2);
      if (!F.bare) {
        const zb = zA + d * 0.13, zf = lerp(eng.front, zE, 0.3) - d * 0.06, sd = E.across ? 1 : 1;
        // battery and air box: by the gearbox on a car with its engine across, in the front corners otherwise
        if (E.across) { battery(sd * LX(zb + d * 0.05, 0.12), zb + d * 0.05, true); }
        else battery(LX(zf, 0.10), zf, false);
        const ax = E.across ? sd * LX(zb + d * 0.30, 0.13) : -LX(zf, 0.12), az = E.across ? zb + d * 0.30 : zf;
        const A = kind === "ev" ? block("junction box", ax, az, 0.10, 0.11, 0.15, 0x1a1c1f) : block("air box", ax, az, 0.115, 0.115, 0.20, PLAS);
        if (A && kind !== "ev") {
          const y = A[1] - 0.05, tx = E.across ? xc + 0.02 : 0.0, tz = E.across ? zc + d * 0.27 * k : eng.front - d * 0.04;
          K.tube("D", 0x131416, [[ax - Math.sign(ax) * 0.09, y, az], [lerp(ax, tx, 0.45), Math.min(y + 0.04, lid(lerp(ax, tx, 0.45), lerp(az, tz, 0.4), 0.04, 0.04)), lerp(az, tz, 0.4) + d * 0.03], [tx + Math.sign(ax) * 0.03, yT - 0.18 * k, tz]], 0.04, 8, 4);
        } else if (A) K.tube("D", HV, [[ax * 0.9, A[1] - 0.03, az - d * 0.08], [ax * 0.7, A[1] - 0.01, az - d * 0.18], [xc - 0.13 * k, yT - 0.06, zc + d * 0.08]], 0.014, 6, 4);
        // brake booster, master cylinder and its bottle on the firewall, driver's side
        const bx = E.across ? 0.16 : LX(zb, 0.12) - 0.02, bz = F.zw + d * 0.012, by = lid(bx, bz + d * 0.12, 0.08, 0.10) - 0.10;
        if (by > F.q.floor(bz) + 0.16 && !E.across) {
          K.cyl("D", 0x0e0f10, [bx, by, bz], [bx, by, bz + d * 0.085], 0.10, 0.085, 14, 2);
          K.cyl("M", ALU, [bx, by, bz + d * 0.085], [bx, by, bz + d * 0.21], 0.024, 0.022, 8, 2);
          K.box("D", 0xc9cabf, bx - 0.028, bx + 0.028, by + 0.022, by + 0.075, bz + d * 0.15 - 0.045, bz + d * 0.15 + 0.045, 0.012);
          K.cyl("D", PLAS, [bx, by + 0.075, bz + d * 0.15], [bx, by + 0.093, bz + d * 0.15], 0.021, 0.02, 8, 2);
          note("brake booster", bx, by + 0.093, bz + d * 0.10, 0.1, by - 0.1, 0.1);
        }
        // coolant on the right wing, washer and fuses on the left
        const zs = clamp(F.axle + d * 0.17, Math.min(zA, zE) + 0.1, Math.max(zA, zE) - 0.05), zq = zA + d * 0.12;
        const cx = -(F.q.xo(zs) - 0.05 - 0.066);
        const cool = bottle("coolant bottle", -LX(zq, 0.075), zq, 0x14161a, true) || bottle("coolant bottle", cx, zs, 0x14161a, true);
        block("fuse box", F.q.xo(zs) - 0.05 - 0.07, zs, 0.062, 0.10, 0.10, 0x141518);
        K.cyl("D", 0x1b4fae, [cx + 0.02, F.q.rim(zE) - 0.12, zE], [cx + 0.02, Math.min(F.q.rim(zE) - 0.05, lid(cx + 0.02, zE, 0.02, 0.02)), zE], 0.026, 0.024, 8, 2);
        if (cool && R && st < 1) K.tube("D", RUB, [[-LX(zq, 0.075), cool[0] + 0.04, zq + d * 0.07], [-LX(zq, 0.1) - 0.0, cool[0] + 0.03, lerp(zq, zE, 0.5)], [-R.hw * 0.8, R.y - 0.03, R.z - d * 0.02]], 0.011, 5, 4);
        // loom along the firewall and down each wing
        const wy = (x, z) => lid(x, z, 0.01, 0.01) - 0.02, zl = F.zw + d * 0.025;
        K.tube("D", 0x101011, [[-0.46, wy(-0.46, zl), zl], [-0.2, wy(-0.2, zl) - 0.02, zl], [0.15, wy(0.15, zl) - 0.01, zl], [0.46, wy(0.46, zl), zl]].map((p) => [clamp(p[0], -F.q.low(zl) + 0.03, F.q.low(zl) - 0.03), p[1], p[2]]), 0.012, 5, 3);
        if (st < 3) [[0.3, 0x1c1c1d], [-0.3, 0x5b1210]].forEach((w) => K.tube("D", w[1], [[w[0] * 1.2, wy(w[0], zl), zl], [w[0] * 0.8, wy(w[0] * 0.8, zc - d * 0.05) - 0.02, lerp(zl, zc, 0.6)], [w[0] * 0.45 * k, yT - 0.09 * k, zc]], 0.007, 4, 4));
        // heater hoses through the firewall
        if (kind !== "ev") [0.05, 0.10].forEach((x) => K.tube("D", RUB, [[-x - 0.10, wy(-x, zl) - 0.09, F.zw + d * 0.004], [-x - 0.11, wy(-x, zl) - 0.05, lerp(F.zw, zc, 0.35)], [-x - 0.04, yT - 0.2 * k, zc - d * 0.10 * k]], 0.014, 6, 3));
      }
      // top hose from the engine to the header tank: off its neck once the radiator goes
      if (R) {
        const hx = -R.hw * 0.55, hy = R.y - 0.022, sx = E.across ? xc + 0.05 : -0.06 * k, sz = E.across ? zc + d * 0.12 : eng.front - d * 0.05, sy = yT - 0.16 * k;
        if (st < 1) K.tube("D", RUB, [[sx, sy, sz], [lerp(sx, hx, 0.4), Math.min(sy + 0.05, lid(lerp(sx, hx, 0.4), lerp(sz, R.z, 0.45), 0.03, 0.03)), lerp(sz, R.z, 0.45)], [hx, hy, R.z - d * 0.03]], 0.024, 8, 5);
        else K.tube("D", RUB, [[sx, sy, sz], [lerp(sx, hx, 0.4), sy + 0.02, lerp(sz, R.z, 0.35)], [lerp(sx, hx, 0.7), sy - 0.10, lerp(sz, R.z, 0.62)]], 0.024, 8, 5);
        K.cyl("M", 0xa2a6aa, [hx, hy, R.z - d * 0.018], [hx, hy, R.z - d * 0.045], 0.027, 0.027, 8, 2, st < 1 ? 0xa2a6aa : 0x0a0a0a);
      }
      if (F.bare) {
        // a tractor: header bottle on the cab wall, the air pipe across from the stack-side cleaner, batteries are on the frame
        const zq = F.zw + d * 0.09;
        K.box("D", 0xb9bbb0, -0.36, -0.06, 1.62, 1.80, zq - 0.06, zq + 0.06, 0.03); K.cyl("D", 0x14161a, [-0.21, 1.79, zq], [-0.21, 1.83, zq], 0.035, 0.03, 9, 2);
        if (st < 1) K.box("D", 0x6f7a45, -0.362, -0.058, 1.625, 1.72, zq - 0.062, zq + 0.062);
        K.box("D", 0x17191b, -0.36, -0.06, 1.0, 1.62, F.zw - d * 0.02, F.zw + d * 0.02);
        note("coolant bottle", -0.21, 1.83, zq, 0.15, 1.62, 0.06);
        K.box("M", 0x26282b, -0.40, 0.40, 0.70, 0.80, zE - 0.03, zE + 0.05, 0.01);
      }
    } else {
      /* BEHIND THE SEATS: the silencer across the tail, its pipes, the oil
         tank and a brace over the top. */
      const zs = F.z1 - d * 0.02, ym = lid(0, zs, 0.3, 0.05) - 0.12, w = Math.min(0.42, F.q.low(zs) - 0.02);
      if (ym > F.q.floor(zs) + 0.08) { K.cyl("M", 0x8f867a, [-w, ym, zs], [w, ym, zs], 0.08, 0.08, 12, 3); note("silencer", 0, ym + 0.08, zs, w, ym - 0.08, 0.08); K.box("M", 0x26282b, -w * 0.8, w * 0.8, F.q.floor(zs), ym - 0.07, zs - 0.02, zs + 0.02); }
      const zo = zA + d * 0.10; bottle("coolant bottle", -(F.q.low(zo) - 0.08), zo, 0x14161a, true); bottle("oil tank", F.q.low(zo) - 0.08, zo, 0xb98a12, false);
      if (Math.abs(F.len) > 0.9) [1, -1].forEach((s) => K.tube("M", 0x1b1d20, [[s * (F.q.low(zA) - 0.03), lid(s * 0.5, zA, 0.03, 0.03), zA], [s * 0.05, lid(0, lerp(zA, zc, 0.8), 0.03, 0.03), lerp(zA, zc, 0.8)]], 0.016, 6, 1));
    }
    yield; return yield* finish(K, F, st, out);
  }

  /* THE LAST PASS over every vertex: nothing leaves the room, the deeper it
     sits the less light it gets, and the state of the engine is on it. */
  function* finish(K, F, st, out) {
    const lo = Math.min(F.zw, F.ze) + 0.002, hi = Math.max(F.zw, F.ze) - 0.002, at = out.at, geos = {};
    let tris = 0;
    for (const ch in K.ch) {
      const C = K.ch[ch], P = C.p, N = P.length / 3; if (!N) continue;
      for (let i = 0; i < N; i++) {
        if (i % 3000 === 2999) yield;
        const o = i * 3;
        let x = P[o], y = P[o + 1], z = P[o + 2];
        if (ch !== "T" && !C.s[i]) {
          z = clamp(z, lo, hi);
          const w = F.q.wall(z), inHole = z > F.zMin && z < F.zMax && Math.abs(x) < F.q.xo(z);
          x = clamp(x, -w, w);
          if (Math.abs(x) > 0.3 && !F.bare && Math.abs(x) > F.low(z)) y = Math.max(y, F.shelf(z) + 0.004);   // over the wheel, never in its well
          y = clamp(y, F.bare ? 0.45 : F.q.floor(z) + 0.004, F.q.top(x, z) - (inHole ? 0.055 : 0.04));
          P[o] = x; P[o + 1] = y; P[o + 2] = z;
        }
        const top = F.q.top(x, z), dep = clamp((top - y) / Math.max(0.25, top - F.q.floor(z)), 0, 1);
        let ao = 1 - 0.46 * dep, r = C.c[o], g = C.c[o + 1], b = C.c[o + 2];
        const h = hash(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40));
        // road dust lies on what faces up and stays out of the light
        if (C.n[o + 1] > 0.6 && ch !== "T" && !C.s[i]) { const u = 0.10 + 0.12 * h; r = lerp(r, 0.075, u); g = lerp(g, 0.068, u); b = lerp(b, 0.058, u); }
        if (st >= 2 && !C.s[i]) {
          // oil: thrown out from the block, black and wet, down everything under it
          const q = Math.hypot(x - at[0], (y - at[1]) * 0.6, z - at[2]), u = clamp((0.56 - q) / 0.30, 0, 1) * (h > 0.42 ? 0.72 : 0.1) * (st === 2 && !(ch === "T") ? 1 : 0.6);
          r = lerp(r, 0.016, u); g = lerp(g, 0.011, u); b = lerp(b, 0.006, u);
        }
        if (st >= 3) {
          // it burnt: soot, with bare steel going to rust where it was hottest
          const u = 0.90 + 0.09 * h, rust = ch === "M" && h > 0.55 ? 1 : 0;
          r = lerp(r, rust ? 0.075 : 0.020, u); g = lerp(g, rust ? 0.038 : 0.018, u); b = lerp(b, rust ? 0.022 : 0.016, u);
        }
        C.c[o] = r * ao; C.c[o + 1] = g * ao; C.c[o + 2] = b * ao;
      }
      geos[ch] = geoOf(C.p, C.n, C.c, F.bend);
      tris += N / 3; yield;
    }
    out.geos = geos; out.tris = tris;
    return out;
  }
  function geoOf(p, n, c, bend) {
    const g = new THREE.BufferGeometry();
    if (bend) for (let i = 0; i < p.length; i += 3) p[i + 2] += bend(p[i], p[i + 2], p[i + 1]);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(c), 3));
    g.computeBoundingBox(); g.computeBoundingSphere();
    g._shared = true;
    return g;
  }

  /* THE LID'S UNDERSIDE: a pressed frame round the edge and two ribs with a
     cross rib, the panels between them bare: the paint inside a hood is thin and dull. Measured down
     from the skin, so it follows its crown. A truck's hood is a deep shell: its
     inside is the shell itself turned over (cutLid makes that one). */
  function buildUnder(F) {
    if (F.box) return null;
    const K = new Kit(); const U = [-1, -0.985, -0.90, -0.86, -0.33, -0.29, -0.15, -0.11, 0.11, 0.15, 0.29, 0.33, 0.86, 0.90, 0.985, 1];
    const V = [0, 0.012, 0.09, 0.115, 0.46, 0.485, 0.575, 0.60, 0.87, 0.895, 0.988, 1];
    const rib = (u, v) => Math.abs(u) > 0.88 || (Math.abs(u) > 0.13 && Math.abs(u) < 0.31) || v < 0.10 || v > 0.88 || (v > 0.47 && v < 0.59);
    const depth = (u, v) => (Math.abs(u) > 0.999 || v < 0.001 || v > 0.999 ? 0.0 : Math.abs(u) > 0.98 || v < 0.02 || v > 0.98 ? 0.010 : rib(u, v) ? 0.042 : 0.020);
    const P = (i, j) => { const z = lerp(F.z0, F.z1, V[j]), x = U[i] * F.cutX(z); return [x, F.top(x, z) - depth(U[i], V[j]), z]; };
    for (let j = 0; j + 1 < V.length; j++) for (let i = 0; i + 1 < U.length; i++) {
      const u = (U[i] + U[i + 1]) / 2, v = (V[j] + V[j + 1]) / 2, pad = !rib(u, v) && Math.abs(u) < 0.86 && v > 0.115 && v < 0.87 && !(Math.abs(u) > 0.11 && Math.abs(u) < 0.33);
      const flat = Math.abs(depth(U[i], V[j]) - depth(U[i + 1], V[j + 1])) < 0.001;
      K.quad("T", pad ? 0x8e8f90 : flat ? 0xe2e2e2 : 0xa8a8a8, P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), [0, -1, 0]);
    }
    // the hinge arms at one end, the striker at the other
    const z0 = F.z0, d = F.dir;
    [1, -1].forEach(function (s) { const x = s * (F.cutX(z0) - 0.075), y = F.top(x, z0) - 0.045; K.box("T", 0x1a1a1b, x - 0.012, x + 0.012, y - 0.018, y + 0.006, Math.min(z0 + d * 0.012, z0 + d * 0.20), Math.max(z0 + d * 0.012, z0 + d * 0.20), 0, true); });
    { const z = F.z1 - d * Math.min(0.055, F.len * 0.06), y = F.top(0, z) - 0.042; K.box("T", 0x55585b, -0.028, 0.028, y - 0.016, y, z - 0.006, z + 0.006, 0, true); }
    const C = K.ch.T;
    return { geo: geoOf(C.p, C.n, C.c, F.bend), tris: C.p.length / 9 };
  }

  // ---- the caches: per body, engine and state; the ones nobody has open go first
  const bays = new Map(), unders = new Map(), BAY_CACHE = 10;
  const bayKey = (F, kind, st, away) => F.key + "|" + kind + "|" + st + (away ? "|away" : ""), bayJobs = new Map();
  function bayOf(F, kind, st, away) {
    const key = bayKey(F, kind, st, away);
    let b = bays.get(key);
    if (b) { bays.delete(key); bays.set(key, b); return b; }
    const J = bayJobs.get(key); bayJobs.delete(key);
    b = J && J.finish() || buildBay(F, kind, st, away); b.key = key; b.uses = 0;
    bays.set(key, b);
    if (bays.size > BAY_CACHE) for (const q of bays) { if (bays.size <= BAY_CACHE) break; if (q[1].uses <= 0 && q[1] !== b) { for (const c in q[1].geos) { if (CBZ.carLodForget) CBZ.carLodForget(q[1].geos[c]); q[1].geos[c].dispose(); } bays.delete(q[0]); } }
    return b;
  }
  // is it made? If not it is being made, a piece at a time (25 ms for a stage of an engine nobody has seen yet); `hurry`: the lid is on its way up
  function bayReady(F, kind, st, away, hurry) {
    const key = bayKey(F, kind, st, away); if (bays.has(key) || !CBZ.inPieces || CBZ.cardUp) return true;
    let J = bayJobs.get(key); if (!J) bayJobs.set(key, J = CBZ.inPieces(baySteps(F, kind, st, away), { name: "an engine bay", near: true }));
    if (hurry && !J.done) J.first(12);
    return J.done;
  }
  function underOf(F) { let u = unders.get(F.key); if (u === undefined) unders.set(F.key, u = buildUnder(F)); return u; }

  // ---- materials: one program for all of it (Standard, vertex colours)
  const mats = {}, tubMats = new Map();
  function std(name, o) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ color: 0xffffff, vertexColors: true, envMap: CBZ.ENV || null }, o));
    m.name = name; m._shared = true; m.userData.debrisKind = "metal";
    if (!m.envMap && CBZ.pbrTwins) CBZ.pbrTwins.push(m);                                            // core/gfx.js fills it with the tier's
    return m;
  }
  const matM = () => mats.M || (mats.M = std("bay-metal", { roughness: 0.42, metalness: 0.32, envMapIntensity: 0.9 }));
  const matD = () => mats.D || (mats.D = std("bay-dark", { roughness: 0.50, metalness: 0.04, envMapIntensity: 0.6 }));
  // the wings and the lid's inside wear the car's own colour, duller: primer and one coat, no lacquer
  function matT(paint) {
    const c = paint && paint.color ? paint.color : null, hex = c ? c.getHex() : 0x3a3f46;
    let m = tubMats.get(hex);
    if (!m) {
      if (tubMats.size > 40) tubMats.clear();
      m = std("bay-wing", { roughness: 0.58, metalness: 0.12, envMapIntensity: 0.4 });
      m.color.setHex(hex).multiplyScalar(0.80);
      tubMats.set(hex, m);
    }
    return m;
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "engine-bay", order: 5, upload: false,
    ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); },
    make: function () { return [CBZ.warmStandIn(matD(), "nc"), CBZ.warmStandIn(matM(), "nc"), CBZ.warmStandIn(matT(null), "nc")]; },
  });

  /* ---- 6. CUTTING THE LID OUT ---------------------------------------------
     Every mesh of the body that has metal inside the hood's outline gives it
     up: triangles across the seam are split on it, so the hole and the lid
     share one edge. What lies ON the hood (a scoop, a badge, a stripe, the
     mirrored AMBULANCE) goes with it; what lies under it stays. Dents are
     kept: `rest` is the undented shape crashdeform.js remembers per mesh. */
  function skipCut(o) {
    const u = o.userData;
    if (!u) return false;
    if (u.engineBay || u.playerWheel || u.carDoor || u.carLid || u.doorsShut || u.carGlass || u._cbzCarPane || u._cbzCarGlassTeeth || u.occupant || u.humanScale || u.characterMetric || u.people || u.carScreen) return true;
    return /^(cabin|people|sever-stump)/.test(o.name || "") || !!o.isSkinnedMesh || !!o.isInstancedMesh || !!o.isSprite;
  }
  const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4(), _box = new THREE.Box3(), _v = new THREE.Vector3();
  function lerpV(a, b, t) { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] + (b[i] - a[i]) * t; return o; }
  // keep the side of a convex polygon where f >= 0; the rest goes to `rest`
  function split(poly, f, rest) {
    const a = [], b = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
      (fp >= 0 ? a : b).push(p);
      if ((fp >= 0) !== (fq >= 0)) { const m = lerpV(p, q, fp / (fp - fq)); a.push(m); b.push(m); }
    }
    if (b.length > 2) rest.push(b);
    return a.length > 2 ? a : null;
  }
  function cutMesh(F, geo, rest, M, painted) {
    const pos = geo.attributes.position, idx = geo.index ? geo.index.array : null, nT = ((idx ? idx.length : pos.count) / 3) | 0;
    const names = Object.keys(geo.attributes), attrs = names.map((k) => geo.attributes[k]), W = 3 + (rest ? 3 : 0) + attrs.reduce((n, a) => n + a.itemSize, 0);
    let R = rest || (pos.isInterleavedBufferAttribute || pos.normalized ? null : pos.array);
    if (!R) { R = new Float32Array(pos.count * 3); for (let i = 0; i < pos.count; i++) { R[i * 3] = pos.getX(i); R[i * 3 + 1] = pos.getY(i); R[i * 3 + 2] = pos.getZ(i); } }
    const e = M.elements, zMin = F.zMin, zMax = F.zMax, q = F.q, vi = (t, k) => (idx ? idx[t * 3 + k] : t * 3 + k);
    // -- where every triangle near the hood lies, in the car. Ten thousand of
    //    them are nowhere near it: along the car first, and out.
    const near = [], NP = [], ALONG = F.box ? 0 : 0.35, za = zMin - ALONG, zb = zMax + ALONG;
    const e0 = e[0], e1 = e[1], e2 = e[2], e4 = e[4], e5 = e[5], e6 = e[6], e8 = e[8], e9 = e[9], e10 = e[10], e12 = e[12], e13 = e[13], e14 = e[14];
    for (let t = 0, o = 0; t < nT; t++, o += 3) {
      const a = (idx ? idx[o] : o) * 3, b = (idx ? idx[o + 1] : o + 1) * 3, c = (idx ? idx[o + 2] : o + 2) * 3;
      const z0 = e2 * R[a] + e6 * R[a + 1] + e10 * R[a + 2] + e14, z1 = e2 * R[b] + e6 * R[b + 1] + e10 * R[b + 2] + e14, z2 = e2 * R[c] + e6 * R[c + 1] + e10 * R[c + 2] + e14;
      const zl = z0 < z1 ? (z0 < z2 ? z0 : z2) : (z1 < z2 ? z1 : z2), zh = z0 > z1 ? (z0 > z2 ? z0 : z2) : (z1 > z2 ? z1 : z2);
      if (zh <= za || zl >= zb) continue;
      const y0 = e1 * R[a] + e5 * R[a + 1] + e9 * R[a + 2] + e13, y1 = e1 * R[b] + e5 * R[b + 1] + e9 * R[b + 2] + e13, y2 = e1 * R[c] + e5 * R[c + 1] + e9 * R[c + 2] + e13;
      // under the skin (a wheel well, the undertray, a lamp's back): not the hood's
      const zm = clamp((zl + zh) / 2, zMin, zMax), yh = Math.max(y0, y1, y2);
      if (yh < (F.box ? q.rim(zm) : q.rim(zm) - 0.05) || Math.min(y0, y1, y2) > q.top(0, zm) + 0.45) continue;          // (nor what hangs half a metre over it: a tractor's sun visor went up with the hood)
      const x0 = e0 * R[a] + e4 * R[a + 1] + e8 * R[a + 2] + e12, x1 = e0 * R[b] + e4 * R[b + 1] + e8 * R[b + 2] + e12, x2 = e0 * R[c] + e4 * R[c + 1] + e8 * R[c + 2] + e12;
      if (x0 * x1 > 0 && x1 * x2 > 0 && Math.min(Math.abs(x0), Math.abs(x1), Math.abs(x2)) > q.cutX(zm) + 0.35) continue;
      const s = F.straight;
      near.push(t); NP.push(s ? [x0, y0, s(x0, z0, y0), x1, y1, s(x1, z1, y1), x2, y2, s(x2, z2, y2)] : [x0, y0, z0, x1, y1, z1, x2, y2, z2]);
    }
    if (!near.length) return null;
    /* A PART THAT STANDS ON THE HOOD IS NOT SAWN THROUGH. A scoop, a wing on
       its two posts, a lamp that reaches back over the wing: pieces joined by
       shared corners, standing 3 cm or more proud. Each goes whole with the
       side its middle is on; only what lies flat on the skin is cut.        */
    const own = new Int32Array(near.length), part = new Uint8Array(near.length);                    // part: 1 the lid's, 2 the body's, whole
    // (4 cm past the free edge counts, where a wing overhangs; never past the hinge, where the screen begins to rise)
    const p0 = zMin + (F.dir > 0 ? 0.03 : -0.04), p1 = zMax + (F.dir > 0 ? 0.04 : -0.03);
    // (and a wing is wider than its cover; ahead, what stands beside the hood is the fender over the wheel)
    const side = F.dir > 0 ? 0.04 : 0.3;
    const proud = (x, y, z) => z > p0 && z < p1 && Math.abs(x) < q.cutX(z) + side && y > q.top(x, z) + 0.03;
    if (!F.box && NP.some((P) => proud(P[0], P[1], P[2]) || proud(P[3], P[4], P[5]) || proud(P[6], P[7], P[8]))) {
      const root = (i) => { while (own[i] !== i) i = own[i] = own[own[i]]; return i; }, at = new Map();
      for (let i = 0; i < near.length; i++) own[i] = i;
      for (let i = 0; i < near.length; i++) for (let k = 0; k < 9; k += 3) {
        const P = NP[i], h = Math.round(P[k] * 2000) * 73856093 ^ Math.round(P[k + 1] * 2000) * 19349663 ^ Math.round(P[k + 2] * 2000) * 83492791, j = at.get(h);
        if (j == null) at.set(h, i); else { const a = root(i), b = root(j); if (a !== b) own[a] = b; }
      }
      const box = new Map();
      for (let i = 0; i < near.length; i++) {
        const r = root(i), P = NP[i]; let B = box.get(r); if (!B) box.set(r, B = [9, -9, 9, -9, 0]);
        for (let k = 0; k < 9; k += 3) {
          const x = P[k], y = P[k + 1], z = P[k + 2];
          B[0] = Math.min(B[0], x); B[1] = Math.max(B[1], x); B[2] = Math.min(B[2], z); B[3] = Math.max(B[3], z);
          if (proud(x, y, z)) B[4] = 1;
        }
      }
      for (let i = 0; i < near.length; i++) {
        const B = box.get(root(i)); if (!B[4]) continue;
        const x = (B[0] + B[1]) / 2, z = (B[2] + B[3]) / 2;
        part[i] = z > zMin && z < zMax && Math.abs(x) < q.cutX(z) ? 1 : 2;
      }
    }
    const read = function (i, P, k) {
      const o = new Float32Array(W); let c = 3;
      o[0] = P[k]; o[1] = P[k + 1]; o[2] = P[k + 2];
      if (rest) { o[3] = rest[i * 3]; o[4] = rest[i * 3 + 1]; o[5] = rest[i * 3 + 2]; c = 6; }
      for (const A of attrs) for (let n = 0; n < A.itemSize; n++) o[c++] = A.getComponent(i, n);
      return o;
    };
    const gone = new Uint8Array(nT), lid = [], body = [];
    const fz0 = (p) => p[2] - zMin, fz1 = (p) => zMax - p[2], fx = (p) => q.cutX(p[2]) - Math.abs(p[0]), fy = (p) => p[1] - q.rim(p[2]);
    for (let n = 0; n < near.length; n++) {
      if (part[n] === 2) continue;
      const t = near[n], P = NP[n];
      if (part[n] !== 1 && (Math.max(P[2], P[5], P[8]) <= zMin || Math.min(P[2], P[5], P[8]) >= zMax)) continue;
      const tri = [read(vi(t, 0), P, 0), read(vi(t, 1), P, 3), read(vi(t, 2), P, 6)];
      if (part[n] === 1) { gone[t] = 1; lid.push(tri); continue; }
      const off = [];
      let poly = split(tri, fz0, off); if (poly) poly = split(poly, fz1, off);
      if (!poly) continue;
      // |x| bends at the centre line: cut there first so the sides are straight
      const halves = [], o2 = [], h0 = split(poly, (p) => p[0], o2); if (h0) halves.push(h0); for (const r of o2) halves.push(r);
      const got = [];
      for (let h of halves) {
        h = split(h, fx, off); if (h && F.box) h = split(h, fy, off);
        if (!h) continue;
        let x = 0, y = 0, z = 0; for (const p of h) { x += p[0]; y += p[1]; z += p[2]; } x /= h.length; y /= h.length; z /= h.length;
        (F.box || y > q.top(x, z) - 0.022 ? got : off).push(h);
      }
      if (!got.length) continue;                                                                    // whole, not in pieces
      gone[t] = 1;
      for (const h of got) lid.push(h);
      for (const h of off) body.push(h);
    }
    if (!lid.length) return null;
    // half of a 7 mm shut line is not worth a draw of its own: the seam stays on the body
    if (!painted) { let A = 0; for (const h of lid) for (let i = 1; i + 1 < h.length; i++) { _a.set(h[i][0] - h[0][0], h[i][1] - h[0][1], h[i][2] - h[0][2]); _b.set(h[i + 1][0] - h[0][0], h[i + 1][1] - h[0][1], h[i + 1][2] - h[0][2]); A += _a.cross(_b).length() / 2; } if (A < 0.035) return null; }
    const make = function (polys, keep) {
      let nk = 0; if (keep) for (let t = 0; t < nT; t++) if (!gone[t]) nk++;
      let v = nk * 3; for (const p of polys) v += (p.length - 2) * 3;
      const g = new THREE.BufferGeometry(), base = new Float32Array(v * 3), car = keep ? null : new Float32Array(v * 3);
      const outA = attrs.map((A) => new THREE.BufferAttribute(new A.array.constructor(v * A.itemSize), A.itemSize, A.normalized));
      let o = 0;
      // what stays is copied in runs: most of a body is nowhere near its hood
      if (keep && !idx) {
        for (let t = 0; t < nT;) {
          if (gone[t]) { t++; continue; }
          let u = t; while (u < nT && !gone[u]) u++;
          for (let a = 0; a < attrs.length; a++) { const S = attrs[a].itemSize; outA[a].array.set(attrs[a].array.subarray(t * 3 * S, u * 3 * S), o * S); }
          if (rest) base.set(rest.subarray(t * 9, u * 9), o * 3);
          o += (u - t) * 3; t = u;
        }
      } else if (keep) for (let t = 0; t < nT; t++) if (!gone[t]) for (let k = 0; k < 3; k++, o++) {
        const i = vi(t, k);
        for (let a = 0; a < attrs.length; a++) { const A = attrs[a], S = A.itemSize, D = outA[a].array, B = A.array; for (let n = 0; n < S; n++) D[o * S + n] = B[i * S + n]; }
        if (rest) { base[o * 3] = rest[i * 3]; base[o * 3 + 1] = rest[i * 3 + 1]; base[o * 3 + 2] = rest[i * 3 + 2]; }
      }
      for (const p of polys) for (let i = 1; i + 1 < p.length; i++) for (const r of [p[0], p[i], p[i + 1]]) {
        let k = 3; if (car) { car[o * 3] = r[0]; car[o * 3 + 1] = r[1]; car[o * 3 + 2] = r[2] + (F.bend ? F.bend(r[0], r[2], r[1]) : 0); }
        if (rest) { base[o * 3] = r[3]; base[o * 3 + 1] = r[4]; base[o * 3 + 2] = r[5]; k = 6; }
        for (let a = 0; a < attrs.length; a++) for (let n = 0; n < attrs[a].itemSize; n++) outA[a].setComponent(o, n, r[k++]);
        o++;
      }
      names.forEach((nm, a) => g.setAttribute(nm, outA[a]));
      if (!rest) base.set(g.attributes.position.array);
      return { geo: g, base: base, car: car };
    };
    return { body: make(body, true), lid: make(lid, false) };
  }

  /* ---- 7. AN OPEN HOOD ON A CAR ------------------------------------------
     H: { F, kind, root, lid (group on the hinge), bay: {T,M,D meshes}, cuts:
     [{ mesh, was, wasBase }], ang, stage }. crashdeform.js registers the
     meshes H.recs lists so a later hit dents the lid and the bay with the
     body, and hands back its own record of a mesh it had already dented. */
  const open = { front: new WeakMap(), rear: new WeakMap() };
  function rootOf(car) { const g = car && car.group; return g ? (g.userData && g.userData.carVisual) || g : null; }
  function get(car, end) {
    const H = car && open[end || "front"].get(car);
    if (H && H.root !== rootOf(car)) { open[end || "front"].delete(car); return null; }                // re-bodied or shed: it went with the old one
    return H || null;
  }
  const hpOf = function (car) {
    if (!car || car.engineHp == null) return 100;
    return clamp(car.engineHp / Math.max(100, car._mcHp || 0) * 100, 0, 100);                         // motorcade.js: an armoured limousine starts at 420
  };
  const stageOf = (car) => stagesOf(hpOf(car), !!(car && (car._husk || car._onFire)));

  function meshOf(geo, mat, name) {
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.castShadow = false; m.receiveShadow = true;
    m.userData.engineBay = true; m.userData.noSeal = true;
    return m;
  }
  function ownCopy(geo) { const g = geo.clone(); g._shared = false; return g; }

  /* opts.recs: crashdeform's per-mesh records ({ mesh, orig, base }) or null;
     opts.own(mesh): its per-car copy maker (unpacks what the streamer packed) */
  function openHood(car, end, opts) {
    end = end || "front";
    const had = get(car, end); if (had) return had;
    const undo = [];                                        // half a cut is worse than a shut hood: put it back
    try { return makeOpen(car, end, opts || {}, undo); }
    catch (err) { for (const c of undo) { c.mesh.geometry = c.was; if (c.rec) c.rec.base = c.wasBase; } throw err; }
  }
  // (three's own asks every corner through a vector and six comparisons: four fifths of what a cut cost)
  function bounds(g) {
    const P = g.attributes.position, A = P.array; if (P.isInterleavedBufferAttribute || P.normalized || !A || P.itemSize !== 3) { g.computeBoundingBox(); return; }
    let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, f = -Infinity; for (let i = 0, n = P.count * 3; i < n; i += 3) { const x = A[i], y = A[i + 1], z = A[i + 2]; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > f) f = z; }
    g.boundingBox = new THREE.Box3(new THREE.Vector3(a, b, c), new THREE.Vector3(d, e, f));
  }
  function makeOpen(car, end, opts, undo) {
    let H = null;
    if (car && car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(car);
    const F = frameFor(car, end), root = rootOf(car);
    if (!F || !root) return null;
    const kind = under(car, end);
    if (!kind) return null;
    if (CBZ.carLodRestore) { try { CBZ.carLodRestore(car); } catch (e) {} }
    root.updateWorldMatrix(true, true);
    _inv.copy(root.matrixWorld).invert();
    H = { car: car, end: end, F: F, kind: kind, root: root, cuts: undo, recs: [], ang: 0, stage: -1, gone: false, hold: null, tris: 0 };
    const lid = new THREE.Group(); lid.name = "hood_" + end; lid.userData.engineBay = true; lid.position.set(0, F.hinge.y, F.hinge.z);
    let paint = null; const list = [];
    (function walk(o) {
      if (o !== root && skipCut(o)) return;
      if (o.isMesh && o.visible !== false && o.geometry && o.material && !Array.isArray(o.material) && o.geometry.attributes && o.geometry.attributes.position) list.push(o);
      for (let i = 0; i < o.children.length; i++) walk(o.children[i]);
    })(root);
    const recOf = (m) => { if (opts.recs) for (let i = 0; i < opts.recs.length; i++) if (opts.recs[i].mesh === m) return opts.recs[i]; return null; };
    const riders = [];
    // what was sprayed or shot onto the hood hangs on the car beside the body: it goes up with the lid
    if (car.group !== root) for (const o of car.group.children) if (o !== root && o.userData && (o.userData.decal || o.userData.goreDecal)) { o.getWorldPosition(_v).applyMatrix4(_inv); if (inOutline(F, _v)) riders.push(o); }
    let skinArea = 0, innerSrc = null;
    for (const m of list) {
      const src = m.geometry._carLodSrc || m.geometry, rec = recOf(m), ud = m.userData;
      _rel.multiplyMatrices(_inv, m.matrixWorld);
      // (a bullet hole or a splash is laid on the panel's triangles: its place is its shape's middle, not its origin)
      if (ud.goreDecal || ud.decal) { const S = src.boundingSphere || (src.computeBoundingSphere(), src.boundingSphere); _v.copy(S.center).applyMatrix4(m.matrixWorld).applyMatrix4(_inv); if (inOutline(F, _v)) riders.push(m); continue; }
      if (!src.boundingBox) bounds(src);
      _box.copy(src.boundingBox).applyMatrix4(_rel);
      if (_box.max.z < F.zMin || _box.min.z > F.zMax || _box.max.y < F.q.rim(F.z1) - 0.1) continue;
      let geo = src, tmp = false;
      if (!rec && opts.own && packed(src)) { geo = opts.own(src); tmp = true; }
      const R = cutMesh(F, geo, rec ? rec.base : null, _rel, !!(m.material._bodyPaint || m.material._playerCarOwned));
      if (tmp) geo.dispose();
      if (!R) continue;
      // (what is left lies inside what it was: its bounds still hold, dent margin and all)
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      R.body.geo.boundingSphere = m.geometry.boundingSphere.clone(); R.body.geo.boundingBox = src.boundingBox.clone();
      // hand the mesh its body without the hood, remember what it wore
      H.cuts.push({ mesh: m, was: m.geometry, wasBase: rec ? rec.base : null, rec: rec });
      m.geometry = R.body.geo;
      if (rec) rec.base = R.body.base;
      // the lid piece, in the hinge's frame
      const g = R.lid.geo, L = meshOf(g, m.material, "hood_skin");
      _rel.premultiply(_c4.makeTranslation(0, -F.hinge.y, -F.hinge.z));
      g.applyMatrix4(_rel);
      const base = R.lid.car; for (let i = 0; i < base.length; i += 3) { base[i + 1] -= F.hinge.y; base[i + 2] -= F.hinge.z; }
      g.computeBoundingSphere();
      { const W = m.material.userData && m.material.userData.tile && CBZ.carAtelier; if (W) { W.fix(m); W.fix(L); } }      // (woven stuff keeps its weave)
      L.castShadow = !!m.castShadow; L.receiveShadow = m.receiveShadow; L.renderOrder = m.renderOrder;
      lid.add(L);
      H.recs.push({ mesh: L, base: base, skin: true, own: true });
      H.tris += base.length / 9;
      // the lid's own paint is the biggest painted piece on it (a stripe across the hood is paint too, and is not the hood)
      const size = base.length + (m.material._bodyPaint ? 2e9 : m.material._playerCarOwned ? 1e9 : 0);
      if (size > skinArea) { skinArea = size; paint = m.material; H.paintOf = m; innerSrc = { geo: g, base: base }; }
    }
    if (!H.recs.length) return null;                                                               // nothing of this body is a hood
    H.paint = paint; gather(H, lid);
    root.add(lid); H.lid = lid;
    // the inside of the lid
    const U = underOf(F);
    if (U) { const g = ownCopy(U.geo); g.translate(0, -F.hinge.y, -F.hinge.z); addRec(H, lid, g, matT(paint), "hood_under"); H.tris += U.tris; }
    else if (innerSrc) { const g = turned(innerSrc, 0.014); addRec(H, lid, g, matT(paint), "hood_under"); H.tris += g.attributes.position.count / 3; }
    lid.updateMatrixWorld(true);
    for (const r of riders) lid.attach(r);
    H.riders = riders;
    open[end].set(car, H); live.push(H);
    if (!opts.later) setStage(H, stageOf(car));               // later: tick() builds the bay on the next frame
    count.open++;
    return H;
  }
  /* A truck's hood carries its grille, its trim and its badge, each in its own
     material. The biggest keeps its own; the rest become one mesh of coloured
     vertices, so a lid is never more than four draws. */
  function gather(H, lid) {
    const ex = H.recs.filter((r) => r.mesh.material !== H.paint).sort((a, b) => b.base.length - a.base.length).slice(1); if (ex.length < 2) return;
    let n = 0; for (const r of ex) n += r.base.length;
    const p = new Float32Array(n), m = new Float32Array(n), c = new Float32Array(n), base = new Float32Array(n); let o = 0;
    for (const r of ex) {
      const g = r.mesh.geometry, N = g.attributes.normal, C = r.mesh.material.vertexColors ? g.attributes.color : null, k = r.mesh.material.color || { r: 0.5, g: 0.5, b: 0.5 };
      base.set(r.base, o); p.set(g.attributes.position.array, o);
      for (let i = 0; i < r.base.length / 3; i++) { const q = o + i * 3; m[q] = N.getX(i); m[q + 1] = N.getY(i); m[q + 2] = N.getZ(i); c[q] = k.r * (C ? C.getX(i) : 1); c[q + 1] = k.g * (C ? C.getY(i) : 1); c[q + 2] = k.b * (C ? C.getZ(i) : 1); }
      o += r.base.length; lid.remove(r.mesh); g.dispose(); H.recs.splice(H.recs.indexOf(r), 1);
    }
    const g = geoOf(p, m, c); g._shared = false;
    const L = meshOf(g, matD(), "hood_skin"); lid.add(L); H.recs.push({ mesh: L, base: base, own: true, skin: true });
  }
  const live = [];                                         // the hoods open now: all tick() ever looks at
  const _c4 = new THREE.Matrix4();
  const count = { open: 0, built: 0 };
  // the streamer squeezed it, or only the graphics card has it: read a copy (crashdeform.js unpacks)
  function packed(g) { for (const k in g.attributes) { const A = g.attributes[k]; if (A._cbzQ || A._cbzQn || !CBZ.rawArray(A)) return true; } return false; }
  function inOutline(F, p) { return p.z > F.zMin && p.z < F.zMax && Math.abs(p.x) < F.q.cutX(p.z) && p.y > (F.box ? F.q.rim(p.z) : F.q.top(p.x, p.z) - 0.06); }
  function addRec(H, parent, geo, mat, name) {
    const m = meshOf(geo, mat, name); parent.add(m);
    const r = { mesh: m, base: new Float32Array(geo.attributes.position.array), keepN: true, fresh: true, own: true };
    H.recs.push(r); return r;
  }
  // a deep truck hood seen from below: the same shell, 14 mm in and facing in
  function turned(src, t) {
    const P = src.base, n = P.length / 3, N = src.geo.attributes.normal, p = new Float32Array(P.length), m = new Float32Array(P.length), c = new Float32Array(P.length);
    for (let i = 0; i < n; i++) { const k = i % 3, j = i - k + (k === 0 ? 0 : 3 - k), a = N.getX(i), b = N.getY(i), d = N.getZ(i), o = j * 3; p[o] = P[i * 3] - a * t; p[o + 1] = P[i * 3 + 1] - b * t; p[o + 2] = P[i * 3 + 2] - d * t; m[o] = -a; m[o + 1] = -b; m[o + 2] = -d; c[o] = c[o + 1] = c[o + 2] = 0.30; }
    return geoOf(p, m, c);
  }
  // the bay for what the engine is now
  function setStage(H, st) {
    const away = !!(H.kind !== "boot" && H.car && H.car._parts && H.car._parts.motor);
    if (H.stage === st && H.away === away) return false;
    const B = bayOf(H.F, H.kind, st, away); H.away = away;
    dropBay(H);
    B.uses++; count.built++;
    H.stage = st; H.bayRef = B; H.bay = {};
    const holder = H.holder || (H.holder = new THREE.Group());
    holder.name = "engine_bay_" + H.end; holder.userData.engineBay = true;
    if (!holder.parent) H.root.add(holder);
    for (const ch in B.geos) { const r = addRec(H, holder, B.geos[ch], ch === "T" ? matT(H.paint) : ch === "M" ? matM() : matD(), "bay_" + ch); r.shared = B.geos[ch]; H.bay[ch] = r; }
    if (H.onFresh) H.onFresh(H);                            // crashdeform.js dents the new one like the old
    return true;
  }
  function dropBay(H) {
    if (!H.bay) return;
    for (const ch in H.bay) { const r = H.bay[ch], m = r.mesh; if (m.parent) m.parent.remove(m); if (m.geometry !== r.shared) m.geometry.dispose(); const i = H.recs.indexOf(r); if (i >= 0) H.recs.splice(i, 1); }
    if (H.bayRef) H.bayRef.uses--;
    H.bay = null; H.bayRef = null;
  }
  function angle(H, a) { H.ang = a; if (H.lid) H.lid.rotation.x = H.F.sign * a; }

  // the metal goes back where it was: the car is whole again (repaired, reused)
  function closeHood(car, end, dropOnly) {
    const H = open[end].get(car); if (!H) return;
    open[end].delete(car); { const i = live.indexOf(H); if (i >= 0) live.splice(i, 1); }
    for (const r of H.riders || []) if (!dropOnly && H.lid && r.parent === H.lid) {      // (a lid torn off is no lid, and a rider that lies nowhere was taken for his)
      angle(H, 0); H.lid.updateMatrixWorld(true); H.root.attach(r); }
    dropBay(H);
    if (H.holder && H.holder.parent) H.holder.parent.remove(H.holder);
    if (H.lid) { if (H.lid.parent) H.lid.parent.remove(H.lid); for (const r of H.recs) r.mesh.geometry.dispose(); }
    if (dropOnly) return;
    for (const c of H.cuts) { const g = c.mesh.geometry; if (g !== c.was) { c.mesh.geometry = c.was; if (g.dispose) g.dispose(); } if (c.rec) c.rec.base = c.wasBase; }
  }
  /* BY HAND: unbolted and handed over, where it is, in the world's own frame
     (the caller stands it somewhere). The hole stays open, as after a crash. */
  function takeLid(car) {
    let H = get(car, "front");
    if (!H) { if (!CBZ.carHoodPose(car, 0.2)) return null; H = get(car, "front"); }
    if (!H || H.gone || !H.lid) return null;
    const lid = H.lid; H.gone = true; H.hold = null; H.lid = null; H.crash = "gone";
    lid.updateWorldMatrix(true, true); lid.matrixWorld.decompose(lid.position, lid.quaternion, lid.scale); lid.parent.remove(lid);
    H.recs = H.recs.filter((q) => { let o = q.mesh; while (o && o !== lid) o = o.parent; return !o; });
    return lid;
  }
  // the engine by itself, standing on its sump at 0
  function motorOf(kind, st) {
    const d = ENG_OF[kind]; if (!d) return null;
    const K = new Kit(), g = new THREE.Group(), Z = sizeOf(kind); K.push(-Z.cx, 0, -Z.cz); ENG[d[0]].draw(K, Math.min(st || 0, 2), d[1]); K.pop();
    if (CBZ.isMobileDevice) { const M = K.ch.M, D = K.ch.D; for (const k of ["p", "n", "c"]) { for (const v of D[k]) M[k].push(v); D[k].length = 0; } }      // one draw on a phone
    for (const ch in K.ch) { const C = K.ch[ch]; if (!C.p.length) continue; if (st >= 3) for (let i = 0; i < C.c.length; i++) C.c[i] = C.c[i] * 0.14 + 0.012; const q = geoOf(C.p, C.n, C.c); q._shared = false; g.add(meshOf(q, ch === "M" ? matM() : matD(), "motor_" + ch)); }
    g.name = "motor"; g.userData.size = { w: Z.W, h: Z.H, l: Z.L }; return g;
  }
  // torn off: the lid leaves as ONE loose panel and the hole stays open
  function loseLid(H, vx, vy, vz, spin) {
    if (!H || H.gone) return null;
    H.gone = true;
    const lid = H.lid; let r = null;
    if (!lid) return null;
    lid.updateWorldMatrix(true, true);
    if (spin !== false && CBZ.debris && CBZ.debris.adopt) {
      try { r = CBZ.debris.adopt(lid, { whole: "all", kind: "metal", owner: "wreck", velocity: new THREE.Vector3(vx || 0, vy || 0, vz || 0), angular: spin || new THREE.Vector3(H.F.sign * 3, 0.6, 0.8) }); } catch (e) { r = null; }
    }
    if (lid.parent) lid.parent.remove(lid);
    H.recs = H.recs.filter((q) => { const on = q.mesh.parent !== lid; if (!on) q.mesh.geometry.dispose(); return on; });
    H.lid = null;
    return r;
  }

  /* ---- 8. THE PUBLIC WORDS ------------------------------------------------ */
  const _at = new THREE.Vector3();
  CBZ.carEngine = function (car, out) {
    out = out || { at: { x: 0, y: 0, z: 0 } }; if (!out.at) out.at = { x: 0, y: 0, z: 0 };
    const k = kindOf(car), rear = isRear(k), hp = hpOf(car), F = k ? frameFor(car, rear ? "rear" : "front") : null, root = rootOf(car);
    out.hp = hp; out.stage = stageOf(car); out.kind = k; out.ev = k === "ev"; out.rear = rear; out.runs = hp > 0 && !(car && car._husk);
    out.leak = !!k && hp < 85 && !(car && car._husk);
    if (root) {
      if (F) _at.set(0, F.top(0, (F.z0 + F.z1) / 2) - 0.12, (F.z0 + F.z1) / 2); else _at.set(0, 0.8, ((root.userData && root.userData.vehicleDims && root.userData.vehicleDims.length) || 4.4) * (rear ? -0.34 : 0.34));
      root.updateWorldMatrix(true, false); root.localToWorld(_at);
      out.at.x = _at.x; out.at.y = _at.y; out.at.z = _at.z;
    }
    return out;
  };
  CBZ.carHoodSpec = function (car, end) {
    end = end || "front";
    const F = frameFor(car, end); if (!F) return null;
    const k = under(car, end); if (!k) return null;
    return { kind: k, z0: F.z0, z1: F.z1, halfX: F.cutX(F.z1), y: F.top(0, F.z1), open: F.open };
  };
  CBZ.carHoodState = function (car, end) {
    const H = get(car, end); if (!H) return CBZ.carHoodSpec(car, end) ? "shut" : null;
    return H.gone ? "gone" : H.crash || "open";
  };
  // t 0 = shut, 1 = up. It stays where it is put. A hood a crash has bent
  // opens too, and goes back to how the crash left it at 0.
  CBZ.carHoodPose = function (car, t, end) {
    end = end || "front"; t = clamp(+t || 0, 0, 1);
    // a parked car nobody has driven opens like any other: asleep, instanced or not even built yet
    if (t > 0.001 && car && (car._proxy || car._sleep || car._deferred) && CBZ.cityWakeCar) CBZ.cityWakeCar(car);
    let H = get(car, end);
    const D = CBZ.carDents;                                // crashdeform.js: the body may be a dented copy of its own
    if (t <= 0.001) { if (!H) return !!CBZ.carHoodSpec(car, end); H.hold = null; if (!H.crash && !H.gone) { closeHood(car, end); if (D) D.closed(car, H); } return true; }
    if (!H) { if (CBZ.carHoodSpec(car, end) == null) return false; H = openHood(car, end, { own: CBZ.carPanelCopy, recs: D && D.recs(car) }); if (H && D) D.opened(car, H); }
    if (!H || H.gone) return false;
    H.hold = t; angle(H, H.F.open * t);
    return true;
  };

  /* WHAT LEAKS. Below 85 the radiator is split: steam while there is still
     water in it, and a drip under it that spreads into a thin wet film, half a
     metre to a metre across in a couple of minutes, drawn out down the slope.
     At 60 and below oil too (fuel_hazards.js's own puddle: it burns like any
     other). Smoke and fire are vehicles.js's, off the same number. Called for
     open hoods and for the few cars in crashdeform's ledger, never for a whole
     car. */
  const pools = [], POOLS = 8; let poolGeo = null, poolMat = null, poolDead = false;
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "coolant-film", order: 46,           // (its picture, before the first radiator splits)
    ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); },
    make: function () { return poolMesh() ? [CBZ.warmStandIn(poolMat, "nu")] : []; } });
  function poolMesh() {
    if (poolDead) return null;
    if (!poolMat) {
      try {
        // water with its dye on tarmac: the road is darker for it, a breath of green where it stands thick, and it runs (fuel_hazards.js wetPatch)
        if (!CBZ.wetPatch) { poolDead = true; return null; }
        const t = CBZ.wetPatch({ seed: 11, thick: [17, 25, 18, 0.60], thin: [20, 22, 21, 0.40], run: 1 });
        poolGeo = new THREE.PlaneGeometry(2, 2); poolGeo.rotateX(-Math.PI / 2); poolGeo._shared = true;
poolMat = new THREE.MeshPhongMaterial({ map: t, transparent: true, depthWrite: false, specular: 0x161817, shininess: 60, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
        poolMat.name = "coolant-film"; poolMat._shared = true;
      } catch (e) { poolDead = true; return null; }
    }
    const m = new THREE.Mesh(poolGeo, poolMat);
    m.renderOrder = 2; m.raycast = function () {}; m.name = "coolant_pool";
    m.userData.decal = true; m.userData.noHit = true; m.userData.goreDecal = true;
    return m;
  }
  const _up = new THREE.Vector3(0, 1, 0), _gn = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  function newPool(x, z, ref) {
    const y = groundY(x, z, ref), m = y == null ? null : poolMesh(); if (!m) return null;
    // the way the ground falls: it runs that way, further the steeper it is
    const E = 0.5, gx = ((groundY(x + E, z, ref) || y) - (groundY(x - E, z, ref) || y)) / (2 * E), gz = ((groundY(x, z + E, ref) || y) - (groundY(x, z - E, ref) || y)) / (2 * E);
    const ok = Math.abs(gx) < 0.45 && Math.abs(gz) < 0.45, sl = ok ? Math.hypot(gx, gz) : 0;
    // on a level street it goes to the side, as the road is made: the crown is in the middle and the kerb stands a hand higher
    let kx = 0, kz = 0; if (sl <= 0.004) for (let q = 0, best = 9; q < 8; q++) { const a = q * Math.PI / 4, cx = Math.cos(a), cz = Math.sin(a); for (let d = 1.5; d < best; d += 1) { const g = groundY(x + cx * d, z + cz * d, (ref || 0)); if (g != null && g - y > 0.05 && g - y < 0.4) { best = d; kx = cx; kz = cz; break; } } }
    const p = { mesh: m, x: x, z: z, y: y + 0.014, r: 0.03, max: 0.27 + 0.20 * hash(x, 3, z), run: kx || kz ? 1.9 : 1.25 + Math.min(2.2, sl * 14), dx: sl > 0.004 ? -gx / sl : kx, dz: sl > 0.004 ? -gz / sl : kz, sl: sl };
    _gn.set(ok ? -gx : 0, 1, ok ? -gz : 0).normalize(); _q1.setFromUnitVectors(_up, _gn);
    _q2.setFromAxisAngle(_up, p.dx || p.dz ? Math.atan2(p.dx, p.dz) : hash(z, 1, x) * 6.28);
    m.quaternion.copy(_q1).multiply(_q2);
    ((CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene).add(m);
    pools.push(p); while (pools.length > POOLS) { const o = pools.shift(); if (o.mesh.parent) o.mesh.parent.remove(o.mesh); }
    grow(p, 0);
    return p;
  }
  // slower and slower as it spreads thin; downhill it goes on longest
  function grow(p, dt) {
    p.r = Math.min(p.max, p.r + dt * 0.011 * (p.rate || 1) * (1.15 - p.r / p.max));
    const len = p.r * p.run, far = len - p.r;
    p.mesh.scale.set(p.r, 1, len); p.mesh.position.set(p.x + p.dx * far, p.y - p.sl * far, p.z + p.dz * far);
  }
  function leak(car, dt, near) {
    const L = car._engLeak || (car._engLeak = { t: 0, water: 1, pool: null, oil: 0 });
    const k = kindOf(car); if (!k || car._husk) return;
    const hp = hpOf(car), P = car._parts, W = car._fluid; if (hp >= 85 && !(P && P.cool)) { L.water = 1; L.pool = null; return; }
    const F = frameFor(car, "front"), root = rootOf(car); if (!F || !root || !near) return;
    const slow = Math.abs(car.v || 0) < 1.2;
    L.t -= dt; if (L.t > 0) { if (L.pool && slow && L.pool.r < L.pool.max * 0.995) grow(L.pool, dt); return; }
    if (L.water <= 0) { L.t = 1; return; }
    L.t = 0.34 + 0.2 * hash(car.pos.x, L.water, car.pos.z); if (W && P && P.cool) L.water = W.water / 7; else L.water -= 0.0032;   // a holed one is counted by city/carfluids.js, which cooks the engine when it is gone; else about two minutes
    _at.set((hash(L.water, 1, 2) - 0.5) * 0.5, F.top(0, F.z1) - 0.02, F.z1 - F.dir * 0.10);
    root.updateWorldMatrix(true, false); root.localToWorld(_at);
    if (CBZ.cityCrashSmoke && !(CBZ.crashBurst && CBZ.crashBurst.boils(car))) CBZ.cityCrashSmoke(_at.x, _at.y - 0.45, _at.z, { count: 1, scale: 0.5, shade: 0.82 });
    if (!slow) { L.pool = null; return; }
    // the drip: under the crack, always the same one while the car stands
    _at.set(0.05, 0, F.z1 - F.dir * 0.14); root.localToWorld(_at);
    if (!L.pool || Math.hypot(L.pool.x - _at.x, L.pool.z - _at.z) > 0.6) { L.pool = newPool(_at.x, _at.z, car.pos.y); if (L.pool && P && P.cool > 0.3) { L.pool.max = (0.62 + 0.5 * hash(_at.x, 5, _at.z)) * (0.5 + 0.5 * P.cool); L.pool.rate = 9; } }     // (a nose folded in is not a drip: seven litres in half a minute)
    if (hp <= 60 && k !== "ev" && CBZ.carFluids && CBZ.crashPhys && L.oil < 1) { L.oil = 1; const Q = CBZ.crashPhys.partsOf(car); Q.oil = Math.max(Q.oil, 0.25); CBZ.carFluids.add(car); }     // a block as torn as that loses its oil
  }
  function groundY(x, z, ref) {
    const A = CBZ.city && CBZ.city.arena; let g = NaN;
    if (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) return null;
    if (A && A.groundDecalY) g = +A.groundDecalY(x, z);
    if (!isFinite(g) && CBZ.floorAt) g = +CBZ.floorAt(x, z);
    if (CBZ.groundAt) { try { const s = +CBZ.groundAt(x, z, (ref || 0) + 0.4); if (isFinite(s) && (!isFinite(g) || s > g)) g = s; } catch (e) {} }
    return isFinite(g) ? g : 0;
  }
  // once a frame, for the open hoods only: the state follows the number
  function tick(dt, near) {
    for (let i = live.length - 1; i >= 0; i--) {
      const H = live[i], car = H.car, g = car.group;
      if (!g || !g.parent || rootOf(car) !== H.root) { open[H.end].delete(car); live.splice(i, 1); dropBay(H); continue; }
      // (what the blow did to the motor is drawn when the car has ridden it down: not in the frame that folds the metal)
      // (and the one it has stays in it until the next is made; under a lid that is up already there must be one)
      const st = stageOf(car), none = H.stage < 0;
      if (st !== H.stage && !(!none && car._crash && car._crash.T > 0) && (none && H.ang > 0.12 || bayReady(H.F, H.kind, st, !!(H.kind !== "boot" && car._parts && car._parts.motor), none))) setStage(H, st);
      const P = H.paintOf && H.paintOf.material;            // resprayed with its hood up
      if (P && P.color && P.color.getHex() !== H.hex) { H.hex = P.color.getHex(); H.paint = P; const T = matT(P); for (const r of H.recs) if (/^(bay_T|hood_under)$/.test(r.mesh.name)) r.mesh.material = T; }
      if (H.end === "front") leak(car, dt, !near || near(car));
    }
  }
  function poolsReset() { for (const p of pools) if (p.mesh.parent) p.mesh.parent.remove(p.mesh); pools.length = 0; }

  CBZ.engineBay = {
    open: openHood, close: closeHood, get: get, angle: angle, setStage: setStage, stageOf: stageOf, lose: loseLid,
    kindOf: kindOf, frameOf: frameOf, frameFor: frameFor, leak: leak, tick: tick, poolsReset: poolsReset, isRear: isRear,
    has: function (car, end) { return !!CBZ.carHoodSpec(car, end || "front"); },
    take: takeLid, motor: motorOf, build: buildBay, KINDS: Object.keys(ENG_OF),
    audit: function () { return { opened: count.open, built: count.built, bays: bays.size, lids: unders.size, frames: frames.size, pools: pools.length }; },
  };
})();
