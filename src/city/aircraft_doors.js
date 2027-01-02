/* ============================================================
   city/aircraft_doors.js — ELEVATOR-GRAMMAR BOARDING for every flyable
   aircraft (owner ask: "look how elevators handle doors — the door opens,
   you see in, you walk in, it closes behind you; opening planes should
   work like that").

   The gold standard is city/elevators.js (real leaves, you WALK through
   the opening) and the airport airliner's walk-in cabin (island_airport.js
   panel + pending window). This module generalises that arc to the THEFT/
   BOARD paths that used to hard-teleport you into the pilot seat:

     militaryvehicles.js boardVehicle (hijack airliner / private jet /
     base jet / heli)  and  playeraircraft.js [F] board of the owned
     heli / Raptor.

   THE ARC (board):  walk → the player is guided to the door point while
   the door VISIBLY opens (airliner slide panel via island_airport's own
   easing, private-jet AIRSTAIR via its doorRig, fighter/heli CANOPY via a
   lift-and-slide on the tagged canopy mesh) and the lit interior shows
   through the opening → step: the player visibly steps IN through it →
   handover: only NOW does the flight controller take the craft (the same
   spawn/enter calls as before, same return semantics — the arc is internal
   choreography BEHIND the public APIs, which commit synchronously) → the
   door eases closed behind you.  Exit plays the reverse beats: door opens
   FIRST while you're still seated, you see out, then the normal exit puts
   you on the ground and the door closes once you clear it.

   SAFETY: the arc cancels cleanly (door shut, theft reverted via onFail)
   if the player dies, the mode changes, the craft is destroyed, or the
   player ends up in some other vehicle mid-walk. Everything is feature-
   detected; with CBZ.CONFIG.AIRCRAFT_DOOR_ARC=false every caller falls
   back to the exact old instant behaviour (one-line revert).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  if (CBZ.CONFIG && CBZ.CONFIG.AIRCRAFT_DOOR_ARC == null) CBZ.CONFIG.AIRCRAFT_DOOR_ARC = true;
  // A hijack fired from INSIDE the aircraft runs a short flight-deck beat
  // instead of replaying the whole walk-up (see alreadyAboard below). false =
  // the old unconditional arc, which marched the player back out of the plane.
  if (CBZ.CONFIG && CBZ.CONFIG.AIRCRAFT_DOOR_SKIP_WHEN_ABOARD == null) CBZ.CONFIG.AIRCRAFT_DOOR_SKIP_WHEN_ABOARD = true;

  function enabled() { return !CBZ.CONFIG || CBZ.CONFIG.AIRCRAFT_DOOR_ARC !== false; }
  // any vehicle world (config.js CBZ.VEHICLE_MODES), not only Gang City
  function inCity() { return !!(CBZ.game && (CBZ.vehicleModeOn ? CBZ.vehicleModeOn(CBZ.game.mode) : CBZ.game.mode === "city")); }

  let arc = null;          // the one live arc, or null

  // local (x,z) on a yaw-rotated group → world (matches island_airport math)
  function toWorld(grp, lx, lz) {
    const th = grp.rotation.y || 0, c = Math.cos(th), s = Math.sin(th);
    return { x: grp.position.x + lx * c + lz * s, z: grp.position.z - lx * s + lz * c };
  }

  // ---- door hardware discovery -------------------------------------------
  // Returns {kind, open(t), doorLocal:{x,z}, outLocal, inLocal, inY} for a
  // group. kind: "panel" (airliner slide — island_airport eases it off
  // rec._doorArcOpen), "stair" (private-jet airstair rig — same flag),
  // "canopy" (we animate the tagged canopy mesh), "ramp" (a walk-in cargo hold
  // — city/vehicle_hold.js owns the hardware and we drive its arc), "hatch"
  // (no mesh — a walk-up beat only).
  function doorSpec(rec, grp) {
    const ud = grp && grp.userData;
    // ---- RAMP: THE BACK OF THE AEROPLANE IS A DOOR -----------------------
    // The fifth kind, and the only one whose door is also a FLOOR. Everything
    // physical about it — the hinge, the easing, the walkable slope, the audio
    // — belongs to vehicle_hold.js; this file contributes only what it has
    // always contributed, which is the ORDER OF THE BEATS. That division is
    // the point: a semi-truck's tailgate will arrive with a hold and no code
    // of its own, and this branch will already know how to walk somebody
    // through it.
    const hold = (ud && ud.cargoHold) || (rec && rec.hold) || null;
    if (hold && hold._hold && hold._hold.ramp) {
      const H = hold._hold, R = H.ramp;
      const toeZ = R.sillZ + R.dir * R.len * Math.cos(R.openRx);
      return {
        kind: "ramp",
        hold: hold,
        noStair: true,                                // the ramp IS the stair
        doorLocal: { x: R.x, z: toeZ },
        outLocal: { x: R.x, z: toeZ + R.dir * 1.8 },  // stand off the toe, on the ground
        inLocal: { x: R.x, z: R.sillZ - R.dir * 1.4 },// one pace inside the aperture
        inY: (grp.position.y || 0) + H.floor.top,
      };
    }
    if (ud && ud.cabin && ud.cabin.panel) {
      const cab = ud.cabin;
      // the airframe publishes where you stand outside the door and the first
      // step inside it (city/airframes.js cabin spec, root frame)
      return {
        kind: "panel",
        doorLocal: { x: cab.doorX, z: cab.doorZ },
        outLocal: cab.doorOut || { x: cab.doorX, z: cab.doorZ - 1.6 },
        inLocal: cab.doorIn || { x: cab.doorX - 1.1, z: -0.6 },
        inY: (grp.position.y || 0) + (cab.floorTop || 0),
      };
    }
    if (ud && ud.doorRig && ud.doorRig.panel) {
      const rig = ud.doorRig;
      return {
        kind: "stair",
        doorLocal: { x: rig.doorX, z: rig.doorZ },
        outLocal: { x: rig.doorX, z: rig.doorZ - 1.5 },
        inLocal: { x: rig.doorX - 0.6, z: 0 },
        inY: null,                                  // jets aren't walk-in decks; step ends at the hull
      };
    }
    if (ud && ud.canopy && ud.canopySill) {
      // the airframe says where you climb in (the F-35: its port-side ladder)
      const S = ud.canopySill;
      return {
        kind: "canopy",
        doorLocal: { x: S.x, z: S.z },
        outLocal: { x: S.out != null ? S.out : S.x + 0.8 * Math.sign(S.x || 1), z: S.z },
        inLocal: { x: 0, z: S.z },
        inY: null,
      };
    }
    if (ud && ud.canopy) {
      const cz = ud.canopy.position ? ud.canopy.position.z : 0.9;
      return {
        kind: "canopy",
        doorLocal: { x: -1.3, z: cz },
        outLocal: { x: -2.1, z: cz },
        inLocal: { x: 0, z: cz },
        inY: null,
      };
    }
    return {
      kind: "hatch",
      doorLocal: { x: -2.0, z: 0 },
      outLocal: { x: -2.6, z: 0 },
      inLocal: { x: -0.6, z: 0 },
      inY: null,
    };
  }

  // canopy pose: t 0 closed → 1 open (lift + slide aft, reads as a popped hood)
  // ======================================================================
  //  THE AIRSTAIR (owner: "a whole animation for entering a plane, like for
  //  private planes the stairs coming down — we already have some animation
  //  for entering a plane but it looks glitchy").
  //
  //  BOTH halves of that are the same defect. The "step" beat eased the
  //  player's Y toward the cabin floor with an exponential, so you rose into
  //  the fuselage THROUGH THIN AIR — no stair, no ladder, nothing under your
  //  feet, and an ease that never quite arrives. It looked glitchy because it
  //  WAS: a body levitating up the side of an aeroplane.
  //
  //  A stair fixes the look and the bug in one move. Once there is a real ramp
  //  the climb stops being an ease toward a height and becomes a walk ALONG a
  //  surface — Y is a function of how far up the ramp you are, which lands
  //  exactly on the deck by construction and cannot float.
  //
  //  Built lazily, once per aircraft, parented to the door group so it rides
  //  every heading and taxi movement for free. Deploys by running out of
  //  the sill and swinging down about it (poseStair).
  // ======================================================================
  function buildStair(grp, spec) {
    if (!window.THREE || !grp) return null;
    const THREE = window.THREE;
    const cmat = CBZ.cmat || CBZ.mat;
    const drop = Math.max(0.9, (spec.inY != null ? spec.inY - (grp.position.y || 0) : 1.6));
    const run = drop * 1.25;                       // ~38 degrees, a real airstair rake
    const STAIR_STEPS = Math.max(5, Math.round(drop / 0.2));   // a real ~20 cm riser
    const W = 0.92;
    const g = new THREE.Group();
    // hinge at the door sill so the whole flight swings down from the doorway
    g.position.set(spec.doorLocal.x, drop, spec.doorLocal.z);
    // An integrated airstair, as the door of a jet carries one: closed
    // aluminium risers under ribbed treads with a yellow nosing, a stringer
    // PLATE each side (a solid trapezoid, the side you see from the apron),
    // round handrails on stanchions, a landing at the sill and a rubber foot
    // pad. Every part is baked into one geometry per material: four meshes.
    const rail = cmat(0xc4cad0), tread = cmat(0x3a4046), skin = cmat(0xa9b1b9), nose = cmat(0xd9b21f);
    const ang = Math.atan2(drop, run), len = Math.hypot(drop, run);
    const bake = { rail: [], tread: [], skin: [], nose: [] };
    const put = function (k, geo, x, y, z, rx, rz) {
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, 0, rz || 0));
      m.setPosition(x, y, z);
      geo.applyMatrix4(m);
      bake[k].push(geo.index ? geo.toNonIndexed() : geo);
    };
    const rise = drop / STAIR_STEPS, go = run / STAIR_STEPS;
    for (let i = 0; i < STAIR_STEPS; i++) {
      const t = (i + 0.5) / STAIR_STEPS;
      const y = -drop * t, z = -run * t;
      put("tread", new THREE.BoxGeometry(W, 0.045, go * 0.96), 0, y, z);
      put("nose", new THREE.BoxGeometry(W, 0.03, 0.045), 0, y + 0.008, z - go * 0.46);
      put("skin", new THREE.BoxGeometry(W, rise, 0.02), 0, y + rise * 0.5, z + go * 0.47);   // the closed riser
    }
    // the landing at the sill and the foot pad on the apron
    put("tread", new THREE.BoxGeometry(W + 0.12, 0.05, 0.42), 0, 0.0, 0.18);
    put("tread", new THREE.BoxGeometry(W + 0.16, 0.06, 0.34), 0, -drop - 0.02, -run - 0.08);
    for (let sdir = -1; sdir <= 1; sdir += 2) {
      const xs = sdir * (W / 2 + 0.025);
      // THE STRINGER PLATE: a solid side the depth of a step, along the flight
      const plate = new THREE.BoxGeometry(0.035, 0.30, len - 0.12);
      put("skin", plate, xs, -drop / 2 + 0.02, -run / 2, -ang);
      // handrail: a round tube 0.9 m over the nosings, on three stanchions,
      // with a short level run over the landing
      const xr = sdir * (W / 2 + 0.06);
      put("rail", new THREE.CylinderGeometry(0.022, 0.022, len, 8), xr, -drop / 2 + 0.9, -run / 2, Math.PI / 2 - ang);
      put("rail", new THREE.CylinderGeometry(0.022, 0.022, 0.45, 8), xr, 0.9, 0.2, Math.PI / 2);
      for (let k = 0; k < 3; k++) {
        const tt = 0.1 + k * 0.4;
        put("rail", new THREE.CylinderGeometry(0.018, 0.018, 0.9, 6), xr, -drop * tt + 0.45, -run * tt);
      }
      put("rail", new THREE.CylinderGeometry(0.018, 0.018, 0.9, 6), xr, 0.45, 0.4);
    }
    const bakeMat = { rail: rail, tread: tread, skin: skin, nose: nose };
    for (const k in bake) {
      const list = bake[k];
      if (!list.length) continue;
      let n = 0;
      for (const geo of list) n += geo.attributes.position.count;
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
      let at = 0;
      for (const geo of list) {
        pos.set(geo.attributes.position.array, at);
        nrm.set(geo.attributes.normal.array, at);
        at += geo.attributes.position.array.length;
        geo.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      merged.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, bakeMat[k]);
      mesh.castShadow = false; mesh.receiveShadow = k === "tread";
      g.add(mesh);
    }
    g.userData.stair = { drop: drop, run: run };
    g.visible = false;
    const stairParent = (grp.userData && grp.userData.rig && grp.userData.rig.state && grp.userData.rig.state.lean) || grp;
    stairParent.add(g);
    return g;
  }
  // t 0 = folded away in the sill, 1 = fully deployed on the apron. It runs out of the sill, level, and then swings down about it
  // (it was there all at once at its whole length, and stood up and out from the hull)
  function poseStair(g, t) {
    if (!g) return;
    const S = g.userData.stair, k = Math.max(0.02, Math.min(1, t / 0.45));
    g.visible = t > 0.001;
    g.scale.set(1, k, k);
    g.rotation.x = Math.atan2(S.drop, S.run) * Math.min(1, (1 - t) / 0.55);
  }
  // an airliner at a stand without a bridge stands on its own stair, however far it is down (systems/airline.js)
  CBZ.aircraftStair = function (rec, t) {
    const grp = rec && rec.group; if (!grp || !grp.parent || arc && arc.group === grp) return;
    let g = grp.userData._cbzStair; if (!g && t > 0) { const S = doorSpec(rec, grp); if (!S || S.inY == null || S.noStair) return; g = grp.userData._cbzStair = buildStair(grp, S); }
    poseStair(g, t);
  };
  // lab hook: one deployed stair for a sill `drop` metres up (the turntable)
  CBZ.debugBuildAirstair = function (drop) {
    const holder = new window.THREE.Group();
    poseStair(buildStair(holder, { doorLocal: { x: 0, z: 0 }, inY: drop || 2.4 }), 1);
    return holder;
  };

  function poseCanopy(grp, t) {
    // a canopy that knows its own hinge poses itself (units/vehicles/f35.js)
    if (typeof grp.userData.canopyPose === "function") { try { grp.userData.canopyPose(t); } catch (e) {} return; }
    // an airframe's door swings on its own hinge (city/airframes.js)
    if (CBZ.airframes && CBZ.airframes.rig(grp)) { CBZ.airframes.poseDoor(grp, grp.userData.canopyDoor || null, t); return; }
    const c = grp.userData.canopy;
    if (!c) return;
    if (!c.userData._doorBase) c.userData._doorBase = { y: c.position.y, z: c.position.z, rx: c.rotation.x };
    const b = c.userData._doorBase;
    c.position.y = b.y + 0.55 * t;
    c.position.z = b.z - 0.4 * t;
    c.rotation.x = b.rx - 0.35 * t;
  }

  function setDoorFlag(rec, on) {
    if (rec) rec._doorArcOpen = !!on;
  }
  // A hold's ramp is not eased by this file — vehicle_hold.js runs its own
  // phased arc at 9.4 (it has to: the walk surface is solved from the live
  // hinge angle, and platforms_moving must see it before the player resolves).
  // We ASK, it moves, and both files keep owning exactly what they own.
  function setRampDoor(a, open) {
    if (!a || !a.spec || a.spec.kind !== "ramp" || !a.spec.hold) return;
    if (open) a.spec.hold.openRamp(); else a.spec.hold.closeRamp();
  }
  function rampReady(a) {
    return !!(a && a.spec && a.spec.hold && a.spec.hold.open);
  }
  function soundArcDoor(a, open) {
    // A bare "hatch" has no moving mesh. Giving that fallback a door recording
    // would be exactly the fourth-wall sound this pass is removing.
    if (!a || !a.spec || a.spec.kind === "hatch") return;
    if (open ? a._doorAudioOpen : !a._doorAudioOpen) return;
    a._doorAudioOpen = !!open;
    if (CBZ.sfx) {
      try { CBZ.sfx(open ? "door_open" : "door_close"); } catch (e) {}
    }
  }

  function guide(P, tx, tz, dt, speed) {
    const dx = tx - P.pos.x, dz = tz - P.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.22) return true;
    const step = Math.min(d, (speed || 4.4) * dt);
    P.pos.x += (dx / d) * step;
    P.pos.z += (dz / d) * step;
    if (CBZ.playerChar && CBZ.playerChar.group) {
      CBZ.playerChar.group.position.x = P.pos.x;
      CBZ.playerChar.group.position.z = P.pos.z;
      CBZ.playerChar.group.rotation.y = Math.atan2(dx, dz);
    }
    return false;
  }

  function standOnRamp(P, hold) {
    // Feet follow the same endpoints as the moving-platform collision.
    const d = hold._hold.rampDeck.ramp;
    const l = hold.localOf(P.pos.x, P.pos.y, P.pos.z);
    const f = Math.max(0, Math.min(1, (l.z - d.z0) / (d.z1 - d.z0)));
    P.pos.y = hold.worldOf(l.x, d.y0 + (d.y1 - d.y0) * f, l.z).y;
    P.grounded = true; P.vy = 0;
    if (CBZ.playerChar?.group) CBZ.playerChar.group.position.copy(P.pos);
  }

  function endArc(fail) {
    if (!arc) return;
    const a = arc;
    // A cancelled walk/exit still returns its visible panel/canopy to closed.
    // Close the audio cycle with that same physical transition, once.
    soundArcDoor(a, false);
    arc = null;
    setDoorFlag(a.rec, false);
    // A ramp that was lowered FOR this arc goes back up when the arc ends —
    // unless somebody is standing in the hold, in which case shutting the only
    // way out on top of them would be the exact opposite of the elevator law.
    if (a.spec && a.spec.kind === "ramp" && a.spec.hold) {
      const occ = a.spec.hold.occupants();
      if (!occ.player && !occ.vehicles && !occ.cargo) a.spec.hold.closeRamp();
    }
    if (a.spec && a.spec.kind === "canopy" && a.group && a.group.parent) poseCanopy(a.group, 0);
    if (a.P) a.P._doorArc = false;
    if (fail && a.onFail) { try { a.onFail(); } catch (e) {} }
  }
  // arcs never survive a mode flip / death — clean cancel, theft reverted
  function cancelIfInvalid() {
    if (!arc) return false;
    const P = CBZ.player;
    if (!inCity() || !P || P.dead) { endArc(true); return true; }
    // a BOARD arc dies if some other controller grabbed the player mid-walk
    // (the "close" beat runs AFTER handover, when P._aircraft is expected)
    if (!arc.exit && arc.phase !== "close" && (P._aircraft || P.driving)) { endArc(true); return true; }
    if (arc.rec && (arc.rec.destroyed || (arc.group && !arc.group.parent))) { endArc(true); return true; }
    return false;
  }

  // ---- BOARD: door opens → player walks/steps IN → handover → door closes --
  // Returns true when the arc STARTED (the caller treats the boarding as
  // committed — same success semantics as the old instant call). handover()
  // runs at the step's end and must return truthy; a falsy handover triggers
  // onFail() so the caller's theft state can revert.
  /* ---- ALREADY PAST THIS DOOR ------------------------------------------
     OWNER BUG (2026-07-27, verbatim): "when i go to steal an airplane i board
     the plane and then the cockpit door opens, and when i press E again to
     hijack it, instead of throwing the pilot out and sitting in the seat, the
     door and steps open as if I'm hijacking from outside the plane — but i
     already boarded and opened the cockpit door."

     Exactly right, and the cause is that this arc was UNCONDITIONAL. begin()
     always started at phase "walk", whose first act is to guide the player to
     `outLocal` — a point 1.6 hull-scales OUTSIDE the fuselage door — while the
     airstairs deploy and the fuselage panel slides. Fired from the flight deck
     that means the player is marched back out through the aeroplane he is
     standing in and the whole boarding beat is replayed.

     The fix is an ENTRY into this grammar, not a bypass of it (elevators.js's
     rule: the door beats are the door beats). A player who is already inside
     starts at a "deck" phase: no stairs, no fuselage panel, no door flag — the
     flight-deck door he already opened is the only door in play, so the beat is
     the short one the owner described — walk to the seats, pilots out, take
     the controls. Everything else about the arc (cancel-on-death, theft revert
     via onFail, the one-arc-at-a-time rule) is unchanged and shared. */
  function alreadyAboard(rec) {
    if (!rec) return false;
    if (CBZ.CONFIG && CBZ.CONFIG.AIRCRAFT_DOOR_SKIP_WHEN_ABOARD === false) return false;
    const pos = CBZ.player.pos;
    if (rec.hold && rec.hold.contains(pos.x, pos.y, pos.z)) return true;
    return !!(CBZ.cityCabinAboard && CBZ.cityCabinAboard(rec));
  }

  function begin(opts) {
    if (!enabled() || arc || !inCity()) return false;
    const P = CBZ.player;
    if (!P || P.dead || P.driving || P._aircraft) return false;
    const grp = opts.group;
    if (!grp || !grp.parent) return false;
    const spec = doorSpec(opts.rec, grp);
    const aboard = alreadyAboard(opts.rec);
    arc = {
      P, rec: opts.rec || null, group: grp, spec,
      handover: opts.handover, onFail: opts.onFail || null,
      phase: aboard ? "deck" : "walk", t: 0, walkT: 0, exit: false,
      stair: null, aboard: aboard,
      deck: aboard && spec.kind !== "ramp" && CBZ.cityCabinFlightDeck ? CBZ.cityCabinFlightDeck(opts.rec) : null,
    };
    if (aboard) {
      // The fuselage door and the stairs stay OUT of this: the player never
      // passes through them. _doorArcOpen is deliberately not set, which is
      // what stops island_airport.js force-opening the panel and the airstair.
      P._doorArc = true;
      return true;
    }
    // a walk-in door gets a real flight of stairs; a fighter canopy and a
    // bare hatch do not (nothing to climb to — spec.inY is null), and a CARGO
    // RAMP already is one.
    if (arc && arc.spec && arc.spec.inY != null && !arc.spec.noStair) {
      try { arc.stair = grp.userData._cbzStair || (grp.userData._cbzStair = buildStair(grp, arc.spec)); } catch (e) { arc.stair = null; }
      poseStair(arc.stair, 0);
    }
    P._doorArc = true;
    setDoorFlag(arc.rec, true);                    // island_airport eases panel/stair open
    setRampDoor(arc, true);                        // ...and a hold lowers its ramp
    soundArcDoor(arc, true);
    return true;
  }

  // ---- EXIT: door opens FIRST (you see out), then the real exit runs and the
  // door closes behind you. realExit is the caller's untouched instant exit.
  function beginExit(craft, realExit) {
    if (arc) return true;                          // an arc is already playing — swallow the re-press
    if (!enabled() || !inCity()) { realExit(); return true; }
    const P = CBZ.player;
    // "grounded enough for a door beat": explicit onGround, or settled + slow
    // (the heli doesn't always stamp onGround while sitting on its skids)
    const grounded = craft && (craft.onGround ||
      (Math.abs(craft.vy || 0) < 0.6 && Math.abs(craft.speed || 0) < 2.5));
    if (!P || P.dead || !craft || !craft.group || !craft.group.parent || !grounded) { realExit(); return true; }
    const rec = craft.sourceRec || null;
    arc = {
      P, rec, group: craft.group, spec: doorSpec(rec, craft.group),
      handover: null, onFail: null, realExit, craft, baseY: craft.pos ? craft.pos.y : 0,
      phase: "exitOpen", t: 0, exit: true,
    };
    P._doorArc = true;
    setDoorFlag(rec, true);
    setRampDoor(arc, true);
    soundArcDoor(arc, true);
    return true;
  }

  CBZ.onUpdate && CBZ.onUpdate(55.4, function (dt) {
    if (!arc) return;
    if (cancelIfInvalid()) return;
    const a = arc, P = a.P, spec = a.spec;
    a.t += dt;

    // ---- ALREADY ABOARD: the short flight-deck beat ------------------------
    // No stairs, no fuselage panel, no walk-up. Step up to the chairs, put the
    // crew out of them, take the controls. Bounded by the same 2.2 s the walk
    // beat uses so a blocked path can never wedge the arc.
    if (a.phase === "deck") {
      a.walkT += dt;
      let there = true;
      if (a.deck) there = guide(P, a.deck.x, a.deck.z, dt, 3.2);
      if (there || a.walkT > 2.2) {
        a.phase = "close"; a.t = 0;
        // The crew coming OUT of the seats is not staged here: it belongs to
        // the handover itself (playeraircraft.js citySpawnFlyableFromProp calls
        // CBZ.cityVacateFlightDeck), so every route to the controls ejects them
        // — this arc, the flag-off instant path, and cityAirborneStart alike —
        // instead of only the one that happens to run a door beat.
        let ok = false;
        try { ok = !!(a.handover && a.handover()); } catch (e) { ok = false; }
        if (!ok) { endArc(true); return; }
        setRampDoor(a, false);
      }
      return;
    }
    if (a.phase === "walk") {
      // guided approach to the door point while the door eases open
      a.walkT += dt;
      const out = toWorld(a.group, spec.outLocal.x, spec.outLocal.z);
      const arrived = guide(P, out.x, out.z, dt, 4.4);
      if (spec.kind === "canopy") poseCanopy(a.group, Math.min(1, a.walkT / 0.55));
      // THE STAIRS COME DOWN while you walk up to the aircraft — the beat the
      // owner asked for, and it is timed to be finished before you arrive so
      // you never wait on it.
      if (a.stair) poseStair(a.stair, Math.min(1, a.walkT / 0.9));
      if (arrived || (spec.kind !== "ramp" && a.walkT > 2.2)) { a.phase = "open"; a.t = 0; }
      else if (a.walkT > 10) endArc(true);
      return;
    }
    if (a.phase === "open") {
      // hold a beat with the opening visible (interior lit, passengers seated)
      if (spec.kind === "canopy") poseCanopy(a.group, 1);
      // A CARGO RAMP is three metres of steel and takes three seconds; you wait
      // for it, and you watch it, because that is the whole read the owner
      // asked for. Bounded so a wedged hold can never wedge the arc.
      if (spec.kind === "ramp") {
        if (rampReady(a)) { a.phase = "step"; a.t = 0; }
        else if (a.t >= 4.2) endArc(true);
        return;
      }
      if (a.t >= (spec.kind === "hatch" ? 0.3 : 0.55)) { a.phase = "step"; a.t = 0; }
      return;
    }
    if (a.phase === "step") {
      // the player visibly steps IN through the opening (rising to the deck
      // when the door has one — reads as climbing aboard)
      const inn = toWorld(a.group, spec.inLocal.x, spec.inLocal.z);
      const out = toWorld(a.group, spec.outLocal.x, spec.outLocal.z);
      const done = guide(P, inn.x, inn.z, dt, 3.6);
      if (spec.inY != null) {
        // WALK UP THE RAMP, do not levitate. Height is now a function of how
        // far along the door-ward leg you are, so the body arrives exactly on
        // the deck instead of chasing it with an ease that never lands. That
        // ease is what made the old boarding look glitchy.
        const total = Math.hypot(inn.x - out.x, inn.z - out.z) || 1;
        const left = Math.hypot(inn.x - P.pos.x, inn.z - P.pos.z);
        const up = Math.max(0, Math.min(1, 1 - left / total));
        const baseY = a.baseY != null ? a.baseY : 0;
        if (spec.kind === "ramp" && spec.hold._hold?.rampDeck) {
          standOnRamp(P, spec.hold);
        } else P.pos.y = baseY + (spec.inY - baseY) * (up * up * (3 - 2 * up));
        if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.y = P.pos.y;
      }
      // The ramp leg is genuinely long — off the apron, up four metres of slope
      // and one pace inside — so it gets the time that walk actually takes.
      if (done || a.t > (spec.kind === "ramp" ? 3.4 : 1.2)) {
        a.phase = "close"; a.t = 0;
        let ok = false;
        try { ok = !!(a.handover && a.handover()); } catch (e) { ok = false; }
        if (!ok) { endArc(true); return; }
        setDoorFlag(a.rec, false);                 // island easing slides it shut behind you
        setRampDoor(a, false);                     // ...and the ramp comes back up
        soundArcDoor(a, false);
      }
      return;
    }
    if (a.phase === "close") {
      if (spec.kind === "canopy" && a.group.parent) poseCanopy(a.group, Math.max(0, 1 - a.t / 0.45));
      if (a.stair) poseStair(a.stair, Math.max(0, 1 - a.t / 0.5));   // folds up behind you
      if (a.t >= 0.5) endArc(false);
      return;
    }

    // ---- exit beats ----
    if (a.phase === "exitOpen") {
      if (spec.kind === "canopy") poseCanopy(a.group, Math.min(1, a.t / 0.45));
      // abort (stay flying, door shut) if the craft lifts off mid-beat
      if (a.craft && a.craft.pos && a.craft.pos.y > a.baseY + 1.2) { endArc(false); return; }
      if (spec.kind === "ramp" && !rampReady(a)) {
        if (a.t >= 4.2) endArc(true);
        return;
      }
      if (a.t >= 0.5) {
        a.phase = "exitStep"; a.t = 0;
        try { a.realExit(); } catch (e) { endArc(true); return; }
        // Parking may have removed a temporary aircraft. Only walk out
        // through the actual loading door of a surviving, parked carrier.
        if (spec.kind === "ramp" && !P._aircraft && !P.driving && a.group.parent &&
            !a.rec?.destroyed && spec.hold._hold?.rampDeck && rampReady(a)) {
          const entry = toWorld(a.group, spec.inLocal.x, spec.inLocal.z);
          P.pos.x = entry.x; P.pos.z = entry.z;
          standOnRamp(P, spec.hold);
          a.phase = "exitRamp";
        }
      }
      return;
    }
    if (a.phase === "exitRamp") {
      if (P.driving || P._aircraft || !rampReady(a)) { endArc(true); return; }
      const out = toWorld(a.group, spec.outLocal.x, spec.outLocal.z);
      const clear = guide(P, out.x, out.z, dt, 3.6);
      standOnRamp(P, spec.hold);
      if (clear || a.t > 3.4) { a.phase = "exitStep"; a.t = 0; }
      return;
    }
    if (a.phase === "exitStep") {
      // player is outside (real exit placed them); hold the door a beat, then
      // ease it shut (island proximity easing keeps a panel open while you
      // stand at it — the flag release just stops FORCING it).
      if (a.t >= 0.7) {
        setDoorFlag(a.rec, false);
        if (spec.kind === "canopy" && a.group.parent) poseCanopy(a.group, 0);
        soundArcDoor(a, false);
        endArc(false);
      }
      return;
    }
  });

  CBZ.aircraftDoorArc = {
    get active() { return !!arc; },
    // milvehicle/airport prop boarding (militaryvehicles.js boardVehicle)
    boardProp: function (rec, handover, onFail) {
      if (!rec || !rec.group) return false;
      return begin({ rec, group: rec.group, handover, onFail });
    },
    // owned heli/Raptor boarding (playeraircraft.js [F])
    boardCraft: function (craft, enter) {
      if (!craft || !craft.group) return false;
      return begin({ rec: null, group: craft.group, handover: function () { return enter(craft); } });
    },
    exitCraft: beginExit,
    cancel: function () { endArc(true); },
  };
})();
