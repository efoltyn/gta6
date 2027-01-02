/* ============================================================
   systems/debris.js — REAL DEBRIS. One fracture path for every game.

   THE LAW (owner, 2026-09-27): "I hate big cubes of fake debris. Make debris
   realer, all from the prop itself." Debris comes FROM THE THING THAT BROKE:
   its own triangles, its own material, its own UVs and paint. Nothing in this
   file invents a stand-in box.

   HOW
   1. GATHER. The source (any Object3D, or a world-space box + material, or a
      raw geometry) is read in WORLD space as a triangle soup carrying
      position / normal / uv / color / material-slot. Each mesh is a convex
      COMPONENT (every primitive three builds is convex); a merged geometry is
      split into welded connected components (a crate's planks come apart
      plank by plank because they were separate solids all along).
   2. FRACTURE. Each component is cut into Voronoi cells: every cell is the
      source solid clipped by the bisector half-spaces to its neighbours, and
      every cut is CLOSED with a cap polygon (convex solid => convex section).
      The outside faces of a piece are the source's own faces with the source
      UVs — the brick texture, the paint, the window mullion continue across
      the break. The cap faces are the INSIDE of the material: raw concrete,
      brick core, pale fresh wood, glass edge. Sites follow the material:
        concrete  — isotropic chunks, denser (smaller) around the impact
        brick     — flattened cells: stepped course-like blocks
        glass     — concentric ring sites around the impact: radial shards
        wood      — cells stretched along the grain: splinters and planks
        metal     — few cuts, pieces bent; poles SNAP at the hit height and
                    the stump stays standing
        foliage   — a few clumps plus a shower of leaf flecks
      Small components are not cut (a wheel, a lamp head, a bolt) — they
      come off whole, which is what small solid parts do.
   3. SIMULATE. Each piece is a rigid body: real gravity, a mass from its own
      volume x density, an isotropic inertia from its own extents, contact
      impulses at its own hull vertices against the floor (CBZ.floorAt),
      collider tops and a rubble height-field (pieces PILE on pieces), with
      restitution + Coulomb friction per material. A slab tips about its
      contact edge because the impulse is applied where it touches. Walls are
      a SWEPT contact for the whole flight (no tunnelling at blast speed, no
      4-second cutoff); a calm piece SLEEPS (skipped) until it bakes or is
      woken by a landing beside it, a blast impulse, or its support going.
   4. FREEZE. A piece that has been still for a moment is baked (world
      transform applied) into a merged static mesh per (cell, material) —
      rubble that costs one draw call per material per 16 m cell and zero
      CPU. Live bodies are capped per device (the iPad gets fewer at once,
      never uglier ones); overflow freezes the oldest resting piece first.
   5. GRIT + DUST. Small bits in the shape the material breaks into (stone
      chips, soil clods, flakes, glass shards, torn plate, track shoes, road
      wheels, hatch lids — section 5; instanced, coloured per bit from the source) and a pooled soft-dust cloud in the source's
      colour: brick dust is red, plaster white, dirt brown; leaves make none.

   PUBLIC API (CBZ.debris)
     shatter(source, opts)        -> {pieces, grit}   the main entry
         source: Object3D | {box:{minX,maxX,minY,maxY,minZ,maxZ}, material}
                 | {geometry, matrixWorld?, material}
         opts.at {x,y,z}          impact point (smaller, faster pieces there)
         opts.dir {x,y,z}         push direction (blast normal / car velocity)
         opts.power  0.3..3       how violent (default 1)
         opts.kind                'concrete'|'brick'|'glass'|'wood'|'metal'|
                                  'foliage'|'plastic'|'rubber'|'rock'|'dirt'
                                  (auto from each material when omitted)
         opts.maxPieces           budget for this call (device-capped)
         opts.size                target piece size in metres (per kind default)
         opts.hide                hide the source Object3D (default true)
         opts.owner               tag; clear(owner) removes its rubble
         opts.dust / opts.grit    false to suppress; number to scale
         opts.snap                force pole-snap (true) / forbid it (false)
         opts.anchorStump         keep a snapped pole's base standing (default true)
         opts.solid               settled big pieces register colliders
     chips(x, y, z, opts)         grit + dust only, for a hit with no source
                                  solid (bullet on a wall, blast on asphalt).
                                  opts {kind, color, count, dir, power, dust,
                                  shape, size, speed, burn, burnFrac, fires}
     wreckage(x, y, z, opts)      what a holed or killed hull sheds: torn plate
                                  in its paint, track shoes, road wheels, a
                                  hatch, some of it burning (see section 5)
     dust(x, y, z, opts)          a colour-matched dust cloud {color, kind, power, radius}
     kindOf(material)             the kind this file would infer
     tag(object, kind)            declare an object's material kind
     clear(owner?)                remove live + frozen debris (all, or one owner)
     clearNear(x, z, r)           haul off every piece within r (a crew clearing a lot)
     trim(owner, keep, maxAge)    keep one owner's newest `keep` settled pieces, age out the rest off-lens
     impulse(x, y, z, R, power)   radial shove (m/s at the centre) through the LIVE
                                  pieces, waking sleepers; baked rubble is static
   SHARED WITH EVERY LOOSE BODY (see below): CBZ.PHYS gravities and
   CBZ.looseContact (swept segment vs colliders, pushOut, ground).
     pile(o) / adopt(obj, o)      settled rubble mound / hand a whole part to the sim
     bake(obj, o)                 settle a whole part where it lies, straight into the merged rubble
     keep(obj, o)                 keep a big settled object AS rubble where it lies, with the caller's fitted colliders (o.cols)
                                  (o.whole "all": a multi-mesh part as ONE body)
     chunkGeo(i)                  shared irregular chunk geometry for authored scenery rubble
     stats()                      live/static/grit counts for audits
   Everything is headless-safe and never throws into a caller.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  // ---- seeded LCG (replay/MP determinism, same idiom as crashfx.js) --------
  let _rs = 60613;
  function rng() { _rs = (_rs * 1103515245 + 12345) & 0x7fffffff; return _rs / 0x7fffffff; }
  function rr(a, b) { return a + (b - a) * rng(); }

  const DEVICE = CBZ.deviceClass || "desktop";
  const PHONE = DEVICE === "phone", TABLET = DEVICE === "tablet";
  // Live rigid bodies at once. Pieces freeze fast, so this is a burst budget.
  const LIVE_CAP = PHONE ? 36 : TABLET ? 64 : 140;
  // Frozen pieces kept as merged rubble (oldest, farthest evicted first).
  const STATIC_CAP = PHONE ? 120 : TABLET ? 900 : 2400;
  const GRIT_CAP = PHONE ? 140 : TABLET ? 340 : 680;      // chips, all variants
  const GLINT_CAP = PHONE ? 140 : TABLET ? 240 : 420;      // sparkling glass micro-glints
  const PER_CALL_CAP = PHONE ? 14 : TABLET ? 24 : 44;      // pieces per shatter
  /* ---- ONE SET OF GRAVITIES (CBZ.PHYS) -----------------------------------
     Three honest numbers, one place. Loose things that are not people fall at
     the real rate; people fall at the tuned gameplay rate (TUNE.gravity, the
     jump/fall feel every character is balanced around); a thrown vehicle keeps
     the heavier arc the tornado/crash code was tuned with. Consumers that load
     BEFORE this file (bodyfall.js) read it at runtime with the same defaults,
     so load order never changes a number. G_ACTOR is a getter so a live TUNE
     edit is seen without a reload. */
  if (!CBZ.PHYS) {
    CBZ.PHYS = {
      G_REAL: 9.81,
      get G_ACTOR() { return (CBZ.TUNE && CBZ.TUNE.gravity) || 22; },
      G_VEHICLE: 19.2,
    };
  }
  const G = CBZ.PHYS.G_REAL;
  const CELL = PHONE ? 64 : 16;                                         // static bucket size (m)
  const HF = 0.3;                                          // rubble height-field cell (m)

  /* ---- THE LIMITS EVERY LOOSE PIECE OBEYS (2026-10-15) ------------------
     Owner: "pieces of buildings don't follow physics and sometimes fly way up
     in the air". Nothing here was capped: a blast's shove (impulse) took any
     power it was handed, a launch's speed was power x mass x nearness with no
     ceiling, and the only thing that could hold a piece up was a floor. Every
     piece of every disaster now goes through the one body sim below, and the
     sim refuses the impossible:
       V_MAX    m/s   the fastest a piece of a building moves (a 40 m/s chunk
                      is already a blast fragment; nothing in a disaster the
                      island stages throws masonry faster)
       V_UP     m/s   the fastest it CLIMBS (a 16 m/s climb tops out ~13 m up)
       W_MAX  rad/s   tumble
       A_MEDIUM  m/s2 the most a wind or a current accelerates a piece
       CEIL     m     above this height over its floor a fluid gives a piece
                      no more lift: a tornado carries debris round and out,
                      it does not post it into orbit
       ALT_MAX  m     a climbing piece this far over its floor stops climbing */
  const V_MAX = 40, V_UP = 16, W_MAX = 20, A_MEDIUM = 3 * G, CEIL = 30, ALT_MAX = 90;
  function clampBody(b) {
    const v = b.v;
    const s2 = v.x * v.x + v.y * v.y + v.z * v.z;
    if (s2 > V_MAX * V_MAX) v.multiplyScalar(V_MAX / Math.sqrt(s2));
    if (v.y > V_UP) v.y = V_UP;
    const w2 = b.w.lengthSq();
    if (w2 > W_MAX * W_MAX) b.w.multiplyScalar(W_MAX / Math.sqrt(w2));
    if (!isFinite(v.x + v.y + v.z)) v.set(0, 0, 0);
    if (!isFinite(b.w.x + b.w.y + b.w.z)) b.w.set(0, 0, 0);
  }

  /* ---- FLUIDS: WIND AND WATER ARE FORCES ON THE BODY (CBZ.debris.medium) --
     A disaster that moves pieces with air or water registers the fluid, it
     never sets a piece's position. medium(id, fn) / medium(id, null).
       fn(x, y, z, out) -> truthy where the point is in that fluid, filling
         out.vx, out.vy, out.vz   the fluid's velocity there (m/s)
         out.rho                  its density (kg/m3; air 1.225, water 1000)
         out.surf                 (optional) its top surface: the body's
                                  submerged share scales the drag, and the
                                  displaced water holds it up (buoyancy from
                                  the body's own density, so timber floats
                                  and concrete is only lightened)
         out.ceil                 (optional) no upward push above this y
     The force is quadratic drag, 0.5 rho Cd A |u - v| (u - v) / m, applied as
     an exponential relaxation toward the fluid's velocity (stable at any
     step: a piece can never overshoot the wind that carries it), capped at
     A_MEDIUM, and the body still falls, collides, piles and sleeps exactly
     as every other piece does. */
  const media = new Map();
  const _md = { vx: 0, vy: 0, vz: 0, rho: 1.225, surf: null, ceil: null };
  function sampleMedium(fn, x, y, z) {
    _md.vx = 0; _md.vy = 0; _md.vz = 0; _md.rho = 1.225; _md.surf = null; _md.ceil = null;
    let ok = false;
    try { ok = !!fn(x, y, z, _md); } catch (e) { ok = false; }
    return ok && isFinite(_md.vx + _md.vy + _md.vz);
  }
  // returns the strongest fluid acceleration it applied (m/s2), 0 when none
  function applyMedia(b, p, dt, apply) {
    if (!media.size) return 0;
    let peak = 0;
    const hh = Math.max(0.05, (b.ext[0] + b.ext[1] + b.ext[2]) / 3);
    const dens = b.mass / Math.max(1e-4, b.V || 1e-4);
    for (const fn of media.values()) {
      if (!sampleMedium(fn, p.x, p.y, p.z)) continue;
      let frac = 1, buoy = 0;
      if (_md.surf != null && isFinite(_md.surf)) {
        frac = Math.max(0, Math.min(1, (_md.surf - (p.y - hh)) / (2 * hh)));
        if (frac <= 0) continue;
        buoy = Math.min(2 * G, G * frac * _md.rho / Math.max(50, dens));
      }
      const rx = _md.vx - b.v.x, ry = _md.vy - b.v.y, rz = _md.vz - b.v.z;
      const rl = Math.sqrt(rx * rx + ry * ry + rz * rz);
      const beta = 0.5 * _md.rho * (b.cd || 1) * (b.area || 1) / Math.max(0.05, b.mass) * frac;
      const a = Math.min(A_MEDIUM, beta * rl * rl) + buoy;
      if (a > peak) peak = a;
      if (!apply) continue;
      let k = 1 - Math.exp(-beta * rl * dt);
      if (rl * k > A_MEDIUM * dt) k = A_MEDIUM * dt / rl;
      let dvx = rx * k, dvy = ry * k + buoy * dt, dvz = rz * k;
      // above its ceiling (or far up over its floor) the fluid stops lifting it
      const ceil = _md.ceil != null && isFinite(_md.ceil) ? _md.ceil : b.floorY + CEIL;
      if (dvy > 0 && p.y > ceil) dvy = 0;
      b.v.x += dvx; b.v.y += dvy; b.v.z += dvz;
      // water takes the tumble out of it
      if (_md.surf != null) b.w.multiplyScalar(Math.max(0, 1 - 1.5 * frac * dt));
    }
    return peak;
  }

  /* ==== LOOSE-BODY CONTACT (CBZ.looseContact, alias CBZ.debrisContact) =====
     The one swept test every loose thing in the game uses against the world
     colliders: rigid debris, quake masonry, tornado-thrown cars, human and
     animal ragdoll points. It is a SEGMENT (last position -> this position)
     against each collider box grown by the body's radius (Minkowski AABB, or
     the oriented body in its own frame when the record carries `yaw`), so a
     fast piece meets the FIRST face it crosses instead of being found on the
     far side of a 0.2 m wall and pushed out the wrong way. Height bands
     (y0/y1) are real boxes here: a piece can land on a collider's TOP, hit
     its SIDE, or pass under a band that starts above it.

       segment(ax,ay,az, bx,by,bz, pad, cols, out, opts) -> bool
         first entry along A->B among `cols`; out = {t, x,y,z, nx,ny,nz, c}
         (x,y,z is the body centre AT contact, already `pad` off the face).
         A box the segment STARTS inside is skipped (a piece born in its own
         wall leaves freely; depenetration is pushOut's job, not this one's).
       sweep(ax,ay,az, bx,by,bz, pad, out, opts) -> bool
         same, gathering its own candidates through CBZ.queryCollidersNear.
       pushOut(x,y,z, pad, c, out, opts) -> bool
         shortest exit from box c (sides, and the top when banded).
       ground(x, z, fromY)    groundAt(fromY) (roofs/platforms) else floorAt.
     opts: skip(c) -> true to ignore a collider; sides: true = side faces
     only (a body whose floor is groundAt's job); padY: grow the height band
     by this instead of `pad` (a ragdoll point uses CBZ.collide's 0.1 so it
     can lie ON a low box); defTop = the top of a
     collider with no y band (default Infinity = full height, the same as
     CBZ.collide); defBot likewise (default -Infinity).
     Pure arithmetic, zero allocation per call; headless-safe. */
  const LC_EPS = 0.002;
  /* ---- ZERO GARBAGE PER CALL ----------------------------------------------
     A jet into a tower drops a few hundred pieces through a column of a
     hundred stacked boxes each, and this is the loop every one of them runs
     every substep. Three things in it used to make a number on the heap per
     collider per piece per step (~2 GB of garbage over one strike on the
     tablet profile, the iPad's heap peak):
       - doubles handed to a call that is not inlined are boxed: the inputs
         ride typed scratch arrays instead (_LS here, _SL for the slab test);
       - the city's colliders come in dozens of hidden classes, so every
         c.minX read is a megamorphic load, and a megamorphic load of a
         number field copies it into a fresh heap number. Inside one
         debris frame each collider is read ONCE into a row of LCT (keyed by
         a small-integer stamp on the collider) and every later piece reads
         the row;
       - the skip test was a closure per body called per collider.
     The public segment/pushOut keep their signatures and read the collider
     itself (no frame open = no cache), so a caller outside the debris step
     (ragdolls, the tornado) always sees the box as it is now. */
  // _LS = [ax,ay,az, bx,by,bz, pad, padY, defBot, defTop]
  const _LS = new Float64Array(10);
  // (doubles in a Float64Array: a double stored in a module-scope `let` is a
  // fresh heap number per store, per collider, per debris body, per step)
  const _LC = new Float64Array(4);   // [-, t, axis, sign]
  /* a collider's numbers, one row of LCT_W:
     [minX,maxX,minZ,maxZ, y0,y1, yaw, cx,cz,hw,hd, flags]
     flags: 1 = has y0, 2 = has y1, 4 = no minX (not a box) */
  const LCT_W = 12;
  let LCT = new Float64Array(LCT_W * 512);
  let lcGen = 1, lcSlot = 1, lcOpen = false;   // slot 0: the uncached scratch row
  function lcFrame(open) {
    lcOpen = open;
    if (open) { lcGen = lcGen >= 0x3fffffff ? 1 : lcGen + 1; lcSlot = 1; }
  }
  function lcRow(c, cached) {
    let o = 0;
    if (cached && lcOpen) {
      if (c._lcg === lcGen) return c._lci;
      if ((lcSlot + 1) * LCT_W > LCT.length) { const n = new Float64Array(LCT.length * 2); n.set(LCT); LCT = n; }
      o = lcSlot * LCT_W; lcSlot++;
      c._lcg = lcGen; c._lci = o;
    }
    const T = LCT;
    let f = 0;
    if (c.minX == null) f |= 4;
    T[o] = c.minX; T[o + 1] = c.maxX; T[o + 2] = c.minZ; T[o + 3] = c.maxZ;
    if (c.y0 != null) { f |= 1; T[o + 4] = c.y0; }
    if (c.y1 != null) { f |= 2; T[o + 5] = c.y1; }
    const yw = c.yaw;
    if (yw) { T[o + 6] = yw; T[o + 7] = c.cx; T[o + 8] = c.cz; T[o + 9] = c.hw; T[o + 10] = c.hd; }
    else T[o + 6] = 0;
    T[o + 11] = f;
    return o;
  }
  // slab test of A + t*D against [x0,x1]x[y0,y1]x[z0,z1]; writes _LC[1]/_LC[2]/_LC[3]

  /* INPUTS IN A TYPED SCRATCH, NOT ARGUMENTS. lcSlab is too big to inline,
     and every double handed to (or returned by) a non-inlined call is boxed:
     12 heap numbers per collider per piece per step, ~0.7 GB in a 30 s drive
     with one aircraft crash (phone profile). _SL = [ax,ay,az,dx,dy,dz,x0,x1,y0,y1,z0,z1] */
  const _SL = new Float64Array(12);
  function lcSlab() {
    const S0 = _SL;
    const ax = S0[0], ay = S0[1], az = S0[2], dx = S0[3], dy = S0[4], dz = S0[5];
    const x0 = S0[6], x1 = S0[7], y0 = S0[8], y1 = S0[9], z0 = S0[10], z1 = S0[11];
    let tmin = -Infinity, tmax = Infinity, axis = -1, sg = 0;
    // X
    if (dx > -1e-9 && dx < 1e-9) { if (ax < x0 || ax > x1) return 0; }
    else {
      let t1 = (x0 - ax) / dx, t2 = (x1 - ax) / dx, s = -1;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = 0; sg = s; }
      if (t2 < tmax) tmax = t2;
    }
    // Y
    if (dy > -1e-9 && dy < 1e-9) { if (ay < y0 || ay > y1) return 0; }
    else {
      let t1 = (y0 - ay) / dy, t2 = (y1 - ay) / dy, s = -1;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = 1; sg = s; }
      if (t2 < tmax) tmax = t2;
    }
    // Z
    if (dz > -1e-9 && dz < 1e-9) { if (az < z0 || az > z1) return 0; }
    else {
      let t1 = (z0 - az) / dz, t2 = (z1 - az) / dz, s = -1;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = 2; sg = s; }
      if (t2 < tmax) tmax = t2;
    }
    if (tmin > tmax || tmax < 0) return 0;          // miss / box behind
    if (tmin < 0 || axis < 0) return 2;             // started inside
    if (tmin > 1) return 0;                         // beyond this step
    _LC[1] = tmin; _LC[2] = axis; _LC[3] = sg;
    return 1;
  }
  /* the segment test on _LS: the first of cols[0..n) the segment enters.
     skip: the caller's skip(c) or null; dbg: a debris body's own test (skip
     settled debris and the boxes in `ign`, the ones it was born inside);
     cached: read colliders through this frame's rows. */
  function lcSegIn(cols, n, sides, skip, dbg, ign, cached, out) {
    const S = _LS;
    const ax = S[0], ay = S[1], az = S[2];
    const dx = S[3] - ax, dy = S[4] - ay, dz = S[5] - az;
    const pad = S[6], py = S[7], dB = S[8], dT = S[9];
    let best = Infinity, bnx = 0, bny = 0, bnz = 0, bc = null;
    for (let i = 0; i < n; i++) {
      const c = cols[i];
      if (!c) continue;
      if (dbg && (c.debris || (ign !== null && ign.has(c)))) continue;
      // (the caller's skip first: it may run a contact query of its own)
      if (skip !== null && skip(c)) continue;
      const r = lcRow(c, cached), T = LCT, f = T[r + 11];
      if (f & 4) continue;                                    // not a box
      // the height band: no y0 = defBot, no y1 = defTop
      const y0 = (f & 1) ? T[r + 4] : dB, y1 = (f & 2) ? T[r + 5] : dT;
      if (!(y1 > y0)) continue;
      let nx = 0, ny = 0, nz = 0;
      const yaw = T[r + 6];
      if (yaw) {
        const co = Math.cos(yaw), si = Math.sin(yaw);
        const rx = ax - T[r + 7], rz = az - T[r + 8];
        const lx = rx * co - rz * si, lz = rx * si + rz * co;         // world -> local (physics.js oriPush)
        const ldx = dx * co - dz * si, ldz = dx * si + dz * co;
        const hw = T[r + 9], hd = T[r + 10];
        _SL[0] = lx; _SL[1] = ay; _SL[2] = lz; _SL[3] = ldx; _SL[4] = dy; _SL[5] = ldz;
        _SL[6] = -hw - pad; _SL[7] = hw + pad; _SL[8] = y0 - py; _SL[9] = y1 + py; _SL[10] = -hd - pad; _SL[11] = hd + pad;
        if (lcSlab() !== 1 || _LC[1] >= best || (sides && _LC[2] === 1)) continue;
        let lnx = 0, lnz = 0;
        if (_LC[2] === 0) lnx = _LC[3]; else if (_LC[2] === 2) lnz = _LC[3]; else ny = _LC[3];
        nx = lnx * co + lnz * si; nz = -lnx * si + lnz * co;          // local -> world
      } else {
        _SL[0] = ax; _SL[1] = ay; _SL[2] = az; _SL[3] = dx; _SL[4] = dy; _SL[5] = dz;
        _SL[6] = T[r] - pad; _SL[7] = T[r + 1] + pad; _SL[8] = y0 - py; _SL[9] = y1 + py; _SL[10] = T[r + 2] - pad; _SL[11] = T[r + 3] + pad;
        if (lcSlab() !== 1 || _LC[1] >= best || (sides && _LC[2] === 1)) continue;
        if (_LC[2] === 0) nx = _LC[3]; else if (_LC[2] === 1) ny = _LC[3]; else nz = _LC[3];
      }
      best = _LC[1]; bnx = nx; bny = ny; bnz = nz; bc = c;
    }
    if (!bc) return false;
    out.t = best; out.nx = bnx; out.ny = bny; out.nz = bnz; out.c = bc;
    out.x = ax + dx * best + bnx * LC_EPS;
    out.y = ay + dy * best + bny * LC_EPS;
    out.z = az + dz * best + bnz * LC_EPS;
    return true;
  }
  // the shortest exit of the point _LS[0..2] (grown by _LS[6], band by _LS[7]) from c
  function lcPushIn(c, sides, cached, out) {
    const r = lcRow(c, cached), T = LCT, S = _LS, f = T[r + 11];
    const y0 = (f & 1) ? T[r + 4] : S[8], y1 = (f & 2) ? T[r + 5] : S[9];
    const x = S[0], y = S[1], z = S[2], pad = S[6], py = S[7];
    if (y < y0 - py || y > y1 + py) return false;
    let lx = x, lz = z, hx0, hx1, hz0, hz1, co = 1, si = 0;
    const yaw = T[r + 6];
    if (yaw) {
      co = Math.cos(yaw); si = Math.sin(yaw);
      const rx = x - T[r + 7], rz = z - T[r + 8];
      lx = rx * co - rz * si; lz = rx * si + rz * co;
      hx0 = -T[r + 9]; hx1 = T[r + 9]; hz0 = -T[r + 10]; hz1 = T[r + 10];
    } else { hx0 = T[r]; hx1 = T[r + 1]; hz0 = T[r + 2]; hz1 = T[r + 3]; }
    hx0 -= pad; hx1 += pad; hz0 -= pad; hz1 += pad;
    if (lx <= hx0 || lx >= hx1 || lz <= hz0 || lz >= hz1) return false;
    let d = lx - hx0, nx = -1, nz = 0, ny = 0;
    if (hx1 - lx < d) { d = hx1 - lx; nx = 1; nz = 0; }
    if (lz - hz0 < d) { d = lz - hz0; nx = 0; nz = -1; }
    if (hz1 - lz < d) { d = hz1 - lz; nx = 0; nz = 1; }
    if (!sides && isFinite(y1) && y1 + py - y < d) { d = y1 + py - y; nx = 0; nz = 0; ny = 1; }
    d += LC_EPS;
    const wnx = yaw ? nx * co + nz * si : nx, wnz = yaw ? -nx * si + nz * co : nz;
    out.nx = wnx; out.ny = ny; out.nz = wnz; out.c = c; out.t = 0;
    out.x = x + wnx * d; out.y = y + ny * d; out.z = z + wnz * d;
    return true;
  }
  function lcOpts(pad, o) {
    _LS[6] = pad;
    _LS[7] = o && o.padY != null ? o.padY : pad;
    _LS[8] = o && o.defBot != null ? o.defBot : -Infinity;
    _LS[9] = o && o.defTop != null ? o.defTop : Infinity;
  }
  function lcSegment(ax, ay, az, bx, by, bz, pad, cols, out, o) {
    _LS[0] = ax; _LS[1] = ay; _LS[2] = az; _LS[3] = bx; _LS[4] = by; _LS[5] = bz;
    lcOpts(pad, o);
    return lcSegIn(cols, cols.length, !!(o && o.sides), (o && o.skip) || null, false, null, false, out);
  }
  const _lcCols = [];
  function lcSweep(ax, ay, az, bx, by, bz, pad, out, o) {
    if (!CBZ.queryCollidersNear) return false;
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const r = Math.hypot(bx - ax, bz - az) * 0.5 + pad + 0.1;
    let cols;
    try { cols = CBZ.queryCollidersNear(mx, mz, r, _lcCols); } catch (e) { return false; }
    return lcSegment(ax, ay, az, bx, by, bz, pad, cols, out, o);
  }
  function lcPushOut(x, y, z, pad, c, out, o) {
    _LS[0] = x; _LS[1] = y; _LS[2] = z;
    lcOpts(pad, o);
    return lcPushIn(c, !!(o && o.sides), false, out);
  }
  function lcGround(x, z, fromY) {
    let g;
    try { g = CBZ.groundAt ? CBZ.groundAt(x, z, fromY) : (CBZ.floorAt ? CBZ.floorAt(x, z, fromY) : 0); } catch (e) { g = 0; }
    return isFinite(g) ? g : 0;
  }
  CBZ.looseContact = CBZ.debrisContact = {
    segment: lcSegment, sweep: lcSweep, pushOut: lcPushOut, ground: lcGround,
  };

  /* ---- MATERIAL KINDS -----------------------------------------------------
     density kg/m3, size = target piece diameter (m), e = restitution,
     mu = friction, core = the colour of the inside of the material, coreMix =
     how much the inside ignores the paint, dust/grit colours, drag = air. */
  const KINDS = {
    concrete: { density: 2400, size: 0.62, e: 0.16, mu: 0.8, core: 0x9d998f, coreMix: 0.7, dust: 0xb3ada2, grit: 0x8c877e, drag: 0.02, gritN: 16 },
    brick:    { density: 1900, size: 0.42, e: 0.14, mu: 0.85, core: 0xa35a3c, coreMix: 0.45, coreShade: 0.78, dust: 0xb88467, grit: 0x93503a, drag: 0.02, gritN: 20, flat: 2.1 },
    glass:    { density: 2500, size: 0.21, e: 0.22, mu: 0.26, core: 0xe2f6f2, coreMix: 0.45, dust: null, grit: 0xdcf2f6, drag: 0.28, gritN: 34, glass: true },
    wood:     { density: 650,  size: 0.5,  e: 0.3,  mu: 0.6, core: 0xd2ad74, coreMix: 0.65, dust: 0xbfa17a, grit: 0xb08a58, drag: 0.08, gritN: 14, grain: 0.28 },
    metal:    { density: 2700, size: 1.1,  e: 0.28, mu: 0.45, core: 0x8e9196, coreMix: 0.35, dust: 0x8a847a, grit: 0x5d6066, drag: 0.03, gritN: 6, bend: true },
    foliage:  { density: 380,  size: 0.7,  e: 0.08, mu: 0.9, core: 0x4f6a2e, coreMix: 0.3, dust: null, grit: 0x5d7a31, drag: 0.9, gritN: 30, leaves: true },
    plastic:  { density: 1100, size: 0.5,  e: 0.35, mu: 0.5, core: null, coreMix: 0.1, dust: 0xa8a8a0, grit: null, drag: 0.1, gritN: 6 },
    rubber:   { density: 1200, size: 9,    e: 0.45, mu: 0.9, core: 0x222222, coreMix: 0.2, dust: 0x77726a, grit: 0x2a2a2a, drag: 0.03, gritN: 0 },
    rock:     { density: 2600, size: 0.7,  e: 0.18, mu: 0.8, core: 0x8b8378, coreMix: 0.5, coreShade: 0.88, dust: 0xa39684, grit: 0x7d7568, drag: 0.02, gritN: 14 },
    dirt:     { density: 1500, size: 0.35, e: 0.05, mu: 0.95, core: 0x6f5a41, coreMix: 0.5, dust: 0x8c7658, grit: 0x5e4a35, drag: 0.05, gritN: 22 },
    sand:     { density: 1600, size: 0.3,  e: 0.04, mu: 0.95, core: 0xb39568, coreMix: 0.5, dust: 0xc9b089, grit: 0xa98c60, drag: 0.06, gritN: 24 },
    snow:     { density: 400,  size: 0.3,  e: 0.03, mu: 0.6, core: 0xe8eef2, coreMix: 0.3, dust: 0xf2f5f8, grit: 0xdfe6ec, drag: 0.4, gritN: 20 },
    asphalt:  { density: 2300, size: 0.45, e: 0.14, mu: 0.85, core: 0x3b3b3b, coreMix: 0.5, dust: 0x7c776e, grit: 0x2f2f30, drag: 0.02, gritN: 18 },
  };
  function K(kind) { return KINDS[kind] || KINDS.concrete; }

  const _c = new THREE.Color(), _c2 = new THREE.Color();
  function matColor(mat, out) {
    out = out || _c;
    // a textured skin (or a white-coloured veneer) is painted by its map: the
    // colour it reads as is the skin colour it was made for
    const tone = mat ? _skinTone.get(mat) : undefined;
    if (tone != null) out.setHex(tone);
    else if (mat && mat.color) out.copy(mat.color); else out.setRGB(0.6, 0.6, 0.6);
    return out;
  }
  /* What is this material made of? An explicit tag wins; then names; then the
     physical tells (see-through => glass, metalness => metal); then colour.
     Default is concrete — the city is mostly concrete. */
  function kindOf(mat, obj) {
    if (Array.isArray(mat)) mat = mat[0];
    if (typeof mat === "string") {
      const s = mat.toLowerCase();
      if (KINDS[s]) return s;
      if (/glass|window|pane|windshield|mirror/.test(s)) return "glass";
      return "concrete";
    }
    const tagO = obj && obj.userData && obj.userData.debrisKind;
    if (tagO) return tagO;
    if (obj && obj.userData && obj.userData.carGlass) return "glass";
    if (!mat) return "concrete";
    if (mat.userData && mat.userData.debrisKind) return mat.userData.debrisKind;
    const nm = ((mat.name || "") + " " + ((obj && obj.name) || "")).toLowerCase();
    if (/glass|window|pane|windshield|mirror/.test(nm)) return "glass";
    if (/brick/.test(nm)) return "brick";
    if (/wood|plank|timber|crate|fence|bark|trunk|log|pallet/.test(nm)) return "wood";
    if (/leaf|leaves|foliage|canopy|bush|hedge|grass/.test(nm)) return "foliage";
    if (/tire|tyre|rubber/.test(nm)) return "rubber";
    if (/metal|steel|iron|chrome|alumin|pole|lamp|sign|rail/.test(nm)) return "metal";
    if (/plastic|cone|bin/.test(nm)) return "plastic";
    if (/rock|stone|boulder/.test(nm)) return "rock";
    if (mat.transmission > 0 || (mat.transparent && mat.opacity < 0.95)) return "glass";
    if (mat.metalness != null && mat.metalness > 0.45) return "metal";
    const c = matColor(mat, _c2), hsl = {};
    c.getHSL(hsl);
    // saturated green = plant; warm mid red-brown = brick; saturated warm
    // yellow-brown = wood. Everything grey-ish stays concrete.
    if (hsl.s > 0.25 && hsl.h > 0.18 && hsl.h < 0.45 && hsl.l < 0.55) return "foliage";
    if (hsl.s > 0.3 && (hsl.h < 0.045 || hsl.h > 0.97) && hsl.l > 0.2 && hsl.l < 0.55) return "brick";
    if (hsl.s > 0.3 && hsl.h >= 0.05 && hsl.h < 0.12 && hsl.l > 0.2 && hsl.l < 0.6) return "wood";
    return "concrete";
  }

  /* ---- shared materials ----------------------------------------------------
     CORE: the inside of every broken solid. One material for all kinds — the
     per-vertex colour carries the kind (raw concrete, brick core, fresh wood)
     and a small grain texture keeps a fracture face from reading as plastic. */
  let _coreMat = null;
  function coreMat() {
    if (_coreMat) return _coreMat;
    let map = null;
    try {
      const S = 64, cv = document.createElement("canvas"); cv.width = cv.height = S;
      const x = cv.getContext("2d"), img = x.createImageData(S, S);
      for (let i = 0; i < S * S; i++) {
        const v = 200 + ((rng() * 55) | 0) - (rng() < 0.08 ? 60 : 0);
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      map = new THREE.CanvasTexture(cv);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
    } catch (e) { map = null; }
    _coreMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map });
    _coreMat.name = "debrisCore"; _coreMat._shared = true;
    return _coreMat;
  }
  /* GLASS DRAWS AS GLASS. The panes a building is glazed with are drawn in
     their pools with no shadows and after the opaque world (renderOrder 1).
     A piece of a pane that casts and receives shadows reads darker than the
     pane it came from, so anything made only of see-through materials keeps
     the pane's own draw settings. */
  function seeThrough(mat) {
    if (Array.isArray(mat)) { if (!mat.length) return false; for (const m of mat) if (!m || !m.transparent) return false; return true; }
    return !!(mat && mat.transparent);
  }
  function drawAsGlass(mesh) {
    mesh.castShadow = false; mesh.receiveShadow = false;
    if (mesh.renderOrder < 1) mesh.renderOrder = 1;
  }
  // flat (zero-thickness) sources need both faces once they tumble
  const _dsCache = new WeakMap();
  function doubleSided(mat) {
    if (!mat || mat.side === THREE.DoubleSide) return mat;
    let m = _dsCache.get(mat);
    if (!m) { m = mat.clone(); m.side = THREE.DoubleSide; m._shared = true; _dsCache.set(mat, m); }
    return m;
  }

  /* ---- PHOTOREALISTIC FRACTURED GLASS MATERIALS ---------------------------
     Real broken glass never reads as a flat translucent cyan sheet:
       1. FACES: crystal clear straight-on (low alpha ~0.18-0.28 preserving the
          pane's subtle tint), jumping to bright sky-mirroring Fresnel at
          grazing angles, and firing razor-sharp white specular sun-glints as
          each facet tumbles through the reflection angle.
       2. CUT EDGES (Voronoi cap faces): thick frosted pale-jade / ice-white
          total-internal-reflection rim that crisply outlines every shard's
          jagged silhouette against both dark interiors and bright sky.
     Pooled per source material (WeakMap), DoubleSide, depthWrite=false, so
     overlapping flying shards never punch depth holes through each other and
     all settled shards from the same window tint merge into 2 static draw
     calls per 16 m rubble bucket. */
  const _glassSunView = { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() };
  const _glassLight = { value: 1.0 };
  const _glassSunW = new THREE.Vector3();
  const _glassMatsAll = [];
  let _glassEnvBound = null;
  const _glassFaceCache = new WeakMap();
  const _glassEdgeCache = new WeakMap();
  let _glassDefaultFace = null, _glassDefaultEdge = null;
  const GLASS_FRAG_OUT = "gl_FragColor = vec4( outgoingLight, diffuseColor.a );";

  function syncGlassUniforms() {
    let L = 1.0;
    if (CBZ.dayLight != null) L = Math.max(0.22, Math.min(1.0, CBZ.dayLight));
    else if (CBZ.sun && CBZ.sun.intensity != null) L = Math.max(0.22, Math.min(1.0, CBZ.sun.intensity * 0.85 + 0.2));
    _glassLight.value = L;
    // View-space sun direction for crisp specular tumble glints
    const sun = CBZ.sun;
    if (sun && sun.position && sun.position.lengthSq() > 1e-4) {
      _glassSunW.copy(sun.position);
      if (sun.target && sun.target.position) _glassSunW.sub(sun.target.position);
      if (_glassSunW.lengthSq() > 1e-4) _glassSunW.normalize();
      else _glassSunW.set(0.45, 0.78, 0.42).normalize();
    } else {
      _glassSunW.set(0.45, 0.78, 0.42).normalize();
    }
    const cam = CBZ.camera;
    if (cam && cam.matrixWorldInverse) {
      _glassSunView.value.copy(_glassSunW).transformDirection(cam.matrixWorldInverse).normalize();
    } else {
      _glassSunView.value.copy(_glassSunW);
    }
    if (CBZ.ENV && _glassEnvBound !== CBZ.ENV) {
      _glassEnvBound = CBZ.ENV;
      for (let i = 0; i < _glassMatsAll.length; i++) {
        const gm = _glassMatsAll[i];
        if (gm && "envMap" in gm && gm.envMap !== CBZ.ENV) { gm.envMap = CBZ.ENV; gm.needsUpdate = true; }
      }
    }
  }

  function applyGlassFresnel(mat, o) {
    o = o || {};
    const frBoost = o.frBoost != null ? o.frBoost : 0.62;
    const specK = o.specK != null ? o.specK : 2.7;
    const specPow = o.specPow != null ? o.specPow : 155.0;
    const key = "cbz-real-glass-shard-v2|" + frBoost + "|" + specK + "|" + (o.edge ? "e" : "f");
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uGlassSunView = _glassSunView;
      sh.uniforms.uGlassLight = _glassLight;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGlassWP;\nvarying vec3 vGlassWN;\n")
        .replace("#include <project_vertex>", [
          "#include <project_vertex>",
          "{ vec4 gWP = vec4(transformed, 1.0);",
          "  vec3 gWN = objectNormal;",
          "#ifdef USE_INSTANCING",
          "  gWP = instanceMatrix * gWP;",
          "  gWN = mat3(instanceMatrix) * gWN;",
          "#endif",
          "  vGlassWP = (modelMatrix * gWP).xyz;",
          "  vGlassWN = normalize(mat3(modelMatrix) * gWN); }",
        ].join("\n"));
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>",
          "#include <common>\nvarying vec3 vGlassWP;\nvarying vec3 vGlassWN;\nuniform vec3 uGlassSunView;\nuniform float uGlassLight;\n")
        .replace(GLASS_FRAG_OUT, o.edge
          ? [
              "vec3 cbzV = normalize(vViewPosition);",
              "vec3 cbzN = normalize(normal);",
              "float cbzFr = pow(1.0 - clamp(abs(dot(cbzV, cbzN)), 0.0, 1.0), 1.8);",
              "vec3 cbzH = normalize(cbzV + uGlassSunView);",
              "float cbzSp = pow(abs(dot(cbzN, cbzH)), 58.0) * 1.45;",
              "vec3 cbzJade = vec3(0.68, 0.90, 0.86) * uGlassLight;",
              "vec3 cbzEdgeLit = outgoingLight * (0.55 + 0.35 * uGlassLight) + cbzJade * (0.18 + 0.34 * cbzFr) + vec3(1.0, 0.99, 0.97) * (cbzSp * uGlassLight);",
              "gl_FragColor = vec4( cbzEdgeLit, clamp(diffuseColor.a + 0.16 * cbzFr + cbzSp * 0.25, 0.0, 0.94) );",
            ].join("\n")
          : [
              "vec3 cbzV = normalize(vViewPosition);",
              "vec3 cbzN = normalize(normal);",
              "float cbzNDotV = clamp(abs(dot(cbzV, cbzN)), 0.0, 1.0);",
              "float cbzFr = pow(1.0 - cbzNDotV, 2.2);",
              "vec3 cbzVW = normalize(cameraPosition - vGlassWP);",
              "vec3 cbzNW = normalize(vGlassWN);",
              "if (dot(cbzNW, cbzVW) < 0.0) cbzNW = -cbzNW;",
              "vec3 cbzR = reflect(-cbzVW, cbzNW);",
              // Real outdoor horizon reflection: dark cool slate-teal ground/buildings below, crisp bright sky above
              "float cbzSkyBand = smoothstep(-0.20, 0.22, cbzR.y);",
              "vec3 cbzEnvRefl = mix(vec3(0.10, 0.19, 0.23), vec3(0.84, 0.94, 1.00), cbzSkyBand) * uGlassLight;",
              "vec3 cbzH = normalize(cbzV + uGlassSunView);",
              "float cbzNDotH = abs(dot(cbzN, cbzH));",
              "float cbzSpec = pow(cbzNDotH, " + specPow.toFixed(1) + ") * " + specK.toFixed(2) + " + pow(cbzNDotH, 26.0) * 0.24;",
              "vec3 cbzGlass = mix(outgoingLight * 0.62, cbzEnvRefl, clamp(0.32 + 0.60 * cbzFr, 0.0, 0.92));",
              "vec3 cbzCol = cbzGlass + vec3(1.0, 0.99, 0.96) * (cbzSpec * uGlassLight);",
              "float cbzA = clamp(diffuseColor.a + " + frBoost.toFixed(2) + " * cbzFr + cbzSpec * 0.45, 0.0, 0.95);",
              "gl_FragColor = vec4( cbzCol, cbzA );",
            ].join("\n"));
    };
    mat.customProgramCacheKey = function () { return key; };
    _glassMatsAll.push(mat);
    return mat;
  }

  function glassFaceMat(srcMat) {
    if (srcMat && _glassFaceCache.has(srcMat)) return _glassFaceCache.get(srcMat);
    if (!srcMat && _glassDefaultFace) return _glassDefaultFace;
    // Subtle architectural float-glass bottle-cool tint so shards catch both dark & bright reflections
    const tint = new THREE.Color(0xc2dfe6);
    if (srcMat && srcMat.color) tint.copy(srcMat.color).lerp(new THREE.Color(0xcbe6ec), 0.45);
    const srcOp = srcMat && srcMat.opacity != null ? srcMat.opacity : 0.4;
    const op = Math.max(0.13, Math.min(0.22, 0.12 + srcOp * 0.14));
    const m = new THREE.MeshStandardMaterial({
      color: tint,
      roughness: 0.03,
      metalness: 0.10,
      envMap: CBZ.ENV || null,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: op,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    m.name = "debrisGlassFace";
    m._shared = true;
    m.userData.debrisKind = "glass";
    applyGlassFresnel(m, { frBoost: 0.50, specK: 2.9, specPow: 170.0 });
    if (srcMat) _glassFaceCache.set(srcMat, m);
    else _glassDefaultFace = m;
    return m;
  }

  function glassEdgeMat(srcMat) {
    if (srcMat && _glassEdgeCache.has(srcMat)) return _glassEdgeCache.get(srcMat);
    if (!srcMat && _glassDefaultEdge) return _glassDefaultEdge;
    // Real tempered/float cut glass rim: pale sea-glass jade-aquamarine with crisp specular flash
    const tint = new THREE.Color(0xc4ebe4);
    if (srcMat && srcMat.color) tint.lerp(srcMat.color, 0.20);
    const m = new THREE.MeshStandardMaterial({
      color: tint,
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.06,
      envMap: CBZ.ENV || null,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.60,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    m.name = "debrisGlassEdge";
    m._shared = true;
    m.userData.debrisKind = "glass";
    applyGlassFresnel(m, { edge: true });
    if (srcMat) _glassEdgeCache.set(srcMat, m);
    else _glassDefaultEdge = m;
    return m;
  }

  /* ---- SKINS: the face the player SAW -------------------------------------
     A building wall is two things: the structural shell box (collider, LOS,
     carve target — painted in the shell's base tint, which on a facade-kit
     building nobody ever sees) and the facade skin laid over it (the brick
     piers, the ashlar, the stucco). Anything that breaks a wall must throw the
     SKIN. buildings.js records each face's skin colour and what it is made of
     (b.skin) and hands the pieces a skin material from here:

       skinMat(hex, pattern, kind, texMat)
         -> ONE shared flat Lambert in the skin colour (safe to draw on a whole
            falling shell: no texture to stretch). Its userData.debrisSkin is
            the TEXTURED sibling the pieces wear: a coursed brick / ashlar
            pattern tinted by the colour (pattern "brick" | "ashlar"), or the
            building's own veneer material (texMat, e.g. CBZ.masonryMat).
     shatter()/pile() swap any material carrying debrisSkin for its sibling and
     lay world-metre UVs on it, so the coursing runs at real brick scale across
     every piece, and the fracture faces get the kind's darker core. Cached per
     (colour, pattern): a city of skins is a few dozen materials. */
  const _skinCache = new Map(), _skinTone = new WeakMap(), _patTex = {};
  function patternTex(pattern) {
    if (_patTex[pattern] !== undefined) return _patTex[pattern];
    let t = null;
    try {
      // one tile = 1.6 m x 0.8 m (CBZ.masonryTile's module): brick is 7
      // stretchers x 10 courses in running bond, ashlar 3 blocks x 4 courses.
      // Neutral grey around 1.0 so the material colour IS the skin colour;
      // the joints drop to ~0.7 and read as recessed mortar.
      const W = 256, H = 128, cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const x = cv.getContext("2d");
      const ash = pattern === "ashlar";
      const ROWS = ash ? 4 : 10, COLS = ash ? 3 : 7, jt = ash ? 3 : 2;
      x.fillStyle = "rgb(178,178,178)"; x.fillRect(0, 0, W, H);
      const rh = H / ROWS;
      let q = 7;
      for (let r = 0; r < ROWS; r++) {
        const n = (!ash && r % 5 === 4) ? COLS * 2 : COLS, cw = W / n, off = (r % 2) ? cw / 2 : 0;
        for (let i = -1; i <= n; i++) {
          q = (q * 1103515245 + 12345) & 0x7fffffff;
          const v = Math.round(236 + (q % 20) - 6);
          x.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          x.fillRect(i * cw + off + jt / 2, r * rh + jt / 2, cw - jt, rh - jt);
        }
      }
      t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
    } catch (e) { t = null; }
    _patTex[pattern] = t;
    return t;
  }
  function skinMat(hex, pattern, kind, texMat) {
    if (hex == null || !isFinite(hex)) return null;
    if (pattern !== "brick" && pattern !== "ashlar") pattern = null;
    kind = kind || (pattern === "brick" ? "brick" : pattern === "ashlar" ? "rock" : "concrete");
    const key = hex + "|" + (pattern || "") + "|" + kind + "|" + (texMat ? texMat.uuid : "");
    let m = _skinCache.get(key);
    if (m) return m;
    m = new THREE.MeshLambertMaterial({ color: hex });
    m.name = "debrisSkin"; m._shared = true;
    m.userData.debrisKind = kind;
    let tm = texMat || null;
    if (!tm && pattern) {
      const map = patternTex(pattern);
      if (map) {
        tm = new THREE.MeshLambertMaterial({ color: hex, map });
        tm.name = "debrisSkinTex"; tm._shared = true;
        tm.userData.debrisKind = kind;
      }
    }
    if (tm) { m.userData.debrisSkin = tm; _skinTone.set(tm, hex); }
    _skinCache.set(key, m);
    return m;
  }
  // the material a piece actually wears for this source material
  function skinOf(m) { return (m && m.userData && m.userData.debrisSkin) || m; }
  // world-metre tile for a textured material (null = keep the source UVs)
  function tileOf(m) {
    if (!m || !m.map) return null;
    if (m.userData && m.userData.tile) return m.userData.tile;
    const T = CBZ.masonryTile;
    return { u: (T && (T.w || T.x)) || 1.6, v: (T && (T.h || T.y)) || 0.8 };
  }

  /* ================= 1. GATHER ============================================ */
  // Triangle soup, stride S: px py pz | nx ny nz | u v | r g b | slot
  const S = 12;
  const CONVEX_TYPES = /^(Box|Cylinder|Cone|Sphere|Icosahedron|Dodecahedron|Octahedron|Tetrahedron|Capsule|Polyhedron)(Buffer)?Geometry$/;
  const _m4 = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

  // One mesh's triangles, world space, split by material group.
  function meshTris(geo, matrix, mats, slotOf, out) {
    const pos = geo.attributes.position; if (!pos) return;
    const nrm = geo.attributes.normal, uv = geo.attributes.uv, col = geo.attributes.color;
    const idx = geo.index;
    _n3.getNormalMatrix(matrix);
    const count = idx ? idx.count : pos.count;
    const groups = geo.groups && geo.groups.length ? geo.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const g of groups) {
      const mat0 = Array.isArray(mats) ? mats[g.materialIndex || 0] : mats;
      if (!mat0 || mat0.visible === false) continue;
      // a skinned wall wears its textured skin, UV'd in world metres (the
      // shell box's own 0..1-per-face UVs would stretch one brick tile over
      // the whole wall)
      const mat = skinOf(mat0);
      const wt = mat !== mat0 ? tileOf(mat) : null;
      const slot = slotOf(mat);
      const end = Math.min(count, g.start + g.count);
      for (let k = g.start; k + 2 < end + 0 && k + 2 < count; k += 3) {
        for (let j = 0; j < 3; j++) {
          const i = idx ? idx.getX(k + j) : k + j;
          _v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
          out.push(_v.x, _v.y, _v.z);
          if (nrm) { _v2.fromBufferAttribute(nrm, i).applyMatrix3(_n3).normalize(); out.push(_v2.x, _v2.y, _v2.z); }
          else { _v2.set(0, 1, 0); out.push(0, 1, 0); }
          if (wt) {
            const ax = Math.abs(_v2.x), ay = Math.abs(_v2.y), az = Math.abs(_v2.z);
            if (ax >= ay && ax >= az) out.push(_v.z / wt.u, _v.y / wt.v);
            else if (az >= ay) out.push(_v.x / wt.u, _v.y / wt.v);
            else out.push(_v.x / wt.u, _v.z / wt.u);
          } else if (uv) out.push(uv.getX(i), uv.getY(i)); else out.push(0, 0);
          if (col) out.push(col.getX(i), col.getY(i), col.getZ(i)); else out.push(1, 1, 1);
          out.push(slot);
        }
      }
    }
  }
  // Recompute flat normals where the source had none.
  function fixNormals(t) {
    for (let i = 0; i < t.length; i += 3 * S) {
      if (t[i + 3] !== 0 || t[i + 4] !== 1 || t[i + 5] !== 0) continue;
      const ax = t[i + S] - t[i], ay = t[i + S + 1] - t[i + 1], az = t[i + S + 2] - t[i + 2];
      const bx = t[i + 2 * S] - t[i], by = t[i + 2 * S + 1] - t[i + 1], bz = t[i + 2 * S + 2] - t[i + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let j = 0; j < 3; j++) { t[i + j * S + 3] = nx; t[i + j * S + 4] = ny; t[i + j * S + 5] = nz; }
    }
  }
  // Split a soup into welded connected components (union-find on positions).
  function components(t) {
    const nt = t.length / (3 * S);
    if (nt <= 12) return [t];
    const parent = new Int32Array(nt); for (let i = 0; i < nt; i++) parent[i] = i;
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const owner = new Map();
    for (let tri = 0; tri < nt; tri++) for (let j = 0; j < 3; j++) {
      const o = (tri * 3 + j) * S;
      const key = Math.round(t[o] * 500) + "," + Math.round(t[o + 1] * 500) + "," + Math.round(t[o + 2] * 500);
      const prev = owner.get(key);
      if (prev == null) owner.set(key, tri);
      else { const a = find(prev), b = find(tri); if (a !== b) parent[a] = b; }
    }
    const byRoot = new Map();
    for (let tri = 0; tri < nt; tri++) {
      const r = find(tri); let arr = byRoot.get(r);
      if (!arr) { arr = []; byRoot.set(r, arr); }
      const o = tri * 3 * S;
      for (let k = 0; k < 3 * S; k++) arr.push(t[o + k]);
    }
    return Array.from(byRoot.values());
  }
  // A world-space box as a solid with world-metre UVs (masonry tiles repeat
  // at CBZ.masonryTile, so the brick coursing continues across the pieces).
  function boxTris(b, slot, out, tile) {
    const tu = (tile && tile.u) || 1, tv = (tile && tile.v) || 1;
    const x0 = b.minX, x1 = b.maxX, y0 = b.minY, y1 = b.maxY, z0 = b.minZ, z1 = b.maxZ;
    const quad = (p, n, uvOf) => {
      const ord = [0, 1, 2, 0, 2, 3];
      for (const i of ord) {
        const q = p[i], uv = uvOf(q);
        out.push(q[0], q[1], q[2], n[0], n[1], n[2], uv[0], uv[1], 1, 1, 1, slot);
      }
    };
    const uX = (q) => [q[2] / tu, q[1] / tv], uZ = (q) => [q[0] / tu, q[1] / tv], uY = (q) => [q[0] / tu, q[2] / tu];
    quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], uX);
    quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], uX);
    quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], uY);
    quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], uY);
    quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], uZ);
    quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], uZ);
  }

  /* ================= 2. FRACTURE ========================================== */
  // Clip a closed convex triangle soup by the half-space n.p <= off and close
  // the cut. Cap faces get the core slot, the plane normal, planar UVs and the
  // core colour.
  const _poly = [], _cap = [], _clipD = [0, 0, 0];
  function lerpInto(t, a, b, s, dst) {
    for (let k = 0; k < S; k++) dst.push(t[a + k] + (t[b + k] - t[a + k]) * s);
    dst[dst.length - 1] = t[a + S - 1];      // slot is not interpolated
  }
  function clipSolid(t, nx, ny, nz, off, cap, into) {
    const out = into || [];
    if (into) into.length = 0;
    _cap.length = 0;
    const eps = 1e-6;
    for (let i = 0; i < t.length; i += 3 * S) {
      const d0 = nx * t[i] + ny * t[i + 1] + nz * t[i + 2] - off;
      const d1 = nx * t[i + S] + ny * t[i + S + 1] + nz * t[i + S + 2] - off;
      const d2 = nx * t[i + 2 * S] + ny * t[i + 2 * S + 1] + nz * t[i + 2 * S + 2] - off;
      if (d0 <= eps && d1 <= eps && d2 <= eps) { for (let k = 0; k < 3 * S; k++) out.push(t[i + k]); continue; }
      if (d0 > -eps && d1 > -eps && d2 > -eps) continue;
      // Sutherland-Hodgman on the triangle
      _poly.length = 0;
      const d = _clipD; d[0] = d0; d[1] = d1; d[2] = d2;       // (scratch: one array per triangle was the fracture's garbage)
      for (let j = 0; j < 3; j++) {
        const a = i + j * S, b = i + ((j + 1) % 3) * S, da = d[j], db = d[(j + 1) % 3];
        if (da <= eps) for (let k = 0; k < S; k++) _poly.push(t[a + k]);
        if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
          const s = da / (da - db);
          const at = _poly.length;
          lerpInto(t, a, b, s, _poly);
          _cap.push(_poly[at], _poly[at + 1], _poly[at + 2]);
        } else if (Math.abs(da) <= eps) _cap.push(t[a], t[a + 1], t[a + 2]);
      }
      const nv = _poly.length / S;
      for (let j = 1; j + 1 < nv; j++) {
        for (let k = 0; k < S; k++) out.push(_poly[k]);
        for (let k = 0; k < S; k++) out.push(_poly[j * S + k]);
        for (let k = 0; k < S; k++) out.push(_poly[(j + 1) * S + k]);
      }
    }
    if (cap && _cap.length >= 9) addCap(out, nx, ny, nz, cap);
    return out;
  }
  /* THE SAME CUT FOR THE FRACTURE, which makes hundreds of them on one small solid: into
     kept number buffers, by index, n numbers long. -> how long the rest is, or -1: this
     plane passes it by and nothing was written (seven cuts in ten, once the nearest
     neighbours have had their turn; each copied the whole cell before). The faces, their
     order and the seeded jitter of the cut edge are clipSolid's to the last digit. */
  let _cutA = new Float64Array(3 * S * 160), _cutB = new Float64Array(3 * S * 160), _dv = new Float64Array(480);
  const _capOut = [];
  function cutInto(t, n, nx, ny, nz, off, cap, out) {
    const eps = 1e-6, nv = n / S;
    let any = false;
    for (let v = 0, i = 0; v < nv; v++, i += S) if ((_dv[v] = nx * t[i] + ny * t[i + 1] + nz * t[i + 2] - off) > eps) any = true;
    if (!any) return -1;
    let w = 0; _cap.length = 0;
    for (let v = 0, i = 0; v < nv; v += 3, i += 3 * S) {
      const d0 = _dv[v], d1 = _dv[v + 1], d2 = _dv[v + 2];
      if (d0 <= eps && d1 <= eps && d2 <= eps) { for (let k = 0; k < 3 * S; k++) out[w + k] = t[i + k]; w += 3 * S; continue; }
      if (d0 > -eps && d1 > -eps && d2 > -eps) continue;
      _poly.length = 0;
      for (let j = 0; j < 3; j++) {
        const a = i + j * S, b = i + ((j + 1) % 3) * S, da = _dv[v + j], db = _dv[v + (j + 1) % 3];
        if (da <= eps) for (let k = 0; k < S; k++) _poly.push(t[a + k]);
        if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
          const at = _poly.length;
          lerpInto(t, a, b, da / (da - db), _poly);
          _cap.push(_poly[at], _poly[at + 1], _poly[at + 2]);
        } else if (Math.abs(da) <= eps) _cap.push(t[a], t[a + 1], t[a + 2]);
      }
      const m = _poly.length / S;
      for (let j = 1; j + 1 < m; j++) for (const q of [0, j, j + 1]) { for (let k = 0; k < S; k++) out[w + k] = _poly[q * S + k]; w += S; }
    }
    if (cap && _cap.length >= 9) { _capOut.length = 0; addCap(_capOut, nx, ny, nz, cap); for (let k = 0; k < _capOut.length; k++) out[w + k] = _capOut[k]; w += _capOut.length; }
    return w;
  }
  // Convex cap polygon over the section points, wound to face +n.
  function addCap(out, nx, ny, nz, cap) {
    // basis t1,t2 with t1 x t2 = n
    let ax = Math.abs(nx) < 0.9 ? 1 : 0, ay = ax ? 0 : 1, az = 0;
    let t1x = ay * nz - az * ny, t1y = az * nx - ax * nz, t1z = ax * ny - ay * nx;
    const l1 = Math.hypot(t1x, t1y, t1z) || 1; t1x /= l1; t1y /= l1; t1z /= l1;
    const t2x = ny * t1z - nz * t1y, t2y = nz * t1x - nx * t1z, t2z = nx * t1y - ny * t1x;
    const pts = [];
    for (let i = 0; i < _cap.length; i += 3) {
      const x = _cap[i], y = _cap[i + 1], z = _cap[i + 2];
      pts.push({ u: x * t1x + y * t1y + z * t1z, v: x * t2x + y * t2y + z * t2z, x, y, z });
    }
    pts.sort((a, b) => a.u - b.u || a.v - b.v);
    const uniq = [];
    for (const p of pts) { const q = uniq[uniq.length - 1]; if (!q || Math.abs(p.u - q.u) > 1e-5 || Math.abs(p.v - q.v) > 1e-5) uniq.push(p); }
    if (uniq.length < 3) return;
    const cr = (o, a, b) => (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);
    const lower = [], upper = [];
    for (const p of uniq) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-10) lower.pop(); lower.push(p); }
    for (let i = uniq.length - 1; i >= 0; i--) { const p = uniq[i]; while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-10) upper.pop(); upper.push(p); }
    lower.pop(); upper.pop();
    const hull = lower.concat(upper);
    if (hull.length < 3) return;
    let area = 0;
    for (let i = 1; i + 1 < hull.length; i++) area += cr(hull[0], hull[i], hull[i + 1]);
    if (area < 1e-7) return;
    const uvK = 1 / 0.45;                       // core grain: one tile per 45 cm
    const push = (p) => {
      const j = cap.jitter ? 1 + (rng() - 0.5) * cap.jitter : 1;
      out.push(p.x, p.y, p.z, nx, ny, nz, p.u * uvK, p.v * uvK,
        Math.min(1, cap.r * j), Math.min(1, cap.g * j), Math.min(1, cap.b * j), cap.slot);
    };
    for (let i = 1; i + 1 < hull.length; i++) { push(hull[0]); push(hull[i]); push(hull[i + 1]); }
  }
  function soupBounds(t) {
    const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (let i = 0; i < t.length; i += S) {
      const x = t[i], y = t[i + 1], z = t[i + 2];
      if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x;
      if (y < b.minY) b.minY = y; if (y > b.maxY) b.maxY = y;
      if (z < b.minZ) b.minZ = z; if (z > b.maxZ) b.maxZ = z;
    }
    return b;
  }
  // signed volume + centroid of a closed soup
  // Signed tetrahedra are measured from a point ON the solid, not the world
  // origin: at city coordinates (~2 km) a 1 cm glass shard's volume is the
  // difference of numbers ~10^10 apart, and the centroid it divides by came
  // out hundreds of metres off the shard (a "700 m" glass piece whose hull
  // points dragged a 72 s support query through the collider grid).
  function volumeOf(t) {
    if (!t.length) return { V: 0, cx: 0, cy: 0, cz: 0 };
    const rx = t[0], ry = t[1], rz = t[2];
    let V = 0, cx = 0, cy = 0, cz = 0;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < t.length; i += S) {
      const x = t[i], y = t[i + 1], z = t[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    for (let i = 0; i < t.length; i += 3 * S) {
      const ax = t[i] - rx, ay = t[i + 1] - ry, az = t[i + 2] - rz;
      const bx = t[i + S] - rx, by = t[i + S + 1] - ry, bz = t[i + S + 2] - rz;
      const qx = t[i + 2 * S] - rx, qy = t[i + 2 * S + 1] - ry, qz = t[i + 2 * S + 2] - rz;
      const v = (ax * (by * qz - bz * qy) - ay * (bx * qz - bz * qx) + az * (bx * qy - by * qx)) / 6;
      V += v; cx += v * (ax + bx + qx) / 4; cy += v * (ay + by + qy) / 4; cz += v * (az + bz + qz) / 4;
    }
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
    if (Math.abs(V) < 1e-12) return { V: 0, cx: mx, cy: my, cz: mz };
    let ox = rx + cx / V, oy = ry + cy / V, oz = rz + cz / V;
    // a centroid can never leave its own bounds; if it did, the volume was noise
    if (!(ox >= x0 - 1e-3 && ox <= x1 + 1e-3 && oy >= y0 - 1e-3 && oy <= y1 + 1e-3 && oz >= z0 - 1e-3 && oz <= z1 + 1e-3)) { ox = mx; oy = my; oz = mz; }
    return { V: Math.abs(V), cx: ox, cy: oy, cz: oz };
  }

  /* Find the true 3D sheet plane (U, V, N) of a glass pane directly from its
     largest-area triangle, so axis-aligned, yawed, tilted, and horizontal panes
     all fracture cleanly IN their own sheet plane with perpendicular cuts. */
  function paneBasis(t) {
    let bestA = -1, nx = 0, ny = 0, nz = 1;
    for (let i = 0; i < t.length; i += 3 * S) {
      const ax = t[i + S] - t[i], ay = t[i + S + 1] - t[i + 1], az = t[i + S + 2] - t[i + 2];
      const bx = t[i + 2 * S] - t[i], by = t[i + 2 * S + 1] - t[i + 1], bz = t[i + 2 * S + 2] - t[i + 2];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
      const a2 = cx * cx + cy * cy + cz * cz;
      if (a2 > bestA) { bestA = a2; nx = cx; ny = cy; nz = cz; }
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    // Choose U horizontal when the pane is mostly vertical, else along X
    let ux, uy, uz;
    if (Math.abs(ny) < 0.85) {
      ux = nz; uy = 0; uz = -nx;
    } else {
      ux = 1; uy = 0; uz = 0;
      const d = ux * nx + uy * ny + uz * nz;
      ux -= nx * d; uy -= ny * d; uz -= nz * d;
    }
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (let i = 0; i < t.length; i += S) {
      const px = t[i], py = t[i + 1], pz = t[i + 2];
      const u = px * ux + py * uy + pz * uz;
      const v = px * vx + py * vy + pz * vz;
      const w = px * nx + py * ny + pz * nz;
      if (u < u0) u0 = u; if (u > u1) u1 = u;
      if (v < v0) v0 = v; if (v > v1) v1 = v;
      if (w < n0) n0 = w; if (w > n1) n1 = w;
    }
    return {
      ux, uy, uz, vx, vy, vz, nx, ny, nz,
      u0, u1, v0, v1, nMid: (n0 + n1) * 0.5,
      w: Math.max(1e-4, u1 - u0), h: Math.max(1e-4, v1 - v0), thick: Math.max(1e-4, n1 - n0),
    };
  }

  // Flatten oversized glass pane thickness (e.g. curved car windshields whose
  // bounding depth is 8-14 cm, or architectural window boxes built 4-12 cm thick
  // for wall clearance) down to real glass thickness (4.5-6.5 mm) so broken
  // shards NEVER fall off like thick ice bricks! Skips 3D glass cubes/bottles.
  function flattenGlassPane(t, P, maxThick) {
    if (!t || !P || P.thick <= maxThick) return false;
    const minFace = Math.min(P.w, P.h);
    if (P.thick >= minFace * 0.45) return false;       // 3D display cube / bottle, not a window sheet
    const k = maxThick / P.thick;
    const km1 = k - 1;
    const nx = P.nx, ny = P.ny, nz = P.nz, nMid = P.nMid;
    for (let i = 0; i < t.length; i += S) {
      const w = t[i] * nx + t[i + 1] * ny + t[i + 2] * nz - nMid;
      const dw = w * km1;
      t[i] += nx * dw;
      t[i + 1] += ny * dw;
      t[i + 2] += nz * dw;
    }
    P.thick = maxThick;
    return true;
  }

  // Cap an individual fractured glass shard's tangent span inside its pane plane
  // (keeping true 4.5-6.5 mm normal thickness untouched!) so large storefronts,
  // bus shelters, and car windows break into realistic compact shards & clusters
  // surrounded by dense pane-wide instanced splinters/dice rather than giant
  // 35-55 cm dinner-plate slabs.
  function trimGlassCell(cell, P, maxDia) {
    if (!cell || !P || !(maxDia > 0)) return;
    const t = cell.t, cx = cell.cx, cy = cell.cy, cz = cell.cz;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < t.length; i += S) {
      const rx = t[i] - cx, ry = t[i + 1] - cy, rz = t[i + 2] - cz;
      const u = rx * P.ux + ry * P.uy + rz * P.uz;
      const v = rx * P.vx + ry * P.vy + rz * P.vz;
      if (u < u0) u0 = u; if (u > u1) u1 = u;
      if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const span = Math.max(u1 - u0, v1 - v0);
    if (!(span > maxDia)) return;
    const k = maxDia / span;
    const km1 = k - 1;
    for (let i = 0; i < t.length; i += S) {
      const rx = t[i] - cx, ry = t[i + 1] - cy, rz = t[i + 2] - cz;
      const du = (rx * P.ux + ry * P.uy + rz * P.uz) * km1;
      const dv = (rx * P.vx + ry * P.vy + rz * P.vz) * km1;
      t[i] += P.ux * du + P.vx * dv;
      t[i + 1] += P.uy * du + P.vy * dv;
      t[i + 2] += P.uz * du + P.vz * dv;
    }
    cell.V *= k * k;
  }

  /* Voronoi sites for one component. Returned with the anisotropic metric
     (kx,ky,kz) the bisectors are taken in: stretched along a wood grain,
     flattened for brick coursing. For glass: aligned radial wedge sectors with
     staggered tangential cross-cracks and outer branching forks so Voronoi
     bisectors form razor-sharp dagger/wedge fracture lines instead of rounded
     honeycomb pebbles. */
  function sitesFor(t, b, kind, n, at, o) {
    const ex = b.maxX - b.minX, ey = b.maxY - b.minY, ez = b.maxZ - b.minZ;
    const k = K(kind);
    let kx = 1, ky = 1, kz = 1;
    if (k.grain) {                              // wood: long cells along the longest axis
      const L = Math.max(ex, ey, ez);
      if (L === ex) kx = k.grain; else if (L === ey) ky = k.grain; else kz = k.grain;
    }
    if (k.flat) ky = k.flat;                    // brick: cells wider than tall
    const sites = [];
    const inside = (x, y, z) => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY && z > b.minZ && z < b.maxZ;
    const hit = at && inside(Math.min(b.maxX - 1e-3, Math.max(b.minX + 1e-3, at.x)), Math.min(b.maxY - 1e-3, Math.max(b.minY + 1e-3, at.y)), Math.min(b.maxZ - 1e-3, Math.max(b.minZ + 1e-3, at.z)))
      ? { x: Math.min(b.maxX - 1e-3, Math.max(b.minX + 1e-3, at.x)), y: Math.min(b.maxY - 1e-3, Math.max(b.minY + 1e-3, at.y)), z: Math.min(b.maxZ - 1e-3, Math.max(b.minZ + 1e-3, at.z)) }
      : null;
    if (k.glass && t && t.length >= 9) {
      const P = paneBasis(t);
      const mu = Math.min(0.06, P.w * 0.08), mv = Math.min(0.06, P.h * 0.08);
      let hu = (P.u0 + P.u1) * 0.5 + rr(-0.18, 0.18) * P.w;
      let hv = (P.v0 + P.v1) * 0.5 + rr(-0.18, 0.18) * P.h;
      if (at) {
        const au = at.x * P.ux + at.y * P.uy + at.z * P.uz;
        const av = at.x * P.vx + at.y * P.vy + at.z * P.vz;
        hu = Math.max(P.u0 + mu, Math.min(P.u1 - mu, au));
        hv = Math.max(P.v0 + mv, Math.min(P.v1 - mv, av));
      }
      const to3 = (u, v) => [
        u * P.ux + v * P.vx + P.nMid * P.nx,
        u * P.uy + v * P.vy + P.nMid * P.ny,
        u * P.uz + v * P.vz + P.nMid * P.nz,
      ];
      // Exact ray distance from (hu, hv) to the pane rectangle boundary along angle a
      const rayEdge = (a) => {
        const ca = Math.cos(a), sa = Math.sin(a);
        let d = 1e9;
        if (ca > 1e-5) d = Math.min(d, (P.u1 - hu) / ca);
        else if (ca < -1e-5) d = Math.min(d, (P.u0 - hu) / ca);
        if (sa > 1e-5) d = Math.min(d, (P.v1 - hv) / sa);
        else if (sa < -1e-5) d = Math.min(d, (P.v0 - hv) / sa);
        return Math.max(0.02, d);
      };
      // Central crushed impact shard right at the strike point
      sites.push(to3(hu + rr(-0.015, 0.015) * P.w, hv + rr(-0.015, 0.015) * P.h));
      const gStyle = o && o.glassStyle;
      if (gStyle === "tempered") {
        // Tempered safety glass (car side/rear windows, bus shelters, modern glass doors):
        // internal compressive stress explodes the whole pane into a jittered mosaic of
        // compact polygonal/diced nuggets, clustered tightly at the bullet entry point.
        const cols = Math.max(3, Math.round(Math.sqrt(Math.max(4, n - 1) * (P.w / Math.max(0.15, P.h)))));
        const rows = Math.max(2, Math.ceil((n - 1) / cols));
        let left = n - 1;
        for (let r0 = 0; r0 < rows && left > 0; r0++) {
          for (let c0 = 0; c0 < cols && left > 0; c0++) {
            let u = P.u0 + ((c0 + rr(0.15, 0.85)) / cols) * P.w;
            let v = P.v0 + ((r0 + rr(0.15, 0.85)) / rows) * P.h;
            // Pull ~30% of cells gently toward the impact point for denser central dicing
            if (at && rng() < 0.35) {
              const pull = rr(0.18, 0.52);
              u = u + (hu - u) * pull;
              v = v + (hv - v) * pull;
            }
            sites.push(to3(
              Math.max(P.u0 + 0.005, Math.min(P.u1 - 0.005, u)),
              Math.max(P.v0 + 0.005, Math.min(P.v1 - 0.005, v))
            ));
            left--;
          }
        }
      } else {
        // Plate / Laminated glass: irregular radial sectors so adjacent Voronoi bisectors
        // line up into long, sharp radiating dagger cracks rather than rounded honeycombs.
        const nSpokes = Math.max(5, Math.min(12, Math.round(Math.sqrt(Math.max(4, n)) * (gStyle === "laminated" ? 2.0 : 1.85))));
        const baseA = rng() * 6.283185;
        const spokeA = [];
        let sumW = 0;
        const weights = [];
        for (let i = 0; i < nSpokes; i++) { const w = rr(0.55, 1.55); weights.push(w); sumW += w; }
        let acc = baseA;
        for (let i = 0; i < nSpokes; i++) { spokeA.push(acc); acc += (weights[i] / sumW) * 6.283185; }
        const sectors = [];
        for (let i = 0; i < nSpokes; i++) {
          const a0 = spokeA[i];
          const a1 = i + 1 < nSpokes ? spokeA[i + 1] : baseA + 6.283185;
          sectors.push({ mid: (a0 + a1) * 0.5, span: a1 - a0, bend: rr(-0.045, 0.045) });
        }
        const rings = n >= 20 ? [0.15, 0.38, 0.68, 0.90] : n >= 11 ? [0.18, 0.48, 0.82] : [0.24, 0.68];
        let left = n - 1;
        for (let ri = 0; ri < rings.length && left > 0; ri++) {
          const rf = rings[ri];
          for (let si = 0; si < sectors.length && left > 0; si++) {
            const sec = sectors[si];
            // Outer rings fork wide sectors into 2 sub-wedges -> realistic crack branching
            const fork = ri >= 1 && sec.span > 0.72 && left >= 2 && rng() < 0.65;
            const subs = fork ? [sec.mid - sec.span * 0.24, sec.mid + sec.span * 0.24] : [sec.mid + sec.bend * ri];
            for (let fi = 0; fi < subs.length && left > 0; fi++) {
              const ang = subs[fi] + rr(-0.03, 0.03);
              const maxR = rayEdge(ang);
              // Independent radial stagger per sector -> jagged stepped cross-fractures, never circles
              const rad = Math.min(maxR * 0.94, maxR * rf * rr(0.78, 1.22));
              if (rad < 0.025 && ri > 0) continue;
              const u = Math.max(P.u0 + 0.006, Math.min(P.u1 - 0.006, hu + Math.cos(ang) * rad));
              const v = Math.max(P.v0 + 0.006, Math.min(P.v1 - 0.006, hv + Math.sin(ang) * rad));
              sites.push(to3(u, v));
              left--;
            }
          }
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        let x = rr(b.minX, b.maxX), y = rr(b.minY, b.maxY), z = rr(b.minZ, b.maxZ);
        // half the sites crowd toward the impact: small fast pieces there,
        // big slabs further out — how a struck solid actually breaks
        if (hit && rng() < 0.5) {
          const f = Math.pow(rng(), 1.6);
          x = hit.x + (x - hit.x) * f; y = hit.y + (y - hit.y) * f; z = hit.z + (z - hit.z) * f;
        }
        sites.push([x, y, z]);
      }
    }
    return { sites, kx, ky, kz };
  }

  // Cut one convex component into cells. Returns [{t, V, cx, cy, cz}]
  function fractureComponent(t, kind, n, at, o, cap) {
    const b = soupBounds(t);
    const k = K(kind);
    const { sites, kx, ky, kz } = sitesFor(t, b, kind, n, at, o);
    if (sites.length < 2) return null;
    const kx2 = kx * kx, ky2 = ky * ky, kz2 = kz * kz;
    const minVol = k.glass ? 1.5e-7 : 2e-6;
    const cells = [];
    for (let i = 0; i < sites.length; i++) {
      const a = sites[i];
      // nearest neighbours first: they bound the cell, so later planes are
      // usually no-ops (cheap rejects)
      const order = [];
      for (let j = 0; j < sites.length; j++) if (j !== i) {
        const q = sites[j];
        order.push([j, (q[0] - a[0]) ** 2 * kx2 + (q[1] - a[1]) ** 2 * ky2 + (q[2] - a[2]) ** 2 * kz2]);
      }
      order.sort((p, q) => p[1] - q[1]);
      // the intermediate cells ping-pong between two kept buffers (a fresh array
      // per clip, up to 18 per cell, was the fracture's garbage: ~650 MB in a
      // drive through a few walls); only the finished cell is copied
      let cell = t, len = t.length, r2 = -1;
      const lim = Math.min(order.length, 18);
      for (let oi = 0; oi < lim && len; oi++) {
        const q = sites[order[oi][0]];
        // NOBODY FARTHER CAN CUT IT ANY MORE: the cut between two sites lies half way, so
        // once the next one is twice as far as the cell's own farthest corner, it and all
        // behind it leave the cell as it is
        if (oi > 3) {
          if (r2 < 0) for (let v = 0; v < len; v += S) { const x = cell[v] - a[0], y = cell[v + 1] - a[1], z = cell[v + 2] - a[2], d2 = x * x * kx2 + y * y * ky2 + z * z * kz2; if (d2 > r2) r2 = d2; }
          if (order[oi][1] > r2 * 4.0004 + 1e-9) break;
        }
        // bisector of a,q in the scaled metric: n.p = off, keep side nearer a
        let nx = (q[0] - a[0]) * kx2, ny = (q[1] - a[1]) * ky2, nz = (q[2] - a[2]) * kz2;
        let off = ((q[0] * q[0] - a[0] * a[0]) * kx2 + (q[1] * q[1] - a[1] * a[1]) * ky2 + (q[2] * q[2] - a[2] * a[2]) * kz2) / 2;
        const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
        nx /= l; ny /= l; nz /= l; off /= l;
        // (a cut makes at most two triangles of one, and a cap)
        const room = len * 2 + 3 * S * 64;
        if (_cutA.length < room) { const A = new Float64Array(room * 2), B = new Float64Array(room * 2); A.set(_cutA); B.set(_cutB); if (cell === _cutA) cell = A; else if (cell === _cutB) cell = B; _cutA = A; _cutB = B; }
        if (_dv.length < len / S) _dv = new Float64Array(len / S * 2);
        const dst = cell === _cutA ? _cutB : _cutA, w = cutInto(cell, len, nx, ny, nz, off, cap, dst);
        if (w >= 0) { cell = dst; len = w; r2 = -1; }
      }
      if (len < 4 * 3 * S) continue;
      cell = cell.slice(0, len);
      const vol = volumeOf(cell);
      if (vol.V < minVol) continue;
      cells.push({ t: cell, V: vol.V, cx: vol.cx, cy: vol.cy, cz: vol.cz });
    }
    return cells;
  }
  // Pole snap: cut an elongated component across its long axis at the hit.
  function snapComponent(t, at, kind, cap, b) {
    const ex = b.maxX - b.minX, ey = b.maxY - b.minY, ez = b.maxZ - b.minZ;
    const L = Math.max(ex, ey, ez);
    const axis = L === ey ? 1 : (L === ex ? 0 : 2);
    const lo = axis === 0 ? b.minX : axis === 1 ? b.minY : b.minZ;
    const hitV = at ? (axis === 0 ? at.x : axis === 1 ? at.y : at.z) : lo + L * 0.35;
    const s = Math.max(lo + L * 0.12, Math.min(lo + L * 0.8, hitV));
    // a snapped member tears at an angle, not a saw cut
    const tilt = kind === "wood" ? 0.55 : 0.25;
    const n = [0, 0, 0]; n[axis] = 1;
    const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
    n[o1] = rr(-tilt, tilt); n[o2] = rr(-tilt, tilt);
    const l = Math.hypot(n[0], n[1], n[2]); n[0] /= l; n[1] /= l; n[2] /= l;
    const c = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2]; c[axis] = s;
    const off = n[0] * c[0] + n[1] * c[1] + n[2] * c[2];
    const lower = clipSolid(t, n[0], n[1], n[2], off, cap);
    const upper = clipSolid(t, -n[0], -n[1], -n[2], -off, cap);
    const res = [];
    for (const part of [lower, upper]) {
      if (part.length < 4 * 3 * S) continue;
      const v = volumeOf(part); if (v.V < 1e-7) continue;
      res.push({ t: part, V: v.V, cx: v.cx, cy: v.cy, cz: v.cz, axis, stump: part === lower && axis === 1 });
    }
    return res;
  }
  // Bend a metal piece along its long axis: a sheet or bar that took a blow
  // is curved, not snapped clean.
  function bendCell(cell, amt) {
    const b = soupBounds(cell.t);
    const e = [b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ];
    const L = e.indexOf(Math.max(...e));
    const P = e.indexOf(Math.min(...e)) === L ? (L + 1) % 3 : e.indexOf(Math.min(...e));
    const half = e[L] / 2; if (half < 0.2) return;
    const c = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
    const k = amt / half;
    const t = cell.t;
    for (let i = 0; i < t.length; i += S) {
      const s = t[i + L] - c[L];
      t[i + P] += k * s * s * 0.5 * (e[L] > 2 ? 1 : 0.6);
    }
  }

  /* ================= piece build ========================================= */
  const _cm = new Int32Array(240 * 3);
  function buildPiece(cell, mats, coreSlot) {
    if (!isFinite(cell.cx) || !isFinite(cell.cy) || !isFinite(cell.cz)) { cell.cx = cell.cy = cell.cz = 0; }
    const t = cell.t, cx = cell.cx, cy = cell.cy, cz = cell.cz;
    const nv = t.length / S;
    // order by slot so each material is one contiguous group
    const bySlot = new Map();
    for (let v = 0; v < nv; v += 3) {
      const s = t[v * S + S - 1];
      let arr = bySlot.get(s); if (!arr) { arr = []; bySlot.set(s, arr); }
      arr.push(v);
    }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Float32Array(nv * 3);
    const geo = new THREE.BufferGeometry();
    const matList = [];
    let w = 0;
    for (const [slot, list] of bySlot) {
      const start = w;
      for (const v0 of list) for (let j = 0; j < 3; j++) {
        const o = (v0 + j) * S;
        P[w * 3] = t[o] - cx; P[w * 3 + 1] = t[o + 1] - cy; P[w * 3 + 2] = t[o + 2] - cz;
        let nx = t[o + 3], ny = t[o + 4], nz = t[o + 5]; const l = Math.hypot(nx, ny, nz) || 1;
        N[w * 3] = nx / l; N[w * 3 + 1] = ny / l; N[w * 3 + 2] = nz / l;
        U[w * 2] = t[o + 6]; U[w * 2 + 1] = t[o + 7];
        C[w * 3] = t[o + 8]; C[w * 3 + 1] = t[o + 9]; C[w * 3 + 2] = t[o + 10];
        w++;
      }
      geo.addGroup(start * 1, (w - start), matList.length);
      matList.push(slot === coreSlot ? coreMat() : mats[slot]);
    }
    for (let i = 0; i < P.length; i++) if (!isFinite(P[i])) return null;
    geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
    let material = matList;
    if (matList.length === 1) { geo.clearGroups(); material = matList[0]; }
    geo.computeBoundingSphere();
    // hull support points (deduped, farthest 28)
    // (a shard has a dozen corners: they are compared, to the centimetre, not spelled out
    // as words; only a big piece goes through a set)
    const seen = nv > 240 ? new Set() : null, sup = [];
    for (let v = 0; v < nv; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const X = Math.round(x * 100), Y = Math.round(y * 100), Z = Math.round(z * 100);
      if (seen) { const key = X + "," + Y + "," + Z; if (seen.has(key)) continue; seen.add(key); }
      else {
        const m = sup.length * 3; let q = 0;
        while (q < m && !(_cm[q] === X && _cm[q + 1] === Y && _cm[q + 2] === Z)) q += 3;
        if (q < m) continue; _cm[m] = X; _cm[m + 1] = Y; _cm[m + 2] = Z;
      }
      sup.push([x, y, z, x * x + y * y + z * z]);
    }
    sup.sort((a, b) => b[3] - a[3]);
    const n = Math.min(64, sup.length), pts = new Float32Array(n * 3);
    let ex = 0, ey = 0, ez = 0;
    for (let i = 0; i < sup.length; i++) { ex = Math.max(ex, Math.abs(sup[i][0])); ey = Math.max(ey, Math.abs(sup[i][1])); ez = Math.max(ez, Math.abs(sup[i][2])); }
    for (let i = 0; i < n; i++) { pts[i * 3] = sup[i][0]; pts[i * 3 + 1] = sup[i][1]; pts[i * 3 + 2] = sup[i][2]; }
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(cx, cy, cz);
    mesh.userData.debrisPiece = true;
    return { mesh, pts, ext: [ex, ey, ez], radius: Math.sqrt(sup.length ? sup[0][3] : 0.01) };
  }

  /* ================= 3. SIMULATE ========================================= */
  const live = [];                      // rigid bodies in flight / settling
  const hf = new Map();                 // rubble height-field
  /* A height-field cell's key: 15 bits of each cell index, < 2^30, so it is a
     small integer (never a boxed double handed to Map.get) and has no hash
     collisions closer than 9.8 km. The old xor-of-products key ran past the
     small-integer range: every hull vertex of every falling piece allocated
     a number to look up its cell. */
  function hk(gx, gz) { return ((gx & 0x7fff) << 15) | (gz & 0x7fff); }
  function hfKey(x, z) { return hk(Math.floor(x / HF), Math.floor(z / HF)); }
  function hfAt(x, z) { const v = hf.get(hfKey(x, z)); return v == null ? -Infinity : v; }
  function floorAt(x, z, fromY) {
    let f = 0;
    try { f = CBZ.floorAt ? CBZ.floorAt(x, z, fromY) : (CBZ.groundAt ? CBZ.groundAt(x, z) : 0); } catch (e) { f = 0; }
    return isFinite(f) ? f : 0;
  }
  // (one scratch per query shape, filled by count: see colsNear)
  const _cols = [], _colsS = [], _colsB = [];
  /* the colliders near (x, z) into buf[0..n), returning n. Through
     physics.js's queryCollidersInto the buffer's length is never cut, so the
     hot loops allocate nothing (a cut length trims the array's store and the
     next big query grows it back). A world without it (microboot, the node
     sims) answers through queryCollidersNear. */
  function colsNear(x, z, r, buf) {
    if (CBZ.queryCollidersInto) return CBZ.queryCollidersInto(x, z, r, buf);
    const a = CBZ.queryCollidersNear(x, z, r, buf);
    if (a !== buf) for (let i = 0; i < a.length; i++) buf[i] = a[i];
    return a.length;
  }
  const _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _mm = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);

  function addBody(piece, o, k, kind, V) {
    const scene = o.root || CBZ.scene;
    if (!scene) return null;
    scene.add(piece.mesh);
    // a caller that knows the part (a roof sheet's real kilos) says so
    const mass = o.mass > 0 ? o.mass : Math.max(0.05, V * k.density);
    const [ex, ey, ez] = piece.ext;
    const I = mass * ((2 * ex) ** 2 + (2 * ey) ** 2 + (2 * ez) ** 2) / 18;
    const body = {
      mesh: piece.mesh, pts: piece.pts, radius: piece.radius, ext: piece.ext,
      v: new THREE.Vector3(), w: new THREE.Vector3(),
      invM: 1 / mass, invI: 1 / Math.max(1e-4, I), mass, V: o.mass > 0 ? Math.max(V, mass / k.density) : V,
      // what a fluid grips: the mean projected area of its own box (a flat
      // sheet catches the wind, a block does not), unless the caller knows it
      area: o.area > 0 ? o.area : Math.max(0.01, 2 * (ex * ey + ey * ez + ex * ez)), cd: o.cd > 0 ? o.cd : 1.1,
      e: k.e, mu: k.mu, drag: k.drag, kind, t: 0, quiet: 0,
      owner: o.owner || null, solid: !!o.solid, maxLife: o.maxLife || 7,
      ignore: null, px: piece.mesh.position.x, pz: piece.mesh.position.z, py: piece.mesh.position.y,
      floorT: -1, floorY: 0, contact: false, born: nowT,
      // swept-contact radius: the piece's half-thickness (a shard is thin, a
      // block is not). Glass shards stay razor-thin so they settle flush on pavement.
      pad: Math.max(kind === "glass" ? 0.003 : 0.03, Math.min(0.3, Math.min(ex, ey, ez) * 0.8)),
      // Smallest local extent axis (0=X,1=Y,2=Z): used to tip thin glass shards flat onto pavement
      thinAx: ex <= ey && ex <= ez ? 0 : (ey <= ez ? 1 : 2),
      calm: 0, asleep: false, sleepT: 0,
      /* EVERY FIELD A BODY WILL EVER CARRY, BORN HERE. A field added later
         (inMedium on the first step, lastFx on the first knock, _supT asleep,
         the freeze fields) gave live bodies five or six hidden classes: the
         step's reads went megamorphic, and a megamorphic read of a number
         field boxes a fresh heap number per read, per body, per substep. */
      inMedium: false, _supT: 0, lastFx: 0, rev: 0, anchored: false,
      frozen: false, pendingId: null, bks: null,
    };
    // colliders the piece is born inside (its own wall, being removed this
    // frame) must not trap it
    if (CBZ.queryCollidersNear) {
      try {
        const p = piece.mesh.position;
        for (const c of CBZ.queryCollidersNear(p.x, p.z, 0.2, _colsB)) {
          if (inCol(c, p.x, p.y, p.z)) (body.ignore || (body.ignore = new Set())).add(c);
        }
      } catch (e) {}
    }
    live.push(body);
    return body;
  }
  function inCol(c, x, y, z) {
    if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) return false;
    if (c.yaw) {                        // the oriented body, not its bounding box
      const co = Math.cos(c.yaw), si = Math.sin(c.yaw), rx = x - c.cx, rz = z - c.cz;
      const lx = rx * co - rz * si, lz = rx * si + rz * co;
      if (lx < -c.hw || lx > c.hw || lz < -c.hd || lz > c.hd) return false;
    }
    // no band = full height, the same reading CBZ.collide and looseContact give it
    const y0 = c.y0 != null ? c.y0 : -Infinity, y1 = c.y1 != null ? c.y1 : Infinity;
    return y >= y0 && y <= y1;
  }

  let nowT = 0;
  const _cp = new Float32Array(24);
  const _wp = new THREE.Vector3(), _tmp = new THREE.Vector3();
  const _hit = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, c: null };
  // one contact against a collider face: place the piece on the face, bounce
  // the normal velocity by its restitution, let the face's friction take
  // some of the slide, bleed spin. A top face is a floor: the 10 Hz floor
  // sample is refreshed so the hull-vertex contact below takes over.
  function wallHit(b, p, h) {
    p.x = h.x; p.y = h.y; p.z = h.z;
    const v = b.v, vn = v.x * h.nx + v.y * h.ny + v.z * h.nz;
    if (vn < 0) {
      const j = (1 + b.e) * vn;
      v.x -= j * h.nx; v.y -= j * h.ny; v.z -= j * h.nz;
      const f = Math.max(0, 1 - b.mu * 0.35);
      const d = v.x * h.nx + v.y * h.ny + v.z * h.nz;
      const tx = v.x - d * h.nx, ty = v.y - d * h.ny, tz = v.z - d * h.nz;
      v.x -= tx * (1 - f); v.y -= ty * (1 - f); v.z -= tz * (1 - f);
      if (-vn > 3 && b.mass > 4) { _wp.set(p.x, p.y, p.z); impactFx(b, _wp, -vn); }
      else if (b.kind === "glass" && -vn > 2.5) { _wp.set(p.x, p.y, p.z); glassLandingFx(b, _wp, -vn); }
    }
    b.w.multiplyScalar(0.7);
    if (h.ny > 0.5) b.floorT = -1;
    b.px = p.x; b.py = p.y; b.pz = p.z;
  }
  // what holds a piece up at its centre: ground/floor, or a banded collider top
  function supportUnder(b, p) {
    let f = floorAt(p.x, p.z, p.y + b.radius);
    if (CBZ.queryCollidersNear) {
      try {
        // point query: only a collider under the centre can hold it up
        const cols = _colsS, n = colsNear(p.x, p.z, 0.25, cols);
        const px = p.x, pz = p.z, top = p.y + 0.05;
        for (let i = 0; i < n; i++) {
          const c = cols[i];
          if (c.debris) continue;
          const r = lcRow(c, true), T = LCT;
          if (!(T[r + 11] & 2)) continue;                 // no y band: not a top
          if (b.ignore && b.ignore.has(c)) continue;
          if (px < T[r] || px > T[r + 1] || pz < T[r + 2] || pz > T[r + 3]) continue;
          const y1 = T[r + 5];
          if (y1 <= top && y1 > f) f = y1;
        }
      } catch (e) {}
    }
    return f;
  }
  const SLEEP_V2 = 0.12, SLEEP_W2 = 0.8;   // (0.35 m/s)^2, (0.9 rad/s)^2
  const SLEEP_T = 0.3, SLEEP_BAKE = 0.45;  // s calm before sleeping; s asleep before baking
  function sleepBody(b) {
    b.asleep = true; b.sleepT = 0; b.calm = 0;
    b.v.set(0, 0, 0); b.w.set(0, 0, 0);
  }
  function wakeBody(b) {
    if (!b.asleep) return;
    b.asleep = false; b.sleepT = 0; b.calm = 0; b.quiet = 0; b.floorT = -1;
  }
  // a sleeper checks, at 10 Hz, that what it lies on is still there; returns
  // 1 when it has slept long enough to bake, 0 to keep sleeping (or woken)
  function tickAsleep(b, dt) {
    b.sleepT += dt;
    if (b.sleepT - (b._supT || 0) > 0.1) {
      b._supT = b.sleepT;
      const f = supportUnder(b, b.mesh.position);
      if (f < b.floorY - 0.05) { b.floorY = f; wakeBody(b); return 0; }
      // the same test frozen rubble is held to (its whole footprint, collider
      // tops, the rubble under it): a sleeper whose rubble stamp went, or that
      // came to rest on a floor read a step late, does not sleep in the air
      if (!held(bodyRec(b))) { b.floorT = -1; wakeBody(b); return 0; }
      // a wind or a current strong enough to beat its friction picks it up
      if (media.size && applyMedia(b, b.mesh.position, 0, false) > b.mu * G * 0.6) { wakeBody(b); return 0; }
    }
    return b.sleepT > SLEEP_BAKE ? 1 : 0;
  }
  // a hard landing wakes the sleepers it lands among
  function wakeNear(x, y, z, r) {
    for (let i = 0; i < live.length; i++) {
      const b = live[i]; if (!b.asleep) continue;
      const p = b.mesh.position, rr2 = (r + b.radius) * (r + b.radius);
      if ((p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) + (p.z - z) * (p.z - z) < rr2) wakeBody(b);
    }
  }
  /* A blast (or any shove) through the live pieces: every body within R of
     the point, flying, settling or asleep, takes a radial kick of `power`
     m/s at the centre falling off to 0 at R, plus a tumble, and is awake.
     Baked rubble is static by design and is not touched. Returns bodies hit. */
  function impulse(x, y, z, R, power) {
    if (!(R > 0) || !(power > 0)) return 0;
    power = Math.min(25, power);          // a shove, never a launch into the sky
    let n = 0;
    for (let i = 0; i < live.length; i++) {
      const b = live[i], p = b.mesh.position;
      const dx = p.x - x, dy = p.y - y, dz = p.z - z, d = Math.hypot(dx, dy, dz);
      if (d > R) continue;
      const k = power * (1 - d / R) / (d > 1e-3 ? d : 1);
      wakeBody(b);
      b.v.x += dx * k; b.v.y += Math.max(dy * k, power * (1 - d / R) * 0.35); b.v.z += dz * k;
      const s = power * (1 - d / R) * 0.8;
      b.w.x += rr(-s, s); b.w.y += rr(-s, s); b.w.z += rr(-s, s);
      b.quiet = 0; b.calm = 0;
      clampBody(b);
      n++;
    }
    return n;
  }
  function stepBody(b, dt) {
    const m = b.mesh, p = m.position;
    b.t += dt;
    b.v.y -= G * dt;
    if (b.drag) { const f = Math.max(0, 1 - b.drag * dt); b.v.x *= f; b.v.z *= f; if (b.v.y < 0) b.v.y *= Math.max(0, 1 - b.drag * 0.6 * dt); }
    // the wind and the water, as forces (see FLUIDS)
    if (media.size) b.inMedium = applyMedia(b, p, dt, true) > 0.5; else b.inMedium = false;
    // nothing climbs out of reach: a piece far over its floor stops climbing
    if (b.v.y > 0 && b.floorT >= 0 && p.y - b.floorY > ALT_MAX) b.v.y = 0;
    clampBody(b);
    b.px = p.x; b.py = p.y; b.pz = p.z;
    p.x += b.v.x * dt; p.y += b.v.y * dt; p.z += b.v.z * dt;
    const wl = b.w.length();
    if (wl > 1e-5) {
      _tmp.copy(b.w).divideScalar(wl);
      _q.setFromAxisAngle(_tmp, wl * dt);
      m.quaternion.premultiply(_q);
    }
    // WALLS, FOR THE WHOLE FLIGHT. This used to run only while b.t < 4 and
    // only as a "centre is inside a box" test, so a piece still tumbling
    // after four seconds (a slab sliding down a pile, a chunk rolling off a
    // roof) passed through walls, and a fast one (a blast shard at 40 m/s
    // moves 1 m a substep) was found on the far side of a 0.2 m wall and
    // resolved out THAT side. Now it is a swept segment (last centre -> this
    // centre, grown by the piece's own half-thickness) against the side AND
    // top faces of every collider it crosses, until the piece sleeps.
    // A collider the piece was born inside (its own wall, being removed this
    // frame) stays ignored; any other box it ends up embedded in (rotated
    // into, pushed by a neighbour) is exited by the shortest face.
    if (CBZ.queryCollidersNear) {
      try {
        const pad = b.pad;
        const mx = (p.x + b.px) * 0.5, mz = (p.z + b.pz) * 0.5;
        const rdx = p.x - b.px, rdz = p.z - b.pz;
        const reach = Math.sqrt(rdx * rdx + rdz * rdz) * 0.5 + pad + 0.1;   // (Math.hypot: a builtin call, a boxed result)
        const cols = _cols, nc = colsNear(mx, mz, reach, cols);
        if (nc) {
          const ign = b.ignore || null, S = _LS;
          S[0] = b.px; S[1] = b.py; S[2] = b.pz; S[3] = p.x; S[4] = p.y; S[5] = p.z;
          S[6] = pad; S[7] = pad; S[8] = -Infinity; S[9] = Infinity;
          if (lcSegIn(cols, nc, false, null, true, ign, true, _hit)) {
            wallHit(b, p, _hit);
          } else {
            S[0] = p.x; S[1] = p.y; S[2] = p.z; S[6] = pad * 0.5; S[7] = S[6];
            for (let i = 0; i < nc; i++) {
              const c = cols[i];
              if (c.debris || (ign !== null && ign.has(c))) continue;
              if (lcPushIn(c, false, true, _hit)) { wallHit(b, p, _hit); break; }
            }
          }
        }
      } catch (e) {}
    }
    // floor under the piece: terrain/floorAt, sampled at 10 Hz per piece
    if (b.floorT < 0 || nowT - b.floorT > 0.1) { b.floorY = supportUnder(b, p); b.floorT = nowT; }
    // contacts at the hull vertices: sequential impulses per touching vertex
    // (a slab on its face is held by its corners; a piece on one edge tips)
    _mm.compose(p, m.quaternion, _one);
    const E = _mm.elements, pts = b.pts;
    const hasHf = hf.size > 0;
    let nC = 0, depth = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const lx = pts[i], ly = pts[i + 1], lz = pts[i + 2];
      const wx = E[0] * lx + E[4] * ly + E[8] * lz + E[12];
      const wy = E[1] * lx + E[5] * ly + E[9] * lz + E[13];
      const wz = E[2] * lx + E[6] * ly + E[10] * lz + E[14];
      let fl = b.floorY;
      // rubble holds a piece from BELOW: a stamp over the piece's own middle
      // is the top of a slab it is under, not a floor (it used to hook a
      // piece's upper corners on the slab above and hold it there in the air)
      // (hfAt written out: stepBody is past the inliner's budget, and a call
      // boxes its two coordinates, per hull vertex, per piece, per substep)
      if (hasHf) {
        const hv = hf.get(((Math.floor(wx / HF) & 0x7fff) << 15) | (Math.floor(wz / HF) & 0x7fff));
        const h = hv == null ? -Infinity : hv;
        if (h > fl && h < wy + 0.5 && h <= p.y + 0.05) fl = h;
      }
      const d = fl - wy;
      if (d > -0.004 && nC < 8) { _cp[nC * 3] = wx - p.x; _cp[nC * 3 + 1] = wy - p.y; _cp[nC * 3 + 2] = wz - p.z; nC++; if (d > depth) depth = d; }
    }
    b.contact = nC > 0;
    if (nC) {
      let hardest = 0;
      /* Written out in scalars, the same arithmetic in the same order as the
         Vector3 calls it replaces (crossVectors/add/length/divideScalar and
         applyImpulse): stepBody is past the inliner's budget, and each of
         those calls boxed its numbers, ~3 KB per resting piece per substep. */
      const v = b.v, w = b.w, invM = b.invM, invI = b.invI;
      for (let it = 0; it < 4; it++) {
        for (let c = 0; c < nC; c++) {
          const rx = _cp[c * 3], ry = _cp[c * 3 + 1], rz = _cp[c * 3 + 2];
          // vr = w x r + v
          let wx = w.x, wy = w.y, wz = w.z;
          const vn = (wz * rx - wx * rz) + v.y;
          if (vn >= 0) continue;
          if (it === 0 && -vn > hardest) hardest = -vn;
          const rn2 = rx * rx + rz * rz;
          const rest = it === 0 && -vn > 1.5 ? b.e : 0;
          const jn = -(1 + rest) * vn / (invM + invI * rn2);
          // impulse (0, jn, 0) at r
          v.x += 0 * invM; v.y += jn * invM; v.z += 0 * invM;
          w.x += invI * (ry * 0 - rz * jn);
          w.y += invI * (rz * 0 - rx * 0);
          w.z += invI * (rx * jn - ry * 0);
          wx = w.x; wy = w.y; wz = w.z;
          let tx = (wy * rz - wz * ry) + v.x, tz = (wx * ry - wy * rx) + v.z, ty = 0;
          const vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
          if (vt > 1e-6) {
            const iv = 1 / vt;
            tx *= iv; ty *= iv; tz *= iv;
            // |r x t|^2
            const cx = ry * tz - rz * ty, cy = rz * tx - rx * tz, cz = rx * ty - ry * tx;
            const jt = Math.min(vt / (invM + invI * (cx * cx + cy * cy + cz * cz)), b.mu * jn);
            // impulse (-tx jt, 0, -tz jt) at r
            const jx = -tx * jt, jy = 0, jz = -tz * jt;
            v.x += jx * invM; v.y += jy * invM; v.z += jz * invM;
            w.x += invI * (ry * jz - rz * jy);
            w.y += invI * (rz * jx - rx * jz);
            w.z += invI * (rx * jy - ry * jx);
          }
        }
      }
      if (hardest > 3 && b.mass > 4) { _wp.set(p.x + _cp[0], p.y + _cp[1], p.z + _cp[2]); impactFx(b, _wp, hardest); }
      else if (b.kind === "glass" && hardest > 2.2) { _wp.set(p.x + _cp[0], p.y + _cp[1], p.z + _cp[2]); glassLandingFx(b, _wp, hardest); }
      if (depth > 0) p.y += depth;
      // Compute XZ contact centroid relative to COM so cantilevered / perched slabs
      // and thin fragments tip flat under real gravity instead of freezing on one edge.
      let supRx = 0, supRz = 0;
      for (let c = 0; c < nC; c++) { supRx += _cp[c * 3]; supRz += _cp[c * 3 + 2]; }
      const avgRx = supRx / nC, avgRz = supRz / nC;
      const offLen = Math.hypot(avgRx, avgRz);
      let flatOk = true;
      if (b.kind === "glass") {
        const ax = b.thinAx;
        const c0 = ax === 0 ? 0 : ax === 1 ? 4 : 8;
        const fnx = E[c0], fny = E[c0 + 1], fnz = E[c0 + 2];
        if (Math.abs(fny) < 0.88) {
          flatOk = false;
          const sg = fny >= 0 ? 1 : -1;
          let tx = -fnz * sg, tz = fnx * sg;
          const tl = Math.hypot(tx, tz);
          if (tl > 1e-4) {
            const kTip = 22.0 * dt / tl;
            b.w.x += tx * kTip; b.w.z += tz * kTip;
          } else {
            b.w.x += 12.0 * dt;
          }
        }
      } else if (nC < 3 && offLen > b.radius * 0.14) {
        // Real gravitational overturning torque: support at (avgRx, avgRz) pushes up
        // while COM (0,0) pulls down -> torque proportional to (avgRz, 0, -avgRx)
        flatOk = false;
        const invL = 1 / Math.max(0.08, offLen);
        const kTip = Math.min(14.0, 4.5 + offLen * 8.0) * dt;
        b.w.x += (avgRz * invL) * kTip;
        b.w.z += (-avgRx * invL) * kTip;
      } else if (b.ext && nC < 3) {
        const ex = b.ext[0], ey = b.ext[1], ez = b.ext[2];
        const mn = Math.min(ex, ey, ez), mx = Math.max(ex, ey, ez);
        if (mx > mn * 2.3) {
          const ax = mn === ex ? 0 : (mn === ey ? 1 : 2);
          const c0 = ax === 0 ? 0 : ax === 1 ? 4 : 8;
          const fnx = E[c0], fny = E[c0 + 1], fnz = E[c0 + 2];
          if (Math.abs(fny) < 0.78) {
            flatOk = false;
            const sg = fny >= 0 ? 1 : -1;
            const tx = -fnz * sg, tz = fnx * sg, tl = Math.hypot(tx, tz);
            const kTip = 10.0 * dt / Math.max(0.1, tl);
            b.w.x += (tl > 1e-4 ? tx * kTip : 6.0 * dt);
            b.w.z += (tl > 1e-4 ? tz * kTip : 0);
          }
        }
      }
      b._flatOk = flatOk;
      b._stableSup = nC >= 3 || (flatOk && offLen <= b.radius * 0.30);
      // rolling resistance: pieces are not balls; more when lying stably on 3+ points
      const f = Math.max(0, 1 - (nC >= 3 && flatOk ? 6 : 2.0) * dt);
      b.w.multiplyScalar(f);
      if (nC >= 3 && flatOk) { const g = Math.max(0, 1 - 1.5 * dt); b.v.x *= g; b.v.z *= g; }
    } else {
      b._flatOk = false;
      b._stableSup = false;
    }
    // Only allow sleep/freeze once lying flat & stably supported (not balanced on a sharp corner)
    const vl2 = b.v.lengthSq(), wl2 = b.w.lengthSq();
    let canRest = b.contact && (b._stableSup || b.t > b.maxLife * 0.78);
    if (canRest && b.kind === "glass") {
      const ax = b.thinAx;
      const c0 = ax === 0 ? 0 : ax === 1 ? 4 : 8;
      if (Math.abs(E[c0 + 1]) < 0.86 && b.t < b.maxLife * 0.85 && (b.t < 0.9 || vl2 > 0.02 || wl2 > 0.08)) canRest = false;
    }
    /* A SLAB DOES NOT REST ON ITS EDGE. One wedged against another, or set
       down plumb by a clean landing, was as still as one lying flat and was
       baked standing: a ruin was a row of doors. Its own weight goes on
       turning it about the level line in its face, the way it already leans,
       until it lies; one that something really holds rests in the end. */
    if (b.contact && b.kind !== "glass" && b.t < b.maxLife * 1.6) {
      const x = b.ext, a = b.thinAx, mid = Math.min(x[(a + 1) % 3], x[(a + 2) % 3]), fy = E[a * 4 + 1];
      if (mid > 0.2 && x[a] < mid * 0.6 && Math.abs(fy) < 0.72) {
        const nx = E[a * 4], nz = E[a * 4 + 2], l = Math.sqrt(nx * nx + nz * nz) || 1, k = (fy >= 0 ? 1 : -1) * Math.min(26, 13 / Math.max(0.4, mid)) * dt / l;
        b.w.x -= nz * k; b.w.z += nx * k;
        b.quiet = 0; b.calm = 0;
        return 0;
      }
    }
    // rest test: dead still for a quarter second -> bake into rubble now
    const still = canRest && vl2 < 0.06 && wl2 < 0.2;
    b.quiet = still ? b.quiet + dt : 0;
    if (b.quiet > 0.25) return 1;
    // SLEEP: calm but not dead still (a slab rocking on a rubble tooth, a
    // shard buzzing on its edge) used to integrate at full cost until
    // maxLife. Calm on the floor for SLEEP_T -> stop integrating; it bakes
    // after SLEEP_BAKE unless something wakes it (a hard landing next to
    // it, a blast through CBZ.debris.impulse, its support taken away).
    const calm = canRest && vl2 < SLEEP_V2 && wl2 < SLEEP_W2;
    b.calm = calm ? b.calm + dt : 0;
    if (b.calm > SLEEP_T) return 3;
    // (a piece a fluid is still carrying is not done: it is not baked mid-slide)
    if (b.t > b.maxLife && b.contact && !b.inMedium) return 1;
    // touching nothing long past its life (wedged, or falling into a hole):
    // it goes as dust, it is never frozen where it hangs
    if (b.t > b.maxLife + (b.inMedium ? 120 : 5)) return 2;
    if (p.y < -60 || !isFinite(p.x) || !isFinite(p.y) || !isFinite(p.z)) return 2;
    return 0;
  }
  function impactFx(b, pt, speed) {
    if (speed > 4) wakeNear(pt.x, pt.y, pt.z, 0.6);
    if (!b.lastFx || nowT - b.lastFx > 0.4) {
      b.lastFx = nowT;
      const k = K(b.kind);
      if (k.dust != null && speed > 4) dust(pt.x, pt.y, pt.z, { color: k.dust, power: Math.min(1.2, b.mass / 400) * Math.min(1, speed / 10), radius: Math.min(1.5, b.radius) });
    }
  }
  // Secondary shatter when a falling glass shard slaps concrete/pavement:
  // kicks out a crisp scatter of tiny splinters, safety-glass dice, glittering
  // micro-flecks, and a quiet high-pitched tinkle when nearby.
  let _lastGlassTinkleT = -9;
  function glassLandingFx(b, pt, speed) {
    if (b.lastFx && nowT - b.lastFx < 0.28) return;
    b.lastFx = nowT;
    const pwr = Math.max(0.35, Math.min(1.4, (speed - 1.4) * 0.25));
    const heavy = speed > 3.6 && b.radius > 0.11;
    const nSpl = PHONE ? (heavy ? 2 : 1) : (heavy ? (4 + ((rng() * 3) | 0)) : (2 + ((speed > 3.2 ? 2 : 1) * rng() | 0)));
    spawnGrit(pt.x, pt.y + 0.02, pt.z, {
      kind: "glass", shape: heavy && rng() < 0.5 ? "cube" : "shard", color: 0xe2f5fa, count: nSpl,
      power: pwr * 0.85, size: heavy ? 0.028 : 0.032, spread: 0.16, speed: 0.85, owner: b.owner,
    });
    spawnGlints(pt.x, pt.y + 0.025, pt.z, {
      count: PHONE ? 2 : (heavy ? 7 : 4), power: pwr * 0.8, spread: 0.20, color: 0xecfbff, owner: b.owner,
    });
    if (heavy && CBZ.sfx && nowT - _lastGlassTinkleT > 0.14) {
      const cam = CBZ.camera && CBZ.camera.position;
      if (cam) {
        const d = Math.hypot(pt.x - cam.x, pt.y - cam.y, pt.z - cam.z);
        if (d < 18) {
          _lastGlassTinkleT = nowT;
          try { CBZ.sfx("glass", { dist: d, volume: Math.max(0.06, (1 - d / 18) * 0.22), pitch: 1.55 + rng() * 0.35 }); } catch (e) {}
        }
      }
    }
  }

  /* ================= 4. FREEZE ============================================ */
  // buckets: key -> {mesh, mat, parts:[{id, P,N,U,C, age, x, z, owner}], dirty}
  const buckets = new Map();
  let staticCount = 0, pieceSeq = 0;
  const dirtyQ = [];
  // piece id -> the solid collider freeze() registered for it, so the piece's
  // physics leaves with its picture (eviction, clear, clearNear) by an O(1)
  // lookup and an in-place grid edit, never a city-wide collider scan.
  const colOf = new Map();
  // Evicted pieces' boxes leave in batches: one compaction of the city's
  // collider array per batch, not per frame of a rubble stream. A batch waits
  // at most half a second (a box under rubble already gone from view).
  const lateCols = [];
  let lateT = 0;
  function flushLateCols() {
    if (!lateCols.length) return;
    const list = lateCols.splice(0, lateCols.length);
    removeCols(list);
  }
  function dropCols(ids, late) {
    if (!ids || !ids.size || !colOf.size) return;
    const list = [];
    for (const id of ids) { const c = colOf.get(id); if (c) { list.push(c); colOf.delete(id); } }
    if (!list.length) return;
    if (late) {
      if (!lateCols.length) lateT = nowT;
      for (let i = 0; i < list.length; i++) lateCols.push(list[i]);
      return;
    }
    flushLateCols();
    removeCols(list);
  }
  function removeCols(list) {
    if (!list.length || !CBZ.colliders) return;
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(list);
    else {
      const drop = new Set(list);
      let w = 0; const cols = CBZ.colliders;
      for (let i = 0; i < cols.length; i++) if (!drop.has(cols[i])) cols[w++] = cols[i];
      cols.length = w;
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  }
  function bucketKey(owner, x, z, mat) {
    return (owner || "") + "|" + Math.floor(x / CELL) + "," + Math.floor(z / CELL) + "|" + mat.uuid;
  }
  // height-field cells each owner raised, so clear(owner) lowers them again
  const hfOwned = new Map();
  function ownKey(owner, k) { let s = hfOwned.get(owner); if (!s) { s = new Set(); hfOwned.set(owner, s); } s.add(k); }
  function freeze(b) {
    const m = b.mesh, geo = m.geometry;
    let lowX = m.position.x, lowZ = m.position.z, lowY = m.position.y;
    // never bake a piece into the ground: lift it by its deepest vertex
    if (!b.anchored) {
      _mm.compose(m.position, m.quaternion, _one);
      const e = _mm.elements, pts = b.pts;
      const fl = floorAt(m.position.x, m.position.z, m.position.y + b.radius);
      let low = Infinity;
      for (let i = 0; i < pts.length; i += 3) {
        const wy = e[1] * pts[i] + e[5] * pts[i + 1] + e[9] * pts[i + 2] + e[13];
        if (wy < low) { low = wy; lowX = e[0] * pts[i] + e[4] * pts[i + 1] + e[8] * pts[i + 2] + e[12]; lowZ = e[2] * pts[i] + e[6] * pts[i + 1] + e[10] * pts[i + 2] + e[14]; }
      }
      if (low < fl) { m.position.y += fl - low; low = fl; }
      lowY = low;
    }
    m.updateMatrix();
    const root = m.parent || CBZ.scene;
    const mw = m.matrix, nm = _n3.getNormalMatrix(mw);
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: geo.attributes.position.count, materialIndex: 0 }];
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, U = geo.attributes.uv.array, C = geo.attributes.color.array;
    const id = ++pieceSeq;
    const pos = m.position;
    // what the support watch reads: its lowest point, its bounds, its stamps
    const rec = { id, parts: [], rev: b.rev || 0, anch: !!b.anchored, x: lowX, z: lowZ, low: lowY, t: nowT, owner: b.owner, kind: b.kind, V: b.V || 0.01,
      solid: !!b.solid, root, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, top: -Infinity, b, hfs: [] };
    // the buckets that will draw this piece: its own mesh retires as soon as
    // they have all been rebuilt with it (see update)
    b.bks = [];
    for (const g of groups) {
      const mat = mats[g.materialIndex || 0];
      const n = g.count, p = new Float32Array(n * 3), nn = new Float32Array(n * 3), u = new Float32Array(n * 2), c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const s = g.start + i;
        _v.set(P[s * 3], P[s * 3 + 1], P[s * 3 + 2]).applyMatrix4(mw);
        p[i * 3] = _v.x; p[i * 3 + 1] = _v.y; p[i * 3 + 2] = _v.z;
        _v.set(N[s * 3], N[s * 3 + 1], N[s * 3 + 2]).applyMatrix3(nm).normalize();
        nn[i * 3] = _v.x; nn[i * 3 + 1] = _v.y; nn[i * 3 + 2] = _v.z;
        u[i * 2] = U[s * 2]; u[i * 2 + 1] = U[s * 2 + 1];
        c[i * 3] = C[s * 3]; c[i * 3 + 1] = C[s * 3 + 1]; c[i * 3 + 2] = C[s * 3 + 2];
      }
      const key = bucketKey(b.owner, pos.x, pos.z, mat);
      let bk = buckets.get(key);
      if (!bk) { bk = { key, mat, root, parts: [], mesh: null, dirty: false, owner: b.owner }; buckets.set(key, bk); }
      const q = { id, p, n: nn, u, c, x: pos.x, y: pos.y, z: pos.z, t: nowT, perm: !!b.permanent };
      bk.parts.push(q);
      if (!bk.dirty) { bk.dirty = true; dirtyQ.push(bk); }
      b.bks.push(bk);
      if (rec) {
        rec.parts.push({ bk, q });
        for (let i = 0; i < p.length; i += 3) {
          const x = p[i], y = p[i + 1], z = p[i + 2];
          if (x < rec.minX) rec.minX = x; if (x > rec.maxX) rec.maxX = x;
          if (z < rec.minZ) rec.minZ = z; if (z > rec.maxZ) rec.maxZ = z;
          if (y > rec.top) rec.top = y;
        }
      }
    }
    if (rec.parts.length) recs.set(id, rec);
    // the height-field learns this piece's top so the next one piles on it
    // (skip thin glass shards — broken window glass should never hoist concrete blocks into mid-air)
    if (b.kind !== "glass") {
      _mm.compose(pos, m.quaternion, _one);
      const e = _mm.elements, pts = b.pts;
      let top = -Infinity;
      for (let i = 0; i < pts.length; i += 3) {
        const lx = pts[i], ly = pts[i + 1], lz = pts[i + 2];
        const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
        const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
        const wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const k = hfKey(wx, wz); const h = hf.get(k); if (b.owner) ownKey(b.owner, k);
        if (h == null || wy > h) hf.set(k, wy);
        rec.hfs.push(Math.floor(wx / HF), Math.floor(wz / HF), wy);
        if (wy > top) top = wy;
      }
      // centre column: the top face over the piece's middle
      { const k = hfKey(pos.x, pos.z), h = hf.get(k); if (b.owner) ownKey(b.owner, k); const mid = (top + pos.y) / 2; if (h == null || mid > h) hf.set(k, mid); rec.hfs.push(Math.floor(pos.x / HF), Math.floor(pos.z / HF), mid); }
      if (recs.get(id) === rec) {
        const seen = new Set();
        for (let i = 0; i < rec.hfs.length; i += 3) {
          const k = hk(rec.hfs[i], rec.hfs[i + 1]);
          if (seen.has(k)) continue; seen.add(k);
          let L = stampIdx.get(k); if (!L) { L = []; stampIdx.set(k, L); }
          L.push(rec);
        }
      }
    }
    // Fit a tight collider strictly inside the piece's actual world-space mesh
    // footprint (never a bloated square from max(ext) or a spike tip that makes
    // the player walk on air beside/above an irregular chunk). Skip glass shards.
    if (b.solid && b.kind !== "glass" && CBZ.colliders && rec.parts.length) {
      let vMinY = Infinity;
      for (let pi = 0; pi < rec.parts.length; pi++) {
        const pa = rec.parts[pi].q.p;
        for (let vi = 1; vi < pa.length; vi += 3) if (pa[vi] < vMinY) vMinY = pa[vi];
      }
      const lowV = isFinite(vMinY) ? vMinY : rec.low;
      const rw = rec.maxX - rec.minX, rd = rec.maxZ - rec.minZ, rh = rec.top - lowV;
      if (rh > 0.32 && rw > 0.28 && rd > 0.28) {
        // Fit the walkable collider ONLY to the chunk's upper mass (vertices in the
        // top 55% of its height), so tapered/wedge-shaped skirts never carry a flat
        // invisible shelf floating above them.
        const hiCut = lowV + rh * 0.45;
        let uSumX = 0, uSumZ = 0, uSumY = 0, uCnt = 0;
        let uMinX = Infinity, uMaxX = -Infinity, uMinZ = Infinity, uMaxZ = -Infinity;
        for (let pi = 0; pi < rec.parts.length; pi++) {
          const pa = rec.parts[pi].q.p;
          for (let vi = 0; vi < pa.length; vi += 3) {
            const x = pa[vi], y = pa[vi + 1], z = pa[vi + 2];
            if (y < hiCut) continue;
            uSumX += x; uSumZ += z; uSumY += y; uCnt++;
            if (x < uMinX) uMinX = x; if (x > uMaxX) uMaxX = x;
            if (z < uMinZ) uMinZ = z; if (z > uMaxZ) uMaxZ = z;
          }
        }
        const cx = uCnt ? (uSumX / uCnt) : (rec.minX + rec.maxX) * 0.5;
        const cz = uCnt ? (uSumZ / uCnt) : (rec.minZ + rec.maxZ) * 0.5;
        const urw = uCnt ? (uMaxX - uMinX) : rw;
        const urd = uCnt ? (uMaxZ - uMinZ) : rd;
        let sxx = 0, szz = 0, sxz = 0;
        for (let pi = 0; pi < rec.parts.length; pi++) {
          const pa = rec.parts[pi].q.p;
          for (let vi = 0; vi < pa.length; vi += 3) {
            if (pa[vi + 1] < hiCut) continue;
            const dx = pa[vi] - cx, dz = pa[vi + 2] - cz;
            sxx += dx * dx; szz += dz * dz; sxz += dx * dz;
          }
        }
        const upperAvg = uCnt ? (uSumY / uCnt) : (rec.top * 0.72 + lowV * 0.28);
        const walkTop = Math.min(rec.top - 0.04, upperAvg * 0.85 + rec.top * 0.15);
        const y0 = Math.max(lowV, walkTop - Math.max(0.30, rh * 0.85));
        const y1 = Math.max(y0 + 0.14, walkTop);
        let col = null;
        if (CBZ.orientedCollider && Math.abs(sxz) > 0.02 * (sxx + szz)) {
          const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
          const ux = Math.cos(ang), uz = Math.sin(ang);
          let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
          for (let pi = 0; pi < rec.parts.length; pi++) {
            const pa = rec.parts[pi].q.p;
            for (let vi = 0; vi < pa.length; vi += 3) {
              if (pa[vi + 1] < hiCut) continue;
              const dx = pa[vi] - cx, dz = pa[vi + 2] - cz;
              const pu = dx * ux + dz * uz, pv = -dx * uz + dz * ux;
              if (pu < uMin) uMin = pu; if (pu > uMax) uMax = pu;
              if (pv < vMin) vMin = pv; if (pv > vMax) vMax = pv;
            }
          }
          const hw = (uMax - uMin) * 0.40, hd = (vMax - vMin) * 0.40; // 20% inset from irregular corners
          if (hw > 0.14 && hd > 0.14) {
            const ocx = cx + ((uMin + uMax) * 0.5) * ux - ((vMin + vMax) * 0.5) * uz;
            const ocz = cz + ((uMin + uMax) * 0.5) * uz + ((vMin + vMax) * 0.5) * ux;
            // orientedCollider maps local +X to (cos(yaw), -sin(yaw)), so yaw = atan2(-uz, ux)
            col = CBZ.orientedCollider(ocx, ocz, hw, hd, Math.atan2(-uz, ux), y0, y1);
          }
        }
        if (!col && urw > 0.28 && urd > 0.28) {
          const ix = urw * 0.20, iz = urd * 0.20;
          col = { minX: uMinX + ix, maxX: uMaxX - ix, minZ: uMinZ + iz, maxZ: uMaxZ - iz, y0: y0, y1: y1 };
        }
        if (col) {
          col.debris = true; col.noBreach = true; col.debrisOwner = b.owner; col.debrisId = id;
          if (y1 - y0 < 2.6) col.noAircraft = true;
          CBZ.colliderAdd(col);
          colOf.set(id, col);
        }
      }
    }
    staticCount++;
    b.pendingId = id;
    b.frozen = true;
  }
  /* ---- NOTHING RESTS ON NOTHING ------------------------------------------
     A frozen piece remembers where its lowest point is, its footprint and
     which height-field cells it raised. What it lies on (the ground, a
     floor, a collider top, a piece of rubble lower than it) can go after
     the piece has frozen: the storey under it detaches and falls, the
     slab it lay on is moved, a crater opens. A watch walks the frozen pieces
     a few a frame; one whose support has gone is taken back out of the
     merged rubble and is a live piece again, and falls until it lands on
     something. */
  const recs = new Map();               // piece id -> {parts, low, x, z, bounds, stamps, ...}
  const stampIdx = new Map();           // height-field cell -> the settled pieces that stamped it
  let recIt = null, revivedN = 0, dissolvedN = 0;
  const disturbed = [];                 // recs to check before the round (their support just changed)
  /* A PIECE THAT LEAVES THE RUBBLE LEAVES THE INDEX TOO (2026-10-29).
     stampIdx is a lookup into `recs`, never an owner. It used to be written
     on every freeze and pruned only when one cell's list passed 24 entries,
     so a piece that was evicted, cleared, revived, dissolved or carted off
     stayed in the lists of every cell it ever stamped, and through rec.parts
     / rec.b kept its world-space vertex copies, its body, its retired mesh's
     geometry arrays and the buckets alive. On a phone that was the climb:
     every quake or eruption's rubble stayed in the JS heap after it was gone
     from the picture, and a new match kept all of it (tools/probes/
     disaster-leak.mjs: +25 MB a match). Every removal from `recs` goes
     through here now. */
  function unstamp(rec) {
    const a = rec.hfs;
    for (let i = 0; i < a.length; i += 3) {
      const k = hk(a[i], a[i + 1]), L = stampIdx.get(k);
      if (!L) continue;
      const j = L.indexOf(rec);
      if (j < 0) continue;
      L[j] = L[L.length - 1]; L.pop();
      if (!L.length) stampIdx.delete(k);
    }
  }
  function forgetRec(id) {
    const rec = recs.get(id);
    if (!rec) return;
    recs.delete(id);
    unstamp(rec);
  }
  /* disturb(box): something under this box just went (a storey's boxes
     taken out, a kept slab moved, a piece revived): the pieces over it are
     checked next, not on the watch's next round. */
  function disturb(x0, x1, z0, z1) {
    gritDisturb(x0, x1, z0, z1);
    for (const r of recs.values()) {
      if (r.anch || r.maxX < x0 || r.minX > x1 || r.maxZ < z0 || r.minZ > z1) continue;
      if (!r.dist) { r.dist = true; disturbed.push(r); }
    }
  }
  const SUP_TOL = 0.35;
  /* A piece (or a kept slab) leaving the rubble takes its own height-field
     stamps with it: the cells it raised are re-read from everything still
     lying there. (A revived piece left standing on its own old stamp is held
     up by itself: it froze again where it hung.) */
  function restampCells(cells) {
    if (!cells.size) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    cells.forEach(function (g, k) {
      hf.delete(k);
      if (g[0] * HF < x0) x0 = g[0] * HF; if ((g[0] + 1) * HF > x1) x1 = (g[0] + 1) * HF;
      if (g[1] * HF < z0) z0 = g[1] * HF; if ((g[1] + 1) * HF > z1) z1 = (g[1] + 1) * HF;
    });
    gritDisturb(x0, x1, z0, z1);
    for (const r of recs.values()) {
      if (r.maxX < x0 - HF || r.minX > x1 + HF || r.maxZ < z0 - HF || r.minZ > z1 + HF) continue;
      const a = r.hfs;
      for (let i = 0; i < a.length; i += 3) {
        const k = hk(a[i], a[i + 1]);
        if (!cells.has(k)) continue;
        const h = hf.get(k);
        if (h == null || a[i + 2] > h) hf.set(k, a[i + 2]);
      }
    }
    for (const o of kept) for (const c of o.cols) {
      if (c.y1 == null || !isFinite(c.y1)) continue;
      cells.forEach(function (g, k) {
        if ((g[0] + 1) * HF < c.minX || g[0] * HF > c.maxX || (g[1] + 1) * HF < c.minZ || g[1] * HF > c.maxZ) return;
        const h = hf.get(k);
        if (h == null || c.y1 > h) hf.set(k, c.y1);
      });
    }
  }
  /* What holds a settled piece NOW: the ground or a floor under its lowest
     point, a collider top there (not its own solid), or the stamp of another
     settled piece lying LOWER than it (the height-field is a max: a piece
     lying on top of this one stamps the same cells, and two thin pieces must
     never hold each other up in mid-air). */
  /* (A tilted piece touches at a point above its lowest one, anywhere under
     its footprint: a support counts from tol under its lowest point up to
     its own middle.) */
  // a LIVE body as the record held() reads: its world footprint from its
  // own hull points, its lowest point and its top
  const _br = { id: null, minX: 0, maxX: 0, minZ: 0, maxZ: 0, low: 0, top: 0, x: 0, z: 0 };
  function bodyRec(b) {
    _mm.compose(b.mesh.position, b.mesh.quaternion, _one);
    const e = _mm.elements, pts = b.pts;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, lo = Infinity, hi = -Infinity, lx = 0, lz = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const wx = e[0] * pts[i] + e[4] * pts[i + 1] + e[8] * pts[i + 2] + e[12];
      const wy = e[1] * pts[i] + e[5] * pts[i + 1] + e[9] * pts[i + 2] + e[13];
      const wz = e[2] * pts[i] + e[6] * pts[i + 1] + e[10] * pts[i + 2] + e[14];
      if (wx < x0) x0 = wx; if (wx > x1) x1 = wx; if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
      if (wy > hi) hi = wy;
      if (wy < lo) { lo = wy; lx = wx; lz = wz; }
    }
    _br.minX = x0; _br.maxX = x1; _br.minZ = z0; _br.maxZ = z1; _br.low = lo; _br.top = hi; _br.x = lx; _br.z = lz;
    return _br;
  }
  function held(rec) {
    const low = rec.low, hi = (low + rec.top) / 2 + 0.05;
    const fl = floorUnder(rec, hi);
    if (fl >= low - SUP_TOL) return true;
    if (colTopUnder(rec, low - SUP_TOL, hi) != null) return true;
    return stampUnderFoot(rec, low - SUP_TOL, hi) != null;
  }
  // the highest floor (ground, a storey's floor) at or under `hi`, read under
  // the lowest point, the middle and the four corners of the footprint (a
  // piece rests on a floor by whichever of them is over it)
  const _fuX = new Float64Array(6), _fuZ = new Float64Array(6);
  function floorUnder(rec, hi) {
    const x0 = rec.minX + 0.1, x1 = rec.maxX - 0.1, z0 = rec.minZ + 0.1, z1 = rec.maxZ - 0.1;
    const xs = _fuX, zs = _fuZ;
    xs[0] = rec.x; xs[1] = (rec.minX + rec.maxX) / 2; xs[2] = x0; xs[3] = x1; xs[4] = x0; xs[5] = x1;
    zs[0] = rec.z; zs[1] = (rec.minZ + rec.maxZ) / 2; zs[2] = z0; zs[3] = z0; zs[4] = z1; zs[5] = z1;
    let best = -Infinity;
    for (let i = 0; i < 6; i++) {
      const f = floorAt(xs[i], zs[i], hi);
      if (f <= hi && f > best) best = f;
    }
    return best;
  }
  // the highest collider top in [lo, hi] under the piece's footprint (not its own solid)
  function colTopUnder(rec, lo, hi) {
    if (!CBZ.queryCollidersNear) return null;
    let best = null;
    try {
      const own = colOf.get(rec.id);
      const cx = (rec.minX + rec.maxX) / 2, cz = (rec.minZ + rec.maxZ) / 2;
      const R = Math.max(0.3, Math.hypot(rec.maxX - rec.minX, rec.maxZ - rec.minZ) / 2);
      const cols = _colsS, n = colsNear(cx, cz, R, cols);
      const rx0 = rec.minX, rx1 = rec.maxX, rz0 = rec.minZ, rz1 = rec.maxZ;
      for (let i = 0; i < n; i++) {
        const c = cols[i];
        if (c === own) continue;
        if (c.debrisId) { const q = recs.get(c.debrisId); if (q && q.low >= rec.low - 0.01) continue; }
        const r = lcRow(c, true), T = LCT;
        if (!(T[r + 11] & 2)) continue;
        const y1 = T[r + 5];
        if (!isFinite(y1)) continue;
        if (rx1 < T[r] - 0.1 || rx0 > T[r + 1] + 0.1 || rz1 < T[r + 2] - 0.1 || rz0 > T[r + 3] + 0.1) continue;
        if (y1 >= lo && y1 <= hi && (best == null || y1 > best)) best = y1;
      }
    } catch (e) { return null; }
    return best;
  }
  // the highest stamp in [lo, hi] under the footprint of a settled piece whose
  // bottom is under this one's middle (a piece lying ON this one never holds it)
  function stampUnderFoot(rec, lo, hi) {
    const gx0 = Math.floor(rec.minX / HF), gx1 = Math.floor(rec.maxX / HF), gz0 = Math.floor(rec.minZ / HF), gz1 = Math.floor(rec.maxZ / HF);
    let best = null;
    for (let cx = gx0; cx <= gx1; cx++) for (let cz = gz0; cz <= gz1; cz++) {
      const L = stampIdx.get(hk(cx, cz));
      if (!L) continue;
      for (const r of L) {
        // (strictly lower: two pieces leaning into each other each found the other's
        // middle under its own foot, and the pair hung where the wall had been)
        if (r === rec || recs.get(r.id) !== r || r.low >= rec.low - 0.01) continue;
        const a = r.hfs;
        for (let i = 0; i < a.length; i += 3) {
          if (a[i] !== cx || a[i + 1] !== cz) continue;
          const y = a[i + 2];
          if (y >= lo && y <= hi && (best == null || y > best)) best = y;
        }
      }
    }
    return best;
  }
  // the highest stamp of a LOWER settled piece in the 3x3 cells round (x, z)
  // within tol of `low` (null: none)
  function stampUnder(rec, x, z, low, tol) {
    const gx = Math.floor(x / HF), gz = Math.floor(z / HF);
    let best = null;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const cx = gx + dx, cz = gz + dz;
      const L = stampIdx.get(hk(cx, cz));
      if (!L) continue;
      for (const r of L) {
        if (r === rec || recs.get(r.id) !== r || r.low >= low - 0.02) continue;
        const a = r.hfs;
        for (let i = 0; i < a.length; i += 3) {
          if (a[i] !== cx || a[i + 1] !== cz) continue;
          const y = a[i + 2];
          if (y <= low + tol && y >= low - tol && (best == null || y > best)) best = y;
        }
      }
    }
    return best;
  }
  // back out of the merged rubble as a live piece of itself, at rest, to fall
  function revive(rec) {
    forgetRec(rec.id);
    const cells = new Map();
    for (let i = 0; i < rec.hfs.length; i += 3) cells.set(hk(rec.hfs[i], rec.hfs[i + 1]), [rec.hfs[i], rec.hfs[i + 1]]);
    restampCells(cells);
    const fp = frozenPending.indexOf(rec.b);
    if (fp >= 0) { frozenPending.splice(fp, 1); retire(rec.b); }
    let nv = 0;
    for (const e of rec.parts) {
      const i = e.bk.parts.indexOf(e.q);
      if (i < 0) return false;                         // already gone from the rubble
      nv += e.q.p.length / 3;
    }
    for (const e of rec.parts) {
      e.bk.parts.splice(e.bk.parts.indexOf(e.q), 1);
      if (!e.bk.dirty) { e.bk.dirty = true; dirtyQ.push(e.bk); }
    }
    staticCount = Math.max(0, staticCount - 1);
    dropCols(new Set([rec.id]));
    if (!nv) return false;
    const cx = (rec.minX + rec.maxX) / 2, cz = (rec.minZ + rec.maxZ) / 2, cy = (rec.low + rec.top) / 2;
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Float32Array(nv * 3);
    const geo = new THREE.BufferGeometry(), mats = [];
    let o = 0;
    for (const e of rec.parts) {
      const q = e.q, n = q.p.length / 3;
      for (let i = 0; i < n; i++) { P[(o + i) * 3] = q.p[i * 3] - cx; P[(o + i) * 3 + 1] = q.p[i * 3 + 1] - cy; P[(o + i) * 3 + 2] = q.p[i * 3 + 2] - cz; }
      N.set(q.n, o * 3); U.set(q.u, o * 2); C.set(q.c, o * 3);
      geo.addGroup(o, n, mats.length); mats.push(e.bk.mat);
      o += n;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
    let material = mats;
    if (mats.length === 1) { geo.clearGroups(); material = mats[0]; }
    geo.computeBoundingSphere();
    const ex = Math.max(0.02, (rec.maxX - rec.minX) / 2), ey = Math.max(0.02, (rec.top - rec.low) / 2), ez = Math.max(0.02, (rec.maxZ - rec.minZ) / 2);
    const pts = new Float32Array(24);
    for (let i = 0; i < 8; i++) { pts[i * 3] = i & 1 ? ex : -ex; pts[i * 3 + 1] = i & 2 ? ey : -ey; pts[i * 3 + 2] = i & 4 ? ez : -ez; }
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(cx, cy, cz);
    mesh.userData.debrisPiece = true;
    mesh.castShadow = !PHONE; mesh.receiveShadow = true;
    if (seeThrough(material)) drawAsGlass(mesh);
    if (live.length >= LIVE_CAP) makeRoom(live.length - LIVE_CAP + 1);
    const body = addBody({ mesh, pts, radius: Math.hypot(ex, ey, ez), ext: [ex, ey, ez] }, { owner: rec.owner, solid: rec.solid, root: rec.root }, K(rec.kind), rec.kind, rec.V);
    if (!body) { geo.dispose(); return false; }
    // its support is what it was: no stale box keeps it up
    body.ignore = null;
    body.rev = (rec.rev || 0) + 1;
    revivedN++;
    disturb(rec.minX - 0.3, rec.maxX + 0.3, rec.minZ - 0.3, rec.maxZ + 0.3);
    return body;
  }
  /* What a car drives into (city/standing.js): a settled piece by its box's debrisId. Its kilos, and out of the rubble again
     with (vx, vy, vz) m/s on it. */
  const kilos = (id) => { const r = recs.get(id); return r ? r.V * K(r.kind).density : 0; };
  function kick(id, vx, vy, vz) {
    const r = recs.get(id), b = r && revive(r); if (!b) return false;
    b.v.x = vx; b.v.y = vy; b.v.z = vz; const s = Math.min(5, Math.hypot(vx, vz) * 0.5); b.w.x += rr(-s, s); b.w.y += rr(-s, s) * 0.5; b.w.z += rr(-s, s); clampBody(b); return true;
  }
  /* A piece the sim has put back four times where nothing holds it (wedged
     against a wall, hooked under a slab) is not left hanging a fifth time:
     it goes, as the dust and grit it would have made. */
  function dissolve(rec) {
    forgetRec(rec.id);
    const fp = frozenPending.indexOf(rec.b);
    if (fp >= 0) { frozenPending.splice(fp, 1); retire(rec.b); }
    for (const e of rec.parts) {
      const i = e.bk.parts.indexOf(e.q);
      if (i < 0) continue;
      e.bk.parts.splice(i, 1);
      if (!e.bk.dirty) { e.bk.dirty = true; dirtyQ.push(e.bk); }
    }
    staticCount = Math.max(0, staticCount - 1);
    dropCols(new Set([rec.id]));
    const cells = new Map();
    for (let i = 0; i < rec.hfs.length; i += 3) cells.set(hk(rec.hfs[i], rec.hfs[i + 1]), [rec.hfs[i], rec.hfs[i + 1]]);
    restampCells(cells);
    try { chips((rec.minX + rec.maxX) / 2, (rec.low + rec.top) / 2, (rec.minZ + rec.maxZ) / 2, { kind: rec.kind, count: 8, power: 0.6, owner: rec.owner }); } catch (e) {}
    disturb(rec.minX - 0.3, rec.maxX + 0.3, rec.minZ - 0.3, rec.maxZ + 0.3);
    dissolvedN++;
  }
  function watchRubble() {
    if (!recs.size) { disturbed.length = 0; return; }
    let n = PHONE ? 8 : 24, woke = 0;
    while (disturbed.length && n > 0 && woke < (PHONE ? 2 : 6)) {
      const rec = disturbed.shift(); rec.dist = false;
      if (recs.get(rec.id) !== rec) continue;
      n--;
      if (!held(rec)) { if (rec.rev >= 4) dissolve(rec); else if (revive(rec)) woke++; }
    }
    while (n-- > 0 && woke < (PHONE ? 2 : 6)) {
      if (!recIt) recIt = recs.values();
      const r = recIt.next();
      if (r.done) { recIt = null; break; }
      const rec = r.value;
      if (rec.anch || nowT - rec.t < 0.5) continue;
      if (!held(rec)) { if (rec.rev >= 4) dissolve(rec); else if (revive(rec)) woke++; }
    }
  }
  /* AUDIT: settled pieces with nothing under them. A frozen piece, or a
     sleeping one, whose lowest point is more than `gap` m above everything
     that could hold it: the ground, any collider top (its own solid
     excepted), and the top of any other settled piece under it. */
  function unsupported(o) {
    const gap = (o && o.gap) || 0.5;
    const out = { frozen: 0, asleep: 0, air: 0, worst: 0, list: [] };
    const best = (x, z, low, own, ownCol) => {
      let s = floorAt(x, z, low + 0.5);
      if (CBZ.queryCollidersNear) {
        try {
          for (const c of CBZ.queryCollidersNear(x, z, 0.3, _colsB)) {
            if (c === ownCol || c.y1 == null || !isFinite(c.y1)) continue;
            if (x < c.minX - 0.3 || x > c.maxX + 0.3 || z < c.minZ - 0.3 || z > c.maxZ + 0.3) continue;
            if (c.y1 <= low + 0.3 && c.y1 > s) s = c.y1;
          }
        } catch (e) {}
      }
      // another settled piece under it (lower than it: never one lying on it)
      const st = stampUnder(own, x, z, low, Math.max(0.3, low - s));
      if (st != null && st <= low + 0.3 && st > s) s = st;
      // kept rubble's solids are colliders (counted above)
      return s;
    };
    for (const r of recs.values()) {
      if (r.anch) continue;
      out.frozen++;
      // a frozen piece: the ground under its lowest point, a collider top or
      // a lower piece's stamp anywhere under its footprint up to its middle
      const hi = (r.low + r.top) / 2 + 0.05;
      let sp = floorUnder(r, hi);
      const ct = colTopUnder(r, -Infinity, hi); if (ct != null && ct > sp) sp = ct;
      const st = stampUnderFoot(r, -Infinity, hi); if (st != null && st > sp) sp = st;
      const d = r.low - sp;
      if (d > gap) {
        out.air++; if (d > out.worst) out.worst = d;
        if (out.list.length < 12) {
          // why it hangs: what the sim's own contact reads under it
          let hfMax = -Infinity;
          for (let gx = Math.floor(r.minX / HF); gx <= Math.floor(r.maxX / HF); gx++) for (let gz = Math.floor(r.minZ / HF); gz <= Math.floor(r.maxZ / HF); gz++) {
            const h = hf.get(hk(gx, gz)); if (h != null && h <= hi && h > hfMax) hfMax = h;
          }
          const cols = [];
          if (CBZ.queryCollidersNear) try {
            for (const c of CBZ.queryCollidersNear((r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, 1.5, _colsB)) {
              if (c.y1 == null || c.y1 > r.top + 1 || c.y1 < r.low - 3) continue;
              if (cols.length < 3) cols.push((c.debris ? "d" : c._cbzS ? "s" : "w") + (+c.y1.toFixed(1)) + (c.y0 != null ? "/" + (+c.y0.toFixed(1)) : ""));
            }
          } catch (e) {}
          out.list.push({ x: +r.x.toFixed(1), y: +r.low.toFixed(1), z: +r.z.toFixed(1), gap: +d.toFixed(2), kind: r.kind, h: +(r.top - r.low).toFixed(2),
            age: +(nowT - r.t).toFixed(1), rev: r.rev || 0, hf: isFinite(hfMax) ? +hfMax.toFixed(2) : null, cols: cols.join(" ") });
        }
      }
    }
    for (const b of live) {
      if (!b.asleep) continue;
      out.asleep++;
      const r = bodyRec(b);
      if (held(r)) continue;
      const hi = (r.low + r.top) / 2 + 0.05;
      let sp = floorUnder(r, hi);
      const ct = colTopUnder(r, -Infinity, hi); if (ct != null && ct > sp) sp = ct;
      const st = stampUnderFoot(r, -Infinity, hi); if (st != null && st > sp) sp = st;
      const d = r.low - sp;
      if (d > gap) { out.air++; if (d > out.worst) out.worst = d; if (out.list.length < 12) out.list.push({ x: +r.x.toFixed(1), y: +r.low.toFixed(1), z: +r.z.toFixed(1), gap: +d.toFixed(2), kind: b.kind, asleep: true }); }
    }
    out.worst = +out.worst.toFixed(2);
    return out;
  }
  /* A FROZEN PIECE IS APPENDED, NOT RE-MERGED. A bucket's mesh is built with
     headroom (drawn up to its live count): a piece that freezes into it is
     written onto the end and only that span is uploaded. The whole 16 m cell
     is merged again only when something left it (eviction, a revive, a clear
     — the drawn parts are then no longer a prefix of its list) or the
     headroom ran out. A collapse's pile used to re-merge its cell per piece. */
  const bucketStat = { appends: 0, rebuilds: 0 };
  function bucketFits(bk, n) {
    const m = bk.mesh, D = bk.drawn;
    if (!m || !m.parent || !D || n > bk.cap || D.length > bk.parts.length) return false;
    for (let i = 0; i < D.length; i++) if (bk.parts[i] !== D[i]) return false;
    return true;
  }
  function growSphere(s, p) {
    const c = s.center;
    for (let i = 0; i < p.length; i += 3) {
      const dx = p[i] - c.x, dy = p[i + 1] - c.y, dz = p[i + 2] - c.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d <= s.radius) continue;
      const nr = (s.radius + d) / 2, k = (nr - s.radius) / d;
      c.x += dx * k; c.y += dy * k; c.z += dz * k; s.radius = nr;
    }
  }
  function rebuildBucket(bk) {
    bk.dirty = false;
    let n = 0;
    for (const q of bk.parts) n += q.p.length / 3;
    if (n && bucketFits(bk, n)) {
      const g = bk.mesh.geometry, A = g.attributes, o0 = bk.nv;
      let o = o0;
      for (let i = bk.drawn.length; i < bk.parts.length; i++) {
        const q = bk.parts[i];
        A.position.array.set(q.p, o * 3); A.normal.array.set(q.n, o * 3); A.uv.array.set(q.u, o * 2); A.color.array.set(q.c, o * 3);
        growSphere(g.boundingSphere, q.p);
        bk.drawn.push(q);
        o += q.p.length / 3;
      }
      if (o > o0) {
        const up = function (a, k) { a.clearUpdateRanges(); a.addUpdateRange(o0 * k, (o - o0) * k); a.needsUpdate = true; };
        up(A.position, 3); up(A.normal, 3); up(A.color, 3); up(A.uv, 2);
      }
      bk.nv = o;
      g.setDrawRange(0, o);
      bucketStat.appends++;
      return;
    }
    if (bk.mesh) { if (bk.mesh.parent) bk.mesh.parent.remove(bk.mesh); bk.mesh.geometry.dispose(); bk.mesh = null; }
    bk.drawn = null;
    if (!n) { buckets.delete(bk.key); return; }
    // headroom for the pieces still to come: a quarter again, never less than
    // a few pieces' worth
    const cap = n + Math.max(512, n >> 2);
    const P = new Float32Array(cap * 3), N = new Float32Array(cap * 3), U = new Float32Array(cap * 2), C = new Float32Array(cap * 3);
    let o = 0;
    for (const q of bk.parts) { P.set(q.p, o * 3); N.set(q.n, o * 3); U.set(q.u, o * 2); C.set(q.c, o * 3); o += q.p.length / 3; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    g.setAttribute("color", new THREE.BufferAttribute(C, 3));
    g.setDrawRange(0, n);
    // the sphere of what is drawn (the headroom is zeros at the origin)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n * 3; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const sph = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), 0);
    let r2 = 0;
    for (let i = 0; i < n * 3; i += 3) { const dx = P[i] - sph.center.x, dy = P[i + 1] - sph.center.y, dz = P[i + 2] - sph.center.z, d = dx * dx + dy * dy + dz * dz; if (d > r2) r2 = d; }
    sph.radius = Math.sqrt(r2);
    g.boundingSphere = sph;
    const mesh = new THREE.Mesh(g, bk.mat);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.castShadow = !PHONE && !TABLET; mesh.receiveShadow = true;
    if (seeThrough(bk.mat)) drawAsGlass(mesh);
    mesh.userData.debrisRubble = true;
    (bk.root || CBZ.scene).add(mesh);
    bk.mesh = mesh; bk.cap = cap; bk.nv = n; bk.drawn = bk.parts.slice();
    bucketStat.rebuilds++;
  }
  function camD2(x, z) {
    const c = CBZ.camera && CBZ.camera.position; if (!c) return 0;
    return (x - c.x) ** 2 + (z - c.z) ** 2;
  }
  function evictRecs(drop) {
    const cells = new Map();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const id of drop) {
      const rec = recs.get(id);
      if (rec) {
        if (rec.minX < x0) x0 = rec.minX; if (rec.maxX > x1) x1 = rec.maxX;
        if (rec.minZ < z0) z0 = rec.minZ; if (rec.maxZ > z1) z1 = rec.maxZ;
        for (let i = 0; i < rec.hfs.length; i += 3) cells.set(hk(rec.hfs[i], rec.hfs[i + 1]), [rec.hfs[i], rec.hfs[i + 1]]);
      }
      forgetRec(id);
    }
    dropCols(drop, true);
    if (cells.size) restampCells(cells);
    if (isFinite(x0)) disturb(x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3);
  }
  let _fwd = null;
  // Too much frozen rubble: the oldest out of view, then the farthest.
  function evictStatic() {
    if (staticCount <= STATIC_CAP) return;
    let want = staticCount - STATIC_CAP + 20;
    const cand = [];
    // out-of-view first, then oldest: the camera test is taken once per piece
    // here, not twice per comparison inside the sort (this runs every frame a
    // stream of rubble keeps the cap exceeded)
    // behind the eye goes first, then far off: 60 m straight ahead is in plain view
    const eye = CBZ.camera, f = eye && eye.getWorldDirection ? eye.getWorldDirection(_fwd || (_fwd = new THREE.Vector3())) : null;
    for (const bk of buckets.values()) for (const q of bk.parts) if (!q.perm) {
      const d2 = camD2(q.x, q.z);          // (well behind: looking steeply down, what is a little behind is in the picture)
      q.far = f && d2 > 64 && (q.x - eye.position.x) * f.x + (q.z - eye.position.z) * f.z < -0.35 * Math.sqrt(d2) ? 2 : d2 > 22500 ? 1 : nowT - q.t < 4 ? -1 : 0;
      q.d2 = d2; cand.push(q);
    }
    // (all before his eyes: the farthest, not the oldest at his feet; what has just come to rest last of all)
    cand.sort((a, b) => b.far - a.far || (a.far > 0 ? a.t - b.t : b.d2 - a.d2));
    const drop = new Set();
    for (const q of cand) { if (want-- <= 0) break; drop.add(q.id); }
    for (const bk of buckets.values()) {
      const before = bk.parts.length;
      bk.parts = bk.parts.filter((q) => !drop.has(q.id));
      if (bk.parts.length !== before && !bk.dirty) { bk.dirty = true; dirtyQ.push(bk); }
    }
    staticCount = Math.max(0, staticCount - drop.size);
    // An evicted piece is gone from the picture; its solid box used to stay in
    // CBZ.colliders for the rest of the session, and its heightfield stamp propped
    // upper pieces in mid-air. Restamp surviving rubble and disturb upper chunks.
    evictRecs(drop);
  }

  function retire(b) {
    if (b.mesh.parent) b.mesh.parent.remove(b.mesh);
    b.mesh.geometry.dispose();
  }

  /* ================= 5. GRIT (instanced loose bits) ======================= */
  /* Everything too small or too many to be a rigid body: chips off a wall,
     clods out of a crater, torn plate off a hull. ONE InstancedMesh per shape
     variant, made the first time that shape is thrown (a page that never
     breaks metal never builds the plate pool), each a ring that recycles its
     oldest instance, drawn only up to its high-water mark.

     SHAPES, not cubes. The old chip was a unit box with its corners trimmed,
     and every settled chip was snapped to a 90-degree grid, so a field after a
     shelling was strewn with little square blocks. Now each family is the
     shape the material actually breaks into:
       stone   an irregular rock cut by fracture planes (concrete, brick,
               rock, asphalt): angular, no two faces square to each other
       clod    a lumpy rounded clot of soil (dirt, sand, snow, mud)
       flake   a thin ragged flake (leaves, paint, splinters of bark)
       shard   a glass shard
       plate   torn armour / body plate: a jagged polygon with real
               thickness, curled where it was bent off
       link    a track shoe: the plate, its rubber pad, two pin bushings,
               the guide horn
       wheel   a road wheel: steel disc, rubber tyre band, hub
       hatch   a round hatch lid: the disc, its rim, the hinge, the grab bar
     Pieces fly ballistic, tumble, bounce by their material, and come to rest
     ON the terrain at whatever angle they fell (flat things lie flat), taking
     the colour they were handed (the ground's, the paint's, the wall's).
     A piece handed `burn` seconds glows hot, trails smoke, and the first few
     to land start a small fire (CBZ.blastFire) where they lie. */
  let grit = null;
  let chunkGeos = null;
  // a SOUP from a geometry (S-stride rows, slot 0, white)
  function soupOf(geo) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, t = [];
    for (let i = 0; i < p.count; i += 3) {
      const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
      const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1);
      const cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2);
      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      t.push(ax, ay, az, nx, ny, nz, 0, 0, 1, 1, 1, 0);
      t.push(bx, by, bz, nx, ny, nz, 0, 0, 1, 1, 1, 0);
      t.push(cx, cy, cz, nx, ny, nz, 0, 0, 1, 1, 1, 0);
    }
    return t;
  }
  // a lumpy unit blob: an icosahedron whose vertices are pushed in and out by
  // a hash of their direction (shared corners move together: no cracks)
  function lumpGeo(detail, amp, squash) {
    const g = new THREE.IcosahedronGeometry(0.5, detail);
    const p = g.attributes.position, seed = rng() * 1000;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = Math.round(x * 97) * 7919 + Math.round(y * 97) * 104729 + Math.round(z * 97) * 1299709 + seed;
      const h = Math.abs(Math.sin(k) * 43758.5453) % 1;
      const s = 1 - amp + amp * 2 * h;
      p.setXYZ(i, x * s, y * s * squash, z * s);
    }
    return g;
  }
  function normalise(g) {
    g.computeBoundingSphere();
    const c = g.boundingSphere.center, r = g.boundingSphere.radius || 0.5;
    g.translate(-c.x, -c.y, -c.z);
    g.scale(0.5 / r, 0.5 / r, 0.5 / r);
    g.computeBoundingSphere();
    return g;
  }
  // stone: a lumpy core cut by fracture planes, each cut a flat broken face
  function stoneGeo() {
    let cell = soupOf(lumpGeo(0, 0.22, 0.85));
    const cuts = 3 + ((rng() * 3) | 0);
    for (let i = 0; i < cuts; i++) {
      const a = rng() * 6.283, z = rr(-1, 1), s = Math.sqrt(1 - z * z);
      cell = clipSolid(cell, Math.cos(a) * s, Math.sin(a) * s, z, rr(0.16, 0.36), { r: 1, g: 1, b: 1, slot: 0 });
    }
    const vol = volumeOf(cell);
    const piece = buildPiece({ t: cell, V: vol.V, cx: vol.cx, cy: vol.cy, cz: vol.cz }, [null], 0);
    const g = piece.mesh.geometry; g.clearGroups();
    g.deleteAttribute("color"); g.deleteAttribute("uv");
    return normalise(g);
  }
  // clod: rounded, lumpy, a little flattened — soil does not break square
  function clodGeo() {
    const g = lumpGeo(1, 0.3, 0.7);           // (polyhedra are non-indexed: flat facets)
    g.computeVertexNormals();
    return normalise(g);
  }
  // a ragged outline (star-shaped about its centre) extruded to `thick`,
  // then curled `bend` along its long axis and twisted a little. Vertex
  // colour: the faces 1 (painted), the torn edge `edge` (raw, darker).
  function raggedGeo(nPts, aspect, thick, bend, edge) {
    const pts = [];
    for (let i = 0; i < nPts; i++) {
      const a = (i + rr(-0.3, 0.3)) / nPts * 6.283;
      let r = rr(0.55, 1.0);
      if (rng() < 0.3) r *= rr(0.45, 0.7);              // a tear notch
      pts.push([Math.cos(a) * r * 0.5 * aspect, Math.sin(a) * r * 0.5]);
    }
    const P = [], C = [];
    const h = thick / 2, tw = rr(-0.25, 0.25);
    const Y = (x, z, s) => s * h + bend * x * x + tw * x * z;
    const tri = (a, b, c, col) => { P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let k = 0; k < 3; k++) C.push(col, col, col); };
    for (let i = 0; i < nPts; i++) {
      const p = pts[i], q = pts[(i + 1) % nPts];
      // top and bottom fans from the centre
      tri([0, Y(0, 0, 1), 0], [q[0], Y(q[0], q[1], 1), q[1]], [p[0], Y(p[0], p[1], 1), p[1]], 1);
      tri([0, Y(0, 0, -1), 0], [p[0], Y(p[0], p[1], -1), p[1]], [q[0], Y(q[0], q[1], -1), q[1]], 1);
      // the torn edge
      const pt = [p[0], Y(p[0], p[1], 1), p[1]], qt = [q[0], Y(q[0], q[1], 1), q[1]];
      const pb = [p[0], Y(p[0], p[1], -1), p[1]], qb = [q[0], Y(q[0], q[1], -1), q[1]];
      tri(pt, qt, qb, edge); tri(pt, qb, pb, edge);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3));
    g.computeVertexNormals();
    return normalise(g);
  }
  function plateGeo() { return raggedGeo(9 + ((rng() * 5) | 0), rr(1.0, 1.7), rr(0.035, 0.07), rr(-0.35, 0.35), 0.62); }
  // a board snapped off a frame: long, narrow, splintered at the ends
  function plankGeo() { return raggedGeo(6 + ((rng() * 3) | 0), rr(6, 9), rr(0.12, 0.2), rr(-0.04, 0.04), 0.78); }
  function flakeGeo() { return raggedGeo(7 + ((rng() * 3) | 0), rr(1.0, 1.5), 0.04, rr(-0.2, 0.2), 0.8); }
  // merge non-indexed position/normal/color parts (each part's colour constant)
  function mergeParts(parts) {
    let n = 0;
    const list = parts.map((q) => { const g = q.g.index ? q.g.toNonIndexed() : q.g; if (!g.attributes.normal) g.computeVertexNormals(); n += g.attributes.position.count; return { g, c: q.c }; });
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
    let w = 0;
    for (const q of list) {
      const p = q.g.attributes.position, nn = q.g.attributes.normal;
      for (let i = 0; i < p.count; i++, w++) {
        P[w * 3] = p.getX(i); P[w * 3 + 1] = p.getY(i); P[w * 3 + 2] = p.getZ(i);
        N[w * 3] = nn.getX(i); N[w * 3 + 1] = nn.getY(i); N[w * 3 + 2] = nn.getZ(i);
        C[w * 3] = q.c; C[w * 3 + 1] = q.c; C[w * 3 + 2] = q.c;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setAttribute("color", new THREE.BufferAttribute(C, 3));
    return g;
  }
  // a track shoe, 1 m across (x) before scale: steel shoe, rubber pad, two
  // pin bushings, the centre guide horn
  function linkGeo() {
    const shoe = new THREE.BoxGeometry(0.9, 0.06, 0.26);
    const pad = new THREE.BoxGeometry(0.34, 0.07, 0.2); pad.translate(-0.22, -0.06, 0);
    const pad2 = pad.clone(); pad2.translate(0.44, 0, 0);
    const pinA = new THREE.CylinderGeometry(0.055, 0.055, 0.98, 8); pinA.rotateZ(Math.PI / 2); pinA.translate(0, 0.01, 0.13);
    const pinB = pinA.clone(); pinB.translate(0, 0, -0.26);
    const horn = new THREE.CylinderGeometry(0.03, 0.08, 0.16, 4, 1); horn.rotateY(Math.PI / 4); horn.scale(1, 1, 1.6); horn.translate(0, 0.11, 0);
    const g = mergeParts([{ g: shoe, c: 1 }, { g: pad, c: 0.16 }, { g: pad2, c: 0.16 }, { g: pinA, c: 0.75 }, { g: pinB, c: 0.75 }, { g: horn, c: 0.9 }]);
    g.translate(0, 0.02, 0);
    return g;
  }
  // a road wheel lying flat, 1 m across before scale
  function wheelGeo() {
    const tyre = new THREE.CylinderGeometry(0.5, 0.5, 0.16, 20, 1, true);
    const tyreTop = new THREE.RingGeometry(0.4, 0.5, 20); tyreTop.rotateX(-Math.PI / 2); tyreTop.translate(0, 0.08, 0);
    const tyreBot = tyreTop.clone(); tyreBot.rotateX(Math.PI);
    const disc = new THREE.CylinderGeometry(0.41, 0.41, 0.1, 20);
    const hub = new THREE.CylinderGeometry(0.13, 0.15, 0.2, 10); hub.translate(0, 0.04, 0);
    const bolts = [];
    for (let i = 0; i < 6; i++) { const b = new THREE.CylinderGeometry(0.02, 0.02, 0.24, 5); const a = i / 6 * 6.283; b.translate(Math.cos(a) * 0.2, 0.03, Math.sin(a) * 0.2); bolts.push({ g: b, c: 0.6 }); }
    return mergeParts([{ g: tyre, c: 0.13 }, { g: tyreTop, c: 0.13 }, { g: tyreBot, c: 0.13 }, { g: disc, c: 1 }, { g: hub, c: 0.8 }].concat(bolts));
  }
  // a hatch lid, 1 m across before scale
  function hatchGeo() {
    const lid = new THREE.CylinderGeometry(0.47, 0.5, 0.07, 22);
    const rim = new THREE.TorusGeometry(0.43, 0.025, 4, 22); rim.rotateX(Math.PI / 2); rim.translate(0, 0.04, 0);
    const hinge = new THREE.CylinderGeometry(0.04, 0.04, 0.34, 8); hinge.rotateZ(Math.PI / 2); hinge.translate(0, 0.02, 0.52);
    const lug = new THREE.BoxGeometry(0.3, 0.05, 0.14); lug.translate(0, 0.02, 0.44);
    const bar = new THREE.TorusGeometry(0.1, 0.014, 4, 10, Math.PI); bar.translate(0, 0.04, -0.2);
    return mergeParts([{ g: lid, c: 1 }, { g: rim, c: 0.85 }, { g: hinge, c: 0.7 }, { g: lug, c: 0.9 }, { g: bar, c: 0.6 }]);
  }
  /* glass shard splinters: 6 distinct razor-thin acute glass shapes (daggers,
     jagged wedges, tempered diamond chunks, sharp triangular flakes) with
     brighter frosted vertex colour along the thin cut edges so every tiny
     splinter glints crisply in mid-air and across the pavement. */
  function shardGeoVariant(idx) {
    const shapes = [
      // 0: long acute dagger / lance shard
      [[-0.50, -0.09], [0.06, -0.17], [0.50, 0.02], [0.08, 0.14], [-0.36, 0.08]],
      // 1: sharp triangular splinter
      [[-0.48, -0.18], [0.50, -0.02], [-0.14, 0.24]],
      // 2: jagged asymmetric wedge
      [[-0.44, -0.22], [0.18, -0.26], [0.48, 0.06], [0.12, 0.28], [-0.34, 0.16]],
      // 3: narrow tapered spike
      [[-0.48, -0.06], [0.22, -0.15], [0.50, 0.04], [-0.18, 0.13]],
      // 4: tempered-glass irregular diamond / cubelet
      [[-0.34, -0.22], [0.26, -0.32], [0.40, 0.16], [-0.18, 0.34]],
      // 5: stepped corner glass flake
      [[-0.42, -0.28], [0.44, -0.18], [0.28, 0.08], [0.02, 0.14], [-0.26, 0.34]],
    ];
    const pts = shapes[idx % shapes.length];
    const thick = (idx === 4 ? 0.032 : 0.014);
    const h = thick * 0.5;
    const P = [], C = [];
    const pushTri = (a, b, c, cr, cg, cb) => {
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) C.push(cr, cg, cb);
    };
    // Center of polygon for clean fan triangulation
    let cx = 0, cz = 0;
    for (let i = 0; i < pts.length; i++) { cx += pts[i][0]; cz += pts[i][1]; }
    cx /= pts.length; cz /= pts.length;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      // Top & bottom flat glass faces (slightly cool clear)
      pushTri([cx, h, cz], [q[0], h, q[1]], [p[0], h, p[1]], 0.92, 0.97, 1.0);
      pushTri([cx, -h, cz], [p[0], -h, p[1]], [q[0], -h, q[1]], 0.92, 0.97, 1.0);
      // Bright frosted cut-edge bevels (bright white-jade rim catches light)
      const pt = [p[0], h, p[1]], qt = [q[0], h, q[1]];
      const pb = [p[0], -h, p[1]], qb = [q[0], -h, q[1]];
      pushTri(pt, qt, qb, 1.45, 1.55, 1.52);
      pushTri(pt, qb, pb, 1.45, 1.55, 1.52);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3));
    g.computeVertexNormals();
    return normalise(g);
  }
  let _shardVariantIdx = 0;
  function chipGeo() { return shardGeoVariant(_shardVariantIdx++); }
  /* Tempered automotive / architectural safety-glass cubelets (diced nuggets):
     real side/rear car windows and tempered glass doors explode into compact
     irregular polygonal pebbles & rhomboid dice with gleaming frosted white-jade
     fractured side walls, NOT flat sheet triangles. */
  function cubeGeoVariant(idx) {
    const shapes = [
      [[-0.36, -0.28], [0.30, -0.34], [0.40, 0.22], [-0.24, 0.36]],
      [[-0.34, -0.24], [0.18, -0.36], [0.42, -0.02], [0.22, 0.34], [-0.30, 0.26]],
      [[-0.32, -0.30], [0.36, -0.22], [0.26, 0.34], [-0.38, 0.18]],
      [[-0.28, -0.34], [0.34, -0.28], [0.38, 0.16], [0.06, 0.38], [-0.34, 0.20]],
    ];
    const pts = shapes[idx % shapes.length];
    const h = 0.13 + (idx % 3) * 0.025;     // authentic ~4.5-6 mm tempered safety-glass pebble aspect
    const P = [], C = [];
    const pushTri = (a, b, c, cr, cg, cb) => {
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) C.push(cr, cg, cb);
    };
    let cx = 0, cz = 0;
    for (let i = 0; i < pts.length; i++) { cx += pts[i][0]; cz += pts[i][1]; }
    cx /= pts.length; cz /= pts.length;
    const skew = ((idx & 1) ? 1 : -1) * 0.06;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      pushTri([cx, h, cz], [q[0] + skew, h, q[1]], [p[0] + skew, h, p[1]], 0.98, 1.04, 1.06);
      pushTri([cx, -h, cz], [p[0] - skew, -h, p[1]], [q[0] - skew, -h, q[1]], 0.98, 1.04, 1.06);
      // Bright frosted internal-reflection faces on every cleaved side
      const pt = [p[0] + skew, h, p[1]], qt = [q[0] + skew, h, q[1]];
      const pb = [p[0] - skew, -h, p[1]], qb = [q[0] - skew, -h, q[1]];
      pushTri(pt, qt, qb, 1.50, 1.62, 1.58);
      pushTri(pt, qb, pb, 1.50, 1.62, 1.58);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3));
    g.computeVertexNormals();
    return normalise(g);
  }
  let _cubeVariantIdx = 0;
  function cubeGeo() { return cubeGeoVariant(_cubeVariantIdx++); }
  // instances per variant; parts are big and few, grit small and many
  const PART_K = PHONE ? 0.4 : TABLET ? 0.65 : 1;
  const FAM = {
    //        variants  material  rest = resting half-height / size   e = bounce   size jitter
    stone: { n: 4, mat: "stone", make: stoneGeo, cap: Math.floor(GRIT_CAP * 0.32 / 4), rest: 0.3, e: 0.25, jit: 1, beta: 0.006 },
    clod:  { n: 4, mat: "stone", make: clodGeo, cap: Math.floor(GRIT_CAP * 0.36 / 4), rest: 0.18, e: 0.1, jit: 1, beta: 0.008 },
    flake: { n: 2, mat: "stone", make: flakeGeo, cap: Math.floor(GRIT_CAP * 0.12 / 2), rest: 0.03, e: 0.05, jit: 1, flat: true, drag: 2.6, beta: 0.1 },
    shard: { n: 6, mat: "glass", make: chipGeo, cap: PHONE ? 24 : TABLET ? 72 : 160, rest: 0.012, e: 0.24, jit: 1, flat: true, drag: 0.32, beta: 0.025 },
    cube:  { n: 4, mat: "glass", make: cubeGeo, cap: PHONE ? 28 : TABLET ? 88 : 200, rest: 0.032, e: 0.28, jit: [0.60, 1.38], flat: false, drag: 0.18, beta: 0.014 },
    plank: { n: 2, mat: "stone", make: plankGeo, cap: Math.floor(GRIT_CAP * 0.12 / 2), rest: 0.06, e: 0.2, jit: [0.7, 1.3], flat: true, drag: 0.05, beta: 0.012 },
    plate: { n: 4, mat: "metal", make: plateGeo, cap: Math.max(8, Math.round(36 * PART_K)), rest: 0.05, e: 0.3, jit: [0.55, 1.35], flat: true, drag: 0.03, beta: 0.09 },
    link:  { n: 1, mat: "metal", make: linkGeo, cap: Math.max(16, Math.round(90 * PART_K)), rest: 0.07, e: 0.3, jit: [0.97, 1.03], flat: true },
    wheel: { n: 1, mat: "metal", make: wheelGeo, cap: Math.max(4, Math.round(16 * PART_K)), rest: 0.09, e: 0.35, jit: [0.97, 1.03], flat: true },
    hatch: { n: 1, mat: "metal", make: hatchGeo, cap: Math.max(4, Math.round(10 * PART_K)), rest: 0.05, e: 0.25, jit: [0.97, 1.03], flat: true },
  };
  // what each material breaks into, and how a piece of it is stretched
  function shapeOf(kind) {
    const k = K(kind);
    if (k.glass) return "shard";
    if (k.leaves) return "flake";
    if (k.bend) return "plate";
    if (kind === "dirt" || kind === "sand" || kind === "snow" || kind === "rubber") return "clod";
    return "stone";
  }
  function gritMats() {
    const stone = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    const glass = new THREE.MeshPhongMaterial({
      color: 0xffffff, specular: 0xffffff, shininess: 180,
      vertexColors: true, transparent: true, opacity: 0.34,
      depthWrite: false, side: THREE.DoubleSide,
    });
    applyGlassFresnel(glass, { frBoost: 0.56, skyK: 0.52, specK: 2.2, specPow: 110.0, rimTint: true });
    const metal = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x3a3a3a, shininess: 26, vertexColors: true });
    stone._shared = glass._shared = metal._shared = true;
    return { stone, glass, metal };
  }
  function ensureGrit() {
    if (grit || !CBZ.scene) return grit;
    grit = { variants: [], fam: {}, mats: gritMats(), moving: [], burning: [] };
    return grit;
  }
  function famPool(name) {
    const G0 = ensureGrit(); if (!G0) return null;
    let pool = G0.fam[name];
    if (pool) return pool;
    const F = FAM[name] || FAM.stone;
    pool = [];
    for (let i = 0; i < F.n; i++) {
      const geo = F.make();
      if (!geo.attributes.color) {
        const n = geo.attributes.position.count;
        geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      }
      const mat = G0.mats[F.mat];
      const im = new THREE.InstancedMesh(geo, mat, F.cap);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(F.cap * 3).fill(1), 3);
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;                                   // drawn up to the high-water mark only
      im.frustumCulled = false; im.castShadow = F.mat === "metal"; im.receiveShadow = F.mat !== "glass";
      im.userData.debrisGrit = true; im.name = "debris-" + name;
      // (hidden until its first chip: an empty pool is walked and bound by
      // every frame it is shown in, and the warm set builds all 29 ahead)
      im.visible = false;
      CBZ.scene.add(im);
      const V = { im, fam: name, F, glass: F.mat === "glass", slots: new Array(F.cap).fill(null), next: 0, hi: 0 };
      pool.push(V); G0.variants.push(V);
    }
    G0.fam[name] = pool;
    return pool;
  }
  function jitter(F, size) {
    if (F.jit === 1) return size * (0.45 + rng() * rng() * 2.2);
    return size * rr(F.jit[0], F.jit[1]);
  }
  const HOT = new THREE.Color(1.9, 0.62, 0.16);
  function spawnGrit(x, y, z, o) {
    const n = Math.round(o.count);
    if (!(n > 0)) return 0;
    const kind = o.kind || "concrete", k = K(kind);
    const shape = o.shape && FAM[o.shape] ? o.shape : shapeOf(kind);
    const pool = famPool(shape); if (!pool) return 0;
    const F = FAM[shape];
    const col = new THREE.Color(o.color != null ? o.color : (k.grit != null ? k.grit : 0x888888));
    const dir = o.dir || null, power = o.power || 1, size = o.size || (F.jit === 1 ? (k.glass ? 0.05 : 0.07) : 0.6);
    const stretch = k.grain ? 1.9 : 1;                 // wood comes off as splinters
    let fires = o.fires || 0;
    for (let i = 0; i < n; i++) {
      const V = pool[(rng() * pool.length) | 0];
      // (the oldest; if that one lies before his eyes, one of the next few that does not)
      const len = V.slots.length; let slot = V.next;
      if (V.hi >= len && CBZ.sightCanSee) for (let j = 0; j < 6; j++) { const s = (V.next + j) % len, q = V.slots[s]; if (!q || q.dead || !CBZ.sightCanSee(q.x, q.y, q.z, 0.1)) { slot = s; break; } }
      V.next = (slot + 1) % len;
      if (slot + 1 > V.hi) { V.hi = slot + 1; V.im.count = V.hi; V.im.visible = true; }
      const s = o.exact ? size * rr(0.88, 1.12) : jitter(F, size);
      const tone = F.mat === "metal" ? 0.88 + rng() * 0.2 : 0.78 + rng() * 0.34;
      const pane = o.pane || null;
      let px = x + rr(-0.2, 0.2) * (o.spread || 1);
      let py = y + (k.glass ? rr(-0.16, 0.16) * (o.spread || 1) : 0);
      let pz = z + rr(-0.2, 0.2) * (o.spread || 1);
      let vx, vy, vz;
      if (pane) {
        // Distribute across the ACTUAL broken window pane (width & height) with
        // realistic distance-from-impact glass kinematics: central burst punches
        // forward along the shot, outer pane fragments peel out and cascade down!
        const hu = pane.hu != null ? pane.hu : (pane.u0 + pane.u1) * 0.5;
        const hv = pane.hv != null ? pane.hv : (pane.v0 + pane.v1) * 0.5;
        let u, v;
        if (rng() < 0.32) {
          const rad = Math.sqrt(rng()) * Math.min(pane.w, pane.h) * 0.34;
          const th = rng() * 6.283185;
          u = Math.max(pane.u0, Math.min(pane.u1, hu + Math.cos(th) * rad));
          v = Math.max(pane.v0, Math.min(pane.v1, hv + Math.sin(th) * rad));
        } else {
          u = rr(pane.u0, pane.u1);
          v = rr(pane.v0, pane.v1);
        }
        const nOff = pane.nMid + rr(-0.008, 0.008);
        px = u * pane.ux + v * pane.vx + nOff * pane.nx;
        py = u * pane.uy + v * pane.vy + nOff * pane.ny;
        pz = u * pane.uz + v * pane.vz + nOff * pane.nz;
        const dU = u - hu, dV = v - hv;
        const paneR = Math.max(0.25, Math.max(pane.w, pane.h) * 0.55);
        const dFrac = Math.min(1.4, Math.hypot(dU, dV) / paneR);
        const cone = Math.max(0.16, 1.15 - dFrac * 0.80);
        const baseSp = rr(0.75, 2.45) * power * (o.speed || 1);
        const dl = Math.hypot(dU, dV) || 1;
        const rux = (dU / dl) * pane.ux + (dV / dl) * pane.vx;
        const ruy = (dU / dl) * pane.uy + (dV / dl) * pane.vy;
        const ruz = (dU / dl) * pane.uz + (dV / dl) * pane.vz;
        const radSp = baseSp * cone * rr(0.22, 0.58);
        vx = rux * radSp + rr(-0.35, 0.35);
        vy = ruy * radSp * 0.55 - (1 - cone) * rr(0.25, 1.15) + (o.cascade ? -rr(0.2, 0.8) : rr(-0.15, 0.35));
        vz = ruz * radSp + rr(-0.35, 0.35);
        if (dir) {
          const dk = (o.cascade ? 0.38 : 0.88) * (0.28 + cone * rr(0.65, 1.25));
          vx += dir.x * baseSp * dk; vy += (dir.y || 0) * baseSp * dk; vz += dir.z * baseSp * dk;
        }
      } else {
        const a = rng() * 6.283, up = o.cascade ? rr(-0.35, 0.25) : rr(0.4, 1.0), sp = rr(o.cascade ? 0.5 : 1.2, o.cascade ? 2.2 : 4.5) * power * (k.leaves ? 0.6 : 1) * (o.speed || 1);
        vx = Math.cos(a) * sp * (o.cascade ? 0.55 : 0.7); vz = Math.sin(a) * sp * (o.cascade ? 0.55 : 0.7); vy = up * sp;
        if (dir) { const dk = o.cascade ? 0.45 : 0.9; vx += dir.x * sp * dk; vy += (dir.y || 0) * sp * dk; vz += dir.z * sp * dk; }
      }
      // a caller that already knows how the bit leaves (a shingle torn off
      // into a wind) hands its velocity; a little spread keeps a burst a burst
      if (o.vel) { vx = (o.vel.x || 0) + rr(-0.6, 0.6); vy = (o.vel.y || 0) + rr(-0.4, 0.4); vz = (o.vel.z || 0) + rr(-0.6, 0.6); }
      const spin = F.jit === 1 ? 14 : 9;
      const q = {
        V, slot, x: px, y: py, z: pz,
        vx, vy, vz, s, ax: stretch, ay: 1, az: 1 / Math.sqrt(stretch),
        rx: rng() * 6.283, ry: rng() * 6.283, rz: rng() * 6.283, sx: rr(-spin, spin), sy: rr(-spin, spin), sz: rr(-spin, spin) * 0.5,
        tx: rr(-0.06, 0.06), tz: rr(-0.06, 0.06),
        owner: o.owner || null, t: 0, floor: null, drag: F.drag != null ? F.drag : (k.leaves ? 2.6 : 0.1),
        // how hard a wind / a current grips it (1/m): FLUIDS
        beta: o.beta != null ? o.beta : (F.beta || 0),
        e: F.e, rest: F.rest, flat: !!F.flat,
        r: col.r * tone, g: col.g * tone, b: col.b * tone, burn: 0, burn0: 0, fire: false, smokeT: 0,
      };
      if (o.burn > 0 && rng() < (o.burnFrac == null ? 1 : o.burnFrac)) {
        q.burn = q.burn0 = o.burn * rr(0.6, 1.2);
        if (fires > 0) { q.fire = true; fires--; }
        if (G0burning() < BURN_CAP) grit.burning.push(q);
        else q.burn = 0;
      }
      if (V.slots[slot]) { const old = V.slots[slot]; old.dead = true; }
      V.slots[slot] = q;
      q.mv = true;
      grit.moving.push(q);
      paintChip(q);
      writeChip(q);
    }
    for (const v of pool) v.im.instanceColor.needsUpdate = true;
    return n;
  }
  const BURN_CAP = PHONE ? 10 : 24;
  let gritScanV = 0, gritScanI = 0, gritForced = 0, gritWoken = 0;
  /* What a resting chip lay on changed HERE (rubble revived or hauled off, a
     storey's boxes taken out): every chip at rest in the box is re-read next
     frame, not when the slow round-robin reaches it. */
  const gritBoxes = [];
  function gritDisturb(x0, x1, z0, z1) {
    if (!grit) return;
    if (gritBoxes.length > 64) { gritBoxes.length = 0; gritBoxes.push([-Infinity, Infinity, -Infinity, Infinity]); return; }
    gritBoxes.push([x0 - 0.5, x1 + 0.5, z0 - 0.5, z1 + 0.5]);
  }
  function gritHeld(q) {
    const fl = floorAt(q.x, q.z, q.y + 0.3), h = hfAt(q.x, q.z);
    return q.y - q.s * q.rest - Math.max(fl, h <= q.y + 0.1 ? h : -Infinity) <= 0.25;
  }
  function gritWake(q) { q.floor = null; q.t = 0; q.mv = true; grit.moving.push(q); gritWoken++; }
  function G0burning() { return grit ? grit.burning.length : 0; }
  function paintChip(q) {
    if (q.burn > 0) {
      // fresh off a fire: glowing, cooling to char over the burn
      const f = Math.max(0, q.burn / q.burn0), hot = f * f;
      _c2.setRGB(q.r * 0.3, q.g * 0.3, q.b * 0.3).lerp(HOT, hot);
    } else _c2.setRGB(q.r, q.g, q.b);
    q.V.im.setColorAt(q.slot, _c2);
  }
  const _e = new THREE.Euler(), _s3 = new THREE.Vector3(), _p3 = new THREE.Vector3();
  function writeChip(q) {
    _e.set(q.rx, q.ry, q.rz); _q.setFromEuler(_e);
    _s3.set(q.s * q.ax, q.s * q.ay, q.s * q.az);
    _mm.compose(_p3.set(q.x, q.y, q.z), _q, _s3);
    q.V.im.setMatrixAt(q.slot, _mm);
    q.V.im.instanceMatrix.needsUpdate = true;
  }
  // one rising puff of a burning chip's smoke
  function smokeMote(x, y, z, big) {
    const GP = CBZ.gpuParticles;
    if (GP) GP.emit("smoke", { x: x, y: y + 0.1, z: z, r: 0.1, vy: 1.3, vr: 0.3, life: 2.1, size: big ? 0.3 : 0.16, grow: big ? 1.5 : 0.8, tone: 0.86, op: 0.45, turb: 0.3 });
  }
  function stepGrit(dt) {
    if (!grit) return;
    if (!grit.moving.length && !grit.burning.length && !gritBoxes.length && (stepN & 3) !== 0) return;
    const mv = grit.moving;
    for (let i = mv.length - 1; i >= 0; i--) {
      const q = mv[i];
      if (q.dead) { (q.mv = false, mv.splice(i, 1)); continue; }
      q.t += dt;
      q.vy -= G * dt;
      if (q.drag) { const f = Math.max(0, 1 - q.drag * dt); q.vx *= f; q.vz *= f; if (q.vy < 0) q.vy *= Math.max(0.2, 1 - q.drag * 0.5 * dt); }
      // the wind / the current carries it (FLUIDS), under the same ceiling
      if (q.beta > 0 && media.size) for (const fn of media.values()) {
        if (!sampleMedium(fn, q.x, q.y, q.z)) continue;
        // (out of the water: water does not carry it)
        if (_md.surf != null && isFinite(_md.surf) && q.y > _md.surf) continue;
        const rx = _md.vx - q.vx, ry = _md.vy - q.vy, rz = _md.vz - q.vz;
        const rl = Math.sqrt(rx * rx + ry * ry + rz * rz);
        // beta is its grip on AIR; a denser fluid grips it harder (capped:
        // a chip in a current goes with the current, no faster)
        let k = 1 - Math.exp(-q.beta * Math.min(40, _md.rho / 1.225) * rl * dt);
        if (rl * k > A_MEDIUM * dt) k = A_MEDIUM * dt / rl;
        let dvy = ry * k;
        const ceil = _md.ceil != null && isFinite(_md.ceil) ? _md.ceil : (q.floor != null ? q.floor : 0) + CEIL;
        if (dvy > 0 && q.y > ceil) dvy = 0;
        q.vx += rx * k; q.vy += dvy; q.vz += rz * k;
      }
      { const s2 = q.vx * q.vx + q.vy * q.vy + q.vz * q.vz; if (s2 > V_MAX * V_MAX) { const f = V_MAX / Math.sqrt(s2); q.vx *= f; q.vy *= f; q.vz *= f; } if (q.vy > V_UP) q.vy = V_UP; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      q.rx += q.sx * dt; q.ry += q.sy * dt; q.rz += q.sz * dt;
      if (q.floor == null || (q.t % 0.25) < dt) {
        q.floor = floorAt(q.x, q.z, q.y + 0.5);
        const h = hfAt(q.x, q.z); if (h > q.floor && h < q.y + 0.4) q.floor = h;
      }
      let rest = q.floor + q.s * q.rest;
      if (q.y <= rest) {
        // the floor was read up to a quarter second ago, somewhere else: read
        // it again here before landing on it (a chip sliding off a roof edge
        // used to come to rest in the air beside the building)
        q.floor = floorAt(q.x, q.z, q.y + 0.5);
        const h2 = hfAt(q.x, q.z); if (h2 > q.floor && h2 < q.y + 0.4) q.floor = h2;
        rest = q.floor + q.s * q.rest;
      }
      if (q.y <= rest) {
        q.y = rest;
        if (q.fire && CBZ.blastFire) { q.fire = false; try { CBZ.blastFire(q.x, q.floor + 0.05, q.z, 8 + rng() * 14, 0.3 + q.s * 0.4); } catch (e) {} }
        if (q.vy < -1.2) {
          // a bounce: what it keeps depends on what it is; a tumble goes on
          q.vy = -q.vy * q.e; q.vx *= 0.55; q.vz *= 0.55; q.sx *= 0.6; q.sy *= 0.6; q.sz *= 0.6;
        } else {
          // at rest where it fell — a flat thing lies flat, a lump at its own
          // angle. An instance that never moves again costs nothing.
          q.vx = q.vy = q.vz = 0;
          if (q.flat) { q.rx = q.tx; q.rz = q.tz; }
          writeChip(q); (q.mv = false, mv.splice(i, 1)); continue;
        }
      }
      /* It used to stop being stepped after six seconds wherever it was: a
         chip still in the air (thrown high, or carried) froze there for the
         rest of the match. Nothing stops mid-air now; it falls until it
         lands. Past a minute aloft (a fluid that never lets go) it is put
         down where it is. */
      if (q.t > 60) { q.y = rest; q.vx = q.vy = q.vz = 0; gritForced++; writeChip(q); (q.mv = false, mv.splice(i, 1)); continue; }
      writeChip(q);
    }
    // A CHIP AT REST IS HELD BY SOMETHING: one lying on a roof whose
    // building has since gone (or on rubble since hauled off) falls again.
    // A slice of the pools is re-read each frame.
    {
      const V = grit.variants;
      if ((stepN & 3) === 0 && V.length) {
        let n = PHONE ? 12 : 32;
        while (n-- > 0) {
          if (gritScanV >= V.length) gritScanV = 0;
          const v = V[gritScanV];
          if (gritScanI >= v.slots.length) { gritScanI = 0; gritScanV++; continue; }
          const q = v.slots[gritScanI++];
          if (!q || q.dead || q.mv) continue;
          if (!gritHeld(q)) gritWake(q);
        }
      }
      while (gritBoxes.length) {
        const B = gritBoxes.pop();
        for (const v2 of V) for (const q of v2.slots) {
          if (!q || q.dead || q.mv || q.x < B[0] || q.x > B[1] || q.z < B[2] || q.z > B[3]) continue;
          if (!gritHeld(q)) gritWake(q);
        }
      }
    }
    const bn = grit.burning;
    if (bn.length) {
      const touched = new Set();
      for (let i = bn.length - 1; i >= 0; i--) {
        const q = bn[i];
        if (q.dead) { bn.splice(i, 1); continue; }
        q.burn -= dt;
        q.smokeT -= dt;
        if (q.smokeT <= 0) { q.smokeT = 0.16 + rng() * 0.12; smokeMote(q.x, q.y, q.z, q.s > 0.4); }
        if (q.burn <= 0) { q.burn = 0; bn.splice(i, 1); }
        paintChip(q); touched.add(q.V);
      }
      for (const v of touched) v.im.instanceColor.needsUpdate = true;
    }
  }
  /* WRECKAGE — what a hull sheds when it is holed or killed: torn plate in
     its own paint, track shoes and road wheels off a tracked hull, a hatch
     lid, the pieces of a knocked-out hull burning. Sparks and the hull's own
     fire belong to the caller; this is the metal.
       o.color   paint (hex)         o.dir {x,y,z}   o.power
       o.plates  o.links  o.wheels  o.hatches       counts
       o.plateSize  (m, default 0.6) o.linkSize (shoe width) o.wheelSize (diameter)
       o.trackColor  o.burn (s)  o.burnFrac  o.fires (ground fires)  o.owner */
  function wreckage(x, y, z, o) {
    o = o || {};
    const dir = o.dir ? new THREE.Vector3(o.dir.x || 0, o.dir.y || 0, o.dir.z || 0) : null;
    if (dir && dir.lengthSq() > 1e-6) dir.normalize();
    const power = o.power == null ? 1 : o.power, col = o.color != null ? o.color : 0x5b6148;
    const base = { kind: "metal", dir, power, owner: o.owner, spread: o.spread || 1, burn: o.burn || 0, burnFrac: o.burnFrac };
    let fires = o.fires || 0, n = 0;
    const throwSet = (shape, count, size, color, speed) => {
      if (!(count > 0)) return;
      const f = Math.min(fires, count); fires -= f;
      n += spawnGrit(x, y, z, Object.assign({}, base, { shape, count, size, color, speed, fires: f }));
    };
    throwSet("plate", o.plates, o.plateSize || 0.6, col, 1);
    throwSet("hatch", o.hatches, o.hatchSize || 0.8, col, 0.8);
    throwSet("link", o.links, o.linkSize || 0.6, o.trackColor != null ? o.trackColor : 0x3a3936, 0.9);
    throwSet("wheel", o.wheels, o.wheelSize || 0.64, col, 0.7);
    if (o.dust !== false) dust(x, y, z, { color: o.dustColor != null ? o.dustColor : 0x4a443c, power: Math.min(2, power * 0.6), radius: o.radius || 1.2, dir });
    return n;
  }

  /* ================= DUST =================================================
     Pulverised material off whatever broke, in its own colour, drawn by the
     game's one particle engine (systems/gpufx.js): lit, billowing puffs that
     roll, thin into wisps and drift off on the wind. */
  /* (o.jet: the powder out of a bullet's hole. It leaves along o.dir at metres a second and the air stops it within half
     a metre; loose ground throws more of it, higher, and it falls back) */
  const _jt = { x: 0, y: 0, z: 0, n: 1, r: 0.012, vx: 0, vy: 0, vz: 0, vr: 0, life: 0.6, size: 0.025, grow: 0.2, color: 0, op: 0.55, drag: 6, buoy: 0.1, turb: 0.5, fin: 0.02 };
  function dust(x, y, z, o) {
    const GP = CBZ.gpuParticles; if (!GP) return;
    o = o || {};
    const k = K(o.kind);
    const P = Math.max(0.15, Math.min(3, o.power == null ? 1 : o.power)), sP = Math.sqrt(P);
    if (o.jet) {
      const loose = o.kind === "dirt" || o.kind === "sand" || o.kind === "snow", v = (loose ? 6 : 4.6) * sP, d = o.dir;
      _jt.x = x; _jt.y = y; _jt.z = z; _jt.n = PHONE ? 3 : 5;
      _jt.vx = d ? d.x * v : 0; _jt.vy = d ? d.y * v : v; _jt.vz = d ? d.z * v : 0; _jt.vr = v * 0.3;
      _jt.life = loose ? 0.95 : 0.7; _jt.grow = (loose ? 0.3 : 0.2) * (0.6 + 0.6 * P); _jt.buoy = loose ? -2.4 : 0.15;
      _jt.color = o.color != null ? o.color : (k.dust != null ? k.dust : 0xa09a90);
      GP.emit("dust", _jt);
      return;
    }
    const R = o.radius || 0.8, life = o.life > 0 ? o.life : 1, d = o.dir;
    GP.emit("dust", {
      x: x, y: y + R * 0.2, z: z, n: Math.round((PHONE ? 2.5 : TABLET ? 3.5 : 5) * P * (o.scale || 1)) + 1, r: R * 0.7, rUp: 0.5,
      vx: d ? d.x * 1.6 * sP : 0, vy: 0.7 * sP, vz: d ? d.z * 1.6 * sP : 0, vr: 1.5 * sP,
      life: 2.9 * (0.7 + P * 0.3) * life, size: 0.45 * R, grow: 1.7 * R * (0.6 + P * 0.4) * (o.grow > 0 ? o.grow : 1),
      color: o.color != null ? o.color : (k.dust != null ? k.dust : 0xa09a90), op: 0.42, buoy: 0.12,
    });
  }

  /* ================= GLASS GLINTS (sparkling micro-crystals) ==============
     Tiny 2-14 mm glass slivers and crystal flecks thrown by every shatter:
     sharp diamond-star glints that twinkle rapidly as they tumble in sunlight
     and then settle on the pavement, where view-angle scintillation makes
     broken glass on concrete catch the light as you walk past. 1 draw call. */
  let glintSys = null;
  function ensureGlints() {
    if (glintSys || !CBZ.scene) return glintSys;
    const n = GLINT_CAP;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const size = new Float32Array(n), alpha = new Float32Array(n), rot = new Float32Array(n);
    const norm = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aRot", new THREE.BufferAttribute(rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aNorm", new THREE.BufferAttribute(norm, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uLight: { value: 1 } },
      vertexShader: [
        "attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aRot; attribute vec3 aNorm;",
        "uniform float uScale; varying vec3 vC; varying float vA; varying float vRot;",
        "void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  float distFade = clamp(1.0 - (-mv.z - 55.0) / 55.0, 0.0, 1.0);",
        "  float sparkle = 1.0;",
        "  if (dot(aNorm, aNorm) > 0.2) {",
        "    vec3 vd = normalize(cameraPosition - position);",
        "    float align = abs(dot(vd, aNorm));",
        "    sparkle = 0.22 + 1.35 * pow(align, 18.0);",
        "  }",
        "  vC = aColor; vA = aAlpha * sparkle * distFade; vRot = aRot;",
        "  gl_PointSize = clamp(aSize * uScale / max(0.35, -mv.z), 1.5, 22.0);",
        "  gl_Position = projectionMatrix * mv; }",
      ].join("\n"),
      fragmentShader: [
        "uniform float uLight; varying vec3 vC; varying float vA; varying float vRot;",
        "void main(){",
        "  vec2 d = gl_PointCoord - 0.5;",
        "  float c = cos(vRot), s = sin(vRot);",
        "  vec2 p = vec2(d.x * c - d.y * s, d.x * s + d.y * c);",
        "  // crisp faceted crystal diamond + sharp 4-point specular glint cross",
        "  float diam = 1.0 - smoothstep(0.08, 0.34, abs(p.x) * 1.4 + abs(p.y) * 1.9);",
        "  float crossA = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 5.2);",
        "  float crossB = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 5.2);",
        "  float star = clamp(diam * 0.95 + (crossA + crossB) * 0.72, 0.0, 1.0);",
        "  float a = vA * star;",
        "  if (a < 0.02) discard;",
        "  gl_FragColor = vec4(vC * (0.65 + 0.55 * uLight), a); }",
      ].join("\n"),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    if (CBZ.smokeAir) CBZ.smokeAir.own(mat);
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false; pts.renderOrder = 3; pts.userData.debrisDust = true; pts.name = "debris-glass-glints";
    pts.visible = false;             // (shown by its first glint: see famPool)
    CBZ.scene.add(pts);
    glintSys = { pts, g, pos, col, size, alpha, rot, norm, n, next: 0, motes: new Array(n).fill(null) };
    return glintSys;
  }
  function spawnGlints(x, y, z, o) {
    o = o || {};
    const S0 = ensureGlints(); if (!S0) return 0; S0.pts.visible = true;
    const count = Math.min(PHONE ? 16 : TABLET ? 28 : 48, Math.round(o.count != null ? o.count : 24));
    if (!(count > 0)) return 0;
    const col = new THREE.Color(o.color != null ? o.color : 0xeafaff);
    const power = Math.max(0.25, Math.min(2.6, o.power == null ? 1 : o.power));
    const spread = o.spread != null ? o.spread : 0.4;
    const dir = o.dir || null;
    const pane = o.pane || null;
    for (let i = 0; i < count; i++) {
      const idx = S0.next; S0.next = (S0.next + 1) % S0.n;
      const a = rng() * 6.283185;
      const sp = rr(0.9, 4.4) * power * (o.speed || 1);
      // 20% gentle back-spall toward the strike side, 80% forward/radial cone
      const back = dir && rng() < 0.22 ? -0.45 : 1.0;
      let vx = Math.cos(a) * sp * 0.60, vz = Math.sin(a) * sp * 0.60, vy = rr(-0.35, 0.75) * sp * 0.50;
      if (dir) { vx += dir.x * sp * 0.80 * back; vy += (dir.y || 0) * sp * 0.45 * back; vz += dir.z * sp * 0.80 * back; }
      let gx = x + rr(-spread, spread), gy = y + rr(-spread * 0.7, spread * 0.7), gz = z + rr(-spread, spread);
      if (pane) {
        const u = rr(pane.u0, pane.u1), v = rr(pane.v0, pane.v1);
        gx = u * pane.ux + v * pane.vx + pane.nMid * pane.nx;
        gy = u * pane.uy + v * pane.vy + pane.nMid * pane.ny;
        gz = u * pane.uz + v * pane.vz + pane.nMid * pane.nz;
      }
      const tone = 0.86 + rng() * 0.24;
      S0.motes[idx] = {
        x: gx, y: gy, z: gz,
        vx, vy, vz, t: 0, life: rr(10.0, 18.0), settled: false, floor: null,
        phase: rng() * 6.283, spin: rr(14, 34), rot: rng() * 6.283,
        size: rr(0.022, 0.068), a0: rr(0.68, 0.98),
        r: Math.min(1.2, col.r * tone), g: Math.min(1.2, col.g * tone), b: Math.min(1.2, col.b * tone),
        owner: o.owner || null,
      };
      // While airborne, zero normal disables view-only sparkle so spin-flash drives twinkle
      S0.norm[idx * 3] = 0; S0.norm[idx * 3 + 1] = 0; S0.norm[idx * 3 + 2] = 0;
    }
    S0.g.attributes.aNorm.needsUpdate = true;
    return count;
  }
  function stepGlints(dt) {
    if (!glintSys) return;
    const S0 = glintSys;
    if (!S0.pts.visible) return;
    const cam = CBZ.camera, r = CBZ.renderer;
    if (cam && cam.isPerspectiveCamera) {
      let h = 800;
      try { h = r && r.domElement ? r.domElement.height : (window.innerHeight || 800); } catch (e) {}
      if (S0._scaleH !== h || S0._scaleFov !== cam.fov) {
        S0._scaleH = h; S0._scaleFov = cam.fov;
        S0.pts.material.uniforms.uScale.value = h / (2 * Math.tan((cam.fov * Math.PI / 180) / 2));
      }
    }
    S0.pts.material.uniforms.uLight.value = _glassLight.value;
    let maxIdx = -1, maxNormIdx = -1, alive = 0;
    for (let i = 0; i < S0.n; i++) {
      const m = S0.motes[i];
      if (!m) continue;
      m.t += dt;
      if (m.t >= m.life) {
        S0.motes[i] = null; S0.pos[i * 3 + 1] = -9999; S0.alpha[i] = 0; if (i > maxIdx) maxIdx = i; continue;
      }
      alive++;
      if (!m.settled) {
        m.vy -= G * dt;
        const f = Math.max(0, 1 - 0.55 * dt);
        m.vx *= f; m.vz *= f;
        if (m.vy < 0) m.vy *= Math.max(0.25, 1 - 0.42 * dt);
        m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
        m.phase += m.spin * dt;
        m.rot += m.spin * 0.35 * dt;
        if (m.floor == null || (m.t % 0.22) < dt) m.floor = floorAt(m.x, m.z, m.y + 0.4);
        const restY = m.floor + 0.012;
        if (m.y <= restY) {
          m.floor = floorAt(m.x, m.z, m.y + 0.4);
          const rest2 = m.floor + 0.012;
          if (m.y <= rest2) {
            m.y = rest2;
            if (m.vy < -1.4) {
              m.vy = -m.vy * 0.25; m.vx *= 0.5; m.vz *= 0.5; m.spin *= 0.7;
            } else {
              m.settled = true; m.vx = m.vy = m.vz = 0;
              // Random upward-tilted micro-facet normal for view-angle sidewalk glitter
              const na = rng() * 6.283, nt = rr(0.15, 0.72);
              S0.norm[i * 3] = Math.cos(na) * Math.sin(nt);
              S0.norm[i * 3 + 1] = Math.cos(nt);
              S0.norm[i * 3 + 2] = Math.sin(na) * Math.sin(nt);
              if (i > maxNormIdx) maxNormIdx = i;
            }
          }
        }
        const tw = 0.25 + 0.85 * Math.pow(Math.abs(Math.sin(m.phase)), 4.0);
        S0.pos[i * 3] = m.x; S0.pos[i * 3 + 1] = m.y; S0.pos[i * 3 + 2] = m.z;
        S0.col[i * 3] = m.r; S0.col[i * 3 + 1] = m.g; S0.col[i * 3 + 2] = m.b;
        S0.size[i] = m.size * (0.7 + 0.65 * tw);
        S0.alpha[i] = m.a0 * tw;
        S0.rot[i] = m.rot;
        if (i > maxIdx) maxIdx = i;
      } else {
        // Settled on pavement: gentle fade near end of life; shader handles view sparkle
        const fade = m.t > m.life - 2.5 ? Math.max(0, (m.life - m.t) / 2.5) : 1.0;
        const aNow = m.a0 * 0.65 * fade;
        if (Math.abs(S0.alpha[i] - aNow) > 0.01) { S0.alpha[i] = aNow; if (i > maxIdx) maxIdx = i; }
      }
    }
    if (maxIdx >= 0) {
      const cnt = maxIdx + 1, a = S0.g.attributes;
      if (a.position.clearUpdateRanges) {
        a.position.clearUpdateRanges(); a.position.addUpdateRange(0, cnt * 3);
        a.aColor.clearUpdateRanges(); a.aColor.addUpdateRange(0, cnt * 3);
        a.aSize.clearUpdateRanges(); a.aSize.addUpdateRange(0, cnt);
        a.aAlpha.clearUpdateRanges(); a.aAlpha.addUpdateRange(0, cnt);
        a.aRot.clearUpdateRanges(); a.aRot.addUpdateRange(0, cnt);
      }
      a.position.needsUpdate = true; a.aColor.needsUpdate = true;
      a.aSize.needsUpdate = true; a.aAlpha.needsUpdate = true;
      a.aRot.needsUpdate = true;
    }
    if (maxNormIdx >= 0) {
      const an = S0.g.attributes.aNorm;
      if (an.clearUpdateRanges) { an.clearUpdateRanges(); an.addUpdateRange(0, (maxNormIdx + 1) * 3); }
      an.needsUpdate = true;
    }
    if (!alive) S0.pts.visible = false;
  }
  // Brief subtle pulverized-glass impact mist (NOT a big flour-bomb smoke cloud)
  function glassMist(x, y, z, power, dirV) {
    const GP = CBZ.gpuParticles; if (!GP) return;
    const P = Math.max(0.3, Math.min(1.6, power || 1));
    GP.emit("dust", { x: x, y: y, z: z, n: PHONE ? 1 : 2, r: 0.08, vx: dirV ? dirV.x * 0.6 * P : 0, vz: dirV ? dirV.z * 0.6 * P : 0, vr: 0.5 * P,
      life: 0.4, size: 0.1, grow: 0.3, color: 0xe6f5fa, op: 0.14, turb: 0.1 });
  }

  /* ONE STEP LATER (o.later). A pane somebody shoots was all of it in the step of the
     shot: the cuts, twenty bodies, a hundred splinters, the glints, the mist and what
     stays in the frame, 11 to 14 ms (phone profile, 2026-12-22). The pieces stand where
     the pane stood at once; the small stuff between them follows in the next step. */
  const laterQ = []; let stepN = 0;          // (stepN: this module's steps so far; what was asked for in this one waits for the next)
  function later(fn) { laterQ.push({ n: stepN, fn: fn }); }
  function runLater() {
    // Teeth and secondary spray can arrive in bursts. Bound just these
    // callbacks, never the opening, collision removal or primary shards.
    const stop = PHONE ? performance.now() + 1.5 : Infinity;
    while (laterQ.length && laterQ[0].n < stepN - 1) {
      const q = laterQ.shift();
      try { q.fn(); } catch (e) { if (CBZ.debris && CBZ.debris._debug) console.warn("[debris] later", e); }
      if (PHONE && performance.now() >= stop && (!laterQ.length || stepN - laterQ[0].n < 5)) break;
    }
  }
  /* THE FIRST PANE, BROKEN BEHIND THE LOADING CARD (config.js CBZ.beforePlay): three
     panes nobody sees, cut and built and thrown away, so the first shot does not pay for
     the code being read. The seeded stream is put back where it was. */
  if (CBZ.beforePlay) CBZ.beforePlay(function () {
    const keep = _rs, mat = new THREE.MeshStandardMaterial({ color: 0xbfd8e2, transparent: true, opacity: 0.4 }), mats = [mat, mat], cap = { r: 1, g: 1, b: 1, slot: 1, jitter: 0.2 };
    try {
      for (const st of ["plate", "tempered", "plate"]) {
        const t = []; boxTris({ minX: 0, maxX: 1.5, minY: 0.8, maxY: 2.2, minZ: 0, maxZ: 0.0065 }, 0, t);
        const P = paneBasis(t); flattenGlassPane(t, P, 0.0065);
        for (const c of fractureComponent(t, "glass", 18, { x: 0.6, y: 1.4, z: 0 }, { glassStyle: st }, cap) || []) { trimGlassCell(c, P, 0.18); const q = buildPiece(c, mats, -1); if (q) q.mesh.geometry.dispose(); }
      }
    } finally { _rs = keep; mat.dispose(); }
  });

  /* ================= SHATTER ============================================== */
  function sourceColor(mat, t, from, to) {
    // average paint of the source faces (material colour x vertex colour)
    matColor(mat, _c);
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = from; i < to; i += S * 3) { r += t[i + 8]; g += t[i + 9]; b += t[i + 10]; n++; }
    if (n && mat && mat.vertexColors) { _c.r *= r / n; _c.g *= g / n; _c.b *= b / n; }
    return _c;
  }
  /* PIECES ARE MADE WHERE THEY CAN BE SEEN AND WHERE THEY CAN LIVE.
     A break is a real fracture of the source into rigid pieces: 3.8 ms for one
     window pane on the phone profile (the clipper, a geometry and a hull a
     piece). Two things made most of that work for nothing when a blast broke
     many things at once:
       - nobody could see it. A bomb from 320 m, a shell across the district:
         a glass shard is 10-20 cm, under one pixel past ~100 m on a phone;
       - it could not live. A phone holds LIVE_CAP = 36 pieces. A blast broke
         8 panes and 6 props in its frame, ~140 pieces, and each new source's
         makeRoom threw away the pieces made a moment before, still in the
         air (retire: no rubble either). The last sources won, by array order.
     So a caller whose pieces are a DRESSING on a break that happens anyway
     (the pane is gone, the lamp is down) says `optional`, and the pieces are
     made only when a piece of this kind would cover a pixel from the camera
     (real FOV and buffer height: a scope sees further), and when there is
     room for them without throwing away pieces younger than YOUNG_S that are
     still flying. Refused, the source is still taken (hidden, cut from its
     shell) exactly as if it had broken, and a near one throws its grit.
     First come keeps: callers order their breaks nearest the camera first.
     A settle, a snapped stump, a wall carve never say optional: unchanged.
     CONFIG.DEBRIS_WORTH = false makes every piece as before.
     CBZ.debris.worth counts {made, unseen, full}. */
  if (CBZ.CONFIG && CBZ.CONFIG.DEBRIS_WORTH == null) CBZ.CONFIG.DEBRIS_WORTH = true;
  const YOUNG_S = 1.2, WORTH_PX = 1.0, WORTH_ROOM = 3;
  const worthStat = { made: 0, unseen: 0, full: 0 };
  const _wsrc = new THREE.Vector3();
  /* would a piece `size` metres across at (x, y, z) cover WORTH_PX pixels?
     (no camera, no canvas: a node check or a dedicated server: yes) */
  function seen(x, y, z, size) {
    const cam = CBZ.camera;
    if (!cam || !cam.position || !(cam.fov > 0)) return true;
    const dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const el = CBZ.renderer && CBZ.renderer.domElement;
    const H = (el && el.height) || (typeof window !== "undefined" && window.innerHeight) || 720;
    const span = 2 * Math.max(0.5, d) * Math.tan(cam.fov * Math.PI / 360) / (cam.zoom > 0 ? cam.zoom : 1);
    return size * H / span >= WORTH_PX;
  }
  // room for `need` new pieces without retiring one that is young and flying
  function roomFor(need) {
    let free = LIVE_CAP - live.length;
    if (free >= need) return true;
    for (let i = 0; i < live.length && free < need; i++) { const b = live[i]; if (b.contact || b.t > YOUNG_S) free++; }
    return free >= need;
  }
  function sourceAt(source, out) {
    if (source.box) { const b = source.box; return out.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2); }
    if (source.isObject3D) { source.updateWorldMatrix(true, false); return out.setFromMatrixPosition(source.matrixWorld); }
    if (source.matrixWorld) return out.setFromMatrixPosition(source.matrixWorld);
    return null;
  }
  // "" when the pieces are worth making, else why not
  function notWorth(source, o) {
    const p = sourceAt(source, _wsrc);
    if (!p || !isFinite(p.x + p.y + p.z)) return "";
    const k = K(o.kind || "concrete");
    if (!seen(p.x, p.y, p.z, o.seeSize > 0 ? o.seeSize : k.size)) return "unseen";
    if (!roomFor(Math.min(WORTH_ROOM, o.maxPieces || WORTH_ROOM))) return "full";
    return "";
  }
  // the source leaves the world as it does when its pieces take its place
  function takeSource(source, o) {
    if (!source.isObject3D || o.hide === false) return;
    source.visible = false;
    source.userData.debrisTaken = true;     // its pieces draw it now (the island's torn-wall pass leaves it hidden)
    /* A PART OF A MERGED SHELL LEAVES IT. A building drawn as one merged
       mesh (world/disaster_arena.js bakeShell) keeps its originals hidden
       as records; each carries userData.shellCut, which folds its own
       triangles out of the merged copy. Without it the part flew off as a
       body AND stayed drawn where it stood. */
    source.traverse(function (m) {
      const cut = m.userData && m.userData.shellCut;
      if (typeof cut === "function") { try { cut(); } catch (e) {} }
    });
  }
  function shatter(source, o) {
    o = o || {};
    const out = { pieces: 0, grit: 0, bodies: [], live: [] };
    if (!source || !CBZ.scene) return out;
    if (o.optional && !o.settle && (!CBZ.CONFIG || CBZ.CONFIG.DEBRIS_WORTH !== false)) {
      let why = "";
      try { why = notWorth(source, o); } catch (e) { why = ""; }
      if (why) {
        worthStat[why]++;
        out.skipped = why;
        try {
          takeSource(source, o);
          // near enough to see but no room: the break still throws its grit
          if (why === "full" && o.grit !== false) {
            const k = o.kind || "concrete";
            out.grit = chips(_wsrc.x, _wsrc.y, _wsrc.z, { kind: k, count: K(k).glass ? 10 : 6, power: o.power, dir: o.dir, owner: o.owner, dust: o.dust }) || 0;
          }
        } catch (e) {}
        return out;
      }
      worthStat.made++;
    }
    try {
      const mats = [];
      const slotMap = new Map();
      const slotOf = (m) => { let s = slotMap.get(m); if (s == null) { s = mats.length; mats.push(m); slotMap.set(m, s); } return s; };
      const comps = [];               // {t, kind, mat}
      const pushComps = (tris, obj, mat, convex) => {
        // drop any triangle carrying a non-finite value (a degenerate source
        // must never poison a piece or the merged rubble)
        for (let i = 0; i < tris.length; i += 3 * S) {
          let ok = true;
          for (let k = 0; k < 3 * S && ok; k++) if (!isFinite(tris[i + k])) ok = false;
          if (!ok) { tris.splice(i, 3 * S); i -= 3 * S; }
        }
        if (!tris.length) return;
        fixNormals(tris);
        const parts = (convex || o.whole === "one" || o.whole === "all") ? [tris] : components(tris);
        for (const p of parts) comps.push({ t: p, kind: o.kind || kindOf(mat, obj), mat, obj });
      };
      if (source.isObject3D) {
        source.updateWorldMatrix(true, true);
        // whole "all": every mesh of the object is ONE rigid body (a sign is
        // its board AND its stick; they fall together, not as two pieces)
        const all = o.whole === "all" ? [] : null;
        let allMat = null;
        source.traverse((obj) => {
          if (!obj.isMesh || obj.isInstancedMesh || obj.userData.debrisPiece) return;
          // skip anything the viewer can't see (hidden sub-parts, LOD twins)
          for (let a = obj; a && a !== source.parent; a = a.parent) if (a.visible === false && a !== source) return;
          if (!obj.geometry || !obj.geometry.attributes.position) return;
          const mat = obj.material;
          const tris = all || [];
          meshTris(obj.geometry, obj.matrixWorld, mat, slotOf, tris);
          if (all) { if (!allMat) allMat = Array.isArray(mat) ? mat[0] : mat; return; }
          pushComps(tris, obj, Array.isArray(mat) ? mat[0] : mat, CONVEX_TYPES.test(obj.geometry.type));
        });
        if (all && all.length) pushComps(all, source, allMat, false);
      } else if (source.box) {
        const tris = [];
        const wear = skinOf(source.material);
        const tile = source.tile || tileOf(wear);
        boxTris(source.box, slotOf(wear), tris, tile);
        // (the kind is read off the source: a flat skin carries it)
        pushComps(tris, null, source.material, true);
      } else if (source.geometry) {
        const tris = [];
        meshTris(source.geometry, source.matrixWorld || _m4.identity(), source.material, slotOf, tris);
        pushComps(tris, null, Array.isArray(source.material) ? source.material[0] : source.material, CONVEX_TYPES.test(source.geometry.type));
      }
      if (!comps.length) return out;
      const coreSlot = -1;                        // virtual slot: the inside (never collides with pushed slots)
      const power = Math.max(0.2, Math.min(3, o.power == null ? 1 : o.power));
      // (a settle never joins the live sim, so it neither spends the live cap
      // nor is held to the per-call burst: every part it hands over is baked)
      let budget = o.settle ? 256 : Math.min(o.maxPieces || PER_CALL_CAP, PER_CALL_CAP);
      // live cap: make room by freezing the oldest pieces (resting ones first)
      const room = LIVE_CAP - live.length;
      if (!o.settle && room < budget) makeRoom(budget - room);
      // volume per component decides who gets the budget
      const gStyleReq = o.glassStyle || "plate";
      const glassMaxThick = gStyleReq === "tempered" ? 0.0045 : (gStyleReq === "laminated" ? 0.0055 : 0.0065);
      for (const c of comps) {
        if (c.kind === "glass" && c.t && c.t.length >= 9) {
          c.pane = paneBasis(c.t);
          flattenGlassPane(c.t, c.pane, glassMaxThick);
        }
        const b = soupBounds(c.t); c.b = b;
        c.ext = [b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ];
        c.V = volumeOf(c.t).V;
        if (c.V < 1e-6) c.V = c.ext[0] * c.ext[1] * c.ext[2];
        // Thin glass panes (4-16 mm) MUST fracture; only truly zero-thickness meshes are flat
        const minE = Math.min(c.ext[0], c.ext[1], c.ext[2]);
        c.flat = c.kind === "glass" ? (minE < 1e-4) : (minE < 0.004);
      }
      comps.sort((a, b) => b.V - a.V);
      const totalV = comps.reduce((s, c) => s + c.V, 0) || 1;
      const fin = (v) => v && isFinite(v.x) && isFinite(v.y == null ? 0 : v.y) && isFinite(v.z);
      const at = fin(o.at) ? o.at : null;
      const dir = fin(o.dir) ? _tmp.set(o.dir.x || 0, o.dir.y || 0, o.dir.z || 0) : null;
      const dirV = dir && dir.lengthSq() > 1e-6 ? dir.clone().normalize() : null;
      let gritBudget = 0, dustDone = 0;
      const cells = [];
      for (let ci = 0; ci < comps.length; ci++) {
        const c = comps[ci];
        const k = K(c.kind);
        const slot0 = c.t[S - 1];
        const mat = mats[slot0];
        const pc = sourceColor(mat, c.t, 0, c.t.length);
        const cr = k.core != null ? _c2.set(k.core) : _c2.copy(pc);
        // Glass shards wear dedicated Fresnel + sun-glint face material and
        // bright frosted ice-jade cut-edge material on every fracture face.
        let capSlot = coreSlot;
        if (k.glass) {
          const faceSlot = slotOf(glassFaceMat(mat));
          capSlot = slotOf(glassEdgeMat(mat));
          for (let ti = S - 1; ti < c.t.length; ti += S) c.t[ti] = faceSlot;
        }
        // the broken face is the wall's inside: the kind's core mixed into
        // the paint and, for masonry, darkened (mortar, damp, shadowed voids)
        const cs = k.coreShade || 1;
        const cap = {
          r: k.glass ? 0.96 : (pc.r + (cr.r - pc.r) * k.coreMix) * cs,
          g: k.glass ? 1.00 : (pc.g + (cr.g - pc.g) * k.coreMix) * cs,
          b: k.glass ? 0.99 : (pc.b + (cr.b - pc.b) * k.coreMix) * cs,
          slot: capSlot, jitter: k.glass ? 0.24 : 0.16,
        };
        c.cap = cap; c.gritCol = k.glass
          ? new THREE.Color(0xe6f8fc).lerp(pc, 0.35)
          : new THREE.Color(k.grit != null ? k.grit : 0x888888).lerp(new THREE.Color(cap.r, cap.g, cap.b), 0.5);
        const size = (o.size || k.size) * Math.pow(power, -0.25);
        const L = Math.max(...c.ext), W = Math.min(...c.ext);
        const small = L < size * (k.glass ? 1.1 : 1.6);
        const remaining = budget - cells.length;
        if (remaining <= 0) { gritBudget += Math.min(10, 2 + c.V * 40); continue; }
        let parts = null;
        const snap = o.snap !== false && (o.snap === true || ((c.kind === "metal" || c.kind === "wood") && L > 1.6 && L / Math.max(0.02, sortMid(c.ext)) > 5));
        if (snap && !c.flat) parts = snapComponent(c.t, at, c.kind, cap, c.b);
        else if (!o.whole && !small && c.kind !== "rubber" && !c.flat) {
          const share = Math.max(2, Math.round(remaining * Math.min(1, c.V / totalV * 1.6 + 0.15)));
          const byVol = Math.ceil(c.V / (size * size * size * 0.7));
          // True sheet face area (product of the two largest extents, never shrunk by thin < 2 cm panes)
          const midE = sortMid(c.ext);
          const byArea = Math.ceil((L * midE) / (size * size));
          let n = Math.max(k.glass ? 6 : 2, Math.min(share, remaining, (k.glass || W < size * 0.4) ? byArea : byVol));
          if (k.bend) n = Math.min(n, 3);
          if (k.leaves) n = Math.min(n, 4);
          parts = n >= 2 ? fractureComponent(c.t, c.kind, n, at, o, cap) : null;
        }
        if (!parts || !parts.length) {
          const v = volumeOf(c.t);
          parts = [{ t: c.t, V: v.V || c.V, cx: v.V ? v.cx : (c.b.minX + c.b.maxX) / 2, cy: v.V ? v.cy : (c.b.minY + c.b.maxY) / 2, cz: v.V ? v.cz : (c.b.minZ + c.b.maxZ) / 2 }];
        }
        // Real glass never drops giant 35-55 cm thick dinner plates: trim each
        // shard's tangent span inside the pane plane (while keeping real 4.5-6.5 mm
        // glass thickness untouched!) so tempered panes crumble into small fragile
        // 5-11 cm clusters surrounded by 100+ tiny pane-distributed safety-glass
        // dice, laminated windshields shed 7-15 cm chunks, and plate windows break
        // into crisp razor-thin 8-22 cm daggers.
        if (k.glass && c.pane && parts.length > 1) {
          if (at) {
            c.pane.hu = Math.max(c.pane.u0, Math.min(c.pane.u1, at.x * c.pane.ux + at.y * c.pane.uy + at.z * c.pane.uz));
            c.pane.hv = Math.max(c.pane.v0, Math.min(c.pane.v1, at.x * c.pane.vx + at.y * c.pane.vy + at.z * c.pane.vz));
          }
          const isTemp = gStyleReq === "tempered";
          const isLam = gStyleReq === "laminated";
          const keptParts = [];
          for (let pi = 0; pi < parts.length; pi++) {
            // For tempered glass, drop ~25% of Voronoi cells so the pane reads as
            // tiny safety-glass pebbles + small fragile clusters instead of a solid wall of slabs
            if (isTemp && parts.length > 10 && keptParts.length >= 8 && rng() < 0.28) continue;
            const maxDia = isTemp ? rr(0.055, 0.115) : (isLam ? rr(0.075, 0.160) : rr(0.095, 0.225));
            trimGlassCell(parts[pi], c.pane, maxDia);
            keptParts.push(parts[pi]);
          }
          if (keptParts.length) parts = keptParts;
        }
        // THE RAGGED EDGE IS SURVIVING MATERIAL: cells on the rim of a wall
        // opening may stay put, welded, so the hole's edge is broken wall and
        // not a saw cut. Never the bottom rim (no kerb across a walk-through).
        if (o.keepEdge > 0 && parts.length > 2) {
          const bb = c.b, ax = [0, 1, 2].sort((i, j) => c.ext[j] - c.ext[i]).slice(0, 2);
          const lo = [bb.minX, bb.minY, bb.minZ], hi = [bb.maxX, bb.maxY, bb.maxZ];
          for (const p of parts) {
            const pb = soupBounds(p.t), plo = [pb.minX, pb.minY, pb.minZ], phi = [pb.maxX, pb.maxY, pb.maxZ];
            let edge = false;
            for (const a of ax) if (phi[a] > hi[a] - 1e-3 || plo[a] < lo[a] + 1e-3) edge = true;
            if (plo[1] < lo[1] + 1e-3 && !o.keepFloor) edge = false;
            if (edge && rng() < o.keepEdge) p.keep = true;
          }
        }
        for (const p of parts) { p.comp = c; cells.push(p); }
        gritBudget += k.gritN * (k.glass ? Math.min(2.2, 0.75 + L * sortMid(c.ext) * 0.45) : Math.min(2, 0.4 + c.V * 2.5));
      }
      // build + launch
      const cx0 = at ? at.x : null;
      for (const cell of cells) {
        const c = cell.comp, k = K(c.kind);
        if (k.bend && !cell.stump) bendCell(cell, rr(0.05, 0.3) * (cell.axis != null ? 0.6 : 1));
        const cm = c.flat ? mats.map(doubleSided) : mats;
        const piece = buildPiece(cell, cm, coreSlot);
        if (!piece) continue;
        piece.mesh.castShadow = !PHONE && !k.glass && cell.V > 0.004;
        piece.mesh.receiveShadow = !k.glass;
        if (seeThrough(piece.mesh.material)) drawAsGlass(piece.mesh);
        if ((cell.stump && o.anchorStump !== false) || cell.keep || o.settle) {
          // the base of a snapped pole stays planted: straight to rubble
          const body = addBody(piece, o, k, c.kind, cell.V);
          if (body) { live.splice(live.indexOf(body), 1); body.anchored = true; freeze(body); frozenPending.push(body); }
          out.pieces++;
          continue;
        }
        const body = addBody(piece, o, k, c.kind, cell.V);
        if (!body) continue;
        out.pieces++;
        // launch: away from the hit, lighter pieces faster, plus the push dir
        const p = piece.mesh.position;
        let rx = 0, ry = 0, rz = 0, dist = 1;
        if (at) { rx = p.x - at.x; ry = p.y - at.y; rz = p.z - at.z; dist = Math.hypot(rx, ry, rz) || 1; rx /= dist; ry /= dist; rz /= dist; }
        if (k.glass) {
          // REAL GLASS SHATTER KINEMATICS:
          // Shards right around the strike punch forward in a tight ejection cone;
          // outer shards peel out of the frame and cascade downward under gravity
          // with brisk fluttering tumble — NEVER popping upward like popcorn.
          const paneSpan = Math.max(0.5, Math.max(...c.ext));
          const dFrac = at ? Math.min(1.5, dist / (paneSpan * 0.55)) : 0.7;
          const cone = Math.max(0.18, 1.15 - dFrac * 0.78);
          const baseSp = (o.speed != null ? o.speed : 2.8) * power;
          const fwd = baseSp * (0.35 + cone * rr(0.75, 1.35));
          const rad = baseSp * cone * rr(0.20, 0.55);
          body.v.set(
            rx * rad + rr(-0.45, 0.45),
            ry * rad * 0.65 - (1 - cone) * rr(0.15, 0.85) + (cone > 0.65 ? rr(-0.15, 0.45) : 0),
            rz * rad + rr(-0.45, 0.45)
          );
          if (dirV) body.v.addScaledVector(dirV, fwd);
          // Brisk shimmering facet tumble (faster for smaller central shards)
          const spinMag = rr(4.5, 14.5) * Math.min(1.6, power * 0.8 + 0.4) / Math.max(0.35, Math.sqrt(piece.radius * 3.5));
          body.w.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize().multiplyScalar(spinMag);
        } else {
          const massF = Math.min(1.7, Math.pow(Math.max(0.2, body.mass) / 50, -0.2));
          const near = at ? Math.max(0.25, 1.6 - dist * 0.35) : 0.6;
          const sp = (o.speed != null ? o.speed : 3.2) * power * massF * near;
          body.v.set(rx * sp * 0.8, ry * sp * 0.5 + rr(0.2, 1.4) * power * massF, rz * sp * 0.8);
          if (dirV) body.v.addScaledVector(dirV, sp * rr(0.6, 1.1));
          if (cell.axis != null) {
            // a snapped member topples: spin about the horizontal axis
            // perpendicular to the push
            const dx = dirV ? dirV.x : rr(-1, 1), dz = dirV ? dirV.z : rr(-1, 1);
            const l = Math.hypot(dx, dz) || 1;
            body.w.set(dz / l * 1.6 * power, 0, -dx / l * 1.6 * power);
            body.v.multiplyScalar(0.45);
          } else {
            body.w.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)).multiplyScalar(rr(2, 9) * power / Math.max(0.3, Math.sqrt(piece.radius * 3)));
          }
        }
        if (o.launch === false) body.v.set(0, 0, 0), body.w.set(0, 0, 0);
        if (fin(o.velocity)) body.v.add(o.velocity);
        if (fin(o.angular)) body.w.add(o.angular);
        // a caller that knows its pieces must not be thrown skyward (a storey
        // breaking up as it lands) caps the climb and the tumble
        if (o.maxUp != null && body.v.y > o.maxUp) body.v.y = o.maxUp;
        if (o.maxSpin > 0) { const wl = body.w.length(); if (wl > o.maxSpin) body.w.multiplyScalar(o.maxSpin / wl); }
        if (!isFinite(body.v.x + body.v.y + body.v.z)) body.v.set(0, 0, 0);
        if (!isFinite(body.w.x + body.w.y + body.w.z)) body.w.set(0, 0, 0);
        if (o.maxLife) body.maxLife = o.maxLife;
        clampBody(body);
        if (out.bodies) out.bodies.push(body.mesh);
        out.live.push(body);
      }
      // hide the source now that its pieces stand in its place
      takeSource(source, o);
      // grit + glints + dust in the source's colours
      const loose = () => {
      if (o.grit !== false && comps.length) {
        const g0 = comps[0];
        const gscale = typeof o.grit === "number" ? o.grit : 1;
        const maxGritN = g0.kind === "glass" ? (PHONE ? 32 : TABLET ? 64 : 115) : (PHONE ? 18 : TABLET ? 32 : 56);
        const n = Math.min(maxGritN, Math.round(gritBudget * power * gscale * (PHONE ? 0.5 : TABLET ? 0.72 : 1)));
        const ax = at ? at.x : (g0.b.minX + g0.b.maxX) / 2, ay = at ? at.y : (g0.b.minY + g0.b.maxY) / 2, az = at ? at.z : (g0.b.minZ + g0.b.maxZ) / 2;
        // leaves/glass get their own grit even when not the biggest component
        const kinds = new Map();
        for (const c of comps) if (!kinds.has(c.kind)) kinds.set(c.kind, c);
        let share = kinds.size;
        for (const [kd, c] of kinds) {
          const cnt = Math.round(n / share * (kd === "foliage" ? 2 : 1));
          if (kd === "glass") {
            const pSpan = Math.min(2.6, Math.max(...c.ext) * 0.45);
            const gStyle = o.glassStyle || "plate";
            const isTemp = gStyle === "tempered";
            const isLam = gStyle === "laminated";
            const pane = c.pane || null;
            // 1. Pane-distributed safety-glass dice / fine fragments spanning the ENTIRE window!
            out.grit += spawnGrit(ax, ay, az, {
              owner: o.owner, kind: "glass", shape: isTemp ? "cube" : "shard", color: c.gritCol.getHex(),
              count: Math.max(12, Math.round(cnt * (isTemp ? 0.62 : isLam ? 0.48 : 0.62))), dir: dirV, power: power * (isTemp ? 1.0 : 0.92),
              size: isTemp ? 0.017 : (isLam ? 0.036 : 0.048), speed: isTemp ? 1.02 : 0.90, spread: pSpan * 0.78, pane,
            });
            // 2. Heavy gravity-drop cascade carpeting the sill / cabin / sidewalk right beneath the window
            out.grit += spawnGrit(ax, ay, az, {
              owner: o.owner, kind: "glass", shape: (isTemp || isLam) ? "cube" : "shard", color: c.gritCol.getHex(),
              count: Math.max(12, Math.round(cnt * (isTemp ? 0.58 : isLam ? 0.44 : 0.36))), dir: dirV, power: power * 0.85,
              size: isTemp ? 0.015 : (isLam ? 0.015 : 0.034), speed: 0.90, spread: pSpan * 0.95, cascade: true, pane,
            });
            // 3. Mixed sharp flakes on tempered glass + fine chips on plate glass
            out.grit += spawnGrit(ax, ay, az, {
              owner: o.owner, kind: "glass", shape: isTemp ? "shard" : "cube", color: c.gritCol.getHex(),
              count: Math.max(6, Math.round(cnt * (isTemp ? 0.34 : 0.22))), dir: dirV, power: power * 0.85,
              size: isTemp ? 0.034 : 0.014, speed: 0.88, spread: pSpan * 0.72, pane,
            });
            // 4. Fine crisp back-spall ejecting off the impact entry point
            if (dirV && cnt >= 5) {
              out.grit += spawnGrit(ax, ay, az, {
                owner: o.owner, kind: "glass", shape: (isTemp || isLam) ? "cube" : "shard", color: c.gritCol.getHex(),
                count: Math.max(4, Math.round(cnt * (isLam ? 0.24 : 0.18))),
                dir: { x: -dirV.x, y: 0.12, z: -dirV.z },
                power: power * 0.58, size: isTemp ? 0.014 : 0.022, speed: 0.78, spread: Math.min(0.35, pSpan * 0.30),
              });
            }
            spawnGlints(ax, ay, az, {
              owner: o.owner, color: c.gritCol.getHex(),
              count: Math.round(cnt * (isTemp ? 1.45 : isLam ? 1.25 : 1.05)), dir: dirV, power: power * 0.82,
              spread: Math.min(1.4, pSpan * 0.75), pane,
            });
          } else {
            out.grit += spawnGrit(ax, ay, az, { owner: o.owner, kind: kd, color: c.gritCol.getHex(), count: cnt, dir: dirV, power, spread: Math.min(3, Math.max(...c.ext) * 0.5) });
          }
        }
      }
      if (o.dust !== false && comps.length) {
        const g0 = comps[0], k = K(g0.kind);
        if (k.glass) {
          // Whisper-brief tiny pulverized-glass impact mist (no big white smoke cloud)
          const ax = at ? at.x : (g0.b.minX + g0.b.maxX) / 2, ay = at ? at.y : (g0.b.minY + g0.b.maxY) / 2, az = at ? at.z : (g0.b.minZ + g0.b.maxZ) / 2;
          glassMist(ax, ay, az, power, dirV);
        } else if (k.dust != null) {
          const dc = new THREE.Color(k.dust).lerp(new THREE.Color(g0.cap.r, g0.cap.g, g0.cap.b), 0.35);
          const ax = at ? at.x : (g0.b.minX + g0.b.maxX) / 2, ay = at ? at.y : g0.b.minY + 0.3, az = at ? at.z : (g0.b.minZ + g0.b.maxZ) / 2;
          dust(ax, ay, az, { color: dc.getHex(), power: power * Math.min(1.6, 0.5 + Math.cbrt(totalV)) * (typeof o.dust === "number" ? o.dust : 1), radius: Math.min(2.5, 0.5 + Math.cbrt(totalV) * 0.6), dir: dirV });
          dustDone++;
        }
      }
      };
      if (o.later) later(loose); else loose();
    } catch (e) {
      if (CBZ.debris && CBZ.debris._debug) console.warn("[debris] shatter failed", e);
    }
    return out;
  }
  /* A settled rubble MOUND made of the thing that fell: blocks of the given
     material(s) are fractured exactly like a shatter, then seated one by one
     on the ground and on each other (biggest first) inside an ellipse, and
     frozen straight into static rubble. The aftermath of a collapse, built
     from the building's own wall, glass and trim — never a heap of boxes.
       o: {x, z, w, d, h, y?, material | materials:[{material, kind, weight}],
           kind?, owner?, count?, size?, solid?, permanent? (never evicted:
           authored scenery rubble)} */
  function pile(o) {
    o = o || {};
    const res = { pieces: 0 };
    if (!CBZ.scene) return res;
    try {
      const list = o.materials || [{ material: o.material, kind: o.kind, weight: 1 }];
      const cap = PHONE ? 60 : TABLET ? 110 : 240;
      const W = Math.max(0.6, o.w || 4), Dd = Math.max(0.6, o.d || 4), H = Math.max(0.2, o.h || 1.5);
      const total = Math.min(cap, o.count || Math.round(W * Dd * H * 2.2 + 6));
      const wsum = list.reduce((s, m) => s + (m.weight || 1), 0) || 1;
      const all = [];
      for (const m of list) {
        if (!m || !m.material) continue;
        const kind = m.kind || o.kind || kindOf(m.material);
        const k = K(kind);
        const want = Math.max(1, Math.round(total * (m.weight || 1) / wsum));
        const size = (o.size || k.size) * (0.8 + Math.min(1.2, H * 0.25));
        const mats = k.glass ? [glassFaceMat(m.material), glassEdgeMat(m.material)] : [skinOf(m.material)], coreSlot = 1;
        const pc = matColor(m.material, _c).clone();
        const cr = k.core != null ? new THREE.Color(k.core) : pc;
        const cs = k.coreShade || 1;
        const capC = {
          r: k.glass ? 0.96 : (pc.r + (cr.r - pc.r) * k.coreMix) * cs,
          g: k.glass ? 1.00 : (pc.g + (cr.g - pc.g) * k.coreMix) * cs,
          b: k.glass ? 0.99 : (pc.b + (cr.b - pc.b) * k.coreMix) * cs,
          slot: k.glass ? 1 : coreSlot, jitter: 0.22,
        };
        let made = 0, guard = 0;
        while (made < want && guard++ < 40) {
          const bs = size * rr(1.8, 3.0), th = k.glass ? 0.012 : bs * rr(0.35, 0.8);
          const t = [];
          boxTris({ minX: 0, maxX: bs, minY: 0, maxY: th, minZ: 0, maxZ: bs * rr(0.6, 1) }, 0, t, { u: 1.6, v: 0.8 });
          const cells = fractureComponent(t, kind, Math.min(10, want - made + 1), null, o, capC) || [];
          for (const cell of cells) { if (made >= want) break; all.push({ cell, mats, coreSlot, kind }); made++; }
        }
      }
      all.sort((a, b) => b.cell.V - a.cell.V);
      // Sample true street/lot ground height (never fromY=50 which can catch high overhangs)
      const groundAtXZ = (gx, gz) => {
        if (o.y != null) return o.y;
        try {
          const A = CBZ.city && CBZ.city.arena;
          if (A && A.groundDecalY) { const v = +A.groundDecalY(gx, gz); if (isFinite(v)) return v; }
        } catch (e) {}
        return floorAt(gx, gz, 2.5);
      };
      const floorY = groundAtXZ(o.x, o.z);
      const root = o.root || CBZ.scene;
      // Exact settled solid blocks already placed in this mound (no coarse smeared hf cells
      // propping new chunks up in empty air beside a neighbor!)
      const placedSolids = [];
      const surfAt = (wx, wz, baseY) => {
        let best = baseY;
        for (let si = 0; si < placedSolids.length; si++) {
          const s = placedSolids[si];
          if (wx >= s.minX && wx <= s.maxX && wz >= s.minZ && wz <= s.maxZ && s.topY > best) {
            best = s.topY;
          }
        }
        return best;
      };
      const _pq = new THREE.Quaternion(), _pax = new THREE.Vector3();
      for (const it of all) {
        const piece = buildPiece(it.cell, it.mats, it.coreSlot);
        if (!piece) continue;
        const m = piece.mesh;
        const isGlass = it.kind === "glass";
        // Start flat for glass, naturally tumbled for concrete/masonry — then settle under gravity!
        if (isGlass) _e.set(rr(-0.04, 0.04), rng() * 6.283, rr(-0.04, 0.04));
        else _e.set(rr(-0.34, 0.34), rng() * 6.283, rr(-0.34, 0.34));
        m.quaternion.setFromEuler(_e);
        // Pick a valid spot within the mound profile, then run deterministic rigid-body gravity settling
        let placed = false, baseLocal = floorY, finalLowY = floorY;
        let px = o.x, pz = o.z;
        for (let tries = 0; tries < 6 && !placed; tries++) {
          const a = rng() * 6.283, r = Math.sqrt(rng()) * (tries < 3 ? 1 : 0.6);
          px = o.x + Math.cos(a) * r * W / 2;
          pz = o.z + Math.sin(a) * r * Dd / 2;
          baseLocal = groundAtXZ(px, pz);
          const cs = surfAt(px, pz, baseLocal);
          const prof = baseLocal + H * Math.max(0, 1 - r * r) + 0.15;
          if (cs > prof) continue;
          // Drop from just above the local support height and settle under gravity + tipping torque
          const pts = piece.pts;
          m.position.set(px, cs + piece.radius + 0.25, pz);
          let vy = 0, angX = 0, angZ = 0;
          const dt = 0.05;
          for (let step = 0; step < 22; step++) {
            vy -= G * dt;
            m.position.y += vy * dt;
            const wLen = Math.hypot(angX, angZ);
            if (wLen > 1e-4) {
              _pq.setFromAxisAngle(_pax.set(angX / wLen, 0, angZ / wLen), Math.min(0.32, wLen * dt));
              m.quaternion.premultiply(_pq); m.quaternion.normalize();
            }
            _mm.compose(m.position, m.quaternion, _one);
            const e = _mm.elements;
            let maxPen = -Infinity, nTouch = 0, supRx = 0, supRz = 0;
            for (let i = 0; i < pts.length; i += 3) {
              const lx = pts[i], ly = pts[i + 1], lz = pts[i + 2];
              const rx = e[0] * lx + e[4] * ly + e[8] * lz;
              const ry = e[1] * lx + e[5] * ly + e[9] * lz;
              const rz = e[2] * lx + e[6] * ly + e[10] * lz;
              const wx = px + rx, wy = m.position.y + ry, wz = pz + rz;
              const s = surfAt(wx, wz, baseLocal);
              const pen = s - wy;
              if (pen > maxPen) maxPen = pen;
              if (pen > -0.025) { nTouch++; supRx += rx; supRz += rz; }
            }
            if (maxPen > 0) {
              m.position.y += maxPen;
              vy = 0;
            }
            if (nTouch > 0) {
              const avgRx = supRx / nTouch, avgRz = supRz / nTouch;
              const offLen = Math.hypot(avgRx, avgRz);
              if (nTouch < 3 || offLen > piece.radius * 0.22) {
                const invL = 1 / Math.max(0.06, offLen);
                const kTip = Math.min(12.0, 4.0 + offLen * 9.0) * dt;
                angX += (avgRz * invL) * kTip;
                angZ += (-avgRx * invL) * kTip;
              } else {
                angX *= 0.45; angZ *= 0.45;
              }
              if (isGlass) { angX *= 0.3; angZ *= 0.3; }
              angX *= 0.62; angZ *= 0.62;
              if (nTouch >= 3 && offLen <= piece.radius * 0.28 && Math.hypot(angX, angZ) < 0.16) break;
            }
          }
          // Final contact snap: ensure ZERO floating gap between lowest vertex and real support
          _mm.compose(m.position, m.quaternion, _one);
          const ef = _mm.elements;
          let minGap = Infinity, lowY = Infinity, topY = -Infinity;
          let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
          for (let i = 0; i < pts.length; i += 3) {
            const wx = ef[0] * pts[i] + ef[4] * pts[i + 1] + ef[8] * pts[i + 2] + ef[12];
            const wy = ef[1] * pts[i] + ef[5] * pts[i + 1] + ef[9] * pts[i + 2] + ef[13];
            const wz = ef[2] * pts[i] + ef[6] * pts[i + 1] + ef[10] * pts[i + 2] + ef[14];
            if (wx < bx0) bx0 = wx; if (wx > bx1) bx1 = wx;
            if (wz < bz0) bz0 = wz; if (wz > bz1) bz1 = wz;
            if (wy < lowY) lowY = wy; if (wy > topY) topY = wy;
            const g = wy - surfAt(wx, wz, baseLocal);
            if (g < minGap) minGap = g;
          }
          if (isFinite(minGap) && minGap > 0) {
            m.position.y -= minGap;
            lowY -= minGap; topY -= minGap;
          }
          // If the center of mass has NO solid block underneath it, never let a corner
          // prop the whole chunk > 0.12 m off the ground — seat it solidly on ground!
          const cSurf = surfAt(px, pz, baseLocal);
          if (lowY > cSurf + 0.10) {
            const drop = lowY - cSurf;
            m.position.y -= drop;
            lowY -= drop; topY -= drop;
          }
          if (lowY > prof) continue;
          // Embed slightly into the dust so zero daylight gap shows underneath
          const sink = Math.min(0.05, piece.radius * 0.12);
          m.position.y -= sink; lowY -= sink; topY -= sink;
          if (!isGlass && (bx1 - bx0) > 0.35 && (bz1 - bz0) > 0.35) {
            // Register inset upper-body footprint so smaller chunks pile ONLY on real solid core
            const ix = (bx1 - bx0) * 0.16, iz = (bz1 - bz0) * 0.16;
            const supTop = lowY + (topY - lowY) * 0.72;
            placedSolids.push({ minX: bx0 + ix, maxX: bx1 - ix, minZ: bz0 + iz, maxZ: bz1 - iz, topY: supTop });
          }
          placed = true;
          finalLowY = lowY;
        }
        if (!placed) { m.geometry.dispose(); continue; }
        root.add(m);
        const k = K(it.kind);
        const fake = { mesh: m, pts: piece.pts, radius: piece.radius, ext: piece.ext, owner: o.owner || null,
          solid: !!o.solid, anchored: finalLowY <= baseLocal + 0.15, kind: it.kind, mass: 1, e: k.e, permanent: !!o.permanent };
        freeze(fake); frozenPending.push(fake);
        res.pieces++;
      }
    } catch (e) {
      if (CBZ.debris && CBZ.debris._debug) console.warn("[debris] pile failed", e);
    }
    return res;
  }
  function sortMid(e) { const s = e.slice().sort((a, b) => a - b); return s[1]; }
  const frozenPending = [];
  function makeRoom(n) {
    // resting first, then oldest
    const order = live.slice().sort((a, b) => (b.contact ? 1 : 0) - (a.contact ? 1 : 0) || b.t - a.t);
    for (let i = 0; i < order.length && n > 0; i++) {
      const b = order[i];
      const idx = live.indexOf(b); if (idx < 0) continue;
      live.splice(idx, 1);
      // only a piece genuinely supported becomes rubble; one still in the air
      // goes as the dust it would have made, never frozen in mid-air
      if (b.contact && held(bodyRec(b))) { freeze(b); frozenPending.push(b); }
      else retire(b);
      n--;
    }
  }

  /* sourceless hit: grit + dust off a surface (bullet on a wall, blast on a
     floor that held). Nothing broke, so nothing the size of a CHUNK may come
     off it: the default grain is 35 mm (spawnGrit spreads it 16-90 mm), the
     scale a grenade actually spalls off concrete. It used to ride spawnGrit's
     70 mm default — up to 18 cm "grit", i.e. fist-sized lumps of a floor that
     was still whole. A caller that knows its grain (bark char, clods) says so. */
  const SOURCELESS_GRIT = 0.035;
  function chips(x, y, z, o) {
    o = o || {};
    const kind = o.kind || (o.material ? kindOf(o.material) : "concrete");
    const k = K(kind);
    let color = o.color;
    if (color == null && o.material) { matColor(o.material, _c); color = new THREE.Color(k.grit != null ? k.grit : 0x888888).lerp(_c, 0.55).getHex(); }
    const power = o.power == null ? 1 : o.power;
    const n = o.count != null ? o.count : Math.round(k.gritN * 0.6 * power);
    const dir = o.dir ? new THREE.Vector3(o.dir.x || 0, o.dir.y || 0, o.dir.z || 0) : null;
    if (dir && dir.lengthSq() > 1e-6) dir.normalize();
    const got = spawnGrit(x, y, z, { kind, shape: o.shape, color, count: Math.min(PHONE ? 14 : 40, n), dir, power, size: o.size > 0 ? o.size : SOURCELESS_GRIT, spread: o.spread, owner: o.owner,
      speed: o.speed, burn: o.burn, burnFrac: o.burnFrac, fires: o.fires });
    if (k.glass) {
      spawnGlints(x, y, z, { color: color != null ? color : 0xeafaff, count: Math.max(4, Math.round(n * 0.9)), dir, power: power * 0.85, spread: o.spread || 0.28, owner: o.owner });
    } else if (o.dust !== false && k.dust != null) {
      dust(x, y, z, { color: o.dustColor != null ? o.dustColor : (color != null ? new THREE.Color(k.dust).lerp(new THREE.Color(color), 0.3).getHex() : k.dust), power: power * 0.7, radius: o.radius || 0.6, dir, kind, jet: o.jet,
        life: o.dustLife, scale: o.dustScale, grow: o.dustGrow });
    }
    return got;
  }

  /* Directional glass impact burst — used when a bullet punches laminated glass
     (windshield / bank teller glass) or shatters tempered auto glass: throws
     crisp forward + back-spall glass slivers/cubelets, sparkling diamond glints,
     and whisper-brief pulverized glass mist (zero brown concrete dust!). */
  function glassSpray(x, y, z, o) {
    o = o || {};
    const style = o.style || "laminated";
    const color = o.color != null ? o.color : (style === "tempered" ? 0xdcf4fa : 0xeaf9ff);
    const power = Math.max(0.35, Math.min(2.4, o.power == null ? 1 : o.power));
    const spread = o.spread != null ? o.spread : (style === "tempered" ? 0.35 : 0.14);
    const dir = o.dir ? new THREE.Vector3(o.dir.x || 0, o.dir.y || 0, o.dir.z || 0) : null;
    if (dir && dir.lengthSq() > 1e-6) dir.normalize();
    const isTemp = style === "tempered";
    const fwdN = o.count != null ? o.count : (PHONE ? (isTemp ? 12 : 6) : (isTemp ? 24 : 11));
    let got = 0;
    // Forward punch cone (into the cabin / room along the bullet)
    got += spawnGrit(x, y, z, {
      owner: o.owner, kind: "glass", shape: isTemp ? "cube" : "shard", color,
      count: fwdN, dir: dir, power: power * (isTemp ? 0.95 : 0.85),
      size: isTemp ? 0.022 : 0.026, speed: isTemp ? 0.9 : 1.05, spread,
    });
    // Back-spall off entry face toward the shooter
    if (dir) {
      got += spawnGrit(x, y, z, {
        owner: o.owner, kind: "glass", shape: isTemp ? "cube" : "shard", color,
        count: Math.max(3, Math.round(fwdN * 0.42)),
        dir: { x: -dir.x, y: 0.14 - dir.y * 0.3, z: -dir.z },
        power: power * 0.55, size: isTemp ? 0.017 : 0.020, speed: 0.72, spread: spread * 0.65,
      });
    }
    // Downward cascade onto sill / hood / pavement
    if (isTemp || o.cascade) {
      got += spawnGrit(x, y, z, {
        owner: o.owner, kind: "glass", shape: isTemp ? "cube" : "shard", color,
        count: Math.max(5, Math.round(fwdN * 0.65)), dir: dir, power: power * 0.75,
        size: isTemp ? 0.020 : 0.028, speed: 0.75, spread: spread * 1.15, cascade: true,
      });
    }
    spawnGlints(x, y, z, {
      owner: o.owner, color: 0xf2fcff,
      count: Math.max(10, Math.round(fwdN * (isTemp ? 1.5 : 1.6))),
      dir: dir, power: power * 0.82, spread: Math.max(0.18, spread * 0.95),
    });
    if (o.mist !== false) glassMist(x, y, z, power * (isTemp ? 0.65 : 0.85), dir);
    return got;
  }

  /* ================= frame ================================================ */
  // one debris frame = one contact-row frame: every collider is read once
  // per frame however many pieces meet it (see ZERO GARBAGE PER CALL)
  function update(dt) {
    lcFrame(true);
    try { stepFrame(dt); } finally { lcFrame(false); }
  }
  let _liveCursor = 0, liveT = 0;
  function stepFrame(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    nowT += dt;
    stepN++; if (laterQ.length) runLater();
    const frameT0 = (live.length || dirtyQ.length) ? performance.now() : 0;
    if (live.length) {
      const mpAct = !!(CBZ.net && CBZ.net.active);
      const t0 = frameT0, budget = PHONE ? 1.2 : (mpAct ? 2.0 : 3.0);
      if (_liveCursor < 0 || _liveCursor >= live.length) _liveCursor = live.length - 1;
      let i = _liveCursor;
      const todo = live.length;
      // a piece the budget did not reach is owed its time, and falls it when its turn comes: never in slow motion
      liveT += dt;
      for (let done = 0; done < todo && live.length; done++) {
        if (done > 0 && (done & 7) === 0 && (performance.now() - t0) >= budget) { _liveCursor = i; break; }
        if (i < 0 || i >= live.length) i = live.length - 1;
        const b = live[i];
        if (!b) break;
        const own = Math.min(0.1, Math.max(dt, liveT - (b._at != null ? b._at : liveT - dt))), sub = Math.max(1, Math.ceil(own / 0.0251)), h = own / sub;
        b._at = liveT;
        let r = 0;
        if (b.asleep) r = tickAsleep(b, own);
        else {
          for (let s = 0; s < sub && !r; s++) r = stepBody(b, h);
          if (r === 3) { sleepBody(b); r = 0; }
        }
        // nothing is baked where nothing holds it: it goes on falling
        // (wedged where nothing below holds it for good: it goes as the dust it would make)
        if (r === 1 && !held(bodyRec(b))) { if (b.t > b.maxLife + 10) r = 2; else { if (b.asleep) wakeBody(b); b.quiet = 0; b.calm = 0; b.floorT = -1; r = 0; } }
        if (r === 1) { live.splice(i, 1); freeze(b); frozenPending.push(b); }
        else if (r === 2) { live.splice(i, 1); retire(b); }
        i = i > 0 ? i - 1 : live.length - 1;
        if (done + 1 >= todo) _liveCursor = live.length ? i : 0;
      }
    }
    // rebuild a few dirty rubble buckets, then drop the live meshes they now draw
    if (dirtyQ.length) {
      evictStatic();
      const mpAct = !!(CBZ.net && CBZ.net.active);
      const rbLimit = mpAct ? 2.0 : 2.5;
      const maxRebuild = (performance.now() - frameT0 >= rbLimit) ? 1 : (mpAct ? 2 : 3);
      const n = Math.min(dirtyQ.length, maxRebuild);
      for (let i = 0; i < n; i++) {
        if (i > 0 && performance.now() - frameT0 >= rbLimit) break;
        rebuildBucket(dirtyQ.shift());
      }
      if (!dirtyQ.length) {
        for (const b of frozenPending) retire(b);
        frozenPending.length = 0;
      } else if (frozenPending.length) {
        /* A frozen piece's own mesh stays up only until the buckets that draw
           it have been rebuilt with it. It used to wait for the WHOLE queue to
           empty, and a stream of fresh rubble (a nuke's teardown queue lays a
           pile every frame, each eviction re-dirties more buckets) kept the
           queue from ever emptying: every frozen piece stayed in the scene as
           its own mesh, geometry and draw call on top of its merged copy for as
           long as the stream lasted. Same picture: the merged copy already
           draws it. */
        let w = 0;
        for (let i = 0; i < frozenPending.length; i++) {
          const b = frozenPending[i], bk = b.bks;
          let drawn = !!bk;
          if (bk) for (let j = 0; j < bk.length; j++) if (bk[j].dirty) { drawn = false; break; }
          if (drawn) retire(b); else frozenPending[w++] = b;
        }
        frozenPending.length = w;
      }
    }
    if (lateCols.length && (lateCols.length >= 64 || nowT - lateT > 0.5)) flushLateCols();
    if (disturbed.length || (stepN & 3) === 0) watchRubble();
    syncGlassUniforms();
    stepGrit(dt);
    stepGlints(dt);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(62, update);

  /* ---- KEPT RUBBLE: a whole settled object that is already rubble ---------
     A falling block of a building (city/collapse.js) comes to rest as a
     merged mesh of thousands of triangles. Copying it into a cell bucket
     (freeze) would re-merge the whole 16 m cell around it every time, and its
     one bounding box would be the size of the block: a 17 m solid filling a
     sinkhole and lifting whoever stood in it. So it is KEPT as it lies: the
     object stays in the scene as static rubble, its solids are the colliders
     the caller fitted to its real pieces (never one big box), and the
     height-field learns their tops so the next piece piles on them. It lives
     and dies with its owner exactly as frozen pieces do (clear, clearNear,
     reset). */
  const kept = [];
  function keep(obj, o) {
    o = o || {};
    if (!obj) return null;
    obj.updateMatrixWorld(true);
    obj.traverse(function (m) {
      m.matrixAutoUpdate = false; m.updateMatrix();
      if (m.isMesh) { m.userData.debrisRubble = true; m.castShadow = !PHONE && !TABLET; m.receiveShadow = true; if (seeThrough(m.material)) drawAsGlass(m); }
    });
    obj.updateMatrixWorld(true);
    if (!obj.parent && CBZ.scene) CBZ.scene.add(obj);
    const e = obj.matrixWorld.elements;
    const rec = { obj: obj, owner: o.owner || null, x: e[12], z: e[14], cols: [], perm: !!o.permanent };
    const addCols = [];
    for (const c of o.cols || []) {
      if (!c || !(c.maxX > c.minX) || !(c.maxZ > c.minZ)) continue;
      c.debris = true; c.noBreach = true; c.debrisOwner = rec.owner;
      addCols.push(c);
      rec.cols.push(c);
      // the next piece lands on its top
      if (c.y1 != null && isFinite(c.y1)) {
        for (let gx = Math.floor(c.minX / HF); gx <= Math.floor(c.maxX / HF); gx++) {
          for (let gz = Math.floor(c.minZ / HF); gz <= Math.floor(c.maxZ / HF); gz++) {
            const k = hk(gx, gz), h = hf.get(k);
            if (h == null || c.y1 > h) hf.set(k, c.y1);
            if (rec.owner) ownKey(rec.owner, k);
          }
        }
      }
    }
    if (addCols.length) {
      if (typeof CBZ.colliderAddMany === "function") { try { CBZ.colliderAddMany(addCols); } catch (err) {} }
      else { for (const c of addCols) { try { if (CBZ.colliderAdd) CBZ.colliderAdd(c); else if (CBZ.colliders) CBZ.colliders.push(c); } catch (err) {} } }
    }
    kept.push(rec);
    return rec;
  }
  /* UNKEEP: kept rubble whose support went (city/collapse.js's watch) takes
     its solids and its height-field back out, and stays in the scene: the
     caller moves it, and keeps it again where it lands. The height-field
     cells it raised are re-read from what is still kept there. */
  function unkeep(rec) {
    const i = kept.indexOf(rec);
    if (i < 0) return false;
    kept.splice(i, 1);
    if (rec.cols.length) removeCols(rec.cols);
    const cells = new Map();
    for (const c of rec.cols) {
      if (c.y1 == null || !isFinite(c.y1)) continue;
      for (let gx = Math.floor(c.minX / HF); gx <= Math.floor(c.maxX / HF); gx++)
        for (let gz = Math.floor(c.minZ / HF); gz <= Math.floor(c.maxZ / HF); gz++) cells.set(hk(gx, gz), [gx, gz]);
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const c of rec.cols) { if (c.minX < x0) x0 = c.minX; if (c.maxX > x1) x1 = c.maxX; if (c.minZ < z0) z0 = c.minZ; if (c.maxZ > z1) z1 = c.maxZ; }
    rec.cols = [];
    restampCells(cells);
    if (isFinite(x0)) disturb(x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3);
    return true;
  }
  function dropKept(test) {
    let n = 0;
    for (let i = kept.length - 1; i >= 0; i--) {
      const r = kept[i];
      if (!test(r)) continue;
      kept.splice(i, 1);
      if (r.obj.parent) r.obj.parent.remove(r.obj);
      r.obj.traverse(function (m) { if (m.isMesh && m.geometry && !m.geometry._shared) m.geometry.dispose(); });
      if (r.cols.length) removeCols(r.cols);
      n++;
    }
    return n;
  }

  function clear(owner) {
    const clearCells = owner != null ? new Map() : null;
    let cx0 = Infinity, cx1 = -Infinity, cz0 = Infinity, cz1 = -Infinity;
    if (owner != null) {
      for (let i = 0; i < kept.length; i++) {
        const r = kept[i];
        if (r.owner !== owner) continue;
        for (const c of r.cols) {
          if (c.minX < cx0) cx0 = c.minX; if (c.maxX > cx1) cx1 = c.maxX;
          if (c.minZ < cz0) cz0 = c.minZ; if (c.maxZ > cz1) cz1 = c.maxZ;
          if (c.y1 != null && isFinite(c.y1)) {
            for (let gx = Math.floor(c.minX / HF); gx <= Math.floor(c.maxX / HF); gx++)
              for (let gz = Math.floor(c.minZ / HF); gz <= Math.floor(c.maxZ / HF); gz++) clearCells.set(hk(gx, gz), [gx, gz]);
          }
        }
      }
    }
    dropKept(function (r) { return owner == null || r.owner === owner; });
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      if (owner != null && b.owner !== owner) continue;
      live.splice(i, 1); retire(b);
    }
    for (let i = frozenPending.length - 1; i >= 0; i--) {
      const b = frozenPending[i];
      if (owner != null && b.owner !== owner) continue;
      frozenPending.splice(i, 1); retire(b);
    }
    const gone = new Set();
    for (const bk of Array.from(buckets.values())) {
      if (owner != null && bk.owner !== owner) continue;
      for (const q of bk.parts) gone.add(q.id);
      bk.parts.length = 0; rebuildBucket(bk);
      const qi = dirtyQ.indexOf(bk); if (qi >= 0) dirtyQ.splice(qi, 1);
    }
    staticCount = Math.max(0, staticCount - gone.size);
    for (const id of gone) {
      if (clearCells) {
        const rec = recs.get(id);
        if (rec) {
          if (rec.minX < cx0) cx0 = rec.minX; if (rec.maxX > cx1) cx1 = rec.maxX;
          if (rec.minZ < cz0) cz0 = rec.minZ; if (rec.maxZ > cz1) cz1 = rec.maxZ;
          for (let i = 0; i < rec.hfs.length; i += 3) clearCells.set(hk(rec.hfs[i], rec.hfs[i + 1]), [rec.hfs[i], rec.hfs[i + 1]]);
        }
      }
      forgetRec(id);
    }
    {
      // every solid box this owner's pieces registered (colOf), out in place
      const ids = new Set();
      colOf.forEach(function (c, id) { if (owner == null || c.debrisOwner === owner) ids.add(id); });
      dropCols(ids);
    }
    if (owner != null) {
      const ks = hfOwned.get(owner);
      if (ks) {
        for (const k of ks) {
          const gx = (k >> 15) << 17 >> 17, gz = (k & 0x7fff) << 17 >> 17;
          clearCells.set(k, [gx, gz]);
        }
        hfOwned.delete(owner);
      }
      if (clearCells.size) restampCells(clearCells);
      if (isFinite(cx0)) disturb(cx0 - 0.3, cx1 + 0.3, cz0 - 0.3, cz1 + 0.3);
      else if (clearCells.size) gritDisturb(-Infinity, Infinity, -Infinity, Infinity);
    } else hfOwned.clear();
    if (owner != null && grit) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (const v of grit.variants) {
        let maxK = -1;
        for (let k = 0; k < v.slots.length; k++) { const q = v.slots[k]; if (q && q.owner === owner) { q.dead = true; v.slots[k] = null; v.im.setMatrixAt(k, zero); maxK = k; } }
        if (maxK >= 0) {
          const imM = v.im.instanceMatrix;
          if (imM.clearUpdateRanges) { imM.clearUpdateRanges(); imM.addUpdateRange(0, (maxK + 1) * 16); }
          imM.needsUpdate = true;
        }
      }
    }
    if (owner != null && glintSys) {
      let maxG = -1;
      for (let i = 0; i < glintSys.n; i++) {
        const m = glintSys.motes[i];
        if (m && m.owner === owner) { glintSys.motes[i] = null; glintSys.pos[i * 3 + 1] = -9999; glintSys.alpha[i] = 0; maxG = i; }
      }
      if (maxG >= 0) {
        const ga = glintSys.g.attributes, cnt = maxG + 1;
        if (ga.position.clearUpdateRanges) {
          ga.position.clearUpdateRanges(); ga.position.addUpdateRange(0, cnt * 3);
          ga.aAlpha.clearUpdateRanges(); ga.aAlpha.addUpdateRange(0, cnt);
        }
        ga.position.needsUpdate = true; ga.aAlpha.needsUpdate = true;
      }
    }
    if (owner == null) {
      hf.clear();
      // nothing settled is left, so nothing may still be looked up
      recs.clear(); stampIdx.clear(); recIt = null; disturbed.length = 0;
      if (grit) for (const v of grit.variants) {
        const zero = new THREE.Matrix4().makeScale(0, 0, 0);
        for (let k = 0; k < v.slots.length; k++) { v.slots[k] = null; v.im.setMatrixAt(k, zero); }
        const imM = v.im.instanceMatrix;
        if (imM.clearUpdateRanges) { imM.clearUpdateRanges(); imM.addUpdateRange(0, v.slots.length * 16); }
        imM.needsUpdate = true;
      }
      if (grit) { grit.moving.length = 0; grit.burning.length = 0; }
      if (glintSys) {
        glintSys.motes.fill(null); glintSys.pos.fill(-9999); glintSys.alpha.fill(0);
        const ga = glintSys.g.attributes;
        if (ga.position.clearUpdateRanges) {
          ga.position.clearUpdateRanges(); ga.position.addUpdateRange(0, glintSys.n * 3);
          ga.aAlpha.clearUpdateRanges(); ga.aAlpha.addUpdateRange(0, glintSys.n);
        }
        ga.position.needsUpdate = true; ga.aAlpha.needsUpdate = true;
      }
    }
  }
  /* Haul off every piece within r of (x,z) — live bodies, frozen rubble,
     grit, colliders and the height-field under them. A crew clearing a lot. */
  function clearNear(x, z, r) {
    const r2 = r * r, inR = (px, pz) => (px - x) * (px - x) + (pz - z) * (pz - z) <= r2;
    let n = dropKept(function (k) { return inR(k.x, k.z); });
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i], p = b.mesh.position;
      if (!inR(p.x, p.z)) continue;
      live.splice(i, 1); retire(b); n++;
    }
    for (let i = frozenPending.length - 1; i >= 0; i--) {
      const b = frozenPending[i], p = b.mesh.position;
      if (!inR(p.x, p.z)) continue;
      frozenPending.splice(i, 1); retire(b);
    }
    const gone = new Set();
    for (const bk of buckets.values()) {
      const before = bk.parts.length;
      bk.parts = bk.parts.filter((q) => { if (inR(q.x, q.z)) { gone.add(q.id); return false; } return true; });
      if (bk.parts.length !== before && !bk.dirty) { bk.dirty = true; dirtyQ.push(bk); }
    }
    staticCount = Math.max(0, staticCount - gone.size);
    for (const id of gone) forgetRec(id);
    n += gone.size;
    // the height-field is hashed, so walk the covered cells directly
    for (let gx = Math.floor((x - r) / HF); gx <= Math.floor((x + r) / HF); gx++)
      for (let gz = Math.floor((z - r) / HF); gz <= Math.floor((z + r) / HF); gz++)
        hf.delete(hk(gx, gz));
    gritDisturb(x - r, x + r, z - r, z + r);
    if (grit) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (const v of grit.variants) {
        let maxK = -1;
        for (let k = 0; k < v.slots.length; k++) {
          const q = v.slots[k];
          if (q && inR(q.x, q.z)) { q.dead = true; v.slots[k] = null; v.im.setMatrixAt(k, zero); maxK = k; }
        }
        if (maxK >= 0) {
          const imM = v.im.instanceMatrix;
          if (imM.clearUpdateRanges) { imM.clearUpdateRanges(); imM.addUpdateRange(0, (maxK + 1) * 16); }
          imM.needsUpdate = true;
        }
      }
    }
    if (glintSys) {
      let maxG = -1;
      for (let i = 0; i < glintSys.n; i++) {
        const m = glintSys.motes[i];
        if (m && inR(m.x, m.z)) { glintSys.motes[i] = null; glintSys.pos[i * 3 + 1] = -9999; glintSys.alpha[i] = 0; maxG = i; }
      }
      if (maxG >= 0) {
        const ga = glintSys.g.attributes, cnt = maxG + 1;
        if (ga.position.clearUpdateRanges) {
          ga.position.clearUpdateRanges(); ga.position.addUpdateRange(0, cnt * 3);
          ga.aAlpha.clearUpdateRanges(); ga.aAlpha.addUpdateRange(0, cnt);
        }
        ga.position.needsUpdate = true; ga.aAlpha.needsUpdate = true;
      }
    }
    dropCols(gone);
    return n;
  }
  /* One owner's settled pieces, kept to the newest `keep`, and any older than
     maxAge seconds dropped once the lens is 30 m off them (a street swept of
     the protest's boards, piece by piece, not all at once like clear(owner)).
     Returns how many went. */
  function trim(owner, keep, maxAge) {
    if (owner == null) return 0;
    const seen = new Map();
    for (const bk of buckets.values()) {
      if (bk.owner !== owner) continue;
      for (const q of bk.parts) if (!q.perm && !seen.has(q.id)) seen.set(q.id, q);
    }
    if (!seen.size) return 0;
    const list = Array.from(seen.values()).sort((a, b) => b.t - a.t);
    const drop = new Set();
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      // (not while one looks at it: over the count they lie on, up to twice as many)
      if (i >= 2 * keep || (i >= keep || maxAge > 0 && nowT - q.t > maxAge) && CBZ.unseen({ x: q.x, y: q.y || 0, z: q.z, r: 0.6, h: 0.5 })) drop.add(q.id);
    }
    if (!drop.size) return 0;
    for (const bk of buckets.values()) {
      if (bk.owner !== owner) continue;
      const before = bk.parts.length;
      bk.parts = bk.parts.filter((q) => !drop.has(q.id));
      if (bk.parts.length !== before && !bk.dirty) { bk.dirty = true; dirtyQ.push(bk); }
    }
    staticCount = Math.max(0, staticCount - drop.size);
    evictRecs(drop);
    return drop.size;
  }
  // a fresh scene (mode switch) drops the old pools: they belong to its scene
  function hardReset() {
    clear();
    recs.clear(); stampIdx.clear(); recIt = null; disturbed.length = 0; laterQ.length = 0;
    warmGen++;                       // (the pools are gone: the warm set builds them again)
    if (grit) { for (const v of grit.variants) { if (v.im.parent) v.im.parent.remove(v.im); v.im.geometry.dispose(); } grit = null; }
    if (glintSys) { if (glintSys.pts.parent) glintSys.pts.parent.remove(glintSys.pts); glintSys.g.dispose(); glintSys = null; }
  }

  /* ---- THE AUDIT: nothing hangs, nothing streaks, nothing in orbit --------
     audit({gap, fast, high}) over everything THIS file holds:
       floating   settled pieces (frozen rubble, sleepers) more than `gap` m
                  over whatever could hold them, plus resting grit with
                  nothing under it
       fast       live pieces moving faster than `fast` m/s (default 30)
       high       pieces more than `high` m over the terrain (default 120)
     CBZ.debrisAudit(o) adds every other system that owns loose pieces
     (CBZ.debrisAuditSources: collapse.js's structural bodies, the island's
     roof check, the tsunami field...) into one report with the same keys. */
  function terrainAt(x, z) {
    let g = null;
    try {
      const A = CBZ.surv && CBZ.surv.arena;
      if (A && A.groundHeightAt && CBZ.game && CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode)) g = A.groundHeightAt(x, z);
      else if (CBZ.groundAt) g = CBZ.groundAt(x, z);
    } catch (e) { g = null; }
    return isFinite(g) ? g : floorAt(x, z, 1e4);
  }
  function audit(o) {
    o = o || {};
    const fastV = o.fast || 30, high = o.high || 120;
    const u = unsupported({ gap: o.gap || 0.5 });
    const out = { live: live.length, asleep: 0, frozen: recs.size, kept: kept.length,
      floating: u.air, worstGap: u.worst, floatList: u.list.slice(0, 8),
      fast: 0, maxSpeed: 0, high: 0, maxHeight: 0, fastList: [], highList: [],
      gritAloft: 0, gritFloating: 0, gritForced: gritForced, gritWoken: gritWoken, media: Array.from(media.keys()) };
    for (const b of live) {
      if (b.asleep) out.asleep++;
      const p = b.mesh.position, sp = b.v.length();
      if (sp > out.maxSpeed) out.maxSpeed = +sp.toFixed(1);
      if (sp > fastV) { out.fast++; if (out.fastList.length < 6) out.fastList.push({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), v: +sp.toFixed(1), owner: b.owner }); }
      const h = p.y - terrainAt(p.x, p.z);
      if (h > out.maxHeight) out.maxHeight = +h.toFixed(1);
      if (h > high) { out.high++; if (out.highList.length < 6) out.highList.push({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), h: +h.toFixed(1), owner: b.owner }); }
    }
    for (const r of recs.values()) {
      const h = r.low - terrainAt(r.x, r.z);
      if (h > out.maxHeight) out.maxHeight = +h.toFixed(1);
      if (h > high) out.high++;
    }
    if (grit) for (const v of grit.variants) for (const q of v.slots) {
      if (!q || q.dead) continue;
      const h = q.y - terrainAt(q.x, q.z);
      if (h > out.maxHeight) out.maxHeight = +h.toFixed(1);
      if (h > high) out.high++;
      if (q.mv) { out.gritAloft++; continue; }
      const fl = floorAt(q.x, q.z, q.y + 0.3), hh = hfAt(q.x, q.z);
      const sup = Math.max(fl, hh <= q.y + 0.1 ? hh : -Infinity);
      if (q.y - q.s * q.rest - sup > 0.5) { out.gritFloating++; if (out.floatList.length < 8) out.floatList.push({ grit: q.V.fam, x: +q.x.toFixed(1), y: +q.y.toFixed(1), z: +q.z.toFixed(1), sup: +sup.toFixed(2), fl: +fl.toFixed(2), t: +q.t.toFixed(1), owner: q.owner }); }
    }
    out.floating += out.gritFloating;
    return out;
  }
  /* THE TREES (2026-10-19, owner: "after a tsunami, trees and other things
     stay FLOATING in the air"). None of the island's ~330 trees is a piece
     of this sim or any source's, so nothing counted one: the tsunami's log,
     the tornado's hinge, the hurricane's windthrow and the match reset all
     move the real trunk and crown meshes, and a tree left hanging was
     invisible to every audit. Asked here of the trees themselves, by the
     same law as the grit: the trunk's lowest point over what it stands on
     (the floor under it, or rubble), and a crown torn off its trunk over
     the same. A crown still on its trunk is held by it. */
  const _tbT = new THREE.Box3(), _tbF = new THREE.Box3();
  /* NOT DRAWN IS NOT GONE (2026-12-06). core/farcull.js stops drawing what
     stands past the fog by setting visible = false on it, one root child at
     a time, and nothing else: the trunk still stands there and still holds
     its crown. Read as "gone", it made a crown in the air of every far tree
     whose trunk the cull had hidden and whose crown it had not: the far
     islets' palms after every hurricane (the storm moves a crown's position
     but only turns its trunk, and the cull takes a mesh whose position moved
     for a moving actor and draws it again for good), and any tree whose
     crown's 4-5 m sphere reaches back inside the cull line while its trunk's
     half-metre one does not. Only what the cull hid counts as still there;
     what a disaster hid (a topped palm's crown, a stripped one) is gone. */
  function goneUp(o) {
    for (let a = o; a; a = a.parent) if (a.visible === false && !(CBZ.farcullHides && CBZ.farcullHides(a))) return true;
    return false;
  }
  /* WATER HOLDS UP WHAT FLOATS IN IT. A log riding the backwash is the
     tsunami field's (it counts it `afloat`), not a tree hanging over the
     street: the surface of any water medium (the run-up sheet) or the sea
     that stands over its lowest point is what it lies on. */
  function waterSurfAt(x, y, z) {
    let s = -Infinity;
    for (const fn of media.values()) {
      if (!sampleMedium(fn, x, y, z)) continue;
      if (_md.rho >= 500 && _md.surf != null && isFinite(_md.surf) && _md.surf > s) s = _md.surf;
    }
    try { if (CBZ.survSeaHeightAt) { const sy = CBZ.survSeaHeightAt(x, z); if (isFinite(sy) && sy > s) s = sy; } } catch (e) {}
    return s;
  }
  function treeSupportUnder(box) {
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    const fl = floorAt(cx, cz, box.min.y + 0.3), hh = hfAt(cx, cz);
    const ws = waterSurfAt(cx, box.min.y, cz);
    // (a log riding the surface bobs a hand over it: within half a metre is in it)
    return Math.max(fl, hh <= box.min.y + 0.1 ? hh : -Infinity, ws > box.min.y - 0.5 ? ws : -Infinity);
  }
  function treeAudit() {
    const A = CBZ.surv && CBZ.surv.arena;
    if (!A || !Array.isArray(A.flammable) || !A.flammable.length) return null;
    if (!(CBZ.game && CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode))) return null;
    const r = { floating: 0, fast: 0, high: 0, maxSpeed: 0, maxHeight: 0, trees: A.flammable.length, crowns: 0, moved: 0, list: [] };
    for (let i = 0; i < A.flammable.length; i++) {
      const t = A.flammable[i];
      const tr = t.trunk, fo = t.foliage;
      let trunkOn = false;
      if (tr && tr.parent && !goneUp(tr)) {
        tr.updateWorldMatrix(true, false);
        _tbT.setFromObject(tr);
        if (!_tbT.isEmpty()) {
          trunkOn = true;
          if (t._tsuUproot || Math.hypot((_tbT.min.x + _tbT.max.x) / 2 - t.x, (_tbT.min.z + _tbT.max.z) / 2 - t.z) > 1.5) r.moved++;
          /* ONE OWNER PER PIECE. An uprooted tree the tsunami field still
             carries is that field's log: it floats, piles on the wreckage
             under it (which this floor + rubble test cannot see) and is
             audited there (CBZ.debrisAuditSources.tsunami). Counted twice it
             was "hanging" whenever it lay on another log or rode the water. */
          if (t._tsuUproot && CBZ.tsuDebrisOwns && CBZ.tsuDebrisOwns(tr)) { r.carried = (r.carried || 0) + 1; continue; }
          const gap = _tbT.min.y - treeSupportUnder(_tbT);
          if (gap > r.maxHeight) r.maxHeight = +gap.toFixed(1);
          if (gap > 120) r.high++;
          if (gap > 0.5) { r.floating++; if (r.list.length < 6) r.list.push({ tree: i, part: "trunk", x: +t.x.toFixed(1), z: +t.z.toFixed(1), y: +_tbT.min.y.toFixed(2), gap: +gap.toFixed(2) }); }
        }
      }
      if (fo && fo.parent && !goneUp(fo)) {
        /* ONE OWNER PER PIECE, the vortex's too: a crown the tornado tore off
           is its flyer while it flies and its parked piece once it lies (on
           a roof, a deck, the ground), and systems/tornado.js audits it there
           with the roofs and decks it can land on. This floor test cannot
           see a roof, and a crown in flight is not resting on anything. */
        if (CBZ.tornado && CBZ.tornado.carries && CBZ.tornado.carries(fo)) { r.carried = (r.carried || 0) + 1; continue; }
        fo.updateWorldMatrix(true, false);
        _tbF.setFromObject(fo);
        if (_tbF.isEmpty()) continue;
        if (trunkOn && _tbF.intersectsBox(_tbT.expandByScalar(1.0))) continue;   // held by its trunk
        r.crowns++;
        const gap = _tbF.min.y - treeSupportUnder(_tbF);
        if (gap > 120) r.high++;
        if (gap > 0.5) { r.floating++; if (r.list.length < 6) r.list.push({ tree: i, part: "crown", x: +t.x.toFixed(1), z: +t.z.toFixed(1), y: +_tbF.min.y.toFixed(2), gap: +gap.toFixed(2) }); }
      }
    }
    return r;
  }
  const SOURCES = CBZ.debrisAuditSources || (CBZ.debrisAuditSources = {});
  if (!SOURCES.trees) SOURCES.trees = function () { return treeAudit(); };
  CBZ.debrisAudit = function (o) {
    o = o || {};
    const D = audit(o);
    const rep = { floating: D.floating, fast: D.fast, high: D.high, maxSpeed: D.maxSpeed, maxHeight: D.maxHeight,
      roofHover: 0, live: D.live, settled: D.frozen + D.kept, debris: D, sources: {} };
    for (const k in SOURCES) {
      let r = null;
      try { r = SOURCES[k](o); } catch (e) { r = { error: String(e && e.message || e) }; }
      if (!r) continue;
      rep.sources[k] = r;
      rep.floating += r.floating || 0;
      rep.fast += r.fast || 0;
      rep.high += r.high || 0;
      rep.roofHover += r.roofHover || 0;
      if (r.maxSpeed > rep.maxSpeed) rep.maxSpeed = r.maxSpeed;
      if (r.maxHeight > rep.maxHeight) rep.maxHeight = r.maxHeight;
    }
    // a hovering roof piece is a floating piece too
    rep.floating += rep.roofHover;
    return rep;
  };

  /* WHAT THIS MODULE FIRST DRAWS WHEN SOMETHING BREAKS (core/fxwarm.js, THE
     DECLARED WARM SETS). Every pool here is built by its first chip, mote or
     glint, so its program was linked, and its buffers sent, on the frame of
     the first shot, crash or blast: on the phone, the instanced glass
     (Phong, its own fresnel), the stone and metal chips,
     the glints, and the face / edge / core materials a broken pane or wall
     is cut into. The pools are built here ahead of that (hidden until
     used); the cut pieces are stood in for (position, normal, uv, colour:
     what cutMesh writes). */
  let warmGen = 0;
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    // Just the automobile glass programs. Leave the full family pools
    // and their GPU buffers to the ordinary debris pass.
    id: "road-glass", order: 6, upload: false,
    ready: function () { return !!(CBZ.scene && CBZ.game?.mode === "city" && CBZ.warmStandIn); },
    make: function () {
      const stand = CBZ.warmStandIn;
      return [ensureGlints().pts, stand(glassFaceMat(null), "nuc"), stand(glassEdgeMat(null), "nuc"), stand(ensureGrit().mats.glass, "nuc", "I")];
    },
  });
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "debris", order: 10,
    ready: function () { return !!CBZ.scene; },
    live: function () { return warmGen; },
    make: function () {
      const out = [];
      for (const name in FAM) { const pool = famPool(name); if (pool) for (let i = 0; i < pool.length; i++) out.push(pool[i].im); }
      const S0 = ensureGlints();
      if (S0) out.push(S0.pts);
      const stand = CBZ.warmStandIn;
      if (stand) out.push(stand(glassFaceMat(null), "nuc"), stand(glassEdgeMat(null), "nuc"), stand(coreMat(), "nuc"));
      return out;
    },
  });

  CBZ.debris = {
    medium(id, fn) { if (typeof fn === "function") media.set(id, fn); else media.delete(id); return media.size; },
    media: () => Array.from(media.keys()),
    // the highest water surface standing at (x, z) for a point at height y:
    // any water medium (the run-up sheet, a flood) or the sea (-Infinity: dry)
    waterTop: (x, y, z) => waterSurfAt(x, y, z),
    // every live body (strike passes: a falling piece that reaches a person)
    forEachLive(fn) { for (let i = 0; i < live.length; i++) { try { fn(live[i]); } catch (e) {} } },
    audit,
    LIMITS: { V_MAX, V_UP, W_MAX, A_MEDIUM, CEIL, ALT_MAX },
    shatter,
    shatterBox: (box, material, o) => shatter({ box, material }, o),
    // the visible facade skin of a wall, as a shared material (see SKINS)
    skinMat,
    // hand an existing part (a door, a bumper, a lamp head) to the rigid-body
    // sim whole: its own geometry becomes the body, the original is hidden
    adopt: (obj, o) => shatter(obj, Object.assign({ whole: "one", launch: false, grit: false, dust: false }, o || {})),
    // SETTLE an existing part where it lies: its own geometry is baked
    // straight into the merged static rubble (one draw per material per
    // cell, a solid box, the height-field raised so the next piece piles on
    // it), exactly as a live piece is when it comes to rest. city/collapse.js
    // hands every structural chunk that has stopped moving here.
    bake: (obj, o) => shatter(obj, Object.assign({ whole: "one", launch: false, grit: false, dust: false, settle: true }, o || {})),
    pile,
    /* A shared irregular broken-chunk geometry (~1 m across, convex, cut by
       the same clipper) for SCENERY rubble authored at build time — a
       derelict parapet, a gabion's fill. Scale it per axis like a box.
       Shared: never dispose it. i picks one of 6 variants. */
    chunkGeo(i) {
      if (!chunkGeos) {
        chunkGeos = [];
        for (let v = 0; v < 6; v++) { const g = stoneGeo(); g._shared = true; chunkGeos.push(g); }
      }
      return chunkGeos[Math.abs(i | 0) % chunkGeos.length];
    },
    chips,
    /* ONE loose bit thrown exactly so: bit(x, y, z, {shape: 'flake'|'plank'|
       'plate'|'stone'|'clod'|'shard', color, size (m), vel {x,y,z}, beta
       (wind grip, 1/m; the shape's own by default), owner, count}). It is
       the same instanced grit every other bit is: gravity, the fluids, the
       floor, rest, the reset. */
    bit(x, y, z, o) {
      o = o || {};
      return spawnGrit(x, y, z, { kind: o.kind || "concrete", shape: o.shape || "stone", color: o.color, count: o.count || 1,
        size: o.size || 0.3, exact: o.exact !== false, vel: o.vel || { x: 0, y: 0, z: 0 }, beta: o.beta, owner: o.owner, power: 1, spread: o.spread || 0.5,
        burn: o.burn, burnFrac: o.burn > 0 ? 1 : 0, fires: o.fires || 0 });
    },
    wreckage,
    dust: (x, y, z, o) => dust(x, y, z, o),
    glints: (x, y, z, o) => spawnGlints(x, y, z, o),
    glassSpray,
    glassMaterials: { face: glassFaceMat, edge: glassEdgeMat, applyFresnel: applyGlassFresnel, sync: syncGlassUniforms },
    kindOf,
    tag(obj, kind) { if (obj) { if (obj.userData) obj.userData.debrisKind = kind; else if (obj.material) obj.material.userData.debrisKind = kind; } return obj; },
    clear, clearNear, trim, reset: hardReset,
    impulse,
    kilos, kick,
    later,
    update,
    KINDS,
    keep, unkeep, disturb,
    unsupported,
    // would a piece this size cover a pixel from the camera? / what `optional` breaks came to
    seen, worth: worthStat,
    stats() {
      let tris = 0; for (const bk of buckets.values()) for (const q of bk.parts) tris += q.p.length / 9;
      let gritLive = 0; if (grit) for (const v of grit.variants) for (const s of v.slots) if (s) gritLive++;
      let asleep = 0; for (const b of live) if (b.asleep) asleep++;
      return { live: live.length, asleep, static: staticCount, kept: kept.length, watched: recs.size, revived: revivedN, dissolved: dissolvedN, buckets: buckets.size, bucketAppends: bucketStat.appends, bucketRebuilds: bucketStat.rebuilds, staticTris: tris, grit: gritLive,
        caps: { live: LIVE_CAP, static: STATIC_CAP, grit: GRIT_CAP, perCall: PER_CALL_CAP }, device: DEVICE };
    },
    // test hooks (node checks drive the fracture without a scene)
    _internal: { stepBody, addBody, live, lcSegment, lcPushOut, wallHit, tickAsleep, sleepBody, boxTris, clipSolid, fractureComponent, snapComponent, volumeOf, soupBounds, buildPiece, S, kindOf },
  };
})();
