/* ============================================================
   city/manhunt.js — WHERE IS HE? The men you send know what they see.

   OWNER: "when I order someone killed or detained it's realer".

   WHAT WAS WRONG. An order handed every man the target himself: his rage was
   set on him and peds.js keeps a rage until one of the two is dead, so they
   knew where he was through any wall, for ever; an arrest walked at his exact
   position; a runner was lost after 25 seconds by the clock, seen or not.

   NOW a hunter has a BELIEF: the last place the man was seen or heard, or
   where somebody said he is. Nobody knows more than that.
     in sight    he goes for him (orders.js: the rage; custody.js: the arrest)
     gone        he runs to the last place, then the places near it are
                 looked at, each by one man: on the way the man was going
                 first, then to its sides, then back; then his own door, if it
                 is near
     lost        every place is looked at, or GIVE_T is over
   A man who is seen again, or a tip (tell), starts it over from there.

   WHO KNOWS WHAT ANOTHER SAW. Agents, police and soldiers have a radio: one
   belief for all of them. Your own crew has a voice: it carries VOICE_R, and
   whoever is further off goes on with what he knew.

   EYES AND EARS. One look per hunter every half second, through
   systems/brain.js (walls, a blinded man) and by the light there is
   (systems/nightsight.js, N1). A man on his heels looks at him wherever he
   turns and the dark costs him half; a man who SEARCHES has the cone of his
   eyes and the dark costs him nearly all of it. A running man is heard close by.

   THE LEGS are custody.js walk(): round the wall, not into it; and in the
   Mansion, its halls and stairs, president_office.js walkHouse().
   Nothing here runs for anybody who is not hunting.

   PUBLIC: CBZ.manhunt = { open, of, drive, tell, saw, where, since, others, end, list }
     open(target, { how })          the hunt for him (one per person)
     drive(hunt, man, dt, speed)    "sees" (act on him) | "search" (his legs
                                    are being moved) | "lost" (he gave up)
     tell(target, x, z, how, man, y) a tip, to one man or to all: go and look there
     others(target, man)            is anybody else still looking for him
   Check: node tools/manhunt-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.manhunt) return;

  const LOOK_EVERY = 0.5;    // s between two looks of one hunter
  const HOLD_T = 1.2;        // s: he is still "in sight" this long after the last look that had him
  const VOICE_R = 28;        // m: a shout is understood
  const EAR_R = 11;          // m: a running man is heard (half of it through a wall)
  const REACH = 2.4;         // m: he stands at the place
  const LOOK_T = 1.8;        // s: he looks round there
  const LEG_T = 14;          // s: a place he cannot get to in this time is given up (a far one: as long as the way needs)
  const GIVE_T = 80;         // s without a sight of him: he is gone
  const HOME_R = 150;        // m: his own door is looked at when it is this near (on foot)
  const RUN = 4.8;
  const HUNTS = [];
  let CLOCK = 0;

  function safe(fn) { try { return fn(); } catch (e) { return null; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function of(t) { for (let i = 0; i < HUNTS.length; i++) if (HUNTS[i].t === t) return HUNTS[i]; return null; }
  function mkBelief(x, y, z, how) { return { x: x, y: y, z: z, at: CLOCK, how: how, hx: 0, hz: 0, ax: x, az: z, ver: 1, spots: null, lost: false }; }
  // the man who gave the order is looking at him, or knows where he is: that is
  // the first thing they are told
  function open(t, o) {
    if (!t || !t.pos) return null;
    let h = of(t);
    if (!h) { h = { t: t, net: mkBelief(t.pos.x, t.pos.y || 0, t.pos.z, (o && o.how) || "told"), men: [], used: CLOCK, clock: CLOCK, prey: null, verb: null }; HUNTS.push(h); }
    if (o && o.verb) h.verb = o.verb;
    h.used = CLOCK;
    return h;
  }
  // the man himself (city/hunted.js): he is hunted as long as there is a hunt
  function freed(h) { if (h.prey && CBZ.hunted) safe(function () { CBZ.hunted.done(h); }); }
  function end(t) { const h = of(t); if (h) { freed(h); h.men.forEach(offHouse); HUNTS.splice(HUNTS.indexOf(h), 1); } }
  function radio(a) {
    return !!(a && (a.kind === "cop" || a._protUnit || a._custodyJob && a.kind !== "crew" && !a.gang || a.organization === "military" || a.organization === "state" || /secret service|police|soldier|agent|security/.test(String(a.job || "").toLowerCase())));
  }
  function manOf(h, a) {
    let m = a._mh;
    if (!m || m.h !== h) {
      // told together with the rest: they all start with the same word
      m = a._mh = { h: h, a: a, b: h.net, radio: radio(a), seen: -99, hot: true, next: 0, ver: 0, place: null, look: 0, leg: 0, yaw: 0, there: false, used: CLOCK };
      h.men.push(m);
    }
    m.used = h.used = CLOCK;
    return m;
  }
  // who hears it from him: everybody with a radio when he has one, and whoever
  // is within a shout
  function hears(from, m) { return m === from || (from.radio && m.radio) || hyp(from.a.pos.x, from.a.pos.z, m.a.pos.x, m.a.pos.z) < VOICE_R; }
  // he saw (or heard) him: what he knows now, and everybody he can tell
  function saw(h, m, how) {
    const p = h.t.pos, b0 = m.b;
    let b = b0, split = false;
    for (let i = 0; i < h.men.length; i++) if (h.men[i].b === b0 && !hears(m, h.men[i])) split = true;
    if (split) { b = Object.assign({}, b0); if (m.radio) h.net = b; }
    for (let i = 0; i < h.men.length; i++) if (hears(m, h.men[i])) h.men[i].b = b;
    m.b = b;
    const dx = p.x - b.ax, dz = p.z - b.az, d = Math.hypot(dx, dz);
    if (d > 0.8) { b.hx = dx / d; b.hz = dz / d; b.ax = p.x; b.az = p.z; }
    if (b.spots || b.lost || b.how !== how) { b.spots = null; b.lost = false; b.ver++; }
    b.x = p.x; b.y = p.y || 0; b.z = p.z; b.at = CLOCK; b.how = how;
  }
  function tell(t, x, z, how, a, y) {
    const h = of(t);
    if (!h || !isFinite(x) || !isFinite(z)) return false;
    const b = mkBelief(x, y || 0, z, how || "tip");
    if (!a) { h.net = b; for (let i = 0; i < h.men.length; i++) h.men[i].b = b; return true; }
    const m = manOf(h, a);
    for (let i = 0; i < h.men.length; i++) if (hears(m, h.men[i])) h.men[i].b = b;
    if (m.radio) h.net = b;
    return true;
  }

  // on his heels: he looks at him, wherever he turns, and the dark costs half
  const HOT = { range: 60, fovHalf: Math.PI, eyeY: 1.5, targetY: 1.2, light: function (o, x, z) { return CBZ.nightTrack ? CBZ.nightTrack(o, x, z) : 1; } };
  // searching: the cone of his eyes, and the light on the man
  const COLD = { range: 45, eyeY: 1.5, targetY: 1.2 };
  function looks(a, t, hot) {
    if (!a.pos || !t.pos || (a.ko || 0) > 0) return false;
    const P = CBZ.brain && CBZ.brain.perception, o = hot ? HOT : COLD;
    if (P && P.sees) {
      const r = !!safe(function () { return P.sees(a, t, o); });
      if (r && CBZ.brain.memory && CBZ.brain.memory.see) safe(function () { CBZ.brain.memory.see(a, t); });
      return r;
    }
    return hyp(a.pos.x, a.pos.z, t.pos.x, t.pos.z) < o.range && clear(a, t);
  }
  function clear(a, t) {
    return !CBZ.clearLineOfFire || !!safe(function () { return CBZ.clearLineOfFire(a.pos.x, (a.pos.y || 0) + 1.5, a.pos.z, t.pos.x, (t.pos.y || 0) + 1.2, t.pos.z); });
  }
  function hearsHim(a, t) {
    if (Math.abs(t.speed || 0) < 3.2 || t.inCar) return false;
    const d = hyp(a.pos.x, a.pos.z, t.pos.x, t.pos.z);
    return d < EAR_R && (d < EAR_R * 0.5 || clear(a, t));
  }

  // his own door: the flat he lives in, or the house (city/housing.js). Only
  // what he has: nobody is given a home by being looked for
  function doorsOf(t) {
    const out = [], H = t._home;
    if (H && isFinite(H.dx) && isFinite(H.dz)) out.push({ x: H.dx, y: H.y || 0, z: H.dz, kind: "home" });
    const lot = (t._unit && t._unit.lot) || t._digs, D = lot && lot.building && lot.building.door;
    if (D && isFinite(D.x) && !out.length) out.push({ x: D.x, y: 0, z: D.z, kind: "home" });
    return out;
  }
  const TURN = [[0, 17], [0.95, 14], [-0.95, 14], [0.35, 27], [-0.35, 27], [Math.PI, 11]];
  // where to look once he is not where he was: the way he went, its sides, back
  function places(b, a, t) {
    let hx = b.hx, hz = b.hz;
    if (!hx && !hz) { const d = hyp(b.x, b.z, a.pos.x, a.pos.z) || 1; hx = (b.x - a.pos.x) / d; hz = (b.z - a.pos.z) / d; if (!hx && !hz) hz = 1; }
    const base = Math.atan2(hx, hz), G = CBZ.navGrid, out = [], k = houseOf(b) ? 0.45 : 1;       // (rooms, not streets)
    for (let i = 0; i < TURN.length; i++) {
      const y = base + TURN[i][0], x = b.x + Math.sin(y) * TURN[i][1] * k, z = b.z + Math.cos(y) * TURN[i][1] * k;
      // a place inside a wall is nobody's place to look
      if (!(b.y > 1.2) && G && G.ready && safe(G.ready) && G.inWindow && G.inWindow(x, z) && G.standable && safe(function () { return G.standable(x, z); }) === false) continue;
      out.push({ x: x, y: b.y, z: z, kind: "near", by: null, done: false });
    }
    const D = doorsOf(t);
    for (let i = 0; i < D.length; i++) if (hyp(D[i].x, D[i].z, b.x, b.z) < HOME_R) out.push({ x: D[i].x, y: D[i].y, z: D[i].z, kind: D[i].kind, by: null, done: false });
    return out;
  }
  function nextPlace(b, a) {
    let best = null, bs = Infinity;
    for (let i = 0; i < b.spots.length; i++) {
      const s = b.spots[i];
      if (s.done || (s.by && s.by !== a && !s.by.dead && s.by._mh && s.by._mh.b === b && CLOCK - s.by._mh.used < 1)) continue;
      const v = i * 6 + hyp(s.x, s.z, a.pos.x, a.pos.z) * 0.6 + (s.kind === "home" ? 20 : 0);
      if (v < bs) { bs = v; best = s; }
    }
    if (best) best.by = a;
    return best;
  }
  // a floor away is not there yet
  function gap(a, to) { return hyp(a.pos.x, a.pos.z, to.x, to.z) + Math.max(0, Math.abs((a.pos.y || 0) - (to.y || 0)) - 1) * 3; }
  function houseOf(q) { const O = CBZ.presidentOffice; return O && O.houseOf && O.walkHouse ? safe(function () { return O.houseOf(q); }) : null; }
  function walk(a, m, to, spd, dt, stop) {
    const CU = CBZ.custody, d = gap(a, to);
    // in the Mansion, or on the way into it: by its doors and stairs
    if (m.house ? m.house === to : (houseOf(a.pos) || houseOf(to))) {
      if (!m.house) {
        const O = CBZ.presidentOffice;
        m.ctl = !!a.controlled; m.house = to; m.way = "walk";
        const ok = safe(function () { return O.walkHouse(a, { x: to.x, y: to.y || 0, z: to.z }, { tag: "hunt", speed: spd, done: function (got) { if (m.house === to) m.way = got ? "there" : "none"; } }); });
        if (!ok) m.way = "none";
      }
      return m.way === "there" ? 0 : m.way === "none" ? -1 : d;
    }
    if (m.house) offHouse(m);
    if (CU && CU.walk) { CU.walk(a, to.x, to.z, spd, dt, stop); return d; }
    const PR = CBZ.protection;
    if (d > stop && PR && PR.moveToward) PR.moveToward(a, to.x, to.z, spd, dt);
    return d;
  }
  function offHouse(m) {
    if (!m.house) return;
    m.house = null; m.way = null;
    const O = CBZ.presidentOffice;
    if (O && O.walkCancel) safe(function () { O.walkCancel(m.a); });
    if (!m.ctl) m.a.controlled = false;
    m.a.moveOrder = null;
  }
  // he stands there and turns his head: left, right, behind him
  function lookRound(a, m, dt) {
    if (CBZ.protection && CBZ.protection.release) safe(function () { CBZ.protection.release(a); });
    a.speed = 0; if (a.state !== "idle") a.state = "idle";
    if (a.target && a.target.set) a.target.set(a.pos.x, 0, a.pos.z);
    m.look += dt;
    if (a.group && a.group.rotation) a.group.rotation.y = m.yaw + Math.sin(m.look / LOOK_T * Math.PI * 2) * 1.5;
  }

  // ONE MAN, ONE FRAME
  function fresh(m) { m.place = null; m.there = false; m.look = 0; m.leg = 0; offHouse(m); }
  function drive(h, a, dt, spd) {
    const m = manOf(h, a), t = h.t;
    if (CLOCK >= m.next) {
      m.next = CLOCK + LOOK_EVERY;
      if (looks(a, t, m.hot)) { m.seen = CLOCK; m.hot = true; saw(h, m, "seen"); }
      else if (hearsHim(a, t)) saw(h, m, "heard");
    }
    if (CLOCK - m.seen < HOLD_T) { fresh(m); m.ver = m.b.ver; return "sees"; }
    const b = m.b;
    if (b.lost) return "lost";
    if (CLOCK - b.at > GIVE_T + (m.way0 || 0)) { b.lost = true; return "lost"; }
    if (m.ver !== b.ver || m.on !== b) { m.ver = b.ver; m.on = b; fresh(m); }      // news: from there
    // first the place itself; the first man there finds it empty
    let to = b.spots ? m.place : b;
    if (b.spots && !to) {
      fresh(m);
      to = m.place = nextPlace(b, a);
      if (!to) {
        for (let i = 0; i < b.spots.length; i++) if (!b.spots[i].done) { lookRound(a, m, dt); return "search"; }   // the others are still looking
        b.lost = true; return "lost";
      }
    }
    /* THE WAY TAKES AS LONG AS IT IS. 14 s are 67 m of running: three officers
       sent to a place 180 m off "could not get there", looked round a street she
       had never been in, and lost her (seen in the page, 2026-12-22). */
    if (!m.leg) { const far = gap(a, to) / ((spd || RUN) * 0.7); m.most = Math.max(LEG_T, far); m.way0 = to === b ? Math.min(90, far) : m.way0; }
    m.leg += dt;
    if (!m.there) {
      // (through the house it can be a long way: as long as he is walking it)
      const d = walk(a, m, to, spd || RUN, dt, REACH - 0.6), late = d < 0 || m.leg > (m.way === "walk" ? LEG_T * 3 : m.most || LEG_T);
      if (d < REACH || late) { offHouse(m); m.there = true; m.look = late && to !== b ? LOOK_T : 0; m.yaw = a.group && a.group.rotation ? a.group.rotation.y : 0; }
      return "search";
    }
    m.hot = false;                                    // from here he is searching, not chasing
    lookRound(a, m, dt);
    if (m.look < LOOK_T) return "search";
    if (to === b) b.spots = places(b, a, t); else to.done = true;
    fresh(m);
    return "search";
  }

  if (CBZ.onUpdate) CBZ.onUpdate(36.38, function (dt) {
    CLOCK += dt || 0;
    for (let i = HUNTS.length - 1; i >= 0; i--) {
      const h = HUNTS[i];
      // a hunt nobody drives any more is over, and a man who was called off is off it
      if (!h.t || h.t.dead || CLOCK - h.used > (h.prey && h.prey.how === "warned" ? 60 : 3)) { freed(h); h.men.forEach(offHouse); HUNTS.splice(i, 1); continue; }
      h.clock = CLOCK;
      if (CBZ.hunted) { try { CBZ.hunted.step(h, dt || 0); } catch (e) { console.warn("[hunted]", e); } }
      for (let k = h.men.length - 1; k >= 0; k--) if (h.men[k].house && CLOCK - h.men[k].used > 0.25) offHouse(h.men[k]);      // (called off on the stairs)
      for (let k = h.men.length - 1; k >= 0; k--) if (h.men[k].a.dead || CLOCK - h.men[k].used > 3) { if (h.men[k].a._mh === h.men[k]) h.men[k].a._mh = null; h.men.splice(k, 1); }
    }
  });

  CBZ.manhunt = {
    open: open, of: of, drive: drive, tell: tell, end: end,
    // an officer whose own eyes are police.js's saw him
    saw: function (t, a) { const h = of(t); if (!h) return false; const m = manOf(h, a); m.seen = CLOCK; saw(h, m, "seen"); return true; },
    // where this man thinks he is
    where: function (t, a) { const h = of(t), b = h && (a && a._mh && a._mh.h === h ? a._mh.b : h.net); return b ? { x: b.x, z: b.z, how: b.how, since: CLOCK - b.at } : null; },
    // seconds since anybody on the hunt saw him or was told where he is
    since: function (t) { const h = of(t); let at = -Infinity; if (h) { at = h.net.at; for (let i = 0; i < h.men.length; i++) at = Math.max(at, h.men[i].b.at); } return CLOCK - at; },
    others: function (t, a) { const h = of(t); if (h) for (let i = 0; i < h.men.length; i++) { const m = h.men[i]; if (m.a !== a && !m.a.dead && !m.b.lost && CLOCK - m.used < 0.5) return true; } return false; },
    list: function () { return HUNTS.map(function (h) { return { name: h.t.name || null, men: h.men.map(function (m) { return { name: m.a.name || null, radio: m.radio, how: m.b.how, x: +m.b.x.toFixed(1), z: +m.b.z.toFixed(1), since: +(CLOCK - m.b.at).toFixed(1), places: m.b.spots ? m.b.spots.filter(function (s) { return !s.done; }).length : null, lost: m.b.lost }; }) }; }); },
  };
})();
