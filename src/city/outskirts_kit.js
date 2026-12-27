/* ============================================================
   city/outskirts_kit.js — the buildings out past the city, built as the
   real things they are.

   What was there before (the layout + fake-3D sweep, 2026-12):
   · the desert motel was ONE 40 x 12 m glass shop box with "MOTEL" over it:
     no rooms, no doors, no office, no parking;
   · the diner next to the gas stop was an empty glass box;
   · the farm's barn was a glass shop box under a four-sided pyramid with a
     white bar on the wall for a door;
   · the hunter's cabin in the snow was a glass shop front under a slab;
   · the beach's two vendor stalls were a table, four sticks and a striped lid.

   Each builder here lays one merged mesh per material (a few draw calls a
   building), real colliders with real openings, and hands back the points
   the game hangs on the place (door, vendor spot, seats, beds).

   A builder works in its own local frame: origin on the ground at the
   building's centre, -z is the FRONT (the road side), ry turns it.

   Publishes CBZ.outskirts = { motel, diner, barn, logCabin, beachCart }.
   Needs CBZ.airfieldParts (city/airport_kit.js) for the merge + materials.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };

  // ---------------------------------------------------------------- frame
  function Frame(root, ox, oy, oz, ry) {
    this.root = root; this.ox = ox; this.oy = oy || 0; this.oz = oz; this.ry = ry || 0;
    this.c = Math.cos(this.ry); this.s = Math.sin(this.ry);
    this.bk = Object.create(null);
    this.cols = []; this.plats = [];
    // a shape drawn once at nought for many places (an instance's): what it stands on is not here
    this.shape = !!root && !root.parent && !root.children.length && !ox && !this.oy && !oz;
  }
  Frame.prototype.w = function (x, z) {        // local -> world [x, z]
    return [this.ox + x * this.c + z * this.s, this.oz - x * this.s + z * this.c];
  };
  Frame.prototype.wp = function (x, y, z) { const p = this.w(x, z); return { x: p[0], y: this.oy + y, z: p[1] }; };
  Frame.prototype.dir = function (nx, nz) {    // local direction -> world
    return [nx * this.c + nz * this.s, -nx * this.s + nz * this.c];
  };
  Frame.prototype.put = function (key, g) { (this.bk[key] || (this.bk[key] = [])).push(g); return g; };
  // a box, local centre, optional own yaw / pitch / roll
  // Hard paving laid on the ground (a slab, an apron, a step, a kerb, a pad)
  // is walked on at its drawn top: any such box sitting on y=0 and low enough
  // to step onto stands its own walk platform. Without it you walked every
  // apron, collar pad and back step 5-24 cm inside the concrete.
  // So is any other piece broad enough to put a foot on, whatever it is called:
  // named by five colours, a kerb of "concB", a step of "adobeDk", a stage of
  // "wood" were still walked through at the shins.
  const PAVED = { conc: 1, concDk: 1, asphalt: 1, stone: 1, gravel: 1 };
  const NOT_FLOOR = /water|glass|lamp|bulb|ember|glow|oil|neon/i;
  function underfoot(key, y, h, w, d) {
    const top = y + h / 2, thin = Math.min(w, d);
    if (y - h / 2 > 0.05 || !(top > 0.02) || top > 0.46) return false;
    if (PAVED[key]) return thin >= 0.12;
    // (knee high and small is a crate or a seat, not a floor)
    return !NOT_FLOOR.test(key) && thin >= 0.5 && Math.max(w, d) >= 0.8 && (top <= 0.3 || w * d >= 3);
  }
  Frame.prototype.box = function (key, x, y, z, w, h, d, ry, rx, rz) {
    const K = CBZ.airfieldParts;
    const g = K ? K.box(w, h, d, 1) : new THREE.BoxGeometry(w, h, d);
    if (rz) g.rotateZ(rz);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    if (!rx && !rz && !this.shape && underfoot(key, y, h, w, d)) this.plat(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h / 2, ry);
    return this.put(key, g);
  };
  Frame.prototype.cyl = function (key, x, y, z, rt, rb, h, seg, rx, rz, open) {
    const K = CBZ.airfieldParts, g = K ? K.round(rt, rb, h, seg, open) : new THREE.CylinderGeometry(rt, rb, h, seg || 10, 1, !!open);
    if (rz) g.rotateZ(rz);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    if (!rx && !rz && !open && !this.shape && rt >= 0.4 && underfoot(key, y, h, rt * 2, rt * 2)) this.round(x, z, rt, y + h / 2);
    return this.put(key, g);
  };
  // a round floor: strips across it, each as deep as the round is there
  Frame.prototype.round = function (x, z, r, top) {
    const n = Math.max(3, Math.min(9, Math.ceil(r / 0.6)));
    for (let i = 0; i < n; i++) {
      const a = -r + 2 * r * i / n, b = a + 2 * r / n, m = (a + b) / 2, k = Math.sqrt(Math.max(0, r * r - m * m));
      this.plat(x + a, x + b, z - k, z + k, top);
    }
  };
  // a square-section member from a to b
  Frame.prototype.bar = function (key, ax, ay, az, bx, by, bz, t, tt) {
    const K = CBZ.airfieldParts;
    return this.put(key, K.member(ax, ay, az, bx, by, bz, t, tt));
  };
  Frame.prototype.rod = function (key, ax, ay, az, bx, by, bz, r, seg) {
    const K = CBZ.airfieldParts;
    return this.put(key, K.tube(ax, ay, az, bx, by, bz, r, seg || 8));
  };
  // an extruded profile: pts in the local XY plane (x along the wall, y up),
  // depth along +z from z0
  Frame.prototype.prism = function (key, pts, z0, depth, ry) {
    const K = CBZ.airfieldParts;
    const g = K.prism(pts, depth);
    g.translate(0, 0, z0);
    if (ry) g.rotateY(ry);
    return this.put(key, g);
  };
  // a collider from local extents (any of the four right-angle turns)
  Frame.prototype.solid = function (x0, x1, z0, z1, y0, y1, extra) {
    const a = this.w(x0, z0), b = this.w(x1, z1);
    const c = { minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]),
      y0: this.oy + (y0 == null ? 0 : y0), y1: this.oy + (y1 == null ? 3 : y1), noCam: true };
    if (extra) Object.assign(c, extra);
    if (CBZ.colliders) CBZ.colliders.push(c);
    this.cols.push(c);
    return c;
  };
  // Keep panes separate from the merged shell. A town can rotate this frame
  // before placing it in the world. Use the same local rectangle for the
  // visible pane, its collision shape and the hole in its supporting wall.
  Frame.prototype.glaze = function (key, x, y, z, w, h, d) {
    if (!CBZ.addBreakableGlass) return this.box(key,x,y,z,w,h,d);
    (this.panes || (this.panes = [])).push({key,x,y,z,w,h,d});
  };
  // Only the wall runs explicitly built around glass are split. Furniture,
  // bars, roofs and unrelated rooms behind them keep their own collision.
  Frame.prototype.glazedWall = function (x0, x1, z0, z1, y0, y1) {
    if (!CBZ.addBreakableGlass) return this.solid(x0,x1,z0,z1,y0,y1);
    (this.glazedWalls || (this.glazedWalls = [])).push({x0,x1,z0,z1,y0,y1});
  };
  function buildWindowWall(F, wall) {
    const {x0,x1,z0,z1,y0,y1} = wall, alongX = x1-x0 >= z1-z0;
    const start = alongX ? x0 : z0, end = alongX ? x1 : z1;
    const cuts = [];
    for (const p of F.panes || []) {
      if ((p.w > p.d) !== alongX || p.x < x0-.001 || p.x > x1+.001 ||
          p.z < z0-.001 || p.z > z1+.001 || p.y <= y0 || p.y >= y1) continue;
      const t = alongX ? p.x : p.z, r = (alongX ? p.w : p.d)/2;
      cuts.push({a:Math.max(start,t-r), b:Math.min(end,t+r), lo:p.y-p.h/2, hi:p.y+p.h/2});
    }
    function band(a,b,lo,hi) {
      if (b-a < .001 || hi-lo < .001) return;
      if (alongX) F.solid(a,b,z0,z1,lo,hi); else F.solid(x0,x1,a,b,lo,hi);
    }
    let at = start;
    for (const p of cuts.sort((a,b)=>a.a-b.a)) {
      band(at,p.a,y0,y1);
      band(p.a,p.b,y0,p.lo);
      band(p.a,p.b,p.hi,y1);
      at = p.b;
    }
    band(at,end,y0,y1);
  }
  // a piece of wall that is glass (or bars) from ya to yb: a body stops at all of it, a look at what is over and under the glass
  Frame.prototype.window = function (x0, x1, z0, z1, y0, y1, ya, yb) {
    const c = this.solid(x0, x1, z0, z1, y0, y1), X = c.maxX - c.minX >= c.maxZ - c.minZ;
    c.eyes = [X ? c.minX : c.minZ, X ? c.maxX : c.maxZ, this.oy + ya, this.oy + yb];
    return c;
  };
  // (ry: the piece's own turn. Not square to the world, it keeps its turned footprint, as a diagonal flight does: systems/stairs.js)
  Frame.prototype.plat = function (x0, x1, z0, z1, top, ry) {
    const m = this.w((x0 + x1) / 2, (z0 + z1) / 2), t = this.ry + (ry || 0), ux = Math.cos(t), uz = -Math.sin(t), hl = Math.abs(x1 - x0) / 2, hw = Math.abs(z1 - z0) / 2;
    const ex = Math.abs(ux) * hl + Math.abs(uz) * hw, ez = Math.abs(uz) * hl + Math.abs(ux) * hw;
    const p = { minX: m[0] - ex, maxX: m[0] + ex, minZ: m[1] - ez, maxZ: m[1] + ez, top: this.oy + top };
    if (Math.abs(ux) > 1e-3 && Math.abs(uz) > 1e-3) p.obb = { cx: m[0], cz: m[1], ux: ux, uz: uz, hl: hl, hw: hw };
    if (CBZ.platforms) CBZ.platforms.push(p);
    this.plats.push(p);
    return p;
  };
  // merge every bucket into one mesh each, placed by the frame
  Frame.prototype.finish = function (mats, shadow) { return this.finishSteps(mats, shadow).next().value; };
  Frame.prototype.finishSteps = function* (mats, shadow, tired) {       // (tired: it may pause between two of them, config.js CBZ.pacer)
    const K = CBZ.airfieldParts;
    const grp = new THREE.Group();
    grp.position.set(this.ox, this.oy, this.oz);
    grp.rotation.y = this.ry;
    this.root.add(grp);
    if (this.glazedWalls) for (const wall of this.glazedWalls) buildWindowWall(this, wall);
    if (this.panes) for (const p of this.panes) {
      CBZ.addBreakableGlass(grp, { x:p.x, y:p.y, z:p.z, w:p.w, h:p.h, d:p.d,
        ox:this.ox, oy:this.oy, oz:this.oz, yaw:this.ry, role:"town" });
    }
    this.panes = this.glazedWalls = null;
    for (const key of Object.keys(this.bk)) {
      const m = mats[key] || cmat(0x888888);
      const mesh = K.addMerged(grp, this.bk[key], m, { cast: shadow ? shadow[key] !== false : true, name: key });
      if (mesh) mesh.userData.outskirts = key;
      delete this.bk[key];      // (merged: a town's people know the street's kit by a question of theirs, and with it lay every plank of it, 35 MB in one city)
      if (tired && tired()) { yield; tired(true); }
    }
    grp.updateMatrixWorld(true);
    if (this._doors && this._doors.length && CBZ.cityUnitDoors && CBZ.cityUnitDoors.add) {
      const D = CBZ.cityUnitDoors;
      this.doors = [];
      for (const pd of this._doors) {
        const dRec = D.add({
          id: "outskirts:" + pd.label.toLowerCase().replace(/\s+/g, "-") + ":" + Math.round(pd.wp.x * 10) + ":" + Math.round(pd.wp.z * 10),
          label: pd.label, x: pd.wp.x, z: pd.wp.z, floorY: pd.wp.y, col: pd.col,
          dirX: pd.dir[0], dirZ: pd.dir[1], runX: Math.abs(pd.dir[0]) > 0.5, w: pd.w, h: pd.h, hex: pd.hex,
          hinge: pd.hinge || -1, side: pd.side || 1, root: grp, free: !!pd.free,
          leaf: function (Lw, Hh, hf) {
            const lg = new THREE.Group();
            const G0 = pd.kit && D.leafGeometry ? D.leafGeometry(Lw, Hh, hf) : null;
            if (G0) {
              const wm = new THREE.Mesh(G0.wood, new THREE.MeshLambertMaterial({ color: pd.hex }));
              const bm = new THREE.Mesh(G0.brass, new THREE.MeshLambertMaterial({ color: 0xc9a45a }));
              wm.receiveShadow = true; bm.receiveShadow = true;
              lg.add(wm, bm);
            } else {
              const m = new THREE.Mesh(new THREE.BoxGeometry(Lw, Hh, 0.05), new THREE.MeshLambertMaterial({ color: pd.hex }));
              m.position.set(Lw / 2, Hh / 2, 0); m.receiveShadow = true; lg.add(m);
              const handle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.14), new THREE.MeshLambertMaterial({ color: 0xc8ccd2 }));
              handle.position.set(Lw - 0.12, 1.0, 0); lg.add(handle);
            }
            return lg;
          },
        });
        if (dRec) this.doors.push(dRec);
      }
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    if (CBZ.losWalls && this.cols.length) CBZ.losWalls(grp, this.cols);        // (what a body stops at in this house, a look and a round stop at)
    return grp;
  };

  // ---------------------------------------------------------------- materials
  function M() {
    const K = CBZ.airfieldParts;
    const once = K.once;
    const lam = function (key, hex, o) {
      return once("outsk|" + key, function () { return new THREE.MeshLambertMaterial(Object.assign({ color: hex }, o || {})); });
    };
    return {
      K: K, lam: lam,
      plaster: function (t) { return K.plasterMat(t); },
      wood: function (t) { return K.woodMat(t); },
      conc: function (t) { return K.concreteMat(t); },
      steel: function (t) { return K.steelMat(t); },
      corr: function (t) { return K.corrugatedMat(t); },
      deck: function (t) { return K.deckMat(t); },
      glass: function () { return K.glassMat(0.38); },
      paint: function (hex) { return lam("p" + hex, hex); },
      decal: function (hex, factor, units) {
        const f = factor == null ? -1 : factor, u = units == null ? -4 : units;
        return lam("d" + hex + "|" + f + "|" + u, hex, { polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: u });
      },
      // a lamp, a tube, a lit pane: dark by day, lit when the street's lamps are (`always`: a fire, an
      // ember). They burned at noon as at midnight: every lamp, neon and lit window of Frontier
      glow: function (hex, ei, always) {
        const e = ei == null ? 0.6 : ei, m = lam("g" + hex + "|" + ei + (always ? "|a" : ""), hex, { emissive: hex, emissiveIntensity: e });
        if (!always && K.glow && m._afNight == null) K.glow(m, Math.min(e, 0.05), e);
        return m;
      },
    };
  }

  // ---------------------------------------------------------------- shared bits
  // a framed window in a wall that runs along x (face normal -z or +z):
  // frame, sill, two panes and a mullion; cx/cy = centre, zf = the wall face
  function windowX(F, cx, cy, zf, w, h, out, frameKey, glassKey) {
    const s = out;                                     // -1: faces -z, +1: faces +z
    F.glaze(glassKey, cx, cy, zf, w, h, 0.03);
    F.box(frameKey, cx, cy + h / 2 + 0.04, zf + s * 0.03, w + 0.16, 0.08, 0.1);
    F.box(frameKey, cx, cy - h / 2 - 0.05, zf + s * 0.07, w + 0.26, 0.06, 0.18);      // sill
    for (const k of [-1, 1]) F.box(frameKey, cx + k * (w / 2 + 0.04), cy, zf + s * 0.03, 0.08, h + 0.16, 0.1);
    F.box(frameKey, cx, cy, zf + s * 0.03, 0.05, h, 0.06);                               // mullion
  }
  // the same for a wall along z (face normal -x or +x)
  function windowZ(F, xf, cy, cz, w, h, out, frameKey, glassKey) {
    const s = out;
    F.glaze(glassKey, xf, cy, cz, 0.03, h, w);
    F.box(frameKey, xf + s * 0.03, cy + h / 2 + 0.04, cz, 0.1, 0.08, w + 0.16);
    F.box(frameKey, xf + s * 0.07, cy - h / 2 - 0.05, cz, 0.18, 0.06, w + 0.26);
    for (const k of [-1, 1]) F.box(frameKey, xf + s * 0.03, cy, cz + k * (w / 2 + 0.04), 0.1, h + 0.16, 0.08);
  }
  // a wall along x from x0 to x1 at z (thickness t), with openings
  // [{x0,x1,y0,y1}] cut out of it; colliders follow the solid parts
  function wallX(F, key, x0, x1, z, t, h, holes, y0, noCol) {
    y0 = y0 || 0;
    holes = (holes || []).slice().sort(function (a, b) { return a.x0 - b.x0; });
    let x = x0;
    for (const o of holes) {
      if (o.x0 > x) { F.box(key, (x + o.x0) / 2, y0 + h / 2, z, o.x0 - x, h, t); if (!noCol) F.solid(x, o.x0, z - t / 2, z + t / 2, y0, y0 + h); }
      if (o.y0 > 0.01) F.box(key, (o.x0 + o.x1) / 2, y0 + o.y0 / 2, z, o.x1 - o.x0, o.y0, t);
      if (o.y1 < h - 0.01) F.box(key, (o.x0 + o.x1) / 2, y0 + (o.y1 + h) / 2, z, o.x1 - o.x0, h - o.y1, t);
      if (!noCol && o.y0 > 0.01) F.glazedWall(o.x0, o.x1, z - t / 2, z + t / 2, y0, y0 + h);
      x = o.x1;
    }
    if (x1 > x) { F.box(key, (x + x1) / 2, y0 + h / 2, z, x1 - x, h, t); if (!noCol) F.solid(x, x1, z - t / 2, z + t / 2, y0, y0 + h); }
  }
  function wallZ(F, key, z0, z1, x, t, h, holes, y0, noCol) {
    y0 = y0 || 0;
    holes = (holes || []).slice().sort(function (a, b) { return a.z0 - b.z0; });
    let z = z0;
    for (const o of holes) {
      if (o.z0 > z) { F.box(key, x, y0 + h / 2, (z + o.z0) / 2, t, h, o.z0 - z); if (!noCol) F.solid(x - t / 2, x + t / 2, z, o.z0, y0, y0 + h); }
      if (o.y0 > 0.01) F.box(key, x, y0 + o.y0 / 2, (o.z0 + o.z1) / 2, t, o.y0, o.z1 - o.z0);
      if (o.y1 < h - 0.01) F.box(key, x, y0 + (o.y1 + h) / 2, (o.z0 + o.z1) / 2, t, h - o.y1, o.z1 - o.z0);
      if (!noCol && o.y0 > 0.01) F.glazedWall(x - t / 2, x + t / 2, o.z0, o.z1, y0, y0 + h);
      z = o.z1;
    }
    if (z1 > z) { F.box(key, x, y0 + h / 2, (z + z1) / 2, t, h, z1 - z); if (!noCol) F.solid(x - t / 2, x + t / 2, z, z1, y0, y0 + h); }
  }
  // a door leaf hung in an opening along x: hinge at hx, width w, swung
  // `open` radians inward (+z); panels, a handle, a frame round the opening
  function doorX(F, hx, z, w, h, open, side, leafKey, frameKey, metalKey, y0) {
    y0 = y0 || 0;
    // frame (jambs + head) on the outside face
    F.box(frameKey, hx + side * w / 2, y0 + h + 0.05, z, w + 0.2, 0.1, 0.28);
    F.box(frameKey, hx - side * 0.05, y0 + h / 2, z, 0.1, h, 0.28);
    F.box(frameKey, hx + side * (w + 0.05), y0 + h / 2, z, 0.1, h, 0.28);
    // the leaf, turned about its hinge
    const a = open * side;                       // which way it swings in
    const lx = hx + side * Math.cos(open) * w / 2, lz = z + Math.sin(open) * w / 2;
    F.box(leafKey, lx, y0 + h / 2, lz, w - 0.02, h - 0.02, 0.045, -a);
    // raised panels: two thin boxes proud of the leaf
    const ox = -Math.sin(open) * 0.03 * side, oz = -Math.cos(open) * 0.03;
    F.box(leafKey, lx + ox, y0 + h * 0.72, lz + oz, w * 0.62, h * 0.3, 0.02, -a);
    F.box(leafKey, lx + ox, y0 + h * 0.3, lz + oz, w * 0.62, h * 0.36, 0.02, -a);
    // the handle near the free edge, both faces
    const fx = hx + side * Math.cos(open) * (w - 0.1), fz = z + Math.sin(open) * (w - 0.1);
    F.box(metalKey, fx - Math.sin(open) * 0.06 * side, y0 + 1.0, fz - Math.cos(open) * 0.06, 0.12, 0.03, 0.03, -a);
    F.box(metalKey, fx + Math.sin(open) * 0.06 * side, y0 + 1.0, fz + Math.cos(open) * 0.06, 0.12, 0.03, 0.03, -a);
    if (open < 0.15) F.solid(hx + Math.min(0, side * w), hx + Math.max(0, side * w), z - 0.06, z + 0.06, y0, y0 + h);
  }

  // furniture pieces (local frame, floor at y0)
  // a bed: its head at the -end of `axis` ("x" or "z"), or the + end with flip
  function bed(F, x, z, y0, len, wid, axis, keys, flip) {
    const L = len, W = wid, sg = flip ? -1 : 1;
    const along = axis === "x";
    const bx = function (cx, cy, cz, w, h, d, key) { cz *= sg; if (along) F.box(key, x + cz, y0 + cy, z + cx, d, h, w); else F.box(key, x + cx, y0 + cy, z + cz, w, h, d); };
    bx(0, 0.2, 0, W, 0.22, L, keys.frame);                       // base
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(sx * (W / 2 - 0.06), 0.05, sz * (L / 2 - 0.06), 0.08, 0.1, 0.08, keys.frame);
    bx(0, 0.42, 0.03, W - 0.06, 0.22, L - 0.1, keys.sheet);      // mattress
    bx(0, 0.545, 0.25, W - 0.02, 0.04, L * 0.68, keys.cover);    // duvet over the foot two-thirds
    bx(0, 0.56, L * 0.5 - 0.06, W, 0.12, 0.12, keys.cover);      // the fold at the foot... rolled edge
    for (const k of [-1, 1]) bx(k * W / 4, 0.6, -L / 2 + 0.3, W / 2 - 0.1, 0.13, 0.4, keys.sheet);   // pillows
    bx(0, 0.75, -L / 2 - 0.04, W + 0.1, 1.0, 0.08, keys.frame);  // headboard
  }

  // ===================================================================
  //  THE ROADSIDE MOTEL
  //  A single-storey row of rooms behind a covered walk, the office with
  //  its desk at the end nearest the road sign, a parking stall in front
  //  of every door. Each room: door, window, wall AC, a bed, a desk and
  //  TV, a bathroom at the back behind its own door.
  // ===================================================================
  function motel(o) {
    const L = M();
    const F = new Frame(o.root, o.x, o.y || 0, o.z, o.ry || 0);
    const ROOMS = o.rooms || 9, RW = 4.0;
    const SLAB = 0.15, WH = 2.85, T = 0.2;                  // slab top, wall height, wall thickness
    const ZF = 3.2, ZB = 12.4;                              // front and back wall lines (local z)
    const XR0 = -14.6, XR1 = XR0 + ROOMS * RW;              // the room run
    const XO0 = -24.6, XO1 = XR0;                           // the office
    const BATH = 2.5;                                       // bathroom depth at the back
    const body = o.body || 0xe8d3b0, trimC = o.trim || 0x8a4a2e, doorC = o.door || 0x2f6a6e;
    const yS = SLAB;

    // slab + the walkway in front of it (butted cleanly between slab and kerb)
    F.box("conc", (XO0 + XR1) / 2, SLAB / 2, (ZF + ZB) / 2, XR1 - XO0 + 0.3, SLAB, ZB - ZF + 0.3);
    F.box("conc", (XO0 + XR1) / 2, SLAB / 2, ZF - 1.315, XR1 - XO0 + 0.3, SLAB, 2.33);
    F.box("concDk", (XO0 + XR1) / 2, 0.075, ZF - 2.55, XR1 - XO0 + 0.4, 0.15, 0.14);      // kerb edge
    F.plat(XO0 - 0.15, XR1 + 0.15, ZF - 2.5, ZB + 0.15, SLAB);

    // ---- outer walls
    // back wall: one small frosted bathroom window per room
    const backHoles = [];
    for (let i = 0; i < ROOMS; i++) { const cx = XR0 + (i + 0.5) * RW + 0.9; backHoles.push({ x0: cx - 0.3, x1: cx + 0.3, y0: 1.6, y1: 2.15 }); }
    backHoles.push({ x0: XO0 + 4.5, x1: XO0 + 5.4, y0: 0, y1: 2.1 });                   // the office back door
    wallX(F, "wall", XO0, XR1, ZB, T, WH, backHoles, yS);
    for (let i = 0; i < ROOMS; i++) { const cx = XR0 + (i + 0.5) * RW + 0.9; windowX(F, cx, yS + 1.875, ZB + 0.02, 0.6, 0.55, 1, "trim", "frost"); }
    // end walls
    wallZ(F, "wall", ZF, ZB, XO0, T, WH, [{ z0: 6.0, z1: 8.4, y0: 0.9, y1: 2.2 }], yS);
    windowZ(F, XO0 - 0.02, yS + 1.55, 7.2, 2.4, 1.3, -1, "trim", "glass");
    wallZ(F, "wall", ZF, ZB, XR1, T, WH, [], yS);

    // ---- the office: glazed front, a door, a reception counter with the
    //      clerk behind it, a back office behind a partition, a toilet
    {
      const oHoles = [{ x0: XO0 + 0.6, x1: XO0 + 3.9, y0: 0.7, y1: 2.35 }, { x0: XO0 + 4.4, x1: XO0 + 5.5, y0: 0, y1: 2.25 }, { x0: XO0 + 6.0, x1: XO1 - 0.6, y0: 0.7, y1: 2.35 }];
      wallX(F, "wall", XO0, XO1, ZF, T, WH, oHoles, yS);
      F.glaze("glass", XO0 + 2.25, yS + 1.525, ZF, 3.3, 1.65, 0.03);
      F.glaze("glass", (XO0 + 6.0 + XO1 - 0.6) / 2, yS + 1.525, ZF, XO1 - 0.6 - XO0 - 6.0, 1.65, 0.03);
      for (const xx of [XO0 + 0.6, XO0 + 2.25, XO0 + 3.9, XO0 + 6.0, (XO0 + 6.0 + XO1 - 0.6) / 2, XO1 - 0.6]) F.box("trim", xx, yS + 1.525, ZF - 0.04, 0.08, 1.75, 0.12);
      F.box("trim", (XO0 + XO1) / 2, yS + 2.38, ZF - 0.04, XO1 - XO0 - 1.0, 0.08, 0.12);
      F.box("trim", (XO0 + XO1) / 2, yS + 0.68, ZF - 0.08, XO1 - XO0 - 1.0, 0.06, 0.2);
      F.box("tileF", (XO0 + XO1) / 2, yS + 0.02, (ZF + ZB) / 2, XO1 - XO0 - 0.2, 0.01, ZB - ZF - 0.2);
      // a glazed office door, propped open
      doorX(F, XO0 + 4.4, ZF, 1.1, 2.25, 1.35, 1, "door", "trim", "metal", yS);
      // reception counter across the room, with a flap at the end
      const cz = 6.4;
      F.box("wood", XO0 + 3.6, yS + 0.53, cz, 6.2, 1.06, 0.6);
      F.box("top", XO0 + 3.6, yS + 1.08, cz - 0.05, 6.35, 0.05, 0.75);
      F.box("woodDk", XO0 + 3.6, yS + 0.06, cz - 0.27, 6.2, 0.12, 0.06);
      F.solid(XO0 + 0.4, XO0 + 6.7, cz - 0.35, cz + 0.35, yS, yS + 1.1);
      // on the counter: a bell, a key board behind, a register
      F.cyl("metal", XO0 + 2.2, yS + 1.14, cz - 0.15, 0.04, 0.06, 0.06, 10);
      F.box("dark", XO0 + 5.0, yS + 1.22, cz + 0.05, 0.42, 0.22, 0.34);
      F.box("wood", XO0 + 3.2, yS + 1.75, 9.0 - 0.13, 1.4, 0.9, 0.04);                 // key board on the partition
      for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) F.box("metal", XO0 + 2.65 + k * 0.22, yS + 2.0 - r * 0.25, 9.0 - 0.17, 0.02, 0.09, 0.02);
      // the clerk's stool behind the counter
      F.cyl("metal", XO0 + 3.6, yS + 0.33, cz + 0.9, 0.025, 0.025, 0.62, 6);
      F.cyl("dark", XO0 + 3.6, yS + 0.66, cz + 0.9, 0.2, 0.2, 0.07, 12);
      // lobby: a rack of road maps and a bench under the window
      F.box("wood", XO1 - 1.4, yS + 0.45, ZF + 0.55, 2.0, 0.08, 0.5);
      for (const k of [-1, 1]) F.box("metal", XO1 - 1.4 + k * 0.9, yS + 0.22, ZF + 0.55, 0.05, 0.44, 0.42);
      F.box("paint" + 0x3a6ea5, XO1 - 0.5, yS + 0.8, 5.8, 0.4, 1.6, 0.3);
      // partition with a door: back office (desk, safe, files) + toilet
      wallX(F, "wall", XO0, XO1, 9.0, 0.12, WH, [{ x0: XO0 + 6.6, x1: XO0 + 7.5, y0: 0, y1: 2.1 }], yS);
      wallZ(F, "wall", 9.0, ZB, XO0 + 3.9, 0.12, WH, [{ z0: 10.5, z1: 11.5, y0: 0, y1: 2.1 }], yS);
      // back office
      F.box("wood", XO0 + 6.8, yS + 0.74, 11.5, 1.5, 0.05, 0.7);
      for (const k of [-1, 1]) F.box("wood", XO0 + 6.8 + k * 0.7, yS + 0.37, 11.5, 0.05, 0.74, 0.66);
      F.box("dark", XO0 + 9.2, yS + 0.5, 11.9, 0.6, 1.0, 0.55);                            // the safe, out of sight
      F.box("metal", XO0 + 9.2, yS + 0.55, 11.6, 0.05, 0.05, 0.05);
      F.box("steelLt", XO0 + 4.6, yS + 0.68, 11.9, 0.5, 1.36, 0.6);                        // filing cabinet
      F.solid(XO0 + 8.85, XO0 + 9.55, 11.6, 12.2, yS, yS + 1.0);
      // toilet: wc + basin
      F.box("china", XO0 + 1.2, yS + 0.2, 11.85, 0.4, 0.4, 0.55);
      F.box("china", XO0 + 1.2, yS + 0.55, 12.1, 0.42, 0.35, 0.18);
      F.box("china", XO0 + 2.8, yS + 0.82, 12.05, 0.5, 0.12, 0.38);
      F.box("metal", XO0 + 2.8, yS + 0.98, 12.18, 0.03, 0.18, 0.03);
    }

    // ---- the rooms
    const doorsOut = [], beds = [], tvs = [];
    for (let i = 0; i < ROOMS; i++) {
      const x0 = XR0 + i * RW, x1 = x0 + RW, mx = x0 + RW / 2;
      // front: door near the left, window on the right, AC unit under it
      const dx0 = x0 + 0.45, dx1 = dx0 + 0.95, wx0 = x0 + 1.9, wx1 = x1 - 0.4;
      wallX(F, "wall", x0, x1, ZF, T, WH, [{ x0: dx0, x1: dx1, y0: 0, y1: 2.15 }, { x0: wx0, x1: wx1, y0: 0.95, y1: 2.15 }], yS);
      windowX(F, (wx0 + wx1) / 2, yS + 1.55, ZF - 0.02, wx1 - wx0, 1.2, -1, "trim", "glass");
      // curtains gathered to either side of the opening
      F.box("curtain" + (i % 3), wx0 - .04, yS + 1.5, ZF + 0.25, .23, 1.55, 0.06);
      F.box("curtain" + (i % 3), wx1 + .04, yS + 1.5, ZF + 0.25, .23, 1.55, 0.06);
      F.box("metal", (wx0 + wx1) / 2, yS + 2.3, ZF + 0.22, wx1 - wx0 + 0.3, 0.025, 0.025);
      // the through-wall AC under the window: casing, grille slats, drip tray
      const acx = (wx0 + wx1) / 2;
      F.box("ac", acx, yS + 0.62, ZF - 0.18, 1.0, 0.42, 0.5);
      for (let k = 0; k < 6; k++) F.box("dark", acx, yS + 0.47 + k * 0.055, ZF - 0.435, 0.86, 0.02, 0.02);
      F.box("metal", acx, yS + 0.38, ZF - 0.3, 0.9, 0.03, 0.3);
      // the door: two rooms stand open (housekeeping), the rest are real swinging doors
      const open = (i === 2 || i === 6) ? 1.25 : 0;
      if (open) {
        doorX(F, dx0, ZF, dx1 - dx0, 2.15, open, 1, "door", "trim", "metal", yS);
      } else {
        const dw = dx1 - dx0;
        F.box("trim", dx0 + dw / 2, yS + 2.15 + 0.05, ZF, dw + 0.2, 0.1, 0.28);
        F.box("trim", dx0 - 0.05, yS + 2.15 / 2, ZF, 0.1, 2.15, 0.28);
        F.box("trim", dx0 + dw + 0.05, yS + 2.15 / 2, ZF, 0.1, 2.15, 0.28);
        const dCol = F.solid(dx0, dx1, ZF - 0.06, ZF + 0.06, yS, yS + 2.15, { door: true });
        (F._doors = F._doors || []).push({
          wp: F.wp(dx0 + dw / 2, yS, ZF), dir: F.dir(1, 0), w: dw, h: 2.15, col: dCol,
          label: "Room " + (101 + i), hex: 0x3b6e78, free: false, side: 1, hinge: -1, kit: true,
        });
      }
      doorsOut.push({ wp: F.wp((dx0 + dx1) / 2, yS, ZF - 1.0), open: !!open, n: 101 + i });
      // party wall to the next room (not after the last)
      if (i < ROOMS - 1) wallZ(F, "wall", ZF, ZB, x1, 0.14, WH, [], yS);
      // the bathroom partition, its door on the left half
      const bz = ZB - BATH;
      wallX(F, "wallIn", x0 + 0.07, x1 - 0.07, bz, 0.1, WH, [{ x0: x0 + 0.35, x1: x0 + 1.15, y0: 0, y1: 2.05 }], yS);
      F.box("trim", x0 + 0.75, yS + 2.1, bz, 0.95, 0.08, 0.14);
      // bath: tub + shower rail along the back, wc, vanity with mirror
      F.box("china", x1 - 1.15, yS + 0.28, ZB - 0.48, 2.1, 0.56, 0.72);
      F.box("water", x1 - 1.15, yS + 0.5, ZB - 0.48, 1.85, 0.08, 0.5);
      F.box("metal", x1 - 1.15, yS + 2.0, bz + 0.92, 2.1, 0.025, 0.025);
      F.box("curtain" + 3, x1 - 1.7, yS + 1.4, bz + 0.92, 0.9, 1.2, 0.03);
      F.box("china", x0 + 0.42, yS + 0.2, ZB - 0.45, 0.4, 0.4, 0.55);
      F.box("china", x0 + 0.42, yS + 0.55, ZB - 0.2, 0.42, 0.35, 0.18);
      F.box("top", x0 + 1.45, yS + 0.82, ZB - 0.35, 0.8, 0.06, 0.5);
      F.box("wood", x0 + 1.45, yS + 0.4, ZB - 0.35, 0.76, 0.78, 0.46);
      F.box("mirror", x0 + 1.45, yS + 1.55, ZB - 0.12, 0.6, 0.8, 0.02);
      F.solid(x1 - 2.2, x1 - 0.1, ZB - 0.85, ZB - 0.1, yS, yS + 0.56);
      // bedroom: a queen bed head to the party wall, nightstand + lamp,
      // dresser with the TV opposite, a chair by the window
      const bedX = x1 - 1.05, bedZ = (ZF + bz) / 2 + 0.6;
      bed(F, bedX, bedZ, yS, 2.0, 1.55, "x", { frame: "woodDk", sheet: "sheet", cover: "cover" + (i % 3) }, true);
      F.solid(bedX - 1.0, bedX + 1.05, bedZ - 0.8, bedZ + 0.8, yS, yS + 0.6);
      // a nightstand with a lamp beside the head
      F.box("woodDk", x1 - 0.35, yS + 0.3, bedZ - 1.1, 0.45, 0.6, 0.4);
      F.cyl("brass", x1 - 0.35, yS + 0.72, bedZ - 1.1, 0.05, 0.07, 0.24, 8);
      F.cyl("shade", x1 - 0.35, yS + 0.95, bedZ - 1.1, 0.12, 0.17, 0.22, 10, 0, 0, true);
      F.box("wood", x0 + 0.38, yS + 0.42, bedZ - 0.1, 0.5, 0.84, 1.5);
      F.box("dark", x0 + 0.42, yS + 1.15, bedZ - 0.1, 0.12, 0.5, 0.82);               // TV
      tvs.push({ at: F.wp(x0 + 0.482, yS + 1.15, bedZ - 0.1), to: F.dir(1, 0) });
      F.box("metal", x0 + 0.4, yS + 0.87, bedZ - 0.1, 0.18, 0.05, 0.25);
      F.solid(x0 + 0.1, x0 + 0.65, bedZ - 0.85, bedZ + 0.65, yS, yS + 0.9);
      // a chair under the window
      F.box("cover" + (i % 3), wx1 - 0.55, yS + 0.42, ZF + 0.7, 0.55, 0.1, 0.55);
      F.box("cover" + (i % 3), wx1 - 0.55, yS + 0.72, ZF + 0.95, 0.55, 0.55, 0.08);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box("woodDk", wx1 - 0.55 + sx * 0.23, yS + 0.19, ZF + 0.7 + sz * 0.23, 0.04, 0.38, 0.04);
      // carpet in the room, tile in the bathroom
      F.box("carpet" + (i % 2), mx, yS + 0.02, (ZF + bz) / 2, RW - 0.16, 0.01, bz - ZF - 0.12);
      F.box("tileF", mx, yS + 0.02, (bz + ZB) / 2, RW - 0.16, 0.01, ZB - bz - 0.12);
      // the ceiling light
      F.cyl("bulb", mx, yS + WH - 0.05, (ZF + bz) / 2, 0.18, 0.18, 0.05, 12);
      beds.push(F.wp(bedX, yS, bedZ));
    }

    // ---- the covered walk: posts, a beam, the roof overhang carries on
    for (let x = XO0 + 0.2; x <= XR1 + 0.01; x += RW) {
      F.box("post", x, yS + 1.4, ZF - 2.3, 0.14, 2.8, 0.14);
      F.box("post", x, yS + 0.06, ZF - 2.3, 0.26, 0.12, 0.26);
      F.solid(x - 0.08, x + 0.08, ZF - 2.38, ZF - 2.22, 0, yS + 2.8);
    }
    F.box("trim", (XO0 + XR1) / 2, yS + 2.88, ZF - 2.3, XR1 - XO0 + 0.4, 0.18, 0.16);

    // ---- the roof: a low gable, ridge along the row, a deep front eave over
    //      the walk; fascia, a soffit under the overhang, a chimney stack
    {
      const eaveY = yS + WH + 0.05, ridgeZ = (ZF - 2.6 + ZB + 0.6) / 2, ridgeY = eaveY + 1.25;
      const zA = ZF - 2.6, zB = ZB + 0.6, xa = XO0 - 0.4, xb = XR1 + 0.4;
      const run = ridgeZ - zA, slope = Math.atan2(ridgeY - eaveY, run), len = Math.hypot(run, ridgeY - eaveY);
      F.box("roof", (xa + xb) / 2, (eaveY + ridgeY) / 2 + 0.06, (zA + ridgeZ) / 2, xb - xa, 0.1, len, 0, -slope);
      F.box("roof", (xa + xb) / 2, (eaveY + ridgeY) / 2 + 0.06, (ridgeZ + zB) / 2, xb - xa, 0.1, len, 0, slope);
      F.box("trim", (xa + xb) / 2, ridgeY + 0.12, ridgeZ, xb - xa + 0.05, 0.12, 0.28);
      F.box("trim", (xa + xb) / 2, eaveY - 0.02, zA, xb - xa, 0.26, 0.06);             // fascia
      F.box("trim", (xa + xb) / 2, eaveY - 0.02, zB, xb - xa, 0.26, 0.06);
      F.box("soffit", (xa + xb) / 2, eaveY - 0.12, (zA + ZF) / 2, xb - xa, 0.03, ZF - zA);
      // ceilings inside (so a look up is a ceiling, not the roof's underside)
      F.box("soffit", (XO0 + XR1) / 2, yS + WH + 0.02, (ZF + ZB) / 2, XR1 - XO0, 0.04, ZB - ZF);
      // gable ends
      for (const gx of [xa + 0.35, xb - 0.35]) {
        const pts = [[zA + 0.25, 0], [zB - 0.25, 0], [ridgeZ, ridgeY - eaveY - 0.05]];
        const g = CBZ.airfieldParts.prism(pts.map(function (p) { return [p[0], p[1]]; }), 0.12);
        g.rotateY(-Math.PI / 2); g.translate(gx - 0.06, eaveY, 0);
        F.put("wall", g);
      }
      F.box("brick", XO0 + 2.0, ridgeY + 0.3, ridgeZ + 1.6, 0.8, 1.4, 0.8);
      F.solid(xa, xb, zA, zB, eaveY - 0.05, ridgeY + 0.3);
      // a row of water heaters' flues and the AC condensers on the back
      for (let i = 0; i < ROOMS; i += 3) F.cyl("metal", XR0 + i * RW + 2, ridgeY - 0.1, ridgeZ + 2.2, 0.08, 0.08, 1.0, 8);
    }

    // ---- by the walk: the ice machine and a drinks machine at the far end,
    //      a housekeeping cart outside the open room
    {
      // Face the blank end wall so the last room has the same exit as
      // its neighbours. The concrete pad supports the machines and walk.
      F.box("conc", XR1+.72, SLAB/2, ZF+1.12, 1.15, SLAB, 2.45);
      F.box("steelLt", XR1+.57, yS+.9, ZF+.6, .7, 1.8, .75);
      F.box("dark", XR1+.93, yS+1.3, ZF+.6, .02, .35, .5);
      F.box("vend", XR1+.57, yS+.95, ZF+1.6, .75, 1.9, .95);
      F.box("glowSign", XR1+.95, yS+1.15, ZF+1.75, .02, 1.2, .55);
      F.solid(XR1+.18,XR1+.97,ZF+.2,ZF+2.1,yS,yS+1.9);
      const kx = XR0 + 2 * RW + 2.2;
      F.box("cart", kx, yS + 0.55, ZF - 0.6, 1.2, 0.7, 0.5);
      F.box("sheet", kx, yS + 0.95, ZF - 0.6, 1.15, 0.12, 0.45);
      F.box("cover1", kx - 0.75, yS + 0.65, ZF - 0.6, 0.3, 0.9, 0.42);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.cyl("dark", kx + sx * 0.5, yS + 0.08, ZF - 0.6 + sz * 0.2, 0.07, 0.07, 0.04, 10, Math.PI / 2);
      F.solid(kx - 0.9, kx + 0.6, ZF - 0.85, ZF - 0.35, yS, yS + 1.0);
    }

    // ---- the car park: asphalt, a stall in front of every door, wheel stops
    {
      const pz0 = ZF - 2.55 - 11, pz1 = ZF - 2.55;
      F.box("asphalt", (XO0 + XR1) / 2, 0.02, (pz0 + pz1) / 2, XR1 - XO0 + 4, 0.04, pz1 - pz0);
      for (let i = 0; i <= ROOMS + 2; i++) {
        const x = XO0 + 0.2 + i * (XR1 - XO0 - 0.2) / (ROOMS + 2);
        F.box("line", x, 0.060, pz1 - 2.8, 0.12, 0.01, 5.4);
      }
      for (let i = 0; i < ROOMS + 2; i++) {
        const x = XO0 + 0.2 + (i + 0.5) * (XR1 - XO0 - 0.2) / (ROOMS + 2);
        F.box("concDk", x, 0.08, pz1 - 0.9, 1.8, 0.15, 0.18);
      }
    }

    // ---- the road sign: two steel legs, a lit cabinet with a frame, an
    //      arrow, the VACANCY box under it (the words are the label sprites)
    const sg = o.sign || { x: -22, z: -10 };
    {
      const H = 7.2;
      for (const k of [-1, 1]) {
        F.cyl("metal", sg.x + k * 1.4, H / 2, sg.z, 0.11, 0.13, H, 10);
        F.cyl("conc", sg.x + k * 1.4, 0.2, sg.z, 0.32, 0.36, 0.4, 12);
        F.solid(sg.x + k * 1.4 - 0.2, sg.x + k * 1.4 + 0.2, sg.z - 0.2, sg.z + 0.2, 0, H);
      }
      F.box("signBox", sg.x, H + 1.0, sg.z, 4.6, 2.0, 0.45);
      F.box("trim", sg.x, H + 2.05, sg.z, 4.8, 0.12, 0.55);
      F.box("trim", sg.x, H - 0.05, sg.z, 4.8, 0.12, 0.55);
      F.box("glowSign", sg.x, H + 1.0, sg.z - 0.24, 4.3, 1.75, 0.02);
      F.box("glowSign", sg.x, H + 1.0, sg.z + 0.24, 4.3, 1.75, 0.02);
      F.box("vacBox", sg.x, H - 0.9, sg.z, 3.2, 0.9, 0.3);
      // A rail supports the row of bulbs above the cabinet.
      F.box("metal", sg.x, H + 2.17, sg.z, 4.1, 0.18, 0.1);
      // the arrow along the top
      for (let k = 0; k < 6; k++) F.box("bulbs", sg.x - 1.8 + k * 0.6, H + 2.35, sg.z, 0.4, 0.22, 0.2);
      F.box("bulbs", sg.x + 1.85, H + 2.35, sg.z, 0.35, 0.5, 0.2, 0, 0, Math.PI / 4);
    }

    const mats = {
      wall: L.plaster(body), wallIn: L.plaster(0xd9d2c2), trim: L.paint(trimC), door: L.paint(doorC),
      conc: L.conc(0x9a958c), concDk: L.conc(0x7d786f), asphalt: L.decal(0x3d3c3a, -1, -2), line: L.decal(0xe9e4d4, -1, -4),
      glass: L.glass(), frost: L.lam("frost", 0xc9d4d6, { transparent: true, opacity: 0.85 }),
      metal: L.steel(0xb8bcbf), steelLt: L.steel(0xd8dadb), dark: L.paint(0x26282a), brass: L.paint(0xb08d3c),
      wood: L.wood(0x8a6440), woodDk: L.wood(0x4f3a28), top: L.paint(0xc9b99a),
      china: L.paint(0xf1f0ea), water: L.lam("water", 0x8fb7c2), mirror: L.paint(0x9fb1b8),
      carpet0: L.decal(0x6b5a48, -1, -3), carpet1: L.decal(0x5a6250, -1, -3), tileF: L.decal(0xcfc8b8, -1, -3),
      sheet: L.paint(0xf2efe7), cover0: L.paint(0x8a3b34), cover1: L.paint(0x2f5a6b), cover2: L.paint(0x6b6a3a),
      curtain0: L.paint(0xb8743c), curtain1: L.paint(0x5d7f86), curtain2: L.paint(0x9b8a4f), curtain3: L.paint(0xe4e0d6),
      shade: L.lam("shade", 0xf0e2c4, { side: THREE.DoubleSide, emissive: 0x6b5a3a, emissiveIntensity: 0.4 }),
      bulb: L.glow(0xfff1d0, 0.7), ac: L.paint(0xd7d5cf), post: L.paint(trimC),
      roof: L.corr(0x7a5a46), soffit: L.paint(0xeee6d6), brick: L.paint(0x8b4d3a),
      vend: L.paint(0xb3262b), glowSign: L.glow(0xf6d27a, 0.55), signBox: L.paint(0x2c5f63),
      vacBox: L.glow(0xd94b4b, 0.45), bulbs: L.glow(0xffe3a0, 0.8), cart: L.paint(0x4f6f8f),
    };
    mats["paint" + 0x3a6ea5] = L.paint(0x3a6ea5);
    const grp = F.finish(mats, { glass: false, frost: false, line: false, asphalt: false, soffit: false, glowSign: false, carpet0: false, carpet1: false, tileF: false });
    if (CBZ.tv && CBZ.tv.spot) for (const q of tvs) CBZ.tv.spot({ host: grp, world: true, x: q.at.x, y: q.at.y, z: q.at.z, nx: q.to.x != null ? q.to.x : q.to[0], nz: q.to.z != null ? q.to.z : q.to[1], w: 0.8, h: 0.47, kind: "motel" });
    return {
      group: grp, frame: F,
      office: { door: F.wp(XO0 + 4.95, yS, ZF - 1.2), clerk: F.wp(XO0 + 3.6, yS, 7.3), dir: F.dir(0, -1) },
      rooms: doorsOut, beds: beds,
      rect: { a: F.w(XO0 - 1, ZF - 14), b: F.w(XR1 + 1, ZB + 1) },
    };
  }

  // ===================================================================
  //  THE ROADSIDE DINER
  //  Booths along the front windows, a counter with stools across the
  //  room, the staff aisle and back bar behind it, a wall with the
  //  pass-through hatch, and behind that a real kitchen (griddle under a
  //  hood, fryer, prep table, fridge, sink) with its own back door, and
  //  the restrooms off the dining room. Stainless sides, a barrel roof.
  // ===================================================================
  function diner(o) {
    const L = M();
    const F = new Frame(o.root, o.x, o.y || 0, o.z, o.ry || 0);
    const HW = 8, HD = 6, WH = 3.2, T = 0.2, yS = 0.3;          // half width, half depth, wall, slab
    const ZC = -1.2, ZK = 0.9;                                    // counter line, kitchen wall
    // plinth + slab, three steps up to the vestibule
    F.box("conc", 0, yS / 2, 0, HW * 2 + 0.4, yS, HD * 2 + 0.4);
    F.plat(-HW - 0.2, HW + 0.2, -HD - 0.2, HD + 0.2, yS);
    F.box("conc", 0, yS / 2 - 0.05, -HD - 1.5, 3.4, yS - 0.1, 0.9);
    F.plat(-1.7, 1.7, -HD - 1.95, -HD - 1.05, yS - 0.1);
    // ---- the shell: a stainless lower band, a red stripe, ribbon windows
    const winY0 = 1.05, winY1 = 2.3;
    const frontHoles = [];
    for (const sg of [-1, 1]) frontHoles.push({ x0: sg < 0 ? -HW + 0.5 : 1.6, x1: sg < 0 ? -1.6 : HW - 0.5, y0: winY0, y1: winY1 });
    frontHoles.push({ x0: -0.9, x1: 0.9, y0: 0, y1: 2.3 });
    wallX(F, "steel", -HW, HW, -HD, T, WH, frontHoles, yS);
    for (const sg of [-1, 1]) {
      const a = sg < 0 ? -HW + 0.5 : 1.6, b = sg < 0 ? -1.6 : HW - 0.5;
      F.glaze("glass", (a + b) / 2, yS + (winY0 + winY1) / 2, -HD, b - a, winY1 - winY0, 0.03);
      for (let x = a; x <= b + 0.01; x += (b - a) / 4) F.box("chrome", x, yS + (winY0 + winY1) / 2, -HD - 0.06, 0.07, winY1 - winY0 + 0.1, 0.1);
      F.box("chrome", (a + b) / 2, yS + winY1 + 0.04, -HD - 0.06, b - a + 0.1, 0.08, 0.12);
      F.box("chrome", (a + b) / 2, yS + winY0 - 0.05, -HD - 0.1, b - a + 0.2, 0.06, 0.22);
    }
    // the stripe and the fluted stainless below the windows, all round
    for (const z of [-HD - 0.11, HD + 0.11]) {
      F.box("red", 0, yS + 0.78, z, HW * 2 + 0.2, 0.22, 0.04);
      for (let x = -HW + 0.15; x < HW; x += 0.3) F.box("chrome", x, yS + 0.36, z, 0.05, 0.6, 0.03);
    }
    for (const x of [-HW - 0.11, HW + 0.11]) F.box("red", x, yS + 0.78, 0, 0.04, 0.22, HD * 2 + 0.2);
    // side walls: windows on the dining half, the back door on the kitchen side
    wallZ(F, "steel", -HD, HD, -HW, T, WH, [{ z0: -HD + 0.6, z1: ZC - 0.4, y0: winY0, y1: winY1 }], yS);
    F.glaze("glass", -HW, yS + (winY0 + winY1) / 2, (-HD + 0.6 + ZC - 0.4) / 2, 0.03, winY1 - winY0, ZC - 1.0 + HD);
    wallZ(F, "steel", -HD, HD, HW, T, WH, [{ z0: -HD + 0.6, z1: ZC - 0.4, y0: winY0, y1: winY1 }, { z0: 4.3, z1: 5.3, y0: 0, y1: 2.15 }], yS);
    F.glaze("glass", HW, yS + (winY0 + winY1) / 2, (-HD + 0.6 + ZC - 0.4) / 2, 0.03, winY1 - winY0, ZC - 1.0 + HD);
    // the kitchen back door: real framed swinging steel door, with a step and a lamp
    F.box("steelDk", HW + 0.02, yS + 2.18, 4.8, 0.22, 0.08, 1.12);
    for (const dz of [-0.53, 0.53]) F.box("steelDk", HW + 0.02, yS + 1.08, 4.8 + dz, 0.22, 2.16, 0.07);
    const kCol = F.solid(HW - 0.1, HW + 0.1, 4.3, 5.3, yS, yS + 2.15, { door: true });
    (F._doors = F._doors || []).push({
      wp: F.wp(HW, yS, 4.8), dir: F.dir(0, 1), w: 1.0, h: 2.15, col: kCol,
      label: "Kitchen Back Door", hex: 0x4b535c, free: true, side: 1, hinge: -1, kit: false,
    });
    F.box("conc", HW + 0.6, 0.12, 4.8, 1.0, 0.24, 1.3);
    F.cyl("glowW", HW + 0.12, yS + 2.45, 4.8, 0.12, 0.1, 0.2, 10, 0, Math.PI / 2);
    wallX(F, "steel", -HW, HW, HD, T, WH, [{ x0: -6.6, x1: -6.0, y0: 1.7, y1: 2.2 }, { x0: 2.0, x1: 3.2, y0: 1.4, y1: 2.2 }], yS);
    // ---- the vestibule: a glazed box with double doors, a chrome canopy
    {
      const z0 = -HD - 1.0, z1 = -HD;
      for (const sg of [-1, 1]) {
        F.box("steel", sg * 1.15, yS + 1.3, (z0 + z1) / 2, 0.15, 2.6, 1.0);
        F.solid(sg * 1.15 - 0.08, sg * 1.15 + 0.08, z0, z1, yS, yS + 2.6);
      }
      F.box("steel", 0, yS + 2.75, (z0 + z1) / 2 - 0.05, 2.6, 0.3, 1.2);
      F.box("red", 0, yS + 2.75, (z0 + z1) / 2 - 0.66, 2.62, 0.22, 0.04);      // (on the vestibule's front: it hung half a metre before it)
      // double doors, one standing open
      F.box("chrome", -0.5, yS + 1.15, z0, 0.92, 2.3, 0.06);
      F.box("glass", -0.5, yS + 1.25, z0 - 0.04, 0.7, 1.8, 0.02);
      F.box("chrome", -0.12, yS + 1.05, z0 - 0.08, 0.04, 0.5, 0.04);
      F.solid(-1.0, 0, z0 - 0.05, z0 + 0.05, yS, yS + 2.3);
      F.box("chrome", 0.95, yS + 1.15, z0 + 0.45, 0.06, 2.3, 0.92);                 // the right leaf swung in
      F.box("glass", 0.91, yS + 1.25, z0 + 0.45, 0.02, 1.8, 0.7);
    }
    // ---- booths along the front windows: high-backed benches, a table on a post
    const seats = [];
    function booth(cx) {
      const zt = -HD + 0.75;                                              // the table against the wall
      F.box("formica", cx, yS + 0.74, zt, 0.75, 0.05, 1.2);
      F.box("chrome", cx, yS + 0.715, zt, 0.78, 0.03, 1.23);
      F.cyl("chrome", cx, yS + 0.36, zt, 0.04, 0.04, 0.72, 8);
      F.cyl("chrome", cx, yS + 0.02, zt, 0.25, 0.25, 0.04, 12);
      for (const sg of [-1, 1]) {
        const bx = cx + sg * 0.78;
        F.box("vinyl", bx, yS + 0.42, zt, 0.5, 0.14, 1.25);              // seat
        F.box("vinylDk", bx, yS + 0.18, zt, 0.46, 0.36, 1.2);            // base
        F.box("vinyl", bx + sg * 0.2, yS + 0.85, zt, 0.14, 0.85, 1.25);  // back
        F.box("chrome", bx + sg * 0.2, yS + 1.3, zt, 0.16, 0.05, 1.27);
        F.solid(bx - 0.27, bx + 0.27, zt - 0.62, zt + 0.62, yS, yS + 1.3);
        seats.push(F.wp(bx, yS + 0.45, zt));
      }
      // napkin box, ketchup, the jukebox selector on the wall
      F.box("chrome", cx, yS + 0.83, zt - 0.4, 0.12, 0.12, 0.1);
      F.cyl("red", cx + 0.15, yS + 0.86, zt - 0.4, 0.025, 0.03, 0.16, 8);
      F.box("chrome", cx, yS + 1.0, -HD + 0.14, 0.24, 0.2, 0.08);
    }
    for (const cx of [-6.5, -4.1, 4.1, 6.5]) booth(cx);
    // ---- the counter: base with a chrome kick, a formica top, stools
    {
      const x0 = -5.6, x1 = 5.2;                                           // staff come in past x1
      F.box("counter", (x0 + x1) / 2, yS + 0.52, ZC, x1 - x0, 1.04, 0.55);
      F.box("chrome", (x0 + x1) / 2, yS + 0.08, ZC - 0.3, x1 - x0, 0.16, 0.05);
      F.box("formica", (x0 + x1) / 2, yS + 1.07, ZC - 0.08, x1 - x0 + 0.1, 0.05, 0.72);
      F.box("chrome", (x0 + x1) / 2, yS + 1.045, ZC - 0.45, x1 - x0 + 0.1, 0.05, 0.03);
      F.box("counter", x0 - 0.3, yS + 0.52, (ZC + ZK) / 2 - 0.1, 0.55, 1.04, ZK - ZC + 0.4);   // return to the wall
      F.box("formica", x0 - 0.3, yS + 1.07, (ZC + ZK) / 2 - 0.1, 0.62, 0.05, ZK - ZC + 0.45);
      F.solid(x0 - 0.6, x1, ZC - 0.3, ZC + 0.3, yS, yS + 1.1);
      F.solid(x0 - 0.6, x0, ZC, ZK, yS, yS + 1.1);
      for (let k = 0; k < 9; k++) {
        const sx = x0 + 0.6 + k * (x1 - x0 - 1.0) / 8, sz = ZC - 0.85;
        F.cyl("chrome", sx, yS + 0.36, sz, 0.035, 0.035, 0.7, 8);
        F.cyl("chrome", sx, yS + 0.02, sz, 0.2, 0.22, 0.04, 12);
        F.cyl("vinyl", sx, yS + 0.75, sz, 0.2, 0.19, 0.09, 14);
        F.cyl("chrome", sx, yS + 0.7, sz, 0.205, 0.205, 0.03, 14);
        seats.push(F.wp(sx, yS + 0.78, sz));
      }
      // on the counter: a pie stand under a dome, napkins, a register at the end
      F.cyl("chrome", -2.0, yS + 1.16, ZC - 0.05, 0.16, 0.16, 0.12, 12);
      F.cyl("glassC", -2.0, yS + 1.33, ZC - 0.05, 0.05, 0.17, 0.22, 12);
      F.cyl("pie", -2.0, yS + 1.25, ZC - 0.05, 0.14, 0.14, 0.05, 12);
      F.box("dark", x1 - 0.4, yS + 1.22, ZC + 0.05, 0.45, 0.26, 0.38);
      F.box("dark", x1 - 0.4, yS + 1.43, ZC + 0.18, 0.4, 0.18, 0.04, 0, -0.4);
    }
    // ---- the back bar behind the staff aisle: coffee, a milkshake mixer,
    //      the pie case, the menu boards over the hatch
    {
      F.box("counter", -0.5, yS + 0.46, ZK - 0.32, 10.0, 0.92, 0.6);
      F.box("formica", -0.5, yS + 0.94, ZK - 0.32, 10.05, 0.04, 0.64);
      F.solid(-5.5, 4.5, ZK - 0.62, ZK, yS, yS + 0.95);
      for (let k = 0; k < 2; k++) {                                       // coffee machine with two jugs
        const cx = -4.9 + k * 1.0;
        F.box("steelDk", cx, yS + 1.25, ZK - 0.35, 0.55, 0.6, 0.45);
        F.cyl("glassC", cx - 0.12, yS + 1.05, ZK - 0.48, 0.07, 0.08, 0.18, 10);
        F.cyl("coffee", cx - 0.12, yS + 1.0, ZK - 0.48, 0.072, 0.078, 0.08, 10);
      }
      F.box("chrome", -2.8, yS + 1.15, ZK - 0.3, 0.25, 0.4, 0.25);
      F.cyl("chrome", -2.8, yS + 1.05, ZK - 0.45, 0.07, 0.05, 0.18, 10);
      F.box("chrome", 1.8, yS + 1.3, ZK - 0.35, 1.4, 0.7, 0.55);           // the pie case
      F.box("glassC", 1.8, yS + 1.3, ZK - 0.63, 1.3, 0.6, 0.02);
      for (let k = 0; k < 3; k++) F.cyl("pie", 1.4 + k * 0.4, yS + 1.12, ZK - 0.35, 0.15, 0.15, 0.06, 12);
      // menu boards high on the kitchen wall
      for (let k = 0; k < 3; k++) {
        F.box("dark", -4.6 + k * 2.2, yS + 2.6, ZK - 0.12, 1.9, 0.7, 0.04);
        for (let r = 0; r < 4; r++) F.box("menuTxt", -4.6 + k * 2.2 - 0.2, yS + 2.82 - r * 0.14, ZK - 0.145, 1.2, 0.05, 0.01);
      }
    }
    // ---- the kitchen wall: the pass-through hatch with a shelf and a ticket
    //      rail, and the swing door at the flap end
    wallX(F, "tile", -HW, HW, ZK, 0.15, WH, [{ x0: -1.2, x1: 1.2, y0: 1.05, y1: 1.85 }, { x0: 5.6, x1: 6.6, y0: 0, y1: 2.15 }, { x0: -7.7, x1: -6.7, y0: 0, y1: 2.1 }], yS);
    F.box("chrome", 0, yS + 1.06, ZK, 2.5, 0.04, 0.6);
    F.box("chrome", 0, yS + 1.8, ZK - 0.15, 2.4, 0.03, 0.03);
    for (let k = 0; k < 4; k++) F.box("paper", -0.8 + k * 0.5, yS + 1.68, ZK - 0.16, 0.12, 0.22, 0.005);
    F.cyl("glowW", 0, yS + 1.95, ZK, 0.05, 0.05, 2.3, 8, 0, Math.PI / 2);   // heat lamp bar
    F.box("steelDk", 6.1, yS + 1.07, ZK + 0.35, 0.95, 2.1, 0.05, 0.6);          // swing door, half open
    F.box("glassC", 6.15, yS + 1.6, ZK + 0.33, 0.3, 0.3, 0.06, 0.6);
    // ---- the kitchen: a line along the back wall (fryer, griddle, range
    //      under one hood), prep table in the middle, fridge, sink, dish rack
    {
      const zb = HD - 0.45;
      F.box("steel", -2.6, yS + 0.45, zb, 0.6, 0.9, 0.75);                  // fryer
      F.box("oil", -2.6, yS + 0.88, zb, 0.45, 0.04, 0.5);
      F.box("chrome", -2.6, yS + 0.92, zb - 0.1, 0.2, 0.05, 0.3);
      F.box("steel", -1.2, yS + 0.45, zb, 1.8, 0.9, 0.75);                  // griddle base
      F.box("steelDk", -1.2, yS + 0.93, zb, 1.75, 0.05, 0.7);
      F.box("steel", -1.2, yS + 1.02, zb + 0.32, 1.8, 0.14, 0.06);
      for (let k = 0; k < 4; k++) F.cyl("dark", -1.95 + k * 0.5, yS + 0.75, zb - 0.38, 0.03, 0.03, 0.04, 8, Math.PI / 2);
      F.box("steel", 0.6, yS + 0.45, zb, 1.2, 0.9, 0.75);                    // range
      for (const ox of [-0.3, 0.3]) for (const oz of [-0.18, 0.18]) F.cyl("dark", 0.6 + ox, yS + 0.93, zb + oz, 0.13, 0.13, 0.03, 10);
      F.cyl("steelDk", 0.3, yS + 1.05, zb - 0.18, 0.15, 0.15, 0.2, 12);
      F.box("steel", -1.0, yS + 2.55, zb + 0.05, 4.2, 0.5, 1.1);            // the hood
      F.box("steelDk", -1.0, yS + 2.3, zb - 0.1, 4.1, 0.04, 0.9);
      F.box("steel", -1.0, yS + 3.0, zb + 0.3, 0.5, 0.5, 0.5);
      F.solid(-2.95, 1.25, zb - 0.4, HD, yS, yS + 1.0);
      // prep table with a shelf under it, a cutting board, a tub
      F.box("chrome", -0.5, yS + 0.9, 4.25, 2.2, 0.04, 0.75);
      F.box("chrome", -0.5, yS + 0.25, 4.25, 2.1, 0.03, 0.7);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.cyl("chrome", -0.5 + sx * 1.0, yS + 0.45, 4.25 + sz * 0.32, 0.02, 0.02, 0.9, 6);
      F.box("wood", -0.9, yS + 0.94, 4.25, 0.55, 0.03, 0.35);
      F.box("china", 0.1, yS + 0.98, 4.25, 0.35, 0.12, 0.25);
      F.solid(-1.6, 0.6, 3.85, 4.65, yS, yS + 0.95);
      // the fridge (two doors) and a dry-goods rack on the east side
      F.box("steel", 3.0, yS + 1.0, zb, 1.3, 2.0, 0.8);
      F.box("chrome", 2.95, yS + 1.1, zb - 0.42, 0.03, 0.7, 0.03);
      F.box("chrome", 3.05, yS + 1.1, zb - 0.42, 0.03, 0.7, 0.03);
      F.box("steelDk", 3.0, yS + 1.0, zb - 0.41, 0.01, 1.95, 0.01);
      F.solid(2.35, 3.65, zb - 0.4, HD, yS, yS + 2.0);
      for (let r = 0; r < 4; r++) F.box("chrome", 4.6, yS + 0.3 + r * 0.5, zb, 1.0, 0.03, 0.5);
      for (const sx of [-1, 1]) F.box("chrome", 4.6 + sx * 0.5, yS + 1.0, zb, 0.03, 2.0, 0.5);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) F.box(k % 2 ? "box1" : "box2", 4.3 + k * 0.3, yS + 0.45 + r * 0.5, zb, 0.24, 0.26, 0.3);
      // the sink + dish rack on the east wall by the back door
      F.box("steel", HW - 0.45, yS + 0.45, 3.65, 0.7, 0.9, 1.1);
      F.box("dark", HW - 0.45, yS + 0.88, 3.65, 0.5, 0.05, 0.8);
      F.cyl("chrome", HW - 0.2, yS + 1.1, 3.65, 0.02, 0.02, 0.4, 6);
      F.solid(HW - 0.8, HW, 3.1, 4.2, yS, yS + 0.95);
    }
    // ---- the restroom, reached from the dining room past the counter's
    //      west end; a partition keeps it off the kitchen
    {
      wallZ(F, "tile", ZK, HD, -5.6, 0.12, WH, [], yS);
      F.box("china", -7.6, yS + 0.2, HD - 0.4, 0.4, 0.4, 0.55);
      F.box("china", -7.6, yS + 0.55, HD - 0.18, 0.42, 0.35, 0.18);
      F.box("china", -5.85, yS + 0.82, 4.4, 0.38, 0.12, 0.5);
      F.box("mirror", -5.68, yS + 1.5, 4.4, 0.02, 0.7, 0.5);
      F.box("steelDk", -7.52, yS + 1.07, ZK + 0.49, 0.94, 2.1, 0.05, -1.2);           // its door, ajar on its hinge (it stood across the middle of the doorway)
    }
    // ---- floor: a checker tile on the public side, quarry tile in the kitchen
    F.box("checker", 0, yS + 0.02, (-HD + ZK) / 2, HW * 2 - 0.3, 0.01, ZK + HD - 0.2);
    F.box("quarry", 0, yS + 0.02, (ZK + HD) / 2, HW * 2 - 0.3, 0.01, HD - ZK - 0.2);
    // ceiling, pendant lights over the counter
    F.box("ceiling", 0, yS + WH - 0.02, 0, HW * 2, 0.04, HD * 2);
    for (let k = 0; k < 5; k++) {
      const x = -5.5 + k * 2.4;
      F.cyl("chrome", x, yS + WH - 0.35, ZC - 0.3, 0.01, 0.01, 0.6, 4);
      F.cyl("glowW", x, yS + WH - 0.72, ZC - 0.3, 0.06, 0.22, 0.18, 12);
    }
    // ---- the barrel roof: staves on curved ribs, a stainless parapet band
    {
      const R = HD + 0.6, rise = 1.1, n = 10, y0 = yS + WH;
      for (let k = 0; k < n; k++) {
        const a0 = -1 + 2 * k / n, a1 = -1 + 2 * (k + 1) / n;
        const z0 = a0 * R, z1 = a1 * R, h0 = rise * (1 - a0 * a0), h1 = rise * (1 - a1 * a1);
        const zc = (z0 + z1) / 2, hc = (h0 + h1) / 2, len = Math.hypot(z1 - z0, h1 - h0), ang = Math.atan2(h1 - h0, z1 - z0);
        F.box("roof", 0, y0 + hc + 0.08, zc, HW * 2 + 0.7, 0.08, len + 0.02, 0, -ang);
      }
      F.box("chrome", 0, y0 + 0.12, -HD - 0.12, HW * 2 + 0.5, 0.3, 0.08);
      F.box("chrome", 0, y0 + 0.12, HD + 0.12, HW * 2 + 0.5, 0.3, 0.08);
      for (const x of [-HW - 0.25, HW + 0.25]) F.box("steel", x, y0 + 0.55, 0, 0.1, 1.0, HD * 2 + 0.6);
      F.solid(-HW - 0.3, HW + 0.3, -HD - 0.6, HD + 0.6, y0, y0 + rise + 0.2);
      // a rooftop sign frame for the DINER board, an extract fan over the kitchen
      for (const sx of [-1, 1]) F.bar("steelDk", sx * 2.4, y0 + 0.6, -HD + 1.16, sx * 2.4, y0 + 2.6, -HD + 1.4, 0.1);
      F.box("signBox", 0, y0 + 2.4, -HD + 1.3, 5.8, 1.4, 0.3);
      F.box("glowR", 0, y0 + 2.4, -HD + 1.13, 5.5, 1.15, 0.02);
      F.cyl("steel", -1.0, y0 + rise + 0.1, 4.6, 0.35, 0.4, 0.8, 12);
    }
    // ---- out front: a short car park
    F.box("asphalt", 0, 0.02, -HD - 5.0, HW * 2 + 6, 0.04, 7);
    for (let k = 0; k <= 8; k++) { if (k === 4) continue; F.box("line", -HW - 2 + k * (HW * 2 + 4) / 8, 0.060, -HD - 6.3, 0.12, 0.01, 4.2); }
    const mats = {
      steel: L.steel(0xc7ccd0), steelDk: L.steel(0x7b8186), chrome: L.steel(0xe4e7ea), red: L.paint(0xb8272b),
      glass: L.glass(), glassC: L.lam("glassC", 0xcfe0e6, { transparent: true, opacity: 0.35 }),
      conc: L.conc(0x9a958c), tile: L.paint(0xe8e2d2), checker: L.decal(0xd9d4c8, -1, -3), quarry: L.decal(0x8e4a36, -1, -3),
      formica: L.paint(0xd5ccb4), counter: L.paint(0x8a2f2e), vinyl: L.paint(0xb8282c), vinylDk: L.paint(0x5d1b1d),
      dark: L.paint(0x24262a), menuTxt: L.paint(0xe9e4cf), paper: L.paint(0xf4f1e6), coffee: L.paint(0x3b2416),
      pie: L.paint(0xc68a45), mirror: L.paint(0x9fb1b8), oil: L.paint(0xb88a2c), china: L.paint(0xf1f0ea), wood: L.wood(0x9a7048),
      box1: L.paint(0xb39467), box2: L.paint(0x8b6b46), ceiling: L.paint(0xf0ebde),
      glowW: L.glow(0xfff0cf, 0.7), roof: L.steel(0xaeb4b8), signBox: L.paint(0x2a2c30), glowR: L.glow(0xe94c3c, 0.5),
      asphalt: L.decal(0x3d3c3a, -1, -2), line: L.decal(0xe9e4d4, -1, -4),
    };
    const grp = F.finish(mats, { glass: false, glassC: false, line: false, asphalt: false, checker: false, quarry: false, ceiling: false });
    return {
      group: grp, frame: F, seats: seats,
      door: F.wp(0, yS, -HD - 2.0), doorN: F.dir(0, -1),
      vendor: F.wp(-1.5, yS, ZC + 0.85), vendorFace: o.ry ? o.ry : 0,
    };
  }

  // ===================================================================
  //  THE LOG CABIN
  //  Round logs stacked and notched at the corners, a plank door, two
  //  framed windows, a steep gable roof with snow lying on it, a stone
  //  chimney on the west wall with a real fireplace inside, a porch with a
  //  woodpile, and inside a bunk, a table and chairs, shelves, a rifle rack.
  // ===================================================================
  function logCabin(o) {
    const L = M();
    const F = new Frame(o.root, o.x, o.y || 0, o.z, o.ry || 0);
    const HX = (o.w || 9) / 2, HZ = (o.d || 7) / 2, R = 0.15, C = 0.29, N = 9;   // log radius, course, courses
    const WH = N * C, yF = 0.25;                                                 // wall height, floor
    // a stone footing and the plank floor
    F.box("stone", 0, 0.1, 0, HX * 2 + 0.3, 0.2, HZ * 2 + 0.3);
    F.box("floor", 0, yF, 0, HX * 2 - 0.2, 0.04, HZ * 2 - 0.2);
    F.plat(-HX, HX, -HZ, HZ, yF + 0.02);
    // openings in local wall coordinates (u along the wall, v height)
    const door = { u0: -1.9, u1: -0.9, v0: 0, v1: 2.05 };
    const winF = { u0: 0.7, u1: 1.9, v0: 0.95, v1: 1.9 };
    const winE = { u0: -0.7, u1: 0.5, v0: 0.95, v1: 1.9 };
    const winB = { u0: -0.5, u1: 0.5, v0: 1.1, v1: 1.8 };
    function cutRun(a, b, holes, v) {                                            // the solid spans of a course
      const out = []; let u = a;
      const hs = holes.filter(function (h) { return v > h.v0 - R && v < h.v1 + R; }).sort(function (p, q) { return p.u0 - q.u0; });
      for (const h of hs) { if (h.u0 > u) out.push([u, h.u0]); u = Math.max(u, h.u1); }
      if (b > u) out.push([u, b]);
      return out;
    }
    const walls = [
      { axis: "x", at: -HZ, holes: [door, winF], off: 0 },          // front
      { axis: "x", at: HZ, holes: [winB], off: 0 },                 // back
      { axis: "z", at: -HX, holes: [], off: C / 2 },                // west (chimney side)
      { axis: "z", at: HX, holes: [winE], off: C / 2 },             // east
    ];
    for (const w of walls) {
      const half = w.axis === "x" ? HX : HZ, over = 0.32;
      for (let k = 0; k < N; k++) {
        const v = w.off + k * C + R;
        if (v > WH) continue;
        for (const run of cutRun(-half - over, half + over, w.holes, v)) {
          const len = run[1] - run[0], mid = (run[0] + run[1]) / 2;
          if (len < 0.05) continue;
          if (w.axis === "x") F.cyl(k % 2 ? "log" : "logB", mid, yF + v, w.at, R, R, len, 8, 0, Math.PI / 2);
          else F.cyl(k % 2 ? "log" : "logB", w.at, yF + v, mid, R, R, len, 8, Math.PI / 2);
        }
      }
      // chinking between the courses: a pale strip inside the wall line
      if (w.axis === "x") wallX(F, "chink", -half, half, w.at, 0.06, WH, w.holes.map(function (h) { return { x0: h.u0, x1: h.u1, y0: h.v0, y1: h.v1 }; }), yF, true);
      else wallZ(F, "chink", -half, half, w.at, 0.06, WH, w.holes.map(function (h) { return { z0: h.u0, z1: h.u1, y0: h.v0, y1: h.v1 }; }), yF, true);
      // log ends: sawn faces at the four corners
      // colliders: the wall less its door
      const holesCol = w.holes.filter(function (h) { return h.v0 < 0.5; });
      let u = -half;
      for (const h of holesCol.sort(function (p, q) { return p.u0 - q.u0; })) {
        if (w.axis === "x") F.glazedWall(u, h.u0, w.at - R, w.at + R, 0, yF + WH); else F.glazedWall(w.at - R, w.at + R, u, h.u0, 0, yF + WH);
        u = h.u1;
      }
      if (w.axis === "x") F.glazedWall(u, half, w.at - R, w.at + R, 0, yF + WH); else F.glazedWall(w.at - R, w.at + R, u, half, 0, yF + WH);
    }
    // window + door frames: heavy boards round each opening, a sill, panes
    function frameX(z, h, s, glazed) {
      const cx = (h.u0 + h.u1) / 2, w = h.u1 - h.u0, ht = h.v1 - h.v0, cy = yF + (h.v0 + h.v1) / 2;
      F.box("trim", cx, yF + h.v1 + 0.08, z, w + 0.3, 0.16, 0.38);
      for (const k of [-1, 1]) F.box("trim", cx + k * (w / 2 + 0.07), cy, z, 0.14, ht, 0.38);
      if (glazed) {
        F.box("trim", cx, yF + h.v0 - 0.06, z + s * 0.05, w + 0.34, 0.08, 0.46);
        F.glaze("glass", cx, cy, z, w, ht, 0.03);
        F.box("trim", cx, cy, z + s * 0.02, 0.05, ht, 0.06);
        F.box("trim", cx, cy, z + s * 0.02, w, 0.05, 0.06);
      }
    }
    frameX(-HZ, door, -1, false);
    frameX(-HZ, winF, -1, true);
    frameX(HZ, winB, 1, true);
    {
      const h = winE, cz = (h.u0 + h.u1) / 2, w = h.u1 - h.u0, ht = h.v1 - h.v0, cy = yF + (h.v0 + h.v1) / 2;
      F.box("trim", HX, yF + h.v1 + 0.08, cz, 0.38, 0.16, w + 0.3);
      for (const k of [-1, 1]) F.box("trim", HX, cy, cz + k * (w / 2 + 0.07), 0.38, ht, 0.14);
      F.box("trim", HX + 0.05, yF + h.v0 - 0.06, cz, 0.46, 0.08, w + 0.34);
      F.glaze("glass", HX, cy, cz, 0.03, ht, w);
      F.box("trim", HX + 0.02, cy, cz, 0.06, ht, 0.05);
    }
    // the plank door, standing open into the room, with strap hinges
    {
      const hx = door.u0, w = door.u1 - door.u0, a = 1.3;
      const lx = hx + Math.cos(a) * w / 2, lz = -HZ + Math.sin(a) * w / 2;
      F.box("door", lx, yF + 1.02, lz, w - 0.04, 2.02, 0.06, -a);
      for (const y of [0.4, 1.0, 1.6]) F.box("dark", hx + Math.cos(a) * 0.3, yF + y, -HZ + Math.sin(a) * 0.3 - 0.04, 0.5, 0.05, 0.015, -a);
    }
    // ---- the roof: steep gable, ridge along x, plank deck, snow on top,
    //      bargeboards, the purlin ends showing under the eaves
    const eY = yF + WH + 0.05, rise = 2.1, ov = 0.6;
    {
      const run = HZ + ov, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
      for (const sg of [-1, 1]) {
        const zc = sg * run / 2;
        F.box("roof", 0, eY + rise / 2, zc, HX * 2 + 1.2, 0.14, len, 0, sg * ang);
        F.box("snow", 0, eY + rise / 2 + 0.12, zc - sg * 0.02, HX * 2 + 1.1, 0.12, len - 0.1, 0, sg * ang);
        F.box("trim", 0, eY - 0.02, sg * (HZ + ov - 0.05), HX * 2 + 1.25, 0.22, 0.08);
      }
      F.box("snow", 0, eY + rise + 0.18, 0, HX * 2 + 1.1, 0.16, 0.4);
      for (const gx of [-HX - 0.55, HX + 0.55]) for (const sg of [-1, 1]) {
        F.box("trim", gx, eY + rise / 2, sg * run / 2, 0.08, 0.26, len + 0.05, 0, sg * ang);
      }
      // log gables (stacked logs shortening to the ridge)
      for (const gx of [-HX, HX]) {
        for (let k = 0; k < 7; k++) {
          const v = k * C + R, half = HZ * (1 - v / rise) + 0.05;
          if (half < 0.25) break;
          F.cyl("log", gx, eY + v, 0, R, R, half * 2, 8, Math.PI / 2);
        }
      }
      for (const z of [-HZ * 0.5, 0, HZ * 0.5]) F.cyl("logB", 0, eY + rise * (1 - Math.abs(z) / HZ) - 0.12, z, 0.11, 0.11, HX * 2 + 1.0, 8, 0, Math.PI / 2);
      F.solid(-HX - 0.6, HX + 0.6, -HZ - ov, HZ + ov, eY - 0.05, eY + rise + 0.3);
    }
    // ---- the chimney: fieldstone stack up the outside of the west wall,
    //      the fireplace opening inside, a hearth, logs, the fire
    const fz = 0.6;
    {
      const cxo = -HX - 0.55;
      F.box("stone", cxo, (eY + rise + 1.0) / 2, fz, 1.0, eY + rise + 1.0, 1.5);
      F.box("stone", cxo + 0.05, eY + rise + 1.05, fz, 0.8, 0.12, 1.2);
      F.box("dark", cxo, eY + rise + 1.08, fz, 0.5, 0.04, 0.7);
      F.solid(cxo - 0.5, cxo + 0.5, fz - 0.75, fz + 0.75, 0, eY + rise + 1.0);
      // inside: the stone breast and firebox
      const ix = -HX + 0.35;
      F.box("stone", ix, yF + 0.95, fz - 0.65, 0.6, 1.9, 0.3);
      F.box("stone", ix, yF + 0.95, fz + 0.65, 0.6, 1.9, 0.3);
      F.box("stone", ix, yF + 1.65, fz, 0.6, 0.5, 1.0);
      F.box("stone", ix + 0.1, yF + 1.95, fz, 0.85, 0.12, 1.75);               // the mantel shelf
      F.box("soot", ix - 0.15, yF + 0.75, fz, 0.3, 1.3, 1.0);
      F.box("stone", ix + 0.45, yF + 0.06, fz, 0.9, 0.12, 2.0);                // the hearth
      for (let k = 0; k < 3; k++) F.cyl("logB", ix - 0.05 + (k === 2 ? 0.05 : 0), yF + 0.2 + (k === 2 ? 0.12 : 0), fz - 0.15 + (k === 1 ? 0.3 : 0) + (k === 2 ? 0.15 : 0), 0.07, 0.07, 0.6, 7, Math.PI / 2);
      F.box("ember", ix - 0.05, yF + 0.3, fz, 0.3, 0.25, 0.55);
      F.solid(-HX, ix + 0.3, fz - 0.8, fz + 0.8, yF, yF + 2.0);
      // a kettle hook, a lantern on the mantel
      F.cyl("brass", ix + 0.2, yF + 2.12, fz + 0.5, 0.06, 0.07, 0.2, 8);
    }
    // ---- inside: a bunk against the back wall, table and two chairs by the
    //      front window, shelves, a rifle rack, a rug, a lantern on the table
    {
      bed(F, HX - 1.1, HZ - 0.55, yF, 2.0, 0.9, "x", { frame: "logB", sheet: "sheet", cover: "blanket" }, true);
      for (const sx of [-1, 1]) F.cyl("logB", HX - 1.1 + sx * 1.0, yF + 0.9, HZ - 0.15, 0.06, 0.06, 1.8, 6);
      F.box("logB", HX - 1.1, yF + 1.25, HZ - 0.55, 2.05, 0.12, 0.95);            // the upper bunk
      F.box("blanket", HX - 1.1, yF + 1.38, HZ - 0.55, 1.9, 0.14, 0.8);
      F.solid(HX - 2.15, HX - 0.05, HZ - 1.05, HZ, yF, yF + 1.45);
      const tx = .7, tz = -HZ + 2.7;
      F.box("plank", tx, yF + 0.76, tz, 1.3, 0.06, 0.8);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box("logB", tx + sx * 0.55, yF + 0.37, tz + sz * 0.32, 0.08, 0.74, 0.08);
      F.solid(tx - 0.65, tx + 0.65, tz - 0.4, tz + 0.4, yF, yF + 0.8);
      for (const sx of [-1, 1]) {
        const cx = tx + sx * 0.95;
        F.box("plank", cx, yF + 0.45, tz, 0.42, 0.05, 0.42);
        F.box("plank", cx + sx * 0.19, yF + 0.75, tz, 0.05, 0.6, 0.42);
        for (const lx of [-1, 1]) for (const lz of [-1, 1]) F.box("logB", cx + lx * 0.17, yF + 0.22, tz + lz * 0.17, 0.04, 0.44, 0.04);
      }
      F.cyl("brass", tx, yF + 0.88, tz, 0.07, 0.08, 0.18, 8);
      F.cyl("ember", tx, yF + 0.92, tz, 0.045, 0.045, 0.09, 8);
      // shelves on the back wall with tins and jars
      for (let r = 0; r < 2; r++) {
        F.box("plank", -1.3, yF + 1.3 + r * 0.45, HZ - 0.32, 1.8, 0.04, 0.3);
        for (let k = 0; k < 5; k++) F.cyl(k % 2 ? "tin" : "jar", -2.0 + k * 0.35, yF + 1.42 + r * 0.45, HZ - 0.32, 0.06, 0.06, 0.2, 8);
      }
      // the rifle rack on the east wall: two rifles on pegs
      for (let k = 0; k < 2; k++) {
        F.box("logB", HX - 0.25, yF + 1.55 + k * 0.32, -1.55, 0.05, 0.05, 1.2);
        F.box("dark", HX - 0.28, yF + 1.6 + k * 0.32, -1.55, 0.04, 0.06, 1.05);
        F.box("plank", HX - 0.28, yF + 1.58 + k * 0.32, -1.0, 0.05, 0.12, 0.3);
      }
      F.box("rug", -0.6, yF + 0.025, 0.4, 2.2, 0.01, 1.5);
    }
    // ---- the porch: a plank deck along the front, two posts, a woodpile
    {
      F.box("plank", 0, 0.18, -HZ - 0.9, HX * 2, 0.08, 1.4);
      F.plat(-HX, HX, -HZ - 1.6, -HZ, 0.22);
      for (const px of [-HX + 0.2, HX - 0.2]) {
        F.cyl("logB", px, (0.22 + eY) / 2, -HZ - 0.5, 0.1, 0.11, eY - 0.22, 8);
        F.solid(px - 0.1, px + 0.1, -HZ - 0.6, -HZ - 0.4, 0, eY);
      }
      // split wood stacked against the front wall to the right of the window
      for (let r = 0; r < 5; r++) for (let k = 0; k < 6; k++) {
        F.cyl(k % 2 ? "log" : "logB", 2.55 + k * 0.2 + (r % 2) * 0.1, 0.3 + r * 0.17, -HZ - 0.35, 0.08, 0.08, 0.5, 6, Math.PI / 2);
      }
      F.solid(2.4, 3.9, -HZ - 0.65, -HZ - 0.05, 0, 1.2);
      F.box("logB", -2.9, 0.42, -HZ - 1.1, 0.5, 0.5, 0.5);                       // the chopping block
      F.box("metal", -2.9, 0.75, -HZ - 1.1, 0.04, 0.3, 0.1, 0, 0, 0.4);
    }
    const mats = {
      log: L.wood(0x7a5634), logB: L.wood(0x5e4128), chink: L.paint(0xb9ab8f), trim: L.wood(0x4a3320),
      plank: L.wood(0x6e4f30), door: L.wood(0x6a4a2c), floor: L.deck(0xa88458), dark: L.paint(0x1f1a15), glass: L.glass(),
      roof: L.wood(0x4b3a2e), snow: L.paint(0xf3f6f8), stone: L.conc(0x8a8680), soot: L.paint(0x1a1714),
      ember: L.glow(0xff7a2a, 0.9, true), brass: L.paint(0x8c6a32), sheet: L.paint(0xe9e3d3), blanket: L.paint(0x8c2f2a),
      rug: L.paint(0x7a4a2a), tin: L.steel(0x9da3a8), jar: L.paint(0xc9b27a), metal: L.steel(0xa0a4a8),
    };
    const grp = F.finish(mats, { glass: false, rug: false, chink: false });
    return {
      group: grp, frame: F,
      door: F.wp((door.u0 + door.u1) / 2, 0, -HZ - 1.6), hearth: F.wp(-HX + 1.2, yF, fz),
    };
  }

  // ===================================================================
  //  A STONE FIREPLACE against an inside wall: the local frame's -z is the
  //  wall, the fire faces +z. Hearth, jambs, lintel, the chimney breast to
  //  the ceiling, a mantel, a firebox with logs on dogs, the fire.
  // ===================================================================
  function fireplace(o) {
    const L = M();
    const F = new Frame(o.root, o.x, o.y || 0, o.z, o.ry || 0);
    const W = o.w || 2.4, H = o.h || 3.0, D = 0.7;
    F.box("stone", 0, 0.08, 0.55, W + 0.6, 0.16, 1.1);                              // hearth
    for (const sx of [-1, 1]) F.box("stone", sx * (W / 2 - 0.25), 0.6, D / 2, 0.5, 1.2, D);
    F.box("stone", 0, 1.45, D / 2, W, 0.5, D);                                       // lintel
    F.box("stone", 0, (1.7 + H) / 2, D / 2 - 0.1, W - 0.4, H - 1.7, D - 0.2);       // breast
    F.box("wood", 0, 1.76, D + 0.08, W + 0.3, 0.12, 0.35);                           // mantel
    for (const sx of [-1, 1]) F.box("wood", sx * (W / 2 + 0.05), 1.62, D + 0.12, 0.14, 0.18, 0.2);
    F.box("soot", 0, 0.62, 0.08, W - 1.0, 1.05, 0.16);                               // the back of the firebox
    F.box("soot", 0, 0.17, 0.4, W - 1.0, 0.02, 0.6);
    for (const sx of [-1, 1]) {                                                      // fire dogs
      F.box("iron", sx * 0.35, 0.3, 0.45, 0.04, 0.26, 0.5);
      F.box("iron", sx * 0.35, 0.44, 0.7, 0.05, 0.12, 0.05);
    }
    for (let k = 0; k < 3; k++) F.cyl("log", (k - 1) * 0.05, 0.36 + (k === 2 ? 0.12 : 0), 0.32 + k * 0.14 - (k === 2 ? 0.14 : 0), 0.08, 0.08, 0.95, 8, 0, Math.PI / 2);
    F.box("ember", 0, 0.42, 0.42, 0.7, 0.3, 0.3);
    for (const sx of [-1, 1]) F.cyl("brass", sx * 0.6, 1.95, D + 0.1, 0.08, 0.06, 0.26, 10);      // two candlesticks
    // the clock between them: a wooden case, a brass ring, a pale dial, twelve marks, its hands
    F.box("wood", 0, 2.045, D + 0.05, 0.5, 0.45, 0.18);
    F.cyl("brass", 0, 2.06, D + 0.143, 0.175, 0.175, 0.012, 24, Math.PI / 2);
    F.cyl("dial", 0, 2.06, D + 0.146, 0.158, 0.158, 0.012, 24, Math.PI / 2);
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; F.box("iron", Math.sin(a) * 0.138, 2.06 + Math.cos(a) * 0.138, D + 0.153, k % 3 ? 0.005 : 0.01, 0.026, 0.003, 0, 0, -a); }
    { const p = F.wp(0, 2.06, D + 0.152); CBZ.clock.hang({ group: o.root, x: p.x, y: p.y, z: p.z, yaw: F.ry, r: 0.155, d1: 0.004, d2: 0.008, th: 0.003, wh: 0.013, wm: 0.009 }); }
    F.solid(-W / 2 - 0.3, W / 2 + 0.3, 0, D + 0.2, 0, H);
    const mats = { stone: L.conc(0x8f877c), wood: L.wood(0x5a3e26), soot: L.paint(0x191512), iron: L.paint(0x2a2a2a),
      log: L.wood(0x5e4128), ember: L.glow(0xff7a2a, 0.9, true), brass: L.paint(0x9a7a3a), dial: L.paint(0xf0ebdc) };
    const grp = F.finish(mats, { ember: false });
    return { group: grp, frame: F, front: F.wp(0, 0, 1.6) };
  }

  // ===================================================================
  //  THE BARN
  //  A gambrel-roofed timber barn, gable end to the yard: board-and-batten
  //  walls, two sliding doors on a track (rolled open), a hayloft door with
  //  its hay hood and pulley, a centre aisle with box stalls both sides,
  //  a tack room, hay stacked in the bays, exposed trusses, a back door,
  //  and an open-sided lean-to for the machinery along one side.
  // ===================================================================
  function barn(o) {
    const L = M();
    const K = CBZ.airfieldParts;
    const F = new Frame(o.root, o.x, o.y || 0, o.z, o.ry || 0);
    const HW = 10, HD = 12, EH = 4.2, KX = 7, KY = 7.4, RY = 9.4, T = 0.2;
    const prof = [[-HW, 0], [HW, 0], [HW, EH], [KX, KY], [0, RY], [-KX, KY], [-HW, EH]];
    const DW = 2.3, DH = 4.0;                       // half width + height of the big doorway
    // slab, a concrete apron at each door
    F.box("conc", 0, 0.06, 0, HW * 2, 0.12, HD * 2);
    F.box("conc", 0, 0.05, -HD - 2, DW * 2 + 2, 0.1, 4);
    F.box("conc", 0, 0.05, HD + 1.5, DW * 2 + 2, 0.1, 3);
    // ---- the gable walls, extruded from the profile with their openings
    for (const sg of [-1, 1]) {
      const holes = [[[-DW, 0.05], [DW, 0.05], [DW, DH], [-DW, DH]]];
      if (sg < 0) holes.push([[-1.2, 5.3], [1.2, 5.3], [1.2, 6.9], [-1.2, 6.9]]);
      else holes.push([[-0.6, 6.2], [0.6, 6.2], [0.6, 7.2], [-0.6, 7.2]]);
      const g = K.prism(prof, T, holes);
      g.translate(0, 0, sg * HD - T / 2);
      F.put("red", g);
      for (const sx of [-1, 1]) F.solid(sx < 0 ? -HW : DW, sx < 0 ? -DW : HW, sg * HD - T / 2, sg * HD + T / 2, 0, RY);
      F.solid(-DW, DW, sg * HD - T / 2, sg * HD + T / 2, DH, RY);
      // battens on the gable, cut to the profile and round its openings
      const gHoles = [{ x0: -DW, x1: DW, y0: 0, y1: DH }].concat(sg < 0 ? [{ x0: -1.2, x1: 1.2, y0: 5.3, y1: 6.9 }] : [{ x0: -0.6, x1: 0.6, y0: 6.2, y1: 7.2 }]);
      for (let x = -HW + 0.3; x < HW; x += 0.6) {
        let y = 0;
        const top = profY(x) - 0.08;
        const cuts = gHoles.filter(function (h) { return x > h.x0 - 0.05 && x < h.x1 + 0.05; }).sort(function (p, q) { return p.y0 - q.y0; });
        for (const h of cuts) { if (h.y0 - 0.1 > y + 0.05) F.box("redDk", x, (y + h.y0 - 0.1) / 2, sg * (HD + T / 2 + 0.02), 0.07, h.y0 - 0.1 - y, 0.04); y = h.y1 + 0.1; }
        if (top > y + 0.05) F.box("redDk", x, (y + top) / 2, sg * (HD + T / 2 + 0.02), 0.07, top - y, 0.04);
      }
      // white trim along the eaves and up the rakes of the gable
      for (let i = 2; i < prof.length; i++) {
        const a = prof[i], b = prof[i === prof.length - 1 ? 0 : i + 1];
        if (b[1] === 0) continue;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        F.box("white", (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, sg * (HD + 0.18), len + 0.1, 0.22, 0.12, 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0]));
      }
      // the door frame trim
      F.box("white", 0, DH + 0.1, sg * (HD + 0.14), DW * 2 + 0.3, 0.2, 0.1);
      for (const sx of [-1, 1]) F.box("white", sx * (DW + 0.08), DH / 2, sg * (HD + 0.14), 0.16, DH, 0.1);
    }
    function profY(x) {                              // the gable outline's height at x
      const ax = Math.abs(x);
      if (ax >= HW) return EH;
      if (ax >= KX) return EH + (KY - EH) * (HW - ax) / (HW - KX);
      return KY + (RY - KY) * (KX - ax) / KX;
    }
    // ---- the side walls: windows with white trim, battens
    const winZ = [-8.4, -4.2, 0, 4.2, 8.4];
    for (const sx of [-1, 1]) {
      wallZ(F, "red", -HD, HD, sx * HW, T, EH, winZ.map(function (z) { return { z0: z - 0.55, z1: z + 0.55, y0: 1.32, y1: 3.1 }; }), 0);
      for (const z of winZ) windowZ(F, sx * (HW + 0.02), 2.21, z, 1.1, 1.78, sx, "white", "glass");
      for (let z = -HD + 0.3; z < HD; z += 0.6) {
        if (winZ.some(function (w) { return Math.abs(z - w) < 0.7; })) { F.box("redDk", sx * (HW + T / 2 + 0.02), .61, z, 0.04, 1.22, 0.07); F.box("redDk", sx * (HW + T / 2 + 0.02), 3.65, z, 0.04, 1.1, 0.07); continue; }
        F.box("redDk", sx * (HW + T / 2 + 0.02), EH / 2, z, 0.04, EH, 0.07);
      }
      for (const z of [-HD, HD]) F.box("white", sx * (HW + 0.12), EH / 2, z + (z < 0 ? 0.06 : -0.06), 0.14, EH, 0.14);   // corner boards
    }
    // ---- the gambrel roof: lower and upper pitches each side, ridge cap,
    //      eave trim, and the hay hood over the loft door
    {
      const segs = [[[HW + 0.45, EH - 0.35], [KX, KY]], [[KX, KY], [0, RY]]];
      for (const sx of [-1, 1]) for (const sgm of segs) {
        const a = [sx * sgm[0][0], sgm[0][1]], b = [sx * sgm[1][0], sgm[1][1]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        F.box("roof", (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.1, 0, len + 0.12, 0.12, HD * 2 + 0.9, 0, 0, ang);
      }
      F.box("roofDk", 0, RY + 0.14, 0, 0.5, 0.1, HD * 2 + 0.9);
      // the hay hood: a little gabled roof jutting from the peak, a beam and pulley
      F.box("roof", -0.75, RY - 0.25, -HD - 0.7, 1.75, 0.08, 1.6, 0, 0, 0.55);
      F.box("roof", 0.75, RY - 0.25, -HD - 0.7, 1.75, 0.08, 1.6, 0, 0, -0.55);
      F.box("wood", 0, RY - 0.95, -HD - 0.85, 0.22, 0.22, 1.9);
      F.cyl("iron", 0, RY - 1.15, -HD - 1.6, 0.12, 0.12, 0.08, 10, Math.PI / 2);
      F.bar("rope", 0, RY - 1.2, -HD - 1.6, 0, 5.3, -HD - 1.6, 0.025);
      F.solid(-HW - 0.5, HW + 0.5, -HD - 0.4, HD + 0.4, EH, RY + 0.2);
    }
    // ---- the sliding doors: two leaves on a track over the opening, rolled
    //      clear to each side; boards, a white frame, the X brace
    function leaf(cx, z, w, h, s) {
      F.box("red", cx, h / 2 + 0.05, z, w, h, 0.08);
      for (let x = cx - w / 2 + 0.15; x < cx + w / 2; x += 0.3) F.box("redDk", x, h / 2 + 0.05, z + s * 0.05, 0.05, h - 0.3, 0.02);
      F.box("white", cx, h - 0.05, z + s * 0.07, w, 0.16, 0.05);
      F.box("white", cx, 0.15, z + s * 0.07, w, 0.16, 0.05);
      F.box("white", cx, h / 2, z + s * 0.07, w, 0.14, 0.05);
      for (const k of [-1, 1]) F.box("white", cx + k * (w / 2 - 0.08), h / 2 + 0.05, z + s * 0.07, 0.16, h - 0.1, 0.05);
      const hh = h / 2 - 0.15, dg = Math.hypot(w - 0.3, hh), ang = Math.atan2(hh, w - 0.3);
      for (const yy of [h * 0.25 + 0.05, h * 0.75 - 0.05]) for (const k of [-1, 1]) F.box("white", cx, yy, z + s * 0.075, dg, 0.12, 0.04, 0, 0, k * ang);
      // the trolley hangers on the track
      for (const k of [-1, 1]) F.cyl("iron", cx + k * (w / 2 - 0.35), h + 0.12, z, 0.07, 0.07, 0.05, 10, Math.PI / 2);
    }
    for (const sg of [-1, 1]) {
      const z = sg * (HD + 0.22);
      F.box("iron", 0, DH + 0.3, z, DW * 4 + 1.2, 0.1, 0.1);
      leaf(-DW * 1.5 - 0.05, z + sg * 0.02, DW + 0.2, DH + 0.1, sg);
      if (sg < 0) leaf(DW * 1.5 + 0.05, z + sg * 0.02, DW + 0.2, DH + 0.1, sg);
      else { leaf(DW / 2 + 0.05, z + sg * 0.02, DW + 0.2, DH + 0.1, sg); F.solid(-0.05, DW + 0.2, sg * HD - 0.1, sg * HD + 0.35, 0, DH); }
    }
    // the hayloft door, hinged open against the gable
    F.box("red", -1.9, 6.1, -HD - 0.18, 1.2, 1.55, 0.08);
    F.box("white", -1.9, 6.1, -HD - 0.23, 1.2, 0.12, 0.03);
    // ---- inside: trusses, the aisle, box stalls, the tack room, the hay
    for (let z = -HD + 4; z < HD - 1; z += 4) {
      F.bar("wood", -HW + 0.2, EH, z, -KX, KY - 0.15, z, 0.18);
      F.bar("wood", -KX, KY - 0.15, z, 0, RY - 0.25, z, 0.18);
      F.bar("wood", HW - 0.2, EH, z, KX, KY - 0.15, z, 0.18);
      F.bar("wood", KX, KY - 0.15, z, 0, RY - 0.25, z, 0.18);
      F.bar("wood", -KX, KY - 0.2, z, KX, KY - 0.2, z, 0.16);              // collar tie
      F.bar("wood", -HW + 0.2, EH - 0.1, z, HW - 0.2, EH - 0.1, z, 0.2);   // tie beam
      for (const sx of [-1, 1]) F.box("wood", sx * 5.6, EH / 2, z, 0.22, EH, 0.22);   // posts at the stall line
    }
    F.box("concDk", 0, 0.13, 0, 4.0, 0.02, HD * 2 - 0.3);                   // the aisle
    const SZ0 = -HD + 1.2, BAY = 3.6;
    for (const sx of [-1, 1]) {
      const xa = sx * 2.0, xb = sx * 5.6;
      for (let i = 0; i <= 5; i++) {
        const z = SZ0 + i * BAY;
        if (z > HD - 1) break;
        // partition: boards to 1.4 m, round bars above to 2.2
        F.box("wood", (xa + xb) / 2, 0.75, z, Math.abs(xb - xa), 1.4, 0.08);
        for (let x = Math.min(xa, xb) + 0.15; x < Math.max(xa, xb); x += 0.25) F.cyl("iron", x, 1.8, z, 0.018, 0.018, 0.8, 5);
        F.box("iron", (xa + xb) / 2, 2.22, z, Math.abs(xb - xa), 0.06, 0.06);
        F.window(Math.min(xa, xb), Math.max(xa, xb), z - 0.05, z + 0.05, 0, 2.2, 1.4, 2.2);
        if (i === 5 || z + BAY > HD - 0.5) continue;
        // the stall front on the aisle: a sliding stall door, half open in the
        // first stall on the left and all down the right (the bales stand
        // behind those: with their doors shut nobody got into them)
        const zc = z + BAY / 2, open = i === 0 || sx > 0;
        F.box("wood", xa, 0.75, open ? zc - 0.9 : zc, 0.08, 1.4, open ? 1.8 : BAY - 0.1);
        for (let zz = (open ? z + 0.1 : z + 0.15); zz < z + BAY - 0.1; zz += 0.25) if (!open || zz < zc) F.cyl("iron", xa, 1.8, zz, 0.018, 0.018, 0.8, 5);
        F.box("iron", xa, 2.22, zc, 0.06, 0.06, BAY);
        if (!open) F.window(xa - 0.05, xa + 0.05, z, z + BAY, 0, 2.2, 1.4, 2.2);
        else F.window(xa - 0.05, xa + 0.05, z, zc, 0, 2.2, 1.4, 2.2);
        // straw bedding, a water bucket, a hay net
        F.box("straw", (xa + xb) / 2, 0.14, zc, Math.abs(xb - xa) - 0.1, 0.03, BAY - 0.1);
        F.cyl("iron", xb - sx * 0.3, 0.29, zc + 1.2, 0.14, 0.12, 0.28, 10);      // (the bucket stands in the straw)
        F.cyl("hay", xb - sx * 0.4, 1.5, z + 0.24, 0.25, 0.18, 0.5, 8);           // (the net hangs on the partition's bars)
      }
    }
    // the stall line's back wall is the posts; past it, square bales stacked
    // in the +x bays and the tack room on the -x front corner
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) for (let c = 0; c < 2; c++) {
      if (r === 2 && k > 3) continue;
      F.box(((r + k + c) % 3) ? "hay" : "hayDk", 6.6 + c * 1.25, 0.25 + r * 0.46, -4 + k * 1.0, 1.15, 0.45, 0.95);
    }
    F.solid(6.0, 9.2, -4.55, 1.55, 0, 1.4);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) F.box(((r + k) % 3) ? "hay" : "hayDk", 7.2, 0.25 + r * 0.46, 4.5 + k * 1.0, 2.4, 0.45, 0.95);
    F.solid(6.0, 8.4, 4.0, 8.0, 0, 1.9);
    // the tack room: boarded walls with a door, saddles on wall racks, bridles
    wallX(F, "wood", -HW + 0.1, -6.0, -6.0, 0.1, 2.6, [{ x0: -7.85, x1: -6.85, y0: 0, y1: 2.1 }], 0.12);
    wallZ(F, "wood", -HD + 0.1, -6.0, -6.0, 0.1, 2.6, [], 0.12);
    for (let k = 0; k < 3; k++) {
      const z = -HD + 1.3 + k * 1.6;
      F.box("wood", -HW + 0.38, 1.3, z, 0.58, 0.06, 0.12);
      F.box("leather", -HW + 0.55, 1.45, z, 0.55, 0.28, 0.6);
      F.box("leather", -HW + 0.55, 1.2, z + 0.32, 0.5, 0.45, 0.04);
      F.box("leather", -HW + 0.55, 1.2, z - 0.32, 0.5, 0.45, 0.04);
    }
    for (let k = 0; k < 5; k++) F.box("leather", -9.5 + k * 0.35, 1.6, -6.065, 0.05, 0.6, 0.03);      // (on the wall beside the door, not across it)
    F.box("wood", -8.5, 0.45, -11.4, 1.6, 0.9, 0.6);                    // the feed bin
    F.box("wood", -8.5, 0.92, -11.4, 1.65, 0.05, 0.65);
    // ---- the lean-to on +x: posts, a mono-pitch roof, a round bale or two
    {
      const LX = HW + 7;
      for (let z = -HD + 0.3; z <= HD; z += 6) {
        F.box("wood", LX, 1.6, z, 0.22, 3.2, 0.22);
        F.solid(LX - 0.12, LX + 0.12, z - 0.12, z + 0.12, 0, 3.2);
      }
      F.box("wood", LX, 3.25, 0, 0.24, 0.24, HD * 2);
      const a = [HW + 0.1, EH - 0.25], b = [LX + 0.5, 3.15];
      F.box("tin", (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.08, 0, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.06, HD * 2 + 0.6, 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0]));
      for (let k = 0; k < 3; k++) F.cyl("hay", HW + 2.5 + k * 1.9, 0.72, 7.5, 0.72, 0.72, 1.3, 14, Math.PI / 2);
      F.solid(HW + 1.7, HW + 7.0, 6.8, 8.2, 0, 1.45);
      F.box("gravel", (HW + LX) / 2 + 0.2, 0.03, 0, LX - HW + 0.8, 0.04, HD * 2 + 0.4);
    }
    const mats = {
      red: L.wood(0xa33327), redDk: L.wood(0x7e241c), white: L.paint(0xeee9dc), roof: L.corr(0x4a4440), roofDk: L.paint(0x3a3532),
      conc: L.conc(0x8e8a82), concDk: L.conc(0x77736b), glass: L.glass(), wood: L.wood(0x8a6a48), iron: L.paint(0x2e2f31),
      rope: L.paint(0xb8a57a), straw: L.paint(0xd9c27a), hay: L.paint(0xd6bd6a), hayDk: L.paint(0xbfa458), leather: L.paint(0x6b3f22),
      tin: L.corr(0x8d9296), gravel: L.paint(0x8a8378),
    };
    const grp = F.finish(mats, { glass: false, straw: false, gravel: false, concDk: false });
    return { group: grp, frame: F, door: F.wp(0, 0, -HD + 1.6), w: HW * 2, d: HD * 2 };
  }

  // ===================================================================
  //  THE FARM STAND
  //  A timber roadside stand the farmer stands INSIDE: a plank floor, a
  //  front counter with tilted crates of produce on the customer side, the
  //  scale and the cash box on the counter, shelves of jars on the back wall,
  //  a gap at the back corner to get in, a shingled gable roof, a chalk
  //  board, pumpkins and a bale out front.
  // ===================================================================
  function farmStand(o) {
    const L = M();
    const F = new Frame(o.root, o.x, o.y || 0, o.z, o.ry || 0);
    const HW = (o.w || 4.4) / 2, HD = (o.d || 4) / 2, yF = 0.22, EH = 2.55;
    F.box("plank", 0, yF / 2, 0, HW * 2, yF, HD * 2);
    F.plat(-HW, HW, -HD, HD, yF);
    for (let x = -HW + 0.15; x < HW; x += 0.3) F.box("plankDk", x, yF + 0.005, 0, 0.02, 0.01, HD * 2 - 0.05);
    // posts: four corners and two at the front counter
    for (const px of [-HW + 0.1, HW - 0.1]) for (const pz of [-HD + 0.1, HD - 0.1]) F.box("post", px, (yF + EH) / 2 + yF / 2, pz, 0.16, EH, 0.16);
    // the back wall: vertical boards with battens, two shelves of jars and baskets
    F.box("board", 0, yF + EH / 2, HD - 0.05, HW * 2 - 0.2, EH, 0.06);
    for (let x = -HW + 0.25; x < HW; x += 0.35) F.box("plankDk", x, yF + EH / 2, HD - 0.1, 0.05, EH, 0.03);
    F.solid(-HW, HW, HD - 0.12, HD, 0, yF + EH);
    for (let r = 0; r < 2; r++) {
      const y = yF + 1.0 + r * 0.55;
      F.box("plank", 0, y, HD - 0.32, HW * 2 - 0.4, 0.04, 0.4);
      for (const sx of [-1, 1]) F.box("plankDk", sx * (HW - 0.35), y - 0.1, HD - 0.22, 0.04, 0.2, 0.04, 0, 0.7);
      for (let k = 0; k < 9; k++) {
        const x = -HW + 0.5 + k * (HW * 2 - 1.0) / 8;
        if (r === 0) { F.cyl(k % 3 === 0 ? "jarR" : k % 3 === 1 ? "jarY" : "jarA", x, y + 0.11, HD - 0.32, 0.06, 0.06, 0.18, 8); F.cyl("lid", x, y + 0.21, HD - 0.32, 0.062, 0.062, 0.02, 8); }
        else if (k % 2 === 0) F.cyl("basket", x, y + 0.1, HD - 0.32, 0.17, 0.13, 0.18, 10);
      }
    }
    // the side walls: boarded to counter height, the +x one stops short of
    // the back to leave the way in
    F.box("board", -HW + 0.04, yF + 0.5, 0, 0.06, 1.0, HD * 2 - 0.2);
    F.solid(-HW - 0.05, -HW + 0.1, -HD, HD, 0, yF + 1.0);
    F.box("board", HW - 0.04, yF + 0.5, -0.525, 0.06, 1.0, HD * 2 - 1.25);
    F.solid(HW - 0.1, HW + 0.05, -HD, HD - 1.15, 0, yF + 1.0);      // (0.9 less the back wall's boards was a gap of 0.78 for a body of 0.76)
    // the front counter: boarded front, a top, crates tilted to the road
    const cz = -HD + 0.35;
    F.box("board", 0, yF + 0.48, cz, HW * 2 - 0.2, 0.96, 0.06);
    for (let x = -HW + 0.25; x < HW; x += 0.35) F.box("plankDk", x, yF + 0.48, cz - 0.04, 0.05, 0.96, 0.03);
    F.box("plank", 0, yF + 0.98, cz + 0.12, HW * 2, 0.06, 0.6);
    F.solid(-HW, HW, -HD, cz + 0.42, 0, yF + 1.0);
    const PROD = ["apple", "tomato", "corn", "squash", "apple", "peach"];
    const ncr = 4;
    for (let k = 0; k < ncr; k++) {
      const x = -HW + 0.65 + k * (HW * 2 - 1.3) / (ncr - 1), z = cz - 0.25, y = yF + 1.0;
      // a crate: four sides and a floor, tipped toward the road
      const tilt = 0.32;
      F.box("crate", x, y + 0.1, z, 0.7, 0.04, 0.5, 0, tilt);
      F.box("crate", x, y + 0.18, z - 0.24, 0.7, 0.16, 0.03, 0, tilt);
      F.box("crate", x, y + 0.24, z + 0.24, 0.7, 0.2, 0.03, 0, tilt);
      for (const sx of [-1, 1]) F.box("crate", x + sx * 0.34, y + 0.2, z, 0.03, 0.2, 0.5, 0, tilt);
      const kind = PROD[k % PROD.length];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const px = x - 0.24 + i * 0.16, pz = z - 0.13 + j * 0.13, py = y + 0.2 + j * 0.05;
        if (kind === "corn") F.cyl("corn", px, py + 0.02, pz, 0.035, 0.03, 0.22, 6, Math.PI / 2 - 0.3);
        else F.put(kind, (function () { const g = new THREE.IcosahedronGeometry(kind === "squash" ? 0.08 : 0.06, 0); g.translate(px, py + 0.04, pz); return g; })());
      }
    }
    // the scale, the cash box, a paper-bag stack
    F.box("steel", HW - 0.6, yF + 1.06, cz + 0.2, 0.3, 0.1, 0.25);
    F.cyl("steel", HW - 0.6, yF + 1.17, cz + 0.2, 0.13, 0.15, 0.04, 12);
    F.box("cash", -HW + 0.5, yF + 1.07, cz + 0.25, 0.3, 0.12, 0.2);
    F.box("paper", -HW + 0.9, yF + 1.08, cz + 0.25, 0.25, 0.14, 0.18);
    // ---- the roof: a gable over the stand, eaves out over the counter
    {
      const rise = 1.0, run = HD + 0.6, len = Math.hypot(run, rise), ang = Math.atan2(rise, run), y0 = yF + EH;
      for (const sg of [-1, 1]) F.box("roof", 0, y0 + rise / 2, sg * run / 2, HW * 2 + 0.6, 0.08, len, 0, sg * ang);
      F.box("post", 0, y0 + rise + 0.05, 0, HW * 2 + 0.6, 0.12, 0.14);
      for (const sx of [-1, 1]) {
        const g = CBZ.airfieldParts.prism([[-HD, 0], [HD, 0], [0, rise - 0.05]], 0.05);
        g.rotateY(-Math.PI / 2); g.translate(sx * (HW - 0.03) - 0.025, y0, 0);
        F.put("board", g);
      }
      F.box("post", 0, y0 - 0.05, -HD + 0.1, HW * 2, 0.16, 0.12);               // the front header beam
      F.box("sign", 0, y0 + 0.35, -HD - 0.15, HW * 1.4, 0.5, 0.05);              // the name board under the eave
      F.solid(-HW - 0.3, HW + 0.3, -run, run, y0 - 0.1, y0 + rise + 0.1);
    }
    // ---- out front: a chalk board on an easel, pumpkins, a bale
    {
      const bx = -HW - 0.6, bz = -HD - 1.0;
      F.box("chalk", bx, 0.85, bz, 0.6, 0.8, 0.03, 0.3, -0.12);
      for (let r = 0; r < 4; r++) F.box("chalkTxt", bx + 0.01, 1.05 - r * 0.14, bz - 0.03, 0.4, 0.035, 0.005, 0.3, -0.12);
      F.bar("plankDk", bx - 0.25, 0, bz + 0.12, bx - 0.25, 1.3, bz - 0.05, 0.04);
      F.bar("plankDk", bx + 0.2, 0, bz + 0.25, bx + 0.2, 1.3, bz - 0.0, 0.04);
      for (let k = 0; k < 5; k++) {
        const px = HW - 0.3 - k * 0.45, pz = -HD - 0.6 - (k % 2) * 0.35, r = 0.16 + (k % 3) * 0.05;
        const g = new THREE.SphereGeometry(r, 10, 7); g.scale(1, 0.78, 1); g.translate(px, r * 0.78, pz);
        F.put("pumpkin", g);
        F.cyl("stem", px, r * 1.56, pz, 0.02, 0.025, 0.08, 5);
      }
      F.box("hay", HW + 0.75, 0.25, -HD + 0.2, 0.95, 0.46, 1.2);
      for (const k of [-1, 1]) F.box("twine", HW + 0.75, 0.25, -HD + 0.2 + k * 0.3, 0.97, 0.48, 0.03);
      F.solid(HW + 0.25, HW + 1.25, -HD - 0.4, -HD + 0.8, 0, 0.48);
    }
    const mats = {
      plank: L.paint(0x9a7650), plankDk: L.paint(0x5e4430), post: L.paint(0x5e4530), board: L.paint(0x8a6a48),
      roof: L.corr(0x8a2f26), sign: L.paint(0xa33327), crate: L.paint(0xb08a5a), steel: L.steel(0xc0c4c8),
      cash: L.paint(0x2c4a2e), paper: L.paint(0xc9a874), lid: L.paint(0xd4c9a8),
      jarR: L.lam("jarR", 0xa8322c), jarY: L.lam("jarY", 0xd8a737), jarA: L.lam("jarA", 0xb8683a), basket: L.wood(0xb8935a),
      apple: L.paint(0xb3261e), tomato: L.paint(0xd2412a), corn: L.paint(0xe6c34a), squash: L.paint(0xd9a033), peach: L.paint(0xe89a5a),
      chalk: L.paint(0x22302a), chalkTxt: L.paint(0xe8e6dc), pumpkin: L.paint(0xc85a14), stem: L.paint(0x4f5a2a), hay: L.paint(0xc9ab55), twine: L.paint(0x6b5a3a),
    };
    const grp = F.finish(mats, {});
    return { group: grp, frame: F, vendor: F.wp(0, yF, 0.3), front: F.wp(0, 0, -HD - 1.2), out: F.dir(0, -1), sign: F.wp(0, yF + EH + 0.35, -HD - 0.2) };
  }

  // ===================================================================
  //  A LODGE'S GROUND FLOOR: what a ski lodge has downstairs. A great room
  //  round a stone fireplace (sofas, armchairs, a rug, a low table), the
  //  front desk by the door with the key board behind it, dining tables, a
  //  ski rack and boot bench by the entrance. Placed in the shell's own
  //  frame (b.ox, b.oz, front -z), each piece only where b.clearFloorPoint
  //  says the floor is free (the stair core, the door's landing).
  // ===================================================================
  function lodgeGround(o) {
    const L = M(), b = o.b;
    const gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
    const F = new Frame(o.root, b.ox, gy + (o.floorY == null ? 0.14 : o.floorY), b.oz, 0);
    const HX = b.w / 2 - 0.4, HZ = b.d / 2 - 0.4;
    const free = function (x, z, pad) { return !b.clearFloorPoint || b.clearFloorPoint(x, z, pad == null ? 0.4 : pad); };
    const fits = function (x0, x1, z0, z1) {
      for (let x = x0; x <= x1 + 1e-6; x += Math.max(0.3, (x1 - x0) / 3)) for (let z = z0; z <= z1 + 1e-6; z += Math.max(0.3, (z1 - z0) / 3)) if (!free(x, z, 0.15)) return false;
      return true;
    };
    // pick the side for the great room: away from the stair core
    let side = 1;
    if (!fits(HX - 6.5, HX - 0.8, -2.5, 4.5) && fits(-HX + 0.8, -HX + 6.5, -2.5, 4.5)) side = -1;
    const fx = side * (HX + 0.05), fz = 1.0, out = { hearth: null, seats: [] };
    // the hearth on the side wall, facing into the room
    if (fits(side > 0 ? fx - 1.6 : fx + 0.8, side > 0 ? fx - 0.8 : fx + 1.6, fz - 1.4, fz + 1.4) && o.fireplace) {
      const wp = F.wp(fx, 0, fz);
      o.fireplace({ root: o.root, x: wp.x, y: F.oy, z: wp.z, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2, w: 2.4, h: (b.FH || 3.2) - 0.3 });
      out.hearth = F.wp(fx - side * 1.6, 0, fz);
    }
    // the rug, the low table, two sofas facing each other, two armchairs
    const cx = fx - side * 3.8;
    if (fits(cx - 1.8, cx + 1.8, fz - 2.2, fz + 2.2)) {
      F.box("rug", cx, 0.01, fz, 4.4, 0.02, 4.8);
      F.box("woodDk", cx, 0.4, fz, 1.0, 0.06, 1.6);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box("woodDk", cx + sx * 0.42, 0.19, fz + sz * 0.7, 0.07, 0.38, 0.07);
      F.solid(cx - 0.5, cx + 0.5, fz - 0.8, fz + 0.8, 0, 0.45);
      for (const sz of [-1, 1]) {                                   // sofas along z, facing each other
        const z = fz + sz * 1.55;
        F.box("sofa", cx, 0.22, z, 2.2, 0.44, 0.9);
        F.box("sofa", cx, 0.62, z + sz * 0.36, 2.2, 0.5, 0.2);
        for (const ax of [-1, 1]) F.box("sofa", cx + ax * 1.05, 0.55, z, 0.2, 0.3, 0.9);
        F.box("cushion", cx, 0.47, z - sz * 0.05, 2.0, 0.08, 0.7);
        F.solid(cx - 1.1, cx + 1.1, z - 0.45, z + 0.45, 0, 0.8);
        out.seats.push(F.wp(cx, 0.47, z));
      }
      const ax = cx - side * 1.9;                                    // armchairs facing the fire
      for (const sz of [-1, 1]) {
        const z = fz + sz * 0.6;
        F.box("leather", ax, 0.22, z, 0.85, 0.44, 0.8);
        F.box("leather", ax - side * 0.35, 0.65, z, 0.18, 0.6, 0.8);
        for (const k of [-1, 1]) F.box("leather", ax, 0.52, z + k * 0.36, 0.8, 0.22, 0.12);
        F.solid(ax - 0.45, ax + 0.45, z - 0.42, z + 0.42, 0, 0.8);
      }
      // a floor lamp, a log basket by the hearth
      F.cyl("brass", fx - side * 1.0, 0.8, fz + 2.1, 0.02, 0.02, 1.6, 6);
      F.cyl("shade", fx - side * 1.0, 1.65, fz + 2.1, 0.16, 0.22, 0.28, 12, 0, 0, true);
      F.cyl("woodDk", fx - side * 0.9, 0.2, fz - 1.9, 0.3, 0.26, 0.4, 10);
      for (let k = 0; k < 3; k++) F.cyl("log", fx - side * 0.9, 0.42, fz - 1.9 - 0.12 + k * 0.12, 0.06, 0.06, 0.5, 7, 0, Math.PI / 2);
    }
    // the front desk, near the door on the other side of the room
    {
      const dx = -side * (HX - 2.6), dz = -HZ + 2.2;
      if (fits(dx - 1.6, dx + 1.6, dz - 0.5, dz + 1.4)) {
        F.box("woodDk", dx, 0.55, dz, 3.0, 1.1, 0.6);
        F.box("wood", dx, 1.12, dz - 0.05, 3.15, 0.05, 0.75);
        F.box("woodDk", dx + side * 1.25, 0.55, dz + 0.75, 0.6, 1.1, 1.0);        // the return
        F.solid(dx - 1.55, dx + 1.55, dz - 0.35, dz + 0.35, 0, 1.15);
        F.box("dark", dx - side * 0.6, 1.3, dz + 0.1, 0.45, 0.3, 0.05, 0, -0.2);    // the screen
        F.box("dark", dx - side * 0.6, 1.16, dz + 0.1, 0.12, 0.05, 0.12);
        F.cyl("brass", dx + side * 0.6, 1.17, dz - 0.15, 0.04, 0.06, 0.05, 10);     // the bell
        // the key board on the side wall behind the desk
        const kx = -side * (HX + 0.02);
        F.box("wood", kx, 1.7, dz + 1.0, 0.04, 0.8, 1.2);
        for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) F.box("brass", kx + side * 0.04, 1.95 - r * 0.24, dz + 0.55 + k * 0.22, 0.02, 0.1, 0.02);
        out.clerk = F.wp(dx, 0, dz + 0.9);
      }
    }
    // dining: two rows of tables with four chairs in the middle of the room,
    // between the great room and the desk side
    let placed = 0;
    for (let k = 0; k < 4; k++) for (const tz of [fz - 2.2, fz + 1.4]) {
      const tx = cx - side * (4.4 + k * 2.4);
      if (Math.abs(tx) > HX - 1.0 || !fits(tx - 0.95, tx + 0.95, tz - 0.95, tz + 0.95)) continue;
      placed++;
      F.cyl("wood", tx, 0.74, tz, 0.5, 0.5, 0.05, 16);
      F.cyl("woodDk", tx, 0.37, tz, 0.05, 0.07, 0.72, 8);
      F.cyl("woodDk", tx, 0.02, tz, 0.28, 0.3, 0.04, 12);
      F.solid(tx - 0.5, tx + 0.5, tz - 0.5, tz + 0.5, 0, 0.78);
      for (let c = 0; c < 4; c++) {
        const a = c * Math.PI / 2, cxx = tx + Math.cos(a) * 0.78, czz = tz + Math.sin(a) * 0.78;
        F.box("wood", cxx, 0.45, czz, 0.42, 0.05, 0.42);
        F.box("wood", cxx + Math.cos(a) * 0.19, 0.72, czz + Math.sin(a) * 0.19, Math.abs(Math.sin(a)) > 0.5 ? 0.42 : 0.05, 0.5, Math.abs(Math.sin(a)) > 0.5 ? 0.05 : 0.42);
        for (const lx of [-1, 1]) for (const lz of [-1, 1]) F.box("woodDk", cxx + lx * 0.17, 0.22, czz + lz * 0.17, 0.04, 0.44, 0.04);
        out.seats.push(F.wp(cxx, 0.47, czz));
      }
      F.cyl("glass", tx, 0.86, tz, 0.04, 0.05, 0.18, 8);
    }
    // the bar along the back wall: a counter with a foot rail, stools, the
    // back shelf of bottles, where the dining tables run out
    {
      const bz = HZ - 0.9;
      let x0 = cx - side * 1.0, x1 = cx - side * 7.5;
      if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
      while (x1 - x0 > 2.5 && !fits(x0, x1, bz - 0.9, bz + 0.5)) { if (side > 0) x0 += 0.5; else x1 -= 0.5; }
      if (x1 - x0 > 2.5) {
        const mx = (x0 + x1) / 2, len = x1 - x0;
        F.box("woodDk", mx, 0.55, bz, len, 1.1, 0.6);
        F.box("wood", mx, 1.12, bz - 0.05, len + 0.1, 0.06, 0.75);
        F.box("brass", mx, 0.2, bz - 0.42, len, 0.04, 0.04);
        F.solid(x0, x1, bz - 0.35, bz + 0.35, 0, 1.15);
        F.box("woodDk", mx, 1.6, HZ + 0.15, len, 0.04, 0.3);
        for (let k = 0; k < Math.floor(len / 0.18); k++) F.cyl(k % 3 ? "bottleG" : "bottleA", x0 + 0.1 + k * 0.18, 1.74, HZ + 0.15, 0.035, 0.04, 0.26, 6);
        for (let k = 0; k < Math.floor(len / 0.75); k++) {
          const sx = x0 + 0.4 + k * 0.75;
          F.cyl("woodDk", sx, 0.36, bz - 0.85, 0.03, 0.03, 0.7, 6);
          F.cyl("leather", sx, 0.74, bz - 0.85, 0.2, 0.18, 0.07, 12);
          out.seats.push(F.wp(sx, 0.77, bz - 0.85));
        }
      }
    }
    // the ski rack and a boot bench inside the entrance, on the hearth side
    {
      const rx = side * 3.4, rz = -HZ + 0.5;
      if (fits(rx - 1.2, rx + 1.2, rz - 0.2, rz + 0.9)) {
        F.box("wood", rx, 0.9, rz, 2.4, 0.08, 0.12);
        F.box("wood", rx, 0.1, rz + 0.25, 2.4, 0.06, 0.3);
        for (const k of [-1, 1]) F.box("woodDk", rx + k * 1.15, 0.5, rz + 0.1, 0.08, 1.0, 0.4);
        for (let k = 0; k < 6; k++) {
          const x = rx - 1.0 + k * 0.4, col = "ski" + (k % 3);
          F.box(col, x - 0.05, 0.85, rz + 0.18, 0.07, 1.7, 0.02, 0, -0.12);
          F.box(col, x + 0.05, 0.85, rz + 0.18, 0.07, 1.7, 0.02, 0, -0.12);
        }
        F.solid(rx - 1.2, rx + 1.2, rz - 0.1, rz + 0.45, 0, 1.0);
        const bz = rz + 1.3;
        F.box("wood", rx, 0.45, bz, 1.8, 0.06, 0.4);
        for (const k of [-1, 1]) F.box("woodDk", rx + k * 0.8, 0.22, bz, 0.06, 0.44, 0.36);
        for (let k = 0; k < 3; k++) F.box("dark", rx - 0.6 + k * 0.5, 0.12, bz + 0.05, 0.14, 0.24, 0.32);
      }
    }
    // a warm plank floor over the shell's slab
    F.box("floor", 0, 0.005, 0, HX * 2, 0.01, HZ * 2);
    const mats = {
      rug: L.paint(0x7a2f26), wood: L.paint(0x8c6440), woodDk: L.paint(0x4f3523), sofa: L.paint(0x5b3b2a), cushion: L.paint(0x8a6a4a),
      leather: L.paint(0x6a3a22), brass: L.paint(0x9a7a3a), shade: L.lam("shadeL", 0xf0e0c0, { side: THREE.DoubleSide, emissive: 0x6b5a3a, emissiveIntensity: 0.45 }),
      log: L.wood(0x5e4128), dark: L.paint(0x222326), glass: L.lam("glassC2", 0xcfe0e6, { transparent: true, opacity: 0.4 }),
      ski0: L.paint(0xc22f2f), ski1: L.paint(0x2f5fc2), ski2: L.paint(0xe8e8e8), floor: L.deck(0x8a6a48),
      bottleG: L.lam("bottleG", 0x2f5a3a), bottleA: L.lam("bottleA", 0x8a5a2a),
    };
    out.group = F.finish(mats, { rug: false, floor: false });
    return out;
  }

  // ===================================================================
  //  THE MINE HEAD
  //  A played-out shaft mine: a timber headframe over a cribbed shaft with
  //  its grate and guard rail, two sheave wheels at the top and the cable
  //  running down to the hoist drum in a corrugated hoist house, the ore
  //  bin on its legs, a rail track with an ore car, and the tailings heap.
  // ===================================================================
  function mineHead(o) {
    const L = M();
    const F = new Frame(o.root, o.x, o.y || 0, o.z, o.ry || 0);
    const H = 11;
    // the collar: a concrete pad, timber cribbing round the shaft, the dark
    // shaft itself, a grate of bars, a guard rail with a gap for the cage
    F.box("conc", 0, 0.1, 0, 5.2, 0.2, 5.2);
    for (const s of [-1, 1]) {
      F.box("timber", 0, 0.32, s * 1.15, 2.6, 0.3, 0.3);
      F.box("timber", s * 1.15, 0.32, 0, 0.3, 0.3, 2.0);
    }
    F.box("shaft", 0, 0.21, 0, 2.0, 0.02, 2.0);
    for (let k = 0; k < 7; k++) F.box("iron", -0.9 + k * 0.3, 0.48, 0, 0.05, 0.05, 2.1);
    for (const s of [-1, 1]) F.box("iron", 0, 0.47, s * 0.7, 2.1, 0.04, 0.05);
    F.solid(-1.3, 1.3, -1.3, 1.3, 0, 0.5);
    // ---- the headframe: four legs leaning in, girts and X braces each
    //      face, a deck at the top with the two sheaves, back struts
    const b0 = 1.9, b1 = 0.9;
    const leg = function (sx, sz) { return [[sx * b0, 0.2, sz * b0], [sx * b1, H, sz * b1]]; };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const g = leg(sx, sz);
      F.bar("timber", g[0][0], g[0][1], g[0][2], g[1][0], g[1][1], g[1][2], 0.32);
      F.box("conc", sx * b0, 0.25, sz * b0, 0.7, 0.5, 0.7);
      F.solid(sx * b0 - 0.3, sx * b0 + 0.3, sz * b0 - 0.3, sz * b0 + 0.3, 0, 3);
    }
    const at = function (sx, sz, t) { return [sx * (b0 + (b1 - b0) * t), 0.2 + (H - 0.2) * t, sz * (b0 + (b1 - b0) * t)]; };
    for (const t of [0.25, 0.5, 0.75, 1.0]) {
      for (const s of [-1, 1]) {
        let a = at(-1, s, t), c = at(1, s, t); F.bar("timber", a[0], a[1], a[2], c[0], c[1], c[2], 0.2);
        a = at(s, -1, t); c = at(s, 1, t); F.bar("timber", a[0], a[1], a[2], c[0], c[1], c[2], 0.2);
      }
    }
    for (const seg of [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1.0]]) for (const s of [-1, 1]) {
      let a = at(-1, s, seg[0]), c = at(1, s, seg[1]); F.bar("timberDk", a[0], a[1], a[2], c[0], c[1], c[2], 0.12);
      a = at(s, -1, seg[0]); c = at(s, 1, seg[1]); F.bar("timberDk", a[0], a[1], a[2], c[0], c[1], c[2], 0.12);
    }
    // the deck and its rail, the sheave wheels with spokes on their axle
    F.box("timber", 0, H + 0.1, 0, 2.6, 0.2, 2.6);
    for (const s of [-1, 1]) { F.box("timberDk", 0, H + 0.65, s * 1.25, 2.6, 0.08, 0.08); F.box("timberDk", s * 1.25, H + 0.65, 0, 0.08, 0.08, 2.6); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box("timberDk", sx * 1.25, H + 0.4, sz * 1.25, 0.08, 0.6, 0.08);
    for (const sz of [-0.45, 0.45]) {
      const cy = H + 1.25;
      F.cyl("iron", 0, cy, sz, 0.95, 0.95, 0.1, 22, Math.PI / 2);
      F.cyl("timber", 0, cy, sz, 0.85, 0.85, 0.12, 22, Math.PI / 2);
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI; F.bar("iron", Math.cos(a) * 0.85, cy + Math.sin(a) * 0.85, sz, -Math.cos(a) * 0.85, cy - Math.sin(a) * 0.85, sz, 0.05); }
      F.cyl("iron", 0, cy, sz, 0.14, 0.14, 0.24, 10, Math.PI / 2);
      for (const s of [-1, 1]) F.box("timberDk", s * 0.25, H + 0.65, sz, 0.15, 1.1, 0.15);
    }
    // back struts down to the ground toward the hoist house (+x)
    for (const sz of [-1, 1]) {
      F.bar("timber", b1 + 0.1, H - 0.3, sz * b1, 7.5, 0.2, sz * 1.6, 0.28);
      F.box("conc", 7.5, 0.25, sz * 1.6, 0.7, 0.5, 0.7);
      F.solid(7.2, 7.8, sz * 1.6 - 0.3, sz * 1.6 + 0.3, 0, 1.5);
    }
    // the cage hanging at the collar, its guides, the cables
    F.box("iron", 0, 1.6, 0, 1.3, 2.4, 1.3);
    F.box("shaft", 0, 1.5, -0.66, 1.0, 2.0, 0.02);
    for (const s of [-1, 1]) F.box("timberDk", s * 0.75, H / 2, 0, 0.14, H - 0.4, 0.14);
    F.bar("cable", 0, 2.8, 0.45, 0, H + 1.25 + 0.95, 0.45, 0.03);
    F.bar("cable", 0, 2.8, -0.45, 0, H + 1.25 + 0.95, -0.45, 0.03);
    F.bar("cable", 0.9, H + 1.25, 0.45, 13.2, 1.4, 0.45, 0.03);
    F.bar("cable", 0.9, H + 1.25, -0.45, 13.2, 1.4, -0.45, 0.03);
    // ---- the hoist house: corrugated sheds walls with a big open end facing
    //      the headframe, a pitched roof, the drum and engine inside
    {
      const hx0 = 12, hx1 = 20, hz = 3.2, EH = 3.6, RH = 1.4;
      wallZ(F, "tin", -hz, hz, hx0, 0.1, EH, [{ z0: -1.4, z1: 1.4, y0: 0, y1: 3.0 }], 0);
      wallZ(F, "tin", -hz, hz, hx1, 0.1, EH, [{ z0: -0.6, z1: 0.6, y0: 1.6, y1: 2.4 }], 0);
      wallX(F, "tin", hx0, hx1, -hz, 0.1, EH, [{ x0: 15.5, x1: 16.5, y0: 0, y1: 2.1 }], 0);
      wallX(F, "tin", hx0, hx1, hz, 0.1, EH, [{ x0: 14, x1: 15.2, y0: 1.5, y1: 2.4 }, { x0: 17, x1: 18.2, y0: 1.5, y1: 2.4 }], 0);
      const run = hz + 0.4, len = Math.hypot(run, RH), ang = Math.atan2(RH, run);
      for (const sg of [-1, 1]) F.box("tinRoof", (hx0 + hx1) / 2, EH + RH / 2, sg * run / 2, hx1 - hx0 + 0.6, 0.06, len, 0, sg * ang);
      for (const gx of [hx0, hx1]) { const g = CBZ.airfieldParts.prism([[-hz, 0], [hz, 0], [0, RH]], 0.1); g.rotateY(-Math.PI / 2); g.translate(gx - 0.05, EH, 0); F.put("tin", g); }
      F.box("timberDk", hx0 - 0.05, 3.1, 0, 0.12, 0.15, 3.0);
      F.box("conc", (hx0 + hx1) / 2, 0.05, 0, hx1 - hx0, 0.1, hz * 2);
      F.solid(hx0 - 0.3, hx1 + 0.3, -hz - 0.4, hz + 0.4, EH - 0.1, EH + RH + 0.1);
      // the winding drum on its frame, the engine and flywheel, a brake lever
      F.cyl("ironDk", 14.2, 1.4, -1.0, 0.85, 0.85, 2.0, 20, Math.PI / 2);
      for (const s of [-1, 1]) { F.cyl("iron", 14.2, 1.4, s * 1.05, 1.0, 1.0, 0.1, 20, Math.PI / 2); F.box("timber", 14.2, 0.6, s * 1.25, 0.4, 1.2, 0.3); }
      for (let k = 0; k < 8; k++) F.cyl("cable", 14.2, 1.4, -0.95 + k * 0.25, 0.88, 0.88, 0.04, 20, Math.PI / 2);
      F.solid(13.2, 15.2, -1.4, 1.4, 0, 2.3);
      F.box("ironDk", 17.5, 0.7, -0.6, 2.0, 1.2, 1.0);
      F.cyl("iron", 17.5, 1.2, 0.2, 0.6, 0.6, 0.15, 18, Math.PI / 2);
      F.cyl("ironDk", 18.2, 2.2, -0.6, 0.15, 0.15, 2.8, 8);
      F.bar("iron", 15.8, 0.1, 1.6, 15.6, 1.4, 1.5, 0.05);
      F.solid(16.4, 18.6, -1.2, 0.4, 0, 1.4);
    }
    // ---- the ore bin: a timber hopper on legs with a chute, west of the shaft
    {
      const ox = -8, oz = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { F.box("timber", ox + sx * 1.6, 1.8, oz + sz * 1.6, 0.3, 3.6, 0.3); F.solid(ox + sx * 1.6 - 0.18, ox + sx * 1.6 + 0.18, oz + sz * 1.6 - 0.18, oz + sz * 1.6 + 0.18, 0, 3.6); }
      F.box("timber", ox, 4.6, oz, 3.6, 2.0, 3.6);
      for (let y = 3.7; y < 5.6; y += 0.3) F.box("timberDk", ox, y, oz - 1.82, 3.62, 0.04, 0.04);
      F.box("timberDk", ox, 3.4, oz, 2.0, 0.6, 2.0);
      F.box("timber", ox + 1.2, 2.9, oz, 1.6, 0.1, 0.8, 0, 0, -0.5);
      F.solid(ox - 1.8, ox + 1.8, oz - 1.8, oz + 1.8, 3.5, 5.6);
    }
    // ---- the track from the collar to the bin, an ore car on it
    for (let k = 0; k < 14; k++) F.box("timberDk", -1.5 - k * 0.5, 0.06, 0, 0.18, 0.08, 1.3);
    for (const s of [-1, 1]) F.box("iron", -4.8, 0.13, s * 0.45, 7.0, 0.06, 0.05);
    {
      const cx = -3.6;
      F.box("ironDk", cx, 0.75, 0, 1.4, 0.7, 0.9);
      F.box("ore", cx, 1.08, 0, 1.3, 0.08, 0.8);
      for (let k = 0; k < 5; k++) F.put("ore", (function () { const g = new THREE.DodecahedronGeometry(0.16 + (k % 2) * 0.06, 0); g.translate(cx - 0.45 + k * 0.22, 1.18, (k % 2 ? 0.15 : -0.15)); return g; })());
      for (const sx of [-1, 1]) for (const s of [-1, 1]) F.cyl("ironDk", cx + sx * 0.45, 0.3, s * 0.45, 0.16, 0.16, 0.06, 12, Math.PI / 2);
      F.solid(cx - 0.75, cx + 0.75, -0.5, 0.5, 0, 1.2);
    }
    // ---- the tailings heap behind, pale spoil in a long ridge
    {
      F.put("spoil", tipHeap(6.2, 3.6, 4.5, 31).translate(-6, 0, 9));
      F.solid(-11, -1, 6, 12, 0, 2.4);
    }
    const mats = {
      conc: L.conc(0x9c9285), timber: L.wood(0x7a5d3f), timberDk: L.wood(0x5a4430), iron: L.steel(0x6d6660), ironDk: L.paint(0x3d3733),
      shaft: L.paint(0x0d0c0b), cable: L.paint(0x2a2826), tin: L.corr(0x8f8579), tinRoof: L.corr(0x7c6b5e), ore: L.paint(0x6e6052),
      spoil: L.conc(0xb3a38a),
    };
    const grp = F.finish(mats, {});
    // Bolt the name to the upper front girt, clear of the sheave wheels.
    const girt = at(1, -1, .75);
    return { group: grp, frame: F, sign: F.wp(0, girt[1], girt[2] - .15), hoistDoor: F.wp(11, 0, 0) };
  }

  /* WHAT CARTS TIPPED FOR FORTY YEARS: slag, a mine's spoil. As the top half of a
     ball it was a grey disc from the air and a dome from the ground. It has a long
     crown where the track ran, a straight slope at the angle it came to rest,
     gullies the rain cut, a ragged foot and the dust it shed round it. R: half its
     length, D: how far it spreads across, h: its height; it stands on y = 0.
     userData.tint (r, g, b a corner, to multiply its colour by): ash over the
     crown, rust down the gullies, `dust` at the foot. */
  function tipHeap(R, h, D, seed, dust) {
    const H = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; }, TAU = Math.PI * 2;
    const A = 40, T = [0, 0.16, 0.32, 0.48, 0.63, 0.77, 0.89, 1, 1.3], q = function (i) { return H(seed, i, 0xc1) * TAU; };
    const V = [], C3 = [], P = [], K = [], L = R * 0.42, Q = R * 0.72;      // L: half the crown; Q: how far the slope runs out past its end
    dust = dust || [3.7, 3.05, 2.35];
    for (let j = 0; j < T.length; j++) for (let i = 0; i < A; i++) {
      const a = i / A * TAU, t = T[j], skirt = j === T.length - 1, n = H(i * 3 + j, j * 7, seed) - 0.5;
      const out = 1 + 0.11 * Math.cos(3 * a + q(1)) + 0.08 * Math.cos(5 * a + q(2)) + 0.05 * Math.cos(8 * a + q(3));
      const cut = Math.pow(0.5 + 0.5 * Math.cos(11 * a + q(4) + 2.2 * Math.cos(2 * a + q(5)) + 0.9 * Math.cos(3 * a + q(7))), 3);
      const k = t * (1 + (out - 1) * Math.min(1, t * 1.4)) * (1 + n * 0.05), u = Math.max(-1, Math.min(1, Math.cos(a) * 2.4));
      const y = h * (t <= 0.16 ? 1 - 0.03 * (i % 5) : Math.pow(1 - (t - 0.16) / 0.84, 1.1) * 0.98 + 0.02) * (1 + n * 0.07) - h * 0.13 * cut * Math.sin(Math.PI * Math.min(1, t));
      V.push(u * L + Math.cos(a) * k * Q, skirt ? 0.02 : Math.max(0.02, y * (1 - 0.17 * u)) + (j === T.length - 2 ? 0.1 : 0), Math.sin(a) * k * D);
      const ash = Math.max(0, Math.cos(2 * a + q(6))) * (1 - t) * 2.1 + Math.max(0, n) * 1.3, rust = cut * (0.5 + t) * 1.5, m = skirt ? 1 : Math.max(0, (t - 0.8) / 0.2) * 0.55;
      const c = [0.9 + ash * 0.62 + rust * 0.95, 0.9 + ash * 0.6 + rust * 0.38, 0.9 + ash * 0.58 + rust * 0.1];
      for (let z = 0; z < 3; z++) C3.push(c[z] * (1 - m) + dust[z] * m);
    }
    const tri = function (a, b, c) { for (const i of [a, b, c]) { P.push(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]); K.push(C3[i * 3], C3[i * 3 + 1], C3[i * 3 + 2]); } };
    for (let j = 0; j + 1 < T.length; j++) for (let i = 0; i < A; i++) {
      const a = j * A + i, b = j * A + (i + 1) % A;
      tri(a, b, a + A); tri(b, b + A, a + A);
    }
    const uv = []; for (let i = 0; i < P.length; i += 3) uv.push(P[i] / 3 + P[i + 1] / 5, P[i + 2] / 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals(); g.userData.tint = K;
    return g;
  }

  CBZ.outskirts = CBZ.outskirts || {};
  CBZ.outskirts.Frame = Frame;
  CBZ.outskirts.tipHeap = tipHeap;
  CBZ.outskirts.mats = M;
  CBZ.outskirts.motel = motel;
  CBZ.outskirts.diner = diner;
  CBZ.outskirts.logCabin = logCabin;
  CBZ.outskirts.fireplace = fireplace;
  CBZ.outskirts.barn = barn;
  CBZ.outskirts.farmStand = farmStand;
  CBZ.outskirts.lodgeGround = lodgeGround;
  CBZ.outskirts.mineHead = mineHead;
  CBZ.outskirts._parts = { windowX: windowX, windowZ: windowZ, wallX: wallX, wallZ: wallZ, doorX: doorX, bed: bed };
})();
