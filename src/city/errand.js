/* ============================================================
   city/errand.js — SOMEBODY OFF THE STREET ON AN ERRAND OF OURS.

   Two files send ordinary people into shops: city/customers.js (they buy
   something) and city/chase.js (they rob it). What both need lives here once:
   who may be asked, where a shop's door, floor and counter are, and how a
   body is walked there on the city's own mover.

     CBZ.cityErrand.fit(p)            may this person be borrowed right now
     CBZ.cityErrand.wayIn(lot)        { out, door, inside, counter, nx, nz }
     CBZ.cityErrand.go(p, x, z, run)  walk (or run) there, routed round walls
     CBZ.cityErrand.through(p, q, v, way)  a straight line at v m/s: a doorway
     CBZ.cityErrand.stand(p)          stop where he is
     CBZ.cityErrand.free(p)           his life is his own again

   A borrowed body is ped.controlled with _navOk: his own brain leaves him
   alone (city/peds.js) and city/pednav.js still routes him. THE DOORWAY is
   the one leg that is not routed: the navigator reads a shut shop door as
   wall and takes him round the block, so he walks it on ped.moveOrder, and
   the leaf swings for him as it does for anybody.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // (crowd: a figure of the street crowd will do as well; whoever takes one keeps it, peds.js cityPersonWake)
  function fit(p, crowd) {
    return !!(p && p.pos && p.group && !p.dead && !(p.ko > 0) && !p.child && !p.isPlayer && !p.vendor && !p.staffPost && !p.gang && !p.faction && !p.inCar &&
      !p.companion && !p.controlled && !p.recruited && !p.restraint && !p.rage && !p._parked && !p._vip && !p.isBoss && !p.frontierMayor && !p._occupySrc &&
      // (somebody walks him already: a rich man with his guard, a principal's own, a man in another scene. The tycoon who was to rob the
      // jeweller stood on the spot between two files that each moved him, twice of two times)
      !p._milli && !p._milliGuard && !p._vipGuard && !p._protUnit && !p._powerOf && !p._nightJob && !p._scene && !p._op && !p._ladder && !p._killer && !p._motelGuest && !p._clubLine && !p._boardOwn && (crowd || !p._crowd) && !p._mob && !p._thief &&
      p.kind === "civilian" && p.state !== "sit" && p.state !== "flee" && !(p.npcWanted > 0) && !(p.alarmed > 0) && !p.hostage && !p.vagrant && !p.moveOrder && !(p.enterT > 0));
  }
  function toward(a, b, m) { const L = Math.hypot(a.x - b.x, a.z - b.z) || 1; return { x: a.x + (b.x - a.x) / L * m, z: a.z + (b.z - a.z) / L * m }; }

  function wayIn(lot) {
    const b = lot && lot.building, N = CBZ.cityNav;
    if (!b) return null; if (CBZ.getOut && CBZ.getOut.on(lot) && !CBZ.getOut.busy) return null;      // (no one goes into a house on fire)
    let d = null;
    try { d = !b.motelOf && !b.fuelStation && N && N.doorFor ? N.doorFor(lot) : null; } catch (e) { d = null; }
    if (!d || d.nx == null) d = b.door;
    if (!d || d.x == null) return null;
    // which way is in: toward the counter, whatever sign the door's normal was written with
    const v = b.vendorSpot || { x: lot.cx, z: lot.cz }, L = Math.hypot(d.nx || 0, d.nz || 0) || 1;
    let nx = (d.nx || 0) / L, nz = (d.nz || 0) / L;
    if (!nx && !nz) nx = 1;
    const outside = (v.x - d.x) * nx + (v.z - d.z) * nz < 0;
    if (outside) { nx = -nx; nz = -nz; }
    /* WHERE THE WALL IS. The mainland writes a door as a point 1.6 m inside it,
       a town as one 1.6 m outside, a motel as its office's: the wall itself is
       the shell's own face, and the way through it is a straight line. A
       filling station is the exception: its shop stands at the back of the
       forecourt, so its wall is 1.6 m from the point, on the side the normal
       says (a mainland normal points in, a town's out). */
    const M = b.motelOf, wd = M && M.office ? M.office.door : null, cx = b.ox != null ? b.ox : lot.cx, cz = b.oz != null ? b.oz : lot.cz;
    const half = Math.abs(nx) > 0.5 ? (b.w || lot.w || 14) / 2 : (b.d || lot.d || 14) / 2;
    const t = b.fuelStation ? (outside ? 1.6 : -1.6) : (cx - nx * half - d.x) * nx + (cz - nz * half - d.z) * nz;
    const wall = wd ? { x: wd.x, z: wd.z } : { x: d.x + nx * t, z: d.z + nz * t };
    const at = function (m) { return { x: wall.x + nx * m, z: wall.z + nz * m }; };
    return { out: at(-2.6), door: wall, inside: at(1.9), counter: b.counterFront || (b.vendorSpot ? toward(v, at(1.8), 1.9) : at(3)), nx: nx, nz: nz };
  }

  // he was shot and is shooting back: whatever he was sent for is over (peds.js cityShotBack)
  const shooting = (p) => !!(p.rage && !p.rage.dead && CBZ.cityHitLately && CBZ.cityHitLately(p));
  function hold(p) { if (shooting(p)) return free(p); p._keepThrough = false; p.controlled = true; p._navOk = true; p.path = null; p.finalGoal = null; p.rage = null; p.pause = 0; }
  // (a way of any length goes by the pavements, peds.js cityByCorners; at a walk he waits at the kerb like everybody.
  // A runner sent straight at a point three blocks off scraped along the house fronts at half his pace. Asked again
  // every frame for the same place, he keeps the way he has)
  function go(p, x, z, run) {
    if (shooting(p)) return free(p);
    const q = p._errandTo, same = q && p.controlled && Math.abs(q.x - x) + Math.abs(q.z - z) < 0.6 && q.run === !!run, way = p.path;
    hold(p); p.moveOrder = null;
    p.state = run ? "flee" : "walk";
    if (same) p.path = way;
    else {
      p._errandTo = { x: x, z: z, run: !!run };
      const A = CBZ.city && CBZ.city.arena;
      if (A && CBZ.cityByCorners && Math.hypot(p.pos.x - x, p.pos.z - z) > 14) { const L = CBZ.cityByCorners(p.pos.x, p.pos.z, { x: x, z: z }, A); if (L.length > 1) p.path = L; }
    }
    if (p.target && p.target.set) { const t = p.path && p.path.length ? p.path[0] : { x: x, z: z }; p.target.set(t.x, 0, t.z); }
  }
  /* THROUGH THE DOORWAY, `w` (wayIn) being whose. Straight at the point beyond is right for whoever stands before
     the opening; somebody pushed a step to the side of it by a man coming the other way walked at the wall, and a
     thief ran on the spot against it for ten seconds. First to the line of the door, then through. */
  function through(p, q, v, w) {
    if (shooting(p)) return free(p);
    hold(p); p._errandTo = null; p.state = "walk";
    let x = q.x, z = q.z;
    if (w && w.door) {
      const dx = p.pos.x - w.door.x, dz = p.pos.z - w.door.z, s = dx * w.nx + dz * w.nz, l = dx * -w.nz + dz * w.nx, b = (q.x - w.door.x) * w.nx + (q.z - w.door.z) * w.nz;
      if (s * b < 0 && Math.abs(l) > 0.35 && Math.abs(s) > 0.2) { const k = (s > 0 ? 1 : -1) * Math.max(0.9, Math.min(1.6, Math.abs(s))); x = w.door.x + w.nx * k; z = w.door.z + w.nz * k; }
    }
    p._keepThrough = true;                                  // (past whoever stands in it: peds.js move)
    if (w && w.door) { if (w.leaf === undefined) w.leaf = leafOf(w); if (w.leaf) w.leaf._errand = (CBZ.now || 0) + 2500; }    // (his hand on the door, however far off you are: buildings.js)
    p.moveOrder = { x: x, z: z, speed: v || 1.7, stop: 0.3, leg: true, t: CBZ.now || 1 };
  }
  function leafOf(w) {
    let best = null, bd = 2.6; const L = CBZ.cityDoorsGet ? CBZ.cityDoorsGet() || [] : [];
    for (let i = 0; i < L.length; i++) { const d = L[i], q = d && d.wx != null && d.doorY == null ? Math.hypot(d.wx - w.door.x, d.wz - w.door.z) : 9; if (q < bd) { bd = q; best = d; } }
    return best;
  }
  function stand(p) { if (shooting(p)) return free(p); hold(p); p.moveOrder = null; p.state = "idle"; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z); }
  // Who is told to run has the word that also means running away (go, above). This is the one of the two that is afraid
  function flees(p) { return p.state === "flee" && !(p.controlled && p._errandTo && p._errandTo.run); }
  function free(p) {
    if (!p) return;
    p.controlled = false; p._navOk = false; p.moveOrder = null; p._errandTo = null; p._keepThrough = false;
    if (!p.dead && p.state === "idle") p.state = "walk";
  }
  /* SOMEBODY COMES ALONG: on foot to whichever car you mean, in by its door, out where you say. (src/frontier/captives.js,
     city/wants.js)   { tick(dt) -> "run" | "door" | "ride" | "dead" | "gone", off(), car } */
  function along(m) {
    const R = { m: m, car: null, hop: 0, t: 0 }, hyp = Math.hypot;
    const wheels = function () {
      const P = CBZ.player; if (P.driving && P._vehicle) return P._vehicle; let b = null, bd = 40;
      for (const c of CBZ.cityCars || []) { if (!c || c.dead || !c.pos || !(c.owned || c.stolen)) continue; const d = hyp(c.pos.x - m.pos.x, c.pos.z - m.pos.z); if (d < bd) { bd = d; b = c; } } return b;
    };
    R.wheels = wheels;
    R.off = function () {
      const c = R.car; if (m._cbzSeat && CBZ.boarding && CBZ.boarding.alight && CBZ.boarding.alight(m)) return;
      if (m._npcAttached && CBZ.npcLife) CBZ.npcLife.detach(m, { parent: CBZ.city.arena.root, state: "walk" }); m.inCar = null;
      if (c && c.pos && !m._cbzArc) { const h = c.heading || 0; m.pos.set(c.pos.x - Math.cos(h) * 1.9, 0, c.pos.z + Math.sin(h) * 1.9); if (m.group) { m.group.visible = true; if (m.group.position !== m.pos) m.group.position.copy(m.pos); } }
    };
    // the seat beside you, or one behind it if somebody sits there. (And if that somebody is you, alone in the car: you move over to the wheel)
    const seat = function (c) {
      if (CBZ.cityPaxAboard && CBZ.cityPaxAboard(c) && !(CBZ.cityPaxChauffeured && CBZ.cityPaxChauffeured(c)) && CBZ.citySeatShift) try { CBZ.citySeatShift({ to: "driver", quiet: true }); } catch (e) {}
      const S = CBZ.carSeats; if (!S || !S.of || !S.occupant) return "shotgun"; const q = S.of(c); for (const id of ["shotgun", "rearR", "rearL"]) if (q && q.byId[id] && !S.occupant(c, id)) return id; return "shotgun";
    };
    R.tick = function (dt) {
      R.t += dt; if (!m || m.dead) return "dead"; if (m._gone || m.restraint || m.surrender) return "gone"; m.controlled = true; m.fear = Math.min(m.fear || 0, 20);
      if ((m._cbzArc || m._cbzSeat) && m.state === "flee") m.state = "walk"; if (m._cbzArc) return "door";
      if (m._cbzSeat) { R.car = m._cbzSeat.veh; if (!R.car || R.car.dead) { R.off(); R.t = 0; return "run"; } return "ride"; }
      const c = wheels(), p = CBZ.player.pos, v = c ? Math.abs(c.v || 0) : 0, d = c ? hyp(c.pos.x - m.pos.x, c.pos.z - m.pos.z) : 1e9;
      if (c && d < 13 && v < 2) {
        // (whoever runs for his life opens no car door: boarding.js. He is told to run by the word that also means flee)
        if ((R.hop += dt) > 1) { R.hop = 0; m.state = "walk"; m.path = null; m.alarmed = 0; if (CBZ.boarding && CBZ.boarding.board) CBZ.boarding.board(m, c, { slot: seat(c), role: "partner", run: true }); }
      } else { const q = c && d < 120 ? c.pos : p; if (hyp(q.x - m.pos.x, q.z - m.pos.z) > 3) go(m, q.x, q.z, true); } return "run";
    };
    return R;
  }
  CBZ.cityErrand = { fit: fit, wayIn: wayIn, toward: toward, hold: hold, go: go, through: through, stand: stand, free: free, along: along, flees: flees };
})();
