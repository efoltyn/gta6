/* ============================================================
   warlord/oasis.js — SOMEBODY LIVES HERE (W.oasis)

   Four kinds of place stood on this island with their people parked at anchors
   like chess pieces, and everything those people wanted from you arrived as a
   page of text about somewhere else. This gives them a day and a reason.

   THE DAY. At a well they haul, carry, water the animals and sit in the shade.
   At a camp a sergeant is teaching four farmhands to kneel together. At a depot
   the crates move. The market sleeps until dusk and then haggles until dawn.
   At night they go in through their own doors; in a sandstorm they run for them.

   THE LARDER. Every place has stores (0..100). They run down by themselves,
   raiders carry them off, and caravans bring them back: real parties of traders
   on real roads, each one going to whoever is emptiest. Prices follow it. So a
   caravan you robbed is a dear rifle next week, and one you walked in is not.

   THE HEADMAN. He comes out to meet you, or stands in his door if he has heard
   about you. Sit on his mat and he will say who has passed, what he needs, who
   wants to leave with you, and he will remember what you took.

   State is S.flags.town. Where a thing goes and what it holds is hashed off the
   place and the day; only the living movement of it rolls dice.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const S = W.state, TAU = Math.PI * 2, clamp = W.clamp;
  const O = W.oasis = {};
  let ctx = null, C = null, X = null, M = null;
  const pick = function (a) { return a[(Math.random() * a.length) | 0]; };
  const gy = function (x, z) { const D = W.desert; return D.renderHeightAt ? D.renderHeightAt(x, z) : D.heightAt(x, z); };
  const first = function (s) { return String(s.name || "").split(" ")[0]; };
  const cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
  const title = function (t) { return String(t).toLowerCase().replace(/(^|\s|-)\S/g, function (q) { return q.toUpperCase(); }); };
  const dist = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const byId = function (id) { for (let i = 0; i < S.outposts.length; i++) if (S.outposts[i].id === id) return S.outposts[i]; return null; };
  const bandOf = function (id) { for (let i = 0; i < S.bands.length; i++) if (S.bands[i].id === id) return S.bands[i]; return null; };
  const feel = function (k, o) { if (W.captains) W.captains.feel(k, o); };
  const nudge = function (n, w) { if (W.events && W.events.nudge) W.events.nudge(n, w); };

  /* ============================================================ THE BOOKS */
  const FULL = { well: 60, camp: 48, depot: 56, market: 64 };
  function F() { let f = S.flags.town; if (!f) f = S.flags.town = { at: {}, guard: null, raids: [], shy: 0 }; return f; }
  // stores, how they like you, how they fear you
  function rec(o) {
    const f = F();
    return f.at[o.id] || (f.at[o.id] = { st: Math.round(FULL[o.kind] - 14 + W.hash01(o.x, o.z, 91) * 26), fond: 0, fear: 0, owed: null, taxed: -9, dug: -30, men: null, menDay: -9, sold: {}, met: 0 });
  }
  O.rec = rec;
  function like(o, d) { const r = rec(o); r.fond = clamp(r.fond + d, -100, 100); return r; }
  function dread(o, d) { const r = rec(o); r.fear = clamp(r.fear + d, 0, 100); return r; }
  function word(fond, fear) { for (let i = 0; i < S.outposts.length; i++) { like(S.outposts[i], fond); dread(S.outposts[i], fear); } }
  // what everything costs here this week
  O.tide = function (o) { const r = rec(o); return clamp(1 + (56 - r.st) / 150 - clamp(r.fond, -60, 60) / 500, 0.74, 1.5); };
  // an empty place gets no deliveries until somebody walks one in
  O.supplied = function (o) { return rec(o).st > 18 || W.hash01(o.x, S.day, 77) < 0.25; };

  function dawn() {
    const f = F();
    for (let i = 0; i < S.outposts.length; i++) {
      const o = S.outposts[i], r = rec(o);
      r.st = clamp(r.st - (o.kind === "well" ? 1.2 : 2.4) - (S.day < f.shy ? 2 : 0), 0, 100);
      r.fond *= 0.985; r.fear *= 0.95;
    }
    f.raids = f.raids.filter(function (q) { return bandOf(q.b); });
    if (S.day > 1 && f.raids.length < 2 && W.hash01(S.day, (S.seed | 0) % 997, 411) < 0.45) muster();
  }
  /* A CREW THAT LIVES OFF ONE PLACE. They camp an hour out and come in every
     second day with empty sacks. */
  function muster() {
    const f = F(), L = S.outposts.filter(function (o) { return o.kind !== "depot" && rec(o).st > 34 && !f.raids.some(function (q) { return q.o === o.id; }); });
    if (!L.length || !W.events || !W.events.spawnNear) return null;
    const o = L[Math.floor(W.hash01(S.day, 5, 412) * L.length) % L.length];
    const n = Math.round(6 + W.hash01(S.day, 9, 413) * 9 + S.army.length * 0.3);
    let p = null;
    for (let i = 0; i < 14 && !p; i++) { const a = W.hash01(S.day, i, 414) * TAU, d = 1100 + W.hash01(S.day, i, 415) * 700, x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d; if (W.desert.onLand(x, z) && W.desert.slopeAt(x, z) < 0.3) p = { x: x, z: z }; }
    if (!p) return null;
    const b = W.events.spawnNear({ size: n, faction: "bandit", name: title(o.name).toUpperCase() + " RAIDERS", r: 1500, cooldown: 0 });
    b.x = p.x; b.z = p.z; b.kind = "raiders"; b.hostile = 0.6; b.raid = o.id; b.lair = p; b.mood = "roam"; b.goal = { x: p.x, z: p.z, why: "", tag: "lair" };
    f.raids.push({ b: b.id, o: o.id, day: S.day });
    return b;
  }

  /* ============================================================ THE ROADS
     campaign.js asks where a party is going; for two kinds of party the answer
     is a job. `tag` on the goal is what they were doing when they got there. */
  function goalFor(b) {
    const g = b.goal, at = g && g.tag && dist(b, g) < 6 ? g : null;
    // walked round whatever was in the way: back to where it was going
    if (at && at.tag === "way") return at.next;
    if (g && g.tag && !at && (b.raid || b.kind === "caravan")) {
      const y = Math.atan2(g.x - b.x, g.z - b.z), next = g.tag === "way" ? g.next : g;
      for (let i = 0; i < 6; i++) { const w = y + (i % 2 ? 1 : -1) * (0.9 + (i >> 1) * 0.5 + W.hash01(b.x, b.z, i) * 0.3), x = b.x + Math.sin(w) * 380, z = b.z + Math.cos(w) * 380; if (W.desert.onLand(x, z)) return { x: x, z: z, why: g.why, tag: "way", next: next }; }
    }
    if (b.raid) {
      const o = byId(b.raid); if (!o) return null;
      if (at && at.tag === "sack") { sack(b, o); b.pause = 34; return { x: b.lair.x, z: b.lair.z, why: "", tag: "lair" }; }
      if (at && at.tag === "lair") {
        // two nights' worth of eating, then back for more
        b.pause = 45 * (20 + W.hash01(S.day, b.x, 21) * 16);
        const a = Math.atan2(b.lair.x - o.x, b.lair.z - o.z); return { x: o.x + Math.sin(a) * 30, z: o.z + Math.cos(a) * 30, why: o.name, tag: "sack" };
      }
      return { x: b.lair.x, z: b.lair.z, why: "", tag: "lair" };
    }
    if (b.kind !== "caravan" || !S.outposts.length) return null;
    const here = at && at.tag === "trade" ? byId(at.o) : null;
    if (here) { unload(b, here); b.pause = 55; }
    const f = F(), gd = f.guard && f.guard.b === b.id ? f.guard : null;
    let to = gd ? byId(gd.to) : null;
    if (!to) {
      let bs = -1e9;
      for (let i = 0; i < S.outposts.length; i++) {
        const o = S.outposts[i]; if (o === here) continue;
        const k = (100 - rec(o).st) / 70 - dist(o, b) / 6500 + W.hash01(i, S.day, b.men.length) * 0.7;
        if (k > bs) { bs = k; to = o; }
      }
    }
    if (!to) return null;
    const a = Math.atan2(b.x - to.x, b.z - to.z) + (W.hash01(b.men.length, to.x, 3) - 0.5);
    return { x: to.x + Math.sin(a) * 42, z: to.z + Math.cos(a) * 42, why: to.name, tag: "trade", o: to.id };
  }
  function unload(b, o) {
    const r = rec(o), was = r.st;
    r.st = clamp(r.st + 9 + b.men.length * 0.9, 0, 100);
    b.gold += 20 + Math.round((100 - was) * 0.5);
    if (W.outpost && W.outpost.restock && S.day !== r.dl) { r.dl = S.day; W.outpost.restock(o); }
    const f = F();
    if (f.guard && f.guard.b === b.id && f.guard.to === o.id) delivered(b, o);
    if (T && T.o === o) { T.load = 4; T.from = b; if (T.head && !T.head.out && !T.busy) X.say(T.head, pick(["Salt! And about time.", "Mind the jars. Mind the jars!", "Four days late. Sit, sit."])); }
  }
  function sack(b, o) {
    const r = rec(o); r.st = clamp(r.st - 15, 0, 100); r.hit = S.day; b.gold += 25;
    if (T && T.o === o) { panic("Raiders! Inside!"); T.sack = { b: b, n: 3, t: 0 }; }
  }

  /* A CARAVAN HAS CAMELS IN IT. Drawn for anyone near enough to count them. */
  function drawStrings() {
    for (let i = 0; i < S.bands.length; i++) {
      const b = S.bands[i];
      if (b.kind !== "caravan" || Math.abs(b.x - S.you.x) > 760 || Math.abs(b.z - S.you.z) > 760) continue;
      const n = clamp(2 + (b.men.length >> 1), 2, 6), s = Math.sin(b.yaw || 0), c = Math.cos(b.yaw || 0);
      for (let k = 0; k < n; k++) { const back = 5 + k * 3.7, sway = Math.sin(k * 2.1 + b.men.length) * 0.5; C.beast("cv" + b.id + k, "camel:led", b.x - s * back + c * sway, b.z - c * back - s * sway, b.yaw || 0); }
    }
  }

  /* ============================================================ GUARDING ONE
     No days are skipped. They walk, you walk, and somebody else has seen them. */
  function guardFee(b) { return Math.round((50 + (W.payroll ? W.payroll() : 0) * 1.2 + b.men.length * 9) / 5) * 5; }
  function meet(b) {
    // the three things you can do to a caravan besides shoot at it
    if (b.kind !== "caravan" || b.prey) return null;
    const g = b.goal && b.goal.tag === "trade" ? b.goal : goalFor(b), to = g && byId(g.o), f = F(), L = [];
    if (to && !f.guard && S.army.length >= 4) { const fee = guardFee(b); L.push({ label: "GUARD THEM", note: "$" + fee + " at " + title(to.name), on: function () { hireGuard(b, g, to, fee); } }); }
    if (b.toll !== S.day) { const t = 20 + b.men.length * 6, mine = ours(b.x, b.z); L.push({ label: mine ? "ROAD TAX" : "TAKE A TOLL", note: "$" + t, kind: mine ? "" : "bad", on: function () { toll(b, t, mine); } }); }
    return L;
  }
  function ours(x, z) { const R = W.territory && W.territory.at ? W.territory.at(x, z) : null; return !!(R && W.territory.owner && W.territory.owner(R.id || R) === "you"); }
  function onward(b, secs) { b.held = false; b.mood = "roam"; b.pause = secs || 2; b.cooldown = 30; b._brokeOff = true; }
  function envoy(b, key) {
    const s = b.men[0], y = Math.atan2(b.x - S.you.x, b.z - S.you.z), d = Math.min(16, dist(b, S.you) * 0.8);
    return X.man({ key: key + b.id, s: s, band: b, x: S.you.x + Math.sin(y) * d, z: S.you.z + Math.cos(y) * d, yaw: y + Math.PI, group: "road" });
  }
  function toYou(a, o) {
    a.rush = a.rush || 3.1;
    X.go(a, a.x, a.z, { pace: 1.8, near: 0.4, as: o.as || null, then: o.then || "stand", track: function () { const y = S.you.yaw + (o.off || 0.3); return { x: S.you.x + Math.sin(y) * 1.9, z: S.you.z + Math.cos(y) * 1.9 }; }, done: function (q) { q.face = Math.atan2(S.you.x - q.x, S.you.z - q.z); o.done(q); } });
  }
  function goBack(a, b) { a.face = null; X.go(a, b.x, b.z, { pace: 2.4, near: 2, track: function () { return bandOf(b.id) || a; }, done: function (q) { X.gone(q); } }); }
  function hireGuard(b, g, to, fee) {
    F().guard = { b: b.id, to: to.id, fee: fee, d0: dist(b, to), t: 0, far: 0, trap: W.hash01(b.men.length, S.day, 31) < 0.75 ? 1 : 0 };
    b.goal = g; onward(b, 7);
    const a = envoy(b, "cg");
    toYou(a, { done: function (q) { X.talk([[q, "You in front, us behind, nobody running.", "bow"], [q, title(to.name) + ", " + M.bearing(to.x - b.x, to.z - b.z) + ". Paid when the last camel sits down.", "point"]], function () { goBack(q, b); }); } });
  }
  function toll(b, t, mine) {
    b.toll = S.day; onward(b, 9);
    const a = envoy(b, "ct"); a.wait = 1.2;
    toYou(a, { then: "pay", done: function (q) {
      W.earn(t); b.gold = Math.max(0, b.gold - t); X.snd("coins", q.x, q.z);
      X.talk([[q, mine ? pick(["The road's been quiet. That's worth something.", "Count it. I always count it."]) : pick(["We paid at the last place too.", "Take it. Take it and let us by.", "My father drove this road for nothing."]), "pay"]], function () { goBack(q, b); });
      if (mine) { feel("paid", { quiet: true }); } else { word(-2.5, 3); feel("robbed", { k: 0.4, wait: 3 }); }
    } });
  }
  function delivered(b, o) {
    const f = F(), g = f.guard; f.guard = null; like(o, 12); S.fame += 2;
    const near = dist(b, S.you) < 340, pay = g.fee + (g.saved ? Math.round(g.fee * 0.4 / 5) * 5 : 0);
    feel("guarded", { wait: 6 }); nudge(2, "paid work, done properly");
    if (!near) { W.earn(pay); return; }
    const a = envoy(b, "cp");
    toYou(a, { then: "pay", done: function (q) { W.earn(pay); X.snd("coins", q.x, q.z); X.talk([[q, g.saved ? "Every bale, and I still have my ears. There's extra in there." : "Every bale. Here.", "pay"], [q, "I'll tell them who brought us in.", "bow"]], function () { goBack(q, b); }); } });
  }
  function stepGuard(dt) {
    const f = F(), g = f.guard;
    if (!g) return;
    const b = bandOf(g.b), to = byId(g.to);
    if (!b || !to) { f.guard = null; if (to) like(to, -10); M.voice("They're finished. We were meant to be there."); feel("left", { quiet: true }); return; }
    g.t += dt;
    if (b.mood === "flee") b.mood = "roam";
    const d = dist(b, S.you), left = dist(b, to);
    g.far = d > 650 ? g.far + dt : Math.max(0, g.far - dt * 2);
    if (g.far > 14 && !g.warned) { g.warned = 1; M.voice("We're losing them. The caravan is " + M.bearing(b.x - S.you.x, b.z - S.you.z) + "."); }
    if (g.far < 4) g.warned = 0;
    if (g.far > 75) { f.guard = null; like(to, -8); M.voice("They have stopped waiting for us."); return; }
    if (g.trap && left < g.d0 * 0.62 && left > 900 && W.events && W.events.spawnNear) {
      g.trap = 0;
      const y = Math.atan2(to.x - b.x, to.z - b.z) + 0.35, x = b.x + Math.sin(y) * 760, z = b.z + Math.cos(y) * 760;
      if (W.desert.onLand(x, z)) { const r = W.events.spawnNear({ size: Math.round(b.men.length + 3 + S.army.length * 0.45), faction: "bandit", name: "ROAD THIEVES", r: 900, cooldown: 0 }); r.x = x; r.z = z; r.kind = "raiders"; r.hostile = 1; r.prey = b.id; r.mood = "roam"; r.goal = { x: b.x, z: b.z, why: "" }; g.r = r.id; }
    }
    const r = g.r && bandOf(g.r);
    if (!r) return;
    const e = dist(r, b);
    if (r.mood !== "flee") { r.mood = "roam"; r.pause = 0; r.goal = { x: b.x, z: b.z, why: "" }; }
    if (e < 420 && !g.cry) { g.cry = 1; M.voice("Riders on the caravan! " + cap(M.bearing(r.x - S.you.x, r.z - S.you.z)) + "!"); b.pause = 6; X.snd("horn", b.x, b.z, { R: 700, vol: 0.8 }); }
    if (dist(r, S.you) < 260 && e < 300) { r.mood = "hunt"; r.think = 2; r.cooldown = 0; return; }       // you are in the way, so it is you
    if (e < 34) {
      g.bite = (g.bite || 0) + dt; b.pause = 2;
      if (g.bite > 9) { S.bands.splice(S.bands.indexOf(b), 1); r.gold += b.gold; r.prey = 0; r.kind = "raiders"; r.goal = null; const w = W.props && W.props.wreck; O.left(b.x, b.z, w ? 1 : 0); }
    }
  }
  /* what is left of one: bales in the sand where it stood, for two days */
  O.left = function (x, z) { const f = F(); (f.spill || (f.spill = [])).push({ x: Math.round(x), z: Math.round(z), d: S.day, n: 3 }); if (f.spill.length > 6) f.spill.shift(); };

  /* ============================================================ A TOWN, UP CLOSE */
  let T = null, seekT = 0;
  O.here = function () { return T ? T.o : null; };
  const BED = function (o) { return o.kind === "market" ? S.hour > 6.2 && S.hour < 16.5 : S.hour > 21.6 || S.hour < 5.3; };
  // the places in each kind, in its own meters (props.js)
  const MAT = { well: [-9.3, 7.6], camp: [-1.2, 9.4], depot: [8.4, 5.4], market: [0.8, 9.2] };
  const EXTRA = { well: ["jar", "jar", "shade"], camp: ["sergeant", "drill", "drill", "drill", "drill"], depot: ["crate", "tally"], market: ["shop", "shop", "shop", "shop", "tea"] };
  function at(x, z) { return { x: T.o.x + x * T.c + z * T.s, z: T.o.z - x * T.s + z * T.c }; }
  function face(p, q) { return Math.atan2(q.x - p.x, q.z - p.z); }

  function arrive(o) {
    const g = C.outpostGroup(o), list = g && g.userData.folk;
    if (!list || !list.length || !C.folkMan) return;
    T = { o: o, r: rec(o), g: g, s: Math.sin(g.rotation.y), c: Math.cos(g.rotation.y), yaw: g.rotation.y, men: [], doors: [], t: 0, chat: 4, load: 0, busy: null, hello: 0, beasts: [], drill: 0, drillT: 0 };
    const D = (g.userData.near && g.userData.near.userData.doors) || [];
    for (let i = 0; i < D.length; i++) { const p = at(D[i].x, D[i].z), q = at(D[i].ix, D[i].iz); T.doors.push({ x: p.x, z: p.z, ix: q.x, iz: q.z }); }
    const mt = MAT[o.kind], mp = at(mt[0], mt[1]), out = Math.atan2(o.x - mp.x, o.z - mp.z);
    T.mat = { x: mp.x, z: mp.z, yaw: out, head: { x: mp.x + Math.cos(out) * 0.62, z: mp.z - Math.sin(out) * 0.62 }, you: { x: mp.x - Math.cos(out) * 0.62, z: mp.z + Math.sin(out) * 0.62 } };
    T.tea = teaMat(T.mat); CBZ.scene.add(T.tea);
    const pad = function (x, z, r) { const p = at(x, z); X.block("town", p.x, p.z, r); };
    if (o.kind === "well") { pad(9.5, -4.5, 2.2); pad(2.5, 3, 5.6); pad(-3, -8, 1.6); pad(-9.5, -3, 1.9); const a = at(-4.0, -9.9), b = at(-1.5, -10.2); T.beasts.push({ x: a.x, z: a.z, yaw: T.yaw + 0.25 }, { x: b.x, z: b.z, yaw: T.yaw - 0.15 }); }
    if (o.kind === "camp") for (let i = 0; i < 3; i++) { const a = -1.3 + i * 1.3; pad(Math.cos(a) * 5.2, Math.sin(a) * 5.2, 0.9); }
    if (o.kind === "depot") pad(-8.5, 8, 2.2);
    const asleep = BED(o), used = {};
    for (let k = 0; k < list.length; k++) {
      const f = list[k], p = at(f.x, f.z);
      if (Math.hypot(f.x - mt[0], f.z - mt[1]) < 1.6) { used.mat = 1; continue; }                // the headman sits there
      const job = f.role === "guard" ? "guard" : f.role === "trader" ? "sell" : o.kind === "market" ? (f.role === "hand" ? "sell" : "shop") : o.kind === "well" ? (f.role === "idler" ? "shade" : k === 2 ? "draw" : "groom") : o.kind === "depot" ? (f.role === "hand" ? "crate" : "shade") : f.role === "hand" ? "cook" : "shade";
      person("f" + o.id + ":" + k, C.folkMan(o, k, f.role), p, T.yaw + f.yaw, job, asleep);
    }
    const E = EXTRA[o.kind];
    for (let i = 0; i < E.length; i++) { const d = T.doors[i % Math.max(1, T.doors.length)] || at(i - 2, 0), role = E[i] === "sergeant" ? "guard" : E[i] === "tally" ? "trader" : "hand"; const a = person("x" + o.id + ":" + i, C.folkMan(o, 40 + i, role), { x: d.x + i * 0.4, z: d.z }, T.yaw, E[i], asleep); a.n = i; }
    const h = person("h" + o.id, C.folkMan(o, 90, "trader"), T.mat.head, T.mat.yaw, "head", asleep && o.kind !== "market"); h.act = h.hidden ? "stand" : "sitTea"; h.low = h.hidden ? 0 : 1; T.head = h;
    // they have seen you coming for a while; what they do about it depends on you
    T.r.met = S.day;
  }
  function person(key, s, p, yaw, job, asleep) {
    const a = X.man({ key: key, s: s, x: p.x, z: p.z, yaw: yaw, group: "town" });
    a.job = job; a.post = { x: p.x, z: p.z, yaw: yaw }; a.gait = 1.15 + W.hash01(s.id, 2, 7) * 0.4; a.wait = W.hash01(s.id, 3, 7) * 3;
    if (asleep && job !== "guard") a.hidden = true;
    T.men.push(a); return a;
  }
  function depart() {
    if (!T) return;
    if (T.seat) getUp(true);
    CBZ.scene.remove(T.tea); X.drop("town"); X.unblock("town"); T = null;
  }
  // a mat, a tray with a pot on it, two glasses: something to sit down to
  let teaGeo = null;
  function teaMat(m) {
    const P = W.props, g = new THREE.Group();
    if (!teaGeo) { const L = function (q, n) { return new THREE.LatheGeometry(q.map(function (v) { return new THREE.Vector2(v[0], v[1]); }), n || 12); }; teaGeo = { mat: new THREE.BoxGeometry(2.7, 0.03, 1.7, 6, 1, 4), tray: L([[0, 0], [0.24, 0], [0.27, 0.03], [0.26, 0.03], [0.235, 0.012], [0, 0.012]], 18), pot: L([[0, 0], [0.07, 0.005], [0.085, 0.06], [0.05, 0.13], [0.028, 0.15], [0.032, 0.165], [0, 0.2]], 14), spout: new THREE.CylinderGeometry(0.008, 0.016, 0.13, 6), glass: L([[0, 0], [0.022, 0], [0.027, 0.07], [0.023, 0.07], [0.019, 0.01], [0, 0.01]], 10), hem: new THREE.BoxGeometry(0.13, 0.034, 1.72) }; }
    const add = function (geo, key, x, y, z, rz) { const q = new THREE.Mesh(geo, P.mat(key)); q.position.set(x, y, z); q.rotation.z = rz || 0; q.castShadow = q.receiveShadow = true; g.add(q); return q; };
    add(teaGeo.mat, "burlap", 0, 0.02, 0); add(teaGeo.hem, "boxRed", -1.2, 0.02, 0); add(teaGeo.hem, "boxRed", 1.2, 0.02, 0);
    add(teaGeo.tray, "metal", 0, 0.04, 0.42); add(teaGeo.pot, "metal", -0.03, 0.05, 0.42); add(teaGeo.spout, "metal", 0.09, 0.15, 0.42, -0.9); add(teaGeo.glass, "dates", 0.13, 0.05, 0.36); add(teaGeo.glass, "dates", 0.1, 0.05, 0.53);
    g.position.set(m.x, gy(m.x, m.z), m.z); g.rotation.y = m.yaw;
    return g;
  }

  /* ============================================================ GOING IN AND COMING OUT */
  function doorOf(a) { let b = null, bd = 1e9; for (let i = 0; i < T.doors.length; i++) { const d = dist(T.doors[i], a) + ((a.s.id + i) % 3) * 4; if (d < bd) { bd = d; b = T.doors[i]; } } return b; }
  function inside(a, run) {
    const d = doorOf(a); if (!d || a.hidden || a.going) return; a.going = 1;
    X.free(a); a.rush = run ? 4.4 : 0; if (run) a.wait = Math.random() * 0.5;
    X.run(a, [{ x: d.x, z: d.z, near: 0.6, pace: run ? 4 : a.gait }, { x: d.ix, z: d.iz, near: 0.35, pace: run ? 3 : 1.1, end: function () { a.hidden = true; a.going = 0; } }]);
  }
  function outside(a) { if (!a.hidden) return; a.hidden = false; a.going = 0; const d = doorOf(a); if (d && a.job !== "head") { a.x = d.ix; a.z = d.iz; } a.wait = Math.random() * 6; a.rush = 0; }
  function panic(text) { if (!T) return; T.scared = 26; const L = T.men.filter(function (a) { return !a.hidden && !a.hold; }); if (L[0]) X.say(L[0], text, { important: true }); L.forEach(function (a) { if (a.job !== "guard") inside(a, true); }); }

  /* ============================================================ THE WORK
     Each trade is a short list of things done in an order, picked again when it
     runs out. */
  function rim(i) { const w = at(9.5, -4.5), a = T.yaw + [2.9, 4.6, 1.2, 5.6][i % 4], p = { x: w.x + Math.sin(a) * 2.75, z: w.z + Math.cos(a) * 2.75 }; p.yaw = face(p, w); return p; }
  function stallOf(o) { const q = { well: [-8.2, -2.6], camp: [-5.6, 4.8], depot: [-7.2, 6.5], market: [0, 0] }[o.kind]; return at(q[0], q[1]); }
  const HAGGLE = [["How much?", "For you? The same."], ["That's not silver.", "It's nearly silver."], ["Two for one.", "One for one, and I don't laugh."], ["My brother paid less.", "Your brother is a thief."], ["Is it fresh?", "It was alive when you walked in."]];
  function work(a) {
    const o = T.o, r = T.r;
    if (T.load > 0 && T.from && (a.job === "crate" || a.job === "draw" || a.job === "cook" || a.job === "jar" || a.job === "shop") && bandOf(T.from.id)) {
      // the caravan is in: everybody with a back carries
      T.load--; const b = T.from, st = stallOf(o), i = T.load;
      return X.run(a, [{ x: b.x + (i % 2 ? 1.6 : -1.6), z: b.z - 4 - i, near: 1.2, pace: 1.7, act: "tend", secs: 2.2 }, { x: st.x + (i % 3) * 0.8, z: st.z + 0.6, as: "lug", act: "stretch", secs: 2.6, pace: 1.15, start: function (q) { X.snd("drop", q.x, q.z); T.load += Math.random() < 0.5 ? 1 : 0; } }]);
    }
    switch (a.job) {
      case "guard": { const p = a.post, k = (a.k = (a.k + 1) % 2) ? 1 : -1, y = p.yaw + Math.PI / 2, x = p.x + Math.sin(y) * 3.4 * k, z = p.z + Math.cos(y) * 3.4 * k; return X.run(a, [{ x: x, z: z, yaw: p.yaw, as: "guard", act: "guard", pace: 1.05, secs: 5 + Math.random() * 9 }]); }
      case "draw": { const w = rim(0), t = at(-3.0, -6.7); return X.run(a, [{ x: w.x, z: w.z, yaw: w.yaw, act: "haul", secs: 6.5, end: function (q) { X.snd("water", q.x, q.z); } }, { x: t.x, z: t.z, yaw: T.yaw + Math.PI, as: "bucket", act: "pour", secs: 2.6, pace: 1.1, start: function (q) { X.snd("water", q.x, q.z); } }]); }
      case "jar": { const w = rim(1 + (a.n || 0)), d = doorOf(a) || w; return X.run(a, [{ x: w.x, z: w.z, yaw: w.yaw, as: "jar", act: "tend", secs: 4.5, start: function (q) { X.snd("water", q.x, q.z, { vol: 0.6 }); } }, { x: d.x, z: d.z, as: "jar", pace: 1.05, near: 0.6 }, { x: d.ix, z: d.iz, as: "jar", near: 0.4, pace: 0.9, end: function () { a.hidden = true; } }, { secs: 7 + Math.random() * 9, end: function () { a.hidden = false; } }, { x: d.x, z: d.z, as: "jar", near: 0.6 }]); }
      case "groom": { const b = T.beasts[0]; if (!b) break; return X.run(a, [{ x: b.x + Math.cos(b.yaw) * 1.05, z: b.z - Math.sin(b.yaw) * 1.05, yaw: b.yaw - Math.PI / 2, act: "groom", secs: 14 }, { x: a.post.x, z: a.post.z, yaw: a.post.yaw, act: "hip", secs: 6 }]); }
      case "crate": { const n = (a.k = a.k + 1), f = at(-4 + (n % 3) * 3, -5.7), t = at(-6.6 + (n % 2) * 0.9, 5.4); return X.run(a, [{ x: f.x, z: f.z, yaw: T.yaw + Math.PI, act: "tend", secs: 2.4 }, { x: t.x, z: t.z, as: "lug", pace: 1.05, act: "stretch", secs: 2.8, start: function (q) { X.snd("drop", q.x, q.z); } }]); }
      case "tally": { const p = at(-4.6, 3.4); return X.run(a, [{ x: p.x, z: p.z, yaw: T.yaw + Math.PI, act: "listen", secs: 8 }, { x: p.x, z: p.z, yaw: T.yaw + Math.PI, act: "point", secs: 2.6, start: function (q) { X.say(q, pick(["That is thirty-one. Where is thirty-two?", "Not there. There.", "Label up! Label up!"]), { ear: 60 }); } }]); }
      case "cook": { const p = at(4.1, -0.3 + (a.s.id & 1)), c = at(5.2, 0); return X.run(a, [{ x: p.x, z: p.z, yaw: face(p, c), act: "stir", secs: 11, beat: function (q) { X.snd("ladle", q.x, q.z, { R: 40 }); } }, { x: a.post.x, z: a.post.z, yaw: a.post.yaw, act: "hip", secs: 8 }]); }
      case "sergeant": { const p = at(-4.2, 0); return X.run(a, [{ x: p.x, z: p.z, yaw: T.yaw + Math.PI / 2, act: "hip", secs: 60 }]); }
      case "drill": { const p = at(-1.4, -2.4 + ((a.n || 1) - 1) * 1.5); return X.run(a, [{ x: p.x, z: p.z, yaw: T.yaw - Math.PI / 2, as: "guard", act: "guard", secs: 60 }]); }
      case "sell": return X.run(a, [{ x: a.post.x, z: a.post.z, yaw: a.post.yaw, act: pick(["stand", "talk", "hip", "listen", "table"]), secs: 6 + Math.random() * 8 }]);
      case "tea": { const L = T.men.filter(function (q) { return q !== a && !q.hidden && !q.to; }), q = pick(L.length ? L : [a]), y = q.yaw; return X.run(a, [{ x: q.x + Math.sin(y) * 1.1, z: q.z + Math.cos(y) * 1.1, yaw: y + Math.PI, as: "bowl", act: "pour", secs: 3 }, { act: "stand", secs: 3 }]); }
      case "shop": {
        const L = T.men.filter(function (q) { return q.job === "sell" && !q.hidden; }); if (!L.length) break;
        const v = L[(Math.random() * L.length) | 0], x = v.post.x + Math.sin(v.post.yaw) * 1.9 + (Math.random() - 0.5), z = v.post.z + Math.cos(v.post.yaw) * 1.9, d = doorOf(a), h = pick(HAGGLE), steps = [{ x: x, z: z, near: 0.4, yaw: v.post.yaw + Math.PI, act: "talk", secs: 5.5, start: function (q) { if (dist(q, S.you) < 45) { X.say(q, h[0], { ear: 50, force: false }); M.after(2.3, function () { if (T && !v.out && !v.hidden) { X.act(v, "talk"); X.say(v, h[1], { ear: 50, force: false }); } }); } } }];
        if (Math.random() < 0.45 && r.st > 12 && d) steps.push({ act: "pay", secs: 1.8, end: function (q) { X.snd("coins", q.x, q.z, { R: 50 }); } }, { x: d.x, z: d.z, as: "lug", near: 0.6 }, { x: d.ix, z: d.iz, as: "lug", near: 0.4, end: function () { a.hidden = true; } }, { secs: 9 + Math.random() * 10, end: function () { a.hidden = false; } }, { x: d.x, z: d.z, near: 0.6 });
        else steps.push({ act: "listen", secs: 3 + Math.random() * 4 });
        return X.run(a, steps);
      }
      case "head": return X.run(a, [{ x: T.mat.head.x, z: T.mat.head.z, yaw: T.mat.yaw, act: "sitTea", secs: 40 }]);
      default: { const p = a.post; return X.run(a, [{ x: p.x, z: p.z, yaw: p.yaw, act: pick(["sitTea", "sitTalk", "sit", "sitTalk"]), secs: 14 + Math.random() * 20 }, { x: p.x, z: p.z, yaw: p.yaw, act: pick(["stretch", "stand", "shade"]), secs: 3 }]); }
    }
    X.run(a, [{ x: a.post.x, z: a.post.z, yaw: a.post.yaw, act: "stand", secs: 8 }]);
  }
  /* DOWN! UP! AND AGAIN. Four farmhands who are nearly together. */
  function stepDrill(dt) {
    if (T.o.kind !== "camp" || T.scared > 0) return;
    const L = T.men.filter(function (a) { return a.job === "drill" && !a.hidden && !a.to && !a.hold; }), s = T.men.find(function (a) { return a.job === "sergeant" && !a.hidden && !a.to; });
    if (L.length < 2 || !s) return;
    if ((T.drillT -= dt) > 0) return;
    T.drillT = 3.6 + Math.random() * 1.6; T.drill ^= 1;
    if (dist(s, S.you) < 60) X.say(s, T.drill ? pick(["Down!", "Kneel!"]) : pick(["Up!", "Up. Slower than my aunt.", "Again!"]), { ear: 90 });
    X.act(s, T.drill ? "scold" : "hip");
    L.forEach(function (a) { M.after(0.25 + W.hash01(a.s.id, T.t | 0, 5) * 0.9, function () { if (a.out || a.hold || !a.st) return; a.st.act = T.drill ? "kneel" : "guard"; X.act(a, a.st.act); }); });
  }
  const CHAT = function () {
    const r = T.r, L = [], raid = F().raids.find(function (q) { return q.o === T.o.id; });
    if (raid) L.push("They were here again.", "My door is off. They took the door.", "Somebody should do something. Not me.");
    if (r.st < 25) L.push("Bread is up again.", "When did the last caravan come?", "We're boiling it twice now.");
    else if (r.st > 72) L.push("I can't sell it. Everyone has one.", "More salt. What do I want with more salt?");
    if (r.fear > 30) L.push("Don't look at him.", "Is that them?", "Keep your purse inside your shirt.");
    else if (r.fond > 25) L.push("Those are the good ones.", "They brought the caravan in.", "Give them the cold jar.");
    if (T.o.kind === "well") L.push("Rope's getting thin.", "He drinks more than the camel."); if (T.o.kind === "camp") L.push("A year, they said. A year and a rifle.", "My feet are bleeding, sergeant.");
    if (T.o.kind === "depot") L.push("Who stacked this?", "Boat's late."); if (T.o.kind === "market") L.push("Not by daylight. You'd see it.", "Bring the lamp closer.");
    L.push("Hot.", "Wind's going round.");
    return L;
  };

  /* ============================================================ YOU, ARRIVING */
  function greet() {
    const r = T.r, h = T.head; if (!h || h.hidden || T.hello) return; T.hello = 1;
    if (r.fear > 34 && r.fond < 0) { panic(pick(["It's them! It's them again!", "Inside. Inside, all of you!"])); h.hold = "meet"; X.free(h); toYou(h, { then: "plead", done: function (q) { X.talk([[q, r.taxed > S.day - 6 ? "You came six days ago. There is nothing new here." : "Take the water. Leave the houses.", "plead"]], function () { h.hold = null; }); } }); return; }
    if (r.owed) return payUp();
    h.hold = "meet"; X.free(h);
    toYou(h, { then: "bow", done: function (q) {
      const n = S.army.length;
      X.talk([[q, r.fond > 25 ? pick(["You are welcome here. I mean it, this time.", "Sit. There's a pot on already."]) : r.fond < -20 ? "Buy what you want and go on." : n > 60 ? "So many. We have one well." : pick(["Peace on you. There's tea, if you have time.", "Come out of the sun."]), "bow"]], function () { h.hold = null; });
    } });
    if (r.fond > 25) {
      // two of them come out with water for your men, and it is not for sale
      const L = T.men.filter(function (a) { return !a.hidden && !a.hold && (a.job === "jar" || a.job === "shade" || a.job === "crate" || a.job === "shop"); }).slice(0, 2);
      L.forEach(function (a, i) { const s = S.army[1 + i * 2], p = s && M.where(s.id); if (!p) return; a.hold = "gift"; X.free(a); X.run(a, [{ x: p.x + 0.9, z: p.z + 0.6, as: "jar", act: "pour", secs: 4, near: 0.5, start: function (q) { X.snd("water", q.x, q.z); if (!i) X.say(q, "Drink. All of you."); M.refill(M.cap() * 0.14); } }], function () { a.hold = null; }); });
    }
  }

  /* ============================================================ ON HIS MAT */
  function sitWith() {
    if (!T || T.seat || C.youAct) return;
    if (W.outpost && W.outpost.close) W.outpost.close();
    const h = T.head, m = T.mat; T.busy = "tea"; h.hold = "tea"; X.free(h);
    X.go(h, m.head.x, m.head.z, { yaw: m.yaw - 0.7, then: "sitTea", pace: 1.6 });
    C.rideTo(m.you.x, m.you.z, 0.4, function () {
      if (!T || T.busy !== "tea") return;
      C.youFoot = true; C.youAct = { name: "sitTea", low: 0 }; T.seat = 1; T.seatYaw = m.yaw + 0.7;
      X.snd("water", m.x, m.z, { R: 30, vol: 0.5 });
      const r = T.r;
      X.talk([[h, r.fond > 25 ? "Three glasses. The first is bitter." : r.fear > 30 ? "What do you want this time?" : "First the tea.", "sitTea"]], menu);
    });
  }
  function getUp(now) {
    if (!T || !T.seat) return;
    T.seat = 0; T.busy = null; if (T.head) { T.head.hold = null; T.head.face = null; }
    if (now) { C.youAct = null; C.youFoot = false; } else if (C.youAct) C.youAct.up = true;
    T.foot = 1;
  }
  function lines(rows, next) { X.talk(rows, function () { if (T && T.seat) next(); }); }
  function rail(options) {
    if (!T || !T.seat) return;
    T.rail = 1;
    ctx.verbs({ title: T.head.s.name, sub: "", options: options.filter(Boolean).map(function (o) { return { label: o.label, note: o.note || "", kind: o.kind || "", disabled: !!o.off, on: function () { if (!T) return; T.rail = 0; o.on(); } }; }) });
  }
  function menu() {
    const r = T.r, o = T.o, h = T.head, due = ours(o.x, o.z), t = Math.round((r.st * 1.5 + 25) * (o.kind === "market" ? 1.5 : 1) * (due ? 0.6 : 1) / 5) * 5;
    rail([
      { label: "WHO HAS PASSED", on: news }, { label: "WHAT DO YOU NEED", on: need },
      { label: "WHO WANTS WORK", off: r.fond < -30, on: volunteers },
      { label: due ? "WHAT IS DUE" : "TRIBUTE", note: "$" + t, kind: due ? "" : "bad", on: function () { tribute(t, due); } },
      { label: "TRADE", on: function () { getUp(); if (W.outpost) W.outpost.open(o); } },
      { label: "GET UP", on: function () { X.say(h, pick(["Go well.", "Mind the third step. There is no third step."])); getUp(); } },
    ]);
  }
  function news() {
    const r = T.r, h = T.head, o = T.o, L = S.bands.filter(function (b) { return !b.transient && b.men && b.men.length >= 8 && dist(b, o) < 5600 && (b.warlordId || W.bandHostile(b) > 0.4); }).sort(function (a, b) { return (b.warlordId ? 1e5 : 0) - (a.warlordId ? 1e5 : 0) + dist(a, o) - dist(b, o); }).slice(0, r.fond > 25 ? 3 : 2), rows = [];
    // a man who is afraid of you tells you what gets rid of you
    const lie = r.fear > 34 && r.fond < 10 ? -1 : 1;
    L.forEach(function (b, i) { const dx = (b.x - o.x) * lie, dz = (b.z - o.z) * lie, near = dist(b, o) < 1800, n = b.men.length; rows.push([h, (b.warlordId ? title(b.name) + ". " : "") + cap(M.count(Math.round(n / 5) * 5 || n)) + (b.warlordId ? "" : " of them") + ", " + (near ? "close, " : "") + "to the " + M.bearing(dx, dz) + (r.fond > 25 && W.yourPower() < W.bandPower(b) ? ". Don't meet them." : "."), i ? "sitTalk" : "sitTea"]); });
    if (!rows.length) rows.push([h, "Nobody. Goats. It's been restful.", "sitTalk"]);
    const s = W.air && W.air.front && W.air.front(); if (s && s.hours > 0 && s.hours < 9) rows.push([h, "And my knee says there's a wall of sand coming. My knee is never wrong.", "sitTalk"]);
    lines(rows, menu);
  }
  function need() {
    const r = T.r, h = T.head, o = T.o, raid = F().raids.find(function (q) { return q.o === o.id && bandOf(q.b); });
    if (raid) {
      const b = bandOf(raid.b), n = clamp(2 + Math.round(S.army.length * 0.12), 2, 9);
      if (raid.sworn) return lines([[h, "You said you'd see to them. They sleep " + M.bearing(b.lair.x - o.x, b.lair.z - o.z) + " of here.", "sitTalk"]], menu);
      return lines([[h, cap(M.count(b.men.length)) + " men, " + M.bearing(b.lair.x - o.x, b.lair.z - o.z) + ". Every second day they come with empty sacks.", "sitPlead"], [h, "I have " + M.count(n) + " men who would follow whoever stopped it."]], function () {
        rail([{ label: "WE WILL STOP IT", kind: "hot", on: function () { raid.sworn = 1; raid.men = n; raid.day = S.day; lines([[h, "Then finish your glass first.", "sitTea"]], menu); } }, { label: "NOT MY FIGHT", on: function () { like(o, -4); lines([[h, "No. It never is.", "sitTea"]], menu); } }]);
      });
    }
    if (o.kind === "well" && S.day - r.dug > 18 && S.army.length >= 5) return lines([[h, "The well is choking. Sand at the bottom, and my men are old.", "sitPlead"], [h, "Five with shovels. An hour."]], function () {
      rail([{ label: "LEND HIM FIVE", kind: "hot", on: lend }, { label: "WE CAN'T STOP", on: function () { lines([[h, "It'll be there when you come back. Probably.", "sitTea"]], menu); } }]);
    });
    if (r.st < 40) { const g = 60; return lines([[h, "Bread. It's that simple. The traders go where there's money.", "sitPlead"]], function () { rail([{ label: "GIVE HIM", note: "$" + g, kind: "hot", off: S.gold < g, on: function () { if (!W.pay(g)) return; X.snd("coins", h.x, h.z); r.st = clamp(r.st + 12, 0, 100); like(o, 14); S.fame += 1; lines([[h, "I'll write down that somebody did this.", "sitTalk"]], menu); } }, { label: "NOTHING TODAY", on: menu }]); }); }
    lines([[h, r.fond > 25 ? "You've done it already. Drink." : "Nothing you would enjoy. Leave the goats alone on your way out.", "sitTea"]], menu);
  }
  // five of yours down in it, throwing sand up over the rim
  function lend() {
    const h = T.head, r = T.r, o = T.o, L = S.army.filter(function (s) { return !s.wounded && !s.captain && !C.away[s.id] && M.where(s.id); }).slice(0, 5), w = at(9.5, -4.5);
    if (!L.length) return menu();
    let left = L.length; r.dug = S.day;
    L.forEach(function (s, i) {
      const p = M.where(s.id); C.away[s.id] = 1;
      const a = X.man({ key: "a" + s.id, s: s, x: p.x, z: p.z, yaw: p.yaw, group: "fetch" }), y = T.yaw + i * TAU / 5 + 0.4, x = w.x + Math.sin(y) * 2.9, z = w.z + Math.cos(y) * 2.9; a.rush = 3;
      X.run(a, [{ x: x, z: z, yaw: y + Math.PI, act: "dig", secs: 40 + i * 2, beat: function (q) { X.snd("dig", q.x, q.z); } }, { act: "stretch", secs: 2.4 }], function () { if (W.camp) W.camp.release(a); if (--left === 0) { like(o, 22); r.st = clamp(r.st + 6, 0, 100); M.refill(M.cap()); nudge(1.5, "they dug out a well"); if (T && T.o === o) X.say(T.head, "Sweet water! Taste it. Taste it!", { important: true }); } });
    });
    M.after(6, function () { if (T) X.say(X.of("fetch").find(function (a) { return a.act === "dig"; }), "I joined up to get away from digging."); });
    lines([[h, "Mind the rope. It's older than I am.", "sitTalk"]], menu);
  }
  function tribute(t, due) {
    const r = T.r, h = T.head, o = T.o;
    if (S.day - r.taxed < 4) { like(o, -6); return lines([[h, "You had it on day " + r.taxed + ". It doesn't grow back.", "sitPlead"]], menu); }
    r.taxed = S.day; r.st = clamp(r.st - (due ? 7 : 19), 0, 100); like(o, due ? -4 : -24); dread(o, due ? 3 : 28);
    if (!due) { S.fame = Math.max(0, S.fame - 2); feel("robbed", { k: 0.7, wait: 5 }); }
    const a = T.men.find(function (q) { return !q.hidden && !q.hold && q !== h && q.job !== "guard"; });
    const take = function () { W.earn(t); X.snd("coins", S.you.x, S.you.z); };
    if (a) { a.hold = "purse"; X.free(a); X.run(a, [{ track: function () { return { x: S.you.x + Math.sin(S.you.yaw) * 1.5, z: S.you.z + Math.cos(S.you.yaw) * 1.5, yaw: S.you.yaw + Math.PI }; }, near: 0.4, pace: 1.3, act: "pay", secs: 1.8, start: take }], function () { a.hold = null; }); } else take();
    lines(due ? [[h, "It's all there. Your man counted it before mine did.", "sitTalk"]] : [[h, "Bring it, then.", "sitBound"], [h, "That was for the doctor. I tell you only so that you know."]], menu);
  }

  /* ============================================================ MEN WHO STEP FORWARD */
  const WHY = [["There are six of us and one bed.", 0, 0.6], ["I can shoot. My uncle says that isn't a trade.", 1, 0.62], ["I was a soldier. I was good at it. I don't like saying so.", 2, 0.66], ["I want to see the sea.", 0, 0.7], ["I owe a man here some money.", 1, 0.45, "owes"], ["I'm bored. Is that a reason?", 0, 0.5], ["Your cook looks worse than I am.", 0, 0.72], ["I'd rather carry a rifle than another jar.", 1, 0.64]];
  function candidates() {
    const r = T.r, o = T.o;
    if (r.men && S.day - r.menDay < 4) return r.men;
    r.menDay = S.day; r.men = [];
    const n = 1 + (o.kind === "camp" ? 1 : 0) + (r.fond > 20 ? 1 : 0) + (r.st < 22 ? 1 : 0), used = {};
    for (let i = 0; i < Math.min(4, n); i++) {
      let k = Math.floor(W.hash01(o.x + i * 7, S.day, 55) * WHY.length) % WHY.length; while (used[k]) k = (k + 1) % WHY.length; used[k] = 1;
      const w = r.hit && S.day - r.hit < 6 && i === 0 ? ["They took my goats. I'd like to discuss it with them.", 1, 0.8] : WHY[k], tier = W.TIERS[Math.min(W.TIERS.length - 1, w[1] + (o.kind === "camp" ? 1 : 0))].id, s = W.makeSoldier(tier, w[1] > 0 ? "sidearm" : "fists");
      r.men.push({ s: s, why: w[0], bond: w[2], owes: w[3] ? 1 : 0, cost: Math.round(W.tier(tier).hire * (r.fond > 25 ? 0.35 : 0.6) / 5) * 5 });
    }
    return r.men;
  }
  function volunteers() {
    const h = T.head, L = candidates().filter(function (q) { return !q.gone; });
    if (!L.length) return lines([[h, "Everyone who wanted to go has gone.", "sitTea"]], menu);
    X.say(h, pick(["Come here, you. And you.", "You wanted to talk to him. Talk."]));
    X.drop("vol");
    const f = S.you.yaw, d = T.doors[0] || at(0, 0), acts = L.map(function (q, i) { const a = X.man({ key: "v" + q.s.id, s: q.s, x: d.x + i, z: d.z, yaw: 0, group: "vol" }); a.wait = i * 0.7; const o = (i - (L.length - 1) / 2) * 1.05, x = T.mat.x + Math.sin(T.mat.yaw) * 2.7 + Math.cos(T.mat.yaw) * o, z = T.mat.z + Math.cos(T.mat.yaw) * 2.7 - Math.sin(T.mat.yaw) * o; X.go(a, x, z, { yaw: T.mat.yaw + Math.PI, pace: 1.9 }); return a; });
    const ask = function () {
      if (!T || !T.seat) return;
      const o = [];
      L.forEach(function (q, i) { if (!q.gone) o.push({ label: q.s.name, note: W.tier(q.s.tier).label.toLowerCase() + (q.cost ? ", $" + q.cost : ""), off: S.gold < q.cost, on: function () { take(q, acts[i]); if (L.some(function (w) { return !w.gone; })) M.after(1.2, ask); else menu(); } }); });
      o.push({ label: "THAT IS ALL", on: function () { acts.forEach(function (a, i) { if (!L[i].gone) X.go(a, d.x, d.z, { pace: 1.2, done: function (v) { X.gone(v); } }); }); menu(); } });
      rail(o);
    };
    M.after(5, function () { if (T && T.seat) X.talk(L.map(function (q, i) { return [acts[i], q.why, "talk"]; }), ask); });
  }
  function take(q, a) {
    if (q.cost && !W.pay(q.cost)) return;
    q.gone = 1; if (q.cost) X.snd("coins", a.x, a.z);
    enlist(q.s, a, q.bond); S.stats.recruited = (S.stats.recruited || 0) + 1;
    X.say(a, pick(["I'll get my other shirt. No. This is my other shirt.", "Which way?", "I'll walk at the back."]));
    if (q.owes) M.after(9, function () { creditor(q.s); });
  }
  // the body that was a villager is now the body that is your soldier, and walks to his place
  function enlist(s, a, bond) {
    W.addSoldier(s); if (S.flags.ev && S.flags.ev.base) S.flags.ev.base[s.id] = bond == null ? 0.7 : bond;
    C.away[s.id] = 1;
    const n = X.man({ key: "a" + s.id, s: s, x: a.x, z: a.z, yaw: a.yaw, group: "fetch" }); X.gone(a);
    M.after(1.5, function () { if (!n.out && W.camp) W.camp.release(n); });
  }
  function creditor(s) {
    if (!T || S.army.indexOf(s) < 0) return;
    const d = T.doors[T.doors.length - 1] || at(3, 3), a = X.man({ key: "cr", s: C.folkMan(T.o, 77, "idler"), x: d.x, z: d.z, group: "vol" }), g = 35; a.rush = 4;
    X.say(a, first(s) + "! " + first(s) + "! Not so fast!", { important: true });
    toYou(a, { then: "scold", done: function (q) { X.talk([[q, "He eats at my table since the spring, and now he has a rifle?", "scold"], [q, "$" + g + ". Or he stays and washes pots."]], function () {
      ctx.verbs({ title: "A MAN HE OWES", options: [
        { label: "PAY HIS DEBT", note: "$" + g, kind: "hot", disabled: S.gold < g, on: function () { if (!W.pay(g)) return; X.snd("coins", q.x, q.z); X.act(q, "bow"); if (S.flags.ev && S.flags.ev.base) S.flags.ev.base[s.id] = 0.92; M.after(1.4, function () { M.voice("Did you see that? He paid it. For him."); }); leave(q, d); } },
        { label: "HE STAYS", on: function () { W.removeSoldier(s.id, false); X.say(q, "Pots. This way."); leave(q, d); } },
        { label: "GO HOME", kind: "bad", on: function () { X.act(q, "stung"); like(T.o, -4); leave(q, d); } }] });
    }); } });
  }
  function leave(a, d) { a.face = null; M.after(1.5, function () { if (!a.out) X.go(a, d.x, d.z, { pace: 1.4, done: function (q) { X.gone(q); } }); }); }

  /* THEY PAY WHAT THEY PROMISED: out of the houses in a row, with their things. */
  function payUp() {
    const r = T.r, w = r.owed, h = T.head; r.owed = null; h.hold = "meet"; X.free(h);
    const d = T.doors[0] || at(0, 0), L = []; for (let i = 0; i < w.men; i++) L.push(W.makeSoldier(i === 0 ? "soldier" : "levy", i < 2 ? "sidearm" : "fists"));
    const acts = L.slice(0, 9).map(function (s, i) { const a = X.man({ key: "v" + s.id, s: s, x: d.x + (i % 3), z: d.z + i * 0.3, group: "vol" }); a.wait = 1 + i * 0.45; a.rush = 3 + (i % 3) * 0.3; X.go(a, a.x, a.z, { pace: 1.8, near: 0.5, then: "stand", track: function () { const y = S.you.yaw + 0.3, o = (i % 5) - 2, k = 3.6 + (i / 5 | 0) * 1.2; return { x: S.you.x + Math.sin(y) * k + Math.cos(y) * o, z: S.you.z + Math.cos(y) * k - Math.sin(y) * o, yaw: y + Math.PI }; } }); return a; });
    toYou(h, { then: "bow", done: function (q) { X.talk([[q, "It was quiet last night. The first time since spring.", "bow"], [q, "I said " + M.count(w.men) + ". Here they are. Bring some of them back."]], function () {
      const g = w.men * 30, off = function () { h.hold = null; };
      ctx.verbs({ title: h.s.name, options: [
        { label: "TAKE THEM", note: w.men + (w.men === 1 ? " man" : " men"), kind: "hot", on: function () { acts.forEach(function (a, i) { enlist(L[i], a, 0.84); }); L.slice(acts.length).forEach(function (s) { W.addSoldier(s); }); S.fame += 6; nudge(6, "you kept a promise where people could see"); off(); } },
        { label: "KEEP YOUR SONS", note: "$" + g, on: function () { W.earn(g); X.snd("coins", q.x, q.z); S.fame += 4; like(T.o, 10); nudge(2, "you left them their sons"); X.say(h, "Then we'll remember it twice."); acts.forEach(function (a) { X.go(a, d.x, d.z, { pace: 1.4, done: function (v) { X.gone(v); } }); }); off(); } }] });
    }); } });
  }

  /* ============================================================ ANIMALS
     Somebody walks it out to your column on a rope, and it is yours when it gets
     there. A baggage camel is water. */
  function trainOf(o) { const id = Math.floor(W.hash01(o.x, o.z, 5) * 900), b = (S.day / 3) | 0, L = W.mounts && W.mounts.stockFor ? W.mounts.stockFor(id, b) : [], r = rec(o); if (!r.sold || r.sold.b !== b) r.sold = { b: b }; return [{ id: "bag", label: "BAGGAGE CAMEL", n: 2, price: Math.round(85 * O.tide(o) / 5) * 5 }].concat(L).map(function (q) { return { id: q.id, label: q.label, n: Math.max(0, q.n - (r.sold[q.id] || 0)), price: q.price }; }); }
  function animals(o) {
    const L = trainOf(o), r = rec(o);
    const o2 = L.map(function (q) { const full = q.id === "bag" && M.camels() >= 12; return { label: q.label, note: full ? "enough" : q.n ? "$" + q.price + ", " + q.n + " here" : "none left", disabled: full || !q.n || S.gold < q.price, on: function () {
      if (q.id === "bag") { if (!W.pay(q.price)) return; } else if (!W.mounts.buy(q.id, 1)) return;
      r.sold[q.id] = (r.sold[q.id] || 0) + 1; X.snd("coins", S.you.x, S.you.z); lead(q.id); animals(o);
    } }; });
    o2.push({ label: "BACK", on: function () { if (W.outpost) W.outpost.open(o); } });
    ctx.verbs({ title: "ANIMALS", sub: "water for " + Math.round(Math.min(99, M.hoursLeft())) + " hours", options: o2 });
  }
  const led = [];
  function lead(id) {
    const done = function () { if (id === "bag") { M.addCamel(1); } else if (W.mounts.mountAll) W.mounts.mountAll(); };
    if (!T) return done();
    const d = T.beasts[0] || at(-2, -10), a = X.man({ key: "ld" + led.length + S.day, s: C.folkMan(T.o, 60 + led.length % 4, "hand"), x: d.x, z: d.z, group: "vol" }), q = { a: a, kind: id === "horse" ? "horse:bare" : id === "technical" ? "technical:bare" : "camel:bare", x: d.x - 2, z: d.z, yaw: 0, done: done };
    led.push(q); X.snd("camel", d.x, d.z);
    X.go(a, a.x, a.z, { as: "lead", pace: 2.1, near: 2, track: function () { const p = S.army.length ? M.where(S.army[S.army.length - 1].id) : null; return p || S.you; }, done: function (w) { q.over = 1; done(); X.act(w, "bow"); M.after(1.5, function () { X.gone(w); }); } });
  }
  function stepLed() {
    for (let i = led.length - 1; i >= 0; i--) {
      const q = led[i], a = q.a; if (q.over || a.out) { if (!q.over) q.done(); led.splice(i, 1); continue; }
      const dx = a.x - q.x, dz = a.z - q.z, d = Math.hypot(dx, dz); if (d > 1.9) { q.x += dx / d * (d - 1.9); q.z += dz / d * (d - 1.9); q.yaw = Math.atan2(dx, dz); }
      C.beast("led" + a.key, q.kind, q.x, q.z, q.yaw);
    }
  }

  /* ============================================================ ONE FRAME */
  function step(dt) {
    const g = Math.min(0.5, dt * (W.clock ? W.clock.scale() : 1));
    drawStrings(); stepLed(); stepGuard(g);
    if ((seekT -= dt) <= 0) {
      seekT = 0.5; let b = null, bd = 260;
      for (let i = 0; i < S.outposts.length; i++) { const d = dist(S.outposts[i], S.you); if (d < bd) { bd = d; b = S.outposts[i]; } }
      if (T && T.o !== b && (b || dist(T.o, S.you) > 310)) depart();
      if (b && !T) arrive(b);
    }
    if (!T) return;
    T.t += g; T.scared = Math.max(0, (T.scared || 0) - g);
    for (let i = 0; i < T.beasts.length; i++) { const b = T.beasts[i]; C.beast("tb" + T.o.id + i, "camel:bare", b.x, b.z, b.yaw); }
    const d = dist(T.o, S.you), bed = BED(T.o), blow = W.air && W.air.storm ? W.air.storm() > 0.35 : false;
    if (T.doors.length) for (let i = 0; i < T.men.length; i++) {
      const a = T.men[i]; if (a.hold) continue;
      const want = a.job === "guard" ? blow && T.scared <= 0 : a.job === "head" ? (bed || blow) && !T.seat : bed || blow || T.scared > 0;
      if (want && !a.hidden && !a.going) inside(a, blow || T.scared > 0); else if (!want && a.hidden && !a.st) outside(a);
    }
    for (let i = 0; i < T.men.length; i++) { const a = T.men[i]; if (!a.st && !a.to && !a.hold && !a.hidden && !a.going && a.wait <= 0) work(a); }
    stepDrill(g);
    if (d < 95 && !T.hello && T.t > 1.2) greet();
    if (d < 60 && !T.busy && !T.scared && (T.chat -= dt) <= 0) { T.chat = 7 + Math.random() * 8; const L = T.men.filter(function (a) { return !a.hidden && !a.hold && dist(a, S.you) < 38; }); if (L.length) { const q = CHAT(); let s = pick(q); if (s === T.last) s = pick(q); T.last = s; X.say(pick(L), s, { ear: 70, force: false }); } }
    if (T.sack) { const k = T.sack; if ((k.t -= g) <= 0 && k.n > 0 && bandOf(k.b.id)) { k.t = 2.5; k.n--; const s = k.b.men[1 + k.n]; if (s) { const st = stallOf(T.o), a = X.man({ key: "sk" + s.id, s: s, band: k.b, x: k.b.x, z: k.b.z, group: "vol" }); X.run(a, [{ x: st.x + k.n * 0.8, z: st.z, act: "tend", secs: 3, pace: 2.6 }, { x: k.b.x, z: k.b.z, as: "lug", pace: 1.6, near: 2 }], function () { X.gone(a); }); } } if (k.n <= 0) T.sack = null; }
    if (T.seat) {
      let y = T.seatYaw - S.you.yaw; while (y > Math.PI) y -= TAU; while (y < -Math.PI) y += TAU; S.you.yaw += clamp(y, -dt * 4, dt * 4);
      if (C.speed() > 0.7) { if (T.rail && ctx.closeVerbs) ctx.closeVerbs(); T.rail = 0; getUp(); }
      else if (T.rail && ctx.verbsOpen && !ctx.verbsOpen()) { T.rail = 0; getUp(); }
    } else if (T.foot && !C.youAct && !(W.camp && W.camp.on())) { T.foot = 0; C.youFoot = false; }
    if (T.busy === "tea" && !T.seat && !C.heading() && C.speed() < 0.2 && T.t - (T.askT || T.t) > 3) { T.busy = null; T.head.hold = null; } else if (T.busy === "tea" && !T.askT) T.askT = T.t; else if (!T.busy) T.askT = 0;
  }

  O.audit = function () { const f = F(); return { town: T ? { o: T.o.name, kind: T.o.kind, men: T.men.map(function (a) { return a.job + ":" + (a.hidden ? "in" : a.act); }).join(" "), seat: !!T.seat, busy: T.busy } : null, books: S.outposts.map(function (o) { const r = rec(o); return o.name + " " + Math.round(r.st) + "/" + Math.round(r.fond) + "/" + Math.round(r.fear); }), guard: f.guard, raids: f.raids.length }; };

  W.module("oasis", Object.assign(O, {
    needs: ["campaign", "cast", "march", "camp", "outpost", "army", "events"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast; M = W.march;
      C.goalFor = goalFor;
      C.folkDriver = function (o) { return !!T && T.o === o; };
      C.extras.push(step);
      if (W.outpost && W.outpost.extra) W.outpost.extra.push(function (o) {
        const h = T && T.o === o && T.head && !T.head.hidden ? T.head : null, L = [];
        if (h) L.push({ label: "SIT WITH " + first(h.s).toUpperCase(), on: sitWith });
        if (o.kind !== "market" || !BED(o)) L.push({ label: "ANIMALS", on: function () { if (W.outpost.close) W.outpost.close(); animals(o); } });
        return L;
      });
      if (W.army && W.army.extra) W.army.extra.push(meet);
      W.on("dawn", dawn);
      W.on("band:robbed", function (b) { if (!b || b.kind !== "caravan") return; word(-8, 9); F().shy = S.day + 4; feel("robbed", { wait: 3 }); nudge(-4, "banditry"); });
      W.on("battle:end", function (r) {
        const b = r && r.band; if (!b || r.outcome !== "won") return;
        const f = F();
        if (b.kind === "caravan") { word(-12, 14); f.shy = S.day + 6; S.fame = Math.max(0, S.fame - 5); feel("robbed", { wait: 4 }); return; }
        if (f.guard && f.guard.r === b.id) { f.guard.saved = 1; f.guard.r = 0; }
        for (let i = f.raids.length - 1; i >= 0; i--) if (f.raids[i].b === b.id) {
          const q = f.raids[i], o = byId(q.o); f.raids.splice(i, 1); if (!o) continue;
          like(o, 26); const v = rec(o); v.st = clamp(v.st + 8, 0, 100); if (q.sworn) v.owed = { men: q.men, day: S.day };
        }
      });
      const wipe = function () { if (T) { CBZ.scene.remove(T.tea); T = null; } led.length = 0; };
      W.on("newgame", wipe); W.on("loaded", wipe);
      W.on("phase:leave:campaign", function () { depart(); X.drop("vol"); X.drop("road"); for (let i = 0; i < led.length; i++) if (!led[i].over) { led[i].over = 1; led[i].done(); } led.length = 0; });
    },
  }));
})();
