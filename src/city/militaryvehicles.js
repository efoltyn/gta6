/* ============================================================
   city/militaryvehicles.js — STEAL THE HARDWARE: every tank, chopper, jet and
   truck on the bases is a LIVE, DRIVABLE machine, not a dead prop.

   WHY (owner's #1 law — no prop without a felt, in-world reason): the air-force
   base (Fort Brandt) and the airport (Halloran Field) are wall-to-wall military
   and civil aircraft + a motor pool of tanks. If you can SEE an M1 idling in the
   motor pool and a Raptor on the strip, the only honest thing the game can do is
   let you climb in and TAKE it. A parked tank you can only walk around is a lie —
   it tells you the base is a diorama. So every placed machine registers here as a
   boardable; walk up, the ONE context-interaction panel offers "Commandeer the
   tank / Steal the helicopter / Steal the aircraft", and pressing it does the
   real thing: the crime fires, the manhunt lights up, and you are FLYING or
   DRIVING it. The risk (a 3–4★ base full of soldiers) is the felt earn.

   This module is the bridge between the static island props (island_military.js,
   island_airport.js place the groups + tag them) and the two existing player-
   control systems:
     • AIR  (heli / plane) → playeraircraft.js makeCraft + enterAircraft, via the
       NEW CBZ.citySpawnFlyableFromProp — we hide the static prop and fly a real
       flyable stand-in (so it gets rotors, missiles, the chase cam, the keep
       loop). It's HOT: bail and it's impounded, exactly like the stolen Raptor.
     • GROUND (tank / armored truck / launcher) → an order-11.6 ground-locked
       drive sim in THIS file that mirrors the car controller but moves the
       actual parked hull: NPC War's unit (src/units/vehicles/<id>.js) on its
       own numbers, rig and animate. P.driving=true makes physics.js yield + the
       GTA chase-cam frame it for free; a turret tracks the mouse, and the
       hull's heaviest weapon fires through the city's ordnance (the tank shot,
       a burst, the map-targeted Patriot, the HIMARS ripple).

   ENGINE CONTRACT: headless-guarded; every cross-module global is feature-
   detected so a missing sibling degrades gracefully and nothing throws at load.
   ADDITIVE — it never touches the car or aircraft control paths except through
   their public entry points, and it GUARDS hard against two systems co-owning the
   player (you cannot board armor while driving/flying, or fly while in armor).
   Draw-call frugal: armor reuses the island prop's existing geometry (we just
   move/rotate it); no per-frame allocation in the sim. Plain IIFE, window.CBZ,
   THREE r128, no build step. Loads AFTER vehicles.js / playeraircraft.js /
   interactions.js (index.html), so their globals exist when we wire in.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  // ---- the boardable registry. Each record:
  //   { group, pos(=group.position), heading, kind, model:{name}, footW, footL,
  //     taken, hot }
  // island_military.js / island_airport.js push these (deferred, after we load).
  const props = [];
  CBZ.cityMilitaryVehicles = props;

  function registerVehicle(rec) {
    if (!rec || !rec.group) return rec || null;
    if (rec.pos == null) rec.pos = rec.group.position;        // pos IS the group's live position
    if (rec.heading == null) rec.heading = rec.group.rotation.y || 0;
    if (rec.taken == null) rec.taken = false;
    if (rec.hot == null) rec.hot = true;                      // every base machine is hot the moment you take it
    if (rec.footW == null) rec.footW = 3;
    if (rec.footL == null) rec.footL = 5;
    if (!rec.model) rec.model = { name: rec.kind === "tank" ? "Tank" : rec.kind === "heli" ? "Helicopter" : rec.kind === "plane" ? "Aircraft" : "Vehicle" };
    // a ref-less solid round the machine names it: the box is the AABB of a
    // yawed hull, not a wall, and blood (gore.js) must land on the hull
    if (rec.collider && !rec.collider.ref) rec.collider.veh = rec.group;
    if (rec.collider && rec.kind !== "plane" && rec.kind !== "heli") {
      rec._detachForHold = detachParkedCollider;
      rec._parkAfterHold = restoreParkedCollider;
    }
    props.push(rec);
    if (rec.kind === "plane" || rec.kind === "heli" && rec.unitId) CBZ.airMarshalBase?.(rec);
    if (CBZ.carLod && CBZ.carLod.watch) CBZ.carLod.watch(rec.group);
    return rec;
  }
  CBZ.cityRegisterMilitaryVehicle = registerVehicle;
  // a world taking its machines away (The Isles' motor pool leaving with its island)
  CBZ.cityUnregisterMilitaryVehicle = function (rec) { const i = props.indexOf(rec); if (i >= 0) props.splice(i, 1); return i >= 0; };

  // Distance to the outside of a vehicle's oriented footprint. Centre-distance
  // made the airport fleet impossible to board: an airliner is ~30m across and
  // its solid collider keeps the player far more than the old 5.5m centre radius
  // away. Measuring from the hull edge keeps small vehicles unchanged while an
  // airliner becomes interactable where a real door/fuselage would be.
  function footprintDistance(v, x, z) {
    const dx = x - v.pos.x, dz = z - v.pos.z;
    const a = v.heading || 0, ca = Math.cos(a), sa = Math.sin(a);
    const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
    const ox = Math.max(0, Math.abs(lx) - Math.max(0.5, v.footW || 3) * 0.5);
    const oz = Math.max(0, Math.abs(lz) - Math.max(0.5, v.footL || 5) * 0.5);
    return Math.hypot(ox, oz);
  }

  const _boardPoint = new THREE.Vector3();
  const _boardBox = new THREE.Box3();
  const _boardRay = new THREE.Raycaster();
  const _boardDir = new THREE.Vector3();

  // Aircraft are not rectangles. Their full-span footprint is useful as a
  // broad phase, but it can select empty air (or a neighboring gate plane).
  // Measure from the rendered airframe while its parked root is unchanged.
  function vehicleSurfaceDistance(v, x, z, y) {
    if (!v || !v.group) return Infinity;
    if (v.kind !== "plane" && v.kind !== "heli") return footprintDistance(v, x, z);
    const p = v.group.position, r = v.group.rotation;
    const stamp = [p.x, p.y, p.z, r.x, r.y, r.z].join("/");
    if (!v._boardBounds || v._boardBoundsStamp !== stamp) {
      v.group.updateWorldMatrix(true, true);
      _boardBox.setFromObject(v.group);
      v._boardBounds = v._boardBounds || new THREE.Box3();
      v._boardBounds.copy(_boardBox);
      v._boardBoundsStamp = stamp;
    }
    const py = y == null ? ((CBZ.player && CBZ.player.pos && CBZ.player.pos.y) || 0) + 0.9 : y;
    return v._boardBounds.distanceToPoint(_boardPoint.set(x, py, z));
  }
  CBZ.cityVehicleSurfaceDistance = vehicleSurfaceDistance;

  function vehicleRayMeshes(v) {
    if (v._boardRayMeshes) return v._boardRayMeshes;
    const a = [];
    v.group.traverse(function (o) { if (o && o.isMesh && o.geometry) a.push(o); });
    v._boardRayMeshes = a;
    return a;
  }

  // Keyboard/controller boarding follows the same visible mesh authority as
  // touch and bullets.  The aimed airframe wins before proximity fallbacks.
  function aimedVehicle(P, maxRay, maxSurface) {
    if (!P || !P.pos || !CBZ.camera || !CBZ.camera.getWorldDirection) return null;
    _boardRay.set(CBZ.camera.position, CBZ.camera.getWorldDirection(_boardDir).normalize());
    _boardRay.near = 0; _boardRay.far = maxRay == null ? 24 : maxRay;
    let best = null, bd = _boardRay.far;
    for (let i = 0; i < props.length; i++) {
      const v = props[i];
      if (!v || v.destroyed || !v.group || !v.group.parent || v.group.visible === false || !inWorld(v)) continue;
      if (vehicleSurfaceDistance(v, P.pos.x, P.pos.z, P.pos.y + 0.9) > (maxSurface == null ? 10.5 : maxSurface)) continue;
      _boardRay.far = bd;
      const hits = _boardRay.intersectObjects(vehicleRayMeshes(v), false);
      for (let h = 0; h < hits.length; h++) {
        const q = hits[h];
        if (!q.object || q.object.visible === false || q.distance >= bd) continue;
        bd = q.distance; best = v; break;
      }
    }
    return best;
  }
  CBZ.cityAimedMilitaryVehicle = function () { return aimedVehicle(CBZ.player, 24, 10.5); };

  // nearest NON-taken boardable within maxd (mirrors CBZ.cityNearestCar)
  function nearestVehicle(x, z, maxd, y) {
    let best = null, bd = (maxd == null ? 5.5 : maxd);
    for (let i = 0; i < props.length; i++) {
      const v = props[i];
      if (!v || v.taken || v.destroyed || !v.group || !v.group.parent || !inWorld(v)) continue;
      // The interaction scanner asks this at 12 Hz for every prop in the
      // world; the surface distance below builds a Box3 (and a stamp string)
      // per aircraft. Nothing whose CENTRE is more than its own half-span
      // past the cutoff can have a surface inside it — one squared subtract.
      const cx = x - v.pos.x, cz = z - v.pos.z;
      const halfSpan = (v.kind === "plane" || v.kind === "heli") ? 45 : Math.max(v.footW || 3, v.footL || 5);
      if (cx * cx + cz * cz > (bd + halfSpan) * (bd + halfSpan)) continue;
      const d = vehicleSurfaceDistance(v, x, z, y);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  CBZ.cityNearestMilitaryVehicle = nearestVehicle;

  function nearestCivilAircraft(x, z, maxd, y) {
    let best = null, bd = maxd == null ? 10 : maxd;
    for (let i = 0; i < props.length; i++) {
      const v = props[i];
      if (!v || !v.civilian || v.kind !== "plane" || v.taken || !v.group || !v.group.parent) continue;
      const d = vehicleSurfaceDistance(v, x, z, y);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }

  // ---- small feature-detected helpers (match the storage.js voice) ----------
  function campaignActive() {
    try { return !!(CBZ.cityCampaignActive && CBZ.cityCampaignActive()); } catch (e) { return false; }
  }
  function campaignNotify(from, body) {
    if (!CBZ.campaignUI || typeof CBZ.campaignUI.notify !== "function") return;
    try { CBZ.campaignUI.notify("personal", from || "Vehicle", body); } catch (e) {}
  }
  function note(m, s) {
    if (campaignActive()) { campaignNotify("Vehicle", m); return; }
    if (CBZ.city && CBZ.city.note) { try { CBZ.city.note(m, s); } catch (e) {} }
  }
  function big(m) {
    if (campaignActive()) { campaignNotify("Dispatch", m); return; }
    if (CBZ.city && CBZ.city.big) { try { CBZ.city.big(m); } catch (e) {} }
  }
  function sfx(n) { if (CBZ.sfx) { try { CBZ.sfx(n); } catch (e) {} } }
  /* ---- THE SURFACE UNDER A TRACK ------------------------------------------
     OWNER: "even a tank can drive into the back."

     One line of that is a modelling problem and the rest is this function. A
     ramp is not a trigger volume and driving into a hold is not a cutscene:
     the tank climbs because the ground query it already makes returns a higher
     number when there is steel under the tracks. CBZ.mpGroundAt is EXACTLY the
     query the player's feet make (systems/physics.js groundAt calls it on the
     line after its static-platform loop), so a tank and a body now agree about
     what the floor is — on a cargo ramp, on a boat deck, on a lift, on
     anything any future rig declares. Feature-detected and flag-gated at the
     source; absent or off, this is the old one-liner exactly.

     `fromY` is the hull's CURRENT height, and passing it matters: mpGroundAt
     gates support at fromY + STEP_UP the same way the static loop does, so a
     tank cannot levitate onto a deck it was never touching — it has to come at
     the ramp from the bottom, like a tank. */
  function floorY(x, z, fromY) {
    let b = 0;
    if (CBZ.floorAt) { try { b = +CBZ.floorAt(x, z) || 0; } catch (e) { b = 0; } }
    if (CBZ.mpGroundAt) {
      try {
        const t = CBZ.mpGroundAt(x, z, fromY != null ? fromY : b, b);
        if (t > b && isFinite(t)) b = t;
      } catch (e) {}
    }
    return b;
  }
  function clampToCity(pos, r) {
    if (g.mode !== "city") return;                 // an island machine stays on its island by its own ground
    const A = CBZ.city && CBZ.city.arena;
    if (A && A.clampToCity) { try { A.clampToCity(pos, r); } catch (e) {} }
  }
  function wrapA(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function vehName(rec) { return (rec && rec.model && rec.model.name) || (rec && rec.name) || "Vehicle"; }
  /* EVERY VEHICLE WORLD (config.js CBZ.VEHICLE_MODES): Gang City's base and
     airport machines, and the ones another world parks (The Isles' army
     trucks, island_civic.js), each in its own world: a record tagged `_world`
     belongs to that mode only, an untagged one is Gang City's. */
  function vehicleWorld() { return CBZ.vehicleModeOn ? !!CBZ.vehicleModeOn(g.mode) : g.mode === "city"; }
  function activeCtx() { return vehicleWorld() && g.state === "playing"; }
  function inWorld(v) { return v._world ? v._world === g.mode : g.mode === "city"; }
  function aircraftFlying() { const P = CBZ.player; return !!(P && P._aircraft); }

  // ---- PARKED-COLLIDER BOOKKEEPING -----------------------------------------
  // Every island prop registers a solid world collider so the parked machine
  // blocks movement. When the machine is STOLEN the collider must leave with
  // it: the old code left it behind, so an invisible solid block haunted the
  // empty slot forever — and a commandeered hull was shoved out of its OWN
  // parked wall by cityCollideVehicle every frame. Detach/restore use the exact
  // same rec fields as playeraircraft.js (_colliderDetached/_colliderHeight/
  // _colliderY0Offset) so whichever module runs first wins and the other
  // no-ops — the two systems share one protocol on the same record.
  function detachParkedCollider(rec) {
    const col = rec && rec.collider;
    if (!col || rec._colliderDetached) return;
    if (rec._colliderHeight == null && col.y0 != null && col.y1 != null) {
      rec._colliderHeight = col.y1 - col.y0;
      rec._colliderY0Offset = col.y0 - (rec.pos.y || 0);
    }
    // (out of the grid in place, systems/physics.js: a splice + markCollidersDirty
    // cost the next query a rebuild of every box in the city)
    if (CBZ.colliderRemove) CBZ.colliderRemove(col);
    else {
      const i = CBZ.colliders ? CBZ.colliders.indexOf(col) : -1;
      if (i >= 0) CBZ.colliders.splice(i, 1);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    rec._colliderDetached = true;
  }
  // re-park the solid wherever the hull now rests (abandoned armor stays a
  // real obstacle, not a ghost you walk through). Oriented footprint → AABB.
  function restoreParkedCollider(rec) {
    const col = rec && rec.collider;
    if (!col || !rec.group) return;
    // A hull STRAPPED INSIDE A HOLD must not re-park a world-space AABB: the
    // box would be computed for wherever the carrier happened to be standing
    // and would then haunt that patch of apron for the rest of the run while
    // the tank itself flew away. The same lie the airliner cabin's static deck
    // tells — and the reason vehicle_hold.js re-asserts poses instead.
    if (rec._heldBy) return;
    const a = rec.group.rotation.y || 0;
    const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
    const hw = Math.max(0.5, rec.colliderW || rec.footW || 3) * 0.5;
    const hl = Math.max(0.5, rec.colliderL || rec.footL || 5) * 0.5;
    const ex = ca * hw + sa * hl, ez = sa * hw + ca * hl;
    col.minX = rec.pos.x - ex; col.maxX = rec.pos.x + ex;
    col.minZ = rec.pos.z - ez; col.maxZ = rec.pos.z + ez;
    if (rec._colliderHeight != null) {
      col.y0 = (rec.pos.y || 0) + (rec._colliderY0Offset || 0);
      col.y1 = col.y0 + rec._colliderHeight;
    }
    col._city = true;   // base hardware is a city-world object; never solid in the prison space
    // filed in place when it comes back; a box still in the array had its
    // bounds moved under the grid, and only that takes the rebuild
    if (CBZ.colliders && CBZ.colliders.indexOf(col) < 0 && CBZ.colliderAdd) CBZ.colliderAdd(col);
    else {
      if (CBZ.colliders && CBZ.colliders.indexOf(col) < 0) CBZ.colliders.push(col);
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    rec._colliderDetached = false;
  }

  // AI dispatch uses the exact same ownership/collider protocol as theft.  A
  // parked machine becomes unavailable to the player while a named soldier is
  // in its seat, and returning it to the authored pad restores both the solid
  // footprint and the ordinary boarding verb.  Aircraft.js owns the flight;
  // this module remains the single authority for the parked registry.
  CBZ.cityClaimMilitaryVehicle = function (rec, pilot, boarding) {
    if (!rec || rec.taken || rec._aiActive || !rec.group || !rec.group.parent || !pilot || pilot.dead) return false;
    rec.taken = true; rec._aiActive = true; rec._aiPilot = pilot;
    rec._aiHome = {
      x: rec.pos.x, y: rec.pos.y || 0, z: rec.pos.z,
      heading: rec.group.rotation.y || rec.heading || 0,
    };
    if (!boarding) detachParkedCollider(rec);
    return true;
  };
  CBZ.cityDepartMilitaryVehicle = function (rec) {
    if (rec?._aiActive && rec.taken) detachParkedCollider(rec);
  };
  CBZ.cityReleaseMilitaryVehicle = function (rec, destroyed) {
    if (!rec) return;
    rec._aiActive = false; rec._aiPilot = null;
    if (destroyed) {
      // A shot-down airframe remains spent; it never silently respawns on a pad.
      rec.taken = true;
      return;
    }
    const h = rec._aiHome;
    if (h && rec.group) {
      rec.pos.set(h.x, h.y, h.z);
      rec.group.position.copy(rec.pos);
      rec.group.rotation.set(0, h.heading, 0);
      rec.heading = h.heading;
    }
    rec.taken = false;
    restoreParkedCollider(rec);
  };

  // ============================================================
  //  BOARD VERB — self-registered into the ONE interaction registry (no
  //  interact.js edit). A source feeds the nearest non-taken machine when you're
  //  on foot (driving:false), a describe() names it, and the option commandeers
  //  it. WHY here, not interact.js: the registry is global + additive — new
  //  verbs register instead of bolting a keydown on, so they never collide.
  // ============================================================
  function wireInteraction() {
    if (!CBZ.interactions || !CBZ.interactions.registerSource) return false;
    if (wireInteraction._done) return true;
    const I = CBZ.interactions;
    I.registerSource({
      id: "src-milveh", thumb: "armed", rides: true, near: 3.6, kind: "milvehicle", layers: ["milvehicle"], prio: 3, driving: false,
      find: function (px, pz, ctx, push) {
        const py = ctx && ctx.pos && ctx.pos.y != null ? ctx.pos.y + 0.9 : null;
        const v = CBZ.cityNearestMilitaryVehicle && CBZ.cityNearestMilitaryVehicle(px, pz, 5.5, py);
        if (v && v.kind !== "tank") push(v, vehicleSurfaceDistance(v, px, pz, py));
      },
    });
    if (I.describe) {
      I.describe("milvehicle", function (v) {
        const civil = !!v.civilian;
        const airliner = v.flightKind === "airliner";
        return {
          label: civil
            ? "" + (airliner ? "Airliner" : "Private Jet")
            : "" + (v.model ? v.model.name : (v.name || "Vehicle")),
          note: (civil ? (airliner ? "Hijack this commercial flight" : "Steal this aircraft")
            : v.kind === "tank" ? "Commandeer the tank"
            : v.kind === "patriot" ? "Take the missile launcher"
            : v.kind === "mlrs" ? "Commandeer the rocket launcher"
            : v.kind === "heli" ? "Steal the helicopter"
            : v.kind === "plane" ? "Steal the aircraft"
            : "Steal the vehicle") + " · expect heat",
        };
      });
    }
    if (I.register) {
      I.register("milvehicle", {
        id: "milveh-take", slot: "e", ride: true, bad: true, campaignSafe: true,
        // (rolling or in the air nobody climbs up to it; and aboard one that has a flight to make, one talks to the pilot: city/hijack.js)
        canShow: function (v) { return v.kind !== "tank" && !v._underway && !v._line; },
        label: function (v) {
          return v.civilian ? (v.flightKind === "airliner" ? "Hijack" : "Steal")
            : (v.kind === "tank" || v.kind === "patriot" || v.kind === "mlrs") ? "Commandeer"
            : "Steal";
        },
        onSelect: function (v) { boardVehicle(v); },
      });
    }
    wireInteraction._done = true;
    return true;
  }

  // Campaign CSS deliberately keeps the legacy interaction card hidden. A
  // one-time gate update can still establish that a flight is ready, but must
  // read like an in-world message rather than a keyboard tutorial.
  let campaignAircraftTipShown = false;
  if (CBZ.onUpdate) CBZ.onUpdate(14.65, function () {
    if (campaignAircraftTipShown || !campaignActive() || !activeCtx()) return;
    const P = CBZ.player;
    if (!P || !P.pos || P.dead || P.driving || P._aircraft) return;
    const rec = nearestCivilAircraft(P.pos.x, P.pos.z, 10, P.pos.y + 0.9);
    if (!rec) return;
    campaignAircraftTipShown = true;
    const airliner = rec.flightKind === "airliner";
    campaignNotify("GHOSTLINE", (airliner ? "The gate airliner" : "The private jet") + " is fueled and ready at the gate.");
  });

  // ============================================================
  //  COMMANDEER — the shared theft entry. Guards the two-owner rule HARD, fires
  //  the crime + manhunt exactly like storage.js stealBaseJet, then dispatches
  //  to AIR (flyable stand-in) or GROUND (armor drive sim).
  // ============================================================
  // A tank is boarded from the track steps under the turret, or over the
  // driver's glacis. The deck at the rear and the gun are not entrances.
  // Both the use key and physical contact go through the same lock.
  function parkedTank(v) {
    return v?.kind === "tank" && !v._navalMission && !v._landingBusy && !v.taken && !v._aiActive && !v.destroyed && !(v.fuse > 0) &&
      v.group?.parent && v.group.visible !== false && inWorld(v);
  }
  function tankContact(kick, only) {
    const P = CBZ.player;
    if (!P?.pos || !activeCtx() || P.dead || P.driving || P._aircraft || P._vehicle || armor ||
        CBZ.cuffedPlayer?.on() || CBZ.aircraftDoorArc?.active || !CBZ.doorContact) return false;
    const p = P.pos;
    for (let i = 0; i < props.length; ++i) {
      const v = props[i];
      if ((only && v !== only) || !parkedTank(v)) continue;
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z;
      if (dx*dx+dz*dz > 49 || Math.abs(p.y-v.pos.y) > 1.1) continue;
      const a = v.heading || 0, c = Math.cos(a), s = Math.sin(a);
      const u = dx*c-dz*s, w = dx*s+dz*c, hw = v.footW*.5, hl = v.footL*.5;
      let x, z;
      if (Math.abs(w) <= 2 && Math.abs(u) >= hw-.1) {
        const side = (u < 0 ? -hw : hw) - u;
        x = p.x + c*side; z = p.z - s*side;
      } else if (Math.abs(u) < 1.1 && w >= hl-.1) {
        x = p.x + s*(hl-w); z = p.z + c*(hl-w);
      } else continue;
      const d = Math.hypot(x-p.x,z-p.z);
      if (d < .05 || d > 1.5 || CBZ.rayColliders?.(p.x,p.y+1,p.z,(x-p.x)/d,0,(z-p.z)/d,d,null,{skip:v.collider})) continue;
      const unlocked = v._hatchOpen || v._heldBy || (v.owned && !v.hot) || v.issuedTo?.();
      return CBZ.doorContact(v,x,z,kick,!!unlocked,4,()=>{
        // During the swing the army may have dispatched this exact hull.
        if (!parkedTank(v) || !props.includes(v) || Math.hypot(v.pos.x-p.x,v.pos.z-p.z)>6) return;
        if (boardVehicle(v, true)) v._hatchOpen = true;
      },gives=>{
        // The first blows draw a search to the sound. A theft is only
        // reported with an offender once they actually take the controls.
        if (!gives) CBZ.fortAlert?.(x,z,{level:.65});
      });
    }
    return false;
  }
  CBZ.tankHatchTry = kick => tankContact(kick);
  function boardVehicle(rec, hatch) {
    if (rec?._navalMission || rec?._landingBusy) return false;
    if (rec?.kind === "tank" && !hatch && g.mode === "city") return tankContact(false, rec);
    if (rec && rec._line) return false; // scheduled flights go through their real cabin and cockpit
    if (!rec) return false;
    if (rec.destroyed || rec.fuse > 0) { note(rec.kind === "heli" || rec.kind === "plane" ? "The airframe is wrecked." : "Nobody drives that again.", 1.5); return false; }
    if (rec.taken) {
      note(rec._aiActive ? "A crew is already moving this aircraft." : "That seat is occupied.", 1.5);
      return false;
    }
    if (!activeCtx()) return false;
    const P = CBZ.player; if (!P || P.dead) return false;
    if (P.driving || P._vehicle) { note("Get out of your vehicle first.", 1.4); return false; }
    if (aircraftFlying()) { note("Already airborne.", 1.4); return false; }
    if (armor) { return false; }                    // already commanding a ground machine

    const name = vehName(rec);
    const air = rec.kind === "heli" || rec.kind === "plane";
    // Captured BEFORE dispatch, because driveArmor unstraps it: taking the
    // controls of a machine already lashed inside your own hold is unloading
    // your cargo, not a second grand theft, and it must not re-fire the crime.
    const wasFreight = !!rec._heldBy;

    // dispatch FIRST — only commit the theft/heat if a controller actually took it
    let took = false;
    if (air) {
      if (CBZ.citySpawnFlyableFromProp) {
        // ELEVATOR-GRAMMAR BOARDING (aircraft_doors.js): the door visibly
        // opens, the player walks IN through the opening, the door closes,
        // and only THEN does the flight controller take over. The arc runs
        // the same citySpawnFlyableFromProp at its end; if that spawn fails
        // (or the arc is cancelled — death/mode flip), the theft reverts.
        // boardVehicle's public return semantics are unchanged: true =
        // boarding committed. Flag off / module missing → the old instant
        // teleport path below.
        const doors = CBZ.aircraftDoorArc;
        if (doors && !doors.active) {
          took = doors.boardProp(rec,
            function handover() {
              let c = null;
              try { c = CBZ.citySpawnFlyableFromProp(rec); } catch (e) { c = null; }
              return !!c;
            },
            function onFail() {
              // arc cancelled or the engine wouldn't start — hand the airframe
              // back (untake + re-solidify the parked hull)
              rec.taken = false;
              restoreParkedCollider(rec);
              note("It won't start, try again.", 1.6);
            });
        } else if (doors && doors.active) {
          return false;                       // one boarding at a time
        }
        if (!took) { try { took = !!CBZ.citySpawnFlyableFromProp(rec); } catch (e) { took = false; } }
      }
    } else {
      took = driveArmor(rec);
    }
    if (!took) { note("It won't start, try again.", 1.6); return false; }

    rec.taken = true;
    // the parked solid leaves with the machine (idempotent — the air path may
    // have already detached it inside citySpawnFlyableFromProp).
    detachParkedCollider(rec);
    if (wasFreight || (rec.kind === "tank" && rec._hatchOpen)) return true;                    // unloading, not stealing
    // YOUR OWN ARMY'S TRUCK: a soldier of The Isles' army takes the motor
    // pool's Humvee as issue (island_civic.js tags it `issuedTo`); anybody
    // else is stealing it, like any machine
    if (rec.issuedTo && rec.issuedTo()) return true;
    // one you bought and paid for is yours to take (it was four stars and "owner not aboard" every time)
    if (rec.owned && !rec.hot) return true;
    if (air) CBZ.airMarshalAlert?.(rec.pos);
    // THEFT + HEAT (mirror storage.js stealBaseJet): grand theft of military
    // hardware is instant, loud, and pins a hard manhunt. Ground = 3★, air = 4★.
    if (CBZ.cityCrime) { try { CBZ.cityCrime(120, { type: rec.civilian ? "aircraft-hijacking" : "grand-theft-military", x: rec.pos.x, z: rec.pos.z, instant: true }); } catch (e) {} }
    if (CBZ.cityForceStars) { try { CBZ.cityForceStars(rec.kind === "heli" || rec.kind === "plane" ? 4 : 3); } catch (e) {} }
    if (rec.kind !== "tank") big(rec.civilian ? "Tower reports a " + name + " departing with no clearance, owner not aboard." : "Base alert: a " + name + " just rolled off the reservation. Units scrambling.");
    // No abstract bell for the theft flag. The visible base response, wanted
    // escalation and dispatch message carry the event without a sound following
    // the stolen aircraft into the sky.
    return true;
  }
  CBZ.cityBoardMilitaryVehicle = boardVehicle;

  // ============================================================
  //  GROUND DRIVE SIM (order 11.6) — a ground-locked controller that mirrors the
  //  car sim (vehicles.js order-11) but moves the ACTUAL parked hull. We do NOT
  //  use P._vehicle (vehicles.js owns that singleton + its order-11 loop);
  //  instead a module `armor` flag owns this craft, and P.driving=true makes
  //  physics.js yield + the GTA chase-cam frame it. The hull is the NPC War
  //  unit Fort Brandt parked (src/units/vehicles/<id>.js, built by
  //  island_military.js unitBuild): its numbers drive it, its rig moves with
  //  it, its own animate(veh, dt, ctx) runs every frame (tracks, wheels on
  //  the real ground, suspension, the crew at their posts), and its weapons
  //  fire through the city's ordnance with the rig's own muzzles and effects.
  // ============================================================
  let armor = null;          // the ground craft currently under player control, or null
  let launcherBoard = null;  // belongs to one visit to this seat, never to the GPS route
  let _restoreChar = false;  // did we hide the player rig on board?

  // the battle-shaped hull record island_military.js built with the unit
  function unitOf(rec) { const ud = rec && rec.group && rec.group.userData; return (ud && ud.unitVeh) || null; }
  function rigOf(rec) { const veh = unitOf(rec); return (veh && veh.rig) || null; }
  /* THE MACHINE'S OWN NUMBERS (def.stats: top speed and reverse in m/s,
     acceleration m/s^2, hull turn rad/s), as NPC War drives it. A record with
     no unit behind it (whatever registers later without one) drives like a
     medium truck. */
  function armorTuning(rec) {
    const veh = unitOf(rec), S = (veh && veh.def && veh.def.stats) || {};
    const top = S.speed || 20, accel = S.accel || 2.5;
    return {
      accel: accel,
      top: top,
      rev: S.reverse || Math.max(3, top * 0.3),
      brake: Math.max(4, accel * 3),               // service brakes outpull the engine
      turn: S.turn || 0.8,
      // on wheels it goes round a circle and stands still when it stands still
      wheels: veh && veh.def && veh.def.drive === "wheeled" ? { base: S.wheelbase || 3.5, lock: S.maxSteer || 0.36, grip: (S.grip || 0.6) * 9.81 } : null,
      drag: 0.5,                                   // rolling resistance, coasting
    };
  }

  /* WHICH GUN THE SEAT WORKS. The unit's weapons list, in the city's terms:
     a SAM is the map-targeted Patriot, indirect rockets the HIMARS ripple, the
     main gun the tank shot, an autocannon or a machine gun a burst. The
     heaviest the hull carries is the one you get. */
  const RANK = { sam: 0, rockets: 1, cannon: 2, autocannon: 3, mg: 4 };
  function weaponOf(rec) {
    const veh = unitOf(rec);
    if (!veh || !veh.wpn) return null;
    let best = null, r = 99;
    for (let i = 0; i < veh.wpn.length; i++) {
      const W = veh.wpn[i], k = W.w.kind;
      const q = k === "rockets" && !W.w.indirect ? 99 : (RANK[k] != null ? RANK[k] : 99);
      if (q < r) { r = q; best = W; }
    }
    return best;
  }
  function fireMode(W) {
    const k = W && W.w.kind;
    return k === "sam" ? "patriot" : k === "rockets" ? "mlrs" : k === "cannon" ? "cannon" : k === "autocannon" ? "autocannon" : k === "mg" ? "mg" : null;
  }

  function driveArmor(rec) {
    if (!rec || !rec.group) return false;
    const P = CBZ.player; if (!P) return false;
    closeLauncherBoard();
    armor = rec;
    rec.v = 0;
    rec.fireCD = 0;
    rec.heading = rec.group.rotation.y || rec.heading || 0;
    rec._tune = armorTuning(rec);
    // hand cityCollideVehicle the real hull footprint (it falls back to a small
    // 2×4.4 default otherwise) so the heavy machine shoulders walls/props at its
    // true size — a tank shouldn't slide through a fence post.
    if (!rec.dims) rec.dims = { width: rec.footW || 3, length: rec.footL || 5, wheelbase: (rec.footL || 5) * 0.5 };
    // TAKING THE CONTROLS UNSTRAPS IT. A latched load has its pose written by
    // its carrier every frame; the moment somebody is driving, the drive sim
    // owns the hull and the two must not both write it. No flag, no handshake —
    // the latch is released here and re-taken when the machine next comes to
    // rest inside a hold, which is also how you drive a tank back OUT.
    if (rec._heldBy && CBZ.vehicleHoldRelease) { try { CBZ.vehicleHoldRelease(rec); } catch (e) {} }
    // its own parked wall must go BEFORE the first sim tick or the hull gets
    // depenetrated out of itself (also covers direct CBZ.cityDriveArmor calls).
    detachParkedCollider(rec);
    P.driving = true;                               // physics.js yields; chase-cam engages
    P._aircraft = null;                             // belt-and-braces: never both
    P.vy = 0; P.grounded = false;
    // snap the player marker onto the hull so the chase-cam frames it
    const gy = floorY(rec.pos.x, rec.pos.z, rec.pos.y);
    P.pos.set(rec.pos.x, gy, rec.pos.z);
    _restoreChar = false;
    if (CBZ.playerChar && CBZ.playerChar.group && CBZ.playerChar.group.visible) {
      CBZ.playerChar.group.visible = false; _restoreChar = true;
    }
    // If boarding from first-person view, hand the camera cleanly to the
    // third-person gunner chase orbit so fpsmode doesn't stay trapped inside the hull.
    if (CBZ.fps && CBZ.fps.active && CBZ.setFPS) {
      try { CBZ.setFPS(false); } catch (e) {}
    }
    // point the gunner chase-cam down the hull's nose at near-level horizon
    // pitch (cam frames behind cam.yaw) so targets ahead sit cleanly under the crosshair
    if (CBZ.cam) { CBZ.cam.yaw = rec.heading + Math.PI; CBZ.cam.pitch = 0.08; }
    rec._lastHeading = rec.heading;
    rec._ripple = null; rec._burst = null; rec._pendingLaunch = null; rec._autoBrake = false; rec._lock = 0;
    rec._lastStrike = null;
    _lastRefusal = _lHudMsg = ""; _lHudT = 0;
    // a launcher has what stands in its tubes, no more (city/ammotruck.js brings the rest)
    { const W0 = weaponOf(rec), R0 = rigOf(rec), k0 = fireMode(W0); if ((k0 === "patriot" || k0 === "mlrs") && R0 && typeof R0.left === "number") W0.ammo = R0.left; }
    // you, at the controls, are the crew: the hull shows its men at their posts
    const veh = unitOf(rec);
    if (veh && CBZ.cityUnitCrew) CBZ.cityUnitCrew(veh, true);
    if (rec.kind !== "tank" && CBZ.city && CBZ.city.note) {
      const m = fireMode(weaponOf(rec));
      const ctrl = CBZ.touchMode ? "" : m === "patriot" || m === "mlrs" ? "[M] Target"
        : m === "cannon" ? "click to fire · [H] homing on/off" : m ? "click to fire" : "";
      note(vehName(rec) + (ctrl ? " · " + ctrl : ""), 3.4);
    }
    return true;
  }
  CBZ.cityDriveArmor = driveArmor;

  // step out of the ground machine: settle it flat where it sits, drop the player
  // beside it on the surface, hand control back. The prop STAYS where you left it
  // (taken=true so it can't be re-boarded as a free prop), reading as abandoned.
  function exitArmor() {
    const rec = armor; armor = null;
    closeLauncherBoard();
    hideLauncherHud();
    const P = CBZ.player;
    if (P) { P.driving = false; P._aircraft = null; }
    if (rec) {
      rec.v = 0;
      rec._ripple = null; rec._burst = null; rec._pendingLaunch = null; rec._autoBrake = false;
      rec.group.rotation.set(0, rec.heading, 0);
      const gy = floorY(rec.pos.x, rec.pos.z, rec.pos.y);
      rec.pos.y = gy;
      rec.group.position.set(rec.pos.x, gy, rec.pos.z);
      const veh = unitOf(rec);
      if (veh) {
        if (CBZ.cityUnitCrew) CBZ.cityUnitCrew(veh, false);
        veh.tgt = null; veh.ds.v = veh.speed = 0; veh.ds.w = 0; veh.ds.steer = 0; veh.ds.throttle = 0;
        veh.h = veh.yaw = veh.heading = rec.heading;
        if (CBZ.cityAnimateUnit) CBZ.cityAnimateUnit(veh, 1 / 30);
      }
      const rig = rigOf(rec);
      if (rig && rig.settle) { try { rig.settle(); } catch (e) {} }
    }
    // PARKED INSIDE SOMEBODY'S HOLD? Then it is freight now. Asked before the
    // player is placed and before the collider is re-parked, because both of
    // those answers change if the hull is about to be strapped down.
    let held = null;
    if (rec && CBZ.vehicleHoldLatch) { try { held = CBZ.vehicleHoldLatch(rec); } catch (e) { held = null; } }
    if (P && rec) {
      // step out the SIDE (the driver's door), clear of the hull footprint —
      // the old forward drop landed inside longer hulls (and now inside the
      // re-parked collider). Right vector of heading = (cos, -sin). Inside a
      // hold the side clearance is deliberately tighter: 1.1 m off a 3.7 m tank
      // in a 4.0 m bay would put you through the wall, and the hold's own rig
      // walls would then shove you somewhere you did not ask to be.
      const side = rec.footW * 0.5 + (held ? 0.25 : 1.1);
      const ox = Math.cos(rec.heading) * side;
      const oz = -Math.sin(rec.heading) * side;
      const gy = floorY(rec.pos.x + ox, rec.pos.z + oz, rec.pos.y + 0.5);
      P.pos.set(rec.pos.x + ox, gy, rec.pos.z + oz);
      P.vy = 0; P.grounded = true;
    }
    // the abandoned hull becomes a solid obstacle again wherever it now rests
    // (a no-op for a strapped one — see restoreParkedCollider)
    if (rec) restoreParkedCollider(rec);
    // Every armor hull stays re-boardable after you step out (whether parked on
    // the street, strapped inside a cargo hold, or stored in an owned hangar/garage).
    if (rec && !rec.destroyed) rec.taken = false;
    if (_restoreChar && CBZ.playerChar && CBZ.playerChar.group && P) {
      CBZ.playerChar.group.visible = !P.dead;
      if (P) CBZ.playerChar.group.position.copy(P.pos);
    }
    _restoreChar = false;
  }
  CBZ.cityExitArmor = exitArmor;
  // Read-only seat ownership probe for controllers/touch. Armor intentionally
  // does not use P._vehicle, so callers cannot infer it from the car system.
  CBZ.cityArmorActive = function () { return !!armor; };
  // TOUCH SEAM (systems/touch_vehicle.js): which hull, and one fire verb.
  CBZ.cityArmorRec = function () { return armor; };
  // ARMOR PROTECTION (read by city/death.js & city/armyrealm.js): derives crew
  // protection directly from the driven unit's real mm RHA hull spec (Abrams
  // 820/110/50 mm, Bradley 70/35/25 mm, MRAP 30/26 mm, Stryker 35/18/14 mm,
  // JLTV 22/16/14 mm, up-armored HMMWV 13/12/10 mm). Small arms cannot kill
  // the crew inside an enclosed armored hull.
  CBZ.cityArmorProtection = function () {
    if (!armor) return null;
    const veh = unitOf(armor);
    const def = veh && veh.def;
    const ar = (def && def.stats && def.stats.armour)
      || (armor.kind === "tank" ? { front: 600, side: 100, rear: 50, top: 40 } : null);
    const minPlate = ar ? Math.min(ar.front || 0, ar.side || 0, ar.rear || 0) : 0;
    const heavy = minPlate >= 25 || armor.kind === "tank";
    const armored = minPlate >= 10 || heavy;
    return { rec: armor, veh: veh, def: def, armour: ar, minPlate: minPlate, heavy: heavy, armored: armored };
  };
  /* A STOLEN HULL IS A HULL LIKE ANY OTHER. Whatever hit it took fifteen per cent of itself out of YOU, front or
     rear, plate or none, and nothing out of the machine: you died in a tank without a scratch, or drove one for ever.
     Now every hit goes by the law every hull in NPC War goes by (units/kit/vehicle.js resolve: which face, how much
     plate, what gets through), on the unit's own record. What stays in the plate is a spark. What gets in takes
     structure, a track, the gun, starts a fire; and some of it reaches you. When she burns through you have seven
     seconds to be somewhere else.
       hit(dmg, fromX, fromZ, reason, o) -> what reaches you (0: nothing); null: you are in no hull.
       o.threat  what the battle knows about the round (pen, beh, cls), else it is judged by the words and the size */
  const FUSE = 7, FIRE_T = 9, HULKS = [];
  let _hs = 41173; function hrnd() { _hs = (Math.imul(_hs, 1103515245) + 12345) & 0x7fffffff; return _hs / 0x7fffffff; }
  function threatFrom(dmg, reason, o, onTop) {
    if (o && o.threat) return o.threat;
    const r = String(reason || "").toLowerCase();
    if (/explos|blast|missile|rocket|bomb|artillery|shell|airstrike/.test(r) || (o && o.kind === "blast")) return { pen: Math.min(420, dmg), beh: dmg * 4, he: true, cls: "blast", top: onTop };
    if (/gunship/.test(r)) return { pen: 45, beh: 55, he: false, cls: "hedp" };           // 30 mm, from above and behind
    return { pen: o && o.pen > 0 ? o.pen : 7, beh: 1, he: false, cls: "small" };
  }
  CBZ.cityVehicleArmorHit = function (dmg, fromX, fromZ, reason, o) {
    const rec = armor, veh = unitOf(rec), D = CBZ.vehicleDrive; if (!rec || !veh || !D || !D.resolve || !(dmg > 0) || /nuclear|nuke/i.test(String(reason || ""))) return null;
    const x = rec.pos.x, z = rec.pos.z, fx = fromX != null ? fromX : x, fz = fromZ != null ? fromZ : z, vs = veh.vs, S = veh.def.stats || {};
    const th = threatFrom(dmg, reason, o, Math.hypot(fx - x, fz - z) < Math.min(rec.footW || 3, 3) * 0.6), res = D.resolve(vs, S, D.zone(rec.heading, fx, fz, x, z, !!th.top), th, dmg, hrnd);
    const l = Math.hypot(fx - x, fz - z) || 1, nx = (fx - x) / l, nz = (fz - z) / l, r = Math.max(1.3, (rec.footW || 3.4) * 0.5), big = th.beh > 150;
    if (CBZ.bulletImpact) { try { CBZ.bulletImpact({ x: x + nx * r, y: (rec.pos.y || 0) + 1.5, z: z + nz * r }, { x: nx, y: 0.25, z: nz }, { kind: "spark", power: res.pen ? 2.4 : 0.9 }); } catch (e) {} }
    if (CBZ.sfx) { try { CBZ.sfx("armor_hit", { volume: big ? 1 : 0.55, pitch: res.pen ? 0.7 : 1, ghost: true }); } catch (e) {} }
    if (CBZ.shake) { try { CBZ.shake(big ? (res.pen ? 0.8 : 0.35) : 0.05); } catch (e) {} }
    rec.hitN = (rec.hitN || 0) + 1; if (res.pen) rec.penN = (rec.penN || 0) + 1;
    const rig = veh.rig; if (rig && typeof rig.damage === "function") { try { rig.damage(vs, res); } catch (e) {} }
    if (res.burning || vs.burning) { vs.burning = true; if (!(rec.fireT > 0)) rec.fireT = FIRE_T; }
    if ((vs.wreck || vs.hp <= 0) && !(rec.fuse > 0)) lost(rec);
    else if (res.mobility && !rec.toldM) { rec.toldM = true; note("The track is off. She will not move.", 2.6); }
    else if (res.firepower && !rec.toldF) { rec.toldF = true; note("The gun is dead.", 2.4); }
    if (!res.pen || !(res.dmg > 0)) return 0;
    const P = CBZ.player, m = res.dmg / (vs.maxHp || 300) * 160 * (0.35 + 0.65 * hrnd()); return Math.min(m, Math.max(2, ((P && P.hp) || 100) * 0.6));          // (the fire kills, if you stay for it)
  };
  // how much of her is left, 0..1, and what is wrong (the dial on the glass, systems/touch_vehicle.js)
  CBZ.cityArmorHealth = function () { const veh = unitOf(armor); if (!veh) return null; const v = veh.vs; return { left: Math.max(0, v.hp / (v.maxHp || 1)), says: armor.fuse > 0 ? "GET OUT" : v.burning ? "ON FIRE" : v.mobility ? "TRACK OFF" : v.firepower ? "GUN DEAD" : "", fuse: armor.fuse || 0 }; };
  function lost(rec) { const vs = unitOf(rec).vs; vs.wreck = vs.burning = true; vs.hp = Math.min(vs.hp, 0); rec.fuse = FUSE; rec.v = 0; if (HULKS.indexOf(rec) < 0) HULKS.push(rec); if (rec === armor) { note("She is burning through. Get out!", 4); sfx("whoosh"); } }
  CBZ.cityWreckUnit = function (rec) { if (rec && unitOf(rec) && !rec.destroyed) goUp(rec); };
  // the ammunition goes. Black, and burning on for a while; nobody drives her again
  function goUp(rec) {
    const veh = unitOf(rec), y = (rec.pos.y || 0) + 1.2, P = CBZ.player, inside = rec === armor; rec.fuse = 0; rec.destroyed = true; rec.taken = true; rec.hot = false; rec.burnT = 60; veh.dead = true;
    if (inside) { exitArmor(); if (P) { try { if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(9999, rec.pos.x, rec.pos.z, "burned in the tank", false, null, false); } catch (e) {} } }
    if (CBZ.detonate) { try { CBZ.detonate(rec.pos.x, y, rec.pos.z, "tank", { byPlayer: false }); } catch (e) {} }
    if (rec.group && /heli|plane|jet/.test(rec.kind || "") && CBZ.airBreak) { veh._black = true; CBZ.airBreak.crash(rec.group, { x: rec.pos.x, y: rec.pos.y || 0, z: rec.pos.z, vx: 0, vy: 0, vz: 0, kind: "parked" }); return; }
    if (rec.group && !veh._black) { veh._black = true; rec.group.traverse(function (o) { if (!o.isMesh || !o.material || !o.material.color || Array.isArray(o.material)) return; o.material = o.material.clone(); o.material.color.multiplyScalar(0.28); }); }
  }
  function hurtLook(rec, veh, dt) {
    const v = veh.vs, k = 1 - Math.max(0, v.hp / (v.maxHp || 1)); if (!(k > 0.45 || v.burning) || !CBZ.cityCrashSmoke) return; if ((rec.smT = (rec.smT || 0) - dt) > 0) return; rec.smT = v.burning ? 0.3 : 0.6 - 0.3 * k;
    const a = rec.heading, b = (rec.footL || 6) * 0.3; try { CBZ.cityCrashSmoke(rec.pos.x - Math.sin(a) * b, (rec.pos.y || 0) + 2, rec.pos.z - Math.cos(a) * b, v.burning ? { count: 2, scale: 1.4, flame: true, column: true } : { count: 1, scale: 0.8, shade: 0.5 - 0.45 * k }); } catch (e) {}
  }
  // the fire: her own system puts it out after a while, if there is anything left of her by then
  function burn(rec, veh, dt) { const v = veh.vs; if (rec.fuse > 0 || !v.burning) return; v.hp -= (v.maxHp || 300) * 0.025 * dt; if ((rec.fireT -= dt) <= 0) v.burning = false; if (v.hp <= 0) lost(rec); }
  CBZ.onUpdate(11.61, function (dt) {
    for (let i = HULKS.length - 1; i >= 0; i--) {
      const rec = HULKS[i], veh = unitOf(rec); if (!veh || !rec.group || !rec.group.parent) { HULKS.splice(i, 1); continue; }
      if (rec.fuse > 0) { hurtLook(rec, veh, dt); if ((rec.fuse -= dt) <= 0) { rec.fuse = 1e-6; goUp(rec); } continue; }
      const P = CBZ.player, near = P && P.pos && Math.hypot(P.pos.x - rec.pos.x, P.pos.z - rec.pos.z) < 220; rec.burnT -= dt; if (rec.burnT <= 0) { veh.vs.burning = false; HULKS.splice(i, 1); continue; } if (near && CBZ.cityAnimateUnit) { veh.ds.v = veh.speed = 0; CBZ.cityAnimateUnit(veh, dt); hurtLook(rec, veh, dt); }
    }
  });
  function armedArmor(rec) { return !!fireMode(weaponOf(rec)); }
  CBZ.cityArmorCanFire = function () { return armedArmor(armor); };
  CBZ.cityArmorFireMode = function () { return armor ? fireMode(weaponOf(armor)) : null; };
  // True when the driven hull uses direct turret/crosshair aiming (tank main gun,
  // IFV autocannon, or turret/roof machine gun — not map-designated Patriot/MLRS).
  CBZ.cityArmorCrosshair = function () {
    const m = armor ? fireMode(weaponOf(armor)) : null;
    return m === "cannon" || m === "autocannon" || m === "mg";
  };
  let _lHudEl = null, _lHudMsg = "", _lHudT = 0, _lastRefusal = "";
  function launcherHudEl() {
    if (_lHudEl) return _lHudEl;
    if (typeof document === "undefined" || !document.body) return null;
    const d = document.createElement("div");
    d.id = "cityLauncherHud";
    d.style.cssText = "position:fixed;left:50%;top:150px;transform:translateX(-50%);" +
      "font:600 13px/1.4 ui-monospace,Menlo,monospace;color:#ffe4b8;text-align:center;" +
      "background:rgba(12,16,22,0.72);padding:5px 12px;border-radius:8px;border:1px solid rgba(255,155,61,0.38);" +
      "pointer-events:none;z-index:55;display:none;text-shadow:0 1px 2px #000;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis;";
    document.body.appendChild(d);
    _lHudEl = d;
    return d;
  }
  function hideLauncherHud() {
    if (_lHudEl && _lHudEl.style.display !== "none") _lHudEl.style.display = "none";
  }
  function flashLauncherHud(msg, secs, refusal) {
    _lHudMsg = msg || "";
    _lHudT = secs || 2.2;
    if (refusal) _lastRefusal = msg || "";
  }
  function armorLauncherState(rec) {
    if (!rec) return null;
    const W = weaponOf(rec), m = fireMode(W);
    if (m !== "patriot" && m !== "mlrs") return null;
    const veh = unitOf(rec), R = veh && veh.rig;
    const wp = launcherTarget(rec);
    const tDist = wp && rec.pos ? Math.round(Math.hypot(wp.x - rec.pos.x, wp.z - rec.pos.z)) : null;
    const podLeft = R && typeof R.left === "number" ? R.left : (W ? W.ammo : 0);
    const reloading = !!rec._loading;
    const truck = podLeft <= 0 && !reloading && CBZ.ammoTruck ? CBZ.ammoTruck.near(rec) : null;
    const ready = !!(R && R.canFire ? R.canFire(W && W.shot) : Math.abs(rec.v || 0) < 0.35);
    return {
      kind: rec.kind, mode: m, ammo: W ? (W.ammo | 0) : 0, podLeft: podLeft | 0,
      reloading: reloading, truck: truck ? Math.round(truck.d) : null, ready: ready,
      queued: !!rec._pendingLaunch, rippling: !!rec._ripple,
      targetDist: tDist, hasTarget: !!wp, reason: _lastRefusal,
    };
  }
  function drawLauncherHud(rec, dt) {
    if (_lHudT > 0) _lHudT = Math.max(0, _lHudT - (dt || 0));
    const st = armorLauncherState(rec);
    if (!st || (CBZ.fullMap && CBZ.fullMap.active)) { hideLauncherHud(); return; }
    const el = launcherHudEl();
    if (!el) return;
    // how many it has, how far the mark is, and what it is doing, if anything
    let line = String(st.podLeft);
    if (st.targetDist != null) line += " · " + st.targetDist + " m";
    const says = st.reloading ? "Loading" : _lHudT > 0 && _lHudMsg ? _lHudMsg : st.podLeft <= 0 ? (st.truck != null ? "Empty · ammunition " + st.truck + " m" : "Empty")
      : st.rippling ? "Firing" : st.queued ? "Raising" : "";
    if (says) line += " · " + says;
    if (el.textContent !== line) el.textContent = line;
    if (el.style.display !== "block") el.style.display = "block";
  }
  CBZ.cityArmorStatus = function () { return armorLauncherState(armor); };
  CBZ.cityArmorFire = function () {
    _lastRefusal = "";
    const W = weaponOf(armor), m = fireMode(W);
    if (!m) return false;
    if (m === "patriot" || m === "mlrs") {
      if (CBZ.fullMap?.picking?.()) return false;
      const why = launcherIssue(armor, W);
      if (why) { flashLauncherHud(why, 2, true); return false; }
      return m === "patriot" ? firePatriot(armor, W) : fireMLRS(armor, W);
    }
    const V0 = unitOf(armor); if (V0 && (V0.vs.firepower || armor.fuse > 0)) { note(armor.fuse > 0 ? "Get out!" : "The gun is dead.", 1.4); return false; }
    if (W.ammo <= 0) { note("Out of rounds.", 1.6); return false; }
    if (armor._loading) { flashLauncherHud("Loading", 1.5, true); return false; }
    if (m === "cannon") return fireTank(armor, W);
    return fireGun(armor, W);
  };

  // One input route for every stealable machine. Pressing F (pad Y) exits the
  // current seat or attempts the nearest parked ride; there is no artificial
  // ownership lock. Aircraft use footprint distance, so touching a door or
  // wing root works even when the model centre is many metres away.
  CBZ.cityTryNearestRide = function () {
    const P = CBZ.player;
    if (!P || !P.pos || P.dead || !activeCtx()) return false;
    /* SEATED FIRST: the way out of whatever you are in (cockpit, hull, car,
       saddle, chair, bed) is systems/seat_exit.js's, the ONE exit dispatcher
       the keyboard, the touch EXIT button and the gamepad all share. On a
       keyboard its capture-phase listener already consumed the press before
       this router runs; this line is for programmatic callers. */
    if (CBZ.seatExit && CBZ.seatExit()) return true;
    if (P.driving || P._aircraft || armor) return false;
    if (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) return false;   // cuffed: no hands for a door, a hatch or a stick

    const aimed = aimedVehicle(P, 24, 10.5);
    if (aimed) {
      // Consume this use press even if the specifically aimed machine is
      // already crewed; otherwise a failed theft can fire an unrelated nearby
      // interaction and feels like the plane randomly ignored F/Y.
      boardVehicle(aimed);
      return true;
    }
    const machine = nearestVehicle(P.pos.x, P.pos.z, 9.5, P.pos.y + 0.9);
    if (machine) return boardVehicle(machine);
    if (CBZ.cityNearestCar && CBZ.cityEnterVehicle) {
      const car = CBZ.cityNearestCar(P.pos.x, P.pos.z, 4.8);
      if (car) return CBZ.cityEnterVehicle(car) !== false;
    }
    return false;
  };

  // [F] out of armor is systems/seat_exit.js's (CBZ.seatState "armor" reads
  // cityArmorActive/cityArmorRec and calls cityExitArmor). No second listener.

  // Declared at LOAD so the ordnance census counts a wired launcher, not a used
  // one (see aircraft.js's ordnance law).
  if (CBZ.ordnanceSite) {
    try { CBZ.ordnanceSite("armor:tank-main", "missile"); } catch (e) {}
    try { CBZ.ordnanceSite("armor:patriot-map", "patriot"); } catch (e) {}
    try { CBZ.ordnanceSite("armor:mlrs", "rocket227"); } catch (e) {}
  }

  // L-click fires whichever real weapon the commanded ground hull owns. A
  // Patriot opens its target board; HIMARS also has direct camera fire.
  addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;
    if (!armedArmor(armor)) return;
    if (!activeCtx() || !document.pointerLockElement) return;
    e.preventDefault();
    CBZ.cityArmorFire();
  });

  /* ---- THE RIG'S PART IN A ROUND (the battle's contract, src/battle/
     vehicles.js): the round in hand is the weapon's own shot object; where it
     leaves is rig.muzzleWorld(out, shot) (the gun, the next canister, the
     next tube); rig.fire(shot, from) is everything the machine does about it
     (recoil, flash, the canister cover bursting, the cap leaving the tube),
     else the legacy fired(scale). Asked in that order: a launcher's muzzle is
     the cell about to fire, and fire() spends it. */
  function takeShot(veh, W, t) { const s = W.shot; s.n = W.n++; s.target = t || null; return s; }
  function muzzleOf(rec, veh, shot, out) {
    const R = veh && veh.rig;
    if (R && R.muzzleWorld) {
      try { rec.group.updateMatrixWorld(true); const p = R.muzzleWorld(out, shot); if (p && isFinite(p.x)) return p; } catch (e) {}
    }
    const yaw = rec.heading + ((veh && veh.tur.yaw) || 0);
    return out.set(rec.pos.x + Math.sin(yaw) * rec.footL * 0.5, rec.pos.y + 2.2, rec.pos.z + Math.cos(yaw) * rec.footL * 0.5);
  }
  function rigFire(veh, shot, from) {
    const R = veh && veh.rig;
    if (!R) return;
    if (typeof R.fire === "function") { try { R.fire(shot, from); } catch (e) {} return; }
    if (R.fired && (shot.kind === "cannon" || shot.kind === "autocannon" || shot.kind === "mg")) {
      try { R.fired(shot.kind === "cannon" ? 1 : 0.3, shot); } catch (e) {}
    }
  }
  /* THE BORE: the rig's own (gunDirWorld), else the line from the gun's
     trunnion to its muzzle, else the lay the player asked for. */
  const _pv = new THREE.Vector3();
  function boreOf(rec, veh, from, out) {
    const R = veh && veh.rig;
    if (R && R.gunDirWorld) { try { const d = R.gunDirWorld(out); if (d && isFinite(d.x) && d.lengthSq() > 1e-6) return d.normalize(); } catch (e) {} }
    // the barrel's own axis: every rig's muzzle rides its tube looking down it
    // (+z), so this is the bore even where the gun sits off the turret's centre
    // (the JLTV's CROWS mount: the trunnion-to-muzzle line ran 7 degrees wide)
    if (R && R.muzzle && R.muzzle.isObject3D) {
      try { R.muzzle.getWorldDirection(out); if (isFinite(out.x) && out.lengthSq() > 1e-6) return out.normalize(); } catch (e) {}
    }
    const pivot = R && ((R.gun && R.gun.isObject3D && R.gun) || (R.turret && R.turret.isObject3D && R.turret));
    if (pivot) {
      pivot.getWorldPosition(_pv);
      out.subVectors(from, _pv);
      if (out.lengthSq() > 0.25) return out.normalize();
    }
    const yaw = rec.heading + ((veh && veh.tur.yaw) || 0), el = (veh && veh.tur.elev) || 0;
    return out.set(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el));
  }
  function rof(W) { return Math.max(0.02, W.w.rof || 1); }

  // CROSSHAIR CONVERGENCE: trace the center-screen camera ray past our own hull
  // against world colliders, terrain, cars, and other military vehicles so the
  // turret slews to the exact 3D point under the crosshair and shells/bursts
  // strike dead-center with zero third-person parallax miss.
  const _camO = new THREE.Vector3(), _camD = new THREE.Vector3(), _aimPt = new THREE.Vector3(), _aimDir = new THREE.Vector3();
  const _aimHit = { hit: false };
  function armorCrosshairPoint(rec, out) {
    const cam = CBZ.camera;
    if (!cam || !cam.getWorldDirection) return null;
    cam.getWorldDirection(_camD).normalize();
    _camO.copy(cam.position);
    const toSelf = (rec.pos.x - _camO.x) * _camD.x + ((rec.pos.y + 1.5) - _camO.y) * _camD.y + (rec.pos.z - _camO.z) * _camD.z;
    const tStart = Math.max(0, toSelf + Math.max(rec.footL || 6, rec.footW || 3.5) * 0.65);
    const maxR = 320;
    const sx = _camO.x + _camD.x * tStart, sy = _camO.y + _camD.y * tStart, sz = _camO.z + _camD.z * tStart;
    let bestT = Math.max(10, maxR - tStart);
    if (CBZ.rayColliders) {
      try { const c = CBZ.rayColliders(sx, sy, sz, _camD.x, _camD.y, _camD.z, bestT, _aimHit); if (c && _aimHit.t > 0 && _aimHit.t < bestT) bestT = _aimHit.t; } catch (e) {}
    }
    const tg = groundHit({ x: sx, y: sy, z: sz }, _camD, bestT);
    if (tg > 0 && tg < bestT) bestT = tg;
    const checkList = function (arr, isMil) {
      if (!arr) return;
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i];
        if (!v || v === rec || v.dead || v.destroyed || !v.pos || (v.group && v.group === rec.group)) continue;
        const vy = (v.pos.y || 0) + 1.4;
        const vx = v.pos.x - sx, vyy = vy - sy, vz = v.pos.z - sz;
        const proj = vx * _camD.x + vyy * _camD.y + vz * _camD.z;
        if (proj <= 0 || proj >= bestT) continue;
        const px = vx - _camD.x * proj, py = vyy - _camD.y * proj, pz = vz - _camD.z * proj;
        const rad = isMil ? Math.max(2.2, (v.footW || 3.4) * 0.65) : 2.0;
        if (px * px + py * py + pz * pz <= rad * rad) bestT = proj;
      }
    };
    checkList(CBZ.cityCars, false);
    checkList(props, true);
    const totalT = tStart + bestT;
    return out.set(_camO.x + _camD.x * totalT, _camO.y + _camD.y * totalT, _camO.z + _camD.z * totalT);
  }
  function convergedAimDir(rec, wp, boreDir, out) {
    const pt = armorCrosshairPoint(rec, _aimPt);
    if (pt) {
      _aimDir.subVectors(pt, wp);
      if (_aimDir.lengthSq() > 4) {
        _aimDir.normalize();
        // Converge onto the exact crosshair point whenever the turret is
        // aligned within ~70 deg of the camera look (prevents firing backwards
        // through the turret while it is mid-slew).
        if (_aimDir.dot(boreDir) > 0.25) return out.copy(_aimDir);
      }
    }
    return out.copy(boreDir);
  }
  // THE MAIN GUN. The shell leaves the real muzzle converged onto the crosshair
  // aim point — through CBZ.cityFireMissile (red lock + homing ON ⇒ homing,
  // homing OFF or no lock ⇒ dead straight onto the crosshair). Pool saturated
  // ⇒ the "tank" row detonates 30 m down the line so the gun still bites.
  const _mz = new THREE.Vector3(), _md = new THREE.Vector3();
  function fireTank(rec, W) {
    const veh = unitOf(rec);
    if (!veh || rec.fireCD > 0) return false;
    const shot = takeShot(veh, W, null);
    const wp = muzzleOf(rec, veh, shot, _mz);
    const bore = boreOf(rec, veh, wp, _md);
    const d = convergedAimDir(rec, wp, bore, _md);
    let fired = false;
    if (CBZ.cityFireMissile) {
      try { fired = !!CBZ.cityFireMissile(wp.x, wp.y, wp.z, d.x, d.y, d.z, { byPlayer: true, site: "armor:tank-main", silent: true }); } catch (e) { fired = false; }
    }
    if (!fired && CBZ.detonate) {
      const tx = wp.x + d.x * 30, tz = wp.z + d.z * 30;
      try { CBZ.detonate(tx, CBZ.blastSeatY ? CBZ.blastSeatY(tx, tz) : 1.0, tz, "tank", { byPlayer: true, dirx: d.x, dirz: d.z }); } catch (e) {}
    }
    rigFire(veh, shot, wp);
    W.ammo--;
    rec.fireCD = 1 / rof(W);
    if (CBZ.shake) { try { CBZ.shake(0.6); } catch (e) {} }
    sfx("tank_cannon");
    if (CBZ.cityCrime) { try { CBZ.cityCrime(140, { x: rec.pos.x, z: rec.pos.z, type: "shots-fired" }); } catch (e) {} }
    return true;
  }

  // AUTOCANNON / MACHINE GUN: one burst per click at the weapon's own rate
  // and burst length, each round a real ray down the bore against the
  // collider grid and the ground, a tracer, and the warhead the calibre
  // deserves (25/30 mm HE = the grenade row, .50 and 7.62 = kinetic).
  function fireGun(rec, W) {
    if (rec.fireCD > 0 || rec._burst) return false;
    const w = W.w, n = Math.max(1, Math.min(W.ammo, w.burst || 6));
    rec._burst = { left: n, t: 0, W: W, k: 0, gap: 1 / rof(W),
      warhead: w.kind === "autocannon" ? "grenade" : "kinetic", range: Math.min(w.range || 1500, 1500) };
    rec.fireCD = n / rof(W) + (w.pause || 0.5);
    if (CBZ.cityCrime) { try { CBZ.cityCrime(90, { x: rec.pos.x, z: rec.pos.z, type: "shots-fired" }); } catch (e) {} }
    return true;
  }
  /* WHERE A ROUND MEETS THE GROUND. The ground under the round's far end is
     not the ground it hits: on Gang City's flat streets the two agree, but on
     an island the far end of a 1.5 km ray is the sea bed, so a burst laid on
     the quay ten metres out struck 60 m under the sea a quarter of a
     kilometre away. The ray is marched over the surface instead (steps as
     long as the round's height above it, so a hill ahead is met too), then
     the crossing is bisected; over water the surface is the sea's. */
  const _gh = { t: 0, wet: false };
  function surfaceAt(x, z, fromY) {
    let y = floorY(x, z, fromY);
    _gh.wet = false;
    if (CBZ.waterSeaY && CBZ.cityWaterAt) {
      try { const sy = +CBZ.waterSeaY(); if (sy > y && CBZ.cityWaterAt(x, z)) { y = sy; _gh.wet = true; } } catch (e) {}
    }
    return y;
  }
  function groundHit(wp, d, tMax) {
    let t0 = 0, h0 = wp.y - surfaceAt(wp.x, wp.z, wp.y);
    if (h0 < 0) return tMax;                         // a muzzle below its own floor: no ground test
    for (let i = 0; i < 160 && t0 < tMax; i++) {
      const t1 = Math.min(tMax, t0 + Math.max(0.6, Math.min(25, h0)));
      const y1 = wp.y + d.y * t1;
      const h1 = y1 - surfaceAt(wp.x + d.x * t1, wp.z + d.z * t1, y1 + 0.5);
      if (h1 <= 0) {
        let a = t0, b = t1;
        for (let k = 0; k < 7; k++) {
          const m = (a + b) / 2, ym = wp.y + d.y * m;
          if (ym - surfaceAt(wp.x + d.x * m, wp.z + d.z * m, ym + 0.5) > 0) a = m; else b = m;
        }
        surfaceAt(wp.x + d.x * b, wp.z + d.z * b, wp.y + d.y * b + 0.5);
        _gh.t = b;
        return b;
      }
      t0 = t1; h0 = h1;
    }
    _gh.t = -1;
    return tMax;
  }
  // deterministic dispersion pattern (mils), no Math.random in a weapon
  const DISP = [[0, 0], [1.2, -0.8], [-1.0, 0.9], [0.6, 1.3], [-1.4, -0.5], [0.9, -1.2]];
  const _hit = { hit: false };
  function burstRound(rec, veh, B) {
    const W = B.W;
    if (W.ammo <= 0) { B.left = 0; return; }
    const shot = takeShot(veh, W, null);
    const wp = muzzleOf(rec, veh, shot, _mz);
    const bore = boreOf(rec, veh, wp, _md);
    const d = convergedAimDir(rec, wp, bore, _md);
    const dd = DISP[B.k++ % DISP.length];
    d.x += dd[0] * 0.002; d.y += dd[1] * 0.002; d.normalize();
    let t = B.range;
    if (CBZ.rayColliders) { try { const c = CBZ.rayColliders(wp.x, wp.y, wp.z, d.x, d.y, d.z, B.range, _hit); if (c) t = _hit.t; } catch (e) {} }
    const tg = groundHit(wp, d, t);
    const wet = tg < t && tg === _gh.t && _gh.wet;
    if (tg < t) t = tg;
    const hx = wp.x + d.x * t, hy = wp.y + d.y * t, hz = wp.z + d.z * t;
    // the round, seen: its munition's calibre and speed, a tracer in every
    // autocannon round's base and one in five of a machine gun's belt; the
    // flash is the rig's (rigFire)
    if (CBZ.tracer) {
      const MT = CBZ.munitionTable, row = MT && W.w.mun ? MT.get(W.w.mun) : null, mg = W.w.kind === "mg";
      try { CBZ.tracer({ x: wp.x, y: wp.y, z: wp.z }, { x: hx, y: hy, z: hz }, { byPlayer: true, muzzleScale: 0, brass: false,
        weapon: mg ? (W.w.wid || "m2_50cal") : undefined, belt: mg ? 5 : undefined, tracer: mg ? undefined : true,
        mm: !mg && row ? row.cal : undefined, v: !mg && row ? row.v : undefined }); } catch (e) {}
    }
    // a round into the sea splashes; one into anything else strikes it
    let splashed = false;
    if (wet && CBZ.waterHit) { try { splashed = !!CBZ.waterHit(hx, hy, hz, { kind: "bullet", byPlayer: true }); } catch (e) { splashed = false; } }
    if (!splashed && t < B.range - 1 && CBZ.detonate) {
      try { CBZ.detonate(hx, hy, hz, B.warhead, { byPlayer: true, dirx: d.x, dirz: d.z }); } catch (e) {}
    }
    rigFire(veh, shot, wp);
    W.ammo--;
    if (W.w.kind === "autocannon") sfx("shoot_sniper", { pitch: 0.62, volume: 0.92, force: true });
    else sfx("shoot_lmg", { pitch: 0.78, volume: 0.92, force: true });
    if (CBZ.shake) { try { CBZ.shake(0.12); } catch (e) {} }
  }

  const _patriotMuzzle = new THREE.Vector3();
  function patriotWaypoint() {
    // Only older maps lack a target board. On either current map a drive to
    // the bank must never become an order to fire at the bank.
    if (CBZ.fullMap?.pick) return null;
    try { return CBZ.fullMap && CBZ.fullMap.waypoint ? CBZ.fullMap.waypoint("city") : null; }
    catch (e) { return null; }
  }
  function launcherTarget(rec) {
    const current = launcherBoard && CBZ.fullMap?.picking?.();
    if (current?.x != null) return current;
    return rec?._pendingLaunch?.aim || rec?._pendingLaunch?.target || rec?._ripple?.aim || patriotWaypoint();
  }
  function closeLauncherBoard() {
    if (!launcherBoard) return;
    launcherBoard = null;
    CBZ.fullMap?.close?.(false);
  }
  function minReach(W) { return Math.max(25, W.w.minRange || 0); }
  function aimIssue(rec, W, x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return "Invalid coordinates";
    const d = Math.hypot(x - rec.pos.x, z - rec.pos.z);
    if (!Number.isFinite(d)) return "Invalid coordinates";
    if (d < minReach(W) - 1e-6) return "Too close · minimum " + minReach(W) + " m";
    if (d > W.w.range + 1e-6) return "Out of range · maximum " + W.w.range + " m";
    return "";
  }
  // Recheck the crew, rack and rounds after review, while the truck is
  // braking, and between rockets. One damaged tube mustn't start a new salvo.
  function launcherIssue(rec, W, executing) {
    const P = CBZ.player;
    if (armor !== rec || !P?.driving || P.dead || P._vehicle || P._aircraft ||
        !activeCtx() || !inWorld(rec) || weaponOf(rec) !== W) return "No driver";
    const V = unitOf(rec), R = V?.rig;
    if (!R?.canFire || !rec.group.parent || !V.you || !CBZ.cityFireMissileAt || CBZ.CONFIG?.PATRIOT_V1 === false) return "Launcher unavailable";
    if (rec.destroyed || rec.fuse > 0 || V.dead || V.vs.wreck || V.vs.hp <= 0 || V.vs.firepower || W.off || R.dead || R.jammed) return "Launcher damaged";
    if (rec._loading || R.loading || R.reT > 0) return "Loading";
    if (!(R.left > 0 && W.ammo > 0)) return "Empty";
    if (!executing && (rec._pendingLaunch || rec._ripple || rec.fireCD > 0)) return "Launcher busy";
    return "";
  }
  CBZ.cityArmorPick = function () {
    const rec = armor, W = weaponOf(rec), mode = fireMode(W), map = CBZ.fullMap;
    if ((mode !== "mlrs" && mode !== "patriot") || !map?.pick || g.mode !== "city" || launcherBoard) return false;
    const rocket = mode === "mlrs", board = {};
    launcherBoard = board;
    const row = CBZ.impact?.row?.(rocket ? "rocket227" : "patriot");
    const blast = row ? row.radius * row.power : rocket ? 48 : 39.2;
    const validateAt = function (x, z) {
      if (launcherBoard !== board) return "Order canceled";
      const b = map.boundsFor?.("city");
      if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) return "Outside the map";
      return launcherIssue(rec, W) || aimIssue(rec, W, x, z);
    };
    const opened = map.pick({
      title: rocket ? "HIMARS" : "PATRIOT", confirm: "Launch", tone: "strike",
      coordinates: true, origin: rec.pos, minRange: minReach(W), range: W.w.range,
      at: rec._lastStrike, labelAt: (x, z) => CBZ.aerial?.locate?.(x, z) || "",
      rings: [{ r: blast + (rocket ? 18 : 0), kind: "outer" }, { r: row?.radius || (rocket ? 16 : 14), kind: "core" }],
      validateAt: validateAt,
      reviewAt: function (x, z) {
        const n = rocket ? Math.min(W.w.salvo || 6, W.ammo, rigOf(rec)?.left || 0) : 1;
        const rounds = rocket ? n + (n === 1 ? " rocket" : " rockets") : "1 missile";
        const location = CBZ.warroom?.reviewStrike?.(null, x, z, "truck") || CBZ.aerial?.locate?.(x, z);
        return [rounds, location, Math.hypot(x - rec.pos.x, z - rec.pos.z) <= blast && "Inside blast area"].filter(Boolean).join(" · ");
      },
      onCancel: function () { if (launcherBoard === board) launcherBoard = null; },
      onPick: function (x, z) {
        if (launcherBoard !== board) return;
        const why = validateAt(x, z);
        launcherBoard = null;
        if (why) { flashLauncherHud(why, 2, true); return; }
        _lastRefusal = _lHudMsg = ""; _lHudT = 0;
        const aim = { x: x, z: z, map: true };
        if (rocket ? fireMLRS(rec, W, aim) : firePatriot(rec, W, { target: patriotTarget(aim) })) rec._lastStrike = aim;
      },
    });
    if (!opened && launcherBoard === board) launcherBoard = null;
    return opened;
  };
  const _markCols = [];
  function patriotTarget(wp) {
    /* ASK THE SHELL FIRST. Resolving a designated point against COLLIDERS was
       right in spirit and wrong on the most common building in the city: the
       eligibility below wants a box at least 3.2 m tall, and a glass office
       storey's face is a 0.55 m sill course, a 0.45 m header course and two
       3.1 m jambs at the corners. Nothing qualified, so a waypoint dropped on
       a downtown tower fell through to `floorAt + 0.65` and the round hit the
       KERB — MEASURED: the map promised a building and the strike cratered the
       crossing in front of it.
       Every shell in the world is minted by cityMakeBuilding and registered on
       the arena root, footprint and height included, so the question "is the
       designated point a building" has a direct answer. Colliders remain the
       fallback for everything raised outside that registry. */
    const A = CBZ.city && CBZ.city.arena;
    const shells = (A && A.root && A.root.userData && A.root.userData.shells) || null;
    if (shells) {
      let hit = null, hitD = 1e9;
      for (let i = 0; i < shells.length; i++) {
        const b = shells[i];
        if (!b || !(b.h > 0)) continue;
        const dx = Math.max(Math.abs(wp.x - b.ox) - b.w / 2, 0);
        const dz = Math.max(Math.abs(wp.z - b.oz) - b.d / 2, 0);
        const d = Math.hypot(dx, dz);
        if (d > 4.5 || d >= hitD) continue;
        hitD = d; hit = b;
      }
      if (hit) {
        // the middle storeys: high enough to open a bay and expose a floor,
        // low enough that the wound is legible from the street.
        const y = Math.min(hit.h - 1.6, Math.max(3.4, hit.h * 0.45));
        return { x: wp.x, y: y, z: wp.z };
      }
    }
    let wall = null, best = 5.0;
    // only the boxes round the mark: it walked every box in the city, twice, at every shot
    const cols = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(wp.x, wp.z, 8, _markCols) : CBZ.colliders || [];
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      const y0 = c.y0 == null ? 0 : c.y0, y1 = c.y1 == null ? 0 : c.y1;
      const ex = c.maxX - c.minX, ez = c.maxZ - c.minZ;
      if (y1 - y0 < 3.2 || Math.min(ex, ez) > 1.2 || c.noBreach) continue;
      const sx = Math.max(c.minX, Math.min(c.maxX, wp.x));
      const sz = Math.max(c.minZ, Math.min(c.maxZ, wp.z));
      const d = Math.hypot(wp.x - sx, wp.z - sz);
      if (d < best) { best = d; wall = c; }
    }
    if (wall) {
      // A cityMakeBuilding facade is split into one collider band per storey.
      // A first-match policy therefore always picked the ground band while the
      // map promised a building target. Union the vertically aligned bands on
      // this same face, then aim at the actual middle storeys.
      const wx = wall.maxX - wall.minX, wz = wall.maxZ - wall.minZ;
      const horiz = wx >= wz;
      const face = horiz ? (wall.minZ + wall.maxZ) * 0.5 : (wall.minX + wall.maxX) * 0.5;
      let band0 = wall.y0 == null ? 0 : wall.y0;
      let band1 = wall.y1 == null ? band0 + 8 : wall.y1;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        const y0 = c.y0 == null ? 0 : c.y0, y1 = c.y1 == null ? 0 : c.y1;
        const ex = c.maxX - c.minX, ez = c.maxZ - c.minZ;
        if (y1 - y0 < 1.6 || Math.min(ex, ez) > 1.2 || c.noBreach || (ex >= ez) !== horiz) continue;
        const cface = horiz ? (c.minZ + c.maxZ) * 0.5 : (c.minX + c.maxX) * 0.5;
        if (Math.abs(cface - face) > 0.9) continue;
        const sx = Math.max(c.minX, Math.min(c.maxX, wp.x));
        const sz = Math.max(c.minZ, Math.min(c.maxZ, wp.z));
        if (Math.hypot(wp.x - sx, wp.z - sz) > best + 0.75) continue;
        band0 = Math.min(band0, y0); band1 = Math.max(band1, y1);
      }
      return { x: wp.x, y: Math.min(band1 - 1.2, Math.max(band0 + 3.0, band0 + (band1 - band0) * 0.46)), z: wp.z };
    }
    let floor = 0;
    try { floor = CBZ.floorAt ? +CBZ.floorAt(wp.x, wp.z) : 0; } catch (e) { floor = 0; }
    if (!isFinite(floor)) floor = 0;
    // Roofs/raised terrain stay real target surfaces; flat streets get a low
    // seat. The shared detonation then decides ground-coupled vs elevated FX.
    return { x: wp.x, y: Math.max(0.8, floor + 0.65), z: wp.z };
  }
  /* THE PATRIOT (units/vehicles/patriot_launcher.js: an M903 on its HEMTT,
     twelve PAC-3 MSE cells). It fires over the REAR, inside its traverse,
     once the crew has the outriggers down and the launcher up. The player's
     rack traverses fully. The rig's canFire says when, and the
     round leaves the next loaded cell (rig.muzzleWorld) to the point the full
     map designates. */
  function patriotMark(rec, veh) {
    const wp = patriotWaypoint();
    if (!wp) { veh.tgt = null; return null; }
    const t = patriotTarget(wp);
    const m = veh._mark || (veh._mark = { pos: new THREE.Vector3(), dead: false, air: false });
    m.pos.set(t.x, t.y, t.z);
    veh.tgt = m;
    return t;
  }
  function firePatriot(rec, W, opts) {
    opts = opts || {};
    if (!rec || !CBZ.cityFireMissileAt) return false;
    if (rec.fireCD > 0) {
      return false;
    }
    const veh = unitOf(rec);
    if (!veh) return false;
    const target = opts.target || patriotMark(rec, veh);
    if (!target) {
      if (CBZ.fullMap && CBZ.fullMap.open) { try { CBZ.fullMap.open(); } catch (e) {} }
      return false;
    }
    const R = veh.rig, why = aimIssue(rec, W, target.x, target.z);
    if (why) { flashLauncherHud(why, 2, true); return false; }
    // If still rolling, emplacing outriggers, raising the rack, or slewing
    // onto the target bearing: auto-brake smoothly and QUEUE the launch so the
    // missile fires automatically the instant the launcher finishes laying.
    // A map order always gets an aim tick. A raised rack may have been ready
    // to launch in an entirely different direction at the previous mark.
    if (!opts.laid && (opts.target || Math.abs(rec.v || 0) > 0.35 || !R.canFire(W.shot))) {
      rec._pendingLaunch = { kind: "patriot", target: { x: target.x, y: target.y, z: target.z }, W: W, t: 0 };
      rec._autoBrake = true;
      return true;
    }
    const shot = takeShot(veh, W, veh.tgt);
    const from = muzzleOf(rec, veh, shot, _patriotMuzzle);
    const fired = CBZ.cityFireMissileAt(from.x, from.y, from.z, target, { byPlayer: true, site: "armor:patriot-map", dir: tubeDir(veh) });
    if (!fired) { W.n--; flashLauncherHud("Launch failed", 2, true); return false; }
    rigFire(veh, shot, from);
    W.ammo--;
    rec.fireCD = 1 / rof(W);
    if (CBZ.shake) { try { CBZ.shake(0.45); } catch (e) {} }
    if (CBZ.cityCrime) { try { CBZ.cityCrime(180, { x: rec.pos.x, z: rec.pos.z, type: "missile-launch" }); } catch (e) {} }
    return true;
  }
  // the way the tubes look at this moment: the round leaves along it
  const _td = new THREE.Vector3();
  function tubeDir(veh) { const R = veh && veh.rig; return R && R.tubeDirWorld ? R.tubeDirWorld(_td) : null; }

  // ROCKET ARTILLERY (units/vehicles/m270_mlrs.js: the M142 HIMARS, one
  // six-round GMLRS pod). The pod lays on the confirmed point or, in direct
  // fire, where you look. Bearing to the point, the elevation the rig works
  // out from its range. A click RIPPLES the pod smoothly, each round onto
  // its own spot of a tight spread around the aim point (using building-aware
  // patriotTarget elevation), through the same lofted cityFireMissileAt flight
  // and detonate() the Patriot uses. An empty pod is swapped by the crane.
  const SPREAD = [[0, 0], [11, 5], [-9, 7], [5, -10], [-6, -8], [12, -4]];
  const MLRS_RIPPLE_GAP = 0.42;   // s between rockets in a player salvo (6 rockets in ~2.5 s)
  function mlrsAimPoint(rec, W) {
    const wp = patriotWaypoint();
    if (wp) return { x: wp.x, z: wp.z, map: true };
    if (!CBZ.cam) return null;
    const yaw = CBZ.cam.yaw + Math.PI, pitch = CBZ.cam.pitch || 0;
    const up = 1 - Math.max(0, Math.min(1, pitch / 0.55));
    const r = Math.max(minReach(W), 120 + Math.pow(up, 1.5) * 1380);
    return { x: rec.pos.x + Math.sin(yaw) * r, z: rec.pos.z + Math.cos(yaw) * r, map: false };
  }
  function mlrsMark(rec, veh, aim) {
    const m = veh._mark || (veh._mark = { pos: new THREE.Vector3(), dead: false, air: false });
    m.pos.set(aim.x, floorY(aim.x, aim.z), aim.z);
    veh.tgt = m;
  }
  function beginMlrsRipple(rec, W, aim) {
    rec._ripple = { t: 0, k: 0, aim: { x: aim.x, z: aim.z, map: !!aim.map }, W: W };
  }
  function fireMLRS(rec, W, designation) {
    if (!rec || !CBZ.cityFireMissileAt) return false;
    if (rec._ripple || rec.fireCD > 0) return false;
    const veh = unitOf(rec), R = veh && veh.rig;
    if (!veh) return false;
    const aim = designation || mlrsAimPoint(rec, W);
    if (!aim) return false;
    const why = aimIssue(rec, W, aim.x, aim.z);
    if (why) { flashLauncherHud(why, 2, true); return false; }
    // Lock the current aim point immediately and auto-brake/lay the pod if not
    // yet stopped & aligned, so clicking Launch or L-Click NEVER silently fails.
    if (designation || Math.abs(rec.v || 0) > 0.4 || !R.canFire(W.shot)) {
      rec._pendingLaunch = { kind: "mlrs", aim: { x: aim.x, z: aim.z, map: !!aim.map }, W: W, t: 0 };
      rec._autoBrake = true;
      return true;
    }
    beginMlrsRipple(rec, W, aim);
    return true;
  }
  const _rk = new THREE.Vector3();
  function rippleStep(rec, veh) {
    const Rp = rec._ripple, W = Rp.W, R = veh.rig;
    const salvo = W.w.salvo || 6;
    const off = SPREAD[Rp.k % SPREAD.length];
    const range = Math.hypot(Rp.aim.x - rec.pos.x, Rp.aim.z - rec.pos.z);
    const k = Rp.aim.map ? Math.max(0.45, Math.min(1.4, range / 600)) : Math.max(0.5, Math.min(2.0, range / 500));
    const tx = Rp.aim.x + off[0] * k, tz = Rp.aim.z + off[1] * k;
    // Use building-aware target elevation so rockets strike facade storeys
    // instead of passing through roofs to the ground plane.
    const pt = patriotTarget({ x: tx, z: tz });
    const shot = takeShot(veh, W, veh.tgt);
    const from = muzzleOf(rec, veh, shot, _rk);
    const ok = CBZ.cityFireMissileAt(from.x, from.y, from.z, pt,
      { byPlayer: true, site: "armor:mlrs", fxKind: "rpg", dir: tubeDir(veh) });
    if (!ok) {
      W.n--; Rp.t = 0.12;                         // pool full: the next tube waits a beat
      if ((Rp.retries = (Rp.retries || 0) + 1) >= 20) cancelLaunch(rec, "Launch failed");
      return;
    }
    Rp.retries = 0;
    rigFire(veh, shot, from);
    W.ammo--;
    Rp.k++;
    if (Rp.k === 1 && CBZ.cityCrime) { try { CBZ.cityCrime(200, { x: rec.pos.x, z: rec.pos.z, type: "missile-launch" }); } catch (e) {} }
    Rp.t = MLRS_RIPPLE_GAP;
    if (R && R.left <= 0) R.reT = 0;                    // nothing comes out of nowhere: the second truck brings it
    if (Rp.k >= salvo || R.left <= 0 || W.ammo <= 0) { cancelLaunch(rec); rec.fireCD = 0.8; }
    if (CBZ.shake) { try { CBZ.shake(0.3); } catch (e) {} }
  }

  function cancelLaunch(rec, reason) {
    rec._pendingLaunch = rec._ripple = null;
    rec._autoBrake = false;
    if (reason) flashLauncherHud(reason, 2, true);
  }

  CBZ.cityPatriotAudit = function () {
    const trucks = props.filter(function (v) { return v && v.kind === "patriot"; });
    const flight = CBZ.cityPatriotMissileAudit ? CBZ.cityPatriotMissileAudit() : null;
    let tubes = 0, visibleRounds = 0;
    for (let i = 0; i < trucks.length; i++) {
      const rig = rigOf(trucks[i]);
      if (!rig) continue;
      tubes += Array.isArray(rig.loaded) ? rig.loaded.length : 0;
      visibleRounds += typeof rig.left === "number" ? rig.left : 0;
    }
    return {
      flag: !CBZ.CONFIG || CBZ.CONFIG.PATRIOT_V1 !== false,
      trucks: trucks.length, tubes: tubes, visibleRounds: visibleRounds,
      commanding: !!(armor && armor.kind === "patriot"),
      hasMapTarget: !!launcherTarget(armor), launches: flight ? flight.launches : 0,
      impacts: flight ? flight.impacts : 0, sharedPool: !!(flight && flight.sharedPool),
    };
  };

  // ---- ARMOR RUN-OVER & VEHICLE CRUSH SWEEP ---------------------------------
  // A 65-ton tracked M1A2 Abrams (or armored IFV/APC/MRAP) crushes soldiers,
  // pedestrians, cops, crowds, wildlife, and civilian vehicles effortlessly
  // under its footprint — far lower lethal speed than a road car, zero dead-
  // stopping on people, and plowing right through / flattening road cars.
  const _crImp = { fromX: 0, fromZ: 0, force: 14, fling: 6, byPlayer: true };
  function armorCrushSweep(rec, dt, omega) {
    const sp = Math.abs(rec.v || 0);
    const pivoting = Math.abs(omega || 0) > 0.35;
    if (sp < 0.7 && !pivoting) return;
    const isHeavy = rec.kind === "tank" || (rec.footW || 0) >= 3.1;
    const hw = Math.max(1.4, (rec.footW || 3.4) * 0.52);
    const hl = Math.max(2.4, (rec.footL || 6.8) * 0.52);
    const fx = Math.sin(rec.heading || 0), fz = Math.cos(rec.heading || 0);
    const rx = fz, rz = -fx;
    const sgn = (rec.v || 0) < 0 ? -1 : 1;
    const maxR = Math.hypot(hw, hl) + 1.0;
    const maxR2 = maxR * maxR;
    const nowMs = CBZ.now || Date.now();
    let bodyHits = 0;

    // 1. ArmyRealm / battle soldiers (Fort Brandt & city war forces)
    if (CBZ.cityWar && CBZ.cityWar.runOver) {
      try {
        bodyHits += CBZ.cityWar.runOver(rec.pos.x, rec.pos.z, rec.heading || 0, hw, hl,
          rec.v || (pivoting ? 1.5 : 0), { byPlayer: true, heavy: isHeavy, pivoting: pivoting });
      } catch (e) {}
    }

    // 2. City peds (including Fort Brandt garrison sentries, Defence HQ guards, citizens)
    const pedLethal = isHeavy ? 1.15 : 3.2;
    const peds = CBZ.cityPedsNear?.() || CBZ.cityPeds;
    if (peds && peds.length) {
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        if (!p || p.dead || p.inCar || !p.pos) continue;
        const dx = p.pos.x - rec.pos.x, dz = p.pos.z - rec.pos.z;
        if (dx * dx + dz * dz > maxR2 || Math.abs((p.pos.y||0)-(rec.pos.y||0))>2.4) continue;
        const along = dx * fx + dz * fz, lat = dx * rx + dz * rz;
        if (Math.abs(along) > hl + 0.38 || Math.abs(lat) > hw + 0.38) continue;
        if ((p._tankHitUntil || 0) > nowMs) continue;
        p._tankHitUntil = nowMs + 750;
        if (sp >= pedLethal || (isHeavy && pivoting)) {
          _crImp.fromX = rec.pos.x; _crImp.fromZ = rec.pos.z;
          _crImp.force = 12 + sp * 0.6; _crImp.fling = 4.5 + sp * 0.35;
          if (CBZ.cityKillPed) { try { CBZ.cityKillPed(p, _crImp, "run over"); } catch (e) {} }
        } else {
          p.ko = Math.max(p.ko || 0, 2.5);
          if (CBZ.body && CBZ.body.hit) CBZ.body.hit(p, { fromX: rec.pos.x, fromZ: rec.pos.z, force: 10 + sp * 0.6, knockdown: true });
        }
        bodyHits++;
      }
    }
    const meds = CBZ.cityMedics;
    if (meds && meds.length) {
      for (let i = 0; i < meds.length; i++) {
        const m = meds[i];
        if (!m || m.dead || m.inCar || !m.pos) continue;
        const dx = m.pos.x - rec.pos.x, dz = m.pos.z - rec.pos.z;
        if (dx * dx + dz * dz > maxR2 || Math.abs((m.pos.y||0)-(rec.pos.y||0))>2.4) continue;
        const along = dx * fx + dz * fz, lat = dx * rx + dz * rz;
        if (Math.abs(along) > hl + 0.38 || Math.abs(lat) > hw + 0.38) continue;
        if ((m._tankHitUntil || 0) > nowMs) continue;
        m._tankHitUntil = nowMs + 750;
        if (sp >= pedLethal || (isHeavy && pivoting)) {
          _crImp.fromX = rec.pos.x; _crImp.fromZ = rec.pos.z;
          _crImp.force = 12 + sp * 0.6; _crImp.fling = 4.5 + sp * 0.35;
          if (CBZ.cityKillPed) { try { CBZ.cityKillPed(m, _crImp, "run over"); } catch (e) {} }
        } else {
          m.ko = Math.max(m.ko || 0, 2.5);
          if (CBZ.body && CBZ.body.hit) CBZ.body.hit(m, { fromX: rec.pos.x, fromZ: rec.pos.z, force: 10 + sp * 0.6, knockdown: true });
        }
        bodyHits++;
      }
    }

    // 3. Police & SWAT
    const cops = CBZ.cityCops;
    if (cops && cops.length) {
      for (let i = 0; i < cops.length; i++) {
        const c = cops[i];
        if (!c || c.dead || !c.pos) continue;
        const dx = c.pos.x - rec.pos.x, dz = c.pos.z - rec.pos.z;
        if (dx * dx + dz * dz > maxR2 || Math.abs((c.pos.y||0)-(rec.pos.y||0))>2.4) continue;
        const along = dx * fx + dz * fz, lat = dx * rx + dz * rz;
        if (Math.abs(along) > hl + 0.38 || Math.abs(lat) > hw + 0.38) continue;
        if ((c._tankHitUntil || 0) > nowMs) continue;
        c._tankHitUntil = nowMs + 750;
        if (CBZ.cityHurtCop) {
          try {
            CBZ.cityHurtCop(c, (sp >= pedLethal || (isHeavy && pivoting)) ? 300 : 55, {
              fromX: rec.pos.x, fromZ: rec.pos.z, force: 12 + sp * 0.5, fling: 5 + sp * 0.3, byPlayer: true,
            });
          } catch (e) {}
        }
        bodyHits++;
      }
    }

    // 4. Instanced ambient crowds
    if (sp >= 1.2 && CBZ.crowds && CBZ.crowds.runOver) {
      try {
        const n = CBZ.crowds.runOver(rec.pos.x, rec.pos.z, Math.max(hw, hl * 0.65), Math.max(sp, isHeavy ? 18 : sp), { byPlayer: true });
        if (n > 0) bodyHits += n;
      } catch (e) {}
    }

    // 5. Wildlife
    const wl = CBZ.cityWildlife;
    if (wl && wl.length && CBZ.cityWildlifeCarHit) {
      for (let i = 0; i < wl.length; i++) {
        const an = wl[i];
        if (!an || an.dead || an.ridden || !an.pos) continue;
        const dx = an.pos.x - rec.pos.x, dz = an.pos.z - rec.pos.z;
        if (dx * dx + dz * dz > (maxR + 2) * (maxR + 2)) continue;
        const along = dx * fx + dz * fz, lat = dx * rx + dz * rz;
        const ar = 0.6 + ((an.species && an.species.scale) || 1) * 0.55;
        if (Math.abs(along) > hl + ar || Math.abs(lat) > hw + ar) continue;
        if ((an._tankHitUntil || 0) > nowMs) continue;
        an._tankHitUntil = nowMs + 800;
        try {
          CBZ.cityWildlifeCarHit(an, {
            v: Math.max(sp, isHeavy ? 22 : sp * 1.4), vx: fx * rec.v, vz: fz * rec.v,
            lethal: pedLethal, fromX: rec.pos.x, fromZ: rec.pos.z, by: null,
          });
        } catch (e) {}
        bodyHits++;
      }
    }

    if (bodyHits > 0) {
      if (CBZ.shake) CBZ.shake(isHeavy ? 0.14 : 0.2);
      if (CBZ.sfx) { try { CBZ.sfx("ko", { volume: 0.72, pitch: 0.78 }); } catch (e) {} }
      if (CBZ.cityCrime) { try { CBZ.cityCrime(isHeavy ? 50 : 35, { x: rec.pos.x, z: rec.pos.z, type: "vehicular-assault" }); } catch (e) {} }
    }

    shoveCars(rec, dt, omega, true);
  }

  /* CARS ARE NOT WALLS TO TWENTY TONNES, and not air either: they are shoved aside, dented, and under a tank they are
     flat. Yours does it, and so does every truck and tank of the army (city/armyrealm.js): theirs drove through the
     parked cars as if nothing stood there. rec: { pos, heading, v, footW, footL, kind } */
  function shoveCars(rec, dt, omega, byPlayer) {
    const sp = Math.abs(rec.v || 0), isHeavy = rec.kind === "tank" || (rec.footW || 0) >= 3.1, hw = Math.max(1.4, (rec.footW || 3.4) * 0.52), hl = Math.max(2.4, (rec.footL || 6.8) * 0.52);
    const fx = Math.sin(rec.heading || 0), fz = Math.cos(rec.heading || 0), rx = fz, rz = -fx, sgn = (rec.v || 0) < 0 ? -1 : 1, maxR = Math.hypot(hw, hl) + 1.0, nowMs = CBZ.now || Date.now();
    // 6. Vehicles (CBZ.cityCars) — a 65-ton tank plows right through, crushes,
    //    flattens, and shoves road cars aside without dead-stopping.
    const cars = CBZ.cityCars;
    if (cars && cars.length) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (!c || c.player || !c.pos || c === rec.self || CBZ.landingCraft?.onDeck(c, rec)) continue;
        const cd = c.dims || {};
        const cw = (cd.width || 2.0) * 0.5, cl = (cd.length || 4.4) * 0.5;
        const reach = maxR + Math.max(cw, cl) + 0.5;
        const dx = c.pos.x - rec.pos.x, dz = c.pos.z - rec.pos.z;
        if (dx * dx + dz * dz > reach * reach) continue;
        const along = dx * fx + dz * fz, lat = dx * rx + dz * rz;
        const pad = Math.min(cw, cl) * 0.85;
        if (Math.abs(along) > hl + pad || Math.abs(lat) > hw + pad) continue;

        const pushLat = lat >= 0 ? 1 : -1;
        // Wake instanced proxy cars BEFORE pushing/deforming so the real mesh moves & crushes
        const doImpact = (c._tankCrushUntil || 0) <= nowMs;
        if (doImpact) {
          c._tankCrushUntil = nowMs + 420;
          const crushDmg = isHeavy ? (48 + sp * 5.2) : (24 + sp * 3.0);
          if (CBZ.cityDamageCar && !c.dead) {
            try { CBZ.cityDamageCar(c, crushDmg, { crash: true, crumple: true, byPlayer: byPlayer, _wedgeHit: true }); } catch (e) {}
          }
        }
        const ovX = (hw + pad) - Math.abs(lat);
        const ovZ = (hl + pad) - Math.abs(along);
        let px = 0, pz = 0;
        if (ovX < ovZ) { px = rx * pushLat * ovX * 0.85; pz = rz * pushLat * ovX * 0.85; }
        else { px = fx * (along >= 0 ? 1 : -1) * ovZ * 0.85; pz = fz * (along >= 0 ? 1 : -1) * ovZ * 0.85; }
        c.pos.x += px; c.pos.z += pz;
        const shove = Math.max(isHeavy ? 7.5 : 4.5, sp * (isHeavy ? 1.15 : 0.85));
        const svx = fx * sgn * shove * 0.85 + rx * pushLat * shove * 0.55;
        const svz = fz * sgn * shove * 0.85 + rz * pushLat * shove * 0.55;
        c.vx = svx; c.vz = svz;
        c.v = Math.hypot(svx, svz) * ((svx * Math.sin(c.heading || 0) + svz * Math.cos(c.heading || 0)) >= 0 ? 1 : -1);
        c.heading = (c.heading || 0) + pushLat * (isHeavy ? 0.12 : 0.06) * Math.min(1, dt * 15);
        if (c.group) {
          c.group.position.set(c.pos.x, c.pos.y || 0, c.pos.z);
          c.group.rotation.y = c.heading;
        }

        if (!doImpact) continue;
        if (CBZ.cityCarImpact && c.group) {
          try {
            CBZ.cityCarImpact(c,
              { x: (c.pos.x + rec.pos.x) * 0.5, y: (c.pos.y || 0) + 0.9, z: (c.pos.z + rec.pos.z) * 0.5 },
              { x: fx * sgn, y: -0.35, z: fz * sgn },
              isHeavy ? (8.5 + sp * 0.55) : (4.5 + sp * 0.35),
              { r: 1.7 });
          } catch (e) {}
        }
        if (isHeavy && c.group && c.group.scale) {
          c._tankCrushed = Math.min(1, (c._tankCrushed || 0) + 0.28);
          c.group.scale.y = Math.max(0.46, 1 - c._tankCrushed * 0.52);
          c.group.scale.x = 1 + c._tankCrushed * 0.14;
        }
        if (isHeavy && c._tankCrushed >= 0.85 && !c.dead && CBZ.cityCarIgnite) {
          try { CBZ.cityCarIgnite(c, true, { fuse: 1.4 }); } catch (e) {}
        }
        if (CBZ.bulletImpact) {
          try {
            CBZ.bulletImpact(
              { x: (c.pos.x + rec.pos.x) * 0.5, y: (c.pos.y || 0) + 1.0, z: (c.pos.z + rec.pos.z) * 0.5 },
              { x: rx * pushLat, y: 0.4, z: rz * pushLat },
              { kind: "spark", power: 1.2 });
          } catch (e) {}
        }
        if (CBZ.sfx) { try { CBZ.sfx("armor_hit", byPlayer ? { volume: 0.85, pitch: 0.65 } : { volume: 0.85, pitch: 0.65, ghost: true, dist: CBZ.player && CBZ.player.pos ? Math.hypot(CBZ.player.pos.x - rec.pos.x, CBZ.player.pos.z - rec.pos.z) : 60 }); } catch (e) {} }
        if (byPlayer && CBZ.shake) CBZ.shake(isHeavy ? 0.24 : 0.34);
        // 65-ton tank barely feels a road car
        rec.v *= isHeavy ? 0.95 : 0.85;
      }
    }
  }
  CBZ.cityHullShove = shoveCars;

  /* A HOUSE IN THE WAY. The hull against a wall used to stand there with its
     tracks turning; now its weight and its speed go into the wall
     (structural.js ram -> collapse.js): it comes through, slower, or the wall
     holds it. The house ahead, and the one the gun has been lying on for half
     a second, are cut beforehand so they open at the touch. */
  const _meet = { x: 0, y: 0, z: 0, nx: 0, nz: 1, kg: 0, v: 0, E: null, F: null, w: 3, h: 2.6, slip: 0, own: true, push: 4 };
  function kgOf(rec) { const V = unitOf(rec), m = V && V.def && V.def.stats && V.def.stats.mass; return m > 0 ? (m < 200 ? m * 1000 : m) : rec.kind === "tank" ? 62000 : 18000; }
  function throughWalls(rec, fx, fz, dt, throttle) {
    const S = CBZ.structure, ST = CBZ.standing;
    if (!S || !ST) return;
    const hit = rec._wallHit, sg = rec.v < 0 ? -1 : 1, dx = fx * sg, dz = fz * sg, v = Math.abs(rec.v);
    rec._ramT = (rec._ramT || 0) - dt;
    if (hit && hit.count && v > 0.15 && -(hit.nx * dx + hit.nz * dz) > 0.45) {
      // (a post at every frame it touches one, a wall it leans on ten times a second)
      const c = hit.col, post = c && c.give && !c.give.mat;
      if (post || rec._ramT <= 0) {
        if (!post) rec._ramT = 0.09;
        const l = (rec.footL || 7) * 0.5, H = _meet;
        H.x = post ? hit.px : rec.pos.x + dx * l; H.y = rec.pos.y; H.z = post ? hit.pz : rec.pos.z + dz * l; H.nx = dx; H.nz = dz; H.kg = kgOf(rec); H.v = v; H.w = rec.footW || 3; H.h = (rec.dims && rec.dims.height) || 2.6; H.E = null;
        let k = null; try { k = ST.meet(c, H); } catch (e) { k = null; }
        if (k && !k.wait) { rec.v *= k.keep; if (CBZ.shake && k.keep < 0.985) CBZ.shake(Math.min(0.9, 0.15 + (1 - k.keep) * 4)); }
        else if (!k && !(c && c.pushProp)) rec.v *= 0.8;                     // it holds: the hull is stopped, the engine leans on it
      }
    }
    rec._cutT = (rec._cutT || 0) - dt;
    if (rec._cutT > 0) return;
    rec._cutT = 0.3;
    if (v > 1.5) { S.aimAt(rec.pos.x, rec.pos.y + 1.2, rec.pos.z, dx, 0, dz, 10 + v * 3); return; }
    const p = fireMode(weaponOf(rec)) === "cannon" ? armorCrosshairPoint(rec, _aimPt) : null;
    if (!p) return;
    const L = S.lotAt ? S.lotAt(p.x, p.z, 1) : null;
    if (L && L === rec._laid) S.aimAt(rec.pos.x, rec.pos.y + 2.2, rec.pos.z, p.x - rec.pos.x, p.y - rec.pos.y - 2.2, p.z - rec.pos.z, 330);
    rec._laid = L;
  }

  // ---- the ground-drive integration. Order 11.6 = just past the car sim (11)
  //      and before the aircraft sim (12). Owns rec.group + the player transform
  //      while armor is set. Zero per-frame allocation (scratch is hoisted).
  /* SHE HAS AN ENGINE. Whoever drove a tank or a launcher drove in silence: the car's own voice (systems/carsound.js), as
     a diesel, through five gears. */
  const HEAR = { voice: "diesel", rev: 0, throttle: 0, v: 0, gear: 1, shifted: false, skid: 0, scrape: 0, tone: 0.96, open: 0.35 };
  function hear(rec, T, throttle) {
    const A = CBZ.carAudio; if (!A || !A.drive || (unitOf(rec) || {}).dead) return; const v = Math.abs(rec.v || 0), p = Math.min(0.999, v / (T.top || 18)) * 5, n = 1 + (p | 0);
    HEAR.shifted = n > HEAR.gear; HEAR.gear = n; HEAR.v = v; HEAR.throttle = Math.abs(throttle); HEAR.rev = Math.min(1, 0.17 + (n === 1 ? 0.55 * p : 0.22 + 0.42 * (p - n + 1)) + 0.08 * HEAR.throttle); try { A.drive(HEAR); } catch (e) {}
  }
  CBZ.onUpdate(11.6, function (dt) {
    if (!armor) return;
    const P = CBZ.player;
    const rec = armor;
    // SAFETY: if the world left "playing"/city, or the player died, force out so
    // a second system never inherits a half-owned player. (death.js takes over on
    // the ground.) Same fail-safe the aircraft sim uses for P.dead.
    if (!P || !activeCtx() || !inWorld(rec) || P.dead) { exitArmor(); return; }
    // also bail if a sibling somehow grabbed the player for a car/plane
    if (P._vehicle || P._aircraft) { closeLauncherBoard(); cancelLaunch(rec); armor = null; P.driving = false; return; }

    const k = CBZ.keys || {};
    const T = rec._tune || armorTuning(rec);

    // throttle / brake — mirror the car: W accel, S brakes then reverses
    let throttle = 0;
    if (k["w"]) throttle += 1;
    if (k["s"]) throttle -= 1;
    // a track off, or burning through: she stands where she stands
    const V0 = unitOf(rec), stuck = !!V0 && (V0.vs.mobility || rec.fuse > 0); if (V0) { burn(rec, V0, dt); if (!(rec.fuse > 0)) hurtLook(rec, V0, dt); } if (rec._loading) { throttle = 0; rec.v = 0; } if (stuck) { throttle = 0; rec.v *= Math.max(0, 1 - dt * 3); }
    // Driving away manually cancels any queued launcher firing or active ripple
    // so rockets never fire sideways out of a stowing pod.
    if (throttle !== 0 && (rec._pendingLaunch || rec._ripple || rec._autoBrake)) cancelLaunch(rec);
    if (throttle > 0) {
      if (rec.v < 0) rec.v += T.brake * dt;
      else rec.v += T.accel * dt * (1 - Math.min(0.7, rec.v / T.top));
    } else if (throttle < 0) {
      if (rec.v > 0.4) rec.v -= T.brake * dt;
      else rec.v -= T.accel * 0.6 * dt;
    } else if (rec._autoBrake || rec._pendingLaunch || rec._ripple) {
      // smooth auto-brake to a full stop for emplacement / pod laying
      const dec = T.brake * 1.6 * dt;
      if (Math.abs(rec.v) <= Math.max(0.25, dec)) rec.v = 0;
      else rec.v -= Math.sign(rec.v) * dec;
    } else {
      // coast-down
      if (rec.v > 0) rec.v = Math.max(0, rec.v - T.drag * dt * Math.max(1, rec.v));
      else if (rec.v < 0) rec.v = Math.min(0, rec.v + T.drag * dt * Math.max(1, -rec.v));
    }
    rec.v = Math.max(-T.rev, Math.min(T.top, rec.v));

    // steering — A/D rotate the HULL heading (tracked vehicle: turns in place at
    // low speed, a touch tighter the faster the tracks spin)
    let steer = 0;
    if (k["a"]) steer += 1;
    if (k["d"]) steer -= 1;
    if (stuck) steer = 0;
    if (T.wheels) {
      // the front wheels come round in their own time, the truck follows them as it rolls
      const q = T.wheels, want = steer * q.lock * (Math.abs(rec.v) < 9 ? 1 : 9 / Math.abs(rec.v));
      rec._lock = (rec._lock || 0) + Math.max(-1.1 * dt, Math.min(1.1 * dt, want - (rec._lock || 0)));
      let w = rec.v * Math.tan(rec._lock) / q.base; const lim = q.grip / Math.max(2, Math.abs(rec.v)); w = Math.max(-lim, Math.min(lim, w));
      rec.heading += w * dt;
    } else if (steer) {
      const spd = Math.abs(rec.v);
      const rate = T.turn * (0.55 + 0.45 * Math.min(1, spd / 6));    // some turn even when crawling
      rec.heading += steer * rate * dt * (rec.v < 0 ? -1 : 1);
    }

    // integrate position along the hull heading, then collide + clamp to the world
    const fx = Math.sin(rec.heading), fz = Math.cos(rec.heading);
    rec.pos.x += fx * rec.v * dt;
    rec.pos.z += fz * rec.v * dt;
    if (CBZ.cityCollideVehicle) { try { CBZ.cityCollideVehicle(rec); } catch (e) {} }
    throughWalls(rec, fx, fz, dt, throttle);
    clampToCity(rec.pos, rec.footW * 0.5);
    const gy = floorY(rec.pos.x, rec.pos.z, rec.pos.y);
    rec.pos.y = gy;
    rec.group.position.set(rec.pos.x, gy, rec.pos.z);
    rec.group.rotation.set(0, rec.heading, 0);

    const veh = unitOf(rec), rig = veh && veh.rig;
    const omega = dt > 0 ? wrapA(rec.heading - (rec._lastHeading == null ? rec.heading : rec._lastHeading)) / dt : 0;
    rec._lastHeading = rec.heading;
    armorCrushSweep(rec, dt, omega);
    const W = weaponOf(rec), mode = fireMode(W);

    // AIM. A turret tracks the exact 3D point under the center crosshair so the
    // gun barrel visibly aligns with where your shot will land (falls back to
    // camera yaw/pitch if no camera is ready).
    if (rig && rig.turret && rig.aimTurret && CBZ.cam && (mode === "cannon" || mode === "autocannon" || mode === "mg")) {
      let rel, el;
      const pt = armorCrosshairPoint(rec, _aimPt);
      if (pt) {
        const tx = pt.x - rec.pos.x, ty = pt.y - (rec.pos.y + 2.2), tz = pt.z - rec.pos.z;
        const hd = Math.hypot(tx, tz) || 0.01;
        rel = wrapA(Math.atan2(tx, tz) - rec.heading);
        el = Math.max(-0.22, Math.min(0.65, Math.atan2(ty, hd)));
      } else {
        const def = CBZ.CAM_DEFAULT_PITCH != null ? CBZ.CAM_DEFAULT_PITCH : 0.46;
        rel = wrapA(CBZ.cam.yaw + Math.PI - rec.heading);
        el = (def - (CBZ.cam.pitch || 0)) * 0.9;
      }
      try { rig.aimTurret(rel, el, dt); } catch (e) {}
      veh.tur.yaw = rig.turret.rotation ? rig.turret.rotation.y : rel;
      veh.tur.elev = el;
    } else {
      // Launchers: the rack slews to its mark and stands up to fire.
      if (rig && rig.aimLauncher && mode === "patriot") {
        let t = null;
        if (rec._pendingLaunch && rec._pendingLaunch.kind === "patriot") {
          t = rec._pendingLaunch.target;
          const m = veh._mark || (veh._mark = { pos: new THREE.Vector3(), dead: false, air: false });
          m.pos.set(t.x, t.y, t.z);
          veh.tgt = m;
        } else {
          t = patriotMark(rec, veh);
        }
        if (t) { try { rig.aimLauncher(wrapA(Math.atan2(t.x - rec.pos.x, t.z - rec.pos.z) - rec.heading), 0, dt); } catch (e) {} }
      } else if (rig && rig.aimLauncher && mode === "mlrs") {
        const aim = rec._ripple ? rec._ripple.aim
          : (rec._pendingLaunch && rec._pendingLaunch.kind === "mlrs") ? rec._pendingLaunch.aim
            : mlrsAimPoint(rec, W);
        if (aim) {
          mlrsMark(rec, veh, aim);
          try { rig.aimLauncher(wrapA(Math.atan2(aim.x - rec.pos.x, aim.z - rec.pos.z) - rec.heading), 0, dt); } catch (e) {}
        }
      }
      if (CBZ.cam && CBZ.lerpAngle && Math.abs(rec.v) > 0.3 && mode !== "mlrs" &&
          !(CBZ.camRecenterSuspended && CBZ.camRecenterSuspended())) {
        // no turret: frame it like a car — ease the chase cam back BEHIND the
        // hull while it rolls (CLAUDE.md: recenter writers respect
        // camRecenterSuspended, so a deliberate glance is never fought).
        CBZ.cam.yaw = CBZ.lerpAngle(CBZ.cam.yaw, rec.heading + Math.PI, 1 - Math.pow(0.2, dt));
      }
    }

    // THE MACHINE MOVES WITH ITSELF: its own animate (tracks and wheels roll
    // by the distance, front axles steer, the springs work over the real
    // ground, the launcher emplaces when it stands still, the crew at their
    // posts), on the battle's hull record.
    if (veh) {
      veh.h = veh.yaw = veh.heading = rec.heading;
      veh.ds.v = veh.speed = rec.v; veh.ds.w = omega; veh.ds.steer = T.wheels ? -rec._lock : steer; veh.ds.throttle = throttle;
      if (CBZ.cityAnimateUnit) CBZ.cityAnimateUnit(veh, dt);
      hear(rec, T, throttle);
      // beside the ammunition truck, standing still, and empty: its crane begins
      if (W && (mode === "mlrs" || mode === "patriot") && rig && typeof rig.left === "number") {
        W.ammo = rig.left;
        if (!rec._loading && !rec._ripple && !rec._pendingLaunch && Math.abs(rec.v) < 0.2 && !(rec.fireCD > 0) && CBZ.ammoTruck) CBZ.ammoTruck.tend(rec);
      }
    }

    // A timer can abort an order, never force a launch from a misaligned rack.
    const order = rec._pendingLaunch || rec._ripple;
    if (order) {
      const target = order.aim || order.target;
      const why = launcherIssue(rec, order.W, true) || aimIssue(rec, W, target.x, target.z);
      if (why) cancelLaunch(rec, why);
      else if (rec._pendingLaunch && Math.abs(rec.v) < 0.35) {
        if (!(rec.fireCD > 0) && rig.canFire(W.shot)) {
          rec._pendingLaunch = null;
          rec._autoBrake = false;
          if (order.kind === "patriot") firePatriot(rec, W, { laid: true, target: order.target });
          else beginMlrsRipple(rec, W, order.aim);
        } else if ((order.t += dt) > 9) cancelLaunch(rec, "Launcher obstructed");
      }
    }

    // bursts and ripples run on the sim clock, one round per beat
    if (rec._burst && veh) {
      rec._burst.t -= dt;
      while (rec._burst && rec._burst.t <= 0) {
        burstRound(rec, veh, rec._burst);
        rec._burst.left--;
        if (rec._burst.left <= 0) rec._burst = null;
        else rec._burst.t += rec._burst.gap;
      }
    }
    if (rec._ripple && veh) {
      rec._ripple.t -= dt;
      if (rec._ripple.t <= 0 && rig.canFire(W.shot)) rippleStep(rec, veh);
      else if (rec._ripple.t < -3) cancelLaunch(rec, "Launcher obstructed");
    }

    if (rec.fireCD > 0) rec.fireCD = Math.max(0, rec.fireCD - dt);
    drawLauncherHud(rec, dt);

    // own the player transform so physics (bails on P.driving) + the chase-cam
    // (follows player.pos + cam.yaw) both track the hull. The chase cam steers
    // its OWN framing off cam.yaw which the mouse drives, so we leave cam.yaw to
    // the player (it doubles as the turret aim) — a GTA tank: hull by A/D, aim by
    // mouse, camera behind the hull's general facing via the lazy cam follow.
    P.pos.set(rec.pos.x, gy, rec.pos.z);
    P.speed = Math.abs(rec.v);
    P.vy = 0; P.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.position.copy(P.pos);
      CBZ.playerChar.group.visible = false;
    }
  });

  // ============================================================
  //  RESET — chain onto CBZ.cityVehiclesReset (mode.js fires it on every fresh
  //  run) so a new run drops us out of any armor. The island itself is persistent
  //  across city/prison hand-offs, so its boardable records must remain registered;
  //  otherwise the one-shot island registrars have nothing to hand back and the
  //  airport fleet becomes scenery after the first reset. Prune only records whose
  //  world group was actually removed by a landmass rebuild.
  // ============================================================
  function teardown() {
    hideLauncherHud();
    closeLauncherBoard();
    if (armor) {
      const P = CBZ.player;
      if (P) { P.driving = false; P._aircraft = null; }
      if (_restoreChar && CBZ.playerChar && CBZ.playerChar.group && P) CBZ.playerChar.group.visible = !P.dead;
      cancelLaunch(armor);
      try { restoreParkedCollider(armor); } catch (e) {}  // hull solidifies where the run left it
      armor = null; _restoreChar = false;
    }
    for (let i = props.length - 1; i >= 0; i--) {
      const rec = props[i];
      if (!rec || !rec.group || !rec.group.parent) props.splice(i, 1);
    }
  }
  CBZ.cityMilitaryVehiclesReset = teardown;

  function bindResetChain() {
    if (CBZ.cityVehiclesReset && !CBZ.cityVehiclesReset._milVehWrapped) {
      const orig = CBZ.cityVehiclesReset;
      const wrapped = function () { try { teardown(); } catch (e) {} return orig.apply(this, arguments); };
      // WRAPPER DISCIPLINE (CLAUDE.md): carry EVERY `*Wrapped` marker forward.
      // Without this, whichever sibling wrapped cityVehiclesReset before us
      // lost its own idempotence guard and re-wrapped on the next retry tick,
      // stacking a fresh layer of the same reset every few frames.
      for (const k in orig) if (k.endsWith("Wrapped")) wrapped[k] = orig[k];
      wrapped._milVehWrapped = true;
      CBZ.cityVehiclesReset = wrapped;
      return true;
    }
    return false;
  }
  // vehicles.js may load before or after us; try now, else on the first ticks,
  // and also retry the interaction wire-in (the registry exists by load order,
  // but guard anyway so a different load order still wires cleanly).
  wireInteraction();
  if (!bindResetChain() || !wireInteraction._done) {
    CBZ.onUpdate(14.6, function () {
      if (!CBZ.cityVehiclesReset || !CBZ.cityVehiclesReset._milVehWrapped) bindResetChain();
      if (!wireInteraction._done) wireInteraction();
    });
  }

  // ordnance-bus adoption, declared at LOAD (CBZ.blastAudit()).
  (CBZ.ordnanceBusSites = CBZ.ordnanceBusSites || []).push("armor:tank-fallback");

  // WALK-IN HOLD adoption (city/vehicle_hold.js), the CBZ.heliFleet pattern: a
  // fleet owner pushes ONE census function and every hold in the world — this
  // cargo plane's, the semi's trailer when that wave lands — can strap any of
  // its machines down. No per-vehicle registration, no trigger volumes, no
  // state of our own. Feature-detected; without the file this line is inert.
  // ============================================================
  //  CANONICAL SPAWNER FOR OWNED / STORED MILITARY UNITS & CIVIL AIRCRAFT
  //  Used by storage.js (restoring tanks, APCs, jets, bombers, airliners,
  //  and helicopters inside owned hangars/garages) AND Carvana (delivering
  //  purchased heavy hardware or aircraft cleanly to the player or hangar).
  // ============================================================
  function kindForUnit(id, def) {
    if (id === "patriot_launcher") return "patriot";
    if (id === "m270_mlrs") return "mlrs";
    if (!def) return "tank";
    if (def.drive === "rotor") return "heli";
    if (def.domain === "air") return "plane";
    const arm = (def.stats && def.stats.armour) || {};
    if ((arm.front || 0) > 250 || /abrams|tank/i.test(id)) return "tank";
    return "ground";
  }
  function makeUnitRec(made, x, z, heading, opts) {
    opts = opts || {};
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (!made || !made.group || !root) return null;
    const grp = made.group, rotY = heading || 0;
    const gy = opts.y != null ? opts.y : floorY(x, z, 0.5);
    grp.position.set(x, gy, z);
    grp.rotation.set(0, rotY, 0);
    if (made.veh) made.veh.h = made.veh.yaw = made.veh.heading = rotY;
    grp.userData.dynamic = true;
    root.add(grp);
    const kind = kindForUnit(made.unitId, made.def);
    const bw = made.colliderW || made.footW || 3, bl = made.colliderL || made.footL || 5;
    const sideways = Math.abs(Math.sin(rotY)) > 0.5;
    const hx = (sideways ? bl : bw) * 0.5, hz = (sideways ? bw : bl) * 0.5;
    let solid = null;
    if (CBZ.colliders) {
      solid = { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, y0: gy, y1: gy + (made.height || 3), ref: null, veh: grp };
    }
    grp.userData.milKind = kind;
    grp.userData.milName = opts.name || made.name || made.unitId;
    if (made.aircraftDims) grp.userData.aircraftDims = made.aircraftDims;
    const rec = {
      group: grp, pos: grp.position, heading: rotY,
      kind: kind, model: { name: opts.name || made.name || made.unitId },
      unitId: made.unitId, unit: made,
      collider: solid, colliderW: made.colliderW || null, colliderL: made.colliderL || null,
      modelYawOffset: 0, groundOffset: 0,
      aircraftDims: made.aircraftDims || null,
      footW: made.footW || 3, footL: made.footL || 5,
      taken: false, destroyed: false, hot: !!opts.hot, reboard: true, owned: !opts.hot, nation: opts.nation || null,
    };
    if (made.unitId === "ah64_apache") rec.attackHeli = true;
    if (made.unitId === "a400m") {
      rec.cargoLifter = true; rec.airClass = "airliner"; rec.armed = false;
      rec.hold = CBZ.cityAtlasHold?.(rec, made);
      if (rec.hold && !rec.hold.inert) rec.collider = null;
    }
    if (rec.collider) {
      if (CBZ.colliderAdd) CBZ.colliderAdd(rec.collider);
      else { CBZ.colliders.push(rec.collider); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    }
    registerVehicle(rec);
    if (opts.onReady) { try { opts.onReady(rec); } catch (e) {} }
    return rec;
  }
  CBZ.citySpawnMilitaryUnit = function (unitId, x, z, heading, opts) {
    opts = opts || {};
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (!root) return null;
    // Civil aircraft branch (airframes.js / debugBuildAircraft)
    if (opts.civilAirframe) {
      const type = opts.civilAirframe;
      const gy = opts.y != null ? opts.y : floorY(x, z, 0.5);
      let grp = null, isHeli = false, yawOff = 0, name = opts.name || "Aircraft";
      if (type === "heli" || type === "vip") {
        isHeli = true;
        const AB = CBZ.debugBuildAircraft;
        // The armed heli builder returns an Apache when its unit is loaded.
        // A civilian purchase must stay civilian regardless of load order.
        const build = AB && (type === "vip" ? AB.vip : AB.civil);
        if (build) {
          try { grp = build({ name: name, pilot: false }); } catch (e) { grp = null; }
        }
        if (!grp && CBZ.airframes && CBZ.airframes.build) {
          try { grp = CBZ.airframes.build("heli", { variant: type === "vip" ? "vip" : "civil" }); } catch (e) { grp = null; }
        }
      } else if (CBZ.airframes && CBZ.airframes.build) {
        yawOff = -Math.PI / 2;
        try { grp = CBZ.airframes.build(type, { noseX: true }); } catch (e) { grp = null; }
      }
      if (!grp) return null;
      const belly = isHeli ? ((grp.userData && +grp.userData.belly) || 1.2) : 0;
      grp.position.set(x, gy + belly, z);
      grp.rotation.set(0, (heading || 0) + yawOff, 0);
      grp.userData.dynamic = true;
      grp.userData.milKind = isHeli ? "heli" : "plane";
      grp.userData.milName = name;
      root.add(grp);
      const dims = grp.userData.aircraftDims || null;
      const rec = {
        // (as everywhere in this file, the MODEL's yaw: without its offset a plane swung a quarter turn as you got in)
        group: grp, pos: grp.position, heading: (heading || 0) + yawOff,
        kind: isHeli ? "heli" : "plane", model: { name: name },
        civilian: true, airframeType: type,
        flightKind: isHeli ? "heli" : (type === "narrowbody" || type === "widebody" ? "airliner" : "privatejet"),
        modelYawOffset: yawOff, groundOffset: belly,
        aircraftDims: dims,
        footW: dims ? dims.length : (isHeli ? 3.6 : 12),
        footL: dims ? dims.span : (isHeli ? 11.5 : 12),
        taken: false, destroyed: false, hot: !!opts.hot, reboard: true, owned: !opts.hot,
      };
      registerVehicle(rec);
      if (opts.onReady) { try { opts.onReady(rec); } catch (e) {} }
      return rec;
    }
    const M = CBZ.milModels;
    if (!M) return null;
    if (M.has && M.has(unitId)) {
      let made = opts.made || null;       // (put together beforehand, in pieces: frontier/town_bases.js park)
      if (!made) try { made = M.build(unitId, { seed: Math.abs(Math.round(x * 7 + z * 13)) || 1, nation: opts.nation }); } catch (e) { made = null; }
      return makeUnitRec(made, x, z, heading, opts);
    }
    if (M.load) {
      M.load([unitId]).then(function () {
        if (!M.has || !M.has(unitId)) return;
        let made = null;
        try { made = M.build(unitId, { seed: Math.abs(Math.round(x * 7 + z * 13)) || 1, nation: opts.nation }); } catch (e) { made = null; }
        makeUnitRec(made, x, z, heading, opts);
      }).catch(function () {});
    }
    return null;
  };

  if (CBZ.vehicleHoldWatch) CBZ.vehicleHoldWatch(function () { return props; });
})();
