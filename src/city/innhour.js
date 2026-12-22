/* ============================================================
   city/innhour.js — THE BOARDING HOUSE SHUTS AT ELEVEN. (Frontier, the towns)

   A motel lets you come and go, and so does everybody else who wants you
   (city/motelcaller.js). A boarding house is the other bargain: one door to the
   street, a landlady behind her hatch, and from eleven till half past five that
   door is shut. Nobody comes up in the night. But whoever is late stands in the
   dark before it, and the street is what it is at that hour (city/nightstreet.js).

   YOU KNOCK. She has been asleep in her chair: ten to twenty seconds, then her
   voice through the door, then the latch, which she draws from the hatch.
     her guest       is let in, and hears that it was eleven she said
     a stranger      is asked who he is; he gets a room at the night price
     one with a gun in his hand, a mask, or stars   stays outside. She rings
                     the sheriff
     the third time in one night   she has had enough: her guest still gets
                     in, a stranger does not
   From inside the door opens as ever, and locks behind you.

   PUBLIC: CBZ.cityInn = { shut(lot), late(), knock(), at(), step(dt), rate(base) }
   LOAD: after city/lodging.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;
  const g = CBZ.game || (CBZ.game = {}), CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  const FROM = 23, TILL = 5.5, OPEN = 14, NEAR = 45, LATE = 15;                // hours; s the latch is drawn; m; $ more at night
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, hash = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, night = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const late = function () { const h = hour(); return CFG.INN_HOUR !== false && (h >= FROM || h < TILL); };
  let T = 0, here = null, look = 0, K = null, wired = false; const LOG = new Map();           // LOG: lot -> { n: night, raps, told }

  // the house you are near, and its door to the street
  function find() {
    const A = CBZ.city && CBZ.city.arena, P = CBZ.player && CBZ.player.pos; if (!A || !P) return null; let best = null, bd = NEAR;
    for (const l of (A.shopLots || [])) { const b = l && l.kind === "lodging" && !l.demolished && l.building; if (!b || !b._house || b._house.use !== "inn" || !b.doors || !b.door) continue; const d = Math.hypot(b.door.x - P.x, b.door.z - P.z); if (d < bd) { bd = d; best = l; } }
    if (!best) return null; const b = best.building, dr = b.doors.filter(function (q) { return q && !q.back && !q.demolished && isFinite(q.wx) && q.doorY == null; }).sort(function (p, q) { return Math.hypot(p.wx - b.door.x, p.wz - b.door.z) - Math.hypot(q.wx - b.door.x, q.wz - b.door.z); })[0];
    if (!dr) return null; if (!dr._innLock) { const old = dr._playerLock; dr._innLock = best; dr._playerLock = function (q) { return shut(best) || !!(old && old(q)); }; }
    return { lot: best, dr: dr };
  }
  function inside(lot) { const b = lot.building, P = CBZ.player && CBZ.player.pos; if (!P) return false; const a = +b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), dx = P.x - (b.ox != null ? b.ox : lot.cx), dz = P.z - (b.oz != null ? b.oz : lot.cz); return Math.abs(dx * c - dz * s) < (b.w || lot.w) / 2 - 0.3 && Math.abs(dx * s + dz * c) < (b.d || lot.d) / 2 - 0.3; }        // (0.3: who leans on the door is outside)
  function shut(lot) { return late() && !(K && K.lot === lot && K.open > T) && !inside(lot); }
  const guest = function (lot) { const R = CBZ.cityLodgingRental ? safe(CBZ.cityLodgingRental, null) : null; return !!(R && R.lot === lot); };
  const bad = function () { return (g.wanted | 0) > 0 || !!g.cityMasked || !!(CBZ.cityHasGun && CBZ.cityHasGun()) || !!(CBZ.cityMissed && CBZ.cityMissed.wants && CBZ.cityMissed.wants()); };
  const log = function (lot) { let q = LOG.get(lot); if (!q || q.n !== night()) { q = { n: night(), raps: 0, told: false }; LOG.set(lot, q); } return q; };
  // her voice, through the door (or behind the hatch, when you are in)
  function say(line, secs) { const lot = K.lot, v = lot.building.vendor, d = K.dr, at = v && !v.dead && inside(lot) ? v : { x: d.wx + d.inx * 0.6, y: (lot.building.group && lot.building.group.position.y || 0) + 1.45, z: d.wz + d.inz * 0.6 }; if (CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say(at, line, { secs: secs || Math.max(2.2, line.length * 0.06), force: true, ear: 14, wall: true, headY: at === v ? undefined : 0 }); }, 0); K.said.push(line); }

  const at = { x: 0, y: 0, z: 0, lot: null };
  function door() {
    const P = CBZ.player, p = P && P.pos; if (!here || !p || P.driving || P.dead || !shut(here.lot) || here.dr.open) return null; const d = here.dr; if (Math.hypot(d.wx - p.x, d.wz - p.z) > 2.5) return null;
    at.x = d.wx; at.z = d.wz; at.y = (p.y || 0) + 1.2; at.lot = here.lot; return at;
  }
  function knock() {
    if (!door() || K && K.t < K.come + 6 && !K.over) return false; const lot = here.lot, q = log(lot); q.raps++; const v = lot.building.vendor;
    if (CBZ.sfxAt) for (let i = 0; i < 3; i++) setTimeout(function () { CBZ.sfxAt("hit", at.x, at.z, { volume: 0.5 }); }, i * 170);
    K = { lot: lot, dr: here.dr, t: 0, come: 10 + 10 * hash(lot.cx + night(), lot.cz + q.raps, 0x7e1), raps: q.raps, open: 0, asked: false, over: false, said: [], none: !!(v && v.dead) }; return true;
  }
  function answers(dt) {
    K.t += dt; if (K.over || K.none) return; const near = Math.hypot(K.dr.wx - CBZ.player.pos.x, K.dr.wz - CBZ.player.pos.z) < 9;
    if (!K.asked && K.t > K.come - 4) { K.asked = true; if (!near) { K.over = true; return; } say(K.raps > 2 ? "Not again. Who is it?" : "All right. All right. Who is it?"); return; }
    if (K.t < K.come) return; K.over = true; if (!near) return;
    if (bad()) { say("I can see you from here. Go away. I'm ringing the sheriff.", 3.6); if (CBZ.cityCrime) CBZ.cityCrime(20, { x: K.dr.wx, z: K.dr.wz, type: "trespass" }); return; }
    if (guest(K.lot)) { K.open = T + OPEN; say(K.raps > 2 ? "Last time. Next time you sleep in the road." : "Eleven, I said. Wipe your feet.", 3); }
    else if (K.raps > 2) { say("I told you no. Go and find a motel.", 3); return; }
    else { K.open = T + OPEN; say("A room? At this hour it's more. Come in, and quietly.", 3.4); }
    log(K.lot).hush = T + 30;                              // (not in the same breath that the door locks behind him)
    const d = K.dr; d.noAuto = false; d.open = true; d.stay = true; d.hold = OPEN; if (CBZ.sfxAt) CBZ.sfxAt("door_open", d.wx, d.wz, { volume: 0.5 });
  }

  function step(dt) {
    T += dt; if (g.mode !== "city") { here = null; K = null; return; } if ((look -= dt) <= 0) { look = 0.6; here = find(); wire(); }
    if (K) { answers(dt); const d = K.dr, P = CBZ.player.pos;
      // (you are in, or you did not come: she lets the latch fall, but not on your heels)
      if (K.open && (T > K.open || inside(K.lot)) && Math.hypot(d.wx - P.x, d.wz - P.z) > (T > K.open + 8 ? 0.9 : 1.7)) { d.stay = false; d.open = false; d.hold = 0; K.open = 0; K.t = 1e3; } if (K.over && !K.open && K.t > K.come + 8) K = null; }
    // you go out after eleven: it locks behind you, and she says so the first time
    if (here && late() && inside(here.lot) && !(K && K.open > T)) { const q = log(here.lot), d = here.dr, P = CBZ.player.pos; if (!q.told && T > (q.hush || 0) && Math.hypot(d.wx - P.x, d.wz - P.z) < 1.9) { q.told = true; const k = K; K = { lot: here.lot, dr: d, said: [] }; say("It's past eleven. That door locks behind you."); K = k; } }
  }
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "zone-inn-door", kind: "inndoor", prio: 9, driving: false, find: door, options: [{ id: "inn-knock", slot: "e", campaignSafe: true, label: "Knock", canShow: function () { return !K || K.over; }, onSelect: function () { knock(); } }] });
    if (I.describe) I.describe("inndoor", function (t) { return { label: (t.lot.building && t.lot.building.name) || "The door", note: K && !K.over ? "" : "Shut since eleven" }; });
  }
  /* BY THE THUMB, the two things one comes here for. On a phone neither stood there: the
     room was a tap on her and a wheel, the knock a tap on a door in the dark, and the bar
     offered whoever happened to lie on the step (page r45/night: "Loot, Strip"). */
  function hatch() {
    const P = CBZ.player, v = here && !P.driving && !P.dead && here.lot.building.vendor; if (!v || v.dead || v.ko > 0 || v.rage || v.surrender || guest(here.lot) || !v.pos || !inside(here.lot)) return null;
    const dx = v.pos.x - P.pos.x, dz = v.pos.z - P.pos.z, d = Math.hypot(dx, dz), y = CBZ.cam ? CBZ.cam.yaw : 0; if (d > 2.7 || Math.abs((v.pos.y || 0) - (P.pos.y || 0)) > 1.5) return null;
    return (-Math.sin(y) * dx - Math.cos(y) * dz) / (d || 1) > 0.45 ? v : null;
  }
  (CBZ.dockWords = CBZ.dockWords || []).push(function () {
    if (g.mode !== "city" || !here || !CBZ.player) return null;
    if (door()) return { name: here.lot.building.name || "", set: !K || K.over ? [{ id: "inn-knock", label: "Knock", fn: function () { knock(); } }] : [] };
    const v = CBZ.cityLodgingRent && CBZ.cityLodgingRate ? hatch() : null; if (!v) return null; const lot = here.lot;
    return { name: v.name || "", set: [{ id: "inn-room", label: "A room for the night $" + CBZ.cityLodgingRate(), fn: function () { CBZ.cityLodgingRent(v, lot); } }] };
  });
  CBZ.onUpdate(38.7, step);
  CBZ.cityInn = { shut: shut, late: late, knock: knock, at: function () { return here; }, step: step, rate: function (base) { return late() ? base + LATE : base; }, _K: function () { return K; } };
})();
