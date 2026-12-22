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

   Cost: nothing below two stars; half a second between two looks, at most six
   soldiers and one gunship asked each time.

   PUBLIC: CBZ.armyEyes = { sees(kind?), last(), beam(from, dt), light() }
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
  const BEAM = { x: 0, z: 0, a: 0, r: 6, on: false, set: false };

  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function on() { return g.mode === "city" && g.state === "playing" && (g.wanted | 0) >= 2; }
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
    EYE.targetY = P.crouch ? 0.8 : 1.3;
    for (let i = 0; i < near.length && i < 6; i++) if (B && B.sees ? safe(function () { return B.sees(near[i].s, P, EYE); }, false) : near[i].d < 30) return near[i].s;
    return null;
  }
  function airSees(P, h) {
    const slant = Math.hypot(h.x - P.pos.x, h.y - (P.pos.y || 0), h.z - P.pos.z); if (slant > AIR_R) return false;
    if (CBZ.clearLineOfFire && !safe(function () { return CBZ.clearLineOfFire(h.x, h.y - 1, h.z, P.pos.x, (P.pos.y || 0) + 1.2, P.pos.z); }, true)) return false;
    // in its light, or in any other
    if (BEAM.on && hyp(BEAM.x, BEAM.z, P.pos.x, P.pos.z) < BEAM_R * (P.crouch ? 0.7 : 1)) return true;
    const L = CBZ.lightAt ? safe(function () { return CBZ.lightAt(P.pos.x, P.pos.z); }, 1) : 1;
    return slant < AIR_R * (L > 0.6 ? 1 : 0.25 + L * 0.6);
  }
  function saw(P, kind, by) {
    SAW[kind] = CLOCK; last = { x: P.pos.x, z: P.pos.z, t: CLOCK, by: kind, who: by || null };
    g.cityLastKnown = { x: P.pos.x, z: P.pos.z, t: CBZ.now };
  }
  function sees(kind) { return on() && (kind ? CLOCK - SAW[kind] < HOLD : CLOCK - Math.max(SAW.ground, SAW.air) < HOLD); }

  /* THE LIGHT. While they have you it is on you, at the speed a man turns it.
     When they lose you it stays where you were and goes round that place in
     growing circles. Returns where it is pointed. */
  function beam(from, dt) {
    const P = CBZ.player, lk = g.cityLastKnown || (P && P.pos) || { x: 0, z: 0 }, have = !!P && CLOCK - Math.max(SAW.air, SAW.ground) < HOLD;
    let tx, tz, spd;
    if (have) { tx = P.pos.x; tz = P.pos.z; BEAM.r = 6; BEAM.a = Math.atan2(tx - (from ? from.x : tx), tz - (from ? from.z : tz)); spd = 34; }
    else { BEAM.r = Math.min(46, BEAM.r + dt * 1.1); BEAM.a += dt * Math.min(1.1, 14 / BEAM.r); tx = lk.x + Math.sin(BEAM.a) * BEAM.r; tz = lk.z + Math.cos(BEAM.a) * BEAM.r; spd = 16; }
    if (!BEAM.set) { BEAM.x = lk.x; BEAM.z = lk.z; BEAM.set = true; }
    const dx = tx - BEAM.x, dz = tz - BEAM.z, d = Math.hypot(dx, dz), s = Math.min(d, spd * dt);
    if (d > 0.01) { BEAM.x += dx / d * s; BEAM.z += dz / d * s; }
    BEAM.on = true;
    return BEAM;
  }

  if (CBZ.onUpdate) CBZ.onUpdate(32.9, function (dt) {
    CLOCK += dt || 0;
    if (!on()) { BEAM.on = false; BEAM.set = false; return; }
    if (CLOCK < nextT) return; nextT = CLOCK + LOOK_EVERY;
    const P = CBZ.player; if (!P || !P.pos || P.dead) return;
    const s = groundSees(P); if (s) saw(P, "ground", s);
    const h = gunship(); if (h) { if (airSees(P, h)) saw(P, "air"); } else BEAM.on = false;
  });
  // (city/wanted.js asks every eye there is; the clock on your stars starts over while one has you)
  if (CBZ.cityWantedEyes) CBZ.cityWantedEyes(function () { return sees(); });

  CBZ.armyEyes = { sees: sees, last: function () { return last; }, beam: beam, light: function () { return BEAM.on ? { x: BEAM.x, z: BEAM.z, r: BEAM_R } : null; } };
})();
