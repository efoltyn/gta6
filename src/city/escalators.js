/* ============================================================
   city/escalators.js — MOVING ESCALATORS for big PUBLIC interiors.

   WHY: the owner loves the elevator/escalator READ — a public
   space (airport concourse, a grand bank/office lobby) only feels
   civic when there's a slow, lit, criss-crossing escalator bank
   carrying people between levels. You step on and it CARRIES you;
   stand still and you still rise. That felt, in-world motion is the
   point — not a stat, not a menu.

   CHEAP BY DESIGN (this engine is DRAW-CALL bound, see MEMORY): an
   escalator is NOT moving geometry. It is:
     • ONE inclined ramp mesh wearing a TILING ribbed/diagonal
       "moving steps" canvas texture, animated purely by scrolling
       mat.map.offset.y each frame — reads as moving steps with ZERO
       moving parts.
     • a second thin sloped HANDRAIL band scrolling slightly faster.
     • two side balustrades (one shared glass-ish material), a top +
       bottom landing plate, and entry/exit comb plates.
   All meshes share a single UNIT box geometry + the city's cached
   shared materials (CBZ.cmat) + exactly TWO CanvasTextures (steps,
   rail) shared across every escalator in the world. A full
   criss-cross bank of 4 escalators is only a couple dozen meshes,
   all tiny, no per-frame geometry churn.

   RIDE: the sloped step band is registered as a CBZ.platforms RAMP
   record so groundAt() gives the correct height as you climb (the
   engine ramp interpolates height along Z ONLY — so every escalator
   here is Z-ALIGNED). A CBZ.onUpdate hook then CARRIES the player:
   while their feet sit inside an escalator footprint AABB and near
   its ramp surface, we nudge pos.z along the escalator direction on
   top of their own input, clamped to the footprint so it can never
   shove them through a wall. Applied gently, after movement.

   PLACEMENT (self-contained, deferred until the city exists):
     • the AIRPORT terminal concourse (region biome==='airport').
     • a flagship criss-cross bank in the downtown core.
   Guarded everywhere; only builds once, only in city mode; no-op
   outside it. Touches nothing else.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  // ---- shared building blocks (draw-call bound: ONE geo, cached mats) ----
  const UNIT = new THREE.BoxGeometry(1, 1, 1);
  const cmat = (CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); });

  // colours (all routed through the shared cmat cache → draw-call neutral)
  const STEEL = 0x3a424d, TRIM = 0x9aa2ad, DECK = 0x4b525c, COMB = 0xb8a23a;
  const CLAD = 0xb4bac0, CLAD_D = 0x8c939a, SKIRT = 0x6d747c, PLATE = 0x9da3a8;
  // the newel's handrail drum: a cylinder lying along X (shared, like UNIT)
  const DRUM = new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 1, false, -Math.PI / 2, Math.PI);   // the +z half: the turn
  DRUM.rotateZ(Math.PI / 2);
  // balustrade glass: THE glass (world/materials.js) when present
  let GLASS_MAT = null;
  function glassMat() {
    if (GLASS_MAT) return GLASS_MAT;
    GLASS_MAT = CBZ.glass ? CBZ.glass({ opacity: 0.32, side: THREE.DoubleSide })
      : new THREE.MeshLambertMaterial({ color: 0xbfd8dc, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
    return GLASS_MAT;
  }

  function box(parent, x, y, z, w, h, d, hex, o) {
    o = o || {};
    const m = new THREE.Mesh(UNIT, o.mat || cmat(hex, o.emissive ? { emissive: o.emissive, ei: o.ei || 0.6 } : null));
    m.scale.set(Math.max(1e-3, w), Math.max(1e-3, h), Math.max(1e-3, d));
    m.position.set(x, y, z);
    m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false;
    if (o.rotX) m.rotation.x = o.rotX;
    m.matrixAutoUpdate = false; m.updateMatrix();
    parent.add(m);
    return m;
  }

  // ONE MESH PER MATERIAL. The balustrades, cladding, landings and newels are
  // ~50 static unit boxes a lane; drawn one by one that is 4x the old bank's
  // calls. Every static box of a lane is baked into one geometry per material
  // (the scrolling step band and handrails, which animate their texture, and
  // the newel drums stay live).
  function mergeStatic(grp) {
    const U = THREE.BufferGeometryUtils;
    if (!U || !U.mergeBufferGeometries) return;
    const by = new Map();
    for (const m of grp.children.slice()) {
      if (!m.isMesh || m.geometry !== UNIT || (m.userData && m.userData.scroll != null)) continue;
      m.updateMatrix();
      let e = by.get(m.material.uuid);
      if (!e) { e = { mat: m.material, list: [] }; by.set(m.material.uuid, e); }
      e.list.push(m);
    }
    by.forEach(function (e) {
      if (e.list.length < 2) return;
      const geos = e.list.map(function (m) { const g = UNIT.clone(); g.applyMatrix4(m.matrix); return g; });
      const merged = U.mergeBufferGeometries(geos, false);
      geos.forEach(function (g) { g.dispose(); });
      if (!merged) return;
      const mm = new THREE.Mesh(merged, e.mat);
      mm.receiveShadow = true; mm.matrixAutoUpdate = false; mm.updateMatrix();
      e.list.forEach(function (m) { grp.remove(m); });
      grp.add(mm);
    });
  }

  // ---- the TWO shared scrolling textures (built once, reused everywhere) --
  let STEP_TEX = null, RAIL_TEX = null, STEP_MAT = null, RAIL_MAT = null;
  function buildTextures() {
    if (STEP_TEX) return;
    // STEP BAND: horizontal cleat ribs (the classic escalator tread look) on a
    // dark metal field, with a bright nose line per step. Tiles vertically.
    {
      const c = document.createElement("canvas"); c.width = 64; c.height = 64;
      const x = c.getContext("2d");
      x.fillStyle = "#2b323b"; x.fillRect(0, 0, 64, 64);
      // four treads in the tile
      for (let i = 0; i < 4; i++) {
        const y = i * 16;
        // tread face (slightly lighter), thin grooves, bright leading nose
        x.fillStyle = "#39414c"; x.fillRect(0, y + 2, 64, 12);
        x.fillStyle = "#222831";
        for (let gx = 2; gx < 64; gx += 4) x.fillRect(gx, y + 3, 1, 10); // vertical cleats
        x.fillStyle = "#c9cdd3"; x.fillRect(0, y, 64, 2);                 // bright nose line
        x.fillStyle = "#171b21"; x.fillRect(0, y + 14, 64, 2);           // shadow riser
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipMapLinearFilter;
      STEP_TEX = t;
      STEP_MAT = new THREE.MeshLambertMaterial({ map: t });
      STEP_MAT._shared = true; // never dispose
    }
    // HANDRAIL: a dark rubber band with periodic light flecks so motion reads.
    {
      const c = document.createElement("canvas"); c.width = 32; c.height = 32;
      const x = c.getContext("2d");
      x.fillStyle = "#15181d"; x.fillRect(0, 0, 32, 32);
      x.fillStyle = "#2a2f37";
      for (let i = 0; i < 4; i++) x.fillRect(0, i * 8 + 3, 32, 2);
      x.fillStyle = "#454b55"; for (let i = 0; i < 4; i++) x.fillRect(0, i * 8, 32, 1);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      RAIL_TEX = t;
      RAIL_MAT = new THREE.MeshLambertMaterial({ map: t });
      RAIL_MAT._shared = true;
    }
  }

  // every built escalator's ride record (footprint AABB + ramp + direction)
  const escalators = [];

  // -------------------------------------------------------------------------
  // makeEscalator: build ONE Z-aligned escalator.
  //   cx, cz   — centre of the run (world space)
  //   run      — horizontal Z length (positive)
  //   width    — X width of the step band
  //   y0       — floor height at the LOW landing
  //   riseY    — vertical rise to the HIGH landing
  //   up       — true: travels toward +Z-high (carry pushes you UP the slope);
  //              false: a DOWN escalator (carry pushes you down the slope).
  //   dirZ     — +1 or -1: which Z end is HIGH (the high landing is at cz+dirZ*run/2)
  //   root     — parent group to add meshes to
  // returns { group, footprint:{minX,maxX,minZ,maxZ}, ramp }
  // -------------------------------------------------------------------------
  function makeEscalator(opts) {
    buildTextures();
    const root = opts.root, cx = opts.cx, cz = opts.cz;
    const run = Math.max(2, opts.run), width = opts.width || 2.0;
    const y0 = opts.y0 || 0, riseY = Math.max(0.5, opts.riseY || 4.0);
    const dirZ = (opts.dirZ < 0 ? -1 : 1);
    const up = opts.up !== false; // carry direction along the slope

    const grp = new THREE.Group();
    grp.matrixAutoUpdate = false;
    root.add(grp);

    const zLow = cz - dirZ * run / 2;     // Z of the LOW landing
    const zHigh = cz + dirZ * run / 2;    // Z of the HIGH landing
    const yLow = y0, yHigh = y0 + riseY;
    const slope = riseY / run;            // rise per Z
    const slopeAng = Math.atan2(riseY, run);
    const minX = cx - width / 2 - 0.18, maxX = cx + width / 2 + 0.18;
    const minZ = Math.min(zLow, zHigh), maxZ = Math.max(zLow, zHigh);

    // ---- STEP BAND: one inclined plate down the middle of the run ----------
    {
      const len = Math.hypot(run, riseY) + 0.06;
      const m = new THREE.Mesh(UNIT, STEP_MAT);
      m.scale.set(width, 0.16, len);
      m.position.set(cx, (yLow + yHigh) / 2 + 0.02, (zLow + zHigh) / 2);
      m.rotation.x = -dirZ * slopeAng; // tilt so the plate follows the slope
      m.receiveShadow = true;
      m.matrixAutoUpdate = false; m.updateMatrix();
      grp.add(m);
      // remember the scroll direction so the texture appears to move with travel
      m.userData.scroll = (up ? 1 : -1) * dirZ;
      grp.userData.stepMesh = m;
    }

    // ---- THE TRUSS, CLAD: an escalator is a steel truss under the steps,
    // and from the floor you see its stainless side cladding as a long
    // parallelogram from landing to landing, with the soffit under it. (The
    // old band was a 16 cm plate floating on nothing.)
    const len = Math.hypot(run, riseY);
    const midY = (yLow + yHigh) / 2, midZ = (zLow + zHigh) / 2, tilt = -dirZ * slopeAng;
    const TD = 1.05;                          // truss depth, measured square to the slope
    const offY = -Math.cos(slopeAng) * (TD / 2 + 0.06), offZ = dirZ * Math.sin(slopeAng) * (TD / 2 + 0.06);
    for (const sx of [-1, 1]) {
      box(grp, cx + sx * (width / 2 + 0.16), midY + offY, midZ + offZ, 0.02, TD, len, CLAD, { rotX: tilt, receive: false });
      // the cladding's panel joints, every 1.2 m along the run
      const nj = Math.max(1, Math.floor(len / 1.2));
      for (let j = 1; j < nj; j++) {
        const t = j / nj - 0.5;
        box(grp, cx + sx * (width / 2 + 0.172), midY + offY + t * riseY, midZ + offZ + t * (zHigh - zLow), 0.004, TD, 0.01, CLAD_D, { rotX: tilt, receive: false });
      }
    }
    box(grp, cx, midY + offY * 2 + 0.03, midZ + offZ * 2, width + 0.34, 0.02, len, CLAD_D, { rotX: tilt, receive: false });   // soffit

    // ---- BALUSTRADES: the skirt panel beside the steps, the inner and
    // outer decking, the GLASS, and the moving handrail on its guide ----------
    const len2 = len + 0.1;
    const rails = [];
    // a balustrade run (slope or flat newel), drawn from its centre/length/tilt
    const balustrade = function (bx, sx, y, z, L, rx) {
      box(grp, bx - sx * 0.05, y + 0.12, z, 0.02, 0.2, L, SKIRT, { rotX: rx, receive: false });          // skirt panel
      box(grp, bx, y + 0.22, z, 0.14, 0.03, L, CLAD, { rotX: rx });                                       // inner decking
      box(grp, bx + sx * 0.06, y + 0.12, z, 0.06, 0.24, L, CLAD, { rotX: rx, receive: false });          // outer decking
      if (CBZ.addBreakableGlass && Math.abs(rx) < 0.01) {
        CBZ.addBreakableGlass(grp, {
          world: true, x: bx, y: y + 0.64, z: z, w: 0.03, h: 0.82, d: L,
          solid: false, view: true, maxBayW: 2.2,
        });
      } else if (CBZ.addBreakableGlass) {
        // Sloped escalator balustrade glass: subdivide along the run into real
        // breakable glass segments so bullets/blasts shatter escalator panels!
        const nP = Math.max(2, Math.round(L / 1.8));
        const segL = L / nP;
        const cR = Math.cos(rx), sR = Math.sin(rx);
        for (let pi = 0; pi < nP; pi++) {
          const off = (pi + 0.5) * segL - L * 0.5;
          CBZ.addBreakableGlass(grp, {
            world: true, x: bx, y: y + 0.64 - off * sR, z: z + off * cR,
            w: 0.03, h: 0.82, d: segL - 0.02, localRx: rx, solid: false, view: true,
          });
        }
      } else {
        box(grp, bx, y + 0.64, z, 0.016, 0.82, L, 0, { rotX: rx, receive: false, mat: glassMat() });        // glass
      }
      box(grp, bx, y + 1.06, z, 0.05, 0.03, L, TRIM, { rotX: rx });                                        // handrail guide
    };
    for (const sx of [-1, 1]) {
      const bx = cx + sx * (width / 2 + 0.07);
      balustrade(bx, sx, midY, midZ, len2, tilt);
      // FLAT NEWEL RUNS at both landings: a real escalator's balustrade goes
      // level for a metre before the handrail turns round its drum
      balustrade(bx, sx, yLow, zLow - dirZ * 0.55, 1.1, 0);
      balustrade(bx, sx, yHigh, zHigh + dirZ * 0.55, 1.1, 0);
      // moving HANDRAIL — the black rubber C-section riding the guide
      const r = new THREE.Mesh(UNIT, RAIL_MAT);
      r.scale.set(0.09, 0.05, len2);
      r.position.set(bx, midY + 1.1, midZ);
      r.rotation.x = tilt;
      r.matrixAutoUpdate = false; r.updateMatrix();
      grp.add(r);
      r.userData.scroll = (up ? 1 : -1) * dirZ;
      rails.push(r);
      for (const e of [-1, 1]) {
        const yE = e < 0 ? yLow : yHigh, zE = e < 0 ? zLow - dirZ * 0.55 : zHigh + dirZ * 0.55;
        box(grp, bx, yE + 1.1, zE, 0.09, 0.05, 1.1, 0x15181d);                                           // flat handrail
        // the NEWEL DRUM the handrail turns round, at the run's far end
        const dz = zE + (e < 0 ? -dirZ : dirZ) * 0.55;
        const drum = new THREE.Mesh(DRUM, cmat(0x15181d));
        drum.scale.set(0.09, 0.3, 0.3);
        drum.rotation.y = (e < 0 ? -dirZ : dirZ) > 0 ? 0 : Math.PI;
        drum.position.set(bx, yE + 0.97, dz);
        drum.matrixAutoUpdate = false; drum.updateMatrix();
        grp.add(drum);
        box(grp, bx, yE + 0.5, dz, 0.14, 0.95, 0.08, CLAD, {});                                          // newel end cladding
      }
    }
    grp.userData.rails = rails;

    // ---- LANDING PLATES + COMB PLATES at both ends -------------------------
    // a landing is a FLOOR PLATE: a chequered access cover with its frame,
    // the yellow-lit comb where the steps disappear, and the yellow edge
    const landD = 1.6;
    for (const e of [-1, 1]) {
      const yE = e < 0 ? yLow : yHigh, zE = e < 0 ? zLow : zHigh, out = e < 0 ? -dirZ : dirZ;
      box(grp, cx, yE + 0.04, zE + out * (landD / 2 - 0.1), width + 0.5, 0.16, landD, DECK);
      box(grp, cx, yE + 0.125, zE + out * (landD / 2 - 0.1), width + 0.1, 0.01, landD - 0.3, PLATE);      // the floor plate
      for (let k = 0; k < 5; k++) box(grp, cx, yE + 0.132, zE + out * (0.35 + k * 0.24), width + 0.08, 0.004, 0.02, CLAD_D);   // its ribs
      box(grp, cx, yE + 0.10, zE + out * 0.06, width + 0.2, 0.05, 0.16, COMB, { emissive: 0x6a5d12, ei: 0.4 });   // comb
      for (let k = 0; k < 14; k++) box(grp, cx - width / 2 + (k + 0.5) * width / 14, yE + 0.128, zE - out * 0.02, 0.02, 0.01, 0.08, COMB);   // comb teeth
    }

    mergeStatic(grp);

    // ---- RIDE: register the sloped surface as a CBZ.platforms RAMP ---------
    // groundAt interpolates top = y0 + t*(y1-y0), t along (z-z0)/(z1-z0).
    // Now a CBZ.stairs flight: the same record, plus an AI link (either lane
    // is walkable both ways; the carry below is only the player's bonus), plus
    // the solid truss UNDER the band so nobody walks through the space under
    // it. The balustrades are walls to a rider (stepped bands along each side,
    // each topped 1.1 m over the band) — the old ride had none, so a rider
    // stepped off the side of a 4.6 m run and fell.
    let ramp = null;
    if (CBZ.stairs) {
      const f = CBZ.stairs.flight({
        bottom: { x: cx, y: yLow + 0.16, z: zLow }, top: { x: cx, y: yHigh + 0.16, z: zHigh },
        width: width, overlap: 0.2, underside: true, kind: "escalator", owner: grp,
      });
      ramp = f && f.plat;
      const SEG = 1.0, nSeg = Math.max(1, Math.ceil(run / SEG));
      for (const sx of [-1, 1]) {
        const bx = cx + sx * (width / 2 + 0.07);
        for (let i = 0; i < nSeg; i++) {
          const za = zLow + dirZ * run * i / nSeg, zb = zLow + dirZ * run * (i + 1) / nSeg;
          const ya = yLow + riseY * i / nSeg, yb = yLow + riseY * (i + 1) / nSeg;
          const c = { minX: bx - 0.05, maxX: bx + 0.05, minZ: Math.min(za, zb), maxZ: Math.max(za, zb),
                      y0: ya - 0.2, y1: yb + 1.3 };
          CBZ.colliders.push(c);
          if (f && f.cols) f.cols.push(c);
        }
      }
    }

    // ride direction in +Z: positive means "standing still carries you toward +Z"
    // up-escalator carries toward the HIGH end (dirZ); down toward the LOW end.
    const carryZ = (up ? dirZ : -dirZ);

    const rec = {
      group: grp,
      footprint: { minX, maxX, minZ, maxZ },
      ramp,
      carryZ,                  // sign of Z carry
      yLow, yHigh, slope, zLow, zHigh, dirZ, up,
      width,
    };
    escalators.push(rec);
    return rec;
  }

  // a criss-cross PAIR: one UP and one DOWN side by side (classic mall read).
  // bankX/bankZ = centre between the two lanes; gap = lane separation in X.
  function makeBank(opts) {
    const root = opts.root, bankX = opts.bankX, bankZ = opts.bankZ;
    const run = opts.run || 9, riseY = opts.riseY || 4.6, y0 = opts.y0 || 0;
    const width = opts.width || 1.9, gap = opts.gap || (width + 1.0);
    const dirZ = (opts.dirZ < 0 ? -1 : 1);
    // UP lane carries you toward the HIGH (dirZ) end; DOWN lane the other way.
    const a = makeEscalator({ root, cx: bankX - gap / 2, cz: bankZ, run, width, y0, riseY, dirZ, up: true });
    const b = makeEscalator({ root, cx: bankX + gap / 2, cz: bankZ, run, width, y0, riseY, dirZ, up: false });
    // THE TOP. Standalone outdoor banks build a railed upper deck; banks landing
    // on a real interior mezzanine (opts.openTop, e.g. Halloran Terminal) flush
    // straight onto the existing slab without blocking the exit with a rail cage.
    const zHigh = bankZ + dirZ * run / 2, top = y0 + riseY + 0.16;
    const x0 = bankX - gap / 2 - width / 2 - 0.35, x1 = bankX + gap / 2 + width / 2 + 0.35;
    if (opts.openTop) {
      // Short flush threshold bridge connecting both escalator heads to the mezzanine slab
      const DD = 0.85;
      const zA = Math.min(zHigh, zHigh + dirZ * DD), zB = Math.max(zHigh, zHigh + dirZ * DD);
      const deck = new THREE.Group(); deck.matrixAutoUpdate = false; root.add(deck);
      box(deck, (x0 + x1) / 2, top - 0.14, (zA + zB) / 2, x1 - x0, 0.24, zB - zA, DECK);
      CBZ.platforms.push({ minX: x0, maxX: x1, minZ: zA, maxZ: zB, top: top });
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    } else {
      const DD = 3.2;
      const zA = Math.min(zHigh, zHigh + dirZ * DD), zB = Math.max(zHigh, zHigh + dirZ * DD);
      const deck = new THREE.Group(); deck.matrixAutoUpdate = false; root.add(deck);
      box(deck, (x0 + x1) / 2, top - 0.15, (zA + zB) / 2, x1 - x0, 0.3, zB - zA, DECK);
      CBZ.platforms.push({ minX: x0, maxX: x1, minZ: zA, maxZ: zB, top: top });
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
      const zFar = zHigh + dirZ * DD;
      const rail = function (ax, az, bx2, bz2) {
        const mx = (ax + bx2) / 2, mz = (az + bz2) / 2, lx = Math.abs(bx2 - ax), lz = Math.abs(bz2 - az);
        box(deck, mx, top + 1.05, mz, Math.max(0.08, lx), 0.08, Math.max(0.08, lz), TRIM);
        box(deck, mx, top + 0.52, mz, Math.max(0.03, lx), 1.0, Math.max(0.03, lz), STEEL, { receive: false });
        CBZ.colliders.push({ minX: Math.min(ax, bx2) - 0.06, maxX: Math.max(ax, bx2) + 0.06,
                             minZ: Math.min(az, bz2) - 0.06, maxZ: Math.max(az, bz2) + 0.06,
                             y0: top - 0.3, y1: top + 1.1 });
      };
      rail(x0, zFar, x1, zFar);                         // far edge
      rail(x0, zHigh, x0, zFar);                        // both sides
      rail(x1, zHigh, x1, zFar);
      // the head edge between the two lanes (their balustrades sit at +-w/2+0.07)
      rail(bankX - gap / 2 + width / 2 + 0.07, zHigh, bankX + gap / 2 - width / 2 - 0.07, zHigh);
      rail(x0, zHigh, bankX - gap / 2 - width / 2 - 0.07, zHigh);
      rail(bankX + gap / 2 + width / 2 + 0.07, zHigh, x1, zHigh);
    }
    return [a, b];
  }

  // -------------------------------------------------------------------------
  // PLACEMENT — deferred until the city exists, runs once, city mode only.
  // -------------------------------------------------------------------------
  let built = false;
  function placeAll(A) {
    if (built) return;
    if (!A || !A.root) return;
    built = true;
    const root = A.root;

    try {
      // ---- AIRPORT TERMINAL: the bank between the check-in hall and the
      // gate floor. The terminal (city/airport_kit.js) publishes where it
      // goes and how high the gate floor is, so the bank lands ON the floor
      // it serves instead of a literal spot guessed from the region.
      const esc = A.airportTerminal && A.airportTerminal.escalator;
      if (esc) {
        makeBank({
          root, bankX: esc.x, bankZ: esc.z, run: esc.run, riseY: esc.riseY,
          y0: 0, width: esc.width, dirZ: esc.dirZ, openTop: esc.openTop !== false,
        });
      }

      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    } catch (e) {
      if (window.console) console.error("[escalators] placement", e);
    }
  }

  // -------------------------------------------------------------------------
  // PER-FRAME: scroll the textures (always, cheap) + CARRY the player.
  // -------------------------------------------------------------------------
  const STEP_SCROLL = 0.85;   // texture units / sec (reads as ~step speed)
  const RAIL_SCROLL = 1.05;   // handrail slightly faster (real escalators do)
  const CARRY_SPEED = 1.5;    // world m/s along the slope the player is carried

  CBZ.onUpdate(36.7, function (dt) {
    if (!g || g.mode !== "city") return;
    if (!built) {
      const A = CBZ.city && CBZ.city.arena;
      if (A && A.root && A.regions) placeAll(A);
      if (!built) return;
    }
    if (!escalators.length) return;
    if (dt > 0.1) dt = 0.1; // clamp huge frames so carry/scroll never jumps

    // scroll the shared textures ONCE (all step bands share STEP_TEX). The two
    // lanes of a criss-cross travel opposite ways, but a single shared texture
    // can only scroll one way — so we drive each MESH's apparent direction by
    // flipping its UV via repeat sign is not possible on a shared map; instead
    // we keep ONE forward-scrolling map and rely on the per-lane geometry tilt
    // + carry direction to read correctly (both lanes' steps visibly move,
    // which is the goal). This keeps us at exactly 2 textures total.
    if (STEP_TEX) { STEP_TEX.offset.y = (STEP_TEX.offset.y - STEP_SCROLL * dt) % 1; }
    if (RAIL_TEX) { RAIL_TEX.offset.y = (RAIL_TEX.offset.y - RAIL_SCROLL * dt) % 1; }

    const P = CBZ.player;
    if (!P || P.dead || P.driving || !P.pos) return;
    const px = P.pos.x, pz = P.pos.z, py = P.pos.y;

    for (let i = 0; i < escalators.length; i++) {
      const e = escalators[i], fp = e.footprint;
      if (px < fp.minX || px > fp.maxX || pz < fp.minZ || pz > fp.maxZ) continue;
      // are the player's feet near the ramp surface? (within ~1.0m above it)
      let t = (pz - e.zLow) / (e.zHigh - e.zLow);
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const surfY = e.yLow + t * (e.yHigh - e.yLow) + 0.16;
      if (py < surfY - 0.6 || py > surfY + 1.6) continue;

      // CARRY: nudge along Z, on top of the player's own movement. Apply after
      // movement, gently. Clamp the result so it can never push the player out
      // through the footprint ends (and thus never through a wall behind them).
      const carry = e.carryZ * CARRY_SPEED * dt;
      let nz = pz + carry;
      // keep inside the run band (let them step OFF at the landings, but don't
      // shove them past the footprint edge)
      const lo = fp.minZ + 0.05, hi = fp.maxZ - 0.05;
      if (nz < lo) nz = lo; else if (nz > hi) nz = hi;
      P.pos.z = nz;
      // re-seat to the ramp height so the carry never sinks/floats the player
      // (groundAt resolves this too, but seat it here for a clean feel)
      let nt = (P.pos.z - e.zLow) / (e.zHigh - e.zLow);
      if (nt < 0) nt = 0; else if (nt > 1) nt = 1;
      const ny = e.yLow + nt * (e.yHigh - e.yLow) + 0.16;
      if (P.pos.y < ny) P.pos.y = ny;
      break; // only one escalator can carry you at a time
    }
  });

  // PUBLIC: built escalators (minimap markers / missions could target them)
  CBZ.cityEscalators = function () { return escalators; };
  if (CBZ.streamBus) CBZ.streamBus(escalators, "escalators");     // (a freed district's go with it)
  // the lab turntable builds one bank on the floor (the asset kit); nothing in the game calls it
  CBZ.escalatorBank = makeBank;
  CBZ.makeEscalator = makeEscalator;   // exposed for future hand-placement
  CBZ.makeEscalatorBank = makeBank;
})();
