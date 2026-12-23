/* ============================================================
   city/hardware.js — WHO WANTS A TANK.

   The dearest things in this world to steal were worth nothing: a tank or a jet
   out of Fort Brandt could be driven or flown until somebody burned it, or put
   into a hangar for a million; nobody bought one, and nobody ever said a word
   about the fort. Two people do now.

     THE MECHANIC   city/chopshop.js: by day a slow repair shop, after eight what
                    it is called. Once you have sold him a car that was not yours
                    he says what he would pay more for, and where the fort's fence
                    is torn (it is: world/basekit.js, behind the fuel tanks), and
                    marks it on your map. Anything of the army's on wheels or
                    tracks, left beside his shop after dark with nobody behind you,
                    he buys as it stands.
     THE STRIP      Steal something that flies, shake off whoever comes up after
                    you, and a voice you do not know is on the radio: where to put
                    it down, and what it is worth to him. He stands there with a
                    pickup. Get out beside him.

   WHAT IT IS WORTH   off the dealer's own list (city/phone_apps.js), a part of it
                    the smaller the dearer the thing is (there are not many who
                    want a bomber), and what has been shot off it comes off.
   WHERE IT GOES    it stands there until nobody is looking, then it is gone, and
                    out of the fort's books.

   The verb is on the machine itself (the "milvehicle" layer of city/militaryvehicles.js).
   PUBLIC  CBZ.hardware = { worth(rec), offer(rec) -> { pay, who, no } | null, sell(rec), audit() }
   Cost: one look a second; nothing while you sit in no such thing and stand at no shop.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.hardware) return;
  const g = CBZ.game, hyp = Math.hypot, NEAR_SHOP = 26, NEAR_MAN = 55, QUIET = 6;      // m, m, s without a star before the voice comes on
  const money = (n) => "$" + Math.round(n).toLocaleString("en-US"), P = () => CBZ.player, stars = () => g.wanted | 0;
  const note = (s, t, o) => { if (CBZ.city && CBZ.city.note) { try { CBZ.city.note(s, t || 3, o); } catch (e) {} } };
  const say = (m, s) => { if (m && !m.dead && CBZ.citySay) { try { CBZ.citySay(m, s, "#ffffff", 3.4); } catch (e) {} } };
  const hour = () => (CBZ.citySunHour ? CBZ.citySunHour() : 12), night = () => { const h = hour(); return h >= 20 || h < 4; }, today = () => (CBZ.paceDay ? CBZ.paceDay() | 0 : 0);
  // kept in the save: { told: day the mechanic said it, wrote: day of his message, sold: n, lorry: he has told you of it }
  function book() { const w = g.cityWorld, host = w && w.version === 2 ? w : g; return host.hardware || (host.hardware = { told: 0, wrote: 0, sold: 0 }); }
  const keep = () => { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } };

  // ---- what it is worth -------------------------------------------------------
  function listed(rec) {
    const H = CBZ.cityHardwareList || null, id = rec && rec.unitId, kind = rec && rec.airframeType; if (!H || !rec) return 0;
    for (const L of [H.ground, H.air]) for (const q of L || []) if ((id && q.unitId === id) || (!id && kind && q.airframeType === kind)) return q.price;
    return 0;
  }
  const pay = (price, left) => (price > 0 ? Math.round(60 * Math.pow(price, 0.55) * (0.35 + 0.65 * Math.max(0, Math.min(1, left))) / 500) * 500 : 0);
  const flies = (rec) => rec.kind === "heli" || rec.kind === "plane";
  function whole(rec) { if (flies(rec)) return rec.left == null ? 1 : rec.left; const u = rec.group && rec.group.userData && rec.group.userData.unitVeh, v = u && u.vs; return v ? Math.max(0, v.hp / (v.maxHp || 1)) * (v.mobility ? 0.8 : 1) : 1; }
  const worth = (rec) => pay(listed(rec), whole(rec));
  const nameOf = (rec) => (rec.model && rec.model.name) || rec.name || (flies(rec) ? "The aircraft" : "The machine");

  // ---- who is there -------------------------------------------------------------
  const keeperOf = (S) => { const b = S && S.lot && S.lot.building, m = b && b.vendor; return m && !m.dead && !(m.ko > 0) && m.group ? m : null; };
  function shopAt(x, z, r) { const C = CBZ.chopShop; let best = null, bd = r; if (C && C.shops) C.shops.forEach((S) => { if (!S.bay) return; const d = hyp(S.bay.x - x, S.bay.z - z); if (d < bd) { bd = d; best = S; } }); return best; }
  const D = { man: null, car: null, at: null, rec: null, quiet: 0, said: 0, t: 0, watch: 0, paid: new WeakSet(), gone: [], line: null };
  /* WHERE HE STANDS: beside the runway of the small field, half way along, on the grass (not at Halloran, which has
     police of its own). In Frontier it is Marigold and the broker there: he sells them by day and asks nothing. */
  function strip() {
    const F = CBZ.frontier && CBZ.frontier.on ? CBZ.frontier : null, f = F && F.airfields && F.airfields[0]; if (F) return f && f.broker ? { x: f.broker[0], z: f.broker[1], name: "Marigold", broker: true, r: 90 } : null;
    // (standing, or as it will stand: a phone builds the field when you come near it, and until then he had no strip to name)
    let ap = null; for (const q of (CBZ.airports || []).concat(CBZ.airportPlans || [])) if (!q.hub && q.runway && (!ap || q.id === "capeharbor-air" && ap.id !== q.id)) ap = q; if (!ap) return null;
    const off = ap.runway.w / 2 + 16, c = Math.cos(ap.yaw || 0), s = Math.sin(ap.yaw || 0), w = { x: ap.x + off * s, z: ap.z + off * c }; return { mid: { x: ap.x, z: ap.z }, x: w.x, z: w.z, yaw: ap.yaw || 0, name: ap.city || ap.name, r: NEAR_MAN };
  }
  const manAt = () => (D.man && !D.man.dead && !(D.man.ko > 0) ? D.man : null);
  // null: nobody here buys it. no: he would, but not like this (and says so)
  function offer(rec) {
    if (!rec || rec.destroyed || rec.fuse > 0 || rec._sold || !rec.pos || !(listed(rec) > 0)) return null; let who = null, no = "";
    if (flies(rec)) { if (!D.at || hyp(rec.pos.x - D.at.x, rec.pos.z - D.at.z) > D.at.r) return null; who = manAt(); }
    else { who = keeperOf(shopAt(rec.pos.x, rec.pos.z, NEAR_SHOP)); if (who && !night()) no = "dark"; }
    if (!who) return null; if (stars() > 0) no = "law"; return { pay: worth(rec), who: who, no: no };
  }
  const NO = { dark: "In daylight? Bring it back after eight.", law: "Not with them behind you. Lose them first." };
  function label(rec) { const o = offer(rec), s = !o ? "" : o.no === "dark" ? "Sell it, after dark" : o.no === "law" ? "Sell it, once nobody follows you" : "Sell it " + money(o.pay), V = CBZ.cityVerbWord; if (s && V && V.keep) V.keep(s); return s; }
  function sell(rec) {
    const o = offer(rec), p = P(); if (!o || !p || p._aircraft || p.driving) return false; if (o.no) { say(o.who, NO[o.no]); return false; }
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(o.pay); if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(20); if (CBZ.sfx) { try { CBZ.sfx("coin"); } catch (e) {} }
    rec._sold = true; rec.taken = true; rec.hot = false; rec.owned = false; D.gone.push(rec); if (D.rec === rec) D.rec = null; const b = book(); b.sold++; if (!b.told) b.told = today() || 1; keep(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    say(o.who, flies(rec) ? "Leave the key where it is. You were never here." : "I never saw it. Walk."); note(nameOf(rec) + ", " + money(o.pay) + ".", 3.4);
    // (the first one pays for a second word: city/baselorry.js, its hours and its canvas)
    if (!flies(rec) && !b.lorry && CBZ.fortLorry) { b.lorry = 1; keep(); D.line = { t: 4.6, m: o.who, s: "Their lorry leaves at half past seven, at a quarter to two and at eight. Nobody looks under the canvas." }; }
    return true;
  }

  // ---- the machine is gone when nobody looks --------------------------------------
  const unseen = (x, z, r) => { const p = P(); return !p || !p.pos || hyp(p.pos.x - x, p.pos.z - z) > r && (!CBZ.npcMintSafe || CBZ.npcMintSafe(x, z, r)); };
  function clear() {
    for (let i = D.gone.length - 1; i >= 0; i--) {
      const r = D.gone[i]; if (r.group && r.group.parent && !unseen(r.pos.x, r.pos.z, 90)) continue; D.gone.splice(i, 1); r.destroyed = true;
      if (r.collider && CBZ.colliderRemove) { try { CBZ.colliderRemove(r.collider); } catch (e) {} } if (r.group) { r.group.visible = false; if (r.group.parent) r.group.parent.remove(r.group); }
    }
  }

  // ---- the mechanic says it ----------------------------------------------------------
  // the torn bay is in the west wire (base-local z of its middle: world/basekit.js P.tears)
  function torn() { const B = CBZ._militaryBase || CBZ.fortPlanBase, q = B && B.plan && B.plan.tears && B.plan.tears[0]; return B && B.center && q && q.side === "west" ? { x: B.minX - 14, z: B.center.z + q.at } : null; }
  function mark(x, z, s) { const M = CBZ.fullMap; if (M && M.setWaypoint && !(M.waypoint && M.waypoint("city"))) { try { M.setWaypoint(x, z, s, { exact: true }); } catch (e) {} } }
  function mechanic() {
    const b = book(), p = P(); if (b.told || !night() || p.driving) return; const S = shopAt(p.pos.x, p.pos.z, 14), m = keeperOf(S); if (!m) return;
    // (he has paid you for one that was not yours, and has nothing in his hands)
    if (S.soldHot) D.paid.add(S); if (!D.paid.has(S) || S.job || stars() > 0) return; const t = torn(); b.told = today() || 1; keep();
    say(m, "Anything with an army plate on it, I know who pays. After eight."); D.line = { t: 4.2, m: m, s: t ? "At the fort, behind the fuel tanks, the fence is torn. I did not say that." : "You know where they keep them.", then: () => { if (t) mark(t.x, t.z, "The torn fence"); } };
  }
  // and writes once, a day or two later, if you have not brought him one
  function writes() {
    const b = book(); if (!b.told || b.wrote || b.sold || today() < b.told + 2 || stars() > 0) return; b.wrote = today(); keep();
    note("Somebody asked me again about the thing with the tracks. " + money(worth({ unitId: "m1_abrams", kind: "tank" })) + ". After eight.", 6, { from: "The mechanic", app: "messages" });
  }

  // ---- the voice on the radio -----------------------------------------------------------
  function phone(s, who) { const S = CBZ.speech; if (S && S.phone) { try { return S.phone(s, who); } catch (e) {} } return false; }
  function radio(dt) {
    const p = P(), c = p && p._aircraft, rec = c && c.sourceRec; if (!c || !rec || !c.hot || c.onGround || c.destroyed || !(listed(rec) > 0)) { D.quiet = 0; return; }
    rec.left = c.maxHp > 0 ? Math.max(0, c.hp / c.maxHp) : 1; if (rec !== D.rec) { D.rec = rec; D.said = 0; D.quiet = 0; D.watch = 0; }
    if (stars() > 0) { D.quiet = 0; return; } if (D.said || (D.quiet += dt) < QUIET) return; const s = strip(); if (!s) return; D.said = 1;
    D.at = s; const who = { name: "A voice you do not know", secs: 5.2 }; phone("Nobody is behind you any more. That thing you sit in is worth " + money(worth(rec)) + " to me.", who);
    D.line = { t: 5.6, who: who, s: s.broker ? s.name + ". Roll up to the hut, get out, and I will be there." : "The strip at " + s.name + ". Roll up to the pickup on the grass and get out.",
      then: () => { const M = CBZ.fullMap; if (M && M.setWaypoint) { try { M.setWaypoint(s.x, s.z, "The strip at " + s.name, { exact: true }); } catch (e) {} } } };
  }
  let salt = 7; function rng() { salt = (Math.imul(salt, 1103515245) + 12345) & 0x7fffffff; return salt / 0x7fffffff; }
  // he is there before you can see the place, and is gone when you have left
  function stand() {
    const s = D.at, p = P(); if (!s) return; const d = hyp(p.pos.x - s.x, p.pos.z - s.z), A = CBZ.city && CBZ.city.arena, r = D.rec;
    // (you have left it somewhere else, or it is lost: he does not wait for ever)
    if (r && (r.destroyed || r._sold || !p._aircraft && hyp(r.pos.x - s.x, r.pos.z - s.z) > 400 && ++D.watch > 240)) { D.rec = null; D.watch = 0; }
    if (s.broker) {
      if (!D.man || D.man.dead) { D.man = null; for (const q of CBZ.cityPeds || []) if (q && !q.dead && q.pos && /aircraft broker/i.test(q.job || "") && hyp(q.pos.x - s.x, q.pos.z - s.z) < 120) { D.man = q; break; } }
      if (!D.rec && d > 900) D.at = D.man = null; return;
    }
    if (!D.man && D.rec && d < 1500 && d > 260 && A && A.root && CBZ.cityMakePed && unseen(s.x, s.z, 200)) {
      // (his face to the runway)
      const h = (s.yaw || 0) + Math.PI, y = CBZ.floorAt ? +CBZ.floorAt(s.x, s.z) || 0 : 0; let m = null;
      try { m = CBZ.cityMakePed(s.x, s.z, rng, { gender: "m", job: "driver", archetype: "professional", armed: true, weapon: "Pistol", aggr: 0.2, wealth: 0.6 }); } catch (e) { m = null; } if (!m) { D.at = null; return; }
      m.pos.y = y; A.root.add(m.group); (CBZ.cityPeds || (CBZ.cityPeds = [])).push(m); m._campaignTarget = true; m.state = "idle"; m.pause = 1; m.staffPost = { x: s.x, z: s.z, face: h }; m.group.rotation.y = h; D.man = m;
      if (CBZ.cityAddParkedCar) { try { D.car = CBZ.cityAddParkedCar(s.x - Math.cos(h) * 3.4 - Math.sin(h) * 1.5, s.z + Math.sin(h) * 3.4 - Math.cos(h) * 1.5, h + 0.5, { model: ((CBZ.cityEcon && CBZ.cityEcon.CARS) || []).find((q) => q.body === "pickup") || null, color: 0x8a2a22 }); } catch (e) { D.car = null; } }
    }
    if (D.man && !D.rec && d > 400 && unseen(s.x, s.z, 200)) {
      const m = D.man, L = CBZ.cityPeds || [], i = L.indexOf(m); if (!m.dead) { if (m.group && m.group.parent) m.group.parent.remove(m.group); if (i >= 0) L.splice(i, 1); }
      if (D.car) D.car._persist = false; D.man = D.car = D.at = null;
    } else if (!D.man && !D.rec) D.at = null;
  }

  function wire() {
    const I = CBZ.interactions; if (wire.done || !I || !I.register) return; wire.done = true;
    I.register("milvehicle", { id: "hardware-sell", slot: "i", prio: 9, bad: true, canShow: (v) => { const p = P(); return !!p && !p.driving && !p._aircraft && !!offer(v); }, label: label, onSelect: sell });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.78, function (dt) {
    if (g.mode !== "city" || g.state !== "playing") return;
    if (D.line && (D.line.t -= dt) <= 0) { const L = D.line; D.line = null; if (L.who) phone(L.s, L.who); else say(L.m, L.s); if (L.then) L.then(); }
    if ((D.t += dt) < 1) return; const st = D.t; D.t = 0; const p = P(); if (!p || !p.pos || p.dead) return; wire(); radio(st); stand(); if (D.gone.length) clear(); mechanic(); writes();
  });
  CBZ.hardware = { worth: worth, offer: offer, sell: sell, pay: pay, label: label, strip: strip, torn: torn, D: D, audit: () => ({ book: book(), at: D.at, man: !!manAt(), rec: D.rec ? nameOf(D.rec) : null, gone: D.gone.length, quiet: D.quiet }) };
})();
