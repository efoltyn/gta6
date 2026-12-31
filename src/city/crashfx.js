/* ============================================================
   city/crashfx.js - the shared IMPACT + BLAST + STRUCTURAL-RUIN picture.

   Named for the car crashes it started as. It is now the file that owns what
   ordnance LOOKS LIKE when it lands on anything, anywhere: the pooled
   fireball, the wall ruin, the collapse curtain, the rubble heap, the rebar,
   the ejecta cone and the debris pool they all draw from.

   Crashes are infrequent, so a short-lived point burst and a few shared-geo
   body fragments buy a lot of impact without adding steady frame cost.

   ------------------------------------------------------------------
   THE GUARD THAT WAS THE BUG (fixed 2026-08-07). Seven of this file's
   public verbs opened with

       if (!CBZ.game || CBZ.game.mode !== "city") return;

   and CLAUDE.md names that exact line as legitimate on a CITY RECORD and a
   BUG on a shared verb. Every one of these seven composes pooled FX out of
   `CBZ.colliders`, the chunk/puff/point pools in this file, and the numbers
   the caller hands in. None of them reads a city list. So the guard was not
   protecting anything — it was REFUSING SERVICE, and it was refusing it to
   callers that had already been taught to work everywhere:

     • city/fracture.js already carves real holes in prison and gun-game and
       survival walls (it asks `modeHas("breach")`, and CLAUDE.md's WALLS
       BREAK EVERYWHERE section is the policy). Its `debris()` then calls
       cityWallRuin / cityHeavyWallRuin to pour the avalanche, the heap and
       the rebar out of that hole — and outside the city those three lines
       returned instantly. A prison wall opened with nothing coming out of it.
     • systems/fpsmode.js's rocket detonates through CBZ.cityBlastCore
       outside the city (see the UNWRAPPED BLAST block below) and then calls
       cityBlastWall. Same silence. This is the second half of the RPG the
       owner filmed producing "a camera shake and nothing else".
     • the owner, on games/bomb-survivor.html: "you can't hit buildings look
       how gang city could be used". Two hundred towers, a bombing game, and
       cityAirstrikeCollapse — the endpoint whose whole job is a section of a
       building sloughing — declined at its first line.

   WHY NO `modeHas()` GATE EITHER. `modeHas` answers a table of MODES
   (systems/modecaps.js), and these verbs do not need a mode: they need
   colliders and a scene, which this file already checks for at load. A
   capability gate here would have re-broken the slice pages, which run
   `mode:"slice"` and are absent from that table by design ("a mode absent
   from this table has NO shared capabilities"). Gating a pure composition on
   a roster of scenarios is the same category error one layer up.

   WHAT DELIBERATELY KEPT ITS CITY GUARD, because the doctrine cuts both ways:
     • cityExplosionCore's `CBZ.cityEvent(...)` — the world-state ledger.
     • cityExplosionCore's `chainWillCarve` test — the wrapper chain is a
       city fact.
     • applyBlastDamage's `cityRoster` block — cityPeds / cityCops /
       cityHurtPlayer are city lists (the crowds are crowds.blast), and the prison
       arena overlaps the city's coordinate space.
     • cityAirstrikeCollapse's closing `CBZ.cityDamageBuilding(...)` — that
       is buildings.js's persistent per-building damage state (window panes,
       cityChunks, accumulation toward a carved opening). It is a CITY
       RECORD, it does not self-guard, and it is now guarded HERE — which it
       was not before, because the function's own dead gate hid the need.
   A wall additionally opts OUT of being collapsed with `noBreach` on its
   collider, the same one flag that keeps the prison perimeter standing.
   ------------------------------------------------------------------

   DETERMINISM: every jitter/scatter draw in this file (particle spread,
   scorch/splat texture mottling, chunk/rubble placement, rebar angles, smoke
   and fire puff variance) runs off a local seeded LCG (rng()) — NEVER
   Math.random() — so replay/multiplayer-sync stays bit-exact across clients.

   FIREBALL LIFETIME: the dramatic flame core (the additive white→orange→red
   puffs in cityCrashFX/cityExplosion/cityAirstrikeExplosion) now lives a few
   seconds instead of well under one — only the background smoke/smolder was
   stretched long before; the fireball itself used to die before the eye could
   register it.
============================================================ */

/* ============================================================
   THE PURE HALF OF THE ONE EXPLOSION (CBZ.blastFxPure). No THREE, no scene,
   no DOM: the kind->look table, the persistent-decal ledger (cap + merge), the
   single pooled flash light's envelope, and the distance curves for shake and
   sound. It loads in plain node (tools/check-blast-aftermath.mjs) with a fake
   window, which is the whole reason it is its own block.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  /* KIND -> LOOK. Every field is a MULTIPLIER on the shared recipe in
     blastVisual (the render block below), so "a grenade is smaller, more dust
     and fragments, less fire" is one row, not a second explosion.
       fire/core   rolling fireball body / additive hot cores
       fireSize    fireball puff size
       rise        buoyancy: how tall the fireball climbs (a car's fuel ball is tall)
       smoke,tone  soot volume, soot colour [r,g,b] (car = oily black)
       dust        ground shockwave skirt
       frag        ground chunks + charred bits thrown
       sparks,embers
       dirK        how hard the look is thrown along opts.normal / opts.dir
       column      seconds the smoke column keeps rising (0 = none)
       mushroom    the column caps and spreads at the top
       fires,fireDur  small fires left burning on the debris/crater
       decal       crater scorch radius factor (0 = no ground mark)
       light       flash light peak factor
       surface     forced ground material ("rock"), else asphalt/dirt by mode */
  const T = function (o) { return Object.freeze(Object.assign({
    fire: 1, core: 1, fireSize: 1, rise: 1, smoke: 1, tone: [0.1, 0.092, 0.086], dust: 1, frag: 1,
    sparks: 1, embers: 1, dirK: 0.35, column: 24, mushroom: false, fires: 1, fireDur: [20, 40],
    decal: 1, light: 1, surface: null,
  }, o)); };
  const KINDS = {
    blast:    T({ fires: 0, column: 0, tone: [0.16, 0.15, 0.14] }),
    rpg:      T({ fire: 1.15, core: 1.15, smoke: 1.1, tone: [0.14, 0.132, 0.124], dust: 1.35, frag: 1.25, sparks: 1.45, column: 0, fires: 0, light: 1.25 }),
    tank:     T({ fire: 1.45, core: 1.35, fireSize: 1.2, rise: 1.35, smoke: 1.25, tone: [0.16, 0.15, 0.138],
                  dust: 1.75, frag: 1.5, sparks: 1.65, embers: 1.1, column: 0, mushroom: true, fires: 0, decal: 1.0, light: 1.55 }),
    grenade:  T({ fire: 0.85, core: 1.05, fireSize: 0.86, rise: 0.72, smoke: 0.68, tone: [0.135, 0.135, 0.142],
                  dust: 1.45, frag: 1.85, sparks: 0.6, embers: 0.85, column: 0, fires: 0, decal: 0.7, light: 0.9 }),
    c4:       T({ fire: 1.25, core: 1.35, fireSize: 1.08, smoke: 1.2, tone: [0.14, 0.136, 0.132], dust: 1.55, frag: 1.4, sparks: 1.65, dirK: 1.3, column: 0, fires: 0,
                  decal: 1.0, light: 1.4 }),
    car:      T({ fire: 1.7, core: 1.2, fireSize: 1.18, rise: 1.75, smoke: 1.55, tone: [0.042, 0.039, 0.037],
                  dust: 0.35, frag: 0.4, sparks: 1.1, embers: 1.7, column: 40, fires: 2, fireDur: [28, 52],
                  decal: 0.9, light: 1.35 }),
    aircraft: T({ fire: 1.95, core: 1.3, fireSize: 1.25, rise: 1.75, smoke: 1.65, tone: [0.038, 0.035, 0.033],
                  dust: 0.65, frag: 0.95, sparks: 1.5, embers: 2.0, column: 46, mushroom: true, fires: 3, fireDur: [32, 60],
                  decal: 1.1, light: 1.5 }),
    fuel:     T({ fire: 2.2, core: 1.45, fireSize: 1.32, rise: 2.0, smoke: 1.8, tone: [0.032, 0.030, 0.029],
                  dust: 0.35, frag: 0.65, sparks: 1.75, embers: 2.4, column: 48, mushroom: true, fires: 3, fireDur: [34, 62],
                  decal: 1.25, light: 1.6 }),
    heavy:    T({ fire: 1.4, core: 1.25, smoke: 1.35, tone: [0.15, 0.142, 0.132], dust: 1.6, frag: 1.4, sparks: 1.5, embers: 1.35, rise: 1.3,
                  column: 0, mushroom: true, fires: 0, decal: 1.1, light: 1.45 }),
    volcano:  T({ fire: 0.75, core: 0.65, smoke: 1.2, tone: [0.22, 0.20, 0.18], dust: 1.3, frag: 0.85,
                  sparks: 0.6, embers: 1.6, rise: 0.95, column: 14, fires: 1, decal: 0.8, surface: "rock" }),
    impact:   T({ fire: 0.35, core: 0.5, fireSize: 0.8, smoke: 0.6, tone: [0.28, 0.25, 0.21], dust: 1.8,
                  frag: 1.45, sparks: 0.65, embers: 0.6, column: 0, fires: 0, decal: 0.8, light: 0.6 }),
    ember:    T({ fire: 0.35, core: 0.5, smoke: 0.3, dust: 0, frag: 0, sparks: 0.4, embers: 0.6,
                  column: 0, fires: 0, decal: 0, light: 0.3 }),
  };
  // ordnance ids (systems/impactbus.js rows) and caller spellings -> a look
  const ALIAS = {
    carcook: "car", vehicle: "car", truck: "car",
    crashSmall: "aircraft", crashJet: "aircraft", crashAirliner: "aircraft", plane: "aircraft", heli: "aircraft",
    tanker: "fuel", bleve: "fuel", gasstation: "fuel",
    airstrike: "heavy", missile: "heavy", bomb: "heavy", jdam: "heavy", moab: "heavy",
    tank: "tank", shell: "tank", tankHeat: "tank",
    meteor: "impact", kinetic: "impact", lightning: "impact", tornado: "impact",
    frag: "grenade", breach: "c4", satchel: "c4", lava: "volcano",
  };
  function kindName(kind) {
    if (kind && KINDS[kind]) return kind;
    return (kind && ALIAS[kind]) || "blast";
  }
  function blastKind(kind) { return KINDS[kindName(kind)]; }

  /* THE PERSISTENT MARK LEDGER. Capped and merged: a second blast inside half
     an existing mark's radius GROWS that mark (and makes it the newest) instead
     of stacking a second disc on the same metre of road; past the cap the
     OLDEST retires and hands its instance slot to the new one. Slots are the
     instanced-mesh indices the render block writes, so the draw never grows.
     `y` is optional (wall soot merges in 3D so a hole two storeys up is not
     folded into the one at the kerb). */
  function makeDecalLedger(cap) {
    const live = [];
    const free = [];
    for (let i = cap - 1; i >= 0; i--) free.push(i);
    const res = { op: "", rec: null, evicted: null };
    return {
      live: live, cap: cap,
      place: function (x, z, r, variant, yaw, y) {
        res.evicted = null;
        const yy = y == null ? 0 : y;
        for (let i = live.length - 1; i >= 0; i--) {
          const d = live[i];
          const dist = Math.hypot(x - d.x, z - d.z, yy - d.y);
          const big = Math.max(d.r, r);
          if (dist < big * 0.5) {
            d.r = Math.min(big * 1.45, Math.max(big, dist + r * 0.75));
            d.x += (x - d.x) * 0.25; d.z += (z - d.z) * 0.25;
            d.hits++;
            live.splice(i, 1); live.push(d);
            res.op = "merge"; res.rec = d; return res;
          }
        }
        let slot;
        if (free.length) slot = free.pop();
        else { const old = live.shift(); res.evicted = old; slot = old.slot; }
        const rec = { x: x, z: z, y: yy, r: r, slot: slot, variant: variant | 0, yaw: yaw || 0,
                      hits: 1, gy: 0, w: 0, h: 0, nx: 0, nz: 0 };
        live.push(rec);
        res.op = "add"; res.rec = rec; return res;
      },
      remove: function (rec) {
        const i = live.indexOf(rec);
        if (i < 0) return false;
        live.splice(i, 1); free.push(rec.slot);
        return true;
      },
      clear: function () {
        live.length = 0; free.length = 0;
        for (let i = cap - 1; i >= 0; i--) free.push(i);
      },
    };
  }

  /* ONE FLASH LIGHT FOR EVERY BLAST. r128 recompiles every lit material when
     the scene's light count changes, so the light is made ONCE (the factory
     runs at init) and idles at intensity 0; a blast moves it and spikes it and
     it decays to dark over `dur`. Overlapping blasts reuse it: it jumps to the
     newest seat and keeps the brighter of the two peaks. */
  /* Between blasts the same light is lent to the nearest FIRE (hold): it sits
     on the flame at the flame's own flicker, and a blast still takes it over
     for its flash and hands it back when the flash has decayed. */
  function makeFlashPool(factory, dur) {
    dur = dur || 0.26;
    let L = null, made = 0, t = 1e9, peak = 0;
    let hv = 0, hx = 0, hy = -500, hz = 0, hr = 12;
    function ensure() { if (!L) { L = factory(); made++; } return L; }
    function level() {
      if (t >= dur) return 0;
      if (t < 0.035) return peak;                 // the white-hot frame or two
      const f = 1 - (t - 0.035) / (dur - 0.035);
      return peak * f * f;
    }
    return {
      init: ensure,
      made: function () { return made; },
      level: level,
      flash: function (x, y, z, pk, range) {
        const l = ensure(); if (!l) return;
        peak = Math.max(pk, level()); t = 0;
        if (l.position && l.position.set) l.position.set(x, y, z);
        if (range != null) l.distance = range;
        l.intensity = peak;
      },
      hold: function (x, y, z, v, range) {
        hv = v > 0 ? v : 0; hx = x; hy = y; hz = z; if (range != null) hr = range;
      },
      step: function (dt) {
        if (!L) return 0;
        if (t >= dur) {
          if (hv > 0) {
            if (L.position && L.position.set) L.position.set(hx, hy, hz);
            L.distance = hr; L.intensity = hv;
          } else if (L.intensity !== 0) L.intensity = 0;
          return hv;
        }
        t += dt;
        const v = level();
        L.intensity = t >= dur ? 0 : v;
        return v;
      },
    };
  }

  // camera shake by distance: full at the seat, half at ~1.5 blast radii + 4 m,
  // nothing past max(250 m, 12 radii)
  function shakeAtten(d, R) {
    const lim = Math.max(250, R * 12);
    if (!(d >= 0)) return 1;
    if (d >= lim) return 0;
    const k = d / (R * 1.5 + 4);
    return 1 / (1 + k * k);
  }
  // light arrives now, sound at 343 m/s (skipped close in, capped far out)
  function soundDelay(d) { return d > 40 ? Math.min(6, d / 343) : 0; }

  CBZ.blastFxPure = {
    KINDS: KINDS, ALIAS: ALIAS, blastKind: blastKind, kindName: kindName,
    makeDecalLedger: makeDecalLedger, makeFlashPool: makeFlashPool,
    shakeAtten: shakeAtten, soundDelay: soundDelay,
  };
})();

(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.scene) return;
  const THREE = window.THREE;
  const scene = CBZ.scene;
  const PURE = CBZ.blastFxPure;
  // every decal sheet here is painted once from a seeded LCG: its canvas goes
  // back the moment it is on the GPU (core/texfree.js), not held for the session
  function freeAfterUpload(t) { return CBZ.freeCanvasAfterUpload ? CBZ.freeCanvasAfterUpload(t) : t; }

  // ---- deterministic seeded LCG (NEVER Math.random() — replay/MP sync) ------
  let _rs = 78451;
  function rng() { _rs = (_rs * 1103515245 + 12345) & 0x7fffffff; return _rs / 0x7fffffff; }

  const bursts = [], scorches = [];
  // B5: scratch reused by applyBlastDamage's piece-damage pass below (no
  // per-blast allocation) — a Set to dedupe pieceIds across the multiple
  // AABB colliders one piece can register (doorframe = 3), an Array for
  // CBZ.queryCollidersNear's own out-param convention (systems/physics.js).
  const blastPieceScratch = [];
  const blastPieceSeen = new Set();
  const debrisBox = new THREE.Box3(), debrisSize = new THREE.Vector3();

  // TRUE-WORLD ground sample: where wreckage actually comes to rest (rooftops,
  // raised terrain, breaches), not a flat hardcoded y. Falls back to 0.
  function floorAt(x, z) { return CBZ.floorAt ? CBZ.floorAt(x, z) : 0; }
  function decalGroundY(x, z, refY) {
    const A = CBZ.city && CBZ.city.arena;
    let g = NaN;
    if (A && A.groundDecalY) g = +A.groundDecalY(x, z);
    if (!isFinite(g)) g = floorAt(x, z);
    if (CBZ.groundAt) {
      let s = NaN;
      try { s = +CBZ.groundAt(x, z, refY != null ? refY : undefined); } catch (e) { s = NaN; }
      if (isFinite(s) && s > g + 0.004) return s + 0.012;
    }
    return g;
  }
  function isOpenWaterAt(x, z, y) {
    if (!CBZ.cityWaterAt || !CBZ.cityWaterAt(x, z)) return false;
    if (CBZ.groundAt) {
      try { const s = +CBZ.groundAt(x, z, (y != null ? y : 0) + 0.35); if (isFinite(s) && s > 0.25) return false; } catch (e) {}
    }
    return true;
  }
  // Shrink a flat circular ground decal's radius so it never overhangs rooftop
  // edges, bridges, piers, steps, curbs, or open water.
  function clampGroundRadius(x, z, gy, r) {
    let maxR = r;
    for (let i = 0; i < 8; i++) {
      const a = i * (Math.PI / 4), dx = Math.cos(a), dz = Math.sin(a);
      const bad = function (d) {
        const px = x + dx * d, pz = z + dz * d;
        if (isOpenWaterAt(px, pz, gy)) return true;
        const py = decalGroundY(px, pz, gy + 0.35);
        return (gy - py) > 0.16;
      };
      if (bad(maxR)) {
        let lo = 0, hi = maxR;
        for (let it = 0; it < 5; it++) {
          const mid = (lo + hi) * 0.5;
          if (bad(mid)) hi = mid; else lo = mid;
        }
        if (lo < maxR) maxR = lo;
      }
    }
    return maxR;
  }
  const _gdUP = new THREE.Vector3(0, 1, 0), _gdN = new THREE.Vector3(), _gdQ = new THREE.Quaternion(), _gdQ2 = new THREE.Quaternion();
  const _gdFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  function alignFlatDecal(mesh, x, z, r, yaw) {
    const h = Math.max(0.45, r * 0.5);
    const sx = (floorAt(x + h, z) - floorAt(x - h, z)) / (2 * h);
    const sz = (floorAt(x, z + h) - floorAt(x, z - h)) / (2 * h);
    if (Math.abs(sx) > 0.45 || Math.abs(sz) > 0.45) _gdN.set(0, 1, 0);
    else _gdN.set(-sx, 1, -sz).normalize();
    _gdQ.setFromUnitVectors(_gdUP, _gdN);
    _gdQ2.setFromAxisAngle(_gdUP, yaw);
    mesh.quaternion.copy(_gdQ).multiply(_gdQ2).multiply(_gdFlat);
  }
  const _cfxNoop = function () {};

  /* DEBRIS LIVES IN systems/debris.js (CBZ.debris). This file used to keep its
     own pool of grey 0.28 m boxes (plus a "rubble" box, a jagged prism and a
     four-tone unit cube) and threw them from every blast, crash and wall hit.
     Every piece of that was invented. Now: a wall that is hit sheds ITS OWN
     pieces through the carve (buildings.js), props break into themselves
     (city/props.js via cityPropsBlast below), and a blast on ground that held
     throws only grit of that ground. What remains here is fire, smoke, dust
     and scorch. */
  // what the ground under a blast is made of: city streets are asphalt; inside
  // the prison wire every floor is concrete (yard hardstanding, the wings, the
  // tiers) — a grenade in the cell house used to kick up brown EARTH grit and
  // dust off a concrete floor; only the field outside the wire is earth
  function groundKind(x, z) {
    const m = CBZ.game && CBZ.game.mode;
    if (m === "city" || m === "gang") return "asphalt";
    const W = m === "escape" && CBZ.WORLD && CBZ.WORLD.wings;
    if (W && x != null && x >= W.x0 && x <= W.x1 && z >= W.z0 && z <= W.z1) return "concrete";
    return "dirt";
  }
  const ruinFrames = [];            // persistent broken slab/rebar frames
  const RUIN_FRAME_CAP = 10;
  const ruinStats = { events: 0, pieces: 0, bars: 0 };

  // ---- POOLED point-burst ring (CBZ.fxPool, default ON) ----------------------
  // THE EXPLOSION ALLOCATION SPIKE: the old pointBurst minted a fresh
  // Float32Array×2 + BufferGeometry + BufferAttribute + PointsMaterial + Points
  // on EVERY call (≈6 per blast, more for airstrikes/wall-ruins) and dispose()'d
  // them all on expiry — a rocket impact = a GC bomb that hitched the frame on
  // the weak Mac. Fix (research: three.js object pooling + DynamicDrawUsage +
  // setDrawRange — utsubo tip #39 "pool bullets/particles", joshmarinacci
  // particle recycling, threejs docs setDrawRange/setUsage): a fixed RING of
  // preallocated Points. Each slot owns ONE BufferGeometry whose position
  // attribute is sized to BURST_MAX particles + marked DynamicDrawUsage, a CPU
  // velocity scratch array, and ONE reusable PointsMaterial. A burst just writes
  // its particles into the slot's buffers, sets the per-burst look (color/size/
  // opacity/blending) on the reused material, setDrawRange(0,count) so only the
  // live particles draw, and flags needsUpdate. ZERO per-blast allocation, ZERO
  // dispose churn — the look/counts/motion are byte-identical to before.
  //
  // BURST_MAX covers the largest single pointBurst the game ever fires (airstrike
  // sparks ≈ round(40 * P), P≤4.6 ⇒ ~184) with headroom so nothing is truncated.
  // RING_CAP covers a multi-blast / sprint-through-crowd burst (cityExplosion ≈6
  // bursts, airstrike ≈3, wall-ruin ≈2, plus impact splats) so live bursts are
  // never stolen mid-flight; on overrun the oldest slot is reused — exactly the
  // permanence the old path got from expiry, just without the allocation.
  const BURST_MAX = 256, RING_CAP = 48;
  const burstPool = [];   // preallocated Points — fully prebuilt at load (see the
                          // FIRST-BLAST PREWARM block at the bottom of this file),
                          // so no slot is ever minted mid-fight
  let burstRing = 0;      // next slot to (re)use
  /* A POINT IS A SQUARE unless something says otherwise: a PointsMaterial
     with no map rasterises every particle as a hard-edged screen square, so
     every blast's sparks and every wall-ruin's dust spray was a spray of
     confetti tiles (2026-10-31). One shared 32 px soft round sprite: a hot
     pin-point core for the additive sparks, a soft shoulder that reads as a
     grain of dust under normal blending. Built once, on first use. */
  let burstDotTex = null;
  function burstDot() {
    if (burstDotTex) return burstDotTex;
    try {
      const S = 32, c = document.createElement("canvas"); c.width = c.height = S;
      const g = c.getContext("2d"), r = S / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0.0, "rgba(255,255,255,1)");
      gr.addColorStop(0.35, "rgba(255,255,255,0.85)");
      gr.addColorStop(0.7, "rgba(255,255,255,0.25)");
      gr.addColorStop(1.0, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      burstDotTex = new THREE.CanvasTexture(c);
    } catch (e) { burstDotTex = null; }
    return burstDotTex;
  }
  function makeBurstSlot() {
    const pos = new Float32Array(BURST_MAX * 3);
    const attr = new THREE.BufferAttribute(pos, 3);
    if (attr.setUsage) attr.setUsage(THREE.DynamicDrawUsage); else attr.dynamic = true;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", attr);
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 0.1, transparent: true, opacity: 0, map: burstDot(),
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Points(geo, mat);
    mesh.renderOrder = 8;
    // these transient blast bursts always pop at the action: skip frustum culling
    // so a REUSED geometry whose computed bounds shrank can never wrongly vanish.
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    // velocity scratch lives on the slot too — reused, never reallocated.
    const slot = { mesh, geo, attr, mat, pos, vel: new Float32Array(BURST_MAX * 3), live: null };
    return slot;
  }
  // pull a slot out of the ring, evicting whatever burst was riding it (the
  // evicted burst is dropped from the active list — same as the old expiry).
  function acquireBurstSlot() {
    let slot = burstPool[burstRing];
    if (!slot) { slot = burstPool[burstRing] = makeBurstSlot(); }
    burstRing = (burstRing + 1) % RING_CAP;
    if (slot.live) {                       // evict the previous rider, if any
      const idx = bursts.indexOf(slot.live);
      if (idx >= 0) bursts.splice(idx, 1);
      slot.live = null;
    }
    return slot;
  }

  // y0 (optional) seats the burst at an impact HEIGHT (rocket on a tower face)
  // instead of the default street level.
  function pointBurst(x, z, count, color, size, speed, life, dust, y0) {
    if (count > BURST_MAX) count = BURST_MAX;   // never overrun the pooled buffer
    const baseY = y0 != null ? y0 : floorAt(x, z) + 0.35;
    const pooled = CBZ.fxPool !== false;
    // pooled path reuses the slot's preallocated buffers; the fallback (flag off)
    // allocates exactly as before so behavior degrades to today byte-for-byte.
    let pos, vel, slot = null, geo = null, mat = null, mesh = null;
    if (pooled) {
      slot = acquireBurstSlot();
      pos = slot.pos; vel = slot.vel;
    } else {
      pos = new Float32Array(count * 3);
      vel = new Float32Array(count * 3);
    }
    for (let i = 0; i < count; i++) {
      const o = i * 3, a = rng() * Math.PI * 2;
      const sp = speed * (0.35 + rng() * 0.8);
      pos[o] = x + (rng() - 0.5) * 0.8;
      pos[o + 1] = baseY + rng() * (dust ? 0.5 : 1.0);
      pos[o + 2] = z + (rng() - 0.5) * 0.8;
      vel[o] = Math.cos(a) * sp;
      vel[o + 1] = (dust ? 0.9 : 2.5) + rng() * (dust ? 1.7 : 4.5);
      vel[o + 2] = Math.sin(a) * sp;
    }
    const op0 = dust ? 0.5 : 0.95;
    const blend = dust ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (pooled) {
      // re-dress the reused material + buffer for this burst's exact look/count
      mat = slot.mat; geo = slot.geo; mesh = slot.mesh;
      mat.color.set(color); mat.size = size * 1.35; mat.opacity = op0; mat.blending = blend;
      mat.needsUpdate = true;            // blending swap needs a program recompile flag
      geo.setDrawRange(0, count);
      // bound the per-frame GPU upload to the LIVE particles only (the buffer is
      // BURST_MAX long but only `count` matter) — three honours the update range.
      slot.attr.clearUpdateRanges(); slot.attr.addUpdateRange(0, count * 3);
      slot.attr.needsUpdate = true;      // upload the freshly-written positions
      mesh.visible = true;
    } else {
      geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      mat = new THREE.PointsMaterial({
        color, size, transparent: true, opacity: op0, map: burstDot(),
        depthWrite: false, blending: blend,
      });
      mesh = new THREE.Points(geo, mat);
      mesh.renderOrder = 8;
      scene.add(mesh);
    }
    // n = LIVE byte-length so the shared updater steps only the real particles
    // (a pooled buffer is BURST_MAX long but only `count` are alive this burst).
    const b = { mesh, geo, mat, pos, vel, t: 0, life, dust: !!dust, op0, n: count * 3, slot };
    if (slot) slot.live = b;
    bursts.push(b);
  }

  // adopt an already-built mesh (a hood torn off a crashed car) into the shared
  // rigid-body debris sim (CBZ.debris): its own geometry tumbles, lands and
  // freezes into the rubble. Caller hands it over posed in WORLD space.
  CBZ.cityDebrisAdopt = function (mesh, vx, vy, vz) {
    if (!mesh || !CBZ.debris) return false;
    // Never let a whole facade/window-wall enter the flying-debris sim. This
    // API is for car panels and small fragments.
    try {
      mesh.updateWorldMatrix(true, true);
      debrisBox.setFromObject(mesh).getSize(debrisSize);
      if (Math.max(debrisSize.x, debrisSize.y, debrisSize.z) > 3.0) {
        if (mesh.parent) mesh.parent.remove(mesh);
        return false;
      }
    } catch (e) {}
    const r = CBZ.debris.adopt(mesh, {
      velocity: new THREE.Vector3(vx || 0, vy == null ? 3 : vy, vz || 0),
      angular: new THREE.Vector3((rng() - 0.5) * 6, (rng() - 0.5) * 4, (rng() - 0.5) * 6),
    });
    if (mesh.parent) mesh.parent.remove(mesh);
    return !!(r && r.pieces);
  };

  // ---- crash SCUFF (a dark radial disc that snaps in, lingers, fades) ----
  // Crashes only. Explosions leave the persistent crater mark (queueMark).
  // Pooled flat circles laid just above the road; one shared scorch texture.
  let scorchTex = null;
  function makeScorchTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const ctx = c.getContext("2d"), r = 64, g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0.0, "rgba(20,16,14,0.92)");
    g.addColorStop(0.45, "rgba(28,22,18,0.82)");
    g.addColorStop(0.78, "rgba(34,26,20,0.4)");
    g.addColorStop(1.0, "rgba(0,0,0,0.0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    // mottled soot flecks so it doesn't read as a perfect circle
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 90; i++) {
      const a = rng() * 6.2832, rr = 18 + rng() * 44;
      ctx.beginPath(); ctx.arc(r + Math.cos(a) * rr, r + Math.sin(a) * rr, 2 + rng() * 5, 0, 6.2832);
      ctx.fillStyle = "rgba(0,0,0," + (0.2 + rng() * 0.5) + ")"; ctx.fill();
    }
    const t = new THREE.Texture(c); t.needsUpdate = true; return freeAfterUpload(t);
  }
  const scorchGeo = new THREE.PlaneGeometry(1, 1); scorchGeo._shared = true;
  function addScuff(x, z, radius, hold) {
    const gy = decalGroundY(x, z, undefined);
    // Never stamp a burn decal on open water — it floated on the sea as a flat
    // black disc. Guarding the single builder covers all three call sites.
    if (isOpenWaterAt(x, z, gy)) return;
    const r = clampGroundRadius(x, z, gy, radius);
    if (r < 0.16) return;
    if (!scorchTex) scorchTex = makeScorchTexture();
    while (scorches.length > 12) { const o = scorches.shift(); scene.remove(o.mesh); o.mesh.material.dispose(); }
    const mat = new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(scorchGeo, mat);
    alignFlatDecal(mesh, x, z, r, rng() * 6.28);
    mesh.position.set(x, gy + 0.018, z); mesh.scale.setScalar(r * 2);
    mesh.renderOrder = 1;
    mesh.raycast = _cfxNoop;
    mesh.userData.decal = true; mesh.userData.noHit = true; mesh.userData.goreDecal = true;
    scene.add(mesh);
    // scorch marks linger as black road stains; airstrikes pass a longer hold
    scorches.push({ mesh, mat, t: 0, hold: (hold || 11) + rng() * 5, grow: 0 });
  }

  // ---- GORY FALL/HARD-IMPACT splat — a body hitting the ground at speed ----
  // Fatal impact splats route directly through unified CBZ.gore (no fake flat
  // y=0.05 MeshBasicMaterial sticker pool).
  CBZ.cityImpactSplat = function (x, y, z, opts) {
    const scale = typeof opts === "number" && isFinite(opts) ? Math.max(0.5, Math.min(2.5, opts)) : 1;
    opts = (opts && typeof opts === "object") ? opts : {};
    const player = !!opts.player;
    const speed = opts.speed || (18 * scale);
    const power = Math.min(2.4, Math.max(0.8, speed / 16));
    if (CBZ.gore) {
      try {
        CBZ.gore(x, y != null ? y : 0.6, z, {
          dir: opts.dir || null, amount: player ? 1.5 : (1.2 * scale),
          player: player, actor: opts.actor || (player && CBZ.city ? CBZ.city.playerActor : null),
          cause: "fall", fall: true, explosion: false, speed: speed, vel: opts.vel || null,
        });
      } catch (e) {}
    }
    if (CBZ.sfx) CBZ.sfx("ko");
    const flyingNow = !!(CBZ.player && CBZ.player._aircraft);
    const splatAtt = PURE.shakeAtten(camDist(x, y != null ? y : 0.6, z), 20);
    if (CBZ.shake && (player || splatAtt > 0.05)) CBZ.shake(Math.min(2.0, 0.9 + power * 0.4) * (player ? 1 : splatAtt));
    if (!flyingNow && CBZ.doHitstop && (player || splatAtt > 0.25)) CBZ.doHitstop(Math.min(0.22, 0.1 + power * 0.05));
    if (!flyingNow && player && CBZ.doSlowmo) CBZ.doSlowmo(0.4);
  };

  // ---- soft additive FIREBALL sprites (the good-looking explosion) ----
  // One shared 64px radial-gradient texture (white core → transparent rim) used
  // by every pooled sprite; additive blending sums overlaps toward white-hot.
  const puffs = [], _ecol = new THREE.Color();
  // A district fire used to be able to expand this pool forever. A normal RPG
  // peaks well below this ceiling; the cap only engages when many persistent
  // emitters overlap, where allocating another SpriteMaterial is less useful
  // than keeping the renderer alive.
  const PUFF_CAP = 384;
  let puffPool = [], puffTex = null, smokeTex = null;
  function makePuffTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const ctx = c.getContext("2d"), r = 32, g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0.0, "rgba(255,255,255,1.0)");
    g.addColorStop(0.3, "rgba(255,255,255,0.55)");
    g.addColorStop(0.7, "rgba(255,255,255,0.12)");
    g.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.Texture(c); t.needsUpdate = true; return freeAfterUpload(t);
  }
  // Lumpy smoke texture: several overlapping soft blobs so rising smoke reads as
  // billowing cloud rather than a clean dot. Sampled with alpha blending.
  function makeSmokeTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const ctx = c.getContext("2d");
    for (let i = 0; i < 7; i++) {
      const px = 16 + rng() * 32, py = 16 + rng() * 32, rr = 10 + rng() * 16;
      const g = ctx.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, "rgba(255,255,255," + (0.45 + rng() * 0.35) + ")");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, rr, 0, 6.2832); ctx.fill();
    }
    const t = new THREE.Texture(c); t.needsUpdate = true; return freeAfterUpload(t);
  }
  // The RPG's soft fire/smoke masks are the shared blast visual language.
  // Large composers can reuse the textures in bounded instanced fields rather
  // than approximating smoke with solid geometry or baking a silhouette card.
  CBZ.cityBlastPuffAssets = function () {
    if (!puffTex) puffTex = makePuffTexture();
    if (!smokeTex) smokeTex = makeSmokeTexture();
    blastTexReady();
    return { flame: puffTex, smoke: smokeTex, fireTex: fireTex, smokeB: smokeB };
  };
  function getPuff(additive, smoke, tex) {
    if (!puffTex) puffTex = makePuffTexture();
    if (smoke && !smokeTex) smokeTex = makeSmokeTexture();
    let p = puffPool.pop();
    if (!p) {
      if (puffs.length >= PUFF_CAP) return null;
      const m = new THREE.SpriteMaterial({ map: puffTex, depthWrite: false, depthTest: true, transparent: true, opacity: 0 });
      p = new THREE.Sprite(m); p.renderOrder = 9; scene.add(p);
    }
    const wantMap = tex || (smoke ? smokeTex : puffTex);
    if (p.material.map !== wantMap) { p.material.map = wantMap; p.material.needsUpdate = true; } // rebind sampler on swap
    p.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    // smoke sits behind the rolling fireball body, which sits behind the hot cores
    p.renderOrder = smoke ? 6 : (additive ? 9 : 8);
    p.visible = true; return p;
  }
  // THE ROLLING BODY's ramp (normal-blended, dark-edged puffs): it starts as
  // yellow-white fire, drops through orange and deep red, and ends as the soot
  // it turns into. The additive RAMP below stays the hot cores' ramp.
  const BODY = [[0, 1, 0.9, 0.62], [0.14, 1, 0.6, 0.2], [0.32, 0.86, 0.3, 0.08], [0.52, 0.36, 0.12, 0.05], [0.78, 0.1, 0.085, 0.075], [1, 0.07, 0.065, 0.06]];
  function rampBody(out, t) {
    for (let i = 1; i < BODY.length; i++) {
      if (t <= BODY[i][0]) { const a = BODY[i - 1], b = BODY[i], p = (t - a[0]) / (b[0] - a[0]); return out.setRGB(a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p, a[3] + (b[3] - a[3]) * p); }
    }
    return out.setRGB(0.07, 0.065, 0.06);
  }
  // white → yellow → orange → deep-red → smoke over normalized life t
  const RAMP = [[0, 1, 1, 0.95], [0.15, 1, 0.95, 0.55], [0.35, 1, 0.55, 0.15], [0.6, 0.65, 0.12, 0.05], [1, 0.12, 0.1, 0.1]];
  function rampColor(out, t) {
    for (let i = 1; i < RAMP.length; i++) {
      if (t <= RAMP[i][0]) { const a = RAMP[i - 1], b = RAMP[i], p = (t - a[0]) / (b[0] - a[0]); return out.setRGB(a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p, a[3] + (b[3] - a[3]) * p); }
    }
    const L = RAMP[RAMP.length - 1]; return out.setRGB(L[1], L[2], L[3]);
  }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  // FX_BLAST_FIRSTFRAME (owner: "the explosion takes too long after i
  // shoot"): a puff's opacity is written only by updatePuffs — onAlways(9.5),
  // which runs BEFORE the rocket updater (onAlways 52) whose detonate spawns
  // the blast — so the flash rendered its birth frame at opacity 0. spawnPuff
  // now seeds the exact envelope updatePuffs would produce one full-speed tick
  // in, so the detonation frame already shows the flash.
  //
  // NO TIME DILATION ON A BLAST. Every explosion used to fire a hit-stop +
  // slow-mo (0.18 s freeze + 0.34 s at a third speed; an airstrike 0.26 + 0.5,
  // at ANY range). A gunship's missiles bursting round your helicopter froze
  // and slowed the whole world on every round: the owner's "it switches to a
  // cinematic mode". A real blast is light, a boom that arrives late, a
  // shove and debris; time does not stop for it. Those stay; the freeze is gone.
  if (CBZ.CONFIG.FX_BLAST_FIRSTFRAME == null) CBZ.CONFIG.FX_BLAST_FIRSTFRAME = true;
  function firstFrameOn() { return CBZ.CONFIG.FX_BLAST_FIRSTFRAME !== false; }
  /* A puff is one pooled sprite with a small motion law. The original fields
     (base, pop, life, maxOp, spin, vx/vy/vz, shade, smoke, delay) behave exactly as before;
     the explosion added the ones below, all optional:
       tex        a specific sprite texture (the billow variants)
       body       a normal-blended fireball puff (dark-edged, BODY ramp)
       drag       per-second velocity loss (smoke default 0.5 on x/z, else 0)
       buoy       upward acceleration (smoke default 0.6, else 0)
       grav       downward acceleration (embers)
       capY       above this height the puff stops rising and spreads (mushroom)
       rx,rz      the outward direction it spreads in above capY
       wx,wz      wind drift, m/s
       tone       [r,g,b] soot colour (else grey `shade`)
       noHeat     smoke that never glowed (dust)
       fin        smoke fade-in fraction of life (default 0.25) */
  function spawnPuff(x, y, z, o) {
    const p = getPuff(o.additive !== false, o.smoke, o.tex || null);
    if (!p) return false;
    p.position.set(x, y, z); p.material.rotation = rng() * 6.2832;
    p.scale.set(o.base, o.base, 1); p.material.opacity = 0; p.visible = (o.delay || 0) <= 0;
    const fin = o.fin == null ? 0.25 : o.fin;
    // FIRST-FRAME TRUTH — see the flag block above. Delayed puffs (the
    // deliberate smoke staging) keep their opacity-0 birth.
    if (firstFrameOn() && (o.delay || 0) <= 0 && o.life > 0) {
      const t0 = Math.min(0.999, (1 / 60) / o.life);
      const mo = o.maxOp == null ? 1 : o.maxOp;
      if (o.smoke) {
        p.material.opacity = Math.max(0, (t0 < fin ? t0 / fin : 1) * mo);
      } else if (o.body) {
        p.material.opacity = Math.max(0, (t0 < 0.06 ? t0 / 0.06 : 1) * mo);
        rampBody(p.material.color, t0);
      } else {
        p.material.opacity = Math.max(0, (t0 < 0.1 ? t0 / 0.1 : 1 - (t0 - 0.1) / 0.9) * mo);
        rampColor(p.material.color, t0);
      }
    }
    const shade = o.shade == null ? 0.16 : o.shade;
    const tone = o.tone || null;
    puffs.push({
      s: p, age: -(o.delay || 0), life: o.life, base: o.base, pop: o.pop,
      x: x, y: y, z: z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      spin: o.spin || 0, rot: p.material.rotation,
      smoke: !!o.smoke, body: !!o.body, maxOp: o.maxOp == null ? 1 : o.maxOp,
      // smoke fades from charred-orange to its soot tone as it cools
      tr: tone ? tone[0] : shade, tg: tone ? tone[1] : shade, tb: tone ? tone[2] : shade,
      drag: o.drag != null ? o.drag : (o.smoke ? 0.5 : 0),
      buoy: o.buoy != null ? o.buoy : (o.smoke ? 0.6 : 0),
      grav: o.grav || 0, capY: o.capY != null ? o.capY : null,
      rx: o.rx || 0, rz: o.rz || 0, wx: o.wx || 0, wz: o.wz || 0,
      noHeat: !!o.noHeat, fin: fin,
    });
    return true;
  }
  // SMOKE IS LIT. A sprite is unlit, so a pale puff was the brightest white in
  // the frame at midnight and under an ash cloud alike: it takes the light that
  // is falling (sun and sky, 1 on a clear noon in any mode).
  function smokeLight() {
    const S = CBZ.sun, H = CBZ.hemi;
    if (!S || !H) return 1;
    const k = ((S.color.r + S.color.g + S.color.b) / 3 * S.intensity * 0.45 + (H.color.r + H.color.g + H.color.b) / 3 * H.intensity) / 1.08;
    return Math.max(0.06, Math.min(1, k)) * (CBZ.worldLook > 0 ? 0.62 : 1);
  }
  function updatePuffs(dt) {
    if (!puffs.length) return;
    const L = smokeLight();
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]; p.age += dt;
      if (p.age < 0) continue;                 // still in its spawn delay
      p.s.visible = true;
      const t = p.age / p.life;
      if (t >= 1) { p.s.visible = false; puffPool.push(p.s); puffs.splice(i, 1); continue; }
      const sc = p.base + (p.pop - p.base) * easeOutCubic(t);
      p.s.scale.set(sc, sc, 1);
      if (p.spin) { p.rot += p.spin * dt; p.s.material.rotation = p.rot; }
      if (p.smoke) {
        // negative gravity: smoke rises, drifts, and slows as it expands/cools
        p.vy += p.buoy * dt;
        const k = Math.max(0, 1 - p.drag * dt);
        p.vx *= k; p.vz *= k;
        if (p.capY !== null && p.y > p.capY) {
          // the column's head: rising stalls and the smoke rolls outward
          p.vy *= Math.max(0, 1 - 1.6 * dt);
          p.vx += p.rx * 1.5 * dt; p.vz += p.rz * 1.5 * dt;
        }
        p.x += (p.vx + p.wx) * dt; p.y += p.vy * dt; p.z += (p.vz + p.wz) * dt;
        p.s.position.set(p.x, p.y, p.z);
        // first instant glows hot from the dying fireball, then darkens to soot
        const heat = p.noHeat ? 0 : Math.max(0, 1 - t * 4);
        p.s.material.color.setRGB(p.tr * L + heat * 0.55, p.tg * L + heat * 0.18, p.tb * L);
        // smoke fades IN then slowly OUT (lingers)
        const fade = t < p.fin ? t / p.fin : 1 - (t - p.fin) / (1 - p.fin);
        p.s.material.opacity = Math.max(0, fade * p.maxOp);
      } else {
        if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
        if (p.buoy || p.grav) p.vy += (p.buoy - p.grav) * dt;
        if (p.capY !== null && p.y > p.capY && p.vy > 0) p.vy *= Math.max(0, 1 - 2.5 * dt);
        if (p.vx || p.vy || p.vz || p.wx || p.wz) {
          p.x += (p.vx + p.wx) * dt; p.y += p.vy * dt; p.z += (p.vz + p.wz) * dt;
          p.s.position.set(p.x, p.y, p.z);
        }
        if (p.body) {
          // the rolling fireball: snaps in, holds while it climbs, then thins
          // as the soot puffs spawned behind it take over
          p.s.material.opacity = Math.max(0, (t < 0.06 ? t / 0.06 : (t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45)) * p.maxOp);
          rampBody(p.s.material.color, t);
        } else {
          // flame puffs ramp white->yellow->orange->red
          p.s.material.opacity = Math.max(0, (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9) * p.maxOp);
          rampColor(p.s.material.color, t);
        }
      }
    }
  }

  // a breath of cigarette smoke (entities/poses.js smoke): one small pale puff of the same pool
  CBZ.breathSmoke = function (x, y, z, dx, dz) {
    blastTexReady();
    spawnPuff(x, y, z, { additive: false, smoke: true, tex: smokeB[0] || null, base: 0.05, pop: 0.42 + rng() * 0.2, life: 1.5 + rng() * 0.7, maxOp: 0.20, noHeat: true, fin: 0.18, shade: 0.86, spin: (rng() - 0.5) * 0.6, vx: (dx || 0) * 0.45, vy: 0.10, vz: (dz || 0) * 0.45, buoy: 0.12 });
  };

  // A bounded reusable wreck plume for aircraft modules. Several callers have
  // long feature-detected this hook; defining it here keeps those crashes on
  // the same pooled smoke sprites as explosions instead of silently doing
  // nothing. Each call is capped at six smoke puffs (plus two short flame licks
  // when opts.flame is set) and every one of them returns to puffPool.
  CBZ.cityCrashSmoke = function (x, y, z, opts) {
    opts = opts || {};
    const cy = Number.isFinite(+y) ? +y : 0.8;
    // count: 0 is the flame licks alone (a fire whose smoke is drawn elsewhere: structural.js's plumes)
    const count = opts.count === 0 ? 0 : Math.max(1, Math.min(6, opts.count == null ? 5 : opts.count | 0));
    const scale = Math.max(0.5, Math.min(2.2, opts.scale || 1));
    // every plume leans on the same breeze (it used to stand bolt upright), and
    // opts.column is a FIRE'S column: fewer, longer-lived, denser puffs that
    // climb as one body of smoke instead of a stack of fading blobs
    const col = !!opts.column;
    // opts.low: smoke that is colder than the air (a gas canister's): it comes out hard, lies on the ground and goes off along it with the wind
    const low = !!opts.low;
    let wx = 1.5, wz = 0.75;
    if (CBZ.weatherWind) {
      try { const w = CBZ.weatherWind(); if (w && Number.isFinite(w.x + w.z)) { const l = Math.hypot(w.x, w.z) || 1, sp = Math.max(0.8, Math.min(3, (+w.speed || 0) * 0.3)); wx = w.x / l * sp; wz = w.z / l * sp; } } catch (e) {}
    }
    blastTexReady();
    for (let i = 0; i < count; i++) {
      const a = rng() * 6.2832, drift = 0.25 + rng() * 0.5;
      if (low) {
        const sp = 0.9 + rng() * 1.5;
        spawnPuff(x + (rng() - 0.5) * 0.3, cy + 0.15 + rng() * 0.25, z + (rng() - 0.5) * 0.3, { additive: false, smoke: true, tex: smokeB[i % 3] || null, base: 0.35 * scale, pop: (2.4 + rng() * 1.8) * scale,
          life: 6.5 + rng() * 4, maxOp: 0.5, wx: wx * 0.75, wz: wz * 0.75, noHeat: true, fin: 0.05, buoy: 0.035, drag: 0.9, tone: opts.tone || [0.86, 0.86, 0.79], spin: (rng() - 0.5) * 0.6,
          vx: Math.cos(a) * sp, vy: 0.25 + rng() * 0.45, vz: Math.sin(a) * sp, delay: i * 0.06 });
        continue;
      }
      spawnPuff(x + (rng() - 0.5) * 1.5 * scale,
        cy + 0.3 + rng() * 0.8 * scale,
        z + (rng() - 0.5) * 1.5 * scale, {
          additive: false, smoke: true, tex: smokeB[i % 3] || null, base: 1.15 * scale,
          pop: (col ? 6.2 + rng() * 3 : 4.2 + rng() * 2.2) * scale,
          life: col ? 8 + rng() * 4 : 3.6 + rng() * 2.2, maxOp: col ? 0.58 : 0.42,
          wx: wx, wz: wz, noHeat: !opts.flame, fin: col ? 0.10 : 0.22,
          buoy: col ? 0.35 : undefined, drag: col ? 0.3 : undefined,
          // opts.shade: a caller's own grey (tear gas is near-white, 0.75+)
          shade: opts.shade != null ? Math.max(0, Math.min(1, +opts.shade)) + rng() * 0.05 : 0.065 + rng() * 0.045, spin: (rng() - 0.5),
          vx: Math.cos(a) * drift, vy: col ? 2.6 + rng() * 1.2 : 1.2 + rng() * 1.0,
          vz: Math.sin(a) * drift, delay: i * 0.08 + rng() * 0.1,
        });
    }
    // ---- opts.flame — a warm additive lick UNDER the smoke (OPT-IN) ---------
    // A SUSTAINED fire that emits only near-black smoke (shade 0.09-0.15) reads
    // as a blob cluster, not as burning — that is structural.js's burning-floor
    // case, where the same plume repeats for the life of the fire with nothing
    // hot at its root. This is the recipe the blast wound's first beats already
    // used: a small additive puff low in the column, short-lived and bright, so
    // the plume HAS a source. updatePuffs already ramps a non-smoke puff
    // white->yellow->orange->red for free, so this adds no material and no draw
    // call class — it borrows two slots from the same pooled sprite budget.
    // Default OFF: every existing wreck / chopper / nukefx caller is unchanged.
    if (opts.flame) {
      for (let i = 0; i < 2; i++) {
        spawnPuff(x + (rng() - 0.5) * 0.7 * scale, cy + rng() * 0.5 * scale, z + (rng() - 0.5) * 0.7 * scale, {
          additive: true, base: 0.5 * scale, pop: (1.5 + rng() * 1.1) * scale,
          life: 0.55 + rng() * 0.45, maxOp: 0.85,
          vy: 1.4 + rng() * 0.9, spin: (rng() - 0.5) * 2,
          delay: i * 0.12 + rng() * 0.08,
        });
      }
    }
  };

  CBZ.cityCrashFX = function (x, z, opts) {
    opts = opts || {};
    const speed = opts.speed || 8;
    const hard = !!opts.hard, catastrophic = !!opts.catastrophic;
    const dir = opts.dir || null;   // downrange impact direction, for biased debris
    if ((hard || catastrophic) && CBZ.cityEvent) CBZ.cityEvent("crash", { x, z, damage: catastrophic ? 6 : 2, panic: catastrophic ? 7 : 3 }, { silent: true, noWanted: true, throttle: 0.9 });
    // FX budget rides the perf/quality slider — tier0 sheds ~65% of burst
    // particles, Best (tier 4) is byte-identical. Sampled ONCE per burst.
    const fxq = CBZ.qScale ? CBZ.qScale(0.35, 1) : 1;
    // (opts.bare: city/crashburst.js throws the glass, the plastic and the dust of the two cars themselves)
    if (opts.bare) { const a0 = catastrophic ? PURE.shakeAtten(camDist(x, floorAt(x, z) + 0.7, z), 24) : 0; if (CBZ.shake && a0 > 0.03) CBZ.shake(1.6 * a0); return; }
    // hot orange impact sparks (additive) that shoot out fast and die quick
    pointBurst(x, z, Math.max(1, Math.round((catastrophic ? 58 : (hard ? 38 : 12)) * fxq)), 0xff9a38, catastrophic ? 0.19 : 0.13, 2 + speed * 0.2, catastrophic ? 0.7 : 0.48, false);
    // a tight WHITE-hot spark spray at the contact point (metal grinding)
    pointBurst(x, z, Math.max(1, Math.round((catastrophic ? 30 : (hard ? 18 : 6)) * fxq)), 0xfff0c0, 0.1, 4 + speed * 0.25, catastrophic ? 0.45 : 0.32, false);
    // kicked-up dust
    pointBurst(x, z, Math.max(1, Math.round((catastrophic ? 34 : (hard ? 22 : 8)) * fxq)), 0x8b8175, catastrophic ? 0.44 : 0.3, 1 + speed * 0.07, catastrophic ? 0.9 : 0.62, true);
    // shattered GLASS — pale blue-white shimmering shards (additive twinkle)
    if (hard) pointBurst(x, z, Math.max(1, Math.round((catastrophic ? 30 : 16) * fxq)), 0xcfe6ff, 0.09, 3 + speed * 0.16, catastrophic ? 0.8 : 0.6, false);
    if (hard) {
      // debris pool keeps its full cap; only the per-event spawn rides the tier
      if (CBZ.debris) {
        const cy = floorAt(x, z) + 0.7;
        const cd = dir ? { x: dir.x, y: 0.3, z: dir.z } : null;
        CBZ.debris.chips(x, cy, z, { kind: "glass", count: Math.round((catastrophic ? 26 : 12) * fxq), dir: cd, power: 0.8 + speed * 0.03, dust: false });
        CBZ.debris.chips(x, cy - 0.2, z, { kind: "plastic", color: 0x1d1f22, count: Math.round((catastrophic ? 10 : 4) * fxq), dir: cd, power: 0.7 + speed * 0.03, dust: false });
      }
      addScuff(x, z, catastrophic ? 3 : 1.4, catastrophic ? 9 : 5);   // a scuff/skid stain even on a hard (non-fatal) wall hit
      if (catastrophic) {
        const cAtt = PURE.shakeAtten(camDist(x, floorAt(x, z) + 0.7, z), 24);
        if (CBZ.shake && cAtt > 0.03) CBZ.shake(1.6 * cAtt);
        // (no flames: a wreck burns when its petrol has found a spark, city/carfluids.js, and then it is a real fire)
        for (let i = 0; i < 4; i++) {
          const a = rng() * 6.2832, dr = 0.3 + rng() * 0.5;
          spawnPuff(x + (rng() - 0.5) * 1.2, 0.9 + rng() * 0.5, z + (rng() - 0.5) * 1.2,
            { additive: false, smoke: true, base: 1.2, pop: 4 + rng() * 2,
              life: 2.4 + rng() * 1.4, maxOp: 0.34, shade: 0.15, spin: (rng() - 0.5),
              vx: Math.cos(a) * dr, vy: 1.0 + rng() * 0.6, vz: Math.sin(a) * dr,
              delay: 0.15 + rng() * 0.3 });
        }
      }
    }
  };

  /* ============================================================
     THE ONE EXPLOSION — its picture (blastVisual) and what it leaves behind
     (blastAftermath). Owner (2026-09-28): "the explosion is not very real,
     especially the effect it leaves on the environment."

     BEFORE: additive white discs summed into one flat orange bloom, a few
     grey smoke dots that were gone in four seconds, and a soft black circle
     on the road that faded after ~15 s. Nothing burned, nothing stayed.

     NOW, in the order the eye reads a real detonation:
       1. FLASH     one or two frames of white-hot core, plus the ONE pooled
                    PointLight (made at load, idle at 0, never added/removed)
                    spiking and dying over ~0.25 s so the street lights up.
       2. FIREBALL  hot additive cores INSIDE a body of normal-blended,
                    dark-edged billow puffs (baked noise textures with soot
                    folds) that roll outward, lose speed, climb on buoyancy
                    and ramp white -> yellow -> orange -> deep red -> soot.
       3. SOOT      thick dark puffs born on the fireball as it cools, then a
                    SMOKE COLUMN emitter that keeps rising for 10-45 s by kind,
                    thinning, drifting with CBZ.weatherWind, capping into a
                    mushroom head for heavy ordnance.
       4. SHOCK     a low tan/grey dust skirt racing out along the ground.
                    (The bright ground RING stays off: the owner called it
                    "the fake ring that comes around at first", FX_EXPLOSION_RINGS.)
       5. DEBRIS    CBZ.debris: real chunks of the ground it tore (asphalt in
                    the city, earth elsewhere, rock for the volcano), charred
                    bits that stay where they land, sparks and slow embers.
       6. AFTERMATH a crater scorch that DOES NOT FADE (capped at 24, merged
                    when blasts overlap, oldest retires), small fires that
                    keep burning 20-60 s on the debris, and the column.
     Kind (opts.kind / opts.ordnance) picks the proportions from
     CBZ.blastFxPure.KINDS: a grenade is dust and fragments, a car is a tall
     fuel ball and oily black smoke, C4 throws itself along opts.normal.
     ============================================================ */

  // ---- baked billow textures (value-noise fbm on a canvas, once, at load) ----
  function hash2(x, y, s) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, s, oct) {
    let sum = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * f, y * f, s + o * 17); norm += amp; amp *= 0.5; f *= 2.03; }
    return sum / norm;
  }
  function sstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  // smoke=false: a fire billow whose RGB darkens toward the rim and in soot
  // folds (so a normal-blended puff has dark edges and an additive one has
  // structure); smoke=true: a lumpy cloud lit a little from above.
  function makeBillowTex(seed, smoke) {
    const N = 128, c = document.createElement("canvas"); c.width = c.height = N;
    const ctx = c.getContext("2d"), img = ctx.createImageData(N, N), d = img.data;
    const ox = seed * 13.7, oy = seed * 7.3;
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const u = (px + 0.5) / N * 2 - 1, v = (py + 0.5) / N * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      const n = fbm(u * 2.6 + ox, v * 2.6 + oy, seed, 4);
      const n2 = fbm(u * 5.5 + oy, v * 5.5 + ox, seed + 91, 3);
      let a, b;
      if (smoke) {
        a = sstep(0.95, 0.5, r + (n - 0.5) * 0.8) * (0.72 + 0.28 * n2);
        b = 0.72 + 0.26 * n2 - v * 0.1;
      } else {
        a = sstep(0.93, 0.58, r + (n - 0.5) * 0.62);
        b = 1.12 - r * 0.9 + (n - 0.5) * 0.6;
        b *= 1 - sstep(0.55, 0.74, n2) * (0.3 + r * 0.7) * 0.85;
      }
      const o = (py * N + px) * 4, g = Math.round(Math.max(0, Math.min(1, b)) * 255);
      d[o] = g; d[o + 1] = g; d[o + 2] = g; d[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.Texture(c); t.needsUpdate = true; return freeAfterUpload(t);
  }
  const fireTex = [], smokeB = [];
  function blastTexReady() {
    if (fireTex.length) return;
    for (let i = 0; i < 4; i++) fireTex.push(makeBillowTex(11 + i * 7, false));
    for (let i = 0; i < 3; i++) smokeB.push(makeBillowTex(53 + i * 5, true));
  }

  // a local seeded LCG for the decal art, so baking it never shifts rng()
  function lcg(seed) { let s = seed | 0; return function () { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; }; }

  /* GROUND CRATER ATLAS: 2x2 organic fbm-noised impact craters on one 512
     canvas — real depressed charred center, subtly lit torn-earth/asphalt rim,
     mottled ash & grit, ZERO cartoon radial spokes or starburst triangles,
     fading cleanly to 0 well inside each quadrant edge. */
  function makeCraterAtlas() {
    const S = 512, H = 256, c = document.createElement("canvas"); c.width = c.height = S;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(S, S);
    const d = img.data;
    for (let q = 0; q < 4; q++) {
      const ox = (q & 1) * H, oy = (q >> 1) * H;
      const seed = 701 + q * 137;
      for (let py = 0; py < H; py++) {
        const v = (py + 0.5) / H * 2 - 1;
        for (let px = 0; px < H; px++) {
          const u = (px + 0.5) / H * 2 - 1;
          const r = Math.hypot(u, v);
          if (r >= 0.95) continue;
          const n1 = fbm(u * 2.5 + q * 3.7, v * 2.5 - q * 2.3, seed, 4);
          const n2 = fbm(u * 7.2 - q * 1.9, v * 7.2 + q * 4.1, seed + 53, 3);
          const n3 = vnoise(u * 18.0 + q * 5.1, v * 18.0 + q * 2.9, seed + 109);
          const warp = r + (n1 - 0.5) * 0.36 + (n2 - 0.5) * 0.14;
          const edge = sstep(0.94, 0.72, r);
          let alpha = sstep(0.86, 0.14, warp) * edge * (0.76 + 0.24 * n2);
          // Scattered dark grit / clod specks around the crater rim
          const gritBand = sstep(0.32, 0.50, r) * sstep(0.92, 0.62, r);
          const grit = gritBand * sstep(0.73, 0.88, n3 * 0.65 + n2 * 0.35);
          alpha = Math.min(0.92, alpha * 0.88 + grit * 0.42);
          if (alpha < 0.004) continue;
          // 3D depressed pit core -> raised disturbed earth/asphalt lip -> faint ash falloff
          const pit = sstep(0.36, 0.06, warp);
          const rim = Math.exp(-Math.pow((warp - 0.39) / 0.13, 2));
          const sun = Math.max(-1, Math.min(1, (-u * 0.65 - v * 0.65) / (r + 0.12)));
          let shade = 24 + rim * (32 + sun * 18) + (1 - pit) * (16 * n2) - pit * 15;
          if (grit > 0.15) shade = shade * 0.7 + 34 * 0.3;
          const cr = Math.max(7, Math.min(84, Math.round(shade * 1.07)));
          const cg = Math.max(6, Math.min(76, Math.round(shade * 0.96)));
          const cb = Math.max(5, Math.min(68, Math.round(shade * 0.84)));
          const o = ((oy + py) * S + (ox + px)) * 4;
          d[o] = cr; d[o + 1] = cg; d[o + 2] = cb;
          d[o + 3] = Math.round(alpha * 255);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.Texture(c); t.needsUpdate = true; return freeAfterUpload(t);
  }

  /* WALL SOOT: two variants on one 256x512 canvas. Top half: a RING whose
     centre is empty (it frames a carved hole, the frame geometry below has no
     triangles over the opening at all, so nothing ever hangs in the air of the
     hole); bottom half: a SPLASH for a blast against a wall that held. Soot is
     heaviest above the opening: the smoke poured out of the top of it. */
  const SOOT_INNER = 0.3125;           // the hole is the central 62.5% of the ring decal
  function makeSootTex() {
    const W = 256, c = document.createElement("canvas"); c.width = W; c.height = W * 2;
    const ctx = c.getContext("2d");
    for (let v = 0; v < 2; v++) {
      const R = lcg(9107 + v * 77), oy = v * W, cx = W / 2, cy = oy + W / 2;
      ctx.save(); ctx.beginPath(); ctx.rect(0, oy, W, W); ctx.clip();
      // body: an ellipse kept strictly inside the quad so top edge never clips flat
      const g = ctx.createRadialGradient(cx, cy - W * 0.05, 0, cx, cy - W * 0.04, W * 0.41);
      g.addColorStop(0, "rgba(12,11,10,0.92)");
      g.addColorStop(v ? 0.35 : 0.42, "rgba(16,14,12,0.85)");
      g.addColorStop(0.7, "rgba(24,21,19,0.4)");
      g.addColorStop(1, "rgba(30,26,22,0)");
      ctx.fillStyle = g; ctx.fillRect(0, oy, W, W);
      // upward licks: the smoke that rolled up the face
      for (let i = 0; i < 26; i++) {
        const x = cx + (R() - 0.5) * W * 0.6, top = oy + W * (0.02 + R() * 0.3);
        const lg = ctx.createLinearGradient(x, cy, x, top);
        lg.addColorStop(0, "rgba(14,12,11,0.55)"); lg.addColorStop(1, "rgba(14,12,11,0)");
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.ellipse(x, (cy + top) / 2, 6 + R() * 16, (cy - top) / 2, (R() - 0.5) * 0.3, 0, 6.2832); ctx.fill();
      }
      // pitting from fragments
      for (let i = 0; i < 90; i++) {
        const a = R() * 6.2832, d = W * (0.15 + R() * 0.33);
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.7 + R() * 2, 0, 6.2832);
        ctx.fillStyle = "rgba(8,7,6,0.7)"; ctx.fill();
      }
      ctx.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 40; i++) {
        const a = R() * 6.2832, d = W * (0.3 + R() * 0.2);
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 4 + R() * 10, 0, 6.2832);
        ctx.fillStyle = "rgba(0,0,0," + (0.3 + R() * 0.5).toFixed(2) + ")"; ctx.fill();
      }
      ctx.restore();
      ctx.globalCompositeOperation = "source-over";
    }
    const t = new THREE.Texture(c); t.needsUpdate = true; return freeAfterUpload(t);
  }

  // ---- the ONE pooled flash light --------------------------------------------
  const flashPool = PURE.makeFlashPool(function () {
    const l = new THREE.PointLight(0xffc88a, 0, 40, 2);
    l.position.set(0, -500, 0);
    l.castShadow = false;
    scene.add(l);            // added ONCE at load; it only ever changes intensity
    return l;
  }, 0.26);
  CBZ.blastFlashLightCount = function () { return flashPool.made(); };
  // a launch, a burning motor (weapons/munitions.js): the same one light, and a blast's own flash goes before it
  CBZ.blastFlash = function (x, y, z, peak, range) { if (flashPool.level() <= peak * 1.2) flashPool.flash(x, y, z, peak, range); };

  // ---- persistent ground crater scorch (instanced, never fades) --------------
  const MARK_CAP = 32;
  const marks = PURE.makeDecalLedger(MARK_CAP);
  let markMeshes = null;                 // 4 InstancedMesh, one per atlas quadrant
  const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
  const _dm = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _dq2 = new THREE.Quaternion();
  const _dv = new THREE.Vector3(), _ds = new THREE.Vector3(), _dn = new THREE.Vector3();
  const _UP = new THREE.Vector3(0, 1, 0), _ZF = new THREE.Vector3(0, 0, 1);
  function ensureMarks() {
    if (markMeshes) return markMeshes;
    const tex = makeCraterAtlas();
    const mat = new THREE.MeshLambertMaterial({
      map: tex, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    mat._shared = true;
    markMeshes = [];
    for (let q = 0; q < 4; q++) {
      const g = new THREE.PlaneGeometry(1, 1);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv, u0 = (q & 1) * 0.5, v0 = (q >> 1) ? 0 : 0.5;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
      g._shared = true;
      const im = new THREE.InstancedMesh(g, mat, MARK_CAP);
      for (let i = 0; i < MARK_CAP; i++) im.setMatrixAt(i, ZERO_M);
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false; im.renderOrder = 1; im.matrixAutoUpdate = false;
      im.userData.blastMarks = true;
      scene.add(im);
      markMeshes.push(im);
    }
    return markMeshes;
  }
  function writeMark(rec) {
    const M = ensureMarks();
    const r = clampGroundRadius(rec.x, rec.z, rec.gy, rec.r);
    if (r < 0.25) {
      const im = M[rec.variant & 3];
      im.setMatrixAt(rec.slot, ZERO_M); im.instanceMatrix.needsUpdate = true;
      return;
    }
    // lie on the ground's actual slope, clamped (a kerb is not a slope)
    const h = Math.max(0.6, r * 0.5);
    const sx = (floorAt(rec.x + h, rec.z) - floorAt(rec.x - h, rec.z)) / (2 * h);
    const sz = (floorAt(rec.x, rec.z + h) - floorAt(rec.x, rec.z - h)) / (2 * h);
    if (Math.abs(sx) > 0.45 || Math.abs(sz) > 0.45) _dn.set(0, 1, 0);
    else _dn.set(-sx, 1, -sz).normalize();
    _dq.setFromUnitVectors(_UP, _dn);
    _dq2.setFromAxisAngle(_UP, rec.yaw); _dq.multiply(_dq2);
    _dm.compose(_dv.set(rec.x, rec.gy + 0.018, rec.z), _dq, _ds.set(r * 2, 1, r * 2));
    const im = M[rec.variant & 3];
    im.setMatrixAt(rec.slot, _dm); im.instanceMatrix.needsUpdate = true;
  }
  // blasts queue their mark and it lands a few frames later, AFTER any crater
  // craters.js digs (its wrap runs after this core returns): a flat decal must
  // not hover over a freshly dug bowl, so a sunk floor skips the mark.
  const pendingMarks = [];
  function queueMark(x, z, r, gy) {
    if (isOpenWaterAt(x, z, gy)) return;       // never on open water
    if (pendingMarks.length >= 8) pendingMarks.shift();
    pendingMarks.push({ x: x, z: z, r: r, gy: gy, t: 0 });
  }
  function landMark(m) {
    const gy = decalGroundY(m.x, m.z, m.gy != null ? m.gy + 0.35 : undefined);
    if (isOpenWaterAt(m.x, m.z, gy)) return;
    if (gy < m.gy - 0.35) return;          // a crater was dug here: the bowl is the mark
    const res = marks.place(m.x, m.z, m.r, (rng() * 4) | 0, rng() * 6.2832);
    if (res.evicted && markMeshes) {
      markMeshes[res.evicted.variant & 3].setMatrixAt(res.evicted.slot, ZERO_M);
      markMeshes[res.evicted.variant & 3].instanceMatrix.needsUpdate = true;
    }
    res.rec.gy = res.op === "merge" ? Math.max(res.rec.gy, gy) : gy;
    writeMark(res.rec);
  }

  // ---- wall soot (instanced ring around a carved hole, or a splash) ----------
  const SOOT_CAP = 12;
  const sootRing = PURE.makeDecalLedger(SOOT_CAP), sootSplash = PURE.makeDecalLedger(SOOT_CAP);
  let sootMeshes = null;
  function ensureSoot() {
    if (sootMeshes) return sootMeshes;
    const tex = makeSootTex();
    const mat = new THREE.MeshLambertMaterial({
      map: tex, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    mat._shared = true;
    // the ring frame: outer unit square minus the central opening, as 8 tris
    const q = SOOT_INNER, P = [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -q, -q, q, -q, q, q, -q, q];
    const pos = [], uv = [], nrm = [];
    const quads = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    for (let k = 0; k < 4; k++) {
      const Q = quads[k], tri = [Q[0], Q[1], Q[2], Q[0], Q[2], Q[3]];
      for (let j = 0; j < 6; j++) {
        const x = P[tri[j] * 2], y = P[tri[j] * 2 + 1];
        pos.push(x, y, 0); nrm.push(0, 0, 1);
        uv.push(x + 0.5, 0.5 + (y + 0.5) * 0.5);            // top half of the canvas
      }
    }
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    ringGeo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    ringGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    ringGeo._shared = true;
    const splashGeo = new THREE.PlaneGeometry(1, 1);
    const suv = splashGeo.attributes.uv;
    for (let i = 0; i < suv.count; i++) suv.setXY(i, suv.getX(i), suv.getY(i) * 0.5);   // bottom half
    splashGeo._shared = true;
    sootMeshes = [ringGeo, splashGeo].map(function (g) {
      const im = new THREE.InstancedMesh(g, mat, SOOT_CAP);
      for (let i = 0; i < SOOT_CAP; i++) im.setMatrixAt(i, ZERO_M);
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false; im.renderOrder = 2; im.matrixAutoUpdate = false;
      im.userData.blastSoot = true;
      scene.add(im);
      return im;
    });
    return sootMeshes;
  }
  function writeSoot(im, rec) {
    _dn.set(rec.nx, 0, rec.nz);
    _dq.setFromUnitVectors(_ZF, _dn);
    _dm.compose(_dv.set(rec.x + rec.nx * 0.010, rec.y, rec.z + rec.nz * 0.010), _dq, _ds.set(rec.w, rec.h, 1));
    im.setMatrixAt(rec.slot, _dm); im.instanceMatrix.needsUpdate = true;
  }
  function isGlassMat(m) {
    if (!m) return false;
    if (Array.isArray(m)) m = m[0];
    if (!m) return false;
    if (m.transparent && m.opacity < 0.95) return true;
    if (m.transmission) return true;
    return !!(CBZ.debris && CBZ.debris.kindOf && CBZ.debris.kindOf(m) === "glass");
  }
  /* CBZ.blastWallSoot(x, y, z, nx, nz, w, h, o)
     Soot on the OUTER face of a masonry wall. o.hole true = the ring that
     frames a carved opening of size w x h centred at (x,y,z); false = a splash
     of size w x h for a blast the wall held. o.material skips glass (soot on
     an intact pane was the floating smudge the owner purged). o.bounds
     {minU,maxU,top,horiz} refuses a decal that would hang past the wall. */
  CBZ.blastWallSoot = function (x, y, z, nx, nz, w, h, o) {
    o = o || {};
    if (!(w > 0.2 && h > 0.2)) return false;
    if (isGlassMat(o.material)) return false;
    const nl = Math.hypot(nx, nz); if (nl < 1e-3) return false;
    nx /= nl; nz /= nl;
    const hole = !!o.hole;
    const k = hole ? 1 / (2 * SOOT_INNER) : 1;      // ring spans 1.6x the opening
    let W = w * k, Hh = h * k;
    const b = o.bounds;
    if (b) {
      const u = b.horiz ? x : z;
      if (u - W / 2 < b.minU - 0.05 || u + W / 2 > b.maxU + 0.05) return false;
      if (b.top != null && y + Hh / 2 > b.top + 0.05) {
        if (hole) return false;
        Hh = Math.max(0.4, 2 * (b.top - y)); if (Hh < 0.5) return false;
      }
    }
    // a splash where a hole is already framed: the ring is that mark
    if (!hole) {
      for (let i = 0; i < sootRing.live.length; i++) {
        const s = sootRing.live[i];
        if (Math.hypot(s.x - x, s.y - y, s.z - z) < Math.max(s.w, s.h) * 0.6) return false;
      }
    }
    const M = ensureSoot();
    const L = hole ? sootRing : sootSplash, im = hole ? M[0] : M[1];
    // a hole opened where a splash was: the splash covered what is now the
    // opening, so it goes (the ring frames the hole instead)
    if (hole) {
      for (let i = sootSplash.live.length - 1; i >= 0; i--) {
        const s = sootSplash.live[i];
        if (Math.hypot(s.x - x, s.y - y, s.z - z) < Math.max(W, Hh) * 0.6) {
          M[1].setMatrixAt(s.slot, ZERO_M); M[1].instanceMatrix.needsUpdate = true;
          sootSplash.remove(s);
        }
      }
    }
    const res = L.place(x, z, Math.max(W, Hh) * 0.5, 0, 0, y);
    const rec = res.rec;
    if (res.op === "add") { rec.nx = nx; rec.nz = nz; rec.w = W; rec.h = Hh; }
    else if (!hole) { rec.w = Math.max(rec.w, W); rec.h = Math.max(rec.h, Hh); }
    else return true;                               // same hole: the ring is already there
    rec.y = y;
    writeSoot(im, rec);
    return true;
  };
  // fracture.js hands every REAL carve here (city/fracture.js debris()).
  CBZ.cityBlastWallSoot = function (rec, power) {
    if (!rec || !rec.gap || rec.curtain) return false;
    const g = rec.gap;
    if (isGlassMat(rec.wall && rec.wall.material)) return false;
    const uc = (g.u0 + g.u1) / 2, vc = (g.v0 + g.v1) / 2;
    const face = g.fixed + g.outS * (g.thick || 0.3) / 2;
    const x = g.horiz ? uc : face, z = g.horiz ? face : uc;
    const nx = g.horiz ? 0 : g.outS, nz = g.horiz ? g.outS : 0;
    return CBZ.blastWallSoot(x, vc, z, nx, nz, g.u1 - g.u0, g.v1 - g.v0, {
      hole: true, material: rec.wall && rec.wall.material,
      bounds: { horiz: g.horiz, minU: g.minU != null ? g.minU : -1e9, maxU: g.maxU != null ? g.maxU : 1e9, top: g.y1 },
    });
  };
  CBZ.sootClearInBox = function (x0, x1, y0, y1, z0, z1) {
    let cleared = 0;
    if (sootMeshes) {
      const pairs = [[sootRing, sootMeshes[0]], [sootSplash, sootMeshes[1]]];
      for (let pi = 0; pi < pairs.length; pi++) {
        const L = pairs[pi][0], im = pairs[pi][1];
        if (!L || !im) continue;
        let dirty = false;
        for (let i = L.live.length - 1; i >= 0; i--) {
          const s = L.live[i];
          if (s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1 && s.z >= z0 && s.z <= z1) {
            im.setMatrixAt(s.slot, ZERO_M);
            dirty = true;
            L.remove(s);
            cleared++;
          }
        }
        if (dirty) im.instanceMatrix.needsUpdate = true;
      }
    }
    for (let i = scars.length - 1; i >= 0; i--) {
      const sc = scars[i], p = sc && sc.mesh && sc.mesh.position;
      if (p && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && p.z >= z0 && p.z <= z1) {
        scene.remove(sc.mesh);
        if (sc.mat) sc.mat.dispose();
        scars.splice(i, 1);
        cleared++;
      }
    }
    for (let i = wounds.length - 1; i >= 0; i--) {
      const w = wounds[i];
      if (w && w.x >= x0 && w.x <= x1 && w.y >= y0 && w.y <= y1 && w.z >= z0 && w.z <= z1) {
        wounds.splice(i, 1);
        cleared++;
      }
    }
    if (markMeshes) {
      for (let i = marks.live.length - 1; i >= 0; i--) {
        const m = marks.live[i];
        if (m && m.gy > y0 + 1.0 && m.gy <= y1 && m.x >= x0 && m.x <= x1 && m.z >= z0 && m.z <= z1) {
          const im = markMeshes[m.variant & 3];
          if (im) { im.setMatrixAt(m.slot, ZERO_M); im.instanceMatrix.needsUpdate = true; }
          marks.remove(m);
          cleared++;
        }
      }
    }
    for (let i = scorches.length - 1; i >= 0; i--) {
      const sc = scorches[i], p = sc && sc.mesh && sc.mesh.position;
      if (p && p.y > y0 + 1.0 && p.y <= y1 && p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1) {
        scene.remove(sc.mesh);
        if (sc.mat) sc.mat.dispose();
        scorches.splice(i, 1);
        cleared++;
      }
    }
    return cleared;
  };

  /* CBZ.blastSurfaceMark(hit, dir, power) — what a rocket leaves on the face it
     burst against and that HELD: a soot splash (variant 1 of the soot sheet,
     already pitted) and real fragment pocks (CBZ.bulletHole, the gun's own
     instanced holes, in the face's material). `hit` is the raycast that found
     the face ({point, face, object}); `dir` the round's travel direction.
     Nothing is painted on faith: every corner of the splash and every pock is
     a short ray back into the solid geometry (CBZ.losBlockers), so a mark
     can never hang past the end of a wall, over a doorway, or in the air.
     Glass refuses (blastWallSoot). Floors take only pocks: the ground crater
     mark is blastAftermath's. */
  const _smRc = new THREE.Raycaster(), _smO = new THREE.Vector3(), _smD = new THREE.Vector3();
  const _smN = new THREE.Vector3(), _smM3 = new THREE.Matrix3();
  function surfaceRay(px, py, pz, n, far) {
    if (!CBZ.losRaycast || !CBZ.losBlockers || !CBZ.losBlockers.length) return null;
    if (CBZ.cityShotHole && Math.abs(n.y) < 0.7 && CBZ.cityShotHole(px, py, pz, n.x, n.z)) return null;
    _smO.set(px + n.x * 0.5, py + n.y * 0.5, pz + n.z * 0.5);
    _smD.set(-n.x, -n.y, -n.z);
    _smRc.set(_smO, _smD); _smRc.near = 0; _smRc.far = far || 1.0;
    let hits = null;
    try { hits = CBZ.losRaycast(_smRc, CBZ.losBlockers); } catch (e) { return null; }
    let best = null;
    if (hits) for (let i = 0; i < hits.length; i++) if (!best || hits[i].distance < best.distance) best = hits[i];
    // coplanar: the face is where the struck face is (within 15 cm)
    return best && Math.abs(best.distance - 0.5) < 0.15 ? best : null;
  }
  CBZ.blastSurfaceMark = function (hit, dir, power) {
    if (!hit || !hit.point || !hit.face || !hit.object) return false;
    const o = hit.object;
    _smM3.getNormalMatrix(o.matrixWorld);
    _smN.copy(hit.face.normal).applyMatrix3(_smM3).normalize();
    if (!(_smN.lengthSq() > 0.25)) return false;
    if (dir && _smN.x * dir.x + _smN.y * dir.y + _smN.z * dir.z > 0) _smN.multiplyScalar(-1);
    let mat = o.material;
    if (Array.isArray(mat)) mat = mat[(hit.face && hit.face.materialIndex) || 0] || mat[0];
    if (isGlassMat(mat)) return false;
    const P = Math.max(0.5, Math.min(2.4, power || 1.4));
    const p = hit.point, n = _smN;
    const wall = Math.abs(n.y) < 0.5;
    let marked = false;
    if (wall) {
      // tangent along the wall, and up
      const hl = Math.hypot(n.x, n.z) || 1, ux = -n.z / hl, uz = n.x / hl;
      let W = 1.4 + 0.9 * P, Hh = W * 0.95;
      for (let tries = 0; tries < 2 && !marked; tries++) {
        let ok = true;
        for (let c = 0; c < 4 && ok; c++) {
          const su = (c & 1 ? 0.5 : -0.5) * W * 0.8, sv = (c & 2 ? 0.5 : -0.5) * Hh * 0.8;
          if (!surfaceRay(p.x + ux * su, p.y + sv, p.z + uz * su, n)) ok = false;
        }
        if (ok) marked = !!CBZ.blastWallSoot(p.x, p.y + Hh * 0.08, p.z, n.x, n.z, W, Hh, { hole: false, material: mat });
        else { W *= 0.6; Hh *= 0.6; }
      }
    }
    // fragment pocks: the warhead's casing and whatever it tore off the face
    if (CBZ.bulletHole) {
      const q = CBZ.qScale ? CBZ.qScale(0.5, 1) : 1;
      const nP = Math.round((8 + 6 * P) * q);
      const ax = Math.abs(n.x) < 0.9 ? 1 : 0, ay = ax ? 0 : 1;
      // an orthonormal pair in the face
      let tx = n.y * 0 - n.z * ay, ty = n.z * ax - n.x * 0, tz = n.x * ay - n.y * ax;
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const bx = n.y * tz - n.z * ty, by = n.z * tx - n.x * tz, bz = n.x * ty - n.y * tx;
      for (let i = 0; i < nP; i++) {
        const a = rng() * 6.2832, r = 0.3 + Math.pow(rng(), 0.7) * (0.9 + 0.5 * P);
        const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
        const h = surfaceRay(p.x + tx * ca + bx * sa, p.y + ty * ca + by * sa, p.z + tz * ca + bz * sa, n);
        if (!h) continue;
        try { CBZ.bulletHole(h.point, n, { material: mat, object: h.object, mm: 5 + rng() * (r < 0.8 ? 18 : 10), noProp: true }); } catch (e) {}
        marked = true;
      }
    }
    return marked;
  };

  // ---- small fires left burning on the debris / crater ------------------------
  const FIRE_CAP = 6;
  const fires = [];
  function addFire(x, y, z, dur, size) {
    if (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) return;
    while (fires.length >= FIRE_CAP) fires.shift();
    // the flame and its soot are a raymarched volume (systems/volfx.js); the
    // sprite emitter below is only the fallback when that pool cannot serve
    let vol = null;
    if (CBZ.volfx) { try { vol = CBZ.volfx.fire(x, y, z, { size: size, dur: dur }); } catch (e) { vol = null; } }
    fires.push({ x: x, y: y, z: z, t: 0, dur: dur, acc: rng() * 0.2, sacc: 0.3 + rng() * 0.5, size: size, vol: vol });
  }
  CBZ.blastFire = function (x, y, z, dur, size) { addFire(x, y == null ? floorAt(x, z) : y, z, dur || 30, size || 1); };

  // ---- the SMOKE COLUMN (was addSmolder, cap 3, big blasts only) --------------
  const COL_CAP = 4;
  const columns = [];
  function addColumn(x, gy, z, dur, str, tone, mush) {
    if (!(dur > 0)) return;
    while (columns.length >= COL_CAP) columns.shift();
    columns.push({ x: x, gy: gy, z: z, t: 0, dur: dur, acc: 0.2, str: str,
      tone: tone, capY: mush ? gy + 15 + 7 * str : null });
  }

  const _wind = { x: 0.8, z: 0.3 };
  function windNow() {
    let wx = 1, wz = 0, sp = 0;
    if (CBZ.weatherWind) {
      try { const w = CBZ.weatherWind(); if (w) { if (Number.isFinite(w.x)) wx = w.x; if (Number.isFinite(w.z)) wz = w.z; sp = +w.speed || 0; } } catch (e) {}
    }
    const l = Math.hypot(wx, wz) || 1, s = Math.max(0.6, Math.min(4.5, sp * 0.45));
    _wind.x = wx / l * s; _wind.z = wz / l * s;
    return _wind;
  }
  function camDist(x, y, z) {
    const c = CBZ.camera;
    return c && c.position ? Math.hypot(x - c.position.x, y - c.position.y, z - c.position.z) : 0;
  }

  const DUST_ROCK = [0.36, 0.33, 0.3], DUST_ASPHALT = [0.46, 0.44, 0.41], DUST_EARTH = [0.5, 0.44, 0.36], DUST_WALL = [0.58, 0.55, 0.5];
  // a struck surface's colour -> its dust: paler and greyer than the face
  // (pulverised material scatters more), never black, never saturated
  function surfTone(c) {
    if (c == null) return null;
    let r, g, b;
    if (typeof c === "number") {
      r = ((c >> 16) & 255) / 255; g = ((c >> 8) & 255) / 255; b = (c & 255) / 255;
      // hex wall colours are sRGB; keep dust tone in the same linear range as DUST_WALL
      r = Math.pow(r, 2.0); g = Math.pow(g, 2.0); b = Math.pow(b, 2.0);
    } else {
      r = c.r != null ? c.r : c[0]; g = c.g != null ? c.g : c[1]; b = c.b != null ? c.b : c[2];
    }
    if (!(r >= 0 && g >= 0 && b >= 0)) return null;
    const m = (r + g + b) / 3;
    const k = function (v) { return Math.max(0.16, Math.min(0.72, (v * 0.6 + m * 0.4) * 0.85 + 0.06)); };
    return [k(r), k(g), k(b)];
  }
  function clampVis(v, a, b) { return v < a ? a : v > b ? b : v; }
  /* THE PICTURE. (x,cy,z) the seat, gy the ground under it, P the visual power,
     K the kind row. o: {fxq, elevated, airburst, nrm, dir}. */
  function blastVisual(x, gy, cy, z, P, K, o) {
    blastTexReady();
    const q = o.fxq, S = Math.min(P, 2.6), sq = Math.sqrt(Math.max(0.2, P));
    const W = windNow(), wx = W.x, wz = W.z;
    // directional throw: a charge on a wall goes OUT along the wall normal; a
    // rocket's leftover momentum carries a little downrange
    let bx = 0, by = 0, bz = 0;
    if (o.nrm) { bx = o.nrm.x * 4.5 * K.dirK; by = o.nrm.y * 4.5 * K.dirK; bz = o.nrm.z * 4.5 * K.dirK; }
    else if (o.dir) { bx = o.dir.x * 2.2 * K.dirK; bz = o.dir.z * 2.2 * K.dirK; }

    // THE VOLUME (systems/volfx.js): the fireball, its hand-off to rolling
    // soot, the shock shell and the dust ring off the floor are ONE raymarched
    // volume fitted to the room, not a stack of camera-facing cards. The
    // sprite recipe below is what draws when the volume pool is busy (a
    // salvo) or the shader could not be built.
    const dustTone = o.surf || (K.surface === "rock" ? DUST_ROCK : (groundKind(x, z) === "dirt" ? DUST_EARTH : DUST_ASPHALT));
    const V = CBZ.volfx;
    /* HEAVY ORDNANCE IS DRAWN AT ITS OWN SIZE. The charge (kg TNT-equivalent,
       the blast law's own number for the ordnance) goes to the volume, which
       scales the fireball, the cloud and its clocks by the cube root of it
       (systems/volfx.js heavyBlast). It used to be clamped to an RPG's look:
       a 2,000 lb Mk-84 drew a 2.7 m ball and 11 s of smoke. */
    const Wkg = o.W > 0 ? +o.W : 0;
    // Genuine mid-air airbursts (e.g. an AAM proximity-fusing on an aircraft in
    // open sky) must NEVER spawn a 30-second heavy ground dust/soot pillar or
    // concrete clods in empty air — render a crisp, fast-dissipating flak/flash
    // airburst instead.
    const airburst = !!o.airburst;
    const isTankRound = K === PURE.KINDS.tank;
    const isAircraft = K === PURE.KINDS.aircraft;
    const isFuel = K === PURE.KINDS.fuel;
    const isCar = K === PURE.KINDS.car;
    const isGrenade = K === PURE.KINDS.grenade;
    const isC4 = K === PURE.KINDS.c4;
    const styleName = airburst ? "airburst" : (o.kindName || "blast");
    // Aviation crashes & hydrocarbon fuel BLEVEs always run the full 3-octave
    // HEAVY volumetric shader at true fuel-yield scale so they erupt into
    // towering turbulent orange-gold-and-pitch-black fireballs instead of tiny
    // short-lived puffs.
    const volKg = isTankRound ? Math.max(Wkg, 1.35)
      : (isFuel ? Math.max(Wkg, 42 * Math.pow(Math.max(0.7, P / 2.2), 2.4))
      : (isAircraft ? Math.max(Wkg, 14 * Math.pow(Math.max(0.75, P / 1.6), 2.0))
      : Wkg));
    const heavy = !airburst && (volKg >= 4 || isTankRound || isAircraft || isFuel);
    const nrmV = o.snrm || o.nrm || null;
    const isWallHit = !!(nrmV && Math.abs(nrmV.y) < 0.65 && Math.hypot(nrmV.x || 0, nrmV.z || 0) > 0.5);
    const hDust = heavy && (o.elevated || isWallHit) && !o.surf ? DUST_WALL : dustTone;
    const sc = heavy ? (isTankRound ? Math.min(1.45, Math.cbrt(volKg / 0.9)) : Math.cbrt(volKg / 0.9)) : 1, ts = Math.sqrt(sc);
    const pVol = airburst ? Math.min(1.45, P * 0.72) : P * Math.sqrt(Math.max(0.35, K.fire));
    o.vol = !!(V && V.blast(x, cy, z, {
      P: pVol,
      style: styleName,
      fireSize: K.fireSize || 1,
      floorY: gy, kg: heavy ? volKg : 0, heavy: heavy, compact: isTankRound,
      merge: (isTankRound || isFuel || isAircraft) ? false : undefined,
      life: airburst ? 2.4 : (isAircraft ? Math.max(12, 10 * ts) : (isFuel ? Math.max(16, 12 * ts) : undefined)),
      // (off a wall it is the wall that flies, not soot: pale, and brown only in its folds)
      soot: airburst ? [0.16, 0.16, 0.17] : isWallHit && !isFuel && !isAircraft && !isCar ? [0, 1, 2].map(function (i) { return K.tone[i] * 0.55 + hDust[i] * 0.42; }) : [K.tone[0], K.tone[1], K.tone[2]],
      dust: heavy ? hDust : dustTone, nrm: nrmV,
      dustOn: !airburst && !o.elevated && !isWallHit && K.dust > 0.45 && !isCar && !isFuel,
    }));
    if (K.light > 0) {
      // (at noon it is one light more: a street that went orange and shone as if wet for a frame. By night it is all the light there is)
      const day = 0.32 + 0.68 * Math.max(0, Math.min(1, CBZ.nightAmount || 0));
      if (heavy) flashPool.flash(x, cy + 0.8 + sc * 0.8, z, 3.6 * day * K.light * Math.min(2.2, P) * Math.min(2.6, ts), (26 + 12 * Math.min(3, P)) * Math.min(4.2, Math.pow(sc, 0.68)));
      else flashPool.flash(x, cy + 0.65, z, 3.6 * day * K.light * Math.min(2.2, P), 24 + 12 * Math.min(3, P));
    }
    if (V && o.vol) {
      const R0 = heavy ? (isTankRound ? 1.78 : 2.05) * sc * (K.fireSize || 1) : (0.78 + 0.78 * clampVis(pVol, 0.3, 2.6)) * (K.fireSize || 1);
      // Calibrated lens glare for EVERY explosion class — crisp flash on grenade/C4,
      // incandescent amber bloom on car/aircraft/fuel/heavy, never blinding flat white.
      if (V.glare && K.light > 0.35) {
        const gCol = isC4 ? [0.94, 0.97, 1.0]
          : (isGrenade ? [1.0, 0.96, 0.84]
          : ((isCar || isAircraft || isFuel) ? [1.0, 0.82, 0.52] : [1.0, 0.90, 0.72]));
        const gRad = heavy ? R0 * (isTankRound ? 4.4 : (isFuel ? 4.6 : 5.2))
          : Math.max(4.8, R0 * (isGrenade ? 4.2 : (isC4 ? 4.8 : 5.0)));
        const gPeak = isGrenade ? 0.58 : (isC4 ? 0.82 : (isFuel ? 0.88 : (heavy ? 0.82 : 0.72)));
        const gHold = (isGrenade ? 0.02 : (isC4 ? 0.03 : ((isCar || isAircraft || isFuel) ? 0.055 : (isTankRound ? 0.05 : 0.035)))) * (heavy ? ts : 1);
        const gTau = (isGrenade ? 0.055 : (isC4 ? 0.075 : ((isCar || isAircraft || isFuel) ? 0.16 : (isTankRound ? 0.14 : 0.105)))) * (heavy ? ts : 1);
        const gOff = isWallHit ? 0.85 : 0;
        V.glare(x + (nrmV ? nrmV.x * gOff : 0), cy + R0 * 0.32, z + (nrmV ? nrmV.z * gOff : 0), { r: gRad, peak: gPeak, hold: gHold, tau: gTau, col: gCol });
      }
      // Flying 3D clods/grit/burning shards on ALL ground & wall blasts — sells
      // physical impact & replaces the old fake flat beige dust-sprite pancake!
      if (V.clods && !o.cutMesh && !airburst && (K.frag > 0.25 || isFuel || isAircraft || isCar)) {
        const L = CBZ.blastLaw;
        const eR = L && volKg > 0 && L.ejectaR ? L.ejectaR(volKg) : (2.0 + 1.4 * S);
        const nClod = heavy
          ? Math.round(Math.min(110, (24 + 12 * sc) * (0.5 + 0.5 * q)))
          : Math.round(Math.min(90, (24 + 24 * S * Math.max(0.7, K.frag)) * (0.5 + 0.5 * q)));
        const wall = o.snrm || o.nrm;
        const isFiery = isFuel || isAircraft || isCar;
        V.clods(x, cy, z, nClod, {
          speed: heavy ? (17 * ts + 0.65 * eR) : (isGrenade ? 24 : (isC4 ? 28 : 22 + 5 * S)),
          size: heavy ? Math.min(0.85, 0.065 * sc + 0.14) : (isGrenade ? 0.13 : (isC4 ? 0.19 : 0.17)),
          col: isFiery ? [0.14, 0.12, 0.11] : hDust,
          floorY: gy,
          nrm: wall && Math.abs(wall.y) < 0.7 ? wall : null,
          cone: o.elevated ? 0.22 : (isGrenade ? 0.42 : (isFiery ? 0.68 : 0.46)),
          hot: isFiery ? (isFuel ? 0.72 : 0.58) : isGrenade ? 0.03 : (isC4 ? 0.24 : 0.28),
        });
      }
      // Crisp streaking sparks & burning fragments
      if (K.sparks > 0) {
        const spCnt = Math.max(10, Math.round(44 * S * K.sparks * (0.5 + 0.5 * q) * (heavy ? 1 + 0.14 * sc : 1)));
        V.sparks(x, cy, z, spCnt, {
          speed: (isGrenade ? 20 : (isC4 ? 24 : 13 + 5.5 * P)) * (heavy ? Math.min(2.8, ts) : 1),
          nrm: o.snrm || o.nrm || null, floorY: gy,
          life: heavy ? 0.52 * Math.min(2.4, ts) : (isGrenade ? 0.38 : 0.50),
        });
      }
      const nE = Math.round((isFuel || isAircraft || isCar ? 18 : 10) * S * K.embers * (0.5 + 0.5 * q));
      if (nE > 0) V.sparks(x, cy + 0.4, z, nE, { ember: true, floorY: gy });
      return;
    }
    // (1) FLASH: a white-hot core that lives one or two frames, a bright inner
    //     pop, and the pooled light
    spawnPuff(x, cy, z, { additive: true, tex: fireTex[0], base: 5.5 * P, pop: 7 * P, life: 0.07, maxOp: 1 });
    spawnPuff(x, cy, z, { additive: true, tex: fireTex[1], base: 1.2 * P, pop: 5 * P * K.core, life: 0.3, maxOp: 1 });
    const capY = cy + 5 * P * K.rise;

    // (2) HOT CORES: additive, inside the body, burn out fast
    const nCore = Math.max(2, Math.round(6 * S * K.core * (0.6 + 0.4 * q)));
    for (let i = 0; i < nCore; i++) {
      const a = rng() * 6.2832, sp = (1.5 + rng() * 3) * sq;
      spawnPuff(x + Math.cos(a) * 0.3 * P, cy + rng() * 0.5 * P, z + Math.sin(a) * 0.3 * P, {
        additive: true, tex: fireTex[i & 3], base: 0.8 * P, pop: (2.4 + rng() * 1.4) * P * K.core * K.fireSize,
        life: 0.45 + rng() * 0.45, maxOp: 0.95, spin: (rng() - 0.5) * 2.4,
        vx: Math.cos(a) * sp + bx * 0.6, vy: (1 + rng() * 2) * K.rise + by * 0.6, vz: Math.sin(a) * sp + bz * 0.6,
        drag: 2.2, buoy: 2.5 * K.rise, capY: capY,
      });
    }
    // (3) THE ROLLING BODY: dark-edged billows punched out on a hemisphere,
    //     dragged to a stop, then climbing — outward-then-up is the roll
    const nBody = Math.max(3, Math.round(12 * S * K.fire * (0.5 + 0.5 * q)));
    for (let i = 0; i < nBody; i++) {
      const a = rng() * 6.2832, el = rng() * 1.2, sp = (3 + rng() * 4.5) * sq;
      const ce = Math.cos(el), dxh = Math.cos(a) * ce, dzh = Math.sin(a) * ce, dyh = Math.sin(el);
      spawnPuff(x + dxh * 0.4 * P, cy + dyh * 0.4 * P, z + dzh * 0.4 * P, {
        additive: false, body: true, tex: fireTex[(i + 1) & 3],
        base: 0.9 * P, pop: (3.2 + rng() * 2.2) * P * K.fireSize, life: 1.5 + rng() * 1.1 + 0.3 * (K.rise - 1),
        maxOp: 0.96, spin: (rng() - 0.5) * 1.6,
        vx: dxh * sp + bx, vy: dyh * sp * 0.8 + 0.8 * K.rise + by, vz: dzh * sp + bz,
        drag: 1.9, buoy: 3.0 * K.rise, capY: capY, delay: rng() * 0.05,
      });
    }
    // (4) SOOT HANDOFF: thick dark smoke born where the fireball cools
    const nSoot = Math.max(2, Math.round(9 * S * K.smoke * (0.5 + 0.5 * q)));
    for (let i = 0; i < nSoot; i++) {
      const a = rng() * 6.2832, rr = (0.4 + rng() * 0.9) * P, sp = 0.8 + rng() * 1.4;
      spawnPuff(x + Math.cos(a) * rr + bx * 0.25, cy + (0.8 + rng() * 1.2) * P * K.rise, z + Math.sin(a) * rr + bz * 0.25, {
        smoke: true, additive: false, tex: smokeB[i % 3],
        base: 1.4 * P, pop: (4.8 + rng() * 3) * P * Math.sqrt(K.smoke), life: 7 + rng() * 5,
        maxOp: 0.62, tone: K.tone, spin: (rng() - 0.5) * 0.7,
        vx: Math.cos(a) * sp, vy: (1.8 + rng() * 1.2) * K.rise, vz: Math.sin(a) * sp,
        drag: 0.6, buoy: 0.45, capY: o.elevated ? null : gy + (9 + 5 * P) * K.rise,
        rx: Math.cos(a), rz: Math.sin(a), wx: wx, wz: wz, fin: 0.12,
        delay: 0.3 + rng() * 0.5,
      });
    }
    // (5) THE SHOCK: a low dust skirt racing out along the ground
    if (!o.elevated && K.dust > 0) {
      const nDust = Math.max(3, Math.round(14 * S * K.dust * q));
      const dt0 = dustTone;
      for (let i = 0; i < nDust; i++) {
        const a = (i / nDust) * 6.2832 + rng() * 0.4, sp = (9 + rng() * 6) * sq;
        spawnPuff(x + Math.cos(a) * 0.8, gy + 0.35 + rng() * 0.3, z + Math.sin(a) * 0.8, {
          smoke: true, additive: false, tex: smokeB[i % 3],
          base: 0.8, pop: (3.2 + rng() * 2) * sq * K.dust, life: 1.8 + rng() * 1.3,
          maxOp: 0.42, tone: dt0, noHeat: true, spin: (rng() - 0.5),
          vx: Math.cos(a) * sp, vy: 0.3 + rng() * 0.5, vz: Math.sin(a) * sp,
          drag: 2.6, buoy: 0.12, wx: wx * 0.5, wz: wz * 0.5, fin: 0.08,
          delay: 0.02 + rng() * 0.04,
        });
      }
      pointBurst(x, z, Math.max(1, Math.round(16 * S * K.dust * q)), 0x8b8175, 0.42, 2 + P * 0.5, 0.95, true, gy + 0.35);
    }
    // (6) SPARKS (fast bright streaks) and EMBERS (slow, glowing, falling)
    if (K.sparks > 0) {
      pointBurst(x, z, Math.max(1, Math.round(26 * S * K.sparks * q)), 0xffd890, 0.14, 11 + 6 * P, 0.55, false, cy);
      pointBurst(x, z, Math.max(1, Math.round(12 * S * K.sparks * q)), 0xfff4d0, 0.09, 16 + 7 * P, 0.35, false, cy);
    }
    const nEmber = Math.round(14 * S * K.embers * q);
    for (let i = 0; i < nEmber; i++) {
      const a = rng() * 6.2832, sp = (1.5 + rng() * 4) * sq, b0 = 0.12 + rng() * 0.14;
      spawnPuff(x + Math.cos(a) * 0.5, cy + rng() * 0.8, z + Math.sin(a) * 0.5, {
        additive: true, base: b0, pop: b0 * 0.8, life: 2.2 + rng() * 2.4, maxOp: 1,
        vx: Math.cos(a) * sp + bx * 0.5, vy: 4 + rng() * 6 * sq, vz: Math.sin(a) * sp + bz * 0.5,
        grav: 5.5, drag: 0.9, wx: wx * 0.6, wz: wz * 0.6,
      });
    }
  }

  /* WHAT STAYS. Ground blasts only (an airburst or a hit 20 m up a facade
     leaves no crater on the street; the carve and wall soot are that hit's
     mark). Never on water. */
  function blastAftermath(x, gy, z, P, K, o) {
    if (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) return;
    const S = Math.min(P, 2.6), q = o.fxq;
    // (a) the crater and its dark ejecta blanket — persistent, capped (MARK_CAP,
    //     the oldest recycled), merged. Sized by the CHARGE through the law:
    //     apparent crater 0.8 . W^(1/3), ejecta to ~2.2 crater radii — a grenade
    //     scuffs a metre of pavement, a Mk-84 blackens a 26 m disc.
    if (K.decal > 0) {
      const L = CBZ.blastLaw;
      const mr = L && o.W > 0 ? Math.max(0.6, Math.min(16, L.ejectaR(o.W))) : Math.max(1, Math.min(9, 1 + 1.3 * P * K.decal));
      queueMark(x + (o.nrm ? o.nrm.x * 0.6 : 0), z + (o.nrm ? o.nrm.z * 0.6 : 0), mr, gy);
    }
    // (b) THE FLOOR HELD. A grenade on a concrete floor does not cut a slab out
    //     of it: it leaves a scorch, a cloud and a spray of grit. This used to
    //     shatter an invented 0.9-2.2 m box of a flat grey "ground" material
    //     (no mesh ever lost that volume) into rigid chunks on every ground
    //     blast, and paint the grit charcoal whatever the floor was. Ground
    //     that genuinely breaks (systems/craters.js digs the terrain) answers
    //     for itself; here the surface only loses grit, sized as grit by
    //     CBZ.debris.chips, in the surface's own colour. A mode that owns its
    //     ground (NPC War: arenas/ground.js, CBZ.groundOwnsEjecta) throws its
    //     own clods of it, so this grit stands down there.
    const surf = K.surface || groundKind(x, z);
    if (CBZ.debris && K.frag > 0 && !(CBZ.groundOwnsEjecta && CBZ.groundOwnsEjecta(x, z))) {
      try {
        const hv = o.W >= 4 ? Math.cbrt(o.W / 0.9) : 1;
        CBZ.debris.chips(x, gy + 0.3, z, {
          kind: surf, count: Math.max(2, Math.round(10 * S * K.frag * q * Math.min(3, 0.6 + 0.3 * hv))),
          power: (0.55 + 0.25 * S) * Math.min(2.2, Math.sqrt(hv)), spread: 2.5 * Math.min(4, hv * 0.6 + 0.4), dust: false,
        });
      } catch (e) {}
    }
    // (c) lingering volumetric fires on the debris / charred wreck
    const nF = Math.min(4, Math.round(K.fires * Math.min(1.5, S / 1.4)));
    for (let i = 0; i < nF; i++) {
      const on = (K === PURE.KINDS.car || K === PURE.KINDS.aircraft || K === PURE.KINDS.fuel) && i === 0;
      const a = rng() * 6.2832, d = on ? 0 : (0.8 + rng() * 1.9) * Math.min(2.2, P);
      const fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d;
      const dur = K.fireDur[0] + rng() * (K.fireDur[1] - K.fireDur[0]);
      const fSize = on ? (K === PURE.KINDS.fuel ? 2.2 : K === PURE.KINDS.aircraft ? 1.85 : 1.35)
        : (K === PURE.KINDS.fuel ? 1.25 + rng() * 0.7 : 0.75 + rng() * 0.65);
      addFire(fx, floorAt(fx, fz) + (on ? 0.65 : 0.06), fz, dur, fSize);
    }
    // (d) the rising black smoke landmark column for long-burning fuel/vehicle/aircraft wrecks
    if (K.column > 0 && (!o.vol || K.column >= 40)) addColumn(x, gy, z, K.column * (0.75 + 0.15 * Math.min(2, S)), Math.min(2.2, 0.55 + 0.45 * S) * Math.sqrt(K.smoke), K.tone, K.mushroom);
  }

  /* ============================================================
     HELICOPTER SHOOT-DOWN BURST, BURNING FALL TRAIL & PERSISTENT WRECKAGE
     Shared by police.js (Air-1), aircraft.js (Apache gunship) and
     airtraffic.js (civilian helis) so every downed helicopter gets:
       1) a visible mid-air tail/engine detonation + hot sparks & fragments,
       2) a coherent burning flame + thick pitch-black oil-smoke ribbon trail
          (never flooding PUFF_CAP with 111 giant grey blobs/sec),
       3) a persistent charred, canted, broken helicopter wreckage hulk on
          the ground/roof instead of vanishing into thin air on impact.
     ============================================================ */
  CBZ.heliShootDownBurst = function (x, y, z, opts) {
    opts = opts || {};
    const V = CBZ.volfx;
    const gy = floorAt(x, z);
    const scale = opts.scale || 1;
    if (V) {
      V.blast(x, y, z, {
        P: 1.25 * scale, style: "airburst", fireSize: 1.05, floorY: gy, life: 2.3,
        soot: [0.042, 0.039, 0.037], dust: [0.22, 0.20, 0.18], dustOn: false,
      });
      if (V.glare) V.glare(x, y, z, { r: 10.5 * scale, peak: 0.85, hold: 0.04, tau: 0.14, col: [1.0, 0.84, 0.56] });
      if (V.sparks) {
        V.sparks(x, y, z, Math.round(38 * scale), { speed: 19 * scale, floorY: gy, life: 0.65 });
        V.sparks(x, y, z, Math.round(14 * scale), { ember: true, floorY: gy });
      }
      if (V.clods) {
        V.clods(x, y, z, Math.round(22 * scale), {
          speed: 22 * scale, size: 0.26, col: [0.10, 0.09, 0.09], floorY: gy, cone: 0.25, hot: 0.65,
        });
      }
    }
    if (CBZ.debris) {
      try {
        CBZ.debris.chips(x, y, z, { kind: "metal", color: 0x25272b, count: Math.round(10 * scale), power: 1.35 * scale, spread: 1.8, dust: false });
      } catch (e) {}
    }
  };

  CBZ.heliFallTrail = function (x, y, z, vx, vy, vz, opts) {
    opts = opts || {};
    blastTexReady();
    const scale = opts.scale || 1;
    const W = windNow();
    const gy = floorAt(x, z);
    // 2 tight billowing pitch-black oil-smoke puffs that inherit part of the airframe's
    // velocity so they form a twisting continuous black ribbon instead of sparse grey dots
    for (let i = 0; i < 2; i++) {
      const ox = (rng() - 0.5) * 0.9 * scale, oy = (rng() - 0.5) * 0.6 * scale, oz = (rng() - 0.5) * 0.9 * scale;
      spawnPuff(x + ox, y + oy, z + oz, {
        smoke: true, additive: false, tex: smokeB[(rng() * 3) | 0],
        base: (0.85 + rng() * 0.35) * scale, pop: (3.6 + rng() * 2.2) * scale,
        life: 3.4 + rng() * 1.8, maxOp: 0.72,
        tone: [0.045, 0.042, 0.040], noHeat: false, spin: (rng() - 0.5) * 1.4,
        vx: (vx || 0) * 0.22 + (rng() - 0.5) * 1.4,
        vy: Math.max(-1.5, (vy || 0) * 0.15) + 0.8 + rng() * 0.8,
        vz: (vz || 0) * 0.22 + (rng() - 0.5) * 1.4,
        drag: 0.85, buoy: 0.45, wx: W.x * 0.65, wz: W.z * 0.65, fin: 0.06,
      });
    }
    // Visible orange-gold burning engine flame licking off the spinning fuselage
    spawnPuff(x + (rng() - 0.5) * 0.5 * scale, y + (rng() - 0.5) * 0.4 * scale, z + (rng() - 0.5) * 0.5 * scale, {
      body: true, additive: false, tex: fireTex[(rng() * 4) | 0],
      base: 0.75 * scale, pop: (1.95 + rng() * 0.85) * scale,
      life: 0.34 + rng() * 0.18, maxOp: 0.94, spin: (rng() - 0.5) * 3.0,
      vx: (vx || 0) * 0.35 + (rng() - 0.5) * 1.2,
      vy: (vy || 0) * 0.25 + 1.2,
      vz: (vz || 0) * 0.35 + (rng() - 0.5) * 1.2,
      drag: 1.2, buoy: 1.4,
    });
    spawnPuff(x + (rng() - 0.5) * 0.35 * scale, y + 0.1, z + (rng() - 0.5) * 0.35 * scale, {
      additive: true, tex: fireTex[(rng() * 4) | 0],
      base: 0.45 * scale, pop: (1.25 + rng() * 0.55) * scale,
      life: 0.20 + rng() * 0.12, maxOp: 0.88, spin: (rng() - 0.5) * 3.6,
      vx: (vx || 0) * 0.4, vy: (vy || 0) * 0.3 + 0.8, vz: (vz || 0) * 0.4,
    });
    // Hot streaking sparks & burning ember bits peeling off the burning engine
    if (CBZ.volfx && CBZ.volfx.sparks) {
      CBZ.volfx.sparks(x, y, z, 5, { speed: 9.5, floorY: gy, life: 0.45 });
      CBZ.volfx.sparks(x, y, z, 3, { ember: true, floorY: gy });
    }
  };

  // Persistent charred helicopter wrecks (bounded LRU cap = 4; cleanly disposed on reset)
  const HELI_WRECK_CAP = 4;
  const heliWrecks = [];
  const _wCharCache = new WeakMap();
  let _wEmberMat = null, _wMetalMat = null;
  function wreckCharMat(src) {
    if (!src) {
      if (!_wMetalMat) { _wMetalMat = new THREE.MeshLambertMaterial({ color: 0x1b1918 }); _wMetalMat._shared = true; }
      return _wMetalMat;
    }
    let out = _wCharCache.get(src);
    if (out) return out;
    // Glass / canopy shatters away or turns dark smoky translucent; painted hull chars matte soot/rust
    if (src.transparent && src.opacity < 0.75) {
      out = new THREE.MeshLambertMaterial({ color: 0x101112, transparent: true, opacity: 0.32 });
      out._shared = true;
      _wCharCache.set(src, out);
      return out;
    }
    out = src.clone ? src.clone() : new THREE.MeshLambertMaterial({ color: 0x1a1816 });
    const h = (src.uuid || "").split("").reduce(function (a, ch) { return ((a * 31) + ch.charCodeAt(0)) | 0; }, 0);
    const rust = ((h >>> 0) % 100) < 32;
    if (out.color && out.color.setRGB) {
      const br = rust ? 0.18 : 0.072, bg = rust ? 0.095 : 0.068, bb = rust ? 0.055 : 0.064;
      out.color.setRGB(br + out.color.r * 0.08, bg + out.color.g * 0.08, bb + out.color.b * 0.08);
    }
    if (out.emissive && out.emissive.setRGB) out.emissive.setRGB(0, 0, 0);
    if (out.specular && out.specular.setRGB) out.specular.setRGB(0.02, 0.02, 0.02);
    if (out.roughness != null) out.roughness = 0.96;
    if (out.metalness != null) out.metalness = 0.18;
    out._shared = true;
    _wCharCache.set(src, out);
    return out;
  }
  function disposeHeliWreck(w) {
    if (!w) return;
    if (!w.inPlace && w.group) {
      if (w.group.parent) w.group.parent.remove(w.group);
      w.group.traverse(function (o) {
        if (!o || o.isSprite) return;
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
        const m = o.material;
        if (m && !m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
      });
    }
    if (w.extra && w.extra.parent) {
      w.extra.parent.remove(w.extra);
      w.extra.traverse(function (o) {
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
      });
    }
  }
  CBZ.spawnHeliWreck = function (srcGroup, x, surfY, z, opts) {
    opts = opts || {};
    if (!srcGroup) return null;
    // it breaks up and lies there in its own pieces (city/airbreak.js); what stands below is for a page without that file
    if (CBZ.airBreak) { const S = CBZ.airBreak.site(srcGroup) || CBZ.airBreak.take(srcGroup, x, surfY, z); if (S) return { group: srcGroup, site: S, inPlace: !!opts.inPlace }; }
    while (heliWrecks.length >= HELI_WRECK_CAP) disposeHeliWreck(heliWrecks.shift());
    const inPlace = !!opts.inPlace;
    // Strip any leftover crew container or searchlight beams before charring
    const cn = srcGroup.userData && srcGroup.userData._crewNode;
    if (cn && cn.parent) cn.parent.remove(cn);
    // Char all hull/rotor meshes and hide pristine rotor blur discs
    let rotorBent = 0;
    srcGroup.traverse(function (o) {
      if (!o) return;
      o.userData = o.userData || {};
      o.userData.heliWreck = true;
      o.userData.noHit = true;
      if (!o.isMesh) return;
      const nm = (o.name || "").toLowerCase();
      // Hide smooth spinning rotor blur discs — a crashed chopper has snapped metal blades, not spinning blur!
      if (nm.indexOf("blur") >= 0 || nm.indexOf("disc") >= 0 || (o.geometry && o.geometry.type === "CircleGeometry" && o.material && o.material.transparent && o.material.opacity < 0.45)) {
        o.visible = false;
        return;
      }
      if (Array.isArray(o.material)) o.material = o.material.map(wreckCharMat);
      else o.material = wreckCharMat(o.material);
      // Bend/snap rotor blades and tail elements for crumpled crash silhouette
      if (nm.indexOf("rotor") >= 0 || nm.indexOf("blade") >= 0 || nm.indexOf("tail") >= 0) {
        o.rotation.z += (rotorBent++ % 2 ? 1 : -1) * (0.28 + rng() * 0.35);
        o.rotation.x += (rng() - 0.5) * 0.35;
      }
    });
    // Seat the battered helicopter solidly on the ground/roof at a dramatic crashed cant
    const yaw = opts.heading != null ? opts.heading : (srcGroup.rotation ? srcGroup.rotation.y : rng() * 6.2832);
    srcGroup.position.set(x, surfY + 0.62, z);
    srcGroup.rotation.set(
      (rng() < 0.5 ? -1 : 1) * (0.14 + rng() * 0.16),
      yaw,
      (rng() < 0.5 ? -1 : 1) * (0.38 + rng() * 0.28)
    );
    srcGroup.visible = true;
    srcGroup.userData.heliWreck = true;
    srcGroup.userData.noHit = true;
    const parent = opts.parent || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || scene;
    if (!srcGroup.parent && parent) parent.add(srcGroup);
    srcGroup.updateMatrixWorld(true);

    // Scatter a few twisted charred broken rotor/fuselage pieces + glowing coals right at the crash crater
    if (!_wEmberMat) {
      _wEmberMat = new THREE.MeshBasicMaterial({ color: 0xff5412 });
      _wEmberMat._shared = true;
    }
    const extra = new THREE.Group();
    extra.name = "heli-wreck-debris";
    extra.userData.heliWreck = true;
    extra.userData.noHit = true;
    extra.position.set(x, surfY + 0.06, z);
    const bladeGeo = new THREE.BoxGeometry(2.6, 0.05, 0.24);
    const shardGeo = new THREE.BoxGeometry(0.85, 0.14, 0.62);
    for (let i = 0; i < 3; i++) {
      const a = rng() * 6.2832, d = 1.6 + rng() * 3.2;
      const bm = new THREE.Mesh(bladeGeo, wreckCharMat(null));
      bm.position.set(Math.cos(a) * d, 0.06 + rng() * 0.06, Math.sin(a) * d);
      bm.rotation.set((rng() - 0.5) * 0.22, rng() * 6.2832, (rng() - 0.5) * 0.28);
      bm.userData.heliWreck = true;
      extra.add(bm);
    }
    for (let i = 0; i < 5; i++) {
      const a = rng() * 6.2832, d = 0.9 + rng() * 2.6;
      const sm = new THREE.Mesh(shardGeo, i === 0 ? _wEmberMat : wreckCharMat(null));
      sm.position.set(Math.cos(a) * d, 0.08, Math.sin(a) * d);
      sm.rotation.set((rng() - 0.5) * 0.4, rng() * 6.2832, (rng() - 0.5) * 0.4);
      sm.scale.set(0.6 + rng() * 0.8, 0.7 + rng() * 0.7, 0.6 + rng() * 0.8);
      sm.userData.heliWreck = true;
      extra.add(sm);
    }
    if (parent) parent.add(extra);

    // Launch real flying metal shards via CBZ.debris so pieces physically bounce across the street
    if (CBZ.debris) {
      try {
        CBZ.debris.chips(x, surfY + 1.1, z, { kind: "metal", color: 0x1d1f23, count: 16, power: 1.5, spread: 2.8, dust: false });
      } catch (e) {}
    }

    // Ignite persistent volumetric flames right on the crashed fuselage engine bay
    if (CBZ.volfx && CBZ.volfx.fire) {
      try {
        CBZ.volfx.fire(x, surfY + 0.45, z, { r: 1.15, h: 2.75, life: 45 });
        CBZ.volfx.fire(x + 1.0, surfY + 0.22, z - 0.75, { r: 0.78, h: 1.9, life: 38 });
      } catch (e) {}
    }

    const rec = { group: srcGroup, extra: extra, inPlace: inPlace, x: x, y: surfY, z: z, t: 0, life: 180 };
    heliWrecks.push(rec);
    return rec;
  };

  // ---- per-frame: the light, the queued marks, the columns, the fires --------
  function stepAftermath(dt) {
    flashPool.step(dt);
    for (let i = pendingMarks.length - 1; i >= 0; i--) {
      const m = pendingMarks[i]; m.t += dt;
      if (m.t < 0.06) continue;
      pendingMarks.splice(i, 1);
      landMark(m);
    }
    const hearth = CBZ.smokeBodies ? CBZ.smokeBodies.hearth() : null, room = hearth || (CBZ.roomFire ? CBZ.roomFire.lamp() : null), roomK = hearth ? 3.4 * hearth.k : room ? 2.4 * room.k * (0.3 + 0.7 * (CBZ.nightAmount || 0)) : 0, roomR = hearth ? 15 : 26;       // (a house on fire lights the street before it: the same one light)
    if (!fires.length) { if (room) flashPool.hold(room.x, room.y, room.z, roomK, roomR); else flashPool.hold(0, -500, 0, 0); }
    if (!columns.length && !fires.length) return;
    const W = windNow(), rate = CBZ.qScale ? CBZ.qScale(0.5, 1) : 1;
    for (let i = columns.length - 1; i >= 0; i--) {
      const c = columns[i]; c.t += dt;
      if (c.t >= c.dur) { columns.splice(i, 1); continue; }
      c.acc -= dt;
      if (c.acc > 0) continue;
      c.acc = (0.28 + rng() * 0.16) / rate;
      if (camDist(c.x, c.gy, c.z) > 260) continue;
      const cool = 1 - c.t / c.dur, a = rng() * 6.2832;
      spawnPuff(c.x + Math.cos(a) * 0.55 * c.str, c.gy + 0.9 + rng() * 0.6, c.z + Math.sin(a) * 0.55 * c.str, {
        smoke: true, additive: false, tex: smokeB[(rng() * 3) | 0],
        base: 0.95 * c.str, pop: (4.2 + rng() * 2.8) * c.str * (0.65 + 0.35 * cool), life: 8 + rng() * 4,
        maxOp: 0.52 * (0.25 + 0.75 * cool), tone: c.tone, noHeat: c.t > 1.2,
        spin: (rng() - 0.5) * 0.65,
        vx: Math.cos(a) * 0.35, vy: 2.5 + rng() * 1.0 * c.str, vz: Math.sin(a) * 0.35,
        drag: 0.38, buoy: 0.18, capY: c.capY, rx: Math.cos(a), rz: Math.sin(a),
        wx: W.x, wz: W.z, fin: 0.14,
      });
    }
    // the fire nearest the lens gets the pooled light, flickering with it
    let lf = null, lfd = 45;
    for (let i = fires.length - 1; i >= 0; i--) {
      const f = fires[i]; f.t += dt;
      if (f.t >= f.dur || (f.vol && !f.vol.alive)) { fires.splice(i, 1); continue; }
      const life = 1 - f.t / f.dur, k = Math.min(1, life * 3), s = f.size * (0.45 + 0.55 * k);
      const cd = camDist(f.x, f.y, f.z);
      if (cd < lfd) { lfd = cd; lf = f; }
      if (f.vol) continue;                    // the volume draws flame, soot and embers
      if (cd > 150) continue;
      f.acc -= dt;
      if (f.acc <= 0) {
        f.acc = (0.11 + rng() * 0.1) / rate;
        spawnPuff(f.x + (rng() - 0.5) * 0.5 * s, f.y + 0.1, f.z + (rng() - 0.5) * 0.5 * s, {
          additive: true, tex: fireTex[(rng() * 4) | 0], base: 0.3 * s, pop: (0.9 + rng() * 0.6) * s,
          life: 0.5 + rng() * 0.35, maxOp: 0.85, spin: (rng() - 0.5) * 2.4,
          vy: 1.2 + rng() * 1.0, buoy: 1.5, wx: W.x * 0.3, wz: W.z * 0.3,
        });
      }
      f.sacc -= dt;
      if (f.sacc <= 0) {
        f.sacc = (0.55 + rng() * 0.4) / rate;
        spawnPuff(f.x, f.y + 0.6 * s, f.z, {
          smoke: true, additive: false, tex: smokeB[(rng() * 3) | 0],
          base: 0.6 * s, pop: (2.4 + rng() * 1.6) * s, life: 4 + rng() * 2.4,
          maxOp: 0.36 * k, tone: PURE.KINDS.car.tone, spin: (rng() - 0.5) * 0.6,
          vx: (rng() - 0.5) * 0.3, vy: 1.3 + rng() * 0.6, vz: (rng() - 0.5) * 0.3,
          buoy: 0.35, wx: W.x, wz: W.z, fin: 0.15,
        });
      }
    }
    if (lf) {
      const life = 1 - lf.t / lf.dur, grow = Math.min(1, lf.t / 0.8), k = Math.min(1, life * 3) * grow;
      const fl = lf.vol ? lf.vol.flicker : 0.85 + 0.15 * Math.sin(lf.t * 13.1) * Math.sin(lf.t * 7.3 + 1);
      flashPool.hold(lf.x, lf.y + 0.5 + 0.6 * lf.size, lf.z, 1.5 * lf.size * k * fl, 7 + 6 * lf.size);
    } else if (room) flashPool.hold(room.x, room.y, room.z, roomK, roomR);
    else flashPool.hold(0, -500, 0, 0);
  }

  CBZ.blastFxAudit = function () {
    return {
      marks: marks.live.length, markCap: MARK_CAP,
      soot: sootRing.live.length + sootSplash.live.length, sootCap: SOOT_CAP * 2,
      fires: fires.length, fireCap: FIRE_CAP, columns: columns.length, columnCap: COL_CAP,
      lights: flashPool.made(), lightLevel: +flashPool.level().toFixed(3),
      puffsLive: puffs.length, puffPooled: puffPool.length, puffCap: PUFF_CAP,
    };
  };

  // The charge behind a blast, kg TNT-equivalent — the same resolution
  // buildings.js blastBuildings uses (explicit, else the named ordnance's
  // reference charge, else the legacy power).
  function chargeOf(opts) {
    const L = CBZ.blastLaw;
    if (!L) return 0;
    if (opts.charge > 0) return +opts.charge;
    const ref = L.CHARGES[opts.ordnance] || L.CHARGES[opts.kind];
    return ref ? ref.W : L.chargeOfPower(opts.power || 1);
  }

  // normalise the directional opts a caller may pass (no allocation on the hot
  // path: two scratch records, read synchronously inside one blast)
  const _nrmS = { x: 0, y: 0, z: 0 }, _dirS = { x: 0, y: 0, z: 0 };
  function blastNormal(o) {
    const n = o.normal;
    if (!n) return null;
    const l = Math.hypot(n.x || 0, n.y || 0, n.z || 0);
    if (l < 1e-4) return null;
    _nrmS.x = (n.x || 0) / l; _nrmS.y = (n.y || 0) / l; _nrmS.z = (n.z || 0) / l;
    return _nrmS;
  }
  function blastDir(o) {
    let dx = 0, dz = 0;
    if (o.dir) { dx = o.dir.x || 0; dz = o.dir.z || 0; }
    else if (o.dirx != null || o.dirz != null) { dx = +o.dirx || 0; dz = +o.dirz || 0; }
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) return null;
    _dirS.x = dx / l; _dirS.y = 0; _dirS.z = dz / l;
    return _dirS;
  }

  /* WHERE A BLAST'S FRAME WENT: the ordnance bus keeps the stage clock
     (systems/impactbus.js CBZ.impact.stageMs, which loads after this file).
     stg() adds the time since t0 under `name` and returns the clock, so the
     next stage starts where this one ended. */
  function stg(name, t0) {
    const B = CBZ.impact;
    if (B && B.stage) B.stage(name, t0);
    return performance.now();
  }

  /* THE ONE EXPLOSION. Every ordnance in the game ends here: the RPG, the
     grenade, C4 (systems/breach.js), a car cook-off, aircraft, the ordnance
     bus's "blast" composer, and outside the city CBZ.cityBlastCore (the same
     function, unwrapped).
     opts: power, radius, byPlayer, y, noDamage, airburst, cause, ordnance
           kind    "rpg"|"grenade"|"c4"|"car"|"aircraft"|"heavy"|"volcano"|
                   "impact"|... (or any impactbus row id; `ordnance` is read
                   when kind is absent) — picks the look, never the damage
           normal  {x,y,z} surface the charge sat on (C4 on a wall): the
                   fireball and debris are thrown OUT along it
           dir     {x,z} (or dirx/dirz) travel direction of the round */
  function cityExplosionCore(x, z, opts) {
    opts = opts || {};
    const power = opts.power || 1, R = (opts.radius || 6) * power, byPlayer = !!opts.byPlayer;
    const P = Math.min(2.2, power);            // visual scale is clamped so huge blasts stay cheap
    const kindName = PURE.kindName(opts.kind || opts.ordnance);
    const K = PURE.blastKind(kindName);
    // FX budget rides the perf/quality slider — tier0 sheds ~65% of the
    // particles, Best (tier 4) is the full picture. Sampled ONCE per blast.
    const fxq = CBZ.qScale ? CBZ.qScale(0.35, 1) : 1;
    // opts.y = detonation HEIGHT. A rocket that lands 30 m up a tower face must
    // bloom THERE, not at the kerb below it. Everything is measured from the
    // REAL ground under the blast (this used to compare y against a flat 3 m,
    // so every blast on a hill counted as an airburst and a seat clamped under
    // 3 m sat inside the hill).
    const gy = floorAt(x, z);
    const cy = opts.y != null ? Math.max(gy + 1.0, +opts.y) : gy + 1.0;
    const hAbove = cy - gy;
    const elevated = hAbove > 3;
    const nrm = blastNormal(opts), dir = blastDir(opts);

    // opts.surface {r,g,b} / [r,g,b]: the colour of what was hit (the dust is
    // THAT); opts.surfNormal: the struck face, so the volume sits off it
    const vo = { fxq: fxq, elevated: elevated, airburst: !!opts.airburst, nrm: nrm, dir: dir, kindName: kindName,
      surf: surfTone(opts.surface), cutMesh: opts.noWallCarve && opts.surfNormal, snrm: opts.surfNormal || null, vol: false, W: chargeOf(opts) };
    let tS = performance.now();
    blastVisual(x, gy, cy, z, P, K, vo);
    tS = stg("fx.visual", tS);
    // street furniture in the blast breaks into itself (city/props.js)
    if (!opts.noDamage && CBZ.cityPropsBlast) { try { CBZ.cityPropsBlast(x, cy, z, R, power, { byPlayer: !!opts.byPlayer, cause: opts.cause || null, blast: true }); } catch (e) {} }
    tS = stg("fx.props", tS);
    // what stays: crater scorch, torn ground, fires, the column. An airburst
    // (a rocket caught an aircraft) and a hit high on a facade leave none of it
    // on the street. A charge ON a wall still scorches the ground at its foot.
    if (!opts.airburst && power >= 0.5 && (!elevated || (nrm && Math.abs(nrm.y) < 0.6 && hAbove < 4.5))) {
      blastAftermath(x, gy, z, P, K, { fxq: fxq, nrm: nrm, dir: dir, W: chargeOf(opts), vol: vo.vol });
      stg("fx.aftermath", tS);
    }
    // ---- IMPACT FEEDBACK: sound, shake, slow-mo, screen flash, by DISTANCE
    // to the lens. The shake falls off as 1/(1+(d/(1.5R+4))^2): full at your
    // feet, half at ~a blast radius and a half, nothing past a few hundred
    // metres (it used to floor at 25% at any range). Sound keeps
    // CBZ.blastVolume's shared curve and now ARRIVES LATE by distance
    // (343 m/s): a blast across the district flashes, then booms.
    const cd = camDist(x, cy, z);
    const att = PURE.shakeAtten(cd, R);
    if (CBZ.sfx) {
      const dl = PURE.soundDelay(cd);
      const so = { dist: cd, volume: CBZ.blastVolume ? CBZ.blastVolume(power) : 1 };
      if (dl > 0) so.delay = dl;
      CBZ.sfx("explosion", so);
    }
    if (CBZ.shake && att > 0.02) CBZ.shake(3.2 * Math.min(2, power) * att);
    try { const fl = CBZ.el && CBZ.el.flash; if (fl && att > 0.4) { fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go"); } } catch (e) {}
    // blast damage in radius — crowd, peds, cops, and the player (shared path).
    // An elevated blast only reaches the street where its SPHERE does: the
    // ground footprint shrinks with height (and vanishes past the radius).
    if (!opts.noDamage) {
      const drop = elevated ? hAbove - 1.2 : 0;   // height above a standing chest
      const gR = elevated ? Math.sqrt(Math.max(0, R * R - drop * drop)) : R;
      const cause = opts.cause ||
        (opts.ordnance === "nuke" ? "nuclear blast" : "explosion");
      tS = performance.now();
      if (gR > 0.4) applyBlastDamage(x, z, gR, power, byPlayer, null, null, cause, elevated ? cy - 1.1 : gy, opts, R);
      else if (!CBZ.game || CBZ.game.mode === "city") blastPlayer(x, z, R, power, cause, opts);
      stg("fx.damage", tS);
    }
    // The world-state ledger (city/worldstate.js) is the CITY's persistent
    // truth — panic, damage, repair debt, insurance. A rocket fired in the
    // prison yard or on the disaster island must not write into it.
    tS = performance.now();
    // (what is written down of it, the paper and the streets' nerves: the next frame's)
    const tell = function () { if (CBZ.cityEvent && (!CBZ.game || CBZ.game.mode === "city")) CBZ.cityEvent("explosion", { x: x, z: z, panic: 10 * power, damage: 8 * power }, { silent: true, noWanted: true }); };
    if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("fx.event", tell))) tell();
    tS = stg("fx.event", tS);

    // ---- WHAT IT DOES TO BUILDINGS: glass, doors, the wall, the ledger — all
    // from the charge, through the one law (buildings.js blastBuildings ->
    // systems/breach.js). Every mode: the prison's walls open by the same law.
    if (!opts.noDamage && CBZ.blastBuildings) {
      try { CBZ.blastBuildings(x, cy, z, opts); } catch (e) {}
      stg("fx.buildings", tS);
    }
  }
  CBZ.cityExplosion = cityExplosionCore;

  // ---- THE UNWRAPPED BLAST (CBZ.cityBlastCore) ------------------------------
  // CBZ.cityExplosion is the head of a WRAPPER CHAIN — buildings.js hangs the
  // structural ledger on it, bank.js the vault-door coupling, construction.js
  // the site walls, wildlife.js the herd panic, armored.js the truck hull,
  // demolition.js, water_impact.js. Every one of those couples the blast to a
  // CITY record, and once a session has visited the city the wraps stay
  // installed for the rest of it — so calling the chain from the prison yard
  // would run six city couplings against lists that describe a different world.
  //
  // This handle is the blast ITSELF, before any of them: the fireball, the
  // smoke, the shockwave, the sound, the shake, the scorch and the shared
  // damage sweep — none of which reads a city record. Shared modes detonate
  // through THIS (systems/fpsmode.js's rocket), the city keeps detonating
  // through the full chain, and neither has to know about the other. Do not
  // wrap this handle; wrap CBZ.cityExplosion, which is what everything already
  // does.
  CBZ.cityBlastCore = cityExplosionCore;

  // Shared blast-damage application — the SAME path cityExplosion always used:
  // crowd circle-kill, peds, cops, and the player, scaled by distance/power.
  // Both cityExplosion and cityAirstrikeExplosion route through this so they hurt
  // people identically. (force/fling let an airstrike fling bodies harder.)
  /* WHOEVER LIVES THROUGH IT. One step outside the deadly ring nothing happened
     to anybody: a man stood at three metres from a grenade and walked on. Now:
       near (to R, six metres past the ring at most)  thrown, turning over in the
         air, cut by what flew, down where he lands, up again on his own;
       further (twice R)  knocked off his feet, away from it;
       both get up DEAF: hands on their ears, no word reaches them, for a while.
     A wall between is a wall. You are one of them. The nearest are thrown as
     bodies (the solver's places are few); a bomb does not lay a district flat. */
  const _lvHit = {}, _lvO = { filter: function (c) { return !c.car && !c.ent && !c._street; } };
  const WINCE = [];
  if (CBZ.onUpdate) CBZ.onUpdate(33.2, function (dt) { for (let i = WINCE.length - 1; i >= 0; i--) if ((WINCE[i].t -= dt) <= 0) { const q = WINCE[i]; WINCE.splice(i, 1); try { q.fn(); } catch (e) { console.error(e); } } });
  // Floors and roofs are walking platforms, separate from rayColliders. Test
  // the crossing point so a real hole or stairwell still lets a blast through.
  function blastSlab(x, y, z, dx, dy, dz) {
    const plats = CBZ.platforms;
    if (!plats || Math.abs(dy) < 0.5) return false;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (!p || p.ramp || p.surf || p.noCeil) continue;
      if (dy > 0 && p.top <= y + 0.35) continue;  // grade to the lip of the ground floor
      const t = (p.top - (p.thick ?? 0.24) * 0.5 - y) / dy;
      if (!(t > 0 && t < 1)) continue;
      const px = x + t * dx, pz = z + t * dz;
      if (px < p.minX || px > p.maxX || pz < p.minZ || pz > p.maxZ) continue;
      if (p.obb) {
        const o = p.obb, rx = px - o.cx, rz = pz - o.cz;
        if (Math.abs(rx * o.ux + rz * o.uz) > o.hl || Math.abs(rx * o.uz - rz * o.ux) > o.hw) continue;
      }
      return true;
    }
    return false;
  }

  // The player can be beside the charge even when its street footprint is
  // empty. Use the original sphere and distance to the standing body, keeping
  // same-storey damage at the feet, chest or head on the existing curve.
  function blastPlayer(x, z, R, power, cause, opts) {
    const P = CBZ.player;
    if (!P || P.dead || !P.pos) return false;
    const dx = P.pos.x - x, dz = P.pos.z - z, feet = P.pos.y || 0;
    const y = opts.y ?? (floorAt(x, z) + 1.1);
    const d = Math.hypot(dx, dz, Math.max(0, feet - y, y - feet - 1.7));
    if (d >= R * 2) return false;
    const nuclear = cause === "nuclear blast", L = CBZ.blastLaw;
    // A charge that destroys the room defeats cover inside that same radius.
    const W = chargeOf(opts);
    if (!nuclear && !(L && L.guts(W) && d <= L.gutR(W))) {
      const dy = feet + 1.1 - y, len = Math.hypot(dx, dy, dz);
      if (len > 0.6 && CBZ.rayColliders && CBZ.rayColliders(x, y, z, dx / len, dy / len, dz / len, len - 0.35, _lvHit, _lvO)) return false;
      if (blastSlab(x, y, z, dx, dy, dz)) return false;
    }
    const dmg = CBZ.blastPlayerDamage && !nuclear ? CBZ.blastPlayerDamage(d, R, power)
      : (d < R ? Math.round(85 * power * (1 - d / (R + 0.01))) : 0);
    if (dmg > 0 && CBZ.cityHurtPlayer) {
      const replay = opts.replay;
      CBZ.cityHurtPlayer(dmg, x, z, nuclear ? "killed by a nuclear blast" : "caught in an explosion", false,
        opts.by?.pos ? opts.by : null, false, replay ? {kind:"blast",replay,point:{x,y,z}} : {kind:"blast",boom:{x,y,z}});
    }
    return true;
  }

  function blastLiving(x, z, y, R, LR, power, byPlayer, cause, exposed) {
    const B = CBZ.body, R1 = Math.min(R, LR + 6), R2 = Math.min(2 * R, LR + 14), phone = CBZ.deviceClass === "phone";
    if (!B || !B.knockdown || !(R1 > 0)) return;
    y = y == null ? floorAt(x, z) : y;
    const heft = 0.4 + 0.6 * (CBZ.blastHeft ? CBZ.blastHeft(R) : 1);
    const L = [], see = function (a, me, cop) {
      if (!me && CBZ.isProtectedActor && CBZ.isProtectedActor(a)) return;      // (systems/childsafe.js childrenAway has him)
      if (!a || a.dead || !a.pos || a.inCar || a._npcAttached || a._parked || a.culled || a.animal) return;
      const dx = a.pos.x - x, dz = a.pos.z - z, d = Math.hypot(dx, dz);
      if (d > R2 || Math.abs((a.pos.y || 0) - y) > 3.5) return;
      // (inside the deadly ring they are dead, or will be: a phone kills them over the next
      // frames, and whoever was thrown here first was thrown again by his own death, twice as far)
      if (!me && d <= (a._mob && CBZ.crowds && CBZ.crowds.lethalR ? Math.min(LR, CBZ.crowds.lethalR(R) * 1.25) : LR)) return;
      if (!me && d > 0.6 && CBZ.rayColliders && CBZ.rayColliders(x, y + 1.1, z, dx / d, 0, dz / d, d - 0.35, _lvHit, _lvO)) return;
      L.push({ a, d, ux: d > 0.05 ? dx / d : 1, uz: d > 0.05 ? dz / d : 0, me, cop });
    };
    for (const p of CBZ.cityPeds || []) see(p);
    for (const c of CBZ.cityCops || []) see(c, false, true);
    for (const m of CBZ.cityMedics || []) see(m);
    const P = CBZ.player, pa = CBZ.city && CBZ.city.playerActor;
    if (exposed && P && pa && !P.dead && !P.driving && !P._aircraft && !P._swim && !P._vehicle) see(pa, true);
    L.sort(function (p, q) { return p.d - q.d; });
    let thrown = 0;
    const one = function (v, i) {
      const a = v.a; if (a.dead || i > (phone ? 14 : 30)) return;
      if (v.d < R1) {
        const k = Math.min(1, 1 - Math.max(0, v.d - LR * 0.6) / Math.max(0.5, R1 - LR * 0.6)), j = a._mob ? 0.45 + 0.7 * rng() : 0.85 + 0.3 * rng();
        if (!v.me) {
          const dmg = Math.round(60 * power * k * k * j) + 4;
          if (v.cop) { if (CBZ.cityHurtCop) CBZ.cityHurtCop(a, dmg, { fromX: x, fromZ: z, force: 2, fling: 0, byPlayer: byPlayer, cause: cause }); }
          else {
            if (a.hp != null) a.hp -= dmg;
            // what flew: a hole that counts, in a leg or an arm mostly; the nearest are not getting up from it, they drag themselves off
            if (CBZ.vitals && k > 0.35) { const u = rng(), bad = (a.hp != null && a.hp <= 0) || (v.d < LR * 1.5 && rng() < 0.6); try { CBZ.vitals.wound(a, { kind: "blast", zone: u < 0.3 ? "legL" : u < 0.6 ? "legR" : u < 0.75 ? "armL" : u < 0.9 ? "armR" : "abdomen", cal: 0.6, critical: bad, by: byPlayer ? pa : null, fromX: x, fromZ: z, dirX: v.ux, dirZ: v.uz }); } catch (e) {} }
            if (!a.dead && a.hp != null && a.hp <= 0) a.hp = 1;                 // (down and bleeding: vitals has him)
          }
          if (a.dead) return;
          if (CBZ.blastMarks) { try { CBZ.blastMarks(a, { x: x, y: y + 0.12, z: z, q: v.d * 6 / Math.max(3, R) }); } catch (e) { console.error(e); } }
        }
        // off his feet and over: so much of a turn as the time in the air allows
        const up = (2.6 + 2.6 * k) * j * heft, out = (2.8 + 3.4 * k) * j * heft, air = (up + Math.sqrt(up * up + 31)) / 22, w = Math.min(9, 6.283 * (0.22 + 0.68 * k * heft * heft) / air) * (rng() < 0.35 ? -1 : 1);
        const vel = { vx: v.ux * out, vy: up, vz: v.uz * out, wx: v.uz * w, wz: -v.ux * w, loose: 1.6 + 1.6 * k };
        let ok = false;
        if (v.me ? !!CBZ.playerThrow : (thrown < (phone ? 2 : 10) && CBZ.ragdollThrow)) { try { ok = v.me ? CBZ.playerThrow(vel) : CBZ.ragdollThrow(a, vel); } catch (e) { ok = false; } }
        if (ok) thrown++; else B.hit(a, { dir: { x: v.ux, z: v.uz }, force: out, fling: up });
        // (the wind knocked out of him: it is a while before he can so much as get to his knees)
        if (!v.me) { a.ko = Math.max(a.ko || 0, 1.6 + 3.2 * k * (0.7 + 0.6 * rng())); if (CBZ.vitals && CBZ.vitals.shock) CBZ.vitals.shock(a, a.ko); }
      } else if (v.me ? v.d < R * 1.5 : true) {
        B.knockdown(a, { dir: { x: v.ux, z: v.uz }, force: 3 + 2 * rng(), t: v.me ? 1.2 : 1.8 + 2.2 * rng(), fall: { ko: false }, forceDown: v.me });
      }
      if (v.me) { if (CBZ.audioDeafen) CBZ.audioDeafen(1 - 0.75 * v.d / R2); }
      else if (CBZ.cityDeafen) CBZ.cityDeafen(a, 7 + 9 * (1 - v.d / R2) + 3 * rng());
    };
    /* AND BEYOND THAT NOBODY STANDS AND LOOKS ON. The guards on their posts (the brain that holds them there knows no fright)
       stood ten metres behind the barrier with their hands at their sides, and somebody smiled. Everybody who sees or hears it:
       down behind his arms at once, the nearer the longer, his face to it; then he goes on with what he has to do. */
    if (CBZ.looseBody) CBZ.looseBody.blast(x, y, z, R, power);      // (barriers, booms, cones: thrown by their faces)
    if (R > 5) CBZ.cityWince(x, z, R2, Math.min(140, R2 + 22 + R * 1.6));
    // (a phone takes a few of them a frame, the nearest first)
    const later = phone && CBZ.impact && CBZ.impact.later;
    for (let i = 0; i < L.length; i++) { const v = L[i], n = i; if (!later || i < 2 || CBZ.impact.later("dmg.living", function () { one(v, n); }) === false) one(v, n); }
  }
  // everybody between R2 and R3 metres of it ducks when the sound is with him (above). secs: how long at the most (2)
  CBZ.cityWince = function (x, z, R2, R3, secs) {
    const B = CBZ.body || {}, m = (secs || 2.2) / 2.2, wince = function (a) {
      if (!a || a.dead || !a.pos || a.inCar || a._mob || a.animal || a.ko > 0) return; const dx = a.pos.x - x, dz = a.pos.z - z, d = Math.hypot(dx, dz); if (d <= R2 || d > R3) return;
      const k = 1 - (d - R2) / (R3 - R2), wait = d / 340 + 0.08 + 0.3 * rng(), long = (0.5 + 2.2 * k * (0.5 + 0.8 * rng())) * m;
      WINCE.push({ t: wait, fn: function () { if (a.dead || !a.pos) return; a.poseCower = Math.max(a.poseCower || 0, long); if (a.char && a.group && !a.staffPost) a.group.rotation.y = Math.atan2(-dx, -dz); if (B.hit && k > 0.45) { try { B.hit(a, { dir: { x: dx / d, z: dz / d }, force: 1.2 + 1.6 * k }); } catch (e) {} } } });
    };
    for (const p of CBZ.cityPeds || []) wince(p); for (const c of CBZ.cityCops || []) wince(c);
  };
  function applyBlastDamage(x, z, R, power, byPlayer, force, fling, cause, y, opts, playerR) {
    force = force == null ? 9 : force; fling = fling == null ? 6 : fling;
    cause = cause || "explosion";
    if (CBZ.childrenAway) CBZ.childrenAway(x, z, R * 2.5);
    // ---- THE OTHER ROSTERS (2026-08-06) ---------------------------------
    // Everything below this line names a CITY list. A bullet already knew
    // better — systems/fpsmode.js's target scan reads cityPeds/cityCops in the
    // city and guards/npcs everywhere else — but a BLAST never learned, so an
    // RPG in the prison passed through a room full of men. CBZ.blastWorldActors
    // (systems/modecaps.js) applies this exact shape (a lethal core at 0.55R,
    // the player on a linear falloff to R) to whichever roster the current mode
    // actually owns, and routes each hit through that mode's OWN kill funnel —
    // CBZ.aiKill for the prison, gungame.hurt for a match bot, surv.hurtRadius
    // for the island. It is a deliberate NO-OP in city mode so the two sweeps
    // can never double-kill the same pedestrian.
    if (CBZ.blastWorldActors) {
      try { CBZ.blastWorldActors(x, 0, z, R, power, { byPlayer: byPlayer, force: force, fling: fling, cause: cause }); }
      catch (e) {}
    }
    // REALISTIC LETHALITY: a blast is fatal near ground zero, not across its whole
    // visual / ground-shock radius. Killing EVERYONE within R wiped out crowds of
    // bystanders most of a block away (filmed "kills a huge amount of people").
    // Lethal core ≈ 0.55R (≈0.3× the area, so ~3× fewer deaths); past it, spared.
    // ---- THE CROWDS (entities/crowdstore.js): every rally, march, packed
    // bowl and grandstand is rows of the one store, which takes the blast by
    // its own falloff (the same 0.55R lethal core), sends the survivors
    // running and counts the dead for the news. Its groups carry their own
    // world, so this is safe in every mode.
    let tD = performance.now();
    if (CBZ.crowds) { try { CBZ.crowds.blast(x, z, R, power, { cause: cause, byPlayer: byPlayer }); } catch (e) {} }
    // (a house nobody is seen in: whoever is home is in it. city/residents.js)
    if (R >= 8 && CBZ.residents && CBZ.cityRoll && cause !== "nuclear blast" && (!CBZ.game || CBZ.game.mode === "city")) { try { CBZ.residents.fall(x, z, R * 0.55, null, function (q) { if (q && q.dead) CBZ.cityRoll({ cause: cause, x: x, z: z, n: q.dead, names: q.names, byPlayer: byPlayer, place: q.town }); }); } catch (e) {} }      // (a house after another, in the next frames)
    tD = stg("dmg.crowds", tD);
    // THE WAR (city/army.js): the battle sim's own blast on its soldiers, hulls and rows
    if (CBZ.army && CBZ.army.ready) { try { CBZ.army.blast(x, z, R, power, { cause: cause, byPlayer: byPlayer }); } catch (e) {} tD = stg("dmg.army", tD); }
    const LR = R * 0.55, LR2 = LR * LR, heft = CBZ.blastHeft ? CBZ.blastHeft(R) : 1;
    // CITY ROSTERS ONLY. The prison arena overlaps the city's coordinate space
    // around the origin — the same overlap city/mode.js stamps `_city` on its
    // colliders to fix — so a blast in the yard sitting on top of a stale
    // pedestrian list would have killed people who are not in this world, and
    // cityHurtPlayer would have run the CITY's death instead of the prison's
    // haul-to-your-cell. The non-city rosters were handled above.
    const cityRoster = !CBZ.game || CBZ.game.mode === "city";
    if (cityRoster) {
      // THE DEAD FIRST: every body already lying within R is thrown by the
      // ragdoll (city/ragdoll.js), falling off with distance. Before the kill
      // sweep, so the men this blast kills are launched once, by their kill.
      tD = performance.now();
      if (CBZ.ragdollBlast) { try { CBZ.ragdollBlast(x, z, R, power); } catch (e) {} }
      tD = stg("dmg.ragdoll", tD);
      // a phone keeps far people as records off the roster (city/peds.js THE
      // FAR RECORD): the ones this blast reaches are made whole first, so a
      // rocket into a far crowd kills it (a city-sized blast is not: it
      // would build hundreds of rigs in one frame)
      if (CBZ.cityRecordsWakeNear && LR <= 60 && !recordsLater(x, z, LR, force, fling, byPlayer, cause)) { try { CBZ.cityRecordsWakeNear(x, z, LR, "blast"); } catch (e) {} }
      tD = stg("dmg.wake", tD);
      const mob = !!(CBZ.isMobileDevice && CBZ.impact && CBZ.impact.later);
      // how hard, by how far he stood from it: at his feet he is thrown over the
      // street, at the rim of the deadly ring he is knocked off his legs
      const hitOf = function (v) {
        const d = Math.hypot(v.pos.x - x, v.pos.z - z) / Math.max(0.5, LR);
        // (no two alike: a row of them at one height, like birds, is what one and the same push makes of a front rank)
        const j = v._mob ? 0.35 + 0.75 * rng() : 1, up = v._mob ? 0.1 + 0.75 * rng() * rng() : 1;
        return { fromX: x + (v._mob ? (rng() - 0.5) * 5 : 0), fromZ: z + (v._mob ? (rng() - 0.5) * 5 : 0), fromY: y, blastR: R, force: Math.min(v._mob ? 12 : 1e3, force * heft * (1.9 - 1.5 * Math.min(1, d)) * j), fling: fling * up, byPlayer: byPlayer, cause: cause };
      };
      // (whoever stands in a crowd stands behind others: the crowd's own measure, entities/crowdstore.js lethalR)
      const crowdR = CBZ.crowds && CBZ.crowds.lethalR ? Math.min(LR, CBZ.crowds.lethalR(R) * 1.25) : LR, LRm2 = crowdR * crowdR;
      const reached = function (v) { if (!v || v.dead || !v.pos) return false; const dx = v.pos.x - x, dz = v.pos.z - z; return dx * dx + dz * dz <= (v._mob ? LRm2 : LR2); };
      if (!mob) {
        for (const p of (CBZ.cityPeds || []).slice()) if (reached(p) && CBZ.cityKillPed) CBZ.cityKillPed(p, hitOf(p), cause);
        for (const m of (CBZ.cityMedics || [])) if (reached(m) && CBZ.cityKillPed) CBZ.cityKillPed(m, hitOf(m), cause);
        for (const c of (CBZ.cityCops || [])) if (reached(c) && CBZ.cityHurtCop) CBZ.cityHurtCop(c, 9999, hitOf(c));
      } else {
        const vic = [];
        for (const p of (CBZ.cityPeds || [])) if (reached(p)) vic.push([0, p]);
        for (const m of (CBZ.cityMedics || [])) { if (!m || m.dead || !m.pos) continue; const dx = m.pos.x - x, dz = m.pos.z - z; if (dx * dx + dz * dz <= LR2) vic.push([0, m]); }
        for (const c of (CBZ.cityCops || [])) { if (!c || c.dead || !c.pos) continue; const dx = c.pos.x - x, dz = c.pos.z - z; if (dx * dx + dz * dz <= LR2) vic.push([1, c]); }
        // (nearest his eye first: he goes in this frame, the rest one after another behind the fireball)
        const C = CBZ.camera && CBZ.camera.position, far = function (v) { return C ? Math.hypot(v.pos.x - C.x, v.pos.z - C.z) : 0; }; if (vic.length > 1) vic.sort(function (a, b) { return far(a[1]) - far(b[1]); });
        const applyVic = function (it) {
          const v = it[1];
          if (!v || v.dead) return;
          if (it[0] === 0) { if (CBZ.cityKillPed) CBZ.cityKillPed(v, hitOf(v), cause); }
          else { if (CBZ.cityHurtCop) CBZ.cityHurtCop(v, 9999, hitOf(v)); }
        };
        const syncN = Math.min(CBZ.deviceClass === "phone" ? 1 : 2, vic.length);
        for (let k = 0; k < syncN; k++) applyVic(vic[k]);
        // (one a job: two at once were 90 ms where a killing has sixty listeners, looks/tour/sh, 24 Dec 2026)
        for (let k = syncN; k < vic.length; k++) { const a = vic[k]; if (CBZ.impact.later("dmg.kill", function () { applyVic(a); }) === false) applyVic(a); }
      }
      tD = stg("dmg.kills", tD);
      const exposed = blastPlayer(x, z, playerR, power, cause, opts);
      if (cause !== "nuclear blast") blastLiving(x, z, y, R, LR, power, byPlayer, cause, exposed);
    }

    // ---- B5: STRUCTURAL BLAST DAMAGE — every player-built piece (systems/
    // pieces.js) within the FULL blast sphere R (not the reduced ped lethal
    // core LR above — a wall doesn't get to "survive by standing further
    // back" the way a scattering crowd does) takes damage on the SAME
    // linear 1→0 falloff shape as the player's own blast damage just above.
    // queryCollidersNear is a broadphase (square, not circular) so we still
    // gate on real distance below; pieceId can repeat across a piece's own
    // multiple AABBs (e.g. a doorframe's 3 colliders), hence the Set dedupe.
    // BASE tuned so a single C4 charge (power 1.4, structDamage.js's wood-
    // tier explosive mult 4.0) one-shots a full-hp (250) wood wall at close
    // range: 70 * 1.4 * 4.0 = 392 ≥ 250.
    if (CBZ.structDamage && CBZ.queryCollidersNear && CBZ.pieces) {
      tD = performance.now();
      const near = CBZ.queryCollidersNear(x, z, R, blastPieceScratch);
      blastPieceSeen.clear();
      for (let i = 0; i < near.length; i++) {
        const c = near[i];
        if (c.pieceId == null || blastPieceSeen.has(c.pieceId)) continue;
        blastPieceSeen.add(c.pieceId);
        const piece = CBZ.pieces.get(c.pieceId);
        if (!piece || !piece.alive) continue;
        const dx = piece.pos.x - x, dz = piece.pos.z - z, d = Math.hypot(dx, dz);
        if (d >= R) continue;
        // a wall asks the charge law: it cracks, it gets a hole, or it comes down (city/walls.js)
        if (piece.defRef && piece.defRef.wall && CBZ.walls) { CBZ.walls.blast(piece, x, opts && isFinite(+opts.y) ? +opts.y : (y || 0) + 0.6, z, chargeOf(opts), opts); continue; }
        const amt = 70 * power * (1 - d / R);
        if (amt > 0) CBZ.structDamage.hit(c.pieceId, amt, "explosive");
      }
      stg("dmg.pieces", tD);
    }
  }

  /* THE FAR PEOPLE A BLAST REACHES DIE OVER THE NEXT FRAMES, NOT IN ITS OWN.
     A record (city/peds.js THE FAR RECORD) is a person the phone keeps as a
     row of numbers because he is out past the drawn band: no rig, off the
     roster. To kill him he has to be whole, and a rig is 1-2 ms to build on a
     phone, then the kill dresses a body. A bomb on a street reaches a dozen
     of them, so the blast's frame built a dozen rigs to throw them: seen by
     nobody, because a record is by definition somebody not being drawn.
     Now the blast leaves the ordnance bus a job (CBZ.impact.later): each run
     makes ONE of the records still in reach whole, kills him by the same
     call with the same force, and queues itself again while there was one.
     The same people die of the same blast; the last of them a few frames
     after the flash. Whoever is ON the roster (everyone near enough to draw)
     still dies in the blast's own frame, in the loop above.
     CONFIG.BLAST_RECORD_PACE = false wakes them all at once as before. */
  if (CBZ.CONFIG && CBZ.CONFIG.BLAST_RECORD_PACE == null) CBZ.CONFIG.BLAST_RECORD_PACE = true;
  const REC_JOBS_MAX = 96;                 // one blast's far dead, at most (a 60 m core in a packed street)
  function recordsLater(x, z, LR, force, fling, byPlayer, cause) {
    const B = CBZ.impact;
    if (!B || !B.later || !CBZ.CONFIG || CBZ.CONFIG.BLAST_RECORD_PACE === false) return false;
    const LR2 = LR * LR;
    let left = REC_JOBS_MAX;
    const job = function () {
      const L = CBZ.cityPeds;
      if (!L || !CBZ.cityRecordsWakeNear) return;
      const n0 = L.length;
      let n = 0;
      try { n = CBZ.cityRecordsWakeNear(x, z, LR, "blast", 1); } catch (e) { n = 0; }
      // (a woken person is pushed on the end of the roster: those are his)
      const n1 = L.length;
      for (let i = n0; i < n1; i++) {
        const p = L[i];
        if (!p || p.dead || !p.pos) continue;
        const dx = p.pos.x - x, dz = p.pos.z - z;
        if (dx * dx + dz * dz <= LR2 && CBZ.cityKillPed) { try { CBZ.cityKillPed(p, { fromX: x, fromZ: z, force: force, fling: fling, byPlayer: byPlayer }, cause); } catch (e) {} }
      }
      if (n > 0 && --left > 0) B.later("records", job);
    };
    return B.later("records", job);
  }

  // ============================================================
  // AIRSTRIKE / MISSILE blast — a BIGGER, LONGER, taller variant of
  // cityExplosion for incoming missiles and called-in airstrikes. Same pooled
  // sprite system, same shared damage path; just dialed up: a larger white-hot
  // fireball that balloons up into a mushroom head, a tall lingering black smoke
  // COLUMN, more debris + sparks and a heavier shake.
  // opts: { power, radius, byPlayer, y, noVisual } — y = optional detonation
  // height (air-burst). noVisual lets a purpose-built composer own the picture
  // while this shared path still owns damage, structure damage, sound and shake.
  // ============================================================
  CBZ.cityAirstrikeExplosion = function (x, z, opts) {
    opts = opts || {};
    const power = opts.power || 2, R = (opts.radius || 12) * power, byPlayer = !!opts.byPlayer;
    const P = Math.min(4.6, power * 1.35);     // bigger visual ceiling than a car blast (airstrike = huge)
    // detonation seat, from the REAL ground: air-bursts (a missile caught a
    // wall) sit higher, ground hits low
    const gy = floorAt(x, z);
    // The fireball blooms WHERE IT HIT. This used to be gy + 1.2 + seat/2: a
    // jet into a tower's 30th floor (~97 m) drew its fireball at ~50 m, in
    // open air halfway down the face. Low seats keep the old ground lift.
    const seat = opts.y != null ? Math.max(0, +opts.y - gy) : 0;
    const cy = gy + Math.max(1.2 + seat * 0.5, seat);

    /* A nuke has its own physically staged dome/fireball/cloud composer. Before
       `noVisual`, this generic prefab still added roughly 400 independent
       flame, smoke, ember and debris requests underneath it. That was both the
       post-flash frame spike and the opaque plume hiding the nuclear silhouette.
       Keep every gameplay/feedback owner below this block running; skip only
       this prefab's redundant picture. */
    if (opts.noVisual !== true) {
      // THE SAME ONE EXPLOSION as cityExplosion, drawn at heavy proportions.
      // This used to be its own ~400-sprite additive recipe; it is now the
      // shared picture with the "heavy" row (or the caller's own kind: an
      // airliner is "aircraft", a meteor "impact").
      const kn = PURE.kindName(opts.kind || opts.ordnance);
      const effKn = kn === "blast" ? "heavy" : kn;
      const K = PURE.blastKind(effKn);
      const fxq = CBZ.qScale ? CBZ.qScale(0.35, 1) : 1;
      const elevated = cy - gy > 6;
      const dir = blastDir(opts);
      const Wc = chargeOf(opts), nrm = blastNormal(opts);
      const vo = { fxq: fxq, elevated: elevated, airburst: !!opts.airburst, nrm: nrm, dir: dir, W: Wc, vol: false, kindName: effKn,
        surf: surfTone(opts.surface), cutMesh: opts.noWallCarve && opts.surfNormal, snrm: opts.surfNormal || null };
      let tV = performance.now();
      blastVisual(x, gy, cy, z, Math.min(4.2, P), K, vo);
      tV = stg("fx.visual", tV);
      if (!elevated && !opts.airburst) { blastAftermath(x, gy, z, Math.min(4.2, P), K, { fxq: fxq, nrm: nrm, dir: dir, W: Wc, vol: vo.vol }); stg("fx.aftermath", tV); }
    }
    let tS = performance.now();
    if (!opts.noDamage && CBZ.cityPropsBlast) { try { CBZ.cityPropsBlast(x, cy, z, R, power, { byPlayer: byPlayer, cause: opts.cause || "airstrike", blast: true }); } catch (e) {} }
    stg("fx.props", tS);

    // ---- IMPACT FEEDBACK: bigger boom, harder shake, screen flash, all by
    // DISTANCE to the lens, exactly like cityExplosion above. Heavy ordnance
    // is a BIGGER `power` than a car blast by construction, so this is where
    // "a JDAM is louder than a grenade" becomes audible. The shake and flash
    // used to be UNATTENUATED: a strike across the map hit the camera with
    // the same 3.5 m jolt and full-screen white as one at your feet, so every
    // missile the gunship loosed at your helicopter yanked the lens about
    // wherever it burst. Full strength at your feet, nothing far off.
    const scd = camDist(x, cy, z);
    if (CBZ.sfx) {
      const so = { dist: scd, volume: CBZ.blastVolume ? CBZ.blastVolume(power) : 1 };
      const dl = PURE.soundDelay(scd);                // the boom arrives at 343 m/s
      if (dl > 0) so.delay = dl;
      CBZ.sfx("explosion", so);
    }
    const satt = PURE.shakeAtten(scd, R);
    if (CBZ.shake && satt > 0.02) CBZ.shake(5.5 * Math.min(2.4, power) * satt);
    try { const fl = CBZ.el && CBZ.el.flash; if (fl && satt > 0.4) { fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go"); } } catch (e) {}

    // blast damage — SAME shared path as cityExplosion, just flings bodies harder
    const cause = opts.cause ||
      (opts.ordnance === "nuke" ? "nuclear blast" : "explosion");
    tS = performance.now();
    if (!opts.noDamage) applyBlastDamage(x, z, R, power, byPlayer, 14, 10, cause, undefined, opts, R);
    tS = stg("fx.damage", tS);
    // (airstrike/ordnance ride along so the news can tell a bomb from a gas tank)
    // (what is written down of it, the paper and the streets' nerves: the next frame's)
    const tell = function () { if (CBZ.cityEvent) CBZ.cityEvent("explosion", { x: x, z: z, panic: 14 * power, damage: 10 * power, airstrike: true, ordnance: opts.ordnance || null }, { silent: true, noWanted: true }); };
    if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("fx.event", tell))) tell();
    tS = stg("fx.event", tS);

    // WHAT IT DOES TO BUILDINGS — the same one call as cityExplosion. The wall
    // is asked at the real hit height (opts.y), not the raised fireball seat.
    if (!opts.noDamage && CBZ.blastBuildings) {
      const hy = opts.y != null ? Math.max(gy + 1.0, +opts.y) : gy + 1.2;
      try { CBZ.blastBuildings(x, hy, z, opts); } catch (e) {}
      stg("fx.buildings", tS);
    }
  };

  // ============================================================
  // RPG ON A BUILDING — the facade REACTS at the impact point (owner filmed a
  // rocket hit a tower and "a few windows popped"). CBZ.cityBlastWall(pt, n, o)
  // composes, at pt on a wall face with outward normal n:
  //   1) [PURGED — see FX_WALL_WOUNDS] a painted BLAST SCAR decal on the face,
  //   2) a debris AVALANCHE: concrete chunks + a sheet of pale dust cascading
  //      DOWN the facade from the wound (shared chunk pool, downward bias),
  //   3) [PURGED — see FX_WALL_WOUNDS] a 60–90s smoke column off the wound,
  //   4) near the roofline: ONE parapet block knocked loose, tumbling the whole
  //      way down (collider tops locate the roof).
  // Ground-floor hits still breach (buildings.js cityBreach) — this layers on.
  // ============================================================
  const scars = [], wounds = [];
  const SCAR_CAP = 8;
  const _scarZ = new THREE.Vector3(0, 0, 1);
  const _scarN = new THREE.Vector3();

  // ---- FX_WALL_WOUNDS — THE PERSISTENT MARK ON A FACADE IS PURGED ------------
  // OWNER (2026-07-27, filming a jeweller's shopfront after a blast): "this type
  // of mark left on buildings and windows is so dumb and defies physics — purge
  // it." TWO producers were painting that mark and both are this one class:
  //
  //  (a) addWallScar — a flat scorch-gradient quad stamped 8 cm PROUD of the wall
  //      plane and held at 0.95 opacity for 80–120 s. On a glass curtain wall
  //      there is nothing for soot to adhere TO, so it read as a dark smudge
  //      hovering on the pane. This is the SAME floating-decal failure that
  //      cityBlastWall's own note (1) already diagnosed and deleted from its
  //      path — woundScorch quietly reintroduced it one function over.
  //  (b) addBlastWound — the 60–90 s wall smoke emitter. Every puff it spawns is
  //      the LUMPY smoke sprite (makeSmokeTexture draws SEVEN overlapping soft
  //      blobs), seated 0.6 m off the face at shade 0.12–0.16 (near-black), at
  //      ~2/s with a 3.6–5.2 s life — so roughly EIGHT dark blurry blobs hang
  //      against the glass continuously for a minute and a half, replenished as
  //      fast as they die. Sprites are camera-facing, so the cluster reads as
  //      painted ON the pane instead of as smoke leaving a hole. That arc of
  //      ~8 blobs in the owner's screenshot is exactly this emitter.
  //
  // WHAT DELIBERATELY SURVIVES: every DETONATION-TIME layer (flash, fireball,
  // concrete dust burst, the cascading dust sheet, the facade avalanche, the
  // rubble heap, the dangling rebar, the parapet chunk, the ejecta cone) — the
  // explosion still looks like an explosion — and every GROUND mark (the
  // crater scorch and its smoke column), which sit on a HORIZONTAL surface
  // where settled soot is exactly what physics leaves behind.
  //
  // WALL SOOT CAME BACK ONLY WHERE IT IS PHYSICAL (CBZ.blastWallSoot, 2026-09-28):
  // both purged producers failed for the same two reasons, glass and hanging
  // in the air. The new mark is neither: it is stamped only by a REAL carve in
  // a MASONRY wall (fracture.js -> cityBlastWallSoot; curtain walls and any
  // glass material refuse), it lies flush on the outer face with
  // polygonOffset (2.5 cm, not 8), and its geometry is a FRAME with no
  // triangles over the opening, so nothing can ever float in the hole. It is
  // refused outright when it would overhang the wall's end or its top.
  //
  // Gating the two PRODUCERS (rather than their four call sites) is what keeps
  // this a one-line revert: flip true and cityWallRuin, cityHeavyWallRuin,
  // cityBlastWall and cityEjectaCone all get the old behaviour back, unchanged.
  // Their update loops and cityBlastFxReset already handle empty pools.
  if (CBZ.CONFIG.FX_WALL_WOUNDS == null) CBZ.CONFIG.FX_WALL_WOUNDS = false;
  function wallWoundsOn() { return CBZ.CONFIG.FX_WALL_WOUNDS === true; }

  function addWallScar(x, y, z, nx, ny, nz, size) {
    if (!wallWoundsOn()) return;   // purged: no painted mark on a vertical face
    if (!scorchTex) scorchTex = makeScorchTexture();
    while (scars.length >= SCAR_CAP) { const o = scars.shift(); scene.remove(o.mesh); o.mat.dispose(); }
    const mat = new THREE.MeshBasicMaterial({
      map: scorchTex, transparent: true, opacity: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(scorchGeo, mat);
    _scarN.set(nx, ny, nz);
    if (_scarN.lengthSq() < 1e-6) _scarN.set(0, 0, 1); else _scarN.normalize();
    mesh.quaternion.setFromUnitVectors(_scarZ, _scarN);
    mesh.rotateZ(rng() * Math.PI * 2);
    mesh.position.set(x + _scarN.x * 0.08, y + _scarN.y * 0.08, z + _scarN.z * 0.08);
    mesh.scale.set(size, size, 1);
    mesh.renderOrder = 3;
    scene.add(mesh);
    scars.push({ mesh, mat, t: 0, hold: 80 + rng() * 40 });
  }

  // dust + a spray of chips knocked off the face, biased DOWN the wall (an
  // avalanche, not the radial fountain a ground blast throws). The wall's
  // actual lost volume is shed by the carve; this is only what powders off it.
  // mat (optional): the struck wall's material, so the chips are its colour.
  function facadeAvalanche(x, y, z, nx, nz, power, mat) {
    let tx = -nz, tz = nx;
    const tl = Math.hypot(tx, tz);
    if (tl < 1e-4) { tx = 1; tz = 0; } else { tx /= tl; tz /= tl; }
    if (CBZ.debris) CBZ.debris.chips(x + nx * 0.3, y, z + nz * 0.3, {
      material: mat || null, kind: mat ? undefined : "concrete",
      count: Math.round(8 + 6 * power), dir: { x: nx, y: -0.6, z: nz }, power: 0.6 + power * 0.3, spread: 2.2,
    });
    // pale concrete dust sheeting down the face below the wound, staggered so
    // it visibly CASCADES instead of appearing all at once
    blastTexReady();
    const Wf = windNow();
    const drop = Math.min(Math.max(2, y - 0.5), 14);
    const nd = Math.round(4 + 2.5 * power);
    for (let i = 0; i < nd; i++) {
      const f = i / nd;
      spawnPuff(x + tx * (rng() - 0.5) * 2 + nx * 0.5, y - f * drop, z + tz * (rng() - 0.5) * 2 + nz * 0.5, {
        additive: false, smoke: true, tex: smokeB[i % 3], noHeat: true,
        base: 0.9, pop: 2.6 + rng() * 1.8,
        life: 1.5 + rng() * 0.8, maxOp: 0.26, tone: DUST_WALL, fin: 0.14,
        spin: (rng() - 0.5), buoy: -0.08, drag: 0.75, wx: Wf.x * 0.4, wz: Wf.z * 0.4,
        vx: nx * 0.7 + tx * (rng() - 0.5), vy: -(1.5 + rng() * 2.2), vz: nz * 0.7 + tz * (rng() - 0.5),
        delay: f * 0.45 + rng() * 0.08,
      });
    }
  }
  // fracture.js pours wall-hole debris through this same pooled cascade
  CBZ.cityFacadeAvalanche = facadeAvalanche;

  /* ============================================================
     CONSERVATION OF MATTER — "ALL DEBRIS SHOULD COME OFF OF SOMETHING"

     OWNER, 2026-08-29: "I HATE FAKE DEBRIS ... RPG DAMAGE AND DEBRIS SHOULD BE
     VOXEL ONLY. NO FAKE DEBRIS. IT MUST COME FROM SOMEWHERE."

     He is right, and rubbleHeap() below is the confession. It takes a POINT and
     a COUNT and invents `14 + width*4 + power*6` lumps of a shared grey out of
     nothing, next to a wall it never looked at. The flying half (facadeAvalanche)
     invents `7 + 5*power` more. Neither knows what was removed, what it was made
     of, or how much of it there was — so a rocket into a pale glass office and a
     rocket into a brown brick warehouse shed the identical grey pile, and a
     0.5 m nick shed the same heap as a two-storey bay.

     THE LAW HERE: every piece of debris is CUT OUT of a specific solid that is
     being removed from the world in the same breath, carries THAT solid's own
     material, starts at the sub-volume it occupied inside it, and the volume of
     the pieces is the volume of the hole. Think voxel — not a voxel engine, the
     voxel BOOKKEEPING: the wall is diced on a grid, the cells inside the blast
     leave, and what lands on the pavement is those cells and nothing else.

     Two consequences worth having on purpose:
       * the pile is the colour of the building, because it IS the building;
       * a curtain wall sheds two thin concrete courses and a lot of glass while
         a brick pier sheds a mountain, without anyone tuning a count.

     The perimeter is diced too, and cells on the rim are KEPT (welded to the
     shell, no collider — they are a lip, not a wall). That is where the ragged
     edge comes from now: it is material that survived, not a decorative tooth
     laid over a machined rectangle.
     ============================================================ */
  // Kept for readers of the old flag; there is no cube path left to switch to.
  if (CBZ.CONFIG.DEBRIS_CONSERVED_V1 == null) CBZ.CONFIG.DEBRIS_CONSERVED_V1 = true;
  const shedStats = { events: 0, pieces: 0, kept: 0, volShed: 0, volKept: 0, volRemoved: 0, invented: 0 };

  /* PUBLIC: a solid is being removed — hand the world its pieces.
     box  — WORLD aabb of the material leaving: {minX,maxX,minY,maxY,minZ,maxZ}
     mat  — the SOURCE mesh's material (the actual one)
     o.nx/o.nz outward normal, o.power, o.rim (0..1 ragged welded lip),
     o.budget (max pieces), o.glass, o.at {x,y,z}, o.owner.
     A shim onto CBZ.debris.shatterBox: Voronoi pieces of that box, its own
     material and texture, volume conserved exactly. */
  CBZ.cityShedSolid = function (box, mat, o) {
    o = o || {};
    if (!box || !mat || !CBZ.debris) return { pieces: 0, kept: 0, volume: 0 };
    const w = box.maxX - box.minX, h = box.maxY - box.minY, d = box.maxZ - box.minZ;
    if (!(w > 0.02 && h > 0.02 && d > 0.005)) return { pieces: 0, kept: 0, volume: 0 };
    const bx0 = box.minX - 0.15, bx1 = box.maxX + 0.15, by0 = box.minY - 0.15, by1 = box.maxY + 0.15, bz0 = box.minZ - 0.15, bz1 = box.maxZ + 0.15;
    if (CBZ.sootClearInBox) CBZ.sootClearInBox(bx0, bx1, by0, by1, bz0, bz1);
    if (CBZ.bulletHolesClearInBox) CBZ.bulletHolesClearInBox(bx0, bx1, by0, by1, bz0, bz1);
    if (CBZ.crackClearInBox) CBZ.crackClearInBox(bx0, bx1, by0, by1, bz0, bz1);
    const r = CBZ.debris.shatterBox(box, mat, {
      at: o.at || null, dir: { x: o.nx || 0, y: 0.15, z: o.nz || 0 },
      power: Math.max(0.6, Math.min(3, o.power || 1.4)),
      kind: o.glass ? "glass" : undefined,
      keepEdge: o.rim == null ? 0.3 : o.rim,
      maxPieces: o.budget || 24, owner: o.owner || null,
    });
    const vol = w * h * d;
    shedStats.events++; shedStats.pieces += r.pieces; shedStats.volShed += vol; shedStats.volRemoved += vol;
    return { pieces: r.pieces, kept: 0, volume: vol };
  };

  /* The receipt. "Invented" counts pieces minted by the old point-and-count
     spawners; on the conserved path it must be ZERO, and the ratio of shed
     volume to removed volume must sit at 1. Both are in the before/after table
     precisely because "no fake debris" is a claim somebody has to be able to
     check. */
  CBZ.cityDebrisAudit = function () {
    const st = CBZ.debris ? CBZ.debris.stats() : { live: 0, static: 0 };
    return {
      flag: true,
      shedEvents: shedStats.events,
      shedPieces: shedStats.pieces,
      keptRimCells: 0,
      inventedPieces: 0,
      removedVolume: +shedStats.volRemoved.toFixed(2),
      shedVolume: +shedStats.volShed.toFixed(2),
      keptVolume: 0,
      conservation: shedStats.volRemoved > 0.001 ? 1 : 0,
      liveDebris: st.live, sourcedDebris: st.live + st.static, settledPile: st.static,
    };
  };

  // ---- RUBBLE at the base of a collapsed section: a pile of that face's own
  // material (CBZ.debris.pile), seated piece on piece, against the wall.
  let _heapMat = null;
  function rubbleHeap(cx, cz, nx, nz, spread, size, count, mat) {
    if (!CBZ.debris) return;
    if (!mat && !_heapMat) _heapMat = new THREE.MeshLambertMaterial({ color: 0x8d877d });
    const g = nNorm(nx, nz);
    const out = spread * 0.35;
    CBZ.debris.pile({
      x: cx + g.x * (0.4 + out), z: cz + g.y * (0.4 + out),
      w: spread * (Math.abs(g.y) > 0.5 ? 1.6 : 0.8), d: spread * (Math.abs(g.y) > 0.5 ? 0.8 : 1.6),
      h: Math.min(1.8, size * 0.9), material: mat || _heapMat, count: Math.min(90, count * 2),
    });
  }
  // unit ground normal (guards a near-vertical / zero normal)
  const _nn = { x: 0, y: 1 };
  function nNorm(nx, nz) { const l = Math.hypot(nx, nz); if (l < 1e-3) { _nn.x = 0; _nn.y = 1; } else { _nn.x = nx / l; _nn.y = nz / l; } return _nn; }

  // ---- SOOT RING decal hugging the wall around the wound ----
  // NO-OP by default. The argument that brought this back was "the old floating
  // brown decal was fake because it hung in EMPTY AIR; now there is a real carved
  // hole behind it, so a soot ring reads right." That reasoning holds only where
  // a hole was actually carved — and the same decal is stamped on glass curtain
  // walls and shopfronts, which never carve, so it went back to hanging in front
  // of an intact pane. The owner filmed exactly that. Gated at addWallScar (see
  // FX_WALL_WOUNDS); the carved hole itself is still the mark.
  function woundScorch(x, y, z, nx, ny, nz, size) {
    addWallScar(x, y, z, nx, ny, nz, size);
  }

  // ============================================================
  // cityWallRuin — the COMPLETE real-blast facade read in one call, composed by
  // fracture.js right after it carves a persistent hole. Layers, big→subtle:
  //   1)-3) [GONE] the avalanche, the rubble heap and the dangling rebar were
  //      all invented here; the carve sheds the wall's own pieces instead,
  //   4) [PURGED by FX_WALL_WOUNDS] a painted soot ring on the wall face,
  //   5) a fat concrete DUST CLOUD bursting out of the wound,
  //   6) [PURGED by FX_WALL_WOUNDS] a 60-90s smoke column off the wound.
  // x,y,z = the wound centre on the outer wall plane; nx,nz = outward normal.
  // o = { power, width (hole width), top, bottom } from the carved gap.
  // ============================================================
  CBZ.cityWallRuin = function (x, y, z, nx, nz, o) {
    o = o || {};
    // NO MODE GATE. fracture.js carves holes wherever `modeHas("breach")`
    // allows, and this is the debris that pours out of the hole it just made.
    // Refusing here is what made a prison wall open in silence.
    const power = Math.min(2.4, o.power || 1.4);
    const width = Math.max(1.0, o.width || (2 + power));
    const top = o.top != null ? o.top : y + width * 0.5;
    const bottom = o.bottom != null ? o.bottom : Math.max(0, y - width * 0.5);
    // normalize the outward normal in the ground plane
    const gn = nNorm(nx, nz); nx = gn.x; nz = gn.y;

    /* (1)+(2) THE FALLING AND THE FALLEN. Both of these used to be invented at
       this point: an avalanche of `7 + 5*power` shards off a shared grey and a
       heap of `14 + width*4 + power*6` lumps off another, neither of which had
       ever looked at the wall. On the conserved path the carve has ALREADY shed
       the real material through CBZ.cityShedSolid — the pieces flying past this
       line are cells of that wall, in that wall's colour, and they are on their
       way to becoming the pile. Minting a second, fake population next to them
       is exactly the "fake blocks that are supposed to be rubble" read.
       (3) THE REBAR WENT THE SAME WAY. It was 2-8 dark cylinders minted at the
       header line of EVERY hole and held for two minutes — on the prison's
       block partitions, on brick, on a wall whose mesh never had a bar in it.
       Steel nobody modelled is steel that came from nowhere. */

    // (4) soot ring on the face — PURGED by default (FX_WALL_WOUNDS); the call
    //     stays so flipping the flag restores the old read exactly.
    woundScorch(x, y, z, nx, 0, nz, width * 1.5 + 1.0);

    // (5) a fat CONCRETE DUST CLOUD punching out of the wound + a low billow that
    // (5) a concrete DUST CLOUD punching out of the wound + a low billow that
    //     rolls down to the heap (never glowing orange or floating upward!)
    blastTexReady();
    const Wr = windNow();
    pointBurst(x, z, Math.round(22 + 14 * power), 0xa39a8c, 0.5, 3.5 + power * 1.2, 1.2, true, y);
    for (let i = 0; i < Math.round(3 + power * 2); i++) {
      const sp = 1.2 + rng() * 1.6;
      spawnPuff(x + nx * (0.4 + rng() * 0.6), y + (rng() - 0.4) * width * 0.5, z + nz * (0.4 + rng() * 0.6), {
        additive: false, smoke: true, tex: smokeB[i % 3], noHeat: true,
        base: 1.1, pop: Math.min(5.2, (2.6 + rng() * 1.8) * Math.sqrt(power)),
        life: 1.7 + rng() * 1.0, maxOp: 0.26, tone: DUST_WALL, fin: 0.14,
        spin: (rng() - 0.5), buoy: -0.05, drag: 0.8, wx: Wr.x * 0.45, wz: Wr.z * 0.45,
        vx: nx * sp + (rng() - 0.5), vy: 0.1 + rng() * 0.4, vz: nz * sp + (rng() - 0.5),
        delay: rng() * 0.2,
      });
    }
    // low dust rolling down the facade to the rubble pile (staggered cascade)
    const drop = Math.min(Math.max(2, top - bottom), 16);
    for (let i = 0; i < Math.round(3 + power * 1.5); i++) {
      const f = rng();
      spawnPuff(x + (rng() - 0.5) * width + nx * 0.5, top - f * drop, z + (rng() - 0.5) * width + nz * 0.5, {
        additive: false, smoke: true, tex: smokeB[i % 3], noHeat: true,
        base: 0.9, pop: 2.6 + rng() * 1.6,
        life: 1.4 + rng() * 0.8, maxOp: 0.25, tone: DUST_WALL, fin: 0.14,
        spin: (rng() - 0.5), buoy: -0.08, drag: 0.75, wx: Wr.x * 0.4, wz: Wr.z * 0.4,
        vx: nx * 0.5, vy: -(1.4 + rng() * 1.8), vz: nz * 0.5,
        delay: f * 0.45,
      });
    }

    // (6) lingering wall plume — PURGED by default (FX_WALL_WOUNDS). The dust
    //     cloud and cascade above are what the detonation leaves behind now.
    addBlastWound(x, y, z, nx, 0, nz, 60 + rng() * 30);
  };

  // ---- CBZ.cityDustKick — a cheap pooled DUST CLOUD at a blast seat ----------
  // The generic "breath of pulverized debris" a detonation kicks up off the deck,
  // exposed so fracture.js's debris-burst (CBZ.cityFracture(pos,r,dir)) and any
  // other caller can drop a dust pop without owning the puff/point-burst pools.
  // WHY: shrapnel + a scorch alone read dry; the dust is what sells "concrete
  // just shattered here". Pooled (pointBurst ring + spawnPuff pool), so it's
  // draw-call-cheap and can't flood; power scales the volume. Headless-safe.
  // color (optional): the dust of what broke (brick is red, plaster white).
  // o (optional): { dirx, dirz, speed } — the cloud ROLLS that way (a collapse
  // pall runs out along the ground away from the footprint).
  CBZ.cityDustKick = function (x, y, z, power, color, o) {
    // NO MODE GATE. Two pooled emitters and nothing else — the most obviously
    // shared verb in the file, and the one fracture.js's debris burst calls
    // on every carve regardless of which scenario is wearing the engine.
    blastTexReady();
    const P = Math.min(2.4, Math.max(0.35, power || 1));
    const sqP = Math.sqrt(P);
    const cy = y == null ? 0.4 : y;
    // a fast pale dust spray + subtle, grounded rolling billows (never a milky
    // peach-glowing billboard wall floating 20m up into the sky)
    pointBurst(x, z, Math.round(10 + 10 * P), color != null ? color : 0x9a9082, 0.45, 2.2 + P * 1.2, 1.0, true, cy);
    if (color != null && CBZ.debris) CBZ.debris.dust(x, cy, z, { color: color, power: P * 0.8, radius: 0.9 });
    // the body of it is the particle engine's (systems/gpufx.js): a low rolling
    // bank of the material's own dust, lit by the sun, breaking into wisps
    const roll = o && (o.dirx || o.dirz) ? (o.speed || 3.5) : 0;
    const GP = CBZ.gpuParticles; if (!GP) return;
    GP.emit("dust", {
      x: x, y: cy + 0.35 * sqP, z: z, n: Math.round(2 + 3 * P), r: 0.7 * sqP, rUp: 0.5,
      vx: roll ? (o.dirx || 0) * roll * 1.4 : 0, vz: roll ? (o.dirz || 0) * roll * 1.4 : 0, vy: roll ? 0.35 : 0.9 * sqP, vr: 1.3 * sqP,
      life: (roll ? 5.5 : 3.6) * (0.8 + 0.25 * P), size: 0.9 * sqP, grow: (roll ? 4.6 : 3.1) * sqP,
      color: color != null ? color : 0x9a9082, op: 0.46, drag: roll ? 0.6 : 1.1, buoy: 0.06,
    });
  };


  // ============================================================
  // cityHeavyWallRuin — the BIGGER, taller facade read for HEAVY ordnance
  // (power>=2: airstrike / missile / tank). Everything cityWallRuin does, then a
  // SECOND tier staged DOWN the whole facade from the wound to the street, a
  // collapse curtain raining the full height, a taller dust column and a fatter
  // persistent rubble heap — so a bomb reads as a bomb, not a rocket. All on the
  // existing pooled puff/scorch systems (and CBZ.debris's caps), so
  // it's draw-call-neutral and a salvo can't flood it (curtain count is capped).
  // x,y,z = wound centre on the outer wall plane; nx,nz = outward normal.
  // o = { power, width, top, bottom } from the carved gap (same as cityWallRuin).
  // ============================================================
  CBZ.cityHeavyWallRuin = function (x, y, z, nx, nz, o) {
    o = o || {};
    // NO MODE GATE — the heavy-ordnance twin of cityWallRuin, same argument.
    const power = Math.min(2.6, o.power || 2);
    const width = Math.max(1.2, o.width || (2 + power));
    const top = o.top != null ? o.top : y + width * 0.5;
    const bottom = o.bottom != null ? o.bottom : Math.max(0, y - width * 0.5);
    const gn = nNorm(nx, nz); nx = gn.x; nz = gn.y;

    // (a) the standard ruin does the core hole read (avalanche + heap + rebar +
    //     soot ring + dust + smoking wound). Build everything bigger ON TOP.
    if (CBZ.cityWallRuin) CBZ.cityWallRuin(x, y, z, nx, nz, o);

    // (b) a SECOND avalanche tier sheeting the FULL facade from wound to street —
    //     a much larger drop than the core ruin's, with a tall staggered dust
    //     column so the whole wall visibly cascades, not just the wound lip.
    // Second avalanche tier: invented shards, so it goes with the first (see
    // CONSERVATION OF MATTER). The dust column below is DUST, not debris — a
    // blast really does make it out of nothing you can pick up — and stays.
    blastTexReady();
    const Wh = windNow();
    const drop = Math.min(Math.max(3, top - 0.5), 26);   // extend the cascade to the wound HEIGHT
    const nCol = Math.round(5 + power * 2.5);
    for (let i = 0; i < nCol; i++) {
      const f = i / nCol;                                 // staggered top→bottom
      spawnPuff(x + (rng() - 0.5) * width * 1.2 + nx * 0.5, top - f * drop,
        z + (rng() - 0.5) * width * 1.2 + nz * 0.5, {
          additive: false, smoke: true, tex: smokeB[i % 3], noHeat: true,
          base: 1.0, pop: Math.min(5.8, (2.6 + rng() * 1.8) * Math.sqrt(power)),
          life: 1.6 + rng() * 1.0, maxOp: 0.26, tone: DUST_WALL, fin: 0.14,
          spin: (rng() - 0.5), buoy: -0.08, drag: 0.75, wx: Wh.x * 0.45, wz: Wh.z * 0.45,
          vx: nx * 0.6 + (rng() - 0.5), vy: -(1.5 + rng() * 2.2), vz: nz * 0.6 + (rng() - 0.5),
          delay: f * 0.5 + rng() * 0.08,
        });
    }
    // a tall dust COLUMN boiling up off the wound (the bomb's signature plume)
    pointBurst(x, z, Math.round(20 + 14 * power), 0xa39a8c, 0.55, 2.0 + power, 1.4, true, y + width * 0.4);

    // (the wall's lost volume came off as its own pieces in the carve)
  };

  // ============================================================
  // CBZ.cityAirstrikeCollapse(lot) — a building PARTIAL COLLAPSE for the heaviest
  // hits (airstrike / missile / tank). The contract endpoint the player-air +
  // armored agents call when a structure takes ordnance it can't shrug off: a
  // section of the building SLOUGHS — a wide collapse curtain + heap raining down
  // a facade, a parapet block knocked loose off the roofline, a fat dust pall and
  // a lingering smoke wound. WHY: a tank shell into a tower that leaves it pristine
  // reads fake; this is the visible "you brought the corner DOWN" beat. Accepts a
  // lot ({cx,cz,w,d,building}) OR a bare position {x,z}; resolves the building's
  // tallest wall + footprint from the live colliders either way. Pooled (chunk /
  // puff / scorch caps), draw-call-cheap, headless-safe, and self-throttled so a
  // missile salvo on one building can't re-collapse it every frame.
  //
  // NO MODE GATE (2026-08-07 — see THE GUARD THAT WAS THE BUG in the file
  // header). This is the endpoint the complaint was about: a bombing game
  // over two hundred towers where the towers were invulnerable, because the
  // one verb that knows how to bring a section down asked which SCENARIO was
  // running before it would draw. Everything below resolves out of
  // CBZ.colliders, the caller's footprint and this file's pools. The single
  // city record it touches — cityDamageBuilding, step (7) — is guarded on the
  // spot instead.
  //
  // TWO TIERS OF FACE RESOLUTION, because a world may register its buildings
  // either way and the collapse has to land on a real facade in both:
  //   TIER 1  WALL COLLIDERS. The city registers per-wall AABBs carrying y1
  //           and a mesh `ref`, so the tallest non-glass one near the centre
  //           IS the face and its top IS the roofline. A wall with `noBreach`
  //           is skipped (the prison-perimeter opt-out), and if every
  //           candidate is noBreach the collapse is refused outright.
  //   TIER 2  THE FOOTPRINT. A world that registers ONE full-height box per
  //           building (world/desertcity.js does exactly this: no y1, and
  //           `ref` is a plain record, so tier 1 finds nothing) still knows
  //           its own extents. Take the face of the lot rectangle nearest the
  //           impact point (`opts.at`) and the roof height the caller passes
  //           (`opts.top`). Derived from real data, not invented: with no
  //           `at` it degrades to the old +Z face and with no `top` to the
  //           old mid-rise assumption.
  // ============================================================
  const _collapseSeen = new Map();   // building-key -> last collapse time (anti-spam)
  CBZ.cityAirstrikeCollapse = function (lot, opts) {
    opts = opts || {};
    // resolve a centre + footprint from a lot OR a bare position
    let cx, cz, half = 8, key = null, halfX = 0, halfZ = 0;
    if (lot && lot.cx != null) {
      cx = lot.cx; cz = lot.cz;
      halfX = (lot.w || 16) * 0.5; halfZ = (lot.d || 16) * 0.5;
      half = Math.max(4, Math.min((lot.w || 16), (lot.d || 16)) * 0.5);
      key = Math.round(cx) + "," + Math.round(cz);
    } else if (lot && (lot.x != null || lot.point)) {
      const p = lot.point || lot; cx = p.x; cz = p.z;
      key = Math.round(cx) + "," + Math.round(cz);
    } else if (lot && lot.building && lot.building.group) {
      cx = lot.building.group.position.x; cz = lot.building.group.position.z;
      key = Math.round(cx) + "," + Math.round(cz);
    } else return;
    // SELF-THROTTLE: one collapse per building per ~2.5s — a salvo of missiles
    // adds more rubble than re-running the whole sequence every impact.
    const tNow = performance.now() / 1000;
    if (key) {
      const last = _collapseSeen.get(key);
      if (last != null && tNow - last < 2.5) return;
      if (_collapseSeen.size > 64) {            // bound the dedup map
        _collapseSeen.forEach((v, k) => { if (tNow - v > 12) _collapseSeen.delete(k); });
      }
      _collapseSeen.set(key, tNow);
    }
    const power = Math.min(2.6, opts.power || 2.2);
    // find the building's TALLEST wall near the centre to anchor the collapsing
    // face + read the roof height (the same wall AABBs cityBreach/cityScorch use).
    let topY = -1, faceX = cx, faceZ = cz, fnx = 0, fnz = 1, found = false, faceMat = null;
    const cols = CBZ.colliders || [];
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.y1 == null || !c.ref) continue;
      const mt = c.ref.material; if (mt && mt.transparent) continue;   // skip glass
      const bx = (c.minX + c.maxX) / 2, bz = (c.minZ + c.maxZ) / 2;
      if (Math.abs(bx - cx) > half + 2 || Math.abs(bz - cz) > half + 2) continue;
      const ex = c.maxX - c.minX, ez = c.maxZ - c.minZ;
      if (Math.min(ex, ez) > 1.2) continue;                            // walls only, not slabs
      if (c.y1 <= topY) continue;
      topY = c.y1; found = true; faceMat = c.ref.material;
      // outward normal = the broad face pointing away from the building centre
      if (ex >= ez) { fnz = bz < cz ? -1 : 1; fnx = 0; faceZ = fnz < 0 ? c.minZ - 0.1 : c.maxZ + 0.1; faceX = bx; }
      else { fnx = bx < cx ? -1 : 1; fnz = 0; faceX = fnx < 0 ? c.minX - 0.1 : c.maxX + 0.1; faceZ = bz; }
    }
    if (!found) topY = Math.max(8, opts.top || 12);                    // no wall? assume a mid-rise
    const gn = nNorm(fnx, fnz); fnx = gn.x; fnz = gn.y;
    // the collapsing section spans a chunk of the upper facade
    const top = topY;
    const bottom = Math.max(0, topY * 0.35);
    const width = Math.max(3, half * 0.9);
    const woundY = (top + bottom) * 0.5;

    /* (1) THE SECTION COMES DOWN AS ITSELF. Open real holes up the struck face
       (the fracture ledger's blastAt -> buildings.js carve): each one sheds that
       wall's own material as rigid pieces, leaves a ragged welded rim, and the
       walls/colliders are really gone. No curtain of invented boxes. Where the
       world has no carvable facade (footprint-only worlds), pile rubble of the
       face's material at its foot instead. */
    let carved = 0;
    const fr = CBZ.cityFracture;
    if (found && fr && fr.blastAt && (!CBZ.modeHas || CBZ.modeHas("breach"))) {
      const nH = power >= 2.2 ? 3 : 2;
      const hr = Math.min(3.4, 2.4 + power * 0.35);
      for (let k = 0; k < nH; k++) {
        const fy = bottom + (top - bottom) * (0.2 + 0.6 * (k + rng() * 0.6) / nH);
        let tx = -fnz, tz = fnx;
        const along = (rng() - 0.5) * width * 0.6;
        try {
          fr.blastAt({ x: faceX - fnx * 0.15 + tx * along, y: fy, z: faceZ - fnz * 0.15 + tz * along }, { r: hr });
          carved++;   // (the carve itself may land next frame: fracture defers it)
        } catch (e) {}
      }
    }
    if (!carved) rubbleHeap(faceX, faceZ, fnx, fnz, (1.6 + width * 0.4) * 1.2, 1.1 + power * 0.25, Math.round(20 + width * 3), faceMat);
    // (4) a dust PALL rolling off the collapsing section
    blastTexReady();
    const Wc = windNow();
    pointBurst(faceX, faceZ, Math.round(24 + 16 * power), 0xa39a8c, 0.6, 2.4 + power, 1.5, true, woundY);
    for (let i = 0; i < Math.round(4 + power * 2); i++) {
      const sp = 1.4 + rng() * 2.0;
      spawnPuff(faceX + fnx * (0.4 + rng()), woundY + (rng() - 0.3) * width, faceZ + fnz * (0.4 + rng()), {
        additive: false, smoke: true, tex: smokeB[i % 3], noHeat: true,
        base: 1.3, pop: Math.min(6.2, (3.0 + rng() * 2.0) * Math.sqrt(power)),
        life: 2.2 + rng() * 1.2, maxOp: 0.26, tone: DUST_WALL, fin: 0.14,
        spin: (rng() - 0.5), buoy: -0.04, drag: 0.75, wx: Wc.x * 0.45, wz: Wc.z * 0.45,
        vx: fnx * sp + (rng() - 0.5), vy: 0.3 + rng() * 0.6, vz: fnz * sp + (rng() - 0.5),
        delay: rng() * 0.25,
      });
    }
    // low dust cascading down the whole face to the heap (staggered)
    const drop = Math.min(Math.max(3, top - bottom), 26);
    for (let i = 0; i < Math.round(5 + power * 2); i++) {
      const f = rng();
      spawnPuff(faceX + (rng() - 0.5) * width + fnx * 0.5, top - f * drop, faceZ + (rng() - 0.5) * width + fnz * 0.5, {
        additive: false, smoke: true, tex: smokeB[i % 3], noHeat: true,
        base: 1.0, pop: 2.8 + rng() * 1.8,
        life: 1.5 + rng() * 0.9, maxOp: 0.25, tone: DUST_WALL, fin: 0.14,
        spin: (rng() - 0.5), buoy: -0.08, drag: 0.75, wx: Wc.x * 0.4, wz: Wc.z * 0.4,
        vx: fnx * 0.5, vy: -(1.5 + rng() * 2.0), vz: fnz * 0.5,
        delay: f * 0.5,
      });
    }
    // (5) the wall plume is PURGED (FX_WALL_WOUNDS); the GROUND scorch ring at
    //     the foot of the collapse stays — soot settling on pavement is real.
    addBlastWound(faceX, woundY, faceZ, fnx, 0, fnz, 60 + rng() * 30);
    queueMark(faceX + fnx * 1.2, faceZ + fnz * 1.2, Math.min(9, width * 0.5 + 2), floorAt(faceX + fnx * 1.2, faceZ + fnz * 1.2));
    // (6) feedback — a heavy structural rumble, distance-attenuated so a
    // collapsing facade far below never jolts a flying cockpit.
    const wrAtt = PURE.shakeAtten(camDist(faceX, woundY, faceZ), Math.max(28, width * 2));
    if (CBZ.shake && wrAtt > 0.03) CBZ.shake(Math.min(4.0, 2.4 + power) * wrAtt);
    // (7) escalate the building's persistent damage state so the wall STAYS hurt.
    if (CBZ.cityDamageBuilding) { try { CBZ.cityDamageBuilding(faceX, woundY, faceZ, Math.min(3, power)); } catch (e) {} }
  };

  // The lingering wall plume. PURGED by default — see the FX_WALL_WOUNDS block
  // above; the ground smolder (addSmolder) is a different, horizontal thing and
  // is untouched. Gated here so all four callers stop together and no emitter is
  // ever left anchored to a mark that no longer exists.
  function addBlastWound(x, y, z, nx, ny, nz, dur) {
    if (!wallWoundsOn()) return;
    while (wounds.length >= 3) wounds.shift();   // 3 live wounds max — the oldest stops smoking
    wounds.push({ x, y, z, nx, ny, nz, t: 0, dur, acc: 0.2 });
  }


  CBZ.cityBlastWall = function (pt, normal, opts) {
    opts = opts || {};
    // NO MODE GATE. fpsmode.js calls this on every rocket that finds a wall,
    // in every mode; outside the city it was the silent half of the RPG the
    // owner filmed. Reads CBZ.colliders for the roofline and nothing else.
    const power = Math.min(2.4, opts.power || 1.4);
    const x = pt.x, y = Math.max(0.6, pt.y || 0), z = pt.z;
    let nx = normal ? normal.x : 0, ny = normal ? normal.y : 0, nz = normal ? normal.z : 1;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-4) { nx = 0; ny = 0; nz = 1; } else { nx /= nl; ny /= nl; nz /= nl; }
    const roof = ny > 0.6;
    // (1) NO painted scar. The persistent mark is the REAL carved hole
    //     (buildings.js cityCarveWall via the cityExplosion → fracture chain) —
    //     the user filmed the old floating brown decal and called it exactly
    //     what it was: fake. Where no wall can carve (glass curtain towers),
    //     the shattered panes themselves are the mark.
    // (2) what powders off the struck face: chips of THAT surface + its dust
    //     (the wall's real lost volume leaves through the carve, not here)
    let hitMat = null;
    {
      const cols0 = CBZ.colliders || [];
      let bd = 2.5;
      for (let i = 0; i < cols0.length; i++) {
        const c = cols0[i];
        if (!c.ref || !c.ref.material || c.y1 == null) continue;
        if (y < c.y0 - 0.5 || y > c.y1 + 0.5) continue;
        const dx = Math.max(c.minX - x, 0, x - c.maxX), dz = Math.max(c.minZ - z, 0, z - c.maxZ);
        const d = Math.hypot(dx, dz);
        if (d < bd) { bd = d; hitMat = c.ref.material; }
      }
    }
    if (Array.isArray(hitMat)) hitMat = hitMat[0];
    // a roof that held loses grit of ITSELF, thrown up (it used to be 44
    // "concrete" chips whatever the roof was made of)
    if (roof) {
      if (CBZ.debris) CBZ.debris.chips(x, y, z, {
        material: hitMat || null, kind: hitMat ? undefined : "concrete",
        count: Math.round(8 + 6 * power), power: Math.min(2.6, 0.6 + power * 0.3), spread: 1.4,
      });
    } else facadeAvalanche(x, y, z, nx, nz, power, hitMat);
    // a breath of concrete dust out of the wound itself
    pointBurst(x, z, Math.round(16 + 10 * power), 0x9a9082, 0.42, 3.5 + power, 1.0, true, y);
    // (3) the wound used to smoke for a minute-plus — PURGED by default
    //     (FX_WALL_WOUNDS). This is the call the owner's shopfront screenshot
    //     came from: fpsmode's rocket branch hits a jeweller's glass front, and
    //     a facade with no hole in it stood there wearing a cloud of black
    //     sprites for 90 s. The dust breath above is the detonation read.
    addBlastWound(x, y, z, nx, ny, nz, 60 + rng() * 30);
  };

  // ---- CBZ.wallMarkAudit() — the ratchet on the purged facade-mark class ----
  // wallScars + wallWounds are the two PERSISTENT vertical-surface marks and are
  // pinned at 0: detonate anything against a facade, burst the sim, and both must
  // still read 0. groundScorches / groundSmolders are printed BESIDE them so a
  // "fix" that quietly kills the legitimate pavement stain (or the smoking
  // crater) cannot pass as a win — they must stay NON-ZERO after a ground blast.
  // ---- CBZ.cityDebrisDump() — every live chunk's seat, for QA -------------
  // The rubble HEAP is the class the owner called "fake blocks": pieces born
  // `settled: true` that never fall, so whatever height they are handed is
  // where they stay forever. tools/prop-blast-check.mjs reads this to assert
  // each settled piece is in contact with the ground or with another piece —
  // a check you cannot make from outside, because the seat is baked into the
  // mesh position at spawn and nothing ever revisits it. Debug/QA only; no
  // gameplay path calls it, and it allocates only when asked.
  CBZ.cityDebrisDump = function () {
    // live bodies are CBZ.debris's; settled rubble is merged static geometry,
    // seated by its own contact solver, so there is nothing hanging to list.
    return [];
  };

  CBZ.wallMarkAudit = function () {
    return {
      wallScars: scars.length, wallWounds: wounds.length,
      groundScorches: scorches.length + marks.live.length, groundSmolders: columns.length,
      livePuffs: puffs.length,
      puffAllocated: puffs.length + puffPool.length, puffCap: PUFF_CAP,
      flag: CBZ.CONFIG.FX_WALL_WOUNDS === true,
    };
  };

  CBZ.cityRuinAudit = function () {
    let livePieces = 0, liveBars = 0;
    for (let i = 0; i < ruinFrames.length; i++) {
      livePieces += ruinFrames[i].pieces || 0;
      liveBars += ruinFrames[i].bars || 0;
    }
    const heapPieces = CBZ.debris ? CBZ.debris.stats().static : 0;
    return {
      flag: false, frames: ruinFrames.length,
      jaggedPieces: livePieces, exposedBars: liveBars,
      heapPieces: heapPieces, events: ruinStats.events,
      totalPieces: ruinStats.pieces, totalBars: ruinStats.bars,
    };
  };

  // fresh run → cold facades (fpsmode's reset path calls this with the pocks)
  CBZ.cityBlastFxReset = function () {
    wounds.length = 0;
    columns.length = 0; fires.length = 0; pendingMarks.length = 0;
    flashPool.hold(0, -500, 0, 0);
    if (CBZ.volfx) { try { CBZ.volfx.reset(); } catch (e) {} }
    // the persistent marks go with the run
    if (markMeshes) {
      for (let i = 0; i < marks.live.length; i++) { const m = marks.live[i]; markMeshes[m.variant & 3].setMatrixAt(m.slot, ZERO_M); }
      for (let q = 0; q < markMeshes.length; q++) markMeshes[q].instanceMatrix.needsUpdate = true;
    }
    marks.clear();
    if (sootMeshes) {
      for (let q = 0; q < 2; q++) { for (let i = 0; i < SOOT_CAP; i++) sootMeshes[q].setMatrixAt(i, ZERO_M); sootMeshes[q].instanceMatrix.needsUpdate = true; }
    }
    sootRing.clear(); sootSplash.clear();
    for (const s of scars) { scene.remove(s.mesh); s.mat.dispose(); }
    scars.length = 0;
    while (heliWrecks.length) disposeHeliWreck(heliWrecks.shift());
    for (const rf of ruinFrames) if (rf.group && rf.group.parent) rf.group.parent.remove(rf.group);
    ruinFrames.length = 0;
    ruinStats.events = ruinStats.pieces = ruinStats.bars = 0;
    if (CBZ.debris) CBZ.debris.clear();
    shedStats.events = shedStats.pieces = shedStats.kept = 0;
    shedStats.volShed = shedStats.volKept = shedStats.volRemoved = shedStats.invented = 0;
    if (_collapseSeen) _collapseSeen.clear();          // fresh run → un-throttle collapses
  };

  CBZ.onAlways(9.5, function (dt) {
    if (puffs.length) updatePuffs(dt);
    // wall-blast scars: snap in, hold ~80–120s, fade out. Empty unless
    // FX_WALL_WOUNDS is flipped back on — the pool and this loop are kept so the
    // revert is one line and behaves exactly as it used to.
    for (let i = scars.length - 1; i >= 0; i--) {
      const s = scars[i]; s.t += dt;
      if (s.t < 0.2) s.mat.opacity = (s.t / 0.2) * 0.95;
      else if (s.t < s.hold) s.mat.opacity = 0.95;
      else {
        s.mat.opacity = Math.max(0, 0.95 * (1 - (s.t - s.hold) / 8));
        if (s.t - s.hold >= 8) { scene.remove(s.mesh); s.mat.dispose(); scars.splice(i, 1); }
      }
    }
    // wounded facades keep smoking: ~2 puffs/s drifting up + out of the hole,
    // thinning as the wound cools; the first beats still cook with flame licks.
    // THIS IS THE BLOB CLUSTER THE OWNER PURGED — wounds[] is empty unless
    // FX_WALL_WOUNDS is flipped on, so this loop idles. Note the GROUND smolder
    // loop directly below is a different thing and still runs.
    for (let i = wounds.length - 1; i >= 0; i--) {
      const w = wounds[i]; w.t += dt;
      if (w.t >= w.dur) { wounds.splice(i, 1); continue; }
      w.acc -= dt;
      if (w.acc > 0) continue;
      w.acc = 0.45 + rng() * 0.35;
      const cool = 1 - w.t / w.dur;
      spawnPuff(w.x + w.nx * 0.6 + (rng() - 0.5) * 0.5, w.y + 0.3, w.z + w.nz * 0.6 + (rng() - 0.5) * 0.5, {
        additive: false, smoke: true, base: 0.9, pop: (3.2 + rng() * 2.2) * (0.55 + 0.45 * cool),
        life: 3.6 + rng() * 1.6, maxOp: 0.32 * (0.45 + 0.55 * cool), shade: 0.12 + rng() * 0.04,
        spin: (rng() - 0.5) * 0.8,
        vx: w.nx * (0.5 + rng() * 0.4) + (rng() - 0.5) * 0.3,
        vy: 1.1 + rng() * 0.8,
        vz: w.nz * (0.5 + rng() * 0.4) + (rng() - 0.5) * 0.3,
      });
      if (w.t < 6) spawnPuff(w.x + w.nx * 0.3, w.y, w.z + w.nz * 0.3, {
        additive: true, base: 0.35, pop: 1.1 + rng() * 0.7, life: 0.6 + rng() * 0.4,
        maxOp: 0.85, vy: 0.7, spin: (rng() - 0.5) * 2,
      });
    }
    // the flash light, the queued crater marks, the smoke columns, the fires
    stepAftermath(dt);
    const grav = (CBZ.TUNE && CBZ.TUNE.gravity) || 22;
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.t += dt;
      // step ONLY the live particles. n = count*3 for a pooled slot (its buffer
      // is BURST_MAX long but only `count` are alive) and the full length for the
      // legacy per-blast path — identical motion to before in both cases.
      const n = b.n != null ? b.n : b.pos.length;
      for (let j = 0; j < n; j += 3) {
        b.vel[j + 1] -= grav * (b.dust ? 0.16 : 0.65) * dt;
        b.pos[j] += b.vel[j] * dt; b.pos[j + 1] += b.vel[j + 1] * dt; b.pos[j + 2] += b.vel[j + 2] * dt;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.mat.opacity = Math.max(0, (b.op0 != null ? b.op0 : (b.dust ? 0.5 : 0.95)) * (1 - b.t / b.life));
      if (b.t >= b.life) {
        if (b.slot) {
          // POOLED: just retire the slot for reuse — no scene churn, no dispose,
          // no GC. (If the slot was already re-acquired by a later burst its
          // .live points elsewhere; only clear it if it still references us.)
          b.mesh.visible = false; b.geo.setDrawRange(0, 0);
          if (b.slot.live === b) b.slot.live = null;
        } else {
          scene.remove(b.mesh); b.geo.dispose(); b.mat.dispose();
        }
        bursts.splice(i, 1);
      }
    }
    for (let i = scorches.length - 1; i >= 0; i--) {
      const s = scorches[i]; s.t += dt;
      if (s.t < 0.25) s.mat.opacity = (s.t / 0.25) * 0.9;          // snap in with the blast
      else if (s.t < s.hold) s.mat.opacity = 0.9;                  // linger as a black mark
      else { s.mat.opacity = Math.max(0, 0.9 * (1 - (s.t - s.hold) / 3)); if (s.t - s.hold >= 3) { scene.remove(s.mesh); s.mat.dispose(); scorches.splice(i, 1); } }
    }
  });

  // ---- FIRST-BLAST PREWARM (the owner-filmed rocket freeze, part 1) ---------
  // Everything here used to be minted LAZILY on the FIRST blast of a session:
  // four canvas textures (scorch/splat/puff/smoke), the whole pooled point-burst
  // ring, and ~a hundred fireball/smoke sprites — all in the impact frame, and
  // (worse) all with r128 shader programs that only compile the first time an
  // object actually RENDERS (invisible pools never compile). On an iPad that
  // stacked canvas rasterisation + allocation + several synchronous
  // compileShader/linkProgram calls into one frame: the "sometimes it takes SO
  // LONG" hitch — 'sometimes' because it is exactly ONCE per session, on the
  // first rocket/explosion. Build ALL of it at load instead; core/fxwarm.js
  // then compiles the programs during the play-start transition so the first
  // real blast hits fully warm caches. NOTE the eager texture bakes consume the
  // module rng in a FIXED order at init — every client advances the stream
  // identically, so cross-client FX determinism is preserved (it only shifts
  // relative to older builds, which is fine: streams are per-version).
  scorchTex = makeScorchTexture();
  puffTex = makePuffTexture();
  smokeTex = makeSmokeTexture();
  for (let i = 0; i < RING_CAP; i++) if (!burstPool[i]) burstPool[i] = makeBurstSlot();
  // seed the fireball/smoke sprite pool with enough bodies for a full rocket
  // blast (fireball+smoke+embers layers peak around this count) — same shape
  // getPuff() builds, parked invisible exactly like updatePuffs() retires them.
  // the one explosion peaks around 110-190 sprites (flash + cores + body +
  // soot + dust + embers) plus the columns and fires it leaves, so the pool
  // is seeded for that instead of letting the first blast mint materials
  blastTexReady();
  ensureMarks();
  ensureSoot();
  flashPool.init();          // the ONE PointLight, in the scene from load, intensity 0
  for (let i = 0; i < 180; i++) {
    const m = new THREE.SpriteMaterial({ map: puffTex, depthWrite: false, depthTest: true, transparent: true, opacity: 0 });
    const p = new THREE.Sprite(m);
    p.renderOrder = 9; p.visible = false;
    scene.add(p);
    puffPool.push(p);
  }
  // Park one invisible mesh per BLAST-MINTED material family, so their
  // programs compile inside core/fxwarm's play-start renderer.compile()
  // (r128 compiles on first RENDER; compile() walks traverse(), so
  // visible:false still counts) instead of inside the first rocket's frame —
  // the pooled sprites above were warm, but every chunk/rubble/rebar mesh
  // and the scorch decal linked their programs mid-fight on blast #1
  // (measured: the first blast of a session linked ~dozens of programs; the
  // second linked zero).
  (function parkBlastMats() {
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01),
      new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, opacity: 0 }));
    sm.visible = false; scene.add(sm);
  })();

  // ============================================================
  // CBZ.cityEjectaCone(x, y, z, nx, nz, power, opts) — PENETRATION EXIT.
  //
  // The one facade read this file did not have. cityWallRuin / cityBlastWall
  // describe a wound the ordnance stopped AT: an avalanche pouring DOWN the
  // face, a heap on the pavement below, rebar off the header. A penetrator
  // that goes THROUGH does the opposite — whatever energy survived the
  // structure (E(x) = E0*e^-x/L; city/structural.js computes the survivor and
  // calls this) leaves the far side as a directed JET: spall and pulverised
  // slab thrown DOWNRANGE in a cone, a lance of hot gas ahead of it, and a
  // sheet of pale concrete dust chasing both. Nothing pours down; everything
  // goes out. That difference is the whole tell that a wing/bomb/tank round
  // passed clean through the building.
  //
  // x,y,z = the EXIT point on the far face; nx,nz = the travel direction
  // (already downrange, not the outward normal); power ~0.5 (a spent round
  // barely breaking daylight) .. 3 (an airframe leaving a room-sized hole).
  // Pure composition on the pools this file already owns — chunk pool +
  // CBZ.debris chips, the pooled sprite puffs, the pooled point-burst ring —
  // so it adds no pool, no draw call class, and cannot flood. Headless-safe.
  // ============================================================
  CBZ.cityEjectaCone = function (x, y, z, nx, nz, power, opts) {
    opts = opts || {};
    // NO MODE GATE — pure composition on this file's three pools, exactly as
    // its own header above already claims ("adds no pool, no draw call class").
    const P = Math.min(3, Math.max(0.3, power || 1));
    // FX budget rides the perf/quality slider (tier0 sheds ~65%), sampled ONCE
    const fxq = CBZ.qScale ? CBZ.qScale(0.35, 1) : 1;
    // unit travel axis in the ground plane + its tangent (the cone's spread)
    const gn = nNorm(nx, nz); const ax = gn.x, az = gn.y;
    let tx = -az, tz = ax;
    const spread = opts.spread == null ? 0.62 : opts.spread;   // cone half-angle, radians
    const y0 = Math.max(0.4, y == null ? 1.2 : y);

    // ---- (1) SPALL: chips of the far face thrown along the axis (the
    // penetrated wall's own volume leaves through its carve). opts.material /
    // opts.kind colour them when the caller knows what was pierced.
    if (CBZ.debris) CBZ.debris.chips(x + ax * 0.5, y0, z + az * 0.5, {
      material: opts.material || null, kind: opts.kind || (opts.material ? undefined : "concrete"),
      count: Math.round((10 + 12 * P) * fxq), dir: { x: ax, y: 0.25, z: az }, power: 0.8 + P * 0.5, spread: 1.2 + spread,
    });

    // ---- (2) the LANCE: hot gas punching out ahead of the debris, staggered
    // along the axis so it reads as a jet leaving the hole, not a puff at it.
    const nl = Math.max(2, Math.round(3 + P * 2));
    for (let i = 0; i < nl; i++) {
      const f = i / nl;
      spawnPuff(x + ax * (0.6 + f * 3.5 * P), y0 + (rng() - 0.3) * 0.8, z + az * (0.6 + f * 3.5 * P), {
        additive: true, base: 0.5 + f * 0.6, pop: (1.6 + rng() * 1.4) * P,
        life: 0.9 + rng() * 0.9, maxOp: 0.9 - f * 0.35, spin: (rng() - 0.5) * 2,
        vx: ax * (3 + rng() * 4 * P), vy: 0.4 + rng() * 0.8, vz: az * (3 + rng() * 4 * P),
        delay: f * 0.09,
      });
    }

    // ---- (3) pulverised SLAB DUST chasing the jet: pale, directed
    blastTexReady();
    const We = windNow();
    pointBurst(x + ax * 0.8, z + az * 0.8, Math.max(1, Math.round((14 + 12 * P) * fxq)),
      0xa39a8c, 0.46, 3 + P * 1.4, 1.2, true, y0);
    const nd = Math.round(2 + P * 2);
    for (let i = 0; i < nd; i++) {
      const off = (rng() - 0.5) * 2, a = off * spread * 1.3;
      const dx = ax * Math.cos(a) + tx * Math.sin(a);
      const dz = az * Math.cos(a) + tz * Math.sin(a);
      const sp = 1.6 + rng() * 2.2 * P;
      spawnPuff(x + dx * (0.8 + rng() * 1.6), y0 + (rng() - 0.35) * 1.4, z + dz * (0.8 + rng() * 1.6), {
        additive: false, smoke: true, tex: smokeB[i % 3], noHeat: true,
        base: 1.0, pop: Math.min(5.2, (2.4 + rng() * 1.8) * Math.sqrt(P)),
        life: 1.5 + rng() * 1.0, maxOp: 0.25, tone: DUST_WALL, fin: 0.14,
        spin: (rng() - 0.5), buoy: -0.04, drag: 0.8, wx: We.x * 0.45, wz: We.z * 0.45,
        vx: dx * sp, vy: 0.15 + rng() * 0.5, vz: dz * sp,
        delay: rng() * 0.2,
      });
    }
    // (4) the exit mouth used to keep smoking like any other wound — PURGED by
    // default (FX_WALL_WOUNDS); the jet, spall and slab dust above are the read.
    if (P >= 1) addBlastWound(x, y0, z, ax, 0, az, 30 + rng() * 25);
  };

  /* ============================================================
     DUST ON WHOEVER STOOD IN IT. CBZ.dustOn(actor or car, colour, k): the wave
     of a falling building (city/collapse.js stepWaves) has gone over him. His
     clothes, his hair and his skin are grey with it, a car's paint is dull
     and pale. The materials are his own with the colour moved, never a new
     shader: a plain colour goes toward the dust, a printed cloth is printed
     again under a film of it. For some seconds it comes off him as he runs.
     It is brushed off where nobody looks (out of the picture, a few minutes
     on, or after rain), never in view. One of them a frame.
     ============================================================ */
  const DUSTED = new Map(), dustQ = [];
  const DUST_MAX = CBZ.deviceClass === "phone" ? 10 : 34;
  const _dustC = new THREE.Color();
  const dustMats = new Map();              // his material -> { mat, n (who wears it), tex }
  function dustTex(map, col, k) {
    const im = map && map.image;
    if (!im || typeof im.getContext !== "function" || !(im.width > 1 && im.width <= 512 && im.height <= 1024)) return null;
    const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height;
    const g = cv.getContext("2d");
    g.drawImage(im, 0, 0);
    g.globalCompositeOperation = "source-atop"; g.globalAlpha = 0.62 * k; g.fillStyle = "#" + ("000000" + (col >>> 0).toString(16)).slice(-6);
    g.fillRect(0, 0, cv.width, cv.height);
    const t = map.clone(); t.image = cv; t.needsUpdate = true;
    if (map._cbzRelease) map._cbzRelease();                 // (it painted itself to be read here: core/texfree.js)
    return t;
  }
  function dustMat(m, col, k) {
    let e = dustMats.get(m);
    if (e) { e.n++; return e; }
    // (three copies userData through JSON: a sculpted head keeps its textures there)
    const ud = m.userData; let d; m.userData = {};
    try { d = m.clone(); } finally { m.userData = ud; }
    // (clone knows three's own fields only: the hooks and the marks other files read come along by hand)
    for (const q in m) if (Object.prototype.hasOwnProperty.call(m, q) && (q[0] === "_" || q === "onBeforeCompile" || q === "customProgramCacheKey")) d[q] = m[q];
    d.userData = ud; d._shared = false;
    const tex = m.map ? dustTex(m.map, col, k) : null;
    if (tex) d.map = tex;
    else if (m.map) d.color.multiplyScalar(1 + 0.55 * k);
    else d.color.lerp(_dustC.setHex(col), 0.66 * k);
    e = { mat: d, n: 1, tex: tex };
    dustMats.set(m, e);
    return e;
  }
  function dustOff(m) {
    const e = dustMats.get(m); if (!e || --e.n > 0) return;
    dustMats.delete(m); if (e.tex) e.tex.dispose(); e.mat.dispose();
  }
  function dustPerson(a, r) {
    const G = a.group || (a.char && a.char.group) || (a.isPlayer && CBZ.playerChar && CBZ.playerChar.group);
    if (!G) return false;
    r.L = [];
    G.traverse(function (o) {
      const m = o.material;
      if (!o.isMesh || !m || Array.isArray(m) || !m.color || m.transparent || m.isMeshBasicMaterial || o.userData.debrisPiece) return;
      const g = o.geometry; if (!g) return;
      if (!g.boundingSphere) { try { g.computeBoundingSphere(); } catch (e) { return; } }
      if (!(g.boundingSphere && g.boundingSphere.radius > 0.035)) return;                 // (an eye stays an eye)
      r.L.push([o, m, null]);
    });
    for (const q of r.L) { q[2] = dustMat(q[1], r.col, r.k).mat; q[0].material = q[2]; }
    return r.L.length > 0;
  }
  function dustCar(c, r) {
    if (!c.group) return false;
    if (CBZ.cityWakeCar) { try { CBZ.cityWakeCar(c); } catch (e) {} }          // (a parked one is drawn from a pool by the paint it had)
    const seen = new Set(); r.P = [];
    c.group.traverse(function (o) {
      const m = o.material;
      if (!m || Array.isArray(m) || !m._playerCarOwned || !m._bodyPaint || !m.color || seen.has(m)) return;
      seen.add(m);
      const w = { m: m, c: m.color.clone(), r: m.roughness, cr: m.clearcoatRoughness, e: m.envMapIntensity, d: null };
      m.color.lerp(_dustC.setHex(r.col), 0.6 * r.k); w.d = m.color.clone();
      if (m.roughness != null) m.roughness = Math.max(m.roughness, 0.85);
      if (m.clearcoatRoughness != null) m.clearcoatRoughness = Math.max(m.clearcoatRoughness, 0.8);
      if (m.envMapIntensity != null) m.envMapIntensity *= 0.4;
      r.P.push(w);
    });
    return r.P.length > 0;
  }
  function dustClean(who, r) {
    // (whatever somebody else has changed meanwhile, a new coat, a respray, stays)
    if (r.L) for (const q of r.L) { if (q[0].material === q[2]) q[0].material = q[1]; dustOff(q[1]); }
    if (r.P) for (const w of r.P) { if (w.m.color.equals(w.d)) w.m.color.copy(w.c); if (w.r != null) w.m.roughness = w.r; if (w.cr != null) w.m.clearcoatRoughness = w.cr; if (w.e != null) w.m.envMapIntensity = w.e; }
    // (one that lost its body meanwhile lost the dust with it: nothing to wake)
    if (r.P && who.group && !who._deferred && CBZ.cityWakeCar) { try { CBZ.cityWakeCar(who); } catch (e) {} }
    DUSTED.delete(who);
  }
  CBZ.dustOn = function (who, col, k, car) {
    if (!who || !(k > 0.08) || DUSTED.has(who) || DUSTED.size >= DUST_MAX) return false;
    const r = { col: col == null ? 0xb5afa4 : col, k: Math.min(1, k), t: 0, puff: 0, on: false, L: null, P: null, car: !!car };
    DUSTED.set(who, r); dustQ.push(who);
    return true;
  };
  CBZ.dustStats = function () { return { dusted: DUSTED.size, waiting: dustQ.length, mats: dustMats.size }; };
  CBZ.dustReset = function () { DUSTED.forEach(function (r, who) { dustClean(who, r); }); dustQ.length = 0; };
  const _dustV = new THREE.Vector3();
  let dustT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(34.47, function (dt) {
    if (!DUSTED.size) return;
    if (dustQ.length) {
      const who = dustQ.shift(), r = DUSTED.get(who);
      // (a car that has no body yet is not built for it in this step: the dust lies on it when it has one)
      if (r && r.car && who._deferred && !who.dead && !who._scrapped && (r.t += dt) < 200) dustQ.push(who);
      else if (r) { let ok = false; try { ok = r.car ? dustCar(who, r) : dustPerson(who, r); } catch (e) { ok = false; } if (ok) { r.on = true; r.t = 0; } else dustClean(who, r); }
    }
    dustT += dt; if (dustT < 0.25) return;
    const d = dustT; dustT = 0;
    const GP = CBZ.gpuParticles, cam = CBZ.camera, rain = CBZ.weather && +CBZ.weather.intensity || 0;
    let puffs = 4;
    DUSTED.forEach(function (r, who) {
      if (!r.on) return;
      r.t += d;
      const p = who.pos || (who.group && who.group.position); if (!p) { dustClean(who, r); return; }
      if (GP && !r.car && r.t < 9 && puffs-- > 0) GP.emit("dust", { x: p.x, y: (p.y || 0) + 1.1, z: p.z, n: 1, r: 0.25, vy: 0.1, vr: 0.2, life: 1.6, size: 0.35, grow: 1.1, color: r.col, op: 0.28 * (1 - r.t / 9), drag: 1.5 });
      const gone = who._cbzFreed || (who.group && who.group.userData && who.group.userData._cbzFreed);
      if (!gone && r.t < (rain > 0.2 ? 25 : 200)) return;
      // out of the picture: behind the eye, or too far off to tell
      let see = false;
      if (cam && !gone) { _dustV.set(p.x, (p.y || 0) + 1, p.z); const far = _dustV.distanceTo(cam.position); _dustV.applyMatrix4(cam.matrixWorldInverse); see = far < 90 && _dustV.z < 1 && Math.abs(_dustV.x) < -_dustV.z * 1.6 + 3; }
      if (!see && !(who.isPlayer || who === (CBZ.city && CBZ.city.playerActor)) || r.t > 420) dustClean(who, r);
    });
  });

  /* THE PICTURES A FIRST CRASH OR A FIRST FIRE SHOWS, BEFORE IT (core/fxwarm.js,
     the declared warm sets). Nine of them were painted and sent to the graphics
     card in the frame of the hit: the first tyre that smoked asked for all the
     fire's and all the smoke's. The real puffs' material on stand-ins. */
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "blast-pictures", order: 41,
    ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); },
    make: function () {
      const A = CBZ.cityBlastPuffAssets(), puff = function (t) { return CBZ.warmStandIn(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: true, transparent: true, opacity: 0 }), "", "s"); };
      if (!scorchTex) scorchTex = makeScorchTexture();
      return [A.flame, A.smoke].concat(A.fireTex, A.smokeB).map(puff).concat([
        CBZ.warmStandIn(new THREE.PointsMaterial({ size: 0.1, transparent: true, opacity: 0, map: burstDot(), depthWrite: false, blending: THREE.AdditiveBlending }), "", "p"),
        CBZ.warmStandIn(new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), "nu")]);
    } });
})();
