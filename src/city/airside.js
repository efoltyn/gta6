/* ============================================================
   city/airside.js — THE AIRPORT'S OWN TRAFFIC.

   OWNER REPORT: "there are cars spawning randomly inside airport near runway
   etc, its dumb, shows how dumb traffic and car spawning is."

   city/roadrules.js fixed the WRONG half of that: it closed the airfield to
   ordinary city traffic (roadOpen / roadPointOpen / roadPick now honour the
   `noSpawn` keep-outs the airport registers, so a saloon can no longer
   materialise on runway 09/27). That was necessary and it is not enough. An
   airfield with the wrong traffic deleted is an airfield with NO traffic — an
   empty diorama with four parked jets on it. A real airport is one of the
   busiest patches of tarmac in a city; what makes it read as one is not the
   aeroplanes, it is the SWARM around them: tugs, baggage trains, catering
   lifts, bowsers and a follow-me car, all crawling around on a road network
   nobody outside the fence is allowed to use.

   So this file is the other half. It gives the airside the traffic it SHOULD
   have, and it authors as little as it possibly can:

     • the VEHICLES are city/apronkit.js's (nothing in the game looked like a
       baggage train), registered through CBZ.cityRegisterVehicle, so every
       one of them is a first-class CBZ.cityCars record: enterable, drivable,
       damageable, solid to other cars, choppable. Owner law, no dumb props.
       Stealing a baggage tug off a live apron works, and the service loop
       lets go of it the moment you do.
     • the ROUTES are derived from each airport's RECORD (systems/airports.js
       + the layout city/airport_kit.js publishes on it): service roads in the
       field's own local metres, projected through its frame. Every field the
       kit builds — Halloran and Cape Harbor today — gets its own fleet
       (pushback tug, baggage train, catering lift, bowser, airstairs truck,
       follow-me), and crash tenders stand in its fire station's bays.
     • the KERB traffic is ordinary cars: CBZ.cityAddParkedCar builds them, so
       the landside frontage gets the real catalogue models, real occupants,
       the real damage model — not five more boxes authored here.

   THE ONE RULE THAT MAKES IT AN AIRPORT
   -------------------------------------
   Aircraft outrank ground vehicles, always. A service vehicle whose next
   waypoint is near an aircraft UNDER POWER stops and waits for it. That
   single behaviour — a baggage train sitting still, engine running, while a
   jet is towed across in front of it — is what separates "an airport" from
   "vehicles driving around near planes". It is implemented once, in
   craftBlocks(), and every route obeys it.

   A parked aircraft is treated differently and deliberately so: it is a
   hazard where its HARDWARE IS, not because it is nearby. The test is an
   oriented box around the gear and engines (0.32 x length, 0.22 x span),
   which is exactly the part of an airliner that lives at vehicle height. Its
   nose cone, its underwing and its upswept tail are metres in the air — a
   head-of-stand road is supposed to run under the tails and a bowser is
   supposed to park under a wing — which is why that box is derived from the
   aircraft's own published dims rather than from its bounding rectangle. No
   aircraft is named anywhere in this file.

   SOMEBODY IS DRIVING (2026-07-27). This file shipped five machines with
   NOBODY IN ANY OF THEM. Every service vehicle now carries a real, killable
   ped in a declared npclife seat (section 8b — the police/gunship helicopter
   crew grammar verbatim) and three more work the ramp itself. Shoot a driver
   and his machine coasts to a stop; steal one and he is thrown out ALIVE.
   The bodies exist only inside 170 m (city/citystaff.js's CBZ.cityStaffPost),
   which is why eight ~16-draw-call rigs cost nothing when you are not there.

   NOBODY DRIVES ON THE RUNWAY. Every authored waypoint sits on the apron, the
   taxiway or the service road; the audit below counts violations and it must
   read zero. The ONE exception is a rare runway-inspection run by the
   follow-me car, which must hold short at the painted hold bars until nothing
   on the field is moving, is flagged `cleared` while it is out there, and is
   a one-line revert (AIRSIDE_RUNWAY_INSPECT).

   FLAGS
   -----
     CBZ.CONFIG.AIRSIDE_TRAFFIC          the whole file (default true)
     CBZ.CONFIG.AIRSIDE_KERB             landside kerb cars only
     CBZ.CONFIG.AIRSIDE_RUNWAY_INSPECT   the follow-me's runway run only

   AUDIT: CBZ.airsideAudit() -> {vehicles, onRunway, holdingShort, routes, …}.
   `onRunway` is the ratchet and reads 0 on a clean world.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // Every risky behaviour is a one-line revert (CLAUDE.md). The sub-flags exist
  // because the runway run and the landside cars are the two pieces most likely
  // to want turning off independently of the apron swarm.
  if (CBZ.CONFIG.AIRSIDE_TRAFFIC == null) CBZ.CONFIG.AIRSIDE_TRAFFIC = true;
  if (CBZ.CONFIG.AIRSIDE_KERB == null) CBZ.CONFIG.AIRSIDE_KERB = true;
  if (CBZ.CONFIG.AIRSIDE_RUNWAY_INSPECT == null) CBZ.CONFIG.AIRSIDE_RUNWAY_INSPECT = true;

  function on() { return CBZ.CONFIG.AIRSIDE_TRAFFIC !== false; }

  const h01 = CBZ.hash01, lerpAngle = CBZ.lerpAngle;
  const BODY = CBZ.airsideBodies;             // the machines themselves: city/apronkit.js

  // ============================================================
  //  1. TUNING — the whole behaviour of the fleet in one block.
  // ============================================================
  const HOLD_R = 22;            // metres of separation owed to a MOVING aircraft
  const HOLD_BAIL = 12;         // s held by a PARKED blocker before routing round it
  const ARRIVE = 3.2;           // waypoint capture radius
  const FAR_D = 320;            // beyond this from the field, tick at 1/6 rate
  const FAR_STRIDE = 6;
  const SCAN_HZ = 0.25;         // aircraft/ped rescan period (s)
  const PED_R = 2.3;            // lateral tolerance of the "somebody in my lane" brake
  // The PARKED-aircraft ground box, as fractions of that airframe's own
  // published length/span. These are not guesses: on the field's airliner the
  // nose gear sits at ~0.27 of half-length and the main bogies at ~0.06, so
  // 0.32 brackets every leg and still passes under the nose cone and the
  // upswept tailcone; the engine nacelles hang at ~0.18 of the span and the
  // wing root is 3 m up, so 0.22 brackets the nacelles and still lets a bowser
  // park outboard under the wing where it belongs. Fractions, so a smaller or
  // larger airframe needs no new number.
  const BOX_LEN_F = 0.32, BOX_SPAN_F = 0.22;

  // ============================================================
  //  2. STATE — one record per airfield. Every airport in CBZ.airports that
  //     city/airport_kit.js built gets its own fleet, its own routes and its
  //     own aircraft list; V is every vehicle of every field (u.fld says whose).
  // ============================================================
  const FIELDS = [];
  const V = [];
  let nearPeds = [];
  let frame = 0;
  let bailouts = 0, holdEvents = 0, nudged = 0;

  // ============================================================
  //  4. THE FIELD — read off the airport RECORD, never re-hardcoded.
  //
  //  Every field city/airport_kit.js built publishes its resolved layout on
  //  its record (ap.layout: runway, taxiway, stands, the head-of-stand road,
  //  the terminal plan) and its frame (ap.toWorld). The service network is
  //  authored in that field's LOCAL metres and projected through the frame,
  //  so a crooked field (Cape Harbor runs 11/29) gets the same fleet as a
  //  straight one and nothing here knows which field it is working.
  //
  //    head-of-stand road  under the jet bridges, in front of the noses
  //                        (two lanes, eastbound on the aircraft side)
  //    tail lane           behind the parked tails, clear of a taxiing
  //                        aeroplane's wingtip
  //    links               round both ends of the stand row
  //    the taxiway         the follow-me's beat, and the rare runway
  //                        inspection through a holding position
  //    the kerb            landside: a one-way departures lane
  // ============================================================
  function deriveField(ap) {
    const L = ap && ap.layout;
    if (!L || !L.stand || !L.terminal) return null;
    const B = ap.bounds;
    const T = L.terminal, SP = L.stand;
    const xs = L.stands.map(function (s) { return s.lx; });
    const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    const conns = (L.conns || []).slice().sort(function (a, b) { return a - b; });
    const mid = conns.length > 2 ? conns.slice(1, conns.length - 1) : conns;
    const f = {
      ap: ap, id: ap.id, L: L,
      minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ,
      cx: (B.minX + B.maxX) / 2, cz: (B.minZ + B.maxZ) / 2,
      H: L.H, rwyHW: L.RW / 2,
      taxZ: L.taxiZ,
      hsZ: L.hsRoad.z + 1.6,              // eastbound, the aircraft side
      hsBackZ: L.hsRoad.z - 1.6,          // westbound
      laneZ: SP.tailZ - 4,                // the tail lane
      westX: Math.min(x0 - L.span / 2 - 10, T.x0 - 12),
      eastX: Math.max(x1 + L.span / 2 + 10, T.x1 + 12),
      fmZ: L.taxiZ - 2,
      holdZ: L.holdZ,
      connX: mid.length >= 2 ? [mid[0], mid[mid.length - 1]] : [conns[0], conns[conns.length - 1]],
      kerbZ: ap.kerbZ, kerbX0: T.x0 - 12, kerbX1: T.x1 + 18,
      stands: [], routes: {}, craft: [],
      inspT: 0, inspecting: false, kerbDone: false, fireDone: false, farAcc: 0,
    };
    // last guard: nothing in the network may sit on the runway strip
    const lanes = [f.hsZ, f.hsBackZ, f.laneZ, f.fmZ, f.kerbZ];
    for (let i = 0; i < lanes.length; i++) if (Math.abs(lanes[i]) < f.rwyHW + 6) return null;
    return f;
  }

  // ============================================================
  //  5. ROUTES — waypoint loops in LOCAL metres, stored in world.
  //
  //  Node fields: x, z (world) + lx, lz (local); dwell (s parked there);
  //  mast (catering: raise the box); hold (MANDATORY: wait until nothing on
  //  the field moves); rwy (on the runway, inspection clearance); dock (the
  //  vehicle is meant to touch an aeroplane here: a parked airframe's ground
  //  box does not block it — airstairs and a bowser park under a wing).
  // ============================================================
  function node(f, lx, lz, o) {
    const w = f.ap.toWorld(lx, lz);
    const n = { x: w.x, z: w.z, lx: lx, lz: lz, dwell: 0, mast: false, hold: false, rwy: false, dock: false };
    if (o) for (const k in o) n[k] = o[k];
    return n;
  }
  function nodeDrivable(x, z) {
    if (!CBZ.roadPointOpen) return true;
    try { return CBZ.roadPointOpen(x, z, "service") !== false; } catch (e) { return true; }
  }
  function validateRoute(r) {
    if (!r || !r.pts || !r.pts.length) return false;
    for (let i = 0; i < r.pts.length; i++) if (!nodeDrivable(r.pts[i].x, r.pts[i].z)) { r.blocked = i; return false; }
    return true;
  }
  // a node sitting inside a PARKED airframe's ground box is walked along the
  // lane (local x) until it is clear — dock nodes excepted, they are meant to
  function nudgeNodes(f) {
    let moved = 0;
    function clear(x, z) {
      for (const c of f.craft) { if (c.grp && c.grp.parent && inGroundBox(c, x, z)) return false; }
      return true;
    }
    for (const k in f.routes) {
      const pts = f.routes[k].pts;
      for (const n of pts) {
        if (n.dock || clear(n.x, n.z)) continue;
        for (let step = 6; step <= 60 && !clear(n.x, n.z); step += 6) {
          let done = false;
          for (const s of [-1, 1]) {
            const w = f.ap.toWorld(n.lx + s * step, n.lz);
            if (!clear(w.x, w.z) || !nodeDrivable(w.x, w.z)) continue;
            n.x = w.x; n.z = w.z; n.lx += s * step; moved++; done = true;
            break;
          }
          if (done) break;
        }
      }
    }
    return moved;
  }
  function routeSpan(r) { const n = r.pts.length; return (r.loop === false && n > 1) ? n - 1 : n; }
  function routeLen(r) {
    const n = r.pts.length, span = routeSpan(r);
    let s = 0;
    for (let i = 0; i < span; i++) { const a = r.pts[i], b = r.pts[(i + 1) % n]; s += Math.hypot(b.x - a.x, b.z - a.z); }
    return s;
  }
  function routePoint(r, s) {
    const pts = r.pts, m = pts.length, n = routeSpan(r);
    let left = s % Math.max(1, routeLen(r));
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % m];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= seg || i === n - 1) {
        const t = seg > 0.001 ? Math.max(0, Math.min(1, left / seg)) : 0;
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(b.x - a.x, b.z - a.z), next: (i + 1) % m };
      }
      left -= seg;
    }
    return { x: pts[0].x, z: pts[0].z, heading: 0, next: 1 % m };
  }

  function buildRoutes(f) {
    const R = f.routes;
    const st = f.stands;
    if (!st.length) return;
    const N = function (lx, lz, o) { return node(f, lx, lz, o); };
    // the airside circuit: eastbound on the head-of-stand road, round the
    // east end, westbound down the tail lane, round the west end
    function circuit(extra) {
      const pts = [N(f.westX, f.hsZ)];
      for (const s of extra) pts.push(s);
      pts.push(N(f.eastX, f.hsZ), N(f.eastX, f.laneZ), N(f.westX + 30, f.laneZ), N(f.westX, f.laneZ));
      return pts;
    }
    // BAGGAGE TRAIN: a stop at every stand, off the starboard side of the nose
    R.baggage = { name: "baggage", loop: true, pts: circuit(st.map(function (s) {
      return N(s.lx - 9, f.hsZ, { dwell: 8 + h01(s.lx, s.lz, 5201) * 6 });
    })) };
    // CATERING: every other stand, box raised while it is there
    const cat = [];
    for (let i = 0; i < st.length; i += 2) cat.push(N(st[i].lx - 14, f.hsZ, { dwell: 14 + h01(st[i].lx, st[i].lz, 5202) * 8, mast: true }));
    R.catering = { name: "catering", loop: true, pts: circuit(cat) };
    // FUEL: off the road and under the starboard wing, outboard of the engine
    const fs = st[Math.min(1, st.length - 1)];
    R.fuel = { name: "fuel", loop: true, pts: circuit([
      N(fs.lx - 19, f.hsZ), N(fs.lx - 19, fs.lz - 2, { dwell: 22 + h01(fs.lx, fs.lz, 5203) * 10, dock: true }), N(fs.lx - 19, f.hsZ, { dock: true }),
    ]) };
    // PUSHBACK TUG: works the noses
    const ns = st[Math.min(2, st.length - 1)];
    R.tug = { name: "tug", loop: true, pts: circuit([N(ns.lx + 4, f.hsZ, { dwell: 12 + h01(ns.lx, ns.lz, 5204) * 8 })]) };
    // AIRSTAIRS: to the L1 door of the first stand no bridge serves, square
    // to the fuselage, and back to the tail lane
    const open = st.filter(function (s) { return !s.bridge; });
    if (open.length) {
      const s = open.find(function (q) { return q.parked; }) || open[0];
      const dz = s.doorLz, dx = s.doorLx;
      R.stairs = { name: "stairs", loop: true, pts: [
        N(dx + 15, f.laneZ), N(dx + 15, dz, { dock: true }),
        N(dx + 3.9, dz, { dwell: 40 + h01(dx, dz, 5205) * 20, dock: true }),
        N(dx + 15, dz + 3, { dock: true }), N(dx + 15, f.laneZ + 2), N(dx + 40, f.laneZ),
      ] };
    }
    // FOLLOW-ME: the taxiway between the middle connectors
    const c0 = f.connX[0], c1 = f.connX[1];
    R.followme = { name: "followme", loop: true, pts: [
      N(c0 - 60, f.fmZ, { dwell: 4 }), N(c0, f.fmZ, { dwell: 3 }), N(c1, f.fmZ, { dwell: 3 }),
      N(c1 + 60, f.fmZ, { dwell: 4 }), N(c1, f.fmZ), N(c0, f.fmZ),
    ] };
    // RUNWAY INSPECTION — stops on the holding position, enters only when
    // nothing on the field moves, runs the runway, vacates.
    R.inspect = { name: "inspect", loop: false, pts: [
      N(c0, f.holdZ + 3, { dwell: 3 }),
      N(c0, 0, { rwy: true, hold: true }),
      N(c1, 0, { rwy: true, dwell: 2 }),
      N(c1, f.holdZ + 3),
      N(c1, f.fmZ),
    ] };
    // THE DEPARTURES KERB — a one-way lane, recycled out of sight (never a
    // lap of the terminal)
    const kerb = [N(f.kerbX0, f.kerbZ)];
    for (let i = 0; i < 3; i++) {
      const kx = f.kerbX0 + 12 + i * ((f.kerbX1 - f.kerbX0 - 24) / 2);
      kerb.push(N(kx, f.kerbZ, { dwell: 6 + h01(kx, f.kerbZ, 5206) * 9 }));
    }
    kerb.push(N(f.kerbX1, f.kerbZ));
    const tail = N(f.kerbX1 + 60, f.kerbZ);
    if (nodeDrivable(tail.x, tail.z)) kerb.push(tail);
    R.kerb = { name: "kerb", loop: false, shuttle: true, pts: kerb };
  }

  // ============================================================
  //  6. AIRCRAFT — discovery and right of way. Discovery is DATA: every
  //  airframe carries userData.aircraftDims, so one scan finds the parked
  //  fleet and anything the airline brings in.
  // ============================================================
  function discoverCraft(root, f) {
    const out = [];
    if (!root || !root.children) return out;
    for (let i = 0; i < root.children.length; i++) {
      const o = root.children[i];
      const d = o && o.userData && o.userData.aircraftDims;
      if (!d || !o.position) continue;
      if (o.position.x < f.minX - 40 || o.position.x > f.maxX + 40) continue;
      if (o.position.z < f.minZ - 40 || o.position.z > f.maxZ + 40) continue;
      out.push({ grp: o, len: +d.length || 30, span: +d.span || 30, lastX: o.position.x, lastZ: o.position.z, moving: false });
    }
    return out;
  }
  function playerCraft() {
    const P = CBZ.player, a = P && P._aircraft;
    const g = a && (a.group || a.grp);
    return g && g.position ? g : null;
  }
  function refreshCraft(f, dt) {
    for (const c of f.craft) {
      if (!c.grp || !c.grp.parent) { c.moving = false; continue; }
      const p = c.grp.position;
      const moved = Math.hypot(p.x - c.lastX, p.z - c.lastZ);
      c.moving = c.grp.visible !== false && moved > 0.2 * Math.max(0.05, dt);
      c.lastX = p.x; c.lastZ = p.z;
    }
  }
  function anyCraftMoving(f) {
    for (const c of f.craft) if (c.moving) return true;
    return !!playerCraft();
  }
  function inGroundBox(c, wx, wz) {
    const g = c.grp, th = g.rotation.y, cs = Math.cos(th), sn = Math.sin(th);
    const dx = wx - g.position.x, dz = wz - g.position.z;
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;   // models point down local +X
    return Math.abs(lx) <= c.len * BOX_LEN_F && Math.abs(lz) <= c.span * BOX_SPAN_F;
  }
  // THE RULE: aircraft outrank ground vehicles. Returns the blocker, or null.
  function craftBlocks(u, wp) {
    const f = u.fld, px = u.pos.x, pz = u.pos.z, wx = wp.x, wz = wp.z;
    for (const c of f.craft) {
      if (!c.grp || !c.grp.parent || c.grp.visible === false) continue;
      const cx = c.grp.position.x, cz = c.grp.position.z;
      if (c.moving) {
        const r = HOLD_R + c.len * 0.5;
        if (Math.hypot(cx - wx, cz - wz) < r || Math.hypot(cx - px, cz - pz) < r) return c;
      } else if (!wp.dock && inGroundBox(c, wx, wz)) {
        return c;
      }
    }
    const pg = playerCraft();
    if (pg) {
      const r = HOLD_R + 18;
      if (Math.hypot(pg.position.x - wx, pg.position.z - wz) < r || Math.hypot(pg.position.x - px, pg.position.z - pz) < r) return { moving: true, grp: pg, len: 36, span: 36 };
    }
    return null;
  }

  // ============================================================
  //  7. REGISTRATION — one call, and the thing is a real vehicle.
  // ============================================================
  function register(f, rig, opts) {
    const grp = rig.grp;
    grp.userData.dynamic = true;
    grp.userData.airsideVehicle = true;
    let rec = null;
    if (CBZ.cityRegisterVehicle) {
      try {
        rec = CBZ.cityRegisterVehicle(grp, {
          body: opts.body || "van", style: opts.style || "van",
          persist: true, heading: opts.heading || 0, color: opts.color,
          model: { name: opts.name, value: opts.value || 6500, rarity: 0.06, body: opts.body || "van" },
          dims: rig.dims,
        });
      } catch (e) { rec = null; }
    }
    if (!rec) return null;
    const u = {
      fld: f, rec: rec, grp: grp, pos: rec.pos, kind: opts.kind, name: opts.name,
      wheels: rig.wheels || [], beacon: rig.beacon || null, mast: rig.mast || null,
      carts: [], trail: [],
      route: opts.route || null, i: opts.startNode || 0,
      v: 0, maxV: opts.maxV || 5.0, acc: opts.acc || 2.6, brake: opts.brake || 5.5,
      turnK: opts.turnK || 0.004,
      dwellT: 0, holdT: 0, held: false, cleared: false, released: false, parked: !!opts.parked,
      beaconT: h01(opts.startX || 0, opts.startZ || 0, 5301) * 2,
    };
    rec.heading = opts.heading || 0;
    grp.rotation.y = rec.heading;
    V.push(u);
    return u;
  }

  // ============================================================
  //  8. THE CREW — somebody is driving (police.js CHOP_SEATS grammar: a crew
  //  node on the vehicle, an npclife anchor per seat, the body minted by
  //  citystaff inside 170 m). Shoot the driver and the machine coasts to a
  //  stop; steal it and he is thrown out alive.
  // ============================================================
  const SEATS = {
    tug:      { job: "pushback driver", x:  0.00, y: 0.80, z: -0.30, cushionH: 0.31 },
    baggage:  { job: "baggage handler", x:  0.00, y: 0.71, z: -0.30, cushionH: 0.47 },
    catering: { job: "catering driver", x: -0.42, y: 0.69, z:  1.62, cushionH: 0.45 },
    fuel:     { job: "refueller",       x: -0.44, y: 0.69, z:  1.90, cushionH: 0.45 },
    followme: { job: "airfield driver", x: -0.36, y: 0.52, z: -0.05, cushionH: 0.42 },
    stairs:   { job: "ramp agent",      x: -0.50, y: 0.78, z:  2.20, cushionH: 0.45 },
  };
  function crewNode(u) {
    const grp = u.grp;
    if (!grp) return null;
    if (grp.userData._crewNode && grp.userData._crewNode.parent === grp) return grp.userData._crewNode;
    const n = new THREE.Group();
    const s = (grp.scale && grp.scale.x) || 1;
    n.scale.setScalar(s > 0.001 ? 1 / s : 1);
    n.name = "crew";
    n.userData.dynamic = true;
    grp.add(n);
    grp.userData._crewNode = n;
    return n;
  }
  function crewUp(u) {
    if (!u) return;
    const s = SEATS[u.kind];
    if (!s || !CBZ.cityStaffPost) return;
    u.post = CBZ.cityStaffPost({
      venue: "airside:" + u.fld.id, id: "airside:" + u.fld.id + ":" + u.kind + ":" + V.length,
      job: s.job, archetype: "laborer",
      x: u.pos.x, z: u.pos.z, face: u.rec ? u.rec.heading : 0,
      at: function () { return u.pos; },
      alive: function () { return !!(u.grp && u.grp.parent) && !u.released; },
      attach: function (ped) {
        if (!CBZ.npcLife || !CBZ.npcLife.attach) return false;
        const nd = crewNode(u);
        if (!nd) return false;
        ped._seatHold = true;
        return !!CBZ.npcLife.attach(ped, nd, { x: s.x, y: s.y, z: s.z, yaw: 0, pose: "sit", state: "sit", cushionH: s.cushionH, floorBelow: 0 });
      },
      release: function (ped, why) {
        u.driver = null;
        if (why !== "gone" && why !== "dead") return false;
        if (CBZ.cityUnseat) { try { CBZ.cityUnseat(ped, { state: ped.dead ? "dead" : "walk" }); } catch (e) {} }
        if (!ped.dead) { ped.staffPost = null; ped.state = "walk"; ped.pause = 0.6; }
        return true;
      },
      after: function (ped) { u.driver = ped; },
    });
  }

  // ============================================================
  //  9. THE BUILD — one landmass builder, after BOTH fields (21, 22).
  // ============================================================
  function teardown() {
    if (CBZ.cityCars) {
      for (let i = CBZ.cityCars.length - 1; i >= 0; i--) {
        const c = CBZ.cityCars[i];
        if (c && c.group && c.group.userData && (c.group.userData.airsideVehicle || c.group.userData.airsideKerb)) CBZ.cityCars.splice(i, 1);
      }
    }
    if (CBZ.cityStaffVenue) for (const f of FIELDS) { try { CBZ.cityStaffVenue("airside:" + f.id, { stations: 0 }); } catch (e) {} }
    for (let i = 0; i < V.length; i++) V[i].driver = null;
    V.length = 0;
    FIELDS.length = 0;
    nearPeds = [];
  }

  // (a vehicle or two to a piece: airport_kit.js P.rest)
  function* fieldSteps(city, ap) {
    const K = CBZ.airfieldParts, rest = K && K.rest || function* () {};
    const f = deriveField(ap);
    if (!f) return;
    const root = city.root;
    FIELDS.push(f);
    f.craft = discoverCraft(root, f);
    // the stands, from the record (door positions solved by the kit)
    f.stands = ap.gates.map(function (g) {
      const st = g.stand || {};
      return {
        lx: g.lx, lz: g.lz, id: g.id, bridge: !!st.bridge, parked: !!g.occupant,
        doorLx: g.doorL ? g.doorL.lx : g.lx + 2.9, doorLz: g.doorL ? g.doorL.lz : g.lz + 15,
      };
    }).sort(function (a, b) { return a.lx - b.lx; });
    buildRoutes(f);

    // ---- pave what we drive on: PAINT in the field's own canvas
    if (ap.paint) {
      yield* (ap.paint.steps || function* (fn) { ap.paint(fn); })(function (P) {
        const ASPH = 0x3e4145, W = 0xe9ecef;
        // the tail lane and the two links: edge lines + dashed centre on the concrete
        for (const z of [f.laneZ - 3.5, f.laneZ + 3.5]) P.line([[f.westX - 3.5, z], [f.eastX + 3.5, z]], 0.18, W);
        P.line([[f.westX, f.laneZ], [f.eastX, f.laneZ]], 0.12, W, [3, 3]);
        for (const x of [f.westX, f.eastX]) {
          P.rect(x, (f.hsZ + f.laneZ) / 2, 7.4, Math.abs(f.hsZ - f.laneZ) + 7, ASPH, 0.35);
          for (const s of [-1, 1]) P.line([[x + s * 3.5, f.laneZ], [x + s * 3.5, f.hsBackZ - 1.6]], 0.18, W);
        }
        const fr = f.routes.fuel;
        if (fr) { const a = fr.pts[1]; for (const s of [-1, 1]) P.line([[a.lx + s * 2.4, f.hsBackZ - 1.6], [a.lx + s * 2.4, a.lz]], 0.15, W); }
        // the kerb: an edge line along the departures lane
        P.line([[f.kerbX0, f.kerbZ - 2.2], [f.kerbX1, f.kerbZ - 2.2]], 0.15, W);
      });
    }

    // A FIELD WITH AEROPLANES COMING AND GOING ALL DAY (systems/airline.js): nobody drives about on its taxiway, under
    // its wings or up to its doors; the push has a tug of its own and an airliner its own stair
    if (ap.busy) for (const k of ["followme", "inspect", "stairs", "tug", "fuel"]) delete f.routes[k];
    yield* rest();
    for (const k in f.routes) if (!validateRoute(f.routes[k])) delete f.routes[k];
    nudged += nudgeNodes(f);

    yield* rest();
    // ---- the service network as road records (axis-aligned fields only:
    //      a road record cannot carry a bearing)
    const ax = Math.min(Math.abs(Math.sin(ap.yaw)), Math.abs(Math.cos(ap.yaw))) < 0.03;
    if (city.roads && ax) {
      for (const z of [ap.layout.hsRoad.z, f.laneZ]) {
        const a = ap.toWorld(f.westX, z), b = ap.toWorld(f.eastX, z);
        const horiz = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z);
        city.roads.push({
          x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, vertical: !horiz, len: Math.hypot(b.x - a.x, b.z - a.z), w: 7,
          district: "industrial", lanesPerDir: 1, laneW: 3.5, access: "service", speedLimit: 15, trafficWeight: 0,
        });
      }
    }

    if (CBZ.cityStaffVenue) CBZ.cityStaffVenue("airside:" + f.id, { stations: 9, note: "service vehicles + the ramp" });

    function place(routeName, frac) {
      const r = f.routes[routeName];
      if (!r) return null;
      const p = routePoint(r, routeLen(r) * frac);
      return { route: r, x: p.x, z: p.z, heading: p.heading, node: p.next };
    }
    function spawn(rig, opts) {
      if (!opts || !opts.route) return null;
      rig.grp.position.set(opts.x, 0, opts.z);
      rig.grp.rotation.y = opts.heading;
      root.add(rig.grp);
      const u = register(f, rig, opts);
      crewUp(u);
      return u;
    }
    function base(p, extra) {
      const o = { route: p.route, startNode: p.node, x: p.x, z: p.z, heading: p.heading, startX: p.x, startZ: p.z };
      for (const k in extra) o[k] = extra[k];
      return o;
    }
    yield* rest(); let p = place("tug", 0.15);
    if (p) spawn(BODY.tug(0xe8c020), base(p, { kind: "tug", name: "Pushback Tug", color: 0xe8c020, value: 11000, maxV: 6.0, acc: 3.0, brake: 6.0, turnK: 0.002 }));
    yield* rest(); p = place("baggage", 0.55);
    const tractor = !p ? null : spawn(BODY.tractor(0xd8dbdf), base(p, { kind: "baggage", name: "Baggage Tractor", color: 0xd8dbdf, value: 7000, maxV: 4.2, acc: 2.2, brake: 5.0, turnK: 0.02 }));
    if (tractor && p) {
      const nCarts = 2 + ((h01(p.x, p.z, 5401) * 2) | 0);
      for (let i = 0; i < nCarts; i++) { yield* rest();
        const cart = BODY.cart(p.x, p.z, i);
        cart.grp.userData.dynamic = true;
        cart.grp.userData.airsidePart = true;
        cart.grp.position.set(p.x - Math.sin(p.heading) * (3.6 + i * 3.0), 0, p.z - Math.cos(p.heading) * (3.6 + i * 3.0));
        cart.grp.rotation.y = p.heading;
        root.add(cart.grp);
        tractor.carts.push({ grp: cart.grp, wheels: cart.wheels, back: 3.6 + i * 3.0 });
      }
      for (let s = 0; s <= 16; s++) tractor.trail.push({ x: p.x - Math.sin(p.heading) * s * 0.8, z: p.z - Math.cos(p.heading) * s * 0.8 });
    }
    yield* rest(); p = place("catering", 0.78);
    if (p) spawn(BODY.catering(0xe6e9ec), base(p, { kind: "catering", name: "Catering Lift", color: 0xe6e9ec, value: 14000, maxV: 4.6, acc: 2.0, brake: 5.0, turnK: 0.03 }));
    yield* rest(); p = place("fuel", 0.35);
    if (p) spawn(BODY.bowser(0x2f4d78), base(p, { kind: "fuel", name: "Fuel Bowser", color: 0x2f4d78, value: 18000, maxV: 4.4, acc: 1.8, brake: 4.6, turnK: 0.035 }));
    yield* rest(); p = place("stairs", 0.25);
    if (p) spawn(BODY.stairs(0xdcdfe2), base(p, { kind: "stairs", name: "Airstairs Truck", color: 0xdcdfe2, value: 16000, maxV: 3.6, acc: 1.6, brake: 4.4, turnK: 0.03 }));
    yield* rest(); p = place("followme", 0.42);
    if (p) spawn(BODY.followMe(), base(p, { kind: "followme", name: "Follow-Me Car", body: "sedan", style: "sedan", color: 0xf2c010, value: 9000, maxV: 11.0, acc: 4.5, brake: 8.0, turnK: 0.0016 }));

    // ---- the ramp crew: a marshaller off the first stand's starboard wingtip,
    //      two handlers on the equipment line
    if (CBZ.cityStaffPost && f.stands.length) {
      const s0 = f.stands[0];
      const post = function (id, lx, lz, lface, job) {
        const w = ap.toWorld(lx, lz);
        CBZ.cityStaffPost({
          venue: "airside:" + f.id, id: "airside:" + f.id + ":ramp:" + id, job: job, archetype: "laborer",
          x: w.x, z: w.z, face: lface + ap.yaw, pose: "foldarms", opts: { outfit: 0xf0a020, wealth: 0.3 },
        });
      };
      post("marshal", s0.lx - 30, s0.lz + 6, Math.PI / 2, "aircraft marshaller");
      post("load-a", s0.lx - 7, f.hsBackZ - 3.4, 0, "baggage handler");
      post("load-b", s0.lx + 22, f.hsBackZ - 3.4, 0.4, "ramp agent");
    }
    f.inspT = 240 + h01(f.cx, f.cz, 5501) * 180;
  }

  // one field, raised by itself (frontier/airports.js)
  CBZ.airsideField = CBZ.steps(function* (city, ap) { if (on()) { try { yield* fieldSteps(city, ap); } catch (e) { console.error("[airside]", ap && ap.id, e); } } });
  // every field there is (a vehicle or two a step: the first cart of a kind is modelled from nothing, 276 ms for a field in one)
  const buildAirside = CBZ.steps(function* (city) {
    teardown();
    if (!on() || !CBZ.airports) return;
    for (const ap of CBZ.airports) { yield* CBZ.airsideField.steps(city, ap); yield; }
  });
  // an aeroplane that was not there when the field was (systems/airline.js): everybody drives round it
  CBZ.airsideCraft = function (grp) {
    const d = grp && grp.userData && grp.userData.aircraftDims; if (!d) return;
    for (const f of FIELDS) if (!f.craft.some(function (c) { return c.grp === grp; })) f.craft.push({ grp: grp, len: +d.length || 30, span: +d.span || 30, lastX: grp.position.x, lastZ: grp.position.z, moving: false });
  };
  // (a field that is freed takes its record and its vehicles with it: each visit to an airport had left another)
  if (CBZ.streamBus) { CBZ.streamBus(FIELDS, "airsideFields"); CBZ.streamBus(V, "airsideVehicles"); }
  // ORDER 23: both fields exist (Halloran 21, Cape Harbor 22) and their
  // parked fleets are in the scene graph to be discovered.
  if (CBZ.addLandmass) CBZ.addLandmass(buildAirside, 23);

  // ============================================================
  //  10. DEFERRED: the landside kerb cars (ordinary catalogue cars) and the
  //      crash tenders parked in the fire station bays (the station is part
  //      of the streamed dressing, so its bays exist once it is built).
  // ============================================================
  CBZ.onUpdate(55.35, function () {
    if (!on() || !FIELDS.length) return;
    if (!CBZ.game || CBZ.game.mode !== "city") return;
    if (!CBZ.city || !CBZ.city.arena || !CBZ.cityAddParkedCar) return;
    for (const f of FIELDS) {
      const kerb = !f.kerbDone && CBZ.CONFIG.AIRSIDE_KERB !== false && f.routes.kerb, fire = !f.fireDone && f.ap.fire && f.ap.fire.bays;
      if (!kerb && !fire) continue;
      const G = f.ap.group; if (G && !G.parent) continue;                  // (it is still being raised, or put away)
      /* A FIELD THAT IS STILL SETTLING HAS A PARENT AND TAKES NOTHING IN. Its group already hangs in the job's own group, but the
         streamer only files what comes later for a job that is built or parked: four kerb cars stood then were nobody's, stayed
         in the world when the field was freed (four more at every visit) and held its record with the two fire engines. */
      const job = G && CBZ.streamOwnerOf && CBZ.streamOwnerOf(G); if (job && job.state !== "built" && job.state !== "parked") continue;
      // (they are stood there only where no eye is: asked every thirtieth frame)
      if ((f.askIn = (f.askIn || 0) - 1) > 0) continue;
      f.askIn = 30; f.waitT = (f.waitT || 0) + 0.5;
      // (the two fire engines are built a piece at a time first: together a quarter of a second on a phone)
      const steps = fire && CBZ.inPieces && !CBZ.cardUp && CBZ.carStyleBuilders && CBZ.carStyleBuilders.firetruck && CBZ.carStyleBuilders.firetruck.steps;
      if (steps && !f.engines) f.engines = CBZ.inPieces((function* () { const a = yield* steps(); yield; return [a, yield* steps()]; })(), { name: "crash tenders" });
      if (!kerb && f.engines && !f.engines.done) continue;
      // THEY ARE THE FIELD'S, though they come later: nobody owned them, and two fire engines of 309 pieces and four cars
      // more stood at an airport after every visit (24 Dec 2026)
      if (G && CBZ.streamInto) CBZ.streamInto(G, function () { late(f); }, true); else late(f);
    }
  });
  function late(f) {
      if (!f.kerbDone && CBZ.CONFIG.AIRSIDE_KERB !== false) {
        const r = f.routes.kerb, put = f.kerbPut || (f.kerbPut = []);
        let owed = 0;
        if (r) {
          const NCARS = 4;
          for (let i = 0; i < NCARS; i++) {
            if (put[i]) continue;
            const p = routePoint(r, routeLen(r) * (i / NCARS));
            if (CBZ.unseen && !CBZ.unseen({ x: p.x, z: p.z, r: 2.5, h: 2, waited: f.waitT || 0 })) { owed++; continue; }
            put[i] = true;
            const wantTaxi = h01(p.x, p.z, 5601) < 0.5;
            let rec = null;
            try { rec = CBZ.cityAddParkedCar(p.x, p.z, p.heading, wantTaxi ? { modelName: "Taxi", seated: true } : { seated: true }); } catch (e) { rec = null; }
            if (!rec || !rec.group) continue;
            rec.group.userData.airsideKerb = true;
            rec.group.userData.dynamic = true;
            const wheels = [];
            rec.group.traverse(function (o) { if (o.userData && o.userData.playerWheel) wheels.push(o); });
            V.push({
              fld: f, rec: rec, grp: rec.group, pos: rec.pos, kind: "kerb", name: "Kerb Traffic",
              wheels: wheels, beacon: null, mast: null, carts: [], trail: [],
              route: r, i: p.next, v: 0, maxV: 7.5 + h01(p.x, p.z, 5602) * 3,
              acc: 3.4, brake: 7.0, turnK: 0.0016,
              dwellT: 0, holdT: 0, held: false, cleared: false, released: false, beaconT: 0,
            });
          }
        }
        f.kerbDone = !owed;
      }
      if (!f.fireDone && f.ap.fire && f.ap.fire.bays && CBZ.cityRegisterVehicle && !(f.engines && !f.engines.done)) {
        const root = CBZ.city.arena.root;
        let n = 0, owed = 0;
        for (const b of f.ap.fire.bays) {
          if (!b.open || n >= 2) continue;
          if (b._tender) { n++; continue; }
          if (CBZ.unseen && !CBZ.unseen({ x: b.x, z: b.z, r: 5, h: 3.5, waited: f.waitT || 0 })) { n++; owed++; continue; }
          b._tender = true; n++;
          const rig = BODY.crashTender(f.engines ? f.engines.value && f.engines.value.shift() : null);
          rig.grp.position.set(b.x, 0, b.z);
          rig.grp.rotation.y = b.heading;
          root.add(rig.grp);
          const u = register(f, rig, { kind: "tender", name: "Crash Tender", color: 0xc0241c, value: 42000, heading: b.heading, parked: true, startX: b.x, startZ: b.z });
          if (u) u.released = false;
          if (f.engines) return;               // (one a picture)
        }
        if (!owed) { f.fireDone = true; f.engines = null; }
      }
  }

  // ============================================================
  //  11. THE DRIVE — one waypoint follower for every vehicle.
  // ============================================================
  function releaseCheck(u) {
    if (u.released) return true;
    const r = u.rec;
    if (!r) { u.released = true; return true; }
    if (r.player || r.stolen || r.owned || r.npcDriver) { u.released = true; return true; }
    if (r.dead || r._reap || !u.grp || !u.grp.parent) { u.released = true; return true; }
    return false;
  }
  function laneBrake(u, top) {
    const fx = Math.sin(u.rec.heading), fz = Math.cos(u.rec.heading);
    function test(px, pz, tol) {
      const dx = px - u.pos.x, dz = pz - u.pos.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0.4 || ahead > 12) return;
      if (Math.abs(dx * -fz + dz * fx) > tol) return;
      top = Math.min(top, Math.max(0, (ahead - 2.6) * 1.1));
    }
    const P = CBZ.player;
    if (P && P.pos && !P.dead && !P.driving) test(P.pos.x, P.pos.z, PED_R);
    for (let i = 0; i < nearPeds.length; i++) {
      const p = nearPeds[i];
      if (!p || p.dead || p.inCar || !p.pos) continue;
      test(p.pos.x, p.pos.z, PED_R);
    }
    return top;
  }
  function pushPlayerOut(u) {
    const P = CBZ.player;
    if (!P || P.dead || P.driving || !P.pos) return;
    const d = u.rec.dims || { width: 2, length: 4 };
    const hw = d.width * 0.5 + (P.radius || 0.45), hl = d.length * 0.5 + (P.radius || 0.45);
    const s = Math.sin(u.rec.heading), c = Math.cos(u.rec.heading);
    const dx = P.pos.x - u.pos.x, dz = P.pos.z - u.pos.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) return;
    if ((P.pos.y || 0) > (d.height || 2) + 0.3) return;      // standing on the airstairs, not in the truck
    const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
    if (px < pz) { const k = lx >= 0 ? px : -px; P.pos.x += k * c; P.pos.z += -k * s; }
    else { const k = lz >= 0 ? pz : -pz; P.pos.x += k * s; P.pos.z += k * c; }
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
  }
  function advance(u) {
    const r = u.route, f = u.fld;
    u.i++;
    if (u.i >= r.pts.length) {
      if (r.loop) u.i = 0;
      else if (r.shuttle) {
        // the kerb car that reaches the far end has driven away; it comes back
        // to the head of the lane only where nobody can see either end
        const head = r.pts[0];
        const safe = !CBZ.npcTransitionSafe || (CBZ.npcTransitionSafe(head.x, head.z) && CBZ.npcTransitionSafe(u.pos.x, u.pos.z));
        if (!safe) { u.i = r.pts.length - 1; u.dwellT = 3.5; return; }
        u.i = 1 % r.pts.length;
        const nx = r.pts[u.i];
        u.pos.x = head.x; u.pos.z = head.z;
        u.rec.heading = Math.atan2(nx.x - head.x, nx.z - head.z);
        if (u.grp) u.grp.rotation.y = u.rec.heading;
        u.v = 0; u.rec.v = 0;
        u.trail.length = 0;
      } else {
        // the inspection is over: vacate, drop the clearance, back to the beat
        u.cleared = false;
        f.inspecting = false;
        u.route = f.routes.followme || r;
        u.i = 0;
        f.inspT = 300 + h01(u.pos.x, u.pos.z, 5502) * 240;
      }
    }
  }
  function mastStep(u, dt, wantUp) {
    const m = u.mast;
    if (!m) return;
    m.target = wantUp ? 1 : 0;
    if (Math.abs(m.t - m.target) < 0.002) return;
    m.t += (m.target - m.t) * Math.min(1, dt * 0.9);
    const th = m.th0 + (m.th1 - m.th0) * m.t;
    for (let i = 0; i < m.arms.length; i++) m.arms[i].mesh.rotation.x = m.arms[i].sign * th;
    m.lift.position.y = m.baseY + m.armLen * (Math.sin(th) - Math.sin(m.th0));
  }
  function trailStep(u, dt) {
    if (!u.carts.length) return;
    const t = u.trail;
    const head = t[0];
    if (!head || Math.hypot(u.pos.x - head.x, u.pos.z - head.z) > 0.8) {
      t.unshift({ x: u.pos.x, z: u.pos.z });
      if (t.length > 90) t.pop();
    }
    for (let ci = 0; ci < u.carts.length; ci++) {
      const cart = u.carts[ci];
      let left = cart.back, i = 0, px = u.pos.x, pz = u.pos.z;
      while (i < t.length) {
        const seg = Math.hypot(t[i].x - px, t[i].z - pz);
        if (seg >= left) {
          const k = seg > 0.001 ? left / seg : 0;
          const x = px + (t[i].x - px) * k, z = pz + (t[i].z - pz) * k;
          cart.grp.position.set(x, 0, z);
          cart.grp.rotation.y = Math.atan2(px - x, pz - z);
          break;
        }
        left -= seg; px = t[i].x; pz = t[i].z; i++;
      }
      if (i >= t.length && t.length) cart.grp.position.set(t[t.length - 1].x, 0, t[t.length - 1].z);
      for (let w = 0; w < cart.wheels.length; w++) cart.wheels[w].rotation.x -= u.v * (dt || 0.016) * 2.0;
    }
  }
  function stopHere(u, dt) {
    u.v += Math.max(-u.brake * dt, -u.v);
    if (u.v < 0.02) u.v = 0;
    u.rec.v = u.v;
  }
  function stepVehicle(u, dt) {
    if (releaseCheck(u)) return;
    if (u.parked) { pushPlayerOut(u); return; }             // a tender in its bay
    if (u.post && u.post.lost) {                            // the driver is dead
      stopHere(u, dt); mastStep(u, dt, false); trailStep(u, dt); pushPlayerOut(u);
      return;
    }
    const r = u.route, pts = r && r.pts;
    if (!pts || !pts.length) return;
    const wp = pts[u.i % pts.length];
    const blocker = craftBlocks(u, wp);
    const mandatory = wp.hold && anyCraftMoving(u.fld);
    if (blocker || mandatory) {
      if (!u.held) holdEvents++;
      u.held = true;
      u.holdT += dt;
      stopHere(u, dt);
      mastStep(u, dt, false);
      if (!mandatory && blocker && !blocker.moving && u.holdT > HOLD_BAIL) { bailouts++; u.holdT = 0; u.held = false; advance(u); }
      trailStep(u, dt);
      return;
    }
    u.held = false; u.holdT = 0;
    if (u.dwellT > 0) {
      u.dwellT -= dt;
      stopHere(u, dt);
      mastStep(u, dt, !!wp.mast);
      trailStep(u, dt);
      pushPlayerOut(u);
      return;
    }
    mastStep(u, dt, false);
    const dx = wp.x - u.pos.x, dz = wp.z - u.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < ARRIVE) {
      u.dwellT = wp.dwell || 0;
      advance(u);
      trailStep(u, dt);
      return;
    }
    const want = Math.atan2(dx, dz);
    u.rec.heading = lerpAngle(u.rec.heading, want, 1 - Math.pow(u.turnK || 0.004, dt));
    let top = u.maxV;
    const nxt = pts[(u.i + 1) % pts.length];
    if (wp.dwell > 0 && d < 10) top = Math.min(top, 0.6 + d * 0.55);
    else if (nxt) {
      const turn = Math.abs(((Math.atan2(nxt.x - wp.x, nxt.z - wp.z) - want + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (turn > 0.7 && d < 14) top = Math.min(top, 2.4 + d * 0.2);
    }
    top = laneBrake(u, top);
    const dv = top - u.v;
    u.v += Math.max(-u.brake * dt, Math.min(u.acc * dt, dv));
    if (u.v < 0) u.v = 0;
    u.pos.x += Math.sin(u.rec.heading) * u.v * dt;
    u.pos.z += Math.cos(u.rec.heading) * u.v * dt;
    u.rec.v = u.v;
    if (CBZ.cityCollideVehicle) { try { CBZ.cityCollideVehicle(u.rec); } catch (e) {} }
    u.grp.rotation.y = u.rec.heading;
    for (let w = 0; w < u.wheels.length; w++) u.wheels[w].rotation.x -= u.v * dt * 1.6;
    trailStep(u, dt);
    pushPlayerOut(u);
  }

  // ============================================================
  //  12. TICKS — 37.32 the slow scan (4 Hz), 37.35 the drive.
  // ============================================================
  let scanT = 0;
  function fieldEdgeDist(f, cam) {
    if (!cam) return 0;
    const dx = Math.max(0, f.minX - cam.x, cam.x - f.maxX);
    const dz = Math.max(0, f.minZ - cam.z, cam.z - f.maxZ);
    return Math.hypot(dx, dz);
  }
  function fieldFar(f) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return false;
    return fieldEdgeDist(f, cam) > 220;
  }
  CBZ.onUpdate(37.32, function (dt) {
    if (!on() || !FIELDS.length || !V.length) return;
    if (!CBZ.game || CBZ.game.mode !== "city") return;
    scanT -= dt;
    if (scanT > 0) return;
    const period = Math.max(SCAN_HZ, SCAN_HZ - scanT);
    scanT = SCAN_HZ;
    for (const f of FIELDS) refreshCraft(f, period);
    nearPeds.length = 0;
    const cam = CBZ.camera && CBZ.camera.position;
    const peds = CBZ.cityPeds;
    if (!cam || !peds) return;
    for (const f of FIELDS) {
      if (Math.hypot(cam.x - f.cx, cam.z - f.cz) > 260 + (f.maxX - f.minX) * 0.5) continue;
      for (let i = 0; i < peds.length && nearPeds.length < 32; i++) {
        const p = peds[i];
        if (!p || p.dead || p.inCar || !p.pos) continue;
        if (p.pos.x < f.minX || p.pos.x > f.maxX || p.pos.z < f.minZ || p.pos.z > f.maxZ) continue;
        nearPeds.push(p);
      }
    }
  });
  CBZ.onUpdate(37.35, function (dt) {
    if (!on() || !FIELDS.length || !V.length) return;
    const g = CBZ.game;
    if (!g || g.mode !== "city" || g.state !== "playing") return;
    frame++;
    const cam = CBZ.camera && CBZ.camera.position;
    for (let fi = 0; fi < FIELDS.length; fi++) {
      const f = FIELDS[fi];
      let step = dt;
      const ed = fieldEdgeDist(f, cam);
      if (ed > 220) {
        // Airfield >420 m from fence or player cruising high: skip ground tugs cleanly
        if (cam && (cam.y > 180 || ed > 420)) {
          f.skip = true; continue;
        }
        // Stagger distant airfields across different frames so they never spike together
        if ((frame + fi * 5) % 8 !== 0) { f.farAcc += dt; f.skip = true; continue; }
        step = Math.min(0.6, dt + f.farAcc); f.farAcc = 0;
      } else f.farAcc = 0;
      f.skip = false;
      f.step = step;
      // the rare runway inspection
      if (CBZ.CONFIG.AIRSIDE_RUNWAY_INSPECT !== false && f.routes.inspect && !f.inspecting) {
        f.inspT -= step;
        if (f.inspT <= 0) {
          for (const u of V) {
            if (u.fld !== f || u.kind !== "followme" || u.released) continue;
            u.route = f.routes.inspect; u.i = 0; u.dwellT = 0; u.holdT = 0; u.cleared = true;
            f.inspecting = true;
            break;
          }
          if (!f.inspecting) f.inspT = 120;
        }
      }
    }
    for (let i = 0; i < V.length; i++) {
      const u = V[i];
      if (u.released || u.fld.skip) continue;
      const step = u.fld.step || dt;
      stepVehicle(u, step);
      if (u.beacon) {
        u.beaconT += step;
        u.beacon.emissiveIntensity = ((u.beaconT % 1.1) < 0.5) ? 1.5 : 0.08;
      }
    }
    crewHold();
  });

  /* THE CREW HOLD — one owner for a driver's facing. npclife's syncAttached
     re-asserts the seat every frame, and ~40 ped sweeps write a WORLD bearing
     into group.rotation.y after it; on a body parented to a moving vehicle
     that lands as a side-look. This runs in the drive tick (after peds,
     social, aigoals) and writes the anchor's pose absolutely. */
  function crewHold() {
    for (let i = 0; i < V.length; i++) {
      const u = V[i];
      if (!u || (u.fld && u.fld.skip)) continue;
      const a = u.driver;
      if (!a || a.dead || !a.group) continue;
      const rec = a._npcAttached;
      const an = rec && rec.anchor;
      if (!an || rec.parent !== a.group.parent) continue;
      if (CBZ.propArcActive && CBZ.propArcActive(a)) continue;
      const g2 = a.group;
      if (g2.position.x !== an.x || g2.position.y !== an.y || g2.position.z !== an.z) g2.position.set(an.x || 0, an.y || 0, an.z || 0);
      const r2 = g2.rotation, yaw = an.yaw || 0;
      if (r2.y !== yaw || r2.x !== 0 || r2.z !== 0) r2.set(0, yaw, 0);
    }
  }

  // ============================================================
  //  13. THE AUDIT. `onRunway` is the ratchet (a service vehicle on a runway
  //  without the inspection clearance, measured in each runway's own frame)
  //  and reads 0; `driverless` (a machine with a seat and no post) reads 0.
  // ============================================================
  // the live network, for the node check and a plan view
  CBZ.airsideRoutes = function () {
    return FIELDS.map(function (f) { return { id: f.id, routes: f.routes }; });
  };
  CBZ.airsideAudit = function () {
    let vehicles = 0, onRunway = 0, raw = 0, holding = 0, released = 0, kerb = 0, dwelling = 0, tenders = 0;
    let seats = 0, driverless = 0, crewed = 0, dormant = 0, driverDown = 0;
    for (const u of V) {
      if (u.released || !u.grp || !u.grp.parent) { released++; continue; }
      vehicles++;
      if (SEATS[u.kind]) {
        seats++;
        if (!u.post) driverless++;
        else if (u.post.lost) driverDown++;
        else if (u.driver && !u.driver.dead) crewed++;
        else dormant++;
      }
      if (u.kind === "kerb") kerb++;
      if (u.kind === "tender") tenders++;
      if (u.held) holding++;
      if (u.dwellT > 0) dwelling++;
      const l = u.fld.ap.toLocal(u.pos.x, u.pos.z);
      if (Math.abs(l.lx) <= u.fld.H && Math.abs(l.lz) <= u.fld.rwyHW) { raw++; if (!u.cleared) onRunway++; }
    }
    const perField = FIELDS.map(function (f) {
      let r = 0; for (const k in f.routes) r++;
      return { id: f.id, routes: r, aircraft: f.craft.length, inspecting: f.inspecting };
    });
    return {
      fields: FIELDS.length, vehicles: vehicles, onRunway: onRunway, holdingShort: holding,
      seats: seats, driverless: driverless, crewed: crewed, crewDormant: dormant, driverDown: driverDown,
      onRunwayRaw: raw, dwelling: dwelling, released: released, kerb: kerb, tenders: tenders,
      holdEvents: holdEvents, bailouts: bailouts, nudgedNodes: nudged,
      perField: perField, enabled: on(),
    };
  };
})();
