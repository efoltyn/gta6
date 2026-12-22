/* ============================================================
   city/roomsafe.js — THE SAFE IN A ROOM YOU PAID FOR. (Gang City, Frontier)

   Nights are dangerous (city/nightstreet.js): a man beaten in the street loses
   every dollar in his pockets. What is in the bank is out of anybody's reach,
   and the house you own has a safe (city/realestate.js). A motel room had
   nothing. Each of the two rooms a motel lets (city/motel.js) has a small steel
   safe on the floor of the closet, under the coat rail: tap to put your cash
   in, hold to take it out.

   IT IS THE SAME LEDGER as the safe at home (g.cityHomeStash, saved with it),
   under the room's own name, so no dollar is made or lost here:
     in          out of your pocket (CBZ.city.spend), into the box
     out         the other way
     another room  taken before this one ran out: you are handed what was in it
     checkout    the room is not yours any more (city/lodging.js says when), and
                 what you left in it is the motel's: into its own books
                 (CBZ.cityTill.deposit), or the clerk's pocket if it keeps none
     broken into some nights somebody comes while you are out. Likelier with a lot
                 in it, much likelier with somebody after you. The money is on
                 the man who took it, and the door of the safe stands open
     a reload    the room is let by the day and is not kept: what was in it is
                 back in your pocket

   API  CBZ.cityRoomSafe { cash(), state(), put(), take(), night() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, SPOT = { x: 1.87, z: -2.72 };             // in the room's own metres: the closet floor under city/motel.js LAY.RAIL, its door to the room (-x)
  const W = 0.42, H = 0.36, D = 0.38;
  let R = null;                                                 // { key, lot, label, forced, night }: the room that is yours now

  const ledger = function () { return g.cityHomeStash || (g.cityHomeStash = {}); };
  const keyOf = function (lot, label) { return "room:" + Math.round(lot.cx) + "," + Math.round(lot.cz) + ":" + label; };
  function box(key) { const S = ledger(); return S[key] || (S[key] = { cash: 0, guns: [] }); }
  function save() { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }
  function rental() { const L = CBZ.cityLodgingRental ? CBZ.cityLodgingRental() : null, n = L && L.room && L.room.n; return L && L.lot && n != null && L.lot.building && L.lot.building.motelOf ? { lot: L.lot, label: n } : null; }
  function recOf(lot, label) { const M = lot && lot.building && lot.building.motelOf; return M && M.group && M.group.parent ? (M.lets || []).filter(function (r) { return r.label === label; })[0] || null : null; }
  // the safe's place in the world: the room's front points along (nx, nz), and
  // `hide` is a point the motel gives in both frames (0.75, -0.35)
  const AT = { x: 0, y: 0, z: 0, yaw: 0 };
  function placeOf(r) {
    if (!r || !r.hide || r.nx == null) return null;
    const lx = SPOT.x - 0.75, lz = SPOT.z + 0.35;
    AT.x = r.hide.x + lx * r.nz + lz * r.nx; AT.z = r.hide.z - lx * r.nx + lz * r.nz; AT.y = r.gy || 0; AT.yaw = Math.atan2(-r.nz, r.nx);
    return AT;
  }

  function put() {
    const n = Math.floor(g.cash || 0); if (!R || R.forced || n < 1 || !(CBZ.city && CBZ.city.spend && CBZ.city.spend(n))) return 0;
    box(R.key).cash += n; if (CBZ.sfx) CBZ.sfx("coin"); save(); return n;
  }
  function take() {
    if (!R) return 0; const S = box(R.key), n = Math.floor(S.cash || 0); if (n < 1) return 0;
    S.cash = 0; CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); save(); return n;
  }
  // the room is somebody else's now. `swap`: he has just taken another one and is
  // standing at the desk, so he is handed what he left
  function close(swap) {
    const S = ledger()[R.key], n = Math.floor((S && S.cash) || 0), lot = R.lot;
    delete ledger()[R.key];
    if (n > 0 && swap) { CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.city.note) CBZ.city.note("What was in the safe of Room " + R.label + ": " + money(n) + ".", 2.8); }
    else if (n > 0) {
      if (!(CBZ.cityTill && CBZ.cityTill.deposit && CBZ.cityTill.deposit(lot, n) > 0)) { const v = lot.building && lot.building.vendor; if (v) v.cash = (v.cash | 0) + n; }
      if (CBZ.city && CBZ.city.note) CBZ.city.note("The room is not yours any more, and nor is what you left in its safe.", 3.4);
    }
    R = null; save();
  }
  /* somebody comes for it. Once a night, while you are out: a small chance for any
     box with money in it, a real one if there is a man or a crew looking for you */
  function night() {
    if (!R || R.forced) return false;
    const S = box(R.key), n = Math.floor(S.cash || 0), d = CBZ.dayCount ? CBZ.dayCount() | 0 : 0;
    if (n < 40 || R.night === d) return false;
    R.night = d;
    const P = CBZ.player, r = recOf(R.lot, R.label), at = placeOf(r), wanted = !!(CBZ.nightStreet && CBZ.nightStreet.hunters && CBZ.nightStreet.hunters().length);
    if (at && P && P.pos && Math.hypot(P.pos.x - at.x, P.pos.z - at.z) < 14) return false;                    // (you are in: they come to the door instead)
    const p = 0.05 + Math.min(0.15, n / 60000) + (wanted ? 0.3 : 0), h = CBZ.hash01 ? CBZ.hash01(R.lot.cx + d * 1.7, R.lot.cz - d * 2.3, 771) : 1;
    if (h >= p) return false;
    let who = null, bd = 1e9; const L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (!q || q.dead || q.child || q.vendor || q.gang || q.controlled || q.companion || q.recruited || q.kind !== "civilian" || !q.pos || (CBZ.cityIsChild && CBZ.cityIsChild(q))) continue;
      const s = Math.hypot(q.pos.x - R.lot.cx, q.pos.z - R.lot.cz) - (/thug|tweaker|hustler|dealer/.test(q.archetype || "") ? 400 : 0);
      if (s < bd) { bd = s; who = q; }
    }
    if (!who) return false;                                     // (nobody to have it: then nobody has taken it)
    S.cash = 0; who.cash = (who.cash || 0) + n; R.forced = true; R.lost = n; R.by = who; save();
    return true;
  }

  /* ================================================================ THE THING ITSELF
     Two draws, and only while you are near the room. */
  let mesh = null, col = null;
  function show(at) {
    if (!at) { if (mesh) mesh.visible = false; if (col) { const C = CBZ.colliders || [], i = C.indexOf(col); if (i >= 0) C.splice(i, 1); col = null; if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } return; }
    if (!mesh) {
      const P = CBZ.safeParts ? CBZ.safeParts({ w: W, h: H, d: D, grade: "floor" }) : null;
      if (!P || !THREE) return;
      mesh = new THREE.Group(); mesh.name = "room-safe";
      const body = new THREE.Mesh(P.body, P.mat), door = new THREE.Mesh(P.door, P.mat);
      body.receiveShadow = true; mesh.add(body); mesh.add(door); mesh.userData.door = door;
      if (P.zc != null) mesh.userData.hinge = P;
    }
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root; if (root && mesh.parent !== root) root.add(mesh);
    if (mesh.position.x !== at.x || mesh.position.z !== at.z) { mesh.position.set(at.x, at.y, at.z); mesh.rotation.y = at.yaw; }
    mesh.userData.door.visible = !(R && R.forced);             // (forced: the door is off)
    mesh.visible = true;
    if (!col || col._x !== at.x || col._z !== at.z) {
      show(null); mesh.visible = true;
      const a = Math.abs(Math.sin(at.yaw)) > 0.5, hw = (a ? D : W) / 2, hd = (a ? W : D) / 2;
      col = { minX: at.x - hw, maxX: at.x + hw, minZ: at.z - hd, maxZ: at.z + hd, y0: at.y, y1: at.y + H, ref: mesh, _x: at.x, _z: at.z, noStep: true };
      (CBZ.colliders = CBZ.colliders || []).push(col); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
  }

  let wired = false;
  const tgt = { pos: { x: 0, y: 0, z: 0 }, x: 0, z: 0 };
  const money = function (n) { return "$" + Math.floor(n).toLocaleString("en-US"); };
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return;
    wired = true;
    I.registerZone({
      id: "room-safe", kind: "roomsafe", radius: 1.9, prio: 9, driving: false,
      find: function (px, pz, ctx) {
        if (!R) return null; const at = placeOf(recOf(R.lot, R.label)); if (!at || Math.hypot(at.x - px, at.z - pz) > 1.9) return null;
        const y = ctx && ctx.pos ? ctx.pos.y : at.y; if (Math.abs(y - at.y) > 1.6) return null;
        tgt.x = tgt.pos.x = at.x; tgt.z = tgt.pos.z = at.z; tgt.pos.y = at.y + 0.3; return tgt;
      },
      options: [
        { id: "room-safe-in", slot: "e", prio: 5, campaignSafe: true, canShow: function () { return !!R && !R.forced && Math.floor(g.cash || 0) >= 1; }, label: function () { return "Put in " + money(g.cash || 0); }, onSelect: put },
        { id: "room-safe-out", slot: "e", hold: true, prio: 5, campaignSafe: true, canShow: function () { return !!R && box(R.key).cash >= 1; }, label: function () { return "Take out " + money(R ? box(R.key).cash : 0); }, onSelect: take },
        { id: "room-safe-look", slot: "e", prio: 4, campaignSafe: true, canShow: function () { return !!R && !!R.forced; }, label: "Look", onSelect: function () { if (CBZ.city && CBZ.city.note) CBZ.city.note("Forced. " + money(R.lost) + " gone.", 2.6); } },
      ],
    });
    if (I.describe) I.describe("roomsafe", function () { const c = R ? box(R.key).cash : 0; return { label: "The room's safe", note: R && R.forced ? "forced open" : c >= 1 ? money(c) : "empty" }; });
  }

  let t = 0, first = true, three = null;
  CBZ.onUpdate(38.7, function (dt) {
    if (g.mode !== "city" || g.state !== "playing" || !(CBZ.city && CBZ.city.arena)) { show(null); return; }
    if ((t -= dt || 0) > 0) return;
    t = 0.5; wire();
    const L = rental();
    if (first || !R) {
      // boxes with nobody's name on them: a game that was put away with money in a
      // room. The room was not kept, so the money comes with you
      const S = ledger(); let back = 0;
      for (const k in S) if (k.indexOf("room:") === 0 && !(L && k === keyOf(L.lot, L.label))) { back += Math.floor(S[k].cash || 0); delete S[k]; }
      if (back > 0) { CBZ.city.addCash(back); if (CBZ.city.note) CBZ.city.note("You cleared out the room's safe when you left: " + money(back) + ".", 3); save(); }
      first = false;
    }
    if (R && !(L && L.lot === R.lot && L.label === R.label)) close(!!L);
    if (!R && L) R = { key: keyOf(L.lot, L.label), lot: L.lot, label: L.label, forced: false, night: null, lost: 0 };
    // three in the morning went by, awake or asleep somewhere else (phase 0 is 06:00)
    const T = CBZ.dayTime ? Math.floor(CBZ.dayTime() - 0.875) : 0;
    if (R && three != null && T > three) night();
    three = T;
    const P = CBZ.player, at = R ? placeOf(recOf(R.lot, R.label)) : null;
    show(at && P && P.pos && Math.hypot(P.pos.x - at.x, P.pos.z - at.z) < 26 ? at : null);
  });
  CBZ.cityRoomSafe = { put: put, take: take, night: night, cash: function () { return R ? box(R.key).cash : 0; }, state: function () { return R ? { label: R.label, cash: box(R.key).cash, forced: R.forced, lost: R.lost, by: R.by ? R.by.name : null } : null; }, place: placeOf };
})();
