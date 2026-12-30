/* ============================================================
   city/armyhunt.js — FIVE STARS: THE ARMY COMES FOR YOU.

   OWNER: "how 5 star wanted aka military attacking you works ... make all this
   way realer and cooler".

   WHAT WAS WRONG (read from the code, 2026-12-22). Five stars were twenty
   policemen instead of twelve and an air force with nobody under it. No soldier
   ever left Fort Brandt. And the army was not an eye: only a policeman or the
   police helicopter could "see" you (city/wanted.js playerSeen), so with the
   gunship's light on you, or a soldier shooting at you, the stars fell as if
   nobody knew where you were (tools/fivestar-check.mjs: 2066 points in 40 s).

   THE EYES. A soldier sees you by the rules everybody sees by (systems/brain.js:
   his cone, the walls, the light there is, N1). The gunship sees what its crew
   can see from up there: by day the open street, at night only what stands in
   its light, and never through a roof. Its light does not know where you are: it
   goes to the last place you were seen and searches round it, wider and wider
   (beam). What any of them sees is the one "last seen" (game.cityLastKnown) the
   police, the helicopters and the soldiers all go by.

   THE COLUMN. At five stars vehicles leave the fort: the ones that stand on its
   stands (city/island_military.js), with the men who sit in them. They are
   missing there while they are out. They drive the road (systems/roadgraph.js)
   for as long as the road is: near the fort they are there in a minute, at the
   other end of the country you have time. What you destroy does not come again,
   and the fort can run out (THE LEDGER, one for each base, in the save).
     muster   they get in
     road     a row of numbers on the road, and from NEAR metres on real soldiers
              and vehicles of the one army (city/army.js), driven by the convoy
              driver every column in the game has
     there    out of the vehicles, at the place you were last seen
     home     your stars are gone, or they have lost you: back to the stand
   THE HUNT. Each column has a job. HUNT: to where you were last seen; while they
   see you they stand on their own side of you, a line and not a ring, and shoot;
   when they lose you they look at the place, then at the places round it, one
   after the other (places). RING: at a crossing or a bridge on your way out,
   the nearest one nobody stands at yet. HOLD: armour in the middle of a street.
   The ring moves when you are seen outside it.

   FIRE AT ONE PERSON (hit). The sim is tuned for platoons: in the open its line
   put twenty rounds a second into you at 180 of your 200 health each. Now the
   first seconds go past you, then they come closer the longer you stand there,
   less while you run, duck, or are in the dark or far away, and never more than
   FIRE_MAX health a second altogether (a SWAT officer alone is 25,
   systems/combat_iq.js). A wall stops all of it, as before.

   They come in waves, light vehicles first, then armour. On a phone there are
   never more than CAP policemen and soldiers together round you, so the police
   step back when the army is there.

   Cost: nothing below two stars; half a second between two looks, at most six
   soldiers and one gunship asked each time; a column on the road is four sums
   a second.

   PUBLIC: CBZ.armyEyes = { sees(kind?), last(), beam(from, dt), light(), hit(dmg, imp, by),
                            air: { spot(who, at), may("gun" | "missile", who), gap(w, who), aim(who), shot(who) } }  (who: "army" | "police")
           CBZ.armyHunt = { columns(), ledger(base?), near(), seen(), hush(), home() }
   Check: node tools/fivestar-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.armyEyes) return;
  const g = CBZ.game || (CBZ.game = {});

  const LOOK_EVERY = 0.5, HOLD = 1.2;      // s
  const SOLDIER_R = 75, AIR_R = 170;       // m
  const BEAM_R = 8;                        // m: the light on the ground
  let CLOCK = 0, nextT = 0;
  const SAW = { ground: -99, air: -99 };   // when each of them last had you
  let last = null;
  const BEAM = { x: 0, z: 0, a: 0, r: 6, on: false, set: false }, AIRBEAM = BEAM;      // (the helicopter's; the first truck has one of its own, city/armylamps.js)

  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  /* THE SAME HUNT FOR ANOTHER MASTER. A General who has a President's house and not the President sends his soldiers
     after him (city/presrun.js): no stars, no police and no armour, two light trucks at a time out of the Mansion's own
     gate, and everything else (last seen, the places round it, what they see and how they shoot) is this file's.
     { side, from: {x, z} } | null */
  function quarry() { const R = CBZ.presRun; return g.mode === "city" && R && R.hunted ? safe(function () { return R.hunted(); }) : null; }
  function flag(q) { return q ? { side: q.side, nation: "republic", hostile: "always" } : { side: "republic", nation: "republic", hostile: "wanted", stars: 2 }; }
  function on() { return g.mode === "city" && g.state === "playing" && ((g.wanted | 0) >= 2 || !!quarry()); }
  function gunship() { const r = CBZ.cityMilitaryAirResponse ? safe(function () { return CBZ.cityMilitaryAirResponse(); }) : null, h = r && r.helicopter; return h && h.phase === "orbit" ? h : null; }

  // ---- what they see ------------------------------------------------------------------
  const EYE = { range: SOLDIER_R, eyeY: 1.6, targetY: 1.3 };
  function groundSees(P) {
    // the war's soldiers (city/army.js), and the garrison on its own ground
    const LL = [CBZ.cityArmy, CBZ.militaryPersonnel ? safe(function () { return CBZ.militaryPersonnel(); }) : null], B = CBZ.brain && CBZ.brain.perception, near = [];
    for (let k = 0; k < 2; k++) {
      const L = LL[k]; if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const s = L[i]; if (!s || s.dead || !s.pos || s.ko > 0 || s.inCar) continue;
        const d = hyp(s.pos.x, s.pos.z, P.pos.x, P.pos.z); if (d > SOLDIER_R) continue;
        near.push({ s: s, d: d });
      }
    }
    near.sort(function (a, b) { return a.d - b.d; });
    EYE.targetY = P.crouch ? 0.8 : 1.3; EYE.range = CBZ.wayOut ? CBZ.wayOut.range(SOLDIER_R, "army") : SOLDIER_R;      // (who they take you for: city/wayout.js)
    for (let i = 0; i < near.length && i < 6; i++) if (B && B.sees ? safe(function () { return B.sees(near[i].s, P, EYE); }, false) : near[i].d < 30) return near[i].s;
    // whoever has just put a round into you can see you, whether he has a body to look with or is a row in the infantry's book
    // (if he can make you out at all: whoever fires at the place where you were, in the dark, has not found you)
    return CLOCK - FIRE.shot < 1.5 && FIRE.who && !FIRE.who.dead && hyp(FIRE.who.pos.x, FIRE.who.pos.z, P.pos.x, P.pos.z) < seenFrom() ? FIRE.who : null;
  }
  function airSees(P, h) {
    const slant = Math.hypot(h.x - P.pos.x, h.y - (P.pos.y || 0), h.z - P.pos.z); if (slant > AIR_R) return false;
    if (CBZ.clearLineOfFire && !safe(function () { return CBZ.clearLineOfFire(h.x, h.y - 1, h.z, P.pos.x, (P.pos.y || 0) + 1.2, P.pos.z); }, true)) return false;
    if (CBZ.wayOut && CBZ.wayOut.k("air") < 0.5) return false;          // nobody reads a face from up there
    // in its light, or in any other
    if (BEAM.on && hyp(BEAM.x, BEAM.z, P.pos.x, P.pos.z) < BEAM_R * (P.crouch ? 0.7 : 1)) return true;
    const L = CBZ.lightAt ? safe(function () { return CBZ.lightAt(P.pos.x, P.pos.z); }, 1) : 1;
    return slant < AIR_R * (L > 0.6 ? 1 : 0.25 + L * 0.6);
  }
  // ---- what a round at you does ----------------------------------------------------------
  /* HOW LONG A MAN LIVES in front of ten of them and two machine guns, 200 health, from the
     first round that hits: about twenty seconds standing in the open, forty if he keeps
     moving, and long behind something that is really between him and them, until they come
     round it. (It was 6.5 s in the open and 9 s behind anything; then, with a wall BESIDE
     him counted as cover, close to a minute: r40.) A hit is a hit, eight health or more: what he
     may lose is saved up between them, not dribbled out. */
  const FIRE_MAX = 10, WARN_T = 2.4, CLOSE_T = 6, GUN_SHARE = 0.6, HIT_MIN = 8;      // health a second; s over your head; s until they have the range
  const FIRE = { shot: -99, who: null, from: -99, any: -99, bank: 0, at: 0, roll: 90017 };
  function roll() { FIRE.roll = (Math.imul(FIRE.roll, 1103515245) + 12345) & 0x7fffffff; return FIRE.roll / 0x7fffffff; }
  // (four seconds out of their sight and they must find the range again: whoever
  // moves from cover to cover gets the warning every time. The drone sees you all
  // the while, but it does not hold their rifles: it used to count, and nobody who
  // had once been found got a second warning.)
  function contact() { if (CLOCK - FIRE.any > 4) FIRE.from = CLOCK; FIRE.any = CLOCK; }
  // something chest high within an arm of you, on his side of you: he shoots at what sticks out
  const COV = { t: -99, x: 0, z: 0, L: [] };
  function behind(P, by) {
    if (!by || !by.pos || !CBZ.queryCollidersNear) return false; const d = hyp(by.pos.x, by.pos.z, P.pos.x, P.pos.z) || 1;
    if (CLOCK - COV.t > 0.25) { COV.t = CLOCK; const fy = (P.pos.y || 0), L = safe(function () { return CBZ.queryCollidersNear(P.pos.x, P.pos.z, 2.6, []); }, []) || []; COV.L = L.filter(function (c) { return c && (c.y1 == null || c.y1 > fy + (P.crouch ? 0.8 : 1.15)) && (c.y0 == null || c.y0 < fy + 0.8); }); }
    // (on the line to him, and a hand's breadth either side of it. A wall beside you is not between you)
    for (let k = -1; k <= 1; k++) { const a = Math.atan2(by.pos.x - P.pos.x, by.pos.z - P.pos.z) + k * 0.16; for (let r = 0.7; r <= Math.min(2.2, d); r += 0.5) { const x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r; for (let i = 0; i < COV.L.length; i++) { const c = COV.L[i]; if (c.minX != null && x > c.minX - 0.1 && x < c.maxX + 0.1 && z > c.minZ - 0.1 && z < c.maxZ + 0.1) return true; } } }
    return false;
  }
  function hit(dmg, imp, by) {
    const P = CBZ.player; if (!(dmg > 0) || !P || !P.pos) return dmg;
    if (imp && (imp.cause === "bomb" || imp.kind === "blast")) return Math.min(dmg, 95);
    const blind = !!(by && by.pos) && hyp(by.pos.x, by.pos.z, P.pos.x, P.pos.z) > seenFrom();      // he fires at a place, not at you
    if (!blind) contact(); if (by && by.pos && !by.air && !blind) { FIRE.shot = CLOCK; FIRE.who = by; }
    if (CBZ.wayOut && CBZ.wayOut.holding()) return 0;                      // your hands are up
    const t = CLOCK - FIRE.from, d = by && by.pos ? hyp(by.pos.x, by.pos.z, P.pos.x, P.pos.z) : 40, k = Math.max(0, Math.min(1, (t - WARN_T) / CLOSE_T)), sp = Math.abs(P.speed || 0);
    const cov = behind(P, by); FIRE.cov = (FIRE.cov || 0) + ((cov ? 1 : 0) - (FIRE.cov || 0)) * 0.12;      // how many of them have something in the way, of the last dozen rounds
    const max = FIRE_MAX * (sp > 4.5 ? 0.5 : sp > 2 ? 0.75 : P.crouch ? 0.85 : 1) * (1 - 0.8 * FIRE.cov);
    FIRE.bank = Math.min(18, FIRE.bank + Math.min(2, CLOCK - FIRE.at) * max); FIRE.at = CLOCK;
    if (t < WARN_T) return 0;
    const L = CBZ.lightAt ? safe(function () { return CBZ.lightAt(P.pos.x, P.pos.z); }, 1) : 1;
    const p = (0.05 + 0.2 * k) * (d > 180 ? 0.12 : d > 90 ? 0.5 : 1) * (sp > 4.5 ? 0.42 : sp > 2 ? 0.7 : 1) * (P.crouch ? 0.75 : 1) * (0.5 + 0.5 * L) * (cov ? 0.4 : 1) * (blind ? 0.25 : 1);
    if (roll() > p || FIRE.bank < HIT_MIN) return 0;
    // (the machine guns have their share of it and no more: they never miss for want of rounds)
    if (by && by.vehicle) { FIRE.gun = Math.min(18, (FIRE.gun || 0) + Math.min(2, CLOCK - (FIRE.gunAt || 0)) * max * GUN_SHARE); FIRE.gunAt = CLOCK; if (FIRE.gun < HIT_MIN) return 0; }
    const v = Math.min(FIRE.bank, by && by.vehicle ? FIRE.gun : 1e9, Math.min(dmg, by && by.vehicle ? 30 : 19) * (imp && imp.headshot ? 1.4 : 1)); if (by && by.vehicle) FIRE.gun -= v;
    FIRE.bank -= v; return v > 1 ? v : 0;
  }
  function saw(P, kind, by) {
    if (kind !== "air") contact(); SAW[kind] = CLOCK; last = { x: P.pos.x, z: P.pos.z, t: CLOCK, by: kind, who: by || null };
    g.cityLastKnown = { x: P.pos.x, z: P.pos.z, t: CBZ.now };
  }
  function sees(kind) { return on() && (kind ? CLOCK - SAW[kind] < HOLD : CLOCK - Math.max(SAW.ground, SAW.air) < HOLD); }

  /* IN THE DARK. How far off a soldier makes you out, by the light you stand in
     (systems/nightsight.js: lamps, headlights, their beams, the lamp in your own
     hand). By day, under a lamp, in any beam: as far as he can shoot. In a black
     street two dozen metres. And whoever fires is seen: the flash, for three seconds.
     The men who shoot ask this (city/armyrealm.js CW_YOU.seenR); they used to hit you
     at two in the morning in a black yard as at noon, with a lamp or without one. */
  let flashAt = -99, ears = false;
  function listen() {
    if (ears || typeof CBZ.cityAlarm !== "function") return; ears = true; const f = CBZ.cityAlarm;
    const w = function (x, z, r, loud, who) { const P = CBZ.player; if (loud >= 1.5 && P && P.pos && who && (who === P || (CBZ.city && who === CBZ.city.playerActor)) && hyp(x, z, P.pos.x, P.pos.z) < 3) flashAt = CLOCK; return f.apply(this, arguments); };
    for (const k in f) w[k] = f[k]; CBZ.cityAlarm = w;
  }
  function seenFrom() {
    const P = CBZ.player; if (!P || !P.pos || !CBZ.nightTrack || !((CBZ.nightAmount || 0) > 0.3)) return 1e9;
    const s = Math.max(0, Math.min(1, 2 * safe(function () { return CBZ.nightTrack(null, P.pos.x, P.pos.z); }, 1) - 1)); if (s > 0.97) return 1e9;
    return Math.max((12 + 230 * Math.pow(s, 1.8)) * (P.crouch ? 0.75 : Math.abs(P.speed || 0) > 5 ? 1.15 : 1), CLOCK - flashAt < 3 ? 150 : 0);
  }

  /* THE LIGHT, and the man who turns it. In it he has you and follows by hand: he goes by
     how fast he thinks you run and needs most of a second to see that you have turned. So
     whoever doubles back is out of it (ten metres across at sixty). Then it goes on the way
     you were going, comes back to where you were last SEEN and goes round that place in
     growing circles, to 46 m, at a walk. It used to know where you were for 1.2 s after
     nobody had you, which was always enough to have you again: nobody ever got away.
     Returns where it is pointed. (B0.inL: a light on the ground says itself who is in it,
     city/armylamps.js; one from the air goes by its spot.) */
  function beam(from, dt, B0) {
    const BEAM = B0 || AIRBEAM, P = CBZ.player, lk = g.cityLastKnown || (P && P.pos) || { x: 0, z: 0 };
    if (!BEAM.set) { BEAM.x = lk.x; BEAM.z = lk.z; BEAM.set = true; BEAM.vx = BEAM.vz = 0; BEAM.r = 4; BEAM.gone = 9; BEAM.px = null; }
    let wx = 0, wz = 0;
    if (P && P.pos && dt > 0) {
       if (BEAM.px != null) { wx = (P.pos.x - BEAM.px) / dt; wz = (P.pos.z - BEAM.pz) / dt; if (wx * wx + wz * wz > 3600) wx = wz = 0; } BEAM.px = P.pos.x; BEAM.pz = P.pos.z;
      const ex = P.pos.x - BEAM.x, ez = P.pos.z - BEAM.z, e = Math.hypot(ex, ez), inL = B0 ? !!BEAM.inL : e < BEAM_R && CLOCK - SAW.air < HOLD;
      if (inL) {
        const q = Math.min(1, dt / 0.9), k = e > 8 ? 2.2 : 0.6; BEAM.vx += (wx - BEAM.vx) * q; BEAM.vz += (wz - BEAM.vz) * q;
        BEAM.x += (BEAM.vx + ex * k) * dt; BEAM.z += (BEAM.vz + ez * k) * dt; BEAM.gone = 0; BEAM.on = true; return BEAM;
      }
    }
    let tx, tz, spd; BEAM.gone += dt; const v0x = BEAM.vx, v0z = BEAM.vz, told = !!last && last.t > CLOCK - HOLD && (!B0 || BEAM.gone > 1.1);      // (from the air it sees you beside its own light as well)
    if (!told && BEAM.gone < 1.1 && BEAM.vx * BEAM.vx + BEAM.vz * BEAM.vz > 4) { BEAM.x += BEAM.vx * dt; BEAM.z += BEAM.vz * dt; BEAM.r = 4; BEAM.a = Math.atan2(BEAM.vx, BEAM.vz); BEAM.on = true; return BEAM; }
    // (somebody else has you and calls it out: there, as fast as it turns)
    if (told) { const q = Math.min(1, dt / 0.9), ago = CLOCK - last.t; BEAM.vx += (wx - v0x) * q; BEAM.vz += (wz - v0z) * q; tx = last.x + BEAM.vx * ago; tz = last.z + BEAM.vz * ago; BEAM.r = 4; spd = 34 + (B0 ? 0 : Math.hypot(BEAM.vx, BEAM.vz)); }
    else { BEAM.r = Math.min(46, BEAM.r + dt * 1.1); BEAM.a += dt * Math.min(1.1, 9 / BEAM.r); tx = lk.x + Math.sin(BEAM.a) * BEAM.r; tz = lk.z + Math.cos(BEAM.a) * BEAM.r; spd = 12; }
    const dx = tx - BEAM.x, dz = tz - BEAM.z, d = Math.hypot(dx, dz), s = Math.min(d, spd * dt);
    if (d > 0.01) { BEAM.x += dx / d * s; BEAM.z += dz / d * s; }
    BEAM.on = true;
    return BEAM;
  }

  /* WHAT MAY SHOOT AT YOU FROM THE AIR, and how. Five stars are hard, they are not
     a sentence: a man on foot lost 1200 health to missiles in two minutes, before a
     soldier was within two kilometres (the films of 2026-12-22).
       first a voice    the loudspeaker, every time they find you anew
       then the gun     a short burst, the first one beside you, then one every few
                        seconds; less of it hits who runs or ducks
       missiles         at a car you sit in; at a man on foot only if he shot at it
                        and stands alone
     A roof, a crowd, the dark and your hands in the air stop all of it. */
  const SHIP = { army: ship("Gunship"), police: ship("Police helicopter") };
  const VOICE_T = 7, AGAIN_T = 15, GRUDGE_T = 30;      // s to do as you are told; s unseen and it calls again; s it stays angry
  function ship(name) { return { name: name, found: -99, had: -99, shot: -99, bursts: 0, calls: 0 }; }
  function of(w) { return SHIP[w] || SHIP.army; }
  function calm(A) { A.found = A.had = -99; A.bursts = A.calls = 0; }
  function seat() { const P = CBZ.player; return !!(P && (P.driving || P._vehicle || P._aircraft)); }
  function crowded(r, n) { const P = CBZ.player, L = CBZ.cityPeds || []; let k = 0; for (let i = 0; i < L.length && k < n; i++) { const q = L[i]; if (q && !q.dead && q.pos && !q._parked && hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) < r) k++; } return k >= n; }
  /* UP THERE NOBODY SHOUTS. A pilot was told to stop the car and get out, by a policeman (r45). In an aeroplane there is
     the radio: Fort Brandt says it once, the way it is said, and after that one hears them only when they let a missile go. */
  const RADIO = { told: false, fox: -99 };
  function flying() { if (suspect) return !!suspect.flight; const P = CBZ.player, c = P && P._aircraft; return !!(c && !c.onGround && !c.destroyed); }
  function radio(what) {
    const S = CBZ.speech; if (suspect || !S || !S.phone || !flying()) return;
    if (what === "fox") { if (CLOCK - RADIO.fox > 6) { RADIO.fox = CLOCK; safe(function () { return S.phone("Fox two.", { name: "Interceptor", secs: 1.6 }); }); } return; }
    if (RADIO.told) return; RADIO.told = true; safe(function () { return S.phone("This is Fort Brandt. Turn back and land, or we shoot.", { name: "Fort Brandt", secs: 4 }); });
  }
  function loud(A, at) {
    if (flying()) { radio("warn"); return; }
    const S = CBZ.speech, p = A === SHIP.police; if (!S || !S.say || !at) return;
    const line = A.calls ? (seat() ? "Stop the car!" : "There! Stay where you are!") : (p ? "Police! " : "") + (seat() ? "Stop the car and get out!" : p ? "Down on the ground! Hands out!" : "On the ground! Hands where we can see them!");
    A.calls++;
    safe(function () { return S.say({ name: A.name, pos: { x: at.x, y: at.y, z: at.z }, headY: 0 }, line, { secs: 3.6, ear: 320, force: true, important: true }); });
  }
  // this one has you in sight now (the police helicopter says so itself, city/police.js)
  function spot(who, at) { const A = of(who); if (CLOCK - A.had > AGAIN_T) { A.found = CLOCK; A.bursts = 0; loud(A, at); } A.had = CLOCK; }
  function airTick() { const h = gunship(); if (h && sees()) spot("army", h); }
  const air = {
    spot: spot,
    may: function (w, who) {
      const P = CBZ.player, A = of(who), police = A === SHIP.police; if (!P || P.dead || (CBZ.wayOut && CBZ.wayOut.holding())) return false;
      // (the police leave the shooting to the army where the army is)
      if (police ? w !== "gun" || !!gunship() || CLOCK - A.had > HOLD : !sees()) return false;
      if (P._aircraft) return true;                                            // (up there it is a fight like any other)
      const t = CLOCK - A.found, angry = CLOCK - A.shot < GRUDGE_T;
      if (w === "missile") return seat() ? t > (angry ? 2 : 5) : angry && t > 2 && !crowded(18, 1);
      return t > (angry ? 1.5 : VOICE_T) && (seat() || !crowded(7, 5));
    },
    // s until the next one
    gap: function (w, who) { const A = of(who), s = seat(), angry = CLOCK - A.shot < GRUDGE_T; if (w === "missile") return s ? 9 + roll() * 5 : 15 + roll() * 6; A.bursts++; return s || angry ? 1.3 + roll() : 3.4 + roll() * 2.2; },
    // how much of the gun's own chance to hit is left
    aim: function (who) { const P = CBZ.player, sp = Math.abs((P && P.speed) || 0); if (!of(who).bursts && !seat()) return 0; return (seat() ? 1 : sp > 4.5 ? 0.45 : sp > 2 ? 0.65 : 0.85) * (P && P.crouch ? 0.7 : 1); },
    shot: function (who) { const A = of(who); A.shot = CLOCK; if (CLOCK - A.found > AGAIN_T) A.found = CLOCK - 5; },
  };

  if (CBZ.onUpdate) CBZ.onUpdate(32.9, function (dt) {
    CLOCK += dt || 0;
    if (!on()) { BEAM.on = false; BEAM.set = false; calm(SHIP.army); calm(SHIP.police); RADIO.told = false; return; }
    listen(); if (CLOCK < nextT) return; nextT = CLOCK + LOOK_EVERY;
    const P = CBZ.player; if (!P || !P.pos || P.dead) return;
    const s = groundSees(P); if (s) saw(P, "ground", s);
    if (!RADIO.told && P._aircraft && sees("air")) radio("warn");
    const h = gunship(); if (h) { if (airSees(P, h)) saw(P, "air"); airTick(); } else BEAM.on = false;
  });
  // (city/wanted.js asks every eye there is; the clock on your stars starts over while one has you)
  if (CBZ.cityWantedEyes) CBZ.cityWantedEyes(function () { return sees(); });

  // ================================================================
  //  THE LEDGER — what a fort has, what is out, what is lost
  // ================================================================
  function day() { return safe(function () { return CBZ.worldDay() | 0; }, 0); }
  /* THE FORT IS THERE BEFORE IT IS BUILT. A phone draws Fort Brandt only when somebody comes near it (core/citystream.js),
     and until then there was no base in this file and so no army: five stars downtown brought nobody at all, and a
     General nobody to send (page, r46/hunt, "cols": []). The plan knows where its gate is. */
  let PLAN_B = null;
  function base() {
    const B = CBZ._militaryBase; if (B && B.gate) return B; if (CBZ.fortPlanBase) return CBZ.fortPlanBase;      // (gate, roads and stands, as they will be built)
    const w = !(CBZ.frontier && CBZ.frontier.on) && CBZ.worldPlan && CBZ.worldPlan.brandt; if (!w || !isFinite(w.gateX) || !isFinite(w.z)) return null;
    return PLAN_B || (PLAN_B = { gate: { x: w.gateX, z: w.z }, center: { x: isFinite(w.x) ? w.x : w.gateX - 240, z: w.z } });
  }
  /* THE FILES THEY COME IN are sent for at three stars, the heavy ones at four: at five nobody waits for them. */
  const WARM = [null, null, null, ["hmmwv", "jltv", "fmtv", "uh60_black_hawk", "mq9_reaper"], ["stryker_apc", "maxxpro_mrap", "m35_truck", "f35", "ah64_apache"], ["m1_abrams", "bradley_ifv"]]; let warmed = 2;
  function warm(stars) { const A = CBZ.army; if (!A || !A.loadUnits || !(stars > warmed) || stars < 3) return; const ids = WARM[warmed + 1]; warmed++; safe(function () { if (A.load) A.load(); const q = A.loadUnits(ids); if (q && q.then) q.then(function () {}, function () { warmed = Math.min(warmed, 2); }); }); }
  function bases() { const B = base(); return B ? [{ id: (CBZ.frontier && CBZ.frontier.on ? "frontier:" : "") + "fort-brandt", B: B, gate: B.gate,
    yard: yards(B)[0][0], yards: yards(B) }] : []; }
  /* WHERE A COLUMN FORMS UP: on the base's own roads (world/basekit.js), each with
     its way to the gate. Beside the motor pool; and when somebody looks in through
     the gate, in the lane behind it, or round the corner of that. */
  function yards(B) {
    const g0 = { x: B.gate.x, z: B.gate.z }, out = [], C = B.center || g0, R = B.plan && B.plan.roads;
    if (B.motorPool) out.push([{ x: B.motorPool.x, z: g0.z }, g0]);
    if (R && R.north) {
      const nx = C.x + (R.north.x0 + R.north.x1) / 2, n0 = R.north.z0, n1 = R.north.z1, j = { x: nx, z: g0.z };      // (it meets the gate road)
      out.push([{ x: nx, z: C.z + n1 + (n0 - n1) * 0.35 }, j, g0]); out.push([{ x: nx, z: C.z + n1 + (n0 - n1) * 0.7 }, j, g0]);
      if (R.cross) { const cz = C.z + (R.cross.z0 + R.cross.z1) / 2; out.push([{ x: nx - 60, z: cz }, { x: nx, z: cz }, j, g0]); }
    }
    return out.length ? out : [[g0]];
  }
  function store() { const w = g.cityWorld, host = w && w.version === 2 ? w : g; return host.armyLedger || (host.armyLedger = {}); }
  const SEATS = { hmmwv: 4, jltv: 4, maxxpro_mrap: 6, fmtv: 10, m35_truck: 10, stryker_apc: 9, bradley_ifv: 7, m1_abrams: 4 };
  const MEN = 140;                         // the fort's riflemen, all told
  const RESUPPLY = 3;                      // days until one lost vehicle is replaced
  function ledger(b) {
    b = b || bases()[0]; if (!b) return null;
    const S = store();
    let L = S[b.id];
    const F = CBZ.fortBrandtFleet, list = F && F.list ? safe(function () { return F.list(); }) : null;
    if (!L) L = S[b.id] = { have: {}, lost: {}, men: MEN, menLost: 0, day: day() };
    if (list && list.length && !L.counted) { L.have = {}; list.forEach(function (q) { if (SEATS[q.id]) L.have[q.id] = (L.have[q.id] || 0) + 1; }); L.counted = true; }
    if (list && list.length && !L.drones) L.drones = { have: list.filter(function (q) { return q.id === "mq9_reaper"; }).length, lost: 0 };      // (city/armydrone.js; they stand in the hangar and drive nowhere)
    if (list && list.length && !L.helis) L.helis = { have: list.filter(function (q) { return q.id === "uh60_black_hawk"; }).length, lost: 0 };      // (city/armylift.js)
    L.unavailable = {};
    for (const r of F?.records?.() || []) {
      const k = r.unitDef?.id || r.unitId;
      if (SEATS[k] && !r._armyOut && unavailable(r)) L.unavailable[k] = (L.unavailable[k] || 0) + 1;
    }
    L.out = {}; COLS.forEach(function (c) { if (c.base === b.id) for (const k in c.units) L.out[k] = (L.out[k] || 0) + c.units[k]; });
    // new ones arrive, slowly
    const d = day(); if (d - L.day >= RESUPPLY) { L.day = d; for (const k in L.lost) if (L.lost[k] > 0) { L.lost[k]--; break; } L.menLost = Math.max(0, L.menLost - 12); if (L.drones && L.drones.lost > 0) L.drones.lost--; if (L.helis && L.helis.lost > 0) L.helis.lost--; }
    return L;
  }
  function unavailable(r) {
    return r.destroyed || r.taken || r._aiActive || r._heldBy || r.fuse > 0 ||
      r._hatchOpen || r.group?.userData?.unitVeh?.dead;
  }
  function free(L, k) { return (L.have[k] || 0) - (L.unavailable[k] || 0) - (L.out[k] || 0) - (L.lost[k] || 0); }
  // Near the fort, reserve actual parked hulls and give their drivers
  // an approach to the near side. Outside streaming range the same muster
  // and road times run against the fort's planned inventory.
  function musterHull(r) {
    const roster = CBZ.militaryPersonnel?.() || CBZ.cityMilitaryPersonnel || [];
    let driver=null, best=Infinity;
    for (const p of roster) {
      if (!p?.pos || p.dead || p._milPilot || p._airPilot || p._npcAttached || p.inCar || p.ko>0) continue;
      const d=hyp(p.pos.x,p.pos.z,r.pos.x,r.pos.z);
      if(d<best){driver=p;best=d;}
    }
    const watched=!unseenAt(r.pos,40);
    if (!driver && watched) return false;
    if (!CBZ.cityClaimMilitaryVehicle?.(r,driver||{offscreen:true},true)) return false;
    r._armyOut=true;
    if (driver) {
      CBZ.baseDay?.release?.(driver);
      driver._milPilot=r;
      driver.rage=null;driver.targetActor=null;
      if(watched||!unseenAt(driver.pos,35)){
        const h=r.heading||0,dx=Math.cos(h),dz=-Math.sin(h);
        const side=((driver.pos.x-r.pos.x)*dx+(driver.pos.z-r.pos.z)*dz)>=0?1:-1;
        const gap=side*((r.colliderW||r.footW||2)*.5+.85);
        r._armyDoor={x:r.pos.x+dx*gap,z:r.pos.z+dz*gap};
        driver._milBoarding=driver._boardRun=true;
        driver.state="walk";driver.pause=0;
        driver.path=null;driver.finalGoal=null;
        driver.target?.set(r._armyDoor.x,0,r._armyDoor.z);
        return true;
      }
      driver.inCar=true;
      driver.state="pilot";
      if(driver.group)driver.group.visible=false;
    }
    conceal(r);
    return true;
  }
  function conceal(r){
    CBZ.cityDepartMilitaryVehicle?.(r);
    r._armyHidden=true;
    if (r.group) {
      CBZ.parkPack?.wake?.(r.group);
      r.group.visible=false;
    }
  }
  function releaseHull(r){
    const p=r._aiPilot;
    if(p?._milPilot===r){
      p._milPilot=null;p.inCar=false;p._milBoarding=p._boardRun=false;
      if(!p.dead){p.state="idle";p.pause=.3;if(p.group)p.group.visible=true;}
    }
    r._armyDoor=null;r._armyOut=false;r._armyHidden=false;
    CBZ.cityReleaseMilitaryVehicle?.(r,!!r.destroyed);
    if(!r.destroyed&&r.group)r.group.visible=true;
  }
  function stands() {
    const b=bases()[0], R=b&&CBZ.fortBrandtFleet?.records?.(); if(!R?.length)return;
    const L=ledger(b),gone={};
    for(const k in L.have)gone[k]=(L.out[k]||0)+(L.lost[k]||0);
    // Keep the reserved stand stable if a later streaming slice inserts
    // another model of the same type, or the player returns a stolen one.
    for(const r of R){
      if(!r?._armyOut)continue;
      const k=r.unitId||r.unitDef?.id;
      if(r.destroyed||r._aiPilot?.dead||!gone[k]){
        if(r._armyHidden && !unseenAt(r.pos,35)&&!r.destroyed)continue;
        releaseHull(r);continue;
      }
      gone[k]--;
      const p=r._aiPilot,a=r._armyDoor;
      if(a&&p?.pos){
        if(hyp(a.x,a.z,p.pos.x,p.pos.z)>2.2){
          p.target?.set(a.x,0,a.z);p.state="walk";p.pause=0;continue;
        }
        p._boardRun=p._milBoarding=false;p.inCar=true;p.state="pilot";r._armyDoor=null;
        if(p.group)p.group.visible=false;
      }
      if(!r._armyHidden&&unseenAt(r.pos,30))conceal(r);
    }
    for(const r of R){
      const k=r?.unitId||r?.unitDef?.id;
      if(gone[k]>0&&!r._armyOut&&!unavailable(r)&&musterHull(r))gone[k]--;
    }
  }
  // Never send a second copy while a visible crew is still crossing
  // the apron. A crew unable to reach a vehicle stands down.
  function readyToLeave(c) {
    const R=CBZ.fortBrandtFleet?.records?.()||[];
    if(!R.length)return true;
    const L=ledger();
    for(const k in c.units){
      if(free(L,k)<0)return false;
      const bays=R.filter(r=>r.unitId===k);
      if(bays.length&&bays.filter(r=>r._armyOut&&r._armyHidden).length<c.units[k])return false;
    }
    return true;
  }

  // ================================================================
  //  THE COLUMNS
  // ================================================================
  const COLS = [];
  const WAVES = [[["m1_abrams", "bradley_ifv", "hmmwv"], ["jltv", "hmmwv"], ["fmtv", "m35_truck"]], [["stryker_apc", "maxxpro_mrap"], ["hmmwv", "jltv", "maxxpro_mrap"]], [["m1_abrams", "bradley_ifv"], ["jltv", "maxxpro_mrap", "hmmwv"]], [["bradley_ifv", "stryker_apc"], ["fmtv", "m35_truck"]]];
  const WAVE_EVERY = 70, MUSTER = 14;      // s
  const CLOSE = 130, SHY_T = 9, STUCK_T = 7;      // m, s, s
  const V = 20;                            // m/s: 70 km/h, the column's own speed on the road
  let seq = 0, waveT = 0, wave = 0, quietT = 0, standT = 0;
  function phone() { return CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice; }
  function NEAR() { return 330; }                       // (a phone had 250, and a column that came into being there did so before your eyes)
  // (a phone: 26 with up to eight police beside you. At 20 four men got out of three trucks, the other eight were the crews)
  function CAP() { return phone() ? 26 : 44; }
  function path(a, b) {
    const kit = CBZ.motorcade && CBZ.motorcade.kit, RG = CBZ.roadGraph, R = kit && kit.roadRoute ? safe(function () { return kit.roadRoute(a, b); }) : null;
    if (!R || !R.pts || R.pts.length < 2 || !RG || !RG.path) return null;
    const P = safe(function () { return RG.path(R.pts, R.radii && R.radii.length === R.pts.length ? R.radii : R.pts.map(function () { return 8; })); });
    return P && P.len > 1 ? { len: P.len, at: function (s) { return RG.pathAt(P, Math.max(0, Math.min(P.len, s))); } } : null;
  }
  // out through the gate first, then the road
  function gated(b, to, Y) {
    const P = path(b.gate, to); if (!P || Y.length < 2) return P;
    const seg = []; let L = 0;
    for (let i = 1; i < Y.length; i++) { const p = Y[i - 1], q = Y[i], l = hyp(p.x, p.z, q.x, q.z); if (l < 0.5) continue; seg.push({ s: L, l: l, p: p, q: q, h: Math.atan2(q.x - p.x, q.z - p.z) }); L += l; }
    if (L < 4) return P;
    return { len: L + P.len, at: function (s) {
      if (s >= L) return P.at(s - L); s = Math.max(0, s); let k = 0; while (k < seg.length - 1 && s > seg[k].s + seg[k].l) k++;
      const e = seg[k], f = Math.min(1, (s - e.s) / e.l); return { x: e.p.x + (e.q.x - e.p.x) * f, z: e.p.z + (e.q.z - e.p.z) * f, h: e.h };
    } };
  }
  // the first of them nobody can see; when he sees them all (he is in there with them), the furthest from him
  function formUp(c) {
    const b = bases().filter(function (q) { return q.id === c.base; })[0], Y = b && b.yards; if (!Y) return null;
    let far = null, fd = -1; for (let i = 0; i < Y.length; i++) { const p = Y[i][0]; if (unseenAt(p)) return Y[i]; const d = dYou(p.x, p.z); if (d > fd) { fd = d; far = Y[i]; } }
    return c.t > MUSTER + 12 ? far : null;
  }
  let suspect = null;
  function goal() { if (suspect) return {x:suspect.x,z:suspect.z}; const lk = g.cityLastKnown, P = CBZ.player; return lk && isFinite(lk.x) ? { x: lk.x, z: lk.z } : P && P.pos ? { x: P.pos.x, z: P.pos.z } : null; }
  const JOB = ["hunt", "ring", "hold", "hunt"];
  // the crossings and bridges round a place: where a man on the run has to come by
  function crossings(c, near, far) {
    near = near || 110; far = far || 300;
    const A = (CBZ.city && CBZ.city.arena) || {}, R = A.roads || [], V = [], H = [], out = [];
    for (let i = 0; i < R.length; i++) {
      const r = R[i]; if (!r || !isFinite(r.x)) continue; const half = (r.len || 0) / 2;
      if (/bridge/i.test(String(r.name || "") + (r.kind || "")) && hyp(r.x, r.z, c.x, c.z) < 520) out.push({ x: r.x, z: r.z, bridge: true });
      if (r.vertical ? Math.abs(r.x - c.x) < 310 && Math.abs(r.z - c.z) < half + 310 : Math.abs(r.z - c.z) < 310 && Math.abs(r.x - c.x) < half + 310) (r.vertical ? V : H).push(r);
    }
    for (let i = 0; i < V.length; i++) for (let k = 0; k < H.length; k++) {
      const v = V[i], h = H[k]; if (Math.abs(h.z - v.z) > (v.len || 0) / 2 + 8 || Math.abs(v.x - h.x) > (h.len || 0) / 2 + 8) continue;
      const d = hyp(v.x, h.z, c.x, c.z); if (d > near && d < far) out.push({ x: v.x, z: h.z });
    }
    return out;
  }
  // the one that closes most: far from where the others stand, near to where you were going
  function post(c, at) {
    const L = crossings(at), P = CBZ.player, vx = P ? (P.vx || 0) : 0, vz = P ? (P.vz || 0) : 0, sp = Math.hypot(vx, vz); let best = null, bs = -1e9;
    for (let i = 0; i < L.length; i++) {
      const q = L[i], d = hyp(q.x, q.z, at.x, at.z); let s = -Math.abs(d - 190) * 0.2 + (q.bridge ? 60 : 0) - hyp(q.x, q.z, c.x, c.z) * 0.02;
      if (sp > 2) s += ((q.x - at.x) * vx + (q.z - at.z) * vz) / (d * sp) * 45;
      for (let k = 0; k < COLS.length; k++) if (COLS[k] !== c && COLS[k].post) { const o = COLS[k].post; s -= Math.max(0, 260 - hyp(o.x, o.z, q.x, q.z)) * 0.6; }
      if (s > bs) { bs = s; best = q; }
    }
    return best;
  }
  function goalOf(c) {
    const to = goal(); if (!to || c.job === "hunt") return to;
    // they hold what they hold until you are somewhere else altogether
    if (!c.post || hyp(c.post.x, c.post.z, to.x, to.z) > 360) c.post = post(c, to) || c.post;
    return c.post || to;
  }
  function dYou(x, z) { const P = suspect?.actor || CBZ.player; return P && P.pos ? hyp(P.pos.x, P.pos.z, x, z) : 1e9; }
  const HEAVY = { m1_abrams: 1, bradley_ifv: 1 };
  function sendQuarry(Q) {
    const b = bases()[0], L = b && ledger(b), q = goal(), units = {}; if (!L || !q || !Q.from) return false; let n = 0, men = 0;
    for (const k of ["hmmwv", "jltv", "hmmwv", "jltv"]) if (n < 2 && (!L.counted || free(L, k) - (units[k] || 0) > 0)) { units[k] = (units[k] || 0) + 1; n++; men += SEATS[k]; } if (!n) return false;
    const c = { id: ++seq, base: b.id, home: { x: Q.from.x, z: Q.from.z }, units: units, n: n, men: men, state: "road", t: 0, x: Q.from.x, z: Q.from.z, goal: q, path: null, s: 0, F: null, force: 0, seenAt: -99, wave: wave, job: wave % 2 ? "ring" : "hunt", q: { side: Q.side } };
    if (!setPath(c, goalOf(c) || q)) { const L2 = crossings(q, 50, 260), o = L2.length && L2[seq % L2.length]; if (!o || !setPath(c, o)) return false; c.goal = o; }        // (he was last seen at that very gate: the streets round it)
    COLS.push(c); wave++; stands(); return true;
  }
  // its men and vehicles are files that come when somebody asks: with the order, not when it is there (they stood up before you, late)
  function fetch() { const A = CBZ.army; if (!A) return; if (A.load) safe(function () { const q = A.load(); if (q && q.catch) q.catch(function () {}); }); if (A.loadUnits) safe(function () { const q = A.loadUnits(Object.keys(SEATS).filter(function (k) { return COLS.some(function (c) { return c.units[k] > 0; }); })); if (q && q.catch) q.catch(function () {}); }); }
  function send() {
    const Q = !suspect && (g.wanted | 0) < 5 && quarry(); if (Q) return sendQuarry(Q);
    const b = bases()[0], L = b && ledger(b); if (!L || !L.counted) return false;
    // WHAT THE FORT HAS LEFT (city/basestores.js: somebody burnt its tanks, or emptied its bunkers): no fuel, no column;
    // half the fuel, half the hulls; and no armour goes out without a shell to fire
    const S = CBZ.fortStores, fuel = S ? S.fuel() : 1, ammo = S ? S.ammo() : 1; if (!(fuel > 0)) return false;
    const can = function (k) { return ammo > 0 || !HEAVY[k]; };
    const units = {}; let men = 0, n = 0;
    // this wave's vehicles, or what is left that is like them; the later the wave the heavier
    for (let w = Math.min(wave, WAVES.length - 1); w >= 0 && !n; w--) WAVES[w].forEach(function (alt) { for (let i = 0; i < alt.length; i++) if (can(alt[i]) && free(L, alt[i]) - (units[alt[i]] || 0) > 0) { units[alt[i]] = (units[alt[i]] || 0) + 1; men += SEATS[alt[i]]; n++; return; } });
    if (!n) for (const k in L.have) if (can(k) && free(L, k) > 0) { units[k] = 1; men = SEATS[k]; n = 1; break; }
    for (const most = Math.ceil(n * fuel); n > most;) { const k = Object.keys(units).filter(function (u) { return units[u] > 0; }).pop(); if (--units[k] <= 0) delete units[k]; men -= SEATS[k]; n--; }
    men = Math.min(men, L.men - L.menLost - COLS.reduce(function (a, c) { return a + c.men; }, 0));
    if (!n || men < 3) return false;
    const q = goal(); if (!q) return false;
    COLS.push({ id: ++seq, base: b.id, home: { x: b.gate.x, z: b.gate.z }, units: units, n: n, men: men, state: "muster", t: 0, x: b.yard.x, z: b.yard.z, goal: q, path: null, s: 0, F: null, force: 0, seenAt: -99, wave: wave, job: JOB[Math.min(wave, JOB.length - 1)], post: null, spots: null });
    wave++; stands();
    return true;
  }
  /* MEN WHO COME ANOTHER WAY (city/armylift.js: out of a helicopter): from here on
     a squad like any other, on the same book, with no vehicle of its own. */
  function room() { return CAP() - Math.min(8, policeNear()) - realMen(); }
  function drop(base, at, men, face) {
    const b = bases().filter(function (q) { return q.id === base; })[0], A = CBZ.army, to = goal(); men = Math.min(men, room()); if (!b || !A || !A.spawnForce || !to || men < 3) return 0;
    const h = face ? Math.atan2(face.x - at.x, face.z - at.z) : Math.atan2(to.x - at.x, to.z - at.z);
    const F = safe(function () { return A.spawnForce({ side: "republic", nation: "republic", hostile: "wanted", stars: 2, name: "Fort Brandt squad " + (seq + 1), units: ["men*" + men], training: "elite", gun: "carbine", at: { x: at.x, z: at.z }, heading: h, order: { type: "hold", at: { x: at.x, z: at.z } } }); }); if (!F) return 0;
    COLS.push({ id: ++seq, base: b.id, home: { x: b.gate.x, z: b.gate.z }, units: {}, n: 0, n0: 0, men: men, men0: men, alive: men, spawned: men, state: "there", t: 0, x: at.x, z: at.z, goal: to, path: null, s: 0, F: F, force: 0, seenAt: -99, wave: wave, job: "hunt", post: null, spots: null, order: "hold", lift: true, stillT: 0, done: false });
    return men;
  }
  // s until the first truck is there
  function eta() { let t = 1e9; for (let i = 0; i < COLS.length; i++) { const c = COLS[i]; if (c.lift || c.state === "home" || c.state === "dead") continue; if (c.F || c.state === "there" || c.state === "unload") return 0; t = Math.min(t, c.path ? (c.path.len - c.s) / V : (safe(function () { const b = bases()[0], q = goal(), p = b && q && path(b.gate, q); return p ? p.len / V : 0; }, 0) || 0) + Math.max(0, MUSTER - c.t)); } return t; }
  /* WHERE A HELICOPTER CAN COME DOWN: a crossing near the place where you do not see
     it, with room for its rotor (8.2 m) and nothing standing in it. Between tall
     houses there may be none: then it hovers over the roofs of the nearest one, low
     enough for a rope (the page, 2026-12-22: it went round for 24 s and flew home). */
  const ROTOR = 8.6, ROPE = 45;            // m
  function landing() {
    const to = goal(); if (!to) return null; const L = crossings(to, 78, 250), AS = CBZ.airspace; let best = null, bs = 1e9, rope = null, rs = 1e9;
    for (let i = 0; i < L.length; i++) {
      const q = L[i], d = dYou(q.x, q.z); if (q.bridge || d < 70 || (d >= bs && best) || !unseenAt(q, 60)) continue;
      const y = AS && AS.terrainAt ? safe(function () { return AS.terrainAt(q.x, q.z); }, 0) || 0 : 0, top = AS && AS.topNear ? (safe(function () { return AS.topNear(q.x, q.z, ROTOR); }, 0) || 0) - y : 0;
      if (top <= 4) { bs = d; best = { x: q.x, z: q.z }; continue; }
      if (top + 6 <= ROPE && d + top * 2 < rs) { rs = d + top * 2; rope = { x: q.x, z: q.z, hover: y + Math.max(16, top + 6) }; }
    }
    return best || rope;
  }
  /* THE FIRST OF ITS KIND TAKES LONG TO MAKE (its paint, its plates: a tenth to a third of a second here, a phone four
     times that), and all of them were made in the one frame in which the column came into sight: the picture stood
     still as the army arrived. Now one kind a second, while they are still on the road; what comes into sight is then
     put together out of what is there. */
  const MADE = {}; let makeT = 0;
  function ahead() {
    const M = CBZ.milModels; if (!M || !M.build || !M.has || CLOCK < makeT) return;
    for (let i = 0; i < COLS.length; i++) { const c = COLS[i]; if (c.F || c.state === "home") continue; for (const k in c.units) if (c.units[k] > 0 && !MADE[k] && M.has(k)) { MADE[k] = 1; makeT = CLOCK + 1.1; if (M.prepare && CBZ.inPieces) CBZ.inPieces(M.prepare(k, { seed: 3 }), { name: "the army's " + k }); else safe(function () { M.build(k, { seed: 3 }); }); return; } }
  }
  function list(units) { return Object.keys(units).filter(function (k) { return units[k] > 0; }).map(function (k) { return k + "*" + units[k]; }); }
  function setPath(c, to, Y) { const b = Y && bases().filter(function (q) { return q.id === c.base; })[0], p = b ? gated(b, to, Y) : path({ x: c.x, z: c.z }, to); if (!p) return false; c.path = p; c.s = 0; c.goal = { x: to.x, z: to.z }; return true; }
  // the road that is left. They stop SHORT of the place: nobody drives up to the
  // man he hunts, and a ring of soldiers round one man shoots its own (seen in the
  // real sim: one down in front of you with their bullet in him)
  const SHORT = 45, APART = 26, GAP = 11;  // m; GAP: between two of its vehicles, bumper to bumper
  function rest(c, all) {
    const out = [], st = 26, end = Math.max(c.s + 6, c.path.len - (all ? 0 : SHORT));
    for (let s = c.s + st; s < end; s += st) { const q = c.path.at(s); out.push({ x: q.x, z: q.z }); }
    const e = c.path.at(end); out.push({ x: e.x, z: e.z }); return out;
  }
  function places(to, c) {
    const P = CBZ.player, a0 = Math.atan2(to.x - c.x, to.z - c.z), L = [{ x: to.x, z: to.z }], T = [[0, 34], [1.1, 32], [-1.1, 32], [0.45, 62], [-0.45, 62], [Math.PI, 30]], G = CBZ.navGrid;
    for (let i = 0; i < T.length; i++) { const x = to.x + Math.sin(a0 + T[i][0]) * T[i][1], z = to.z + Math.cos(a0 + T[i][0]) * T[i][1]; if (P && G && G.ready && safe(function () { return G.ready() && G.inWindow(x, z) && !G.standable(x, z); }, false)) continue; L.push({ x: x, z: z }); }
    return { x: to.x, z: to.z, L: L, i: 0, t: 0 };
  }
  /* WHILE THEY SEE YOU THEY COME. Half of them run while the other half fires, then
     the other way round, down to KEEP metres; from there one half goes round your
     side; the vehicles stay behind and shoot past them ("press",
     battle/ai/orders.js). They used to be told to HOLD the moment they saw you: a
     row of men across the road, 66 m off, 3.8 m apart, for as long as you liked.
     WHEN THEY LOSE YOU they go to where you were. */
  const KEEP = 26;                         // m
  function press(c, to) { return { type: "press", at: { x: to.x, z: to.z }, keep: KEEP, hull: { type: "hold", at: c.line, face: to } }; }
  /* AND YOU HEAR THEM. Whoever runs says so, whoever goes round your side says which
     side, and a man falls and somebody calls it. Read off what the squad is doing
     (battle/core/tactics.js, on every man: m.sqd, or m.does), never a line that is not true. */
  const CALLS = { go: ["Moving!", "Go, go!", "Cover me!"], stay: ["Covering!", "I have him. Go!"], right: ["Round the right!"], left: ["Round the left!"], round: ["Round the side!"], down: ["Get down!", "Stay down!"], man: ["Man down!"], lost: ["Where is he?", "I lost him."], there: ["There he is!", "Contact, front!"], look: ["Check that corner.", "Slowly. He is here."] };
  let callN = 0;
  function voices(c, dt) {
    const S = CBZ.speech, P = CBZ.player; if (!S || !S.say || !P || !P.pos || !c.F) return;
    const L = CBZ.cityArmy || [], V = c.voice || (c.voice = { t: 0, said: {}, men: 0, tk: {} }); V.t -= dt; let key = null, who = null, n = 0;
    const o = c.F.rf && c.F.rf.order, sq = function (m) { return m.sqd || m.does; }, team = function (m) { return m.sqd ? m.ft : m.does.ft; }, ours = function (m) { return m && !m.dead && !m.downed && o && sq(m) && (m.force === c.F.rf || (m.order && m.order.t === o.t)); }, seen = {};
    const near = function (ok) { let b = null, bd = 85; for (let i = 0; i < L.length; i++) { const m = L[i]; if (!ours(m) || !ok(m)) continue; const d = dYou(m.pos.x, m.pos.z); if (d < bd) { bd = d; b = m; } } return b; }, any = function () { return true; };
    for (let i = 0; i < L.length; i++) {
      const m = L[i]; if (!ours(m)) continue; n++; const q = sq(m); if (seen[q.key]) continue; seen[q.key] = 1;
      const k = q.task + (q.task === "bound" ? q.mover : ""), was = V.tk[q.key]; if (k === was) continue; V.tk[q.key] = k;
      if (q.task === "bound") { key = callN & 1 ? "stay" : "go"; who = near(function (w) { return sq(w).key === q.key && (key === "go") === (team(w) === q.mover); }); }
      else if (q.task === "flank") { key = !q.flankSide ? "round" : q.flankSide > 0 ? "right" : "left"; who = near(function (w) { return sq(w).key === q.key && team(w) === (q.flankSide ? 1 : q.mover); }); }
      else if (q.task === "pinned") { key = "down"; who = near(function (w) { return sq(w).key === q.key; }); }
    }
    if (n && c.alive < (V.men || 0)) { key = "man"; who = near(any); } V.men = c.alive;
    const have = sees("ground"); if (V.have !== undefined && have !== V.have) { key = have ? "there" : "lost"; who = near(any); } else if (!key && !have && n && CLOCK - (V.lookT || 0) > 11) { V.lookT = CLOCK; key = "look"; who = near(any); } V.have = have;
    if (!key || !who || V.t > 0 || CLOCK - (V.said[key] == null ? -99 : V.said[key]) < (key === "go" || key === "stay" ? 5 : 8)) return;
    V.t = 2.2; V.said[key] = CLOCK; const A = CALLS[key], line = key === "stay" && !have ? A[callN++ && 0] : A[callN++ % A.length];      // ("I have him" is only said by somebody who has)
    safe(function () { return S.say(who, line, { secs: 1.8, ear: 95 }); });
  }
  function engage(c, to, dt) {
    c.tellT = (c.tellT || 0) - dt; if (c.tellT > 0) return;
    // the ring and the armour stay where they are, whoever else sees you: they are
    // there for when you come by
    if (c.job !== "hunt" && dYou(c.x, c.z) > 95) { const p = goalOf(c) || to; c.line = null; tellReal(c, { type: "hold", at: p, face: to }); c.tellT = 3; return; }
    // (seen a moment ago counts: they form up first, and do not run at you out of the truck)
    if ((suspect ? groundSees(suspect.actor) : sees()) || CLOCK - Math.max(SAW.ground, SAW.air) < 5 || (c.t < 7 && g.cityLastKnown && CBZ.now - (g.cityLastKnown.t || 0) < 12000)) {
      if (c.line && hyp(c.line.x, c.line.z, to.x, to.z) < 70 && hyp(c.line.x, c.line.z, to.x, to.z) > 14) { tellReal(c, press(c, to)); return; }
      const dx = c.x - to.x, dz = c.z - to.z, d = Math.hypot(dx, dz), a = d > 8 ? Math.atan2(dx, dz) : c.path ? c.path.at(c.path.len - SHORT).h + Math.PI : 0;
      c.line = { x: to.x + Math.sin(a) * Math.min(Math.max(d, APART), 48), z: to.z + Math.cos(a) * Math.min(Math.max(d, APART), 48) };
      tellReal(c, press(c, to));
    } else {
      c.line = null;
      if (c.job !== "hunt") { const p = goalOf(c) || to; tellReal(c, { type: "hold", at: p, face: to }); }
      else {
        // the place first, then the places round it
        if (!c.spots || hyp(c.spots.x, c.spots.z, to.x, to.z) > 20) c.spots = places(to, c);
        const S = c.spots, q = S.L[S.i % S.L.length];
        if (hyp(c.x, c.z, q.x, q.z) < 13 || (S.t += 3) > 21) { S.t = 0; S.i++; }
        const n = S.L[S.i % S.L.length]; tellReal(c, { type: "press", at: n, keep: 6, hull: { type: "attack", at: n } });
      }
    }
    c.tellT = 3;
  }

  // ---- near you: real soldiers, real vehicles --------------------------------------
  function policeNear() { const L = CBZ.cityCops || []; let n = 0; for (let i = 0; i < L.length; i++) { const p = L[i]; if (p && !p.dead && p.pos && !p.ambient && dYou(p.pos.x, p.pos.z) < 160) n++; } return n; }
  function realMen() { let n = 0; for (let i = 0; i < COLS.length; i++) if (COLS[i].F) n += COLS[i].alive; return n; }
  function makeReal(c) {
    const A = CBZ.army; if (!A || !A.spawnForce) return false;
    const room = CAP() - Math.min(8, policeNear()) - realMen(), men = Math.min(c.men, room); if (men < 3) return false;
    const q = c.path.at(c.s);
    // (in a line ON the road, closed up, the first of them where the column is: set down in a heap round this
    // point they stood on both sides of the road, on a causeway in its railing)
    const s0 = Math.max(0, c.s - (c.n - 1) * (GAP + 7) - 10), q0 = c.path.at(s0);
    const F = safe(function () { return A.spawnForce(Object.assign(flag(c.q), { name: (c.q ? "the General's column " : "Fort Brandt column ") + c.id, units: list(c.units).concat(["men*" + men]), training: "elite", gun: "carbine", at: { x: q.x, z: q.z }, heading: q.h,
      order: { type: "route", route: rest({ s: s0, path: c.path }), stage: "road", from: { x: q0.x, z: q0.z }, gap: GAP, dismount: true, hunt: true } })); });
    if (!F) return false;
    c.F = F; c.n0 = c.n; c.alive = c.spawned = men; c.men0 = c.men; c.done = false; c.lastX = null; c.stillT = 0; c.order = "route";
    return true;
  }
  /* what the army says of it: who is left, where they are. `men` is every man
     still standing, the ones in the hulls too (armyrealm.js cwBook). */
  function readReal(c) {
    const st = safe(function () { return CBZ.army.status(c.F); }); if (!st) return;
    if (st.gone) { c.F = null; return; }
    if (!st.ready) return;
    if (isFinite(st.x)) { c.x = st.x; c.z = st.z; }
    const L = ledger(), hulls = Math.min(c.n, st.vehicles);
    if (hulls < c.n) {
      // which ones: the light ones die first, and whoever still sat in them with them
      let k = c.n - hulls; const order = Object.keys(c.units).sort(function (a, b) { return SEATS[a] - SEATS[b]; });
      for (let i = 0; i < order.length && k > 0; i++) while (k > 0 && c.units[order[i]] > 0) { c.units[order[i]]--; k--; if (L) L.lost[order[i]] = (L.lost[order[i]] || 0) + 1; }
      c.n = hulls;
    }
    c.alive = Math.min(c.alive, st.men);
    const men = Math.min(c.men, Math.round(c.men0 * (c.spawned ? c.alive / c.spawned : 1)));
    if (men < c.men) { if (L) L.menLost += c.men - men; c.men = men; }
    if (hulls <= 0 && st.men <= 0) { if (L) L.menLost += c.men; c.men = 0; c.alive = 0; c.state = "dead"; }
  }
  function unreal(c) { if (c.F) safe(function () { CBZ.army.disband(c.F); }); c.F = null; c.order = null; }
  function tellReal(c, o) { if (!c.F) return; const k = o.type + ":" + (o.at ? Math.round(o.at.x / 12) + "," + Math.round(o.at.z / 12) : (o.route || []).length); if (c.order === k) return; c.order = k; safe(function () { CBZ.army.orderForce(c.F, o); }); }

  function stepCol(c, dt) {
    c.t += dt;
    if (c.F) readReal(c);
    if (c.state === "dead") { unreal(c); return false; }
    if (c.state === "muster") { if (c.t < MUSTER) return true; if(!c.q&&!readyToLeave(c))return c.t<MUSTER+60; const Y = formUp(c); if (!Y) return true; const to = goalOf(c) || c.goal; if (!setPath(c, to, Y)) return c.t < MUSTER + 60; c.x = Y[0].x; c.z = Y[0].z; c.state = "road"; c.t = 0; return true; }
    const d = dYou(c.x, c.z);
    if (c.state === "home") {
      if (c.F && d > NEAR() + 60 && (d > NEAR() + 220 || unseenAt(c))) { unreal(c); if (!setPath(c, c.home)) return false; }
      if (c.F) return true;
      c.s += V * dt; const q = c.path.at(c.s); c.x = q.x; c.z = q.z;
      return c.s < c.path.len - 1;                             // (in its place again: the ledger counts it as standing there)
    }
    if (c.state === "road") {
      if (!c.F) {
        /* NEVER A NUMBER AT YOUR FEET. Near you it becomes real where you do not see
           it happen. Keep your eyes on that road and it waits, not closer than
           CLOSE, and after SHY_T it is real all the same: far off, and there (the
           first film: 18 men as a row of numbers 13 m from you, for ever). */
        const near = d < NEAR(); c.shy = near ? (c.shy || 0) + dt : 0;
        if (!(near && d < CLOSE)) c.s = Math.min(c.path.len, c.s + V * dt); const q = c.path.at(c.s); c.x = q.x; c.z = q.z;
        // you were seen somewhere else meanwhile: they turn off for it
        if ((c.turnT = (c.turnT || 0) + dt) > 6 && !flying()) { c.turnT = 0; const to = goalOf(c); if (to && hyp(to.x, to.z, c.goal.x, c.goal.z) > 110) setPath(c, to); }
        // (at the edge of it at once: three hundred metres off a truck is a dozen points. Only one that is nearer already waits until you look away)
        if (near && (d > NEAR() * 0.88 || unseenAt(q) || c.shy > SHY_T)) makeReal(c);
        if (c.s >= c.path.len - 1) { if (!c.F && d >= NEAR()) { c.state = "there"; c.t = 0; } else if (!c.F && (unseenAt(c) || c.shy > SHY_T)) makeReal(c); }
      } else {
        /* THE LAST OF THE ROAD. A column that is fired on drives THROUGH
           (systems/convoy.js "push": it waits to be past the ambush). You are what
           it came for: at the end of its road it stood there with everybody
           aboard, for ever (seen in the real sim). When it stops near you, or is
           near enough, they get out. */
        const mv = c.lastX == null ? 9 : hyp(c.x, c.z, c.lastX, c.lastZ); c.lastX = c.x; c.lastZ = c.z;
        c.stillT = mv < 0.25 * dt * 4 && c.t > 4 ? (c.stillT || 0) + dt : 0;
        // (fired on from far off a column halts and turns to face it: STUCK_T later they come on foot)
        if (c.done || d < SHORT - 12 || (c.stillT > 1.2 && d < 130) || c.stillT > STUCK_T) { unload(c); c.state = "unload"; c.t = 0; }
      }
      return true;
    }
    if (c.state === "unload") { if (c.t > 3) { c.state = "there"; c.t = 0; } return true; }
    if (c.state === "there") {
      if (c.F) { if (d > NEAR() + 170 && (d > NEAR() + 320 || unseenAt(c))) unreal(c); else { const to = goal(); if (to) engage(c, to, dt); voices(c, dt); } }
      else if (d < NEAR() && unseenAt(c)) { c.path = path(c, goalOf(c) || c) || c.path; c.s = 0; if (c.path) makeReal(c); }
      else { const to = goalOf(c); if (to && hyp(to.x, to.z, c.x, c.z) > 110 && setPath(c, to)) c.state = "road"; }
      return true;
    }
    return true;
  }
  function unload(c) { const cv = c.F && c.F.driver && c.F.driver.convoy; if (cv && CBZ.convoy && CBZ.convoy.order) safe(function () { CBZ.convoy.order(cv, { kind: "dismount" }); }); }
  function unseenAt(q, near) { return !CBZ.leave || !CBZ.leave.unseen || !!safe(function () { return CBZ.leave.unseen({ x: q.x, y: 0, z: q.z }, { minDistance: near || 45 }); }, false); }
  // your stars are gone: back to the fort
  function goHome(c) {
    if (c.state === "home") return true; if (c.state === "muster") return false;
    c.state = "home"; c.t = 0; const p = path({ x: c.x, z: c.z }, c.home); if (!p) { unreal(c); return false; }
    c.path = p; c.s = 0; if (c.F) { c.order = null; tellReal(c, { type: "route", route: rest(c, true), dismount: false }); }
    return true;
  }
  let hooked = false;
  function hook() {
    if (hooked || !CBZ.army || !CBZ.army.on) return; hooked = true;
    CBZ.army.on(function (e) { if (e && e.type === "route-done") for (let i = 0; i < COLS.length; i++) if (COLS[i].F && COLS[i].F.id === e.force) COLS[i].done = true; });
  }
  // SEEN BY SOMEBODY: by you, or by people in the street they drive down. A phone's
  // map shows a column then, and for a while after
  function look(c) {
    if (c.state === "muster") return;
    const L = CBZ.cityPeds || []; let n = c.F && dYou(c.x, c.z) < 260 && !(CBZ.clearLineOfFire && !safe(function () { const P = CBZ.player; return CBZ.clearLineOfFire(P.pos.x, (P.pos.y || 0) + 1.6, P.pos.z, c.x, 2.2, c.z); }, true));
    for (let i = 0; i < L.length && !n; i++) { const q = L[i]; if (q && !q.dead && q.pos && hyp(q.pos.x, q.pos.z, c.x, c.z) < 90) n = true; }
    if (n) { c.seenAt = CLOCK; c.seenX = c.x; c.seenZ = c.z; }
  }
  /* SOLDIERS IN YOUR STREET. Whoever is not in this gets out of their way, a few
     times, from the front of the column; it is nobody's crime (no offender). And
     where the army is the police turn their sirens off: it is quiet, and you hear
     engines. */
  let clearT = 0;
  function streets(dt) {
    if ((clearT -= dt) > 0) return; clearT = 3;
    for (let i = 0; i < COLS.length; i++) {
      const c = COLS[i]; if (!c.F || c.state === "home" || (c.clears | 0) >= 9 || dYou(c.x, c.z) > 230) continue;
      c.clears = (c.clears | 0) + 1; if (CBZ.cityPanic) safe(function () { CBZ.cityPanic(c.x, c.z, 2.2, null); });
    }
  }
  function hush() { for (let i = 0; i < COLS.length; i++) if (COLS[i].F && COLS[i].state !== "home") return true; return false; }
  if (CBZ.onUpdate) CBZ.onUpdate(38.74, function (dt) {
    if (CBZ.net?.noSim?.()) return;
    const domestic = CBZ.jurisdiction?.canDeploy() !== false;
    suspect = domestic && (g.wanted|0) >= 5 ? null : CBZ.netFugitives?.().find(q =>
      q.wanted >= 5 && q.actor?.pos && !q.actor.dead && (CBZ.landAt?.(q.x,q.z) || "republic") === "republic") || null;
    dt = dt || 0; if (domestic && (g.wanted | 0) > warmed && g.mode === "city") warm(g.wanted | 0); const Q = !suspect && quarry(), five = g.mode === "city" && g.state === "playing" && (!!suspect || (domestic && (g.wanted | 0) >= 5) || !!Q);
    if (!five && !COLS.length) { if (wave) stands(); waveT = 0; wave = 0; quietT = 0; return; }
    hook(); ahead();
    if (five) {
      quietT = 0; waveT -= dt;
      const most = (phone() ? 2 : 3) - (Q && (g.wanted | 0) < 5 ? 1 : 0);
      // (no truck is sent after an aeroplane: they come where he comes down)
      if (waveT <= 0 && bases().length && !flying()) { if (COLS.filter(function (c) { return c.state !== "home" && !c.lift; }).length < most) { waveT = send() ? WAVE_EVERY : 12; fetch(); } else waveT = 6; }
    } else if (!domestic || (quietT += dt) > 6) for (let i = COLS.length - 1; i >= 0; i--) if (!goHome(COLS[i])) { unreal(COLS[i]); COLS.splice(i, 1); }
    for (let i = COLS.length - 1; i >= 0; i--) {
      const c = COLS[i]; c.acc = (c.acc || 0) + dt; if (c.acc < 0.25) continue; const d = c.acc; c.acc = 0;
      if (!stepCol(c, d)) { unreal(c); COLS.splice(i, 1); stands(); continue; }
      if ((c.lookT = (c.lookT || 0) - d) <= 0) { c.lookT = 1; look(c); }
    }
    streets(dt);
    if ((standT -= dt) <= 0) { standT = 2; stands(); }
  });
  CBZ.armyHunt = {
    quarry: quarry,
    fugitive: () => suspect,
    columns: function () { return COLS.map(function (c) { return { id: c.id, state: c.state, x: c.x, z: c.z, men: c.men, units: Object.assign({}, c.units), real: !!c.F, job: c.job, post: c.post, spot: c.spots ? c.spots.L[c.spots.i % c.spots.L.length] : null, toGo: c.path ? Math.round(c.path.len - c.s) : null, seen: CLOCK - c.seenAt < 20, wave: c.wave }; }); },
    drop: drop, eta: eta, landing: landing, room: room, goal: goal, bases: bases, unseenAt: unseenAt,
    // for the map: only what somebody has seen
    seen: function () { return COLS.filter(function (c) { return CLOCK - c.seenAt < 20; }).map(function (c) { return { x: c.seenX, z: c.seenZ, ago: CLOCK - c.seenAt, men: c.men, n: c.n }; }); },
    hush: hush,
    ledger: function (id) { const b = bases().filter(function (q) { return !id || q.id === id; })[0]; return b ? ledger(b) : null; },
    // soldiers of a column round you now (city/wanted.js: the police step back)
    near: function () { return realMen(); },
    // the army has it: somebody of theirs is on his way to you, or with you (city/police.js: a ring, not a storm)
    coming: function () { for (let i = 0; i < COLS.length; i++) if (COLS[i].state !== "home") return true; return !!(CBZ.armyLift && CBZ.armyLift.state && /muster|out|in|ground/.test(CBZ.armyLift.state().phase || "")); },
    home: function () { for (let i = COLS.length - 1; i >= 0; i--) if (!goHome(COLS[i])) { unreal(COLS[i]); COLS.splice(i, 1); } },
    _cols: COLS,
  };

  CBZ.armyEyes = { air: air, radio: radio, sees: sees, ago: function () { return CLOCK - Math.max(SAW.ground, SAW.air); },
    // another eye of theirs has you (city/armydrone.js)
    report: function (kind, by) { const P = CBZ.player; if (on() && P && P.pos && !P.dead) saw(P, kind === "air" ? "air" : "ground", by); }, last: function () { return last; }, seenFrom: seenFrom, beam: beam, light: function () { return BEAM.on ? { x: BEAM.x, z: BEAM.z, r: BEAM_R } : null; }, hit: hit };
})();
