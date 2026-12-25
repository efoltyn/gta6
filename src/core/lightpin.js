/* ============================================================
   core/lightpin.js — LIGHT BUDGET + PINNED SHADER LIGHT COUNTS.

   Two coupled r128 facts, both measured 2026-08-03 (M1 Pro, seed 90210):

   1) NUM_POINT_LIGHTS / NUM_SPOT_LIGHTS are baked into every lit program's
      cache key. Any change in the visible light count → EVERY lit material
      variant recompiles, and each r128 program compile is a synchronous
      CPU↔GPU stall. Program cacheKeys recorded 6+ historical point counts;
      programs grew 197→390 in a minute of play; the compile sync was ~22s
      of a 40s city boot and ~5s of every 8s of early play.

   2) The count is also the PRICE: r128 #pragma-unrolls the light loop, so a
      57-light city shader is huge to compile (Metal), huge to run (every
      fragment iterates 57 point lights), and uploads 57-struct uniform
      arrays per program switch. Pinning the count HIGH (64) doubled the
      boot stall to ~34s — count must be pinned LOW, not just pinned.

   THE BUDGET: each frame, rank the game's in-scene point lights by distance
   to the camera and let only the nearest LIGHT_BUDGET_POINT of them reach
   the shader. Suppression uses light.layers (mask 0 → r128 projectObject
   skips the light) so game systems keep full ownership of .visible —
   day/night lamp toggles, interior switches and headlights all still work.
   Distant lamps keep their emissive/sprite glow; they just stop being real
   shader lights, which beyond ~half a block they visually never were.

   THE PIN: zero-intensity dummy lights top the count up to exactly the
   budget every frame, so NUM_*_LIGHTS is a compile-time CONSTANT for the
   whole session: each shader variant compiles once, ever, and the compile
   is cheap because the count is small.

   Registry: PointLight/SpotLight constructors are Proxy-wrapped (prototype
   chain intact) so the frame pass walks dozens of lights, not the 150k-
   object scene graph. Re-entry (a light detached and later re-added, or one
   born from .clone()/.copy(), which both bypass the constructor hook) is
   caught at Object3D.prototype.add instead of by a periodic full traverse —
   see THE RE-ENTRY SEAM below.

   Flags: LIGHT_COUNT_PIN (master, default on — ?cfg_LIGHT_COUNT_PIN=0
   restores the old thrashing behaviour), LIGHT_BUDGET_POINT (default 16),
   LIGHT_BUDGET_SPOT (default 8).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  // 8 nearest point lights + 4 nearest spotlights cover every visible lamp/headlight
  // within a full block while cutting unrolled per-fragment light ALU & uniform uploads 50%.
  const _defPoint = CBZ.isMobileDevice ? (CBZ.deviceClass === "phone" ? 4 : 6) : 8;
  const _defSpot = CBZ.isMobileDevice ? 3 : 4;
  if (CBZ.CONFIG.LIGHT_COUNT_PIN == null) CBZ.CONFIG.LIGHT_COUNT_PIN = true;
  if (CBZ.CONFIG.LIGHT_BUDGET_POINT == null) CBZ.CONFIG.LIGHT_BUDGET_POINT = _defPoint;
  if (CBZ.CONFIG.LIGHT_BUDGET_SPOT == null) CBZ.CONFIG.LIGHT_BUDGET_SPOT = _defSpot;

  const reg = { point: new Set(), spot: new Set() };
  const OrigPoint = THREE.PointLight, OrigSpot = THREE.SpotLight;
  function wrap(name, kind) {
    THREE[name] = new Proxy(THREE[name], {
      construct(target, args, newTarget) {
        const l = Reflect.construct(target, args, newTarget);
        reg[kind].add(l);
        return l;
      },
    });
  }
  wrap("PointLight", "point");
  wrap("SpotLight", "spot");

  /* ---- THE RE-ENTRY SEAM (2026-08-03) ------------------------------------
     The constructor hook sees a light once, at birth. Two things escape it:
     a light that is detached (pruned from the registry below the moment its
     .parent goes null) and later re-added, and a light that was never
     constructed through THREE.PointLight/SpotLight at all — .clone() calls
     `new this.constructor()`, and *.prototype.constructor still points at the
     ORIGINAL function the Proxy wraps, so clones and .copy(recursive) bypass
     the hook entirely.

     That is what the old `frame % 300` CBZ.scene.traverse() was for: a
     ~150k-object walk, forever, every five seconds, to find a few dozen
     lights. It is replaced by a hook on the ONE funnel every parent/child
     link in r128 goes through. Verified against the vendored r128 build:
       - `add(t){ if (arguments.length>1) { ...this.add(arguments[i])... }
         ... t.parent=this, this.children.push(t) ... }` — the variadic form
         recurses through `this.add`, i.e. through this wrapper.
       - `attach(t){ ... this.add(t) ... }` (r128; in r187 it does not, see below)
       - `copy(t, recursive){ ... this.add(n.clone()) ... }`
       - grep: nothing outside src/vendor touches `children.push(`, so no
         module builds a parent link behind Object3D's back.
     Cost: one call plus two property reads per .add(), against a walk of the
     whole graph in the steady state. Prototype patching is established
     practice in this directory (core/matrixskip.js patches
     updateMatrixWorld on the same prototype). Idempotent, marker-carrying,
     and it returns the original's return value (`this`) untouched. */
  const _proto = THREE.Object3D.prototype;
  if (!_proto.add._cbzLightPinWrapped) {
    const origAdd = _proto.add;
    const wrappedAdd = function (o) {
      const r = origAdd.apply(this, arguments);
      if (o && !o._cbzPinDummy) {
        if (o.isPointLight) reg.point.add(o);
        else if (o.isSpotLight) reg.spot.add(o);
      }
      return r;
    };
    for (const k in origAdd) if (k.endsWith("Wrapped")) wrappedAdd[k] = origAdd[k];
    wrappedAdd._cbzLightPinWrapped = true;
    _proto.add = wrappedAdd;
    // (r187's attach() hangs the child in itself, past add)
    const origAttach = _proto.attach;
    if (origAttach) _proto.attach = function (o) {
      const r = origAttach.apply(this, arguments);
      if (o && o.isPointLight) reg.point.add(o); else if (o && o.isSpotLight) reg.spot.add(o);
      return r;
    };
  }

  // a light reaches the shader only when its whole parent chain is visible
  // and it hangs off the live scene (r128 projectObject semantics). Our own
  // suppression channel is layers.mask, NOT .visible, so this reads the
  // game's intent even for lights we culled last frame. (`=== false`, as three
  // asks it: a room whose switch was never set to anything is drawn, and its
  // lamp was then one more than the pin knew of.)
  function wantsOn(l) {
    if (l.visible === false) return false;
    let o = l;
    while (o.parent) { o = o.parent; if (o.visible === false) return false; }
    return o === CBZ.scene;
  }

  // the real lamps that burn now, for the smoke they shine in (systems/smokebodies.js)
  const _real = [];
  CBZ.lightPinReal = function () { _real.length = 0; for (const k of ["point", "spot"]) reg[k].forEach(function (l) { if (!l._cbzPinDummy && l.intensity > 0.01 && wantsOn(l)) _real.push(l); }); return _real; };

  let pool = null; const dummies = { point: [], spot: [] };
  const _wp = new THREE.Vector3();
  const candidates = [];
  /* WHICH lamps get a budget slot is decided ONCE per frame, at always 97,
     and WHETHER a slot is a real light is decided at the render call.

     The rank is the old order-97 pass, unchanged: the nearest `budget` lights
     that want to be on at that moment, before core/viewscope.js (999.9) hides
     the groups behind the camera. Ranking at render time instead (after
     viewscope) handed the slots of hidden near lamps to lamps kilometres
     away, and a far lamp is not harmless: terrain is Lambert, lit per VERTEX,
     so one lamp by a plate vertex brightens a triangle hundreds of metres
     wide (the aerial horizon went pale, tools/speed.mjs look guard,
     2026-09-29). At render a ranked lamp is real only if it is still drawn;
     every other slot goes to a zero-intensity dummy, so the COUNT is pinned
     no matter what was hidden after 97 (the reason the pin moved into the
     render call). Before the first rank of a frame (the title loop, a
     compile or an updater-driven render that runs before 97) the render
     ranks for itself. */
  const ranked = { point: new Set(), spot: new Set() };
  let frameNo = 0, rankedFrame = -1;
  const _candPool = [];
  let _candUsed = 0;
  function _cmpCand(a, b) { return a.d - b.d; }
  function rankPass(kind, budget) {
    candidates.length = 0;
    _candUsed = 0;
    const cam = CBZ.camera;
    for (const l of reg[kind]) {
      if (!l.parent && !l._cbzPinDummy) { reg[kind].delete(l); continue; }
      if (l._cbzPinDummy || !wantsOn(l)) continue;
      l.getWorldPosition(_wp);
      // `userData.pinFirst` (the player's own torch) always makes the cut: a
      // third-person camera can stand farther from it than from a searchlight
      let rec = _candPool[_candUsed];
      if (!rec) _candPool[_candUsed] = rec = { d: 0, l: null };
      _candUsed++;
      rec.d = l.userData.pinFirst ? -1 : _wp.distanceToSquared(cam.position);
      rec.l = l;
      candidates.push(rec);
    }
    candidates.sort(_cmpCand);
    const set = ranked[kind];
    set.clear();
    for (let i = 0; i < candidates.length && i < budget; i++) set.add(candidates[i].l);
    for (let i = 0; i < _candUsed; i++) _candPool[i].l = null;
    candidates.length = 0;
  }
  const _bOut = [16, 8];
  function budgets() {
    _bOut[0] = Math.max(1, +CBZ.CONFIG.LIGHT_BUDGET_POINT || _defPoint);
    _bOut[1] = Math.max(1, +CBZ.CONFIG.LIGHT_BUDGET_SPOT || _defSpot);
    return _bOut;
  }
  function rankNow() {
    const b = budgets();
    rankPass("point", b[0]);
    rankPass("spot", b[1]);
    rankedFrame = frameNo;
  }
  function budgetPass(kind, Orig, budget) {
    const set = ranked[kind];
    let on = 0;
    for (const l of reg[kind]) {
      if (!l.parent && !l._cbzPinDummy) { reg[kind].delete(l); continue; }
      if (l._cbzPinDummy) continue;
      if (!wantsOn(l)) { l.layers.mask = 1; continue; }   // off lights: restore + skip
      if (set.has(l) && on < budget) { l.layers.mask = 1; on++; }
      else l.layers.mask = 0;                              // unranked: shader never sees it
    }
    const want = budget - on;                              // dummies to top up to the pin
    const list = dummies[kind];
    while (list.length < want) {
      const d = new Orig(0xffffff, 0, 0.001);              // pre-wrap ctor: not registered
      d._cbzPinDummy = true;                               // ...and the add seam skips it too
      d.name = "lightpin-dummy";
      d.matrixAutoUpdate = false;
      list.push(d); pool.add(d);
    }
    for (let i = 0; i < list.length; i++) list[i].visible = i < want;
    return on;
  }

  function ensurePool() {
    if (pool) return;
    pool = new THREE.Group();
    pool.name = "lightpin-pool";
    pool.position.y = -4000;          // out of every playfield; intensity 0 anyway
    CBZ.scene.add(pool);
    // ONE-TIME sync, not a periodic one. The only lights neither hook can
    // see are those already parented before this file ran (script order
    // puts it early, but that is a load-order fact, not a guarantee). From
    // here on every arrival comes through the add seam above, so this walk
    // never runs again.
    CBZ.scene.traverse(function (o) {
      if (o._cbzPinDummy) return;
      if (o.isPointLight) reg.point.add(o);
      else if (o.isSpotLight) reg.spot.add(o);
    });
  }
  /* CLUSTERED LIGHTING MAKES THE PIN UNNECESSARY (core/clusterlights.js,
     WebGPU): the light count is not in any program there, so every light
     reaches the shader and nothing recompiles. Undo our suppression once
     (a light culled before the switch keeps mask 0 otherwise) and stand down. */
  let unpinned = false;
  function clustered() {
    const C = CBZ.clusterLights;
    if (!C || !C.on) return false;
    if (!unpinned) {
      unpinned = true;
      for (const kind of ["point", "spot"]) for (const l of reg[kind]) if (!l._cbzPinDummy) l.layers.mask = 1;
      for (const kind of ["point", "spot"]) for (const d of dummies[kind]) d.visible = false;
    }
    return true;
  }
  function pinNow() {
    if (!CBZ.CONFIG.LIGHT_COUNT_PIN || !CBZ.scene || !CBZ.camera) return;
    if (clustered()) return;
    ensurePool();
    if (rankedFrame !== frameNo) rankNow();
    const b = budgets();
    budgetPass("point", OrigPoint, b[0]);
    budgetPass("spot", OrigSpot, b[1]);
  }
  CBZ.lightPinNow = pinNow;
  CBZ.lightPinApply = pinNow;   // core/fxwarm.js (city-load) calls this name before its out-of-frame compiles

  /* THE PIN RUNS INSIDE renderer.render / renderer.compile, NOT AS AN
     UPDATER (2026-09-28, tools/speed.mjs "new programs, why"). As an always
     runner at order 97 it was a promise about a moment that had already
     passed by the time anything drew:
       - core/fxwarm.js's play-start renderer.compile runs at always 1.2, on
         the first playing frame, BEFORE the first pin: it compiled every lit
         material for all 41 unbudgeted point lights, programs no frame ever
         used again (the first frame compiled 41-, 24- and 16-light copies).
       - core/viewscope.js (always 999.9) and farcull hide/show whole groups
         AFTER 97, taking their lights with them: the drive saw 9, 12, 13, 14,
         15 and 21 lights, each a fresh copy of every lit program in view,
         1-7 s per hitch.
       - city/cctv.js renders its feed from an UPDATER, before 97 ran at all.
     Pinning at the render call is the only place the count is actually
     read. Only the game scene is pinned (thumbnail/mugshot scenes are not
     ours). The pass walks a few dozen registered lights; cheap per render. */
  function hookRenderer() {
    const R = CBZ.renderer;
    if (!R || R._cbzLightPin) return;
    R._cbzLightPin = true;
    const r0 = R.render;
    R.render = function (scene) {
      if (scene && scene === CBZ.scene) pinNow();
      return r0.apply(this, arguments);
    };
    if (typeof R.compile === "function" && R.isWebGLRenderer) {   // (WebGPURenderer.compile is a getter)
      const c0 = R.compile;
      R.compile = function (scene) {
        if (scene && scene === CBZ.scene) pinNow();
        return c0.apply(this, arguments);
      };
    }
  }
  // first thing in every frame (and on the title loop), so the hook is in
  // place before fxwarm's play-start compile and any updater-driven render
  CBZ.onAlways(-100, function () { frameNo++; hookRenderer(); });
  if (CBZ.onUpdate) CBZ.onUpdate(-100, hookRenderer);
  // the frame's rank (see budgetPass): after the camera and the game's own
  // light toggles, before viewscope's per-frame hides
  CBZ.onAlways(97, function () {
    if (!CBZ.CONFIG.LIGHT_COUNT_PIN || !CBZ.scene || !CBZ.camera) return;
    if (clustered()) return;
    ensurePool();
    rankNow();
  });

  // probe seam: live/culled/pinned counts for gates and perf probes
  CBZ.lightPinAudit = function () {
    const audit = {};
    for (const kind of ["point", "spot"]) {
      let wants = 0, shaderOn = 0;
      for (const l of reg[kind]) { if (!l._cbzPinDummy && wantsOn(l)) { wants++; if (l.layers.mask) shaderOn++; } }
      audit[kind] = { wants, shaderOn, dummies: dummies[kind].filter((d) => d.visible).length };
    }
    return audit;
  };
})();
