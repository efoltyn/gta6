/* ============================================================
   warlord/ending.js — THE DAY THERE IS NOBODY LEFT TO FIGHT (W.ending)

   You hold the island. Nothing tells you so. The warlords who are left and the
   old men who keep the wells walk in from every side, on foot, and stand round
   you. One at a time they come up. The warlords go down on one knee and put a
   rifle on the sand. The ones who hate you do not, and that is a decision. The
   old men have carried water.

   Then one of your own asks what happens now, and there are three answers:
   keep it, give the wells back, or go home. Whichever it is, you see it done,
   and that is the end of the campaign. Ride off while they are still queuing
   and they put the rest down where they stand; the question comes after you.

   events.js notices the win (checkVictory) and hands it here. If this cannot
   be staged (a war on the doorstep, a storm, two days of never stopping) the
   plain ending still comes. State is S.flags.end { d, say }.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord;
  if (!W || !W.state) return;
  const S = W.state, clamp = W.clamp;
  const N = W.ending = {};
  let ctx = null, C = null, X = null, M = null;
  let Z = null;                                  // the scene, while there is one
  const first = function (s) { return String(s && s.name || "").split(" ")[0]; };
  const nm = function (w) { return String(w.name).split(" ").slice(0, 2).join(" "); };
  const gy = function (x, z) { const D = W.desert; return D.renderHeightAt ? D.renderHeightAt(x, z) : D.heightAt(x, z); };
  const mood = function (id) { return W.envoys ? W.envoys.mood(id) : 0; }, temper = function (id) { return W.envoys ? W.envoys.temper(id) : "lion"; };

  const YIELD = {
    wolf: "I'd have burned it before I gave it to any of the others.", merchant: "It cost four hundred. I'd like somebody to write that down.",
    lion: "You did it the hard way. Here.", fox: "I always said it would be you. Ask anyone.", heir: "My father carried this.",
  };
  const KEEP = { wolf: "No. Come and take it out of my hand.", merchant: "I'll keep mine. We both know what a promise is worth.", lion: "I'll kneel when you've earned it. You haven't.", fox: "I seem to have forgotten mine.", heir: "You don't get this one." };

  /* ---------------------------------------------------------------- who comes */
  function guests() {
    const L = [], T = W.territory, lords = (W.warlords && W.warlords.list ? W.warlords.list() : []).filter(function (w) { return w && w.alive && !w.peer; });
    const held = function (w) { return T && T.held ? T.held(w.id).length : 0; };
    lords.sort(function (a, b) { return held(b) - held(a); }).slice(0, 4).forEach(function (w) {
      const s = W.makeSoldier("veteran", "ak47", { id: 650000 + w.idx }); s.name = nm(w); s.armour = "plate";
      const ally = W.warlords.allied("you", w.id), m = mood(w.id);
      L.push({ s: s, band: { warlordId: w.id, faction: "warlord", colour: w.colour, name: w.name, id: "end" + w.id, men: [s] }, lord: w, proud: !ally && m < -30, say: ally ? "I told them we'd be standing here one day." : YIELD[temper(w.id)] });
    });
    // the ones you finished: somebody still brings the rifle
    const fell = (S.flags.ev && S.flags.ev.fell) || [];
    fell.slice(-2).forEach(function (f, i) {
      const w = W.warlords.warlord ? W.warlords.warlord(f.id) : null, s = W.makeSoldier("soldier", "ak47", { id: 651000 + i });
      L.push({ s: s, band: { warlordId: f.id, faction: "warlord", colour: w ? w.colour : 0x8a7a5c, name: f.name, id: "endx" + i, men: [s] }, lord: null, gun: 1, say: i ? "This was his. Nobody wants to carry it." : "He said to bring you this if it went badly." });
    });
    // the old men of the wells: the two who like you best, the one who likes you least
    const O = W.oasis, P = (S.outposts || []).slice(); if (O && O.rec) P.sort(function (a, b) { return O.rec(b).fond - O.rec(a).fond; });
    (P.length > 3 ? [P[0], P[1], P[P.length - 1]] : P).forEach(function (o, k) {
      const r = O && O.rec ? O.rec(o) : { fond: 0, fear: 0 };
      L.push({ s: C.folkMan(o, 90, "trader"), band: null, water: 1, say: r.fear > 45 && r.fond < 10 ? "The boys want to know if it's over. So do I." : r.fond > 24 ? "You found that well when it was mud. We remember who dug." : ["The water's still there. It's all we've got to give you.", "I've buried four of you people. You're the first I've met.", "My son is in one of your ranks. He says you feed them."][k % 3] });
    });
    return L;
  }
  const slot = function (i, n, r) { const a = Z.y + (n > 1 ? (i / (n - 1) - 0.5) * 2.5 : 0); return { x: Z.x + Math.sin(a) * r, z: Z.z + Math.cos(a) * r, yaw: a + Math.PI }; };
  const _t = { x: 0, z: 0, yaw: 0 };

  function open() {
    const G = guests(); if (!G.length) return false;
    Z = { st: "come", t: 0, y: S.you.yaw, x: S.you.x, z: S.you.z, L: [], G: G, i: 0, guns: [], wait: 0, in: 0, far: 0 };
    G.forEach(function (g, i) {
      // out of the open ground in front and to the sides, never out of the sea
      let p = null; for (let k = 0; k < 6 && !p; k++) { const q = slot(i, G.length, 92 - k * 9 + (i % 3) * 7); if (W.desert.onLand(q.x, q.z)) p = q; } if (!p) p = slot(i, G.length, 14);
      const a = X.man({ key: "end" + i, s: g.s, band: g.band, x: p.x, z: p.z, yaw: p.yaw, group: "ending" });
      a.rush = 3.4; Z.L.push(a);
      X.go(a, a.x, a.z, { pace: 1.9, near: 0.5, as: g.water ? "jar" : null, then: g.water ? "jar" : "stand", track: function () { const q = slot(i, G.length, 8.6); _t.x = q.x; _t.z = q.z; _t.yaw = q.yaw; return _t; }, done: function () { if (Z) Z.in++; } });
    });
    M.voice("Somebody's coming. On foot. All round us.");
    return true;
  }

  /* ---------------------------------------------------------------- one at a time */
  function lay(a, side) {
    const q = W.props && W.props.gun ? W.props.gun("ak47") : null; if (!q) return;
    const x = a.x + Math.sin(a.yaw) * 0.75, z = a.z + Math.cos(a.yaw) * 0.75;
    q.rotation.set(0, a.yaw + 1.4 + side * 0.2, Math.PI / 2); q.position.set(x, gy(x, z) + 0.05, z); CBZ.scene.add(q); Z.guns.push(q);
    if (X.snd) X.snd("drop", x, z);
  }
  function next() {
    if (!Z || Z.st !== "one") return; const z = Z, i = z.i++, a = z.L[i], g = z.G[i];
    if (!a) { ask(); return; }
    const n = z.L.length, home = slot(i, n, 8.6), off = (i - (n - 1) / 2) * 0.5, front = { x: z.x + Math.sin(z.y) * 3.3 + Math.cos(z.y) * off, z: z.z + Math.cos(z.y) * 3.3 - Math.sin(z.y) * off };
    const back = function (secs) { X.run(a, [{ act: a.act, secs: secs || 0.2 }, { x: home.x, z: home.z, yaw: home.yaw, near: 0.4, act: "listen" }]); M.after((secs || 0.2) + 1.1, function () { if (Z === z) next(); }); };
    const here = function (q) { q.face = Math.atan2(S.you.x - q.x, S.you.z - q.z); };
    X.free(a); a.face = null;
    if (g.water) {
      X.run(a, [{ x: front.x, z: front.z, near: 0.4, as: "jar", act: "pour", secs: 2.2, start: function (q) { here(q); X.snd("water", q.x, q.z); X.say(q, g.say, { important: true }); if (M.refill) M.refill(12); } }, { act: "bow", secs: 1.2 }], function () { back(); });
    } else if (g.proud) {
      X.run(a, [{ x: front.x, z: front.z, near: 0.4, as: "guard", act: "guard", secs: 0.8, start: here }], function () { if (Z !== z) return; X.say(a, KEEP[temper(g.lord.id)], { important: true }); defy(z, a, g, back); });
    } else {
      X.run(a, [{ x: front.x, z: front.z, near: 0.4, as: "guard", act: "kneel", secs: 1.3, start: here, end: function (q) { if (Z === z) lay(q, i & 1 ? 1 : -1); } }, { act: "bow", secs: 1.7, start: function (q) { X.say(q, g.say, { important: true }); } }], function () { back(); });
    }
  }
  /* He is standing in front of your whole army with a rifle in his hands. */
  function defy(z, a, g, back) {
    z.open = 1; let told = 0;
    const yes = function () { if (told) return; told = 1; z.open = 0; S.fame += 6; X.say(a, "Then I'll see you on the road.", { important: true }); X.act(a, "stand"); back(1.6); };
    z.no = yes;
    ctx.verbs({ title: nm(g.lord).toUpperCase(), options: [
      { label: "LET HIM KEEP IT", on: yes },
      { label: "TAKE IT FROM HIM", kind: "bad", on: function () {
        if (told) return; told = 1; z.open = 0;
        const L = M.detail(2); if (!L.length) { told = 0; yes(); return; }
        L.forEach(function (q, k) {
          const s = k ? 1 : -1, w = a.yaw; X.go(q, a.x + Math.cos(w) * s * 0.75, a.z - Math.sin(w) * s * 0.75, { pace: 2.4, near: 0.35, then: "scold", done: function (p) {
            p.face = Math.atan2(a.x - p.x, a.z - p.z); if (k || Z !== z) return;
            X.act(a, "stung"); X.snd("slap", a.x, a.z); M.after(1.3, function () { if (Z !== z) return; lay(a, 1); X.act(a, "bound"); X.say(a, "You'll want to count them every night, then.", { important: true }); L.forEach(function (r) { r.face = null; M.home(r); }); back(1.8); });
          } });
        });
      } },
    ] });
  }

  /* ---------------------------------------------------------------- what now */
  function mine() {
    const L = W.captains && W.captains.list ? W.captains.list().filter(function (c) { return c.s && !C.away[c.s.id] && M.where(c.s.id); }) : [];
    return L.sort(function (a, b) { return b.loyalty - a.loyalty; });
  }
  function step(s) { const p = M.where(s.id); C.away[s.id] = 1; return X.man({ key: "a" + s.id, s: s, x: p.x, z: p.z, yaw: p.yaw, group: "ending" }); }
  function ask() {
    const z = Z, caps = mine(), s = caps.length ? caps[0].s : S.army[0];
    z.st = "ask";
    if (!s || !M.where(s.id)) { choice(z); return; }
    const a = z.cap = step(s), y = z.y + 0.9; z.caps = caps;
    X.go(a, z.x + Math.sin(y) * 1.9, z.z + Math.cos(y) * 1.9, { pace: 1.8, yaw: y + Math.PI, near: 0.3, done: function (q) { q.face = Math.atan2(S.you.x - q.x, S.you.z - q.z); if (Z !== z) return; X.talk([[q, "That's all of them.", "talk"], [q, "What happens now?", "stand"]], function () { choice(z); }); } });
  }
  function choice(z) {
    if (Z !== z || z.open || z.done) return; z.open = 1; z.no = function () { M.after(5, function () { choice(z); }); };
    const pick = function (f) { return function () { if (Z !== z || z.done) return; z.open = 0; f(z); }; };
    ctx.verbs({ title: "THEY ARE WAITING", options: [
      { label: "KEEP ALL OF IT", kind: "hot", on: pick(keep) }, { label: "GIVE THE WELLS BACK", kind: "good", on: pick(give) }, { label: "GO HOME", on: pick(leave) },
    ] });
  }
  const finish = function (z, t, title, why) { z.done = { t: t, title: title, why: why }; };
  // every rifle you own goes off at once, and everybody in the ring gets lower
  function keep(z) {
    z.st = "keep"; const L = M.detail(8), y = z.y + Math.PI;
    L.forEach(function (a, i) {
      const o = (i - (L.length - 1) / 2) * 1.15; X.go(a, z.x + Math.sin(y) * 2.6 + Math.cos(y) * o, z.z + Math.cos(y) * 2.6 - Math.sin(y) * o, { pace: 2.6, yaw: z.y, near: 0.4, then: "volley" });
      a.onBeat = function (q) { if (CBZ.sfx) CBZ.sfx("shoot_carbine", { dist: Math.hypot(q.x - S.you.x, q.z - S.you.z) }); };
    });
    z.L.forEach(function (a, i) { if (!z.G[i].proud) M.after(4.6 + i * 0.35, function () { if (Z === z) { X.free(a); X.act(a, "kneel"); } }); });
    if (z.cap) M.after(1, function () { if (Z === z) X.say(z.cap, "Then somebody had better find you a chair.", { important: true }); });
    finish(z, 13, "THE DESERT WARLORD", "You kept it. Every well, every road, every rifle on the island. They bow when you ride past, and while they are down there they count your men.");
  }
  // the old men go first. Nobody picks the rifles up again
  function give(z) {
    z.st = "give"; const old = z.L.filter(function (a, i) { return z.G[i].water; });
    if (old[0]) M.after(0.8, function () { if (Z === z) X.say(old[0], "Say that again. Slower.", { important: true }); });
    z.L.forEach(function (a, i) {
      M.after((z.G[i].water ? 3 : 5) + i * 0.6, function () { if (Z !== z) return; X.free(a); a.face = null; const p = slot(i, z.L.length, 90); X.run(a, [{ act: "bow", secs: 1.3 }, { x: p.x, z: p.z, pace: 1.7, near: 3 }]); });
    });
    if (z.cap) M.after(6, function () { if (Z === z) X.say(z.cap, "And the rifles?", { important: true }); });
    S.fame += 20; if (W.oasis && W.oasis.rec) (S.outposts || []).forEach(function (o) { const r = W.oasis.rec(o); r.fond = clamp(r.fond + 60, -100, 100); r.fear = 0; });
    finish(z, 16, "THE MAN WHO GAVE IT BACK", "You gave the wells back to the men who dug them. The rifles are still lying where they were put down. Sand gets into everything here, and nobody has cleaned them.");
  }
  // the ring opens. Some of yours come with you and some of them have a life here
  function leave(z) {
    if (z.done) return; z.st = "leave";
    z.L.forEach(function (a, i) { const n = z.L.length, s = i < n / 2 ? -1 : 1, k = i < n / 2 ? i : n - 1 - i, y = z.y; X.free(a); a.face = null; const f = 5 + k * 2.2; X.go(a, z.x + Math.sin(y) * f + Math.cos(y) * s * 2.8, z.z + Math.cos(y) * f - Math.sin(y) * s * 2.8, { pace: 1.5, yaw: y - s * Math.PI / 2, near: 0.4, then: "stand" }); });
    let come = 0; const say = [];
    (z.caps || []).slice(0, 4).forEach(function (c) { if (c.loyalty >= 60) { come++; say.push([c.s, ["I'll get my blanket.", "About time.", "I never liked the food here."][come % 3]]); } else say.push([c.s, ["I'll stay. Somebody has to.", "I've planted something. I want to see if it comes up."][say.length % 2]]); });
    say.forEach(function (r, i) { M.after(1.2 + i * 2.4, function () { if (Z === z) X.say(z.cap && z.cap.s === r[0] ? z.cap : M.mouth(r[0]), r[1], { important: true }); }); });
    const with_ = S.army.filter(function (s) { return (s.battles || 0) >= 4; }).length;
    finish(z, 15 + say.length * 1.5, "GONE HOME", "You looked at it for a while and then you went home." + (with_ > 1 ? " " + with_ + " of the men who had been there from early on went with you." : " Nobody went with you.") + " They argue about whose island it is now, but they do it at a table.");
    z.go = 1;
  }

  /* ---------------------------------------------------------------- the clock */
  function clear() {
    if (!Z) return; const z = Z; Z = null;
    z.guns.forEach(function (q) { CBZ.scene.remove(q); }); X.drop("ending"); X.hush();
    if (z.cap) delete C.away[z.cap.s.id];
    X.of("fetch").forEach(function (a) { if (a.act === "volley" || a.act === "scold") M.home(a); });
  }
  function quietNow() {
    if ((ctx.verbsOpen && ctx.verbsOpen()) || (W.captains && W.captains.busy()) || (W.envoys && W.envoys.busy()) || (W.camp && W.camp.on()) || (W.air && W.air.storm() > 0.25) || (W.outpost && W.outpost.current && W.outpost.current())) return false;
    if (S.hour < 6.5 || S.hour > 18.5) return false;                       // they come in daylight, so that everybody can see it
    for (let i = 0; i < S.bands.length; i++) if (S.bands[i].mood === "hunt" && Math.hypot(S.bands[i].x - S.you.x, S.bands[i].z - S.you.z) < 700) return false;
    return true;
  }
  function tick(dt) {
    const f = S.flags.end; if (!f) return;
    if (S.flags.ev && S.flags.ev.over) { clear(); return; }
    if (!Z) {
      if (S.day > f.d + 1) { S.flags.end = null; W.events.plainEnd(); return; }
      if ((f.w = (f.w || 0) + dt) > 3 && quietNow() && !open()) { S.flags.end = null; W.events.plainEnd(); }
      return;
    }
    const z = Z, d = Math.hypot(S.you.x - z.x, S.you.z - z.z); z.t += dt;
    if (z.st === "come") {
      // until they are close they are walking to wherever you are
      if (C.speed() > 0.6 && z.in < z.L.length * 0.5) { z.x = S.you.x; z.z = S.you.z; z.y = S.you.yaw; }
      if (!z.rein && z.L.some(function (a) { return Math.hypot(a.x - S.you.x, a.z - S.you.z) < 24; })) { z.rein = 1; C.stop(); }
      if (z.in >= z.L.length || (z.t > 70 && z.in > 0) || z.t > 110) { z.st = "one"; X.block("ending", z.x, z.z, 1.4); M.after(1.2, function () { if (Z === z) next(); }); }
      return;
    }
    if (z.st === "ask" && !z.open && !z.done && (z.asked = (z.asked || 0) + dt) > 30) { z.asked = 0; choice(z); }      // he never got to you
    if (z.open && ctx.verbsOpen && !ctx.verbsOpen()) { z.open = 0; if (z.no) z.no(); }
    if (z.done) { z.wait += dt; if (z.wait > z.done.t || (z.go && d > 38 && z.wait > 6)) { const e = z.done; X.unblock("ending"); clear(); S.flags.end = null; W.events.over("won", e.why, e.title); } return; }
    // you have seen enough of them: the rest go down where they stand, and he catches up with you
    if (z.st === "one" && d > 26 && (z.far += dt) > 2) {
      if (z.open) { z.open = 0; if (ctx.verbsOpen()) ctx.closeVerbs(); }
      X.hush(); for (let i = z.i; i < z.L.length; i++) if (!z.G[i].water && !z.G[i].proud) { const a = z.L[i]; X.free(a); X.act(a, "kneel"); lay(a, i & 1 ? 1 : -1); }
      z.x = S.you.x; z.z = S.you.z; z.y = S.you.yaw; ask();
    }
  }

  // events.js: he holds enough of it. True if it is being seen to
  N.begin = function () {
    if (!C || !X || !M || !W.events) return false;
    if (!S.flags.end) S.flags.end = { d: S.day };
    return true;
  };
  N.audit = function () { return Z ? { st: Z.st, t: Math.round(Z.t), in: Z.in, of: Z.L.length, at: Z.i, guns: Z.guns.length, open: !!Z.open, done: Z.done ? Z.done.title : null } : S.flags.end || null; };

  W.module("ending", Object.assign(N, {
    needs: ["campaign", "cast", "march", "events", "warlords", "envoys", "captains", "oasis"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast; M = W.march;
      C.extras.push(function (dt) { tick(Math.min(0.5, dt)); });
      const wipe = function () { X.unblock("ending"); clear(); };
      W.on("phase:leave:campaign", wipe); W.on("newgame", wipe); W.on("loaded", wipe);
    },
  }));
})();
