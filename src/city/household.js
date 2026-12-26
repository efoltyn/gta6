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
   A FLAT in a block is the same (CBZ.fitoutTenancy says whether its tenant is
   in): its own windows, its own dark. The corridor, the lobby, the laundry and
   the shop below keep their lights.
   WHO THEY ARE and what hours they keep is city/residents.js: this asks them.
   Somebody is in if one of them is, and up if one of them is awake; whoever is
   dead, or is seen somewhere else, is not. No bodies here: the fit-out
   (city/fitout_house.js) puts the people it finds there on the sofa, at the
   table or in the bed when you come near, and systems/nightsight.js asks the
   same people whether the light is on when you stand in the room. A place
   nobody is written down for has a roll of the house and the night.

   WHAT IT MOVES: the painted rooms behind a house's windows
   (city/interiorlight.js cityInteriorGlowLamp) and the light of a fitted
   floor (city/fitout.js, up to eight dark boxes). When a floor is fitted out
   the people in it are real, and then THEY are the answer: who is dead, gone
   or thrown out of bed changes the window. A shop is lit while its
   keeper stands in it, and over it he lives (over, below); an office keeps its
   windows, unless the building has no power (a derelict, or one shot to
   pieces).

   THE LIGHT GOES WITH THE PEOPLE. A house that was lit had six in ten of its
   windows lit, whichever they were, from dusk to bedtime. Now it is its rooms
   (rooms, below): the kitchen at supper, the living room after it, the
   bathroom and then a bedroom before the house goes dark, and any room that
   somebody goes into. The room you stand in is dark if its light is off, in a
   house where they sit next door with theirs on.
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
  // the household in the house that stands there (city/residents.js), or null
  function folk(x, z) { const R = CBZ.residents; if (!R || painted.has(key(x, z))) return null; const L = R.of(x, z); for (let i = 0; i < L.length; i++) if (L[i].kind === "house" || L[i].kind === "over" || L[i].kind === "bunk") return L[i]; return null; }
  function bedtime(x, z) { const f = folk(x, z); if (f) return CBZ.residents.bedtime(f); const r = roll(x, z, 2); return r < 0.04 ? 40 : r < 0.12 ? 26 + roll(x, z, 3) : 21 + 3.5 * roll(x, z, 3); }      // (40: not tonight)
  function rises(x, z) { const f = folk(x, z); if (f) return CBZ.residents.rises(f); return 5.5 + 2 * h01(Math.round(x), Math.round(z), 4); }
  function abed(x, z, h) { const t = h < 12 ? h + 24 : h; return t >= bedtime(x, z) && !(h < 12 && h >= rises(x, z)); }
  /* A HOUSE THAT WAS PAINTED A MOMENT AGO (a metro suburb's: city/house_metro.js)
     has the household its painting had: one roll, up while it is under the share
     of the far homes that are lit (city/metro_fabric.js houseRoll). So a lit
     house is still lit when you have walked up to it. */
  const painted = new Map();
  function paintedUp(u, h) { return u < share(h) / 0.6 && !(h >= 9 && h < 17 && u >= IN_DAY); }
  function home(x, z, h) { const f = folk(x, z); if (f) return CBZ.residents.homeAt(f, h); if (CBZ.residents && CBZ.residents.empty(x, z)) return false; if (h == null) h = hour(); const u = painted.get(key(x, z)); if (u != null) return u < (h >= 9 && h < 17 ? IN_DAY : 0.52 / 0.6); return roll(x, z, 1) < (h >= 9 && h < 17 ? IN_DAY : IN); }
  // somebody has been woken (glass below him, city/shopnight.js): his light is on for so long
  const woke = new Map();
  function wake(x, z, secs) { woke.set(key(x, z), (CBZ.now || 0) + (secs || 120) * 1000); }
  function awake(x, z) { if (!woke.size) return false; const k = key(x, z), t = woke.get(k); if (t == null) return false; const n = CBZ.now || 0; if (n < t && t - n < 1e7) return true; woke.delete(k); return false; }
  function up(x, z, h) { const f = folk(x, z); if (f && h == null && awake(x, z)) return CBZ.residents.homeAt(f); if (f) return CBZ.residents.upAt(f, h); if (CBZ.residents && CBZ.residents.empty(x, z)) return false; if (h == null) { h = hour(); if (awake(x, z)) return true; } const u = painted.get(key(x, z)); if (u != null) return paintedUp(u, h); return home(x, z, h) && !abed(x, z, h); }
  function asleep(x, z, h) { const f = folk(x, z); if (f) return home(x, z, h) && !up(x, z, h); if (h == null) h = hour(); if (painted.has(key(x, z))) return home(x, z, h) && !up(x, z, h); return home(x, z, h) && abed(x, z, h); }

  /* THE FAR CITY'S HOMES are painted (city/metro_fabric.js, and their dots,
     core/lodlights.js) and have no household, only a share of windows lit:
     this many of a hundred at this hour, every window at its own moment. More
     of them stay up than here: a skyline is a thousand streets. */
  function share(h) {
    if (h == null) h = hour(); const t = h < 12 ? h + 24 : h, s = function (a, b) { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
    return h >= 12 || h < 2 ? 0.52 - 0.40 * s(22, 26) : 0.12 + 0.32 * s(29.5, 31.5);
  }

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
    if (b._lampRooms && b._lampRooms.list.some(function (r) { return r.sw === true; })) return true;      // (you have put one on)
    if (typeof l.lit === "function") return !!l.lit();             // (a house that keeps its own hours: frontier/renner.js)
    if (!NS.house(l)) return null;
    const c = centre(l), k = key(c.x, c.z);
    if (NS.someoneUp(l)) { const q = seats.get(k); if (q) q.came = true; return true; }
    if (NS.yours(l)) return youIn(l);
    if (b.home && b.home.vacant) return false;                     // (to let: city/landlady.js)
    if (!folk(c.x, c.z) && gone(k, b, null)) return false;
    return up(c.x, c.z);
  }
  /* A SHOP. Its light is on while somebody stands behind the counter, and goes out when he
     locks up (city/shopnight.js): its side windows were fifteen in a hundred, by the hash, like an office's.
     OVER IT somebody lives, mostly whoever keeps it. A town's middle is shops, and shops
     have no household: at half past nine there was not one lit window between the bar and
     the bail office (page r45/night). The storeys over the counter are his flat: they go
     by his bedtime, like a house's. A bank, a surgery, a garage keep nobody upstairs, and
     four storeys are an office. true, false, or null (not such a shop, or one floor). */
  const NOFLAT = /^(bank|jewelry|hospital|security|carlot|chop|gas|gym|lodging|casino|club|drugs|stripclub)$/;
  function shop(l) { const b = l.building, n = b.storeys | 0; return !!(b.shop || b.vendorSpot) && !b.home && !b._house && n > 0 && n < 4 && !b._down && b.w > 0 && b.d > 0 && !NOFLAT.test(l.kind || "") && !byLot.has(key(b.ox || 0, b.oz || 0)); }      // (last: it has real flats up there, and they say)
  function over(l) { const b = l.building; if (!shop(l) || (b.storeys | 0) < 2) return null; if (CBZ.nightSight && !CBZ.nightSight.powered(l)) return false; const c = centre(l); return up(c.x, c.z); }
  function shopWindows(l) {
    const b = l.building, c = centre(l), h = span(b), y = Number.isFinite(b.oy) ? b.oy : 0, f = y + (b.FH || 3.4) - 0.2, on = shopLit(l) !== false && (!b.vendor || !b.vendor.dead) && (!CBZ.nightSight || CBZ.nightSight.powered(l)), o = over(l);
    const lamp = function (y0, y1, share) { CBZ.cityInteriorGlowLamp(c.x - h.x - 1.2, c.x + h.x + 1.2, y0, y1, c.z - h.z - 1.2, c.z + h.z + 1.2, share); };
    if (!CBZ.cityInteriorGlowLamp) return; lamp(y - 1, f, on ? 0.85 : 0); if (o !== null) lamp(f, y + (b.h || 12) + 3, o ? SHARE : 0);
  }
  /* THE SHOP FLOOR AS A ROOM WITH A LIGHT, for whoever stands in it after hours: dark, unless you put the light on
     (the switch by the door), and then the street sees it. Null: no shop that keeps hours. */
  function shopRoom(l) {
    const b = l.building, SN = CBZ.shopNight; if (!SN || !SN.keeps(l) || !(b.w > 0 && b.d > 0)) return null;
    const c = centre(l), y = Number.isFinite(b.oy) ? b.oy : 0; let r = b._shopRoom;
    if (r && r.x === c.x && r.z === c.z && r.y === y && r.w === b.w) return r;
    const h = span(b), yaw = +b.frameYaw || 0, C = Math.cos(yaw), Z = Math.sin(yaw), w = b.w / 2, d = b.d / 2;
    r = b._shopRoom = { shop: true, t: true, id: "shop:" + key(c.x, c.z), l: l, b: b, x: c.x, z: c.z, y: y, w: b.w, x0: c.x - h.x, x1: c.x + h.x, z0: c.z - h.z, z1: c.z + h.z, y0: y - 0.3, y1: y + (b.FH || 3.4) - 0.1 };
    if (yaw) r.own = function (x, z, pad) { const dx = x - c.x, dz = z - c.z; return Math.abs(dx * C - dz * Z) < w + pad && Math.abs(dx * Z + dz * C) < d + pad; };
    return r;
  }
  function shopLit(l) {
    if (!l.building.vendorSpot) return null; const r = shopRoom(l), n = CBZ.now || 0; if (!r) return null;
    if (n - r.asked < 250 && n >= r.asked) return r.lit;              // (nightsight.js asks it for many rooms in one pass)
    r.asked = n; return (r.lit = CBZ.nightSight && !CBZ.nightSight.powered(l) ? false : r.sw != null && left_(r, CBZ.player && CBZ.player.pos) != null ? r.sw : !CBZ.shopNight.dark(l));
  }
  // ---------------------------------------------------------------- the rooms
  const SORT = { living: "live", studio: "live", kitchen: "cook", mess: "cook", dining: "dine", study: "study", bed: "bed", bunks: "bed", guest: "bed", bath: "bath", wc: "bath", ensuite: "bath", hall: "hall", foyer: "hall", corridor: "hall" };
  // the rooms of a house as boxes in the world, off its own plan (city/house_plan.js); null: it has none, or its street lies crooked
  function roomsOf(l) {
    const b = l.building, plan = b._house; if (!plan || !plan.F || b.frameYaw || plan.use === "inn" || plan.use === "flats") return null;
    if (b._lampRooms && b._lampRooms.plan === plan) return b._lampRooms.list;
    const F = plan.F, bx = b.ox || 0, bz = b.oz || 0, by = Number.isFinite(b.oy) ? b.oy : 0, list = [], E = 0.06;
    plan.floors.forEach(function (fl, i) {
      const up = plan.floors[i + 1], y0 = by + fl.y - 0.1, y1 = by + (up ? up.y : fl.y + (b.FH || 3.4)) - 0.1;
      for (const r of fl.rooms || []) for (const q of r.alc ? [r, r.alc] : [r]) {
        const R = F.R(q.d0, q.d1, q.t0, q.t1), W = 0.6;
        // (its windows stand in the outer walls: that far past it on those sides only, or it would light the next room's)
        list.push({ room: true, t: true, big: !!r.master, l: l, b: b, what: SORT[r.type] || "", h: h01(r.d0 * 3 + bx, r.t0 * 3 + bz, fl.k), at: -1e9, x0: bx + R.x0, x1: bx + R.x1, z0: bz + R.z0, z1: bz + R.z1, y0: y0, y1: y1,
          wx0: bx + R.x0 - (R.x0 < F.ix0 + E ? W : 0), wx1: bx + R.x1 + (R.x1 > F.ix1 - E ? W : 0), wz0: bz + R.z0 - (R.z0 < F.iz0 + E ? W : 0), wz1: bz + R.z1 + (R.z1 > F.iz1 - E ? W : 0) });
      }
    });
    const beds = list.filter(function (r) { return r.what === "bed"; }); if (beds.length) (beds.find(function (r) { return r.big; }) || beds[0]).main = true;
    b._lampRooms = { plan: plan, list: list };
    return list.length ? list : null;
  }
  /* WHICH OF THEM IS LIT, in a house whose people are up. `left`: hours to bedtime; `since`: hours since they rose, in the
     morning, else null. Some lights go on and off again (m: another roll every ten minutes). */
  function wants(r, h, left, since) {
    const a = r.h, m = h01(a * 97, Math.floor(h * 6), night());
    if (since !== null) switch (r.what) {
      case "live": return since > 0.5 && a < 0.5;
      case "cook": return since > 0.3 && since < 1.7;
      case "bed": return since > a * 0.5 && since < a * 0.5 + 0.3;
      case "bath": return since > 0.1 && since < 0.9 && m < 0.6;
      case "hall": return since < 1.2;
      default: return false;
    }
    switch (r.what) {
      case "live": return left > 0.35;
      case "cook": return h >= 16.5 && h < 20 ? m < 0.8 : left > 0.5 && m < 0.2;
      case "dine": return h >= 17.5 && h < 20.2;
      case "study": return left > 0.6 && a < 0.4;
      case "bed": { const z = r.main ? 0 : a * 1.6; return left > z && left < z + 0.45 || h > 18.5 && m < 0.12; }        // (not all at once: the last to go is the big room)
      case "bath": return m < (left < 0.7 ? 0.5 : 0.14);
      case "hall": return left > 0.15 && a < 0.7;
      default: return false;
    }
  }
  const LINGER = 25000;                                            // ms a light stays on in a room they have left
  /* THE SWITCH BY THE DOOR. You put the light on or off in the room you stand in: your own, or one where
     nobody is up to see to it. It stays as you left it while you are in the house; whoever else walks in
     puts it on. In the dark an eye has a fifth of its reach (systems/nightsight.js), and from the street
     a lit room is a lit window. */
  function switchable(b, p) {                                      // the room or the flat whose switch you may use, or null
    if (!b || !p || (CBZ.nightAmount || 0) < 0.3) return null;
    const f = flatAt(b, p); if (!f) return null; const l = f.l; if (l && CBZ.nightSight && !CBZ.nightSight.powered(l)) return null;
    if (f.sw != null || f.circuit || f.u) return f;
    if (f.room) return CBZ.nightSight.yours(l) || lit(l) !== true ? f : null;
    return !flatLit(f) || CBZ.cityHomeDoor && CBZ.cityHomeDoor.unit && l && (CBZ.cityHomeDoor.unit(l) || {}).id === f.id ? f : null;
  }
  let _litPeds = [], _hhTick = 0, _litTick = -1;
  function getLitPeds() {
    if (_litTick === _hhTick) return _litPeds;
    _litTick = _hhTick;
    _litPeds.length = 0;
    const peds = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds;
    const cops = CBZ.cityCops;
    if (peds) for (let i = 0; i < peds.length; i++) { const a = peds[i]; if (a && a.pos && !a.dead && !(a.ko > 0) && !a._propBed && !a._propLie && !a.inCar) _litPeds.push(a); }
    if (cops) for (let i = 0; i < cops.length; i++) { const a = cops[i]; if (a && a.pos && !a.dead && !(a.ko > 0) && !a._propBed && !a._propLie && !a.inCar) _litPeds.push(a); }
    return _litPeds;
  }
  function flip(b, p) {
    const f = switchable(b, p); if (!f) return null;
    _litTick = -1;
    f.sw = !flatLit(f); f.asked = -1e9;
    if (f.circuit) {
      f.day = night(); f.arena = city(); manual.add(f); paint(f);
      if (f.bay && f.bay.light) f.bay.light.intensity = f.sw ? 1.5 : 0;
    }
    else if (f.room) { f.l._roomSig = null; window_(f.l); } else flatWindow(f);
    if (CBZ.sfx) CBZ.sfx("switch"); stepT = nearT = 0; return f.sw;
  }
  const left_ = function (f, p) { if (f.sw != null && (!p || (CBZ.nightAmount || 0) < 0.2 || (f.room ? !CBZ.nightSight.within(f.l, p) : !inFlat(f, p, 1.5)))) f.sw = null; return f.sw; };
  function light(l, rooms) {                                       // sets r.on for every room; true if any is
    const P = CBZ.player && CBZ.player.pos, now = CBZ.now || 0, mine = CBZ.nightSight.yours(l), c = centre(l), h = hour();
    const mark = function (p, his) { for (const r of rooms) if (inFlat(r, p, 0.1)) { r.at = now; if (his) r.sw = null; } };
    if (mine && P && youIn(l)) mark(P);
    const LP = getLitPeds();
    for (let i = 0; i < LP.length; i++) { const a = LP[i]; if (CBZ.nightSight.within(l, a.pos)) mark(a.pos, true); }
    const roll = !mine && up(c.x, c.z) && (folk(c.x, c.z) || !gone(key(c.x, c.z), l.building, null)), t = h < 12 ? h + 24 : h;
    const since = h < 12 && h >= rises(c.x, c.z) ? h - rises(c.x, c.z) : null, left = painted.has(key(c.x, c.z)) ? Math.max(1, bedtime(c.x, c.z) - t) : bedtime(c.x, c.z) - t;
    let any = false, first = null;
    for (const r of rooms) { const w = left_(r, P); r.on = w != null ? w : now - r.at < LINGER && now >= r.at || roll && wants(r, h, left, since); any = any || r.on; if (r.what && (!first || r.what === "live" && first.what !== "live")) first = r; }
    if (!any && roll && first && first.sw == null) first.on = any = true;              // (somebody is up in there: one light at the least)
    return any;
  }
  function roomLit(r) { if (lit(r.l) === false) return false; const L = roomsOf(r.l); if (!L) return true; light(r.l, L); return !!r.on; }
  /* WHERE NOBODY LIVES. A tower of offices had fifteen windows in a hundred lit at six in the evening
     and the same fifteen at four in the morning; so had the hospital. An office is lit while it is at
     work, goes dark floor by floor through the evening and keeps the cleaners' few; where they work at
     night the light is on; a house of pleasure is lit until it shuts. (The windows go one by one: which
     is lit is its own number under the share.) */
  const ALWAYS = /^(hospital|police|sheriff|firestation|security|gas|power|jail|transit|airport)$/, LATE = /^(casino|club|stripclub|bar|lodging|hotel|motel|arena)$/;
  function works(l, h) {
    const b = l.building, k = l.kind || ""; if (b.home || b.resBlock || b._house || b.motel || b.motelOf || k === "home" || !(b.w > 0 && b.d > 0) || byLot.has(key(b.ox || 0, b.oz || 0))) return null;
    if (h == null) h = hour();
    if (ALWAYS.test(k)) return 0.7;
    if (LATE.test(k)) return h >= 4 && h < 11 ? 0.12 : 0.75;
    const t = h < 5 ? h + 24 : h, s = function (a, z) { const q = Math.max(0, Math.min(1, (t - a) / (z - a))); return q * q * (3 - 2 * q); };
    return t < 12 ? 0.06 + 0.7 * s(5.5, 8) : 0.76 - 0.58 * s(17.5, 21) - 0.12 * s(21, 25);
  }
  function workWindows(l, q) {
    // (a bank, a jeweller's, a garage: its own floor while it is open, and nobody in the building when it is not; a shop
    // at the foot of an office goes dark by itself)
    const sl = shopLit(l), few = (l.building.storeys | 0) < 4; if (sl !== null && few) q = sl ? Math.max(q, 0.3) : 0;
    q = Math.round(q * 25) / 25; const seq = CBZ.cityInteriorGlowSeq ? CBZ.cityInteriorGlowSeq() : 0, sig = q + (sl === null ? 0 : sl ? 10 : 20);
    if (!CBZ.cityInteriorGlowLamp || l._workLit === sig && l._workSeq === seq) return;
    l._workLit = sig; l._workSeq = seq;
    const b = l.building, c = centre(l), h = span(b), y = Number.isFinite(b.oy) ? b.oy : 0;
    CBZ.cityInteriorGlowLamp(c.x - h.x - 1.2, c.x + h.x + 1.2, y - 1, y + (b.h || 12) + 3, c.z - h.z - 1.2, c.z + h.z + 1.2, q);
    if (sl !== null) ground(l, sl);
  }
  // the shop floor's own windows, whatever stands over it (offices, flats)
  function ground(l, on) {
    const b = l.building, c = centre(l), h = span(b), y = Number.isFinite(b.oy) ? b.oy : 0;
    CBZ.cityInteriorGlowLamp(c.x - h.x - 1.2, c.x + h.x + 1.2, y - 1, y + (b.FH || 3.4) - 0.2, c.z - h.z - 1.2, c.z + h.z + 1.2, on ? 0.85 : 0);
  }
  function window_(l) {
    if (shop(l)) return shopWindows(l);
    const v = lit(l), w = v === null ? works(l) : null; if (w !== null) return workWindows(l, w);
    l._workLit = null;
    if (v === null && l._lampOff !== true) { const sl = CBZ.cityInteriorGlowLamp ? shopLit(l) : null; if (sl !== null) ground(l, sl); return; }
    const rooms = v === true && CBZ.cityInteriorGlowLamp ? roomsOf(l) : null;
    if (rooms) {
      light(l, rooms);
      const seq = CBZ.cityInteriorGlowSeq ? CBZ.cityInteriorGlowSeq() : 0, sig = seq + ":" + rooms.map(function (r) { return r.on ? 1 : 0; }).join("");
      if (l._roomSig === sig) return;
      l._roomSig = sig; l._lampOff = false;
      const b = l.building, c = centre(l), h = span(b), y = Number.isFinite(b.oy) ? b.oy : 0, q = 2.9, day = rooms.some(function (r) { return r.on && r.what === "live"; });
      // everything out, a bay's or a dormer's own pane with the living room, then the rooms that are lit
      CBZ.cityInteriorGlowLamp(c.x - h.x - q, c.x + h.x + q, y - 1, y + (b.h || 12) + 6, c.z - h.z - q, c.z + h.z + q, 0, function (x, z, keep) { return keep || Math.abs(x - c.x) < h.x + 1.2 && Math.abs(z - c.z) < h.z + 1.2; });
      if (day) CBZ.cityInteriorGlowLamp(c.x - h.x - q, c.x + h.x + q, y - 1, y + (b.h || 12) + 6, c.z - h.z - q, c.z + h.z + q, 1, function (x, z, keep) { return keep; });
      for (const r of rooms) if (r.on) CBZ.cityInteriorGlowLamp(r.wx0, r.wx1, r.y0, r.y1, r.wz0, r.wz1, 1, function (x, z, keep) { return !keep; });
      return;
    }
    l._roomSig = null;
    // its windows stand in its walls; the panes of a bay, a turret or a porch gable up to three metres before them
    const b = l.building, c = centre(l), h = span(b), y = Number.isFinite(b.oy) ? b.oy : 0, p = b.frameYaw ? 0.6 : 1.2, q = 2.9;
    l._lampOff = v === false;
    if (CBZ.cityInteriorGlowLamp) CBZ.cityInteriorGlowLamp(c.x - h.x - q, c.x + h.x + q, y - 1, y + (b.h || 12) + 6, c.z - h.z - q, c.z + h.z + q, v === null ? null : v ? SHARE : 0,
      function (x, z, keep) { return keep || Math.abs(x - c.x) < h.x + p && Math.abs(z - c.z) < h.z + p; });
  }
  const seats = new Map();
  function key(x, z) { return Math.round(x) + "," + Math.round(z); }
  /* The one who sits up was given his seat in there, HE CAME, and he is not up any more: then the light is out. Until he
     has come the household's word stands. (Nobody is put on a sofa you are looking at, so before a lit house he may not
     come at all while you stand there: its light went out three seconds after you had walked up to it.) */
  function gone(k, b, floor) { const q = seats.get(k); if (!q) return false; if (!(CBZ.fitoutLiveOn && CBZ.fitoutLiveOn(b, floor))) { seats.delete(k); return false; } return q.came; }
  function youIn(l) { const P = CBZ.player && CBZ.player.pos; return !!P && CBZ.nightSight.within(l, P); }
  // half the width and depth of it as it stands (a house on a crooked street is turned)
  function span(b) { const a = +b.frameYaw || 0, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return { x: (b.w * c + b.d * s) / 2, z: (b.w * s + b.d * c) / 2 }; }
  // ---------------------------------------------------------------- the flats
  // one per tenant's flat there is, taken off the storeys' own plans; a block whose rooms are drawn later is asked again
  let flats = [], flatsAt = -1e9, fat = 0; const byLot = new Map(), nearF = [];
  function takeFlats() {
    const now = CBZ.now || 0; if (now - flatsAt < 12000 && now >= flatsAt) return; flatsAt = now;
    if (!CBZ.fitoutSites || !CBZ.fitoutTenancy) return;
    flats = []; byLot.clear();
    for (const q of CBZ.fitoutSites("residential")) {
      const s = q.site, b = s.b, U = q.floor && q.floor.info && q.floor.info.units; if (!U || !b || b._down) continue;
      const bx = b.ox || 0, bz = b.oz || 0, by = b.oy || 0, tops = b.floorTops;
      for (const u of U) {
        const t = u._tenancy !== undefined ? u._tenancy : (u._tenancy = CBZ.fitoutTenancy(bx, bz, u)); if (!t) continue;
        const f = { id: u.id, u: u, b: b, l: s.lot, k: q.k, t: t, x0: bx + u.x0, x1: bx + u.x1, z0: bz + u.z0, z1: bz + u.z1, y0: by + u.y - 0.1, y1: by + (tops && tops[q.k + 1] != null ? tops[q.k + 1] : u.y + (b.FH || 3.4)) - 0.1 };      // (slab to slab: the shop's ceiling lights hang 20 cm under this floor, and were out with it)
        const yaw = +b.frameYaw || 0;
        if (yaw) {                                 // its street lies crooked: the box is the turned flat's, and what is in it is asked in its own metres
          const c = Math.cos(yaw), s = Math.sin(yaw), q0 = { x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1 };
          f.own = function (x, z, pad) { const dx = x - bx, dz = z - bz, lx = bx + dx * c - dz * s, lz = bz + dx * s + dz * c; return lx > q0.x0 - pad && lx < q0.x1 + pad && lz > q0.z0 - pad && lz < q0.z1 + pad; };
          const P4 = [[u.x0, u.z0], [u.x1, u.z0], [u.x0, u.z1], [u.x1, u.z1]].map(function (p) { return [bx + p[0] * c + p[1] * s, bz - p[0] * s + p[1] * c]; });
          f.x0 = Math.min.apply(0, P4.map(function (p) { return p[0]; })); f.x1 = Math.max.apply(0, P4.map(function (p) { return p[0]; })); f.z0 = Math.min.apply(0, P4.map(function (p) { return p[1]; })); f.z1 = Math.max.apply(0, P4.map(function (p) { return p[1]; }));
        }
        if (circuits.has(u)) apartment(f, { x:f.x0, z:f.z0, y:f.y0 });
        flats.push(f); const k = key(bx, bz), a = byLot.get(k); if (a) a.push(f); else byLot.set(k, [f]);
      }
    }
  }
  function inFlat(f, p, pad) { return p.x > f.x0 - pad && p.x < f.x1 + pad && p.z > f.z0 - pad && p.z < f.z1 + pad && (p.y || 0) > f.y0 - 0.3 && (p.y || 0) < f.y1 && (!f.own || f.own(p.x, p.z, pad)); }
  // Rooms in lodging and workplaces use their actual partitions. Keep a
  // switch with the plan itself so a tenancy refresh cannot reset it.
  const circuits = new WeakMap(), manual = new Set();
  function circuit(host, b, l, rect, y0, y1, parent) {
    let f = circuits.get(host);
    if (!f) {
      f = Object.assign({ circuit: true, b: b, l: l, t: true, y0: y0, y1: y1 }, rect);
      circuits.set(host, f);
    }
    f.parent = parent; if (l) f.l = l;
    return f;
  }
  function bounds(x, z, u, v) { return { x0: Math.min(x,u), x1: Math.max(x,u), z0: Math.min(z,v), z1: Math.max(z,v) }; }
  function local(b, r) { return bounds(b.ox + r.x0, b.oz + r.z0, b.ox + r.x1, b.oz + r.z1); }
  // A separate bathroom/bedroom leaves an L-shaped room. Only the pieces
  // of that room may go into the existing fixed-size shader mask.
  function subtract(a, r) {
    const out = [];
    for (const q of a) {
      const x0 = Math.max(q.x0, r.x0), x1 = Math.min(q.x1, r.x1), z0 = Math.max(q.z0, r.z0), z1 = Math.min(q.z1, r.z1);
      if (x0 >= x1 || z0 >= z1) { out.push(q); continue; }
      if (x0 > q.x0) out.push(bounds(q.x0, q.z0, x0, q.z1));
      if (x1 < q.x1) out.push(bounds(x1, q.z0, q.x1, q.z1));
      if (z0 > q.z0) out.push(bounds(x0, q.z0, x1, z0));
      if (z1 < q.z1) out.push(bounds(x0, z1, x1, q.z1));
    }
    return out;
  }
  function split(main, rooms, p) {
    if (!main.parts) {
      main.parts = [main];
      for (const r of rooms) main.parts = subtract(main.parts, r);
      main.own = function (x,z,d) { return main.parts.some(q => x > q.x0-d && x < q.x1+d && z > q.z0-d && z < q.z1+d); };
    }
    return rooms.find(r => inFlat(r,p,0)) || main;
  }
  function apartment(f, p) {
    const u = f.u, b = f.b, a = u.plan;
    if (!a || b.frameYaw || !u.door || !(a.bath || a.bedroom)) return f;
    const room = (host, rect) => circuit(host,b,f.l,rect,f.y0,f.y1,f);
    const main = room(u,bounds(f.x0,f.z0,f.x1,f.z1)), rooms = [];
    const x = b.ox + u.door.x, z = b.oz + u.door.z, dx = u.inX, dz = u.inZ;
    const rect = (d,t,h,v) => bounds(x+dx*d+(u.alongX?t:0),z+dz*d+(u.alongX?0:t),x+dx*h+(u.alongX?v:0),z+dz*h+(u.alongX?0:v));
    const bath = a.bath;
    if (bath) rooms.push(room(bath, rect(bath.d0,bath.tWall,bath.d1,bath.tEdge)));
    if (a.bedroom) rooms.push(room(a.bedroom, rect(a.bedroom.d,a.tLo,a.D,a.tHi)));
    f.sections = [main].concat(rooms);
    return split(main,rooms,p);
  }
  function motelRoom(b,p) {
    const m = b.motelOf, u = CBZ.motelKit && CBZ.motelKit.U;
    if (!m || !u) return null;
    for (const r of m.bays) {
      const x = r.nz ? u.HX : u.HZ, z = r.nz ? u.HZ : u.HX;
      if (Math.abs(p.x-r.x)>x || Math.abs(p.z-r.z)>z || Math.abs((p.y||0)-r.gy)>2.6) continue;
      const room = (host,rect) => circuit(host,b,m.lot,rect,r.gy-0.15,r.gy+u.IH+0.1);
      const main = room(r,bounds(r.x-x,r.z-z,r.x+x,r.z+z));
      main.bay = r;
      const point = (a,d) => [r.x+r.nz*a+r.nx*d,r.z-r.nx*a+r.nz*d];
      const bath = room(r.lot,bounds(...point(-u.HX,-u.HZ),...point(u.BX,u.PZ)));
      return split(main,[bath],p);
    }
    const o = m.office, a = o.room.a, d = o.room.b;
    const f = circuit(o,b,m.lot,bounds(a.x,a.z,d.x,d.z),m.gy-0.2,m.gy+3);
    return inFlat(f,p,0) ? f : null;
  }
  function planned(b,p,l) {
    if (b.frameYaw || !Number.isFinite(b.ox)) return null;
    const plan = b._house, base = b.oy || 0;
    if (plan && plan.F && (plan.use === "inn" || plan.use === "flats")) {
      for (const fl of plan.floors) {
        const y = base + fl.y;
        if (p.y < y-0.2 || p.y >= y+(b.FH||3.4)-0.2) continue;
        for (const r of fl.rooms) {
          const rect = local(b,plan.F.R(r.d0,r.d1,r.t0,r.t1));
          if (p.x >= rect.x0 && p.x <= rect.x1 && p.z >= rect.z0 && p.z <= rect.z1)
            return circuit(r,b,l,rect,y-0.1,y+(b.FH||3.4)-0.1);
        }
      }
      return null;
    }
    const s = CBZ.fitoutSiteOf && CBZ.fitoutSiteOf(b);
    if (!s) return null;
    const tops = b.floorTops, fy = p.y-base+0.15;
    let k = 0;
    if (tops) { while (k+1 < tops.length && tops[k+1] <= fy) k++; }
    else k = Math.max(0,Math.floor(fy/(b.FH||3.4)));
    const fl = s.floors[k];
    if (!fl || !fl.rect || !/^(deskfarm|meeting|storage|breakroom|securityroom|lobby|directorsuite|briefingroom|flat|residential)$/.test(fl.prog)) return null;
    const y0 = base+fl.y-0.1, y1 = base+(tops && tops[k+1] != null ? tops[k+1] : fl.y+(b.FH||3.4))-0.1;
    const info = fl.info || {}, room = (host,rect) => circuit(host,b,l||s.lot,local(b,rect),y0,y1);
    if (fl.prog === "residential") {
      for (const r of info.rooms || []) { const f = room(r,r); if (inFlat(f,p,0)) return f; }
      return null;
    }
    const main = room(fl,fl.rect);
    const rooms = fl.prog === "deskfarm" && info.keep ? info.keep.map(r => room(r,r)) : [];
    const f = split(main,rooms,p);
    return inFlat(f,p,0) ? f : null;
  }
  function paint(f) {
    if (!CBZ.cityInteriorGlowLamp || f.b.motelOf) return;
    for (const q of f.parts || [f]) CBZ.cityInteriorGlowLamp(q.x0-0.45,q.x1+0.45,f.y0,f.y1,q.z0-0.45,q.z1+0.45,flatLit(f)?1:0);
  }
  function flatAt(b, p, lot) {
    if (!b || !p) return null;
    if (b.motel) return motelRoom(b,p);
    if (b._house && (b._house.use === "inn" || b._house.use === "flats")) return planned(b,p,lot || near.find(l => l.building === b));

    if (b._house) { for (const l of near) if (l.building === b || l.building._house === b._house) { const L = CBZ.nightSight.house(l) ? roomsOf(l) : null; if (L) for (const r of L) if (inFlat(r, p, 0.08)) return r; } return null; }
    takeFlats(); const a = byLot.get(key(b.ox || 0, b.oz || 0)); if (a) for (const f of a) if (inFlat(f, p, 0)) return apartment(f,p);
    if (b.vendorSpot) for (const l of near) if (l.building === b) { const r = shopRoom(l); if (r && inFlat(r, p, 0.1)) return r; }
    return planned(b,p,lot);
  }
  function flatLit(f) {
    if (f.circuit) {
      if (f.l && CBZ.nightSight && !CBZ.nightSight.powered(f.l)) return false;
      if (f.sw != null && f.day === night()) return f.sw;
      if (f.parent) return flatLit(f.parent);
      return true;
    }
    if (f.room) return roomLit(f);
    if (f.shop) return shopLit(f.l) !== false;
    if (f.sw != null && left_(f, CBZ.player && CBZ.player.pos) != null) return f.sw;
    if (f.l && CBZ.nightSight && !CBZ.nightSight.powered(f.l)) return false;
    if (f.t.vacant || CBZ.cityNeighbours && CBZ.cityNeighbours.gone(f.id)) return false;
    const k = key(f.t.x, f.t.z);
    const LP = getLitPeds();
    for (let i = 0; i < LP.length; i++) { const a = LP[i]; if (inFlat(f, a.pos, 0)) { const q = seats.get(k); if (q) q.came = true; return true; } }
    if (!f.t.h && gone(k, f.b, f.k)) return false;
    return f.t.up;
  }
  function flatWindow(f) { if (f.shop) { f.l._workLit = null; window_(f.l); } else if (CBZ.cityInteriorGlowLamp) CBZ.cityInteriorGlowLamp(f.x0 - 0.6, f.x1 + 0.6, f.y0, f.y1, f.z0 - 0.6, f.z1 + 0.6, flatLit(f) ? SHARE : 0, f.own ? function (x, z) { return f.own(x, z, 0.6); } : null); }
  function city() { return CBZ.game && CBZ.game.mode === "city" && CBZ.city && CBZ.city.arena; }
  const NONE = [1e9, 1e9, -1e9, -1e9];
  function boxes(P) {
    const D = CBZ.fitoutDark, Y = CBZ.fitoutDarkY; if (!D || !Y) return;
    let n = 0; const h = CBZ.nightSight && CBZ.nightSight.unlitBox ? CBZ.nightSight.unlitBox() : null;
    const put = function (x0, z0, x1, z1, y0, y1) { if (n < D.length / 4) { D[n * 4] = x0; D[n * 4 + 1] = z0; D[n * 4 + 2] = x1; D[n * 4 + 3] = z1; Y[n * 2] = y0; Y[n * 2 + 1] = y1; n++; } };
    function shade(f) { for (const q of f.parts || [f]) put(q.x0-0.05,q.z0-0.05,q.x1+0.05,q.z1+0.05,f.y0,f.y1); }
    if (h && h.circuit) shade(h);
    else if (h && !h.turned) { if (h.t) put(h.x0 - 0.05, h.z0 - 0.05, h.x1 + 0.05, h.z1 + 0.05, h.y0, h.y1); else put(h.x0 - 0.6, h.z0 - 0.6, h.x1 + 0.6, h.z1 + 0.6, -1e4, 1e4); }
    for (const f of manual) {
      if (f.day !== night() || (CBZ.nightAmount || 0) < 0.2 || f.b._down || f.arena !== city()) {
        if (f.bay && f.bay.light) f.bay.light.intensity = 1.5;
        manual.delete(f); f.sw = null; if (f.l) f.l._workLit = null; paint(f); continue;
      }
      if (P.x < f.x0-NEAR || P.x > f.x1+NEAR || P.z < f.z0-NEAR || P.z > f.z1+NEAR) continue;
      paint(f);
      if (f !== h && !flatLit(f)) shade(f);
    }
    if ((CBZ.nightAmount || 0) > 0.3) for (const l of near) {
      const b = l.building, v = b ? lit(l) : null; if (v === null) continue;
      if (v) {                                                                // the rooms with no light in a house that has some: where one can see into them
        const L = Math.abs(l.cx - P.x) < 24 && Math.abs(l.cz - P.z) < 24 ? roomsOf(l) : null; if (!L) continue;
        light(l, L); for (const r of L) if (!r.on && r !== h) put(r.x0 - 0.05, r.z0 - 0.05, r.x1 + 0.05, r.z1 + 0.05, r.y0, r.y1);
        continue;
      }
      const c = centre(l), s = span(b); put(c.x - s.x - 0.3, c.z - s.z - 0.3, c.x + s.x + 0.3, c.z + s.z + 0.3, -1e4, 1e4); }
    if ((CBZ.nightAmount || 0) > 0.3) for (const f of nearF) {
      if (f.sections) { for (const r of f.sections) if (r !== h && !manual.has(r) && !flatLit(r)) shade(r); }
      else if (f !== h && !flatLit(f)) shade(f);
    }
    // the shops that have shut: a dark room behind the glass
    if ((CBZ.nightAmount || 0) > 0.3) { let m = 0; for (const l of near) { if (m >= 4) break; const r = l.building.vendorSpot ? shopRoom(l) : null; if (r && r !== h && shopLit(l) === false) { m++; put(r.x0 - 0.05, r.z0 - 0.05, r.x1 + 0.05, r.z1 + 0.05, r.y0, r.y1); } } }
    for (; n < D.length / 4; n++) for (let k = 0; k < 4; k++) D[n * 4 + k] = NONE[k];
  }
  CBZ.onUpdate(37.6, function (dt) {
    const A = city(); if (!A) return;
    stepT -= dt || 0; nearT -= dt || 0;
    if (stepT > 0) return;
    stepT = (CBZ.nightAmount || 0) > 0.2 ? 0.5 : 1.0; _hhTick++; lots(A);
    const P = CBZ.player && CBZ.player.pos; if (!P || !list.length) return;
    // every house in turn, a few at a time: the cost does not grow with the city
    const few = CBZ.isMobileDevice ? 4 : 8;
    for (let i = 0; i < few; i++) { at = (at + 1) % list.length; window_(list[at]); }
    takeFlats(); if (flats.length) for (let i = 0; i < few; i++) { fat = (fat + 1) % flats.length; flatWindow(flats[fat]); }
    if (nearT > 0) return;
    nearT = 0.35; near.length = 0;
    for (const l of list) if (Math.abs(l.cx - P.x) < NEAR && Math.abs(l.cz - P.z) < NEAR) near.push(l);
    // (the suburb's houses that are real just now: city/house_metro.js, city/metro_walkin.js)
    const XL = CBZ.structure && CBZ.structure.extraLots; if (XL) for (const l of XL) if (l && l.building && l.building.group && near.indexOf(l) < 0) near.push(l);
    near.sort(function (a, b) { const ax = a.cx - P.x, az = a.cz - P.z, bx = b.cx - P.x, bz = b.cz - P.z; return (ax * ax + az * az) - (bx * bx + bz * bz); });
    for (const l of near) window_(l);
    // the flats at hand: the ones you can see into, nearest first
    nearF.length = 0; const py = P.y || 0;
    for (const f of flats) { const dx = Math.max(f.x0 - P.x, 0, P.x - f.x1), dz = Math.max(f.z0 - P.z, 0, P.z - f.z1), dy = Math.max(f.y0 - py, 0, py - f.y1); f.d = dx + dz + dy * 2; if (f.d < 26) nearF.push(f); }
    nearF.sort(function (a, b) { return a.d - b.d; }); if (nearF.length > 16) nearF.length = 16;
    for (const f of nearF) flatWindow(f);
    boxes(P);
  });

  // The room action is available away from the front door too (an upstairs
  // office, a bathroom). Doors and conversation retain priority.
  function current() {
    const ns = CBZ.nightSight, f = ns && ns.currentRoom && ns.currentRoom(), P = CBZ.player;
    if (!f || !city() || !P || P.driving || P._aircraft || !(f.circuit || f.u) || (CBZ.nightAmount||0)<0.3 ||
        !inFlat(f,P.pos,0) || f.l && !ns.powered(f.l)) return null;
    return f;
  }
  function toggle() { const f = current(); if (f) flip(f.b,CBZ.player.pos); }
  function label(f) { return flatLit(f) ? "Light off" : "Light on"; }
  const I = CBZ.interactions;
  if (I && I.registerZone) I.registerZone({id:"zone-room-light", kind:"roomlight", radius:1.2, prio:1, driving:false,
    find: function () { const f = current(); return f ? {pos:CBZ.player.pos, x:CBZ.player.pos.x, z:CBZ.player.pos.z, room:f} : null; },
    options:[{id:"room-light",slot:"k",prio:1,label:function (q) { return label(q.room); },onSelect:toggle}]});
  (CBZ.dockWords = CBZ.dockWords || []).push(function roomLightAction() {
    const f = current(); return f ? {name:"",set:[{id:"room-light",label:label(f),fn:toggle}]} : null;
  });
  CBZ.household = { home: home, up: up, asleep: asleep, abed: function (x, z, h) { return abed(x, z, h == null ? hour() : h); }, bedtime: bedtime, share: share, lit: lit, over: over, wake: wake, shopLit: shopLit,      // (the shop floor's light: true, false, or null for no shop that keeps hours)
     // A character seen through a window uses the switch in their own room.
    switchedOff: function (b,x,z,y) {
      for (const f of manual) if ((f.b === b || (b.group && f.b.group === b.group)) && f.sw === false && x>f.x0 && x<f.x1 && z>f.z0 && z<f.z1 &&
        (y == null || y>f.y0 && y<f.y1) && (!f.own || f.own(x,z,0))) return true;
      return false;
    },
    flatAt: flatAt, flatLit: flatLit, flats: function () { takeFlats(); return flats; },
    painted: function (x, z, u) { if (u == null) return; if (painted.size > 4000) painted.clear(); painted.set(key(x, z), u); },      // (city/house_metro.js, as it raises one)
    switchable: switchable, flip: flip,      // the switch by the door: (building, where you stand) -> the room or flat | null; the light as it is now
    works: works,                                                                                                          // the share of an office's windows that are lit at an hour (null: not one)
    rooms: function (l) { const v = lit(l), L = v ? roomsOf(l) : null; if (L) light(l, L); return L; },                         // (each with .what and .on, or null)
    seated: function (x, z) { seats.set(key(x, z), { came: false }); } };      // the fit-out has put him on his sofa (city/fitout_house.js)
})();
