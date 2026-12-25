/* ============================================================
   city/airwound.js — WHAT A HIT DOES TO AN AIRCRAFT.

   He had 70 health and a missile did 90: whole, and then a ball of fire falling
   out of the sky with nobody ever getting out. Now one sees it coming:
     hit        a thin grey trail; the worse, the thicker and the blacker, and near
                the end there is fire in it. He flies worse as well (the authority in
                city/aircraft.js flyPilot), and goes home if he can.
     brought down   either a wing goes (city/airbreak.js cuts it out of the
                aeroplane) and the rest screws itself after it; or he burns, nose down, and
                sometimes does not get as far as the ground.
     the pilot  gets out if there is height left and he is lucky: the roster's own
                man, under a parachute, and he walks away from where he lands. Shoot
                him down there or take him.
     the wreck  keeps going the way it went, so it comes down on something, and what
                is left lies there and burns (city/airbreak.js crash).

   PUBLIC: CBZ.airWound = {
     smoke(j, dt)              the trail of a jet that is hurt (j.hp / j.maxHp)
     down(j, how, dir)         how "gun" | "missile"; dir the way it was going
     fall(j, dt, ground)       one step of it; "impact" | "burst" | null
     trail(o, x,y,z, k, dt)    the ribbon behind something that moves (o keeps it); fuel(o, x,y,z) the white one
     live() }                  parachutes in the air
   Used by city/aircraft.js. Cost: nothing until somebody is hit.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.airWound) return;
  let seed = 4099; function rnd() { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function root() { return CBZ.city && CBZ.city.arena && CBZ.city.arena.root || null; }
  function groundAt(x, z) { return Math.max(CBZ.floorAt ? +CBZ.floorAt(x, z) || 0 : 0, CBZ.surfaceTopAt ? Math.max(0, safe(function () { return CBZ.surfaceTopAt(x, z, 1e6, 1); }, 0)) : 0); }
  function close(o) { if (CBZ.smokeTrail) safe(function () { const P = CBZ.smokeTrail.shared(); if (o.tube) P.close(o.tube); if (o.fl) P.close(o.fl); }); o.tube = o.fl = null; }
  // a ribbon behind something that moves: k 0 thin and grey .. 1 thick and black (a point every so many metres: six
  // hundred to nine hundred metres of it hang in the air, one sees it from a kilometre off and follows it down)
  function trail(o, x, y, z, k, dt) {
    const S = CBZ.smokeTrail, T = window.THREE; if (!S || !S.shared || !T) return; const P = S.shared();
    const step = k > 0.75 ? 2 : k > 0.35 ? 1 : 0; if (o.tube && (o.tubeK !== step || (P.alive && !P.alive(o.tube)))) close(o);
    if (!o.tube) { const c = [0.62, 0.34, 0.09][step]; o.tube = safe(function () { return P.open({ w0: [0.6, 1.1, 1.8][step], w1: [4.2, 8, 12][step], life: [3.6, 5, 7.5][step], a0: [0.45, 0.7, 0.92][step], col: new T.Color(c, c, c), rise: 0.5, wind: 0.6, drag: 1.2 }); }, null); o.tubeK = step; o.tx = 1e9; o.ty = o.tz = 0; if (!o.tube) return; }
    if (Math.hypot(x - o.tx, y - o.ty, z - o.tz) > [16, 22, 26][step]) { P.push(o.tube, x, y, z, 0, 0, 0); o.tx = x; o.ty = y; o.tz = z; } else P.head(o.tube, x, y, z);
    // the flame: drawn out behind it as long as it moves (separate puffs, twelve metres apart, were a row of light bulbs)
    const go = o.px == null || !(dt > 0) ? 0 : Math.hypot(x - o.px, y - o.py, z - o.pz) / dt; o.px = x; o.py = y; o.pz = z; o.go = (o.go || 0) + (go - (o.go || 0)) * Math.min(1, dt * 12);
    if (k > 0.75 && o.go > 14) { flame(o, x, y, z, P, T); return; } if (o.fl) { P.close(o.fl); o.fl = null; }
    if (k > 0.75 && CBZ.cityCrashSmoke && (o.fireT = (o.fireT || 0) - dt) <= 0) { o.fireT = 0.12; safe(function () { CBZ.cityCrashSmoke(x, y - 0.5, z, { count: 0, flame: true, scale: 1.3 }); }); }
  }
  function flame(o, x, y, z, P, T) {
    if (o.fl && P.alive && !P.alive(o.fl)) o.fl = null;
    if (!o.fl) { o.fl = safe(function () { return P.open({ w0: 0.55, w1: 1.5, life: 0.42, a0: 0.95, col: new T.Color(2.6, 1.05, 0.24), rise: 0, wind: 0.2, drag: 1 }); }, null); o.fx = 1e9; o.fy = o.fz = 0; if (!o.fl) return; }
    if (Math.hypot(x - o.fx, y - o.fy, z - o.fz) > Math.max(2, o.go * 0.05)) { P.push(o.fl, x, y, z, 0, 0, 0); o.fx = x; o.fy = y; o.fz = z; } else P.head(o.fl, x, y, z);
  }
  // what runs out of a wing: a thin white thread, a second and a half long
  function fuel(o, x, y, z) {
    const S = CBZ.smokeTrail, T = window.THREE; if (!S || !S.shared || !T) return; const P = S.shared(); if (o.tube && P.alive && !P.alive(o.tube)) close(o);
    if (!o.tube) { o.tube = safe(function () { return P.open({ w0: 0.12, w1: 1.1, life: 1.7, a0: 0.42, col: new T.Color(0.86, 0.87, 0.88), rise: -0.6, wind: 0.5, drag: 1.4 }); }, null); o.tx = 1e9; o.ty = o.tz = 0; if (!o.tube) return; }
    if (Math.hypot(x - o.tx, y - o.ty, z - o.tz) > 11) { P.push(o.tube, x, y, z, 0, 0, 0); o.tx = x; o.ty = y; o.tz = z; } else P.head(o.tube, x, y, z);
  }
  function smoke(j, dt) {
    const h = j.hp / (j.maxHp || 1); if (h > 0.85) { if (j.wd) close(j.wd); return; }
    const W = j.wd || (j.wd = {}); trail(W, j.pos.x - j.dir.x * 6, j.pos.y - j.dir.y * 6 + 0.6, j.pos.z - j.dir.z * 6, h < 0.45 ? 0.7 : 0.2, dt);
  }

  // ---- what falls by itself, and who hangs under a parachute ----------------------------
  const MEN = [], LAST = [], CHIPS = [], LATER = [];
  /* THE BLOW ITSELF. He came apart at a hundred and fifty metres without a sound of it in the picture (r45): a flash,
     the fuel in one ball and a second one further on (he does two hundred metres a second), sparks, a handful of
     burning pieces that fall on their own, each with its own smoke; and the bang when it gets to you, a third of a
     kilometre a second. All of it from the pools there are (systems/volfx.js, crashfx.js, smoketrail.js). */
  function bang(j, how, dir) {
    const V = CBZ.volfx, P = CBZ.player, x = j.pos.x, y = j.pos.y, z = j.pos.z, sp = j.speed || 200, d = P && P.pos ? Math.hypot(P.pos.x - x, P.pos.y - y, P.pos.z - z) : 200, big = how === "missile" ? 1.3 : 1, small = CBZ.isMobileDevice || CBZ.deviceClass === "phone", gy = groundAt(x, z);
    if (d > 2600) return;
    if (V) {
      if (V.glare) safe(function () { V.glare(x, y, z, { r: Math.max(26, Math.min(95, d * 0.22)) * big, peak: 1, hold: 0.06, tau: 0.17, col: [1, 0.93, 0.8], track: function (g) { g.x = j.pos.x; g.y = j.pos.y; g.z = j.pos.z; if (g.sp) g.sp.position.set(g.x, g.y, g.z); return null; } }); });
      const ball = function (a, b, c, s, life) { if (V.blast) safe(function () { V.blast(a, b, c, { P: 2.6, fireSize: s, heavy: true, merge: false, style: "airfuel", vel: { x: dir.x * sp * 0.6, y: dir.y * sp * 0.6, z: dir.z * sp * 0.6 }, dustOn: false, floorY: gy, life: life, soot: [0.05, 0.046, 0.043] }); }); };
      ball(x + dir.x * sp * 0.05, y + dir.y * sp * 0.05, z + dir.z * sp * 0.05, 2.7 * big, 6.5);
      LATER.push({ t: 0.16, f: function () { ball(j.pos.x, j.pos.y, j.pos.z, 1.8 * big, 5); } });
      if (V.sparks) safe(function () { V.sparks(x, y, z, small ? 24 : 44, { speed: 55, life: 1.2, floorY: gy }); });
    }
    for (let i = 0; i < (small ? 4 : 6); i++) CHIPS.push({ x: x, y: y, z: z, vx: dir.x * sp * 0.55 + (rnd() - 0.5) * 95, vy: dir.y * sp * 0.4 + 6 + (rnd() - 0.4) * 55, vz: dir.z * sp * 0.55 + (rnd() - 0.5) * 95, t: 0, life: 2.2 + rnd() * 1.8, ft: rnd() * 0.1, tube: null });
    if (CHIPS.length > 24) CHIPS.splice(0, CHIPS.length - 24).forEach(close);
    if (CBZ.sfx) safe(function () { CBZ.sfx("explosion", { dist: d * 0.35, delay: Math.min(1.6, d / 340), ghost: true }); });      // (heard further than a shot in a street: it is a hundred litres of fuel)
  }
  function stepChips(dt) {
    for (let i = LATER.length - 1; i >= 0; i--) if ((LATER[i].t -= dt) <= 0) { const f = LATER[i].f; LATER.splice(i, 1); f(); }
    const S = CBZ.smokeTrail, T = window.THREE, Q = CHIPS.length && S && S.shared && T ? S.shared() : null;
    for (let i = CHIPS.length - 1; i >= 0; i--) {
      const q = CHIPS[i]; q.t += dt; const k = Math.exp(-0.7 * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.t > q.life || q.y < groundAt(q.x, q.z)) { close(q); CHIPS.splice(i, 1); continue; }
      if (Q && !q.tube) { q.tube = safe(function () { return Q.open({ w0: 0.35, w1: 2.4, life: 2.6, a0: 0.75, col: new T.Color(0.1, 0.095, 0.09), rise: 0.4, wind: 0.5, drag: 1, heat: 5 }); }, null); q.tx = 1e9; q.ty = q.tz = 0; }
      if (Q && q.tube) { if (Math.hypot(q.x - q.tx, q.y - q.ty, q.z - q.tz) > 5) { Q.push(q.tube, q.x, q.y, q.z, 0, 0, 0); q.tx = q.x; q.ty = q.y; q.tz = q.z; } else Q.head(q.tube, q.x, q.y, q.z); }
    }
  }
  function down(j, how, dir) {
    const D = j.fallen = { how: how, t: 0, wing: 0, vx: dir.x * j.speed, vy: dir.y * j.speed, vz: dir.z * j.speed, roll: 0, burst: -1 }, agl = j.pos.y - groundAt(j.pos.x, j.pos.z);
    if (CBZ.airBreak && rnd() < (how === "missile" ? 0.7 : 0.55)) { const s = rnd() < 0.5 ? 1 : -1; if (CBZ.airBreak.shed(j.group, s > 0 ? "wingL" : "wingR", { x: D.vx, y: D.vy, z: D.vz })) D.wing = -s; }      // (it rolls to the side that has no wing)
    if (!D.wing && rnd() < 0.45) D.burst = 1.6 + rnd() * 2.6;                              // it burns through before it is down
    bang(j, how, dir);
    const p = j.pilot; LAST.unshift({ who: p && p.name, agl: Math.round(agl), how: how, out: null, fell: D }); LAST.length = Math.min(LAST.length, 4); D.out = p && !p.dead && agl > 75 && rnd() < (how === "missile" ? 0.55 : 0.8) ? 0.45 + rnd() * 0.9 : -1;
  }
  function eject(j) {
    const p = j.pilot, R = root(), L = LAST.find(function (q) { return q.fell === j.fallen; }); if (!p || p.dead || !p.group || !R) { if (L) L.out = !p ? "nobody in it" : p.dead ? "dead" : "no body"; return false; } if (L) L.out = "out"; const D = j.fallen, u = j.group.userData || {};
    if (CBZ.cityUnseat) safe(function () { CBZ.cityUnseat(p, { state: "walk", keepPose: true }); });
    // (after the wreck, the man: city/playeraircraft.js fightView)
    if (CBZ.airWatch && CBZ.airWatch.pos === j.pos) { const P0 = CBZ.player; if (P0 && P0._aircraft && Math.hypot(P0.pos.x - j.pos.x, P0.pos.y - j.pos.y, P0.pos.z - j.pos.z) < 900) CBZ.airWatch.next = { pos: p.pos, born: CBZ.now || 0, from: CBZ.now || 0, until: (CBZ.now || 0) + 11000, man: true }; }
    j.pilot = null; if (j.crew) j.crew = j.crew.filter(function (c) { return c && c.actor !== p; });
    if (u.pilot) u.pilot.visible = false; if (u.canopy) u.canopy.visible = false;                                        // (the figure in the seat; the glass went first)
    if (p.group.parent !== R) R.add(p.group); p.group.visible = true; p.inCar = true; p.state = "pilot"; p._milPilot = null; p._chute = true;
    const m = { p: p, x: j.pos.x, y: j.pos.y + 2, z: j.pos.z, vx: D.vx * 0.6, vy: D.vy * 0.3 + 26, vz: D.vz * 0.6, t: 0, open: 0, c: null, yaw: rnd() * 6.28, sway: rnd() * 6 }; MEN.push(m); if (CBZ.cityCrashSmoke) safe(function () { CBZ.cityCrashSmoke(m.x, m.y, m.z, { count: 2, scale: 0.7, shade: 0.7 }); });
    return true;
  }
  // a man who leaves something in the air, with a parachute (a light aeroplane's pilot: city/airtraffic.js)
  function jump(p, x, y, z, vx, vy, vz) { if (!p || !p.group || p.dead) return false; p.inCar = true; p.state = "pilot"; p._chute = true; p.group.visible = true; MEN.push({ p: p, x: x, y: y, z: z, vx: vx * 0.7, vy: vy, vz: vz * 0.7, t: 0, open: 0, c: null, yaw: Math.atan2(vx, vz), sway: rnd() * 6 }); return true; }
  function fall(j, dt, ground) {
    const D = j.fallen; D.t += dt; if (D.out > 0 && (D.out -= dt) <= 0) eject(j);
    const k = Math.exp(-(D.wing ? 0.16 : 0.06) * dt); D.vx *= k; D.vz *= k; D.vy = Math.max(-150, D.vy * k - (D.wing ? 14 : 11) * dt);
    j.pos.x += D.vx * dt; j.pos.y += D.vy * dt; j.pos.z += D.vz * dt;
    // the nose follows the way it falls; without a wing it screws itself round
    const h = Math.hypot(D.vx, D.vz) || 1, want = -Math.atan2(D.vy, h), r = j.group.rotation; D.roll += ((D.wing ? D.wing * 6.2 : 0.7) - D.roll) * Math.min(1, dt * 1.6);
    r.order = "YXZ"; r.x += (want - r.x) * Math.min(1, dt * 1.3); r.y += D.wing ? D.wing * 0.35 * dt : 0; r.z += D.roll * dt;
    trail(D, j.pos.x, j.pos.y + 0.5, j.pos.z, 1, dt);
    if (D.burst > 0 && D.t > D.burst) { close(D); return "burst"; }
    if (j.pos.y <= ground + 1.2) { close(D); return "impact"; }
    return null;
  }
  function tick(dt) {
    for (let i = MEN.length - 1; i >= 0; i--) {
      const m = MEN[i], p = m.p; m.t += dt;
      if (m.landed) { if ((m.landed -= dt) <= 0) { if (m.c && m.c.parent) m.c.parent.remove(m.c); MEN.splice(i, 1); } else if (m.c) { const s = Math.max(0.05, Math.min(1, m.landed / 6)); m.c.scale.set(1, 0.12 * s + 0.02, 1); } continue; }
      if (p.group && !p.group.parent && !p.dead && root()) root().add(p.group);      // (somebody took him out of the picture: he is still up there)
      if (!p.group || !p.group.parent) { if (m.c && m.c.parent) m.c.parent.remove(m.c); MEN.splice(i, 1); continue; }
      const w = CBZ.weatherWind ? safe(function () { return CBZ.weatherWind(); }, null) : null, wx = w && isFinite(w.x) ? w.x : 1.6, wz = w && isFinite(w.z) ? w.z : 0.8;
      if (m.t < 1.3) { const k = Math.exp(-1.1 * dt); m.vx *= k; m.vz *= k; m.vy -= 9.8 * dt; }
      else {
        if (!m.c && CBZ.cityBuildChuteCanopy) { m.c = safe(function () { return CBZ.cityBuildChuteCanopy(); }, null); if (m.c) root().add(m.c); }
        m.open = Math.min(1, m.open + dt / 0.9); const k = Math.min(1, dt * 2.2 * (0.25 + m.open)); m.vx += (wx * 1.2 - m.vx) * k; m.vz += (wz * 1.2 - m.vz) * k; m.vy += (-5.6 - m.vy) * k;
      }
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.sway += dt; const f = groundAt(m.x, m.z), s = Math.sin(m.sway * 1.3) * 0.16 * m.open;
      p.pos.x = m.x; p.pos.y = Math.max(f, m.y); p.pos.z = m.z; p.group.position.set(m.x, p.pos.y, m.z); p.group.rotation.set(0, m.yaw, s); if (p.char) p.char.handsUp = m.t > 1.3 && !p.dead;
      if (m.c) { m.c.position.set(m.x - s * 5, p.pos.y + 1.9, m.z); m.c.rotation.set(0, m.yaw, s * 0.6); if (CBZ.citySetChuteOpening) CBZ.citySetChuteOpening(m.c, m.open); }
      if (m.y <= f + 0.05) {
        m.landed = 7; if (m.c) m.c.position.y = f + 0.3; p.inCar = false; p._chute = false; p.group.rotation.set(0, m.yaw, 0); if (p.char) p.char.handsUp = false; if (p.dead) continue;
        // (hard, without the parachute: it did not open in time)
        if (m.open < 0.5 && CBZ.cityKillPed) { CBZ.cityKillPed(p, { fromX: m.x, fromZ: m.z, force: 6, byPlayer: false }, "fell from an aircraft"); continue; }
        p.state = "walk"; p.pause = 0; p.path = null; p.finalGoal = null; p.rage = null; p.targetActor = null; p.alarmed = 12; if (p.target && p.target.set) p.target.set(m.x + (rnd() - 0.5) * 80, 0, m.z + (rnd() - 0.5) * 80);
      }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(33.8, function (dt) { if (MEN.length) tick(dt || 0); if (CHIPS.length || LATER.length) stepChips(dt || 0); });
  CBZ.airWound = { smoke: smoke, down: down, fall: fall, trail: trail, close: close, fuel: fuel, eject: eject, jump: jump, tick: tick, clear: function (j) { if (j && j.wd) close(j.wd); if (j && j.fallen) close(j.fallen); }, live: function () { return { last: LAST.map(function (q) { return { who: q.who, agl: q.agl, how: q.how, out: q.out, fell: +q.fell.t.toFixed(1) }; }), men: MEN.map(function (m) { return { name: m.p.name, x: m.x, y: m.y, z: m.z, open: +m.open.toFixed(2), landed: !!m.landed }; }) }; } };
})();
