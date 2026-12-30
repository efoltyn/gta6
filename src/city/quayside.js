/* ============================================================
   city/quayside.js — THE WATERFRONT ROUND DOWNTOWN (layout sweep,
   downtown-shore lane).

   What was there: the slab of asphalt simply stopped at the water, with a
   grey knee-high box laid along its edge; the far bank was a ruled strip of
   sand; the annex was a disc. Nothing said "quay".

   What this file draws (all static, merged: a handful of draw calls):
     · THE DOWNTOWN QUAY, along every seawall run world.js lays (the same
       runs, the same gaps for roads and the beach): the knee wall becomes a
       granite-capped parapet on a dark stone plinth, the water's edge gets
       a coping course and a stone wall face that goes down into the water
       with a weed line at the tide mark, cast-iron bollards on the ledge
       and galvanised ladders down the face. The colliders are world.js's,
       unchanged.
     · THE ANNEX QUAY: the straight wall on the far bank the annex district
       stands behind (expansion.js / continent.js ANNEX_QUAY), with a paved
       promenade, bollards and chains, benches and lamps, and a kerb round
       the rest of the district's edge.
     · THE FAR BANK: rip-rap armour stone along the natural bank of the
       channel (continent.js CBZ.cityMoatBank), one instanced mesh.

   Also publishes CBZ.shoreAcc(): a vertex-colour box/cylinder accumulator
   (expansion.js builds the annex bridge with it).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  // display hex -> linear rgb (vertex colours are read linear)
  function sl(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lin(hex) { return [sl((hex >> 16) & 255), sl((hex >> 8) & 255), sl(hex & 255)]; }
  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : (Math.abs(Math.sin(x * 12.9898 + z * 78.233 + s) * 43758.5453) % 1); }

  // ---- the accumulator ------------------------------------------------------
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(),
    _v = new THREE.Vector3(), _s = new THREE.Vector3(), _n3 = new THREE.Matrix3();
  const UBOX = new THREE.BoxGeometry(1, 1, 1);
  const cylCache = Object.create(null);
  function cylGeo(rt, rb, seg) {
    const k = rt + "," + rb + "," + seg;
    return cylCache[k] || (cylCache[k] = new THREE.CylinderGeometry(rt, rb, 1, seg, 1, false));
  }
  function Acc() { this.p = []; this.n = []; this.c = []; this.i = []; this.R = []; }      // (R: the pieces, for apart)
  Acc.prototype.col = function (hex) { return lin(hex); };
  Acc.prototype.geo = function (gm, m4, col) {
    const P = gm.attributes.position, N = gm.attributes.normal, base = this.p.length / 3;
    _n3.getNormalMatrix(m4);
    for (let k = 0; k < P.count; k++) {
      _v.set(P.getX(k), P.getY(k), P.getZ(k)).applyMatrix4(m4);
      this.p.push(_v.x, _v.y, _v.z);
      _v.set(N.getX(k), N.getY(k), N.getZ(k)).applyMatrix3(_n3).normalize();
      this.n.push(_v.x, _v.y, _v.z);
      this.c.push(col[0], col[1], col[2]);
    }
    if (gm.index) { const I = gm.index.array; for (let k = 0; k < I.length; k++) this.i.push(base + I[k]); }
    else for (let k = 0; k < P.count; k++) this.i.push(base + k);
    this.R.push(base, base + P.count, col.join());
  };
  // a box centred at (x,y,z), size (w,h,d), rotated (ry, rx, rz) in YXZ order
  Acc.prototype.box = function (x, y, z, w, h, d, col, ry, rx, rz) {
    if (!(w > 0 && h > 0 && d > 0)) return;
    _e.set(rx || 0, ry || 0, rz || 0, "YXZ"); _q.setFromEuler(_e);
    _m4.compose(_v.set(x, y, z), _q, _s.set(w, h, d));
    this.geo(UBOX, _m4.clone(), col);
  };
  // an upright cylinder standing on (x, y, z)
  Acc.prototype.cyl = function (x, y, z, rt, rb, len, seg, col) {
    _q.identity();
    _m4.compose(_v.set(x, y + len / 2, z), _q, _s.set(1, len, 1));
    this.geo(cylGeo(rt, rb, seg), _m4.clone(), col);
  };
  Acc.prototype.build = function (name) {
    if (!this.i.length) return null;
    // no face of one piece in the plane of another's (city/facade_openings.js)
    if (CBZ.facadeOpenings) { const L = []; for (let i = 0; i < this.R.length; i += 3) L.push(this.p, this.n, this.R[i], this.R[i + 1], this.R[i + 2]); CBZ.facadeOpenings.apart(L); }
    const gm = new THREE.BufferGeometry();
    gm.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    gm.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    gm.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    const nv = this.p.length / 3;
    gm.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    gm.computeBoundingSphere();
    this.p = []; this.n = []; this.c = []; this.i = []; this.R = [];
    const m = new THREE.Mesh(gm, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }));
    m.name = name;
    m.matrixAutoUpdate = false; m.updateMatrix();
    // non-empty userData: core/batch.js must keep the vertex colours
    m.userData.shore = name;
    m.receiveShadow = true;
    return m;
  };
  CBZ.shoreAcc = function () { return new Acc(); };

  // ---- the seawall runs world.js lays (recorded by its wall()) --------------
  CBZ._seawallRuns = CBZ._seawallRuns || [];

  const PAL = {
    plinth: lin(0x6c6862), plinthDk: lin(0x5e5a54),
    cope: lin(0xb9b4a9), cope2: lin(0xa9a498),
    face: lin(0x57534c), face2: lin(0x4b4842), weed: lin(0x34392b), slime: lin(0x2b2f26),
    iron: lin(0x26292c), galv: lin(0x8d939a),
    pave: lin(0xa9a297), pave2: lin(0x9a948a), kerb: lin(0x8f8b84),
    wood: lin(0x7a5f45), lamp: lin(0x2c3035), glow: lin(0xf3e7c4),
  };

  /* One quay edge along an axis-aligned line. `run` gives the line (x0,z0)-(x1,z1),
     `out` the unit normal toward the water (+-1 on the other axis), `wallAt`
     the parapet centreline offset from the water line (or null: no parapet),
     `waterOff` how far out the water line is from the run's own line. */
  function quayEdge(A, run, out, opt) {
    const horiz = Math.abs(run.z1 - run.z0) < 1e-6;
    const a0 = horiz ? Math.min(run.x0, run.x1) : Math.min(run.z0, run.z1);
    const a1 = horiz ? Math.max(run.x0, run.x1) : Math.max(run.z0, run.z1);
    const line = horiz ? run.z0 : run.x0;                    // the run's own line
    const wq = line + out * (opt.waterOff || 0);              // the water line
    const len = a1 - a0;
    if (!(len > 1)) return;
    const at = function (along, across) { return horiz ? [along, across] : [across, along]; };
    const B = function (along, y, across, l, h, t, col) {
      const p = at(along, across);
      A.box(p[0], y, p[1], horiz ? l : t, h, horiz ? t : l, col);
    };
    const ext = opt.ext || 0;
    const ext0 = opt.ext0 != null ? opt.ext0 : ext;
    const ext1 = opt.ext1 != null ? opt.ext1 : ext;
    // REACH: the ground the continent draws at the water's edge is a sand
    // slope that runs a few metres past the field's waterline before it goes
    // under. A quay does not stand behind a beach: its deck runs out over
    // that slope and the wall face drops into the water beyond it.
    const reach = opt.reach || 0;
    // the parapet: dark plinth, granite coping in 2 m stones
    if (opt.parapet) {
      const pc = line;                                        // world.js's box centreline
      B((a0 + a1) / 2, 0.22, pc, len, 0.44, 1.3, PAL.plinth);
      // a darker base course
      B((a0 + a1) / 2, 0.06, pc, len, 0.12, 1.36, PAL.plinthDk);
      const n = Math.max(1, Math.round(len / 2));
      for (let k = 0; k < n; k++) {
        const s0 = a0 + k * len / n, s1 = a0 + (k + 1) * len / n;
        B((s0 + s1) / 2, 0.5, pc, s1 - s0 - 0.03, 0.13, 1.5, (k & 1) ? PAL.cope : PAL.cope2);
      }
    }
    // the coping course on the water's edge (covers the apron's last metre)
    {
      const c0 = wq - out * 0.6, c1 = wq + out * (1.1 + reach);
      const b0 = a0 - ext0, L = len + ext0 + ext1;
      const n = Math.max(1, Math.round(L / 1.6));
      for (let k = 0; k < n; k++) {
        const s0 = b0 + k * L / n, s1 = b0 + (k + 1) * L / n;
        B((s0 + s1) / 2, 0.0, (c0 + c1) / 2, s1 - s0 - 0.02, 0.2, Math.abs(c1 - c0), (k % 3) ? PAL.cope2 : PAL.cope);
      }
      // the coping's top is the deck stood on: 0.10, a step up off the ground
      // (a platform, so a swimmer under the deck is not lifted onto it)
      if (opt.plats) {
        const p0 = at(b0, Math.min(c0, c1)), p1 = at(b0 + L, Math.max(c0, c1));
        opt.plats.push({ minX: Math.min(p0[0], p1[0]), maxX: Math.max(p0[0], p1[0]),
          minZ: Math.min(p0[1], p1[1]), maxZ: Math.max(p0[1], p1[1]), top: 0.10 });
      }
      // the wall face, down into the water, with the weed line at the tide mark
      const f0 = wq + out * (0.1 + reach), f1 = wq + out * (1.0 + reach);
      B((b0 + b0 + L) / 2, -1.7, (f0 + f1) / 2, L, 3.2, Math.abs(f1 - f0), PAL.face);
      // courses: a slightly proud band every 0.6 m reads as laid stone
      for (const y of [-0.42, -1.05, -1.65]) B((b0 + b0 + L) / 2, y, (f0 + f1) / 2 + out * 0.02, L, 0.05, Math.abs(f1 - f0), PAL.face2);
      B((b0 + b0 + L) / 2, -0.62, (f0 + f1) / 2 + out * 0.03, L, 0.42, Math.abs(f1 - f0), PAL.weed);
      B((b0 + b0 + L) / 2, -0.95, (f0 + f1) / 2 + out * 0.035, L, 0.25, Math.abs(f1 - f0), PAL.slime);
    }
    // bollards on the ledge
    if (opt.bollard) {
      const n = Math.floor(len / opt.bollard);
      const ac = wq + out * (reach - 0.35);
      for (let k = 0; k < n; k++) {
        const s = a0 + (k + 0.5) * len / n;
        const p = at(s, ac);
        A.cyl(p[0], 0.08, p[1], 0.17, 0.21, 0.5, 10, PAL.iron);
        A.cyl(p[0], 0.58, p[1], 0.25, 0.2, 0.1, 10, PAL.iron);
        A.cyl(p[0], 0.68, p[1], 0.12, 0.2, 0.06, 10, PAL.iron);
        if (opt.chain && k + 1 < n) {
          // a sagging chain to the next bollard: two links of a catenary
          const s2 = a0 + (k + 1.5) * len / n, sm = (s + s2) / 2;
          const span = s2 - s, sag = 0.3, ang = Math.atan2(sag, span / 2);
          const pa = at((s + sm) / 2, ac), pb = at((sm + s2) / 2, ac);
          const l2 = Math.hypot(span / 2, sag);
          A.box(pa[0], 0.5 - sag / 2, pa[1], horiz ? l2 : 0.04, 0.04, horiz ? 0.04 : l2, PAL.iron, 0, horiz ? 0 : ang, horiz ? -ang : 0);
          A.box(pb[0], 0.5 - sag / 2, pb[1], horiz ? l2 : 0.04, 0.04, horiz ? 0.04 : l2, PAL.iron, 0, horiz ? 0 : -ang, horiz ? ang : 0);
        }
      }
    }
    // ladders down the face, with the hoop over the coping
    if (opt.ladder) {
      const n = Math.floor(len / opt.ladder);
      const ac = wq + out * (1.06 + reach);
      for (let k = 0; k < n; k++) {
        const s = a0 + (k + 0.5) * len / n + 3;
        if (s > a1 - 1) continue;
        for (const d of [-0.22, 0.22]) {
          const p = at(s + d, ac);
          A.box(p[0], -0.95, p[1], 0.05, 2.3, 0.05, PAL.galv);
          const q = at(s + d, ac - out * 0.35);
          A.box(q[0], 0.55, q[1], horiz ? 0.05 : 0.75, 0.05, horiz ? 0.75 : 0.05, PAL.galv);
          const r = at(s + d, ac - out * 0.7);
          A.box(r[0], 0.3, r[1], 0.05, 0.55, 0.05, PAL.galv);
          A.box(p[0], 0.25, p[1], 0.05, 0.6, 0.05, PAL.galv);
        }
        for (let y = -1.84; y <= 0.0; y += 0.3) {
          const p = at(s, ac);
          A.box(p[0], y, p[1], horiz ? 0.44 : 0.04, 0.04, horiz ? 0.04 : 0.44, PAL.galv);
        }
      }
    }
  }

  /* A QUAY DECK IS STOOD ON, ALL THE WAY TO ITS FACE. The stone deck is drawn
     past the line the water field calls the water's edge (the sea's land cut
     is read off ~28 m texels, so the deck has to cover the margin where the
     drawn water and the field disagree: city/lowport_harbour.js, "THE
     GROUND"). Over that margin the field said "sea", so a player who jumped
     the parapet onto the outer metres of the deck was swimming on stone.
     The deck is now what a bridge deck is to city/waterfield.js: a LINK
     region (the name carries "Link"), dry to walk on, the water under it
     (boats and sharks pass, people stand). The wall face gets a collider
     below the deck (y < 0), so a swimmer meets the stone face instead of
     sliding in under the deck, and swim.js's climb-out finds the deck's edge
     (any region's edge is a haul-out point). Walkers never touch it: its top
     is under their feet. */
  function deckLink(city, x0, x1, z0, z1, name) {
    if (!CBZ.registerCityRegion || !(x1 > x0) || !(z1 > z0)) return;
    CBZ.registerCityRegion(city, { name: name, subtitle: "Quay deck", kind: "rect", biome: "quay",
      minX: x0, maxX: x1, minZ: z0, maxZ: z1, pad: 0, mapLabel: false });
  }
  function faceSolid(x0, x1, z0, z1) {
    if (!CBZ.colliders || !(x1 > x0) || !(z1 > z0)) return;
    CBZ.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: -30, y1: -0.06, noCam: true });
  }

  function build(city) {
    if (!city || !city.shore || city._quaysBuilt) return;
    city._quaysBuilt = true;
    const root = city.root;
    const S = city.shore;
    const A = new Acc();
    const plats = [];                          // the drawn tops of the slab, stood on
    // ---- 1) the downtown quay ------------------------------------------------
    const runs = CBZ._seawallRuns.splice(0);
    const WOFF = 2, REACH = 5;                 // the water line 2 m past the run; the face REACH past that
    for (const r of runs) {
      const horiz = Math.abs(r.z1 - r.z0) < 1e-6;
      let out;
      if (horiz) out = Math.abs(r.z0 - S.ES) < 0.5 ? -1 : 1;
      else out = Math.abs(r.x0 - S.EW) < 0.5 ? -1 : 1;
      // the four corner runs reach the corner: horizontal runs close the corner
      // square, vertical runs butt cleanly against them without overlapping
      const a0 = horiz ? Math.min(r.x0, r.x1) : Math.min(r.z0, r.z1);
      const a1 = horiz ? Math.max(r.x0, r.x1) : Math.max(r.z0, r.z1);
      const at0 = horiz ? Math.abs(a0 - S.EW) < 1 : Math.abs(a0 - S.ES) < 1;
      const at1 = horiz ? Math.abs(a1 - S.EE) < 1 : Math.abs(a1 - S.EN) < 1;
      const eLen = horiz ? (WOFF + 1.1 + REACH) : (WOFF - 0.6);
      const ext0 = at0 ? eLen : 0, ext1 = at1 ? eLen : 0;
      quayEdge(A, r, out, { parapet: true, waterOff: WOFF, reach: REACH, bollard: 16, ladder: 52, ext0: ext0, ext1: ext1, plats: plats });
      // the deck from just inside the water line to the face, and the face
      const line = horiz ? r.z0 : r.x0, wq = line + out * WOFF;
      const d0 = wq - out * 0.5, d1 = wq + out * (1.0 + REACH);          // deck band, across
      // the face's collider: from its inner side to 0.3 m past it, so a
      // swimmer held against it (0.55 m of body) stays outside the 0.6 m
      // every deck test allows round a deck, in the water
      const f0 = wq + out * (0.1 + REACH), f1 = wq + out * (1.3 + REACH);
      const lo = Math.min(d0, d1), hi = Math.max(d0, d1), flo = Math.min(f0, f1), fhi = Math.max(f0, f1);
      if (horiz) { deckLink(city, a0 - ext0, a1 + ext1, lo, hi, "Downtown Quay Link"); faceSolid(a0 - ext0, a1 + ext1, flo, fhi); }
      else { deckLink(city, lo, hi, a0 - ext0, a1 + ext1, "Downtown Quay Link"); faceSolid(flo, fhi, a0 - ext0, a1 + ext1); }
    }
    // ---- 2) the annex quay, promenade and kerb -------------------------------
    const AX = city.annex, QX = isFinite(CBZ.cityAnnexQuayX) ? CBZ.cityAnnexQuayX : (city.maxX + 73);
    if (AX && CBZ.annexOutline) {
      const cz = AX.cz, BR = 11;
      const zN = cz - 107, zS = cz + 107;
      const P = A;
      for (const seg of [[zN, cz - BR], [cz + BR, zS]]) {
        quayEdge(P, { x0: QX, z0: seg[0], x1: QX, z1: seg[1] }, -1, { waterOff: 0, bollard: 12, chain: true, ladder: 40, ext: 0, plats: plats });
        // the water runs 14 m in under the promenade (expansion.js "the
        // quay's water runs under the promenade"): the paving and the lawn
        // over it are a deck you stand on, the face is solid below it
        if (CBZ.waterDeckBand) {
          CBZ.waterDeckBand({ name: "Annex quay deck",
            inner: [{ x: QX + 16, z: seg[0] }, { x: QX + 16, z: seg[1] }],
            outer: [{ x: QX - 1.6, z: seg[0] }, { x: QX - 1.6, z: seg[1] }] });
        }
        faceSolid(QX - 1.3, QX + 1.0, Math.min(seg[0], seg[1]), Math.max(seg[0], seg[1]));
        // the promenade: 9 m of paving in a stretcher bond of 3 m flags
        const n = Math.round((seg[1] - seg[0]) / 3);
        for (let k = 0; k < n; k++) {
          const s0 = seg[0] + k * (seg[1] - seg[0]) / n, s1 = seg[0] + (k + 1) * (seg[1] - seg[0]) / n;
          for (let j = 0; j < 3; j++) {
            const x0 = QX + 1.1 + j * 2.8, cc = ((k + j) % 3) ? PAL.pave : PAL.pave2;
            P.box(x0 + 1.4, 0.03, (s0 + s1) / 2, 2.78, 0.06, s1 - s0 - 0.03, cc);
          }
        }
        // the promenade's inland kerb
        P.box(QX + 9.65, 0.07, (seg[0] + seg[1]) / 2, 0.25, 0.14, seg[1] - seg[0], PAL.kerb);
        // the paving's top (0.06) and the kerb's (0.14) are stood on
        const sz0 = Math.min(seg[0], seg[1]), sz1 = Math.max(seg[0], seg[1]);
        plats.push({ minX: QX + 1.11, maxX: QX + 9.49, minZ: sz0, maxZ: sz1, top: 0.06 });
        plats.push({ minX: QX + 9.525, maxX: QX + 9.775, minZ: sz0, maxZ: sz1, top: 0.14 });
        // benches facing the water, a lamp between each pair
        for (let z = seg[0] + 10; z < seg[1] - 6; z += 22) {
          const bx = QX + 7.4;
          P.box(bx, 0.42, z, 0.45, 0.06, 1.9, PAL.wood);
          P.box(bx + 0.24, 0.68, z, 0.06, 0.42, 1.9, PAL.wood);
          for (const dz of [-0.8, 0.8]) P.box(bx + 0.05, 0.2, z + dz, 0.5, 0.4, 0.07, PAL.iron);
          const lz = z + 11;
          if (lz < seg[1] - 3) {
            P.cyl(bx + 1.4, 0.06, lz, 0.07, 0.1, 4.6, 8, PAL.lamp);
            P.box(bx + 1.4, 4.75, lz, 0.4, 0.25, 0.4, PAL.lamp);
            P.box(bx + 1.4, 4.56, lz, 0.32, 0.14, 0.32, PAL.glow);
          }
        }
      }
      // the kerb round the rest of the district's edge (trimmed between vertex posts)
      const O = CBZ.annexOutline();
      const kerbCaps = new Set();
      for (let i = 0; i < O.length; i++) {
        const a = O[i], b = O[(i + 1) % O.length];
        if (Math.abs(a[0] - QX) < 0.5 && Math.abs(b[0] - QX) < 0.5) continue;   // the quay side
        const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
        if (L > 0.32) A.box((a[0] + b[0]) / 2, 0.06, (a[1] + b[1]) / 2, L - 0.3, 0.16, 0.3, PAL.kerb, -Math.atan2(dz, dx));
        for (const p of [a, b]) {
          const k = Math.round(p[0] * 100) + "," + Math.round(p[1] * 100);
          if (!kerbCaps.has(k)) { kerbCaps.add(k); A.cyl(p[0], -0.02, p[1], 0.15, 0.15, 0.16, 8, PAL.kerb); }
        }
        if (L > 1e-6) {
          const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, ux = dx / L, uz = dz / L, hl = L / 2 + 0.15, hw = 0.15;
          const ex = Math.abs(ux) * hl + Math.abs(uz) * hw, ez = Math.abs(uz) * hl + Math.abs(ux) * hw;
          plats.push({ minX: mx - ex, maxX: mx + ex, minZ: mz - ez, maxZ: mz + ez, top: 0.14,
            obb: { cx: mx, cz: mz, ux: ux, uz: uz, hl: hl, hw: hw } });
        }
      }
    }
    const m = A.build("downtown-quayside");
    if (m) { m.castShadow = false; root.add(m); }
    if (plats.length) {
      if (CBZ.platformAddMany) CBZ.platformAddMany(plats);
      else { CBZ.platforms = CBZ.platforms || []; for (const p of plats) CBZ.platforms.push(p); }
    }

    // ---- 3) rip-rap on the natural far bank ------------------------------------
    const bank = CBZ.cityMoatBank;
    if (typeof bank !== "function") return;
    const Q = 28, x0 = city.minX - Q, x1 = city.maxX + Q, z0 = city.minZ - Q, z1 = city.maxZ + Q;
    const pts = [];
    const ray = function (px, pz, nx, nz) {
      let prev = bank(px + nx * 4, pz + nz * 4);
      for (let t = 5; t <= 72; t += 1) {
        const v = bank(px + nx * t, pz + nz * t);
        if (prev < 0 && v >= 0) {
          const f = t - 1 + (-prev) / (v - prev);
          pts.push([px + nx * f, pz + nz * f, nx, nz]);
          return;
        }
        prev = v;
      }
    };
    const STEP = 2.2;
    for (let x = x0; x <= x1; x += STEP) { ray(x, z0, 0, -1); ray(x, z1, 0, 1); }
    for (let z = z0; z <= z1; z += STEP) { ray(x0, z, -1, 0); ray(x1, z, 1, 0); }
    for (const c of [[x0, z0, -1, -1], [x1, z0, 1, -1], [x0, z1, -1, 1], [x1, z1, 1, 1]]) {
      for (let k = 1; k < 30; k++) {
        const a = k / 30 * Math.PI / 2;
        ray(c[0], c[1], c[2] * Math.cos(a), c[3] * Math.sin(a));
      }
    }
    // the channel that runs out of the ring's south-east corner into the
    // harbour (continent.js CBZ.cityHarbourChannel): stones on both banks,
    // square to it, until it opens into the harbour's own natural shore
    const HC = CBZ.cityHarbourChannel;
    if (HC && HC.pts && HC.pts.length > 1) {
      const P2 = HC.pts;
      for (let i = 0; i + 1 < P2.length; i++) {
        const a = P2[i], b = P2[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
        if (!(L > 1)) continue;
        const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
        const last = i + 2 === P2.length;
        for (let s = 0; s < L - (last ? 12 : 0); s += STEP) {
          const px = a.x + ux * s, pz = a.z + uz * s;
          for (const sg of [-1, 1]) {
            const nx = -uz * sg, nz = ux * sg;
            let prev = bank(px, pz);
            if (prev >= 0) continue;
            for (let t = 1; t <= 40; t += 1) {
              const v = bank(px + nx * t, pz + nz * t);
              if (v >= 0) { const f = t - 1 + (-prev) / (v - prev); pts.push([px + nx * f, pz + nz * f, nx, nz]); break; }
              prev = v;
            }
          }
        }
      }
    }
    const cz = city.center.z;
    const keep = pts.filter(function (p) {
      if (AX && p[0] > city.maxX && Math.abs(p[1] - cz) < 112) return false;            // the annex quay
      if (p[1] > city.maxZ && Math.abs(p[0]) < 20) return false;                          // Halloran Causeway
      if (city.bridge && p[0] > city.bridge.minX - 4 && p[0] < city.bridge.maxX + 4 && p[1] > city.bridge.minZ - 4 && p[1] < city.bridge.maxZ + 4) return false;
      // where a road crosses the bank, no stones on it
      for (const r of city.roads || []) {
        const hw = (r.w || 10) / 2 + 3, hl = (r.len || 0) / 2;
        if (r.vertical ? (Math.abs(p[0] - r.x) < hw && Math.abs(p[1] - r.z) < hl) : (Math.abs(p[1] - r.z) < hw && Math.abs(p[0] - r.x) < hl)) return false;
      }
      return true;
    });
    /* THE BEACH IS A POCKET BETWEEN TWO GROYNES. The sand used to be a strip
       laid along the quay with nothing at either end: it read as a rectangle
       stuck on the slab. A city beach on a channel is held between two
       rubble-mound groynes running out into the water (that is what keeps
       the sand there), so two of them now close it, one at each end, 26 m
       long, highest at the root and running down under the water at the
       head. Solid section by section (below). */
    const groyne = [];
    if (S.beach && isFinite(S.beach.x0)) {
      const zq = city.minZ - Q;
      for (const gx of [S.beach.x0 - 9, S.beach.x1 + 9]) {
        for (let t = -2; t <= 26; t += 1.3) {
          const top = 0.9 - Math.max(0, t - 4) * 0.045;        // crest falls to the head
          /* SOLID AS DRAWN, SECTION BY SECTION. The collider was one strip
             2.4 m (head 3.4 m) either side of the crest, but the flank stones
             are laid up to 3.4 m (head 3.4 m) out and are 1.8 m wide, so a
             swimmer passed through their outer halves along both groynes
             (census 2026-12-09). Each 1.3 m of mound is now a box over its own
             three stones, from the bed to the top of the highest, and that top
             is a walk surface: you climb out of the water onto the groyne. */
          let x0 = Infinity, x1 = -Infinity, y1 = -Infinity, za = Infinity, zb = -Infinity;
          for (let j = -1; j <= 1; j++) {
            const r1 = h01(gx * 1.3 + j, t * 7.1, 81), r2 = h01(gx + t, j * 3, 82);
            const wide = 1.9 + (t > 22 ? 1.2 : 0);
            const g = [gx + j * wide * (0.8 + r1 * 0.3), zq - t + (r2 - 0.5) * 0.8, top - Math.abs(j) * 0.7 + r1 * 0.2, 0.9 + r2 * 0.7, r1, r2];
            groyne.push(g);
            const hx = g[3] * 1.1 * 0.85;                       // an icosahedron fills ~85% of its box
            x0 = Math.min(x0, g[0] - hx); x1 = Math.max(x1, g[0] + hx);
            za = Math.min(za, g[1] - g[3] * 0.85); zb = Math.max(zb, g[1] + g[3] * 0.85);
            y1 = Math.max(y1, g[2] - 0.45 + g[3] * 0.75 * 0.85);
          }
          if (CBZ.colliders) CBZ.colliders.push({ minX: x0, maxX: x1, minZ: Math.min(za, zq - t - 0.7), maxZ: Math.max(zb, zq - t + 0.7), y0: -2.2, y1: y1, noCam: true });
          if (CBZ.platforms) CBZ.platforms.push({ minX: x0 + 0.3, maxX: x1 - 0.3, minZ: zq - t - 0.65, maxZ: zq - t + 0.65, top: y1 });
        }
      }
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    if (!keep.length && !groyne.length) return;
    /* THE STONES ON THE WATER SIDE ARE SOLID. Every bank point lays three
       stones from 2.2 m out in the water to the land, the outer ones half
       under the surface, and none of them had a collider: a swimmer crossing
       the moat swam through ~840 m2 of rock (tools census, 2026-12-09). One
       box per point under the water-side stones (across -4.0 .. +0.2 m, a
       little overlap with its neighbours), from the bed to just above the
       waterline: a swimmer or a hull meets the rock, a body walking the bank
       above the water is untouched. */
    if (CBZ.colliders && CBZ.orientedCollider) {
      const SEA = CBZ.SEA_Y != null ? +CBZ.SEA_Y : -0.48;
      for (const p of keep) {
        const c = CBZ.orientedCollider(p[0] - p[2] * 1.9, p[1] - p[3] * 1.9, STEP / 2 + 0.5, 2.1, Math.atan2(p[2], p[3]), -2.6, SEA + 0.35);
        c.noCam = true; c.noBreach = true;
        CBZ.colliders.push(c);
      }
    }
    const PER = 3, n = keep.length * PER + groyne.length;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const rock = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(geo, CBZ.shoreTide ? CBZ.shoreTide(rock, { stone: 1 }) : rock, n);
    const o = new THREE.Object3D(), col = new THREE.Color();
    let k = 0;
    for (const p of keep) {
      for (let j = 0; j < PER; j++) {
        const r1 = h01(p[0] * 3.1 + j, p[1] * 1.7, 71), r2 = h01(p[0] + j * 7, p[1], 72), r3 = h01(p[0], p[1] + j * 5, 73);
        const across = -2.2 + j * 1.9 + (r1 - 0.5) * 1.2;             // water side to land side
        const along = (r2 - 0.5) * 2.0;
        const tx = -p[3], tz = p[2];
        const s = 0.75 + r3 * 0.8;
        o.position.set(p[0] + p[2] * across + tx * along, -0.5 + j * 0.28 + r1 * 0.2, p[1] + p[3] * across + tz * along);
        o.rotation.set(r1 * 6.28, r2 * 6.28, r3 * 6.28);
        o.scale.set(s * (0.9 + r2 * 0.5), s * (0.6 + r1 * 0.3), s * (0.9 + r3 * 0.4));
        o.updateMatrix();
        im.setMatrixAt(k, o.matrix);
        if (!j && CBZ.shoreStone) CBZ.shoreStone(o.position.x, o.position.z);
        const g = 0.17 + r2 * 0.12;
        col.setRGB(g * 1.02, g * 0.98, g * 0.9);
        im.setColorAt(k, col);
        k++;
      }
    }
    for (const g of groyne) {
      o.position.set(g[0], g[2] - 0.45, g[1]);
      o.rotation.set(g[4] * 6.28, g[5] * 6.28, (g[4] + g[5]) * 3.1);
      o.scale.set(g[3] * 1.1, g[3] * 0.75, g[3]);
      o.updateMatrix();
      im.setMatrixAt(k, o.matrix);
      if (CBZ.shoreStone) CBZ.shoreStone(g[0], g[1]);
      const gg = 0.17 + g[5] * 0.12;
      col.setRGB(gg * 1.02, gg * 0.97, gg * 0.88);
      im.setColorAt(k, col);
      k++;
    }
    im.count = k;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.name = "moat-riprap";
    im.receiveShadow = true;
    im.userData.shore = "riprap";
    root.add(im);
    // (from across the water a stone is a stone of eight sides: core/drawpack.js plainForms)
    if (CBZ.plainForms) CBZ.plainForms.add(im, { err: 0.14, reach: 0.9, r: 1.6, parts: [{ geo: new THREE.OctahedronGeometry(1.06, 0), mat: im.material, key: "stone" }] });
    // EVERY STONE IS A STONE: solid as drawn, and its top is ground. The
    // land-side stones stood up to 0.85 m out of the bank and you walked
    // through them; now you step onto the low ones, walk round (or climb)
    // the big ones, and haul out of the moat onto them.
    if (CBZ.meshCollider && CBZ.meshCollider.walkTops) {
      const recs = CBZ.meshCollider.fromMesh(im, { ref: null, noCam: true, tag: "moat-riprap" });
      CBZ.meshCollider.add(recs);
      CBZ.meshCollider.walkTops(recs);
    }
  }
  CBZ.cityBuildQuays = build;
  // after the continent (97: the bank exists) and after world.js's deferred
  // seawall runs (98.6: the runs exist)
  // (this file loads before worldmap.js defines addLandmass, so it files its
  // builder on the list worldmap.js keeps: `CBZ._landmassBuilders || []`)
  const fn = function (city) { try { build(city); } catch (e) { console.error("[quayside]", e); } };
  if (CBZ.addLandmass) CBZ.addLandmass(fn, 98.8);
  else (CBZ._landmassBuilders = CBZ._landmassBuilders || []).push({ fn: fn, order: 98.8, bootKey: "lm:quayside.js" });
})();
