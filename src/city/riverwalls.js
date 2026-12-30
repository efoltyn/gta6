/* ============================================================
   city/riverwalls.js — THE METRO RIVERS ARE EMBANKED (layout sweep 3,
   shore-water).

   What was there: the Kings River through Kingsport (and the same river in
   Karvel, its planned copy) ran between banks of sand and grass. The metro
   ground stops 14 m short of the water (metro_ground.js BANK) and the
   continent drew that strip as a beach: a city river with towers on both
   sides and a sand slope down to the water, like a stream in a field.

   What a city does with a river that runs through it is embank it. So the
   strip between the city's ground and the water is now the EMBANKMENT:
     · the river wall: a stone face from the water up to the street, with a
       coping on its edge and a weed line at the water;
     · a paved riverside walk on top, 14 m wide, from the wall back to the
       city's own ground;
     · a stone parapet along the wall (knee high, solid: a jump clears it,
       as at the downtown quay), lamps and benches along the walk, iron
       ladders down the face;
     · cut where a street, a freeway or the railway crosses on its bridge
       (the bridge's abutment is the wall there).

   THE WATER UNDER THE WALK. The sea's land cut is read off ~28 m texels
   (city/world.js), so a water line AT the wall leaves drawn sand in front of
   it wherever a texel rounds inland (Kingsport's terminal: 15-45 m of it;
   city/kingsport_docks.js "the berth is dredged to the face"). So the
   river's water body is widened by the walk's width: the field's water
   line runs under the back of the walk, the wall face stands where the
   river's edge always was, and the walk is a DECK BAND (city/waterfield.js):
   stood on by people and cars, the water under it, boats stopped at the
   face, swimmers hauled out over it. The river you see is as wide as it
   was; the water is drawn right up to the stone.

   API (city/metro.js calls both):
     CBZ.riverWalls.embank(P, bodies, city)  at load (data): widens the
       river's path bodies, registers the deck bands and the colliders, and
       keeps the walls on P for the drawing
     CBZ.riverWalls.build(P, root, id)       when the metro's detail is
       prepared: the meshes (one merged mesh per ~400 m of bank)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const BACK = 14;            // the walk's width: metro_ground.js BANK (the city's ground stops there)
  const DECK_Y = 0.06;        // the walk's paving top: the floor there is y 0
  const PIECE = 6;            // metres per drawn piece along a bank
  const FACE_BOT = -4.6;      // the wall goes down past the bed it stands in

  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : (Math.abs(Math.sin(x * 12.9898 + z * 78.233 + s) * 43758.5453) % 1); }

  // the offset polyline of a centreline at half widths `hs` on side s (+1 left
  // of travel, -1 right): mitred at each vertex so the wall stays one straight
  // stone line per segment and the segments meet
  function offsetLine(pts, hs, s) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)];
      let ux = c.x - a.x, uz = c.z - a.z;
      const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L;
      // segment normals either side, for the mitre
      let m = 1;
      if (i > 0 && i < n - 1) {
        const d0x = b.x - a.x, d0z = b.z - a.z, l0 = Math.hypot(d0x, d0z) || 1;
        const nx0 = -d0z / l0, nz0 = d0x / l0;
        const cs = (-uz) * nx0 + ux * nz0;                 // bisector . segment normal
        m = 1 / Math.max(0.6, cs);
      }
      const h = (Array.isArray(hs) ? hs[i] : hs) * m;
      out.push({ x: b.x - uz * h * s, z: b.z + ux * h * s });
    }
    return out;
  }
  function segDist(x, z, a, b) {
    const vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz;
    let t = L2 > 0 ? ((x - a.x) * vx + (z - a.z) * vz) / L2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return { d: Math.hypot(x - a.x - vx * t, z - a.z - vz * t), t: t };
  }
  // signed distance to a body's water edge (its own, un-widened halves)
  function bodyEdge(B, x, z) {
    let best = Infinity;
    const p = B.pts, hs = B._face;
    for (let i = 0; i + 1 < p.length; i++) {
      const r = segDist(x, z, p[i], p[i + 1]);
      const h = hs[i] + (hs[i + 1] - hs[i]) * r.t;
      if (r.d - h < best) best = r.d - h;
    }
    return best;
  }

  /* WHERE A WALK STOPS: bridges (the planner's crossings), the railway and
     the freeway corridors that cross the river. Each a box in world metres. */
  function cutBoxes(P) {
    const out = [];
    for (const b of P.bridges || []) {
      const hw = (b.w || 10) / 2 + 4;
      out.push(b.axis === "x" ? { x0: b.at - hw, x1: b.at + hw, z0: b.a0 - 2, z1: b.a1 + 2 } : { x0: b.a0 - 2, x1: b.a1 + 2, z0: b.at - hw, z1: b.at + hw });
    }
    for (const r of P.rail || []) {
      // r.axis is the axis the line runs along; `at` is its fixed coordinate
      const hw = (r.half || 9) + 6;
      out.push(r.axis === "x" ? { x0: r.a0, x1: r.a1, z0: r.at - hw, z1: r.at + hw } : { x0: r.at - hw, x1: r.at + hw, z0: r.a0, z1: r.a1 });
    }
    for (const c of P.corridors || []) {
      const hw = (c.half || 20) + 8;
      out.push(c.ax === "x" ? { x0: c.at - hw, x1: c.at + hw, z0: -1e9, z1: 1e9 } : { x0: -1e9, x1: 1e9, z0: c.at - hw, z1: c.at + hw });
    }
    return out;
  }
  function inCut(cuts, x, z) {
    for (const c of cuts) if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true;
    return false;
  }

  /* ---- AT LOAD: the walls as data, the water widened, the bands and the
     colliders. Returns the walls (also kept on P._riverWalls). ---- */
  function embank(P, bodies, city, lakesIn) {
    if (!P || !bodies) return null;
    // one body for a plain river, one per channel for an island river
    const list = [].concat(bodies).filter(function (b) { return b && b.kind === "path" && b.pts && b.pts.length > 1; });
    if (!list.length) return null;
    // the river's own edge, before the widening
    for (const B of list) B._face = Array.isArray(B.half) ? B.half.slice() : B.pts.map(function () { return +B.half || 40; });
    const cuts = cutBoxes(P);
    const PLAN = CBZ.worldPlan;
    const lakes = (lakesIn || P.lakes || []).slice();
    const walls = [];
    for (let bi = 0; bi < list.length; bi++) {
      const B = list[bi], hs = B._face;
      for (const s of [1, -1]) {
        const face = offsetLine(B.pts, hs, s);
        const back = offsetLine(B.pts, hs.map(function (h) { return h + BACK; }), s);
        // which segments stand: not in another channel's water or walk (an
        // island river's arms meet the main river), not where the river has
        // reached the sea or a lake
        const keep = [];
        for (let i = 0; i + 1 < face.length; i++) {
          const mx = (face[i].x + face[i + 1].x) / 2, mz = (face[i].z + face[i + 1].z) / 2;
          const bx = (back[i].x + back[i + 1].x) / 2, bz = (back[i].z + back[i + 1].z) / 2;
          let ok = true;
          // (three points along it: a long segment can cross a junction's
          // water with its middle still on the bank)
          for (let bj = 0; bj < list.length && ok; bj++) {
            if (bj === bi) continue;
            for (const t of [0.2, 0.5, 0.8]) {
              const fx = face[i].x + (face[i + 1].x - face[i].x) * t, fz = face[i].z + (face[i + 1].z - face[i].z) * t;
              const gx = back[i].x + (back[i + 1].x - back[i].x) * t, gz = back[i].z + (back[i + 1].z - back[i].z) * t;
              if (bodyEdge(list[bj], fx, fz) < BACK || bodyEdge(list[bj], gx, gz) < 0) { ok = false; break; }
            }
          }
          if (ok && PLAN && PLAN.landAt && (PLAN.landAt(mx, mz) < 30 || PLAN.landAt(bx, bz) < 10)) ok = false;
          for (const l of lakes) if (ok && l && Math.hypot(mx - l.x, mz - l.z) < (l.r || 0) + BACK + 6) ok = false;
          keep.push(ok);
        }
        walls.push({ body: B, side: s, face: face, back: back, keep: keep });
      }
    }
    // widen the water: its edge now runs under the back of the walk
    for (const B of list) {
      B.half = B._face.map(function (h) { return h + BACK; });
      B.walled = true;
      if (B.bbox) { B.bbox.minX -= BACK; B.bbox.maxX += BACK; B.bbox.minZ -= BACK; B.bbox.maxZ += BACK; }
      if (Object.prototype.hasOwnProperty.call(B, "_maxHalf")) B._maxHalf = null;
    }
    // the walk is stood on; the face is solid below it; the parapet is solid
    // above it except where a bridge, the railway or a freeway crosses
    for (const W of walls) {
      let run = null;
      const flush = function () {
        if (run && run.inner.length > 1 && CBZ.waterDeckBand) CBZ.waterDeckBand({ name: (P.name || "metro") + " river walk", inner: run.inner, outer: run.outer });
        run = null;
      };
      for (let i = 0; i + 1 < W.face.length; i++) {
        if (!W.keep[i]) { flush(); continue; }
        const f0 = W.face[i], f1 = W.face[i + 1], b0 = W.back[i], b1 = W.back[i + 1];
        // the band: from 1.5 m behind the back line to 0.6 m past the face
        const o0 = outward(f0, b0, -0.6), o1 = outward(f1, b1, -0.6), i0 = outward(b0, f0, -1.5), i1 = outward(b1, f1, -1.5);
        if (!run) run = { inner: [i0], outer: [o0] };
        run.inner.push(i1); run.outer.push(o1);
        if (!CBZ.colliders) continue;
        const L = Math.hypot(f1.x - f0.x, f1.z - f0.z);
        if (!(L > 0.5)) continue;
        const ux = (f1.x - f0.x) / L, uz = (f1.z - f0.z) / L;
        // n: from the face toward the walk
        let nx = b0.x - f0.x, nz = b0.z - f0.z; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
        const yaw = Math.atan2(ux, uz);
        const oc = function (cx, cz, hw, hd, y0, y1) {
          const c = CBZ.orientedCollider ? CBZ.orientedCollider(cx, cz, hw, hd, yaw, y0, y1)
            : { minX: cx - hd, maxX: cx + hd, minZ: cz - hd, maxZ: cz + hd, y0: y0, y1: y1 };
          c.noCam = true; CBZ.colliders.push(c);
        };
        // the face below the walk: from 2 m in to 0.3 m out
        oc((f0.x + f1.x) / 2 + nx * 0.85, (f0.z + f1.z) / 2 + nz * 0.85, 1.15, L / 2 + 0.2, -30, -0.06);
        // the parapet, in pieces between the crossings
        let a = -1;
        const n = Math.max(1, Math.round(L / PIECE));
        for (let k = 0; k <= n; k++) {
          const t = k / n, px = f0.x + (f1.x - f0.x) * t + nx * 0.45, pz = f0.z + (f1.z - f0.z) * t + nz * 0.45;
          const open = k < n && !inCut(cuts, px + ux * L / n / 2, pz + uz * L / n / 2);
          if (open && a < 0) a = t;
          if ((!open || k === n) && a >= 0) {
            const tb = k === n && open ? 1 : t;
            const sx = f0.x + (f1.x - f0.x) * a, sz = f0.z + (f1.z - f0.z) * a, ex = f0.x + (f1.x - f0.x) * tb, ez = f0.z + (f1.z - f0.z) * tb;
            const len = Math.hypot(ex - sx, ez - sz);
            if (len > 0.8) oc((sx + ex) / 2 + nx * 0.4, (sz + ez) / 2 + nz * 0.4, 0.22, len / 2, 0, 0.55);
            a = -1;
          }
        }
      }
      flush();
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    P._riverWalls = { walls: walls, cuts: cuts };
    return P._riverWalls;
  }
  // a point d metres from p toward q (negative: away from q)
  function outward(p, q, d) {
    const dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz) || 1;
    return { x: p.x + dx / L * d, z: p.z + dz / L * d };
  }

  /* ---- THE DRAWING: merged per ~400 m of bank (one draw call each), on
     the shared vertex-colour accumulator (city/quayside.js shoreAcc) ---- */
  const COL = {
    pave: 0xa59e92, pave2: 0x968f84, cope: 0xbab4a8, cope2: 0xaaa497,
    face: 0x5b574f, face2: 0x4f4c45, weed: 0x33382a, slime: 0x2a2e25,
    para: 0x8f8a80, paraCap: 0xb3ada0, iron: 0x24272a, lamp: 0x2b2f34, glow: 0xf2e6c2, wood: 0x76593f,
  };
  function build(P, root, id) {
    const RW = P && P._riverWalls;
    if (!RW || !root || !CBZ.shoreAcc) return 0;
    const lite = CBZ.facadeLite ? CBZ.facadeLite() : false;
    const cuts = RW.cuts;
    let meshes = 0;
    const paved = [];
    for (const W of RW.walls) {
      let A = CBZ.shoreAcc(), len = 0, chunk = 0, along = 0, lift = 0;
      const C = {};
      for (const k in COL) C[k] = A.col(COL[k]);
      const flush = function () {
        const m = A.build((id || "metro") + "-river-wall-" + (W.side > 0 ? "l" : "r") + "-" + (chunk++));
        if (m) { m.castShadow = false; m.receiveShadow = true; root.add(m); meshes++; }
        A = CBZ.shoreAcc(); len = 0; lift = chunk & 1 ? 0.012 : 0;      // (at a bend the last length of one mesh lies over the first of the next)
      };
      for (let i = 0; i + 1 < W.face.length; i++) {
        if (!W.keep[i]) continue;
        const f0 = W.face[i], f1 = W.face[i + 1], b0 = W.back[i], b1 = W.back[i + 1];
        const L = Math.hypot(f1.x - f0.x, f1.z - f0.z);
        if (!(L > 0.5)) continue;
        const ux = (f1.x - f0.x) / L, uz = (f1.z - f0.z) / L;
        let nx = b0.x - f0.x, nz = b0.z - f0.z; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
        const ry = -Math.atan2(uz, ux);                                   // a box's x along the wall
        const w = (Math.hypot(b0.x - f0.x, b0.z - f0.z) + Math.hypot(b1.x - f1.x, b1.z - f1.z)) / 2;
        // a point t of the way along the face, d metres in from it
        const at = function (t, d) { return [f0.x + (f1.x - f0.x) * t + nx * d, f0.z + (f1.z - f0.z) * t + nz * d]; };
        const strip = function (t0, t1, d, y, h, depth, col) {
          const p = at((t0 + t1) / 2, d);
          A.box(p[0], y + lift, p[1], (t1 - t0) * L + 0.05, h, depth, col, ry);
        };
        // THE WALL, the whole segment: its water face on the river's old edge
        // (d = 0), 0.9 m of stone behind it, down past the bed; the weed line
        // at the tide mark and the courses on its face
        strip(0, 1, 0.45, (DECK_Y + FACE_BOT) / 2, DECK_Y - FACE_BOT, 0.9, C.face);
        strip(0, 1, -0.02, -0.68, 0.4, 0.04, C.weed);
        strip(0, 1, -0.025, -1.0, 0.26, 0.05, C.slime);
        if (!lite) for (const y of [-0.3, -1.4]) strip(0, 1, -0.03, y, 0.05, 0.06, C.face2);
        // THE WALK and its parapet, in runs between the crossings (a bridge,
        // the railway or a freeway: there the bridge's abutment is the wall)
        const n = Math.max(1, Math.round(L / PIECE));
        let a = -1;
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const open = k < n && !inCut(cuts, at(t + 0.5 / n, 2)[0], at(t + 0.5 / n, 2)[1]);
          if (open && a < 0) a = t;
          if ((!open || k === n) && a >= 0) {
            const tb = k === n && open ? 1 : t;
            // paving from the wall back to the city's ground, the far kerb
            strip(a, tb, (0.9 + w) / 2, DECK_Y - 0.06, 0.12, Math.max(1, w - 0.9), C.pave);
            paved.push({ p: [].concat(at(a, 0), at(tb, 0), at(tb, w), at(a, w)), y: DECK_Y });
            strip(a, tb, w - 0.1, DECK_Y + 0.02, 0.2, 0.22, C.cope2);
            // the parapet wall on the coping
            strip(a, tb, 0.4, DECK_Y + 0.36, 0.56, 0.4, C.para);
            // the coping and the parapet's capping in 6 m stones, two tones
            const m = Math.max(1, Math.round((tb - a) * L / PIECE));
            for (let q = 0; q < m; q++) {
              const s0 = a + (tb - a) * q / m, s1 = a + (tb - a) * (q + 1) / m;
              strip(s0, s1 - 0.03 / L, 0.4, DECK_Y + 0.01, 0.14, (q & 1) ? 0.984 : 1.0, (q & 1) ? C.cope2 : C.cope);      // (each tone its own depth: at a bend two stones lap, a hair out of line)
              if (!lite) strip(s0, s1 - 0.03 / L, 0.4, DECK_Y + 0.68, 0.1, (q & 1) ? 0.504 : 0.52, (q & 1) ? C.paraCap : C.cope);
            }
            a = -1;
          }
          if (k === n) break;
          // a lamp every ~36 m, a bench between, a ladder every ~60 m (not
          // on a phone: the walk and the wall are what reads from a car)
          const piece = L / n;
          const prev = along; along += piece;
          if (lite || !open) continue;
          const tm = t + 0.5 / n;
          if (Math.floor(along / 36) !== Math.floor(prev / 36)) {
            const q = at(tm, 1.4);
            A.cyl(q[0], DECK_Y, q[1], 0.07, 0.11, 4.4, 6, C.lamp);
            const hd = at(tm, 1.0);
            A.box(hd[0], DECK_Y + 4.45, hd[1], 0.7, 0.12, 0.3, C.lamp, ry);
            A.box(hd[0], DECK_Y + 4.33, hd[1], 0.5, 0.08, 0.22, C.glow, ry);
            const bq = at(tm, 2.6), sx = ux * 9, sz = uz * 9;
            if (h01(bq[0], bq[1], 41) < 0.8) {
              A.box(bq[0] + sx, DECK_Y + 0.42, bq[1] + sz, 1.9, 0.06, 0.45, C.wood, ry);
              const bb = at(tm, 2.85);
              A.box(bb[0] + sx, DECK_Y + 0.68, bb[1] + sz, 1.9, 0.42, 0.06, C.wood, ry);
              for (const e of [-0.8, 0.8]) A.box(bq[0] + sx + ux * e, DECK_Y + 0.2, bq[1] + sz + uz * e, 0.07, 0.4, 0.5, C.iron, ry);
            }
          }
          if (Math.floor(along / 60) !== Math.floor(prev / 60)) {
            const r = at(tm, -0.1), h = at(tm, 0.25);
            for (const e of [-0.22, 0.22]) {
              A.box(r[0] + ux * e, -1.0, r[1] + uz * e, 0.05, 2.3, 0.05, C.iron, ry);
              A.box(h[0] + ux * e, DECK_Y + 0.85, h[1] + uz * e, 0.05, 0.05, 0.75, C.iron, ry);
            }
            for (let y = -1.9; y <= -0.1; y += 0.45) A.box(r[0], y, r[1], 0.44, 0.04, 0.04, C.iron, ry);
          }
        }
        len += L;
        if (len > 400) flush();
      }
      flush();
    }
    if (CBZ.registerDrawnGround) CBZ.registerDrawnGround(paved, { name: (id || "metro") + " river walk" });
    return meshes;
  }

  CBZ.riverWalls = { embank: embank, build: build, BACK: BACK };
})();
