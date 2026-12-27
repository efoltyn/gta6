/* ============================================================
   warlord/road.js — THE PEOPLE YOU MEET ON THE ROAD (W.road)

   events.js decides who is on the road and what comes of it. This file is what
   they are doing there. Deserters sit against a dead truck and get up when they
   see dust. A warlord bleeds into the sand with a man kneeling over him. A
   chain gang is on one rope. A toll has two men playing dice behind it. When
   you come near, one of them walks out to you, or you ride up to the one who
   cannot, and it is him you talk to.

   And an answer is something that happens before it is something that counts:
   the purse is carried over, the rope is cut, the crate is walked back to your
   column by two of your own, the prisoners cross the sand to the man who
   bought them. Only then does events.js do its sums.

   A man here is the same man in his band's list: while he is out of the ranks
   campaign.js leaves his place empty (C.away) and says where it is (C.slotOf),
   and when he is done he walks back into it, whichever column that is by then.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord;
  if (!W || !W.state) return;
  const THREE = window.THREE, S = W.state, clamp = W.clamp;
  const R = W.road = {};
  const sets = [];
  let ctx = null, C = null, X = null, M = null, serial = 0;
  const gap = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const toward = function (a, b) { return Math.atan2(b.x - a.x, b.z - a.z); };
  const of = function (b) { for (let i = 0; i < sets.length; i++) if (sets[i].bs.indexOf(b) >= 0) return sets[i]; return null; };

  /* ---------------------------------------------------------------- putting them there */
  // r to the right of the party, f in front of it, the way it faces
  function at(b, r, f) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return { x: b.x + c * r + s * f, z: b.z - s * r + c * f }; }
  function put(z, b, k, r, f, act, turn) {
    const s = b.men[k]; if (!s || C.away[s.id]) return null;
    const p = at(b, r, f), a = X.man({ key: "a" + s.id, s: s, band: b, x: p.x, z: p.z, yaw: b.yaw + (turn || 0), act: act, group: "road" });
    a.b = b; a.home = { x: p.x, z: p.z, yaw: a.yaw, act: act }; a.rush = 3.6; C.away[s.id] = 1; z.L.push(a);
    return a;
  }
  // how much sand the men still in the ranks take up, when there are more than have been given something to do
  function deep(b, used) { return b.men.length > used ? 1.6 + Math.sqrt(b.men.length) * 0.95 : 0; }
  const LOAF = ["sit", "sitTalk", "lie", "sit", "sitDrink", "listen", "sit", "sitDice"];
  const PLACE = {
    // the shade of a truck that is not going anywhere
    deserters: function (z, b) {
      z.lead = put(z, b, 0, 0.6, 2.4, "shade"); z.block(b, -5, 0, 2.6);
      for (let k = 1; k < Math.min(12, b.men.length); k++) { const a = -1.35 + k * 0.52; put(z, b, k, -5 + Math.cos(a) * (3.2 + (k & 1) * 0.8), Math.sin(a) * (3.2 + (k % 3) * 0.5), LOAF[k % LOAF.length], a * 0.6 + 0.5); }
    },
    rival: function (z, b) {
      const f = deep(b, 9) + 1.5; z.block(b, -5, 0, 2.6); z.go = 1;
      z.lead = put(z, b, 0, -2.2, f, "sit"); if (z.lead) z.lead.limp = 0.95;
      put(z, b, 1, -1.35, f + 0.1, "tend", -Math.PI / 2); put(z, b, 2, -3.2, f + 0.2, "pour", Math.PI / 2);
      for (let k = 3; k < 9; k++) put(z, b, k, (k - 5.5) * 2 + 0.8, f - 1.6 - (k & 1) * 0.6, k & 1 ? "guard" : "hip", (k - 5.5) * 0.2);
    },
    column: function (z, b, chain) {
      z.go = 1;
      z.lead = put(z, b, 0, 0, deep(b, 6) + 1.2, "hip");
      for (let k = 1; k < 6; k++) put(z, b, k, (k & 1 ? -1 : 1) * (2.6 + (k >> 1) * 1.7), -1 - k * 0.7, "guard", (k & 1 ? 1 : -1) * 0.9);
      if (!chain) return; const n = Math.min(12, chain.men.length);
      z.gang = []; for (let k = 0; k < n; k++) { const a = put(z, chain, k, (k - (n - 1) / 2) * 1.25, 0.25 * (k & 1) + deep(chain, 12), "sitBound"); if (a) { a.keep = "bound"; z.gang.push(a); } }
      tie(z);
    },
    runner: function (z, b) { z.lead = put(z, b, 0, 2.4, -1.15, "tend"); put(z, b, 1, 0.2, -1.6, "guard", 2.7); z.go = 1; z.block(b, 2.4, 0, 0.9); z.crates = at(b, 2.4, 0); },
    oldman: function (z, b) { z.lead = put(z, b, 0, 0.1, 0.85, "sitTea"); z.go = 1; z.block(b, 0, 2.2, 0.9); },
    buyer: function (z, b) { z.go = 1; z.lead = put(z, b, 0, 0, 2.2, "hip"); put(z, b, 1, -1.8, 0.4, "listen"); put(z, b, 2, 1.7, 0.2, "guard"); put(z, b, 3, 3, -0.8, "sitDrink"); },
    toll: function (z, b) {
      const f = deep(b, 10) + 1.2; z.block(b, -5, 0, 2.6); z.lead = put(z, b, 0, 0.5, f + 1.4, "hip");
      put(z, b, 1, -2.7, f, "sitDice", 1.4); put(z, b, 2, -1.6, f + 0.1, "sitDice", -1.4);
      for (let k = 3; k < 10; k++) put(z, b, k, (k - 3) * 1.5 - 0.2, f - 0.8 - (k & 1) * 0.5, k & 1 ? "guard" : "listen");
    },
    // he comes all the way in on foot with a rag over his head
    defector: function (z, b) { const a = z.lead = put(z, b, 0, 0, 0, "rag"); if (a) { a.keep = "rag"; follow(a); } },
    duel: function (z, line, champ) {
      const f = deep(line, 9) + 1; for (let k = 0; k < 9; k++) put(z, line, k, (k - 4) * 1.35, f + (k & 1) * 0.4, k % 3 ? "listen" : "guard");
      z.lead = champ ? put(z, champ, 0, 0, 0, "stretch") : z.L[0]; z.stay = 1;
    },
  };
  R.stage = function (id, bands) {
    if (!X || !bands.length) return;
    const z = { id: id, bs: bands.slice(), L: [], st: "wait", t: 0, tick: 0, lead: null, n: ++serial, in: function (t, f) { M.after(t, function () { if (z.run) f(); }); }, block: function (b, r, f, rad) { const p = at(b, r, f); X.block("road" + z.n, p.x, p.z, rad); } };
    sets.push(z); if (PLACE[id]) PLACE[id].apply(null, [z].concat(bands));
  };
  R.lead = function (b) { const z = of(b); return z && z.lead && !z.lead.out ? z.lead : null; };
  R.busy = function () { for (let i = 0; i < sets.length; i++) if (sets[i].run) return true; return false; };

  /* ---------------------------------------------------------------- one rope */
  let _rope = null; const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function tie(z) {
    if (z.gang.length < 2) return;
    if (!_rope) _rope = new THREE.CylinderGeometry(0.02, 0.02, 1, 5);
    z.rope = new THREE.InstancedMesh(_rope, W.props.mat("rope"), (z.gang.length - 1) * 2); z.rope.frustumCulled = false; CBZ.scene.add(z.rope);
  }
  function untie(z) { if (z.rope) { CBZ.scene.remove(z.rope); z.rope.dispose(); z.rope = null; } }
  function wrist(a, out) { const D = W.desert; return out.set(a.x + Math.sin(a.yaw) * 0.3, (D.renderHeightAt || D.heightAt)(a.x, a.z) + 1.02 - 0.55 * a.low, a.z + Math.cos(a.yaw) * 0.3); }
  function seg(mesh, i, p, q) { _d.subVectors(q, p); const L = _d.length() || 0.01; _q.setFromUnitVectors(UP, _d.divideScalar(L)); _s.set(1, L, 1); _d.addVectors(p, q).multiplyScalar(0.5); mesh.setMatrixAt(i, _m.compose(_d, _q, _s)); }
  const _c = new THREE.Vector3();
  function hang(z) {
    for (let i = 0; i + 1 < z.gang.length; i++) {
      wrist(z.gang[i], _a); wrist(z.gang[i + 1], _b); _c.addVectors(_a, _b).multiplyScalar(0.5); _c.y -= clamp(0.5 - _a.distanceTo(_b) * 0.18, 0.05, 0.34);
      seg(z.rope, i * 2, _a, _c); seg(z.rope, i * 2 + 1, _c, _b);
    }
    z.rope.instanceMatrix.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- they see you */
  function wake(z) {
    const up = function (from, act, every) { for (let k = from; k < z.L.length; k++) M.after(0.4 + (k - from) * (every || 0.45), function () { const a = z.L[k]; if (a && !a.out && z.st === "wait") X.act(a, typeof act === "string" ? act : act[k % act.length]); }); };
    if (z.id === "deserters") up(1, ["listen", "sit", "hip", "stand"]);
    else if (z.id === "toll") { X.say(z.lead, "Up. Somebody's coming."); up(1, ["guard", "listen"], 0.3); }
    else if (z.id === "rival") up(3, "guard", 0.25);
    else if (z.id === "column") X.say(z.lead, "Heads up, you lot. Look worth something.");
    else if (z.id === "runner" && z.L[1]) { X.act(z.L[1], "point"); z.L[1].face = toward(z.L[1], S.you); X.say(z.L[1], "Riders."); }
    else if (z.id === "duel") up(0, ["clap", "listen", "guard"], 0.12);
  }
  /* events.js: you are close. True once there is somebody to talk to: he has
     walked out to you, or you have ridden up to him. */
  R.met = function (b, dt) {
    const z = of(b), a = z && z.lead; if (!a || a.out || z.stay) { if (z && !z.hi) { z.hi = 1; C.stop(); } return true; }
    if (!z.hi) {
      z.hi = 1; z.mt = 0;
      if (z.go) C.rideTo(a.x, a.z, 5);
      else { C.stop(); X.free(a); a.going = 0; a.rush = 4; X.go(a, a.x, a.z, { pace: 2.4, near: 0.4, as: z.id === "defector" ? "rag" : null, then: z.id === "toll" ? "point" : z.id === "deserters" ? "stand" : "hip", track: function () { const w = toward(S.you, a); _t.x = S.you.x + Math.sin(w) * 2.8; _t.z = S.you.z + Math.cos(w) * 2.8; _t.yaw = w + Math.PI; return _t; } }); }
    }
    z.mt += dt; const d = gap(a, S.you);
    return z.go ? d < 8 : d < 6.5 || (z.mt > 12 && d < 30);
  };
  const _t = { x: 0, z: 0, yaw: 0 };
  // you rode off again before he got to you
  R.left = function (b) { const z = of(b); if (!z || !z.hi || z.st !== "wait") return; z.hi = 0; if (z.lead && !z.go && !z.stay) back(z.lead); };
  R.talk = function (b) { const z = of(b); if (!z) return; z.st = "talk"; z.L.forEach(function (a) { if (!a.keep && !(X.ACTS[a.act] || {}).kneel && a.home.act !== "sitDice") a.face = toward(a, S.you); }); if (z.id === "rival") X.act(z.lead, "sitPlead"); if (z.id === "oldman") X.act(z.lead, "sitTalk"); if (z.id === "runner") X.act(z.lead, "talk"); };

  /* ---------------------------------------------------------------- what an answer looks like */
  // off the rope, rubbing their wrists
  function loose(z) { untie(z); (z.gang || []).forEach(function (q, k) { if (!q.keep) return; q.keep = null; M.after(k * 0.14, function () { X.act(q, "stretch"); }); }); }
  // so many of yours, at a jog
  function crew(n) { const L = M.detail(n); L.forEach(function (p) { p.rush = 5; }); return L; }
  // one of yours walks the money over
  function pay(z, a, then) {
    const p = crew(1)[0]; if (!p) { X.snd("coins", a.x, a.z); then(); return; }
    const w = toward(a, S.you) + 0.5; X.go(p, a.x + Math.sin(w) * 0.9, a.z + Math.cos(w) * 0.9, { pace: 3, yaw: w + Math.PI, near: 0.3, then: "pay", done: function () {
      a.face = w; z.in(0.9, function () { X.snd("coins", a.x, a.z); if (!(X.ACTS[a.act] || {}).sit) X.act(a, "table"); }); M.after(1.8, function () { M.home(p); }); z.in(1.8, then);
    } });
  }
  // and two of them carry something back
  function fetch(z, spot, then) {
    const L = crew(2); if (!L.length) { then(); return; }
    L.forEach(function (p, i) { const w = toward(spot, S.you) + (i ? 0.7 : -0.7); X.go(p, spot.x + Math.sin(w) * 1.15, spot.z + Math.cos(w) * 1.15, { pace: 3, yaw: w + Math.PI, near: 0.3, then: "haul", done: function () { M.after(1.5, function () { X.snd("drop", p.x, p.z); M.home(p, "carry"); }); if (!i) z.in(1.6, then); } }); });
  }
  const all = function (z, act, but) { z.L.forEach(function (a, i) { if (a !== z.lead && !(but && but(a))) M.after(0.15 + i * 0.12, function () { if (!a.out && z.run) { a.face = null; X.act(a, act); } }); }); };
  const say = function (z, t, act) { if (act) X.act(z.lead, act); X.say(z.lead, t, { important: true }); };
  const PLAY = {
    "deserters:take": function (z, go) { say(z, "On your feet. He's feeding us.", "raise"); all(z, "stand"); z.in(2.4, go); },
    "deserters:pick": function (z, go) { say(z, "You three. Go on. Try to look like soldiers.", "point"); z.in(2.2, go); },
    "deserters:no": function (z, go) { say(z, "Leave us some water, at least.", "plead"); z.in(1.2, go); },

    "rival:let": function (z, go) {
      const a = z.lead; say(z, "You'll be sorry you did that. Thank you."); X.act(a, "stand"); all(z, "listen");
      // he gets himself up, and he goes by himself, on that leg
      z.in(3, function () { const w = toward(S.you, a), p = { x: a.x + Math.sin(w) * 320, z: a.z + Math.cos(w) * 320 }; a.lone = 1; a.rush = 0; X.go(a, p.x, p.z, { pace: 1.7, near: 3 }); go(); });
    },
    "rival:kill": function (z, go) {
      const a = z.lead, p = crew(1)[0]; say(z, "Look at me when you do it.", "sit"); z.limit = 14;
      const shot = function () { if (CBZ.sfx) CBZ.sfx("shoot_carbine", { dist: gap(a, S.you) }); a.limp = 0; X.act(a, "lie"); all(z, "guard"); z.in(1.9, go); };
      if (!p) { shot(); return; }
      const w = toward(a, S.you); X.go(p, a.x + Math.sin(w) * 2.2, a.z + Math.cos(w) * 2.2, { pace: 2.2, yaw: w + Math.PI, near: 0.3, as: "guard", then: "guard", done: function () { z.in(1.1, shot); } });
    },
    "rival:ride": function (z, go) { say(z, "Then send somebody who will."); z.in(1.3, go); },

    "column:free": function (z, go) {
      const L = crew(2), g = z.gang || []; z.limit = 20; z.free = 1; say(z, "Hey. Those are paid for.", "scold");
      if (!L.length || !g.length) { loose(z); z.in(1.4, go); return; }
      L.forEach(function (p, i) { const a = g[i ? g.length - 1 : 0], w = toward(a, S.you); X.go(p, a.x + Math.sin(w) * 0.8, a.z + Math.cos(w) * 0.8, { pace: 3.4, yaw: w + Math.PI, near: 0.3, then: "tend", done: function () {
        if (i) return; z.in(1.4, function () { loose(z); X.snd("cloth", a.x, a.z); X.say(a, "Give me something to hit them with.", { important: true }); L.forEach(function (r) { M.home(r); }); }); z.in(3.4, go);
      } }); });
    },
    "column:buy": function (z, go) { z.free = 1; pay(z, z.lead, function () { say(z, "Count them if you like. I did.", "clap"); loose(z); z.in(1.8, go); }); },
    "column:no": function (z, go) { say(z, "On your feet. Same as before, nobody talks.", "clap"); (z.gang || []).forEach(function (q, k) { M.after(0.5 + k * 0.1, function () { X.act(q, "bound"); }); }); z.in(2.4, go); },

    "runner:buy": function (z, go) { pay(z, z.lead, function () { say(z, "Keep the sand out of them.", "point"); fetch(z, z.crates, go); }); },
    "runner:rob": function (z, go) {
      const a = z.lead; z.limit = 14; crew(2).forEach(function (p, i) { const w = toward(a, S.you) + (i ? 0.5 : -0.5); X.go(p, a.x + Math.sin(w) * 2.3, a.z + Math.cos(w) * 2.3, { pace: 3, yaw: w + Math.PI, near: 0.3, as: "guard", then: "guard", done: function () { M.after(5, function () { M.home(p); }); } }); });
      z.in(2, function () { say(z, "All right. All right. I'm good with faces, you know.", "plead"); if (z.L[1]) X.act(z.L[1], "plead"); fetch(z, z.crates, go); });
    },
    "runner:no": function (z, go) { say(z, "Your loss.", "hammer"); z.in(1.6, go); },

    "oldman:pay": function (z, go) { pay(z, z.lead, function () { say(z, "Let me finish this.", "sitTea"); z.in(2.6, function () { X.act(z.lead, "stretch"); W.events.douse(z.lead.x, z.lead.z); z.in(1.8, go); }); }); },
    "oldman:share": function (z, go) { say(z, "Nobody's offered me that since I had hair."); z.in(2.4, function () { X.act(z.lead, "stretch"); W.events.douse(z.lead.x, z.lead.z); z.in(1.8, go); }); },
    "oldman:no": function (z, go) { say(z, "Shut the door on your way out.", "sitDrink"); z.in(1, go); },

    // they cross the sand to him with their hands tied, and you watch them do it
    "buyer:sell": function (z, go) {
      const a = z.lead, b = z.bs[0]; z.limit = 16;
      gang(z, function (i) { return at(b, (i - 4) * 0.9, -2 - (i & 1)); }, "bound"); pay_(z, a);
      z.in(3, function () { say(z, "That one limps. I'm not paying for that one.", "point"); }); z.in(7.5, go);
    },
    "buyer:free": function (z, go) {
      const b = z.bs[0]; z.limit = 14; gang(z, function (i) { return at(b, 4.5 + (i % 4) * 1.1, 5 - (i >> 2) * 1.2); }, null);
      z.in(1.6, function () { say(z, "That was money, you know. That was actual money.", "scold"); }); z.in(6, go);
    },
    "buyer:no": function (z, go) { say(z, "I'm not hard to find.", "hip"); z.in(1.2, go); },

    "toll:pay": function (z, go) {
      pay(z, z.lead, function () {
        const b = z.bs[0]; say(z, "Let them by.", "raise");
        // the line opens in the middle, and stays open
        z.L.forEach(function (a, i) { if (i < 3) return; const r = i & 1 ? -1.4 - i * 0.35 : 2.6 + i * 0.6, p = at(b, r, 0.5 + (i % 3)); a.home = { x: p.x, z: p.z, yaw: b.yaw + (r < 0 ? 1.2 : -1.2), act: "guard" }; a.face = null; X.go(a, p.x, p.z, { pace: 2, yaw: a.home.yaw, near: 0.4, then: "guard" }); });
        z.in(2.6, go);
      });
    },
    "toll:around": function (z, go) { say(z, "Long way round. Mind the scorpions.", "clap"); all(z, "clap", function (a) { return a.home.act === "sitDice"; }); z.in(2, go); },
    "duel:line": function (z, go) { say(z, "That's it? That's who you follow?", "scold"); z.in(1.8, go); },
    "duel:no": function (z, go) { say(z, "Look at that. He's got somewhere to be.", "clap"); all(z, "clap"); z.in(2.4, go); },

    "defector:pay": function (z, go) { z.lead.keep = null; pay(z, z.lead, function () { say(z, "Tonight. Don't shoot at us."); z.in(1.6, go); }); },
    "defector:trap": function (z, go) {
      const a = z.lead, L = crew(2); z.limit = 14; say(z, "I told you the truth.", "plead"); if (!L.length) { z.in(1.4, go); return; }
      L.forEach(function (p, i) { const w = a.yaw + (i ? 1.5 : -1.5); X.go(p, a.x + Math.sin(w) * 0.7, a.z + Math.cos(w) * 0.7, { pace: 3, near: 0.3, then: "guard", done: function () {
        if (i) return; X.snd("cloth", a.x, a.z); X.act(a, "bound"); a.keep = null;
        z.in(1.2, function () { const h = S.army.length ? M.where(S.army[Math.min(6, S.army.length - 1)].id) || S.you : S.you; X.go(a, h.x, h.z, { pace: 2.3, near: 1.4, as: "bound", then: "bound", done: function () { go(); } }); L.forEach(function (q, k) { X.go(q, h.x + (k ? 0.9 : -0.9), h.z, { pace: 1.8, near: 1.4, as: "guard", done: function () { M.home(q); } }); }); });
      } }); });
    },
    "defector:no": function (z, go) { z.lead.keep = null; say(z, "He'll kill me for coming here."); z.in(1.8, go); },
  };
  const pay_ = function (z, a) { const p = crew(1)[0]; X.act(a, "pay"); if (!p) return; const w = toward(a, S.you) - 0.4; X.go(p, a.x + Math.sin(w) * 0.9, a.z + Math.cos(w) * 0.9, { pace: 2.6, yaw: w + Math.PI, near: 0.3, then: "table", done: function () { X.snd("coins", a.x, a.z); M.after(1.2, function () { M.home(p); }); } }); };
  // your prisoners, out of the middle of your column
  function gang(z, spot, bound) {
    const b = z.bs[0], P = S.prisoners.slice(0, 9), tail = S.army.length ? M.where(S.army[Math.min(8, S.army.length - 1)].id) || S.you : S.you;
    const L = P.map(function (s, i) {
      const a = X.man({ key: "a" + s.id, s: s, x: tail.x + (i % 3 - 1) * 0.8, z: tail.z + (i / 3 | 0) * 0.8, yaw: toward(tail, b), act: "bound", group: "road" }), p = spot(i);
      a.b = b; a.keep = bound; a.home = { x: p.x, z: p.z, yaw: b.yaw, act: bound || "stretch" }; a.wait = i * 0.35; C.away[s.id] = 1; z.L.push(a);
      X.go(a, p.x, p.z, { pace: 2, yaw: b.yaw, near: 0.5, as: bound, then: bound || "stretch" }); return a;
    });
    if (bound) { untie(z); z.gang = L; tie(z); }
  }

  /* events.js, instead of doing its sums at once: true if there is something to see first */
  R.play = function (card, key, run) {
    const z = of(card.band), P = z && PLAY[card.id + ":" + key]; if (!z) return false;
    if (!P || !z.lead || z.lead.out || W.phase() !== "campaign") { z.st = "over"; z.tick = 0; return false; }
    z.run = run; z.st = "play"; z.t = 0; z.limit = 10; z.lead.face = toward(z.lead, S.you); z.L.forEach(function (a) { a.going = 0; });
    P(z, function () { finish(z); });
    return true;
  };
  function finish(z) { if (!z.run) return; const f = z.run; z.run = null; z.st = "over"; z.tick = 0; if (z.free) loose(z); f(); }

  /* ---------------------------------------------------------------- back in the ranks */
  function out(a) { X.gone(a); delete C.away[a.s.id]; delete C.slotOf[a.s.id]; }
  function back(a) { a.face = null; a.going = 0; X.free(a); X.go(a, a.home.x, a.home.z, { pace: 1.6, yaw: a.home.yaw, near: 0.4, as: a.keep, then: a.home.act }); }
  function follow(a) {
    if (a.going) return; a.going = 1; a.face = null; X.free(a); C.away[a.s.id] = 2;
    X.go(a, a.x, a.z, { near: a.keep ? 0.5 : 1.3, as: a.keep, track: function () { const s = C.slotOf[a.s.id] || (S.bands.indexOf(a.b) >= 0 ? a.b : S.you); a.pace = clamp(1.4 + gap(a, s) * 0.75, 1.5, 9); return s; }, done: function () { a.going = 0; if (!a.keep) out(a); else X.act(a, a.keep); } });
  }
  /* Whose is he now? His own party, a new one that crossed over, your column,
     or nobody's. The place he walks to follows from that. */
  function settle(z) {
    for (let i = z.L.length - 1; i >= 0; i--) {
      const a = z.L[i]; if (a.out) { z.L.splice(i, 1); continue; }
      const d = gap(a, S.you);
      if (a.lone) { if (d > 170) out(a); continue; }
      if (S.bands.indexOf(a.b) < 0 || a.b.men.indexOf(a.s) < 0) {
        a.b = S.bands.find(function (b) { return b && b.men && b.men.indexOf(a.s) >= 0; }) || null;
        if (!a.b && S.army.indexOf(a.s) < 0) { out(a); continue; }
        if (a.b) a.band = a.b;
      }
      if (d > 230) { out(a); continue; }
      if (a.b && a.b.mood === "camp" && !a.b.joining && !a.b.held && z.bs.indexOf(a.b) >= 0) { if (!a.to && !a.st && (gap(a, a.home) > 0.7 || (!a.next && a.act !== a.home.act))) back(a); a.going = 0; } else follow(a);
    }
  }
  function strike(z) { z.run = null; untie(z); X.unblock("road" + z.n); z.L.forEach(function (a) { if (!a.out) out(a); }); }
  function tick(dt) {
    for (let i = sets.length - 1; i >= 0; i--) {
      const z = sets[i], b = z.bs[0]; z.t += dt;
      if (z.rope) hang(z);
      if (z.run && z.t > z.limit) finish(z);
      if ((z.tick -= dt) > 0) continue; z.tick = 0.4;
      const d = Math.hypot(b.x - S.you.x, b.z - S.you.z);
      if (z.st === "wait") { if (!b.cast) z.st = "over"; else if (!z.up && d < 75) { z.up = 1; if (z.lead) wake(z); } }
      if (z.st !== "over") continue;
      settle(z); if (!z.L.length) { strike(z); sets.splice(i, 1); }
    }
  }
  R.clear = function () { sets.forEach(strike); sets.length = 0; };
  R.audit = function () { return sets.map(function (z) { return { id: z.id, st: z.st, men: z.L.length, met: !!z.hi, playing: !!z.run, roped: z.rope ? z.gang.length : 0 }; }); };

  W.module("road", Object.assign(R, {
    needs: ["campaign", "cast", "march"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast; M = W.march;
      C.extras.push(function (dt) { tick(Math.min(0.5, dt)); });
      W.on("phase:leave:campaign", R.clear); W.on("newgame", R.clear); W.on("loaded", R.clear);
    },
  }));
})();
