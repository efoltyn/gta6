/* ============================================================
   core/citystream.js — GANG CITY STREAMS: the whole city never exists at once.

   Owner, 2026-09-29: "The point is that jail opens on my phone and runs on
   my phone and Gang City doesn't." The jail is a few hectares of dense,
   authored world. Gang City was a continent built in one go: every town,
   every estate, every highway, 130k colliders, in memory at once. On an
   iPhone that is an OOM kill before the first frame.

   THE MODEL. The live game boots a SLICE (core/slice.js) centred on where
   the player will stand: everything that can be seen from there is built,
   the rest of the continent is data only (regions, roads, water, the map)
   plus the far terrain. Then, as the player moves, this file keeps the
   slice under them:
     • the slice centre follows the player (re-centred when they have moved
       half its radius), so every "keep" question core/slice.js answers
       tracks the player;
     • JOBS that were out of range run when their rect comes into range:
         - a landmass builder the boot skipped (its replayed data records are
           swapped for the real ones it registers),
         - any CBZ.sliceAt(rect, fn) a builder deferred (the per-area unit:
           a town, a compound, a tile of dressing);
     • built content that falls out of range is PARKED: detached from the
       scene, its GPU buffers released, its colliders and platforms taken out
       of the broadphase. Walking back re-attaches it (three re-uploads).
       A job declared `pure` (only geometry + colliders/platforms) is freed
       outright and simply re-runs next time: its JS memory goes too.

   THE BUDGET. A slice is sized by COST, not distance: the jail's measured
   footprint (speed.mjs --modes escape: ~11.3k meshes, ~2.3M visible tris,
   ~0.44 s build) is the proven phone budget. The per-cell cost map comes from
   the slice manifest (src/city/slice_manifest.js: every builder's meshes and
   build ms over its 400 m cells); CBZ.streamRadius() grows the playable
   radius until the keep circle (radius + fog band) would pass the budget.
   Dense downtown gets a small slice, the countryside a big one.

   API (for builders):
     CBZ.sliceAt(rect, fn, opts)   rect {minX,maxX,minZ,maxZ}; fn builds the
       geometry for that rect (adding to the scene / city.root, pushing
       colliders/platforms). Runs NOW when there is no slice or the rect is in
       range; is QUEUED when streaming; is DROPPED in a tool slice. opts:
       { name, pure: true when fn only adds objects + colliders/platforms
         and nothing else holds what it made (then it can be freed and re-run),
         defer: true for a job wider than a lot (a district): it is never
         run inside the world build, the streamer builds it (see sliceAt),
         see: true for what has no far copy: it stands out to the haze (more, below) }.
       Nothing may depend synchronously on fn having run.

   ?stream=1 streams (opt-in for now, see CFG.CITY_STREAM below); without it
   the whole city builds as before. ?slice=<name> is a fixed tool slice.
============================================================ */
(function () {
  "use strict";
  // (Safari's collector counts an array that made its own room twice, one laid over a buffer once: core/heldpack.js cut)
  function roomy(T, n) { return new T(new ArrayBuffer(n * T.BYTES_PER_ELEMENT)); }
  const CBZ = (window.CBZ = window.CBZ || {});
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  let q = null;
  try { q = new URLSearchParams(location.search); } catch (e) { q = null; }
  const streamParam = q ? q.get("stream") : null;
  // (history: opt-in until it won memory; measured on phone-fit it takes the
  // phone profile from 1909 to ~970 MB live at the downtown spawn)
  // ON by default on a phone / tablet (core/slice.js CBZ.STREAM_WANTED, which
  // also decided whether the manifest loads), opt-in elsewhere with ?stream=1
  if (CFG.CITY_STREAM == null) CFG.CITY_STREAM = CBZ.STREAM_WANTED != null ? !!CBZ.STREAM_WANTED : (streamParam === "1" || streamParam === "true");

  /* THE JAIL BUDGET. Measured with tools/speed.mjs --modes escape (seed 90210,
     2026-09-29): 11,334 meshes, 2.29M visible tris, 64 programs, build 439 ms
     + first frame 812 ms, load 4.9 s under a load-95 box. A streamed slice's
     keep circle may hold about this much (meshes as built, before batching). */
  const BUDGET = CBZ.STREAM_BUDGET = { meshes: 12000, buildMs: 900, geoMB: 80, tris: 3000000 };

  // Is streaming the way this boot runs? Decided when the city first builds
  // (the mode is known then): a city boot with no fixed ?slice= and no trace.
  function streamWanted() {
    if (CFG.CITY_STREAM === false) return false;
    if (CBZ.SLICE_TRACE) return false;
    if (CBZ.slice && !CBZ.slice.stream) return false;     // a fixed tool slice
    return true;
  }

  /* ---- the cost map (per 400 m cell, from the slice manifest) ---------- */
  let costMap = null;
  function buildCostMap() {
    const M = CBZ.SLICE_MANIFEST; if (!M || !M.builders) return null;
    const cell = M.cell || 400, map = new Map();
    // MEASURED: the finished city's own per-cell census (city-slice-trace)
    if (M.cellCost) {
      for (const k in M.cellCost) {
        const c = k.split(",").map(Number), v = M.cellCost[k];
        map.set(k, { meshes: v[0], tris: v[1], kb: v[2], ms: 0, x: (c[0] + 0.5) * cell, z: (c[1] + 0.5) * cell });
      }
      return { cell, map, measured: true };
    }
    for (const k in M.builders) {
      const b = M.builders[k];
      if (!b.cells || !b.cells.length || b.terrain) continue;
      const w = 1 / b.cells.length;
      for (const c of b.cells) {
        const key = c[0] + "," + c[1];
        const e = map.get(key) || { meshes: 0, ms: 0, x: (c[0] + 0.5) * cell, z: (c[1] + 0.5) * cell };
        e.meshes += b.meshes * w; e.ms += b.ms * w;
        map.set(key, e);
      }
    }
    return { cell, map };
  }
  // what the keep circle (x, z, keepR) costs
  CBZ.streamCost = function (x, z, keepR) {
    if (!costMap) costMap = buildCostMap();
    if (!costMap) return { meshes: 0, ms: 0, tris: 0, geoMB: 0 };
    let meshes = 0, ms = 0, tris = 0, kb = 0;
    const h = costMap.cell / 2;
    for (const e of costMap.map.values()) {
      const cx = Math.max(e.x - h, Math.min(x, e.x + h)), cz = Math.max(e.z - h, Math.min(z, e.z + h));
      if ((cx - x) * (cx - x) + (cz - z) * (cz - z) > keepR * keepR) continue;
      meshes += e.meshes; ms += e.ms; tris += e.tris || 0; kb += e.kb || 0;
    }
    return { meshes: Math.round(meshes), ms: Math.round(ms), tris: Math.round(tris), geoMB: Math.round(kb / 1024) };
  };
  // the playable radius at (x, z) the jail budget allows (150..900 m)
  CBZ.streamRadius = function (x, z, view) {
    let r = 150;
    for (let t = 200; t <= 900; t += 50) {
      const c = CBZ.streamCost(x, z, t + view);
      if (c.meshes > BUDGET.meshes || c.ms > BUDGET.buildMs || c.geoMB > BUDGET.geoMB || c.tris > BUDGET.tris) break;
      r = t;
    }
    return r;
  };

  /* ---- boot: become a slice centred on the spawn ----------------------- */
  // Called by city/world.js at the top of buildCity. The spawn is the city
  // centre (the rooftop / street spawn is downtown); reset() places the
  // player and the streamer re-centres on them from the first tick.
  /* THE CENTRE FOLLOWS THE PLAYER WITHIN RECENTRE_M metres (the 10 Hz tick
     re-centres cheaply). It was r * 0.3 (45 m at r 150): every metre of it is
     a ring of city built all round that nobody can see. */
  const RECENTRE_M = CBZ.deviceClass === "phone" ? 30 : 55;
  CBZ.streamBegin = function (cx, cz) {
    if (!streamWanted() || CBZ.slice) return false;
    /* what must be the real thing: core/sight.js's `detail` ring (the ground
       fog's end + 36 m). Past it, out to the airborne horizon, only content
       with a FAR FORM may be seen (the metro HLOD, which carries the far
       copy of every building, city/metro.js BUILT; the forest's mid copies
       and impostors, scenery pools, which never park: core/slice.js
       isHorizon). Capped by SG.build so an airborne eye or Floor 50 terrace
       never forces synchronous ground-detail builds 6 km away. */
    const view = function () {
      const SG = CBZ.sight();
      // While airborne, ground-detail jobs (interiors, street props, local towns)
      // sit at ground level while metro HLOD (BUILT) already renders every building
      // silhouette out to 11+ km. Convert airborne spherical detail radius into its
      // horizontal ground footprint so high-altitude flight (>900 m) stops churning
      // invisible street-level builds, while low flyover (<=450 m) streams smoothly.
      if (SG.airborne) {
        const P = CBZ.player;
        const alt = Math.max(0, (SG.y || 0) - 30);
        // While flying fast (>38 m/s) or high (>260 m) in an aircraft, BUILT
        // metro HLOD already draws every building silhouette cleanly — don't
        // stall flight building 75+ street-level interior/shop jobs per second.
        // As soon as the pilot slows/descends to land, street detail streams in.
        if (P && CBZ.aloft(24) && (alt > 260 || (SG.speed || 0) > 38)) return 0;
        const airR = CBZ.isMobileDevice ? 480 : 620;
        if (alt >= airR) return 0;
        return Math.round(Math.sqrt(airR * airR - alt * alt));
      }
      const raw = CBZ.deviceClass === "phone"
        ? Math.min(SG.far, Math.max(SG.detail - 20, 260))
        : Math.max(SG.detail, SG.far + (CBZ.isMobileDevice ? 40 : 120));
      const cap = SG.build > 0 ? SG.build : raw;
      return Math.min(raw, cap);
    };
    const S = {
      name: "stream", stream: true, x: cx, z: cz, r: 300,
      label: "Gang City (streamed)",
      view: view,
      /* THE KEEP CIRCLE IS WHAT CAN BE SEEN, NO MORE, PLUS WHERE THE PLAYER
         IS GOING. The player is never more than RECENTRE from the centre
         (the centre follows at that distance) and sees `view` from there.
         A moving player keeps a CAPSULE (core/slice.js): the circle swept
         along (ax, az), where the body will be after 6 s of travel at its
         speed and heading (core/sight.js sightAhead: up to 450 m on the
         ground, 2 km in a plane), so everything ahead is built before the
         camera gets there. `lead` is a quarter of that on every side (a
         turn). It was r + view: the whole playable radius again on top. */
      lead: 0, ax: 0, az: 0,
      // (what the lens hangs away from the body counts in play only: over a menu it hangs
      // sixty metres off a man who is not in this world yet, and the world was built
      // sixty metres further out for it)
      /* A FAST AIRCRAFT BUILDS NOTHING NEW DOWN THERE, BUT WHAT STANDS STAYS. `view` is 0 above 38 m/s, and so was this: in the second
         a plane left the runway every street, lamp and tree round it was put away, fifty metres under the wing. What is built stays
         until it is out of the range a slow aircraft would see it in. */
      keepR: function () {
        const v = S.view();
        if (v <= 0) { const G = CBZ.sight(), alt = Math.max(0, (G.y || 0) - 30), R = CBZ.isMobileDevice ? 480 : 620; return G.airborne && alt < R ? RECENTRE_M + Math.round(Math.sqrt(R * R - alt * alt)) : 0; }
        return RECENTRE_M + v + S.lead + (CBZ.game && CBZ.game.state !== "playing" ? 0 : Math.min(400, CBZ.sight().eyeOff));
      },
    };
    CBZ.slice = S;
    S.r = CBZ.SLICE_MANIFEST ? CBZ.streamRadius(cx, cz, view()) : 300;
    armTicker();
    return true;
  };

  /* ---- jobs ------------------------------------------------------------- */
  const jobs = [];            // { rect, fn, name, pure, state: 'queued'|'built'|'parked', objs, cols, plats, ms }
  CBZ.streamJobs = jobs;

  function rectKeeps(r, pad) { return CBZ.sliceKeepsRect(r.minX, r.maxX, r.minZ, r.maxZ, pad || 0); }
  /* A SKIPPED BUILDER IS WANTED BY ITS CELLS, NOT THEIR BOX. Its rect is the
     box round every 400 m cell it draws in, and a builder whose cells are
     scattered (bunkers.js: three sites kilometres apart; metro_structs.js:
     fifteen) has a box that holds the downtown spawn while not one of its
     cells is in sight: the streamer built the whole builder at boot (the
     bunkers' 7 MB of hidden interiors, ~400 ms on the phone profile). The
     box still decides parking; wanting it asks the cells. */
  function jobKeeps(j, pad) {
    if (!rectKeeps(j.rect, pad)) return false;
    const C = j.cells; if (!C || CFG.STREAM_BUILDER_CELLS === false) return true;   // (?cfg_STREAM_BUILDER_CELLS=0: the A/B)
    for (let i = 0; i < C.length; i++) if (rectKeeps(C[i], pad)) return true;
    return false;
  }
  /* WHAT A JOB DRAWS IS NOT ITS RECT. A builder's rect is where it was asked
     to build; what it builds can stand past it (a lot's forecourt, a town's
     edge parcels, a pruned cell's long buildings): measured, up to 60 m and
     more. Wanted and judged "in view" by its rect alone, such a job was built
     at the edge of the keep circle with its near edge already inside the view
     (a pop, measured on the drive). So a job is wanted, and counted in view,
     by its rect grown by its SPILL: measured when it settles (its objects'
     bounds past the rect, +10 m), and used from its next run on. */
  /* A job never built: 60 m on the desktop (the stream-job group that popped
     at 750 m on the drive spills 50 m+ past its rect, and the desktop has the
     memory to build that early), its rect alone on a phone or tablet, where a
     blanket 60 m cost 4% of the drive's memory peak in the paired A/B; the
     measured spill pads every job's next run on every device. */
  const SPILL_UNKNOWN = CBZ.isMobileDevice ? 0 : 60;
  function spillOf(j) { return j.spill != null ? j.spill : SPILL_UNKNOWN; }
  const _sb = window.THREE ? new window.THREE.Box3() : null, _gb = window.THREE ? new window.THREE.Box3() : null, _gm = window.THREE ? new window.THREE.Matrix4() : null;
  function measureSpill(job) {
    if (!_sb || !job.rect || !job.objs || !job.objs.length) return;
    _sb.makeEmpty();
    for (const it of job.objs) {
      const o = it.o; if (!o) continue;
      o.updateWorldMatrix(true, true);
      o.traverse(function (c) {
        if (!c.isMesh || c.isInstancedMesh) return;            // a pool's box is its prototype's, not its spread
        const g = c.geometry; if (!g) return;
        if (!g.boundingBox) { const p = g.attributes && g.attributes.position; if (!p || !p.array) return; try { g.computeBoundingBox(); } catch (e) { return; } }
        if (!g.boundingBox || g.boundingBox.isEmpty()) return;
        _gb.copy(g.boundingBox).applyMatrix4(CBZ.worldOf ? CBZ.worldOf(c, _gm) : c.matrixWorld); _sb.union(_gb);
      });
    }
    if (_sb.isEmpty()) { job.spill = 0; return; }
    const r = job.rect;
    const sp = Math.max(0, r.minX - _sb.min.x, _sb.max.x - r.maxX, r.minZ - _sb.min.z, _sb.max.z - r.maxZ);
    job.spill = Math.min(400, Math.round(sp)) + (sp > 0 ? 10 : 0);
  }

  function cityRoot() { const A = CBZ.city && CBZ.city.arena; return (A && A.root) || (CBZ._cityRootBuilding || null); }

  /* WHAT A JOB LEAVES BEHIND, SO IT CAN BE TAKEN BACK. A builder writes
     into shared lists (CBZ.* arrays: shops, lots, work anchors, doors,
     updaters...; the arena's arrays; any module list registered with
     CBZ.streamBus). runCaptured notes each list's length before the job and
     keeps what was appended. A far job is then FREED, not just parked
     (freeJob below): its objects leave and are disposed, its entries leave
     every list, and next time it simply runs again. The world's plain DATA
     (regions, roads, water, no-spawn, frontier, biome blends) stays: the map
     and traffic read it everywhere; a re-run takes its own old copies out
     first so nothing is registered twice. */
  const DATA_BUSES = { regions: 1, roads: 1, waterBodies: 1, noSpawn: 1, frontierRoads: 1, frontierLandmarks: 1, _biomeBlendSpecs: 1 };
  const OWN_BUSES = { colliders: 1, platforms: 1, losBlockers: 1, streamJobs: 1, updaters: 1, always: 1, atCut: 1 };
  const moduleBuses = [];
  CBZ.streamBus = function (arr, name) { if (Array.isArray(arr) && moduleBuses.indexOf(arr) < 0) { moduleBuses.push(arr); arr._busName = name || "module"; } };
  // a registry that is not a plain list (city/placement.js's cell hash) says
  // how to count, list and take back what a job added: { mark(), since(m), drop(items) }
  const busHooks = [];
  CBZ.streamBusHook = function (h) { if (h && busHooks.indexOf(h) < 0) busHooks.push(h); };
  // (which of the three thousand names on CBZ are lists: asked anew for every capture but a quiet one's, which comes
  // fifty times in a second and would pay more for the asking than for its piece of the lift)
  /* (ASKED ONCE A CAPTURE, NOT TWICE. CBZ has over five thousand names, and to list them is a third of a millisecond: at
     the start and at the end of twenty-five hundred captures in one loading that was two seconds. The end of a capture
     has seen every name there is; the next one begins with that, if it begins in the same breath: `whole` is taken back
     as soon as anybody else has had a turn.) */
  let listNames = null, listNamesAt = -1e9, whole = false;
  const breath = function () { whole = false; };
  /* (AND IN PLAY A PIECE OF A JOB DOES NOT ASK FOR THE NAMES AT ALL. To list them is half a millisecond on a fast machine, to look
     which of them hold a list now a tenth. Twice a piece, a piece a frame: of the four milliseconds a frame the town is built in,
     one and a half went here. The names are asked for where a job begins and where it ends, and once a second between: in play
     nobody makes a new one. What a known name holds is looked at every time.) */
  // (nor at those that hold a function, a number or a word, nine in ten of them: none of these is a list a moment later. What is empty may be.)
  let allNames = null, allNamesAt = -1e9;
  // (the same names as last time are the same list)
  function listsNow(part) {
    const now = performance.now(), was = listNames || [];
    if (!part || CBZ.cardUp || !allNames || now - allNamesAt > 1000) {
      const may = []; for (const k of Object.keys(CBZ)) { const v = CBZ[k]; if (v == null || typeof v === "object") may.push(k); }
      allNames = may; allNamesAt = now;
    }
    let n = 0, out = null;
    for (const k of allNames) if (Array.isArray(CBZ[k]) && !OWN_BUSES[k]) { if (!out && was[n] !== k) out = was.slice(0, n); if (out) out.push(k); n++; }
    listNamesAt = now; return out || (n === was.length ? was : was.slice(0, n));
  }
  // every shared list once: fn(list, name)
  const met = new WeakMap(), arenaNames = {}; let round = 0;
  function eachList(quiet, part, fn) {
    if (!whole && (!quiet || !listNames || performance.now() - listNamesAt > 1000)) listNames = listsNow(part);
    const now = ++round, add = function (arr, name) { if (!Array.isArray(arr) || met.get(arr) === now || !Object.isExtensible(arr)) return; met.set(arr, now); fn(arr, name); };
    for (const k of listNames) add(CBZ[k], k);
    const A = CBZ.city && CBZ.city.arena;
    if (A) for (const k of Object.keys(A)) { const v = A[k]; if (Array.isArray(v)) add(v, arenaNames[k] || (arenaNames[k] = "arena." + k)); }
    for (const m of moduleBuses) add(m, m._busName);
  }
  /* (WHAT A CAPTURE NOTES IT WRITES OVER WHAT THE LAST ONE NOTED, one book for each that runs inside another. Sixty times a second it
     made two copies of all that stands at the top of the world, a set of them and a record for every list: twenty megabytes of that
     lay about, not yet collected, at Frontier's highest point.) */
  const books = []; let deep = 0;
  function noteDown(to, from) { const n = from.length; for (let i = 0; i < n; i++) to[i] = from[i]; return n; }
  function dropItems(arr, items) {
    if (!arr || !items || !items.length) return;
    const drop = new Set(items);
    let w = 0; for (let i = 0; i < arr.length; i++) if (!drop.has(arr[i])) arr[w++] = arr[i];
    arr.length = w;
  }

  // run body under capture: what it adds at the top of the city root and the
  // scene, every collider/platform it pushes and every list it grows
  function capture(job, body, opt) {
    // a job in steps has panes waiting unflushed between its steps, and
    // another job's flush would take them: they are pooled as its own first
    // (checkpoint below). It used to be FINISHED here, every step it had
    // left and its settle in this one call: whatever was near enough to be
    // built at once paid for the rest of a town, or of Fort Brandt 3.6 km
    // away, in its own frame.
    if (stepping && stepping !== job && stepping.state === "building" && !(opt && opt.quiet)) {
      if (CFG.STREAM_STEP_CHECKPOINT === false) { const st = stepping; while (!stepJob(st)) {} settle(st); stepping = null; }
      else if (!stepping._even) checkpoint(stepping);       // (once: a second job's own steps would each be pooled apart by it)
    }
    const root = cityRoot(), scene = CBZ.scene;
    // what is already pending pools up now, so the job's pools hold only its own panes
    if (!(opt && opt.noPre) && CBZ.cityFlushPools) { try { CBZ.cityFlushPools(); } catch (e) {} }
    // WHICH, not how many: a builder that takes something old off the root (a pool
    // it replaces) shifted the count by one, and the first thing it had made, the
    // building itself, slipped under it: in no job, so never merged (277 draws for
    // one shop), and never freed with its parcel.
    // (a copy of the list, and compared place by place: they are the same up to where something was added or taken out)
    const B = books[deep] || (books[deep] = { root: [], scene: [], arr: [], name: [], n: [] }); deep++;
    const had = root ? noteDown(B.root, root.children) : 0, hadS = scene ? noteDown(B.scene, scene.children) : 0;
    const C = CBZ.colliders || [], F = CBZ.platforms || [], c0 = C.length, p0 = F.length;
    const cEnd = C.slice(-64), pEnd = F.slice(-64);
    // the broadphase grid was current before the job: index only what it appends
    const gridWas = !!(CBZ.colliderGridInSync && CBZ.colliderGridInSync()), lastCol = c0 ? CBZ.colliders[c0 - 1] : null;
    let lists = 0; eachList(opt && opt.quiet, opt && opt.noPre, function (arr, name) { B.arr[lists] = arr; B.name[lists] = name; B.n[lists++] = arr.length; });
    const was = listNames;
    const marks = busHooks.map(function (h) { try { return h.mark(); } catch (e) { return null; } });
    const t0 = performance.now();
    // (core/texfree.js stamps every canvas / data texture born meanwhile as this job's)
    const outer = capturing, ownerWas = CBZ._texOwner; capturing = job; CBZ._texOwner = job;
    try { body(); } catch (e) { console.error("[stream job " + (job.name || "?") + "]", e); }
    capturing = outer; CBZ._texOwner = ownerWas;
    // late pools (glass, room deco, masonry) of what it built: now, so they are this job's
    if (!(opt && opt.noPost) && CBZ.cityFlushPools) { try { CBZ.cityFlushPools(); } catch (e) {} }
    const R = { ms: performance.now() - t0, bus: [], data: [], hooks: [], objs: [], cols: null, plats: null };
    busHooks.forEach(function (h, i) { if (marks[i] == null) return; try { const items = h.since(marks[i]); if (items && items.length) R.hooks.push({ h: h, items: items }); } catch (e) {} });
    // (a list that was made by this very job is not among them: a country's first filling station made CBZ.fuelStations, and stayed on it)
    if (!(opt && opt.quiet)) { const names = listsNow(opt && opt.noPost);
      if (names !== was) { const known = new Set(B.arr), old = new Set(was); for (const k of names) { const v = CBZ[k]; if (v.length && !old.has(k) && !known.has(v) && Object.isExtensible(v)) { B.arr[lists] = v; B.name[lists] = k; B.n[lists++] = 0; } } }
      listNames = names; if (!whole) { whole = true; queueMicrotask(breath); } }
    for (let i = 0; i < lists; i++) {
      const arr = B.arr[i], name = B.name[i]; if (arr.length <= B.n[i]) continue;
      (DATA_BUSES[name] || DATA_BUSES[name.replace(/^arena\./, "")] ? R.data : R.bus).push({ arr: arr, items: arr.slice(B.n[i]) });
    }
    if (root) for (const o of newOnes(root.children, B.root, had)) if (!CBZ.sliceCityPool(o)) R.objs.push({ o: o, parent: root });
    if (scene) for (const o of newOnes(scene.children, B.scene, hadS)) if (o !== root) R.objs.push({ o: o, parent: scene });
    B.root.fill(null, 0, had); B.scene.fill(null, 0, hadS); B.arr.fill(null, 0, lists); deep--;
    R.cols = since(CBZ.colliders || [], c0, cEnd);
    R.plats = since(CBZ.platforms || [], p0, pEnd);
    if (gridWas && R.cols.length && CBZ.colliderIndexAppended && (c0 === 0 || CBZ.colliders[c0 - 1] === lastCol)) CBZ.colliderIndexAppended(c0);
    return R;
  }
  // which of `now` were not among the n of `was`, in their order. (What has stayed stands in the order it stood in: both are walked
  // side by side, and only what was taken out or has moved is looked for)
  function newOnes(now, was, n) {
    let j = 0, gone = null;
    for (let i = 0; i < n; i++) if (was[i] === now[j]) j++; else (gone || (gone = [])).push(was[i]);
    const late = now.slice(j); if (!gone || !late.length) return late;
    if (gone.length > 16) gone = new Set(gone);
    return late.filter(function (o) { return gone.has ? !gone.has(o) : gone.indexOf(o) < 0; });
  }
  // what a list has got since it was n long and ended in `end`: a builder that takes an old wall out (a stair that
  // opens the roof) moves the count, and as many of the walls it put up were nobody's
  function since(L, n, end) {
    for (let i = end.length - 1; i >= 0; i--) {
      if (i === end.length - 1 && L[n - 1] === end[i]) return L.slice(n);
      const k = L.lastIndexOf(end[i]); if (k >= 0) return L.slice(k + 1);
    }
    return L.slice(Math.min(n, L.length));
  }
  function adoptCapture(job, R) {
    job.ms = R.ms; job.bus = R.bus; job.data = R.data; job.hooks = R.hooks;
    job.objs = R.objs; job.cols = R.cols; job.plats = R.plats;
    for (const it of R.objs) if (it.o) jobOfTop.set(it.o, job);
    job.state = "built";
  }
  function runCaptured(job) {
    // a re-run: its last run's world data comes out first (it registers it again)
    if (job.data) { for (const d of job.data) dropItems(d.arr, d.items); job.data = null; }
    if (job.stepI != null) { while (!stepJob(job)) {} return; }                // one in flight: finish it
    if (job._settleStep != null) return;                                       // steps already finished; caller runs settle(job)
    adoptCapture(job, capture(job, job.fn));
  }
  /* A JOB IN STEPS (CBZ.sliceAt with an array of fns: a cell of apartment
     blocks, one block a step). A builder is not resumable, but a list of
     independent parts is: each frame runs as many of them as its share
     allows, each under its own capture, and what a step made is held OUT
     of the scene (it is past the fog anyway) until the last step, when the
     job joins the scene and settles (batch, freeze) as one unit, exactly as
     a one-piece job does. The 200 ms cell became twenty 10 ms steps.

     A BUILDER THAT IS RESUMABLE (job.gen: a generator, CBZ.streamQueueBuilder
     gives a landmass builder that publishes `steps` one) is the same job with
     its parts not known ahead: each call runs it to its next yield. Its parts
     are NOT independent (a later one adds to a group an earlier one made), so
     what is held is every top it has made so far, and a blocker under any of
     them waits with it. When the generator ends, one closing capture with an
     empty body does what an array job's last step does around its body: the
     held tops rejoin, the pools flush once.
     Returns true when the job is built. */
  function stepBegin(job) {
    if (job.data) { for (const d of job.data) dropItems(d.arr, d.items); job.data = null; }
    job.stepI = 0; job.state = "building"; job.ms = 0;
    job._acc = { ms: 0, bus: [], data: [], hooks: [], objs: [], cols: [], plats: [], los: [], tops: new Set() };
    job._it = null;
    if (job.gen && !job.steps) { try { job._it = job.gen(); } catch (e) { console.error("[stream job " + (job.name || "?") + "]", e); job._it = null; } }
  }
  function stepAdd(A, R) {
    A.ms += R.ms;
    for (const k of ["bus", "data", "hooks", "objs", "cols", "plats"]) for (const it of R[k]) A[k].push(it);
    for (const it of R.objs) A.tops.add(it.o);
  }
  // the held tops back under their parents, their blockers back in the list
  function stepRejoin(A) {
    for (const it of A.objs) if (it.parent && !it.o.parent) it.parent.add(it.o);
    // (a wall merged into another meanwhile hangs nowhere: whoever took it out did not find it in the list, and it came back for good)
    if (A.los.length && CBZ.losBlockers) for (const m of A.los) if (topOf(m, A.tops || new Set())) CBZ.losBlockers.push(m);
    A.los.length = 0;
  }
  // ... and out again: held out of the scene until the job is whole
  function stepHold(A, l0) {
    for (const it of A.objs) if (it.parent && it.o.parent === it.parent) it.parent.remove(it.o);
    /* ... and out of the LOS list: a held part's world matrices were never
       computed (it has not been under the scene for a render), so a ray
       (a bullet, the camera boom, AI sight) tested it at identity, its
       walls standing at their LOCAL coordinates round the world origin */
    const L = CBZ.losBlockers;
    if (!L || L.length <= l0 || !A.tops.size) return;
    let w = l0;
    for (let i = l0; i < L.length; i++) {
      const m = L[i];
      if (topOf(m, A.tops)) A.los.push(m); else L[w++] = m;
    }
    L.length = w;
  }
  function stepEnd(job) {
    const A = job._acc;
    job.stepI = null; job._acc = null; job._it = null; job._urgent = false;
    A.tops = null;
    job.ms = A.ms;
    adoptCapture(job, A);
    return true;
  }
  function stepJob(job) {
    if (job.stepI == null) stepBegin(job);
    job._even = false;
    const A = job._acc;
    const L = CBZ.losBlockers, l0 = L ? L.length : 0;
    const first = job.stepI === 0;
    if (!job.steps) {
      // a resumable builder: on to its next yield, with a live CBZ.sliceLate clock
      // so nested stepped passes (e.g. facade_openings.js:924) yield on budget
      let done = true;
      const it = job._it;
      const prevLate = CBZ.sliceLate;
      const _guestStep = !CBZ.cardUp && !!(CBZ.net && CBZ.net.guest && CBZ.net.guest());
      const _stepMs = CBZ.cardUp ? 12 : (_guestStep ? (CBZ.frameWorkMs > 12 ? 0.65 : 1.0) : 4);
      const sliceEnd = performance.now() + _stepMs;
      if (!prevLate) CBZ.sliceLate = function () { return performance.now() >= sliceEnd; };
      let R;
      try { R = capture(job, function () { done = !it || !!it.next().done; }, { noPre: !first, noPost: true }); }
      finally { if (!prevLate) CBZ.sliceLate = prevLate; }
      job.stepI++;
      stepAdd(A, R); job.ms = A.ms;
      if (!done) { stepHold(A, l0); return false; }
      stepRejoin(A);
      stepAdd(A, capture(job, function () {}, { noPre: true }));
      return stepEnd(job);
    }
    const last = job.stepI === job.steps.length - 1;
    // the last step: the held parts rejoin the scene first, so the one pool
    // flush at its end (glass, deco, trim, masonry for every part: one set of
    // pools for the job, as a one-piece job gets) finds them under the root
    if (last) stepRejoin(A);
    const l1 = L ? L.length : 0;
    const R = capture(job, job.steps[job.stepI++], { noPre: !first, noPost: !last });
    stepAdd(A, R); job.ms = A.ms;
    if (!last) { stepHold(A, l1); return false; }
    return stepEnd(job);
  }
  /* A CHECKPOINT: the panes a job in steps has pending become ITS pools now
     (its held tops rejoin for the flush, which finds a pane's root through
     its building's parent, and are held again), because something else is
     about to build and flush. A job checkpointed once has two sets of pools
     where an undisturbed one has one. */
  function checkpoint(job) {
    const A = job._acc; if (!A) return;
    const L = CBZ.losBlockers, l0 = L ? L.length : 0;
    stepRejoin(A);
    stepAdd(A, capture(job, function () {}, { noPre: true }));
    job.ms = A.ms;
    stepHold(A, l0); job._even = true;
    CBZ.streamStats.checkpoints = (CBZ.streamStats.checkpoints || 0) + 1;
  }

  /* NESTED JOBS. A job's builder may itself defer parts (a town defers each
     parcel's shell). Inside a running job, a part that is in sight runs
     inline and belongs to that job; one that is not is queued as the job's
     CHILD: it builds when seen, and goes when its parent is parked or freed. */
  let capturing = null;
  CBZ.sliceAt = function (rect, fn, opts) {
    // fn: one function, or an ARRAY of independent parts (a job in steps)
    let steps = null;
    if (Array.isArray(fn)) {
      steps = fn.filter(function (f) { return typeof f === "function"; });
      if (!steps.length) return null;
      fn = function () { for (const f of steps) { try { f(); } catch (e) { console.error("[stream step]", e); } } };
    }
    if (typeof fn !== "function") return null;
    const s = CBZ.slice;
    if (!s) { fn(); return null; }
    if (s.stream && capturing && rectKeeps(rect)) { fn(); return null; }
    const job = { rect: rect, fn: fn, steps: steps && steps.length > 1 ? steps : null, gen: (opts && opts.gen) || null, name: (opts && opts.name) || "", pure: !!(opts && opts.pure), state: "queued", parent: s.stream ? capturing : null, see: seesFar(opts && opts.name, opts) };
    /* opts.defer: A DISTRICT IS NEVER BUILT INSIDE THE WORLD BUILD. A job
       whose rect is wider than a lot can touch the keep circle without lying
       inside it, and what the world build makes beyond that circle the prune
       takes (core/slice.js slicePrune; on a phone it is disposed, with no
       builder to bring it back). Such a job waits for the streamer instead:
       the load's first tick (city/mode.js streamTick(true), before the first
       frame, after the prune and the world's batch pass) builds it if it can
       be seen, whole, as one batched unit that parks as one; anywhere else
       it arrives in its steps as the player nears. */
    if (rectKeeps(rect) && !(s.stream && !capturing && opts && opts.defer)) {
      if (s.stream) { jobs.push(job); if (cityRoot()) runCaptured(job); else runInBoot(job, s.root); } else fn();
      return job;
    }
    if (s.stream) jobs.push(job);         // later, when the player comes near
    return job;
  };

  /* WHAT THE WORLD BUILD STOOD IS STOOD ONCE. While the world is being built there is no arena yet, so a parcel built there and
     then (it lies in the keep circle) took nothing for its own: `objs` empty, the state "built". Put away, that took its walls out
     of the collision and left the house; freed and wanted again, it raised a SECOND house in the first. Fly out of Frontier's
     first town and back, and 115 of its houses stood twice, rooms and all; in Gang City seven homes.
     Such a parcel is off the list as soon as the world stands (dropBoot, the first plan): its houses are taken up by adoptBoot
     below, once, and put away and hung back whole. It remembers what it stood (bootTops), for whoever has it built anew
     (CBZ.streamAgain). One that is never freed (noFree) stays on the list: it cannot be raised twice. */
  function runInBoot(job, root) {
    const had = root ? root.children.slice() : null;
    runCaptured(job); job.bootTops = root ? newOnes(root.children, had, had.length) : [];
  }
  let bootDropped = false;
  function dropBoot() {
    bootDropped = true; let w = 0;
    for (const j of jobs) if (!j.bootTops || j.noFree) jobs[w++] = j;
    CBZ.streamStats.bootParcels = jobs.length - w; jobs.length = w;
  }
  // (built anew after all: what it stood is its own now, with the walls merged for it, and it is a parcel like any other)
  function claimBoot(j) {
    const root = cityRoot(), tops = j.bootTops, mine = []; j.bootTops = null; if (!root || jobs.indexOf(j) >= 0) return;
    for (const o of tops) {
      const q = jobOfTop.get(o); if (q && q !== j) { if (!q.boot) continue; if (q.state === "parked") unpark(q); removeFrom(jobs, [q]); }
      if (o.parent !== root) continue;
      mine.push(o); for (const m of (o.userData && o.userData._batchWalls) || []) if (m && m.parent === root && m.userData._batchTop === o) mine.push(m);
    }
    j.objs = mine.map(function (o) { jobOfTop.set(o, j); return { o: o, parent: root }; });
    jobs.push(j);
  }

  /* WHAT HAS NO FAR COPY IS THERE BEFORE THE HAZE LETS IT BE SEEN. The keep circle is the ring where near things take
     over from far ones, on a phone some 300 m. In Gang City the metro's tiles stand past it. Frontier has far copies of
     its houses and of nothing else: a road, a town's streets, its poles and woods, a smelter's chimney of 42 m, a jail's
     towers came into clear air at 300 m (a chimney 90 pixels high). Such a job (`see`) is wanted out to where the fog
     closes, and stays as far. In Frontier that is every job but a house's or a motel's (COPIED); elsewhere whoever asks
     for it, and what is known to have no far copy (OPEN): the highways, the speedway, a forecourt, and of the builders
     the boot skipped those that are light and are no town (lightAlone, by the manifest's own count of triangles). The
     arena's car parks came at 204 m and a highway at 267, in air that was clear to 480 (owner, 2026-12-23: "I hate how
     trees spawn in view find all things like this and fix"). */
  const COPIED = /^(town lot|shell|bank dress|casino|motel)\b/;
  const OPEN = /^(highway|speedway|forecourt|snow causeway)\b/, LIGHT = 130000;
  const TOWNS = /minicities|countries|\bbank|casino|fitout|wildlife|bunkers|continent|govcomplex|metro\.js/;             // (their houses have copies; or nothing of theirs is seen from afar)
  function lightAlone(key, rec) { return !!rec && rec.tris > 0 && rec.tris <= LIGHT && !TOWNS.test(key || ""); }
  CBZ.streamLightAlone = lightAlone;
  function seesFar(name, opts) { return opts && opts.see != null ? !!opts.see : CBZ.FRONTIER ? !COPIED.test(name || "") : OPEN.test(name || ""); }
  function more(j) {
    if (j.boot && CBZ.slice) { const G = CBZ.sight(); return Math.max(0, Math.max(G.horizonReach || 0, G.reach || 0, G.far || 0) + 60 - Math.max(0, CBZ.slice.view())); }
    if (!j.see || !CBZ.slice) return 0;
    const SG = CBZ.sight(), v = SG.airborne ? 0 : CBZ.slice.view();
    // (what is laid in many steps, a town's ground, its woods, begins a little sooner: five seconds of road on a slow phone)
    return v > 0 ? Math.max(0, SG.far + ((j.gen || j.steps) && !(CBZ.memory && CBZ.memory.tight > 1) ? 142 : 12) - v) : 0;
  }
  CBZ.streamMore = more;

  /* A JOB ITS OWNER DECIDES ABOUT (city/house_metro.js: a metro suburb's
     house made real while the player is on its street). Built now, under the
     same capture and settle as a streamed job (so everything a builder
     registers leaves with it); never listed, so the streamer neither parks
     nor re-runs it. Its owner frees it. */
  CBZ.streamOwnJob = function (rect, fn, name) {
    if (typeof fn !== "function" || !CBZ.slice) return null;
    const job = { rect: rect, fn: fn, steps: null, name: name || "own", pure: false, state: "queued", parent: null, own: true };
    runCaptured(job); settle(job);
    return job;
  };
  CBZ.streamOwnFree = function (job) { if (job && job.own && job.state !== "queued") freeJob(job); };
  // out of the world for a while, and back (a house that is still being built: city/homes.js; its drawing is in use meanwhile, so it is not packed)
  CBZ.streamOwnPark = function (job) { if (job && job.own && job.state === "built") { job.noPack = true; park(job); job.noPack = false; } };
  CBZ.streamOwnUnpark = function (job) { if (job && job.own && job.state === "parked") unpark(job); };

  /* WHAT THE STREAMER MAY TAKE AWAY. Everything a listed job made (the tops
     it added under the city root and the scene) leaves the scene when the job
     is parked, and for good when it is freed. Whoever is about to decide
     something PERMANENT from "this object is in the scene" asks here first:
     city/continent.js cuts the country plate away under a floor only if the
     floor stays (CBZ.plateCarve), because a floor that parks leaves the cut
     open. Returns a test over the jobs as they stand now: (object) -> the job
     that holds it, or null when nothing listed does and it stands for as long
     as the world. One pass over the job list, then a walk up the parents. */
  CBZ.streamHeld = function () {
    const tops = new Map();
    for (const j of jobs) if (j.objs) for (const it of j.objs) if (it.o) tops.set(it.o, j);
    return function (o) {
      for (let p = o; p; p = p.parent) { const j = tops.get(p); if (j) return j; }
      return null;
    };
  };

  /* WHAT IS BUILT INTO A HOUSE LATER IS ITS PARCEL'S. A tower's lift, its stair, the floors that are furnished when
     somebody comes near (core/batch.js, city/elevators.js) are built weeks after the parcel was, outside its capture:
     their walls, their doors, the record of the lift were on nobody's list. The tower left, they stayed: a lift's shut
     doors, solid, where the next tower's lift stood open, and one more of everything at each return. Whoever builds
     into a thing that stands does it in here: `o` a piece of it, fn the building. Its answer is fn's. `quiet`:
     nothing is pooled before or after (a lift goes up in fifty small pieces, and what another parcel has waiting would
     be pooled fifty times); the panes it made are pooled by the next frame, beside their house. */
  function jobOf(o) { for (let p = o; p; p = p.parent) { const j = jobOfTop.get(p); if (j) return j; } return null; }
  // whose is it, a parcel that is still being built among them (its things are held out of the world meanwhile: stepHold)
  CBZ.streamOwnerOf = function (o) {
    const j = jobOf(o); if (j) return j;
    for (const k of [stepping, capturing]) if (k && k._acc && k._acc.tops) for (let p = o; p; p = p.parent) if (k._acc.tops.has(p)) return k;
    return null;
  };
  // this is that parcel's, whoever put it up: it is held, parked and freed with it
  CBZ.streamGive = function (job, o) {
    const it = { o: o, parent: o.parent || cityRoot() }, A = job._acc;
    if (A) { A.objs.push(it); if (A.tops) A.tops.add(o); if (job !== capturing && o.parent) o.parent.remove(o); return; }
    if (!job.objs) return; job.objs.push(it); jobOfTop.set(o, job);
    if (job.state !== "built" && o.parent) o.parent.remove(o);
    CBZ.streamStats.given = (CBZ.streamStats.given || 0) + 1;
  };
  const QUIET = { quiet: true, noPre: true, noPost: true };
  CBZ.streamInto = function (o, fn, quiet) {
    const job = capturing ? null : jobOf(o);
    if (!job || !job.cols || (job.state !== "built" && job.state !== "parked")) return fn();
    const L = CBZ.losBlockers, l0 = L ? L.length : 0;
    let out;
    const R = capture(job, function () { out = fn(); }, quiet ? QUIET : null);
    // (a body is nobody's house: whoever put him here takes him away)
    R.objs = R.objs.filter(function (it) { return !isBody(it.o); });
    for (const k of ["bus", "data", "hooks", "objs", "cols", "plats"]) { if (!job[k]) job[k] = []; for (const it of R[k]) job[k].push(it); }
    for (const it of R.objs) jobOfTop.set(it.o, job);
    if (job.state === "parked") {                                              // (its house is away: it waits with it)
      for (const it of R.objs) if (it.o.parent) it.o.parent.remove(it.o);
      if (R.cols.length) { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(R.cols); else removeFrom(CBZ.colliders, R.cols); }
      removeFrom(CBZ.platforms, R.plats);
      if (L && L.length > l0) takeLos(job);
    }
    CBZ.streamStats.into = (CBZ.streamStats.into || 0) + 1;
    return out;
  };

  /* WHO STILL KNOWS A PIECE THAT WAS LET GO OF: every list the streamer can see (CBZ's, the city's, the ones handed to
     streamBus), and how many of its entries are such a piece or name one. [[list, how many, of]], the most first;
     empty is right. A list inside a file is not seen from here: tools/memscope.mjs --trace Freed finds those. */
  CBZ.streamDead = function () {
    const out = [], names = ["group", "mesh", "m", "root", "ref", "obj", "o", "g", "grp", "_losHome", "pool"];
    const dead = function (x) {
      if (!x || typeof x !== "object") return false;
      if (isFreed(x)) return true;
      for (const k of names) if (isFreed(x[k])) return true;
      const b = x.b || x.bld || x.building || (x.lot && x.lot.building);
      return !!(b && isFreed(b.group));
    };
    const ask = function (arr, name) { let n = 0; for (let i = 0; i < arr.length; i++) if (dead(arr[i])) n++; if (n) out.push([name, n, arr.length]); };
    eachList(false, false, ask); for (const k in OWN_BUSES) if (Array.isArray(CBZ[k])) ask(CBZ[k], k);
    return out.sort(function (a, b) { return b[1] - a[1]; });
  };

  // a whole landmass builder the boot skipped (city/worldmap.js)
  CBZ.streamQueueBuilder = function (key, rec, fn, replayed) {
    if (!CBZ.slice || !CBZ.slice.stream) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const cell = (CBZ.SLICE_MANIFEST && CBZ.SLICE_MANIFEST.cell) || 400;
    for (const c of rec.cells) {
      minX = Math.min(minX, c[0] * cell); maxX = Math.max(maxX, (c[0] + 1) * cell);
      minZ = Math.min(minZ, c[1] * cell); maxZ = Math.max(maxZ, (c[1] + 1) * cell);
    }
    const cellRects = rec.cells.map(function (c) { return { minX: c[0] * cell, maxX: (c[0] + 1) * cell, minZ: c[1] * cell, maxZ: (c[1] + 1) * cell }; });
    // the real builder registers the real records: the replayed copies come out first
    const unreplay = function (city) {
      if (replayed) for (const k in replayed) {
        const arr = k === "biomeBlends" ? CBZ._biomeBlendSpecs : city[k];
        if (!arr) continue;
        const drop = new Set(replayed[k]);
        let w = 0; for (let i = 0; i < arr.length; i++) if (!drop.has(arr[i])) arr[w++] = arr[i];
        arr.length = w;
      }
    };
    const job = {
      rect: { minX, maxX, minZ, maxZ }, cells: cellRects.length > 1 ? cellRects : null, name: key, pure: false, state: "queued", builder: true, see: lightAlone(key, rec),
      fn: function () {
        const city = CBZ.city && CBZ.city.arena;
        if (!city) return;
        unreplay(city);
        /* THE FOG SWEEP COVERS WHAT THIS BUILDER ADDED, not the whole city
           root: a full traverse of the root (every building, prop and pool
           of the world) ran inside every streamed landmass job, and was most
           of the 500 ms the smallest of them (metro_structs: one mesh) took
           on a drive. A builder that hangs a world surface inside a group
           that already existed wraps its own material (metro_structs,
           metro_ground, streetkit all call terrainFogScale themselves). */
        const n0 = city.root.children.length;
        fn(city);
        if (CBZ.cityWorldFogSweep) for (let i = n0; i < city.root.children.length; i++) CBZ.cityWorldFogSweep(city.root.children[i]);
      },
    };
    /* A BUILDER THAT PUBLISHES ITS STEPS (fn.steps: a generator over the same
       build, city/island_military.js) arrives a step a frame, held out of the
       scene until it is whole (stepJob). Fort Brandt was 453 to 628 ms in the
       one frame that built it. What each resume adds under the city root is
       noted before the streamer holds it out, for the fog sweep at the end.
       CONFIG.STREAM_BUILDER_STEPS = false builds it in one call again. */
    if (typeof fn.steps === "function") job.gen = function* () {
      const city = CBZ.city && CBZ.city.arena;
      if (!city) return;
      unreplay(city);
      const it = fn.steps(city), mine = [];
      for (;;) {
        const n0 = city.root.children.length;
        const r = it.next();
        for (let i = n0; i < city.root.children.length; i++) mine.push(city.root.children[i]);
        if (r.done) break;
        yield;
      }
      if (CBZ.cityWorldFogSweep) for (const o of mine) CBZ.cityWorldFogSweep(o);
    };
    jobs.push(job);
  };

  /* ---- park / unpark ------------------------------------------------------ */
  // a geometry that dropped its CPU arrays after upload (metro far tiles) can
  // never be uploaded again: it keeps its GPU buffers
  // (an attribute that makes its array at the first read, _cbzMake, city/buildings.js's
  // trim boxes, can always do so: never read it here, that would
  // build what the park is trying not to hold)
  function hasArray(a) {
    if (a._cbzGO || a._cbzHeld) return !!(a._cbzArr || a._cbzZ);         // (here, or packed: core/heldpack.js)
    return !!(a._cbzMake || a._cbzPkIndex || a.array || (a.data && a.data.array));
  }
  function reuploadable(g) {
    if (g.index && !hasArray(g.index)) return false;
    for (const k in g.attributes) { const a = g.attributes[k]; if (a && !hasArray(a)) return false; }
    return true;
  }
  CBZ.geoReuploadable = reuploadable;
  function releaseGPU(o, away) {
    o.traverse(function (c) {
      const g = c.geometry;
      // (a pool's places are its own, whatever shape it wears: three keeps them, in JS and on
      // the card, until the pool itself is disposed; its next draw sends them again)
      if (c.isInstancedMesh && c.dispose && c.instanceMatrix && c.instanceMatrix.array) c.dispose();
      /* A MERGED MESH WHOSE ONLY COPY IS THE GPU'S (freeStaticArrays), in a job
         that is parked for good and never freed: read back a piece at a time
         and packed (core/batch.js's queue, as core/farcull.js evicts a far
         one), or its buffers would stay on the GPU for as long as it waits. */
      const merged = g && g._cbzFreed && g._evictable;
      if (away && g && (merged || !(g._shared || (g.udV && g.udV._shared))) && CBZ.batchQueueEvict && CBZ.isMobileDevice && g.attributes && g.attributes.position && g.attributes.position._cbzUploaded && !reuploadable(g)) {
        CBZ.batchQueueEvict(g, away, function () {
          if (merged) compactGeo(g, true);        // (anything else is packed with all that nobody reads: core/heldpack.js)
          g.dispose();
          for (const k in g.attributes) if (g.attributes[k]) g.attributes[k]._cbzUploaded = false;
          if (g.index) g.index._cbzUploaded = false;
        });
        return;
      }
      // Never dispose a geometry whose CPU arrays were already freed (unpark would
      // crash WebGL reading null.byteLength); when disposing, clear _cbzUploaded so
      // freeStaticArrays / gpuOnlyAttrs know the buffer must upload before dropping.
      if (!g || !g.dispose || !g.attributes || g._shared || (g.userData && g.userData._shared) || !reuploadable(g)) return;
      g.dispose();
      for (const k in g.attributes) if (g.attributes[k]) g.attributes[k]._cbzUploaded = false;
      if (g.index) g.index._cbzUploaded = false;
    });
  }
  function removeFrom(arr, list) {
    if (!arr || !list || !list.length) return;
    const drop = new Set(list);
    let w = 0; for (let i = 0; i < arr.length; i++) if (!drop.has(arr[i])) arr[w++] = arr[i];
    arr.length = w;
  }
  // Batch collector for park(): when workFrame() parks multiple jobs in one
  // frame, coalesce collider, platform, and LOS removals into ONE pass instead
  // of linearly scanning 70k+ colliders & losBlockers per job (and use
  // CBZ.losRemoveMany so losgrid.js never suffers a full rebuild on every park).
  const jobOfTop = new WeakMap();               // a top of a job's (what hangs in the root by its doing) -> the job
  let _parkBatch = null;
  function beginParkBatch() { _parkBatch = { cols: new Set(), plats: new Set(), tops: new Set(), jobs: [], freed: 0, houses: [] }; }
  /* WHOSE WALL IS IT. A drawn wall hangs in its house. The walls that are only numbers (core/losgrid.js losWalls:
     a hut's, a camp's, a flat's) hang nowhere, and say whose they are: m._losHome. Asked by their parents they were
     nobody's, so they stayed in the list when their village left, and a second set came with it when it was back. */
  function topOf(m, tops) { for (let p = m._losHome || m; p; p = p.parent) if (tops.has(p)) return p; return null; }
  function isFreed(o) { return !!(o && o.userData && o.userData._cbzFreed); }
  CBZ.streamFreed = isFreed;
  // out of a list in place; `gone` takes what was found there
  function takeSet(arr, set, gone) {
    let w = 0; for (let i = 0; i < arr.length; i++) { const x = arr[i]; if (set.has(x)) gone.push(x); else arr[w++] = x; }
    arr.length = w;
  }
  function hangs(o) { for (let p = o; p; p = p.parent) if (p === CBZ.scene) return true; return false; }
  function flushParkBatch() {
    const B = _parkBatch;
    _parkBatch = null;
    if (!B) return;
    if (B.tops.size && CBZ.losBlockers && CBZ.losBlockers.length) {
      const L = CBZ.losBlockers;
      const drop = new Set();
      for (let i = 0; i < L.length; i++) {
        const m = L[i];
        /* PARKED AND FREED IN ONE FRAME (a long way at once, or a phone short of memory, where nothing is kept
           for the way back): letGo has taken the tree apart, the wall has no parent to be found by, and it stayed
           in the list for good. After four towns 6,000 of 7,900 walls were dead ones, every ray of the camera asked
           them all (3 ms a step on a Mac), and they held on to what they knew (page, 2026-12-22, r62/rays). */
        if (m && isFreed(m._losHome || m)) { drop.add(m); continue; }
        const owner = m ? topOf(m, B.tops) : null;
        if (owner) {
          drop.add(m);
          const j = jobOfTop.get(owner);
          // (a parcel that is simply built again keeps nothing for the way back: its old walls came back with the new ones, of a house that was gone)
          if (j && j.state === "parked") (j.los || (j.los = [])).push(m);
        }
      }
      if (drop.size) {
        if (CBZ.losRemoveMany) CBZ.losRemoveMany(drop);
        else {
          let w = 0;
          for (let i = 0; i < L.length; i++) if (!drop.has(L[i])) L[w++] = L[i];
          L.length = w;
        }
      }
    }
    /* WHAT NOBODY'S LIST HAD. A box says what it is the box of (c.ref); one whose piece was just let go of is a wall
       of nothing: the two ends of a wall that was blown open, the shelves of a shop (city/storegoods.js). */
    if (B.freed) for (const [L, set] of [[CBZ.colliders, B.cols], [CBZ.platforms, B.plats]]) if (L) for (let i = 0; i < L.length; i++) {
      const c = L[i]; if (c && c.ref && isFreed(c.ref) && !set.has(c)) { set.add(c); CBZ.streamStats.strays = (CBZ.streamStats.strays || 0) + 1; }
    }
    /* AND WHAT STOOD IN A HOUSE THAT IS GONE. A shop puts up its cases, its safe and the glass of its counters when somebody comes
       near, long after its parcel was built, and on nobody's list: each visit left them there and made them again (22 boxes and
       three panes of one bank, 24 Dec 2026). A house's floor is empty when it has gone, whoever filled it. */
    const H = B.houses;
    if (H.length) {
      const within = function (x, z) { for (let i = 0; i < H.length; i += 4) if (x > H[i] && x < H[i + 1] && z > H[i + 2] && z < H[i + 3]) return true; return false; };
      for (const [L, set] of [[CBZ.colliders, B.cols], [CBZ.platforms, B.plats]]) if (L) for (let i = 0; i < L.length; i++) {
        const c = L[i]; if (!c || set.has(c) || !within((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2)) continue;
        if (c.maxX - c.minX > 60 || c.maxZ - c.minZ > 60 || c.ref && c.ref.parent && !isFreed(c.ref) && hangs(c.ref)) continue;
        set.add(c); CBZ.streamStats.strays = (CBZ.streamStats.strays || 0) + 1;
      }
      const G = CBZ.cityGlassRecs; if (G) { let w = 0; for (let i = 0; i < G.length; i++) if (!within(G[i].x, G[i].z)) G[w++] = G[i]; if (w < G.length) G.length = w; }
    }
    // (and no list keeps a piece itself: a pool of panes made a frame after its room was, on no parcel's list)
    if (B.freed) eachList(true, false, function (L) {
      const gone = moduleBuses.indexOf(L) >= 0 ? deadEntry : isFreed; let w = 0; while (w < L.length && !gone(L[w])) w++;      // (a list handed in by its file holds records of pieces: those too)
      if (w < L.length) { for (let i = w; i < L.length; i++) if (!gone(L[i])) L[w++] = L[i]; L.length = w; }
    });
    // (a lot may hold a record of its own of the house that stood on it: that one too, once)
    if (B.freed) { const A = CBZ.city && CBZ.city.arena, met = new Set(); if (A) for (const k of ["lots", "shopLots", "homeLots", "abandonedLots", "emptyLots"]) for (const l of A[k] || []) {
      const b = l && l.building; if (!b || met.has(b) || b._cbzLoose === b.group || !isFreed(b.group)) continue; met.add(b);
      Object.defineProperty(b, "_cbzLoose", { value: b.group, writable: true, configurable: true, enumerable: false }); try { loosen(b); } catch (e) { console.error("[stream record]", e); }
    } }
    const gone = [];
    if (B.cols.size && CBZ.colliders) {
      const inSync = CBZ.colliderRemoveMany && CBZ.colliderGridInSync && CBZ.colliderGridInSync();
      if (inSync) CBZ.colliderRemoveMany(B.cols, gone);
      else { takeSet(CBZ.colliders, B.cols, gone); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    }
    if (B.plats.size && CBZ.platforms) takeSet(CBZ.platforms, B.plats, gone);
    /* WHAT WAS NOT THERE DOES NOT COME BACK. A parcel keeps its list from the day it was built; what was taken out
       since (the wall over a stair that was opened to the roof, the floor in the stairwell, the piece a charge blew
       out) came back with it, solid and not to be seen. It stays in the list: whoever took it out may put it back
       himself, and then it leaves with the parcel like the rest. */
    if (gone.length < B.cols.size + B.plats.size) {
      const there = new Set(gone), miss = function (c) { return !there.has(c); };
      for (const j of B.jobs) j._gone = j.cols ? new Set(j.cols.filter(miss).concat((j.plats || []).filter(miss))) : null;
    }
  }
  // the LOS blockers under a job's objects leave CBZ.losBlockers with it
  function takeLos(job) {
    const L = CBZ.losBlockers; if (!L || !L.length || !job.objs || !job.objs.length) return;
    if (_parkBatch) { for (const it of job.objs) { _parkBatch.tops.add(it.o); jobOfTop.set(it.o, job); } return; }
    const tops = new Set(); for (const it of job.objs) tops.add(it.o);
    const drop = new Set();
    for (let i = 0; i < L.length; i++) if (topOf(L[i], tops)) { drop.add(L[i]); (job.los || (job.los = [])).push(L[i]); }
    if (!drop.size) return;
    if (CBZ.losRemoveMany) { CBZ.losRemoveMany(drop); return; }
    let w = 0;
    for (let i = 0; i < L.length; i++) if (!drop.has(L[i])) L[w++] = L[i];
    L.length = w;
  }
  /* PARKED GEOMETRY, HALF SIZE. A parked job's merged buffers (core/batch.js
     "batch-inert" / "batch-wall": its own, never shared) keep their
     positions as 16-bit steps across their own box (<= 2 mm on a 112 m tile)
     while nobody can see them, and are expanded back to floats before they
     rejoin the scene. Normals and colour are already 8-bit there. */
  function rawFloatArray(a) {
    if (!a) return null;
    if (a._cbzGO || a._cbzHeld) return a._cbzArr instanceof Float32Array ? a._cbzArr : null;
    const v = CBZ.rawArray(a);
    return v instanceof Float32Array ? v : null;
  }
  function ownArray(a) { return !!rawFloatArray(a); }
  // normals: 16-bit (a 1/32767 step: no visible difference in shading)
  function compactNormals(g) {
    const a = g.attributes.normal;
    const N = rawFloatArray(a);
    if (!a || a._cbzQn || !N || a.itemSize !== 3 || a.isInterleavedBufferAttribute) return 0;
    const q = roomy(Int16Array, N.length);
    for (let i = 0; i < N.length; i++) q[i] = Math.round(Math.max(-1, Math.min(1, N[i])) * 32767);
    a._cbzQn = { q: q };                               // (core/heldpack.js packs it, as it does the places)
    if (a._cbzGO) { a._cbzArr = null; a._cbzGone = true; } else a.array = null;
    return N.byteLength - q.byteLength;
  }
  function compactGeo(g, owned) {
    const a = g && g.attributes && g.attributes.position;
    const P = rawFloatArray(a);
    if (!a || a._cbzQ || !P || a.itemSize !== 3 || a.isInterleavedBufferAttribute || g._shared || (g.userData && g.userData._shared)) return 0;
    if (!owned && inUse && inUse.has(g)) return 0;   // also drawn by something still in the scene
    const n = P.length / 3;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    if (!(x1 >= x0)) return 0;
    /* ITS BALL AND ITS BOX ARE TAKEN NOW, while there are corners to take them
       from. Asked of a packed geometry three makes an EMPTY one, throws, and the
       empty one stays: unpacked again it is at the middle of the map with no
       size, and whoever goes by it (the frustum, core/farcull.js) never draws it. */
    if (!g.boundingBox || g.boundingBox.isEmpty()) g.boundingBox = new window.THREE.Box3(new window.THREE.Vector3(x0, y0, z0), new window.THREE.Vector3(x1, y1, z1));
    if (!g.boundingSphere || g.boundingSphere.radius < 0) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2; let r2 = 0;
      for (let i = 0; i < P.length; i += 3) { const dx = P[i] - cx, dy = P[i + 1] - cy, dz = P[i + 2] - cz, d = dx * dx + dy * dy + dz * dz; if (d > r2) r2 = d; }
      g.boundingSphere = new window.THREE.Sphere(new window.THREE.Vector3(cx, cy, cz), Math.sqrt(r2));
    }
    const sx = (x1 - x0) / 65535 || 1, sy = (y1 - y0) / 65535 || 1, sz = (z1 - z0) / 65535 || 1;
    const q = roomy(Uint16Array, n * 3);
    for (let i = 0; i < P.length; i += 3) {
      q[i] = Math.round((P[i] - x0) / sx); q[i + 1] = Math.round((P[i + 1] - y0) / sy); q[i + 2] = Math.round((P[i + 2] - z0) / sz);
    }
    a._cbzQ = { q: q, o: [x0, y0, z0], s: [sx, sy, sz] };
    if (a._cbzGO) { a._cbzArr = null; a._cbzGone = true; } else a.array = null;
    // THE RENDERER WILL NOT DRAW IT (vendor three.r128 projectObject checks
    // _cbzNoDraw): a packed geometry reaching a frame by any path is skipped,
    // not uploaded from a null array (the a19b4eb4 render stop)
    g._cbzNoDraw = true;
    return P.byteLength - q.byteLength + compactNormals(g);
  }
  function expandAttr(a) {
    const Q = a && a._cbzQ; if (!Q) return;
    const q = Q.q, P = roomy(Float32Array, q.length);
    for (let i = 0; i < q.length; i += 3) {
      P[i] = Q.o[0] + q[i] * Q.s[0]; P[i + 1] = Q.o[1] + q[i + 1] * Q.s[1]; P[i + 2] = Q.o[2] + q[i + 2] * Q.s[2];
    }
    if (a._cbzGO) { a._cbzArr = P; a._cbzGone = false; } else a.array = P;
    a._cbzQ = null; a.needsUpdate = true;
  }
  function expandGeo(g) {
    const a = g.attributes.position; if (a && a._cbzQ) expandAttr(a);
    g._cbzNoDraw = false;
    // (an empty ball or box somebody took of it meanwhile: taken again when next asked for)
    if (g.boundingSphere && g.boundingSphere.radius < 0) g.boundingSphere = null;
    if (g.boundingBox && g.boundingBox.isEmpty()) g.boundingBox = null;
    const n = g.attributes.normal;
    if (n && n._cbzQn) {
      const q = n._cbzQn.q, N = roomy(Float32Array, q.length);
      for (let i = 0; i < q.length; i++) N[i] = q[i] / 32767;
      if (n._cbzGO) { n._cbzArr = N; n._cbzGone = false; } else n.array = N;
      n._cbzQn = null; n.needsUpdate = true;
    }
  }
  CBZ.geoExpand = function (attr) { expandAttr(attr); };
  CBZ.geoExpandAll = expandGeo;
  // an owned, never-uploaded geometry the caller keeps out of sight (core/batch.js rooms)
  CBZ.geoCompactOwned = function (g) { return (g && reuploadable(g)) ? compactGeo(g, true) : 0; };
  /* The geometries still drawn by the scene: a builder that shares one
     geometry between a parked and a live mesh without flagging it _shared
     must never lose its arrays. It was a whole-scene traverse (72k objects,
     8 ms on the desktop, ~25 on a phone) inside the frame that parked, at
     most every 4 s. Now the walk is SPREAD: a parked job's packing waits in
     a queue, the scene is walked WALK_N objects a frame, and a job is packed
     once a walk that began after it was parked has finished (the same
     freshness the old 4 s rebuild gave, without the frame). Boot-time
     packing (streamCompactParked, inside the load) still walks at once. */
  let inUse = null, inUseAt = -1e9;
  function refreshInUse() {
    const now = performance.now();
    if (inUse && now - inUseAt < 4000) return;
    inUseAt = now; inUse = new WeakSet();
    if (CBZ.scene) CBZ.scene.traverse(function (c) { if (c.geometry) inUse.add(c.geometry); });
  }
  const WALK_N = 4000;
  let walk = null;                  // { set, stack, t0 }
  const packQ = [];                 // { job, t } parked, waiting to be packed
  function walkStep(maxNodes) {
    if (!walk) { if (!CBZ.scene) return; walk = { set: new WeakSet(), stack: [CBZ.scene], t0: performance.now() }; }
    const st = walk.stack, set = walk.set;
    const lim = maxNodes > 0 ? maxNodes : WALK_N;
    let n = 0;
    while (st.length && n < lim) {
      const o = st.pop(); n++;
      if (o.geometry) set.add(o.geometry);
      const ch = o.children; for (let i = 0; i < ch.length; i++) st.push(ch[i]);
    }
    if (!st.length) { inUse = set; inUseAt = walk.t0; walk = null; }
  }
  // (every frame, from workFrame): walk on while something waits; pack one
  // job whose wait is over
  function packStep(deadline) {
    if (!packQ.length) return;
    if (deadline != null && performance.now() >= deadline) return;
    const it = packQ[0];
    if (!(inUseAt > it.t)) { walkStep(deadline != null ? 400 : WALK_N); return; }
    if (deadline != null && performance.now() >= deadline) return;
    packQ.shift();
    const job = it.job;
    if (job.state !== "parked" || !job.objs) return;     // came back, or freed meanwhile
    for (const o of job.objs) compactTreeNow(o.o);
  }
  function compactTree(o) {
    if (CFG.STREAM_COMPACT === false) return;
    refreshInUse();
    compactTreeNow(o);
  }
  /* A SHAPE TWO MESHES WEAR IS NOBODY'S TO PACK. A builder's unit box, a kit's
     cached leg: the module keeps it and builds the next thing with it. It was
     packed with the first job that was put away while nothing in the scene wore
     it, unless its author had thought to mark it _shared, and whatever was
     built with it next read an array that was gone and was not drawn
     (_cbzNoDraw): downtown's lifts on a phone whose run began at the Mansion.
     What is packed is what one mesh owns: the merged walls and rooms, which is
     where the megabytes are. */
  const wornBy = new WeakMap(), SHARED = -1;      // geometry -> the id of the first mesh seen in it, or SHARED
  function wornOnce(c) {
    const g = c.geometry, w = wornBy.get(g);
    if (w === undefined) { wornBy.set(g, c.id); return true; }
    if (w === c.id) return true;
    if (w !== SHARED) { wornBy.set(g, SHARED); if (g._cbzNoDraw) expandGeo(g); }   // (packed when it had one)
    return false;
  }
  function compactTreeNow(o) {
    if (CFG.STREAM_COMPACT === false || !inUse) return;
    let saved = 0;
    o.traverse(function (c) { if (c.isMesh && c.geometry) wornOnce(c); });          // (all of the tree first)
    o.traverse(function (c) {
      if (!c.isMesh || c.isInstancedMesh || c.isSkinnedMesh || !c.geometry || !c.geometry.attributes) return;
      if (c.userData && c.userData.dynamic) return;
      if (!wornOnce(c)) return;
      if (reuploadable(c.geometry)) saved += compactGeo(c.geometry);
    });
    if (CBZ.streamStats) CBZ.streamStats.compactMB = +(((CBZ.streamStats.compactMB || 0) + saved / 1048576)).toFixed(1);
  }
  function expandTree(o) {
    o.traverse(function (c) { const g = c.geometry; if (g && g.attributes && ((g.attributes.position && g.attributes.position._cbzQ) || (g.attributes.normal && g.attributes.normal._cbzQn))) expandGeo(g); });
  }
  // Major aviation & military installations (runways, hangars, shelters, towers,
  // aprons) have no BUILT far-copy representation (Kesh's fort in Frontier was not on
  // this list: over 140 m its build was never begun, and one flew over bare sand until
  // it stood there at once); keep them streamed & visible
  // from high altitude so Fort Brandt and the airports never vanish until low alt.
  const AIR_LANDMARK_RE = CBZ.isMobileDevice
    ? /island_military|fort adar|island_airport|airport_capeharbor|airside|airport_kit|airfield|airport-tower|airport-forecourt|airport-fence|speedway/
    : /island_military|fort adar|island_airport|airport_capeharbor|airside|airport_kit|airfield|airport-tower|airport-forecourt|airport-fence|speedway|gov site/;
  const AIR_LANDMARK_R = CBZ.isMobileDevice ? 1800 : 3400;
  // (and a pier with its cranes, a lighthouse, a ski lift: core/slice.js userData.together)
  function isAirLandmark(j) { return !!(j && (j.air || (j.name && AIR_LANDMARK_RE.test(j.name)))); }
  /* HOW FAR A THING STANDS THAT HAS NO FAR FORM: to where the fog closes, or from the air as far as a landmark is kept.
     Whoever shines without haze (a flare, a beam) asks, and is out by then: CBZ.standsGlow(x, z) is 1 near by, 0 there.
     (`plain`: it shines on an ordinary wall, which from the air is put away much sooner.) */
  CBZ.standsTo = function (plain) { const S = CBZ.sight(), s = CBZ.slice; return S.airborne && s && s.stream ? Math.min(S.far, plain ? (CBZ.isMobileDevice ? 480 : 620) : AIR_LANDMARK_R) : S.far; };
  CBZ.standsGlow = function (x, z, plain) {
    const S = CBZ.sight(), R = CBZ.standsTo(plain), t = (Math.hypot(x - S.x, z - S.z, S.airborne ? S.y || 0 : 0) / R - 0.62) / 0.3;
    return t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t);
  };
  function airLandmarkInRange(j, ex, ez, ah, lead, pad) {
    const r = AIR_LANDMARK_R + (pad || 0), r2 = r * r;
    if (jobDist(j, ex, ez) <= r2) return true;
    if (ah && lead > 20 && jobDist(j, ah.x, ah.z) <= r2) return true;
    return false;
  }
  /* A LANDMARK SOMEBODY NEEDS WHILE THE PLAYER IS NOWHERE NEAR IT. The
     five-star air response flies real airframes, crewed by real soldiers, off
     Fort Brandt (city/aircraft.js claimMilitary), so the base has to be in the
     world for a scramble wherever the player is: 3.6 km away, on a phone,
     after a bomb on downtown. It used to say so with CBZ.streamEnsurePoint:
     every job within 650 m built to the end inside ONE call (1,215 ms in one
     frame on the phone profile, 0.6 s after a nuke raised five stars), after
     which the next plan found the base past the keep circle and listed it to
     be parked and freed, soldiers and all: nothing kept it.
     A HOLD is the same wish made of the plan. While it lasts, the air
     landmarks within r of the point are wanted like anything else (the frames
     build them under the frame's share, after what is near the player) and
     are not parked or freed. It lapses by itself `seconds` of play after it
     was last asked for. CBZ.streamStats.holds counts them. */
  const holds = [];                 // { x, z, r2, t: seconds of play left }
  const HOLD_KEY = 400;             // a held landmark queues as if it stood this far away
  CBZ.streamHoldLandmark = function (x, z, r, seconds) {
    if (!isFinite(x) || !isFinite(z)) return false;
    const rad = Math.max(100, Number(r) || 400), t = Math.max(1, Number(seconds) || 10);
    for (const h of holds) if (h.x === x && h.z === z) { h.r2 = rad * rad; if (t > h.t) h.t = t; return true; }
    holds.push({ x: x, z: z, r2: rad * rad, t: t });
    CBZ.streamStats.holds = holds.length; CBZ.streamStats.holdsAsked = (CBZ.streamStats.holdsAsked || 0) + 1;
    return true;
  };
  function held(j) {
    if (!holds.length || !isAirLandmark(j)) return false;
    for (let i = 0; i < holds.length; i++) if (jobDist(j, holds[i].x, holds[i].z) <= holds[i].r2) return true;
    return false;
  }
  function holdsTick(dt) {
    for (let i = holds.length - 1; i >= 0; i--) if ((holds[i].t -= dt) <= 0) holds.splice(i, 1);
    CBZ.streamStats.holds = holds.length;
  }
  function inBatch(fn, job) {
    if (_parkBatch) return fn(job);
    beginParkBatch();
    try { return fn(job); } finally { flushParkBatch(); }
  }
  /* WHO HAS LEFT IS NOT TAKEN WITH IT. A builder stands a car at its pump and a man beside it, and they were on the
     parcel's list for good: the man who had joined you, the car you had driven two kilometres on in, went out of the
     world the moment the desert behind you was put away. Whoever is somebody's by now is the city's, and so
     is whoever drives about out here where you may be looking at him. The next build stands another at the pump. */
  const AWAY = 60, LOOK = 400;
  function stayBehind(job) {
    const root = cityRoot(), R = job.rect, P = CBZ.player && CBZ.player.pos; if (!root || !R || !job.bus) return;
    for (const b of job.bus) {
      if (b.arr !== CBZ.cityCars && b.arr !== CBZ.cityPeds) continue;
      b.items = b.items.filter(function (a) {
        const p = a && a.pos, g = a && a.group; if (!p || !g || isFreed(g)) return true;
        const out = Math.max(R.minX - p.x, p.x - R.maxX, R.minZ - p.z, p.z - R.maxZ) > AWAY && !!P && Math.hypot(p.x - P.x, p.z - P.z) < LOOK;
        if (!out && !a.player && !a.owned && !a.stolen && !a._playerLeft && !a.recruited && !a.companion && !a.controlled) return true;
        job.objs = job.objs.filter(function (it) { return it.o !== g; });
        if (g.parent && g.parent.userData.streamJob) root.add(g);             // (settleGroup had put him in with the houses)
        jobOfTop.delete(g);
        CBZ.streamStats.stayed = (CBZ.streamStats.stayed || 0) + 1;
        return false;
      });
    }
  }
  function park(job) { return inBatch(parkOne, job); }
  function parkOne(job) {
    stayBehind(job);
    if (job.boot && job.bld) { const b = job.bld, C = new Set(job.cols), F = new Set(job.plats); for (const c of b.colliders || []) if (c) C.add(c); for (const c of b.platforms || []) if (c) F.add(c); job.cols = Array.from(C); job.plats = Array.from(F); }      // (what was put up in it since)
    for (const k of childrenOf(job)) if (k.state === "built" && k.objs) park(k);
    takeLos(job);
    const away = job.fn ? null : function () { return job.state === "parked"; };
    for (const it of job.objs) {
      if (it.o.parent) it.o.parent.remove(it.o);
      if (CBZ.metroBuiltOnDetach) CBZ.metroBuiltOnDetach(it.o);
      releaseGPU(it.o, away);
    }
    // (a downtown shell's stand-in boxes leave with it: city/buildings.js)
    const standIns = job.bld && CBZ.cityShellLeaves ? CBZ.cityShellLeaves(job.bld) : null;
    if (!job.pure && !job.noPack && CFG.STREAM_COMPACT !== false) packQ.push({ job: job, t: performance.now() });
    if (job.cols) for (let i = 0; i < job.cols.length; i++) _parkBatch.cols.add(job.cols[i]);
    if (standIns) for (const c of standIns) _parkBatch.cols.add(c);
    if (job.plats) for (let i = 0; i < job.plats.length; i++) _parkBatch.plats.add(job.plats[i]);
    _parkBatch.jobs.push(job);
    if (job.pure) { job.objs = null; job.cols = job.plats = null; job.los = null; job.state = "queued"; }
    else job.state = "parked";
  }
  /* A DISTRICT THAT IS FREED LETS GO OF ITS THINGS. One list somewhere that still
     knows one window of it held all of it: a window knows its parent, the parent all
     its children, a child its corners, a building its hundred records. Two trips
     from downtown to Fort Brandt and Kingsport and back left 87 MB of arrays behind
     (a phone, weighed 20 Dec), most of them merged walls of districts that were gone;
     among the lists were every pool of window bars ever made (city/buildings.js),
     the lifts, and people still sitting on chairs that had left the world.
     So the tree is taken apart: nobody in it knows anybody, and what weighs is taken
     out of every hand. Whoever finds a stale piece finds an empty one.
     A PERSON IS NOT A PIECE OF A HOUSE. A body that hangs in the tree (a clerk on his
     chair, entities/npclife.js) keeps his own; his chair has no house any more, and
     that is how his keeper knows. */
  let NIL = null, NILM = null, BARE = null;
  function nothingWorn() { return BARE || (BARE = Object.assign(new window.THREE.MeshBasicMaterial(), { name: "freed", _shared: true })); }
  function nothing() {
    const T = window.THREE;
    if (!NIL) { NIL = new T.BufferGeometry(); NIL.setAttribute("position", new T.BufferAttribute(new Float32Array(0), 3)); NIL._shared = true; NIL.name = "freed"; NIL.boundingBox = new T.Box3(new T.Vector3(), new T.Vector3()); NIL.boundingSphere = new T.Sphere(new T.Vector3(), 0); NILM = new T.InstancedBufferAttribute(new Float32Array(0), 16); }
    return NIL;
  }
  // (a name of its own: tools/memscope.mjs --trace Freed says who still knows a freed piece)
  function Freed() { this._cbzFreed = true; }
  function isBody(o) { const u = o.userData; return !!(u && (u.charRig || u.humanScale || u.characterMetric)); }
  function letGo(top) {
    const st = [top], all = [];
    while (st.length) { const o = st.pop(), ch = o.children; all.push(o); for (let i = 0; i < ch.length; i++) if (!isBody(ch[i])) st.push(ch[i]); }
    for (let i = 0; i < all.length; i++) {
      const o = all[i];
      if (o.isInstancedMesh) { if (o.dispose) o.dispose(); o.count = 0; o.instanceMatrix = (nothing(), NILM); o.instanceColor = null; }
      if (o.geometry) { o.geometry = nothing(); o._cbzPk = undefined; }
      o.parent = null; o.children = []; o.visible = false; o.userData = new Freed();
      if (o._losWalls) o._losWalls = null;
      if (o._cbzThrift) o._cbzThrift = null;      // (src/frontier/thrift.js: every small piece of the house, by name)
      if (o.isPiece === true) o._f = null;      // (whoever still holds it holds its numbers and that it is dead, not its places and matrices: core/piece.js)
    }
    return all.length;
  }
  /* A HOUSE'S RECORD OUTLIVES THE HOUSE. Its lot keeps it (lot.building: whose shop it was, where its door is), and so do the
     plans of its floors; and with it stayed every wall, pane, door and box it had, dead, until the town was built again: after a
     round of two towns 37,000 dead pieces (Frontier, 24 Dec 2026). What is dead is taken out of the record's lists, whatever
     they are called, and its own boxes with it, which have left the world. What it says about itself stays. */
  const KEEP_OUT = { lot: 1, city: 1, arena: 1, owner: 1, group: 1, vendor: 1, keeper: 1, gang: 1, staff: 1, parent: 1, resident: 1, residents: 1 };
  function dead(v) { return !!v && typeof v === "object" && (isFreed(v) || v.isPiece === true && isFreed(v) || isFreed(v.ref) || isFreed(v.mesh) || isFreed(v.pool) || isFreed(v.leaf) || isFreed(v.pivot) || isFreed(v.group) || isFreed(v.obj) || isFreed(v.o)); }
  const deadEntry = (v) => isFreed(v) || !!v && typeof v === "object" && (isFreed(v.m) || isFreed(v.mesh) || isFreed(v.root) || isFreed(v.group) || isFreed(v.pivot));
  const PLAIN = Object.prototype, getter = PLAIN.__lookupGetter__;      // (asked of every field of a house: a descriptor each was four megabytes a town)
  // (two of its own functions hold the whole of its building site: whoever finds none asks no further; and of its roof's
  // hundred and seventy boxes only the highest is ever asked for again, by its far copy)
  function bareRecord(b) {
    if (typeof b.lbox === "function") b.lbox = null; if (typeof b.clearFloorPoint === "function") b.clearFloorPoint = null;
    const Q = b.crownBoxes; if (Array.isArray(Q) && Q.length > 1) { let t = Q[0]; for (const q of Q) if (q[3] > t[3]) t = q; b.crownBoxes = [t]; }
    const R = b._lampRooms; if (R && R.list && !R.list.some(function (r) { return r.sw != null; })) b._lampRooms = null;
  }
  function loosen(b) {
    bareRecord(b);
    const seen = new Set([b]); let budget = 6000;
    const go = function (r, depth) {
      for (const k of Object.keys(r)) {
        if (KEEP_OUT[k] || --budget < 0) continue;
        const v = getter.call(r, k) ? null : r[k];
        if (!v || typeof v !== "object" || seen.has(v) || v.isObject3D || v.isMaterial || v.isTexture || v.isBufferGeometry || ArrayBuffer.isView(v)) continue;
        seen.add(v);
        if (Array.isArray(v)) {
          let w = 0; for (let i = 0; i < v.length; i++) if (!dead(v[i])) v[w++] = v[i];
          if (w < v.length && Object.isExtensible(v)) v.length = w;
          if (depth < 4) for (let i = 0; i < v.length; i++) { const e = v[i]; if (e && typeof e === "object" && !seen.has(e) && Object.getPrototypeOf(e) === PLAIN) { seen.add(e); go(e, depth + 1); } }
        } else if (depth < 4 && Object.getPrototypeOf(v) === PLAIN) go(v, depth + 1);
      }
    };
    go(b, 0);
    if (Array.isArray(b.colliders)) b.colliders.length = 0;
    if (Array.isArray(b.platforms)) b.platforms.length = 0;
    // (panes and walls whatever pool they stood in: the glass of a whole town may share one, and that one stands)
    if (Array.isArray(b.windows)) b.windows.length = 0;
    if (Array.isArray(b.losMeshes)) b.losMeshes.length = 0;
    if (Array.isArray(b._doorKeep)) b._doorKeep.length = 0;      // (what must stay clear before its doors: said again when it is built again, and twice then)
  }
  /* FREE a far job: everything it made goes, and it is queued to run again.
     Materials are left alone (they are cached and shared across builds). */
  function childrenOf(job) { const out = []; for (const j of jobs) if (j.parent === job) out.push(j); return out; }
  function offCard(o, owner, deadObjs, texDone) {
    o.traverse(function (c) {
      deadObjs.add(c);
      const g = c.geometry;
      // (the merged blocks of a freed district are his own and dead: the card gives them up at once)
      if (g && g.dispose && !g._shared && !(g.userData && g.userData._shared)) { if (g._evictable && CBZ.geoGone) CBZ.geoGone(g); else g.dispose(); }
      const mats = c.material ? (Array.isArray(c.material) ? c.material : [c.material]) : null;
      if (mats) for (const m of mats) {
        if (!m) continue;
        const opts = { shared: true, owner: m._shared ? null : owner };
        for (const k in m) {
          const t = m[k];
          if (!t || !t.isTexture || texDone.has(t)) continue;
          texDone.add(t);
          if (CBZ.texDisposable && CBZ.texDisposable(t, opts)) CBZ.texDispose(t, { own: !!opts.owner && t._cbzOwner === owner });
        }
      }
    });
  }
  /* THE SAME FOR WHAT IS NO JOB OF OURS (core/prisonlazy.js: the jail): whose lists it grew
     (hooks, buses), and one of its things off the scene, off the card and out of memory. */
  CBZ.streamLists = function () { return { hooks: busHooks, buses: moduleBuses }; };
  CBZ.streamFreeTree = function (o, owner, dead, tex) {
    if (CBZ.farcullForget) { try { CBZ.farcullForget(o); } catch (e) {} }
    if (CBZ.batchForgetUnder) { try { CBZ.batchForgetUnder(o); } catch (e) {} }
    if (o.parent) o.parent.remove(o);
    offCard(o, owner, dead, tex);
    // (a man of his is remembered in a dozen places by his joints, and a joint's cloth holds its picture: that too)
    const bare = nothingWorn(); o.traverse(function (c) { if (c.material && c.isMesh) c.material = bare; });
    return letGo(o);
  };
  function freeJob(job) { return inBatch(freeOne, job); }
  function freeOne(job) {
    job._back = null; job._backDone = false;
    // a job in steps caught half-built: what it made so far is its to free
    if (job.state === "building" && job._acc) {
      const A = job._acc, it = job._it;
      job.stepI = null; job._acc = null; job._it = null; job._urgent = false; A.los = null; A.tops = null;
      if (it && it.return) { try { it.return(); } catch (e) {} }               // (a resumable builder: its `finally`s run)
      adoptCapture(job, A);
    }
    // half settled on a job being freed: close the iterator cleanly instead of
    // synchronously draining merges of geometry we are about to discard
    if (job._settleIt) { if (job._settleIt.return) { try { job._settleIt.return(); } catch (e) {} } job._settleIt = null; }
    if (job._settleG) job._settleG._streamRefs = null;
    job._settleStep = null; job._settleG = null;
    // its children first (built ones are freed; queued ones simply leave: the
    // parent's next run queues them again)
    const kids = childrenOf(job);
    if (kids.length) {
      for (const k of kids) if (k.state !== "queued") freeJob(k);
      removeFrom(jobs, kids);
    }
    if (job.state === "built") park(job);
    /* ITS TEXTURES LEAVE THE GPU TOO, by the one rule (core/texfree.js
       CBZ.texDisposable): one three can upload again goes even if shared
       (the next draw brings it back); one that cannot (a released canvas,
       packed splat bytes, a render target's texture) goes only when THIS
       job made it and no _shared (cached) material holds it. That second
       half was missing: every free left the job's released canvases and
       packed splats on the GPU for good, and each re-run made new ones (the
       Cape Harbor airfield's 4096 ground, 42 MB, once per drive past it; a
       town's two splats per round trip). A self-painting canvas is never
       READ here (that would paint it just to throw the GPU copy away). */
    const deadObjs = new Set(), records = [];
    const texDone = new Set();
    for (const it of job.objs || []) {
      if (CBZ.farcullForget) { try { CBZ.farcullForget(it.o); } catch (e) {} }
      if (CBZ.batchForgetUnder) { try { CBZ.batchForgetUnder(it.o); } catch (e) {} }
      if (it.o.parent) it.o.parent.remove(it.o);
      offCard(it.o, job, deadObjs, texDone);
    }
    if (deadObjs.size) {
      const root = cityRoot();
      const shells = root && root.userData && root.userData.shells;
      if (shells && shells.length) {
        let w = 0;
        for (let i = 0; i < shells.length; i++) {
          const b = shells[i];
          if (b && b.group && deadObjs.has(b.group)) {
            // (and every box it has by now: a lift's, a stair's, what was built in it since)
            for (const c of b.colliders || []) _parkBatch.cols.add(c);
            for (const p of b.platforms || []) _parkBatch.plats.add(p);
            records.push(b);
            if (b.ox != null && b.w > 0 && b.d > 0) _parkBatch.houses.push(b.ox - b.w / 2 + 0.1, b.ox + b.w / 2 - 0.1, b.oz - b.d / 2 + 0.1, b.oz + b.d / 2 - 0.1);
            continue;
          }
          shells[w++] = b;
        }
        shells.length = w;
      }
    }
    // (the registries first: one with an index of its own, city/propuse.js's beds by their place, takes its things
    // out of both, and finds them by the list the next line empties)
    for (const k of job.hooks || []) { try { k.h.drop(k.items); } catch (e) { console.error("[stream drop]", e); } }
    for (const b of job.bus || []) dropItems(b.arr, b.items);
    job.hooks = null;
    if (job.lamps) { if (CBZ.lodLights && CBZ.lodLights.drop) for (const k of job.lamps) CBZ.lodLights.drop(k); job.lamps = null; }      // (its lit windows as one sees them from afar: a new set came with each visit)
    let n = 0; for (const it of job.objs || []) if (it.o) n += letGo(it.o);
    CBZ.streamStats.letGo = (CBZ.streamStats.letGo || 0) + n;
    for (const b of records) { try { loosen(b); } catch (e) { console.error("[stream record]", e); } }
    // (frame work a job registered is left running: a builder's first run can
    // wire a whole system's tick once, and its lists are what just emptied)
    job.objs = null; job.cols = job.plats = null; job.los = null; job.bus = null; job._gone = null;
    _parkBatch.freed += n;
    job.state = "queued"; job.freed = (job.freed || 0) + 1;
    CBZ.streamStats.freed = (CBZ.streamStats.freed || 0) + 1;
  }

  // how near the player a job's content joined the scene (a probe reads it:
  // anything under the fog's end is content appearing in view)
  function noteAdd(job, how) {
    if (job.objs && CBZ.held && CBZ.held.coming) CBZ.held.coming(job.objs.map(function (it) { return it.o; }));      // (it goes to the card before it is seen)
    const P = CBZ.player && CBZ.player.pos; if (!P || !job.rect) return;
    const d = Math.sqrt(distTo(job.rect, P.x, P.z));
    const L = CBZ.streamStats.adds || (CBZ.streamStats.adds = []);
    if (L.length < 60) L.push([how, Math.round(d), job.name || "?"]);
  }
  function isBldDown(b) {
    if (!b) return false;
    const g = b.group;
    const rb = g && g.userData && g.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(null, b)) return true;
      if (rb && rb !== b && CBZ.isBuildingDown(null, rb)) return true;
    }
    if (b._tornDown || b.fallen) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g && g.userData && (g.userData._cbzDown || g.userData._cbzGroupHidden)) return true;
    if (g && !g.visible && !g._cbzFarcullHid) return true;
    return false;
  }
  function bldFromRef(ref) {
    for (let p = ref, n = 0; p && n < 8; p = p.parent, n++) {
      const ud = p.userData;
      if (!ud) continue;
      if (ud._cbzDown || ud._cbzGroupHidden) return { _tornDown: true };
      if (ud.bld) return ud.bld;
    }
    return null;
  }
  function isStreamObjDown(o) {
    if (!o) return false;
    const ud = o.userData;
    if (ud) {
      if (ud._cbzDown || ud._cbzGroupHidden) return true;
      if (ud.bld && isBldDown(ud.bld)) return true;
    }
    return false;
  }
  function collectDownFromObj(o, deadCols, deadPlats, deadLos) {
    const addB = function (b) {
      if (!b) return;
      for (const c of b.colliders || []) deadCols.add(c);
      for (const p of b.platforms || []) deadPlats.add(p);
      for (const m of b.losMeshes || []) deadLos.add(m);
      for (const gp of b.windows || []) if (gp && gp.col) deadCols.add(gp.col);
      for (const dr of b.doors || []) if (dr && dr.col) deadCols.add(dr.col);
    };
    const visit = function (node) {
      if (!node) return;
      if (isStreamObjDown(node)) {
        node.visible = false;
        if (CBZ.batchHideGroup) { try { CBZ.batchHideGroup(node); } catch (e) {} }
        if (node.userData && node.userData.bld) addB(node.userData.bld);
        return;
      }
      const ch = node.children;
      if (ch && ch.length) for (let i = 0; i < ch.length; i++) visit(ch[i]);
    };
    visit(o);
  }
  function* backSteps(job) {
    const tired = CBZ.pacer();
    for (const it of (job.objs || []).slice()) {
      const L = []; it.o.traverse(function (c) { const g = c.geometry; if (g && g.attributes && ((g.attributes.position && g.attributes.position._cbzQ) || (g.attributes.normal && g.attributes.normal._cbzQn))) L.push(g); });
      for (const g of L) { if (job.state !== "parked") return; expandGeo(g); if (tired()) { yield; tired(true); } }
      if (!job.fn && CBZ.isMobileDevice && CBZ.freeStaticArrays) { try { yield* CBZ.stepped(CBZ.freeStaticArrays, null, [it.o, { los: job.los }]); } catch (e) {} }
      if (job.state !== "parked") return;
    }
  }
  function unpark(job) {
    const ready = job._backDone; job._back = null; job._backDone = false;
    noteAdd(job, "unpark");
    // a pruned job the player reached before it was merged: merged now (62k
    // single draws of downtown came back at once in a Pilot run without it)
    const root = cityRoot();
    if (job._needsBatch && root && CBZ.batchStaticUnder && window.THREE) batchPruned(job, root);
    // what stands keeps one copy of its vertices, like everything else the
    // boot and the streamer stand (a phone paid for these twice)
    const freeArrays = !ready && !job.fn && CBZ.isMobileDevice && !!CBZ.freeStaticArrays;
    const deadCols = new Set(), deadPlats = new Set(), deadLos = new Set();
    for (const it of job.objs) {
      expandTree(it.o);
      if (freeArrays) { try { CBZ.freeStaticArrays(it.o, { los: job.los }); } catch (e) {} }
      if (it.parent) it.parent.add(it.o);
      collectDownFromObj(it.o, deadCols, deadPlats, deadLos);
      if (CBZ.farcullAdopt && !isStreamObjDown(it.o)) CBZ.farcullAdopt(it.o);
      if (CBZ.metroBuiltOnAttach && !isStreamObjDown(it.o)) CBZ.metroBuiltOnAttach(it.o);
    }
    const inSync = CBZ.colliderAddMany && CBZ.colliderGridInSync && CBZ.colliderGridInSync();
    // a collider its owner had TAKEN OUT while the job was built (`_out`: an
    // open door, interior_programs.js) stays out, and any collider belonging to
    // a demolished/down building stays out.
    // (a downtown shell comes back as it left: with its hidden pieces out, its
    // stand-in boxes are solid and its own colliders wait, city/buildings.js)
    const away = job._gone; job._gone = null;                  // (taken out before it was parked: flushParkBatch)
    const standIns = job.bld && CBZ.cityShellStands ? CBZ.cityShellStands(job.bld, job.cols) : null;
    const cols = job.cols.concat(standIns || []).filter(function (c) {
      if (!c || c._out || (away && away.has(c)) || deadCols.has(c) || (job.bld && CBZ.cityShellColOut && CBZ.cityShellColOut(c))) return false;
      if (c.ref) { const rb = bldFromRef(c.ref); if (rb && isBldDown(rb)) return false; }
      return true;
    });
    if (inSync) CBZ.colliderAddMany(cols); else for (const c of cols) CBZ.colliders.push(c);
    for (const p of job.plats) {
      if (!p || (away && away.has(p)) || deadPlats.has(p)) continue;
      if (p.ref) { const rb = bldFromRef(p.ref); if (rb && isBldDown(rb)) continue; }
      (CBZ.platforms = CBZ.platforms || []).push(p);
    }
    if (job.los && CBZ.losBlockers) {
      const keepLos = function (m) {
        if (!m || deadLos.has(m) || isStreamObjDown(m)) return false;
        const rb = bldFromRef(m);
        if (rb && isBldDown(rb)) return false;
        return true;
      };
      if (CBZ.losAdd) { for (const m of job.los) if (keepLos(m)) CBZ.losAdd(m); }
      else { for (const m of job.los) if (keepLos(m)) CBZ.losBlockers.push(m); }
      job.los = null;
    }
    job.state = "built";
    if (!inSync && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }
  /* Out of the scene while it settles, and its sight blockers out of the live
     list with it: they stayed in for the four frames a settle takes, so a
     bullet, the camera boom or a guard's eye met the walls of a building that
     was not standing (stepHold's trap, one step later). */
  function holdSettle(job) {
    takeLos(job);
    for (const it of job.objs || []) if (it.parent && it.o && it.o.parent === it.parent) it.parent.remove(it.o);
  }
  // the merge passes decide what keeps its identity from the live blocker list:
  // a held job's own are in it for as long as fn runs
  function withBlockers(job, fn) {
    const L = CBZ.losBlockers, own = job.los, n = L ? L.length : 0;
    if (L && own) for (let i = 0; i < own.length; i++) L.push(own[i]);
    try { fn(); } finally { if (L && own) L.length = n; }
  }
  // One shared snapshot for a detached parcel's static, follow-up and
  // instance passes. takeLos/sliceDropDetachedLos have already found its
  // blockers. An immediate build never left the live lists.
  /* ONLY WHAT HANGS UNDER THE GROUP BEING PASSED is ever asked for (batch.js, localinst.js, freeStaticArrays ask of the
     meshes they walk). A Set of every sight blocker in the world was 8 MB, twice a settle. */
  function addUnder(refs, o, root) { for (let p = o; p; p = p.parent) if (p === root) { refs.add(o); return; } }
  function streamRefs(job, parked, G) {
    const refs = new Set();
    for (const m of (job.los || (parked ? [] : CBZ.losBlockers || []))) addUnder(refs, m, G);
    // A platform overlapping a slice boundary can be in either list.
    for (const p of (job.plats || [])) if (p && p.ref) addUnder(refs, p.ref, G);
    for (const p of (CBZ.platforms || [])) if (p && p.ref) addUnder(refs, p.ref, G);
    return refs;
  }
  function* settleGroup(job) {
    // LATE CONTENT IS BATCHED LIKE BOOT CONTENT. What the job added under the
    // city root moves into one identity group, and that group gets the same
    // passes the boot world got (core/batch.js merge, local instancing): a
    // streamed town draws in a handful of calls, not one per box, and parks
    // and returns as one unit. Only after the world's own batch ran (a job
    // that runs during the build is batched with everything else).
    const root = cityRoot();
    if (root && root.userData && root.userData._batched && job.objs && job.objs.length && CBZ.batchStaticUnder && window.THREE) {
      const mine = job.objs.filter(function (it) { return it.parent === root && (!it.o.parent || it.o.parent === root); });
      if (mine.length) {
        const G = new window.THREE.Group();
        G.name = "stream-job"; G.userData.streamJob = true;
        if (isAirLandmark(job)) G.userData.keepFar = true;
        for (const it of mine) { if (it.o.parent) it.o.parent.remove(it.o); G.add(it.o); }
        job._settleG = G;
        if (CFG.BATCH_V2 && CBZ.colliderRefHas) G._streamRefs = streamRefs(job, false, G);
        job.objs = mine.length === job.objs.length ? [] : job.objs.filter(function (it) { return mine.indexOf(it) < 0; });
        job.objs.push({ o: G, parent: root });
        try { yield* CBZ.stepped(CBZ.batchStaticUnder, null, [G]); } catch (e) { console.error("[stream batch " + (job.name || "?") + "]", e); }
      }
    }
  }
  function* settleInstAndSpill(job) {
    const G = job._settleG;
    if (G && CBZ.instanceStaticUnder) try { yield* CBZ.stepped(CBZ.instanceStaticUnder, null, [G]); } catch (e) {}
    if (G) G._streamRefs = null;
    job._settleG = null;
    if (job.spill == null) { try { measureSpill(job); } catch (e) {} }
  }
  function* settleFreeze(job) {
    for (const it of job.objs || []) {
      // a builder's cached geometry may have been packed away with a job
      // parked earlier (packing only sees what the scene draws at the time):
      // what this job draws comes back first, as unpark() does for its own
      try { expandTree(it.o); } catch (e) {}
      yield;
      try { yield* CBZ.stepped(CBZ.freeStaticArrays, null, [it.o, { los: job.los }]); } catch (e) {}
      try { if (CBZ.freezeStaticUnder) yield* CBZ.stepped(CBZ.freezeStaticUnder, null, [it.o]); } catch (e) {}
    }
  }
  function isIdentityMat(m) {
    const e = m.elements;
    return e[0] === 1 && e[1] === 0 && e[2] === 0 && e[3] === 0 &&
           e[4] === 0 && e[5] === 1 && e[6] === 0 && e[7] === 0 &&
           e[8] === 0 && e[9] === 0 && e[10] === 1 && e[11] === 0 &&
           e[12] === 0 && e[13] === 0 && e[14] === 0 && e[15] === 1;
  }
  function settleAttach(job) {
    if (job.los && CBZ.losBlockers) {
      for (const it of job.objs || []) if (it.parent && it.o && !it.o.parent) it.parent.add(it.o);
      for (const it of job.objs || []) if (it.o) it.o.updateWorldMatrix(true, true, !!(it.parent && !isIdentityMat(it.parent.matrixWorld)));      // (a ray may meet it before a frame is drawn)
      for (const m of job.los) { if (CBZ.losAdd) CBZ.losAdd(m); else CBZ.losBlockers.push(m); }
      job.los = null;
    }
    for (const it of job.objs || []) {
      if (it.o) jobOfTop.set(it.o, job);
      if (it.parent && it.o && !it.o.parent) {
        it.parent.add(it.o);
        if (!isIdentityMat(it.parent.matrixWorld)) it.o.updateWorldMatrix(true, true, true);
        else if (it.o.matrixWorldNeedsUpdate) it.o.updateMatrixWorld(false);
      }
      try { if (CBZ.shaderQueue) CBZ.shaderQueue(it.o, { full: true, streamed: true }); } catch (e) {}
      try { if (CBZ.farcullAdopt) CBZ.farcullAdopt(it.o); } catch (e) {}
      try { if (CBZ.metroBuiltOnAttach) CBZ.metroBuiltOnAttach(it.o); } catch (e) {}
    }
    job._settleStep = null;
    job._settleG = null;
    job.state = "built";
  }
  /* A PARCEL SETTLES IN PIECES of a few milliseconds (config.js CBZ.steps): merged, pooled,
     its arrays given back, frozen. It was three pieces, and the first of a tower's was as
     long as the tower is big. The merge and the pools see the parcel's own blockers
     among the live ones for as long as each piece runs. */
  function* settleMerge(job) { yield* settleGroup(job); yield; yield* settleInstAndSpill(job); }
  // one piece; true when all of it is done but the joining
  function settlePiece(job) {
    if (!job._settleIt) { job._settleIt = [settleMerge(job), settleFreeze(job)]; job._settleStep = 0; }
    const it = job._settleIt[job._settleStep];
    let r; if (job._settleStep === 0) withBlockers(job, function () { r = it.next(); }); else r = it.next();
    if (!r.done) return false;
    job._settleIt[job._settleStep] = null;                     // (done with: it still has the whole merge in its hands)
    if (++job._settleStep < 2) return false;
    job._settleIt = null;
    return true;
  }
  function settleStep(job) {
    job.state = "building";
    if (!settlePiece(job)) return false;
    settleAttach(job);
    return true;
  }
  function settle(job) {
    while (!settlePiece(job)) {}
    settleAttach(job);
  }

  /* ---- ONE COPY OF STATIC GEOMETRY, NOT TWO -------------------------------
     three keeps every attribute's array in JS after it uploads it, so a static
     mesh costs its bytes twice (heap + GPU). For the world's static surfaces
     (terrain, ground skins: userData.terrain / worldSurface), nothing reads
     the NON-POSITION arrays again after the build: raycasts touch position
     and index only. After upload, pack the remaining arrays so the
     renderer can reconstruct them in place after a graphics interruption. */
  // (a phone packs it instead: core/heldpack.js after)
  function dropArray() { CBZ.held?.after(this); }
  // (_cbzUploaded says it was sent once; a dispose by hand does not take that back. Only what is there now may go here)
  const onCard = (a) => !CBZ.onCard || CBZ.onCard(a);
  const KEEP = { position: 1 };
  /* opts.merged: a root whose merged meshes nothing far-culls (the prison:
     core/farcull.js is city-only, so no batch there is ever evicted and
     re-uploaded from its arrays). Only its merged meshes are touched (batch
     -inert / -wall / -tex; never a room recipe), and each keeps one copy,
     the GPU's, exactly like the streamed city's. The prison's merged shell
     was ~44 MB of arrays held in JS next to their GPU copies, and every
     batch the camera met for the first time (most of the block is out of
     view at the start) added its GPU copy on top: the climb a phone dies of
     mid-run. Called by core/batch.js ensurePrisonBatched. */
  const MERGED_NAMES = { "batch-inert": 1, "batch-wall": 1, "batch-tex": 1 };
  const QSTATS = CBZ.quantizeStats || (CBZ.quantizeStats = { geos: 0, attrs: 0, savedMB: 0 });
  function dropOldGLAttr(oldAttr, refCount) {
    if (!oldAttr || !oldAttr._cbzUploaded || refCount !== 1) return;
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    // K is three's own WebGLAttributes (the vendored build publishes it per
    // context): it has get/update/remove, not a Map's delete. remove() deletes
    // the GL buffer AND forgets the record, so a later upload cannot find a
    // dead buffer. (It used to call K.delete, which threw and abandoned the
    // rest of the phone's free-arrays pass after the first swap.)
    const M = self.__cbzGLAttr, K = gl && M && M.get(gl);
    const rec = K && K.get(oldAttr);
    if (rec && rec.buffer) { try { K.remove(oldAttr); } catch (e) {} }
  }
  function isCharRig(o) {
    for (let a = o, d = 0; a && d < 4; a = a.parent, d++) {
      const u = a.userData;
      if (a.name === "character-model" || (u && (u.charRig || u.humanScale || u.characterMetric))) return true;
    }
    return false;
  }
  /* (these two may stop, config.js CBZ.steps: between the root's own parts, and between
     two shapes. They were 100 ms in one go behind the menu.) */
  CBZ.quantizeStaticAttrs = CBZ.steps(function* (root) {
    if (!root || !CBZ.isMobileDevice || (CFG && CFG.PHONE_QUANTIZE_STATIC === false) || !window.THREE) return 0;
    const T = window.THREE;
    const phone = CBZ.deviceClass === "phone";
    const minVerts = phone ? 64 : 1500;
    const seen = new WeakSet();
    const cands = [];
    const attrGeos = new Map();
    function trackAttr(a, g) {
      if (!a) return;
      let s = attrGeos.get(a);
      if (!s) { s = new Set(); attrGeos.set(a, s); }
      s.add(g);
    }
    function walk(o, skip) {
      const u = o.userData || {};
      const dyn = skip || !!u.dynamic || !!u.mover || !!u.carveable;
      if (o.isMesh && o.geometry && o.geometry.attributes) {
        const g = o.geometry;
        trackAttr(g.attributes.normal, g);
        trackAttr(g.attributes.color, g);
        const allowInst = phone ? true : !o.isInstancedMesh;
        const allowShared = phone ? true : (!g._shared && !(g.userData && g.userData._shared));
        if (!dyn && allowInst && allowShared && !o.isSkinnedMesh && !o._cbzInterior &&
            !isCharRig(o) && !g._cbzNoQuant &&
            !g._cbzQuantized && !g._cbzKeepFloat && !g._cbzBoxSource && !g._cbzNoDraw && !g._cbzRoom &&
            !(g.morphAttributes && Object.keys(g.morphAttributes).length) &&
            g.attributes.position && g.attributes.position.count >= minVerts && !seen.has(g)) {
          seen.add(g);
          cands.push(g);
        }
      }
      const ch = o.children;
      if (ch) for (let i = 0; i < ch.length; i++) walk(ch[i], dyn);
    }
    const tired = CBZ.pacer();
    if (root.isMesh || !root.children) walk(root, false);
    else { const u = root.userData || {}, dyn = !!u.dynamic || !!u.mover || !!u.carveable; for (const c of root.children.slice()) { walk(c, dyn); if (tired()) { yield; tired(true); } } }
    let savedBytes = 0, attrsChanged = 0;
    for (let i = 0; i < cands.length; i++) {
      if (tired()) { yield; tired(true); }
      const g = cands[i];
      g._cbzQuantized = true;
      let geoTouched = false;
      const na = g.attributes.normal;
      if (na && !na._cbzGO && !na._cbzQn && !na._cbzKeep && !na.isInterleavedBufferAttribute &&
          !na.isInstancedBufferAttribute && !na.normalized && na.itemSize === 3 && na.usage === 35044) {
        const arr = CBZ.rawArray(na);
        if (arr instanceof Float32Array && arr.length > 0) {
          const qN = roomy(Int8Array, arr.length);
          for (let k = 0; k < arr.length; k++) {
            const q = Math.round(arr[k] * 127);
            qN[k] = q < -127 ? -127 : (q > 127 ? 127 : q);
          }
          if (!(g._shared || (g.userData && g.userData._shared))) {
            dropOldGLAttr(na, (attrGeos.get(na) && attrGeos.get(na).size) || 0);
          }
          const ba = new T.BufferAttribute(qN, 3, true);
          ba._cbzUploaded = false;
          ba.needsUpdate = true;
          g.setAttribute("normal", ba);
          savedBytes += arr.byteLength - qN.byteLength;
          attrsChanged++; geoTouched = true;
        }
      }
      const ca = g.attributes.color;
      if (ca && !ca._cbzGO && !ca._cbzKeep && !ca.isInterleavedBufferAttribute &&
          !ca.isInstancedBufferAttribute && !ca.normalized && ca.itemSize === 3 && ca.usage === 35044) {
        const arr = CBZ.rawArray(ca);
        // (a colour brighter than 1, some car parts have 1.3, does not go into a byte: it was cut, and they stood darker on a phone)
        let over = false; if (arr) for (let k = 0; k < arr.length && !over; k++) over = arr[k] > 1.002;
        if (!over && arr instanceof Float32Array && arr.length > 0) {
          const qC = roomy(Uint8Array, arr.length);
          for (let k = 0; k < arr.length; k++) {
            const q = Math.round(arr[k] * 255);
            qC[k] = q < 0 ? 0 : (q > 255 ? 255 : q);
          }
          if (!(g._shared || (g.userData && g.userData._shared))) {
            dropOldGLAttr(ca, (attrGeos.get(ca) && attrGeos.get(ca).size) || 0);
          }
          const ba = new T.BufferAttribute(qC, 3, true);
          ba._cbzUploaded = false;
          ba.needsUpdate = true;
          g.setAttribute("color", ba);
          savedBytes += arr.byteLength - qC.byteLength;
          attrsChanged++; geoTouched = true;
        }
      }
      if (geoTouched) QSTATS.geos++;
    }
    if (attrsChanged) {
      QSTATS.attrs += attrsChanged;
      QSTATS.savedMB = +((QSTATS.savedMB || 0) + savedBytes / 1048576).toFixed(2);
    }
    return attrsChanged;
  });
  /* STILL THERE FOR A BULLET. three's hit test reads the normals and the texture
     places of the face it strikes, and those are what the phone gives away: a
     ray at the annex's streets, its bridge or the quay walk threw, and whoever
     shot it (gunfx, surfacehit, gore) took the throw for a miss: no mark, no
     blood, on eight kinds of paving. Where, and which face, takes the positions
     and the index, which stay. */
  const bareOf = new WeakMap();
  function raycastBare(ray, hits) {
    const T = window.THREE, g = this.geometry, A = g && g.attributes; if (!A || !A.position) return;
    let b = bareOf.get(g);
    if (!b || b.attributes.position !== A.position || b.index !== g.index) {
      b = new T.BufferGeometry(); b.setAttribute("position", A.position); if (g.index) b.setIndex(g.index);
      bareOf.set(g, b);
    }
    b.groups = g.groups; b.drawRange = g.drawRange; b.boundingSphere = g.boundingSphere; b.boundingBox = g.boundingBox;
    this.geometry = b;
    try { T.Mesh.prototype.raycast.call(this, ray, hits); } finally { this.geometry = g; }
  }
  CBZ.freeStaticArrays = CBZ.steps(function* (root, opts) {
    if (!root || (CBZ.CONFIG && CBZ.CONFIG.FREE_STATIC_ARRAYS === false)) return 0;
    const allMerged = !!(opts && opts.merged);
    if (!allMerged && CBZ.isMobileDevice) yield* CBZ.stepped(CBZ.quantizeStaticAttrs, null, [root]);
    const tired = CBZ.pacer();
    const phoneGO = !allMerged && CBZ.isMobileDevice && CFG.CITY_STREAM === true &&
      CFG.PHONE_FREE_ALL_STATIC !== false && typeof CBZ.gpuOnlyAttrs === "function";
    const phone = CBZ.deviceClass === "phone";
    let n = 0;
    const cands = phoneGO ? [] : null;
    const sharedCands = (phoneGO && phone) ? [] : null;
    const seenSharedG = sharedCands ? new WeakSet() : null;
    const geoRefs = phoneGO ? new Map() : null;
    function visit(o, skipSub, inMover) {
      const u = o.userData || {};
      const subDyn = skipSub || !!u.dynamic;
      const mv = inMover || !!u.mover;
      if (o.isMesh && !o.isSkinnedMesh && o.geometry) {
        const g = o.geometry; if (!subDyn && CBZ.putAway) CBZ.putAway(g);
        if (!o.isInstancedMesh) {
          if (geoRefs) geoRefs.set(g, (geoRefs.get(g) || 0) + 1);
          const merged = allMerged
            ? !!(MERGED_NAMES[o.name] && !o._cbzRoom && !o._cbzInterior && !g._cbzNoDraw)
            : !!(g._evictable && CFG.CITY_STREAM === true);
          const prim = allMerged ? merged : !!(u.terrain || u.worldSurface || merged);
          if (prim) {
            if (merged && !(CBZ.batchGpuSliceable && CBZ.batchGpuSliceable())) g._evictable = false;
            if (!g._cbzFreed) {
              g._cbzFreed = true;
              const gpuOnly = merged && CBZ.batchGpuSliceable && CBZ.batchGpuSliceable();
              if (gpuOnly) {
                if (!g.boundingSphere) g.computeBoundingSphere();
                if (!g.boundingBox) g.computeBoundingBox();
                g.computeBoundingSphere = g.computeBoundingBox = CBZ.noRay;
                o.raycast = CBZ.noRay;
                const ix = g.index;
                if (ix && !ix._cbzGO && hasArray(ix)) { if (ix._cbzUploaded && onCard(ix)) dropArray.call(ix); else ix.onUpload(dropArray); }
              }
              else if (o.raycast === window.THREE.Mesh.prototype.raycast) o.raycast = raycastBare;
              for (const k in g.attributes) {
                if (KEEP[k] && !gpuOnly) continue;
                const a = g.attributes[k];
                if (!a || a._cbzGO || a._cbzKeep || a.isInterleavedBufferAttribute || !hasArray(a)) continue;
                if (a._cbzUploaded && onCard(a)) dropArray.call(a); else a.onUpload(dropArray);
                n++;
              }
            }
          } else if (cands && !subDyn && !mv && !u.carveable &&
                     !g._shared && !(g.userData && g.userData._shared) && !g._cbzBoxSource &&
                     !g._cbzRoom && !o._cbzInterior && !g._cbzNoDraw && !g._cbzFreed &&
                     !(g.morphAttributes && Object.keys(g.morphAttributes).length)) {
            cands.push(o);
          } else if (sharedCands && !subDyn && !mv && !u.carveable && !isCharRig(o) &&
                     (g._shared || (g.userData && g.userData._shared)) && !g._cbzBoxSource &&
                     !g._cbzRoom && !o._cbzInterior && !g._cbzNoDraw && !g._cbzFreed && !g._cbzGOSharedDone &&
                     !(g.morphAttributes && Object.keys(g.morphAttributes).length) &&
                     g.attributes && g.attributes.position && g.attributes.position.count >= 64 &&
                     !seenSharedG.has(g)) {
            seenSharedG.add(g);
            sharedCands.push(g);
          }
        } else if (sharedCands && !subDyn && !mv && !u.carveable && !isCharRig(o) &&
                   (g._shared || (g.userData && g.userData._shared)) && !g._cbzBoxSource &&
                   !g._cbzRoom && !o._cbzInterior && !g._cbzNoDraw && !g._cbzFreed && !g._cbzGOSharedDone &&
                   !(g.morphAttributes && Object.keys(g.morphAttributes).length) &&
                   g.attributes && g.attributes.position && g.attributes.position.count >= 64 &&
                   !seenSharedG.has(g)) {
          seenSharedG.add(g);
          sharedCands.push(g);
        }
      }
      const ch = o.children;
      if (ch) for (let i = 0; i < ch.length; i++) visit(ch[i], subDyn, mv);
    }
    if (root.isMesh || !root.children) visit(root, false, false);
    else { const u = root.userData || {}; for (const c of root.children.slice()) { visit(c, !!u.dynamic, !!u.mover); if (tired()) { yield; tired(true); } } }
    const DECOR_RE = /^(downtown-quayside|street-footway|street-kerb|beach-structures|casino-fixtures|base-fixtures|interchange|highway|lift-penthouse|lift-still|exec-office|cityMotel|cityMotelRooms|stair-core|fitout:|jewelry-store|vault-fit|yacht_hold|fire-escape|airfield-dressing|jet-bridge)/;
    let losSet = null, colRefSet = null; const isRef = CBZ.colliderRefHas;      // (physics.js: whose box is it)
    if (cands && cands.length) {
      // Until attachment the job's own raycast blockers are off the live list.
      const L = (opts && opts.los) || CBZ.losBlockers || [], C = CBZ.colliders || [];
      if (L.length) { losSet = new Set(); for (let i = 0; i < L.length; i++) addUnder(losSet, L[i], root); }      // (only the root's own: the candidates are)
      if (tired()) { yield; tired(true); }
      if (C.length && !isRef) { colRefSet = new Set(); for (let i = 0; i < C.length; i++) if (C[i] && C[i].ref) colRefSet.add(C[i].ref); }
      for (let i = 0; i < cands.length; i++) {
        if (tired()) { yield; tired(true); }
        const o = cands[i], g = o.geometry;
        if (geoRefs && geoRefs.get(g) !== 1) continue;
        if (!g.boundingBox || !g.boundingSphere) try { if (CBZ.geoBounds) CBZ.geoBounds(g); else { g.computeBoundingBox(); g.computeBoundingSphere(); } } catch (e) {}
        const u = o.userData || {}, pu = (o.parent && o.parent.userData) || {};
        let isDecor = false;
        for (let a = o, depth = 0; a && depth < 4; a = a.parent, depth++) {
          if (a.name && DECOR_RE.test(a.name)) { isDecor = true; break; }
        }
        if (!u.terrain && !u.bld && !pu.bld && !(losSet && losSet.has(o)) && isDecor && !(isRef ? isRef(o) : colRefSet && colRefSet.has(o))) {
          o.raycast = CBZ.noRay;
          n += CBZ.gpuOnlyAttrs(g, ["position", "normal", "color", "uv", "uv2", "index"]);
        } else {
          n += CBZ.gpuOnlyAttrs(g, ["normal", "color", "uv", "uv2"]);
        }
      }
    }
    if (sharedCands && sharedCands.length) {
      for (let i = 0; i < sharedCands.length; i++) {
        if (tired()) { yield; tired(true); }
        const g = sharedCands[i];
        g._cbzGOSharedDone = true;
        n += CBZ.gpuOnlyAttrs(g, ["normal", "color", "uv", "uv2"]);
      }
    }
    return n;
  });

  /* ---- the pruned downtown/world content (core/slice.js slicePrune) ------
     In a streamed boot the prune PARKS what stands outside the keep circle:
     each removed subtree becomes part of a parked job keyed by its bounds.
     No builder can raise any of it a second time (the downtown's own lots,
     the parts of a landmass past the circle), so it is parked on every
     device and never destroyed. From 2026-12-01 to 12-21 a phone or tablet
     disposed it to save memory: started as the Pilot, it threw away the whole
     downtown it had just built, 45 buildings, for good (their colliders were
     parked, and came back as invisible walls), and with it every texture
     those buildings shared with what still stood. What waits here costs what
     the same buildings cost standing past a downtown start's 135 m, less:
     merged, and their positions in 16-bit steps. */
  const prunedJobs = [];
  const prunedCells = new Map();
  function prunedJob(name, rect) {
    const job = { rect: rect, name: name, pure: false, state: "parked", _needsBatch: true, objs: [], cols: [], plats: [], see: seesFar(name) };
    prunedJobs.push(job); jobs.push(job);
    return job;
  }
  CBZ.streamParkColliders = function (rect, cols, plats) {
    jobs.push({ rect: rect, name: "colliders", pure: false, state: "parked", objs: [], cols: cols || [], plats: plats || [] });
  };
  // what a parked town took out of CBZ.colliders, inside a rectangle: a fight goes on there whether it is drawn or not (battle/mass.js WALLS)
  CBZ.streamParkedSolids = function (x0, z0, x1, z1, fn) {
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i], r = j.rect;
      if (j.state !== "parked" || !j.cols || !j.cols.length || (r && (r.minX > x1 || r.maxX < x0 || r.minZ > z1 || r.maxZ < z0))) continue;
      for (let k = 0; k < j.cols.length; k++) { const c = j.cols[k]; if (c.maxX > x0 && c.minX < x1 && c.maxZ > z0 && c.minZ < z1) fn(c); }
    }
  };
  // a pruned LOS blocker rides with the parked job that holds its subtree
  CBZ.streamParkLos = function (top, m) {
    const job = jobOfTop.get(top); if (!job) return;
    (job.los || (job.los = [])).push(m);
  };
  /* ONE JOB A BUILDING (bld: its record): it comes back whole, with its own
     colliders, floors and sight blockers, nearest building first, a frame
     each. Everything else by 400 m cell (by the subtree's centre): the
     streamer scans its job list ten times a second. Something wider than a
     cell (the one sheet that holds every street sign's face in the world) is
     a job of its own, or its reach would make its whole cell wanted from
     kilometres away. Returns the job: the prune files the building's
     colliders into it. */
  CBZ.streamParkPruned = function (o, parent, box, bld) {
    const r = { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z };
    let job;
    if (bld) { job = prunedJob("shell " + Math.round(bld.ox) + "," + Math.round(bld.oz), r); job.bld = bld; }
    else if (o.userData && o.userData.together) { job = prunedJob("one thing " + o.name, r); job.air = true; }
    else if (r.maxX - r.minX > 400 || r.maxZ - r.minZ > 400) job = prunedJob("pruned wide " + (o.name || o.type), r);
    else {
      const k = Math.floor((r.minX + r.maxX) / 800) + "," + Math.floor((r.minZ + r.maxZ) / 800);
      job = prunedCells.get(k);
      if (!job || job.state !== "parked") prunedCells.set(k, job = prunedJob("pruned " + k, r));
    }
    const R = job.rect;
    R.minX = Math.min(R.minX, r.minX); R.maxX = Math.max(R.maxX, r.maxX);
    R.minZ = Math.min(R.minZ, r.minZ); R.maxZ = Math.max(R.maxZ, r.maxZ);
    job.objs.push({ o: o, parent: parent });
    jobOfTop.set(o, job);
    releaseGPU(o);
    return job;
  };
  /* PARKED, BUT MERGED. What the prune parks was built for real and never
     went through the batch pass (the prune runs before it), so it would sit
     in memory as thousands of single meshes (the estates alone: ~7.8k) and
     come back as thousands of draw calls. Its root-level subtrees are batched
     here, exactly as a streamed job's are when it settles: static parts merge
     into a few buffers, live parts stay.

     THE PASSES SEE THE REFERENCES THE BOOT BATCH SEES. The prune takes a
     parked subtree's LOS blockers, colliders and platforms out of the live
     lists (job.los / cols / plats), and core/batch.js / localinst decide
     "keep this mesh's identity" from those very lists. So every mesh known
     only as a blocker (a floor slab, the carved slab a stair opened, a
     parapet) was merged as inert deco here and its original thrown away. When
     the stair core was built on the way in (elevators.js cityStairCore, the
     first time anybody walks up) buildings.js carved the slab: the walk
     surface left, but batchWallHide had no slice for a mesh that went down
     the inert path, so the drawn slab stayed across the stairwell in the
     merged buffer. OWNER (iPad, the Mansion): "there's this white floor in
     the stairwell, and you have to walk through the floor". Keep the same
     mesh identities without putting absent buildings in the live grid. A
     colliderRefHas() during a temporary append indexed the parked colliders,
     then removing them forced the next query to reindex the entire city. */
  function batchPruned(job, root) {
    job._needsBatch = false;
    const mine = job.objs.filter(function (it) { return it.parent === root && it.o && !it.o.parent; });
    // (nothing to merge: a lone mesh is already one draw)
    if (!mine.length || (mine.length === 1 && !(mine[0].o.children && mine[0].o.children.length))) return;
    const G = new window.THREE.Group();
    G.name = "stream-job"; G.userData.streamJob = true;
    if (isAirLandmark(job)) G.userData.keepFar = true;
    // THE PER-FRAME PACKER MAY HAVE BEEN FIRST: a job is queued for packing
    // (packQ) the moment it parks, and bakeMergeV2 threw on a position whose
    // array was already a 16-bit copy (seen on the phone profile: "[park
    // batch pruned -1,0]", the airport terminal). Unpack, merge, pack again.
    for (const it of mine) { expandTree(it.o); G.add(it.o); }
    const scoped = CFG.BATCH_V2 && CBZ.colliderRefSay && CBZ.colliderRefHas;
    if (scoped) {
      G._streamRefs = streamRefs(job, true, G);
      for (const c of (job.cols || [])) if (c && c.ref) CBZ.colliderRefSay(c.ref);
    }
    // The original batcher also reads height and bounds from each box.
    const lists = scoped ? [] : [[CBZ.losBlockers, job.los], [CBZ.colliders, job.cols], [CBZ.platforms, job.plats]];
    const back = [];
    for (const [L, own] of lists) if (L && own && own.length) { back.push([L, L.length]); for (let i = 0; i < own.length; i++) Array.prototype.push.call(L, own[i]); }
    try { CBZ.batchStaticUnder(G); } catch (e) { console.error("[park batch " + job.name + "]", e); }
    try { if (CBZ.instanceStaticUnder) CBZ.instanceStaticUnder(G); } catch (e) {}
    try { if (CBZ.freezeStaticUnder) CBZ.freezeStaticUnder(G); } catch (e) {}
    for (const [L, n] of back) L.length = n;
    if (scoped) G._streamRefs = null;
    job.objs = mine.length === job.objs.length ? [] : job.objs.filter(function (it) { return mine.indexOf(it) < 0; });
    job.objs.push({ o: G, parent: root });
  }
  // merge and pack up to `max` parked jobs; how many it did (0: none left)
  CBZ.streamCompactParked = function (root, max) {
    if (!root || !window.THREE || !CBZ.batchStaticUnder) return 0;
    root.updateWorldMatrix(true, false);
    if (!root.matrixWorld.equals(new window.THREE.Matrix4())) return 0;   // merged verts are root-space
    let n = 0;
    for (let i = 0; i < prunedJobs.length && n < max; i++) {
      const job = prunedJobs[i];
      if (!job._needsBatch || job.state !== "parked") continue;
      batchPruned(job, root);
      for (const it of job.objs) if (it.o) compactTree(it.o);
      n++;
    }
    return n;
  };
  // Park all currently built streamed jobs when switching from city -> escape
  // on mobile so their GPU buffers and colliders release while in prison;
  // returning to city unparks everything near the player via streamTick/planTick.
  CBZ.cityStreamParkAllForEscape = function () {
    if (!CBZ.slice || !CBZ.slice.stream) return 0;
    if (stepping && stepping.state === "building") {
      try { freeJob(stepping); } catch (e) {}
      stepping = null;
    }
    plan.wn = plan.wi = 0;
    plan.on = plan.oi = 0;
    let n = 0;
    inBatch(function () {
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i];
        if (j.state === "built" && j.objs && j.objs.length) {
          try { park(j); n++; } catch (e) {}
        }
      }
    });
    return n;
  };

  /* ---- the streamer ---------------------------------------------------------
     PLANNED AT 10 Hz, WORKED EVERY FRAME. The tick used to do everything at
     once every sixth frame: re-attach EVERY parked job that came into range,
     build up to 16 ms, park and free everything that left: one heavy frame
     in six (the drive's p95), however little was asked of the frames between.
     Now the 10 Hz plan only decides (re-centre, what is wanted, nearest
     first, what is to be parked or freed), and every frame does a share of
     it under a budget of milliseconds PER SECOND, spread by the frame's dt:
     the same work per second, never the whole second's work in one frame.
     What the camera could already see (inside the view distance) is still
     done at once, whatever the budget: nothing may assemble itself in view.
     A job always finishes once started (builders are not resumable), so a
     frame starts a second job only while it is under its share. */
  const HYST = CBZ.deviceClass === "phone" ? 40 : 250;                 // park only this far past the keep circle
  const FREE_DIST = CBZ.deviceClass === "phone" ? 75 : 700;             // ... and free it outright this far past it
  /* A PHONE NEAR ITS LIMIT LETS GO, FARTHEST FIRST. Safari closes the page between
     1,000 and 1,500 MB, without a word; core/heldpack.js adds up what the world holds
     every few seconds (CBZ.memory.mb) and asks here. The shorter it is, the faster it
     goes round to look (ROUND there); forty over tight 2 it clears at once (relief).
       tight 1 (from 515 MB)   little is kept past the keep circle for the way back,
                               and what nobody reads is packed at once: nobody can see
                               the difference, so it begins early;
       tight 2 (from 700 MB)   nothing past the keep circle waits for the way back, and
                               what is behind you leaves the card sooner.
     Neither is to be seen. (At 2 the haze used to close in by a quarter: the country came
     out of the grey nearer to you than before. That is not a way to save memory: 30 Dec 2026.)
     Each lets go again a good way under where it began, so that it does not swing. */
  const LIMIT = 525, HARD = 700;      // (each some forty less since the packed shapes take half the room: what was saved there is to stay free, 1 Jan 2027)
  const past = (d) => { const t = CBZ.memory && CBZ.memory.tight || 0; return t > 1 ? Math.min(d, d === HYST ? 8 : 14) : t ? Math.min(d, d === HYST ? 24 : 40) : d; };      // (at 1 still enough that a street is not parked and set up again by a man who walks to and fro)
  CBZ.memoryWatch = function (M) {
    if (!CBZ.isMobileDevice || CFG.MEMORY_WATCH === false) { M.tight = 0; return; }
    M.limit = LIMIT; M.hard = HARD;
    const was = M.tight, up = M.mb > HARD ? 2 : M.mb > LIMIT - 10 ? 1 : 0, down = M.mb < LIMIT - 50 ? 0 : M.mb < HARD - 50 ? 1 : 2;
    M.tight = up > was ? up : Math.min(was, down);
    if (M.tight !== was) { const L = CBZ.streamStats.tight || (CBZ.streamStats.tight = []); L.push([Math.round(M.mb), was, M.tight]); if (L.length > 24) L.shift(); }
  };
  // (the old tick's own throughput, 6 / 16 ms ten times a second: content
  // arrives when it always did, only no longer in one frame of six. 200 ms/s
  // built ~25% more per second and drew ~29% more calls from the phone's
  // aerial spot in the paired A/B, at +4% of the drive's memory peak)
  const RATE_MS = 60;               // build / unpark work per second of play
  const RATE_SOON_MS = 160;         // ... while something will be in sight within a few seconds
  const FRAME_MIN_MS = 1;           // a frame's share is never less than this
  const FRAME_MAX_MS = 8;           // ... nor more (a 10 fps frame does not take 20 ms of builds)
  // park + free per frame (never urgent: past keep + HYST). At 1.5 ms a frame
  // a teleport's worth of parks (the phone A/B's spot changes) trickled out
  // over seconds: the content stood, drawn and in memory, past the keep
  // circle meanwhile (+30% calls from the aerial spot, +7% drive memory)
  const OUT_MS = 4;
  let acc = 0;
  // (its lists are made once and written over, ten times a second: wn and on say how much of them is this plan's)
  const plan = { want: [], wn: 0, wi: 0, out: [], on: 0, oi: 0, soon: false };
  let spare = [];
  const wantNow = [], over = [], nearer = function (a, b) { return a._key - b._key; };
  let stepping = null;              // the job in steps now in flight
  let firstMs = 0, firstN = 0;      // a forced plan in turns: the ms of the turns before, the parcels
  CBZ.streamStats = { built: 0, parked: 0, queued: 0, recentres: 0, lastJobMs: 0, maxJobMs: 0,
    ms: { plan: 0, unpark: 0, build: 0, park: 0, free: 0 }, frameMaxMs: 0 };
  // the streamer's own cost per frame (ms), last 600 frames: CBZ.streamPerf()
  const RING = new Float32Array(600); let ringN = 0;
  CBZ.streamPerf = function () {
    const n = Math.min(ringN, RING.length), a = Array.prototype.slice.call(RING, 0, n).sort(function (x, y) { return x - y; });
    let sum = 0; for (let i = 0; i < n; i++) sum += a[i];
    const at = function (f) { return n ? +a[Math.min(n - 1, Math.floor(n * f))].toFixed(2) : 0; };
    return { frames: n, mean: n ? +(sum / n).toFixed(3) : 0, p95: at(0.95), p99: at(0.99), max: n ? +a[n - 1].toFixed(2) : 0, phases: CBZ.streamStats.ms };
  };
  // one share of work on j; true when j is in the scene (built / unparked)
  // the heavy ones, for the tools (CBZ.streamStats.slow: the last 24 pieces
  // of work over 20 ms in ONE frame: what, how, how long)
  function slowNote(j, how, ms) {
    if (!(ms > 20)) return;
    const L = CBZ.streamStats.slow || (CBZ.streamStats.slow = []);
    const e = [how, j.name || "?", Math.round(ms)];
    L.push(e); if (L.length > 24) L.shift();
    // ... and the worst 8 since boot
    const W = CBZ.streamStats.worst || (CBZ.streamStats.worst = []);
    if (W.length < 8 || ms > W[W.length - 1][2]) { W.push(e); W.sort(function (a, b) { return b[2] - a[2]; }); if (W.length > 8) W.length = 8; }
  }
  // does this job arrive a step a frame?
  function inSteps(j) { return !!(j.steps || (j.gen && (j.stepI != null || CFG.STREAM_BUILDER_STEPS !== false))); }
  function bringIn(j, urgent) {
    const t0 = performance.now();
    /* (put away and wanted again, not at once: its corners are unpacked and its arrays given away as before, a piece at a time,
       while it is still out of the scene; then it only has to be hung back in. All of it was one step, 60 to 80 ms) */
    if (j.state === "parked" && !urgent && !j._needsBatch && !j._backDone) {
      if (!j._back) j._back = backSteps(j);
      if (!j._back.next().done) { CBZ.streamStats.ms.unpark += performance.now() - t0; return false; }
      j._back = null; j._backDone = true; if (performance.now() - t0 > 3) return false;
    }
    if (j.state === "parked") { unpark(j); const ms = performance.now() - t0; CBZ.streamStats.ms.unpark += ms; slowNote(j, "unpark", ms); return true; }
    if (inSteps(j) && !urgent) {
      if (j._settleStep != null) {
        const done = settleStep(j);
        if (done) noteAdd(j, "build");
        const ms = performance.now() - t0;
        CBZ.streamStats.ms.build += ms; slowNote(j, done ? "settle-end" : "settle", ms);
        if (!done) return false;
        CBZ.streamStats.lastJobMs = Math.round(j.ms); CBZ.streamStats.maxJobMs = Math.max(CBZ.streamStats.maxJobMs, Math.round(j.ms));
        return true;
      }
      // a job in steps: one step now, then settle in steps on subsequent frames
      const doneStep = stepJob(j);
      const ms = performance.now() - t0;
      CBZ.streamStats.ms.build += ms; slowNote(j, "step", ms);
      if (doneStep) {
        holdSettle(j);
        j._settleStep = 0;
        j.state = "building";
      }
      return false;
    }
    /* BUILT IN ONE FRAME, SETTLED IN THE NEXT ONES. A parcel in one piece was built, merged, pooled and frozen in one call: a
       length of motorway 32 ms and its settling 34 more (looks/r162, 12.6 s), a street 64. Out of sight it settles as a parcel
       in steps does, held out of the scene till it is whole. */
    if (!urgent) {
      if (j._settleStep == null) {
        runCaptured(j); holdSettle(j); j._settleStep = 0; j.state = "building";
        const ms = performance.now() - t0; CBZ.streamStats.ms.build += ms; slowNote(j, "build", ms);
        return false;
      }
      const done = settleStep(j), ms = performance.now() - t0;
      CBZ.streamStats.ms.build += ms; slowNote(j, done ? "settle-end" : "settle", ms);
      if (!done) return false;
      noteAdd(j, "build"); CBZ.streamStats.lastJobMs = Math.round(j.ms); CBZ.streamStats.maxJobMs = Math.max(CBZ.streamStats.maxJobMs, Math.round(j.ms));
      return true;
    }
    runCaptured(j); settle(j); noteAdd(j, urgent ? "build!" : "build");
    const ms = performance.now() - t0;
    CBZ.streamStats.ms.build += ms; slowNote(j, urgent ? "build!" : "build", ms);
    CBZ.streamStats.lastJobMs = Math.round(j.ms); CBZ.streamStats.maxJobMs = Math.max(CBZ.streamStats.maxJobMs, Math.round(j.ms));
    if (urgent) CBZ.streamStats.urgent = (CBZ.streamStats.urgent || 0) + 1;
    return true;
  }
  /* (what he could see go gives way to its far copies first: the houses' city/metro.js, the trees' and mountains'
     world/far_stand.js. A second and a half later than it might, and not in one picture) */
  function leaves(j) {
    if (!CBZ.farStand || CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing" || !CBZ.player || !CBZ.player.pos) return false;
    const SG = CBZ.sight(), d = Math.sqrt(Math.min(jobDist(j, SG.x, SG.z), jobDist(j, CBZ.player.pos.x, CBZ.player.pos.z)));
    if (d > (SG.horizonReach || SG.reach) + 60) { j._lv = null; return false; }
    const now = performance.now();
    if (!j._lv || now - j._lv.t > 700) j._lv = { t: now, t0: now, recs: CBZ.metroBuiltUnder ? CBZ.metroBuiltUnder(j.objs) : [], stands: CBZ.farStand.under(j.objs) };
    j._lv.t = now;
    if (now - j._lv.t0 > 4000) return false;          // (whatever holds it: a job is not kept for a fade)
    const a = CBZ.metroBuiltLeave ? CBZ.metroBuiltLeave(j._lv.recs) : false, b = CBZ.farStand.leave(j._lv.stands);
    return a || b;
  }
  function takeOut(j, now) {
    if (held(j)) return;                              // (asked for after the plan listed it)
    if (!now && j.state === "built" && j.objs && !rectKeeps(j.rect, past(HYST) + (j.spill || 0) + more(j)) && leaves(j)) return;
    const t0 = performance.now();
    if (j.state === "built" && j.objs && !rectKeeps(j.rect, past(HYST) + (j.spill || 0) + more(j))) { park(j); const ms = performance.now() - t0; CBZ.streamStats.ms.park += ms; slowNote(j, "park", ms); if (!now && ((ms > 3 && CBZ.deviceClass === "phone") || (!CBZ.cardUp && CBZ.net && CBZ.net.guest && CBZ.net.guest()))) return;      // (put away in this frame, let go of in a later one: the plan lists it again)
     ; }
    const t1 = performance.now();
    if (j.state === "parked" && j.fn && !j.noFree && !rectKeeps(j.rect, past(FREE_DIST) + more(j))) { freeJob(j); const ms = performance.now() - t1; CBZ.streamStats.ms.free += ms; slowNote(j, "free", ms); }
  }
  // THE PLAN (10 Hz): re-centre, what is wanted (nearest first, what lies
  // ahead counts as nearer), what is in view now (done now), what goes
  // `ms` (with force): stop after so long and answer false, to be asked again (a parcel is
  // never left half built; what is built is not asked for twice)
  /* A PIECE OF A DISTRICT HAS LOST ITS CORNERS (core/heldpack.js CBZ.lostArrays; it should never
     be): it is not drawn, and it would be missing for good. The district is let go of and built
     again, as soon as you are not standing in it; twice at the most. */
  const lost = new Set();
  CBZ.streamLost = function (o) { const j = jobOf(o); if (!j || !j.fn || j.noFree || j.own || (j._mended || 0) > 1 || (j.state !== "built" && j.state !== "parked")) return false; lost.add(j); return true; };
  /* LET GO OF, AND BUILT AGAIN, what a builder would make differently today (a house that has grown: src/frontier/seats.js). The
     same way: when he is not standing in it. Whoever asks sees to it that nobody is looking. */
  CBZ.streamAgain = function (j) { if (!j || !j.fn || j.own || (j.state !== "built" && j.state !== "parked")) return false; if (j.bootTops) claimBoot(j); j._mended = 0; lost.add(j); return true; };
  function mend() {
    const P = CBZ.player && CBZ.player.pos;
    for (const j of lost) {
      if (!P || !j.rect || j.state === "queued") { lost.delete(j); continue; }
      if (!(jobDist(j, P.x, P.z) > 36)) continue;
      lost.delete(j); j._mended = (j._mended || 0) + 1; CBZ.streamStats.mended = (CBZ.streamStats.mended || 0) + 1; freeJob(j); return;
    }
  }
  /* THE TOWN THE GAME BEGINS IN LEAVES TOO. What the boot stood inside the keep circle was nobody's parcel: with the player in
     Port Dawn, six kilometres off, Juniper's old middle still stood with 12,654 things and 5,252 walls to be asked by every ray.
     Its houses are parcels from the moment he is a kilometre from where he began: put away whole when they are past the end of
     the air, and hung back in before they can be seen (`boot`, more above). They have no builder that could raise them again
     (they were dealt with the whole town), so they are kept, small. Their merged walls stand on: those are the far picture. */
  let bootX = null, bootZ = 0, adopted = false;
  function adoptBoot(P) {
    if (bootX === null) { bootX = P.pos.x; bootZ = P.pos.z; return; }
    if (Math.hypot(P.pos.x - bootX, P.pos.z - bootZ) < 1000) return;
    adopted = true; if (CFG.STREAM_BOOT_TOWN === false || !(CBZ.FRONTIER || CFG.STREAM_BOOT_TOWN === "all")) return;
    const root = cityRoot(), L = root && root.userData && root.userData.shells; if (!L || !L.length) return;
    const of = new Map(), mine = [];
    for (const b of L) {
      const o = b && b.group; if (!o || o.parent !== root || jobOf(o) || !(b.w > 0) || !(b.d > 0) || (o.userData && (o.userData.dynamic || o.userData.keepFar))) continue;
      const w = b.w / 2 + 8, d = b.d / 2 + 8, job = { rect: { minX: b.ox - w, maxX: b.ox + w, minZ: b.oz - d, maxZ: b.oz + d }, name: "old house " + Math.round(b.ox) + "," + Math.round(b.oz), pure: false, state: "built", boot: true, bld: b, objs: [{ o: o, parent: root }], cols: [], plats: [], spill: 0 };
      jobOfTop.set(o, job); of.set(o, job); mine.push(job);
    }
    if (!mine.length) return;
    // its boxes: by its own lists, else by the piece they belong to
    const own = new Map(); for (const j of mine) { const b = j.bld; for (const c of (b.colliders || []).concat(b.platforms || [])) if (c) own.set(c, j); for (const q of b.windows || []) if (q && q.col) own.set(q.col, j); for (const q of b.doors || []) if (q && q.col) own.set(q.col, j); }
    const holder = function (c) { const j = own.get(c); if (j) return j; for (let p = c.ref; p; p = p.parent) if (of.has(p)) return of.get(p); return null; };
    for (const [A, k] of [[CBZ.colliders, "cols"], [CBZ.platforms, "plats"]]) if (A) for (const c of A) { const j = c && holder(c); if (j) j[k].push(c); }
    for (const j of mine) jobs.push(j);
    CBZ.streamStats.adopted = mine.length;
  }
  CBZ.streamReset = function () { bootX = null; adopted = false; bootDropped = false; };
  function planTick(force, ms) {
    const s = CBZ.slice; if (!s || !s.stream) return;
    if (!bootDropped && cityRoot()) dropBoot();
    if (!adopted && !force && CBZ.player && CBZ.player.pos && CBZ.game && CBZ.game.state === "playing") adoptBoot(CBZ.player);
    if (lost.size) mend();
    const P = CBZ.player; if (!P || !P.pos) return;
    const t0 = performance.now();
    const dx = P.pos.x - s.x, dz = P.pos.z - s.z;
    // WHERE THE PLAYER IS GOING (core/sight.js sightAhead: the body's speed
    // and heading on GAME time, a car, a horse, a plane alike): the keep
    // capsule reaches 6 s of travel ahead (core/slice.js tests it), a
    // quarter of that on every side for a turn
    const EYE = CBZ.sight();
    const AH = CBZ.sightAhead ? CBZ.sightAhead(6) : null;
    const V = AH ? AH.speed : 0;
    // Cap airborne streaming lead so flying a jet at 150 m/s never inflates the
    // keep capsule to 4+ km across the continent (metro HLOD already covers far).
    const rawLead = AH ? AH.lead : 0;
    const lead = EYE.airborne ? (s.view() > 0 ? Math.min(rawLead, 500) : 0) : rawLead;
    if (lead > s.lead * 4 + 20 || lead < s.lead * 4 - 60) s.lead = lead / 4;     // grows at once, shrinks lazily
    s.ax = AH && lead > 0 ? AH.hx * lead : 0; s.az = AH && lead > 0 ? AH.hz * lead : 0;
    if (force || dx * dx + dz * dz > RECENTRE_M * RECENTRE_M) {
      s.x = P.pos.x; s.z = P.pos.z;
      s.r = CBZ.SLICE_MANIFEST ? CBZ.streamRadius(s.x, s.z, s.view()) : s.r;
      CBZ.streamStats.recentres++;
    }
    const VIEW = s.view(), V2 = VIEW * VIEW, SOON = VIEW + lead + 60, SOON2 = SOON * SOON;
    const inAircraft = !!(P && P._aircraft);
    const airLM = !!(EYE.airborne || inAircraft);
    const want = wantNow; let wn = 0;
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i];
      if (j.state === "built") continue;
      if (((VIEW > 0 || force || j.boot) && jobKeeps(j, spillOf(j) + more(j))) ||
          (airLM && isAirLandmark(j) && airLandmarkInRange(j, EYE.x, EYE.z, AH, lead, spillOf(j))) ||
          held(j)) {
        want[wn++] = j;
      }
    }
    // nearest first, but what lies AHEAD of a moving player counts as nearer
    // (at 30 m/s the road ahead reaches view distance in seconds; the ground
    // beside and behind can wait): distance minus half its forward reach
    const hx = V > 3 && AH ? AH.hx : 0, hz = V > 3 && AH ? AH.hz : 0;
    for (let i = 0; i < wn; i++) {
      const j = want[i], r = j.rect, d = Math.sqrt(jobDist(j, P.pos.x, P.pos.z));
      if (!hx && !hz) { j._key = d; continue; }
      const cx = (r.minX + r.maxX) / 2 - P.pos.x, cz = (r.minZ + r.maxZ) / 2 - P.pos.z;
      j._key = d - 0.5 * Math.max(0, cx * hx + cz * hz) * (d > 0 ? Math.min(1, 400 / (d + 1)) : 1);
    }
    if (holds.length) for (let i = 0; i < wn; i++) { const j = want[i]; if (j._key > HOLD_KEY && held(j)) j._key = HOLD_KEY; }
    THREE.sortInPlace(want, nearer, wn);
    // A job the player could already SEE (its rect inside the view distance
    // of the eye or the body) is done NOW: a build there is a pop (counted in
    // streamStats.urgent). The rest go to the frames, at RATE_MS a second, or
    // RATE_SOON_MS while one of them will be in sight within the next few
    // seconds (inside view + the speed lead), so the queue drains BEFORE
    // anything reaches the view distance.
    // Guard against multi-second synchronous stalls when many jobs land inside
    // VIEW at once (e.g. spawn/teleport/fast turn): always build at least the
    // nearest urgent job now on the ground, cap urgent work in one planTick to
    // URGENT_BUDGET_MS, and put any remaining jobs at the FRONT of plan.want.
    // While airborne, BUILT metro HLOD already stands in for every building so
    // never force blocking urgent=true builds inside planTick (let workFrame
    // build stepped jobs smoothly without 400-576 ms flight freezes).
    const guestPlaying = !force && !CBZ.cardUp && !!(CBZ.net && CBZ.net.guest && CBZ.net.guest());
    const guestHeavy = guestPlaying && CBZ.frameWorkMs > 12;
    const URGENT_BUDGET_MS = guestPlaying ? (guestHeavy ? 0.65 : 1.2) : (CBZ.isMobileDevice ? 3 : 4);
    const frameBusy = !force && (guestPlaying ? CBZ.frameWorkMs > 12 : CBZ.frameWorkMs > 20);
    const urgentStart = performance.now();
    let urgentDone = 0;
    let soon = false;
    let overN = 0, rn = 0; const rest = spare;      // (the last plan stands until this one is whole: a forced one may stop half way)
    const list = force ? (firstN && CBZ.streamStats.first || (CBZ.streamStats.first = [])) : null;      // a forced plan's jobs, for the tools: name, ms, metres
    for (let wi = 0; wi < wn; wi++) {
      const j = want[wi];
      if (j.state === "built") continue;           // a parent's run built it inline
      // (the first plan stands behind the card, and everybody waits for it: what is past the near ring and out of the picture
      // comes in the frames after, nearest first)
      if (force && more(j) > 0 && CBZ.sightCanSee) {
        const r = j.rect, d = Math.sqrt(Math.min(jobDist(j, EYE.x, EYE.z), jobDist(j, P.pos.x, P.pos.z))), w = Math.hypot(r.maxX - r.minX, r.maxZ - r.minZ) / 2;
        if (d > VIEW + spillOf(j) && (d > EYE.far || !CBZ.sightCanSee((r.minX + r.maxX) / 2, null, (r.minZ + r.maxZ) / 2, w))) { rest[rn++] = j; continue; }
      }
      if (force) {
        const b0 = performance.now();
        if (ms && b0 - t0 > ms) { CBZ.streamStats.ms.plan += b0 - t0; firstMs += b0 - t0; return false; }
        // (a tower is a second of work: the caller's time is up between two of its steps too.
        // It keeps its place, stepping, and the next call goes on with it)
        while (!bringIn(j, false)) if (ms && performance.now() - t0 > ms) { stepping = j; const d = performance.now() - t0; CBZ.streamStats.ms.plan += d; firstMs += d; return false; }
        if (stepping === j) stepping = null;
        firstN++;
        if (list.length < 90) list.push([j.name || "?", Math.round(performance.now() - b0), Math.round(j._key)]);
        continue;
      }
      const sp = spillOf(j), mr = more(j), Vs = (VIEW + sp) * (VIEW + sp), Ss = (SOON + sp + mr) * (SOON + sp + mr);
      const isHold = held(j);
      if (!isHold && VIEW > 0 && !EYE.airborne && !inAircraft && (jobDist(j, EYE.x, EYE.z) < Vs || jobDist(j, P.pos.x, P.pos.z) < Vs)) {
        // On a playing MP Guest, keep <45 m pop-in crisp, defer >55 m (or >45 m
        // when frameWorkMs > 12) into `over` so workFrame builds stepped.
        const dUrg2 = guestPlaying ? Math.min(jobDist(j, EYE.x, EYE.z), jobDist(j, P.pos.x, P.pos.z)) : 0;
        const closeUrgent = !guestPlaying || dUrg2 <= 45 * 45;
        if ((frameBusy && !(guestPlaying && closeUrgent)) || (guestPlaying && dUrg2 > 55 * 55)) {
          over[overN++] = j;
          soon = true;
          continue;
        }
        const allowUrg = (urgentDone === 0 && closeUrgent) || (performance.now() - urgentStart < URGENT_BUDGET_MS);
        if (inSteps(j) && CFG.STREAM_URGENT_STEPS !== false) {
          if (!stepping || stepping === j) {
            if (allowUrg) {
              if (closeUrgent) j._urgent = true;
              let done = false;
              do done = bringIn(j, false); while (!done && performance.now() - urgentStart < URGENT_BUDGET_MS);
              stepping = done ? null : j;
              if (!done) soon = true;
              CBZ.streamStats.urgentSteps = (CBZ.streamStats.urgentSteps || 0) + 1;
              urgentDone++;
            } else {
              over[overN++] = j;
              soon = true;
            }
          } else {
            over[overN++] = j;
            soon = true;
          }
          continue;
        }
        if ((!stepping || stepping === j) && allowUrg) {
          if (closeUrgent) j._urgent = true;
          if (!bringIn(j, false)) {
            stepping = j;
            soon = true;
          } else if (stepping === j) {
            stepping = null;
          }
          CBZ.streamStats.urgent = (CBZ.streamStats.urgent || 0) + 1;
          urgentDone++;
        } else {
          over[overN++] = j;
          soon = true;
        }
        continue;
      }
      if (!soon && (jobDist(j, EYE.x, EYE.z) < Ss || jobDist(j, P.pos.x, P.pos.z) < Ss ||
          (lead > 20 && jobDist(j, AH.x, AH.z) < Vs))) soon = true;
      rest[rn++] = j;
    }
    if (overN) { for (let i = rn - 1; i >= 0; i--) rest[i + overN] = rest[i]; for (let i = 0; i < overN; i++) rest[i] = over[i]; }
    spare = plan.want; plan.want = rest; plan.wn = overN + rn; plan.wi = 0; plan.soon = soon;
    const out = plan.out; let on = 0;
    for (const j of jobs) {
      const keepAirLM = (airLM && isAirLandmark(j) && airLandmarkInRange(j, EYE.x, EYE.z, AH, lead, past(HYST) + (j.spill || 0))) || held(j);
      if (j.state === "built" && j.objs && !keepAirLM && !rectKeeps(j.rect, past(HYST) + (j.spill || 0) + more(j))) out[on++] = j;
      // a parked job this far out is freed outright (it re-runs if the player
      // comes back); pruned boot content has no fn and stays parked
      else if (j.state === "parked" && j.fn && !j.noFree && !keepAirLM && !rectKeeps(j.rect, past(FREE_DIST) + more(j))) out[on++] = j;
    }
    plan.oi = 0;
    if (force) {
      beginParkBatch();
      try { for (let i = 0; i < on; i++) takeOut(out[i], true); } finally { flushParkBatch(); }
      on = 0;
    }
    plan.on = on;
    const pms = performance.now() - t0;
    CBZ.streamStats.ms.plan += pms; slowNote({ name: force ? "(forced plan)" : "(plan)" }, "plan", pms);
    /* WHEN A FORCED PLAN RAN. It builds everything in range to the end in
       one call, and its only caller in the game is the load's first tick
       (city/mode.js reset, before the first frame): [frames of play before
       it, ms, jobs it brought in]. A second row, or a first number that is
       not 0, is a forced plan somebody ran during play (a tool's teleport:
       tools/speed.mjs settle). */
    if (force) { const F = CBZ.streamStats.forced || (CBZ.streamStats.forced = []); if (F.length < 8) F.push([playFrames, Math.round(pms + firstMs), firstN]); firstMs = 0; firstN = 0; }
    let b = 0, p = 0, qd = 0;
    for (const j of jobs) { if (j.state === "built") b++; else if (j.state === "parked") p++; else qd++; }
    CBZ.streamStats.built = b; CBZ.streamStats.parked = p; CBZ.streamStats.queued = qd;
  }
  // THE WORK (every frame): a share of the plan, by the frame's dt
  function workFrame(dt) {
    const s = CBZ.slice; if (!s || !s.stream) return;
    const t0 = performance.now();
    if (holds.length) holdsTick(dt || 1 / 60);
    const P0 = CBZ.player;
    const inAir = CBZ.aloft(80);
    const maxShare = !CBZ.cardUp ? Math.min(FRAME_MAX_MS, 4.5) : FRAME_MAX_MS;
    const isGuestPlaying = !CBZ.cardUp && !!(CBZ.net && CBZ.net.guest && CBZ.net.guest());
    const guestHeavy = isGuestPlaying && CBZ.frameWorkMs > 12;
    const guestBudget = guestHeavy ? 0.65 : 1.2;
    const netBusy = !!(CBZ.net && CBZ.net.active && CBZ.frameWorkMs > (isGuestPlaying ? 12 : 18));
    const rawShare = Math.max(FRAME_MIN_MS, Math.min(maxShare, (plan.soon ? RATE_SOON_MS : RATE_MS) * Math.max(0.001, dt || 1 / 60)));
    let share = (stepping && stepping._urgent && !isGuestPlaying) ? maxShare : inAir ? Math.min(rawShare, 2.5) : rawShare;
    if (isGuestPlaying) share = Math.min(share, guestBudget);
    else if (netBusy) share = Math.min(share, 2.0);
    const frameDeadline = isGuestPlaying ? (t0 + guestBudget) : Infinity;
    const freeOut = function () {
      if (plan.oi >= plan.on) return;
      const t1 = performance.now();
      const outBudget = isGuestPlaying
        ? Math.min(OUT_MS, Math.max(0, frameDeadline - t1))
        : (netBusy ? Math.min(OUT_MS, 1.5) : (inAir ? Math.min(OUT_MS, 1.5) : OUT_MS));
      if (outBudget <= 0.05) return;
      const maxOut = isGuestPlaying ? 1 : (inAir ? 2 : 99);
      let outDone = 0;
      beginParkBatch();
      try {
        while (plan.oi < plan.on && outDone < maxOut && performance.now() - t1 < outBudget) {
          takeOut(plan.out[plan.oi++]);
          outDone++;
        }
      } finally {
        flushParkBatch();
      }
    };
    const isPhone = CBZ.deviceClass === "phone";
    const outFirst = isPhone || (isGuestPlaying && plan.oi < plan.on && (playFrames & 3) === 0);
    if (outFirst) freeOut();
    let did = false;
    // a job in steps keeps going until it is whole (its parts are held out
    // of the scene meanwhile), wherever the player went
    while (stepping && performance.now() - t0 < share) {
      if (stepping.state !== "building" && !(stepping.state === "parked" && (stepping._back || stepping._backDone)) || bringIn(stepping, false)) stepping = null;
      did = true;
    }
    while (!stepping && plan.wi < plan.wn) {
      if ((did || (isGuestPlaying && outFirst)) && performance.now() - t0 >= share) break;
      const j = plan.want[plan.wi++];
      const lm = isAirLandmark(j);
      if (j.state === "built") continue;
      if (!jobKeeps(j, spillOf(j) + more(j)) && !held(j)) {
        const EYE2 = CBZ.sight();
        if (!(lm && (EYE2.airborne || (P0 && P0._aircraft)) && airLandmarkInRange(j, EYE2.x, EYE2.z, null, 0, spillOf(j)))) continue;
      }
      if (j.parent && jobs.indexOf(j) < 0) continue;                 // a freed parent's child
      // While flying at altitude (>140 m), metro HLOD draws town/city skylines
      // — skip starting queued street-detail builds EXCEPT major aviation and
      // military bases (Fort Brandt, Halloran Field, Cape Harbor Airport) which
      // carry runways, hangars, shelters, and towers that MUST show from aloft.
      if (inAir && P0.pos.y > 140 && !lm) {
        if (j.state === "queued" || j.state === "parked") continue;
      }
      if (inAir && !lm && !inSteps(j) && j.state === "queued") continue;
      if (inAir && CBZ.isMobileDevice && !inSteps(j) && j.state === "queued" && (P0.pos.y > 200 || (CBZ.sight && (CBZ.sight().speed || 0) > 60)) && /airport_capeharbor/.test(j.name || "")) continue;
      if (!bringIn(j, false)) stepping = j;
      did = true;
      while (stepping && performance.now() - t0 < share) { if (bringIn(stepping, false)) stepping = null; }
    }
    if (!outFirst) freeOut();
    packStep(isGuestPlaying ? frameDeadline : null);
    const ms = performance.now() - t0;
    RING[ringN++ % RING.length] = ms;
    if (ms > CBZ.streamStats.frameMaxMs) CBZ.streamStats.frameMaxMs = +ms.toFixed(1);
  }
  // force = everything now (a boot, a teleport, tools); otherwise only the
  // plan (the frames do the work)
  CBZ.streamTick = function (force, ms) { return planTick(!!force, ms) !== false; };
  // Force-build any queued/parked jobs covering (x, z) within radius r — used
  // by Pilot origin so picking a Fort Brandt jet/bomber or airport aircraft
  // always builds its base even when switching from another part of the map.
  // The nearest first, of those equally near the smallest (the house he stands in, before the quarter it is in), what a job
  // brings with it too; ms: nothing larger than a parcel is begun after that. And who is set down somewhere
  // (city/fitout.js) has the few metres round him this way: the frames bring a parcel in at 4.5 ms each, and he stood
  // half a second and more on bare ground where a house should be.
  CBZ.streamEnsurePoint = function (x, z, r, ms) {
    const rad = r > 0 ? +r : 400, r2 = rad * rad, t0 = performance.now(), had = new Set();
    let built = 0;
    for (;;) {
      let best = null, bd = Infinity, bs = 0;
      for (const j of jobs) {
        if (j.state === "built" || had.has(j)) continue;
        const d = jobDist(j, x, z), q = j.rect, s = (q.maxX - q.minX) * (q.maxZ - q.minZ);
        if (d <= r2 && (d < bd || d === bd && s < bs)) { bd = d; bs = s; best = j; }
      }
      if (!best || built && ms > 0 && !(bs < 2e4) && performance.now() - t0 > ms) return built;
      had.add(best);
      while (!bringIn(best, false)) {}
      if (stepping === best) stepping = null;
      built++;
    }
  };
  // (a scattered builder: the distance to its nearest cell)
  function jobDist(j, x, z) {
    const C = j.cells; if (!C || CFG.STREAM_BUILDER_CELLS === false) return distTo(j.rect, x, z);
    let b = Infinity; for (let i = 0; i < C.length; i++) { const d = distTo(C[i], x, z); if (d < b) b = d; }
    return b;
  }
  function distTo(r, x, z) {
    const cx = Math.max(r.minX, Math.min(x, r.maxX)), cz = Math.max(r.minZ, Math.min(z, r.maxZ));
    return (cx - x) * (cx - x) + (cz - z) * (cz - z);
  }
  function dist(r, s) {
    const cx = Math.max(r.minX, Math.min(s.x, r.maxX)), cz = Math.max(r.minZ, Math.min(s.z, r.maxZ));
    return (cx - s.x) * (cx - s.x) + (cz - s.z) * (cz - s.z);
  }
  // registered when the first streamed city builds (the loop exists by then;
  // this file loads right after config.js, before core/)
  let ticking = false, playFrames = 0;
  function armTicker() {
    if (ticking || !CBZ.onUpdate) return;
    ticking = true;
    CBZ.onUpdate(0.05, function (dt) {
      if (!CBZ.slice || !CBZ.slice.stream || !CBZ.game || CBZ.game.mode !== "city") return;
      const _inAirP = CBZ.aloft(100);
      const _isGuestP = !CBZ.cardUp && !!(CBZ.net && CBZ.net.guest && CBZ.net.guest());
      playFrames++;
      acc += dt || 0;
      if (acc >= (_inAirP ? 0.35 : (_isGuestP ? 0.15 : 0.1))) {
        acc = 0;
        const tp0 = performance.now();
        planTick(false);
        // If planTick already spent budget on urgent builds, defer workFrame to next frame
        if (performance.now() - tp0 >= (_isGuestP ? (CBZ.frameWorkMs > 12 ? 0.45 : 0.8) : 4)) return;
      }
      workFrame(dt);
    });
  }
})();
