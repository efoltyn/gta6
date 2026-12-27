/* ============================================================
   systems/prisonduty.js — A MAN WITH SOMETHING TO DO.

   Everything the yard does together (two men on a stretcher, a ring round a
   fight, a man stepping into your path, a lookout, a sit-down, a barricade)
   needs an inmate to stop being himself for a while and carry out one order.
   Each of those used to be a new state in ai.js. This is the one seam:

     CBZ.prisonDuty.give(n, D)   D = { kind, think(n, dt, D) -> speed | null,
                                       end(n, D, why), near (draw him at any
                                       range), hard (keeps it through a hunt) }
     CBZ.prisonDuty.of(n, kind)  his duty (of that kind) or null
     CBZ.prisonDuty.drop(n, why)
     CBZ.prisonDuty.free(n)      may he be taken for one right now?
     CBZ.prisonDuty.think(n, dt) ai.js asks this once, after the gun, the law
                                 and the cuffs: null = no duty, carry on

   and the few moves every one of those orders is made of:

     go(n, x, z, k, stop)  walk there at k x his own pace -> speed, 0 = there
     sidle(n, x, z, k, stop, fx, fz)  the same, front kept to (fx, fz)
     hold(n, x, z)         stand where he is, turned to a point -> 0
     say(n, pool|text)     one short line over his head
     walkHome(n, o)        a whole duty: off to his own people's ground
     onReset(fn)           a new run started

   A duty is over the moment something realer has him: a fight, the law, a
   gun, a knockout, a death. Nobody has to remember to give him back.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || typeof CBZ.onUpdate !== "function") return;

  const rng = () => (CBZ.econ && CBZ.econ.rng ? CBZ.econ.rng() : Math.random());
  const on = () => !!(CBZ.game && CBZ.game.mode === "escape");
  const now = () => (CBZ.game && +CBZ.game.elapsed) || 0;

  function able(n) {
    return !!(n && n.group && !n.dead && !((n.ko || 0) > 0) && !n.escaped && !n._crowd && !n.cuffed && !n._borne && !n._ward);
  }
  function free(n, who) {
    if (n && n._rioting && who !== "riot") return false;                 // (systems/prisonriot.js has him)
    if (!able(n) || n._duty || n._demand || n._medicFor || n._lawBy || n.foe || n.asleep) return false;
    if ((n.huntPlayer || 0) > 0 || n.intimidMode || (n._routT || 0) > 0 || (n._confineT || 0) > 0 || (n._lawHeldT || 0) > 0) return false;
    if (n._propLie || n._propBed || n._cellPose) return false;
    if (CBZ.prisonTrade && CBZ.prisonTrade.partner && CBZ.prisonTrade.partner() === n) return false;
    const s = n.aiState;
    if (s && s !== "wander" && s !== "socialize" && s !== "rumorHuddle") return false;
    if (CBZ.cellblock && CBZ.cellblock.held && CBZ.cellblock.held(n)) return false;
    return !(CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(n));
  }
  function give(n, D) {
    if (!able(n) || !D || !D.think) return false;
    if (n._duty) drop(n, "replaced");
    D.t = 0; D.at = now();
    n._duty = D;
    n.aiState = "duty"; n.foe = null; n.social = null; n.pause = 0; n.aiTimer = 0;
    n._spd = 0;
    if (n.char) n.char.fightStance = false;
    if (CBZ.prisonCars && n._carErrand) CBZ.prisonCars.release(n);
    // out of his seat first (the mover leaves a seated man alone until he is up)
    if (n._propSeat && CBZ.rest && CBZ.rest.up) { try { CBZ.rest.up(n); } catch (e) {} }
    if (CBZ.prisonBrain && CBZ.prisonBrain.stoodUp) CBZ.prisonBrain.stoodUp(n, 25);
    return true;
  }
  function pose(n, name) {
    const ch = n && n.char;
    if (!ch) return;
    if (name) { ch.pose = name; n._dutyPose = name; }
    else if (n._dutyPose) { if (ch.pose === n._dutyPose) ch.pose = null; n._dutyPose = null; }
  }
  function drop(n, why) {
    const D = n && n._duty;
    if (!D) return;
    n._duty = null;
    pose(n, null);
    if (n.aiState === "duty") { n.aiState = "wander"; n.aiTimer = 0.4 + rng() * 0.8; if (n.target) n.target.set(n.group.position.x, 0, n.group.position.z); }
    const M = CBZ.moves;
    if (M && M.posture && !((n.ko || 0) > 0) && !n.dead) { const p = M.posture(n); if (p === "kneel") M.stand(n); else if (p === "crouch") M.crouch(n, false); }
    if (D.end) { try { D.end(n, D, why || "done"); } catch (e) { console.warn("[duty] end", e); } }
  }
  function think(n, dt) {
    const D = n._duty;
    if (!D) return null;
    if (!on() || !able(n)) { drop(n, "down"); return null; }
    if (n.aiState !== "duty") { drop(n, "taken"); return null; }
    if ((n.huntPlayer || 0) > 0 && !D.hard) { drop(n, "hunt"); return null; }
    D.t += dt;
    if (D.t - (D.up || 0) > 12) { D.up = D.t; if (CBZ.prisonBrain && CBZ.prisonBrain.stoodUp) CBZ.prisonBrain.stoodUp(n, 25); }   // nobody sits him down meanwhile
    let v = null;
    try { v = D.think(n, dt, D); } catch (e) { console.warn("[duty] " + D.kind, e); v = null; }
    if (v == null || v !== v) { drop(n, "done"); return null; }
    return v;
  }

  // ---- the moves -------------------------------------------------------------
  function go(n, x, z, k, stop) {
    const p = n.group.position, d = Math.hypot(x - p.x, z - p.z);
    // (npc.js's mover brakes to 0.3 of a point and calls it there)
    if (d <= Math.max(0.34, stop || 0)) { n.target.set(p.x, 0, p.z); return 0; }
    const M = CBZ.moves;
    if (M && M.posture) { const q = M.posture(n); if (q === "kneel" || q === "sit") { M.stand(n); n.target.set(p.x, 0, p.z); return 0; } }
    n.target.set(x, 0, z); n.pause = 0; n._faceTTL = 0;
    return (n.baseSpeed || n.speed || 2) * (k == null ? 1 : k);
  }
  // the same with his front kept to a point: sideways, backward, whatever it takes
  function sidle(n, x, z, k, stop, fx, fz) { const v = go(n, x, z, k, stop); face(n, fx, fz); return v; }
  function face(n, x, z) {
    const p = n.group.position;
    n._faceYaw = Math.atan2(x - p.x, z - p.z); n._faceTTL = 0.35;
  }
  function hold(n, x, z) {
    n.target.set(n.group.position.x, 0, n.group.position.z);
    if (x != null) face(n, x, z);
    return 0;
  }
  function say(n, text, secs) {
    if (!n || !text || !CBZ.prisonSay) return false;
    const t = Array.isArray(text) ? text[(rng() * text.length) | 0] : text;
    try { return CBZ.prisonSay(n, t, { secs: secs || 2, force: true }); } catch (e) { return false; }
  }

  /* WHERE A MAN GOES WHEN HE IS DONE: his own people's ground if he is anywhere
     near it, else away from here (x, z) by eight metres of floor he can stand on. */
  function homeOf(n, x, z) {
    const PC = CBZ.prisonCars, c = PC ? PC.carOf(n) : -1, p = n.group.position, Y = PC && c >= 0 && PC.CARS[c] ? PC.CARS[c].yard : null;
    if (Y && p.z < 70 && p.z > -4 && Math.hypot(Y.x - (x == null ? p.x : x), Y.z - (z == null ? p.z : z)) > 6) {
      for (let i = 0; i < 6; i++) { const a = rng() * 6.283, r = 1.4 + rng() * 1.6, hx = Y.x + Math.cos(a) * r, hz = Y.z + Math.sin(a) * r; if (!CBZ.prisonNav || CBZ.prisonNav.standable(hx, hz)) return { x: hx, z: hz }; }
    }
    const a0 = x == null ? rng() * 6.283 : Math.atan2(p.z - z, p.x - x);
    for (let i = 0; i < 12; i++) {
      const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5 + (rng() - 0.5) * 0.3, r = 8 - (i > 6 ? 3 : 0), hx = p.x + Math.cos(a) * r, hz = p.z + Math.sin(a) * r;
      if (!CBZ.prisonNav || CBZ.prisonNav.standable(hx, hz)) return { x: hx, z: hz };
    }
    return { x: p.x, z: p.z };
  }
  // off he goes, nothing to do with him. o: { from:{x,z}, k pace, wait, pose, line }
  function walkHome(n, o) {
    o = o || {}; const H = homeOf(n, o.from && o.from.x, o.from && o.from.z), wait = o.wait || 0;
    return give(n, { kind: o.kind || "home", near: !!o.near, think(m, dt, D) {
      if (D.t < wait) { pose(m, o.pose || null); return hold(m, o.from && o.from.x, o.from && o.from.z); }
      if (!D.go) { D.go = 1; pose(m, null); if (o.line) say(m, o.line, 1.8); }
      const v = go(m, H.x, H.z, o.k || 0.95, 0.9);
      return v > 0 && D.t < wait + 30 ? v : null;
    } });
  }

  // ---- a new run -------------------------------------------------------------
  const resets = [];
  let last = 0, was = false, sweep = 0;
  function wipe() {
    for (const n of CBZ.npcs || []) if (n) { n._duty = null; if (n.aiState === "duty") n.aiState = "wander"; pose(n, null); }
    for (const f of resets) { try { f(); } catch (e) { console.warn("[duty] reset", e); } }
  }
  CBZ.onUpdate(0.5, function () {
    const t = now(), here = on();
    if ((here && t < last - 0.5) || (was && !here)) wipe();
    last = t; was = here;
    // (a man killed or knocked out mid-order stops thinking: his order ends here)
    if (here && (sweep = (sweep + 1) % 30) === 0) for (const n of CBZ.npcs || []) if (n && n._duty && !able(n)) drop(n, "down");
  });

  // nearest screw on his feet, and how far
  const _g = { g: null, d: 1e9 };
  function nearScrew(x, z) {
    _g.g = null; _g.d = 1e9;
    for (const g of CBZ.guards || []) {
      if (!g || g.dead || (g.ko || 0) > 0 || g.asleep || !g.group) continue;
      const p = g.group.position; if (Math.abs(p.y) > 1.2) continue;      // (the tower is not coming)
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < _g.d) { _g.d = d; _g.g = g; }
    }
    return _g;
  }

  CBZ.prisonDuty = {
    give, drop, think, free, able, on, rng, now, pose,
    of(n, kind) { const D = n && n._duty; return D && (!kind || D.kind === kind) ? D : null; },
    go, sidle, face, hold, say, nearScrew, homeOf, walkHome,
    onReset(f) { resets.push(f); },
  };
})();
