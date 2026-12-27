/* ============================================================
   city/stationlife.js — A POLICE STATION THAT IS OPEN: the man at the counter reads his papers and looks up when somebody comes
   in, the radio on his desk talks to itself, and on the bench sit those who wait. The house itself is not built here: downtown
   it is games/police.js (Precinct 13), in Frontier's towns the law office of city/lawoffice.js.

   One station at a time, the one he is near; far from it nothing is kept: no body, no sound, no clock.
     CBZ.stationLife.here()   the station he is near { room, set, counters } or null      .waiting()   who sits there
============================================================ */
(function () {
  "use strict";
  const C = window.CBZ; if (!C || !C.onUpdate || C.stationLife) return;
  const g = C.game || {}, hyp = Math.hypot, phone = C.deviceClass === "phone" || !!C.isMobileDevice, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, wrap = function (a) { return Math.atan2(Math.sin(a), Math.cos(a)); };
  const H = function (a, b, s) { return C.hash01 ? C.hash01(a, b, s) : 0.5; }, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  let now = null, clock = 0, scan = 0, air = 4, bodies = [], seats = [], nth = 0;

  // ---------------------------------------------------------------- which one
  const LOTS = new Map();
  function sheriff(p) {
    const F = C.frontier, i = safe(function () { let b = -1, bd = 90; for (let k = 0; k < F.places.length; k++) { if (Math.abs(F.places[k][1] - p.x) > 700 || Math.abs(F.places[k][2] - p.z) > 700) continue; const q = F.lawPlan(k), d = q ? hyp(q.x - p.x, q.z - p.z) : 1e9; if (d < bd) { bd = d; b = k; } } return b; }, -1); if (i < 0) return null;
    const plan = F.lawPlan(i), A = C.city && C.city.arena; let l = LOTS.get(i); if (!l || l.A !== A || !l.lot.building) { const lot = (A && A.lots || []).find(function (q) { return q && q.building && Math.abs(q.cx - plan.lot.cx) < 3 && Math.abs(q.cz - plan.lot.cz) < 3; }); if (!lot) return null; LOTS.set(i, l = { A: A, lot: lot }); }
    const b = l.lot.building, S = b.shopPlan; if (l.lot.demolished || !S || !S.law) return null; const R = S.lobby, a = S.w(R[0], R[1]), c = S.w(R[2], R[3]), s = S.w(S.desk[0], S.desk[1] + 0.4);
    return { id: "s" + i, x: plan.x, z: plan.z, set: s, room: { minX: Math.min(a.x, c.x), maxX: Math.max(a.x, c.x), minZ: Math.min(a.z, c.z), maxZ: Math.max(a.z, c.z) }, counters: b.vendor && !b.vendor.dead ? [b.vendor] : [], town: i, S: S, b: b, brings: ways(b, S, plan) };
  }
  // in Frontier the way is the office's own plan (city/lawoffice.js `bring`): in at the door, up to the counter, through the gate, past the desks, along the bars to the last cell
  function ways(b, S, plan) {
    const B = S.law.bring, dn = plan.lot.door, P = function (q) { return S.w(q[0], q[1]); }, cell = P([B.cell.door, S.law.vB]), s = P(B.seat), p0 = P(B.out), ours = [];
    const doors = function () { const U = C.cityUnitDoors; return U ? U.on(b, null) : []; };
    const door = function (shut) { const d = doors().find(function (q) { return /^sheriff-cell/.test(q.id) && hyp(q.x - cell.x, q.z - cell.z) < 0.6; }); if (d && !!d.open === !!shut) C.cityUnitDoors.setOpen(d, !shut, "body", null); };
    // the gate and the two steel doors on the way: open before him, shut behind the last of them
    const pass = function (who) { for (const d of doors()) { if (/^sheriff-cell|^law-cage/.test(d.id)) continue; const near = Math.min.apply(null, who.map(function (m) { return m && !m.dead ? hyp(m.pos.x - d.x, m.pos.z - d.z) : 99; })), k = ours.indexOf(d); if (!d.open && near < 1.5) { C.cityUnitDoors.setOpen(d, true, "body", null); if (k < 0) ours.push(d); } else if (d.open && k >= 0 && near > 1.9) { C.cityUnitDoors.setOpen(d, false, "body", null); ours.splice(k, 1); } } };
    return { from: { x: p0.x + dn.nx * 1.5, z: p0.z + dn.nz * 1.5 }, along: [Math.sign(dn.nz) || 0, -(Math.sign(dn.nx) || 0)], way: [p0].concat(B.way.map(P)), stop: B.stop, seat: { x: s.x, y: 0.14, z: s.z, face: S.yaw(1, 0), cushion: 0.39 }, door: door, pass: pass, uniform: "sheriff" };
  }
  function find() {
    const p = C.player && C.player.pos; if (!p || g.mode !== "city") return null; if (C.frontier && C.frontier.lawPlan) { const s = sheriff(p); if (s) return s; }
    const q = C.cityPrecinct && safe(C.cityPrecinct, null); return q && q.room && hyp(q.x - p.x, q.z - p.z) < 90 ? { id: "precinct", x: q.x, z: q.z, set: q.set, room: q.room, counters: q.counters || [], desks: q.desks || [], brings: q.brings || null } : null;
  }
  const inside = function (r, p, pad) { return p.x > r.minX - pad && p.x < r.maxX + pad && p.z > r.minZ - pad && p.z < r.maxZ + pad; };

  // ---------------------------------------------------------------- those who wait
  const WAIT = [{ archetype: "resident", wealth: 0.35 }, { archetype: "worker", wealth: 0.25 }, { archetype: "professional", wealth: 0.6 }, { archetype: "resident", wealth: 0.2 }];
  function clear() { for (const q of bodies) { const m = q.p; if (m.dead) continue; if (m._propSeat && C.propStand) safe(function () { C.propStand(m, { instant: true }); }); if (C.cityUnpostNpc) C.cityUnpostNpc(m); } bodies = []; }
  function people() {
    const p = C.player.pos, r = now.room, d = hyp(now.x - p.x, now.z - p.z); bodies = bodies.filter(function (q) { return !q.p.dead && !q.p.culled && !q.p.rage && q.p.state !== "flee"; });
    if (!C.cityPostNpc || !C.propSit || d > 75 || inside(r, p, 1) || bodies.length >= (phone ? 1 : 2) || (g.wanted | 0) > 1) return; const h = C.cityHour ? C.cityHour() : 12; if ((h < 7 || h > 22) && bodies.length) return;
    seats = C.propSeatsIn ? C.propSeatsIn(r.minX, r.maxX, r.minZ, r.maxZ, null, seats) : []; const L = seats.filter(function (s) { return !s.occupant && /bench|chair/.test(s.kind) && hyp(s.x - now.set.x, s.z - now.set.z) > 2.6 && (!C.leave || !C.leave.unseen || C.leave.unseen({ x: s.x, y: (s.y || 0) + 1, z: s.z })); }); if (!L.length) return;
    const k = Math.floor((C.dayCount ? C.dayCount() : 0) * 7 + nth++), s = L[Math.floor(H(k, L.length, 0x4b1) * L.length) % L.length], m = C.cityPostNpc(s.x, s.z, Object.assign({ src: "station:wait", kind: "civilian", controlled: true, aggr: 0.1, floorY: s.y || 0 }, WAIT[Math.floor(H(k, 3, 0x4b2) * WAIT.length) % WAIT.length])); if (!m) return;
    m._stationWait = true; if (!C.propSit(m, s, { instant: true })) { if (C.cityUnpostNpc) C.cityUnpostNpc(m); return; } bodies.push({ p: m, k: k, x: 0, y: 0 });
  }

  /* ---------------------------------------------------------------- SOMEBODY IS BROUGHT IN. An officer has him by the arm, his hands
     tied behind him (city/restrain.js, the escort of systems/verbs.js), and walks him in from the street: to the counter, where they
     want to know what he has done, and through to a cell; the door shuts on him, he sits down, and the officer goes out again.
     Begun only where one does not see it. Whoever shoots, or knocks the officer down, ends it: then he is a man with tied hands. */
  let IN = null, inAt = 9, inn = 0; const HAS = [["What has he done?", "Till at the gas station."], ["Him again?", "Third time this month."], ["What is it?", "Threw a bottle at a car."], ["Name?", "He will not say."], ["And he is?", "Slept in a car. Not his."]];
  function dress(m, id) { const F = C.frontier; if (now && now.town != null && F && F.deputize) { safe(function () { F.deputize(m, { town: now.town }); }); return; } const K = C.cityOutfitCatalog && safe(C.cityOutfitCatalog, null), o = K && K[id]; if (o) { m._wornOutfit = o; if (C.cityRedressPed) safe(function () { C.cityRedressPed(m); }); } }
  function gone(m) { if (m && !m.dead && !m.restraint && C.cityUnpostNpc) C.cityUnpostNpc(m); }
  function endIn() { const q = IN; IN = null; if (!q) return; if (q.b.door) q.b.door(false); if (q.m && !q.m.dead) { if (q.m.restraint && C.cityRestrain && C.cityRestrain.handOff) safe(function () { C.cityRestrain.handOff(q.m); }); if (q.m._propSeat && C.propStand) safe(function () { C.propStand(q.m, { instant: true }); }); gone(q.m); } gone(q.o); }
  const fit = function (m) { return m && !m.dead && !m.culled && !(m.ko > 0) && !m.rage && m.state !== "flee" && m.state !== "fight"; };
  function go(m, p, v) { const d = hyp(p.x - m.pos.x, p.z - m.pos.z); if (d < 0.45) return true; m.controlled = true; const o = m.moveOrder; if (!o || o.x !== p.x || o.z !== p.z) m.moveOrder = { x: p.x, z: p.z, speed: v, stop: 0.25 }; return false; }
  function bring(dt) {
    const b = now.brings, p = C.player.pos;
    if (!IN) {
      if (!b || !C.cityPostNpc || !C.cityRestrain || (g.wanted | 0) > 0 || hyp(now.x - p.x, now.z - p.z) > 42 || (inAt -= dt) > 0) return; inAt = 4; const T0 = b.along || [1, 0], see = function (x, z) { return C.leave && C.leave.unseen && !C.leave.unseen({ x: x, y: 1, z: z }); }; let at = null;
      for (const l of [16, -16, 24, -24, 32, -32]) { const x = b.from.x + T0[0] * l, z = b.from.z + T0[1] * l; if (!see(x, z) && !(C.cityWaterAt && C.cityWaterAt(x, z)) && !(C.cityVehicleBlockedAt && safe(function () { return C.cityVehicleBlockedAt(x, z, 0.5, null); }, false))) { at = { x: x, z: z }; break; } } if (!at) return;
      const k = Math.floor((C.dayCount ? C.dayCount() : 0) * 11 + inn++), o = C.cityPostNpc(at.x, at.z, { src: "station:officer", kind: "staff", archetype: "laborer", controlled: true, aggr: 0.3, armed: false }), m = C.cityPostNpc(at.x + T0[0] * 0.7, at.z + T0[1] * 0.7, { src: "station:brought", kind: "civilian", archetype: H(k, 1, 0x4c1) < 0.6 ? "laborer" : "resident", controlled: true, aggr: 0.2, wealth: 0.15, armed: false }); if (!o || !m) { gone(o); gone(m); return; }
      dress(o, b.uniform); o.job = "police officer"; if (o.group) o.group.rotation.y = Math.atan2(b.from.x - at.x, b.from.z - at.z); { const quiet = C.sfx; C.sfx = null; try { C.cityRestrain.cuff(m, { by: "police", seize: true }); } finally { C.sfx = quiet; } } C.cityRestrain.escort(m, o);      /* (tied already, out there: no ratchet in his ear) */ IN = { o: o, m: m, b: b, i: 0, t: 0, ph: "walk", k: k, way: [b.from].concat(b.way), old: 0 }; inAt = 150 + H(k, 2, 0x4c2) * 160; if (b.door) b.door(false); return;
    }
    const q = IN, o = q.o, m = q.m; q.t += dt; q.old += dt; if (q.b.pass && q.ph !== "sits") q.b.pass(q.ph === "out" ? [o] : [o, m]);
    if (q.ph !== "sits" && (!fit(o) || !m || m.dead)) { if (m && !m.dead && o) { m.controlled = false; } IN = null; return; }
    if (q.ph === "walk") {
      if (m.restraint && m.restraint.state === "cuffed") C.cityRestrain.escort(m, o); const p1 = q.way[q.i]; if (q.i === q.way.length - 2 && b.door) b.door(false);
      if (!go(o, p1, 1.3)) { if (q.old > 100) { if (!C.leave || !C.leave.unseen || C.leave.unseen({ x: o.pos.x, y: 1, z: o.pos.z })) endIn(); } return; }
      if (q.i === b.stop + 1) { q.ph = "desk"; q.t = 0; o.moveOrder = null; q.said = 0; return; } if (++q.i >= q.way.length) { q.ph = "cell"; q.t = 0; o.moveOrder = null; } return;
    }
    if (q.ph === "desk") {
      const c = now.counters[0], L = HAS[Math.floor(H(q.k, 4, 0x4c3) * HAS.length) % HAS.length], tell = function (a, t) { if (a && !a.dead && C.citySay) C.citySay(a, t, null, { secs: 2.6 }); }; if (c && o.group) { const a = Math.atan2(c.pos.x - o.pos.x, c.pos.z - o.pos.z); o.group.rotation.y += wrap(a - o.group.rotation.y) * Math.min(1, dt * 5); }
      if (q.said === 0 && q.t > 0.9) { q.said = 1; tell(c, L[0]); } else if (q.said === 1 && q.t > 3.4) { q.said = 2; tell(o, L[1]); } if (q.t > 7.5) { q.ph = "walk"; q.i++; q.old = 0; } return;
    }
    if (q.ph === "cell") {
      // in the doorway of it he takes the ties off, and is out before the door goes
      if (q.t < 1.6) return; if (m.restraint && C.cityRestrain.handOff) C.cityRestrain.handOff(m); m.controlled = true; m.state = "idle"; q.ph = "out"; q.t = 0; q.i = q.way.length - 3; return;
    }
    if (q.ph === "out") {
      const s = b.seat; if (!q.sat && q.t > 0.8 && go(m, { x: s.x + Math.sin(s.face) * 0.55, z: s.z + Math.cos(s.face) * 0.55 }, 0.9) || q.t > 9 && !q.sat) { q.sat = true; m.moveOrder = null; if (C.propSit) safe(function () { return C.propSit(m, { x: s.x, y: s.y, z: s.z, face: s.face, kind: "bench", lot: null, occupant: null, cushionH: s.cushion, floorBelow: 0 }); }); }
      if (go(o, q.way[q.i], 1.3)) { if (!q.shut && q.i <= q.way.length - 3) { q.shut = true; if (b.door) b.door(true); } if (--q.i === b.stop + 1) q.i--; if (q.i < 0) { q.ph = "sits"; q.t = 0; o.moveOrder = null; if (C.leave && C.leave.go) { q.o = null; C.leave.go(o, { tag: "station" }); } } } return;
    }
    // he stays till one is far away, or till the cell is wanted for the next
    if (q.ph === "sits" && (!fit(m) || inAt - dt < 1)) { inAt -= dt; if (!m || m.dead || m.rage) { IN = null; return; } if (!C.leave || !C.leave.unseen || C.leave.unseen({ x: m.pos.x, y: 1, z: m.pos.z })) endIn(); else inAt = 20; } else inAt -= dt;
  }
  // ---- one who writes: at the deputies' desk (Frontier), and those who sit at theirs downtown (games/police.js)
  let WR = null;
  function writer() {
    if (now.S && !WR && C.propSeatsIn && C.cityPostNpc && C.propSit && !inside(now.room, C.player.pos, 1)) {
      const S = now.S, P = S.law, q = S.w(P.aI + 0.6, (P.vF + P.vR) / 2), L = C.propSeatsIn(q.x - 2.6, q.x + 2.6, q.z - 2.6, q.z + 2.6, null, []).filter(function (r) { return !r.occupant && !inside(now.room, r, 0); }), s = L.sort(function (a, b) { return hyp(a.x - q.x, a.z - q.z) - hyp(b.x - q.x, b.z - q.z); })[0]; if (!s || C.leave && C.leave.unseen && !C.leave.unseen({ x: s.x, y: 1, z: s.z })) return; const m = C.cityPostNpc(s.x, s.z, { src: "station:officer", kind: "staff", archetype: "laborer", controlled: true, aggr: 0.3, armed: false }); if (!m) return; dress(m, "sheriff"); if (!C.propSit(m, s, { instant: true })) { gone(m); return; } WR = m;
    }
    if (WR && (WR.dead || WR.culled || WR.rage || WR.state === "flee")) WR = null;
  }
  function writes(m, dt) { const c = m && m.char; if (!c || m.dead || m.rage || !c.sitting) return; const k = (clock * 0.09 + (m.id || 0) * 0.31) % 1; c.typing = k < 0.62; const N = c.neck; if (!N) return; let e = EYES.get(m); if (!e) EYES.set(m, e = { x: 0, y: 0 }); const x = k < 0.62 ? 0.12 : k < 0.85 ? 0.42 : -0.02, y = k < 0.62 ? 0 : k < 0.85 ? 0.3 : -0.4, s = Math.min(1, dt * 5); e.x += (x - e.x) * s; e.y += (y - e.y) * s; N.rotation.x = e.x; N.rotation.y = e.y; }

  // ---------------------------------------------------------------- eyes. Down on the paper; to the door when it goes; to whoever stands before him
  const EYES = new Map();
  function eyes(m, dt, waits) {
    const N = m && m.char && m.char.neck, me = C.player; if (!N || !m.group || m.dead || m.rage || m.surrender || m.state === "flee" || (m.ko || 0) > 0) return; let e = EYES.get(m); if (!e) EYES.set(m, e = { x: 0, y: 0, see: 0 });
    const it = IN && /walk|desk/.test(IN.ph) && inside(now.room, IN.o.pos, 0.5) && !(hyp(me.pos.x - m.pos.x, me.pos.z - m.pos.z) < 2.4) ? IN.m : me;      // (whom they bring in, everybody looks at)
    const dx = it.pos.x - m.pos.x, dz = it.pos.z - m.pos.z, d = hyp(dx, dz), a = wrap(Math.atan2(dx, dz) - m.group.rotation.y), sees = !it.dead && d < 8.5 && Math.abs(a) < 1.7 && inside(now.room, it.pos, 1.2) && Math.abs((it.pos.y || 0) - (m.pos.y || 0)) < 1.6; e.see = sees ? e.see + dt : 0;
    // (he looks up a moment after one has come in, holds it as long as one stands before him, and goes back to his papers when one walks about)
    const up = sees && e.see > 0.4 && (d < 3.6 || e.see < (waits ? 2.2 : 4) || (clock + (m.id || 0) * 1.7) % 9 < 1.6); let y = 0, x = waits ? 0.12 : 0.34; if (up) { y = clamp(a, -1.05, 1.05); x = 0.02; } else if (!waits) y = 0.16 * Math.sin(clock * 0.33 + (m.id || 0)); else { const q = (clock * 0.11 + (m.id || 0) * 0.37) % 1; y = q < 0.3 ? 0.5 : q > 0.75 ? -0.45 : 0; if (q > 0.45 && q < 0.6) x = 0.4; }
    const k = Math.min(1, dt * 6); e.x += (x - e.x) * k; e.y += (y - e.y) * k; N.rotation.y = e.y; N.rotation.x = e.x;
  }

  // ---------------------------------------------------------------- the radio: a click, somebody's voice too thin to make out, a click. Made here, no recording
  function talk(vol) {
    const A = C.getAudioCtx && C.getAudioCtx(), out = C.audioSfxBus && C.audioSfxBus(); if (!A || !out || A.state !== "running" || vol < 0.02) return; const t0 = A.currentTime + 0.02, n = 5 + Math.floor(H(nth, Math.round(clock), 0x4b3) * 9), bus = A.createGain(), lo = A.createBiquadFilter(), hi = A.createBiquadFilter(); bus.gain.value = 0.05 * vol; hi.type = "highpass"; hi.frequency.value = 520; lo.type = "lowpass"; lo.frequency.value = 2500; hi.connect(lo); lo.connect(bus); bus.connect(out);
    const o = A.createOscillator(), v = A.createGain(), f1 = A.createBiquadFilter(), f0 = 95 + H(nth, 2, 0x4b4) * 85; o.type = "sawtooth"; f1.type = "bandpass"; f1.Q.value = 4; v.gain.value = 0; o.connect(f1); f1.connect(v); v.connect(hi); let t = t0 + 0.16; const click = function (at) { const b = A.createBuffer(1, Math.floor(A.sampleRate * 0.05), A.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (H(i, nth, 0x4b5) * 2 - 1) * (1 - i / d.length); const s = A.createBufferSource(), q = A.createGain(); q.gain.value = 0.5; s.buffer = b; s.connect(q); q.connect(hi); s.start(at); };
    click(t0); for (let i = 0; i < n; i++) { const l = 0.07 + H(i, nth, 0x4b6) * 0.13; o.frequency.setValueAtTime(f0 * (0.9 + H(i, nth, 0x4b7) * 0.3), t); f1.frequency.setValueAtTime(600 + H(i, nth, 0x4b8) * 1300, t); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(1.6, t + 0.02); v.gain.setValueAtTime(1.6, t + l - 0.02); v.gain.linearRampToValueAtTime(0, t + l); t += l + (H(i, nth, 0x4b9) < 0.2 ? 0.16 : 0.025); } click(t + 0.06); o.start(t0); o.stop(t + 0.1); o.onended = function () { bus.disconnect(); };
  }

  C.onUpdate(49.36, function (dt) {
    dt = Math.min(dt || 0, 0.1); clock += dt; if (g.state !== "playing" || g.mode !== "city" || !C.player || !C.player.pos) { return; }
    if ((scan += dt) > 0.7) { scan = 0; const q = find(); if (!q || !now || q.id !== now.id) { clear(); endIn(); gone(WR); WR = null; EYES.clear(); inAt = 9; } now = q; if (now) { people(); writer(); } }
    if (!now) return; try { bring(dt); } catch (e) { if (!bring.e) { bring.e = true; console.error("[station] bring", e); } IN = null; } const p = C.player.pos, d = hyp(now.set.x - p.x, now.set.z - p.z), in_ = inside(now.room, p, 1); if (d > 30) return;
    for (const m of now.counters) eyes(m, dt, false); for (const q of bodies) eyes(q.p, dt, true); if (WR) writes(WR, dt); for (const m of now.desks || []) writes(m, dt);
    if ((air -= dt) < 0) { nth++; air = 5 + H(nth, Math.round(clock), 0x4ba) * 12; if (in_) talk(clamp(1.25 - d / 13, 0.15, 1)); }
  });
  C.stationLife = { brought: function () { return IN; }, here: function () { return now; }, waiting: function () { return bodies.map(function (q) { return q.p; }); } };
})();
