/* ============================================================
   city/furniture.js — THE ONE FURNITURE VOCABULARY (CBZ.furnish).

   OWNER DOCTRINE / BLOCK LAW: "every feature I came up with was built as an
   add-on with all new code when really it just needed to reuse other shit and
   draw some new shit." Today EVERY interior author hand-rolls its own desk,
   chair, bed and sofa out of raw boxes — buildings.js's roomKit sets,
   interior_programs.js's deskfarm/meeting/lobby, exec_office.js, casino.js,
   villagekit.js, world/lounge.js, world/cafeteria.js — and then each one
   SEPARATELY remembers (or forgets) to register a city/propuse.js anchor so
   the piece is actually sittable. A seat anchor floating off its mesh, or a
   chair with no anchor at all, is the bug this file exists to delete.

   THIS BLOCK REPLACES CODE THE CALLER WRITES ANYWAY. The 5-8 `addBox`/`lbox`
   lines plus the `if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(...)` line
   collapse into ONE call that draws the piece AND registers its purpose:

       // before
       b.lbox(cx, Y + 0.45, cz, 0.45, 0.9, 0.45, 0x2a2f37, { cast: false });
       if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(b.ox + cx, Y, b.oz + cz, face, "chair", null);
       // after
       CBZ.furnish.chair(cx, Y, cz, face, { box: b.lbox, ox: b.ox, oz: b.oz });

   DEGRADE-SAFE (BLOCK LAW #2): when CBZ.CONFIG.FURNISH_KIT is false this file
   never defines CBZ.furnish at all, so the universal caller idiom
       CBZ.furnish ? CBZ.furnish.desk(x, y, z, yaw, o) : <the old inline boxes>
   is always a valid, always-safe fallback. Nothing here is required; every
   optional dependency (propuse, hash01, addBox, markCollidersDirty) is
   feature-detected.

   ------------------------------------------------------------------
   API — every piece is  fn(x, y, z, yaw, opts) -> {w, d, h, seats, top}

     x, z   centre of the piece's FOOTPRINT, in the HOST's coordinate space
            (world coords for the default CBZ.addBox path; building-LOCAL
            coords when the caller passes a buildings.js `lbox` as opts.box).
     y      the FLOOR level the piece stands on. Everything is authored
            bottom-up from it, so `y` is also the sitter's feet plane.
     yaw    the direction the piece's FRONT faces, repo convention:
            forward = (sin yaw, cos yaw). For a DESK/bossDesk that is the
            direction the seated worker LOOKS (out across the worktop); for a
            BED it is the direction from the mattress centre toward the PILLOW.

     opts.box    optional host draw fn (x,y,z,w,h,d,color,o) -> mesh|truthy.
                 Lets a batch-safe host own the drawing — buildings.js `b.lbox`
                 and interior_programs.js's `h.b.lbox` satisfy this natively.
                 DEFAULT: CBZ.addBox.
     opts.ox/oz  host origin (building world position) — REQUIRED whenever
                 opts.box draws in host-local coords, because propuse anchors
                 are always WORLD. Default 0. (opts.oy for a lifted host y.)
     opts.lot    lot record passed straight through to the propuse anchors.
     opts.solid  colliders. EVERY piece is solid unless this is explicitly
                 false, on the default path and on a host's `box` alike: the
                 collider rides the draw call as {solid, y0, y1} (the contract
                 buildings.js lbox, fitout.js kitBox and every venue box
                 honour), so the host ledgers and tears it down with its own.
                 (It used to be "host path: nothing solid unless solid:true",
                 and that is why you walked through every fit-out couch.)

   SOLID THAT FITS THE MESH. A piece's colliders are the SHAPE of the piece,
   not one box round it: a sofa is a seat, a back and two arms; a chair is
   a seat and a back. Every collider stands on the floor (band [0, top]) and
   is stamped noStep: FURNITURE IS NOT A STAIR. Walking into a sofa stops you
   at the seat (physics.js collide measures a noStep box from the real feet,
   not the 0.42 m step line), and a top is ground only once your feet are on
   it: you jumped or vaulted up. It used to be a kerb you strolled onto, and
   that was the owner's "walk up to a couch and the game glitches up and
   down". A seat's collider top is its cushion less SEAT_GIVE (3 cm of
   padding under a standing foot). Every host `box` copies oo.noStep onto
   the record it makes, the same as y0/y1/noBreach.
     opts.tone   palette variant: "warm" | "cool" | "exec" | "clinic" | "auto"
                 ("auto" = deterministic per-position pick via CBZ.hash01).

     Returned  { w, d, h, seats, top, parts }
       w   extent along the piece's own LATERAL axis
       d   extent along the piece's own FORWARD axis
       h   overall height above `y`
       top world/host Y of the USABLE surface (cushion, mattress, worktop…)
       seats [{x, y, z, face, yaw, kind, cushion, rec}] — WORLD coords, ready
             to hand straight to CBZ.interiorStaff (it reads x/y/z/yaw).
       parts every mesh this call drew, sub-pieces included — hand it straight
             to CBZ.pushables.add({parts, seat}) and the bench you just drew is
             a bench somebody can SHOVE, with its seat anchor riding along.

   PROPORTIONS ARE REAL METRES and are the contract with the character rig:
     chair seat 0.45 · stool 0.68 · sofa cushion 0.40 (back 0.85) ·
     armchair cushion 0.42 · bed mattress top 0.55 · desk/table worktop 0.74 ·
     coffee table top 0.40 · counter 0.92 · boss "throne" cushion 0.50 ·
     deckchair seat 0.38 · lounger deck 0.34. Every one of these is also the
     number city/propuse.js's SEAT_H holds for the same kind string, so the
     drawn box and the pose solved against it can never disagree.

   TWO FLAGS, not one. FURNISH_KIT is the existence switch (above). FURNISH_
   DETAIL is the RICHNESS switch: with it off every piece still draws its
   structure and its cushion/mattress/worktop at the IDENTICAL heights (so the
   audit, the rig and every caller are untouched) and simply skips the
   second-order boxes — cushion seams, arm pads, duvet folds, bed rails,
   drawer faces, apron shadows, leg stretchers. That is the one-line revert if
   the box count ever costs a frame; it is NOT a behaviour change.

   HARD INVARIANT (the ratchet, BLOCK LAW #5): a seat anchor's y is the FLOOR
   the sitter's feet rest on and `geom.cushion` is the cushion height ABOVE
   that floor — entities/character.js's CHAIR-SIT V2 solve reads exactly that
   pair to land the butt on the cushion and the soles on the floor. Every
   registration in this file is checked against the ACTUAL drawn cushion box
   (its centre + half-height, taken from the numbers handed to the draw call),
   and CBZ.furnishAudit().mismatched counts any disagreement > 2cm. It must be
   0, forever. Copy of the CBZ.treeAudit() shape (world/treeaudit.js).

   DRAW-CALL DISCIPLINE: every box is an opaque cast:false mesh with no
   userData, and the palette REUSES the existing furnisher colour buckets
   (interior_programs.js's P + buildings.js's roomKit sets) rather than minting
   new ones — so core/batch.js folds a whole furnished floor into the buckets
   it already merges, at ≈0 extra draw calls. DETERMINISM: no Math.random
   anywhere; the only variation is CBZ.hash01(x, z, salt) under tone "auto".

   TWO CAVEATS worth knowing before you adopt:
     • CBZ.addBox parents into `CBZ.prisonRoot || CBZ.scene` (captured at
       world/materials.js parse time), so CITY builders should pass opts.box
       (their own lbox) — that is both the batch-safe path and the only one
       whose geometry is torn down with the city.
     • buildings.js's roomKit `k.put` is NOT a drop-in opts.box: its 8th
       argument is a clearFloorPoint PAD, not an options object. Pass the raw
       `b.lbox` (plus ox/oz, and pre-add the floor lift Y yourself), or wrap:
       box: function (lx, ly, lz, w, h, d, c) { return k.put(lx, ly - Y, lz, w, h, d, c); }

   Revert: CBZ.CONFIG.FURNISH_KIT = false (CBZ.furnish disappears; every
   caller's `CBZ.furnish ? … : …` fallback takes over unchanged).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  CBZ.CONFIG = CBZ.CONFIG || {};
  // FURNISH_KIT (BLOCK LAW: "a block must REPLACE code the caller writes
  // anyway"). On → CBZ.furnish exists: one call draws a piece of furniture AND
  // registers its city/propuse.js seat/bed anchor, so no interior author
  // hand-rolls boxes or hand-registers anchors again. Flip false (or
  // ?cfg_FURNISH_KIT=0) and CBZ.furnish is never defined, so every call site's
  // `CBZ.furnish ? … : <old inline boxes>` guard falls back to the exact prior
  // behaviour — a true one-line revert.
  if (CBZ.CONFIG.FURNISH_KIT == null) CBZ.CONFIG.FURNISH_KIT = true;
  // FURNISH_DETAIL — the SECOND-ORDER boxes only: per-seat cushion seams, arm
  // pads, duvet folds, side rails, drawer faces, apron shadows. Every piece
  // still draws its structural boxes (and the EXACT same cushion/mattress/
  // worktop heights, so the audit and the rig are untouched) when this is off,
  // which is the one-line revert if the added box count ever costs a frame.
  // Read at CALL time, never captured, so ?cfg_FURNISH_DETAIL=0 works on a
  // world rebuild without a reload.
  if (CBZ.CONFIG.FURNISH_DETAIL == null) CBZ.CONFIG.FURNISH_DETAIL = true;
  function det() { return CBZ.CONFIG.FURNISH_DETAIL !== false; }

  const HALF_PI = Math.PI / 2;
  const EPS_CUSHION = 0.02;          // 2cm — the audit's mismatch tolerance
  // Minimum AIR between a display's rear face and its bezel. The old screen
  // boxes touched or intersected the bezel by 0-10mm, which depth-fought after
  // batching. Physical separation survives every material/batch path.
  const SCREEN_GAP = 0.025;

  // ---- THE PALETTE — existing colour buckets ONLY (interior_programs.js's P
  // and buildings.js's roomKit furniture sets). Minting a new hex here would
  // mint a new batch bucket for nothing. ------------------------------------
  const P = {
    frame:   0x4a4036,   // bed frame / warm dark wood      (buildings.js setBedroom)
    wood:    0x6b4a2a,   // table / bench wood              (buildings.js setLiving)
    darkwood:0x3a2b1e,   // meeting table, exec surfaces    (interior_programs P.table)
    desk:    0x55606e,   // desk & counter body             (interior_programs P.desk)
    worktop: 0xc9ccd2,   // pale worktop                    (interior_programs P.worktop)
    bezel:   0x14181e,   // monitor / till bezel            (interior_programs P.bezel)
    screen:  0x9fb0c4,   // opaque lit panel face           (interior_programs P.screen)
    chair:   0x2a2f37,   // chair / bench / legs            (interior_programs P.chair)
    cloth:   0x8a5a2b,   // upholstery                      (buildings.js setLiving sofa)
    linen:   0x6b7da0,   // mattress sheet                  (buildings.js setBedroom linen)
    blanket: 0x55606e,   // folded blanket over the foot    (buildings.js headboard bucket)
    duvet:   0x55606e,   // the duvet cover (tone key; same bucket as blanket)
    pillow:  0xe8e8ee,   // pillow                          (buildings.js setBedroom)
    head:    0x55606e,   // headboard                       (buildings.js setBedroom)
    shelf:   0x8a939c,   // shelf board / handle            (interior_programs P.shelf)
    metal:   0x49505b,   // cabinet / locker / rack body    (buildings.js setKitchen)
    metalD:  0x2e2620,   // locker door face                (buildings.js wardrobe)
    lamp:    0xffe6b0,   // warm lamp glow                  (buildings.js setBedroom lamp)
    // THE GREENS + CLAY. The only new buckets in this file, and they replace
    // three different hand-rolled plant palettes (fitout_plans, fitout_work,
    // the exec floor) that each minted their own.
    leaf:    0x3f7a45, leaf2: 0x2f6338, leaf3: 0x5a8f4a, trunk: 0x5a4632,
    pot:     0x3a3a3c, soil: 0x3b2c20, clay: 0x9a5a3c,
  };
  // tone variants — each value is itself an existing bucket, never a new hex.
  const TONES = {
    warm:   { cloth: P.cloth,    linen: 0xb07a3c,   wood: P.wood,     frame: P.frame },
    cool:   { cloth: P.metal,    linen: P.linen,    wood: P.desk,     frame: P.desk },
    exec:   { cloth: P.chair,    linen: P.darkwood, wood: P.darkwood, frame: P.metalD },
    clinic: { cloth: P.worktop,  linen: P.pillow,   wood: P.worktop,  frame: P.shelf },
  };
  const TONE_NAMES = ["warm", "cool", "exec", "clinic"];

  /* ---- SHAPES: the box stays the contract, the mesh gets its real form ------
     OWNER (Opus 5.5 rebuild): every chair, sofa and bed was a stack of sharp
     boxes — "a box with a colour". The BOX is not the problem: its numbers are
     the contract every host, collider, seat anchor and the cushion audit read,
     and every host draws only boxes. So a box keeps being drawn, with exactly
     the numbers it always had, and a box tagged with a SHAPE has its geometry
     swapped AFTER the host drew it, for a form that fits inside the same
     extents:
       round: b   a ROUNDED BOX — every edge eased by b metres (a 6 mm arris on
                  a worktop, 3 cm of crown on a cushion, half its thickness on
                  a pillow). 24 vertices, the SAME count as a BoxGeometry: the
                  three vertices at each corner carry their own face's normal,
                  so the bevel strips and corner facets shade as a curve.
       cyl: t     a TURNED/ROUND part filling the box (legs, columns, stems,
                  drums); t = top radius / bottom radius (1.25 = a leg that
                  tapers to the floor); the wider end fills the box.
     Both are symmetric under a quarter turn, so the pen's cardinal w/d swap
     needs nothing from them. Geometries are cached by size: identical pieces
     share one, which is what lets city/localinst.js pool them, and core/
     batch.js bakes any geometry (it reads position/normal/index, not
     "is it a box").
     The swap only happens when the host handed back a Mesh whose drawn extents
     ARE the box asked for (a clipped or substituted box keeps its box), and
     only with FURNISH_DETAIL and FURNISH_SHAPES on: ?cfg_FURNISH_SHAPES=0 is
     the one-line revert to the box world. Loose pieces (systems/pushables.js
     recordGeo) bake the same shape into their instance geometry. */
  if (CBZ.CONFIG.FURNISH_SHAPES == null) CBZ.CONFIG.FURNISH_SHAPES = true;
  function shapesOn() { return CBZ.CONFIG.FURNISH_SHAPES !== false && det() && !!window.THREE; }
  const SHAPE_GEO = new Map();
  function q3(v) { return Math.round(v * 1000); }
  function roundBoxGeo(w, h, d, b) {
    const T = window.THREE;
    const hx = w / 2, hy = h / 2, hz = d / 2;
    b = Math.max(0, Math.min(b, hx * 0.98, hy * 0.98, hz * 0.98));
    const pos = [], nrm = [], idx = [];
    // corner c: sx = bit0, sy = bit1, sz = bit2; vertex c*3 + axis
    for (let c = 0; c < 8; c++) {
      const sx = c & 1 ? 1 : -1, sy = c & 2 ? 1 : -1, sz = c & 4 ? 1 : -1;
      pos.push(sx * hx, sy * (hy - b), sz * (hz - b)); nrm.push(sx, 0, 0);
      pos.push(sx * (hx - b), sy * hy, sz * (hz - b)); nrm.push(0, sy, 0);
      pos.push(sx * (hx - b), sy * (hy - b), sz * hz); nrm.push(0, 0, sz);
    }
    const V = function (sx, sy, sz, ax) { return (((sx > 0) | 0) + ((sy > 0) | 0) * 2 + ((sz > 0) | 0) * 4) * 3 + ax; };
    // outward winding by test: the box is convex and centred, so a face's
    // normal must point the way its centroid does
    const tri = function (a, bb, c) {
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
      const ux = pos[bb * 3] - ax, uy = pos[bb * 3 + 1] - ay, uz = pos[bb * 3 + 2] - az;
      const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const cx = ax + pos[bb * 3] + pos[c * 3], cy = ay + pos[bb * 3 + 1] + pos[c * 3 + 1], cz = az + pos[bb * 3 + 2] + pos[c * 3 + 2];
      if (nx * cx + ny * cy + nz * cz < 0) idx.push(a, c, bb); else idx.push(a, bb, c);
    };
    const quad = function (a, bb, c, dd) { tri(a, bb, c); tri(a, c, dd); };
    const S = [-1, 1];
    for (const s of S) {
      quad(V(s, -1, -1, 0), V(s, 1, -1, 0), V(s, 1, 1, 0), V(s, -1, 1, 0));     // X faces
      quad(V(-1, s, -1, 1), V(1, s, -1, 1), V(1, s, 1, 1), V(-1, s, 1, 1));     // Y faces
      quad(V(-1, -1, s, 2), V(1, -1, s, 2), V(1, 1, s, 2), V(-1, 1, s, 2));     // Z faces
    }
    if (b > 1e-5) {
      for (const s of S) for (const t of S) {
        quad(V(s, t, -1, 0), V(s, t, -1, 1), V(s, t, 1, 1), V(s, t, 1, 0));     // X|Y edges, along Z
        quad(V(s, -1, t, 0), V(s, -1, t, 2), V(s, 1, t, 2), V(s, 1, t, 0));     // X|Z edges, along Y
        quad(V(-1, s, t, 1), V(-1, s, t, 2), V(1, s, t, 2), V(1, s, t, 1));     // Y|Z edges, along X
      }
      for (let c = 0; c < 8; c++) tri(c * 3, c * 3 + 1, c * 3 + 2);              // corner facets
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(nrm, 3));
    g.setIndex(idx);
    return g;
  }
  function cylGeo(w, h, d, taper) {
    const T = window.THREE;
    // taper = top radius / bottom radius; the wider end fills the box
    const rt = taper >= 1 ? 0.5 : 0.5 * taper, rb = taper >= 1 ? 0.5 / taper : 0.5;
    const g = new T.CylinderGeometry(rt, rb, 1, 10, 1, false);
    if (g.attributes.uv) g.deleteAttribute("uv");
    g.scale(w, h, d);
    return g;
  }
  // the cached geometry for a shape spec at a size (or null: no shape)
  function shapeGeo(s, w, h, d) {
    if (!s || !(w > 0 && h > 0 && d > 0)) return null;
    const k = (s.cyl != null ? "c" + q3(s.cyl) : "r" + q3(s.round || 0)) + "|" + q3(w) + "|" + q3(h) + "|" + q3(d);
    let g = SHAPE_GEO.get(k);
    if (!g) {
      g = s.cyl != null ? cylGeo(w, h, d, Math.max(0.05, Math.min(1.5, +s.cyl))) : roundBoxGeo(w, h, d, +s.round || 0);
      g.computeBoundingBox(); g.computeBoundingSphere();
      g._shared = true;                 // survives every host teardown traversal
      g._furnShape = k;
      SHAPE_GEO.set(k, g);
    }
    return g;
  }
  CBZ.furnishShape = function (s, w, h, d) { return shapesOn() ? shapeGeo(s, w, h, d) : null; };
  // swap a drawn box mesh's geometry for its shape, only if the host drew the
  // box it was asked for (a host that clipped, split or substituted it keeps it)
  function applyShape(m, s, w, h, d) {
    if (!m || !m.isMesh || m.isInstancedMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) return false;
    const g0 = m.geometry;
    if (g0._furnShape) return false;
    if (!g0.boundingBox) g0.computeBoundingBox();
    const bb = g0.boundingBox;
    if (!bb || bb.isEmpty()) return false;
    const sx = (bb.max.x - bb.min.x) * m.scale.x, sy = (bb.max.y - bb.min.y) * m.scale.y, sz = (bb.max.z - bb.min.z) * m.scale.z;
    const cx = (bb.max.x + bb.min.x) / 2, cy = (bb.max.y + bb.min.y) / 2, cz = (bb.max.z + bb.min.z) / 2;
    if (Math.abs(sx - w) > 0.002 || Math.abs(sy - h) > 0.002 || Math.abs(sz - d) > 0.002) return false;
    if (Math.abs(cx) > 1e-4 || Math.abs(cy) > 1e-4 || Math.abs(cz) > 1e-4) return false;
    if (m.rotation && (m.rotation.x || m.rotation.y || m.rotation.z)) return false;
    const g = shapeGeo(s, w, h, d);
    if (!g) return false;
    m.geometry = g;
    m.scale.set(1, 1, 1);
    if (!g0._shared && typeof g0.dispose === "function") { try { g0.dispose(); } catch (e) {} }
    return true;
  }

  // ---- the audit ledger (BLOCK LAW #5 ratchet) -----------------------------
  const led = { pieces: 0, seats: 0, beds: 0, mismatched: 0, kinds: {} };
  function resetLedger() {
    led.pieces = 0; led.seats = 0; led.beds = 0; led.mismatched = 0; led.kinds = {};
  }
  // A world rebuild re-runs every furnisher, so the ledger has to restart in
  // lockstep with the anchor registry it certifies. Called for free by
  // piggybacking city/propuse.js's own reset (idempotent, feature-detected,
  // marker-guarded like the explosion wrappers).
  CBZ.furnishReset = resetLedger;
  // LAZY RETRY, and it is not belt-and-braces — it is the whole wrap. This file
  // is index.html:366 and city/propuse.js is :667, so CBZ.propPurposeReset does
  // not EXIST when this line first runs: the wrap has been dead since it
  // shipped, and the ledger this file's pinned `mismatched` ratchet is computed
  // from has therefore never reset between world builds (a determinism re-run,
  // which rebuilds the same seed twice, double-counts every piece). Retried from
  // the one place guaranteed to run after every script has parsed — a furnish
  // call — the same lazy-hook pattern city/killfeed.js uses for the same reason.
  function armReset() {
    if (typeof CBZ.propPurposeReset !== "function" || CBZ.propPurposeReset._furnishWrapped) return;
    const prev = CBZ.propPurposeReset;
    const wrapped = function () { resetLedger(); return prev.apply(this, arguments); };
    // CARRY EVERY MARKER FORWARD (CLAUDE.md's explosion-wrapper law). Two files
    // now wrap this one function; if each only stamped its OWN flag, the second
    // wrapper would hide the first's and every retry would add another layer.
    for (const kk in prev) { try { wrapped[kk] = prev[kk]; } catch (e) {} }
    wrapped._furnishWrapped = true;
    CBZ.propPurposeReset = wrapped;
  }
  CBZ.furnishArmReset = armReset;
  armReset();

  // CBZ.furnishAudit() — {pieces, seats, beds, mismatched}. `mismatched` counts
  // seat/bed anchors whose REGISTERED cushion/mattress height disagrees with
  // the height of the box actually drawn under it by more than 2cm. Pin it at
  // ZERO in tools/math-gate.mjs; it may never go up.
  CBZ.furnishAudit = function () {
    const kinds = {};
    for (const k in led.kinds) kinds[k] = led.kinds[k];
    return { pieces: led.pieces, seats: led.seats, beds: led.beds, mismatched: led.mismatched, kinds: kinds };
  };

  if (CBZ.CONFIG.FURNISH_KIT === false) return;   // one-line revert: no CBZ.furnish at all

  // ---- the PEN: one piece's local frame ------------------------------------
  // Local authoring coords are (lat, up, fwd):
  //   lat = lateral offset (+ = the piece's own right)
  //   up  = the BOTTOM of the box above the floor  ← authoring bottom-up is
  //         what makes "cushion top = 0.45" impossible to get wrong
  //   fwd = offset along the facing direction
  // Boxes stay AXIS-ALIGNED (three.js box meshes here are never rotated so
  // core/batch.js folds them and addBox's AABB collider stays exact), so the
  // footprint w/d swap is chosen by the NEAREST CARDINAL yaw while OFFSETS use
  // the exact yaw. Every real caller places furniture on a cardinal axis, where
  // the two agree exactly; an off-axis yaw still puts every anchor precisely on
  // its own mesh (which is what the audit certifies), it just doesn't rotate
  // the box silhouettes.
  function pen(name, x, y, z, yaw, opts) {
    opts = opts || {};
    armReset();                        // see armReset: propuse.js parses AFTER this file
    yaw = +yaw || 0;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const swap = (Math.round(yaw / HALF_PI) & 1) === 1;
    const hostBox = typeof opts.box === "function" ? opts.box : null;
    const draw = hostBox || CBZ.addBox;
    const ox = opts.ox || 0, oz = opts.oz || 0, oy = opts.oy || 0;
    // Solid unless the caller says otherwise; a host box gets the collider on
    // the same call that draws the box, so the host owns its lifetime.
    const solidOn = opts.solid !== false;
    // `tone` is normally one of TONE_NAMES. Accept a RAW HEX too: callers
    // migrating an authored room already have the exact colour they were
    // drawing (world/lounge.js's 0x2b3a67 couch) and silently discarding it
    // would repaint their room — the one thing a migration must never do.
    const toneHex = (typeof opts.tone === "number") ? (opts.tone | 0) : null;
    // A LITERAL tone object ({cloth, frame, wood, …}) is accepted too. The four
    // named tones cover interiors, where a room wants one coherent palette; a
    // caller placing many copies of the SAME piece in different colours (beach
    // loungers, market awnings) needs to vary one bucket per instance without
    // inventing a named tone for every shade. Missing keys still fall to P.
    const toneObj = (opts.tone && typeof opts.tone === "object") ? opts.tone : null;
    const tone = toneObj || (toneHex != null ? { cloth: toneHex, wood: toneHex } : (
      TONES[opts.tone] ||
      (opts.tone === "auto" && CBZ.hash01
        ? TONES[TONE_NAMES[(CBZ.hash01(x, z, 0xf07a) * TONE_NAMES.length) | 0]]
        : null)));
    let nSolid = 0;

    const p = {
      lot: opts.lot || null,
      seats: [],
      beds: [],
      /* THE MESHES, HANDED BACK. A piece already returns what it IS (w/d/h/top)
         and what it MEANS (seats/beds) and had no way to say what it DREW — so
         a caller could not hand a bench to systems/pushables.js, which takes
         `parts`. Two services that are both about furniture could not be
         composed, and the workaround is the one this repo bans: draw the bench
         again out of boxes so you own the meshes. Collected here, where every
         box already passes through. A host `box` fn that returns something
         other than an Object3D contributes nothing and costs nothing. */
      parts: [],
      col: function (key) { return (tone && tone[key] != null) ? tone[key] : P[key]; },
      // host-space world position of a local (lat, fwd)
      wx: function (lat, fwd) { return x + lat * c + fwd * s; },
      wz: function (lat, fwd) { return z - lat * s + fwd * c; },
      // draw one box; returns its world/host TOP y (what the audit compares to)
      put: function (lat, up, fwd, across, h, deep, color, o) {
        const cy = y + up + h / 2;
        const w = swap ? deep : across, d = swap ? across : deep;
        const oo = { cast: false };
        if (o) {
          if (o.emissive != null) { oo.emissive = o.emissive; oo.ei = o.ei != null ? o.ei : 0.5; }
          if (o.cast) oo.cast = true;
          if (o.solid && solidOn) {
            // o.band = [lo, hi] above the floor: the collider's own band, so
            // a seat's solid runs floor-to-cushion while its drawn box is
            // just the cushion (see SOLID THAT FITS THE MESH up top)
            oo.solid = true;
            oo.noBreach = true;            // furniture is never a wall to carve
            oo.noStep = true;              // ...and never a stair (physics.js stepTopAt)
            oo.y0 = y + (o.band ? o.band[0] : up);
            oo.y1 = y + (o.band ? o.band[1] : up + (o.colH != null ? o.colH : h));
            if (!hostBox) nSolid++;
          }
        }
        // the SHAPE rides on the options too (furnShape: no host reads it but
        // pushables' recorder), and is applied to whatever mesh came back
        const shp = o && (o.round != null || o.cyl != null) && shapesOn() ? { round: o.round, cyl: o.cyl } : null;
        if (shp) oo.furnShape = shp;
        const m = draw(p.wx(lat, fwd), cy, p.wz(lat, fwd), w, h, d, color, oo);
        if (shp && m) applyShape(m, shp, w, h, d);
        if (m && m.isObject3D) p.parts.push(m);
        return cy + h / 2;
      },
      /* A FORM OF ITS OWN (a tree, a pot): lists of four-cornered faces about (lat, up, fwd), twelve numbers of corners and three of the way
         the face looks, or twelve, one way a corner, where it is round. A host that merges says how it takes faces
         (box.faces(list, hex, x, y, z)); one that hands its mesh back draws a small post there, and the post's geometry is changed for
         the form, so the mesh stays on that host's own books. false: neither, the caller draws it in boxes. */
      form: function (lat, up, fwd, post, F2, color) {
        const X = p.wx(lat, fwd), Z = p.wz(lat, fwd);
        if (typeof draw.faces === "function") { draw.faces(F2.faces, color, X, y + up, Z); return true; }
        if (!window.THREE || !p.parts.length) return false;                     // (nothing of it was handed back so far: this host does not)
        const H = 0.1, m = draw(X, y + up + H / 2, Z, post, H, post, color, { cast: false }), g0 = m && m.isMesh && !m.isInstancedMesh && m.geometry;
        if (!g0 || !g0.attributes || !g0.attributes.position || g0.attributes.position.count > 24) return false;
        if (!g0.boundingBox) g0.computeBoundingBox(); const b = g0.boundingBox;
        if (Math.abs((b.max.y - b.min.y) * m.scale.y - H) > 0.004 || Math.abs((b.max.y + b.min.y) / 2) > 1e-3 || m.rotation.x || m.rotation.y || m.rotation.z) return false;
        const key = "sunk", g = F2[key] || (F2[key] = (function () { const q = F2.geo().clone(); q.translate(0, -H / 2, 0); q.computeBoundingBox(); q.computeBoundingSphere(); q._shared = true; q._furnShape = "form"; return q; })());
        m.geometry = g; m.scale.set(1, 1, 1); if (!g0._shared && g0.dispose) { try { g0.dispose(); } catch (e) {} }
        p.parts.push(m); return true;
      },
      // register a SEAT. `cushion` is the declared height above the floor;
      // `drawnTop` is what put() returned for the cushion box — the two must
      // agree or the audit counts a mismatch.
      seat: function (lat, fwd, face, kind, cushion, drawnTop) {
        const sx = ox + p.wx(lat, fwd), sz = oz + p.wz(lat, fwd), sy = y + oy;
        // the geometry-recording pass of a LOOSE piece (makeLoose below) is
        // drawn at the origin: it registers nothing and ledgers nothing
        if (opts.noAnchor) return { x: sx, y: sy, z: sz, face: face, yaw: face, kind: kind, cushion: cushion, rec: null };
        if (drawnTop == null || Math.abs((drawnTop - y) - cushion) > EPS_CUSHION) led.mismatched++;
        const geom = { cushion: cushion, floorBelow: 0 };
        /* ...and when propuse has not parsed yet, THE QUEUE — the same shim
           the bed path below uses, for the same load-order reason. The bed
           path's comment already claimed "the SEAT path three lines below
           already uses it"; it did not. propuse.js parses at index.html:1007,
           so for every world/* furnisher outside the city `propRegisterSeat`
           is simply absent and this line dropped the anchor on the floor. The
           rooms that kept their seating kept it only because propuse's own
           `reseat()` re-files anchors afterwards — delete one reseat() call
           and a room silently loses every chair in it. A queued anchor
           registers at `load` and returns null, so `a.rec` is null for those
           callers exactly as it was before. */
        // the RECORD stands where the drawn piece ends up: a house on a crooked street is
        // turned about its middle after it is furnished (city/house_metro.js), and its beds
        // were filed turned (below) and its sofas not. What is handed back stays in the
        // building's own metres, as the planners draw with it.
        const ang = opts.frameYaw || 0, rc = Math.cos(ang), rs = Math.sin(ang), lx = sx - ox, lz = sz - oz;
        const wx = ang ? ox + lx * rc + lz * rs : sx, wz = ang ? oz - lx * rs + lz * rc : sz;
        const rec = CBZ.propRegisterSeat
          ? CBZ.propRegisterSeat(wx, sy, wz, face + ang, kind, p.lot, geom)
          : (CBZ.roomSeatAnchor ? CBZ.roomSeatAnchor(wx, sy, wz, face + ang, kind, p.lot, geom) : null);
        led.seats++;
        const a = { x: sx, y: sy, z: sz, face: face, yaw: face, kind: kind, cushion: cushion, rec: rec };
        p.seats.push(a);
        return a;
      },
      // register a BED. (hx,hz) = mattress centre -> pillow; drawnTop = the
      // mattress box's real top, which must equal the declared mattress top.
      bed: function (len, topY, kind, drawnTop, side) {
        // A diagonal metro shell turns the drawn furniture about its origin.
        // Register in that same frame before propuse hashes the coordinates.
        const angle = opts.frameYaw || 0, ca = Math.cos(angle), sa = Math.sin(angle);
        const hx = s*ca + c*sa, hz = c*ca - s*sa, e = side || 0;                 // (side: metres across, for one half of it)
        const bx = ox + x*ca + z*sa + hz*e, bz = oz - x*sa + z*ca - hx*e, by = y + oy;
        if (opts.noAnchor) return null;
        if (drawnTop == null || Math.abs(drawnTop - topY) > EPS_CUSHION) led.mismatched++;
        // ...and when propuse has not parsed yet, the QUEUE. Every world/*
        // furnisher outside the city runs before city/propuse.js (index.html
        // :817), so `propRegisterBed` is simply absent there and this line
        // used to return null and drop the anchor on the floor — measured in
        // the prison: the warden's quarters had a drawn bed and no bed record,
        // so nothing could ever be put in it. world/roombuild.js's shim exists
        // for exactly this and the SEAT path three lines below already uses it.
        // A queued anchor returns null (it registers at `load`), so `p.beds`
        // is unchanged for every caller that had one.
        const rec = CBZ.propRegisterBed
          ? CBZ.propRegisterBed(bx, by, bz, hx, hz, len, topY + oy, kind, p.lot)
          : (CBZ.roomBedAnchor ? CBZ.roomBedAnchor(bx, by, bz, hx, hz, len, topY + oy, kind, p.lot) : null);
        led.beds++;
        if (rec) p.beds.push(rec);
        return rec;
      },
      // finish: flush colliders, ledger the piece, hand back the contract.
      done: function (w, d, h, top) {
        if (nSolid && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        if (opts.noAnchor) return { w: w, d: d, h: h, top: top, seats: p.seats, beds: p.beds, parts: p.parts };
        led.pieces++;
        led.kinds[name] = (led.kinds[name] | 0) + 1;
        // `beds` is handed back for the same reason `seats` is: a caller that
        // wants to PUT SOMEBODY on the thing it just drew should not have to
        // re-find the anchor by coordinate search.
        return { w: w, d: d, h: h, top: top, seats: p.seats, beds: p.beds, parts: p.parts };
      },
    };
    return p;
  }

  // opts pass-through for a sub-piece (a desk's own chair, a table's ring) —
  // the sub-piece must never inherit `len`/`seats`/`solid` sizing knobs.
  function sub(opts, parent) {
    opts = opts || {};
    // `solid` rides along: a cluster's own chairs (desk chair, table ring, the
    // boss's guest chairs) must be as solid as the cluster asked to be, or you
    // walk straight through the chairs in front of the boss's desk.
    // ...and so does the parent's MESH SINK, for the same reason its seats are
    // merged upward six lines below every call site: a caller handed a desk
    // whose `seats` includes the chair's anchor and whose `parts` did not
    // include the chair would be holding a contract that contradicts itself.
    return { box: opts.box, ox: opts.ox, oz: opts.oz, oy: opts.oy, lot: opts.lot, tone: opts.tone, solid: opts.solid,
      loose: opts.loose, _parts: parent ? parent.parts : null };
  }

  const F = {};

  // the solid band of a seat: floor to the cushion, less the give of the
  // padding under a standing foot (SOLID THAT FITS THE MESH, top of file)
  const SEAT_GIVE = 0.03;
  function seatBand(cushion) { return [0, cushion - SEAT_GIVE]; }

  // ======================================================================
  //  SEATING
  // ======================================================================

  // CHAIR — four THIN legs, a seat frame, a pad that OVERHANGS the frame, and a
  // back RAKED by the deckchair stagger trick (boxes are never rotated here, so
  // a lean is drawn as three stacked panels each set a little further aft).
  // Cushion 0.45 — unchanged, and it is the pad's real top, so the audit and
  // entities/character.js's chair solve see exactly what is drawn.
  //
  // WHY THIS SHAPE: the old chair was a 0.06 post at each corner under a slab
  // and one vertical slab behind it — the silhouette of a box, not a chair. The
  // three things the eye actually uses to read "chair" are (a) legs thin enough
  // to see the floor between, (b) a pad whose edge oversails the frame so the
  // seat casts its own line, and (c) a back that is NOT vertical.
  F.chair = function (x, y, z, yaw, opts) {
    const p = pen("chair", x, y, z, yaw, opts);
    // opts.frameCol: the wood/metal of the frame. A dining set is ONE timber:
    // F.table hands its own wood to the chairs round it, and a caller with no
    // opinion keeps the charcoal frame every office and cell chair has.
    const fc = opts && opts.frameCol != null ? opts.frameCol : P.chair;
    const leg = fc, pad = p.col("cloth"), body = fc;
    const D = det();
    const legT = D ? 0.045 : 0.06;                                   // thinner legs read as legs
    // Front legs stop under the seat; the REAR pair keep going as the back's
    // uprights (one box each, not a leg plus a separate post 2 cm off it) —
    // which is how a real chair is built and why the back never looks bolted on.
    // (The front legs are TURNED — round, tapering to the floor; the rear
    // uprights are square stock with eased arrises, because they are the back.)
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      p.put(a * 0.205, 0, b * 0.205, legT, (D && b < 0) ? 0.89 : 0.37, legT, leg, D ? (b < 0 ? { round: 0.012 } : { cyl: 1.25 }) : null);
    // the seat FRAME the pad sits proud of (0.44 vs the pad's 0.52 → a 4cm
    // reveal on every side). It also ties the four legs together, which is what
    // stops them reading as four unrelated sticks.
    if (D) {
      p.put(0, 0.37, 0, 0.44, 0.05, 0.44, leg, { round: 0.01 });
      // an H-STRETCHER low between the legs: two side rails and the cross
      // rail between them, the joinery that makes four legs one frame
      for (let a = -1; a <= 1; a += 2) p.put(a * 0.205, 0.13, 0, 0.022, 0.024, 0.37, leg, { round: 0.008 });
      p.put(0, 0.13, 0, 0.39, 0.022, 0.022, leg, { round: 0.008 });
    }
    // The pad carries the seat's collider, floor to cushion (less the give),
    // and the back carries its own: walk into it and it stops you.
    const top = D
      ? p.put(0, 0.39, 0, 0.52, 0.06, 0.52, pad, { solid: true, band: seatBand(0.45), round: 0.024 })   // cushion → 0.45, crowned
      : p.put(0, 0.37, 0, 0.50, 0.08, 0.50, pad, { solid: true, band: seatBand(0.45) });  // cushion → 0.45
    if (D) {
      // AN OPEN BACK, the way a chair is joined: a top rail and a lower rail
      // tenoned between the two rear uprights, two slats between them, and AIR
      // round the slats. The old back was three solid panels stacked into a
      // wall; the gaps are what make it read as a chair from across a room.
      p.put(0, 0.79, -0.205, 0.41, 0.10, 0.035, body, { solid: true, band: [0, 0.89], round: 0.016 });   // top rail (the back's solid)
      p.put(0, 0.53, -0.205, 0.41, 0.045, 0.03, body, { round: 0.01 });               // lower rail
      for (let a = -1; a <= 1; a += 2)
        p.put(a * 0.075, 0.575, -0.205, 0.04, 0.215, 0.022, body, { round: 0.008 });    // slats
    } else {
      p.put(0, 0.49, -0.21, 0.50, 0.55, 0.08, body, { solid: true, band: [0, 1.04] });   // backrest (legacy slab)
    }
    p.seat(0, 0, yaw, "chair", 0.45, top);
    return p.done(0.52, D ? 0.55 : 0.50, 0.95, top);
  };

  // TASK CHAIR — the office chair every desk has: a five-spoke base drawn as
  // a cross of spokes with a caster under each end, a gas lift, a seat pan and
  // a pad whose top is 0.45 (the SAME cushion and kind "chair" as F.chair, so
  // the rig and every anchor reader see nothing new), a curved-looking back on
  // its stem, and two armrests. yaw = the way the sitter looks.
  F.taskChair = function (x, y, z, yaw, opts) {
    const p = pen("taskChair", x, y, z, yaw, opts);
    const pad = p.col("cloth"), frame = P.bezel;
    const D = det();
    p.put(0, 0.03, 0, 0.62, 0.03, 0.06, frame, D ? { round: 0.012 } : null);   // spokes
    p.put(0, 0.03, 0, 0.06, 0.03, 0.62, frame, D ? { round: 0.012 } : null);
    if (D) {
      p.put(0, 0.025, 0, 0.12, 0.045, 0.12, frame, { cyl: 0.8 });                // the hub the spokes join
      for (let a = -1; a <= 1; a += 2) {
        p.put(a * 0.29, 0, 0, 0.05, 0.045, 0.05, frame, { round: 0.02 });       // twin-wheel casters
        p.put(0, 0, a * 0.29, 0.05, 0.045, 0.05, frame, { round: 0.02 });
      }
    }
    p.put(0, 0.06, 0, 0.05, 0.28, 0.05, P.shelf, D ? { cyl: 1 } : null);       // gas lift
    if (D) p.put(0, 0.2, 0, 0.07, 0.14, 0.07, frame, { cyl: 1 });              // its bellows sleeve
    p.put(0, 0.34, 0, 0.42, 0.04, 0.42, frame, D ? { round: 0.012 } : null);   // seat pan
    const top = p.put(0, 0.38, 0.01, 0.5, 0.07, 0.5, pad, { solid: true, band: seatBand(0.45), round: D ? 0.03 : null });   // cushion → 0.45
    p.put(0, 0.36, -0.25, 0.06, 0.18, 0.03, frame, D ? { round: 0.01 } : null);   // back stem, up to the back
    p.put(0, 0.54, -0.27, 0.46, 0.42, 0.06, pad, { solid: true, band: [0, 0.96], round: D ? 0.028 : null });   // back 0.54..0.96
    if (D) p.put(0, 0.58, -0.306, 0.4, 0.34, 0.012, frame, { round: 0.005 });  // its shell, ON the back (it sat 1 mm inside it: two backs fighting)
    if (D) for (let a = -1; a <= 1; a += 2) {
      p.put(a * 0.258, 0.40, -0.02, 0.044, 0.2, 0.034, frame, { round: 0.01 });  // arm post, out of the seat's edge (it stood 5 mm off it)
      p.put(a * 0.27, 0.60, 0.0, 0.06, 0.03, 0.26, frame, { round: 0.013 });   // arm pad → 0.63
    }
    p.seat(0, 0, yaw, "chair", 0.45, top);
    return p.done(0.62, 0.62, 0.96, top);
  };

  // ARMCHAIR — a ONE-SEAT sofa, and the documented gap in this kit: world/
  // lounge.js and world/roombuild.js's lounge program both wanted one and both
  // had to spell it as F.chair with a lie for a kind ("armchair" seat anchor on
  // a 0.45 dining chair). Cushion 0.42 — the number city/propuse.js's SEAT_H
  // already holds for kind "armchair", so the rig's pose and the drawn box
  // agree without anybody editing a table.
  F.armchair = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const W = Math.max(0.70, opts.len != null ? +opts.len : 0.94);
    const p = pen("armchair", x, y, z, yaw, opts);
    const cloth = p.col("cloth");
    const D = det();
    // short legs under the body, not a plinth: you see floor under a chair
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      p.put(a * (W / 2 - 0.1), 0, b * 0.32, 0.05, 0.10, 0.05, P.darkwood, D ? { cyl: 1.35 } : null);   // tapered feet
    p.put(0, 0.10, 0, W, 0.24, 0.88, cloth, { solid: true, band: seatBand(0.42), round: D ? 0.035 : null });   // body (the seat's solid)
    const top = p.put(0, D ? 0.31 : 0.34, 0.04, W - 0.30, D ? 0.11 : 0.08, 0.72, cloth, D ? { round: 0.04 } : null);   // cushion → 0.42
    p.put(0, 0.42, -0.34, W - 0.26, 0.40, 0.14, cloth, D ? { round: 0.06 } : null);   // back cushion → 0.82, plump
    p.put(0, 0.34, -0.42, W, 0.48, 0.06, cloth, { solid: true, band: [0, 0.82], round: D ? 0.025 : null });   // back frame → 0.82
    for (let a = -1; a <= 1; a += 2) {
      p.put(a * (W / 2 - 0.08), 0.34, 0.02, 0.16, 0.22, 0.84, cloth, { solid: true, band: [0, D ? 0.61 : 0.56], round: D ? 0.04 : null });   // arm
      if (D) p.put(a * (W / 2 - 0.08), 0.56, 0.02, 0.18, 0.05, 0.80, cloth, { round: 0.024 });  // soft arm pad → 0.61, rolled
    }
    p.seat(0, 0.04, yaw, "armchair", 0.42, top);
    return p.done(W, 0.90, 0.82, top);
  };

  // STOOL — pedestal, foot ring, seat. Cushion 0.68 (counter height).
  F.stool = function (x, y, z, yaw, opts) {
    const p = pen("stool", x, y, z, yaw, opts);
    const D = det();
    p.put(0, 0, 0, 0.42, 0.03, 0.42, P.chair, D ? { cyl: 0.9 } : null);              // weighted base disc
    p.put(0, 0.03, 0, D ? 0.06 : 0.10, 0.57, D ? 0.06 : 0.10, D ? P.shelf : P.chair, D ? { cyl: 1 } : null);   // chrome column
    p.put(0, 0.24, 0, 0.36, 0.022, 0.36, D ? P.shelf : P.chair, D ? { cyl: 1 } : null);   // foot ring
    if (D) p.put(0, 0.565, 0, 0.30, 0.035, 0.30, P.chair, { cyl: 1.2 });          // seat bell
    const top = p.put(0, 0.60, 0, 0.42, 0.08, 0.42, p.col("cloth"), { solid: true, band: [0, 0.68], cyl: D ? 1.04 : null }); // cushion → 0.68 (above a step: a jump)
    p.seat(0, 0, yaw, "stool", 0.68, top);
    return p.done(0.42, 0.42, 0.68, top);
  };

  // BENCH — plank seat on two end legs, optional back (opts.back:false drops
  // it). opts.len (default 1.8) → floor(len/0.75) seat anchors, cushion 0.45.
  F.bench = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.8, opts.len != null ? +opts.len : 1.8);
    const back = opts.back !== false;
    const p = pen("bench", x, y, z, yaw, opts);
    const wood = p.col("wood");
    const DT = det();
    for (let a = -1; a <= 1; a += 2) {
      p.put(a * (L / 2 - 0.22), 0, 0, 0.10, 0.35, 0.42, P.chair, DT ? { round: 0.02 } : null);    // end legs
      if (DT) p.put(a * (L / 2 - 0.22), 0.16, 0, 0.14, 0.06, 0.50, P.chair, { round: 0.02 });   // cast-iron foot
    }
    // A bench is SLATS. Two boards with a 4cm gap between them at the identical
    // height read as a park bench; one 0.48-deep plank reads as a shelf. Both
    // sit at 0.35→0.45, so the declared cushion is still the drawn top.
    // The COLLIDER stays on ONE box either way (a seat frame under the slats,
    // height-gated to the same 0.45 the plank used to reach) so slatting the
    // seat cannot double the bench's collider count.
    if (DT) p.put(0, 0.29, 0, L - 0.06, 0.06, 0.48, P.chair, { solid: true, band: seatBand(0.45) });
    const top = DT
      ? p.put(0, 0.35, 0.11, L, 0.10, 0.22, wood, { round: 0.012 })                    // front slat → 0.45
      : p.put(0, 0.35, 0, L, 0.10, 0.48, wood, { solid: true, band: seatBand(0.45) });  // plank → 0.45
    if (DT) p.put(0, 0.35, -0.13, L, 0.10, 0.22, wood, { round: 0.012 });              // rear slat → 0.45
    if (back && DT) {
      p.put(0, 0.50, -0.19, L, 0.16, 0.07, wood, { round: 0.012 });                    // lower back rail
      p.put(0, 0.72, -0.23, L, 0.16, 0.07, wood, { solid: true, band: [0, 0.88], round: 0.012 });   // upper back rail, stepped aft (the back's solid)
      for (let a = -1; a <= 1; a += 2)
        p.put(a * (L / 2 - 0.22), 0.45, -0.21, 0.09, 0.45, 0.09, P.chair, { round: 0.02 });   // back uprights
    } else if (back) {
      p.put(0, 0.55, -0.20, L, 0.42, 0.08, wood, { solid: true, band: [0, 0.97] });   // backrest
    }
    const n = Math.max(1, Math.floor(L / 0.75));
    for (let i = 0; i < n; i++)
      p.seat(-L / 2 + L * (i + 0.5) / n, 0, yaw, "bench", 0.45, top);
    return p.done(L, back ? 0.56 : 0.48, back ? 0.97 : 0.45, top);
  };

  // SOFA — dark plinth, upholstered body, seat cushion (0.40), 0.85 back, two
  // arms. opts.len (default 2.4). Three seats; the sitters face AWAY from the
  // back, i.e. along yaw.
  F.sofa = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.2, opts.len != null ? +opts.len : 2.4);
    const p = pen("sofa", x, y, z, yaw, opts);
    const cloth = p.col("cloth");
    const D = det();
    // short legs at the corners (and mid-span on a long sofa): the floor
    // shows under it, which is the difference between a sofa and a block of
    // upholstery sitting on the carpet
    const foot = D ? { cyl: 1.4 } : null;                                     // turned feet, tapering down
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      p.put(a * (L / 2 - 0.1), 0, b * 0.33, 0.05, 0.12, 0.05, P.darkwood, foot);
    if (L > 1.9) for (let b = -1; b <= 1; b += 2) p.put(0, 0, b * 0.33, 0.05, 0.12, 0.05, P.darkwood, foot);
    p.put(0, 0.12, 0, L, 0.22, 0.85, cloth, { solid: true, band: seatBand(0.40), round: D ? 0.035 : null });   // body (the seat's solid)
    // THE SEAM IS THE WHOLE READ. A sofa is three cushions, and one 2.24-long
    // slab is a bench with upholstery on it. Draw the cushion ONCE PER SEAT
    // with a 3cm gap between, all at the identical 0.34→0.40 band, so the
    // declared cushion is still the drawn top and `mismatched` stays 0. The
    // FIRST cushion is the one handed to the audit; the others are its clones.
    const inner = L - 0.16, GAP = 0.03;
    const cw = D ? (inner - GAP * 2) / 3 : inner;
    let top = 0;
    for (let i = -1; i <= 1; i++) {
      // a real seat cushion is ~12 cm of foam, crowned; it sinks 6 cm into
      // the deck so the top is still the declared 0.40
      const t = D ? p.put(i * (cw + GAP), 0.28, 0.03, cw, 0.12, 0.74, cloth, { round: 0.045 })
        : p.put(0, 0.34, 0.03, cw, 0.06, 0.74, cloth);                           // cushion → 0.40
      if (i === -1) top = t;
      if (!D) break;
    }
    // The BACK is a hard frame with soft cushions in front of it, not one slab:
    // the frame is what the arms and the top edge belong to, the cushions are
    // what the shoulders touch, and the 4cm they stand proud is the difference
    // between "sofa" and "padded wall".
    p.put(0, 0.34, -0.375, L, 0.51, 0.10, cloth, { solid: true, band: [0, 0.85], round: D ? 0.04 : null });   // back frame → 0.85
    if (D) for (let i = -1; i <= 1; i++)
      p.put(i * (cw + GAP), 0.39, -0.28, cw, 0.38, 0.13, cloth, { round: 0.06 });   // back cushions → 0.77, plump
    for (let a = -1; a <= 1; a += 2) {
      p.put(a * (L / 2 - 0.09), 0.34, 0.02, 0.18, 0.24, 0.80, cloth, { solid: true, band: [0, D ? 0.63 : 0.58], round: D ? 0.05 : null });   // arm frame → 0.58
      if (D) p.put(a * (L / 2 - 0.09), 0.58, 0.02, 0.20, 0.05, 0.76, cloth, { round: 0.024 }); // soft arm pad → 0.63, rolled
      // a THROW PILLOW in each corner, against the arm and the back, in the
      // contrast bucket: the one soft accent every lived-in sofa has
      if (D && L >= 1.8) p.put(a * (L / 2 - 0.36), 0.40, -0.17, 0.36, 0.34, 0.12, P.pillow, { round: 0.055 });
    }
    for (let i = -1; i <= 1; i++) p.seat(i * (L / 3), 0.03, yaw, "sofa", 0.40, top);
    return p.done(L, 0.85, 0.85, top);
  };

  // ======================================================================
  //  SLEEPING
  // ======================================================================

  // BED — yaw points from the mattress centre toward the PILLOW. Base + side
  // rails, mattress (visible sheet colour), a DUVET with a turned-down fold at
  // the head end, one or two pillows depending on the width, and a shaped
  // headboard (posts + panel + cap). opts.len (2.1) · opts.wide (1.4).
  // Mattress top 0.55 — the contract with the lying-body solve, unchanged.
  //
  // WHY THE FOLD: a made bed reads as made because of ONE line — the turn-down
  // where the duvet is folded back over itself near the pillows. Without it a
  // blanket box is indistinguishable from a second mattress. It costs one box.
  // PILLOW COUNT IS DERIVED, not a knob: a mattress ≥1.15 wide is a double and
  // gets two, anything narrower is a single and gets one, so a bunk, a cell cot
  // and a master bed all come out right from the size the caller already passed.
  F.bed = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.6, opts.len != null ? +opts.len : 2.1);
    const W = Math.max(0.8, opts.wide != null ? +opts.wide : 1.4);
    const p = pen("bed", x, y, z, yaw, opts);
    const linen = p.col("linen"), frame = p.col("frame");
    const D = det();
    if (D) {
      // the frame stands on FEET with a shadow under its rails (the old base
      // was a slab on the floor): four turned feet, the base set on them. There
      // are 24 cm under it, as under most beds: somebody can lie there
      // (city/hiding.js), and whoever does sees boots.
      for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
        p.put(a * (W / 2 - 0.07), 0, b * (L / 2 - 0.07), 0.07, 0.24, 0.07, frame, { cyl: 1.3 });
      p.put(0, 0.24, 0, W, 0.09, L, frame, { solid: true, band: seatBand(0.55), round: 0.01 });    // base (the mattress's solid: a jump, not a step)
      for (let a = -1; a <= 1; a += 2)
        p.put(a * (W / 2 - 0.03), 0.25, 0, 0.06, 0.12, L, frame, { round: 0.012 });   // side rails
      p.put(0, 0.25, -(L / 2 - 0.04), W, 0.18, 0.08, frame, { round: 0.014 });        // foot rail
    } else {
      p.put(0, 0, 0, W, 0.32, L, frame, { solid: true, band: seatBand(0.55) });       // base
    }
    const top = p.put(0, 0.32, 0, W - (D ? 0.14 : 0.08), 0.23, L - (D ? 0.16 : 0.10), linen, D ? { round: 0.045 } : null);   // mattress → 0.55, its welted edge
    if (D) {
      // THE DUVET DRAPES. A cover lies OVER the mattress and falls down its
      // sides and foot to just above the rails, so from the room you see cloth
      // hanging, not a thin slab laid on a second slab. Its top is still 0.61
      // (the lying solve reads the mattress, 0.55, which is untouched).
      const duv = p.col("duvet"), dFoot = -L / 2 + 0.06, dHead = L * 0.09;
      p.put(0, 0.38, (dFoot + dHead) / 2, W - 0.08, 0.23, dHead - dFoot, duv, { round: 0.05 });   // duvet → 0.61, soft
      p.put(0, 0.54, L * 0.17, W - 0.07, 0.12, 0.16, linen, { round: 0.045 });       // TURNED-DOWN fold → 0.66
    } else {
      p.put(0, 0.55, -L * 0.16, W - 0.04, 0.05, L * 0.55, P.blanket);             // folded blanket
    }
    if (D && W >= 1.15) {
      for (let a = -1; a <= 1; a += 2)
        p.put(a * (W * 0.22), 0.55, L / 2 - 0.34, W * 0.40, 0.14, 0.38, P.pillow, D ? { round: 0.06 } : null); // two pillows, plump
    } else {
      p.put(0, 0.55, L / 2 - 0.34, W - 0.34, 0.14, 0.38, P.pillow, D ? { round: 0.06 } : null);               // one pillow
    }
    if (D) {
      // SHAPED headboard: a recessed panel between two proud posts under a cap
      // rail. Three boxes instead of one slab, and the whole reason a bed reads
      // as furniture rather than a plinth when you walk in the door.
      p.put(0, 0.12, L / 2 + 0.05, W - 0.12, 0.72, 0.09, P.head, { solid: true, band: [0, 0.93], round: 0.02 });   // panel → 0.84 (the headboard's solid)
      // an UPHOLSTERED inset on the panel's face: the padded board you lean on
      p.put(0, 0.58, L / 2 + 0.0, W - 0.30, 0.22, 0.04, P.head, { round: 0.018 });
      for (let a = -1; a <= 1; a += 2)
        p.put(a * (W / 2 + 0.01), 0, L / 2 + 0.0525, 0.10, 0.92, 0.115, frame, { round: 0.016 });   // posts → 0.92 (their backs 1.5 cm in from the cap rail's)
      p.put(0, 0.84, L / 2 + 0.05, W + 0.14, 0.09, 0.15, P.head, { round: 0.025 });                 // cap rail → 0.93
    } else {
      p.put(0, 0.12, L / 2 + 0.06, W + 0.10, 0.83, 0.12, P.head, { solid: true, band: [0, 0.95] });   // headboard
    }
    // (opts.two: a couple's. Each has a half of it, and a blanket)
    const half = opts.two && W >= 1.3 ? W * 0.24 : 0;
    const rb = p.bed(L - 0.10, y + 0.55, "bed", top, half), rb2 = half ? p.bed(L - 0.10, y + 0.55, "bed", top, -half) : null;
    if (rb && D) { rb.under = { w: W, l: L, h: 0.24 }; if (CBZ.hideUnder) CBZ.hideUnder(rb); }
    /* WHAT THE BED IS MADE OF, for systems/bedcover.js: a sleeper gets a real
       cloth thrown over him, and the cloth has to land on THIS frame, mattress,
       duvet, fold, pillows and headboard, in THIS colour. Boxes are in the
       bed's frame — u across, y up from the mattress top (0.55), v toward the
       pillow — and every number is one the boxes above were drawn with. Filed
       by world position too: a queued anchor (furnishers that run before
       propuse.js) hands back no record to hang it on. */
    if (!opts.noAnchor) {
      const B = [];
      const box = (hw, y0, y1, v0, v1, uc) => B.push([(uc || 0) - hw, (uc || 0) + hw, y0, y1, v0, v1]);
      if (D) {
        box(W / 2, -0.31, -0.18, -L / 2, L / 2);                              // base + side rails
        box((W - 0.14) / 2, -0.23, 0, -(L - 0.16) / 2, (L - 0.16) / 2);        // mattress
        box((W - 0.08) / 2, -0.17, 0.06, -L / 2 + 0.06, L * 0.09);             // the baked duvet
        box((W - 0.07) / 2, 0.01, 0.11, L * 0.17 - 0.08, L * 0.17 + 0.08);     // turn-down fold
        box(W / 2 + 0.07, -0.43, 0.38, L / 2, L / 2 + 0.13);                   // headboard
      } else {
        box(W / 2, -0.55, -0.23, -L / 2, L / 2);
        box((W - 0.08) / 2, -0.23, 0, -(L - 0.10) / 2, (L - 0.10) / 2);
        box((W - 0.04) / 2, 0, 0.05, -L * 0.435, L * 0.115);
        box((W + 0.10) / 2, -0.43, 0.40, L / 2, L / 2 + 0.12);
      }
      if (D && W >= 1.15) for (let a = -1; a <= 1; a += 2) box(W * 0.20, 0, 0.14, L / 2 - 0.53, L / 2 - 0.15, a * W * 0.22);
      else box((W - 0.34) / 2, 0, 0.14, L / 2 - 0.53, L / 2 - 0.15);
      const spec = {
        boxes: B, color: D ? p.col("duvet") : P.blanket,
        clothW: W + 0.52, foot: -L / 2 - 0.22, topMax: L / 2 - 0.45,   // over the sides and the foot, short of the pillows
      };
      const own = function (o) { return Object.assign({}, spec, { boxes: B.map(function (b) { return [b[0] - o, b[1] - o, b[2], b[3], b[4], b[5]]; }), clothW: W / 2 + 0.3 }); };
      if (rb) rb.cover = half ? own(half) : spec;
      if (rb2) rb2.cover = own(-half);
      const wx0 = (opts.ox || 0) + x, wz0 = (opts.oz || 0) + z;
      (CBZ.bedCoverSpecs || (CBZ.bedCoverSpecs = new Map())).set(Math.round(wx0 * 20) + "," + Math.round(wz0 * 20), spec);
    }
    return p.done(W, L + 0.12, 0.95, top);
  };

  // LOUNGER — a flat sun bed: four short legs, a slatted deck at 0.34, and a
  // bolster at the head end. yaw points toward the HEAD, exactly like F.bed, so
  // a caller that can place a bed can place one of these with no new knowledge.
  //
  // IT IS DELIBERATELY FLAT. A real sun lounger's backrest ratchets up, and the
  // tempting thing to draw is the raised one — but the raised back is what the
  // lying body would clip straight through, and a lounger you can only stand
  // beside is a decoy. Flat deck + low bolster reads as "made up for lying on"
  // and is honest about what the body will actually do on it. The raised-back
  // pose belongs to F.deckchair, which is a SEAT and animates as one.
  // opts.len (default 1.95) · opts.wide (default 0.72).
  F.lounger = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.5, opts.len != null ? +opts.len : 1.95);
    const W = Math.max(0.55, opts.wide != null ? +opts.wide : 0.72);
    const p = pen("lounger", x, y, z, yaw, opts);
    const canvas = p.col("cloth"), frame = p.col("frame");
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      p.put(a * (W / 2 - 0.08), 0, b * (L / 2 - 0.22), 0.05, 0.24, 0.05, frame);   // legs
    p.put(0, 0.24, 0, W, 0.04, L, frame);                                          // rails
    // The deck carries the collider, floor to deck: a step you walk up onto.
    const top = p.put(0, 0.28, 0, W - 0.06, 0.06, L - 0.08, canvas, { solid: true, band: seatBand(0.34), round: det() ? 0.02 : null });  // deck → 0.34
    // SLAT SEAMS: three cross battens laid on the deck at the same 0.34, so a
    // sun lounger reads as a slatted frame instead of one canvas plank. Derived
    // from the length, never a magic spacing, so a long or short lounger both
    // come out evenly slatted.
    if (det()) for (let i = -1; i <= 1; i++)
      p.put(0, 0.32, i * (L * 0.24), W - 0.10, 0.02, 0.05, frame);
    p.put(0, 0.34, L / 2 - 0.26, W - 0.20, 0.10, 0.34, P.pillow, det() ? { round: 0.045 } : null);                   // head bolster
    p.bed(L - 0.08, y + 0.34, "lounger", top);
    return p.done(W, L, 0.44, top);
  };

  // DECKCHAIR — the folding canvas chair: a low seat at 0.38 and a raked back
  // stepped out of three slabs (boxes here are never rotated, so a rake is
  // drawn as a stagger). yaw = the direction the sitter LOOKS, so on a beach
  // you point it at the water and the body arrives facing the sea.
  F.deckchair = function (x, y, z, yaw, opts) {
    const p = pen("deckchair", x, y, z, yaw, opts);
    const canvas = p.col("cloth"), frame = p.col("frame");
    for (let a = -1; a <= 1; a += 2) {
      p.put(a * 0.27, 0, 0.24, 0.05, 0.40, 0.05, frame);        // front uprights
      p.put(a * 0.27, 0, -0.20, 0.05, 0.34, 0.05, frame);       // rear uprights (shorter)
      p.put(a * 0.27, 0.34, -0.30, 0.05, 0.62, 0.05, frame);    // back frame, staggered aft
    }
    const top = p.put(0, 0.32, 0.02, 0.58, 0.06, 0.56, canvas, { solid: true, band: seatBand(0.38) });  // seat → 0.38
    p.put(0, 0.37, -0.24, 0.54, 0.25, 0.10, canvas);            // back, lower panel: it joins the seat to the frame behind it
    p.put(0, 0.60, -0.30, 0.54, 0.24, 0.06, canvas, { solid: true, band: [0, 0.84] });   // back, upper panel
    p.seat(0, 0.02, yaw, "deck", 0.38, top);
    return p.done(0.60, 0.68, 0.96, top);
  };

  // ======================================================================
  //  WORK SURFACES
  // ======================================================================

  // A FLAT-PANEL MONITOR on a worktop at `top`, its glass facing -forward (the
  // worker). A slim panel with a thin bezel and a deeper chin, a rear housing,
  // a neck and a foot that sits ON the desk: the old one was a 5 cm slab on a
  // cube with its glass hovering 2.5 cm in front of it (to dodge z-fighting),
  // which from the side read as two floating plates. The glass now sits 3 mm
  // proud of the bezel: separated, so it cannot fight, and flush to the eye.
  function monitor(p, lat, fwd, top, wide) {
    const hgt = wide * 0.6;
    p.put(lat, top, fwd + 0.03, 0.24, 0.012, 0.18, P.bezel, { round: 0.005 });                      // foot
    p.put(lat, top + 0.012, fwd + 0.055, 0.05, 0.16, 0.03, P.bezel, { round: 0.01 });               // neck
    p.put(lat, top + 0.10, fwd + 0.03, wide * 0.55, hgt * 0.62, 0.035, P.bezel, { round: 0.014 });   // rear housing
    p.put(lat, top + 0.08, fwd, wide, hgt, 0.022, P.bezel, { round: 0.006 });                       // the panel
    p.put(lat, top + 0.08 + 0.028, fwd - 0.011 - 0.003 - 0.002, wide - 0.03, hgt - 0.045, 0.004, P.screen,
      { emissive: P.screen, ei: 0.35, screen: CBZ.screens && CBZ.screens.pick(p.wx(lat, fwd), p.wz(lat, fwd), "office") });                                         // glass, chin below it
  }

  // DESK — worktop 0.74, drawer pedestal, modesty panel, monitor facing the
  // worker, and a CHAIR BEHIND IT facing the desk (yaw = the worker's look
  // direction, so the desk's public face is the +forward side).
  F.desk = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.0, opts.len != null ? +opts.len : 1.5);
    const D = Math.max(0.6, opts.deep != null ? +opts.deep : 0.75);
    const p = pen("desk", x, y, z, yaw, opts);
    const DT = det();
    p.put(-(L / 2 - 0.26), 0.02, 0, 0.46, 0.64, D - 0.10, P.desk, DT ? { round: 0.006 } : null);
    if (DT) {
      // THREE DRAWER FACES on the pedestal, facing the worker (-forward), each
      // with a handle. A pedestal with no lines on it is a filing box; the
      // horizontal splits are what say "desk" from across a room.
      for (let i = 0; i < 3; i++) {
        p.put(-(L / 2 - 0.26), 0.08 + i * 0.19, -(D - 0.10) / 2 - 0.012, 0.40, 0.17, 0.03, P.metalD, { round: 0.005 });
        p.put(-(L / 2 - 0.26), 0.14 + i * 0.19, -(D - 0.10) / 2 - 0.035, 0.16, 0.03, 0.03, P.shelf, { round: 0.012 });
      }
    }
    p.put(L / 2 - 0.05, 0.02, 0, 0.08, 0.66, D - 0.14, P.chair, DT ? { round: 0.012 } : null);           // end leg
    if (DT) p.put(L / 2 - 0.05, 0, 0, 0.10, 0.02, D - 0.10, P.chair, { round: 0.008 });                  // its foot rail
    p.put(0, 0.16, D / 2 - 0.05, L - 0.14, DT ? 0.46 : 0.50, 0.06, P.desk, DT ? { round: 0.008 } : null);   // modesty panel (up to the apron rail, not behind it)
    // APRON SHADOW: a dark recessed rail tucked under the worktop's front lip.
    // The worktop already oversails it by 4cm, so the rail is never lit the way
    // the top is and the top reads as a separate, floating slab.
    if (DT) p.put(0, 0.62, D / 2 - 0.05, L - 0.08, 0.06, 0.06, P.chair);
    const top = p.put(0, 0.68, 0, L, 0.06, D, P.worktop, { solid: true, band: [0, 0.74], round: DT ? 0.008 : null });   // worktop → 0.74 (the whole desk is solid)
    if (DT) {
      p.put(0, 0.74, -0.02, 0.44, 0.02, 0.15, P.bezel, { round: 0.006 });   // keyboard, worker side
      p.put(0, 0.755, -0.02, 0.41, 0.004, 0.12, P.shelf);                    // its key field
      p.put(0.32, 0.74, -0.03, 0.065, 0.03, 0.11, P.bezel, { round: 0.014 });   // mouse
      p.put(-0.45, 0.74, -0.12, 0.08, 0.10, 0.08, P.pillow, { cyl: 1.12 });    // a mug
    }
    monitor(p, 0, D / 2 - 0.22, 0.74, 0.60);
    // the TASK chair behind the desk, facing it (= facing along yaw, over the top)
    const so = sub(opts, p);
    const cr = F.taskChair(p.wx(0, -(D / 2 + 0.42)), y, p.wz(0, -(D / 2 + 0.42)), yaw, so);
    for (let i = 0; i < cr.seats.length; i++) p.seats.push(cr.seats[i]);
    return p.done(L, D + 0.94, 1.20, top);
  };

  // TABLE — worktop 0.74 on an apron and four legs, with opts.seats (default 4)
  // chairs ringed around it, every one facing the centre. opts.len / opts.deep.
  F.table = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.8, opts.len != null ? +opts.len : 1.6);
    const D = Math.max(0.6, opts.deep != null ? +opts.deep : 0.9);
    const n = Math.max(0, opts.seats != null ? (opts.seats | 0) : 4);
    const p = pen("table", x, y, z, yaw, opts);
    const wood = p.col("wood");
    const DT = det();
    // Legs run up to the underside of the top with the apron framed between
    // them (a table is a frame and a board), and the board is 35 mm thick:
    // the old 8 cm top on 8 cm posts over a slab apron was a butcher's block,
    // which is exactly the "chunky blocks" read.
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      p.put(a * (L / 2 - 0.09), 0, b * (D / 2 - 0.08), DT ? 0.055 : 0.08, DT ? 0.705 : 0.56, DT ? 0.055 : 0.08, wood, DT ? { cyl: 1.3 } : null);   // turned, tapering legs
    if (DT) {
      for (let b = -1; b <= 1; b += 2)
        p.put(0, 0.61, b * (D / 2 - 0.08), L - 0.24, 0.09, 0.025, P.darkwood, { round: 0.005 });       // long aprons
      for (let a = -1; a <= 1; a += 2)
        p.put(a * (L / 2 - 0.09), 0.61, 0, 0.025, 0.09, D - 0.22, P.darkwood, { round: 0.005 });       // end aprons, between the legs (not into their tops)
      p.put(0, 0.665, 0, L - 0.2, 0.03, D - 0.2, P.darkwood, { solid: true, band: [0, 0.74] });   // under-frame (collider)
    } else {
      p.put(0, 0.56, 0, L - 0.16, 0.10, D - 0.16, wood, { solid: true, band: [0, 0.74] });   // apron
    }
    const top = DT ? p.put(0, 0.705, 0, L, 0.035, D, wood, { round: 0.01 }) : p.put(0, 0.66, 0, L, 0.08, D, wood);   // top → 0.74, eased edge
    // ring: half the chairs down each long side, the remainder at the +x end
    // (opts.side 1 / -1: every chair on that one long side, the other against a wall)
    const one = opts.side > 0 ? 1 : opts.side < 0 ? -1 : 0;
    const perSide = one ? n : Math.floor(n / 2), ends = one ? 0 : n - perSide * 2;
    const so = sub(opts, p);
    so.frameCol = opts.frameCol != null ? opts.frameCol : wood;          // the chairs are the table's set
    const place = function (lat, fwd, face) {
      const cr = F.chair(p.wx(lat, fwd), y, p.wz(lat, fwd), face, so);
      for (let i = 0; i < cr.seats.length; i++) p.seats.push(cr.seats[i]);
    };
    for (let i = 0; i < perSide; i++) {
      const lat = -L / 2 + L * (i + 0.5) / perSide;
      if (one >= 0) place(lat, D / 2 + 0.42, yaw + Math.PI);      // far side looks back along -fwd
      if (one <= 0) place(lat, -(D / 2 + 0.42), yaw);             // near side looks along +fwd
    }
    for (let e = 0; e < ends; e++)
      place((e === 0 ? 1 : -1) * (L / 2 + 0.42), 0, yaw + (e === 0 ? -HALF_PI : HALF_PI));
    return p.done(L, D, 0.74, top);
  };

  // COFFEE — the LOW OCCASIONAL TABLE, and the second documented hole in this
  // kit: world/lounge.js left its coffee table as authored boxes with a comment
  // saying so, and world/roombuild.js's lounge program had to fake one with a
  // DINING-height F.table (0.74) parked in front of a 0.40 sofa cushion — a
  // table taller than the seat backs of the people using it.
  //
  // Top 0.40: shin height, level with the sofa cushion it serves, which is the
  // real-world relationship (a coffee table is drawn at seat height, never at
  // worktop height). NO seats — nothing sits at one — and no `opts.seats` knob,
  // because the ring belongs to F.table. opts.len (1.1) · opts.deep (0.60).
  // A lower magazine shelf gives it the two-plane silhouette that reads as a
  // piece of furniture rather than a low platform.
  F.coffee = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.6, opts.len != null ? +opts.len : 1.1);
    const D = Math.max(0.4, opts.deep != null ? +opts.deep : 0.60);
    const p = pen("coffee", x, y, z, yaw, opts);
    const wood = p.col("wood");
    const DT = det();
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      p.put(a * (L / 2 - 0.09), 0, b * (D / 2 - 0.08), 0.06, 0.35, 0.06, wood, DT ? { round: 0.014 } : null);
    if (DT) p.put(0, 0.13, 0, L - 0.16, 0.04, D - 0.14, P.darkwood, { round: 0.008 });        // magazine shelf, housed in the legs
    // The top oversails the legs by 9cm and carries a SHIN-HIGH collider only:
    // a coffee table between a sofa and a screen is an obstacle you step round,
    // never a wall, and never something the body can stand on.
    const top = p.put(0, 0.35, 0, L, 0.05, D, wood, { solid: true, band: [0, 0.40], round: DT ? 0.012 : null });   // top → 0.40
    if (DT) {
      p.put(0, 0.30, 0, L - 0.10, 0.04, D - 0.12, P.darkwood);        // apron shadow under the lip (its top 1 cm below the legs', never in their plane)
      // a book and a bowl on the top: a coffee table with nothing on it is a
      // showroom
      p.put(-L * 0.22, 0.40, 0.02, 0.24, 0.035, 0.17, P.linen, { round: 0.004 });
      p.put(L * 0.2, 0.40, -0.03, 0.2, 0.06, 0.2, P.pot, { cyl: 1.6 });
    }
    return p.done(L, D, 0.40, top);
  };

  // COUNTER — a SERVED-FROM counter: worktop 0.92, kick recess, customer-side
  // bumper rail, and a till facing the staff side (-forward). opts.len (2.6).
  // No seats unless opts.stools — then floor(len/0.9) stools on the customer
  // side, each facing the counter.
  F.counter = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.9, opts.len != null ? +opts.len : 2.6);
    const D = Math.max(0.5, opts.deep != null ? +opts.deep : 0.75);
    const p = pen("counter", x, y, z, yaw, opts);
    p.put(0, 0, 0, L - 0.12, 0.12, D - 0.14, P.chair);                       // kick recess
    const DT = det();
    p.put(0, 0.12, 0, L, 0.74, D, P.desk, { solid: true, band: [0, 0.92], round: DT ? 0.008 : null });      // body
    if (DT) {
      // the customer face in PANELS (the shopfitter's joints), not one slab
      const np = Math.max(1, Math.round(L / 0.65)), pw = L / np;
      for (let i = 1; i < np; i++) p.put(-L / 2 + pw * i, 0.16, D / 2 + 0.001, 0.008, 0.64, 0.006, P.chair);
    }
    const top = p.put(0, 0.86, 0, L + 0.08, 0.06, D + 0.10, P.worktop, DT ? { round: 0.012 } : null);      // worktop → 0.92
    p.put(0, 0.60, D / 2 + 0.06, L, 0.06, 0.04, P.worktop, DT ? { round: 0.018 } : null);                  // customer-side rail
    if (DT) for (let a = -1; a <= 1; a += 2) p.put(a * (L / 2 - 0.15), 0.6, D / 2 + 0.025, 0.03, 0.03, 0.06, P.shelf, { round: 0.01 });   // its stand-offs, from the body to the rail
    p.put(L / 2 - 0.42, 0.92, -0.05, 0.34, 0.22, 0.28, P.bezel, DT ? { round: 0.02 } : null);             // till
    p.put(L / 2 - 0.42, 0.96, -0.19 - SCREEN_GAP - 0.01, 0.26, 0.14, 0.02, P.screen,
      { emissive: P.screen, ei: 0.35, screen: "till" });                                  // staff-facing glass
    if (opts.stools) {
      const n = Math.max(1, Math.floor(L / 0.9));
      const so = sub(opts, p);
      for (let i = 0; i < n; i++) {
        const lat = -L / 2 + L * (i + 0.5) / n;
        const sr = F.stool(p.wx(lat, D / 2 + 0.50), y, p.wz(lat, D / 2 + 0.50), yaw + Math.PI, so);
        for (let j = 0; j < sr.seats.length; j++) p.seats.push(sr.seats[j]);
      }
    }
    return p.done(L + 0.08, D + 0.10, 1.14, top);
  };

  // ======================================================================
  //  STORAGE + LIGHT
  // ======================================================================

  // SHELF — a storage rack: plinth, back panel, two uprights, three boards and
  // a cap. opts.len (1.8) · opts.deep (0.5) · opts.h (2.0). One full-height
  // collider so it reads as a wall of stock, not a step.
  F.shelf = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.8, opts.len != null ? +opts.len : 1.8);
    const D = Math.max(0.35, opts.deep != null ? +opts.deep : 0.5);
    const H = Math.max(1.0, opts.h != null ? +opts.h : 2.0);
    const p = pen("shelf", x, y, z, yaw, opts);
    p.put(0, 0, 0, L, 0.30, D, P.metal, { solid: true, colH: H });          // plinth (collider = whole rack)
    p.put(0, 0.30, -(D / 2 - 0.03), L, H - 0.35, 0.06, P.metal);            // back panel, up to the cap
    for (let a = -1; a <= 1; a += 2)
      p.put(a * (L / 2 - 0.03), 0.30, 0, 0.06, H - 0.35, D, P.metal, det() ? { round: 0.006 } : null);       // uprights, up to the cap
    const gap = (H - 0.35) / 4;
    for (let i = 1; i <= 3; i++) {
      p.put(0, 0.30 + gap * i, 0, L - 0.12, 0.05, D - 0.06, P.shelf, det() ? { round: 0.005 } : null);       // boards
      if (det()) p.put(0, 0.30 + gap * i - 0.02, D / 2 - 0.04, L - 0.12, 0.02, 0.02, P.metal);   // the stiffening lip under each
    }
    const top = p.put(0, H - 0.05, 0, L + 0.02, 0.05, D + 0.02, P.shelf, det() ? { round: 0.006 } : null);   // cap → H, oversailing the uprights by 1 cm
    return p.done(L, D, H, top);
  };

  // LOCKER — opts.n (default 3) doors of 0.42 each, 1.9 tall.
  F.locker = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const n = Math.max(1, opts.n != null ? (opts.n | 0) : 3);
    const H = Math.max(1.2, opts.h != null ? +opts.h : 1.9);
    const D = 0.5, W = n * 0.42;
    const p = pen("locker", x, y, z, yaw, opts);
    const DT = det();
    p.put(0, 0, 0, W, H, D, P.metal, { solid: true, round: DT ? 0.006 : null });   // carcass
    for (let i = 0; i < n; i++) {
      const lat = -W / 2 + 0.42 * (i + 0.5);
      p.put(lat, 0.08, D / 2 - 0.005, 0.38, H - 0.16, 0.02, P.metalD, DT ? { round: 0.004 } : null);       // door face
      p.put(lat + 0.14, H * 0.52, D / 2 + 0.02, 0.03, 0.16, 0.03, P.shelf, DT ? { round: 0.01 } : null);  // handle
      if (DT) {
        // the pressed VENT LOUVRES top and bottom, and the number plate
        for (let k = 0; k < 4; k++) {
          p.put(lat, H - 0.24 + k * 0.035, D / 2 + 0.006, 0.2, 0.012, 0.006, P.bezel);
          p.put(lat, 0.16 + k * 0.035, D / 2 + 0.006, 0.2, 0.012, 0.006, P.bezel);
        }
        p.put(lat, H - 0.32, D / 2 + 0.007, 0.07, 0.035, 0.004, P.worktop);
      }
    }
    return p.done(W, D, H, y + H);
  };

  // WARDROBE — a home's hanging cupboard, the domestic twin of F.locker (which
  // is steel, and in a bedroom reads as a locker room). Recessed plinth, a
  // timber carcass, opts.n doors (default from the width) with a shadow gap
  // between each, a bar pull per door and a cornice. opts.len (1.2) ·
  // opts.h (2.0) · opts.deep (0.6). One full-height collider.
  F.wardrobe = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.6, opts.len != null ? +opts.len : 1.2);
    const H = Math.max(1.4, opts.h != null ? +opts.h : 2.0);
    const D = Math.max(0.45, opts.deep != null ? +opts.deep : 0.6);
    const n = Math.max(1, opts.n != null ? (opts.n | 0) : Math.round(L / 0.5));
    const p = pen("wardrobe", x, y, z, yaw, opts);
    const wood = p.col("wood");
    p.put(0, 0, -0.02, L - 0.06, 0.08, D - 0.08, P.darkwood);                   // plinth, set back
    p.put(0, 0.08, 0, L, H - 0.12, D, wood, { solid: true, band: [0, H], round: det() ? 0.006 : null });   // carcass
    p.put(0, H - 0.04, 0.01, L + 0.04, 0.04, D + 0.03, wood, det() ? { round: 0.012 } : null);                   // cornice
    const dw = L / n;
    for (let i = 0; i < n; i++) {
      const lat = -L / 2 + dw * (i + 0.5);
      p.put(lat, 0.10, D / 2 + 0.006, dw - 0.008, H - 0.16, 0.012, wood, det() ? { round: 0.004 } : null);       // door face
      if (det()) p.put(lat, 0.25, D / 2 + 0.013, dw - 0.12, H - 0.46, 0.006, wood, { round: 0.003 });   // the raised field of the door
      const side = (i % 2 === 0) ? 1 : -1;                                     // pulls meet at the pair's joint
      p.put(lat + side * (dw / 2 - 0.05), H * 0.42, D / 2 + 0.025, 0.018, 0.28, 0.02, P.shelf, det() ? { cyl: 1 } : null);
    }
    if (det()) for (let i = 1; i < n; i++)
      p.put(-L / 2 + dw * i, 0.10, D / 2 + 0.004, 0.006, H - 0.16, 0.006, P.darkwood);   // the shadow gap
    // big enough to stand in (city/hiding.js); filed where it stands in the world, a turned house's too
    if (!opts.noAnchor && CBZ.hideIn && L >= 0.85 && H >= 1.85 && D >= 0.48) {
      const an = opts.frameYaw || 0, ca = Math.cos(an), sa = Math.sin(an);
      CBZ.hideIn((opts.ox || 0) + x * ca + z * sa, y + (opts.oy || 0), (opts.oz || 0) - x * sa + z * ca, (yaw || 0) + an, L, D, H, opts.lot || null);
    }
    return p.done(L, D + 0.04, H, y + H);
  };

  // CREDENZA — the low storage piece under a boardroom screen or behind an
  // executive desk: set-back plinth, a timber carcass, opts.n doors with shadow
  // gaps and slim pulls, and a top that oversails by 2 cm. opts.len (1.8) ·
  // opts.h (0.72) · opts.deep (0.48). No seats; a waist-high collider.
  F.credenza = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.8, opts.len != null ? +opts.len : 1.8);
    const H = Math.max(0.5, opts.h != null ? +opts.h : 0.72);
    const D = Math.max(0.35, opts.deep != null ? +opts.deep : 0.48);
    const n = Math.max(2, opts.n != null ? (opts.n | 0) : Math.round(L / 0.45));
    const p = pen("credenza", x, y, z, yaw, opts);
    const wood = p.col("wood");
    p.put(0, 0, -0.03, L - 0.08, 0.07, D - 0.08, P.darkwood);                          // plinth
    p.put(0, 0.07, 0, L - 0.02, H - 0.105, D - 0.02, wood, { solid: true, band: [0, H], round: det() ? 0.005 : null });   // carcass
    const top = p.put(0, H - 0.035, 0, L + 0.02, 0.035, D + 0.01, wood, det() ? { round: 0.01 } : null);               // top → H
    const dw = (L - 0.02) / n;
    for (let i = 0; i < n; i++) {
      const lat = -(L - 0.02) / 2 + dw * (i + 0.5);
      p.put(lat, 0.08, (D - 0.02) / 2 + 0.004, dw - 0.008, H - 0.13, 0.01, wood, det() ? { round: 0.003 } : null);      // door
      p.put(lat + ((i % 2) ? -1 : 1) * (dw / 2 - 0.04), H * 0.5, (D - 0.02) / 2 + 0.018, 0.012, 0.16, 0.014, P.shelf, det() ? { cyl: 1 } : null);
    }
    if (det()) for (let i = 1; i < n; i++)
      p.put(-(L - 0.02) / 2 + dw * i, 0.08, (D - 0.02) / 2 + 0.004, 0.006, H - 0.13, 0.006, P.darkwood);   // 7 mm off the carcass
    return p.done(L + 0.02, D + 0.01, H, top);
  };

  /* A FIG IN A POT, stem and leaves apart (two paints), four of them, in lists of four-cornered faces about the foot of the stem: [12 numbers of
     the corners, 3 of the way it faces]. A leaf is folded along its rib and has two sides; it faces out of the crown, so the crown is lit as
     one round thing. Every leaf begins on its limb and every limb on the stem. */
  const FICUS = new Map();
  function ficus(v, s) {
    const key = v + "|" + Math.round(s * 100); let T = FICUS.get(key); if (T) return T;
    const wood = [], leaf = [], rnd = function (i) { const q = Math.sin(i * 127.1 + v * 311.7) * 43758.5453; return q - Math.floor(q); };
    const norm = function (a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    const cross = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
    const put = function (L, a, b, c, d, n) { L.push([a[0] * s, a[1] * s, a[2] * s, b[0] * s, b[1] * s, b[2] * s, c[0] * s, c[1] * s, c[2] * s, d[0] * s, d[1] * s, d[2] * s, n[0], n[1], n[2]]); };
    const bar = function (a, b, r0, r1, k) {                    // a round-ish stick of k sides
      const u = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), e = norm(cross(u, Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), f = cross(u, e);
      const at = function (o, r, w) { return [o[0] + (e[0] * Math.cos(w) + f[0] * Math.sin(w)) * r, o[1] + (e[1] * Math.cos(w) + f[1] * Math.sin(w)) * r, o[2] + (e[2] * Math.cos(w) + f[2] * Math.sin(w)) * r]; };
      for (let i = 0; i < k; i++) { const w = i / k * 6.2832, x = (i + 1) / k * 6.2832, m = (w + x) / 2; put(wood, at(a, r0, w), at(a, r0, x), at(b, r1, x), at(b, r1, w), norm([e[0] * Math.cos(m) + f[0] * Math.sin(m), e[1] * Math.cos(m) + f[1] * Math.sin(m), e[2] * Math.cos(m) + f[2] * Math.sin(m)])); }
    };
    const heart = [0, 1.12, 0];
    const leafAt = function (o, dir, L) {
      dir = norm(dir); let side = cross(dir, [0, 1, 0]); side = Math.hypot(side[0], side[1], side[2]) < 0.05 ? [1, 0, 0] : norm(side); const up = cross(side, dir), W = L * 0.34;
      const pt = function (t, w, h) { return [o[0] + dir[0] * t * L + side[0] * w + up[0] * h, o[1] + dir[1] * t * L + side[1] * w + up[1] * h - 0.5 * L * t * t, o[2] + dir[2] * t * L + side[2] * w + up[2] * h]; };
      const mid = pt(0.55, 0, -0.02), tip = pt(1, 0, 0), l = pt(0.58, -W, 0.02), r = pt(0.58, W, 0.02), n = norm([mid[0] - heart[0], (mid[1] - heart[1]) * 0.8 + 0.3, mid[2] - heart[2]]);
      put(leaf, o, l, tip, mid, n); put(leaf, o, mid, tip, r, n); put(leaf, o, mid, tip, l, n); put(leaf, o, r, tip, mid, n);
    };
    const S = [[0, 0, 0], [0.02 * (rnd(1) - 0.5), 0.5, 0.03 * (rnd(2) - 0.5)], [0.09 * (rnd(3) - 0.5), 1.0, 0.09 * (rnd(4) - 0.5)], [0.1 * (rnd(5) - 0.5), 1.46, 0.1 * (rnd(6) - 0.5)]], R = [0.021, 0.017, 0.012, 0.006];
    for (let i = 0; i < 3; i++) bar(S[i], S[i + 1], R[i], R[i + 1], 5);
    const stem = function (y) { const i = y < 0.5 ? 0 : y < 1.0 ? 1 : 2; return lerp(S[i], S[i + 1], (y - S[i][1]) / (S[i + 1][1] - S[i][1])); };
    const nl = det() ? 6 : 4;
    for (let k = 0; k < 12; k++) {
      const y = 0.46 + k * 0.085, a = k * 2.39996 + rnd(20 + k) * 0.5, len = 0.1 + 0.2 * Math.sin(Math.PI * Math.min(1, (y - 0.25) / 1.4)) + 0.05 * rnd(30 + k), o = stem(y);
      const e = [o[0] + Math.cos(a) * len, y + 0.12 + 0.12 * rnd(40 + k), o[2] + Math.sin(a) * len]; bar(o, e, 0.008, 0.004, 3);
      for (let q = 0; q < nl; q++) { const t = 0.3 + 0.7 * q / (nl - 1), b = a + (q === nl - 1 ? 0 : (q & 1 ? 1 : -1) * (0.55 + 0.9 * rnd(k * 9 + q))); leafAt(lerp(o, e, t), [Math.cos(b), -0.55 + 1.3 * rnd(60 + k * 7 + q), Math.sin(b)], 0.24 + 0.06 * rnd(90 + k * 5 + q)); }
    }
    for (let q = 0; q < 7; q++) { const b = q * 2.4 + v, t = 0.7 + 0.05 * q; leafAt(lerp(S[2], S[3], Math.min(1, t)), [Math.cos(b), 0.15 + 0.2 * q, Math.sin(b)], 0.24); }
    T = { wood: { faces: wood }, leaf: { faces: leaf } }; for (const k of ["wood", "leaf"]) T[k].geo = function () { return T[k].g || (T[k].g = facesGeo(T[k].faces, "ficus" + key)); };
    FICUS.set(key, T); return T;
  }
  /* A SNAKE PLANT, blades and their pale margins apart: a rosette of stiff blades out of one crown, each folded along its middle, turned a
     little on itself, bent outwards and drawn to a point. */
  const SNAKE = new Map();
  function snake(v, s) {
    const key = v + "|" + Math.round(s * 100); let T = SNAKE.get(key); if (T) return T;
    const leaf = [], edge = [], full = det(), n = full ? 11 : 8, m = full ? 6 : 4, rnd = function (i) { const q = Math.sin(i * 127.1 + v * 311.7 + 9.1) * 43758.5453; return q - Math.floor(q); };
    const W = [0.55, 0.85, 1, 0.95, 0.72, 0.4, 0.03], half = function (t) { const u = t * 6, i = Math.min(5, Math.floor(u)); return W[i] + (W[i + 1] - W[i]) * (u - i); };
    const quad = function (L, a, b, c, d, n0, side) { const q = side > 0 ? [a, b, c, d] : [d, c, b, a]; L.push([].concat(q[0], q[1], q[2], q[3], [n0[0] * -side, n0[1] * -side, n0[2] * -side])); };
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + rnd(i) * 0.4, r0 = (0.012 + 0.045 * Math.sqrt(i / n)) * s, H = (0.82 - 0.42 * i / n + 0.16 * rnd(i + 20)) * s, w0 = (0.026 + 0.012 * rnd(i + 40)) * s, lean = (0.03 + 0.2 * i / n) * s, tw = (rnd(i + 60) - 0.5) * 1.1;
      const row = function (k) {
        const t = k / m, f = a + HALF_PI + tw * t, R = r0 + lean * t * t, c = [Math.cos(a) * R, H * t, Math.sin(a) * R], u = [Math.cos(f), 0, Math.sin(f)], o = [Math.cos(f - HALF_PI), 0.12, Math.sin(f - HALF_PI)], w = w0 * half(t), d = w * 0.38;
        const at = function (q) { return [c[0] + u[0] * w * q + o[0] * d * Math.abs(q), c[1], c[2] + u[2] * w * q + o[2] * d * Math.abs(q)]; };
        return { l: at(-0.86), m: at(0), r: at(0.86), L: at(-1), R: at(1), nl: [o[0] + u[0] * 0.35, o[1], o[2] + u[2] * 0.35], nr: [o[0] - u[0] * 0.35, o[1], o[2] - u[2] * 0.35] };
      };
      for (let k = 0, p = row(0); k < m; k++) {
        const q = row(k + 1);
        for (const e of [1, -1]) { quad(leaf, p.l, p.m, q.m, q.l, p.nl, -e); quad(leaf, p.m, p.r, q.r, q.m, p.nr, -e); quad(edge, p.L, p.l, q.l, q.L, p.nl, -e); quad(edge, p.r, p.R, q.R, q.r, p.nr, -e); }
        p = q;
      }
    }
    T = { leaf: { faces: leaf }, edge: { faces: edge } }; for (const k of ["leaf", "edge"]) T[k].geo = function () { return T[k].g || (T[k].g = facesGeo(T[k].faces, "snake" + key)); };
    SNAKE.set(key, T); return T;
  }
  function facesGeo(L, tag) {
    const T3 = window.THREE; if (!T3) return null; const n = L.length, P2 = new Float32Array(n * 12), N = new Float32Array(n * 12), I = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 12; k++) { P2[i * 12 + k] = L[i][k]; N[i * 12 + k] = L[i].length > 15 ? L[i][12 + k] : L[i][12 + k % 3]; } const b = i * 4; I.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6); }
    const g = new T3.BufferGeometry(); g.setAttribute("position", new T3.BufferAttribute(P2, 3)); g.setAttribute("normal", new T3.BufferAttribute(N, 3)); g.setIndex(new T3.BufferAttribute(I, 1)); g._shared = true; g._furnShape = tag; return g;
  }
  // A TURNED POT and the earth in it, lists of faces as the plants are
  const POTS = new Map();
  function pot(w, h) {
    const key = Math.round(w * 200) + "|" + Math.round(h * 200); let T = POTS.get(key); if (T) return T;
    const n = det() ? 24 : 12, R = w / 2, clay = [], soil = [], out = [[0.70, 0], [0.72, 0.02], [0.95, 0.83], [1.06, 0.84], [1.09, 0.87], [1.09, 0.96], [1.06, 0.995], [1.0, 1], [0.95, 0.985], [0.93, 0.93]];
    const P2 = function (q, a) { return [Math.sin(a) * q[0] * R, q[1] * h, Math.cos(a) * q[0] * R]; }, nm = function (i, a) { const p = out[Math.max(0, i - 1)], q = out[Math.min(out.length - 1, i + 1)], x = (q[1] - p[1]) * h, y = (p[0] - q[0]) * R, l = Math.hypot(x, y) || 1; return [Math.sin(a) * x / l, y / l, Math.cos(a) * x / l]; };
    for (let j = 0; j < n; j++) {
      const a = j / n * 2 * Math.PI, b = (j + 1) / n * 2 * Math.PI; for (let i = 0; i + 1 < out.length; i++) clay.push([].concat(P2(out[i], a), P2(out[i], b), P2(out[i + 1], b), P2(out[i + 1], a), nm(i, a), nm(i, b), nm(i + 1, b), nm(i + 1, a)));
      if (j % 2 === 0) { const c = (j + 2) / n * 2 * Math.PI, q = [0.94, 0.94]; soil.push([].concat([0, h * 0.955, 0], P2(q, a), P2(q, b), P2(q, c), [0, 1, 0])); }
    }
    T = { clay: { faces: clay }, soil: { faces: soil } }; for (const k of ["clay", "soil"]) T[k].geo = function () { return T[k].g || (T[k].g = facesGeo(T[k].faces, "pot" + key)); };
    POTS.set(key, T); return T;
  }
  // PLANTER — a potted plant, drawn as a plant and not as green cubes stacked
  // on a brown cube. opts.kind:
  //   "snake"  sansevieria: a rosette of stiff blades (the default, desks and sills)
  //   "tree"   a ficus / fiddle-leaf in a big pot: trunk, and ~30 small leaf
  //            plates set round it in a phyllotaxis spiral, bushiest mid-height
  // opts.s scale (1 = a 0.95 m snake plant / a 1.7 m tree) · opts.pot colour.
  // Deterministic: the leaf jitter is CBZ.hash01 of the position.
  F.planter = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const s = Math.max(0.3, opts.s != null ? +opts.s : 1);
    const tree = opts.kind === "tree";
    const p = pen("planter", x, y, z, yaw, opts);
    const potC = opts.pot != null ? opts.pot : P.pot;
    const h = function (i, k) { return CBZ.hash01 ? CBZ.hash01(x * 3.1 + i * 1.7, z * 2.3 - i * 0.9, 0x91A + k) : ((i * 0.618 + k * 0.31) % 1); };
    const pw = (tree ? 0.42 : 0.26) * Math.min(1.2, s), ph = (tree ? 0.44 : 0.28) * Math.min(1.2, s);
    // the pot: turned, foot to rolled rim, the soil a little down inside it, over the drum that is solid
    p.put(0, 0.004, 0, pw * 0.64, ph * 0.9, pw * 0.64, potC, { solid: true, colH: ph * 0.92, cyl: 1 });
    const T0 = pot(pw, ph), soilTop = ph * 0.94;
    if (!(p.form(0, 0, 0, 0.03, T0.clay, potC) && p.form(0, 0, 0, 0.034, T0.soil, P.soil))) {      // (a host that only knows boxes)
      p.put(0, ph * 0.1, 0, pw, ph * 0.8, pw, potC); p.put(0, ph * 0.9, 0, pw + 0.03, ph * 0.03, pw + 0.03, potC); p.put(0, ph * 0.93, 0, pw - 0.03, ph * 0.01, pw - 0.03, P.soil);
    }
    const y0 = soilTop;                                   // the stems and the trunk stand ON the soil
    const greens = [P.leaf, P.leaf2, P.leaf3];
    if (!tree) {
      const T = snake(Math.floor(h(1, 1) * 3), s), g = greens[Math.floor(h(0, 1) * 3) % 3];
      if (!(p.form(0, y0 - 0.01, 0, 0.03, T.leaf, g) && p.form(0, y0 - 0.01, 0, 0.034, T.edge, 0xb9b766))) {
        // (a host that only knows boxes)
        for (let i = 0; i < 9; i++) { const a = i * 2.39996, r = (0.02 + (i % 3) * 0.035) * s, bh = (0.38 + 0.45 * h(i, 1)) * s, bw = 0.06 * s; p.put(Math.cos(a) * r, y0, Math.sin(a) * r, i & 1 ? bw : 0.012, bh, i & 1 ? 0.012 : bw, greens[i % 3]); }
      }
      return p.done(pw + 0.03, pw + 0.03, y0 + 0.95 * s, y + ph);
    }
    const TH = 1.7 * s;
    /* THE TREE IS ONE THING: a stem, limbs that leave it, twigs of leaves that hang on the limbs (ficus(), above). It was a stick with
       flat green squares standing free in the air round it (the Oval Office, either side of the fireplace). ONE GREEN a tree. */
    const green = greens[Math.floor(h(0, 9) * 3) % 3], v = Math.floor(h(1, 9) * 4), T = ficus(v, s);
    if (!(p.form(0, y0 - 0.02, 0, 0.03, T.wood, P.trunk) && p.form(0, y0 - 0.02, 0, 0.034, T.leaf, green))) {
      // (a host that only knows boxes: the same tree out of them, every leaf laid across its limb)
      p.put(0, y0, 0, 0.035, TH * 0.9, 0.035, P.trunk);
      for (let i = 0; i < 9; i++) {
        const ly = y0 + TH * (0.38 + 0.065 * i), L = (0.5 - Math.abs(i - 3) * 0.05) * s, a = i & 1;
        p.put(0, ly, 0, a ? L : 0.014, 0.014, a ? 0.014 : L, P.trunk);
        for (const e of [-1, 0, 1]) p.put(a ? e * L * 0.42 : 0, ly - 0.05 * s, a ? 0 : e * L * 0.42, a ? 0.2 * s : 0.24 * s, 0.1 * s, a ? 0.24 * s : 0.2 * s, green);
      }
    }
    return p.done(0.6 * s, 0.6 * s, y0 + TH, y + ph);
  };

  // LAMP — base, pole, emissive shade. PURPOSE = light (no yaw: a lamp has no
  // front). opts.h (default 1.55) · opts.ei (glow strength).
  F.lamp = function (x, y, z, opts) {
    opts = opts || {};
    const H = Math.max(0.4, opts.h != null ? +opts.h : 1.55);
    const p = pen("lamp", x, y, z, 0, opts);
    const ei = opts.ei != null ? +opts.ei : 0.6;
    // a weighted disc, a thin stem, and a tapered DRUM shade: fabric that is
    // lit through (a soft glow), open at the bottom where the bulb's light
    // falls out (bright). The old one was a lit 34 cm cube on a post.
    const RL = det() && CBZ.CONFIG.FURNISH_SHAPES !== false;
    p.put(0, 0, 0, 0.30, 0.025, 0.30, P.chair, RL ? { cyl: 0.85 } : null);                              // base
    p.put(0, 0.025, 0, 0.026, H - 0.30, 0.026, P.chair, RL ? { cyl: 1 } : null);                        // stem
    p.put(0, H - 0.306, 0, 0.36, 0.006, 0.36, P.lamp, { emissive: P.lamp, ei: Math.min(1, ei * 1.5), cyl: RL ? 1 : null });   // open mouth
    p.put(0, H - 0.30, 0, 0.40, 0.16, 0.40, P.lamp, { emissive: P.lamp, ei: ei * 0.55, cyl: RL ? 0.9 : null });                // drum
    const top = p.put(0, H - 0.14, 0, 0.31, 0.14, 0.31, P.lamp, { emissive: P.lamp, ei: ei * 0.45, cyl: RL ? 0.8 : null });    // taper
    return p.done(0.40, 0.40, H, top);
  };

  // ======================================================================
  //  BOSS DESK — OWNER ASK: a boss's office must read as A PLACE OF POWER.
  //  Oversized desk (2.6 × 1.1) with a full modesty slab and twin pedestals,
  //  a HIGH-BACK "throne" behind it (cushion 0.50, 1.30 back), and two LOWER
  //  guest chairs facing it across the desk. Returns all three seat anchors:
  //  seats[0] = the throne, seats[1..2] = the guests.
  // ======================================================================
  F.bossDesk = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.8, opts.len != null ? +opts.len : 2.6);
    const D = Math.max(0.8, opts.deep != null ? +opts.deep : 1.1);
    const p = pen("bossDesk", x, y, z, yaw, opts);
    const surf = p.col("wood"), cloth = p.col("cloth");
    const DT = det();
    for (let a = -1; a <= 1; a += 2) {
      p.put(a * (L / 2 - 0.32), 0, 0, 0.56, 0.66, D - 0.16, P.darkwood, DT ? { round: 0.01 } : null);
      if (DT) for (let i = 0; i < 3; i++) {
        // drawer fronts on the sitter's side, each with a brass pull
        p.put(a * (L / 2 - 0.32), 0.07 + i * 0.2, -(D - 0.16) / 2 - 0.008, 0.5, 0.18, 0.02, P.darkwood, { round: 0.005 });
        p.put(a * (L / 2 - 0.32), 0.15 + i * 0.2, -(D - 0.16) / 2 - 0.025, 0.14, 0.022, 0.022, P.lamp, { round: 0.009 });
      }
    }
    p.put(0, 0.06, D / 2 - 0.06, L - 0.20, 0.60, 0.10, P.darkwood, DT ? { round: 0.01 } : null);
    const top = p.put(0, 0.66, 0, L, 0.08, D, surf, { solid: true, band: [0, 0.74], round: DT ? 0.014 : null });   // worktop → 0.74 (the whole desk is solid)
    if (DT) p.put(-0.1, 0.74, -0.08, 0.62, 0.006, 0.42, P.chair, { round: 0.004 });   // the leather writing pad
    p.put(0, 0.74, D / 2 - 0.10, 0.46, 0.05, 0.08, P.worktop, DT ? { round: 0.01 } : null);               // nameplate
    monitor(p, 0.55, D / 2 - 0.34, 0.74, 0.66);

    // THE THRONE — high-back, on a pedestal column, behind the desk.
    const tf = -(D / 2 + 0.52);
    p.put(0, 0, tf, 0.54, 0.05, 0.54, P.chair, DT ? { cyl: 0.85 } : null);   // base
    p.put(0, 0.05, tf, 0.14, 0.37, 0.14, P.chair, DT ? { cyl: 0.75 } : null);   // column
    const tTop = p.put(0, 0.42, tf, 0.62, 0.08, 0.62, cloth, { solid: true, band: seatBand(0.50), round: DT ? 0.035 : null });   // cushion → 0.50
    p.put(0, 0.50, tf - 0.27, 0.62, 0.80, 0.10, cloth, { solid: true, band: [0, 1.30], round: DT ? 0.045 : null });               // high back → 1.30
    if (DT) for (let k = 0; k < 3; k++)
      p.put(0, 0.62 + k * 0.22, tf - 0.21, 0.52, 0.19, 0.04, cloth, { round: 0.018 });    // the buttoned BOLSTERS down its face
    for (let a = -1; a <= 1; a += 2)
      p.put(a * 0.31, 0.50, tf, 0.08, 0.16, 0.48, cloth, DT ? { round: 0.035 } : null);                    // arms
    p.seat(0, tf, yaw, "throne", 0.50, tTop);                                // looks out over the desk

    // TWO LOWER GUEST CHAIRS, facing the desk across it.
    const so = sub(opts, p), gf = D / 2 + 0.55;
    for (let a = -1; a <= 1; a += 2) {
      const cr = F.chair(p.wx(a * 0.62, gf), y, p.wz(a * 0.62, gf), yaw + Math.PI, so);
      for (let i = 0; i < cr.seats.length; i++) p.seats.push(cr.seats[i]);
    }
    return p.done(L, D + 1.6, 1.30, top);
  };

  /* ======================================================================
     LOOSE PIECES. OWNER: "You run over chairs, chairs don't fall over, they
     have no colliders. So many things without colliders, it's so dumb."

     A chair, a task chair and a stool are things you KNOCK, not walls and not
     pictures. When the host hands `opts.loose = { parent, ledger, owner,
     material, mode }` (parent: the host group the host's own boxes live in,
     ledger: the host's collider list its teardown clears), the piece is not
     drawn into the host's static boxes at all:
       - its boxes are recorded ONCE per kind + palette into a cached geometry
         (the exact boxes the static path would draw, same colours, same
         detail switch), and every copy is an instance in ONE InstancedMesh
         per host + kind (systems/pushables.js piece): one draw call for a
         room of chairs, culled by its own sphere;
       - its seat is registered where it stands, as before, and rides with it;
       - it gets one collider over its whole footprint, floor to the top of
         its back (a body to shove, never a step to climb), on the host's
         ledger;
       - it slides when walked into, goes over when run into or hit by a car,
         and a tipped chair is not a seat (city/propuse.js) until a fresh run.
     Without a host group (or without systems/pushables.js) the piece draws
     exactly as before: static and solid.
     ====================================================================== */
  const LOOSE = { chair: 7, taskChair: 12, stool: 6 };
  const NOBOX = function () { return null; };
  CBZ.FURNISH_LOOSE_KINDS = Object.keys(LOOSE);
  function toneKey(t) {
    if (t == null) return "";
    if (typeof t === "object") { let k = ""; for (const q in t) k += q + ":" + t[q] + ","; return k; }
    return String(t);
  }
  function makeLoose(name, fn) {
    return function (x, y, z, yaw, opts) {
      const L = opts && opts.loose;
      const PB = CBZ.pushables;
      if (!L || !L.parent || opts.noAnchor || !PB || !PB.piece || CBZ.CONFIG.FURNISH_LOOSE === false) return fn(x, y, z, yaw, opts);
      const key = "furnish:" + name + "|" + toneKey(opts.tone) + "|" + (opts.frameCol != null ? opts.frameCol : "") + "|" + (det() ? 1 : 0) + (shapesOn() ? "s" : "");
      // the anchors and the contract at the real spot, drawing nothing
      const rec = fn(x, y, z, yaw, Object.assign({}, opts, { box: NOBOX, solid: false, loose: null, _parts: null }));
      const seat = rec && rec.seats && rec.seats[0];
      const pr = PB.piece({
        key: key,
        build: function (box) {
          fn(0, 0, 0, 0, { box: function (bx, by, bz, w, h, d, col, oo) { box(bx, by, bz, w, h, d, col, oo && oo.furnShape); return null; },
            solid: false, tone: opts.tone, frameCol: opts.frameCol, noAnchor: true });
        },
        parent: L.parent, material: L.material || null,
        ox: opts.ox || 0, oz: opts.oz || 0, oy: opts.oy || 0,
        lx: x, lz: z, y: y, yaw: +yaw || 0,
        mass: LOOSE[name], tip: true, kind: name,
        seatRec: seat && seat.rec ? seat.rec : null,
        owner: L.owner || null, ledger: L.ledger || null, mode: L.mode || "city",
      });
      if (!pr) return fn(x, y, z, yaw, Object.assign({}, opts, { loose: null }));
      led.loose = (led.loose | 0) + 1;
      rec.loose = pr;
      return rec;
    };
  }
  for (const k in LOOSE) F[k] = makeLoose(k, F[k]);

  CBZ.furnish = F;
})();
