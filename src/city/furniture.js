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
     Every host, collider, seat anchor and the cushion audit reads a piece as
     boxes, and every host can draw a box. So a box is still what is asked for,
     with the numbers it always had, and a box that names a SHAPE is drawn as
     that form instead, filling the same extents (city/forms.js: round, cyl,
     soft, pillow, lathe, form). A host that merges (city/fitout.js) reads the
     shape off the options; one that hands its mesh back gets the geometry
     changed under it, if the mesh really is the box that was asked for. Forms
     are cached by size, so identical pieces share one. ?cfg_FURNISH_SHAPES=0
     is the box world. */
  if (CBZ.CONFIG.FURNISH_SHAPES == null) CBZ.CONFIG.FURNISH_SHAPES = true;
  const FK = CBZ.forms || null;
  function shapesOn() { return !!FK && CBZ.CONFIG.FURNISH_SHAPES !== false && det() && !!window.THREE; }
  CBZ.furnishShape = function (s, w, h, d) { const G = shapesOn() ? FK.shape(s, w, h, d) : null; return G ? FK.geo(G) : null; };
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
    const G = FK.shape(s, w, h, d), g = G && FK.geo(G);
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
    // a host that merges can stand a piece at any angle and says what it is made of; any other draws it square to the room
    const fine = !!(hostBox && hostBox.finish) && shapesOn(), turn = hostBox && hostBox.turns && FK && Math.abs(Math.sin(2 * yaw)) > 0.02 ? yaw : 0;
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
      fine: fine,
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
        const w = swap && !turn ? deep : across, d = swap && !turn ? across : deep;
        const oo = { cast: false };
        if (turn) oo.turn = turn;
        if (fine && o && o.mat) oo.mat = o.mat;
        if (o && o.glass) oo.glass = true;
        if (o) {
          if (o.emissive != null) { oo.emissive = o.emissive; oo.ei = o.ei != null ? o.ei : 0.5; }
          if (o.screen) oo.screen = o.screen;      // (its picture, city/screens.js)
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
        const shp = o && (o.round != null || o.cyl != null || o.soft != null || o.pillow || o.lathe || o.form) && shapesOn()
          ? (o.form ? { form: o.form } : o.lathe ? { lathe: o.lathe, seg: o.seg } : o.pillow ? { pillow: 1 } : o.soft != null ? { soft: o.soft, crown: o.crown } : o.cyl != null ? { cyl: o.cyl, seg: o.seg } : { round: o.round }) : null;
        if (shp) oo.furnShape = shp;
        const m = draw(p.wx(lat, fwd), cy, p.wz(lat, fwd), w, h, d, color, oo);
        if (shp && m) applyShape(m, shp, w, h, d);
        if (m && m.isObject3D) p.parts.push(m);
        return cy + h / 2;
      },
      // one of city/forms.js's forms, its own origin at (lat, up, fwd), its front the piece's front
      geo: function (lat, up, fwd, G, color, o) {
        if (!G || !shapesOn()) return y + up;
        const R = turn ? G : FK.quarter(G, Math.round(yaw / HALF_PI)), W = Math.max(0.002, G.x1 - G.x0), Dp = Math.max(0.002, G.z1 - G.z0), H = Math.max(0.002, G.y1 - G.y0);
        return p.put(lat + G.cx, up + G.y0, fwd + G.cz, W, H, Dp, color, Object.assign({}, o, { form: R }));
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
    return { frameYaw: opts.frameYaw, box: opts.box, ox: opts.ox, oz: opts.oz, oy: opts.oy, lot: opts.lot, tone: opts.tone, solid: opts.solid,
      loose: opts.loose, _parts: parent ? parent.parts : null };
  }

  const F = {};

  // the solid band of a seat: floor to the cushion, less the give of the
  // padding under a standing foot (SOLID THAT FITS THE MESH, top of file)
  const SEAT_GIVE = 0.03;
  function seatBand(cushion) { return [0, cushion - SEAT_GIVE]; }
  // what a part is made of, where the host can show it: timber, cloth
  function wd(o) { return Object.assign({ mat: "grain" }, o); }
  function cl(o) { return Object.assign({ mat: "uph" }, o); }
  function dim(c, f) { const q = function (v) { return Math.max(0, Math.min(255, Math.round(v * f))); }; return (q((c >> 16) & 255) << 16) | (q((c >> 8) & 255) << 8) | q(c & 255); }
  function vary(x, z, salt) { return CBZ.hash01 ? CBZ.hash01(x, z, salt) : 0.5; }

  // ======================================================================
  //  SEATING
  // ======================================================================

  /* CHAIR: seat 0.45. opts.style
       "slat"    a kitchen or dining chair: turned front legs, rear legs that
                 lean back into the uprights, a bowed top rail, slats, a pad
       "ladder"  the same frame with three bowed rails across the back
       "spindle" a Windsor: a solid saddled seat, splayed legs, a comb back
       "uph"     a parsons chair: upholstered seat and full back
     The rear legs, the rails and the pad's edge standing past the frame are
     what reads as a chair from across a room. */
  F.chair = function (x, y, z, yaw, opts) {
    const p = pen("chair", x, y, z, yaw, opts);
    // opts.frameCol: the wood/metal of the frame. A dining set is ONE timber:
    // F.table hands its own wood to the chairs round it, and a caller with no
    // opinion keeps the charcoal frame every office and cell chair has.
    const fc = opts && opts.frameCol != null ? opts.frameCol : P.chair;
    const pad = p.col("cloth"), st = opts && opts.style || "slat", D = shapesOn();
    // (few: a small screen's chair, every bar of it there but straight, under the 340 triangles where systems/pushables.js merges corners
    // three centimetres apart: that ate the posts and left the rails in the air)
    const few = D && FK.low, bar = function (a, b) { return few ? [a, b] : null; };
    let top;
    if (!D) {
      for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) p.put(a * 0.205, 0, b * 0.205, 0.05, 0.37, 0.05, fc);
      top = p.put(0, 0.37, 0, 0.50, 0.08, 0.50, pad, { solid: true, band: seatBand(0.45) });
      p.put(0, 0.49, -0.21, 0.46, 0.40, 0.05, fc, { solid: true, band: [0, 0.89] });
      p.seat(0, 0, yaw, "chair", 0.45, top);
      return p.done(0.52, 0.52, 0.92, top);
    }
    if (st === "uph") {
      for (let a = -1; a <= 1; a += 2) { p.put(a * 0.2, 0, 0.2, 0.045, 0.31, 0.045, fc, wd({ lathe: "taper" })); p.geo(0, 0, 0, FK.tube("chRL" + a, [[a * 0.2, 0, -0.25, 0.018], [a * 0.2, 0.31, -0.205, 0.024]], 0.022, { seg: 6 }), fc, wd()); }
      p.put(0, 0.29, 0, 0.47, 0.06, 0.46, pad, cl({ round: 0.012 }));                                   // the seat's rail, covered
      top = p.put(0, 0.33, 0.01, 0.5, 0.12, 0.5, pad, cl({ solid: true, band: seatBand(0.45), soft: 0.035, crown: 0.02 }));
      p.geo(0, 0.65, -0.255, FK.pose(FK.shape({ soft: 0.03, crown: 0.012 }, 0.47, 0.7, 0.09), -0.13, 0, 0), pad, cl({ solid: true, band: [0, 0.98] }));
      p.seat(0, 0, yaw, "chair", 0.45, top);
      return p.done(0.52, 0.6, 1.0, top);
    }
    if (st === "spindle") {
      const leg = function (a, b) { return FK.tube("chW" + a + b, few ? [[a * 0.215, 0, b * 0.22, 0.012], [a * 0.165, 0.42, b * 0.155, 0.015]] : [[a * 0.215, 0, b * 0.22, 0.011], [a * 0.195, 0.16, b * 0.195, 0.017], [a * 0.165, 0.42, b * 0.155, 0.013]], 0.014, { seg: 6 }); };
      for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) p.geo(0, 0, 0, leg(a, b), fc, wd());
      for (let a = -1; a <= 1; a += 2) p.geo(0, 0, 0, FK.tube("chWs" + a, bar([a * 0.2, 0.15, -0.2, 0.007], [a * 0.2, 0.15, 0.2, 0.007]) || [[a * 0.2, 0.15, -0.2, 0.007], [a * 0.2, 0.15, 0, 0.012], [a * 0.2, 0.15, 0.2, 0.007]], 0.01, { seg: 5 }), fc, wd());
      p.geo(0, 0, 0, FK.tube("chWx", bar([-0.2, 0.15, 0, 0.007], [0.2, 0.15, 0, 0.007]) || [[-0.2, 0.15, 0, 0.007], [0, 0.15, 0, 0.012], [0.2, 0.15, 0, 0.007]], 0.01, { seg: 5 }), fc, wd());
      top = p.put(0, 0.405, 0, 0.46, 0.045, 0.44, fc, wd({ solid: true, band: seatBand(0.45), soft: 0.018, crown: 0.003 }));
      for (let i = -3; i <= 3; i += few ? 1.5 : 1) p.geo(0, 0, 0, FK.tube("chWp" + i, bar([i * 0.05, 0.43, -0.175, 0.007], [i * 0.062, 0.91, -0.275, 0.007]) || [[i * 0.05, 0.43, -0.175 - 0.01 * Math.abs(i) * -0.6, 0.007], [i * 0.056, 0.68, -0.225 + Math.abs(i) * 0.008, 0.009], [i * 0.062, 0.91, -0.28 + Math.abs(i) * 0.012, 0.006]], 0.008, { seg: 5 }), fc, wd());
      p.geo(0, 0.93, -0.245, FK.plank(0.46, 0.075, 0.022, 0.04), fc, wd({ solid: true, band: [0, 0.95] }));
      p.seat(0, 0, yaw, "chair", 0.45, top);
      return p.done(0.50, 0.58, 0.97, top);
    }
    for (let a = -1; a <= 1; a += 2) {
      p.put(a * 0.2, 0, 0.2, 0.042, 0.39, 0.042, fc, wd({ lathe: "taper" }));
      p.geo(0, 0, 0, FK.loft("chBk" + a, few ? [[0, 0.03, 0.036, { x: a * 0.2, z: -0.235 }], [0.4, 0.034, 0.042, { x: a * 0.2, z: -0.204 }], [0.93, 0.024, 0.026, { x: a * 0.2, z: -0.272 }], [0.932, 0, 0, { x: a * 0.2, z: -0.272 }]] : [[0, 0, 0, { x: a * 0.2, z: -0.235 }], [0, 0.028, 0.034, { x: a * 0.2, z: -0.235, sharp: 1 }], [0.36, 0.034, 0.042, { x: a * 0.2, z: -0.205 }], [0.48, 0.034, 0.042, { x: a * 0.2, z: -0.206 }], [0.72, 0.03, 0.034, { x: a * 0.2, z: -0.232 }], [0.93, 0.024, 0.026, { x: a * 0.2, z: -0.272 }], [0.94, 0, 0, { x: a * 0.2, z: -0.274 }]], few ? { e: 9, seg: 4, turn: 0.7854 } : { e: 5, seg: 8, turn: 0.3927 }), fc, wd());
      p.put(a * 0.2, 0.15, -0.01, 0.02, 0.026, 0.39, fc, wd({ round: 0.007 }));
      if (!few) p.put(a * 0.2, 0.345, -0.01, 0.022, 0.055, 0.38, fc, wd({ round: 0.004 }));                       // side rails of the seat
    }
    p.put(0, 0.15, 0.02, 0.38, 0.024, 0.02, fc, wd({ round: 0.007 }));
    if (few) p.put(0, 0.345, -0.005, 0.42, 0.055, 0.42, fc, wd({ round: 0.004 }));
    else for (let b = -1; b <= 1; b += 2) p.put(0, 0.345, b * 0.2, 0.37, 0.055, 0.022, fc, wd({ round: 0.004 }));
    top = p.put(0, 0.395, 0.005, 0.45, 0.055, 0.44, pad, cl({ solid: true, band: seatBand(0.45), soft: 0.02, crown: 0.012 }));
    p.geo(0, 0.88, -0.262, FK.plank(0.39, 0.085, 0.022, 0.03), fc, wd({ solid: true, band: [0, 0.92] }));
    if (st === "ladder") { p.geo(0, 0.73, -0.234, FK.plank(0.38, 0.055, 0.018, 0.024), fc, wd()); p.geo(0, 0.59, -0.217, FK.plank(0.38, 0.055, 0.018, 0.02), fc, wd()); }
    else {
      p.geo(0, 0.56, -0.213, FK.plank(0.38, 0.035, 0.018, 0.015), fc, wd());
      for (let i = -1; i <= 1; i++) p.geo(0, 0, 0, FK.loft("chSl" + i, [[0.57, 0.036, 0.011, { x: i * 0.088, z: -0.224 }], [0.72, 0.042, 0.011, { x: i * 0.088, z: -0.258 }], [0.845, 0.036, 0.011, { x: i * 0.088, z: -0.279 }]].filter(function (q, j) { return !few || j !== 1; }), few ? { e: 9, seg: 4, turn: 0.7854 } : { e: 6, seg: 8, turn: 0.3927 }), fc, wd());
    }
    p.seat(0, 0, yaw, "chair", 0.45, top);
    return p.done(0.50, 0.55, 0.94, top);
  };

  // TASK CHAIR: five spokes on casters, a gas lift, a waterfall seat at 0.45
  // (the same cushion and kind "chair" as F.chair), a curved back on its stem,
  // two arms. yaw = the way the sitter looks.
  F.taskChair = function (x, y, z, yaw, opts) {
    const p = pen("taskChair", x, y, z, yaw, opts);
    const pad = p.col("cloth"), frame = P.bezel, D = shapesOn();
    if (D) for (let i = 0; i < 5; i++) {
      const a = i * 1.2566 + 0.3, c = Math.cos(a), s = Math.sin(a);
      p.geo(0, 0, 0, FK.tube("tcs" + i, [[c * 0.03, 0.085, s * 0.03, 0.022], [c * 0.16, 0.075, s * 0.16, 0.018], [c * 0.29, 0.056, s * 0.29, 0.013]].filter(function (q, j) { return !FK.low || j !== 1; }), 0.018, { seg: FK.low ? 4 : 5, open: FK.low }), frame);
      p.put(c * 0.285, 0, s * 0.285, 0.048, 0.05, 0.048, 0x0c0e11, { round: 0.02 });
    } else { p.put(0, 0.03, 0, 0.62, 0.03, 0.06, frame); p.put(0, 0.03, 0, 0.06, 0.03, 0.62, frame); }
    p.put(0, 0.07, 0, 0.05, 0.27, 0.05, P.shelf, D ? { cyl: 1 } : null);       // gas lift
    if (D && !FK.low) p.put(0, 0.08, 0, 0.066, 0.14, 0.066, frame, { cyl: 0.85 });
    p.put(0, 0.335, 0, 0.3, 0.035, 0.3, frame, D ? { round: 0.012 } : null);   // the plate under the seat
    const top = p.put(0, 0.365, 0.01, 0.5, 0.085, 0.49, pad, cl({ solid: true, band: seatBand(0.45), soft: 0.035, crown: 0.014 }));
    if (D) {
      p.geo(0, 0, 0, FK.tube("tcst", [[0, 0.35, -0.12], [0, 0.35, -0.25], [0, 0.42, -0.3], [0, 0.72, -0.305]].slice(FK.low ? 1 : 0), 0.017, { seg: 6, open: FK.low }), frame);
      p.geo(0, 0.56, -0.262, FK.pose(FK.shape({ soft: 0.026, crown: 0.012 }, 0.45, 0.44, 0.07), -0.1, 0, 0), pad, cl({ solid: true, band: [0, 1.0] }));
      for (let a = -1; a <= 1; a += 2) {
        p.geo(0, 0, 0, FK.tube("tca" + a, [[a * 0.16, 0.35, -0.03], [a * 0.265, 0.37, -0.03], [a * 0.275, 0.6, -0.02]], 0.012, { seg: FK.low ? 4 : 6, open: FK.low }), frame);
        p.put(a * 0.275, 0.6, 0.0, 0.065, 0.03, 0.26, frame, { round: 0.013 });
      }
    } else p.put(0, 0.5, -0.27, 0.46, 0.46, 0.06, pad, { solid: true, band: [0, 0.96] });
    p.seat(0, 0, yaw, "chair", 0.45, top);
    return p.done(0.62, 0.66, 1.0, top);
  };

  /* WHAT A SOFA IS: a sprung base on feet, loose seat cushions side by side,
     back cushions that lean, a padded back frame, arms. One function for the
     sofa and the armchair; `n` seat cushions. The cushion's crown is the
     declared height. opts.arm / opts.legs / opts.pillow / opts.throw, else by
     where it stands:
       "track" a square padded arm    "roll" a scrolled arm on a panel
       "slope" a thin arm that falls  "wood" a timber frame, cushions laid in */
  const ARMS = ["track", "roll", "slope", "wood"];
  function slopeForm(R, lh) { return FK.loft("sfs" + Math.round(lh * 100), R.map(function (r) { return [r[0], r[2], r[1], r[3]]; }), { axis: "z", e: 7, seg: 14, turn: 0.2244 }); }
  function couch(p, x, z, L, n, seatH, opts) {
    const cloth = p.col("cloth"), T = opts.tone && typeof opts.tone === "object" ? opts.tone : {}, r = vary(x, z, 0x50fa);
    const arm = opts.arm || T.arm || ARMS[Math.floor(r * 3.4)], wood = T.frame != null ? T.frame : P.darkwood;
    const aw = arm === "roll" ? 0.19 : arm === "track" ? 0.17 : arm === "slope" ? 0.13 : 0.07, inner = L - 2 * aw, deck = 0.28;
    const legs = opts.legs || T.legs || (arm === "roll" ? "bun" : "taper"), lh = arm === "wood" ? 0.2 : legs === "bun" ? 0.09 : 0.13;
    const feet = L > 1.9 ? [-1, 0, 1] : [-1, 1];
    if (arm === "wood") {
      for (let a = -1; a <= 1; a += 2) {
        p.put(a * (L / 2 - 0.035), 0, 0.33, 0.045, 0.56, 0.045, wood, wd({ lathe: "taper" }));
        p.geo(0, 0, 0, FK.tube("sfw" + a + Math.round(L * 100), [[a * (L / 2 - 0.035), 0, -0.4, 0.017], [a * (L / 2 - 0.035), 0.56, -0.33, 0.021]], 0.02, { seg: 6 }), wood, wd());
        p.geo(a * (L / 2 - 0.035), 0.575, 0.0, FK.loft("sfr", [[-0.42, 0, 0], [-0.42, 0.028, 0.05, { sharp: 1 }], [-0.1, 0.028, 0.062], [0.3, 0.028, 0.078], [0.4, 0.024, 0.06, { sharp: 1 }], [0.4, 0, 0]], { axis: "z", e: 4, seg: 8 }), wood, wd({ solid: true, band: [0, 0.59] }));
        p.put(a * (L / 2 - 0.035), 0.24, 0, 0.03, 0.055, 0.72, wood, wd({ round: 0.006 }));
      }
      p.put(0, 0.215, 0.35, L - 0.07, 0.065, 0.028, wood, wd({ round: 0.006 }));
      p.put(0, 0.215, -0.33, L - 0.07, 0.065, 0.028, wood, wd({ round: 0.006 }));
      p.put(0, 0.255, 0.01, L - 0.09, 0.03, 0.66, dim(cloth, 0.6), cl({ solid: true, band: seatBand(seatH) }));
    } else {
      for (const a of feet) for (let b = -1; b <= 1; b += 2)
        p.put(a * (L / 2 - 0.09), 0, b * 0.34, legs === "bun" ? 0.085 : 0.05, lh, legs === "bun" ? 0.085 : 0.05, wood, wd(legs === "bun" ? { lathe: "bun" } : { lathe: "taper" }));
      p.put(0, lh, 0.01, L - (arm === "track" ? 0.03 : 0.06), deck - lh, 0.8, cloth, cl({ solid: true, band: seatBand(seatH), round: 0.022 }));
    }
    // the seat: cushions with a line of shadow between them
    const cw = (inner - 0.006 * (n - 1)) / n;
    let top = 0;
    for (let i = 0; i < n; i++) {
      const lat = -inner / 2 + cw / 2 + i * (cw + 0.006);
      const t = p.put(lat, seatH - 0.155, 0.055, cw, 0.155, 0.75, cloth, cl({ soft: 0.045, crown: 0.022 }));
      if (!i) top = t;
    }
    // the back: its frame, and in front of it the cushions, leaning
    if (arm !== "wood") p.put(0, lh + 0.02, -0.365, L - 0.03, 0.78 - lh, 0.115, cloth, cl({ solid: true, band: [0, 0.82], round: 0.05 }));
    else p.put(0, 0.42, -0.365, L - 0.1, 0.05, 0.022, wood, wd({ solid: true, band: [0, 0.82], round: 0.008 })), p.put(0, 0.7, -0.4, L - 0.1, 0.05, 0.022, wood, wd({ round: 0.008 }));
    const bh = arm === "wood" ? 0.47 : 0.44, bc = FK.pose(FK.shape({ soft: 0.05, crown: 0.034 }, cw, bh, 0.175), -0.17, 0, 0);
    for (let i = 0; i < n; i++) p.geo(-inner / 2 + cw / 2 + i * (cw + 0.006), seatH + bh / 2 - 0.045, -0.235, bc, cloth, cl());
    // the arms
    for (let a = -1; a <= 1; a += 2) {
      const al = a * (L / 2 - aw / 2);
      if (arm === "track") p.put(al, lh, 0.015, aw, 0.6 - lh, 0.84, cloth, cl({ solid: true, band: [0, 0.6], soft: 0.035, crown: 0.01 }));
      else if (arm === "slope") {
const hi = function (fwd, w, up) { return [fwd, w, up - lh, { x: (up + lh) / 2 - 0.34 }]; };
        const R = [[-0.42, 0, 0, hi(0, 0, 0.62)[3]], hi(-0.42, 0.13, 0.62), hi(-0.1, 0.13, 0.58), hi(0.3, 0.12, 0.5), hi(0.41, 0.11, 0.47), hi(0.42, 0.06, 0.4), [0.422, 0, 0, hi(0, 0, 0.44)[3]]];
        R[1][3].sharp = 1;
        p.geo(al, 0.34, 0, slopeForm(R, lh), cloth, cl({ solid: true, band: [0, 0.56] }));
      } else if (arm === "roll") {
        p.put(a * (L / 2 - 0.085), lh, 0.01, 0.13, 0.5 - lh, 0.82, cloth, cl({ solid: true, band: [0, 0.6], round: 0.02 }));
        p.geo(a * (L / 2 - 0.095), 0.515, 0.015, FK.loft("sfroll", [[-0.415, 0, 0], [-0.415, 0.15, 0.15], [-0.38, 0.185, 0.17], [0.38, 0.19, 0.175], [0.418, 0.165, 0.15, { sharp: 1 }], [0.426, 0.1, 0.09], [0.428, 0, 0]], { axis: "z", e: 2, seg: 16 }), cloth, cl());
      }
    }
    // somebody's cushions, and a blanket thrown over an arm
    const pc = opts.pillow != null ? opts.pillow : T.pillow != null ? T.pillow : P.pillow, two = T.pillow2 != null ? T.pillow2 : pc;
    if (pc !== false) {
      const G = FK.shape({ pillow: 1 }, 0.44, 0.44, 0.15);
      if (n > 1) for (let a = -1; a <= 1; a += 2) {
        p.geo(a * (inner / 2 - 0.19), seatH + 0.2, -0.09, FK.pose(G, -0.32, -a * 0.42, a * 0.06), pc, cl());
        if (L >= 2.05 && (a > 0 || r > 0.5)) p.geo(a * (inner / 2 - 0.47), seatH + 0.165, -0.06, FK.pose(FK.shape({ pillow: 1 }, 0.38, 0.38, 0.13), -0.4, -a * 0.12, -a * 0.1), two, cl());
      } else if (r > 0.35) p.geo(0.03, seatH + 0.13, -0.08, FK.pose(FK.shape({ pillow: 1 }, 0.44, 0.3, 0.13), -0.3, 0.06, 0.03), pc, cl());
    }
    const th = opts.throw != null ? opts.throw : T.throw;
    if (th != null && th !== false && arm !== "wood") {
      const a = r > 0.5 ? 1 : -1, at = arm === "slope" ? 0.53 : 0.605, w = aw + 0.03;
      p.geo(a * (L / 2 - aw / 2), at, 0.12, FK.sheet("throw" + a + Math.round(w * 100) + Math.round(at * 100), 10, 6, function (u, v) {
        const s = u * 0.86, out = 0.36, x0 = -w / 2; let X, Y;                 // down the outside, over, and a little way in
        if (s < out) { X = x0; Y = -(out - s); } else if (s < out + w) { X = x0 + (s - out); Y = 0.012 * Math.sin((s - out) / w * 3.14); } else { X = w / 2; Y = -(s - out - w); }
        if (Y < -0.17 && X > 0) Y = -0.17;
        X += (X < 0 ? -1 : 1) * (s < out || s > out + w ? 0.006 + 0.012 * Math.sin(v * 13 + s * 6) * Math.min(1, -Y / 0.1) : 0);
        return [-a * X, Y, (v - 0.5) * 0.5 + 0.01 * Math.sin(s * 17), 0.85 + 0.15 * Math.sin(v * 13 + 1)];
      }, { two: true }), th, cl());
    }
    return top;
  }
  function plainCouch(p, L, n, seatH) {                        // (the box world: ?cfg_FURNISH_SHAPES=0)
    const c = p.col("cloth"); let top;
    p.put(0, 0.1, 0, L, seatH - 0.18, 0.85, c, { solid: true, band: seatBand(seatH) });
    top = p.put(0, seatH - 0.08, 0.04, L - 0.3, 0.08, 0.74, c);
    p.put(0, 0.34, -0.375, L, 0.48, 0.1, c, { solid: true, band: [0, 0.82] });
    for (let a = -1; a <= 1; a += 2) p.put(a * (L / 2 - 0.08), 0.32, 0.02, 0.16, 0.26, 0.8, c, { solid: true, band: [0, 0.58] });
    return top;
  }

  /* ARMCHAIR: one seat at 0.42 (city/propuse.js SEAT_H for the kind).
     opts.style "wing": a high back with wings, for beside a fire. */
  F.armchair = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const W = Math.max(0.70, opts.len != null ? +opts.len : 0.86);
    const p = pen("armchair", x, y, z, yaw, opts);
    let top, high = 0.84;
    if (!shapesOn()) top = plainCouch(p, W, 1, 0.42);
    else if (opts.style === "wing") {
      const c = p.col("cloth"), T = opts.tone && typeof opts.tone === "object" ? opts.tone : {}, wood = T.frame != null ? T.frame : P.darkwood; high = 1.1;
      for (let a = -1; a <= 1; a += 2) { p.put(a * (W / 2 - 0.09), 0, 0.31, 0.055, 0.17, 0.055, wood, wd({ lathe: "leg" })); p.put(a * (W / 2 - 0.1), 0, -0.3, 0.04, 0.17, 0.04, wood, wd({ lathe: "taper" })); }
      p.put(0, 0.16, 0, W - 0.05, 0.14, 0.72, c, cl({ solid: true, band: seatBand(0.42), round: 0.02 }));
      top = p.put(0, 0.27, 0.045, W - 0.28, 0.15, 0.68, c, cl({ soft: 0.045, crown: 0.022 }));
      p.geo(0, 0.7, -0.3, FK.pose(FK.shape({ soft: 0.045, crown: 0.02 }, W - 0.2, 0.84, 0.15), -0.12, 0, 0), c, cl({ solid: true, band: [0, 1.1] }));
      for (let a = -1; a <= 1; a += 2) {
        p.put(a * (W / 2 - 0.075), 0.17, 0.02, 0.13, 0.36, 0.7, c, cl({ solid: true, band: [0, 0.6], round: 0.03 }));
        p.geo(a * (W / 2 - 0.08), 0.545, 0.03, FK.loft("wgroll", [[-0.34, 0, 0], [-0.34, 0.12, 0.12], [-0.3, 0.145, 0.13], [0.32, 0.15, 0.135], [0.352, 0.12, 0.11, { sharp: 1 }], [0.36, 0, 0]], { axis: "z", seg: 14 }), c, cl());
        p.geo(a * (W / 2 - 0.075), 0.82, -0.2, FK.pose(FK.shape({ soft: 0.03, crown: 0.012 }, 0.075, 0.5, 0.26), -0.12, 0, 0), c, cl());      // the wings
      }
      const pc = T.pillow; if (pc != null) p.geo(0.02, 0.54, -0.1, FK.pose(FK.shape({ pillow: 1 }, 0.42, 0.28, 0.12), -0.24, 0.05, 0.03), pc, cl());
    } else top = couch(p, x, z, W, 1, 0.42, opts);
    p.seat(0, 0.04, yaw, "armchair", 0.42, top);
    return p.done(W, 0.86, high, top);
  };

  // STOOL: a counter stool, seat 0.68. A weighted disc, a column, a foot ring,
  // an upholstered top; opts.style "wood": four splayed legs and a turned seat.
  F.stool = function (x, y, z, yaw, opts) {
    const p = pen("stool", x, y, z, yaw, opts), D = shapesOn(), st = opts && opts.style;
    let top;
    if (D && st === "wood") {
      const w = p.col("wood");
      for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) p.geo(0, 0, 0, FK.tube("stw" + a + b, [[a * 0.18, 0, b * 0.18, 0.013], [a * 0.12, 0.65, b * 0.12, 0.017]], 0.015, { seg: 6 }), w, wd());
      for (let a = -1; a <= 1; a += 2) { p.put(a * 0.158, 0.23, 0, 0.018, 0.022, 0.31, w, wd({ round: 0.007 })); p.put(0, 0.3, a * 0.151, 0.29, 0.022, 0.018, w, wd({ round: 0.007 })); }
      top = p.put(0, 0.635, 0, 0.36, 0.045, 0.36, w, wd({ solid: true, band: [0, 0.68], lathe: "seat" }));
    } else {
      p.put(0, 0, 0, 0.42, 0.028, 0.42, P.chair, D ? { lathe: "disc", seg: 20 } : null);
      p.put(0, 0.025, 0, 0.05, 0.56, 0.05, P.shelf, D ? { cyl: 1 } : null);
      if (D) p.geo(0, 0.24, 0, FK.tube("stR", function () { const o = []; for (let i = 0; i <= 16; i += FK.low ? 2 : 1) o.push([Math.cos(i * 0.3927) * 0.17, 0, Math.sin(i * 0.3927) * 0.17]); return o; }, 0.011, { seg: 6, open: true }), P.shelf); else p.put(0, 0.24, 0, 0.36, 0.022, 0.36, P.chair);
      if (D) for (let a = 0; a < 2; a++) p.put(0, 0.232, 0, a ? 0.34 : 0.014, 0.014, a ? 0.014 : 0.34, P.shelf);
      p.put(0, 0.56, 0, 0.3, 0.035, 0.3, P.chair, D ? { cyl: 1.25 } : null);
      top = p.put(0, 0.59, 0, 0.4, 0.09, 0.4, p.col("cloth"), cl({ solid: true, band: [0, 0.68], lathe: D ? "cushion" : null }));
    }
    p.seat(0, 0, yaw, "stool", 0.68, top);
    return p.done(0.42, 0.42, 0.68, top);
  };

  // BENCH: slats on end frames, optional back (opts.back:false drops it).
  // opts.len (default 1.8): floor(len/0.75) seat anchors, cushion 0.45.
  F.bench = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.8, opts.len != null ? +opts.len : 1.8);
    const back = opts.back !== false;
    const p = pen("bench", x, y, z, yaw, opts);
    const wood = p.col("wood"), D = shapesOn();
    for (let a = -1; a <= 1; a += 2) {
      p.put(a * (L / 2 - 0.22), 0, 0, 0.10, 0.35, 0.42, P.chair, D ? { round: 0.02 } : null);    // end legs
      if (D) p.put(a * (L / 2 - 0.22), 0, 0, 0.13, 0.05, 0.50, P.chair, { round: 0.02 });       // cast-iron foot
    }
    // The COLLIDER stays on ONE box (a seat frame under the slats) so slatting
    // the seat cannot multiply the bench's colliders.
    if (D) p.put(0, 0.35, 0, L - 0.08, 0.05, 0.44, P.chair, { solid: true, band: seatBand(0.45) });
    let top;
    if (D) for (let i = 0; i < 4; i++) { const t = p.put(0, 0.41, -0.18 + i * 0.12, L, 0.04, 0.108, wood, wd({ round: 0.008 })); if (!i) top = t; }
    else top = p.put(0, 0.35, 0, L, 0.10, 0.48, wood, { solid: true, band: seatBand(0.45) });
    if (back && D) {
      p.put(0, 0.54, -0.205, L, 0.12, 0.035, wood, wd({ round: 0.01 }));
      p.put(0, 0.70, -0.23, L, 0.12, 0.035, wood, wd({ solid: true, band: [0, 0.88], round: 0.01 }));
      for (let a = -1; a <= 1; a += 2)
        p.put(a * (L / 2 - 0.22), 0.40, -0.245, 0.06, 0.46, 0.05, P.chair, { round: 0.015 });   // back uprights
    } else if (back) p.put(0, 0.55, -0.20, L, 0.33, 0.08, wood, { solid: true, band: [0, 0.88] });
    const n = Math.max(1, Math.floor(L / 0.75));
    for (let i = 0; i < n; i++) p.seat(-L / 2 + L * (i + 0.5) / n, 0, yaw, "bench", 0.45, top);
    return p.done(L, back ? 0.56 : 0.48, back ? 0.88 : 0.45, top);
  };

  // SOFA: opts.len (default 2.4), three seats at 0.40; the sitters face along
  // yaw, away from the back. See couch() for its arms and cushions.
  F.sofa = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.2, opts.len != null ? +opts.len : 2.4);
    const p = pen("sofa", x, y, z, yaw, opts);
    const top = shapesOn() ? couch(p, x, z, L, L < 2.05 ? 2 : 3, 0.40, opts) : plainCouch(p, L, 3, 0.40);
    for (let i = -1; i <= 1; i++) p.seat(i * (L / 3), 0.03, yaw, "sofa", 0.40, top);
    return p.done(L, 0.85, 0.85, top);
  };

  // ======================================================================
  //  SLEEPING
  // ======================================================================

  /* BED: yaw points from the mattress's middle to the PILLOW. Mattress top
     0.55; 24 cm of air under the rails, as under most beds: somebody can lie
     there (city/hiding.js), and whoever does sees boots. opts.len (2.1) ·
     opts.wide (1.4) · opts.two (a couple's: a half each) · opts.style:
       "panel"  a joiner's bed: framed headboard between posts, a cap rail
       "uph"    a padded headboard in upright channels, covered rails
       "metal"  a tube frame with spindles
       "four"   a four-poster: turned posts to 2.05 m and their rails
     tone.duvet / linen / frame / throw (a blanket over the foot, or none). */
  F.bed = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.6, opts.len != null ? +opts.len : 2.1);
    const W = Math.max(0.8, opts.wide != null ? +opts.wide : 1.4);
    const p = pen("bed", x, y, z, yaw, opts);
    const linen = p.col("linen"), frame = p.col("frame"), T = opts.tone && typeof opts.tone === "object" ? opts.tone : {};
    const D = shapesOn(), st = opts.style || "panel", hc = T.head != null ? T.head : st === "uph" ? dim(p.col("duvet"), 0.8) : frame;
    const metal = st === "metal", RC = metal ? (T.metal != null ? T.metal : 0x2b2d31) : st === "uph" ? hc : frame, RO = metal ? {} : st === "uph" ? cl() : wd();
    if (D) {
      for (let a = -1; a <= 1; a += 2) if (st !== "four") p.put(a * (W / 2 - 0.05), 0, -(L / 2 - 0.05), metal ? 0.035 : 0.06, metal ? 0.5 : 0.24, metal ? 0.035 : 0.06, RC, Object.assign(metal ? { cyl: 1 } : { lathe: "taper" }, metal ? {} : wd()));
      if (st !== "four" && !metal) for (let a = -1; a <= 1; a += 2) p.put(a * (W / 2 - 0.05), 0, L / 2 - 0.12, 0.06, 0.24, 0.06, RC, wd({ lathe: "taper" }));
      p.put(0, 0.26, 0, W - 0.05, 0.06, L - 0.05, dim(RC, 0.7), { solid: true, band: seatBand(0.55) });                       // the slats (the mattress's solid: a jump, not a step)
      for (let a = -1; a <= 1; a += 2) p.put(a * (W / 2 - 0.014), 0.24, 0, 0.028, metal ? 0.05 : 0.15, L - 0.03, RC, Object.assign({ round: 0.008 }, RO));
      p.put(0, 0.24, -(L / 2 - 0.014), W, metal ? 0.05 : 0.15, 0.028, RC, Object.assign({ round: 0.008 }, RO));
    } else p.put(0, 0, 0, W, 0.32, L, frame, { solid: true, band: seatBand(0.55) });
    const top = p.put(0, 0.32, 0, W - (D ? 0.08 : 0.08), 0.23, L - (D ? 0.09 : 0.10), linen, D ? cl({ round: 0.05 }) : null);   // mattress → 0.55
    if (D) {
      // THE DUVET DRAPES: over the mattress and down its sides and foot to just
      // above the rails. Its top is 0.61 (the lying solve reads the mattress).
      const duv = p.col("duvet"), hw = (W - 0.08) / 2 + 0.012, z0 = -L / 2 + 0.03, z1 = L * 0.13, v = Math.floor(vary(x, z, 0xbed5) * 5);
      p.geo(0, 0.61, 0, FK.drape(hw, z0, z1, 0.21, 0.2, v), duv, cl());
      p.put(0, 0.535, z1 + 0.02, 2 * hw + 0.03, 0.1, 0.17, T.fold != null ? T.fold : linen, cl({ soft: 0.045, crown: 0.012 }));      // turned down over itself
      if (T.throw != null) p.geo(0, 0.61, 0, FK.drape(hw, z0, z0 + 0.52, 0.17, 0.15, v, { z1: z1, side: 0.21, lift: 0.022 }), T.throw, cl());
    } else p.put(0, 0.55, -L * 0.16, W - 0.04, 0.05, L * 0.55, P.blanket);
    const pcol = T.pillow != null ? T.pillow : P.pillow;
    if (D) {
      const two = W >= 1.15, pw = two ? Math.min(0.72, W * 0.44) : Math.min(0.72, W - 0.16);
      for (const a of two ? [-1, 1] : [0]) {
        p.geo(a * W * 0.235, 0.625, L / 2 - 0.31, FK.pose(FK.shape({ pillow: 1 }, pw, 0.17, 0.46), 0.16, a * 0.05, 0), pcol, cl());
        // (and those that are only for looks stand behind them, against the head)
        if (W >= 1.55 && T.sham != null) p.geo(a * W * 0.225, 0.8, L / 2 - 0.13, FK.pose(FK.shape({ pillow: 1 }, 0.62, 0.52, 0.17), -0.3, 0, a * 0.03), T.sham, cl());
      }
      if (T.bolster != null) p.geo(0, 0.7, L / 2 - 0.55, FK.pose(FK.shape({ pillow: 1 }, 0.52, 0.32, 0.14), -0.55, 0.06, 0), T.bolster, cl());
    } else if (W >= 1.15) for (let a = -1; a <= 1; a += 2) p.put(a * (W * 0.22), 0.55, L / 2 - 0.34, W * 0.40, 0.14, 0.38, P.pillow);
    else p.put(0, 0.55, L / 2 - 0.34, W - 0.34, 0.14, 0.38, P.pillow);
    // THE HEAD, all of it past L/2: the mattress ends there
    let high = 0.95;
    const hz = L / 2 + 0.045, HS = { solid: true, band: [0, 0.93] };
    if (!D) p.put(0, 0.12, L / 2 + 0.06, W + 0.10, 0.83, 0.12, P.head, { solid: true, band: [0, 0.95] });
    else if (opts.head === false) high = 0.62;                       // (its head is the wall's own: a hotel's)
    else if (st === "uph") {
      high = 1.16; const n = Math.max(4, Math.round(W / 0.17)), w = (W + 0.06) / n;
      p.put(0, 0.1, hz + 0.02, W + 0.06, 1.05, 0.05, dim(hc, 0.75), cl(Object.assign({ round: 0.015 }, HS)));
      for (let i = 0; i < n; i++) p.put(-(W + 0.06) / 2 + w * (i + 0.5), 0.3, hz - 0.015, w, 0.86, 0.075, hc, cl({ soft: 0.03, crown: 0.02 }));
    } else if (metal) {
      high = 1.05;
      for (const e of [-1, 1]) {
        const zz = e > 0 ? hz : -(L / 2 - 0.05), hh = e > 0 ? 1.05 : 0.72, k = "bd" + e + Math.round(W * 100);
        const q = W / 2 - 0.03; p.geo(0, 0, zz, FK.tube(k, [[-q, 0, 0], [-q, hh - 0.12, 0]].concat(FK.bend([-q, 0, 0], [-q, hh, 0], [0, hh, 0], 0.11, 4), FK.bend([0, hh, 0], [q, hh, 0], [q, 0, 0], 0.11, 4), [[q, hh - 0.12, 0], [q, 0, 0]]), 0.016, { seg: 7 }), RC, e > 0 ? HS : null);
        p.put(0, hh - 0.2, zz, 2 * q, 0.018, 0.018, RC, { cyl: 1 }); p.put(0, 0.36, zz, 2 * q, 0.022, 0.022, RC, { round: 0.006 });
        const n = Math.max(4, Math.round(W / 0.15)); for (let i = 1; i < n; i++) p.put(-q + 2 * q * i / n, 0.37, zz, 0.011, hh - 0.56, 0.011, RC, { cyl: 1, seg: 5 });
      }
    } else {
      const four = st === "four", ph = four ? 2.05 : 0.98; high = four ? 2.1 : 1.0;
      for (let a = -1; a <= 1; a += 2) {
        if (four) for (const zz of [hz, -(L / 2 - 0.03)]) { p.put(a * (W / 2 + 0.005), 0, zz, 0.085, 0.6, 0.085, frame, wd({ round: 0.008 })); p.put(a * (W / 2 + 0.005), 0.6, zz, 0.075, ph - 0.66, 0.075, frame, wd({ lathe: "post" })); p.put(a * (W / 2 + 0.005), ph - 0.06, zz, 0.075, 0.06, 0.075, frame, wd({ round: 0.006 })); p.put(a * (W / 2 + 0.005), ph, zz, 0.06, 0.1, 0.06, frame, wd({ lathe: "finial" })); }
        else { p.put(a * (W / 2 + 0.005), 0, hz, 0.075, ph - 0.03, 0.075, frame, wd({ round: 0.008 })); p.put(a * (W / 2 + 0.005), ph - 0.03, hz, 0.07, 0.07, 0.07, frame, wd({ lathe: "knob" })); }
      }
      if (four) { for (let a = -1; a <= 1; a += 2) p.put(a * (W / 2 + 0.005), ph - 0.045, 0, 0.028, 0.032, L, frame, wd({ round: 0.006 })); for (const zz of [hz, -(L / 2 - 0.03)]) p.put(0, ph - 0.045, zz, W, 0.032, 0.028, frame, wd({ round: 0.006 })); }
      // the head's frame and its fields: rails, stiles, panels set back in them
      const n = W > 1.25 ? 3 : 2, iw = W - 0.065, fw = 0.07, hh = 0.93;
      p.put(0, 0.42, hz, iw, 0.09, 0.034, frame, wd({ round: 0.005 }));
      p.put(0, hh - 0.09, hz, iw, 0.09, 0.034, frame, wd(Object.assign({ round: 0.005 }, HS)));
      p.put(0, 0.5, hz + 0.006, iw, hh - 0.58, 0.014, dim(frame, 1.06), wd());
      for (let i = 0; i <= n; i++) p.put(-iw / 2 + fw / 2 + (iw - fw) * i / n, 0.5, hz, fw, hh - 0.58, 0.032, frame, wd({ round: 0.004 }));
      p.put(0, hh, hz, W - 0.07, 0.03, 0.07, frame, wd({ round: 0.01 }));                                     // the cap
    }
    // (opts.two: a couple's. Each has a half of it, and a blanket)
    const half = opts.two && W >= 1.3 ? W * 0.24 : 0;
    const rb = p.bed(L - 0.10, y + 0.55, "bed", top, half), rb2 = half ? p.bed(L - 0.10, y + 0.55, "bed", top, -half) : null;
    if (rb && D) { rb.under = { w: W, l: L, h: 0.24 }; if (CBZ.hideUnder) CBZ.hideUnder(rb); }
    /* WHAT THE BED IS MADE OF, for systems/bedcover.js: a sleeper gets a real
       cloth thrown over him, and the cloth has to land on THIS frame, mattress,
       duvet, fold, pillows and headboard, in THIS colour. Boxes are in the
       bed's frame: u across, y up from the mattress top (0.55), v toward the
       pillow. Filed by world position too: a queued anchor (furnishers that
       run before propuse.js) hands back no record to hang it on. */
    if (!opts.noAnchor) {
      const B = [];
      const box = (hw, y0, y1, v0, v1, uc) => B.push([(uc || 0) - hw, (uc || 0) + hw, y0, y1, v0, v1]);
      if (D) {
        box(W / 2, -0.31, -0.18, -L / 2, L / 2);                              // slats + rails
        box((W - 0.08) / 2, -0.23, 0, -(L - 0.09) / 2, (L - 0.09) / 2);        // mattress
        box((W - 0.08) / 2 + 0.02, -0.15, 0.06, -L / 2 + 0.03, L * 0.13);      // the baked duvet
        box((W - 0.05) / 2, -0.01, 0.085, L * 0.13 - 0.065, L * 0.13 + 0.105);  // turn-down fold
        box(W / 2 + 0.045, -0.43, high - 0.55, L / 2, L / 2 + 0.09);           // headboard
      } else {
        box(W / 2, -0.55, -0.23, -L / 2, L / 2);
        box((W - 0.08) / 2, -0.23, 0, -(L - 0.10) / 2, (L - 0.10) / 2);
        box((W - 0.04) / 2, 0, 0.05, -L * 0.435, L * 0.115);
        box((W + 0.10) / 2, -0.43, 0.40, L / 2, L / 2 + 0.12);
      }
      if (D && W >= 1.15) for (let a = -1; a <= 1; a += 2) box(Math.min(0.36, W * 0.22), 0, 0.14, L / 2 - 0.53, L / 2 - 0.1, a * W * 0.235);
      else box(Math.min(0.36, (W - 0.16) / 2), 0, 0.14, L / 2 - 0.53, L / 2 - 0.1);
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
    return p.done(W, L + 0.12, high, top);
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
    // SLAT SEAMS: three cross battens standing 5 mm out of the deck, so a
    // sun lounger reads as a slatted frame instead of one canvas plank. Derived
    // from the length, never a magic spacing, so a long or short lounger both
    // come out evenly slatted.
    if (det()) for (let i = -1; i <= 1; i++)
      p.put(0, 0.32, i * (L * 0.24), W - 0.10, 0.025, 0.05, frame);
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


  // a front in a frame: the slab at `fwd`, stiles and rails standing 5 mm off it (one shaker door or drawer), a pull on it
  function front(p, lat, up, fwd, w, h, col, sgn, pull, hw) {
    const D = shapesOn(), g = 0.0015;
    if (D && h > 0.2 && w > 0.2) { const G = FK.panel(w - 2 * g, h - 2 * g, 0.023, { rail: Math.min(0.06, w * 0.2), deep: 0.007, bev: 0.002 }); p.geo(lat, up + h / 2, fwd, sgn < 0 ? FK.quarter(G, 2) : G, col, wd()); }
    else p.put(lat, up + g, fwd + sgn * 0.008, w - 2 * g, h - 2 * g, 0.016, col, wd({ round: 0.002 }));
    const F0 = fwd + sgn * (h > 0.2 ? 0.023 : 0.016), H = hw != null ? hw : P.shelf;
    if (pull === "knob") p.put(lat, up + h / 2 - 0.014, F0 + sgn * 0.012, 0.028, 0.028, 0.024, H, D ? { soft: 0.011, crown: 0.002 } : null);
    else if (pull && pull.bar) {
      const v = pull.v, l = pull.bar, a = pull.lat || 0, u = pull.up != null ? pull.up : up + h / 2;
      p.put(lat + a, v ? u - l / 2 : u - 0.005, F0 + sgn * 0.026, v ? 0.011 : l, v ? l : 0.011, 0.011, H, D ? { round: 0.0045 } : null);
      if (!FK.low) for (let e = -1; e <= 1; e += 2) p.put(lat + a + (v ? 0 : e * (l / 2 - 0.02)), v ? u + e * (l / 2 - 0.02) - 0.004 : u - 0.004, F0 + sgn * 0.011, 0.008, 0.008, 0.024, H);
    } else if (pull === "cup") p.put(lat, up + h / 2 - 0.012, F0 + sgn * 0.011, 0.085, 0.026, 0.022, H, D ? { round: 0.01 } : null);
  }

  /* DESK: worktop 0.74; yaw = the way the worker LOOKS, so its public face is
     the +forward side and its task chair stands behind it. opts.style "home":
     a timber writing table with drawers in its apron, a laptop's room on it
     and a kitchen-table chair; else an office desk with a pedestal and a
     monitor. opts.len (1.5) · opts.deep (0.75) · opts.screen false: no
     monitor. */
  F.desk = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.0, opts.len != null ? +opts.len : 1.5);
    const D = Math.max(0.55, opts.deep != null ? +opts.deep : 0.75);
    const p = pen("desk", x, y, z, yaw, opts), home = opts.style === "home";
    const DT = det(), wood = home ? p.col("wood") : P.desk;
    let top;
    if (home && shapesOn()) {
      for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) p.put(a * (L / 2 - 0.06), 0, b * (D / 2 - 0.06), 0.05, 0.71, 0.05, wood, wd({ lathe: "taper" }));
      p.put(0, 0.61, D / 2 - 0.045, L - 0.12, 0.1, 0.02, wood, wd()); for (let a = -1; a <= 1; a += 2) p.put(a * (L / 2 - 0.045), 0.61, 0, 0.02, 0.1, D - 0.12, wood, wd());
      p.put(0, 0.61, -(D / 2 - 0.06), L - 0.12, 0.1, 0.02, dim(wood, 0.85), wd());
      const n = L > 1.3 ? 3 : 2, w = (L - 0.16) / n; for (let i = 0; i < n; i++) front(p, -(L - 0.16) / 2 + w * (i + 0.5), 0.615, -(D / 2 - 0.05), w - 0.01, 0.09, wood, -1, "knob", 0xb08d4e);
      top = p.put(0, 0.71, 0, L, 0.03, D, wood, wd({ solid: true, band: [0, 0.74], round: 0.007 }));
    } else {
      p.put(-(L / 2 - 0.26), 0.02, 0, 0.46, 0.66, D - 0.10, wood, DT ? { round: 0.006 } : null);
      if (DT) for (let i = 0; i < 3; i++) front(p, -(L / 2 - 0.26), 0.06 + i * 0.2, -(D - 0.10) / 2, 0.44, 0.19, P.metalD, -1, { bar: 0.14, up: 0.06 + i * 0.2 + 0.14 });
      p.put(L / 2 - 0.05, 0.02, 0, 0.04, 0.66, D - 0.14, P.chair, DT ? { round: 0.008 } : null);           // end leg
      if (DT) p.put(L / 2 - 0.05, 0, 0, 0.07, 0.025, D - 0.08, P.chair, { round: 0.008 });                 // its foot rail
      p.put(0, 0.22, D / 2 - 0.05, L - 0.14, 0.42, 0.018, wood, DT ? { round: 0.004 } : null);             // modesty panel
      if (DT) p.put(0, 0.64, D / 2 - 0.05, L - 0.08, 0.04, 0.04, P.chair);
      top = p.put(0, 0.71, 0, L, 0.03, D, P.worktop, { solid: true, band: [0, 0.74], round: DT ? 0.006 : null });   // (the whole desk is solid)
    }
    if (DT && opts.screen !== false && !home) {
      p.put(0, 0.74, -0.02, 0.44, 0.018, 0.14, P.bezel, { round: 0.006 });   // keyboard, worker side
      p.put(0, 0.754, -0.02, 0.41, 0.005, 0.12, P.shelf);
      p.put(0.32, 0.74, -0.03, 0.062, 0.032, 0.11, P.bezel, { soft: 0.013, crown: 0.006 });   // mouse
      p.put(-0.45, 0.74, -0.12, 0.08, 0.09, 0.08, P.pillow, { lathe: "mug" });
    }
    if (opts.screen !== false && !home) monitor(p, 0, D / 2 - 0.22, 0.74, 0.60);
    // the chair behind the desk, facing it (along yaw, over the top)
    const so = sub(opts, p); if (home) { so.frameCol = wood; so.style = opts.chair || "spindle"; }
    const cr = (home ? F.chair : F.taskChair)(p.wx(0, -(D / 2 + 0.42)), y, p.wz(0, -(D / 2 + 0.42)), yaw, so);
    for (let i = 0; i < cr.seats.length; i++) p.seats.push(cr.seats[i]);
    return p.done(L, D + 0.94, 1.20, top);
  };

  /* TABLE: worktop 0.74 on an apron and four legs, opts.seats (default 4)
     chairs ringed round it, every one facing the middle. opts.len / opts.deep;
     opts.style "farm" (square tapering legs), "turned", "pedestal" (columns on
     feet, for a long one), opts.chair the chairs' style. */
  F.table = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.8, opts.len != null ? +opts.len : 1.6);
    const D = Math.max(0.6, opts.deep != null ? +opts.deep : 0.9);
    const n = Math.max(0, opts.seats != null ? (opts.seats | 0) : 4);
    const p = pen("table", x, y, z, yaw, opts);
    const wood = p.col("wood"), DT = shapesOn(), st = opts.style || "farm";
    let top;
    if (!DT) {
      for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) p.put(a * (L / 2 - 0.09), 0, b * (D / 2 - 0.08), 0.06, 0.66, 0.06, wood);
      p.put(0, 0.60, 0, L - 0.16, 0.08, D - 0.16, wood, { solid: true, band: [0, 0.74] });
      top = p.put(0, 0.68, 0, L, 0.06, D, wood);
    } else {
      if (st === "pedestal") {
        const at = L > 1.5 ? [-1, 1] : [0];
        for (const a of at) {
          const lat = a * L * 0.27;
          p.put(lat, 0.1, 0, 0.17, 0.56, 0.17, wood, wd({ lathe: "jar" })); p.put(lat, 0.64, 0, 0.3, 0.035, D * 0.6, wood, wd({ round: 0.01 }));
          for (let b = -1; b <= 1; b += 2) p.geo(lat, 0, 0, FK.tube("ped" + b + Math.round(D * 20), [[0, 0.2, b * 0.05, 0.035], [0, 0.13, b * D * 0.2, 0.03], [0, 0.035, b * D * 0.36, 0.028], [0, 0.028, b * D * 0.41, 0.03]], 0.03, { seg: 7 }), wood, wd());
          if (at.length < 2) for (let b = -1; b <= 1; b += 2) p.geo(0, 0, 0, FK.tube("pedx" + b + Math.round(L * 20), [[b * 0.05, 0.2, 0, 0.035], [b * L * 0.2, 0.13, 0, 0.03], [b * L * 0.34, 0.035, 0, 0.028], [b * L * 0.38, 0.028, 0, 0.03]], 0.03, { seg: 7 }), wood, wd());
        }
        if (at.length > 1) p.put(0, 0.17, 0, L * 0.54, 0.07, 0.045, wood, wd({ round: 0.01 }));
      } else for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) {
        if (st === "turned") p.put(a * (L / 2 - 0.08), 0, b * (D / 2 - 0.08), 0.085, 0.71, 0.085, wood, wd({ lathe: "leg" }));
        else p.geo(a * (L / 2 - 0.075), 0, b * (D / 2 - 0.075), FK.loft("farmleg", [[0, 0, 0], [0, 0.042, 0.042, { sharp: 1 }], [0.6, 0.07, 0.07, { sharp: 1 }], [0.71, 0.07, 0.07]], { e: 9, seg: 8, turn: 0.3927 }), wood, wd());
      }
      if (st !== "pedestal") {
        for (let b = -1; b <= 1; b += 2) p.put(0, 0.605, b * (D / 2 - 0.065), L - 0.2, 0.1, 0.022, wood, wd({ round: 0.002 }));
        for (let a = -1; a <= 1; a += 2) p.put(a * (L / 2 - 0.065), 0.605, 0, 0.022, 0.1, D - 0.2, wood, wd({ round: 0.002 }));
      }
      p.put(0, 0.69, 0, L - 0.16, 0.018, D - 0.16, dim(wood, 0.6), { solid: true, band: [0, 0.74] });   // the underside (and the collider)
      top = p.put(0, 0.708, 0, L, 0.032, D, wood, wd({ round: 0.008 }));
    }
    // ring: half the chairs down each long side, the rest at the ends
    // (opts.side 1 / -1: every chair on that one long side, the other against a wall)
    const one = opts.side > 0 ? 1 : opts.side < 0 ? -1 : 0;
    const perSide = one ? n : n >= 5 && L >= 1.9 ? Math.floor((n - (opts.heads ? 2 : 0)) / 2) : Math.floor(n / 2), ends = one ? 0 : n - perSide * 2;
    const so = sub(opts, p);
    so.frameCol = opts.frameCol != null ? opts.frameCol : wood; so.style = opts.chair;          // the chairs are the table's set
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

  // COFFEE: the low table, its top level with the sofa cushion it serves
  // (0.40), a shelf under it, no seats. opts.len (1.1) · opts.deep (0.60) ·
  // opts.bare: nothing on it (else a stack of books and a bowl).
  F.coffee = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.6, opts.len != null ? +opts.len : 1.1);
    const D = Math.max(0.4, opts.deep != null ? +opts.deep : 0.60);
    const p = pen("coffee", x, y, z, yaw, opts), S = shapesOn();
    const wood = p.col("wood"), v = vary(x, z, 0xc0f);
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2)
      p.put(a * (L / 2 - 0.055), 0, b * (D / 2 - 0.055), 0.05, 0.365, 0.05, wood, wd(v < 0.5 ? { lathe: "taper" } : { round: 0.006 }));
    if (S) {
      p.put(0, 0.12, 0, L - 0.1, 0.022, D - 0.1, wood, wd({ round: 0.004 }));        // the shelf, housed in the legs
      for (let b = -1; b <= 1; b += 2) p.put(0, 0.3, b * (D / 2 - 0.05), L - 0.14, 0.062, 0.02, wood, wd());
      for (let a = -1; a <= 1; a += 2) p.put(a * (L / 2 - 0.05), 0.3, 0, 0.02, 0.062, D - 0.14, wood, wd());
    }
    // a SHIN-HIGH collider only: an obstacle you step round, never a wall
    const top = p.put(0, 0.37, 0, L, 0.03, D, wood, wd({ solid: true, band: [0, 0.40], round: 0.007 }));
    if (S && !opts.bare) {
      const t = 0.4, q = v < 0.5 ? 1 : -1;
      p.put(-q * L * 0.2, t, 0.03, 0.26, 0.022, 0.19, 0x3c4a5a, { round: 0.003 }); p.geo(-q * L * 0.2 + 0.01, t + 0.022 + 0.0125, 0.02, FK.pose(FK.shape({ round: 0.003 }, 0.23, 0.025, 0.17), 0, 0.22, 0), 0xb9a27c);
      p.put(q * L * 0.18, t, -0.03, 0.24, 0.075, 0.24, 0xd8d2c4, { lathe: "bowl" });
      p.put(q * L * 0.02, t, D * 0.24, 0.075, 0.085, 0.075, 0xe9e6de, { lathe: "mug" });
      if (L > 0.9) { p.put(0.12 * q, 0.142, 0, 0.3, 0.035, 0.22, 0x8a5a4a, { round: 0.003 }); p.put(0.12 * q, 0.177, 0.01, 0.27, 0.025, 0.2, 0xd9d2c0, { round: 0.003 }); }
    }
    return p.done(L, D, 0.40, top);
  };

  // COUNTER: a SERVED-FROM counter: worktop 0.92, kick recess, panelled public
  // face, a till facing the staff side (-forward). opts.len (2.6). opts.stools:
  // floor(len/0.9) stools on the customer side, each facing the counter.
  F.counter = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.9, opts.len != null ? +opts.len : 2.6);
    const D = Math.max(0.5, opts.deep != null ? +opts.deep : 0.75);
    const p = pen("counter", x, y, z, yaw, opts);
    p.put(0, 0, 0, L - 0.12, 0.12, D - 0.14, P.chair);                       // kick recess
    const DT = det();
    p.put(0, 0.12, 0, L, 0.76, D, P.desk, { solid: true, band: [0, 0.92], round: DT ? 0.008 : null });      // body
    if (DT) {
      const np = Math.max(1, Math.round(L / 0.65)), pw = L / np;
      for (let i = 0; i < np; i++) front(p, -L / 2 + pw * (i + 0.5), 0.15, D / 2, pw - 0.02, 0.68, P.desk, 1, null);
    }
    const top = p.put(0, 0.88, 0, L + 0.06, 0.04, D + 0.10, P.worktop, DT ? { round: 0.01 } : null);      // worktop → 0.92
    p.put(0, 0.60, D / 2 + 0.06, L, 0.06, 0.04, P.worktop, DT ? { round: 0.018 } : null);                  // customer-side rail
    if (DT) for (let a = -1; a <= 1; a += 2) p.put(a * (L / 2 - 0.15), 0.6, D / 2 + 0.025, 0.03, 0.03, 0.06, P.shelf, { round: 0.01 });   // its stand-offs, from the body to the rail
    p.put(L / 2 - 0.42, 0.92, -0.05, 0.34, 0.10, 0.30, P.bezel, DT ? { round: 0.015 } : null);            // till drawer
    p.put(L / 2 - 0.42, 1.02, -0.02, 0.05, 0.08, 0.05, P.bezel);
    p.put(L / 2 - 0.42, 1.06, -0.03, 0.32, 0.22, 0.03, P.bezel, DT ? { round: 0.01 } : null);
    p.put(L / 2 - 0.42, 1.075, -0.03 - 0.0175, 0.29, 0.19, 0.004, P.screen, { emissive: P.screen, ei: 0.35, screen: "till" });   // staff-facing glass
    if (opts.stools) {
      const n = Math.max(1, Math.floor(L / 0.9));
      const so = sub(opts, p);
      for (let i = 0; i < n; i++) {
        const lat = -L / 2 + L * (i + 0.5) / n;
        const sr = F.stool(p.wx(lat, D / 2 + 0.50), y, p.wz(lat, D / 2 + 0.50), yaw + Math.PI, so);
        for (let j = 0; j < sr.seats.length; j++) p.seats.push(sr.seats[j]);
      }
    }
    return p.done(L + 0.08, D + 0.10, 1.28, top);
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


  /* WARDROBE: a set-back plinth, a carcass, framed doors in pairs whose pulls
     meet, a cornice. opts.len (1.2) · opts.h (2.0) · opts.deep (0.6) · opts.n
     doors · opts.style "plain" (flush doors, no cornice). One full-height
     collider; big enough to stand in (city/hiding.js). */
  F.wardrobe = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.6, opts.len != null ? +opts.len : 1.2);
    const H = Math.max(1.4, opts.h != null ? +opts.h : 2.0);
    const D = Math.max(0.35, opts.deep != null ? +opts.deep : 0.6);
    const n = Math.max(1, opts.n != null ? (opts.n | 0) : Math.round(L / 0.5));
    const p = pen("wardrobe", x, y, z, yaw, opts);
    const wood = p.col("wood"), S = shapesOn(), plain = opts.style === "plain", hw = opts.pull != null ? opts.pull : 0xa8987a;
    p.put(0, 0, -0.02, L - 0.03, 0.09, D - 0.07, dim(wood, 0.62), wd());
    p.put(0, 0.09, -0.012, L, H - 0.12, D - 0.024, wood, wd({ solid: true, band: [0, H], round: S ? 0.004 : null }));   // carcass
    if (S && !plain) { p.put(0, H - 0.075, 0, L + 0.02, 0.03, D + 0.01, wood, wd({ round: 0.004 })); p.put(0, H - 0.045, 0.005, L + 0.06, 0.045, D + 0.045, wood, wd({ round: 0.014 })); }
    else p.put(0, H - 0.03, 0, L + 0.005, 0.03, D + 0.012, wood, wd({ round: S ? 0.003 : null }));
    const dw = L / n, hi = plain ? H - 0.035 : H - 0.08;
    for (let i = 0; i < n; i++) {
      const lat = -L / 2 + dw * (i + 0.5), side = n === 1 ? 1 : (i % 2 === 0) ? 1 : -1, pull = { bar: plain ? 0.3 : 0.13, v: true, lat: side * (dw / 2 - 0.032), up: H * 0.5 };
      if (plain) { p.put(lat, 0.1, D / 2 - 0.015, dw - 0.004, hi - 0.1, 0.018, wood, wd({ round: 0.002 })); if (S) p.put(lat + pull.lat, H * 0.42, D / 2 + 0.008, 0.012, 0.3, 0.022, hw, { round: 0.004 }); }
      else front(p, lat, 0.1, D / 2 - 0.024, dw - 0.003, hi - 0.1, wood, 1, pull, hw);
    }
    // filed where it stands in the world, a turned house's too
    if (!opts.noAnchor && CBZ.hideIn && L >= 0.85 && H >= 1.85 && D >= 0.48) {
      const an = opts.frameYaw || 0, ca = Math.cos(an), sa = Math.sin(an);
      CBZ.hideIn((opts.ox || 0) + x * ca + z * sa, y + (opts.oy || 0), (opts.oz || 0) - x * sa + z * ca, (yaw || 0) + an, L, D, H, opts.lot || null);
    }
    return p.done(L, D + 0.04, H, y + H);
  };

  /* CREDENZA: the low storage piece: a sideboard, a chest of drawers, a hall
     table. opts.len (1.8) · opts.h (0.72) · opts.deep (0.48) · opts.n doors ·
     opts.style: "doors" (default), "drawers" (rows of drawers, opts.rows),
     "both" (a drawer over each door), "legs" (raised on turned legs),
     "console" (a slim table with one drawer row, open under). No seats. */
  F.credenza = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.6, opts.len != null ? +opts.len : 1.8);
    const H = Math.max(0.42, opts.h != null ? +opts.h : 0.72);
    const D = Math.max(0.26, opts.deep != null ? +opts.deep : 0.48);
    const n = Math.max(1, opts.n != null ? (opts.n | 0) : Math.round(L / 0.45));
    const p = pen("credenza", x, y, z, yaw, opts), S = shapesOn();
    const wood = p.col("wood"), st = opts.style || "doors", hw = opts.pull != null ? opts.pull : 0xa8987a, legs = st === "console" ? H - 0.16 : st === "legs" || opts.legs ? 0.14 : 0;
    if (legs) for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) p.put(a * (L / 2 - 0.05), 0, b * (D / 2 - 0.05), 0.042, legs + 0.01, 0.042, wood, wd({ lathe: st === "console" ? "leg" : "taper" }));
    else p.put(0, 0, -0.02, L - 0.04, 0.07, D - 0.05, dim(wood, 0.62), wd());
    const lo = legs || 0.07, fr = D / 2 - 0.018;
    p.put(0, lo, -0.009, L - 0.02, H - 0.025 - lo, D - 0.034, wood, wd({ solid: true, band: [0, H], round: S ? 0.004 : null }));   // carcass
    const top = p.put(0, H - 0.028, 0, L + 0.02, 0.028, D + 0.012, wood, wd({ round: S ? 0.007 : null }));
    const iw = L - 0.03, hh = H - 0.034 - lo, dw = iw / n;
    if (st === "drawers" || st === "console") {
      const rows = st === "console" ? 1 : Math.max(2, opts.rows || Math.round(hh / 0.2));
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) front(p, -iw / 2 + dw * (i + 0.5), lo + 0.004 + hh * j / rows, fr - 0.008, dw - 0.006, hh / rows - 0.006, wood, 1, dw > 0.5 ? { bar: 0.12 } : "knob", hw);
    } else {
      const dh = st === "both" ? 0.15 : 0;
      for (let i = 0; i < n; i++) {
        const lat = -iw / 2 + dw * (i + 0.5);
        front(p, lat, lo + 0.004, fr - 0.008, dw - 0.004, hh - dh - 0.006, wood, 1, { bar: 0.1, v: true, lat: ((i % 2) ? -1 : 1) * (dw / 2 - 0.035), up: lo + (hh - dh) * 0.72 }, hw);
        if (dh) front(p, lat, lo + hh - dh, fr - 0.008, dw - 0.004, dh - 0.004, wood, 1, "knob", hw);
      }
    }
    return p.done(L + 0.02, D + 0.01, H, top);
  };

  /* BOOKCASE: open shelves with somebody's books on them, a plinth, a cornice.
     opts.len (1.0) · opts.h (1.9) · opts.deep (0.32) · opts.fill 0..1 how much
     of it is books (the rest is boxes, a vase, a picture, air) · opts.base: a
     cupboard below, that high · opts.seed. One full-height collider. */
  F.bookcase = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(0.5, opts.len != null ? +opts.len : 1.0), H = Math.max(0.7, opts.h != null ? +opts.h : 1.9), D = Math.max(0.24, opts.deep != null ? +opts.deep : 0.32);
    const p = pen("bookcase", x, y, z, yaw, opts), wood = p.col("wood"), S = shapesOn(), base = opts.base || 0, fill = opts.fill != null ? opts.fill : 0.8, seed = opts.seed != null ? opts.seed | 0 : Math.floor(vary(x, z, 0xb00c) * 9973);
    const lo = base || 0.07, bays = Math.max(1, Math.round(L / 0.95)), bw = L / bays, ph = 0.022;
    p.put(0, 0, -0.01, L - 0.02, base ? 0.08 : 0.065, D - 0.03, dim(wood, 0.7), wd());
    p.put(0, 0.05, -D / 2 + 0.008, L - 0.02, H - 0.07, 0.012, dim(wood, 0.78), wd({ solid: true, band: [0, H], }));
    if (base) { p.put(0, 0.08, -0.005 + 0.02, L, base - 0.11, D + 0.03, wood, wd()); for (let i = 0; i < bays * 2; i++) front(p, -L / 2 + bw / 2 * (i + 0.5), 0.085, D / 2 + 0.035, bw / 2 - 0.004, base - 0.125, wood, 1, "knob", 0xb08d4e); p.put(0, base - 0.028, 0.02, L + 0.02, 0.03, D + 0.09, wood, wd({ round: 0.006 })); }
    for (let i = 0; i <= bays; i++) p.put(Math.max(-L / 2 + ph / 2, Math.min(L / 2 - ph / 2, -L / 2 + bw * i)), base || 0, 0, ph, H - 0.04 - (base || 0), D, wood, wd({ round: 0.002 }));
    if (S) { p.put(0, H - 0.055, 0.004, L + 0.02, 0.025, D + 0.02, wood, wd({ round: 0.004 })); p.put(0, H - 0.03, 0.01, L + 0.05, 0.035, D + 0.05, wood, wd({ round: 0.011 })); } else p.put(0, H - 0.04, 0, L + 0.02, 0.04, D + 0.02, wood);
    const rows = Math.max(2, Math.round((H - 0.06 - lo) / 0.34)), gap = (H - 0.06 - lo) / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < bays; i++) {
      const lat = -L / 2 + bw * (i + 0.5), up = lo + gap * j, w = bw - ph - 0.006, q = (seed + j * 31 + i * 17) % 97, h01 = ((q * 53) % 97) / 97;
      if (j || !base) p.put(lat, up, 0.004, w + 0.004, 0.02, D - 0.02, wood, wd({ round: 0.002 }));
      if (!S || !p.fine) { if (h01 < fill) p.put(lat, up + 0.02, -0.01, w * 0.94, gap * 0.66, D * 0.66, [0x7b2f2a, 0x2f4a6b, 0x3d5a3a, 0x5b3a5e][q % 4]); continue; }
      const y0 = up + 0.02, free = gap - 0.03;
      if (h01 < fill * 0.72) p.geo(lat, y0, 0, FK.books(w, free, D - 0.05, q % 7, h01 < 0.18 ? 1 : 0), 0xffffff);
      else if (h01 < fill) { p.geo(lat - w * 0.2, y0, 0, FK.books(w * 0.58, free, D - 0.05, q % 5, 0), 0xffffff); shelfThing(p, lat + w * 0.28, y0, free, q); }
      else { shelfThing(p, lat - w * 0.22, y0, free, q); shelfThing(p, lat + w * 0.22, y0, free, q * 3 + 1); }
    }
    return p.done(L + 0.04, D + 0.04, H, y + H);
  };
  // what else stands on a shelf: a vase, a box, a bowl, a framed photograph, a stack laid flat, a clock
  function shelfThing(p, lat, up, free, q) {
    const k = q % 6, C = [0x8a9a86, 0xb7a58c, 0x5a6e7e, 0xc8bfae, 0x9a5a3c, 0x3a3f46][(q >> 2) % 6];
    if (k === 0) p.put(lat, up, 0, 0.12, Math.min(free - 0.02, 0.24), 0.12, C, { lathe: "vase" });
    else if (k === 1) { p.put(lat, up, 0, 0.26, Math.min(free - 0.02, 0.17), 0.2, C, cl({ round: 0.008 })); p.put(lat, up + 0.07, 0.101, 0.07, 0.03, 0.004, 0xe9e2d0); }
    else if (k === 2) p.put(lat, up, 0, 0.2, 0.08, 0.2, C, { lathe: "bowl" });
    else if (k === 3) { p.put(lat, up, 0.02, 0.16, Math.min(free - 0.03, 0.2), 0.016, 0x2a2622, wd({ round: 0.003 })); p.put(lat, up + 0.02, 0.0295, 0.12, Math.min(free - 0.07, 0.16), 0.002, C); }
    else if (k === 4) for (let i = 0; i < 4; i++) p.put(lat + 0.01 * (i % 2), up + i * 0.029, 0, 0.23 - i * 0.012, 0.028, 0.17, [0x2f4a6b, 0xc9b98f, 0x7b2f2a, 0xe6dfd0][(i + q) % 4], { round: 0.002 });
    else { p.put(lat, up, 0, 0.1, 0.03, 0.1, C, { cyl: 0.9 }); p.put(lat, up + 0.03, 0, 0.13, Math.min(free - 0.05, 0.14), 0.13, C, { lathe: "knob" }); }
  }

  /* A FIG IN A POT, stem and leaves apart (two paints), four of them, in lists of four-cornered faces about the foot of the stem: [12 numbers of
     the corners, 3 of the way it faces]. A leaf is folded along its rib and has two sides; it faces out of the crown, so the crown is lit as
     one round thing. Every leaf begins on its limb and every limb on the stem. */
  const FICUS = new Map();
  function ficus(v, s) {
    const key = v + "|" + Math.round(s * 100); let T = FICUS.get(key); if (T) return T;
    const wood = [], leaf = [], rnd = function (i) { const q = Math.sin(i * 127.1 + v * 311.7) * 43758.5453; return q - Math.floor(q); };
    const norm = function (a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    const cross = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
    const near = function (p) { const r = Math.hypot(p[0], p[2]), k = r > 0.3 ? (0.3 + (r - 0.3) * 0.42) / r : 1; return [p[0] * k, p[1], p[2] * k]; };      // (0.45 m at the widest: it stands that far off a wall)
    const put = function (L, a, b, c, d, n) { a = near(a); b = near(b); c = near(c); d = near(d); L.push([a[0] * s, a[1] * s, a[2] * s, b[0] * s, b[1] * s, b[2] * s, c[0] * s, c[1] * s, c[2] * s, d[0] * s, d[1] * s, d[2] * s, n[0], n[1], n[2]]); };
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
      if (!det() || FK.low) { put(leaf, o, l, tip, r, n); put(leaf, o, r, tip, l, n); return; }
      put(leaf, o, l, tip, mid, n); put(leaf, o, mid, tip, r, n); put(leaf, o, mid, tip, l, n); put(leaf, o, r, tip, mid, n);
    };
    const S = [[0, 0, 0], [0.02 * (rnd(1) - 0.5), 0.5, 0.03 * (rnd(2) - 0.5)], [0.09 * (rnd(3) - 0.5), 1.0, 0.09 * (rnd(4) - 0.5)], [0.1 * (rnd(5) - 0.5), 1.46, 0.1 * (rnd(6) - 0.5)]], R = [0.021, 0.017, 0.012, 0.006];
    for (let i = 0; i < 3; i++) bar(S[i], S[i + 1], R[i], R[i + 1], 5);
    const stem = function (y) { const i = y < 0.5 ? 0 : y < 1.0 ? 1 : 2; return lerp(S[i], S[i + 1], (y - S[i][1]) / (S[i + 1][1] - S[i][1])); };
    const nl = det() && !(FK && FK.low) ? 5 : 4;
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
    const leaf = [], edge = [], full = det() && !FK.low, n = full ? 11 : 8, m = full ? 6 : 4, rnd = function (i) { const q = Math.sin(i * 127.1 + v * 311.7 + 9.1) * 43758.5453; return q - Math.floor(q); };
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
    const n = det() && !FK.low ? 24 : 12, R = w / 2, clay = [], soil = [], out = [[0.70, 0], [0.72, 0.02], [0.95, 0.83], [1.06, 0.84], [1.09, 0.87], [1.09, 0.96], [1.06, 0.995], [1.0, 1], [0.95, 0.985], [0.93, 0.93]];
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
    /* A LEAF IS THE SAME GREEN IN EVERY ROOM. A host takes a colour for light unless it says otherwise (.seen, .meant): under lamps
       the leaves came out mint, all but white, in one lobby, and a good green on the landing above it. */
    const meant = opts.box && (opts.box.seen || opts.box.meant), ink = function (c) { return meant ? c : asSeen(c); };
    const potC = opts.pot != null ? opts.pot : P.pot, soilC = ink(P.soil), trunkC = ink(P.trunk);
    const h = function (i, k) { return CBZ.hash01 ? CBZ.hash01(x * 3.1 + i * 1.7, z * 2.3 - i * 0.9, 0x91A + k) : ((i * 0.618 + k * 0.31) % 1); };
    const pw = (tree ? 0.42 : 0.26) * Math.min(1.2, s), ph = (tree ? 0.44 : 0.28) * Math.min(1.2, s);
    // the pot: turned, foot to rolled rim, the soil a little down inside it, over the drum that is solid
    p.put(0, 0.004, 0, pw * 0.64, ph * 0.9, pw * 0.64, potC, { solid: true, colH: ph * 0.92, cyl: 1 });
    const T0 = pot(pw, ph), soilTop = ph * 0.94;
    if (!(p.form(0, 0, 0, 0.03, T0.clay, potC) && p.form(0, 0, 0, 0.034, T0.soil, soilC))) {      // (a host that only knows boxes)
      p.put(0, ph * 0.1, 0, pw, ph * 0.8, pw, potC); p.put(0, ph * 0.9, 0, pw + 0.03, ph * 0.03, pw + 0.03, potC); p.put(0, ph * 0.93, 0, pw - 0.03, ph * 0.01, pw - 0.03, soilC);
    }
    const y0 = soilTop;                                   // the stems and the trunk stand ON the soil
    const greens = [P.leaf, P.leaf2, P.leaf3].map(ink);
    if (!tree) {
      const T = snake(Math.floor(h(1, 1) * 3), s), g = greens[Math.floor(h(0, 1) * 3) % 3];
      if (!(p.form(0, y0 - 0.01, 0, 0.03, T.leaf, g) && p.form(0, y0 - 0.01, 0, 0.034, T.edge, ink(0xb9b766)))) {
        // (a host that only knows boxes)
        for (let i = 0; i < 9; i++) { const a = i * 2.39996, r = (0.02 + (i % 3) * 0.035) * s, bh = (0.38 + 0.45 * h(i, 1)) * s, bw = 0.06 * s; p.put(Math.cos(a) * r, y0, Math.sin(a) * r, i & 1 ? bw : 0.012, bh, i & 1 ? 0.012 : bw, greens[i % 3]); }
      }
      return p.done(pw + 0.03, pw + 0.03, y0 + 0.95 * s, y + ph);
    }
    const TH = 1.7 * s;
    /* THE TREE IS ONE THING: a stem, limbs that leave it, twigs of leaves that hang on the limbs (ficus(), above). It was a stick with
       flat green squares standing free in the air round it (the Oval Office, either side of the fireplace). ONE GREEN a tree. */
    const green = greens[Math.floor(h(0, 9) * 3) % 3], v = Math.floor(h(1, 9) * 4), T = ficus(v, s);
    if (!(p.form(0, y0 - 0.02, 0, 0.03, T.wood, trunkC) && p.form(0, y0 - 0.02, 0, 0.034, T.leaf, green))) {
      // (a host that only knows boxes: the same tree out of them, every leaf laid across its limb)
      p.put(0, y0, 0, 0.035, TH * 0.9, 0.035, trunkC);
      for (let i = 0; i < 9; i++) {
        const ly = y0 + TH * (0.38 + 0.065 * i), L = (0.5 - Math.abs(i - 3) * 0.05) * s, a = i & 1;
        p.put(0, ly, 0, a ? L : 0.014, 0.014, a ? 0.014 : L, trunkC);
        for (const e of [-1, 0, 1]) p.put(a ? e * L * 0.42 : 0, ly - 0.05 * s, a ? 0 : e * L * 0.42, a ? 0.2 * s : 0.24 * s, 0.1 * s, a ? 0.24 * s : 0.2 * s, green);
      }
    }
    return p.done(0.6 * s, 0.6 * s, y0 + TH, y + ph);
  };


  /* LAMP: a weighted base, a stem, a shade of cloth that is lit through and
     open below, where the bulb's light falls out. No yaw. opts.h (1.55) ·
     opts.ei · opts.col the metal, opts.shade its cloth, opts.style "drum" |
     "bell" | "arc" (a stem that bows out over a chair, along +x). A lamp under
     0.8 is a table lamp: a turned or ceramic body (opts.body its colour). */
  F.lamp = function (x, y, z, opts) {
    opts = opts || {};
    const H = Math.max(0.3, opts.h != null ? +opts.h : 1.55);
    const p = pen("lamp", x, y, z, 0, opts), S = shapesOn();
    const ei = opts.ei != null ? +opts.ei : 0.6, metal = opts.col != null ? opts.col : P.chair, cloth = opts.shade != null ? opts.shade : P.lamp, small = H < 0.8;
    const r = vary(x, z, 0x1a3b), sw = small ? 0.28 : 0.4, sh = small ? 0.19 : 0.26, st = opts.style || (r < 0.5 ? "drum" : "bell");
    const bulb = { emissive: 0xfff0cf, ei: Math.min(1, ei * 1.5) };
    let top;
    if (!S) {
      p.put(0, 0, 0, sw * 0.7, 0.025, sw * 0.7, metal); p.put(0, 0.025, 0, 0.026, H - sh - 0.025, 0.026, metal);
      top = p.put(0, H - sh, 0, sw, sh, sw, cloth, { emissive: P.lamp, ei: ei * 0.55 });
      return p.done(sw, sw, H, top);
    }
    if (small) {
      const bc = opts.body != null ? opts.body : [0x6f8791, 0xc9bda8, 0x8a5a44, 0x4c5a4c, 0xb08d4e][Math.floor(r * 5)];
      p.put(0, 0, 0, 0.13, 0.016, 0.13, metal, { cyl: 0.94 }); p.put(0, 0.014, 0, 0.15, H - sh - 0.05, 0.15, bc, { lathe: r < 0.6 ? "jar" : "vase", seg: FK.low ? 8 : 11 }); p.put(0, H - sh - 0.05, 0, 0.018, 0.09, 0.018, metal, { cyl: 1 });
    } else {
      p.put(0, 0, 0, 0.28, 0.026, 0.28, metal, { lathe: "disc", seg: 18 });
      p.put(0, 0.022, 0, 0.02, H - sh + 0.03, 0.02, metal, { cyl: 1 });
      p.put(0, 0.022, 0, 0.045, 0.05, 0.045, metal, { cyl: 0.5 });
    }
    // the shade (cloth with light behind it), the bulb in it
    top = p.put(0, H - sh, 0, sw, sh, sw, cloth, { emissive: P.lamp, ei: Math.min(0.33, ei * 0.5), lathe: st === "bell" ? "bell" : "drum", seg: 18 });
    if (!FK.low) p.put(0, H - sh + 0.05, 0, 0.055, 0.075, 0.055, 0xfff0cf, Object.assign({ lathe: "knob" }, bulb));
    p.put(0, H - sh + 0.02, 0, sw * 0.86, 0.003, sw * 0.86, 0xffe6b8, Object.assign({ cyl: 1, seg: FK.low ? 8 : 14 }, bulb));
    return p.done(sw, sw, H, top);
  };

  // ======================================================================
  //  BOSS DESK: a boss's office must read as A PLACE OF POWER. A big desk
  //  (2.6 x 1.1) on twin pedestals with a panelled front, a HIGH-BACK "throne"
  //  behind it (cushion 0.50, back to 1.30), two LOWER guest chairs across it.
  //  seats[0] = the throne, seats[1..2] = the guests.
  // ======================================================================
  F.bossDesk = function (x, y, z, yaw, opts) {
    opts = opts || {};
    const L = Math.max(1.8, opts.len != null ? +opts.len : 2.6);
    const D = Math.max(0.8, opts.deep != null ? +opts.deep : 1.1);
    const p = pen("bossDesk", x, y, z, yaw, opts);
    const surf = p.col("wood"), cloth = p.col("cloth"), DT = shapesOn(), DK = P.darkwood, BR = 0xb08d4e;
    for (let a = -1; a <= 1; a += 2) {
      const lat = a * (L / 2 - 0.32);
      p.put(lat, 0, 0, 0.58, 0.07, D - 0.14, dim(DK, 0.7), wd({ round: 0.006 }));
      p.put(lat, 0.07, 0, 0.56, 0.6, D - 0.18, DK, wd({ round: 0.006 }));
      if (DT) { for (let i = 0; i < 3; i++) front(p, lat, 0.085 + i * 0.195, -(D - 0.18) / 2, 0.52, 0.185, DK, -1, { bar: 0.12 }, BR); front(p, lat, 0.085, (D - 0.18) / 2, 0.52, 0.575, DK, 1, null); }
    }
    p.put(0, 0.08, D / 2 - 0.12, L - 1.16, 0.58, 0.03, DK, wd());
    if (DT) front(p, 0, 0.1, D / 2 - 0.105, L - 1.2, 0.54, DK, 1, null);
    p.put(0, 0.665, 0, L - 0.08, 0.035, D - 0.08, DK, wd({ round: 0.01 }));
    const top = p.put(0, 0.7, 0, L, 0.04, D, surf, wd({ solid: true, band: [0, 0.74], round: DT ? 0.013 : null }));   // worktop → 0.74 (the whole desk is solid)
    if (DT) { p.put(-0.1, 0.74, -0.14, 0.7, 0.005, 0.48, 0x2f4238, { round: 0.002 }); p.put(-0.1, 0.7455, -0.14, 0.66, 0.0015, 0.44, 0x3a5146); p.put(-0.85, 0.74, 0.05, 0.1, 0.11, 0.1, 0x2a2622, { lathe: "mug" }); }
    p.put(0, 0.74, D / 2 - 0.10, 0.3, 0.05, 0.05, BR, DT ? { round: 0.008 } : null);               // nameplate
    monitor(p, 0.55, D / 2 - 0.34, 0.74, 0.66);
    // THE THRONE: high-back, on a column and five feet, behind the desk.
    const tf = -(D / 2 + 0.52);
    if (DT) for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3, c = Math.cos(a), s = Math.sin(a); p.geo(0, 0, tf, FK.tube("tcs" + i, [[c * 0.03, 0.085, s * 0.03, 0.022], [c * 0.16, 0.075, s * 0.16, 0.018], [c * 0.29, 0.056, s * 0.29, 0.013]], 0.018, { seg: 5 }), DK, wd()); p.put(c * 0.285, 0, tf + s * 0.285, 0.048, 0.05, 0.048, 0x0c0e11, { round: 0.02 }); }
    else p.put(0, 0, tf, 0.54, 0.05, 0.54, P.chair);
    p.put(0, 0.05, tf, 0.07, 0.34, 0.07, P.chair, DT ? { cyl: 0.85 } : null);
    p.put(0, 0.36, tf, 0.44, 0.05, 0.44, P.chair, DT ? { round: 0.015 } : null);
    const tTop = p.put(0, 0.38, tf, 0.6, 0.12, 0.58, cloth, cl({ solid: true, band: seatBand(0.50), soft: 0.045, crown: 0.02 }));   // cushion → 0.50
    if (DT) {
      p.geo(0, 0.88, tf - 0.28, FK.pose(FK.shape({ soft: 0.045, crown: 0.012 }, 0.6, 0.86, 0.1), -0.09, 0, 0), cloth, cl({ solid: true, band: [0, 1.30] }));
      for (let k = 0; k < 4; k++) p.geo(0, 0.6 + k * 0.185, tf - 0.205 - k * 0.0165, FK.pose(FK.shape({ soft: 0.03, crown: 0.02 }, 0.5, 0.175, 0.07), -0.09, 0, 0), cloth, cl());    // the BOLSTERS down its face
      for (let a = -1; a <= 1; a += 2) { p.geo(0, 0, tf, FK.tube("thr" + a, [[a * 0.2, 0.39, 0.02], [a * 0.31, 0.42, 0.04], [a * 0.33, 0.68, 0.06]], 0.016, { seg: 6 }), P.shelf); p.put(a * 0.33, 0.68, tf - 0.02, 0.075, 0.045, 0.36, cloth, cl({ round: 0.02 })); }
    } else p.put(0, 0.50, tf - 0.27, 0.62, 0.80, 0.10, cloth, { solid: true, band: [0, 1.30] });
    p.seat(0, tf, yaw, "throne", 0.50, tTop);                                // looks out over the desk
    // TWO LOWER GUEST CHAIRS, facing the desk across it.
    const so = sub(opts, p), gf = D / 2 + 0.55; so.style = "uph"; so.frameCol = DK;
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
      const key = "furnish:" + name + "|" + toneKey(opts.tone) + "|" + (opts.frameCol != null ? opts.frameCol : "") + "|" + (opts.style || "") + "|" + (det() ? 1 : 0) + (shapesOn() ? "s" : "") + (opts.box && opts.box.seen ? "|seen" : ""), seen = !!(opts.box && opts.box.seen);
      // the anchors and the contract at the real spot, drawing nothing
      const rec = fn(x, y, z, yaw, Object.assign({}, opts, { box: NOBOX, solid: false, loose: null, _parts: null }));
      const seat = rec && rec.seats && rec.seats[0];
      const pr = PB.piece({
        key: key,
        build: function (box) {
          fn(0, 0, 0, 0, { box: function (bx, by, bz, w, h, d, col, oo) { box(bx, by, bz, w, h, d, seen ? asSeen(col) : col, oo && oo.furnShape); return null; },
            solid: false, tone: opts.tone, frameCol: opts.frameCol, style: opts.style, noAnchor: true });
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

  /* A HOST WHOSE COLOURS ARE THE ONES MEANT. Every swatch here is a hex the renderer takes for light: a dark one comes out a good deal
     paler than it is written, which the homes were tuned by eye to. A room whose walls and floor are given as they are seen wants its
     furniture so as well: the same pieces, through this box (box.seen: city/office_kit.js knows it too). What shines keeps its light. */
  const SEENC = window.THREE ? new window.THREE.Color() : null, asSeen = function (hex) { return SEENC ? SEENC.setHex(hex >>> 0).convertSRGBToLinear().getHex() : hex; };
  CBZ.furnishSeen = function (box) {
    if (!box || box.seen) return box;
    const f = function (x, y, z, w, h, d, col, o) { return box(x, y, z, w, h, d, o && o.emissive != null ? col : asSeen(col), o); };
    f.seen = true;
    return f;
  };

  CBZ.furnish = F;
})();
