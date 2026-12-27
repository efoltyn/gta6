/* ============================================================
   city/kingsport_docks.js — KINGSPORT'S DOCKS, on Kings Harbour.

   The world plan makes Kingsport "the great port on the south coast at the
   Kings River mouth" (src/world/worldplan.js METROS.kingsport), and the
   coast was brought up to the city's south edge for it. Nothing was built
   there: the metro planner's `port` only nudges which superblocks go
   industrial, and the ones by the water came out empty, so the harbour
   shore east of the river mouth was a sand beach below vacant blocks.
   Standing on Kingsport's waterfront you saw no port at all.

   This lays the container terminal on that shore: a concrete quay apron
   following the coast from the river mouth east, four ship-to-shore
   gantry cranes on the quay edge with their booms over the water, rows
   of stacked containers in the yard behind, two transit sheds, and the
   dock road that ties the terminal to Kingsport's south arterial (x -2705)
   on the traffic graph. The quay line is read off the plan's own coast
   (worldPlan.landAt), never typed.

   SECOND PASS (what it looked like from the road and the yard):
     · the apron stood 1.1 m proud of the land as a white block, a step
       along the whole dock road, and nobody stood on it (the ground under
       it was the land's, y 0): people and forklifts were knee-deep in the
       deck. It is laid at grade now, its face following the quay line
       (it was a 10 m staircase along the water);
     · its tones were written for walls and came out snow white and candy
       pastel on flat ground in this sun: the deck is concrete grey, the
       boxes are container colours, the cranes red and white;
     · the transit sheds were blank boxes: they have roller doors on both
       long sides, a man door, a rooflight band;
     · the yard has its slot lines, high-mast lights, a fence along the dock
       road and a gate with a gatehouse at the east end (the fence, lines
       and masts are left out on a phone: CBZ.facadeLite).

   Merged geometry, one mesh per colour (no colour is added for the second
   pass: doors, fence and masts take the cranes' grey, lines the boom's
   white); colliders on the crane legs, the stacks, the sheds, the fence and
   the masts. Landmass order 44 (after the metros plan).

   THE HARBOUR KIT (CBZ.harbourKit, the top of this file) is what the quay
   is built from, and Lowport's fishing harbour (city/lowport_harbour.js)
   is built from the same pieces: the coast walk, the quay at grade with
   its face, fender line, cope and bollards, the merged-by-colour batch.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.addLandmass) return;
  const THREE = window.THREE;
  const BGU = THREE.BufferGeometryUtils;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };

  // =====================================================================
  //  THE HARBOUR KIT
  //    kit.begin(root)               -> H: box / sheet / solid / flush, H.lite
  //    kit.shore(x, z, dx, dz, max)  -> the plan's coast walked from an inland
  //                                     point toward the sea, SETBACK short
  //                                     of it ({x, z}), or null
  //    kit.quay(H, line, inlandOf, sea, o)
  //                                  -> the deck at grade from each line
  //                                     point's inland partner to the line,
  //                                     the face down into the water, the
  //                                     fender line, the cope, a bollard every
  //                                     o.bollard m; returns the segments built
  //  Colours are ones that come out right under this sun: colour management
  //  is off, a hex is linear (0x2e2d2a is a mid concrete grey on the flat,
  //  0x9c9a94 came out snow).
  // =====================================================================
  const QUAY_Y = 0.1, SETBACK = 4;       // deck top (at grade: the land a yard stands on is y 0); quay face this far inland of the plan's shore
  const QCOL = { deck: 0x2e2d2a, face: 0x1a1a18, fender: 0x111111, cope: 0x4c4a45, iron: 0x141516 };
  function begin(root) {
    const geo = {}, cols = CBZ.colliders || null;
    const H = {
      lite: CBZ.facadeLite ? CBZ.facadeLite() : false,
      put: function (col, g) { (geo[col] || (geo[col] = [])).push(g); },
      // a box at (x, y, z), size (w, h, d), turned `rot` about y
      box: function (col, x, y, z, w, h, d, rot) {
        const g = new THREE.BoxGeometry(w, h, d);
        if (rot) g.rotateY(rot);
        g.translate(x, y, z); H.put(col, g);
        // a slab or a step on the ground is stood on, not in
        const top = y + h / 2;
        if (y - h / 2 <= 0.05 && top > 0.02 && top <= 0.46 && Math.min(w, d) >= 0.5 && Math.max(w, d) >= 0.8 && CBZ.platforms) {
          const c = Math.cos(rot || 0), s = -Math.sin(rot || 0), ex = (Math.abs(c) * w + Math.abs(s) * d) / 2, ez = (Math.abs(s) * w + Math.abs(c) * d) / 2;
          const p = { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, top: top };
          if (Math.abs(c) > 1e-3 && Math.abs(s) > 1e-3) p.obb = { cx: x, cz: z, ux: c, uz: s, hl: w / 2, hw: d / 2 };
          CBZ.platforms.push(p);
        }
      },
      // quads [[x,y,z] x4] round their edge, each wound to face (hx, hy, hz)
      sheet: function (col, quads, hx, hy, hz) {
        if (!quads.length) return;
        const pos = [], idx = [];
        for (const q of quads) {
          const e1 = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], e2 = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
          const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          const qq = n[0] * hx + n[1] * hy + n[2] * hz < 0 ? [q[0], q[3], q[2], q[1]] : q;
          const s0 = pos.length / 3; for (const p of qq) pos.push(p[0], p[1], p[2]); idx.push(s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 3);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
        g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
        g.setIndex(idx); g.computeVertexNormals();
        H.put(col, g);
      },
      solid: function (x0, z0, x1, z1, y1, y0) { if (cols) cols.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), y0: y0 || 0, y1: y1 }); },
      flush: function (name) {
        for (const col in geo) {
          const list = geo[col];
          const merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
          const g = merge ? merge(list) : null;
          if (!g) { for (const one of list) root.add(new THREE.Mesh(one, cmat(+col))); continue; }
          const m = new THREE.Mesh(g, cmat(+col));
          m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
          m.name = name; root.add(m);
        }
        for (const k in geo) delete geo[k];
      },
    };
    return H;
  }
  function shore(x, z, dx, dz, max) {
    const P = CBZ.worldPlan;
    if (!P || !P.landAt) return null;
    let t = 0;
    while (P.landAt(x + dx * t, z + dz * t) > 0 && t < (max || 600)) t += 2;
    if (t >= (max || 600)) return null;
    return { x: x + dx * (t - SETBACK), z: z + dz * (t - SETBACK) };
  }
  function quay(H, line, inlandOf, sea, o) {
    o = o || {};
    const top = [], face = [], cope = [], segs = [];
    const minDepth = o.minDepth == null ? 6 : o.minDepth;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], ia = inlandOf(a), ib = inlandOf(b);
      if (Math.min(Math.hypot(a.x - ia.x, a.z - ia.z), Math.hypot(b.x - ib.x, b.z - ib.z)) < minDepth) continue;
      segs.push([a, b]);
      top.push([[ia.x, QUAY_Y, ia.z], [a.x, QUAY_Y, a.z], [b.x, QUAY_Y, b.z], [ib.x, QUAY_Y, ib.z]]);
      face.push([[a.x, QUAY_Y, a.z], [a.x, -4.2, a.z], [b.x, -4.2, b.z], [b.x, QUAY_Y, b.z]]);
      // the cope: the edge stone, a lighter strip along the face
      cope.push([[a.x - sea.x * 0.6, QUAY_Y + 0.025, a.z - sea.z * 0.6], [a.x, QUAY_Y + 0.025, a.z], [b.x, QUAY_Y + 0.025, b.z], [b.x - sea.x * 0.6, QUAY_Y + 0.025, b.z - sea.z * 0.6]]);
      // the fender line, just above the water, square to the face
      const L = Math.hypot(b.x - a.x, b.z - a.z), ang = Math.atan2(b.z - a.z, b.x - a.x);
      H.box(QCOL.fender, (a.x + b.x) / 2 + sea.x * 0.15, -0.2, (a.z + b.z) / 2 + sea.z * 0.15, L - 1, 0.6, 0.3, -ang);
    }
    H.sheet(QCOL.deck, top, 0, 1, 0); H.sheet(QCOL.face, face, sea.x, 0, sea.z);
    if (segs.length && CBZ.registerDrawnGround) CBZ.registerDrawnGround(top.map(function (q) { return { p: [q[0][0], q[0][2], q[1][0], q[1][2], q[2][0], q[2][2], q[3][0], q[3][2]], y: QUAY_Y }; }), { name: "quay " + Math.round(line[0].x) + "," + Math.round(line[0].z) });
    // (o.liteBare: on a phone the cope and the bollards are left out, so a
    // quay that had neither costs it nothing more)
    if (H.lite && o.liteBare) return segs;
    H.sheet(QCOL.cope, cope, 0, 1, 0);
    // the bollards, a cast-iron post with its cap 0.9 m in from the edge
    const every = (o.bollard || 12) * (H.lite ? 2 : 1);
    let run = every / 2;
    for (const sg of segs) {
      const a = sg[0], b = sg[1], L = Math.hypot(b.x - a.x, b.z - a.z);
      for (; run < L; run += every) {
        const t = run / L, x = a.x + (b.x - a.x) * t - sea.x * 0.9, z = a.z + (b.z - a.z) * t - sea.z * 0.9;
        H.box(QCOL.iron, x, QUAY_Y + 0.3, z, 0.34, 0.6, 0.34);
        H.box(QCOL.iron, x, QUAY_Y + 0.62, z, 0.5, 0.1, 0.5);
      }
      run -= L;
    }
    return segs;
  }
  /* THE BERTH IS DREDGED TO THE FACE (kit.berth). The face stands on the
     plan's coast, but the continent's own coast wanders up to 65 m off that
     line (its ragged-coast noise) and the regions behind a quay hold land 8 m
     past their edge, so in front of Kingsport's face lay 15 to 45 m of sand
     and the ship was moored on it. A berth is dredged: deep water right up to
     the wall, the full length of the quay. So the quay registers its water:
       · one `path` water body along the face (city/continent.js carves it,
         and inland water wins over a region's hold), from BEHIND m under the
         deck out to OUT m in front of the face. The water line sits under the
         deck on purpose: the sea's land cut is read off ~28 m texels, and a
         water line AT the face would still leave sand in front of it where a
         texel rounds inland;
       · a deck band over the deck's outer metres (city/waterfield.js), so
         the field's water under the deck is stood on, not swum in;
       · the wall face as a collider below the deck, so a swimmer meets the
         stone and is offered the climb-out instead of drifting in under it.
     `segs` are quay()'s built segments; `sea` the unit normal out to sea.
     Change what this registers and re-run tools/city-slice-trace.mjs (a
     streamed boot replays a far builder's water bodies from the manifest). */
  function berth(city, segs, sea, o) {
    o = o || {};
    if (!city || !segs || !segs.length) return null;
    const BEHIND = o.behind == null ? 14 : o.behind, OUT = o.out == null ? 70 : o.out;
    const pts = [segs[0][0]];
    for (const sg of segs) {
      const last = pts[pts.length - 1];
      if (Math.hypot(sg[0].x - last.x, sg[0].z - last.z) > 0.5) pts.push(sg[0]);   // a gap: bridge it
      pts.push(sg[1]);
    }
    const C = (OUT - BEHIND) / 2, half = (OUT + BEHIND) / 2;
    const cl = pts.map(function (p) { return { x: p.x + sea.x * C, z: p.z + sea.z * C }; });
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of cl) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    const body = { kind: "path", name: o.name || "berth", berth: true, pts: cl, half: half,
      bbox: { minX: minX - half, maxX: maxX + half, minZ: minZ - half, maxZ: maxZ + half },
      minX: minX - half, maxX: maxX + half, minZ: minZ - half, maxZ: maxZ + half };
    if (o.water !== false) (city.waterBodies = city.waterBodies || []).push(body);
    if (o.deck === false) return body;
    const DECK = BEHIND + 2;
    if (CBZ.waterDeckBand) {
      CBZ.waterDeckBand({ name: (o.name || "berth") + " deck",
        inner: pts.map(function (p) { return { x: p.x - sea.x * DECK, z: p.z - sea.z * DECK }; }),
        outer: pts.map(function (p) { return { x: p.x + sea.x * 0.6, z: p.z + sea.z * 0.6 }; }) });
    }
    if (CBZ.colliders) {
      for (const sg of segs) {
        const a = sg[0], b = sg[1], L = Math.hypot(b.x - a.x, b.z - a.z);
        if (!(L > 0.5)) continue;
        const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, T = 2.3;
        // from 2 m behind the face to 0.3 m in front of it, under the deck
        const cx = (a.x + b.x) / 2 + sea.x * (0.3 - T / 2), cz = (a.z + b.z) / 2 + sea.z * (0.3 - T / 2);
        const c = CBZ.orientedCollider ? CBZ.orientedCollider(cx, cz, T / 2, L / 2 + 0.2, Math.atan2(ux, uz), -30, -0.06)
          : { minX: Math.min(a.x, b.x) - 0.3, maxX: Math.max(a.x, b.x) + 0.3, minZ: Math.min(a.z, b.z) - 0.3, maxZ: Math.max(a.z, b.z) + 0.3, y0: -30, y1: -0.06 };
        c.noCam = true;
        CBZ.colliders.push(c);
      }
    }
    return body;
  }
  /* EVERY WORD OF A PLACE ON ONE SHEET (kit.words): one picture, one mesh, one
     draw, lit by the day like the wood it is painted on. words: [{ t, x, y, z,
     r (turned about y; 0 faces +z), w, h, bg (a css colour, or null: the
     letters alone) }]. A label apiece (makeLabelSprite) is two draws each. */
  function words(root, list, name) {
    if (!list.length) return null;
    const W0 = 512, RH = Math.min(96, W0 / list.length | 0), pos = [], uv = [], nor = [], ix = [];
    const px = list.map(function (q) { const k = Math.min(RH - 4, (W0 - 4) * q.h / q.w); return [k * q.w / q.h, k]; });
    const paint = function (c) {
      c.clearRect(0, 0, W0, W0); c.textAlign = "center"; c.textBaseline = "middle";
      list.forEach(function (q, i) {
        const w = px[i][0], h = px[i][1], y = i * RH + 2;
        if (q.bg) { c.fillStyle = q.bg; c.fillRect(0, y - 2, w + 4, h + 4); }
        const fs = Math.round(h * 0.72); c.font = "bold " + fs + "px Georgia, serif";
        const tw = c.measureText(q.t).width || 1; if (tw > w * 0.92) c.font = "bold " + Math.floor(fs * w * 0.92 / tw) + "px Georgia, serif";
        c.fillStyle = q.fg || "#f0ecdc"; c.fillText(q.t, 2 + w / 2, y + h * 0.53);
      });
    };
    list.forEach(function (q, i) {
      const c = Math.cos(q.r), n = Math.sin(q.r), o = pos.length / 3, u1 = (px[i][0] + 2) / W0, v0 = 1 - (i * RH + 2 + px[i][1]) / W0, v1 = 1 - (i * RH + 2) / W0;
      for (const k of [[-1, -1, 2 / W0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, 2 / W0, v1]]) { pos.push(q.x + c * k[0] * q.w / 2, q.y + k[1] * q.h / 2, q.z - n * k[0] * q.w / 2); nor.push(n, 0, c); uv.push(k[2], k[3]); }
      ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    let t = null;
    if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(W0, W0, paint, { name: name });
    else { const cv = document.createElement("canvas"); cv.width = cv.height = W0; paint(cv.getContext("2d")); t = new THREE.CanvasTexture(cv); }
    t.anisotropy = 4;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    m.name = name; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
    return m;
  }
  CBZ.harbourKit = { begin: begin, shore: shore, quay: quay, berth: berth, words: words, QUAY_Y: QUAY_Y, SETBACK: SETBACK, COL: QCOL };

  // =====================================================================
  //  KINGSPORT'S CONTAINER TERMINAL
  // =====================================================================
  const X0 = -3190, X1 = -2740;          // the quay: from just east of where the Kings River fans out (its last meander reaches x -3235) east
  const ROAD_Z = 4600, ROAD_X = -2705;   // the dock road, and the arterial it leaves
  const COL = { rail: 0x2a2a2a, red: 0x6a1a0e, white: 0x8c8c88, grey: 0x2e3034, shed: 0x3b4044, shedRoof: 0x24282b };
  const BOXC = [0x0c1e3a, 0x3a0e06, 0x0a2412, 0x4a3004, 0x5a5a55, 0x5a1e04];   // six, as before: one draw each
  function shoreZ(x) { const p = shore(x, ROAD_Z, 0, 1, 600); return p ? p.z : null; }
  const APRON_Z = ROAD_Z + 6;
  // the quay line every 10 m off the plan's coast, and the stretches of it
  // deep enough to build (quay()'s own rule: 6 m of apron behind the face)
  function quayLine() {
    const line = [];
    for (let x = X0; x <= X1 + 0.1; x += 10) { const z = shoreZ(x); if (z != null) line.push({ x: x, z: z }); }
    if (line.length < 4) return null;
    const segs = [];
    for (let i = 0; i + 1 < line.length; i++) if (Math.min(line[i].z, line[i + 1].z) - APRON_Z >= 6) segs.push([line[i], line[i + 1]]);
    return { line: line, segs: segs };
  }

  CBZ.addLandmass(function (city) {
    if (!city || !city.root || !CBZ.worldPlan || !CBZ.worldPlan.landAt) return;
    if (CBZ.worldPlan.landAt(X0, ROAD_Z) < 20) return;        // the coast is not where this file was written for
    const root = city.root;
    const H = begin(root), LITE = H.lite;
    const box = H.box, solid = H.solid;

    // ---- the quay line, every 10 m
    const QL = quayLine();
    if (!QL) return;
    const line = QL.line;
    let maxZ = -1e9; for (const p of line) maxZ = Math.max(maxZ, p.z);
    const zAt = function (x) {
      const k = Math.max(0, Math.min(line.length - 2, Math.floor((x - X0) / 10)));
      const a = line[k], b = line[k + 1];
      return a.z + (b.z - a.z) * Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x || 1)));
    };

    // ---- the apron: the deck from the dock road's kerb to the quay line, at
    //      grade, and the quay face down into the water along that line
    const segs = quay(H, line, function (p) { return { x: p.x, z: APRON_Z }; }, { x: 0, z: 1 }, { bollard: 15, liteBare: true });
    if (!segs.length) return;
    // the berth's deck over the dredged water, and its face (the water itself
    // is the builder below)
    berth(city, segs, { x: 0, z: 1 }, { name: "Kingsport Berth", water: false });
    const ax0 = segs[0][0].x, ax1 = segs[segs.length - 1][1].x;
    if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: X0, maxX: X1, minZ: ROAD_Z - 10, maxZ: maxZ, pad: 8, name: "kingsport docks" });

    // ---- the cranes: legs on the quay, the boom out over the water,
    //      turned square to the quay face where each stands
    // a square bar from one point to another
    const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sq = new THREE.Quaternion();
    const strut = function (col, a, b, t) {
      _sa.set(a[0], a[1], a[2]); _sb.set(b[0], b[1], b[2]);
      const L = _sa.distanceTo(_sb), g = new THREE.BoxGeometry(t, t, L);
      _sq.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _sb.clone().sub(_sa).normalize());
      g.applyQuaternion(_sq); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      H.put(col, g);
    };
    const CRANES = [-3120, -3030, -2940, -2850];
    for (const cx of CRANES) {
      const k = Math.max(0, Math.min(line.length - 2, Math.round((cx - X0) / 10)));
      const a = line[k], b = line[k + 1];
      const ang = Math.atan2(b.z - a.z, b.x - a.x);               // along the quay
      const zq = a.z + (b.z - a.z) * ((cx - a.x) / (b.x - a.x || 1));
      const ux = Math.cos(ang), uz = Math.sin(ang), nx = -uz, nz = ux;   // n: out over the water (+z side)
      const at = function (u, v) { return { x: cx + ux * u + nx * v, z: zq + uz * u + nz * v }; };
      const rot = -ang;
      // four legs + yellow safety bogie feet + diagonal portal bracing
      for (const u of [-9, 9]) for (const v of [-6, -30]) {
        const p = at(u, v);
        box(COL.red, p.x, 16, p.z, 1.4, 32, 1.4, rot);
        box(0xd9a21b, p.x, QUAY_Y + 0.9, p.z, 2.1, 1.6, 2.2, rot);      // safety bogie bumper
        solid(p.x - 1, p.z - 1, p.x + 1, p.z + 1, 32);
      }
      // portal beams, sill beams, and side cross-bracing
      for (const v of [-6, -30]) {
        const p = at(0, v);
        box(COL.red, p.x, 31.5, p.z, 20, 1.6, 1.6, rot);
        box(COL.red, p.x, 9, p.z, 20, 1.1, 1.1, rot);
        box(COL.red, p.x, 20.2, p.z, 20, 0.7, 0.7, rot);
      }
      for (const u of [-9, 9]) {
        const p = at(u, -18);
        box(COL.red, p.x, 31.5, p.z, 1.6, 1.6, 25, rot);
        box(COL.red, p.x, 15.5, p.z, 0.8, 0.8, 25, rot);
      }
      // boom girder + underside trolley rail
      const B = at(0, -30 + (72 / 2) - 22 + 14);
      box(COL.white, B.x, 36, B.z, 3.2, 2.2, 72, rot);
      box(COL.grey, B.x, 34.7, B.z, 2.0, 0.4, 72, rot);
      /* THE TOP, AS A QUAY CRANE CARRIES IT. The stays were flat bars hung in
         the air like stairs, the apex stood on two posts that stood on
         nothing, nothing held the boom over the portal and the spreader hung
         four metres under the cab by itself. Now: hangers carry the girder on
         the two portal beams; an A-frame rises from the same beams to the
         apex; two pairs of stays run from the apex out to the boom; the
         spreader is on its ropes. */
      const P3 = function (u, y, v) { const p = at(u, v); return [p.x, y, p.z]; };
      const APEX = -14, YA = 56, BT = 37.1;                            // apex over v -14; the girder's top
      for (const v of [-6, -30]) for (const u of [-1.25, 1.25]) { const p = at(u, v); box(COL.red, p.x, 33.6, p.z, 0.5, 2.7, 0.7, rot); }
      for (const u of [-1, 1]) {
        strut(COL.red, P3(u * 7.5, 32.2, -6), P3(u * 2.2, YA, APEX), 1.05);
        strut(COL.red, P3(u * 7.5, 32.2, -30), P3(u * 2.2, YA, APEX), 0.85);
        for (const v of [11, 31.5]) strut(COL.white, P3(u * 1.9, YA + 0.2, APEX), P3(u * 1.35, BT, v), 0.3);
        for (const v of [11, 31.5]) { const p = at(u * 1.35, v); box(COL.red, p.x, BT + 0.1, p.z, 0.45, 0.6, 1.1, rot); }      // the lugs they pin to
      }
      { const p = at(0, APEX); box(COL.red, p.x, YA + 0.3, p.z, 6.2, 1.3, 1.7, rot); }
      const M = at(0, -32);
      box(COL.grey, M.x, 39.7, M.z, 8.2, 5.2, 10.2, rot);
      box(COL.white, M.x, 42.4, M.z, 8.6, 0.35, 10.6, rot);
      const T = at(0, 20);
      box(COL.grey, T.x, 33.4, T.z, 4.2, 2.4, 5.2, rot);
      box(0x203848, T.x, 31.6, T.z, 2.4, 1.3, 2.4, rot);                // glazed operator cab under trolley
      box(0xd9a21b, T.x, 26.5, T.z, 11.5, 0.9, 2.5, rot);               // yellow spreader bar on its ropes
      box(COL.red, T.x, 27.2, T.z, 3.6, 0.55, 1.9, rot);                // the headblock over it
      for (const u of [-1.6, 1.6]) for (const v of [-0.8, 0.8]) strut(COL.rail, P3(u, 27.4, 20 + v), P3(u, 32.3, 20 + v), 0.07);
      for (const u of [-5.5, 5.5]) for (const v of [-1.05, 1.05]) { const p = at(u, 20 + v); box(0xd9a21b, p.x, 25.85, p.z, 0.3, 0.5, 0.3, rot); }      // its corner locks
      // the rails the crane runs on
      for (const v of [-6, -30]) {
        const p = at(0, v); box(COL.rail, p.x, QUAY_Y + 0.05, p.z, 120, 0.12, 0.4, rot);
      }
    }

    // ---- the container stacks: rows behind the cranes' landward rail,
    //      blocks of 6 x 4 boxes, one to four high, with the slot lines
    //      painted round them and a high mast lighting each gap
    let seed = 7;
    const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    /* THE YARD IS FULL. It was two blocks of six rows by the gate road, and
       the apron between them and the cranes was bare concrete: a container
       terminal with nowhere to put a container. A terminal's yard is blocks
       the width of one stacking crane (six rows), one behind the other from
       the road to the crane lane, with a truck lane between each band of
       blocks and between blocks along the quay; it stops 10 m short of the
       cranes' landward rail so the quay crane lane stays clear (the cranes'
       legs stand 6 and 30 m back from the face). */
    /* THE BOXES ARE CONTAINERS. They were flat-coloured cuboids. Now each is
       an ISO container (city/railstock.js: corrugated walls, corner posts and
       castings, rails, a door end with its lock rods), 40 ft mostly, a slot
       here and there holding two 20 ft stacks (a 20 never stands under a 40),
       one stack block's door ends all facing the same way, in the lines'
       and the leasing pools' colours with some sun fade. Each block is one
       THREE.LOD: the detailed boxes near, banded ones to 420 m, plain ones
       past that, one instanced draw a level. */
    const blocks = [], stackSets = [];
    const RS = CBZ.railStock, CT = RS && RS.CONT;
    const ROWS = 6, BAND = ROWS * 3.2, LANE_Z = 11, BLK_W = 78, LANE_X = 14;
    for (let bx = X0 + 20; bx + BLK_W < X1 - 155; bx += BLK_W + LANE_X) {
      let zTop = 1e9;
      for (let x = bx; x <= bx + BLK_W + 0.1; x += 10) {
        const k = Math.max(0, Math.min(line.length - 1, Math.round((x - X0) / 10)));
        zTop = Math.min(zTop, line[k].z - 40);                          // landward of the crane rail
      }
      for (let z0 = APRON_Z + 8; z0 + BAND <= zTop; z0 += BAND + LANE_Z) {
        // the door ends (+z) of a column of blocks all face one way, and two
        // neighbouring columns face each other across the lane between them
        const col = Math.round((bx - (X0 + 20)) / (BLK_W + LANE_X));
        const doorYaw = (col % 2) ? Math.PI / 2 : -Math.PI / 2;
        const set = [];
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < 6; c++) {
          const xc = bx + c * 13 + 6.1, zc = z0 + r * 3.2 + 1.2;
          if (!CT) {
            const h = 1 + ((rnd() * 4) | 0);
            for (let l = 0; l < h; l++) box(BOXC[(rnd() * BOXC.length) | 0], xc, QUAY_Y + 1.3 + l * 2.6, zc, 12.2, 2.59, 2.4);       // (a box is as high as its place in the stack: each hung ten centimetres over the one below)
            continue;
          }
          const twenty = rnd() < 0.16;
          const stacks = twenty ? [[xc - (CT.L20 + 0.08) / 2, 20], [xc + (CT.L20 + 0.08) / 2, 20]] : [[xc, 40]];
          for (const st of stacks) {
            const h = 1 + ((rnd() * 4) | 0);
            for (let l = 0; l < h; l++) set.push({ x: st[0], y: QUAY_Y + l * CT.H, z: zc, len: st[1], col: RS.containerPaint(rnd(), rnd() * rnd()) });
          }
        }
        if (set.length) stackSets.push({ yaw: doorYaw, cx: bx + BLK_W / 2, cz: z0 + BAND / 2, boxes: set });
        solid(bx, z0, bx + BLK_W, z0 + BAND, QUAY_Y + 10.5);
        blocks.push({ x0: bx, x1: bx + BLK_W, z0: z0, z1: z0 + BAND });
      }
    }
    if (stackSets.length) {
      const phone = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice;
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(mat, 0.10);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), col = new THREE.Color();
      const G = new THREE.Group(); G.name = "kingsport-container-stacks";
      for (const S of stackSets) {
        const lod = new THREE.LOD();
        lod.position.set(S.cx, 0, S.cz);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), S.yaw);
        const levels = [["near", 0], ["mid", phone ? 45 : 100], ["far", 420]];
        for (const [lv, dist] of levels) {
          const grp = new THREE.Group();
          for (const len of [40, 20]) {
            const mine = S.boxes.filter(function (b) { return b.len === len; });
            if (!mine.length) continue;
            const im = new THREE.InstancedMesh(RS.container(lv, { len: len, lean: phone }), mat, mine.length);
            im.name = "containers-" + len + "-" + lv;
            mine.forEach(function (b, i) {
              p.set(b.x - S.cx, b.y, b.z - S.cz); m4.compose(p, q, one); im.setMatrixAt(i, m4);
              col.setRGB(b.col[0], b.col[1], b.col[2]); im.setColorAt(i, col);
            });
            im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
            im.computeBoundingSphere();
            im.castShadow = lv === "near"; im.receiveShadow = true;
            grp.add(im);
          }
          lod.addLevel(grp, dist);
        }
        G.add(lod);
      }
      root.add(G);
      CBZ._kingsportStacks = { blocks: stackSets.length, boxes: stackSets.reduce(function (n, S) { return n + S.boxes.length; }, 0) };
    }
    if (!LITE) {
      const slotGeos = [];
      const PY1 = QUAY_Y + 0.016, PY2 = QUAY_Y + 0.032;
      const addFlatLine = function (x, y, z, w, d) {
        const g = new THREE.PlaneGeometry(w, d);
        g.rotateX(-Math.PI / 2); g.translate(x, y, z);
        slotGeos.push(g);
      };
      for (const b of blocks) {
        // the slot lines: one between every row, the bay ends across them (16 mm step prevents intersection z-fighting)
        for (let z = b.z0 - 0.2; z <= b.z1 + 0.01; z += 3.2) addFlatLine((b.x0 + b.x1) / 2, PY1, z, b.x1 - b.x0 + 0.6, 0.14);
        for (let c = 0; c <= 6; c++) addFlatLine(b.x0 + c * 13 - 0.35, PY2, (b.z0 + b.z1) / 2 - 0.2, 0.14, b.z1 - b.z0);
      }
      if (slotGeos.length) {
        const merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
        const sg = merge ? merge(slotGeos) : null;
        if (sg) {
          const sm = cmat(COL.white).clone();
          sm.polygonOffset = true; sm.polygonOffsetFactor = -1; sm.polygonOffsetUnits = -4;
          const m = new THREE.Mesh(sg, sm);
          m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
          m.name = "kingsport-slot-lines"; root.add(m);
          for (const g of slotGeos) g.dispose();
        }
      }
      // the masts: one at each gap between the blocks and one at each end
      const mx = [];
      // (one per lane between block columns, not per block: the yard is
      // several bands deep now and a pair of bands in one column has no gap)
      const colsX = []; for (const b of blocks) if (!colsX.some((c) => c.x0 === b.x0)) colsX.push(b);
      if (colsX.length) { mx.push(colsX[0].x0 - 8); for (let i = 0; i + 1 < colsX.length; i++) mx.push((colsX[i].x1 + colsX[i + 1].x0) / 2); mx.push(colsX[colsX.length - 1].x1 + 8); }
      for (const x of mx) {
        const z = APRON_Z + 14;
        box(COL.grey, x, 14, z, 0.6, 28, 0.6);
        box(COL.grey, x, 28.2, z, 4.2, 0.4, 1.4);
        box(COL.white, x, 27.85, z, 3.8, 0.3, 1.0);                       // the lamp heads' glass
        solid(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 28);
      }
    }

    // ---- two transit sheds at the east end, by the gate: steel sheds with
    //      a roller door every 12 m on both long sides, a man door, and a
    //      band of rooflights down the ridge line
    for (const s of [{ x: X1 - 70, w: 60 }, { x: X1 - 140, w: 50 }]) {
      const z0 = APRON_Z + 10, z1 = Math.min(zAt(s.x) - 44, z0 + 40);
      if (z1 - z0 < 16) continue;
      const zc = (z0 + z1) / 2, D = z1 - z0;
      /* A SHED YOU CAN DRIVE INTO. It was a solid block with its roller doors
         painted on: from the yard you saw doors, and walked into a wall. Now
         the walls are built round real door openings (one door a side stands
         rolled up), and inside are the portal frames that hold the roof, rows
         of pallet racking with goods on the pallets, and the painted aisles. */
      const SJ = CBZ.baseFitout && CBZ.baseFitout.job ? CBZ.baseFitout.job(root, function (x, z) { return { x: x, y: 0, z: z }; }, null) : null;
      if (SJ) {
        const pen = SJ.pen, F = SJ.F, ctx = SJ.ctx, Y = QUAY_Y, T = 0.25, WH = 10;
        SJ.mat("wall", cmat(COL.shed)); SJ.mat("roofU", cmat(COL.shedRoof));
        const n = Math.max(2, Math.floor(s.w / 12));
        for (const sg of [-1, 1]) {
          const ops = [];
          for (let k = 0; k < n; k++) {
            const x = -s.w / 2 + (k + 0.5) * s.w / n;
            const open = k === (sg < 0 ? 1 : n - 2);
            ops.push({ a: x - 2.5, b: x + 2.5, y0: 0, y1: 5.5, solid: !open });
          }
          pen.push(s.x, Y, sg < 0 ? z0 + T / 2 : z1 - T / 2, 0); F.wall(pen, ctx, -s.w / 2, s.w / 2, WH, T, ops, "wall"); pen.pop();
          pen.push(s.x + sg * (s.w / 2 - T / 2), Y, zc, -Math.PI / 2); F.wall(pen, ctx, -D / 2 + T, D / 2 - T, WH, T, [], "wall"); pen.pop();
          // the curtains: shut doors drawn down, the open one rolled up in its box
          for (let k = 0; k < n; k++) {
            const x = s.x - s.w / 2 + (k + 0.5) * s.w / n, zf = sg < 0 ? z0 - 0.07 : z1 + 0.07;
            const open = k === (sg < 0 ? 1 : n - 2);
            if (!open) box(COL.grey, x, QUAY_Y + 2.75, zf, 5, 5.5, 0.14);
            box(COL.shedRoof, x, QUAY_Y + 5.75, zf + sg * 0.12, 5.6, 0.5, 0.36);
            for (const gx of [-2.6, 2.6]) box(COL.grey, x + gx, QUAY_Y + 2.75, zf, 0.16, 5.5, 0.2);   // the guides
          }
        }
        pen.box("roofU", s.w - 0.4, 0.05, D - 0.4, s.x, Y + WH - 0.05, zc);                   // the roof's underside
        pen.box("conc", s.w - 0.5, 0.02, D - 0.5, s.x, Y + 0.025, zc);                        // the slab (top Y+0.035)
        // the portal frames: a column each side every 6 m and the rafter across
        for (let x = -s.w / 2 + 6; x < s.w / 2 - 1; x += 6) {
          for (const zz of [z0 + 0.5, z1 - 0.5]) { pen.box("frame", 0.4, WH - 0.2, 0.3, s.x + x, Y + (WH - 0.2) / 2, zz); ctx.solid(s.x + x, zz, 0.45, 0.35, Y, Y + WH); }
          pen.box("frame", 0.25, 0.6, D - 0.8, s.x + x, Y + WH - 0.45, zc);
        }
        for (let k = 0; k < 3; k++) pen.box("lit", 0.4, 0.05, D - 6, s.x - s.w / 4 + k * s.w / 4, Y + WH - 0.8, zc);
        // pallet racking: rows along x, an aisle down the middle and at both doors' lines
        if (!LITE) {
          const rowZ = [z0 + 7.5, zc - 2.0, zc + 2.0, z1 - 7.5].filter(function (z, i, a) { return z > z0 + 6 && z < z1 - 6 && (i === 0 || Math.abs(z - a[i - 1]) > 2); });
          let seed = (s.x * 7) | 0;
          for (const rz of rowZ) {
            const x0 = s.x - s.w / 2 + 3, x1 = s.x + s.w / 2 - 3;
            const bays = Math.floor((x1 - x0) / 2.8);
            for (let i = 0; i <= bays; i++) {
              const ux = x0 + i * 2.8;
              for (const dz of [-0.55, 0.55]) pen.box("orange", 0.09, 6.2, 0.09, ux, Y + 3.1, rz + dz);
              if (i % 2 === 0) for (let h = 1; h < 6; h += 1.2) pen.box("steel", 0.04, 0.04, 1.1, ux, Y + h, rz, 0, 0.6);
              if (i === bays) break;
              for (const ly of [0.15, 2.15, 4.15]) {
                for (const dz of [-0.55, 0.55]) pen.box("orange", 2.7, 0.12, 0.08, ux + 1.4, Y + ly + 0.06, rz + dz);
                for (let p = 0; p < 2; p++) {
                  seed = (seed * 16807 + 11) % 2147483647;
                  if (seed % 7 === 0) continue;
                  const px = ux + 0.72 + p * 1.36, py = Y + ly + 0.12;
                  pen.box("wood", 1.2, 0.14, 1.0, px, py + 0.07, rz);
                  const kind = seed % 3, gh = 0.9 + (seed % 5) * 0.12;
                  pen.box(kind === 0 ? "paper" : kind === 1 ? "cardboard" : "wrap", 1.12, gh, 0.94, px, py + 0.14 + gh / 2, rz);
                }
              }
            }
            ctx.solid((x0 + x1) / 2, rz, x1 - x0, 1.3, Y, Y + 6.3);
          }
          // the aisle lines on the slab
          for (const rz of rowZ) for (const dz of [-1.4, 1.4]) pen.box("yellow", s.w - 6, 0.01, 0.1, s.x, Y + 0.055, rz + dz);
        }
        const ym = cmat(0xc9a020).clone();
        ym.polygonOffset = true; ym.polygonOffsetFactor = -1; ym.polygonOffsetUnits = -4;
        SJ.mat("yellow", ym);
        SJ.mat("orange", cmat(0xc0561c)); SJ.mat("cardboard", cmat(0x9b7a4e)); SJ.mat("wrap", cmat(0xb9c1c4));
        SJ.flush("kingsport-shed");
        box(COL.shedRoof, s.x, QUAY_Y + 10.4, zc, s.w + 1, 0.8, D + 1);
        box(COL.white, s.x, QUAY_Y + 10.85, zc, s.w - 6, 0.12, 3);
        solid(s.x - s.w / 2, z0, s.x + s.w / 2, z1, QUAY_Y + 10.8, QUAY_Y + 9.95);
        continue;
      }
      box(COL.shed, s.x, QUAY_Y + 5, zc, s.w, 10, D);
      box(COL.shedRoof, s.x, QUAY_Y + 10.4, zc, s.w + 1, 0.8, D + 1);
      box(COL.white, s.x, QUAY_Y + 10.85, zc, s.w - 6, 0.12, 3);           // rooflights
      const n = Math.max(2, Math.floor(s.w / 12));
      for (const sg of [-1, 1]) {
        const zf = sg < 0 ? z0 - 0.07 : z1 + 0.07;
        for (let k = 0; k < n; k++) {
          const x = s.x - s.w / 2 + (k + 0.5) * s.w / n;
          box(COL.grey, x, QUAY_Y + 2.75, zf, 5, 5.5, 0.14);                // the roller door
          box(COL.shedRoof, x, QUAY_Y + 5.75, zf + sg * 0.12, 5.6, 0.5, 0.36); // its box over the opening
        }
        box(COL.grey, s.x - s.w / 2 + 2.2, QUAY_Y + 1.05, zf, 1.0, 2.1, 0.14);  // the man door
      }
      solid(s.x - s.w / 2, z0, s.x + s.w / 2, z1, QUAY_Y + 10);
    }

    // ---- the fence along the dock road, and the gate at the east end with
    //      its gatehouse and barrier (the lorries come in off the arterial)
    const GX0 = X1 - 34, GX1 = X1 - 18, FZ = APRON_Z + 1.2;
    /* THE TRUCK GATE. It was a 3 m white box beside the opening with a dark
       rectangle for a window, a slab for a roof and one bar lying across
       16 m. A terminal gate is a check-in plaza: an inbound and an outbound
       lane either side of a kerbed island, a canopy over both on four
       columns, a glazed booth on the island facing each lane, and a lift
       barrier per lane on its own post with a counterweight. */
    {
      const GL = { conc: 0x55534d, kerb: 0x6d6a63, steel: 0x3a3d40, deck: 0x8a8c8e, frame: 0x22262a,
        red: 0x8a1a12, white: 0xb8b8b2, yellow: 0xa8780c, paint: 0x9a9a94 };
      const gx = (GX0 + GX1) / 2, zc = FZ + 9, ZL = 16;                     // the plaza runs 16 m in from the fence
      // the island between the lanes: a kerbed concrete strip with yellow nose ends
      box(GL.kerb, gx, QUAY_Y + 0.09, zc, 2.2, 0.18, ZL - 2);
      box(GL.yellow, gx, QUAY_Y + 0.1, zc - ZL / 2 + 0.6, 2.25, 0.2, 0.5);
      box(GL.yellow, gx, QUAY_Y + 0.1, zc + ZL / 2 - 0.6, 2.25, 0.2, 0.5);
      // This kerb is a step you can land on when leaving the booth.
      (CBZ.platforms ||= []).push({minX: gx - 1.1, minZ: zc - ZL / 2 + 1,
        maxX: gx + 1.1, maxZ: zc + ZL / 2 - 1, top: QUAY_Y + 0.18});
      // lane lines and stop bars (trimmed clear of edge lines, polygonOffset decal)
      {
        const gatePaint = [];
        const gp = function (x, z, w, d) {
          const g = new THREE.PlaneGeometry(w, d);
          g.rotateX(-Math.PI / 2); g.translate(x, QUAY_Y + 0.016, z);
          gatePaint.push(g);
        };
        for (const sx of [GX0 + 0.3, GX1 - 0.3]) gp(sx, zc, 0.15, ZL);
        const wIn = (gx - 1.1) - (GX0 + 0.375), wOut = (GX1 - 0.375) - (gx + 1.1);
        gp(GX0 + 0.375 + wIn / 2, zc - 3.2, wIn, 0.4);
        gp(gx + 1.1 + wOut / 2, zc + 3.2, wOut, 0.4);
        const merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
        const gg = merge ? merge(gatePaint) : null;
        if (gg) {
          const gm = cmat(GL.paint).clone();
          gm.polygonOffset = true; gm.polygonOffsetFactor = -1; gm.polygonOffsetUnits = -4;
          const m = new THREE.Mesh(gg, gm);
          m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
          m.name = "kingsport-gate-lines"; root.add(m);
          for (const g of gatePaint) g.dispose();
        }
      }
      // the canopy: four columns on the lane edges, two deep beams, a deck and a fascia
      const CH = 6.2;
      for (const cx of [GX0 - 0.4, GX1 + 0.4]) for (const cz of [zc - 5.5, zc + 5.5]) {
        box(GL.steel, cx, QUAY_Y + CH / 2, cz, 0.4, CH, 0.4);
        box(GL.conc, cx, QUAY_Y + 0.25, cz, 0.9, 0.5, 0.9);
        solid(cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3, CH);
      }
      for (const cz of [zc - 5.5, zc + 5.5]) box(GL.steel, gx, QUAY_Y + CH + 0.3, cz, GX1 - GX0 + 1.4, 0.6, 0.35);
      box(GL.deck, gx, QUAY_Y + CH + 0.7, zc, GX1 - GX0 + 3, 0.22, 13);
      box(GL.white, gx, QUAY_Y + CH + 0.55, zc - 6.55, GX1 - GX0 + 3, 0.7, 0.1);
      box(GL.white, gx, QUAY_Y + CH + 0.55, zc + 6.55, GX1 - GX0 + 3, 0.7, 0.1);
      // the booth on the island: plinth, solid lower walls, a glass band all
      // round in corner posts, a sliding window to each lane, a door at the
      // yard end, an overhanging roof
      const BW = 1.8, BL = 3.0, by = QUAY_Y + 0.18;
      box(GL.conc, gx, by + 0.1, zc, BW + 0.2, 0.2, BL + 0.2);
      // Side counters clear a folder, the open rear doorway clears a
      // person. The roof stands high enough to vault over the counter.
      const floor = by + 0.2, sill = floor + 0.82, head = floor + 2.78;
      const wall = (x, z, w, d, lo, hi, color) => {
        box(color, x, (lo + hi) / 2, z, w, hi - lo, d);
        solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, hi, lo);
      };
      const pane = (x, z, w, yaw) => {
        if (CBZ.addBreakableGlass) CBZ.addBreakableGlass(root, {
          world: true, x, y: (sill + head) / 2, z, w, h: head - sill, d: 0.05, yaw, maxBayW: 0,
        });
      };
      for (const sg of [-1, 1]) {
        const x = gx + sg * (BW / 2 - 0.06);
        wall(x, zc, 0.12, BL, floor, sill, GL.white);
        pane(x, zc, BL - 0.24, Math.PI / 2);
        wall(x, zc - BL / 2 + 0.06, 0.12, 0.12, sill, head, GL.frame);
        wall(gx + sg * 0.72, zc + BL / 2 - 0.06, 0.36, 0.12, floor, head, GL.frame);
        box(GL.steel, x + sg * 0.12, sill, zc + sg * 0.5, 0.25, 0.04, 0.9);
      }
      wall(gx, zc - BL / 2 + 0.06, BW - 0.24, 0.12, floor, sill, GL.white);
      pane(gx, zc - BL / 2 + 0.06, BW - 0.24, 0);
      wall(gx, zc + BL / 2 - 0.06, 1.08, 0.12, floor + 2.18, head, GL.white);
      wall(gx, zc, BW + 0.6, BL + 0.6, head, head + 0.14, GL.steel);
      box(GL.frame, gx, sill - 0.08, zc - 1.18, 1.46, 0.08, 0.5);
      box(GL.steel, gx - 0.39, sill + 0.1, zc - 1.18, 0.38, 0.28, 0.08);
      for (const top of [floor, head + 0.14]) {
        const pad = top === floor ? 0.1 : 0.3;
        (CBZ.platforms ||= []).push({ minX: gx - BW / 2 - pad, maxX: gx + BW / 2 + pad,
          minZ: zc - BL / 2 - pad, maxZ: zc + BL / 2 + pad, top });
      }
      // the barriers: a post with a counterweight on the island, the arm out
      // across its lane in red and white bands, resting on a fork post
      for (const [z, sg] of [[zc - 3.6, -1], [zc + 3.6, 1]]) {
        const px = gx + sg * 1.4, armL = (GX1 - GX0) / 2 - 1.6;
        box(GL.steel, px, QUAY_Y + 0.55, z, 0.35, 1.1, 0.35);
        box(GL.steel, px - sg * 0.45, QUAY_Y + 1.0, z, 0.6, 0.3, 0.25);                         // the counterweight
        for (let k = 0; k < 6; k++) box(k % 2 ? GL.white : GL.red, px + sg * (0.2 + armL * (k + 0.5) / 6), QUAY_Y + 1.0, z, armL / 6, 0.1, 0.08);
        box(GL.steel, px + sg * (armL + 0.2), QUAY_Y + 0.45, z, 0.08, 0.9, 0.08);
        box(GL.steel, px + sg * (armL + 0.2), QUAY_Y + 0.92, z, 0.18, 0.06, 0.08);
      }
    }
    if (!LITE) {
      const runs = [[ax0, GX0], [GX1, Math.min(ax1, X1)]];
      for (const r of runs) {
        const x0 = r[0], x1 = r[1];
        if (x1 - x0 < 3) continue;
        for (let x = x0; x <= x1 + 0.01; x += 3) box(COL.grey, x, QUAY_Y + 1.2, FZ, 0.08, 2.4, 0.08);
        for (const y of [0.15, 1.2, 2.35]) box(COL.grey, (x0 + x1) / 2, QUAY_Y + y, FZ, x1 - x0, 0.05, 0.05);
        solid(x0, FZ - 0.1, x1, FZ + 0.1, 2.4);
      }
    }

    H.flush("kingsport-docks");

    // ---- the dock road: the arterial to the west end of the terminal
    const ROAD_W = 12;
    if (CBZ.buildHighway) {
      CBZ.buildHighway(root, { path: [{ x: ROAD_X - 4.5, z: ROAD_Z }, { x: X0 + 10, z: ROAD_Z }], width: ROAD_W, lanesPerDir: 1, median: false,
        laneW: 3.6, theme: "asphalt", registerRoads: false, owner: "kingsportdocks", guardrail: false });
    }
    if (city.roads) city.roads.push({ x: (ROAD_X + X0 + 10) / 2, z: ROAD_Z, vertical: false, len: ROAD_X - (X0 + 10), district: "kingsport",
      w: ROAD_W, lanesPerDir: 1, laneW: 3.6, owner: "kingsportdocks", name: "Dock Road" });
    // the terminal's ground as strips that follow the quay: a region holds
    // land (city/waterfield.js), and one rectangle down to the quay's
    // furthest point pushed the harbour back 140 m from the western berths,
    // leaving a beach between the cranes and the water
    for (let i = 0; i + 5 < line.length; i += 5) {
      const seg = line.slice(i, i + 6);
      let zf = 1e9; for (const p of seg) zf = Math.min(zf, p.z);
      CBZ.registerCityRegion(city, { name: "Kingsport Docks", subtitle: "Container Terminal", kind: "rect", biome: "kingsportdocks",
        minX: seg[0].x, maxX: seg[seg.length - 1].x, minZ: ROAD_Z - ROAD_W / 2, maxZ: zf + 1, pad: 0 });
    }
  }, 44);

  /* THE BERTH'S WATER, ON ITS OWN. The terminal's builder above is skipped
     by a streamed boot far from Kingsport, which then replays only what
     src/city/slice_manifest.js recorded for it, and the continent is built
     at boot from that. So the dredged berth is registered by this second,
     data-only builder: a builder the manifest does not know always runs
     (city/worldmap.js), and this one costs nothing (no geometry). It must
     stay AFTER the terminal's builder in this file: its slice key is
     "lm:kingsport_docks.js#2" and the terminal's keeps "lm:kingsport_docks.js".
     The deck over it and its face are the terminal builder's (berth(),
     above, with water: false). */
  CBZ.addLandmass(function (city) {
    if (!city || !CBZ.worldPlan || !CBZ.worldPlan.landAt) return;
    if (CBZ.worldPlan.landAt(X0, ROAD_Z) < 20) return;
    const QL = quayLine();
    if (!QL || !QL.segs.length) return;
    berth(city, QL.segs, { x: 0, z: 1 }, { name: "Kingsport Berth", deck: false });
  }, 44.2);

  // =====================================================================
  //  THE RAIL BRANCH: Kingsport's main line down to the docks
  // =====================================================================
  /* A container terminal is served by rail, and this one had none: the main
     line (metroplan.js, along x at z 3720) passed 880 m north of the quay
     and nothing left it. Now a single-track branch leaves the main line's
     south track on a 190 m curve through the open north-east corner of the
     grain-and-power works block, runs south beside the arterial (a level
     crossing where it meets the z 4000 street, with its crossbucks and
     flashing lights), and turns west on a 60 m curve into a three-track
     intermodal yard laid along the landward side of the Dock Road, across
     from the terminal gate. Strings of 40 ft intermodal flat cars stand on
     two of the yard tracks with their boxes on them; the lead stays clear
     for the trucks working the cars. Buffer stops end the tracks, light
     masts stand between the yard and the road.
     Real track: ballast, sleepers every 0.62 m (instanced), two rails at
     standard gauge, on the ground the continent flattens under it. Built
     after the metro (landmass 47: the main line's record is read for where
     to leave it) and before the continent (97: the flattening counts). */
  const BR = { XB: -2740, RA: 190, RB: 60, ZY: 4580, XW: -3100, SP: 4.5, CROSS_Z: 4000, CROSS_HW: 11 };
  CBZ.addLandmass(function (city) {
    if (!city || !city.root || !CBZ.railStock || !CBZ.worldPlan || !CBZ.worldPlan.landAt) return;
    if (CBZ.worldPlan.landAt(X0, ROAD_Z) < 20) return;                      // the coast is not where this was laid out
    const KM = (CBZ.metroCities || []).find(function (m) { return m.id === "kingsport"; });
    const ML = KM && KM.solve && KM.solve.rails ? KM.solve.rails.find(function (r) { return r.r && !r.r.yard && r.r.axis === "x"; }) : null;
    if (!ML || Math.abs(ML.at - 3720) > 80 || BR.XB - BR.RA < ML.a0 || BR.XB > ML.a1) return;
    const RS = CBZ.railStock, RT = RS.RAIL_TOP, GA = 1.435, BED = 0.12;
    const root = city.root;
    const ZM = ML.at + (ML.tracks - 1) * RS.TRACK_SP / 2;                 // the main line's south track
    const XS = BR.XB - BR.RA;                                              // where the branch leaves it
    // ---- the tracks as polylines of stations {x, z, tx, tz}
    const T = [];                                                          // [{ pts, kind }]
    const mainT = [];
    const push = function (arr, x, z, tx, tz) { arr.push({ x: x, z: z, tx: tx, tz: tz }); };
    for (let k = 0; k <= 80; k++) { const f = k / 80 * Math.PI / 2; push(mainT, XS + BR.RA * Math.sin(f), ZM + BR.RA - BR.RA * Math.cos(f), Math.cos(f), Math.sin(f)); }
    for (let z = ZM + BR.RA + 3; z < BR.ZY - BR.RB; z += 3) push(mainT, BR.XB, z, 0, 1);
    for (let k = 0; k <= 30; k++) { const f = k / 30 * Math.PI / 2; push(mainT, BR.XB - BR.RB + BR.RB * Math.cos(f), BR.ZY - BR.RB + BR.RB * Math.sin(f), -Math.sin(f), Math.cos(f)); }
    for (let x = BR.XB - BR.RB - 3; x > BR.XW; x -= 3) push(mainT, x, BR.ZY, -1, 0);
    push(mainT, BR.XW, BR.ZY, -1, 0);
    T.push({ pts: mainT, kind: "lead" });
    // the two yard tracks, a ladder north of the lead: track 1 leaves the lead
    // on a 36 m S, track 2 leaves track 1 the same way further on
    const LS = 36, yardStart = [];
    for (let t = 1; t <= 2; t++) {
      const xa = BR.XB - BR.RB - 6 - (t - 1) * (LS + 6), z0 = BR.ZY - (t - 1) * BR.SP, pts = [];
      yardStart[t] = xa - LS;
      for (let x = xa; x > BR.XW - 0.1; x -= 2) {
        const u = Math.min(1, (xa - x) / LS), s = u * u * (3 - 2 * u), ds = 6 * u * (1 - u) / LS;
        const tz = BR.SP * ds, l = Math.hypot(1, tz);
        push(pts, x, z0 - BR.SP * s, -1 / l, -tz / l);
      }
      T.push({ pts: pts, kind: "yard", off: t * BR.SP });
    }
    // ---- the ground under it: flat (the continent gives way, never the bed)
    if (CBZ.terrainFlattenUnder) {
      const chunk = function (pts, i0, i1) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let i = i0; i <= i1 && i < pts.length; i++) { x0 = Math.min(x0, pts[i].x); x1 = Math.max(x1, pts[i].x); z0 = Math.min(z0, pts[i].z); z1 = Math.max(z1, pts[i].z); }
        CBZ.terrainFlattenUnder({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, pad: 4, name: "kingsport rail " + i0 });
      };
      for (let i = 8; i < mainT.length; i += 10) chunk(mainT, i, i + 10);
      CBZ.terrainFlattenUnder({ minX: BR.XW - 6, maxX: BR.XB - BR.RB + 4, minZ: BR.ZY - 2 * BR.SP - 3, maxZ: BR.ZY + 3, pad: 4, name: "kingsport rail yard" });
    }
    // the bed: on the grade, dipping where the track crosses the street so
    // the rail heads sit flush with the road (a crossing is level)
    const roadY = 0.05;
    const bedAt = function (p) {
      if (Math.abs(p.x - BR.XB) < 1 && p.tx === 0) {
        const d = Math.abs(p.z - BR.CROSS_Z) - BR.CROSS_HW;
        const low = roadY - RT + 0.035;
        if (d < 0) return low;
        if (d < 10) return low + (BED - low) * (d / 10);
      }
      return BED;
    };
    const inCrossing = function (p) { return Math.abs(p.x - BR.XB) < 1 && Math.abs(p.z - BR.CROSS_Z) < BR.CROSS_HW + 0.4; };
    const nearMain = function (p) { return Math.abs(p.z - ML.at) < (ML.tracks - 1) * RS.TRACK_SP / 2 + 4.6 + 1.8; };
    // ---- geometry: ballast, rails (merged, vertex-coloured), sleepers (instanced)
    const M = new RS.Mesher();
    const lin = RS.lin;
    const C = { ballast: lin(0x6b665c), toe: lin(0x5e5a52), rail: lin(0x4a4640), railTop: lin(0xa9aaab), panel: lin(0x55534f) };
    for (const tr of T) {
      const P = tr.pts;
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i], b = P[i + 1];
        const na = [-a.tz, a.tx], nb = [-b.tz, b.tx];
        const ya = bedAt(a), yb = bedAt(b);
        // ballast: a slope, the top, a slope (the yard tracks stand on the yard's slab)
        if (tr.kind === "lead" && !(nearMain(a) && nearMain(b)) && !inCrossing(a) && !inCrossing(b)) {
          const pr = [[-2.7, 0.0], [-1.65, 1], [1.65, 1], [2.7, 0.0]];
          for (let k = 0; k < 3; k++) {
            const pa0 = [a.x + na[0] * pr[k][0], pr[k][1] ? ya : 0.01, a.z + na[1] * pr[k][0]], pa1 = [a.x + na[0] * pr[k + 1][0], pr[k + 1][1] ? ya : 0.01, a.z + na[1] * pr[k + 1][0]];
            const pb0 = [b.x + nb[0] * pr[k][0], pr[k][1] ? yb : 0.01, b.z + nb[1] * pr[k][0]], pb1 = [b.x + nb[0] * pr[k + 1][0], pr[k + 1][1] ? yb : 0.01, b.z + nb[1] * pr[k + 1][0]];
            M.quad(pa0, pa1, pb1, pb0, k === 1 ? C.ballast : C.toe);
          }
        }
        // the rails: a head and two sides each
        for (const s of [-1, 1]) {
          const l = s * GA / 2;
          const ta = [a.x + na[0] * l, ya + RT, a.z + na[1] * l], tb = [b.x + nb[0] * l, yb + RT, b.z + nb[1] * l];
          const w = 0.037;
          const A0 = [ta[0] - na[0] * w, ta[1], ta[2] - na[1] * w], A1 = [ta[0] + na[0] * w, ta[1], ta[2] + na[1] * w];
          const B0 = [tb[0] - nb[0] * w, tb[1], tb[2] - nb[1] * w], B1 = [tb[0] + nb[0] * w, tb[1], tb[2] + nb[1] * w];
          M.quad(A0, A1, B1, B0, C.railTop);
          const lowA = ya + 0.16, lowB = yb + 0.16;
          M.quad([A0[0], lowA, A0[2]], A0, B0, [B0[0], lowB, B0[2]], C.rail);
          M.quad(A1, [A1[0], lowA, A1[2]], [B1[0], lowB, B1[2]], B1, C.rail);
        }
      }
    }
    // the yard's ballast slab under all three tracks, and the crossing's panels
    const CM = new RS.Mesher();
    {
      const x0 = BR.XW - 4, x1 = BR.XB - BR.RB + 2, z0 = BR.ZY - 2 * BR.SP - 2.7, z1 = BR.ZY + 2.7;
      M.box(x0, x1, 0.0, BED, z0, z1, C.ballast, "b");
      const zc0 = BR.CROSS_Z - BR.CROSS_HW, zc1 = BR.CROSS_Z + BR.CROSS_HW;
      for (const [xa, xb] of [[BR.XB - 1.6, BR.XB - GA / 2 - 0.06], [BR.XB - GA / 2 + 0.06, BR.XB + GA / 2 - 0.06], [BR.XB + GA / 2 + 0.06, BR.XB + 1.6]]) {
        CM.box(xa, xb, roadY - 0.02, roadY + 0.020, zc0, zc1, C.panel, "b");
      }
    }
    const trackMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(trackMat, 0.10);
    const trackMesh = new THREE.Mesh(M.geometry(), trackMat);
    trackMesh.name = "kingsport-rail-branch"; trackMesh.receiveShadow = true;
    trackMesh.matrixAutoUpdate = false; trackMesh.updateMatrix();
    root.add(trackMesh);
    const crossMat = trackMat.clone();
    crossMat.polygonOffset = true; crossMat.polygonOffsetFactor = -1; crossMat.polygonOffsetUnits = -3;
    const crossMesh = new THREE.Mesh(CM.geometry(), crossMat);
    crossMesh.name = "kingsport-rail-crossing"; crossMesh.castShadow = false; crossMesh.receiveShadow = true;
    crossMesh.matrixAutoUpdate = false; crossMesh.updateMatrix();
    root.add(crossMesh);
    // sleepers: instanced, in ~150 m chunks so a chunk out of view is not drawn
    {
      const chunks = [];
      let list = [], run = 0;
      const cut = function () { if (list.length) chunks.push(list); list = []; run = 0; };
      for (const tr of T) {
        cut();
        const P = tr.pts;
        let carry = 0;
        for (let i = 0; i + 1 < P.length; i++) {
          const a = P[i], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
          let s = carry;
          while (s < L) {
            const t = s / L, p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: a.tx, tz: a.tz };
            if (!inCrossing(p) && !(tr.kind === "lead" && nearMain(p) && Math.abs(p.z - ZM) < 1.0)) list.push([p.x, bedAt(a) + 0.08, p.z, Math.atan2(a.tx, a.tz)]);
            s += 0.62;
            if (++run >= 240) cut();
          }
          carry = s - L;
        }
      }
      cut();
      const sg = new THREE.BoxGeometry(2.6, 0.16, 0.26), sm = new THREE.MeshLambertMaterial({ color: 0x4d4943 });
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
      for (const L of chunks) {
        const im = new THREE.InstancedMesh(sg, sm, L.length);
        L.forEach(function (e, i) { q.setFromAxisAngle(up, e[3]); m4.compose(p.set(e[0], e[1], e[2]), q, one); im.setMatrixAt(i, m4); });
        im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
        im.name = "kingsport-rail-sleepers"; im.receiveShadow = true;
        root.add(im);
      }
    }
    // ---- the walk surface, as drawn: ballast top and shoulders, the sleepers,
    // the rail heads (a step up, not a wall: a car crosses them), the yard slab
    if (CBZ.platforms) {
      const PL = CBZ.platforms;
      // a strip between lateral offsets l0 < l1 of the stretch a -> b. Height
      // runs along the track (ya -> yb), or across it (yc0 at l0 -> yc1 at l1)
      const strip = function (a, b, l0, l1, ya, yb, yc0, yc1) {
        const lc = (l0 + l1) / 2, hw = (l1 - l0) / 2;
        const ax = a.x - a.tz * lc, az = a.z + a.tx * lc, bx = b.x - b.tz * lc, bz = b.z + b.tx * lc;
        const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
        if (!(L > 1e-3)) return;
        const ux = dx / L, uz = dz / L, cx = (ax + bx) / 2, cz = (az + bz) / 2;
        // on a bend the pieces overlap a little so the outside edge has no notch
        const hl = L / 2 + (Math.abs(a.tx * b.tz - a.tz * b.tx) > 1e-6 ? 0.15 : 0.01);
        const ex = Math.abs(ux) * hl + Math.abs(uz) * hw, ez = Math.abs(uz) * hl + Math.abs(ux) * hw;
        const p = { minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, top: Math.max(ya, yb) };
        if (Math.abs(ux) > 1e-4 && Math.abs(uz) > 1e-4) p.obb = { cx: cx, cz: cz, ux: ux, uz: uz, hl: hl, hw: hw };
        if (yc0 != null) {
          const nx = -uz, nz = ux;
          p.top = Math.max(yc0, yc1);
          p.ramp = { dir: true, ox: cx - nx * hw, oz: cz - nz * hw, dx: nx, dz: nz, len: 2 * hw, y0: yc0, y1: yc1 };
        } else if (Math.abs(ya - yb) > 1e-4) {
          p.ramp = { dir: true, ox: ax, oz: az, dx: ux, dz: uz, len: L, y0: ya, y1: yb };
        }
        PL.push(p);
      };
      const lerpSt = function (a, b, t) {
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: t < 1 ? a.tx : b.tx, tz: t < 1 ? a.tz : b.tz };
      };
      for (const tr of T) {
        const P = tr.pts, lead = tr.kind === "lead";
        // what each stretch carries, as the drawing above decides it
        const flags = function (a, b) {
          const cross = inCrossing(a) || inCrossing(b);
          const ballast = lead && !(nearMain(a) && nearMain(b)) && !cross;
          const sleepers = !cross && !(lead && Math.abs(a.z - ZM) < 1.0 && Math.abs(b.z - ZM) < 1.0);
          return (ballast ? 1 : 0) | (sleepers ? 2 : 0);
        };
        let i = 0;
        while (i + 1 < P.length) {
          const a = P[i], f = flags(a, P[i + 1]), ya = bedAt(a);
          // a straight, level run with the same parts is one piece
          let j = i + 1;
          const straight = function (p, q) { return p.tx === q.tx && p.tz === q.tz; };
          if (straight(a, P[j]) && bedAt(P[j]) === ya) {
            while (j + 1 < P.length && straight(a, P[j + 1]) && bedAt(P[j + 1]) === ya && flags(P[j], P[j + 1]) === f) j++;
          }
          const b = P[j], yb = bedAt(b);
          if (f & 1) {
            strip(a, b, -1.65, 1.65, ya, yb);
            // the shoulders slope across the track: level along it, so a stretch
            // whose bed dips (the crossing's approach) goes in 1 m pieces
            const n = Math.abs(ya - yb) > 1e-4 ? Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z))) : 1;
            for (let k = 0; k < n; k++) {
              const sa = lerpSt(a, b, k / n), sb = lerpSt(a, b, (k + 1) / n), y = ya + (yb - ya) * (k + 0.5) / n;
              strip(sa, sb, -2.7, -1.65, y, y, 0.01, y);
              strip(sa, sb, 1.65, 2.7, y, y, y, 0.01);
            }
          }
          if (f & 2) strip(a, b, -1.3, 1.3, ya + 0.16, ya + 0.16);
          for (const s of [-1, 1]) strip(a, b, s * GA / 2 - 0.037, s * GA / 2 + 0.037, ya + RT, yb + RT);
          i = j;
        }
      }
      // the yard's ballast slab
      PL.push({ minX: BR.XW - 4, maxX: BR.XB - BR.RB + 2, minZ: BR.ZY - 2 * BR.SP - 2.7, maxZ: BR.ZY + 2.7, top: BED });
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    // ---- the hard parts: crossing signals, buffer stops, light masts (one merged mesh a colour)
    const H = begin(root), box = H.box, solid = H.solid;
    const W = { post: 0xb8bcbf, board: 0xe8e8e2, red: 0xa21c14, black: 0x141516, steel: 0x3b4044, white: 0xd8d8d2, mast: 0x55595e, lens: 0xf0ecd8 };
    for (const sg of [-1, 1]) {
      // a crossing signal on each approach, on the road's right-hand verge
      const z = BR.CROSS_Z + sg * (BR.CROSS_HW + 1.6), x = BR.XB - sg * 3.4;
      box(W.post, x, 2.2, z, 0.14, 4.4, 0.14);
      box(W.steel, x, 0.15, z, 0.6, 0.3, 0.6);
      // the crossbuck and the light arm face the road's traffic (the road runs along x)
      for (const r of [0.62, -0.62]) { const gb = new THREE.BoxGeometry(0.03, 0.24, 1.95); gb.rotateX(r); gb.translate(x, 3.95, z); H.put(W.board, gb); }
      box(W.black, x, 2.85, z, 0.08, 0.1, 1.5);
      for (const lz of [-0.62, 0.62]) { box(W.black, x, 2.85, z + lz, 0.12, 0.42, 0.42); box(W.red, x - sg * 0.07, 2.85, z + lz, 0.02, 0.3, 0.3); }
      box(W.black, x, 4.35, z, 0.22, 0.18, 0.22);                                                   // the bell
      solid(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4.4);
    }
    // buffer stops at the west end of each yard track
    for (let t = 0; t <= 2; t++) {
      const z = BR.ZY - t * BR.SP, x = BR.XW - 1.2;
      for (const s of [-1, 1]) {
        box(W.steel, x - 0.7, BED + 0.7, z + s * 0.75, 1.9, 0.18, 0.18, 0);
        box(W.steel, x, BED + 0.55, z + s * 0.75, 0.25, 1.1, 0.25);
      }
      box(W.red, x + 0.25, BED + 1.05, z, 0.3, 0.5, 2.7);
      for (let k = 0; k < 4; k++) box(W.white, x + 0.41, BED + 1.05, z - 1.1 + k * 0.72, 0.02, 0.5, 0.3);
      for (const s of [-1, 1]) box(W.black, x + 0.45, BED + 1.05, z + s * 0.85, 0.3, 0.3, 0.3);   // the buffers
      box(W.red, x + 0.1, BED + 1.55, z, 0.18, 0.18, 0.18);
      solid(x - 1.6, z - 1.4, x + 0.6, z + 1.4, BED + 1.6);
    }
    // light masts between the yard and the Dock Road
    for (let x = BR.XW + 20; x < BR.XB - BR.RB; x += 70) {
      const z = BR.ZY + 6.2;
      box(W.mast, x, 9, z, 0.45, 18, 0.45);
      box(W.mast, x, 18.1, z, 3.4, 0.3, 1.1);
      box(W.lens, x, 17.9, z, 3.1, 0.1, 0.9);
      solid(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 18);
    }
    /* the reach stacker that works the cars, standing on the strip between the
       lead and the Dock Road with its boom out over a wagon on track 1: a long
       chassis on two big drive tyres at the
       front and two steered ones under the counterweight, the cab set back
       on one side, the boom on its pivot raised over the cab with its
       telescoped inner section, and the spreader hanging square to the cars */
    {
      const RX = BR.XW + 120, RZ = BR.ZY + 9, Y0 = 0.0;            // between the masts, facing the cars (-z)
      const YEL = 0xc9921b, DK = 0x1f2124;
      box(YEL, RX, Y0 + 1.45, RZ + 0.2, 4.2, 1.1, 8.4);            // the chassis
      box(YEL, RX, Y0 + 2.1, RZ + 3.6, 4.0, 1.9, 1.6);             // the counterweight at the back
      for (const s of [-1, 1]) {
        for (const wz of [RZ - 2.6, RZ + 3.2]) {
          const tyre = new THREE.CylinderGeometry(wz < RZ ? 0.95 : 0.8, wz < RZ ? 0.95 : 0.8, 0.75, 14);
          tyre.rotateZ(Math.PI / 2); tyre.translate(RX + s * 1.75, Y0 + (wz < RZ ? 0.95 : 0.8), wz); H.put(DK, tyre);
        }
      }
      box(0x2a3a4a, RX + 1.2, Y0 + 3.1, RZ + 1.4, 1.5, 1.8, 1.7);  // the cab (dark glass)
      box(YEL, RX + 1.2, Y0 + 4.05, RZ + 1.4, 1.6, 0.12, 1.8);       // its roof
      // the boom: pivot posts at the back, the outer section raised 18 degrees
      // toward the front, the inner section run out of it
      box(YEL, RX - 0.6, Y0 + 2.7, RZ + 2.3, 0.4, 1.4, 0.6);
      const boom = function (len, w, h, z0, y0) {
        const g = new THREE.BoxGeometry(w, h, len); g.translate(0, 0, -len / 2); g.rotateX(0.31); g.translate(RX - 0.6, y0, z0); return g;   // (+x rotation lifts the -z end)
      };
      H.put(YEL, boom(10.0, 0.9, 1.0, RZ + 2.4, Y0 + 3.4));
      H.put(0xb07e16, boom(16.7, 0.65, 0.72, RZ + 2.4, Y0 + 3.4));
      const tipZ = RZ + 2.4 - 16.7 * Math.cos(0.31), tipY = Y0 + 3.4 + 16.7 * Math.sin(0.31);
      // the spreader: a beam the width of a 40 ft box's frame, its corner twist-lock legs, hung under the boom's head
      box(DK, RX - 0.6, tipY - 0.5, tipZ, 0.5, 0.7, 0.6);
      box(YEL, RX - 0.6, tipY - 1.1, tipZ, 12.0, 0.45, 0.6);
      for (const s of [-1, 1]) box(DK, RX - 0.6 + s * 5.9, tipY - 1.55, tipZ, 0.25, 0.5, 2.4);
      solid(RX - 2.2, RZ - 3.8, RX + 2.2, RZ + 4.5, Y0 + 4.2);
    }
    H.flush("kingsport-rail-hardware");
    // ---- the wagons: intermodal flat cars with their boxes, on yard tracks 1 and 2
    {
      const flatNear = RS.containerFlat({}), flatFar = RS.freightFar("flat", lin(0x5b5f63));
      const PITCH = 16.2, cars = [];
      let seed = 23;
      const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let t = 1; t <= 2; t++) {
        const z = BR.ZY - t * BR.SP;
        // from the buffer stop east to where the track's S has settled
        const xEnd = yardStart[t] - 4;
        let x = BR.XW + 4 + PITCH / 2, n = 0;
        while (x < xEnd - PITCH / 2) {
          if (t === 1 && n === 9) { x += 60; n++; continue; }                               // a gap: the cut was split
          cars.push({ x: x, z: z, load: rnd() });
          x += PITCH; n++;
        }
      }
      const boxes = [];
      for (const c of cars) {
        const y = BED + RT + RS.FLAT_DECK_Y;
        if (c.load < 0.1) continue;                                                           // an empty car
        if (c.load < 0.25) { for (const s of [-1, 1]) boxes.push({ x: c.x + s * (RS.CONT.L20 + 0.1) / 2, y: y, z: c.z, len: 20, car: c.x, col: RS.containerPaint(rnd(), rnd() * rnd()) }); }
        else boxes.push({ x: c.x, y: y, z: c.z, len: 40, car: c.x, col: RS.containerPaint(rnd(), rnd() * rnd()) });
      }
      const phone = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice;
      const carMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      const boxMat = new THREE.MeshLambertMaterial({ vertexColors: true });
      if (CBZ.terrainFogScale) { CBZ.terrainFogScale(carMat, 0.10); CBZ.terrainFogScale(boxMat, 0.10); }
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), col = new THREE.Color();
      const CH = 100, G = new THREE.Group(); G.name = "kingsport-rail-wagons";
      for (let x0 = BR.XW; x0 < BR.XB - BR.RB; x0 += CH) {
        const myCars = cars.filter(function (c) { return c.x >= x0 && c.x < x0 + CH; });
        if (!myCars.length) continue;
        const myBoxes = boxes.filter(function (b) { return b.car >= x0 && b.car < x0 + CH; });
        const cx = x0 + CH / 2, cz = BR.ZY - BR.SP;
        const lod = new THREE.LOD(); lod.position.set(cx, 0, cz);
        for (const [lv, dist] of [["near", 0], ["mid", phone ? 60 : 130], ["far", 420]]) {
          const grp = new THREE.Group();
          const ci = new THREE.InstancedMesh(lv === "near" ? flatNear : flatFar, carMat, myCars.length);
          myCars.forEach(function (c, i) { m4.compose(p.set(c.x - cx, BED + RT, c.z - cz), q, one); ci.setMatrixAt(i, m4); });
          ci.instanceMatrix.needsUpdate = true; ci.computeBoundingSphere(); ci.castShadow = lv === "near"; ci.receiveShadow = true;
          grp.add(ci);
          for (const len of [40, 20]) {
            const mine = myBoxes.filter(function (b) { return b.len === len; });
            if (!mine.length) continue;
            const bi = new THREE.InstancedMesh(RS.container(lv, { len: len, lean: phone }), boxMat, mine.length);
            mine.forEach(function (b, i) { m4.compose(p.set(b.x - cx, b.y, b.z - cz), q, one); bi.setMatrixAt(i, m4); col.setRGB(b.col[0], b.col[1], b.col[2]); bi.setColorAt(i, col); });
            bi.instanceMatrix.needsUpdate = true; if (bi.instanceColor) bi.instanceColor.needsUpdate = true;
            bi.computeBoundingSphere(); bi.castShadow = lv === "near"; bi.receiveShadow = true;
            grp.add(bi);
          }
          lod.addLevel(grp, dist);
        }
        G.add(lod);
      }
      root.add(G);
      // solid: one box per cut of cars on a track
      if (CBZ.colliders) {
        const byT = {};
        for (const c of cars) (byT[c.z] = byT[c.z] || []).push(c);
        for (const z in byT) {
          const L = byT[z].sort(function (a, b) { return a.x - b.x; });
          let s0 = L[0], pv = L[0];
          const flush = function () { CBZ.colliders.push({ minX: s0.x - PITCH / 2 + 0.3, maxX: pv.x + PITCH / 2 - 0.3, minZ: +z - 1.45, maxZ: +z + 1.45, y0: 0, y1: BED + RT + RS.FLAT_DECK_Y + RS.CONT.H }); };
          for (let i = 1; i < L.length; i++) { if (L[i].x - pv.x > PITCH + 0.5) { flush(); s0 = L[i]; } pv = L[i]; }
          flush();
        }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
      CBZ._kingsportRail = { leaves: [XS, ZM], tracks: T.length, cars: cars.length, boxes: boxes.length,
        crossing: { x: BR.XB, z: BR.CROSS_Z }, yard: { x0: BR.XW, x1: BR.XB - BR.RB, z0: BR.ZY - 2 * BR.SP, z1: BR.ZY } };
    }
  }, 47);
})();
