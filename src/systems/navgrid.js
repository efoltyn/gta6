/* ============================================================
   systems/navgrid.js — CBZ.navGrid: ONE WALKABILITY GRID, ONE A*, AND THE
   FOLLOWER THAT TURNS A GOAL INTO A WALK. Every mode, every cast.

   OWNER (2026-08-19): "If you're fixing running into things can you fix the
   logic root or lack why gang city ncs often run into walls instead of
   breaking infra jumping thru or SIMPLY BUMPING AND ADJUSTING OR BEING
   SMARTER ... my vision with npc war."

   The root is one sentence long and it is the same sentence in both games:
   EVERY MOVER IN THIS ENGINE WALKS A STRAIGHT LINE AT A POINT, and until this
   file nothing anywhere answered the question "and what if a building is in
   the way". The prison proved it first (systems/prisonnav.js, now folded in
   here); the city measures WORSE, because the city is made of blocks:

     escape mode, four blocks of the day   7% / 15% / 20% / 24% of attempted
                                           movement stalled against geometry
     city mode, calm street, 683 peds      56% stalled, 37 bodies grinding
                                           more than 1.5 s of a 10 s sample

   Fifty-six per cent. A gang enforcer with his goal four metres away and a
   wall between, standing in it for the whole sample. Two soldiers doing the
   same. Office workers 250 m from a goal on the far side of three city blocks,
   walking into the same facade for ten seconds. What city/peds.js has instead
   is a 0.45 s stuck timer that either SIDESTEPS at random or throws the errand
   away and rolls a new one — which is exactly the "these r dumb" the owner is
   describing: a body with no memory of what it just failed at, re-deciding
   twice a second, forever.

   WHAT IS ACTUALLY SHARED. A grid of walkable squares, an A* over it, a line
   test, and a follower that hands a mover one waypoint at a time and gets out
   of the way the moment the goal is in plain sight. Two things that are NOT
   shared, and are options instead:

     · THE WINDOW. The prison is 252 m square: one grid covers the world and
       is built in 0.3 ms. The city is EIGHT KILOMETRES with 123,072 colliders,
       and a global 0.4 m grid would be 400 million cells. So the city gets a
       320 m window that follows the player — everything anyone can see, plus
       margin — rebuilt when he leaves the middle of it, and built ACROSS
       FRAMES (a fixed box budget per frame, into a shadow buffer, swapped in
       when complete) so no rebuild is ever a hitch. Measured: 9,590 colliders
       in a city window, ~13 ms of marking, spread over four frames.
     · WHAT COUNTS AS A BODY. The prison's actors keep position on
       `group.position` and the errand in `target`; a city ped keeps it on
       `pos` and `target`. The follower takes both as arguments and neither
       cast has to change shape.

   THE POINT OF ALL OF IT, in the owner's words: NPC war. Two crews fighting
   across a block only reads as a war if the bodies GO somewhere — round the
   corner, through the door, into the lot — instead of pressing into the back
   of a building because their enemy is on the other side of it.

   Flags: CONFIG.PRISON_NAV_V1, CONFIG.CITY_NAV_V1 (either off = that mode's
   movers get their old straight line back). Gates: tools/prison-nav-check.mjs,
   tools/city-nav-check.mjs.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const STEP = 0.4;            // grid cell, metres
  const BODY_R = 0.42;         // walls are grown by this: a free cell fits a man
  const FOOT = 0.25;           // matches actorcollide: a kerb is stepped, not walled
  const HEAD = 1.7;            // ... and a body is this tall

  // ---- 1. THE WINDOW -----------------------------------------------------
  // A built grid covers a square of the world. Ask for one with focus(); it is
  // rebuilt only when the ask leaves the middle of what is already built.
  let nx = 0, nz = 0, oX = 0, oZ = 0, half = 0;
  let blocked = null;
  /* DOORS ARE NOT WALLS (systems/bodydoors.js). A collider tagged as a door
     (`_bd`) is not marked in `blocked`: its cells go in a door layer (`dgrid`,
     the door's index + 1 into `dcols`), and a door cell is open for the body
     being planned for exactly when bodyDoors says he may pass it (it stands
     open, or it is his to open). So a man routes THROUGH the Oval Office door
     he will open on the way and AROUND a flat whose key he does not carry,
     and a cell front stays a wall to every inmate. */
  let dgrid = null, dcols = [];
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { blocked = dgrid = null; dcols = []; version++; job = rjob = RM = null; });          // (the jail is taken down: core/prisonlazy.js)
  let planActor = null;
  function doorOk(k) {
    const c = dcols[k - 1];
    const B = CBZ.bodyDoors;
    if (!c || !B) return false;
    return B.passable(planActor, c);
  }
  /* THE COARSE TIER. A city goal is two hundred metres away and A* on 0.4 m
     cells cannot see that far for any affordable number of nodes: 12,000 nodes
     is a 44 m square, so every long ask came back PARTIAL — and a partial
     route heads for "the reachable cell nearest the goal", which on the wrong
     side of a city block IS THE WALL FACING IT. Measured: 343 of 418 city
     plans partial, bodies walking to the back of a building and pressing.
     So a long ask is answered on a 4x downsample of the same window (1.6 m
     cells, an eighth of the nodes for the same distance) and the answer is
     then string-pulled against the FINE grid, which is what keeps the legs
     honest. A coarse cell is open when ANY fine cell in it is open: better to
     propose a line the fine test then rejects than to quantise a doorway shut
     and call the far side unreachable. */
  const COARSE = 4;                      // fine cells per coarse cell
  const CSTEP = STEP * COARSE;
  /* WHEN a coarse answer is the right answer is a property of the WORLD, not
     of this file. The prison is 250 m of dense interior: fine A* reaches every
     corner of it inside the node budget, and routing it coarsely measurably
     hurt (curfew went 1% -> 14% stalled, seven bodies grinding). The city is
     eight kilometres of blocks where a fine search cannot see past forty
     metres. So the caller sets it on the window it asks for; Infinity means
     "never go coarse". */
  let coarseOver = Infinity;
  let coarse = null, cnx = 0, cnz = 0;
  /* A COARSE CELL IS NOT ONE PLACE. "Open when any fine cell is open" made a
     1.6 m square with a park rail (or any thin wall, partition or fence)
     through it ONE node, entered on one side of the rail and left on the
     other: every coarse plan past 34 m walked straight through low rails
     (measured: 8 of 8 long plans across a park railing). So each coarse cell
     is split into the 4-connected pieces of its open fine cells (`ccomp`,
     up to four; a fifth merges into the fourth), a coarse node is one PIECE,
     and two pieces of neighbouring cells are joined only where a fine cell of
     one touches a fine cell of the other. `crep` is each piece's standing
     cell, the waypoint the walk is pulled through: which of the coarse cell's
     sixteen it is, 255 for none (repOf gives the fine cell). */
  let ccomp = null, crep = null;
  function repOf(n) {
    const r = crep[n]; if (r === 255) return -1;
    const c = n >> 2;
    return (((c / cnx) | 0) * COARSE + ((r / COARSE) | 0)) * nx + (c % cnx) * COARSE + r % COARSE;
  }
  let version = 0, builtCols = -1, builtT = -1e9, buildMs = 0, builds = 0;
  let cx0 = 0, cz0 = 0;                       // centre of the built window

  // a rebuild in progress: marking runs across frames into a shadow buffer
  let job = null;
  const BOX_BUDGET = 1000;     // colliders marked per frame while rebuilding
  const _boxes = [];

  const ix = (x) => ((x - oX) / STEP) | 0;
  const iz = (z) => ((z - oZ) / STEP) | 0;
  const cx = (i) => oX + (i + 0.5) * STEP;
  const cz = (k) => oZ + (k + 0.5) * STEP;

  function gather(centreX, centreZ, reach, out) {
    out.length = 0;
    if (CBZ.queryCollidersNear) {
      CBZ.queryCollidersNear(centreX, centreZ, reach + 4, out);
      return out;
    }
    const cols = CBZ.colliders || [];
    const cityOn = !CBZ.game || CBZ.game.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if ((c._city && !cityOn) || (c._prison && !prisonOn)) continue;
      if (c.maxX < centreX - reach || c.minX > centreX + reach) continue;
      if (c.maxZ < centreZ - reach || c.minZ > centreZ + reach) continue;
      out.push(c);
    }
    return out;
  }

  let shadowBuf = null, shadowDbuf = null;
  let _lastColLen = -1, _cachedStaticCols = 0;
  function countStaticCols() {
    const cols = CBZ.colliders || [];
    if (cols.length === _lastColLen) return _cachedStaticCols;
    let n = 0;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c._bd || c.door) continue;
      n++;
    }
    _lastColLen = cols.length;
    _cachedStaticCols = n;
    return n;
  }

  function startBuild(centreX, centreZ, reach) {
    const w = Math.max(1, Math.ceil((reach * 2) / STEP));
    const len = w * w;
    const buf = (job && job.buf && job.buf.length === len) ? job.buf
      : (shadowBuf && shadowBuf.length === len && shadowBuf !== blocked) ? shadowBuf
      : new Uint8Array(len);
    buf.fill(0);
    // (the door layer is made at the first door marked, doorLayer: a window without one has none)
    const dbuf = (job && job.dbuf && job.dbuf.length === len) ? job.dbuf
      : (shadowDbuf && shadowDbuf.length === len && shadowDbuf !== dgrid) ? shadowDbuf
      : null;
    if (dbuf) dbuf.fill(0);
    shadowBuf = buf;
    shadowDbuf = dbuf;
    /* A WINDOW IS WALKED FIELD BY FIELD. All its colliders were asked for in one go
       (9,590 downtown, 4 ms in the step a rebuild began, and a list of them kept until
       it was done); each field's are asked for in the step that marks them. (A wall that
       stands in two fields is marked twice: the same wall.) */
    const G = CBZ.queryCollidersInto ? Math.max(1, Math.round((reach + 4) / 20)) : 1;
    job = {
      buf: buf, dbuf: dbuf, doors: [], n: w, oX: centreX - reach, oZ: centreZ - reach,
      cx: centreX, cz: centreZ, half: reach, G: G, i: 0, row: -1, ms: 0,
    };
  }

  // door di's cells go in here: one byte a cell up to 255 doors in the window, two past that
  function doorLayer(J, di) {
    let d = J.dbuf;
    if (!d) d = J.dbuf = di > 255 ? new Uint16Array(J.n * J.n) : new Uint8Array(J.n * J.n);
    else if (di > 255 && d.BYTES_PER_ELEMENT === 1) d = J.dbuf = new Uint16Array(d);
    return d;
  }

  /* A DOORWAY IS A LANE. Walls are grown by BODY_R so a free cell fits a
     man; an interior door is 0.9-1.3 m, so its two jambs grown by 0.42 m met
     in the middle and every office door in the city was a solid wall to the
     planner, open or shut (measured: the Cabinet Room's open 1.1 m door,
     routed six waypoints round the building). Every door the body layer
     knows (systems/bodydoors.js), open or shut, gets its centre line cut back
     through the inflation: cells within the opening, short of the jambs by a
     body radius, and a body-width either side of the leaf, are open floor
     gated by that door (dgrid), which is exactly what a man walking through
     it needs. */
  const _dw = [];
  function carveDoorways(J) {
    const B = CBZ.bodyDoors;
    if (!B || !B.near) return;
    const N = J.n, buf = J.buf;
    B.near(J.cx, J.cz, J.half + 2, _dw);
    for (let q = 0; q < _dw.length; q++) {
      const c = _dw[q];
      if (c.y0 != null && (c.y0 >= HEAD || c.y1 <= FOOT)) continue;      // another storey's door
      const w = c.maxX - c.minX, d = c.maxZ - c.minZ, alongX = w >= d;
      const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2;
      const half = Math.max(0.12, (alongX ? w : d) / 2 - 0.3);
      const deep = (alongX ? d : w) / 2 + BODY_R + STEP;
      let di = J.doors.indexOf(c) + 1;
      if (!di) { if (J.doors.length >= 65535) continue; di = J.doors.push(c); }
      const dbuf = doorLayer(J, di);
      const x0 = Math.max(0, ((mx - (alongX ? half : deep) - J.oX) / STEP) | 0), x1 = Math.min(N - 1, ((mx + (alongX ? half : deep) - J.oX) / STEP) | 0);
      const z0 = Math.max(0, ((mz - (alongX ? deep : half) - J.oZ) / STEP) | 0), z1 = Math.min(N - 1, ((mz + (alongX ? deep : half) - J.oZ) / STEP) | 0);
      for (let k = z0; k <= z1; k++) for (let j = x0; j <= x1; j++) {
        const ccx = J.oX + (j + 0.5) * STEP, ccz = J.oZ + (k + 0.5) * STEP;
        if (Math.abs((alongX ? ccx - mx : ccz - mz)) > half + STEP * 0.5) continue;
        buf[k * N + j] = 0; dbuf[k * N + j] = di;
      }
    }
    _dw.length = 0;
  }

  /* GROUND THAT IS GONE IS NOT A FLOOR. A sinkhole (world/sinkhole.js) or
     any other open hole publishes CBZ.navVoids = [{x, z, r}], and every cell
     inside one is blocked — nobody plans a walk across a 40 m drop. A moved
     CBZ.navVoidsVersion makes focus() rebuild, the same as a moved window. */
  let builtVoids = 0;
  function markVoids(J) {
    const V = CBZ.navVoids;
    builtVoids = CBZ.navVoidsVersion || 0;
    if (!V || !V.length) return;
    const N = J.n, buf = J.buf;
    for (let i = 0; i < V.length; i++) {
      const v = V[i];
      if (!v || !(v.r > 0)) continue;
      const R = v.r + BODY_R;
      const x0 = Math.max(0, ((v.x - R - J.oX) / STEP) | 0), x1 = Math.min(N - 1, ((v.x + R - J.oX) / STEP) | 0);
      const z0 = Math.max(0, ((v.z - R - J.oZ) / STEP) | 0), z1 = Math.min(N - 1, ((v.z + R - J.oZ) / STEP) | 0);
      for (let k = z0; k <= z1; k++) for (let j = x0; j <= x1; j++) {
        const cx = J.oX + (j + 0.5) * STEP - v.x, cz = J.oZ + (k + 0.5) * STEP - v.z;
        if (cx * cx + cz * cz < R * R) buf[k * N + j] = 1;
      }
    }
  }

  // one collider into the window being made
  function mark(c, J, cityOn, prisonOn) {
    const N = J.n, buf = J.buf, jx = J.oX, jz = J.oZ;
    // the same two skips CBZ.collide applies, so the grid agrees with the
    // wall resolver about what is actually solid for THIS body
    if ((c._city && !cityOn) || (c._prison && !prisonOn)) return;
    if (c.y0 != null && (c.y0 >= HEAD || c.y1 <= FOOT)) return;
    let x0 = ((c.minX - BODY_R - jx) / STEP) | 0, x1 = ((c.maxX + BODY_R - jx) / STEP) | 0;
    let z0 = ((c.minZ - BODY_R - jz) / STEP) | 0, z1 = ((c.maxZ + BODY_R - jz) / STEP) | 0;
    if (x1 < 0 || z1 < 0 || x0 >= N || z0 >= N) return;
    if (x0 < 0) x0 = 0; if (z0 < 0) z0 = 0;
    if (x1 >= N) x1 = N - 1; if (z1 >= N) z1 = N - 1;
    if (c._bd && J.doors.length < 65535) {
      const di = J.doors.indexOf(c) + 1 || J.doors.push(c);      // (it may stand in two fields)
      const dbuf = doorLayer(J, di);
      for (let k = z0; k <= z1; k++) {
        const row = k * N;
        for (let j = x0; j <= x1; j++) dbuf[row + j] = di;
      }
      return;
    }
    for (let k = z0; k <= z1; k++) {
      const row = k * N;
      for (let j = x0; j <= x1; j++) buf[row + j] = 1;
    }
  }
  /* One step's worth of the new window; true when it is finished. First the
     colliders, field by field (BOX_BUDGET); then the doorways and the holes;
     then the coarse map, ROWS of it a step. The last was one lump of 10 ms
     every eight seconds and whenever you had walked 67 m (phone profile,
     downtown, 2026-12-22). Nobody waits for it: the old window serves, and
     where there is none yet, or it is a small world whose walls just changed
     (`whole`), it is all done at once as before. */
  const ROWS = 20;
  function pumpBuild(whole) {
    const J = job; if (!J) return false;
    const now = () => (window.performance && performance.now) ? performance.now() : Date.now(), t0 = now();
    if (J.row < 0) {
      const cityOn = !CBZ.game || CBZ.game.mode === "city";
      const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
      const G = J.G, T = (J.half + 4) / G, all = G * G;
      let n = 0;
      while (J.i < all && (whole || n < BOX_BUDGET)) {
        const m = G > 1 ? CBZ.queryCollidersInto(J.cx + ((J.i % G) * 2 + 1 - G) * T, J.cz + (((J.i / G) | 0) * 2 + 1 - G) * T, T, _boxes) : gather(J.cx, J.cz, J.half, _boxes).length;
        for (let i = 0; i < m; i++) mark(_boxes[i], J, cityOn, prisonOn);
        n += m; J.i++;
      }
      // (the scratch list lets go at once: between builds it held every
      // collider of the last window, and through collider.ref the pieces a far
      // shell had already parked as numbers, 7 MB at the downtown spawn)
      _boxes.length = 0;
      J.ms += now() - t0;
      if (J.i < all) return false;
      J.row = 0;
      const CN = Math.ceil(J.n / COARSE);
      if (!sCoarse || sCoarse.length !== CN * CN || sCoarse === coarse) sCoarse = new Uint8Array(CN * CN);
      if (!sComp || sComp.length !== J.n * J.n || sComp === ccomp) sComp = new Uint8Array(J.n * J.n);
      if (!sRep || sRep.length !== CN * CN * 4 || sRep === crep) sRep = new Uint8Array(CN * CN * 4);
      sRep.fill(255); sComp.fill(255);
      carveDoorways(J); markVoids(J);
      if (!whole) { J.ms += now() - t0; return false; }
    }
    const CN = Math.ceil(J.n / COARSE), to = whole ? CN : Math.min(CN, J.row + ROWS);
    labelCoarse(J.buf, J.n, CN, J.row, to);
    J.row = to; J.ms += now() - t0;
    if (to < CN) return false;
    // swap the finished window in
    cnx = cnz = CN;
    const a = coarse, b = ccomp, d = crep; coarse = sCoarse; ccomp = sComp; crep = sRep; sCoarse = a; sComp = b; sRep = d;
    const prevBlocked = blocked, prevDgrid = dgrid;
    blocked = J.buf; dgrid = J.dbuf; dcols = J.doors; nx = nz = J.n; oX = J.oX; oZ = J.oZ;
    if (prevBlocked && prevBlocked !== blocked) shadowBuf = prevBlocked;
    if (prevDgrid && prevDgrid !== dgrid) shadowDbuf = prevDgrid;
    cx0 = J.cx; cz0 = J.cz; half = J.half;
    buildMs = J.ms; builds++; version++;
    builtCols = countStaticCols();
    builtT = CBZ.game ? (+CBZ.game.elapsed || 0) : 0;
    job = null;
    // (a phone keeps no second window by for the next one: 2.6 MB for the minutes between two)
    if (CBZ.isMobileDevice) shadowBuf = shadowDbuf = sCoarse = sComp = sRep = null;
    return true;
  }

  // split every coarse cell into its fine-connected pieces (see `ccomp`), rows
  // ck0..ck1 of them, and say which are open: one with a piece in it
  let sCoarse = null, sComp = null, sRep = null;            // the coarse map being made
  const _lq = new Int32Array(COARSE * COARSE);
  function labelCoarse(buf, N, CN, ck0, ck1) {
    const comp = sComp, rep = sRep;
    for (let ck = ck0; ck < ck1; ck++) for (let cj = 0; cj < CN; cj++) {
      const c = ck * CN + cj;
      const fx0 = cj * COARSE, fz0 = ck * COARSE;
      const fx1 = Math.min(N, fx0 + COARSE), fz1 = Math.min(N, fz0 + COARSE);
      // open ground (most of it): one piece, and nothing to look for
      if (fx1 - fx0 === COARSE && fz1 - fz0 === COARSE) {
        let shut = 0;
        for (let fz = fz0; fz < fz1; fz++) { const q = fz * N + fx0; shut += (buf[q] ? 1 : 0) + (buf[q + 1] ? 1 : 0) + (buf[q + 2] ? 1 : 0) + (buf[q + 3] ? 1 : 0); }
        if (!shut) {                                   // (2: wholly open, planPieces crosses it without a look at its squares)
          for (let fz = fz0; fz < fz1; fz++) { const q = fz * N + fx0; comp[q] = comp[q + 1] = comp[q + 2] = comp[q + 3] = 0; }
          rep[c * 4] = COARSE + 1; sCoarse[c] = 2; continue;
        }
        if (shut === COARSE * COARSE) { sCoarse[c] = 1; continue; }
      }
      const mx = fx0 + COARSE / 2 - 0.5, mz = fz0 + COARSE / 2 - 0.5;
      let label = 0;
      for (let fz = fz0; fz < fz1; fz++) for (let fx = fx0; fx < fx1; fx++) {
        const id0 = fz * N + fx;
        if (buf[id0] || comp[id0] !== 255) continue;
        const L = label < 4 ? label : 3;
        if (label < 4) label++;
        let qh = 0, qt = 0, best = rep[c * 4 + L], bestD = Infinity;
        if (best !== 255) {
          const bx = fx0 + best % COARSE, bz = fz0 + ((best / COARSE) | 0);
          bestD = (bx - mx) * (bx - mx) + (bz - mz) * (bz - mz);
        }
        comp[id0] = L; _lq[qt++] = id0;
        while (qh < qt) {
          const id = _lq[qh++], x = id % N, z = (id / N) | 0;
          const d = (x - mx) * (x - mx) + (z - mz) * (z - mz);
          if (d < bestD) { bestD = d; best = (z - fz0) * COARSE + x - fx0; }
          if (x > fx0 && !buf[id - 1] && comp[id - 1] === 255) { comp[id - 1] = L; _lq[qt++] = id - 1; }
          if (x + 1 < fx1 && !buf[id + 1] && comp[id + 1] === 255) { comp[id + 1] = L; _lq[qt++] = id + 1; }
          if (z > fz0 && !buf[id - N] && comp[id - N] === 255) { comp[id - N] = L; _lq[qt++] = id - N; }
          if (z + 1 < fz1 && !buf[id + N] && comp[id + N] === 255) { comp[id + N] = L; _lq[qt++] = id + N; }
        }
        rep[c * 4 + L] = best;
      }
      sCoarse[c] = label ? 0 : 1;
    }
  }

  const REBUILD_BACKSTOP = 8;   // seconds: catches a door that swapped in place
  /* focus(x, z, reach, opts) — "I need walkable answers around here."
     opts.watchColliders: rebuild when the collider COUNT changes (the prison,
       where every door open/close splices its wall in or out and the whole
       world is one cheap window). A city rebuilds on movement and the backstop
       instead: its collider count churns constantly and a 320 m window is not
       something to redo sixty times a second. */
  function focus(x, z, reach, opts) {
    const keep = reach * 0.42;            // leave the middle → time for a new one
    const watch = opts && opts.watchColliders;
    coarseOver = (opts && opts.coarseOver != null) ? opts.coarseOver : Infinity;
    rWant = !!(opts && opts.rooms);
    if (!rWant && RM) { RM = rjob = null; }
    const now = CBZ.game ? (+CBZ.game.elapsed || 0) : 0;
    // (with a new window under way there is nothing to ask: the walls were counted in every step of it)
    if (!job) {
      const colChanged = watch && countStaticCols() !== builtCols;
      const voidsChanged = (CBZ.navVoidsVersion || 0) !== builtVoids;
      const moved = Math.abs(x - cx0) > keep || Math.abs(z - cz0) > keep;
      let backstopDue = false;
      if (now < builtT) backstopDue = true;
      else if (now - builtT > REBUILD_BACKSTOP) {
        if (watch || voidsChanged || countStaticCols() !== builtCols) backstopDue = true;
        else builtT = now;
      }
      const stale = !blocked || half !== reach
        || moved
        || colChanged
        || voidsChanged
        || backstopDue;
      if (stale) startBuild(x, z, reach);
    }
    if (job) pumpBuild(!blocked || watch);   // a slice per frame; the old window still serves
    roomsPump();
    return !!blocked;
  }

  // ---- 2. QUERIES --------------------------------------------------------
  // Off-window is "not our business": the caller keeps whatever it was doing.
  function cellBlocked(j, k) {
    if (j < 0 || j >= nx || k < 0 || k >= nz) return false;
    const id = k * nx + j;
    return blocked[id] || (dgrid && dgrid[id] && !doorOk(dgrid[id]));
  }
  function standable(x, z) {
    return !blocked || !cellBlocked(ix(x), iz(z));
  }
  function inWindow(x, z) {
    return !!blocked && x > oX && x < oX + nx * STEP && z > oZ && z < oZ + nz * STEP;
  }

  // Is a straight walk from A to B blocked? Sampled on the grid, capped so a
  // long line cannot cost more than a short one — beyond the cap the answer is
  // "yes, plan a route", which is the safe direction to be wrong in.
  const LINE_CAP = 140;
  // `skip` metres of the start are not sampled. A body standing against a wall
  // is INSIDE the inflated band by design (the grid grows walls by a body
  // radius), so a line test that begins at his feet reports every direction
  // blocked, including the way out. Callers asking "can I walk from where I am
  // wedged to there" pass a skip; callers asking about open ground pass none.
  function lineBlocked(x0, z0, x1, z1, skip) {
    if (!blocked) return false;
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) return false;
    const steps = Math.ceil(len / (STEP * 0.85));
    if (steps > LINE_CAP) return true;
    const sx = dx / steps, sz = dz / steps;
    const from = skip > 0 ? Math.ceil((skip / len) * steps) : 0;
    let x = x0 + sx * from, z = z0 + sz * from;
    for (let s = from; s <= steps; s++) {
      if (cellBlocked(ix(x), iz(z))) return true;
      x += sx; z += sz;
    }
    return false;
  }

  /* ---- 2b. ROOMS -----------------------------------------------------------
     WHICH SIDE OF THE DOORS A PLACE IS ON. "Can he get there at all?" was only
     ever answered by a search that failed: twelve thousand squares for a man
     with an errand behind a corridor door, a walk to that door, and then him
     standing against it (prison, 2026-12-27: 604 of 1096 plans ended so, 25% of
     the cast's movement spent on doors that would not open for them). The floor
     is a few dozen rooms joined by doors. Each room gets a number once per
     window, a slice of rows a frame; whether a man can get from one to another
     is a walk over that little graph with the doors HE may pass open and the
     rest shut. Only for a window that asks for it (focus opts.rooms). */
  const R_ROWS = 64;
  let RM = null, rjob = null, rWant = false;
  function rootOf(P, i) { while (P[i] !== i) { P[i] = P[P[i]]; i = P[i]; } return i; }
  function roomsPump() {
    if (!rWant || !blocked) return;
    if (!rjob) {
      if (RM && RM.version === version) return;
      rjob = { version: version, buf: blocked, dbuf: dgrid, doors: dcols, n: nx, oX: oX, oZ: oZ, row: 0, count: 1,
        lab: (RM && RM.spare && RM.spare.length === nx * nz) ? RM.spare : new Uint16Array(nx * nz), par: new Int32Array(8192) };
    }
    const J = rjob, N = J.n, L = J.lab, g = J.buf, dg = J.dbuf;
    // the window under it was swapped and its buffer handed on: start again
    if (J.version !== version) { rjob = null; return; }
    const to = Math.min(N, J.row + R_ROWS);
    for (let k = J.row; k < to; k++) {
      const row = k * N;
      for (let j = 0; j < N; j++) {
        const id = row + j;
        if (g[id] || (dg && dg[id])) { L[id] = 0; continue; }
        const w = j ? L[id - 1] : 0, u = k ? L[id - N] : 0;
        if (w) {
          L[id] = w;
          if (u && u !== w) { const a = rootOf(J.par, w), b = rootOf(J.par, u); if (a !== b) { if (a < b) J.par[b] = a; else J.par[a] = b; } }
        } else if (u) L[id] = u;
        else if (J.count < 65535) {
          if (J.count >= J.par.length) { const big = new Int32Array(J.par.length * 2); big.set(J.par); J.par = big; }
          J.par[J.count] = J.count; L[id] = J.count++;
        } else L[id] = 0;
      }
    }
    J.row = to;
    if (to < N) return;
    // who each door stands between: rooms by their number, other doors as -index
    const joins = J.doors.map(() => []);
    const add = (d, v) => { const q = joins[d - 1]; if (q && q.indexOf(v) < 0) q.push(v); };
    for (let k = 0; k < N; k++) for (let j = 0, id = k * N; j < N; j++, id++) {
      const d = dg ? dg[id] : 0;
      if (!d || g[id]) continue;
      for (let e = 0; e < 4; e++) {
        const o = e === 0 ? (j ? id - 1 : -1) : e === 1 ? (j + 1 < N ? id + 1 : -1) : e === 2 ? id - N : id + N;
        if (o < 0 || o >= L.length || g[o]) continue;
        if (dg[o]) { if (dg[o] !== d) add(d, -dg[o]); } else if (L[o]) add(d, rootOf(J.par, L[o]));
      }
    }
    const of = new Map();                         // room -> the doors on it
    joins.forEach((q, i) => q.forEach((v) => { if (v > 0) { let a = of.get(v); if (!a) of.set(v, a = []); a.push(i + 1); } }));
    RM = { version: J.version, n: N, oX: J.oX, oZ: J.oZ, lab: L, par: J.par, doors: J.doors, joins: joins, of: of, spare: RM ? RM.lab : null };
    rjob = null;
  }
  // the room a point stands in: >0 a room, <0 a doorway (that door), 0 nowhere near a floor
  function roomAt(x, z, rings) {
    if (!RM) return 0;
    const N = RM.n, j = ((x - RM.oX) / STEP) | 0, k = ((z - RM.oZ) / STEP) | 0;
    if (j < 0 || k < 0 || j >= N || k >= N) return 0;
    const v = RM.lab[k * N + j];
    if (v) return rootOf(RM.par, v);
    for (let i = 0; i < RM.doors.length; i++) {    // stood in a doorway: the door itself
      const c = RM.doors[i];
      if (x > c.minX - 0.6 && x < c.maxX + 0.6 && z > c.minZ - 0.6 && z < c.maxZ + 0.6) return -(i + 1);
    }
    // against a wall, or on the furniture: the nearest floor
    for (let r = 1; r <= (rings || 5); r++) {
      let best = 0, bd = 1e9;
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r || j + a < 0 || j + a >= N || k + b < 0 || k + b >= N) continue;
        const q = RM.lab[(k + b) * N + j + a], d = a * a + b * b;
        if (q && d < bd) { bd = d; best = q; }
      }
      if (best) return rootOf(RM.par, best);
    }
    return 0;
  }
  let rSeen = new Set(), rQ = [];
  /* can this body walk from (x0,z0) to (x1,z1), opening only what is his to
     open? null while nobody knows yet (no window, not labelled) */
  function canReach(a, x0, z0, x1, z1) {
    if (!RM) return null;
    const from = roomAt(x0, z0), goal = roomAt(x1, z1);
    if (!from || !goal) return null;
    if (from === goal) return true;
    const was = planActor, B = CBZ.bodyDoors; planActor = a || null;
    rSeen.clear(); rQ.length = 0; rQ.push(from); rSeen.add(from);
    let hit = false;
    try {
      for (let h = 0; h < rQ.length && !hit; h++) {
        const v = rQ[h];
        const next = v > 0 ? RM.of.get(v) : RM.joins[-v - 1];
        if (!next) continue;
        for (let i = 0; i < next.length; i++) {
          const w = v > 0 ? -next[i] : next[i];
          if (rSeen.has(w)) continue;
          rSeen.add(w);
          if (w < 0 && !(B && B.passable(planActor, RM.doors[-w - 1]))) continue;
          if (w === goal) { hit = true; break; }
          rQ.push(w);
        }
      }
    } finally { planActor = was; }
    return hit;
  }

  /* `los` = "and he must be able to WALK there from (x,z) in a straight line".
     Without it the snap is a nearest-free-cell search and nothing more, which
     for a body pressed against a wall — every body the navigator is called for,
     since that is what being stuck IS — can hand back the free cell on the FAR
     SIDE of the wall he is leaning on. Measured: the first waypoint of a route
     0.6 m away, through 20 cm of concrete, walked at for as long as he lived.
     The goal end keeps the plain search: a goal legitimately sits inside the
     furniture sometimes, and the route should end at the near edge of it. */
  function nearestFreeIn(g, gn, gs, x, z, maxRings, los) {
    if (!g) return -1;
    const gi = (v, o) => ((v - o) / gs) | 0;
    const ctr = (i, o) => o + (i + 0.5) * gs;
    let j = gi(x, oX), k = gi(z, oZ);
    if (j < 0) j = 0; else if (j >= gn) j = gn - 1;
    if (k < 0) k = 0; else if (k >= gn) k = gn - 1;
    if (!g[k * gn + j]) return k * gn + j;
    const R = maxRings || 14;
    let fallback = -1;
    for (let r = 1; r <= R; r++) {
      for (let o = -r; o <= r; o++) {
        const cand = [[j + o, k - r], [j + o, k + r], [j - r, k + o], [j + r, k + o]];
        for (let q = 0; q < 4; q++) {
          const a = cand[q][0], b = cand[q][1];
          if (a < 0 || a >= gn || b < 0 || b >= gn) continue;
          const id = b * gn + a;
          if (g[id]) continue;
          if (!los) return id;
          if (fallback < 0) fallback = id;
          if (!lineBlocked(x, z, ctr(a, oX), ctr(b, oZ), 0.75)) return id;
        }
      }
    }
    return los ? fallback : -1;
  }
  function nearestFree(x, z, maxRings, los) {
    if (!blocked) return -1;
    let j = ix(x), k = iz(z);
    if (j < 0) j = 0; else if (j >= nx) j = nx - 1;
    if (k < 0) k = 0; else if (k >= nz) k = nz - 1;
    if (!blocked[k * nx + j]) return k * nx + j;
    const R = maxRings || 14;
    let fallback = -1;
    for (let r = 1; r <= R; r++) {
      for (let o = -r; o <= r; o++) {
        const cand = [[j + o, k - r], [j + o, k + r], [j - r, k + o], [j + r, k + o]];
        for (let q = 0; q < 4; q++) {
          const a = cand[q][0], b = cand[q][1];
          if (a < 0 || a >= nx || b < 0 || b >= nz) continue;
          const id = b * nx + a;
          if (blocked[id]) continue;
          if (!los) return id;
          if (fallback < 0) fallback = id;
          if (!lineBlocked(x, z, cx(a), cz(b), 0.75)) return id;
        }
      }
    }
    return los ? fallback : -1;
  }

  // ---- 3. A* -------------------------------------------------------------
  // Stamped visit marks instead of clearing 400k cells per plan; a binary heap
  // of (cell, score). Both are reused across plans — no per-plan allocation
  // beyond the returned point list.
  /* WHAT A SEARCH HAS SEEN. A search opens at most NODE_BUDGET squares and looks at
     their neighbours, some ten thousand of the city window's 640,000, and the cost, the
     parent and the mark of every square there is were kept in three arrays for it:
     7.3 MB on a phone, more than anything else in this file. The squares go by strips of
     64; a strip has a page from the moment a search first looks at it (`dir`), and there
     are as many pages as the widest search needed. */
  let stamp = 0, vN = 0, vCap = 0;                          // pages in this search, pages there are
  let dir = null, dMark = null;                             // strip -> its page, and the search it was for
  let vG = null, vFrom = null, vOut = null, vIn = null;     // cost, parent; the squares a walk leaves and enters a piece by
  function pages(cap) {
    const g = vG, f = vFrom, o = vOut, e = vIn, n = cap * 64;
    vG = new Float32Array(n); vFrom = new Int32Array(n); vOut = new Int32Array(n); vIn = new Int32Array(n); vCap = cap;
    if (g) { vG.set(g); vFrom.set(f); vOut.set(o); vIn.set(e); }
  }
  function fresh() {
    const strips = Math.ceil(nx * nz / 64) + 1;
    if (!dir || dir.length < strips) { dir = new Int32Array(strips); dMark = new Int32Array(strips); stamp = 0; }
    if (!vG) pages(256);
    if (!heapId) { heapId = new Int32Array(4096); heapScore = new Float32Array(4096); }
    stamp++; vN = 0; heapN = 0;
  }
  function at(id) {
    const b = id >> 6;
    if (dMark[b] !== stamp) {
      if (vN === vCap) pages(vCap * 2);
      dMark[b] = stamp; dir[b] = vN;
      for (let i = vN * 64, e = i + 64; i < e; i++) vG[i] = Infinity;      // (by hand: of a row this short most of a fill() is the call)
      vN++;
    }
    return dir[b] * 64 + (id & 63);
  }
  let heapId = null, heapScore = null, heapN = 0, popS = 0;     // (popS: the score of what was popped last)

  function heapGrow() {                         // (once, early)
    const gi = new Int32Array(heapId.length * 2), gs = new Float32Array(heapId.length * 2);
    gi.set(heapId); gs.set(heapScore); heapId = gi; heapScore = gs;
  }
  function heapPush(id, score) {
    let i = heapN++;
    if (heapN > heapId.length) heapGrow();
    while (i) {
      const p = (i - 1) >> 1;
      if (heapScore[p] <= score) break;
      heapId[i] = heapId[p]; heapScore[i] = heapScore[p]; i = p;
    }
    heapId[i] = id; heapScore[i] = score;
  }
  function heapPop() {
    const top = heapId[0]; popS = heapScore[0];
    const tailId = heapId[--heapN], tailS = heapScore[heapN];
    if (heapN) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        if (l >= heapN) break;
        const c = (r < heapN && heapScore[r] < heapScore[l]) ? r : l;
        if (heapScore[c] >= tailS) break;
        heapId[i] = heapId[c]; heapScore[i] = heapScore[c]; i = c;
      }
      heapId[i] = tailId; heapScore[i] = tailS;
    }
    return top;
  }

  const DIRS = [1, 0, 1, -1, 0, 1, 0, 1, 1, 0, -1, 1,
                1, 1, Math.SQRT2, 1, -1, Math.SQRT2, -1, 1, Math.SQRT2, -1, -1, Math.SQRT2];
  /* WEIGHTED A*, AND A ROUTE THAT ENDS WHERE THE WING ENDS.

     Two numbers learned from the first measured run of this file. With a plain
     admissible heuristic a 70 m walk across the yard exhausted 24 000 nodes and
     came back NULL — the search fans out over every open square metre it can
     reach before it commits — and null meant "no route", which put the body
     straight back to grinding. 790 of 1326 plans in the curfew block failed
     that way, at 6.4 ms each, which is the worst of both: expensive AND useless.

     · HEUR_W over-weights the heuristic. The path is no longer provably
       shortest; it is committed, which for a man walking to supper is the
       better property and cuts the explored set by an order of magnitude.
     · A search that does not reach the goal now returns the BEST NODE IT SAW
       instead of nothing. A locked wing door at curfew genuinely has no route
       behind it, and the honest answer is not "give up where you stand" — it
       is "walk to the door and wait there", which is what a partial path is.
       Marked `.partial` so the follower stands instead of pressing on. */
  const HEUR_W = 1.5;
  const NODE_BUDGET = 12000;
  let plans = 0, partials = 0, planFails = 0, lastPlanMs = 0, lastNodes = 0;

  /* plan(from, to, opts) -> [{x,z}, ...] | null
     opts.portals: [{x,z,dx,dz,cost,label}] — an edge that leaves (x,z) and
     arrives at (dx,dz) for `cost` metres (systems/navigation.js's vents). The
     arrival point carries {teleportToNext, portalLabel} so that file's map
     copy still reads out of the returned list. */
  // opts.actor: plan for THIS body (which doors he may open); otherwise the
  // body being stepped, or nobody (a map route: only open / unlocked doors)
  function plan(from, to, opts) {
    if (!opts || opts.actor === undefined) return planCore(from, to, opts);
    const was = planActor;
    planActor = opts.actor;
    try { return planCore(from, to, opts); } finally { planActor = was; }
  }
  // the coarse tier: A* over coarse PIECES (see `ccomp`), then the same
  // string-pull against the fine grid. undefined = "ask the fine tier".
  // the fine cells strictly between u and v, walking inside their one piece
  const _pq = new Int32Array(COARSE * COARSE), _pp = new Map();
  function inPiece(u, v) {
    const N = nx, L = ccomp[u];
    const j0 = ((u % N) / COARSE | 0) * COARSE, k0 = (((u / N) | 0) / COARSE | 0) * COARSE;
    _pp.clear(); _pp.set(u, -1);
    let qh = 0, qt = 0; _pq[qt++] = u;
    while (qh < qt) {
      const id = _pq[qh++];
      if (id === v) break;
      const x = id % N, z = (id / N) | 0;
      if (x > j0) { const w = id - 1; if (!blocked[w] && ccomp[w] === L && !_pp.has(w)) { _pp.set(w, id); _pq[qt++] = w; } }
      if (x + 1 < j0 + COARSE && x + 1 < N) { const w = id + 1; if (!blocked[w] && ccomp[w] === L && !_pp.has(w)) { _pp.set(w, id); _pq[qt++] = w; } }
      if (z > k0) { const w = id - N; if (!blocked[w] && ccomp[w] === L && !_pp.has(w)) { _pp.set(w, id); _pq[qt++] = w; } }
      if (z + 1 < k0 + COARSE && z + 1 < N) { const w = id + N; if (!blocked[w] && ccomp[w] === L && !_pp.has(w)) { _pp.set(w, id); _pq[qt++] = w; } }
    }
    const out = [];
    if (!_pp.has(v)) return out;
    for (let at = _pp.get(v); at >= 0 && at !== u; at = _pp.get(at)) out.push(at);
    return out.reverse();
  }
  const _ca = new Int32Array(4), _cb = new Int32Array(4);
  function pieceOf(f) {
    const j = f % nx, k = (f / nx) | 0;
    return (((k / COARSE) | 0) * cnx + ((j / COARSE) | 0)) * 4 + ccomp[f];
  }
  /* THE WALK OVER PIECES, by itself: planPieces takes its ways from it, and a near
     search on the fine grid the lane it stays in (planCore). `PS` says how it ended, and
     `way` which pieces, from the end back to the start: of each its name, the square it is
     entered by and the square of the one before it that is left. */
  let PS = { found: false, dry: false, end: 0, bestH: 0, nodes: 0, way: [] };
  /* A PLACE NOBODY CAN GET TO: a locked yard, a house with no open door, a roof. The search
     looked at everything there is from HIS side before it knew (twelve thousand pieces, 20 ms
     on the Mac and more than a whole picture on a phone, 2026-12-22). So once it has come no
     nearer for NO_NEARER pieces the place is looked at from ITS side: when the goal's
     surroundings run dry within SHUT_IN pieces and he is not in them, there is no way, and the
     search is over. (A house is 190 to 290 pieces. With 160 for the most, asked before every
     search, 29 of 35 searches in a street of Gang City went through all twelve thousand.) */
  const SHUT_IN = 2400, NO_NEARER = 260;
  const _sq = new Int32Array(SHUT_IN + 40); let _sm = null;            // (what it has come to, in order, and a mark on each of them)
  function shutIn(goal, start) {
    const CN = cnx, N = nx;
    if (!_sm || _sm.length !== CN * cnz * 4 + 256) _sm = new Uint8Array(CN * cnz * 4 + 256);
    let qh = 0, qt = 0, shut = true; _sm[goal] = 1; _sq[qt++] = goal;
    walk: while (qh < qt) {
      if (qt >= SHUT_IN) { shut = false; break; }
      const cur = _sq[qh++], c = cur >> 2, q = cur & 3, cj = c % CN, ck = (c / CN) | 0, whole = coarse[c] === 2;
      for (let d = 0; d < 12; d += 3) {                                   // (a corner to corner step needs both its sides, so the four sides say it all)
        const dj = DIRS[d], dk = DIRS[d + 1], nj = cj + dj, nk = ck + dk;
        if (nj < 0 || nj >= CN || nk < 0 || nk >= CN) { shut = false; break walk; }       // (it goes on past the window: nobody knows)
        const nc = nk * CN + nj;
        if (coarse[nc] === 1) continue;
        if (whole && coarse[nc] === 2) {                                  // (open ground to open ground, most of a street: one piece to one piece)
          const n = nc * 4;
          if (n === start) { shut = false; break walk; }
          if (_sm[n] === 0) { _sm[n] = 1; _sq[qt++] = n; }
          continue;
        }
        for (let t = 0; t < COARSE; t++) {
          const x = dj ? (dj > 0 ? cj * COARSE + COARSE - 1 : cj * COARSE) : cj * COARSE + t, z = dj ? ck * COARSE + t : (dk > 0 ? ck * COARSE + COARSE - 1 : ck * COARSE);
          if (x >= N || z >= N || x + dj >= N || z + dk >= N) continue;
          const a = z * N + x, b = (z + dk) * N + x + dj;
          if (blocked[a] || ccomp[a] !== q || blocked[b]) continue;
          const n = nc * 4 + ccomp[b];
          if (n === start) { shut = false; break walk; }
          if (_sm[n] !== 0) continue;
          _sm[n] = 1; _sq[qt++] = n;
        }
      }
    }
    for (let i = 0; i < qt; i++) _sm[_sq[i]] = 0;
    return shut;
  }
  /* A LONG SEARCH IS KEPT until the window is another one. Before a shut gate everybody asks again and again for a way in
     that there is not, each time through all twelve thousand pieces (2.3 ms on the Mac; 320 such searches in nine seconds of a
     fight, a third of them from the same piece to the same piece as one just before, 2 Jan 2027). */
  const LONG = 1500, KEPT = new Map(), KEEP = 96; let keptV = -1;
  function pieceSearch(start, goal) {
    if (keptV !== version) { KEPT.clear(); keptV = version; }
    const key = start * 1048576 + goal, was = KEPT.get(key);
    if (was) { PS = was; return; }
    PS = searchPieces(start, goal);
    if (PS.nodes > LONG) { if (KEPT.size >= KEEP) KEPT.delete(KEPT.keys().next().value); KEPT.set(key, PS); }
  }
  // (the directions as whole numbers, and what a step in each costs. What the loop reads is held in the function itself and the
  // heap is worked by hand: read anew from the file's own names at each of the hundred thousand neighbours it took half as long again)
  const DJ = new Int32Array(8), DK = new Int32Array(8), DC = new Float64Array(8);
  for (let d = 0; d < 8; d++) { DJ[d] = DIRS[d * 3]; DK[d] = DIRS[d * 3 + 1]; DC[d] = DIRS[d * 3 + 2] * CSTEP; }
  function searchPieces(start, goal) {
    const CN = cnx, N = nx, B = blocked, K = coarse, Q = ccomp, gc = goal >> 2, gj = gc % CN, gk = (gc / CN) | 0;
    fresh();
    let shut = false, asked = false, first = at(start);
    const D = dir, M = dMark, now = stamp;
    let G = vG, F = vFrom, O = vOut, I = vIn, H = heapId, W = heapScore, hn = 1;
    G[first] = 0; F[first] = -1; H[0] = start; W[0] = 0;
    let nodes = 0, found = false, bestNode = start, bestAt = 0;
    let bestH = Math.hypot(gj - ((start >> 2) % CN), gk - (((start >> 2) / CN) | 0));
    while (hn) {
      // the nearest off the heap
      const cur = H[0], curS = W[0];
      if (--hn) {
        const tailId = H[hn], tailS = W[hn]; let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          if (l >= hn) break;
          const c = (r < hn && W[r] < W[l]) ? r : l;
          if (W[c] >= tailS) break;
          H[i] = H[c]; W[i] = W[c]; i = c;
        }
        H[i] = tailId; W[i] = tailS;
      }
      if (cur === goal) { found = true; bestNode = goal; break; }
      const c = cur >> 2, q = cur & 3, cj = c % CN, ck = (c / CN) | 0, base = G[D[cur >> 6] * 64 + (cur & 63)];
      const hx = Math.abs(gj - cj), hz = Math.abs(gk - ck), h = Math.sqrt(hx * hx + hz * hz), ho = hx > hz ? hx + 0.41421356237309515 * hz : hz + 0.41421356237309515 * hx;
      // (reached again by a shorter way since: it has had its turn. By the measure it was queued with, below: by the straight line
      // every piece neither square nor diagonal to the goal was thrown away unseen, and a man could not find his way round one house)
      if (curS > base + ho * CSTEP * HEUR_W + 1e-3) continue;
      if (++nodes > NODE_BUDGET) break;
      if (h < bestH) { bestH = h; bestNode = cur; bestAt = nodes; }
      if (!asked && nodes - bestAt > NO_NEARER) { asked = true; if ((shut = shutIn(goal, start))) break; }
      const whole = K[c] === 2, x0 = cj * COARSE, z0 = ck * COARSE;
      for (let d = 0; d < 8; d++) {
        const dj = DJ[d], dk = DK[d], nj = cj + dj, nk = ck + dk;
        if (nj < 0 || nj >= CN || nk < 0 || nk >= CN) continue;
        const nc = nk * CN + nj, kind = K[nc];
        if (kind === 1) continue;
        const xa = dj > 0 ? x0 + COARSE - 1 : x0, za = dk > 0 ? z0 + COARSE - 1 : z0;
        let m = 0;                                                  // (which of the next square's four pieces are reached, and over which two squares)
        if (whole && kind === 2) {
          // OPEN GROUND TO OPEN GROUND (most of a street): one piece to one piece, over the same squares as below
          if (dj && dk) {
            if (B[za * N + xa + dj] || B[(za + dk) * N + xa]) continue;
            _ca[0] = za * N + xa; _cb[0] = (za + dk) * N + xa + dj;
          } else if (dj) { const a = (z0 + 2) * N + xa; _ca[0] = a; _cb[0] = a + dj; }
          else { const a = za * N + x0 + 2; _ca[0] = a; _cb[0] = a + dk * N; }
          m = 1;
        } else if (dj && dk) {
          // corner to corner, no cutting between two blocked cells
          const a = za * N + xa, xb = xa + dj, zb = za + dk;
          if (xa < N && za < N && xb < N && zb < N && !B[a] && Q[a] === q && !B[zb * N + xb] && !B[za * N + xb] && !B[zb * N + xa]) {
            const b = zb * N + xb, r = Q[b]; m = 1 << r; _ca[r] = a; _cb[r] = b;
          }
        } else {
          for (let t = 0; t < COARSE; t++) {
            const x = dj ? xa : x0 + t, z = dj ? z0 + t : za;
            if (x >= N || z >= N || x + dj >= N || z + dk >= N) continue;
            const a = z * N + x, b = (z + dk) * N + x + dj;
            if (B[a] || Q[a] !== q || B[b]) continue;
            const r = Q[b];
            if (!(m & (1 << r)) || t === 1 || t === 2) { _ca[r] = a; _cb[r] = b; }
            m |= 1 << r;
          }
        }
        if (!m) continue;
        const next = base + DC[d], ax = gj > nj ? gj - nj : nj - gj, az = gk > nk ? gk - nk : nk - gk;
        for (let ni = nc * 4, r = 0; m && r < 4; r++, ni++, m >>= 1) {
          if (!(m & 1)) continue;
          let s = 0;
          if (M[ni >> 6] === now) s = D[ni >> 6] * 64 + (ni & 63);
          else { s = at(ni); G = vG; F = vFrom; O = vOut; I = vIn; }
          if (next >= G[s]) continue;
          G[s] = next; F[s] = cur; O[s] = _ca[r]; I[s] = _cb[r];
          const score = next + (ax > az ? ax + 0.41421356237309515 * az : az + 0.41421356237309515 * ax) * CSTEP * HEUR_W;
          if (hn === H.length) { heapN = hn; heapGrow(); H = heapId; W = heapScore; }
          let i = hn++;
          while (i) {
            const p = (i - 1) >> 1;
            if (W[p] <= score) break;
            H[i] = H[p]; W[i] = W[p]; i = p;
          }
          H[i] = ni; W[i] = score;
        }
      }
    }
    const end = found ? goal : bestNode, way = [];
    for (let n = end; n >= 0;) { const s = at(n); way.push(n, I[s], O[s]); if (n === start) break; n = F[s]; }
    return { found: found, dry: shut || hn === 0, end: end, bestH: bestH, nodes: nodes, way: way };
  }
  // the coarse cells a walk over pieces from one square to another goes through, and those round them (planCore)
  let _lane = null, laneN = 0;
  function laneOf(from, to) {
    if (!coarse || !ccomp) return false;
    const a = pieceOf(from), b = pieceOf(to);
    if (a === b) return false;
    pieceSearch(a, b);
    if (!_lane || _lane.length !== cnx * cnz) { _lane = new Uint16Array(cnx * cnz); laneN = 0; }
    if (++laneN > 65535) { _lane.fill(0); laneN = 1; }
    for (let i = 0; i < PS.way.length; i += 3) {
      const c = PS.way[i] >> 2, j = c % cnx, k = (c / cnx) | 0;
      for (let q = Math.max(0, k - 1), q1 = Math.min(cnz - 1, k + 1); q <= q1; q++)
        for (let p = Math.max(0, j - 1), p1 = Math.min(cnx - 1, j + 1); p <= p1; p++) _lane[q * cnx + p] = laneN;
    }
    return true;
  }
  /* The same question square by square, with the doors he may not open for walls: pieces
     know no doors. Asked when the lane of a near way did not hold: is the room he wants
     locked to him (up to 1,800 squares, 288 m2)? Then the search ends at the door. */
  const ROOM = 1800, NO_NEARER_SQ = 900;
  /* ROUND THE END OF A COUNTER. A wall is grown by a man and then every square it so much as touches is shut: of a
     gap of 1.25 m, the one a shop leaves its keeper beside the counter, a free square is left only where the squares
     happen to fall right, and they fall anew with every window. In 119 of the towns' 169 shops the keeper did not always
     get out, in 39 never (own bench, nine windows a shop, 2026-12-23): he walked to and fro behind his counter at closing time, and whoever was sent to his place was
     sent to the customers' side of it.
     So where a search ends in a small place that is shut in, or the free square next to somebody lies on the other
     side of what he stands behind, that place is looked at once more with the man's own width against the walls
     themselves (`fits`): from the shut-in side, so that a room with a locked door costs its own few squares and no
     more. The legs of such a way (`tight`) are measured the same way, and walked closer to their points. */
  const FIT = 0.49, LEG = 0.44, SQUEEZE = 1600, CORNER = 500;      // (squares looked at; and what is no corner any more but a room, 80 m2)
  const _near = [], _fit = new Map(), _no = new Set(); let _noV = -1;
  function solidNear(x, z, r) {
    const cityOn = !CBZ.game || CBZ.game.mode === "city", prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    gather(x, z, r, _near); let n = 0;
    for (let i = 0; i < _near.length; i++) {                              // (what `mark` counts, and a door only while it is shut to him)
      const c = _near[i];
      if ((c._city && !cityOn) || (c._prison && !prisonOn) || (c.y0 != null && (c.y0 >= HEAD || c.y1 <= FOOT))) continue;
      if (c._bd && CBZ.bodyDoors && CBZ.bodyDoors.passable(planActor, c)) continue;
      _near[n++] = c;
    }
    return n;
  }
  // how far the nearest wall is from a point, of the first n in _near; or -1 once one is nearer than `least`
  function room(x, z, n, least) {
    let m = 81; const l2 = least > 0 ? least * least : 0;
    for (let i = 0; i < n; i++) {
      const c = _near[i], u = c.minX - x, v = x - c.maxX, p = c.minZ - z, q = z - c.maxZ, a = u > v ? u : v, b = p > q ? p : q, d = (a > 0 ? a * a : 0) + (b > 0 ? b * b : 0);
      if (d < m) { if (d < l2) return -1; m = d; }
    }
    return Math.sqrt(m);
  }
  /* the point of a shut square where a man fits best, or null. (Asked for a few thousand squares under one way out of a
     corner: 35 ms of one step, 2026-12-23. The walls are fetched once for eight squares by eight; the nearest to a square's
     middle says how far off a wall can still matter; and a point that is worse than the best so far is let go at the first
     wall that says so. The same points as before.) */
  const _blk = new Map(), _bd = new Float64Array(512);
  function wallsRound(j, k) {
    const key = (k >> 3) * 4096 + (j >> 3); let L = _blk.get(key);
    if (!L) { const n = solidNear(cx(((j >> 3) << 3) + 3.5), cz(((k >> 3) << 3) + 3.5), 0.8 + STEP * 5.7); L = _near.slice(0, n); _blk.set(key, L); }
    return L;
  }
  function fits(id) {
    let q = _fit.get(id); if (q !== undefined) return q; q = null;
    const j = id % nx, k0 = (id / nx) | 0, x = cx(j), z = cz(k0), L = wallsRound(j, k0), N = Math.min(L.length, 512);
    let m = 81, near = -1;
    for (let i = 0; i < N; i++) {
      const c = L[i], u = c.minX - x, v = x - c.maxX, p = c.minZ - z, t = z - c.maxZ, a = u > v ? u : v, b = p > t ? p : t, d = (a > 0 ? a * a : 0) + (b > 0 ? b * b : 0);
      _bd[i] = d; if (d < m) { m = d; near = i; }
    }
    m = Math.sqrt(m);
    if (m < 0.23) { _fit.set(id, null); return null; }      // (the best point of a square is a quarter of a metre from its middle)
    let n = 0; const far2 = (m + 0.52) * (m + 0.52);          // (and no point of it is further than that from a wall it could be worse for)
    if (near >= 0) _near[n++] = L[near];
    for (let i = 0; i < N; i++) if (i !== near && _bd[i] <= far2) _near[n++] = L[i];
    let best = FIT;
    for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) {
      if (m + 0.09 * Math.sqrt(i * i + k * k) < best) continue;        // (no point is further from every wall than its middle is and the way there)
      const u = x + i * 0.09, v = z + k * 0.09, d = room(u, v, n, best);
      if (d >= best + 0.001) { best = d; q = { x: u, z: v }; }
    }
    _fit.set(id, q); return q;
  }
  // may a man walk this line, measured against the walls themselves
  function legClear(ax, az, bx, bz) {
    const n = solidNear((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + 1), dx = bx - ax, dz = bz - az;
    for (let i = 0; i < n; i++) {
      const c = _near[i]; let t0 = 0, t1 = 1;
      const X0 = c.minX - LEG, X1 = c.maxX + LEG, Z0 = c.minZ - LEG, Z1 = c.maxZ + LEG;
      if (Math.abs(dx) < 1e-6) { if (ax <= X0 || ax >= X1) continue; } else { let u = (X0 - ax) / dx, v = (X1 - ax) / dx; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (Math.abs(dz) < 1e-6) { if (az <= Z0 || az >= Z1) continue; } else { let u = (Z0 - az) / dz, v = (Z1 - az) / dz; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (t1 - t0 > 1e-4) return false;
    }
    return true;
  }
  // he stands (or is to stand) at a place he fits in, and the free square `id` beside it is behind something
  function wrongSide(q, id) {
    if (id < 0 || (blocked[iz(q.z) * nx + ix(q.x)] | 0) === 0) return false;
    return room(q.x, q.z, solidNear(q.x, q.z, 0.8)) >= LEG - 0.02 && !legClear(q.x, q.z, cx(id % nx), cz((id / nx) | 0));
  }
  // from a, out of its corner, to b: [{x, z}, ...] or null
  function squeeze(a, b) {
    if (!inWindow(a.x, a.z) || !inWindow(b.x, b.z)) return null;
    // (whoever cannot get out of there is not asked again till the walls are looked at anew)
    const ida = iz(a.z) * nx + ix(a.x), idb = iz(b.z) * nx + ix(b.x), gj = idb % nx, gk = (idb / nx) | 0;
    if (_noV !== version) { _noV = version; _no.clear(); }
    if (_no.has(ida)) return null;
    fresh(); { const s = at(ida); vG[s] = 0; vFrom[s] = -1; } heapPush(ida, 0);
    let nodes = 0, hit = -1;
    while (heapN) {
      const cur = heapPop(), j = cur % nx, k = (cur / nx) | 0, h = Math.hypot(gj - j, gk - k), base = vG[at(cur)];
      if (h <= 1.5 && legClear(pointOf(cur).x, pointOf(cur).z, b.x, b.z)) { hit = cur; break; }
      if (popS > base + h * STEP * HEUR_W + 1e-3) continue;
      if (++nodes > SQUEEZE) break;
      for (let d = 0; d < DIRS.length; d += 3) {
        const x = j + DIRS[d], z = k + DIRS[d + 1]; if (x < 0 || x >= nx || z < 0 || z >= nz) continue;
        const ni = z * nx + x, s = at(ni), tight = blocked[ni], next = base + DIRS[d + 2] * STEP * (tight ? 1.6 : 1);
        if (next >= vG[s] || (dgrid && dgrid[ni] && !doorOk(dgrid[ni])) || (tight && !fits(ni))) continue;
        if (DIRS[d] && DIRS[d + 1] && ((blocked[k * nx + x] && !fits(k * nx + x)) || (blocked[z * nx + j] && !fits(z * nx + j)))) continue;
        vG[s] = next; vFrom[s] = cur; heapPush(ni, next + Math.hypot(gj - x, gk - z) * STEP * HEUR_W);
      }
    }
    if (hit < 0) { if (_no.size > 400) _no.clear(); _no.add(ida); return null; }
    const raw = [{ x: b.x, z: b.z }]; for (let n = hit; n >= 0; n = vFrom[at(n)]) raw.push(pointOf(n));
    raw[raw.length - 1] = { x: a.x, z: a.z }; return raw.reverse();
  }
  function pointOf(id) { return (blocked[id] && fits(id)) || { x: cx(id % nx), z: cz((id / nx) | 0) }; }
  // a way out of (or into) a tight place, or null: `side` says whose corner it is, 1 his, 2 the goal's, 0 nobody knows yet
  function tightWay(from, to, side, start, goal) {
    if (Math.hypot(to.x - from.x, to.z - from.z) > 34) return null;
    if (!side) side = lockedIn(start, goal, CORNER) ? 1 : lockedIn(goal, start, CORNER) ? 2 : 0;
    if (!side) return null;
    _fit.clear(); _blk.clear();
    let raw = side === 1 ? squeeze(from, to) : squeeze(to, from); if (!raw) return null; if (side === 2) raw.reverse();
    const out = []; let p = raw[0], i = 1;
    while (i < raw.length) { let j = i; while (j + 1 < raw.length && legClear(p.x, p.z, raw[j + 1].x, raw[j + 1].z)) j++; p = raw[j]; out.push({ x: p.x, z: p.z }); i = j + 1; }
    out.partial = false; out.sealed = false; out.tight = true; plans++; return out;
  }
  let _rq = null;
  function lockedIn(goal, start, most) {
    const lim = most || ROOM; if (!_rq) _rq = new Int32Array(ROOM + 4);
    const N = nx; let qh = 0, qt = 0; fresh(); vG[at(goal)] = 0; _rq[qt++] = goal;
    while (qh < qt) {
      if (qt >= lim) return false;
      const id = _rq[qh++], x = id % N, z = (id / N) | 0;
      if (x === 0 || z === 0 || x === N - 1 || z === nz - 1) return false;
      for (let q = 0; q < 4; q++) {
        const n = q === 0 ? id - 1 : q === 1 ? id + 1 : q === 2 ? id - N : id + N;
        if (blocked[n]) continue;
        const s = at(n);
        if (vG[s] === 0) continue;
        if (dgrid && dgrid[n] && !doorOk(dgrid[n])) continue;
        if (n === start) return false;
        vG[s] = 0; _rq[qt++] = n;
        if (qt >= lim) return false;
      }
    }
    return true;
  }
  function planPieces(from, to, t0) {
    const sF = nearestFree(from.x, from.z, 14, true), gF = nearestFree(to.x, to.z, 14);
    if (sF < 0 || gF < 0) { planFails++; return null; }
    const start = pieceOf(sF), goal = pieceOf(gF);
    if (start === goal) return undefined;
    pieceSearch(start, goal);
    const found = PS.found, bestH = PS.bestH, bestNode = PS.end, nodes = PS.nodes, way = PS.way;
    lastNodes = nodes;
    lastPlanMs = ((window.performance && performance.now) ? performance.now() : Date.now()) - t0;
    const end = bestNode;
    const rp = (n) => { const r = repOf(n), f = r >= 0 ? r : sF; return { x: cx(f % nx), z: cz((f / nx) | 0) }; };
    const bp = rp(bestNode);
    const sealed = !found && (PS.dry || (bestH * CSTEP < 2.5 && lineBlocked(bp.x, bp.z, to.x, to.z, 0)));
    if (!found) {
      if (end === start || bestH * CSTEP < 1.2) {
        if (sealed) {
          partials++; plans++;
          const here = [{ x: from.x, z: from.z }];
          here.partial = true; here.sealed = true;
          return here;
        }
        planFails++; return null;
      }
      partials++;
    }
    plans++;
    // the walk crosses from piece to piece at the fine cells that touch
    // (the last cell of one, the first of the next), so no leg of it is
    // drawn across whatever split the two
    const fp = (f) => ({ x: cx(f % nx), z: cz((f / nx) | 0), portal: null });
    const ids = [];
    for (let i = 0; i < way.length; i += 3) {
      const n = way[i];
      if (n === start) { ids.push(sF); break; }
      if (i === 0 && !found) ids.push(repOf(n) >= 0 ? repOf(n) : way[i + 1]);
      ids.push(way[i + 1]); ids.push(way[i + 2]);
    }
    ids.reverse();
    if (found) ids.push(gF);
    // inside one piece the straight line can still clip its corner (a piece
    // is any shape): there the walk goes cell by cell round it
    const raw = [];
    for (let i = 0; i < ids.length; i++) {
      if (i) {
        const u = ids[i - 1], v = ids[i];
        if (u !== v && pieceOf(u) === pieceOf(v)) {
          const a = fp(u), b = fp(v);
          if (lineBlocked(a.x, a.z, b.x, b.z)) { const mid = inPiece(u, v); for (let k = 0; k < mid.length; k++) raw.push(fp(mid[k])); }
        }
      }
      raw.push(fp(ids[i]));
    }
    return pull(raw, from, to, found, sealed);
  }
  // STRING-PULL: keep a waypoint only where the straight line to the next one
  // is blocked. A grid path is a staircase; a man walks the diagonal.
  function pull(raw, from, to, found, sealed) {
    const out = [];
    let anchorX = from.x, anchorZ = from.z, i = 0;
    while (i < raw.length) {
      let j = i;
      while (j + 1 < raw.length && !raw[j + 1].portal && !lineBlocked(anchorX, anchorZ, raw[j + 1].x, raw[j + 1].z)) j++;
      const p = raw[j];
      const w = { x: p.x, z: p.z };
      if (j + 1 < raw.length && raw[j + 1].portal) { w.teleportToNext = true; w.portalLabel = raw[j + 1].portal; }
      out.push(w);
      anchorX = p.x; anchorZ = p.z;
      i = j + 1;
    }
    if (found && !lineBlocked(anchorX, anchorZ, to.x, to.z)) out.push({ x: to.x, z: to.z });
    out.partial = !found;
    out.sealed = sealed;
    return out;
  }
  function planCore(from, to, opts) {
    if (!blocked) return null;
    const t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    lastPlanAt = t0;
    // WHICH TIER. Short asks get the fine grid (it threads doorways); anything
    // past a block gets the coarse one, whose legs are then string-pulled back
    // against the fine grid below, so the answer is never coarser than the
    // walk it describes.
    if (coarse && ccomp && !(opts && opts.portals && opts.portals.length) &&
        Math.hypot(to.x - from.x, to.z - from.z) > coarseOver) {
      const r = planPieces(from, to, t0);
      if (r !== undefined) return r;
    }
    const g = blocked, gn = nx, gs = STEP;
    const ctrX = (i) => oX + ((i % gn) + 0.5) * gs;
    const ctrZ = (i) => oZ + (((i / gn) | 0) + 0.5) * gs;
    const start = nearestFreeIn(g, gn, gs, from.x, from.z, 14, true), goal = nearestFreeIn(g, gn, gs, to.x, to.z, 14);
    if (start < 0 || goal < 0) { planFails++; return null; }
    if (!(opts && opts.portals && opts.portals.length)) {
      const side = wrongSide(from, start) ? 1 : wrongSide(to, goal) ? 2 : 0, way = side ? tightWay(from, to, side) : null;
      if (way) return way;
    }
    if (start === goal) return [{ x: to.x, z: to.z }];

    const portals = opts && opts.portals;
    let pMap = null;
    if (portals && portals.length) {
      pMap = new Map();
      for (let i = 0; i < portals.length; i++) {
        const v = portals[i];
        const a = nearestFreeIn(g, gn, gs, v.x, v.z, 14), b = nearestFreeIn(g, gn, gs, v.dx, v.dz, 14);
        if (a < 0 || b < 0) continue;
        let list = pMap.get(a);
        if (!list) pMap.set(a, list = []);
        list.push({ id: b, cost: v.cost || 4, label: v.label || null });
      }
    }
    let portalOf = null;

    /* THE PIECES FIRST, THE SQUARES IN THEIR LANE. A way of twenty metres round two houses
       looked at 3,258 squares on average (own bench, 2026-12-22), most of them in yards and
       rooms that lead nowhere; to a place that is shut in it looked at twelve thousand. The
       pieces find the lane in a tenth of that, and the squares are searched in it and one
       coarse cell to each side: the same fine way, or as good as. Where the lane holds none
       (a door on it he may not open; a fifth piece in a cell counts with the fourth) it is
       searched without one, as before. */
    let inLane = !pMap && laneOf(start, goal), dry = inLane && PS.dry && !PS.found;
    const gx1 = goal % gn, gz1 = (goal / gn) | 0;
    let nodes = 0, found = false, bestAt = 0, locked = false;
    let bestNode = start, bestH = Math.hypot(gx1 - (start % gn), gz1 - ((start / gn) | 0));
    search: for (;;) {
    fresh();
    { const s = at(start); vG[s] = 0; vFrom[s] = -1; }
    heapPush(start, 0);
    while (heapN) {
      const cur = heapPop();
      if (cur === goal) { found = true; bestNode = goal; break; }
      const j = cur % gn, k = (cur / gn) | 0, base = vG[at(cur)];
      const h = Math.hypot(gx1 - j, gz1 - k);
      if (popS > base + h * gs * HEUR_W + 1e-3) continue;                  // (reached again by a shorter way since: it has had its turn)
      if (++nodes > NODE_BUDGET) break;
      if (h < bestH) { bestH = h; bestNode = cur; bestAt = nodes; }
      if (locked && nodes - bestAt > NO_NEARER_SQ) break;
      for (let d = 0; d < DIRS.length; d += 3) {
        const a = j + DIRS[d], b = k + DIRS[d + 1];
        if (a < 0 || a >= gn || b < 0 || b >= gn) continue;
        const ni = b * gn + a;
        if (g[ni] || (inLane && _lane[((b / COARSE) | 0) * cnx + ((a / COARSE) | 0)] !== laneN)) continue;
        if (dgrid && dgrid[ni] && !doorOk(dgrid[ni])) continue;   // a door he may not open
        // no cutting a corner between two walls — a body cannot pass diagonally
        // through a doorjamb, and a route that says it can is a route that grinds
        if (DIRS[d] && DIRS[d + 1] && (g[k * gn + a] || g[b * gn + j])) continue;
        const next = base + DIRS[d + 2] * gs;
        const s = at(ni);
        if (next >= vG[s]) continue;
        vG[s] = next; vFrom[s] = cur;
        if (portalOf) portalOf.delete(ni);
        heapPush(ni, next + Math.hypot(gx1 - a, gz1 - b) * gs * HEUR_W);
      }
      if (pMap) {
        const exits = pMap.get(cur);
        if (exits) for (let e = 0; e < exits.length; e++) {
          const ex = exits[e], next = base + ex.cost;
          const s = at(ex.id);
          if (next >= vG[s]) continue;
          vG[s] = next; vFrom[s] = cur;
          if (!portalOf) portalOf = new Map();
          portalOf.set(ex.id, ex.label || "maintenance route");
          heapPush(ex.id, next + Math.hypot(gx1 - (ex.id % gn), gz1 - ((ex.id / gn) | 0)) * gs * HEUR_W);
        }
      }
    }
    if (found || !inLane || (dry && bestH <= PS.bestH * COARSE + COARSE)) break search;
    inLane = false; dry = locked = lockedIn(goal, start); nodes = bestAt = 0; bestNode = start; bestH = Math.hypot(gx1 - (start % gn), gz1 - ((start / gn) | 0));
    }
    // (the squares of the way are read off before anybody uses the scratch again)
    const chain = [], ranDry = heapN === 0;
    for (let n = found ? goal : bestNode; n >= 0; n = vFrom[at(n)]) { chain.push(n); if (n === start) break; }
    if (!found && !pMap) { const way = tightWay(from, to, 0, start, goal); if (way) return way; }
    lastNodes = nodes;
    lastPlanMs = ((window.performance && performance.now) ? performance.now() : Date.now()) - t0;
    const end = found ? goal : bestNode;
    /* SEALED: the search ran DRY — or it ran out of nodes with its best cell
       a couple of metres from the goal and a wall between them. The prison
       is one connected floor: twelve thousand nodes flood a yard before they
       run dry, so a goal behind a LOCKED leaf never read as sealed, only as
       "a long walk seen a chunk at a time" — and the follower re-planned it
       every 0.6 s from the cell front, pushing at the bars in between
       (measured 23:00: three men, 9 s each, at locked cell fronts). A best
       cell that close with no line to the goal is a door that is shut. */
    const bestX = ctrX(bestNode), bestZ = ctrZ(bestNode);
    const sealed = !found && (dry || ranDry
      || (bestH * gs < 2.5 && lineBlocked(bestX, bestZ, to.x, to.z, 0)));
    if (!found) {
      // a partial walk is not a failed plan — it is the honest answer to a
      // goal behind a locked door, and the body walks to the door. Only a
      // route that cannot even improve on standing still is a failure —
      // and even that has two readings. A search that ran DRY a step short
      // of its goal is a man ALREADY at the shut door (the block gate at
      // night, his mark on the far side of it): "stand here and wait" is the
      // answer, the same one a longer sealed route gets. Returning null
      // instead handed him to the wall-follow, which is a body sliding along
      // the gate and walking back into it for as long as the goal stood
      // (measured 23:00: 22 men grinding the throat, 9% of the block's
      // movement, every one of them "slide").
      if (end === start || bestH * gs < 1.2) {
        if (sealed) {
          partials++; plans++;
          const here = [{ x: from.x, z: from.z }];
          here.partial = true; here.sealed = true;
          return here;
        }
        planFails++; return null;
      }
      partials++;
    }
    plans++;

    // walk the parents back, then STRING-PULL: keep a waypoint only where the
    // straight line to the next one is blocked. A grid path is a staircase;
    // a man walks the diagonal.
    const raw = [];
    for (const n of chain) {
      const label = portalOf ? portalOf.get(n) : null;
      raw.push({ x: ctrX(n), z: ctrZ(n), portal: label || null });
    }
    raw.reverse();
    return pull(raw, from, to, found, sealed);
  }

  // ---- 4. THE FOLLOWER ---------------------------------------------------
  /* What a brain wrote in `target` is a GOAL. This turns it into the next step
     of a walk that exists, and puts the goal back the moment it is in plain
     sight. It is deliberately blind to what KIND of body it is steering: it
     takes the position and the target vectors and a couple of numbers, so the
     prison's inmates (entities/npc.js) and the city's pedestrians
     (city/peds.js) share one implementation and one set of bugs. */
  const CHECK_MIN = 0.30;      // seconds between "is the straight line blocked" tests
  const REPLAN_MIN = 0.60;     // seconds between plans for one body
  const ARRIVE = 0.85;         // waypoint counts as reached inside this
  const NEAR_GOAL = 0.7;       // this close to the goal, walk straight at it
  const GOAL_SLACK = 2.5;      // a goal that moved less than this is the same errand
  const STALL_SPAN = 0.55;     // seconds of no progress before he is "stuck"
  const SLIDE_TIME = 1.6;      // seconds of wall-following after a failed plan
  const PARTIAL_RETRY = 3.5;   // a door that was locked may not be next time
  const SEALED_WAIT = 1.6;     // seconds a man waits at a door he cannot open

  let budget = -1, followers = 0, slides = 0, nTurned = 0;
  // A COUNT OF PLANS IS NOT A COST. One search of a 40 m corner and one across
  // a whole wing differ by an order of magnitude, so the frame is capped in
  // MILLISECONDS as well: whichever runs out first stops the planning.
  let spent = 0, msBudget = 2.5;

  function navOf(a) {
    return a._nav || (a._nav = {
      pts: null, i: 0, gx: 0, gz: 0, wx: null, wz: null, snap: 0, rx: NaN, rz: NaN, pd: null, pk: -2,
      chk: 0, cool: 0, px: 0, pz: 0, stall: 0, slide: 0, sx: 0, sz: 0, need: 0,
    });
  }
  function setT(t, x, z) { if (t.set) t.set(x, 0, z); else { t.x = x; t.z = z; } }
  function release(a, S, t, restore) {
    if (restore && S.wx != null && t) setT(t, S.gx, S.gz);
    S.pts = null; S.wx = S.wz = null;
  }
  // does the navigator own this body's target right now? (movers ask before
  // running their own stuck-recovery: a body walking the long way is not stuck)
  function owns(a) {
    const S = a && a._nav;
    return !!((S && (S.pts || S.slide > 0)) || (a && a._lvl && a._lvl.pts));
  }

  /* frame(plansPerFrame) — called once per frame by whichever mode is using
     the grid. The plan budget is SHARED by the whole cast: a search is a few
     tenths of a millisecond and a city has hundreds of bodies, so the cap is
     what keeps a busy moment from turning into a spike. */
  let lastPlanAt = 0;
  function releaseScratchIfIdle(now) {
    if (vG && CBZ.deviceClass === "phone" && now - lastPlanAt > 10000) {
      vG = vFrom = vOut = vIn = null;
      heapId = heapScore = null;
    }
  }
  function frame(plansPerFrame, msPerFrame) {
    budget = plansPerFrame > 0 ? plansPerFrame : 0;
    msBudget = msPerFrame > 0 ? msPerFrame : 2.5;
    spent = 0; followers = 0; slides = 0;
    releaseScratchIfIdle((window.performance && performance.now) ? performance.now() : Date.now());
  }
  function idle() {
    budget = -1;
    releaseScratchIfIdle((window.performance && performance.now) ? performance.now() : Date.now());
  }

  function follow(a, p, t, dt, o) {
    const S = navOf(a);
    S.chk -= dt; S.cool -= dt; S.slide -= dt;

    /* Whose target is this, and is it the same errand as last frame?

       The first cut asked only "does `target` still read back the waypoint I
       wrote", and that was wrong for the block where it mattered most. The
       prison's night muster rewrites `target` EVERY FRAME with the same value
       — the leg of the authored way the man is walking — so the test said
       "somebody else wrote it, this is a new errand" sixty times a second,
       threw the route away sixty times a second, and re-planned from scratch.
       Measured: 1182 plans in ten seconds and the block still grinding at 20%.

       An errand is the same errand when the incoming target is the goal we are
       ALREADY walking to. Only a genuinely different destination — further
       than the slack from both our waypoint and our goal — retires the route.
       A DESTINATION THAT WOBBLES IS STILL THE SAME DESTINATION: an escaping
       inmate's exit and a fighter's mark both re-roll a metre or two per
       think, and inside the slack the route stands. */
    // the same errand, re-rolled: a fixed slack for a goal in the room, and a
    // twentieth of the distance for a goal across the compound — a runner's
    // gap in a fence 150 m off moving three metres is not a new destination
    const slack = Math.max(o.slack || GOAL_SLACK, Math.hypot(S.gx - p.x, S.gz - p.z) * 0.05);
    // `t` still reads back the waypoint we wrote: nobody has spoken since
    const isWp = S.wx != null && Math.abs(t.x - S.wx) < 1e-4 && Math.abs(t.z - S.wz) < 1e-4;
    const sameErrand = !isWp && S.wx != null && Math.hypot(t.x - S.gx, t.z - S.gz) < slack;
    const ours = isWp || sameErrand;
    if (!ours) { S.pts = null; S.wx = S.wz = null; S.chk = 0; if (S.vain) { S.vain = false; S.cool = 0; } }
    if (!isWp) {
      /* A GOAL INSIDE A TABLE IS A GOAL NOBODY REACHES. A brain picks the spot
         a body wants to be — a bench, a bunk edge, the man it is fighting —
         and some of those points are inside the furniture's own collider. The
         mover then walks at it forever from a body-radius away, which is a
         grind with no wall in sight. Snap it to the nearest square he can
         actually stand on — and REMEMBER that it was snapped (`S.snap`): the
         straight-shot path below used to leave `target` pointing into the
         furniture, so the snap only ever helped a body that needed a route.
         The same errand re-rolled (a pal took a step) is re-snapped the same
         way rather than pasted over the snapped goal raw. */
      if (!(ours && t.x === S.rx && t.z === S.rz)) {   // the same raw point again costs nothing
        S.rx = t.x; S.rz = t.z;
        S.gx = t.x; S.gz = t.z; S.snap = 0;
        if (!standable(S.gx, S.gz)) {
          const id = nearestFree(S.gx, S.gz, 6);
          if (id >= 0 && !(inWindow(S.gx, S.gz) && wrongSide({ x: S.gx, z: S.gz }, id))) { S.gx = cx(id % nx); S.gz = cz((id / nx) | 0); S.snap = 1; }
        }
      }
    }
    const gx = S.gx, gz = S.gz;

    const dgx = gx - p.x, dgz = gz - p.z;
    const dg = Math.hypot(dgx, dgz);
    if (dg < (o.nearGoal || NEAR_GOAL)) { release(a, S, t, ours); return; }

    /* stall bookkeeping — the measurement this file exists for, live.
       PROGRESS, NOT MOTION. This used to count displacement, and a body the
       wall resolver slides along a shut leaf at a metre a second is moving
       fine by that reading while getting nowhere at all (measured 23:00: two
       men sliding up and down a locked cell front for nine seconds, never
       "stalled", never routed). What counts is the distance to the point he
       is walking at — the waypoint on a route, the goal on a straight shot —
       closing by a third of the ordered step. */
    const rx = (S.pts && S.i < S.pts.length) ? S.pts[S.i].x : gx;
    const rz = (S.pts && S.i < S.pts.length) ? S.pts[S.i].z : gz;
    const dr = Math.hypot(rx - p.x, rz - p.z);
    const pk = S.pts ? S.i : -1;
    const prog = (S.pk === pk && S.pd != null) ? S.pd - dr : 1;
    S.pd = dr; S.pk = pk; S.px = p.x; S.pz = p.z;
    if (prog < (o.speed || 1.8) * dt * 0.35) S.stall += dt;
    else S.stall = Math.max(0, S.stall - dt * 2);

    /* STRAIGHT SHOT? THEN THIS FILE HAS NO BUSINESS HERE — but the answer is
       REMEMBERED, and that matters more than it looks. The first cut returned
       early whenever the throttle said "not time to re-test the line yet",
       which quietly meant a body could only ever ASK FOR A ROUTE on the one
       frame in eighteen when its line test ran. In the prison, forty bodies
       sharing two plans a frame, nobody noticed. In a city of 690 the odds of
       the shared budget being free on exactly that frame are small, and the
       measurement was brutal: of three bodies given a goal behind a building,
       ONE ever got a route and walked it (44 m -> 13 m); the other two never
       got one at all and drifted for thirty seconds. Test on the throttle,
       want on every frame. */
    if (!S.pts && S.slide <= 0) {
      if (S.chk <= 0) {
        S.chk = CHECK_MIN;
        // measured from a stride away: a body pressed into geometry stands
        // inside the grid's inflated wall band, and a test from its own feet
        // says every direction is blocked, including the open one
        S.need = lineBlocked(p.x, p.z, gx, gz, 0.75) ? 1 : 0;
      }
      /* THE WALL INSIDE THE SKIP. The line test starts a stride out, so a
         thin wall RIGHT in front of him — a shut cell leaf 0.7 m away, the
         block gate at his chest, a yard wall he is sliding along — is
         invisible to it, the shot reads clear, and he grinds it for as long
         as the goal stands (measured 23:00: a man 16 s at a locked leaf, a
         man at the shut gate, three men on a yard wall, none of them ever
         asking for a route). A straight shot that is not getting anywhere
         asks. The planner then answers properly: a way round, or "sealed,
         stand and wait". */
      if (!S.need && S.stall > STALL_SPAN) { S.need = 1; S.chk = CHECK_MIN; }
      if (!S.need) {
        // a straight walk to a goal that had to be moved out of the furniture:
        // the mover must be handed the moved goal, or he walks into the table
        if (S.snap) { setT(t, gx, gz); S.wx = gx; S.wz = gz; }
        return;
      }
    }

    // ---- follow an existing route ----
    if (S.pts) {
      const arrive = S.pts.tight ? 0.4 : o.arrive || ARRIVE;
      /* A CORNER IS REACHED WHEN ONE SEES ROUND IT. The point at the end of a counter counted as reached 0.85 m before it; from
         there the next leg went through the counter's end, the way was thrown away for it, and till a new one might be
         looked for he walked straight at his goal, back along the counter: to and fro (page, 2026-12-23, a keeper at closing). */
      while (S.i < S.pts.length) {
        const q = S.pts[S.i], e = Math.hypot(q.x - p.x, q.z - p.z); if (e > arrive) break;
        const f = S.pts[S.i + 1]; if (f && e > 0.3 && (S.pts.tight ? !legClear(p.x, p.z, f.x, f.z) : lineBlocked(p.x, p.z, f.x, f.z, 0.45))) break;
        S.i++;
      }

      if (S.i >= S.pts.length) {
        const last = S.pts[S.pts.length - 1];
        if (!S.pts.partial) { release(a, S, t, true); return; }   // arrived: goal in sight
        if (S.pts.sealed) {
          /* As close as the world lets him get — a locked door, a sealed wing,
             a walled lot. He STANDS there, which is what a person does at a
             door they cannot open, and the route is asked for again later in
             case it opens. */
          setT(t, last.x, last.z); S.wx = last.x; S.wz = last.z;
          if (o.wait) o.wait(a, o.sealedWait || SEALED_WAIT);
          if (S.cool <= 0) { S.pts = null; S.cool = PARTIAL_RETRY; }
          followers++;
          return;
        }
        // truncated by the node budget: a long walk seen a chunk at a time.
        // Hold this end while the next leg is planned — never hand the raw
        // goal back, that is the straight line into the wall again.
        setT(t, last.x, last.z); S.wx = last.x; S.wz = last.z;
        // (a leg that ended where it began is no leg: asked again at once it says the same, twelve thousand squares in every
        // picture for as long as he stood there. He asks again when a shut door is asked again, or for another errand)
        S.cool = S.pts.vain ? PARTIAL_RETRY : 0; S.vain = !!S.pts.vain; S.pts = null;
        followers++;
        return;
      }

      const w = S.pts[S.i];
      /* IS THIS LEG STILL WALKABLE? Two ways it stops being: something shut
         across it, or the body was shoved off the route. Both are the same
         test — measured with a SKIP, for the same reason as above. Without the
         skip this dropped the route every 0.3 s and the body re-planned in
         place forever (measured: 10 legs planned, leg 1 never passed). */
      const stale = S.stall > STALL_SPAN * 2
        || (S.chk <= 0 && (S.pts.tight ? lineBlocked(p.x, p.z, w.x, w.z, 0.75) && !legClear(p.x, p.z, w.x, w.z) : lineBlocked(p.x, p.z, w.x, w.z, 0.75)));
      if (!stale || S.cool > 0 || budget <= 0 || spent >= msBudget) {      // (and he keeps the way he has till he may ask for another)
        if (S.chk <= 0) S.chk = CHECK_MIN;
        setT(t, w.x, w.z);
        S.wx = w.x; S.wz = w.z;
        followers++;
        return;
      }
      S.chk = CHECK_MIN; S.pts = null; S.stall = 0;
    }

    /* A DOOR THAT WILL NOT OPEN FOR HIM IS BETWEEN HIM AND IT. No search (it
       would look at everything there is on his side first) and no walk to the
       leaf to lean on it: his own brain is told there is no way (o.sealed), and
       it may drop the errand. `false` from it means he goes as near as he can
       and waits there, as before. */
    if (o.sealed && S.cool <= 0 && canReach(a, p.x, p.z, gx, gz) === false) {
      if (o.sealed(a, gx, gz)) {
        S.pts = null; S.wx = S.wz = null; S.gx = t.x; S.gz = t.z; S.rx = NaN; S.need = 0; S.chk = 0; S.stall = 0; S.cool = 0;
        nTurned++;
        return;
      }
    }

    // ---- plan (budgeted across the whole cast) ----
    if (S.cool <= 0 && budget > 0 && spent < msBudget) {
      budget--; S.cool = REPLAN_MIN;
      const pt0 = (window.performance && performance.now) ? performance.now() : Date.now();
      const pts = plan(p, { x: gx, z: gz });
      spent += ((window.performance && performance.now) ? performance.now() : Date.now()) - pt0;
      if (pts && pts.length) {
        S.pts = pts; S.i = 0; S.stall = 0;
        if (pts.partial && !pts.sealed) { const e = pts[pts.length - 1]; pts.vain = Math.hypot(e.x - p.x, e.z - p.z) < 1; }
        const w = pts[0];
        setT(t, w.x, w.z); S.wx = w.x; S.wz = w.z;
        followers++;
        return;
      }
      // Not even a partial walk — already as near as the world allows. Do not
      // burn a search on this goal again for a while; grind-avoidance below.
      S.slide = SLIDE_TIME;
      S.cool = PARTIAL_RETRY;
    }

    // ---- wall-follow: the "bump, then look for a way round" fallback -------
    // city/citynav.js's context-steer kernel, the one a thousand pedestrians
    // already run: a danger map of the walls in reach, and the heading that
    // still points somewhere near the goal survives. A body doing this reads
    // as looking for a way round rather than pressing into the wall.
    if (S.slide > 0 && S.stall > STALL_SPAN && CBZ.cityNav && CBZ.cityNav.contextSteer) {
      const s = CBZ.cityNav.contextSteer(p.x, p.z, dgx / dg, dgz / dg, null, 0, S.sx, S.sz, null, 1, p.y || 0);
      const L = Math.hypot(s.x, s.z);
      if (L > 1e-4) {
        S.sx = s.x / L; S.sz = s.z / L;
        setT(t, p.x + S.sx * 3.0, p.z + S.sz * 3.0);
        S.wx = t.x; S.wz = t.z;
        slides++;
      }
    }
  }

  /* step(actor, pos, target, dt, opts) — ONE BODY, called by its own mover with
     `target` in its FINAL state for the frame.

     The prison version of this began as an updater ahead of the mover, and the
     day blocks improved immediately while the curfew block did not move at all.
     The reason was four lines into entities/npc.js, which writes `target`
     ITSELF (the night muster, the bed, the authored way) and then integrates in
     the same breath: anything decided before that call is overwritten by it.
     So the navigator is not a pass over the cast; it is a step the mover takes.

     opts: {speed, slack, nearGoal, arrive, sealedWait, wait(actor, seconds),
            goalY — the goal's floor height, when the caller knows it,
            sealed(actor, gx, gz) — there is no way: true when he has given the
            errand up and `target` is somewhere he can go} */
  const NO_OPTS = {};
  function step(a, p, t, dt, opts) {
    if (!a || !p || !t) return false;
    // every door question asked while steering this body is about HIM
    planActor = a;
    try { return stepFor(a, p, t, dt, opts); } finally { planActor = null; }
  }
  function stepFor(a, p, t, dt, opts) {
    const o = opts || NO_OPTS;
    if (levelStep(a, p, t, dt, o)) return true;   // walking a route between floors
    if (!blocked || budget < 0) return false;
    if (!inWindow(p.x, p.z)) return false;      // outside the built window: not ours
    if (aboveGrid(p)) {                         // up a storey: not this grid's floor
      const S = a._nav;
      if (S && S.wx != null) {
        if (Math.abs(t.x - S.wx) < 1e-4 && Math.abs(t.z - S.wz) < 1e-4) setT(t, S.gx, S.gz);
        S.pts = null; S.wx = S.wz = null;
      }
      return false;
    }
    follow(a, p, t, dt, o);
    return owns(a);
  }

  /* ---- 5. LEVELS: THE STAIR LAYER ---------------------------------------
     The grid above is flat. A guard whose man is a storey up walked to the
     square under him and stood there looking at the ceiling, because nothing
     said one floor joins another. CBZ.stairs (systems/stairs.js) now does:
     every flight a builder makes is a LINK, and route(from, to) chains them
     into waypoints. This layer is the one place a mover meets it, in front of
     the grid follower every mover already calls (city peds via pedNav, the
     prison's inmates via prisonNav, the screws' walkTo):
       · the goal's LEVEL comes from opts.goalY, or — for a chase, which is
         most of what crosses floors — from the mark the target is on: the
         player (his last STANDING height, never the top of a jump) or the
         body's own `rage` target. No level → exactly the old behaviour.
       · a goal on another level asks route() once and caches the answer on
         the body (`_lvl`); it asks again only when the goal changes level, or
         after LV_REPLAN s of a floor leg once the goal has walked LV_MOVED m.
         Never mid-flight, never per frame, LV_ASKS a frame for the cast.
       · floor legs go through the grid when the leg is on the ground floor
         the grid describes; stair legs are point to point (the grid reads a
         flight as a wall or as the floor under it). groundAt carries the Y.
       · no route (floors with no stairs registered between them) → the old
         behaviour: hold under the mark, not grind at the ceiling. */
  const LV_REPLAN = 1.5;       // s of a floor leg before a moved goal is re-routed
  const LV_POP_H = 0.5;        // a waypoint is reached inside this, horizontally...
  const LV_POP_V = 0.6;        // ...and this, vertically
  const LV_NEAR_POP = 0.8;     // s stood on a waypoint whose height he can't match: go on
  const LV_GIVEUP = 8;         // s on one waypoint: the route is wrong, drop it
  const LV_RETRY = 2.5;        // s before a body whose route() said "none" asks again
  const LV_ASKS = 6;           // route() calls per frame, the whole cast
  const LV_MOVED = 3.0;        // m the goal must walk before a floor-leg re-plan
  const MARK_ON2 = 0.6 * 0.6;  // a target this close to the player is aimed AT him
  const MARK_R2 = 3.0 * 3.0;   // ...and this close, for a body that is about him
  const ABOVE_GRID = 1.2;      // m over the ground the grid was built for
  let lvAsks = 0, lvClock = NaN, lvRoutes = 0, lvNone = 0, lvWalking = 0;
  let playerFloorY = null;
  const _lvFrom = { x: 0, y: 0, z: 0 }, _lvTo = { x: 0, y: 0, z: 0 };

  // the grid is the GROUND floor's (FOOT..HEAD are absolute heights): a body
  // on a storey above it is among other walls entirely, and routing him round
  // the partitions of the floor below him is worse than walking straight
  function aboveGrid(p) {
    if (!(p.y > ABOVE_GRID)) return false;
    let base = 0;
    if (CBZ.floorAt) { try { base = +CBZ.floorAt(p.x, p.z) || 0; } catch (e) { base = 0; } }
    return p.y - base > ABOVE_GRID;
  }
  function markY(a, t, o) {
    if (o.goalY != null && Number.isFinite(o.goalY)) return o.goalY;
    const P = CBZ.player;
    if (P && P.pos && !P.dead) {
      if (P.grounded !== false || playerFloorY == null) playerFloorY = P.pos.y;
      const dx = t.x - P.pos.x, dz = t.z - P.pos.z, d2 = dx * dx + dz * dz;
      // ON him (a chase aims at his feet), or near him for a body that is
      // about him (his mark, his crew, a hunt) — never a patrol corner that
      // happens to sit under the gallery he is standing on
      if (d2 < MARK_ON2) return playerFloorY;
      if (d2 < MARK_R2 && (a.rage === P || a.companion || a.recruited || a.huntPlayer > 0)) return playerFloorY;
    }
    const r = a.rage;
    if (r && r !== P && r.pos && Number.isFinite(r.pos.y)) {
      const dx = t.x - r.pos.x, dz = t.z - r.pos.z;
      if (dx * dx + dz * dz < MARK_R2) return r.pos.y;
    }
    return null;
  }
  function lvDrop(L, t, restore) {
    if (restore) setT(t, L.gx, L.gz);
    L.pts = null; L.wx = L.wz = null;
  }
  function levelStep(a, p, t, dt, o) {
    const STR = CBZ.stairs;
    if (!STR || !STR.route) return false;
    const clock = CBZ.game ? +CBZ.game.elapsed : NaN;
    if (clock !== lvClock) { lvClock = clock; lvAsks = 0; lvWalking = 0; }
    let L = a._lvl;
    // `t` still reads back what this layer wrote: nobody changed the errand
    const readBack = !!(L && L.wx != null && Math.abs(t.x - L.wx) < 1e-4 && Math.abs(t.z - L.wz) < 1e-4);
    let gx, gz, gy;
    if (readBack) {
      gx = L.gx; gz = L.gz;
      gy = (o.goalY != null && Number.isFinite(o.goalY)) ? o.goalY : L.gy;
    } else {
      gx = t.x; gz = t.z; gy = markY(a, t, o);
    }
    const DY = STR.LEVEL_DY || 0.9;
    const active = !!(L && L.pts);
    if (gy == null || (!active && Math.abs(gy - p.y) < DY)) {
      if (L) lvDrop(L, t, readBack);
      return false;
    }
    if (!L) L = a._lvl = { pts: null, i: 0, gx: gx, gz: gz, gy: gy, wx: null, wz: null, age: 0, cool: 0, near: 0, onWp: 0 };
    L.cool -= dt; L.age += dt;
    const onFlight = active && L.i < L.pts.length && !!L.pts[L.i].stair;
    // on the goal's floor and off the flight: the plain follower has it from here
    if (active && !onFlight && Math.abs(gy - p.y) < DY) { L.gx = gx; L.gz = gz; lvDrop(L, t, readBack); return false; }
    const levelMoved = active && Math.abs(gy - L.gy) >= DY;
    const walked = active && L.age > LV_REPLAN && Math.hypot(gx - L.gx, gz - L.gz) > LV_MOVED;
    if (!active || ((levelMoved || walked) && !onFlight)) {
      if (L.cool > 0 || lvAsks >= LV_ASKS) {
        if (!active) { L.gx = gx; L.gz = gz; lvDrop(L, t, readBack); return false; }
        // (a live route keeps being walked until the asking is free again)
      } else {
        lvAsks++;
        _lvFrom.x = p.x; _lvFrom.y = p.y; _lvFrom.z = p.z;
        _lvTo.x = gx; _lvTo.y = gy; _lvTo.z = gz;
        let r = null;
        try { r = STR.route(_lvFrom, _lvTo); } catch (e) { r = null; }
        L.age = 0; L.gx = gx; L.gz = gz; L.gy = gy;
        if (!r || !r.length) {
          if (!r) lvNone++;
          L.cool = LV_RETRY;
          lvDrop(L, t, readBack);
          return false;
        }
        lvRoutes++;
        L.pts = r; L.i = 0; L.near = 0; L.onWp = 0;
      }
    }
    const pts = L.pts;
    // the mark moves; the stairs do not — the last leg follows him
    const end = pts[pts.length - 1];
    if (!end.stair) { end.x = gx; end.z = gz; end.y = gy; }
    L.gx = gx; L.gz = gz;
    L.onWp += dt;
    while (L.i < pts.length) {
      const w = pts[L.i];
      const dh = Math.hypot(w.x - p.x, w.z - p.z);
      L.near = dh < LV_POP_H ? L.near + dt : 0;
      // a mover whose feet cannot match the waypoint's height is let through
      // after a beat rather than left standing on it
      if (dh < LV_POP_H && (Math.abs(w.y - p.y) < LV_POP_V || L.near > LV_NEAR_POP)) {
        L.i++; L.near = 0; L.onWp = 0; continue;
      }
      break;
    }
    if (L.i >= pts.length || L.onWp > LV_GIVEUP) {
      if (L.i < pts.length) L.cool = LV_RETRY;         // gave up: not straight back in
      lvDrop(L, t, true);
      return false;
    }
    const w = pts[L.i];
    setT(t, w.x, w.z);
    if (!w.stair && blocked && budget >= 0 && inWindow(p.x, p.z) && !aboveGrid(p) && Math.abs(w.y - p.y) < DY) {
      follow(a, p, t, dt, o);           // a floor leg on the ground floor: doors, not walls
    }
    L.wx = t.x; L.wz = t.z;
    lvWalking++;
    return true;
  }

  // ---- 6. PUBLIC ---------------------------------------------------------
  CBZ.navGrid = {
    focus: focus,
    ready: () => !!blocked,
    inWindow: inWindow,
    standable: standable,
    lineBlocked: lineBlocked,
    nearestFree: (x, z, rings, los) => nearestFree(x, z, rings, los),
    cellCentre: (id) => ({ x: cx(id % nx), z: cz((id / nx) | 0) }),
    plan: plan,
    canReach: canReach,                 // (actor, x0, z0, x1, z1) -> true | false | null (not known yet)
    roomAt: roomAt,
    step: step,
    owns: owns,
    frame: frame,
    idle: idle,
    version: () => version,
    cell: STEP,
  };

  CBZ.navGridAudit = function () {
    let open = 0;
    if (blocked) for (let i = 0; i < blocked.length; i++) if (!blocked[i]) open++;
    return {
      built: !!blocked, building: !!job, builds: builds,
      cells: blocked ? blocked.length : 0, openCells: open, grid: [nx, nz], step: STEP,
      centre: [Math.round(cx0), Math.round(cz0)], half: half, version: version,
      buildMs: Math.round(buildMs * 100) / 100,
      plans: plans, partials: partials, planFails: planFails,
      lastPlanMs: Math.round(lastPlanMs * 100) / 100, lastNodes: lastNodes,
      followers: followers, slides: slides, turnedBack: nTurned,
      rooms: RM ? RM.of.size : 0,
      stairRoutes: lvRoutes, stairNone: lvNone, stairWalking: lvWalking,
    };
  };
})();
