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
      cope.push([[a.x - sea.x * 0.6, QUAY_Y + 0.012, a.z - sea.z * 0.6], [a.x, QUAY_Y + 0.012, a.z], [b.x, QUAY_Y + 0.012, b.z], [b.x - sea.x * 0.6, QUAY_Y + 0.012, b.z - sea.z * 0.6]]);
      // the fender line, just above the water, square to the face
      const L = Math.hypot(b.x - a.x, b.z - a.z), ang = Math.atan2(b.z - a.z, b.x - a.x);
      H.box(QCOL.fender, (a.x + b.x) / 2 + sea.x * 0.15, -0.2, (a.z + b.z) / 2 + sea.z * 0.15, L - 1, 0.6, 0.3, -ang);
    }
    H.sheet(QCOL.deck, top, 0, 1, 0); H.sheet(QCOL.face, face, sea.x, 0, sea.z);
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
  CBZ.harbourKit = { begin: begin, shore: shore, quay: quay, berth: berth, QUAY_Y: QUAY_Y, SETBACK: SETBACK, COL: QCOL };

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
      // A-frame apex (twin inclined legs), machinery house, diagonal forestays & backstays, glazed trolley cab
      for (const u of [-4.5, 4.5]) {
        const A = at(u, -18);
        box(COL.red, A.x, 44, A.z, 1.3, 24, 1.3, rot);
      }
      { const Atop = at(0, -18); box(COL.red, Atop.x, 55.6, Atop.z, 11.0, 1.4, 1.6, rot); }
      // stepped diagonal stay struts from apex (v=-18, y=55) to waterside boom (v=+36, y=36) & landside (v=-34, y=36)
      for (const u of [-3.6, 3.6]) {
        for (let st = 1; st <= 5; st++) {
          const f = st / 6;
          const pf = at(u * (1 - f * 0.55), -18 + f * 54);
          box(COL.white, pf.x, 55 - f * 18.5, pf.z, 0.42, 0.42, 9.8, rot);
        }
        for (let st = 1; st <= 2; st++) {
          const f = st / 3;
          const pb = at(u * (1 - f * 0.35), -18 - f * 18);
          box(COL.white, pb.x, 55 - f * 18.5, pb.z, 0.42, 0.42, 7.0, rot);
        }
      }
      const M = at(0, -32);
      box(COL.grey, M.x, 39, M.z, 8.2, 5.2, 10.2, rot);
      box(COL.white, M.x, 41.7, M.z, 8.6, 0.35, 10.6, rot);
      const T = at(0, 20);
      box(COL.grey, T.x, 33.4, T.z, 4.2, 2.4, 5.2, rot);
      box(0x203848, T.x, 32.1, T.z, 2.4, 1.3, 2.4, rot);                // glazed operator cab under trolley
      box(0xd9a21b, T.x, 26.5, T.z, 11.5, 0.9, 2.5, rot);               // yellow spreader bar suspended below cab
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
    const blocks = [];
    const ROWS = 6, BAND = ROWS * 3.2, LANE_Z = 11, BLK_W = 78, LANE_X = 14;
    for (let bx = X0 + 20; bx + BLK_W < X1 - 155; bx += BLK_W + LANE_X) {
      let zTop = 1e9;
      for (let x = bx; x <= bx + BLK_W + 0.1; x += 10) {
        const k = Math.max(0, Math.min(line.length - 1, Math.round((x - X0) / 10)));
        zTop = Math.min(zTop, line[k].z - 40);                          // landward of the crane rail
      }
      for (let z0 = APRON_Z + 8; z0 + BAND <= zTop; z0 += BAND + LANE_Z) {
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < 6; c++) {
          const h = 1 + ((rnd() * 4) | 0);
          for (let l = 0; l < h; l++) box(BOXC[(rnd() * BOXC.length) | 0], bx + c * 13 + 6.1, QUAY_Y + 1.3 + l * 2.6, z0 + r * 3.2 + 1.2, 12.2, 2.5, 2.4);
        }
        solid(bx, z0, bx + BLK_W, z0 + BAND, QUAY_Y + 10.5);
        blocks.push({ x0: bx, x1: bx + BLK_W, z0: z0, z1: z0 + BAND });
      }
    }
    if (!LITE) {
      const PY = QUAY_Y + 0.015;
      for (const b of blocks) {
        // the slot lines: one between every row, the bay ends across them
        for (let z = b.z0 - 0.2; z <= b.z1 + 0.01; z += 3.2) box(COL.white, (b.x0 + b.x1) / 2, PY, z, b.x1 - b.x0 + 0.6, 0.03, 0.14);
        for (let c = 0; c <= 6; c++) box(COL.white, b.x0 + c * 13 - 0.35, PY, (b.z0 + b.z1) / 2 - 0.2, 0.14, 0.03, b.z1 - b.z0);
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
          box(COL.grey, s.x - s.w / 2 + 2.2, QUAY_Y + 1.05, sg < 0 ? z0 - 0.07 : z1 + 0.07, 1.0, 2.1, 0.14);  // the man door
        }
        pen.box("roofU", s.w - 0.4, 0.05, D - 0.4, s.x, Y + WH - 0.05, zc);                   // the roof's underside
        pen.box("conc", s.w - 0.5, 0.02, D - 0.5, s.x, Y + 0.012, zc);                        // the slab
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
          for (const rz of rowZ) for (const dz of [-1.4, 1.4]) pen.box("yellow", s.w - 6, 0.01, 0.1, s.x, Y + 0.03, rz + dz);
        }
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
    /* (Two lanes rebuilt this gate at once. The gate plaza below won; the
       base-and-docks lane's walk-in gate cabin, written against the same old
       white box, was dropped at the merge.) */
    /* THE TRUCK GATE. It was a 3 m white box beside the opening with a dark
       rectangle for a window, a slab for a roof and one bar lying across
       16 m. A terminal gate is a check-in plaza: an inbound and an outbound
       lane either side of a kerbed island, a canopy over both on four
       columns, a glazed booth on the island facing each lane, and a lift
       barrier per lane on its own post with a counterweight. */
    {
      const GL = { conc: 0x55534d, kerb: 0x6d6a63, steel: 0x3a3d40, deck: 0x8a8c8e, glass: 0x1d3442, frame: 0x22262a,
        red: 0x8a1a12, white: 0xb8b8b2, yellow: 0xa8780c, paint: 0x9a9a94 };
      const gx = (GX0 + GX1) / 2, zc = FZ + 9, ZL = 16;                     // the plaza runs 16 m in from the fence
      // the island between the lanes: a kerbed concrete strip with yellow nose ends
      box(GL.kerb, gx, QUAY_Y + 0.09, zc, 2.2, 0.18, ZL - 2);
      box(GL.yellow, gx, QUAY_Y + 0.1, zc - ZL / 2 + 0.6, 2.25, 0.2, 0.5);
      box(GL.yellow, gx, QUAY_Y + 0.1, zc + ZL / 2 - 0.6, 2.25, 0.2, 0.5);
      solid(gx - 1.1, zc - ZL / 2 + 1, gx + 1.1, zc + ZL / 2 - 1, 0.18);
      // lane lines and stop bars
      for (const sx of [GX0 + 0.3, GX1 - 0.3]) box(GL.paint, sx, QUAY_Y + 0.012, zc, 0.15, 0.02, ZL);
      box(GL.paint, (GX0 + gx - 1.1) / 2, QUAY_Y + 0.012, zc - 3.2, gx - 1.1 - GX0, 0.02, 0.4);
      box(GL.paint, (gx + 1.1 + GX1) / 2, QUAY_Y + 0.012, zc + 3.2, GX1 - gx - 1.1, 0.02, 0.4);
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
      box(GL.white, gx, by + 0.2 + 0.5, zc, BW, 1.0, BL);
      box(GL.glass, gx, by + 1.2 + 0.6, zc, BW - 0.06, 1.2, BL - 0.06);
      for (const ox of [-BW / 2 + 0.04, BW / 2 - 0.04]) for (const oz of [-BL / 2 + 0.04, BL / 2 - 0.04]) box(GL.frame, gx + ox, by + 1.8, zc + oz, 0.08, 1.2, 0.08);
      for (const sg of [-1, 1]) {
        box(GL.frame, gx + sg * (BW / 2 + 0.005), by + 1.2, zc + sg * 0.5, 0.02, 0.05, 1.1);   // the window sill to the lane
        box(GL.steel, gx + sg * (BW / 2 + 0.12), by + 1.15, zc + sg * 0.5, 0.25, 0.04, 0.9);    // the paper shelf
      }
      box(GL.frame, gx, by + 1.05, zc + BL / 2 + 0.01, 0.8, 2.05, 0.04);                       // the door
      box(GL.white, gx, by + 2.4 + 0.1, zc, BW, 0.2, BL);
      box(GL.steel, gx, by + 2.65, zc, BW + 0.6, 0.12, BL + 0.6);
      solid(gx - BW / 2, zc - BL / 2, gx + BW / 2, zc + BL / 2, 2.8);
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
})();
