/* ============================================================
   city/shopnight.js — THE SHOP IS SHUT. (Gang City, Frontier)

   A shop had a day and no night. Its keeper was gone at dusk, taken away the
   moment you looked elsewhere; the lights stayed on, the door swung open for
   whoever walked at it, and at four in the morning a street of eleven shops was
   eleven lit rooms with nobody in them and the till open.

   WHEN is one table (city/shops.js CBZ.shopHours). WHAT IT MEANS is this file:

     HE GOES HOME. His hour has come: he comes out from behind his counter, goes
     out of the door, puts the light out, turns the key and walks off down the
     street. Who lives over his shop locks it from inside and goes up. With you
     still in there he says so, then says it again, then rings the police; if he
     does not see you he takes the shop for empty, and you are locked in it.
     IT IS SHUT. The street door is locked to you and to everybody (not from
     inside), a hall's roller is down, the floor behind the glass is dark
     (city/household.js), and so is the pavement before it (city/shopglow.js).
     HE COMES BACK in the morning: down the street and in at his door if you are
     there to see it, else he is behind his counter.

   WHO GOES IN ANYWAY goes through the glass or kicks the door in. The drawer
   has its change in it and the safe has the takings (city/shops.js), and what
   stands on the shelves is on the shelves (city/storegoods.js). WHO COMES is
   what the shop is:
     a trade with something to steal has an ALARM: it rings, and a car is sent
     over a small shop somebody SLEEPS: glass wakes him. His light goes on, he
       calls down, he rings, and then he comes down himself with what he has
     the house across the road with its LIGHT ON: they saw it, and they ring
     else nobody. It can all be read from the street before you begin.
   An officer who finds you in there needs no other witness.

   COST: a look at the shops within eighty metres twice in three seconds; a
   record and no mesh for each; one walking keeper at a time per shop.
   PUBLIC: CBZ.shopNight = { shut(lot), dark(lot), keeps(lot), busy(lot), at(x, z), fronts(), lets(door, ped), note(door),
     broken(lot, how), glass(x, z), took(lot, name, n), step(dt), state(lot) }
   LOAD: after city/shops.js, city/errand.js, city/warcalled.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ;
  if (!CBZ || CBZ.shopNight) return;
  const g = CBZ.game || (CBZ.game = {}), CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (CFG.SHOP_NIGHT == null) CFG.SHOP_NIGHT = true;
  // whose door is locked after hours. (A trap, a casino, an arena, a filling station keep their own.)
  const KEEP = { food: 1, bar: 1, store: 1, pharmacy: 1, hardware: 1, clothing: 1, electronics: 1, jewelry: 1, guns: 1, security: 1, pawn: 1, barber: 1, eyewear: 1, gym: 1, chop: 1, carlot: 1, bank: 1, realtor: 1 };
  const ALARM = { bank: 1, jewelry: 1, guns: 1, security: 1, electronics: 1, pharmacy: 1, carlot: 1, pawn: 1 };
  const NEAR = 80, FAR = 125, BELL = 42;                          // m; m; s it rings
  const R = new Map();                                            // lot -> its record, for the shops about you
  let T = 0, acc = 0, scanT = 0, world = null;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos && !P.dead ? P.pos : null; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  function hour() { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }
  function night() { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }                 // (turns at six in the morning)
  function h01(l, k) { return CBZ.hash01 ? CBZ.hash01(l.cx || 0, l.cz || 0, k) : 0.5; }
  function pick(l, a, k) { return a[Math.min(a.length - 1, Math.floor(h01(l, k + night()) * a.length))]; }
  function hyp(a, x, z) { return Math.hypot(a.x - x, a.z - z); }
  function centre(l) { const b = l.building; return { x: Number.isFinite(b.ox) ? b.ox : l.cx, z: Number.isFinite(b.oz) ? b.oz : l.cz }; }
  function within(l, p) { return !!p && !!(CBZ.nightSight && CBZ.nightSight.within ? CBZ.nightSight.within(l, p) : Math.abs(p.x - l.cx) < (l.building.w || l.w || 12) / 2 && Math.abs(p.z - l.cz) < (l.building.d || l.d || 12) / 2); }
  function inside(l) { const P = CBZ.player; return !!P && !P.driving && within(l, you()); }
  function yours(l) { return !!(CBZ.cityOwnsLot && CBZ.cityOwnsLot(l) || CBZ.cityHome && CBZ.cityHome.hasKey && CBZ.cityHome.hasKey(l)); }
  function say(who, text, secs) { if (who && !who.dead && CBZ.citySay) safe(function () { CBZ.citySay(who, text, null, { secs: secs || 2.8, force: true }); }, 0); }
  // a voice out of a window: nobody is drawn, so it hangs at the place it comes from
  function call(x, y, z, text, secs) { if (CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say({ x: x, y: y, z: z }, text, { secs: secs || 3, force: true, ear: 46, wall: true, headY: 0 }); }, 0); }

  // ---------------------------------------------------------------- which shops, and is it their hour
  function keeps(l) { const b = l && l.building; return !!b && CFG.SHOP_NIGHT !== false && !!KEEP[l.kind] && !!b.vendorSpot && b.w > 0 && b.d > 0 && !b._house && !b.motelOf && !b.motel && !b.club && !b.fuelStation && !l.demolished && (!CBZ.shopHours || !!CBZ.shopHours(l.kind, b.name, l)); }      // (what never shuts is none of ours)
  /* A tower has one street door for the shop at its foot and for everybody over it: that one is not the shop's to lock.
     Its floor goes dark and its keeper goes home like the others. */
  function locks(l) { const b = l.building; return keeps(l) && !!b.doors && b.doors.length > 0 && (b.storeys | 0) < 4; }
  function open(l) { return CBZ.cityShopOpenNow ? !!CBZ.cityShopOpenNow(l) : true; }
  function lives(l) { const H = CBZ.household; return !!(H && H.over && (l.building.storeys | 0) > 1 && safe(function () { return H.over(l) !== null; }, false)); }      // (his flat is over it)
  function shut(l) { const r = R.get(l); return r ? r.shut : keeps(l) && !open(l); }
  function dark(l) { const r = R.get(l); return r ? r.dark && !r.up : keeps(l) && !open(l); }

  // ---------------------------------------------------------------- the lock
  function held(dr) { const r = dr._shopNight; return !!r && r.shut && !dr._kicked && !yours(r.lot) && !inside(r.lot); }
  /* WHO MAY OPEN IT. A lock keeps people out, not in: whoever stands in there gets out, whoever lives over it gets in,
     and so does whoever works there within the hour before it opens. (buildings.js doorOccupied) */
  function lets(dr, p) {
    const r = dr && dr._shopNight; if (!r) return true; if (!p || dr._kicked) return !!p; const l = r.lot;
    if (p === r.man || p === r.up || p.vendor === l || p._digs === l || within(l, p.pos)) return true;
    return (p._work === l || p._jobLot === l) && soon(l, 1);
  }
  function soon(l, hrs) { const q = CBZ.shopHours ? CBZ.shopHours(l.kind, l.building.name, l) : null; if (!q) return true; const d = q[0] - hour(); return d > -0.5 && d < hrs; }
  function lock(r) {
    const l = r.lot, b = l.building; if (!locks(l)) return;
    for (const dr of b.doors) {
      if (!dr || dr._shopNight === r && dr._playerLock === held || dr.escape || dr._homeLot || dr._calledUp || dr._ownerLot || dr.demolished) continue;
      dr._shopNight = r; dr._ownerLock = true; dr._playerLock = held; dr._kicked = !!(r.lot._burgled && r.lot._burgled.n === night() && r.lot._burgled.how === "door"); dr.open = false; dr.stay = false; dr.hold = 0; dr.noAuto = false;
    }
    if (b.rollBay && !r.roll && CBZ.warCalled && CBZ.warCalled.roller && !inside(l)) r.roll = safe(function () { return CBZ.warCalled.roller(l); }, null);
  }
  function unlock(r) {
    for (const dr of r.lot.building.doors || []) if (dr && dr._shopNight === r) { dr._shopNight = null; if (dr._calledUp) continue; dr._ownerLock = false; dr._playerLock = null; dr._kicked = false; }
    if (r.roll) { CBZ.warCalled.rollUp(r.roll); r.roll = null; }
  }
  function click(r) { const w = r.way || (r.way = way(r.lot)); if (w && CBZ.sfxAt) safe(function () { CBZ.sfxAt("door_close", w.door.x, w.door.z, { volume: 0.5 }); }, 0); }
  function way(l) { return CBZ.cityErrand ? safe(function () { return CBZ.cityErrand.wayIn(l); }, null) : null; }
  function shutNow(r, heard) { r.shut = r.dark = true; r.t = r.said = 0; lock(r); if (heard) click(r); }
  function openUp(r, heard) { r.shut = r.dark = false; r.t = r.said = 0; unlock(r); if (heard) click(r); }

  // ---------------------------------------------------------------- the keeper
  function troubled(v) { return !!(v.surrender || v.poseHandsUp || v.rage || v._covered || v.restraint || v.ragdoll || v.ko > 0 || v.reportState || (v.fear || 0) > 4 || v.state === "flee" || v.state === "fight" || v.state === "surrender" || CBZ.vitals && CBZ.vitals.state && CBZ.vitals.state(v) !== "ok"); }
  function unseen(p) { return CBZ.leave ? CBZ.leave.unseen(p) : false; }
  function sees(v) {
    const P = you(); if (!P || !v.pos || Math.abs((P.y || 0) - (v.pos.y || 0)) > 1.8 || Math.hypot(P.x - v.pos.x, P.z - v.pos.z) > 18) return false;
    if (CBZ.hiding && CBZ.hiding.in && CBZ.hiding.in()) return false;
    return !(CBZ.wallBetween && CBZ.wallBetween(v.pos.x, v.pos.z, P.x, P.z, (v.pos.y || 0) + 1.35));
  }
  function gone(v) { if (CBZ.cityDespawnPed) CBZ.cityDespawnPed(v); }
  // off his post, and on his own feet (city/errand.js walks him)
  function take(r, v) { const b = r.lot.building; if (b.vendor === v) b.vendor = null; v.vendor = null; v._shopMan = r.lot; v._keepFree = false; r.man = v; r.pt = r.pt0 = r.bt = 0; r.hid = 0; CBZ.cityErrand.hold(v); }
  // something has happened to him: he is the shop's keeper again, and city/keepers.js knows what he does
  function giveBack(r, loose) { const v = r.man; r.man = null; r.ph = ""; r.dark = r.shut; if (!v || v.dead) { if (v) r.lot.building.vendor = v; return; } v.controlled = false; v._navOk = false; v.moveOrder = null; v._errandTo = null; v._keepThrough = false; v.vendor = r.lot; v._shopMan = null; if (loose) v._keepFree = true; r.lot.building.vendor = v; }

  function closing(r, d) {
    const l = r.lot, b = l.building, v = b.vendor, in_ = inside(l);
    if (v && v.dead) return;                                      // (nobody is left to lock it)
    if (!v) { shutNow(r); return; }
    if (troubled(v) || CBZ.cityMenuOpen) { r.t = 0; return; }
    if (in_ && l.kind === "chop") { r.t = 0; return; }              // (your car is on his lift)
    if (in_) {
      if (sees(v)) {
        r.lost = 0; r.t += d;
        const c = r.said || 0, since = T - (r.saidT || 0);
        if (c === 0) { r.said = 1; r.saidT = T; say(v, pick(l, ["We're shutting.", "That's it for today. We're shutting.", "Last one out, please. We're shutting."], 11)); }
        else if (c === 1 && since > 14) { r.said = 2; r.saidT = T; say(v, pick(l, ["Out, please. I want to go home.", "Come on. Out. I want to lock up."], 12)); }
        else if (c === 2 && since > 18) {
          r.said = 3; r.saidT = T; say(v, "Right. I'm ringing the police.", 3); v.reportState = "phone"; r.phone = v; r.phoneT = T + 6;
          if (CBZ.cityCrime) safe(function () { CBZ.cityCrime(15, { x: v.pos.x, z: v.pos.z, type: "trespass", instant: true }); }, 0);
          ring(r, 0);
        }
        return;
      }
      if (r.said && (r.lost = (r.lost || 0) + d) < 7) return;       // (he looks round for you)
    } else if (unseen(v.pos)) { if ((r.hid = (r.hid || 0) + d) > 1.5) { gone(v); b.vendor = null; shutNow(r, near(l, 30)); } return; }
    r.hid = 0; r.way = way(l);
    if (!r.way) return;
    r.lives = lives(l) && !!stairs(l); take(r, v); r.ph = "floor";
  }
  function near(l, m) { const P = you(); return !!P && hyp(P, l.cx, l.cz) < m; }

  function leaves(r) {
    const v = r.man; r.man = null; r.ph = ""; if (!CBZ.leave) { gone(v); return; }
    const c = r.lives ? stairs(r.lot) : null, E = CBZ.cityErrand;
    CBZ.leave.go(v, { route: c ? [c] : null, walk: function (b, x, z) { E.go(b, x, z); }, remove: gone, hidden: r.lives ? 0 : 2.5, tag: "shop" });
  }
  // the foot of the stairs in it, on the shop's floor
  function stairs(l) { const b = l.building, c = b._stairCore, h = c && c.head; if (!h) return null; const a = +b.frameYaw || 0, C = Math.cos(a), S = Math.sin(a), o = centre(l), x = h.x + (h.nx || 0) * 0.6, z = h.z + (h.nz || 0) * 0.6; return { x: o.x + x * C + z * S, z: o.z - x * S + z * C }; }

  // how long that way may take him, round what stands in it (a shop downtown is twenty-five metres deep: fourteen seconds, once for all, ended half way)
  function goes(v, q) { return 10 + hyp(v.pos, q.x, q.z) / 0.7; }

  // one step of whoever is on his way home, or in
  function walk(r, d) {
    const v = r.man, E = CBZ.cityErrand, w = r.way, l = r.lot;
    if (!v || v.dead || !v.pos || v.group && !v.group.parent) { r.man = null; r.ph = ""; if (v && v.dead) l.building.vendor = v; return; }
    if (troubled(v)) { giveBack(r, true); return; }
    r.pt += d;
    const to = function (q, m) { return hyp(v.pos, q.x, q.z) < m; }, next = function (p) { r.ph = p; r.pt = r.pt0 = 0; };
    const out = r.ph === "floor" || r.ph === "door" || r.ph === "key";
    // you have gone, and nobody sees him do the rest
    if (out && !near(l, 24) && unseen(v.pos)) { if ((r.hid += d) > 2) { r.man = null; r.ph = ""; gone(v); shutNow(r); return; } } else if (out) r.hid = 0;
    switch (r.ph) {
      case "floor": {
        const at = w.inside; if (!r.pt0) r.pt0 = goes(v, at); if (!to(at, 0.85) && r.pt < r.pt0) { E.go(v, at.x, at.z); break; }
        if (r.pt >= r.pt0 && !to(at, 2.2)) { if (unseen(v.pos)) { r.man = null; r.ph = ""; gone(v); shutNow(r); } else E.stand(v); break; }        // (he cannot get round his counter: he stands there till you look away)
        next(r.lives ? "key" : "door"); break;
      }
      case "door": if (!to(w.out, 0.55) && r.pt < 7) E.through(v, w.out, 1.5, w); else next("key"); break;
      case "key":
        E.stand(v); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(v, w.door.x, w.door.z, 0.5);
        if (r.pt > 0.5) r.dark = true;
        if (r.pt > 1.7) { shutNow(r, true); leaves(r); }
        break;
      // the morning: down the street, the key, the light, and behind his counter
      case "come": if (!to(w.out, 0.8) && r.pt < 45) E.go(v, w.out.x, w.out.z); else next("unlock"); break;
      case "unlock": E.stand(v); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(v, w.door.x, w.door.z, 0.5); if (r.pt > 1.5) { openUp(r, true); next("in"); } break;
      case "in": if (!to(w.inside, 0.6) && r.pt < 7) E.through(v, w.inside, 1.5, w); else next("post"); break;
      case "post": { const s = l.building.vendorSpot; 
        // (he is put exactly on his spot only while nobody looks; else he stands where he has walked to)
        if (unseen(v.pos) && unseen({ x: s.x, y: v.pos.y, z: s.z })) { v.pos.x = s.x; v.pos.z = s.z; if (CBZ.bodyTeleported) CBZ.bodyTeleported(v); }
        if (!r.pt0) r.pt0 = goes(v, s); if (!to(s, 0.9) && r.pt < r.pt0) { E.go(v, s.x, s.z); break; }
        const there = to(s, 1.1); giveBack(r, !there); if (there && s.face != null && CBZ.cityPedFaceYaw) CBZ.cityPedFaceYaw(v, s.face, 1.5); break; }
      default: giveBack(r, true);
    }
  }

  function opening(r, d) {
    const l = r.lot, b = l.building, v = b.vendor; r.t += d;
    if (v && !v.dead) { openUp(r, near(l, 20)); return; }
    if (v || r.t > 25 && !near(l, 60)) { openUp(r); return; }        // (too far off for anybody to be posted: city/peds.js)
    // most mornings nobody watches, and he is simply there (city/peds.js cityStaffVendors); with you before the glass he comes on foot
    if (r.t > 6 && !(r.tryT > T)) { r.tryT = T + 4; comes(r); }
    if (r.t > 90) openUp(r);
  }
  const spot = { x: 0, y: 0, z: 0 };
  function comes(r) {
    const l = r.lot, w = r.way = way(l); if (!w || !CBZ.cityPostVendor || !CBZ.npcMintSafe) return;
    for (let i = 0; i < 12; i++) {
      const a = h01(l, 40 + i) * 6.283, m = 18 + 20 * h01(l, 60 + i), x = w.out.x + Math.sin(a) * m, z = w.out.z + Math.cos(a) * m;
      if ((x - w.door.x) * w.nx + (z - w.door.z) * w.nz > -1 || !CBZ.npcMintSafe(x, z, 10)) continue;             // (on the street's side, and where you do not see him begin)
      spot.x = x; spot.z = z; spot.y = CBZ.floorAt ? +CBZ.floorAt(x, z) || 0 : 0; const x0 = x, z0 = z; if (CBZ.collide) { CBZ.collide(spot, 0.4, spot.y + 0.3, spot.y + 1.7); if (Math.hypot(spot.x - x0, spot.z - z0) > 0.05) continue; }
      const v = CBZ.cityPostVendor(l); if (!v) return;
      v.pos.x = x; v.pos.z = z; v.pos.y = spot.y; if (CBZ.bodyTeleported) CBZ.bodyTeleported(v);
      take(r, v); r.ph = "come"; return;
    }
  }

  // ---------------------------------------------------------------- somebody has got in
  function ring(r, after) { const q = r.lot._burgled; r.call = T + after; if (q) q.rang = true; }
  function phone(r) {
    r.call = 0; const l = r.lot, w = r.way || (r.way = way(l)); if (!w || !CBZ.cityPoliceCall) return;
    safe(function () { return CBZ.cityPoliceCall({ x: w.out.x, z: w.out.z, lot: null, alarm: true, last: function () { const P = you(); return P && near(l, 60) ? { x: P.x, z: P.z } : null; } }); }, null);
    r.sent = T;
  }
  // who is up across the way, with a window on this street: a house, or the flat over a shop
  function neighbour(l) {
    const A = CBZ.city && CBZ.city.arena, H = CBZ.household, w = way(l); if (!A || !H || !w) return null; let best = null, bd = 46;
    for (const L of [A.lots, A.homeLots]) for (const o of L || []) {
      if (!o || o === l || !o.building || Math.abs(o.cx - l.cx) > 60 || Math.abs(o.cz - l.cz) > 60) continue; const d = hyp(w.out, o.cx, o.cz); if (d >= bd || yours(o)) continue;
      if (safe(function () { return H.lit(o); }, null) === true || safe(function () { return H.over(o); }, null) === true) { bd = d; best = o; }
    }
    return best;
  }
  function broken(l, how) {
    if (!keeps(l) || !shut(l) || yours(l)) return false;
    const n = night(); if (l._burgled && l._burgled.n === n) { if (how === "door") l._burgled.how = "door"; return false; }
    const q = l._burgled = { n: n, how: how, at: T, took: 0, rang: false, who: "nobody" }, r = R.get(l) || record(l); r.way = r.way || way(l); r.in = false; r.caught = false;
    const c = centre(l), H = CBZ.household;
    if (ALARM[l.kind]) { q.who = "alarm"; r.bell = T + BELL; r.bellT = 0; ring(r, 10 + 12 * h01(l, 71)); return true; }
    if (lives(l) && H.home && H.home(c.x, c.z)) { q.who = "upstairs"; r.wake = T + (H.up(c.x, c.z) ? 1.6 : 4 + 5 * h01(l, 72 + n)); r.wakeN = 0; return true; }
    const o = neighbour(l); if (o) { q.who = "neighbour"; r.shout = T + 5 + 4 * h01(l, 73); r.from = o; }
    return true;
  }
  // a pane has gone, by whoever's hand: is it one of ours
  function glass(x, z) { for (const r of R.values()) if (r.shut) { const c = centre(r.lot), b = r.lot.building, m = Math.max(b.w, b.d) / 2 + 1.2; if (Math.abs(x - c.x) < m && Math.abs(z - c.z) < m && (within(r.lot, { x: x, z: z, y: 0 }) || Math.abs(Math.abs(x - c.x) - b.w / 2) < 1 || Math.abs(Math.abs(z - c.z) - b.d / 2) < 1)) { broken(r.lot, "glass"); return true; } } return false; }
  // off his shelf while he slept: his shelf is short in the morning (Frontier: src/frontier/goods.js)
  function took(l, name, n) { if (!l || !keeps(l) || !shut(l)) return; const q = l._burgled; if (q) q.took += n || 1; const F = CBZ.frontier && CBZ.frontier.trade; if (F && F.taken) safe(function () { F.taken(l, name, n || 1); }, 0); }

  // the shop that has been broken into, five times a second while anything of it goes on
  function after(r, d) {
    const l = r.lot, w = r.way || (r.way = way(l)), P = you(); if (!w) return;
    const in_ = inside(l); if (in_ && l._burgled && l._burgled.n === night()) r.in = true;
    if (r.bell) { if (T > r.bell) r.bell = 0; else if (T > r.bellT) { r.bellT = T + 2.6; if (CBZ.sfxAt) safe(function () { CBZ.sfxAt("shopalarm", w.door.x, w.door.z); }, 0); if (!r.rung) { r.rung = true; if (CBZ.cityAlarm) CBZ.cityAlarm(w.door.x, w.door.z, 24, 0.5, null); } } }
    else r.rung = false;
    if (r.shout && T > r.shout) { r.shout = 0; const o = r.from, b = o.building, y = (Number.isFinite(b.oy) ? b.oy : 0) + ((b.storeys | 0) > 1 ? (b.FH || 3.4) + 1.5 : 1.7), c = centre(o), k = Math.max(0.1, Math.hypot(w.out.x - c.x, w.out.z - c.z)), m = Math.min(b.w || 10, b.d || 10) / 2;
      call(c.x + (w.out.x - c.x) / k * m, y, c.z + (w.out.z - c.z) / k * m, pick(l, ["Hey! What are you doing over there?", "I can see you! I'm ringing the police!", "Oi! Get away from that shop!"], 74), 3.4); ring(r, 9 + 8 * h01(l, 75)); }
    if (r.wake) upstairs(r, in_, P);
    if (r.up) guards(r, d, in_, P);
    /* A LIGHT IN A SHOP THAT IS SHUT. You put it on to see what you were doing; so does whoever walks past. */
    const lamp_ = l.building._shopRoom, on = in_ && lamp_ && lamp_.sw === true && !r.up;
    r.onT = on ? (r.onT || 0) + d : 0;
    if (r.onT > 18 && !r.call && !r.sent && l._burgled && !l._burgled.rang) { r.onT = -20; if (passer(w) || neighbour(l)) ring(r, 6); }
    if (r.call && T > r.call) phone(r);
    // the officer who finds you in it
    if (r.sent && !r.caught && P && T - r.sent < 200 && (in_ || r.in && near(l, 22) && T - l._burgled.at < 150)) for (const c of CBZ.cityCops || []) {
      if (!c || c.dead || !c.pos || c.ko > 0 || hyp(c.pos, w.door.x, w.door.z) > 24 || hyp(c.pos, P.x, P.z) > 26 || CBZ.wallBetween && CBZ.wallBetween(c.pos.x, c.pos.z, P.x, P.z, (c.pos.y || 0) + 1.45)) continue;
      r.caught = true; say(c, in_ ? "Police! Come out of there!" : "You there! Hold it!", 2.6); if (CBZ.cityCrime) safe(function () { CBZ.cityCrime(60, { x: P.x, z: P.z, type: l._burgled && l._burgled.n === night() ? "burglary" : "trespass", instant: true }); }, 0); break;
    }
  }
  function passer(w) { const L = CBZ.cityPedsNear && CBZ.cityPedsNear() || CBZ.cityPeds || []; for (const p of L) if (p && p.pos && !p.dead && !p.vagrant && !p.gang && !p.inCar && !(p.ko > 0) && !p.asleep && hyp(p.pos, w.out.x, w.out.z) < 26 && !(CBZ.wallBetween && CBZ.wallBetween(p.pos.x, p.pos.z, w.out.x, w.out.z, (p.pos.y || 0) + 1.4))) return p; return null; }
  // over the shop: he wakes, he calls, he rings, he comes down
  function upstairs(r, in_, P) {
    const l = r.lot, b = l.building; if (T < r.wake) return;
    const c = centre(l), w = r.way, y = (Number.isFinite(b.oy) ? b.oy : 0) + (b.FH || 3.4) + 1.5, at = function (s, secs) { call(w.door.x, y, w.door.z, s, secs); };
    if (r.wakeN === 0) { r.wakeN = 1; r.wake = T + 3.6; if (CBZ.household.wake) CBZ.household.wake(c.x, c.z, 260); at(pick(l, ["Who's that? Who's down there?", "What was that? Is somebody down there?"], 76), 3); return; }
    if (r.wakeN === 1) { r.wakeN = 2; r.wake = T + 5; r.has = h01(l, 77); at(r.has < 0.5 ? "I've got a shotgun up here and I'm coming down!" : "I've rung the police! They're on their way!", 3.2); ring(r, r.has < 0.5 ? 14 : 5); return; }
    // (the ones with no gun stay up there with the door shut)
    if (r.has >= 0.5 || T > r.wake + 40) { r.wake = 0; return; }
    if (!P || !in_ || l.building.vendor || !CBZ.cityPostVendor) return;
    const f = stairs(l), s = b.vendorSpot, q = f && unseen({ x: f.x, y: P.y, z: f.z }) ? f : unseen({ x: s.x, y: P.y, z: s.z }) ? s : null; if (!q) return;                // (not in front of your eyes: look away, and he is down)
    const v = CBZ.cityPostVendor(l); if (!v) { r.wake = 0; return; }
    if (q !== s) { v.pos.x = q.x; v.pos.z = q.z; if (CBZ.bodyTeleported) CBZ.bodyTeleported(v); }
    v.armed = true; v.weapon = r.has < 0.3 ? "Shotgun" : "Pistol"; v.ammo = Math.max(v.ammo || 0, 12); v.nerve = 0.75; v._keepFree = false;
    r.wake = 0; r.up = v; r.upT = 0; r.quiet = 0; if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(v, P.x, P.z, 1.5); say(v, pick(l, ["Get out of my shop!", "Stand still! Out! Out of my shop!"], 78), 2.6);
  }
  // he is down there with you, or with nobody
  function guards(r, d, in_, P) {
    const v = r.up, l = r.lot; if (!v || v.dead || v.group && !v.group.parent) { r.up = null; return; }
    const eye = sees(v); if (eye && !r.known) { r.known = true; if (CBZ.cityCrime) safe(function () { CBZ.cityCrime(45, { x: P.x, z: P.z, type: "burglary", instant: true }); }, 0); }
    if (v.surrender || v.rage || v.state === "fight" || v.state === "flee" || v.ko > 0) { r.quiet = 0; return; }
    if (in_ && eye) { r.quiet = 0; r.upT += d; if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(v, P.x, P.z, 0.4); if (r.upT > (CBZ.cityHasGun && CBZ.cityHasGun() ? 1.6 : 5)) v.rage = PA(); return; }        // (and then he fires: city/keepers.js)
    // it is over: he waits a while, and goes up again when nobody looks
    r.quiet += d; if (r.quiet > 22 && !in_ && unseen(v.pos)) { r.up = null; r.known = false; l.building.vendor = null; gone(v); }
  }

  // ---------------------------------------------------------------- the round of the shops about you
  function record(l) { const r = { lot: l, shut: false, dark: false, t: 0, said: 0, man: null, ph: "", up: null, hid: 0, sent: 0, call: 0 }; R.set(l, r); if (!open(l) && !(l.building.vendor && !l.building.vendor.dead)) shutNow(r); return r; }
  function forget(r) { if (r.man) { const v = r.man; r.man = null; gone(v); } if (r.up) { const v = r.up; r.up = null; r.lot.building.vendor = null; gone(v); } unlock(r); R.delete(r.lot); }
  function busy(l) { const r = R.get(l); return !!r && !!(r.up || r.man || !r.shut && l.building.vendor && !open(l)); }
  function scan(A) {
    const P = you(); if (!P) return;
    for (const r of Array.from(R.values())) if (r.lot.demolished || !keeps(r.lot) || !(Math.abs(r.lot.cx - P.x) < FAR && Math.abs(r.lot.cz - P.z) < FAR)) forget(r);
    for (const l of A.shopLots || []) if (l && Math.abs(l.cx - P.x) < NEAR && Math.abs(l.cz - P.z) < NEAR && !R.has(l) && keeps(l)) record(l);
  }
  function morning(r) {                                            // he found it so
    const q = r.lot._burgled, v = r.lot.building.vendor; if (!q || q.n === night() || q.told || !v || v.dead || troubled(v) || !near(r.lot, 14) || !sees(v) || hyp(you(), v.pos.x, v.pos.z) > 6) return;
    q.told = true; say(v, q.took > 2 ? "Somebody was in here last night. Half my shelf is gone." : q.how === "door" ? "Mind the door. Somebody kicked it in last night." : "Mind the glass. Somebody was in here last night.", 3.4);
  }
  function step(dt) {
    T += dt; if ((acc += dt) < 0.2) return; const d = Math.min(0.5, acc); acc = 0;
    const A = g.mode === "city" && CBZ.city && CBZ.city.arena;
    if (!A || CFG.SHOP_NIGHT === false || CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) { if (R.size) for (const r of Array.from(R.values())) forget(r); return; }
    if (A !== world) { world = A; R.clear(); }
    if ((scanT -= d) <= 0) { scanT = 0.7; scan(A); }
    wire();
    for (const r of R.values()) {
      if (r.phone && T > r.phoneT) { if (r.phone.reportState === "phone") r.phone.reportState = null; r.phone = null; }
      if (r.sent && T - r.sent > 240) r.sent = 0;
      if (r.man) walk(r, d);
      else if (open(r.lot)) { if (r.up) { if (r.lot.kind !== "guns" && r.lot.kind !== "security") r.up.armed = false; r.up = null; r.known = false; } if (r.shut) opening(r, d); else { r.t = r.said = 0; morning(r); } }
      else if (!r.shut) closing(r, d);
      else lock(r);                                               // (a shell that was raised after the record has new doors)
      if (r.bell || r.call || r.wake || r.up || r.shout || r.sent || r.shut && r.lot.building._shopRoom && r.lot.building._shopRoom.sw === true || r.shut && r.lot._burgled && r.lot._burgled.n === night() && near(r.lot, 40)) after(r, d);
    }
  }

  // ---------------------------------------------------------------- the door by the thumb, and the switch inside it
  function clock(h) { const n = Math.floor(h), W = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"]; return (h - n > 0.4 ? "half past " : "") + W[n % 12]; }
  function lotOf(dr) { return dr && dr._shopNight ? dr._shopNight.lot : null; }
  function note(dr) { const l = lotOf(dr); if (!l) return ""; const q = CBZ.shopHours ? CBZ.shopHours(l.kind, l.building.name, l) : null; return (q ? "Shut. Opens at " + clock(q[0]) : "Shut") + (ALARM[l.kind] ? ". There is an alarm on it" : lives(l) ? ". Somebody lives over it" : ""); }
  // the shop that stands at a point (city/citystaff.js: whose people are these)
  function at(x, z) { const A = CBZ.city && CBZ.city.arena; for (const l of A && A.shopLots || []) if (l && Math.abs(l.cx - x) < 40 && Math.abs(l.cz - z) < 40 && keeps(l) && within(l, { x: x, z: z, y: 0 })) return l; return null; }
  function fronts() { const L = []; for (const r of R.values()) if (r.shut && locks(r.lot)) L.push(r.lot); return L; }
  function atDoor() {
    const P = CBZ.player, p = you(); if (!p || P.driving || P._aircraft) return null; let best = null, bd = 2.2;
    for (const r of R.values()) if (r.shut) for (const dr of r.lot.building.doors || []) if (dr && dr._shopNight === r && held(dr)) { const d = Math.hypot(dr.wx - p.x, dr.wz - p.z); if (d < bd) { bd = d; best = dr; } }
    return best;
  }
  let wired = false, tried = null, triedT = -99;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    const t = { x: 0, z: 0, pos: { x: 0, y: 1.2, z: 0 }, lot: null };
    I.registerZone({ id: "zone-shop-light", kind: "shoplight", radius: 2.2, prio: 5, driving: false,
      find: function (px, pz) {
        if (!CBZ.household || !CBZ.household.switchable) return null;
        for (const r of R.values()) { const w = r.way; if (!r.shut || !w && !(r.way = way(r.lot)) || !inside(r.lot) || hyp(r.way.inside, px, pz) > 2.2) continue; t.x = t.pos.x = r.way.inside.x; t.z = t.pos.z = r.way.inside.z; t.lot = r.lot; return CBZ.household.switchable(r.lot.building, you()) ? t : null; }
        return null;
      },
      options: [{ id: "shop-light", slot: "k", prio: 5, label: function (q) { return CBZ.household.shopLit(q.lot) ? "Light off" : "Light on"; }, onSelect: function (q) { CBZ.household.flip(q.lot.building, you()); } }] });
    if (I.describe) I.describe("shoplight", function (q) { return { label: q.lot.building.name || "Shop", note: "" }; });
  }
  // inside it, by its door: the light
  function switch_() {
    const p = you(), H = CBZ.household; if (!p || !H || !H.switchable) return null;
    for (const r of R.values()) if (r.shut && r.way && hyp(r.way.inside, p.x, p.z) < 2.2 && inside(r.lot)) { const b = r.lot.building; if (!H.switchable(b, p)) return null; return { name: "", set: [{ id: "shop-light", label: H.shopLit(r.lot) ? "Light off" : "Light on", fn: function () { H.flip(b, you()); } }] }; }
    return null;
  }
  // (a thumb must not break into a shop by a slip: the handle first, and only then the foot)
  (CBZ.dockWords = CBZ.dockWords || []).push(function () {
    if (g.mode !== "city" || !R.size) return null; const dr = atDoor(); if (!dr) return switch_(); const l = lotOf(dr), again = tried === dr && T - triedT < 15;
    return { name: l.building.name || "", set: again ? [{ id: "shop-kick", label: "Kick in", fn: function () { if (CBZ.cityHome && CBZ.cityHome.kickIn) CBZ.cityHome.kickIn(dr); } }]
      : [{ id: "shop-try", label: "Try the door", fn: function () { tried = dr; triedT = T; if (CBZ.sfx) CBZ.sfx("empty"); if (CBZ.city && CBZ.city.note) CBZ.city.note(note(dr) + ".", 2.6); } }] };
  });

  CBZ.onUpdate(35.2, step);                                        // (before city/peds.js staffs the counters: 35.4)
  CBZ.shopNight = { who: function (l) { const r = R.get(l); return r ? r.man || r.up : null; },      // (the keeper on his way, or the one who has come down)
    shutsAt: function (l) { const q = CBZ.shopHours ? CBZ.shopHours(l.kind, l.building.name, l) : null; return q ? q[1] + 0.7 * h01(l, 7108) : null; },      // (shops.js SALT.shuts)
    shut: shut, dark: dark, keeps: keeps, busy: busy, fronts: fronts, at: at, lets: lets, lotOf: lotOf, note: note, broken: broken, glass: glass, took: took, step: step,
    state: function (l) { const r = R.get(l); return r ? { shut: r.shut, dark: dark(l), ph: r.ph, man: !!r.man, up: !!r.up, call: r.call, sent: r.sent, who: l._burgled && l._burgled.who } : null; } };
})();
