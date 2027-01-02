/* ============================================================
   city/warhome.js — A WAR IS ALSO AT HOME.

   THE SIREN. The enemy's jets come for a block near you (city/warroom.js
   tickRaids). Half a minute before they are sent the sirens of the town you are
   in go off. People drop what they are doing and run for the nearest door
   (city/streetlife.js shelter; the residents here), and the street is empty when
   the bombs fall. You can do what they do, or what nobody is there to see. Some
   seconds after the last bomb one long even note: it is over, and they come out.

   DARK. From the first raid on, for as long as the war lasts, the city shows no
   light at night: CBZ.blackoutAsk.war = 1 (core/daynight.js and the lamps answer it).
   What shines then is somebody's own headlights.

   Only in a country at war with one that has jets, and only while you are in it: the one you hold, or live in.
   Cost: a look twice a second; the residents near you while they run.
   PUBLIC: CBZ.warHome = { state(), step(dt), siren(on) }
   LOAD: after city/warroom.js, city/streetlife.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ;
  if (!CBZ || CBZ.warHome) return;
  const WARN = 27, PLAIN = 48, AFTER = 13, LONGEST = 116, NOTE = 9;       // s: before they are sent (to a President; to anybody else, who has nobody to push him down a stair); after the last bomb; at most; the even note
  const REACH = 150;                                         // m: whose residents run
  const R = { phase: "none", t: 0, bombT: null, n: 0, raided: false, war: null, hid: [], run: [] };
  let acc = 0, pushT = 0;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function city() { return !!CBZ.game && CBZ.game.mode === "city" && CBZ.game.state === "playing"; }
  function war() {
    const W = CBZ.warroom, PW = CBZ.polwar, id = W && W.home ? W.home() : null; if (!id || !PW || !PW.activeWarFor) return null;
    const w = PW.activeWarFor(id); return w && !w.ended ? { w: w, id: id, foe: w.sides[0] === id ? w.sides[1] : w.sides[0] } : null;
  }
  function street(on) { if (CBZ.streetLife && CBZ.streetLife.shelter) CBZ.streetLife.shelter(on); }

  // ---- the people who live here (the passers-by are streetlife's) ----------------------------------
  function doors() {
    const A = CBZ.city && CBZ.city.arena, out = [], P = you(); if (!A || !P) return out;
    (A.lots || []).forEach(function (l) { const d = l && l.building && l.building.door; if (d && !l.demolished && Math.abs(d.x - P.x) < REACH + 60 && Math.abs(d.z - P.z) < REACH + 60) out.push(d); });
    return out;
  }
  function civil(p) {
    return p && !p.dead && !p._parked && !p._crowd && !p.staffPost && !p._post && !p.vendor && !p.controlled && !p.companion && !p.recruited && !p.gang && !p.inCar && !p._npcAttached && !p.restraint && !p.rage &&
      !p.moveOrder && !(p.ko > 0) && !p.cop && (p.kind || "civilian") === "civilian" && p.group && p.pos;
  }
  function everybodyIn() {
    const P = you(), D = doors(); if (!P || !D.length || !CBZ.cityPeds) return;
    for (const p of CBZ.cityPeds) {
      if (!civil(p) || Math.hypot(p.pos.x - P.x, p.pos.z - P.z) > REACH) continue;
      let b = null, bd = 120; for (const d of D) { const q = Math.hypot(d.x - p.pos.x, d.z - p.pos.z); if (q < bd) { bd = q; b = d; } }
      if (b) R.run.push({ p: p, d: b, v: 3 + (R.run.length * 7 % 10) / 10 });
    }
  }
  function drop(p) { if (p.moveOrder && p.moveOrder._sir) p.moveOrder = null; }
  function running() {
    const now = CBZ.now || 0;
    for (let i = R.run.length - 1; i >= 0; i--) {
      const q = R.run[i], p = q.p; if (p.dead || p._parked || p.rage || p.controlled || p.restraint) { drop(p); R.run.splice(i, 1); continue; }
      p.moveOrder = { _sir: true, x: q.d.x, z: q.d.z, speed: q.v, stop: 0.5, face: null, t: now };
      if (Math.hypot(q.d.x - p.pos.x, q.d.z - p.pos.z) > 1.7) continue;
      // in at the door, and through it: he is off the street once he stands behind it and nobody sees him
      drop(p); R.run.splice(i, 1);
      const nx = q.d.nx || 0, nz = q.d.nz || 0, w = war();
      const inside = function (b) { if (!w || R.phase === "clear") return; b._parked = true; b.group.visible = false; R.hid.push(q); };
      if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(p, { route: [{ x: q.d.x, z: q.d.z, door: true }, { x: q.d.x + nx * 2.6, z: q.d.z + nz * 2.6 }], remove: inside, tag: "warhome" }); else inside(p);
    }
  }
  // out again, a few at a time, each at his own door, and never out of nothing in front of you
  function comeOut() {
    let n = 0;
    for (let i = R.hid.length - 1; i >= 0 && n < 2; i--) {
      const q = R.hid[i], p = q.p, nx = q.d.nx || 0, nz = q.d.nz || 0, s = (i % 3 - 1) * 0.6; if (p.dead) { R.hid.splice(i, 1); continue; }
      // (before the door or, if that is looked at, a step behind it: he comes out of it)
      const at = [-1.1, 2.2].map(function (m) { return { x: q.d.x + nx * m + nz * s, y: p.pos.y, z: q.d.z + nz * m - nx * s }; }).filter(function (c) { return !CBZ.unseen || CBZ.unseen(c); })[0]; if (!at) continue;
      R.hid.splice(i, 1); n++; p._parked = false; p.group.visible = true;                                                        // (n points into the room)
      p.pos.x = at.x; p.pos.z = at.z; if (CBZ.bodyTeleported) safe(function () { CBZ.bodyTeleported(p); });
      if (p.group.position !== p.pos) p.group.position.copy(p.pos); if (p.target && p.target.set) p.target.set(p.pos.x - nx * 6, 0, p.pos.z - nz * 6);
    }
  }

  // ---- the sound: it climbs and falls; when it is over, one even note --------------------------------
  let S = null;
  function sound(dt) {
    const on = city() && R.phase !== "none"; if (!on && !S) return;
    const X = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null, bus = CBZ.audioSfxBus ? CBZ.audioSfxBus() : null; if (!X || !bus || X.state !== "running") return;
    try {
      if (!S) {
        const g = X.createGain(), lp = X.createBiquadFilter(), a = X.createOscillator(), b = X.createOscillator();
        g.gain.value = 0.0001; lp.type = "lowpass"; lp.frequency.value = 900; a.type = b.type = "sawtooth"; a.frequency.value = 190; b.frequency.value = 285;
        a.connect(lp); b.connect(lp); lp.connect(g); g.connect(bus); a.start(); b.start(); S = { g: g, a: a, b: b, quiet: 0, ph: 0 };
      }
      S.ph += dt; const f = R.phase === "clear" ? 415 : 205 + 215 * (0.5 - 0.5 * Math.cos(S.ph * Math.PI * 2 / 7.5));
      S.a.frequency.setTargetAtTime(f, X.currentTime, 0.25); S.b.frequency.setTargetAtTime(f * 1.5, X.currentTime, 0.25); S.g.gain.setTargetAtTime(on ? 0.05 : 0.0001, X.currentTime, on ? 0.7 : 1.4);
      if (on) S.quiet = 0; else if ((S.quiet += dt) > 6) { S.a.stop(); S.b.stop(); S.g.disconnect(); S = null; }
    } catch (e) { S = null; }
  }

  // ---- the raid ------------------------------------------------------------------------------------------
  function start() { R.phase = "warn"; R.t = 0; R.bombT = null; R.n++; R.raided = true; street(true); everybodyIn(); }
  function clear() { R.phase = "clear"; R.t = 0; street(false); R.run.forEach(function (q) { drop(q.p); }); R.run.length = 0; }
  function look(dt) {
    const w = war(); if (w && R.war !== w.w) { R.war = w.w; R.raided = false; }
    R.t += dt;
    if (!w && R.phase === "warn") clear();                                             // (peace)
    const due = w && CBZ.warroom.raidIn ? CBZ.warroom.raidIn() : null;
    // it runs down only while you are in the country and they still have jets, and jumps up again when they have been sent
    if (R.phase === "none") { if (due != null && due <= (CBZ.warroom.nation && CBZ.warroom.nation() ? WARN : PLAIN)) start(); }
    else if (R.phase === "warn") { if (R.bombT != null && (R.bombT += dt) > AFTER || R.t > LONGEST) clear(); }
    else if (R.t > NOTE) R.phase = "none";
    const h = CBZ.cityHour ? +safe(CBZ.cityHour, 12) : 12, v = w && R.raided && (h >= 20 || h < 6) ? 1 : 0; if (!w) R.war = null;
    (CBZ.blackoutAsk || (CBZ.blackoutAsk = {})).war = v;      // (one of those who may ask for it: never the number itself)
  }
  let heard = false;
  function listen() { const P = CBZ.presidency; if (heard || !P || !P.on) return; heard = true; P.on("airstrike", function (e) { const w = war(); if (w && R.phase === "warn" && e && (e.attacker === w.foe || e.target === w.id || e.nation === w.id)) R.bombT = 0; }); }

  function step(dt) {
    if (!city()) { if (R.phase !== "none" || R.hid.length) { R.run.length = R.hid.length = 0; street(false); R.phase = "none"; } sound(dt); return; }
    listen(); acc += dt; pushT += dt; if (acc >= 0.5) { look(acc); acc = 0; }
    if (pushT >= 0.2 && (R.run.length || R.hid.length)) { pushT = 0; if (R.run.length) running(); if (R.hid.length && R.phase !== "warn") comeOut(); }
    sound(dt);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.47, step);
  CBZ.warHome = { step: step, state: function () { return { phase: R.phase, t: Math.round(R.t), running: R.run.length, inside: R.hid.length, raids: R.n, dark: (CBZ.blackoutAsk && CBZ.blackoutAsk.war) || 0 }; }, siren: function (on) { if (on) { if (R.phase === "none") start(); } else if (R.phase === "warn") clear(); } };
})();
