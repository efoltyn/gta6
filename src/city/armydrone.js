/* ============================================================
   city/armydrone.js — THE DRONE OVER YOU AT FIVE STARS.

   OWNER: "how 5 star wanted aka military attacking you works ... make all this
   way realer and cooler". You hear and see them coming, and the first thing you
   hear is this.

   Fort Brandt has two Reapers in its hangar (city/island_military.js). After
   half a minute of five stars one of them flies to the place you were last seen,
   as long as the way is, and circles there, high up and slowly. It has no
   weapons for you: it WATCHES, and what it sees the soldiers and the gunship know.

   IT SEES WARMTH, NOT FACES. The dark does not hide you from it, and new clothes
   under its eyes do not either. But it does not know who anybody is: it follows
   the one warm spot it was shown. So
     a roof               it cannot see through (a motel, a garage, a drain, a bridge)
     a crowd              one warm spot among seven
     your car among cars  the same
   break it, and then it only finds you again if you walk off alone near the place
   it lost you, soon. After that you are anybody.

   It can be shot down (it has no armour at all). The fort then has one less
   (the ledger, city/armyhunt.js), and when there is none left there is none.

   Cost: two looks a second and one body; nothing below five stars.
   PUBLIC: CBZ.armyDrone = { state(), craft() }; it stands in CBZ.cityAirExtras for
   whatever aims at things in the air (city/aircraft.js).
   Check: node tools/fivestar-check.mjs (E)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.armyDrone) return;
  const g = CBZ.game || (CBZ.game = {});
  const UP_AFTER = 30, AGAIN = 90;         // s at five stars; s until the fort sends the other one
  const V = 72, R = 250, ALT = 190;        // m/s, m, m over the roofs' ground
  const LOOK_EVERY = 0.5, KNOWS = 6;       // s: how long ago somebody must have had you for it to know which spot you are
  const NEAR_LOST = 55, LOST_T = 25;       // m, s: a warm body alone, near where it lost you
  const EXTRA = CBZ.cityAirExtras || (CBZ.cityAirExtras = []);
  let CLOCK = 0, fiveT = 0, waitT = 0, lookT = 0, humT = 0, told = false, model = null, loading = false;
  let lastHad = -99, lostAt = null, aloneT = 0;
  let D = null;                            // the one in the air

  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function books() { const H = CBZ.armyHunt, L = H && H.ledger ? safe(function () { return H.ledger(); }) : null; return L && L.drones ? L.drones : null; }
  function fort() { const B = CBZ._militaryBase || CBZ.fortPlanBase; return B && B.center ? { x: B.center.x, z: B.center.z } : B && B.gate ? { x: B.gate.x, z: B.gate.z } : null; }
  function ground(x, z) { return CBZ.airspace && CBZ.airspace.terrainAt ? safe(function () { return CBZ.airspace.terrainAt(x, z); }, 0) : 0; }
  function height(x, z) { const top = CBZ.airspace && CBZ.airspace.topNear ? safe(function () { return CBZ.airspace.topNear(x, z, R + 60); }, 0) : 0; return Math.max(ground(x, z) + ALT, top + 70); }
  function goal() { const k = g.cityLastKnown, P = CBZ.player; return k && isFinite(k.x) ? k : P && P.pos ? P.pos : null; }

  // ---- what it can tell -------------------------------------------------------------------
  function open(P) { return !CBZ.clearLineOfFire || !!safe(function () { return CBZ.clearLineOfFire(D.pos.x, D.pos.y - 2, D.pos.z, P.pos.x, (P.pos.y || 0) + 1.2, P.pos.z); }, true); }
  function others(P, r) { const L = CBZ.cityPeds || []; let n = 0; for (let i = 0; i < L.length && n < 8; i++) { const q = L[i]; if (q && !q.dead && q.pos && !q._parked && Math.abs(q.pos.x - P.pos.x) < r && Math.abs(q.pos.z - P.pos.z) < r) n++; } return n; }
  function traffic(P) { const L = CBZ.cityCars || []; let n = 0; for (let i = 0; i < L.length && n < 4; i++) { const c = L[i]; if (c && !c.dead && c.pos && c !== P._vehicle && Math.abs(c.v || 0) > 2 && hyp(c.pos.x, c.pos.z, P.pos.x, P.pos.z) < 18) n++; } return n; }
  function mixed(P) { return P.driving ? traffic(P) >= 3 : Math.abs(P.speed || 0) < 4 && others(P, 6) >= 5; }
  function look() {
    const P = CBZ.player, E = CBZ.armyEyes; if (!P || !P.pos || P.dead || !E || !E.report) return;
    const ago = E.ago();                                    // how long since anybody had you
    if (hyp(D.pos.x, D.pos.z, P.pos.x, P.pos.z) > R + 190 || !open(P) || mixed(P)) { if (CLOCK - lastHad < 1.2 && !lostAt) lostAt = { x: P.pos.x, z: P.pos.z, t: CLOCK }; aloneT = 0; return; }
    let knows = ago < KNOWS && (CLOCK - lastHad < KNOWS || ago < 1.2);
    if (!knows && lostAt && CLOCK - lostAt.t < LOST_T && hyp(lostAt.x, lostAt.z, P.pos.x, P.pos.z) < NEAR_LOST && !others(P, 12)) { aloneT += LOOK_EVERY; knows = aloneT > 3; } else if (!knows) aloneT = 0;
    if (knows) { lastHad = CLOCK; lostAt = null; aloneT = 0; E.report("air"); }
  }

  // ---- the body, when you are near enough to see one -------------------------------------------
  function root() { const A = CBZ.city && CBZ.city.arena; return A && A.root; }
  function body() {
    const P = CBZ.player, near = P && P.pos && hyp(D.pos.x, D.pos.z, P.pos.x, P.pos.z) < 900, M = CBZ.milModels, r = root();
    if (near && !D.group && r && M && M.load) {
      if (!model) { if (!loading) { loading = true; safe(function () { M.load(["mq9_reaper"]).then(function () { model = true; }); }); } }
      else if (!D.noBody) {
        // (city/unitmodels.js build: a record, the mesh is its .group)
        const made = safe(function () { return M.build("mq9_reaper", {}); }), G = made && made.group;
        if (G && G.userData) { G.userData.keepFar = true; G.userData.dynamic = true; r.add(G); D.group = G; } else D.noBody = true;
      }
    } else if (!near && D.group) strip();
    if (!D.group) return;
    D.group.position.set(D.pos.x, D.pos.y, D.pos.z); D.group.rotation.y = D.h; D.group.rotation.z = D.roll; D.group.rotation.x = D.pitch || 0;
  }
  function strip() { const G = D && D.group; if (!G) return; if (G.parent) G.parent.remove(G); if (CBZ.disposeTree) safe(function () { CBZ.disposeTree(G); }); D.group = null; }
  // A turboprop a long way up: two low notes a little apart, through the one door
  // into the mix (systems/audio.js audioSfxBus), louder the nearer it is
  let S = null;
  function hum() {
    const P = CBZ.player, d = D && !D.downed && P && P.pos ? Math.hypot(D.pos.x - P.pos.x, D.pos.y - (P.pos.y || 0), D.pos.z - P.pos.z) : 1e9, lv = d < 700 ? Math.pow(1 - d / 700, 1.3) * 0.11 : 0;
    const X = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null, bus = CBZ.audioSfxBus ? CBZ.audioSfxBus() : null; if (!X || !bus || X.state !== "running") return;
    try {
      if (!S) {
        if (lv <= 0) return;
        const out = X.createGain(), lp = X.createBiquadFilter(), a = X.createOscillator(), b = X.createOscillator();
        out.gain.value = 0.0001; lp.type = "lowpass"; lp.frequency.value = 420; a.type = b.type = "sawtooth"; a.frequency.value = 86; b.frequency.value = 88.6;
        a.connect(lp); b.connect(lp); lp.connect(out); out.connect(bus); a.start(); b.start(); S = { out: out, a: a, b: b, quiet: 0 };
      }
      S.out.gain.setTargetAtTime(Math.max(0.0001, lv), X.currentTime, 0.5);
      if (lv > 0) S.quiet = 0; else if ((S.quiet += 1) > 8) { S.a.stop(); S.b.stop(); S.out.disconnect(); S = null; }
    } catch (e) { S = null; }
  }

  /* THE HANGAR has as many as are not up there and not lost. None of them comes
     or goes while you look at it. */
  let standT = 0, hidden = -1;             // (-1: not looked yet, a save may have lost one)
  function hangar(dt) {
    if ((standT -= dt) > 0) return; standT = 1.5;
    const F = CBZ.fortBrandtFleet, L = F && F.scenery ? safe(function () { return F.scenery(); }) : null, B = L && L.length ? books() : null; if (!B) return;
    let away = B.lost + (D && !D.downed ? 1 : 0); hidden = 0;
    for (let i = 0; i < L.length; i++) {
      const q = L[i], G = q.group; if (q.id !== "mq9_reaper" || !G) continue;
      const show = !(away > 0); if (!show) { away--; hidden++; }
      if (G.visible === show) continue;
      if ((CBZ.leave && CBZ.leave.unseen && !safe(function () { return CBZ.leave.unseen({ x: G.position.x, y: 0, z: G.position.z }, { minDistance: 30 }); }, false))) { hidden++; continue; }
      G.visible = show;
    }
  }

  // ---- it flies --------------------------------------------------------------------------------
  function launch() {
    const f = fort(), M = CBZ.milModels; if (!f || CBZ.unseen && !CBZ.unseen({ x: f.x, z: f.z, r: 11, h: 5 })) return;
    if (!model && !loading && M && M.load) { loading = true; safe(function () { M.load(["mq9_reaper"]).then(function () { model = true; }); }); }
    D = { kind: "drone", phase: "out", pos: { x: f.x, y: ground(f.x, f.z) + 4, z: f.z }, h: 0, roll: 0, a: null, c: null, hp: 45, downed: false, radius: 4.5, group: null, vy: 0,
      hurt: function (n) { if (!D || D.downed) return; D.hp -= n || 0; if (D.hp <= 0) { D.downed = true; D.phase = "down"; D.vy = 0; const B = books(); if (B) B.lost++; if (CBZ.city && CBZ.city.note) CBZ.city.note("The drone is down.", 2.6); } } };
    EXTRA.push(D);
  }
  function end() { strip(); const i = EXTRA.indexOf(D); if (i >= 0) EXTRA.splice(i, 1); D = null; }
  function toward(x, z, dt) {
    const want = Math.atan2(x - D.pos.x, z - D.pos.z); let dh = want - D.h; while (dh > Math.PI) dh -= 6.2832; while (dh < -Math.PI) dh += 6.2832;
    const w = Math.max(-0.42, Math.min(0.42, dh * 1.4)); D.h += w * dt; D.roll += (-w * 1.3 - D.roll) * Math.min(1, dt * 1.6);
    D.pos.x += Math.sin(D.h) * V * dt; D.pos.z += Math.cos(D.h) * V * dt;
  }
  function climb(y, dt) { const d = y - D.pos.y; D.pos.y += Math.max(-9, Math.min(12, d * 0.5)) * dt; }
  function fly(dt) {
    if (D.phase === "down") {
      D.vy -= 9.8 * dt; D.pos.y += D.vy * dt; D.pos.x += Math.sin(D.h) * V * 0.6 * dt; D.pos.z += Math.cos(D.h) * V * 0.6 * dt; D.h += 0.8 * dt; D.roll += 1.9 * dt; D.pitch = Math.min(0.9, (D.pitch || 0) + 0.35 * dt);
      if ((D.smokeT = (D.smokeT || 0) - dt) <= 0) { D.smokeT = 0.08; if (CBZ.cityCrashSmoke) safe(function () { CBZ.cityCrashSmoke(D.pos.x, D.pos.y, D.pos.z); }); }
      const y = ground(D.pos.x, D.pos.z), top = CBZ.airspace && CBZ.airspace.topNear ? safe(function () { return CBZ.airspace.topNear(D.pos.x, D.pos.z, 4); }, 0) : 0;
      if (D.pos.y <= Math.max(y, top) + 1) { const p = D.pos, G = D.group; if (G && CBZ.airBreak && safe(function () { return CBZ.airBreak.crash(G, { x: p.x, y: Math.max(y, top) + 1, z: p.z, vx: Math.sin(D.h) * V * 0.6, vy: D.vy, vz: Math.cos(D.h) * V * 0.6 }); }, null)) D.group = null;      // (its pieces lie there: city/airbreak.js)
        if (CBZ.cityAirWreck) safe(function () { CBZ.cityAirWreck(p.x, Math.max(y, top) + 1, p.z, top > y + 1); }); end(); waitT = AGAIN; }
      return;
    }
    if (D.phase === "home") { const f = fort(); if (!f) { end(); return; } toward(f.x, f.z, dt); climb(height(D.pos.x, D.pos.z), dt); if (hyp(D.pos.x, D.pos.z, f.x, f.z) < 900 && (!D.group || !CBZ.unseen || CBZ.unseenAge(D, D.group))) end(); return; }      // (round over the fort until nobody sees it: it went out like a lamp at a hundred and forty metres)
    const to = goal(); if (!to) return;
    if (!D.c) D.c = { x: to.x, z: to.z };
    // the middle of its circle goes where you were last seen, no faster than it flies
    const dx = to.x - D.c.x, dz = to.z - D.c.z, d = Math.hypot(dx, dz), s = Math.min(d, 40 * dt); if (d > 0.1) { D.c.x += dx / d * s; D.c.z += dz / d * s; }
    const ox = D.pos.x - D.c.x, oz = D.pos.z - D.c.z, r = Math.hypot(ox, oz);
    // round it: aim at the point of the circle a little further on
    if (r > R * 1.8) toward(D.c.x, D.c.z, dt); else { const a = Math.atan2(ox, oz) + 0.55; toward(D.c.x + Math.sin(a) * R, D.c.z + Math.cos(a) * R, dt); if (D.phase === "out" && r < R * 1.35) { D.phase = "over"; if (!told) { told = true; if (CBZ.city && CBZ.city.note) CBZ.city.note("A drone is over you. A roof or a crowd hides you from it.", 3.6, { urgent: true }); } } }
    climb(height(D.c.x, D.c.z), dt);
  }

  if (CBZ.onUpdate) CBZ.onUpdate(38.76, function (dt) {
    dt = dt || 0; CLOCK += dt;
    const live = g.mode === "city" && g.state === "playing", five = live && (g.wanted | 0) >= 5 && CBZ.jurisdiction?.canDeploy() !== false;
    if ((humT -= dt) <= 0) { humT = 0.5; hum(); }
    if (!live) { if (D) end(); return; }
    if (five || D || hidden !== 0) hangar(dt);
    if (five) {
      fiveT += dt; if (waitT > 0) waitT -= dt;
      const B = D ? null : books();
      if (!D && fiveT > UP_AFTER && waitT <= 0 && B && B.have - B.lost > 0) launch();
      else if (D && D.phase === "home") D.phase = "out";
    } else { fiveT = 0; if (!D) told = false; if (D && !D.downed && D.phase !== "home") D.phase = "home"; }
    if (!D) return;
    fly(dt); if (!D) return;
    body(); if (D.group && D.group.userData.unitDrive) safe(function () { D.group.userData.unitDrive({ thr: 0.7, speed: V, agl: ALT, vy: 0 }, dt); });
    if ((lookT -= dt) <= 0) { lookT = LOOK_EVERY; if (five && D.phase === "over") look(); }
  });

  CBZ.armyDrone = {
    state: function () { return D ? { phase: D.phase, x: D.pos.x, y: D.pos.y, z: D.pos.z, hp: D.hp, has: CLOCK - lastHad < 1.2, body: !!D.group } : { phase: "base" }; },
    craft: function () { return D; },
  };
})();
