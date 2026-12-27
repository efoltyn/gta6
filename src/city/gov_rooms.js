/* ============================================================
   city/gov_rooms.js — THE SEATS OF POWER, INSIDE.

   The civic programs (city/interior_programs.js: the Capitol, its two
   chambers, City Hall, the Governor's house) planned their floors but
   furnished them out of boxes: a chandelier was a gold plate with a white
   box under it, a painting a flat coloured rectangle, the public sat on
   park benches indoors, the Senate's seal was a pink square, a member's
   desk a brown block with a lid, a bust three cubes, a metal detector two
   posts and a lintel. And two plans could not exist: half of each chamber
   was bare carpet with the desks crammed against the rostrum, and the
   Governor's house was four 250 m2 rooms with no kitchen and no bathroom.

   This file is what those programs draw now:
     PIECES   chandelier, hall bench, painting, bust, torchere, rope
              barrier, the screening line (walk-through detectors and an
              X-ray belt), the seal, a member's desk and chair, a lectern,
              the rostrum, kitchen and bathroom fittings.
     PLANS    the chamber floor (a members' lobby and two cloakrooms inside
              the doors, the hemicycle filling the floor to the bar), and
              the two floors of the Governor's Residence.

   HOW IT DRAWS. Every piece is built from primitives (boxes, turned
   lathes, rods) into ONE vertex-coloured mesh per floor: a floor of forty
   desks and eight chandeliers is one draw call. Lit parts go through the
   civic kit's own lamp buckets (one mesh per colour, on the day ramp).
   Seats are registered with propuse (CBZ.propRegisterSeat), solids with the
   kit's collider helper, so what is drawn is what you bump into.

   The kit `K` every entry takes is interior_programs.js's own (civKit):
   the frame, the walls, the rooms and the lamp bucket live there once.
   No Math.random anywhere: a layout is a function of the shell.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return;

  /* ---------------------------------------------------------------- buckets
     One open bucket per building: pieces append triangles with a colour,
     flush() (called by the civic kit at the end of a program) makes the mesh. */
  const OPEN = new WeakMap();
  let _mat = null;
  function mat() { return _mat || (_mat = new T.MeshLambertMaterial({ vertexColors: true })); }
  function bucket(b) {
    let k = OPEN.get(b);
    if (!k) { k = { p: new Float32Array(9216), n: new Float32Array(9216), c: new Float32Array(9216), at: 0, inst: Object.create(null) }; OPEN.set(b, k); }
    return k;
  }
  function toGeo(k) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(k.p.slice(0, k.at), 3));
    g.setAttribute("normal", new T.BufferAttribute(k.n.slice(0, k.at), 3));
    g.setAttribute("color", new T.BufferAttribute(k.c.slice(0, k.at), 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  function flush(K, h) {
    const b = h && h.b, k = b && OPEN.get(b);
    if (!k || !b.group) return;
    OPEN.delete(b);
    if (k.at) {
      const m = new T.Mesh(toGeo(k), mat());
      m.name = "gov-rooms";
      m.castShadow = false; m.receiveShadow = true;
      m.matrixAutoUpdate = false; m.updateMatrix();
      b.group.add(m);
    }
    // repeats (a row of benches, a hemicycle of desks, a floor of chandeliers): one instanced draw per kind
    const o = new T.Object3D();
    for (const key in k.inst) {
      const I = k.inst[key], n = I.m.length / 4;
      const im = new T.InstancedMesh(I.geo, mat(), n);
      for (let i = 0; i < n; i++) {
        o.position.set(I.m[i * 4], I.m[i * 4 + 1], I.m[i * 4 + 2]); o.rotation.set(0, I.m[i * 4 + 3], 0); o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.name = "gov-rooms-" + key.split("|")[0];
      im.castShadow = false; im.receiveShadow = true;
      im.matrixAutoUpdate = false; im.updateMatrix();
      if (im.computeBoundingSphere) im.computeBoundingSphere();
      b.group.add(im);
    }
  }
  /* A PREFAB: a piece authored once (a pen at the origin) and kept as one
     geometry for the session; place() files an instance of it on a building. */
  const PREFAB = Object.create(null);
  function prefab(key, build) {
    if (PREFAB[key]) return PREFAB[key];
    const tmp = {};
    build(pen(tmp, 0, 0, 0, 0));
    const g = toGeo(OPEN.get(tmp));
    OPEN.delete(tmp);
    return (PREFAB[key] = g);
  }
  function place(b, key, geo, x, y, z, yaw) {
    const k = bucket(b);
    (k.inst[key] || (k.inst[key] = { geo: geo, m: [] })).m.push(x, y, z, yaw || 0);
  }
  // an instance at a frame point; returns a pen there (for its lamps, seats and solids only)
  function placeAt(F, key, geo, d, l, yaw, y0) {
    const p = F.p(d, l);
    place(F.h.b, key, geo, p.x, F.y + (y0 || 0), p.z, yaw);
    return pen(F.h.b, p.x, F.y + (y0 || 0), p.z, yaw);
  }

  /* ---------------------------------------------------------------- primitives */
  const GEO = Object.create(null);
  function gBox() { return GEO.box || (GEO.box = new T.BoxGeometry(1, 1, 1).toNonIndexed()); }
  // a unit-height cylinder, radius 1 at the bottom, `ratio` at the top
  function gCyl(seg, ratio) {
    const k = "c" + seg + "|" + ratio;
    return GEO[k] || (GEO[k] = new T.CylinderGeometry(ratio, 1, 1, seg, 1, false).toNonIndexed());
  }
  function gBall(seg) { const k = "s" + seg; return GEO[k] || (GEO[k] = new T.SphereGeometry(1, seg, Math.max(4, seg - 2)).toNonIndexed()); }
  // a turned profile [[r, y], ...] (metres), cached by name
  function gLathe(key, pts, seg) {
    const k = "l" + key + "|" + seg;
    if (GEO[k]) return GEO[k];
    const g = new T.LatheGeometry(pts.map(function (p) { return new T.Vector2(Math.max(0.0005, p[0]), p[1]); }), seg || 12);
    g.computeVertexNormals();
    return (GEO[k] = g.index ? g.toNonIndexed() : g);
  }
  // a flat outline [[x, y], ...] extruded `depth` along +z, cached by name
  function gExtrude(key, pts, depth) {
    const k = "e" + key + "|" + depth;
    if (GEO[k]) return GEO[k];
    const s = new T.Shape();
    pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); });
    const g = new T.ExtrudeGeometry(s, { depth: depth, bevelEnabled: false });
    return (GEO[k] = g.index ? g.toNonIndexed() : g);              // an extrusion comes non-indexed
  }
  const _m = new T.Matrix4(), _l = new T.Matrix4(), _nm = new T.Matrix3(), _v = new T.Vector3();
  const _q = new T.Quaternion(), _s = new T.Vector3(), _p = new T.Vector3(), _up = new T.Vector3(0, 1, 0), _d = new T.Vector3();
  /* (straight into arrays that double when they are full, by the same sums in the same order. It pushed nine numbers a corner onto three lists:
     120 ms of the rotunda's 142 in one frame) */
  function room(k, more) {
    let n = k.p.length; if (k.at + more <= n) return;
    while (n < k.at + more) n *= 2;
    for (const f of ["p", "n", "c"]) { const a = new Float32Array(n); a.set(k[f].subarray(0, k.at)); k[f] = a; }
  }
  function emit(k, geo, hex, m4) {
    const N0 = geo.attributes.position.count, A = geo.attributes.position.array, B = geo.attributes.normal.array, e = m4.elements;
    _nm.getNormalMatrix(m4);
    const q = _nm.elements, r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
    room(k, N0 * 3);
    const P = k.p, N = k.n, C = k.c; let o = k.at;
    for (let i = 0, j = 0; i < N0; i++, j += 3, o += 3) {
      let x = A[j], y = A[j + 1], z = A[j + 2];
      const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      P[o] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; P[o + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; P[o + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      x = B[j]; y = B[j + 1]; z = B[j + 2];
      const nx = q[0] * x + q[3] * y + q[6] * z, ny = q[1] * x + q[4] * y + q[7] * z, nz = q[2] * x + q[5] * y + q[8] * z;
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      N[o] = nx * l; N[o + 1] = ny * l; N[o + 2] = nz * l;
      C[o] = r; C[o + 1] = g; C[o + 2] = b;
    }
    k.at = o;
  }

  /* A PEN: a piece is authored in its own frame (a = across, y = up from the
     floor it stands on, f = forward, the way a sitter looks) and the pen turns
     it by `yaw` and sets it down at (x, y, z), building-local. Forward is
     (sin yaw, cos yaw), furniture.js's convention. */
  function pen(b, x, y, z, yaw) {
    const k = bucket(b);
    const base = new T.Matrix4().makeRotationY(yaw || 0);
    base.setPosition(x, y, z);
    const s = Math.sin(yaw || 0), c = Math.cos(yaw || 0);
    const put = function (geo, hex, px, py, pz, sx, sy, sz, ry, rx, rz) {
      _q.setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0, "YXZ"));
      _l.compose(_p.set(px, py, pz), _q, _s.set(sx, sy, sz));
      _m.multiplyMatrices(base, _l);
      emit(k, geo, hex, _m);
    };
    const P = {
      wx: function (a, f) { return x + a * c + f * s; },
      wz: function (a, f) { return z - a * s + f * c; },
      y: y, yaw: yaw || 0,
      // a box standing on y0: `w` across, `h` up, `d` forward
      box: function (hex, a, y0, f, w, hh, d, ry, rx) { put(gBox(), hex, a, y0 + hh / 2, f, w, hh, d, ry, rx); },
      // an upright cylinder standing on y0 (rb at the bottom, rt at the top)
      cyl: function (hex, a, y0, f, rt, rb, hh, seg) { put(gCyl(seg || 10, rb > 0 ? Math.round(rt / rb * 100) / 100 : 1), hex, a, y0 + hh / 2, f, rb || rt, hh, rb || rt); },
      // a round bar from one point to another
      rod: function (hex, a0, y0, f0, a1, y1, f1, rad, seg) {
        _d.set(a1 - a0, y1 - y0, f1 - f0);
        const len = _d.length();
        if (len < 1e-4) return;
        _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
        _l.compose(_p.set((a0 + a1) / 2, (y0 + y1) / 2, (f0 + f1) / 2), _q, _s.set(rad, len, rad));
        _m.multiplyMatrices(base, _l);
        emit(k, gCyl(seg || 6, 1), hex, _m);
      },
      // a square bar from one point to another (w across, t thick)
      bar: function (hex, a0, y0, f0, a1, y1, f1, w, t) {
        _d.set(a1 - a0, y1 - y0, f1 - f0);
        const len = _d.length();
        if (len < 1e-4) return;
        _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
        _l.compose(_p.set((a0 + a1) / 2, (y0 + y1) / 2, (f0 + f1) / 2), _q, _s.set(w, len, t == null ? w : t));
        _m.multiplyMatrices(base, _l);
        emit(k, gBox(), hex, _m);
      },
      ball: function (hex, a, yc, f, rx, ry, rz, seg) { put(gBall(seg || 8), hex, a, yc, f, rx, ry == null ? rx : ry, rz == null ? rx : rz); },
      lathe: function (hex, key, pts, a, y0, f, seg, sx, sy) { put(gLathe(key, pts, seg), hex, a, y0, f, sx || 1, sy || 1, sx || 1); },
      // any cached geometry, scaled and turned in the piece's frame
      geo: function (hex, geo, a, y0, f, sx, sy, sz, ry, rx, rz) { put(geo, hex, a, y0, f, sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz, ry, rx, rz); },
    };
    return P;
  }
  // the pen of a frame point: (d, l) of a civic frame F, floor-relative y0
  function penAt(F, d, l, yaw, y0) {
    const p = F.p(d, l);
    return pen(F.h.b, p.x, F.y + (y0 || 0), p.z, yaw);
  }
  // a lit box through the kit's lamp bucket (building-local centre)
  function glow(K, P, hex, ei, a, yc, f, w, hh, d) {
    // (the lamp bucket's boxes are axis-aligned: a piece turned a quarter swaps its two plan sizes)
    const sw = (Math.round(P.yaw / (Math.PI / 2)) & 1) === 1;
    K.cvGlow(hex, ei, sw ? d : w, hh, sw ? w : d, P.wx(a, f), P.y + yc, P.wz(a, f));
  }
  function seat(F, P, a, f, face, cushion, kind) {
    const wx = F.h.ox + P.wx(a, f), wz = F.h.oz + P.wz(a, f);
    let rec = null;
    if (CBZ.propRegisterSeat) { try { rec = CBZ.propRegisterSeat(wx, P.y, wz, face, kind || "chair", null, { cushion: cushion, floorBelow: 0 }); } catch (e) {} }
    return { x: wx, y: P.y, z: wz, face: face, yaw: face, kind: kind || "chair", cushion: cushion, rec: rec };
  }
  // an oriented solid: half sizes along the piece's a / f axes
  function solid(F, P, a, f, ha, hf, y0, y1) {
    const h = F.h, wx = h.ox + P.wx(a, f), wz = h.oz + P.wz(a, f);
    const q = Math.round(P.yaw / (Math.PI / 2)), sq = Math.abs(P.yaw - q * Math.PI / 2) < 0.02;
    let c;
    if (sq || !CBZ.orientedCollider) {
      const sw = (q & 1) === 1, hx = sw ? hf : ha, hz = sw ? ha : hf;
      c = { minX: wx - hx, maxX: wx + hx, minZ: wz - hz, maxZ: wz + hz, y0: P.y + y0, y1: P.y + y1, ref: null };
    } else {
      c = CBZ.orientedCollider(wx, wz, ha, hf, P.yaw, P.y + y0, P.y + y1);
      c.ref = null;
    }
    c.noBreach = true; c.noStep = true;
    (CBZ.colliders = CBZ.colliders || []).push(c);
    if (h.b.colliders) h.b.colliders.push(c);
    return c;      // (what is only added to the list the grid takes up by itself. It was told to begin anew: 15 ms a bench, sixty times in a council chamber)
  }

  /* ---------------------------------------------------------------- colours */
  const C = {
    brass: 0xb8914a, brassD: 0x8e6d33, gilt: 0xc9a45a, giltD: 0xa07d3c,
    walnut: 0x4a3322, walnutL: 0x6a4a30, mahog: 0x5a2f22, mahogL: 0x7a4632, oak: 0x8a6440,
    leather: 0x5a2a22, leatherG: 0x2f4a3a, leatherK: 0x23262b,
    marble: 0xe4dfd2, marbleD: 0xb9b2a2, marbleV: 0x6c7a70, bronze: 0x6b5a3a, bronzeL: 0x86724a,
    steel: 0x9aa2aa, steelD: 0x5d646c, dark: 0x22262b, rubber: 0x15181c, cream: 0xf2ede1,
    white: 0xf4f2ec, chrome: 0xc8ced4, tile: 0xdfe3e0, tileD: 0xb8c0bd, water: 0x9fc6d6,
    flame: 0xfff0c8, lamp: 0xffe2b0, screen: 0x7fb6d8, green: 0x2bd65a, red: 0x7a2c2e,
  };
  function shade(hex, f) {
    const r = Math.min(255, Math.round(((hex >> 16) & 255) * f)), g = Math.min(255, Math.round(((hex >> 8) & 255) * f)), b = Math.min(255, Math.round((hex & 255) * f));
    return (r << 16) | (g << 8) | b;
  }

  /* ================================================================
     PIECES
     ================================================================ */

  /* THE CHANDELIER: a ceiling rose, a chain, a turned brass body, a ring of
     arms each carrying a drip pan, a candle and its flame, a second smaller
     ring above on the big ones, a finial below. `size` is the kit's (1.0 a
     room, 1.6 a chamber); `top` the ceiling it hangs from, floor-relative. */
  const CH_BODY = [[0.0, 0.0], [0.03, 0.0], [0.05, 0.05], [0.035, 0.1], [0.11, 0.18], [0.13, 0.26], [0.06, 0.34], [0.045, 0.44], [0.085, 0.5], [0.03, 0.56], [0.03, 0.66], [0.0, 0.66]];
  function chandelier(K, F, d, l, size, top) {
    const s = Math.max(0.8, Math.min(2.0, Math.round((size || 1.2) * 5) / 5)), R = 0.34 * s + 0.12;
    let drop = Math.min(1.5, Math.max(0.55, top - 3.0));
    // nobody walks into it: the body's underside stays 2.15 m over the floor
    if (top - drop - 0.66 * s < 2.15) drop = Math.max(0.12, top - 0.66 * s - 2.15);
    drop = Math.round(drop * 10) / 10;
    const yb = -drop - 0.66 * s;                            // underside of the body, from the ceiling
    const rings = [[s > 1.25 ? 10 : 8, R, yb + 0.22 * s, 0, 0.1]];
    if (s > 1.05) rings.push([5, R * 0.55, yb + 0.47 * s, Math.PI / 5, 0.08]);
    const geo = prefab("chandelier|" + s + "|" + drop, function (P) {
      P.lathe(C.cream, "rose", [[0, 0], [0.26, 0], [0.24, -0.03], [0.14, -0.05], [0.06, -0.09], [0, -0.09]], 0, 0, 0, 12, s, 1);
      P.cyl(C.brassD, 0, yb + 0.66 * s, 0, 0.012, 0.012, drop - 0.09, 5);                    // the stem
      for (let y = -0.2; y > yb + 0.66 * s + 0.08; y -= 0.22) P.ball(C.brass, 0, y, 0, 0.026, 0.02, 0.026, 6);   // its knops
      P.lathe(C.brass, "chbody", CH_BODY, 0, yb, 0, 10, s, s);
      P.ball(C.brass, 0, yb - 0.04 * s, 0, 0.035 * s, 0.05 * s, 0.035 * s, 6);
      for (const g of rings) for (let i = 0; i < g[0]; i++) {
        const a = g[3] + i * 2 * Math.PI / g[0], cx = Math.cos(a), cz = Math.sin(a), rad = g[1], ya = g[2];
        // the arm: out and down from the hub, then up to the pan (an S in two bars)
        P.rod(C.brass, cx * 0.07 * s, ya, cz * 0.07 * s, cx * rad * 0.62, ya - 0.07 * s, cz * rad * 0.62, 0.011, 4);
        P.rod(C.brass, cx * rad * 0.62, ya - 0.07 * s, cz * rad * 0.62, cx * rad, ya + 0.05 * s, cz * rad, 0.011, 4);
        P.cyl(C.brass, cx * rad, ya + 0.05 * s, cz * rad, 0.045, 0.02, 0.022, 6);          // drip pan
        P.cyl(C.cream, cx * rad, ya + 0.072 * s, cz * rad, 0.013, 0.013, g[4], 5);         // candle
      }
    });
    const P = placeAt(F, "chandelier|" + s + "|" + drop, geo, d, l, 0, top);
    for (const g of rings) for (let i = 0; i < g[0]; i++) {
      const a = g[3] + i * 2 * Math.PI / g[0];
      glow(K, P, C.flame, 1.0, Math.cos(a) * g[1], g[2] + 0.072 * s + g[4] + 0.022, Math.sin(a) * g[1], 0.026, 0.044, 0.026);
    }
    const p = F.p(d, l);
    if (top <= F.ceil + 0.01) K.fitLight(p.x, p.z, 4.5 + 1.5 * s, 0.6);
  }

  /* A HALL BENCH: what a marble hall and a public gallery seat people on. A
     frame on turned legs with stretchers, a buttoned leather seat, a raked
     upholstered back between two posts, scrolled arms. Cushion 0.45. */
  function bench(K, F, d, l, yaw, o) {
    o = o || {};
    const L = Math.round(Math.max(1.0, o.len || 1.8) * 10) / 10, back = o.back !== false;
    const tone = o.tone || {}, cloth = tone.cloth != null ? tone.cloth : C.leather, wood = tone.wood != null ? tone.wood : C.walnut;
    const hl = L / 2, key = "bench|" + L + "|" + cloth + "|" + wood + "|" + (back ? 1 : 0);
    const geo = prefab(key, function (P) {
      const n = Math.max(2, Math.round(L / 1.1) + 1);
      for (let i = 0; i < n; i++) {
        const a = -hl + 0.07 + i * (L - 0.14) / (n - 1);
        for (const f of [-0.2, 0.2]) { P.bar(wood, a, 0, f, a, 0.34, f, 0.05, 0.05); P.box(wood, a, 0, f, 0.07, 0.03, 0.07); }
        P.box(wood, a, 0.1, 0, 0.03, 0.03, 0.4);                                     // end stretcher
      }
      P.box(wood, 0, 0.12, 0, L - 0.14, 0.03, 0.03);                                 // long stretcher
      P.box(wood, 0, 0.34, 0, L, 0.05, 0.5);                                         // seat rail
      P.box(cloth, 0, 0.39, 0.01, L - 0.06, 0.06, 0.46);                             // the pad -> 0.45
      const nb = Math.max(2, Math.round(L / 0.45));
      for (let i = 0; i < nb; i++) P.box(shade(cloth, 0.72), -hl + 0.2 + i * (L - 0.4) / (nb - 1), 0.449, 0.02, 0.02, 0.003, 0.02);   // buttons
      if (back) {
        for (const a of [-hl + 0.03, hl - 0.03]) P.bar(wood, a, 0.36, -0.22, a, 0.98, -0.3, 0.05, 0.05);
        P.bar(cloth, 0, 0.5, -0.215, 0, 0.9, -0.27, L - 0.12, 0.06);                 // raked back pad
        P.box(wood, 0, 0.93, -0.3, L, 0.06, 0.07);                                   // top rail
        for (const a of [-hl + 0.03, hl - 0.03]) {                                   // arms
          P.box(wood, a, 0.62, -0.02, 0.05, 0.04, 0.46);
          P.bar(wood, a, 0.39, 0.19, a, 0.62, 0.19, 0.04, 0.04);
        }
      }
    });
    const P = placeAt(F, key, geo, d, l, yaw, 0);
    solid(F, P, 0, back ? -0.03 : 0, hl, back ? 0.29 : 0.25, 0, 0.42);
    const seats = [], ns = Math.max(1, Math.floor(L / 0.75));
    for (let i = 0; i < ns; i++) seats.push(seat(F, P, -hl + L * (i + 0.5) / ns, 0, yaw, 0.45, "bench"));
    return { w: L, d: 0.56, h: 0.98, top: F.y + 0.45, seats: seats, beds: [], parts: [] };
  }

  /* A PAINTING: a moulded gilt frame (an outer and an inner step, mitred at
     the corners by overlap), the canvas set back in it, and something ON the
     canvas: a portrait (a figure against a dark ground) or a landscape (sky,
     hills, a foreground). `face` is the way it looks off its wall, as the
     kit's F.art; `tint` picks the ground. A brass picture light over it. */
  function painting(K, F, d, l, face, w, hgt, ly, tint, lat) {
    // the picture's own frame: a across the wall, f out of the wall
    const yaw = lat ? F.faceL(face) : (face < 0 ? F.faceIn : F.faceOut);
    const P = lat ? penAt(F, d, l, yaw, 0) : penAt(F, d, l, yaw, 0);
    const y0 = ly - hgt / 2, fw = 0.09;
    for (const sy of [0, 1]) {
      P.box(C.gilt, 0, y0 + sy * (hgt - fw), 0.03, w, fw, 0.06);
      P.box(C.giltD, 0, y0 + fw + sy * (hgt - 2 * fw - 0.025), 0.022, w - 2 * fw, 0.025, 0.044);
    }
    for (const sx of [-1, 1]) {
      P.box(C.gilt, sx * (w - fw) / 2, y0 + fw, 0.03, fw, hgt - 2 * fw, 0.06);
      P.box(C.giltD, sx * (w / 2 - fw - 0.0125), y0 + fw, 0.022, 0.025, hgt - 2 * fw, 0.044);
    }
    const cw = w - 2 * fw - 0.05, chh = hgt - 2 * fw - 0.05, cy = y0 + fw + 0.025;
    const k = (Math.round(Math.abs(F.p(d, l).x * 7.3 + F.p(d, l).z * 3.1 + ly * 5)) % 5);
    const ground = tint != null ? shade(tint, 0.75) : 0x2c2a26;
    P.box(ground, 0, cy, 0.012, cw, chh, 0.012);
    if (chh >= cw * 0.95) {
      // a portrait: coat, collar, head, a pale column of light behind
      const coat = [0x1f2630, 0x2b1d1a, 0x1e2a22, 0x30281c, 0x241f2e][k], skin = [0xc9a184, 0xb98f70, 0xd2ac8e, 0xa97f62, 0xc4997a][k];
      P.box(shade(ground, 1.35), cw * 0.2, cy + chh * 0.25, 0.014, cw * 0.28, chh * 0.7, 0.012);
      P.geo(coat, gExtrude("bustsil", [[-0.5, 0], [0.5, 0], [0.42, 0.34], [0.2, 0.47], [-0.2, 0.47], [-0.42, 0.34]], 0.01), 0, cy, 0.018, cw * 0.82, chh, 1);
      P.box(0xe8e2d4, 0, cy + chh * 0.4, 0.024, cw * 0.1, chh * 0.09, 0.006);
      P.ball(skin, 0, cy + chh * 0.62, 0.022, cw * 0.15, chh * 0.16, 0.008, 10);
      P.ball(shade(coat, 0.8), 0, cy + chh * 0.71, 0.021, cw * 0.16, chh * 0.09, 0.008, 10);
    } else {
      // a landscape: sky, far hills, near hill, water or a field, a sun
      const sky = [0x8fa9bd, 0xb7a58a, 0x7f96a6, 0xa9b6b0, 0x93a0b4][k], land = [0x56633f, 0x6a5a3a, 0x3f5a4a, 0x5f6a48, 0x4a5540][k];
      P.box(sky, 0, cy + chh * 0.4, 0.014, cw, chh * 0.6, 0.012);
      P.box(shade(sky, 1.15), 0, cy + chh * 0.4, 0.016, cw, chh * 0.16, 0.012);
      P.geo(shade(land, 1.25), gExtrude("hillA", [[-0.5, 0], [0.5, 0], [0.5, 0.18], [0.28, 0.42], [0.02, 0.2], [-0.2, 0.5], [-0.5, 0.22]], 0.01), 0, cy + chh * 0.3, 0.018, cw, chh * 0.5, 1);
      P.geo(land, gExtrude("hillB", [[-0.5, 0], [0.5, 0], [0.5, 0.5], [0.2, 0.3], [-0.1, 0.44], [-0.5, 0.12]], 0.01), 0, cy, 0.022, cw, chh * 0.62, 1);
      P.ball(0xf2e2b0, -cw * 0.24, cy + chh * 0.78, 0.018, chh * 0.07, chh * 0.07, 0.006, 10);
    }
    // the picture light: an arm off the wall, a brass hood, the lamp under it
    P.rod(C.brass, 0, y0 + hgt + 0.02, 0.01, 0, y0 + hgt + 0.1, 0.14, 0.008, 5);
    P.cyl(C.brass, 0, y0 + hgt + 0.07, 0.14, 0.028, 0.028, 0.001, 8);
    P.box(C.brass, 0, y0 + hgt + 0.085, 0.14, Math.min(0.7, w * 0.45), 0.035, 0.06);
    glow(K, P, C.lamp, 0.9, 0, y0 + hgt + 0.078, 0.14, Math.min(0.62, w * 0.4), 0.012, 0.04);
  }

  /* A BUST ON ITS PEDESTAL: a moulded marble pedestal (base, die, cap), and a
     bronze portrait bust: the socle, shoulders and chest turned and flattened
     front to back, a neck, a head with a brow and a nose. */
  const TORSO = [[0, 0], [0.11, 0], [0.12, 0.03], [0.09, 0.07], [0.14, 0.12], [0.24, 0.2], [0.25, 0.27], [0.19, 0.33], [0.09, 0.36], [0.07, 0.4], [0, 0.4]];
  function bust(K, F, d, l, yaw, k) {
    const br = (k & 1) ? C.bronze : C.bronzeL, key = "bust|" + (k & 1);
    const geo = prefab(key, function (P) {
      P.box(C.marble, 0, 0, 0, 0.68, 0.09, 0.68);                      // the pedestal: base, a step,
      P.box(C.marble, 0, 0.09, 0, 0.58, 0.06, 0.58);
      P.box(C.marble, 0, 0.15, 0, 0.5, 0.84, 0.5);                     // the die,
      P.box(C.marble, 0, 0.99, 0, 0.58, 0.05, 0.58);                   // the cap in two courses
      P.box(C.marble, 0, 1.04, 0, 0.66, 0.1, 0.66);
      P.box(C.marbleD, 0, 0.3, 0.252, 0.3, 0.52, 0.006);               // the inset panel on its face
      P.lathe(br, "torso", TORSO, 0, 1.14, 0, 10, 1, 1);
      P.ball(br, 0, 1.66, 0.01, 0.105, 0.13, 0.115, 8);                // head
      P.ball(br, 0, 1.635, 0.1, 0.022, 0.035, 0.03, 5);                // nose
      P.box(br, 0, 1.69, 0.085, 0.15, 0.022, 0.04);                    // brow
      P.ball(shade(br, 0.85), 0, 1.72, -0.02, 0.112, 0.09, 0.118, 8);  // hair
    });
    const P = placeAt(F, key, geo, d, l, yaw, 0);
    solid(F, P, 0, 0, 0.34, 0.34, 0, 1.2);
  }

  /* A TORCHERE: a bronze standard on a tripod foot, a turned shaft, a bowl
     and a lit glass globe. */
  const TSHAFT = [[0, 0], [0.16, 0], [0.17, 0.03], [0.07, 0.1], [0.035, 0.2], [0.05, 0.5], [0.03, 0.56], [0.03, 1.5], [0.05, 1.56], [0.03, 1.62], [0.12, 1.74], [0.15, 1.8], [0.0, 1.8]];
  function torchere(K, F, d, l) {
    const geo = prefab("torchere", function (P) {
      P.lathe(C.bronze, "torch", TSHAFT, 0, 0, 0, 10);
      for (let i = 0; i < 3; i++) { const a = i * 2 * Math.PI / 3; P.rod(C.bronze, 0, 0.12, 0, Math.cos(a) * 0.22, 0.02, Math.sin(a) * 0.22, 0.02, 5); }
      P.cyl(C.bronze, 0, 2.08, 0, 0.02, 0.06, 0.05, 8);
    });
    const P = placeAt(F, "torchere", geo, d, l, 0, 0);
    glow(K, P, C.lamp, 0.95, 0, 1.94, 0, 0.26, 0.28, 0.26);
    solid(F, P, 0, 0, 0.18, 0.18, 0, 2.1);
  }

  /* A ROPE BARRIER round a square of half-side q: four brass posts (weighted
     dome foot, shaft, ball top) and a velvet rope that sags between them. */
  const POST = [[0, 0], [0.17, 0], [0.17, 0.02], [0.08, 0.06], [0.028, 0.09], [0.028, 0.88], [0.045, 0.9], [0.045, 0.93], [0.02, 0.95], [0.05, 1.0], [0.0, 1.04]];
  function ropeSquare(K, F, d, l, q) {
    const P = penAt(F, d, l, 0, 0);
    const pts = [[-q, -q], [q, -q], [q, q], [-q, q]];
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b2 = pts[(i + 1) % 4];
      P.lathe(C.brass, "post", POST, a[0], 0, a[1], 10);
      const N = 6;
      for (let j = 0; j < N; j++) {
        const t0 = j / N, t1 = (j + 1) / N, s0 = 0.9 - 0.22 * Math.sin(Math.PI * t0), s1 = 0.9 - 0.22 * Math.sin(Math.PI * t1);
        P.rod(C.red, a[0] + (b2[0] - a[0]) * t0, s0, a[1] + (b2[1] - a[1]) * t0, a[0] + (b2[0] - a[0]) * t1, s1, a[1] + (b2[1] - a[1]) * t1, 0.018, 5);
      }
      const mx = (a[0] + b2[0]) / 2, mz = (a[1] + b2[1]) / 2;
      solid(F, P, mx, mz, Math.abs(b2[0] - a[0]) / 2 + 0.05, Math.abs(b2[1] - a[1]) / 2 + 0.05, 0.3, 0.95);
    }
  }

  /* THE SCREENING LINE of a public building: two walk-through detectors and
     an X-ray belt between a divest table and a collect table.
     A detector: two cored side panels on base plates, a header with the
     control box and its lamps. The X-ray: a roller bed in and out, the
     tunnel with lead-curtain strips at both mouths, the operator's screen.
     `sd` the line's depth, `lC` the axis; people walk along +d. */
  function detector(K, F, d, l) {
    const P = penAt(F, d, l, F.faceOut, 0);
    for (const s of [-1, 1]) {
      const a = s * 0.44;
      P.box(C.steelD, a, 0, 0, 0.2, 0.03, 0.72);                        // base plate
      P.box(0xd9dcdf, a, 0.03, 0, 0.11, 2.02, 0.58);                    // the panel
      P.box(C.steel, a, 0.03, 0.29, 0.13, 2.02, 0.02);                  // its edge trims
      P.box(C.steel, a, 0.03, -0.29, 0.13, 2.02, 0.02);
      P.box(0x8f979f, a - s * 0.057, 0.5, 0, 0.004, 1.3, 0.3);          // the coil zone's inner face
      solid(F, P, a, 0, 0.07, 0.3, 0, 2.05);
    }
    P.box(0xd9dcdf, 0, 2.05, 0, 0.99, 0.2, 0.58);                       // header
    P.box(C.dark, 0, 2.09, -0.292, 0.36, 0.11, 0.008);                  // control face (entry side)
    glow(K, P, C.green, 1.1, -0.1, 2.145, -0.3, 0.05, 0.03, 0.01);
    glow(K, P, 0xd43a2a, 0.5, 0.1, 2.145, -0.3, 0.05, 0.03, 0.01);
    P.box(C.rubber, 0, 0, 0, 0.74, 0.006, 0.9);                         // the mat
  }
  function xray(K, F, d, l) {
    const P = penAt(F, d, l, F.faceOut, 0);
    // frames and roller beds in and out
    for (const sf of [-1, 1]) {
      const f = sf * 1.25;
      for (const a of [-0.3, 0.3]) for (const e of [-0.5, 0.5]) P.box(C.steelD, a, 0, f + e, 0.04, 0.7, 0.04);
      P.box(C.steelD, 0, 0.66, f, 0.68, 0.05, 1.1);
      for (let i = 0; i < 9; i++) P.rod(C.chrome, -0.3, 0.74, f - 0.48 + i * 0.12, 0.3, 0.74, f - 0.48 + i * 0.12, 0.024, 6);
    }
    // the tunnel: a cabinet on a plinth, the mouth through it, curtain strips
    P.box(C.steelD, 0, 0, 0, 0.86, 0.12, 1.5);
    P.box(0xd9dcdf, 0, 0.12, 0, 0.84, 0.58, 1.46);
    for (const a of [-0.36, 0.36]) P.box(0xd9dcdf, a, 0.7, 0, 0.12, 0.62, 1.46);
    P.box(0xd9dcdf, 0, 1.24, 0, 0.84, 0.16, 1.46);
    P.box(C.rubber, 0, 0.7, 0, 0.6, 0.02, 1.48);                         // the belt
    for (const sf of [-1, 1]) for (let i = 0; i < 6; i++) P.box(0x3a3f45, -0.25 + i * 0.1, 0.78, sf * 0.72, 0.085, 0.46, 0.008);
    P.box(0x2f6f9e, 0, 1.3, 0, 0.5, 0.012, 0.3);                         // maker's panel on top
    // the operator's side: a screen on an arm, a keypad shelf
    P.rod(C.steelD, 0.44, 1.2, 0.3, 0.62, 1.42, 0.3, 0.02, 6);
    P.box(C.dark, 0.66, 1.3, 0.3, 0.05, 0.3, 0.44);
    glow(K, P, C.screen, 0.7, 0.632, 1.45, 0.3, 0.008, 0.24, 0.38);
    P.box(C.steelD, 0.52, 0.98, 0.3, 0.2, 0.03, 0.36);
    solid(F, P, 0, 0, 0.44, 1.8, 0, 1.4);
  }
  function screening(K, F, sd, lC, half, anchors) {
    xray(K, F, sd, lC + 3.0);
    detector(K, F, sd, lC - 1.25);
    detector(K, F, sd, lC + 1.05);
    // a glazed rail from wall to wall, so the way in is through an arch: the
    // only gap is the way OUT, a lane by the far wall with an officer on it
    const P = penAt(F, sd, lC, F.faceOut, 0);
    const rail = function (a0, a1) {
      if (a1 - a0 < 0.4) return;
      const n = Math.max(1, Math.round((a1 - a0) / 2.4));
      for (let i = 0; i <= n; i++) P.cyl(C.steel, a0 + (a1 - a0) * i / n, 0, 0, 0.025, 0.025, 1.05, 8);
      P.box(0xb9c6cf, (a0 + a1) / 2, 0.12, 0, a1 - a0 - 0.06, 0.84, 0.012);
      P.rod(C.steel, a0, 1.05, 0, a1, 1.05, 0, 0.02, 6);
      solid(F, P, (a0 + a1) / 2, 0, (a1 - a0) / 2, 0.05, 0, 1.05);
    };
    const hw = Math.max(5, (half || 6) - 0.15);
    rail(-hw + 1.4, -1.8);
    rail(-0.7, 0.5);
    rail(1.65, 2.45);
    rail(3.7, hw);
    // tables: where you empty your pockets, and where you pick your things up
    for (const dd of [-2.9, 2.9]) {
      const Q = penAt(F, sd + dd, lC + 3.0, F.faceOut, 0);
      for (const a of [-0.3, 0.3]) for (const f of [-0.45, 0.45]) Q.cyl(C.steelD, a, 0, f, 0.02, 0.02, 0.72, 6);
      Q.box(C.steel, 0, 0.72, 0, 0.7, 0.03, 1.0);
      if (dd < 0) for (const f of [-0.25, 0.22]) { Q.box(0x8d949b, 0, 0.75, f, 0.42, 0.012, 0.32); for (const e of [-1, 1]) { Q.box(0x8d949b, e * 0.21, 0.75, f, 0.012, 0.08, 0.32); Q.box(0x8d949b, 0, 0.75, f + e * 0.16, 0.42, 0.08, 0.012); } }
      solid(F, Q, 0, 0, 0.36, 0.52, 0, 0.76);
    }
    if (anchors) {
      F.anchor(anchors, sd + 0.9, lC + 4.1, F.faceL(-1), "guard", "foldarms");
      F.anchor(anchors, sd + 1.5, lC - 0.1, F.faceIn, "guard", "foldarms");
      F.anchor(anchors, sd + 0.8, lC - hw + 0.7, F.faceIn, "guard", "foldarms");   // the way out
    }
  }

  /* THE SEAL: a cast medallion. A raised rim, a ring of stars, a shield of
     stripes under a chief, a wreath of leaves either side. `face` as F.art. */
  function seal(K, F, d, l, yc, rad, field, yaw) {
    const P = penAt(F, d, l, yaw, 0);
    const disc = function (hex, r, f, t, seg) { P.geo(hex, gCyl(seg || 28, 1), 0, yc, f + t / 2, r, t, r, 0, Math.PI / 2); };
    disc(C.gilt, rad, 0, 0.05);
    disc(field == null ? 0x2c3c63 : field, rad * 0.9, 0.05, 0.012);
    disc(C.giltD, rad * 0.6, 0.062, 0.008);
    disc(field == null ? 0x2c3c63 : field, rad * 0.56, 0.07, 0.006);
    const star = gExtrude("star5", (function () { const o = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.4 : 1; o.push([Math.cos(a) * r, Math.sin(a) * r]); } return o; })(), 0.012);
    for (let i = 0; i < 13; i++) {
      const a = i * 2 * Math.PI / 13 + Math.PI / 2;
      P.geo(C.gilt, star, Math.cos(a) * rad * 0.75, yc + Math.sin(a) * rad * 0.75, 0.062, rad * 0.07, rad * 0.07, 1);
    }
    // the shield: a chief over six pales
    const sh = gExtrude("shield", [[-0.5, 0.5], [0.5, 0.5], [0.5, 0.0], [0.3, -0.42], [0, -0.62], [-0.3, -0.42], [-0.5, 0.0]], 0.02);
    P.geo(0xe8e2d4, sh, 0, yc - rad * 0.02, 0.076, rad * 0.56, rad * 0.56, 1);
    P.box(0x2c3c63, 0, yc + rad * 0.14, 0.098, rad * 0.56, rad * 0.12, 0.006);
    for (let i = -2; i <= 2; i += 2) P.box(0x8a2c2e, i * rad * 0.1, yc - rad * 0.2, 0.098, rad * 0.075, rad * 0.34, 0.004);
    // wreath: leaves up both sides
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + s * (0.5 + i * 0.36);
      P.ball(C.gilt, Math.cos(a) * rad * 0.47, yc + Math.sin(a) * rad * 0.47 - rad * 0.02, 0.086, rad * 0.075, rad * 0.035, 0.01, 6);
    }
  }

  /* A MEMBER'S DESK AND CHAIR. The desk: a mahogany writing desk with a
     sloped lid over a drawer case on four turned legs, a modesty panel, a
     brass nameplate, a microphone on a stalk. The chair: a leather armchair,
     buttoned back between two posts, padded arms, four legs. Drawn at the
     seat's place: the desk stands `0.62` in front of the sitter.
     Returns the seat record. */
  function memberDesk(K, F, x, y, z, yaw, cloth) {
    const f0 = 0.62;                                        // desk centre, ahead of the seat
    const geo = prefab("memberdesk|" + cloth, function (P) {
      for (const a of [-0.44, 0.44]) for (const f of [-0.17, 0.17]) P.bar(C.mahog, a, 0, f0 + f, a, 0.56, f0 + f, 0.045, 0.045);
      P.box(C.mahog, 0, 0.56, f0, 0.98, 0.14, 0.46);          // the drawer case
      P.box(C.mahogL, 0, 0.585, f0 - 0.232, 0.4, 0.085, 0.006);   // drawer front (sitter's side)
      P.box(C.brass, 0, 0.615, f0 - 0.24, 0.1, 0.014, 0.012);
      P.box(C.mahog, 0, 0.16, f0 + 0.215, 0.94, 0.4, 0.02);   // modesty panel toward the well
      P.box(C.mahogL, 0, 0.2, f0 + 0.227, 0.7, 0.3, 0.006);   // its raised field
      // the lid: a board sloped down toward the sitter, a gallery along its far edge
      P.box(C.mahogL, 0, 0.705, f0 + 0.01, 1.04, 0.025, 0.5, 0, -0.1);
      P.box(C.mahog, 0, 0.7, f0 + 0.2, 1.04, 0.07, 0.07);
      P.box(0x2f4a3a, 0, 0.722, f0 - 0.02, 0.6, 0.004, 0.34, 0, -0.1);    // a leather writing surface
      P.box(C.brass, 0.3, 0.77, f0 + 0.2, 0.2, 0.035, 0.012);             // nameplate
      P.bar(C.dark, -0.34, 0.77, f0 + 0.2, -0.34, 0.98, f0 + 0.1, 0.012, 0.012);
      P.box(C.dark, -0.34, 0.97, f0 + 0.085, 0.028, 0.028, 0.04);
      // the chair: four legs, a pad, a raked buttoned back between two posts, padded arms
      for (const a of [-0.23, 0.23]) { P.bar(C.mahog, a, 0, 0.2, a, 0.4, 0.2, 0.04, 0.04); P.bar(C.mahog, a, 0, -0.2, a, 0.4, -0.2, 0.04, 0.04); }
      P.box(C.mahog, 0, 0.34, 0, 0.5, 0.06, 0.46);
      P.box(cloth, 0, 0.39, 0.01, 0.46, 0.06, 0.42);          // pad -> 0.45
      for (const a of [-0.24, 0.24]) P.bar(C.mahog, a, 0.4, -0.2, a, 1.02, -0.28, 0.04, 0.04);
      P.bar(cloth, 0, 0.5, -0.2, 0, 0.98, -0.265, 0.44, 0.06);
      P.box(C.mahog, 0, 1.0, -0.28, 0.52, 0.05, 0.05);
      for (const a of [-0.25, 0.25]) { P.box(C.mahog, a, 0.63, -0.02, 0.045, 0.035, 0.42); P.box(cloth, a, 0.665, -0.03, 0.05, 0.02, 0.3); P.bar(C.mahog, a, 0.4, 0.18, a, 0.63, 0.18, 0.035, 0.035); }
    });
    place(F.h.b, "memberdesk|" + cloth, geo, x, y, z, yaw);
    const P = pen(F.h.b, x, y, z, yaw);
    solid(F, P, 0, f0, 0.5, 0.24, 0, 0.76);
    return seat(F, P, 0, 0, yaw, 0.45, "chair");
  }

  // a lectern: a panelled column on a plinth, a sloped book board with a lip, a reading lamp, a microphone
  function lectern(K, F, d, l, yaw) {
    const P = penAt(F, d, l, yaw, 0);
    P.box(C.walnut, 0, 0, 0, 0.62, 0.06, 0.5);
    P.box(C.walnutL, 0, 0.06, 0, 0.5, 0.96, 0.38);
    // (the speaker stands behind it looking along +f: the panelled face is the audience's)
    for (const a of [-0.2, 0.2]) P.box(C.walnut, a, 0.06, 0.192, 0.08, 0.96, 0.012);
    P.box(C.walnut, 0, 0.3, 0.192, 0.32, 0.5, 0.008);
    P.box(C.walnut, 0, 1.02, 0, 0.6, 0.04, 0.46);
    P.box(C.walnutL, 0, 1.1, 0.0, 0.62, 0.025, 0.46, 0, -0.3);      // the book board, low edge to the speaker
    P.box(C.walnut, 0, 1.04, -0.2, 0.62, 0.05, 0.02);               // its lip
    P.rod(C.dark, 0.2, 1.16, 0.14, 0.2, 1.36, 0.02, 0.006, 4);
    P.ball(C.dark, 0.2, 1.365, 0.015, 0.014, 0.014, 0.022, 6);
    P.rod(C.brass, -0.2, 1.16, 0.16, -0.2, 1.33, 0.08, 0.007, 4);
    glow(K, P, C.lamp, 0.8, -0.2, 1.33, 0.06, 0.12, 0.02, 0.05);
    solid(F, P, 0, 0, 0.3, 0.24, 0, 1.15);
  }

  /* ================================================================
     FITTINGS: kitchen, wet rooms, cloaks. Each is authored in a pen that
     stands at the middle of its wall run, `a` along the wall and `f` out of
     the wall into the room.
     ================================================================ */
  // a pen on a wall of room R. axis "l": the wall at lateral `at`, centred at
  // depth c; axis "d": the wall at depth `at`, centred at lateral c. `s` is the
  // way out of the wall (+1 toward +l / +d).
  function wallPen(R, axis, at, c, s) {
    return axis === "l" ? penAt(R, c, at, R.faceL(s), 0) : penAt(R, at, c, s > 0 ? R.faceOut : R.faceIn, 0);
  }
  function glazedAt(K, R, P, a, half, y0, y1) {
    return K.cvGlazed(R.h, P.wx(a, 0), P.wz(a, 0), half, R.y + y0, R.y + y1);
  }
  // base units with a worktop and splashback; o: { body, top, wall (cupboards over), sink (a position), hob (a position) }
  function units(K, R, P, len, o) {
    o = o || {};
    const hl = len / 2, body = o.body || 0xe9e4d6, top = o.top || 0xeeeae2;
    P.box(C.dark, 0, 0, 0.29, len, 0.1, 0.5);
    P.box(body, 0, 0.1, 0.3, len, 0.78, 0.6);
    const n = Math.max(1, Math.round(len / 0.6)), w = len / n;
    for (let i = 0; i < n; i++) {
      const a = -hl + w * (i + 0.5);
      P.box(shade(body, 1.05), a, 0.14, 0.604, w - 0.04, 0.7, 0.012);
      P.box(shade(body, 0.9), a, 0.2, 0.612, w - 0.16, 0.58, 0.006);
      P.box(C.brass, a, 0.76, 0.622, 0.1, 0.014, 0.014);
    }
    P.box(top, 0, 0.88, 0.31, len + 0.02, 0.04, 0.64);
    if (!glazedAt(K, R, P, 0, hl, 0.95, 1.4)) P.box(top, 0, 0.92, 0.012, len, 0.5, 0.02);
    if (o.wall && !glazedAt(K, R, P, 0, hl, 1.45, 2.2)) {
      P.box(body, 0, 1.45, 0.18, len, 0.74, 0.36);
      for (let i = 0; i < n; i++) { const a = -hl + w * (i + 0.5); P.box(shade(body, 1.05), a, 1.49, 0.364, w - 0.04, 0.66, 0.012); P.box(C.brass, a, 1.52, 0.38, 0.014, 0.1, 0.014); }
      P.box(shade(body, 0.92), 0, 2.19, 0.19, len + 0.04, 0.05, 0.4);
    }
    if (o.sink != null) {
      const a = o.sink;
      P.box(C.steel, a, 0.905, 0.31, 0.62, 0.02, 0.46);
      P.box(C.steelD, a, 0.9, 0.31, 0.5, 0.03, 0.36);
      P.rod(C.chrome, a, 0.92, 0.08, a, 1.2, 0.08, 0.015, 6);
      P.rod(C.chrome, a, 1.2, 0.08, a, 1.16, 0.26, 0.013, 6);
      for (const e of [-0.1, 0.1]) P.cyl(C.chrome, a + e, 0.92, 0.08, 0.018, 0.018, 0.05, 6);
    }
    solid(R, P, 0, 0.31, hl, 0.33, 0, 0.92);
  }
  // a cooking range: steel body, two oven doors, a hob of six burners, a canopy hood and its flue
  function range(K, R, P, ceil) {
    P.box(C.steelD, 0, 0, 0.33, 1.5, 0.1, 0.6);
    P.box(C.steel, 0, 0.1, 0.34, 1.5, 0.8, 0.68);
    for (const a of [-0.37, 0.37]) {
      P.box(shade(C.steel, 0.9), a, 0.18, 0.684, 0.68, 0.5, 0.012);
      P.box(C.dark, a, 0.3, 0.692, 0.46, 0.26, 0.006);
      P.rod(C.chrome, a - 0.28, 0.63, 0.72, a + 0.28, 0.63, 0.72, 0.012, 6);
    }
    for (let i = 0; i < 6; i++) P.cyl(C.dark, -0.55 + i * 0.22, 0.76, 0.69, 0.022, 0.022, 0.03, 8);
    P.box(C.dark, 0, 0.9, 0.34, 1.46, 0.02, 0.62);
    for (const a of [-0.48, 0, 0.48]) for (const f of [0.2, 0.48]) { P.cyl(C.steelD, a, 0.92, f, 0.09, 0.09, 0.012, 10); P.cyl(C.dark, a, 0.93, f, 0.05, 0.05, 0.01, 8); }
    P.box(C.steel, 0, 0.92, 0.02, 1.5, 0.24, 0.03);
    // the hood: a canopy stepping in to the flue
    P.box(C.steel, 0, 1.9, 0.36, 1.6, 0.12, 0.72);
    P.box(shade(C.steel, 0.92), 0, 2.02, 0.3, 1.2, 0.16, 0.56);
    P.box(shade(C.steel, 0.85), 0, 2.18, 0.22, 0.5, Math.max(0.2, ceil - 2.18), 0.36);
    glow(K, P, C.lamp, 0.6, 0, 1.895, 0.36, 0.9, 0.01, 0.16);
    solid(R, P, 0, 0.34, 0.76, 0.36, 0, 0.94);
  }
  function fridge(K, R, P) {
    P.box(C.steelD, 0, 0, 0.36, 1.3, 0.08, 0.66);
    P.box(C.steel, 0, 0.08, 0.37, 1.3, 1.9, 0.72);
    P.box(C.steelD, 0, 0.1, 0.732, 0.012, 1.86, 0.006);
    for (const a of [-0.07, 0.07]) P.rod(C.chrome, a, 0.9, 0.77, a, 1.5, 0.77, 0.014, 6);
    P.box(C.dark, 0, 1.98, 0.37, 1.2, 0.07, 0.6);
    solid(R, P, 0, 0.37, 0.66, 0.37, 0, 2.0);
  }
  // a prep island: steel frame, a lower shelf with pans, a butcher-block top, a hanging rack of pans over it
  function island(K, R, d, l, yaw, len, ceil) {
    const P = penAt(R, d, l, yaw, 0), hl = len / 2;
    for (const a of [-hl + 0.06, hl - 0.06]) for (const f of [-0.42, 0.42]) P.bar(C.steel, a, 0, f, a, 0.86, f, 0.05, 0.05);
    P.box(C.steel, 0, 0.22, 0, len - 0.1, 0.03, 0.86);
    P.box(0xb08a5a, 0, 0.86, 0, len, 0.07, 1.0);
    for (let i = 0; i < 4; i++) { const a = -hl + 0.4 + i * (len - 0.8) / 3; P.cyl(i % 2 ? 0x8a5a3a : C.steelD, a, 0.25, 0.1 * (i % 2 ? 1 : -1), 0.16, 0.13, 0.16 + 0.05 * (i % 3), 10); }
    P.box(0xd8d2c4, -hl + 0.5, 0.93, 0.2, 0.45, 0.02, 0.3);                    // a board
    P.cyl(0xd8d2c4, hl - 0.5, 0.93, -0.15, 0.17, 0.12, 0.12, 10);               // a bowl
    if (ceil > 2.6) {
      for (const a of [-hl + 0.3, hl - 0.3]) P.rod(C.steelD, a, 2.05, 0, a, ceil, 0, 0.012, 5);
      P.box(C.steelD, 0, 2.02, 0, len - 0.4, 0.03, 0.5);
      for (let i = 0; i < 5; i++) {
        const a = -hl + 0.5 + i * (len - 1.0) / 4, r = 0.11 + 0.02 * (i % 3);
        P.rod(C.steelD, a, 2.02, 0.2, a, 1.86, 0.2, 0.006, 4);
        P.cyl(i % 2 ? 0x9a5f3a : C.steelD, a, 1.86 - 2 * r, 0.2, r, r, 0.03, 10);
      }
    }
    solid(R, P, 0, 0, hl, 0.5, 0, 0.93);
  }
  // a storeroom rack: steel uprights, four shelves, boxes, jars and sacks on them
  function rack(K, R, P, len) {
    const hl = len / 2, stuff = [0xb99a6a, 0x8a6a4a, 0x6f7f5a, 0xa35a3a, 0xd8d2c4];
    for (const a of [-hl + 0.03, hl - 0.03]) for (const f of [0.05, 0.45]) P.bar(C.steelD, a, 0, f, a, 2.0, f, 0.04, 0.04);
    for (let j = 0; j < 4; j++) {
      const y = 0.15 + j * 0.56;
      P.box(C.steel, 0, y, 0.25, len, 0.03, 0.46);
      let a = -hl + 0.12;
      for (let i = 0; a < hl - 0.3; i++) {
        const w = 0.26 + 0.14 * ((i * 3 + j) % 3), hh = 0.2 + 0.1 * ((i + j * 2) % 3);
        if ((i + j) % 4 !== 3) {
          if ((i + j) % 3 === 0) P.cyl(stuff[(i + j) % 5], a + w / 2, y + 0.03, 0.25, 0.1, 0.11, hh, 8);
          else P.box(stuff[(i * 2 + j) % 5], a + w / 2, y + 0.03, 0.25, w - 0.04, hh, 0.34);
        }
        a += w;
      }
    }
    solid(R, P, 0, 0.25, hl, 0.25, 0, 2.0);
  }
  // a bath: a cast tub you could get into (four walls and a floor, water in it), feet, a wall mixer
  function tub(K, R, P) {
    const L = 1.75, W = 0.78, H = 0.58, t = 0.06, f0 = 0.43;
    for (const a of [-L / 2 + 0.16, L / 2 - 0.16]) for (const f of [-0.26, 0.26]) P.ball(C.brass, a, 0.05, f0 + f, 0.05, 0.05, 0.05, 6);
    P.box(C.white, 0, 0.08, f0, L - 0.06, 0.06, W - 0.06);
    for (const s of [-1, 1]) { P.box(C.white, 0, 0.1, f0 + s * (W - t) / 2, L, H - 0.1, t); P.box(C.white, s * (L - t) / 2, 0.1, f0, t, H - 0.1, W - 2 * t); }
    P.box(shade(C.white, 1.02), 0, H, f0, L + 0.04, 0.03, W + 0.04);
    P.box(C.water, 0, 0.14, f0, L - 2 * t, 0.3, W - 2 * t);
    P.box(C.white, 0, H + 0.001, f0, L - 2 * t - 0.02, 0.031, W - 2 * t - 0.02);     // (closed below by the rim: the hollow is the water's)
    P.box(C.water, 0, H + 0.002, f0, L - 2 * t - 0.06, 0.031, W - 2 * t - 0.06);
    P.rod(C.chrome, -L / 2 + 0.2, 0.78, 0.0, -L / 2 + 0.2, 0.78, 0.18, 0.015, 6);
    P.rod(C.chrome, -L / 2 + 0.2, 0.78, 0.18, -L / 2 + 0.2, 0.7, 0.18, 0.013, 6);
    for (const e of [-0.1, 0.1]) P.cyl(C.chrome, -L / 2 + 0.2 + e, 0.76, 0.03, 0.022, 0.022, 0.04, 6);
    solid(R, P, 0, f0, L / 2, W / 2, 0, H + 0.03);
  }
  const WC_PAN = [[0, 0], [0.13, 0], [0.15, 0.03], [0.11, 0.12], [0.13, 0.26], [0.2, 0.38], [0.2, 0.41], [0, 0.41]];
  function wc(K, R, P) {
    P.lathe(C.white, "wcpan", WC_PAN, 0, 0, 0.42, 12, 0.9, 1);
    P.cyl(shade(C.white, 0.96), 0, 0.41, 0.42, 0.185, 0.185, 0.025, 14);
    P.box(C.white, 0, 0.4, 0.11, 0.4, 0.4, 0.2);
    P.box(shade(C.white, 1.02), 0, 0.8, 0.11, 0.42, 0.03, 0.22);
    P.cyl(C.chrome, 0, 0.83, 0.11, 0.025, 0.025, 0.012, 8);
    solid(R, P, 0, 0.3, 0.22, 0.32, 0, 0.44);
  }
  // a washstand: cabinet, marble top, a sunk bowl, a mixer, the mirror in a frame with a light over it
  function vanity(K, R, P, len, wood) {
    const hl = len / 2;
    P.box(C.dark, 0, 0, 0.24, len - 0.06, 0.08, 0.42);
    P.box(wood || C.walnut, 0, 0.08, 0.25, len, 0.74, 0.5);
    const n = Math.max(1, Math.round(len / 0.5));
    for (let i = 0; i < n; i++) { const a = -hl + len * (i + 0.5) / n; P.box(shade(wood || C.walnut, 1.18), a, 0.13, 0.502, len / n - 0.06, 0.64, 0.01); P.cyl(C.brass, a, 0.66, 0.515, 0.014, 0.014, 0.014, 6); }
    P.box(0xeeeae2, 0, 0.82, 0.26, len + 0.03, 0.04, 0.54);
    const nb = len > 1.5 ? 2 : 1;
    for (let i = 0; i < nb; i++) {
      const a = nb === 2 ? (i ? 0.42 : -0.42) : 0;
      P.ball(C.white, a, 0.86, 0.28, 0.2, 0.055, 0.15, 10);
      P.ball(C.water, a, 0.885, 0.28, 0.15, 0.03, 0.11, 10);
      P.rod(C.chrome, a, 0.86, 0.08, a, 1.0, 0.08, 0.012, 6);
      P.rod(C.chrome, a, 1.0, 0.08, a, 0.97, 0.2, 0.011, 6);
    }
    if (!glazedAt(K, R, P, 0, hl, 1.1, 2.1)) {
      P.box(C.gilt, 0, 1.1, 0.02, len - 0.1, 1.0, 0.04);
      P.box(0xbfd4dc, 0, 1.15, 0.035, len - 0.2, 0.9, 0.014);
      P.box(C.brass, 0, 2.16, 0.07, len * 0.5, 0.04, 0.08);
      glow(K, P, C.lamp, 0.85, 0, 2.15, 0.07, len * 0.44, 0.014, 0.05);
    }
    solid(R, P, 0, 0.26, hl, 0.28, 0, 0.86);
  }
  function towelRail(K, R, P) {
    for (const a of [-0.32, 0.32]) P.rod(C.chrome, a, 1.1, 0, a, 1.1, 0.08, 0.01, 5);
    P.rod(C.chrome, -0.36, 1.1, 0.08, 0.36, 1.1, 0.08, 0.012, 6);
    P.box(0xe9e2d2, -0.08, 0.72, 0.085, 0.36, 0.4, 0.03);
  }
  // a cloak rail: two posts, a chrome rail, coats and their hangers; a shelf for hats over it
  function coatRail(K, R, P, len) {
    const hl = len / 2, coats = [0x23262b, 0x3a2f28, 0x2c3540, 0x4a4a4e, 0x5a4636];
    for (const a of [-hl, hl]) P.cyl(C.steelD, a, 0, 0.3, 0.025, 0.025, 1.75, 8);
    P.rod(C.chrome, -hl, 1.6, 0.3, hl, 1.6, 0.3, 0.016, 6);
    P.box(C.walnut, 0, 1.75, 0.3, len + 0.1, 0.03, 0.4);
    for (let i = 0, a = -hl + 0.25; a < hl - 0.2; i++, a += 0.3) {
      if (i % 4 === 3) continue;
      P.box(C.walnutL, a, 1.55, 0.3, 0.03, 0.03, 0.42);
      P.box(coats[i % 5], a, 0.62 + 0.08 * (i % 3), 0.3, 0.07, 0.92 - 0.08 * (i % 3), 0.44);
    }
    solid(R, P, 0, 0.3, hl, 0.26, 0, 1.78);
  }

  /* ================================================================
     ROOMS the civic kit did not have. Each is dressed in its own frame from
     its door, like the kit's own.
     ================================================================ */
  function tiled(R, a, b2) {
    R.floor(0, R.dep, -R.half, R.half, a);
    for (let d = 0.3; d < R.dep - 0.3; d += 1.2) for (let l = -R.half + 0.3 + ((Math.round(d / 0.6) % 2) ? 0.6 : 0); l < R.half - 0.6; l += 1.2)
      R.box(d + 0.3, l + 0.3, 0.012, 0.004, 0.6, 0.6, b2);
  }
  function roomKitchen(K, h, rect, door, anchors) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    tiled(R, C.tile, C.tileD);
    // the range in the middle of the far wall, units either side of it, the sink run on one side wall, the cold store on the other
    const P0 = wallPen(R, "d", R.wd, 0, -1);
    range(K, R, P0, R.ceil);
    const side = Math.max(0.9, R.half - 1.1);
    for (const s of [-1, 1]) units(K, R, wallPen(R, "d", R.wd, s * (0.8 + side / 2), -1), side - 0.2, { wall: true });
    // the sink run goes under the windows, the cold store on the blind wall
    const runL = Math.max(1.8, R.dep - 3.0);
    const sw = glazedAt(K, R, wallPen(R, "l", R.wl, R.dep * 0.5, -1), 0, 1.5, 1.0, 2.2) ? 1 : -1;
    units(K, R, wallPen(R, "l", sw * R.wl, R.dep - 0.8 - runL / 2, -sw), runL, { sink: 0, wall: true });
    fridge(K, R, wallPen(R, "l", -sw * R.wl, R.dep - 1.7, sw));
    units(K, R, wallPen(R, "l", -sw * R.wl, R.dep - 2.6 - (runL - 2.0) / 2, sw), Math.max(1.2, runL - 2.0), { wall: true });
    island(K, R, R.dep * 0.5, 0, R.faceL(1), Math.min(2.8, R.dep - 4.6), R.ceil);
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.4, 2.2, K.CV.day, 0.7);
    R.anchor(anchors, R.dep * 0.5 + 0.1, -1.1, R.faceL(1), "clerk", null);
  }
  function roomPantry(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    tiled(R, C.tile, C.tileD);
    const n = Math.max(1, Math.floor((2 * R.half - 0.6) / 2.0));
    for (let i = 0; i < n; i++) rack(K, R, wallPen(R, "d", R.wd, -R.half + 0.3 + (i + 0.5) * (2 * R.half - 0.6) / n, -1), (2 * R.half - 0.6) / n - 0.15);
    if (R.dep > 3.4) for (const s of [-1, 1]) rack(K, R, wallPen(R, "l", s * R.wl, R.dep * 0.5 - 0.4, -s), Math.min(2.2, R.dep - 2.6));
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.3, 1.2, K.CV.day, 0.6);
  }
  function roomServery(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    tiled(R, C.tile, C.tileD);
    const len = Math.max(1.8, R.dep - 2.4);
    for (const s of [-1, 1]) units(K, R, wallPen(R, "l", s * R.wl, R.dep * 0.5 + 0.3, -s), len, { wall: true, sink: s < 0 ? 0.6 : null, body: 0x5b6b5a, top: 0xeeeae2 });
    // plates and glasses on the worktops
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) R.box(R.dep * 0.5 + 0.3 - len / 2 + 0.4 + i * 0.5, s * (R.wl - 0.34), 0.92, 0.04 + 0.03 * (i % 3), 0.24, 0.24, 0xf2f0ea);
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.3, 1.4, K.CV.day, 0.6);
  }
  function roomBath(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    tiled(R, 0xe6e4dc, 0xcfd6d4);
    tub(K, R, wallPen(R, "d", R.wd, 0, -1));
    vanity(K, R, wallPen(R, "l", -R.wl, Math.min(R.dep - 2.2, R.dep * 0.45), 1), Math.min(1.8, Math.max(1.0, R.dep - 2.6)));
    wc(K, R, wallPen(R, "l", R.wl, Math.min(R.dep - 1.9, R.dep * 0.5), -1));
    towelRail(K, R, wallPen(R, "l", R.wl, Math.min(R.dep - 3.0, R.dep * 0.5 - 1.1), -1));
    R.box(R.dep * 0.45, 0, 0.012, 0.012, 0.7, 1.0, 0xe9e2d2);                     // a bath mat
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.5, 0.5, K.CV.day, 0.65);
  }
  // the guests' cloakroom: coats along one wall, two closets behind partitions, basins and a mirror
  function roomWash(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    tiled(R, 0xe6e4dc, 0x6c7a70);
    const cw = 1.1, n = Math.max(1, Math.min(3, Math.floor((2 * R.half - 0.4) / (cw + 0.05)) - 1));
    // closets across the far wall: partition, a door leaf ajar, the pan
    for (let i = 0; i < n; i++) {
      const l = -R.half + 0.2 + cw * (i + 0.5);
      wc(K, R, wallPen(R, "d", R.wd, l, -1));
      R.box(R.dep - 0.85, l + cw / 2, 0.15, 1.9, 0.03, 1.6, 0xd8d2c4, { solid: true });
      R.box(R.dep - 1.63, l - 0.1, 0.15, 1.9, 0.72, 0.03, 0xd8d2c4);
    }
    R.box(R.dep - 0.85, -R.half + 0.2, 0.15, 1.9, 0.03, 1.6, 0xd8d2c4, { solid: true });
    vanity(K, R, wallPen(R, "l", R.wl, Math.min(R.dep - 2.6, R.dep * 0.42), -1), Math.min(2.0, Math.max(1.0, R.dep - 3.4)));
    if (R.dep > 4.2) coatRail(K, R, wallPen(R, "l", -R.wl, R.dep * 0.32, 1), Math.min(2.6, R.dep * 0.5));
    R.light(R.dep * 0.4, 0, R.ceil - 0.06, 0.06, 0.5, 0.5, K.CV.day, 0.65);
  }
  function roomDressing(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, K.CV.oak);
    R.rug(0.8, R.dep - 0.8, -R.half + 0.9, R.half - 0.9, 0x6a5a4a, K.CV.sand, 0.2);
    for (const s of [-1, 1]) for (let d = 1.3; d < R.dep - 0.9; d += 1.7) R.piece("wardrobe", d, s * (R.half - 0.4), R.faceL(-s), { len: 1.6, tone: "warm", solid: true });
    bench(K, R, R.dep * 0.5, 0, R.faceL(1), { len: 1.2, back: false, tone: { cloth: 0x6a5a4a, wood: C.walnut } });
    // a cheval glass on the far wall
    const P = wallPen(R, "d", R.wd, 0, -1);
    if (!glazedAt(K, R, P, 0, 0.4, 0.3, 1.9)) { P.box(C.gilt, 0, 0.25, 0.03, 0.7, 1.7, 0.05); P.box(0xbfd4dc, 0, 0.31, 0.05, 0.58, 1.58, 0.014); }
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.5, 0.5, K.CV.day, 0.6);
  }
  // an entrance or garden hall: marble, a runner, console tables with lamps, benches, pictures, a chandelier
  function roomHall(K, h, rect, door, anchors, o) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    o = o || {};
    R.floor(0, R.dep, -R.half, R.half, K.CV.marble);
    for (let d = 0.6; d < R.dep - 1.2; d += 1.2) for (let l = -R.half + 0.6; l < R.half - 1.2; l += 1.2)
      if ((Math.round(d / 1.2) + Math.round(l / 1.2)) % 2) R.box(d + 0.6, l + 0.6, K.CV_INLAY - 0.004, 0.004, 0.42, 0.42, K.CV.marbleV);
    R.rug(0.6, R.dep - 0.6, -1.1, 1.1, K.CV.red, K.CV.gold, 0.14);
    for (const s of [-1, 1]) {
      const l = s * (R.half - 0.32), dd = R.dep * 0.3;
      // a console table against the wall: two front legs, a marble top, a lamp, a mirror or a picture over it
      const P = wallPen(R, "l", s * R.wl, dd, -s);
      for (const a of [-0.55, 0.55]) P.bar(C.gilt, a, 0, 0.36, a, 0.8, 0.36, 0.05, 0.05);
      P.box(C.gilt, 0, 0.72, 0.2, 1.2, 0.08, 0.4);
      P.box(0xeeeae2, 0, 0.8, 0.21, 1.3, 0.04, 0.44);
      P.lathe(C.brass, "torso", TORSO, 0, 0.84, 0.2, 8, 0.45, 0.7);
      glow(K, P, C.lamp, 0.85, 0, 1.25, 0.2, 0.2, 0.2, 0.2);
      solid(R, P, 0, 0.21, 0.66, 0.23, 0, 0.84);
      R.art(dd, s * R.wl, -s, 1.2, 1.5, 2.1, s < 0 ? 0x3a4450 : 0x4a3a30, true);
      if (R.dep > 7) { bench(K, R, R.dep * 0.68, l - s * 0.02, R.faceL(-s), { len: 1.8, tone: K.CV_LEATHER }); R.art(R.dep * 0.68, s * R.wl, -s, 1.6, 1.1, 2.0, 0x4a5a44, true); }
    }
    if (o.table) {
      // the round table in the middle of the hall, an urn of flowers on it
      const P = penAt(R, R.dep * 0.5, 0, 0, 0);
      P.lathe(C.walnut, "torch", TSHAFT, 0, 0, 0, 10, 1.6, 0.4);
      P.cyl(C.walnutL, 0, 0.72, 0, 0.7, 0.7, 0.04, 20);
      P.lathe(C.marble, "torso", TORSO, 0, 0.76, 0, 10, 0.7, 0.8);
      for (let i = 0; i < 7; i++) { const a = i * 0.9; P.ball([0xb84a4a, 0xd8c06a, 0xe8e0d8][i % 3], Math.cos(a) * 0.12, 1.2 + 0.05 * (i % 3), Math.sin(a) * 0.12, 0.07, 0.07, 0.07, 6); }
      P.ball(0x3f5a3a, 0, 1.14, 0, 0.2, 0.1, 0.2, 8);
      solid(R, P, 0, 0, 0.7, 0.7, 0, 0.78);
    }
    R.chandelier(R.dep * (o.table ? 0.5 : 0.45), 0, 1.4);
    if (o.guard) R.anchor(anchors, 1.6, Math.min(1.6, R.half - 0.8), R.faceIn, "guard", "foldarms");
  }
  // the staff hall round the back stair: a table and chairs, lockers, a key board; nothing in the way of the stair
  function roomStaff(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    const t = R.piece("table", Math.min(3.2, R.dep * 0.3), 0, R.faceIn, { len: 1.6, deep: 0.9, seats: 4, tone: "warm", solid: true }, 0.9);
    for (let i = 0; i < 3; i++) R.piece("locker", 0.5, -R.half + 0.5 + i * 0.5, R.faceOut, { tone: "cool", solid: true }, 0.4);
    R.light(Math.min(3.2, R.dep * 0.3), 0, R.ceil - 0.06, 0.06, 0.4, 1.2, K.CV.day, 0.6);
    return t;
  }

  /* ================================================================
     THE GOVERNOR'S RESIDENCE: two floors of a house.

     It was a central corridor and four rooms of 250 m2 on each floor: a
     dining table lost in one, a bed in the corner of another, the same
     study upstairs and down, no kitchen, no pantry, no bathroom.

     The plan now (u is metres toward the SERVICE side, the side the back
     stair stands on; the public side is its mirror):
       ground  front  drawing room | parlour | ENTRANCE HALL | state dining room | servery
               spine  the cross hall, a door across it to the service passage
               back   the Governor's office | morning room (cloakroom behind)
                      | GARDEN HALL | kitchen (pantry behind) | staff hall and stair
       upper   front  principal bedroom | dressing room, bathroom | family
                      sitting room | guest room and its bathroom | guest room
               spine  the bedroom corridor, open to the landing
               back   the Governor's private study | bedroom and bathroom |
                      breakfast room | bedroom and bathroom | landing and stair
     ================================================================ */
  function* residence(K, r, h, opts, upper) {
    const CV = K.CV;
    const F = K.cvFrame(r, h, h.b.localDoor);
    const E = 0.4, dF = -E, dK = F.dep + E, lMax = F.half + E;
    if (dK - dF < 22 || lMax < 15) return null;                  // not this house: the kit's four-room plan
    // the back stair: which side, and how far in it and its landing reach
    let s = 1, cu = lMax, cd = dK;
    for (const q of K.cvCore(h)) {
      const a = F.inv(q.x0, q.z0), b2 = F.inv(q.x1, q.z1);
      if ((a.l + b2.l) / 2 < 0) s = -1;
      cu = Math.min(cu, Math.min(Math.abs(a.l), Math.abs(b2.l)));
      cd = Math.min(cd, Math.min(a.d, b2.d));
    }
    const anchors = [];
    const dA = Math.round((dK - dF) * 0.39 * 10) / 10 + dF, dB = dA + 2.6;   // the cross hall
    const lS = Math.max(9.5, Math.min(lMax - 6.5, cu - 2.6));                  // the service side's inner wall
    const HU = 3.8;                                                            // half the entrance hall
    // frame helpers in u (toward the service side)
    const L = function (u) { return s * u; };
    const rect = function (d0, d1, u0, u1) {
      const e = function (v, lim) { return Math.abs(Math.abs(v) - lim) < 0.01 ? 0.05 : 0.12; };
      const la = L(u0), lb = L(u1), l0 = Math.min(la, lb), l1 = Math.max(la, lb);
      return F.rect(d0 + (Math.abs(d0 - dF) < 0.01 ? 0.05 : 0.12), d1 - (Math.abs(d1 - dK) < 0.01 ? 0.05 : 0.12), l0 + e(l0, lMax), l1 - e(l1, lMax));
    };
    const gapsL = function (g) { return g.map(function (q) { return { c: L(q.c), w: q.w, leaf: q.leaf, hinge: q.hinge ? q.hinge * s : q.hinge }; }); };
    const wl = function (d, u0, u1, g) { F.wallL(d, Math.min(L(u0), L(u1)), Math.max(L(u0), L(u1)), gapsL(g || [])); };
    const wd = function (u, d0, d1, g) { F.wallD(L(u), d0, d1, (g || []).map(function (q) { return { c: q.c, w: q.w, leaf: q.leaf ? q.leaf * s : q.leaf, hinge: q.hinge }; })); };
    // a room's door record: on a depth wall (opens toward +d / -d) or on a lateral wall (opens toward +u / -u)
    const doorD = function (d, u, sg) { return F.door(d, L(u), sg); };
    const doorU = function (d, u, sg) { return F.door(d, L(u), sg * s, true); };
    const mid = (dB + dK) / 2;

    // ---- THE SPINE: the cross hall, the same on both floors
    F.floor(dA + 0.1, dB - 0.1, -lMax + 0.05, lMax - 0.05, CV.marble);
    {
      const a = Math.min(L(-lMax + 1.0), L(lS - 0.6)), b2 = Math.max(L(-lMax + 1.0), L(lS - 0.6));
      F.rug(dA + 0.55, dB - 0.55, a, b2, upper ? CV.blue : CV.red, CV.gold, 0.12);
      for (let u = -lMax + 3; u < lS - 1; u += 6.5) F.light((dA + dB) / 2, L(u), F.ceil - 0.05, 0.05, 0.7, 0.7, CV.day, 0.6);
    }
    wd(lS, dA, dB, [{ c: (dA + dB) / 2, w: 1.2, leaf: 1, hinge: 1 }]);          // the door to the service end
    const dP = dB + Math.round((dK - dB) * 0.34 * 10) / 10;                     // pantry | kitchen (ground floor)
    wd(lS, dB, dK, upper ? [] : [{ c: dP + 2.2, w: 1.2, leaf: -1, hinge: 1 }]);
    // the staff hall / landing round the stair: open to the service passage.
    // Its floor stops at the stair: the well is the stair's own.
    yield;
    roomStaff(K, h, rect(dB, dK, lS, lMax), F.door(dB, L((lS + lMax) / 2), 1));
    {
      const fl = function (d0, d1, u0, u1) { if (d1 - d0 > 0.3 && u1 - u0 > 0.3) F.floor(d0, d1, Math.min(L(u0), L(u1)), Math.max(L(u0), L(u1)), 0xcfc8b8, K.CV_INLAY); };
      fl(dA + 0.1, Math.min(dK - 0.05, cd - 0.25), lS + 0.1, lMax - 0.05);
      fl(Math.min(dK - 0.05, cd - 0.25), dK - 0.05, lS + 0.1, Math.min(lMax - 0.05, cu - 0.3));
    }

    if (!upper) {
      const uD = -lMax + Math.round((lMax - HU) * 0.6 * 10) / 10;               // drawing room | parlour
      const uN = HU + Math.round((lMax - HU) * 0.63 * 10) / 10;                 // dining room | servery
      // front wall of the cross hall, and the partitions of the front rooms
      wl(dA, -lMax, lMax, [{ c: (-lMax + uD) / 2, w: 1.8, leaf: -1, hinge: 1 }, { c: 0, w: 3.4 },
        { c: (HU + uN) / 2, w: 1.8, leaf: -1, hinge: -1 }, { c: (uN + lMax) / 2, w: 1.1, leaf: -1, hinge: 1 }]);
      wd(uD, dF, dA, [{ c: dA * 0.5, w: 1.6, leaf: 1, hinge: 1 }]);
      wd(-HU, dF, dA, [{ c: dA * 0.55, w: 1.6, leaf: -1, hinge: -1 }]);
      wd(HU, dF, dA, []);
      wd(uN, dF, dA, [{ c: dA * 0.6, w: 1.1, leaf: 1, hinge: 1 }]);
      yield;
      roomHall(K, h, rect(dF, dA, -HU, HU), F.door(dF, 0, 1), anchors, { guard: true });
      yield;
      K.rooms.drawing(h, rect(dF, dA, -lMax, uD), doorD(dA, (-lMax + uD) / 2, -1), anchors);
      yield;
      K.rooms.sitting(h, rect(dF, dA, uD, -HU), doorU(dA * 0.55, -HU, -1), anchors);
      yield;
      K.rooms.dining(h, rect(dF, dA, HU, uN), doorD(dA, (HU + uN) / 2, -1), anchors);
      yield;
      roomServery(K, h, rect(dF, dA, uN, lMax), doorD(dA, (uN + lMax) / 2, -1));
      // back: office | morning room + cloakroom | garden hall | kitchen + pantry
      const uO = -lMax + Math.round((lMax - 4.2) * 0.52 * 10) / 10, uG0 = -4.2, uG1 = 5.0;
      const dM = dB + Math.round((dK - dB) * 0.58 * 10) / 10;
      wl(dB, -lMax, lS, [{ c: (-lMax + uO) / 2, w: 1.6, leaf: 1, hinge: 1 }, { c: (uO + uG0) / 2, w: 1.6, leaf: 1, hinge: -1 }, { c: (uG0 + uG1) / 2, w: 3.4 }]);
      wd(uO, dB, dK, []);
      wd(uG0, dB, dK, [{ c: (dM + dK) / 2, w: 1.1, leaf: -1, hinge: 1 }]);
      wd(uG1, dB, dK, []);
      wl(dM, uO, uG0, []);
      wl(dP, uG1, lS, [{ c: (uG1 + lS) / 2, w: 1.0, leaf: -1, hinge: 1 }]);
      yield;
      K.rooms.study(h, rect(dB, dK, -lMax, uO), doorD(dB, (-lMax + uO) / 2, 1), anchors, false);
      yield;
      K.rooms.sitting(h, rect(dB, dM, uO, uG0), doorD(dB, (uO + uG0) / 2, 1), anchors);
      yield;
      roomWash(K, h, rect(dM, dK, uO, uG0), doorU((dM + dK) / 2, uG0, -1));
      yield;
      roomHall(K, h, rect(dB, dK, uG0, uG1), F.door(dB, L((uG0 + uG1) / 2), 1), anchors, { table: true });
      // the kitchen on the garden front (it has the windows), the pantry between it and the hall
      yield;
      roomKitchen(K, h, rect(dP, dK, uG1, lS), doorU(dP + 2.2, lS, -1), anchors);
      yield;
      roomPantry(K, h, rect(dB, dP, uG1, lS), doorD(dP, (uG1 + lS) / 2, -1));
    } else {
      const uP = -lMax + Math.round((lMax - HU) * 0.56 * 10) / 10;             // principal bedroom | dressing + bath
      const uS0 = -HU - 2.6, uS1 = HU;                                          // the family sitting room
      const uA = HU + Math.round((lMax - HU) * 0.44 * 10) / 10, uB = uA + 3.4;  // guest room | its bathroom | guest room
      const dH = Math.round(dA * 0.48 * 10) / 10;
      // (the linen room's door keeps clear of the wall across the corridor at lS)
      const uLin = Math.abs((uA + uB) / 2 - lS) < 1.0 ? (lS > (uA + uB) / 2 ? lS - 1.0 : lS + 1.0) : (uA + uB) / 2;
      wl(dA, -lMax, lMax, [{ c: (-lMax + uP) / 2, w: 1.6, leaf: -1, hinge: 1 }, { c: (uS0 + uS1) / 2, w: 2.0, leaf: -1, hinge: 1 },
        { c: (uS1 + uA) / 2, w: 1.4, leaf: -1, hinge: -1 }, { c: (uB + lMax) / 2, w: 1.4, leaf: -1, hinge: 1 }, { c: uLin, w: 1.0, leaf: -1, hinge: 1 }]);
      wd(uP, dF, dA, [{ c: dH * 0.5, w: 1.1, leaf: 1, hinge: 1 }, { c: (dH + dA) / 2, w: 1.1, leaf: 1, hinge: -1 }]);
      wd(uS0, dF, dA, []);
      wl(dH, uP, uS0, []);
      wd(uS1, dF, dA, []);
      wd(uA, dF, dA, [{ c: dH * 0.5, w: 1.0, leaf: 1, hinge: 1 }]);
      wd(uB, dF, dA, []);
      wl(dH, uA, uB, []);
      yield;
      K.rooms.bedroom(h, rect(dF, dA, -lMax, uP), doorD(dA, (-lMax + uP) / 2, -1), anchors, true);
      yield;
      roomDressing(K, h, rect(dF, dH, uP, uS0), doorU(dH * 0.5, uP, 1));
      yield;
      roomBath(K, h, rect(dH, dA, uP, uS0), doorU((dH + dA) / 2, uP, 1));
      yield;
      K.rooms.sitting(h, rect(dF, dA, uS0, uS1), doorD(dA, (uS0 + uS1) / 2, -1), anchors);
      yield;
      K.rooms.bedroom(h, rect(dF, dA, uS1, uA), doorD(dA, (uS1 + uA) / 2, -1), anchors, false);
      yield;
      roomBath(K, h, rect(dF, dH, uA, uB), doorU(dH * 0.5, uA, 1));
      yield;
      roomPantry(K, h, rect(dH, dA, uA, uB), doorD(dA, uLin, -1));                // the linen room
      yield;
      K.rooms.bedroom(h, rect(dF, dA, uB, lMax), doorD(dA, (uB + lMax) / 2, -1), anchors, false);
      // back: private study | bedroom + bath | breakfast room | bedroom + bath
      const uO = -lMax + Math.round((lMax - 4.2) * 0.52 * 10) / 10, uG0 = -4.2, uG1 = 5.0;
      const dM = dB + Math.round((dK - dB) * 0.6 * 10) / 10;
      wl(dB, -lMax, lS, [{ c: (-lMax + uO) / 2, w: 1.6, leaf: 1, hinge: 1 }, { c: (uO + uG0) / 2, w: 1.4, leaf: 1, hinge: -1 },
        { c: (uG0 + uG1) / 2, w: 1.8, leaf: 1, hinge: 1 }, { c: (uG1 + lS) / 2, w: 1.4, leaf: 1, hinge: -1 }]);
      wd(uO, dB, dK, []);
      wd(uG0, dB, dK, []);
      wd(uG1, dB, dK, []);
      wl(dM, uO, uG0, [{ c: (uO + uG0) / 2 + 1.2, w: 1.0, leaf: 1, hinge: 1 }]);
      wl(dM, uG1, lS, [{ c: (uG1 + lS) / 2 + 1.0, w: 1.0, leaf: 1, hinge: 1 }]);
      yield;
      K.rooms.study(h, rect(dB, dK, -lMax, uO), doorD(dB, (-lMax + uO) / 2, 1), anchors, true);
      yield;
      K.rooms.bedroom(h, rect(dB, dM, uO, uG0), doorD(dB, (uO + uG0) / 2, 1), anchors, false);
      yield;
      roomBath(K, h, rect(dM, dK, uO, uG0), doorD(dM, (uO + uG0) / 2 + 1.2, 1));
      yield;
      K.rooms.dining(h, rect(dB, dK, uG0, uG1), doorD(dB, (uG0 + uG1) / 2, 1), anchors);
      yield;
      K.rooms.bedroom(h, rect(dB, dM, uG1, lS), doorD(dB, (uG1 + lS) / 2, 1), anchors, false);
      yield;
      roomBath(K, h, rect(dM, dK, uG1, lS), doorD(dM, (uG1 + lS) / 2 + 1.0, 1));
      F.anchor(anchors, (dA + dB) / 2, L(-lMax + 4.5), F.faceL(s), "guard", "foldarms");
    }
    return anchors;
  }

  /* ================================================================
     THE CHAMBER FLOOR of a house of the legislature.

     It was five tiers of desks pressed against the rostrum at the far end
     of a room 30 m deep, with 13 m of bare carpet between them and the
     doors; a rostrum of white slabs; and a pink square for the seal.

     Now the room is planned by city/interior_programs.js progChamber
     (a members' lobby and two cloakrooms inside the doors, under the public
     gallery; the house floor beyond them, double height) and this draws the
     floor: six tiers of members' desks filling it to the bar, a centre aisle
     that comes down from the great door by its own steps, the rostrum
     (clerks' level, the presiding officer's desk and chair of state, the
     reredos of columns, drapery and the seal), two lecterns in the well.
     Every tier is a walk surface of the same size as its box.
     ================================================================ */
  const COL = [[0, 0], [0.31, 0], [0.31, 0.1], [0.27, 0.14], [0.29, 0.2], [0.24, 0.26], [0.24, 0.32], [0.215, 2.6], [0.2, 4.42], [0.22, 4.46], [0.2, 4.5], [0.26, 4.62], [0.3, 4.7], [0, 4.7]];
  function panelled(P, a, y0, f, len, hh, dep, wood, woodL, sgn) {
    // a carcass with a base mould, a top rail and raised fields on the face toward sgn*f
    P.box(wood, a, y0, f, len, hh, dep);
    const ff = f + sgn * (dep / 2 + 0.006), n = Math.max(1, Math.round(len / 1.1)), w = len / n;
    P.box(wood, a, y0, f + sgn * (dep / 2 + 0.012), len + 0.03, 0.1, 0.03);
    P.box(wood, a, y0 + hh - 0.07, f + sgn * (dep / 2 + 0.01), len + 0.02, 0.07, 0.024);
    for (let i = 0; i < n; i++) P.box(woodL, a - len / 2 + w * (i + 0.5), y0 + 0.17, ff, w - 0.16, hh - 0.32, 0.014);
  }
  function chamberFloor(K, h, F, P, house, HT, anchors) {
    const CV = K.CV, b = h.b, y = F.y;
    const NT = 6, RISE = 0.16, DEP = 1.3;
    const nT = Math.max(2, Math.min(NT, Math.floor((P.CR - 4.6) / DEP)));
    const R0 = P.CR - nT * DEP;
    const c = F.p(P.dRc, 0);
    const dirX = function (a) { return Math.cos(a) * F.A.tx - Math.sin(a) * F.A.nx; };
    const dirZ = function (a) { return Math.cos(a) * F.A.tz - Math.sin(a) * F.A.nz; };
    const NS = 14, dA = Math.PI / NS, aisles = [Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4];
    const carpet = house === "senate" ? CV.red : CV.green, cloth = HT.cloth;
    let nSeat = 0;
    // every member's seat, building-local, for whoever fills the house (city/transfer.js seats Congress in them)
    const seats = (b._civicSeats = []);
    for (let k = 1; k <= nT; k++) {
      const ri = R0 + (k - 1) * DEP, ro = ri + DEP, top = k * RISE, rm = (ri + ro) / 2;
      for (let s = 0; s < NS; s++) {
        const a = (s + 0.5) * dA, ux = dirX(a), uz = dirZ(a), tx = -uz, tz = ux;
        const half = ro * Math.sin(dA / 2) + 0.02;
        const cx = c.x + ux * rm, cz = c.z + uz * rm;
        const Q = pen(b, cx, y, cz, Math.atan2(-tz, tx));          // a = along the tier, f = toward the well
        Q.box(shade(carpet, k % 2 ? 1 : 0.94), 0, 0, 0, 2 * half, top, DEP);
        Q.box(C.walnut, 0, top - 0.05, DEP / 2 - 0.03, 2 * half, 0.052, 0.07);     // the nosing on its front edge
        // the walk surface: the facet exactly
        const ex = Math.abs(tx) * half + Math.abs(ux) * DEP / 2, ez = Math.abs(tz) * half + Math.abs(uz) * DEP / 2;
        const pl = { minX: h.ox + cx - ex, maxX: h.ox + cx + ex, minZ: h.oz + cz - ez, maxZ: h.oz + cz + ez, top: y + top,
          obb: { cx: h.ox + cx, cz: h.oz + cz, ux: tx, uz: tz, hl: half, hw: DEP / 2 } };
        (CBZ.platforms = CBZ.platforms || []).push(pl);
        if (b.platforms) b.platforms.push(pl);
        if (top > 0.4 && CBZ.orientedCollider) {
          const col = CBZ.orientedCollider(h.ox + cx, h.oz + cz, half, DEP / 2, Math.atan2(-tz, tx), y - 0.02, y + top);
          col.ref = null; CBZ.colliders.push(col); if (b.colliders) b.colliders.push(col);
        }
        K.CIVIC.tiers++;
        // the members' desks on this facet, facing the rostrum (none in an aisle)
        const nd = Math.max(1, Math.floor(2 * half / 1.25));
        for (let q = 0; q < nd; q++) {
          const t = -half + (q + 0.5) * 2 * half / nd, aa = a + t / rm;
          if (aisles.some(function (x) { return Math.abs(x - aa) * rm < 0.8; })) continue;
          const dxr = dirX(aa), dzr = dirZ(aa), rs = ri + 0.92, face = Math.atan2(-dxr, -dzr);
          const sx = c.x + dxr * rs, sz = c.z + dzr * rs;
          const st = memberDesk(K, F, sx, y + top, sz, face, cloth);
          K.CIVIC.seats++; nSeat++;
          seats.push({ lx: sx, lz: sz, y: y + top, face: face, cushion: 0.45, tier: k });
          if (k === 1 && (q + s) % 5 === 0)
            anchors.push({ x: st.x, y: y + top, z: st.z, face: face, lx: sx, lz: sz, kind: "clerk", pose: "sit", cushionH: 0.45, floorBelow: 0 });
        }
      }
    }
    // THE BAR: a panelled parapet round the back of the top tier, open on the axis for the centre aisle
    const rb = R0 + nT * DEP + 0.14, hT = nT * RISE, hh = hT + 1.0;
    for (let s = 0; s < NS; s++) {
      const a = (s + 0.5) * dA, ux = dirX(a), uz = dirZ(a), tx = -uz, tz = ux;
      const half = rb * Math.sin(dA / 2) + 0.03, tc = (Math.PI / 2 - a) * rb;
      const runs = Math.abs(tc) < half + 1.0 ? [[-half, Math.min(half, tc - 1.0)], [Math.max(-half, tc + 1.0), half]] : [[-half, half]];
      for (const rn of runs) {
        const len = rn[1] - rn[0];
        if (len < 0.25) continue;
        const tm = (rn[0] + rn[1]) / 2, cx = c.x + ux * rb + tx * tm, cz = c.z + uz * rb + tz * tm;
        const Q = pen(b, cx, y, cz, Math.atan2(-tz, tx));
        panelled(Q, 0, 0, 0, len, hh, 0.22, C.walnut, C.walnutL, -1);
        Q.box(C.brass, 0, hh, 0, len + 0.02, 0.05, 0.3);
        if (CBZ.orientedCollider) {
          const col = CBZ.orientedCollider(h.ox + cx, h.oz + cz, len / 2, 0.13, Math.atan2(-tz, tx), y, y + hh);
          col.ref = null; CBZ.colliders.push(col); if (b.colliders) b.colliders.push(col);
        }
      }
    }
    // the centre aisle's steps, down from the top tier to the floor behind the bar, newels either side
    {
      const dS = P.dRc - (R0 + nT * DEP) - 0.06, go = 0.34;
      for (let i = 1; i < nT; i++) {
        const top = (nT - i) * RISE, d1 = dS - (i - 1) * go + (i === 1 ? 0.3 : 0), d0 = dS - i * go;
        F.box((d0 + d1) / 2, 0, 0, top, 1.9, d1 - d0, shade(carpet, 0.94));
        F.box(d0 + 0.035, 0, top - 0.05, 0.052, 1.9, 0.07, C.walnut);
        F.walkRect(d0, d1, -0.95, 0.95, top);
        // a solid stepped balustrade down each side, a brass rail on it
        for (const s of [-1, 1]) {
          F.box(d0 + go / 2, s * 1.0, 0, top + 0.9, 0.1, go, C.walnut, { solid: true });
          F.box(d0 + go / 2, s * 1.0, top + 0.9, 0.04, 0.14, go + 0.02, C.brass);
        }
      }
      for (const s of [-1, 1]) {
        const Q = penAt(F, dS - 0.1, s * 1.08, 0, 0);
        Q.box(C.walnut, 0, 0, 0, 0.26, hh + 0.12, 0.26);
        Q.box(C.walnutL, 0, hh + 0.12, 0, 0.32, 0.05, 0.32);
        Q.ball(C.brass, 0, hh + 0.25, 0, 0.09, 0.09, 0.09, 8);
        F.solidRect(dS - 0.24, dS + 0.04, s * 1.08 - 0.14, s * 1.08 + 0.14, 0, hh + 0.3);
      }
    }
    if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    rostrum(K, h, F, P, house, HT, anchors);
    return nSeat;
  }
  function rostrum(K, h, F, P, house, HT, anchors) {
    const CV = K.CV, cloth = HT.cloth;
    const hw1 = Math.min(5.2, P.vl - 1.0), hw2 = Math.min(2.6, hw1 - 1.2);
    const dB = P.dK - 0.02, d1 = P.dRc - 0.6, d2 = dB - 1.9, fC = dB - d1;
    const b = h.b, tops = b.floorTops;
    const H2 = (tops && tops[2] != null ? tops[2] : 2 * h.fh) - F.y - 0.2;
    const RP = penAt(F, dB, 0, F.faceIn, 0);                  // a = across, f = out from the back wall
    // the clerks' level and its end steps
    RP.box(CV.marble, 0, 0, fC / 2, 2 * hw1, 0.30, fC);
    RP.box(CV.marbleD, 0, 0.25, fC + 0.02, 2 * hw1 + 0.04, 0.05, 0.05);
    F.walkRect(d1, dB, -hw1, hw1, 0.30);
    for (const s of [-1, 1]) {
      RP.box(CV.marble, s * (hw1 + 0.4), 0, fC / 2, 0.8, 0.15, fC);
      F.walkRect(d1, dB, s * hw1, s * (hw1 + 0.8), 0.15);
    }
    // the presiding officer's platform and its steps
    RP.box(CV.marbleD, 0, 0.30, 0.95, 2 * hw2, 0.30, 1.9);
    RP.box(CV.marble, 0, 0.55, 1.92, 2 * hw2 + 0.04, 0.05, 0.05);
    F.walkRect(d2, dB, -hw2, hw2, 0.60);
    for (const s of [-1, 1]) {
      RP.box(CV.marble, s * (hw2 + 0.35), 0.30, 0.95, 0.7, 0.15, 1.9);
      F.walkRect(d2, dB, s * hw2, s * (hw2 + 0.7), 0.45);
    }
    // the clerks' desk: a panelled front to the members, a marble top, a place for each clerk
    const cl = 2 * hw1 - 1.6;
    panelled(RP, 0, 0.30, fC - 0.3, cl, 0.95, 0.24, C.walnut, C.walnutL, 1);
    RP.box(0xeeeae2, 0, 1.25, fC - 0.42, cl + 0.16, 0.05, 0.62);
    F.solidRect(d1 + 0.16, d1 + 0.44, -cl / 2, cl / 2, 0.30, 1.3);
    for (let i = -2; i <= 2; i++) {
      RP.box(0x2f4a3a, i * 1.5, 1.3, fC - 0.5, 0.5, 0.006, 0.34);
      RP.bar(C.dark, i * 1.5 + 0.34, 1.3, fC - 0.3, i * 1.5 + 0.34, 1.5, fC - 0.2, 0.012, 0.012);
      const p = F.p(d1 + 1.1, i * 1.5);
      const ch = K.cvPiece("chair", h, F.y + 0.30, p.x, p.z, F.faceIn, { tone: K.CV_LEATHER, solid: true });
      if (ch && (i === -1 || i === 1)) F.seatAnchor(anchors, ch, 0, "clerk");
    }
    // the presiding officer's desk: panelled, a raised reading slope in the middle, the gavel, a lamp
    const pl2 = 2 * hw2 - 0.8;
    panelled(RP, 0, 0.60, 1.55, pl2, 1.0, 0.5, C.walnut, C.walnutL, 1);
    RP.box(C.walnutL, 0, 1.6, 1.55, pl2 + 0.14, 0.05, 0.62);
    RP.box(C.walnut, 0, 1.65, 1.5, 0.8, 0.03, 0.42, 0, -0.18);
    RP.cyl(C.walnut, 0.7, 1.65, 1.5, 0.07, 0.07, 0.03, 10);
    RP.rod(C.walnutL, 0.6, 1.71, 1.5, 0.82, 1.71, 1.5, 0.014, 6); RP.rod(C.walnutL, 0.7, 1.69, 1.44, 0.7, 1.69, 1.56, 0.03, 8);
    RP.rod(C.brass, -0.8, 1.65, 1.6, -0.8, 1.9, 1.5, 0.008, 5);
    glow(K, RP, C.lamp, 0.85, -0.8, 1.9, 1.46, 0.16, 0.025, 0.07);
    F.solidRect(d2 + 0.1, d2 + 0.6, -pl2 / 2, pl2 / 2, 0.60, 1.65);
    // the chair of state: a high buttoned back between carved posts, arms, a crest
    RP.box(C.walnut, 0, 0.60, 0.9, 0.74, 0.42, 0.66);
    RP.box(cloth, 0, 1.02, 0.92, 0.62, 0.08, 0.56);
    for (const a of [-0.36, 0.36]) {
      RP.bar(C.walnut, a, 0.6, 0.6, a, 2.36, 0.5, 0.08, 0.08);
      RP.ball(C.gilt, a, 2.42, 0.5, 0.06, 0.07, 0.06, 8);
      RP.box(C.walnut, a, 1.3, 0.86, 0.08, 0.06, 0.56);
      RP.box(cloth, a, 1.36, 0.84, 0.09, 0.03, 0.4);
      RP.bar(C.walnut, a, 1.02, 1.12, a, 1.3, 1.12, 0.06, 0.06);
    }
    RP.bar(cloth, 0, 1.1, 0.6, 0, 2.2, 0.53, 0.64, 0.1);
    for (let i = 0; i < 3; i++) for (const a of [-0.16, 0.16]) RP.box(shade(cloth, 0.7), a, 1.35 + i * 0.3, 0.655 - i * 0.019, 0.03, 0.03, 0.012);
    RP.box(C.walnut, 0, 2.2, 0.5, 0.86, 0.16, 0.1);
    RP.geo(C.gilt, gExtrude("crest", [[-0.5, 0], [0.5, 0], [0.3, 0.3], [0, 0.48], [-0.3, 0.3]], 0.06), 0, 2.36, 0.47, 0.6, 0.5, 1);
    {
      const sp = F.p(dB - 0.92, 0);
      b._civicChair = { lx: sp.x, lz: sp.z, y: F.y + 0.60, face: F.faceIn, cushion: 0.5 };
      if (CBZ.propRegisterSeat) { try { CBZ.propRegisterSeat(h.ox + sp.x, F.y + 0.60, h.oz + sp.z, F.faceIn, "chair", null, { cushion: 0.5, floorBelow: 0 }); } catch (e) {} }
      anchors.push({ x: h.ox + sp.x, y: F.y + 0.60, z: h.oz + sp.z, face: F.faceIn, lx: sp.x, lz: sp.z, kind: "boss", pose: "sit", cushionH: 0.5, floorBelow: 0 });
    }
    // THE REREDOS: a marble field behind the chair, two pairs of columns on the
    // platform's ends carrying an entablature and a pediment, drapery between
    // each pair, the seal on the field
    const HC = Math.max(3.2, Math.min(5.4, H2 - 3.4)), ky = HC / 4.7, yb = 0.60;
    const aw = hw2 + 1.75;
    RP.box(CV.marbleD, 0, 0.30, 0.07, 2 * aw + 0.5, HC + 0.30, 0.14);
    for (const s of [-1, 1]) for (const e of [0.5, 1.45]) {
      const a = s * (hw2 + e);
      // each column on its own pedestal, up from the clerks' level to the platform's height
      RP.box(CV.marble, a, 0.15, 0.55, 0.74, yb - 0.15, 0.74);
      F.solidRect(dB - 0.92, dB - 0.18, a - 0.37, a + 0.37, 0, yb + 1.2);
      RP.box(CV.marble, a, yb, 0.55, 0.7, 0.12, 0.7);
      RP.lathe(CV.marble, "col", COL, a, yb + 0.12, 0.55, 14, 1, (HC - 0.24) / 4.7);
      RP.box(CV.marble, a, yb + HC - 0.12, 0.55, 0.72, 0.12, 0.72);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++)
      RP.cyl(shade(cloth, i % 2 ? 0.82 : 1.0), s * (hw2 + 0.72 + i * 0.13), 0.30, 0.2, 0.075, 0.075, HC, 6);
    for (const s of [-1, 1]) RP.box(C.gilt, s * (hw2 + 0.98), yb + HC - 0.42, 0.24, 0.8, 0.16, 0.2);
    RP.box(CV.marble, 0, yb + HC, 0.5, 2 * aw + 0.9, 0.42, 1.0);
    RP.box(C.gilt, 0, yb + HC + 0.14, 1.004, 2 * aw + 0.5, 0.1, 0.012);
    RP.box(CV.marble, 0, yb + HC + 0.42, 0.56, 2 * aw + 1.3, 0.16, 1.16);
    if (H2 - (yb + HC + 0.58) > 1.2) {
      const W = 2 * aw + 1.3, ph = Math.min(0.2, (H2 - (yb + HC + 0.58) - 0.3) / W);
      RP.geo(CV.marble, gExtrude("pedi|" + Math.round(ph * 100), [[-0.5, 0], [0.5, 0], [0, ph]], 1), 0, yb + HC + 0.58, 0.04, W, W, 1.0);
      RP.geo(CV.marbleD, gExtrude("pedf|" + Math.round(ph * 100), [[-0.42, 0.02], [0.42, 0.02], [0, ph * 0.84]], 0.02), 0, yb + HC + 0.58, 1.045, W, W, 1);
    }
    seal(K, F, dB - 0.145, 0, yb + HC * 0.66, Math.min(0.95, hw2 * 0.4), house === "senate" ? 0x6b2428 : 0x2a4a3a, F.faceIn);
    for (const s of [-1, 1]) F.flag(dB - 0.75, s * (aw + 1.0), s < 0 ? CV.blue : (house === "senate" ? CV.red : CV.green));
    // two lecterns in the well, facing the members; the officers at the ends of the rostrum
    for (const s of [-1, 1]) lectern(K, F, d1 - 1.6, s * 2.6, F.faceIn);
    F.anchor(anchors, d1 - 0.8, hw1 + 0.2, F.faceIn, "guard", "foldarms");
    F.anchor(anchors, d1 - 0.8, -hw1 - 0.2, F.faceIn, "guard", "foldarms");
  }
  // members' pigeonholes: a walnut case of letter slots on a cupboard base
  function pigeonholes(K, R, P, len) {
    const hl = len / 2;
    P.box(C.walnut, 0, 0, 0.2, len, 0.8, 0.4);
    P.box(C.walnutL, 0, 0.8, 0.21, len + 0.04, 0.04, 0.44);
    P.box(C.walnut, 0, 0.84, 0.15, len, 1.1, 0.3);
    const nx = Math.max(3, Math.round(len / 0.3));
    for (let j = 0; j < 4; j++) for (let i = 0; i < nx; i++) {
      const a = -hl + len * (i + 0.5) / nx;
      P.box(C.dark, a, 0.88 + j * 0.26, 0.296, len / nx - 0.04, 0.21, 0.01);
      if ((i * 3 + j * 5) % 4 === 0) P.box(0xe8e2d4, a, 0.89 + j * 0.26, 0.29, len / nx - 0.1, 0.03, 0.02);
    }
    P.box(C.walnutL, 0, 1.94, 0.16, len + 0.06, 0.05, 0.34);
    solid(R, P, 0, 0.2, hl, 0.22, 0, 1.98);
  }
  /* A MEMBERS' CLOAKROOM: where a house's members leave their coats, pick up
     their papers and talk out of the public's hearing. Coats along the far
     wall, pigeonholes, a sitting group, a writing table. */
  function roomCloak(K, h, rect, door, anchors, o) {
    const R = K.cvRoom(h, rect, door); if (!R) return;
    o = o || {};
    const CV = K.CV;
    R.floor(0, R.dep, -R.half, R.half, o.carpet || CV.blue);
    R.rug(R.dep * 0.3, R.dep - 1.6, -Math.min(2.6, R.half - 1.2), Math.min(2.6, R.half - 1.2), CV.sand, CV.gold, 0.25);
    coatRail(K, R, wallPen(R, "d", R.wd, 0, -1), Math.min(2 * R.half - 1.6, 6.0));
    const sA = R.A.gapLat > 0 ? -1 : 1;                           // furnish the side away from the way in
    pigeonholes(K, R, wallPen(R, "l", -sA * R.wl, R.dep * 0.55, sA), Math.min(3.0, R.dep - 3.0));
    const cd = R.dep * 0.55;
    R.piece("sofa", cd, sA * (R.half - 1.0), R.faceL(-sA), { len: 2.2, tone: o.tone || K.CV_LEATHER, solid: true });
    R.piece("coffee", cd, sA * (R.half - 2.2), R.faceL(-sA), { len: 1.1, deep: 0.55, tone: K.CV_LEATHER });
    for (const q of [-1, 1]) R.piece("armchair", cd + q * 1.5, sA * (R.half - 3.3), R.faceL(sA), { tone: o.tone || K.CV_LEATHER, solid: true });
    const t = R.piece("table", 2.2, sA * Math.min(2.5, R.half - 1.6), R.faceIn, { len: 1.8, deep: 0.9, seats: 4, tone: K.CV_LEATHER, solid: true });
    if (t && anchors) R.seatAnchor(anchors, t, 0, "clerk");
    R.art(R.dep * 0.5, sA * R.wl, -sA, 1.8, 1.2, 2.1, 0x44523e, true);
    R.chandelier(R.dep * 0.5, 0, 1.2);
  }

  CBZ.govRooms = {
    ready: true,
    flush: flush, pen: pen, penAt: penAt, prefab: prefab, place: place, placeAt: placeAt, C: C, shade: shade,
    chandelier: chandelier, bench: bench, painting: painting, bust: bust, torchere: torchere,
    ropeSquare: ropeSquare, screening: screening, detector: detector, xray: xray, seal: seal,
    memberDesk: memberDesk, lectern: lectern, residence: residence,
    chamberFloor: chamberFloor, roomCloak: roomCloak, roomHall: roomHall,
    _kit: { glow: glow, seat: seat, solid: solid, gLathe: gLathe, gExtrude: gExtrude, gCyl: gCyl, gBox: gBox, gBall: gBall },
  };
})();
