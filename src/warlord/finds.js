/* ============================================================
   warlord/finds.js — THINGS THE SAND KEPT (W.finds)

   Nine places on fourteen kilometers of island: a tarp under two inches of
   sand, a field nobody cleaned up, an aircraft on its belly, a tank, two houses
   without roofs and a cistern that still has water in it. They used to be cards
   that happened to you while you rode. Now they are where they are. You see the
   birds first, or one of your men does, or a headman mentions it over tea.

   Nothing is picked up by standing near it. You stop, you say what you want
   done, and your own men get down and do it; what they carry back is what you
   have. Some of it belonged to somebody, and he is coming.

   Where they are is a property of the seed. What you did to them is
   S.flags.finds.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const S = W.state, TAU = Math.PI * 2, clamp = W.clamp;
  const Q = W.finds = {};
  let ctx = null, C = null, X = null, M = null;
  const pick = function (a) { return a[(Math.random() * a.length) | 0]; };
  const gy = function (x, z) { const D = W.desert; return D.renderHeightAt ? D.renderHeightAt(x, z) : D.heightAt(x, z); };
  const cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
  const h = function (s, k) { return W.hash01(s.x, s.z, k); };
  const MIX = ["cache", "field", "plane", "ruin", "cache", "tank", "field", "ruin", "cache"];
  const SAW = {
    cache: ["Captain. Somebody's been digging, {d}.", "That's not how sand lies. There, {d}."],
    field: ["Birds, {d}. A lot of birds.", "Nobody buried anybody over there. {D}."],
    plane: ["There's a wing sticking out of that dune. {D}.", "That's an aircraft. {D}. What's left of one."],
    tank: ["Is that a tank? {D}.", "Something heavy died over there, {d}."],
    ruin: ["Walls, {d}. No smoke.", "Somebody used to live {d} of here."],
    spill: ["Bales in the sand, {d}. No camels.", "That was a caravan. {D}."],
  };
  function F() { let f = S.flags.finds; if (!f) f = S.flags.finds = { did: {}, map: null, seen: {} }; return f; }

  /* ============================================================ WHERE THEY ARE */
  let sites = null, siteSeed = null, cross = null;
  function all() {
    if (sites && siteSeed === S.seed) return sites;
    const D = W.desert; if (!D || !D.landPoint) return [];
    const R = W.rngFrom(((S.seed | 0) * 6151 + 77) >>> 0), L = []; siteSeed = S.seed;
    for (let i = 0; i < MIX.length; i++) {
      let p = null;
      for (let t = 0; t < 30 && !p; t++) {
        const q = D.landPoint(R, { maxSlope: 0.14, maxR: (D.RADIUS || 7000) * 0.8 });
        let ok = !!q;
        for (let k = 0; ok && k < S.outposts.length; k++) if (Math.hypot(S.outposts[k].x - q.x, S.outposts[k].z - q.z) < 620) ok = false;
        for (let k = 0; ok && k < L.length; k++) if (Math.hypot(L[k].x - q.x, L[k].z - q.z) < 1300) ok = false;
        if (ok) p = q;
      }
      if (p) L.push({ id: i, kind: MIX[i], x: p.x, z: p.z, yaw: W.hash01(p.x, p.z, 3) * TAU });
    }
    return (sites = L);
  }
  const state = function (s) { return F().did[s.id] || 0; };              // 1: taken, 2: laid to rest as well
  function live() {
    const L = all().filter(function (s) { return s.kind !== "cache" || !state(s) || s.group; }), sp = S.flags.town && S.flags.town.spill, f = F();
    if (f.map && !f.did.map) L.push(cross && cross.x === f.map.x ? cross : (cross = { id: "map", kind: "cache", big: 1, x: f.map.x, z: f.map.z, yaw: 0 }));
    if (sp) for (let i = 0; i < sp.length; i++) { const q = sp[i]; if (S.day - q.d <= 3 && q.n > 0) { const k = "sp" + q.x + "," + q.z; L.push(spills[k] || (spills[k] = { id: k, kind: "spill", x: q.x, z: q.z, yaw: q.x % 6, rec: q })); } }
    return L;
  }
  /* what an old man over tea would know */
  const spills = Object.create(null);
  Q.rumor = function (o) {
    let b = null, bd = 4200;
    const L = all();
    for (let i = 0; i < L.length; i++) { const s = L[i], d = Math.hypot(s.x - o.x, s.z - o.z); if (!state(s) && !F().seen[s.id] && d < bd) { bd = d; b = s; } }
    if (!b) return null;
    F().seen[b.id] = 1; b.told = 1;
    const w = M.bearing(b.x - o.x, b.z - o.z), hr = Math.max(1, Math.round(bd / 700));
    return ({ cache: "Men came through at night with shovels. They went " + w + " and came back without the shovels.", field: "There was a battle " + w + " of here. Nobody goes. The birds go.", plane: "My father saw an aircraft fall. " + cap(w) + ". He never told the soldiers.", tank: "There's a tank " + w + " of here. My cousin keeps goats behind it.", ruin: "Two houses, " + w + ". My grandmother's. The cistern was good." })[b.kind] + " " + cap(M.count(hr)) + (hr === 1 ? " hour's walk." : " hours' walk.");
  };
  Q.marks = function () { const f = F(), L = all().filter(function (s) { return f.seen[s.id] && !state(s); }).map(function (s) { return { x: s.x, z: s.z }; }); if (f.map && !f.did.map) L.push({ x: f.map.x, z: f.map.z, big: 1 }); return L; };

  /* ============================================================ WHAT THEY LOOK LIKE
     Built when you are within a kilometer of one, thrown away when you are not. */
  let rock = null, bale = null;
  function build(s) {
    const P = W.props, g = new THREE.Group(), y0 = gy(s.x, s.z), c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    s.local = function (x, z) { return { x: s.x + x * c + z * n, z: s.z - x * n + z * c }; };
    const put = function (o, x, z, yaw, sink) { const p = s.local(x, z); o.position.set(x, gy(p.x, p.z) - y0 - (sink || 0), z); o.rotation.y = yaw || 0; g.add(o); return o; };
    const mesh = function (geo, key) { const m = new THREE.Mesh(geo, P.mat(key)); m.castShadow = m.receiveShadow = true; return m; };
    rock = rock || new THREE.IcosahedronGeometry(0.2, 0);
    s.own = [];
    const seed = 40 + (typeof s.id === "number" ? s.id : 9) * 7;
    if (s.kind === "cache") {
      s.tarp = put(mesh(P.pillowGeo(s.big ? 3.4 : 2.5, 0.34, s.big ? 2.4 : 1.7), "burlap"), 0, 0, 0, 0.12);
      s.stones = []; for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2; s.stones.push(put(mesh(rock, "rockDark"), Math.cos(a) * (s.big ? 1.6 : 1.25), Math.sin(a) * (s.big ? 1.1 : 0.85), i, -0.02)); }
      s.pit = put(P.crates({ n: s.big ? 6 : 3, spread: s.big ? 2.4 : 1.3, seed: seed }), 0, 0, 0.3, 0.85); s.pit.visible = false;
      if (state(s)) { s.tarp.visible = false; s.pit.visible = false; }
    } else if (s.kind === "field") {
      const T0 = ["truck", "tank"]; for (let i = 0; i < 2; i++) { const w = P.wreck(T0[(seed + i) % 2], { seed: seed + i }); s.own.push(w); put(w, i ? 13 : -11, i ? -7 : 6, i * 2 + 0.6); }
      s.bodies = []; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + h(s, i) * 0.7, r = 4 + h(s, i + 9) * 6, x = Math.cos(a) * r, z = Math.sin(a) * r; s.bodies.push({ x: x, z: z }); if (state(s) < 2) { const b = P.bones({ seed: seed + i }); b.scale.setScalar(0.5); put(b, x, z, h(s, i + 20) * TAU, 0.05); } if (!state(s)) { const q = P.gun(i & 1 ? "ak47" : "carbine"); if (q) { q.rotation.x = -0.9; put(q, x + 0.6, z + 0.3, i, -0.3); (s.guns || (s.guns = [])).push(q); } } }
    } else if (s.kind === "plane" || s.kind === "tank") { const w = P.wreck(s.kind, { seed: seed }); s.own.push(w); put(w, 0, 0, 0); }
    else if (s.kind === "ruin") {
      put(P.house({ seed: seed, rot: 0 }), -5, 1, 0); put(P.house({ seed: seed + 5, rot: Math.PI / 2 }), 5, -3, 0);
      const wall = mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.7, 16, 1, true), "stone"); wall.material = P.cloth("stone"); put(wall, 0.8, 5.2, 0, -0.3); s.own.push(wall);
      const wat = mesh(new THREE.CircleGeometry(1.12, 16), "water"); put(wat, 0.8, 5.2, 0, -0.18); wat.rotation.x = -Math.PI / 2; s.own.push(wat);
    } else if (s.kind === "spill") { bale = bale || P.pillowGeo(0.95, 0.55, 0.6); s.bales = []; for (let i = 0; i < 6; i++) { const m = mesh(bale, i & 1 ? "burlap" : "hide"); put(m, h(s, i) * 5 - 2.5, h(s, i + 7) * 5 - 2.5, h(s, i + 3) * TAU, 0.08); s.bales.push(m); } }
    g.position.set(s.x, y0, s.z); g.rotation.y = s.yaw;
    CBZ.scene.add(g); s.group = g;
  }
  function raze(s) {
    if (!s.group) return;
    CBZ.scene.remove(s.group);
    if (W.props.forget) W.props.forget(s.group);
    // wrecks burn their own copies of the paint; the rest is shared
    s.own.forEach(function (o) { o.traverse(function (q) { if (q.isInstancedMesh) q.dispose(); if (q.material && !Array.isArray(q.material) && q.material._shared === false) q.material.dispose(); }); });
    s.group = null; s.guns = s.bales = s.stones = s.bodies = null; s.own = null;
  }

  /* THE BIRDS. They have been up there since before you landed. */
  let flock = null;
  const N = 7, _d = new THREE.Object3D();
  function birdGeo() {
    // two bent wings and a wedge of body, one meter eighty across
    const g = new THREE.BufferGeometry(), v = [0, 0, 0.34, 0.12, 0, -0.1, 0.5, 0.09, 0.12, 0.5, 0.09, 0.12, 0.12, 0, -0.1, 0.92, -0.02, -0.12, 0, 0, 0.34, -0.5, 0.09, 0.12, -0.12, 0, -0.1, -0.5, 0.09, 0.12, -0.92, -0.02, -0.12, -0.12, 0, -0.1, 0, 0, 0.42, -0.12, 0, -0.1, 0.12, 0, -0.1, 0.12, 0, -0.1, -0.12, 0, -0.1, 0, 0, -0.46];
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }
  function birds(t) {
    const L = live(); let s = null, bd = 3000;
    for (let i = 0; i < L.length; i++) { const q = L[i]; if (q.kind !== "spill" && !(q.kind === "field" && state(q) < 2)) continue; const d = Math.hypot(q.x - S.you.x, q.z - S.you.z); if (d < bd) { bd = d; s = q; } }
    const up = s && S.hour > 6.3 && S.hour < 19.2 && !(W.air && W.air.storm() > 0.2);
    if (!flock) { if (!up) return; flock = new THREE.InstancedMesh(birdGeo(), new THREE.MeshLambertMaterial({ color: 0x0b0a08, side: THREE.DoubleSide }), N); flock.frustumCulled = false; CBZ.scene.add(flock); }
    flock.visible = !!up; if (!up) return;
    const y = gy(s.x, s.z);
    for (let i = 0; i < N; i++) {
      const w = 0.16 + i * 0.013, a = t * w + i * 2.4, r = 16 + i * 5.5 + Math.sin(t * 0.09 + i) * 6, e = y + 26 + i * 8 + Math.sin(t * 0.13 + i * 1.7) * 5, k = 1.15 + (i % 3) * 0.2;
      _d.position.set(s.x + Math.cos(a) * r, e, s.z + Math.sin(a) * r);
      _d.rotation.set(0, -a, 0.42 + Math.sin(t * 0.6 + i) * 0.1, "YXZ"); _d.scale.set(k, k * (1 + 0.9 * Math.max(0, Math.sin(t * 5 + i * 9)) * (Math.sin(t * 0.31 + i * 2) > 0.6 ? 1 : 0)), k);
      _d.updateMatrix(); flock.setMatrixAt(i, _d.matrix);
    }
    flock.instanceMatrix.needsUpdate = true;
  }

  /* ============================================================ WHAT YOU SAY WHEN YOU STOP THERE */
  let on = null, job = null;
  const NAME = { cache: "A TARP UNDER THE SAND", field: "AN OLD FIELD", plane: "AN AIRCRAFT", tank: "A TANK", ruin: "TWO HOUSES", spill: "BALES" };
  function offer(s) {
    const L = [], hands = M.idle ? M.idle() : 0, st = state(s), none = hands < 2;
    if (s.kind === "cache") L.push({ label: "DIG IT UP", kind: "hot", off: none, on: function () { dig(s); } });
    if (s.kind === "field") { if (!st) L.push({ label: "TAKE THE RIFLES", kind: "hot", off: none, on: function () { search(s); } }); L.push({ label: "BURY THEM", off: none, on: function () { rest(s); } }); }
    if (s.kind === "plane") L.push({ label: "SEND TWO IN", kind: "hot", off: none, on: function () { plane(s); } });
    if (s.kind === "tank") L.push({ label: "STRIP IT", kind: "hot", off: none, on: function () { tank(s); } });
    if (s.kind === "ruin") L.push({ label: "FILL THE SKINS", kind: "hot", off: none, on: function () { cistern(s); } });
    if (s.kind === "spill") L.push({ label: "LOAD THEM", kind: "hot", off: none, on: function () { load(s); } });
    L.push({ label: "LEAVE IT", on: function () {} });
    ctx.verbs({ title: NAME[s.kind], options: L.map(function (o) { return { label: o.label, kind: o.kind || "", disabled: !!o.off, on: function () { on = null; o.on(); } }; }) });
    on = s;
  }
  const done = function (s, v) { F().did[s.id] = v || 1; if (s.rec) s.rec.n = 0; };
  function team(n, s) { const L = M.detail(n); L.forEach(function (a) { a.rush = 3.2; a.hold = "find"; }); job = { s: s, L: L, left: L.length }; return L; }
  function off(a) { a.hold = null; if (W.camp && !a.out) W.camp.release(a); if (job && --job.left <= 0) job = null; }
  // from where it was to the nearest animal of yours, on somebody's chest
  function haul(a, from, what, then) { const b = M.bagAt(0) || M.where(a.s.id) || S.you; X.run(a, [{ x: from.x, z: from.z, near: 0.8, act: "tend", secs: 1.6 }, { x: b.x + 1, z: b.z + 1, as: "lug", near: 1.4, pace: 1.35, act: "tend", secs: 1.2, end: function (q) { X.snd("drop", q.x, q.z); what(); } }], function () { if (then) then(a); else off(a); }); }

  function dig(s) {
    const big = !!s.big, n = big ? 9 : 3 + Math.floor(h(s, 41) * 5), wealth = clamp((big ? 0.72 : 0.55) + S.fame / 500, 0.3, 0.95), guns = []; for (let i = 0; i < n; i++) guns.push(W.bandGunFor(clamp(wealth + (h(s, 50 + i) - 0.5) * 0.3, 0.1, 1)));
    const L = team(3, s); if (!L.length) return; done(s);
    let k = 0;
    L.forEach(function (a, i) {
      const p = s.local(Math.cos(i * 2.1) * 1.9, Math.sin(i * 2.1) * 1.6);
      X.run(a, [{ x: p.x, z: p.z, yaw: Math.atan2(s.x - p.x, s.z - p.z), act: "dig", secs: big ? 24 : 15, beat: function (q) { X.snd("dig", q.x, q.z); }, tick: function () { if (s.tarp) s.tarp.position.y -= 0.0012; } }], function () {
        if (++k < L.length) { X.act(a, "hip"); return; }
        if (s.tarp) s.tarp.visible = false; if (s.pit) { s.pit.visible = true; s.pit.position.y += 0.45; } X.snd("cloth", s.x, s.z);
        X.talk([[a, big ? "Boxes. Oh, you beauty. Boxes." : "Rifles. Wrapped in oilcloth, like bread.", "point"], [L[0], cap(M.count(n)) + ". And tracks. Three days old, and there's a lot of them.", "listen"]], function () {
          let i = 0; const next = function (q) { if (q.out) return; const id = guns[i++]; if (id == null) { off(q); if (s.pit && i > guns.length + 1) s.pit.visible = false; return; } haul(q, s.local((i % 3) - 1, 0.6), function () { W.stash(id, 1); if (big && i === 1) { W.earn(140); X.snd("coins", q.x, q.z); } }, next); };
          L.forEach(next);
          const own = Math.max(5, Math.round(n * 1.6 + h(s, 61) * 8 + S.army.length * 0.12));
          M.after(26, function () { if (W.phase() !== "campaign" || !W.events || !W.events.spawnNear) return; W.events.spawnNear({ size: own, faction: "company", name: "THE OWNERS", hunt: true, r: 1100, cooldown: 24, hidden: true }); M.voice("Dust. They're coming back for it."); });
        });
      });
    });
  }
  function search(s) {
    const L = team(4, s); if (!L.length) return; done(s);
    const G = (s.guns || []).slice(), n = 2 + Math.floor(h(s, 42) * 5); let got = 0;
    L.forEach(function (a, i) {
      const steps = [];
      for (let k = i; k < s.bodies.length; k += L.length) (function (k) { const b = s.bodies[k], p = s.local(b.x + 0.6, b.z + 0.9); steps.push({ x: p.x, z: p.z, near: 0.4, act: "tend", secs: 4 + h(s, k) * 2, end: function (q) { if (G[k]) G[k].visible = false; if (got < n) { got++; W.stash(W.bandGunFor(0.25 + h(s, 70 + k) * 0.2), 1); X.snd("peg", q.x, q.z, { vol: 0.5 }); } } }); })(k);
      X.run(a, steps, function () { if (i === 0) { if (L.length > 1) while (got < n) { got++; W.stash(W.bandGunFor(0.3), 1); } X.talk([[a, pick(["This one has a letter. I can't read it.", "Same boots as mine. Exactly the same boots.", "He's still got his hand on it."])], [L[1] || a, cap(M.count(n)) + " that work."]], function () { L.forEach(off); }); } else X.act(a, "listen"); });
    });
  }
  function rest(s) {
    const L = team(5, s); if (!L.length) return; done(s, 2);
    let k = 0; const row = s.bodies.map(function (b, i) { return s.local(-4 + i * 1.6, 11); });
    L.forEach(function (a, i) {
      const steps = []; for (let j = i; j < row.length; j += L.length) (function (p) { steps.push({ x: p.x - Math.sin(s.yaw) * 1.05, z: p.z - Math.cos(s.yaw) * 1.05, yaw: s.yaw, act: "dig", secs: 17, beat: function (q) { X.snd("dig", q.x, q.z); }, end: function () { if (W.captains && W.captains.grave) W.captains.grave(p.x, p.z, s.yaw, "a stranger"); } }); })(row[j]);
      steps.push({ act: "bow", secs: 3 });
      X.run(a, steps, function () { if (++k < L.length) return; raze(s); X.say(a, pick(["I hope somebody does it for us.", "That's them done. Whoever they were."]), { important: true }); if (W.events) W.events.nudge(8, "you buried men who were nothing to you"); if (W.captains) W.captains.feel("saved", { k: 1.4, quiet: true }); L.forEach(off); });
    });
  }
  function plane(s) {
    const L = team(2, s); if (!L.length) return; done(s);
    L.forEach(function (a, i) { const p = s.local(i ? 2.6 : -2.6, 1.5); X.run(a, [{ x: p.x, z: p.z, near: 0.5, act: "tend", secs: 11 }, { act: "stand", secs: 0.4 }], function () {
      if (i) { X.act(a, "hip"); return; }
      const g = 60 + Math.round(h(s, 43) * 18) * 10, o = L[1] || a;
      // somewhere five to ten minutes' ride off, and it is a real place
      let m = null; const R = W.rngFrom(((S.seed | 0) * 97 + 5) >>> 0), f = F();
      if (!f.map) { const q = W.desert.landPoint(R, { near: { x: s.x, z: s.z }, nearR: 2600, maxSlope: 0.14 }); if (q && Math.hypot(q.x - s.x, q.z - s.z) > 500) m = q; }
      X.talk([[a, "The pilot's still in his seat. He's been there a while.", "listen"], [o, "There's a cash box. $" + g + ", and it's old money. Money's money."], m ? [a, "And a map. Somebody drew a cross on it, " + M.bearing(m.x - s.x, m.z - s.z) + " of here.", "point"] : [a, "Seats would make good saddles."]], function () { W.earn(g); X.snd("coins", a.x, a.z); if (m) f.map = { x: Math.round(m.x), z: Math.round(m.z) }; L.forEach(off); });
    }); });
  }
  function tank(s) {
    const L = team(3, s); if (!L.length) return; done(s);
    // the heaviest thing in the armory that a man could carry off it
    const G = W.gunList().slice().sort(function (a, b) { return W.gunPrice(b.id) - W.gunPrice(a.id); }), id = (G[1 + Math.floor(h(s, 44) * 3)] || G[0] || { id: "ak47" }).id;
    L.forEach(function (a, i) { const p = s.local(i === 0 ? 0 : i === 1 ? 2.7 : -2.7, i ? 0.6 : 4.4); X.run(a, [{ x: p.x, z: p.z, yaw: Math.atan2(s.x - p.x, s.z - p.z), act: i ? "hammer" : "haul", secs: 13, beat: i ? function (q) { X.snd("peg", q.x, q.z); } : null }], function () { if (i) { X.act(a, "hip"); return; } X.talk([[a, "It's coming. It's coming. Mind your feet."], [L[1] || a, cap(W.gunLabel(id).toLowerCase()) + ". Greased, too. God bless whoever greased it."]], function () { haul(a, s.local(0, 4), function () { W.stash(id, 1); }); for (let k = 1; k < L.length; k++) off(L[k]); }); }); });
  }
  function cistern(s) {
    const L = team(3, s); if (!L.length) return; F().did["w" + s.id] = S.day;
    const o = s.local(0.8, 5.2); let k = 0;
    L.forEach(function (a, i) { const w = i * 2.1, x = o.x + Math.sin(w) * 1.8, z = o.z + Math.cos(w) * 1.8, b = M.bagAt(i) || M.where(a.s.id) || S.you; X.run(a, [{ x: x, z: z, yaw: w + Math.PI, act: "haul", secs: 8, end: function () { X.snd("water", x, z); } }, { x: b.x + 1, z: b.z, near: 1.2, as: "bucket", act: "pour", secs: 2.4, end: function () { M.refill(M.cap() * 0.5); X.snd("water", b.x, b.z); } }], function () { if (++k === 1) X.say(a, pick(["Cold. How is it cold?", "There's a name scratched in here. Several."])); off(a); }); });
  }
  function load(s) {
    const L = team(3, s); if (!L.length || !s.bales) return; const B = s.bales.slice(); done(s); let i = 0;
    const next = function (q) { if (q.out) return; const b = B[i++]; if (!b) { off(q); return; } const p = s.local(b.position.x, b.position.z); X.go(q, p.x, p.z, { near: 0.7, pace: 2, done: function () { b.visible = false; haul(q, p, function () { W.earn(12); }, next); } }); };
    X.say(L[0], pick(["Salt. Six bales. Nobody left to ask.", "Look at the straps. Cut."])); L.forEach(next);
  }

  /* ============================================================ ONE FRAME */
  let slow = 0, t = 0, nag = 0;
  function frame(dt) {
    if (W.phase() !== "campaign" || !S.you.placed) return;
    t += dt; birds(t);
    if ((slow -= dt) > 0) return; slow = 0.35;
    const L = live(), f = F();
    for (let i = 0; i < L.length; i++) {
      const s = L[i], d = Math.hypot(s.x - S.you.x, s.z - S.you.z);
      if (d < 950) { if (!s.group) build(s); } else if (s.group && d > 1150) raze(s);
      const dead = s.kind === "field" ? state(s) > 1 : s.kind === "ruin" ? f.did["w" + s.id] === S.day : state(s);
      if (!s.said && !dead && d < (s.kind === "cache" ? 120 : 420) && S.army.length && C.speed() > 1 && !(s.kind === "ruin" && f.seen[s.id] > 1)) { s.said = 1; f.seen[s.id] = 2; const b = M.bearing(s.x - S.you.x, s.z - S.you.z); M.voice(pick(SAW[s.kind]).replace("{d}", b).replace("{D}", cap(b))); }
      if (d > 34) s.asked = 0;
      if (!dead && !job && !on && !s.asked && d < 17 && C.speed() < 0.8 && !(ctx.verbsOpen && ctx.verbsOpen()) && !(W.camp && W.camp.on())) { s.asked = 1; offer(s); }
    }
    if (on && (Math.hypot(on.x - S.you.x, on.z - S.you.z) > 30 || (ctx.verbsOpen && !ctx.verbsOpen()))) { if (ctx.verbsOpen && ctx.verbsOpen()) ctx.closeVerbs(); on = null; }
    if (job && job.L.every(function (a) { return a.out || a.group !== "fetch" || !a.hold; })) job = null;
    // the man with the map keeps looking at it
    if (f.map && !f.did.map && C.speed() > 2 && (nag -= 0.35) <= 0) { nag = 70; const d = Math.hypot(f.map.x - S.you.x, f.map.z - S.you.z); if (d > 130) M.voice(d < 500 ? "It should be close. It should be right about here." : "The cross is " + M.bearing(f.map.x - S.you.x, f.map.z - S.you.z) + " of us now."); }
  }
  Q.audit = function () { return { sites: all().map(function (s) { return s.kind + "@" + Math.round(s.x) + "," + Math.round(s.z) + ":" + state(s) + (s.group ? "+" : ""); }), map: F().map, job: job ? job.left : 0 }; };

  W.module("finds", Object.assign(Q, {
    needs: ["campaign", "cast", "march", "camp", "events", "captains", "oasis"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast; M = W.march;
      ctx.micro.onFrame(frame, { order: 10, id: "warlord-finds" });
      if (C.mapMarks) C.mapMarks.push(Q.marks);
      const clear = function () { (sites || []).forEach(raze); for (const k in spills) { raze(spills[k]); delete spills[k]; } if (cross) { raze(cross); cross = null; } on = null; job = null; if (flock) flock.visible = false; };
      W.on("newgame", function () { clear(); sites = null; }); W.on("loaded", function () { clear(); sites = null; });
      W.on("phase:leave:campaign", function () { clear(); });
    },
  }));
})();
