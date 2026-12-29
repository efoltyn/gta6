"use strict";
/* city/armyrealm.js — GANG CITY'S WAR: THE HOST GLUE.

   Not a page script: city/army.js compiles it into the battle realm
   (src/battle/core/realm.js) LAST, after city/armypage.js and the sim files,
   the way games/battle.html's begin.js and loop.js sit after the sim. It is
   what NPC War's war room, begin() and frame() are on that page:

     the field     the city itself: HOST = battleHost.fromCity (the real
                   floor, walls, rays); the nav map round the fighting
     the forces    a FORCE is a booked segment of one side (spawn.js
                   SPAWN_BOOK): its own roster, training, guns, crew plan,
                   formation and ORDER (ai/orders.js m.order). Its men are
                   rows in the tier sim (FAR until the lens comes, then FULL
                   rigs through mass.js's promotion), its vehicles and their
                   crews FULL at once (vehicles.js)
     the clock     cwFrame(dt): the sim's own sub-step (tick.js simSubStep)
                   and pose pass (animFrame) on the city's frame
     the player    a host actor (HOST.targets): the sides hostile to him
                   shoot at him with the sim's own flown rounds, which land
                   through CBZ.cityHurtPlayer; his rounds and blasts land on
                   the soldiers through the sim's hurtMan / blastBodies
                   (CBZ.army.shot / .blast, from fpsmode and crashfx)

   Exports REALM_EXPORT (city/army.js wraps it as CBZ.army). */

const CITYWAR = {
  open: false, sides: { red: null, blue: null }, forces: [], byId: new Map(), next: { red: 0, blue: 0 },
  list: [], listT: 0, bookT: 0, navAt: null, navT: 0, seq: 0, youOn: true,
};
const CW_NAV_R = 320;        // the nav map's half-size (m): 160 x 160 cells of 4 m

/* ---------------------------------------------------------------- the field */
function cwOpen(cx, cz) {
  if (CITYWAR.open) return;
  HOST = CBZ.battleHost.fromCity({ id: "city", cx: cx, cz: cz, gap: 150, spawnAt: cwSpawnAt, scene: CBZ.scene });
  HOST.spawnHeading = cwHeading;
  HOST.targets = cwTargets;
  HOST.escort = cwEscort;
  MAP = HOST;
  STORE = CBZ.battleStore.create(1024);
  cwNav(cx, cz);
  MASS.open({ capHint: (REALM_PAGE && REALM_PAGE.capHint) || 2048, groundAt: HOST.groundAt, walls: true });
  AIR.on = false;
  ORDER.red = ORDER.blue = "hold";
  started = true; over = false;
  CITYWAR.open = true;
}
// the walkable map round where the fighting is (rebuilt when the fighting moves)
function cwNav(cx, cz) {
  navBuild(cx, cz, CW_NAV_R);
  CITYWAR.navAt = { x: cx, z: cz };
  CITYWAR.navT = simT;
  if (MASS.nav) {
    MASS.nav.x0 = NAV.x0; MASS.nav.z0 = NAV.z0; MASS.nav.cell = NAV.cell; MASS.nav.w = NAV.w; MASS.nav.h = NAV.w;
    MASS.nav.block = NAV.block; MASS.nav.on = NAV.on;
  }
}
// the centre of the fighting: the FULL units' mean, else the lens
function cwNavFollow() {
  if (simT - CITYWAR.navT < 6) return;
  let x = 0, z = 0, n = 0;
  for (let i = 0; i < men.length; i++) { const m = men[i]; if (m.dead || m.air || m._cvMarker) continue; x += m.pos.x; z += m.pos.z; n++; }        // (a column far away on its road needs no map)
  if (!n) return;
  x /= n; z /= n;
  if (Math.hypot(x - CITYWAR.navAt.x, z - CITYWAR.navAt.z) > CW_NAV_R * 0.55) cwNav(x, z);
  else CITYWAR.navT = simT;
}

/* ---------------------------------------------------------------- the sides
   Two slots ("red", "blue"), each one belligerent: a nation (city/flags.js id)
   and how it treats the player. A third belligerent while two hold the
   field is refused (one war at a time in one theatre). */
function cwSide(key, o) {
  o = o || {};
  for (const t of ["red", "blue"]) if (CITYWAR.sides[t] && CITYWAR.sides[t].key === key) return t;
  for (const t of ["red", "blue"]) {
    if (CITYWAR.sides[t] && cwSideAlive(t)) continue;
    CITYWAR.sides[t] = { key: key, slot: t, nation: o.nation || key, hostile: o.hostile || "never", stars: o.stars || 3, provokedUntil: -1 };
    if (t === "red") SET.nationA = CITYWAR.sides[t].nation; else SET.nationB = CITYWAR.sides[t].nation;
    refreshSides();
    return t;
  }
  return null;
}
function cwSideAlive(t) {
  for (let i = 0; i < CITYWAR.forces.length; i++) { const F = CITYWAR.forces[i]; if (F.slot === t && !F.gone && F.alive > 0) return true; }
  return false;
}
/* WHO ON THIS SIDE IS AFTER YOU. Asked of the forces that stand there now, not of whoever opened the side: the
   country's army at the front lets its President alone, and the platoon of the same army that comes for his chair
   does not (city/dissent.js). While that is on the field the army is not his. */
function cwAfterYou(sd) {
  let any = false, w = false;
  for (let i = 0; i < CITYWAR.forces.length; i++) { const F = CITYWAR.forces[i]; if (F.side !== sd || F.gone || !F.hostile) continue; any = true; if (F.hostile === "always") return "always"; if (F.hostile === "wanted") w = true; }
  return any ? (w ? "wanted" : "never") : sd.hostile;
}
function cwHostile(sd) {
  if (!sd) return false;
  const how = cwAfterYou(sd);
  if (how === "always") return true;
  // (your hands are up: nobody of the state's shoots any more, whatever you did before. city/wayout.js)
  if (CBZ.cityHandsUp && CBZ.cityHandsUp()) return false;
  if (simT < sd.provokedUntil) return true;
  if (how === "wanted") return !!(CBZ.cityStars && CBZ.cityStars() >= sd.stars);
  return false;
}

/* ---------------------------------------------------------------- formation
   A force's place for each body: hulls on the leading line 14 m apart, men
   behind in ranks of ten (3.4 m across, 3.1 m deep). Offsets are laid out
   once (right, back) and turned onto any point and heading. */
function cwLayout(F) {
  const R = CBZ.battleRoster, K = CBZ.unitKit;
  const slots = new Array(F.n);
  let nv = 0, nm = 0;
  for (let j = 0; j < F.n; j++) {
    const id = R.kindAt(F.roster, j);
    const veh = id !== "men" && K && K.kindOf(id) === "vehicle";
    slots[j] = { veh: veh, k: veh ? nv++ : nm++ };
  }
  const vcols = Math.min(6, Math.max(1, nv)), mcols = Math.min(10, Math.max(1, nm));
  const vDepth = nv ? Math.ceil(nv / vcols) * 16 : 0;
  for (let j = 0; j < F.n; j++) {
    const s = slots[j];
    if (s.veh) { const row = (s.k / vcols) | 0, col = s.k % vcols; s.r = (col - (vcols - 1) / 2) * 14; s.b = row * 16; }
    else { const row = (s.k / mcols) | 0, col = s.k % mcols; s.r = (col - (mcols - 1) / 2) * 3.4; s.b = vDepth + row * 3.1; }
  }
  F.slots = slots;
  /* DUG IN (order.dig): a line across the road, not a block of ranks. Every ten men
     a section, five paces from man to man and the next section beside it; every
     other man a body length back; the hulls behind them in the gaps. */
  const secs = Math.max(1, Math.ceil(nm / 10));
  F.line = slots.map(function (s) {
    if (s.veh) { const c = Math.min(6, Math.max(1, nv)), k = s.k % c; return { r: (k - (c - 1) / 2) * 27 + 9, b: 24 + ((s.k / c) | 0) * 18 }; }
    const q = (s.k / 10) | 0, j = s.k % 10;
    return { r: (q - (secs - 1) / 2) * 44 + (j - 4.5) * 4.1 + (q >= secs / 2 ? 4 : -4), b: (j & 1) * 2.2 + ((q * 7) % 3) * 1.6 };
  });
}
function cwPlace(F, j, at, h) {
  const s = (F.order && F.order.dig && F.line || F.slots)[j] || { r: 0, b: 0 };
  const fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
  return { x: at.x + rx * s.r - fx * s.b, z: at.z + rz * s.r - fz * s.b };
}
// the nearest point out of the walls (a golden-angle spiral, the way the
// war room's spawnAt finds one): a hull needs its whole footprint clear
function cwFree(x, z, r) {
  r = r || 0.5;
  const ok = function (px, pz) {
    if (blockedAt(px, pz)) return false;
    if (r > 1.2) {
      const q = r * 0.7;
      if (blockedAt(px + q, pz + q) || blockedAt(px - q, pz + q) || blockedAt(px + q, pz - q) || blockedAt(px - q, pz - q)) return false;
    }
    return true;
  };
  if (ok(x, z)) return { x: x, z: z };
  for (let k = 1; k < 90; k++) {
    const a = k * 2.39996, d = 1.6 * Math.sqrt(k) * Math.max(1, r * 0.6);
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (ok(px, pz)) return { x: px, z: pz };
  }
  return { x: x, z: z };
}
function cwSpawnAt(side, i, r) {
  const seg = segOf(side, i), F = seg && seg.force;
  if (!F) return { x: HOST.cx, z: HOST.cz };
  const p = cwPlace(F, i - seg.from, F.spawnAt, F.heading);
  return cwFree(p.x, p.z, r);
}
function cwHeading(side, i) {
  const seg = segOf(side, i);
  return seg && seg.force ? seg.force.heading : null;
}
// where body i of force F stands for its current order (hold / move / withdraw)
function cwHome(F, i) {
  const o = F.order && F.order.hull || F.order;
  if (!o || !o.at) return null;
  const h = o.heading != null ? o.heading : F.heading;
  const p = cwPlace(F, i - F.from, o.at, h);
  return cwFree(p.x, p.z, F.slots[i - F.from] && F.slots[i - F.from].veh ? 3 : 0.5);
}

/* ---------------------------------------------------------------- forces */
// spec = { id, side, nation, hostile, stars, roster, n, tier, gun, at, heading, order, name }
function cwSpawn(spec) {
  const slot = cwSide(spec.side, spec);
  if (!slot) return null;
  if (!CITYWAR.open) cwOpen(spec.at.x, spec.at.z);
  const R = CBZ.battleRoster;
  const n = R.size(spec.roster, spec.n || 1);
  // a force begins on a squad boundary: its squads are its own
  const from = Math.ceil(CITYWAR.next[slot] / 10) * 10;
  CITYWAR.next[slot] = from + n;
  const F = {
    id: spec.id || ("force" + (++CITYWAR.seq)), name: spec.name || null, slot: slot, side: CITYWAR.sides[slot], hostile: spec.hostile || "never",
    roster: spec.roster, from: from, n: n, tier: spec.tier || "elite", gun: spec.gun || "carbine",
    spawnAt: { x: spec.at.x, z: spec.at.z }, heading: spec.heading != null ? spec.heading : 0,
    order: null, rows: [], gone: false, alive: n, vehicles: 0, dead: 0, fled: 0, routed: 0,
    contact: false, arrived: false, cx: spec.at.x, cz: spec.at.z, born: simT,
    nMen: 0, men: 0, killed: 0, hullsDead: 0, fledFull: 0, rowSet: new Set(),
  };
  for (let j = 0; j < n; j++) if (R.kindAt(spec.roster, j) === "men") F.nMen++;
  F.homeOf = function (i) { return cwHome(F, i); };
  cwLayout(F);
  F.order = cwOrderRec(F, spec.order || { type: "hold", at: spec.at, heading: F.heading });
  /* FRESH TROOPS ARE A FRESH ARMY. The sim keeps one morale per side (the
     war room fights one battle); in the city a side fights many, minutes and
     kilometres apart. A force that arrives rebases its side's books on what
     is still standing: the losses of a fight that is over do not break men
     who were not in it. */
  const AR = ARMY[slot];
  if (AR) { AR.p0 = AR.pNow; AR.men0 = AR.alive; AR.broken = false; AR.shock = 0; AR.morale = 1; AR.noFightT = 0; AR.lastman = false; }
  SPAWN_BOOK[slot].push({ from: from, n: n, roster: spec.roster, tier: F.tier, gun: F.gun, force: F });
  SET[slot === "red" ? "redN" : "blueN"] = CITYWAR.next[slot];
  CITYWAR.forces.push(F);
  CITYWAR.byId.set(F.id, F);
  const m0 = men.length;
  if (MASS.on) F.rows = MASS.addRows(slot, from, n);
  else for (let j = 0; j < n; j++) spawnOne(slot, from + j);   // no tier sim: every body FULL
  for (let j = 0; j < F.rows.length; j++) F.rowSet.add(F.rows[j]);
  MASS.orderRows(F.rows, F.order, function (r, i) { return F.homeOf(i); });
  // the FULL units it brought (hulls, the men on foot beside them): on the
  // army's books now, so morale.js never mistakes the field for a new war
  for (let k = m0; k < men.length; k++) {
    const m = men[k];
    if (!m._mc && ARMY[m.team]) { m._mc = 1; m._mw = manWeight(m); ARMY[m.team].p0 += m._mw; ARMY[m.team].men0++; }
  }
  cwBook(true);
  return F;
}
function cwOrderRec(F, o) {
  const at = o.at ? { x: o.at.x, z: o.at.z } : { x: F.cx, z: F.cz };
  let h = o.heading;
  if (h == null) {
    const dx = at.x - F.cx, dz = at.z - F.cz;
    h = Math.hypot(dx, dz) > 4 ? Math.atan2(dx, dz) : F.heading;
  }
  return { type: o.type || "hold", at: at, heading: h, face: o.face || null, dig: !!(o.dig && (o.type || "hold") === "hold"), keep: o.keep || 0, hull: o.hull ? cwOrderRec(F, o.hull) : null, t: simT };
}
function cwOrder(F, o) {
  if (!F || F.gone) return false;
  F.order = cwOrderRec(F, o || {});
  F.arrived = false;
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (m.force !== F) continue;
    // (men who press a man leave their vehicles behind them: those have an order of their own)
    m.order = m.vehicle && F.order.hull ? F.order.hull : F.order;
    if (F.order.type !== "attack" && (F.order.type !== "press" || m.vehicle)) { const h = F.homeOf(m.i); if (h) m.home = h; }
    m.thinkAt = simT;
  }
  MASS.orderRows(F.rows, F.order, function (r, i) { return F.homeOf(i); });
  // the squad brain forgets where it held (core/tactics.js caches the anchor)
  const BT = CBZ.battleTactics;
  if (BT && BT.squads) {
    for (let q = (F.from / 10) | 0; q <= ((F.from + F.n - 1) / 10 | 0); q++) {
      const S = BT.squads.get(F.slot + ":" + q);
      if (S) { S.holdAnchor = null; S.anchor = null; S.fellBack = false; S.postsDirty = true; S.tickAt = simT; }
    }
  }
  return true;
}
// a force off the map: rows freed, rigs and hulls dropped, its seats emptied
function cwDisband(F) {
  if (!F || F.gone) return false;
  F.gone = true;
  MASS.removeRows(F.rows);
  F.rows = [];
  for (let i = men.length - 1; i >= 0; i--) {
    const m = men[i];
    if (m.force !== F) continue;
    men.splice(i, 1);
    cwDrop(m);
  }
  const L = SPAWN_BOOK[F.slot];
  const k = L.findIndex(function (s) { return s.force === F; });
  if (k >= 0) L.splice(k, 1);
  CITYWAR.byId.delete(F.id);
  const j = CITYWAR.forces.indexOf(F);
  if (j >= 0) CITYWAR.forces.splice(j, 1);
  cwBook(true);
  return true;
}
function cwDrop(m) {
  const sq = squads[m.team] && squads[m.team][m.sq];
  if (sq) { const k = sq.indexOf(m); if (k >= 0) sq.splice(k, 1); }
  if (m.seats) for (let s = 0; s < m.seats.length; s++) { const c = m.seats[s].man; if (c && c.group) STUDIO.drop(c.group); }
  if (m.row != null && m.row >= 0) { STORE.free(m.row); m.row = null; }
  if (m.group) STUDIO.drop(m.group);
  m.dead = true; m.armyUnit = false;
}

/* ---------------------------------------------------------------- the player */
const CW_YOU = {
  hostActor: true, team: "city", id: "you", i: -1, pos: new THREE.Vector3(), yaw: 0, heading: 0, h: 0, speed: 0,
  stance: "stand", hp: 100, maxHp: 200, dead: false, fled: false, downed: false, routed: false, beast: false, vehicle: false,
  air: false, armed: true, fists: false, launcher: false, rad: 0.45, eyeH: 1.62, losY: 1.35, aimY: 1.28, headY: 1.62,
  coverK: 1, supp: 0, kills: 0, name: "you",
  seenR: 1e9,             // m: from how far off they make you out (the light on you, city/armyhunt.js seenFrom); five times a second
  seenT: 0,
  hurt: function (dmg, imp) {
    if (!CBZ.cityHurtPlayer || CW_YOU.dead) return;
    const by = imp && imp.by;
    // ONE PERSON IS NOT A PLATOON (city/armyhunt.js hit): on foot, what lands on
    // you is measured on the city's own scale; in a hull the hull answers
    const measured = !CW_YOU.vehicle && !!(CBZ.armyEyes && CBZ.armyEyes.hit);
    if (measured) { dmg = CBZ.armyEyes.hit(dmg, imp, by); if (!(dmg > 0)) return; }
    const isBlast = !!(imp && (imp.cause === "bomb" || imp.kind === "blast"));
    // (what the round is worth against plate goes with it: city/militaryvehicles.js cityVehicleArmorHit)
    const hitInfo = { origin:imp?.origin, point:imp?.at, shotKind:imp?.shotKind, replay:imp?.replay,
      kind: isBlast ? "blast" : "bullet", pen: imp && imp.pen, threat: CW_YOU.vehicle && imp && CBZ.vehicleDrive ? CBZ.vehicleDrive.threatOf(imp, by) : null };
    try {
      CBZ.cityHurtPlayer(dmg, by && by.pos ? by.pos.x : CW_YOU.pos.x, by && by.pos ? by.pos.z : CW_YOU.pos.z,
        // (on foot the round in the head is in the number already, armyhunt.js hit: said
        // again it took another 72 of 200 past every limit, five times in three seconds)
        isBlast ? "caught in an explosion" : "shot by a soldier", !!(imp && imp.headshot) && !measured, by && by.pos ? by : "a soldier", false, hitInfo);
    } catch (e) {}
  },
};
// The realm runs on the host. Keep stable target records so a soldier
// tracking a guest never transfers a shot to the host or a different guest.
const cwGuests = new Map();
function cwSyncGuests() {
  for (const T of cwGuests.values()) T.dead = true;
  for (const q of CBZ.netFugitives?.() || []) {
    const r = q.actor;
    if (q.wanted < 5 || !r?.pos || r.dead || r.loading ||
        (CBZ.landAt?.(q.x, q.z) || "republic") !== "republic") continue;
    let T = cwGuests.get(q.id);
    if (!T) {
      T = { ...CW_YOU, id: "guest:" + q.id, name: r.name, pos: new THREE.Vector3(),
        vehicle: false, def: null, rad: .45, seenR: 1e9, aimY: 1.28, eyeH: 1.62, losY: 1.35, headY: 1.62,
        hurt(dmg, imp) {
          if (T.dead || T.remote.dead || CBZ.netWanted?.(q.id) < 5) return;
          const a = imp?.by?.pos || T.pos;
          T.remote.netHurt?.(dmg, a.x, a.z, "shot by soldier", {...imp,nation:CITYWAR.sides[imp?.by?.team]?.nation});
        }
      };
      cwGuests.set(q.id, T);
    }
    T.remote=r; T.dead=false; T.hp=r.hp||100; T.stance=r.crouch?"crouch":"stand";
    T.pos.set(q.x, r.pos.y || 0, q.z);
  }
  for (const [id,T] of cwGuests) if (T.dead) cwGuests.delete(id);
}
function cwYouSync() {
  cwSyncGuests();
  const P = CBZ.player;
  if (!P || !P.pos) { CW_YOU.dead = true; return; }
  CW_YOU.pos.set(P.pos.x, P.pos.y, P.pos.z);
  CW_YOU.dead = !!P.dead;
  CW_YOU.hp = P.hp; CW_YOU.maxHp = P.maxHp || 200;
  CW_YOU.speed = P.speed || 0;
  if (CBZ.armyEyes && CBZ.armyEyes.seenFrom && !(Math.abs(simT - CW_YOU.seenT) < 0.2)) { CW_YOU.seenT = simT; try { CW_YOU.seenR = CBZ.armyEyes.seenFrom(); } catch (e) { CW_YOU.seenR = 1e9; } }
  const arm = CBZ.cityArmorProtection ? CBZ.cityArmorProtection() : null;
  if (arm && arm.rec) {
    CW_YOU.vehicle = true;
    CW_YOU.def = arm.def || { stats: { armour: arm.armour || { front: 600, side: 100, rear: 50, top: 40 } } };
    CW_YOU.rad = Math.max(arm.rec.footW || 3, arm.rec.footL || 5) * 0.45;
    CW_YOU.yaw = CW_YOU.heading = CW_YOU.h = arm.rec.heading || 0;
    CW_YOU.stance = "stand";
    CW_YOU.losY = 2.0; CW_YOU.aimY = 1.4; CW_YOU.eyeH = 2.1; CW_YOU.headY = 2.2;
    return;
  }
  CW_YOU.vehicle = false;
  CW_YOU.def = null;
  CW_YOU.rad = 0.45;
  const g = CBZ.playerChar && CBZ.playerChar.group;
  if (g) { CW_YOU.yaw = CW_YOU.heading = CW_YOU.h = g.rotation.y; }
  CW_YOU.stance = P.crouch ? "crouch" : "stand";
  CW_YOU.losY = P.crouch ? 0.87 : 1.35; CW_YOU.aimY = P.crouch ? 0.83 : 1.28; CW_YOU.eyeH = P.crouch ? 0.98 : 1.62; CW_YOU.headY = P.crouch ? 1.02 : 1.62;
}
// HOST.targets: the player, for a side that is hostile to him
function cwTargets(m, range, out, spot) {
  if (!CITYWAR.youOn) return;
  const side = CITYWAR.sides[m.team];
  if (cwGuests.size && side && cwAfterYou(side) === "wanted") {
    for (const guest of cwGuests.values()) cwTarget(m, range, out, spot, guest);
  }
  if (!CW_YOU.dead && cwHostile(side)) cwTarget(m, range, out, spot, CW_YOU);
}
function cwTarget(m, range, out, spot, Y) {
  const dx = Y.pos.x - m.pos.x, dz = Y.pos.z - m.pos.z, d2 = dx * dx + dz * dz;
  if (d2 > range * range) return;
  if (range < 1e6 && Y.seenR < 1e8 && d2 > Y.seenR * Y.seenR) return;      // (the infantry's book asks with ten million: its own eye decides, core/infantry.js hostSee)
  if (spot && CBZ.brain && CBZ.brain.perception && !CBZ.brain.perception.sees(m, Y, spot)) return;
  out.push(Y, d2);
}
/* the player's round on a soldier (systems/fpsmode.js cityGunHit): the sim's
   own funnel, his kit answering (raw: the gun already priced head and limb),
   and the side he shot at is his enemy for the next two minutes */
function cwShot(a, dmg, hit, w) {
  if (!a || a.dead) return { head: false, down: false, dmg: 0 };
  const head = !!(hit && hit.head), was = !!a.dead;
  hurtMan(a, dmg, { kind: "bullet", wid: w && w.key, zone: head ? "head" : "torso", headshot: head, raw: true,
    by: CW_YOU, cause: "gun", fromX: CW_YOU.pos.x, fromZ: CW_YOU.pos.z });
  const sd = CITYWAR.sides[a.team], V = CBZ.warVolunteer;
  // (one of the men he stands in line with: a stray round is shouted at, not answered. A dead one is)
  if (sd && !(V && !a.dead && V.side && V.side() === sd.nation)) sd.provokedUntil = simT + 120;
  if (sd && !a.vehicle) cwEmit("yours", null, { nation: sd.nation, dead: a.dead && !was });        // (who keeps a count of him: city/warvolunteer.js)
  if (CBZ.cityAlarm && CBZ.city) { try { CBZ.cityAlarm(a.pos.x, a.pos.z, 16, 1, CBZ.city.playerActor); } catch (e) {} }
  return { head: head, down: !!a.dead, dmg: dmg };
}
/* a detonation in the city (crashfx applyBlastDamage): the sim's own blast on
   the FULL bodies and hulls, the tier sim's on the rows */
function cwBlast(x, z, R, power, o) {
  if (!CITYWAR.open) return 0;
  o = o || {};
  const y = HOST.groundAt(x, z) + 1;
  const n = blastBodies(x, y, z, R, power, { by: o.byPlayer ? CW_YOU : null, cause: o.cause || "explosion" });
  if (o.byPlayer) for (const t of ["red", "blue"]) {
    const sd = CITYWAR.sides[t];
    if (sd && cwNearSide(t, x, z, R * 2)) sd.provokedUntil = simT + 120;
  }
  MASS.blast(x, z, R, null);
  return n;
}
/* running over soldiers (city/militaryvehicles.js tank tracks + city/vehicles.js
   cars): oriented-box hit test against full-rig battle infantry (and any nearby
   unpromoted MASS rows), applying realistic vehicle crush damage, ragdoll fling,
   blood smear, and side provocation. Heavy tracked armor (tanks/IFVs/APCs)
   crushes soldiers effortlessly even at low crawl speeds (>= 0.9 m/s). */
function cwRunOver(x, z, heading, halfW, halfL, speed, opts) {
  if (!CITYWAR.open) return 0;
  opts = opts || {};
  const heavy = !!opts.heavy;
  const sp = Math.abs(speed || 0);
  const minSpd = heavy ? 0.85 : 3.2;
  if (sp < minSpd && !opts.pivoting) return 0;
  const fx = Math.sin(heading || 0), fz = Math.cos(heading || 0);
  const rx = fz, rz = -fx;
  const hw = Math.max(1.0, (halfW || 1.4) + 0.38);
  const hl = Math.max(1.5, (halfL || 2.4) + 0.42);
  const maxR = Math.hypot(hw, hl) + 0.6;
  const maxR2 = maxR * maxR;
  const nowT = simT;
  const lethalSpd = heavy ? 1.15 : 8.5;
  const sgn = (speed || 0) < 0 ? -1 : 1;
  let hits = 0;
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (!m || m.dead || m.vehicle || m.inVeh || !m.pos) continue;
    const dx = m.pos.x - x, dz = m.pos.z - z;
    if (dx * dx + dz * dz > maxR2) continue;
    const along = dx * fx + dz * fz;
    const lat = dx * rx + dz * rz;
    if (Math.abs(along) > hl || Math.abs(lat) > hw) continue;
    if ((m._vehHitT || -9) > nowT) continue;
    m._vehHitT = nowT + 0.7;
    const isLethal = sp >= lethalSpd || (heavy && opts.pivoting);
    const dmg = isLethal ? 999 : Math.round(24 + sp * 6);
    const side = lat >= 0 ? 1 : -1;
    const pushSp = Math.max(heavy ? 5.5 : 3.5, sp * (heavy ? 0.9 : 0.75));
    const dvx = fx * sgn * pushSp + rx * side * (heavy ? 2.4 : 1.6);
    const dvz = fz * sgn * pushSp + rz * side * (heavy ? 2.4 : 1.6);
    hurtMan(m, dmg, {
      by: opts.byPlayer ? CW_YOU : null,
      cause: "run over",
      kind: "impact",
      raw: true,
      J: (heavy ? 1800 : 750) + sp * (heavy ? 220 : 90),
      dvx: dvx, dvz: dvz,
      fromX: x, fromZ: z,
    });
    if (opts.byPlayer) {
      const sd = CITYWAR.sides[m.team];
      if (sd) { sd.provokedUntil = simT + 120; cwEmit("yours", null, { nation: sd.nation, dead: !!m.dead }); }
    }
    if (m.dead && CBZ.gore) {
      try {
        CBZ.gore(m.pos.x, (m.pos.y || 0) + 0.45, m.pos.z, {
          dir: { x: fx * sgn, z: fz * sgn },
          amount: heavy ? 1.15 : 0.85,
          smear: true, smearLen: heavy ? 4.5 : 3.0,
          cause: "run over", lens: false,
        });
      } catch (e) {}
    }
    hits++;
  }
  // Catch any unpromoted instanced MASS rows inside the hull footprint
  if (STORE && STORE.cols && STORE.cols.life && (sp >= lethalSpd || (heavy && opts.pivoting))) {
    const C = STORE.cols;
    for (let k = 0; k < CITYWAR.forces.length; k++) {
      const F = CITYWAR.forces[k];
      for (let j = 0; j < F.rows.length; j++) {
        const r = F.rows[j];
        const l = C.life[r];
        if (l !== 1 && l !== 2) continue;
        if (C.tier && C.tier[r] === 0) continue; // tier-0 rows are represented in men[] above
        const dx = C.x[r] - x, dz = C.z[r] - z;
        if (dx * dx + dz * dz > maxR2) continue;
        const along = dx * fx + dz * fz;
        const lat = dx * rx + dz * rz;
        if (Math.abs(along) <= hl && Math.abs(lat) <= hw) {
          MASS.blast(C.x[r], C.z[r], 1.2, null);
          hits++;
        }
      }
    }
  }
  return hits;
}
function cwNearSide(t, x, z, r) {
  for (let i = 0; i < men.length; i++) { const m = men[i]; if (m.team === t && !m.dead && Math.hypot(m.pos.x - x, m.pos.z - z) < r) return true; }
  return false;
}

/* ---------------------------------------------------------------- the books
   What each force has left, where it is, and what happened to it (the bus);
   the soldiers the city's guns can hit (CBZ.cityArmy). */
const CW_EVENTS = [];
function cwEmit(type, F, data) { CW_EVENTS.push({ type: type, force: F ? F.id : null, data: data || null, t: simT }); }
function cwBook(now) {
  if (!now && simT - CITYWAR.bookT < 0.5) return;
  CITYWAR.bookT = simT;
  const C = STORE.cols;
  for (let k = 0; k < CITYWAR.forces.length; k++) {
    const F = CITYWAR.forces[k];
    /* EVERY MAN ON THE ROSTER IS STANDING, DEAD OR GONE. The men in the hulls are
       in no list while they ride (vehicles.js vehStow), and a crew has no row of
       its own: a column of sixty stood on the books as nine, and nobody who died
       in a Bradley was ever counted. The riders are read off the seats, and who
       is neither standing nor fled is dead. */
    let men0 = 0, fled = 0, routed = 0, hullsDead = 0, x = 0, z = 0, nx = 0, veh = 0, contact = false;
    for (let j = 0; j < F.rows.length; j++) {
      const r = F.rows[j], l = C.life[r];
      if (l === 1 || l === 2) { men0++; x += C.x[r]; z += C.z[r]; nx++; if (l === 2) routed++; if (C.tier[r] !== 0 && C.tgt && C.tgt[r] >= 0) contact = true; }
      else if (l === 3) fled++;
    }
    for (let i = 0; i < men.length; i++) {
      const m = men[i];
      if (m.force !== F) continue;
      // in contact: he has somebody in sight (a crew that only knows where they are is not)
      if (m.tgt && !m.tgt.dead && !m.dead && (m.vehicle ? m.sees : (m.losBadT || 0) < 1)) contact = true;
      if (m.vehicle) {
        if (m.dead) { hullsDead++; continue; }
        veh++; x += m.pos.x; z += m.pos.z; nx++;
        for (let q = 0; q < m.seats.length; q++) { const p = m.seats[q].man; if (p && !p.dead) { men0++; x += m.pos.x; z += m.pos.z; nx++; } }
        continue;
      }
      if (F.rowSet.has(m.row)) continue;                              // counted as a row
      if (m.fled) { if (!m._fledBook) { m._fledBook = true; F.fledFull++; } continue; }
      if (m.dead) continue;
      men0++; if (m.routed) routed++;
      x += m.pos.x; z += m.pos.z; nx++;
    }
    if (nx) { F.cx = x / nx; F.cz = z / nx; }
    const was = F.alive;
    fled += F.fledFull;
    if (men0 > F.nMen && !F._tooMany) { F._tooMany = true; console.error("[army] " + F.id + ": " + men0 + " men on the field, " + F.nMen + " were sent"); }
    F.men = men0; F.killed = Math.max(0, F.nMen - men0 - fled); F.hullsDead = Math.max(F.hullsDead, hullsDead);
    F.alive = men0 + veh; F.vehicles = veh; F.dead = F.killed + F.hullsDead; F.fled = fled; F.routed = routed;
    if (contact && !F.contact) cwEmit("contact", F);
    F.contact = contact;
    if (was > 0 && F.alive === 0) cwEmit("destroyed", F);
    if (F.alive > 0 && routed > F.alive * 0.5 && !F._routedSaid) { F._routedSaid = true; cwEmit("routed", F); }
    if (F.order && F.order.type !== "attack" && F.order.type !== "press" && !F.arrived && nx && Math.hypot(F.cx - F.order.at.x, F.cz - F.order.at.z) < 22) {
      F.arrived = true; cwEmit("arrived", F);
    }
  }
}
function cwListSync() {
  if (simT - CITYWAR.listT < 0.2) return;
  CITYWAR.listT = simT;
  const L = CITYWAR.list;
  L.length = 0;
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (m.dead || m.vehicle || m.inVeh || !m.group || m.group.visible === false) continue;
    m.armyUnit = true;
    if (m.puppet) cwDoes(m);
    L.push(m);
  }
}
/* WHAT HIS SQUAD IS DOING, for whoever only sees the body (city/armyhunt.js: what they call out). A man the
   full mind thinks for has it on him (m.sqd, core/tactics.js); one of the infantry's book has it here. */
const DOES = ["march", "fight", "fight", "bound", "bound", "hold", "fallback", "gone", "bound", "flank"];
function cwDoes(m) {
  const SQ = MASS.I && MASS.I.squads, C = STORE && STORE.cols, q = C && C.sqd && m.row != null ? C.sqd[m.row] : -1, d = m.does || (m.does = {}); if (!SQ || q < 0) { m.does = null; return; }
  const s = C.slot ? C.slot[m.row] : 0; d.key = "row" + q; d.task = DOES[SQ.task[q]] || "fight"; d.mover = SQ.bound[q] === 2 ? 2 : 1; d.ft = s <= 4 ? 1 : 2;
}

// the head of the column this helicopter came with, while it is on the road (vehicles.js stepRotor)
function cwEscort(u) {
  const F = u.force; if (!F) return null;
  if (F.escT == null || simT - F.escT > 0.4) {
    F.escT = simT; F.esc = null;
    for (let i = 0; i < men.length; i++) { const m = men[i]; if (m.force === F && m.vehicle && !m.air && !m.dead && m.cv) { const e = CBZ.convoy && CBZ.convoy.member ? CBZ.convoy.member(m) : null; if (!e || e.m.k === 0 || !F.esc) F.esc = m; if (e && e.m.k === 0) break; } }
  }
  const L = F.esc; return L && !L.dead && L.cv ? { x: L.pos.x, z: L.pos.z, h: L.h } : null;
}

/* WHERE THE WALLS ARE WANTED (mass.js WALLS): the middle of the men who stand within a
   hundred and thirty metres of the one nearest to you, and you with them when you are
   among them. A second fight at the other end of the world has none till you come near. */
const CWW = { t: -9, x: 0, z: 0, on: false };
function cwWalls() {
  if (!MASS.walls || !MASS.walls.K) return;
  if (simT - CWW.t > 0.5 || simT < CWW.t) {
    CWW.t = simT;
    const P = CBZ.player && CBZ.player.pos, cp = CBZ.camera && CBZ.camera.position, ex = P ? P.x : cp ? cp.x : 0, ez = P ? P.z : cp ? cp.z : 0;
    const C = STORE.cols; let bx = 0, bz = 0, bd = 900 * 900; CWW.on = false;
    const look = function (f) {
      for (let k = 0; k < CITYWAR.forces.length; k++) { const F = CITYWAR.forces[k]; if (F.gone) continue; for (let j = 0; j < F.rows.length; j++) { const r = F.rows[j]; if (C.life[r] === 1 || C.life[r] === 2) f(C.x[r], C.z[r]); } }
    };
    look(function (x, z) { const d = (x - ex) * (x - ex) + (z - ez) * (z - ez); if (d < bd) { bd = d; bx = x; bz = z; CWW.on = true; } });
    if (CWW.on) {
      let x = 0, z = 0, n = 0;
      look(function (a, b) { if ((a - bx) * (a - bx) + (b - bz) * (b - bz) < 130 * 130) { x += a; z += b; n++; } });
      if (Math.hypot(ex - bx, ez - bz) < 130) { x += ex * Math.max(1, n * 0.5); z += ez * Math.max(1, n * 0.5); n += Math.max(1, n * 0.5); }
      CWW.x = x / n; CWW.z = z / n;
    }
  }
  if (CWW.on) MASS.wallsStep(CWW.x, CWW.z, CBZ.battleLod && CBZ.battleLod.device() === "phone" ? (CWW.k = !CWW.k) ? 1 : 0 : 3);
}
/* ---------------------------------------------------------------- the clock */
/* THE CARS IN THEIR WAY: over them or into them, as your own tank does it (city/overrun.js), for every hull that
   moves and that you could see do it. */
const _sh = { pos: null, heading: 0, v: 0, w: 0, kg: 0, W: 3, L: 6, tracked: false, self: null, own: false, ride: null }, hulls = []; let hullT = 0;
function cwCars(dt) {
  const O = CBZ.overrun; if (!O) return;
  if ((hullT -= dt) <= 0) {
    hullT = 0.2; hulls.length = 0; const c = CBZ.camera && CBZ.camera.position;
    for (let i = 0; i < men.length; i++) { const u = men[i]; if (u.vehicle && !u.air && !u.dead && (!c || Math.hypot(u.pos.x - c.x, u.pos.z - c.z) < 320)) hulls.push(u); }
  }
  for (let i = 0; i < hulls.length; i++) {
    const u = hulls[i], H = _sh; if (u.dead || (Math.abs(u.ds.v) < 0.4 && !(u._ride && u._ride.up))) continue;
    H.pos = u.pos; H.heading = u.h; H.v = u.ds.v; H.w = u.ds.w || 0; H.kg = u._mass || 10000; H.W = u.vwid * 2; H.L = u.vlen * 2; H.tracked = !!u.def && u.def.drive === "tracked"; H.self = u; H.ride = u._ride || null;
    try { u._ride = O.step(H, dt); } catch (e) { continue; } u.ds.v = H.v;
    if (u._ride.up) { u.pos.y = u.ds.y - (u._sink || 0); u.group.rotation.set(-u.ds.pitch, u.h, -u.ds.roll); O.lay(u.group, u._ride); }
  }
}
function cwFrame(dt) {
  if (!CITYWAR.open || !(dt > 0)) return;
  dt = Math.min(dt, 0.25);
  cwYouSync();
  cwWalls();
  const sub = Math.min(6, Math.max(1, Math.ceil(dt / 0.055)));
  const sdt = dt / sub;
  for (let s = 0; s < sub; s++) {
    simT += sdt;
    simSubStep(sdt);
  }
  if (sinking.length) stepSinking(dt);
  cwCars(dt);
  animFrame(dt, dt);
  cwNavFollow();
  cwBook(false);
  cwListSync();
}

function cwAudit() {
  return {
    open: CITYWAR.open, simT: Math.round(simT * 10) / 10, men: men.length, rows: STORE ? STORE.rows : 0,
    sides: { red: CITYWAR.sides.red && CITYWAR.sides.red.key, blue: CITYWAR.sides.blue && CITYWAR.sides.blue.key },
    forces: CITYWAR.forces.map(function (F) {
      return { id: F.id, side: F.side.key, n: F.n, alive: F.alive, dead: F.dead, fled: F.fled, vehicles: F.vehicles,
        order: F.order && F.order.type, x: Math.round(F.cx), z: Math.round(F.cz), contact: F.contact };
    }),
    nav: NAV.on ? { at: CITYWAR.navAt, blocked: NAV.blocked } : null,
    walls: MASS.walls && MASS.walls.K ? { at: MASS.walls.at, tiles: MASS.walls.tiles, ms: Math.round(MASS.walls.ms * 10) / 10, worst: Math.round(MASS.walls.max * 10) / 10, ways: FOOT.solves, waysMs: Math.round(FOOT.ms * 10) / 10 } : null,
    mass: MASS.audit(), arms: CBZ.battleArms && CBZ.battleArms.audit ? CBZ.battleArms.audit() : null,
  };
}

const REALM_EXPORT = {
  open: cwOpen, frame: cwFrame, spawn: cwSpawn, order: cwOrder, disband: cwDisband,
  shot: cwShot, blast: cwBlast, runOver: cwRunOver, audit: cwAudit,
  force: function (id) { return CITYWAR.byId.get(id) || null; },
  forces: function () { return CITYWAR.forces; },
  events: function () { const e = CW_EVENTS.slice(); CW_EVENTS.length = 0; return e; },
  list: function () { return CITYWAR.list; },
  // the nearest dead soldier still lying whole within r of (x, z), clothes
  // on (city/interact.js: Strip, outfits.js corpse swap)
  corpseNear: function (x, z, r) {
    let best = null, bd = r * r;
    for (let i = 0; i < corpses.length; i++) {
      const m = corpses[i];
      if (!m || m.beast || m._clothesTaken || !m.char || !m.pos || !m.group || m.group.visible === false || !m.group.parent) continue;
      const dx = m.pos.x - x, dz = m.pos.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  },
  you: function (on) { if (on != null) CITYWAR.youOn = !!on; return CITYWAR.youOn; },
  // every man of a force as he lies: { x, z, post 0 stand / 1 knee / 2 flat, down, h, r (his row) | m (his body) }
  bodies: function (F) {
    const out = [], C = STORE && STORE.cols; if (!F || !C) return out;
    for (let j = 0; j < F.rows.length; j++) { const r = F.rows[j]; if (C.life[r] === 1 || C.life[r] === 2) out.push({ x: C.x[r], z: C.z[r], post: C.post ? C.post[r] : 0, down: !!(C.down && C.down[r]), r: r, m: STORE.ref[r] || null }); }
    for (let i = 0; i < men.length; i++) { const m = men[i]; if (m.force === F && !m.vehicle && !m.dead && !m.fled && !F.rowSet.has(m.row)) out.push({ x: m.pos.x, z: m.pos.z, post: m.stance === "prone" ? 2 : m.stance === "crouch" ? 1 : 0, down: !!m.downed, r: -1, m: m }); }
    return out;
  },
  // a wounded man carried off the field (city/frontcamp.js): out of the fight, alive, not one of its dead
  evacuate: function (F, b) {
    if (!F || !b || !b.down) return false;
    if (b.r >= 0) { const k = F.rows.indexOf(b.r); if (k < 0 || STORE.cols.life[b.r] === 4) return false; F.rows.splice(k, 1); F.rowSet.delete(b.r); MASS.removeRows([b.r]); }
    else { const i = men.indexOf(b.m); if (i < 0 || b.m.dead) return false; men.splice(i, 1); cwDrop(b.m); }
    F.fledFull++; cwBook(true);
    return true;
  },
  units: function (F) { const out = []; for (let i = 0; i < men.length; i++) if (men[i].force === F) out.push(men[i]); return out; },
  sides: CITYWAR.sides,
  get simT() { return simT; },
  get men() { return men; },
};
