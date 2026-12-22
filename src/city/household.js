/* ============================================================
   city/household.js — IS ANYBODY UP IN THAT HOUSE. (Gang City, Frontier)

   From the street, at night, a window is how you tell whether somebody is
   home. It did not tell: fifteen windows in a hundred glowed by a hash of
   their place, all night, in houses where everybody slept or nobody was, and
   whoever sat on the sofa inside had been there by day only.

   ONE ANSWER, for the window, the people and the lamps:
     CBZ.household.home(x, z)      somebody is in tonight (the house at x, z)
     CBZ.household.up(x, z)        ...and awake now
     CBZ.household.asleep(x, z)    ...and in bed
   A roll of the house and the night. They go to bed between nine and half
   past twelve, one in twelve sits up till past two, and they are up again
   between half past five and half past seven. No list, no bodies: the fit-out
   (city/fitout_house.js) puts the person it finds here on the sofa or in the
   bed when you come near, and systems/nightsight.js asks the same people
   whether the light is on when you stand in the room.

   WHAT IT MOVES: the painted rooms behind a house's windows
   (city/interiorlight.js cityInteriorGlowLamp) and the light of a fitted
   floor (city/fitout.js, up to four dark boxes). When a floor is fitted out
   the people in it are real, and then THEY are the answer: who is dead, gone
   or thrown out of bed changes the window. Only houses, one household behind
   one door: a block of flats, a shop and an office keep their windows, unless
   the building has no power (a derelict, or one shot to pieces).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;

  function h01(a, b, c) { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); }
  function hour() { return CBZ.citySunHour ? CBZ.citySunHour() : (CBZ.nightAmount || 0) > 0.5 ? 1 : 12; }
  function night() { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }        // (turns at six in the morning: one night is one number)
  const IN = 0.8, IN_DAY = 0.55;
  function roll(x, z, k) { return h01(Math.round(x), Math.round(z), k + night() * 7.31); }
  function bedtime(x, z) { return roll(x, z, 2) < 0.08 ? 26 + roll(x, z, 3) : 21 + 3.5 * roll(x, z, 3); }
  function rises(x, z) { return 5.5 + 2 * h01(Math.round(x), Math.round(z), 4); }
  function abed(x, z, h) { const t = h < 12 ? h + 24 : h; return t >= bedtime(x, z) && !(h < 12 && h >= rises(x, z)); }
  function home(x, z, h) { if (h == null) h = hour(); return roll(x, z, 1) < (h >= 9 && h < 17 ? IN_DAY : IN); }
  function up(x, z, h) { if (h == null) h = hour(); return home(x, z, h) && !abed(x, z, h); }
  function asleep(x, z, h) { if (h == null) h = hour(); return home(x, z, h) && abed(x, z, h); }

  // ---------------------------------------------------------------- the houses
  const NEAR = 40, SHARE = 0.6;
  let list = [], of = null, ln = -1, at = 0, stepT = 0, nearT = 0;
  const near = [];
  function lots(A) {
    const X = A.annex || {}, L = [A.lots, A.homeLots, X.lots, X.homeLots]; let n = 0;
    for (const a of L) if (Array.isArray(a)) n += a.length;
    if (of === A && ln === n) return;
    of = A; ln = n; const seen = new Set(); list = []; near.length = 0;
    for (const a of L) if (Array.isArray(a)) for (const l of a) if (l && l.building && !seen.has(l)) { seen.add(l); list.push(l); }
  }
  function centre(l) { const b = l.building; return { x: Number.isFinite(b.ox) ? b.ox : l.cx, z: Number.isFinite(b.oz) ? b.oz : l.cz }; }
  // is there a light on in it: true, false, or null (not a house, and nothing wrong with it: leave its windows be)
  function lit(l) {
    const NS = CBZ.nightSight, b = l.building; if (!NS || !NS.house || b._down || !(b.w > 0 && b.d > 0)) return null;
    if (!NS.powered(l)) return false;
    if (!NS.house(l)) return null;
    const c = centre(l), k = key(c.x, c.z);
    if (NS.someoneUp(l)) return true;
    if (NS.yours(l)) return youIn(l);
    // the one who sits up has been given his seat in there: then he is the answer, and he is not up any more
    const t = seats.get(k); if (t != null) { if (CBZ.fitoutLiveOn && CBZ.fitoutLiveOn(b)) { if ((CBZ.now || 0) - t > 3000) return false; } else seats.delete(k); }
    return up(c.x, c.z);
  }
  function window_(l) {
    const v = lit(l); if (v === null && l._lampOff !== true) return;
    const b = l.building, c = centre(l), y = Number.isFinite(b.oy) ? b.oy : 0, p = 1.2;
    l._lampOff = v === false;
    if (CBZ.cityInteriorGlowLamp) CBZ.cityInteriorGlowLamp(c.x - b.w / 2 - p, c.x + b.w / 2 + p, y - 1, y + (b.h || 12) + 6, c.z - b.d / 2 - p, c.z + b.d / 2 + p, v === null ? null : v ? SHARE : 0);
  }
  const seats = new Map();
  function key(x, z) { return Math.round(x) + "," + Math.round(z); }
  function youIn(l) { const c = centre(l), b = l.building, P = CBZ.player && CBZ.player.pos; return !!P && Math.abs(P.x - c.x) < b.w / 2 && Math.abs(P.z - c.z) < b.d / 2; }
  function city() { return CBZ.game && CBZ.game.mode === "city" && CBZ.city && CBZ.city.arena; }
  const NONE = [1e9, 1e9, -1e9, -1e9];
  function boxes(P) {
    const D = CBZ.fitoutDark; if (!D) return;
    let n = 0; const h = CBZ.nightSight && CBZ.nightSight.unlitBox ? CBZ.nightSight.unlitBox() : null;
    const put = function (x0, z0, x1, z1) { if (n < D.length / 4) { D[n * 4] = x0; D[n * 4 + 1] = z0; D[n * 4 + 2] = x1; D[n * 4 + 3] = z1; n++; } };
    if (h) put(h.x0 - 0.6, h.z0 - 0.6, h.x1 + 0.6, h.z1 + 0.6);
    if ((CBZ.nightAmount || 0) > 0.3) for (const l of near) { const b = l.building; if (!b || lit(l) !== false) continue; const c = centre(l); put(c.x - b.w / 2 - 0.3, c.z - b.d / 2 - 0.3, c.x + b.w / 2 + 0.3, c.z + b.d / 2 + 0.3); }
    for (; n < D.length / 4; n++) for (let k = 0; k < 4; k++) D[n * 4 + k] = NONE[k];
  }
  CBZ.onUpdate(37.6, function (dt) {
    const A = city(); if (!A) return;
    stepT -= dt || 0; nearT -= dt || 0;
    if (stepT > 0) return;
    stepT = 0.1; lots(A);
    const P = CBZ.player && CBZ.player.pos; if (!P || !list.length) return;
    // every house in turn, a few at a time: the cost does not grow with the city
    const few = CBZ.isMobileDevice ? 4 : 8;
    for (let i = 0; i < few; i++) { at = (at + 1) % list.length; window_(list[at]); }
    if (nearT > 0) return;
    nearT = 0.35; near.length = 0;
    for (const l of list) if (Math.abs(l.cx - P.x) < NEAR && Math.abs(l.cz - P.z) < NEAR) near.push(l);
    near.sort(function (a, b) { return Math.hypot(a.cx - P.x, a.cz - P.z) - Math.hypot(b.cx - P.x, b.cz - P.z); });
    for (const l of near) window_(l);
    boxes(P);
  });

  CBZ.household = { home: home, up: up, asleep: asleep, bedtime: bedtime, lit: lit,
    seated: function (x, z) { seats.set(key(x, z), CBZ.now || 0); } };      // the fit-out has put him on his sofa (city/fitout_house.js)
})();
