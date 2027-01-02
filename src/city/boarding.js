/* ============================================================
   city/boarding.js — A DOOR IS A DOOR, AND A PASSENGER IS A PERSON.

   OWNER, verbatim: "if i have a player hostage or if they are my security,
   when i get into a car i open door, and they also go to car and open door —
   not glitch into car — walk or run from where they are and open the
   passenger door and get in. really make the interior of the car exist like
   buildings with glass where you see npcs from outside. also add the ability
   for me to tell them to get out. this goes for planes too." And from the
   heist loop: "members of your gang/friends/hostages who are with you in the
   vault can help you carry bags and drive the truck to your warehouse...
   then can with them load [the cargo plane] up and fly somewhere else."

   WHAT WAS ACTUALLY WRONG. Every one of those sentences names the same
   defect, which is that the car had no DOOR and its seats held no PEOPLE:

     • `cityEnterVehicle` (vehicles.js) is instant and door-less — the rig
       blinks out and the car is yours. `aircraft_doors.js` has had the beats
       the owner loves (walk → open → step → handover → close) since the
       airliner wave; cars were never given them.
     • Not one of the FIVE follower kinds had a vehicle branch. Partner and
       hostage (social.js's `follow`), hired security (protection.js), crew
       companions (peds.js `companionThink`) all just jog after the moving
       car forever; the crew brain even TELEPORTS to `P.pos + 3` when it falls
       60 m behind, which is inside the car you are driving.
     • The one follower that did have a seat had the worst one:
       restrain.js's `seat()` is `group.visible = false` plus
       `pos.set(car.pos)`. A hidden rig standing at the car's origin. That is
       the "glitch into car" in the ask, spelled out in four lines.

   WHAT THIS FILE OWNS.  A phased boarding arc that any BODY can run — the
   player and N NPCs at once — plus the orders that fire it.  It authors:

     1. A REAL DOOR for a car. Cars ship with door SEAMS (playercars.js draws
        the crease and the handle) and no leaf. We build one, lazily, per
        seat, parented to the car's own visual group so it rides every
        heading, pitch and roll for free — a painted skin below the beltline
        and a glass pane above it, hinged at the leading edge, swinging out
        the way a car door swings. Same trick `aircraft_doors.js` uses for the
        airstair (`grp.userData._cbzStair`), same lifetime.
     2. A MULTI-ACTOR ARC. `aircraft_doors.js` keeps ONE arc in a module
        singleton because only the player ever ran it. Four companions
        boarding at once needs four, so the arc record is per-actor and the
        phases are the same words: walk → open → step → seat → close.
     3. WALKING THAT IS ACTUALLY WALKING. The walk beat writes `ped.target`
        and lets peds.js's own `move()` do the work — context steering,
        separation, the 3-pass depenetration, vaulting, and `animChar` off
        the real speed. Nothing here integrates a position while a leg is
        available to do it. That is the difference between "walk or run from
        where they are" and a lerp.
     4. SEATS DERIVED, NOT TYPED. `CBZ.carCabinInfo(car)` already publishes
        the floor, the cushion, the seat half-track and the rear bench. Four
        seats fall out of it. Aircraft seats come from the airframe's own
        `userData.cabin.seats` (island_airport authors them, with `cushionH`
        and `floorBelow` for the V2 chair solve) or, for a walk-in hold, from
        `CBZ.vehicleHold`'s floor.
     5. ORDERS. Per-follower and group: get in · get out · wait here · carry
        the bags · drive this to my warehouse.

   WHAT THIS FILE DOES NOT OWN — and the seams it consumes instead:
     • seating a body            `CBZ.npcLife.attach` / `syncAttached`
     • getting one out           `CBZ.cityUnseat` (the ONE sanctioned exit)
     • a body through a car door  `CBZ.moves.board` / `.alight` (entities/
                                 moves_posture.js): this file gives it the
                                 car (carSpec), the leaf and the hands
     • a room inside a vehicle   `CBZ.vehicleHold`
     • money on the ground       `CBZ.cashBags`
     • fear                      `CBZ.cityScare` — a terrified companion
                                 bolts, and that outranks any order
     • what a favour is worth    `CBZ.cityRelShift`

   THE SEATS ARE city/carseats.js's (car wave 2026-09-27). This file used to
   derive its own four (driver/shotgun/rearL/rearR) and write up, right
   here, that vehicles.js's occupancy table put the driver on the OTHER side.
   Both now read one model: driver at +X (the car's left), every body's own
   seat count (a coupe's two, a van's 3-across bench, an SUV's third row),
   each seat with the door that serves it, and one occupancy map
   (car.seatOcc) that the player, companions, ambient occupants and a future
   remote player all claim seats in. carSeats() below is a VIEW of that model
   in the record shape the arcs need, not a second derivation.

   THE PLAYER USES ANY DOOR. The door you walk up to decides the seat: the
   driver's door drives (or drags the driver out), a passenger door of a car
   somebody is driving is a RIDE (passengerseat.js cityRideVehicle), a
   passenger door of an empty car sits you there with the wheel free ([G]).
   The verb is pinned on the door (systems/interactions.js prompt layer).

   FLAGS (defaulted here, never in config.js — the wave law):
     COMPANION_BOARDING_V1  the arcs, the seats, the door leaves
     FOLLOWER_ORDERS_V1     the verbs and the order state
     CAR_DOOR_ARC           the PLAYER's own car door beat (separate revert:
                            you can keep companions boarding while putting
                            your own entry back to instant)
   Ratchet: `CBZ.companionBoardAudit()` — `teleports` is the hard invariant
   and it is PINNED AT 0. A body that arrives at a seat without walking there
   is the whole bug this file exists to delete, so the audit measures it
   directly: every position write this file makes is diffed against the
   previous one and anything over TELE_EPS metres in a frame is counted.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const CF = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (CF.COMPANION_BOARDING_V1 == null) CF.COMPANION_BOARDING_V1 = true;
  if (CF.FOLLOWER_ORDERS_V1 == null) CF.FOLLOWER_ORDERS_V1 = true;
  if (CF.CAR_DOOR_ARC == null) CF.CAR_DOOR_ARC = true;

  function on() { return CF.COMPANION_BOARDING_V1 !== false; }
  function ordersOn() { return CF.FOLLOWER_ORDERS_V1 !== false; }
  function carArcOn() { return on() && CF.CAR_DOOR_ARC !== false; }
  function G() { return CBZ.game; }
  // wherever the cars are: Gang City and the islands (a hostage boards a
  // car on the archipelago exactly as he does in the city)
  function inCity() { return !!(CBZ.economyMode && CBZ.economyMode()); }
  function note(s, t) { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 1.6); }
  function nameOf(p) { return (p && (p.name || p.job)) || "They"; }

  /* A body this file is not allowed to move: dead, ragdolling, or already
     owned by somebody else's arc. */
  function usable(p) {
    return !!(p && !p.dead && p.group && p.char && p.pos && !p.culled);
  }

  // ---- the teleport ledger. Every write goes through here. ------------------
  const TELE_EPS = 1.2;                       // metres in one tick
  const TALLY = {
    boarded: 0, alighted: 0, arcsRun: 0, arcsFailed: 0, teleports: 0,
    ordersServed: 0, npcDrives: 0,
    scareAborts: 0, seatFull: 0,
  };
  /* Move a body and COUNT it if the step was not a step. `soft` marks the one
     legitimate discontinuity — `cityUnseat` putting a body at its own door,
     which is a detach, not a walk — so the invariant stays honest instead of
     being weakened to accommodate it. */
  function place(ped, x, y, z, soft) {
    if (!ped || !ped.pos) return;
    const dx = x - ped.pos.x, dz = z - ped.pos.z;
    if (!soft && Math.hypot(dx, dz) > TELE_EPS) TALLY.teleports++;
    ped.pos.set(x, y == null ? 0 : y, z);
    if (ped.group && ped.group.position !== ped.pos) ped.group.position.set(x, y == null ? 0 : y, z);
    if (ped.target && ped.target.set) ped.target.set(x, 0, z);
  }

  // ============================================================
  //  GEOMETRY — local frames, world points, and the cabin query
  // ============================================================
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

  /* The frame every anchor in this file is expressed in. For a car that is
     `carVisual` when one exists (vehicles.js:1299 does the same and says why),
     otherwise the record's group; for an aircraft it is the airframe group. */
  function frameOf(veh) {
    const grp = veh && (veh.group || veh);
    if (!grp || !grp.userData) return null;
    return (grp.userData.carVisual) || grp;
  }
  function worldOf(veh, lx, ly, lz, out) {
    const f = frameOf(veh); if (!f) return null;
    f.updateWorldMatrix(true, false);
    (out || _v).set(lx, ly, lz).applyMatrix4(f.matrixWorld);
    return out || _v;
  }
  function yawOf(veh) {
    const grp = veh && (veh.group || veh);
    if (!grp) return 0;
    if (veh && veh.heading != null) return veh.heading;
    return grp.rotation ? (grp.rotation.y || 0) : 0;
  }

  function cabin(veh) {
    if (!veh) return null;
    if (!CBZ.carCabinInfo) return null;
    try { return CBZ.carCabinInfo(veh); } catch (e) { return null; }
  }
  function dimsOf(veh) {
    const grp = veh && (veh.group || veh);
    return (grp && grp.userData && grp.userData.vehicleDims) || null;
  }

  // ============================================================
  //  SEATS — four for a car, the airframe's own list for a plane,
  //  a patch of deck for a walk-in hold.
  // ============================================================
  /* A seat record, in the vehicle's local frame:
       { id, kind, side (+1 left / -1 right), row,
         x, y, z, yaw, cushionH, floorBelow,     ← the npcLife anchor
         doorX, doorZ,                            ← the aperture (in the skin)
         outX, outZ,                              ← where you stand to open it
         hinge: {x, z, len, y0, y1, belt} }       ← the leaf we build
     `y` is the CUSHION top, which is what npclife wants (island_airport's own
     seat records say so: "anchor y == cushion top"). */
  function carSeats(veh) {
    const S = CBZ.carSeats;
    const m = S && S.of(veh); if (!m) return null;
    const ci = m.ci;
    const d = dimsOf(veh);
    const halfW = Math.max(0.62, ((d && d.width) || (ci.w + 0.30)) * 0.5);
    const y0 = Math.max(0.06, ci.floorY - 0.04), y1 = Math.max(y0 + 0.35, ci.roofY - 0.06);
    const belt = Math.max(y0 + 0.12, Math.min(y1 - 0.10, ci.beltY));
    const out = [];
    for (let i = 0; i < m.seats.length; i++) {
      const st = m.seats[i];
      const door = st.doorId ? m.byDoor[st.doorId] : null;
      // `side` is the flank you get in from — the middle of a bench has none
      // of its own, it has its door's
      const side = door ? door.side : (st.side || -1);
      const zc = door ? door.zc : st.z + 0.06;
      const len = door ? Math.max(0.6, door.z1 - door.z0) : 0.9;
      out.push({
        id: st.id, kind: st.isDriver ? "driver" : (st.row ? "rear" : "front"),
        side: side, col: st.col, row: st.row,
        x: st.x, y: st.cushionY, z: st.z, yaw: 0,
        cushionH: Math.max(0.10, st.cushionY - ci.floorY), floorBelow: 0,
        doorId: st.doorId || null, gang: ci.gang || null,
        doorX: side * halfW, doorZ: zc,
        outX: side * (halfW + 0.92), outZ: zc + 0.02,
        hinge: { x: side * (halfW - 0.03), z: door ? door.z1 : zc + len * 0.5, len: len, y0: y0, y1: y1, belt: belt },
      });
    }
    return out;
  }
  const carSeatKind = (seat) => seat && (seat.kind === "driver" || seat.kind === "front" || seat.kind === "rear");
  function claimSeat(veh, seat, ped) {
    // A CAR NOBODY SITS IN IS IN NEW HANDS. One the traffic had parked kept the record of who once sat there: with a driver again
    // they were back, a stranger beside him, and the old one at the wheel, so that who had got in to drive was turned away
    if (veh && veh.occ && carSeatKind(seat) && CBZ.cityNewHands && CBZ.carSeats && CBZ.carSeats.aboard(veh) === 0) CBZ.cityNewHands(veh);
    return !CBZ.carSeats || !carSeatKind(seat) || CBZ.carSeats.claim(veh, seat.id, { kind: "npc", ref: ped });
  }
  function releaseSeat(veh, seat, ped) {
    if (!CBZ.carSeats || !carSeatKind(seat) || !veh) return;
    const o = CBZ.carSeats.occupant(veh, seat.id);
    if (o && o.ref === ped) CBZ.carSeats.release(veh, seat.id);
  }

  /* An aircraft. Three shapes, in order of how real they are:
       (a) a cabin with an authored seat list (island_airport's airliner and
           private jet) — those records already carry cushionH/floorBelow and a
           plane-local `heading`, so we pass them straight through;
       (b) a walk-in hold (CBZ.vehicleHold) — a ROOM, not a cabin: bodies
           STAND on the deck, in two files down the bay, and board up the ramp;
       (c) nothing — no seats, no arc, degrade to whatever the caller had. */
  function aircraftSeats(veh) {
    const grp = veh && (veh.group || veh);
    const ud = grp && grp.userData;
    const list = [];
    const cab = ud && ud.cabin;
    if (cab && Array.isArray(cab.seats) && cab.seats.length) {
      const sc = cab.scale || 1;
      const doorX = cab.doorX != null ? cab.doorX : -1.6 * sc;
      const doorZ = cab.doorZ != null ? cab.doorZ : 0;
      for (let i = 0; i < cab.seats.length; i++) {
        const s = cab.seats[i];
        // the flight deck is not a passenger seat; a hijack owns those chairs
        if (s.cockpit || s.occupant) continue;
        list.push({
          id: s.id || ("cabin-" + i), kind: "cabin", side: -1, row: s.row || 0,
          x: s.x || 0, y: s.y || 0, z: s.z || 0,
          yaw: s.heading != null ? s.heading : Math.PI / 2,
          cushionH: s.cushionH, floorBelow: s.floorBelow,
          doorX: doorX, doorZ: doorZ,
          outX: doorX, outZ: doorZ - 1.6 * sc,
          inY: (grp.position.y || 0) + (cab.floorTop || 0),
          seatRef: s, hinge: null,
        });
      }
      if (list.length) return list;
    }
    const hold = CBZ.vehicleHoldOf ? CBZ.vehicleHoldOf(veh) : null;
    const H = hold && hold._hold;
    if (H && H.floor) {
      const F = H.floor, R = H.ramp;
      const sc = H.scale || 1;
      const cols = [-F.w * 0.26, F.w * 0.26];
      const rows = Math.max(1, Math.min(6, Math.floor(F.d / 1.6)));
      const dir = R ? R.dir : -1;
      // stand them from the FRONT of the bay backwards, so freight driving in
      // up the ramp never has to push through a row of people.
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols.length; c++) {
          list.push({
            id: "hold-" + r + "-" + c, kind: "hold", side: cols[c] < 0 ? -1 : 1, row: r,
            x: (F.x || 0) + cols[c], y: F.top / sc, z: (F.z || 0) + F.d * 0.5 - 0.9 - r * 1.5,
            yaw: 0, pose: "stand",
            cushionH: null, floorBelow: null,
            doorX: R ? R.x : 0, doorZ: R ? R.sillZ : ((F.z || 0) - F.d * 0.5),
            outX: R ? R.x : 0,
            outZ: R ? (R.sillZ + dir * (R.len + 1.8)) : ((F.z || 0) - F.d * 0.5 - 2.4),
            inY: (grp.position.y || 0) + F.top,
            hold: hold, hinge: null,
          });
        }
      }
      return list;
    }
    return null;
  }

  function seatsOf(veh) {
    if (!veh) return null;
    const grp = veh.group || veh;
    if (!grp || !grp.parent) return null;
    const air = !!(veh.airClass || veh.aircraft || (grp.userData && (grp.userData.cabin || grp.userData.cargoHold)));
    const s = air ? aircraftSeats(veh) : carSeats(veh);
    return (s && s.length) ? s : null;
  }
  function seatById(veh, id) {
    const s = seatsOf(veh); if (!s) return null;
    for (let i = 0; i < s.length; i++) if (s[i].id === id) return s[i];
    return null;
  }

  // ---- who is in which seat ------------------------------------------------
  function crewOf(veh) {
    if (!veh) return null;
    return veh._cbzCrew || (veh._cbzCrew = Object.create(null));
  }
  function occupantOf(veh, id) {
    const c = veh && veh._cbzCrew; const p = c && c[id];
    return (p && !p.dead && p._cbzSeat && p._cbzSeat.veh === veh) ? p : null;
  }
  /* Is this seat spoken for by ANYBODY — us, the player, the ambient occupancy
     record, or restrain's captive? A seat plan that ignores the bodies already
     in the car is how you get two people in one chair. */
  function seatTaken(veh, seat) {
    if (occupantOf(veh, seat.id)) return true;
    /* A SEAT SOMEBODY IS WALKING TOWARDS IS TAKEN. The claim is made at the
       START of the arc, not at the end of it — otherwise two companions
       twenty metres apart both pick the shotgun seat, both walk to the same
       door, and the second one loses a race he never knew he was in. */
    const held = veh._cbzCrew && veh._cbzCrew[seat.id];
    if (held && !held.dead && (held._cbzSeat || held._cbzArc)) return true;
    if (seat.id === "driver" && veh.npcDriver && !veh.npcDriver.dead) return true;
    if (seat.seatRef && seat.seatRef.occupant) return true;
    // the ONE occupancy map: the player, the ambient crew, anybody seated
    if (CBZ.carSeats && carSeatKind(seat)) {
      const o = CBZ.carSeats.occupant(veh, seat.id);
      if (o && !(held && o.ref === held && held._cbzArc)) return true;
    }
    return false;
  }
  /* Pick the seat this particular body belongs in. A cuffed captive rides in
     the BACK — that is not decoration, it is the reason the one-captive limit
     could be lifted: restrain.js capped `car._captive` at one body because it
     had one hiding place, and a real bench has two. */
  function pickSeat(veh, ped, role) {
    const seats = seatsOf(veh); if (!seats) return null;
    const rear = [], front = [];
    for (let i = 0; i < seats.length; i++) {
      if (seatTaken(veh, seats[i])) continue;
      if (seats[i].id === "driver" && role !== "driver") continue;
      (seats[i].row ? rear : front).push(seats[i]);
    }
    const wantsRear = role === "captive" || role === "hostage";
    const order = wantsRear ? rear.concat(front) : front.concat(rear);
    if (role === "driver") {
      for (let i = 0; i < seats.length; i++) if (seats[i].id === "driver" && !seatTaken(veh, seats[i])) return seats[i];
      return null;
    }
    return order[0] || null;
  }

  // ============================================================
  //  THE DOOR. A road car or SUV now HAS one (playercars.js buildCarDoors:
  //  a hinged skin + card + framed pane in a real aperture, posed through
  //  CBZ.carDoorPose) and that is what this file swings. The leaf below is
  //  the FALLBACK for bodies that still ship a seam and no door — the van,
  //  the cybertruck, the box rig: paint below the beltline, glass above it,
  //  hinged at the leading edge.
  // ============================================================
  const _leaves = [];          // every door (real record or fallback leaf) this file has posed
  /* Which real door a seat goes through: its own row's door on its side, or
     — a coupe — the front door on its side. null = no real door, use the leaf. */
  function realDoorFor(veh, seat) {
    const list = CBZ.carDoors ? CBZ.carDoors(veh) : null;
    if (!list || !list.length || !seat.doorId) return null;
    for (let i = 0; i < list.length; i++) if (list[i].id === seat.doorId) return list[i];
    return null;
  }
  function leafFor(veh, seat) {
    if (!seat || seat.gang) return null;              // (a bus opens its own doors: city/buses.js)
    const f = frameOf(veh); if (!f) return null;
    const bag = f.userData._cbzDoorLeaves || (f.userData._cbzDoorLeaves = Object.create(null));
    const key = seat.doorId || seat.id;             // two seats, one door: one leaf
    if (bag[key]) return bag[key];
    const spec = realDoorFor(veh, seat);
    if (spec) {
      const rec = { real: true, veh: veh, id: spec.id, t: 0 };
      bag[key] = rec;
      _leaves.push({ g: rec, seat: seat });
      return rec;
    }
    if (!seat.hinge) return null;
    const H = seat.hinge;
    const cmat = CBZ.cmat || CBZ.mat;
    const mat = CBZ.mat || CBZ.cmat;
    if (!cmat) return null;
    /* THE DOOR IS PART OF THE CAR, SO IT WEARS THE CAR'S PAINT — and the only
       way to be sure of that is to take the material the body is already
       wearing rather than to guess a hex. `car.color` is the authored paint
       for a player-built car and simply absent on plenty of ambient ones, and
       a grey leaf bolted to a navy flank is exactly what the storyboard
       photographed. So: reuse the material of the biggest opaque mesh in the
       visual, which is the body shell by construction. Reused, never mutated —
       these materials are shared and tinting one would repaint the city. */
    let paint = null;
    try {
      let bestVol = 0;
      f.traverse(function (o) {
        if (!o.isMesh || !o.material || o.material.transparent) return;
        if (o.userData && o.userData._cbzDoorLeaf) return;
        const g = o.geometry;
        if (!g) return;
        if (!g.boundingBox && g.computeBoundingBox) g.computeBoundingBox();
        const bb = g.boundingBox; if (!bb) return;
        const vol = Math.abs((bb.max.x - bb.min.x) * (bb.max.y - bb.min.y) * (bb.max.z - bb.min.z));
        if (vol > bestVol) { bestVol = vol; paint = Array.isArray(o.material) ? o.material[0] : o.material; }
      });
    } catch (e) { paint = null; }
    if (!paint) paint = cmat((veh && veh.color) || 0x8d939c);
    // The glass is OURS, never the cached body material — we set transparency
    // on it, and a shared material would tint every pane in the city.
    let glass = null;
    try {
      glass = mat(0x16242e);
      glass.transparent = true; glass.opacity = 0.34; glass.depthWrite = false;
      if (glass.side != null) glass.side = THREE.DoubleSide;
    } catch (e) { glass = paint; }
    const g = new THREE.Group();
    g.position.set(H.x, 0, H.z);
    const beltH = Math.max(0.10, H.belt - H.y0);
    const glassH = Math.max(0.06, H.y1 - H.belt);
    const skin = new THREE.Mesh(new THREE.BoxGeometry(0.055, beltH, H.len), paint);
    skin.position.set(0, H.y0 + beltH * 0.5, -H.len * 0.5);
    skin.castShadow = false; skin.receiveShadow = false;
    g.add(skin);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.035, glassH, H.len * 0.92), glass);
    pane.position.set(0, H.belt + glassH * 0.5, -H.len * 0.5);
    pane.castShadow = false; pane.receiveShadow = false;
    g.add(pane);
    // the handle, so an open door reads as a door and not as a peeled panel
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.20), paint);
    handle.position.set(seat.side * 0.05, H.belt - 0.11, -H.len * 0.30);
    g.add(handle);
    // Batching merges static geometry at load; anything with userData is
    // spared, and these are built long after that pass anyway. Tagged so the
    // rig-disposal traversals treat them like the transient props they are.
    g.userData.transient = true;
    g.userData._cbzDoorLeaf = seat.id;
    g.userData.handleMesh = handle;                 // where a hand closes on this leaf (carHand)
    skin.userData._cbzDoorLeaf = seat.id;
    pane.userData._cbzDoorLeaf = seat.id;
    handle.userData._cbzDoorLeaf = seat.id;
    g.visible = false;
    f.add(g);
    bag[key] = g;
    _leaves.push({ g: g, seat: seat });
    return g;
  }
  /* t 0 = shut flush with the flank, 1 = open. A car door swings about its
     LEADING edge, so the free end travels outboard and forward; the sign
     falls out of which flank the seat is on rather than being typed twice. */
  // whose door it is: a car with a file of its own names the two sounds of it (CBZ.carHero[style].door)
  function doorSound(car, shut) {
    if (!CBZ.sfx) return; const u = car && car.group && car.group.userData, H = u && CBZ.carHero && CBZ.carHero[u.carStyle];
    try { CBZ.sfx(H && H.door ? H.door[shut ? 1 : 0] : shut ? "door_close" : "door_open"); } catch (e) {}
  }
  CBZ.carDoorSound = doorSound;
  function poseLeaf(g, seat, t) {
    if (!g) return;
    t = Math.max(0, Math.min(1, t));
    if (g.real) {
      g.t = t;
      CBZ.carDoorPose(g.veh, g.id, t);
      if (t > 0.002 && _posed.indexOf(g) < 0) _posed.push(g);   // claimed this frame
      return;
    }
    g.visible = t > 0.002;
    g.rotation.y = -seat.side * 1.02 * Math.max(0, Math.min(1, t));
    if (g.visible && _posed.indexOf(g) < 0) _posed.push(g);   // claimed this frame
  }

  // ============================================================
  //  THE ARC — per actor, so a whole crew boards at once.
  //  walk → open → step → seat → close     (and the reverse, out)
  // ============================================================
  /* Where navigation stops and choreography starts. Big enough that
     `contextSteer` never gets to fight the car it is being asked to walk into,
     small enough that the visible journey is still a real walk across real
     ground. */
  const APPROACH_R = 4.0;
  const arcs = [];
  function arcOf(ped) { for (let i = 0; i < arcs.length; i++) if (arcs[i].ped === ped) return arcs[i]; return null; }

  /* THE ONE-LINE ADOPTION. Every follower brain asks this before it writes a
     transform; true means this file owns the body right now. It is also what
     makes "wait here" a STATE rather than a popup — a waiting follower is one
     whose brain politely declines to follow. Degrade-safe by construction:
     the callers all read `CBZ.boardingHolds && CBZ.boardingHolds(p)`. */
  CBZ.boardingHolds = function (ped) {
    if (!ped) return false;
    if (ped._cbzArc || ped._boardOwn) return true;   // mid-arc: we are steering
    if (ped._cbzSeat) return true;              // seated: npclife holds it
    if (ped._cbzWait) return true;              // ordered to hold this spot
    if (ped._cbzBag && ped._cbzBag.job) return true;   // running money
    if (ped._cbzDriving) return true;           // at the wheel
    if (ped._houseRun) return true;             // through somebody's house, a room each (city/takeover.js)
    // on a job against somebody (rob / scare / tail); a SIC job leaves the
    // body to the companion brain, which fights the target it is handed
    if (ped._cbzJob && (ped._cbzJob.verb !== "sic" || ped._cbzJob.phase === "back")) return true;
    return false;
  };

  function beginArc(ped, veh, seat, dir, opts) {
    if (!on() || !usable(ped) || !veh || !seat) return false;
    if (ped._cbzArc) return false;
    opts = opts || {};
    const a = {
      ped: ped, veh: veh, seat: seat, dir: dir,
      phase: dir === "in" ? "walk" : "open",
      t: 0, walkT: 0, u: 0, run: !!opts.run,
      leaf: leafFor(veh, seat),
      // everything the follower brains own, put back the way we found it
      save: { state: ped.state, speed: ped.speed, pause: ped.pause, controlled: ped.controlled },
      lastX: ped.pos.x, lastZ: ped.pos.z,
      onDone: opts.onDone || null, role: opts.role || "crew",
    };
    if (dir === "in" && !claimSeat(veh, seat, ped)) return false;
    ped._cbzArc = a;
    ped.rage = null; ped.path = null; ped.finalGoal = null;
    /* THIS BODY HAS BEEN SEEN. `_spawnHidden` is peds.js's "do not reveal yet"
       latch, and npclife's attach honours it so a stadium spectator does not
       pop in six metres from the camera — correct, and exactly wrong here. A
       companion is not a crowd row: he has just walked across the street in
       front of you to reach this door, so he is already revealed by the time
       he sits down. Measured on the storyboard plate before this line existed:
       endedInsideCabin 1, visibleInsideCabin 0 — a man correctly seated in the
       car and invisible through the glass he was put there to be seen through. */
    ped._spawnHidden = false;
    if (ped.group) ped.group.visible = true;
    if (dir === "in") {
      crewOf(veh)[seat.id] = ped;               // claim it before the walk, so
      ped._cbzClaim = { veh: veh, id: seat.id }; // two companions never race
    }
    arcs.push(a);
    TALLY.arcsRun++;
    return true;
  }

  function endArc(a, ok) {
    const i = arcs.indexOf(a); if (i >= 0) arcs.splice(i, 1);
    const ped = a.ped;
    if (!ok && ped && CBZ.moves && CBZ.moves.carBeat && CBZ.moves.carBeat(ped) && CBZ.moves.carAbort) {
      try { CBZ.moves.carAbort(ped); } catch (e) {}
    }
    if (ped) {
      ped._cbzArc = null;
      ped._boardRun = false;
      ped._boardOwn = false;
      if (!ok && ped._cbzClaim && ped._cbzClaim.veh === a.veh) {
        const c = a.veh._cbzCrew;
        if (c && c[ped._cbzClaim.id] === ped) c[ped._cbzClaim.id] = null;
        releaseSeat(a.veh, a.seat, ped);
      }
      ped._cbzClaim = null;
      if (!ped._cbzSeat) {
        /* GIVE THE BODY BACK. `_boardOwn` is cleared above; `inCar` is cleared
           here because a failed arc must never leave a living person carrying
           the engine's "I am riding in a vehicle" flag — that latch is what
           makes peds.js skip a body entirely, and nobody else would ever be
           there to release it. */
        ped.inCar = false;
        if (!ok && !ped.dead) {
          ped.state = a.save.state || "walk";
          ped.speed = 0;
          ped.pause = Math.max(ped.pause || 0, 0.3);
          if (ped.target && ped.target.set) ped.target.set(ped.pos.x, 0, ped.pos.z);
        }
      }
    }
    if (!ok) TALLY.arcsFailed++;
    if (a.leaf) poseLeaf(a.leaf, a.seat, 0);
    if (a.onDone) { try { a.onDone(ok); } catch (e) {} }
  }

  /* An arc dies the moment its premise does — the body, the vehicle, the mode.
     FEAR OUTRANKS THE ORDER: `cityScare` is the one decision about whether a
     person freezes or bolts, and a companion who has decided to run is not
     going to calmly open a car door first. That is not a failure of the arc,
     it is the arc losing an argument to a better system, so it is counted
     separately from the ones that broke. */
  function arcInvalid(a) {
    if (!inCity() || !on()) return true;
    const ped = a.ped, veh = a.veh;
    if (!usable(ped)) return true;
    if (!veh || veh.dead || !(veh.group && veh.group.parent)) return true;
    if (a.dir === "in" && (ped.state === "flee" || ped.fear > 55) && !a.seatedAlready) {
      TALLY.scareAborts++;
      return true;
    }
    return false;
  }

  // the point a body occupies at fraction u of the STEP: outside → aperture →
  // seat, all in vehicle-local space, so a moving car carries them correctly.
  function stepLocal(seat, u, out) {
    const o = out || _v2;
    if (u < 0.45) {
      const k = u / 0.45;
      o.set(seat.outX + (seat.doorX - seat.outX) * k, 0, seat.outZ + (seat.doorZ - seat.outZ) * k);
    } else {
      const k = (u - 0.45) / 0.55;
      const s = k * k * (3 - 2 * k);
      o.set(seat.doorX + (seat.x - seat.doorX) * s, 0, seat.doorZ + (seat.z - seat.doorZ) * s);
    }
    return o;
  }

  function startCarBeats(a) {
    const ped = a.ped, veh = a.veh, seat = a.seat;
    if (!seat || !seat.hinge || !CBZ.moves || !CBZ.moves.board) return false;
    const V = carSpec(veh, seat, ped, { run: a.run });
    if (!V) return false;
    a.mvDone = 0;
    const ok = CBZ.moves.board(ped, V, {
      onDone: function () { a.mvDone = 1; }, onAbort: function () { a.mvDone = -1; },
    });
    if (!ok) return false;
    a.phase = "mv"; a.t = 0;
    return true;
  }

  function sit(a) {
    const ped = a.ped, veh = a.veh, seat = a.seat;
    const NL = CBZ.npcLife;
    if (!NL || !NL.attach) return false;
    /* A CAR SEAT IS SAT LIKE THE PLAYER SITS IT — through the ONE placement
       (vehicles.js CBZ.carSeatPlacement): rooted on the cabin FLOOR in the
       car's visual frame, cushion declared in the scaled group's units, and
       the rig fitted by CBZ.carSeatFit for THIS body. That is exactly the
       pose the door beats (carSpec below) land a body in, so the hand-off
       from the last beat to the held seat does not move. npclife applies the
       fit, re-asserts it every frame and hands the body back its own size on
       detach — this file no longer scales the rig itself (it used to, after
       the attach, with a second cheaper fit for seats without a hinge).
       Aircraft rows and holds keep their own authored records. */
    const pl = (carSeatKind(seat) && CBZ.carSeatPlacement) ? CBZ.carSeatPlacement(veh, seat.id) : null;
    let anchor, parent;
    if (pl) { anchor = pl.anchor; parent = pl.parent; }
    else {
      anchor = {
        x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw || 0,
        pose: seat.pose || "sit", state: seat.pose === "stand" ? "idle" : "sit",
      };
      if (seat.cushionH != null) anchor.cushionH = seat.cushionH;
      if (seat.floorBelow != null) anchor.floorBelow = seat.floorBelow;
      parent = (seat.kind === "hold" && seat.hold && seat.hold.group) || (veh.group || veh);
    }
    if (!claimSeat(veh, seat, ped)) return false;
    ped._seatHold = true;
    let ok = false;
    try { ok = !!NL.attach(ped, parent, anchor); } catch (e) { ok = false; }
    if (!ok) return false;
    ped.inCar = veh;
    ped.controlled = true;
    ped._spawnHidden = false;
    if (ped.group) ped.group.visible = true;      // seen through the glass, which is the point
    ped._cbzSeat = { veh: veh, id: seat.id, seat: seat, role: a.role };
    if (seat.seatRef) seat.seatRef.occupant = ped;
    crewOf(veh)[seat.id] = ped;
    ped._cbzClaim = null;
    TALLY.boarded++;
    // riding with you is a favour, and the ledger that counts who is loyal is
    // the spine — a companion who gets in your car has done something for you.
    if (a.role !== "captive" && a.role !== "hostage" && CBZ.cityRelShift) {
      try { CBZ.cityRelShift(ped, "ranWork", 0.35); } catch (e) {}
    }
    // whatever they were carrying comes aboard with them
    if (CBZ.crewBags) CBZ.crewBags.aboard(ped, veh);
    return true;
  }

  function standUp(a) {
    const ped = a.ped, veh = a.veh, seat = a.seat;
    const w = worldOf(veh, seat.doorX, 0, seat.doorZ, _v);
    const gy = (w && CBZ.floorAt) ? (+CBZ.floorAt(w.x, w.z, ((veh.group && veh.group.position.y) || 0) + 0.5) || 0) : 0;
    // (the cabin fit is npclife's: detach hands the body back at its own size)
    if (ped._npcAttached && CBZ.cityUnseat) {
      // the ONE sanctioned exit — a detach at the door, not a shove
      try { CBZ.cityUnseat(ped, { x: w.x, z: w.z, y: gy, ground: true, door: true, state: "walk" }); } catch (e) {}
    } else if (w) {
      place(ped, w.x, gy, w.z, true);
    }
    ped.inCar = false;
    ped.controlled = !!a.save.controlled;
    if (seat.seatRef && seat.seatRef.occupant === ped) seat.seatRef.occupant = null;
    const c = veh._cbzCrew; if (c && c[seat.id] === ped) c[seat.id] = null;
    releaseSeat(veh, seat, ped);
    // restrain.js's captive list is a public field on the car; a body that
    // leaves through this door leaves that list too, or "drag them out" keeps
    // offering to remove somebody who is already standing on the pavement.
    if (veh._captives) {
      const k = veh._captives.indexOf(ped);
      if (k >= 0) veh._captives.splice(k, 1);
      if (veh._captive === ped) veh._captive = veh._captives[0] || null;
    } else if (veh._captive === ped) veh._captive = null;
    ped._cbzSeat = null;
    ped.pause = Math.max(ped.pause || 0, 0.35);     // find your feet
    /* HAND THE RESTRAINT FSM ITS STATE BACK. restrain.js's `in_vehicle` branch
       re-asserts `pos = car.pos` every frame for the legacy hidden rig, so a
       tied man we just walked out of the car would be dragged back into it at
       38.5 with the state still reading "riding". He is standing on the kerb
       and he is still tied: that is `cuffed`, and saying so is what keeps the
       two systems from arguing. He stays cuffed — getting out of a car is not
       getting free. */
    if (ped.restraint && (ped.restraint.state === "in_vehicle" || ped.restraint.state === "boarding")) {
      ped.restraint.state = "cuffed";
      ped.restraint.vehicle = null;
      if (CBZ.interactions && CBZ.interactions.refresh) { try { CBZ.interactions.refresh(); } catch (e) {} }
    }
    TALLY.alighted++;
    return true;
  }

  /* NO ARC, NO DOOR. Every leaf is posed by exactly one live arc and hidden by
     its teardown — but "hidden by its teardown" is a promise made in five
     places, and the storyboard caught a leaf standing open on a car nobody was
     boarding. A per-frame sweep makes it structural instead of a promise: a
     leaf that no arc claimed THIS frame is shut, so the only way a car door can
     be open is that somebody is going through it right now. */
  const _posed = [];
  function sweepLeaves() {
    for (let i = 0; i < _leaves.length; i++) {
      const rec = _leaves[i];
      if (rec.g.real) {
        const grp = rec.g.veh && rec.g.veh.group;
        if (!grp || !grp.parent) { _leaves.splice(i--, 1); continue; }
        if (_posed.indexOf(rec.g) >= 0) continue;
        if (rec.g.t > 0) { rec.g.t = 0; CBZ.carDoorPose(rec.g.veh, rec.g.id, 0); }
        continue;
      }
      if (!rec.g.parent) { _leaves.splice(i--, 1); continue; }
      if (_posed.indexOf(rec.g) >= 0) continue;
      if (rec.g.visible) { rec.g.visible = false; rec.g.rotation.y = 0; }
    }
    _posed.length = 0;
  }

  // TACTICAL / BAIL DOORS LEFT OPEN: when an officer or panicked occupant climbs
  // out of a stopped car without pausing to slam the door behind them, the door
  // stays swung open naturally instead of snapping shut on frame 1 — and eases
  // shut cleanly if the car starts rolling, is taken by the player, or someone
  // else starts using that door.
  const keptOpenDoors = [];
  function keepDoorOpen(veh, seat, t) {
    if (!veh || !seat) return;
    const leaf = leafFor(veh, seat);
    if (!leaf) return;
    const doorId = seat.doorId || seat.id;
    const openT = t == null ? 0.96 : Math.max(0.1, Math.min(1, t));
    for (let i = 0; i < keptOpenDoors.length; i++) {
      const k = keptOpenDoors[i];
      if (k.veh === veh && k.doorId === doorId) { k.leaf = leaf; k.seat = seat; k.t = openT; k.closing = false; return; }
    }
    keptOpenDoors.push({ veh: veh, seat: seat, leaf: leaf, doorId: doorId, t: openT, closing: false });
  }
  // Open leaves have individual hinges. Shut ones share a batched mesh,
  // so resolve the point against this model's door seams in its own frame.
  function doorHit(veh, point, object) {
    if (!carArcOn() || !veh || !point || !object || !veh.group || !CBZ.carDoors) return null;
    let spec;
    for (let node = object; node && node !== veh.group; node = node.parent) {
      if (node.userData?.carDoor) { if (node._off) return null; spec = node.userData.carDoor; break; }
    }
    if (!spec) {
      const doors = CBZ.carDoors(veh);
      if (!doors?.length) return null;
      const p = frameOf(veh).worldToLocal(_v.copy(point));
      spec = doors.find(d => d.side * p.x > Math.abs(d.hx) - 0.18 && Math.abs(p.x - d.hx) < 0.2 &&
        p.z >= d.z0 && p.z <= d.z1 && p.y >= d.y0 && p.y <= d.y1 && !CBZ.carDoorOpenT(veh, d.id));
    }
    if (!spec) return null;
    const pos = worldOf(veh, spec.hx, spec.belt, (spec.z0 + spec.z1) / 2, new THREE.Vector3());
    return { veh, doorId: spec.id, pos, group: veh.group };
  }
  function toggleDoor(hit) {
    const { veh, doorId } = hit, P = CBZ.player;
    if (!P || P.dead || P.driving || P._doorArc || P._aircraft || P._swim || !P.pos ||
        !veh || veh.dead || veh.player || veh._cineLocked || veh._exploded || !veh.group?.parent ||
        pArc || doorBusy(veh, doorId) || CBZ.pullOut?.busy?.(veh) ||
        arcs.some(a => a.veh === veh && a.seat?.doorId === doorId) ||
        Math.max(Math.abs(veh.v || 0), Math.hypot(veh.vx || 0, veh.vz || 0)) > 1.2) return false;
    const seat = seatsOf(veh)?.find(s => s.doorId === doorId);
    const spec = realDoorFor(veh, seat);
    if (!spec) return false;
    const p = worldOf(veh, spec.hx, spec.belt, (spec.z0 + spec.z1) / 2, _v);
    if (Math.abs(P.pos.y - p.y) > 2.35 || Math.hypot(P.pos.x - p.x, P.pos.z - p.z) > 2.35) return false;
    let k = keptOpenDoors.find(entry => entry.veh === veh && entry.doorId === doorId);
    if (!k) {
      const leaf = leafFor(veh, seat);
      if (!leaf) return false;
      const t = CBZ.carDoorOpenT(veh, doorId) || 0;
      if (veh.locked && !t) return false;
      k = { veh, seat, leaf, doorId, t, closing: t > 0 };
      keptOpenDoors.push(k);
    } else k.closing = !k.closing;
    k.opening = !k.closing;
    if (k.opening) doorSound(veh, false);
    return true;
  }
  function releaseKeptDoor(veh, doorId) {
    for (let i = keptOpenDoors.length - 1; i >= 0; i--) {
      const k = keptOpenDoors[i];
      if (k.veh === veh && (!doorId || k.doorId === doorId)) keptOpenDoors.splice(i, 1);
    }
  }
  function stepKeptDoors(dt) {
    if (!keptOpenDoors.length) return;
    const MV = CBZ.moves;
    for (let i = keptOpenDoors.length - 1; i >= 0; i--) {
      const k = keptOpenDoors[i], v = k.veh;
      if (!v || v.dead || v._exploded || !v.group || !v.group.parent) { keptOpenDoors.splice(i, 1); continue; }
      // Hand off cleanly if the player or another alighting/boarding body took this door
      if (pArc && pArc.car === v && (pArc.seat && (pArc.seat.doorId || pArc.seat.id) === k.doorId)) { keptOpenDoors.splice(i, 1); continue; }
      let claimed = false;
      for (let j = 0; j < arcs.length; j++) {
        const a = arcs[j];
        if (a && a.veh === v && a.seat && (a.seat.doorId || a.seat.id) === k.doorId) { claimed = true; break; }
      }
      if (!claimed && MV && MV.carBeat) {
        for (let j = 0; j < alighting.length; j++) {
          const r = alighting[j];
          if (r && r.car === v && r.doorId === k.doorId && MV.carBeat(r.ped)) { claimed = true; break; }
        }
      }
      if (claimed) { keptOpenDoors.splice(i, 1); continue; }
      if (v.player || Math.abs(v.v || 0) > 1.2 || Math.hypot(v.vx || 0, v.vz || 0) > 1.2) k.closing = true;
      if (k.opening && !k.closing) {
        k.t = Math.min(1, k.t + dt / 0.42);
        if (k.t === 1) k.opening = false;
      }
      if (k.closing) {
        k.t = Math.max(0, k.t - dt / 0.45);
        poseLeaf(k.leaf, k.seat, k.t);
        if (k.t <= 0.002) {
          keptOpenDoors.splice(i, 1);
          const cam = CBZ.camera && CBZ.camera.position;
          if (CBZ.sfx && cam && Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z) < 35) {
            doorSound(v, true);
          }
        }
      } else {
        poseLeaf(k.leaf, k.seat, k.t);
      }
    }
  }

  CBZ.onUpdate(33.5, function (dt) {
    stepKeptDoors(dt);
    if (!arcs.length) { if (_leaves.length) sweepLeaves(); return; }
    for (let i = arcs.length - 1; i >= 0; i--) {
      const a = arcs[i];
      if (arcInvalid(a)) { endArc(a, false); continue; }
      a.t += dt;
      const ped = a.ped, veh = a.veh, seat = a.seat;

      /* ---- IN: walk — the CROSSING, on the shared mover ---------------------
         We write the goal and peds.js's own move() walks it: context steering,
         crowd separation, the 3-pass depenetration, the vault probe, and
         animChar off the real speed. This is "walk or run from where they are",
         and it must be the shared mover or it is not walking, it is a lerp. */
      if (a.phase === "walk") {
        // SOMEBODY STILL HAS HIM. An escort lets go over a third of a second; the car took him from the first of it, both put him
        // where they wanted him, and when the hands were off he was where the car had got to: 67 cm on in one picture
        const V = ped._verbS;
        if (V && !V.done && V.t === ped && (a.heldT = (a.heldT || 0) + dt) < 2) { a.t = 0; continue; }
        a.walkT += dt;
        const w = worldOf(veh, seat.outX, 0, seat.outZ, _v);
        ped.state = "walk";
        ped.path = null;
        if (ped.target && ped.target.set) ped.target.set(w.x, 0, w.z);
        const d = Math.hypot(w.x - ped.pos.x, w.z - ped.pos.z);
        ped._boardRun = a.run || d > 9;            // far away? you jog to the car
        if (a.leaf) poseLeaf(a.leaf, seat, Math.max(0, Math.min(1, (3.2 - d) / 2.2)));
        /* HAND OVER EARLY, AND HERE IS WHY. The shared navigation is RIGHT to
           refuse the last two metres: `cityNav.contextSteer` reads the car as
           what it is — a collider — bends the heading away from it and raises
           `blocked`, which cuts the forward step to a quarter. Measured on the
           storyboard plate: two companions covered 3.75 m of a 9.5 m walk in
           eight seconds, crabbing sideways beside the door they were trying to
           reach. Navigation exists to route AROUND vehicles; walking INTO one
           is choreography, and aircraft_doors.js made exactly this call for the
           player when it guides him the final stretch itself. So the crossing
           is navigation and the last 4 m are the arc's. `_boardOwn` is the latch
         peds.js honours for that handover — deliberately NOT `inCar`, which
         means "riding in that car" and which vehicles.js answers by snapping
         the body to the car's origin (measured: a 5.84 m jump in one tick, the
         exact glitch this file exists to delete). */
        /* THE DOOR BEATS ARE FOR THE LAST FOUR METRES. They used to take him
           over after fourteen seconds wherever he was, and they bring a body
           to the handle in the time a reach takes: two agents still 25 m from
           the car crossed it at 170 m/s (page, 2026-12-22). While he is
           getting nearer he keeps walking; stuck a few metres off, he is
           guided in on foot (below); stuck further off, he is not in this car. */
        if (a.near == null || d < a.near - 0.5) { a.near = d; a.nearT = a.walkT; }
        const late = a.walkT > 14 && a.walkT - a.nearT > 3;
        if (late && d > 10) { endArc(a, false); continue; }
        if (d < APPROACH_R || late) {
          a.phase = "approach"; a.t = 0; a.appT = 0;
          ped._boardRun = false;
          ped._boardOwn = true;                    // peds.js hands the body over
          if (d < APPROACH_R) startCarBeats(a);    // a car door: the posture layer's beats
        }
        continue;
      }
      /* ---- a CAR door: CBZ.moves.board / .alight own the body (walk to the
         handle, pull, step in, sit — or out and clear) and call back when
         the body is in the seat or on the kerb. */
      if (a.phase === "mv") {
        if (!a.mvDone) { if (a.t > 12) endArc(a, false); continue; }
        if (a.mvDone < 0) { endArc(a, false); continue; }
        if (a.dir === "in") {
          if (!sit(a)) { endArc(a, false); continue; }
          a.phase = "close"; a.t = 0;
        } else {
          ped._boardOwn = false;
          ped.state = "walk";
          if (ped.target && ped.target.set) ped.target.set(ped.pos.x, 0, ped.pos.z);
          endArc(a, true);
        }
        continue;
      }
      /* ---- IN: approach — the last few metres, guided, still on foot -------
         Not a teleport and not an ease-to-a-pose: a real walk at a real speed,
         with the legs driven off the distance actually covered (restrain.js's
         idiom, and the only honest way to animate a body somebody else moved).
         Bounded, so a blocked kerb can never wedge the arc. */
      if (a.phase === "approach") {
        a.appT += dt;
        const w = worldOf(veh, seat.outX, 0, seat.outZ, _v);
        const dx = w.x - ped.pos.x, dz = w.z - ped.pos.z;
        const d = Math.hypot(dx, dz);
        if (a.leaf) poseLeaf(a.leaf, seat, Math.max(0, Math.min(1, (3.2 - d) / 2.2)));
        if (d > 0.28 && a.appT < 4.0) {
          const spd = a.run ? 3.6 : 2.6;
          const stepD = Math.min(d, spd * dt);
          const wasX = ped.pos.x, wasZ = ped.pos.z;
          place(ped, ped.pos.x + (dx / d) * stepD, 0, ped.pos.z + (dz / d) * stepD);
          ped.group.rotation.y = CBZ.lerpAngle
            ? CBZ.lerpAngle(ped.group.rotation.y, Math.atan2(dx, dz), 1 - Math.pow(0.0009, dt))
            : Math.atan2(dx, dz);
          const moved = Math.hypot(ped.pos.x - wasX, ped.pos.z - wasZ) / Math.max(dt, 1e-4);
          if (CBZ.animChar) { try { CBZ.animChar(ped.char, moved, dt); } catch (e) {} }
          continue;
        }
        a.phase = "open"; a.t = 0;
        continue;
      }
      // ---- IN/OUT: the door stands open, and you can see in ------------------
      if (a.phase === "open") {
        if (a.leaf) poseLeaf(a.leaf, seat, Math.min(1, 0.35 + a.t / 0.4));
        if (a.dir === "out" && !a.unseated && seat.hinge && CBZ.moves && CBZ.moves.alight) {
          a.unseated = true;
          standUp(a);
          ped._boardOwn = true;
          const V = carSpec(veh, seat, ped, { alight: true });
          a.mvDone = 0;
          if (V && CBZ.moves.alight(ped, V, {
            onDone: function () { a.mvDone = 1; }, onAbort: function () { a.mvDone = -1; },
          })) { a.phase = "mv"; a.t = 0; continue; }
          a.phase = "step"; a.t = 0; a.u = 0;
          continue;
        }
        if (a.dir === "out" && !a.unseated) {
          if (a.t >= 0.34) {
            a.unseated = true;
            standUp(a);
            // hold the body OUT of peds.js's mover for the length of the step,
            // or its steering would fight the walk back through the aperture
            ped._boardOwn = true;
            a.phase = "step"; a.t = 0; a.u = 0;
          }
          continue;
        }
        if (a.t >= 0.38) {
          if (a.dir === "in") { ped.state = "walk"; ped._boardOwn = true; }
          a.phase = "step"; a.t = 0; a.u = 0;
          a.stepFrom = { x: ped.pos.x, z: ped.pos.z };
        }
        continue;
      }
      // ---- the STEP: through the aperture, continuous, never a jump ---------
      if (a.phase === "step") {
        const dur = seat.kind === "hold" ? 1.35 : 0.72;
        a.u = Math.min(1, a.u + dt / dur);
        /* THE OUT LEG STARTS AT THE APERTURE, NOT AT THE SEAT. `standUp` has
           already run — `cityUnseat` put the body down at the door, which is
           u = 0.45 on this curve. Running the full curve backwards would jump
           him back INTO the chair for one frame and then walk him out of it,
           which is a teleport the audit would (correctly) count. */
        const uu = a.dir === "in" ? a.u : 0.45 * (1 - a.u);
        const L = stepLocal(seat, uu, _v2);
        const w = worldOf(veh, L.x, 0, L.z, _v);
        /* START FROM WHERE THE FEET ACTUALLY ARE. The walk beat ends when the
           body is WITHIN reach of the door point, not standing exactly on it —
           steering and separation see to that — so snapping onto the curve's
           first sample would be a metre-scale jump on frame one. Blending out
           of the real stopping position over the first quarter of the step
           makes the join continuous BY CONSTRUCTION rather than by luck, which
           is the difference between an invariant and a tolerance. */
        if (a.dir === "in" && a.stepFrom && a.u < 0.25) {
          const k = a.u / 0.25;
          w.x = a.stepFrom.x + (w.x - a.stepFrom.x) * k;
          w.z = a.stepFrom.z + (w.z - a.stepFrom.z) * k;
        }
        const wasX = ped.pos.x, wasZ = ped.pos.z;
        let y = 0;
        if (seat.inY != null) {
          // walk UP onto a deck, do not levitate — height is a function of how
          // far through the aperture you are (aircraft_doors.js's own fix)
          const k = Math.max(0, Math.min(1, (uu - 0.45) / 0.55));
          y = seat.inY * (k * k * (3 - 2 * k));
        }
        place(ped, w.x, y, w.z);
        // face into the doorway on the way in, out of it on the way out
        const carYaw = yawOf(veh);
        const faceIn = carYaw + (seat.yaw || 0);
        const faceDoor = carYaw + seat.side * Math.PI * 0.5;
        const bl = Math.max(0, Math.min(1, (uu - 0.35) / 0.45));
        ped.group.rotation.y = CBZ.lerpAngle
          ? CBZ.lerpAngle(faceDoor, faceIn, a.dir === "in" ? bl : (1 - bl))
          : faceIn;
        // peds.js skips a body with `inCar` set, so its animChar never runs —
        // drive the legs off the measured displacement (restrain.js's idiom)
        const moved = Math.hypot(ped.pos.x - wasX, ped.pos.z - wasZ) / Math.max(dt, 1e-4);
        if (CBZ.animChar) { try { CBZ.animChar(ped.char, moved, dt); } catch (e) {} }
        if (a.u >= 1) {
          if (a.dir === "in") {
            if (!sit(a)) { endArc(a, false); continue; }
          } else {
            ped._boardOwn = false;
            ped.state = "walk";
            if (ped.target && ped.target.set) ped.target.set(ped.pos.x, 0, ped.pos.z);
          }
          a.phase = "close"; a.t = 0;
        }
        continue;
      }
      // ---- the door closes behind you --------------------------------------
      if (a.phase === "close") {
        if (a.leaf) poseLeaf(a.leaf, seat, Math.max(0, 1 - a.t / 0.42));
        if (a.t >= 0.42) { a.seatedAlready = true; endArc(a, true); }
        continue;
      }
      endArc(a, false);
    }
    sweepLeaves();
  });

  // ============================================================
  //  THE SQUAD — five follower kinds, one list.
  // ============================================================
  function detailMembers() {
    const out = [];
    const P = CBZ.protection;
    if (!P || typeof P.details !== "function") return out;
    let list = null;
    try { list = P.details(); } catch (e) { return out; }
    if (!list) return out;
    const arr = Array.isArray(list) ? list : Object.keys(list).map(function (k) { return list[k]; });
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i];
      if (!d || !d.principal || d.principal.kind !== "player") continue;
      const m = d.memberPedRefs || [];
      for (let k = 0; k < m.length; k++) if (usable(m[k])) out.push(m[k]);
    }
    return out;
  }

  /* Everybody who is WITH you. The roles matter because they decide the seat
     (a cuffed man rides in the back) and what a favour is worth. */
  function squad(maxD) {
    const P = CBZ.player;
    if (!P || !inCity()) return [];
    const R = maxD || 60, R2 = R * R;
    const out = [], seen = new Set();
    const g = G() || {};
    function add(p, role) {
      if (!usable(p) || seen.has(p)) return;
      const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z;
      if (!p._cbzSeat && dx * dx + dz * dz > R2) return;
      seen.add(p);
      out.push({ ped: p, role: role });
    }
    if (g.cityHostage) add(g.cityHostage, "hostage");
    if (g.cityPartner && g.cityPartner.companion && !g.cityPartner.kidnapped) add(g.cityPartner, "partner");
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead) continue;
      if (p.companion) add(p, "crew");
      else if (p.restraint && (p.restraint.state === "escorted" || p.restraint.state === "cuffed" || p.restraint.state === "in_vehicle")) add(p, "captive");
    }
    const guards = detailMembers();
    for (let i = 0; i < guards.length; i++) add(guards[i], "guard");
    return out;
  }
  CBZ.followerSquad = function (maxD) { return squad(maxD); };

  // ============================================================
  //  ORDERS
  // ============================================================
  function vehOf(opts) {
    if (opts && opts.veh) return opts.veh;
    const P = CBZ.player;
    if (P && P._aircraft) return P._aircraft;
    if (P && P.driving && P._vehicle) return P._vehicle;
    if (P && P._vehicle) return P._vehicle;
    return null;
  }
  function nearestBoardable(x, z, r) {
    let best = null, bd = (r || 22) * (r || 22);
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || !c.group || !c.group.parent) continue;
      if (!c.player && !c.owned && !c.stolen) continue;
      const dx = c.pos.x - x, dz = c.pos.z - z, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = c; }
    }
    return best;
  }

  function orderBoard(ped, role, opts) {
    if (!ordersOn()) return false;
    const veh = vehOf(opts) || nearestBoardable(CBZ.player.pos.x, CBZ.player.pos.z, 26);
    if (!veh) return false;
    if (ped._cbzSeat && ped._cbzSeat.veh === veh) return true;
    if (ped._cbzArc) return false;
    if (ped._cbzSeat) orderAlight(ped, { silent: true });
    // (a named seat, when it is free: the woman whose truck it is sits beside you, not between you)
    const named = opts && opts.slot && opts.slot !== "driver" ? seatById(veh, opts.slot) : null;
    const seat = named && !seatTaken(veh, named) ? named : pickSeat(veh, ped, (opts && opts.slot === "driver") ? "driver" : role);
    if (!seat) {
      /* NO ROOM. This is a STATE, not a popup: they stop trying, hold where
         they are, and the fact is readable from the audit and from the fact
         that they are standing beside a full car. */
      ped._cbzNoSeat = 2.5;
      TALLY.seatFull++;
      return false;
    }
    ped._cbzWait = null;
    return beginArc(ped, veh, seat, "in", { role: role, run: !!(opts && opts.run) });
  }
  function orderAlight(ped, opts) {
    if (!ped) return false;
    const s = ped._cbzSeat;
    if (!s) {
      if (ped._cbzArc && ped._cbzArc.dir === "in") { endArc(ped._cbzArc, false); return true; }
      return false;
    }
    if (ped._cbzArc) return false;
    if (ped._cbzDriving) stopDriving(ped);
    return beginArc(ped, s.veh, s.seat, "out", { role: s.role, onDone: opts && opts.onDone });
  }

  function order(ped, verb, opts) {
    if (!ordersOn() || !usable(ped)) return false;
    opts = opts || {};
    let ok = false;
    const role = opts.role || roleOf(ped);
    if (verb === "board" || verb === "in") ok = orderBoard(ped, role, opts);
    else if (verb === "alight" || verb === "out") ok = orderAlight(ped, opts);
    else if (verb === "wait") {
      ped._cbzWait = { x: opts.x != null ? opts.x : ped.pos.x, z: opts.z != null ? opts.z : ped.pos.z };
      ped._cbzBag = null;
      ok = true;
    } else if (verb === "follow") {
      ped._cbzWait = null; ped._cbzBag = null;
      ok = true;
    } else if (verb === "bags") {
      ped._cbzWait = null;
      ped._cbzBag = { job: "seek", to: opts.to || null, lot: opts.lot || null };
      ok = true;
    } else if (verb === "drive") {
      ok = orderDrive(ped, opts);
    } else if (verb === "rob" || verb === "scare" || verb === "sic" || verb === "tail") {
      ok = orderOn(ped, verb, opts.target);
    }
    if (ok) TALLY.ordersServed++;
    return ok;
  }
  function roleOf(ped) {
    if (!ped) return "crew";
    if (ped.restraint) return "captive";
    if (ped.hostage) return "hostage";
    const g = G();
    if (g && g.cityPartner === ped) return "partner";
    if (ped.companion) return "crew";
    return "guard";
  }
  CBZ.followerOrder = order;
  CBZ.followerOrderAll = function (verb, opts) {
    const s = squad(opts && opts.maxD);
    let n = 0;
    for (let i = 0; i < s.length; i++) {
      if (opts && opts.roles && opts.roles.indexOf(s[i].role) < 0) continue;
      if (order(s[i].ped, verb, Object.assign({ role: s[i].role }, opts || {}))) n++;
    }
    return n;
  };

  // ============================================================
  //  "GET IN" IS IMPLICIT. You open your door; they come to theirs.
  // ============================================================
  function squadBoard(veh, opts) {
    if (!on() || !veh) return 0;
    const s = squad(45);
    let n = 0;
    for (let i = 0; i < s.length; i++) {
      const p = s[i].ped;
      if (p._cbzSeat || p._cbzArc || p._cbzWait) continue;
      // a captive only rides if you are actually escorting him somewhere
      if (s[i].role === "captive" && p.restraint && p.restraint.state === "cuffed" &&
          Math.hypot(p.pos.x - CBZ.player.pos.x, p.pos.z - CBZ.player.pos.z) > 9) continue;
      if (orderBoard(p, s[i].role, { veh: veh, run: true })) n++;
    }
    if (!n) {
      // nobody got a seat and somebody wanted one — say it once, quietly
      for (let i = 0; i < s.length; i++) if (s[i].ped._cbzNoSeat > 0) { note("No room left · " + nameOf(s[i].ped) + " waits.", 1.6); break; }
    }
    return n;
  }
  /* `opts.freeOnly` gets out everyone who is aboard BY CHOICE and leaves the
     tied and the terrified where they are — which is what has to happen when
     you step out of your own car: your crew and your paid security pile out
     with you, and the man you have cuffed on the back seat does NOT, because
     opening his door for him is a decision you make, not a side effect of
     yours. He comes out through restrain.js's own verb. */
  function squadAlight(veh, opts) {
    let n = 0;
    const c = veh && veh._cbzCrew;
    if (!c) return 0;
    for (const k in c) {
      const p = c[k];
      if (!p || !p._cbzSeat) continue;
      if (opts && opts.freeOnly) {
        const r = p._cbzSeat.role;
        if (r === "captive" || r === "hostage" || p.restraint || p.hostage) continue;
      }
      if (orderAlight(p)) n++;
    }
    return n;
  }
  CBZ.boarding = {
    doorHit, toggleDoor, doorLost: releaseKeptDoor,
    playerCar: function () { return pArc ? pArc.car : null; },
    takingWheel: function () { return !!(pArc && (pArc.pulled || (pArc.theft && pArc.phase === "seq"))); },
    seatsOf: seatsOf, seatById: seatById, helpWith: helpWith, helpSpot: helpSpot,
    // the leaf pushed shut by somebody outside it: his palm on the free edge (t as `door`)
    shutBy: function (by, car, id) { const s = seatById(car, id); if (s && by) { try { carHand(by, car, s, leafFor(car, s), "shut"); } catch (e) {} } },
    board: function (ped, veh, opts) { return orderBoard(ped, (opts && opts.role) || roleOf(ped), Object.assign({ veh: veh }, opts || {})); },
    alight: orderAlight,
    aboard: function (veh) {
      const out = []; const c = veh && veh._cbzCrew;
      for (const k in (c || {})) { const p = c[k]; if (p && !p.dead && p._cbzSeat) out.push(p); }
      return out;
    },
    seatOf: function (ped) { return ped && ped._cbzSeat ? ped._cbzSeat.seat : null; },
    /* THE DOOR, WITHOUT AN ARC. A leaf is built and posed by this file and
       shut by the per-frame sweep above, which is exactly right — "the only
       way a car door can be open is that somebody is going through it right
       now". A player throwing himself out of a moving car IS somebody going
       through it; he simply is not running one of these arcs, because he is
       not an NPC being walked to a chair. So the seam is the pose call and
       nothing else: the caller re-asserts it every frame it wants the door
       open (order < 33.5) and the sweep shuts it the frame they stop, which
       keeps the invariant a sweep rather than a promise. */
    door: function (veh, seatId, t) {
      if (!on() || !veh) return false;
      const seat = seatById(veh, seatId || "shotgun");
      if (!seat) return false;
      const leaf = leafFor(veh, seat);
      if (!leaf) return false;
      poseLeaf(leaf, seat, t == null ? 1 : t);
      return true;
    },
    squadBoard: squadBoard, squadAlight: squadAlight,
    /* THE PULL-OUT'S BEATS (city/pullout.js): the same door spec the player,
       a companion and a carjack victim go through, for any body at any seat
       of any car. opts: jack/clear/shut/waitMax/run (see carSpec). */
    pullSpec: function (veh, seatId, actor, opts) {
      if (!carArcOn() || !veh) return null;
      const seat = seatById(veh, seatId || "driver");
      return seat ? carSpec(veh, seat, actor, opts || {}) : null;
    },
    doorBusy: function (veh, seatId) {
      const seat = seatById(veh, seatId || "driver");
      return !!(seat && doorBusy(veh, seat.doorId || seat.id));
    },
    arcs: function () { return arcs.length; },
    freeSeats: function (veh) {
      const s = seatsOf(veh); if (!s) return 0;
      let n = 0; for (let i = 0; i < s.length; i++) if (!seatTaken(veh, s[i])) n++;
      return n;
    },
    /* A BODY PUT IN BY SOMEBODY ELSE'S HANDS (city/restrain.js stow: the man
       you carried to the open door). seatFor(veh, id?) answers which car seat
       he goes in (the back first; never the wheel) and where its door is in
       the world: `x,z` where you stand to open it, `doorX,doorZ` the aperture.
       null = a full car, or not a car. load() puts him on that seat through
       sit(), the same seat placement every arc ends in: no walk of his own,
       the carrier is already standing at the open door. */
    seatFor: function (veh, seatId) {
      if (!on() || !veh) return null;
      const grp = veh.group || veh;
      if (veh.airClass || veh.aircraft || (grp && grp.userData && (grp.userData.cabin || grp.userData.cargoHold))) return null;
      const seat = seatId ? seatById(veh, seatId) : pickSeat(veh, null, "captive");
      if (!seat || !carSeatKind(seat) || seat.id === "driver") return null;
      if (!seatId && seatTaken(veh, seat)) return null;
      const w = worldOf(veh, seat.outX, 0, seat.outZ, new THREE.Vector3());
      const d = worldOf(veh, seat.doorX, 0, seat.doorZ, new THREE.Vector3());
      return (w && d) ? { id: seat.id, x: w.x, z: w.z, doorX: d.x, doorZ: d.z } : null;
    },
    load: function (ped, veh, seatId) {
      if (!on() || !usable(ped) || !veh || ped._cbzSeat || ped._cbzArc) return false;
      const seat = seatById(veh, seatId);
      if (!seat || !carSeatKind(seat) || seatTaken(veh, seat)) return false;
      return sit({ ped: ped, veh: veh, seat: seat, role: "captive" });
    },
  };

  // ============================================================
  //  THE PLAYER'S OWN DOOR — the beat the owner already loves, on a car.
  //  A wrap, per the sanctioned precedent (wanted.js:427 `_starsWrapped`):
  //  vehicles.js still commits, synchronously, at the handover.
  // ============================================================
  let pArc = null;
  /* THE BODY GOES THROUGH THE DOOR ON THE ONE POSTURE LAYER.
     Owner, 2026-09-29: "fix getting into cars" — "the human animation of it
     is bad." What ran here was a GLIDE (4.6 m/s, legs cycling over a lerp)
     to a point off the flank, half a second sliding upright into the
     aperture, and then vehicles.js popping the rig into the seat folded and
     shrunk to its cabin fit in one frame. Getting out was the same pop
     backwards. The beats now live where every other sit lives,
     entities/moves_posture.js CBZ.moves.board / .alight: walk to the
     handle, pull, step round the door, inboard leg in over the sill, duck,
     hips down onto the cushion, outer leg in — and the reverse. This file
     hands it the car (carSpec: the frame, the door, the seat, the fit the
     seat will hold) and does what only it knows: the door leaf and the
     hands on the car. Same beats for the player, a companion, a captive, a
     driver being dragged out. */
  const _cm = new THREE.Matrix4();
  /* SOMEBODY ELSE'S HANDS. A man with his hands tied behind him opens no door: the
     officer who has him does. helpWith(tied, officer) before he is put in; then his hand is on the
     handle, he brings the leaf round, and the flat of his hand is on the
     top of the man's head as he goes under the roof. helpSpot says where he stands for it. */
  const HELPER = new WeakMap(), HELPV = new WeakMap();
  function helpWith(who, by) { if (who) { if (by) HELPER.set(who, by); else { HELPER.delete(who); HELPV.delete(who); } } }
  function helpSpot(who, out) {
    const V = who && HELPV.get(who); if (!V || !V.veh || V.veh.dead) return null;
    const near = V._hb === "swing" || V._hb === "in", s = V.side, hw = Math.abs(V.doorX);
    out = V.toWorld(s * (hw + (near ? 0.46 : 0.40)), 0, V._z0 - (near ? 0.20 : 0.40), out || {});
    const f = V.toWorld(s * (hw + (near ? 0.1 : 0)), 0, V._z0 + 0.30, {}); out.fx = f.x; out.fz = f.z;
    return out;
  }
  function headHand(by, who) {
    const V = CBZ.verbs, ch = who === CBZ.player ? CBZ.playerChar : who.char, nk = ch && ch.neck; if (!V || !V.touch || !nk || !ch.group) return;
    nk.updateWorldMatrix(true, false);
    const hs = (ch.profile && ch.profile.headSize) || 0.4;
    _chP.set(0, hs * 0.98, -hs * 0.05).applyMatrix4(nk.matrixWorld); _chN.set(0, 1, 0);
    const yw = ch.group.rotation.y, bp = by.pos; _chA.set(_chP.x - bp.x, 0, _chP.z - bp.z); if (_chA.lengthSq() < 1e-4) _chA.set(Math.sin(yw), 0, Math.cos(yw)); _chA.normalize();
    V.touch(by, { point: _chP, normal: _chN, along: _chA, kind: "palm", sustain: true, key: "car-head", step: false });
  }
  /* THE WALK THROUGH A BUS, for whoever gets on or off one (moves_posture.js
     V.way). The body says where its gangway is, how high its floor lies along
     it (rises: [behind this z, this high]), which doors it has and the steps down from each (buses.js cabinInfo.gang). */
  const SPREAD = [0.15, 1.25, -1.15, 2.1, -2.0, 0.7];
  function gangWay(veh, seat, V, actor, opts) {
    const G = seat.gang, floor = (z) => { let y = G.floor; for (const [r, up] of G.rises) if (z < r) y = up; return y; }, me = actor === CBZ.player, D = G.doors, kit = CBZ.busKit;
    let di = 0; if (!seat.isDriver && seat.kind !== "driver" && D.length > 1 && !(me && !opts.alight)) for (let i = 1; i < D.length; i++) if (Math.abs(D[i].z - seat.z) < Math.abs(D[di].z - seat.z)) di = i;
    const d = D[di], s = d.side, zc = d.z, hw = Math.abs(V.doorX), wheel = seat.kind === "driver";
    const stand = wheel ? { x: seat.x - 0.32, z: seat.z } : { x: seat.x, z: seat.z + 0.36 }; stand.y = floor(stand.z);
    const P = [{ x: V.S.x, y: V.S.y, z: V.S.z }, stand], put = (x, z) => { const a = P[P.length - 1]; for (const [r] of G.rises) if ((a.z - r) * (z - r) < 0) { const up = a.z < z ? 1 : -1; P.push({ x: G.x, y: floor(r - 0.16 * up), z: r - 0.16 * up }, { x: G.x, y: floor(r + 0.16 * up), z: r + 0.16 * up }); } P.push({ x: x, y: floor(z), z: z }); };
    if (Math.abs(stand.x - G.x) > 0.12) put(G.x, stand.z);
    const aisle = P.length - 1; if (Math.abs(stand.z - zc) > 0.15) put(G.x, zc);
    for (const q of d.steps) P.push({ x: q[0], y: q[1], z: zc });
    const sill = P.length - 1; P.push({ x: s * (hw + 0.42), y: 0, z: zc, g: true });
    const lanes = veh._lanes || (veh._lanes = []), speed = () => (CBZ.pullOut ? CBZ.pullOut.speedOf(veh) : Math.abs(veh.v || 0)), L = lanes[di] || (lanes[di] = []);
    const W = { pts: P, stand: 1, aisle: aisle, sill: sill, lane: L, row: seat.row, side: seat.x < 0 ? -1 : 1, off: Math.abs(seat.x - G.x),
      pace: opts.alight ? (opts.victim || opts.fast || opts.hurry ? 2.5 : me ? 1.7 : 1.3) : opts.jack ? 2.3 : 1.6,
      wait: wheel || me ? 0 : 0.25 + ((seat.row * 7 + Math.round(seat.x * 10) * 3 + 60) % 9) * 0.1,
      moving: () => speed() > 1.2,
      may: function () {
        if (speed() > 1.2) return false; if (wheel || me) return true;
        // (whoever wants the wheel has the front steps first)
        return !(di === 0 && (pArc && pArc.car === veh && pArc.phase === "seq" || CBZ.pullOut && CBZ.pullOut.busy(veh)));
      },
      open: function () { return speed() <= 1.2 && (!kit || !kit.doorHold || kit.doorHold(veh, di, 0.9)); },
      // where he stands when he is out: not on the one before him, and not in a wall
      clear: function (pts) {
        const q = pts[pts.length - 1], k = SPREAD[(L.n = (L.n || 0) + 1) % SPREAD.length];
        q.x = s * (hw + (me ? 1.15 : 1.75)); q.z = zc + (me ? 0 : wheel ? 1.3 : k);
        const a = V.toWorld(s * (hw + 0.42), 0, zc, {}), b = V.toWorld(q.x, 0, q.z, {}), y = ground(a.x, a.z), hit = {};
        if (CBZ.sweepCircle && CBZ.sweepCircle(a, b, 0.3, y, y + 1.7, hit, { cars: true, skipCar: veh }) && hit.x != null) { const f = frameOf(veh).worldToLocal(_v.set(hit.x, y, hit.z)); q.x = s * Math.max(hw + 0.5, s * f.x); q.z = f.z; }
        V.C = { x: q.x, z: q.z }; return ground(a.x, a.z);
      } };
    function ground(x, z) { const y = (veh.group && veh.group.position.y) || 0; return CBZ.floorAt ? (+CBZ.floorAt(x, z, y + 0.5) || 0) : y; }
    V.C = { x: s * (hw + 1.5), z: zc }; P.push({ x: V.C.x, y: 0, z: V.C.z, g: true });
    V.H = opts.jack ? { x: s * (hw + 0.55), z: zc - 1.05 } : { x: s * (hw + 0.62), z: zc }; V.yawH = -s * Math.PI / 2;
    if (!opts.alight) {
      P.pop(); P.push({ x: V.H.x, y: 0, z: V.H.z, g: true }); P.reverse(); W.stand = P.length - 2; W.aisle = P.length - 1 - aisle; W.sill = P.length - 1 - sill;
    }
    if (opts.waitMax) V.waitMax = opts.waitMax + 5;
    V.way = W; V.beat = null; V.shut = null;
  }
  function carSpec(veh, seat, actor, opts) {
    // A fallback cabin record can include a door hinge even on a kayak.
    // The road alighting animation would drag the player off the pontoon
    // after boatStandUp had already put their feet safely on it.
    if (actor === CBZ.player && CBZ.isMarineHull && CBZ.isMarineHull(veh)) return null;
    opts = opts || {};
    const MV = CBZ.moves;
    if (!seat || !seat.hinge || !MV || !MV.board || !actor) return null;
    const f = frameOf(veh), ci = cabin(veh);
    if (!f || !ci) return null;
    const P = CBZ.player;
    const ch = actor === P ? CBZ.playerChar : actor.char;
    if (!ch) return null;
    const SF = CBZ.carSeatFit ? CBZ.carSeatFit(ch, veh, seat.id) : null;
    const floorY = SF ? SF.floorY : ci.floorY;
    const fit = SF ? SF.fit : Math.max(0.5, Math.min(1, Math.max(0.30, ci.roofY - ci.cushionY) / 0.95));
    const cushionY = seat.y;
    const s = seat.side < 0 ? -1 : 1, H = seat.hinge;
    const halfW = Math.abs(seat.doorX), len = H.len, z1 = H.z, z0 = z1 - len;
    const aZ = Math.max(z0 + 0.22, Math.min(z1 - 0.30, seat.z + 0.05));
    // the open leaf's middle (poseLeaf swings the free edge out ~1 rad)
    const lmx = s * (halfW + 0.43 * len), lmz = z1 - 0.26 * len;
    const C = opts.victim ? { x: s * (halfW + 1.50), z: aZ - 0.22 } : { x: s * (halfW + 0.62), z: z0 - 0.38 };
    // THE SEAT THE HOLDER WILL HOLD: the player's is vehicles.js seatDriver's
    // own record (same fields, so it keeps ours); an NPC's is sit()'s below.
    const kind = (actor === P || seat.kind === "driver") ? "car" : "carseat";
    const ref = { cushion: Math.max(0.05, cushionY - floorY) / fit, floorBelow: 0, kind: kind, _fit: fit, _seat: seat.id };
    const V = {
      side: s,
      veh: veh,
      toWorld: function (lx, ly, lz, out) {
        f.updateWorldMatrix(true, false);
        _v.set(lx, ly, lz).applyMatrix4(f.matrixWorld);
        out.x = _v.x; out.y = _v.y; out.z = _v.z;
        return out;
      },
      yaw: function () { return yawOf(veh); },
      H: { x: s * (halfW + 0.46), z: z0 - 0.02 },
      A: { x: s * (halfW + 0.26), z: aZ },
      S: { x: seat.x, y: floorY, z: seat.z },
      C: C,
      yawH: -s * (Math.PI / 2 - 0.30),       // square to the car, a touch toward the handle
      yawA: -s * Math.PI / 4,                // forward and in: the inboard leg leads
      yawS: seat.yaw || 0,
      yawOut: s * (opts.victim ? 1.20 : 0.95),
      yawShut: Math.atan2(lmx - C.x, lmz - C.z),
      doorX: s * halfW, sillY: floorY + 0.06,
      fit: fit, ref: ref,
      run: !!opts.run, fast: !!opts.fast, victim: !!opts.victim,
      leaveOpen: !!opts.leaveOpen, speed: opts.speed || 0,
      jack: opts.jack || null, clear: opts.clear || null,
      // a pull-out (city/pullout.js): how long the wait at the door may run
      // (a window smashed, the grab) and whether the door is still shut
      waitMax: opts.waitMax || null, shut: opts.shut || null,
      groundY: null,
      beat: null,
    };
    if (opts.alight) {
      const w = V.toWorld(C.x, 0, C.z, {});
      V.groundY = CBZ.floorAt ? (+CBZ.floorAt(w.x, w.z, ((veh.group && veh.group.position.y) || 0) + 0.5) || 0) : ((veh.group && veh.group.position.y) || 0);
    }
    V._z0 = z0;
    V.tied = !opts.alight && !!(ch.cuffed || actor.restraint);
    if (V.tied) { V.helper = HELPER.get(actor) || null; HELPV.set(actor, V); if (V.helper) V.H = { x: s * (halfW + 1.12), z: z0 - 0.05 }; }      // (he waits a step out from it: the man who opens it is at the handle)
    V.beat = doorBeat(actor, veh, seat, V);
    if (seat.gang) gangWay(veh, seat, V, actor, opts);
    return V;
  }

  /* HANDS ON THE CAR (systems/verbs_pickup.js CBZ.verbs.touch — the plant
     solver every hand on the world goes through):
       handle  the hand closes on the outside door handle (the pull bar
               playercars.js lofts onto the skin; the fallback leaf's own
               handle box) and rides it while the leaf swings
       inner   seated: the hand on the door card's pull, inside the leaf
       frame   the palm on the ROOF RAIL over the opening while the body ducks
       shut    the palm flat on the leaf by its free edge, pushing it to
     All read off the car's own door data, live every frame (the leaf moves). */
  const _chP = new THREE.Vector3(), _chN = new THREE.Vector3(), _chA = new THREE.Vector3();
  const _chM = new THREE.Matrix4();
  // the door leaf's frame -> world (a shut real door is detached from the car, so compose it)
  function leafMatrix(car, leaf) {
    if (!leaf) return null;
    if (leaf.real) {
      const g = CBZ.carDoorGroup ? CBZ.carDoorGroup(car, leaf.id) : null;
      if (!g) return null;
      const f = g.parent || frameOf(car);
      if (!f) return null;
      f.updateWorldMatrix(true, false);
      g.updateMatrix();
      return { m: _chM.multiplyMatrices(f.matrixWorld, g.matrix), door: g.userData.carDoor };
    }
    leaf.updateWorldMatrix(true, false);
    return { m: _chM.copy(leaf.matrixWorld), door: null, g: leaf };
  }
  function carHand(actor, car, seat, leaf, what) {
    const V = CBZ.verbs;
    if (!V || !V.touch || !actor || !seat) return;
    const side = seat.side < 0 ? -1 : 1, H = seat.hinge;
    if (what === "handle" || what === "inner") {
      const L = leafMatrix(car, leaf);
      if (!L) return;
      const len = (L.door && L.door.len) || (H && H.len) || 1;
      const belt = (L.door && L.door.belt) || (H && H.belt) || 0.9;
      if (what === "inner") {
        // the pull on the door card, inboard of the skin, forward of the free edge
        _chP.set(-side * 0.07, belt - 0.10, -len * 0.62).applyMatrix4(L.m);
        _chN.set(-side, 0, 0).transformDirection(L.m);
      } else if (L.door && L.door.handle) {
        const h = L.door.handle, t = h.tilt || 0;
        _chP.set(h.x, h.y, h.z).applyMatrix4(L.m);
        _chN.set(side * Math.cos(t), side * Math.sin(t), 0).transformDirection(L.m);
      } else if (L.g && L.g.userData.handleMesh) {
        const hm = L.g.userData.handleMesh;
        hm.updateWorldMatrix(true, false);
        hm.getWorldPosition(_chP);
        _chN.set(side, 0, 0).transformDirection(L.m);
      } else return;
      _chA.set(0, 0, 1).transformDirection(L.m);
      V.touch(actor, { point: _chP, normal: _chN, axis: _chA, kind: "handle", sustain: true, key: "car-handle", inCar: true, step: false });
      return;
    }
    if (what === "frame" && H) {
      // the roof rail over the aperture, a little inboard of the flank, behind the hinge
      const w = worldOf(car, H.x - side * 0.10, (H.y1 || 1.2) + 0.02, H.z - (H.len || 1) * 0.55, _chP);
      if (!w) return;
      const f = frameOf(car);
      _chN.set(0, 1, 0);
      _chA.set(-side, 0, 0).transformDirection(f.matrixWorld);   // fingers over the roof
      V.touch(actor, { point: _chP, normal: _chN, along: _chA, kind: "palm", sustain: true, key: "car-frame", inCar: true, step: false });
      return;
    }
    if (what === "shut") {
      const L = leafMatrix(car, leaf);
      if (!L) return;
      const len = (L.door && L.door.len) || (H && H.len) || 1;
      const belt = (L.door && L.door.belt) || (H && H.belt) || 0.9;
      // the face of the leaf the body is on: the outer skin, or (stood in
      // the aperture behind the open door) the door card inside it
      const ap = actor === CBZ.player ? CBZ.player.pos : actor.pos;
      _chP.set(side * 0.03, belt - 0.06, -len * 0.75).applyMatrix4(L.m);
      _chN.set(side, 0, 0).transformDirection(L.m);
      if (ap && (ap.x - _chP.x) * _chN.x + (ap.z - _chP.z) * _chN.z < 0) {
        _chP.set(-side * 0.08, belt - 0.06, -len * 0.75).applyMatrix4(L.m);
        _chN.negate();
      }
      V.touch(actor, { point: _chP, normal: _chN, kind: "palm", sustain: true, key: "car-shut", inCar: true, step: false });
    }
  }
  // Wind up close to the body, strike the side pane at the glass event,
  // then reach in for the latch. Use the door dimensions of this vehicle.
  function strikePane(actor, car, seat, job) {
    const H = seat.hinge, V = CBZ.verbs;
    if (!H || !V?.touch) return;
    const t = job.t / CBZ.pullOut.K.SMASH;
    const out = t < 0.44 ? 0 : Math.min(1, (t - 0.44) / 0.16);
    const swing = out * out * (3 - 2 * out);
    const side = seat.side < 0 ? -1 : 1;
    const reach = 0.28 * (1 - swing) - 0.09 * Math.max(0, (t - 0.60) / 0.40);
    worldOf(car, H.x + side * reach, H.belt + (H.y1 - H.belt) * 0.52 + 0.10 * (1 - swing),
      H.z - H.len * (0.85 - swing * 0.15), _chP);
    _chN.set(side, 0, 0).transformDirection(frameOf(car).matrixWorld);
    V.touch(actor, { point: _chP, normal: _chN, kind: "handle", arm: side > 0 ? "l" : "r",
      key: "car-pane", look: true, sustain: true, step: false, inCar: true });
  }
  // Track the near shoulder through the first half of the extraction. The
  // driver may still be the lightweight traffic model until the car wakes.
  function gripDriver(actor, V, job) {
    const verbs = CBZ.verbs;
    if (!verbs || !verbs.touch) return;
    const p = job.phase === "drag" ? (job.victimPlayer ? CBZ.player : job.victims[0]) : CBZ.pullOut.occupantOf(job.car, job.seat);
    if (!p || p._ragActive) return;
    const ch = p === "player" || p === CBZ.player ? CBZ.playerChar : p.char;
    const neck = !p._spawnHidden && ch && ch.neck;
    if (neck) {
      neck.updateWorldMatrix(true, false);
      _chP.set(0, -0.08, 0).applyMatrix4(neck.matrixWorld);
    } else {
      V.toWorld(V.S.x, V.S.y + V.ref.cushion * V.fit + 0.5, V.S.z, _chP);
    }
    const a = actor.pos || actor.group.position;
    _chN.set(a.x - _chP.x, 0, a.z - _chP.z).normalize();
    // From street level the raised cash truck cab puts the collar
    // above reach. Take the nearer upper sleeve beneath it instead.
    const highCab = job.car.armoredTruck && p.armoredGuard;
    if (highCab) _chP.y -= 0.21;
    _chP.addScaledVector(_chN, highCab ? 0.29 : 0.18);
    _chA.set(-_chN.z, 0, _chN.x);
    V.grip = verbs.touch(actor, { point: _chP, normal: _chN, axis: _chA, kind: "handle",
      arm: V.side > 0 ? "l" : "r", key: "car-collar", look: true, sustain: true, step: false, inCar: true });
  }
  // Approach the driver's door from the other side around the nearer bumper.
  // Waypoints stay in car space so a rolling queue cannot strand the walk.
  function approachDriver(V, car, P) {
    const f = frameOf(car);
    const p = f.worldToLocal(_v2.copy(P.pos));
    const side = V.side, flank = Math.abs(V.doorX);
    if (side * p.x >= flank) return;
    const end = ((dimsOf(car) || {}).length || 4.6) * 0.5;
    if (side * p.x > 0 && Math.abs(p.z) < end) return;
    const z = (p.z + V.H.z >= 0 ? 1 : -1) * (end + 0.62);
    const x = side * (flank + 0.60);
    V.via = [];
    if (Math.abs(p.z) < end + 0.32 && side * p.x < 0) V.via.push({ x: -x, z: z });
    V.via.push({ x: x, z: z });
  }

  function doorBeat(actor, veh, seat, V) {
    const leaf = leafFor(veh, seat);
    const alreadyOpen = leaf?.real ? CBZ.carDoorOpenT(veh, leaf.id) || 0 : 0;
    let t = alreadyOpen;
    return function (name, u) {
      let hand = null;
      if (name === "walk") { t = alreadyOpen; if (u < 0.9) hand = "handle"; }
      else if (name === "pull") {
        const reach = Math.max(0, (u - 0.32) / 0.68);
        t = V.shut && V.shut() ? 0 : Math.max(alreadyOpen, 0.55 * reach * reach * (3 - 2 * reach));
        hand = "handle";
      }
      else if (name === "wait") {
        // LOCKED: the handle does nothing, so the hand goes to the glass
        // above it until the window is in (city/pullout.js's smash)
        if (V.shut && V.shut()) {
          t = 0;
          if (V.pull) strikePane(actor, veh, seat, V.pull);
          else hand = "frame";
        }
        else if (V.pull) {
          const job = V.pull;
          // Locked doors start opening only after the glass gives way.
          const swing = job.phase === "grab" || !job.victims.length ? Math.min(1, job.t / 0.26) : 1;
          const start = job.smashed ? 0 : 0.55;
          t = Math.max(t, start + (1 - start) * swing * swing * (3 - 2 * swing));
          if ((job.phase === "grab" && swing > 0.42) || (job.phase === "drag" && job.t < 0.42)) gripDriver(actor, V, job);
          else if (job.phase === "grab") hand = "handle";
          else if (V.grip) { V.grip.release(); V.grip = null; }
        } else { t = Math.max(t, 0.55 + 0.45 * u); if (u < 0.6) hand = "handle"; }
      }
      else if (name === "swing") { t = Math.max(t, 0.55 + 0.45 * u); hand = u < 0.35 ? "handle" : "frame"; }
      else if (name === "in") { t = 1; if (u < 0.72) hand = "frame"; }
      else if (name === "open") {
        t = V.victim ? 1 : Math.max(t, u);
        if (!V.victim) hand = "inner";
        if (!V._openSfx && u > 0.05 && CBZ.sfx) {
          V._openSfx = true;
          const cam = CBZ.camera && CBZ.camera.position;
          if (!cam || !veh.pos || Math.hypot(veh.pos.x - cam.x, veh.pos.z - cam.z) < 42) {
            doorSound(veh, false);
          }
        }
      }
      else if (name === "out") { t = 1; if (!V.victim && u > 0.12 && u < 0.86) hand = "frame"; }
      else if (name === "step") { t = 1; }
      else if (name === "shut") {
        t = 1 - u; if (u < 0.7) hand = "shut";
        if (u >= 1 && !V._shutSfx && actor === CBZ.player && CBZ.sfx) { V._shutSfx = true; doorSound(veh, true); }
      }
      if (leaf) poseLeaf(leaf, seat, t);
      if (actor === CBZ.player && !V._openSfx && t > 0.04 && (name === "pull" || name === "wait")) {
        V._openSfx = true; doorSound(veh, false);
      }
      V._hb = name;
      if (V.tied) {
        const by = V.helper; if (!by || by.dead || !by.pos) return;
        try {
          if (name === "walk" || name === "pull" || name === "wait" || (name === "swing" && u < 0.35)) { const h = helpSpot(actor); if (h && Math.hypot(h.x - by.pos.x, h.z - by.pos.z) < 0.6) carHand(by, veh, seat, leaf, "handle"); }
          else if (name === "swing" || (name === "in" && u < 0.8)) headHand(by, actor);
        } catch (e) {}
        return;
      }
      if (hand) { try { carHand(actor, veh, seat, leaf, hand); } catch (e) {} }
    };
  }

  /* SKIP (ordinary boarding only): moving, or pressing the verb again. A key already held when the
     beat started (a thumb still on the stick as it tapped the car) has to
     be let go first, so walking up to a car and tapping it never skips. */
  function moveKeysDown() {
    const k = CBZ.keys;
    return !!(k && (k.w || k.a || k.s || k.d));
  }
  function endPlayerArc() {
    const a = pArc; pArc = null;
    if (a && a.V && a.V.grip) a.V.grip.release();
    if (a && a.leaf) poseLeaf(a.leaf, a.seat, 0);
  }
  function beginPlayerArc(car, commit, seatId, jack) {
    if (!carArcOn() || pArc) return false;
    if (CBZ.aircraftDoorArc && CBZ.aircraftDoorArc.active) return false;
    const P = CBZ.player, MV = CBZ.moves;
    if (!P || P.dead || P.driving || P._aircraft || !MV || !MV.board) return false;
    if (P._doorArc || P._pulledOut) return false; // another action owns the body
    const seat = seatById(car, seatId || "driver");
    if (!seat || !seat.hinge) return false;
    const doorId = seat.doorId || seat.id;
    /* SOMEBODY IS AT THE WHEEL: the ONE pull-out verb (city/pullout.js)
       owns the grab, the window if it is locked, and the driver flooring it
       out from under your hand. The same job a cop or a carjacker runs. */
    const job = jack && CBZ.pullOut ? CBZ.pullOut.prepare(P, car, { seat: seat.id, take: true }) : null;
    if (jack && CBZ.pullOut && !job) return false;
    const V = carSpec(car, seat, P, job ? job.hooks : {
      jack: jack ? function () { return CBZ.cityJackNow && CBZ.cityJackNow(car); } : null,
      clear: jack ? function () { return !doorBusy(car, doorId); } : null,
    });
    if (!V) { if (job) CBZ.pullOut.cancel(job); return false; }
    V.pull = job;
    if (job) job.spec = V;
    V.theft = !!(jack || (seat.kind === "driver" && !car.owned && !car.stolen));
    if (V.theft) approachDriver(V, car, P);
    const a = { car, seat, V, leaf: leafFor(car, seat), phase: "seq", t: 0, commit, armed: !moveKeysDown(), job, theft: V.theft };
    pArc = a;
    const ok = MV.board(P, V, {
      onDone: function () {
        if (pArc !== a) return;
        const c = a.commit; a.commit = null;
        let seated = false;
        if (c && !car.dead && !P.dead && !P.driving && !(job && job.broken)) {
          try { seated = c() !== false && P.driving; } catch (e) { if (CF.DEBUG) console.error("[boarding]", e); }
        }
        if (seated) { a.phase = "close"; a.t = 0; }
        else {
          // A refused entry, failed permission check or interrupted start
          // must never leave a standing player folded inside the dashboard.
          endPlayerArc();
          if (job && !job.done) CBZ.pullOut.cancel(job);
          if (!P.dead && !P.driving && !P._aircraft && !P._swim && car.group && car.group.parent) {
            const out = V.toWorld(V.H.x, 0, V.H.z, _v2);
            P.pos.set(out.x, a.groundY, out.z);
            CBZ.playerChar.group.position.copy(P.pos);
            CBZ.playerChar.group.scale.setScalar(1);
            MV.stand(P, { instant: true });
          }
        }
      },
      onAbort: function () {
        a.commit = null;
        if (pArc === a) endPlayerArc();
        if (job && !job.done) CBZ.pullOut.cancel(job);
      },
    });
    if (!ok) { if (pArc === a) pArc = null; if (job) CBZ.pullOut.cancel(job); return false; }
    a.groundY = P.pos.y;
    return true;
  }
  CBZ.onUpdate(33.45, function (dt) {
    if (!pArc) return;
    const a = pArc, P = CBZ.player, car = a.car;
    if (a.phase === "seq" || a.phase === "out") {
      const MV = CBZ.moves;
      if (!P || !MV?.carBeat?.(P)) {
        endPlayerArc();
        if (a.job && !a.job.done) CBZ.pullOut.cancel(a.job);
        return;
      }
      if (a.phase === "seq" && (car.dead || !car.group || !car.group.parent || car._exploded || car.player ||
          (a.theft && CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()))) {
        MV.carAbort(P); return;
      }
      if (a.theft || a.pulled) return;
      const k = moveKeysDown();
      if (!k) a.armed = true;
      else if (a.armed) MV.skip(P, 4);
      return;
    }
    if (!inCity() || !P || P.dead || !car || car.dead || !(car.group && car.group.parent)) { endPlayerArc(); return; }
    a.t += dt;
    if (a.phase === "close") {
      // seated: reach out and pull it shut
      const u = Math.min(1, Math.max(0, a.t / 0.4));
      if (a.leaf) poseLeaf(a.leaf, a.seat, 1 - u * u * (3 - 2 * u));
      if (a.t >= 0 && a.t < 0.3 && P.driving && !(CBZ.carFpActive && CBZ.carFpActive())) {
        try { carHand(P, car, a.seat, a.leaf, "inner"); } catch (e) {}
      }
      if (a.t >= 0.4) { if (a.phase === "close" && a.V) doorSound(car, true); endPlayerArc(); }
      return;
    }
    endPlayerArc();
  });

  /* WHO IS GOING THROUGH A DOOR RIGHT NOW. A body alighting (a carjack
     victim, a companion) owns its aperture until it has stepped clear of it;
     a jacker waits for that instead of sitting down on him. */
  const alighting = [];
  function doorBusy(car, doorId) {
    const MV = CBZ.moves;
    for (let i = alighting.length - 1; i >= 0; i--) {
      const r = alighting[i];
      const nm = MV && MV.carBeat ? MV.carBeat(r.ped) : null;
      if (!nm || r.ped.dead) { alighting.splice(i, 1); continue; }
      if (r.car === car && r.doorId === doorId && (nm === "wrise" && r.victim || nm === "wgo" && r.victim || nm === "aopen" || nm === "aout" || (r.victim && nm === "astep"))) return true;
    }
    return false;
  }
  /* ANY SEATED BODY OUT OF ANY CAR SEAT, on its legs (vehicles.js calls this
     for everybody a jack or a bail puts out of a car). Only for a car the
     camera is near: a far one has nobody watching the door. */
  CBZ.boardingAlight = function (p, car, slotId, opts) {
    opts = opts || {};
    if (!carArcOn() || !inCity() || !p || p.dead || !car || car.dead || !CBZ.moves || !CBZ.moves.alight) return false;
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam) { const dx = car.pos.x - cam.x, dz = car.pos.z - cam.z; if (dx * dx + dz * dz > 95 * 95) return false; }
    const seat = seatById(car, slotId || "driver");
    if (!seat || !seat.hinge) return false;
    const doorId = seat.doorId || seat.id;
    releaseKeptDoor(car, doorId);
    const leaveOpen = !!opts.leaveOpen;
    const V = carSpec(car, seat, p, {
      fast: !!opts.fast, hurry: !!opts.hurry,
      victim: !!opts.victim,
      leaveOpen: leaveOpen,
      // The armored cab floor sits more than a metre above the road.
      speed: opts.speed || (opts.victim && car.armoredTruck && p.armoredGuard ? 0.86 : 0),
      alight: true,
    });
    if (!V) return false;
    if (opts.exit && opts.exit.y != null) V.groundY = opts.exit.y;
    /* THE SEAT LETS GO OF HIM FIRST. The beats write world coordinates and stand still for a body a seat still holds: a guest who
       was still hung on his car had them added to the car's own, and hung there, in his seat for good, a kilometre away. Two of
       this door's callers had let go before they called; the state guests' did not. */
    if (p._npcAttached && CBZ.npcLife && CBZ.npcLife.detach) {
      const seen = p.group && p.group.visible;
      CBZ.npcLife.detach(p, { state: "walk" });
      if (p.group) p.group.visible = seen || !p._spawnHidden;
      if (CBZ.carSeats && CBZ.carSeats.releaseRef) { try { CBZ.carSeats.releaseRef(car, p); } catch (e) {} }
    }
    const rec = { ped: p, car: car, doorId: doorId, victim: !!opts.victim };
    const finishCb = function (aborted) {
      const i = alighting.indexOf(rec); if (i >= 0) alighting.splice(i, 1);
      if (leaveOpen && !car.dead && !car._exploded && !car.player) keepDoorOpen(car, seat, 0.96);
      const cb = aborted ? opts.onAbort : opts.onDone;
      if (cb) { try { cb(p, car); } catch (e) {} }
    };
    if (!CBZ.moves.alight(p, V, {
      onDone: function () { finishCb(false); },
      onAbort: function () { finishCb(true); },
    })) return false;
    alighting.push(rec);
    return true;
  };

  // and in again, by the same door (a driver who had got out: city/roadsense.js)
  CBZ.boardingBoard = function (p, car, slotId, done) {
    if (!carArcOn() || !inCity() || !p || p.dead || !car || car.dead || !CBZ.moves || !CBZ.moves.board) return false;
    const seat = seatById(car, slotId || "driver"); if (!seat || !seat.hinge) return false;
    const V = carSpec(car, seat, p, {}); if (!V) return false;
    return !!CBZ.moves.board(p, V, { onDone: function () { if (done) done(true); }, onAbort: function () { if (done) done(false); } });
  };

  /* WHICH SEAT A PRESS MEANS. The door you are nearest decides it (city/
     carseats.js nearestDoor: the first free seat that door serves).
       drive  the wheel — yours, or somebody's you are about to drag out
       ride   another seat of a car somebody else is driving
       sit    another seat of a car nobody is driving (you take the car, the
              wheel stays free: [G] to slide over)
     opts.seat forces a seat (scripts, the debug API). */
  function choosePlayerSeat(car, opts) {
    const S = CBZ.carSeats, P = CBZ.player;
    if (!S || !P || !car) return null;
    const m = S.of(car); if (!m) return null;
    const npc = !!(CBZ.carNpcDriven && CBZ.carNpcDriven(car));
    let seat = opts && opts.seat ? m.byId[opts.seat] : null;
    // The public door prompt and a bare enter press must agree with
    // Pull out, even if the escort has already left the passenger side.
    if (!seat && car.armoredTruck && car.npcDriver?.armoredGuard && !car.npcDriver.dead) seat = m.byId.driver;
    let door = seat && seat.doorId ? m.byDoor[seat.doorId] : null;
    if (!seat) {
      const nd = S.nearestDoor(car, P.pos.x, P.pos.z, function (st, o) {
        return !o || (st.isDriver && o.kind === "npc");       // a driver can be dragged out
      });
      if (!nd) return null;
      seat = nd.seat; door = nd.door;
    }
    // (beside a dead man, or one who is out cold, nobody sits down: whoever wants the car has him out first)
    if (seat && !seat.isDriver && !npc && jackable(car)) { seat = m.byId.driver; door = m.byDoor[seat.doorId] || door; }
    if (!seat || seat.isDriver) return { mode: "drive", seat: m.byId.driver || null, door: door };
    /* ALONE, BY WHICHEVER DOOR, HE DRIVES. On a phone one taps the car, not a door: whoever stood on its right got the
       passenger's seat of an empty car and two buttons, View and Take the wheel, and no pedals. SEAT is still there for who
       wants to sit beside the wheel; with a crew about, and with somebody at the wheel, it is as it was. */
    if (CBZ.touchMode && !(opts && opts.seat) && !npc && !S.occupant(car, "driver") && !squad(45).some(function (q) { return q.role !== "captive" && q.role !== "hostage"; })) return { mode: "drive", seat: m.byId.driver || null, door: door };
    const o = S.occupant(car, seat.id);
    if (o && o.ref !== P) return { mode: "drive", seat: m.byId.driver || null, door: door };
    return { mode: npc ? "ride" : "sit", seat: seat, door: door };
  }
  function crewTakesWheel(car) {
    if (!warehouseDest()) return false;
    const s = squad(45);
    for (let i = 0; i < s.length; i++) {
      const r = s[i].role, p = s[i].ped;
      if (r === "captive" || r === "hostage" || p._cbzArc || p._cbzWait) continue;
      if (orderDrive(p, { veh: car })) return true;
    }
    return false;
  }
  CBZ.boardingChooseSeat = choosePlayerSeat;
  /* A PASSENGER GETS ON: to that seat, through the door, on his legs. commit() is
     asked when he is in it. False: he did not set off. */
  CBZ.boardingRide = function (car, seatId, commit) { return !pArc && !CBZ.player._pulledOut && beginPlayerArc(car, commit, seatId, false); };

  // ---- THE VERB ON THE DOOR ------------------------------------------------
  // One pinned label over the door you are at, in the words a person uses
  // getting into a car: "Drive", "Front seat", "Back seat", "Ride in back"
  // (somebody else drives), "Pull out" when somebody is at the wheel. Owner
  // on iPad 2026-10-09: the old "Sit" + a "back" sub line read oddly and
  // drew on top of itself (the pill fix is css/hud.css). One label, no sub.
  // Its chip says F, the one get-in key; the press is city/interactions.js's F
  // (the looked-at car's ride verb, else the router), and the touch tap on
  // the car. All of them land in cityEnterVehicle, which asks
  // choosePlayerSeat the same question.
  const _dw = { x: 0, y: 0, z: 0 };
  function seatLabel(seat, ride) {
    const row = seat ? seat.row | 0 : 1;
    if (ride) return row === 0 ? "Ride up front" : "Ride in back";
    return row === 0 ? "Front seat" : row === 1 ? "Back seat" : "Third row";
  }
  let doorCar = null, driverDoor = false;
  CBZ.boarding.driverPromptFor = function (car) {
    return doorCar === car && driverDoor && !!CBZ.prisonPromptVisible?.("car-door");
  };
  CBZ.cityDoorEnter = function () {
    const car = doorCar;
    if (!car || car.dead || !CBZ.cityEnterVehicle) return false;
    if (car._netCar) return CBZ.netTakeCar(car);
    return CBZ.cityEnterVehicle(car) !== false;
  };
  /* WHICH CAR. The door you are standing at, not the car whose CENTRE is
     nearest: two cars parked nose to tail put the next car's middle closer
     to you than the door you walked up to, and the old nearest-centre pick
     then found no door in range and showed nothing at all (or pinned the
     verb on the wrong car). Every stopped car within reach offers its own
     door; the nearest DOOR wins. */
  const _dwT = { x: 0, y: 0, z: 0 }, hosts = [];
  CBZ.onThirdDriving(33.3, function () {
    doorCar = null;
    // (the city's pin: the islands pin their own "Drive" on the car, world/island_vehicles.js)
    if (!carArcOn() || !CBZ.game || CBZ.game.mode !== "city" || !CBZ.prisonPrompt || pArc) return;
    const P = CBZ.player;
    if (!P || P.dead || P.driving || P._aircraft || P._doorArc) return;
    const S = CBZ.carSeats, list = CBZ.cityCars;
    if (!S || !list) return;
    let car = null, pick = null, d2 = 3.2 * 3.2; hosts.length = 0;
    if (CBZ.netPuppetCars && CBZ.net && CBZ.net.guest && CBZ.net.guest()) CBZ.netPuppetCars(hosts);      // (somebody else's town: his cars are in no list of mine)
    for (let i = 0; i < list.length + hosts.length; i++) {
      const c = list[i] || hosts[i - list.length];
      if (!c || c._deferred && c._netCar || c.player || c.dead || c._cineLocked || !c.pos) continue;
      if (Math.abs((c.pos.y || 0) - (P.pos.y || 0)) > 2.35) continue;
      const cx = c.pos.x - P.pos.x, cz = c.pos.z - P.pos.z;
      if (cx * cx + cz * cz > 49) continue;
      // a car still rolling offers no door (the pull-out's own speed rule)
      if (CBZ.pullOut ? CBZ.pullOut.speedOf(c) > CBZ.pullOut.MAX_V : Math.abs(c.v || 0) > 2.4) continue;
      const pk = c._netCar ? hostsSeat(c) : choosePlayerSeat(c, null);
      if (!pk || !pk.door) continue;
      S.doorWorld(c, pk.door, _dwT);
      const dx = _dwT.x - P.pos.x, dz = _dwT.z - P.pos.z;
      const dd = dx * dx + dz * dz;
      if (dd < d2) { d2 = dd; car = c; pick = pk; _dw.x = _dwT.x; _dw.y = _dwT.y; _dw.z = _dwT.z; }
    }
    if (!car) return;
    const verb = pick.mode === "drive" ? (jackable(car) ? "Pull out" : "Drive") : seatLabel(pick.seat, pick.mode === "ride");
    doorCar = car; driverDoor = pick.mode === "drive";
    CBZ.prisonPrompt("car-door", "@cityDoorEnter", verb, { at: _dw, d2: d2, key: "F", city: true });
  });
  // one of the host's: he gives the whole car, so every door is the wheel
  function hostsSeat(c) {
    const S = CBZ.carSeats, m = S.of(c), nd = m && S.nearestDoor(c, CBZ.player.pos.x, CBZ.player.pos.z, function () { return true; });
    return nd ? { mode: "drive", seat: m.byId.driver || null, door: nd.door } : null;
  }
  // (somebody is at the wheel, alive or dead: the seats' own answer, the one the glass shows)
  function jackable(car) { const p = CBZ.carSeats && CBZ.carSeats.sitter(car, "driver"); return !!p && p !== "player"; }
  // the prompt census (systems/interactions.js prisonPromptAudit) counts this site
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "car-door", act: "@cityDoorEnter", was: "no prompt at all: E on a car always took the driver's seat" }
  );

  function wrapEnter() {
    if (typeof CBZ.cityEnterVehicle !== "function") return false;
    if (CBZ.cityEnterVehicle._boardWrapped) return true;
    const orig = CBZ.cityEnterVehicle;
    const wrapped = function (car, opts) {
      /* ---- THE INSTANT SEAT, AND WHY IT HAD TO EXIST -------------------
         THIS WRAPPER CHANGED cityEnterVehicle's CONTRACT AND NOTHING WAS
         TOLD. The unwrapped call is synchronous: it returns true and the
         player IS driving on the next line. With the door arc on, it returns
         true and the player is driving ~1.5 s LATER, when the animation's
         commit fires. A human pressing E cannot tell the difference — that
         is the whole point of the arc — but every SCRIPTED caller is written
         against the old contract, and each one is now quietly broken:

           island_speedway cityRaceStart  the racer origin's grid start
           captain.js                     taking the helm
           games/racing.js                the APEX paddock loaner
           militaryvehicles / yachts / swim

         The racer origin is where it showed. It seats the player, calls
         startRace() on the very next line, startRace reads `P.driving`,
         finds it false, and refuses — so the story never opened on the grid
         and, before the fix in that file, abandoned its primer-grey loaner
         on the asphalt and tried again next frame. Twenty grey cars on the
         start straight, and the actual cause was a door animation.

         A scripted start is not somebody walking up to a car: there is no
         door to watch, usually no camera on the player yet, and the caller
         needs the seat NOW. `{ instant: true }` says exactly that and takes
         the original synchronous path. The arc is untouched for every human
         press, which is every call that does not pass the flag. */
      if (opts && opts.instant) return orig.apply(this, arguments);
      if (CBZ.player?._pulledOut) return false;
      if (!carArcOn() || !car || car.player) return orig.apply(this, arguments);
      if (pArc) {
        if (pArc.car !== car || pArc.phase !== "seq") return false;
        if (!pArc.theft && CBZ.moves && CBZ.moves.skip) CBZ.moves.skip(CBZ.player, 4);
        return true;
      }
      if (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) return false;
      if (car._netNid && CBZ.netTakeCar && jackable(car)) return CBZ.netTakeCar(car);      // (the man in it is the host's)
      if (car._sleep || car._proxy || car._deferred) CBZ.cityWakeCar?.(car);
      const self = this, args = arguments;
      const pick = choosePlayerSeat(car, opts);
      const mode = pick ? pick.mode : "drive";
      const seatId = pick && pick.seat ? pick.seat.id : "driver";
      let commit;
      if (mode === "ride") commit = function () { return CBZ.cityRideVehicle && CBZ.cityRideVehicle(car, seatId); };
      else if (mode === "sit") {
        commit = function () {
          const r = orig.apply(self, args);
          if (r !== false && CBZ.citySeatShift) CBZ.citySeatShift({ to: seatId, quiet: true });
          return r;
        };
      } else commit = function () { return orig.apply(self, args); };
      const jack = mode === "drive" && jackable(car);
      const roadDoor = pick?.seat?.doorId && !CBZ.isMarineHull?.(car);
      if (roadDoor && (CBZ.player._pulledOut || Math.abs(car.pos.y - CBZ.player.pos.y) > 2.35 ||
          (jack && CBZ.pullOut?.why?.(CBZ.player, car, seatId)))) return false;
      const started = beginPlayerArc(car, commit, seatId, jack);
      // Missing rigs (boats, bikes, scripted seats) keep the direct path.
      // A blocked door, busy player or failed walk cannot award a road car.
      if (!started) return roadDoor && (jack || !car.owned && !car.stolen) ? false : commit();
      // THE CREW COMES WITH YOU — to their OWN doors. A car you sat in the
      // passenger side of gets a driver from the crew when there is somewhere
      // to go (boarding's own "run it to the warehouse" errand).
      if (on() && mode === "sit") crewTakesWheel(car);
      if (on() && mode !== "ride") squadBoard(car);
      return true;                              // committed, same as the old call
    };
    for (const k in orig) { if (/Wrapped$/.test(k)) wrapped[k] = orig[k]; }
    wrapped._boardWrapped = true;
    CBZ.cityEnterVehicle = wrapped;
    return true;
  }
  if (!wrapEnter()) { const iv = setInterval(function () { if (wrapEnter()) clearInterval(iv); }, 0); }

  /* EXIT runs the real exit FIRST and then climbs out. Callers of
     cityExitVehicle (networld.js wraps it, the pause menu calls it, death
     calls it) expect `P.driving === false` when it returns, and deferring
     that would be a lie they cannot see. So the state is torn down at once
     and the BODY starts in the seat it just left (CBZ.moves.alight writes
     the seated pose the same frame): door open, outer leg out, hand on the
     frame, stand, step clear, shut it. A car still rolling (a bail), a
     hull, a death: no climb, the old door beat. */
  function wrapExit() {
    if (typeof CBZ.cityExitVehicle !== "function") return false;
    if (CBZ.cityExitVehicle._boardWrapped) return true;
    const orig = CBZ.cityExitVehicle;
    const wrapped = function () {
      const P = CBZ.player;
      const car = P && P._vehicle;
      const mine = car && CBZ.carSeats ? CBZ.carSeats.playerSeat(car) : null;
      const npcRide = !!(car && CBZ.cityPaxNpcRide && CBZ.cityPaxNpcRide(car));
      const spd = car ? (Number.isFinite(car.v) ? Math.abs(car.v) : Math.hypot(car.vx || 0, car.vz || 0)) : 0;
      const r = orig.apply(this, arguments);
      // YOU GOT OUT, SO THEY GET OUT — through their own doors, on their own
      // legs. Not the captive: see squadAlight's note.
      if (on() && car && !car.dead && !npcRide) { try { squadAlight(car, { freeOnly: true }); } catch (e) {} }
      // A pull still releases the seat synchronously. The officer or thief
      // already has the door open and owns its close after the player falls.
      const pulled = !!(P && P._pulledOut);
      if (carArcOn() && car && !car.dead && car.group && car.group.parent && P && !P.driving) {
        const seat = seatById(car, mine ? mine.id : "driver");
        if (seat && seat.hinge) {
          if (pArc) endPlayerArc();
          const V = (!P.dead && (pulled || spd < 1.5) && CBZ.moves?.alight) ?
            carSpec(car, seat, P, { alight: true, victim: pulled, leaveOpen: pulled }) : null;
          if (pulled && V) V.groundY = P.pos.y;
          const a = { car: car, seat: seat, leaf: leafFor(car, seat), phase: "out", t: 0, commit: null, armed: !moveKeysDown(), pulled };
          const clear = function () { if (pArc === a) pArc = null; };
          if (V && CBZ.moves.alight(P, V, { onDone: clear, onAbort: function () { clear(); if (!pulled && a.leaf) poseLeaf(a.leaf, seat, 0); } })) {
            pArc = a;
            if (!pulled && CBZ.sfx) { doorSound(car, false); }
          } else if (!pulled && a.leaf) {
            // no body to climb out (a bail at speed, a death): the door just
            // swings shut behind wherever the exit put him
            a.phase = "close"; a.t = -0.45;
            pArc = a;
            if (CBZ.sfx) { doorSound(car, true); }
          }
        }
      }
      return r;
    };
    for (const k in orig) { if (/Wrapped$/.test(k)) wrapped[k] = orig[k]; }
    wrapped._boardWrapped = true;
    CBZ.cityExitVehicle = wrapped;
    return true;
  }
  if (!wrapExit()) { const iv2 = setInterval(function () { if (wrapExit()) clearInterval(iv2); }, 0); }

  // ============================================================
  //  ORDERS ON A PERSON: "tell someone to do something to someone else"
  //  (owner, 2026-08-26: "interaction options are dumb BECAUSE THEY ARE ALL
  //  1V1"). You are the principal: your man walks over and does it with his
  //  own hands (CBZ.verbs mug / shove), and what it costs lands where it
  //  belongs. The mark knows who sent him (the grudge is against YOU), the
  //  crime is on HIS head (npc heat), and the money only reaches you if he
  //  makes it back to you with it.
  //    rob    walk up, "Wallet. Now.", the mug, walk the haul back to you
  //    scare  walk up, a shove and a line; the brain decides if they run
  //    tail   follow them at a distance, come back and say where they went
  //    sic    the companion brain fights them (peds.js companionThreat)
  // ============================================================
  const JOB_REACH = 1.5, JOB_GIVEUP = 30, TAIL_T = 26;
  const JOB_ACK = { rob: "crewRob", scare: "crewScare", sic: "crewSic", tail: "crewTail" };
  function sayT(p, topic, vars) {
    if (CBZ.citySayTopic) { try { CBZ.citySayTopic(p, topic, { force: true, vars: vars || null }); } catch (e) {} }
  }
  function orderOn(ped, verb, target) {
    if (!target || target.dead || target === ped || !target.pos) return false;
    if (ped._cbzSeat || ped._cbzArc || ped.restraint) return false;
    ped._cbzWait = null; ped._cbzBag = null;
    ped._cbzJob = { verb: verb, target: target, t: 0, phase: "go", haul: 0, item: null, spoke: false };
    if (verb === "sic") {
      ped._sicOn = target;
      if (CBZ.cityRelShift) { try { CBZ.cityRelShift(target, "threatened", 1); } catch (e) {} }
    }
    sayT(ped, JOB_ACK[verb]);
    return true;
  }
  function lotNameNear(x, z) {
    const lots = (CBZ.city && CBZ.city.arena && CBZ.city.arena.lots) || [];
    let best = null, bd = 140 * 140;
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      const nm = l && l.building && (l.building.name || (l.building.shop && l.building.shop.name));
      if (!nm || l.demolished) continue;
      const dx = l.cx - x, dz = l.cz - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = nm; }
    }
    return best;
  }
  function compass(fx, fz, tx, tz) {
    const dx = tx - fx, dz = tz - fz;
    const ns = dz < 0 ? "north" : "south", ew = dx < 0 ? "west" : "east";
    if (Math.abs(dx) > Math.abs(dz) * 1.6) return ew;
    if (Math.abs(dz) > Math.abs(dx) * 1.6) return ns;
    return ns + ew;
  }
  function jobAct(p, J) {
    const T = J.target, V = CBZ.verbs;
    // the mark stops and turns to the man in front of him
    T._faceAt = p.pos; T._faceT = Math.max(T._faceT || 0, 1.8); T.pause = Math.max(T.pause || 0, 1.8);
    if (J.verb === "rob") {
      const pay = function () {
        if (T.dead || J.paid || CBZ.cityPocketsBlocked?.(T)) return;
        J.paid = true;
        J.haul = Math.max(0, T.cash | 0); T.cash = 0; T.robbed = true;
        if (Array.isArray(T.valuables) && T.valuables.length) J.item = T.valuables.shift();
        else if (T.loot) { J.item = T.loot; T.loot = null; }
        sayT(T, "mugged");
        // he knows who sent him: the grudge is against YOU, the heat on your man
        if (CBZ.cityRelShift) { try { CBZ.cityRelShift(T, "robbed", 0.8); } catch (e) {} }
        if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(p, 25, "robbery");
        if (CBZ.cityAlarm) { try { CBZ.cityAlarm(T.pos.x, T.pos.z, 14, 0.8, p); } catch (e) {} }
        // somebody on the street saw it, and says so
        const peds = CBZ.cityPeds || [];
        let w = null, wd = 12 * 12;
        for (let i = 0; i < peds.length; i++) {
          const q = peds[i];
          if (!q || q === T || q === p || q.dead || q.companion || q.vendor || !q.pos) continue;
          const dx = q.pos.x - T.pos.x, dz = q.pos.z - T.pos.z, dd = dx * dx + dz * dz;
          if (dd < wd) { wd = dd; w = q; }
        }
        if (w) { w._faceAt = T.pos; w._faceT = Math.max(w._faceT || 0, 1.4); sayT(w, "witness"); }
        if (CBZ.sfx) CBZ.sfx("coin");
      };
      let S = null;
      if (V && V.mug) { try { S = V.mug(p, T, { far: true, onOutcome: pay }); } catch (e) { S = null; } }
      if (!S) pay();
    } else if (J.verb === "scare") {
      if (V && V.shove) { try { V.shove(p, T, {}); } catch (e) {} }
      sayT(T, "scared");
      if (CBZ.cityRelShift) { try { CBZ.cityRelShift(T, "threatened", 0.8); } catch (e) {} }
      J.scared = true;
    }
  }
  function deliver(p, J) {
    if (J.verb === "rob") {
      if (J.haul > 0 && CBZ.city && CBZ.city.addCash) CBZ.city.addCash(J.haul);
      if (J.item && CBZ.cityEcon && CBZ.cityEcon.add) { try { CBZ.cityEcon.add(J.item, 1); } catch (e) {} }
      if (J.haul > 0 || J.item) { sayT(p, "crewBack"); if (CBZ.sfx) CBZ.sfx("coin"); }
    } else if (J.verb === "tail" && J.seen) {
      const P = CBZ.player;
      const place = lotNameNear(J.seen.x, J.seen.z);
      if (place && P) sayT(p, "crewReport", { place: place, dir: compass(P.pos.x, P.pos.z, J.seen.x, J.seen.z) });
    } else sayT(p, "crewBack");
  }
  function endJob(p) { p._cbzJob = null; p._sicOn = null; p._boardRun = false; }
  function runJob(p, J, dt, P) {
    J.t += dt;
    const T = J.target;
    const walkTo = function (x, z, run) { p.state = "walk"; p._boardRun = !!run; p.path = null; p.pause = 0; if (p.target) p.target.set(x, 0, z); };
    if (J.phase === "back") {
      const d = Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z);
      walkTo(P.pos.x, P.pos.z, d > 8);
      if (d < 2.8 || J.t > 45 || P.driving) { deliver(p, J); endJob(p); }
      return;
    }
    const gone = !T || T.dead || !T.pos || (T.ko > 0 && J.verb !== "sic");
    if (J.verb === "sic") {
      if (gone || T.ko > 0 || T.surrender || J.t > 25) { p._sicOn = null; endJob(p); sayT(p, "crewBack"); }
      return;
    }
    if (gone || J.t > (J.verb === "tail" ? TAIL_T : JOB_GIVEUP)) {
      if (J.verb === "tail" && T && T.pos) J.seen = { x: T.pos.x, z: T.pos.z };
      J.phase = "back"; J.t = 0; return;
    }
    const d = Math.hypot(T.pos.x - p.pos.x, T.pos.z - p.pos.z);
    if (J.verb === "tail") {
      // hang back: close to eight metres, hold there, keep him in sight
      if (d > 8) walkTo(T.pos.x, T.pos.z, d > 18);
      else { p.state = "idle"; p.speed = 0; if (p.target) p.target.set(p.pos.x, 0, p.pos.z); }
      J.seen = { x: T.pos.x, z: T.pos.z };
      return;
    }
    if (J.phase === "go") {
      /* HE IS IN A CAR: your man goes to his door and pulls him out first
         (city/pullout.js, the one verb), then the job carries on with him on
         the pavement. A car that drives off is a car he walks after. */
      const PO = CBZ.pullOut, tc = PO ? PO.carOf(T) : null;
      if (tc) {
        if (PO.jobOf(p)) return;
        if (d < 11 && PO.start(p, tc, { victim: T, run: true })) return;
        walkTo(tc.pos.x, tc.pos.z, d > 6);
        return;
      }
      if (J.verb === "rob" && CBZ.cityPocketsBlocked?.(T)) return;
      walkTo(T.pos.x, T.pos.z, d > 6);
      if (d < 5 && !J.spoke) { J.spoke = true; sayT(p, J.verb === "rob" ? "crewDemand" : "crewThreat"); }
      if (d < JOB_REACH) { J.phase = "act"; J.t2 = 0; jobAct(p, J); }
      return;
    }
    // "act": the hands are working; then the mark gets to decide about running
    p.state = "idle"; p.speed = 0; if (p.target) p.target.set(p.pos.x, 0, p.pos.z);
    J.t2 += dt;
    if (J.t2 > 1.7) {
      if (CBZ.cityScare && T && !T.dead) { try { CBZ.cityScare(T, p, { bias: J.verb === "scare" ? 0.6 : 0.3 }); } catch (e) {} }
      J.phase = "back"; J.t = 0;
    }
  }
  // who you would send: your nearest free man (a companion on your payroll or
  // in your colours), never the person you are pointing him at
  CBZ.followerFor = function (target, maxD) {
    const s = squad(maxD || 30);
    let best = null, bd = Infinity;
    for (let i = 0; i < s.length; i++) {
      const q = s[i];
      if (q.role !== "crew" || q.ped === target) continue;
      const p = q.ped;
      if (p._cbzJob || p._cbzSeat || p._cbzArc || p.restraint || p.hostage) continue;
      const d = Math.hypot(p.pos.x - target.pos.x, p.pos.z - target.pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  CBZ.followerJob = function (p) { return (p && p._cbzJob) ? { verb: p._cbzJob.verb, phase: p._cbzJob.phase } : null; };

  // ============================================================
  //  THE ORDER TICK — waiting, bag duty, no-seat cooldowns, and the
  //  self-healing that keeps a seat honest when its owner dies or the
  //  car does.
  // ============================================================
  CBZ.onThirdDriving(33.6, function (dt) {
    if (!inCity() || !ordersOn()) return;
    const P = CBZ.player; if (!P) return;
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p) continue;
      if (p._cbzNoSeat > 0) p._cbzNoSeat -= dt;

      // --- a seat whose premise died ------------------------------------
      const s = p._cbzSeat;
      if (s) {
        if (p.dead || !s.veh || s.veh.dead || !(s.veh.group && s.veh.group.parent)) {
          const c = s.veh && s.veh._cbzCrew;
          if (c && c[s.id] === p) c[s.id] = null;
          if (s.veh && s.seat) releaseSeat(s.veh, s.seat, p);
          if (s.seat && s.seat.seatRef && s.seat.seatRef.occupant === p) s.seat.seatRef.occupant = null;
          p._cbzSeat = null; p.inCar = false;
        }
        continue;
      }
      if (p.dead) { p._cbzWait = null; p._cbzBag = null; p._cbzJob = null; p._sicOn = null; continue; }

      // --- A JOB ON SOMEBODY: rob / scare / tail / sic ------------------
      if (p._cbzJob && !p._cbzArc) { runJob(p, p._cbzJob, dt, P); continue; }

      // --- WAIT HERE: a state, not a popup ------------------------------
      if (p._cbzWait && !p._cbzArc) {
        const w = p._cbzWait;
        const d = Math.hypot(w.x - p.pos.x, w.z - p.pos.z);
        if (d > 1.4) { p.state = "walk"; if (p.target) p.target.set(w.x, 0, w.z); }
        else { p.state = "idle"; p.speed = 0; if (p.target) p.target.set(p.pos.x, 0, p.pos.z); }
        continue;
      }

      // --- BAG DUTY: city/crewbags.js --------------------------------------
      if (p._cbzBag && !p._cbzArc && !(CBZ.crewBags && CBZ.crewBags.tick(p, p._cbzBag, dt))) p._cbzBag = null;
    }
  });

  // ============================================================
  //  "DRIVE THIS TO MY WAREHOUSE" — a companion takes the wheel.
  //  vehicles.js's own npcDriver + traffic AI would wander; the honest
  //  version is giglife.js's proven driver loop (which itself mirrors
  //  advanceRoadRage) pointed at a real destination. `car.road = null` is
  //  what tells the ambient road AI to leave this car alone.
  // ============================================================
  const driving = [];
  function warehouseDest() {
    const CS = CBZ.cashStore;
    if (CS && CS.owned && CS.warehouse) {
      let owned = false;
      try { owned = !!CS.owned(); } catch (e) { owned = false; }
      if (owned) {
        let W = null;
        try { W = CS.warehouse(); } catch (e) { W = null; }
        if (W) {
          const d = W.dock || W.door || W.origin;
          if (d && d.x != null) return { x: d.x, z: d.z, name: "the Freeport yard" };
        }
      }
    }
    const ST = CBZ.cityStorage;
    if (ST && ST.spots) {
      let spots = null;
      try { spots = ST.spots(); } catch (e) { spots = null; }
      if (spots && spots.length) {
        for (let i = 0; i < spots.length; i++) {
          const s = spots[i];
          if (!s || s.x == null) continue;
          const k = s.prop && s.prop.kind;
          if (k === "warehouse" || k === "compound" || k === "garage") {
            return { x: s.x, z: s.z, name: (s.prop && s.prop.name) || "your lockup" };
          }
        }
        return { x: spots[0].x, z: spots[0].z, name: "your lockup" };
      }
    }
    return null;
  }
  function stopDriving(ped) {
    const rec = ped && ped._cbzDriving;
    if (!rec) return false;
    const i = driving.indexOf(rec); if (i >= 0) driving.splice(i, 1);
    const car = rec.car;
    if (car) {
      car.npcDriver = null; car.ai = false; car.v = 0; car.vx = car.vz = 0;
      car._cbzDrive = null; car._routeDrive = null; car._rrDrive = null;
    }
    ped._cbzDriving = null;
    return true;
  }
  function orderDrive(ped, opts) {
    const dest = (opts && opts.to && opts.to.x != null) ? opts.to : warehouseDest();
    if (!dest) {
      // DEGRADE HONESTLY: no property, no destination, no fake errand.
      note("You've got nowhere to send it, buy a lockup first.", 2.2);
      return false;
    }
    const P = CBZ.player;
    const car = (opts && opts.veh) || (ped._cbzSeat && ped._cbzSeat.veh) || (P && P._vehicle) || nearestBoardable(P.pos.x, P.pos.z, 26);
    if (!car || car.dead) return false;
    if (car.airClass || car.aircraft) return false;      // a plane is not a truck
    /* YOU CANNOT HAND OVER A WHEEL YOU ARE HOLDING — but throwing you out onto
       the kerb was never what "have them run it to the warehouse" meant. Slide
       across to the shotgun seat instead and RIDE, which is the whole point of
       giving somebody else the keys; only fall back to the old step-out when
       the passenger seat is not available (flag off, no cabin, seat taken). */
    if (P && P.driving && P._vehicle === car && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(car))) {
      const rode = !!(CBZ.citySeatShift && CBZ.citySeatShift({ to: "passenger", quiet: true }));
      if (!rode) { try { CBZ.cityExitVehicle(); } catch (e) {} }
    }
    const seat = seatById(car, "driver");
    if (!seat) return false;
    const rec = { ped: ped, car: car, dest: dest, t: 0 };
    function takeWheel() {
      car.npcDriver = ped;
      car.ai = true;
      car.pullover = 0;
      car.baseV = Math.max(10, car.baseV || 13);
      car._cbzDrive = dest;
      if (CBZ.cityRouteDrive) {
        CBZ.cityRouteDrive(car, {
          mode: "goto", goalX: dest.x, goalZ: dest.z,
          topV: car.baseV, offRoadTopV: 8.5, stopDist: 5.5, allowOffRoad: true,
        });
      } else {
        car.road = null;                     // fallback when vehicles.js route driver absent
      }
      ped._cbzDriving = rec;
      ped.inCar = car;
      driving.push(rec);
      TALLY.npcDrives++;
      note(nameOf(ped) + " takes the wheel, running it to " + dest.name + ".", 2.4);
      if (CBZ.cityRelShift) { try { CBZ.cityRelShift(ped, "ranWork", 1); } catch (e) {} }
    }
    if (ped._cbzSeat && ped._cbzSeat.id === "driver" && ped._cbzSeat.veh === car) { takeWheel(); return true; }
    if (ped._cbzSeat) orderAlight(ped, { silent: true });
    return beginArc(ped, car, seat, "in", {
      role: "driver", run: true,
      onDone: function (ok) { if (ok) takeWheel(); },
    });
  }

  CBZ.onUpdate(36.6, function (dt) {
    if (!driving.length) return;
    const A = CBZ.city && CBZ.city.arena;
    for (let i = driving.length - 1; i >= 0; i--) {
      const rec = driving[i], car = rec.car, ped = rec.ped;
      /* `car.player` still ends a run — a car you have taken the wheel of is
         not one your companion is delivering. The ONE exception is the car you
         are riding SHOTGUN in: the record stays `player` (the camera, the HUD
         and the exit all hang off that), you are simply not the one driving.
         vehicles.js's own loop stands down for exactly this case, so this
         remains the only integrator on the car. */
      const rideAlong = car && car.player && CBZ.cityPaxAboard && CBZ.cityPaxAboard(car);
      if (!car || car.dead || !car.group || !car.group.parent || (car.player && !rideAlong) ||
          !usable(ped) || ped.inCar !== car) { stopDriving(ped); continue; }
      const dest = rec.dest;
      const dx = dest.x - car.pos.x, dz = dest.z - car.pos.z;
      const dist = Math.hypot(dx, dz);
      const arrived = dist < 6.5 || (car._routeDrive && car._routeDrive.arrived && dist < 18 && Math.abs(car.v || 0) < 0.8);
      if (arrived) {
        car.v = 0; car.vx = car.vz = 0; car.ai = false; car._cbzDrive = null;
        car._routeDrive = null; car._rrDrive = null;
        note(nameOf(ped) + " parked it at " + dest.name + ".", 2.4);
        stopDriving(ped);
        continue;
      }
      if (CBZ.cityStepRouteDrive && car._routeDrive) {
        // When riding shotgun, car.player is true so vehicles.js @37 skips it:
        // step the unified road-first route driver here. Otherwise @37 owns the step.
        if (rideAlong) CBZ.cityStepRouteDrive(car, dt, A);
        continue;
      }
      const desired = Math.atan2(dx, dz);
      car.heading = CBZ.lerpAngle ? CBZ.lerpAngle(car.heading, desired, 1 - Math.pow(0.0009, dt)) : desired;
      const top = Math.max(8, car.baseV || 11);
      const want = dist < 14 ? Math.min(top, dist * 0.9) : top;
      car.v += Math.max(-22 * dt, Math.min(15 * dt, want - car.v));
      if (car.v < 0) car.v = 0;
      car.vx = Math.sin(car.heading) * car.v; car.vz = Math.cos(car.heading) * car.v;
      car.pos.x += car.vx * dt; car.pos.z += car.vz * dt;
      // the SHARED wall resolver — without it a beeline drives through houses
      if ((!CF || CF.VEH_COLLIDE_FIX !== false) && CBZ.cityCollideVehicle) {
        try { CBZ.cityCollideVehicle(car); } catch (e) {}
      }
      if (A && A.clampToCity) A.clampToCity(car.pos, 1.4);
      car.group.position.set(car.pos.x, car.group.position.y || 0, car.pos.z);
      car.group.rotation.y = car.heading;
    }
  });

  // ============================================================
  //  RATCHET. `teleports` is the hard invariant of this whole wave.
  // ============================================================
  CBZ.companionBoardAudit = function () {
    let seated = 0, waiting = 0, hauling = 0, leaves = 0, stowed = 0;
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i]; if (!p) continue;
      if (p._cbzSeat) seated++;
      if (p._cbzWait) waiting++;
      if (p._cbzHeldBag) hauling++;
    }
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const f = frameOf(cars[i]);
      const bag = f && f.userData && f.userData._cbzDoorLeaves;
      if (bag) for (const k in bag) leaves++;
    }
    const bags = CBZ.cashBags && CBZ.cashBags.list ? CBZ.cashBags.list() : [], moved = (CBZ.crewBags && CBZ.crewBags.tally) || { carried: 0, stowed: 0 };
    for (let i = 0; i < bags.length; i++) if (bags[i].car || bags[i]._cbzBy) stowed++;
    return {
      boarded: TALLY.boarded, alighted: TALLY.alighted,
      arcsRun: TALLY.arcsRun, arcsFailed: TALLY.arcsFailed, arcsLive: arcs.length,
      teleports: TALLY.teleports,             // PINNED AT 0
      ordersServed: TALLY.ordersServed,
      bagsCarriedByNpcs: moved.carried, bagsStowed: moved.stowed,
      npcDrives: TALLY.npcDrives, drivesLive: driving.length,
      scareAborts: TALLY.scareAborts, seatFull: TALLY.seatFull,
      seatedNow: seated, waitingNow: waiting, haulingNow: hauling,
      doorLeaves: leaves, bagsHeldOrStowed: stowed,
      squad: squad().length,
      flags: {
        boarding: CF.COMPANION_BOARDING_V1 !== false,
        orders: CF.FOLLOWER_ORDERS_V1 !== false,
        carDoor: CF.CAR_DOOR_ARC !== false,
      },
    };
  };
})();
