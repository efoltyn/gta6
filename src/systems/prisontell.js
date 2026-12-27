/* ============================================================
   systems/prisontell.js — ONE OF THEM GOES TO A SCREW.

   When a man starts a fight, systems/brain_prison.js decides who saw it and
   who would talk. The report then simply arrived: a screw across the yard knew
   a name nobody had walked over to give him, and nobody ever paid for giving it.

   So he has to go and do it, where everybody can see:

     HE WAITS     till it is over and nobody is looking at him.
     HE WALKS     to the screw with the fewest of the other man's people near,
                  looking back over his shoulder on the way.
     HE TELLS IT  at the screw's side, facing the yard, not looking at him.
     CUT OFF      one of theirs may see where he is going and get there first.
                  Then he was going nowhere, and he goes home.
     THE SCREW    breaks it up if it is still on; else he walks over and pats
                  the man down. What he finds is what is on him.
     WHO SAW      the other man's people who watched him do it know his name,
                  and that is a grievance like any other (prisonplots.js).

     CBZ.prisonTell.take(n, perp)  n means to talk about perp -> true: held till he gets there
     CBZ.prisonTell.on(f, n)       does n know that f told on him or his
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.prisonDuty) return;
  const DUTY = CBZ.prisonDuty, rng = DUTY.rng, now = DUTY.now;
  const pos = (n) => n.group.position, dist = (a, b) => Math.hypot(pos(a).x - pos(b).x, pos(a).z - pos(b).z);
  const carOf = (n) => (CBZ.prisonCars ? CBZ.prisonCars.carOf(n) : -1), nerve = (n) => ((n.personality && n.personality.nerve) || 0.5);
  const inmate = (n) => !!(n && n.group && !n._crowd && n.kind !== "guard" && n.kind !== "warden" && n.gang != null && n.role !== "merchant" && n.role !== "dealer");
  const clear = (a, b) => !(CBZ.verbs && CBZ.verbs.lineBlocked && CBZ.verbs.lineBlocked(a.x, a.y || 0, a.z, b.x, b.z));
  const theirs = (n, o) => n === o || (carOf(n) >= 0 && carOf(n) === carOf(o));
  const KNOWN_S = 900;                                   // how long a man's name stays good for that

  const SAY = {
    call: ["C.O.", "Boss. A minute.", "Excuse me, boss."],
    tell: ["Look at who started that.", "You didn't get it from me.", "Check him. That's all I'm saying.", "Don't look at him. Him."],
    go: ["Keep walking.", "Alright. Move along.", "I heard you. Go."],
    cut: ["Where you going?", "You lost?", "What you need with him?"],
    nowhere: ["Nowhere.", "Just walking.", "Nothing, man."],
    seen: ["I saw that.", "What'd you tell him?", "He's talking to the man."],
  };

  let T = null, clock = 0, home = null;                  // one at a time: { n, perp, at, g, met, stop, cut, filed }

  const fit = (g) => !!(g && g.group && g.kind !== "warden" && !g.dead && !((g.ko || 0) > 0) && !g.asleep && !g.tied && !(g.bribed > 0) && !(g.hunt > 0) && !(g.alert > 0) &&
    !g._escort && !g._yardCase && !g._snitchTask && !g._wardenCall && g.intimidMode !== "scared" && Math.abs(pos(g).y) < 1.2);
  // the screw it costs him least to be seen with
  function screwFor(n, perp) {
    let best = null, bs = 46;
    for (const g of CBZ.guards || []) {
      if (!fit(g)) continue;
      let s = dist(g, n); if (s >= bs) continue;
      for (const m of CBZ.npcs) if (inmate(m) && !m.dead && theirs(m, perp) && dist(m, g) < 9) s += 7;
      if (s < bs) { bs = s; best = g; }
    }
    return best;
  }
  const quiet = () => !(CBZ.prisonRiot && CBZ.prisonRiot.on()) && !(CBZ.lockdown && CBZ.lockdown.active && CBZ.lockdown.active());
  const hold = (n) => !!(CBZ.brain && CBZ.brain.social && CBZ.brain.social.holdReport && CBZ.brain.social.holdReport(n));
  const letDrop = (n, how) => { if (CBZ.prisonBrain && CBZ.prisonBrain.dropReport) CBZ.prisonBrain.dropReport(n, how); };

  function take(n, perp) {
    if (!DUTY.on() || !quiet() || !inmate(n) || !inmate(perp) || !DUTY.able(n)) return false;
    if (T && T.n !== n) return false;
    if (T && (T.met || T.filed)) return false;           // he is in the middle of the last one
    if (!screwFor(n, perp) || !hold(n)) return false;
    if (T) { T.perp = perp; T.at = now(); return true; }
    T = { n, perp, at: now(), g: null, re: 0, on: false, called: false, met: 0, stop: 0, cut: null, filed: false, answered: false, fp: { x: 0, z: 0 } };
    return true;
  }

  function letGo(g) { if (g && T && g._facePt === T.fp) { g._facePt = null; g.pause = 0; } }
  function over(how) {
    if (!T) return;
    const t = T; letGo(t.g); T = null;
    if (!t.filed) letDrop(t.n, how);
    if (t.on) home = { n: t.n, from: t.g ? { x: pos(t.g).x, z: pos(t.g).z } : null, k: t.filed || t.stop ? 1.1 : 0.9 };
  }

  function walk() {
    const t = T; t.on = true;
    if (!DUTY.give(t.n, { kind: "tell", near: true, end(n, D, why) { if (T === t) over(why); }, think })) { over("busy"); return; }
    // one of theirs who can see him, close enough to get there first, with the nerve for it
    let C = null, cd = 11;
    for (const m of CBZ.npcs) if (m !== t.n && inmate(m) && theirs(m, t.perp) && DUTY.free(m) && nerve(m) > 0.45) { const d = dist(m, t.n); if (d < cd && d > 2 && clear(pos(m), pos(t.n))) { cd = d; C = m; } }
    if (C && rng() < 0.4) DUTY.give(C, { kind: "cutoff", near: true, think: cutThink, T: t });
  }
  function think(n, dt, D) {
    const t = T, o = t && t.perp; if (!t || t.n !== n || D.t > 60 || o.dead || o.escaped || o.cuffed || o._lawBy) return null;
    if (t.stop) {                                         // somebody is stood in front of him
      const s = now() - t.stop; if (!t.answered && s > 1.3) { t.answered = true; DUTY.say(n, SAY.nowhere, 1.6); }
      return s < 2.8 && DUTY.able(t.cut) ? DUTY.hold(n, pos(t.cut).x, pos(t.cut).z) : null;
    }
    const p = pos(n);
    if (!t.met) {
      if ((t.re -= dt) < 0 || (t.g && !fit(t.g))) { t.re = 3; const g = t.called && fit(t.g) ? t.g : screwFor(n, o); if (g !== t.g) { letGo(t.g); t.called = false; t.g = g; } }
      if (!t.g) return D.t < 12 ? DUTY.hold(n) : null;
      const q = pos(t.g), d = dist(n, t.g);
      if (d < 4.6 && !t.called) { t.called = true; DUTY.say(n, SAY.call, 1.5); if (!t.g._facePt) t.g._facePt = t.fp; }
      if (t.called) { t.fp.x = p.x; t.fp.z = p.z; t.g.pause = Math.max(t.g.pause || 0, 1.2); }
      if (d > 1.3) return d > 5 && D.t % 4.4 > 3.6 ? DUTY.hold(n, pos(o).x, pos(o).z) : DUTY.go(n, q.x, q.z, 0.92, 1.2);
      t.met = now(); DUTY.say(n, SAY.tell, 2.4);
    }
    const g = t.g, q = pos(g), s = now() - t.met; if (g.dead || (g.ko || 0) > 0 || (g.hunt || 0) > 0 || g._escort) return null;
    g.pause = Math.max(g.pause || 0, 0.6); t.fp.x = p.x; t.fp.z = p.z;
    if (s > 3 && !t.answered) { t.answered = true; DUTY.say(g, SAY.go, 1.6); }
    if (s > 4.1) { file(); return null; }
    // at his side with his eyes on the yard, the way a man stands who is not talking to anybody
    const dx = p.x - q.x, dz = p.z - q.z; return DUTY.hold(n, p.x + dz * 3, p.z - dx * 3);
  }
  function cutThink(m, dt, D) {
    const t = D.T; if (T !== t || t.met || D.t > 13 || !DUTY.of(t.n, "tell")) return null;
    const p = pos(t.n), d = dist(m, t.n);
    if (!t.stop && d > 1.3) {
      let x = p.x, z = p.z; if (t.g) { const q = pos(t.g), l = Math.hypot(q.x - p.x, q.z - p.z) || 1; if (l > 2) { x += (q.x - p.x) / l * 1.1; z += (q.z - p.z) / l * 1.1; } }
      return DUTY.go(m, x, z, 1.5, 0.4) || DUTY.hold(m, p.x, p.z);
    }
    if (!t.stop) { t.stop = now(); t.cut = m; DUTY.say(m, SAY.cut, 2); if (CBZ.prisonBeef) CBZ.prisonBeef.add(m, t.n, 5); }
    DUTY.pose(m, "standoff"); return DUTY.hold(m, p.x, p.z);
  }

  // it is said. The screw has a name, and whoever was watching has one too
  function file() {
    const t = T, n = t.n, o = t.perp, p = pos(n), g = t.g; let saw = null;
    t.filed = true; letGo(g);
    if (CBZ.prisonBrain && CBZ.prisonBrain.fileReport) CBZ.prisonBrain.fileReport(n, g);
    for (const m of CBZ.npcs) {
      if (m === n || !inmate(m) || !DUTY.able(m) || m.asleep || !theirs(m, o)) continue;
      const q = pos(m), d = dist(m, n), y = m.group.rotation.y; if (d > 16 || (d > 4 && (Math.sin(y) * (p.x - q.x) + Math.cos(y) * (p.z - q.z)) / d < 0.25) || !clear(q, p)) continue;
      if (CBZ.npcStare) CBZ.npcStare(m, 4, p);
      if (!saw || m === o) saw = m;
    }
    if (!saw) return;
    n._told = { who: o, car: carOf(o), at: now() };
    if (CBZ.prisonBeef) { CBZ.prisonBeef.add(o, n, 12); if (saw !== o) CBZ.prisonBeef.add(saw, n, 8); }
    if (CBZ.prisonCars && carOf(o) >= 0 && carOf(n) >= 0 && carOf(o) !== carOf(n)) CBZ.prisonCars.addTension(carOf(o), carOf(n), 3);
    if (CBZ.prisonPlots && CBZ.prisonPlots.grudge) CBZ.prisonPlots.grudge(o, n, "rat", 50 + rng() * 120);
    DUTY.say(saw, SAY.seen, 2);
  }

  CBZ.onUpdate(21.45, function (dt) {
    if (!DUTY.on() || !CBZ.npcs || (clock += dt) < 0.25) return; clock = 0;
    if (home) { const h = home; home = null; if (DUTY.free(h.n)) DUTY.walkHome(h.n, h); }
    if (!T || T.on) return;
    const w = now() - T.at, n = T.n, o = T.perp;
    if (w > 45 || !quiet() || n.dead || o.dead || o.escaped || o.cuffed) { over("let it go"); return; }
    // not while it is on, unless it goes on and on; and not while he is being looked at up close
    if (w < 3 || (o.foe && w < 14) || (w < 25 && !(o.ko > 0) && dist(o, n) < 3.5) || !DUTY.free(n)) return;
    walk();
  });
  DUTY.onReset(function () { if (T) letGo(T.g); T = home = null; for (const n of CBZ.npcs || []) if (n) n._told = null; });

  CBZ.prisonTell = {
    take,
    on(f, n) { const t = f && f._told; return !!(t && n && now() - t.at < KNOWN_S && (t.who === n || (t.car >= 0 && t.car === carOf(n)))); },
    state() { return T ? { n: T.n.data && T.n.data.name, perp: T.perp.data && T.perp.data.name, on: T.on, called: T.called, met: !!T.met, stop: !!T.stop, filed: T.filed } : null; },
  };
})();
