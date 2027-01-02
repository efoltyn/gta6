/* city/president_home.js: WHERE THE PRESIDENT IS WHEN IT IS NOT YOU.

   He stood on the front steps of the White House, day and night, rain or shine: the place his body was first put.
   He lives and works there now, and has a day like anybody:

     7:30 to 12, 1:30 to 6     at his desk in the Oval Office
     12 to 1:30                in the State Dining Room
     6 to 10                   in the family's sitting room upstairs
     10 to 7:30                in bed

   He walks from one to the next through the house if somebody could see him, and is simply there if nobody could. When
   he speaks somewhere, or travels (city/president_public.js, city/motorcade.js), or is taken to safety (protection.js),
   he is theirs, and comes back here after.

     CBZ.presidentHome { where(hour) -> { key, name, x, y, z, face }, at() -> key of where he is, tick(dt) } */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.onUpdate) return;
  const g = CBZ.game || {}, PUB = { ped: null, key: null, walking: null, t: 0 };
  const hyp = Math.hypot, hour = function () { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; };
  function room(key) { const L = CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : []; for (let i = L.length - 1; i >= 0; i--) if (L[i].key === key) return L[i]; return null; }
  // is that inside the house (a room of it has the place)?
  function inside(q) { const L = CBZ.stateRoomsAll ? CBZ.stateRoomsAll() : []; for (const r of L) if (Math.abs(r.floorY - q.y) < 1.5 && q.x > r.x0 && q.x < r.x1 && q.z > r.z0 && q.z < r.z1) return true; return false; }
  const mark = function (key, land) { const r = room(key), p = r && r.landmarks && r.landmarks[land]; return p ? { x: p.x, y: r.floorY, z: p.z } : null; };
  // the seat there (or the bed), else the floor beside it
  function spot(key, name, c, r, bed) {
    if (!c) return null; const q = bed ? CBZ.propNearestBed && CBZ.propNearestBed(c.x, c.z, r, c.y) : CBZ.propNearestSeat && CBZ.propNearestSeat(c.x, c.z, r, c.y);
    return { key: key, name: name, x: c.x, y: c.y, z: c.z, face: c.heading || 0, seat: bed ? null : q || null, bed: bed ? q || null : null };
  }
  function where(h) {
    const O = CBZ.presidentOffice, desk = function () { let d = null; try { d = O && O.deskPoint ? O.deskPoint() : null; } catch (e) {} return spot("desk", "the Oval Office", d, 1.3); };
    if (h == null) h = hour();
    return (h >= 22 || h < 7.5 ? spot("bed", "his bedroom", mark("stateresidence", "presidentialBed"), 2.5, true)
      : h >= 18 ? spot("salon", "the residence", mark("stateresidence", "familySalon"), 3.5)
      : h >= 12 && h < 13.5 ? spot("table", "the State Dining Room", mark("statehall", "stateDiningTable"), 6.5) : null) || desk();
  }
  // nobody else has him just now
  function his(p) {
    // (they have come for him: he is up, and stays where that finds him)
    if (CBZ.presStorm && CBZ.presStorm.active && CBZ.presStorm.active()) { if (p._propSeat || p._propBed) up(p, false); return false; }
    if (p.dead || p.ko > 0 || p.restraint || p.cuffed || p.inCar || p._npcAttached || p.carried || p._cbzSeat || p.rage || p.surrender || p.poseHandsUp || p.rag || p.ragdoll) return false;
    try { const n = CBZ.presidentPublic && CBZ.presidentPublic.now && CBZ.presidentPublic.now(); if (n) return false; } catch (e) {}
    const M = CBZ.motorcade; try { const L = M && M.active && M.active(); if (L && L.principal === p) return false; } catch (e) {}
    return !(CBZ.protection && CBZ.protection.npcMoves && CBZ.protection.npcMoves(p));
  }
  function up(p, now) { if (p._propBed && CBZ.propWake) CBZ.propWake(p, { instant: now }); else if (p._propSeat && CBZ.propStand) CBZ.propStand(p, { instant: now }); }
  function settle(p, w, now) {
    PUB.key = w.key; PUB.walking = null; p.controlled = true; p.speed = 0; p.state = "idle"; p.staffPost = null;
    if (w.bed && CBZ.propSleep && CBZ.propSleep(p, w.bed, { instant: now })) return;
    if (w.seat && CBZ.propSit && CBZ.propSit(p, w.seat, { instant: now })) return;
    p.staffPost = { x: p.pos.x, z: p.pos.z, face: w.face }; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z); if (p.group) p.group.rotation.y = w.face;
  }
  function put(p, w) {
    up(p, true); const q = (w.seat || w.bed) && CBZ.propEntryPoint ? CBZ.propEntryPoint(w.seat || w.bed) : null, x = q ? q.x : w.x, z = q ? q.z : w.z;
    p.pos.x = x; p.pos.z = z; p.staffPost = null; if (CBZ.cityFloorPed) CBZ.cityFloorPed(p, w.y); else p.pos.y = w.y; p._occupyY = w.y; if (p.group) p.group.position.copy(p.pos);
    settle(p, w, true);
  }
  function tick(dt) {
    if ((PUB.t -= dt) > 0) return; PUB.t = 0.2;
    let c = null; try { c = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null; } catch (e) {}
    const p = c && c.kind === "npc" ? c.ped : null; if (p !== PUB.ped) { PUB.ped = p; PUB.key = null; PUB.walking = null; PUB.fresh = true; } if (!p || !p.pos) return;
    if (p._netNid && CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;        // (in somebody else's world his day is the host's to lead)
    if (!his(p)) { PUB.key = null; PUB.walking = null; return; }
    const w = where(); if (!w) return;
    const there = Math.abs((p.pos.y || 0) - w.y) < 1.2 && hyp(p.pos.x - w.x, p.pos.z - w.z) < (w.key === "table" ? 7.5 : 4);
    if (PUB.key === w.key && there) return;
    const O = CBZ.presidentOffice, L = CBZ.leave, far = CBZ.player && CBZ.player.pos ? hyp(CBZ.player.pos.x - w.x, CBZ.player.pos.z - w.z) : 1e9;
    if (PUB.walking === w.key && O && O.walkBusy && O.walkBusy(p)) return;
    // (behind his own walls and a garden away, nobody sees him go; and the first we hear of him, he is where he should be)
    const from = CBZ.player && CBZ.player.pos ? hyp(CBZ.player.pos.x - p.pos.x, CBZ.player.pos.z - p.pos.z) : 1e9, fresh = PUB.fresh && from > 20; PUB.fresh = false;
    const hid = fresh || !L || !L.unseen || L.unseen(p.pos) && L.unseen({ x: w.x, y: w.y, z: w.z }) || from > 30 && far > 30 && inside(p.pos); if (hid && (far > 5 || !there)) { if (O && O.walkCancel) O.walkCancel(p); put(p, w); return; }
    if (there && PUB.walking === w.key) { settle(p, w, false); return; }
    if (p._propSeat || p._propBed) { up(p, false); return; }                    // (he gets up first, and goes when he stands)
    if (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p)) return;
    if (O && O.walkHouse && O.houseRoute) { let r = null; const q = (w.seat || w.bed) && CBZ.propEntryPoint ? CBZ.propEntryPoint(w.seat || w.bed) : null, to = { x: q ? q.x : w.x, y: w.y, z: q ? q.z : w.z }; try { r = O.houseRoute(p.pos, to); } catch (e) {}
      if (r) { PUB.walking = w.key; to.pts = r; O.walkHouse(p, to, { tag: "president", speed: 1.5 }); } }
  }
  CBZ.onUpdate(36.45, function (dt) { if (g.mode === "city" && (!g.state || g.state === "playing")) tick(dt || 0); });
  CBZ.presidentHome = { where: where, at: function () { return PUB.key; }, up: up, tick: tick };
})();
