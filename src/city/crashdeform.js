/* ============================================================
   city/crashdeform.js — REAL crash deformation: clamped radial vertex
   displacement in car-local space (the cheap GTA-era technique that ships).

   Every unified car's static panels are already baked into PER-CAR merged
   BufferGeometries (vehicles.js mergeStaticCarParts), so caving a fender in
   is a one-off loop over a few thousand floats AT IMPACT TIME — zero steady
   frame cost. WHY: the getaway car is the player's trophy. A nose that stays
   cratered after the wall, headlights that die for the night drive, a hood
   fluttering over the windshield until it tears off — that's the crash
   receipt you show off, same as rubber on the asphalt.

   Contracts honoured:
     • LAZY rest-position snapshot on a car's FIRST damage. SHARED geometry
       (box rigs, [C]-cycle template clones) is cloned+swapped and the
       pristine shared geo put back on reset — never displaced in place.
     • Displacement ACCUMULATES but is clamped per-vertex against a budget
       from rest: ~0.34u on outer panels, ~0.12u in the cabin band, so
       pillars/roof crumple less than fenders and the hull can never turn
       inside out.
     • LRU cap on concurrently-deformed cars (rides the LIVE quality tier,
       ~7..28) — the least-recently-hit one is silently restored to pristine
       when one past the cap takes damage.
     • Consequences past thresholds: headlights smashed dark (material
       pointer swap, pooled like the brake lights), the HOOD (cut out of the
       body by city/enginebay.js, with a real engine bay under it) buckles onto
       its safety catch, then springs up on its hinge, then is torn off and
       lies on the road (a rear engine's cover does the same from behind);
       struck-side
       door sags open, a dropped bumper drags sparks, glasshouse frosts over,
       and one engine-damage nudge at heavy cumulative deformation.
     • Headless harness: any stub-renderer throw flips a dead flag and the
       whole module no-ops (the skidDead convention).
     • DIRECTIONAL crumple: impact() now reads the car's own closing-velocity
       vector (car.vx/car.vz, falling back to heading*v) off the SAME record
       every call site already passes, blends it with the supplied impact dir,
       and stretches the crater's footprint along that travel axis — a T-bone
       digs a long gouge down the side, a square head-on caves the whole nose,
       not a radially-symmetric dimple either way.
     • Determinism: every random draw in this file (lid/door/bumper spring
       angles+phase, bumper-tilt sign, spark timing) runs off a local seeded
       LCG — NEVER Math.random() — so replay/multiplayer-sync stays bit-exact.
     • Eviction/fade: the LRU cap no longer silently pristine-snaps the oldest
       car the instant a 15th is damaged. evict() now prefers the entry that
       is FARTHEST from the camera (or fully off-screen) over the merely
       oldest, and the chosen car's panel craters/flaps FADE back to pristine
       over ~0.5s (vertex lerp + flap opacity-less swap timed to the same
       window) instead of popping in one frame.
     • Consequence ladder additions: a popped/leaning WHEEL state at high
       front/rear cumulative damage (the wheel tilts + sinks — cheap transform,
       no new geometry), and a non-uniform chassis-bend skew applied to the
       car's own visual root at very high cumulative damage (total>=3.2) so a
       totalled wreck reads as a bent hulk, not just a dented one.

   ============================================================
   AIRCRAFT (CBZ.cityAircraftImpactDeform) — the SAME system, not a second one.

   OWNER BRIEF: a plane hitting a tower must read as a catastrophe. Half of
   that is what happens to the BUILDING (city/aircraftimpact.js + the ordnance
   bus + city/structural.js); the other half is what happens to the AIRFRAME,
   and this file already owns "a vehicle that hit something looks like it hit
   something". So the airframe path REUSES every primitive above rather than
   authoring a parallel one:

     • the same LRU registry / rest snapshot / shared-geometry clone-and-swap
       contract / eviction fade,
     • the same clamped radial vertex displacement (carveMeshes, extracted
       verbatim out of the car path so both callers run identical maths) —
       just with an airframe-scale budget, because 0.34u of crumple on a 38 m
       fuselage is invisible,
     • the same absolute-set transform skew as bendChassis, extended with a
       Z-axis pinch so a nose crumple SHORTENS the airframe,
     • the same debris hand-off (crashfx's pool via cityDebrisAdopt) for small
       pieces, and city/aircraftimpact.js's wreck field for whole sheared
       sections that the pool refuses (its 3 m donation limit).

   Airframe-only consequences: a wing or tail SHEARING OFF and flying away
   under its residual velocity, and a wound that trails fuel smoke for a few
   seconds. Both ride existing systems. Behind CBZ.CONFIG.AIR_IMPACT_DEFORM.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  // ---- deterministic seeded LCG (NEVER Math.random() — replay/MP sync) ------
  let _rs = 24631;
  function rng() { _rs = (_rs * 1103515245 + 12345) & 0x7fffffff; return _rs / 0x7fffffff; }

  // concurrently-deformed cars (LRU) — rides the LIVE quality tier
  // (pause-menu slider): ~7 at tier 0 up to ~28 at tier 4 (mid-tier ≈ the
  // old 14). Read at use time — never snapshot the tier.
  function MAX_CARS() { return CBZ.qScale ? CBZ.qScale(7, 28) : 14; }
  const OUTER_BUDGET = 0.34, CABIN_BUDGET = 0.12;
  const DIMS_FALLBACK = { width: 2, length: 4.4, height: 1.5 };
  const FADE_T = 0.5;           // eviction fade-to-pristine window, seconds
  const damaged = [];          // LRU registry, oldest first; entries move to the tail when re-hit
  let dead = false;            // stub renderer / missing API → permanent no-op

  // AIRCRAFT entries share the registry but are addressed through their own
  // group (a craft record carries .group, an airtraffic record carries .grp,
  // and neither is shaped like a car record). One accessor pair keeps every
  // existing LRU/eviction/fade path working for both without branching.
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.AIR_IMPACT_DEFORM == null) CBZ.CONFIG.AIR_IMPACT_DEFORM = true;
  function entGroup(e) { return e.air ? e.airGroup : (e.car && e.car.group); }
  function entPos(e) {
    if (e.air) return e.airGroup && e.airGroup.position;
    return e.car && e.car.pos;
  }
  function entGone(e) {
    const grp = entGroup(e);
    if (e.air) return !grp || !grp.parent;
    // `_husk` — a BURNT-OUT HULK (city/vehicles.js) is `dead` but has not left
    // the world, and the whole point of it is the damage on it. Without this
    // clause the very next entryFor() sweep would release the entry, and
    // release() strips the flaps, un-pops the wheel and UN-BENDS the chassis
    // before its dropOnly early-out — so the wreck would straighten up.
    if (e.car._husk) return !grp || !grp.parent;
    return e.car.dead || !grp || !grp.parent;
  }

  // scratch (no per-impact allocation beyond the one-time rest snapshots)
  let _inv = null, _pt = null, _dir = null, _gInv = null, _gp = null, _wp = null, _wq = null;
  let _fwd = null, _vel = null;   // eviction off-screen test + directional-crumple scratch
  const deadTailMats = new Map();
  const deadHeadMats = new Map();   // live headlight material -> smashed-dark counterpart
  const frostMats = new Map();      // glass material -> crazed/frosted counterpart
  function ensureScratch() {
    if (_inv) return true;
    try {
      _inv = new THREE.Matrix4(); _gInv = new THREE.Matrix4();
      _pt = new THREE.Vector3(); _dir = new THREE.Vector3(); _gp = new THREE.Vector3();
      _wp = new THREE.Vector3(); _wq = new THREE.Quaternion();
      _fwd = new THREE.Vector3(); _vel = new THREE.Vector3();
    } catch (e) { dead = true; return false; }
    return true;
  }

  function dimsOf(grp) { return (grp.userData && grp.userData.vehicleDims) || DIMS_FALLBACK; }
  /* A dent writes float normals. A car body may hold its normals compressed
     (citystream.js quantizeStaticAttrs: a normalized Int8 attribute; compactGeo:
     _cbzQn) or only on the GPU (batch.js gpuOnlyAttrs). Convert the VALUES,
     never just the type: a zero normal lights a panel black, and only panels a
     dent moves are recomputed (the ab6b9d75 black cars). */
  function ensureFloatNormal(geo) {
    if (!geo || !geo.attributes || !geo.attributes.position) return;
    const pa = geo.attributes.position, n0 = geo.attributes.normal;
    if (CBZ.geoExpandAll && ((pa && pa._cbzQ) || (n0 && n0._cbzQn))) CBZ.geoExpandAll(geo);
    const n = geo.attributes.normal;
    if (!n) return;
    const d = (CBZ.arrayDescriptor || Object.getOwnPropertyDescriptor)(n, "array");
    const own = d && !d.get ? d.value : n._cbzHeld ? n.array : null;       // (_cbzHeld: core/heldpack.js, packed when nobody reads it)
    if (!n._cbzGO && (!own || own instanceof Float32Array)) return;
    // the GPU-only copy's CPU array, if a read-back still holds it (reading
    // n.array would force a synchronous read-back; the shape is enough)
    const src = own || (n._cbzGO && !n._cbzGone ? n.array : null);
    const N = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    if (src && src.length >= N.length) {
      const s = (!n.normalized || src instanceof Float32Array) ? 1
        : src instanceof Int8Array ? 1 / 127 : src instanceof Int16Array ? 1 / 32767
        : src instanceof Uint8Array ? 1 / 255 : src instanceof Uint16Array ? 1 / 65535 : 1;
      for (let i = 0; i < N.length; i++) { const v = src[i] * s; N[i] = v < -1 ? -1 : v; }
    } else if (geo.computeVertexNormals) geo.computeVertexNormals();
  }

  // squared camera distance of an entry's car (Infinity if no camera/pos —
  // treated as "farthest", same as off-screen, so it's evicted first).
  function camDist2(e) {
    const cam = CBZ.camera && CBZ.camera.position;
    const p = entPos(e);
    if (!cam || !p) return Infinity;
    const dx = p.x - cam.x, dz = p.z - cam.z;
    return dx * dx + dz * dz;
  }
  // is this car's position behind/outside the camera frustum, roughly? cheap
  // dot-product test against camera forward (no full frustum math needed —
  // we only need "definitely off-screen" to prefer it for eviction).
  function offScreen(e) {
    const cam = CBZ.camera;
    const ep = entPos(e);
    if (!cam || !cam.position || !ep || !_fwd) return false;
    const dx = ep.x - cam.position.x, dz = ep.z - cam.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return false;
    // camera forward in the XZ plane (three.js looks down -Z by default)
    _fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const dot = (dx / d) * _fwd.x + (dz / d) * _fwd.z;
    return dot < 0.2;   // well outside the forward cone → off-screen-ish
  }
  // pick the eviction victim: prefer farthest-from-camera / off-screen pieces
  // (the same "evict what the player can't see" rule crashfx's recycleChunk
  // already applies to chunks) over the merely oldest LRU entry. Falls back
  // to the literal oldest (damaged[0]) only when every car is in view.
  function evictPick() {
    let bestIdx = -1, bestD2 = -1;
    for (let i = 0; i < damaged.length; i++) {
      const e = damaged[i];
      if (e.fading) continue;          // already on its way out — don't double-pick
      const off = offScreen(e);
      const d2 = camDist2(e);
      // off-screen entries always outrank on-screen ones for eviction;
      // among equals, farther wins. A deformed AIRFRAME outranks nothing — a
      // crashed plane is a permanent landmark of what the player did, so cars
      // are always evicted first and an air entry only goes when it is the
      // only thing left to give. A BURNT-OUT CAR HULK is the same kind of
      // landmark and is protected the same way: a wreck that quietly
      // straightens itself out because a fender-bender happened elsewhere is
      // the world forgetting what you did to it.
      const permanent = e.air || (e.car && (e.car._husk || e.car._kept));       // (or a car a shop has had apart: what was sold off it stays sold)
      const score = (permanent ? 0 : 1e18) + (off ? 1e12 : 0) + d2;
      if (score > bestD2) { bestD2 = score; bestIdx = i; }
    }
    if (bestIdx < 0) bestIdx = 0;       // everything mid-fade or no camera — oldest
    return damaged[bestIdx];
  }

  // ---- registry --------------------------------------------------------
  function entryFor(car, create) {
    for (let i = 0; i < damaged.length; i++) {
      const e = damaged[i];
      if (e.car === car) {
        if (i !== damaged.length - 1) { damaged.splice(i, 1); damaged.push(e); }   // LRU touch
        if (e.fading) { e.fading = false; e.fadeT = 0; const fi = fading.indexOf(e); if (fi >= 0) fading.splice(fi, 1); }   // re-hit cancels the fade
        return e;
      }
    }
    if (!create) return null;
    // sweep entries whose car/airframe already left the world (exploded / cleared)
    for (let i = damaged.length - 1; i >= 0; i--) {
      const e = damaged[i];
      if (entGone(e)) release(e, true);
    }
    // settle any fades that finished while we weren't ticking (e.g. several
    // impacts land in the same frame) before counting toward the cap
    for (let i = fading.length - 1; i >= 0; i--) if (fading[i].fadeT >= FADE_T) { release(fading[i], false); fading.splice(i, 1); }
    if (damaged.length - fading.length >= MAX_CARS()) startFade(evictPick());   // distance-aware eviction, faded not snapped
    const e = {
      car, meshes: null, glass: null,
      front: 0, rear: 0, sideL: 0, sideR: 0, total: 0,
      lids: null, hits: null, shown: null, due: 0, panes: null, behind: false, frosted: false, nudged: false,
      wheels0: null, lined: false, bendApplied: false, bendRotZ: 0, bendRotX: 0, bendScale: null,
      fading: false, fadeT: 0,
      // ---- aircraft-only state (unset for cars; costs one hidden-class slot) ----
      air: false, airGroup: null, airDims: null, airShear: 0, airWound: null, airBurn: 0,
    };
    damaged.push(e);
    return e;
  }

  // ---- eviction fade: instead of release()'s instant pristine-snap, the
  // evicted car's craters/flaps lerp back to rest over FADE_T seconds. The
  // entry stays in `damaged` (marked .fading) so a re-hit before the fade
  // completes simply cancels the fade (see entryFor's LRU-touch path below);
  // once it completes, release() does the real cleanup + hand the geometry
  // back. flaps fade their opacity-less swap by easing rotation back toward
  // closed/seated so they don't just vanish mid-swing.
  const fading = [];
  function startFade(e) {
    if (!e || e.fading) return;
    e.fading = true; e.fadeT = 0;
    fading.push(e);
  }

  // dropOnly: the car is being torn down anyway — just forget it, touch nothing
  function release(e, dropOnly) {
    const i = damaged.indexOf(e);
    if (i >= 0) damaged.splice(i, 1);
    const fi = fading.indexOf(e);
    if (fi >= 0) fading.splice(fi, 1);
    e.fading = false;
    if (PARTS() && !e.air) PARTS().reset(e, dropOnly);
    dropLids(e, dropOnly);
    unbendChassis(e);
    if (dropOnly) return;
    if (e.wheels0) { for (const q of e.wheels0) { q.w.position.x -= q.x; q.w.position.z -= q.z; } e.wheels0 = null; }
    // the metal is straight again, so the box it collides with is whole again
    { const C = !e.air && e.car && e.car._crash; if (C) { C.front = C.rear = C.left = C.right = 0; C.post = null; C.jam = 0; } if (!e.air && e.car) e.car._parts = null; }
    if (e.meshes) for (let m = 0; m < e.meshes.length; m++) {
      const r = e.meshes[m], mesh = r.mesh;
      if (r.own) continue;                                // the lid and the bay went with dropLids
      try {
        if (r.orig) {
          // we deformed a clone of a SHARED geometry: hand the pristine
          // original back and dispose our per-car copy (the sacred contract)
          if (mesh.geometry && mesh.geometry !== r.orig && mesh.geometry.dispose) mesh.geometry.dispose();
          mesh.geometry = r.orig;
        } else if (r.base && mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position) {
          if (r.rest0) r.base = r.rest0;
          const attr = mesh.geometry.attributes.position;
          if (attr.array && attr.array.length !== r.base.length) continue;   // it is no longer the geometry we dented (a hood opened by hand, shut again)
          if (mesh.geometry.attributes.cbzDent) mesh.geometry.deleteAttribute("cbzDent");
          if (attr.array) {
            attr.array.set(r.base);                       // memcpy back to rest
            attr.needsUpdate = true;
            if (mesh.geometry.computeVertexNormals) {
              ensureFloatNormal(mesh.geometry);
              mesh.geometry.computeVertexNormals();
            }
          }
          if (r.bsr != null && mesh.geometry.boundingSphere) mesh.geometry.boundingSphere.radius = r.bsr; // un-widen the cull sphere
        }
      } catch (err) {}
    }
    if (e.glass) for (let gl = 0; gl < e.glass.length; gl++) e.glass[gl].mesh.material = e.glass[gl].mat;
    if (e.car && CBZ.carGlass && CBZ.carGlass.resetCar) CBZ.carGlass.resetCar(e.car);
  }

  function isOccupantSubtree(o) {
    if (!o) return false;
    if (o.isSkinnedMesh) return true;
    const ud = o.userData;
    if (ud && (ud.occupant || ud.humanScale || ud.characterMetric || ud.people)) return true;
    const nm = o.name;
    if (nm === "people" || (nm && nm.indexOf("sever-stump-") === 0)) return true;
    return false;
  }
  // collect deformable panel meshes, pruning wheel & seated-occupant subtrees
  function collect(o, list) {
    if (o.userData && o.userData.playerWheel) return;
    // a blood decal (gore.js) is not a panel: it rides the dented host and
    // refits itself onto the new surface, so it must never be dented itself
    if (o.userData && o.userData.goreDecal) return;
    if (o.userData && (o.userData._cbzCarGlassTeeth || o.userData._cbzCarPane || o.userData.carGlass)) return;
    // the open lid and the engine bay are registered by adoptLid, with their own rest shape
    if (o.userData && o.userData.engineBay) return;
    // seated people/corpses inside the cabin must never have their SkinnedMesh
    // bind vertices warped by car-panel denting
    if (isOccupantSubtree(o)) return;
    if (o.geometry && o.material && !Array.isArray(o.material) &&
        o.geometry.attributes && o.geometry.attributes.position &&
        o.geometry.attributes.position.itemSize === 3) list.push(o);
    const ch = o.children;
    for (let i = 0; i < ch.length; i++) collect(ch[i], list);
  }
  const isRoom = (o) => o.name === "cabin_room" || o.name === "cabin_lite";      // (the two finenesses of one cabin: city/playercars.js)
  // this car's own copy of a shared panel, unpacked (clearCars/explodeCar may dispose it)
  function panelCopy(geo) { const c = geo.clone(); c._shared = false; c._cbzFar = geo._cbzFar; ensureFloatNormal(c); return c; }
  /* A PANEL CAN ONLY BEND WHERE IT HAS CORNERS. The flat face of a nose or a
     tail is a couple of dozen big triangles round its rim, so a hit in the
     middle of it moved the grille, the plate and the lamps in and left the
     painted face where it was, over them. Edges longer than L are halved (by
     length alone, so two triangles that share an edge split it alike and no
     crack opens), twice. */
  const REFINE_L = 0.30;
  // (most: how long an edge may stay at a place, asked of its middle, so that two triangles still agree on the edge between them)
  function refine(geo, most, passes) {
    for (let pass = 0; pass < (passes || 2); pass++) {
      const pos = geo.attributes.position; if (geo.index || !pos || pos.itemSize !== 3) return geo;
      const p = pos.array, nT = (pos.count / 3) | 0, L2 = REFINE_L * REFINE_L, names = Object.keys(geo.attributes);
      const len = function (a, b) { const x = p[a] - p[b], y = p[a + 1] - p[b + 1], z = p[a + 2] - p[b + 2], l = most && most((p[a] + p[b]) / 2, (p[a + 1] + p[b + 1]) / 2, (p[a + 2] + p[b + 2]) / 2); return x * x + y * y + z * z > (l ? l * l : L2); };
      const cut = new Uint8Array(nT); let more = 0;
      for (let t = 0; t < nT; t++) {
        const o = t * 9, m = (len(o, o + 3) ? 1 : 0) | (len(o + 3, o + 6) ? 2 : 0) | (len(o + 6, o) ? 4 : 0);
        cut[t] = m; more += (m & 1) + (m >> 1 & 1) + (m >> 2);
      }
      if (!more || more > 6000) return geo;
      const N = (nT + more) * 3, out = {};
      for (const k of names) { const A = geo.attributes[k], S = A.itemSize, src = A.array, D = new src.constructor(N * S); let w = 0;
        const put = function (a, b) { for (let c = 0; c < S; c++) D[w++] = b < 0 ? src[a * S + c] : (src[a * S + c] + src[b * S + c]) / 2; };
        for (let t = 0; t < nT; t++) {
          const i = t * 3, m = cut[t];
          if (!m) { for (let c = 0; c < 3 * S; c++) D[w++] = src[i * S + c]; continue; }
          // corners A B C, halves AB BC CA: fan them so every cut edge gets its middle
          const a = [i, -1], b = [i + 1, -1], c = [i + 2, -1], ab = [i, i + 1], bc = [i + 1, i + 2], ca = [i + 2, i];
          const T = m === 7 ? [a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca] : m === 1 ? [a, ab, c, ab, b, c] : m === 2 ? [b, bc, a, bc, c, a] : m === 4 ? [c, ca, b, ca, a, b]
            : m === 3 ? [ab, b, bc, a, ab, bc, a, bc, c] : m === 6 ? [bc, c, ca, b, bc, ca, b, ca, a] : [ca, a, ab, c, ca, ab, c, ab, b];
          for (const q of T) put(q[0], q[1]);
        }
        out[k] = new THREE.BufferAttribute(D, S, A.normalized); }
      for (const k of names) geo.setAttribute(k, out[k]);
    }
    return geo;
  }
  /* A BULLET HOLE IS IN THE METAL. gunfx.js lays each on its panel's own
     triangles and puts it back on them after a dent; but a panel that is cut or
     given more corners has other triangles, and the hole was left standing in the
     air. Before a hit every hole on the car joins the ledger: it folds with it. */
  function holes(e) {
    for (let i = 0, n = e.meshes.length; i < n; i++) {
      const ch = e.meshes[i].mesh.children;
      for (let k = 0; k < ch.length; k++) { const h = ch[k], P = h._bulletHole && h.geometry && h.geometry.attributes.position; if (P && !e.meshes.some(function (r) { return r.mesh === h; })) { h.updateMatrixWorld(true); e.meshes.push({ mesh: h, orig: null, bsr: null, base: new Float32Array(P.array), n: e.hitN || 0, keepN: true, extra: true, hole: true }); } }
    }
  }
  CBZ.carPanelCopy = panelCopy;               // city/enginebay.js cuts a hood out of one
  /* THE LEDGER. One record a mesh: { mesh, orig (the shared geometry it wore),
     base (its shape before any of this), n (the last hit it has taken) }. A mesh
     gets its own copy only when a hit reaches it, and takes its hits when its turn
     comes: a crash bends twenty meshes, the biggest of them copied, given corners
     and relit, and all of it on the frame of the contact was a freeze on a phone.
     The paint goes first; the rest follow over the next few frames, while the car
     is still riding down its own nose. */
  function snapshot(e, root, budget) {
    const list = [];
    collect(root, list);
    const paint = function (m) { return m.material._bodyPaint || m.material._playerCarOwned ? 1 : 0; };
    if (!e.air) list.sort(function (a, b) { return paint(b) - paint(a); });
    e.meshes = list.map(function (mesh) { return { mesh: mesh, orig: null, bsr: null, base: null, n: e.hitN || 0, budget: budget == null ? OUTER_BUDGET : budget }; });
    if (e.air) for (let i = 0; i < e.meshes.length; i++) ready(e, e.meshes[i]);
  }
  /* ONE STEP TOWARDS IT, for metal that has time (a blast beside a row of cars: 170 to 250 ms in the frame of the flash, looks/tour/sh,
     24 Dec 2026). A panel of a car nobody has touched lies packed (core/heldpack.js), is shared, and has too few corners: first the
     other thread opens it, then it is copied, then it gets its corners; the hit itself comes last. true: something was done, or is
     being waited for; false: ready() has little left to do. */
  function towards(e, r, idle) {
    if (r.base || e.air || r.lined !== undefined || (e.lined && isRoom(r.mesh))) return false;
    const mesh = r.mesh, geo = mesh.geometry._carLodSrc || mesh.geometry; if (!geo._shared) return false;
    mesh.updateWorldMatrix(true, false); _gInv.copy(e.car.group.matrixWorld).invert();
    let near = false; for (let i = 0; i < e.hits.length && !near; i++) if (e.hits[i].i > r.n && reaches(e, r, e.hits[i])) near = true;
    if (!near) return false;
    if (r.of !== geo) { r.copy = null; r.fine = false; r.of = geo; r.wait = 0; }
    if (!r.copy) {
      const H = CBZ.held; let here = true;
      if (H && H.want && r.wait < 45) { for (const k in geo.attributes) { const a = geo.attributes[k]; if (a && a._cbzZ && !H.want(a)) here = false; } if (geo.index && geo.index._cbzZ && !H.want(geo.index)) here = false; }
      if (!here) { r.wait++; idle.n++; return true; }
      r.copy = panelCopy(geo); return true;
    }
    if (!r.fine && (mesh.material._bodyPaint || mesh.material._playerCarOwned)) { refine(r.copy); r.fine = true; return true; }
    return false;
  }
  function ready(e, r) {
    const lined = e.lined && isRoom(r.mesh) && !r.lined;
    if (r.base && !lined) return r;
    const mesh = r.mesh; let geo = lined && r.orig ? r.orig : mesh.geometry;
    // a far car wearing its simplified twin (carlod.js) dents its REAL body
    if (geo._carLodSrc) { geo = geo._carLodSrc; mesh.geometry = geo; }
    if (geo._shared) {                      // box rig / [C]-cycle template cache
      r.orig = geo;
      if (mesh.geometry !== geo && !mesh.geometry._shared) mesh.geometry.dispose();
      const fine = !lined && r.copy && r.of === geo && r.fine;
      geo = !lined && r.copy && r.of === geo ? r.copy : panelCopy(geo); r.copy = null;
      /* The cabin's lining is a few long planes a hand inside the skin. Caved in
         with it they stayed straight between their far corners and came out through
         the door: a car struck in the side gets a lining that can bend. */
      if (lined) { r.lined = true; r.n = 0; if (geo.index) { const g = geo.toNonIndexed(); g._shared = false; g._cbzFar = geo._cbzFar; g.boundingSphere = geo.boundingSphere; geo = g; } refine(geo); }
      else if (!fine && (mesh.material._bodyPaint || mesh.material._playerCarOwned)) refine(geo);
      mesh.geometry = geo;
    } else { if (lined) r.lined = true; ensureFloatNormal(geo); }
    // craters move verts up to the outer budget past the rest hull — widen the
    // cull sphere once so a deformed fender can't flicker out at screen edge
    if (r.bsr == null && geo.boundingSphere && geo.boundingSphere.radius != null) { r.bsr = geo.boundingSphere.radius; geo.boundingSphere.radius += r.budget; }
    r.base = new Float32Array(geo.attributes.position.array); r.rest0 = r.press = null;
    return r;
  }
  // can this hit touch this mesh at all? asked of its bounds, in the car's own frame
  const _rv = typeof THREE !== "undefined" ? new THREE.Vector3() : null;
  function reaches(e, r, h) {
    const geo = r.mesh.geometry._carLodSrc || r.mesh.geometry; if (!geo.boundingSphere && geo.computeBoundingSphere) geo.computeBoundingSphere();
    const S = geo.boundingSphere; if (!S) return true;
    _rv.copy(S.center).applyMatrix4(r.mesh.matrixWorld).applyMatrix4(_gInv); const rad = S.radius * 1.1 + 0.05, x = _rv.x - h.p.x, z = _rv.z - h.p.z;
    if (h.fold) { const f = h.fold, a = x * f.n.x + z * f.n.z, b = Math.abs(x * f.n.z - z * f.n.x); if (a - rad < f.reach && b - rad < f.half + CBZ.crashPhys.spread(f)) return true; if (!h.both) return false; }
    const y = _rv.y - h.p.y; return Math.sqrt(x * x + y * y + z * z) < h.R * h.st + rad;
  }
  // give a mesh every hit it has not had
  function catchUp(e, r) {
    if (e.lined && isRoom(r.mesh) && !r.lined) ready(e, r);
    if (r.n >= (e.hitN || 0) && (r.base || !r.lined)) return;
    const grp = e.car.group; r.mesh.updateWorldMatrix(true, false); _gInv.copy(grp.matrixWorld).invert();
    for (let i = 0; i < e.hits.length; i++) { const h = e.hits[i]; if (h.i <= r.n) continue; if (r.base || reaches(e, r, h)) { ready(e, r); replay(e, [r], h.i - 1, h.i); } }
    r.n = e.hitN;
  }
  /* BEFORE THE BLOW. The metal that will fold has to be opened, copied and given its corners first, a panel at a
     time, and that took the frames in which the two noses had long passed into each other. vehicles.js says when two
     cars are half a second from each other: then it is done ahead, one panel a frame. true: there is more to do. */
  const braced = [];
  // (most panels are small: as many as two milliseconds hold)
  function brace(car, end) { const t0 = performance.now(); let more = true; for (let i = 0; i < 12 && more; i++) { more = brace1(car, end); if (performance.now() - t0 > 2) break; } return more; }
  function brace1(car, end) {
    if (dead || !car || !car.group || !ensureScratch()) return false;
    let e = null; for (const q of damaged) if (q.car === car) e = q;
    if (!e) { if (damaged.length - fading.length >= MAX_CARS()) return false; e = entryFor(car, true); e.braced = true; braced.push(e); }
    e.braceT = 1.6; if (e.fading || e.air) return false; const root = (car.group.userData && car.group.userData.carVisual) || car.group;
    if (!e.meshes) { snapshot(e, root); findMats(e, root); return true; }
    const L = dimsOf(car.group).length || 4.6; car.group.updateWorldMatrix(true, true); _gInv.copy(car.group.matrixWorld).invert();
    for (const r of e.meshes) {
      if (r.base || r.far) continue; const mesh = r.mesh, geo = mesh.geometry._carLodSrc || mesh.geometry; if (!geo.boundingSphere) { if (!geo.attributes.position.array) { r.far = true; continue; } geo.computeBoundingSphere(); }
      _rv.copy(geo.boundingSphere.center).applyMatrix4(mesh.matrixWorld).applyMatrix4(_gInv); if ((_rv.z * end) + geo.boundingSphere.radius < L * 0.2 || isRoom(mesh)) { r.far = true; continue; }
      if (geo._shared && !r.copy) { const H = CBZ.held; let here = true; if (H && H.want && (r.wait || 0) < 20) for (const k in geo.attributes) { const a = geo.attributes[k]; if (a && a._cbzZ && !H.want(a)) here = false; } if (!here) { r.wait = (r.wait || 0) + 1; continue; } r.of = geo; r.fine = false; r.copy = panelCopy(geo); return true; }
      if (geo._shared && !r.fine && (mesh.material._bodyPaint || mesh.material._playerCarOwned)) { refine(r.copy); r.fine = true; return true; }
      ready(e, r); return true;
    }
    // the hood last: cut out along its gap and still shut (seventeen milliseconds that used to fall into the bang)
    const EB = CBZ.engineBay; if (end > 0 && EB && !e.cutAhead && !(car._parts && car._parts.hood) && EB.has(car, "front") && !EB.isRear(EB.kindOf(car))) { e.cutAhead = 1; if (!EB.get(car, "front")) { try { settle(e); const H = EB.open(car, "front", { recs: e.meshes, own: panelCopy, later: true }); if (H) { e.cutAhead = 2; H.crash = "shut"; if (H.hitN == null) H.hitN = 0; H.onFresh = function () { adoptLid(e, H); }; adoptLid(e, H); EB.angle(H, 0); } } catch (err) { e.cutAhead = 1; } } return true; }
    return false;
  }
  function braceTick(dt) { for (let i = braced.length - 1; i >= 0; i--) { const e = braced[i]; if (e.hitN || damaged.indexOf(e) < 0) { e.braced = false; braced.splice(i, 1); continue; } if ((e.braceT -= dt) > 0) continue; braced.splice(i, 1); if (e.cutAhead === 2 && CBZ.engineBay) { const H = CBZ.engineBay.get(e.car, "front"); if (H && !H.gone) { H.crash = null; H.hold = null; try { CBZ.engineBay.close(e.car, "front"); CBZ.carDents.closed(e.car, H); } catch (err) {} } } const C = e.car._crash, P = e.car._parts, keep = C && [C.front, C.rear, C.left, C.right, C.jam]; release(e, false); if (C) { C.front = keep[0]; C.rear = keep[1]; C.left = keep[2]; C.right = keep[3]; C.jam = keep[4]; } e.car._parts = P; } }
  // the panels that are ready take the fold in the frame of the blow, the largest first, as many as a few milliseconds hold
  let foldAtNow = -1, foldSpent = 0;
  function foldNow(e) {
    if (foldAtNow !== (CBZ.now || 0)) { foldAtNow = CBZ.now || 0; foldSpent = 0; }                    // (one share for all the cars of this frame)
    const t0 = performance.now() - foldSpent, L = e.meshes.filter(function (r) { return r.base && r.n < e.hitN; }).sort(function (a, b) { return (b.skin ? 1e7 : 0) + b.base.length - (a.skin ? 1e7 : 0) - a.base.length; });      // (the hood is what everybody looks at)
    for (const r of L) { catchUp(e, r); if (performance.now() - t0 > SHARE * 0.8) break; }
    foldSpent = performance.now() - t0;
  }
  // everything, now: somebody is about to cut into it
  function settle(e) { if (!e.behind) return; e.behind = e.soon = false; if (!ensureScratch()) return; e.car.group.updateWorldMatrix(true, true); for (let i = 0; i < e.meshes.length; i++) catchUp(e, e.meshes[i]); }

  // ---- material reads: dead lamps + frosted glass ------------------------
  function isHeadMat(m) {
    // Key off the cool white EMISSIVE (high g+b) — robust to carfx's dark-lens
    // headlights (color 0x222018) and the old Lambert lamps alike; excludes red tails.
    return !!(m && m.emissive && m.emissive.b > 0.6 && m.emissive.g > 0.6);
  }
  function isGlassMat(m) {
    if (!m || !m.color) return false;
    if (m._playerCarOwned || m._bodyPaint) return false; // per-car PAINT clones — dark blue fleet coats read "glassy" by hue alone
    if (m.vertexColors) return false;   // a vertex-shaded cabin piece (playercars.js dressCabin) is never a pane
    if (m.transmission > 0) return true;
    return !!(m.color.b - m.color.r > 0.045 && m.color.b < 0.4 && m.color.r < 0.25);
  }
  function swappedMat(src, cache, tint) {
    let out = cache.get(src);
    if (!out) {
      out = src.clone ? src.clone() : src;
      if (out !== src) {
        if (out.color && out.color.setHex) out.color.setHex(tint.color);
        if (out.emissive && out.emissive.setHex) out.emissive.setHex(tint.emissive);
        out.emissiveIntensity = tint.ei;
        out._shared = true;                   // one per source mat for the whole city, never disposed
      }
      cache.set(src, out);
    }
    return out;
  }
  function findMats(e, root) {
    e.glass = [];
    root.traverse(function (o) {
      const m = o.material;
      if (!m || Array.isArray(m) || !o.geometry) return;
      if (!isHeadMat(m) && isGlassMat(m)) e.glass.push({ mesh: o, mat: m });
    });
  }
  // Shared procedural laminated safety-glass crazing texture for crashed windshields
  let _crazeTex = null;
  function crazeTex() {
    if (_crazeTex) return _crazeTex;
    try {
      const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S;
      const x = cv.getContext("2d");
      x.fillStyle = "#9ab2be"; x.fillRect(0, 0, S, S);
      let rs = 91823;
      const r = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
      // Fine tempered-glass cellular crazing base
      for (let i = 0; i < 160; i++) {
        const px = r() * S, py = r() * S, a = r() * 6.283, l = 10 + r() * 28;
        x.strokeStyle = r() < 0.6 ? "rgba(240,250,255,0.42)" : "rgba(24,40,48,0.28)";
        x.lineWidth = 0.8 + r() * 0.9;
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
      }
      // Two overlapping laminated spiderweb impact centres
      for (const c0 of [[S * 0.36, S * 0.44], [S * 0.68, S * 0.56]]) {
        const cx = c0[0], cy = c0[1], sp = 14;
        for (let i = 0; i < sp; i++) {
          const a = (i / sp) * 6.283 + (r() - 0.5) * 0.28, len = 46 + r() * 76;
          x.strokeStyle = "rgba(18,32,40,0.45)"; x.lineWidth = 1.6;
          x.beginPath(); x.moveTo(cx + 1, cy + 1); x.lineTo(cx + Math.cos(a) * len + 1, cy + Math.sin(a) * len + 1); x.stroke();
          x.strokeStyle = "rgba(246,253,255,0.88)"; x.lineWidth = 1.25;
          x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); x.stroke();
        }
        for (const rr of [14, 28, 46, 68]) {
          x.strokeStyle = "rgba(240,250,255,0.62)"; x.lineWidth = 0.9;
          for (let i = 0; i < sp; i++) {
            const a0 = (i / sp) * 6.283, a1 = ((i + 1) / sp) * 6.283;
            const r0 = rr * (0.82 + r() * 0.36), r1 = rr * (0.82 + r() * 0.36);
            x.beginPath(); x.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0);
            x.lineTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1); x.stroke();
          }
        }
        const g = x.createRadialGradient(cx, cy, 1, cx, cy, 18);
        g.addColorStop(0, "rgba(255,255,255,0.92)"); g.addColorStop(1, "rgba(220,240,248,0)");
        x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 18, 0, 6.283); x.fill();
      }
      _crazeTex = new THREE.CanvasTexture(cv);
      _crazeTex.wrapS = _crazeTex.wrapT = THREE.RepeatWrapping;
      _crazeTex.repeat.set(2, 2);
    } catch (e) { _crazeTex = null; }
    return _crazeTex;
  }
  function frostGlass(e) {
    if (e.frosted) return;
    e.frosted = true;
    if (e.car && CBZ.carGlass && CBZ.carGlass.crash) {
      (e.panes || (e.panes = [])).push(null); e.due = Math.max(e.due, 1); return;            // all of it, a pane a frame (the tick)
    }
    if (!e.glass) return;
    const ct = crazeTex();
    for (let i = 0; i < e.glass.length; i++) {
      const gl = e.glass[i];
      const fm = swappedMat(gl.mat, frostMats, { color: 0xc2d4de, emissive: 0x3b4852, ei: 0.32 });
      if (fm !== gl.mat) {
        if (ct && !fm.map) { fm.map = ct; if ("bumpMap" in fm) { fm.bumpMap = ct; fm.bumpScale = 0.015; } fm.needsUpdate = true; }
        if (fm.transparent && fm.opacity < 0.78) { fm.opacity = 0.82; fm.depthWrite = true; }
        if (fm.transmission) { fm.transmission = 0.16; fm.opacity = 0.88; fm.roughness = 0.34; }
      }
      gl.mesh.material = fm;
    }
  }

  /* ============================================================
     THE BURNT-OUT LOOK — two public verbs, both composed entirely from what
     this file already does. Nothing new is drawn.

     WHY THEY LIVE HERE: `city/vehicles.js` needed a wreck to STAY in the world
     after a cook-off (a car used to delete itself one frame after exploding,
     while aircraft leave hulks), and everything that makes a hulk read as a
     hulk was already written in this file and simply never reachable from
     outside it — the crazed glass, the dead lamps, the sprung hood, the
     splayed wheel, the buckled chassis. Exporting them is a migration, not a
     feature: `cityCarBurnOut` is ~15 lines of orchestration over five existing
     private functions plus one material cache, and the alternative was
     vehicles.js re-authoring all of it against geometry it does not own.

     `CBZ.cityCarFrost(car)` — just the glass. An overpressure takes the
     windows out long before it caves a panel, and the crater ladder only
     crazes glass once a panel is DEEPLY caved (right for a kerb scrape, wrong
     for a blast), so systems/impactbus.js's vehicle coupling calls this
     directly.
     ============================================================ */
  const charMats = new Map();       // source material -> its scorched counterpart
  // A char is a MULTIPLY, never a fixed tint: a red taxi and a white van must
  // burn to different blacks or the whole street ends up the same charcoal
  // prop. Matches city/playeraircraft.js's charAircraftWreck, which already
  // does exactly this to a downed airframe (0.22 colour / 0.08 emissive).
  // WHAT A BURNT CAR IS (2026-09-28): not the paint at 20% (a red taxi read
  // as a dark red taxi, still glossy). The paint burns off: what is left is
  // soot-black sheet steel going to rust-brown where the heat was worst, with
  // only a trace of the original colour in the black. Matte, no gloss, no
  // glow. The per-source-material hash picks soot or rust, so a street of
  // wrecks is mottled instead of one charcoal prop.
  const SOOT = { r: 0.085, g: 0.078, b: 0.072 }, RUST = { r: 0.21, g: 0.11, b: 0.06 };
  function burnHash(m) {
    const s = (m && m.uuid) || "";
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return ((h >>> 0) % 1000) / 1000;
  }
  let _rimMat = null;
  function burntRimMat() {
    if (!_rimMat) { _rimMat = new THREE.MeshLambertMaterial({ color: 0x3b332d }); _rimMat._shared = true; _rimMat._carCharred = true; }
    return _rimMat;
  }
  function charMat(src) {
    let out = charMats.get(src);
    if (out) return out;
    out = src && src.clone ? src.clone() : src;
    if (out && out !== src) {
      if (out.color && out.color.setRGB) {
        const k = burnHash(src), base = k < 0.35 ? RUST : SOOT, tr = 0.08;
        out.color.setRGB(base.r + out.color.r * tr, base.g + out.color.g * tr, base.b + out.color.b * tr);
      }
      if (out.emissive && out.emissive.setRGB) out.emissive.setRGB(0, 0, 0);
      if (out.specular && out.specular.setRGB) out.specular.setRGB(0.02, 0.02, 0.02);
      if (out.shininess != null) out.shininess = 2;
      if (out.roughness != null) out.roughness = 1;
      if (out.metalness != null) out.metalness = Math.min(out.metalness, 0.2);
      if (out.clearcoat != null) out.clearcoat = 0;
      if (out.envMap) out.envMap = null;
      if (out.map) out.map = null;             // soot covers the livery
      out.transparent = false; out.opacity = 1;
      // vehicles.js mergePlainColourParts: the trim colours ride the vertices;
      // soot is one colour, so the char drops them (and the emissive hook)
      if (src._cbzVcMerge) { out.vertexColors = false; out.onBeforeCompile = THREE.Material.prototype.onBeforeCompile; out.customProgramCacheKey = THREE.Material.prototype.customProgramCacheKey; }
      out.needsUpdate = true;
      // one per SOURCE material for the whole city, and never disposed — the
      // `_shared` flag is also what stops vehicles.js's teardown traverse from
      // freeing a material another wreck is still wearing.
      out._shared = true;
    }
    charMats.set(src, out);
    return out;
  }

  CBZ.cityCarFrost = function (car, opts) {
    if (car && car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(car);   // a proxied car (carinstances.js) takes its dents as its real self
    if (dead || !car || !car.group) return;
    const slow = !!(opts && opts.slow);                     // a car rolling over loses them one after the other, a blast takes them all at once
    if (!slow && CBZ.carGlass && CBZ.carGlass.blast) {
      try { CBZ.carGlass.blast(car, opts || {}); return; } catch (err) {}
    }
    const e = entryFor(car, true);
    if (!e) return;
    if (slow) { if (!e.allGlass) { e.allGlass = true; (e.panes || (e.panes = [])).push({ all: true }); e.due = Math.max(e.due, 1); } return; }
    const root = (car.group.userData && car.group.userData.carVisual) || car.group;
    if (!e.meshes) { if (!ensureScratch()) return; snapshot(e, root); findMats(e, root); }
    frostGlass(e);
  };

  CBZ.cityCarBurnOut = function (car, opts) {
    if (car && car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(car);   // a proxied car (carinstances.js) takes its dents as its real self
    if (dead || !car || !car.group) return false;
    if (!ensureScratch()) return false;
    opts = opts || {};
    const grp = car.group;
    const root = (grp.userData && grp.userData.carVisual) || grp;
    const e = entryFor(car, true);
    if (!e) return false;
    if (!e.meshes) { snapshot(e, root); findMats(e, root); }
    const d = dimsOf(grp);
    // (1) the paint is gone (skip seated occupants / skinned bodies inside cabin)
    (function charWalk(o) {
      if (isOccupantSubtree(o)) return;
      if (o.isMesh && o.userData && o.userData.engineBay && o.name !== "hood_skin") return;   // the bay burns in its own colours (enginebay.js stage 3)
      const m = o.material;
      if (m && !Array.isArray(m) && !m._carCharred) {
        const cm = charMat(m);
        if (cm && cm !== m) { cm._carCharred = true; o.material = cm; }
      }
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) charWalk(ch[i]);
    })(root);
    // (2) THE GLASS IS GONE. A car fire takes every window out (safety glass
    //     crazes, sags in the heat and falls into the cabin), so a burnt shell
    //     has open frames you can see the charred seats through, not frosted
    //     or blackened panes. Lamps die.
    if (e.glass) for (let i = 0; i < e.glass.length; i++) { const gm = e.glass[i].mesh; if (gm) gm.visible = false; }
    if (CBZ.carGlass && CBZ.carGlass.burnOut) { try { CBZ.carGlass.burnOut(car); } catch (err) {} }
    partsOf(car).lamps = 15;
    // (2b) the tyres burnt off: every wheel is bare dull steel now (vehicles.js
    //      applyFlatVisual already drops it onto the rim)
    root.traverse(function (o) {
      if (!o.userData || !o.userData.playerWheel) return;
      o.traverse(function (w) { if (w.material && !Array.isArray(w.material)) w.material = burntRimMat(); });
    });
    // (3) the lid over the engine is somewhere else now, and what it covered
    //     is burnt out: the hood, or the engine cover of a car that has its
    //     engine behind the seats.
    { const a = (car.heading || 0), EB = CBZ.engineBay; setLid(e, car, EB && EB.isRear(EB.kindOf(car)) ? "rear" : "front", 3, Math.sin(a) * 0.6, Math.cos(a) * 0.6, 22); }
    // (4) one corner is on the ground, and the frame is no longer straight.
    //     The tallies are forced past the file's own BEND_THRESHOLD rather
    //     than a new number being invented for wrecks.
    { const P = partsOf(car), i = opts.rearWheel ? 2 : 0; if (!P.cam[i] && !P.cam[i + 1]) P.cam[i + (rng() < 0.5 ? 1 : 0)] = 0.6; }
    e.front = Math.max(e.front, 1.1); e.rear = Math.max(e.rear, 0.9);
    e.sideL = Math.max(e.sideL, 0.7); e.sideR = Math.max(e.sideR, 0.8);
    e.total = Math.max(e.total, BEND_THRESHOLD + 1.4);
    bendChassis(e, root, d);
    e.due = 1;
    return true;
  };

  /* ---- THE LIDS: the hood, and the engine cover of a rear-engined car -----
     city/enginebay.js cuts the lid out of this car's own (dented) body, hangs
     it on its hinge and builds what is under it. This keeps how far the crash
     has got, and dents all of it with the body:
       1 bent   buckled, resting on its safety catch, a hand's gap to look in by
       2 up     the catch let go: it stands on its hinges (and blows off at speed)
       3 gone   torn off; a loose panel on the road, the bay open to the sky
     e.lids[end] = { st, H, ang, vel, tgt, ph, wind }. Out of the camera's reach
     only `st` is written: nothing is cut or built until somebody can see it. */
  const LID_NEAR2 = 75 * 75, LID_NAME = ["shut", "bent", "up", "gone"];
  function setLid(e, car, end, want, dx, dz, energy) {
    const EB = CBZ.engineBay;
    if (!EB || !EB.has(car, end)) return;                  // no hood on this body: nothing pops
    const F = EB.frameFor(car, end);
    if (want === 2 && F.tilt) want = 1;                    // a tractor's hood tips over its bumper: into the wall it hit
    const L = (e.lids || (e.lids = {}))[end] || (e.lids[end] = { st: 0, H: null, ang: 0, vel: 0, tgt: 0, ph: rng() * 6.28, lean: rng(), wind: 2.4 + rng() * 2.6, end: end });
    if (want <= L.st || L.dead) return;
    if (end === "front") { const P = CBZ.carBroken && CBZ.carBroken(car); if (P) { if (P.hood) return; if (want === 3) P.hood = 1; } }
    L.st = want;
    /* THE CUT WAITS A FRAME. The frame of a crash already dents every panel,
       breaks the glass and throws the sparks; the lid is cut on the next one
       and the bay built on the one after (stepLid), before it has swung open. */
    if (want === 3) {
      // the car stops and the hood does not hold: up, back over the roof and off to one side
      const h = car.heading || 0, back = 1.6 + energy * 0.05, side = (rng() < 0.5 ? -1 : 1) * (1.4 + rng() * 1.6);
      L.fly = { x: (car.vx || 0) * 0.12 + dx * back + Math.cos(h) * side, y: 4 + energy * 0.06, z: (car.vz || 0) * 0.12 + dz * back - Math.sin(h) * side,
        w: new THREE.Vector3((rng() - 0.5) * 6, (rng() - 0.5) * 4, (rng() - 0.5) * 6) };
    }
    L.stale = true;
  }
  // cut it, dent what is new as the body was dented, buckle it, let it go
  function showLid(e, L) {
    const EB = CBZ.engineBay, car = e.car, F = EB.frameFor(car, L.end);
    let H = L.H;
    if (!H) {
      const had = EB.get(car, L.end);
      settle(e); for (const r of e.meshes) if (!r.base && zSpan(e, r, F.zMin - 0.4, F.zMax + 0.4)) ready(e, r);
      H = L.H = EB.open(car, L.end, { recs: e.meshes, own: panelCopy, later: true });
      if (!H) { L.dead = true; return; }
      if (had && had.lid) EB.angle(had, 0);
      H.onFresh = function () { adoptLid(e, H); };
      if (H.hitN == null) H.hitN = e.hitN || 0;
      adoptLid(e, H);
      // the nose comes back at it and its hinges hold: a sheet that has lost d of its length stands up in a ridge
      const d = L.end === "front" ? noseIn(e) : 0, len = Math.abs(F.z1 - F.z0) || 1, k = Math.min(0.6 * len, d);
      L.ridge = d > 0.12 ? Math.min(0.24, 0.52 * Math.sqrt(Math.max(0, len * len - (len - k) * (len - k))) / 2) : 0;
      if (!F.box) buckle(H, F, Math.max(L.ridge, L.st >= 2 ? 0.055 : 0.04));
      if (had && had.hold) EB.angle(had, F.open * had.hold);
    }
    H.crash = LID_NAME[L.st];
    L.tgt = L.st >= 2 ? F.open * (L.ridge ? 0.04 + 0.07 * L.lean : 0.90 + 0.10 * L.lean) : F.latch;            // (folded up, it is wedged there; whole, it flies open)
    L.stale = L.st === 3 && !H.gone && H.stage < 0;          // the bay first: nobody is to see an empty hole
    if (L.stale) return;
    if (L.st === 3 && !H.gone) { const f = L.fly || { x: 0, y: 1, z: 0 }; EB.lose(H, f.x, f.y, f.z, L.quiet ? false : f.w); prune(e); }         // (quiet: it was gone when the car was put away)
  }
  function noseIn(e) { let d = 0; if (e.hits) for (const h of e.hits) if (h.fold && !h.fold.side && h.fold.n.z < 0) d += h.fold.depth || 0; return d; }
  // does any of this mesh lie between these two stations of the car?
  function zSpan(e, r, z0, z1) {
    const S = (r.mesh.geometry._carLodSrc || r.mesh.geometry).boundingSphere; if (!S) return true;
    r.mesh.updateWorldMatrix(true, false); _rv.copy(S.center).applyMatrix4(r.mesh.matrixWorld).applyMatrix4(_gInv.copy(e.car.group.matrixWorld).invert());
    return _rv.z + S.radius > z0 && _rv.z - S.radius < z1;
  }
  // the lid folds along the crease a hood is made to fold at
  function buckle(H, F, amt) {
    const a = F.z0 - F.hinge.z, b = F.z1 - F.hinge.z;
    for (let i = 0; i < H.recs.length; i++) {
      const r = H.recs[i]; if (r.mesh.parent !== H.lid) continue;
      const P = r.mesh.geometry.attributes.position, A = P.array, B = r.base;
      for (let o = 0; o < B.length; o += 3) {
        const v = (B[o + 2] - a) / (b - a), t = v < 0.56 ? v / 0.56 : (1 - v) / 0.44, y = amt * Math.max(0, Math.min(1, t));
        A[o + 1] += y; B[o + 1] += y;
      }
      P.needsUpdate = true; if (!r.keepN) panelNormals(r.mesh.geometry, null, null);
      r.mesh.geometry.computeBoundingSphere();
    }
  }
  function prune(e) { if (e.meshes) e.meshes = e.meshes.filter(function (r) { return !r.own || !!r.mesh.parent; }); }
  // the lid's and the bay's meshes join the dent ledger; new ones take every hit so far
  function adoptLid(e, H) {
    if (!e.meshes) return;
    prune(e);
    const fresh = [];
    for (let i = 0; i < H.recs.length; i++) { const r = H.recs[i]; if (e.meshes.indexOf(r) < 0) e.meshes.push(r); if (r.fresh) { r.fresh = false; fresh.push(r); } if (r.n == null && !(e.hitN > 0)) r.n = 0; }
    if (!fresh.length || !e.hits || !e.hits.length || !ensureScratch()) return;
    const keep = H.lid ? H.ang : 0;
    if (H.lid && keep) CBZ.engineBay.angle(H, 0);
    replay(e, fresh, 0); for (const r of fresh) r.n = e.hitN || 0; for (const r of H.recs) if (r.n == null) r.n = e.hitN || 0;                 // (the others take what they have not had in their turn: a bay built anew told the lid it was folded)
    if (H.lid && keep) CBZ.engineBay.angle(H, keep);
  }
  // give these meshes every hit the car has taken since hit number `since`
  function replay(e, recs, since, upto) {
    const grp = e.car.group;
    grp.updateWorldMatrix(true, true);
    const _wm = new THREE.Matrix4(), M = grp.matrixWorld, p = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
    for (let i = 0; i < e.hits.length; i++) {
      const h = e.hits[i]; if (h.i <= since || (upto && h.i > upto)) continue;
      if (h.fold) { foldMeshes(recs, _wm.copy(M).invert(), h.fold); if (!h.both) continue; }
      p.copy(h.p).applyMatrix4(M); n.copy(h.n).transformDirection(M); t.copy(h.t); if (t.lengthSq() > 0) t.transformDirection(M);
      carveMeshes({ meshes: recs }, p, n.x, n.y, n.z, t.x, t.y, t.z, h.st, h.sq, h.R, h.amp, h.cz, h.cy, OUTER_BUDGET, CABIN_BUDGET);
    }
  }
  /* A HOOD OPENED BY HAND ON A DENTED CAR (CBZ.carHoodPose: a shop). The cut
     must be made in this ledger's copy of the body, and a body whose hood was
     cut or put back while it is in the ledger keeps its dents. */
  function ledgerOf(car) { for (let i = 0; i < damaged.length; i++) if (damaged[i].car === car) return damaged[i].meshes ? damaged[i] : null; return null; }
  // the parts it breaks: which (car._parts) is city/crashphys.js's word, how they look city/crashparts.js's
  const PARTS = function () { return CBZ.carDents.parts; }, partsOf = function (car) { return car._parts || (car._parts = CBZ.crashPhys.newParts()); };
  CBZ.carDents = {
    api: { settle: settle, ready: ready, adopt: function (e, mesh) { const r = { mesh: mesh, orig: null, bsr: null, base: new Float32Array(mesh.geometry.attributes.position.array), n: e.hitN || 0, extra: true }; e.meshes.push(r); mesh.geometry.computeBoundingSphere(); mesh.geometry.boundingSphere.radius += 1; if (e.hits && e.hits.length) replay(e, [r], 0); },
      rng: rng, dimsOf: dimsOf, isHeadMat: isHeadMat, far: function (e, m) { return camDist2(e) > m * m; },
      deadLamp: function (m, head) { return swappedMat(m, head ? deadHeadMats : deadTailMats, head ? { color: 0x23282d, emissive: 0x05070a, ei: 0.15 } : { color: 0x2a1315, emissive: 0x060101, ei: 0.1 }); } },
    // a part went that no panel shows (a lamp shot out, a mirror taken off on a wall)
    show: function (car) { const e = entryFor(car, true), grp = car.group; if (!e || !grp) return; if (!e.meshes) { const root = (grp.userData && grp.userData.carVisual) || grp; snapshot(e, root); findMats(e, root); } e.due = 1; },
    // one part off by hand: the piece itself, in the world's frame (crashparts.js take). `kept`: its missing parts are remembered for good
    take: function (car, what) {
      if (CBZ.cityWakeCar) CBZ.cityWakeCar(car);
      const e = entryFor(car, true), grp = car.group; if (!e || !grp || !PARTS()) return null; grp.updateWorldMatrix(true, true);
      if (!e.meshes) { const root = (grp.userData && grp.userData.carVisual) || grp; snapshot(e, root); findMats(e, root); }
      settle(e); car._kept = true; return PARTS().take(e, what);
    },
    brace: brace,
    recs: function (car) { const e = ledgerOf(car); if (e) { settle(e); for (const r of e.meshes) ready(e, r); } return e ? e.meshes : null; },
    opened: function (car, H) { const e = ledgerOf(car); H.hitN = e ? e.hitN || 0 : 0; if (e) { H.onFresh = function () { adoptLid(e, H); }; adoptLid(e, H); } },
    closed: function (car, H) {
      const e = ledgerOf(car); if (!e) return;
      prune(e);
      for (let i = 0; i < H.cuts.length; i++) {
        const c = H.cuts[i], r = e.meshes.find(function (q) { return q.mesh === c.mesh; }); if (!r) continue;
        r.n = e.hitN || 0;
        if (!c.rec) { const g0 = c.mesh.geometry, g = panelCopy(g0); r.orig = g0._shared ? g0 : null; c.mesh.geometry = g; r.base = new Float32Array(g.attributes.position.array); }
        if (e.hits && ensureScratch()) replay(e, [r], c.rec ? H.hitN : 0);
      }
    },
  };
  /* THE DOORS A CRASH LEAVES HANGING ARE THE ONES IT HIT. vehicles.js draws
     shut doors as one baked mesh and hangs the live leaves the moment one of
     them moves (or its window breaks): those leaves were built whole, so they
     take every hit the car has had, shut, before anybody sees them swing. */
  function adoptLate(e, meshes, leaves) {
    if (!e.meshes || !e.hits || !e.hits.length || !ensureScratch()) return;
    const fresh = [], turned = [];
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i]; if (e.meshes.some(function (r) { return r.mesh === mesh; })) continue;
      let orig = null, geo = mesh.geometry; if (geo._carLodSrc) geo = mesh.geometry = geo._carLodSrc;
      if (geo._shared) { orig = geo; geo = mesh.geometry = refine(panelCopy(geo)); } else ensureFloatNormal(geo);
      if (geo.boundingSphere) geo.boundingSphere.radius += OUTER_BUDGET;
      const r = { mesh: mesh, orig: orig, bsr: null, base: new Float32Array(geo.attributes.position.array), n: e.hitN || 0, budget: OUTER_BUDGET }; e.meshes.push(r); fresh.push(r);
    }
    if (!fresh.length) return;
    for (const g of leaves || []) { turned.push([g, g.rotation.x, g.rotation.y]); g.rotation.x = g.rotation.y = 0; }
    replay(e, fresh, 0);
    for (const q of turned) { q[0].rotation.x = q[1]; q[0].rotation.y = q[2]; q[0].updateMatrixWorld(true); }
  }
  CBZ.carDents.late = function (vis, meshes, leaves) {
    for (let i = 0; i < damaged.length; i++) { const e = damaged[i], g = !e.air && e.car && e.car.group; if (!g || (g !== vis && g.userData.carVisual !== vis)) continue;
      const list = []; for (const m of meshes || leaves) collect(m, list); adoptLate(e, list, leaves); return; }
  };
  function dropLids(e, dropOnly) {
    if (!e.lids) return;
    for (const end in e.lids) { const L = e.lids[end]; if (L.H) { L.H.onFresh = null; L.H.crash = null; } if (L.H || !dropOnly) CBZ.engineBay.close(e.car, end, dropOnly); }
    e.lids = null;
  }
  function stepLid(e, L, dt, sp) {
    const EB = CBZ.engineBay, H = L.H;
    if (!H || L.stale) {
      if (L.dead || camDist2(e) >= LID_NEAR2) return;
      // (a body the cutter cannot read keeps its hood shut: it must not take the dents down with it)
      try { showLid(e, L); } catch (err) { L.dead = true; EB.failed = String(err && err.stack || err).slice(0, 400); }
      return;
    }
    if (H.gone || !H.lid) return;
    const F = H.F;
    if (H.hold != null) { L.ang = F.open * H.hold; L.vel = 0; EB.angle(H, L.ang); return; }              // somebody is holding it (a shop)
    let tgt = L.tgt;
    if (L.st === 2 && F.dir > 0) {
      // air under it: pushed back against its hinges, shaking; long enough and it goes
      tgt += Math.min(0.30, sp * 0.012) + Math.sin(wob * 21 + L.ph) * Math.min(0.10, sp * 0.006);
      if (sp > 17) { L.wind -= dt * (sp - 14) / 8; if (L.wind <= 0) { L.st = 3; H.crash = "gone"; if (e.car._parts) e.car._parts.hood = 1; const h = e.car.heading || 0; EB.lose(H, Math.sin(h) * sp * 0.35, 5.5, Math.cos(h) * sp * 0.35, new THREE.Vector3(-7, 1.2, 1.6)); prune(e); return; } }
    } else if (sp > 3) tgt += (0.5 + 0.5 * Math.sin(wob * 17 + L.ph)) * Math.min(0.022, sp * 0.0012);     // it rattles on the catch
    if (Math.abs(tgt - L.ang) < 0.0004 && Math.abs(L.vel) < 0.001) return;                                  // at rest
    const h = Math.min(0.033, dt);
    L.vel += ((tgt - L.ang) * 120 - L.vel * 11) * h; L.ang += L.vel * h;
    if (L.ang < 0) { L.ang = 0; L.vel *= -0.25; }
    EB.angle(H, L.ang);
  }
  // ---- consequence-ladder addition: CHASSIS BEND at very high cumulative
  // damage. Cheap — no new geometry: a small non-uniform scale + skew shear
  // applied to the car's OWN visual root transform (the group every panel
  // already hangs off), biased toward whichever side took the worst beating
  // (front/rear/left/right damage tallies) so a totalled wreck reads as a
  // bent hulk read from across the street, not just "still has craters".
  // Reapplying scale every impact would compound multiplicatively, so this
  // sets an ABSOLUTE skew off the entry's accumulated totals (bendApplied
  // guards a redundant identical re-set) rather than incrementing the
  // transform — release()/unbendChassis restores rotation/scale to identity.
  const BEND_THRESHOLD = 3.2;
  function bendChassis(e, root, d) {
    const worst = Math.max(e.front, e.rear, e.sideL, e.sideR);
    const t = Math.min(1, (e.total - BEND_THRESHOLD) / 2.4);   // 0 at threshold, 1 at total≈5.6
    if (t <= 0) return;
    // skew the longitudinal axis toward whichever side is worst-hit; a small
    // scale pinch on that axis sells "the frame is no longer straight"
    const fb = e.front >= e.rear ? 1 : -1;          // bend toward the worse end
    const lr = e.sideR >= e.sideL ? 1 : -1;
    const skewMag = 0.10 * t * (0.4 + worst * 0.3);
    const rotZ = -lr * skewMag * 0.5;     // body roll toward the crushed side
    const rotX = fb * skewMag * 0.35;     // nose-down/tail-down pitch
    const scX = 1 - 0.06 * t, scY = 1 - 0.05 * t;   // pinched width, squashed (sagging) height
    root.rotation.z = rotZ; root.rotation.x = rotX;
    root.scale.x = scX; root.scale.y = scY;
    // remember the ABSOLUTE targets we just set (not deltas) so a later fade
    // can lerp cleanly back to identity without compounding across re-bends
    e.bendApplied = true; e.bendRotZ = rotZ; e.bendRotX = rotX; e.bendScale = { x: scX, y: scY };
  }
  function unbendChassis(e) {
    const grp = entGroup(e);
    if (!e.bendApplied || !grp) { e.bendApplied = false; return; }
    const root = (grp.userData && grp.userData.carVisual) || grp;
    if (e.air) {
      // an AIRFRAME's rotation IS its flight attitude and belongs to the craft
      // controller (playeraircraft's setCraftRotation / the fall handlers) — we
      // only ever wrote its SCALE. Put the authored scale back, touch nothing else.
      const b = e.airBaseScale;
      if (b) root.scale.set(b.x, b.y, b.z);
      e.bendApplied = false;
      return;
    }
    root.rotation.z = 0; root.rotation.x = 0;
    root.scale.set(1, 1, 1);
    e.bendApplied = false;
  }

  // ---- the deformation itself --------------------------------------------
  // car: a CBZ.cityCars record (or any {group,...} shaped like one — net cars
  // qualify). point: world {x,y,z}. dir: world unit-ish vector pointing INTO
  // the body (the direction the metal moves). energy: ~0..40 (closing speed /
  // severity). opts.r: override crater radius (ballistic dents pass ~0.25).
  // opts.vel: OPTIONAL explicit world-space closing-velocity {x,z} (m/s-ish) —
  // when omitted we read car.vx/car.vz off the SAME record every call site
  // already passes (vehicles.js crashCars and crashWall pass it as opts.vel), falling back to heading*v for records that only
  // track a scalar speed. This is what makes the crater DIRECTIONAL: a
  // glancing sideswipe (velocity mostly TANGENT to dir) rakes a long gouge
  // down the panel, a square head-on (velocity mostly PARALLEL to dir) stays
  // a contained, deep crater — same budget, different shape.
  CBZ.cityCarImpact = function (car, point, dir, energy, opts) {
    if (car && car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(car);   // a proxied car (carinstances.js) takes its dents as its real self
    if (dead || !car || car.dead || !car.group || !point || !dir) return;
    const grp = car.group;
    const style = grp.userData && grp.userData.carStyle;
    // OPEN FRAMES / ROTORS / RIDER — caving reads wrong on those, which is
    // why boats were excluded here. `opts.hull` is the ONE declared exception:
    // a caller saying "this is a structural bite through the hull, not a
    // fender-bender" — city/marine_predation.js's megalodon closing its jaws
    // across a speedboat's beam, where a crushed trough at the bite line IS
    // the read the exclusion was protecting against elsewhere. Nothing that
    // does not ask for it changes.
    if (style && /motorcycle|helicopter/.test(style)) return;
    if (style && /boat/.test(style) && !(opts && opts.hull)) return;
    energy = Math.max(0, Math.min(40, energy || 0));
    if (energy < 1.2) return;
    if (!ensureScratch()) return;
    try { impact(car, grp, point, dir, energy, opts); }
    catch (e) { dead = true; }                  // stub renderer (headless) — deformation just skips
  };

  // world-space closing-velocity vector for a car record: explicit opts.vel >
  // car.vx/vz (the live 2D velocity every drivable/AI car maintains) > heading
  // * scalar speed (net/stub records that only carry car.v) > zero (no skew).
  function closingVel(car, opts, out) {
    if (opts && opts.vel) { out.set(opts.vel.x || 0, 0, opts.vel.z || 0); return out; }
    if (car.vx != null || car.vz != null) { out.set(car.vx || 0, 0, car.vz || 0); return out; }
    const v = car.v || 0;
    if (v && car.heading != null) { out.set(Math.sin(car.heading) * v, 0, Math.cos(car.heading) * v); return out; }
    out.set(0, 0, 0); return out;
  }

  // ---- THE CRATER (extracted verbatim from impact(), unchanged maths) -------
  // Clamped radial vertex displacement in each panel's own local space, with
  // the anisotropic (stretch/squash) footprint. Extracted so the CAR path and
  // the AIRCRAFT path below run the IDENTICAL loop instead of a second copy
  // that drifts — the whole point of extending this file rather than writing
  // a parallel one. The only things the two callers differ on are the crater
  // radius/amplitude and the per-vertex displacement BUDGETS (0.34u of crumple
  // is a caved fender on a car and invisible on a 38 m fuselage).
  function carveMeshes(e, point, wdx, wdy, wdz, tanX, tanY, tanZ, stretch, squash,
                       R, amp, cabinZ, cabinY, outerBudget, cabinBudget) {
    for (let m = 0; m < e.meshes.length; m++) {
      const rec = e.meshes[m], mesh = rec.mesh;
      let geo = mesh.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) continue;
      _inv.copy(mesh.matrixWorld).invert();
      _pt.set(point.x, point.y, point.z).applyMatrix4(_inv);
      // widen the broad-phase bounding check by the stretch factor so a long
      // rake isn't culled early against the un-stretched sphere test
      const Rmax = R * stretch;
      const bs = geo.boundingSphere;
      if (bs && bs.center) {
        const bd = _pt.distanceTo(bs.center);
        if (bd > Rmax + bs.radius) continue;       // crater can't reach this bucket
      }
      // an engine bay is one geometry for every such car until it is dented
      if (rec.shared && geo === rec.shared) { geo = mesh.geometry = geo.clone(); geo._shared = false; }
      _dir.set(wdx, wdy, wdz).transformDirection(_inv);
      const lx = _dir.x, ly = _dir.y, lz = _dir.z;
      // tangent axis into the SAME local space as the panel verts (mesh-local,
      // non-uniform-scale-safe enough at this gauge — transformDirection on a
      // near-rigid car hull is exactly what the normal above already uses)
      _vel.set(tanX, tanY, tanZ).transformDirection(_inv);
      const tx = _vel.x, ty = _vel.y, tz = _vel.z;
      const attr = geo.attributes.position, pos = attr.array, base = rec.base, n = attr.count;
      const px = _pt.x, py = _pt.y, pz = _pt.z;
      let moved = false;
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        // distance from the REST shape so repeated hits deepen, not wander
        const dx = base[o] - px, dy = base[o + 1] - py, dz = base[o + 2] - pz;
        // ANISOTROPIC falloff: decompose the offset into along-tangent vs
        // perpendicular components and weight them by stretch/squash so the
        // crater's footprint is an ellipse along the drag axis, not a circle.
        const along = dx * tx + dy * ty + dz * tz;
        const perpX = dx - tx * along, perpY = dy - ty * along, perpZ = dz - tz * along;
        const perp2 = perpX * perpX + perpY * perpY + perpZ * perpZ;
        const ea = along / stretch, ep2 = perp2 / (squash * squash);
        const ed2 = ea * ea + ep2;                  // effective squared distance in the stretched ellipse metric
        if (ed2 >= R * R) continue;
        const f = 1 - Math.sqrt(ed2) / R;
        const push = f * f * amp * squash;          // shallower bite on a long rake
        let ox = pos[o] + lx * push - base[o];
        let oy = pos[o + 1] + ly * push - base[o + 1];
        let oz = pos[o + 2] + lz * push - base[o + 2];
        // budget clamp: cabin band (mid-body, up high) crumples far less than
        // fenders — that's what keeps the roofline a car instead of a sock
        const lim = (Math.abs(base[o + 2]) < cabinZ && base[o + 1] > cabinY) ? cabinBudget : outerBudget;
        const ol = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (ol > lim) { const s = lim / ol; ox *= s; oy *= s; oz *= s; }
        pos[o] = base[o] + ox; pos[o + 1] = base[o + 1] + oy; pos[o + 2] = base[o + 2] + oz;
        moved = true;
      }
      if (moved) {
        attr.needsUpdate = true;
        if (!rec.keepN) panelNormals(geo, pos, base);
      }
    }
  }
  /* A CRUSHED END IS SHORTER, NOT DIMPLED. A crash (opts.depth, metres, from
     city/crashphys.js) folds the car like the film of a crash test: what it
     hit stands `depth` inside where the bumper was, the metal in front of it
     is packed up against it, and everything back to `reach` gives in
     proportion, so the nose ends at the wall, the hood rides up in folds, the
     wings go out and the cabin stays. h is crashphys.js foldOf's (a pole leaves
     a V and a wall a flat face), the same fold that says which parts broke.
     A function of place alone, so no seam opens between two parts. */
  const FOLD_MAX = 1.25, SIN = new Float32Array(256); for (let i = 0; i < 256; i++) SIN[i] = Math.sin(i / 40.7437);
  function foldAt(h, x, y, z, out) {
    const D = CBZ.crashPhys.intrusion(h, x, z); out.d = D; if (!D) return out;
    const nx = h.n.x, nz = h.n.z, dx = x - h.p.x, dz = z - h.p.z, a = Math.max(0, dx * nx + dz * nz), l = dx * nz - dz * nx;
    // (how far in it goes varies across the face, never with depth: skin, lining and engine keep their order)
    // (a wing pressed from its end goes out and in in folds, wider towards the blow; a door that is pushed in only follows)
    const s = D * (1 + 0.10 * SIN[(l * 9.3 + y * 7.7) * 40.7437 & 255]), t = h.side ? 0 : (l > 1 ? 1 : l < -1 ? -1 : l) * D * (0.11 + 0.20 * SIN[(a * 8.2 + y * 1.6 + 0.8) * 40.7437 & 255]);
    out.x = nx * s + nz * t; out.z = nz * s - nx * t;
    out.y = D * (y > 0.42 ? 1 : 0.25) * ((h.side ? 0.10 : 0.17) * SIN[(a * 9.5 + l * 2.3) * 40.7437 & 255] + 0.06);
    return out;
  }
  const _fd = { d: 0, x: 0, y: 0, z: 0 };
  let _mg = null, _gm = null;
  /* WHERE IT IS CRUMPLED, for the paint (world/carfx.js cbzDent): x how much the sheet is folded there (small creases
     between the large ones), y how much of its paint the other car has taken with it. Two numbers a corner. */
  function dentOf(geo, n) {
    let a = geo.attributes.cbzDent; if (!a || a.count !== n || !a.array) { a = new THREE.BufferAttribute(new Float32Array(n * 2), 2); geo.setAttribute("cbzDent", a); } return a;
  }
  function foldMeshes(recs, gInv, h) {
    if (!_mg) { _mg = new THREE.Matrix4(); _gm = new THREE.Matrix4(); }
    for (let m = 0; m < recs.length; m++) {
      const rec = recs[m], mesh = rec.mesh; let geo = mesh.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) continue;
      _mg.multiplyMatrices(gInv, mesh.matrixWorld);
      const bs = geo.boundingSphere;
      if (bs && bs.center) { _wp.copy(bs.center).applyMatrix4(_mg); const a = (_wp.x - h.p.x) * h.n.x + (_wp.z - h.p.z) * h.n.z; if (a - bs.radius * 1.05 > h.reach) continue; }
      if (rec.shared && geo === rec.shared) { geo = mesh.geometry = geo.clone(); geo._shared = false; }
      _gm.copy(_mg).invert();
      const M = _mg.elements, I = _gm.elements, attr = geo.attributes.position, pos = attr.array, base = rec.base; let moved = false;
      const DA = mesh.material && mesh.material._cbzPaint ? dentOf(geo, attr.count) : null, dn = DA && DA.array, scr = Math.min(1, h.depth / 0.07);
      // (most of a car is out of reach: that is asked in the mesh's own numbers, first)
      const nx = h.n.x, nz = h.n.z, a0 = M[0] * nx + M[2] * nz, a1 = M[4] * nx + M[6] * nz, a2 = M[8] * nx + M[10] * nz, a3 = (M[12] - h.p.x) * nx + (M[14] - h.p.z) * nz - h.reach;
      const b0 = M[0] * nz - M[2] * nx, b1 = M[4] * nz - M[6] * nx, b2 = M[8] * nz - M[10] * nx, b3 = (M[12] - h.p.x) * nz - (M[14] - h.p.z) * nx, wide = h.half + CBZ.crashPhys.spread(h);
      for (let o = 0, N = attr.count * 3; o < N; o += 3) {
        const px = pos[o], py = pos[o + 1], pz = pos[o + 2];
        if (a0 * px + a1 * py + a2 * pz + a3 >= 0) continue;
        const b = b0 * px + b1 * py + b2 * pz + b3; if (b > wide || b < -wide) continue;
        const x = M[0] * px + M[4] * py + M[8] * pz + M[12], y = M[1] * px + M[5] * py + M[9] * pz + M[13], z = M[2] * px + M[6] * py + M[10] * pz + M[14];
        if (!foldAt(h, x, y, z, _fd).d) continue;
        if (dn) { const k = o / 3 * 2, a = (x - h.p.x) * h.n.x + (z - h.p.z) * h.n.z, f = Math.min(1, _fd.d / (h.side ? 0.10 : 0.16)), s = scr * Math.max(0, 1 - Math.max(0, a) / (h.side ? 0.10 : 0.34)) * Math.min(1, _fd.d / 0.05); if (f > dn[k]) dn[k] = f; if (s > dn[k + 1]) dn[k + 1] = s; }
        let ox = px - base[o] + I[0] * _fd.x + I[4] * _fd.y + I[8] * _fd.z, oy = py - base[o + 1] + I[1] * _fd.x + I[5] * _fd.y + I[9] * _fd.z, oz = pz - base[o + 2] + I[2] * _fd.x + I[6] * _fd.y + I[10] * _fd.z;
        // the cage round the people gives a little, never like a wing
        const lim = Math.abs(z) < h.cz && y > h.cy ? (h.side ? 0.30 : CABIN_BUDGET) : FOLD_MAX, l = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (l > lim) { const k = lim / l; ox *= k; oy *= k; oz *= k; }
        pos[o] = base[o] + ox; pos[o + 1] = base[o + 1] + oy; pos[o + 2] = base[o + 2] + oz; moved = true;
      }
      if (moved) { attr.needsUpdate = true; if (DA) DA.needsUpdate = true; if (!rec.keepN) panelNormals(geo, pos, base); }
    }
  }
  /* UNDER A TANK. car._parts.press says how high the car still is, place by place (crashphys.js PRESS); every point of
     every panel goes down to where that puts it: first the cabin, on its pillars, then the body, the sides out over the
     road and the sheet in ridges. What a panel has had is kept with it, so it takes only the rest of the way, and its new
     shape is what a later dent is measured from. */
  const _sq = { x: 0, y: 0, z: 0 }, wave = (a) => SIN[(a * 40.7437) & 255], sumOf = (G) => { let s = 0; for (let i = 0; i < G.length; i++) s += G[i]; return s; };
  function squash(x, y, z, was, G, d, H) {
    const Q = CBZ.crashPhys.PRESS, W = d.width || 1.9, L = d.length || 4.6, c1 = Q.at(G, x, z, W, L), c0 = Q.at(was, x, z, W, L); if (c0 - c1 < 0.004 && c1 - c0 < 0.004) return false;
    const r = Q.up(y, c0, H), h = Math.max(0, Math.min(1, r / H)), k = (c0 - c1) / H, s = Math.sin(Math.PI * Math.min(1, h * 1.15)) * k;
    _sq.y = Q.down(r, c1, H) + k * h * (0.07 * wave(x * 5.1 + z * 3.3 + 1) + 0.045 * wave(z * 9.7 - x * 4.2));
    _sq.x = x + (x > 0 ? 1 : -1) * Math.min(1, Math.abs(x) / (W * 0.36)) * s * (0.24 + 0.08 * wave(z * 6.1 + r * 3)); _sq.z = z + (z > 0 ? 1 : -1) * Math.min(1, Math.abs(z) / (L * 0.42)) * s * 0.18;
    return true;
  }
  function pressMesh(e, r, G, d) {
    ready(e, r); const mesh = r.mesh, H = d.height || 1.5; let geo = mesh.geometry; if (!geo || !geo.attributes || !geo.attributes.position || !r.base) { r.pressN = sumOf(G); return; }
    if (r.shared && geo === r.shared) { geo = mesh.geometry = geo.clone(); geo._shared = false; }
    if (!_mg) { _mg = new THREE.Matrix4(); _gm = new THREE.Matrix4(); }
    mesh.updateWorldMatrix(true, false); _mg.multiplyMatrices(_gInv, mesh.matrixWorld); _gm.copy(_mg).invert();
    const was = r.press || (r.press = CBZ.crashPhys.PRESS.fresh(d.length || 4.6, H)), M = _mg.elements, I = _gm.elements, attr = geo.attributes.position, pos = attr.array, base = r.base; let moved = false;
    if (pos.length !== base.length) { r.pressN = sumOf(G); return; }
    const DA = mesh.material && mesh.material._cbzPaint ? dentOf(geo, attr.count) : null, next = new Float32Array(base);
    for (let pass = 0; pass < 2; pass++) for (let o = 0, A = pass ? next : pos; o < A.length; o += 3) {
      const px = A[o], py = A[o + 1], pz = A[o + 2], x = M[0] * px + M[4] * py + M[8] * pz + M[12], y = M[1] * px + M[5] * py + M[9] * pz + M[13], z = M[2] * px + M[6] * py + M[10] * pz + M[14];
      if (!squash(x, y, z, was, G, d, H)) continue; const dx = _sq.x - x, dy = _sq.y - y, dz = _sq.z - z;
      A[o] = px + I[0] * dx + I[4] * dy + I[8] * dz; A[o + 1] = py + I[1] * dx + I[5] * dy + I[9] * dz; A[o + 2] = pz + I[2] * dx + I[6] * dy + I[10] * dz; moved = true;
      if (DA && !pass) { const k = o / 3 * 2, f = Math.min(1, -dy * 2.2); if (f > DA.array[k]) DA.array[k] = f; if (y > H * 0.5 && f > DA.array[k + 1]) DA.array[k + 1] = f * 0.7; }
    }
    if (moved) { attr.needsUpdate = true; if (DA) DA.needsUpdate = true; if (!r.keepN) panelNormals(geo, pos, base); if (!r.rest0) r.rest0 = r.base; r.base = next; }
    for (let i = 0; i < G.length; i++) was[i] = G[i]; r.pressN = sumOf(G);
  }
  // as many panels as this frame has room for, the paint first; true: all of it is where it should be
  function pressStep(e, G, room) {
    const n = sumOf(G), d = dimsOf(e.car.group); let ok = true;
    // (what has been hung in it since: the dashboard somebody walked up to, a bay)
    if (e.pressAll == null || Math.abs(e.pressAll - n) > 1.5 || (wobN & 63) === 0) {
      e.pressAll = n; const L = [], g = e.car.group; collect((g.userData && g.userData.carVisual) || g, L);
      for (const m of L) if (!e.meshes.some(function (r) { return r.mesh === m; })) e.meshes.push({ mesh: m, orig: null, bsr: null, base: null, n: e.hitN || 0, budget: OUTER_BUDGET });
    }
    // (in turn: while it is still going down the first of them would take all there is)
    for (let k = 0, m = e.meshes.length, i0 = (e.pressK || 0) % m; k < m; k++) { const r = e.meshes[(i0 + k) % m]; if (r.pressN != null && Math.abs(r.pressN - n) < 0.06) continue; if (!room()) { ok = false; e.pressK = i0 + k; break; } e.car.group.updateWorldMatrix(true, false); _gInv.copy(e.car.group.matrixWorld).invert(); pressMesh(e, r, G, d); }
    if (!e.allGlass && G[10] < (d.height || 1.5) * 0.85) { e.allGlass = true; (e.panes || (e.panes = [])).push({ all: true }); e.due = Math.max(e.due, 1); }
    if (e.allGlass && CBZ.carGlass && G[10] < (d.height || 1.5) * 0.8) CBZ.carGlass.flat(e.car);
    if (e.lids && G[16] < (d.height || 1.5) * 0.6) for (const end in e.lids) { const L = e.lids[end]; if (L.st === 2) L.st = 1; L.tgt = Math.min(L.tgt, 0.03); }
    return ok;
  }
  // the wheels are bolted to what has just moved
  function foldWheels(e, root, h) {
    let list = root.userData && root.userData.playerWheels; if (!list) { list = []; root.traverse(function (o) { if (o.userData && o.userData.playerWheel) list.push(o); }); }     // (most bodies carry no list, and their wheels stood out of the folded nose)
    for (let i = 0; i < list.length; i++) {
      const w = list[i]; if (w.parent !== root) continue;
      foldAt(h, w.position.x, 0.6, w.position.z, _fd); if (!_fd.d) continue;
      if (!e.wheels0) e.wheels0 = [];
      if (!e.wheels0.some(function (q) { return q.w === w; })) e.wheels0.push({ w: w, x: 0, z: 0 });
      const q = e.wheels0.find(function (k) { return k.w === w; }), k = _fd.d + Math.max(0, h.depth - 0.35) * (_fd.d / h.depth) * 1.1, dx = h.n.x * k, dz = h.n.z * k;     // (the tyre goes back under the arch, not out through the bumper)
      w.position.x += dx; w.position.z += dz; q.x += dx; q.z += dz;
    }
  }
  /* ONLY THE METAL THAT MOVED IS RELIT. A body's triangles share no vertices,
     so computeVertexNormals gave every one of them its own flat normal: one
     scrape on a wing and the whole car, roof to boot, turned into facets. A
     triangle none of whose corners moved keeps its smooth shading; a crumpled
     one takes the normal it has now. (No pos/base: all of it.) */
  function panelNormals(geo, pos, base) {
    ensureFloatNormal(geo);
    const nA = geo.attributes.normal;
    if (geo.index || !nA) { if (geo.computeVertexNormals) geo.computeVertexNormals(); return; }
    const p = geo.attributes.position.array, n = nA.array;
    for (let o = 0; o + 8 < p.length; o += 9) {
      if (pos) { let k = 0; for (; k < 9; k++) { const q = p[o + k] - base[o + k]; if (q > 0.004 || q < -0.004) break; } if (k === 9) continue; }
      const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2], vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-12) continue;
      x /= l; y /= l; z /= l;
      for (let k = 0; k < 9; k += 3) { n[o + k] = x; n[o + k + 1] = y; n[o + k + 2] = z; }
    }
    nA.needsUpdate = true;
  }

  function impact(car, grp, point, dir, energy, opts) {
    _dir.set(dir.x || 0, dir.y || 0, dir.z || 0);
    if (_dir.lengthSq() < 1e-6) return;
    _dir.normalize();
    const e = entryFor(car, true);
    const root = (grp.userData && grp.userData.carVisual) || grp;
    if (!e.meshes) { snapshot(e, root); findMats(e, root); }
    const d = dimsOf(grp);
    const R = opts && opts.r ? opts.r : Math.min(2.4, 0.9 + energy * 0.05);
    const amp = Math.min(0.42, energy * 0.019);
    const cabinZ = d.length * 0.21, cabinY = d.height * 0.42;

    grp.updateWorldMatrix(true, true);          // impacts are rare; per-frame cost stays zero
    const wdx = _dir.x, wdy = _dir.y, wdz = _dir.z;

    // ---- DIRECTIONAL CRUMPLE SETUP (world space) ----------------------------
    // Tangent = the closing-velocity component perpendicular to the impact
    // normal (dir) — this is the "drag" axis a sideswipe rakes the crater
    // along. glance ∈ [0,1]: how much of the velocity is tangential vs into
    // the panel (0 = pure head-on, 1 = pure sideswipe). We stretch the
    // crater's reach along the tangent by up to ~2.2x at glance=1 and squash
    // the perpendicular (bite-depth) axis slightly so total displaced volume
    // stays budget-sane — a rake is LONG and SHALLOW, not a bigger crater.
    closingVel(car, opts, _vel);
    let tanX = 0, tanY = 0, tanZ = 0, glance = 0, stretch = 1, squash = 1;
    const vSpeed = _vel.length();
    if (vSpeed > 0.6) {
      _vel.normalize();
      const into = _vel.x * wdx + _vel.y * wdy + _vel.z * wdz;   // velocity component along the normal
      tanX = _vel.x - wdx * into; tanY = _vel.y - wdy * into; tanZ = _vel.z - wdz * into;
      const tanLen = Math.sqrt(tanX * tanX + tanY * tanY + tanZ * tanZ);
      if (tanLen > 1e-4) {
        tanX /= tanLen; tanY /= tanLen; tanZ /= tanLen;
        glance = Math.min(1, tanLen);              // |tangent| of a unit vector = sin(angle off normal)
        stretch = 1 + glance * 1.2;                 // up to 2.2x reach along the drag axis
        squash = 1 - glance * 0.35;                 // shallower bite as it gets more glancing
      }
    }

    _gInv.copy(grp.matrixWorld).invert();
    // a crash folds the end it hit; a scrape, a round and a fist leave a dent
    const fold = (opts && opts.fold) || null, depth = opts && opts.depth != null ? opts.depth : -1;
    if (fold) {
      fold.cz = cabinZ; fold.cy = cabinY;
      if (fold.side) e.lined = true;
      holes(e);
      foldWheels(e, root, fold);
    }
    // ---- classify the hit in GROUP space + run the consequence ladder ----
    // remembered in the car's own frame: a bay built later takes the same dents
    { const H = e.hits || (e.hits = []); if (H.length >= 12) { settle(e); H.shift(); }
      H.push({ i: (e.hitN = (e.hitN || 0) + 1), p: new THREE.Vector3(point.x, point.y, point.z).applyMatrix4(_gInv), n: new THREE.Vector3(wdx, wdy, wdz).transformDirection(_gInv),
        t: glance > 0 ? new THREE.Vector3(tanX, tanY, tanZ).transformDirection(_gInv) : new THREE.Vector3(), st: stretch, sq: squash, R: depth >= 0 ? Math.min(R, 0.9) : R, amp: depth >= 0 ? Math.min(0.06, amp) : amp, cz: cabinZ, cy: cabinY, fold: fold, both: !!fold && glance > 0.6 }); }
    // (a dent is small; a crash takes its turn, the tick below, and a dent on top of one that has not had its turn waits with it: it had the whole fold done in that step, 35 ms)
    const was = e.behind; e.behind = true; if (opts && opts.soon && !fold) e.soon = true; else if (!fold && !was) settle(e);
    if (fold && e.meshes) foldNow(e);
    _gp.set(point.x, point.y, point.z).applyMatrix4(_gInv);
    const frac = depth >= 0 ? depth / 0.65 : amp / OUTER_BUDGET;                          // 0.65 m gone: that end is done for
    let fwdKick = 0;
    if (_gp.z > d.length * 0.18) { e.front = Math.min(2, e.front + frac); fwdKick = 1; }
    else if (_gp.z < -d.length * 0.18) e.rear = Math.min(2, e.rear + frac);
    else if (_gp.x >= 0) e.sideR = Math.min(2, e.sideR + frac);
    else e.sideL = Math.min(2, e.sideL + frac);
    e.total += frac;
    // (what a crash broke it has said itself: only the other knocks count toward the ladder below)
    const K = e.knock || (e.knock = { front: 0, rear: 0, sideL: 0, sideR: 0 });
    if (!fold) K[_gp.z > d.length * 0.18 ? "front" : _gp.z < -d.length * 0.18 ? "rear" : _gp.x >= 0 ? "sideR" : "sideL"] += frac;

    const ballistic = !!(opts && opts.r && opts.r < 0.5);     // a round or a knee dents a hood, it does not spring it
    if (fwdKick && !ballistic && e.front > (fold ? 0.14 : 0.3)) setLid(e, car, "front", e.front >= 1.5 || energy >= 30 ? 3 : e.front >= 0.62 ? 2 : 1, dir.x || 0, dir.z || 0, energy);
    if (_gp.z < -d.length * 0.18 && !ballistic && e.rear > 0.4) setLid(e, car, "rear", e.rear >= 1.6 || energy >= 34 ? 3 : e.rear >= 0.8 ? 2 : 1, dir.x || 0, dir.z || 0, energy);
    /* A crash says what it broke (car._parts, crashphys.js breakParts). Anything
       else that beats on a car (a quake, a fist, a shark) breaks parts by how
       badly that end or side of it has been knocked about. */
    if (!fold && !ballistic) {
      const P = partsOf(car), D = CBZ.carDoors && CBZ.carDoors(root), hang = function (s) { const q = D && D.filter(function (k) { return k.side === s; }).sort(function (a, b) { return a.row - b.row; })[0]; if (q && !(P.doors[q.id] >= 2)) P.doors[q.id] = 2; };
      if (K.front > 0.5) P.lamps |= 3;
      if (K.sideR > 0.55) hang(1); else if (K.sideL > 0.55) hang(-1);                        // (this file's R is +x)
      if (K.front > 0.65) P.bump.front = Math.max(P.bump.front, 1); else if (K.rear > 0.65) P.bump.rear = Math.max(P.bump.rear, 1);
      for (const i of K.front >= 1.3 ? [0, 1] : K.rear >= 1.3 ? [2, 3] : []) if (!P.cam[i ^ 1]) P.cam[i] = Math.max(P.cam[i], 0.6);
    }
    /* THE CRASH IS SPREAD OVER ITS FRAMES (the tick at the end of this file): the
       metal folds mesh by mesh, the hood is cut, the bay built, then the panes go
       and the parts come off one at a time: a fifth of a second, all of it inside
       the bang, and no frame of it a freeze. */
    e.due = 2; if (fold) (e.panes || (e.panes = [])).push(fold); else if (K.front > 0.45 || K.rear > 0.6 || K.sideL > 0.8 || K.sideR > 0.8) frostGlass(e);
    // very high cumulative damage bends the whole chassis (transform-only —
    // see bendChassis), evaluated AFTER this hit's tallies are folded in
    if (e.total >= BEND_THRESHOLD) bendChassis(e, root, d);
    if (!e.nudged && e.total >= 1.8) {
      // heavy cumulative bodywork finally reaches the motor — ONE nudge so the
      // crash sites that already fed damageEngine never double-dip
      e.nudged = true;
      if (CBZ.cityDamageCar) CBZ.cityDamageCar(car, 8, { crash: true });   // bodywork, not gunfire
    }
  }

  /* ============================================================
     AIRCRAFT IMPACT — the airframe half of the plane-into-tower catastrophe.

     city/aircraftimpact.js owns what happens to the WORLD (penetration into
     the structural ledger, ejecta, fire, collapse, falling debris). This owns
     what happens to the AIRCRAFT, and it does it with the primitives already
     above rather than a second deformation system:

       1. NOSE CRUMPLE      carveMeshes() — the identical clamped radial
                            displacement the car path runs, with an
                            airframe-scale budget derived from the fuselage.
       2. AIRFRAME SHORTEN  a non-uniform scale pinch on the root (the same
                            absolute-set discipline as bendChassis, extended
                            with Z so the hull reads SHORTER, and restricted
                            to scale because a craft's ROTATION is its flight
                            attitude and belongs to its controller).
       3. WING / TAIL SHEAR the struck-side wing (and, on a heavy strike, the
                            tail) detaches at its world pose and flies away on
                            its residual velocity via city/aircraftimpact.js's
                            wreck field — crashfx's debris pool refuses
                            donations over 3 m, which is every wing in the game.
       4. WRECK FIELD       5..15 fragments: the parts nearest the impact torn
                            off the hull whole (its own meshes, into the
                            wreck field), the rest chips of the hull's paint.
       5. FUEL / FIRE TRAIL the wound keeps smoking from its LOCAL point on the
                            hull, so the trail follows the wreck as it tumbles.

     Behind CBZ.CONFIG.AIR_IMPACT_DEFORM (one-line revert).
     ============================================================ */
  function airDims(grp, given) {
    const d = given || (grp.userData && grp.userData.aircraftDims);
    if (d) return {
      length: Math.max(4, d.length || 8), span: Math.max(3, d.span || 7),
      height: Math.max(2, d.height || 3),
      fuselage: Math.max(1.1, d.fuselage || Math.min(4.2, (d.span || 8) * 0.16)),
    };
    return { length: 10, span: 9, height: 3, fuselage: 1.6 };
  }

  /* THE PIECES THAT COME OFF ARE THE AIRFRAME'S OWN. The wreck field used to
     be padded with invented grey boxes (one shared unit box scaled per
     fragment). Now the parts nearest the impact — a nacelle, a flap, a
     canopy, a gear leg, a panel — are torn off the hull itself and go to the
     wreck field whole. The hull's biggest mesh (the fuselage) and anything
     wing-sized stay: the wing/tail have their own shear above, and a hull
     that loses its fuselage is not a crash, it is a deletion. */
  const _ab = typeof THREE !== "undefined" ? new THREE.Box3() : null;
  const _as = typeof THREE !== "undefined" ? new THREE.Vector3() : null;
  function isAirFxMesh(o) {
    if (!o || !o.isMesh || !o.geometry || o.visible === false) return true;
    const u = o.userData || {};
    if (u.rotor || u.tailRotor || u.playerWheel || u.mk === "blur" || u.burn || u.plume || u.navLight || u.noDebris) return true;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m && (m.blending === THREE.AdditiveBlending || m.depthWrite === false || (m.transparent && m.opacity < 0.55))) return true;
    return false;
  }
  function charShearedMesh(mesh) {
    if (!mesh) return;
    const charOne = function (src) {
      if (!src || !src.clone) return src;
      const cm = src.clone();
      if (cm.color && cm.color.setRGB) cm.color.setRGB(0.10 + cm.color.r * 0.10, 0.095 + cm.color.g * 0.09, 0.09 + cm.color.b * 0.09);
      else if (cm.color) cm.color.multiplyScalar(0.22);
      if (cm.emissive && cm.emissive.setRGB) cm.emissive.setRGB(0, 0, 0);
      else if (cm.emissive) cm.emissive.multiplyScalar(0.05);
      if (cm.roughness != null) cm.roughness = 0.95;
      if (cm.metalness != null) cm.metalness = Math.min(cm.metalness, 0.18);
      if (cm.clearcoat != null) cm.clearcoat = 0;
      if (cm.envMapIntensity != null) cm.envMapIntensity = 0.18;
      if (cm.map) cm.map = null;
      cm.needsUpdate = true;
      cm.userData = Object.assign({}, cm.userData || {}, { debrisKind: "metal" });
      return cm;
    };
    mesh.traverse(function (o) {
      if (!o || !o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map(charOne) : charOne(o.material);
    });
  }
  function partsNear(root, d, point, n) {
    const list = [];
    let biggest = null, bigV = -1;
    root.updateWorldMatrix(true, true);
    root.traverse(function (o) {
      if (o === root || isAirFxMesh(o)) return;
      _ab.setFromObject(o); _ab.getSize(_as);
      const maxDim = Math.max(_as.x, _as.y, _as.z);
      const v = _as.x * _as.y * _as.z;
      if (v > bigV) { bigV = v; biggest = o; }
      if (maxDim < 0.35 || maxDim > Math.max(2.5, d.span * 0.4)) return;
      _ab.getCenter(_gp);
      list.push({ o: o, d2: _gp.distanceToSquared(point) });
    });
    list.sort(function (a, b) { return a.d2 - b.d2; });
    const out = [];
    for (const it of list) { if (out.length >= n) break; if (it.o !== biggest) out.push(it.o); }
    return { parts: out, hull: biggest };
  }
  function arenaRoot() {
    const A = CBZ.city && (CBZ.city.arena || CBZ.city);
    return (A && A.root) || CBZ.scene || null;
  }

  // Furthest-out mesh on the struck wing side / furthest-aft mesh, measured in
  // the ROOT's local space so nested builders (island_airport, militaryvehicles
  // and our own buildJet all nest differently) are handled the same way.
  function findSection(root, d, kind, side) {
    let best = null, bestScore = -1;
    root.updateWorldMatrix(true, true);
    _gInv.copy(root.matrixWorld).invert();
    root.traverse(function (o) {
      if (o === root || isAirFxMesh(o)) return;
      o.getWorldPosition(_gp); _gp.applyMatrix4(_gInv);
      const score = kind === "wing" ? side * _gp.x : -_gp.z;
      if (score > bestScore) { bestScore = score; best = o; }
    });
    if (kind === "wing" && bestScore < d.span * 0.16) return null;
    if (kind !== "wing" && bestScore < d.length * 0.22) return null;
    return best;
  }

  function shearOff(root, mesh, baseScale, vx, vy, vz, burning, wopts) {
    if (!mesh) return false;
    try {
      charShearedMesh(mesh);
      mesh.updateWorldMatrix(true, true);
      // the detached piece keeps its exact world pose AND size — the root (and
      // any nesting group) may carry a non-unit scale
      mesh.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
      if (mesh.parent) mesh.parent.remove(mesh);
      const dest = arenaRoot();
      if (!dest) return false;
      dest.add(mesh);
      // Whole SECTIONS go to the wreck field (CBZ.debris rigid bodies, no size
      // limit, tracked for smoke + hazard). Without that module (or outside
      // the city) the piece still goes to the debris sim whole, never left
      // hanging in the air where the hull used to be.
      const ok = CBZ.cityWreckDebris
        && CBZ.cityWreckDebris(mesh, vx, vy, vz, Object.assign({ burning: burning, spin: (rng() - 0.5) * 6 }, wopts || null));
      if (!ok && CBZ.debris) {
        CBZ.debris.adopt(mesh, { velocity: new THREE.Vector3(vx || 0, vy || 0, vz || 0), owner: "wreck" });
        if (mesh.parent) mesh.parent.remove(mesh);
      }
      return true;
    } catch (err) { return false; }
  }

  // Absolute-set (never incremental) non-uniform pinch: the hull reads SHORTER
  // and narrower the harder it hit. Rotation is deliberately untouched.
  function bendAirframe(e, root, k) {
    const bs = e.airBaseScale || { x: 1, y: 1, z: 1 };
    const t = Math.max(0, Math.min(1, k));
    if (t <= 0.02) return;
    const sx = bs.x * (1 - 0.05 * t);
    const sy = bs.y * (1 - 0.07 * t);
    const sz = bs.z * (1 - 0.16 * t);            // the nose crumple, as a length loss
    root.scale.set(sx, sy, sz);
    e.bendApplied = true; e.bendRotZ = 0; e.bendRotX = 0;
    e.bendScale = { x: sx, y: sy, z: sz };
  }

  // the wound trails fuel smoke from its LOCAL seat on the hull, so the plume
  // follows the wreck while it tumbles instead of hanging in mid-air
  function stepAirBurn(e, dt, cam) {
    if (!e.airWound || !(e.airBurn > 0) || !e.airGroup) return;
    e.airBurn -= dt;
    e.airBurnT = (e.airBurnT || 0) - dt;
    if (e.airBurnT > 0 || !CBZ.cityCrashSmoke) return;
    e.airBurnT = 0.22;
    try {
      _wp.set(e.airWound.x, e.airWound.y, e.airWound.z);
      e.airGroup.localToWorld(_wp);
      if (cam) {
        const dx = _wp.x - cam.x, dz = _wp.z - cam.z;
        const cull = CBZ.cityCullRadius || 320;
        if (dx * dx + dz * dz > cull * cull) return;
      }
      CBZ.cityCrashSmoke(_wp.x, _wp.y, _wp.z);
    } catch (err) {}
  }

  function airImpact(craft, grp, point, dir, energy, opts) {
    _dir.set(dir.x || 0, dir.y || 0, dir.z || 0);
    if (_dir.lengthSq() < 1e-6) _dir.set(0, 0, 1);
    _dir.normalize();
    const wdx = _dir.x, wdy = _dir.y, wdz = _dir.z;

    const e = entryFor(craft, true);
    const d = airDims(grp, opts.dims);
    const scale = Math.max(0.4, Math.min(2.6, opts.scale || 1));
    // an airframe's crumple budget is a fraction of its fuselage diameter, not
    // a car's fixed 0.34u — that constant is invisible on an A320 and would
    // turn a Cessna inside out.
    const budget = Math.max(0.25, Math.min(1.8, d.fuselage * 0.55));
    const cabinBudget = budget * 0.35;

    if (!e.air) {
      e.air = true; e.airGroup = grp; e.airDims = d;
      e.airBaseScale = { x: grp.scale.x, y: grp.scale.y, z: grp.scale.z };
    }
    // NOTE: no findMats() — the headlight/glasshouse consequence ladder is a
    // CAR ladder. An airframe's ladder is shear + shorten + burn.
    if (!e.meshes) snapshot(e, grp, budget);

    grp.updateWorldMatrix(true, true);

    // 1) THE CRATER — identical maths to the car path (carveMeshes), airframe
    //    radius/budget. Symmetric (no glance skew): a plane arrives nose-first
    //    at its own velocity, so there is no tangential drag axis to rake along.
    const R = Math.max(2.5, Math.min(9, d.length * 0.30));
    const amp = Math.min(budget, 0.12 + energy * 0.016);
    carveMeshes(e, point, wdx, wdy, wdz, 0, 0, 0, 1, 1,
      R, amp, d.length * 0.18, d.height * 0.55, budget, cabinBudget);
    e.total += amp / budget;
    e.front = Math.min(3, e.front + amp / budget);

    // 2) SHEAR — before the pinch, so the detached piece keeps its true size.
    //    Which WING went is decided in the hull's OWN local frame (a world-X
    //    test would pick the wrong side for any heading but north).
    _gp.set(point.x, point.y, point.z);
    grp.worldToLocal(_gp);
    const struckSide = _gp.x >= 0 ? 1 : -1;
    const shearVX = wdx * (5 + energy * 0.22), shearVZ = wdz * (5 + energy * 0.22);
    if (energy >= 22 && e.airShear < 1) {
      e.airShear = 1;
      shearOff(grp, findSection(grp, d, "wing", struckSide), e.airBaseScale,
        shearVX + struckSide * (4 + rng() * 7), 3 + rng() * 6, shearVZ + (rng() - 0.5) * 8, true);
    }
    if (energy >= 34 && scale >= 1 && e.airShear < 2) {
      e.airShear = 2;
      shearOff(grp, findSection(grp, d, "tail", 0), e.airBaseScale,
        -wdx * (3 + rng() * 6), 2 + rng() * 5, -wdz * (3 + rng() * 6), false);
    }

    // 3) THE PINCH.
    bendAirframe(e, grp, Math.min(1, energy / 45) * Math.min(1.4, scale));

    // 4) THE WRECK FIELD — 5..15 fragments. The few big recognisable ones ride
    //    the closed-form arcs of city/aircraftimpact.js's wreck field; the rest
    //    go into CBZ.cityChunk's existing pooled debris (cap 60), so the count
    //    reads big without either pool being flooded.
    const total = Math.max(5, Math.min(15, Math.round((CBZ.qScale ? CBZ.qScale(5, 15) : 9) * Math.min(1.4, scale))));
    const big = Math.min(total, Math.max(1, Math.round(CBZ.qScale ? CBZ.qScale(1, 5) : 3)));
    const torn = partsNear(grp, d, _pt.set(point.x, point.y, point.z), big);
    for (let i = 0; i < torn.parts.length; i++) {
      const a = rng() * 6.2832, sp = 3 + rng() * 9;
      shearOff(grp, torn.parts[i], e.airBaseScale,
        wdx * (3 + energy * 0.12) + Math.cos(a) * sp,
        2.5 + rng() * 6,
        wdz * (3 + energy * 0.12) + Math.sin(a) * sp,
        i === 0, { hazard: point.y > 14, dmg: 45,
          byPlayer: !!opts.byPlayer, by: opts.byPlayer ? CBZ.player : null });
    }
    if (CBZ.debris && CBZ.debris.chips) {
      try {
        // Scorched metallic airframe scrap & sparks (never generic grey concrete pebbles)
        CBZ.debris.chips(point.x, point.y, point.z, {
          kind: "metal", color: 0x363a40,
          count: Math.min(16, Math.max(3, total - torn.parts.length)),
          power: Math.min(1.8, 0.7 + energy * 0.018),
          dir: { x: wdx, y: 0.35, z: wdz }, spread: 0.75,
          burn: true, burnFrac: 0.4, dust: false,
        });
      } catch (err) {}
    }

    // 5) THE WOUND KEEPS BURNING — stored in HULL-LOCAL space so the plume
    //    follows the wreck as it tumbles/settles.
    try {
      _wp.set(point.x, point.y, point.z);
      grp.worldToLocal(_wp);
      e.airWound = { x: _wp.x, y: _wp.y, z: _wp.z };
      e.airBurn = 5 + scale * 5;
      e.airBurnT = 0;
    } catch (err) {}
  }

  /* PUBLIC: deform an AIRFRAME at an impact.
       craft   any record with a group (playeraircraft craft / aircraft.js heli
               or jet / airtraffic record) — used only as the registry key
       point   world impact point
       dir     unit-ish travel direction (the way the metal is moving)
       energy  impact speed, m/s-ish
       opts    { dims, cls, scale, building, byPlayer, group }
     Degrade-safe: returns false and touches nothing if the flag is off, the
     group is gone, or the renderer is a headless stub. */
  CBZ.cityAircraftImpactDeform = function (craft, point, dir, energy, opts) {
    if (dead || !craft || !point || !dir) return false;
    if (!CBZ.CONFIG.AIR_IMPACT_DEFORM) return false;
    opts = opts || {};
    const grp = opts.group || craft.group || craft.grp;
    if (!grp || !grp.parent) return false;
    if (!ensureScratch()) return false;
    energy = Math.max(0, Math.min(120, energy || 0));
    if (energy < 4) return false;                    // a taxi nudge deforms nothing
    try { airImpact(craft, grp, point, dir, energy, opts); }
    catch (err) { dead = true; return false; }       // stub renderer — the whole module no-ops
    return true;
  };
  // restore ONE airframe to pristine (same contract as cityCarImpactReset)
  CBZ.cityAircraftImpactReset = function (craft) {
    if (!craft) return;
    const e = entryFor(craft, false);
    if (e) release(e, false);
  };

  // restore ONE car to pristine (police cruiser pool reuse, [C] body swap)
  CBZ.cityCarImpactReset = function (car) {
    if (car && car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(car);   // a proxied car (carinstances.js) takes its dents as its real self
    if (!car) return;
    const e = entryFor(car, false);
    if (e) release(e, false); else if (CBZ.carGlass) CBZ.carGlass.resetCar(car);      // (only its windows were out: new glass is part of putting it right)
  };
  // =========================================================================
  //  PER-PANE CAR GLASS FRACTURE & SHATTER (CBZ.carGlass)
  //  Every car keeps 1 intact body-glass draw call + baked shut doors until a
  //  bullet, melee strike, crash, or blast actually hits its glass. On first
  //  contact we lazily hydrate per-pane meshes for THAT car only:
  //    • Front windshield ("windshield"): LAMINATED safety glass — punches
  //      high-res 512px spiderweb craters + cabin glass spray on hit 1, crazes
  //      the laminate on hit 2, and blows out completely into 3D Fresnel
  //      shards + perimeter jagged frame teeth riding the A-pillars & cowl!
  //    • Side door windows ("door_FL"/"door_FR"/"door_RL"/"door_RR"), rear
  //      window ("rear"), quarter glass, sunroof: TEMPERED safety glass —
  //      explosively shatters on bullet impact into diced safety-glass
  //      cubelets + Fresnel shards + sparkling glints, leaving jagged frosted
  //      glass remnants clinging in the window sill/frame (riding the swinging
  //      door!). Subsequent rounds fly cleanly through open air.
  // =========================================================================
  const _cgState = new WeakMap();
  const _cgCrazeMats = new Map();
  let _cgTeethMat = null, _cgUnitBox = null;
  let _cgLamTex = null;

  function laminatedCrazeTex() {
    if (_cgLamTex) return _cgLamTex;
    try {
      const S = 512, cv = document.createElement("canvas"); cv.width = cv.height = S;
      const x = cv.getContext("2d");
      // (a sheet full of cracks is WHITE: each of them throws the light back. It was a third of a pale blue, and nobody saw it was broken)
      x.fillStyle = "rgba(214,224,225,0.60)"; x.fillRect(0, 0, S, S);
      let rs = 44719;
      const r = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
      // Fine laminated stress network connecting spiderweb centres
      for (let i = 0; i < 1300; i++) { const px = r() * S, py = r() * S, a = r() * 6.283, l = 5 + r() * 15; x.strokeStyle = r() < 0.75 ? "rgba(246,251,251,0.55)" : "rgba(40,54,58,0.34)"; x.lineWidth = 0.8 + r() * 0.8; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.lineTo(px + Math.cos(a + 1.3) * l, py + Math.sin(a + 1.3) * l); x.stroke(); }
      for (let i = 0; i < 180; i++) {
        const px = r() * S, py = r() * S, a = r() * 6.283, l = 24 + r() * 68;
        x.strokeStyle = r() < 0.65 ? "rgba(244,252,255,0.62)" : "rgba(16,32,42,0.38)";
        x.lineWidth = 0.9 + r() * 1.1;
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
      }
      const centers = [[S * 0.32, S * 0.45], [S * 0.68, S * 0.52], [S * 0.50, S * 0.30]];
      for (let ci = 0; ci < centers.length; ci++) {
        const cx = centers[ci][0], cy = centers[ci][1], sp = 16;
        for (let i = 0; i < sp; i++) {
          const a = (i / sp) * 6.283 + (r() - 0.5) * 0.24, len = 85 + r() * 140;
          x.strokeStyle = "rgba(12,24,34,0.48)"; x.lineWidth = 2.0;
          x.beginPath(); x.moveTo(cx + 1.2, cy + 1.2); x.lineTo(cx + Math.cos(a) * len + 1.2, cy + Math.sin(a) * len + 1.2); x.stroke();
          x.strokeStyle = "rgba(248,254,255,0.92)"; x.lineWidth = 1.55;
          x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); x.stroke();
        }
        const rings = [18, 38, 66, 102];
        for (let ri = 0; ri < rings.length; ri++) {
          const rr = rings[ri];
          x.strokeStyle = "rgba(242,252,255," + (0.76 - ri * 0.14).toFixed(2) + ")"; x.lineWidth = 1.1;
          for (let i = 0; i < sp; i++) {
            const a0 = (i / sp) * 6.283, a1 = ((i + 1) / sp) * 6.283;
            const r0 = rr * (0.80 + r() * 0.38), r1 = rr * (0.80 + r() * 0.38);
            x.beginPath(); x.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0);
            x.lineTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1); x.stroke();
          }
        }
        const g0 = x.createRadialGradient(cx, cy, 2, cx, cy, 96);
        g0.addColorStop(0, "rgba(255,255,255,0.96)"); g0.addColorStop(0.3, "rgba(236,243,243,0.72)"); g0.addColorStop(1, "rgba(222,234,236,0)");
        x.fillStyle = g0; x.beginPath(); x.arc(cx, cy, 96, 0, 6.283); x.fill();
      }
      _cgLamTex = new THREE.CanvasTexture(cv);
      _cgLamTex.wrapS = _cgLamTex.wrapT = THREE.RepeatWrapping;
      _cgLamTex.anisotropy = 4;
      if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(_cgLamTex);
    } catch (e) { _cgLamTex = null; }
    return _cgLamTex;
  }

  function laminatedCrazeMat(src) {
    let m = _cgCrazeMats.get(src);
    if (m) return m;
    const tex = laminatedCrazeTex();
    // Translucent crazed laminated safety glass — preserves cabin visibility while
    // unmistakably showing dense spiderweb crazing across the entire windshield!
    m = new THREE.MeshStandardMaterial({
      color: 0xe6eeee,
      map: tex || null,
      bumpMap: tex || null,
      bumpScale: 0.018,
      roughness: 0.42,
      metalness: 0,
      envMap: CBZ.ENV || null,
      envMapIntensity: 0.5,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    m._shared = true;
    m.name = "carLaminatedCraze";
    m.userData.debrisKind = "glass";
    _cgCrazeMats.set(src, m);
    return m;
  }

  function carTeethMat() {
    if (_cgTeethMat) return _cgTeethMat;
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true,
      roughness: 0.04, metalness: 0.12,
      envMap: CBZ.ENV || null, envMapIntensity: 1.85,
      transparent: true, opacity: 0.22,
      side: THREE.DoubleSide, depthWrite: false,
    });
    if (CBZ.debris && CBZ.debris.glassMaterials && CBZ.debris.glassMaterials.applyFresnel) {
      CBZ.debris.glassMaterials.applyFresnel(m, { frBoost: 0.78, specK: 2.8, specPow: 140.0 });
    }
    m._shared = true;
    m.name = "carGlassTeeth";
    m.userData.debrisKind = "glass";
    _cgTeethMat = m;
    return m;
  }

  /* The crazed windscreen and the glass left in a car's frames are made by
     the first crash, so their two programs linked (and the craze texture
     went up) on the frame of the first hit. Declared to the warm-up
     (core/fxwarm.js, THE DECLARED WARM SETS): the real materials on
     stand-ins with the attributes the cut panes carry. */
  const _cgWarmSrc = {};
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "car-glass", order: 4, upload: false,
    ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); },
    make: function () { return [CBZ.warmStandIn(laminatedCrazeMat(_cgWarmSrc), "nu"), CBZ.warmStandIn(tornMat(), "nu"), CBZ.warmStandIn(carTeethMat(), "nc")]; },
  });

  function cgUnitBox() {
    if (!_cgUnitBox) { _cgUnitBox = new THREE.BoxGeometry(1, 1, 1); _cgUnitBox._shared = true; }
    return _cgUnitBox;
  }

  // Classify a triangle in visual-local space into its window pane ID when a
  // vehicle didn't come from carbody.js's tagged loft (box rig, semi, bearcat, etc.).
  function classifyCarTri(cx, cy, cz, nx, ny, nz, midZ, roofY) {
    if (Math.abs(ny) > 0.82 && cy > roofY - 0.22) return "roof";
    if (Math.abs(nz) >= Math.abs(nx) * 0.78) return cz >= midZ ? "windshield" : "rear";
    if (cx >= 0) return cz >= midZ - 0.15 ? "door_FL" : "door_RL";
    return cz >= midZ - 0.15 ? "door_FR" : "door_RR";
  }

  function buildSubGeo(srcGeo, triVerts) {
    const pos = srcGeo.attributes.position, nrm = srcGeo.attributes.normal, uv = srcGeo.attributes.uv;
    const nv = triVerts.length;
    if (nv < 3) return null;
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
    const U = uv ? new Float32Array(nv * 2) : new Float32Array(nv * 2);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < nv; i++) {
      const vi = triVerts[i];
      const px = pos.getX(vi), py = pos.getY(vi), pz = pos.getZ(vi);
      P[i * 3] = px; P[i * 3 + 1] = py; P[i * 3 + 2] = pz;
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (py < y0) y0 = py; if (py > y1) y1 = py;
      if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
      if (nrm) { N[i * 3] = nrm.getX(vi); N[i * 3 + 1] = nrm.getY(vi); N[i * 3 + 2] = nrm.getZ(vi); }
      if (uv) { U[i * 2] = uv.getX(vi); U[i * 2 + 1] = uv.getY(vi); }
    }
    // Synthesize planar UVs when the lofted shell carries none, so laminated crazing maps cleanly!
    if (!uv) {
      const ex = Math.max(1e-3, x1 - x0), ey = Math.max(1e-3, y1 - y0), ez = Math.max(1e-3, z1 - z0);
      const wideX = ex >= ez;
      for (let i = 0; i < nv; i++) {
        U[i * 2] = wideX ? (P[i * 3] - x0) / ex : (P[i * 3 + 2] - z0) / ez;
        U[i * 2 + 1] = (P[i * 3 + 1] - y0) / ey;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    if (nrm) g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    else g.computeVertexNormals();
    g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  // Ensure planar UVs exist on a single-pane door/lid glass mesh before applying a crazing map
  function ensurePaneUVs(geo) {
    if (!geo || !geo.attributes || !geo.attributes.position) return;
    if (geo.attributes.uv) return;
    const pos = geo.attributes.position, nv = pos.count;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const ex = Math.max(1e-3, bb.max.x - bb.min.x), ey = Math.max(1e-3, bb.max.y - bb.min.y), ez = Math.max(1e-3, bb.max.z - bb.min.z);
    const wideX = ex >= ez;
    const U = new Float32Array(nv * 2);
    for (let i = 0; i < nv; i++) {
      U[i * 2] = wideX ? (pos.getX(i) - bb.min.x) / ex : (pos.getZ(i) - bb.min.z) / ez;
      U[i * 2 + 1] = (pos.getY(i) - bb.min.y) / ey;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
  }

  // Measure the true 3D plane basis (U, V, N), centroid, and extents of a car window mesh in its host's local space.
  function paneLocalFrame(mesh) {
    const geo = mesh && mesh.geometry;
    const pos = geo && geo.attributes && geo.attributes.position;
    if (!pos || pos.count < 3) return null;
    const idx = geo.index;
    const count = idx ? idx.count : pos.count;
    let cx = 0, cy = 0, cz = 0, nSumX = 0, nSumY = 0, nSumZ = 0, totalA = 0;
    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
    mesh.updateMatrix();
    const M = mesh.matrix;
    for (let k = 0; k + 2 < count; k += 3) {
      const i0 = idx ? idx.getX(k) : k, i1 = idx ? idx.getX(k + 1) : k + 1, i2 = idx ? idx.getX(k + 2) : k + 2;
      vA.fromBufferAttribute(pos, i0).applyMatrix4(M);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(M);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(M);
      e1.subVectors(vB, vA); e2.subVectors(vC, vA); fn.crossVectors(e1, e2);
      const a = fn.length() * 0.5;
      if (a < 1e-7) continue;
      // Align all face normals consistently with the first large face so double-sided boxes don't cancel
      if (totalA > 0 && fn.x * nSumX + fn.y * nSumY + fn.z * nSumZ < 0) fn.negate();
      nSumX += fn.x; nSumY += fn.y; nSumZ += fn.z;
      cx += (vA.x + vB.x + vC.x) / 3 * a;
      cy += (vA.y + vB.y + vC.y) / 3 * a;
      cz += (vA.z + vB.z + vC.z) / 3 * a;
      totalA += a;
    }
    if (totalA < 1e-5) return null;
    cx /= totalA; cy /= totalA; cz /= totalA;
    const nl = Math.hypot(nSumX, nSumY, nSumZ) || 1;
    let nx = nSumX / nl, ny = nSumY / nl, nz = nSumZ / nl;
    // Outward normal: point away from cabin interior (0, cy - 0.25, 0)
    if (nx * cx + ny * 0.35 + nz * cz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    // Horizontal-ish U axis inside the plane
    let ux, uy, uz;
    if (Math.abs(ny) < 0.86) { ux = nz; uy = 0; uz = -nx; }
    else { ux = 1 - nx * nx; uy = -nx * ny; uz = -nx * nz; }
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    // V = N x U (points "up" along the raked windshield or door pane)
    let vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    if (vy < 0 && Math.abs(ny) < 0.86) { vx = -vx; vy = -vy; vz = -vz; ux = -ux; uy = -uy; uz = -uz; }
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      vA.fromBufferAttribute(pos, i).applyMatrix4(M);
      const rx = vA.x - cx, ry = vA.y - cy, rz = vA.z - cz;
      const u = rx * ux + ry * uy + rz * uz;
      const v = rx * vx + ry * vy + rz * vz;
      const w = rx * nx + ry * ny + rz * nz;
      if (u < u0) u0 = u; if (u > u1) u1 = u;
      if (v < v0) v0 = v; if (v > v1) v1 = v;
      if (w < w0) w0 = w; if (w > w1) w1 = w;
    }
    const cu = (u0 + u1) * 0.5, cv = (v0 + v1) * 0.5, cw = (w0 + w1) * 0.5;
    return {
      cx: cx + ux * cu + vx * cv + nx * cw,
      cy: cy + uy * cu + vy * cv + ny * cw,
      cz: cz + uz * cu + vz * cv + nz * cw,
      ux, uy, uz, vx, vy, vz, nx, ny, nz,
      w: Math.max(0.10, u1 - u0), h: Math.max(0.10, v1 - v0), thick: Math.max(0.008, w1 - w0),
    };
  }

  // Build real 3D jagged fractured glass remnants ("teeth") directly along the
  // ACTUAL perimeter boundary edges of the shattered car window (raked A-pillars,
  // cowl, roof rail, or door window sill), parented to the pane's host so they
  // ride the moving car and swinging doors!
  function buildCarPaneTeeth(pane, hitLocal) {
    const geo = pane.mesh && pane.mesh.geometry;
    const pos = geo && geo.attributes && geo.attributes.position;
    if (!pos || pos.count < 3) return null;
    const F = pane.frame || paneLocalFrame(pane.mesh);
    if (!F) return null;
    const idx = geo.index;
    const count = idx ? idx.count : pos.count;
    pane.mesh.updateMatrix();
    const M = pane.mesh.matrix;
    const vTmp = new THREE.Vector3();
    // Deduplicate vertices by quantized position so shared interior edges match cleanly
    const qKey = (x, y, z) => Math.round(x * 200) + "," + Math.round(y * 200) + "," + Math.round(z * 200);
    const vCoords = new Map();
    const edgeCounts = new Map();
    const addEdge = (ka, kb, pa, pb) => {
      if (ka === kb) return;
      const k = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      const rec = edgeCounts.get(k);
      if (rec) rec.n++;
      else edgeCounts.set(k, { n: 1, a: pa, b: pb });
    };
    const getV = (vi) => {
      vTmp.fromBufferAttribute(pos, vi).applyMatrix4(M);
      const k = qKey(vTmp.x, vTmp.y, vTmp.z);
      let p = vCoords.get(k);
      if (!p) { p = [vTmp.x, vTmp.y, vTmp.z]; vCoords.set(k, p); }
      return [k, p];
    };
    for (let k = 0; k + 2 < count; k += 3) {
      const i0 = idx ? idx.getX(k) : k, i1 = idx ? idx.getX(k + 1) : k + 1, i2 = idx ? idx.getX(k + 2) : k + 2;
      const [k0, p0] = getV(i0), [k1, p1] = getV(i1), [k2, p2] = getV(i2);
      addEdge(k0, k1, p0, p1);
      addEdge(k1, k2, p1, p2);
      addEdge(k2, k0, p2, p0);
    }
    const boundary = [];
    edgeCounts.forEach(function (rec) {
      if (rec.n === 1) {
        const len = Math.hypot(rec.b[0] - rec.a[0], rec.b[1] - rec.a[1], rec.b[2] - rec.a[2]);
        if (len > 0.03) boundary.push({ a: rec.a, b: rec.b, len });
      }
    });
    // Fallback for thin BoxGeometry panes (every edge shared by 2 faces -> use the 4 frame edges of F!)
    if (boundary.length < 3) {
      const hw = F.w * 0.49, hh = F.h * 0.49;
      const pt = (u, v) => [F.cx + F.ux * u + F.vx * v, F.cy + F.uy * u + F.vy * v, F.cz + F.uz * u + F.vz * v];
      const c0 = pt(-hw, -hh), c1 = pt(hw, -hh), c2 = pt(hw, hh), c3 = pt(-hw, hh);
      boundary.length = 0;
      const subdiv = (p0, p1, segs) => {
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs, t1 = (s + 1) / segs;
          const a = [p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0, p0[2] + (p1[2] - p0[2]) * t0];
          const b = [p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1, p0[2] + (p1[2] - p0[2]) * t1];
          boundary.push({ a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) });
        }
      };
      subdiv(c0, c1, 4); subdiv(c1, c2, 3); subdiv(c2, c3, 4); subdiv(c3, c0, 3);
    }
    // Subdivide long straight perimeter segments into irregular 0.10–0.19 m sub-edges
    // so broken windshields and door sills show crisp serrated glass collars & corner
    // wedges rather than oversized uniform triangles.
    const segs = [];
    for (let i = 0; i < boundary.length; i++) {
      const e = boundary[i];
      const nSub = Math.max(1, Math.min(7, Math.round(e.len / 0.145)));
      if (nSub === 1) { segs.push(e); continue; }
      let prev = e.a;
      for (let s = 1; s <= nSub; s++) {
        const t = s === nSub ? 1 : Math.min(0.95, Math.max(0.05, (s + (rng() - 0.5) * 0.34) / nSub));
        const cur = s === nSub ? e.b : [
          e.a[0] + (e.b[0] - e.a[0]) * t,
          e.a[1] + (e.b[1] - e.a[1]) * t,
          e.a[2] + (e.b[2] - e.a[2]) * t,
        ];
        const sl = Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
        if (sl > 0.025) segs.push({ a: prev, b: cur, len: sl });
        prev = cur;
      }
    }
    const P = [], C = [];
    const hz = 0.0024;
    const isLam = pane.type === "laminated" || pane.type === "armored";
    const baseDepth = Math.min(isLam ? 0.088 : 0.056, Math.min(F.w, F.h) * (isLam ? 0.135 : 0.095));
    const cornerBoost = Math.min(isLam ? 0.165 : 0.095, Math.min(F.w, F.h) * (isLam ? 0.24 : 0.15));
    const hwHalf = Math.max(0.15, F.w * 0.5), hhHalf = Math.max(0.15, F.h * 0.5);
    const tri = (a, b, c, cr, cg, cb) => {
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) C.push(cr, cg, cb);
    };
    const offN = (p, d) => [p[0] + F.nx * d, p[1] + F.ny * d, p[2] + F.nz * d];
    for (let i = 0; i < segs.length; i++) {
      const e = segs[i];
      const mx = (e.a[0] + e.b[0]) * 0.5, my = (e.a[1] + e.b[1]) * 0.5, mz = (e.a[2] + e.b[2]) * 0.5;
      // Corner proximity in pane coordinates: glass clings deepest in the 4 frame corners
      const rx0 = mx - F.cx, ry0 = my - F.cy, rz0 = mz - F.cz;
      const uNorm = Math.min(1, Math.abs(rx0 * F.ux + ry0 * F.uy + rz0 * F.uz) / hwHalf);
      const vNorm = Math.min(1, Math.abs(rx0 * F.vx + ry0 * F.vy + rz0 * F.vz) / hhHalf);
      const cornerK = Math.max(0, (uNorm + vNorm - 1.35) / 0.65);   // 0 on straight mids, 1 right in corners
      let keepP = isLam ? (0.76 + cornerK * 0.22) : (0.64 + cornerK * 0.24);
      if (hitLocal) {
        const dH = Math.hypot(mx - hitLocal.x, my - hitLocal.y, mz - hitLocal.z);
        if (dH < 0.24) keepP *= 0.45;
      }
      if (rng() > keepP) continue;
      // Inward direction from edge midpoint toward pane centroid, projected into the pane plane
      let ix = F.cx - mx, iy = F.cy - my, iz = F.cz - mz;
      const inDot = ix * F.nx + iy * F.ny + iz * F.nz;
      ix -= F.nx * inDot; iy -= F.ny * inDot; iz -= F.nz * inDot;
      const il = Math.hypot(ix, iy, iz) || 1;
      ix /= il; iy /= il; iz /= il;
      const depthCap = baseDepth + (cornerBoost - baseDepth) * cornerK * cornerK;
      const d1 = depthCap * (0.32 + rng() * 0.72);
      const d2 = depthCap * (0.12 + rng() * 0.48);
      const t1 = 0.20 + rng() * 0.26, t2 = 0.56 + rng() * 0.28;
      const lerpP = (t) => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, e.a[2] + (e.b[2] - e.a[2]) * t];
      const b1 = lerpP(t1), b2 = lerpP(t2);
      const tip1 = [b1[0] + ix * d1, b1[1] + iy * d1, b1[2] + iz * d1];
      const tip2 = [b2[0] + ix * d2, b2[1] + iy * d2, b2[2] + iz * d2];
      // Translucent crystal glass faces (front & back) with bright white-jade cut rims
      const fcR = isLam ? 0.80 : 0.76, fcG = isLam ? 0.94 : 0.90, fcB = isLam ? 0.98 : 0.96;
      const poly = [e.a, e.b, tip2, tip1];
      for (let pi = 1; pi + 1 < poly.length; pi++) {
        tri(offN(poly[0], hz), offN(poly[pi], hz), offN(poly[pi + 1], hz), fcR, fcG, fcB);
        tri(offN(poly[0], -hz), offN(poly[pi + 1], -hz), offN(poly[pi], -hz), fcR, fcG, fcB);
      }
      const rimEdges = [[e.b, tip2], [tip2, tip1], [tip1, e.a]];
      const ecR = isLam ? 1.80 : 1.66, ecG = isLam ? 1.94 : 1.84, ecB = isLam ? 1.98 : 1.88;
      for (let ri = 0; ri < rimEdges.length; ri++) {
        const ra = rimEdges[ri][0], rb = rimEdges[ri][1];
        const raf = offN(ra, hz), rbf = offN(rb, hz), rab = offN(ra, -hz), rbb = offN(rb, -hz);
        tri(raf, rbf, rbb, ecR, ecG, ecB);
        tri(raf, rbb, rab, ecR, ecG, ecB);
      }
    }
    if (P.length < 9) return null;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    tg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3));
    tg.computeVertexNormals();
    tg.computeBoundingSphere();
    const tm = new THREE.Mesh(tg, carTeethMat());
    tm.castShadow = false; tm.receiveShadow = false; tm.renderOrder = 2;
    tm.userData._cbzCarGlassTeeth = true;
    tm.userData.noHit = true; tm.userData.decal = true; tm.userData.transient = true;
    pane.host.add(tm);
    return tm;
  }

  // Hydrate per-pane car glass meshes lazily on the first strike against this car.
  function ensureCarGlass(car) {
    if (!car || !car.group) return null;
    let st = _cgState.get(car);
    const root = (car.group.userData && car.group.userData.carVisual) || car.group;
    if (st && st.root === root) return st;
    if (car._proxy && CBZ.cityWakeCar) { try { CBZ.cityWakeCar(car); } catch (e) {} }
    const vis = (car.group.userData && car.group.userData.carVisual) || car.group;
    st = { car, root: vis, panes: new Map(), origBody: [], teeth: [], splitMeshes: [] };
    const dims = dimsOf(car.group);
    const ci = CBZ.carCabinInfo ? CBZ.carCabinInfo(car) : null;
    const midZ = ci ? (ci.zFront + ci.zRear) * 0.5 : 0;
    const roofY = ci ? ci.roofY : (dims.height || 1.5);
    const armored = !!(car.bulletproof || car.armoredTruck);

    function registerPane(id, mesh, host, isDoor, isLid) {
      if (!mesh || !mesh.geometry) return;
      mesh.userData.carGlass = true;
      mesh.userData.carPaneId = id;
      mesh.userData._cbzCarPane = true;
      const isWind = id === "windshield";
      const type = armored ? "armored" : (isWind ? "laminated" : "tempered");
      const hp = armored ? 12.0 : (isWind ? 2.6 : 0.70);
      const frame = paneLocalFrame(mesh);
      const rec = {
        id, type, mesh, host, origMat: mesh.material,
        hp, maxHp: hp, hits: 0, crazed: false, broken: false,
        isDoor: !!isDoor, isLid: !!isLid, frame, teethMesh: null,
      };
      st.panes.set(id, rec);
    }

    // 1. Register hinged door & tailgate lid glass (force lazy rig materialization if needed)
    const rig = vis._cbzDoorRig || car._cbzDoorRig || null;
    if (rig) {
      const doors = rig.doors || [];
      for (let di = 0; di < doors.length; di++) {
        const dg = doors[di];
        if (!dg || !dg.userData || !dg.userData.carDoor) continue;
        const pid = "door_" + dg.userData.carDoor.id;
        for (let ci0 = 0; ci0 < dg.children.length; ci0++) {
          const m = dg.children[ci0];
          if (!m.isMesh || !m.geometry || !m.material || Array.isArray(m.material)) continue;
          if (m.userData.carGlass || isGlassMat(m.material)) {
            registerPane(pid, m, dg, true, false);
            break;
          }
        }
      }
      if (rig.lid) {
        for (let ci0 = 0; ci0 < rig.lid.children.length; ci0++) {
          const m = rig.lid.children[ci0];
          if (!m.isMesh || !m.geometry || !m.material || Array.isArray(m.material)) continue;
          if (m.userData.carGlass || isGlassMat(m.material)) {
            registerPane("rear", m, rig.lid, false, true);
            break;
          }
        }
      }
    }

    // 2. Split body glass mesh(es) into individual panes (windshield, rear, roof, quarterL, quarterR, etc.)
    const bodyGlassMeshes = [];
    for (let i = 0; i < vis.children.length; i++) {
      const o = vis.children[i];
      if (!o || !o.isMesh || !o.geometry || !o.material || Array.isArray(o.material)) continue;
      if (o.userData && (o.userData.doorsShut || o.userData._cbzCarPane || o.userData._cbzCarGlassTeeth || o.userData.carScreen || o.userData.goreDecal)) continue;
      if (o.name === "cabin_screens" || isRoom(o)) continue;
      if (o.userData.carGlass || isGlassMat(o.material)) bodyGlassMeshes.push(o);
    }
    for (let bi = 0; bi < bodyGlassMeshes.length; bi++) {
      const bm = bodyGlassMeshes[bi];
      let geo = bm.geometry;
      if (geo._carLodSrc) geo = geo._carLodSrc;
      const pos = geo.attributes && geo.attributes.position;
      if (!pos || pos.count < 3) continue;
      const paneBuckets = Object.create(null);
      if (geo._cbzGlassPanes) {
        const ranges = geo._cbzGlassPanes;
        for (const k in ranges) {
          const r0 = ranges[k];
          if (!r0 || r0[1] < 3) continue;
          const arr = [];
          for (let v = r0[0]; v < r0[0] + r0[1]; v++) arr.push(v);
          paneBuckets[k] = arr;
        }
      } else {
        // Generic triangle classification for non-lofted vehicles (semi, box rig, bearcat, firetruck, etc.)
        bm.updateMatrix();
        const M = bm.matrix;
        const idx = geo.index, cnt = idx ? idx.count : pos.count;
        const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
        const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
        for (let k = 0; k + 2 < cnt; k += 3) {
          const i0 = idx ? idx.getX(k) : k, i1 = idx ? idx.getX(k + 1) : k + 1, i2 = idx ? idx.getX(k + 2) : k + 2;
          vA.fromBufferAttribute(pos, i0).applyMatrix4(M);
          vB.fromBufferAttribute(pos, i1).applyMatrix4(M);
          vC.fromBufferAttribute(pos, i2).applyMatrix4(M);
          e1.subVectors(vB, vA); e2.subVectors(vC, vA); fn.crossVectors(e1, e2).normalize();
          const pid = classifyCarTri((vA.x + vB.x + vC.x) / 3, (vA.y + vB.y + vC.y) / 3, (vA.z + vB.z + vC.z) / 3, fn.x, fn.y, fn.z, midZ, roofY);
          if (!paneBuckets[pid]) paneBuckets[pid] = [];
          paneBuckets[pid].push(i0, i1, i2);
        }
      }
      const keys = Object.keys(paneBuckets);
      if (!keys.length) continue;
      st.origBody.push({ mesh: bm, wasVis: bm.visible });
      bm.visible = false;
      for (let ki = 0; ki < keys.length; ki++) {
        const pid = keys[ki];
        if (st.panes.has(pid)) continue;
        const subGeo = buildSubGeo(geo, paneBuckets[pid]);
        if (!subGeo) continue;
        const subMesh = new THREE.Mesh(subGeo, bm.material);
        subMesh.position.copy(bm.position);
        subMesh.quaternion.copy(bm.quaternion);
        subMesh.scale.copy(bm.scale);
        subMesh.castShadow = false; subMesh.receiveShadow = false;
        subMesh.renderOrder = Math.max(1, bm.renderOrder | 0);
        subMesh.name = "car_pane_" + pid;
        vis.add(subMesh);
        st.splitMeshes.push(subMesh);
        registerPane(pid, subMesh, vis, false, false);
      }
    }

    _cgState.set(car, st);
    return st;
  }

  // a head or a bag came at it from inside: the sheet stands out there, its rim still in the frame
  function bulge(pane, d, side) {
    const F = pane.frame, g = pane.mesh.geometry; if (!F || !g || pane.bent || !g.attributes.position.array) return; pane.bent = true; if (!g.index && g.attributes.position.count < 900) refine(g);
    const P = g.attributes.position, A = P.array, hw = Math.max(0.2, F.w / 2), hh = Math.max(0.15, F.h / 2), up = F.ny > 0 ? 1 : -1;
    for (let i = 0; i < A.length; i += 3) { const x = A[i] - F.cx, y = A[i + 1] - F.cy, z = A[i + 2] - F.cz, u = (x * F.ux + y * F.uy + z * F.uz) / hw - side, v = (x * F.vx + y * F.vy + z * F.vz) / hh, k = Math.max(0, 1 - u * u * 1.6) * Math.max(0, 1 - v * v), q = d * k * k * up; A[i] += F.nx * q; A[i + 1] += F.ny * q; A[i + 2] += F.nz * q; }
    P.needsUpdate = true; g.computeVertexNormals();
  }
  /* SOMEBODY WENT THROUGH IT. A laminated screen does not fall out: two sheets of glass on a plastic film, white from rim to
     rim, stood out round the place and torn open where he went, the ragged edge bent out after him. `x`: how far across the
     car he was; `seed`: the same hole for whoever sees it later. Each corner of the sheet knows how far it is from the edge
     (aTear.x, metres, less than nothing in the hole) and whether he bled there (aTear.y). */
  const TEAR_A = 0.31, TEAR_B = 0.25;
  function tear(pane, x, seed) {
    const F = pane.frame, g = pane.mesh.geometry; if (!F || !g || g.index || !g.attributes.position.array) return false;
    ensurePaneUVs(g);
    const n = (k) => { const q = Math.sin(seed * 91.7 + k * 57.31) * 43758.55; return q - Math.floor(q); };
    const side = Math.max(0, F.w / 2 - 0.34), u0 = Math.max(-side, Math.min(side, (x - F.cx) * F.ux)), b = Math.min(TEAR_B, F.h * 0.4), v0 = -F.h * 0.04, turns = [n(1) * 6.28, n(2) * 6.28, n(3) * 6.28], up = F.ny > 0 ? 1 : -1;
    const rim = (a) => { const c = Math.abs(Math.cos(a)) / TEAR_A, s = Math.abs(Math.sin(a)) / b; return Math.pow(Math.pow(c, 2.4) + Math.pow(s, 2.4), -1 / 2.4) * (1 + 0.13 * Math.sin(a * 3 + turns[0]) + 0.10 * Math.sin(a * 7 + turns[1]) + 0.06 * Math.sin(a * 13 + turns[2])); };
    let du = 0, dv = 0; const off = (px, py, pz) => { px -= F.cx; py -= F.cy; pz -= F.cz; du = px * F.ux + py * F.uy + pz * F.uz - u0; dv = px * F.vx + py * F.vy + pz * F.vz - v0; return Math.hypot(du, dv) - rim(Math.atan2(dv, du)); };
    refine(g, (px, py, pz) => { const d = Math.abs(off(px, py, pz)); return d < 0.07 ? 0.045 : d < 0.2 ? 0.09 : 0.2; }, 6);
    const P = g.attributes.position.array, N = P.length / 3, D = new Float32Array(N * 2), keep = [];
    for (let i = 0; i < N; i++) {
      const o = i * 3, d = off(P[o], P[o + 1], P[o + 2]), a = Math.atan2(dv, du), r = Math.hypot(du, dv);
      D[i * 2] = d; D[i * 2 + 1] = Math.max(0, 0.35 + 0.45 * Math.sin(a * 2 + turns[1]) - 0.5 * Math.sin(a));
      const out = (0.055 * Math.max(0, 1 - r / 0.8) + 0.10 * Math.exp(-Math.max(0, d) / 0.055) * (0.45 + 0.55 * Math.sin(a * 5 + turns[2]) * Math.sin(a * 2 + 1))) * up;
      P[o] += F.nx * out; P[o + 1] += F.ny * out; P[o + 2] += F.nz * out;
    }
    for (let i = 0; i < N; i += 3) if (Math.max(D[i * 2], D[i * 2 + 2], D[i * 2 + 4]) > -0.03) keep.push(i, i + 1, i + 2);
    g.setAttribute("aTear", new THREE.BufferAttribute(D, 2));
    for (const k of Object.keys(g.attributes)) { const A = g.attributes[k], S = A.itemSize, B = new A.array.constructor(keep.length * S); for (let i = 0; i < keep.length; i++) for (let c = 0; c < S; c++) B[i * S + c] = A.array[keep[i] * S + c]; g.setAttribute(k, new THREE.BufferAttribute(B, S, A.normalized)); }
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    pane.bent = pane.crazed = true; pane.torn = [r3(x), r3(seed)]; pane.hp = Math.min(pane.hp, 1); pane.mesh.material = tornMat();
    return true;
  }
  let _cgTorn = null;
  function tornMat() {
    if (_cgTorn) return _cgTorn;
    const m = _cgTorn = laminatedCrazeMat(_cgWarmSrc).clone(); m._shared = true; m.name = "carLaminatedTorn"; m.userData.debrisKind = "glass";
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aTear;\nvarying vec2 vTear;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvTear = aTear;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vTear;").replace("#include <map_fragment>", `#include <map_fragment>
        { // it tears along its cracks, is white where it is torn, and has some of him on it
          float crack = texture2D(map, vMapUv * 2.3 + 0.17).r, d = vTear.x + (crack - 0.86) * 0.12;
          if (d < 0.0) discard;
          float lip = 1.0 - smoothstep(0.004, 0.05, d), red = clamp(vTear.y, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.10, d + (crack - 0.86) * 0.25));
          diffuseColor = mix(diffuseColor, vec4(0.93, 0.95, 0.95, 0.97), lip * 0.8);
          diffuseColor = mix(diffuseColor, vec4(0.22, 0.010, 0.008, 0.93), red * 0.85);
        }`);
    };
    m.customProgramCacheKey = function () { return "carLaminatedTorn"; };
    return m;
  }
  function shatterCarPane(car, st, pane, o) {
    if (!pane || pane.broken) return false;
    if (CBZ.crashBurst && CBZ.crashBurst.pane && pane.frame && pane.host && pane.type !== "armored") { pane.host.updateWorldMatrix(true, false); const F = pane.frame, c = new THREE.Vector3(F.cx, F.cy, F.cz).applyMatrix4(pane.host.matrixWorld), n = new THREE.Vector3(F.nx, F.ny, F.nz).transformDirection(pane.host.matrixWorld); if (n.x * (c.x - car.pos.x) + n.z * (c.z - car.pos.z) < 0) n.negate(); CBZ.crashBurst.pane(c.x, c.y, c.z, n.x, n.z, F.w, F.h, car.vx || 0, car.vz || 0); }
    pane.broken = true;
    pane.hp = 0;
    if (pane.mesh) {
      pane.mesh.visible = false;
      pane.mesh.userData._cbzBroken = true;
      if (CBZ.bulletHolesClearOnObject) { try { CBZ.bulletHolesClearOnObject(pane.mesh); } catch (e) {} }
    }
    if ((pane.isDoor || pane.isLid) && CBZ.carDoorRigSplit) {
      try { CBZ.carDoorRigSplit(car, true); } catch (e) {}
    }
    // Transform hit point into host's local space for tooth gap placement
    let hitLocal = null;
    if (o && o.point && pane.host) {
      pane.host.updateWorldMatrix(true, false);
      hitLocal = new THREE.Vector3(o.point.x, o.point.y, o.point.z).applyMatrix4(pane.host.matrixWorld.clone().invert());
    }
    // Build jagged 3D Fresnel glass remnants flush around the shattered window frame!
    try {
      const tm = buildCarPaneTeeth(pane, hitLocal);
      if (tm) { pane.teethMesh = tm; st.teeth.push(tm); }
    } catch (e) {}

    // Launch real 3D tumbling Fresnel shards + tempered safety-glass cubelets + glints!
    const F = pane.frame;
    if (F && CBZ.debris && pane.host) {
      pane.host.updateWorldMatrix(true, false);
      const isLam = pane.type === "laminated" || pane.type === "armored";
      // Real automotive glass thickness: 5.5 mm laminated windshield, 4.5 mm tempered
      // side/rear window — NEVER use F.thick (the 8-14 cm curvature depth of a
      // bowed windshield or tumblehome door glass), which created thick ice bricks!
      const glassT = isLam ? 0.0055 : 0.0045;
      const bM = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(F.ux * F.w, F.uy * F.w, F.uz * F.w),
        new THREE.Vector3(F.vx * F.h, F.vy * F.h, F.vz * F.h),
        new THREE.Vector3(F.nx * glassT, F.ny * glassT, F.nz * glassT)
      );
      bM.setPosition(F.cx, F.cy, F.cz);
      const worldM = new THREE.Matrix4().multiplyMatrices(pane.host.matrixWorld, bM);
      const wCenter = new THREE.Vector3(F.cx, F.cy, F.cz).applyMatrix4(pane.host.matrixWorld);
      const at = o && o.point ? { x: o.point.x, y: o.point.y, z: o.point.z } : { x: wCenter.x, y: wCenter.y, z: wCenter.z };
      let dir = o && o.dir ? { x: o.dir.x, y: o.dir.y || 0.05, z: o.dir.z } : null;
      if (!dir) {
        const wn = new THREE.Vector3(F.nx, F.ny, F.nz).transformDirection(pane.host.matrixWorld).normalize();
        dir = { x: wn.x, y: wn.y + 0.12, z: wn.z };
      }
      const pwr = Math.max(0.65, Math.min(2.2, (o && o.power) || (0.85 + ((o && o.cal) || 1) * 0.25)));
      const area = F.w * F.h;
      const few = CBZ.isMobileDevice ? 0.55 : 1, pieces = Math.round(few * (isLam
        ? Math.max(14, Math.min(22, Math.round(11 + area * 12)))
        : Math.max(10, Math.min(16, Math.round(8 + area * 12)))));
      /* A phone breaks one window of a car into real pieces; the others of the same
         crash go as the shower of crumbs a side window is anyway. */
      st.cut = (st.cut || 0) + 1;
      if (CBZ.isMobileDevice && st.cut > 1 && CBZ.debris.glassSpray) { try { CBZ.debris.glassSpray(wCenter.x, wCenter.y, wCenter.z, { style: isLam ? "laminated" : "tempered", color: 0xe8f9ff, dir: dir, power: pwr, spread: Math.max(0.2, F.w * 0.4), cascade: true }); } catch (e) {} }
      else try {
        CBZ.debris.shatter({ geometry: cgUnitBox(), matrixWorld: worldM, material: pane.origMat }, {
          kind: "glass",
          glassStyle: isLam ? "laminated" : "tempered",
          at: at,
          dir: dir,
          power: pwr,
          maxPieces: pieces,
          grit: isLam ? 1.65 : 1.95,
          speed: isLam ? 2.4 : 2.9,
        });
      } catch (e) {}
    }
    if (CBZ.sfx && (!o || o.silent !== true)) {
      const dist = o && o.dist != null ? o.dist : null;
      const vol = dist != null ? Math.max(0.18, 0.96 * (1 - Math.max(0, dist - 6) / 55)) : 0.92;
      const pitch = pane.type === "laminated" ? (0.86 + rng() * 0.14) : (1.04 + rng() * 0.18);
      try { CBZ.sfx("glass", dist != null ? { dist, volume: vol, pitch } : { volume: vol, pitch }); } catch (e) {}
    }
    return true;
  }

  function nearestIntactPane(st, worldPt) {
    if (!st || !st.panes.size || !worldPt) return null;
    const pW = new THREE.Vector3();
    let best = null, bestD = 1e9;
    st.panes.forEach(function (pane) {
      if (pane.broken || !pane.frame || !pane.host) return;
      pane.host.updateWorldMatrix(true, false);
      pW.set(pane.frame.cx, pane.frame.cy, pane.frame.cz).applyMatrix4(pane.host.matrixWorld);
      const d = pW.distanceTo(worldPt);
      if (d < bestD) { bestD = d; best = pane; }
    });
    return best;
  }

  CBZ.carGlass = {
    stateOf: function (car) { return (car && _cgState.get(car)) || null; },
    isBroken: function (car, paneId) {
      const st = car && _cgState.get(car);
      if (!st || !paneId) return false;
      const p = st.panes.get(paneId);
      return !!(p && (p.broken || p.torn));
    },
    // the screen, torn open by somebody leaving through it, `x` across the car. False: it was out already, or is not that kind
    burst: function (car, x, seed) {
      if (dead || !car || !car.group) return false;
      const st = ensureCarGlass(car), pane = st && st.panes.get("windshield"); if (!pane || pane.broken || !pane.mesh || pane.type !== "laminated") return false;
      if (pane.torn) return true;                            // (the second man leaves by the hole the first one made)
      return tear(pane, x, seed);
    },
    paneList: function (car) {
      const st = car && _cgState.get(car);
      if (!st) return null;
      const out = {};
      st.panes.forEach(function (p, k) {
        out[k] = { type: p.type, hp: +p.hp.toFixed(2), hits: p.hits, crazed: p.crazed, broken: p.broken, teeth: !!p.teethMesh };
      });
      return out;
    },
    hit: function (car, o) {
      if (dead || !car || !car.group) return null;
      o = o || {};
      const st = ensureCarGlass(car);
      if (!st || !st.panes.size) return null;
      let pane = o.pane ? st.panes.get(o.pane) : null;
      if (!pane && o.point) pane = nearestIntactPane(st, new THREE.Vector3(o.point.x, o.point.y, o.point.z));
      if (!pane) return null;
      if (pane.broken) return { pane: pane.id, type: pane.type, alreadyBroken: true, broken: true, crazed: pane.crazed };

      const cal = Math.max(0.5, o.cal || 1.0);
      let dmg;
      if (o.forceShatter) dmg = pane.hp + 1;
      else if (o.melee) dmg = o.heavy ? 1.55 : 0.45;
      else if (o.pellets) dmg = 1.65 * cal;
      else dmg = cal * (cal >= 2.0 ? 1.5 : 1.0);
      pane.hits++;
      pane.hp -= dmg;

      const pt = o.point;
      const dir = o.dir || { x: 0, y: 0, z: 1 };
      const nrm = o.normal || { x: -dir.x, y: -dir.y, z: -dir.z };

      if (pane.hp <= 0) {
        shatterCarPane(car, st, pane, o);
        return { pane: pane.id, type: pane.type, broken: true, shatteredNow: true, crazed: pane.crazed, hits: pane.hits };
      }

      // Laminated / armored glass survives this hit: punch a crisp 512px spiderweb
      // crater right on THIS pane mesh + spray glass slivers & crystal glints into the cabin!
      if ((pane.isDoor || pane.isLid) && CBZ.carDoorRigSplit) {
        try { CBZ.carDoorRigSplit(car, true); } catch (e) {}
      }
      if (pane.mesh && pane.mesh.geometry) ensurePaneUVs(pane.mesh.geometry);
      if (CBZ.bulletHole && pt && pane.mesh) {
        const sz = (o.melee ? 0.34 : (0.28 + Math.min(0.16, cal * 0.09))) * (pane.type === "armored" ? 0.85 : 1.0);
        CBZ.bulletHole(pt, nrm, {
          parent: car.group, hostMesh: pane.mesh, dir: dir,
          exactSize: sz, dist: o.dist, car: true, surface: "glass", noProp: true,
        });
      }
      // On hit 2+ (or low HP), craze the laminated windshield sheet while keeping cabin visibility
      if (!pane.crazed && (pane.hits >= 2 || pane.hp <= pane.maxHp * 0.55)) {
        pane.crazed = true;
        if (pane.mesh) pane.mesh.material = laminatedCrazeMat(pane.origMat);
      }
      if (CBZ.debris && CBZ.debris.glassSpray && pt) {
        CBZ.debris.glassSpray(pt.x, pt.y, pt.z, {
          style: "laminated",
          color: 0xe8f9ff,
          dir: dir,
          power: 0.72 + cal * 0.35,
          spread: 0.14,
          cascade: true,
        });
      }
      if (CBZ.sfx && !o.silent) {
        const dist = o.dist != null ? o.dist : null;
        const vol = dist != null ? Math.max(0.16, 0.72 * (1 - Math.max(0, dist - 6) / 55)) : 0.68;
        const pitch = 1.24 + rng() * 0.18;
        try { CBZ.sfx("glass", dist != null ? { dist, volume: vol, pitch } : { volume: vol, pitch }); } catch (e) {}
      }
      return { pane: pane.id, type: pane.type, broken: false, cracked: true, crazed: pane.crazed, hits: pane.hits, hp: pane.hp };
    },
    /* A PANE GOES WHEN ITS FRAME BENDS. The windows of the door that was hit, not
       of the one across from it; the screen crazes when the nose is driven back
       and only comes out when it is driven back far. h: crashphys.js foldOf. */
    // `one`: a single step of it (cut the panes out, or break one), true while there is more
    fold: function (car, h, one) {
      if (dead || !car || !car.group || h.depth < (h.side ? 0.06 : 0.24)) return one ? false : 0;
      const had = _cgState.get(car), st = ensureCarGlass(car); if (!st || !st.panes.size) return one ? false : 0;
      if (one && st !== had) return true;
      const inv = new THREE.Matrix4().copy(car.group.matrixWorld).invert(), p = new THREE.Vector3(), rack = Math.max(0, h.depth - (h.side ? 0.25 : 0.32)) * 0.14; let n = 0;          // (an end folds before the cage does: a post at 20 mph broke every window there was)
      for (const pane of st.panes.values()) {
        if (pane.broken || !pane.host || !pane.frame) continue;
        pane.host.updateWorldMatrix(true, false); p.set(pane.frame.cx, pane.frame.cy, pane.frame.cz).applyMatrix4(pane.host.matrixWorld).applyMatrix4(inv);
        // (the frame racks most in the doors beside the blow: one of the two front panes goes before the other, those behind hold longest)
        const lam = pane.id === "windshield", give = lam ? 1 : (h.side || p.z * h.n.z < 0 ? 1 : 0.4) * (0.7 + 0.9 * Math.abs(Math.sin(h.depth * 97 + (p.x > 0 ? 2.1 : 0.4) + p.z * 1.7))), b = CBZ.crashPhys.intrusion(h, p.x, p.z) + rack * give;
        if (b > (lam ? 0.09 : 0.05)) { shatterCarPane(car, st, pane, { power: 0.9 + b, silent: n > 0 }); n++; if (one) return true; }
        else if (lam && b > 0.018 && !pane.crazed) { pane.crazed = true; pane.hp = Math.min(pane.hp, 1.0); if (pane.mesh) { ensurePaneUVs(pane.mesh.geometry); bulge(pane, Math.min(0.09, 0.03 + b * 0.8), h.p.x >= 0 ? 0.3 : -0.3); pane.mesh.material = laminatedCrazeMat(pane.origMat); } n++; if (one) return true; }
      }
      return one ? false : n;
    },
    crash: function (car, o) {
      if (dead || !car || !car.group) return 0;
      o = o || {};
      const had = _cgState.get(car), st = ensureCarGlass(car);
      if (!st || !st.panes.size) return 0;
      if (o.one && st !== had) return 1;                           // `one`: a step at a time, 0 when it is all done
      let n = 0;
      const severe = !!(o.catastrophic || (o.severity === "catastrophic") || (car.crumple || 0) > 0.65);
      st.panes.forEach(function (pane) {
        if (pane.broken || (o.one && (n || pane.asked))) return;
        if (o.one) pane.asked = true;
        if (pane.id === "windshield") {
          if (severe) {
            shatterCarPane(car, st, pane, { power: 1.4, silent: true });
            n++;
          } else if (!pane.crazed) {
            pane.crazed = true; pane.hp = Math.min(pane.hp, 1.0);
            if (pane.mesh) { ensurePaneUVs(pane.mesh.geometry); pane.mesh.material = laminatedCrazeMat(pane.origMat); }
            n++;
          }
        } else if (severe || rng() < 0.55) {
          shatterCarPane(car, st, pane, { power: severe ? 1.35 : 0.95, silent: true });
          n++;
        }
      });
      return n;
    },
    blast: function (car, o) {
      if (dead || !car || !car.group) return 0;
      o = o || {};
      const st = ensureCarGlass(car);
      if (!st || !st.panes.size) return 0;
      let n = 0;
      st.panes.forEach(function (pane) {
        if (pane.broken || (o.one && n)) return;
        shatterCarPane(car, st, pane, { power: o.one ? 0.9 : 1.6, dir: o.dir || null, silent: !o.one });
        n++;
      });
      return n;
    },
    // as somebody left it: which panes are out (2), crazed (1) or torn open ([where, seed]), without a sound or a splinter
    state: function (car) { const st = car && _cgState.get(car), o = {}; let n = 0; if (st) st.panes.forEach(function (p, k) { if (p.broken || p.crazed) { o[k] = p.broken ? 2 : p.torn || 1; n++; } }); return n ? o : null; },
    put: function (car, S) {
      if (dead || !car || !car.group || !S) return; const st = ensureCarGlass(car); if (!st) return; let leaf = false;
      st.panes.forEach(function (p, k) {
        const q = S[k]; if (!q) return; if (p.isDoor || p.isLid) leaf = true;
        if (q === 2) { p.broken = true; p.hp = 0; if (p.mesh) { p.mesh.visible = false; p.mesh.userData._cbzBroken = true; } if (!p.teethMesh) try { const tm = buildCarPaneTeeth(p, null); if (tm) { p.teethMesh = tm; st.teeth.push(tm); } } catch (e) {} }      // (and what is left of it in the frame)
        else if (Array.isArray(q)) { if (!p.torn && p.mesh) tear(p, q[0], q[1]); }
        else if (!p.crazed) { p.crazed = true; p.hp = Math.min(p.hp, 1.0); if (p.mesh) { ensurePaneUVs(p.mesh.geometry); p.mesh.material = laminatedCrazeMat(p.origMat); } }
      });
      if (leaf && CBZ.carDoorRigSplit) { try { CBZ.carDoorRigSplit(car, true); } catch (e) {} }
    },
    // (pressed flat: what stood in the frames is on the road)
    flat: function (car) { const st = _cgState.get(car); if (st) for (const t of st.teeth) t.visible = false; },
    burnOut: function (car) {
      const st = car && _cgState.get(car);
      if (!st) return;
      st.panes.forEach(function (pane) {
        pane.broken = true;
        if (pane.mesh) { pane.mesh.visible = false; pane.mesh.userData._cbzBroken = true; }
      });
      for (let i = 0; i < st.teeth.length; i++) {
        const tm = st.teeth[i];
        if (tm && tm.parent) tm.parent.remove(tm);
        if (tm && tm.geometry && tm.geometry.dispose) tm.geometry.dispose();
      }
      st.teeth.length = 0;
    },
    resetCar: function (car) {
      const st = car && _cgState.get(car);
      if (!st) return;
      st.panes.forEach(function (pane) {
        if (pane.mesh) {
          if (CBZ.bulletHolesClearOnObject) { try { CBZ.bulletHolesClearOnObject(pane.mesh); } catch (e) {} }
          pane.mesh.material = pane.origMat;
          pane.mesh.visible = true;
          pane.mesh.userData._cbzBroken = false;
        }
      });
      for (let i = 0; i < st.splitMeshes.length; i++) {
        const sm = st.splitMeshes[i];
        if (sm && sm.parent) sm.parent.remove(sm);
        if (sm && sm.geometry && sm.geometry.dispose) sm.geometry.dispose();
      }
      for (let i = 0; i < st.origBody.length; i++) {
        if (st.origBody[i].mesh) st.origBody[i].mesh.visible = st.origBody[i].wasVis;
      }
      for (let i = 0; i < st.teeth.length; i++) {
        const tm = st.teeth[i];
        if (tm && tm.parent) tm.parent.remove(tm);
        if (tm && tm.geometry && tm.geometry.dispose) tm.geometry.dispose();
      }
      if (CBZ.carDoorRigSplit) { try { CBZ.carDoorRigSplit(car, false); } catch (e) {} }
      _cgState.delete(car);
    },
  };

  // fresh run: forget the whole ledger (vehicles are being rebuilt anyway)
  CBZ.cityCarDeformReset = function () {
    for (let i = damaged.length - 1; i >= 0; i--) release(damaged[i], true);
    damaged.length = 0;
    if (CBZ.engineBay) CBZ.engineBay.poolsReset();
  };

  /* ============================================================
     A WRECK PUT AWAY IS A WRECK TAKEN OUT AGAIN. A garage kept a car's name, its paint and
     what was bolted to it, so a night in the garage mended everything for nothing. What
     has happened to a car is not much: its last dozen blows in its own frame, which parts
     broke, how the motor is, which tyres and panes are gone.
       pack(car) -> plain numbers for a save, or null: nothing is wrong with it
       put(car, rec)   the same car again, quietly (once its body is built)
       sig(car)        one short word that changes when something else breaks or is mended
     ============================================================ */
  const r3 = function (v) { return Math.round(v * 1000) / 1000; }, a3 = function (v) { return [r3(v.x), r3(v.y), r3(v.z)]; }, v3 = function (a) { return new THREE.Vector3(a[0], a[1], a[2]); };
  const round = function (o) { if (typeof o === "number") return r3(o); if (Array.isArray(o)) return o.map(round); if (o && typeof o === "object") { const q = {}; for (const k in o) if (typeof o[k] !== "function" && o[k] !== undefined) q[k] = round(o[k]); return q; } return o; };
  const HURT = ["front", "rear", "left", "right", "postD"];
  function sound(P) { if (!P) return true; for (const k in P) { const v = P[k]; if (k === "bumpX") continue; if (typeof v === "number" ? v : typeof v === "boolean" ? v : Array.isArray(v) ? v.some(function (q) { return !!q; }) : v && typeof v === "object" ? Object.keys(v).some(function (q) { return !!v[q]; }) : false) return false; } return true; }
  CBZ.carWreck = {
    sig: function (car) { const e = ledgerOf(car), P = car._parts, G = CBZ.carGlass.state(car); return [car.engineHp == null ? 100 : Math.round(car.engineHp), car._flats | 0, e ? e.hitN | 0 : 0, sound(P) ? 0 : JSON.stringify(round(P)).length + (P.lamps | 0) * 7 + (P.gone | 0) * 31, G ? Object.keys(G).length : 0].join("."); },
    pack: function (car) {
      if (!car || !car.group) return null; const e = ledgerOf(car), hp = car.engineHp == null ? 100 : car.engineHp, C = car._crash, o = {}; let n = 0;
      if (hp < 99) { o.hp = Math.max(0, Math.round(hp)); n++; } if (car._flats) { o.flats = car._flats | 0; n++; } if (!sound(car._parts)) { o.parts = round(car._parts); n++; }
      if (C && HURT.some(function (k) { return C[k] > 0.005; })) { o.crash = {}; for (const k of HURT) if (C[k]) o.crash[k] = r3(C[k]); if (C.postF) o.crash.postF = C.postF; }
      if (e && e.hits && e.hits.length) { n++; o.hits = e.hits.map(function (h) { return { p: a3(h.p), n: a3(h.n), t: a3(h.t), v: [h.st, h.sq, h.R, h.amp, h.cz, h.cy].map(r3), f: h.fold ? round(h.fold) : 0, b: h.both ? 1 : 0 }; }); o.sum = [e.front, e.rear, e.sideL, e.sideR, e.total].map(r3); if (e.lids) { o.lids = {}; for (const k in e.lids) if (e.lids[k].st) o.lids[k] = e.lids[k].st; } }
      const G = CBZ.carGlass.state(car); if (G) { o.glass = G; n++; }
      return n ? o : null;
    },
    /* ITS BODY GOES, WHAT HAPPENED TO IT STAYS (city/vehicles.js shedCar: a parked car past the fog). null: not that one, it has more
       on it than its record can say (a hole in the metal, blood, more than a dozen blows). Else { rec }: what put lays on again. */
    away: function (car, look) {
      const e = entryFor(car, false); if (e && (e.fading || e.behind || (e.hitN || 0) > (e.hits ? e.hits.length : 0))) return null;
      let mark = false; car.group.traverse(function (o) { if (o._bulletHole || (o.userData && o.userData.goreDecal)) mark = true; }); if (mark) return null;
      if (look) return { rec: null };
      const p = CBZ.carWreck.pack(car);
      if (e) {
        if (e.meshes) for (const r of e.meshes) if (r.orig && r.mesh.geometry !== r.orig && !r.mesh.geometry._shared) { r.mesh.geometry.dispose(); r.mesh.geometry = r.orig; }
        if (e.shown) for (const o of e.shown.add) if (o.geometry && !o.geometry._shared) o.geometry.dispose();
        release(e, true);
      }
      CBZ.carGlass.resetCar(car);
      return { rec: p && (p.hits || p.parts || p.glass || p.flats) ? p : null };
    },
    // the one word both garages use: what is wrong with it now, kept on the car's record
    keep: function (car, rec) { const w = CBZ.carWreck.sig(car); if (car._wreckSig === w) return false; const first = car._wreckSig == null; car._wreckSig = w; if (first && rec.wreck) return false; const p = CBZ.carWreck.pack(car); if (p) { car._kept = true; rec.wreck = p; if (car._wreckRec) car._wreckRec = car._wreckPut = p; return true; } if (!rec.wreck) return false; delete rec.wreck; return true; },
    put: function (car, rec) {
      if (!car || !rec) return false; car._wreckRec = rec;
      const go = function (c) {
        const w = c._wreckRec, first = c._wreckPut !== w; if (!w || !c.group) return; if (c._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(c);
        // (built again after it was shed: what has happened to it since stands, only the metal is laid once more)
        if (first) {
          c._wreckPut = w; c.engineHp = w.hp != null ? w.hp : 100; if (w.flats) c._flats = (c._flats | 0) | w.flats; if (w.parts) c._parts = Object.assign(CBZ.crashPhys.newParts(), JSON.parse(JSON.stringify(w.parts)));
          if (w.crash) { const C = c._crash || (c._crash = { front: 0, rear: 0, left: 0, right: 0, post: null, postF: "front", postD: 0, T: 0, dvx: 0, dvz: 0, dw: 0, on: false, still: false, daze: 0, hard: 0, a: 0, p: 0, y: 0, aids: 0 }); Object.assign(C, w.crash); }
          c._wreckSig = null;
        }
        if (c._flats && CBZ.cityTyresShow) CBZ.cityTyresShow(c); if (dead || !(w.hits || w.parts || w.glass) || !ensureScratch()) return;
        try {
          const grp = c.group, root = (grp.userData && grp.userData.carVisual) || grp; grp.updateWorldMatrix(true, true);
          if (w.hits || w.parts) {
            const old = entryFor(c, false); if (old) { const P = c._parts, C = Object.assign({}, c._crash || {}); release(old, false); c._parts = P; if (c._crash) Object.assign(c._crash, C); }
            const e = entryFor(c, true); snapshot(e, root); findMats(e, root); e.nudged = true; c._kept = true;
            if (w.hits) {
              e.hits = w.hits.map(function (h, i) { return { i: i + 1, p: v3(h.p), n: v3(h.n), t: v3(h.t), st: h.v[0], sq: h.v[1], R: h.v[2], amp: h.v[3], cz: h.v[4], cy: h.v[5], fold: h.f || null, both: !!h.b }; }); e.hitN = e.hits.length; e.behind = true;
              for (const h of e.hits) if (h.fold) { if (h.fold.side) e.lined = true; foldWheels(e, root, h.fold); }
              const q = w.sum || []; e.front = q[0] || 0; e.rear = q[1] || 0; e.sideL = q[2] || 0; e.sideR = q[3] || 0; e.total = q[4] || 0; if (e.total >= BEND_THRESHOLD) bendChassis(e, root, dimsOf(grp));
              if (w.lids && CBZ.engineBay) for (const end in w.lids) if (CBZ.engineBay.has(c, end)) (e.lids || (e.lids = {}))[end] = { st: w.lids[end], H: null, ang: 0, vel: 0, tgt: 0, ph: rng() * 6.28, lean: rng(), wind: 2.4 + rng() * 2.6, end: end, stale: true, quiet: true };
            }
            e.due = 1;
          }
          if (w.glass) CBZ.carGlass.put(c, w.glass);
        } catch (err) { CBZ.carWreck.failed = String(err && err.stack || err).slice(0, 300); }
      };
      if (CBZ.cityWhenCarBuilt) CBZ.cityWhenCarBuilt(car, go); else go(car); return true;
    },
  };

  // step one car's fade-back-to-pristine over FADE_T: lerps every deformed
  // mesh's live vertex buffer toward its rest `base` (cheap — same arrays the
  // impact loop already writes), eases hung flaps toward closed/seated, and
  // relaxes the wheel-pop/chassis-bend transforms toward identity. Finalizes
  // via the normal release() (geometry handback, flap removal, mat restore)
  // the instant the window completes — so there is exactly one cleanup path,
  // fade or not.
  function stepFade(e, dt) {
    e.fadeT += dt;
    const t = Math.min(1, e.fadeT / FADE_T);
    const keep = 1 - t;                 // remaining fraction of the deformation
    if (e.meshes) for (let m = 0; m < e.meshes.length; m++) {
      const r = e.meshes[m], mesh = r.mesh, geo = mesh.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position || !r.base) continue;
      if (r.shared && geo === r.shared) continue;           // a bay nobody dented is everybody's
      const attr = geo.attributes.position, pos = attr.array, base = r.base;
      if (pos.length !== base.length) continue;
      for (let i = 0; i < pos.length; i++) pos[i] = base[i] + (pos[i] - base[i]) * keep;
      attr.needsUpdate = true;
    }
    if (e.lids) for (const end in e.lids) { const L = e.lids[end]; if (L.H && L.H.lid) CBZ.engineBay.angle(L.H, L.ang * keep); }
    if (e.bendApplied && e.bendScale && entGroup(e)) {
      const grp = entGroup(e), root = (grp.userData && grp.userData.carVisual) || grp;
      if (e.air) {
        // AIRFRAME: scale only — its rotation is the craft controller's.
        const b = e.airBaseScale || { x: 1, y: 1, z: 1 };
        root.scale.x = b.x - (b.x - e.bendScale.x) * keep;
        root.scale.y = b.y - (b.y - e.bendScale.y) * keep;
        if (e.bendScale.z != null) root.scale.z = b.z - (b.z - e.bendScale.z) * keep;
      } else {
        root.rotation.z = e.bendRotZ * keep; root.rotation.x = e.bendRotX * keep;
        root.scale.x = 1 - (1 - e.bendScale.x) * keep;
        root.scale.y = 1 - (1 - e.bendScale.y) * keep;
      }
    }
    if (e.fadeT >= FADE_T) { release(e, false); return true; }
    return false;
  }

  // ---- the only per-frame work: flap sway + bumper-drag sparks + fades -----
  // ≤14 entries, numbers only; sparks throttle per car and gate on camera range.
  let wob = 0, wobN = 0;
  function nearLeak(car) {
    const c = CBZ.camera && CBZ.camera.position, p = car.pos; if (!c || !p) return false;
    const dx = p.x - c.x, dz = p.z - c.z; return dx * dx + dz * dz < 60 * 60;
  }
  // what a frame gives to a crash, ms (one piece is always done, however long it takes)
  const SHARE = CBZ.isMobileDevice ? 4 : 7, now = function () { return performance.now(); };
  CBZ.onUpdate(37.9, function (dt) {
    // every vehicle world (config.js CBZ.VEHICLE_MODES): the island's cars dent too
    const vw = !g || (CBZ.vehicleModeOn ? CBZ.vehicleModeOn(g.mode) : g.mode === "city");
    if (dead || !vw) return;
    const EB = CBZ.engineBay;
    if (EB) EB.tick(dt, nearLeak);
    if (!damaged.length) return;
    if (braced.length) braceTick(dt);
    const share = (CBZ.net && CBZ.net.active) ? Math.min(SHARE, 3.5) : SHARE;
    // (what the people in it cost this frame, vehicles.js wardTick, comes out of the same share)
    const spent = (CBZ.crashSpent || 0) + (foldAtNow === (CBZ.now || 0) ? foldSpent : 0), t0 = now() - spent;
    const tight = spent > 2 || (CBZ.frameWorkMs || 0) > 12;
    let did = spent > share * 0.5 || tight; CBZ.crashSpent = 0;
    wob += dt; wobN++;
    // drain any fading entries first
    if (fading.length) for (let i = fading.length - 1; i >= 0; i--) {
      const e = fading[i];
      if (stepFade(e, dt)) fading.splice(i, 1);
    }
    const cam = CBZ.camera && CBZ.camera.position;
    // the metal a blast has left to do: the nearest car first, one step of one panel a frame and more while there is room
    let S = null; for (let i = 0; i < damaged.length; i++) { const e = damaged[i]; if (e.behind && e.soon && e.meshes && !e.fading && !e.air && !entGone(e)) (S || (S = [])).push(e); }
    if (S) {
      if (S.length > 1) S.sort(function (a, b) { return camDist2(a) - camDist2(b); });
      const idle = { n: 0 };
      let _doneCar = false;
      for (const e of S) {
        if (did && (now() - t0 > share || tight || (_doneCar && now() - t0 > 2))) break;
        if (!ensureScratch()) break; e.car.group.updateWorldMatrix(true, true); let left = false;
        let _donePanel = false;
        for (const r of e.meshes) {
          if (r.n >= e.hitN && !(e.lined && isRoom(r.mesh) && !r.lined)) continue;
          if (did && (now() - t0 > share || tight || (_donePanel && now() - t0 > 2))) { left = true; break; }
          const w = idle.n; if (towards(e, r, idle)) { left = true; if (idle.n === w) { did = true; _donePanel = true; _doneCar = true; } continue; }
          did = true; _donePanel = true; _doneCar = true; catchUp(e, r);
        }
        if (!left) e.behind = e.soon = false;
      }
    }
    for (let i = damaged.length - 1; i >= 0; i--) {
      const e = damaged[i], car = e.car;
      if (e.fading) continue;            // mid-fade entries are driven by stepFade above only
      if (entGone(e)) { release(e, true); continue; }
      if (e.air) { stepAirBurn(e, dt, cam); continue; }   // airframes have no flaps/bumper
      const sp = Math.abs(car.v || 0);
      // the metal first, as much of it as this frame has room for
      if (e.behind && !e.soon) {
        car.group.updateWorldMatrix(true, true); let left = false;
        for (let k = 0; k < e.meshes.length; k++) { const r = e.meshes[k]; if (r.n >= e.hitN && !(e.lined && isRoom(r.mesh) && !r.lined)) continue; if (did && now() - t0 > SHARE) { left = true; break; } did = true; catchUp(e, r); }
        e.behind = left;
      }
      if (e.behind) continue;
      const G = car._parts && car._parts.press;
      if (G && e.meshes && ensureScratch() && !pressStep(e, G, function () { if (did && now() - t0 > SHARE) return false; did = true; return true; })) continue;
      // (what it was before is read when it is hit again, or mended: far off it lies packed)
      if (((wobN + i) & 63) === 0 && e.meshes && CBZ.held && CBZ.held.rest && camDist2(e) > 60 * 60) for (const r of e.meshes) if (r._cbzHeld || r.base) CBZ.held.rest(r, 3, "base");
      const free = !did || now() - t0 < SHARE * 0.5;
      if (e.lids) for (const end in e.lids) { const L = e.lids[end]; if (free || (L.H && !L.stale)) stepLid(e, L, dt, sp); }
      // then the glass and the parts, one thing a frame (out of the camera's reach they wait until somebody can see it)
      if (e.due && free && camDist2(e) < LID_NEAR2) {
        if (e.due > 1) e.due--;
        else if (e.panes && e.panes.length) { did = true; if (!(e.panes[0] && e.panes[0].all ? CBZ.carGlass.blast(car, { one: true }) : e.panes[0] ? CBZ.carGlass.fold(car, e.panes[0], true) : CBZ.carGlass.crash(car, { severity: "crash", one: true }))) e.panes.shift(); }
        else if (PARTS() && PARTS().show(e, true)) did = true; else e.due = 0;
      }
      // a split radiator steams with the hood shut too (an open one is tick's)
      if (EB && (car.engineHp < 85 || (car._parts && car._parts.cool)) && !EB.get(car, "front")) EB.leak(car, dt, nearLeak(car));
      if (e.shown && PARTS() && camDist2(e) < 70 * 70) PARTS().step(e, dt, sp);
    }
  });
})();
