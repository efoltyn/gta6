/* ============================================================
   city/gov_rooms.js — THE SEATS OF POWER, INSIDE.

   The civic programs (city/interior_programs.js: the Capitol, its two
   chambers, City Hall, the Governor's house) planned their floors but
   furnished them out of boxes: a chandelier was a gold plate with a white
   box under it, the public sat on
   park benches indoors, the Senate's seal was a pink square, a member's
   desk a brown block with a lid, a bust three cubes, a metal detector two
   posts and a lintel. And two plans could not exist: half of each chamber
   was bare carpet with the desks crammed against the rostrum, and the
   Governor's house was four 250 m2 rooms with no kitchen and no bathroom.

   This file is what those programs draw now:
     PICTURES five sitters and three views on one sheet (CBZ.cityPictures)
     PIECES   chandelier, hall bench, bust, torchere, rope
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
  /* THE COLOURS OF THIS PALETTE ARE THE ONES MEANT. The renderer takes a hex for light: walnut came out as pine, oxblood leather as
     pink, brass as cream, beside walls and rugs that are as they are written (city/fitout_rooms.js). What a finished floor is
     furnished with is turned the same way (CBZ.furnishSeen has it for the bought furniture); whoever else draws with this pen in a
     light of his own (city/presidency.js) gives the light he wants, as before. */
  const FINISHED = new WeakSet(), LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  let _mat = null;
  function mat() { return _mat || (_mat = new T.MeshLambertMaterial({ vertexColors: true })); }
  function bucket(b) {
    let k = OPEN.get(b);
    if (!k) { k = { p: new Float32Array(9216), n: new Float32Array(9216), c: new Float32Array(9216), at: 0, r: [], inst: Object.create(null), seen: FINISHED.has(b) }; OPEN.set(b, k); }
    return k;
  }
  function toGeo(k) {
    if (CBZ.facadeOpenings) { const L = []; for (let i = 0; i < k.r.length; i += 3) L.push(k.p, k.n, k.r[i], k.r[i + 1], k.r[i + 2]); CBZ.facadeOpenings.apart(L, true); }      // (no part's face in the plane of another's)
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
    const tmp = {}; FINISHED.add(tmp);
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
    const q = _nm.elements, R = (hex >> 16) & 255, G = (hex >> 8) & 255, B0 = hex & 255, r = k.seen ? LIN[R] : R / 255, g = k.seen ? LIN[G] : G / 255, b = k.seen ? LIN[B0] : B0 / 255;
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
    k.r.push(k.at / 3, o / 3, hex); k.at = o;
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
    white: 0xf4f2ec, chrome: 0xc8ced4, water: 0x9fc6d6,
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

  /* THE PICTURES THAT HANG IN THE SEATS OF GOVERNMENT, on one small sheet: five sitters and three views. A sitter is not a shape in
     a colour: his head is a surface (skull, brow, sockets, nose, lips, chin) lit by one window from the left and painted in flesh,
     hair and whiskers over it, his coat and linen round his neck; a view has its own light and weather. The sheet is painted the
     first time a storey with a picture on it is fitted out, a picture at a time (sheet() yields between them), and there is one. */
  const PIC = { w: 192, h: 256, cols: 4, rows: 2, faces: [0, 1, 2, 3, 4], views: [5, 6, 7] };
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, step01 = function (a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, bell = function (x, y, sx, sy) { const a = x / sx, b = y / sy, q = a * a + b * b; return q > 9 ? 0 : Math.exp(-q * 0.5); };
  const grain = function (x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = function (x, y) { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (grain(i, j) * (1 - a) + grain(i + 1, j) * a) * (1 - b) + (grain(i, j + 1) * (1 - a) + grain(i + 1, j + 1) * a) * b; };
  const cloud = function (x, y) { return noise(x, y) * 0.5 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.27 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.15 + noise(x * 8.9, y * 8.9) * 0.08; };
  const lin3 = function (h) { return [16, 8, 0].map(function (s) { return Math.pow(((h >> s) & 255) / 255, 2.2); }); };
  const SITTERS = [
    { skin: 0xd9a98a, hair: 0xcfc8bc, hairline: 0.074, recede: 0.02, whisk: 1, age: 1, turn: 0.30, ground: ["#4a3a28", "#17110c"], coat: "#1b1a1d", dress: "stock", bob: 0, brow: 0xb8ae9e, iris: 0x566068, broad: 1.03 },
    { skin: 0x7c4f36, hair: 0x1c1816, hairline: 0.060, recede: 0.008, age: 0.5, turn: 0.24, ground: ["#55606a", "#1a1f26"], coat: "#1f2a40", dress: "tie", tie: "#7a2430", brow: 0x1a1412, iris: 0x2a180e, full: 1, broad: 1.01 },
    { skin: 0xe4b799, hair: 0x6a3a20, hairline: 0.057, recede: 0, woman: 1, turn: 0.32, ground: ["#5a5138", "#1c1a12"], coat: "#23402f", dress: "gown", brow: 0x5a3420, iris: 0x566050, updo: 1 },
    { skin: 0xcf9a78, hair: 0x33241a, hairline: 0.062, recede: 0.012, beard: 1, age: 0.6, turn: 0.28, ground: ["#3c4434", "#12140f"], coat: "#33261c", dress: "bow", brow: 0x2c1e15, iris: 0x3c2a1a, broad: 0.97 },
    { skin: 0xbd8a66, hair: 0x181315, hairline: 0.056, recede: 0, woman: 1, turn: 0.22, ground: ["#5d5348", "#201a16"], coat: "#33363e", dress: "blazer", brow: 0x1d1614, iris: 0x2c1a10, bob: 1 },
  ];
  /* THE HEAD AND NECK OF ONE OF THEM into an ImageData of W x H, clear round them. In metres about the point between his eyes, y up.
     First the face as a height over the picture (Z), then every pixel: neck, face, ear, hair, each lit by its own lie, the hair
     laid over the skin as far as it covers it. He sits turned T to the window and looks at you. */
  function* headOf(im, W, H, S) {
    const D = im.data, m = H / 0.52, px = 1 / m, X0 = W * 0.515, Y0 = H * 0.415, T = S.turn, WO = S.woman ? 1 : 0, age = S.age || 0, a = (WO ? 0.0715 : 0.077) * (S.broad || 1), up = 0.116, dn = WO ? 0.113 : 0.120, Z = new Float32Array(W * H);
    const skin = lin3(S.skin), hairC = lin3(S.hair), browC = lin3(S.brow), iris = lin3(S.iris), big = S.updo ? 0.012 : S.bob ? 0.017 : 0.006, high = S.updo ? 0.030 : S.bob ? 0.016 : S.full ? 0.010 : 0.013;
    const dome = function (t, p, q) { return t >= 1 ? 0 : t <= 0 ? 1 : Math.pow(1 - Math.pow(t, p), q); };
    const wide = function (y) { return a * (y > 0.03 ? dome((y - 0.03) / (up - 0.03), 2.25, 0.47) : dome((0.03 - y) / (dn + 0.03), WO ? 2.7 : 3.3, WO ? 0.60 : 0.56)); };
    const hairW = function (y) { return y > 0.03 ? (a + big) * dome((y - 0.03) / (up + high - 0.03), 2.25, 0.47) : S.bob ? a + big + 0.006 * step01(0.02, -0.09, y) - 0.012 * step01(-0.10, -0.135, y) : y > 0 ? a + big : wide(y) + big * step01(-0.055, 0, y); };
    const beardW = function (y) { return (a + 0.002) * dome((-y - 0.02) / 0.128, 2.5, 0.60); };
    for (let j = 0; j < H; j++) {
      const y = (Y0 - j - 0.5) * px, w = wide(y); if (w <= 0) continue; if (j % 24 === 23) yield;
      for (let k = 0, i = j * W; k < W; k++, i++) {
        const x = (k + 0.5 - X0) * px; if (Math.abs(x) >= w) continue;
        const s = x / w, az = Math.asin(s) + T, X = a * Math.sin(az), A = Math.abs(X); let h = 0.088 * Math.sqrt(w / a) * Math.sqrt(1 - s * s);
        if (Math.cos(az) > 0) {
          const nh = y < 0.016 && y > -0.058 ? step01(0.016, -0.040, y) * (1 - step01(-0.0465, -0.0545, y)) : 0, nX = X + T * 0.016 * nh, nr = 0.0055 + 0.0062 * step01(0.005, -0.044, y);
          h += (WO ? 0.0180 : 0.0215) * nh * Math.exp(-0.5 * (nX / nr) * (nX / nr)) + 0.003 * bell(nX, y - 0.006, 0.006, 0.012) + (S.full ? 0.0074 : 0.0056) * bell(Math.abs(nX) - 0.0132, y + 0.0440, 0.0046, 0.0050);      // the nose, its bridge, its wings
          h += (WO ? 0.0020 : 0.0046) * bell(A - 0.03, y - 0.0200, 0.018, 0.0062) - 0.0094 * bell(A - 0.0320, y - 0.003, 0.0155, 0.0098) + 0.0054 * bell(A - 0.0320, y, 0.0118, 0.0070);      // the brow, the socket, the ball in it
          h += 0.0060 * bell(A - 0.047, y + 0.022, 0.017, 0.014) - (0.0012 + 0.0026 * age) * bell(A - 0.0285 - (-0.05 - y) * 0.28, y + 0.056, 0.0044, 0.016) - (WO ? 0.0026 : 0.0042) * bell(A - 0.052, y + 0.062, 0.014, 0.02);      // the cheekbone, the fold by the mouth, the hollow
          h += 0.0042 * bell(X, y + 0.0660 - (A < 0.012 ? 0.0015 * Math.cos(X * 260) : 0), 0.016, 0.0042) + 0.0052 * bell(X, y + 0.0768, 0.014, 0.0048) - 0.0042 * bell(X, y + 0.0708, 0.021, 0.0016) - 0.0034 * bell(X, y + 0.0876, 0.017, 0.0042) + 0.0064 * bell(X, y + 0.1035, 0.015, 0.0105) - 0.0016 * bell(X, y + 0.058, 0.0035, 0.006);      // the lips, the chin
          if (age && y > 0.03 && A < 0.045) h -= age * 0.0010 * (bell(0, y - 0.041, 1, 0.0016) + bell(0, y - 0.051 - 20 * X * X * 0.05, 1, 0.0016)); h += age * 0.0017 * bell(A - 0.031, y + 0.0135, 0.012, 0.0022);      // what the years drew
        }
        Z[i] = h;
      }
    }
    yield;
    const light = function (nx, ny, nz) { return clamp((nx * -0.56 + ny * 0.52 + nz * 0.645 + 0.10) / 1.10, 0, 1); }, out = [0, 0, 0], lay = function (c, r, g, b) { out[0] += (r - out[0]) * c; out[1] += (g - out[1]) * c; out[2] += (b - out[2]) * c; }, LID = 0.0147;
    for (let j = 0; j < H; j++) {
      if (j % 16 === 15) yield; const y = (Y0 - j - 0.5) * px, w = wide(y), hw = hairW(y), bw = S.beard && y < 0.01 ? beardW(y) : 0;
      for (let k = 0, i = j * W; k < W; k++, i++) {
        const x = (k + 0.5 - X0) * px, o = i * 4, tone = 0.94 + 0.12 * noise(k * 0.5 * 192 / W + 31, j * 0.33 * 192 / W); let al = 0; D[o + 3] = 0; if (Math.abs(x) > 0.13) continue;
        const flesh = function (c, r, g, b, d, sh, shine, nx, ny, nz) {      // flesh in the light of the window, and the little that comes back off the room
          const hz = Math.max(0, (nx * -0.56 + ny * 0.52 + nz * 1.645) * 0.5505), sp = Math.pow(hz, 24) * shine * sh, K = d * sh, am = 0.155 * (0.5 + 0.5 * sh) + 0.075 * step01(0.55, 0.95, nx) * sh;
          lay(c, r * (K * 1.07 + am * 1.10) * tone + sp, g * (K * 0.97 + am * 0.92) * tone + sp * 0.92, b * (K * 0.84 + am * 0.90) * tone + sp * 0.78);
        };
        // the neck
        const nw = S.dress === "gown" ? 0.043 + 0.085 * step01(-0.150, -0.235, y) : (WO ? 0.044 : 0.056) + 0.02 * step01(-0.13, -0.19, y), xn = x + 0.004;
        if (y < -0.04 && y > (S.dress === "gown" ? -0.27 : -0.205) && Math.abs(xn) < nw + px) {
          const s = clamp(xn / nw, -0.99, 0.99), q = s * (S.dress === "gown" ? 1 - 0.6 * step01(-0.15, -0.21, y) : 1), nz = Math.sqrt(1 - q * q), sh = (0.34 + 0.60 * step01(-0.128, -0.178, y + 0.05 * (x + 0.02))) * (1 - 0.16 * bell(xn - 0.016 - (y + 0.15) * 0.35, 0, 0.005, 1)) * (1 - 0.20 * bell(Math.abs(xn) - 0.030, y + 0.183 + Math.abs(xn) * 0.1, 0.022, 0.0032));
          al = clamp((nw - Math.abs(xn)) * m + 0.5, 0, 1); flesh(1, skin[0], skin[1], skin[2], light(q, -0.1, nz), sh, 0.02, q, 0, nz);
        }
        const inFace = w > 0 && Math.abs(x) < w + px ? clamp((w - Math.abs(x)) * m + 0.5, 0, 1) : 0, s1 = w > 0 ? clamp(x / w, -0.999, 0.999) : 0, az = Math.asin(s1) + T, X = a * Math.sin(az), A = Math.abs(X);
        // his hair, as the eye sees it from here: in front of the face as far as `cover`, behind the face round it
        const sH = hw > 0 ? clamp(x / hw, -0.999, 0.999) : 0, hairLit = function (c, flow, nx, ny, sheen) {
          const nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny)), d = light(nx, ny, nz), st = noise(flow, (S.full && sheen ? x * 90 : y * 34) + 5) * 0.6 + noise(flow * 2.3 + 9, y * 50) * 0.4, q = 0.48 + 0.95 * st, lk = 0.17 + 1.02 * d, b = Math.exp(-0.5 * Math.pow((ny * 0.72 - nx * 0.5 - 0.50) / 0.17, 2)) * sheen * (0.25 + st);
          lay(c, hairC[0] * q * lk * 1.05 + b * (hairC[0] * 0.5 + 0.030), hairC[1] * q * lk * 0.98 + b * (hairC[1] * 0.5 + 0.028), hairC[2] * q * lk * 0.90 + b * (hairC[2] * 0.5 + 0.025));
        }, azH = Math.asin(sH) + T, combed = S.bob ? azH * 52 + y * 30 : S.updo ? y * 380 - Math.abs(azH - 0.1) * 60 : S.full ? x * 560 + noise(y * 500, x * 500) * 6 : (azH > -0.18 ? 1 : -1) * (azH * 26 - y * 210), ht = y > 0.03 ? (y - 0.03) / (up + high - 0.03) : 0;
        const hairOut = hw > 0 && Math.abs(x) < hw + px && (S.bob ? y > -0.128 - 0.006 * Math.cos(x * 40) : y > (S.whisk ? -0.066 : -0.035)) ? clamp((hw - Math.abs(x)) * m * 0.6 + 0.35, 0, 1) * (S.bob ? Math.max(step01(-0.078, -0.052, y), step01(0.048, 0.056, Math.abs(x) + 0.07 * (-0.07 - y) - 0.02 * (-0.07 - y) * 6)) : S.whisk ? step01(-0.066, -0.05, y) : step01(-0.035, -0.008, y)) : 0;
        if (S.updo) { const ux = (x - 0.006) / 0.040, uy = (y - 0.132) / 0.027, ur = ux * ux + uy * uy; if (ur < 1) { const c = clamp((1 - ur) * 6, 0, 1); if (c > al) al = c; hairLit(c, Math.atan2(uy, ux) * 9 + ur * 26, ux * 0.9, uy * 0.85, 0.9); } }      // her hair put up
        if (hairOut > 0) { if (hairOut > al) al = hairOut; hairLit(hairOut, combed, sH, ht * 0.9, S.full ? 0.35 : 1); }
        // how far it lies over the face: over the brow, down the temples
        let cover = 0; if (inFace > 0 && hairOut > 0) {
          const q = Math.abs(az), wisp = (WO ? 0.0012 : S.full ? 0.0022 : 0.0050) * (noise(az * 30, 3) - 0.5) + 0.002 * (noise(az * 90, y * 60) - 0.5), soft = S.full ? 0.0045 : 0.0070;
          const hl = S.bob ? 0.088 - 0.95 * Math.abs(X + 0.022) : S.updo ? 0.0700 - 5.5 * X * X : S.hairline + S.recede * step01(0.12, 0.6, q) * (1 - step01(0.8, 1.05, q)), side = (S.bob ? 0.86 : S.updo ? 1.0 : 1.05) + wisp * 6, low = S.bob ? -0.3 : S.updo ? -0.012 : S.whisk ? -0.056 : -0.022;
          cover = hairOut * Math.max(step01(hl + wisp - soft, hl + wisp + soft, y), step01(side - 0.10, side + 0.08, q + (S.bob ? 0.6 * y : 3.2 * Math.max(0, y - 0.015))) * step01(low - 0.008, low + 0.010, y));
        }
        if (inFace > 0) {
          if (inFace > al) al = inFace;
          const at = function (q) { return q >= 0 && q < Z.length && Z[q] > 0 ? Z[q] : Z[i]; }; let gx = (at(i + 1) - at(i - 1)) * m * 0.5, gy = (at(i - W) - at(i + W)) * m * 0.5; if (!(Z[i] > 0)) { gx = -x * 30; gy = -y * 18; }
          const l = 1 / Math.sqrt(gx * gx + gy * gy + 1), nx = -gx * l, ny = -gy * l, nz = l, d = light(nx, ny, nz); let r = skin[0], g = skin[1], b = skin[2], sh = 1, shine = 0.055, E0 = 0, E1 = 0, E2 = 0, open = 0;
          const rose = 0.55 * bell(A - 0.043, y + 0.032, 0.017, 0.014) + 0.45 * bell(X, y + 0.042, 0.013, 0.01); g *= 1 - 0.20 * rose; b *= 1 - 0.24 * rose;
          sh *= 1 - 0.32 * bell(A - 0.0320, y - 0.0065, 0.014, 0.006) - 0.24 * bell(A - 0.0195, y - 0.004, 0.005, 0.008) - 0.18 * (age || 0.3) * bell(A - 0.030, y + 0.0105, 0.012, 0.0035);      // the sockets
          sh *= 1 - 0.36 * bell(X - 0.0150, y + 0.03, 0.0055, 0.016) - 0.26 * bell(X - 0.003, y + 0.0575, 0.0095, 0.0030) - 0.20 * bell(X, y + 0.0866, 0.015, 0.0036); sh *= 1 - 0.55 * bell(Math.abs(X + T * 0.016) - 0.0070, y + 0.0518, 0.0027, 0.0014);      // what the nose and the lip throw; the nostrils
          if (!WO && !S.beard) { const q = 0.16 * step01(-0.045, -0.07, y); r *= 1 - q; g *= 1 - q * 0.8; b *= 1 - q * 0.5; }
          const ml = -0.0708 + 0.0014 * step01(0.008, 0.022, A) * (age > 0.8 ? -1 : 1) - 0.0008 * Math.cos(X * 300), lw = WO ? 0.0225 : 0.0235;
          if (A < lw + 0.003 && y < -0.055 && y > -0.09) {
            const fu = Math.sqrt(Math.max(0, 1 - (X / lw) * (X / lw))), uh = (S.full || WO ? 0.0075 : 0.0054) * fu * (1 - 0.22 * bell(X, 0, 0.0035, 1)), lh = (S.full ? 0.0098 : WO ? 0.0092 : 0.0072) * fu, q = A < lw ? (y > ml ? step01(uh + 0.0012, uh - 0.0012, y - ml) : step01(lh + 0.0014, lh - 0.0014, ml - y)) * (WO ? 0.85 : 0.6) : 0;
            r *= 1 - 0.14 * q; g *= 1 - 0.52 * q; b *= 1 - 0.52 * q; if (y > ml) sh *= 1 - 0.24 * q; else shine += 0.10 * q; sh *= 1 - 0.70 * Math.exp(-0.5 * Math.pow((y - ml) / 0.00115, 2)) * step01(lw + 0.003, lw - 0.004, A);
          }
          // the eyes: the white in the lid's shadow, the iris turned to you, a spark of the window in it
          const ex = A - 0.0320;
          if (Math.abs(ex) < LID && Math.abs(y) < 0.02) {
            const ew = 1 - (ex / LID) * (ex / LID), lu = 0.0064 * Math.pow(ew, 0.62) + 0.0005, ll = -0.0044 * Math.pow(ew, 0.8) + 0.0004; open = step01(-0.0007, 0.0007, lu - y) * step01(-0.0007, 0.0007, y - ll);
            const lash = Math.exp(-0.5 * Math.pow((y - lu) / 0.00105, 2)) * step01(0, 0.25, ew + 0.12), q = 1 - 0.8 * lash;
            if (open > 0) { const gz = X - (X < 0 ? -0.0320 : 0.0320) - 0.0020 * (T / 0.3), gy2 = y - 0.0010, gr = Math.sqrt(gz * gz + gy2 * gy2), li = step01(0.0069, 0.0058, gr), pu = 1 - 0.93 * step01(0.0032, 0.0021, gr), ls = 0.48 + 0.52 * step01(0.0002, 0.0044, lu - y), W0 = (0.27 + 0.20 * skin[0]) * ls, ir = 1.15 * ls * (1 - 0.6 * step01(0.0042, 0.0064, gr)) * (0.75 + 0.6 * step01(0, 0.004, -gy2)), sk = 0.7 * bell(gz + 0.0021, gy2 - 0.0021, 0.0009, 0.0009), e = open * q * (0.42 + 0.68 * d);
              E0 = ((W0 * (1 - li) + iris[0] * ir * li) * pu + sk) * e; E1 = ((W0 * 0.91 * (1 - li) + iris[1] * ir * li) * pu + sk * 0.96) * e; E2 = ((W0 * 0.82 * (1 - li) + iris[2] * ir * li) * pu + sk * 0.9) * e; }
            sh *= (1 - (WO ? 0.88 : 0.72) * lash) * (1 - 0.34 * Math.exp(-0.5 * Math.pow((y - lu - 0.0042 + age * 0.0012) / 0.0011, 2)) * ew) * (1 - 0.28 * Math.exp(-0.5 * Math.pow((y - ll) / 0.0008, 2)) * ew);
          }
          const bx = (A - 0.0125) / 0.037; if (bx > -0.05 && bx < 1 && y > 0.008 && y < 0.04) { const by = y - (WO ? 0.0225 : 0.0192) - 0.0052 * Math.sin(clamp(bx, 0, 1) * 2.3), bt = (WO ? 0.0019 : 0.0031) * (1 - 0.55 * clamp(bx, 0, 1)), q = Math.exp(-0.5 * (by / bt) * (by / bt)) * (0.66 + 0.34 * noise(A * 1500 + y * 700, y * 420)) * step01(-0.05, 0.10, bx) * step01(1.0, 0.8, bx) * 0.88; r += (browC[0] - r) * q; g += (browC[1] - g) * q; b += (browC[2] - b) * q; shine *= 1 - q; }
          const u = 1 - open, c = inFace * (1 - cover); sh *= 1 - 0.30 * step01(0, 0.5, cover); flesh(c, r * u, g * u, b * u, d, sh, shine * u, nx, ny, nz); out[0] += E0 * c; out[1] += E1 * c; out[2] += E2 * c;
        }
        // the ear on the side he shows, its rim and its hollow
        if (!S.bob && y < 0.03 && y > -0.045) { const ex = (x - a * 0.985) / 0.0108 - (y + 0.005) * 9, ey = (y + 0.006) / 0.0275, er = ex * ex + ey * ey; if (er < 1.2 && ex > -0.95) { const c = clamp((1 - er) * 5, 0, 1); if (c > al) al = c; const hol = bell(ex + 0.10, ey - 0.12, 0.36, 0.42); flesh(c, skin[0] * 1.02, skin[1] * 0.80, skin[2] * 0.74, 0.34 + 0.20 * ey - 0.1 * ex, (1 - 0.62 * hol) * (0.72 + 0.28 * step01(0.35, 0.8, er)), 0.01, 0.4, 0, 0.9); } }
        if (bw > 0 && Math.abs(x) < bw + px) {
          const s = clamp(x / bw, -0.999, 0.999), q = Math.asin(s) + T, BX = a * Math.sin(q), BA = Math.abs(BX), wisp = 0.008 * (noise(BX * 700, y * 90) - 0.5), top = -0.0475 + 0.052 * step01(0.028, 0.070, BA) - 0.012 * bell(BA - 0.034, 0, 0.011, 1) + wisp, mouth = Math.max(step01(0.35, 0.7, bell(BX, y + 0.0745, 0.0150, 0.0042)), 0.5 * bell(BX, y + 0.0860, 0.006, 0.0032)), c = clamp((bw - Math.abs(x)) * m * 0.4 + 0.3, 0, 1) * step01(top + 0.006, top - 0.006, y) * (1 - mouth);
          if (c > 0) { if (c > al) al = c; hairLit(c, q * 42 + noise(q * 9, y * 60) * 4, s * 0.95, -0.25 + 9 * (y + 0.07) * 0.3 + 0.35 * bell(BX, y + 0.056, 0.03, 0.007), 0.5); const t = 1 - 0.45 * bell(BX, y + 0.0655, 0.02, 0.0028) * c; out[0] *= t; out[1] *= t; out[2] *= t; }
        }
        if (al > 0) { for (let n = 0; n < 3; n++) D[o + n] = 255 * Math.pow(clamp(out[n], 0, 1), 1 / 2.2); D[o + 3] = 255 * al; } out[0] = out[1] = out[2] = 0;
      }
    }
  }
  const poly = function (c, col, P) { c.fillStyle = col; c.beginPath(); P.forEach(function (q, i) { if (!i) c.moveTo(q[0], q[1]); else if (q.length === 4) c.quadraticCurveTo(q[0], q[1], q[2], q[3]); else c.lineTo(q[0], q[1]); }); c.closePath(); c.fill(); };
  const fade = function (c, x0, y0, x1, y1, L) { const g = c.createLinearGradient(x0, y0, x1, y1); L.forEach(function (q) { g.addColorStop(q[0], q[1]); }); return g; };
function strokes(c, n, x0, x1, y0, y1, len, wid, cols, al, k0) { c.lineCap = "round"; for (let i = 0; i < n; i++) { const r = function (q) { return grain(i * 7 + q, k0); }, x = x0 + r(3) * (x1 - x0), y = y0 + r(4) * (y1 - y0), A = -0.7 + r(7) * 0.9, L = len * (0.4 + r(5)); c.globalAlpha = al * (0.4 + 0.6 * r(1)); c.strokeStyle = cols[(r(2) * cols.length) | 0]; c.lineWidth = wid * (0.5 + r(6)); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(A) * L, y + Math.sin(A) * L); c.stroke(); } c.globalAlpha = 1; }
  // one sitter in a cell 192 x 256: the ground behind him and his coat; his head and neck come next, then dressOf
  function sitterIn(c, S, n) {
    const g = c.createRadialGradient(128, 92, 12, 100, 120, 190); g.addColorStop(0, S.ground[0]); g.addColorStop(0.55, S.ground[0]); g.addColorStop(1, S.ground[1]); c.fillStyle = g; c.fillRect(0, 0, 192, 256); c.fillStyle = fade(c, 0, 0, 192, 0, [[0, "rgba(0,0,0,.42)"], [0.5, "rgba(0,0,0,.05)"], [1, "rgba(0,0,0,.12)"]]); c.fillRect(0, 0, 192, 256);
    strokes(c, 190, -10, 192, 0, 262, 20, 3.4, [S.ground[0], S.ground[1], "#8a7a60"], 0.11, n * 31);
    const X = 98, Y = 106, M = 256 / 0.52, up = S.woman ? 0.013 : 0, at = function (x, y) { return [X + x * M, Y - (y + up) * M]; }, q = function (x1, y1, x, y) { return [X + x1 * M, Y - (y1 + up) * M, X + x * M, Y - (y + up) * M]; };      // (her neck is the shorter)
    const W = S.woman;
    // the back of the collar and the far shoulder first, then the coat over both, lit from the left
    const body = W ? [at(-0.045, -0.150), q(-0.075, -0.176, -0.118, -0.186), q(-0.165, -0.20, -0.178, -0.33), at(0.185, -0.33), q(0.168, -0.20, 0.128, -0.188), q(0.08, -0.178, 0.05, -0.152)] : [at(-0.058, -0.138), q(-0.085, -0.162, -0.135, -0.178), q(-0.19, -0.20, -0.20, -0.33), at(0.205, -0.33), q(0.19, -0.20, 0.145, -0.18), q(0.09, -0.164, 0.064, -0.14)];
        poly(c, S.coat, body); c.save(); c.globalAlpha = 1;
    poly(c, fade(c, 10, 190, 190, 215, [[0, "rgba(255,236,204,.20)"], [0.3, "rgba(255,236,204,.07)"], [0.55, "rgba(0,0,0,.18)"], [1, "rgba(0,0,0,.55)"]]), body); poly(c, fade(c, 0, 190, 0, 256, [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.42)"]]), body); c.restore();
    return { X: X, at: at, q: q };
  }
  // what lies over his neck: linen, tie, lapels; hers: the edge of a gown and pearls, or a blouse
  function dressOf(c, S, n, F) {
    const at = F.at, q = F.q, LN = "#e9e2d2", LS = "#a79f90", fold = function (P, w, al, col) { c.strokeStyle = col || "rgba(0,0,0," + al + ")"; c.lineWidth = w; c.lineCap = "round"; c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) { if (P[i].length === 4) c.quadraticCurveTo(P[i][0], P[i][1], P[i][2], P[i][3]); else c.lineTo(P[i][0], P[i][1]); } c.stroke(); };
    const lapel = function (deep, wide, notch) {
      for (const s of [-1, 1]) { const e = s < 0 ? 0 : 0.006, P = [at(s * 0.052 + e, -0.142), q(s * 0.07, -0.16, s * 0.088 + e, -0.178), at(s * wide + e, notch ? -0.212 : -0.226), at(s * (wide - 0.016) + e, notch ? -0.222 : -0.235), at(s * (wide + 0.004) + e, notch ? -0.236 : -0.245), at(e + s * 0.004, deep), at(s * 0.03 + e, -0.186)];
        poly(c, S.coat, P); poly(c, s < 0 ? "rgba(255,238,210,.13)" : "rgba(0,0,0,.20)", P); fold([at(s * (wide + 0.004) + e, notch ? -0.236 : -0.245), at(e + s * 0.004, deep)], 1.6, 0.5); fold([at(s * 0.052 + e, -0.142), q(s * 0.07, -0.16, s * 0.088 + e, -0.178), at(s * wide + e, -0.212)], 1.1, 0.4); if (s < 0) fold([at(-wide + 0.002, -0.240), at(-0.003, deep + 0.004)], 0.8, 0, "rgba(255,240,214,.22)"); }
    };
    if (S.dress === "stock" || S.dress === "bow" || S.dress === "tie") {
      const shirt = [at(-0.05, -0.142), at(-0.034, -0.20), at(-0.012, -0.30), at(0.02, -0.30), at(0.044, -0.20), at(0.056, -0.144), q(0.004, -0.19, -0.05, -0.142)]; poly(c, fade(c, F.X - 26, 0, F.X + 30, 0, [[0, LN], [0.5, "#cfc7b6"], [1, "#7d766a"]]), shirt);
      if (S.dress === "stock") { const P = [at(-0.052, -0.118), q(0, -0.150, 0.058, -0.120), at(0.056, -0.158), q(0.004, -0.186, -0.049, -0.156)]; poly(c, fade(c, F.X - 26, 0, F.X + 30, 0, [[0, "#f2ecdd"], [0.45, "#d8d0bf"], [1, "#847c6f"]]), P); for (const t of [-0.131, -0.143]) fold([at(-0.05, t), q(0, t - 0.03, 0.055, t - 0.002)], 1, 0.22);
        for (const s of [-1, 1]) poly(c, s < 0 ? LN : "#b9b1a1", [at(0.003, -0.168), q(s * 0.03, -0.158, s * 0.036 + 0.003, -0.172), q(s * 0.03, -0.196, 0.003 + s * 0.002, -0.180)]); poly(c, "#ddd5c4", [at(-0.006, -0.176), at(0.012, -0.176), at(0.022, -0.232), at(-0.012, -0.236)]); fold([at(0.004, -0.18), at(0.006, -0.23)], 1, 0.3); lapel(-0.30, 0.092, false); }
      else { for (const s of [-1, 1]) { const P = [at(0.004, -0.166), at(s * 0.05 + 0.003, -0.128), at(s * 0.058 + 0.003, -0.152), at(s * 0.03 + 0.003, -0.192)]; poly(c, s < 0 ? "#f1ecdf" : "#a8a193", P); fold([P[3], P[0]], 0.9, 0.35); }
        if (S.dress === "tie") { poly(c, S.tie, [at(-0.009, -0.166), at(0.017, -0.166), at(0.012, -0.184), at(-0.004, -0.184)]); poly(c, S.tie, [at(-0.004, -0.184), at(0.012, -0.184), at(0.022, -0.30), at(-0.014, -0.30)]); poly(c, "rgba(0,0,0,.34)", [at(0.005, -0.166), at(0.017, -0.166), at(0.012, -0.184), at(0.022, -0.30), at(0.006, -0.30)]); fold([at(-0.006, -0.185), at(0.013, -0.185)], 1.2, 0.5); for (let i = 0; i < 6; i++) fold([at(-0.011, -0.20 - i * 0.018), at(0.016, -0.192 - i * 0.018)], 1.1, 0, "rgba(232,214,190,.30)"); lapel(-0.30, 0.088, true); }
        else { for (const s of [-1, 1]) { const P = [at(0.004, -0.172), q(s * 0.026 + 0.004, -0.152, s * 0.048 + 0.004, -0.158), at(s * 0.048 + 0.004, -0.190), q(s * 0.024 + 0.004, -0.194, 0.004, -0.178)]; poly(c, s < 0 ? "#2a2022" : "#141012", P); fold([at(s * 0.012 + 0.004, -0.173), at(s * 0.034 + 0.004, -0.170)], 0.9, 0, "rgba(255,240,220,.20)"); } poly(c, "#1c1517", [at(-0.004, -0.166), at(0.012, -0.166), at(0.011, -0.185), at(-0.003, -0.185)]); lapel(-0.30, 0.090, false); }
      }
    } else if (S.dress === "gown") {
      // bare to the collarbones, the lace along the edge, a string of pearls
      const G = [at(-0.185, -0.34), q(-0.17, -0.205, -0.125, -0.190), at(-0.100, -0.186), q(-0.06, -0.275, 0.004, -0.262), q(0.07, -0.272, 0.108, -0.186), at(0.135, -0.192), q(0.175, -0.205, 0.19, -0.34)]; poly(c, S.coat, G); poly(c, fade(c, 10, 190, 190, 215, [[0, "rgba(255,236,204,.20)"], [0.3, "rgba(255,236,204,.07)"], [0.55, "rgba(0,0,0,.18)"], [1, "rgba(0,0,0,.55)"]]), G);
      for (let i = 0; i < 30; i++) { const t = i / 29, x = -0.100 + 0.208 * t, y = -0.187 - 0.072 * Math.pow(Math.sin(t * Math.PI), 0.8), p = at(x, y); c.fillStyle = t < 0.5 ? "rgba(236,228,208,.9)" : "rgba(168,158,138,.9)"; c.beginPath(); c.ellipse(p[0], p[1], 4.2, 3.2, t * 2 - 1, 0, 7); c.fill(); c.fillStyle = "rgba(60,50,36,.35)"; c.beginPath(); c.ellipse(p[0] + 0.6, p[1] + 1.6, 1.6, 1.0, 0, 0, 7); c.fill(); }
      for (let i = 0; i < 19; i++) { const t = i / 18, p = at(-0.047 + 0.098 * t, -0.153 - 0.030 * Math.sin(t * Math.PI)); c.fillStyle = t < 0.55 ? "#e9dfcc" : "#a2988a"; c.beginPath(); c.arc(p[0], p[1], 2.3, 0, 7); c.fill(); c.fillStyle = "rgba(255,255,250,.85)"; c.beginPath(); c.arc(p[0] - 0.8, p[1] - 0.8, 0.7, 0, 7); c.fill(); }
      for (const P of [[at(-0.12, -0.215), q(-0.10, -0.26, -0.11, -0.32)], [at(-0.06, -0.262), q(-0.05, -0.29, -0.06, -0.33)], [at(0.05, -0.264), q(0.06, -0.29, 0.05, -0.33)], [at(0.12, -0.22), q(0.105, -0.26, 0.12, -0.32)]]) { fold(P, 5, 0.24); fold(P.map(function (p) { return p.map(function (v, i) { return i % 2 ? v : v - 4; }); }), 2.4, 0, "rgba(255,244,214,.11)"); }
    } else {
      poly(c, fade(c, F.X - 24, 0, F.X + 28, 0, [[0, "#ece3d0"], [0.5, "#cdc3b0"], [1, "#7f776a"]]), [at(-0.046, -0.160), q(-0.02, -0.20, 0.004, -0.212), q(0.03, -0.20, 0.052, -0.162), at(0.05, -0.215), at(0.012, -0.30), at(-0.006, -0.30), at(-0.042, -0.215)]); fold([at(0.004, -0.212), at(0.005, -0.30)], 1, 0.28); lapel(-0.30, 0.092, true);
    }
    strokes(c, 60, 8, 180, 200, 262, 12, 1.6, [S.coat, "#000000", "#c8b690"], 0.08, n * 53 + 7);
  }
  // ---- the three views, painted lying on their sides in the cells: 256 across, 192 down
  const hexOf = function (a) { return "rgb(" + a.map(function (v) { return Math.round(clamp(v, 0, 255)); }).join(",") + ")"; };
  const blend = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  /* the air, the water, the hills and the grass of view n into an ImageData of W x H (256 x 192 times k) */
  function* landOf(im, W, H, n) {
    const D = im.data, q = 256 / W, hillA = function (x) { return 92 - 46 * Math.pow(Math.max(0, 1 - Math.abs(x - 176) / 92), 1.25) - 30 * Math.pow(Math.max(0, 1 - Math.abs(x - 92) / 70), 1.3) + 9 * (cloud(x * 0.06, 3) - 0.5); }, hillB = function (x) { return 104 - 26 * Math.pow(Math.max(0, 1 - Math.abs(x - 22) / 78), 1.2) - 18 * Math.pow(Math.max(0, 1 - Math.abs(x - 250) / 70), 1.2) + 7 * (cloud(x * 0.09, 17) - 0.5); };
    for (let j = 0; j < H; j++) {
      if (j % 12 === 11) yield; const y = (j + 0.5) * q;
      for (let k = 0; k < W; k++) {
        const x = (k + 0.5) * q, o = (j * W + k) * 4; let c;
        const sky = function (hor, top, low, lit, sunx) { const t = clamp(y / hor, 0, 1), v = cloud(x * 0.018 + n * 11, y * 0.045 + n * 3), v2 = cloud(x * 0.018 + n * 11 - 0.10, y * 0.045 + n * 3 - 0.16), m = step01(0.47, 0.66, v), e = clamp((v - v2) * 5 + 0.55, 0, 1), s = blend(top, low, Math.pow(t, 1.4)), glow = Math.exp(-Math.pow((x - sunx) / 90, 2)) * t; return blend(blend(s, lit, 0.45 * glow), blend([118, 116, 122], lit, e), m * (0.88 - 0.25 * t)); };
        if (n === 0) {                                     // behind the Capitol: a summer sky, the lawn before it
          if (y < 128) c = sky(128, [92, 128, 168], [206, 214, 208], [250, 240, 218], 60);
          else { const t = (y - 128) / 64, v = cloud(x * 0.05 / (0.3 + t), y * 0.3), s = step01(0.42, 0.62, cloud(x * 0.02 + 4, y * 0.09 + 2)); c = blend(blend([126, 138, 78], [70, 88, 44], t), [176, 172, 104], 0.5 * v * (1 - t)); c = blend(c, [44, 58, 34], 0.42 * s * (0.4 + t)); const w = Math.abs(x - 128) - 7 - 46 * t * t; if (w < 0) c = blend(blend([214, 202, 172], [184, 168, 134], t), [140, 124, 96], 0.5 * v); }
        } else if (n === 1) {                              // a ship standing out to sea in the evening
          if (y < 118) c = sky(118, [74, 94, 122], [232, 190, 132], [252, 222, 176], 66);
          else { const t = (y - 118) / 74, s = Math.sin(y * 2.6 / (0.35 + t) + 5 * noise(x * 0.05, y * 0.2)) * 0.5 + 0.5, v = noise(x * 0.10 / (0.25 + t), y * 0.55 / (0.2 + t)), crest = step01(0.60, 0.86, v * 0.75 + s * 0.3); c = blend([108, 122, 124], [26, 46, 56], Math.pow(t, 0.7)); c = blend(c, [150, 166, 160], crest * 0.55); const g = Math.exp(-Math.pow((x - 66) / (16 + 40 * t), 2)) * step01(0.45, 0.75, v); c = blend(c, [250, 214, 150], g * 0.8 * (1 - 0.5 * t)); }
        } else {                                           // a valley in the hills, a river, the morning
          const a = hillA(x), b = hillB(x);
          const air = y < a + q ? sky(100, [110, 142, 176], [236, 222, 196], [255, 244, 224], 40) : null;
          if (y < a) c = air;
          else if (y < b) { const e = clamp((cloud(x * 0.10, y * 0.14) - cloud(x * 0.10 - 0.16, y * 0.14 - 0.12)) * 5 + 0.5, 0, 1); c = blend([92, 104, 130], [196, 184, 172], e * (1 - 0.35 * (y - a) / 50)); if (y < 66 + 8 * cloud(x * 0.2, 1)) c = blend(c, [244, 242, 240], 0.72 * (0.35 + 0.65 * e)); c = blend(c, [214, 210, 200], 0.40 * step01(a, 108, y)); if (air) c = blend(air, c, (y - a) / q); }
          else { const t = clamp((y - 92) / 100, 0, 1), sl = 0.10 / (0.55 + t * 1.5), e = clamp((cloud(x * sl, y * 0.13 + 8) - cloud(x * sl - 0.16, y * 0.13 + 7.80)) * 3.4 + 0.5, 0, 1); c = blend(blend([104, 118, 104], [150, 154, 112], e), blend([54, 68, 36], [156, 146, 80], e), Math.sqrt(t)); const rx = 128 + 34 * Math.sin((y - 104) * 0.060) * (0.25 + t), rw = 2 + 26 * Math.pow(clamp((y - 106) / 86, 0, 1), 1.5), d = Math.abs(x - rx) - rw; if (y > 105 && d < 3) { c = blend(c, [70, 64, 44], 0.45 * step01(3, 0.5, d)); c = blend(c, blend([224, 222, 206], [104, 130, 140], clamp(t * 1.3 - 0.1 + 0.4 * noise(x * 0.12, y * 0.9), 0, 1)), step01(0.5, -0.5, d)); } if (y < b + q) c = blend([176, 176, 168], c, clamp((y - b) / q, 0, 1)); }
        }
        const g = 1 + 0.07 * (noise(x * 0.9 + 3, y * 0.5) - 0.5) + 0.05 * (grain(k, j) - 0.5); D[o] = c[0] * g; D[o + 1] = c[1] * g * 0.985; D[o + 2] = c[2] * g * 0.94; D[o + 3] = 255;
      }
    }
  }
  function tree(c, x, y, r, n, warm) { c.fillStyle = "#3a2e20"; c.fillRect(x - r * 0.07, y - r * 0.5, r * 0.14, r * 0.55); for (let i = 0; i < 26; i++) { const u = grain(i, n * 13 + 1), v = grain(i, n * 13 + 2), a = u * 6.28, q = Math.sqrt(v) * r * 0.62, px = x + Math.cos(a) * q, py = y - r * 0.95 + Math.sin(a) * q * 0.8, lit = clamp(0.5 - (Math.cos(a) * 0.5 - -Math.sin(a) * -0.6) * Math.sqrt(v), 0, 1); c.fillStyle = hexOf(blend([34, 46, 26], warm ? [150, 140, 70] : [112, 128, 64], lit * (0.5 + 0.5 * grain(i, n)))); c.beginPath(); c.ellipse(px, py, r * 0.24, r * 0.17, a, 0, 7); c.fill(); } }
  function pine(c, x, y, h) { for (let i = 0; i < 7; i++) { const t = i / 7, w = h * 0.05 + h * 0.17 * t, yy = y - h + h * 0.13 * i; poly(c, i % 2 ? "#26352a" : "#2e4030", [[x, yy], [x + w, yy + h * 0.20], [x - w, yy + h * 0.20]]); poly(c, "rgba(176,170,110,.28)", [[x, yy], [x - w * 0.15, yy + h * 0.17], [x - w, yy + h * 0.20]]); } c.fillStyle = "#2a2018"; c.fillRect(x - h * 0.015, y - h * 0.05, h * 0.03, h * 0.06); }
  function onLand(c, n) {
    if (n === 0) {
      // the building itself: wings, portico, drum and dome, in stone that takes the sun from the left
      const L = "#efe6d2", M = "#d6ccb6", S = "#9a9488", DK = "#5f6068", stone = function (x, y, w, h) { c.fillStyle = fade(c, x, 0, x + w, 0, [[0, L], [0.5, M], [1, "#b6ad9c"]]); c.fillRect(x, y, w, h); };
      for (const s of [-1, 1]) { const x = s < 0 ? 30 : 150; stone(x, 104, 76, 26); c.fillStyle = L; c.fillRect(x - 1.5, 101.5, 79, 3); c.fillStyle = S; c.fillRect(x - 1, 104.5, 78, 1); for (let i = 0; i < 9; i++) { c.fillStyle = DK; c.fillRect(x + 4 + i * 8, 108, 3, 6); c.fillRect(x + 4 + i * 8, 118, 3, 7.5); c.fillStyle = "rgba(255,250,236,.55)"; c.fillRect(x + 7.1 + i * 8, 107, 1, 19); } }
      stone(94, 96, 68, 34); c.fillStyle = "#6c6a6c"; c.fillRect(99, 103, 58, 27); for (let i = 0; i < 9; i++) { c.fillStyle = fade(c, 99 + i * 6.9, 0, 102.4 + i * 6.9, 0, [[0, "#f7efdc"], [0.6, M], [1, "#8d877b"]]); c.fillRect(99 + i * 6.9, 103, 3.2, 26); } c.fillStyle = L; c.fillRect(95, 99.5, 66, 4); poly(c, M, [[94, 99.5], [128, 86], [162, 99.5]]); poly(c, "#a89f8e", [[101, 98], [128, 88.4], [155, 98]]);
      for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? "#e9e0cb" : "#b9b09d"; c.fillRect(92 - i * 1.6, 129 + i * 1.3, 72 + i * 3.2, 1.3); }
      stone(108, 76, 40, 12); c.fillStyle = L; c.fillRect(106, 74.4, 44, 2.4); c.fillStyle = "#77757a"; c.fillRect(110.5, 57, 35, 18); for (let i = 0; i < 10; i++) { const u = Math.sin((i / 9 - 0.5) * 2.7) / Math.sin(1.35), x = 128 + u * 17; c.fillStyle = hexOf(blend([246, 238, 220], [142, 136, 126], clamp(u * 0.6 + 0.5, 0, 1))); c.fillRect(x - 1, 57, 2, 18); } c.fillStyle = L; c.fillRect(108.5, 54.4, 39, 2.8); c.fillStyle = S; c.fillRect(109, 57.2, 38, 0.9);
      poly(c, fade(c, 110, 0, 146, 0, [[0, "#f6eedc"], [0.35, "#e4dac5"], [0.75, "#a39c90"], [1, "#7f7a74"]]), [[110.5, 54.4], [111, 32, 128, 27.5], [145, 32, 145.5, 54.4]]); c.strokeStyle = "rgba(90,86,80,.4)"; c.lineWidth = 0.7; for (const u of [-0.72, -0.4, 0, 0.4, 0.72]) { c.beginPath(); c.moveTo(128 + u * 17.4, 54); c.quadraticCurveTo(128 + u * 15.5, 36, 128 + u * 2, 28); c.stroke(); }
      stone(124.4, 19, 7.2, 9); c.fillStyle = DK; for (const x of [125.6, 128, 130]) c.fillRect(x - 0.5, 20.5, 1, 6.5); poly(c, M, [[123.6, 19], [128, 14, 132.4, 19]]); c.fillStyle = "#4b4f4a"; c.fillRect(127.4, 8.5, 1.3, 7);
      for (const q of [[10, 138, 30, 1], [30, 134, 20, 2], [246, 140, 32, 3], [224, 134, 21, 4], [64, 133, 12, 5], [196, 133, 12, 6]]) { c.fillStyle = "rgba(30,38,20,.45)"; c.beginPath(); c.ellipse(q[0] + q[2] * 0.5, q[1] + 1, q[2] * 0.9, q[2] * 0.12, 0, 0, 7); c.fill(); tree(c, q[0], q[1], q[2], q[3], q[3] % 2); }
      for (let i = 0; i < 9; i++) { const x = 84 + grain(i, 5) * 92, y = 142 + grain(i, 6) * 34, h = 3 + (y - 136) * 0.14; c.fillStyle = "rgba(20,20,14,.35)"; c.beginPath(); c.ellipse(x + h * 0.5, y, h * 0.7, h * 0.1, 0, 0, 7); c.fill(); c.fillStyle = ["#2c2a2e", "#4a2c26", "#28384a", "#5a4a34"][i % 4]; c.beginPath(); c.ellipse(x, y - h * 0.42, h * 0.16, h * 0.44, 0, 0, 7); c.fill(); c.fillStyle = "#cfa488"; c.beginPath(); c.arc(x, y - h * 0.95, h * 0.11, 0, 7); c.fill(); }
    } else if (n === 1) {
      // a full-rigged ship: hull, three masts, the sails filled toward us and lit through from behind
      const sail = function (x, y, w, h, b) { poly(c, fade(c, x - w / 2, y, x + w / 2, y + h * 0.4, [[0, "#fbecc8"], [0.45, "#e2c89c"], [1, "#8d7a62"]]), [[x - w * 0.44, y], [x, y + h * 0.05, x + w * 0.44, y], [x + w * 0.56 + b, y + h * 0.55, x + w * 0.5, y + h], [x, y + h * 0.82, x - w * 0.5, y + h], [x - w * 0.47 + b, y + h * 0.5, x - w * 0.44, y]]); c.strokeStyle = "rgba(70,50,34,.55)"; c.lineWidth = 0.7; c.beginPath(); c.moveTo(x - w * 0.48, y); c.lineTo(x + w * 0.48, y); c.stroke(); };
      c.fillStyle = "rgba(16,24,30,.55)"; c.beginPath(); c.ellipse(152, 142, 50, 5, 0, 0, 7); c.fill(); poly(c, fade(c, 104, 120, 196, 142, [[0, "#5a4230"], [0.5, "#2c2220"], [1, "#17171b"]]), [[101, 120], [112, 127, 150, 126], [180, 125, 197, 117], [195, 134, 184, 141], [150, 145, 116, 141], [106, 134, 101, 120]]); c.strokeStyle = "#cdb27e"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(105, 126.5); c.quadraticCurveTo(150, 132, 194, 123.5); c.stroke(); c.fillStyle = "#120f10"; for (let i = 0; i < 9; i++) c.fillRect(114 + i * 8, 129.4 - Math.abs(i - 4) * 0.15, 2.4, 2.2);
      c.strokeStyle = "#2c211b"; for (const q of [[122, 36, 1.7], [150, 24, 2.0], [177, 42, 1.5]]) { c.lineWidth = q[2]; c.beginPath(); c.moveTo(q[0], 126); c.lineTo(q[0] + 1, q[1]); c.stroke(); } c.lineWidth = 1.4; c.beginPath(); c.moveTo(104, 121); c.lineTo(78, 108); c.stroke();
      for (const q of [[121, 92, 34, 24], [121, 67, 29, 24], [122, 47, 22, 19], [149, 88, 40, 28], [149, 59, 34, 28], [150, 36, 26, 22], [176, 93, 29, 23], [176, 69, 25, 23], [177, 50, 18, 18]]) sail(q[0], q[1], q[2], q[3], -3); for (const P of [[[118, 50], [80, 108], [112, 104]], [[116, 72], [90, 112], [112, 112]]]) poly(c, "rgba(240,218,176,.92)", [P[0], [P[1][0] + 8, P[1][1] - 20, P[1][0], P[1][1]], [P[2][0] - 8, P[2][1] - 2, P[2][0], P[2][1]]]);
      c.strokeStyle = "rgba(30,24,20,.6)"; c.lineWidth = 0.5; for (const q of [[122, 38, 104, 121], [150, 26, 122, 122], [150, 26, 178, 124], [177, 44, 196, 118], [122, 38, 80, 109]]) { c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); c.stroke(); } c.fillStyle = "#8e2f28"; poly(c, "#8e2f28", [[150, 24], [136, 21, 130, 26], [138, 27, 150, 28]]);
      c.fillStyle = "rgba(240,244,236,.75)"; for (let i = 0; i < 22; i++) { c.beginPath(); c.ellipse(100 + grain(i, 3) * 104, 139 + grain(i, 4) * 7, 3 + grain(i, 5) * 6, 0.9, 0, 0, 7); c.fill(); } for (const q of [[28, 112, 0.28], [226, 113, 0.22]]) { c.save(); c.translate(q[0], q[1]); c.scale(q[2], q[2]); c.fillStyle = "#3a3236"; c.fillRect(-26, 14, 52, 7); for (const x of [-15, 2, 17]) poly(c, "#b59f82", [[x - 7, -28], [x + 7, -28], [x + 10, -4, x + 8, 12], [x - 8, 12]]); c.restore(); }
    } else { for (const q of [[18, 190, 92], [40, 192, 66], [4, 186, 74], [236, 192, 84], [252, 188, 70], [214, 190, 48], [66, 176, 30], [78, 172, 24], [190, 170, 26], [58, 160, 18], [200, 158, 16], [208, 160, 20], [48, 150, 13], [94, 150, 11]]) pine(c, q[0], q[1], q[2]); for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? "#4a3626" : "#6a523a"; c.beginPath(); c.ellipse(150 + i * 7, 158 + (i % 3) * 2, 1.7, 1.0, 0, 0, 7); c.fill(); } }
  }
  /* THE SHEET AND WHO ASKS FOR IT (CBZ.cityPictures): `ready()` is a generator that paints what is not painted yet, `hang` says which
     part of it goes into a frame w by h, the k-th of its format on its storey: a face where the frame stands, a view where it lies; the
     second time it comes the other way round, the third and fourth time from nearer, never squeezed. A view lies on its side in its cell, so its part has a fifth number (city/fitout.js
     decalWall). A phone keeps it whole because it is looked at from two steps off (core/texfree.js, "board"). */
  let SHEET = null;
  function* paintSheet() {
    if (SHEET || typeof document === "undefined" || !CBZ.fitoutDecalTex) return;
    const k = CBZ.deviceClass === "phone" ? 1 : 1.5, W = PIC.w * k, H = PIC.h * k, page = function (w, h) { const q = document.createElement("canvas"); q.width = w; q.height = h; return q; };
    const cv = page(PIC.cols * W, PIC.rows * H), c = cv.getContext("2d"), own = page(W, H), oc = own.getContext("2d"), wide = page(H, W), wc = wide.getContext("2d"); if (!c || !oc || !oc.createImageData) return;
    SHEET = { cv: cv };
    for (let n = 0; n < PIC.cols * PIC.rows; n++) {
      c.save(); c.beginPath(); c.rect((n % PIC.cols) * W, ((n / PIC.cols) | 0) * H, W, H); c.clip(); c.translate((n % PIC.cols) * W, ((n / PIC.cols) | 0) * H); c.scale(k, k);
      if (n < SITTERS.length) {
        const S = SITTERS[n], F = sitterIn(c, S, n), im = oc.createImageData(W, H); yield; yield* headOf(im, W, H, S);
        oc.putImageData(im, 0, 0); c.drawImage(own, 0, 0, PIC.w, PIC.h); dressOf(c, S, n, F);
      } else {
        const im = wc.createImageData(H, W), v = n - SITTERS.length; yield* landOf(im, H, W, v); wc.putImageData(im, 0, 0);
        c.translate(PIC.w, 0); c.rotate(Math.PI / 2); c.drawImage(wide, 0, 0, PIC.h, PIC.w); onLand(c, v); strokes(c, 120, 0, PIC.h, 0, PIC.w, 7, 1.5, ["#fff0d0", "#2a2420"], 0.05, v * 17 + 3);
      }
      c.restore(); yield;
    }
    own.width = own.height = wide.width = wide.height = 1; cv._cbzRead = "board";
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.name = "state-pictures"; t._shared = true;
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    CBZ.fitoutDecalTex("state-pictures", t); SHEET.tex = t;
  }
  CBZ.cityPictures = {
    id: "state-pictures",
    ready: paintSheet,
    hang: function (k, w, h) {
      const tall = h > w * 0.95, L = tall ? PIC.faces : PIC.views, n = L[((k % L.length) + L.length) % L.length], again = (k / L.length) | 0, turn = again & 1, near = again & 2 ? (tall ? 0.84 : 0.66) : 1, e = 1.5;
      // what of the cell fits the frame: a face keeps the top of its picture, a view its middle
      const cw = tall ? PIC.w : PIC.h, ch = tall ? PIC.h : PIC.w, a = w / h, sw = (Math.min(cw, ch * a) - 2 * e) * near, sh = (Math.min(ch, cw / a) - 2 * e) * near, x0 = (cw - sw) / 2, y0 = tall ? e + (ch - 2 * e - sh) * 0.2 : (ch - sh) / 2;
      const X = (n % PIC.cols) * PIC.w, Y = ((n / PIC.cols) | 0) * PIC.h, U = PIC.cols * PIC.w, V = PIC.rows * PIC.h;
      if (tall) { const u0 = (X + x0) / U, u1 = (X + x0 + sw) / U, v1 = 1 - (Y + y0) / V, v0 = 1 - (Y + y0 + sh) / V; return turn ? [u1, v0, u0, v1] : [u0, v0, u1, v1]; }
      // (on its side: the picture's left is the top of the cell, its foot the cell's left)
      const u0 = (X + PIC.w - y0 - sh) / U, u1 = (X + PIC.w - y0) / U, a0 = 1 - (Y + x0) / V, a1 = 1 - (Y + x0 + sw) / V; return turn ? [u0, a0, u1, a1, 1] : [u0, a1, u1, a0, 1];
    },
  };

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
  // the walk-through arch and the baggage belt are the office kit's
  function detector(K, F, d, l) {
    const P = penAt(F, d, l, F.faceOut, 0);
    if (CBZ.officeKit) CBZ.officeKit.put(F.h.b.group, "arch", P.wx(0, 0), P.y, P.wz(0, 0), P.yaw + Math.PI);
    for (const s of [-1, 1]) solid(F, P, s * 0.47, 0, 0.07, 0.3, 0, 2.05);
    P.box(C.rubber, 0, 0, 0, 0.74, 0.006, 0.9);                         // the mat
  }
  function xray(K, F, d, l) {
    const P = penAt(F, d, l, F.faceOut, 0);
    if (CBZ.officeKit) CBZ.officeKit.put(F.h.b.group, "scanner", P.wx(0, 0), P.y, P.wz(0, 0), P.yaw - Math.PI / 2);   // its belt along f, the operator at +a
    solid(F, P, 0, 0, 0.44, 1.95, 0, 1.4);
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
      P.box(0x2f4a3a, 0, 0.726, f0 - 0.02, 0.6, 0.006, 0.34, 0, -0.1);    // a leather writing surface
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
  function roomKitchen(K, h, rect, door, anchors) {
    const R = K.cvRoom(h, rect, door, "bath"); if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, "tile");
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
    const R = K.cvRoom(h, rect, door, "service"); if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, "tile");
    const n = Math.max(1, Math.floor((2 * R.half - 0.6) / 2.0));
    for (let i = 0; i < n; i++) rack(K, R, wallPen(R, "d", R.wd, -R.half + 0.3 + (i + 0.5) * (2 * R.half - 0.6) / n, -1), (2 * R.half - 0.6) / n - 0.15);
    if (R.dep > 3.4) for (const s of [-1, 1]) rack(K, R, wallPen(R, "l", s * R.wl, R.dep * 0.5 - 0.4, -s), Math.min(2.2, R.dep - 2.6));
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.3, 1.2, K.CV.day, 0.6);
  }
  function roomServery(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door, "bath"); if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, "tile");
    const len = Math.max(1.8, R.dep - 2.4);
    for (const s of [-1, 1]) units(K, R, wallPen(R, "l", s * R.wl, R.dep * 0.5 + 0.3, -s), len, { wall: true, sink: s < 0 ? 0.6 : null, body: 0x5b6b5a, top: 0xeeeae2 });
    // plates and glasses on the worktops
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) R.box(R.dep * 0.5 + 0.3 - len / 2 + 0.4 + i * 0.5, s * (R.wl - 0.34), 0.92, 0.04 + 0.03 * (i % 3), 0.24, 0.24, 0xf2f0ea);
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.3, 1.4, K.CV.day, 0.6);
  }
  function roomBath(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door, "bath"); if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, "tile");
    tub(K, R, wallPen(R, "d", R.wd, 0, -1));
    vanity(K, R, wallPen(R, "l", -R.wl, Math.min(R.dep - 2.2, R.dep * 0.45), 1), Math.min(1.8, Math.max(1.0, R.dep - 2.6)));
    wc(K, R, wallPen(R, "l", R.wl, Math.min(R.dep - 1.9, R.dep * 0.5), -1));
    towelRail(K, R, wallPen(R, "l", R.wl, Math.min(R.dep - 3.0, R.dep * 0.5 - 1.1), -1));
    R.wear(R.dep * 0.45, 0, 0.024, 0.016, 0.7, 1.0, ["carpet", 0xd8d0be]);          // a bath mat
    R.light(R.dep * 0.5, 0, R.ceil - 0.06, 0.06, 0.5, 0.5, K.CV.day, 0.65);
  }
  // the guests' cloakroom: coats along one wall, two closets behind partitions, basins and a mirror
  function roomWash(K, h, rect, door) {
    const R = K.cvRoom(h, rect, door, "bath"); if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, "cabochon");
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
    const R = K.cvRoom(h, rect, door, "bedroom"); if (!R) return;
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
    R.floor(0, R.dep, -R.half, R.half, "cabochon");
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
    const R = K.cvRoom(h, rect, door, "service"); if (!R) return;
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
    K.book().wall = "house";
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
      const fl = function (d0, d1, u0, u1) { if (d1 - d0 > 0.3 && u1 - u0 > 0.3) F.floor(d0, d1, Math.min(L(u0), L(u1)), Math.max(L(u0), L(u1)), "terrazzo"); };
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
  // a finish over what a pen drew (the civic kit's floor book): [texture, tint], in the piece's own frame
  function wear(K, Q, m, a, y0, f, w, hh, d, faces) { K.wear(m, Q.wx(a, f), Q.y + y0 + hh / 2, Q.wz(a, f), w, hh, d, Q.yaw, faces); }
  const MARBLE = ["marble", 0xe7e0d0], STONE = ["marble", 0xb3a995], TIMBER = ["veneer", 0x6a4329];
  function chamberFloor(K, h, F, P, house, HT, anchors) {
    const CV = K.CV, b = h.b, y = F.y;
    const NT = 6, RISE = 0.16, DEP = 1.3;
    const nT = Math.max(2, Math.min(NT, Math.floor((P.CR - 4.6) / DEP)));
    const R0 = P.CR - nT * DEP;
    const c = F.p(P.dRc, 0);
    const dirX = function (a) { return Math.cos(a) * F.A.tx - Math.sin(a) * F.A.nx; };
    const dirZ = function (a) { return Math.cos(a) * F.A.tz - Math.sin(a) * F.A.nz; };
    const NS = 14, dA = Math.PI / NS, aisles = [Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4];
    const carpet = house === "senate" ? CV.red : CV.green, cloth = HT.cloth, PILE = house === "senate" ? [["carpet", 0x8a3c3a], ["carpet", 0x94403e]] : [["carpet", 0x456d52], ["carpet", 0x4a7558]];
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
        wear(K, Q, PILE[k % 2], 0, top - 0.02, -0.035, 2 * half, 0.02 + (s % 2) * 0.002, DEP - 0.08, 4); wear(K, Q, PILE[k % 2], 0, top - RISE, 0, 2 * half - 0.01, RISE - 0.05, DEP, 16);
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
        F.wear((d0 + d1) / 2 + 0.03, 0, top - 0.02, 0.02, 1.88, d1 - d0 - 0.06, PILE[1], "top"); F.wear((d0 + d1) / 2, 0, top - RISE, RISE - 0.05, 1.88, d1 - d0, PILE[1], "front");
        F.box(d0 + 0.029, 0, top - 0.05, 0.052, 1.912, 0.07, C.walnut);      // (the nosing, 6 mm out over the riser and its sides)
        F.walkRect(d0, d1, -0.95, 0.95, top);
        // a solid stepped balustrade down each side, a brass rail on it
        for (const s of [-1, 1]) {
          F.box(d0 + go / 2, s * 1.0, 0, top + 0.9, 0.1, go, C.walnut, { solid: true, wear: TIMBER });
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
    wear(K, RP, MARBLE, 0, 0, fC / 2, 2 * hw1, 0.30, fC - 0.01, 4 | 16); wear(K, RP, STONE, 0, 0.30, 0.95, 2 * hw2, 0.30, 1.9, 4 | 16);
    RP.box(CV.marbleD, 0, 0.25, fC + 0.02, 2 * hw1 + 0.04, 0.05, 0.05);
    F.walkRect(d1, dB, -hw1, hw1, 0.30);
    for (const s of [-1, 1]) {
      RP.box(CV.marble, s * (hw1 + 0.4), 0, fC / 2, 0.8, 0.15, fC);
      wear(K, RP, MARBLE, s * (hw1 + 0.4), 0, fC / 2, 0.8, 0.15, fC, 1 | 2 | 4 | 16); wear(K, RP, MARBLE, s * (hw2 + 0.35), 0.30, 0.95, 0.7, 0.15, 1.9, 1 | 2 | 4 | 16);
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
    wear(K, RP, STONE, 0, 0.30, 0.07, 2 * aw + 0.5, HC + 0.30, 0.14, 1 | 2 | 16); wear(K, RP, MARBLE, 0, yb + HC, 0.5, 2 * aw + 0.9, 0.42, 1.0);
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
    RP.box(CV.marble, 0, yb + HC + 0.42, 0.5675, 2 * aw + 1.3, 0.16, 1.145);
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
    const R = K.cvRoom(h, rect, door, "clerks"); if (!R) return;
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
    flush: flush, finished: function (b) { FINISHED.add(b); }, pen: pen, penAt: penAt, prefab: prefab, place: place, placeAt: placeAt, C: C, shade: shade,
    chandelier: chandelier, bench: bench, bust: bust, torchere: torchere,
    ropeSquare: ropeSquare, screening: screening, detector: detector, xray: xray, seal: seal,
    memberDesk: memberDesk, lectern: lectern, residence: residence,
    chamberFloor: chamberFloor, roomCloak: roomCloak, roomHall: roomHall,
    _kit: { glow: glow, seat: seat, solid: solid, gLathe: gLathe, gExtrude: gExtrude, gCyl: gCyl, gBox: gBox, gBall: gBall },
  };
})();
