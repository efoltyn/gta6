/* ============================================================
   city/errand.js — SOMEBODY OFF THE STREET ON AN ERRAND OF OURS.

   Two files send ordinary people into shops: city/customers.js (they buy
   something) and city/chase.js (they rob it). What both need lives here once:
   who may be asked, where a shop's door, floor and counter are, and how a
   body is walked there on the city's own mover.

     CBZ.cityErrand.fit(p)            may this person be borrowed right now
     CBZ.cityErrand.wayIn(lot)        { out, door, inside, counter, nx, nz }
     CBZ.cityErrand.go(p, x, z, run)  walk (or run) there, routed round walls
     CBZ.cityErrand.through(p, q, v)  a straight line at v m/s: a doorway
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

  function fit(p) {
    return !!(p && p.pos && p.group && !p.dead && !(p.ko > 0) && !p.child && !p.isPlayer && !p.vendor && !p.staffPost && !p.gang && !p.faction && !p.inCar &&
      !p.companion && !p.controlled && !p.recruited && !p.restraint && !p.rage && !p._parked && !p._vip && !p.isBoss && !p.frontierMayor && !p._occupySrc &&
      p.kind === "civilian" && p.state !== "sit" && p.state !== "flee" && !(p.npcWanted > 0) && !(p.alarmed > 0) && !p.hostage && !p.vagrant && !p.moveOrder && !(p.enterT > 0));
  }
  function toward(a, b, m) { const L = Math.hypot(a.x - b.x, a.z - b.z) || 1; return { x: a.x + (b.x - a.x) / L * m, z: a.z + (b.z - a.z) / L * m }; }

  function wayIn(lot) {
    const b = lot && lot.building, N = CBZ.cityNav;
    if (!b) return null;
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

  function hold(p) { p.controlled = true; p._navOk = true; p.path = null; p.finalGoal = null; p.rage = null; p.pause = 0; }
  function go(p, x, z, run) {
    hold(p); p.moveOrder = null;
    p.state = run ? "flee" : "walk";
    if (p.target && p.target.set) p.target.set(x, 0, z);
  }
  function through(p, q, v) { hold(p); p.state = "walk"; p.moveOrder = { x: q.x, z: q.z, speed: v || 1.7, stop: 0.3, leg: true, t: CBZ.now || 1 }; }
  function stand(p) { hold(p); p.moveOrder = null; p.state = "idle"; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z); }
  function free(p) {
    if (!p) return;
    p.controlled = false; p._navOk = false; p.moveOrder = null;
    if (!p.dead && p.state === "idle") p.state = "walk";
  }
  CBZ.cityErrand = { fit: fit, wayIn: wayIn, toward: toward, hold: hold, go: go, through: through, stand: stand, free: free };
})();
