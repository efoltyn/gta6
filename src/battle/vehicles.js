"use strict";
/* src/battle/vehicles.js — NPC War: THE VEHICLES. Tanks, IFVs, APCs, trucks,
   technicals, launchers and aircraft as units on a side.

   A vehicle is ONE UNIT in the same `men` array as everybody else
   (`vehicle: true`), so every system that walks the roster — targets, the
   grid, the win check, morale, the cameras — sees it without learning a new
   list. What it IS (body, numbers, crew seats, weapons) is its unit file,
   src/units/vehicles/<id>.js through CBZ.unitKit; the maths it drives with
   (tracks, wheels, turret laying, ballistics, armour zones, damage states)
   is units/kit/vehicle.js (CBZ.vehicleDrive). This file is the battle half:
   spawn, crew, the AI, the guns, the hits, the wreck, and YOU at the wheel.

   CREW. A side's men fill its vehicles' seats first, in roster order:
   every vehicle's first seat (the driver), then every second seat, and so
   on, then the passenger benches of the carriers. A man in a seat is OFF the
   field (not in `men`, not a target) until he gets out. A vehicle that no
   man of its side was assigned to comes with its full crew implicitly —
   "3 M1 Abrams v 20 gorillas" is three crewed tanks. One man in a tank can
   drive OR fight, not both at once: he stops to shoot. A cannon whose
   loader seat is empty loads slower.
   DISMOUNT: carried infantry gets out at the vehicle's `dismountAt` range
   from the enemy, when the hull is penetrated, or when it cannot move.
   BAIL OUT: a knocked-out vehicle's surviving crew climbs out as men and
   fights on foot (implicit crew too: they are men like any other).

   Every branch elsewhere in the sim that knows about vehicles is behind an
   `m.vehicle` test, so a battle without one runs exactly as it always did. */

const VEH = {
  plans: {},              // team -> the crew plan for this roster
  pending: {},            // "team:vi" -> men spawned before their vehicle
  out: {},                // "team:i" -> this man has got out of his hull for good
  byIndex: {},            // "team:i" -> the vehicle unit
};

/* ------------------------------------------------------------- the plan */
function vehRosterOf(team) { return team === "red" ? SET.redU : SET.blueU; }
function vehSizeOf(team) { return team === "red" ? SET.redN : SET.blueN; }
function vehDef(id) { return CBZ.unitKit ? CBZ.unitKit.get(id) : null; }
/* A side's crew plan. A side booked in forces (spawn.js SPAWN_BOOK: Gang
   City) is planned force by force, so a force's men crew its own hulls; the
   war room's one roster is one segment from 0. */
function crewPlanFor(team) {
  const book = SPAWN_BOOK[team];
  const segs = book && book.length ? book : null;
  const key = segs ? "book#" + segs.length + "#" + (segs[segs.length - 1].from + segs[segs.length - 1].n)
    : vehRosterOf(team) + "#" + vehSizeOf(team);
  const old = VEH.plans[team];
  if (old && old.key === key) return old;
  const plan = { key: key, seatOf: {}, vehicles: [], implicit: {} };
  VEH.plans[team] = plan;
  if (!CBZ.battleRoster || !CBZ.unitKit) return plan;
  if (segs) for (let k = 0; k < segs.length; k++) crewPlanSegment(plan, segs[k].roster, segs[k].from, segs[k].n);
  else crewPlanSegment(plan, vehRosterOf(team), 0, vehSizeOf(team));
  return plan;
}
function crewPlanSegment(plan, u, from, N) {
  const R = CBZ.battleRoster, K = CBZ.unitKit;
  const ids = R.ids(u);
  let anyVeh = false;
  for (let k = 0; k < ids.length; k++) if (K.kindOf(ids[k]) === "vehicle") { anyVeh = true; break; }
  if (!anyVeh) return plan;                        // the common case: costs one roster read
  const menIdx = [];
  const vs = [];
  for (let j = 0; j < N; j++) {
    const id = R.kindAt(u, j), i = from + j;
    if (id === "men") menIdx.push(i);
    else if (K.kindOf(id) === "vehicle") { const e = { i: i, id: id, def: vehDef(id) }; vs.push(e); plan.vehicles.push(e); }
  }
  let next = 0;
  // crew seats, rank by rank across the vehicles: every driver first, then
  // every gunner, then the commanders and loaders
  for (let rank = 0; rank < 8 && next < menIdx.length; rank++) {
    for (let v = 0; v < vs.length && next < menIdx.length; v++) {
      const order = vehSeatOrder(vs[v].def);
      if (rank >= order.length) continue;
      plan.seatOf[menIdx[next++]] = { vi: vs[v].i, seat: order[rank], crew: true };
    }
  }
  // then the benches
  for (let v = 0; v < vs.length && next < menIdx.length; v++) {
    const d = vs[v].def, n = d ? (d.passengers || 0) : 0;
    for (let k = 0; k < n && next < menIdx.length; k++) plan.seatOf[menIdx[next++]] = { vi: vs[v].i, seat: -1, crew: false };
  }
  // a vehicle nobody was assigned to is crewed implicitly
  for (let v = 0; v < vs.length; v++) {
    let has = false;
    for (const mi in plan.seatOf) if (plan.seatOf[mi].vi === vs[v].i && plan.seatOf[mi].crew) { has = true; break; }
    if (!has) plan.implicit[vs[v].i] = true;
  }
  return plan;
}
const SEAT_RANK = { driver: 0, pilot: 0, gunner: 1, copilot: 2, commander: 3, loader: 4 };
function vehSeatOrder(def) {
  return ((def && def.crew) || []).map(function (c) { return c.seat; })
    .sort(function (a, b) { return (SEAT_RANK[a] == null ? 9 : SEAT_RANK[a]) - (SEAT_RANK[b] == null ? 9 : SEAT_RANK[b]); });
}
/* called by makeMan once the man exists: is he crew? If so he goes into his
   seat now (or waits for his vehicle) and is not put on the field. */
function vehicleSeatFor(team, i) {
  /* A MAN WHO HAS GOT OUT HAS NO SEAT ANY MORE (mass.js landMan). The plan still had
     him in it: when somebody came near and he needed a body, makeMan sat him in his
     truck, the truck had unloaded, out he got, one more man on the field, and he
     still had no body: sixty men were thirteen hundred in forty seconds. */
  if (VEH.out[team + ":" + i]) return false;
  const plan = crewPlanFor(team);
  const s = plan.seatOf[i];
  if (!s) return false;
  return s;
}
// off the field: hidden, out of the squads and out of the bomb list (a man
// seated at spawn, or a convoy's rider climbing in: src/battle/convoyhost.js)
function vehStow(man) {
  if (man.group) man.group.visible = false;
  const sq = squads[man.team][man.sq];
  if (sq) { const k = sq.indexOf(man); if (k >= 0) sq.splice(k, 1); }
  if (man.ordTgt) {
    man.ordTgt.alive = false;
    if (CBZ.ordnance && CBZ.ordnance.removeTarget) { try { CBZ.ordnance.removeTarget(man.ordTgt); } catch (e) {} }
    man.ordTgt = null;
  }
}
function vehBoardAtSpawn(man, s) {
  vehStow(man);
  let v = VEH.byIndex[man.team + ":" + s.vi];
  if (v && (v.dead || men.indexOf(v) < 0)) v = null;   // a hull from a restaged war is not this one
  if (v) vehSeatMan(v, man, s);
  else (VEH.pending[man.team + ":" + s.vi] = VEH.pending[man.team + ":" + s.vi] || []).push({ man: man, s: s });
}
function vehSeatMan(v, man, s) {
  const book = v.seats;
  let seat = null;
  if (s.crew) {
    for (let k = 0; k < book.length; k++) {
      const b = book[k];
      if (b.crew && b.seat === s.seat && !b.man) { b.man = man; b.implicit = false; seat = b; break; }
    }
  }
  // a passenger who turns up after his carrier has unloaded gets out with the rest
  if (!seat && !s.crew && v.dismounted) { vehPutOnField(v, man, 0); return; }
  if (!seat) seat = CBZ.vehicleDrive.seat(book, man, s.crew ? null : "passenger");
  if (!seat) { vehPutOnField(v, man, 0); return; }        // no room after all: he walks
  man.inVeh = v;
  man.pos.set(v.pos.x, v.pos.y, v.pos.z);
}

/* ------------------------------------------------------------- spawn */
// a hull to stand in when a unit's builder is not loaded (node, or a
// failed engine file): a box of the right size, honest about being one
function vehStandIn(def) {
  const S = def.stats || {};
  const g = new THREE.Group();
  const L = S.length || 6, Wd = S.width || 2.6, H = S.height || 2.4;
  const hull = new THREE.Mesh(new THREE.BoxGeometry(Wd, H * 0.55, L), CBZ.cmat ? CBZ.cmat(0x5b6148) : new THREE.MeshLambertMaterial({ color: 0x5b6148 }));
  hull.position.y = H * 0.35; g.add(hull);
  if (def.turret) {
    const t = new THREE.Group(); t.name = "turret"; t.position.y = H * 0.7; g.add(t);
    const gun = new THREE.Group(); gun.name = "gun"; gun.position.set(0, 0.2, 0.4); t.add(gun);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, L * 0.6), hull.material); tube.position.z = L * 0.3; gun.add(tube);
    const mz = new THREE.Object3D(); mz.name = "muzzle"; mz.position.z = L * 0.6; gun.add(mz);
  }
  g.userData.standIn = true;
  return { group: g, rig: null, footW: Wd, footL: L, height: H };
}
/* WHO A HULL FIGHTS FOR, handed to build(ctx) so markings, roundels and fin
   flags are the side's own (docs/npcwar/ARCHITECTURE.md, the vehicle
   contract). `flag` is a city/flags.js design (paint it with
   CBZ.flags.paint). */
/* THE GROUND A HULL IS PAINTED FOR: the erg's skin (sand / snow / grass) on
   the open maps, else the map id (city, island, field, arena, water...).
   rig.mark reads it with a regexp, so a new map needs no table here. */
function vehGround() {
  const M = (typeof MAPS !== "undefined" && HOST && MAPS[HOST.id]) || null;
  return String((M && M.erg) || (HOST && HOST.id) || "");
}
function vehSideCtx(teamId) {
  const S = (typeof SIDES !== "undefined" && SIDES[teamId]) || null;
  const nation = S && S.nation || null;
  let flag = null;
  if (nation && CBZ.flags && CBZ.flags.designFor) { try { flag = CBZ.flags.designFor(nation); } catch (e) { flag = null; } }
  return { side: teamId, nation: nation, flagId: nation, flag: flag, ground: vehGround(),
    color: S && S.color != null ? S.color : TEAMS[teamId].color, sideInfo: S };
}
/* WHERE EACH WEAPON POINTS. A weapon's `mount` says what has to be on the
   line before it can fire:
     turret  the vehicle's turret (def.turret) slews onto the mark
     slew    its own mount (a chin gun, a remote weapon station): fires when
             the mark is inside `yawMax` of the nose and the rig reports its
             mount on the line (rig.aimError)
     fixed   bolted to the airframe or hull: the NOSE goes on the mark, within
             `arc` (rockets, a fixed gun, a missile's seeker before lock)
     free    a pintle or door gun, an indirect launcher, a bomb: no facing
   Unset, it is read off the old flags (turret / chin), then the domain: an
   aircraft's machine gun is a door gun, its other weapons are fixed. */
function vehMountOf(def, w) {
  if (w.mount) return w.mount;
  if (w.turret) return "turret";
  if (w.chin || w.slew) return "slew";
  if (w.indirect || w.kind === "bombs") return "free";
  if (def.domain === "air") return w.kind === "mg" ? "free" : "fixed";
  return "free";
}
function vehArcOf(w, mount) {
  if (w.arc != null) return w.arc;
  if (mount === "fixed") return w.kind === "missile" || w.kind === "sam" ? 0.35 : w.kind === "rockets" ? 0.05 : 0.06;
  if (mount === "slew") return w.yawMax != null ? w.yawMax : 1.9;
  return Math.PI;
}
// thin skin and men in the back: it is there to carry them
function softCarrier(def) { const S = def && def.stats; return !!(def && def.domain !== "air" && def.passengers >= 6 && S && S.armour && S.armour.front <= 2); }
function makeVehicle(teamId, i, id) {
  const def = vehDef(id);
  if (!def) return null;                               // unit file did not load
  const S = def.stats || {};
  const air = def.domain === "air";
  const sc = vehSideCtx(teamId);
  let b = null;
  try {
    b = def.build ? def.build({ THREE: THREE, mat: CBZ.cmat, rng: lcg, seed: i, id: id, ground: sc.ground,
      side: sc.side, team: sc.side, nation: sc.nation, flagId: sc.flagId, flag: sc.flag, color: sc.color, sideInfo: sc.sideInfo }) : null;
  } catch (e) { console.warn("[war] vehicle build failed:", id, e); }
  // THE SIDE'S MARKINGS: paint for the ground, the nation's flag (rig.mark)
  if (b && b.rig && typeof b.rig.mark === "function") {
    try { b.rig.mark(sc.nation, sc.ground, sc); } catch (e) { console.warn("[war] " + id + " rig.mark threw:", e); }
  }
  if (!b || !b.group) b = vehStandIn(def);
  const group = b.group;
  const L = b.footL || S.length || 6, Wd = b.footW || S.width || 2.6, H = b.height || S.height || 2.4;
  const rad = air ? Math.min(6, Wd * 0.3) : Wd * 0.5 + 0.15;
  let at = HOST.spawnAt(teamId, i, Math.max(rad, 2.5));
  /* A TRUCK FULL OF MEN DOES NOT START IN FRONT OF THE LINE. It was put down among the leaders, 170 m from
     thirty rifles in plain sight, and there it unloaded. On open ground it comes from behind, out of sight,
     and not nose to tail with the next one; from there it drives them up (vehThink). */
  if (softCarrier(def) && HOST.terrainLos && MASS.on) { const s = teamId === "red" ? -1 : 1; at = { x: at.x + s * 110, z: at.z + ((i & 1) ? 1 : -1) * (22 + 44 * ((i >> 1) % 4)) }; }
  const h = spawnHeading(teamId, i);
  const gy = HOST.groundAt(at.x, at.z);
  // aircraft come in from their own side's edge, already flying
  let px = at.x, pz = at.z, py = gy;
  if (air) {
    // stats.ingress (m): a bomber starts its run from beyond the horizon, far
    // enough out that its first pass is a real run (release distance + line-up)
    /* A JET'S FIRST PASS IS A REAL RUN. Its release point is kilometres short
       of the mark (a bomb let go level from 4,500 m at 250 m/s flies 7.5 km),
       and an airframe that starts inside that cannot drop: it overflew the
       fight, went 12 km out to turn round, and delivered nothing for the
       first three minutes of a war that was over in two (measured: an F-35,
       0 weapons in 135 s). It starts its run-in from outside its own
       release distance, lined up, so the first weapon lands in the first
       minute; every pass after that is the racetrack's. */
    let runIn = 0;
    if (def.drive !== "rotor" && !S.airdrop) {
      const spd = S.speed || 200, alt = airCeil(S.alt || 300);
      for (const w of (def.weapons || [])) {
        if (!w) continue;
        const rel = w.kind === "bombs" ? spd * Math.sqrt(2 * airCeil(w.alt || alt) / 9.81)
          : (w.kind === "missile" || w.kind === "sam") ? (w.range || 6000) * 0.85 : (w.range || 1500);
        runIn = Math.max(runIn, rel + spd * 6);
      }
    }
    // (a jet's book ingress is tens of kilometres: here it starts just outside its
    // own release distance, so it is over the fight inside the first quarter minute)
    // (...and never from beyond the edge of the world: a missile carrier's release
    // distance is 13 km, which put it outside the map looking back at a disc)
    const back = Math.min(3600, runIn > 0 ? runIn : Math.max(S.ingress || 700, runIn)) + (i % 4) * 90;
    px = at.x - Math.sin(h) * back; pz = at.z - Math.cos(h) * back;
    // a helicopter comes in low (nap of the earth), a jet at its cruise
    py = HOST.groundAt(px, pz) + (def.drive === "rotor" ? Math.max(S.nap || 10, Math.min(S.alt || 40, 30)) : airCeil(S.alt || 300));
  }
  group.position.set(px, py, pz);
  group.rotation.order = "YXZ";
  group.rotation.y = h;
  group.userData.dynamic = true;
  CBZ.scene.add(group);
  if (!air) noteBodyRadius(Math.min(4.5, L * 0.5));    // the fine grid must see a whole hull
  let reach = 0;
  const weapons = (def.weapons || []).map(function (w, k) {
    // the row names its munitions (w.mun / w.heMun); their numbers are the table's
    if (CBZ.munitionTable) CBZ.munitionTable.arm(w);
    const mount = vehMountOf(def, w);
    if (!w.indirect) reach = Math.max(reach, w.range || 600);
    return { w: w, i: k, n: 0, mount: mount, arc: vehArcOf(w, mount),
      cool: 0.5 + lcg() * 1.5, ammo: w.ammo == null ? 1e9 : w.ammo, burst: 0, salvo: 0, reloadT: 0, off: false,
      // THE ROUND IN HAND, as every rig hook receives it (one object per weapon, reused)
      shot: { wid: w.id, wi: k, n: 0, w: w, kind: w.kind, mount: mount, target: null } };
  });
  const u = {
    id: teamId + i, team: teamId, i: i, vehicle: true, unitId: id, def: def, air: air,
    group: group, rig: b.rig || (group.userData && group.userData.rig) || null,
    pos: group.position, target: V(), h: h, yaw: h, heading: h, speed: 0,
    hp: S.hp || 300, maxHp: S.hp || 300,
    vs: { hp: S.hp || 300, maxHp: S.hp || 300, mobility: false, firepower: false, burning: false, wreck: false },
    rad: rad, noseR: L * 0.5, vlen: L * 0.5, vwid: Wd * 0.5, vheight: H,
    eyeH: Math.max(1.6, H * 0.95), losY: Math.max(1, H * 0.55), aimY: Math.max(0.9, H * 0.5), headY: Math.max(1.4, H * 0.85),
    eyeH0: 0, losY0: 0, aimY0: 0, headY0: 0,
    armed: weapons.length > 0, weapon: null, wid: id, launcher: false, fists: false,
    mag: 0, magSize: 0, cool: 0, reloadT: 0, punch: 0,
    tgt: null, sees: false, losBadT: 0, slot: "hold", thinkAt: simT + lcg() * 0.05,   /* a hull's first look round is at once (its carried men get out on it); thinkVehicle staggers after */ lastThink: simT,
    dead: false, dieT: 0, dieDir: 1, animF: (i % 4),
    lastShotT: -9, sq: Math.floor(i / 10), sqSlot: i % 10,
    kills: 0, shotsF: 0, hitsF: 0, reloads: 0,
    tier: "elite", nerve: 0, supp: 0, routed: false, fled: false, routT: 0, coverK: 1, up: true, stance: "stand",
    _mass: S.mass || 10000, _w: Math.max(2, (S.hp || 300) / 120),
    seats: CBZ.vehicleDrive.seats(def),
    ds: { v: 0, w: 0, steer: 0, throttle: 0, y: py, vy: 0, gamma: 0, pitch: 0, roll: 0, trackL: 0, trackR: 0 },
    tur: { yaw: 0, elev: 0 },
    wpn: weapons, shots: [], reach: reach || 600, _firing: null, _hitT: -9, _wantNose: false,
    alt: S.alt || 0, airPhase: "in", airPt: null, egress: false, heli: null,
    side: sc,
    // what the AI layer reads about how to fight this hull (src/battle/ai/*):
    // hull-down, face the threat, reverse out, infantry screen, priorities
    tactics: def.tactics || null,
    home: { x: at.x, z: at.z },
    you: false,
  };
  // what animate(veh, dt, ctx) is handed every sim step (one object, reused)
  u.actx = { t: 0, dt: 0, dead: false, wreck: false, burning: false, air: air, agl: 0, speed: 0, vy: 0,
    yawRate: 0, steer: 0, throttle: 0, gamma: 0, turret: u.tur, target: null, phase: "", firing: null,
    side: sc.side, nation: sc.nation, groundAt: HOST.groundAt,
    shared: function (dt) { vehAnimShared(u, dt); } };
  u.target.set(at.x, 0, at.z);
  if (u.rig && u.rig.settle) { try { u.rig.settle(); } catch (e) {} }
  // implicit crew, or the men who spawned before their vehicle
  const plan = crewPlanFor(teamId);
  if (plan.implicit[i] || !plan.vehicles.length) {
    for (let k = 0; k < u.seats.length; k++) if (u.seats[k].crew) u.seats[k].implicit = true;
  }
  VEH.byIndex[teamId + ":" + i] = u;
  const pend = VEH.pending[teamId + ":" + i];
  if (pend) { for (let k = 0; k < pend.length; k++) vehSeatMan(u, pend[k].man, pend[k].s); delete VEH.pending[teamId + ":" + i]; }
  (squads[teamId][u.sq] = squads[teamId][u.sq] || []).push(u);
  bookUnit(u);
  if (AIR.on && CBZ.ordnance && CBZ.ordnance.addTarget) {
    u.ordTgt = CBZ.ordnance.addTarget({
      pos: u.pos, team: teamId, unit: u,
      onDamage: function (dmg, info) { hurtMan(u, dmg, { byTeam: info && info.team, cause: "bomb" }); },
    });
  }
  // A DRONE (drive "drone") is kit until it flies: src/battle/drones.js
  if (def.drive === "drone") droneInit(u);
  return u;
}
function vehCrewN(u) {
  if (u.def.stats && u.def.stats.remote) return 1;   // flown from the ground (the Reaper)
  let n = 0;
  for (let k = 0; k < u.seats.length; k++) { const s = u.seats[k]; if (s.crew && (s.man || s.implicit)) n++; }
  return n;
}
function vehHasSeat(u, name) {
  for (let k = 0; k < u.seats.length; k++) { const s = u.seats[k]; if (s.crew && s.seat === name && (s.man || s.implicit)) return true; }
  return false;
}
function vehPassengers(u) {
  let n = 0;
  for (let k = 0; k < u.seats.length; k++) if (!u.seats[k].crew && u.seats[k].man) n++;
  return n;
}

/* ------------------------------------------------------------- getting out */
function vehPutOnField(u, man, k, lee) {
  man.inVeh = null;
  // behind the hull, spread across its width
  const back = u.vlen + 1.2 + (k % 3) * 0.9, side = ((k % 5) - 2) * 1.1;
  let x = u.pos.x - Math.sin(u.h) * back + Math.cos(u.h) * side;
  let z = u.pos.z - Math.cos(u.h) * back - Math.sin(u.h) * side;
  /* AWAY FROM THE FIRE (a convoy's dismount, systems/convoy.js): out of the
     door on the corner of the hull away from the threat, then a few steps
     to a spot along that flank with the hull between him and the fire */
  let cover = null;
  if (lee && u.vlen != null) {
    const fx = Math.sin(u.h), fz = Math.cos(u.h), lx = Math.cos(u.h), lz = -Math.sin(u.h);   // nose, the hull's left (+X)
    const sideSign = (lee.x * lx + lee.z * lz) >= 0 ? 1 : -1;
    x = u.pos.x - fx * (u.vlen + 0.6) + lx * sideSign * u.vwid * 0.5;
    z = u.pos.z - fz * (u.vlen + 0.6) + lz * sideSign * u.vwid * 0.5;
    const along = (((k >> 1) % 4) - 1.5) * Math.min(1.7, u.vlen * 0.45), out = u.vwid + 1.0 + (k % 2) * 0.9;
    cover = { x: u.pos.x + fx * along + lx * sideSign * out, z: u.pos.z + fz * along + lz * sideSign * out };
  }
  if (MASS.on && MASS.landMan(man, x, z, u.h, u)) return false;                  // a man of the infantry core from here on (mass.js)
  man.pos.set(x, HOST.groundAt(x, z), z);
  /* HE IS IN THE WAR'S BOOKS AGAIN: his row in the unit store, as spawn.js spawnOne gives one to a man who starts on foot
     (a man in a hull has none). Without it the enemy's infantry could not see the men who got out, and the army, counted
     off the rows, had just lost every one of them: twelve men climbed out of a truck and ran, with nobody on the field. */
  if (STORE && (man.row == null || man.row < 0)) { man.row = STORE.alloc(man.team, "man"); STORE.sync(man.row, man); if (MASS.on) STORE.cols.squad[man.row] = massSquadId(man.team, man.sq); }
  man.yaw = u.h;
  man.target.set(x, 0, z);
  man.home = { x: x, z: z };
  man.thinkAt = simT; man.lastThink = simT; man.slot = "hold"; man.tgt = null;
  const sqd = (squads[man.team][man.sq] = squads[man.team][man.sq] || []);
  if (sqd.indexOf(man) < 0) sqd.push(man);
  if (AIR.on && CBZ.ordnance && CBZ.ordnance.addTarget && !man.ordTgt) {
    man.ordTgt = CBZ.ordnance.addTarget({
      pos: man.pos, team: man.team, unit: man,
      onDamage: function (dmg, info) { hurtMan(man, dmg, { byTeam: info && info.team, cause: "bomb" }); },
    });
  }
  men.push(man);
  if (cover) man.cvTask = { kind: "cover", x: cover.x, z: cover.z, pace: 3.4, until: simT + 4 };
}
// lee (optional, a unit vector): get out on the side away from the fire
function vehDismount(u, lee) {
  const M = CBZ.npcwar.machines;
  if (M && M.dismount(u)) return [];                 // down the ramp, a man at a time (hulls.js)
  let k = 0;
  const out = [];
  for (let s = 0; s < u.seats.length; s++) {
    const seat = u.seats[s];
    if (seat.crew || !seat.man) continue;
    const man = CBZ.vehicleDrive.unseat(u.seats, seat);
    if (u.air) {                                  // an airdrop: they come down under the aircraft
      const x = u.pos.x + (lcg() - 0.5) * 30, z = u.pos.z + (lcg() - 0.5) * 30;
      if (vehPutOnField({ pos: { x: x, y: 0, z: z }, h: u.h, vlen: 0 }, man, k++) === false) continue;
    } else if (vehPutOnField(u, man, k++, lee) === false) continue;
    out.push(man);
  }
  if (MASS.on) MASS.landed(u.force);
  u.dismounted = true;
  return out;
}
/* ONE MAN DOWN A FAST ROPE: the next passenger, at the foot of rope k & 1
   (port / starboard: 2 m out from the cabin doors), stepping off it. */
function vehRopeOne(u, k) {
  for (let s = 0; s < u.seats.length; s++) {
    const seat = u.seats[s];
    if (seat.crew || !seat.man) continue;
    const man = CBZ.vehicleDrive.unseat(u.seats, seat);
    const side = (k & 1) ? -1 : 1, lx = side * (3.0 + (k >> 1) % 3 * 0.8), lz = 0.1 - ((k >> 1) % 2) * 0.9;
    const c = Math.cos(u.h), sn = Math.sin(u.h);
    const x = u.pos.x + lx * c + lz * sn, z = u.pos.z - lx * sn + lz * c;
    // vehPutOnField puts him (vlen + 1.2 + (k % 3) * 0.9) behind: k = 2, vlen -3 = right here
    vehPutOnField({ pos: { x: x, y: 0, z: z }, h: u.h, vlen: -3.0 }, man, 2);
    return man;
  }
  return null;
}
// the hull is lost: whoever lives climbs out and fights on foot
function vehBlacken(u, k) {
  if (u.group) u.group.traverse(function (o) {
    if (!o.isMesh || !o.material || !o.material.color || Array.isArray(o.material)) return;
    o.material = o.material.clone(); o.material.color.multiplyScalar(k);
  });
}
function vehBailOut(u, catastrophic) {
  let k = 0;
  for (let s = 0; s < u.seats.length; s++) {
    const seat = u.seats[s];
    if (!seat.man && !seat.implicit) continue;
    const lives = lcg() < (catastrophic ? 0.3 : 0.85);
    let man = seat.man;
    if (seat.implicit) {
      seat.implicit = false;
      if (!lives || u.air) continue;
      const idx = spawnCount[u.team]++;
      man = makeMan(u.team, idx);
      if (!man) continue;
    } else {
      CBZ.vehicleDrive.unseat(u.seats, seat);
      if (!lives || u.air) {                       // dead in the hull (or in the fall)
        man.dead = true; man.hp = 0;
        DEADN[man.team] = (DEADN[man.team] || 0) + 1;
        if (man.group) STUDIO.drop(man.group);
        continue;
      }
    }
    seat.man = null;
    man.hp = Math.max(8, man.hp * (0.35 + lcg() * 0.5));
    man.supp = Math.min(SUPP_CAP, (man.supp || 0) + 0.8);
    vehPutOnField(u, man, k++);
  }
  if (MASS.on) MASS.landed(u.force);
}

/* ------------------------------------------------------------- the step */
function stepVehicle(u, sdt) {
  if (u.drone) { stepDrone(u, sdt); return; }            // src/battle/drones.js
  /* A MISSILE OFF THE RAIL DOES NOT STOP BECAUSE ITS LAUNCHER DIED. The
     rounds in flight used to be stepped only by a living hull, so killing a
     Patriot froze its PAC-3s in the air for the rest of the war (measured:
     2 launched, 0 arrived, tools/npcwar-headless section 14). A seeker that
     has its mark flies on. */
  if (u.dead) { if (u.shots && u.shots.length) stepVehShots(u, sdt); stepWreck(u, sdt); vehAnimate(u, sdt); return; }
  if (u.fled) return;
  stepVehShots(u, sdt);
  for (let k = 0; k < u.wpn.length; k++) {
    const W = u.wpn[k];
    W.cool -= sdt;
    if (W.reloadT > 0) {
      W.reloadT -= sdt;
      if (W.reloadT <= 0) {
        W.salvo = 0;
        // the rack is full again: the rig puts the rounds back on its rails
        if (u.rig && u.rig.reload) { try { u.rig.reload(W.shot); } catch (e) {} }
      }
    }
  }
  if (u.you) stepYouVehicle(u, sdt);
  else {
    if (simT >= u.thinkAt) thinkVehicle(u);
    if (u.air) { stepAir(u, sdt); vehFight(u, sdt); }
    else {
      const crew = vehCrewN(u);
      // one man drives OR fights: he stops when he has a shot
      const shoot = u.tgt && !u.tgt.dead && u.sees;
      const halt = crew <= 1 && shoot && u._wantShot;
      // a hull in a column takes the convoy's controls through its own drive
      // model (or, far from the lens, the convoy has set it on its route)
      const cc = u.cv && CBZ.convoy ? CBZ.convoy.control(u) : null;
      if (cc) { if (!cc.skip) vehMove(u, sdt, cc); }
      else vehDriveTo(u, sdt, halt);
      vehFight(u, sdt);
    }
  }
  // what the hull runs into is physics, whoever is driving it
  if (!u.air) vehCrush(u, sdt);
  vehAnimate(u, sdt);
}
function thinkVehicle(u) {
  u.lastThink = simT;
  u.thinkAt = simT + 0.3 + lcg() * 0.15;
  // the commander looks all round: perception is asked along the turret
  u.yaw = u.h + u.tur.yaw;
  const t = vehPickTarget(u);
  if (t) { u.tgt = t; u.losBadT = 0; }
  else if (u.tgt && (u.tgt.dead || u.tgt.fled || u.tgt.downed)) u.tgt = null;   // a man down is out of the fight (ai/squad.js)
  u.sees = !!(u.tgt && eyeLos(u, u.tgt) && gunLine(u, u.tgt));
  // a hull in a column: the crew picks its marks, the convoy drives it and
  // decides when its men get out (systems/convoy.js, src/battle/convoyhost.js)
  if (u.cv) return;
  if (!u.air && CBZ.npcwar.machines && CBZ.npcwar.machines.orders(u)) return;      // the ramp is down, or it is on fire (hulls.js)
  const com = objectiveOf(u);
  const S = u.def.stats || {};
  // carried infantry gets out at the vehicle's dismount range
  // (not while the spawn queue is still filling the benches: a truck that
  // unloads at its first think goes on with half its squad in the back)
  if (!u.dismounted && vehPassengers(u) > 0 && !(u.air && u.def.drive === "rotor" && !u.vs.mobility) &&
      (spawnQueue.length === 0 || simT > 5 || u.vs.mobility)) {
    const ref = u.tgt && !u.tgt.dead ? u.tgt.pos : com;
    const d = Math.hypot(ref.x - u.pos.x, ref.z - u.pos.z);
    // TOLD TO DIG IN: out they get, however far off he is. (By the distance alone the men of a Bradley sat in it with the
    // enemy in sight at five hundred metres, and the line they had been told to hold was empty)
    const dig = u.order && u.order.dig && Math.abs(u.speed || 0) < 1;
    /* AND A TRUCK DRIVES THEM UP THROUGH THE DEAD GROUND: on until somebody can see it, or has hit it, or it is close
       enough; there they get out. By the distance alone (520 m) it unloaded where it had been put down, and nobody was
       ever carried anywhere. (A force under orders keeps to them: city/army.js) */
    if (softCarrier(u.def) && !dig && !u.vs.mobility && !u.force && HOST.terrainLos && !holding(u)) {
      if (u._rideD == null || d < u._rideD - 5) { u._rideD = d; u._rideT = simT; }                       // (stuck: they walk)
      if (d < 110 || u.sees || simT - u._hitT < 2 || simT - u._rideT > 6) vehDismount(u);
      else { u.target.set(ref.x, 0, ref.z); u.slot = "march"; u.backUp = false; return; }
    } else if (d < (S.dismountAt || 150) || dig || u.vs.mobility) vehDismount(u);
  }
  if (u.air) return;
  // a drone carrier: a rack truck holds until its cells are empty, a
  // Switchblade carrier stops for each launch (src/battle/drones.js)
  if (u._droneCells && droneCarrierThink(u)) return;
  // where to be: the weapon's standoff from the mark, else at the enemy
  const stand = S.standoff || 200;
  // a tank leads its infantry, it does not leave it behind; a hull with no
  // gun pulls out of the fight (ai/squad.js)
  if (tacticsVehicle(u)) return;
  if (u.vs.mobility) { u.target.set(u.pos.x, 0, u.pos.z); u.slot = "hold"; return; }
  if (holding(u) && u.home) {
    u.target.set(u.home.x, 0, u.home.z); u.slot = "hold";
    return;
  }
  u.backUp = false;
  if (vehKeepOut(u, S)) return;
  if (u.tgt && !u.tgt.dead) {
    const dx = u.tgt.pos.x - u.pos.x, dz = u.tgt.pos.z - u.pos.z, d = Math.hypot(dx, dz) || 1;
    // close threats (beasts, men with fists) get run at or run over; a
    // rocket team at arm's length is backed off from
    let want = stand;
    if (u.tgt.beast || u.tgt.fists) want = Math.min(stand, 18);
    if (u.tgt.launcher && d < 60) want = 90;
    /* NO LINE TO THE MARK: close up to find one, but not for ever. This was
       `want = d * 0.6` every think, which has no floor: behind a dune the
       hull halved the range again and again until it was parked in the
       middle of the enemy's infantry (measured: M1s 35 m from riflemen a
       quarter of a minute into the war). A crew looks for a line from 120 m
       at the nearest. */
    if (!u.sees && !vehIndirect(u)) want = Math.min(want, Math.max(u.tgt.beast || u.tgt.fists ? 0 : 120, d * 0.6));
    if (d > want * 1.15 || d < want * 0.6) {
      const go = d - want;
      u.target.set(u.pos.x + dx / d * go, 0, u.pos.z + dz / d * go);
      u.slot = "push";
    } else if (!u.sees && !vehIndirect(u) && !u.tgt.beast && !u.tgt.fists) {
      /* AT ITS RANGE AND STILL NO LINE: it does not sit behind the dune
         for the rest of the war (with the 120 m floor above, two hulls each
         did, either side of one crest, 300 s and counting: tools/
         npcwar-headless section 8). It works round the mark at the range
         it has, a hull-length at a time, until the ground opens; each hull
         keeps going the way it started. */
      if (!u._flank) u._flank = (men.indexOf(u) & 1) ? 1 : -1;
      const sx = -dz / d * u._flank, sz = dx / d * u._flank;
      u.target.set(u.pos.x + sx * 45 + dx / d * (d - want) * 0.5, 0, u.pos.z + sz * 45 + dz / d * (d - want) * 0.5);
      u.slot = "push";
    } else { u.target.set(u.pos.x, 0, u.pos.z); u.slot = "fire"; }
  } else {
    if (!navStep(u, u.target)) u.target.set(com.x, 0, com.z);
    u.slot = "march";
  }
}
/* ARMOUR DOES NOT DRIVE INTO INFANTRY, AND DOES NOT PARK TRACK TO TRACK.
   A tank's guns reach a kilometre and its sides and rear are what a rocket
   team is waiting for: it fights riflemen from where they cannot reach it,
   and when they get inside that (they came on, or it was sent at a target
   behind them) it BACKS OFF, nose to them, coax still firing. And a platoon
   keeps its interval, because one salvo should not find two hulls: a hull
   with a wingman inside thirty-five metres eases away from him.
   Bare-handed men and animals are not a threat to a hull; it still runs
   those down (thinkVehicle). Returns true when it has set the move. */
const _kn = [];
/* WHAT THE GUN SEES. The commander's eye is half a metre over the barrel, and a sight line is let off 35 cm of
   ground: between the two a crew "saw" a man kneeling behind a crest, stood where it was and put two thousand
   rounds into the sand in front of him. If the barrel has no way to him it has no line: it moves (below).
   A hull too, where the round is flown and not rolled for (gunnery.js): the top of it over the crest, and no
   wreck in between. */
function gunLine(u, t) {
  if (u.air || t.air || t.beast || vehIndirect(u)) return true;
  const hull = t.vehicle; if (hull && (!CBZ.npcwar.machines || HOST.segmentBlocked(u.pos.x, u.pos.y + (u.eyeH || 2) * 0.85, u.pos.z, t.pos.x, t.pos.y + (t.vheight || 2.4) * 0.8, t.pos.z))) return !CBZ.npcwar.machines;
  if (!HOST.terrainLos) return true;
  const ax = u.pos.x, ay = u.pos.y + (u.eyeH || 2) * 0.85, az = u.pos.z, by = t.pos.y + (hull ? (t.vheight || 2.4) * 0.86 : t.headY || 1.6), dx = t.pos.x - ax, dz = t.pos.z - az, d = Math.hypot(dx, dz), n = Math.ceil(d / 2.5);
  for (let i = 1; i < n; i++) { const k = i / n; if (k * d < u.vlen + 1 || d - k * d < (hull ? 3 : 1.5)) continue; if (HOST.groundAt(ax + dx * k, az + dz * k) > ay + (by - ay) * k) return false; }
  return true;
}
function vehKeepOut(u, S) {
  if (u.air || !u.wpn.length || u.def.drive == null) return false;
  if (u.tgt && (u.tgt.beast || u.tgt.fists)) return false;
  // (away from infantry because of what infantry may carry: against men who have no rocket among them it goes in)
  const foe = typeof ARMY !== "undefined" && ARMY ? ARMY[u.team === "red" ? "blue" : "red"] : null, thick = S.armour && S.armour.side >= 8;
  const keep = Math.min(S.keepOut != null ? S.keepOut : (u.def.turret ? 95 : 60), thick && foe && !foe.tubes ? 30 : 1e9);
  if (keep <= 0) return false;
  // the nearest armed enemy on foot: the core's rows, and the page's own men
  let fx = 0, fz = 0, fd = keep, hit = false;
  const row = typeof MASS !== "undefined" && MASS.nearFoe ? MASS.nearFoe(u.team, u.pos.x, u.pos.z, keep) : null;
  if (row) { fx = row.x; fz = row.z; fd = row.d; hit = true; }
  const a = fineNear(u.pos.x, u.pos.z, keep, _kn);
  for (let i = 0; i < a.length; i++) {
    const o = a[i];
    if (o.team === u.team || o.dead || o.fled || o.downed || o.vehicle || o.beast || o.fists || o.puppet || o.routed) continue;
    const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z);
    if (d < fd) { fd = d; fx = o.pos.x; fz = o.pos.z; hit = true; }
  }
  if (hit) {
    const ax = (u.pos.x - fx) / (fd || 1), az = (u.pos.z - fz) / (fd || 1);
    const go = keep * 1.35 - fd;
    u.target.set(u.pos.x + ax * go, 0, u.pos.z + az * go);
    u.backUp = true;
    u.slot = "fallback";
    return true;
  }
  // the interval: only on the move or holding, never while it is laying a shot
  let wx = 0, wz = 0, wd = 35;
  const b = fineNear(u.pos.x, u.pos.z, 35, _kn);
  for (let i = 0; i < b.length; i++) {
    const o = b[i];
    if (o === u || o.team !== u.team || !o.vehicle || o.air || o.dead || o.fled || o.cv) continue;
    const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z);
    if (d < wd) { wd = d; wx = o.pos.x; wz = o.pos.z; }
  }
  if (wd < 35 && wd > 0.01) {
    // the one further along the men list gives way (both doing it would hold the gap shut)
    if (men.indexOf(u) < men.indexOf(b.find(function (o) { return o !== u && o.pos.x === wx && o.pos.z === wz; }) || u)) return false;
    const ax = (u.pos.x - wx) / wd, az = (u.pos.z - wz) / wd;
    u.target.set(u.pos.x + ax * (42 - wd), 0, u.pos.z + az * (42 - wd));
    u.slot = "push";
    return true;
  }
  return false;
}
// armour first for the big gun, people for the machine gun; asked of what
// the crew can see, nearest first, a handful of sight lines per think
const _vc = [], _vh = [];
function vehPickTarget(u) {
  const main = u.wpn.length ? u.wpn[0].w : null;
  const antiArmour = main && (main.kind === "cannon" || main.kind === "missile" || main.vs === "armour");
  // an aircraft looks as far as its longest weapon reaches (a bomber
  // releases kilometres short of the mark, a Hellfire flies 8 km)
  // (a jet looks out to 16 km: a B-52 at 9 km lets go 10 km short)
  const range = Math.min(HOST.sightMax || Infinity, u.air ? (u.def.drive === "rotor" ? Math.min(Math.max(u.reach, 1500), 8000) : 16000)
    : main && main.range ? Math.min(main.range, 1600) : 600);
  _vc.length = 0;
  for (let k = 0; k < men.length; k++) {
    const o = men[k];
    if (o.team === u.team || o.dead || o.fled || o.downed) continue;
    if (o.air && !vehCanHitAir(u)) continue;
    const d = Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z);
    if (d > range) continue;
    let score = d;
    // AN INCOMING DRONE IS THE THREAT OF THE MOMENT: the guns that can reach
    // it turn on it (a drone overhead and close, not one orbiting far off)
    if (o.drone) { if ((u.air && u.def.drive !== "rotor") || !droneSpotted(u, o)) continue; score -= 720; }
    else if (o.vehicle && antiArmour) score -= 600;
    if (o.launcher) score -= 120;
    if (o.air && vehCanHitAir(u)) score -= 400;
    _vc.push(score, o);
  }
  // the host's own people in this war (physics.js pickTarget, the same hook)
  if (HOST.targets) {
    _vh.length = 0;
    HOST.targets(u, range, _vh, null);
    for (let k = 0; k < _vh.length; k += 2) _vc.push(Math.sqrt(_vh[k + 1]), _vh[k]);
  }
  // the infantry core's men (src/battle/mass.js): the nearest of them, as ghosts
  if (MASS.on) {
    _vh.length = 0;
    MASS.nearRows(u.team === "red" ? "blue" : "red", u.pos.x, u.pos.z, range, _vh, 12);
    for (let k = 0; k < _vh.length; k += 2) { const o = _vh[k]; _vc.push(Math.sqrt(_vh[k + 1]) - (o.wid === "lmg" ? 60 : 0), o); }
  }
  if (!_vc.length) return null;
  let tries = 0, best = null;
  while (tries < 6) {
    let bi = -1, bs = Infinity;
    for (let k = 0; k < _vc.length; k += 2) if (_vc[k + 1] && _vc[k] < bs) { bs = _vc[k]; bi = k; }
    if (bi < 0) break;
    const o = _vc[bi + 1]; _vc[bi + 1] = null; tries++;
    if (!best) best = o;
    if (eyeLos(u, o)) return o;
  }
  return u.tgt && !u.tgt.dead ? u.tgt : best;
}
function vehCanHitAir(u) {
  for (let k = 0; k < u.wpn.length; k++) {
    const w = u.wpn[k].w;
    if (w.vs === "air" || w.kind === "mg" || w.kind === "autocannon" || (u.air && w.kind === "missile")) return true;
  }
  return false;
}
/* can THIS body engage an aircraft at all? Animals and fists cannot; a
   rifle can reach a helicopter low over the field, not a jet. */
function vehicleCanTarget(m, o) {
  if (!o.air) return true;
  if (m.vehicle) return vehCanHitAir(m);
  if (m.beast || m.fists) return false;
  if (m.launcher && o.drone) return false;           // nobody fires an RPG at a drone
  if (o.drone && !droneSpotted(m, o)) return false;  // seen or heard first (src/battle/drones.js)
  return (o.pos.y - HOST.groundAt(o.pos.x, o.pos.z)) < 140;
}

/* ------------------------------------------------------------- driving */
function vehDriveTo(u, sdt, halt) {
  const D = CBZ.vehicleDrive, def = u.def;
  // (round what stands between: mass.js hullWay)
  const go = !halt && !u.backUp && !u.cv && MASS.on && MASS.hullWay ? MASS.hullWay(u) || u.target : u.target;
  const dx = go.x - u.pos.x, dz = go.z - u.pos.z, d = Math.hypot(dx, dz);
  let thr = 0, st = 0;
  if (!halt && d > 2.5 && u.backUp && Math.abs(D.wrap(Math.atan2(dx, dz) - u.h)) > 1.2) {
    // IN REVERSE, the front plate staying on what it is backing away from
    const err = D.wrap(Math.atan2(-dx, -dz) - u.h);
    // (tracks pivot the same way whichever way they run; steered wheels swing the tail in reverse)
    st = D.clamp((def.drive === "tracked" ? -err : err) * 1.8, -1, 1);
    thr = -D.clamp(d / 20, 0.2, 1) * (Math.abs(err) > 1.1 ? 0.3 : 1);
  } else if (!halt && d > 2.5) {
    const want = Math.atan2(dx, dz);
    const err = D.wrap(want - u.h);
    st = D.clamp(-err * 1.8, -1, 1);
    if (def.drive === "tracked") thr = Math.abs(err) > 1.1 ? 0 : D.clamp(d / 20, 0.15, 1) * (1 - Math.abs(err) * 0.5);
    else thr = D.clamp(d / 25, 0.2, 1) * (Math.abs(err) > 1.4 ? 0.35 : 1);
  }
  vehMove(u, sdt, { throttle: thr, steer: st, brake: halt ? 1 : 0 });
}
const _vEnd = { x: 0, y: 0, z: 0 };
/* THE DRIVER BRAKES FOR HIS OWN MEN (a force in the city): they get out in front
   of him and run in front of him, and he drove over them. Looked at eight times
   a second, as far ahead as he needs to stop. */
const _vMates = [];
// (his own men may be rows in the infantry's book, city/armyrealm.js F.rows: no body on the grid, a man all the same)
function rowAhead(u, dx, dz, from, to, wide) {
  const R = u.force && u.force.rows, C = STORE && STORE.cols; if (!R || !C || !R.length) return false; const d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d;
  for (let i = 0; i < R.length; i++) { const r = R[i]; if (C.life[r] !== 1 && C.life[r] !== 2) continue; const m = STORE.ref[r]; if (m && (m.vehicle || m.inVeh)) continue; const x = C.x[r] - u.pos.x, z = C.z[r] - u.pos.z, a = x * fx + z * fz; if (a > from && a < to && Math.abs(x * fz - z * fx) < wide + a * 0.012) return true; }
  return false;
}
function mateAhead(u, thr) {
  if (u._aheadT != null && simT < u._aheadT && u._aheadT - simT < 0.2) return u._ahead;
  u._aheadT = simT + 0.12; u._ahead = false;
  const v = Math.abs(u.ds.v), sgn = v > 0.3 ? (u.ds.v > 0 ? 1 : -1) : thr < 0 ? -1 : 1, reach = u.vlen + 1.6 + v * 0.35 + v * v / 11;
  const fx = Math.sin(u.h) * sgn, fz = Math.cos(u.h) * sgn, a = fineNear(u.pos.x + fx * reach * 0.5, u.pos.z + fz * reach * 0.5, reach * 0.5 + 1.5, _vMates);
  for (let i = 0; i < a.length && !u._ahead; i++) {
    const o = a[i]; if (o === u || o.team !== u.team || o.vehicle || o.dead || o.fled || o.inVeh) continue;
    const x = o.pos.x - u.pos.x, z = o.pos.z - u.pos.z, along = x * fx + z * fz;
    if (along > u.vlen * 0.5 && along < reach && Math.abs(x * fz - z * fx) < u.vwid + 0.55) u._ahead = true;
  }
  if (!u._ahead) u._ahead = rowAhead(u, fx, fz, u.vlen * 0.5, reach, u.vwid + 0.55);
  return u._ahead;
}
/* WHAT TWENTY TONNES GO OVER: the kilograms it takes, by the kind of thing (arenas/dress.js). A
   Bradley stood for a whole battle in front of a field wall of loose stones. Not a hedge on
   its bank, not a tree: those it drives round (mass.js hullWay), and a wreck it goes round or
   pushes out of its way (wrecks.js). */
const VEH_OVER = { drywall: 11000, sandbags: 9000, bale: 3000, log: 15000, jersey: 24000 };
function vehBreak(u) {
  if (u.air || (u._breakT || 0) > simT || typeof CBZ.battleCover === "undefined" || !CBZ.battleCover.destroy) return false;
  u._breakT = simT + 0.15;
  const kg = bodyKg(u), s = u.ds.v < 0 ? -1 : 1, r = u.vlen + 0.8, x = u.pos.x + Math.sin(u.h) * r * 0.6 * s, z = u.pos.z + Math.cos(u.h) * r * 0.6 * s;
  const L = HOST.queryColliders(x, z, u.rad + 1.6, _brk); let n = 0;
  for (let i = 0; i < L.length; i++) {
    const c = L[i], rec = c && c.cover; if (!rec || !rec.alive || !(kg >= VEH_OVER[rec.kind])) continue;
    if (!HOST.colliderContains(c, x, z, u.rad + 0.9)) continue;
    rec.rubbleH = 0; CBZ.battleCover.destroy(rec); n++;
  }
  return n > 0;
}
const _brk = [];
function vehMove(u, sdt, ctrl) {
  const D = CBZ.vehicleDrive, def = u.def, S = def.stats || {};
  const spec = { speed: S.speed, reverse: S.reverse, accel: S.accel, turn: S.turn, width: S.width,
    wheelbase: S.wheelbase, maxSteer: S.maxSteer, grip: S.grip, mobilityKill: u.vs.mobility };
  if (vehCrewN(u) === 0) { ctrl.throttle = 0; ctrl.steer = 0; }
  const wx = CBZ.npcwar.sky && CBZ.npcwar.sky.going && CBZ.npcwar.sky.going(u, ctrl, sdt);      // mud, snow, a dust storm (conditions.js)
  if (wx) { spec.speed *= wx.v; spec.reverse = (spec.reverse || spec.speed * 0.4) * wx.v; spec.accel = (spec.accel || 3) * wx.a; if (def.drive !== "tracked") spec.grip = (spec.grip || 0.8) * wx.g; }
  if (u.force && !u.air && (ctrl.throttle || Math.abs(u.ds.v) > 0.3) && mateAhead(u, ctrl.throttle)) { ctrl.throttle = 0; ctrl.brake = 1; }
  if (def.drive === "tracked") D.tracked(u.ds, spec, ctrl, sdt); else D.wheeled(u.ds, spec, ctrl, sdt);
  u.h = D.wrap(u.h + u.ds.w * sdt);
  const ox = u.pos.x, oz = u.pos.z, MW = CBZ.npcwar.machines, wk = MW && MW.open ? MW.open(u, ctrl.throttle) : null;      // (its nose on a wreck it can shift: wrecks.js)
  u.pos.x += Math.sin(u.h) * u.ds.v * sdt;
  u.pos.z += Math.cos(u.h) * u.ds.v * sdt;
  if (wk) MW.push(u, wk, sdt);
  HOST.resolveCircle(u.pos, u.rad, u.pos.y, 2.4);
  // THE WHOLE HULL IS SOLID, not a circle the width of it at its middle: the
  // nose and the tail (circles of the half-width at each end) meet a wall
  // too. One circle let a 6 m truck put its front 1.8 m into a building.
  const end = u.vlen - u.rad;
  let hitEnd = false;
  if (!u.air && end > 0.4) {
    const fx = Math.sin(u.h) * end, fz = Math.cos(u.h) * end;
    for (let k = -1; k <= 1; k += 2) {
      const e = _vEnd; e.x = u.pos.x + fx * k; e.y = u.pos.y; e.z = u.pos.z + fz * k;
      const ex = e.x, ez = e.z;
      HOST.resolveCircle(e, u.rad, u.pos.y, 2.4);
      const px = e.x - ex, pz = e.z - ez;
      if (px * px + pz * pz > 1e-6) {
        u.pos.x += px; u.pos.z += pz;
        // the end that leads into the wall stops the hull
        if ((k > 0) === (u.ds.v > 0) && (px * fx * k + pz * fz * k) / end < -0.02) hitEnd = true;
      }
    }
    if (hitEnd) HOST.resolveCircle(u.pos, u.rad, u.pos.y, 2.4);
  }
  const got = Math.hypot(u.pos.x - ox, u.pos.z - oz);
  // a dry-stone wall, a row of sandbags: it goes over it, and loses half its way doing it
  if ((hitEnd || (Math.abs(ctrl.throttle || 0) > 0.1 && got < Math.abs(u.ds.v) * sdt * 0.5)) && vehBreak(u)) { u.ds.v *= 0.55; hitEnd = false; }
  // a wall that eats the move stops it: a hull does not grind on into a building
  // a tank at speed goes through a house (city/collapse.js ram)
  else if (hitEnd && Math.abs(u.ds.v) > 3.5 && CBZ.structure && CBZ.structure.ram && bodyKg(u) > 14000) {
    const k = u.ds.v < 0 ? -1 : 1, sx = Math.sin(u.h) * k, sz = Math.cos(u.h) * k;
    u.ds.v *= Math.max(0, CBZ.structure.ram(u.pos.x + sx * u.vlen, u.pos.y, u.pos.z + sz * u.vlen, sx, sz, { mass: bodyKg(u), v: u.ds.v, w: u.vwid * 2, h: 2.4 }));
  }
  else if (hitEnd || (Math.abs(u.ds.v) > 1 && got < Math.abs(u.ds.v) * sdt * 0.3)) u.ds.v = 0;
  u.speed = Math.abs(u.ds.v);
  D.pose(u.ds, HOST.groundAt, u.pos.x, u.pos.z, u.h, u.vlen * 2, u.vwid * 2, sdt);
  u.pos.y = u.ds.y;
  if (u._sink) { u.pos.y -= u._sink; if (!u._bog) u._sink = Math.max(0, u._sink - sdt * 0.12); }      // (down to the axles)
  u.group.rotation.set(-u.ds.pitch, u.h, -u.ds.roll);
  u.yaw = u.h + u.tur.yaw;
  u.heading = u.h;
}
/* A HULL AT SPEED MEETS WHAT IS IN ITS WAY, AND THAT IS A COLLISION.

   This was `speed x 9 x min(4, mass / 15000)` off any body in front of the
   nose, the same number for a man and an elephant, and the hull never knew
   it had hit anything. Now it is momentum (src/battle/physics.js):

     the face: the closing speed along the travel is an impact,
               J = (1 + e) v M m / (M + m). The body takes J / m along the
               nose (a man in front of a 60 t tank at 10 m/s leaves at 12 m/s
               and is thrown; a bull elephant in front of a 2.5 t Humvee at
               15 m/s takes 5 m/s and a wound), the HULL takes J / M off its
               own speed (the tank does not notice; the Humvee stops dead).
               The injury is the velocity change (impactDmg).
     under:    a body the hull outweighs 12 to 1 that is down (knocked over,
               or the face just put it there) is not pushed out of the
               footprint (pushVehicle stands down) and the running gear goes
               over it: tracks carry the whole weight on a man, wheels part.
     the dead: a man the strike kills is handed to city/carstrike.js through
               CBZ.ragdollStrike, so the hull's real profile drives his body
               (the bumper, the wrap, the throw, the wheels over him). */
const _vn = [];
function vehCrush(u, sdt) {
  if (u.air || u.speed < 1.2) return;
  const v = u.ds.v, sgn = v >= 0 ? 1 : -1;
  const a = fineNear(u.pos.x, u.pos.z, u.vlen + 2.5, _vn);
  const fx = Math.sin(u.h), fz = Math.cos(u.h);
  const kv = u._mass || 10000;
  for (let k = 0; k < a.length; k++) {
    const o = a[k];
    if (o === u || o.dead || o.vehicle || o.air || o.fled || o._tossed || o._apeHeld) continue;
    const rx = o.pos.x - u.pos.x, rz = o.pos.z - u.pos.z;
    const along = (rx * fx + rz * fz) * sgn, across = rx * fz - rz * fx;
    const r = o.rad || 0.45;
    if (Math.abs(across) > u.vwid + r * 0.6 || along > u.vlen + r + 0.15 || along < -u.vlen) continue;
    if ((o._crushT || 0) > simT) continue;
    const kb = bodyKg(o);
    if (along > u.vlen * 0.55) {
      const vrel = Math.abs(u.ds.v) - ((o._vx || 0) * fx + (o._vz || 0) * fz) * sgn;
      if (vrel < 1.2) continue;
      o._crushT = simT + 0.5;
      const J = (1 + RESTITUTION) * vrel * kv * kb / (kv + kb);
      const dvb = J / kb;
      u.ds.v -= sgn * Math.min(Math.abs(u.ds.v), J / kv);
      u.speed = Math.abs(u.ds.v);
      // along the nose, and a little to the side he was already on
      const sx = across >= 0 ? 0.22 : -0.22;
      const dvx = (fx * sgn + fz * sx) * dvb, dvz = (fz * sgn - fx * sx) * dvb;
      PHYS.audit.impacts++;
      if (dvb > PHYS.audit.maxDv) PHYS.audit.maxDv = dvb;
      hurtMan(o, impactDmg(o, dvb), { by: u, cause: "crush", J: J, dvx: dvx, dvz: dvz, fromX: u.pos.x, fromZ: u.pos.z });
      if (!o.dead) addKnock(o, dvx, dvz, u, { vy: kb < 450 && dvb > 5 ? dvb * 0.3 : 0 });
      else if (o.ragdoll && CBZ.ragdollStrike && CBZ.carStrike) {
        try { CBZ.ragdollStrike(o, hullForStrike(u), { x: o.pos.x, y: o.pos.y + 0.9, z: o.pos.z }); } catch (e) {}
      }
    } else if (kb * 12 < kv && knockedDown(o)) {
      // under the running gear
      o._crushT = simT + 0.5;
      PHYS.audit.crushes++;
      const hp = (o.maxHp > 0 && o.maxHp < 1e8) ? o.maxHp : 100;
      const tracked = u.def && u.def.drive === "tracked";
      const share = tracked ? 1.2 : Math.min(1, 0.25 + kv / 20000);
      hurtMan(o, hp * share, { by: u, cause: "crush", fromX: u.pos.x, fromZ: u.pos.z });
    }
  }
}

/* IS ONE OF OUR OWN HULLS ON THE GUN LINE? dangerClose keeps high explosive
   off our men, and deliberately skips vehicles (a frag ring does nothing to
   a tank). But a round in flight is swept against every body on its path
   (fire.js rocketBody), so a tank laying on a man the far side of its wingman
   put a 120 mm HEAT round through the wingman's side armour: measured, 3 M1
   v 60 brawlers, one Abrams lost to its own platoon (tools/npcwar-headless
   section 8). A real crew does not fire with a friendly in the sight picture:
   the gun holds, and the hull keeps moving until the lane opens. The line is
   walked on the body grid out to the mark (400 m at most), each friendly hull
   tested as its own box plus a metre and a half. */
const _hl = [];
function hullInLane(u, t) {
  if (typeof TAC !== "undefined" && TAC && TAC.on === false) return false;
  const dx = t.pos.x - u.pos.x, dz = t.pos.z - u.pos.z, d = Math.hypot(dx, dz);
  if (d < 4) return false;
  const nx = dx / d, nz = dz / d, reach = Math.min(d, 400);
  for (let s = 0; s <= reach; s += 9) {
    const a = fineNear(u.pos.x + nx * s, u.pos.z + nz * s, 12, _hl);
    for (let i = 0; i < a.length; i++) {
      const o = a[i];
      if (o === u || o === t || !o.vehicle || o.air || o.dead || o.fled || o.team !== u.team) continue;
      const ox = o.pos.x - u.pos.x, oz = o.pos.z - u.pos.z;
      const along = ox * nx + oz * nz;
      const rad = Math.hypot(o.vlen || 3, o.vwid || 1.5);
      if (along < 1 || along > d + rad) continue;
      if (Math.abs(ox * nz - oz * nx) < rad * 0.75 + 1.5) return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------- the guns */
function vehFight(u, sdt) {
  u._wantShot = false;
  u._wantNose = false;
  const t = u.tgt;
  if (!t || t.dead || t.fled || over) return;
  if (vehCrewN(u) === 0 || u.vs.firepower) return;
  const D = CBZ.vehicleDrive, def = u.def;
  const dx = t.pos.x - u.pos.x, dz = t.pos.z - u.pos.z, dist = Math.hypot(dx, dz);
  const dy = (t.pos.y + (t.aimY || 1)) - (u.pos.y + u.eyeH * 0.85);
  // lay the turret (or the chin gun) on the mark
  const rel = D.wrap(Math.atan2(dx, dz) - u.h);      // the mark's bearing off the nose
  const tr = def.turret;
  if (tr) {
    const el = Math.atan2(dy, dist);
    if (u.rig && u.rig.aimTurret) {
      u.rig.aimTurret(rel, el, u.blind ? sdt * 0.4 : sdt);
      if (u.rig.turret) u.tur.yaw = u.rig.turret.rotation.y;
      u.tur.elev = el;
    } else {
      u.tur.yaw = D.lay(u.tur.yaw, rel, tr.rate || 1, sdt);
      u.tur.elev = D.layClamp(u.tur.elev, el, tr.elevMin || -0.2, tr.elevMax || 0.6, tr.elevRate || 0.6, sdt);
      const tn = u.group.getObjectByName && u.group.getObjectByName("turret");
      if (tn) tn.rotation.y = u.tur.yaw;
      const gn = u.group.getObjectByName && u.group.getObjectByName("gun");
      if (gn) gn.rotation.x = -u.tur.elev;
    }
  } else u.tur.yaw = u.air ? 0 : rel;               // fixed guns point where the hull does
  // a slewing mount the model drew (userData.chinGun: two aim nodes) is laid
  // by the shared helper; the rig follows those nodes at its own rate
  if (u.group.userData.chinGun && CBZ.milAirAim) { try { CBZ.milAirAim(u.group, t.pos.x, t.pos.y + (t.aimY || 1), t.pos.z, sdt); } catch (e) {} }
  if (def.launcher && u.rig && u.rig.aimLauncher) { try { u.rig.aimLauncher(rel, def.launcher.elevMax, sdt); } catch (e) {} }
  const turErr = tr ? Math.abs(D.wrap(rel - u.tur.yaw)) : 0;
  u.sees = u.sees && simT - u.lastThink < 0.5 ? u.sees : eyeLos(u, t);
  if (!u.sees && !vehIndirect(u)) return;
  // A DRONE HAS TO BE FOUND IN THE SIGHT FIRST: a small fast thing the crew
  // has just heard takes 1-3 s to pick up and get the mount onto
  if (t.drone) {
    if (u._acqOn !== t) { u._acqOn = t; u._acqT = simT + 1.2 + lcg() * 1.8; }
    if (simT < u._acqT) return;
  }
  const jet = u.air && def.drive !== "rotor";
  for (let k = 0; k < u.wpn.length; k++) {
    const W = u.wpn[k], w = W.w;
    if (W.off || W.ammo <= 0 || W.cool > 0 || W.reloadT > 0) continue;
    // a bomb's reach is its fall (vehBombRun), not a range number. A gun's
    // reach is SLANT range: a tank's .50 does not reach a Reaper 4.5 km up
    if (w.kind !== "bombs" && (Math.hypot(dist, dy) > (w.range || 600) || dist < (w.minRange || 0))) continue;
    if (!vehWeaponFits(u, w, t)) continue;
    // AN AIRCRAFT OVERHEAD IS ABOVE A COAX'S ELEVATION: the coaxial gun lays
    // with the main gun (def.turret.elevMax), a pintle, ring or remote mount
    // goes to ~60 deg (w.elevMax overrides either)
    if (t.air && !u.air) {
      const em = w.elevMax != null ? w.elevMax : /coax/.test(w.id || "") ? ((def.turret && def.turret.elevMax) || 0.35) : 1.1;
      if (Math.atan2(dy, Math.max(1, dist)) > em) continue;
    }
    const manned = vehSeatManned(u, w);
    if (!manned) continue;                                   // nobody at this gun
    if (manned === "halt") { u._wantShot = true; continue; } // the driver stops and climbs over
    if (u.rig && u.rig.canFire) { let ok = true; try { ok = u.rig.canFire(W.shot) !== false; } catch (e) {} if (!ok) continue; }
    if (w.kind === "bombs") { vehBombRun(u, W, t); continue; }
    // the big gun waits for the kill it was made for when the mark is soft
    // and a machine gun is in range; the machine gun leaves armour alone
    if (w.kind === "mg" && t.vehicle && (t.def.stats.armour.front || 0) > (w.pen || 9) * 2) continue;
    if (w.kind === "cannon" && !t.vehicle && dist < 500 && vehHasMG(u, dist) && lcg() < 0.6) { W.cool = 1; continue; }
    // DANGER CLOSE: high explosive is not put down on top of our own men (ai/squad.js)
    if (w.kind !== "mg" && !(w.kind === "cannon" && t.vehicle) && dangerClose(u.team, t.pos.x, t.pos.z, ((w.he && w.he.blast) || 6) * 0.9)) { W.cool = 0.6; continue; }
    // THE LANE: a direct-fire round is not sent through one of our own hulls
    if (w.kind !== "mg" && !w.indirect && !u.air && !t.air && hullInLane(u, t)) { W.cool = 0.5; u._laneHeld = simT; continue; }
    // and in a city, where the men go forward in FRONT of their vehicles, the gunner on the roof does not fire
    // through them either: every line ends at the same one man (of ten who came, he had shot six)
    if (w.kind === "mg" && u.force && !u.air && !t.air && (mateInLane(u, t, 1.6) || rowAhead(u, t.pos.x - u.pos.x, t.pos.z - u.pos.z, 0, Math.min(dist - 0.6, 120), 2.2))) { W.cool = 0.25; continue; }
    // a gun with its own sector off the hull (a door gun: yawLo..yawHi from
    // the nose) never fires out of it, whatever its mount
    if (w.yawLo != null && w.yawHi != null && (rel < w.yawLo || rel > w.yawHi)) continue;
    // ---- is THIS weapon on the line? (its mount, not the vehicle's) ----
    if (!w.indirect) {
      const m = W.mount;
      if (m === "turret" && tr) {
        if (turErr > (w.tol || 0.05)) { u._wantShot = true; continue; }
      } else if (m === "slew") {
        if (Math.abs(rel) > W.arc) { u._wantNose = true; continue; }
        if (u.rig && u.rig.aimError) {
          let e = 0; try { e = +u.rig.aimError(W.shot) || 0; } catch (er) { e = 0; }
          if (e > (w.tol || 0.06)) { u._wantShot = true; continue; }
        }
      } else if (m === "fixed") {
        if (Math.abs(rel) > W.arc) { u._wantNose = true; continue; }
        // a jet's gun and rockets point where the flight path does: in the
        // dive, not just on the bearing
        if (jet && (w.kind !== "missile" && w.kind !== "sam")) {
          const el = Math.atan2(dy, Math.max(1, dist));
          if (Math.abs(el - u.ds.gamma) > W.arc + 0.05) { u._wantNose = true; continue; }
        }
      }
    }
    u._wantShot = true;
    if (vehCrewN(u) <= 1 && u.speed > 1.2 && !u.air) continue;          // one man: stop, then shoot
    vehFire(u, W, t, dist);
    break;
  }
}
// what a weapon may be pointed at at all (the same rules the AI and the flight planner ask)
function vehWeaponFits(u, w, t) {
  if (w.vs === "air" && !t.air) return false;
  if (w.vs === "armour" && !t.vehicle) return false;
  if (w.vs === "soft" && t.vehicle && ((t.def.stats.armour || {}).side || 0) > 30) return false;
  if (t.air && !(w.vs === "air" || w.kind === "mg" || w.kind === "autocannon" || (u.air && w.kind === "missile"))) return false;
  /* A SAM IS NOT SPENT ON A DRONE ITS RADAR BARELY SEES: an interceptor
     against a target under its floor (stats.rcs, m2; w.minRcs, default 0.05)
     is a million-dollar missile on a twenty-thousand-dollar quad. The guns
     take those. */
  if (w.kind === "sam" && t.def && t.def.stats && t.def.stats.rcs != null && t.def.stats.rcs < (w.minRcs != null ? w.minRcs : 0.05)) return false;
  // ...nor an anti-tank missile (a TOW, a Hellfire) on a quad or a Switchblade
  if (w.kind === "missile" && t.drone && t.def.stats.rcs != null && t.def.stats.rcs < 0.05) return false;
  return true;
}
/* WHO WORKS THIS GUN. A weapon fires only when its `seat` is crewed (a man
   in it, or the implicit crew of a hull nobody was assigned to). A seat-less
   weapon needs any crew; a remote airframe is always manned. One exception,
   the old "one man drives OR fights" rule: a crewman whose own seat works no
   weapon (the driver) can slide over to the MAIN gun's seat (weapon 0's)
   while the hull is stopped. He never reaches the loader's or the
   commander's machine gun. */
function vehSeatManned(u, w) {
  if (u.you) return true;                            // you are the crew
  const S = u.def.stats || {};
  if (S.remote) return true;
  const seat = w.seat;
  if (!seat) return vehCrewN(u) > 0;
  if (vehHasSeat(u, seat)) return true;
  const main = u.wpn.length ? u.wpn[0].w.seat : null;
  if (seat !== main) return false;
  for (let k = 0; k < u.seats.length; k++) {
    const s = u.seats[k];
    if (!s.crew || !(s.man || s.implicit)) continue;
    let armed = false;
    for (let j = 0; j < u.wpn.length; j++) if (u.wpn[j].w.seat === s.seat) { armed = true; break; }
    if (!armed) return u.speed > 1.2 ? "halt" : true;
  }
  return false;
}
function vehIndirect(u) { for (let k = 0; k < u.wpn.length; k++) if (u.wpn[k].w.indirect) return true; return false; }
function vehHasMG(u, dist) {
  for (let k = 1; k < u.wpn.length; k++) { const w = u.wpn[k].w; if (w.kind === "mg" && dist <= (w.range || 600) && u.wpn[k].ammo > 0) return true; }
  return false;
}
function vehFire(u, W, t, dist) {
  const w = W.w;
  if (w.kind !== "mg") {                       // fireShot keeps the machine gun's ledger itself
    stats[u.team].shots++; u.shotsF++; u.lastShotT = QUAL.lastShotT = simT;
    shotsRing.push({ x: u.pos.x, z: u.pos.z, t: simT, m: u });
    if (shotsRing.length > 90) shotsRing.shift();
  }
  // the cadence: rounds per second, bursts with a pause, salvos with a reload
  let cd = 1 / Math.max(0.01, w.rof || 1);
  if (w.needs && !vehHasSeat(u, w.needs)) cd *= 1.6;          // no loader: the gunner loads
  if (vehCrewN(u) <= 1) cd *= 1.4;
  W.ammo--;
  if (w.burst) { W.burst++; if (W.burst >= w.burst) { W.burst = 0; cd += w.pause || 1; } }
  if (w.salvo) { W.salvo++; if (W.salvo >= w.salvo) { W.salvo = 0; W.reloadT = w.reload || 30; } }
  W.cool = cd * (0.9 + lcg() * 0.2);
  // THE ROUND IN HAND: every rig hook this round reaches (muzzleWorld, fire,
  // or the legacy fired/spend) is told which weapon it is and which round
  const shot = vehShotOf(u, W, t);
  const k = w.kind;
  if (k === "mg") vehFireMG(u, w, t, dist);
  else if (k === "missile" || k === "sam") vehLaunch(u, w, t);
  else if ((k === "cannon" || k === "autocannon") && t.vehicle) vehFireKE(u, w, t, dist);
  else vehFireHE(u, w, t, dist);
  u.actx.firing = shot;
  u._firing = null;
}
function vehShotOf(u, W, t) {
  const s = W.shot;
  s.n = W.n++; s.target = t || null;
  u._firing = s;
  return s;
}
/* where the round leaves: the rig answers for the weapon in hand (`shot`,
   or the one vehFire is firing), else the model's "muzzle" node, else the
   front of the turret line */
function vehicleMuzzle(u, out, shot) {
  shot = shot || u._firing || null;
  if (u.rig && u.rig.muzzleWorld) { try { const p = u.rig.muzzleWorld(out, shot); if (p) return p; } catch (e) {} }
  const mz = u.group.getObjectByName && u.group.getObjectByName("muzzle");
  if (mz && mz.getWorldPosition) { u.group.updateMatrixWorld(true); return mz.getWorldPosition(out); }
  const yaw = u.h + u.tur.yaw;
  return out.set(u.pos.x + Math.sin(yaw) * u.vlen * 0.8, u.pos.y + u.eyeH * 0.85, u.pos.z + Math.cos(yaw) * u.vlen * 0.8);
}
/* THE RIG'S PART IN A SHOT: recoil, flash, the store leaving its rail.
   A rig with fire(shot, from) owns all of it, for every weapon. A rig with
   only the older hooks (the M1's) gets fired(scale, shot) for its guns and spend(i, shot)
   for a launch, i = the tube (its own `loaded` count when it keeps one, else
   the weapon's round number). Nobody: a muzzle flash. A machine gun's
   muzzle is drawn by fireShot's tracer. */
function vehFx(u, from) {
  const shot = u._firing, R = u.rig;
  if (!shot) return;
  if (R && typeof R.fire === "function") { try { R.fire(shot, from); } catch (e) {} return; }
  const k = shot.kind;
  if (k === "mg") return;
  if (k === "rockets" || k === "missile" || k === "sam") {
    if (R && R.spend && !(typeof R.loaded === "number" && R.loaded <= 0)) {
      try { R.spend(typeof R.loaded === "number" ? R.loaded - 1 : shot.n, shot); } catch (e) {}
      return;
    }
  } else if (R && R.fired && (k === "cannon" || k === "autocannon")) {
    try { R.fired(k === "cannon" ? 1 : 0.3, shot); } catch (e) {}
    return;
  }
  if (CBZ.muzzleFlash) { try { CBZ.muzzleFlash(from, { scale: k === "cannon" ? 4 : k === "autocannon" ? 1.4 : 2 }); } catch (e) {} }
}
function vehFireMG(u, w, t, dist) {
  // the page's own round: fireShot flies it, lands it and keeps the ledger.
  // _gunId names the mount, so the round is ITS cartridge (weapons/ballistics.js:
  // a coax is 7.62 NATO, the commander's gun .50 BMG, with their own belts of
  // tracer) and a mount's steadiness, not a rifleman's
  const keepWid = u.wid;
  u.wid = w.wid || "lmg"; u.mag = 999;
  vehFx(u, null);                                   // the rig's part (a rig with fire(shot) flashes its own mount)
  u._gunId = w.id;
  try { fireShot(u, t, { mode: "aimed" }); } catch (e) { console.warn("[war] mount fire", e); }
  u._gunId = null; u.wid = keepWid;
}
// a kinetic round at armour: it either hits or it does not, now
function vehFireKE(u, w, t, dist) {
  const from = vehicleMuzzle(u, _muz);
  vehFx(u, from);
  if (CBZ.npcwar.machines && CBZ.npcwar.machines.ke(u, w, t, dist, from)) return;      // NPC War flies it (gunnery.js); the city still rolls for it
  let p = Math.max(0.25, Math.min(0.95, 0.96 - dist / 3200));
  if (u.speed > 1.5) p *= u.def.drive === "tracked" ? 0.85 : 0.6;
  if (w.kind === "autocannon") p *= 0.75;
  // a drone is a box a metre or less across, crossing at 30-50 m/s: an
  // unguided round on it is a long shot
  if (t.drone) p *= Math.min(1, (t.vlen || 0.3) * 0.5) * 10 / (10 + (t.speed || 0));
  const hit = lcg() < p;
  _v.set(t.pos.x, t.pos.y + (t.aimY || 1), t.pos.z);
  if (!hit) { _v.x += (lcg() - 0.5) * 6; _v.z += (lcg() - 0.5) * 6; _v.y += (lcg() - 0.3) * 2; }
  gunShot(u, w, from, _v, t);
  const dCam = Math.sqrt(camDist2(u.pos));
  if (dCam < 600) { try { CBZ.sfx(w.kind === "cannon" ? "explosion" : "shoot_shotgun", { dist: dCam, ghost: true, volume: 0.9, pitch: w.kind === "cannon" ? 0.55 : 1.2 }); } catch (e) {} }
  if (!hit) { missImpact(from, _v, camDist2(_v), w.kind === "cannon"); return; }
  stats[u.team].hits++; u.hitsF++;
  hurtMan(t, w.beh || 400, { by: u, origin: from, at: _v, shotKind: "Shell", threat: { pen: w.pen || 300, beh: w.beh || 400, he: false, cls: w.keCls || (w.kind === "cannon" ? "apfsds" : "ap") } });
}
/* A GUN'S SHOT, SEEN (systems/gunfx.js flies it). The round is its
   munition row's: its calibre and its velocity, and a tank or IFV round
   burns a tracer in its base (APFSDS-T, HEAT-T, APDS-T), so it reads as a
   hot streak crossing the field at a kilometre and a half a second. A
   sabot round throws its petals a few metres out of the muzzle; a tank
   gun's blast lifts the ground's dust round the hull. The flash itself is
   the rig's (vehFx). */
function gunShot(u, w, from, to, t, flown) {
  const MT = CBZ.munitionTable, row = MT && w && w.mun ? MT.get(w.mun) : null;
  const cannon = w && w.kind === "cannon";
  const cal = row && row.cal > 0 ? row.cal : cannon ? 120 : 25;
  const v = row && row.v > 0 ? row.v : (w && w.speed) || 1400;
  if (CBZ.tracer && !flown) {
    // a machine gun's belt is one tracer in five, and its mount has no rig flash
    const mg = w && w.kind === "mg";
    try { CBZ.tracer(from, to, { shooter: u, targetActor: t, muzzle: mg, muzzleScale: 1.6, brass: false, mm: mg ? undefined : cal, v: mg ? undefined : v,
      weapon: mg ? (w.wid || "m240_coax") : undefined, belt: mg ? 5 : undefined, tracer: mg ? undefined : true, color: mg ? undefined : 0xff8a3c }); } catch (e) {}
  }
  const cd2 = camDist2(from);
  if (cd2 > 450 * 450) return;
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / d, uy = dy / d, uz = dz / d;
  // the sabot: a sub-calibre dart leaves its petals a few metres downrange
  if (row && row.cls === "ke" && row.sub > 0 && row.sub < row.mass && CBZ.debris && CBZ.debris.chips && cd2 < 260 * 260) {
    try {
      CBZ.debris.chips(from.x + ux * 3, from.y + uy * 3, from.z + uz * 3, { kind: "metal", color: 0x8b8f93,
        count: 3, size: Math.min(0.3, cal / 1000 * 1.7), dir: { x: ux, y: uy + 0.35, z: uz }, power: cannon ? 2.6 : 1.4,
        spread: 1.1, dust: false });
    } catch (e) {}
  }
  // the blast on the ground: a ring of dust thrown out from under the muzzle
  const MU = CBZ.munitions;
  if (cannon && MU && MU.smoke) {
    const gy = HOST.groundAt(from.x, from.z);
    const h = from.y - gy;
    if (h < 5) {
      const dc = typeof groundColor === "function" ? groundColor(groundMatAt()) : 0xb8a888;
      const cr = ((dc >> 16) & 255) / 255, cg = ((dc >> 8) & 255) / 255, cb = (dc & 255) / 255;
      const k = 1 - h / 5;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283 + lcg() * 0.4, fwd = 0.6 + 0.4 * Math.max(0, Math.cos(a - Math.atan2(ux, uz)));
        const sp = (6 + lcg() * 8) * fwd * k;
        const sx = Math.sin(a), sz = Math.cos(a);
        try { MU.smoke(from.x + ux * 2 + sx * 1.5, gy + 0.4, from.z + uz * 2 + sz * 1.5, sx * sp, 0.6 + lcg() * 0.8, sz * sp,
          0.8, 4 + lcg() * 3, 2.5 + lcg() * 2, 0.42 * k + 0.1, cr, cg, cb, { drag: 2.2, rise: 0.15, wind: 1 }); } catch (e) {}
      }
      // and the muzzle's own gas, rolling forward off the crown
      for (let i = 0; i < 6; i++) {
        const sp = 8 + lcg() * 10;
        try { MU.smoke(from.x, from.y, from.z, ux * sp + (lcg() - 0.5) * 3, uy * sp + 0.5, uz * sp + (lcg() - 0.5) * 3,
          0.6, 3 + lcg() * 2.5, 1.8 + lcg() * 1.5, 0.45, 0.8, 0.78, 0.74, { drag: 2.8, rise: 0.3, wind: 1 }); } catch (e) {}
      }
    }
  }
}
/* THE AIM POINT OF A DIRECT-FIRE HIGH-EXPLOSIVE ROUND. A gunner lays on
   the target's centre of mass, not on the ground under it: a flat 1.4 km/s
   round laid on the ground beneath a hull on the dunes grazes the crest in
   front of it or skips past the one behind (it landed 15-25 m off the mark).
   An indirect weapon (artillery, rockets) is laid on the ground. */
// a weapon row with no `he` of its own: the named munition's blast, from the table
function vehHeOf(id) {
  const f = CBZ.munitionTable && CBZ.munitionTable.fx(id);
  return f ? { pen: f.pen, beh: f.beh, blast: f.R, power: f.power, W: f.W, mun: f.id } : { pen: 30, beh: 200, blast: 6, power: 1.2 };
}
const _heAim = { x: 0, y: 0, z: 0 };
function vehHEAim(u, w, t, out) {
  const ind = !!w.indirect;
  let ty;
  if (ind || t.fake) ty = HOST.groundAt(t.pos.x, t.pos.z) + (t.aimY != null && t.fake ? t.aimY : 0.15);
  else if (t.vehicle) ty = t.pos.y + (t.vheight || 2.2) * 0.45;
  else ty = t.pos.y + (t.aimY || 1.0);
  out.x = t.pos.x; out.y = ty; out.z = t.pos.z;
  return out;
}
// a high-explosive round (or rocket, or shell) at people: the page's own
// rocket path flies it and studio.boom lands it on BOTH sides
function vehFireHE(u, w, t, dist) {
  const he = w.he || vehHeOf("m792");
  const from = V().copy(vehicleMuzzle(u, _muz));
  vehFx(u, from);
  /* DISPERSION, in mils of the range: a stabilised tank or IFV gun ~0.3 mil
     plus the crew's laying error (0.8 mil together), an aircraft's gun or
     rockets in a dive ~3 mil, unguided artillery and rockets ~5 mil, a
     guided round its CEP (a few metres, whatever the range) */
  const mil = w.guided ? 0 : w.indirect ? 0.005 : u.air ? 0.003 : 0.0008;
  const spread = w.guided ? 6 : mil * dist * 2;
  const aim = vehHEAim(u, w, t, _heAim);
  const tx = aim.x + (lcg() - 0.5) * spread, tz = aim.z + (lcg() - 0.5) * spread;
  const ty = w.indirect || t.fake ? HOST.groundAt(tx, tz) + 0.15 : aim.y + (lcg() - 0.5) * spread * 0.5;
  const v0 = w.heSpeed || w.speed || 300, g = w.grav == null ? 9.8 : w.grav;
  const dd = Math.hypot(tx - from.x, tz - from.z) || 1;
  let sol = CBZ.vehicleDrive.ballistic(ty - from.y, dd, v0, g);
  if (w.indirect && g > 0) {
    // high angle for the rockets: up and down onto the mark
    const v2 = v0 * v0, disc = v2 * v2 - g * (g * dd * dd + 2 * (ty - from.y) * v2);
    if (disc >= 0) { const el = Math.atan((v2 + Math.sqrt(disc)) / (g * dd)); sol = { elev: el, t: dd / (v0 * Math.cos(el)) }; }
  }
  const ch = Math.cos(sol.elev), sh = Math.sin(sol.elev);
  const vel = new THREE.Vector3((tx - from.x) / dd * v0 * ch, v0 * sh, (tz - from.z) / dd * v0 * ch);
  // the round in flight carries its munition: fire.js stepRockets lands it
  // through CBZ.strike (a direct hit on a hull is its own pen, the rest blast)
  const rk = {
    pos: V().copy(from), vel: vel, grav: g, t: 0, by: u, life: Math.max(7, sol.t * 1.5 + 2),
    replayKind: w.guided ? "Missile" : w.kind === "rockets" ? "Rocket" : "Shell", mun: he.mun || null, he: he, tgt: t.fake ? null : t,
    /* THE FUZE ARMS DOWNRANGE. A shell arms on setback and spin a few tens
       of metres out, a rocket once its motor has carried it clear: a round
       that clips the lip of the dune in front of its own launcher is a dud,
       not a 90 kg warhead going off on the rail (measured: an M270 killed
       by its own first rocket, tools/npcwar-headless section 15). fire.js
       stepRockets already honours r.arm (the 40 mm had the only one). */
    arm: w.indirect || w.guided ? 80 : 20,
    w: { blastRadius: he.blast || 6, blastPower: (he.power || 1.4) / 0.55, sfx: null },
  };
  rockets.push(rk);
  // the rig may fly its own round (rig.launched: a guided rocket's profile,
  // its homing mark, its body): fire.js stepRockets flies whatever it set
  if (u.rig && u.rig.launched) { try { u.rig.launched(rk, u._firing, t); } catch (e) { console.warn("[war] rig.launched", e); } }
  const dCam = Math.sqrt(camDist2(u.pos));
  if (w.kind !== "rockets") { if (dCam < 600) { try { CBZ.sfx("explosion", { dist: dCam, ghost: true, volume: 0.7, pitch: 0.6 }); } catch (e) {} } }
  else if (!rk.path && CBZ.munitions) CBZ.munitions.launchSound(from.x, from.y, from.z);      // (a launcher truck's launch makes its own)
}
// a guided round: flies to the mark (or a point near it) and lands its warhead
function vehLaunch(u, w, t) {
  const from = V().copy(vehicleMuzzle(u, _muz));
  vehFx(u, from);
  const MU = CBZ.munitions;
  if (MU && !u.def.launcher) MU.launchSound(from.x, from.y, from.z);
  const shape = (MU && MU.shapeOf && MU.shapeOf(w.mun)) || (w.kind === "sam" ? "aam" : "atgm");
  const row = CBZ.munitionTable && CBZ.munitionTable.get(w.mun);
  const d0 = Math.hypot(t.pos.x - from.x, t.pos.z - from.z);
  /* THE FLIGHT PROFILE IS THE MUNITION'S (its row's `attack`). A top-attack
     round (Javelin, TOW-2B) climbs well over the line and comes down on the
     roof; a dive round fired from low (Hellfire off a ground rail) lofts and
     dives; a missile fired up at an aircraft climbs because its mark is up
     there. The loft is drawn on the round's own path above the straight
     line the guidance flies, and comes back to it at the mark, so the hit
     and its timing stay exactly the guidance's. */
  const att = row && row.attack;
  const loft = t.air || u.air ? 0 : att === "top" ? Math.min(150, Math.max(20, d0 * 0.18)) : att === "dive" ? Math.min(60, d0 * 0.08) : 0;
  const ms = { pos: from, tgt: t, w: w, t: 0, by: u, d0: Math.max(1, d0), loft: loft, vp: { x: from.x, y: from.y, z: from.z },
    fx: MU && MU.flight ? MU.flight(shape, {}) : null };
  u.shots.push(ms);
}
// where the round is DRAWN: its guided point plus the profile's loft
function vehShotDraw(s, sdt) {
  const MU = CBZ.munitions;
  if (!s.fx || !MU) return;
  const t = s.tgt, dh = Math.hypot(t.pos.x - s.pos.x, t.pos.z - s.pos.z);
  const u = Math.max(0, Math.min(1, 1 - dh / s.d0));
  const lift = s.loft * Math.sin(Math.PI * Math.pow(u, 0.7));
  const x = s.pos.x, y = s.pos.y + lift, z = s.pos.z;
  const dx = x - s.vp.x, dy = y - s.vp.y, dz = z - s.vp.z, d = Math.hypot(dx, dy, dz);
  if (d > 1e-4) MU.flightStep(s.fx, x, y, z, dx / d, dy / d, dz / d, d / Math.max(1e-3, sdt), sdt);
  s.vp.x = x; s.vp.y = y; s.vp.z = z;
}
function vehShotEnd(s) { if (s.fx && CBZ.munitions) { CBZ.munitions.flightEnd(s.fx); s.fx = null; } }
function stepVehShots(u, sdt) {
  for (let k = u.shots.length - 1; k >= 0; k--) {
    const s = u.shots[k], w = s.w, t = s.tgt;
    CBZ.killReplay?.sample(s, s.fx ? s.vp : s.pos, "Missile");
    s.t += sdt;
    if (CBZ.npcwar.veil) CBZ.npcwar.veil.guide(s, sdt);
    const tx = t.pos.x, ty = t.pos.y + (t.aimY || 1), tz = t.pos.z;
    const dx = tx - s.pos.x, dy = ty - s.pos.y, dz = tz - s.pos.z, d = Math.hypot(dx, dy, dz) || 1;
    // off the rail at a walk, up to speed on its motor in a second and a bit
    const step = (w.speed || 300) * Math.min(1, 0.08 + s.t / 1.3) * sdt;
    // THE PATH IS SWEPT: a wall or a roof between the missile and its mark
    // takes it there (it does not fly through the HQ to the man behind it)
    const go = Math.min(step, d);
    const sw = HOST.sweep && s.t > 0.15 ? HOST.sweep(s.pos.x, s.pos.y, s.pos.z,
      s.pos.x + dx / d * go, s.pos.y + dy / d * go, s.pos.z + dz / d * go) : null;
    if (sw && (step < d - 1.5)) {
      vehShotEnd(s);
      u.shots.splice(k, 1);
      vehShotLand(u, w, null, sw.x - dx / d * 0.15, sw.y - dy / d * 0.15, sw.z - dz / d * 0.15, dx / d, dz / d, sw, s.replay);
      continue;
    }
    if (step >= d || s.t > 30 || t.dead) {
      vehShotEnd(s);
      u.shots.splice(k, 1);
      if (t.dead) continue;
      const MT = CBZ.munitionTable, f = MT && MT.fx(w.mun);
      // a proximity fuze bursts beside the mark; a contact round hits it or
      // (the seeker lost it in the last metres) lands a few metres off
      const prox = !!(f && f.fuze === "prox");
      const hit = !prox && !t.lost && lcg() < (t.air ? 0.85 : 0.92);
      let bx = tx, by = ty, bz = tz;
      if (!hit) {
        const a = lcg() * 6.283, r = prox ? 1 + lcg() * 5 : 2 + lcg() * 6;
        bx += Math.cos(a) * r; bz += Math.sin(a) * r;
        if (!t.air) by = HOST.groundAt(bx, bz) + 0.3; else by += (lcg() - 0.5) * r;
      }
      vehShotLand(u, w, hit ? t : null, bx, by, bz, dx / d, dz / d, null, s.replay);
      continue;
    }
    s.pos.x += dx / d * step; s.pos.y += dy / d * step; s.pos.z += dz / d * step;
    vehShotDraw(s, sdt);
  }
}
/* A GUIDED ROUND LANDS: a direct hit is its own penetration on the hull it
   struck (top attack on the roof: TOW-2B, Javelin, Hellfire's dive), then
   its warhead bursts there through CBZ.strike for everybody else, the wall
   it is against and the parked machine beside it. */
function vehShotLand(u, w, t, x, y, z, dirx, dirz, sw, replay) {
  const MT = CBZ.munitionTable, f = MT && MT.fx(w.mun);
  if (t && !t.dead) {
    stats[u.team].hits++; u.hitsF++;
    const shaped = f ? f.shaped : true;
    hurtMan(t, w.beh || 800, { by: u, replay: replay, at: { x: x, y: y, z: z }, threat: { pen: w.pen || 600, beh: w.beh || 800, he: !!(f && f.W > 0),
      cls: shaped ? (w.kind === "missile" ? "atgm" : "heat") : f && f.W > 0 ? "he" : "ke", top: !!(t.air || w.top) } });
  }
  if (STUDIO.boom && (w.he || (f && f.W > 0))) {
    STUDIO.boom({ x: x, y: y, z: z }, { replay: replay, mun: (w.he && w.he.mun) || w.mun, by: u, direct: t || null, dirx: dirx, dirz: dirz,
      struck: sw ? { kind: sw.ground ? "ground" : "collider", c: sw.c } : t ? { kind: t.air ? "air" : "body", target: t } : null,
      contact: !!(sw && !sw.ground), radius: (w.he && w.he.blast) || 5, power: (w.he && w.he.power) || 1.4 });
  } else if (CBZ.muzzleFlash) { try { CBZ.muzzleFlash({ x: x, y: y, z: z }, { scale: 3 }); } catch (e) {} }
}

/* ------------------------------------------------------------- the air
   HOW AIRCRAFT FIGHT. Two airframes, two doctrines, numbers from the unit
   file's stats (all optional):

   HELICOPTERS (drive "rotor") fight from BATTLE POSITIONS. The pilot picks
   a spot at the stand-off of the weapon the mark calls for (its range x
   0.75, capped by stats.standoff), on his own side of it, where the ground
   or a building hides him from the mark at `nap` metres (default 10) but a
   climb of no more than `popAlt` (default max(alt, 45)) clears the line.
     transit  nap of the earth to the position, following the ground
     mask     hover low behind the crest; wait for the guns to be ready
     pop      climb (`climb` m/s, default 8) until the mark is in sight, nose
              on it, fire; a window of `popWindow` s (default 7), cut short
              when a salvo is out or he is hit
     drop     back down behind the mask, then SIDESTEP to a new position:
              never pop up twice from the same place
   No mask to be had (open sand, flat water): the position is just the
   stand-off at nap height, and he still shoots and scoots.

   JETS (everything else) fly ATTACK RUNS at real heights. The weapon for the
   pass decides the profile:
     bombs    level at the weapon's `alt` (else stats.alt), released where the
              fall lands on the mark; a guided bomb (w.guided) steers out a
              cross-track error up to `basket` x its fall distance (0.15)
     missile  at cruise, launched inside 0.85 x range with the nose on it
     gun / rockets  a DIVE: from `alt` (default min(cruise, 1500)) down a line
              of `dive` rad (0.3) at the mark, firing inside range, pulling
              out at `pullOut` m above it (250)
   then out past the mark on a racetrack wide enough for the turn circle, and
   in again. A jet never flies below 60 m over the ground. */
function stepAir(u, sdt) {
  const S = u.def.stats || {};
  // out of ammunition (or a transport that has dropped): it goes home
  if (!u.egress) {
    let left = 0;
    for (let k = 0; k < u.wpn.length; k++) left += u.wpn[k].ammo;
    if ((u.wpn.length && left <= 0) || (S.airdrop && u.dismounted)) u.egress = true;
  }
  if (u.egress) {
    if (Math.hypot(u.pos.x - HOST.cx, u.pos.z - HOST.cz) > 3200) {
      // off the map: out of the fight, not dead
      u.fled = true; if (u.group) u.group.visible = false;
      return;
    }
  }
  if (u.def.drive === "rotor") stepRotor(u, sdt); else stepJet(u, sdt);
}
// the weapon a pass (or a battle position) is planned round: the first one,
// in the unit's own order, that can hurt this mark and has rounds left
function vehAirWeapon(u, t) {
  let best = null;
  for (let k = 0; k < u.wpn.length; k++) {
    const W = u.wpn[k];
    if (W.off || W.ammo <= 0) continue;
    if (t && t.pos && t.team && !vehWeaponFits(u, W.w, t)) continue;
    if (W.reloadT > 0) { if (!best) best = W; continue; }
    return W;
  }
  return best;
}
/* A SIGHT LINE FOR PLANNING: the buildings exactly (the colliders), the
   ground sampled every ~12 m (a hill is not a fence; 160 samples at most). */
function airSightClear(ax, ay, az, bx, by, bz) {
  if (HOST.segmentBlocked && HOST.segmentBlocked(ax, ay, az, bx, by, bz)) return false;
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
  if (d < 8) return true;
  const n = Math.min(160, Math.max(4, Math.ceil(d / 12)));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (HOST.groundAt(ax + dx * t, az + dz * t) > ay + (by - ay) * t + 0.5) return false;
  }
  return true;
}
function heliStand(u, t) {
  const S = u.def.stats || {};
  const W = vehAirWeapon(u, t);
  const w = W ? W.w : null;
  let r = w ? (w.range || 600) * 0.75 : 600;
  if (S.standoff) r = Math.min(r, S.standoff);
  if (w && w.minRange) r = Math.max(r, w.minRange * 1.3 + 40);
  return Math.max(150, r);
}
/* the battle position: masked low, clear when popped up. Asked once per
   position (a dozen candidates, nearest the current bearing first). */
function heliPlan(u, ref, stand) {
  const S = u.def.stats || {}, H = u.heli;
  const nap = S.nap || 10, popMax = Math.max(S.popAlt || Math.max(S.alt || 40, 60), nap + 6);
  const ty = HOST.groundAt(ref.x, ref.z) + 1.6;          // the mark's eye
  const b0 = Math.atan2(u.pos.x - ref.x, u.pos.z - ref.z) + H.shift;
  let fallback = null;
  const OFF = [0, -1, 1, -2, 2, -3, 3], RING = [1, 0.85, 0.65, 0.45];
  // the stand-off first; closer in only when nothing on that ring sees the mark
  for (let q = 0; q < RING.length && !fallback; q++) {
    for (let j = 0; j < OFF.length; j++) {
      const b = b0 + OFF[j] * 0.17, r = Math.max(150, stand * RING[q]);
      const px = ref.x + Math.sin(b) * r, pz = ref.z + Math.cos(b) * r;
      const g = HOST.groundAt(px, pz);
      if (!airSightClear(px, g + nap, pz, ref.x, ty, ref.z)) {
        // masked down low: how high to climb before the mark is in sight?
        for (let h = nap + 6; h <= popMax; h += 7) {
          if (airSightClear(px, g + h, pz, ref.x, ty, ref.z)) {
            return { x: px, z: pz, lo: nap, hi: Math.min(popMax, h + 3), masked: true };
          }
        }
      } else if (!fallback) fallback = { x: px, z: pz, lo: nap, hi: nap, masked: false };
    }
  }
  if (fallback) return fallback;
  // nothing sees the mark from anywhere: close in, high
  const r = Math.max(150, stand * 0.45), px = ref.x + Math.sin(b0) * r, pz = ref.z + Math.cos(b0) * r;
  return { x: px, z: pz, lo: popMax, hi: popMax, masked: false };
}
function heliReady(u) {
  for (let k = 0; k < u.wpn.length; k++) { const W = u.wpn[k]; if (!W.off && W.ammo > 0 && W.reloadT <= 0 && W.cool < 1) return true; }
  return false;
}
function stepRotor(u, sdt) {
  const D = CBZ.vehicleDrive, S = u.def.stats || {};
  const H = u.heli || (u.heli = { ph: "transit", bp: null, t: 0, win: 0, shift: 0, refX: 0, refZ: 0, fired0: 0 });
  const nap = S.nap || 10, climb = S.climb || 8;
  const t = u.tgt && !u.tgt.dead && !u.tgt.fled ? u.tgt : null;
  const ref = t ? t.pos : objectiveOf(u);
  let gx, gz, wantAGL, face = null;
  const carrying = S.dismountAt && vehPassengers(u) > 0;
  if (u.egress) {
    gx = HOST.cx + (u.team === "red" ? -4200 : 4200); gz = HOST.cz; wantAGL = nap * 2;
    H.ph = "transit";
  } else if (carrying) {
    /* A LIFT: low and fast to a landing zone short of the enemy (0.8 x
       dismountAt), flare, then either set down (1.5 m) and unload at once,
       or, with stats.fastRope, hover at that height and put the men down
       two ropes, one man per rope every ropeEvery s after ropeDelay plus
       the slide (the unit's rig draws the same schedule). The zone is fixed
       once the aircraft is close, so it does not chase a moving enemy. */
    const sx = ref.x - u.pos.x, sz = ref.z - u.pos.z, sd = Math.hypot(sx, sz) || 1;
    if (!H.lz || (H.ph !== "insert" && Math.hypot(H.lz.x - u.pos.x, H.lz.z - u.pos.z) > 150)) {
      const lz = Math.max(0, sd - S.dismountAt * 0.8);
      H.lz = { x: u.pos.x + sx / sd * lz, z: u.pos.z + sz / sd * lz };
    }
    gx = H.lz.x; gz = H.lz.z;
    const dl = Math.hypot(gx - u.pos.x, gz - u.pos.z), rope = S.fastRope || 0;
    const agl = u.pos.y - HOST.groundAt(u.pos.x, u.pos.z);
    wantAGL = dl < 90 ? (rope || 1.5) : nap;
    if (H.ph === "insert" || (dl < 10 && u.ds.v < 3 && Math.abs(agl - (rope || 1.5)) < 2.5)) {
      if (H.ph !== "insert") { H.ph = "insert"; H.insT = 0; H.insK = 0; }
      else H.insT += sdt;
      gx = u.pos.x; gz = u.pos.z;                    // hold the hover
      if (!rope) { if (H.insT > 1.2) vehDismount(u); }
      else {
        const first = (S.ropeDelay || 1.6) + rope / (S.ropeSpeed || 6), gap = (S.ropeEvery || 0.9) / 2;
        while (vehPassengers(u) > 0 && H.insT >= first + H.insK * gap) { vehRopeOne(u, H.insK); H.insK++; }
        if (!vehPassengers(u)) u.dismounted = true;
      }
      if (u.dismounted) { H.ph = "transit"; H.lz = null; H.bp = null; }
    } else H.ph = "transit";
  } else if (!(t && u.sees) && HOST.escort && (H.esc = HOST.escort(u))) {
    // ITS COLUMN IS ON THE ROAD: over the verge beside the first hull, a little ahead of it
    const e = H.esc, sx = Math.sin(e.h), cz = Math.cos(e.h), side = u.i & 1 ? 1 : -1;
    gx = e.x + sx * 50 + cz * 38 * side; gz = e.z + cz * 50 - sx * 38 * side; wantAGL = nap + 14; face = e.h;
    H.ph = "transit"; H.bp = null;
  } else {
    const stand = heliStand(u, t);
    // the mark has moved off this position's geometry: plan again
    if (H.bp && Math.hypot(ref.x - H.refX, ref.z - H.refZ) > Math.max(80, stand * 0.25) && H.ph !== "pop") H.bp = null;
    if (!H.bp) {
      H.bp = heliPlan(u, ref, stand);
      H.refX = ref.x; H.refZ = ref.z;
      if (H.ph !== "pop" && H.ph !== "drop") H.ph = "transit";
    }
    const bp = H.bp;
    gx = bp.x; gz = bp.z;
    const dBp = Math.hypot(gx - u.pos.x, gz - u.pos.z);
    const agl = u.pos.y - HOST.groundAt(u.pos.x, u.pos.z);
    if (H.ph === "transit") {
      wantAGL = bp.lo;
      if (dBp < 25) { H.ph = "mask"; H.t = simT + (bp.masked ? 1.5 + lcg() * 3 : 0.3); }
    } else if (H.ph === "mask") {
      wantAGL = bp.lo;
      if (simT >= H.t && heliReady(u)) { H.ph = "pop"; H.win = 0; H.t = simT; H.fired0 = u.shotsF; }
    } else if (H.ph === "pop") {
      wantAGL = bp.hi;
      if (u.sees) H.win += sdt;
      const salvoOut = u.shotsF - H.fired0 >= (S.popShots || 6);
      const hit = simT - u._hitT < 0.8 && simT - H.t > 1.5;
      const blind = !u.sees && simT - H.t > 6 && Math.abs(agl - bp.hi) < 3;
      if (H.win > (S.popWindow || 7) || salvoOut || hit || blind || (!heliReady(u) && H.win > 2)) {
        H.ph = "drop";
        if (blind) H.bp.masked = false;            // this hide cannot see: the next one must
      }
    } else {                                         // drop: back behind the mask, then sidestep
      wantAGL = bp.lo;
      if (Math.abs(agl - bp.lo) < 2.5 || !bp.masked) {
        H.shift = D.clamp(H.shift * 0.5 + (lcg() < 0.5 ? -1 : 1) * (0.18 + lcg() * 0.22), -1.2, 1.2);
        H.bp = null; H.ph = "transit";
      }
    }
    // the nose: on the mark at the position (the rockets and the Hellfire
    // need it there), along the track on the way
    if (H.ph !== "transit" || dBp < 400 || u._wantNose) face = Math.atan2(ref.x - u.pos.x, ref.z - u.pos.z);
    // a door-gun aircraft turns a side to the mark (stats.broadside rad), alternating with the sidestep
    if (face != null && S.broadside && !u._wantNose) face -= (H.shift >= 0 ? 1 : -1) * S.broadside;
  }
  const dx = gx - u.pos.x, dz = gz - u.pos.z, d = Math.hypot(dx, dz);
  const travel = Math.atan2(dx, dz);
  if (face == null) face = d > 30 ? travel : u.h;
  const turn = S.turn || 0.8, h0 = u.h;
  u.h = D.lay(u.h, face, turn, sdt);
  u.ds.w = sdt > 0 ? D.wrap(u.h - h0) / sdt : 0;
  // speed: brisk in transit, a crawl onto the spot
  const vmax = Math.min(S.speed || 70, H.ph === "transit" ? (S.speed || 70) * 0.75 : 12);
  const v = Math.min(vmax, d * 0.4);
  u.ds.v += D.clamp(v - u.ds.v, -(S.accel || 6) * sdt, (S.accel || 6) * sdt);
  if (d > 1) { u.pos.x += dx / d * u.ds.v * sdt; u.pos.z += dz / d * u.ds.v * sdt; }
  // height: terrain-following (ground under him and 80 m ahead along the track)
  const g0 = HOST.groundAt(u.pos.x, u.pos.z);
  let gRef = g0;
  if (u.ds.v > 5 && d > 40) gRef = Math.max(g0, HOST.groundAt(u.pos.x + dx / d * 80, u.pos.z + dz / d * 80));
  const wantY = gRef + wantAGL;
  const vyW = D.clamp((wantY - u.pos.y) * 1.2, -climb, climb);
  u.ds.vy += D.clamp(vyW - u.ds.vy, -6 * sdt, 6 * sdt);
  u.pos.y += u.ds.vy * sdt;
  if (u.pos.y < g0 + 1) { u.pos.y = g0 + 1; u.ds.vy = Math.max(0, u.ds.vy); }
  u.speed = u.ds.v;
  u.airPhase = H.ph;
  // forward flight is nose-down (the disc tilts the airframe with it)
  const fwd = d > 1 ? (dx * Math.sin(u.h) + dz * Math.cos(u.h)) / d * u.ds.v : 0;
  u.ds.pitch += (D.clamp(fwd / 300, -0.12, 0.25) - u.ds.pitch) * Math.min(1, sdt * 2);
  u.group.rotation.set(u.ds.pitch, u.h, 0);
  u.yaw = u.h; u.heading = u.h;
}
/* THE AIR WAR IS FLOWN LOW. An F-35's book cruise is 4,600 m and a B-52's is
   over nine kilometres; from there the battlefield is a postage stamp, the
   aircraft is a dot nobody on the ground ever sees, and a bomb takes half a
   minute to fall. Over this field every jet makes its runs at a few hundred
   metres: it crosses the fight where you can see and hear it, and what it
   drops lands seconds later. */
const AIR_CEIL = 320;
function airCeil(a) { return Math.min(a, AIR_CEIL); }
function stepJet(u, sdt) {
  const D = CBZ.vehicleDrive, S = u.def.stats || {};
  const com = objectiveOf(u);
  const spd = S.speed || 200;
  const turn = Math.min(S.turn || 0.3, 9.81 * Math.tan(1.05) / Math.max(30, spd));
  const R = spd / turn;                                   // the turn circle
  const cruise = airCeil(S.alt || 300);
  const t = u.tgt && !u.tgt.dead && !u.tgt.fled && !S.airdrop ? u.tgt : null;
  const ref = t ? t.pos : com;
  const W = S.airdrop ? null : vehAirWeapon(u, t);
  const w = W ? W.w : null;
  const kind = w ? w.kind : "none";
  const dive = kind === "autocannon" || kind === "mg" || kind === "rockets" || kind === "cannon";
  const runAlt = airCeil(w && w.alt ? w.alt : cruise);
  const dRef = Math.hypot(u.pos.x - ref.x, u.pos.z - ref.z);
  const gRef = HOST.groundAt(ref.x, ref.z);
  // where the weapon is let go, horizontally from the mark
  let release = 300;
  if (kind === "bombs") release = spd * Math.sqrt(2 * runAlt / 9.81);
  else if (w && (kind === "missile" || kind === "sam")) release = (w.range || 6000) * 0.85;
  else if (dive) release = (w.range || 1500);
  let gx, gz, wantAGL = runAlt;
  if (u.egress) { gx = HOST.cx + (u.team === "red" ? -4200 : 4200); gz = HOST.cz; wantAGL = cruise; }
  else if (u.airPhase === "out") {
    gx = u.airPt.x; gz = u.airPt.z;
    wantAGL = Math.max(runAlt, cruise * 0.6);
    // far enough out to turn and line up a run that reaches its release point
    // (or the out point is reached: a slow airframe with a long-range
    // missile, the Reaper, never gets that far out and used to circle the
    // point for minutes; it turns back in from there, a loiter orbit)
    if (dRef > Math.max(1600, R * 2.2, release + R * 1.2) || Math.hypot(gx - u.pos.x, gz - u.pos.z) < R * 0.6) u.airPhase = "in";
  } else {
    u.airPhase = "in";
    gx = ref.x; gz = ref.z;
    if (dive) {
      // the dive line: height over the mark = distance x tan(dive)
      const dv = w.dive || 0.3, floor = Math.min(w.pullOut || 250, runAlt * 0.6);
      wantAGL = D.clamp(dRef * Math.tan(dv), floor, runAlt);
      if (dRef < floor / Math.tan(dv) * 1.1) vehJetBreak(u, R);
    }
    const offAxis = Math.abs(D.wrap(Math.atan2(ref.x - u.pos.x, ref.z - u.pos.z) - u.h));
    if (dRef < 140 || (offAxis > 0.9 && dRef < R * 2)) vehJetBreak(u, R);
    // a missile shooter breaks off once it is inside its own stand-off
    else if ((kind === "missile" || kind === "sam") && dRef < Math.max((w.minRange || 300) * 2, release * 0.35)) vehJetBreak(u, R);
    if (S.airdrop && !u.dismounted && dRef < 140) vehDismount(u);
  }
  u.runLeft = u.airPhase === "in" && !u.egress && w ? (dRef - release) / spd : 99;   // seconds to weapon release
  const dx = gx - u.pos.x, dz = gz - u.pos.z;
  const want = Math.atan2(dx, dz);
  const err = D.wrap(want - u.h);
  const h0 = u.h;
  u.h = D.lay(u.h, want, turn, sdt);
  u.ds.w = sdt > 0 ? D.wrap(u.h - h0) / sdt : 0;
  u.ds.roll += (D.clamp(err * 1.4, -1, 1) - u.ds.roll) * Math.min(1, sdt * 2);
  // the flight path angle: climb or dive toward the height this leg wants
  const g0 = HOST.groundAt(u.pos.x, u.pos.z);
  const base = u.airPhase === "in" && dRef < 20000 ? gRef : g0;
  const wantY = Math.max(base + wantAGL, g0 + 60);
  const gmax = dive ? 0.6 : 0.3;
  // on the dive line the path angle IS the line's slope (fed forward), plus
  // a correction back onto it; anywhere else, climb or descend to the height
  let ff = 0;
  if (dive && u.airPhase === "in" && !u.egress) { const dv = w.dive || 0.3; if (wantAGL < runAlt - 1 && wantAGL > Math.min(w.pullOut || 250, runAlt * 0.6) + 1) ff = -dv; }
  const gWant = D.clamp(ff + Math.atan2(wantY - u.pos.y, Math.max(200, spd * 3)), -gmax, gmax * 0.8);
  u.ds.gamma += D.clamp(gWant - u.ds.gamma, -0.5 * sdt, 0.5 * sdt);
  u.ds.v = spd;
  const vh = spd * Math.cos(u.ds.gamma);
  u.pos.x += Math.sin(u.h) * vh * sdt; u.pos.z += Math.cos(u.h) * vh * sdt;
  u.pos.y += spd * Math.sin(u.ds.gamma) * sdt;
  if (u.pos.y < g0 + 60) { u.pos.y = g0 + 60; if (u.ds.gamma < 0) u.ds.gamma *= 0.5; }
  u.ds.vy = spd * Math.sin(u.ds.gamma);
  u.speed = spd;
  u.group.rotation.set(-u.ds.gamma, u.h, -u.ds.roll * 0.9);
  u.yaw = u.h; u.heading = u.h;
}
// off the mark: straight on past it, far enough to come round again
function vehJetBreak(u, R) {
  u.airPhase = "out";
  const L = Math.max(1800, R * 2.5);
  u.airPt = { x: u.pos.x + Math.sin(u.h) * L, z: u.pos.z + Math.cos(u.h) * L };
}
// a bomber lets go when the fall lands on the mark (a guided bomb: near enough to steer)
function vehBombRun(u, W, t) {
  if (u.airPhase === "out") return;
  const w = W.w, he = w.he || vehHeOf("mk82");
  const agl = u.pos.y - HOST.groundAt(t.pos.x, t.pos.z);
  const tf = Math.sqrt(2 * Math.max(10, agl) / 9.81);
  const vh = u.ds.v * Math.cos(u.ds.gamma || 0);
  const lead = vh * tf;
  const fx = u.pos.x + Math.sin(u.h) * lead, fz = u.pos.z + Math.cos(u.h) * lead;
  const miss = Math.hypot(fx - t.pos.x, fz - t.pos.z);
  // w.stick (m): an unguided stick is rippled across the mark, half before it and half past
  const basket = w.guided ? Math.max(he.blast * 1.5, lead * (w.basket || 0.15)) : Math.max(40, he.blast * 1.5, (w.stick || 0) / 2);
  if (miss > basket) return;
  vehRelease(u, W, he, w.guided ? t : null, tf);
}
function vehRelease(u, W, he, guideTo, tf) {
  const w = W.w;
  stats[u.team].shots++; u.shotsF++; u.lastShotT = QUAL.lastShotT = simT;
  W.ammo--;
  W.salvo++;
  if (w.salvo && W.salvo >= w.salvo) { W.salvo = 0; W.reloadT = w.reload || 20; }
  W.cool = 1 / Math.max(0.01, w.rof || 4);
  const shot = vehShotOf(u, W, guideTo);
  if (u.rig && typeof u.rig.fire === "function") { try { u.rig.fire(shot, u.pos); } catch (e) {} }
  u._firing = null;
  u.actx.firing = shot;
  const vh = u.ds.v * Math.cos(u.ds.gamma || 0);
  const vel = new THREE.Vector3(Math.sin(u.h) * vh, -2, Math.cos(u.h) * vh);
  if (guideTo && tf > 0) {
    // the seeker flies out the cross-track error: the bomb is on the mark's line
    vel.x = (guideTo.pos.x - u.pos.x) / tf; vel.z = (guideTo.pos.z - u.pos.z) / tf;
  }
  // a guided bomb keeps steering onto the mark all the way down (fire.js stepRockets: `homing`)
  const fall = tf || Math.sqrt(2 * Math.max(10, u.pos.y - HOST.groundAt(u.pos.x, u.pos.z)) / 9.81);
  // the store leaves its own station (rig.muzzleWorld: the bay clip, the wing
  // rack) and, with rig.store(shot), is drawn as itself all the way down
  const p0 = V().set(u.pos.x, u.pos.y - 2, u.pos.z);
  if (u.rig && u.rig.muzzleWorld) { try { const p = u.rig.muzzleWorld(V(), shot); if (p && isFinite(p.y)) p0.copy(p); } catch (e) {} }
  let mesh = null;
  if (u.rig && u.rig.store) { try { mesh = u.rig.store(shot) || null; } catch (e) { mesh = null; } }
  const bm = {
    pos: p0, mesh: mesh,
    vel: vel,
    grav: 9.81, t: 0, by: u, life: Math.max(40, fall * 1.4 + 5), homing: guideTo || null, mun: he.mun || w.mun || null, he: he, bomb: true,
    w: { blastRadius: he.blast, blastPower: he.power / 0.55 },
  };
  rockets.push(bm);
}

/* ------------------------------------------------------------- the hits */
// hurtMan hands every hit on a vehicle here: armour first, then damage
function hurtVehicle(u, dmg, imp) {
  if (!u || u.dead || u.fled || !(dmg > 0) || over) return;
  imp = imp || {};
  // a column under fire knows it (contact, an IED under a hull: systems/convoy.js)
  if (u.cv && CBZ.convoy) CBZ.convoy.hit(u, imp);
  const D = CBZ.vehicleDrive;
  const by = imp.by || null;
  const th = D.threatOf(imp, by);
  let fx = u.pos.x, fz = u.pos.z;
  if (imp.fromX != null) { fx = imp.fromX; fz = imp.fromZ; }
  else if (by && by.pos) { fx = by.pos.x; fz = by.pos.z; }
  const above = th.top || (by && by.pos && by.pos.y - u.pos.y > 30 && Math.hypot(fx - u.pos.x, fz - u.pos.z) < (by.pos.y - u.pos.y) * 2);
  /* THE BELLY. A charge under the hull (an IED, a mine: th.below) meets the
     floor, and so does a ground blast inside the footprint of a hull that
     rates its floor (stats.armour.belly: a V-hull). Hulls without one keep
     the face the blast came from, as they always did. */
  const S = u.def.stats || {};
  let under = !!th.below;
  if (!under && th.he && !above && th.cls !== "heat" && imp.fromX != null && S.armour && S.armour.belly != null) {
    const ox = fx - u.pos.x, oz = fz - u.pos.z, c = Math.cos(u.h), s = Math.sin(u.h);
    under = Math.abs(ox * c - oz * s) < u.vwid * 0.6 && Math.abs(ox * s + oz * c) < u.vlen * 0.6;
  }
  const zn = under ? "belly" : D.zone(u.h, fx, fz, u.pos.x, u.pos.z, above);
  // a flown round says where it struck (imp.at): armour by place, and the rig
  // and the spall line are told the hull point (res.hx/hy/hz)
  const hp = imp.at ? vehHullPoint(u, imp.at, _vHp) : null;
  const M = CBZ.npcwar.machines;                    // what it broke, by where it went in (hulls.js; Gang City has none)
  const res = M ? M.resolve(u, vehArmourAt(u, hp), zn, th, dmg, hp, fx, fz, by) : D.resolve(u.vs, vehArmourAt(u, hp), zn, th, dmg, lcg);
  if (hp) { res.hx = hp[0]; res.hy = hp[1]; res.hz = hp[2]; }
  u.hp = Math.max(0, u.vs.hp);
  u.lastHit = res;
  if (PROBE) { VEH.hits = VEH.hits || { pen: 0, bounced: 0 }; if (res.pen) VEH.hits.pen++; else VEH.hits.bounced++; }
  // getting hit is information: turn the gun on whoever did it
  if (by && by.team && by.team !== u.team && (!u.tgt || u.tgt.dead || u.tgt.fled)) u.tgt = by;
  u._hitT = simT;                                   // a helicopter under fire ducks (stepRotor)
  if (res.firepower) for (let k = 0; k < u.wpn.length; k++) if (u.wpn[k].w.turret) u.wpn[k].off = true;
  // the rig shows what this hit did (a drooped gun, a thrown track, a fire)
  if (u.rig && typeof u.rig.damage === "function") { try { u.rig.damage(u.vs, res); } catch (e) {} }
  // what got through the plate kills the men it passes
  if (res.pen && !u.vs.wreck) vehCrewHits(u, res, th, zn, fx, fz, by);
  vehHitFx(u, res, th, zn, fx, fz);
  if (u.vs.wreck || u.vs.hp <= 0) { killMan(u, imp); return; }
  // a hull with nobody left alive in it is out of the fight
  if (vehCrewN(u) === 0) { u._abandoned = true; killMan(u, imp); return; }
  // a hull that can neither move nor fight is abandoned
  if (u.vs.mobility && (u.vs.firepower || !u.wpn.length)) { u._abandoned = true; killMan(u, imp); return; }
  // (a convoy's carriers keep their men aboard through a kill zone: the
  // convoy puts them out when the hull stops, away from the fire)
  if (res.pen && vehPassengers(u) && !u.cv && !(u.air && u.pos.y - HOST.groundAt(u.pos.x, u.pos.z) > 3)) vehDismount(u);
  if (u.air && u.vs.mobility) { u._abandoned = true; killMan(u, imp); }
}
/* ARMOUR BY PLACE. stats.armour is per face; stats.plates (optional) refines
   it by WHERE the round struck, in hull space (x left, y up from the ground,
   z forward): [{ box: [x0, y0, z0, x1, y1, z1], armour: {front, side, rear,
   top}, armourCE? }], first match wins, else the face table. The FMTV's
   LTAS cab stops rifle ball and its canvas-covered bed does not. Only a
   flown round brings its impact point (fire.js armsHit: imp.at, world); a
   blast or a table hit takes the face table. */
const _vHp = [0, 0, 0];
function vehHullPoint(u, at, out) {
  const wx = at.x - u.pos.x, wz = at.z - u.pos.z, c = Math.cos(u.h), s = Math.sin(u.h);
  out[0] = wx * c - wz * s; out[1] = at.y - u.pos.y; out[2] = wx * s + wz * c;
  return out;
}
function vehArmourAt(u, p) {
  const S = u.def.stats || {}, P = S.plates;
  if (!P || !p) return S;
  for (let k = 0; k < P.length; k++) {
    const b = P[k].box;
    if (p[0] < b[0] || p[0] > b[3] || p[1] < b[1] || p[1] > b[4] || p[2] < b[2] || p[2] > b[5]) continue;
    return P[k]._st || (P[k]._st = Object.assign({}, S, { armour: P[k].armour, armourCE: P[k].armourCE || S.armourCE, plates: null }));
  }
  return S;
}
/* CREW CASUALTIES BY SEAT. A penetration enters through the face it hit
   (`zn`), on the line from whoever fired it, and its spall runs on through
   the hull. Each crewman (and passenger) is at his seat's `pos` in hull
   space; the nearer his seat to that line, the likelier he is hit:
   p = min(0.9, beh / 600) x exp(-distance / 1.1 m). A big round through
   the turret kills the turret crew, a rifle round through a Humvee door
   kills the man behind it, the driver up front lives. */
function vehCrewHits(u, res, th, zn, fx, fz, by) {
  const L = u.vlen, Wd = u.vwid, H = u.vheight;
  // the threat's direction in hull space (x port, z forward)
  const wx = fx - u.pos.x, wz = fz - u.pos.z;
  const c = Math.cos(u.h), s = Math.sin(u.h);
  let dx = wx * c - wz * s, dz = wx * s + wz * c;
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  // where it came in, and its path inward
  let ix, iy, iz, px, py, pz;
  if (res.hx != null) {                       // a flown round: it came in where it struck
    ix = res.hx; iy = res.hy; iz = res.hz;
    if (zn === "top") { px = 0; py = -1; pz = 0; } else { px = -dx; py = 0; pz = -dz; }
  } else if (zn === "top") { ix = (lcg() - 0.5) * Wd; iz = (lcg() - 0.5) * L; iy = H; px = 0; py = -1; pz = 0; }
  else if (zn === "belly") { ix = (lcg() - 0.5) * Wd; iz = (lcg() - 0.5) * L; iy = 0.3; px = 0; py = 1; pz = 0; }
  else {
    const tt = Math.min(Wd / Math.max(1e-3, Math.abs(dx)), L / Math.max(1e-3, Math.abs(dz)));
    ix = dx * tt; iz = dz * tt; iy = H * (0.35 + lcg() * 0.45); px = -dx; py = 0; pz = -dz;
  }
  const reach = zn === "top" || zn === "belly" ? H : (Math.abs(px) > Math.abs(pz) ? Wd * 2 : L * 2) * 0.8;
  const beh = Math.max(th.beh || 0, res.dmg || 0);
  const pk = Math.min(0.9, beh / 600);
  let lost = 0;
  for (let k = 0; k < u.seats.length; k++) {
    const seat = u.seats[k];
    if (!seat.man && !seat.implicit) continue;
    const p = seat.pos || [0, 1.5, 0];
    // distance from the seat to the spall segment
    const ax = p[0] - ix, ay = p[1] - iy, az = p[2] - iz;
    const along = Math.max(0, Math.min(reach, ax * px + ay * py + az * pz));
    const d = Math.hypot(ax - px * along, ay - py * along, az - pz * along);
    if (lcg() >= pk * Math.exp(-d / 1.1)) continue;
    lost++;
    if (seat.implicit) { seat.implicit = false; continue; }
    const man = CBZ.vehicleDrive.unseat(u.seats, seat);
    if (!man) continue;
    man.dead = true; man.hp = 0; man.inVeh = null;
    DEADN[man.team] = (DEADN[man.team] || 0) + 1;
    if (man.group) STUDIO.drop(man.group);
    if (by && by.team && by.team !== u.team) by.kills = (by.kills || 0) + 1;
  }
  if (lost) { u.crewLost = (u.crewLost || 0) + lost; if (PROBE) { VEH.crewLost = (VEH.crewLost || 0) + lost; } }
  return lost;
}
/* ------------------------------------------------------------- WHAT A HIT THROWS
   Real wreckage, from the hull that was hit (CBZ.debris.wreckage: instanced,
   capped, recycled; the shapes are torn plate, track shoes, road wheels and
   hatch lids, never boxes). The paint is the hull's own, read once off its
   biggest painted material (colour x map x vertex colour). The rig keeps its
   own effects (cook-off fire, a turret thrown off its ring by the real
   turret mesh, the burning shell); this is the metal that leaves it.
   Visual only, off the sim's RNG: a battle resolves the same with or
   without a screen. */
let _fxs = 90217;
function fxr() { _fxs = (_fxs * 1103515245 + 12345) & 0x7fffffff; return _fxs / 0x7fffffff; }
const _toneOf = new WeakMap();
function matTone(m) {
  if (_toneOf.has(m)) return _toneOf.get(m);
  const c = [1, 1, 1];
  if (m.color) { c[0] = m.color.r; c[1] = m.color.g; c[2] = m.color.b; }
  const img = m.map && m.map.image;
  if (img && img.width && typeof document !== "undefined") {
    try {
      const cv = document.createElement("canvas"); cv.width = cv.height = 8;
      const cx = cv.getContext("2d");
      cx.drawImage(img, 0, 0, 8, 8);
      const d = cx.getImageData(0, 0, 8, 8).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += Math.pow(d[i] / 255, 2.2); g += Math.pow(d[i + 1] / 255, 2.2); b += Math.pow(d[i + 2] / 255, 2.2); }
      c[0] *= r / 64; c[1] *= g / 64; c[2] *= b / 64;
    } catch (e) {}
  }
  _toneOf.set(m, c);
  return c;
}
function hullTone(u) {
  if (u._paintHex != null) return u._paintHex;
  let hex = 0x5b6148;
  if (u.group && u.group.traverse) {
    // the material that covers the most of the hull is its paint
    const by = new Map();
    u.group.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.transparent) return;
      const e = by.get(m) || { n: 0, g: o.geometry };
      e.n += o.geometry.attributes.position.count;
      by.set(m, e);
    });
    let best = null, bn = 0;
    by.forEach(function (e, m) { if (e.n > bn) { bn = e.n; best = { m: m, g: e.g }; } });
    if (best) {
      const c = matTone(best.m).slice();
      const vc = best.m.vertexColors && best.g.attributes.color;
      if (vc) {
        let r = 0, g = 0, b = 0, n = 0;
        const step = Math.max(1, Math.floor(vc.count / 300));
        for (let i = 0; i < vc.count; i += step, n++) { r += vc.getX(i); g += vc.getY(i); b += vc.getZ(i); }
        if (n) { c[0] *= r / n; c[1] *= g / n; c[2] *= b / n; }
      }
      const L = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
      if (L > 0.01) hex = (Math.min(255, Math.round(c[0] * 255)) << 16) | (Math.min(255, Math.round(c[1] * 255)) << 8) | Math.min(255, Math.round(c[2] * 255));
    }
  }
  return (u._paintHex = hex);
}
// where a hit coming from (fx, fz) meets the hull: on the face toward it,
// at a height up the side, or on the roof for a top attack
const _hp = { x: 0, y: 0, z: 0 }, _hn = { x: 0, y: 0, z: 0 };
function hullHitPoint(u, fx, fz, top) {
  const H = u.vheight || 2.4;
  let dx = fx - u.pos.x, dz = fz - u.pos.z;
  const dl = Math.hypot(dx, dz);
  if (dl < 1e-3) { dx = Math.sin(u.h); dz = Math.cos(u.h); } else { dx /= dl; dz /= dl; }
  if (top) {
    _hp.x = u.pos.x + (fxr() - 0.5) * (u.vwid || 1.5); _hp.z = u.pos.z + (fxr() - 0.5) * (u.vlen || 3); _hp.y = u.pos.y + H;
    _hn.x = dx * 0.3; _hn.y = 1; _hn.z = dz * 0.3;
    return _hp;
  }
  const sh = Math.sin(u.h), ch = Math.cos(u.h);
  const along = Math.abs(dx * sh + dz * ch), across = Math.abs(dx * ch - dz * sh);
  const t = Math.min((u.vwid || 1.5) / Math.max(1e-3, across), (u.vlen || 3) / Math.max(1e-3, along));
  _hp.x = u.pos.x + dx * t; _hp.z = u.pos.z + dz * t; _hp.y = u.pos.y + H * (0.3 + fxr() * 0.45);
  _hn.x = dx; _hn.y = 0.35; _hn.z = dz;
  return _hp;
}
function trackSizes(u) {
  return { link: Math.max(0.38, Math.min(0.7, (u.vwid || 1.6) * 0.36)), wheel: Math.max(0.5, Math.min(0.75, (u.vheight || 2.4) * 0.27)) };
}
// a hit that lands: sparks off the plate, and what the round tears off it
function vehHitFx(u, res, th, zn, fx, fz) {
  if (!th || th.cls === "small" || th.cls === "teeth" || !u.group || !CBZ.camera) return;
  if (camDist2(u.pos) > 260 * 260) return;
  const p = hullHitPoint(u, fx, fz, zn === "top");
  if (res.seen) { const q = CBZ.npcwar.machines.world(u, res.hx, res.hy, res.hz); p.x = q.x; p.y = q.y; p.z = q.z; }
  if (CBZ.bulletImpact) { try { CBZ.bulletImpact(p, _hn, { kind: "spark", power: res.pen ? 2.4 : 1.7 }); } catch (e) {} }
  const D = CBZ.debris;
  if (!D || !D.wreckage) return;
  const tracked = !!(u.def && u.def.drive === "tracked") && !u.air;
  let plates, size;
  if (res.slat) { plates = 2 + (fxr() * 2 | 0); size = 0.22; }                  // the cage took it: bent bars and plate
  else if (th.he) { plates = 2 + (fxr() * 3 | 0); size = 0.3 + Math.min(0.3, (th.beh || 0) / 2000); }   // stowage, skirts, fenders
  else if (res.pen) { plates = 1 + (fxr() * 2 | 0); size = 0.22; }            // the plate round the hole
  else { plates = fxr() < 0.5 ? 1 : 0; size = 0.16; }                          // a dart that skipped off takes a flake
  let links = 0, wheels = 0;
  // the running gear gone: shoes off the broken track, perhaps a road wheel
  if (res.mobility && tracked && zn !== "top") { links = 5 + (fxr() * 5 | 0); wheels = fxr() < 0.4 ? 1 : 0; }
  const TS = trackSizes(u);
  try {
    D.wreckage(p.x, p.y, p.z, {
      color: hullTone(u), plates: plates, plateSize: size, links: links, linkSize: TS.link, wheels: wheels, wheelSize: TS.wheel,
      dir: _hn, power: th.he ? 1.6 : 1.1, radius: 0.5, dustColor: 0x5a544a,
      burn: res.burning ? 6 : 0, burnFrac: 0.5,
    });
  } catch (e) {}
}
// a knockout: the hull sheds its skin; a catastrophic one throws it wide and
// burning (the rig lifts the real turret off its ring and keeps the fire)
function vehKillFx(u, catastrophic, at) {
  const D = CBZ.debris;
  if (!D || !D.wreckage || !u.group || !CBZ.camera) return;
  const c = at || u.pos;
  if (camDist2(c) > 320 * 320) return;
  const tracked = !!(u.def && u.def.drive === "tracked") && !u.air;
  const big = Math.max(0.6, Math.min(1.6, (u.vlen || 3) / 3.5));
  const TS = trackSizes(u);
  // a scorched paint: the outside of a burnt hull is charred
  const ph = hullTone(u), k = catastrophic ? 0.55 : 0.8;
  const col = ((((ph >> 16) & 255) * k) << 16) | ((((ph >> 8) & 255) * k) << 8) | ((ph & 255) * k);
  try {
    D.wreckage(c.x, (c.y || 0) + (u.vheight || 2.4) * 0.6, c.z, {
      color: col,
      plates: catastrophic ? 9 + (fxr() * 5 | 0) : 3 + (fxr() * 3 | 0), plateSize: 0.45 * big,
      links: tracked ? (catastrophic ? 8 + (fxr() * 6 | 0) : (fxr() < 0.4 ? 3 : 0)) : 0, linkSize: TS.link,
      wheels: tracked ? (catastrophic ? 1 + (fxr() * 2 | 0) : 0) : 0, wheelSize: TS.wheel,
      hatches: catastrophic && !u.air ? (fxr() < 0.6 ? 1 : 0) + (fxr() < 0.3 ? 1 : 0) : 0, hatchSize: 0.8,
      dir: { x: 0, y: 1, z: 0 }, power: catastrophic ? 2.6 : 1.3, spread: 1.5 * big, radius: 1.6 * big,
      burn: catastrophic ? 14 : 5, burnFrac: catastrophic ? 0.5 : 0.25, fires: catastrophic ? 2 : 0,
      dustColor: 0x3d3833,
    });
  } catch (e) {}
}
// killMan's vehicle half: the crew gets out (or does not), the hull burns
function vehicleWrecked(u, imp) {
  if (u.drone) { droneKilled(u, imp); return; }        // it falls and crashes (src/battle/drones.js)
  u.dieT = 0;
  let catastrophic = !!(u.vs.wreck && u.vs.burning) || (u.vs.hp < -u.maxHp * 0.3);
  const M = CBZ.npcwar.machines;
  if (M && u.air) { if (M.airLost(u, imp)) { u.crashed = false; if (u.you) u.you = false; return; } }      // it still has a way down (airloss.js)
  else if (M) {                                      // the crew by its hatches, the fire, and later the ammunition (hulls.js)
    vehKillFx(u, false); M.lost(u, imp, catastrophic); catastrophic = u.goes = !!u.goes;
  } else {
    if (!u.air) vehKillFx(u, catastrophic);
    vehBailOut(u, catastrophic && !u._abandoned);
    u.burnT = u.vs.burning || catastrophic ? 40 + lcg() * 40 : 0;
  }
  if (u.you) { u.you = false; }
  if (u.air) { u.fallV = 0; u.crashed = false; }
  if (u.group && !u._black) { u._black = true; vehBlacken(u, catastrophic ? 0.28 : 0.55); }
  if (catastrophic && CBZ.muzzleFlash) { try { CBZ.muzzleFlash(u.pos, { scale: 9, life: 0.4, color: 0xffb060 }); } catch (e) {} }
}
function stepWreck(u, sdt) {
  if (u.fall) { if (u.crashed) CBZ.npcwar.machines.airRest(u, sdt); else CBZ.npcwar.machines.airFall(u, sdt); }      // (airloss.js; Gang City's fall as below)
  else if (u.air && !u.crashed) {
    // an aircraft that dies falls
    u.fallV = (u.fallV || 0) + 9.81 * sdt;
    u.pos.y -= u.fallV * sdt;
    u.pos.x += Math.sin(u.h) * (u.ds.v || 0) * 0.6 * sdt; u.pos.z += Math.cos(u.h) * (u.ds.v || 0) * 0.6 * sdt;
    u.group.rotation.z += sdt * 0.8; u.group.rotation.x += sdt * 0.3;
    const g = HOST.groundAt(u.pos.x, u.pos.z);
    if (u.pos.y <= g + 0.5) {
      u.pos.y = g + 0.5; u.crashed = true;
      vehKillFx(u, true);
      // the fuel and what was left aboard go up: a deflagration by the airframe's weight
      if (STUDIO.boom) STUDIO.boom({ x: u.pos.x, y: g + 1, z: u.pos.z }, { W: Math.min(40, 0.0008 * (u._mass || 10000)), kind: "carcook", by: null });
    }
  }
  // a dead hull is still a weight on the ground: when a bomb digs the sand out
  // from under it, it goes down into the hole (it used to hang over the bowl)
  if (!u.air) {
    const g = HOST.groundAt(u.pos.x, u.pos.z);
    if (u.pos.y > g + 0.02) { u.sinkV = (u.sinkV || 0) + 9.81 * sdt; u.pos.y = Math.max(g, u.pos.y - u.sinkV * sdt); }
    else { u.sinkV = 0; if (u.pos.y < g - 0.02) u.pos.y += Math.min(g - u.pos.y, 2 * sdt); }
  }
  if (u.burnT > 0) {
    u.burnT -= sdt;
  }
}

/* ------------------------------------------------------------- bodies */
/* a man against a hull: the hull is a box, it is not shoved, and the man
   is put outside it. Two vehicles share the push by mass. Aircraft above
   the field are nobody's neighbour. */
function pushVehicle(m, o, k) {
  if (m.air || o.air) return;
  if (Math.abs(m.pos.y - o.pos.y) > 3.5) return;
  if (m.vehicle && o.vehicle) {
    const clr = m.rad + o.rad + Math.min(m.vlen, o.vlen) * 0.5;
    const dx = o.pos.x - m.pos.x, dz = o.pos.z - m.pos.z, d = Math.hypot(dx, dz);
    if (d >= clr || d < 1e-4) return;
    const tot = m._mass + o._mass, push = clr - d;
    m.pos.x -= dx / d * push * (o._mass / tot); m.pos.z -= dz / d * push * (o._mass / tot);
    o.pos.x += dx / d * push * (m._mass / tot); o.pos.z += dz / d * push * (m._mass / tot);
    sepFixed++;
    return;
  }
  const v = m.vehicle ? m : o, b = m.vehicle ? o : m;
  if (b._apeHeld || b._apeFlying || b._tossed) return;
  const kb = bodyKg(b), kv = v._mass || 10000;
  // a body down in front of a hull that outweighs it 12 to 1 goes UNDER it
  // (vehCrush runs the gear over him); a standing one is put outside
  if (kb * 12 < kv && v.speed > 0.5 && knockedDown(b)) return;
  const fx = Math.sin(v.h), fz = Math.cos(v.h);
  const rx = b.pos.x - v.pos.x, rz = b.pos.z - v.pos.z;
  const along = rx * fx + rz * fz, across = rx * fz - rz * fx;
  const r = b.rad || 0.45, hl = v.vlen + r, hw = v.vwid + r;
  if (Math.abs(along) >= hl || Math.abs(across) >= hw) return;
  // out through the nearest face
  const pa = hl - Math.abs(along), pc = hw - Math.abs(across);
  let nx, nz, amt;
  if (pa < pc) { const s = along >= 0 ? 1 : -1; nx = fx * s; nz = fz * s; amt = pa; }
  else { const s = across >= 0 ? 1 : -1; nx = fz * s; nz = -fx * s; amt = pc; }
  /* BY MASS, like every other contact: a man is put all the way out (the
     hull's share is under a percent and it keeps its line, exactly as
     before), a bull elephant leaning on a Humvee moves the Humvee. */
  const shareV = kb / (kb + kv);
  if (shareV > 0.02 && !v.air) {
    v.pos.x -= nx * amt * shareV; v.pos.z -= nz * amt * shareV;
    amt *= 1 - shareV;
  }
  b.pos.x += nx * amt; b.pos.z += nz * amt;
  b.resT = 0;
  sepFixed++;
}

/* ------------------------------------------------------------- the look */
/* THE UNIT ANIMATES ITSELF, ON THE BATTLE CLOCK. Every sim step (so it
   stops when the battle is paused and follows the speed dial), for every
   vehicle kind, alive or wrecked, the unit file's animate(veh, dt, ctx) is
   called with what the sim knows about the hull this step (ctx, see the
   contract in docs/npcwar/ARCHITECTURE.md). Distance LOD as for every other
   body (battle/core/lod.js): a far hull is animated every 2nd or 4th step
   with the steps' summed dt. A unit with no animate gets the shared one:
   its rig's update(dt, v, w, steer), and for an aircraft the milAir surface
   and rotor helper. ctx.shared(dt) runs that from inside a unit's own. */
/* THE SHADOW AN AIRCRAFT DRAGS OVER THE GROUND. The sun's shadow map covers
   160 m round the lens; a jet at 300 m is far outside it, and without its
   shadow an aircraft filmed from above floats on the picture with no height
   and no speed. One soft dark planform per aircraft, laid on the ground where
   the sun puts it, softer and fainter the higher it flies. */
let _airShadeTex = null;
function airShadeTex() {
  if (_airShadeTex) return _airShadeTex;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  g.filter = "blur(5px)"; g.fillStyle = "#000";
  g.beginPath(); g.ellipse(64, 64, 9, 52, 0, 0, 6.3); g.fill();             // fuselage (nose is +y)
  g.beginPath(); g.moveTo(64, 50); g.lineTo(118, 78); g.lineTo(118, 88); g.lineTo(64, 76); g.lineTo(10, 88); g.lineTo(10, 78); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(64, 98); g.lineTo(86, 112); g.lineTo(86, 117); g.lineTo(42, 117); g.lineTo(42, 112); g.closePath(); g.fill();
  _airShadeTex = new THREE.CanvasTexture(c);
  return _airShadeTex;
}
function airShade(u) {
  const dead = u.dead || u.fled || !u.group || !u.group.visible;
  if (!u.shade) {
    if (dead || typeof document === "undefined") return;
    const rotor = u.def && u.def.drive !== "jet";
    const m = new THREE.Mesh(rotor ? new THREE.CircleGeometry(0.5, 20) : new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x000000, map: rotor ? null : airShadeTex(), transparent: true, opacity: 0.4, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.rotation.order = "YXZ"; m.rotation.x = -Math.PI / 2;
    m.userData.dynamic = true; m.renderOrder = 2; m.name = "airShade";
    const len = (u.vlen || 8) * 2, wid = (u.vwid || 6) * 2;   // vlen / vwid are half sizes
    m.scale.set(rotor ? Math.max(wid, len * 0.8) : wid, len, 1);
    CBZ.scene.add(m); u.shade = m;
  }
  const m = u.shade;
  if (dead) { m.visible = false; return; }
  const L = CBZ.npcwar.sunDir;
  let x = u.pos.x, z = u.pos.z, g = HOST.groundAt(x, z);
  if (L && L.y > 0.05) for (let k = 0; k < 2; k++) {
    const t = Math.max(0, u.pos.y - g) / L.y;
    x = u.pos.x - L.x * t; z = u.pos.z - L.z * t; g = HOST.groundAt(x, z);
  }
  const alt = Math.max(0, u.pos.y - g);
  m.visible = alt > 1.5;
  m.position.set(x, g + 0.35, z);
  m.rotation.y = u.h + Math.PI;
  m.material.opacity = 0.46 * Math.max(0.25, 1 - alt / 900);
}
function vehAnimate(u, sdt) {
  if (u.air) airShade(u);
  u._animAcc = (u._animAcc || 0) + sdt;
  u._animN = ((u._animN || 0) + 1) & 1023;
  const every = CBZ.battleLod ? CBZ.battleLod.animEvery(camDist2(u.pos)) : 1;
  if (u._animN % every) return;
  const dt = Math.min(0.25, u._animAcc);
  u._animAcc = 0;
  const c = u.actx, gy = HOST.groundAt(u.pos.x, u.pos.z);
  c.t = simT; c.dt = dt;
  c.dead = !!u.dead && !u.gliding; c.wreck = !!u.vs.wreck; c.burning = !!(u.vs.burning || u.burnT > 0);
  c.agl = u.pos.y - gy; c.speed = u.ds.v; c.vy = u.ds.vy || 0; c.yawRate = u.ds.w || 0;
  c.steer = u.ds.steer || 0; c.throttle = u.ds.throttle || 0; c.gamma = u.ds.gamma || 0;
  c.target = u.tgt && !u.tgt.dead ? u.tgt : null; c.phase = u.airPhase || "";
  const A = u.def.animate;
  if (typeof A === "function") {
    try { A(u, dt, c); }
    catch (e) { if (!u._animErr) { u._animErr = true; console.warn("[war] " + u.unitId + ".animate threw:", e); } }
  } else vehAnimShared(u, dt);
  c.firing = null;                                 // a shot is news for one animate only
}
function vehAnimShared(u, dt) {
  if (u.dead) return;
  if (u.rig && u.rig.update) { try { u.rig.update(dt, u.ds.v, u.ds.w, u.ds.steer || 0); } catch (e) {} }
  if (u.air && CBZ.milAirDrive) {
    try { CBZ.milAirDrive(u.group, { thr: u.def.drive === "rotor" ? 0.8 : 0.7, agl: u.pos.y - HOST.groundAt(u.pos.x, u.pos.z) }, dt); } catch (e) {}
  }
}

/* ------------------------------------------------------------- YOU drive */
/* Tap a vehicle (or the rifle button on a side with one) and you are its
   crew (player.js takeOver). Move = drive (W/S throttle, A/D steer, the
   stick on a phone); the look lays the turret, pulled onto the auto-target;
   attack fires the gun for the mark the way the crew would choose it: the
   main gun at armour, the machine gun at men in its range, the main gun
   when it is the only thing that reaches. X takes a seat by hand (and keeps
   it). The chase cam rides the turret while you work the gun (camera.js
   frameChase). */
function vehYouSeatWeapon(u, t) {
  const list = u.wpn.filter(function (W) { return (W.w.kind !== "bombs" || u.air) && !W.off; });
  if (!list.length) return null;
  if (u._youSeat != null || !t) return list[(u._youSeat || 0) % list.length];
  // the unit file's moves(veh, tgt, ctx) may name the weapon for this mark (a door gun on its side)
  if (typeof u.def.moves === "function") {
    let id = null;
    try { id = u.def.moves(u, t, { dist: Math.hypot(t.pos.x - u.pos.x, t.pos.z - u.pos.z) }); } catch (e) { id = null; }
    for (let k = 0; id && k < list.length; k++) if (list[k].w.id === id && list[k].ammo > 0) return list[k];
  }
  const dist = Math.hypot(t.pos.x - u.pos.x, t.pos.z - u.pos.z);
  let best = null, bs = -1e9;
  for (let k = 0; k < list.length; k++) {
    const W = list[k], w = W.w;
    if (W.ammo <= 0 || (w.kind !== "bombs" && (dist > (w.range || 600) || dist < (w.minRange || 0)))) continue;
    if (!vehWeaponFits(u, w, t)) continue;
    let s = 0;
    // a weapon whose mount cannot bear on the mark from here comes second
    // (the nose is off for a fixed gun, the mark is behind a chin gun's arc)
    if (W.mount === "fixed" || W.mount === "slew") {
      if (Math.abs(CBZ.vehicleDrive.wrap(Math.atan2(t.pos.x - u.pos.x, t.pos.z - u.pos.z) - u.h)) > W.arc) s -= 2;
    }
    if (t.vehicle) s = (w.kind === "cannon" || w.kind === "missile" || w.kind === "autocannon") ? 3 : (w.pen || 0) * 2 > ((t.def.stats.armour || {}).front || 0) ? 1 : -5;
    else s = w.kind === "mg" ? 3 : w.kind === "autocannon" ? 2 : 1;
    if (W.cool <= 0 && W.reloadT <= 0) s += 0.5;
    if (s > bs) { bs = s; best = W; }
  }
  return best || list[0];
}
/* YOU FLY IT. The same hands as Gang City's aircraft (city/playeraircraft.js):
     a jet          W / S   stick forward / back (S pulls the nose up)
                    A / D   roll: bank it and pull to turn
                    Q / E   rudder
                    SPACE or SHIFT  throttle up,  CTRL or C  throttle down
     a helicopter   W / S   cyclic: nose down and go / back
                    A / D   slide sideways at the hover, turn at speed
                    Q / E   pedals: the nose round in place
                    SPACE or SHIFT  climb,  CTRL or C  descend
   The mouse is a free look round the aircraft and comes back behind it when
   you let go; fire is the trigger, X the next weapon. A jet flown into the
   ground is a wreck; a helicopter can be set down. */
function stepYouAir(u, sdt, I, KB) {
  const D = CBZ.vehicleDrive, S = u.def.stats || {};
  const dn = function (c) { return !!(KB && KB.isDown(c)); };
  const lift = (dn("Space") || dn("ShiftLeft") || dn("ShiftRight") ? 1 : 0) - (dn("ControlLeft") || dn("ControlRight") || dn("KeyC") ? 1 : 0);
  const rud = (dn("KeyE") ? 1 : 0) - (dn("KeyQ") ? 1 : 0);
  const g0 = HOST.groundAt(u.pos.x, u.pos.z);
  if (u.def.drive === "rotor") {
    const vmax = S.speed || 70;
    const H = u.youH || (u.youH = { f: u.ds.v || 0, s: 0, y: 0, bank: 0 });
    const fast = Math.abs(H.f) > vmax * 0.3;
    H.f += D.clamp(I.az * vmax - H.f, -14 * sdt, 11 * sdt);
    H.s += D.clamp((fast ? 0 : I.ax * vmax * 0.35) - H.s, -12 * sdt, 12 * sdt);
    H.y += D.clamp(lift * 11 - H.y, -16 * sdt, 16 * sdt);
    // screen right is (-cos h, sin h); a turn to the right is the heading going DOWN
    u.h = D.wrap(u.h - rud * 1.15 * sdt - (fast ? I.ax * 0.7 * sdt : 0));
    const fx = Math.sin(u.h), fz = Math.cos(u.h);
    u.pos.x += (fx * H.f - fz * H.s) * sdt; u.pos.z += (fz * H.f + fx * H.s) * sdt;
    u.pos.y = Math.max(g0 + 1.6, u.pos.y + H.y * sdt);
    if (u.pos.y <= g0 + 1.61 && H.y < 0) H.y = 0;
    u.ds.v = H.f; u.ds.vy = H.y; u.speed = Math.hypot(H.f, H.s);
    u.ds.pitch += (D.clamp(H.f / vmax * 0.3, -0.16, 0.3) - u.ds.pitch) * Math.min(1, sdt * 3);
    H.bank += (D.clamp(H.s / vmax * 1.2 + (fast ? I.ax * 0.35 : 0), -0.45, 0.45) - H.bank) * Math.min(1, sdt * 3);
    u.group.rotation.set(u.ds.pitch, u.h, H.bank);
    u.airPhase = "in"; u.heli = null;
  } else {
    const v0 = S.speed || 200, vmin = v0 * 0.5, vmax = v0 * 1.25;
    if (u.youThr == null) u.youThr = D.clamp(((u.ds.v || v0) - vmin) / (vmax - vmin), 0, 1);
    u.youThr = D.clamp(u.youThr + lift * 0.45 * sdt, 0, 1);
    let v = u.ds.v || v0;
    // thrust against drag toward the throttle's speed, and gravity along the flight path
    v += D.clamp(vmin + (vmax - vmin) * u.youThr - v, -30 * sdt, 22 * sdt) - 9.81 * Math.sin(u.ds.gamma) * 0.7 * sdt;
    v = D.clamp(v, vmin * 0.8, vmax * 1.15);
    const rollIn = -I.ax, pitchIn = -I.az;
    if (rollIn) u.ds.roll = D.clamp(u.ds.roll + rollIn * 2.0 * sdt, -1.4, 1.4);
    else u.ds.roll -= u.ds.roll * Math.min(1, 0.45 * sdt);          // hands off: it rolls level, slowly
    const pull = pitchIn * Math.max(0.5, (S.turn || 0.3) * 2.4);
    u.ds.gamma = D.clamp(u.ds.gamma + pull * Math.cos(u.ds.roll) * sdt, -1.25, 1.25);
    // a banked wing turns the aircraft; pulling in the bank tightens it
    const turn = 9.81 * Math.tan(u.ds.roll) / Math.max(60, v) * 1.5 + pull * Math.sin(u.ds.roll) * 0.85 - rud * 0.2;
    u.h = D.wrap(u.h + turn * sdt);
    u.ds.w = turn; u.ds.v = v; u.speed = v;
    const vh = v * Math.cos(u.ds.gamma);
    u.pos.x += Math.sin(u.h) * vh * sdt; u.pos.z += Math.cos(u.h) * vh * sdt;
    u.pos.y += v * Math.sin(u.ds.gamma) * sdt;
    u.ds.vy = v * Math.sin(u.ds.gamma);
    u.group.rotation.set(-u.ds.gamma, u.h, -u.ds.roll * 0.95);
    u.airPhase = "out"; u.airPt = { x: u.pos.x + Math.sin(u.h) * 2500, z: u.pos.z + Math.cos(u.h) * 2500 };
    if (u.pos.y < g0 + 2.5) {                           // into the ground
      u.pos.y = g0 + 2.5; u.vs.hp = Math.min(u.vs.hp, -u.maxHp); u.vs.wreck = true; u.vs.burning = true; u.crashed = true;
      killMan(u, { cause: "crash" });
      if (STUDIO.boom) STUDIO.boom({ x: u.pos.x, y: g0 + 1, z: u.pos.z }, { W: Math.min(40, 0.0008 * (u._mass || 10000)), kind: "carcook", by: null });
      return;
    }
  }
  u.yaw = u.h; u.heading = u.h;
}
function stepYouVehicle(u, sdt) {
  // move and attack (player.js): the stick is throttle and steering
  const I = youInput();
  const KB = CBZ.micro.input;
  if (u.air) stepYouAir(u, sdt, I, KB);                 // YOU fly it (below)
  else vehMove(u, sdt, { throttle: I.az, steer: I.ax, brake: KB && KB.isDown("Space") ? 1 : 0 });
  youRetarget(u, sdt);
  /* THE TURRET FOLLOWS YOUR LOOK, and the look is pulled onto the threat
     nearest it (the auto-target), so a gunner on a phone with no mouse still
     lays the gun on the man he is facing. */
  const D = CBZ.vehicleDrive, tr = u.def.turret;
  const lock = YOU.tgt && !YOU.tgt.dead ? YOU.tgt : null;
  let aimYaw = YOU.yaw;
  if (lock) {
    const b = Math.atan2(lock.pos.x - u.pos.x, lock.pos.z - u.pos.z);
    if (Math.abs(D.wrap(b - YOU.yaw)) < 0.5) aimYaw = b;
  }
  const rel = D.wrap(aimYaw - u.h);
  if (tr) {
    const el = (YOU.pitch - 0.24) * -0.8;
    if (u.rig && u.rig.aimTurret) { u.rig.aimTurret(rel, el, sdt); if (u.rig.turret) u.tur.yaw = u.rig.turret.rotation.y; }
    else {
      u.tur.yaw = D.lay(u.tur.yaw, rel, tr.rate || 1, sdt);
      const tn = u.group.getObjectByName && u.group.getObjectByName("turret");
      if (tn) tn.rotation.y = u.tur.yaw;
    }
  }
  const fire = I.atk;
  if (fire) YOU.fireAt = simT;
  const W = vehYouSeatWeapon(u, lock);
  if (!fire || !W || W.cool > 0 || W.reloadT > 0 || W.ammo <= 0 || u.vs.firepower) return;
  if (u.rig && u.rig.canFire) { let ok = true; try { ok = u.rig.canFire(W.shot) !== false; } catch (e) {} if (!ok) return; }
  /* THE GUN LINE IS THE WEAPON'S MOUNT (vehMountOf): a turret's line is the
     turret's, a slewing mount (a chin gun) follows the look inside its arc,
     a free one (a door gun, a pintle) is the look, a fixed one is the nose. */
  const yaw = W.mount === "turret" && tr ? u.h + u.tur.yaw
    : W.mount === "slew" ? u.h + D.clamp(D.wrap(aimYaw - u.h), -W.arc, W.arc)
    : W.mount === "free" ? aimYaw : u.h;
  const fxw = Math.sin(yaw), fzw = Math.cos(yaw);
  if (W.mount === "slew" && lock && u.group.userData.chinGun && CBZ.milAirAim) {
    try { CBZ.milAirAim(u.group, lock.pos.x, lock.pos.y + (lock.aimY || 1), lock.pos.z, sdt); } catch (e) {}
  }
  // the gun is still traversing onto the mark you are facing: the round waits
  // for it (a 6 s reload is not spent on the sand beside him)
  if (lock && W.mount === "turret" && tr && aimYaw !== YOU.yaw && Math.abs(D.wrap(aimYaw - yaw)) > 0.04) return;
  if (lock && W.mount === "slew" && u.rig && u.rig.aimError) {
    let e = 0; try { e = +u.rig.aimError(W.shot) || 0; } catch (er) { e = 0; }
    if (e > (W.w.tol || 0.06)) return;
  }
  if (W.w.kind === "cannon" && CBZ.shake) CBZ.shake(0.5);
  // the mark: the locked threat once the gun is on it, else whoever sits
  // nearest the gun line you can see
  let best = null, bs = Infinity;
  if (lock) {
    const dx = lock.pos.x - u.pos.x, dz = lock.pos.z - u.pos.z, d = Math.hypot(dx, dz);
    if (d > 2 && d <= (W.w.range || 900) && (dx * fxw + dz * fzw) / d > 0.985 && eyeLos(u, lock)) { best = lock; bs = -1; }
  }
  for (let k = 0; k < men.length && bs >= 0; k++) {
    const o = men[k];
    if (o.dead || o.fled || o.team === u.team) continue;
    const dx = o.pos.x - u.pos.x, dz = o.pos.z - u.pos.z, d = Math.hypot(dx, dz);
    if (d > (W.w.range || 900) || d < 2) continue;
    const along = (dx * fxw + dz * fzw) / d;
    if (along < 0.96) continue;
    const sc = (1 - along) * 400 + d * 0.01;
    if (sc < bs && eyeLos(u, o)) { bs = sc; best = o; }
  }
  // bombs go when YOU say: they fall from where the aircraft is, on its line
  if (W.w.kind === "bombs") { vehRelease(u, W, W.w.he || vehHeOf("mk82"), null, 0); return; }
  if (best) { vehFire(u, W, best, Math.hypot(best.pos.x - u.pos.x, best.pos.z - u.pos.z)); return; }
  // nothing on the line: the round goes where the gun points (and counts)
  W.cool = 1 / Math.max(0.01, W.w.rof || 1); W.ammo--;
  stats[u.team].shots++; u.shotsF++; u.lastShotT = QUAL.lastShotT = simT;
  if (shotsRing.length > 90) shotsRing.shift();
  shotsRing.push({ x: u.pos.x, z: u.pos.z, t: simT, m: u });
  const shot = vehShotOf(u, W, null);
  const from = vehicleMuzzle(u, _muz);
  _v.set(from.x + fxw * 300, HOST.groundAt(from.x + fxw * 300, from.z + fzw * 300), from.z + fzw * 300);
  const M = CBZ.npcwar.machines;
  if (M && (W.w.kind === "cannon" || W.w.kind === "autocannon")) { vehFx(u, from); M.loose(u, W.w, from, fxw, fzw, tr ? (YOU.pitch - 0.24) * -0.8 : 0); u.actx.firing = shot; u._firing = null; return; }
  gunShot(u, W.w, from, _v, null);
  vehFx(u, from);
  u.actx.firing = shot; u._firing = null;
  missImpact(from, _v, 0, W.w.kind === "cannon");
}
