/* ============================================================
   city/airport_kit.js — EVERY AIRFIELD IN THE GAME, FROM ONE SPEC.

   OWNER (2026-09-29): "put an agent on airports ... Make them more real. It's
   all poorly drawn right now, but close. Just redraw it all, like you did with
   cars."

   THIS FILE IS THE ONLY PLACE AN AIRFIELD IS DRAWN. Halloran Field
   (island_airport.js) and Cape Harbor Regional (airport_capeharbor.js) are both
   one call to CBZ.buildAirfield(city, spec). There used to be two airports'
   worth of hand-drawn ground, paint, lights, terminals and towers (Halloran's
   own ~900 lines of world-coordinate geometry plus a second, smaller copy
   here); both are gone. What stays in island_airport.js is what only Halloran
   has: the aircraft and cabin systems, the tower climb, the taxi rank, the
   causeway and the island's roads.

   EVERYTHING IS AUTHORED TO REAL-WORLD NUMBERS, in the field's local frame
   (systems/airports.js: origin = runway midpoint, +X down the runway, +Z the
   apron side). The aeroplane is the A320-class airliner at AIRLINER_SCALE
   (1.45), i.e. a 52 m span, 54.5 m hull: an ICAO code E aeroplane, so the
   field is a code E field:
     runway          45 m wide, 7.5 m paved shoulders, ICAO Annex 14 paint:
                     threshold stripes 30 x 1.8 m (12 of them at 45 m),
                     designator 9 m tall, centreline 30 m on / 20 m off at
                     0.9 m, side stripes 0.9 m, aiming point and touchdown
                     zone pairs by landing distance, blast pad chevrons.
     lights          elevated edge lights every 60 m (white, last 600 m
                     yellow), green threshold / red end bars, inset centreline
                     lights every 15 m (white, then alternating, then red),
                     blue taxiway edge, green taxiway centreline, red stop bars
                     at every holding position, a MALSR-pattern approach
                     lighting system with sequenced flashers, a PAPI.
     taxiways        23 m wide, yellow centreline, runway-holding positions
                     75 m from the runway centreline (pattern A), mandatory
                     and location signs.
     stands          nose-in contact stands with curved lead-in lines, stop
                     bars at the nose gear, stand numbers, red safety lines,
                     head-of-stand service road; remote stands taxi-through.
     buildings       a walkable terminal (curtain walls, long-span roof on
                     tree columns, check-in islands, security, reclaim, gate
                     lounge; at a two-level terminal a gate floor with jet
                     bridges docked to the L1 door of the aircraft on stand);
                     control tower with a raked-glass cab; arched and portal
                     hangars with sliding door leaves; fuel farm; ARFF fire
                     station; cargo shed and ULDs; multi-storey car park and
                     rental lot; ASR radar and radome; ILS localizer and
                     glideslope; apron floodlight masts; perimeter fence.

   COST. The field's ground and every marking are ONE plane on ONE canvas.
   Lights are instanced by colour. Every building is merged per material. The
   airside and landside DRESSING (hangars, fuel farm, fire station, cargo,
   radar, ILS, approach lights, car park, rental) is built through
   CBZ.sliceAt, the city streamer: without streaming it builds with the world;
   with ?stream=1 it is built before it can be seen and parked/freed when the
   player leaves. Nothing here adds a light object.
============================================================ */
(function () {
  "use strict";
  // (Safari's collector counts an array that made its own room twice, one laid over a buffer once: core/heldpack.js cut)
  function roomy(T, n) { return new T(new ArrayBuffer(n * T.BYTES_PER_ELEMENT)); }
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  const mat = CBZ.mat || function (c, o) {
    const m = new THREE.MeshLambertMaterial({ color: c });
    if (o && o.emissive != null) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei == null ? 1 : o.ei; }
    return m;
  };

  // real reference numbers, published so the node check and any consumer read
  // the same table (ICAO Annex 14 / FAA AC 150/5340-1 / 150/5345-46).
  const REAL = Object.freeze({
    runwayW: 45, shoulder: 7.5, taxiW: 23, taxiShoulder: 10.5,
    thrStripeL: 30, thrStripeW: 1.8, thrGap: 1.8, thrStartIn: 6,
    designatorH: 9, designatorGap: 12,
    clStripeL: 30, clGap: 20, clW: 0.9, sideW: 0.9,
    tdzStripeL: 22.5, tdzStripeW: 1.8, tdzGap: 1.5,
    holdFromCL: 75,                   // runway-holding position, code E, non-precision (m from runway CL)
    edgeLightStep: 60, clLightStep: 15, taxiClLightStep: 30,
    malsrLen: 420, malsrBarStep: 60, flasherStep: 60, flashers: 5,
    papiFromEdge: 15, papiSpacing: 9,
    towerCabRake: 15,                 // degrees the tower glass leans out
    bridgeFloorSlopeMax: 0.083,       // 1:12
  });
  CBZ.AIRFIELD_REAL = REAL;

  function hash01(x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    const n = Math.sin(x * 127.1 + z * 311.7 + (s || 0) * 0.017) * 43758.5453;
    return n - Math.floor(n);
  }

  /* ==============================================================
     CBZ.airfieldParts — the hardware library. marina.js also builds
     from its primitives (put / boxM / member / addMerged / mats).
     ============================================================== */
  const P = {};
  CBZ.airfieldParts = P;
  P.REAL = REAL;
  /* A HOUSE IN PIECES. A terminal with all that stands in it, a tower one climbs, a hangar with an aeroplane in it: each was one step of the
     streamer, 60 to 290 ms in the frame of whoever flew in. They stop after three milliseconds now, wherever they are, and go on in
     the next frame; the caller who cannot wait (P.x) has the whole of it at once, as ever.
       parts(gen) -> the plain function, with .steps   rest() in one: a breath, if it is time */
  const TIRED = CBZ.pacer ? CBZ.pacer(3) : function () { return false; };
  function* rest() { if (TIRED()) { yield; TIRED(true); } }
  function drain(it) { let q; while (!(q = it.next()).done); return q.value; }
  function parts(gen) { const f = function () { return drain(gen.apply(this, arguments)); }; f.steps = function () { return gen.apply(this, arguments); }; return f; }
  P.parts = parts; P.rest = rest;

  function BGU() { return THREE.BufferGeometryUtils; }
  // attribute-normalising merge: every piece gets position/normal/uv and is
  // non-indexed, so shapes from different generators always merge
  function norm(g, vc) {                      // (vc: the material takes its colour from the corners)
    if (g.index) g = g.toNonIndexed();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && !(vc && k === "color")) g.deleteAttribute(k);
    if (vc && !g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    return g;
  }
  /* THE SAME BOX AND THE SAME ROUND, CUT ONCE. A town's street is nine thousand of them, and each was worked out anew, turned by
     matrices and unwound into a second copy before it was laid into the whole: 233 ms at Port Dawn in one frame. The numbers of a
     box, and of a round of so many sides, are kept; a new one is those, stretched, and turns itself by plain arithmetic. For what
     goes into a merge (its corners share one list of triangles): a mesh of its own takes THREE's. */
  class Cut extends THREE.BufferGeometry {
    turn(a, p, q) {
      const c = Math.cos(a), s = Math.sin(a);
      for (const k of ["position", "normal"]) { const A = this.attributes[k].array; for (let i = 0, n = A.length; i < n; i += 3) { const u = A[i + p], v = A[i + q]; A[i + p] = u * c - v * s; A[i + q] = u * s + v * c; } }
      return this;
    }
    rotateX(a) { return this.turn(a, 1, 2); }
    rotateY(a) { return this.turn(a, 2, 0); }
    rotateZ(a) { return this.turn(a, 0, 1); }
    translate(x, y, z) { const A = this.attributes.position.array; for (let i = 0, n = A.length; i < n; i += 3) { A[i] += x; A[i + 1] += y; A[i + 2] += z; } return this; }
    // (a turn and a way, no stretching: anything else is THREE's to work out)
    applyMatrix4(m) {
      const e = m.elements, l = function (i, j) { return e[i] * e[j] + e[i + 1] * e[j + 1] + e[i + 2] * e[j + 2]; }, off = function (v) { return Math.abs(v) > 1e-6; };
      if (off(l(0, 0) - 1) || off(l(4, 4) - 1) || off(l(8, 8) - 1) || off(l(0, 4)) || off(l(0, 8)) || off(l(4, 8))) return super.applyMatrix4(m);
      for (const k of ["position", "normal"]) { const A = this.attributes[k].array, p = k === "position" ? 1 : 0, x = e[12] * p, y = e[13] * p, z = e[14] * p; for (let i = 0, n = A.length; i < n; i += 3) { const a = A[i], b = A[i + 1], c = A[i + 2]; A[i] = e[0] * a + e[4] * b + e[8] * c + x; A[i + 1] = e[1] * a + e[5] * b + e[9] * c + y; A[i + 2] = e[2] * a + e[6] * b + e[10] * c + z; } }
      return this;
    }
    // its own +y (or +z) laid along a way: the shortest turn from there, as Quaternion.setFromUnitVectors has it
    aim(up, x, y, z) {
      const u = up ? y : z; if (1 + u < 1e-8) return up ? this.rotateZ(Math.PI) : this.rotateY(Math.PI);
      const ax = up ? z : -y, ay = up ? 0 : x, az = up ? -x : 0, k = 1 / (1 + u);
      for (const m of ["position", "normal"]) { const A = this.attributes[m].array; for (let i = 0, n = A.length; i < n; i += 3) { const a = A[i], b = A[i + 1], c = A[i + 2], d = (ax * a + ay * b + az * c) * k; A[i] = a * u + ay * c - az * b + ax * d; A[i + 1] = b * u + az * a - ax * c + ay * d; A[i + 2] = c * u + ax * b - ay * a + az * d; } }
      return this;
    }
  }
  const CUTS = new Map();
  function cut(key, make) {
    let q = CUTS.get(key);
    if (!q) { const g = make(); q = { p: g.attributes.position.array, n: g.attributes.normal.array, uv: g.attributes.uv.array, index: g.index && g.index.array }; CUTS.set(key, q); }
    const g = new Cut(), at = function (a, n) { return new THREE.BufferAttribute(a.slice(), n); };
    if (q.index) g.setIndex(new THREE.BufferAttribute(q.index, 1)); g.setAttribute("position", at(q.p, 3)); g.setAttribute("normal", at(q.n, 3)); g.setAttribute("uv", at(q.uv, 2));
    return g;
  }
  P.cut = cut;                                  // (key, make): any other shape one asks for again and again
  // tile: its picture laid in metres (boxM)
  P.box = function (w, h, d, tile) {
    const g = cut("box", function () { return new THREE.BoxGeometry(1, 1, 1); }), A = g.attributes.position.array;
    for (let i = 0; i < 72; i += 3) { A[i] *= w; A[i + 1] *= h; A[i + 2] *= d; }
    if (tile) { const U = g.attributes.uv.array; for (let i = 0; i < 24; i++) { U[i * 2] *= (i < 8 ? d : w) / tile; U[i * 2 + 1] *= (i > 7 && i < 16 ? d : h) / tile; } }
    return g;
  };
  P.round = function (rt, rb, h, seg, open) {
    seg = seg || 10; if (!(rt > 0 && rb > 0)) return new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open);
    const g = cut((open ? "tube" : "round") + seg, function () { return new THREE.CylinderGeometry(1, 1, 1, seg, 1, !!open); }), A = g.attributes.position.array, N = g.attributes.normal.array;
    const side = (seg + 1) * 6, sl = (rb - rt) / h, k = 1 / Math.sqrt(1 + sl * sl);
    for (let i = 0, n = A.length; i < n; i += 3) { const r = A[i + 1] > 0 ? rt : rb; A[i] *= r; A[i + 1] *= h; A[i + 2] *= r; if (sl && i < side) { N[i] *= k; N[i + 1] = sl * k; N[i + 2] *= k; } }
    return g;
  };
  P.ball = function (r, a, b) { const g = cut("ball" + a + "," + b, function () { return new THREE.SphereGeometry(1, a, b); }), A = g.attributes.position.array; for (let i = 0; i < A.length; i++) A[i] *= r; return g; };
  P.ring = function (R, r, a, b) { return cut("ring" + R + "," + r + "," + a + "," + b, function () { return new THREE.TorusGeometry(R, r, a, b); }); };

  // plain means: floats, nothing interleaved; those are laid straight into the whole, every triangle with corners of its own
  const plain = function (a, n) { return !!a && !a.isInterleavedBufferAttribute && a.itemSize === n && a.array instanceof Float32Array && !a.normalized; };
  /* a merge that may pause (tired: config.js CBZ.pacer). bare: without the picture's coordinates */
  function* mergeSteps(geos, vc, tired, bare) {
    const list = [], count = []; let n = 0;
    for (let i = 0; i < geos.length; i++) {
      let g = geos[i]; if (!g) continue;
      const a = g.attributes;
      if (!plain(a.position, 3) || !plain(a.normal, 3) || (a.uv && !plain(a.uv, 2)) || (vc && !plain(a.color, 3))) g = norm(g, vc);
      const c = g.index ? g.index.count : g.attributes.position.count; list.push(g); count.push(c); n += c;
      if (tired && tired()) { yield; tired(true); }
    }
    if (!list.length) return null;
    if (!list.every(function (g) { const a = g.attributes; return plain(a.position, 3) && plain(a.normal, 3) && plain(a.uv || a.normal, a.uv ? 2 : 3) && (!vc || plain(a.color, 3)); })) {
      const U = BGU(); if (!U || !U.mergeBufferGeometries) return null;
      const L = list.map(function (g) { return norm(g, vc); }), m = U.mergeBufferGeometries(L); for (const g of L) g.dispose(); return m;
    }
    const pos = roomy(Float32Array, n * 3), nor = roomy(Float32Array, n * 3), uv = bare ? null : roomy(Float32Array, n * 2), col = vc ? roomy(Float32Array, n * 3) : null;
    let o = 0;
    for (let k = 0; k < list.length; k++) {
      const g = list[k], a = g.attributes, I = g.index && g.index.array, c = count[k];
      const lay = function (from, to, s) { if (!I) { to.set(from.length === c * s ? from : from.subarray(0, c * s), o * s); return; } for (let i = 0, t = o * s; i < c; i++) for (let j = I[i] * s, e = j + s; j < e;) to[t++] = from[j++]; };
      lay(a.position.array, pos, 3); lay(a.normal.array, nor, 3); if (uv && a.uv) lay(a.uv.array, uv, 2); if (col) lay(a.color.array, col, 3);
      o += c; g.dispose();
      if (tired && tired()) { yield; tired(true); }
    }
    list.length = 0;      // (laid: a finished generator keeps what it held across a pause, every piece of a terminal)
    const m = new THREE.BufferGeometry(), at = function (a, s) { return new THREE.BufferAttribute(a, s); };
    m.setAttribute("position", at(pos, 3)); m.setAttribute("normal", at(nor, 3)); if (uv) m.setAttribute("uv", at(uv, 2)); if (col) m.setAttribute("color", at(col, 3));
    return m;
  }
  function mergeGeos(geos, vc) { return drain(mergeSteps(geos, vc)); }
  P.mergeSteps = mergeSteps;
  P.plainShape = function (g) { return plain(g.attributes.position, 3) && plain(g.attributes.normal, 3) ? g : norm(g, false); };
  function addMerged(parent, geos, material, opts) { return drain(merged(parent, geos, material, opts)); }
  // the lists a thing is about to be merged from, a paint each: no face of one in the plane of another's (facade_openings.js apart)
  function* apart(lists, room) { if (CBZ.facadeOpenings) yield* CBZ.facadeOpenings.apartGeosSteps(lists, room, TIRED); }
  P.apartSteps = apart; P.apart = function (lists, room) { drain(apart(lists, room)); };
  function* merged(parent, geos, material, opts) {
    if (!geos || !geos.length) return null;
    opts = opts || {};
    yield* rest(); const g = yield* mergeSteps(geos, !!(material && material.vertexColors), TIRED); yield* rest();
    if (g) {
      if (CBZ.deviceClass === "phone") {
        const na = g.attributes && g.attributes.normal;
        if (na && na.array instanceof Float32Array && na.itemSize === 3 && !na.normalized) {
          const srcN = na.array, qn = new Int8Array(srcN.length);
          for (let qi = 0; qi < srcN.length; qi++) {
            if (!(qi & 16383)) yield* rest();
            const q = Math.round(srcN[qi] * 127);
            qn[qi] = q < -127 ? -127 : (q > 127 ? 127 : q);
          }
          g.setAttribute("normal", new THREE.BufferAttribute(qn, 3, true)); CBZ.giveBack(srcN);      // (the merge's own, written a moment ago)
        }
        if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, ["normal", "uv"]);
      }
      const m = new THREE.Mesh(g, material);
      m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
      m.matrixAutoUpdate = false; m.updateMatrix();
      if (opts.name) m.name = opts.name;
      parent.add(m);
      geos.length = 0;      // (merged: a finished generator still holds the list it was made from, and with it every part)
      return m;
    }
    for (const gg of geos) {
      const m = new THREE.Mesh(gg, material);
      m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
      parent.add(m);
    }
    return null;
  }
  P.addMerged = addMerged; P.merged = merged;
  P.mergeGeos = mergeGeos;

  // UVs in metres / tile, so a texture reads at its real size on any box.
  function boxM(w, h, d, tile, swap) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv, t = tile || 1;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      const u = uv.getX(i) * dims[f][0] / t, v = uv.getY(i) * dims[f][1] / t;
      if (swap) uv.setXY(i, v, u); else uv.setXY(i, u, v);
    }
    return g;
  }
  function uvScale(g, su, sv) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return g;
  }
  // rotate (z, x, y order) then translate
  function put(g, x, y, z, ry, rx, rz) {
    if (rz) g.rotateZ(rz);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x || 0, y || 0, z || 0);
    return g;
  }
  P.boxM = boxM; P.uvScale = uvScale; P.put = put;

  // a box from a to b (rail, strut, stringer)
  function member(ax, ay, az, bx, by, bz, t, tt) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const L = Math.hypot(dx, dy, dz) || 0.001;
    const g = P.box(t, tt == null ? t : tt, L).aim(false, dx / L, dy / L, dz / L);
    g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    return g;
  }
  function tube(ax, ay, az, bx, by, bz, r, seg) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const L = Math.hypot(dx, dy, dz) || 0.001;
    const g = P.round(r, r, L, seg || 6, true); if (g.aim) g.aim(true, dx / L, dy / L, dz / L);
    g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    return g;
  }
  P.member = member; P.tube = tube;

  // an extruded 2D profile (pts [[x,y]...] in the XY plane) along +Z, depth d
  function prism(pts, d, holes) {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    sh.closePath();
    if (holes) for (const h of holes) {
      const p = new THREE.Path();
      p.moveTo(h[0][0], h[0][1]);
      for (let i = 1; i < h.length; i++) p.lineTo(h[i][0], h[i][1]);
      p.closePath();
      sh.holes.push(p);
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, steps: 1 });
    return g;
  }
  P.prism = prism;

  // ---- shared materials (built once, reused by every field) ----
  const _mats = new Map();
  function once(key, fn) { let m = _mats.get(key); if (!m) { m = fn(); if (m) m._shared = true; _mats.set(key, m); } return m; }
  P.once = once;
  function surfMat(kind, tint, rough, metal) {
    return once("surf|" + kind + "|" + tint, function () {
      if (CBZ.surfaceMaps && CBZ.surfaceApply) {
        const maps = CBZ.surfaceMaps(kind, { repeat: 1 });
        if (maps) {
          const m = new THREE.MeshStandardMaterial({ color: tint, roughness: rough, metalness: metal, envMap: CBZ.ENV || null });
          CBZ.surfaceApply(m, kind, { repeat: 1, roughness: rough, metalness: metal });
          // (the picture gives the grain, the tint the colour: without the pictures, on the lowest quality, walls were pale and the
          //  ceiling ochre, and with them dark, and dark red)
          const q = CBZ.surfaceMapMean ? CBZ.surfaceMapMean(maps.map) : null; if (q) { m.color.r = Math.min(4, m.color.r / Math.max(0.05, q[0])); m.color.g = Math.min(4, m.color.g / Math.max(0.05, q[1])); m.color.b = Math.min(4, m.color.b / Math.max(0.05, q[2])); }
          if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.10);
          return m;
        }
      }
      const m = cmat(tint).clone();
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.10);
      return m;
    });
  }
  // Linear reflectance values (previously sRGB hex 0xe9e6df / 0xc9c6bf blew out
  // to blinding chalk-white under ACES + outputColorSpace SRGB)
  P.concreteMat = function (tint) { return surfMat("concrete", tint == null ? 0x72706b : tint, 0.9, 0.02); };
  P.plasterMat = function (tint) { return surfMat("plaster", tint == null ? 0x8e8b85 : tint, 0.86, 0.0); };
  P.woodMat = function (tint) { return surfMat("wood", tint == null ? 0x685036 : tint, 0.7, 0.0); };
  P.steelMat = function (tint) { return surfMat("metal", tint == null ? 0x5c6268 : tint, 0.55, 0.35); };

  function canvasTex(w, h, paint, srgb) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    paint(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, CBZ.renderer && CBZ.renderer.capabilities ? CBZ.renderer.capabilities.getMaxAnisotropy() : 1);
    if (srgb !== false && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return CBZ.freeCanvasAfterUpload ? CBZ.freeCanvasAfterUpload(t) : t;
  }
  P.canvasTex = canvasTex;
  P.deckMat = function (tint) {
    return once("deck|" + (tint || 0), function () {
      const tex = canvasTex(256, 256, function (x, W, H) {
        const n = 7, bw = W / n;
        for (let i = 0; i < n; i++) {
          const k = hash01(i * 7.3, 11, 401);
          x.fillStyle = "rgb(" + ((150 + k * 40) | 0) + "," + ((118 + k * 30) | 0) + "," + ((80 + k * 22) | 0) + ")";
          x.fillRect(i * bw, 0, bw, H);
          x.globalAlpha = 0.18;
          for (let s = 0; s < 14; s++) {
            x.fillStyle = hash01(i, s, 403) > 0.5 ? "#4a3522" : "#e8d2ad";
            x.fillRect(i * bw + 2 + hash01(i, s, 402) * (bw - 4), 0, 1, H);
          }
          x.globalAlpha = 1;
          x.fillStyle = "#1c1814";
          x.fillRect(i * bw + bw - 2, 0, 2, H);
        }
      });
      return new THREE.MeshLambertMaterial({ color: tint || 0xffffff, map: tex });
    });
  };
  // trapezoidal profiled steel sheet: ribs along V at 1/7 m pitch
  P.corrugatedMat = function (tint) {
    return once("corr|" + tint, function () {
      const tex = canvasTex(112, 16, function (x, W, H) {
        for (let px = 0; px < W; px++) {
          const ph = (px % 16) / 16;
          const l = ph < 0.3 ? 1.0 : ph < 0.45 ? 0.72 : ph < 0.8 ? 0.86 : 0.62;
          const v = Math.round(200 * l);
          x.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          x.fillRect(px, 0, 1, H);
        }
      });
      const m = new THREE.MeshStandardMaterial({ color: tint, map: tex, roughness: 0.55, metalness: 0.35, envMap: CBZ.ENV || null });
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.10);
      return m;
    });
  };
  // Split the visible wall and collision at the same opening edges. A cut
  // is [left, right, sill, head] in the wall's local horizontal coordinate.
  function punchedWall(width, height, cuts, block) {
    const xs = [-width / 2, width / 2];
    for (const c of cuts) xs.push(c[0], c[1]);
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      const a = xs[i - 1], b = xs[i], x = (a + b) / 2;
      if (b - a < 0.001) continue;
      let bottom = 0;
      for (const c of cuts.filter(c => x > c[0] && x < c[1]).sort((a, b) => a[2] - b[2])) {
        if (bottom < c[2]) block(x, b - a, bottom, c[2]);
        bottom = Math.max(c[3], bottom);
      }
      if (bottom < height) block(x, b - a, bottom, height);
    }
  }
  function pavilion(b, wall, pane) {
    const dw = b.door ? b.door.w / 2 : 0;
    for (const side of [false, true]) for (const sign of [-1, 1]) {
      const width = side ? b.d : b.w, edge = sign * ((side ? b.w : b.d) / 2 - 0.11);
      const door = !side && sign > 0 && dw, holes = door ? [[-dw, dw, 0, b.door.h]] : [];
      for (const floor of [0, 3.4]) {
        const lo = floor + 0.86, hi = floor + 2.91;
        if (hi > b.h - 0.18) continue;
        for (const s of [-1, 1]) {
          const a = door && !floor ? dw + 0.34 : 0.21, z = width / 2 - 0.48, x = s * (a + z) / 2;
          holes.push([x - (z - a) / 2, x + (z - a) / 2, lo, hi]);
          if (pane) pane(side ? edge : x, side ? x : edge, z - a, lo, hi, side);
        }
      }
      punchedWall(width, b.h, holes, (t, w, lo, hi) =>
        wall(side ? edge : t, side ? t : edge, side ? 0.22 : w, side ? w : 0.22, lo, hi));
    }
  }
  function addKitGlass(grp, o, x, y, z, w, h, d, lyaw, solid, lrx) {
    if (!CBZ.addBreakableGlass || !o || !o.worldPt) return false;
    CBZ.addBreakableGlass(grp, {
      x: x, y: y, z: z, w: w, h: h, d: d,
      yaw: (o.worldYaw || 0) + (lyaw || 0), localYaw: lyaw || 0, localRx: lrx || 0,
      worldPt: o.worldPt, oy: o.worldY || 0, solid: !!solid, view: true, maxBayW: 2.6, maxBayH: 3.3,
    });
    return true;
  }
  P.glassMat = function (opacity) {
    return once("glass|" + (opacity || 0.45), function () {
      return (CBZ.cityViewGlassMat && CBZ.cityViewGlassMat())
        || (CBZ.glass ? CBZ.glass({ opacity: opacity || 0.45, side: THREE.DoubleSide })
        : new THREE.MeshLambertMaterial({ color: 0x9fc7df, transparent: true, opacity: opacity || 0.45, side: THREE.DoubleSide }));
    });
  };
  // terrazzo: the floor of every terminal hall in the world
  P.terrazzoMat = function () {
    return once("terrazzo", function () {
      const tex = canvasTex(256, 256, function (x, W, H) {
        x.fillStyle = "#cfcac1"; x.fillRect(0, 0, W, H);
        for (let i = 0; i < 2600; i++) {
          const h = hash01(i, 7, 611), r = 0.6 + hash01(i, 3, 612) * 1.8;
          x.fillStyle = h < 0.45 ? "#9d978d" : h < 0.8 ? "#e8e4dc" : h < 0.93 ? "#7c8288" : "#b59a78";
          x.fillRect(hash01(i, 1, 613) * W, hash01(i, 2, 614) * H, r, r);
        }
        // brass divider strips on a 2 m grid (the texture is 2 m)
        x.fillStyle = "#a88f5a"; x.fillRect(0, 0, W, 2); x.fillRect(0, 0, 2, H);
      });
      // (the colour is a multiplier: at full white the lit floor burned out to
      // blank paper and the chips and brass strips vanished)
      return new THREE.MeshStandardMaterial({ color: 0x646464, map: tex, roughness: 0.35, metalness: 0.0, envMap: CBZ.ENV || null });
    });
  };
  // profiled metal cladding panel in a colour (hangars, sheds, gables)
  P.cladMat = function (tint) { return P.corrugatedMat(tint); };
  P.cladMat2 = function (tint) {
    return once("clad2|" + tint, function () {
      const base = P.corrugatedMat(tint);
      const m = new THREE.MeshStandardMaterial({ color: base.color, map: base.map, roughness: 0.55, metalness: 0.35, envMap: CBZ.ENV || null, side: THREE.DoubleSide });
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.10);
      return m;
    });
  };

  /* ---- THE NIGHT. Airfield lamps are LAMPS: dark lenses by day, lit at
     night. One slow updater drives every registered material off
     core/daynight.js's CBZ.nightAmount; `op` materials (floodlight pools on
     the apron) fade their opacity instead. A material whose root has been
     detached after being seen is dropped (world rebuild / streamer park). */
  const glow = [];
  const anims = [];                 // per-frame animated parts (radar, flashers)
  let hooked = false, glowT = 0;
  function hook() {
    if (hooked || !CBZ.onUpdate) return;
    hooked = true;
    CBZ.onUpdate(48.5, function (dt) {
      if (CBZ.game && CBZ.game.mode !== "city") return;
      dt = dt || 0;
      glowT -= dt;
      const n = Math.max(0, Math.min(1, CBZ.litAmount == null ? 0 : CBZ.litAmount));
      if (glowT <= 0) {
        glowT = 0.5;
        for (let i = glow.length - 1; i >= 0; i--) {
          const e = glow[i];
          if (e.root) {
            if (e.root.parent) e.seen = true;
            else if (e.seen) { glow.splice(i, 1); continue; }
          }
          if (e.op) e.m.opacity = e.m._afDay + (e.m._afNight - e.m._afDay) * n;
          else e.m.emissiveIntensity = e.m._afDay + (e.m._afNight - e.m._afDay) * n;
        }
      }
      for (let i = anims.length - 1; i >= 0; i--) {
        const a = anims[i];
        if (a.root) {
          if (a.root.parent) a.seen = true;
          else if (a.seen) { anims.splice(i, 1); continue; }
          else continue;
        }
        a.fn(dt, n);
      }
    });
  }
  P.glow = function (m, dayEi, nightEi, root) {
    if (!m) return m;
    m._afDay = dayEi; m._afNight = nightEi;
    m.emissiveIntensity = dayEi;
    glow.push({ m: m, root: root || null, seen: false, op: false });
    hook();
    return m;
  };
  P.glowOpacity = function (m, dayOp, nightOp, root) {
    m._afDay = dayOp; m._afNight = nightOp; m.opacity = dayOp;
    glow.push({ m: m, root: root || null, seen: false, op: true });
    hook();
    return m;
  };
  P.animate = function (root, fn) { anims.push({ root: root, fn: fn, seen: false }); hook(); };
  // a fresh lamp material (glowing colour), day/night driven
  function lamp(color, dayEi, nightEi, root) {
    const m = mat(color, { emissive: color, ei: dayEi });
    return P.glow(m, dayEi, nightEi, root);
  }
  P.lamp = lamp;

  /* ---- THE SURFACE SHADER. The painter's geometry carries layout and paint; this adds
     what nobody paints, in the field's metres: 5 m concrete
     slabs with sealed joints and per-slab tone, asphalt aggregate and repair
     patches, rubber in both touchdown zones, worn paint, patchy mown grass.
     Surface class is read from the painted colour itself. */
  const AF_FRAG_PARS = [
    "varying vec3 vAfW;",
    "varying vec3 vAfL; uniform vec4 afRwy; uniform float afPanel; uniform float afTdz;",
    "float afH( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }",
    "float afN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); i = mod( i, 289.0 );",
    "  vec2 i1 = mod( i + 1.0, 289.0 );",
    "  return mix( mix( afH( i ), afH( vec2( i1.x, i.y ) ), f.x ), mix( afH( vec2( i.x, i1.y ) ), afH( i1 ), f.x ), f.y ); }",
  ].join("\n");
  const AF_FRAG = [
    "{",
    "  vec2 afLo = vAfL.xy, afP = afLo + 900.0;",
    "  float afD = length( vAfW + viewMatrix[3].xyz * mat3( viewMatrix ) );",
    "  float afNear = 1.0 - smoothstep( 50.0, 200.0, afD );",
    "  vec3 afC = diffuseColor.rgb;",
    "  vec3 afS = sRGBTransferOETF( vec4( afC, 1.0 ) ).rgb;",
    "  float afL = dot( afS, vec3( 0.299, 0.587, 0.114 ) );",
    "  float afLl = dot( afC, vec3( 0.299, 0.587, 0.114 ) );",
    "  float afGr = smoothstep( 0.03, 0.09, afS.g - max( afS.r, afS.b ) );",
    "  float afYe = smoothstep( 0.25, 0.45, afS.r - afS.b ) * ( 1.0 - afGr );",
    "  float afWh = smoothstep( 0.70, 0.80, afL ) * ( 1.0 - afYe );",
    "  float afPt = max( afWh, afYe );",
    "  float afCo = smoothstep( 0.40, 0.47, afL ) * ( 1.0 - smoothstep( 0.66, 0.74, afL ) ) * ( 1.0 - afGr ) * ( 1.0 - afYe );",
    "  float afAs = ( 1.0 - smoothstep( 0.30, 0.40, afL ) ) * ( 1.0 - afGr ) * ( 1.0 - afYe );",
    "  float afF = afN( afP * 6.0 ), afM = afN( afP * 0.9 + 5.3 ), afB = afN( afP * 0.09 + 1.7 );",
    "  vec2 afG = afLo / afPanel; vec2 afCell = floor( afG );",
    "  vec2 afFr = abs( fract( afG ) - 0.5 ) * afPanel;",
    "  float afE = afPanel * 0.5 - max( afFr.x, afFr.y );",
    "  float afJw = 0.014 + afD * 0.0011;",
    "  float afJ = ( 1.0 - smoothstep( afJw * 0.5, afJw * 1.6, afE ) ) * min( 1.0, 0.03 / afJw ) * ( 1.0 - smoothstep( 110.0, 220.0, afD ) );",
    "  float afTint = 1.0 + ( afH( mod( afCell, 289.0 ) + 7.0 ) - 0.5 ) * 0.11;",
    "  float afEdge = 1.0 - 0.08 * ( 1.0 - smoothstep( 0.0, 0.5, afE ) );",
    "  float afSt = smoothstep( 0.60, 0.86, afN( afP * 0.19 + 9.1 ) * 0.62 + afM * 0.38 );",
    "  vec2 afDc = floor( afP / 1.4 ); vec2 afDp = fract( afP / 1.4 ) - 0.5;",
    "  float afSp = step( 0.955, afH( mod( afDc, 289.0 ) + 3.7 ) ) * ( 1.0 - smoothstep( 0.10, 0.34, length( afDp ) * ( 0.75 + afH( mod( afDc, 289.0 ) + 1.3 ) * 0.7 ) ) );",
    "  float afCk = afTint * afEdge * ( 1.0 - afJ * 0.5 ) * ( 1.0 - afSt * 0.20 ) * ( 1.0 - afSp * 0.38 )",
    "    * ( 1.0 + ( afF - 0.5 ) * 0.14 * afNear ) * ( 1.0 + ( afB - 0.5 ) * 0.10 );",
    "  float afPc = afH( mod( floor( afLo / vec2( 4.5, 3.2 ) ), 289.0 ) + 11.0 );",
    "  float afAk = ( 1.0 + ( afF - 0.5 ) * 0.24 * afNear ) * ( 1.0 + ( afM - 0.5 ) * 0.10 ) * ( 1.0 + ( afB - 0.5 ) * 0.14 ) * ( afPc > 0.965 ? 0.84 : 1.0 );",
    "  float afGk = ( 0.84 + 0.30 * afN( afP * 0.35 + 2.0 ) ) * ( 1.0 + ( afF - 0.5 ) * 0.26 * afNear );",
    "  float afDry = smoothstep( 0.55, 0.82, afB ) * 0.45 * afGr;",
    "  float afWr = smoothstep( 0.52, 0.88, afN( afP * 1.9 + 4.0 ) * 0.7 + afF * 0.3 );",
    "  float afPk = ( 1.0 - afWr * 0.26 ) * ( 1.0 + ( afF - 0.5 ) * 0.10 * afNear );",
    "  float afK = 1.0 + afCo * ( afCk - 1.0 ) + afAs * ( afAk - 1.0 ) + afGr * ( afGk - 1.0 ) + afPt * ( afPk - 1.0 );",
    "  afC = mix( afC, vec3( afLl * 1.22, afLl * 1.08, afLl * 0.62 ), afDry );",
    "  afC = mix( afC, afC * vec3( 0.90, 0.88, 0.84 ), afSt * afCo * 0.6 );",
    // runway rubber: tyre deposits down the wheel tracks of both touchdown zones
    "  float afIn = step( afRwy.x, afLo.x ) * step( afLo.x, afRwy.y ) * step( abs( afLo.y - afRwy.z ), afRwy.w );",
    "  float afDe = min( afLo.x - afRwy.x, afRwy.y - afLo.x );",
    "  float afTq = ( afDe - afTdz ) / 150.0;",
    "  float afTz = exp( -afTq * afTq );",
    "  float afTr = 1.0 - smoothstep( afRwy.w * 0.12, afRwy.w * 0.55, abs( afLo.y - afRwy.z ) );",
    "  float afSk = afN( vec2( afLo.x * 0.03, afLo.y * 2.3 ) + 50.0 ) * 0.6 + afN( vec2( afLo.x * 0.18, afLo.y * 5.0 ) + 50.0 ) * 0.4;",
    "  float afRb = afIn * afTz * afTr * smoothstep( 0.30, 0.78, afSk );",
    "  afK *= 1.0 - afRb * 0.6;",
    "  diffuseColor.rgb = afC * afK;",
    "  diffuseColor.a *= clamp( vAfL.z / ( afD * 0.0014 + 0.0001 ), 0.0, 1.0 );",
    "}",
  ].join("\n");
  /* surfaceMaterial(opts): opts.rwy = [x0, x1, zc, halfW] in field-local metres. The colour is the painter's (corner by corner),
     and so is how wide the thing is: a line narrower than a point of the picture thins out instead of glittering. */
  P.surfaceMaterial = function (opts) {
    opts = opts || {};
    // (all of it lies in one plane and is drawn in the order it was painted: last of the solid things, tested against them, and
    //  writing no depth, so nothing flickers. Land, planes and people are in the depth already)
    // (no slope in its offset: seen flat along the ground that is a whole point of the picture, more than the five centimetres a floor
    //  lies over it, and from twenty metres on the lawn lay over the terrazzo. The land is pushed back by its own)
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 });
    m.name = "airfield-ground";
    const r = opts.rwy || [-1, -1, 0, 0];
    const U = { afRwy: { value: new THREE.Vector4(r[0], r[1], r[2], r[3]) }, afPanel: { value: opts.panel || 5 }, afTdz: { value: opts.tdz || 300 } };
    m.onBeforeCompile = function (sh) {
      if (sh.fragmentShader.indexOf("#include <color_fragment>") < 0 || sh.vertexShader.indexOf("#include <project_vertex>") < 0) return;
      for (const k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aWide;\nvarying vec3 vAfW;\nvarying vec3 vAfL;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvAfW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vAfL = vec3( transformed.x, transformed.z, aWide );");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + AF_FRAG_PARS)
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + AF_FRAG);
    };
    m.customProgramCacheKey = function () { return "airfield-surface-v4"; };
    m.userData.afUniforms = U;
    return m;
  };

  /* ---- THE PAINTER. What is painted is geometry, in the field's own metres, each piece over the one before it.
     It was one canvas over a kilometre of ground: 42 MB on a desktop, and a phone, which keeps no picture larger than
     256 x 256 points' worth (core/texfree.js), got three metres a point of it: no line, no number, one pale sheet
     (Eli's airport, 2026-12-24). Now a line is sharp at your feet and the whole field weighs half a megabyte. */
  const STROKES = {                                      // letters as one paints them on a road: strokes in a box 0..1 across, 0..1 down
    0: [[0, 0, 1, 0, 1, 1, 0, 1, 0, 0]], 1: [[.25, .15, .55, 0, .55, 1]], 2: [[0, 0, 1, 0, 1, .5, 0, .5, 0, 1, 1, 1]], 3: [[0, 0, 1, 0, 1, 1, 0, 1], [.2, .5, 1, .5]],
    4: [[.7, 1, .7, 0, 0, .66, 1, .66]], 5: [[1, 0, 0, 0, 0, .46, 1, .46, 1, 1, 0, 1]], 6: [[1, 0, 0, 0, 0, 1, 1, 1, 1, .5, 0, .5]], 7: [[0, 0, 1, 0, .4, 1]], 8: [[0, 0, 1, 0, 1, 1, 0, 1, 0, 0], [0, .5, 1, .5]], 9: [[1, .5, 0, .5, 0, 0, 1, 0, 1, 1, 0, 1]],
    "-": [[.1, .5, .9, .5]], A: [[0, 1, .5, 0, 1, 1], [.2, .66, .8, .66]], C: [[1, 0, 0, 0, 0, 1, 1, 1]], I: [[.5, 0, .5, 1]], L: [[0, 0, 0, 1, 1, 1]], R: [[0, 1, 0, 0, 1, 0, 1, .5, 0, .5, 1, 1]], T: [[0, 0, 1, 0], [.5, 0, .5, 1]], X: [[0, 0, 1, 1], [1, 0, 0, 1]],
  };
  function bytes(a) { const o = new Uint8Array(a.length); for (let i = 0; i < o.length; i++) o[i] = Math.round(a[i]); return o; }
  P.painter = function () {
    const pos = [], col = [], wide = [], tmp = new THREE.Color();
    function face(pts, color, alpha, w) {                // a fan from its first corner
      CBZ.groundLinear ? CBZ.groundLinear(color, tmp) : tmp.setHex(color);
      const c = [tmp.r * 255, tmp.g * 255, tmp.b * 255, (alpha == null ? 1 : alpha) * 255];
      let area = 0; for (let i = 1; i + 1 < pts.length; i++) area += (pts[i][0] - pts[0][0]) * (pts[i + 1][1] - pts[0][1]) - (pts[i + 1][0] - pts[0][0]) * (pts[i][1] - pts[0][1]);
      for (let i = 1; i + 1 < pts.length; i++) for (const q of area > 0 ? [pts[0], pts[i + 1], pts[i]] : [pts[0], pts[i], pts[i + 1]]) { pos.push(q[0], 0, q[1]); col.push(c[0], c[1], c[2], c[3]); wide.push(w); }
    }
    const api = {
      frame: function () {},
      rect: function (x, z, w, d, color, alpha, rot) {
        const c = Math.cos(rot || 0), s = Math.sin(rot || 0), at = function (u, v) { return [x + u * c - v * s, z + u * s + v * c]; };
        face([at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)], color, alpha, Math.min(w, d));
      },
      box: function (x0, z0, x1, z1, color, alpha) { api.rect((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(z1 - z0), color, alpha); },
      poly: function (pts, color, alpha) { face(pts, color, alpha, 10); },
      line: function (pts, width, color, dash, alpha) {
        let left = dash && dash.length ? dash[0] : Infinity, on = true, k = 0;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, h = width / 2, o = pts.length > 2 ? Math.min(h, 0.06) : 0;
          for (let t = 0; t < l - 1e-6;) { const n = Math.min(l - t, left); if (on) { const s = t - (t ? 0 : o), e = t + n + (t + n >= l - 1e-6 ? o : 0), at = function (q, v) { return [a[0] + ux * q - uz * v, a[1] + uz * q + ux * v]; }; face([at(s, -h), at(e, -h), at(e, h), at(s, h)], color, alpha, width); } t += n; left -= n; if (left < 1e-6) { on = !on; k++; left = dash[k % dash.length]; } }
        }
      },
      arc: function (x, z, r, a0, a1, width, color, dash) { const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) * r / 1.5)), L = []; for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; L.push([x + Math.cos(t) * r, z + Math.sin(t) * r]); } api.line(L, width, color, dash); },
      // painted letters, cap height in metres; rot turns them to be read from a direction; widthM stretches to a width
      text: function (str, x, z, sizeM, rot, color, widthM) {
        str = String(str); const c = Math.cos(rot || 0), s = Math.sin(rot || 0), n = str.length, cw = widthM ? widthM / (n + (n - 1) * 0.35) : sizeM * 0.55, gap = cw * 0.35, W = n * cw + (n - 1) * gap, th = Math.min(cw * 0.3, sizeM * 0.17);
        for (let i = 0; i < n; i++) for (const q of STROKES[str[i]] || []) { const L = []; for (let k = 0; k < q.length; k += 2) { const u = -W / 2 + i * (cw + gap) + th / 2 + q[k] * (cw - th), v = -sizeM / 2 + th / 2 + q[k + 1] * (sizeM - th); L.push([x + u * c - v * s, z + u * s + v * c]); }
          for (let k = 1; k < L.length; k++) { const a = L[k - 1], b = L[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = th / 2 / l; api.line([[a[0] + (a[0] - b[0]) * e, a[1] + (a[1] - b[1]) * e], [b[0] + (b[0] - a[0]) * e, b[1] + (b[1] - a[1]) * e]], th, color); } }
      },
      geometry: function (g) { return drain(api.laid(g)); },
      laid: function* (g) {
        g = g || new THREE.BufferGeometry(); const n = pos.length / 3, nor = new Int8Array(n * 3); for (let i = 1; i < nor.length; i += 3) nor[i] = 127;
        yield* rest(); const p = new THREE.Float32BufferAttribute(pos, 3), w = new THREE.Float32BufferAttribute(wide, 1); yield* rest(); const c = new THREE.BufferAttribute(bytes(col), 4, true); yield* rest();
        g.setAttribute("position", p); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true)); g.setAttribute("color", c); g.setAttribute("aWide", w); yield* rest(); g.computeBoundingSphere(); yield* rest(); g.computeBoundingBox(); return g;
      },
    };
    return api;
  };

  /* ==============================================================
     THE PAINT — ICAO Annex 14 chapter 5, at this runway's numbers.
     Every call speaks the field's local metres.
     ============================================================== */
  const C = {
    GRASS: 0x54683f, GRASS_MOW: 0x86a56a, STRIP: 0x5d7444, SHOULDER: 0x3a3d40,
    RUNWAY: 0x2c2f33, TARMAC: 0x3c3f44, CONCRETE: 0x8f8d87, CONCRETE2: 0x9a978f,
    WHITE: 0xe6e9ec, YELLOW: 0xd8b53a, RED: 0xb8322a, BLACK: 0x1c1d1f,
    WALK: 0xa9a7a0, ROAD: 0x45484c, KERB: 0xb3afa6,
  };
  P.COLORS = C;

  // how many threshold stripes a runway of this width carries (ICAO 5.2.4.6)
  function thresholdStripes(w) {
    if (w >= 60) return 16;
    if (w >= 45) return 12;
    if (w >= 30) return 8;
    if (w >= 23) return 6;
    return 4;
  }
  // aiming point: distance from threshold, stripe length, width (ICAO 5.2.5 table)
  function aimingPoint(lda) {
    if (lda < 800) return { at: 150, len: 30, w: 4 };
    if (lda < 1200) return { at: 250, len: 45, w: 6 };
    if (lda < 2400) return { at: 300, len: 45, w: 6 };
    return { at: 400, len: 60, w: 10 };
  }
  // touchdown-zone marking pairs by landing distance (ICAO 5.2.6.3)
  function tdzPairs(lda) {
    if (lda < 900) return 1;
    if (lda < 1200) return 2;
    if (lda < 1500) return 3;
    if (lda < 2400) return 4;
    return 6;
  }
  P.runwayRules = { thresholdStripes: thresholdStripes, aimingPoint: aimingPoint, tdzPairs: tdzPairs };

  // the resolved marking plan for one runway — pure numbers, so the node check
  // can read exactly what gets painted
  P.runwayPlan = function (len, w) {
    const H = len / 2;
    const n = thresholdStripes(w), per = n / 2;
    const stripes = [];
    // stripes 1.8 wide at 1.8 spacing, double spacing across the centreline
    for (let k = 0; k < per; k++) {
      const c = REAL.thrGap + REAL.thrStripeW / 2 + k * (REAL.thrStripeW + REAL.thrGap);
      stripes.push(c, -c);
    }
    const ap = aimingPoint(len);
    const inner = w >= 45 ? 18 : w >= 30 ? 14 : 9;   // lateral spacing between inner edges
    const tdz = [];
    const want = tdzPairs(len);
    const pattern = [3, 3, 2, 2, 1, 1];
    for (let k = 1; k <= 6 && tdz.length < want; k++) {
      const d = 150 * k;
      if (d + REAL.tdzStripeL > H - 20) break;
      if (d > ap.at - 50 && d < ap.at + ap.len + 50) continue;   // within 50 m of the aiming point
      tdz.push({ d: d, n: pattern[k - 1] });
    }
    const desigD = REAL.thrStartIn + REAL.thrStripeL + REAL.designatorGap + REAL.designatorH / 2;
    return {
      H: H, w: w, stripes: stripes, stripeD0: REAL.thrStartIn,
      desigD: desigD, aim: ap, inner: inner, tdz: tdz,
      clFrom: desigD + REAL.designatorH / 2 + 12,
    };
  };

  function fillet(PA, cx, cz, sx, sz, R, color) {
    const ccx = cx + sx * R, ccz = cz + sz * R;
    const pts = [[cx, cz], [cx + sx * R, cz]];
    for (let i = 1; i < 12; i++) {
      const t = (i / 12) * Math.PI / 2;
      pts.push([ccx - sx * R * Math.sin(t), ccz - sz * R * Math.cos(t)]);
    }
    pts.push([cx, cz + sz * R]);
    PA.poly(pts, color);
  }
  P.fillet = fillet;

  // a yellow guidance line that turns off one straight onto another, both
  // ways: from a line along X at z=z0 onto a line along Z at x=x0 heading +dz
  function leadArcs(PA, x0, z0, dz, R, w, color) {
    // centres (x0 +/- R, z0 + dz*R)
    const cz = z0 + dz * R;
    for (const s of [-1, 1]) {
      const cx = x0 + s * R;
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const t = (i / 16) * Math.PI / 2;
        // from (x0, cz) round to (cx, z0)
        pts.push([cx - s * R * Math.cos(t), cz - dz * R * Math.sin(t)]);
      }
      PA.line(pts, w, color);
    }
  }
  P.leadArcs = leadArcs;

  /* paintField(PA, ap, L): the whole movement area. L is the resolved
     layout from buildAirfield (runway, taxiways, connectors, aprons,
     stands). */
  P.paintField = parts(function* (PA, ap, L) {
    const H = L.H, RW = L.RW, TW = L.taxiW, tz = L.taxiZ;
    const plan = P.runwayPlan(ap.runway.len, RW);
    L.plan = plan;
    yield* rest();
    // ---- graded strip + shoulders + blast pads + runway
    if (!L.wild) PA.rect(0, 0, 2 * H + 2 * L.blast + 40, RW + L.strip, C.STRIP, 0.7);
    PA.rect(0, 0, 2 * H + 2 * L.blast, RW + 2 * REAL.shoulder, C.SHOULDER);
    PA.rect(0, 0, 2 * H, RW, C.RUNWAY);
    yield* rest();
    // ---- the parallel taxiway, with its paved shoulders
    PA.rect((L.taxiX0 + L.taxiX1) / 2, tz, L.taxiX1 - L.taxiX0 + 20, TW + 2 * REAL.taxiShoulder, C.SHOULDER);
    PA.rect((L.taxiX0 + L.taxiX1) / 2, tz, L.taxiX1 - L.taxiX0, TW, C.TARMAC);
    yield* rest();
    // ---- connectors, with 25 m fillets at both pavements
    for (const cx of L.conns) { yield* rest();
      const z0 = RW / 2, z1 = tz - TW / 2;
      PA.rect(cx, (z0 + z1) / 2, TW + 2 * REAL.taxiShoulder, z1 - z0, C.SHOULDER);
      PA.rect(cx, (z0 + z1) / 2, TW, z1 - z0 + 0.5, C.TARMAC);
      for (const s of [-1, 1]) {
        fillet(PA, cx + s * TW / 2, z0, s, 1, 22, C.TARMAC);
        fillet(PA, cx + s * TW / 2, z1, s, -1, 22, C.TARMAC);
      }
    }
    yield* rest();
    // ---- aprons (concrete) and any extra paved areas
    for (const a of L.aprons) PA.box(a.x0, a.z0, a.x1, a.z1, a.color || C.CONCRETE);
    for (const a of L.paved || []) PA.box(a.x0, a.z0, a.x1, a.z1, a.color || C.TARMAC);
    // apron meets the taxiway: fillet the apron's taxiway-side corners
    for (const a of L.aprons) {
      if (Math.abs(a.z0 - (tz + TW / 2)) < 3) {
        fillet(PA, a.x0, a.z0, -1, 1, 12, a.color || C.CONCRETE);
        fillet(PA, a.x1, a.z0, 1, 1, 12, a.color || C.CONCRETE);
      }
    }

    yield* rest();
    // ================= RUNWAY PAINT =================
    const W = C.WHITE, Y = C.YELLOW;
    // side stripes, 0.9 m, the full length
    for (const s of [-1, 1]) PA.line([[-H, s * (RW / 2 - REAL.sideW / 2)], [H, s * (RW / 2 - REAL.sideW / 2)]], REAL.sideW, W);
    // centreline 30 on / 20 off, 0.9 wide, between the designators
    {
      const x0 = -H + plan.clFrom, x1 = H - plan.clFrom;
      const n = Math.floor((x1 - x0 + REAL.clGap) / (REAL.clStripeL + REAL.clGap));
      const used = n * (REAL.clStripeL + REAL.clGap) - REAL.clGap;
      let x = (x0 + x1) / 2 - used / 2;
      for (let i = 0; i < n; i++, x += REAL.clStripeL + REAL.clGap) PA.rect(x + REAL.clStripeL / 2, 0, REAL.clStripeL, REAL.clW, W);
    }
    for (const e of ap.ends) { yield* rest();
      const sg = e.sign;                        // threshold at local x = sg * H
      const at = function (d) { return sg * (H - d); };
      // threshold stripes
      for (const c of plan.stripes) PA.rect(at(plan.stripeD0 + REAL.thrStripeL / 2), c, REAL.thrStripeL, REAL.thrStripeW, W);
      // designator, 9 m tall, read from the approach
      PA.text(e.name, at(plan.desigD), 0, REAL.designatorH, -sg * Math.PI / 2, W, 7.5);
      // aiming point
      for (const s of [-1, 1]) {
        PA.rect(at(plan.aim.at + plan.aim.len / 2), s * (plan.inner / 2 + plan.aim.w / 2), plan.aim.len, plan.aim.w, W);
      }
      // touchdown zone pairs
      for (const t of plan.tdz) {
        for (const s of [-1, 1]) for (let k = 0; k < t.n; k++) {
          const lat = plan.inner / 2 + REAL.tdzStripeW / 2 + k * (REAL.tdzStripeW + REAL.tdzGap);
          PA.rect(at(t.d + REAL.tdzStripeL / 2), s * lat, REAL.tdzStripeL, REAL.tdzStripeW, W);
        }
      }
      // blast pad: yellow chevrons pointing at the threshold, 30 m pitch
      for (let d = 15; d < L.blast - 5; d += 30) {
        const x = sg * (H + d);
        for (const s of [-1, 1]) PA.line([[x + sg * 12, s * (RW / 2 - 1.5)], [x, 0]], 0.9, Y);
      }
    }
    yield* rest();
    // ================= TAXIWAY PAINT =================
    const TL = 0.3;                              // yellow line width (enhanced)
    PA.line([[L.taxiX0 + 10, tz], [L.taxiX1 - 10, tz]], TL, Y);
    for (const cx of L.conns) { yield* rest();
      PA.line([[cx, tz - 30], [cx, 30]], TL, Y);
      leadArcs(PA, cx, tz, -1, 30, TL, Y);      // off the parallel taxiway
      leadArcs(PA, cx, 0, 1, 30, TL, Y);        // onto the runway centreline (lead-on, yellow)
      // runway-holding position, pattern A: two solid (taxiway side) + two dashed
      const hz = L.holdZ;
      const hx0 = cx - TW / 2, hx1 = cx + TW / 2;
      PA.line([[hx0, hz + 1.5], [hx1, hz + 1.5]], TL, Y);
      PA.line([[hx0, hz + 0.9], [hx1, hz + 0.9]], TL, Y);
      PA.line([[hx0, hz + 0.3], [hx1, hz + 0.3]], TL, Y, [0.9, 0.9]);
      PA.line([[hx0, hz - 0.3], [hx1, hz - 0.3]], TL, Y, [0.9, 0.9]);
      // the holding position is repeated in paint: mandatory marking, red
      // box with the runway designation, taxiway side of the bars
      for (const s of [-1, 1]) {
        PA.rect(cx + s * 5.5, hz + 6.5, 7, 3.2, C.RED);
        PA.text(ap.runwayName.replace("/", "-"), cx + s * 5.5, hz + 6.5, 1.6, 0, W, 5.6);
      }
    }
    yield* rest();
    // ================= STANDS =================
    for (let i = 0; i < L.stands.length; i++) { yield* rest();
      const st = L.stands[i];
      const R = 35;
      // lead-in off the taxiway centreline, both directions, then straight to the stop
      leadArcs(PA, st.lx, tz, 1, R, TL, Y);
      PA.line([[st.lx, tz + R], [st.lx, st.stopZ]], TL, Y);
      // a nose-wheel stop bar per type (a MARS stand: the short bar for the
      // narrowbody, the long one for the widebody)
      for (const sp of st.stops || [{ z: st.stopZ }]) PA.rect(st.lx, sp.z, sp.type === "narrowbody" ? 3 : 5, 0.3, Y);
      // stand number, read from the taxiway, on its black box
      PA.rect(st.lx + 5, tz + R + 6, 4.2, 4.8, C.BLACK);
      PA.text(st.num, st.lx + 5, tz + R + 6, 3.2, Math.PI, Y);
      // the stand's red safety envelope: wingtip lines each side
      const half = L.span / 2 + 3.75;
      for (const s of [-1, 1]) PA.line([[st.lx + s * half, tz + TW / 2 + 8], [st.lx + s * half, st.headZ]], 0.2, C.RED);
      // equipment restraint line across the head of the stand
      PA.line([[st.lx - half, st.erlZ], [st.lx + half, st.erlZ]], 0.2, C.RED, [2, 1]);
      if (st.bridge && st.bridge.col) {
        // bridge drive-wheel parking box, hatched red
        const b = st.bridge.col;
        PA.line([[b.x - 2.4, b.z - 1.6], [b.x + 2.4, b.z - 1.6], [b.x + 2.4, b.z + 1.6], [b.x - 2.4, b.z + 1.6], [b.x - 2.4, b.z - 1.6]], 0.2, C.RED);
        for (let k = -2; k <= 2; k++) PA.line([[b.x + k * 1.1 - 0.7, b.z - 1.5], [b.x + k * 1.1 + 0.7, b.z + 1.5]], 0.12, C.RED);
      }
    }
    // head-of-stand service road: edge lines + dashed centre
    if (L.hsRoad) {
      const r = L.hsRoad;
      for (const z of [r.z - r.w / 2, r.z + r.w / 2]) PA.line([[r.x0, z], [r.x1, z]], 0.15, W);
      PA.line([[r.x0, r.z], [r.x1, r.z]], 0.12, W, [3, 3]);
    }
  });

  /* ==============================================================
     AIRFIELD SIGNS — one atlas per field, one mesh for every face.
     Mandatory: white on red (a runway). Location: yellow on black
     (the taxiway you are on). Direction: black on yellow with an
     arrow. Real wording only.
     ============================================================== */
  const SIGN_STYLE = {
    mand: { bg: "#b8231e", fg: "#ffffff", border: "#ffffff" },
    loc: { bg: "#111214", fg: "#f2c400", border: "#f2c400" },
    dir: { bg: "#f2c400", fg: "#111214", border: null },
  };
  P.signs = parts(function* (parent, list, root) {
    if (!list.length) return null;
    const ROWH = 64, AW = 1024;
    const rows = [];
    let cx = 0, cy = 0;
    const cvs = document.createElement("canvas");
    cvs.width = AW; cvs.height = Math.max(64, Math.ceil(list.length / 4) * ROWH * 2);
    const x = cvs.getContext("2d");
    x.fillStyle = "#000"; x.fillRect(0, 0, cvs.width, cvs.height);
    const faces = [];
    for (const s of list) { yield* rest();
      const panels = s.panels;
      // each panel: [kind, text]
      const pw = panels.map(function (p) { return Math.max(1.0, p[1].length * 0.62 + 0.5); });
      const totalM = pw.reduce(function (a, b) { return a + b; }, 0);
      const px = Math.ceil(totalM * ROWH);
      if (cx + px > AW) { cx = 0; cy += ROWH; }
      if (cy + ROWH > cvs.height) break;
      let ox = cx;
      for (let k = 0; k < panels.length; k++) { yield* rest();
        const st = SIGN_STYLE[panels[k][0]] || SIGN_STYLE.loc;
        const w = Math.round(pw[k] * ROWH);
        x.fillStyle = st.bg; x.fillRect(ox, cy, w, ROWH);
        if (st.border) { x.strokeStyle = st.border; x.lineWidth = 3; x.strokeRect(ox + 5, cy + 5, w - 10, ROWH - 10); }
        x.fillStyle = st.fg; x.font = "700 40px Arial Narrow, Arial, sans-serif";
        x.textAlign = "center"; x.textBaseline = "middle";
        x.fillText(panels[k][1], ox + w / 2, cy + ROWH / 2 + 2);
        ox += w;
      }
      faces.push({ s: s, u0: cx / AW, u1: (cx + px) / AW, v0: 1 - (cy + ROWH) / cvs.height, v1: 1 - cy / cvs.height, wM: totalM });
      cx += px + 2;
    }
    const tex = new THREE.CanvasTexture(cvs);
    tex.anisotropy = 4;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    // painted once: the canvas goes back once it is on the GPU (core/texfree.js)
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(tex);
    const faceGeos = [], frame = [], legs = [];
    const HGT = 1.1;
    for (const f of faces) { yield* rest();
      const s = f.s, wM = f.wM;
      // the housing: a slim box on two frangible legs, face 0.35 m above grade
      const y = 0.35 + HGT / 2;
      frame.push(put(boxM(wM + 0.16, HGT + 0.16, 0.22, 1), s.x, y, s.z, s.rot || 0));
      for (const lx of [-wM / 2 + 0.3, wM / 2 - 0.3]) { yield* rest();
        const c = Math.cos(s.rot || 0), sn = Math.sin(s.rot || 0);
        legs.push(put(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 6), s.x + lx * c, 0.17, s.z - lx * sn));
      }
      for (const side of [1, -1]) { yield* rest();
        const g = new THREE.PlaneGeometry(wM, HGT);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) { yield* rest();
          const u = uv.getX(i), v = uv.getY(i);
          uv.setXY(i, f.u0 + u * (f.u1 - f.u0), f.v0 + v * (f.v1 - f.v0));
        }
        if (side < 0) g.rotateY(Math.PI);
        g.translate(0, 0, side * 0.13);
        g.rotateY(s.rot || 0);
        g.translate(s.x, y, s.z);
        faceGeos.push(g);
      }
    }
    const grp = new THREE.Group();
    grp.name = "airfield-signs";
    // signs are internally lit: a face that glows faintly by day, bright at night
    const fm = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    P.glow(fm, 0.15, 0.85, root || parent);
    yield* apart([faceGeos, frame, legs]);
    yield* merged(grp, faceGeos, fm, {});
    yield* merged(grp, frame, cmat(0x2a2c30), { cast: true });
    yield* merged(grp, legs, cmat(0xd9b43c), {});
    parent.add(grp);
    return grp;
  });

  /* ==============================================================
     AIRFIELD LIGHTING. No light objects anywhere: a lamp is a lens
     material that is nearly dark by day and bright at night.
     ============================================================== */
  const LENS = { w: 0xfff1d2, y: 0xffc94a, g: 0x46ff84, r: 0xff3b2e, b: 0x3f7dff };
  const _lensMats = new WeakMap();       // per (root, kind): a lens material lives with its field
  function lensMat(kind, root) {
    let byRoot = _lensMats.get(root);
    if (!byRoot || byRoot.dead) { byRoot = {}; _lensMats.set(root, byRoot); }
    if (!byRoot[kind]) {
      const m = lamp(LENS[kind] || LENS.w, 0.1, 1.4, root);
      m.color.multiplyScalar(0.55);
      byRoot[kind] = m;
    }
    return byRoot[kind];
  }
  function instanceAt(geo, material, list, y) {
    const im = new THREE.InstancedMesh(geo, material, list.length);
    const d = new THREE.Object3D();
    for (let i = 0; i < list.length; i++) {
      d.position.set(list[i][0], y == null ? (list[i][3] || 0) : y, list[i][1]);
      d.rotation.set(0, list[i][4] || 0, 0);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = false; im.receiveShadow = false;
    return im;
  }
  P.instanceAt = instanceAt;

  /* ELEVATED edge lights: base plate, frangible stem, housing, lens.
     pts: [x, z, kind]. */
  P.edgeLights = parts(function* (parent, pts, root) {
    const grp = new THREE.Group();
    grp.name = "airfield-edge-lights";
    if (!pts.length) return grp;
    const stemG = mergeGeos([
      put(new THREE.CylinderGeometry(0.11, 0.12, 0.035, 10), 0, 0.017, 0),
      put(new THREE.CylinderGeometry(0.028, 0.04, 0.26, 6, 1, true), 0, 0.16, 0),
      put(new THREE.CylinderGeometry(0.075, 0.06, 0.05, 10), 0, 0.30, 0),
    ]);
    const lensG = new THREE.SphereGeometry(0.068, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    lensG.translate(0, 0.325, 0);
    grp.add(instanceAt(stemG, cmat(0xd9b43c), pts, 0.06));
    const byKind = {};
    for (const p of pts) { const k = LENS[p[2]] ? p[2] : "w"; (byKind[k] = byKind[k] || []).push(p); }
    for (const k in byKind) grp.add(instanceAt(lensG, lensMat(k, root || parent), byKind[k], 0.06));
    parent.add(grp);
    return grp;
  });

  /* INSET (flush) lights: a steel ring with a raised lens, 0.3 m across —
     runway centreline, taxiway centreline, stop bars. */
  P.insetLights = parts(function* (parent, pts, root) {
    const grp = new THREE.Group();
    grp.name = "airfield-inset-lights";
    if (!pts.length) return grp;
    const ringG = new THREE.CylinderGeometry(0.16, 0.17, 0.03, 12);
    ringG.translate(0, 0.015, 0);
    const lensG = new THREE.BoxGeometry(0.12, 0.035, 0.07);
    lensG.translate(0, 0.03, 0);
    grp.add(instanceAt(ringG, cmat(0x7d8288), pts, 0.035));
    const byKind = {};
    for (const p of pts) { const k = LENS[p[2]] ? p[2] : "w"; (byKind[k] = byKind[k] || []).push(p); }
    for (const k in byKind) grp.add(instanceAt(lensG, lensMat(k, root || parent), byKind[k], 0.035));
    parent.add(grp);
    return grp;
  });

  /* APPROACH LIGHTING (MALSR pattern). stations: [{ d, x, z, dirx, dirz,
     y0, kind:'bar'|'cross'|'flash' }] already solved by the caller (it knows
     the ground, the water and what the lights must not stand in). Every
     steady station is a 5-lamp barrette on a crossarm atop a mast; the
     1000 ft station adds the crossbar; the flashers beyond fire in sequence
     toward the threshold twice a second (night only, as a real RAIL does in
     the dark). */
  P.approachLights = parts(function* (parent, stations, root) {
    const grp = new THREE.Group();
    grp.name = "approach-lights";
    const steel = [], dark = [], lamps = [];
    const flashers = [];
    for (const s of stations) { yield* rest();
      const top = 1.2;                               // lamp plane above the ground datum
      const y0 = s.y0 == null ? 0 : s.y0;
      // mast (frangible, low-impact) from its footing to the arm
      steel.push(put(new THREE.CylinderGeometry(0.06, 0.09, top - y0, 8), s.x, (top + y0) / 2, s.z));
      if (y0 < -0.5) {                               // a pier footing in the water
        dark.push(put(new THREE.CylinderGeometry(0.35, 0.4, 1.2, 10), s.x, y0 + 0.6, s.z));
      } else {
        dark.push(put(new THREE.BoxGeometry(0.6, 0.12, 0.6), s.x, 0.06, s.z));
      }
      // lateral direction (across the approach)
      const lx = -s.dirz, lz = s.dirx;
      const lampsAt = [];
      if (s.kind === "flash") {
        lampsAt.push(0);
      } else {
        for (let k = -2; k <= 2; k++) lampsAt.push(k * 0.9);   // 5 lamps over 3.6 m
        if (s.kind === "cross") for (const sg of [-1, 1]) for (let k = 0; k < 5; k++) lampsAt.push(sg * (6 + k * 1.5));
      }
      const span = Math.max(...lampsAt.map(Math.abs));
      if (span > 0) steel.push(member(s.x - lx * span, top, s.z - lz * span, s.x + lx * span, top, s.z + lz * span, 0.08, 0.1));
      for (const o of lampsAt) { yield* rest();
        const px = s.x + lx * o, pz = s.z + lz * o;
        dark.push(put(new THREE.BoxGeometry(0.22, 0.2, 0.22), px, top + 0.14, pz));
        if (s.kind === "flash") flashers.push({ x: px, z: pz, y: top + 0.14, d: s.d, dx: s.dirx, dz: s.dirz });
        else lamps.push([px, pz, "w", top + 0.14, Math.atan2(s.dirx, s.dirz)]);
      }
      // the crossbar lamps' own short masts
      if (s.kind === "cross") for (const sg of [-1, 1]) { yield* rest();
        const e = sg * 12;
        steel.push(put(new THREE.CylinderGeometry(0.05, 0.07, top - Math.max(y0, -0.3), 6), s.x + lx * e, (top + Math.max(y0, -0.3)) / 2, s.z + lz * e));
      }
    }
    yield* apart([steel, dark]);
    yield* merged(grp, steel, cmat(0xd8dadc), { cast: true });
    yield* merged(grp, dark, cmat(0x2b2e32), { cast: true });
    if (lamps.length) {
      const lensG = new THREE.BoxGeometry(0.16, 0.14, 0.05);
      lensG.translate(0, 0, 0.12);
      grp.add(instanceAt(lensG, lensMat("w", root || parent), lamps, null));
    }
    if (flashers.length) {
      // sequenced flashers: the far one first, the run toward the threshold
      // takes 0.35 s, and it repeats twice a second
      flashers.sort(function (a, b) { return b.d - a.d; });
      const ms = [];
      const g0 = new THREE.SphereGeometry(0.12, 10, 6);
      for (let i = 0; i < flashers.length; i++) { yield* rest();
        const f = flashers[i];
        const m = mat(0xffffff, { emissive: 0xffffff, ei: 0.0 });
        const mesh = new THREE.Mesh(g0, m);
        mesh.position.set(f.x, f.y, f.z);
        grp.add(mesh);
        ms.push(m);
      }
      let t = 0;
      P.animate(root || parent, function (dt, night) {
        t += dt;
        const ph = (t % 0.5) / 0.5;
        for (let i = 0; i < ms.length; i++) {
          const on = Math.abs(ph - i * (0.7 / ms.length)) < 0.05;
          ms[i].emissiveIntensity = on ? 3.0 * night : 0.02;
        }
      });
    }
    parent.add(grp);
    return grp;
  });

  /* PAPI: four units in a line square to the runway, 9 m apart, the
     innermost 15 m off the edge, at the aiming point. On the glidepath a
     pilot sees two white (outer) and two red (inner). o: {x, z, out}
     where out is the lateral unit vector away from the runway. */
  P.papi = function (parent, o, root) {
    const grp = new THREE.Group();
    grp.name = "papi";
    const body = [], legs = [], hood = [], red = [], white = [];
    for (let k = 0; k < 4; k++) {
      const x = o.x + o.outx * (REAL.papiFromEdge + k * REAL.papiSpacing);
      const z = o.z + o.outz * (REAL.papiFromEdge + k * REAL.papiSpacing);
      const yaw = Math.atan2(o.facex, o.facez);
      body.push(put(boxM(1.3, 0.55, 0.9, 1), x, 0.75, z, yaw));
      hood.push(put(new THREE.BoxGeometry(1.4, 0.06, 1.1), x, 1.06, z, yaw));
      for (const lx of [-0.45, 0, 0.45]) legs.push(put(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 6), x + lx * Math.cos(yaw), 0.25, z - lx * Math.sin(yaw)));
      const lens = [];
      for (const lx of [-0.35, 0.35]) {
        const g = new THREE.CylinderGeometry(0.15, 0.15, 0.06, 12);
        g.rotateX(Math.PI / 2);
        g.translate(lx, 0.75, 0.47);
        g.rotateY(yaw);
        g.translate(x, 0, z);
        lens.push(g);
      }
      (k < 2 ? red : white).push.apply(k < 2 ? red : white, lens);
    }
    addMerged(grp, body, P.steelMat(0xe5e6e8), { cast: true });
    addMerged(grp, hood, cmat(0x2b2e32), {});
    addMerged(grp, legs, cmat(0xd9b43c), {});
    addMerged(grp, red, lamp(0xff3b2e, 0.3, 1.8, root || parent), {});
    addMerged(grp, white, lamp(0xfff4e0, 0.3, 1.8, root || parent), {});
    parent.add(grp);
    return grp;
  };

  /* APRON FLOODLIGHT MASTS: a 25 m tapered octagonal pole on a plinth, a
     head frame with six floodlights aimed down and out, a service platform,
     and at night a pool of light on the concrete under it. pts: [x, z, yaw] */
  let _poolTex = null;
  function poolTex() {
    if (_poolTex) return _poolTex;
    _poolTex = canvasTex(128, 128, function (x, W, H) {
      const g = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
      g.addColorStop(0, "rgba(255,236,200,1)");
      g.addColorStop(0.45, "rgba(255,226,180,0.55)");
      g.addColorStop(1, "rgba(255,220,170,0)");
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    });
    _poolTex.wrapS = _poolTex.wrapT = THREE.ClampToEdgeWrapping;
    return _poolTex;
  }
  P.apronMasts = parts(function* (parent, pts, root, opts) {
    opts = opts || {};
    const H = opts.h || 25;
    const grp = new THREE.Group();
    grp.name = "apron-masts";
    if (!pts.length) return grp;
    const pole = mergeGeos([
      put(new THREE.CylinderGeometry(0.9, 1.0, 0.8, 8), 0, 0.4, 0),                 // plinth
      put(new THREE.CylinderGeometry(0.16, 0.34, H, 8), 0, H / 2 + 0.8, 0),         // tapered shaft
      put(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 12), 0, H + 0.2, 0),           // service platform
    ]);
    const head = [];
    for (let k = 0; k < 6; k++) { yield* rest();
      const a = (k / 6) * Math.PI * 2;
      const hx = Math.sin(a) * 1.1, hz = Math.cos(a) * 1.1;
      const g = new THREE.BoxGeometry(0.7, 0.18, 0.55);
      g.rotateX(0.6);
      g.rotateY(a);
      g.translate(hx, H + 1.1, hz);
      head.push(g);
    }
    head.push(put(new THREE.TorusGeometry(1.1, 0.05, 4, 16), 0, H + 1.25, 0, 0, Math.PI / 2));
    head.push(put(new THREE.TorusGeometry(1.5, 0.03, 4, 16), 0, H + 1.2, 0, 0, Math.PI / 2));    // guard rail
    const lensG = [];
    for (let k = 0; k < 6; k++) { yield* rest();
      const a = (k / 6) * Math.PI * 2;
      const g = new THREE.BoxGeometry(0.6, 0.02, 0.45);
      g.rotateX(0.6);
      g.translate(0, -0.11, 0);
      g.rotateY(a);
      g.translate(Math.sin(a) * 1.1, H + 1.1, Math.cos(a) * 1.1);
      lensG.push(g);
    }
    const list = pts.map(function (p) { return [p[0], p[1], "w", 0, p[2] || 0]; });
    grp.add(instanceAt(pole, P.steelMat(0xb9bec3), list, 0));
    const hm = mergeGeos(head);
    if (hm) grp.add(instanceAt(hm, cmat(0x3a3f45), list, 0));
    const lm = mergeGeos(lensG);
    if (lm) grp.add(instanceAt(lm, lamp(0xfff0d8, 0.05, 2.2, root || parent), list, 0));
    // the pool of light: additive, only at night
    const R = opts.pool || 34;
    const pg = new THREE.PlaneGeometry(R * 2, R * 2);
    pg.rotateX(-Math.PI / 2);
    const pm = new THREE.MeshBasicMaterial({
      map: poolTex(), color: 0xffe7c4, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8,
    });
    P.glowOpacity(pm, 0, 0.32, root || parent);
    const pool = instanceAt(pg, pm, list, 0.09);
    pool.renderOrder = 2;
    pool.userData.noShadow = true;
    grp.add(pool);
    parent.add(grp);
    return grp;
  });

  /* ==============================================================
     GEOMETRY HELPERS FOR SHELLS
     ============================================================== */
  // outward parallel offset of a convex CCW-or-CW polygon [[x,z]...] by e
  function offsetPoly(pts, e) {
    const n = pts.length, out = [];
    // signed area to know the winding
    let a = 0;
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
    const sg = a > 0 ? 1 : -1;
    const nrm = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1;
      // outward normal for this winding
      nrm.push([sg * dz / L, -sg * dx / L]);
    }
    for (let i = 0; i < n; i++) {
      const n1 = nrm[(i - 1 + n) % n], n2 = nrm[i];
      const d = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      out.push([pts[i][0] + e * (n1[0] + n2[0]) / d, pts[i][1] + e * (n1[1] + n2[1]) / d]);
    }
    return out;
  }
  P.offsetPoly = offsetPoly;
  // a ring of quads between two polygon loops (same vertex count) at y0 / y1
  // faces OUTWARD for a CCW (x, z) loop; `inward` turns them in
  function loft(lo, y0, hi, y1, uvTile, inward) {
    const n = lo.length, pos = [], uv = [];
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = lo[i], b = lo[(i + 1) % n], c = hi[(i + 1) % n], d = hi[i];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), Hh = y1 - y0, t = uvTile || 1;
      if (inward) {
        pos.push(a[0], y0, a[1], b[0], y0, b[1], c[0], y1, c[1], a[0], y0, a[1], c[0], y1, c[1], d[0], y1, d[1]);
        uv.push(run / t, 0, (run + L) / t, 0, (run + L) / t, Hh / t, run / t, 0, (run + L) / t, Hh / t, run / t, Hh / t);
      } else {
        pos.push(a[0], y0, a[1], c[0], y1, c[1], b[0], y0, b[1], a[0], y0, a[1], d[0], y1, d[1], c[0], y1, c[1]);
        uv.push(run / t, 0, (run + L) / t, Hh / t, (run + L) / t, 0, run / t, 0, run / t, Hh / t, (run + L) / t, Hh / t);
      }
      run += L;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
  P.loft = loft;
  // a flat polygon (cap) at height y, facing up (or down)
  function cap(pts, y, down) {
    // shape XY -> ground XZ. Up: y = -z then rotateX(-90); down: y = +z then
    // rotateX(+90). ShapeGeometry always winds toward +z, so both come out
    // facing the way asked.
    const k = down ? 1 : -1;
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], k * pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], k * pts[i][1]);
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    g.translate(0, y, 0);
    return g;
  }
  P.cap = cap;
  function chamferSquare(h, c) {
    return [[h, -h + c], [h, h - c], [h - c, h], [-h + c, h], [-h, h - c], [-h, -h + c], [-h + c, -h], [h - c, -h]];
  }

  // a rect [x0, x1, z0, z1] minus holes [{x0, x1, z0, z1}] -> rects that cover
  // the rest (a grid over the hole edges, solid cells merged into row runs)
  function rectMinus(R, holes) {
    const hs = (holes || []).filter(function (h) { return h.x1 > R[0] && h.x0 < R[1] && h.z1 > R[2] && h.z0 < R[3]; });
    if (!hs.length) return [R.slice()];
    const xs = [R[0], R[1]], zs = [R[2], R[3]];
    for (const h of hs) { xs.push(Math.max(R[0], Math.min(R[1], h.x0)), Math.max(R[0], Math.min(R[1], h.x1))); zs.push(Math.max(R[2], Math.min(R[3], h.z0)), Math.max(R[2], Math.min(R[3], h.z1))); }
    const U = function (a) { a.sort(function (p, q) { return p - q; }); const o2 = []; for (const v of a) if (!o2.length || v - o2[o2.length - 1] > 0.004) o2.push(v); return o2; };
    const X = U(xs), Z = U(zs), out = [];
    for (let j = 0; j < Z.length - 1; j++) {
      const cz = (Z[j] + Z[j + 1]) / 2;
      let run = null;
      for (let i = 0; i < X.length - 1; i++) {
        const cx = (X[i] + X[i + 1]) / 2;
        let hole = false;
        for (const h of hs) if (cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1) { hole = true; break; }
        if (!hole) { if (!run) run = [X[i], X[i + 1], Z[j], Z[j + 1]]; else run[1] = X[i + 1]; }
        else if (run) { out.push(run); run = null; }
      }
      if (run) out.push(run);
    }
    return out;
  }
  P.rectMinus = rectMinus;

  /* ==============================================================
     CONTROL TOWER. An octagonal concrete shaft with pour-lift reveals
     and four pilaster fins; an equipment drum with louvres under the
     cab; a chamfered-square cab whose glass leans OUT 15 degrees (it
     kills reflections of the consoles, which is why every real cab
     does it), deep mullions, a maintenance catwalk outside the sill,
     a deep sunshade roof, antenna mast, radome, obstruction light.
     o: { H: cab floor, apothem, cabHalf, cabH, drum, plinth, floorHole,
          base: {w, d, h} pavilion at the foot }
     ============================================================== */
  P.tower = parts(function* (parent, x, z, o, root) {
    o = o || {};
    const H = o.H || 30, A = o.apothem || 2.2, CH = o.cabH || 3.3;
    const CHF = o.cabHalf || 4.2;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.name = "control-tower";
    g.userData.stairLight = !!o.slot;
    const conc = [], dark = [], steel = [], glassG = [], white = [];
    const R8 = A / Math.cos(Math.PI / 8), side = 2 * A * Math.tan(Math.PI / 8);
    // the shaft: eight flat faces, tapering 6 % to the top. o.door {w, h} cuts
    // a real doorway in the +z face (it used to be a card stuck on the wall).
    { yield* rest();
      const pos = [], uv = [], A8 = Math.PI / 8, R0 = R8, R1 = R8 * 0.94;
      const quad = function (a, b, c, d, u0, u1) {      // a,b bottom (left,right), c,d top (right,left)
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
        uv.push(u0, a[1] / 2, u1, b[1] / 2, u1, c[1] / 2, u0, a[1] / 2, u1, c[1] / 2, u0, d[1] / 2);
      };
      for (let k = 0; k < 8; k++) { yield* rest();
        const a0 = k * 2 * A8 - A8, a1 = a0 + 2 * A8;
        const at = function (ang, y) { const r = R0 + (R1 - R0) * y / H; return [Math.sin(ang) * r, y, Math.cos(ang) * r]; };
        const u0 = k * side / 2, u1 = (k + 1) * side / 2;
        if (k === 0 && o.door) {
          const dw = o.door.w / 2, dh = o.door.h;
          const face = function (x, y) { const r = R0 + (R1 - R0) * y / H; return [x, y, Math.cos(A8) * r]; };
          quad(at(a0, dh), at(a1, dh), at(a1, H), at(a0, H), u0, u1);                 // above the door
          quad(at(a0, 0), face(-dw, 0), face(-dw, dh), at(a0, dh), u0, u0 + 0.05);    // the two jamb strips
          quad(face(dw, 0), at(a1, 0), at(a1, dh), face(dw, dh), u1 - 0.05, u1);
        } else if (o.slot && k === 4) {
          // The back stair light stops below the equipment drum.
          const bottom = 4, top = H - 4;
          const edge = (sign, y) => [sign * 0.43, y, -A * (1 - 0.06 * y / H)];
          quad(at(a0, 0), at(a1, 0), at(a1, bottom), at(a0, bottom), u0, u1);
          quad(at(a0, top), at(a1, top), at(a1, H), at(a0, H), u0, u1);
          quad(at(a0, bottom), edge(1,bottom), edge(1,top), at(a0, top), u0, u0 + 0.4);
          quad(edge(-1,bottom), at(a1, bottom), at(a1, top), edge(-1,top), u1 - 0.4, u1);
        } else {
          quad(at(a0, 0), at(a1, 0), at(a1, H), at(a0, H), u0, u1);
        }
      }
      const shaft = new THREE.BufferGeometry();
      shaft.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      shaft.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      shaft.computeVertexNormals();
      conc.push(shaft);
    }
    for (let y = 3.5; y < H - 1; y += 3.5) { yield* rest();
      const r = R8 * (1 - 0.06 * y / H) + 0.02;
      const b = new THREE.CylinderGeometry(r, r, 0.06, 8, 1, true);
      b.rotateY(Math.PI / 8); b.translate(0, y, 0);
      dark.push(b);
    }
    // pilaster fins on the diagonals, running up to the drum
    for (let k = 0; k < 4; k++) { yield* rest();
      const a = Math.PI / 4 + k * Math.PI / 2;
      const fr = R8 * 0.97 + 0.25;
      const fin = boxM(0.35, H - 3.2, 0.5, 1);
      fin.rotateY(-a);
      fin.translate(Math.cos(a) * fr, (H - 3.2) / 2, Math.sin(a) * fr);
      conc.push(fin);
    }
    if (o.plinth !== false) {
      const pl = new THREE.CylinderGeometry(R8 + 0.25, R8 + 0.3, 0.5, 8);
      pl.rotateY(Math.PI / 8); uvScale(pl, 8, 1); pl.translate(0, 0.25, 0);
      conc.push(pl);
    }
    if (o.slot) {
      // (upright in a wall that leans in: its face midway between two of the wall's joints, where one of them lay in it)
      const step = A * 0.06 * 3.5 / H, out0 = (R8 + 0.02) * Math.cos(Math.PI / 8), gz = 0.03 - (out0 - (Math.floor((out0 - A * 0.97 - 0.03) / step) + 0.5) * step);
      if (!addKitGlass(g, o, 0, H / 2, gz, 0.86, H - 8, 0.06, 0, true)) {
        glassG.push(put(new THREE.BoxGeometry(0.86, H - 8, 0.06), 0, H / 2, gz));
      }
    }
    if (o.base) {
      const b = o.base;
      // The service gallery continues around the stair shaft. Its doorway
      // and window openings are shared with the climbTower collision pass.
      const VD = b.door || null, vw = VD ? VD.w : 0;
      pavilion(b, (u, v, w, d, lo, hi) => {
        conc.push(put(boxM(w, hi - lo, d, 1), u, (hi + lo) / 2, v));
      }, (u, v, w, lo, hi, side) => {
        const angle = side ? Math.PI / 2 : 0;
        if (!addKitGlass(g, o, u, (lo + hi) / 2, v, w, hi - lo, 0.06, angle, true))
          glassG.push(put(new THREE.BoxGeometry(w, hi - lo, 0.06), u, (lo + hi) / 2, v, angle));
      });
      if (VD) {
        const vz = (A + b.d / 2) / 2;
        const light = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.44), lamp(0xfff2d0, 0.6, 1.1, root || parent));
        light.position.set(0, b.h - 0.03, vz); g.add(light);
      }
      dark.push(put(new THREE.BoxGeometry(b.w + 0.3, 0.35, b.d + 0.3), 0, b.h + 0.17, 0));
      // THE SHAFT GROWS OUT OF THE HOUSE: a low parapet round its roof and, inside it, an eight-sided foot that slopes in to the shaft
      // (it stood on the lid of a box as if put down there)
      {
        const py = b.h + 0.34;
        for (const sg of [-1, 1]) { conc.push(put(boxM(b.w + 0.1, 0.62, 0.3, 1), 0, py + 0.31, sg * (b.d / 2 - 0.1))); conc.push(put(boxM(0.3, 0.62, b.d - 0.5, 1), sg * (b.w / 2 - 0.1), py + 0.31, 0)); }
        const ro = Math.min(R8 * 1.55, Math.min(b.w, b.d) / 2 - 0.5), a = new THREE.CylinderGeometry(ro, ro, 0.5, 8, 1, true), c = new THREE.CylinderGeometry(R8 * 1.02 + 0.45, ro, 1.0, 8, 1, true);
        a.rotateY(Math.PI / 8); uvScale(a, 8, 1); a.translate(0, py + 0.25, 0); conc.push(a);
        c.rotateY(Math.PI / 8); uvScale(c, 8, 1); c.translate(0, py + 1.0, 0); conc.push(c);
      }
      // the way in: a door set in a frame under a small canopy (it was one dark slab on the wall)
      {
        const zf = b.d / 2;
        for (const sx of [-1, 1]) { yield* rest();
          dark.push(put(new THREE.BoxGeometry(0.1, 2.3, 0.16), sx * 0.95, 1.15, zf + 0.03));          // jambs
          if (VD) {
            // standing open against the vestibule's walls, swung in on their hinges
            steel.push(put(new THREE.BoxGeometry(0.05, 2.14, 0.86), sx * (vw / 2 - 0.08), 1.09, zf - 0.47));
            dark.push(put(new THREE.BoxGeometry(0.012, 0.7, 0.3), sx * (vw / 2 - 0.115), 1.5, zf - 0.47));
            continue;
          }
          steel.push(put(new THREE.BoxGeometry(0.86, 2.14, 0.05), sx * 0.45, 1.09, zf + 0.04));       // the two leaves
          dark.push(put(new THREE.BoxGeometry(0.3, 0.7, 0.012), sx * 0.45, 1.5, zf + 0.07));          // their vision panels
          steel.push(put(new THREE.BoxGeometry(0.03, 0.5, 0.05), sx * 0.1, 1.1, zf + 0.09));          // pull handles
        }
        dark.push(put(new THREE.BoxGeometry(2.0, 0.1, 0.16), 0, 2.3, zf + 0.03));
        if (!VD) dark.push(put(new THREE.BoxGeometry(0.012, 2.14, 0.055), 0, 1.09, zf + 0.04));
        dark.push(put(new THREE.BoxGeometry(2.6, 0.1, 1.1), 0, 2.55, zf + 0.55));                     // canopy
        for (const sx of [-1, 1]) steel.push(member(sx * 1.2, 2.5, zf + 1.05, sx * 1.2, 3.1, zf + 0.02, 0.03));
        conc.push(put(boxM(2.4, 0.12, 0.9, 1), 0, 0.06, zf + 0.45));                                  // the step
      }
    }
    // equipment level: a wider drum with a louvre band
    const dr = CHF * 0.86;
    const drumTop = H - 0.45;
    const drum = new THREE.CylinderGeometry(dr, R8 * 0.96, 3.0, 8, 1, true);
    drum.rotateY(Math.PI / 8); uvScale(drum, 22, 3); drum.translate(0, drumTop - 1.5, 0);
    conc.push(drum);
    for (let k = 0; k < 3; k++) { yield* rest();
      const lv = new THREE.CylinderGeometry(dr + 0.02, dr + 0.02, 0.22, 8, 1, true);
      lv.rotateY(Math.PI / 8); lv.translate(0, drumTop - 1.0 - k * 0.45, 0);
      dark.push(lv);
    }
    // cab floor slab (cut round a stair well when one comes up through it:
    // o.floorHole one rect, o.floorHoles several)
    { yield* rest();
      const FH = CHF + 0.2, holes = o.floorHoles || (o.floorHole ? [o.floorHole] : []);
      const rects = rectMinus([-FH, FH, -FH, FH], holes);
      for (const r of rects) { yield* rest();
        if (r[1] - r[0] < 0.02 || r[3] - r[2] < 0.02) continue;
        conc.push(put(boxM(r[1] - r[0], 0.45, r[3] - r[2], 1), (r[0] + r[1]) / 2, H - 0.2, (r[2] + r[3]) / 2));
      }
    }
    // the cab plan: a chamfered square
    const plan = chamferSquare(CHF, 1.3);
    const sillTop = H + 0.9;
    const lean = Math.tan(REAL.towerCabRake * Math.PI / 180) * (CH - 0.9);
    const top = offsetPoly(plan, lean);
    // sill upstand (both faces), then REAL breakable raked Executive-grade glass
    white.push(loft(plan, H, plan, sillTop, 1));
    white.push(loft(offsetPoly(plan, -0.14), H, offsetPoly(plan, -0.14), sillTop, 1, true));
    // the top of the sill: a ring as wide as the upstand. (It was one cap over
    // the whole cab plan, a lid at desk height: the controller stood buried
    // to the chest in it and the console under it was never seen.)
    { yield* rest();
      const inner = offsetPoly(plan, -0.14), pos = [];
      for (let i = 0; i < plan.length; i++) { yield* rest();
        const a = plan[i], b = plan[(i + 1) % plan.length], c = inner[(i + 1) % plan.length], d = inner[i];
        pos.push(a[0], sillTop, a[1], c[0], sillTop, c[1], b[0], sillTop, b[1], a[0], sillTop, a[1], d[0], sillTop, d[1], c[0], sillTop, c[1]);
      }
      const ring = new THREE.BufferGeometry();
      ring.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      ring.computeVertexNormals();
      if (ring.attributes.normal.getY(0) < 0) {
        const q = ring.attributes.position;
        for (let i = 0; i < q.count; i += 3) { const x = q.getX(i + 1), y = q.getY(i + 1), z = q.getZ(i + 1); q.setXYZ(i + 1, q.getX(i + 2), q.getY(i + 2), q.getZ(i + 2)); q.setXYZ(i + 2, x, y, z); }
        ring.computeVertexNormals();
      }
      white.push(ring);
    }
    if (CBZ.addBreakableGlass) {
      const twYaw = o.worldYaw || 0;
      const toWFn = o.worldPt || function (lx2, lz2) { return [x + lx2, z + lz2]; };
      const chGlass = (H + CH) - sillTop;
      const rakeAng = Math.atan2(lean, chGlass);
      const slantH = Math.hypot(chGlass, lean);
      for (let i = 0; i < plan.length; i++) { yield* rest();
        const a = plan[i], a2 = plan[(i + 1) % plan.length];
        const b = top[i], b2 = top[(i + 1) % plan.length];
        const mx = (a[0] + a2[0] + b[0] + b2[0]) * 0.25;
        const mz = (a[1] + a2[1] + b[1] + b2[1]) * 0.25;
        const my = (sillTop + H + CH) * 0.5;
        const edgeL = Math.hypot(a2[0] - a[0], a2[1] - a[1]);
        if (edgeL < 0.2) continue;
        // Outward normal of edge (mx, mz) from cab center (0, 0)
        const ex = a2[0] - a[0], ez = a2[1] - a[1];
        let nx = ez / edgeL, nz = -ex / edgeL;
        if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
        const eyaw = Math.atan2(nx, nz);
        CBZ.addBreakableGlass(g, {
          x: mx, y: my, z: mz, w: edgeL + 0.08, h: slantH, d: 0.06,
          yaw: twYaw + eyaw, localYaw: eyaw, localRx: rakeAng,
          worldPt: toWFn, oy: o.worldY || 0, solid: true, view: true, maxBayW: 2.6, maxBayH: 3.6,
        });
      }
    } else {
      glassG.push(loft(plan, sillTop, top, H + CH, 1));
    }
    // mullions at every vertex and at the middle of each long face
    for (let i = 0; i < plan.length; i++) { yield* rest();
      const a = plan[i], b = top[i];
      dark.push(member(a[0], sillTop, a[1], b[0], H + CH, b[1], 0.12, 0.12));
      const a2 = plan[(i + 1) % plan.length], b2 = top[(i + 1) % plan.length];
      const L = Math.hypot(a2[0] - a[0], a2[1] - a[1]);
      if (L > 3) {
        for (const f of [1 / 3, 2 / 3]) { yield* rest();
          dark.push(member(a[0] + (a2[0] - a[0]) * f, sillTop, a[1] + (a2[1] - a[1]) * f,
            b[0] + (b2[0] - b[0]) * f, H + CH, b[1] + (b2[1] - b[1]) * f, 0.08, 0.1));
        }
      }
    }
    // catwalk outside the sill: grating ring + railing posts + rail
    const cw0 = offsetPoly(plan, 0.05), cw1 = offsetPoly(plan, 1.0);
    { yield* rest();
      const ringTop = [];
      for (let i = 0; i < cw1.length; i++) ringTop.push(cw1[i]);
      for (let i = 0; i < cw1.length; i++) { yield* rest();
        const a = cw1[i], b = cw1[(i + 1) % cw1.length];
        steel.push(member(a[0], H + 1.0, a[1], b[0], H + 1.0, b[1], 0.05));
        steel.push(member(a[0], H + 0.5, a[1], b[0], H + 0.5, b[1], 0.03));
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.5));
        for (let k = 0; k < n; k++) { yield* rest();
          const px = a[0] + (b[0] - a[0]) * k / n, pz = a[1] + (b[1] - a[1]) * k / n;
          steel.push(put(new THREE.BoxGeometry(0.05, 1.1, 0.05), px, H + 0.45, pz));
        }
      }
      // grating deck itself (a flat ring: loft with the same y reads edge-on,
      // so lay it as a thin cap annulus via two caps is not possible; use slabs)
      for (let i = 0; i < cw0.length; i++) { yield* rest();
        const a = cw0[i], b = cw0[(i + 1) % cw0.length], c = cw1[(i + 1) % cw0.length], d = cw1[i];
        const gq = new THREE.BufferGeometry();
        gq.setAttribute("position", new THREE.Float32BufferAttribute([
          a[0], H - 0.08, a[1], c[0], H - 0.08, c[1], b[0], H - 0.08, b[1],
          a[0], H - 0.08, a[1], d[0], H - 0.08, d[1], c[0], H - 0.08, c[1]], 3));
        gq.computeVertexNormals();
        if (gq.attributes.normal.getY(0) < 0) {
          gq.setAttribute("position", new THREE.Float32BufferAttribute([
            a[0], H - 0.08, a[1], b[0], H - 0.08, b[1], c[0], H - 0.08, c[1],
            a[0], H - 0.08, a[1], c[0], H - 0.08, c[1], d[0], H - 0.08, d[1]], 3));
          gq.computeVertexNormals();
        }
        steel.push(gq);
      }
    }
    // roof: a deep sunshade slab following the leaned plan, fascia, plant
    const roofP = offsetPoly(top, 0.9);
    dark.push(loft(roofP, H + CH, roofP, H + CH + 0.6, 1));
    white.push(cap(roofP, H + CH + 0.6));
    dark.push(cap(roofP, H + CH, true));
    steel.push(put(boxM(2.2, 0.9, 1.4, 1), -CHF * 0.35, H + CH + 1.05, CHF * 0.3));
    // antenna mast + yagi arms + radome
    const mx = CHF * 0.4, mz = -CHF * 0.4, yb = H + CH + 0.6;
    steel.push(put(new THREE.CylinderGeometry(0.07, 0.1, 6.0, 6), mx, yb + 3.0, mz));
    for (let k = 0; k < 3; k++) steel.push(put(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), mx, yb + 2.2 + k * 1.2, mz, k * 0.7, 0, Math.PI / 2));
    white.push(put(new THREE.SphereGeometry(0.7, 12, 8), -CHF * 0.35, yb + 0.95, -CHF * 0.4));
    white.push(put(new THREE.CylinderGeometry(0.45, 0.5, 0.5, 10), -CHF * 0.35, yb + 0.24, -CHF * 0.4));      // (its foot on the roof: it hung half a metre over it)
    yield* apart([conc, dark, steel, white, glassG]);
    yield* merged(g, conc, P.concreteMat(o.tint), { cast: true });
    yield* merged(g, dark, cmat(0x2c3238), { cast: true });
    yield* merged(g, steel, P.steelMat(0xc3c8cc), { cast: true });
    yield* merged(g, white, P.steelMat(0xe9ecee), { cast: true });
    yield* merged(g, glassG, P.glassMat(0.34), { cast: false, receive: false });
    const obm = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lamp(0xff3a2a, 0.25, 1.6, root || parent));
    obm.position.set(mx, yb + 6.15, mz);
    g.add(obm);
    parent.add(g);
    return { group: g, roofY: H + CH + 0.6, glassY0: sillTop, glassY1: H + CH };
  });

  /* ==============================================================
     A TOWER YOU CAN CLIMB (P.climbTower). P.tower draws the shaft and the
     cab; this is the way up inside the shaft, the stair a tower's
     controllers use: a square spiral round a concrete core, one straight
     flight up each side and a landing in each corner, from the floor inside
     the shaft's doorway (P.tower o.door, its +z face) to the cab floor,
     where the last flight comes up through a railed well. It is the walk
     (CBZ.stairs flights and landing platforms, so the AI can route it), the
     colliders (the shaft's eight walls round the doorway, the core, the
     cab's knee wall, the well's rail) and the steel, merged. The towers it
     serves were sealed: a door drawn on a solid block, a shaft that was one
     collider from the ground to the cab, a cab floor you stood ON TOP of.

     P.climbTowerPlan(H, apothem, wall) -> the stair's numbers (pure):
       { S, LW, N, R, nF, flights: [{ side, a: [u, v, y], b: [u, v, y] }],
         corners, holes: [{x0, x1, z0, z1}] (give these to P.tower as
         floorHoles), arrive: corner rect, rails: [[u0, v0, u1, v1]] }
     P.climbTower(parent, o) builds it. o: { H, apothem, wall, cabHalf,
       door: { w, h }, toW(u, v) -> {x, z} tower-local metres to world,
       yaw (the tower frame's world yaw), y0 (ground), owner, plan?,
       base?: { w, d, h, door: { w, h } } the pavilion P.tower drew round
       its vestibule (its colliders are laid here, oriented with the tower),
       vestibule?: { w, z1 } its floor }
     ============================================================== */
  const TW_SIDE = [[1, 0], [0, -1], [-1, 0], [0, 1]];     // E, S, W, N: the outward normal of each side
  const TW_CORN = [[1, 1], [1, -1], [-1, -1], [-1, 1]];   // NE, SE, SW, NW: flight k runs corner k%4 -> (k+1)%4
  P.climbTowerPlan = function (H, apothem, wall) {
    const Ai = apothem - (wall || 0.3);
    const S = Math.min(Ai - 0.1, (Ai * Math.SQRT2 - 0.3) / 2);
    const LW = Math.min(1.0, S - 0.55), N = S - LW, c = N + LW / 2;
    const nF = Math.max(4, Math.round(H / (2 * N * Math.tan(37 * Math.PI / 180))));
    const R = H / nF;
    // the spiral starts at the corner that brings its last flight up the
    // south side (the cab's middle keeps the supervisor's desk; the well is
    // off to the south-east of it)
    const s0 = ((2 - nF) % 4 + 4) % 4;
    const corner = function (i) { const q = TW_CORN[(((i + s0) % 4) + 4) % 4]; return { u: q[0] * c, v: q[1] * c, rect: { x0: q[0] > 0 ? N : -S, x1: q[0] > 0 ? S : -N, z0: q[1] > 0 ? N : -S, z1: q[1] > 0 ? S : -N } }; };
    const strip = function (side) {
      const n = TW_SIDE[side];
      return n[0] ? { x0: n[0] > 0 ? N : -S, x1: n[0] > 0 ? S : -N, z0: -N, z1: N } : { x0: -N, x1: N, z0: n[1] > 0 ? N : -S, z1: n[1] > 0 ? S : -N };
    };
    const flights = [];
    for (let k = 0; k < nF; k++) {
      const A0 = corner(k), B0 = corner(k + 1), side = (k + s0) % 4, n = TW_SIDE[side];
      // the flight runs on its side's lane, from the start corner's edge to the end corner's edge
      const along = n[0] ? [0, B0.v > A0.v ? 1 : -1] : [B0.u > A0.u ? 1 : -1, 0];
      const a = [n[0] ? A0.u : A0.u + along[0] * LW / 2, n[0] ? A0.v + along[1] * LW / 2 : A0.v, k * R];
      const b2 = [n[0] ? B0.u : B0.u - along[0] * LW / 2, n[0] ? B0.v - along[1] * LW / 2 : B0.v, (k + 1) * R];
      flights.push({ side: side, a: a, b: b2, strip: strip(side) });
    }
    // the well: the last two flights and the corner between them (a head on
    // them is in the slab), not the corner they arrive at (that is floor)
    const fL = flights[nF - 1], fP = flights[nF - 2], mid = corner(nF - 1), arrive = corner(nF);
    const holes = [fL.strip, mid.rect, fP.strip];
    // the rail round it: each strip's two long edges, the corner's two outer
    // edges, and across the lower flight's start; open where the last one arrives
    const rails = [];
    const edges = function (r, side) {
      const n = TW_SIDE[side];
      if (n[0]) { rails.push([r.x0, r.z0, r.x0, r.z1], [r.x1, r.z0, r.x1, r.z1]); }
      else { rails.push([r.x0, r.z0, r.x1, r.z0], [r.x0, r.z1, r.x1, r.z1]); }
    };
    edges(fL.strip, fL.side); edges(fP.strip, fP.side);
    { const q = TW_CORN[(nF - 1 + s0) % 4], r = mid.rect;
      rails.push(q[0] > 0 ? [r.x1, r.z0, r.x1, r.z1] : [r.x0, r.z0, r.x0, r.z1]);
      rails.push(q[1] > 0 ? [r.x0, r.z1, r.x1, r.z1] : [r.x0, r.z0, r.x1, r.z0]); }
    { const r = fP.strip, st = corner(nF - 2).rect, n = TW_SIDE[fP.side];
      // the edge of the lower strip that touches the corner it started from
      if (n[0]) { const z = Math.abs(st.z0 - r.z1) < 1e-6 || Math.abs(st.z1 - r.z1) < 1e-6 ? r.z1 : r.z0; rails.push([r.x0, z, r.x1, z]); }
      else { const x = Math.abs(st.x0 - r.x1) < 1e-6 || Math.abs(st.x1 - r.x1) < 1e-6 ? r.x1 : r.x0; rails.push([x, r.z0, x, r.z1]); } }
    return { S: S, LW: LW, N: N, R: R, nF: nF, s0: s0, flights: flights, holes: holes, arrive: arrive.rect, arriveAt: { u: arrive.u, v: arrive.v }, rails: rails, corner: corner };
  };
  P.climbTower = parts(function* (parent, o) {
    const H = o.H, A = o.apothem, WL = o.wall || 0.3, y0 = o.y0 || 0;
    const PL = o.plan || P.climbTowerPlan(H, A, WL);
    const toW = o.toW, yaw = o.yaw || 0;
    const cols = [], plats = [];
    const col = function (u, v, hw, hd, lyaw, ya, yb) {
      const p = toW(u, v);
      const c = CBZ.orientedCollider ? CBZ.orientedCollider(p.x, p.z, hw, hd, yaw + (lyaw || 0), y0 + ya, y0 + yb)
        : { minX: p.x - Math.max(hw, hd), maxX: p.x + Math.max(hw, hd), minZ: p.z - Math.max(hw, hd), maxZ: p.z + Math.max(hw, hd), y0: y0 + ya, y1: y0 + yb };
      c.noBreach = true;
      CBZ.colliders.push(c); cols.push(c);
      return c;
    };
    const plat = function (r, top) {
      const cu = (r.x0 + r.x1) / 2, cv = (r.z0 + r.z1) / 2, p = toW(cu, cv);
      const hw = (r.x1 - r.x0) / 2, hd = (r.z1 - r.z0) / 2, co = Math.cos(yaw), si = Math.sin(yaw);
      const ex = hw * Math.abs(co) + hd * Math.abs(si), ez = hw * Math.abs(si) + hd * Math.abs(co);
      const q = { minX: p.x - ex, maxX: p.x + ex, minZ: p.z - ez, maxZ: p.z + ez, top: y0 + top };
      if (Math.abs(si) > 1e-4 && Math.abs(co) > 1e-4) q.obb = { cx: p.x, cz: p.z, ux: co, uz: -si, hl: hw, hw: hd };
      CBZ.platforms.push(q); plats.push(q);
      return q;
    };
    if (o.base) {
      const b = o.base;
      pavilion(b, (u, v, w, d, lo, hi) => col(u, v, w / 2, d / 2, 0, lo, hi));
      col(0, 0, b.w / 2, b.d / 2, 0, b.h, b.h + 0.35);
      plat({ x0: -b.w / 2, x1: b.w / 2, z0: -b.d / 2, z1: b.d / 2 }, b.h + 0.35);
    }
    // ---- the shaft's eight walls, the doorway in the +z one ----
    const Am = A - WL / 2, side = 2 * Am * Math.tan(Math.PI / 8) + 0.06, top = H - 0.45;
    for (let k = 0; k < 8; k++) { yield* rest();
      const ang = k * Math.PI / 4, cu = Math.sin(ang) * Am, cv = Math.cos(ang) * Am;
      if (k === 0 && o.door) {
        const dw = o.door.w / 2, dh = o.door.h, pw = (side / 2 - dw);
        for (const sg of [-1, 1]) col(cu + sg * (dw + pw / 2), cv, pw / 2, WL / 2, 0, 0, top);
        col(cu, cv, dw, WL / 2, 0, dh, top);
      } else if (k === 4 && parent.userData.stairLight) {
        punchedWall(side, top, [[-0.43, 0.43, 4, H - 4]], (x, w, lo, hi) =>
          col(cu + x, cv, w / 2, WL / 2, ang, lo, hi));
      } else col(cu, cv, side / 2, WL / 2, ang, 0, top);
    }
    // ---- the core, and the stair ----
    col(0, 0, PL.N, PL.N, 0, 0, H);
    const flightRecs = [];
    for (const F of PL.flights) { yield* rest();
      const a = toW(F.a[0], F.a[1]), b2 = toW(F.b[0], F.b[1]);
      if (CBZ.stairs && CBZ.stairs.flight) {
        flightRecs.push(CBZ.stairs.flight({ bottom: { x: a.x, y: y0 + F.a[2], z: a.z }, top: { x: b2.x, y: y0 + F.b[2], z: b2.z },
          width: PL.LW - 0.08, overlap: 0.25, owner: o.owner || "tower", plats: plats, kind: "stair", underside: true, cols: cols }));
      }
    }
    // (the flights' soffits close the space under the low first turn)
    for (let k = 1; k < PL.nF; k++) plat(PL.corner(k).rect, k * PL.R);
    // ---- THE OPEN SIDE IS RAILED. A square spiral in an octagonal shaft
    //      leaves a gap between the stair's outer edge and the walls (0.9 m on
    //      a flat side, 0.2 m at a corner) that drops to the floor: every
    //      flight and every landing has a guard rail along its outer edge,
    //      banded to the walk, so it holds a body on the stair and lets one a
    //      turn below or above go by. RAIL: the top rail's runs, for the steel.
    const RAIL = [];
    for (let k = 0; k < PL.nF; k++) { yield* rest();
      const F = PL.flights[k], n = TW_SIDE[F.side], off = PL.LW / 2 + 0.03;
      const a = [F.a[0] + n[0] * off, F.a[1] + n[1] * off], b = [F.b[0] + n[0] * off, F.b[1] + n[1] * off];
      const run = Math.hypot(b[0] - a[0], b[1] - a[1]), nS = Math.max(2, Math.ceil(run / 0.5)), hl = run / nS / 2 + 0.01;
      for (let i = 0; i < nS; i++) { yield* rest();
        const s0 = i / nS, s1 = (i + 1) / nS, sm = (s0 + s1) / 2;
        const ya = F.a[2] + (F.b[2] - F.a[2]) * s0, yb = F.a[2] + (F.b[2] - F.a[2]) * s1;
        col(a[0] + (b[0] - a[0]) * sm, a[1] + (b[1] - a[1]) * sm, n[0] ? 0.03 : hl, n[0] ? hl : 0.03, 0, ya + 0.1, yb + 1.05);
      }
      RAIL.push([a[0], a[1], F.a[2], b[0], b[1], F.b[2]]);
    }
    for (let k = 1; k < PL.nF; k++) { yield* rest();
      const r = PL.corner(k).rect, q = TW_CORN[(k + PL.s0) % 4], y = k * PL.R;
      const eu = q[0] > 0 ? r.x1 + 0.03 : r.x0 - 0.03, ev = q[1] > 0 ? r.z1 + 0.03 : r.z0 - 0.03;
      col(eu, (r.z0 + r.z1) / 2, 0.03, (r.z1 - r.z0) / 2 + 0.03, 0, y + 0.1, y + 1.05);
      col((r.x0 + r.x1) / 2, ev, (r.x1 - r.x0) / 2 + 0.03, 0.03, 0, y + 0.1, y + 1.05);
      RAIL.push([eu, r.z0, y, eu, r.z1, y], [r.x0, ev, y, r.x1, ev, y]);
    }
    // the floor inside the shaft (and through the pavilion's vestibule, o.vestibule
    // { w, z1 }), level with the step at the door; the first flight rises off it
    const Ai = A - WL, FT = 0.12;
    plat({ x0: -Ai, x1: Ai, z0: -Ai, z1: Ai }, FT);
    if (o.vestibule) plat({ x0: -o.vestibule.w / 2, x1: o.vestibule.w / 2, z0: Ai - 0.1, z1: o.vestibule.z1 }, FT);
    // ---- the cab: its floor round the well, its knee wall, the well's rail ----
    const CHF = o.cabHalf || 4.2, FY = H + 0.03;
    for (const r of rectMinus([-CHF, CHF, -CHF, CHF], PL.holes)) plat({ x0: r[0], x1: r[1], z0: r[2], z1: r[3] }, FY);
    const cabPlan = chamferSquare(CHF, 1.3);
    for (let i = 0; i < cabPlan.length; i++) { yield* rest();
      const p0 = cabPlan[i], p1 = cabPlan[(i + 1) % cabPlan.length];
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (L < 0.05) continue;
      const nx = (p1[1] - p0[1]) / L, nz = -(p1[0] - p0[0]) / L;
      col((p0[0] + p1[0]) / 2 - nx * 0.07, (p0[1] + p1[1]) / 2 - nz * 0.07, L / 2 + 0.05, 0.07, Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) + Math.PI / 2, H, H + 0.92);
    }
    for (const r of PL.rails) { yield* rest();
      const L = Math.hypot(r[2] - r[0], r[3] - r[1]);
      col((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, L / 2, 0.04, Math.abs(r[2] - r[0]) > Math.abs(r[3] - r[1]) ? 0 : Math.PI / 2, FY, FY + 1.05);
    }
    // ---- the steel and the concrete ----
    const tread = [], stl = [], core = [], lit = [];
    core.push(put(boxM(2 * PL.N, H - 0.432, 2 * PL.N, 1), 0, H / 2 - 0.216, 0));                              // (up to the hole in the cab's floor, whose edge is in its faces: P.tower)
    { const oct = []; for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4, r = Ai / Math.cos(Math.PI / 8); oct.push([Math.sin(a) * r, Math.cos(a) * r]); }
      core.push(cap(oct.reverse(), FT)); }                                  // (the plans' own winding, so it faces up)
    for (const F of PL.flights) { yield* rest();
      const du = F.b[0] - F.a[0], dv = F.b[1] - F.a[1], run = Math.hypot(du, dv), rise = F.b[2] - F.a[2];
      const n = Math.max(3, Math.round(rise / 0.19)), ux = du / run, uz = dv / run;
      const ly = Math.atan2(ux, uz);
      for (let i = 0; i < n; i++) { yield* rest();
        const t = (i + 0.5) / n, cu = F.a[0] + du * t, cv = F.a[1] + dv * t, ty = F.a[2] + rise * (i + 1) / n;
        tread.push(put(new THREE.BoxGeometry(PL.LW - 0.06, 0.05, run / n + 0.02), cu, ty - 0.025, cv, ly));
      }
      // two stringers and the handrail on the core side
      const nrm = TW_SIDE[F.side];
      for (const off of [PL.LW / 2 - 0.04, -(PL.LW / 2 - 0.04)]) { yield* rest();
        const ou = nrm[0] * off, ov = nrm[1] * off;
        stl.push(member(F.a[0] + ou, F.a[2] - 0.16, F.a[1] + ov, F.b[0] + ou, F.b[2] - 0.16, F.b[1] + ov, 0.05, 0.22));
      }
      stl.push(member(F.a[0] - nrm[0] * (PL.LW / 2 - 0.06), F.a[2] + 0.9, F.a[1] - nrm[1] * (PL.LW / 2 - 0.06), F.b[0] - nrm[0] * (PL.LW / 2 - 0.06), F.b[2] + 0.9, F.b[1] - nrm[1] * (PL.LW / 2 - 0.06), 0.04));
    }
    for (let k = 1; k < PL.nF; k++) { yield* rest();
      const r = PL.corner(k).rect;
      tread.push(put(new THREE.BoxGeometry(r.x1 - r.x0 - 0.04, 0.06, r.z1 - r.z0 - 0.04), (r.x0 + r.x1) / 2, k * PL.R - 0.03, (r.z0 + r.z1) / 2));
      // a light on the core at every other landing
      if (k % 2 === 0) { const q = TW_CORN[(k + PL.s0) % 4]; lit.push(put(new THREE.BoxGeometry(0.3, 0.06, 0.3), q[0] * (PL.N + 0.02), k * PL.R + 2.3, q[1] * (PL.N + 0.02))); }
    }
    for (const r of PL.rails) { yield* rest();
      stl.push(member(r[0], H + 1.05, r[1], r[2], H + 1.05, r[3], 0.045));
      stl.push(member(r[0], H + 0.55, r[1], r[2], H + 0.55, r[3], 0.03));
      const L = Math.hypot(r[2] - r[0], r[3] - r[1]), n = Math.max(1, Math.round(L / 1.0));
      for (let i = 0; i <= n; i++) stl.push(put(new THREE.BoxGeometry(0.05, 1.05, 0.05), r[0] + (r[2] - r[0]) * i / n, H + 0.53, r[1] + (r[3] - r[1]) * i / n));
    }
    // the guard rails on the open side: a top rail and a knee rail following
    // the walk, a post at each end and every 0.8 m
    for (const r of RAIL) { yield* rest();
      stl.push(member(r[0], r[2] + 0.95, r[1], r[3], r[5] + 0.95, r[4], 0.04));
      stl.push(member(r[0], r[2] + 0.5, r[1], r[3], r[5] + 0.5, r[4], 0.025));
      const L = Math.hypot(r[3] - r[0], r[4] - r[1]), n = Math.max(1, Math.round(L / 0.8));
      for (let i = 0; i <= n; i++) { const f = i / n; stl.push(put(new THREE.BoxGeometry(0.035, 0.95, 0.035), r[0] + (r[3] - r[0]) * f, r[2] + (r[5] - r[2]) * f + 0.475, r[1] + (r[4] - r[1]) * f)); }
    }
    // ---- THE SHAFT HAS AN INSIDE. P.tower's shaft is an outer skin, drawn to
    //      be seen from outside: from the stair its walls were not there and
    //      the airfield showed through them. The eight walls' inner faces, from
    //      the floor to the cab slab, and the doorway's reveal through the wall
    //      (two jambs and a head). Each face is wound to look at the room. ----
    const inner = [];
    { yield* rest();
      const pos = [], uv = [], A8 = Math.PI / 8, RI = Ai / Math.cos(A8);
      const face = function (p, want) {          // p: a quad's corners, want: the normal it must face
        const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
        const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const q = nn[0] * want[0] + nn[1] * want[1] + nn[2] * want[2] >= 0 ? [p[0], p[1], p[2], p[0], p[2], p[3]] : [p[0], p[2], p[1], p[0], p[3], p[2]];
        for (const v of q) {
          pos.push(v[0], v[1], v[2]);
          // metres on the face (u round the shaft or across the reveal, v up)
          uv.push((Math.abs(want[0]) > 0.9 ? v[2] : Math.atan2(v[0], v[2]) * RI) / 2, (Math.abs(want[1]) > 0.9 ? v[2] : v[1]) / 2);
        }
      };
      const at = function (ang, y) { return [Math.sin(ang) * RI, y, Math.cos(ang) * RI]; };
      for (let k = 0; k < 8; k++) { yield* rest();
        const a0 = k * 2 * A8 - A8, a1 = a0 + 2 * A8, inw = [-Math.sin(k * 2 * A8), 0, -Math.cos(k * 2 * A8)];
        if (k === 0 && o.door) {
          const dw = o.door.w / 2, dh = o.door.h;
          face([at(a0, dh), at(a1, dh), at(a1, top), at(a0, top)], inw);
          face([at(a0, 0), [-dw, 0, Ai], [-dw, dh, Ai], at(a0, dh)], inw);
          face([[dw, 0, Ai], at(a1, 0), at(a1, dh), [dw, dh, Ai]], inw);
          // the reveal: the jambs and the head through the wall's 0.3 m
          face([[-dw, 0, Ai], [-dw, 0, A], [-dw, dh, A], [-dw, dh, Ai]], [1, 0, 0]);
          face([[dw, 0, Ai], [dw, 0, A], [dw, dh, A], [dw, dh, Ai]], [-1, 0, 0]);
          face([[-dw, dh, Ai], [dw, dh, Ai], [dw, dh, A], [-dw, dh, A]], [0, -1, 0]);
        } else face([at(a0, 0), at(a1, 0), at(a1, top), at(a0, top)], inw);
      }
      const sk = new THREE.BufferGeometry();
      sk.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      sk.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      sk.computeVertexNormals();
      inner.push(sk);
    }
    const g = new THREE.Group(); g.name = "tower-stair";
    yield* apart([tread, stl, core, inner, lit]);
    yield* merged(g, tread, P.steelMat(0x5a6066), { cast: false });
    yield* merged(g, stl, P.steelMat(0xd2b21e), { cast: false });
    yield* merged(g, core, P.concreteMat(0x8a8780), { cast: true });
    yield* merged(g, inner, P.concreteMat(0x8a8780), { cast: false });
    if (lit.length) yield* merged(g, lit, lamp(0xfff2d0, 0.5, 1.1, o.root || parent), {});
    parent.add(g);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    return { group: g, cols: cols, plats: plats, plan: PL, flights: flightRecs, holes: PL.holes, arriveAt: PL.arriveAt };
  });

  /* ==============================================================
     JET BRIDGE — apron-drive, DOCKED. It is solved from two points:
     the rotunda on the terminal's gate floor and the aeroplane's L1
     door. A fixed link off the facade to the rotunda (on its column),
     two telescoping glazed tunnel sections that slope from the gate
     floor down to the door sill, the drive column on its wheel bogie
     under the outer section, and the cab square to the fuselage with
     its bellows canopy closed round the door. It returns the walkable
     deck and its walls in the caller's frame, so the tunnel you see is
     the tunnel you walk down.
     o: { ax, az, ya (rotunda centre + floor), wnx, wnz (facade outward
          normal), bx, bz, yb (door point on the skin + sill), nx, nz
          (outward normal of the fuselage at the door) }
     ============================================================== */
  P.jetBridge = parts(function* (parent, o, root) {
    const g = new THREE.Group();
    g.name = "jet-bridge";
    const skin = [], dark = [], rubber = [], glassG = [], conc = [], glassRecs = [], rail = [], lights = [];
    const jbGlass = (CBZ.addBreakableGlass && o.worldPt) ? function (lx, ly, lz, w, h, d, lyaw, lrx) {
      const recs = CBZ.addBreakableGlass(g, {
        x: lx, y: ly, z: lz, w: w, h: h, d: d,
        yaw: (o.worldYaw || 0) + (lyaw || 0), localYaw: lyaw || 0, localRx: lrx || 0,
        worldPt: o.worldPt, solid: true, view: true, maxBayW: 2.4,
      });
      for (const r of recs) glassRecs.push(r);
    } : null;
    const RR = 1.7, TH = 2.75;
    // ---- the rotunda and its fixed link to the facade
    const lk0x = o.ax - o.wnx * (RR + 1.5), lk0z = o.az - o.wnz * (RR + 1.5);
    // its wall, with the two ways through it left open (it was a whole drum, and one walked through steel)
    { yield* rest();
      const doors = [Math.atan2(-o.wnx, -o.wnz), Math.atan2(o.bx + o.nx * 3.25 - o.ax, o.bz + o.nz * 3.25 - o.az)], n = 40, st = Math.PI * 2 / n;
      const shut = function (i) { const a = (i + 0.5) * st; return doors.every(function (d) { return Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) > 0.86; }); };
      let i0 = 0; while (i0 < n && shut(i0)) i0++;
      for (let k = 0; k < n; k++) { yield* rest();
        if (!shut((i0 + k) % n)) continue; let m = 1; while (k + m < n && shut((i0 + k + m) % n)) m++;
        for (const inner of [false, true]) { yield* rest();
          const w = new THREE.CylinderGeometry(RR - (inner ? 0.07 : 0), RR - (inner ? 0.07 : 0), TH + 0.35, m, 1, true, ((i0 + k) % n) * st, m * st);
          if (inner) { const a = w.index.array, q = w.attributes.normal; for (let j = 0; j < a.length; j += 3) { const t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; } for (let j = 0; j < q.count; j++) q.setXYZ(j, -q.getX(j), q.getY(j), -q.getZ(j)); }
          skin.push(put(w, o.ax, o.ya + TH / 2, o.az));
        }
        k += m;
      }
    }
    dark.push(put(new THREE.CylinderGeometry(RR + 0.06, RR + 0.06, 0.25, 20), o.ax, o.ya + TH + 0.3, o.az));
    dark.push(put(new THREE.CylinderGeometry(RR * 0.95, RR * 0.95, 0.3, 20), o.ax, o.ya - 0.15, o.az));
    conc.push(put(new THREE.CylinderGeometry(0.45, 0.55, o.ya - 0.3, 12), o.ax, (o.ya - 0.3) / 2, o.az));   // the rotunda column
    { yield* rest();
      const mx = (lk0x + o.ax) / 2, mz = (lk0z + o.az) / 2, L = Math.hypot(o.ax - lk0x, o.az - lk0z);
      const yaw = Math.atan2(o.wnx, o.wnz);
      skin.push(put(boxM(2.9, 0.25, L, 1), mx, o.ya - 0.12, mz, yaw));
      skin.push(put(boxM(3.0, 0.2, L, 1), mx, o.ya + TH - 0.1, mz, yaw));
      // what you walk on and under: a rubber floor, a light strip (it was bare
      // steel plate inside, the same sheet as the walls)
      rubber.push(put(new THREE.BoxGeometry(2.6, 0.02, L), mx, o.ya + 0.014, mz, yaw));
      rubber.push(put(new THREE.CylinderGeometry(RR - 0.12, RR - 0.12, 0.02, 20), o.ax, o.ya + 0.014, o.az));
      lights.push(put(new THREE.BoxGeometry(0.3, 0.03, L - 0.4), mx, o.ya + TH - 0.215, mz, yaw));
      for (const sg of [-1, 1]) { yield* rest();
        const ox = Math.cos(yaw) * sg * 1.45, oz = -Math.sin(yaw) * sg * 1.45;
        skin.push(put(boxM(0.1, 1.0, L, 1), mx + ox, o.ya + 0.5, mz + oz, yaw));
        if (jbGlass) jbGlass(mx + ox, o.ya + 1.0 + (TH - 1.4) / 2, mz + oz, 0.05, TH - 1.4, L, yaw, 0);
        else glassG.push(put(new THREE.BoxGeometry(0.04, TH - 1.4, L), mx + ox, o.ya + 1.0 + (TH - 1.4) / 2, mz + oz, yaw));
      }
    }
    // ---- the cab, square to the fuselage
    const cw = 3.8, cd = 2.8, ch = TH + 0.35;
    const cx = o.bx + o.nx * (cd / 2 + 0.45), cz = o.bz + o.nz * (cd / 2 + 0.45);
    const cyaw = Math.atan2(o.nx, o.nz);             // cab local +z = away from the fuselage
    function cabPut(gg, lx, ly, lz) { gg.rotateY(cyaw); gg.translate(cx + lx * Math.cos(cyaw) + lz * Math.sin(cyaw), ly, cz - lx * Math.sin(cyaw) + lz * Math.cos(cyaw)); return gg; }
    skin.push(cabPut(boxM(cw, 0.25, cd, 1), 0, o.yb - 0.13, 0));
    rubber.push(cabPut(new THREE.BoxGeometry(cw - 0.3, 0.02, cd - 0.1), 0, o.yb + 0.008, 0));
    lights.push(cabPut(new THREE.BoxGeometry(1.6, 0.03, 0.3), 0, o.yb + ch - 0.225, 0.3));
    // the operator's console by the door: a pedestal with a sloped panel and a joystick
    dark.push(cabPut(new THREE.BoxGeometry(0.5, 0.95, 0.4), cw / 2 - 0.4, o.yb + 0.475, -cd / 2 + 0.45));
    rail.push(cabPut(new THREE.BoxGeometry(0.46, 0.03, 0.36), cw / 2 - 0.4, o.yb + 0.965, -cd / 2 + 0.45));
    dark.push(cabPut(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6), cw / 2 - 0.4, o.yb + 1.04, -cd / 2 + 0.45));
    skin.push(cabPut(boxM(cw + 0.1, 0.22, cd, 1), 0, o.yb + ch - 0.1, 0));
    for (const sg of [-1, 1]) { yield* rest();
      skin.push(cabPut(boxM(0.1, 1.0, cd, 1), sg * cw / 2, o.yb + 0.5, 0));
      if (jbGlass) jbGlass(cx + sg * cw / 2 * Math.cos(cyaw), o.yb + 1.0 + (ch - 1.35) / 2, cz - sg * cw / 2 * Math.sin(cyaw), 0.05, ch - 1.35, cd, cyaw, 0);
      else glassG.push(cabPut(new THREE.BoxGeometry(0.04, ch - 1.35, cd), sg * cw / 2, o.yb + 1.0 + (ch - 1.35) / 2, 0));
    }
    // bellows canopy: concertina hoops from the cab face to the skin
    for (let i = 0; i < 4; i++) { yield* rest();
      const lz = -cd / 2 - 0.1 - i * 0.1, grow = 0.07 * i;
      rubber.push(cabPut(new THREE.BoxGeometry(2.9 + grow, 0.16, 0.12), 0, o.yb + ch + 0.02 + grow / 2, lz));
      for (const sg of [-1, 1]) rubber.push(cabPut(new THREE.BoxGeometry(0.16, ch + grow, 0.12), sg * (2.9 + grow) / 2, o.yb + ch / 2, lz));
    }
    rubber.push(cabPut(new THREE.BoxGeometry(3.0, 0.14, 0.45), 0, o.yb - 0.06, -cd / 2 - 0.25));   // bumper sill
    dark.push(cabPut(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 10), 1.1, o.yb - 0.34, -cd / 2 + 0.3));   // auto-leveller wheel
    // ---- the tunnel: rotunda edge -> cab rear
    const rx = cx + o.nx * cd / 2, rz = cz + o.nz * cd / 2;
    let ux = rx - o.ax, uz = rz - o.az;
    const Lr = Math.hypot(ux, uz) || 1;
    ux /= Lr; uz /= Lr;
    const Ax = o.ax + ux * RR, Az = o.az + uz * RR;
    const L = Math.hypot(rx - Ax, rz - Az);
    const tyaw = Math.atan2(ux, uz);
    const dy = o.yb - o.ya;
    const pitch = -Math.asin(Math.max(-0.2, Math.min(0.2, dy / Math.max(1, L))));
    const lxv = Math.cos(tyaw), lzv = -Math.sin(tyaw);     // lateral unit (tunnel local +x)
    function tun(gg, s, lat, yoff) {
      // gg authored along +z centred at 0; place its centre at arclength s
      gg.rotateX(pitch); gg.rotateY(tyaw);
      const y = o.ya + dy * (s / L) + yoff;
      gg.translate(Ax + ux * s + lxv * lat, y, Az + uz * s + lzv * lat);
      return gg;
    }
    const sects = [[0, L * 0.58, 2.7, TH], [L * 0.5, L, 3.0, TH + 0.25]];
    for (let si = 0; si < sects.length; si++) { yield* rest();
      const sc = sects[si];
      const s0 = sc[0], s1 = sc[1], w = sc[2], h = sc[3], len = s1 - s0, sm = (s0 + s1) / 2;
      const yStep = si === 0 ? 0.015 : 0;
      skin.push(tun(boxM(w, 0.22, len, 1), sm, 0, -0.11 + yStep));
      skin.push(tun(boxM(w + 0.1, 0.18, len, 1), sm, 0, h - 0.09));
      // ribbed rubber underfoot with its cross ribs, a handrail down each side on brackets, lights overhead
      const sR0 = si === 1 ? sects[0][1] : s0, rLen = Math.max(0.1, s1 - sR0), rMid = (sR0 + s1) / 2;
      rubber.push(tun(new THREE.BoxGeometry(w - 0.3, 0.02, rLen), rMid, 0, 0.012 + yStep));
      for (let s = sR0 + 0.4; s < s1 - 0.2; s += 0.8) rubber.push(tun(new THREE.BoxGeometry(w - 0.34, 0.012, 0.05), s, 0, 0.026 + yStep));
      lights.push(tun(new THREE.BoxGeometry(0.3, 0.03, len - 0.8), sm, 0, h - 0.2));
      for (const sg of [-1, 1]) { yield* rest();
        rail.push(tun(new THREE.BoxGeometry(0.045, 0.045, len - 0.3), sm, sg * (w / 2 - 0.13), 0.98));
        for (let s = s0 + 0.6; s < s1 - 0.3; s += 1.2) rail.push(tun(new THREE.BoxGeometry(0.1, 0.03, 0.03), s, sg * (w / 2 - 0.08), 0.95));
      }
      for (const sg of [-1, 1]) { yield* rest();
        skin.push(tun(boxM(0.08, 0.95, len, 1), sm, sg * w / 2, 0.47));
        skin.push(tun(boxM(0.08, 0.5, len, 1), sm, sg * w / 2, h - 0.43));
        if (jbGlass) {
          const gy = o.ya + dy * (sm / L) + 0.95 + (h - 1.63) / 2;
          jbGlass(Ax + ux * sm + lxv * (sg * w / 2), gy, Az + uz * sm + lzv * (sg * w / 2), 0.05, h - 1.63, len, tyaw, pitch);
        } else {
          glassG.push(tun(new THREE.BoxGeometry(0.04, h - 1.63, len), sm, sg * w / 2, 0.95 + (h - 1.63) / 2));
        }
        for (let s = s0 + 0.6; s < s1 - 0.3; s += 1.2) dark.push(tun(new THREE.BoxGeometry(0.1, h, 0.08), s, sg * (w / 2 + 0.03), h / 2 - 0.05));
      }
      // A top rail and two posts around the telescoping joint. A solid
      // sheet here used to cover the entire passage from inside.
      dark.push(tun(new THREE.BoxGeometry(w + 0.22, 0.22, 0.16), s1 - 0.08, 0, h - 0.05));
      for (const sg of [-1, 1]) dark.push(tun(new THREE.BoxGeometry(0.16, h, 0.16), s1 - 0.08, sg * w / 2, h / 2));
    }
    // ---- drive column at 70 % along, on its bogie
    const sc = L * 0.72;
    const colx = Ax + ux * sc, colz = Az + uz * sc;
    const fy = o.ya + dy * (sc / L) - 0.25;
    const legH = fy;
    dark.push(put(new THREE.BoxGeometry(2.5, 0.4, 0.7), colx, fy, colz, tyaw));
    for (const sg of [-1, 1]) { yield* rest();
      const px = colx + lxv * sg * 0.95, pz = colz + lzv * sg * 0.95;
      skin.push(put(boxM(0.34, legH - 0.9, 0.34, 1), px, 0.9 + (legH - 0.9) / 2, pz, tyaw));
      dark.push(put(new THREE.CylinderGeometry(0.08, 0.08, legH - 1.1, 8), colx + lxv * sg * 0.6, 1.0 + (legH - 1.1) / 2, colz + lzv * sg * 0.6));
      rubber.push(put(new THREE.CylinderGeometry(0.5, 0.5, 0.38, 16), colx + lxv * sg * 1.15, 0.5, colz + lzv * sg * 1.15, tyaw, 0, Math.PI / 2));
      dark.push(put(new THREE.CylinderGeometry(0.22, 0.22, 0.4, 10), colx + lxv * sg * 1.15, 0.5, colz + lzv * sg * 1.15, tyaw, 0, Math.PI / 2));
    }
    dark.push(put(new THREE.BoxGeometry(2.9, 0.5, 0.8), colx, 0.85, colz, tyaw));
    yield* apart([skin, dark, rubber, rail, lights, glassG, conc]);
    yield* merged(g, skin, P.steelMat(0xd5d9dd), { cast: true });
    yield* merged(g, dark, cmat(0x3a4046), { cast: true });
    yield* merged(g, rubber, cmat(0x1b1d20), { cast: true });
    yield* merged(g, rail, P.steelMat(0x8c9298), {});
    // (one shared fitting material: a bridge is rebuilt every time it docks, and a
    // day/night lamp of its own each time would pile up in the night list)
    yield* merged(g, lights, once("jb|light", function () { return mat(0xfff4dc, { emissive: 0xfff4dc, ei: 0.6 }); }), {});
    yield* merged(g, glassG, P.glassMat(0.5), { cast: false, receive: false });
    yield* merged(g, conc, P.concreteMat(), { cast: true });
    parent.add(g);

    // ---- the walkable deck, in the caller's frame: [cx, cz, w, d, top]
    const deck = [], walls = [];
    // fixed link + rotunda
    { yield* rest();
      const L2 = Math.hypot(o.ax - lk0x, o.az - lk0z);
      for (let s = 0; s <= L2; s += 0.9) deck.push([lk0x + o.wnx * s, lk0z + o.wnz * s, 2.4, 2.4, o.ya]);
      deck.push([o.ax, o.az, 3.0, 3.0, o.ya]);
    }
    for (let s = 0; s <= L + 0.01; s += 0.8) { yield* rest();
      const y = o.ya + dy * (s / L);
      deck.push([Ax + ux * s, Az + uz * s, 2.2, 2.2, y]);
      // The panes own their opening. Low panels and upper rails remain
      // when glass goes, and follow the same slope as the tunnel.
      const width = s < L * 0.58 ? 2.7 : 3.0, high = s < L * 0.58 ? TH : TH + 0.25;
      for (const sg of [-1, 1]) {
        const x = Ax + ux * s + lxv * sg * width / 2, z = Az + uz * s + lzv * sg * width / 2;
        walls.push([x,z,0.08,0.81,y,y+0.95,tyaw], [x,z,0.08,0.81,y+high-0.68,y+high,tyaw]);
      }
    }
    // the cab deck, right up to the door
    for (let a = -1; a <= 1; a++) for (let b = -0.5; b <= 1.01; b += 0.75) {
      deck.push([cx + Math.cos(cyaw) * a * 1.1 + Math.sin(cyaw) * b * 0.9 - o.nx * 0.45, cz - Math.sin(cyaw) * a * 1.1 + Math.cos(cyaw) * b * 0.9 - o.nz * 0.45, 1.6, 1.6, o.yb]);
    }
    for (const sg of [-1, 1]) {
      walls.push([cx + Math.cos(cyaw) * sg * cw / 2, cz - Math.sin(cyaw) * sg * cw / 2, 0.1, cd, o.yb, o.yb + 1, cyaw]);
      const a = Math.atan2(o.wnx, o.wnz);
      walls.push([(lk0x + o.ax) / 2 + Math.cos(a) * sg * 1.45, (lk0z + o.az) / 2 - Math.sin(a) * sg * 1.45,
        0.1, RR + 1.5, o.ya, o.ya + 1, a]);
    }
    return {
      group: g, deck: deck, walls: walls, glassRecs: glassRecs,
      col: { x: colx, z: colz, w: 3.0, d: 1.2, h: legH },
      rotundaCol: { x: o.ax, z: o.az, w: 1.1, d: 1.1, h: o.ya - 0.3 },
      cab: { x: cx - o.nx * (cd / 2), z: cz - o.nz * (cd / 2), y: o.yb },
      length: L, slope: Math.abs(dy) / Math.max(1, L),
    };
  });

  /* ==============================================================
     THE BUILDINGS. Each builder authors in its OWN frame (origin at the
     building's centre on the ground, front = local +z) and returns
       { group, cols: [[cx, cz, w, d, yaw, y0, y1]], plats: [...], ... }
     in that frame. buildAirfield places the group and turns the
     footprints into world colliders (chopped when the field is crooked).
     ============================================================== */

  // sliding door leaves across an opening of width W, height Hd, at local
  // z = zf (front face), `open` = the fraction of the width standing open
  // (the leaves stack at both ends, on parallel tracks, as real hangar
  // doors do). Returns {geos, cols} for the closed leaves.
  function slidingDoors(W, Hd, zf, open, nLeaves) {
    const n = nLeaves || Math.max(4, Math.round(W / 9) & ~1);
    const lw = W / n, geos = [], frame = [], cols = [];
    const nOpen = Math.min(n - 2, Math.round((open || 0) * n / 2) * 2);   // even, centred
    const firstOpen = (n - nOpen) / 2;
    for (let i = 0; i < n; i++) {
      let x = -W / 2 + lw * (i + 0.5), track = i % 2;
      if (i >= firstOpen && i < firstOpen + nOpen) {
        // slid out of the opening: stacked behind the end leaves
        const left = i < n / 2;
        const k = left ? (i - firstOpen) : (firstOpen + nOpen - 1 - i);
        x = left ? (-W / 2 + lw * 0.5 + (k + 1) * 0.02) : (W / 2 - lw * 0.5 - (k + 1) * 0.02);
        track = 2 + k;
      }
      const z = zf + 0.25 + track * 0.32;
      geos.push(put(boxM(lw - 0.04, Hd, 0.22, 1, true), x, Hd / 2, z));
      // leaf framing: top and bottom rails and a mid rail, darker
      frame.push(put(new THREE.BoxGeometry(lw - 0.04, 0.25, 0.26), x, Hd - 0.13, z));
      frame.push(put(new THREE.BoxGeometry(lw - 0.04, 0.25, 0.26), x, 0.13, z));
      frame.push(put(new THREE.BoxGeometry(lw - 0.04, 0.12, 0.26), x, Hd / 2, z));
      if (!(i >= firstOpen && i < firstOpen + nOpen)) cols.push([x, z, lw, 0.5, 0, 0, Hd]);
    }
    return { geos: geos, frame: frame, cols: cols, gap: nOpen * lw };
  }

  /* WHAT IS IN FOR MAINTENANCE: where a hangar's airframe stands (nose to the
     doors, 6 m in) and where its work stand and jacks go round it, in the
     airframe's own metres (nose +z, origin mid-fuselage on the floor). The
     body box is the solid part a player bumps into (half width, y0, y1). */
  const HANGAR_AC = {
    narrowbody: { L: 37.6, stand: [4.2, 12.5], jacks: [[-8.5, -1.5], [8.5, -1.5], [0, 15.5]], body: [2.0, 1.1, 5.6] },
    bizjet: { L: 20.9, stand: [4.3, -7.0], jacks: [[-4.6, -0.8], [4.6, -0.8], [0, 7.4]], body: [1.1, 0.8, 3.0] },
    turboprop: { L: 27.2, stand: [3.0, 9.5], jacks: [[-5.2, 0.2], [5.2, 0.2], [0, 10.5]], body: [1.45, 0.8, 3.7] },
  };
  P.HANGAR_AC = HANGAR_AC;

  /* HANGAR. type 'arch': a segmental barrel vault on low side walls, ribs
     every 6 m, glazed arch infill over the doors; type 'portal': a portal
     frame with a 6 degree duo-pitch roof, ribbon windows and a door header
     beam. Both: full-width sliding leaves (some open), an epoxy floor,
     high-bay lamps, a work stand. o: { w, d, h, type, open, tint } */
  P.hangar = parts(function* (o) {
    const W = o.w || 44, D = o.d || 40, Hh = o.h || 14, type = o.type || "arch";
    const g = new THREE.Group();
    g.name = "hangar";
    const clad = [], roof = [], dark = [], steel = [], glassG = [], floor = [], lampsG = [], yellow = [];
    const cols = [];
    const eave = Hh - Math.tan(6 * Math.PI / 180) * W / 2;
    // the door runs the full width, so the side walls (arch springing /
    // portal eaves) stand above the door head
    const doorH = type === "arch" ? Hh * 0.6 : Math.min(eave - 1.2, 18);
    const zF = D / 2, zB = -D / 2;
    let profile, archR, archY;                       // the section, as points across x
    if (type === "arch") {
      const hs = doorH + 0.6, rise = Hh - hs, R = ((W / 2) * (W / 2) + rise * rise) / (2 * rise), cy = Hh - R;
      archR = R; archY = cy;
      const a0 = Math.asin((W / 2) / R);
      profile = [];
      for (let i = 0; i <= 24; i++) { yield* rest();
        const a = -a0 + (2 * a0) * (i / 24);
        profile.push([R * Math.sin(a), cy + R * Math.cos(a)]);
      }
      profile.unshift([-W / 2, 0]); profile.push([W / 2, 0]);
    } else {
      profile = [[-W / 2, 0], [-W / 2, eave], [0, Hh], [W / 2, eave], [W / 2, 0]];
    }
    // the roof skin (and upper walls) along the depth, profiled sheet
    for (let i = 0; i < profile.length - 1; i++) { yield* rest();
      if (type !== "arch" && (i === 0 || i === profile.length - 2)) continue;  // punched side walls below
      const a = profile[i], b = profile[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const q = new THREE.PlaneGeometry(D, L);
      uvScale(q, D, L);
      // plane in XY facing +z -> spanning depth (z) and y, facing +/-x, then
      // tilted onto the segment; which way it faces is decided before the
      // tilt so the skin always faces out of the building
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const flip = (Math.sin(ang) * mx - Math.cos(ang) * (my - Hh * 0.3)) < 0;
      q.rotateY(flip ? -Math.PI / 2 : Math.PI / 2);
      q.rotateZ(ang - Math.PI / 2);
      q.translate(mx, my, 0);
      (i === 0 || i === profile.length - 2 ? clad : roof).push(q);
    }
    // gable walls: the back is solid cladding, the front is a header over the door. They end two centimetres under the roof sheet
    const under = profile.map(function (p) { return [p[0], p[1] > 0.001 ? p[1] - 0.02 : p[1]]; });
    const backShape = under.slice();
    const bw = prism(backShape, 0.3);
    bw.translate(0, 0, zB - 0.3);
    clad.push(uvScale(bw, 1, 1));
    // front: everything in the section above the door head
    { yield* rest();
      const fr = under.filter(function (p) { return p[1] >= doorH; });
      const pts = [[-W / 2, doorH]].concat(fr.filter(function (p) { return p[1] > doorH; })).concat([[W / 2, doorH]]);
      if (type === "arch") {
        // Cut a ribbon inside the curve, clear of the door header.
        const lo = doorH + 1.14, hi = Math.min(Hh - 0.15, lo + 1.6);
        const half = Math.sqrt(Math.max(0, archR * archR - (hi - archY) ** 2)) * 0.88;
        const cap = prism(pts, 0.3, [[[-half, lo], [half, lo], [half, hi], [-half, hi]]]);
        cap.translate(0, 0, zF - 0.3); clad.push(cap);
        if (!addKitGlass(g, o, 0, (hi + lo) / 2, zF - 0.15, half * 2 + 0.06, hi - lo + 0.06, 0.06, 0, true))      // (it is let into the wall: its edges are out of sight)
          glassG.push(put(new THREE.BoxGeometry(half * 2 + 0.06, hi - lo + 0.06, 0.05), 0, (lo + hi) / 2, zF - 0.15));
        cols.push([0, zF, W, 0.4, 0, doorH, lo], [0, zF, half * 2, 0.4, 0, hi, Hh]);
        for (const sg of [-1, 1]) cols.push([sg * (W / 2 + half) / 2, zF, W / 2 - half, 0.4, 0, lo, hi]);
      } else {
        const fp = prism(pts, 0.3);
        fp.translate(0, 0, zF - 0.3);
        clad.push(fp);
      }
      // the door header beam and the track
      dark.push(put(new THREE.BoxGeometry(W + 0.4, 1.1, 1.8), 0, doorH + 0.55, zF + 0.6));
      steel.push(put(new THREE.BoxGeometry(W + 6, 0.12, 1.6), 0, 0.06, zF + 0.6));
      // door pockets: the end columns the leaves stack against
      for (const sg of [-1, 1]) dark.push(put(new THREE.BoxGeometry(0.8, doorH + 1.1, 2.0), sg * (W / 2 + 0.2), (doorH + 1.1) / 2, zF + 0.5));
    }
    const doors = slidingDoors(W, doorH, zF, o.open == null ? 0.5 : o.open, o.leaves);
    for (const q of doors.geos) clad.push(q);
    for (const q of doors.frame) dark.push(q);
    for (const c of doors.cols) cols.push(c);
    // side walls: ribbon windows on a portal shed
    if (type !== "arch") {
      for (const sg of [-1, 1]) { yield* rest();
        const wy = Math.min(profile[1][1] - 1.5, 7);
        punchedWall(D, eave, [[-0.45 * D, 0.45 * D, wy - 0.6, wy + 0.6]], (z, d, lo, hi) => {
          clad.push(put(boxM(0.2, hi - lo, d, 1), sg * W / 2, (hi + lo) / 2, z));
          cols.push([sg * W / 2, z, 0.2, d, 0, lo, hi]);
        });
        if (!addKitGlass(g, o, sg * W / 2, wy, 0, D * 0.9, 1.2, 0.06, Math.PI / 2, true)) {
          glassG.push(put(new THREE.BoxGeometry(0.05, 1.2, D * 0.9), sg * (W / 2 + 0.03), wy, 0));
        }
      }
    }
    // arch ribs / portal rafters inside, every 6 m
    for (let z = zB + 3; z < zF - 1; z += 6) { yield* rest();
      for (let i = 1; i < profile.length - 2; i++) { yield* rest();
        const a = profile[i], b = profile[i + 1];
        steel.push(member(a[0] * 0.985, a[1] - 0.35, z, b[0] * 0.985, b[1] - 0.35, z, 0.25, 0.5));
      }
      if (type !== "arch") for (const sg of [-1, 1]) steel.push(put(new THREE.BoxGeometry(0.4, profile[1][1], 0.5), sg * (W / 2 - 0.4), profile[1][1] / 2, z));
      // high-bay lamps hanging from the rafters
      for (const lx of [-W / 4, 0, W / 4]) { yield* rest();
        const top = type === "arch" ? Hh - 1.5 : Hh - 1.2;
        steel.push(put(new THREE.CylinderGeometry(0.01, 0.01, 2.2, 3), lx, top - 1.1, z));
        dark.push(put(new THREE.CylinderGeometry(0.25, 0.42, 0.45, 10, 1, true), lx, top - 2.3, z));
        lampsG.push(put(new THREE.CircleGeometry(0.38, 10), lx, top - 2.52, z, 0, Math.PI / 2));
      }
    }
    // the floor: sealed concrete with a painted aircraft centreline
    floor.push(put(boxM(W - 0.6, 0.06, D - 0.6, 1), 0, 0.03, 0));
    yellow.push(put(new THREE.BoxGeometry(0.2, 0.01, D - 4), 0, 0.080, 0));
    // walked on where drawn: the floor slab and the door track across the front
    const hplats = [[0, 0, W - 0.6, D - 0.6, 0.06], [0, zF + 0.6, W + 6, 1.6, 0.12]];
    // the airframe in for maintenance (built by the dressing pass), and the
    // work stand and jacks set round it; an empty hangar keeps them where they were
    const AC = o.aircraft && HANGAR_AC[o.aircraft] ? HANGAR_AC[o.aircraft] : null;
    const acZ = AC ? zF - AC.L / 2 - 6 : 0;
    if (AC) cols.push([0, acZ, AC.body[0] * 2, AC.L * 0.86, 0, AC.body[1], AC.body[2]]);
    // a maintenance work stand (yellow steel, two decks, stair) and tool chests
    { yield* rest();
      const sx = AC ? AC.stand[0] : W * 0.22, sz = AC ? acZ + AC.stand[1] : -D * 0.1;
      for (const y of [2.2, 4.4]) yellow.push(put(new THREE.BoxGeometry(3.2, 0.08, 6), sx, y, sz));
      for (const cx of [-1.5, 1.5]) for (const cz of [-2.9, 2.9]) yellow.push(put(new THREE.BoxGeometry(0.12, 5.4, 0.12), sx + cx, 2.7, sz + cz));
      for (const y of [3.2, 5.4]) for (const cx of [-1.55, 1.55]) yellow.push(put(new THREE.BoxGeometry(0.05, 0.05, 6), sx + cx, y, sz));
      yellow.push(member(sx - 1.6, 0.0, sz + 5.5, sx - 1.6, 2.2, sz + 2.9, 0.9, 0.08));
      cols.push([sx, sz, 3.2, 6, 0, 0, 5.4]);
    }
    /* WHAT A HANGAR NEEDS BESIDES A FLOOR. It was a shed with one work stand
       and four dark boxes for "tool chests": no office, no stores, nowhere to
       work. Along the back wall now: a two-storey block (stores below behind a
       door and a hatch, the hangar office above with windows over the floor,
       reached by a steel stair), parts racking with crates, a workbench with
       a vice under a tool board, roller tool cabinets with drawers, a pair of
       tripod jacks, oil drums on a bund, extinguisher points, and a marked
       walkway. (city/airport_fitout.js's pen; the small things need it.) */
    if (P.fit && P.fit.Pen) {
      const B = {}, pen = P.fit.Pen(B);
      pen.push(0, 0.06, 0);
      // --- the office and stores block in the back corner
      const bw = Math.min(16, W * 0.32), bd = 5, bh = 6.2, bx = W / 2 - 1.2 - bw / 2, bz = zB + 0.2 + bd / 2;
      pen.push(bx, 0, bz);
      pen.tbox("wall", bw, bh, 0.2, 0, bh / 2, -bd / 2 + 0.1);
      pen.tbox("wall", 0.2, bh, bd, bw / 2 - 0.1, bh / 2, 0);
      // left end wall: solid on ground floor, real doorway opening on the upper floor at the stair landing
      const zT0 = bd / 2 + 1.6 - 9 * 0.3 - 0.15 - 0.6;
      const dZ0 = zT0 - 0.48, dZ1 = zT0 + 0.48;
      pen.tbox("wall", 0.2, 3.12, bd, -bw / 2 + 0.1, 1.56, 0);
      if (dZ0 > -bd / 2 + 0.05) pen.tbox("wall", 0.2, bh - 3.12, dZ0 + bd / 2, -bw / 2 + 0.1, 3.12 + (bh - 3.12) / 2, (-bd / 2 + dZ0) / 2);
      if (bd / 2 - dZ1 > 0.05) pen.tbox("wall", 0.2, bh - 3.12, bd / 2 - dZ1, -bw / 2 + 0.1, 3.12 + (bh - 3.12) / 2, (dZ1 + bd / 2) / 2);
      pen.tbox("wall", 0.2, bh - 5.22, dZ1 - dZ0, -bw / 2 + 0.1, 5.22 + (bh - 5.22) / 2, zT0);
      pen.tbox("wall", bw, 0.25, bd, 0, 3.0, 0);                                     // the office floor
      pen.tbox("wall", bw + 0.3, 0.2, bd + 0.3, 0, bh + 0.1, 0);                     // the lid
      // front, ground: wall in pieces round the stores door and the issue hatch
      pen.tbox("wall", bw * 0.5 - 1.6, 2.88, 0.2, -bw / 4 - 0.8, 1.44, bd / 2 - 0.1);
      pen.tbox("wall", bw * 0.5 - 2.6, 2.88, 0.2, bw / 4 + 1.3, 1.44, bd / 2 - 0.1);
      pen.tbox("wall", 1.0, 0.78, 0.2, -1.1, 2.49, bd / 2 - 0.1);                    // over the door
      pen.tbox("wall", 2.2, 1.0, 0.2, 1.5, 0.5, bd / 2 - 0.1);                       // under the hatch
      pen.tbox("wall", 2.2, 0.68, 0.2, 1.5, 2.54, bd / 2 - 0.1);                     // over it
      pen.tbox("wall", 0.5, 2.88, 0.2, 0.15, 1.44, bd / 2 - 0.1);                    // between them
      pen.push(0, 0, bd / 2 - 0.1); P.fit.staffDoor(pen, null, -1.1, 0.96, null, true); pen.pop();
      pen.box("steel", 2.3, 0.05, 0.5, 1.5, 1.02, bd / 2 + 0.1);                     // the hatch's counter
      for (let i = 0; i < 6; i++) pen.box("steel", 2.1, 0.1, 0.03, 1.5, 2.15 - i * 0.11, bd / 2 - 0.05);   // its shutter, half down
      for (const sx of [-1, 1]) pen.box("steel", 0.06, 1.2, 0.1, 1.5 + sx * 1.1, 1.6, bd / 2 - 0.05);
      // front, upper: a dado, a band of windows in frames, a head
      pen.tbox("wall", bw, 1.0, 0.2, 0, 3.62, bd / 2 - 0.1);
      pen.tbox("wall", bw, 0.7, 0.2, 0, bh - 0.35, bd / 2 - 0.1);
      const nw = Math.max(2, Math.round(bw / 3.2));
      for (let i = 0; i <= nw; i++) pen.box("frame", 0.12, bh - 4.82, 0.22, -bw / 2 + 0.06 + i * ((bw - 0.12) / nw), 4.12 + (bh - 4.82) / 2, bd / 2 - 0.1);
      if (!addKitGlass(g, o, bx, 4.18 + (bh - 4.82) / 2, bz + bd / 2 - 0.1, bw - 0.2, bh - 4.82, 0.04, 0, true)) pen.box("glass", bw - 0.2, bh - 4.82, 0.04, 0, 4.12 + (bh - 4.82) / 2, bd / 2 - 0.1);
      // inside the office, seen through the glass: desks and screens along the window
      for (let i = 0; i < nw; i++) { yield* rest();
        const dxo = -bw / 2 + (i + 0.5) * (bw / nw);
        pen.box("wood", 1.6, 0.04, 0.7, dxo, 3.87, bd / 2 - 0.7);
        pen.box("frame", 0.05, 0.72, 0.6, dxo - 0.7, 3.5, bd / 2 - 0.7);
        pen.box("frame", 0.05, 0.72, 0.6, dxo + 0.7, 3.5, bd / 2 - 0.7);
        P.fit.monitor(pen, dxo, 3.89, bd / 2 - 0.55, Math.PI, 0.5);
      }
      pen.box("lit", bw - 2, 0.04, 0.2, 0, bh - 0.72, 0);
      // the stair up to the office door at the end of the block, with its landing and rails
      {
        const sx0 = -bw / 2 - 1.3, n = 10, rise = 3.12 / n, going = 0.3;
        for (let k = 0; k < n; k++) { yield* rest();
          const y = (k + 1) * rise, z = bd / 2 + 1.6 - k * going;
          pen.box("steel", 1.0, 0.05, going + 0.02, sx0, y - 0.03, z);
          hplats.push([bx + sx0, bz + z, 1.0, going + 0.04, 0.06 + y]);
        }
        const zT = bd / 2 + 1.6 - (n - 1) * going - going / 2 - 0.6;
        pen.box("steel", 1.3, 0.06, 1.2, sx0 + 0.15, 3.1, zT);                        // the landing
        hplats.push([bx + sx0 + 0.15, bz + zT, 1.3, 1.2, 0.06 + 3.13]);
        for (const e of [-1, 1]) { yield* rest();
          pen.add("steel", P.member(sx0 + e * 0.5, 0, bd / 2 + 1.75, sx0 + e * 0.5, 3.0, bd / 2 + 1.6 - (n - 1) * going, 0.05, 0.22));
          pen.add("steel", P.member(sx0 + e * 0.5, 1.0, bd / 2 + 1.75, sx0 + e * 0.5, 4.0, bd / 2 + 1.6 - (n - 1) * going, 0.04, 0.04));
          for (const t of [0, 0.5, 1]) pen.box("steel", 0.04, 1.0, 0.04, sx0 + e * 0.5, 0.5 + 3.0 * t, bd / 2 + 1.75 - (0.15 + (n - 1) * going) * t);
        }
        for (const lz of [zT - 0.55, zT + 0.55]) pen.box("steel", 0.08, 3.1, 0.08, sx0 - 0.45, 1.55, lz);
        pen.box("steel", 0.04, 1.0, 1.2, sx0 - 0.48, 3.6, zT);
        // real open office door at the top of the stairs, swung into the furnished upper office
        pen.push(-bw / 2 + 0.1, 3.12, zT, -Math.PI / 2);
        P.fit.staffDoor(pen, null, 0, 0.94, null, true);
        pen.pop();
      }
      pen.pop();
      // perimeter wall colliders + walkable upper office floor (replaces the solid block so both rooms are enterable)
      cols.push([bx, bz - bd / 2 + 0.1, bw, 0.22, 0, 0, bh]);
      cols.push([bx + bw / 2 - 0.1, bz, 0.22, bd, 0, 0, bh]);
      cols.push([bx - bw / 2 + 0.1, bz, 0.22, bd, 0, 0, 3.12]);
      if (dZ0 > -bd / 2 + 0.05) cols.push([bx - bw / 2 + 0.1, bz + (-bd / 2 + dZ0) / 2, 0.22, dZ0 + bd / 2, 0, 3.12, bh]);
      if (bd / 2 - dZ1 > 0.05) cols.push([bx - bw / 2 + 0.1, bz + (dZ1 + bd / 2) / 2, 0.22, bd / 2 - dZ1, 0, 3.12, bh]);
      cols.push([bx - bw / 4 - 0.8, bz + bd / 2 - 0.1, bw * 0.5 - 1.6, 0.22, 0, 0, 3.12]);
      cols.push([bx + bw / 4 - 0.3, bz + bd / 2 - 0.1, bw * 0.5 + 0.6, 0.22, 0, 0, 3.12]);
      cols.push([bx, bz + bd / 2 - 0.1, bw, 0.22, 0, 3.12, 4.18], [bx, bz + bd / 2 - 0.1, bw, 0.22, 0, bh - 0.64, bh + 0.06]);
      hplats.push([bx, bz, bw - 0.25, bd - 0.25, 0.06 + 3.13]);
      // --- parts racking along the back wall: uprights, beams, decks, crates
      // (beside the stores, with the bench and the tool cabinets: one working corner, not strung along the wall)
      const rn = W > 60 ? 5 : 3, rx0 = bx - bw / 2 - 3.6 - rn * 2.8;
      for (let b = 0; b <= rn; b++) for (const dz of [0.25, 1.15]) pen.box("steel", 0.08, 4.2, 0.08, rx0 + b * 2.8, 2.1, zB + 0.5 + dz);
      for (let b = 0; b < rn; b++) for (let lv = 0; lv < 4; lv++) { yield* rest();
        const y = 0.25 + lv * 1.25, cxr = rx0 + b * 2.8 + 1.4;
        for (const dz of [0.25, 1.15]) pen.box("yellow", 2.72, 0.1, 0.05, cxr, y, zB + 0.5 + dz);
        pen.box("wood", 2.7, 0.03, 0.95, cxr, y + 0.06, zB + 1.2);
        for (let k = 0; k < 3; k++) if ((b * 7 + lv * 3 + k) % 4) pen.box(k % 2 ? "wood" : "shell", 0.7, 0.5 + ((b + k) % 2) * 0.2, 0.7, cxr - 0.9 + k * 0.9, y + 0.33 + ((b + k) % 2) * 0.1, zB + 1.2);
      }
      cols.push([rx0 + rn * 1.4, zB + 1.2, rn * 2.8 + 0.2, 1.1, 0, 0, 4.2]);
      // --- the workbench: steel frame, timber top, a vice, the tool board over it
      const wxb = rx0 - 2.4, wzb = zB + 0.9;
      pen.push(wxb, 0, wzb);
      pen.box("wood", 3.0, 0.07, 0.8, 0, 0.9, 0);
      for (const sx of [-1.4, 1.4]) for (const sz of [-0.33, 0.33]) pen.box("steel", 0.06, 0.87, 0.06, sx, 0.435, sz);
      pen.box("steel", 2.8, 0.04, 0.7, 0, 0.25, 0);
      pen.box("frame", 0.16, 0.14, 0.3, 1.0, 1.0, 0.2); pen.box("frame", 0.2, 0.08, 0.1, 1.0, 1.08, 0.36);
      pen.cyl("steel", 0.012, 0.012, 0.3, 1.0, 1.02, 0.5, 5, Math.PI / 2);
      pen.box("shell", 3.0, 1.2, 0.04, 0, 1.75, -0.38);
      for (let k = 0; k < 9; k++) pen.box("steel", 0.04, 0.2 + (k % 3) * 0.1, 0.02, -1.25 + k * 0.31, 1.75, -0.35);
      pen.pop();
      cols.push([wxb, wzb, 3.0, 0.8, 0, 0, 0.95]);
      // --- roller tool cabinets: red body, drawer fronts with pulls, a top tray, casters
      for (let k = 0; k < 3; k++) { yield* rest();
        pen.push(rx0 - 5.2 - k * 1.3, 0, zB + 0.75);
        for (const sx of [-0.4, 0.4]) for (const sz of [-0.2, 0.2]) pen.cyl("rubber", 0.05, 0.05, 0.04, sx, 0.05, sz, 8, 0, Math.PI / 2);
        pen.box("red", 1.0, 0.95, 0.5, 0, 0.58, 0);
        for (let d = 0; d < 6; d++) { pen.box("frame", 0.94, 0.012, 0.012, 0, 0.2 + d * 0.15, 0.252); pen.box("steel", 0.6, 0.02, 0.02, 0, 0.27 + d * 0.15, 0.262); }
        pen.box("red", 1.0, 0.3, 0.46, 0, 1.2, -0.02);
        pen.box("steel", 0.02, 0.25, 0.02, 0.53, 0.9, 0);
        pen.pop();
        cols.push([rx0 - 5.2 - k * 1.3, zB + 0.75, 1.0, 0.5, 0, 0, 1.35]);
      }
      // --- tripod jacks, oil drums on a bund, extinguisher points
      for (const jp of AC ? AC.jacks.map(function (j) { return [j[0], acZ + j[1]]; }) : [[-W * 0.12, -D * 0.22], [W * 0.02, -D * 0.22]]) { yield* rest();
        pen.push(jp[0], 0, jp[1]);
        for (let a = 0; a < 3; a++) { const an = a * Math.PI * 2 / 3; pen.add("yellow", P.member(Math.sin(an) * 0.8, 0.05, Math.cos(an) * 0.8, 0, 1.1, 0, 0.07)); pen.cyl("frame", 0.1, 0.1, 0.04, Math.sin(an) * 0.8, 0.02, Math.cos(an) * 0.8, 8); }
        pen.cyl("steel", 0.06, 0.06, 0.9, 0, 1.2, 0, 8); pen.cyl("frame", 0.1, 0.07, 0.08, 0, 1.69, 0, 8);
        pen.pop();
      }
      pen.push(-W / 2 + 1.6, 0, zB + 6);
      pen.box("yellow", 1.5, 0.12, 2.6, 0, 0.06, 0);
      for (let k = 0; k < 3; k++) { pen.cyl("door", 0.29, 0.29, 0.88, 0, 0.56, -0.85 + k * 0.85, 12); pen.cyl("frame", 0.3, 0.3, 0.03, 0, 0.42, -0.85 + k * 0.85, 12); pen.cyl("frame", 0.3, 0.3, 0.03, 0, 0.72, -0.85 + k * 0.85, 12); }
      pen.pop();
      cols.push([-W / 2 + 1.6, zB + 6, 1.5, 2.6, 0, 0, 1.0]);
      for (const sg of [-1, 1]) { yield* rest();
        pen.push(sg * (W / 2 - 0.5), 0, D * 0.1);
        pen.box("red", 0.5, 0.7, 0.03, 0, 1.3, 0, Math.PI / 2);
        pen.cyl("red", 0.09, 0.09, 0.5, -sg * 0.12, 0.95, 0, 10); pen.cyl("frame", 0.03, 0.03, 0.1, -sg * 0.12, 1.25, 0, 6);
        pen.pop();
      }
      // --- the walkway round the floor, and the keep-clear at the doors
      for (const sg of [-1, 1]) pen.box("yellow", 0.12, 0.01, D - 9, sg * (W / 2 - 2.4), 0.020, 1.5);
      pen.box("yellow", W - 4.92, 0.01, 0.12, 0, 0.020, zB + 6.2 + bd * 0);
      pen.pop();
      const HM = { wall: P.plasterMat(0x848078), steel: P.steelMat(0x8c9298), frame: cmat(0x2b3037), glass: P.glassMat(0.4), wood: P.woodMat(0xa68461),
        door: cmat(0x34506b), shell: cmat(0x4b535b), red: cmat(0x8f1f18), yellow: cmat(0xe0b020), rubber: cmat(0x17191c), screen: mat(0x8fc4e8, { emissive: 0x8fc4e8, ei: 0.5 }), lit: mat(0xfff4dc, { emissive: 0xfff4dc, ei: 0.6 }) };
      yield* apart(Object.values(B));
      for (const k of Object.keys(B)) yield* merged(g, B[k], HM[k] || cmat(0x808080), { cast: k !== "glass" });
    }
    // colliders: back wall, side walls, the door pockets
    cols.push([0, zB - 0.15, W, 0.4, 0, 0, Hh]);
    for (const sg of [-1, 1]) { yield* rest();
      if (type === "arch") cols.push([sg * (W / 2), 0, 0.5, D, 0, 0, doorH + 0.6]);
      cols.push([sg * (W / 2 + 0.2), zF + 0.5, 0.9, 2.0, 0, 0, doorH]);
    }
    // double-sided: the hangar is seen from inside through its open doors
    // Linear reflectance tints (0xc7ccd1 / 0xaab1b8 blew out bright white in daylight)
    yield* apart([clad, roof, dark, steel, glassG, floor, yellow]);
    yield* merged(g, clad, P.cladMat2(o.tint || 0x585e64), { cast: true });
    yield* merged(g, roof, P.cladMat2(o.roofTint || 0x464c52), { cast: true });
    yield* merged(g, dark, cmat(0x3b4148), { cast: true });
    yield* merged(g, steel, P.steelMat(0x52585e), { cast: false });
    yield* merged(g, glassG, P.glassMat(0.5), { cast: false, receive: false });
    yield* merged(g, floor, P.concreteMat(0x5a5c5d), {});
    yield* merged(g, yellow, cmat(0xe0b020), { cast: true });
    return { group: g, cols: cols, plats: hplats, lamps: lampsG, doorGap: doors.gap, doorH: doorH, aircraft: AC ? { type: o.aircraft, z: acZ } : null };
  });

  /* SHED: a portal-frame warehouse (cargo, ground-support workshop).
     Profiled walls over a concrete dado, a 6 degree roof, roller shutters
     on the airside (+z) face, truck dock doors with shelters and levellers
     on the landside (-z) face, a canopy over the docks. o: { w, d, h,
     airside: n doors, docks: n, tint } */
  P.shed = parts(function* (o) {
    const W = o.w || 60, D = o.d || 30, Hh = o.h || 9;
    const g = new THREE.Group();
    g.name = "shed";
    const clad = [], dado = [], dark = [], shutter = [], roof = [], yellow = [], glassG = [];
    const cols = [];
    const ridge = Hh + Math.tan(6 * Math.PI / 180) * D / 2;
    // walls: dado + profiled cladding, openings left where the doors are
    const nAir = o.airside == null ? 3 : o.airside, nDock = o.docks == null ? 4 : o.docks;
    const airDoors = [], dockDoors = [];
    for (let i = 0; i < nAir; i++) airDoors.push(-W / 2 + W * (i + 0.5) / nAir);
    for (let i = 0; i < nDock; i++) dockDoors.push(-W / 2 + 6 + i * 4.2);
    const adW = 8, adH = 6.5, ddW = 3.0, ddH = 3.2;
    function wallRun(z, doorsX, dw, dh, face) {
      // segments between openings
      const xs = [-W / 2].concat([].concat.apply([], doorsX.map(function (x) { return [x - dw / 2, x + dw / 2]; }))).concat([W / 2]);
      for (let i = 0; i < xs.length; i += 2) {
        const a = xs[i], b = xs[i + 1];
        if (b - a < 0.05) continue;
        clad.push(put(boxM(b - a, Hh - 1.2, 0.2, 1, true), (a + b) / 2, 1.2 + (Hh - 1.2) / 2, z));
        dado.push(put(boxM(b - a, 1.2, 0.25, 1), (a + b) / 2, 0.6, z));
        cols.push([(a + b) / 2, z, b - a, 0.4, 0, 0, Hh]);
      }
      for (const x of doorsX) {
        clad.push(put(boxM(dw, Hh - dh, 0.2, 1, true), x, dh + (Hh - dh) / 2, z));
        // door frame
        for (const sg of [-1, 1]) dark.push(put(new THREE.BoxGeometry(0.25, dh, 0.35), x + sg * (dw / 2 + 0.12), dh / 2, z));
        dark.push(put(new THREE.BoxGeometry(dw + 0.5, 0.5, 0.45), x, dh + 0.25, z));
      }
    }
    wallRun(D / 2, airDoors, adW, adH, 1);
    wallRun(-D / 2, dockDoors, ddW, ddH, -1);
    for (const sg of [-1, 1]) { yield* rest();
      punchedWall(D, Hh, [[-D * 0.4, D * 0.4, Hh - 1.85, Hh - 0.95]], (z, d, lo, hi) => {
        clad.push(put(boxM(0.2, hi - lo, d, 1, true), sg * W / 2, (hi + lo) / 2, z));
        cols.push([sg * W / 2, z, 0.2, d, 0, lo, hi]);
      });
      dado.push(put(boxM(0.25, 1.2, D, 1), sg * W / 2, 0.6, 0));
      // gable triangle
      const tri = prism([[-D / 2, Hh], [D / 2, Hh], [0, ridge]], 0.2);
      tri.rotateY(Math.PI / 2);
      tri.translate(sg * W / 2 - 0.1, 0, 0);
      clad.push(tri);
      if (!addKitGlass(g, o, sg * W / 2, Hh - 1.4, 0, D * 0.8, 0.9, 0.06, Math.PI / 2, true)) {
        glassG.push(put(new THREE.BoxGeometry(0.05, 0.9, D * 0.8), sg * (W / 2 + 0.12), Hh - 1.4, 0));
      }
    }
    // roof planes
    const slope = Math.hypot(D / 2, ridge - Hh);
    for (const sg of [-1, 1]) { yield* rest();
      const q = boxM(W + 0.8, 0.12, slope + 0.5, 1);
      q.rotateX(sg * Math.atan2(ridge - Hh, D / 2));
      q.translate(0, (Hh + ridge) / 2 + 0.06, sg * D / 4);
      roof.push(q);
    }
    // roller shutters: airside half open, dock doors shut
    for (let i = 0; i < airDoors.length; i++) { yield* rest();
      const up = (i % 2 === 0) ? 0.25 : 1.0;
      const hh = adH * up;
      shutter.push(put(boxM(adW, hh, 0.15, 1, true), airDoors[i], adH - hh / 2, D / 2 + 0.05));
      dark.push(put(new THREE.CylinderGeometry(0.45, 0.45, adW + 0.3, 12), airDoors[i], adH + 0.55, D / 2 + 0.35, 0, 0, Math.PI / 2));
      if (up >= 1) cols.push([airDoors[i], D / 2, adW, 0.4, 0, 0, adH]);
    }
    for (const x of dockDoors) { yield* rest();
      dado.push(put(boxM(ddW, 1.2, 0.25, 1), x, 0.6, -D / 2));                // (the dock's face under the door: it was a hole a man high, the bumpers hung in it)
      shutter.push(put(boxM(ddW, ddH, 0.12, 1, true), x, ddH / 2 + 1.2, -D / 2 - 0.05));
      cols.push([x, -D / 2 - 0.05, ddW, 0.3, 0, 0, 1.2 + ddH]);           // shut: you cannot walk off the dock through it
      // dock shelter (black foam pads) + leveller lip + bumpers
      for (const sg of [-1, 1]) dark.push(put(new THREE.BoxGeometry(0.5, ddH + 0.6, 0.9), x + sg * (ddW / 2 + 0.25), 1.2 + ddH / 2, -D / 2 - 0.5));
      dark.push(put(new THREE.BoxGeometry(ddW + 1, 0.6, 0.9), x, 1.2 + ddH + 0.3, -D / 2 - 0.5));
      yellow.push(put(new THREE.BoxGeometry(ddW, 0.1, 0.5), x, 1.25, -D / 2 - 0.3));
      for (const sg of [-1, 1]) dark.push(put(new THREE.BoxGeometry(0.3, 0.4, 0.25), x + sg * 1.2, 0.9, -D / 2 - 0.15));
    }
    // raised dock platform strip along the landside and the canopy over it
    if (nDock) {
      const x0 = dockDoors[0] - 3, x1 = dockDoors[dockDoors.length - 1] + 3;
      roof.push(put(boxM(x1 - x0 + 2, 0.25, 4.5, 1), (x0 + x1) / 2, ddH + 2.6, -D / 2 - 2.25));
      for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 3) dark.push(put(new THREE.BoxGeometry(0.2, 0.2, 4.6), x, ddH + 2.3, -D / 2 - 2.3));
    }
    const plats = P.shedInside ? (yield* P.shedInside.steps(g, o, { W: W, D: D, Hh: Hh, ridge: ridge, airDoors: airDoors, dockDoors: dockDoors, adW: adW, ddW: ddW, cols: cols })) : [];
    yield* apart([clad, dado, roof, dark, shutter, yellow, glassG]);
    yield* merged(g, clad, P.cladMat(o.tint || 0xd2d5d8), { cast: true });
    yield* merged(g, dado, P.concreteMat(0xb5b1a8), {});
    yield* merged(g, roof, P.cladMat(0x9aa3aa), { cast: true });
    yield* merged(g, dark, cmat(0x33383e), { cast: true });
    yield* merged(g, shutter, P.cladMat(o.shutterTint || 0x8d949b), { cast: true });
    yield* merged(g, yellow, cmat(0xe0b020), {});
    yield* merged(g, glassG, P.glassMat(0.5), { cast: false, receive: false });
    return { group: g, cols: cols, plats: plats, airDoors: airDoors, dockDoors: dockDoors };
  });

  /* INSIDE THE CARGO SHED. It was a shell standing on the field's grass with
     nothing in it. A cargo terminal is a slab floor worked in three strips:
       landside   the truck docks: a dock-height platform along the dock doors
                  with a leveller plate at each, a ramp down to the floor at
                  its end and a guard rail along its edge;
       middle     storage: double-sided pallet racking, three beam levels,
                  pallets of cartons and drums, a forklift in the aisle;
       airside    build-up and break-down: roller-deck stations at the airside
                  doors with ULDs and netted pallets on them, a weighing
                  platform with its display, a tug;
     the cargo office in the far landside corner (glazed over the floor, a
     counter hatch and a door), the portal frames that hold the roof, high-bay
     lamps and the painted lanes. Everything on the Pen, one merged mesh per
     material. Returns the platform tops (the dock and its ramp). */
  P.shedInside = parts(function* (g, o, S) {
    if (!P.fit || !P.fit.Pen) return [];
    const W = S.W, D = S.D, Hh = S.Hh, cols = S.cols, plats = [];
    const B = {}, pen = P.fit.Pen(B);
    const zL = -D / 2 + 0.25, zA = D / 2 - 0.25;                         // the landside and airside wall faces
    // the slab, and the lanes on it
    pen.tbox("slab", W - 0.5, 0.06, D - 0.5, 0, 0.03, 0);
    plats.push([0, 0, W - 0.5, D - 0.5, 0.06]);
    for (const z of [zL + 6.6, zA - 9.6]) pen.box("yellow", W - 1.2, 0.012, 0.12, 0, 0.081, z);
    // the portal frames: a column at each long wall and the rafters to the ridge, every ~7 m
    const nf = Math.max(3, Math.round(W / 7));
    for (let i = 1; i < nf; i++) { yield* rest();
      const x = -W / 2 + i * W / nf;
      for (const s of [-1, 1]) pen.box("frame", 0.3, Hh - 0.1, 0.4, x, (Hh - 0.1) / 2, s * (D / 2 - 0.45));
      for (const s of [-1, 1]) pen.add("frame", P.member(x, Hh - 0.35, s * (D / 2 - 0.45), x, S.ridge - 0.35, 0, 0.3, 0.5));
      for (const s of [-1, 1]) pen.add("frame", P.member(x, Hh - 1.6, s * (D / 2 - 0.5), x, Hh - 0.4, s * (D / 2 - 2.3), 0.16, 0.16));   // the haunch
      // high-bay lamps along each frame
      for (const lz of [-D / 4, D / 4]) { yield* rest();
        const ly = Hh - 0.3 - Math.abs(lz) * 0.1 - 1.6;
        pen.box("frame", 0.02, 1.6, 0.02, x, ly + 0.8, lz);
        pen.cyl("frame", 0.22, 0.38, 0.4, x, ly, lz, 10);
        pen.cyl("lit", 0.34, 0.34, 0.02, x, ly - 0.21, lz, 10);
      }
    }
    // ---- LANDSIDE: the dock platform behind the dock doors
    const dd = S.dockDoors;
    if (dd.length) {
      const DH = 1.2, DZ = 5.0, x0 = dd[0] - 2.4, x1 = dd[dd.length - 1] + 2.4, rampL = 9.6;
      pen.tbox("conc", x1 - x0, DH, DZ, (x0 + x1) / 2, DH / 2, zL + DZ / 2);
      pen.box("yellow", x1 - x0, 0.02, 0.15, (x0 + x1) / 2, DH + 0.025, zL + DZ - 0.1);
      for (const x of dd) { yield* rest();
        pen.box("steel", S.ddW - 0.1, 0.04, 2.2, x, DH + 0.02, zL + 1.1);           // the leveller plate
        pen.box("rubber", 0.25, 0.3, 0.12, x - S.ddW / 2 - 0.2, DH - 0.4, zL + DZ + 0.06);
        pen.box("rubber", 0.25, 0.3, 0.12, x + S.ddW / 2 + 0.2, DH - 0.4, zL + DZ + 0.06);
      }
      // the guard rail along its edge, open where the pallets come down at the ramp end
      for (let x = x0 + 0.1; x < x1 - 0.05; x += 2.0) pen.box("yellow", 0.06, 1.1, 0.06, x, DH + 0.55, zL + DZ - 0.05);
      for (const y of [0.5, 1.05]) pen.box("yellow", x1 - x0 - 0.2, 0.05, 0.05, (x0 + x1) / 2, DH + y, zL + DZ - 0.05);
      // the ramp down from its east end (1 in 8)
      {
        const g2 = new THREE.BufferGeometry();
        const xa = x1, xb = x1 + rampL, z0 = zL + 0.4, z1 = zL + DZ - 0.4;
        const pos = [xa, DH, z0, xb, 0.06, z0, xb, 0.06, z1, xa, DH, z1];
        g2.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g2.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        g2.setIndex([0, 2, 1, 0, 3, 2]); g2.computeVertexNormals();
        pen.add("conc", g2);
        // its side kerbs: wedges that close the slope down to the floor
        for (const zz of [z0 - 0.3, z1]) pen.add("conc", prism([[xa, 0], [xb, 0], [xa, DH + 0.1]], 0.3).translate(0, 0, zz));
        for (const zz of [z0 - 0.15, z1 + 0.15]) pen.add("yellow", P.member(xa, DH + 1.0, zz, xb - 1.2, 1.15, zz, 0.05));
        // walked where drawn: the slope, the kerb wedges, and the rails over
        // the kerbs (a banded box a third of the rail at a time)
        plats.push([(xa + xb) / 2, (z0 + z1) / 2, rampL, z1 - z0, DH, 0, { y0: DH, y1: 0.06 }]);
        const xr = xb - 1.2;
        for (const zz of [z0 - 0.15, z1 + 0.15]) { yield* rest();
          plats.push([(xa + xb) / 2, zz, rampL, 0.3, DH + 0.1, 0, { y0: DH + 0.1, y1: 0 }]);
          for (let k = 0; k < 3; k++) { yield* rest();
            const a = xa + (xr - xa) * k / 3, b = xa + (xr - xa) * (k + 1) / 3;
            cols.push([(a + b) / 2, zz, b - a, 0.1, 0, 0, DH + 1.0 + (0.15 - DH) * k / 3]);
          }
        }
      }
      cols.push([(x0 + x1) / 2, zL + DZ - 0.05, x1 - x0, 0.15, 0, DH, DH + 1.1]);
      plats.push([(x0 + x1) / 2, zL + DZ / 2, x1 - x0, DZ, DH]);
      for (const x of dd) plats.push([x, zL + 1.1, S.ddW - 0.1, 2.2, DH + 0.04]);   // the leveller plates
      cols.push([(x0 + x1) / 2, zL + DZ / 2, x1 - x0, DZ - 0.2, 0, 0, DH - 0.25]);
    }
    // ---- THE CARGO OFFICE in the landside corner past the docks
    { yield* rest();
      const ow = Math.min(12, W * 0.2), od = 5.2, oh = 3.0, ox = W / 2 - 0.3 - ow / 2, oz = zL + od / 2;
      pen.push(ox, 0, oz);
      pen.tbox("wall", ow, oh, 0.15, 0, oh / 2, -od / 2 + 0.075);
      pen.tbox("wall", 0.15, oh, od, -ow / 2 + 0.075, oh / 2, 0);
      pen.tbox("wall", ow, 0.18, od, 0, oh + 0.09, 0);
      // the front, over the floor: a pier, the door, then a dado and a band
      // of windows, and the counter hatch at the far end (open above the counter)
      const fz = od / 2 - 0.075, dA = -ow / 2 + 0.6, dB = dA + 1.02, hA = ow / 2 - 2.3, hB = ow / 2 - 0.6;
      pen.tbox("wall", dA + ow / 2, oh, 0.15, (-ow / 2 + dA) / 2, oh / 2, fz);
      pen.tbox("wall", dB - dA, oh - 2.16, 0.15, (dA + dB) / 2, (oh + 2.16) / 2, fz);
      pen.tbox("wall", hA - dB, 1.0, 0.15, (dB + hA) / 2, 0.5, fz);
      pen.tbox("wall", hB - hA, 1.0, 0.15, (hA + hB) / 2, 0.5, fz);
      pen.tbox("wall", ow / 2 - hB, oh, 0.15, (hB + ow / 2) / 2, oh / 2, fz);
      pen.tbox("wall", hB - dB, 0.6, 0.15, (dB + hB) / 2, oh - 0.3, fz);
      const nw = Math.max(2, Math.round((hA - dB) / 2.4));
      for (let i = 0; i <= nw; i++) pen.box("frame", 0.1, oh - 1.6, 0.17, dB + 0.05 + i * (hA - dB - 0.1) / nw, 1.0 + (oh - 1.6) / 2, fz);
      if (!addKitGlass(g, o, ox + (dB + hA) / 2, 1.0 + (oh - 1.6) / 2, oz + fz, hA - dB - 0.1, oh - 1.6, 0.04, 0, true)) pen.box("glass", hA - dB - 0.1, oh - 1.6, 0.04, (dB + hA) / 2, 1.0 + (oh - 1.6) / 2, fz);
      pen.push(0, 0, fz); P.fit.staffDoor(pen, null, (dA + dB) / 2, 0.96, null, true); pen.pop();
      for (const hx of [hA, hB]) pen.box("frame", 0.1, oh - 1.6, 0.17, hx, 1.0 + (oh - 1.6) / 2, fz);
      pen.box("steel", hB - hA, 0.05, 0.55, (hA + hB) / 2, 1.02, fz + 0.1);           // the counter at the hatch
      for (let i = 0; i < nw; i++) { yield* rest();
        const dx = -ow / 2 + (i + 0.5) * (ow / nw);
        pen.box("wood", 1.4, 0.04, 0.7, dx, 0.75, fz - 0.6);
        P.fit.monitor(pen, dx, 0.77, fz - 0.45, Math.PI, 0.5);
      }
      pen.box("lit", ow - 2, 0.03, 0.2, 0, oh - 0.05, 0);
      pen.pop();
      cols.push([ox, oz - od / 2 + 0.075, ow, 0.2, 0, 0, oh]);
      cols.push([ox - ow / 2 + 0.075, oz, 0.2, od, 0, 0, oh]);
      punchedWall(ow, oh, [[dA, dB, 0, 2.16], [dB, hB, 1, oh - 0.6]], (x, w, lo, hi) =>
        cols.push([ox + x, oz + fz, w, 0.15, 0, lo, hi]));
    }
    // ---- THE RACKING: double-sided runs down the middle of the floor
    { yield* rest();
      const bay = 2.7, lv = [0.15, 1.75, 3.35], top = 4.6, x0 = -W / 2 + 4, x1 = W / 2 - 16;
      const nb = Math.max(2, Math.floor((x1 - x0) / bay));
      for (const zc of [-D * 0.075, D * 0.1]) { yield* rest();
        for (let b = 0; b <= nb; b++) for (const dz of [-1.1, -0.1, 0.1, 1.1]) pen.box("rack", 0.08, top, 0.08, x0 + b * bay, top / 2, zc + dz);
        // the beams (one run a face a level: the bays' beams meet at the uprights)
        for (const y of lv) for (const dz of [-1.1, -0.1, 0.1, 1.1]) pen.box("orange", nb * bay, 0.1, 0.05, x0 + nb * bay / 2, y + 0.4, zc + dz);
        for (let b = 0; b < nb; b++) { yield* rest();
          const cx = x0 + (b + 0.5) * bay;
          for (const y of lv) { yield* rest();
            for (const side of [-0.6, 0.6]) {
              const h = (b * 5 + Math.round(y * 3) + (side > 0 ? 2 : 0)) % 4;
              if (h === 3) continue;                                              // an empty slot
              // two pallets side by side in the slot: cartons, a shrink-wrapped load, or drums
              pen.box("pallet", bay - 0.3, 0.14, 0.95, cx, y + 0.52, zc + side);
              if (h === 1) for (const ox of [-0.9, -0.3, 0.3, 0.9]) pen.cyl("drum", 0.28, 0.28, 0.88, cx + ox, y + 1.03, zc + side, 8);
              else pen.box(h === 2 ? "wrap" : "carton", bay - 0.4, 0.8 + (b % 2) * 0.25, 0.9, cx, y + 0.99 + (b % 2) * 0.125, zc + side);
            }
          }
        }
        cols.push([(x0 + x0 + nb * bay) / 2, zc, nb * bay + 0.2, 2.4, 0, 0, top]);
      }
    }
    // ---- AIRSIDE: roller-deck build-up stations at the doors, ULDs and pallets on them
    { yield* rest();
      const zs = zA - 4.6;
      for (let i = 0; i < S.airDoors.length; i++) { yield* rest();
        const x = S.airDoors[i];
        pen.push(x, 0, zs);
        pen.box("steel", 3.4, 0.5, 3.4, 0, 0.25, 0);
        for (let r = 0; r < 9; r++) pen.cyl("roller", 0.045, 0.045, 3.2, -1.5 + r * 0.375, 0.53, 0, 8, 0, Math.PI / 2);
        for (const s of [-1, 1]) pen.box("yellow", 3.4, 0.08, 0.08, 0, 0.6, s * 1.66);
        if (i % 2 === 0) {
          // a pallet built up and netted
          pen.box("steel", 3.1, 0.06, 2.2, 0, 0.6, 0);
          pen.box(i % 4 ? "wrap" : "carton", 2.9, 1.4, 2.0, 0, 1.33, 0);
          pen.box("net", 2.96, 0.03, 2.06, 0, 2.04, 0);
          for (const s of [-1, 1]) for (let k = 0; k < 4; k++) pen.box("net", 0.03, 1.45, 0.03, s * 1.48, 1.33, -0.9 + k * 0.6);
        } else {
          // an LD3 container (the contoured shoulder on one side)
          pen.add("uld", P.prism([[-0.78, 0], [0.78, 0], [0.78, 1.53], [-0.4, 1.53], [-1.23, 1.0], [-1.23, 0]], 1.53).translate(0, 0, -0.765), 0, 0.63, 0);
        }
        pen.pop();
        cols.push([x, zs, 3.4, 3.4, 0, 0, 0.6]);
      }
      // the weighing platform and its readout post, between the first two stations
      const wx = S.airDoors.length > 1 ? (S.airDoors[0] + S.airDoors[1]) / 2 : -W / 4, wz = zs;
      pen.box("steel", 3.6, 0.04, 3.6, wx, 0.08, wz);
      plats.push([wx, wz, 3.6, 3.6, 0.1]);
      pen.box("yellow", 3.7, 0.012, 0.1, wx, 0.1, wz - 1.85);
      pen.box("frame", 0.12, 1.6, 0.12, wx + 2.3, 0.8, wz - 1.6);
      pen.box("frame", 0.6, 0.4, 0.12, wx + 2.3, 1.75, wz - 1.6);
      pen.screen("sheet", 0.5, 0.28, 0.01, wx + 2.3, 1.75, wz - 1.53);
    }
    // ---- THE MACHINES (city/apronkit.js): two forklifts and a cargo tractor
    const stand = function (rig, x, z, yaw, w, d, y1) { rig.grp.position.set(x, 0.06, z); rig.grp.rotation.y = yaw; g.add(rig.grp); cols.push([x, z, w, d, yaw, 0, y1]); };
    const AB = CBZ.airsideBodies;
    if (AB) {
      stand(AB.forklift(0xd2661c), -W / 2 + 10, 1.0, Math.PI / 2, 1.3, 2.7, 2.4);
      stand(AB.forklift(0xd2661c), dd.length ? dd[dd.length - 1] + 12 : W / 4, zL + 8.5, Math.PI, 1.3, 2.7, 2.4);
      stand(AB.tractor(0xe0b020), S.airDoors.length > 2 ? (S.airDoors[1] + S.airDoors[2]) / 2 : W / 4, zA - 5.0, Math.PI / 2, 1.5, 2.7, 1.9);
    }
    const HM = { slab: P.concreteMat(0x6a6b6a), conc: P.concreteMat(0x8a8780), frame: P.steelMat(0x4c535a), steel: P.steelMat(0x8c9298),
      rack: P.steelMat(0x2d5b8c), orange: cmat(0xd2661c), pallet: P.woodMat(0x9a7a52), carton: cmat(0xa9865a), wrap: cmat(0xc9cfd3),
      drum: cmat(0x2c4f7a), yellow: cmat(0xe0b020), rubber: cmat(0x17191c), roller: P.steelMat(0xb8bec4), net: cmat(0x2a2d30),
      uld: P.cladMat(0xb9bfc5), wall: P.plasterMat(0x9c9a92), glass: P.glassMat(0.4), wood: P.woodMat(0xa68461), dark: cmat(0x2b3037),
      door: cmat(0x34506b), lit: mat(0xfff4dc, { emissive: 0xfff4dc, ei: 0.6 }), screen: mat(0x8fe0a0, { emissive: 0x8fe0a0, ei: 0.6 }), pic: CBZ.screens ? CBZ.screens.mat() : null };
    yield* apart(Object.values(B));
    for (const k of Object.keys(B)) yield* merged(g, B[k], HM[k] || cmat(0x808080), { cast: k !== "glass" && k !== "slab" && k !== "lit" });
    return plats;
  });

  /* ULD containers (LD3-class, 1.56 x 1.63 m base, 1.53 tall, with the
     contoured shoulder) on their dollies, instanced. pts: [x, z, yaw, stack] */
  P.ulds = parts(function* (parent, pts) {
    if (!pts.length) return null;
    const grp = new THREE.Group();
    grp.name = "ulds";
    const body = prism([[-0.78, 0], [0.78, 0], [0.78, 1.53], [-0.4, 1.53], [-1.23, 1.0], [-1.23, 0.0]], 1.53);
    body.translate(0, 0, -0.765);
    // the dolly: a ladder frame with rollers across it, four stops, a front axle that turns under its tow bar; the container's own frame and doors
    const MK = CBZ.machine, few = MK.few(), b = MK.bag({ lean: few }), GRY = [0x6c737a, "satin"], bar = function (w, h, d, x, y, z, F) { b.box(F || GRY, w, h, d, x, y, z, { r: 0 }); };
    for (const s of [-1, 1]) { bar(2.6, 0.13, 0.07, 0, 0.485, s * 0.915); bar(0.07, 0.13, 1.76, s * 1.265, 0.485, 0); bar(0.1, 0.14, 1.3, s * 0.95, 0.37, 0, "castDk"); for (const z of [-0.62, 0.62]) bar(0.035, 0.1, 0.24, s * 1.27, 0.6, z, "yellow"); }
    for (const z of [-0.3, 0.3]) bar(2.46, 0.09, 0.05, 0, 0.46, z); for (let i = 0, n = few ? 6 : 11; i < n; i++) b.cyl("alloy", 0.034, 1.72, -1.1 + 2.2 * i / (n - 1), 0.525, 0, "z", { seg: 6 });
    b.cyl("castDk", 0.3, 0.05, 0.95, 0.43, 0, "y", { seg: 12 });
    for (const x of [-0.95, 0.95]) for (const s of [-1, 1]) { b.push(x, 0.2, s * 0.8, s * Math.PI / 2); b.lathe("rubber", [[0, -0.07], [0.18, -0.07], [0.2, -0.05], [0.2, 0.05], [0.18, 0.07], [0.11, 0.07]], 0, 0, 0, "y", { seg: few ? 26 : 16 }); b.lathe("white", [[0.115, 0.068], [0.09, 0.035], [0, 0.05]], 0, 0, 0, "y", { seg: few ? 26 : 12 }); b.pop(); }
    for (const s of [-1, 1]) b.bar(GRY, [1.0, 0.36, s * 0.24], [2.1, 0.36, s * 0.03], 0.06, 0.05, 0); b.torus("steel", 0.06, 0.018, 2.18, 0.36, 0, "y", { seg: 10 });
    const dolly = b.geometry(""), t = MK.bag({ lean: few }), z = 0.775, post = function (x0, y0, x1, y1) { for (const s of [-1, 1]) t.bar("alloy", [x0, y0, s * z], [x1, y1, s * z], 0.05, 0.03, 0); };
    post(-1.23, 0.02, 0.78, 0.02); post(0.78, 0, 0.78, 1.53); post(0.78, 1.51, -0.4, 1.51); post(-0.4, 1.53, -1.23, 1.0); post(-1.23, 1.0, -1.23, 0);
    for (const q of [[0.79, 0.02], [0.79, 1.51], [-0.4, 1.54], [-1.24, 1.0], [-1.24, 0.02]]) t.box("alloy", 0.045, 0.05, 1.55, q[0], q[1], 0, { r: 0 });
    for (const y of [0.4, 0.78, 1.16]) t.box("steel", 0.02, 0.05, 1.5, 0.795, y, 0, { r: 0 }); for (const s of [-0.38, 0.38]) t.box("black", 0.012, 1.44, 0.05, 0.795, 0.76, s, { r: 0 }); t.box("white", 0.012, 0.3, 0.42, 0.797, 0.97, 0, { r: 0 });
    for (const s of [-1, 1]) t.box("white", 0.5, 0.2, 0.012, 0.36, 1.3, s * 0.772, { r: 0 });
    const list = pts.map(function (p) { return [p[0], p[1], "w", 0, p[2] || 0]; });
    grp.add(instanceAt(dolly, MK.hardMat(), list, 0));
    const withBox = [];
    for (const p of pts) if (p[3] !== 0) withBox.push([p[0], p[1], "w", 0.62, p[2] || 0]);
    const tones = [0xb9bfc5, 0xc9ccce, 0xa8aeb4];
    for (let k = 0; k < tones.length; k++) { yield* rest();
      const part = withBox.filter(function (_, i) { return i % tones.length === k; });
      if (part.length) grp.add(instanceAt(body, P.cladMat(tones[k]), part, null));
    }
    if (withBox.length) grp.add(instanceAt(t.geometry(""), MK.hardMat(), withBox, null));
    parent.add(grp);
    // solid, and stood on where drawn: the dolly deck (top 0.56) and the
    // container's flat top (2.15; local x -0.4..0.78 of its -1.23..0.78)
    const cols = [], plats = [];
    for (const p of pts) { yield* rest();
      const yw = p[2] || 0, c = Math.cos(yw), s = Math.sin(yw);
      const at = function (ox) { return [p[0] + ox * c, p[1] - ox * s]; };
      cols.push([p[0], p[1], 2.6, 1.9, yw, 0, 0.56]);
      plats.push([p[0], p[1], 2.6, 1.9, 0.56, yw]);
      if (p[3] === 0) continue;
      const k = at(-0.225), q = at(0.19);
      cols.push([k[0], k[1], 2.01, 1.53, yw, 0.56, 2.15]);
      plats.push([q[0], q[1], 1.18, 1.53, 2.15, yw]);
    }
    return { group: grp, cols: cols, plats: plats };
  });

  /* FUEL FARM: vertical cone-roof tanks (white, a spiral stair round each,
     a handrail round the roof), a concrete bund wall holding 110 % of the
     largest tank, a pipe rack to a truck fill stand under a canopy, a pump
     house. o: { tanks: [[x, z, r, h]], bund: {x0, z0, x1, z1} } in its frame */
  P.fuelFarm = parts(function* (o) {
    const g = new THREE.Group();
    g.name = "fuel-farm";
    const white = [], steel = [], conc = [], dark = [], pipe = [], red = [];
    const cols = [], plats = [];       // [x, z, w, d, yaw, y0, y1] / [x, z, w, d, top, yaw, ramp]
    let res_stands = [];
    // a round thing as a regular 16-gon of apothem ap about (x, z): 8
    // rectangles through its centre, whose union is exactly that polygon
    const disc = function (x, z, ap, fn) {
      const w = 2 * ap * Math.tan(Math.PI / 16);
      for (let j = 0; j < 8; j++) fn(x, z, 2 * ap, w, -j * Math.PI / 8);
    };
    // a straight piece of rail or pipe from (ax, az) to (bx, bz), d thick
    const run = function (ax, az, bx, bz, d, y0, y1) {
      const dx = bx - ax, dz = bz - az;
      cols.push([(ax + bx) / 2, (az + bz) / 2, Math.hypot(dx, dz), d, Math.atan2(-dz, dx), y0, y1]);
    };
    for (const t of o.tanks) { yield* rest();
      const x = t[0], z = t[1], r = t[2], h = t[3];
      white.push(put(new THREE.CylinderGeometry(r, r, h, 36, 1, true), x, h / 2, z));
      white.push(put(new THREE.ConeGeometry(r + 0.15, r * 0.2, 36, 1), x, h + r * 0.1, z));
      conc.push(put(new THREE.CylinderGeometry(r + 0.5, r + 0.6, 0.4, 36), x, 0.2, z));
      // stiffener rings
      for (let y = 2.4; y < h; y += 2.4) steel.push(put(new THREE.TorusGeometry(r + 0.02, 0.05, 3, 28), x, y, z, 0, Math.PI / 2));
      // the shell is solid to its eaves (corners on the drawn shell, so the
      // stair round it keeps its width); the plinth ring round it is stood on
      disc(x, z, r * Math.cos(Math.PI / 16), function (cx, cz, w, d, yl) { cols.push([cx, cz, w, d, yl, 0, h]); });
      disc(x, z, r + 0.5, function (cx, cz, w, d, yl) { plats.push([cx, cz, w, d, 0.4, yl]); });
      // the cone roof, walked on: rings 1/8 of its radius wide, each at the
      // cone's height half way across it (within 0.1 m of the drawn roof)
      const R0 = r + 0.15, HC = r * 0.2, NT = 8;
      for (let k = 0; k < NT; k++) { yield* rest();
        const rho = R0 * (NT - k) / NT, top = h + HC * (1 - (rho - R0 / NT / 2) / R0);
        disc(x, z, rho, function (cx, cz, w, d, yl) { plats.push([cx, cz, w, d, top, yl]); });
      }
      // spiral stair: stringer + treads up one quarter of the shell
      const turns = 0.32, steps = Math.ceil(h / 0.22);
      let prev = null;
      for (let i = 0; i <= steps; i++) { yield* rest();
        const a = Math.PI * 0.25 + (i / steps) * turns * Math.PI * 2;
        const y = (i / steps) * h;
        const px = x + Math.cos(a) * (r + 0.55), pz = z + Math.sin(a) * (r + 0.55);
        const tr = new THREE.BoxGeometry(0.9, 0.04, 0.28);
        tr.rotateY(-a);
        tr.translate(px, y, pz);
        steel.push(tr);
        // the tread, stood on (0.36 along the turn closes the gaps between treads)
        plats.push([px, pz, 0.9, 0.36, y + 0.02, -a]);
        const ox = x + Math.cos(a) * (r + 1.0), oz = z + Math.sin(a) * (r + 1.0);
        // handrail + stringer as chords every third step (a helix in segments)
        if (i % 3 === 0 || i === steps) {
          if (prev) {
            steel.push(member(prev[0], prev[1] + 1.0, prev[2], ox, y + 1.0, oz, 0.04));
            steel.push(member(prev[0], prev[1] - 0.1, prev[2], ox, y - 0.1, oz, 0.05, 0.2));
            run(prev[0], prev[2], ox, oz, 0.08, prev[1] - 0.1, y + 1.0);
          }
          steel.push(put(new THREE.BoxGeometry(0.04, 1.0, 0.04), ox, y + 0.5, oz));
          prev = [ox, y, oz];
        }
      }
      // roof handrail, open where the stair arrives
      const aTop = Math.PI * 0.25 + turns * Math.PI * 2, GAP = 0.085, rr = r - 0.2, arc = Math.PI * 2 - 2 * GAP, NR = 18;
      steel.push(put(new THREE.TorusGeometry(rr, 0.03, 3, 28, arc), x, h + 1.0, z, -(aTop + GAP), Math.PI / 2));
      for (let k = 0; k <= NR; k++) { yield* rest();
        const a = aTop + GAP + arc * k / NR;
        steel.push(put(new THREE.BoxGeometry(0.04, 1.0, 0.04), x + Math.cos(a) * rr, h + 0.5, z + Math.sin(a) * rr));
        if (k) {
          const a0 = aTop + GAP + arc * (k - 1) / NR;
          run(x + Math.cos(a0) * rr, z + Math.sin(a0) * rr, x + Math.cos(a) * rr, z + Math.sin(a) * rr, 0.3, h, h + 1.05);
        }
      }
      // a red hazard band and the foam pourer boxes
      red.push(put(new THREE.CylinderGeometry(r + 0.01, r + 0.01, 0.5, 36, 1, true), x, h - 0.6, z));
    }
    // bund wall
    if (o.bund) {
      const b = o.bund, bh = 1.3;
      const runs = [[b.x0, b.z0, b.x1, b.z0], [b.x1, b.z0, b.x1, b.z1], [b.x1, b.z1, b.x0, b.z1], [b.x0, b.z1, b.x0, b.z0]];
      for (const r of runs) { yield* rest();
        const L = Math.hypot(r[2] - r[0], r[3] - r[1]);
        const yaw = Math.atan2(r[2] - r[0], r[3] - r[1]);
        conc.push(put(boxM(0.3, bh, L, 1), (r[0] + r[2]) / 2, bh / 2, (r[1] + r[3]) / 2, yaw));
        cols.push([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2, Math.abs(r[2] - r[0]) + 0.3, Math.abs(r[3] - r[1]) + 0.3, 0, 0, bh]);
        plats.push([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2, Math.abs(r[2] - r[0]) + 0.3, Math.abs(r[3] - r[1]) + 0.3, bh]);
      }
      // stile over the bund wall (a stair up and down); the top treads'
      // walk surfaces reach the wall top. It stands west of the first tank's
      // outlet: in the middle it came down onto the manifold, a 0.73 m pipe
      const tx0 = Math.min.apply(null, o.tanks.map(function (t) { return t[0]; }));
      const sx = (b.x0 + tx0) / 2;
      // (its treads lie on two strings a side: they hung in the air)
      for (const sg of [-1, 1]) for (const e of [-1, 1]) steel.push(put(new THREE.BoxGeometry(0.05, 0.2, 2.05), sx + e * 0.51, 0.72, b.z1 + sg * 1.05, 0, sg * 0.751));
      for (const sg of [-1, 1]) for (let k = 0; k < 5; k++) { yield* rest();
        steel.push(put(new THREE.BoxGeometry(1.0, 0.05, 0.28), sx, 0.3 + k * 0.28, b.z1 + sg * (1.6 - k * 0.3)));
        plats.push(k < 4 ? [sx, b.z1 + sg * (1.6 - k * 0.3), 1.0, 0.3, 0.325 + k * 0.28] : [sx, b.z1 + sg * 0.35, 1.0, 0.4, 0.325 + k * 0.28]);
      }
      /* WHAT A FUEL FARM HAS BESIDES ITS TANKS. The tanks stood on the grass
         in their bund, three pipes ran out of the first tank's middle across
         the bund and the grass to the stand, the pump house was a dark box
         and the stand was a lid on four posts. Now: the bund has a sealed
         floor (a spill must stay in it); each tank's outlet comes off its
         shell through a valve to a manifold along the bund's front wall, on
         pipe sleepers; the manifold crosses the wall to the pump house (block
         walls, a steel door, louvres, the pumps inside), and the line runs on
         a low rack to the loading island under the canopy, where each bay
         has its bottom-loading arm, a meter cabinet and an emergency stop;
         the stand stands on a concrete apron the tankers drive onto. */
      conc.push(put(boxM(b.x1 - b.x0 - 0.3, 0.1, b.z1 - b.z0 - 0.3, 1), (b.x0 + b.x1) / 2, 0.05, (b.z0 + b.z1) / 2));
      plats.push([(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.x1 - b.x0 - 0.3, b.z1 - b.z0 - 0.3, 0.1]);
      const px = b.x1, pz0 = (b.z0 + b.z1) / 2;
      const fx = px + 14, mz = b.z1 - 2.2, pyM = 0.55;              // the stand's west edge; the manifold's line and height
      for (const t of o.tanks) { yield* rest();
        const x = t[0], z = t[1], r = t[2];
        pipe.push(tube(x, pyM, z + r * 0.97, x, pyM, mz, 0.16, 8));
        steel.push(put(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 10), x, pyM, (z + r + mz) / 2, 0, Math.PI / 2));     // the valve body (in line)
        steel.push(put(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), x, pyM + 0.4, (z + r + mz) / 2));
        red.push(put(new THREE.TorusGeometry(0.22, 0.025, 4, 14), x, pyM + 0.66, (z + r + mz) / 2, 0, Math.PI / 2));    // its handwheel
        // pipework is solid: the outlet with its valve body, and the stem and wheel over it
        cols.push([x, (z + r * 0.97 + mz) / 2, 0.56, Math.abs(mz - z - r * 0.97), 0, 0, pyM + 0.28]);
        cols.push([x, (z + r + mz) / 2, 0.48, 0.48, 0, 0, pyM + 0.7]);
      }
      pipe.push(tube(tx0, pyM, mz, px + 3.5, pyM, mz, 0.18, 8));
      for (let x = tx0; x < px; x += 4) conc.push(put(boxM(0.5, pyM - 0.15, 0.9, 1), x, (pyM - 0.15) / 2, mz));     // pipe sleepers
      cols.push([(tx0 + px + 3.5) / 2, mz, px + 3.5 - tx0, 0.9, 0, 0, pyM + 0.18]);                   // the manifold on its sleepers
      // the pump house beside the bund
      const phx = px + 3.5, phz = mz + 4.2, PW = 5.2, PD = 4.0, PH = 3.1;
      conc.push(put(boxM(PW + 0.6, 0.15, PD + 0.6, 1), phx, 0.075, phz));
      plats.push([phx, phz, PW + 0.6, PD + 0.6, 0.15]);
      conc.push(put(boxM(PW, PH, 0.25, 1), phx, PH / 2, phz + PD / 2 - 0.125));                 // back wall
      for (const s of [-1, 1]) conc.push(put(boxM(0.25, PH, PD, 1), phx + s * (PW / 2 - 0.125), PH / 2, phz));
      conc.push(put(boxM(PW / 2 - 0.75, PH, 0.25, 1), phx - PW / 4 - 0.375, PH / 2, phz - PD / 2 + 0.125));   // the front, either side of the door
      conc.push(put(boxM(PW / 2 - 0.75, PH, 0.25, 1), phx + PW / 4 + 0.375, PH / 2, phz - PD / 2 + 0.125));
      conc.push(put(boxM(1.5, PH - 2.2, 0.25, 1), phx, 2.2 + (PH - 2.2) / 2, phz - PD / 2 + 0.125));
      dark.push(put(new THREE.BoxGeometry(1.4, 2.15, 0.05), phx, 1.075, phz - PD / 2 + 0.03));                  // the steel door
      steel.push(put(new THREE.BoxGeometry(0.04, 0.16, 0.06), phx + 0.55, 1.05, phz - PD / 2 - 0.02));
      for (const s of [-1, 1]) for (let k = 0; k < 6; k++) steel.push(put(new THREE.BoxGeometry(0.9, 0.04, 0.12), phx + s * 1.75, 1.5 + k * 0.14, phz - PD / 2 - 0.02, 0, -0.5));   // louvres
      dark.push(put(boxM(PW + 0.7, 0.22, PD + 0.7, 1), phx, PH + 0.11, phz));                    // the roof slab
      for (let k = 0; k < 2; k++) { yield* rest();                                                              // the pumps, seen through the louvres
        steel.push(put(new THREE.CylinderGeometry(0.32, 0.32, 1.0, 12), phx - 0.9 + k * 1.8, 0.65, phz + 0.6, 0, 0, Math.PI / 2));
        dark.push(put(new THREE.BoxGeometry(0.6, 0.5, 0.5), phx - 0.9 + k * 1.8, 0.4, phz + 0.6));
      }
      cols.push([phx, phz, PW, PD, 0, 0, PH]);
      // the line to the stand on a low rack
      const lz = phz - PD / 2 - 1.2;
      pipe.push(tube(px + 3.5, pyM, mz, px + 3.5, pyM, lz, 0.16, 8));
      pipe.push(tube(px + 3.5, pyM, lz, fx + 5, pyM, lz, 0.16, 8));
      pipe.push(tube(fx + 5, pyM, lz, fx + 5, pyM, pz0 + 7, 0.16, 8));
      for (let x = px + 5; x < fx + 5; x += 4) steel.push(put(new THREE.BoxGeometry(0.15, pyM - 0.1, 0.8), x, (pyM - 0.1) / 2, lz));
      cols.push([px + 3.5, (mz + lz) / 2, 0.36, lz - mz, 0, 0, pyM + 0.16]);
      cols.push([(px + 3.5 + fx + 5) / 2, lz, fx + 1.5 - px, 0.8, 0, 0, pyM + 0.16]);
      cols.push([fx + 5, (lz + pz0 - 6) / 2, 0.36, Math.abs(lz - pz0 + 6), 0, 0, pyM + 0.16]);   // and on down the island
      // the apron the tankers stand on, and the stand: a canopy on four columns over two bays
      conc.push(put(boxM(18, 0.1, 34, 1), fx + 5, 0.05, pz0 - 4));
      plats.push([fx + 5, pz0 - 4, 18, 34, 0.1]);
      conc.push(put(boxM(1.2, 0.25, 14, 1), fx + 5, 0.175, pz0));                                // the loading island's kerb
      plats.push([fx + 5, pz0, 1.2, 14, 0.3]);
      for (const cx of [fx + 0.5, fx + 9.5]) for (const cz of [pz0 - 7, pz0 + 7]) { yield* rest();
        steel.push(put(new THREE.BoxGeometry(0.35, 6, 0.35), cx, 3, cz));
        cols.push([cx, cz, 0.35, 0.35, 0, 0, 6]);
      }
      dark.push(put(boxM(11, 0.5, 17, 1), fx + 5, 6.2, pz0));
      pipe.push(tube(fx + 5, pyM, pz0 + 7, fx + 5, pyM, pz0 - 6, 0.14, 8));                       // the header down the island
      for (const s of [-1, 1]) { yield* rest();
        // a bottom-loading arm each side: riser, swivel, the inner and outer arm, the coupler hanging at the tanker's side
        const zz = pz0 - 1.5 + s * 0.0, xr = fx + 5 + s * 0.45;
        pipe.push(tube(fx + 5, pyM, zz, xr, 1.45, zz, 0.11, 8));
        steel.push(put(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 10), xr, 1.45, zz));
        pipe.push(tube(xr, 1.5, zz, xr + s * 1.6, 1.5, zz - 1.1, 0.1, 8));
        steel.push(put(new THREE.CylinderGeometry(0.14, 0.14, 0.26, 10), xr + s * 1.6, 1.5, zz - 1.1));
        pipe.push(tube(xr + s * 1.6, 1.5, zz - 1.1, xr + s * 2.2, 1.05, zz - 2.2, 0.09, 8));
        dark.push(put(new THREE.BoxGeometry(0.3, 0.3, 0.3), xr + s * 2.2, 0.95, zz - 2.2));
        steel.push(put(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 8), xr + s * 0.3, 1.9, zz, 0, 0, s * 0.9));    // the balance spring
        // the meter cabinet and the emergency stop
        steel.push(put(new THREE.BoxGeometry(0.5, 1.4, 0.45), fx + 5 + s * 0.3, 0.95, pz0 + 3.5));
        dark.push(put(new THREE.BoxGeometry(0.4, 0.3, 0.02), fx + 5 + s * 0.3, 1.35, pz0 + 3.26));
        red.push(put(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10), fx + 5 + s * 0.45, 1.3, pz0 - 5.5, 0, Math.PI / 2));
        steel.push(put(new THREE.BoxGeometry(0.12, 1.25, 0.12), fx + 5 + s * 0.45, 0.62, pz0 - 5.6));
      }
      // the island is a kerb stood on (0.3); what stands on it is solid: the
      // header (above), the risers and swivels, the meter cabinets, the stops
      for (const s of [-1, 1]) { yield* rest();
        cols.push([fx + 5 + s * 0.3, pz0 - 1.5, 0.62, 0.36, 0, 0, 1.6]);
        cols.push([fx + 5 + s * 0.45, pz0 - 5.6, 0.14, 0.14, 0, 0, 1.34]);
      }
      cols.push([fx + 5, pz0 + 3.5, 1.1, 0.45, 0, 0, 1.65]);
      res_stands = [{ x: fx + 2.4, z: pz0 - 1.0, yaw: 0 }, { x: fx + 7.6, z: pz0 - 1.0, yaw: 0 }];
    }
    yield* apart([white, steel, conc, dark, pipe, red]);
    yield* merged(g, white, P.steelMat(0xeef0f1), { cast: true });
    yield* merged(g, steel, P.steelMat(0xa9b0b6), { cast: true });
    yield* merged(g, conc, P.concreteMat(0xbdb9b0), { cast: true });
    yield* merged(g, dark, cmat(0x5b636b), { cast: true });
    yield* merged(g, pipe, P.steelMat(0xc8b04a), { cast: true });
    yield* merged(g, red, cmat(0xb8322a), {});
    return { group: g, cols: cols, plats: plats, stands: res_stands };
  });

  /* ARFF FIRE STATION: apparatus bays (roller shutters, some up, the
     crash tenders' bays), a watch room on top with raked glass toward the
     runway, a hose-drying tower, the crew block with punched windows.
     Front = local +z (toward the runway). Returns the bay positions so a
     tender can be parked in each. o: { bays, bayW, bayH } */
  P.fireStation = parts(function* (o, root) {
    const nb = o.bays || 4, bw = o.bayW || 6.0, bh = o.bayH || 5.5, D = o.d || 24;
    const W = nb * (bw + 1.2) + 14;
    const g = new THREE.Group();
    g.name = "fire-station";
    const brick = [], conc = [], dark = [], shutterUp = [], shutter = [], glassG = [], red = [], lit = [];
    const cols = [];
    const bays = [];
    const H1 = bh + 2.0;
    // apparatus hall
    const hallW = nb * (bw + 1.2) + 1.2, hx0 = -W / 2;
    const zF = D / 2;
    for (let i = 0; i < nb; i++) { yield* rest();
      const x = hx0 + 1.2 + bw / 2 + i * (bw + 1.2);
      bays.push({ x: x, z: zF - D * 0.28, open: i % 2 === 0 });
      // architectural pier with base plinth and dark steel corner guards
      conc.push(put(boxM(1.2, bh, 0.72, 1), x - bw / 2 - 0.6, bh / 2, zF));
      dark.push(put(boxM(1.32, 0.65, 0.84, 1), x - bw / 2 - 0.6, 0.325, zF));
      // recessed steel door jambs + header lintel
      dark.push(put(boxM(0.14, bh, 0.36, 1), x - bw / 2 + 0.07, bh / 2, zF - 0.08));
      dark.push(put(boxM(0.14, bh, 0.36, 1), x + bw / 2 - 0.07, bh / 2, zF - 0.08));
      dark.push(put(boxM(bw + 0.16, 0.24, 0.42, 1), x, bh + 0.10, zF - 0.05));      // (2 cm under the spandrel)
      if (i % 2 === 0) {
        // coiled overhead door drum tucked behind header + warm interior bay strip light
        shutterUp.push(put(new THREE.CylinderGeometry(0.38, 0.38, bw - 0.1, 14), x, bh - 0.28, zF - 0.55, 0, 0, Math.PI / 2));
        lit.push(put(new THREE.BoxGeometry(0.32, 0.08, D * 0.62), x, H1 - 0.22, 0));
        for (const f of [-0.25, 0, 0.25]) dark.push(put(new THREE.BoxGeometry(0.04, 0.24, 0.04), x, H1 - 0.08, f * D));      // (it hangs by three rods)
      } else {
        // sectional bay door with horizontal vision-lite transom
        const cutY = bh * 0.66, half = (bw - 1.1) / 2;
        punchedWall(bw - 0.16, bh, [[-half, half, cutY - 0.26, cutY + 0.26]], (dx, w, lo, hi) => {
          shutter.push(put(boxM(w, hi - lo, 0.14, 1, true), x + dx, (lo + hi) / 2, zF - 0.16));
          cols.push([x + dx, zF - 0.16, w, 0.14, 0, lo, hi]);
        });
        if (!addKitGlass(g, o, x, cutY, zF - 0.16, bw - 1.1, 0.52, 0.06, 0, true))
          glassG.push(put(new THREE.BoxGeometry(bw - 1.1, 0.52, 0.06), x, cutY, zF - 0.16));
        dark.push(put(boxM(bw - 0.96, 0.07, 0.12, 1), x, bh * 0.66 + 0.29, zF - 0.06));
        dark.push(put(boxM(bw - 0.96, 0.07, 0.12, 1), x, bh * 0.66 - 0.29, zF - 0.06));
      }
      // interior ceiling steel roof beam
      dark.push(put(boxM(0.24, 0.36, D - 0.8, 1), x - bw / 2 - 0.6, H1 - 0.18, 0));
    }
    // right-hand end pier + plinth
    conc.push(put(boxM(1.2, bh, 0.72, 1), hx0 + hallW - 0.6, bh / 2, zF));
    dark.push(put(boxM(1.32, 0.65, 0.84, 1), hx0 + hallW - 0.6, 0.325, zF));
    // spandrel header, deep red enameled architectural fascia + dark steel parapet coping
    conc.push(put(boxM(hallW, H1 - bh, 0.72, 1), hx0 + hallW / 2, bh + (H1 - bh) / 2, zF));
    red.push(put(boxM(hallW + 0.2, 0.72, 0.22, 1, true), hx0 + hallW / 2, bh + 0.96, zF + 0.38));
    dark.push(put(boxM(hallW + 0.36, 0.12, 0.32, 1), hx0 + hallW / 2, bh + 1.38, zF + 0.38));
    dark.push(put(boxM(hallW + 0.36, 0.10, 0.32, 1), hx0 + hallW / 2, bh + 0.56, zF + 0.38));
    dark.push(put(boxM(hallW + 0.4, 0.28, D + 0.4, 1), hx0 + hallW / 2, H1 + 0.54, 0));
    // hall side/back walls
    brick.push(put(boxM(hallW, H1, 0.4, 1), hx0 + hallW / 2, H1 / 2, -D / 2));
    cols.push([hx0 + hallW / 2, -D / 2, hallW, 0.5, 0, 0, H1]);
    brick.push(put(boxM(0.4, H1, D, 1), hx0, H1 / 2, 0));
    cols.push([hx0, 0, 0.5, D, 0, 0, H1]);
    conc.push(put(boxM(hallW, 0.4, D, 1), hx0 + hallW / 2, H1 + 0.2, 0));
    // floor slab
    conc.push(put(boxM(hallW, 0.05, D, 1), hx0 + hallW / 2, 0.025, 0));
    const plats = [[hx0 + hallW / 2, 0, hallW, D, 0.05]];
    // A two-storey crew room behind the punched brickwork.
    const cx0 = hx0 + hallW, cw = W - hallW, ch = 7.6, RV = 0.34;
    const crewWall = (x, z, w, d, lo, hi) => {
      brick.push(put(boxM(w, hi - lo, d, 1), x, (lo + hi) / 2, z));
      cols.push([x, z, w, d, 0, lo, hi]);
    };
    crewWall(cx0 + cw / 2, -D / 2 + 0.14, cw, 0.28, 0, ch);
    for (const x of [cx0 + 0.14, cx0 + cw - 0.14]) crewWall(x, 0, 0.28, D, 0, ch);
    // Keep the upper crew floor open over the stair. A second
    // flight leaves the crew room on the roof beside the lookout.
    const deck = (left, right, back, front, top) => {
      const x = (left + right) / 2, z = (front + back) / 2;
      crewWall(x, z, right - left, front - back, top - .22, top);
      plats.push([x,z,right-left,front-back,top]);
    };
    for (const roof of [false,true]) {
      const bottom=roof ? 3.45 : 0, top=roof ? ch+.28 : 3.45;
      const x=roof ? cx0+cw-1.28 : cx0+1.28, back=-D/2+2.3, front=back+6.6;
      deck(cx0,x-.93,-D/2,D/2,top);
      deck(x+.93,cx0+cw,-D/2,D/2,top);
      deck(x-.93,x+.93,-D/2,back,top);
      deck(x-.93,x+.93,front,D/2,top);
      const n=roof?24:19, rise=(top-bottom)/n, run=(front-back)/n;
      for (let step=1;step<=n;step++) {
        const z=front-run*(step-.5), y=bottom+rise*step;
        conc.push(put(boxM(1.82,rise,run,1),x,y-rise/2,z));
        plats.push([x,z,1.82,run+.01,y]);
      }
      for (const s of [-1,1]) dark.push(member(x+s*.87,bottom+1,front,x+s*.87,top+1,back,.06));
    }
    for (const y of [0, 3.45]) for (let i = 0; i < 4; i++) {
      const x = cx0 + 1.6 + i * 2.6;
      dark.push(put(boxM(1.85, 0.09, 0.94, 1), x, y + 0.75, zF - 3.2));
      dark.push(put(boxM(0.68, 0.41, 0.09, 1), x, y + 1.02, zF - 3.35));
      for (const sign of [-1, 1]) dark.push(put(boxM(0.1, 0.71, 0.81, 1), x + sign * 0.77, y + 0.355, zF - 3.2));
    }
    const dX = cx0 + cw - 2, DW = 1.12, DHT = 2.16, holes = [{ x0: dX - DW / 2, x1: dX + DW / 2, y0: 0, y1: DHT }];
    for (const y of [1.85, 5.3]) for (let x = cx0 + 1.6; x < cx0 + cw - 1.1; x += 2.6) { yield* rest();
      const h = { x0: x - 0.74, x1: x + 0.74, y0: y - 1.04, y1: y + 1.04, win: true };
      if (y > 3 || h.x1 < dX - DW / 2 - 0.02 || h.x0 > dX + DW / 2 + 0.02) holes.push(h);
    }
    const mid = cx0 + cw / 2;
    punchedWall(cw, ch, holes.map(h => [h.x0 - mid, h.x1 - mid, h.y0, h.y1]),
      (x, w, lo, hi) => crewWall(mid + x, zF - RV / 2, w, RV, lo, hi));
    for (const e of [[cx0 - 0.1, dX - DW / 2 - 0.1], [dX + DW / 2 + 0.1, cx0 + cw + 0.1]]) dark.push(put(boxM(e[1] - e[0], 0.55, RV + 0.2, 1), (e[0] + e[1]) / 2, 0.275, zF - RV / 2));
    for (const h of holes) { yield* rest();
      if (!h.win) continue; const x = (h.x0 + h.x1) / 2, y = (h.y0 + h.y1) / 2;
      if (!addKitGlass(g, o, x, y, zF - 0.16, 1.42, 2.02, 0.04, 0, true))
        glassG.push(put(new THREE.BoxGeometry(1.42, 2.02, 0.04), x, y, zF - 0.16));
      dark.push(put(boxM(1.68, 0.1, 0.36, 1), x, h.y0 - 0.05, zF - 0.08));                // sill, out over the wall
      for (const e of [[x, h.y1 - 0.03, 1.48, 0.06], [x, h.y0 + 0.03, 1.48, 0.06], [h.x0 + 0.03, y, 0.06, 2.08], [h.x1 - 0.03, y, 0.06, 2.08]]) dark.push(put(boxM(e[2], e[3], 0.09, 1), e[0], e[1], zF - 0.16));
    }
    const leaf = [], zD = zF - 0.2;
    // The door stands open inward against the jamb.
    const hinge=dX+DW/2-.07;
    leaf.push(put(boxM(.06,DHT-.08,DW-.14,1),hinge,DHT/2,zD-DW/2));
    dark.push(put(boxM(.18,.04,.23,1),hinge,1.06,zD-DW+.26));
    for (const e of [[dX - DW / 2 + 0.035, DHT / 2, 0.07, DHT], [dX + DW / 2 - 0.035, DHT / 2, 0.07, DHT], [dX, DHT - 0.035, DW, 0.07]]) dark.push(put(boxM(e[2], e[3], 0.14, 1), e[0], e[1], zD));
    conc.push(put(boxM(DW + 0.3, 0.05, 0.7, 1), dX, 0.025, zF + 0.02));                   // threshold
    dark.push(put(boxM(2.4, 0.14, 1.3, 1), dX, 2.55, zF + 0.65));                          // canopy
    lit.push(put(new THREE.BoxGeometry(0.6, 0.05, 0.16), dX, 2.455, zF + 0.55));
    // watch room: on the crew block roof, glazed on four sides, raked
    { yield* rest();
      const wx = cx0 + cw / 2, wz = zF - 4.5, ww = Math.min(cw - 1, 8), wd = 6;
      const plan = [[wx - ww / 2, wz - wd / 2], [wx + ww / 2, wz - wd / 2], [wx + ww / 2, wz + wd / 2], [wx - ww / 2, wz + wd / 2]];
      if (o && o.worldPt && CBZ.addBreakableGlass) {
        const rakeA = Math.atan2(0.45, 2.0), slant = Math.hypot(2.0, 0.45);
        addKitGlass(g, o, wx, ch + 2.0, wz + wd / 2 + 0.22, ww + 0.45, slant, 0.06, 0, true, rakeA);
        addKitGlass(g, o, wx, ch + 2.0, wz - wd / 2 - 0.22, ww + 0.45, slant, 0.06, Math.PI, true, rakeA);
        addKitGlass(g, o, wx + ww / 2 + 0.22, ch + 2.0, wz, wd + 0.45, slant, 0.06, Math.PI / 2, true, rakeA);
        addKitGlass(g, o, wx - ww / 2 - 0.22, ch + 2.0, wz, wd + 0.45, slant, 0.06, -Math.PI / 2, true, rakeA);
      } else {
        glassG.push(loft(plan, ch + 1.0, offsetPoly(plan, 0.45), ch + 3.0, 1));
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) dark.push(member(wx + sx * ww / 2, ch + 0.98, wz + sz * wd / 2, wx + sx * (ww / 2 + 0.42), ch + 3.05, wz + sz * (wd / 2 + 0.42), 0.09));      // its corner posts carry it
      dark.push(put(boxM(ww + 1.5, 0.26, wd + 1.5, 1), wx, ch + 3.13, wz));                  // (its roof stood a metre out past everything under it)
      dark.push(put(boxM(ww + 0.5, 0.22, wd + 0.5, 1), wx, ch + 3.36, wz));
      for (const s of [-1, 1]) {
        crewWall(wx, wz + s * wd / 2, ww, 0.16, ch + 0.28, ch + 1);
        crewWall(wx + s * ww / 2, wz, 0.16, wd, ch + 0.28, ch + 1);
      }
      cols.push([wx, wz, ww + 1.5, wd + 1.5, 0, ch + 3, ch + 3.47]);
      plats.push([wx, wz, ww + 1.5, wd + 1.5, ch + 3.47]);
      lit.push(put(new THREE.BoxGeometry(ww - 1, 0.06, 0.3), wx, ch + 2.9, wz));
    }
    // hose-drying tower with corner pilasters, cornice coping, and framed vertical glazing
    { yield* rest();
      const tx = hx0 - 2.6, tz = -D / 2 + 3;
      for (const sign of [-1, 1]) crewWall(tx + 1.49 * sign, tz, 0.22, 3.2, 0, 16);
      crewWall(tx, tz - 1.49, 3.2, 0.22, 0, 16);
      punchedWall(3.2, 16, [3, 6, 9, 12].map(y => [-0.475, 0.475, y - 0.675, y + 0.675]),
        (x, w, lo, hi) => crewWall(tx + x, tz + 1.49, w, 0.22, lo, hi));
      for (const sx of [-1.52, 1.52]) for (const sz of [-1.52, 1.52]) {
        dark.push(put(boxM(0.28, 16.0, 0.28, 1), tx + sx, 8, tz + sz));
      }
      dark.push(put(boxM(3.7, 0.42, 3.7, 1), tx, 16.21, tz));
      dark.push(put(boxM(3.5, 0.18, 3.5, 1), tx, 15.85, tz));
      for (let y = 3; y < 15; y += 3) { yield* rest();
        if (!addKitGlass(g, o, tx, y, tz + 1.49, 0.95, 1.35, 0.06, 0, true)) {
          glassG.push(put(new THREE.BoxGeometry(0.95, 1.35, 0.06), tx, y, tz + 1.62));
        }
        dark.push(put(boxM(1.12, 0.10, 0.16, 1), tx, y - 0.72, tz + 1.66));
        dark.push(put(boxM(1.12, 0.10, 0.16, 1), tx, y + 0.72, tz + 1.66));
      }
      cols.push([tx, tz, 3.7, 3.7, 0, 15.76, 16.42]);
    }
    // cylindrical rotary emergency beacon on dark mounting pedestal
    dark.push(put(new THREE.CylinderGeometry(0.18, 0.22, 0.36, 12), hx0 + hallW / 2, H1 + 0.86, zF + 0.1));
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.28, 14), lamp(0xff2a1a, 0.2, 1.6, root));
    bm.position.set(hx0 + hallW / 2, H1 + 1.18, zF + 0.1);
    g.add(bm);
    yield* apart([brick, conc, dark, shutter, shutterUp, glassG, red, leaf, lit]);
    yield* merged(g, brick, P.plasterMat(0xd9d2c5), { cast: true });
    yield* merged(g, conc, P.concreteMat(0xc4c0b6), { cast: true });
    yield* merged(g, dark, P.concreteMat(0x2d3238), { cast: true });
    yield* merged(g, shutter, P.cladMat(0x9a251f), { cast: true });
    yield* merged(g, shutterUp, P.concreteMat(0x52575e), { cast: true });
    yield* merged(g, glassG, P.glassMat(0.42), { cast: false, receive: false });
    yield* merged(g, red, P.cladMat(0x9e231d), { cast: true });
    yield* merged(g, leaf, P.steelMat(0x7a2a24), {});
    yield* merged(g, lit, lamp(0xfff2d8, 0.2, 1.2, root), {});
    return { group: g, cols: cols, plats: plats, bays: bays, w: W, d: D };
  });

  /* MULTI-STOREY CAR PARK: post-tensioned decks at 3.1 m on a 7.8 m
     column grid, spandrel upstands with an open gap to the next slab,
     a stair core at each end with a glazed lift shaft, the ramp between
     split levels, painted bays. Walkable: every deck is a platform and
     the stair cores climb. o: { w, d, levels } (w along local x). */
  P.carPark = parts(function* (o, root) {
    const W = o.w || 72, D = o.d || 32, NL = o.levels || 3, FH = 3.1;
    const g = new THREE.Group();
    g.name = "car-park";
    const conc = [], dark = [], glassG = [], white = [], lit = [], yellow = [], steel = [], red = [];
    const cols = [], plats = [];
    const coreW = 5.2;
    const x0 = -W / 2 + coreW, x1 = W / 2 - coreW;           // the deck between the two cores
    /* THE RAMPS. One straight ramp a storey, 22 m long, in one of two slots:
       even ramps along the +z side climbing toward +x, odd ramps along the -z
       side climbing back toward -x, so a car comes off one, crosses the deck
       and turns onto the next. The deck over each ramp is cut open above it
       (it used to be whole: every ramp ran up into the underside of a slab). */
    const RL = 22, RWd = 6.5, slotZ = D / 2 - 5;
    const rampOf = function (L) { const s = L % 2 === 0 ? 1 : -1; return { z: s * slotZ, dir: s }; };
    const bayClear = RL / 2 + 1.6;                           // no bays where a ramp starts, lands or is cut through
    const bays = function (y) {
      for (let x = x0 + 1.2; x < x1 - 1; x += 2.5) for (const sg of [-1, 1]) {
        if (Math.abs(x) < bayClear) continue;
        white.push(put(new THREE.BoxGeometry(0.1, 0.01, 5), x, y + 0.020, sg * (D / 2 - 3)));
        if (Math.abs(x + 1.25) >= bayClear && x + 1.25 < x1 - 1) yellow.push(put(new THREE.BoxGeometry(1.6, 0.12, 0.2), x + 1.25, y + 0.06, sg * (D / 2 - 1.1)));
      }
    };
    bays(0.04);
    for (let L = 1; L <= NL; L++) { yield* rest();
      const y = L * FH, r = rampOf(L - 1);                   // this deck's well is over the ramp below
      const hx0 = -RL / 2, hx1 = RL / 2, hz0 = r.z - RWd / 2, hz1 = r.z + RWd / 2;
      for (const q of [[x0, x1, -D / 2, hz0], [x0, x1, hz1, D / 2], [x0, hx0, hz0, hz1], [hx1, x1, hz0, hz1]]) { yield* rest();
        if (q[1] - q[0] < 0.05 || q[3] - q[2] < 0.05) continue;
        conc.push(put(boxM(q[1] - q[0], 0.3, q[3] - q[2], 2), (q[0] + q[1]) / 2, y - 0.15, (q[2] + q[3]) / 2));
        plats.push([(q[0] + q[1]) / 2, (q[2] + q[3]) / 2, q[1] - q[0], q[3] - q[2], y]);
      }
      // an upstand round the well: both long sides and the low end (the high end is where the ramp arrives)
      const lowX = r.dir > 0 ? hx0 : hx1;
      for (const z of [hz0, hz1]) { yield* rest();
        conc.push(put(boxM(RL, 1.05, 0.2, 1), 0, y + 0.52, z));
        cols.push([0, z, RL, 0.25, 0, y - 0.3, y + 1.1]);
      }
      conc.push(put(boxM(0.2, 1.05, RWd - 0.2, 1), lowX, y + 0.52, r.z));
      cols.push([lowX, r.z, 0.25, RWd, 0, y - 0.3, y + 1.1]);
      // spandrel upstands (1.1 m) on the long sides, and across the short ends clear of the cores
      for (const sg of [-1, 1]) { yield* rest();
        conc.push(put(boxM(x1 - x0, 1.05, 0.25, 1), (x0 + x1) / 2, y + 0.52, sg * (D / 2 - 0.12)));
        cols.push([(x0 + x1) / 2, sg * (D / 2 - 0.12), x1 - x0, 0.3, 0, y - 0.3, y + 1.1]);
        const ez0 = -D / 2 + 4.0, ez1 = D / 2 - 0.245;
        conc.push(put(boxM(0.25, 1.05, ez1 - ez0, 1), sg * (W / 2 - coreW - 0.12), y + 0.52, (ez0 + ez1) / 2));
        cols.push([sg * (W / 2 - coreW - 0.12), (ez0 + ez1) / 2, 0.3, ez1 - ez0, 0, y - 0.3, y + 1.1]);
      }
      bays(y);
      // deck soffit lights for the level below
      for (let x = x0 + 4; x < x1 - 2; x += 7.8) for (const z of [-D / 4, D / 4]) { yield* rest();
        if (Math.abs(x) < RL / 2 && Math.abs(z - r.z) < RWd / 2 + 1) continue;
        lit.push(put(new THREE.BoxGeometry(1.2, 0.05, 0.2), x, y - 0.33, z));
      }
    }
    // the ramps themselves: the slab and a kerb up each edge, each a sloped walk surface
    for (let L = 0; L < NL; L++) { yield* rest();
      const r = rampOf(L), yA = L * FH, ang = Math.atan2(FH, RL) * r.dir, len = Math.hypot(RL, FH);
      const q = boxM(len, 0.3, RWd - 0.4, 1);
      q.rotateZ(ang); q.translate(0, yA + FH / 2 - 0.15, r.z);
      conc.push(q);
      for (const sg of [-1, 1]) { yield* rest();
        const k = boxM(len, 0.25, 0.2, 1);
        k.rotateZ(ang); k.translate(0, yA + FH / 2 + 0.12, r.z + sg * (RWd / 2 - 0.3));
        conc.push(k);
      }
      for (let i = 0; i < 6; i++) { yield* rest();                          // the centre line up it
        const t = (i + 0.5) / 6, w = put(new THREE.BoxGeometry(1.6, 0.012, 0.12), 0, 0, 0, 0, 0, ang);
        w.translate(r.dir * (-RL / 2 + RL * t), yA + FH * t + 0.021, r.z);
        white.push(w);
      }
      // the slab's top runs yA..yA + FH (to 2 mm); the kerbs stand 0.245 on it
      const lo = r.dir > 0 ? yA : yA + FH, hi = r.dir > 0 ? yA + FH : yA;
      plats.push([0, r.z, RL, RWd - 0.4, yA + FH, 0, { y0: lo, y1: hi }]);
      for (const sg of [-1, 1]) plats.push([0, r.z + sg * (RWd / 2 - 0.3), RL, 0.2, yA + FH + 0.245, 0, { y0: lo + 0.245, y1: hi + 0.245 }]);
    }
    // columns on a 7.8 m grid
    for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.round((x1 - x0) / 7.8)) { yield* rest();
      for (const z of [-D / 2 + 0.4, 0, D / 2 - 0.4]) { yield* rest();
        conc.push(put(boxM(0.5, NL * FH, 0.5, 1), x, NL * FH / 2, z));
        cols.push([x, z, 0.5, 0.5, 0, 0, NL * FH]);
      }
    }
    // roof level lamp posts
    for (let x = x0 + 6; x < x1; x += 12) for (const sg of [-1, 1]) { yield* rest();
      dark.push(put(new THREE.CylinderGeometry(0.07, 0.09, 5, 8), x, NL * FH + 2.5, sg * (D / 2 - 0.6)));
      lit.push(put(new THREE.BoxGeometry(0.5, 0.12, 0.3), x, NL * FH + 5.0, sg * (D / 2 - 0.9)));
    }
    /* THE TWO CORES, one at each end. Each is a lift in a glazed shaft with
       doors on every level, a riser block beside it, a lobby in front, and a
       dog-leg stair beyond the lobby: two half flights a storey round a half
       landing, so every level is reached. (The stair was one flight a storey
       that ran through a concrete wall and missed the upper deck.) */
    for (const sg of [-1, 1]) { yield* rest();
      const cx = sg * (W / 2 - coreW / 2), H = NL * FH + 3.0, zc = -D / 2;
      const inner = cx - sg * coreW / 2, outer = cx + sg * coreW / 2;
      // the outer wall, the back wall, the wall beyond the stair, the roof
      conc.push(put(boxM(0.3, H, 6.9, 1), outer - sg * 0.15, H / 2, zc + 3.45));
      conc.push(put(boxM(coreW, H, 0.3, 1), cx, H / 2, zc + 0.15));
      conc.push(put(boxM(coreW, H, 0.3, 1), cx, H / 2, zc + 6.75));
      cols.push([outer - sg * 0.15, zc + 3.45, 0.3, 6.9, 0, 0, H], [cx, zc + 0.15, coreW, 0.3, 0, 0, H], [cx, zc + 6.75, coreW, 0.3, 0, 0, H]);
      dark.push(put(boxM(coreW + 0.4, 0.3, 7.3, 1), cx, H + 0.15, zc + 3.45));
      // the riser block on the deck side of the lift
      conc.push(put(boxM(2.3, H, 2.1, 1), inner + sg * 1.15, H / 2, zc + 1.35));
      cols.push([inner + sg * 1.15, zc + 1.35, 2.3, 2.1, 0, 0, H]);
      // the lift: a glazed shaft, the car standing at the ground, doors on every level
      const lx = outer - sg * 1.5, lz = zc + 1.35;
      if (o && o.worldPt && CBZ.addBreakableGlass) addKitGlass(g, o, lx, H / 2, lz + 1.05, 2.3, H - 0.4, 0.06, 0, false);
      else glassG.push(put(new THREE.BoxGeometry(2.3, H - 0.4, 0.05), lx, H / 2, lz + 1.05));
      cols.push([lx, lz, 2.3, 2.1, 0, 0, H]);
      dark.push(put(new THREE.BoxGeometry(1.8, 2.3, 1.7), lx, 1.2, lz - 0.05));
      for (const e of [-1, 1]) steel.push(put(new THREE.BoxGeometry(0.04, 2.24, 0.04), lx + e * 0.6, H - 1.1, lz));      // up into the shaft's roof
      for (let L = 0; L <= NL; L++) { yield* rest();
        const y = L * FH, zf = lz + 1.1;
        for (const e of [-1, 1]) { yield* rest();
          dark.push(put(new THREE.BoxGeometry(0.1, 2.16, 0.1), lx + e * 0.6, y + 1.08, zf));
          steel.push(put(new THREE.BoxGeometry(0.54, 2.06, 0.03), lx + e * 0.275, y + 1.04, zf));
        }
        dark.push(put(new THREE.BoxGeometry(1.3, 0.12, 0.1), lx, y + 2.2, zf));
        dark.push(put(new THREE.BoxGeometry(0.012, 2.06, 0.034), lx, y + 1.04, zf));
        dark.push(put(new THREE.BoxGeometry(0.09, 0.2, 0.03), lx - sg * 0.82, y + 1.1, zf));
        lit.push(put(new THREE.BoxGeometry(0.03, 0.03, 0.012), lx - sg * 0.82, y + 1.13, zf + 0.02));
        lit.push(put(new THREE.BoxGeometry(0.2, 0.05, 0.012), lx, y + 2.2, zf + 0.055));
        // the lobby slab on the upper levels, across the core to the deck edge
        if (L > 0) {
          conc.push(put(boxM(coreW - 0.3, 0.25, 1.5, 1), cx - sg * 0.15, y - 0.125, zc + 3.15));
          plats.push([cx - sg * 0.15, zc + 3.15, coreW - 0.3 + 0.3, 1.5, y]);
        }
        lit.push(put(new THREE.BoxGeometry(0.9, 0.04, 0.16), cx, L < NL ? y + FH - 0.27 : H - 0.02, zc + 3.15));      // on the slab over it, or the roof
      }
      // the stair: slot A climbs away from the lobby to the half landing, slot B climbs back
      const n = 5, rise = FH / (2 * n), going = 0.3, zs = zc + 3.9, zl = zs + n * going;
      const xa = cx - sg * 0.62, xb = cx + sg * 0.62;
      for (let L = 0; L < NL; L++) { yield* rest();
        const yA = L * FH;
        for (let k = 0; k < n; k++) { yield* rest();
          const ya = yA + (k + 1) * rise, yb = yA + FH / 2 + (k + 1) * rise;
          const za = zs + (k + 0.5) * going, zb2 = zl - (k + 0.5) * going;
          conc.push(put(boxM(1.14, 0.14, going + 0.03, 1), xa, ya - 0.07, za));
          conc.push(put(boxM(1.14, 0.14, going + 0.03, 1), xb, yb - 0.07, zb2));
          plats.push([xa, za, 1.14, going + 0.04, ya]);
          plats.push([xb, zb2, 1.14, going + 0.04, yb]);
        }
        // the half landing, and the strings and handrails of both flights
        conc.push(put(boxM(2.4, 0.2, 1.2, 1), cx, yA + FH / 2 - 0.1, zl + 0.6));
        plats.push([cx, zl + 0.6, 2.4, 1.2, yA + FH / 2]);
        for (const fl of [[xa, yA, yA + FH / 2, zs, zl], [xb, yA + FH / 2, yA + FH, zl, zs]]) { yield* rest();
          for (const e of [-1, 1]) {
            steel.push(member(fl[0] + e * 0.59, fl[1] - 0.05, fl[3], fl[0] + e * 0.59, fl[2] - 0.05, fl[4], 0.05, 0.3));
            steel.push(member(fl[0] + e * 0.59, fl[1] + 0.95, fl[3], fl[0] + e * 0.59, fl[2] + 0.95, fl[4], 0.045));
            for (const t of [0, 0.5, 1]) steel.push(put(new THREE.BoxGeometry(0.04, 0.95, 0.04), fl[0] + e * 0.59, fl[1] + (fl[2] - fl[1]) * t + 0.47, fl[3] + (fl[4] - fl[3]) * t));
          }
        }
        // a rail across the lobby's open edge either side of the stair, on the upper levels
        if (L > 0) for (const e of [-1, 1]) { yield* rest();
          const ra = cx + e * 1.25, rb = cx + e * (coreW / 2 - 0.3);
          steel.push(member(ra, yA + 1.0, zs - 0.02, rb, yA + 1.0, zs - 0.02, 0.045));
          steel.push(member(ra, yA + 0.5, zs - 0.02, rb, yA + 0.5, zs - 0.02, 0.03));
          cols.push([(ra + rb) / 2, zs - 0.02, Math.abs(rb - ra), 0.12, 0, yA - 0.1, yA + 1.05]);
        }
      }
      // roof level: the lobby rail, same thing
      for (const e of [-1, 1]) { yield* rest();
        const ra = cx + e * 1.25, rb = cx + e * (coreW / 2 - 0.3), y = NL * FH;
        steel.push(member(ra, y + 1.0, zs - 0.02, rb, y + 1.0, zs - 0.02, 0.045));
        cols.push([(ra + rb) / 2, zs - 0.02, Math.abs(rb - ra), 0.12, 0, y - 0.1, y + 1.05]);
      }
      steel.push(member(xa - 0.6, NL * FH + 1.0, zs - 0.02, xa + 0.6, NL * FH + 1.0, zs - 0.02, 0.045));
      cols.push([xa, zs - 0.02, 1.2, 0.12, 0, NL * FH - 0.1, NL * FH + 1.05]);
      // the pay machine in the ground lobby: a cabinet with a screen, a card slot and a coin tray
      // (it faces the deck, the way people walk up to it)
      const px = inner + sg * 0.5, pz = zc + 3.2, fd = -sg;
      dark.push(put(new THREE.BoxGeometry(0.56, 0.06, 0.76), px, 0.03, pz));
      yellow.push(put(new THREE.BoxGeometry(0.5, 1.6, 0.7), px, 0.86, pz));
      dark.push(put(new THREE.BoxGeometry(0.02, 0.62, 0.56), px + fd * 0.255, 1.25, pz));
      lit.push(put(new THREE.BoxGeometry(0.012, 0.22, 0.3), px + fd * 0.262, 1.38, pz));
      for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) steel.push(put(new THREE.BoxGeometry(0.012, 0.03, 0.04), px + fd * 0.266, 1.2 - k * 0.05, pz - 0.09 + j * 0.06));
      steel.push(put(new THREE.BoxGeometry(0.03, 0.02, 0.12), px + fd * 0.265, 1.02, pz + 0.16));
      steel.push(put(new THREE.BoxGeometry(0.12, 0.03, 0.3), px + fd * 0.3, 0.7, pz));
      dark.push(put(new THREE.BoxGeometry(0.6, 0.05, 0.8), px, 1.69, pz));
      cols.push([px, pz, 0.5, 0.7, 0, 0, 1.7]);
    }
    /* HARNESS TRAP: no road record leads to this building (the game's cars use
       the lot round it), so which end the way in belongs at is a guess: it is
       put where the first ramp starts.
       THE WAY IN, at the -x end on the +z side (where the first ramp starts):
       a height bar on a goalpost, an island with the ticket machine and the
       barrier, the arm down across the lane; the way out beside it, its arm up. */
    { yield* rest();
      const ex = x0 - 1.2, ez = slotZ;
      for (const dz of [-RWd / 2 - 0.2, RWd / 2 + 0.2]) { yield* rest();
        steel.push(put(new THREE.BoxGeometry(0.14, 2.7, 0.14), ex - 2.5, 1.35, ez + dz));
        cols.push([ex - 2.5, ez + dz, 0.2, 0.2, 0, 0, 2.7]);
      }
      steel.push(put(new THREE.BoxGeometry(0.14, 0.14, RWd + 0.54), ex - 2.5, 2.7, ez));
      yellow.push(put(new THREE.BoxGeometry(0.1, 0.16, RWd - 0.6), ex - 2.5, 2.25, ez));
      for (const dz of [-2.2, 2.2]) steel.push(put(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 4), ex - 2.5, 2.48, ez + dz));
      for (let i = 0; i < 6; i++) dark.push(put(new THREE.BoxGeometry(0.105, 0.165, 0.3), ex - 2.5, 2.25, ez - 2.4 + i * 0.96));
      for (const lane of [{ z: ez + 1.6, up: false }, { z: ez - 1.6, up: true }]) { yield* rest();
        const iz = lane.z - 1.45;
        conc.push(put(boxM(2.6, 0.16, 0.5, 1), ex, 0.08, iz));
        yellow.push(put(new THREE.BoxGeometry(0.34, 1.15, 0.3), ex - 0.9, 0.74, iz));        // the ticket machine
        dark.push(put(new THREE.BoxGeometry(0.2, 0.3, 0.02), ex - 0.9, 1.05, iz + 0.155));
        lit.push(put(new THREE.BoxGeometry(0.14, 0.09, 0.012), ex - 0.9, 1.12, iz + 0.17));
        dark.push(put(new THREE.BoxGeometry(0.36, 1.05, 0.36), ex + 0.7, 0.69, iz));         // the barrier's cabinet
        cols.push([ex, iz, 2.6, 0.5, 0, 0, 1.3]);
        const arm = new THREE.BoxGeometry(0.06, 0.1, 2.9), a = lane.up ? -1.35 : 0;
        arm.translate(0, 0, 1.45); arm.rotateX(a); arm.translate(ex + 0.7, 1.0, iz + 0.18);
        white.push(arm);
        for (let i = 0; i < 4; i++) { yield* rest();
          const b = new THREE.BoxGeometry(0.064, 0.104, 0.3);
          b.translate(0, 0, 0.5 + i * 0.7); b.rotateX(a); b.translate(ex + 0.7, 1.0, iz + 0.18);
          red.push(b);
        }
      }
    }
    yield* apart([conc, dark, steel, glassG, white, yellow, red, lit]);
    yield* merged(g, conc, P.concreteMat(0xc4c0b7), { cast: true });
    yield* merged(g, dark, cmat(0x3a3f45), { cast: true });
    yield* merged(g, steel, P.steelMat(0x8c9298), { cast: true });
    yield* merged(g, glassG, P.glassMat(0.4), { cast: false, receive: false });
    yield* merged(g, white, cmat(0xe6e9ec), { cast: false });      // (2 cm over the deck: with an offset of its own it came through the red of the barrier's arm)
    yield* merged(g, yellow, cmat(0xe0b020), {});
    yield* merged(g, red, cmat(0xb02a20), {});
    yield* merged(g, lit, lamp(0xfff0d8, 0.15, 1.3, root), {});
    return { group: g, cols: cols, plats: plats, w: W, d: D, h: NL * FH };
  });

  /* RENTAL CAR RETURN: a steel canopy over a row of bays and a kiosk. */
  P.rentalCanopy = parts(function* (o, root) {
    const W = o.w || 40, D = o.d || 14;
    const g = new THREE.Group();
    g.name = "rental";
    const steel = [], roof = [], glassG = [], dark = [], lit = [];
    const cols = [], plats = [];
    for (let x = -W / 2 + 1; x <= W / 2 - 0.99; x += (W - 2) / 4) { yield* rest();
      steel.push(put(new THREE.CylinderGeometry(0.16, 0.18, 4.4, 10), x, 2.2, -D / 2 + 1));
      cols.push([x, -D / 2 + 1, 0.4, 0.4, 0, 0, 4.4]);
    }
    // a cantilevered canopy from the back row of columns
    roof.push(put(boxM(W, 0.35, D, 1), 0, 4.6, 0));
    dark.push(put(new THREE.BoxGeometry(W + 0.2, 0.6, 0.2), 0, 4.5, D / 2));
    for (let x = -W / 2 + 2; x < W / 2; x += 4) lit.push(put(new THREE.BoxGeometry(1.2, 0.04, 0.3), x, 4.41, 0));
    /* THE RETURN OFFICE. A cabin, not a box with a pane stuck on it: a
       concrete plinth, clad walls, a service window with a shelf outside and
       the desk inside, a door in the side with its frame and handle, a flat
       roof that oversails, the sign on its fascia, a key drop, the air
       conditioner on the roof. Its front (+z) faces the bays. */
    { yield* rest();
      const hx = W / 2 - 2.2, hz = -D / 2 + 3.0, HW = 3.4, HD = 2.6, HH = 2.5,   // (clear of the canopy's back row of columns)
       wallG = [], woodG = [], doorG = [];
      const at = function (gg, x, y, z) { gg.translate(hx + x, y, hz + z); return gg; };
      wallG.push(at(boxM(HW + 0.2, 0.12, HD + 0.2, 1), 0, 0.06, 0));
      plats.push([hx, hz, HW + 0.2, HD + 0.2, 0.12], [hx - HW / 2 - 0.3, hz - HD / 2 + 1.2, 0.5, 1.1, 0.12]);   // the plinth and the door step
      // back and far side whole; the front in pieces round the window; the near side round the door
      wallG.push(at(boxM(HW, HH, 0.1, 1), 0, HH / 2 + 0.12, -HD / 2 + 0.05));
      wallG.push(at(boxM(0.1, HH, HD, 1), HW / 2 - 0.05, HH / 2 + 0.12, 0));
      wallG.push(at(boxM(HW, 1.0, 0.1, 1), 0, 0.62, HD / 2 - 0.05));
      wallG.push(at(boxM(HW, 0.36, 0.1, 1), 0, HH - 0.06, HD / 2 - 0.05));
      for (const sx of [-1, 1]) wallG.push(at(boxM(0.6, HH - 1.36, 0.1, 1), sx * (HW / 2 - 0.3), 1.12 + (HH - 1.36) / 2, HD / 2 - 0.05));
      wallG.push(at(boxM(0.1, HH, 0.7, 1), -HW / 2 + 0.05, HH / 2 + 0.12, -HD / 2 + 0.35));
      wallG.push(at(boxM(0.1, HH, HD - 1.7, 1), -HW / 2 + 0.05, HH / 2 + 0.12, HD / 2 - (HD - 1.7) / 2));
      wallG.push(at(boxM(0.1, HH - 2.1, 1.0, 1), -HW / 2 + 0.05, 2.22 + (HH - 2.1) / 2, -HD / 2 + 1.2));
      // the window: breakable glass in a frame, the shelf under it
      if (!addKitGlass(g, o, hx, 1.69, hz + HD / 2 - 0.05, HW - 1.2, 1.1, 0.05, 0, true)) glassG.push(at(new THREE.BoxGeometry(HW - 1.2, 1.1, 0.04), 0, 1.69, HD / 2 - 0.05));
      for (const sx of [-1, 1]) dark.push(at(new THREE.BoxGeometry(0.05, 1.14, 0.14), sx * (HW / 2 - 0.6), 1.69, HD / 2 - 0.05));
      dark.push(at(new THREE.BoxGeometry(HW - 1.2, 0.05, 0.14), 0, 2.26, HD / 2 - 0.05), at(new THREE.BoxGeometry(HW - 1.2, 0.05, 0.14), 0, 1.13, HD / 2 - 0.05));
      steel.push(at(new THREE.BoxGeometry(HW - 1.0, 0.04, 0.32), 0, 1.14, HD / 2 + 0.14));
      for (const sx of [-1, 1]) steel.push(at(new THREE.BoxGeometry(0.03, 0.2, 0.26), sx * (HW / 2 - 0.7), 1.03, HD / 2 + 0.12));
      // the door in the side: frame, leaf swung open inward so the furnished office is enterable, step
      for (const dz of [-0.5, 0.5]) dark.push(at(new THREE.BoxGeometry(0.14, 2.1, 0.06), -HW / 2 + 0.05, 1.17, -HD / 2 + 1.2 + dz));
      dark.push(at(new THREE.BoxGeometry(0.14, 0.06, 1.06), -HW / 2 + 0.05, 2.22, -HD / 2 + 1.2));
      doorG.push(at(new THREE.BoxGeometry(0.94, 2.04, 0.05), -HW / 2 + 0.54, 1.14, -HD / 2 + 0.76));
      steel.push(at(new THREE.BoxGeometry(0.86, 0.2, 0.008), -HW / 2 + 0.54, 0.26, -HD / 2 + 0.79));
      steel.push(at(new THREE.BoxGeometry(0.14, 0.03, 0.06), -HW / 2 + 0.88, 1.12, -HD / 2 + 0.8));
      wallG.push(at(boxM(0.5, 0.12, 1.1, 1), -HW / 2 - 0.3, 0.06, -HD / 2 + 1.2));
      // the roof, its fascia and the sign, the unit on top
      dark.push(at(boxM(HW + 0.9, 0.14, HD + 0.9, 1), 0, HH + 0.19, 0));
      dark.push(at(new THREE.BoxGeometry(HW + 0.9, 0.42, 0.08), 0, HH + 0.47, HD / 2 + 0.41));
      steel.push(at(new THREE.BoxGeometry(1.0, 0.5, 0.7), 0.7, HH + 0.51, -0.4));
      dark.push(at(new THREE.BoxGeometry(0.8, 0.36, 0.02), 0.7, HH + 0.51, -0.04));
      dark.push(at(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12), 0.7, HH + 0.77, -0.4));
      {
        const tex = P.once("rental|sign", function () {
          const t = canvasTex(512, 64, function (c, Wc, Hc) {
            c.fillStyle = "#14171c"; c.fillRect(0, 0, Wc, Hc);
            c.fillStyle = "#ffd451"; c.font = "700 40px Arial Narrow, Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
            c.fillText("CAR HIRE RETURN", Wc / 2, Hc / 2 + 2);
          }, true);
          t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
          return t;
        });
        const q = new THREE.PlaneGeometry(3.0, 0.375);
        q.translate(hx, HH + 0.47, hz + HD / 2 + 0.455);
        const sm = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex });
        P.glow(sm, 0.4, 1.0, root);
        yield* merged(g, [q], sm, {});
      }
      // the key drop on the front wall, with its slot
      steel.push(at(new THREE.BoxGeometry(0.34, 0.44, 0.16), -HW / 2 + 0.3, 1.5, HD / 2 + 0.08));
      dark.push(at(new THREE.BoxGeometry(0.2, 0.03, 0.02), -HW / 2 + 0.3, 1.62, HD / 2 + 0.165));
      // inside: the desk at the window, a screen, a stool, the key board on the back wall
      woodG.push(at(boxM(HW - 0.9, 0.04, 0.6, 1), 0.1, 0.88, HD / 2 - 0.45));
      for (const sx of [-1.1, 1.3]) dark.push(at(new THREE.BoxGeometry(0.04, 0.76, 0.56), sx, 0.5, HD / 2 - 0.45));
      dark.push(at(new THREE.BoxGeometry(0.03, 0.14, 0.03), 0.6, 0.97, HD / 2 - 0.55), at(new THREE.BoxGeometry(0.5, 0.32, 0.03), 0.6, 1.2, HD / 2 - 0.55));
      lit.push(at(new THREE.BoxGeometry(0.44, 0.26, 0.008), 0.6, 1.2, HD / 2 - 0.57));
      dark.push(at(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 10), -0.3, 0.62, HD / 2 - 1.1), at(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), -0.3, 0.37, HD / 2 - 1.1), at(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 10), -0.3, 0.135, HD / 2 - 1.1));
      steel.push(at(new THREE.BoxGeometry(1.2, 0.7, 0.03), 0.4, 1.6, -HD / 2 + 0.115));
      for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) dark.push(at(new THREE.BoxGeometry(0.03, 0.09, 0.012), -0.1 + k * 0.2, 1.42 + r * 0.2, -HD / 2 + 0.136));
      lit.push(at(new THREE.BoxGeometry(0.9, 0.03, 0.14), 0, HH + 0.1, 0));
      yield* apart([wallG, woodG, doorG]);
      yield* merged(g, wallG, P.cladMat(0x8e969d), { cast: true });
      yield* merged(g, woodG, P.woodMat(0xa68461), {});
      yield* merged(g, doorG, cmat(0x4f6274), {});
      // colliders: perimeter walls with the west side doorway [-HD/2 + 0.7, -HD/2 + 1.7] open
      cols.push(
        [hx, hz - HD / 2 + 0.05, HW, 0.2, 0, 0, HH],
        [hx, hz + HD / 2 - 0.05, HW, 0.1, 0, 0, 1.14],
        [hx, hz + HD / 2 - 0.05, HW, 0.1, 0, 2.24, HH + 0.12],
        ...[-1, 1].map(s => [hx + s * (HW / 2 - 0.3), hz + HD / 2 - 0.05, 0.6, 0.1, 0, 1.14, 2.24]),
        [hx - HW / 2 + 0.05, hz - HD / 2 + 0.35, 0.2, 0.7, 0, 0, HH],
        [hx - HW / 2 + 0.05, hz + HD / 2 - (HD - 1.7) / 2, 0.2, HD - 1.7, 0, 0, HH],
        [hx + HW / 2 - 0.05, hz, 0.2, HD, 0, 0, HH]
      );
    }
    yield* apart([steel, roof, dark, glassG, lit]);
    yield* merged(g, steel, P.steelMat(0x8e969d), { cast: true });
    yield* merged(g, roof, P.cladMat(0xdfe2e4), { cast: true });
    yield* merged(g, dark, cmat(0x2f353b), { cast: true });
    yield* merged(g, glassG, P.glassMat(0.4), { cast: false, receive: false });
    yield* merged(g, lit, lamp(0xfff0d8, 0.15, 1.2, root), {});
    return { group: g, cols: cols, plats: plats };
  });

  /* ASR RADAR: a 20 m square lattice tower with a railed platform and an
     equipment shelter at its foot, carrying the rotating antenna (a curved
     reflector with its feed horn) at 15 rpm. */
  P.asr = parts(function* (o, root) {
    const Ht = o.h || 20;
    const g = new THREE.Group();
    g.name = "asr-radar";
    const steel = [], dark = [], white = [];
    const b0 = 3.2, b1 = 1.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) steel.push(member(sx * b0, 0, sz * b0, sx * b1, Ht, sz * b1, 0.14));
    for (let y = 0; y < Ht; y += 3.3) { yield* rest();
      const t0 = y / Ht, t1 = Math.min(1, (y + 3.3) / Ht);
      const a = b0 + (b1 - b0) * t0, b = b0 + (b1 - b0) * t1;
      for (let k = 0; k < 4; k++) { yield* rest();
        const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k], d = [[1, 1], [1, -1], [-1, -1], [-1, 1]][(k + 1) % 4];
        steel.push(member(c[0] * a, y, c[1] * a, d[0] * a, y, d[1] * a, 0.08));
        steel.push(member(c[0] * a, y, c[1] * a, d[0] * b, Math.min(Ht, y + 3.3), d[1] * b, 0.05));
      }
    }
    dark.push(put(boxM(4.4, 0.25, 4.4, 1), 0, Ht, 0));
    for (let k = 0; k < 4; k++) { yield* rest();
      const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k], d = [[1, 1], [1, -1], [-1, -1], [-1, 1]][(k + 1) % 4];
      steel.push(member(c[0] * 2.2, Ht + 1.1, c[1] * 2.2, d[0] * 2.2, Ht + 1.1, d[1] * 2.2, 0.05));
      steel.push(put(new THREE.BoxGeometry(0.05, 1.1, 0.05), c[0] * 2.2, Ht + 0.55, c[1] * 2.2));
    }
    white.push(put(boxM(4, 2.8, 3, 1), 4.5, 1.4, 0));
    dark.push(put(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 12), 0, Ht + 0.7, 0));   // the pedestal / rotary joint
    yield* apart([steel, dark, white]);
    yield* merged(g, steel, P.steelMat(0xc9cdd0), { cast: true });
    yield* merged(g, dark, cmat(0x3a3f45), { cast: true });
    yield* merged(g, white, P.plasterMat(0xe8e6e0), { cast: true });
    // the antenna (its own mesh: it turns)
    const ant = new THREE.Group();
    ant.position.set(0, Ht + 1.3, 0);
    const refl = [];
    { yield* rest();
      // a doubly curved reflector: 5.8 m wide, 2.2 m tall, a section of a cylinder bent back
      const q = new THREE.PlaneGeometry(5.8, 2.2, 16, 6);
      const p = q.attributes.position;
      for (let i = 0; i < p.count; i++) { yield* rest();
        const x = p.getX(i), y = p.getY(i);
        p.setZ(i, -(x * x) / 14 - (y * y) / 6);
        p.setY(i, y + 1.1);
      }
      q.computeVertexNormals();
      refl.push(q);
      refl.push(member(0, 0, 0, 0, 1.1, 1.8, 0.1));             // feed horn arm
      refl.push(put(new THREE.BoxGeometry(0.5, 0.4, 0.4), 0, 1.15, 1.9));
      refl.push(member(-2.5, 0, -0.4, 2.5, 0, -0.4, 0.12));     // back truss
    }
    yield* merged(ant, refl, new THREE.MeshLambertMaterial({ color: 0x80858a, side: THREE.DoubleSide }), { cast: true });
    ant.children.forEach(function (c) { c.matrixAutoUpdate = true; });
    ant.userData.dynamic = true;
    g.add(ant);
    P.animate(root || g, function (dt) { ant.rotation.y += dt * Math.PI / 2; });   // 15 rpm
    return { group: g, cols: [[0, 0, b0 * 2, b0 * 2, 0, 0, Ht], [4.5, 0, 4, 3, 0, 0, 2.8]] };
  });

  /* RADOME: a geodesic dome (icosahedral panels, visible seams) on a
     concrete drum tower — a weather radar. */
  P.radome = parts(function* (o, root) {
    const Ht = o.h || 16, R = o.r || 4.5;
    const g = new THREE.Group();
    g.name = "radome";
    const conc = [], dome = [], dark = [];
    conc.push(put(new THREE.CylinderGeometry(2.6, 3.0, Ht, 16), 0, Ht / 2, 0));
    dark.push(put(new THREE.CylinderGeometry(R * 0.9, 2.6, 1.0, 16), 0, Ht + 0.5, 0));
    let ico = new THREE.IcosahedronGeometry(R, 2);
    if (ico.index) ico = ico.toNonIndexed();
    // keep the upper 3/4 of the sphere: flatten anything below the equator band
    const p = ico.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -R * 0.45) p.setY(i, -R * 0.45);
    ico.computeVertexNormals();        // non-indexed: every panel keeps its own flat normal
    dome.push(put(ico, 0, Ht + 1.0 + R * 0.45, 0));
    for (let y = 3; y < Ht; y += 3) dark.push(put(new THREE.CylinderGeometry(2.62 + 0.4 * (1 - y / Ht), 2.62 + 0.4 * (1 - y / Ht), 0.06, 16, 1, true), 0, y, 0));
    dark.push(put(new THREE.BoxGeometry(0.9, 2.1, 0.1), 0, 1.05, 2.95));
    yield* apart([conc, dark, dome]);
    yield* merged(g, conc, P.concreteMat(0xd0ccc3), { cast: true });
    // (the collar has the drum's and the dome's haze: in the street's own it was gone at 500 m and the dome hung over the drum)
    const km = new THREE.MeshLambertMaterial({ color: 0x3a3f45 });
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(km, 0.10);
    yield* merged(g, dark, km, { cast: true });
    // faceted: the panels read because the icosahedron is flat-shaded
    const dm = new THREE.MeshLambertMaterial({ color: 0x8c8d8a });
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(dm, 0.10);
    yield* merged(g, dome, dm, { cast: true });
    const ob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), lamp(0xff3a2a, 0.25, 1.6, root));
    ob.position.set(0, Ht + 1.0 + R * 1.45 + 0.1, 0);
    g.add(ob);
    return { group: g, cols: [[0, 0, 6, 6, 0, 0, Ht + R * 1.9]] };
  });

  /* ILS LOCALIZER: a row of log-periodic dipole antennas on a ground frame,
     square to the runway, beyond its stop end; an equipment shelter off to
     one side. Local +z = toward the runway. */
  P.localizer = parts(function* (o) {
    const Wd = o.w || 36, n = o.n || 16;
    const g = new THREE.Group();
    g.name = "ils-localizer";
    const steel = [], dark = [], white = [];
    steel.push(put(new THREE.BoxGeometry(Wd, 0.15, 0.15), 0, 2.0, 0));
    steel.push(put(new THREE.BoxGeometry(Wd, 0.1, 0.1), 0, 0.6, 0));
    for (let i = 0; i < n; i++) { yield* rest();
      const x = -Wd / 2 + (i + 0.5) * Wd / n;
      steel.push(put(new THREE.BoxGeometry(0.1, 2.6, 0.1), x, 1.3, 0));
      // the dipole boom and its elements, shortest at the front
      steel.push(put(new THREE.BoxGeometry(0.05, 0.05, 1.8), x, 2.4, 0.9));
      for (let k = 0; k < 6; k++) { yield* rest();
        const L = 1.4 - k * 0.18;
        white.push(put(new THREE.BoxGeometry(0.03, L, 0.03), x, 2.4, 0.2 + k * 0.3));
      }
    }
    for (const sg of [-1, 1]) dark.push(put(boxM(Wd * 0.02 + 0.6, 0.3, 1.2, 1), sg * Wd / 2, 0.15, 0));
    // monitor antennas out front and the shelter
    for (const sg of [-1, 1]) steel.push(put(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 6), sg * 4, 1.25, 60));
    white.push(put(boxM(3.2, 2.7, 2.4, 1), Wd / 2 + 9, 1.35, -3));
    yield* apart([steel, dark, white]);
    yield* merged(g, steel, P.steelMat(0xc3c8cc), { cast: true });
    yield* merged(g, dark, P.concreteMat(0xb9b5ad), {});
    yield* merged(g, white, P.plasterMat(0xeae8e2), { cast: true });
    return { group: g, cols: [[Wd / 2 + 9, -3, 3.2, 2.4, 0, 0, 2.7]] };
  });
  /* ILS GLIDESLOPE: a 16 m mast with three antennas stacked on its
     runway face, a lattice back, and the equipment shelter. */
  P.glideslope = parts(function* () {
    const g = new THREE.Group();
    g.name = "ils-glideslope";
    const steel = [], white = [];
    const Hm = 16;
    for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) steel.push(put(new THREE.BoxGeometry(0.08, Hm, 0.08), sx, Hm / 2, sz));
    for (let y = 1; y < Hm; y += 1.6) { yield* rest();
      steel.push(member(-0.5, y, 0.5, 0.5, y + 1.6, 0.5, 0.04));
      steel.push(member(-0.5, y, -0.5, -0.5, y + 1.6, 0.5, 0.04));
    }
    for (const y of [4.5, 9.0, 13.5]) white.push(put(boxM(1.3, 0.9, 0.5, 1), 0, y, 0.9));
    white.push(put(boxM(3.2, 2.7, 2.4, 1), 4, 1.35, 0));
    yield* apart([steel, white]);
    yield* merged(g, steel, P.steelMat(0xc3c8cc), { cast: true });
    yield* merged(g, white, P.plasterMat(0xeae8e2), { cast: true });
    const ob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), lamp(0xff3a2a, 0.25, 1.6, g));
    ob.position.set(0, Hm + 0.15, 0);
    g.add(ob);
    return { group: g, cols: [[0, 0, 1.2, 1.2, 0, 0, Hm], [4, 0, 3.2, 2.4, 0, 0, 2.7]] };
  });

  /* WINDSOCK: a lighted, hinged mast; the fabric sock (orange / white
     bands) hangs from a swivel ring and droops in light air. */
  let _sockTex = null;
  P.windsock = parts(function* (parent, x, z, yaw, root) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw || 0;
    const steel = [], lit = [];
    steel.push(put(new THREE.CylinderGeometry(0.07, 0.1, 6.0, 8), 0, 3.0, 0));
    steel.push(put(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10), 0, 0.06, 0));
    steel.push(put(new THREE.BoxGeometry(0.4, 0.3, 0.2), 0, 2.4, 0));             // the tilt hinge
    steel.push(put(new THREE.TorusGeometry(0.42, 0.025, 5, 16), 0.1, 5.9, 0, Math.PI / 2));
    steel.push(member(0, 5.9, 0, 0.1, 5.9, 0, 0.04));
    // four floodlights on arms at the top, pointing at the sock
    for (let k = 0; k < 4; k++) { yield* rest();
      const a = k * Math.PI / 2;
      steel.push(member(0, 5.3, 0, Math.cos(a) * 0.5, 5.3, Math.sin(a) * 0.5, 0.03));
      lit.push(put(new THREE.BoxGeometry(0.14, 0.1, 0.14), Math.cos(a) * 0.5, 5.36, Math.sin(a) * 0.5));
    }
    yield* apart([steel, lit]);
    yield* merged(g, steel, cmat(0xdcdfe2), { cast: true });
    yield* merged(g, lit, lamp(0xfff1d2, 0.1, 1.6, root || parent), {});
    if (!_sockTex) {
      const c = document.createElement("canvas");
      c.width = 8; c.height = 64;
      const x2 = c.getContext("2d");
      for (let i = 0; i < 5; i++) { x2.fillStyle = i % 2 ? "#f1efe8" : "#e8631f"; x2.fillRect(0, i * 64 / 5, 8, 64 / 5 + 1); }
      _sockTex = new THREE.CanvasTexture(c);
      if (THREE.SRGBColorSpace) _sockTex.colorSpace = THREE.SRGBColorSpace;
    }
    const sm = once("windsock", function () { return new THREE.MeshLambertMaterial({ map: _sockTex, side: THREE.DoubleSide }); });
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.18, 3.4, 12, 1, true), sm);
    sock.rotation.z = Math.PI / 2 - 0.22;
    sock.position.set(0.1 + 1.66, 5.9 - 0.37, 0);
    sock.castShadow = true;
    g.add(sock);
    parent.add(g);
    return g;
  });

  /* CHAIN-LINK FENCE (unified solid + knock-downable perimeter/airside fence).
     Shared by Halloran Field, Cape Harbor Regional, and Fort Brandt Military Base.
     Each run is segmented into ~3.2 m bays drawn with 3 InstancedMeshes (posts
     with 45 deg barbed-wire outriggers, top/bottom rails + barbed strands, and
     diamond chain-link fabric) so an entire base or airport perimeter costs 3
     draw calls. Every intact bay owns one exact oriented world collider; cars,
     tanks, rolling aircraft, and blasts knock individual bays flat onto the
     ground (removing their standing colliders so vehicles and people go right
     over them), while standing bays block walking and gentle bumps. */
  let _chainTex = null;
  function chainTex() {
    if (_chainTex) return _chainTex;
    _chainTex = canvasTex(128, 128, function (x) {
      x.clearRect(0, 0, 128, 128);
      x.strokeStyle = "rgba(255,255,255,1)"; x.lineWidth = 2.4;
      const n = 8, s = 128 / n;
      for (let i = -n; i <= n * 2; i++) {
        x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s + 128, 128); x.stroke();
        x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s - 128, 128); x.stroke();
      }
    });
    return _chainTex;
  }

  const _fenceGroups = [];   // live fence groups (distance cull + rebuild prune)
  const _fencePanels = [];   // all knock-downable panels in live groups
  const _fenceAnim = [];     // panels/posts currently tipping down
  const _fDummy = new THREE.Object3D();
  _fDummy.rotation.order = "YXZ";
  const _fVec = new THREE.Vector3();
  const _fEx = new THREE.Vector3();
  const _fEz = new THREE.Vector3();
  const _fPos = new THREE.Vector3();
  let _fCullT = 0;
  let _fSfxT = 0;
  let _fenceHooksReady = false;

  function _pruneDetachedFences() {
    let dropped = false;
    for (let i = _fenceGroups.length - 1; i >= 0; i--) {
      const fg = _fenceGroups[i];
      if (!fg.grp || !fg.grp.parent) {
        fg.dead = true;
        _fenceGroups.splice(i, 1);
        dropped = true;
      }
    }
    if (dropped) {
      for (let i = _fencePanels.length - 1; i >= 0; i--) {
        if (_fencePanels[i].fg.dead) _fencePanels.splice(i, 1);
      }
      for (let i = _fenceAnim.length - 1; i >= 0; i--) {
        if (_fenceAnim[i].fg.dead) _fenceAnim.splice(i, 1);
      }
    }
  }

  function _writePanelMatrix(p, tilt, slide, yawOff) {
    const fg = p.fg;
    const fs = p.fallSign || 1;
    const lift = slide > 1e-4 ? 0.045 : 0;
    _fDummy.position.set(p.lmx + p.lnx * fs * slide, p.baseY + lift, p.lmz + p.lnz * fs * slide);
    _fDummy.rotation.set(tilt, p.lyaw + (yawOff || 0), 0);
    _fDummy.scale.set(p.segL, 1, 1);
    _fDummy.updateMatrix();
    if (fg.railIM) { fg.railIM.setMatrixAt(p.bayIdx, _fDummy.matrix); fg.railIM.instanceMatrix.needsUpdate = true; }
    if (fg.fabricIM) { fg.fabricIM.setMatrixAt(p.bayIdx, _fDummy.matrix); fg.fabricIM.instanceMatrix.needsUpdate = true; }
  }

  function _writePostMatrix(post, tilt, slide, yawOff) {
    const fg = post.fg;
    const fs = post.fallSign || 1;
    const lift = slide > 1e-4 ? 0.045 : 0;
    _fDummy.position.set(post.lx + post.lnx * fs * slide, post.baseY + lift, post.lz + post.lnz * fs * slide);
    _fDummy.rotation.set(tilt, post.lyaw + (yawOff || 0), 0);
    _fDummy.scale.set(1, 1, 1);
    _fDummy.updateMatrix();
    if (fg.postIM) { fg.postIM.setMatrixAt(post.idx, _fDummy.matrix); fg.postIM.instanceMatrix.needsUpdate = true; }
  }

  function _removePanelCol(p) {
    if (!p.col || !p.colActive) return;
    p.colActive = false;
    if (CBZ.colliderRemove) {
      CBZ.colliderRemove(p.col);
    } else if (CBZ.colliders) {
      const idx = CBZ.colliders.indexOf(p.col);
      if (idx >= 0) CBZ.colliders.splice(idx, 1);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  }

  function _restorePanelCol(p) {
    if (!p.col || p.colActive) return;
    p.colActive = true;
    if (CBZ.colliderAdd) {
      CBZ.colliderAdd(p.col);
    } else if (CBZ.colliders) {
      if (CBZ.colliders.indexOf(p.col) < 0) CBZ.colliders.push(p.col);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  }

  function _ensureFenceHooks() {
    if (_fenceHooksReady) return;
    _fenceHooksReady = true;
    if (CBZ.onAlways) {
      // 1) Distance cull for all fence groups (4 Hz)
      CBZ.onAlways(7.8, function () {
        if (!_fenceGroups.length || !CBZ.camera) return;
        const now = performance.now();
        if (now - _fCullT < 250) return;
        _fCullT = now;
        const cp = CBZ.camera.position;
        for (let i = _fenceGroups.length - 1; i >= 0; i--) {
          const fg = _fenceGroups[i];
          if (!fg.grp || !fg.grp.parent) { fg.dead = true; _fenceGroups.splice(i, 1); continue; }
          _fVec.set(fg.lcx, 1.5, fg.lcz).applyMatrix4(fg.grp.parent.matrixWorld);
          const dx = _fVec.x - cp.x, dy = _fVec.y - cp.y, dz = _fVec.z - cp.z;
          const lim = (cp.y > 140 ? 900 : 520) + fg.fr;
          const vis = (dx * dx + dy * dy + dz * dz) <= lim * lim;
          if (fg.grp.visible !== vis) fg.grp.visible = vis;
        }
      });
      // 2) Knock-down fall animation (idles to O(1) length check when quiet)
      CBZ.onAlways(7.85, function (dt) {
        if (!_fenceAnim.length) return;
        const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
        for (let i = _fenceAnim.length - 1; i >= 0; i--) {
          const a = _fenceAnim[i];
          if (a.fg.dead) { _fenceAnim.splice(i, 1); continue; }
          a.t += step;
          const u = Math.min(1, a.t / a.dur);
          // Fast hinge-slam flat onto the ground with a subtle bounce settle
          const e = u < 0.82
            ? (1 - Math.pow(1 - u / 0.82, 2.2))
            : (1 - Math.sin(((u - 0.82) / 0.18) * Math.PI) * 0.045);
          const tilt = a.targetTilt * e;
          const slide = a.slide * Math.min(1, u * 1.15);
          const yOff = a.yawJitter * e;
          if (a.isPost) _writePostMatrix(a, tilt, slide, yOff);
          else _writePanelMatrix(a, tilt, slide, yOff);
          if (u >= 1) {
            if (a.isPost) _writePostMatrix(a, a.targetTilt, a.slide, a.yawJitter);
            else _writePanelMatrix(a, a.targetTilt, a.slide, a.yawJitter);
            a.animating = false;
            _fenceAnim.splice(i, 1);
          }
        }
      });
    }
    // Stand knocked fences back up on a fresh city run alongside glass reset
    if (CBZ.cityGlassReset && !CBZ.cityGlassReset._fenceWrapped) {
      const origReset = CBZ.cityGlassReset;
      const wrapped = function () {
        const res = origReset.apply(this, arguments);
        if (CBZ.cityFenceReset) { try { CBZ.cityFenceReset(); } catch (e) {} }
        return res;
      };
      wrapped._fenceWrapped = true;
      CBZ.cityGlassReset = wrapped;
    }
  }

  function _playFenceSfx(p, opts) {
    if (!CBZ.sfx) return;
    const now = performance.now();
    if (now - _fSfxT < 90) return;
    const P0 = CBZ.player && CBZ.player.pos;
    let dist = null;
    if (P0) dist = Math.hypot(p.wx - P0.x, (p.wy + 1) - (P0.y || 0), p.wz - P0.z);
    if (!opts.directPlayer && dist != null && dist > 65) return;
    _fSfxT = now;
    const vol = dist == null ? 0.85 : Math.max(0.12, Math.min(1, 1 - Math.max(0, dist - 10) / 55));
    try { CBZ.sfx("armor_hit", dist == null ? { volume: vol } : { dist: dist, volume: vol }); } catch (e) {}
  }

  function _knockPost(post, fallSign, targetTilt, slide, dur, yawJitter) {
    if (!post || post.down) return;
    post.down = true;
    post.fallSign = fallSign;
    post.targetTilt = targetTilt;
    post.slide = slide * 0.85;
    post.dur = dur;
    post.yawJitter = yawJitter * 0.6;
    post.t = 0;
    if (!post.animating) {
      post.animating = true;
      _fenceAnim.push(post);
    }
  }

  // PUBLIC: knock down one fence panel (removes standing collider immediately
  // and hinges the panel flat onto the ground away from the impact direction).
  CBZ.cityKnockFencePanel = function (panel, opts) {
    if (!panel || panel.down || !panel.knockable || (panel.fg && panel.fg.dead)) return false;
    opts = opts || {};
    panel.down = true;
    _removePanelCol(panel);

    let dx = opts.dx, dz = opts.dz;
    if ((dx == null || dz == null || Math.hypot(dx, dz) < 1e-4) && opts.fromX != null && opts.fromZ != null) {
      dx = panel.wx - opts.fromX;
      dz = panel.wz - opts.fromZ;
    }
    const dot = (dx != null && dz != null) ? (dx * panel.wnx + dz * panel.wnz) : 1;
    const fallSign = dot >= 0 ? 1 : -1;
    panel.fallSign = fallSign;

    const jitter = hash01(panel.wx, panel.wz, 0xf3c3) - 0.5;
    const spd = Math.max(3, +opts.speed || 8);
    // ~84-86 deg flat onto the ground; positive tilts outward (+n), negative inward (-n)
    panel.targetTilt = fallSign * (1.47 + jitter * 0.04);
    panel.slide = Math.min(0.65, 0.18 + spd * 0.025);
    panel.yawJitter = jitter * 0.08;
    panel.dur = opts.instant ? 0.001 : Math.max(0.14, Math.min(0.36, 1.8 / Math.max(4.5, spd)));
    panel.t = 0;

    if (opts.instant) {
      _writePanelMatrix(panel, panel.targetTilt, panel.slide, panel.yawJitter);
    } else if (!panel.animating) {
      panel.animating = true;
      _fenceAnim.push(panel);
    }

    // Any bounding post whose attached bays are all down falls with this panel
    const posts = [panel.postA, panel.postB];
    for (let i = 0; i < posts.length; i++) {
      const post = posts[i];
      if (!post || post.down) continue;
      let allDown = true;
      for (let k = 0; k < post.bays.length; k++) {
        if (!post.bays[k].down) { allDown = false; break; }
      }
      if (allDown) {
        if (opts.instant) {
          post.down = true; post.fallSign = fallSign; post.targetTilt = panel.targetTilt;
          post.slide = panel.slide * 0.85; post.yawJitter = panel.yawJitter * 0.6;
          _writePostMatrix(post, post.targetTilt, post.slide, post.yawJitter);
        } else {
          _knockPost(post, fallSign, panel.targetTilt, panel.slide, panel.dur, panel.yawJitter);
        }
      }
    }

    _playFenceSfx(panel, opts);
    if (CBZ.cityDriftDust) {
      try { CBZ.cityDriftDust(panel.wx, panel.wy + 0.35, panel.wz, { amt: 0.75 }); } catch (e) {}
    }
    return true;
  };

  // PUBLIC: blast knockdown for grenades, RPGs, tank shells, C4, airstrikes
  CBZ.cityFenceBlast = function (x, y, z, R, power, opts) {
    if (!(R > 0) || !isFinite(x) || !isFinite(z) || !_fencePanels.length) return 0;
    power = power > 0 ? power : 1;
    y = isFinite(y) ? y : 0.8;
    let knocked = 0;
    for (let i = 0; i < _fencePanels.length; i++) {
      const p = _fencePanels[i];
      if (p.down || !p.knockable || p.fg.dead || !p.fg.grp.parent) continue;
      const reach = R + p.segL * 0.5;
      const dx = p.wx - x, dz = p.wz - z;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const dy = Math.max(0, p.wy - y, y - (p.wy + p.h));
      const d = Math.hypot(dx, dz, dy);
      if (d >= reach) continue;
      const f = power * (1 - d / reach);
      if (f < 0.32) continue;
      if (CBZ.cityKnockFencePanel(p, {
        dx: dx, dz: dz, fromX: x, fromZ: z,
        speed: 10 + f * 7, power: f, byBlast: true,
        directPlayer: !!(opts && opts.byPlayer),
      })) knocked++;
    }
    return knocked;
  };

  // PUBLIC: stand every knocked-down fence back up (new run / debug reset)
  CBZ.cityFenceReset = function () {
    _pruneDetachedFences();
    _fenceAnim.length = 0;
    for (let i = 0; i < _fencePanels.length; i++) {
      const p = _fencePanels[i];
      if (!p.down) continue;
      p.down = false; p.animating = false; p.t = 0;
      _writePanelMatrix(p, 0, 0, 0);
      _restorePanelCol(p);
    }
    for (let i = 0; i < _fenceGroups.length; i++) {
      const posts = _fenceGroups[i].posts;
      for (let k = 0; k < posts.length; k++) {
        const post = posts[k];
        if (!post.down) continue;
        post.down = false; post.animating = false; post.t = 0;
        _writePostMatrix(post, 0, 0, 0);
      }
    }
  };

  // PUBLIC: diagnostic summary + panel list for automated checks & visual audits
  CBZ.cityFenceAudit = function () {
    _pruneDetachedFences();
    const byId = {};
    let total = 0, standing = 0, knocked = 0, withCol = 0;
    for (let i = 0; i < _fencePanels.length; i++) {
      const p = _fencePanels[i];
      if (p.fg.dead || !p.fg.grp.parent) continue;
      total++;
      if (p.down) knocked++; else standing++;
      if (p.colActive) withCol++;
      const k = p.id || "fence";
      const row = byId[k] || (byId[k] = { total: 0, standing: 0, knocked: 0, withCol: 0 });
      row.total++;
      if (p.down) row.knocked++; else row.standing++;
      if (p.colActive) row.withCol++;
    }
    return { total: total, standing: standing, knocked: knocked, withCol: withCol, byId: byId, panels: _fencePanels };
  };

  P.fence = parts(function* (parent, runs, opts) {
    opts = opts || {};
    _pruneDetachedFences();
    _ensureFenceHooks();
    const H = opts.height || 2.4, STEP = opts.step || 3.2, TILE = 0.48;
    const baseY = opts.baseY || 0;
    const barbed = opts.barbed !== false;
    const makeSolid = opts.solid !== false;
    const knockable = opts.knockable !== false;
    const tagId = opts.id || opts.name || "airfield-fence";
    const cx = opts.center ? opts.center.x : 0, cz = opts.center ? opts.center.z : 0;

    // Extract parent's exact world transform (supports identity city root AND
    // translated/rotated airfield groups like Cape Harbor Regional).
    // (his own line of ancestors only: updateMatrixWorld(true) from the parent's
    // parent walked every mesh of the whole city, twice, for each fence)
    if (parent) parent.updateWorldMatrix(true, false);
    const mw = parent ? parent.matrixWorld : null;
    if (mw) {
      _fPos.setFromMatrixPosition(mw);
      _fEx.set(1, 0, 0).transformDirection(mw);
      _fEz.set(0, 0, 1).transformDirection(mw);
    } else {
      _fPos.set(0, 0, 0); _fEx.set(1, 0, 0); _fEz.set(0, 0, 1);
    }
    const ox = _fPos.x, oy = _fPos.y, oz = _fPos.z;
    const exx = _fEx.x, exz = _fEx.z, ezx = _fEz.x, ezz = _fEz.z;
    const toWorld = function (lx, lz) { return { x: ox + lx * exx + lz * ezx, z: oz + lx * exz + lz * ezz }; };
    const toLocal = function (wx, wz) {
      const dx = wx - ox, dz = wz - oz;
      return { x: dx * exx + dz * exz, z: dx * ezx + dz * ezz };
    };

    // Optional road-gap splitting (world space) so no panel or post stands in a carriageway
    const cleanRuns = [];
    for (let ri = 0; ri < runs.length; ri++) { yield* rest();
      const r = runs[ri];
      if (!r || r.length < 4) continue;
      if (opts.roadGap && CBZ.roadGapRun) {
        const w0 = toWorld(r[0], r[1]), w1 = toWorld(r[2], r[3]);
        const pieces = CBZ.roadGapRun(w0.x, w0.z, w1.x, w1.z, { id: tagId, thick: 0.4, skip: opts.roadGapSkip });
        for (let k = 0; k < pieces.length; k++) { yield* rest();
          const s = pieces[k];
          const l0 = toLocal(s.x0, s.z0), l1 = toLocal(s.x1, s.z1);
          cleanRuns.push([l0.x, l0.z, l1.x, l1.z]);
        }
      } else {
        cleanRuns.push(r);
      }
    }

    // Build modular unit geometries for this height H (3 draw calls total!)
    const postParts = [
      put(new THREE.CylinderGeometry(0.036, 0.036, H, 6, 1, true), 0, H / 2, 0),
      put(new THREE.CylinderGeometry(0.042, 0.042, 0.05, 6), 0, H + 0.02, 0),
    ];
    if (barbed) postParts.push(member(0, H - 0.02, 0, 0, H + 0.42, 0.40, 0.036, 0.036));
    const postG = mergeGeos(postParts);

    const railParts = [
      tube(-0.5, H - 0.05, 0, 0.5, H - 0.05, 0, 0.028, 6),
      tube(-0.5, H * 0.52, 0, 0.5, H * 0.52, 0, 0.009, 4),
      tube(-0.5, 0.08, 0, 0.5, 0.08, 0, 0.013, 4),
    ];
    if (barbed) {
      for (let s = 1; s <= 3; s++) { yield* rest();
        const o = 0.12 * s, y = H - 0.02 + o * 1.05;
        railParts.push(tube(-0.5, y, o, 0.5, y, o, 0.009, 3));
      }
    }
    const railG = mergeGeos(railParts);

    const fabH = Math.max(0.4, H - 0.12);
    const fabricG = new THREE.PlaneGeometry(1.0, fabH);
    uvScale(fabricG, STEP / TILE, fabH / TILE);
    fabricG.translate(0, fabH * 0.5 + 0.08, 0);

    const grp = new THREE.Group();
    grp.name = opts.name || "airfield-fence";
    grp.userData.drawDist = 650;
    grp.userData.dynamic = true;
    grp.userData.noBatch = true;
    grp.userData.fenceGroup = true;

    const fg = { grp: grp, id: tagId, postIM: null, railIM: null, fabricIM: null, posts: [], panels: [], lcx: 0, lcz: 0, fr: 50, dead: false };
    const postRecs = fg.posts;
    const panelRecs = fg.panels;
    let fx0 = 1e9, fx1 = -1e9, fz0 = 1e9, fz1 = -1e9;

    for (let ri = 0; ri < cleanRuns.length; ri++) { yield* rest();
      const r = cleanRuns[ri];
      const x0 = r[0], z0 = r[1], x1 = r[2], z1 = r[3];
      const L = Math.hypot(x1 - x0, z1 - z0);
      if (L < 0.5) continue;
      const ux = (x1 - x0) / L, uz = (z1 - z0) / L;
      let nx = -uz, nz = ux;
      const rmx = (x0 + x1) * 0.5, rmz = (z0 + z1) * 0.5;
      if ((rmx - cx) * nx + (rmz - cz) * nz < 0) { nx = -nx; nz = -nz; }
      const lyaw = Math.atan2(nx, nz);
      const wnx = nx * exx + nz * ezx, wnz = nx * exz + nz * ezz;
      const wnl = Math.hypot(wnx, wnz) || 1;
      const wnxf = wnx / wnl, wnzf = wnz / wnl;
      const wyaw = Math.atan2(wnxf, wnzf);

      const n = Math.max(1, Math.round(L / STEP));
      const segL = L / n;
      const runPosts = new Array(n + 1);
      for (let i = 0; i <= n; i++) { yield* rest();
        const px = x0 + (x1 - x0) * i / n, pz = z0 + (z1 - z0) * i / n;
        if (px < fx0) fx0 = px; if (px > fx1) fx1 = px;
        if (pz < fz0) fz0 = pz; if (pz > fz1) fz1 = pz;
        const pr = {
          isPost: true, fg: fg, idx: postRecs.length,
          lx: px, lz: pz, baseY: baseY, lyaw: lyaw, lnx: nx, lnz: nz,
          bays: [], down: false, animating: false, t: 0, dur: 0.25, fallSign: 1, targetTilt: 0, slide: 0, yawJitter: 0,
        };
        postRecs.push(pr);
        runPosts[i] = pr;
      }

      for (let i = 0; i < n; i++) { yield* rest();
        const bx0 = x0 + (x1 - x0) * i / n, bz0 = z0 + (z1 - z0) * i / n;
        const bx1 = x0 + (x1 - x0) * (i + 1) / n, bz1 = z0 + (z1 - z0) * (i + 1) / n;
        const lmx = (bx0 + bx1) * 0.5, lmz = (bz0 + bz1) * 0.5;
        const wp = toWorld(lmx, lmz);
        const wBaseY = oy + baseY;
        const panel = {
          isPost: false, fg: fg, id: tagId, bayIdx: panelRecs.length,
          lmx: lmx, lmz: lmz, baseY: baseY, segL: segL, h: H, lyaw: lyaw, lnx: nx, lnz: nz,
          wx: wp.x, wy: wBaseY, wz: wp.z, wyaw: wyaw, wnx: wnxf, wnz: wnzf,
          postA: runPosts[i], postB: runPosts[i + 1],
          knockable: knockable, down: false, animating: false,
          t: 0, dur: 0.25, fallSign: 1, targetTilt: 0, slide: 0, yawJitter: 0,
          col: null, colActive: false,
        };
        runPosts[i].bays.push(panel);
        runPosts[i + 1].bays.push(panel);

        if (makeSolid && CBZ.colliders) {
          const hw = segL * 0.5, hd = 0.16;
          let col;
          if (CBZ.orientedCollider) {
            col = CBZ.orientedCollider(wp.x, wp.z, hw, hd, wyaw, wBaseY, wBaseY + H);
          } else {
            const co = Math.abs(Math.cos(wyaw)), si = Math.abs(Math.sin(wyaw));
            const ex = hw * co + hd * si, ez = hw * si + hd * co;
            col = { minX: wp.x - ex, maxX: wp.x + ex, minZ: wp.z - ez, maxZ: wp.z + ez, y0: wBaseY, y1: wBaseY + H };
          }
          col.ref = null;
          col.isFence = true; if (barbed) col.wire = "barb";      // (it bites: city/walls.js snag)
          col.fencePanel = panel;
          col.noBreach = true;
          col.noStep = true;
          col.noCam = true;
          col._city = true;
          panel.col = col;
          panel.colActive = true;
          if (CBZ.colliderAdd) CBZ.colliderAdd(col);
          else CBZ.colliders.push(col);
        }

        panelRecs.push(panel);
        _fencePanels.push(panel);
      }
    }

    if (postRecs.length && postG) {
      const postIM = new THREE.InstancedMesh(postG, P.steelMat(0xa7adb2), postRecs.length);
      postIM.castShadow = false; postIM.receiveShadow = false; postIM.frustumCulled = false;
      postIM.name = "fence-posts";
      fg.postIM = postIM;
      for (let i = 0; i < postRecs.length; i++) _writePostMatrix(postRecs[i], 0, 0, 0);
      grp.add(postIM);
    }
    if (panelRecs.length && railG) {
      const railIM = new THREE.InstancedMesh(railG, cmat(0x6e757c), panelRecs.length);
      railIM.castShadow = false; railIM.receiveShadow = false; railIM.frustumCulled = false;
      railIM.name = "fence-rails";
      fg.railIM = railIM;
      grp.add(railIM);
    }
    if (panelRecs.length && fabricG) {
      const fm = once("chainlink", function () {
        return new THREE.MeshLambertMaterial({ color: 0xbec5ca, map: chainTex(), transparent: true, alphaTest: 0.06, depthWrite: false, side: THREE.DoubleSide });
      });
      const fabricIM = new THREE.InstancedMesh(fabricG, fm, panelRecs.length);
      fabricIM.castShadow = false; fabricIM.receiveShadow = false; fabricIM.frustumCulled = false;
      fabricIM.name = "chain-link";
      fg.fabricIM = fabricIM;
      grp.add(fabricIM);
    }
    for (let i = 0; i < panelRecs.length; i++) _writePanelMatrix(panelRecs[i], 0, 0, 0);

    if (parent) parent.add(grp);
    if (fx1 >= fx0) {
      fg.lcx = (fx0 + fx1) * 0.5;
      fg.lcz = (fz0 + fz1) * 0.5;
      fg.fr = Math.hypot(fx1 - fx0, fz1 - fz0) * 0.5 + 10;
      _fenceGroups.push(fg);
    }
    grp.userData.fencePanels = panelRecs;
    return grp;
  });

  /* TRAFFIC CONES + WHEEL CHOCKS: instanced. */
  P.cones = function (parent, pts) {
    if (!pts.length) return null;
    const im = instanceAt(CBZ.propModel("cone"), CBZ.propMaterial(), pts.map(function (p) { return [p[0], p[1], "w", 0.05, p[0] * 1.7 + p[1]]; }), 0.05);
    parent.add(im);
    return [im];
  };
  P.chocks = function (parent, pts) {
    if (!pts.length) return null;
    const g0 = prism([[-0.25, 0], [0.25, 0], [0.12, 0.2], [-0.12, 0.2]], 0.5);
    g0.translate(0, 0, -0.25);
    const im = instanceAt(g0, cmat(0xe0b020), pts.map(function (p) { return [p[0], p[1], "w", 0.03, p[2] || 0]; }), 0.03);
    parent.add(im);
    return im;
  };
  /* GROUND POWER UNIT: a towable 90 kVA set with its cable reel. */
  P.gpus = function (parent, pts) {
    if (!pts.length) return null;
    const geo = mergeGeos([
      put(boxM(2.4, 1.3, 1.4, 1), 0, 1.05, 0),
      put(new THREE.BoxGeometry(2.5, 0.12, 1.5), 0, 1.76, 0),
      put(new THREE.BoxGeometry(1.2, 0.08, 0.1), 1.8, 0.45, 0),
    ]);
    const wg = [];
    for (const wx of [-0.8, 0.8]) for (const wz of [-0.72, 0.72]) wg.push(put(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10), wx, 0.28, wz, 0, Math.PI / 2));
    const list = pts.map(function (p) { return [p[0], p[1], "w", 0, p[2] || 0]; });
    parent.add(instanceAt(geo, cmat(0xe7e9eb), list, 0));
    parent.add(instanceAt(mergeGeos(wg), cmat(0x17191c), list, 0));
    return true;
  };

  /* ==============================================================
     THE TERMINAL — a building you walk through, drawn to a real one.

     Section, landside (+z) to airside (-z):
       kerb canopy  the roof runs on over the drop-off lane
       doors        automatic sliding glass door-sets in a full-height
                    curtain wall (1.5 m mullions, transoms every 3.3 m)
       the hall     check-in piers off the back wall on the departures
                    side, arrivals (car hire, a cafe, toilets) on the other
       back wall    staff and bags behind it: the baggage make-up hall,
                    and reclaim with its doorways into the hall
       security     a walled checkpoint in the core; the only way
                    airside is through one of its arches
       gates        TWO LEVELS: a stair (and the escalator bank) to the
                    gate floor, lounges at every bridge, the bridge
                    doors in the airside glazing, a stair down to
                    reclaim. ONE LEVEL: the lounge behind the back wall
                    with doors out to the apron.
     The roof is a long-span curved deck on steel tree columns, the
     soffit a lit ceiling. All in the field's local metres. This file
     draws the building; what stands inside it (P.fitTerminal) is
     city/airport_fitout.js.
     ============================================================== */
  // the pure plan (numbers only): the node check and ticketing both read it
  // the check-in pier's module, shared with city/airport_fitout.js: the first
  // desk's distance from the wall, the desk pitch, the head beyond the last
  // desk, and where the desk front stands off the pier's centreline
  P.CHECKIN = { first: 1.3, pitch: 2.4, head: 1.9, face: 2.35, positions: 4 };
  /* THE PLAN. One zoning for every terminal, west to east:
       departures   check-in piers that grow out of the BACK WALL (zb), the
                    baggage make-up hall behind that wall
       the core     the stair and escalators (two levels) and, over or
                    through it, the security checkpoint
       arrivals     reclaim behind the back wall, its doors into the hall,
                    car hire, a cafe, toilets
     Airside is the gate floor (two levels) or the strip behind the back wall
     east of the checkpoint (one level). */
  P.terminalPlan = function (T) {
    const x0 = T.x0, x1 = T.x1, z0 = T.z0, z1 = T.z1, D = z1 - z0, W = x1 - x0;
    const two = T.levels === 2;
    const mezzY = two ? (T.mezzY || 4.5) : 0;
    const zm = two ? z0 + Math.min(D * 0.45, T.mezzD || 22) : z0;    // the gate floor's landside edge
    const CK = P.CHECKIN;
    // the back wall: under the gate floor's edge, or across a one-level building
    const zb = two ? zm - 0.45 : z0 + Math.max(13.5, D * 0.36);
    const coreX = T.stairX != null ? T.stairX : x0 + W * 0.5;
    const core = { x0: coreX - 13, x1: coreX + 13 };
    // check-in: piers on a 24 m pitch (clear of the roof's tree columns), self-service kiosks by the core
    const dep = { x0: x0 + 8, x1: core.x0 - 1 };
    const nPos = CK.positions, islL = CK.first + (nPos - 1) * CK.pitch + CK.head;
    const isl = [];
    for (let i = 0; i < Math.max(1, T.islands || 2); i++) {
      const x = dep.x0 + 14 + 24 * i + (T.islandShift || 0);
      if (i && x + 6 > core.x0 - 14) break;
      isl.push({ x: x, z0: zb + 0.15, z1: zb + 0.15 + islL, positions: nPos });
    }
    // the ticket desk the airline sells from: pier 0, the west face, the desk nearest the hall
    const d0 = isl[0];
    const desk = { lx: d0.x - CK.face - 0.95, lz: d0.z0 + CK.first + (nPos - 1) * CK.pitch, face: Math.PI / 2 };
    const mu = { x0: x0 + 0.4, x1: core.x0 - 0.5, z0: z0 + 0.3, z1: zb };
    // security: a walled block in the core. Two levels: on the gate floor, in
    // at the stair head, out sideways by the apron glass. One level: through
    // the back wall.
    const secY = two ? mezzY + 0.06 : 0;
    const zLine = two ? z0 + (zm - z0) * 0.49 : zb;
    const nLanes = W >= 150 ? 4 : 3;
    const secLanes = [];
    for (let i = 0; i < nLanes; i++) secLanes.push(coreX + (i - (nLanes - 1) / 2) * 5);
    const sec = { x0: core.x0, x1: core.x1, y: secY, zIn: two ? zm - 0.3 : zb + 9, zLine: zLine, zOut: z0 + 5.4, lanes: secLanes };
    // the stair to the gate floor (two levels): climbs toward airside, lands on the gate floor edge
    const stair = two ? { x: coreX, w: 3.2, going: 0.3, rise: mezzY / Math.ceil(mezzY / 0.3), n: Math.ceil(mezzY / 0.3), zTop: zm } : null;
    // arrivals
    let arr, carousels, lounge, gateDoors = null, airSolid, airCafe = null, wc;
    if (two) {
      const zw = z0 + 7.15;                            // the wall the bags come through
      const zc = (zw + zb) / 2 + 0.5;
      arr = {
        x0: core.x1 + 1, x1: x1 - 0.4, zw: zw,
        portals: [[core.x1 + 5, core.x1 + 15], [x1 - 31, x1 - 21]],
        // the stair down from the gate floor into reclaim
        stair: { x: x1 - 36, w: 3.2, zTop: z0 + 8.6, n: 15, going: 0.32, rise: mezzY / 15 },
      };
      carousels = [{ x: arr.x0 + 19.5, z: zc, l: 15, w: 4.6 }, { x: x1 - 23, z: zc, l: 15, w: 4.6 }];
      lounge = { x0: x0 + 0.5, x1: x1 - 0.5, z0: z0, z1: zm - 0.5 };
      airSolid = [[x0 + 0.6, x1 - 0.6]];
      airCafe = { x: x0 + Math.min(56, W * 0.32), z: zm - 1.2, w: 8 };
      wc = { x: coreX - 7.5, w: 9, d: 6 };
    } else {
      arr = { x0: x1 - 27, x1: x1 - 0.4, zw: null, portals: [[x1 - 20, x1 - 8]], stair: null, door: x1 - 23.5 };
      carousels = [{ x: x1 - 12.5, z: z0 + (zb - z0) * 0.53, l: 14, w: 4.4 }];
      lounge = { x0: core.x1 + 0.4, x1: arr.x0 - 0.4, z0: z0, z1: zb - 0.3 };
      gateDoors = [];
      for (let i = 0; i < 3; i++) gateDoors.push(lounge.x0 + (lounge.x1 - lounge.x0) * (i + 0.5) / 3);
      airSolid = [[mu.x0 - 0.2, mu.x1 + 0.3], [carousels[0].x - 4, carousels[0].x + 7]];
      wc = { x: core.x1 + 7, w: 9, d: 6 };
    }
    const span = mu.x1 - mu.x0;
    const muDoors = [mu.x0 + span * 0.3, mu.x0 + span * 0.72];
    const bdDoors = two ? [carousels[0].x - 4.5, carousels[1].x - 4.5] : [];
    const hall = {
      hireX: core.x1 + 21, cafeX: core.x1 + 34, cafeW: 9,
      boards: [coreX - 11, coreX + 16], boardZ: zb + 14.5, kioskX: core.x0 - 9,
    };
    // where the roof's tree columns stand: clear of the piers' heads
    const treeZ = two ? zm + (z1 - zm) * 0.5 : zb + islL + 1.6;
    return {
      x0: x0, x1: x1, z0: z0, z1: z1, W: W, D: D, two: two, mezzY: mezzY, zm: zm,
      zb: zb, core: core, dep: dep, mu: mu, muDoors: muDoors, bdDoors: bdDoors, sec: sec, arr: arr, carousels: carousels,
      lounge: lounge, gateDoors: gateDoors, airSolid: airSolid, airSolidH: two ? mezzY - 0.45 : 4.0, airCafe: airCafe, wc: wc, hall: hall, treeZ: treeZ,
      islands: isl, desk: desk, stair: stair,
      // (the names the rest of the game already reads)
      hall0: zb + 0.3, hall1: z1 - 6, secZ: zLine, secY: secY, secLanes: secLanes, reclaim: carousels[0], loungeZ1: lounge.z1,
    };
  };

  /* THE BOARD SAYS WHAT FLIES: the airline's own timetable (systems/airline.js), painted again every few seconds while
     somebody could read it. One picture a field. */
  function fidsTex(ap) {
    if (ap && ap._fids) return ap._fids;
    const W = 768, H = 300, tex = canvasTex(W, H, function (x) { x.fillStyle = "#07101a"; x.fillRect(0, 0, W, H); }, true);
    if (!ap || !CBZ.onUpdate) return tex;
    ap._fids = tex; let left = 0, said = null;
    const draw = function () {
      const A = CBZ.airline, L = A ? A.departures(ap).slice(0, 7) : [], rows = L.map(function (d) { return [A.clock(d.go), d.flight, d.to.city || d.to.name, d.gate.stand ? d.gate.stand.num : "", d.state]; }), key = rows.join("|");
      if (key === said) return; said = key;
      const x = tex.image.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#07101a"; x.fillRect(0, 0, W, H);
      x.textBaseline = "middle"; x.font = "700 25px Arial, sans-serif"; x.fillStyle = "#f5d24a"; x.fillText("DEPARTURES", 18, 24); x.font = "600 18px Arial, sans-serif"; x.fillText("GATE", 500, 26);
      rows.forEach(function (r, i) { const y = 64 + i * 34; if (i % 2 === 0) { x.fillStyle = "#0e1c2c"; x.fillRect(0, y - 17, W, 34); } x.font = "600 24px Arial, sans-serif"; x.fillStyle = "#f5d24a"; x.fillText(r[0], 18, y); x.fillStyle = "#b9c6d2"; x.fillText(r[1], 130, y); x.fillStyle = "#f1f4f7"; x.fillText(r[2], 240, y, 255); x.fillText(r[3], 512, y); x.fillStyle = r[4] === "Boarding" ? "#6be38c" : r[4] === "Closed" || r[4] === "Cancelled" ? "#ff8b6b" : "#f1f4f7"; x.fillText(r[4], 590, y); });
      if (!rows.length) { x.fillStyle = "#b9c6d2"; x.font = "600 24px Arial, sans-serif"; x.fillText("NO FLIGHTS TODAY", 18, 64); }
      tex.needsUpdate = true;
    };
    CBZ.onUpdate(41.72, function (dt) { if ((left -= dt) > 0) return; left = 2; const P = CBZ.player; if (!CBZ.game || CBZ.game.mode !== "city" || !P || !P.pos || Math.hypot(P.pos.x - ap.x, P.pos.z - ap.z) > 700) return; try { draw(); } catch (e) {} });
    return tex;
  }

  P.fidsTex = fidsTex;

  /* build the terminal into F. ctx: { F, root, solid(lx,lz,w,d,y0,y1),
     plat(lx,lz,w,d,top), door(lx,lz,w,nx,nz), seat(lx,y,lz,face,cushion),
     post(spec), name } */
  P.terminal = parts(function* (T, ctx) {
    const pl = P.terminalPlan(T);
    const F = ctx.F, root = ctx.root;
    const x0 = pl.x0, x1 = pl.x1, z0 = pl.z0, z1 = pl.z1, W = pl.W, D = pl.D, cx = (x0 + x1) / 2;
    const two = pl.two, MY = pl.mezzY, zm = pl.zm;
    const Ye = T.eave || (two ? 12.5 : 9.5), RISE = T.rise || (two ? 4.0 : 3.0), RT = 0.9;
    const rz0 = z0 - (T.airOver || 5), rz1 = z1 + (T.canopy || 9);
    const yTop = function (z) { const t = Math.max(0, Math.min(1, (z - rz0) / (rz1 - rz0))); return Ye + RISE * Math.sin(Math.PI * t); };
    const ySof = function (z) { return yTop(z) - RT; };
    const G = new THREE.Group();
    G.name = "terminal";
    F.add(G);
    const floorG = [], frame = [], glassG = [], clad = [], roofTop = [], soffit = [], dark = [], steel = [], lit = [], white = [];
    // ---- floor(s)
    floorG.push(put(boxM(W, 0.08, D, 2), cx, 0.04, (z0 + z1) / 2));
    ctx.plat(cx, (z0 + z1) / 2, W, D, 0.08);
    if (two) {
      // the slab, cut round the well of the stair down to reclaim
      const well = pl.arr && pl.arr.stair ? { x0: pl.arr.stair.x - pl.arr.stair.w / 2 - 0.15, x1: pl.arr.stair.x + pl.arr.stair.w / 2 + 0.15, z0: pl.arr.stair.zTop, z1: pl.arr.stair.zTop + pl.arr.stair.n * pl.arr.stair.going } : null;
      const fx0 = x0 + 0.3, fx1 = x1 - 0.3, fz0 = z0, fz1 = zm - 0.3;
      const slabs = well
        ? [[fx0, fx1, fz0, well.z0], [fx0, fx1, well.z1, fz1], [fx0, well.x0, well.z0, well.z1], [well.x1, fx1, well.z0, well.z1]]
        : [[fx0, fx1, fz0, fz1]];
      for (const r of slabs) { yield* rest();
        floorG.push(put(boxM(r[1] - r[0], 0.08, r[3] - r[2], 2), (r[0] + r[1]) / 2, MY + 0.02, (r[2] + r[3]) / 2));
        clad.push(put(boxM(r[1] - r[0], 0.4, r[3] - r[2], 1), (r[0] + r[1]) / 2, MY - 0.24, (r[2] + r[3]) / 2));
        ctx.plat((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, r[1] - r[0], r[3] - r[2], MY + 0.06);
      }
      // (the head of the stair: a hand's breadth of nothing lay between its last tread and the floor)
      floorG.push(put(boxM(pl.stair.w, 0.08, 0.34, 2), pl.stair.x, MY + 0.02, zm - 0.15)); ctx.plat(pl.stair.x, zm - 0.15, pl.stair.w, 0.34, MY + 0.06);
      // the slab edge: a steel fascia and a glass balustrade (gaps at stair head
      // and at the paired escalator bank at st.x + 7 on full two-level terminals)
      const st = pl.stair;
      const gapA = st.x - st.w / 2 - 0.2, gapB = st.x + st.w / 2 + 0.2;
      white.push(put(new THREE.BoxGeometry(W - 0.6, 0.45, 0.12), cx, MY - 0.2, zm - 0.3));
      const railSegs = W >= 80
        ? [[x0 + 0.3, gapA], [gapB, st.x + 7 - 1.85], [st.x + 7 + 1.85, x1 - 0.3]]
        : [[x0 + 0.3, gapA], [gapB, x1 - 0.3]];
      for (const seg of railSegs) { yield* rest();
        if (seg[1] - seg[0] < 0.2) continue;
        if (ctx.glass) {
          ctx.glass(G, (seg[0] + seg[1]) / 2, MY + 0.55, zm - 0.3, seg[1] - seg[0], 1.05, 0.05, { solid: true, maxBayW: 2.6 });
        } else {
          glassG.push(put(new THREE.BoxGeometry(seg[1] - seg[0], 1.05, 0.03), (seg[0] + seg[1]) / 2, MY + 0.55, zm - 0.3));
          ctx.solid((seg[0] + seg[1]) / 2, zm - 0.3, seg[1] - seg[0], 0.25, MY - 0.1, MY + 1.15);
        }
        steel.push(put(new THREE.BoxGeometry(seg[1] - seg[0], 0.06, 0.08), (seg[0] + seg[1]) / 2, MY + 1.1, zm - 0.3));
      }
      // soffit lights under the gate floor
      for (let x = x0 + 4; x < x1 - 2; x += 6) for (let z = z0 + 3; z < zm - 1; z += 6) { yield* rest();
        if (well && x > well.x0 - 0.6 && x < well.x1 + 0.6 && z > well.z0 - 0.6 && z < well.z1 + 0.6) continue;
        lit.push(put(new THREE.PlaneGeometry(1.0, 1.0), x, MY - 0.45, z, 0, Math.PI / 2));
      }
      // columns carrying the gate floor
      for (let x = x0 + 9; x < x1 - 4; x += 18) for (const z of [z0 + (zm - z0) * 0.5]) { yield* rest();
        steel.push(put(new THREE.CylinderGeometry(0.3, 0.3, MY - 0.44, 14), x, (MY - 0.44) / 2, z));
        ctx.solid(x, z, 0.6, 0.6, 0, MY - 0.4);
      }
    }
    // ---- the roof: a long-span curved deck, landside canopy, airside overhang
    { yield* rest();
      const RW = W + 6, rcx = cx;
      function vault(up) {
        const g = new THREE.PlaneGeometry(RW, rz1 - rz0, 1, 30);
        g.rotateX(up ? -Math.PI / 2 : Math.PI / 2);
        g.translate(rcx, 0, (rz0 + rz1) / 2);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, up ? yTop(p.getZ(i)) : ySof(p.getZ(i)));
        uvScale(g, RW, rz1 - rz0);
        g.computeVertexNormals();
        return g;
      }
      roofTop.push(vault(true));
      soffit.push(vault(false));
      for (const z of [rz0, rz1]) dark.push(put(new THREE.BoxGeometry(RW + 0.2, RT + 0.2, 0.3), rcx, yTop(z) - RT / 2, z));
      for (const sg of [-1, 1]) { yield* rest();
        const g = new THREE.PlaneGeometry(rz1 - rz0, 1, 30, 1);
        g.rotateY(sg * Math.PI / 2);
        g.translate(rcx + sg * RW / 2, 0, (rz0 + rz1) / 2);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) > 0 ? yTop(p.getZ(i)) + 0.05 : ySof(p.getZ(i)) - 0.1);
        g.computeVertexNormals();
        dark.push(g);
      }
      // downlights on a 4.5 m grid across the whole soffit
      for (let x = x0 - 1; x < x1 + 2; x += 4.5) for (let z = rz0 + 1.5; z < rz1 - 0.5; z += 4.5) { if (z < rz0 + 2) yield* rest();
        lit.push(put(new THREE.PlaneGeometry(0.42, 0.42), x, ySof(z) - 0.03, z, 0, Math.PI / 2));   // facing down
      }
      // rooflights: a strip of glazing along the crown
      const crown = (rz0 + rz1) / 2;
      glassG.push(put(new THREE.BoxGeometry(W - 8, 0.06, 3.0), cx, yTop(crown) + 0.04, crown));
      // roof plant (set back, screened)
      steel.push(put(boxM(10, 1.8, 5, 1), cx - W * 0.28, yTop(crown - 6) + 0.9, crown - 6));
      steel.push(put(boxM(7, 1.4, 4, 1), cx + W * 0.24, yTop(crown - 5) + 0.7, crown - 5));
      // TREE COLUMNS: a trunk to 2/3 height, four raking branches to the deck
      const rows = [pl.treeZ];
      for (let x = x0 + 12; x < x1 - 6; x += 24) for (const z of rows) { yield* rest();
        const yt = ySof(z) * 0.6;
        steel.push(put(new THREE.CylinderGeometry(0.34, 0.42, yt, 16), x, yt / 2, z));
        for (const bx of [-1, 1]) for (const bz of [-1, 1]) {
          const ex = x + bx * 4.5, ez = z + bz * 4.5;
          steel.push(tube(x, yt - 0.2, z, ex, ySof(ez) - 0.1, ez, 0.16, 8));
        }
        ctx.solid(x, z, 0.9, 0.9, 0, yt);
      }
      // the canopy's own columns at the kerb edge
      for (let x = x0 + 6; x < x1 - 2; x += 18) { yield* rest();
        const zc = rz1 - 1.2;
        steel.push(put(new THREE.CylinderGeometry(0.22, 0.26, ySof(zc), 12), x, ySof(zc) / 2, zc));
        ctx.solid(x, zc, 0.5, 0.5, 0, ySof(zc));
      }
    }
    // ---- facades
    const BAY = 1.5;
    function* curtain(z, out, gaps, yTopFn, yBase) {
      // gaps: [[xa, xb, y0, y1]] openings (door-sets) in this face
      const n = Math.round((W - 1.2) / BAY);
      for (let i = 0; i <= n; i++) { yield* rest();
        const x = x0 + 0.6 + i * ((W - 1.2) / n);
        const yt = yTopFn(z);
        let inGap = false;
        for (const g of gaps) if (x > g[0] + 0.05 && x < g[1] - 0.05 && g[2] <= yBase + 0.01) inGap = true;
        const y0 = inGap ? gaps.find(function (g) { return x > g[0] && x < g[1]; })[3] : yBase;
        frame.push(put(new THREE.BoxGeometry(0.09, yt - y0, 0.22), x, (yt + y0) / 2, z + out * 0.06));
      }
      for (let y = yBase + 3.3; y < yTopFn(z) - 0.5; y += 3.3) { yield* rest();
        // (a rail stops at an opening it would cross)
        const cut = gaps.filter(function (g) { return g[2] < y && y < g[3] - 0.01; }).sort(function (a, b) { return a[0] - b[0]; });
        let xa = x0 + 0.6;
        for (const g of cut.concat([[x1 - 0.6, x1 - 0.6]])) { yield* rest();
          if (g[0] - xa > 0.1) frame.push(put(new THREE.BoxGeometry(g[0] - xa, 0.1, 0.2), (xa + g[0]) / 2, y, z + out * 0.06));
          xa = Math.max(xa, g[1]);
        }
      }
      // REAL breakable Executive-grade curtain-wall glass panes between door gaps
      // and over door transoms — each pane owns its own breakable collider!
      yield* rest(); const xs = [x0 + 0.6];
      const gs = gaps.filter(function (g) { return g[2] <= yBase + 0.01; }).sort(function (a, b) { return a[0] - b[0]; });
      for (const g of gs) { xs.push(g[0], g[1]); }
      xs.push(x1 - 0.6);
      const yt = yTopFn(z);
      for (let i = 0; i < xs.length; i += 2) { yield* rest();
        const a = xs[i], b = xs[i + 1];
        if (b - a > 0.1) {
          if (ctx.glass) ctx.glass(G, (a + b) / 2, yBase + (yt - yBase) / 2, z, b - a, yt - yBase - 0.16, 0.06, { solid: true, maxBayW: 2.6, maxBayH: 3.3 });
          else glassG.push(put(new THREE.BoxGeometry(b - a, yt - yBase - 0.2, 0.03), (a + b) / 2, yBase + (yt - yBase) / 2, z));
        }
      }
      for (const g of gs) { yield* rest();
        // transom glass over a door-set
        if (yt - g[3] > 0.25) {
          if (ctx.glass) ctx.glass(G, (g[0] + g[1]) / 2, g[3] + (yt - g[3]) / 2, z, g[1] - g[0], yt - g[3] - 0.16, 0.06, { solid: true, maxBayW: 2.6, maxBayH: 3.3 });
          else glassG.push(put(new THREE.BoxGeometry(g[1] - g[0], yt - g[3] - 0.2, 0.03), (g[0] + g[1]) / 2, g[3] + (yt - g[3]) / 2, z));
        }
        dark.push(put(new THREE.BoxGeometry(g[1] - g[0] + 0.3, 0.3, 0.35), (g[0] + g[1]) / 2, g[3] + 0.15, z + out * 0.08));
      }
      {
        // the sill rail, broken at every opening that reaches the floor
        let xa = x0 + 0.6;
        for (const g of gs.concat([[x1 - 0.6, x1 - 0.6]])) { yield* rest();
          if (g[0] - xa > 0.1) frame.push(put(new THREE.BoxGeometry(g[0] - xa, 0.14, 0.24), (xa + g[0]) / 2, yBase + 0.07, z + out * 0.06));
          xa = Math.max(xa, g[1]);
        }
      }
    }
    // landside: door-sets at T.entrances (x centres), 4 m wide, 2.7 tall
    const ENT = (T.entrances && T.entrances.length) ? T.entrances : [cx - W * 0.3, cx, cx + W * 0.3];
    const DW = 4.0, DH = 2.7;
    const landGaps = ENT.map(function (x) { return [x - DW / 2, x + DW / 2, 0, DH]; });
    yield* curtain(z1, 1, landGaps, ySof, 0);
    // airside: two levels — the ground floor is glazed, the gate floor
    // glazed with the bridge doors; one level — ground doors to the apron
    const GD = (T.gateDoors || []).concat(pl.arr && pl.arr.door != null ? [pl.arr.door] : []);
    const airGround = GD.map(function (x) { return [x - 1.4, x + 1.4, 0, 2.6]; })
      .concat((pl.airSolid || []).map(function (r) { return [r[0], r[1], 0, pl.airSolidH]; }));
    const groundAllSolid = two && pl.airSolid && pl.airSolid.length === 1 && pl.airSolid[0][0] <= x0 + 1 && pl.airSolid[0][1] >= x1 - 1;
    const bridgeGaps = (T.bridges || []).map(function (b) { return [b.doorX - 1.2, b.doorX + 1.2, MY + 0.05, MY + 2.5]; });
    if (two) {
      if (!groundAllSolid) yield* curtain(z0, -1, airGround, function () { return MY - 0.45; }, 0);
      yield* curtain(z0, -1, bridgeGaps, ySof, MY + 0.05);
      // the gate floor's edge band: its top just under the floor's (it stood
      // 0.19 m proud, a kerb across every bridge door that nothing stood on)
      clad.push(put(boxM(W, 0.69, 0.3, 1), cx, MY - 0.305, z0));
      ctx.plat(cx, z0, W, 0.3, MY + 0.04);
    } else {
      yield* curtain(z0, -1, airGround, ySof, 0);
    }
    // Split the concrete at the ends of the glazed strip as well as
    // panel seams. No unbroken gable collider survives behind the glass.
    for (const x of [x0, x1]) { yield* rest();
      const mid = z0 + D / 2, n = Math.max(1, Math.round(D / 12));
      const panel = (a, b, lo, hi) => {
        clad.push(put(boxM(0.4, hi - lo, b - a - 0.015, 1), x, (lo + hi) / 2, (a + b) / 2));
        ctx.solid(x, (a + b) / 2, 0.4, b - a, lo, hi);
      };
      for (const sg of [-1, 1]) for (let i = 0; i < n; i++) {
        const span = (D / 2 - 1) / n, p = mid + sg * (1 + span * (i + 0.5));
        panel(p - span / 2, p + span / 2, 0, ySof(p));
      }
      const top = ySof(mid), gH = top - 1;
      panel(mid - 1, mid + 1, 0, 0.5);
      panel(mid - 1, mid + 1, top - 0.5, top);
      if (ctx.glass) ctx.glass(G, x, top / 2, mid, 2, gH, 0.06, { localYaw: Math.PI / 2, solid: true, maxBayW: 2.2, maxBayH: 3.3 });
      else glassG.push(put(new THREE.BoxGeometry(0.05, gH, 2), x, top / 2, mid));
    }
    // ---- wall colliders: when real breakable glass is active, the glass panes
    //      own the curtain-wall colliders (so breaking any airport pane opens a
    //      real hole you can walk, drive, or shoot straight through!). Only the
    //      corner structural piers, mezzanine spandrel, and opaque gables stay solid.
    function wallCols(z, gaps, y0, y1) {
      if (ctx.glass) {
        ctx.solid(x0 + 0.3, z, 0.6, 0.4, y0, y1);
        ctx.solid(x1 - 0.3, z, 0.6, 0.4, y0, y1);
        return;
      }
      const xs = [x0];
      const gs = gaps.slice().sort(function (a, b) { return a[0] - b[0]; });
      for (const g of gs) xs.push(g[0], g[1]);
      xs.push(x1);
      for (let i = 0; i < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.05) ctx.solid((xs[i] + xs[i + 1]) / 2, z, xs[i + 1] - xs[i], 0.4, y0, y1);
      for (const g of gs) if (g[3] < y1) ctx.solid((g[0] + g[1]) / 2, z, g[1] - g[0], 0.4, Math.max(y0, g[3]), y1);
    }
    const hiY = ySof(z1);
    wallCols(z1, landGaps, 0, hiY);
    if (two) {
      wallCols(z0, airGround, 0, MY);
      ctx.solid(cx, z0, W, 0.35, MY - 0.65, MY + 0.04);
      // gate floor band: openings at the bridge doors
      wallCols(z0, bridgeGaps.map(function (g) { return [g[0], g[1], MY, g[3]]; }), MY, ySof(z0));
    } else {
      wallCols(z0, airGround, 0, ySof(z0));
    }
    // ---- the automatic doors
    for (const x of ENT) ctx.door(x, z1, DW, 0, -1);
    for (const x of GD) ctx.door(x, z0, 2.8, 0, 1);

    // ---- THE STAIR to the gate floor (two levels): treads are platforms
    if (two) {
      const st = pl.stair;
      for (let k = 0; k < st.n; k++) { yield* rest();
        const y = (k + 1) * st.rise;
        const z = st.zTop + (st.n - k - 0.5) * st.going;
        clad.push(put(boxM(st.w, 0.12, st.going + 0.02, 1), st.x, y - 0.06, z));
        ctx.plat(st.x, z, st.w, st.going + 0.04, y);
      }
      // stringers + glass balustrades each side
      const zA = st.zTop + st.n * st.going, zB = st.zTop;
      for (const sg of [-1, 1]) { yield* rest();
        steel.push(member(st.x + sg * st.w / 2, 0, zA, st.x + sg * st.w / 2, MY, zB, 0.12, 0.35));
        glassG.push(member(st.x + sg * (st.w / 2 + 0.05), 0.55, zA, st.x + sg * (st.w / 2 + 0.05), MY + 0.55, zB, 0.03, 1.0));
        for (let k = 0; k < st.n; k += 2) { yield* rest();
          const z = st.zTop + (st.n - k - 0.5) * st.going, y = (k + 1) * st.rise;
          ctx.solid(st.x + sg * (st.w / 2 + 0.1), z, 0.2, st.going * 2 + 0.05, 0, y + 1.1);
        }
      }
    }
    // ---- THE GATES: where they are, their numbers lit on boards hung inside the glass
    const gates = (T.bridges && T.bridges.length) ? T.bridges.map(function (b) { return { x: b.doorX, num: b.num }; }) : (T.gateDoors || []).map(function (x, i) { return { x: x, num: (T.gateNums && T.gateNums[i]) || String(i + 1) }; });
    const seatY = two ? MY + 0.06 : 0.06;
    const signFaces = gates.map(function (gt) { return { x: gt.x, y: seatY + 4.5, z: z0 + 1.2, text: gt.num }; });
    if (signFaces.length) {
      const tex = canvasTex(64 * signFaces.length, 64, function (x, Wc, Hc) {
        for (let i = 0; i < signFaces.length; i++) {
          x.fillStyle = "#12151a"; x.fillRect(i * 64, 0, 64, 64);
          x.fillStyle = "#ffd451"; x.font = "700 44px Arial Narrow, Arial, sans-serif";
          x.textAlign = "center"; x.textBaseline = "middle";
          x.fillText(signFaces[i].text, i * 64 + 32, 34);
        }
      }, true);
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      const gs = [];
      for (let i = 0; i < signFaces.length; i++) { yield* rest();
        const f = signFaces[i];
        for (const side of [1, -1]) { yield* rest();
          const q = new THREE.PlaneGeometry(1.4, 1.4);
          const uv = q.attributes.uv;
          for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / signFaces.length);
          if (side < 0) q.rotateY(Math.PI);
          q.translate(f.x, f.y, f.z + side * 0.06);
          gs.push(q);
        }
        dark.push(put(new THREE.BoxGeometry(1.6, 1.6, 0.1), f.x, f.y, f.z));
        steel.push(put(new THREE.CylinderGeometry(0.015, 0.015, ySof(f.z) - f.y - 0.8, 4), f.x, (ySof(f.z) + f.y + 0.8) / 2, f.z));      // to the ceiling over the board, not over the glass wall
      }
      const sm = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex });
      P.glow(sm, 0.4, 1.0, root);
      yield* merged(G, gs, sm, {});
    }
    // ---- EVERYTHING THAT STANDS INSIDE: check-in, the baggage halls, reclaim,
    //      security, the lounges, the cafes, the toilets (city/airport_fitout.js)
    const posts = [];
    if (P.fitTerminal) {
      const fit = yield* P.fitTerminal.steps({ ap: ctx.ap, pl: pl, ctx: ctx, G: G, root: root, ySof: ySof, gates: gates });
      for (const q of fit.posts) posts.push(q);
    }
    // ---- the building's name on the landside fascia
    if (T.name) {
      const txt = String(T.name);
      const tex = canvasTex(1024, 96, function (x, Wc, Hc) {
        x.clearRect(0, 0, Wc, Hc);
        x.fillStyle = "#f4f6f8"; x.font = "700 70px Arial, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
        x.fillText(txt, Wc / 2, Hc / 2 + 4);
      }, true);
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      // (the capitals are half the sheet high: they fill two thirds of the fascia)
      const nw = Math.min(W * 0.5, RT * 1.25 * 1024 / 96);
      const q = new THREE.PlaneGeometry(nw, nw * 96 / 1024);
      q.translate(cx, yTop(rz1) - RT / 2, rz1 + 0.17);
      const m = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.2, emissive: 0xffffff, emissiveMap: tex });
      P.glow(m, 0.2, 0.9, root);
      yield* merged(G, [q], m, {});
    }
    yield* apart([floorG, frame, glassG, clad, roofTop, soffit, dark, steel, white, lit]);
    yield* merged(G, floorG, P.terrazzoMat(), {});
    yield* merged(G, frame, cmat(0x3a414a), { cast: true });
    yield* merged(G, glassG, P.glassMat(0.36), { cast: false, receive: false });
    yield* merged(G, clad, P.plasterMat(0x625e57), { cast: true });
    yield* merged(G, roofTop, P.steelMat(0x5c6268), { cast: true });
    yield* merged(G, soffit, P.woodMat(0x7c6448), {});
    yield* merged(G, dark, cmat(0x2b3037), { cast: true });
    yield* merged(G, steel, P.steelMat(0x646a70), { cast: true });
    yield* merged(G, white, P.steelMat(0x787c80), { cast: true });
    yield* merged(G, lit, lamp(0xfff4dc, 0.35, 1.25, root), {});
    return { group: G, plan: pl, posts: posts, eave: Ye, yTop: yTop, ySof: ySof };
  });

  /* ==============================================================
     BUILD AN AIRFIELD. `spec` is the airports.js registration spec plus
     the field's drawing: everything in LOCAL metres (origin = runway
     midpoint, +X down the runway, +Z the apron side).

       runway {len, w, tdz}      taxiZ, taxiX0, taxiX1, conns: [lx]
       terminal {x0,x1,z0,z1,levels,mezzY,entrances,gateDoors,name,canopy}
       stands [{id, num, lx, bridge}]   (all nose-in, standZ derived)
       aprons [{x0,z0,x1,z1}]  paved [...]   kerbZ
       tower {lx, lz, H} | {external: true}
       fence {runs: [[x0,z0,x1,z1]], center: {x,z}}
       parked: [stand ids]  jets: [{lx, lz, heading}]
       dressing { hangars, sheds, fuel, fire, carpark, rental, asr, radome,
                  ils, approach, masts, windsocks, ulds }
       bounds (world AABB, optional)  extent {x0,x1,z0,z1} (local)
       noSpawn [...] (world rects, optional), road {x, z} (a link out)
       paint(PA, L) extra local paint
     ============================================================== */
  /* THE AEROPLANES, measured. city/airframes.js draws real types at real
     dimensions (no scale dial). These are its hulls in the airport frame
     (nose +X): nose tip and tail cone from the origin, the L1 door on the
     port skin (-Z) and its sill, the nose gear. tools/airfield-check.mjs
     measures the live airframes against this table. A stand is laid out for
     the WIDEBODY (a MARS stand: any airliner fits, each type has its own
     nose-gear stop bar), so an arriving flight of either type can take it. */
  const TYPES = {
    narrowbody: { length: 37.57, span: 35.80, fuselage: 3.95, noseTip: 18.78, tail: 19.04, noseGear: 13.7, doorX: 12.94, doorLat: 1.97, sill: 3.40 },
    widebody: { length: 62.81, span: 60.12, fuselage: 5.77, noseTip: 31.41, tail: 32.54, noseGear: 24.4, doorX: 22.0, doorLat: 2.90, sill: 4.72 },
  };
  P.AIRCRAFT = TYPES;
  function DIM(type) { return TYPES[type] || TYPES.widebody; }
  P.aircraftEnvelope = DIM;

  // where a nose-in stand puts things, from the terminal face (local z)
  // (size: the largest that comes here. A short field has no widebodies, and its stands are as deep as what stands on them)
  P.standPlan = function (termZ0, taxiZ, size) {
    const W = TYPES[size || "widebody"], N = TYPES.narrowbody;
    const standZ = termZ0 - 11 - W.noseTip;            // a widebody's nose 11 m from the glass
    return {
      standZ: standZ, noseTipZ: standZ + W.noseTip, tailZ: standZ - W.tail,
      stops: [{ type: "narrowbody", z: standZ + N.noseGear }].concat(W === N ? [] : [{ type: "widebody", z: standZ + W.noseGear }]),
      stopZ: standZ + W.noseGear,
      tailClear: (standZ - W.tail) - (taxiZ + W.span / 2),     // parked tail to a taxiing wingtip
      pitch: W.span + 7.5,                                       // code E stand width
    };
  };

  const pending = [];              // fields waiting for their dressing pass this world
  let dressedFor = null;           // the world whose dressing pass has run

  /* THE FIELD AS NUMBERS, before anything of it stands: the runway, the stands and the gates, the terminal's plan. The
     timetable is made from it, and in a country where a field is raised when somebody comes near (frontier/airports.js)
     it is there from the start; buildAirfield raises exactly this one (spec.rec). */
  CBZ.airfieldRecord = function (spec) {
    if (!spec || !CBZ.registerAirport) return null;
    const NB = DIM("narrowbody");
    const RW = (spec.runway && spec.runway.w) || REAL.runwayW;
    const H0 = ((spec.runway && spec.runway.len) || 900) / 2;
    const TW = REAL.taxiW;
    const T = spec.terminal;
    const SP = P.standPlan(T.z0, spec.taxiZ, spec.size);
    const tplan = P.terminalPlan(T);
    const two = tplan.two;

    // ---- stands -> gates (nose-in: local heading -PI/2 points the nose at +Z)
    const stands = (spec.stands || []).map(function (s, i) {
      return {
        id: s.id, num: s.num || String(i + 1), lx: s.lx, lz: SP.standZ, bridge: !!s.bridge && two,
        stopZ: SP.stopZ, stops: SP.stops, headZ: T.z0 - 1.5, erlZ: SP.tailZ - 3,
      };
    });
    // bridge rotundas: a bridge per contact stand, on the gate floor
    // (the rotunda hangs on the facade, so it is kept 4 m inside the gables)
    if (two) for (const s of stands) if (s.bridge) s.bridge = { doorX: Math.max(T.x0 + 4, Math.min(T.x1 - 4, s.lx + NB.doorLat + 14)), num: s.num };
    T.bridges = stands.filter(function (s) { return s.bridge; }).map(function (s) { return s.bridge; });
    // one level: the doors to the apron are the lounge's own (the plan puts them where the lounge is)
    if (!two && !T.gateDoors) T.gateDoors = tplan.gateDoors || stands.map(function (s) { return s.lx + 8; });

    // ---- the extent + world bounds
    const X = spec.extent || { x0: -H0 - 80, x1: H0 + 80, z0: -RW / 2 - 70, z1: (spec.kerbZ || T.z1 + 8) + 60 };
    function toW(lx, lz) {
      const c = Math.cos(spec.yaw || 0), s = Math.sin(spec.yaw || 0);
      return { x: spec.x + lx * c + lz * s, z: spec.z - lx * s + lz * c };
    }
    let bounds = spec.bounds;
    if (!bounds) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const c of [toW(X.x0, X.z0), toW(X.x1, X.z0), toW(X.x0, X.z1), toW(X.x1, X.z1)]) {
        minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z);
      }
      bounds = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ };
    }
    const reg = {
      id: spec.id, name: spec.name, code: spec.code, city: spec.city, hub: spec.hub,
      builtBy: spec.builtBy || "airport_kit",
      x: spec.x, z: spec.z, yaw: spec.yaw || 0,
      runway: { len: H0 * 2, w: RW, tdz: (spec.runway && spec.runway.tdz) || P.runwayRules.aimingPoint(H0 * 2).at + 20 },
      connectors: spec.conns,
      taxiZ: spec.taxiZ, apronZ: (spec.taxiZ + T.z0) / 2, standZ: SP.standZ, termZ: (T.z0 + T.z1) / 2,
      kerbZ: spec.kerbZ || T.z1 + 6,
      gates: stands.map(function (s) { return { id: s.id, lx: s.lx, lz: s.lz, heading: -Math.PI / 2, size: "airliner" }; }),
      desk: { lx: tplan.desk.lx, lz: tplan.desk.lz, heading: tplan.desk.face, label: spec.name },
      bounds: bounds,
    };
    const ap = CBZ.registerAirport(reg);
    if (!ap) return null;
    for (let i = 0; i < ap.gates.length; i++) { ap.gates[i].nose = "in"; ap.gates[i].pushZ = spec.taxiZ; ap.gates[i].stand = stands[i]; }
    ap.plan = tplan; ap.spec = spec; if (spec.busy) ap.busy = true;
    ap.builtBy = reg.builtBy;
    ap.subtitle = spec.subtitle || "Airport";
    ap.biome = spec.biome || "airport";
    return { ap: ap, stands: stands, tplan: tplan, SP: SP, X: X, toW: toW, reg: reg };
  };

  CBZ.buildAirfield = CBZ.steps(function* (city, spec) {                          // (a build that can stop: config.js)
    if (!city || !spec || !city.root || !CBZ.registerAirport) return null;
    const root = city.root;
    const E = DIM(spec.size || "widebody"), NB = DIM("narrowbody"), RW = (spec.runway && spec.runway.w) || REAL.runwayW;
    const H0 = ((spec.runway && spec.runway.len) || 900) / 2, TW = REAL.taxiW, T = spec.terminal;
    const R0 = spec.rec || CBZ.airfieldRecord(spec); if (!R0) return null;
    const ap = R0.ap, stands = R0.stands, tplan = R0.tplan, SP = R0.SP, X = R0.X, toW = R0.toW, reg = R0.reg, two = tplan.two;
    const B = ap.bounds;
    const yaw = ap.yaw;
    const cY = Math.cos(yaw), sY = Math.sin(yaw);
    const axis = Math.min(Math.abs(cY), Math.abs(sY)) < 0.03;

    // ---- the resolved layout, published
    const holdZ = Math.min(spec.taxiZ - TW / 2 - 4, Math.max(RW / 2 + 20, REAL.holdFromCL));
    const L = {
      H: H0, RW: RW, taxiW: TW, taxiZ: spec.taxiZ,
      taxiX0: spec.taxiX0 != null ? spec.taxiX0 : -H0 + 20, taxiX1: spec.taxiX1 != null ? spec.taxiX1 : H0 - 20,
      conns: spec.conns, holdZ: holdZ, wild: !!spec.wild, blast: spec.blast != null ? spec.blast : 60, strip: spec.strip != null ? spec.strip : 70,
      aprons: spec.aprons || [], paved: spec.paved || [], stands: stands, span: E.span,
      stand: SP, terminal: tplan,
      hsRoad: { x0: T.x0 - 20, x1: T.x1 + 20, z: SP.noseTipZ + 4, w: 6.4 },
    };
    ap.layout = L;

    // ================= (1) THE GROUND =================
    // one mesh carries the whole movement area and every marking
    let PA = P.painter();
    { yield* rest();
      const own = !(axis && spec.bounds);                // its own (turned) rectangle, which its fence encloses; or the bounds it was given
      const x0 = own ? X.x0 : B.minX - ap.x, x1 = own ? X.x1 : B.maxX - ap.x, z0 = own ? X.z0 : B.minZ - ap.z, z1 = own ? X.z1 : B.maxZ - ap.z;
      // (wild: no lawn is laid. It stands on the open land, and that land goes up to its concrete: whatever was painted over it
      //  was another colour than the country round it, and ended in a straight line)
      if (!spec.wild) {
        PA.box(x0, z0, x1, z1, C.GRASS);
        for (let z = Math.ceil(z0 / 28) * 28; z < z1 - 14; z += 28) PA.box(x0, z, x1, z + 14, C.GRASS_MOW, 0.07);
      }
      yield* P.paintField.steps(PA, ap, L); yield* rest();
      if (spec.paint) { try { spec.paint(PA, L, ap); } catch (e) { console.error("[airfield] paint", ap.id, e); } }
      yield* rest();
      const m = new THREE.Mesh(yield* PA.laid(), P.surfaceMaterial({ rwy: [-H0, H0, 0, RW / 2], panel: 5, tdz: P.runwayRules.aimingPoint(H0 * 2).at + 50 }));
      m.position.set(ap.x, 0.012, ap.z); m.rotation.y = yaw; m.renderOrder = -20;
      // (turned: continent.js must not carve its bounding box out of the country, and no relief comes up through it)
      if (own) { m.userData.nonRectSurface = true; if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ name: "airfield " + ap.id, minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ }); }
      m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      m.userData.terrain = true; m.userData.worldSurface = true;
      m.userData.surfaceOwner = "airfield:" + ap.id; m.userData.unifiedSurface = true;
      m.name = "airfield-surface:" + ap.id;
      root.add(m);
      ap.surface = m;
    }
    /* THE ONE PAINT API: anything that belongs painted on this field (the airside service roads, a kerb line) is painted
       INTO its ground in local metres, never laid on top of it as a ribbon. */
    ap.paint = parts(function* (fn) {
      if (typeof fn !== "function" || !PA) return;
      try { fn(PA); } catch (e) { console.error("[airfield] paint", e); }
      yield* rest(); const old = ap.surface.geometry; ap.surface.geometry = yield* PA.laid(); old.dispose();
      PA = null; ap.paint = null;      // (painted once, by city/airside.js after the build: its lists of corners are let go of)
    });

    // ================= (2) THE FIELD GROUP =================
    const F = new THREE.Group();
    F.position.set(ap.x, 0, ap.z);
    F.rotation.y = yaw;
    F.name = "airfield:" + ap.id;
    root.add(F);
    ap.group = F;
    ap.doors = null;      // (raised again: the doors of the field that was let go of are not this one's)
    // (let go of, core/citystream.js: raised again it registers its own. Only parked: it comes back with these)
    const gone = function () { return CBZ.streamFreed && CBZ.streamFreed(F) ? CBZ.UNHOOK : undefined; };

    // a footprint chopped into axis-aligned cells (only the sliding doors'
    // collider still uses it: the door sim reads one AABB)
    function obb(lx, lz, w, d, yawL, fn) {
      const t = yaw + (yawL || 0);
      const c = Math.cos(t), s = Math.sin(t);
      const ac = Math.abs(c), as = Math.abs(s);
      const cL = Math.cos(yawL || 0), sL = Math.sin(yawL || 0);
      const aligned = Math.min(ac, as) < 0.03;
      const thin = Math.min(w, d) < 1.0;
      const cell = aligned ? Infinity : (thin ? 1.5 : 3.0);
      const nx = Math.max(1, Math.ceil(w / cell)), nz = Math.max(1, Math.ceil(d / cell));
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        const ox = -w / 2 + (i + 0.5) * w / nx, oz = -d / 2 + (k + 0.5) * d / nz;
        // cell centre in field-local, then world
        const px = lx + ox * cL + oz * sL, pz = lz - ox * sL + oz * cL;
        const wp = { x: ap.x + px * cY + pz * sY, z: ap.z - px * sY + pz * cY };
        const cw = w / nx, cd = d / nz;
        const hw = (cw * ac + cd * as) / 2, hd = (cw * as + cd * ac) / 2;
        fn(wp.x - hw, wp.x + hw, wp.z - hd, wp.z + hd);
      }
    }
    // A footprint (field-local centre lx, lz; w along its own x, d along its
    // own z; yawL its turn in the field) as ONE exact record: an oriented
    // collider, or a platform with an oriented footprint (physics.js reads
    // c.yaw and p.obb; the AABB is only the broadphase). They used to be
    // chopped into axis-aligned cells that stood up to 0.4 m proud of a
    // turned footprint.
    function fieldPt(lx, lz) { return { x: ap.x + lx * cY + lz * sY, z: ap.z - lx * sY + lz * cY }; }
    function solid(lx, lz, w, d, y0, y1, yawL, list) {
      if (!CBZ.orientedCollider) {
        obb(lx, lz, w, d, yawL, function (x0, x1, z0, z1) {
          const col = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: y0, y1: y1, ref: null, noBreach: true, airfield: ap.id };
          CBZ.colliders.push(col);
          if (list) list.push(col);
        });
        return;
      }
      const wp = fieldPt(lx, lz);
      const col = CBZ.orientedCollider(wp.x, wp.z, w / 2, d / 2, yaw + (yawL || 0), y0, y1);
      col.ref = null; col.noBreach = true; col.airfield = ap.id;
      CBZ.colliders.push(col);
      if (list) list.push(col);
    }
    // ramp (optional) { y0, y1 }: the top runs from y0 at the footprint's -x
    // end to y1 at its +x end
    function plat(lx, lz, w, d, top, yawL, list, ramp) {
      if (!CBZ.platforms) return null;
      const t = yaw + (yawL || 0), ux = Math.cos(t), uz = -Math.sin(t);   // the footprint's +x in the world
      const ax = Math.abs(ux), az = Math.abs(uz);
      const wp = fieldPt(lx, lz), ex = (w * ax + d * az) / 2, ez = (w * az + d * ax) / 2;
      const p = { minX: wp.x - ex, maxX: wp.x + ex, minZ: wp.z - ez, maxZ: wp.z + ez, top: top, airfield: ap.id };
      if (ax > 1e-4 && az > 1e-4) p.obb = { cx: wp.x, cz: wp.z, ux: ux, uz: uz, hl: w / 2, hw: d / 2 };
      if (ramp) {
        p.ramp = { dir: true, ox: wp.x - ux * w / 2, oz: wp.z - uz * w / 2, dx: ux, dz: uz, len: w, y0: ramp.y0, y1: ramp.y1 };
        p.top = Math.max(ramp.y0, ramp.y1);
      }
      CBZ.platforms.push(p);
      if (list) list.push(p);
      return p;
    }
    ap.solidLocal = solid; ap.platLocal = plat;
    // a building placed at (bx, bz, byaw) in field-local: its own footprints.
    // cols [x, z, w, d, yaw, y0, y1]; plats [x, z, w, d, top, yaw, ramp]
    function placeCols(res, bx, bz, byaw) {
      const c = Math.cos(byaw || 0), s = Math.sin(byaw || 0);
      for (const k of res.cols || []) {
        solid(bx + k[0] * c + k[1] * s, bz - k[0] * s + k[1] * c, k[2], k[3], k[5], k[6], (byaw || 0) + (k[4] || 0));
      }
      for (const p of res.plats || []) {
        plat(bx + p[0] * c + p[1] * s, bz - p[0] * s + p[1] * c, p[2], p[3], p[4], (byaw || 0) + (p[5] || 0), null, p[6]);
      }
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    ap.placeCols = placeCols;
    function place(parent, grp, bx, bz, byaw) {
      grp.position.set(bx, 0, bz); grp.rotation.y = byaw || 0;
      parent.add(grp);
      grp.updateMatrix();
      return grp;
    }

    // ================= (3) LIGHTS =================
    { yield* rest();
      const edge = [], inset = [];
      // runway edge: white, 60 m max spacing, both ends included
      const n = Math.ceil((2 * H0) / REAL.edgeLightStep);
      for (let i = 0; i <= n; i++) { yield* rest();
        const x = -H0 + (2 * H0) * i / n;
        const fromEnd = Math.min(x + H0, H0 - x);
        const k = (2 * H0 > 1800 && fromEnd < 600) ? "y" : "w";
        edge.push([x, -RW / 2 - 1.5, k], [x, RW / 2 + 1.5, k]);
      }
      // threshold (green, outboard) and runway end (red, inboard), 3 m spacing
      for (const e of ap.ends) { yield* rest();
        const m = Math.floor(RW / 3);
        for (let k = 0; k <= m; k++) { yield* rest();
          const z = -RW / 2 + RW * k / m;
          edge.push([e.sign * (H0 + 1.2), z, "g"]);
          edge.push([e.sign * (H0 - 1.2), z + RW / (2 * m) * (k < m ? 1 : -1), "r"]);
        }
      }
      // runway centreline, inset every 15 m: white, then alternating, then red
      for (let x = -H0 + 7.5; x < H0 - 7; x += REAL.clLightStep) { yield* rest();
        const d = Math.min(x + H0, H0 - x), idx = Math.round((x + H0) / REAL.clLightStep);
        const k = d < 300 ? "r" : d < 900 ? (idx % 2 ? "r" : "w") : "w";
        inset.push([x + 0.6, 0, k]);
      }
      // taxiway: blue edge on the runway side, green inset centreline
      for (let x = L.taxiX0 + 15; x <= L.taxiX1 - 15; x += 30) { yield* rest();
        let clear = true;
        for (const c of L.conns) if (Math.abs(x - c) < TW / 2 + 20) clear = false;
        if (clear) edge.push([x, L.taxiZ - TW / 2 - 1.2, "b"]);
        inset.push([x, L.taxiZ, "g"]);
      }
      for (const c of L.conns) { yield* rest();
        for (const s of [-1, 1]) for (let z = RW / 2 + 25; z < L.taxiZ - TW / 2 - 18; z += 15) edge.push([c + s * (TW / 2 + 1.2), z, "b"]);
        for (let z = RW / 2 + 30; z < L.taxiZ - 25; z += 15) inset.push([c, z, z < holdZ ? (Math.round(z / 15) % 2 ? "y" : "g") : "g"]);
        // the stop bar at the holding position: red, inset, every 3 m across
        for (let x = -TW / 2 + 1.5; x < TW / 2; x += 3) inset.push([c + x, holdZ - 1.2, "r"]);
      }
      // stand lead-in: green inset centreline to the stop
      for (const st of stands) for (let z = L.taxiZ + 40; z < st.stopZ - 2; z += 7.5) inset.push([st.lx, z, "g"]);
      (yield* P.edgeLights.steps(F, edge, root)).name = "airfield-lights:" + ap.id;
      yield* P.insetLights.steps(F, inset, root);
      // the same lamps as the field's LOD lights (core/lodlights.js): the
      // runway reads from the air, kilometres out, the way a real one does
      if (CBZ.lodLights) {
        const far = [];
        for (const p of edge) { const w = toW(p[0], p[1]); far.push({ x: w.x, y: 0.4, z: w.z, c: LENS[p[2]] || LENS.w, s: 0.9, g: 9, f: 35 }); }
        for (const p of inset) { const w = toW(p[0], p[1]); far.push({ x: w.x, y: 0.1, z: w.z, c: LENS[p[2]] || LENS.w, s: 0.6, g: 6, f: 30 }); }
        CBZ.lodLights.lights("airfield:" + ap.id, far);
      }
      // PAPI at the aiming point of each end, on the pilot's left
      const plan = P.runwayPlan(H0 * 2, RW);
      for (const e of ap.ends) { yield* rest();
        const sg = e.sign; if (spec.papi && sg !== spec.papi) continue;      // (a taxiway close by on the one side)
        P.papi(F, { x: sg * (H0 - plan.aim.at - 20), z: sg * (RW / 2), outx: 0, outz: sg, facex: sg, facez: 0 }, root);
      }
    }

    yield;
    // ================= (4) SIGNS =================
    { yield* rest();
      const list = [];
      const rn = ap.runwayName.replace("/", "-");
      for (let i = 0; i < L.conns.length; i++) { yield* rest();
        const c = L.conns[i];
        // pilot heading -Z to the runway: the sign stands on his left (-X), facing him
        list.push({ x: c - TW / 2 - 7, z: holdZ + 2, rot: 0, panels: [["mand", rn], ["loc", "A" + (i + 1)]] });
        list.push({ x: c + TW / 2 + 7, z: holdZ + 2, rot: 0, panels: [["mand", rn]] });
        // leaving the runway: on the pilot's left heading +Z
        list.push({ x: c + TW / 2 + 7, z: RW / 2 + 35, rot: Math.PI, panels: [["loc", "A" + (i + 1)]] });
      }
      yield* P.signs.steps(F, list, root);
    }

    yield;
    // ================= (5) THE TERMINAL =================
    const staffPosts = [];
    const gateSeatRecs = [];
    const doors = CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : null;
    const tctx = {
      ap: ap, F: F, root: root, toW: toW,
      solid: function (lx, lz, w, d, y0, y1) { solid(lx, lz, w, d, y0, y1); },
      plat: function (lx, lz, w, d, top) { plat(lx, lz, w, d, top); },
      glass: CBZ.addBreakableGlass ? function (grp, lx, ly, lz, w, h, d, o) {
        o = o || {};
        return CBZ.addBreakableGlass(grp, {
          x: lx, y: ly, z: lz, w: w, h: h, d: d,
          yaw: yaw + (o.localYaw || 0), localYaw: o.localYaw || 0,
          worldPt: function (px, pz) { const wp = toW(px, pz); return [wp.x, wp.z]; },
          solid: o.solid !== false, view: true,
          maxBayW: o.maxBayW || 2.6, maxBayH: o.maxBayH || 3.3,
        });
      } : null,
      seat: function (lx, y, lz, face, cush) {
        if (!CBZ.propRegisterSeat) return;
        const w = toW(lx, lz);
        const rec = CBZ.propRegisterSeat(w.x, y, w.z, face + yaw, "waiting", null, { cushion: cush, floorBelow: y, requireEntry: y < 0.5 });
        if (rec) gateSeatRecs.push(rec);
      },
      /* AUTOMATIC SLIDING DOORS, on city/buildings.js's own door sim: a
         record in the same array, whose `pivot` is an adapter — the sim
         writes pivot.rotation.y = t * maxAng as it does for every swing
         door, and the setter slides the two glass leaves apart instead. So
         proximity, the collider, the nav graph's "open" and the sound are
         the one door system's, and a terminal adds no second one. */
      door: function (lx, lz, w, nx, nz) {
        const leaves = [];
        const lw = w / 2;
        const gm = P.glassMat(0.3);
        for (const s of [-1, 1]) {
          const leaf = new THREE.Group();
          const pane = new THREE.Mesh(new THREE.BoxGeometry(lw - 0.03, 2.6, 0.04), gm);      // (its edge in the frame)
          pane.position.y = 1.32;
          const fr = new THREE.Mesh(mergeGeos([
            put(new THREE.BoxGeometry(lw, 0.08, 0.07), 0, 2.6, 0), put(new THREE.BoxGeometry(lw, 0.1, 0.07), 0, 0.05, 0),
            put(new THREE.BoxGeometry(0.06, 2.6, 0.07), -lw / 2 + 0.03, 1.3, 0), put(new THREE.BoxGeometry(0.06, 2.6, 0.07), lw / 2 - 0.03, 1.3, 0),
          ]), cmat(0x3a414a));
          leaf.add(pane); leaf.add(fr);
          leaf.userData.dynamic = true;
          leaf.position.set(lx + s * lw / 2, 0, lz - nz * 0.25);
          F.add(leaf);
          leaves.push({ g: leaf, x0: lx + s * lw / 2, s: s });
        }
        if (!doors) { for (const l of leaves) l.g.position.x = l.x0 + l.s * lw * 0.95; return null; }
        const wp = toW(lx, lz);
        const inx = nx * cY + nz * sY, inz = -nx * sY + nz * cY;
        const col = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, y0: 0, y1: 2.7, ref: null };
        obb(lx, lz, w, 0.4, 0, function (a, b, c, d) {
          col.minX = Math.min(col.minX, a); col.maxX = Math.max(col.maxX, b);
          col.minZ = Math.min(col.minZ, c); col.maxZ = Math.max(col.maxZ, d);
        });
        CBZ.colliders.push(col);
        const pivot = { rotation: {} };
        let tv = 0;
        Object.defineProperty(pivot.rotation, "y", {
          get: function () { return tv; },
          set: function (v) {
            tv = v;
            const t = Math.max(0, Math.min(1, v));
            for (const l of leaves) l.g.position.x = l.x0 + l.s * lw * 0.95 * t;
          },
        });
        const rec = {
          pivot: pivot, col: col, wx: wp.x, wz: wp.z, t: 0, open: false, hold: 0,
          maxAng: 1, colIn: true, inx: inx, inz: inz, doorY: 1.5, leaf: null, rails: null,
          sliding: true, airfield: ap.id,
        };
        doors.push(rec);
        (ap.doors = ap.doors || []).push(rec);
        return rec;
      },
      post: function (p) { staffPosts.push(p); },
    };
    const term = yield* P.terminal.steps(T, tctx);
    ap.terminal = { plan: term.plan, eave: term.eave, group: term.group, y: term.plan.mezzY };
    for (const p of term.posts) staffPosts.push(p);

    yield;
    // ================= (6) STANDS, BRIDGES, THE PARKED FLEET =================
    const K = CBZ.airportKit;
    const liveries = [0x2d5fb0, 0xb33636, 0x1f7a4d, 0xc78a1f, 0x7a4ea8, 0x2b6f7a];
    ap.parked = [];
    /* AIRFLEET_LATER: the parked fleet stands when somebody comes near (phone).
       A parked airliner is ~90 nodes and 3-6 MB of geometry, a business jet
       ~70 and 1.3 MB, and the field they stand on is ~700 m from the downtown
       spawn, past a phone's 380 m fog. On a phone each one is placed on its
       stand (the same call, the same records) the first time the player or
       the eye comes within FLEET_NEAR_M of it; the stand's chocks, cones and
       ground power stand from the start, and the jet bridge docks when its
       aeroplane arrives (the dock watcher below). The field's FIRST airliner
       stands from the start all the same: it is the one the airline
       (systems/airline.js) claims at its boot and flies as the field's
       shuttle, so a phone has the same flights. A stand an arriving shuttle
       took in the meantime keeps the shuttle and gets no parked aeroplane.
       ?cfg_PHONE_FLEET_LATER=0 parks the fleet at the load as before. */
    const laterFleet = [];
    let shuttleStood = false;
    function fleetLater() { return !!(CBZ.isMobileDevice && CBZ.CONFIG.PHONE_FLEET_LATER !== false && CBZ.onUpdate); }
    // spec.parked: ["ID"] or ["ID:widebody"]
    const parkedType = {};
    for (const pk of spec.parked || []) { const q = String(pk).split(":"); parkedType[q[0]] = q[1] || "narrowbody"; }
    const standDress = { cones: [], chocks: [], gpus: [] };
    // the L1 door of the aeroplane on a stand, in field-local metres, read off
    // its own cabin record (any type, any position the airline left it in)
    function doorOf(grp) {
      const cab = grp && grp.userData && grp.userData.cabin;
      if (!cab || cab.doorX == null) return null;
      const th = grp.rotation.y, c = Math.cos(th), sn = Math.sin(th);
      const wx = grp.position.x + cab.doorX * c + cab.doorZ * sn, wz = grp.position.z - cab.doorX * sn + cab.doorZ * c;
      const l = ap.toLocal(wx, wz);
      return { lx: l.lx, lz: l.lz, y: (grp.position.y || 0) + (cab.floorTop || 3.4) };
    }
    ap.doorOf = doorOf;
    for (let i = 0; i < ap.gates.length; i++) { yield* rest();
      const g = ap.gates[i], st = stands[i];
      st.gate = g;
      g.stand = st;
      g.nose = "in";
      g.pushZ = L.taxiZ;                                 // where a pushback ends (local z)
      // where a narrowbody's L1 door stands on this stand (retracted bridges
      // park against it; a docking bridge reads the real door)
      g.doorL = { lx: st.lx + NB.doorLat, lz: SP.standZ + NB.doorX, y: NB.sill };
      const type = parkedType[g.id];
      if (K && K.airliner && K.boardable && type) {
        try {
          const livery = liveries[(i + ap.code.charCodeAt(0)) % liveries.length];
          const env = DIM(type === "widebody" ? "widebody" : "narrowbody");
          const place = function () {
            if (g.occupant && typeof g.occupant === "object") return;   // a shuttle stands there
            const grp = (type === "widebody" && K.widebody) ? K.widebody(g.x, g.z, g.worldHeading, livery) : K.airliner(g.x, g.z, g.worldHeading, livery);
            K.boardable(grp, g.x, g.z, g.worldHeading, env.span * 0.6, env.length * 0.6, type === "widebody" ? "Widebody Airliner" : "Airliner");
            g.occupant = "parked";
            g.parkedGroup = grp;
            ap.parked.push(grp);
            const d = doorOf(grp);
            if (d) g.doorL = d;
          };
          // (a phone parks it on the stand when somebody comes near: AIRFLEET_LATER)
          if (fleetLater() && shuttleStood) laterFleet.push({ x: g.x, z: g.z, place: place, type: type });
          else { if (CBZ.airframes && CBZ.airframes.templateSteps) yield* CBZ.airframes.templateSteps(type); place(); shuttleStood = true; }
          // chocks at the nose gear, cones off the wingtips and at the tail, a GPU at the nose
          const gz = SP.standZ + env.noseGear;
          standDress.chocks.push([st.lx, gz + 0.9, 0], [st.lx, gz - 0.9, 0]);
          standDress.cones.push([st.lx - env.span / 2 - 1.2, SP.standZ - 3], [st.lx + env.span / 2 + 1.2, SP.standZ - 3], [st.lx, SP.standZ - env.tail - 3]);
          standDress.gpus.push([st.lx - 6, SP.standZ + env.noseTip - 3, Math.PI / 2]);
        } catch (e) { try { console.error("[airfield] parked airliner", ap.id, e); } catch (e2) {} }
      }
    }
    P.cones(F, standDress.cones);
    P.chocks(F, standDress.chocks);
    P.gpus(F, standDress.gpus);
    // jet bridges: they DOCK when an aeroplane is on the stand and RETRACT
    // when it leaves — rebuilt on the change (a few merges, a few times a
    // flight), with their walkable deck swapped with them
    ap.bridges = [];
    for (const st of stands) { yield* rest();
      if (!st.bridge) continue;
      const b = {
        st: st, gate: st.gate, group: null, cols: [], plats: [], docked: null,
        // the rotunda hangs just off the glass, its column clear of the
        // head-of-stand road that runs under the bridges
        ax: st.bridge.doorX, az: T.z0 - 2.4, ya: tplan.mezzY + 0.06,
      };
      // (the new one is made first, a piece a frame, and then stands where the old one stood)
      b.build = parts(function* (dock, door) {
        const dl = door || b.gate.doorL;
        // retracted: the cab parked 5 m short of where a door would be
        const pull = dock ? 0.35 : 5.5;
        const o = {
          ax: b.ax, az: b.az, ya: b.ya, wnx: 0, wnz: -1,
          bx: dl.lx + pull, bz: dl.lz, yb: dock ? dl.y : dl.y + 0.3, nx: 1, nz: 0,
          worldYaw: yaw, worldPt: function (px, pz) { const wp = toW(px, pz); return [wp.x, wp.z]; },
        };
        const jb = yield* P.jetBridge.steps(F, o, root);
        if (b.group) { F.remove(b.group); b.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); b.group = null; }
        if (b.glassRecs && CBZ.cityGlassRelease) CBZ.cityGlassRelease(b.glassRecs);
        CBZ.colliderRemoveMany(b.cols);
        for (const p of b.plats) { const k = CBZ.platforms ? CBZ.platforms.indexOf(p) : -1; if (k >= 0) CBZ.platforms.splice(k, 1); }
        b.cols = []; b.plats = [];
        b.group = jb.group;
        b.glassRecs = jb.glassRecs || [];
        for (const d of jb.deck) plat(d[0], d[1], d[2], d[3], d[4], 0, b.plats);
        for (const w of jb.walls) solid(w[0], w[1], w[2], w[3], w[4], w[5], w[6] || 0, b.cols);
        solid(jb.col.x, jb.col.z, jb.col.w, jb.col.d, 0, jb.col.h, 0, b.cols);
        solid(jb.rotundaCol.x, jb.rotundaCol.z, jb.rotundaCol.w, jb.rotundaCol.d, 0, jb.rotundaCol.h, 0, b.cols);
        b.jb = jb;
        b.docked = dock;
      });
      yield* b.build.steps(!!b.gate.occupant, b.gate.parkedGroup ? doorOf(b.gate.parkedGroup) : null);
      ap.bridges.push(b);
    }
    // the dock watcher: an aeroplane standing still on the stand, nose in
    if (ap.bridges.length && CBZ.onUpdate) {
      let acc = 0;
      const watch = function (dt) {
        if (CBZ.game && CBZ.game.mode !== "city") return;
        if (!F.parent) return gone();
        for (const b of ap.bridges) if (b.job) { TIRED(true); if (b.job.next().done) b.job = null; break; }
        acc += dt || 0;
        if (acc < 1.0) return;
        acc = 0;
        for (const b of ap.bridges) {
          const occ = b.gate.occupant;
          let here = false;
          const grp = occ && occ.group ? occ.group : (occ === "parked" ? b.gate.parkedGroup : null);
          if (grp && grp.parent && (grp.position.y || 0) < 0.3) {
            const d = Math.hypot(grp.position.x - b.gate.x, grp.position.z - b.gate.z);
            let dh = grp.rotation.y - b.gate.worldHeading;
            dh = Math.atan2(Math.sin(dh), Math.cos(dh));
            here = d < 1.5 && Math.abs(dh) < 0.1 && !occ._underway;      // (it draws back before the aeroplane is pushed out)
          }
          if (here !== !!b.docked && !b.job) b.job = b.build.steps(here, here ? doorOf(grp) : null);
          // where a passenger stepping off the aeroplane lands: the bridge cab
          if (grp) grp.userData.bridgeDock = here ? { x: toW(b.jb.cab.x, b.jb.cab.z).x, z: toW(b.jb.cab.x, b.jb.cab.z).z, y: b.jb.cab.y } : null;
        }
      };
      CBZ.onUpdate(41.7, watch);
    }
    // business jets on the GA ramp
    if (K && K.jet && K.boardable && spec.jets) {
      for (let i = 0; i < spec.jets.length; i++) { yield* rest();
        const j = spec.jets[i];
        const w = toW(j.lx, j.lz);
        const hd = yaw + (j.heading == null ? -Math.PI / 2 : j.heading);
        try {
          const placeJet = function () {
            const grp = K.jet(w.x, w.z, hd, [0x355c8a, 0x6a3a6a, 0x2d2f33, 0x8a6a35][i % 4]);
            K.boardable(grp, w.x, w.z, hd, 14, 12, "Private Jet");
            ap.parked.push(grp);
          };
          if (fleetLater()) laterFleet.push({ x: w.x, z: w.z, place: placeJet, type: "bizjet" }); else { if (CBZ.airframes && CBZ.airframes.templateSteps) yield* CBZ.airframes.templateSteps("bizjet"); placeJet(); }
        } catch (e) {}
      }
    }

    if (laterFleet.length) {
      // (from the eye's `build` ring: on a phone the fog's end, core/sight.js;
      // +100 m covers an airliner's half length and a turn of the head)
      const NEAR = function () { const S = CBZ.sight ? CBZ.sight() : null; return S && S.build < S.reach ? S.build + 200 : ((S && S.reach) || 400) + 250; };
      let acc = 1;
      const come = function (dt) {
        if (CBZ.game && CBZ.game.mode !== "city") return;
        if (!laterFleet.length) return CBZ.UNHOOK;
        if (!F.parent) return gone();
        if ((acc += dt || 0) < 1) return;
        acc = 0;
        const P = CBZ.player, cam = CBZ.camera;
        if (!P || !P.pos) return;
        const R = NEAR(), R2 = R * R;
        for (let k = laterFleet.length - 1; k >= 0; k--) {
          const q = laterFleet[k];
          const a = q.x - P.pos.x, b = q.z - P.pos.z, c = cam ? q.x - cam.position.x : a, d = cam ? q.z - cam.position.z : b;
          if (a * a + b * b > R2 && c * c + d * d > R2) continue;
          laterFleet.splice(k, 1);
          // (it is the field's, though it comes later: nobody owned it, and one more jet stood on the same spot after each return)
          const put = function () { try { if (CBZ.streamInto) CBZ.streamInto(F, q.place, true); else q.place(); } catch (e) { try { console.error("[airfield] fleet", ap.id, e); } catch (e2) {} } };
          // (the first of its kind is a hundred milliseconds of work: made a piece a frame, two hundred metres before the haze lets
          // it be seen, and the aeroplane stood on its stand when it is ready)
          const AF = CBZ.airframes;
          if (AF && AF.templateSteps && CBZ.farStand && !CBZ.cardUp && CBZ.game && CBZ.game.state === "playing")
            CBZ.farStand.later((function* () { yield* AF.templateSteps(q.type || "narrowbody"); yield; if (F.parent) put(); })());
          else put();
        }
      };
      CBZ.onUpdate(41.65, come);
      if (CBZ.atStart) CBZ.atStart(function () { come(1); });         // (config.js: from the menu, round where he will stand)
    }

    yield;
    // ================= (7) THE TOWER =================
    /* The tower is a place you go into and up (P.climbTower): the pavilion's
       door opens into a vestibule to the shaft's doorway, a stair climbs the
       inside of the shaft round its core, and comes up through a railed well
       in the cab floor among the consoles. It was a solid block with a door
       drawn on it, a shaft that was one collider to the cab, and a cab floor
       that was the top of a 1.4 m solid slab. */
    if (spec.tower && !spec.tower.external) {
      const t = spec.tower;
      const H = t.H || 24, AP = 3.0, CHF = 4.4, BW = 12, BD = 10, BH = 7, VW = 1.9, VH = 2.5;
      const TP = P.climbTowerPlan(H, AP, 0.3);
      const tw = yield* P.tower.steps(F, t.lx, t.lz, {
        H: H, apothem: AP, cabHalf: CHF, cabH: 3.4, base: { w: BW, d: BD, h: BH, door: { w: VW, h: VH } }, slot: true, plinth: false,
        door: { w: 1.2, h: 2.4 }, floorHoles: TP.holes,
        worldYaw: yaw, worldPt: function (lx2, lz2) { const wp = toW(t.lx + lx2, t.lz + lz2); return [wp.x, wp.z]; },
      }, root);
      // the cab's consoles, screens and chairs (city/base_fitout.js: the same
      // console ring as Fort Brandt's tower), clear of the stair's well
      if (CBZ.baseFitout && CBZ.baseFitout.towerCab && tw && tw.group) CBZ.baseFitout.towerCab(tw.group, function () { return { x: 0, y: 0, z: 0 }; }, 0, H + 0.03, 0, 4.1, TP.holes);
      // the pavilion's walls round its vestibule, the stair, the shaft's walls,
      // the core, the cab floor, its knee wall and the well's rail
      if (tw && tw.group) yield* P.climbTower.steps(tw.group, { H: H, apothem: AP, wall: 0.3, cabHalf: CHF, door: { w: 1.2, h: 2.4 }, plan: TP,
        base: { w: BW, d: BD, h: BH, door: { w: VW, h: VH } }, vestibule: { w: VW, z1: BD / 2 + 0.9 },
        toW: function (u, v) { return toW(t.lx + u, t.lz + v); }, yaw: yaw || 0, y0: 0, owner: "tower:" + ap.id, root: root });
      // the cab roof
      solid(t.lx, t.lz, 10.8, 10.8, H + 3.4, tw.roofY + 0.6);
    }

    yield;
    // ================= (8) THE FENCE =================
    if (spec.fence && spec.fence.runs) {
      const buildFieldFence = function* () {
        if (!F.parent) return;
        yield* P.fence.steps(F, spec.fence.runs, {
          height: spec.fence.height || 2.4,
          center: spec.fence.center || { x: 0, z: L.taxiZ },
          id: ap.id + ":fence",
          solid: true,
          knockable: true,
          roadGap: true,
        });
      };
      if (!(CBZ.roadGapAfterRoads && CBZ.roadGapAfterRoads(function () { drain(buildFieldFence()); }))) yield* buildFieldFence();
    }

    // ================= (9) STAFF + SEATED TRAVELLERS (deferred) =================
    if (CBZ.cityStaffVenue) { try { CBZ.cityStaffVenue("airport:" + ap.id, { stations: staffPosts.length, note: "check-in and gates" }); } catch (e) {} }
    if (CBZ.cityStaffPost) {
      for (const p of staffPosts) { yield* rest();
        const w = toW(p.lx, p.lz);
        try {
          CBZ.cityStaffPost({
            venue: "airport:" + ap.id, id: ap.id + ":" + p.id,
            job: p.job || "check-in agent", archetype: "laborer",
            x: w.x, z: w.z, face: (p.face || 0) + yaw,
            opts: p.y ? { floorY: p.y, outfit: 0x2f4f78 } : { outfit: 0x2f4f78 },
            after: function (ped) { ped.job = p.job || "check-in agent"; ped._airportPlaced = true; },
          });
        } catch (e) {}
      }
    }
    if (gateSeatRecs.length && CBZ.onUpdate) {
      let done = false;
      CBZ.onUpdate(55.4, function () {
        if (done) return CBZ.UNHOOK;
        if (!F.parent) return gone();
        if (!CBZ.game || CBZ.game.mode !== "city" || !CBZ.city || !CBZ.city.arena) return;
        if (!CBZ.cityPostNpc || !CBZ.propSit || !CBZ.cityPeds) return;
        done = true;
        let n = 0;
        ap.waitSeats = gateSeatRecs;                               // (city/airport_life.js seats them, where aeroplanes come and go)
        if (ap.busy) return;
        for (let i = 0; i < gateSeatRecs.length && n < 12; i++) {
          const rec = gateSeatRecs[i];
          if (!rec || rec.occupant) continue;
          if (hash01(rec.x, rec.z, 0xa17e) > 0.3) continue;
          const ped = CBZ.cityPostNpc(rec.x, rec.z, { archetype: "tourist", aggr: 0.07, wealth: 0.45, src: "airport:gate-lounge", floorY: rec.y });
          if (!ped) continue;
          ped.job = "traveller";
          if (!CBZ.propSit(ped, rec, { instant: true })) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(ped); continue; }
          n++;
        }
      });
    }

    yield;
    // ================= (10) THE WORLD CONTRACTS =================
    if (spec.region !== false) {
      CBZ.registerCityRegion(city, {
        name: ap.name, subtitle: ap.subtitle, biome: ap.biome, kind: "rect",
        minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ, pad: 6,
      });
    }
    // NOBODY WALKS ON THE MOVEMENT AREA: airside keep-out, local rect -> world
    if (CBZ.registerNoSpawnZone) {
      const zones = spec.noSpawn || (function () {
        const c = [toW(X.x0, X.z0), toW(X.x1, X.z0), toW(X.x0, T.z0 - 2), toW(X.x1, T.z0 - 2)];
        const xs = c.map(function (p) { return p.x; }), zs = c.map(function (p) { return p.z; });
        return [{ minX: Math.min.apply(null, xs), maxX: Math.max.apply(null, xs), minZ: Math.min.apply(null, zs), maxZ: Math.max.apply(null, zs), label: ap.id + "-airside" }];
      })();
      for (const z of zones) { try { CBZ.registerNoSpawnZone(city, z); } catch (e) {} }
    }
    // a kerb road on a near-axis field (road records are axis-aligned), and the link out
    if (city.roads && axis && spec.kerbRoad !== false && !spec.bounds) {
      const k0 = toW(T.x0 - 20, ap.kerbZ), k1 = toW(T.x1 + 20, ap.kerbZ);
      const horiz = Math.abs(k1.x - k0.x) >= Math.abs(k1.z - k0.z);
      city.roads.push({
        x: (k0.x + k1.x) / 2, z: (k0.z + k1.z) / 2, vertical: !horiz,
        len: Math.hypot(k1.x - k0.x, k1.z - k0.z), district: "highway",
        w: 18, lanesPerDir: 2, laneW: 3.6, owner: ap.biome,
      });
    }
    if (spec.road && city.roads) {
      const kerb = toW((T.x0 + T.x1) / 2, (spec.kerbZ || T.z1 + 6) + 30);
      const HW = 12;
      const legs = [];
      if (Math.abs(spec.road.z - kerb.z) > 24) legs.push({ vertical: true, x: kerb.x, z0: kerb.z, z1: spec.road.z });
      if (Math.abs(spec.road.x - kerb.x) > 24) legs.push({ vertical: false, z: spec.road.z, x0: kerb.x, x1: spec.road.x });
      for (let i = 0; i < legs.length; i++) { yield* rest();
        const Lg = legs[i];
        const midX = Lg.vertical ? Lg.x : (Lg.x0 + Lg.x1) / 2;
        const midZ = Lg.vertical ? (Lg.z0 + Lg.z1) / 2 : Lg.z;
        const len = Lg.vertical ? Math.abs(Lg.z1 - Lg.z0) : Math.abs(Lg.x1 - Lg.x0);
        const w = Lg.vertical ? HW * 2 : len, d = Lg.vertical ? len : HW * 2;
        const g = new THREE.PlaneGeometry(w, d);
        g.rotateX(-Math.PI / 2); g.translate(midX, 0.018, midZ);
        const lm = cmat(0x3c3f46).clone();
        lm.polygonOffset = true; lm.polygonOffsetFactor = -2; lm.polygonOffsetUnits = -4;
        if (CBZ.asphaltDetail) { try { CBZ.asphaltDetail(lm); } catch (e) {} }
        const m = new THREE.Mesh(g, lm);
        m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
        m.userData.terrain = true; m.userData.worldSurface = true;
        root.add(m);
        CBZ.registerCityRegion(city, {
          name: ap.name + " Link", subtitle: ap.subtitle, biome: ap.biome, kind: "rect", road: true,
          minX: midX - w / 2, maxX: midX + w / 2, minZ: midZ - d / 2, maxZ: midZ + d / 2, pad: 1,
        });
        const link = { x: midX, z: midZ, vertical: Lg.vertical, len: len, district: "highway", w: 20, lanesPerDir: 2, laneW: 3.6, owner: ap.biome };
        if (CBZ.roadClamp) { try { CBZ.roadClamp(link, { owner: link.owner }); } catch (e) {} }
        city.roads.push(link);
      }
    }

    // ================= (11) THE DRESSING, when near =================
    // (a field built after this world's dressing pass, a streamed landmass
    // the player has just come near, is dressed now: the pass will not run
    // again and its hangars, fuel farm and fire station never stood)
    ap.toWorldL = toW;                   // (before the dressing: its steps place by it)
    if (spec.dressing) {
      const job = { ap: ap, spec: spec, city: city };
      // (that pass is over, or this world has none: it is dressed here and now, as a part of being raised. Asked of the streamer from inside a
      //  job it was done on the spot, all of it in one frame)
      if (dressedFor === city) yield* dressParts(ap, spec, city); else pending.push(job);
    }
    return ap;
  });

  /* THE TANKER AT EACH FUEL FARM'S STAND (city/fueltanker.js: a real,
     drivable tanker). Recorded by the dressing pass, parked on the live loop
     (a vehicle needs the arena's root, which a landmass build does not have
     yet), once per world. */
  const TANKER_SPOTS = {};
  let tankerT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(55.31, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "city" || !CBZ.city || !CBZ.city.arena || !CBZ.city.arena.root || !CBZ.spawnFuelTanker) return;
    if ((tankerT -= dt || 0.016) > 0) return;
    tankerT = 0.5;
    const root = CBZ.city.arena.root;
    for (const id in TANKER_SPOTS) {
      const t = TANKER_SPOTS[id];
      if (t.root === root) continue;
      // (a field dressed late, or a new world, while he looks: the tanker is parked when he is not)
      if (CBZ.unseen && !CBZ.unseen({ x: t.x, z: t.z, r: 5, h: 3.4 })) continue;
      t.root = root;
      try { t.car = CBZ.spawnFuelTanker(t.x, t.z, t.heading, {}); } catch (e) { t.car = null; }
    }
  });
  CBZ.airportTankers = function () { return Object.keys(TANKER_SPOTS).map(function (k) { const t = TANKER_SPOTS[k]; return { id: k, x: t.x, z: t.z, car: !!t.car }; }); };

  /* THE DRESSING PASS. Runs late (order 96) so every region and road in the
     world exists (the approach lights ask them where they may stand), and
     hands each field's hangars, fuel farm, fire station, cargo, car park,
     radar, ILS, approach lights and apron masts to the streamer as one
     job: built with the world when nothing streams, built before it can be
     seen and parked when the player leaves when it does. */
  /* IN PIECES (core/citystream.js CBZ.sliceAt, gen): the field group, the
     hangars, the small buildings, the ILS and the approach lights, each
     stopping where three milliseconds are up (rest, above). */
  function dressingSteps(ap, spec, city) {
    const d = spec.dressing, root = city.root;
    let D = null;
    const steps = [];
    steps.push(function* () {
      D = new THREE.Group();
      D.position.set(ap.x, 0, ap.z);
      D.rotation.y = ap.yaw;
      D.name = "airfield-dressing:" + ap.id;
      D.userData.drawDist = 2000;
      root.add(D);
    });
    const L = ap.layout, H0 = L.H, RW = L.RW;
    const solid = ap.solidLocal, plat = ap.platLocal;
    function put3(res, x, z, yawL) {
      res.group.position.set(x, 0, z);
      res.group.rotation.y = yawL || 0;
      D.add(res.group);
      // the builder's lamps join the night with this field
      res.group.traverse(function (o) {
        if (o.material && o.material._afNight != null) { for (const e of glow) if (e.m === o.material && !e.root) e.root = D; }
      });
      ap.placeCols(res, x, z, yawL);
      return res;
    }
    function glassOpts(o) {
      const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0);
      return Object.assign({}, o, {
        worldYaw: ap.yaw + (o.yaw || 0),
        worldPt: function (px, pz) {
          const w = ap.toWorldL((o.lx || 0) + px * c + pz * s, (o.lz || 0) - px * s + pz * c);
          return [w.x, w.z];
        },
      });
    }
    // hangars: lamp discs hung under the rafters glow at night
    for (const h of d.hangars || []) steps.push(function* () {
      const ho = glassOpts(h);
      // (a phone gets the business jet in the big hangar: an airliner's near
      // geometry is the heavier half of an airport's aircraft budget)
      if (ho.aircraft === "narrowbody" && (CBZ.deviceClass === "phone" || CBZ.isMobileDevice)) ho.aircraft = "bizjet";
      const res = yield* P.hangar.steps(ho);
      if (res.lamps && res.lamps.length) yield* merged(res.group, res.lamps, lamp(0xfff2dc, 0.4, 1.3, D), {});
      if (res.aircraft && CBZ.airframes && CBZ.airframes.build) {
        try {
          if (CBZ.airframes.templateSteps) yield* CBZ.airframes.templateSteps(res.aircraft.type);
          const ac = CBZ.airframes.build(res.aircraft.type, { livery: h.livery || null });
          ac.userData.dynamic = true;                    // the batcher must not bake it into the hangar
          ac.userData.inHangar = ap.id;
          // a far version of nothing: an airframe is 36 to 44 draws, and from
          // past 240 m the one in a hangar is a dark shape behind the doors
          // (from the city's streets it was drawn a kilometre off)
          const rig = CBZ.airframes.rig ? CBZ.airframes.rig(ac) : null;
          if (rig) rig.hideBeyond = 240;
          ac.position.set(0, 0.06, res.aircraft.z);
          res.group.add(ac);
        } catch (e) { console.warn("[airport_kit] hangar airframe", e); }
      }
      put3(res, h.lx, h.lz, h.yaw);
    });
    steps.push(function* () {
    for (const s of d.sheds || []) put3(yield* P.shed.steps(glassOpts(s)), s.lx, s.lz, s.yaw);
    if (d.fuel) {
      const res = put3(yield* P.fuelFarm.steps(d.fuel), d.fuel.lx, d.fuel.lz, d.fuel.yaw);
      // a tanker loading at the stand: a real vehicle, parked once the city runs
      const st = res.stands && res.stands[0];
      if (st) {
        const c = Math.cos(d.fuel.yaw || 0), s = Math.sin(d.fuel.yaw || 0);
        const w = ap.toWorldL(d.fuel.lx + st.x * c + st.z * s, d.fuel.lz - st.x * s + st.z * c);
        TANKER_SPOTS[ap.id] = { x: w.x, z: w.z, heading: ap.yaw + (d.fuel.yaw || 0) + st.yaw, root: TANKER_SPOTS[ap.id] ? TANKER_SPOTS[ap.id].root : null, car: TANKER_SPOTS[ap.id] ? TANKER_SPOTS[ap.id].car : null };
      }
    }
    if (d.fire) {
      const res = put3(yield* P.fireStation.steps(glassOpts(d.fire), D), d.fire.lx, d.fire.lz, d.fire.yaw);
      const c = Math.cos(d.fire.yaw || 0), s = Math.sin(d.fire.yaw || 0);
      ap.fire = { bays: res.bays.map(function (b) {
        const lx = d.fire.lx + b.x * c + b.z * s, lz = d.fire.lz - b.x * s + b.z * c;
        const w = ap.toWorldL(lx, lz);
        return { x: w.x, z: w.z, heading: ap.yaw + (d.fire.yaw || 0), open: b.open };
      }) };
    }
    if (d.carpark) put3(yield* P.carPark.steps(glassOpts(d.carpark), D), d.carpark.lx, d.carpark.lz, d.carpark.yaw);
    if (d.rental) put3(yield* P.rentalCanopy.steps(glassOpts(d.rental), D), d.rental.lx, d.rental.lz, d.rental.yaw);
    if (d.asr) put3(yield* P.asr.steps(d.asr, D), d.asr.lx, d.asr.lz, 0);
    if (d.radome) put3(yield* P.radome.steps(d.radome, D), d.radome.lx, d.radome.lz, 0);
    if (d.ulds && d.ulds.length) { const u = yield* P.ulds.steps(D, d.ulds); if (u) ap.placeCols(u, 0, 0, 0); }
    for (const w of d.windsocks || []) yield* P.windsock.steps(D, w[0], w[1], w[2] || 0, D);
    if (d.masts && d.masts.length) yield* P.apronMasts.steps(D, d.masts, D);
    });
    steps.push(function* () {
    // ---- ILS: localizer beyond the stop end, glideslope beside the touchdown
    if (d.ils) {
      const e = ap.ends[d.ils.end || 0];               // the landing threshold
      const sg = e.sign;
      const locD = d.ils.locDist || 300, gsOff = d.ils.gsOffset || 120;
      const loc = yield* P.localizer.steps({ w: Math.min(RW, 36), n: 16 });
      // beyond the OTHER end, facing back down the runway
      put3(loc, -sg * (H0 + locD), 0, sg > 0 ? -Math.PI / 2 : Math.PI / 2);
      const gs = yield* P.glideslope.steps();
      const gside = d.ils.gsSide || -1;
      put3(gs, sg * (H0 - 300), gside * (RW / 2 + gsOff), sg > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
    // ---- approach lighting: MALSR out to 420 m + sequenced flashers, where
    //      the ground and the world let a mast stand
    for (const a of d.approach || []) { yield* rest();
      const e = ap.ends[a.end];
      const sg = e.sign;
      const stations = [];
      const len = a.len || REAL.malsrLen;
      const blocked = function (lx, lz) {
        const w = ap.toWorldL(lx, lz);
        for (const r of city.roads || []) {
          const hw = (r.w || 14) / 2 + 3;
          const hx = r.vertical ? hw : r.len / 2, hz = r.vertical ? r.len / 2 : hw;
          if (Math.abs(w.x - r.x) < hx && Math.abs(w.z - r.z) < hz) return true;
        }
        for (const rg of city.regions || []) {
          if (rg.underlay || rg.name === ap.name) continue;
          if (rg.kind === "circle") { if (Math.hypot(w.x - rg.cx, w.z - rg.cz) < rg.r) return true; }
          else if (w.x > rg.minX && w.x < rg.maxX && w.z > rg.minZ && w.z < rg.maxZ) return true;
        }
        return false;
      };
      const B = ap.bounds;
      // a mast stands on the ground inside the field or on land beyond it; only
      // one out over the sea stands on a pile 3.5 m down (it sank 3.5 m into
      // the farmland past the ends of a field on the continent)
      const inB = function (lx, lz) {
        const w = ap.toWorldL(lx, lz);
        if (w.x > B.minX && w.x < B.maxX && w.z > B.minZ && w.z < B.maxZ) return true;
        const W = CBZ.worldPlan;
        return !!(W && W.landAt && W.landAt(w.x, w.z) > 2);
      };
      for (let dd = REAL.malsrBarStep; dd <= len + 0.1; dd += REAL.malsrBarStep) { yield* rest();
        const lx = sg * (H0 + dd);
        yield* rest(); if (blocked(lx, 0)) continue;
        stations.push({ d: dd, x: lx, z: 0, dirx: sg, dirz: 0, y0: inB(lx, 0) ? 0 : -3.5, kind: Math.abs(dd - 300) < 1 ? "cross" : "bar" });
      }
      const nf = a.flashers == null ? REAL.flashers : a.flashers;
      for (let k = 1; k <= nf; k++) { yield* rest();
        const dd = len + k * REAL.flasherStep, lx = sg * (H0 + dd);
        yield* rest(); if (blocked(lx, 0)) continue;
        stations.push({ d: dd, x: lx, z: 0, dirx: sg, dirz: 0, y0: inB(lx, 0) ? 0 : -3.5, kind: "flash" });
      }
      yield* P.approachLights.steps(D, stations, D);
      // the approach lights at distance (core/lodlights.js): the barrettes
      // steady, the flashers a strobe running toward the threshold twice a
      // second (approachLights' own sequence: far one first, 0.35 s run)
      if (CBZ.lodLights) {
        const far = [], fl = stations.filter(function (q) { return q.kind === "flash"; }).sort(function (a2, b2) { return b2.d - a2.d; });
        for (const q of stations) { yield* rest();
          if (q.kind === "flash") continue;
          const offs = [-1.8, -0.9, 0, 0.9, 1.8];
          if (q.kind === "cross") for (const sgn of [-1, 1]) for (let k = 0; k < 5; k++) offs.push(sgn * (6 + k * 1.5));
          for (const o of offs) { const w = ap.toWorldL(q.x - q.dirz * o, q.z + q.dirx * o); far.push({ x: w.x, y: 1.34, z: w.z, c: 0xfff1d2, s: 0.9, g: 9, f: 35 }); }
        }
        fl.forEach(function (q, i) { const w = ap.toWorldL(q.x, q.z); far.push({ x: w.x, y: 1.34, z: w.z, c: 0xffffff, s: 1.4, g: 14, b: -2, p: 1 - i * (0.7 / fl.length), f: 35 }); });
        CBZ.lodLights.lights("approach:" + ap.id + ":" + e.name, far);
      }
      ap.approach = ap.approach || [];
      ap.approach.push({ end: e.name, stations: stations.length });
    }
    D.userData.airfieldDressing = true;
    // TIER-1 VC MERGE: collapse static airfield dressing & terminal/jet-bridge
    // meshes into vertex-colored merged meshes (~150 -> ~12 calls) while keeping
    // animated lamps/windsocks/radars, glass, and collider refs untouched.
    if (CBZ.mergeStaticSubtree) {
      yield* CBZ.stepped(CBZ.mergeStaticSubtree, CBZ, [D, "af-merged:" + ap.id]);
      if (ap.group) yield* CBZ.stepped(CBZ.mergeStaticSubtree, CBZ, [ap.group, "af-term:" + ap.id]);
    }
    });
    steps.group = function () { return D; };
    return steps;
  }
  // (one part that fails does not take the others with it)
  function* dressParts(ap, spec, city) { for (const f of dressingSteps(ap, spec, city)) { try { yield* f(); } catch (e) { console.error("[airfield] dressing", ap.id, e); } yield* rest(); } }

  function dress(p) {
    const B = p.ap.bounds;
    const pad = 800;
    const rect = { minX: B.minX - pad, maxX: B.maxX + pad, minZ: B.minZ - pad, maxZ: B.maxZ + pad };
    // (a re-run of the freed job starts again at the first step, which
    // makes a new field group: the steps share nothing else)
    const all = function* () { yield* dressParts(p.ap, p.spec, p.city); };
    if (CBZ.sliceAt) CBZ.sliceAt(rect, function () { drain(all()); }, { name: "airfield-dressing:" + p.ap.id, pure: true, gen: all });
    else drain(all());
  }
  if (CBZ.addLandmass) {
    CBZ.addLandmass(function (city) {
      dressedFor = city || null;
      while (pending.length) {
        const p = pending.shift();
        if (p.city !== city) continue;
        dress(p);
      }
    }, 96);
  }
  // a world without that pass (Frontier): each field is dressed as it is raised
  CBZ.airfieldDressAsRaised = function (city) { dressedFor = city || null; };
  CBZ.airfieldDressingPending = function () { return pending.length; };
})();
