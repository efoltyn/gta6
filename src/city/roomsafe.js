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
                 in it, much likelier with somebody after you, and more so in the
                 cheap room than under the clerk's window. A car of yours before
                 the door keeps most of them away: somebody is in. The money and
                 the guns are on the man who took them, and the door stands open.
                 Look: if the clerk or whoever lives next door saw him, you know
                 who it was and where he went
     your own home   the same man, once in a while, for the safe in a home you have,
                 bought or by the week (city/realestate.js). Only while you are
                 away, only when there is something in it, and the more of your money
                 shows on you the sooner; a deadbolt halves it and a steel door ends
                 it. He takes what goes into two coat pockets and one gun, the door
                 stands open, and whoever saw him writes to you
     a gun       there is room for three beside the money
     a reload    the room is let by the day and is not kept: what was in it is
                 back in your pocket

   API  CBZ.cityRoomSafe { cash(), state(), put(), take(), night(), home(lot, sure) }
        CBZ.ownSafe(o) -> { put(n), take(n), gunIn(id), gunOut(), busy(), drop() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, SPOT = { x: 1.87, z: -2.72 };             // in the room's own metres: the closet floor under city/motel.js LAY.RAIL, its door to the room (-x)
  const W = 0.42, H = 0.36, D = 0.38;
  let R = null;                                                 // { key, lot, label, forced, night }: the room that is yours now

  /* YOUR OWN SAFE, wherever it stands: this closet, or the study at home
     (city/cashstore.js). What goes in or out of it goes by hand: the number, the
     leaf, the shelf, the leaf again (city/boltwork.js, city/moneywork.js). Broken
     off half way it stands open, with what is in it.
     o: { parent, x, y, z, yaw, w, h, d, grade, id, name, held(), put(n), take(n),
          guns(), hit() (somebody was in it: true, or "forced"), done() }: held, put
     and take are the books it is on */
  const OWN = [];
  CBZ.ownSafe = function (o) {
    const BW = CBZ.boltwork, MW = CBZ.moneyWork, B = BW && MW && CBZ.verbs && CBZ.verbs.work ? BW.box(o.parent, o) : null; if (!B) return null;
    B.group.updateWorldMatrix(true, false);
    const c = new THREE.Vector3().setFromMatrixPosition(B.group.matrixWorld), arms = o.guns || function () { return []; }, lie = [];
    const sf = Object.assign(B, { id: o.id, grade: o.grade, name: o.name, x: c.x, y: c.y, z: c.z, h: o.h, floorY: c.y, open: false, opening: 0, swing: 0, sw: 0, hit: 0, aside: arms().length ? 1 : 0 });
    const busy = function () { return !!(sf.job && !sf.job.done); }, done = function () { if (o.done) o.done(); };
    // a pistol stands on its grip along the right wall, the first at the front of it
    const place = function (i) {
      return BW.lies(sf, new THREE.Vector3(o.w / 2 - 0.062 - i * 0.036, 0.155, 0.02 - i * 0.01), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, -0.16)));
    };
    const root = function () { return MW.root(); };
    const show = function () {
      for (const m of lie.splice(0)) if (m.parent) m.parent.remove(m);
      arms().forEach(function (id, i) { const m = gunMesh(id), K = place(i); if (!m) return; m.position.set(K.x, K.y, K.z); m.quaternion.copy(K.q); root().add(m); lie.push(m); });
    };
    const opened = function (room) { sf.open = true; sf.opening = 1; sf.hit = 0; BW.fill(sf, o.held(), room); show(); };
    const shut = function () { if (sf.open) BW.close(CBZ.player, sf, { pace: 1.2, done: function () { if (!sf.open) for (const m of lie.splice(0)) if (m.parent) m.parent.remove(m); } }); };
    // act(then) -> what his hands do in there, once it is open
    const go = function (act, room, books) {
      if (busy()) return true;
      const at = function (cut) {
        if (cut === "far" && books) { books(); done(); return; }                    // (the bed is in his way: at once, as it always went)
        if (cut || !sf.open) return;
        const J = act(function (cut) { if (cut === "far" && books) { books(); BW.shut(sf); sf.open = false; } done(); if (!cut) shut(); }); if (J) sf.job = J; else shut();
      };
      if (sf.open) { if (!sf.stock || room > (sf.stock.all - BW.left(sf)) * sf.stock.unit) { BW.fill(sf, o.held(), room); show(); } at(null); return true; }
      return !!BW.safe(CBZ.player, sf, { how: "dial", pace: 1.7, open: function () { opened(room); }, done: at });
    };
    const S = {
      sf: sf, busy: busy, x: c.x, y: c.y, z: c.z,
      put: function (n) {
        let laid = 0;
        return go(function (then) {
          const T = BW.store(sf, function () { return 0; }, null, true), give = T.give; T.give = function (d) { give(d); o.put(d); laid += d; };
          return MW.lay(T, n, { out: function (d) { return CBZ.city && CBZ.city.spend && CBZ.city.spend(d) ? d : 0; }, done: then });
        }, n, function () { const left = Math.min(n - laid, Math.floor(g.cash || 0)); if (left > 0 && CBZ.city.spend(left)) o.put(left); });
      },
      take: function () { return go(function (then) { return MW.pocket(CBZ.player, BW.store(sf, o.take), { done: function (b, cut) { then(cut); } }); }, 0, function () { const m = o.take(Math.floor(o.held())); if (m > 0) CBZ.city.addCash(m); }); },
      gunIn: function (id) {
        sf.aside = 1;
        return go(function (then) {
          const m = gunMesh(id), K = place(arms().length); if (!m || !CBZ.lockWeapon || !CBZ.lockWeapon(id)) return null;
          root().add(m); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
          return MW.thing(m, K, false, { laid: function () { arms().push(id); lie.push(m); }, done: function (cut, his) { if (his) CBZ.unlockWeapon(id, { select: true }); then(cut); } });
        }, 0);
      },
      gunOut: function () {
        return go(function (then) {
          const i = arms().length - 1, m = lie[i]; if (!m) return null;
          return MW.thing(m, place(i), true, { took: function () { lie.splice(i, 1); const id = arms().splice(i, 1)[0]; CBZ.unlockWeapon(id, { select: true }); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }, done: then });
        }, 0);
      },
      drop: function () {
        const i = OWN.indexOf(S); if (i >= 0) OWN.splice(i, 1); if (busy()) sf.job.stop("stopped");
        BW.empty(sf); for (const m of lie.splice(0)) if (m.parent) m.parent.remove(m); if (B.group.parent) B.group.parent.remove(B.group);
      },
      // somebody has been in it: as he left it
      tick: function (dt) {
        if (sf.opening > 0) BW.tick(sf, dt);
        const h = !sf.open && o.hit && o.hit(); if (h) { opened(0); sf.torn = h === "forced"; BW.stand(sf); }
      },
    };
    OWN.push(S);
    return S;
  };
  CBZ.onUpdate(38.46, function (dt) { for (let i = 0; i < OWN.length; i++) OWN[i].tick(dt); });
  const LONG = {};
  function gunMesh(id) {
    let m = null; try { m = CBZ.buildActorWeapon ? CBZ.buildActorWeapon(id) : null; } catch (e) { m = null; } if (!m) return null;
    m.scale.setScalar((CBZ.weaponWorldScale && CBZ.weaponWorldScale((m.userData && m.userData.weaponId) || id)) || 1); return m;
  }
  // how long it is: a rifle does not go into a box of this size
  function long(id) { if (LONG[id] == null) { const m = THREE ? gunMesh(id) : null, b = m && new THREE.Box3().setFromObject(m); LONG[id] = b ? Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) : 0; } return LONG[id]; }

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

  const GUNS = 3;
  const gunsOn = function () { return (CBZ.weaponInventory || []).filter(function (id) { return id && id !== "fists" && id !== "fist" && id !== "hands"; }); };
  const gunName = function (id) { const T = CBZ.WEAPONS || CBZ.weaponData, w = T && T[id]; return (w && w.name) || String(id || "gun").replace(/^\w/, function (c) { return c.toUpperCase(); }); };
  const heldGun = function () { const id = CBZ.currentWeaponId, L = gunsOn().filter(function (k) { return long(k) < D; }); return id && L.indexOf(id) >= 0 && !g.cityHolstered ? id : L[0] || null; };
  const guns = function () { const S = R ? box(R.key) : null; return S ? S.guns || (S.guns = []) : []; };
  function gunIn() {
    const id = heldGun(); if (!R || R.forced || !id || guns().length >= GUNS || !CBZ.lockWeapon) return false;
    if (safe && safe.gunIn(id)) return true;
    if (!CBZ.lockWeapon(id)) return false;
    guns().push(id); if (CBZ.sfx) CBZ.sfx("pickup"); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); save(); return true;
  }
  function gunOut() {
    if (!R || !guns().length || !CBZ.unlockWeapon) return false;
    if (safe && safe.gunOut()) return true;
    CBZ.unlockWeapon(guns().pop(), { select: true }); if (CBZ.sfx) CBZ.sfx("pickup"); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); save(); return true;
  }
  const handBack = function (S) { if (S && S.guns && CBZ.unlockWeapon) for (const id of S.guns.splice(0)) CBZ.unlockWeapon(id, {}); };
  function put() {
    const n = Math.floor(g.cash || 0); if (!R || R.forced || n < 1 || !(CBZ.city && CBZ.city.spend)) return 0;
    if (safe && safe.put(n)) return n;
    if (!CBZ.city.spend(n)) return 0;
    box(R.key).cash += n; if (CBZ.sfx) CBZ.sfx("coin"); save(); return n;
  }
  function take() {
    if (!R) return 0; const S = box(R.key), n = Math.floor(S.cash || 0); if (n < 1) return 0;
    if (safe && safe.take()) return n;
    S.cash = 0; CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); save(); return n;
  }
  // the room is somebody else's now. `swap`: he has just taken another one and is
  // standing at the desk, so he is handed what he left
  function close(swap) {
    const S = ledger()[R.key], n = Math.floor((S && S.cash) || 0), lot = R.lot;
    delete ledger()[R.key]; if (swap) handBack(S);
    if (n > 0 && swap) { CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); const v = lot.building && lot.building.vendor; if (v && CBZ.citySay) CBZ.citySay(v, "And this was in the box in " + R.label + ".", "#ffffff", 3.2); }
    else if (n > 0) {
      if (!(CBZ.cityTill && CBZ.cityTill.deposit && CBZ.cityTill.deposit(lot, n) > 0)) { const v = lot.building && lot.building.vendor; if (v) v.cash = (v.cash | 0) + n; }
      tells(lot, "Checkout was noon. What you left in the box in " + R.label + " is ours now.");
    }
    R = null; save();
  }
  /* somebody comes for it. Once a night, while you are out: a small chance for any
     box with money in it, a real one if there is a man or a crew looking for you */
  function night() {
    if (!R || R.forced) return false;
    const S = box(R.key), n = Math.floor(S.cash || 0), d = CBZ.dayCount ? CBZ.dayCount() | 0 : 0;
    const arms = guns(), worth = n + arms.length * 400; if (worth < 40 || R.night === d) return false;
    R.night = d;
    const P = CBZ.player, r = recOf(R.lot, R.label), at = placeOf(r), wanted = !!(CBZ.nightStreet && CBZ.nightStreet.hunters && CBZ.nightStreet.hunters().length);
    if (at && P && P.pos && Math.hypot(P.pos.x - at.x, P.pos.z - at.z) < 14) return false;                    // (you are in: they come to the door instead)
    const cheap = !(CBZ.cityLodgingRoom && (CBZ.cityLodgingRoom() || {}).grade === "good"), car = !!(CBZ.cityLodgingCarFront && CBZ.cityLodgingCarFront());
    const p = (0.05 + Math.min(0.15, worth / 60000)) * (cheap ? 1.8 : 0.35) * (car ? 0.4 : 1) + (wanted ? (cheap ? 0.3 : 0.15) : 0), h = CBZ.hash01 ? CBZ.hash01(R.lot.cx + d * 1.7, R.lot.cz - d * 2.3, 771) : 1;
    if (h >= p) return false;
    const who = somebody(R.lot);
    if (!who) return false;                                     // (nobody to have it: then nobody has taken it)
    S.cash = 0; who.cash = (who.cash || 0) + n; R.forced = true; R.lost = n; R.by = who;
    R.guns = arms.splice(0); if (R.guns.length && !who.armed) { who.armed = true; who.weapon = gunName(R.guns[0]); who.ammo = 30; }      // (he carries one of them now)
    // who saw him go: the clerk under whose window it is, or somebody up next door
    const T = cheap && CBZ.cityMotelNight && CBZ.cityMotelNight.tonight ? CBZ.cityMotelNight.tonight(R.lot) : null;
    R.saw = !cheap ? "The clerk saw him" : T && !T.gone && T.kind !== "hiding" ? "They saw him next door" : null; R.told = false;
    if (r && r.door && CBZ.cityMotelNight && CBZ.cityMotelNight.kit) { r.door.forced = true; CBZ.cityMotelNight.kit.swing(r, true); }
    tells(R.lot, "Somebody was in " + R.label + " last night. " + (R.saw ? "I saw him: " + who.name + "." : "Nobody saw him."));
    save();
    return true;
  }
  // whoever does such things and is nearest to it
  function somebody(lot) {
    let who = null, bd = 1e9; const L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (!q || q.dead || q.child || q.vendor || q.gang || q.controlled || q.companion || q.recruited || q.kind !== "civilian" || !q.pos || (CBZ.cityIsChild && CBZ.cityIsChild(q))) continue;
      const s = Math.hypot(q.pos.x - lot.cx, q.pos.z - lot.cz) - (/thug|tweaker|hustler|dealer/.test(q.archetype || "") ? 400 : 0);
      if (s < bd) { bd = s; who = q; }
    }
    return who;
  }
  /* WHO TELLS YOU. These sentences went to CBZ.city.note, which passes on what has a sender and drops the rest
     (city/mode.js phoneWorthy): not one of them was ever read. Now the desk writes, or whoever lives there. */
  function tells(lot, text, from) { const n = from || (lot && lot.building && lot.building.name) || "Front desk"; if (CBZ.phoneNotify) { try { CBZ.phoneNotify({ app: "messages", from: n, text: text, priority: 2 }); } catch (e) {} } }

  /* ---- YOUR OWN HOME. Once a night, for each */
  const POCKETS = 5000, HOME = { worth: 150, base: 0.012, shows: 0.1, hunted: 0.08, door: [1, 0.45, 0] };
  function home(lot, sure) {
    const H = CBZ.cityHome, P = CBZ.player, S = lot && H && H.stash ? H.stash(lot) : null; if (!S || S.hit || !lot.building) return false;
    const n = Math.min(POCKETS, Math.floor(S.cash || 0)), worth = Math.floor(S.cash || 0) + (S.guns || []).length * 400; if (worth < HOME.worth) return false;
    const b = lot.building, w = (b.w || lot.w || 16) / 2 + 8, d = (b.d || lot.d || 16) / 2 + 8; if (P && P.pos && !sure && Math.abs(P.pos.x - lot.cx) < w && Math.abs(P.pos.z - lot.cz) < d) return false;     // (you are in: then it is somebody at your door, city/motelcaller.js)
    const drip = CBZ.cityPlayerDrip ? +CBZ.cityPlayerDrip() || 0 : 0, known = Math.min(1, drip / 120 + (worth > 20000 ? 0.4 : 0)), after = !!(CBZ.nightStreet && CBZ.nightStreet.hunters && CBZ.nightStreet.hunters().length), D = CBZ.cityHomeDoor;
    const p = (HOME.base + HOME.shows * known + (after ? HOME.hunted : 0)) * (HOME.door[D ? D.level(lot) : 0] || 0), day = CBZ.dayCount ? CBZ.dayCount() | 0 : 0, h = function (k) { return CBZ.hash01 ? CBZ.hash01(lot.cx * 0.7 + day * 1.9, lot.cz * 0.7 - day * 2.7, k) : 1; };
    if (!sure && h(772) >= p) return false; const who = somebody(lot); if (!who) return false;
    const gun = S.guns && S.guns.length ? S.guns.pop() : null; S.cash = Math.floor(S.cash || 0) - n; who.cash = (who.cash || 0) + n; if (gun && !who.armed) { who.armed = true; who.weapon = gunName(gun); who.ammo = 30; }
    // the woman with the keys, or whoever lives beside you and has nothing against you
    const N = CBZ.cityNeighbours, U = N && b._flat ? N.beside(lot) : null, L = CBZ.landlady && CBZ.landlady.nameOf(lot), near = U && !N.gone(U.id) && N.trust(U.id) >= 0 ? N.who(b.ox || 0, b.oz || 0, U).name : null, from = L || near, saw = !!from && h(773) < (near && N.trust(U.id) >= 1 ? 0.9 : 0.5);
    S.hit = { day: day, cash: n, guns: gun ? [gunName(gun)] : [], by: who.name, saw: saw, open: 1 };
    tells(lot, saw ? "Somebody was in your place. I saw him go: " + who.name + ". The door is open." : "Your door is standing open. Did you know?", from || "Next door"); save(); return true;
  }
  // and his way in, when the house stands there again
  function ajar() {
    const H = CBZ.cityHome, D = CBZ.cityHomeDoor, P = CBZ.player; if (!H || !H.all || !D || !P || !P.pos) return;
    for (const h of H.all()) {
      const S = ledger()[Math.round(h.lot.cx) + "," + Math.round(h.lot.cz)]; if (!S || !S.hit || !S.hit.open || Math.hypot(h.lot.cx - P.pos.x, h.lot.cz - P.pos.z) > 60) continue; const r = D.room(h.lot), d = r && r.rec && r.rec.door; if (!d) continue;
      delete S.hit.open; D.broken(h.lot); d.forced = true; d.forcedNight = CBZ.dayCount ? CBZ.dayCount() | 0 : 0;
      if (d.street) { d.street.noAuto = false; d.street.open = true; d.street.stay = true; d.street.hold = 1e6; } else if (CBZ.cityUnitDoors) { try { CBZ.cityUnitDoors.setOpen(d, true, "body"); } catch (e) {} }
    }
  }

  /* ================================================================ THE THING ITSELF
     Two draws, and only while you are near the room. */
  let safe = null, col = null;
  function show(at) {
    if (safe && (!at || Math.abs(safe.x - at.x) + Math.abs(safe.z - at.z) > 0.01)) {
      safe.drop(); safe = null; const C = CBZ.colliders || [], i = C.indexOf(col); if (i >= 0) C.splice(i, 1); col = null; if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root; if (!at || safe || !root || !THREE) return;
    const key = R.key;
    safe = CBZ.ownSafe({ parent: root, x: at.x, y: at.y, z: at.z, yaw: at.yaw, w: W, h: H, d: D, grade: "floor", id: key, name: "the safe", guns: function () { return R && R.key === key ? guns() : []; }, hit: function () { return R && R.forced ? "forced" : null; }, done: save,
      held: function () { return Math.floor(box(key).cash || 0); }, put: function (n) { box(key).cash += n; }, take: function (n) { const S = box(key); n = Math.min(n, Math.floor(S.cash || 0)); S.cash -= n; return n; } });
    if (!safe) return;
    const a = Math.abs(Math.sin(at.yaw)) > 0.5, hw = (a ? D : W) / 2, hd = (a ? W : D) / 2;
    col = { minX: at.x - hw, maxX: at.x + hw, minZ: at.z - hd, maxZ: at.z + hd, y0: at.y, y1: at.y + H, ref: safe.sf.group, noStep: true };
    (CBZ.colliders = CBZ.colliders || []).push(col); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }

  function look() {
    const w = R.by, there = w && !w.dead && w.pos, what = (R.lost > 0 ? money(R.lost) : "") + (R.lost > 0 && R.guns && R.guns.length ? " and " : "") + (R.guns && R.guns.length ? "the " + R.guns.map(gunName).join(", the ") : "");
    const say = "Forced. " + what.charAt(0).toUpperCase() + what.slice(1) + " gone." + (R.saw && there ? " " + R.saw + ": " + w.name + "." : "");
    if (R.saw && there && !R.told) { R.told = true; const M = CBZ.fullMap; if (M && M.setWaypoint) { try { M.setWaypoint(w.pos.x, w.pos.z, w.name); } catch (e) {} } }
    return say;
  }
  const at_it = function () { return !!(safe && safe.busy()); };
  let wired = false;
  const tgt = { pos: { x: 0, y: 0, z: 0 }, x: 0, z: 0 };
  const money = function (n) { return "$" + Math.floor(n).toLocaleString("en-US"); };
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return;
    wired = true;
    I.registerZone({
      id: "room-safe", thumb: "armed", kind: "roomsafe", radius: 1.9, prio: 9, driving: false,
      find: function (px, pz, ctx) {
        if (!R) return null; const at = placeOf(recOf(R.lot, R.label)); if (!at || Math.hypot(at.x - px, at.z - pz) > 1.9) return null;
        const y = ctx && ctx.pos ? ctx.pos.y : at.y; if (Math.abs(y - at.y) > 1.6) return null;
        tgt.x = tgt.pos.x = at.x; tgt.z = tgt.pos.z = at.z; tgt.pos.y = at.y + 0.3; return tgt;
      },
      options: [
        { id: "room-safe-in", slot: "e", prio: 5, campaignSafe: true, canShow: function () { return !!R && !R.forced && !at_it() && Math.floor(g.cash || 0) >= 1; }, label: function () { return "Put in " + money(g.cash || 0); }, onSelect: put },
        { id: "room-safe-out", slot: "e", hold: true, prio: 5, campaignSafe: true, canShow: function () { return !!R && !at_it() && box(R.key).cash >= 1; }, label: function () { return "Take out " + money(R ? box(R.key).cash : 0); }, onSelect: take },
        { id: "room-safe-look", slot: "e", prio: 4, campaignSafe: true, canShow: function () { return !!R && !!R.forced; }, label: "Look", onSelect: look },
        { id: "room-safe-gun-in", slot: "i", prio: 5, campaignSafe: true, canShow: function () { return !!R && !R.forced && !at_it() && guns().length < GUNS && !!heldGun(); }, label: function () { return "Put the " + gunName(heldGun()) + " in"; }, onSelect: gunIn },
        { id: "room-safe-gun-out", slot: "i", hold: true, prio: 5, campaignSafe: true, canShow: function () { return !!R && !at_it() && guns().length > 0; }, label: function () { const G = guns(); return "Take the " + gunName(G[G.length - 1]); }, onSelect: gunOut },
      ],
    });
    if (I.describe) I.describe("roomsafe", function () { const c = R ? box(R.key).cash : 0, n = guns().length; return { label: "Safe", note: R && R.forced ? "forced open" : (c >= 1 ? money(c) : n ? "" : "empty") + (n ? (c >= 1 ? ", " : "") + n + (n > 1 ? " guns" : " gun") : "") }; });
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
      for (const k in S) if (k.indexOf("room:") === 0 && !(L && k === keyOf(L.lot, L.label))) { back += Math.floor(S[k].cash || 0); handBack(S[k]); delete S[k]; }
      if (back > 0) { CBZ.city.addCash(back); save(); }
      first = false;
    }
    if (R && !(L && L.lot === R.lot && L.label === R.label)) close(!!L);
    if (!R && L) R = { key: keyOf(L.lot, L.label), lot: L.lot, label: L.label, forced: false, night: null, lost: 0 };
    // three in the morning went by, awake or asleep somewhere else (phase 0 is 06:00)
    const T = CBZ.dayTime ? Math.floor(CBZ.dayTime() - 0.875) : 0;
    if (three != null && T > three) { if (R) night(); if (CBZ.cityHome && CBZ.cityHome.all) for (const h of CBZ.cityHome.all()) home(h.lot); }
    three = T; ajar();
    const P = CBZ.player, at = R ? placeOf(recOf(R.lot, R.label)) : null;
    show(at && P && P.pos && Math.hypot(P.pos.x - at.x, P.pos.z - at.z) < 26 ? at : null);
  });
  CBZ.cityRoomSafe = { put: put, take: take, night: night, home: home, gunIn: gunIn, gunOut: gunOut, look: function () { return R && R.forced ? look() : ""; }, cash: function () { return R ? box(R.key).cash : 0; }, state: function () { return R ? { label: R.label, cash: box(R.key).cash, forced: R.forced, lost: R.lost, by: R.by ? R.by.name : null } : null; }, place: placeOf };
})();
