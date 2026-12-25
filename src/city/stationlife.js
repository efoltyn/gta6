/* ============================================================
   city/stationlife.js — A POLICE STATION THAT IS OPEN: the man at the counter reads his papers and looks up when somebody comes
   in, the radio on his desk talks to itself, and on the bench sit those who wait. The house itself is not built here: downtown
   it is games/police.js (Precinct 13), in Frontier's towns the sheriff's room of city/shopplans.js.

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
    const b = l.lot.building, S = b.shopPlan; if (l.lot.demolished || !S) return null; const w = S.w, a = w(S.ua, S.wt), c = w(S.ub, S.SD), s = w((S.cu0 + S.cu1) / 2, S.cv + 0.4);
    return { id: "s" + i, x: plan.x, z: plan.z, set: s, room: { minX: Math.min(a.x, c.x), maxX: Math.max(a.x, c.x), minZ: Math.min(a.z, c.z), maxZ: Math.max(a.z, c.z) }, counters: b.vendor && !b.vendor.dead ? [b.vendor] : [] };
  }
  function find() {
    const p = C.player && C.player.pos; if (!p || g.mode !== "city") return null; if (C.frontier && C.frontier.lawPlan) { const s = sheriff(p); if (s) return s; }
    const q = C.cityPrecinct && safe(C.cityPrecinct, null); return q && q.room && hyp(q.x - p.x, q.z - p.z) < 90 ? { id: "precinct", x: q.x, z: q.z, set: q.set, room: q.room, counters: q.counters || [] } : null;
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

  // ---------------------------------------------------------------- eyes. Down on the paper; to the door when it goes; to whoever stands before him
  const EYES = new Map();
  function eyes(m, dt, waits) {
    const N = m && m.char && m.char.neck, me = C.player; if (!N || !m.group || m.dead || m.rage || m.surrender || m.state === "flee" || (m.ko || 0) > 0) return; let e = EYES.get(m); if (!e) EYES.set(m, e = { x: 0, y: 0, see: 0 });
    const dx = me.pos.x - m.pos.x, dz = me.pos.z - m.pos.z, d = hyp(dx, dz), a = wrap(Math.atan2(dx, dz) - m.group.rotation.y), sees = !me.dead && d < 8.5 && Math.abs(a) < 1.7 && inside(now.room, me.pos, 1.2) && Math.abs((me.pos.y || 0) - (m.pos.y || 0)) < 1.6; e.see = sees ? e.see + dt : 0;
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
    if ((scan += dt) > 0.7) { scan = 0; const q = find(); if (!q || !now || q.id !== now.id) { clear(); EYES.clear(); } now = q; if (now) people(); }
    if (!now) return; const p = C.player.pos, d = hyp(now.set.x - p.x, now.set.z - p.z), in_ = inside(now.room, p, 1); if (d > 30) return;
    for (const m of now.counters) eyes(m, dt, false); for (const q of bodies) eyes(q.p, dt, true);
    if ((air -= dt) < 0) { nth++; air = 5 + H(nth, Math.round(clock), 0x4ba) * 12; if (in_) talk(clamp(1.25 - d / 13, 0.15, 1)); }
  });
  C.stationLife = { here: function () { return now; }, waiting: function () { return bodies.map(function (q) { return q.p; }); } };
})();
