/* ============================================================
   core/prisonlazy.js — THE PRISON IS BUILT THE FIRST TIME IT IS NEEDED.

   The whole of Prison Escape used to be built while index.html parsed: some
   thirty script tags each raised their part of the compound into
   CBZ.prisonRoot as a side effect of being loaded. A Gang City player (the
   default mode) paid ~1.2 s of script evaluation and carried ~13k objects,
   ~2k materials and ~3.7k geometries of a prison they never saw.

   Now every prison-building script hands its build to
       CBZ.definePrison("<file>", function () { ...the old top level... });
   and nothing is built until CBZ.ensurePrison() runs — when a mode that shows
   the prison is entered (systems/state.js setMode, the gun game's JAIL map)
   or when the page STARTS on one (main.js, before the title card, so the
   title still shows the live prison).

   THE BAR IS "BUILT EXACTLY AS IF IT WERE STILL PARSE TIME". A builder that
   runs half a minute later, after every other script and maybe after the
   whole city, would otherwise see a different world than the one it was
   written against. So each queued builder is run inside a replay of the
   moment its script tag was parsed:

     1. CBZ / CBZ.CONFIG / CBZ.game KEYS. A key that did not exist when the
        builder was defined is hidden while it runs, and a key whose value
        changed since is shown at its old value. `if (CBZ.propRegisterSeat)`
        takes the branch it took at parse time; a CONFIG default written by a
        later script is not seen early; g.mode reads what it read at parse.
        Whatever the builder itself writes is kept (and is never time-
        travelled for the builders after it: the prison's own keys are the
        prison's). Everything else is put back the moment it returns.

     2. SHARED ARRAYS (CBZ.colliders, npcs, platforms, losBlockers,
        _prisonPromptSites, ... every array hanging off CBZ, plus
        prisonRoot.children and scene.children). While a builder runs, each
        array shows only what it held at that builder's parse point (plus
        what earlier prison builders added); items added later — by later
        scripts or by the running game, e.g. the city's 123k collider boxes
        — are lifted off and put back AFTER the builder's own. So a collider
        scan inside a builder sees the same boxes it always did, and every
        list ends up in exactly the order the parse-time build produced
        (gang membership reads CBZ.npcs.indexOf; physics resolves colliders
        in array order).

     3. FRAME WORK. CBZ.onUpdate/onAlways stamp a registration sequence
        (config.js); a builder's registrations take its parse-time sequence,
        and core/loop.js slots them into the frame lists exactly where the
        load-time sort would have put them — at the top of the next frame,
        never in the middle of one.

   Separate script tags each failed alone; so does each builder here.

   Nothing to turn off: lazy is the only behaviour. CBZ.prisonBuildReport()
   says what ran, how long it took and anything the replay had to resolve.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const queue = [];
  let built = false, building = false, wanted = false;
  const report = { built: false, ms: 0, builders: [], conflicts: [], errors: [] };

  // ---- key snapshots ------------------------------------------------------
  // An accessor (CBZ.WORLD_SEED is one) is kept as its descriptor, wrapped so
  // it can never be mistaken for a value, and is never invoked or flattened.
  function Acc(d) { this.d = d; }
  function readOwn(o, k) {
    const d = Object.getOwnPropertyDescriptor(o, k);
    if (!d) return undefined;
    return ("value" in d) ? d.value : new Acc(d);
  }
  function same(a, b) {
    if (a === b) return true;
    return a instanceof Acc && b instanceof Acc && a.d.get === b.d.get && a.d.set === b.d.set;
  }
  function writeOwn(o, k, v) {
    if (v instanceof Acc) { Object.defineProperty(o, k, v.d); return; }
    const d = Object.getOwnPropertyDescriptor(o, k);
    if (d && !("value" in d)) Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
    else o[k] = v;
  }
  function snapMap(o) {
    const m = new Map();
    if (!o) return m;
    const keys = Object.getOwnPropertyNames(o);
    for (let i = 0; i < keys.length; i++) m.set(keys[i], readOwn(o, keys[i]));
    return m;
  }
  function arrayLens(o) {
    const m = new Map();
    const keys = Object.getOwnPropertyNames(o);
    for (let i = 0; i < keys.length; i++) {
      const d = Object.getOwnPropertyDescriptor(o, keys[i]);
      if (d && Array.isArray(d.value)) m.set(keys[i], [d.value, d.value.length]);
    }
    return m;
  }
  /* WHAT CHANGED SINCE THE BUILDER BEFORE, not all of it again. Every one of the forty-seven builders
     kept its own whole list of every name on CBZ, its settings and the game: 12.5 MB, on a page that
     may never build a jail (Safari's heap, 30 Dec 2026). Now a book holds the first list and then only
     what each builder found different: [name, value or NONE, ...]. at(n) is the n-th list, whole again;
     asked in order, as the replay asks, each is the one before it and a few names more. */
  const NONE = {};
  function book(take, eq) {
    const pages = []; let last = null, map = null, n = -1;      // (last: the newest list, while the scripts are still coming in; map, n: the one asked for)
    const fold = function (m, page) { for (let i = 0; i < page.length; i += 2) if (page[i + 1] === NONE) m.delete(page[i]); else m.set(page[i], page[i + 1]); };
    const at = function (k) { if (!map || n > k) { map = new Map(); n = -1; } while (n < k) fold(map, pages[++n]); return map; };
    return {
      add: function (o) {
        if (!last) last = pages.length ? new Map(at(pages.length - 1)) : new Map();
        const now = take(o), page = [];
        now.forEach(function (v, k) { if (!last.has(k) || !eq(last.get(k), v)) page.push(k, v); });
        last.forEach(function (_, k) { if (!now.has(k)) page.push(k, NONE); });
        last = now; pages.push(page); return pages.length - 1;
      },
      at: at,
      rest: function () { last = map = null; n = -1; },
    };
  }
  const BOOKS = [book(snapMap, same), book(snapMap, same), book(snapMap, same), book(arrayLens, function (a, b) { return a[0] === b[0] && a[1] === b[1]; })];
  const shut = function () { for (const b of BOOKS) b.rest(); };
  addEventListener("load", shut, { once: true });

  function appendAll(dst, src) {
    for (let i = 0; i < src.length; i += 8192) Array.prototype.push.apply(dst, src.slice(i, i + 8192));
  }

  // The frame lists are ordered by registration sequence instead (loop.js).
  const NOT_BUSES = { updaters: 1, always: 1 };

  /* THE PRISON'S SOLIDS ARE THE PRISON'S.

     The compound is built at the origin and HIDDEN in every other game
     (systems/state.js), but its colliders stayed solid there. Hundreds are
     boxes whose meshes were batched away or are not drawn at all (corridor
     walls, the outer fence's 158 m runs, the cell-block shells):
     tools/island-ghost-colliders.mjs counted 379 invisible walls from the
     prison in a disaster match, and the same boxes stand over Gang City's
     airport, which shares those coordinates (city/mode.js says as much
     about the city's own boxes). Every record a prison builder pushes is
     stamped _prison here, and every reader that already skips a `_city` box
     outside the city (physics.js collide/queries/sweeps/step tops, the nav
     grid, the camera, verbs, the gun game's cover scans) skips a `_prison`
     box while CBZ.prisonRoot is hidden. A gate, not a removal: the prison's
     own doors re-add their leaves every frame they are shut, so taking the
     records out of the list would not keep them out. */
  function stampOwn(arr, from, to) {
    if (!arr) return;
    // (built from a city page the list's own push had called it the city's too, and no wall stood in either)
    for (let i = from; i < to; i++) { const c = arr[i]; if (c && typeof c === "object") { c._prison = true; if (c._city) c._city = false; } }
  }

  /* EAGER UNLESS THE PAGE STARTS IN GANG CITY. config.js has already read the
     start mode (?mode=, a page's START_MODE, the menu's remembered game). A
     page that starts on the jail, the title or any other game builds each
     part right here, at its parse point, exactly as before laziness existed:
     the replay below is only ever used by a city-first page, which pays for
     the prison when an arrest (or the menu) first takes it there. */
  /* ..AND UNLESS IT STARTS ON THE ISLES. An Isles page built the whole jail
     at its parse point and held it, hidden, for the session: 92 inmates, 39
     guards and the compound's meshes, colliders and frame work, in a world
     30 km away that nobody on the islands can reach except through an
     arrest, which switches to the jail and builds it then (state.js setMode
     -> ensurePrison), exactly as a city-first page always has. */
  const LAZY_START = { city: 1, archipelago: 1, survival: 1, sharksim: 1 };
  const EAGER = !(CBZ.game && LAZY_START[CBZ.game.mode]) || /[?&]prison=eager\b/.test(location.search);
  CBZ.prisonLazy = !EAGER;
  CBZ.definePrison = function (name, fn) {
    if (EAGER) {
      const t0 = performance.now();
      const c0 = CBZ.colliders ? CBZ.colliders.length : 0, p0 = CBZ.platforms ? CBZ.platforms.length : 0;
      try { const it = fn(); if (it && it.next) while (!it.next().done); } catch (e) { report.errors.push(name + ": " + (e && e.message)); console.error("[prison] " + name, e); }
      stampOwn(CBZ.colliders, c0, CBZ.colliders ? CBZ.colliders.length : 0);
      stampOwn(CBZ.platforms, p0, CBZ.platforms ? CBZ.platforms.length : 0);
      report.builders.push({ name: String(name), ms: +(performance.now() - t0).toFixed(2) });
      built = true; report.built = true;
      return;
    }
    if (built) console.error("[prison] builder defined after the prison was built:", name);
    queue.push({
      name: String(name), fn: fn,
      seq: CBZ.frameSeqMark ? CBZ.frameSeqMark() : 0,
      page: BOOKS[0].add(CBZ), config: BOOKS[1].add(CBZ.CONFIG), game: BOOKS[2].add(CBZ.game), lens: BOOKS[3].add(CBZ),      // (which list of each book: as things stood here)
      rootKids: CBZ.prisonRoot ? CBZ.prisonRoot.children.length : 0,
      sceneKids: CBZ.scene ? CBZ.scene.children.length : 0,
      gained: null,
    });
  };

  // Keys the prison's own builders created or changed during this build, per
  // object: never replayed for the builders after them.
  const owned = new Map();
  function ownedOf(o) { let s = owned.get(o); if (!s) owned.set(o, (s = new Set())); return s; }

  // Show an object as it was at the snapshot. Pushes (obj, key, current,
  // kind) to `undo`; kind 1 = hidden, 0 = replaced, 2 = shown again.
  function travel(o, then, undo) {
    if (!o) return;
    const own = ownedOf(o);
    const keys = Object.getOwnPropertyNames(o);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (own.has(k)) continue;
      const cur = readOwn(o, k);
      // An ARRAY is a shared bus (whichever script touched it first created
      // it); the bus replay below owns those, they are never hidden.
      if (Array.isArray(cur)) continue;
      if (!then.has(k)) { try { delete o[k]; undo.push(o, k, cur, 1); } catch (e) { /* non-configurable: stays visible */ } }
      else {
        const was = then.get(k);
        if (!same(was, cur)) { undo.push(o, k, cur, 0); writeOwn(o, k, was); }
      }
    }
    then.forEach(function (was, k) {
      if (own.has(k) || Object.prototype.hasOwnProperty.call(o, k)) return;
      undo.push(o, k, undefined, 2);
      writeOwn(o, k, was);
    });
  }

  // How many items each bus array has gained from prison builders so far.
  const inserted = new Map();

  /* A builder may be a function* that yields between two of its pieces (a guard, a room). It goes on until SLICE is
     over; then the page is put back as it runs now, the picture gets its turn, and the next stretch sees the
     builder's parse point again. True: he is done. */
  const SLICE = 40;
  function runOne(q) {
    const objs = [CBZ, CBZ.CONFIG, CBZ.game];
    // ---- 1. keys as they were at the builder's parse point ----
    const undo = [];
    const as = [q.page, q.config, q.game], lens = BOOKS[3].at(q.lens);
    for (let j = 0; j < 3; j++) travel(objs[j], BOOKS[j].at(as[j]), undo);
    // ---- 2. buses: lift off everything added after that point ----
    const buses = [], bases = [], whose = [];           // (whose: the list itself; of what hangs in the scene its parent, for the merge gives him a new list and the old one, forty thousand boxes, hung on here)
    const addBus = function (arr, base, of) { if (buses.indexOf(arr) < 0) { buses.push(arr); bases.push(base); whose.push(of || arr); } };
    const names = Object.getOwnPropertyNames(CBZ);
    for (let i = 0; i < names.length; i++) {
      const k = names[i];
      if (NOT_BUSES[k]) continue;
      const arr = readOwn(CBZ, k);
      if (!Array.isArray(arr) || !Object.isExtensible(arr)) continue;   // a frozen list is nobody's bus
      if (q.fresh && q.fresh.has(arr)) continue;                        // (his own, made in a stretch before this one)
      const def = lens.get(k);
      addBus(arr, def && def[0] === arr ? def[1] : 0);
    }
    if (CBZ.prisonRoot) addBus(CBZ.prisonRoot.children, q.rootKids, CBZ.prisonRoot);
    if (CBZ.scene) addBus(CBZ.scene.children, q.sceneKids, CBZ.scene);
    const keep = [], lifted = [];
    for (let i = 0; i < buses.length; i++) {
      const arr = buses[i];
      const n = Math.min(arr.length, bases[i] + (inserted.get(whose[i]) || 0));
      keep.push(n);
      lifted.push(arr.length > n ? arr.splice(n) : null);
    }
    // ---- 3. frame work takes the parse-time registration sequence ----
    CBZ._frameSeqBase = q.seq;
    CBZ._frameSeqSub = q.sub || 0;
    const before = [snapMap(objs[0]), snapMap(objs[1]), snapMap(objs[2])];
    const t0 = performance.now();
    let done = true;
    try {
      if (!q.it) q.it = q.fn();
      if (q.it && q.it.next) do done = q.it.next().done; while (!done && performance.now() - t0 < SLICE);
    }
    catch (e) { done = true; report.errors.push(q.name + ": " + (e && e.message)); console.error("[prison] " + q.name + " threw while building", e); }
    const ms = performance.now() - t0;
    q.sub = done ? 0 : CBZ._frameSeqSub; if (done) q.it = null;
    CBZ._frameSeqBase = null;
    // ---- buses: the builder's items stay where parse time put them ----
    const gained = q.gained || new Map();
    if (done) q.fresh = null;
    else {
      if (!q.fresh) q.fresh = new Set();
      for (const k of Object.getOwnPropertyNames(CBZ)) { if (NOT_BUSES[k]) continue; const arr = readOwn(CBZ, k); if (Array.isArray(arr) && buses.indexOf(arr) < 0) q.fresh.add(arr); }
    }
    for (let i = 0; i < buses.length; i++) {
      const arr = buses[i], got = arr.length - keep[i];
      if (got > 0 && UP && whose[i] === arr) UP.lists.push([arr, arr.slice(keep[i])]);
      if (got > 0) { inserted.set(whose[i], (inserted.get(whose[i]) || 0) + got); gained.set(whose[i], (gained.get(whose[i]) || 0) + got); }
      if (got > 0 && (arr === CBZ.colliders || arr === CBZ.platforms)) stampOwn(arr, keep[i], arr.length);
      if (lifted[i] && lifted[i].length) appendAll(arr, lifted[i]);
    }
    q.gained = gained;
    // ---- keys: keep what the builder wrote, put the rest back ----
    const changed = objs.map(function (o, j) {
      const set = new Set();
      if (!o) return set;
      const b = before[j];
      const ks = Object.getOwnPropertyNames(o);
      for (let i = 0; i < ks.length; i++) if (!b.has(ks[i]) || !same(b.get(ks[i]), readOwn(o, ks[i]))) set.add(ks[i]);
      b.forEach(function (_, k) { if (!Object.prototype.hasOwnProperty.call(o, k)) set.add(k); });
      return set;
    });
    for (let i = undo.length - 4; i >= 0; i -= 4) {
      const o = undo[i], k = undo[i + 1], cur = undo[i + 2], kind = undo[i + 3];
      const j = objs.indexOf(o);
      if (changed[j].has(k)) {
        // The builder wrote a key that a LATER script (or the running game)
        // also wrote. At parse time that later write came second; it still
        // does. Named in the report so it can be checked by hand.
        report.conflicts.push(q.name + ": " + ["CBZ.", "CONFIG.", "game."][j] + k);
        changed[j].delete(k);
      }
      if (kind === 2) delete o[k];
      else writeOwn(o, k, cur);
    }
    for (let j = 0; j < 3; j++) if (objs[j]) changed[j].forEach(function (k) {
      if (UP && j === 0 && !UP.keys.has(k)) UP.keys.set(k, before[0].has(k) ? before[0].get(k) : GONE);
      ownedOf(objs[j]).add(k);
    });
    q.ms = (q.ms || 0) + ms; if (done) { report.builders.push({ name: q.name, ms: +q.ms.toFixed(2) }); q.ms = 0; }
    return done;
  }

  /* THE PAGE'S "load" EVENT, REPLAYED TOO. A builder that waits for `load`
     (world/clutter.js's seat anchors, when neither seat pipe exists yet) got
     that event after every script had parsed. Its listener is caught during
     the build and fired from here: at the real load event when the prison is
     built before it (this listener is registered ahead of every other script,
     so it fires first, as the builder's own did), or straight after the build
     when the page loaded long ago. */
  const loadQueue = [];
  let pageLoaded = document.readyState === "complete";
  function drainLoadQueue() {
    while (loadQueue.length) {
      const f = loadQueue.shift();
      try { if (typeof f === "function") f.call(window, new Event("load")); else if (f && f.handleEvent) f.handleEvent(new Event("load")); }
      catch (e) { report.errors.push("load listener: " + (e && e.message)); console.error("[prison] load listener", e); }
    }
  }
  if (!pageLoaded) addEventListener("load", function () { pageLoaded = true; drainLoadQueue(); }, { once: true });

  /* AND TAKEN DOWN AGAIN (CBZ.prisonDown), for a jail that stands in a country (frontier/
     jail.js): a phone cannot carry a jail nobody is in, 350 MB of it. Every builder's whole
     file is inside its function, so what it was dies with it: here is written down what it
     put where: the lists it grew, its frame work, its listeners, the registries that keep
     their own books (core/citystream.js streamBusHook) and the names on CBZ as they were
     before. Taken back, the page is one on which no jail was ever built, and the next time
     each builder runs as the first time. Whoever outside keeps something of the jail's
     (a bed list, a face he remembers) gives it up in CBZ.onPrisonDown(fn). */
  const GONE = {}, JAIL = { name: "jail" }, downHooks = [];
  let UP = null, filing = false;
  // (asked for inside a builder it is that jail's and goes with it: kept with the others, each one held a whole jail for good)
  CBZ.onPrisonDown = function (fn) { (filing && UP ? UP.downs : downHooks).push(fn); };
  CBZ.prisonFiling = function () { return filing && !!UP; };
  let going = null;                                  // (being taken down, a piece at a time; whoever wants it built first lets that end)
  CBZ.prisonDown = function () { if (!going && UP && !building) going = down(); return !!going; };
  CBZ.prisonDownStep = function () { if (!going) return true; if (going.next().done) { going = null; return true; } return false; };
  const down = function* () {
    const U = UP, R = CBZ.prisonRoot; UP = null; built = false; report.built = false; building = true;
    for (const f of downHooks.concat(U.downs)) { try { f(); } catch (e) { console.error("[prison] down", e); } }
    const work = new Set(U.work), rest = function (L) { let w = 0; for (let i = 0; i < L.length; i++) if (!work.has(L[i])) L[w++] = L[i]; L.length = w; };
    rest(CBZ.updaters); rest(CBZ.always);
    for (const l of U.listen) window.removeEventListener(l[0], l[1], l[2]);
    for (const h of U.hooks) { try { h[0].drop(h[1]); } catch (e) { console.error("[prison] down", e); } }
    yield;
    // whoever stands in there, came later or moved: he is the jail's if he hangs in it
    const tops = R.children.filter(function (o) { return !U.kids.has(o); }).concat(CBZ.scene.children.filter(function (o) { return U.scene.has(o); }));
    const inside = function (o) { for (let q = o; q; q = q.parent) if (q === R || U.scene.has(q)) return true; return false; };
    // the beds and chairs that took their place in the first picture, after the builders (world/cellblock.js flushFittings), and the minds of the men in there
    if (CBZ.propUnregister && CBZ.WORLD && CBZ.WORLD.wings) {
      const W = CBZ.WORLD.wings, own = function (b) { return b && b.x > W.x0 - 20 && b.x < W.x1 + 20 && b.z > W.z0 - 20 && b.z < W.z1 + 20; };
      CBZ.propUnregister((CBZ.propBeds || []).filter(own).concat((CBZ.propSeats || []).filter(own)));
    }
    if (CBZ.brain && CBZ.brain.unregister) for (const b of CBZ.brain.list().slice()) if (b.actor && b.actor.group && inside(b.actor.group)) CBZ.brain.unregister(b.actor);
    const L = CBZ.streamLists ? CBZ.streamLists().buses : [], seen = new Set(), lists = new Map();
    for (const e of U.lists) { let s = lists.get(e[0]); if (!s) lists.set(e[0], (s = new Set())); for (const x of e[1]) s.add(x); }
    const bodies = [];
    for (const arr of [CBZ.npcs, CBZ.guards]) for (const a of arr || []) if (a && a.group && inside(a.group)) bodies.push(a.group);
    const clean = function (arr) {
      if (!Array.isArray(arr) || seen.has(arr) || !Object.isExtensible(arr) || arr === R.children || arr === CBZ.scene.children) return; seen.add(arr);
      const s = lists.get(arr), out = [];
      for (let i = 0; i < arr.length; i++) { const x = arr[i], o = x && typeof x === "object" && (x.isObject3D ? x : x.group || x.mesh || x.ref); if (s && s.has(x) || x && x._prison === true || o && o.isObject3D && inside(o)) out.push(x); }
      if (!out.length) return;
      if (arr === CBZ.colliders && CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(out);
      else if (arr === CBZ.platforms && CBZ.platformRemoveMany) CBZ.platformRemoveMany(out);
      else if (arr === CBZ.losBlockers && CBZ.losRemoveMany) CBZ.losRemoveMany(out);
      else { const d = new Set(out); let w = 0; for (let i = 0; i < arr.length; i++) if (!d.has(arr[i])) arr[w++] = arr[i]; arr.length = w; }
    };
    const tired = CBZ.pacer ? CBZ.pacer() : function () { return false; };
    for (const k of Object.getOwnPropertyNames(CBZ)) { if (!NOT_BUSES[k]) clean(readOwn(CBZ, k)); if (tired()) { yield; tired(true); } }
    for (const arr of L.concat(Array.from(lists.keys()))) { clean(arr); if (tired()) { yield; tired(true); } }
    yield;
    U.keys.forEach(function (was, k) { if (was === GONE) delete CBZ[k]; else writeOwn(CBZ, k, was); });
    if (!U.mode && CBZ.modes) delete CBZ.modes.escape;
    owned.clear(); inserted.clear(); for (const q of queue) if (U.ran.has(q)) { q.fn = U.ran.get(q); q.gained = null; }
    if (CBZ.streamFreeTree) { const dead = new Set(), tex = new Set(); for (const o of bodies.concat(tops)) { CBZ.streamFreeTree(o, JAIL, dead, tex); yield; } }
    else for (const o of tops) if (o.parent) o.parent.remove(o);
    for (const k in R.userData) delete R.userData[k]; Object.assign(R.userData, U.notes); R._cbzHiddenBin = null;      // (what was written on it: merged, both passes of it, and the bin of its hidden walls, core/batch.js)
    if (CBZ.lookTex && CBZ.lookTex.sweep) { try { CBZ.lookTex.sweep(); } catch (e) {} }
    building = false; report.builders.length = 0;
  };

  // One-shot hooks for systems that sized themselves off the prison at load
  // (entities/ambientstate.js): run after the build, before anyone plays.
  const afterHooks = [];
  CBZ.afterPrisonBuilt = function (fn) {
    if (built) { try { fn(); } catch (e) { console.error("[prison] after-build hook", e); } return; }
    afterHooks.push(fn);
  };

  // A parse-point mark: how long an array was at THIS point of the page parse,
  // counting the prison items that were built here before laziness existed.
  // Readers that sized something off a bus at load use it to see that bus as
  // it was (entities/ambientstate.js's spawn scan).
  CBZ.prisonParseMark = function () {
    return { builders: queue.length, arrays: arrayLens(CBZ) };
  };
  CBZ.prisonMarkLength = function (mark, key) {
    const arr = CBZ[key];
    if (!Array.isArray(arr)) return 0;
    const def = mark.arrays.get(key);
    let n = def && def[0] === arr ? def[1] : 0;
    for (let b = 0; b < mark.builders && b < queue.length; b++) n += (queue[b].gained && queue[b].gained.get(arr)) || 0;
    return Math.min(arr.length, n);
  };

  CBZ.prisonBuilt = function () { return built; };
  // Would entering mode `id` build the prison now? (the boot card's question)
  CBZ.prisonNeededBy = function (id) {
    if (built) return false;
    if (id === "escape") return true;
    return id === "gungame" && !!(CBZ.gungameWorlds && CBZ.gungameWorlds().jail);
  };
  CBZ.prisonWanted = function () { return wanted && !built; };

  /* A JAIL THAT STANDS IN A COUNTRY (frontier/jail.js) has that country round it, not the
     field, the outer wall and the lot a kilometre off: those wait, and are raised if the jail
     game itself is ever played on this page. */
  const OUTSIDE = { "world/prisonoutside.js": 1 };
  const due = function (hosted) { return queue.filter(function (q) { return q.fn && !(hosted && OUTSIDE[q.name]); }); };
  CBZ.ensurePrison = function (hosted) {
    if (building && !going) return built;
    if (!CBZ.bootComplete) { wanted = true; return false; }
    const it = CBZ.prisonSteps(hosted); while (!it.next().done);
    return built;
  };
  // the same, a builder at a time (nothing else may run in between: config.js CBZ.loopHold)
  CBZ.prisonSteps = function* (hosted) {
    while (!CBZ.prisonDownStep()) yield;
    const todo = due(hosted);
    if (built && !todo.length || building) return;
    building = true;
    const hooks = CBZ.streamLists ? CBZ.streamLists().hooks : [], marks = hooks.map(function (h) { try { return h.mark(); } catch (e) { return null; } });
    if (hosted && !built) UP = { lists: [], downs: [], keys: new Map(), work: [], listen: [], hooks: [], ran: new Map(), mode: !!(CBZ.modes && CBZ.modes.escape), notes: Object.assign({}, CBZ.prisonRoot.userData), kids: new Set(CBZ.prisonRoot.children), scene: new Set(CBZ.scene.children) };
    else UP = null;                                   // (the jail game's own, or both on one page: it stays)
    const books = UP && CBZ.streamLists ? CBZ.streamLists().buses.map(function (a) { return [a, a.length]; }) : [];
    if (CBZ.bootStep) CBZ.bootStep("prison:build");
    const t0 = performance.now();
    const winAdd = window.addEventListener;
    const newU = [], newA = [];
    for (let i = 0; i < todo.length; i++) {
      const u0 = CBZ.updaters.length, a0 = CBZ.always.length;
      window.addEventListener = function (type, fn, opts) {
        if (type === "load") { loadQueue.push(fn); return; }
        if (UP) UP.listen.push([type, fn, opts]);
        return winAdd.call(this, type, fn, opts);
      };
      const texWas = CBZ._texOwner; if (UP) { CBZ._texOwner = JAIL; UP.ran.set(todo[i], todo[i].fn); }
      let done = true;
      filing = true;
      try { done = runOne(todo[i]); } finally { filing = false; window.addEventListener = winAdd; CBZ._texOwner = texWas; }
      if (!done) i--;
      else {
        todo[i].fn = null;
        const less = CBZ.prisonPack ? CBZ.prisonPack() : 0;            // (what he stood in there, joined: world/prisonkit.js)
        if (less) inserted.set(CBZ.prisonRoot, (inserted.get(CBZ.prisonRoot) || 0) - less);
      }
      // New frame work leaves the lists now (a frame may be iterating them)
      // and is slotted in by core/loop.js at the top of the next frame.
      appendAll(newU, CBZ.updaters.splice(u0)); appendAll(newA, CBZ.always.splice(a0));
      yield;
    }
    if (UP) {
      UP.work = newU.concat(newA);
      hooks.forEach(function (h, i) { if (marks[i] == null) return; try { const got = h.since(marks[i]); if (got && got.length) UP.hooks.push([h, got]); } catch (e) {} });
      for (const b of books) if (b[0].length > b[1]) UP.lists.push([b[0], b[0].slice(b[1])]);
      const was = UP.scene; UP.scene = new Set(CBZ.scene.children.filter(function (o) { return !was.has(o); }));
    }
    if (CBZ.frameListsAdd) CBZ.frameListsAdd(newU, newA);
    else { appendAll(CBZ.updaters, newU); appendAll(CBZ.always, newA); }
    built = true; building = false; wanted = false; shut();
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    if (CBZ.losGridDirty) CBZ.losGridDirty();
    if (pageLoaded) drainLoadQueue();
    for (let i = 0; i < afterHooks.length; i++) {
      try { afterHooks[i](); } catch (e) { report.errors.push("after-build: " + (e && e.message)); console.error("[prison] after-build hook", e); }
    }
    if (!UP) afterHooks.length = 0;                   // (asked again when it is built again)
    report.built = true;
    report.ms = +(performance.now() - t0).toFixed(1);
    if (report.conflicts.length) console.warn("[prison] replay conflicts (later script wins):", report.conflicts.join(", "));
  };

  CBZ.prisonBuildReport = function () {
    return { built: report.built, ms: report.ms, queued: queue.length, builders: report.builders.slice(), conflicts: report.conflicts.slice(), errors: report.errors.slice() };
  };
})();
