/* ============================================================
   entities/npclife.js — reusable NPC profiles, placement and attachment.

   A profile says WHO an actor is. A placement says WHERE they belong and
   what they are doing. City streets, authored scenes and moving aircraft all
   use the same real city-ped actor factory through this module; callers do not
   build decorative people or duplicate registration/cleanup code.

   Public API: CBZ.npcLife
     define(id, { actor, life })
     resolve(id, overrides?)
     apply(actor, id, overrides?, remember?)
     releaseProfile(actor)
     spawnCity(id, placement, overrides?)
     claimCity(id, placement, predicate?, overrides?)
     attach(actor, parent, anchor)
     detach(actor, opts?)
     release(actor, opts?)
     destroyCity(actor)
     definePopulation(id, { root, entries })
     removePopulation(id)
     populateAircraftCabins()
     work(actor, seed, dt)  rest(actor)

   Attachments retain a WORLD position on actor.pos for combat/interaction,
   while the actual character group stays parented in plane-local space. That
   makes passengers ordinary hittable actors which follow a taxiing/flying
   aircraft, not baked meshes painted into its model.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const THREE = window.THREE;

  const profiles = Object.create(null);
  const attached = [];
  const assignedCabins = [];
  const populations = Object.create(null);
  const populationIds = [];
  let populationCursor = 0;
  let cabinScanT = 0;
  let cabinEventOff = null;

  function copy(src) {
    const out = {};
    if (!src) return out;
    for (const k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
    return out;
  }

  function merge(a, b) {
    const out = copy(a);
    if (b) for (const k in b) if (Object.prototype.hasOwnProperty.call(b, k)) out[k] = b[k];
    return out;
  }

  function define(id, def) {
    if (!id || !def) return null;
    profiles[id] = {
      id: id,
      actor: copy(def.actor),
      life: copy(def.life),
    };
    return profiles[id];
  }

  function resolve(id, overrides) {
    const p = profiles[id] || profiles.cityResident || { id: id || "cityResident", actor: {}, life: {} };
    return { id: p.id, actor: merge(p.actor, overrides), life: copy(p.life) };
  }

  // Actor fields changed by a temporary profile are restored exactly. This is
  // used by the ambient scene director and aircraft cabin claims, so drafting a
  // real pedestrian never permanently turns that person into a role costume.
  function apply(actor, id, overrides, remember) {
    if (!actor) return null;
    const p = resolve(id, overrides);
    if (remember && !actor._npcLifeRestore) actor._npcLifeRestore = Object.create(null);
    for (const k in p.actor) {
      if (remember && !Object.prototype.hasOwnProperty.call(actor._npcLifeRestore, k)) {
        actor._npcLifeRestore[k] = actor[k];
      }
      actor[k] = p.actor[k];
    }
    actor._npcProfile = p.id;
    actor._npcLife = merge(actor._npcLife, p.life);
    if (actor._npcLife.initialState && !actor.dead) {
      if (remember && !Object.prototype.hasOwnProperty.call(actor._npcLifeRestore, "state")) actor._npcLifeRestore.state = actor.state;
      actor.state = actor._npcLife.initialState;
    }
    if (CBZ.syncActorWeapon && (p.actor.armed != null || p.actor.weapon != null)) CBZ.syncActorWeapon(actor);
    return actor;
  }

  function releaseProfile(actor) {
    if (!actor) return;
    const old = actor._npcLifeRestore;
    if (old) for (const k in old) actor[k] = old[k];
    actor._npcLifeRestore = null;
    actor._npcProfile = null;
    actor._npcLife = null;
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(actor);
  }

  function cityRoot() {
    return (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene || null;
  }

  function registerCity(actor, parent) {
    if (!actor || !actor.group) return null;
    parent = parent || cityRoot();
    if (parent && actor.group.parent !== parent) parent.add(actor.group);
    const list = CBZ.cityPeds || (CBZ.cityPeds = []);
    if (list.indexOf(actor) < 0) list.push(actor);
    return actor;
  }

  function spawnCity(id, placement, overrides) {
    placement = placement || {};
    if (!CBZ.cityMakePed) return null;
    const p = resolve(id, overrides);
    const rng = placement.rng || Math.random;
    if (placement._preResetRoll) p.actor._preResetRoll = true;
    const x = placement.x == null ? 0 : placement.x;
    const z = placement.z == null ? 0 : placement.z;
    let actor = null;
    // (placement.soon, an empty object the asker keeps: he is made a piece at a time, null till he is there; peds.js cityPedSoon)
    try { actor = placement.soon && CBZ.cityPedSoon ? CBZ.cityPedSoon(placement.soon, rng, function (roll, stage) { return CBZ.cityMakePed(x, z, roll, Object.assign({}, p.actor, stage)); }) : CBZ.cityMakePed(x, z, rng, p.actor); }
    catch (_) { return null; }
    if (!actor) return null;
    if (placement._preResetRoll) return actor;
    // A caller that had to grow the roster (rather than temporarily claim an
    // existing citizen) can later tear down exactly that owned fallback.  Do
    // not infer ownership from `_npcProfile`: claimed citizens have profiles
    // too, and must be returned to their prior lives instead of despawned.
    actor._npcLifeSpawned = true;
    actor._npcProfile = p.id;
    actor._npcLife = copy(p.life);
    // A fresh passenger needs a street parent to return to. Registering
    // under the vehicle here made attach() save the cabin as its own exit
    // parent, so the vehicle transformed every world-space step twice.
    const seated = placement.anchor || placement.attached;
    registerCity(actor, seated ? cityRoot() : placement.parent);
    if (seated) {
      attach(actor, placement.parent, placement.anchor || placement);
    } else if (placement.yaw != null && actor.group) actor.group.rotation.y = placement.yaw;
    return actor;
  }

  // is he where he is for a reason (city/millionaires.js asks this too, before it makes somebody rich)
  function placed(actor) {
    return !!(actor.organization || actor.milRank || actor._post || actor._part || actor._occupySrc || actor._occupyGarrison ||
      actor._venueStaff || actor._regionLife || actor._protUnit || actor._local || actor.vagrant || actor.bounty > 0 ||
      actor._hitMark || actor._campaignTarget || actor._contractId ||        // (somebody is looking for him, as the man he is)
      actor.frontierMayor != null);        // (who rules a town: one was put at the wheel of a passing car, painted as its driver and given his name)
  }
  function draftableCity(actor) {
    if (!actor || !actor.group || actor.dead || actor.isPlayer || actor.vendor || actor.gang) return false;
    const band = actor.band || (actor.char && actor.char.band);
    if (actor.child || (band && band !== "adult") || (CBZ.isProtectedActor && CBZ.isProtectedActor(actor))) return false;
    // WHO IS SOMEWHERE FOR A REASON STAYS THERE. Anybody ninety metres off would do, the first on
    // the roster: a rifleman of Fort Brandt and a beggar of Juniper, taken out of their places
    // four kilometres apart, rode past the coach stop in one car, and when they got out the one
    // shot at the other with his rifle. A soldier, an officer, a man of the state, whoever has a
    // post, an errand or a part of his own, a hunter out in his woods, somebody with no roof: no.
    if (placed(actor)) return false;
    return !!(actor.kind === "civilian" && !actor.controlled && !actor.companion && !actor.recruited &&
      !actor.staffPost &&                                   // (somebody on a post stays on it: a passing car took the clerk for its driver)
      !actor._crowd && !actor._parked && !actor._npcAttached && !actor._scene && !actor.inCar &&
      !(actor.ko > 0) && !actor.rage && !actor.surrender && !actor.reportState && !actor.approach &&
      !actor.isFamily && !actor.protectGang && !actor.hostage && !actor.kidnapped &&
      // NOBODY IS TAKEN OFF THE PAVEMENT IN FRONT OF HIM (core/sight.js): past ninety metres everybody was fair game
      !(CBZ.unseen && actor.pos && (CBZ.sightCanSee(actor.pos.x, (actor.pos.y || 0) + 1, actor.pos.z, 1) ||      // (in the picture: no wall is asked, there are others)
        !CBZ.unseen({ x: actor.pos.x, y: actor.pos.y || 0, z: actor.pos.z, r: 0.6, h: 1.8 }))));
  }

  function claimCity(id, placement, predicate, overrides) {
    const list = CBZ.cityPeds || [];
    for (let i = 0; i < list.length; i++) {
      const actor = list[i];
      if (!draftableCity(actor) || (predicate && !predicate(actor))) continue;
      apply(actor, id, overrides, true);
      if (placement && (placement.anchor || placement.attached)) attach(actor, placement.parent, placement.anchor || placement);
      else if (placement) {
        if (actor.group.parent !== (placement.parent || cityRoot())) (placement.parent || cityRoot()).add(actor.group);
        actor.group.position.set(placement.x || 0, placement.y || 0, placement.z || 0);
        actor.pos = actor.group.position;
        if (placement.yaw != null) actor.group.rotation.y = placement.yaw;
      }
      return actor;
    }
    return null;
  }

  // WHO HANGS ON WHAT: the bodies by what they are hung on (a cabin, a deck). city/carseats.js asks it who sits in a car, so that
  // nobody who seats somebody has to tell it
  function unride(actor) {
    const on = actor && actor._rideOn, L = on && on._riders, k = L ? L.indexOf(actor) : -1;
    if (k >= 0) { L.splice(k, 1); if (!L.length) on._riders = null; } if (on) actor._rideOn = null;
  }
  function ride(actor, parent) { unride(actor); if (parent._riders) parent._riders.push(actor); else parent._riders = [actor]; actor._rideOn = parent; }
  const ridersOf = function (parent) { return parent._riders || null; };
  // (he is there now: his body hangs on it, and the morgue has not had him)
  const rides = function (a, parent) { return !!(a._npcAttached && a._npcAttached.parent === parent && a.group && a.group.parent === parent && !a.culled && !a.collected); };
  function removeAttached(actor) {
    const i = attached.indexOf(actor);
    if (i >= 0) attached.splice(i, 1);
    unride(actor);
  }

  function worldPose(group) {
    if (!group) return null;
    if (group.updateWorldMatrix) group.updateWorldMatrix(true, false);
    else if (group.updateMatrixWorld) group.updateMatrixWorld(true);
    const THREE = window.THREE;
    if (!THREE) return null;
    const p = new THREE.Vector3();
    const q = THREE.Quaternion ? new THREE.Quaternion() : null;
    const s = new THREE.Vector3(1, 1, 1);
    if (group.matrixWorld && group.matrixWorld.decompose && q) group.matrixWorld.decompose(p, q, s);
    else if (group.getWorldPosition) group.getWorldPosition(p);
    else p.copy(group.position);
    return { p: p, q: q, s: s };
  }

  function attach(actor, parent, anchor) {
    if (!actor || !actor.group || !parent) return false;
    anchor = anchor || {};
    // Some scripted riders use a placement directly. A real body can
    // still be in this chair during extraction or after its owner dies.
    // Reject a second attachment before disturbing either pose.
    if (typeof anchor.carSeat === "string") {
      for (const rider of ridersOf(parent) || []) if (rider !== actor && rides(rider, parent) && rider._npcAttached.anchor?.carSeat === anchor.carSeat) return false;
    }
    if (actor._npcAttached) detach(actor, { parent: cityRoot() });
    const group = actor.group;
    /* A SEAT CAN BE SMALLER THAN THE BODY. The rig is stylised (its head is a
       quarter of its height), so a 1:1 adult folded into a real car cabin
       puts his crown through the headliner — the owner's "you see the NPC
       driver outside the car". An anchor may carry `fit(ch) -> scale` (car
       seats: vehicles.js CBZ.carSeatPlacement, which answers through the ONE
       seated-fit solve CBZ.carSeatFit for THIS body) or a fixed `scale`. The
       scale is re-asserted every sync and handed back on detach, so nobody
       walks away from a car shrunk. Anchors with neither (aircraft rows,
       benches) are untouched. */
    let seatScale = 0;
    if (typeof anchor.fit === "function" && actor.char) {
      try { seatScale = +anchor.fit(actor.char) || 0; } catch (_) { seatScale = 0; }
    } else if (anchor.scale > 0) seatScale = anchor.scale;
    actor._npcAttached = {
      parent: parent,
      anchor: copy(anchor),
      oldParent: group.parent || cityRoot(),
      oldState: actor.state,
      oldParked: actor._parked,
      oldVisible: group.visible,
      seatScale: seatScale,
      carPose: !!anchor.carSeat,
    };
    if (seatScale && group.scale) group.scale.setScalar(seatScale);
    parent.add(group);
    group.position.set(anchor.x || 0, anchor.y || 0, anchor.z || 0);
    if (group.rotation && group.rotation.set) group.rotation.set(anchor.pitch || 0, anchor.yaw || 0, anchor.roll || 0);
    else if (group.rotation) group.rotation.y = anchor.yaw || 0;
    actor.pos = THREE ? new THREE.Vector3() : { x: 0, y: 0, z: 0 };
    actor.state = anchor.state || "sit";
    actor.speed = 0; actor.pause = Math.max(actor.pause || 0, 1);
    actor._parked = false;
    // The street render-LOD (peds.js) hides rigs beyond ~95m, and cabin
    // drafts deliberately claim FAR bodies (safeCabinDraft rejects anyone
    // the player could watch vanish) — so a claimed actor usually arrives
    // here with group.visible=false, and the peds tick used to skip
    // _npcAttached actors before its visibility recompute. That produced
    // live, hittable, talking but INVISIBLE passengers (r128 raycasts
    // ignore visible=false). An anchor is an authored, meant-to-be-seen
    // placement: force the rig visible. peds.js re-applies distance LOD
    // to attached rigs every frame after this.
    // ...but NOT when the caller deliberately staged this body hidden. The
    // unconditional force is right for a cabin draft (it claims FAR bodies the
    // street LOD had already hidden, and an authored seat is meant to be seen)
    // and wrong for a stadium spectator six metres from the camera, where the
    // pop-in is the thing the owner asked us to remove. `_spawnHidden` is
    // peds.js's own "do not reveal yet" latch; honouring it here means a venue
    // no longer has to re-arm it after every attach.
    group.visible = !actor._spawnHidden;
    if (actor.char) {
      actor.char.sitting = anchor.pose !== "stand";
      actor.char.handsUp = false;
      // seat geometry → the V2 chair sit (character.js). Only anchors that
      // DECLARE cushion/floor data (aircraft seat records) get the real
      // solve; undeclared anchors (car interiors) keep the legacy pose.
      // (group-LOCAL units: the seat solve runs inside the scaled group, so a
      // fitted body's clearances are divided back out by its scale)
      const k = seatScale || 1;
      actor.char.seatRef = (anchor.cushionH != null || anchor.floorBelow != null)
        ? { cushion: (anchor.cushionH != null ? anchor.cushionH : 0.45) / k, floorBelow: (anchor.floorBelow || 0) / k,
            kind: anchor.seatKind || null, carSeat: !!anchor.carSeat }
        : null;
    }
    // The door beat has finished, or the car arrived already occupied.
    // A distant rig can otherwise miss its first several animation ticks.
    // Resolve the pose before its first matrix update, even if initially hidden.
    if (actor._npcAttached.carPose && actor.char && !actor.dead) {
      actor._seatHold = true;
      actor._nlAnimBank = 0;
      actor._poseHeld = false;
      actor.char.seatBlend = actor.char.postureSink = null;
      actor._npcAttached.carRef = actor.char.seatRef;
      CBZ.animChar?.(actor.char, 0, 0);
    }
    actor._seatSlumped = false;   // fresh claim: the one-shot death slump re-arms
    if (attached.indexOf(actor) < 0) attached.push(actor);
    ride(actor, parent);
    syncAttached(actor, 0, undefined, actor._npcAttached.carPose);
    return true;
  }

  /* OUT OF THE SEAT, THE WAY HE FACED. Copied as it was, a turn past a quarter comes out as (-pi, y, -pi): whoever then only set
     rotation.y stood with his back to the man he spoke to (a senator before the President's desk). Alive and near enough
     upright he keeps his heading and nothing else; a body, or somebody thrown out of a car on its roof, lies as he lay. */
  function stand(actor, q) {
    const up = 1 - 2 * (q.x * q.x + q.z * q.z);
    if (actor.dead || up < 0.5) { actor.group.quaternion.copy(q); return; }
    actor.group.rotation.set(0, Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)), 0);
  }

  function detach(actor, opts) {
    if (!actor || !actor.group || !actor._npcAttached) return false;
    opts = opts || {};
    const rec = actor._npcAttached;
    const pose = worldPose(actor.group);
    const parent = opts.parent || rec.oldParent || cityRoot();
    if (parent) parent.add(actor.group);
    if (pose) {
      actor.group.position.copy(pose.p);
      if (pose.q && actor.group.quaternion && actor.group.quaternion.copy) stand(actor, pose.q);
      if (pose.s && actor.group.scale && actor.group.scale.copy) actor.group.scale.copy(pose.s);
    }
    // a seat fit is the SEAT's, not the person's: he stands up his own size
    // (1, not the pre-attach scale: a door beat hands the body over already
    // shrunk to the fit, and a rig's own size lives on its model, never its group)
    if (rec.seatScale && actor.group.scale) actor.group.scale.setScalar(1);
    actor.pos = actor.group.position;
    actor._npcAttached = null;
    actor._parked = !!rec.oldParked;
    // (the dead are seen whatever he was before he sat down: a claimed man had been culled far off, a thief hid as he took the wheel)
    actor.group.visible = rec.oldVisible !== false || !!actor.dead;
    actor._seatDown = null; actor._seatJolt = 0;
    if (actor.char) { actor.char.sitting = false; actor.char.seatRef = null; }
    if (!actor.dead) {
      actor.state = opts.state || rec.oldState || "walk";
      actor.pause = Math.max(actor.pause || 0, 0.4);
      if (actor.target && actor.target.set) actor.target.set(actor.pos.x, 0, actor.pos.z);
    }
    removeAttached(actor);
    return true;
  }

  function release(actor, opts) {
    opts = opts || {};
    if (!actor) return;
    if (actor._npcAttached) detach(actor, opts);
    if (opts.restore !== false) releaseProfile(actor);
  }

  // Permanently remove an actor created by a modular placement.  This mirrors
  // clearCityPeds' cleanup contract but operates on one known-owned body, so a
  // short-lived taxi fare / destroyed aircraft cabin cannot slowly grow the
  // global roster.  Callers must never use this for a claimed citizen.
  function destroyCity(actor, opts) {
    if (!actor) return false;
    // A CORPSE BELONGS TO THE WORLD (the same rule as occupy.js
    // cityUnpostNpc): a fare, a passenger or a scene extra that was killed is
    // let go where he lies, never deleted with his role. Only a city teardown
    // (resetCity / a population redefined) passes force.
    if (actor.dead && !actor.collected && !(opts && opts.force)) {
      if (actor._npcAttached) detach(actor, { parent: cityRoot() });
      removeAttached(actor);
      return false;
    }
    // (on his feet and in view: he walks off first. In a seat he goes with what he sits in)
    if (!actor._npcAttached && !(opts && opts.force) && CBZ.leave && CBZ.leave.later && CBZ.leave.later(actor, function (a) { destroyCity(a); })) return true;
    removeAttached(actor);
    actor._npcAttached = null;
    if (actor._unit && CBZ.cityHomeRelease) {
      try { CBZ.cityHomeRelease(actor); } catch (_) {}
    }
    actor._unit = null; actor._digs = null; actor._home = null; actor._household = null;
    if (actor.group && actor.group.parent) actor.group.parent.remove(actor.group);
    if (actor.group && actor.group.traverse) actor.group.traverse(function (o) {
      if (o.isSprite) return;
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) {
        try { o.geometry.dispose(); } catch (_) {}
      }
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          // `_cbzClothKey` = city/clothes.js painted cloth. The SHARED atlas
          // material is `_shared` and already skipped, but the per-rig ISO CLONE
          // deliberately is not — and a clone is a legal door into the one
          // CanvasTexture every wearer of that outfit key samples. Skip both, by
          // name, at every teardown: the clone is per-rig and about to be
          // garbage anyway, so refusing to dispose it costs nothing.
          if (m && !m._shared && !m._cbzClothKey && m.dispose) { try { m.dispose(); } catch (_) {} }
        }
      }
    });
    const list = CBZ.cityPeds;
    if (list) {
      const i = list.indexOf(actor);
      if (i >= 0) list.splice(i, 1);
    }
    // asleep or a far record (city/peds.js): off the sleepers too, or a wake
    // would put this disposed rig back on the roster
    if (CBZ.cityDormDrop) CBZ.cityDormDrop(actor);
    actor._npcLifeDestroyed = true;
    actor.culled = true;
    return true;
  }

  // Persistent authored casts. A population is data (profile + placement +
  // optional setup), not bespoke spawn code. Its actors are ordinary city
  // peds, filled incrementally and recreated after a city reset. Re-defining a
  // key replaces the old owned cast, which makes landmass rebuilds idempotent.
  function removePopulation(id) {
    const pop = populations[id];
    if (!pop) return false;
    for (let i = 0; i < pop.actors.length; i++) {
      const a = pop.actors[i];
      if (a && CBZ.cityPeds && (a._dormant || CBZ.cityPeds.indexOf(a) >= 0)) destroyCity(a, { force: true });
    }
    delete populations[id];
    const k = populationIds.indexOf(id);
    if (k >= 0) populationIds.splice(k, 1);
    return true;
  }

  function definePopulation(id, def) {
    if (!id || !def || !def.root) return null;
    removePopulation(id);
    const entries = Array.isArray(def.entries) ? def.entries.slice() : [];
    const pop = populations[id] = {
      id: id, root: def.root, entries: entries, actors: new Array(entries.length), notes: [], cursor: 0,
      office: typeof id === "string" && id.indexOf("interior:office:") === 0,
    };
    populationIds.push(id);
    // The initial airport, dock and office casts are registered BEFORE
    // spawnCityPeds clears the roster. Keep their original seed consumption
    // without building rigs only to dismantle them in the next load step.
    // Venues streamed after the reset still get their first workers now.
    const initial = CBZ.city && CBZ.city.buildingArena && !CBZ.frontier &&
      (pop.office || id === "airport-authored" || id === "marina-authored");
    if (initial || !pop.office || officeLive(pop, cityRoot()))
      fillPopulation(pop, Math.min(2, entries.length), initial);
    if (initial) pop.cursor = 0;
    return pop;
  }

  const POP_NEAR_M = 320;
  let officeOrigin;
  function officeLive(pop, liveRoot) {
    if (!liveRoot || (CBZ.net && CBZ.net.noSim && CBZ.net.noSim())) return false;
    // A reset leaves a desk parented to its old building. Check the whole
    // parent chain. Its anchors are local points, not world coordinates.
    let root = pop.root;
    while (root && root !== liveRoot) root = root.parent;
    if (!root) return false;
    const P = CBZ.player && CBZ.player.pos;
    if (!P || CBZ.CONFIG.POP_NEAR_LAZY === false) return true;
    if (!officeOrigin) officeOrigin = new THREE.Vector3();
    pop.root.getWorldPosition(officeOrigin);
    const dx = officeOrigin.x - P.x, dz = officeOrigin.z - P.z;
    const near = CBZ.isMobileDevice ? POP_NEAR_M : 480;
    return dx * dx + dz * dz <= near * near;
  }
  function fillPopulation(pop, budget, rollOnly) {
    if (!pop || !pop.root || !pop.root.parent || !budget) return 0;
    const roster = CBZ.cityPeds || [];
    let made = 0, scanned = 0, n = pop.entries.length;
    while (n && made < budget && scanned < n) {
      const i = pop.cursor++ % n; scanned++;
      const old = pop.actors[i];
      // (a body the phone population budget put to sleep, city/peds.js, is
      // still this slot's: refilling it grew the roster without end)
      if (old && (old._dormant || roster.indexOf(old) >= 0)) continue;
      const e = pop.entries[i] || {};
      // DO NOT CAST A TOWN KILOMETRES AWAY. A population defined for a distant
      // desert town, snow resort, or airport lounge waits until the player is
      // within POP_NEAR_M (320 m mobile / 480 m desktop — well past the 210 m
      // ped draw radius so towns are always populated long before you see them,
      // without bloating CBZ.cityPeds or spiking downtown frames).
      if (CBZ.CONFIG.POP_NEAR_LAZY !== false && e.placement && e.placement.x != null && e.placement.z != null) {
        const P = CBZ.player && CBZ.player.pos;
        const nearM = CBZ.isMobileDevice ? POP_NEAR_M : 480;
        if (P) { const dx = e.placement.x - P.x, dz = e.placement.z - P.z; if (dx * dx + dz * dz > nearM * nearM) continue; }
      }
      pop.actors[i] = null;
      const placement = merge(e.placement, { parent: (e.placement && e.placement.parent) || pop.root });
      if (rollOnly) placement._preResetRoll = true;
      else placement.soon = pop.notes[i] || (pop.notes[i] = {});
      const a = spawnCity(e.profile || "cityResident", placement, e.overrides);
      // (he is made in pieces: this slot is asked again next step)
      if (!a && placement.soon && placement.soon.J) { pop.cursor--; _popScanT = 0; return 1; }
      if (!a) continue;
      if (rollOnly) { made++; continue; }
      a._npcPopulation = pop.id;
      a._npcPopulationSlot = i;
      pop.actors[i] = a;
      if (typeof e.configure === "function") { try { e.configure(a, i); } catch (_) {} }
      made++;
    }
    return made;
  }

  function tickPopulations() {
    if (!populationIds.length || CBZ.city?.buildingArena || CBZ.citySpawnDraining || !CBZ.player || !CBZ.player.pos) return;
    const liveRoot = cityRoot();
    // At most 1 fresh rig build per tick so authored populations never cause 30 ms spikes
    let budget = 1, checked = 0;
    while (budget > 0 && checked < populationIds.length) {
      if (populationCursor >= populationIds.length) populationCursor = 0;
      const pop = populations[populationIds[populationCursor++]]; checked++;
      if (!pop || !pop.root.parent || (pop.office ? !officeLive(pop, liveRoot) : pop.root !== liveRoot)) continue;
      budget -= fillPopulation(pop, 1);
    }
  }

  // which way he goes over: along the blow (x, z in the world), held by what is beside his seat
  function slumpOf(actor, rec, x, z, head, was) {
    const inCar = !!(rec.anchor && (rec.anchor.seatKind === "car" || rec.anchor.kind === "car"));
    const o = { driver: inCar && !(actor._occSeat && actor._occSeat.slot !== "driver") };
    // the door beside this seat: the seat's own side of the car (+x = the
    // body's left, the car's left too: both face +z); a middle seat has none
    const ax = rec.anchor && +rec.anchor.x;
    if (ax && Math.abs(ax) > 0.2) o.door = ax > 0 ? 1 : -1;
    if (x || z) {
      const v = new THREE.Vector3(x || 0, 0, z || 0);
      if (actor.group.getWorldQuaternion) v.applyQuaternion(actor.group.getWorldQuaternion(new THREE.Quaternion()).invert());
      v.y = 0;
      const l = Math.hypot(v.x, v.z) || 1;
      o.push = { x: v.x / l, z: v.z / l };
      o.head = !!head;
    } else if (was) { o.push = was.o.push; o.head = was.o.head; }      // (he bled out as he hung there)
    return { seed: was ? was.seed : Math.random() * 9 + 1, o };
  }
  // the third of a second it takes him to go over: where he ends is set anew each step and he is drawn on the way to it
  function sinking(actor, dt) {
    const ch = actor.char, S = actor._seatDown; if (!ch || !S || !ch._ease || !CBZ.rigEaseStep || !CBZ.charSeatSlump) return;
    CBZ.charSeatSlump(ch, S.seed, S.o);
    CBZ.rigEaseStep(ch, actor.group, dt || 0);
  }
  // a round into a man held in a seat: he is thrown along it against the belt and comes back (grapple.js hit)
  function jolt(actor, a, dt) {
    const k = actor._seatJolt, y = a.yaw || 0, pw = actor.group.parent && actor.group.parent.matrixWorld.elements;
    actor._seatJolt = Math.max(0, k - dt * 3.2);
    const h = (pw ? Math.atan2(pw[8], pw[10]) : 0) + y, s = Math.sin(h), c = Math.cos(h), x = actor._seatJX || 0, z = actor._seatJZ || 0, w = 0.16 * k * k;
    actor.group.rotation.set((a.pitch || 0) + (x * s + z * c) * w, y, (a.roll || 0) - (x * c - z * s) * w);
  }

  function syncAttached(actor, dt, idx, posed) {
    // asleep under the phone population budget (city/peds.js): the rig is off
    // its seat and actor.pos must stay the world point it was put down at
    if (actor && actor._dormant) return;
    const rec = actor && actor._npcAttached;
    if (!rec || !actor.group) return;
    if (actor.dead || !rec.parent || !rec.parent.parent) {
      // DEAD IN THE SEAT (CHAR_SEATED_HITTABLE): a shot passenger's corpse
      // SLUMPS where it sat instead of detaching to the city root — the old
      // detach re-homed a standing-frozen rig at the seat's world point and
      // orphaned it from a taxiing/flying plane. The rig stays parented, the
      // world-pos mirror keeps tracking for loot/medic/map consumers, and the
      // one-shot slump reuses the deathPose idiom (peds.js skips the ragdoll
      // for these — no new physics). A cabin whose PARENT vanished still
      // detaches (plane despawned), and the flag restores the old behaviour.
      const keepSeated = actor.dead && rec.parent && rec.parent.parent &&
        rec.anchor && rec.anchor.pose !== "stand" &&
        (!CBZ.CONFIG || CBZ.CONFIG.CHAR_SEATED_HITTABLE !== false);
      if (!keepSeated) {
        detach(actor, { parent: cityRoot(), state: actor.dead ? "dead" : "walk" });
        if (!actor.dead) releaseProfile(actor);
        return;
      }
      // the corpse-cull sweep (peds.js deadT > 75) already pulled the rig out
      // of the plane — stop tracking it; a parentless matrixWorld would feed
      // plane-LOCAL numbers into the world-pos mirror.
      if (actor.culled || !actor.group.parent) { actor._npcAttached = null; removeAttached(actor); return; }
      if (actor.group.updateMatrixWorld) actor.group.updateMatrixWorld(true);
      if (actor.group.getWorldPosition) actor.group.getWorldPosition(actor.pos);
      actor.speed = 0;
      // PUT IN SOMEWHERE DEAD (a boot, a dumpster: actor._seatHold, char.lying) he goes where his anchor goes, and curls up on the way
      if (actor._seatHold && actor.char && actor.char.lying && rec.anchor) {
        const a = rec.anchor; actor.group.position.set(a.x || 0, a.y || 0, a.z || 0); actor.group.rotation.set(a.pitch || 0, a.yaw || 0, a.roll || 0);
        if ((actor._lieT = (actor._lieT || 0) + (dt || 0)) < 1.5 && CBZ.animChar && actor.group.visible) CBZ.animChar(actor.char, 0, dt || 0);
        return;
      }
      if (actor.char && !actor._seatSlumped && !actor.char.lying) {        // (in a boot he lies: he stays as he lay)
        actor._seatSlumped = true;
        // the shove of the killing round, in the seated body's own frame, and
        // whether that body was at a wheel: the slump goes where it was pushed
        // (only one seat of a car has a wheel in front of it)
        const dp = actor._deathPush, was = actor._seatDown;
        const S = actor._seatDown = slumpOf(actor, rec, dp && dp.x, dp && dp.z, dp && dp.head, was);
        if (CBZ.rigEase) { try { CBZ.rigEase(actor.char, actor.group); } catch (_) {} }      // he goes over, he is not put there
        const lies = CBZ.charSeatSlump ? CBZ.charSeatSlump(actor.char, S.seed, S.o) : null;
        if (lies && lies.wheel && actor._occCar && CBZ.carHornLean) CBZ.carHornLean(actor._occCar, actor);
      }
      sinking(actor, dt);
      return;
    }
    /* ---- THE SEAT IS RE-ASSERTED, NOT SET ONCE ---------------------------
       attach() writes the anchor's position/rotation exactly once, and this
       tick then re-asserted `speed`, `state` and `char.sitting` every frame
       but never the TRANSFORM. That was the bug behind "plane passengers sit
       sideways": an attached actor is still a full member of CBZ.cityPeds, and
       41 files iterate that list and write `group.rotation.y` with no
       `_npcAttached` guard (peds.js is the only one that guards). Those writes
       are WORLD-space bearings — atan2(target.x - ped.pos.x, ...) — landing on
       a group parented to the aircraft, so the body settled at
       (worldBearing - planeHeading) and ended up aimed at a lot across the map,
       rotated by the parked heading. The seat's yaw was right; nothing
       defended it.

       Defending it HERE rather than in the airliner fixes every host at once —
       cars, taxis, and any future moving seat — which is why it is one write
       in the shared file instead of a hold loop per venue. It is also cheap:
       three scalar assignments per attached actor per frame, before the matrix
       update that was already happening.

       A live prop arc (propuse's walk→perch→swing) owns the transform while it
       runs, so it is skipped; `_seatHold === false` lets a caller opt out.
       The arc test is CBZ.propArcActive — the `_propArc` field this line
       originally checked is set by NOTHING in the repo (propuse tracks
       `_propArcT` timestamps), so the documented escape hatch never opened;
       feature-detected, with the old field kept as the fallback. */
    const a = rec.anchor;
    if (a && actor._seatHold !== false &&
        !(CBZ.propArcActive ? CBZ.propArcActive(actor) : actor._propArc)) {
      actor.group.position.set(a.x || 0, a.y || 0, a.z || 0);
      if (rec.seatScale && actor.group.scale.x !== rec.seatScale) actor.group.scale.setScalar(rec.seatScale);
      if (actor.group.rotation && actor.group.rotation.set) {
        actor.group.rotation.set(a.pitch || 0, a.yaw || 0, a.roll || 0);
        if (actor._seatJolt > 0) jolt(actor, a, dt || 0);
      } else if (actor.group.rotation) actor.group.rotation.y = a.yaw || 0;
    }
    const P = CBZ.player && CBZ.player.pos, cam = CBZ.camera && CBZ.camera.position;
    const refPos = cam || P;
    // where the seat is in the WORLD. (A car's seats hang on a group inside the car: its `position` is 0, 0, so whoever had been
    // hidden on the way was measured from the middle of the map, never moved with his car again and was never seen again: a guest
    // of state arrived on an empty back seat, and stood in his own town all the while.)
    const pw = rec.parent && rec.parent.matrixWorld && rec.parent.matrixWorld.elements;
    const ox = pw ? pw[12] : actor.pos.x, oz = pw ? pw[14] : actor.pos.z;
    const distRef2 = refPos ? (ox - refPos.x) * (ox - refPos.x) + (oz - refPos.z) * (oz - refPos.z) : 0;
    const farFromEye = distRef2 > 20 * 20;
    const vis = actor.group.visible !== false;
    if (!vis) {
      const nearP = P && (ox - P.x) * (ox - P.x) + (oz - P.z) * (oz - P.z) < 160 * 160;
      const nearC = cam && (ox - cam.x) * (ox - cam.x) + (oz - cam.z) * (oz - cam.z) < 160 * 160;
      if (!nearP && !nearC) { actor.speed = 0; actor.state = rec.anchor.state || "sit"; return; }
    }
    const pe = (farFromEye || !vis) && rec.parent && rec.parent.matrixWorld && rec.parent.matrixWorld.elements;
    if (pe) {
      // Zero child-rig traversal for hidden or distant (> 20 m) attached actors
      const lx = actor.group.position.x, ly = actor.group.position.y, lz = actor.group.position.z;
      actor.pos.set(
        pe[0] * lx + pe[4] * ly + pe[8] * lz + pe[12],
        pe[1] * lx + pe[5] * ly + pe[9] * lz + pe[13],
        pe[2] * lx + pe[6] * ly + pe[10] * lz + pe[14]
      );
    } else {
      if (actor.group.updateMatrixWorld) actor.group.updateMatrixWorld(true);
      if (actor.group.getWorldPosition) actor.group.getWorldPosition(actor.pos);
      else {
        const p = worldPose(actor.group);
        if (p) actor.pos.copy(p.p);
      }
    }
    actor.speed = rec.anchor.walkSpeed || 0;
    actor.state = rec.anchor.state || "sit";
    if (actor.char) {
      actor.char.sitting = rec.anchor.pose !== "stand";
      if (rec.carPose && actor._seatHold !== false && actor.char.seatRef !== rec.carRef) {
        actor.char.seatRef = rec.carRef;
        actor._poseHeld = false;
      }
      // OUT COLD, OR SHOT AND PAST HOLDING HIMSELF UP: he sinks in his seat as the dead do, and sits up again if he comes round
      if (rec.carPose && actor.ko > 0 && vis && CBZ.charSeatSlump && !(actor.tasedT > 0)) {
        if (!actor._seatDown) {
          const S = actor._seatDown = slumpOf(actor, rec, actor._seatJX, actor._seatJZ, false, null);
          if (CBZ.rigEase) { try { CBZ.rigEase(actor.char, actor.group); } catch (_) {} }
          CBZ.charSeatSlump(actor.char, S.seed, S.o);
        }
        sinking(actor, dt);
      } else if (!posed && CBZ.animChar && vis) {
        if (actor._seatDown) { actor._seatDown = null; if (CBZ.rigEase) { try { CBZ.rigEase(actor.char, actor.group); } catch (_) {} } }
        if (farFromEye) {
          actor._nlAnimBank = (actor._nlAnimBank || 0) + (dt || 0);
          if (((_nlFrame + (idx || 0)) % 3) === 0) {
            CBZ.animChar(actor.char, actor.speed, actor._nlAnimBank);
            actor._nlAnimBank = 0;
          }
        } else {
          const adt = (dt || 0) + (actor._nlAnimBank || 0);
          actor._nlAnimBank = 0;
          CBZ.animChar(actor.char, actor.speed, adt);
        }
      }
    }
  }

  function cabinList() {
    const reg = CBZ.aircraftPassengerCabins;
    if (!reg) return [];
    if (Array.isArray(reg)) return reg;
    if (Array.isArray(reg.cabins)) return reg.cabins;
    if (typeof reg.list === "function") { try { return reg.list() || []; } catch (_) { return []; } }
    return [];
  }

  function cabinGroup(c) {
    return c && (c.group || c.aircraft || (c.rec && c.rec.group) || (c.record && c.record.group));
  }

  function cabinSeats(c) {
    if (!c) return [];
    return c.passengerSeats || c.passengerAnchors || c.occupiedSeats || c.passengers || c.seats || c.anchors || [];
  }

  function cabinUsable(c) {
    return !!(c && c.state !== "destroyed" && c.active !== false && cabinGroup(c));
  }

  function cabinEntry(c) {
    for (let i = 0; i < assignedCabins.length; i++) if (assignedCabins[i].source === c) return assignedCabins[i];
    const e = { source: c, group: cabinGroup(c), occupants: [], nextSeat: 0 };
    assignedCabins.push(e);
    return e;
  }

  function normalizeSeat(raw, i) {
    raw = raw || {};
    const p = raw.position || raw.local || raw;
    return {
      x: p.x || 0,
      y: p.y == null ? (raw.floorTop == null ? 0 : raw.floorTop) : p.y,
      z: p.z || 0,
      yaw: raw.yaw == null ? (raw.heading == null ? Math.PI / 2 : raw.heading) : raw.yaw,
      pitch: raw.pitch || 0,
      roll: raw.roll || 0,
      pose: raw.pose || "sit",
      state: raw.state || "sit",
      role: raw.role || (i < 2 && raw.cockpit ? "pilot" : "passenger"),
      // seat geometry for the V2 chair sit (entities/character.js): cushion
      // height above the cabin floor + how far the anchor sits above that
      // floor. Only seats that declare these get the real feet-on-the-floor
      // solve; anchors without them keep the legacy pose untouched.
      cushionH: raw.cushionH != null ? raw.cushionH : null,
      floorBelow: raw.floorBelow != null ? raw.floorBelow : null,
      source: raw,
    };
  }

  function safeCabinDraft(p) {
    const P = CBZ.player;
    if (!P || !P.pos) return true;          // initial build: nobody can see the roster yet
    const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d2 = dx * dx + dz * dz;
    if (d2 < 90 * 90) return false;         // never make a nearby street body disappear
    // Inside the broader band, also reject anything in the camera's forward
    // cone. Far/behind bodies are safe to recast; otherwise build a fresh real
    // actor through the same city factory instead of visibly teleporting one.
    if (d2 < 170 * 170) {
      const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
      const d = Math.sqrt(d2) || 1;
      const dot = (dx / d) * -Math.sin(yaw) + (dz / d) * -Math.cos(yaw);
      if (dot >= 0.25) return false;
    }
    return true;
  }

  function fillCabinOne(e) {
    const seats = cabinSeats(e.source);
    if (!cabinUsable(e.source) || !e.group || !e.group.parent) return false;
    // A player or another system may already own a seat. Advance over it;
    // never replace its occupant or construct a second body at the anchor.
    while (e.nextSeat < seats.length && seats[e.nextSeat] && seats[e.nextSeat].occupant) e.nextSeat++;
    if (e.nextSeat >= seats.length) return false;
    const seat = normalizeSeat(seats[e.nextSeat], e.nextSeat);
    const profile = seat.role === "pilot" ? "aircraftPilot" : "aircraftPassenger";
    // Reassign a normal existing pedestrian first. A tiny fresh fallback keeps
    // authored cabins complete when low quality reduces the street roster.
    // EXCEPT flight crew: the captain's uniform (jobFit wardrobe + cap slot)
    // only exists on a rig BUILT with job "pilot" — drafting a street tourist
    // would seat civvies on the flight deck, so pilots always spawn fresh.
    // Reserve one regular passenger seat for a plainclothes marshal. Only
    // cast a fresh actor here, never change a borrowed resident's identity.
    const marshal = e.source.rec?._line && !e.marshal && seat.source?.kind === "aircraft-seat" && CBZ.airMarshalPlain;
    let actor = seat.role === "pilot" || marshal ? null : claimCity(profile, { parent: e.group, anchor: seat }, function (p) {
      return safeCabinDraft(p) && (p.archetype === "tourist" || p.job === "traveller" || p.job === "between jobs" || p.archetype === "resident");
    });
    let spawned = false;
    if (!actor) {
      actor = spawnCity(profile, { parent: e.group, anchor: seat, rng: Math.random });
      spawned = !!actor;
    }
    if (!actor) return false;
    if (marshal) e.marshal = CBZ.airMarshalPlain(actor);
    actor._aircraftCabin = e;
    actor._aircraftCabinSpawned = spawned;
    actor._aircraftSeat = e.nextSeat;
    if (seat.source) seat.source.occupant = actor;
    e.occupants.push(actor);
    e.nextSeat++;
    return true;
  }

  // somebody has walked aboard by himself (city/island_airport.js cityEmplane): he goes where this cabin goes
  function cabinTake(c, a) {
    if (!c || !a) return; const e = cabinEntry(c); if (e.occupants.indexOf(a) >= 0) return;
    a._aircraftCabin = e; a._aircraftCabinSpawned = true; a._aircraftSeat = -1; e.occupants.push(a);
  }

  function pruneCabins(live) {
    for (let i = assignedCabins.length - 1; i >= 0; i--) {
      const e = assignedCabins[i];
      if (live.indexOf(e.source) >= 0 && cabinUsable(e.source) && e.group && e.group.parent) continue;
      for (let j = 0; j < e.occupants.length; j++) {
        const a = e.occupants[j];
        if (a) {
          const seats = cabinSeats(e.source);
          for (let k = 0; k < seats.length; k++) if (seats[k] && seats[k].occupant === a) seats[k].occupant = null;
          const spawned = !!a._aircraftCabinSpawned;
          a._aircraftCabin = null; a._aircraftSeat = -1; a._aircraftCabinSpawned = false;
          // A DEAD body is never destroyed here: the shoot-down spill
          // (island_airport.js cityDamageCivilAircraft) just detached and
          // killed these occupants so they ragdoll out of the hull — deleting
          // them the same tick would undo the owner-visible bodies. The
          // ordinary corpse sweep (peds.js deadT) reaps them later.
          if (spawned && !a.dead) destroyCity(a);
          else release(a);
        }
      }
      assignedCabins.splice(i, 1);
    }
  }

  // Incremental: at most one character claim/rig build per tick (and skip far
  // aircraft > 240 m away while driving) to prevent 95 ms airport crew spikes.
  function populateAircraftCabins() {
    const live = cabinList();
    pruneCabins(live);
    if (!live.length || CBZ.citySpawnDraining || (CBZ.frameWorkMs || 0) > 15) return 0;
    const cam = CBZ.camera && CBZ.camera.position;
    const P = CBZ.player;
    if (P && P._aircraft && P.pos && P.pos.y > 40) return 0;
    // Give the booked flight first call on the one-actor budget. Previously
    // several nearby parked planes could delay its crew by half a minute.
    const booked = CBZ.airlineTicket?.line?.rec;
    const first = booked ? live.findIndex(c => c.rec === booked) : -1;
    let made = 0;
    for (let j = first < 0 ? 0 : -1; j < live.length && made < 1; j++) {
      if (j === first) continue;
      const i = j < 0 ? first : j;
      if (!cabinUsable(live[i])) continue;
      if (cam) {
        const grp = cabinGroup(live[i]);
        if (grp && grp.position) {
          const dx = grp.position.x - cam.x, dz = grp.position.z - cam.z;
          if (dx * dx + dz * dz > 240 * 240) continue;
        }
      }
      const e = cabinEntry(live[i]);
      if (fillCabinOne(e)) made++;
    }
    return made;
  }

  function resetCity() {
    for (let i = 0; i < assignedCabins.length; i++) {
      const e = assignedCabins[i];
      const seats = cabinSeats(e.source);
      for (let j = 0; j < seats.length; j++) if (seats[j]) seats[j].occupant = null;
      // resetCity normally runs immediately before clearCityPeds, but it is
      // also a public lifecycle boundary. Tear down only cabin-owned fallback
      // bodies now; claimed citizens are restored/detached. This keeps a direct
      // reset from leaking actors and keeps clearCityPeds from double-disposing
      // them because destroyCity removes each from the roster first.
      for (let j = 0; j < e.occupants.length; j++) {
        const a = e.occupants[j];
        if (!a) continue;
        const spawned = !!a._aircraftCabinSpawned;
        a._aircraftCabin = null; a._aircraftSeat = -1; a._aircraftCabinSpawned = false;
        if (spawned) destroyCity(a, { force: true });
        else release(a);
      }
    }
    for (let i = attached.length - 1; i >= 0; i--) {
      const a = attached[i];
      if (a) { a._npcAttached = null; a._aircraftCabin = null; unride(a); }
    }
    attached.length = 0;
    assignedCabins.length = 0;
    // Authored population definitions survive a mode reset, their owned bodies
    // do not. The normal updater refills these same slots incrementally into the
    // still-live city root after clearCityPeds completes.
    for (let i = 0; i < populationIds.length; i++) {
      const pop = populations[populationIds[i]];
      if (!pop) continue;
      for (let j = 0; j < pop.actors.length; j++) {
        const a = pop.actors[j];
        if (a && CBZ.cityPeds && (a._dormant || CBZ.cityPeds.indexOf(a) >= 0)) destroyCity(a, { force: true });
        pop.actors[j] = null;
      }
      pop.cursor = 0;
    }
  }

  // Canonical reusable casting profiles. They intentionally contain no scene
  // scripting: directors assign targets/actions, while profiles only define a
  // consistent identity, equipment and baseline temperament.
  define("cityResident", { actor: { kind: "civilian", archetype: "resident" }, life: { initialState: "walk" } });
  define("terminalTraveller", { actor: { kind: "civilian", archetype: "tourist", job: "traveller", aggr: 0.08, armed: false, weapon: null }, life: { initialState: "walk", venue: "airport" } });
  // archetype/job NULL, deliberately. "fan" and "spectator" are ACTIVITIES,
  // not roles — level.js now classes both as NO_ROLE, and the person in that
  // seat is a cashier or a mechanic who came to a fight tonight. Leaving
  // these null hands them to cityDealRole so they arrive with a real trade
  // instead of being repaired afterwards by the retag sweep.
  define("venueSpectator", { actor: { kind: "civilian", archetype: null, job: null, aggr: 0.12, armed: false, weapon: null }, life: { initialState: "sit", stationary: true, venue: true } });
  define("venueWorker", { actor: { kind: "worker", archetype: "laborer", job: "venue worker", aggr: 0.16, armed: false, weapon: null }, life: { initialState: "walk", workPost: true, venue: true } });
  define("cabPassenger", { actor: { kind: "civilian", archetype: "resident", job: "passenger", aggr: 0.08, armed: false, weapon: null }, life: { initialState: "sit", stationary: true, ride: "cab" } });
  define("aircraftPassenger", { actor: { kind: "civilian", archetype: "tourist", job: "traveller", aggr: 0.08, armed: false, weapon: null }, life: { initialState: "sit", stationary: true } });
  define("aircraftPilot", { actor: { kind: "worker", archetype: "worker", job: "pilot", aggr: 0.16, armed: false, weapon: null }, life: { initialState: "sit", stationary: true } });
  define("groundCrew", { actor: { kind: "worker", archetype: "laborer", job: "ground crew", aggr: 0.15, armed: false }, life: { initialState: "walk", workPost: true } });
  define("militarySoldier", { actor: { kind: "civilian", archetype: "soldier", job: "soldier", aggr: 0.45, armed: true, weapon: "AK-47", hp: 140 }, life: { initialState: "walk", patrol: true } });
  define("militaryDrill", { actor: { kind: "civilian", archetype: "soldier", job: "soldier", aggr: 0.35, armed: true, weapon: "AK-47", hp: 140 }, life: { initialState: "idle", stationary: true, drill: true } });
  define("homelessScare", { actor: { kind: "civilian", archetype: "vagrant", job: "panhandling", vagrant: true, aggr: 0.8, armed: false }, life: { initialState: "idle", holdMin: 4, holdMax: 12 } });
  define("hostileAttacker", { actor: { kind: "civilian", archetype: "thug", job: "criminal", aggr: 0.9, armed: true, weapon: "Pistol", ammo: 30 }, life: { initialState: "walk", incident: "attack" } });
  define("terrorAttacker", { actor: { kind: "civilian", archetype: "thug", job: "terror attacker", aggr: 0.98, armed: true, weapon: "AK-47", ammo: 90 }, life: { initialState: "walk", incident: "terror" } });
  define("hitman", { actor: { kind: "civilian", archetype: "hitman", job: "contract killer", aggr: 0.94, armed: true, weapon: "Pistol", ammo: 45 }, life: { initialState: "walk", incident: "hit" } });
  define("jailInmate", { actor: { kind: "inmate", role: "inmate" }, life: { initialState: "idle", routine: true } });

  /* TIME ON HIS HANDS. What a man does with his body where he stands, in a yard with
     nothing else to do: knee bends, stretching (entities/poses.js), or boxing the air with
     the real blows (systems/verbs_strike.js). work() every frame he is at it, before
     animChar; rest() when he is not. The same man (seed) always does the same. */
  const WORKS = ["squats", "shadow", "stretch", "squats", "stretch"];
  const AIR = [["jab"], ["jab", "cross"], ["jab", "jab", "cross"], ["cross", "hook"], ["jab", "cross", "hook"], ["body", "hook"]];
  const _air = { kind: "jab", lunge: false, power: 0.45, aimErr: 0.05 };
  function work(a, seed, dt) {
    const ch = a && a.char;
    if (!ch) return;
    if (!a._work) {
      if (ch.pose) return;
      const h = Math.sin((seed + 1) * 12.9898) * 43758.5453;
      a._work = WORKS[Math.floor((h - Math.floor(h)) * WORKS.length)]; a._workN = 0; a._workC = seed % 97; a._workT = 0.8;
    }
    if (a._work !== "shadow") { ch.pose = a._work; return; }
    ch.fightStance = true;
    const V = CBZ.verbs, C = AIR[a._workC % AIR.length];
    if ((a._workT -= dt) > 0 || !V || !V.strike) return;
    _air.kind = C[a._workN];
    if (!V.strike(a, null, _air)) return;
    if (++a._workN < C.length) { a._workT = 0.3; return; }
    a._workN = 0; a._workC++;
    const p = Math.sin(a._workC * 7.77) * 0.5 + 0.5;
    a._workT = 0.8 + p * 1.5;
  }
  function rest(a) {
    const ch = a && a._work && a.char;
    if (!ch) return;
    if (a._work === "shadow") { ch.fightStance = false; if (CBZ.verbs && CBZ.verbs.cancelStrike) CBZ.verbs.cancelStrike(a); }
    else if (ch.pose === a._work) ch.pose = null;
    a._work = null;
  }

  const api = CBZ.npcLife = {
    work: work, rest: rest,
    profiles: profiles,
    define: define,
    resolve: resolve,
    apply: apply,
    releaseProfile: releaseProfile,
    registerCity: registerCity,
    spawnCity: spawnCity,
    claimCity: claimCity,
    draftableCity: draftableCity, placed: placed,
    attach: attach, ridersOf: ridersOf, rides: rides,
    detach: detach,
    release: release,
    destroyCity: destroyCity,
    definePopulation: definePopulation,
    removePopulation: removePopulation,
    syncAttached: syncAttached,
    populateAircraftCabins: populateAircraftCabins, cabinTake: cabinTake,
    resetCity: resetCity,
    stats: function () {
      let seats = 0;
      for (let i = 0; i < assignedCabins.length; i++) seats += assignedCabins[i].occupants.length;
      let populationActors = 0;
      for (let i = 0; i < populationIds.length; i++) {
        const pop = populations[populationIds[i]];
        if (pop) for (let j = 0; j < pop.actors.length; j++) if (pop.actors[j] && CBZ.cityPeds && CBZ.cityPeds.indexOf(pop.actors[j]) >= 0) populationActors++;
      }
      return { profiles: Object.keys(profiles).length, attached: attached.length, cabins: assignedCabins.length,
        aircraftOccupants: seats, populations: populationIds.length, populationActors: populationActors };
    },
  };

  let _nlFrame = 0, _popScanT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(33.8, function (dt) {
    // The Isles have no airliner cabins to fill, but a body sits in a car, a
    // boat or a chair there too, and it was never moved or posed with it
    const isles = CBZ.game && CBZ.game.mode === "archipelago";
    if (!CBZ.game || (CBZ.game.mode !== "city" && !isles)) return;
    _nlFrame++;
    if (isles) { for (let i = attached.length - 1; i >= 0; i--) syncAttached(attached[i], dt, i); return; }
    // The airport module parses later than this shared layer. Bind lazily and
    // retain polling as a recovery path for registries that existed before
    // the subscription was available.
    if (!cabinEventOff && typeof CBZ.onAircraftPassengerCabinState === "function") {
      try {
        const off = CBZ.onAircraftPassengerCabinState(function () { cabinScanT = 0; });
        cabinEventOff = typeof off === "function" ? off : true;
      } catch (_) { cabinEventOff = null; }
    }
    if (attached.length) {
      for (let i = attached.length - 1; i >= 0; i--) syncAttached(attached[i], dt, i);
    }
    cabinScanT -= dt;
    if (cabinScanT <= 0) {
      cabinScanT = 0.25;                 // incremental fill; no full-registry scan every frame
      populateAircraftCabins();
    }
    if (populationIds.length) {
      _popScanT -= dt;
      if (_popScanT <= 0) {
        _popScanT = 0.25;
        tickPopulations();
      }
    }
  });
})();
