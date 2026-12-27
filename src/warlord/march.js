/* ============================================================
   warlord/march.js — A COLUMN THAT MARCHES LIKE ONE (W.march)

   Between two places on this island there used to be nothing: sixty men on a
   string and a card that said the well was dry. What a column in a desert is
   actually made of:

     WATER      every man drinks by the hour, more in the heat of the day, much
                more under a killing sun, little at night. It is on the backs of
                the baggage camels. Stop at a well or a pond and the men go down
                to it with the skins; ride past and they do not.
     THIRST     when the skins are flat the column slows, heads go down, and
                men start sitting down beside the track. A man left behind is
                gone from the roster and lying where he fell; ride back with
                water and he gets up. Some walk in by themselves in the cool.
     SCOUTS     two men ride out ahead and stand on the rises. What they see,
                one of them rides back and tells you, pointing at it.
     THE PACE   the heat of the day, the dark, thirst, blown sand and what you
                ride set how fast you go. Mounted columns are faster ones.
     HALTS      stop, and they sit down, drink, look at the horizon.
     SONGS      a column that is well led and watered sings in the cool hours.

   No numbers on the screen. The skins on the camels, the heads, the voices.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const S = W.state, TAU = Math.PI * 2, clamp = W.clamp;
  const M = W.march = {};
  let ctx = null, C = null, X = null;

  /* ---- what is remembered (S.flags.march, saved with everything else) ---- */
  function F() {
    let f = S.flags.march;
    if (!f) f = S.flags.march = { water: null, camels: 1, dry: 0, lost: [], sang: 0, warned: 0 };
    if (!f.lost) f.lost = [];
    return f;
  }
  const men = function () { return S.army.length + 1; };
  const clockNow = function () { return S.day * 24 + (S.hour < 6 ? S.hour + 24 : S.hour); };   // hours; the day turns at six
  const SKIN = 22, LOAD = 170;                    // man-hours of water: on a man's back, on a camel
  M.cap = function () { return men() * SKIN + F().camels * LOAD; };
  M.water = function () { const f = F(); if (f.water == null) f.water = M.cap(); return f.water; };
  M.dry = function () { return F().dry; };
  M.camels = function () { return F().camels; };
  M.addCamel = function (n) { F().camels = clamp(F().camels + n, 0, 12); };
  const storm = function () { return W.air ? W.air.storm() : 0; };
  // skins an hour, for one man
  function thirst() {
    const h = S.hour, wea = S.flags.ev ? S.flags.ev.wea : "clear";
    let k = h < 5.5 || h > 20.5 ? 0.4 : h > 10.5 && h < 16.5 ? 1.7 : 1;
    if (wea === "heat" && h > 7 && h < 19) k *= 1.8;
    return k;
  }
  M.hoursLeft = function () { return M.water() / Math.max(0.1, men() * thirst()); };

  /* ============================================================ THE PACE */
  const RIDE = { foot: 1, camel: 1.25, horse: 1.4, technical: 1.6 };
  let stoppedT = 0, goingT = 0;
  function setPace() {
    let k = 1;
    const mo = W.mounts;
    if (mo && mo.partyPace) { const p = mo.partyPace(); k = p < 1.5 ? RIDE.foot : p < 3.6 ? RIDE.camel : p < 5 ? RIDE.horse : RIDE.technical; }
    const h = S.hour, wea = S.flags.ev ? S.flags.ev.wea : "clear";
    if (h > 11 && h < 16) k *= wea === "heat" ? 0.74 : 0.88;
    if (h < 5 || h > 21) k *= 0.93;
    const d = F().dry;
    if (d > 1) k *= clamp(1 - (d - 1) * 0.05, 0.6, 1);
    if (F().tired > 18) k *= clamp(1 - (F().tired - 18) * 0.02, 0.72, 1);      // nobody has slept
    k *= 1 - 0.45 * storm();
    if (W.camp && W.camp.on && W.camp.on()) k = W.camp.pace();
    C.pace = k;
  }

  /* ============================================================ WHERE A MAN IS
     campaign.js hands every man in the column past here as it draws him, so
     this file knows where he is without asking, and may give him something to
     do. `rest` is each man's own way of standing about. */
  const at = Object.create(null);                 // id -> { x, z, yaw, i, back }
  const rest = Object.create(null);               // id -> actor-like { low, roll, k, act }
  let rows = 0, handlers = 0;
  function onColumnMan(m, s, i, back, dt) {
    const p = at[s.id] || (at[s.id] = {});
    p.x = m.x; p.z = m.z; p.yaw = m.yaw; p.i = i; p.back = back; rows = i + 1;
    if (s.wounded) m.limp = 0.55;
    const moving = C.speed() > 0.35;
    const r = rest[s.id];
    if (m.mount) return;
    if (moving) {
      if (r && r.low > 0) { r.low = Math.max(0, r.low - dt / 0.35); m.act = r.act; m.actor = r; return; }
      if (r) delete rest[s.id];
      if (storm() > 0.45) m.act = "shield";
      else if (singing > 0 && ((s.id * 7 + (S.day | 0)) % 5) === 0 && m.d2 < 1e9) m.act = null;
      return;
    }
    const st = storm();
    if (stoppedT < 1.2 + W.hash01(s.id, 11, 5) * 5 && !(st > 0.45)) return;
    let q = r;
    if (!q) {
      const h = W.hash01(s.id, S.day * 3 + Math.floor(S.hour), 17);
      const act = st > 0.45 ? "sit" : F().dry > 1 ? (h < 0.75 ? "sit" : "listen") : h < 0.34 ? "sit" : h < 0.46 ? "sitDrink" : h < 0.56 ? "sitTalk" : h < 0.66 ? "drinkUp" : h < 0.74 ? "shade" : h < 0.84 ? "talk" : "idle";
      q = rest[s.id] = { low: 0, roll: 0, k: 0, act: act };
      if (act === "drinkUp" && (F().dry > 0)) q.act = "idle";
    }
    q.low = Math.min(1, q.low + dt / 0.9);
    m.act = q.act; m.actor = q;
    if (q.act === "talk" || q.act === "sitTalk") m.yaw += Math.PI * 0.6 * (i & 1 ? 1 : -1);
  }
  M.where = function (id) { return at[id] || null; };

  /* ============================================================ THE BAGGAGE
     The camels walk behind the last man in the file, roped nose to tail behind
     the men who lead them, and stop when he stops. */
  const _t = { x: 0, z: 0, tx: 0, tz: 1 };
  const bag = [];
  let ropes = null;
  const ROPE_N = 12;
  function rope(i, ax, ay, az, bx, by, bz) {
    if (!ropes) {
      const g = new THREE.CylinderGeometry(0.012, 0.012, 1, 4); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5);
      ropes = new THREE.InstancedMesh(g, W.props.mat("rope"), ROPE_N);
      ropes.frustumCulled = false; CBZ.scene.add(ropes);
    }
    _a.set(ax, ay, az); _b.set(bx, by, bz); _d.subVectors(_b, _a);
    const L = _d.length() || 0.001;
    _q.setFromUnitVectors(_z, _d.multiplyScalar(1 / L));
    ropes.setMatrixAt(i, _m.compose(_a, _q, _s.set(1, 1, L)));
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
  const gy = function (x, z) { const D = W.desert; return D.renderHeightAt ? D.renderHeightAt(x, z) : D.heightAt(x, z); };
  C = W.campaign;
  M.bagAt = function (k) { const b = k < F().camels ? bag[k] : null; return b && Math.abs(b.x - S.you.x) < 160 && Math.abs(b.z - S.you.z) < 160 ? b : null; };
  function drawBaggage(dt) {
    const n = F().camels, inCamp = W.camp && W.camp.on && W.camp.on();
    let r = 0;
    if (!inCamp) {
      const base = Math.max(8, C.tail) + 6.5;
      for (let k = 0; k < n; k++) {
        const t = C.trailAt(base + k * 4.8, _t);
        const b = bag[k] || (bag[k] = { x: t.x, z: t.z, yaw: S.you.yaw });
        let gx = t.x, gz = t.z;
        if (t.short) { gx -= t.tx * (base + k * 4.8) * 0.0; const bx = S.you.x - Math.sin(S.you.yaw) * (base + k * 4.8), bz = S.you.z - Math.cos(S.you.yaw) * (base + k * 4.8); gx = bx; gz = bz; }
        const side = (k & 1 ? 0.7 : -0.7);
        gx += t.tz * side; gz += -t.tx * side;
        const dx = gx - b.x, dz = gz - b.z, d = Math.hypot(dx, dz);
        if (d > 140) { b.x = gx; b.z = gz; b.yaw = Math.atan2(t.tx, t.tz); }
        else {
          const sp = Math.min(d, dt * (C.speed() * 1.15 + d * 0.9 + 0.2));
          if (d > 0.25) {
            b.x += dx / d * sp; b.z += dz / d * sp;
            if (sp / Math.max(dt, 0.001) > 0.35) { let q = Math.atan2(dx, dz) - b.yaw; while (q > Math.PI) q -= TAU; while (q < -Math.PI) q += TAU; b.yaw += clamp(q, -dt * 2.6, dt * 2.6); }
          }
        }
        C.beast("bag" + k, "camel:led", b.x, b.z, b.yaw);
        // nose rope to the tail of the one ahead (or to the man leading the first)
        const nx = b.x + Math.sin(b.yaw) * 1.95, nz = b.z + Math.cos(b.yaw) * 1.95, ny = gy(b.x, b.z) + 2.74;
        if (r < ROPE_N) {
          if (k > 0) { const p = bag[k - 1]; rope(r++, nx, ny, nz, p.x - Math.sin(p.yaw) * 1.1, gy(p.x, p.z) + 1.9, p.z - Math.cos(p.yaw) * 1.1); }
          else if (rows) { const L = lastMan(); if (L && Math.hypot(L.x - nx, L.z - nz) < 9) rope(r++, nx, ny, nz, L.x, gy(L.x, L.z) + 1.0, L.z); }
        }
      }
    }
    if (ropes) { ropes.count = r; ropes.visible = r > 0 && W.phase() === "campaign"; ropes.instanceMatrix.needsUpdate = true; }
  }
  function lastMan() { for (let i = S.army.length - 1; i >= 0; i--) { const p = at[S.army[i].id]; if (p && p.i === rows - 1) return p; } return null; }

  /* ============================================================ WHO SPEAKS */
  function near(x, z, not) {
    let best = null, bd = 1e9;
    for (let i = 0; i < S.army.length && i < 60; i++) {
      const s = S.army[i], p = at[s.id];
      if (!p || C.away[s.id] || s === not) continue;
      const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  const mouths = Object.create(null);
  function mouth(s) {
    return mouths[s.id] || (mouths[s.id] = { s: s, name: s.name, act: "stand", mount: null, get x() { const p = at[s.id]; return p ? p.x : S.you.x; }, get z() { const p = at[s.id]; return p ? p.z : S.you.z; }, get out() { return S.army.indexOf(s) < 0; } });
  }
  M.mouth = mouth;
  // somebody at your shoulder says it
  M.voice = function (text, o) {
    const s = near(S.you.x, S.you.z);
    if (!s) return false;
    const mm = mouth(s); mm.mount = s.mount || null;
    return X.say(mm, text, Object.assign({ important: true }, o || {}));
  };
  const line = function (a) { return a[(Math.random() * a.length) | 0]; };
  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  M.count = function (n) {
    if (n <= 12) return NUM[n];
    if (n < 18) return "fifteen";
    if (n < 25) return "twenty";
    if (n < 35) return "thirty";
    if (n < 45) return "forty";
    if (n < 60) return "fifty";
    if (n < 80) return "seventy";
    if (n < 130) return "a hundred";
    return n < 180 ? "a hundred and fifty" : "two hundred and more";
  };
  const DIR = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
  M.bearing = function (dx, dz) { return DIR[Math.round(Math.atan2(dx, -dz) / (Math.PI / 4) + 16) % 8]; };
  const cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };

  /* ============================================================ MEN LEFT BEHIND */
  function fall(s, why) {
    const p = at[s.id];
    if (!p || C.away[s.id]) return null;
    C.away[s.id] = 1;
    const a = X.man({ key: "a" + s.id, s: s, x: p.x, z: p.z, yaw: p.yaw, group: "fallen" });
    a.why = why; a.hours = 0; a.st = "down"; a.mount = null;
    X.act(a, why === "storm" ? "sit" : "sitBound");
    if (Math.random() < 0.7) X.say(a, line(why === "storm" ? ["I can't see them.", "Where is the column?"] : ["Go on. I'll catch you up.", "I need to sit.", "Water. Any of you.", "Leave me. Go on."]));
    W.emit("march:fell", { s: s, why: why });
    return a;
  }
  M.fallen = function () { return X.of("fallen"); };
  function pickNext() {
    let best = null, bs = -1;
    for (let i = 0; i < S.army.length && i < 60; i++) {
      const s = S.army[i], p = at[s.id];
      if (!p || C.away[s.id] || s.captain) continue;
      const k = (s.wounded ? 3 : 0) + (s.mount ? -1 : 0) - W.tierIndex(s.tier) * 0.4 + W.hash01(s.id, S.day, 71) * 1.5 + (p.i || 0) * 0.02;
      if (k > bs) { bs = k; best = s; }
    }
    return best;
  }
  function comeBack(a) {
    C.away[a.s.id] = 2; a.st = "back";
    X.go(a, a.x, a.z, { pace: 15, near: 1.6, track: function () { a.pace = Math.max(4.5, C.speed() * 1.35 + 2); return C.slotOf[a.s.id] || S.you; }, done: function () { delete C.away[a.s.id]; X.gone(a); } });
  }
  let helper = null;
  function stepFallen(dt, dh) {
    const L = X.of("fallen"), f = F();
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (a.st !== "down") continue;
      if (S.army.indexOf(a.s) < 0) { delete C.away[a.s.id]; X.gone(a); continue; }
      a.hours += dh;
      if (a.why === "thirst" && a.hours > 1.6 && a.act === "sitBound") X.act(a, "lie");
      const d = Math.hypot(a.x - S.you.x, a.z - S.you.z);
      if (d > 330) {
        // you are gone: he is off the roll, and where he fell is remembered
        W.removeSoldier(a.s.id, false);
        delete C.away[a.s.id];
        f.lost.push({ s: a.s, x: Math.round(a.x), z: Math.round(a.z), h: clockNow(), why: a.why });
        X.gone(a);
        W.emit("march:left", { s: a.s, why: a.why });
      } else if (a.why !== "thirst" && storm() < 0.3) { X.act(a, "stand"); comeBack(a); }
      else if (d < 90 && stoppedT > 0.8 && M.water() > 1 && !helper) sendWater(a);
    }
    // the ones you rode away from: seen again if you go back, found again if they can walk
    for (let i = f.lost.length - 1; i >= 0; i--) {
      const r = f.lost[i], d = Math.hypot(r.x - S.you.x, r.z - S.you.z), age = clockNow() - r.h;
      if (!r.dead && age > (r.why === "thirst" ? 15 : 30)) { r.dead = 1; W.emit("march:died", { s: r.s, why: r.why }); }
      if (r.dead) {
        if (age > 96 && d > 500) { f.lost.splice(i, 1); if (r._a) X.gone(r._a); }
        else if (d < 420 && !lying[r.s.id]) { lying[r.s.id] = X.man({ key: "x" + r.s.id, s: r.s, x: r.x, z: r.z, yaw: W.hash01(r.s.id, 2, 3) * TAU, group: "dead", act: "lie" }); lying[r.s.id].still = 1; }
        continue;
      }
      if (d < 420) {
        f.lost.splice(i, 1);
        W.addSoldier(r.s);
        C.away[r.s.id] = 1;
        const a = X.man({ key: "a" + r.s.id, s: r.s, x: r.x, z: r.z, yaw: Math.atan2(S.you.x - r.x, S.you.z - r.z), group: "fallen", act: age > 2 && r.why === "thirst" ? "lie" : "sitBound" });
        a.why = r.why; a.hours = 0; a.st = "down";
        if (d < 240) X.say(a, "Here! Over here!");
      }
    }
  }
  const lying = Object.create(null);
  function sendWater(a) {
    const s = near(a.x, a.z, a.s), p = s && at[s.id];
    if (!s || !p) { if (!S.army.length || S.army.length < 2) { F().water -= 2; X.act(a, "stand"); comeBack(a); } return; }
    C.away[s.id] = 1;
    const h = helper = X.man({ key: "a" + s.id, s: s, x: p.x, z: p.z, yaw: p.yaw, group: "fetch" });
    h.st = "help";
    const yaw = Math.atan2(a.x - p.x, a.z - p.z);
    X.go(h, a.x - Math.sin(yaw) * 0.85, a.z - Math.cos(yaw) * 0.85, { pace: 5.2, yaw: yaw, then: "tend", as: "bucket", done: function () {
      X.say(h, line(["Slowly. Small sips.", "Drink. Easy.", "Up you get."]));
      if (a.act === "lie") X.act(a, "sitDrink"); else X.act(a, "sitDrink");
      after(3.4, function () { F().water = Math.max(0, F().water - 3); X.say(a, line(["God keep you.", "I thought you had gone.", "I can walk."])); X.act(a, "stand"); if (a.st === "down") comeBack(a); home(h); helper = null; W.emit("march:saved", { s: a.s }); });
    } });
  }
  function home(h, as) {
    if (h.out) return;
    C.away[h.s.id] = 2;
    X.go(h, h.x, h.z, { pace: 5, near: 1.5, as: as || null, track: function () { h.pace = Math.max(4.6, C.speed() * 1.35 + 2); return C.slotOf[h.s.id] || S.you; }, done: function () { delete C.away[h.s.id]; X.gone(h); } });
  }
  M.home = home;

  const beats = [];
  function after(t, f) { beats.push({ t: t, f: f }); }
  M.after = after;
  /* A DETAIL: so many sound men out of the column to do a job. They are off it
     until somebody sends them home (camp.js release). */
  const fit = function (s) { return !s.wounded && !s.captain && !C.away[s.id] && !!at[s.id]; };
  M.idle = function () { let n = 0; for (let i = 0; i < S.army.length; i++) if (fit(S.army[i])) n++; return n; };
  M.detail = function (n) {
    const L = [];
    for (let i = 0; i < S.army.length && L.length < n; i++) {
      const s = S.army[i]; if (!fit(s)) continue;
      const p = at[s.id], a = X.man({ key: "a" + s.id, s: s, x: p.x, z: p.z, yaw: p.yaw, group: "fetch" });
      C.away[s.id] = 1; a.rush = 3; a.gait = 1.4; L.push(a);
    }
    return L;
  };

  /* ============================================================ TO THE WATER
     Three men with skins, down to the edge, on their knees, and back up. The
     skins are full when they are carried back, not when you arrive. */
  let fetch = null;
  function waterNear() {
    const D = W.desert, L = D.oases || [];
    for (let i = 0; i < L.length; i++) {
      const o = L[i], d = Math.hypot(o.x - S.you.x, o.z - S.you.z);
      if (d > o.r + 45) continue;
      // the first wet sand on the line from you to the middle of it
      for (let k = 0; k < 40; k++) {
        const t = k / 40, x = S.you.x + (o.x - S.you.x) * t, z = S.you.z + (o.z - S.you.z) * t;
        if (D.heightAt(x, z) < o.waterY + 0.12) return { x: x, z: z, pond: o };
      }
    }
    const P = W.outpost && W.outpost.nearest ? W.outpost.nearest(S.you.x, S.you.z, 70) : null;
    if (P) {
      const g = C.outpostGroup ? C.outpostGroup(P) : null, yaw = g ? g.rotation.y : P.yaw || 0;
      const lx = P.kind === "well" ? 9.5 : 2.5, lz = P.kind === "well" ? -3.2 : 6;
      return { x: P.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z: P.z - lx * Math.sin(yaw) + lz * Math.cos(yaw), post: P };
    }
    return null;
  }
  M.waterNear = waterNear;
  function stepWater(dt) {
    if (fetch) {
      if (C.speed() > 2 && !fetch.called) { fetch.called = 1; for (const h of fetch.men) if (!h.home) { h.home = 1; home(h); } fetch = null; }
      else if (!fetch.men.some(function (h) { return !h.home; })) fetch = null;
      return;
    }
    if (stoppedT < 1.1 || M.water() > M.cap() * 0.93) return;
    const w = waterNear();
    if (!w) return;
    if (!S.army.length) { F().water = M.cap(); F().dry = 0; return; }
    const list = [];
    for (let i = 0; i < S.army.length && list.length < 3; i++) { const s = S.army[i]; if (at[s.id] && !C.away[s.id] && !s.wounded && !s.captain) list.push(s); }
    if (!list.length) return;
    fetch = { men: [], called: 0 };
    list.forEach(function (s, i) {
      const p = at[s.id];
      C.away[s.id] = 1;
      const h = X.man({ key: "a" + s.id, s: s, x: p.x, z: p.z, yaw: p.yaw, group: "fetch" });
      const yaw = Math.atan2(w.x - p.x, w.z - p.z), sx = Math.cos(yaw) * (i - 1) * 1.5, sz = -Math.sin(yaw) * (i - 1) * 1.5;
      h.wait = i * 0.5;
      X.go(h, w.x + sx, w.z + sz, { pace: 3.4 + i * 0.3, as: "bucket", yaw: yaw, then: "tend", done: function () {
        after(3.6 + i * 0.4, function () {
          if (h.out || h.home) return;
          h.home = 1;
          const f = F(); f.dry = 0; f.water = Math.min(M.cap(), M.water() + M.cap() / list.length + 1);
          C.away[s.id] = 2;
          X.go(h, h.x, h.z, { pace: 2.6, as: "bucket", near: 1.5, track: function () { h.pace = Math.max(2.6, C.speed() * 1.35); return C.slotOf[s.id] || S.you; }, done: function () { delete C.away[s.id]; X.gone(h); } });
        });
      } });
      fetch.men.push(h);
    });
  }

  /* ============================================================ SCOUTS */
  const scouts = [];
  const told = Object.create(null);
  function scoutUp() {
    if (scouts.length >= 2 || S.army.length < 5 || goingT < 3 || storm() > 0.3) return;
    let best = null, bs = -1;
    for (let i = 0; i < S.army.length && i < 60; i++) {
      const s = S.army[i];
      if (!at[s.id] || C.away[s.id] || s.wounded || s.captain) continue;
      const k = (s.mount ? 4 : 0) + W.tierIndex(s.tier) + W.hash01(s.id, 5, 31);
      if (k > bs) { bs = k; best = s; }
    }
    if (!best) return;
    const p = at[best.id], side = scouts.length ? -scouts[0].side : (W.hash01(S.day, 3, 9) < 0.5 ? 1 : -1);
    C.away[best.id] = 1;
    const a = X.man({ key: "a" + best.id, s: best, x: p.x, z: p.z, yaw: p.yaw, group: "scout" });
    a.mount = best.mount || null;
    const sc = { a: a, s: best, side: side, st: "", t: 0 };
    scouts.push(sc);
    out(sc);
  }
  function out(sc) {
    if (sc.st !== "out") sc.t = 0;
    sc.st = "out";
    X.go(sc.a, sc.a.x, sc.a.z, { pace: 20, near: 5, then: "shade", track: function (a) {
      a.to.near = C.speed() > 1 ? 0.4 : 6;                 // he rides out there for as long as you ride, and stops where he is when you stop
      const g = goingT > 0.5 ? 1 : 0.6, y = S.you.yaw + sc.side * 0.42, R = (sc.side > 0 ? 92 : 72) * g + 14;
      a.pace = Math.max(9, C.speed() * 1.45 + 2);
      const x = S.you.x + Math.sin(y) * R, z = S.you.z + Math.cos(y) * R;
      return W.desert.onLand(x, z) ? { x: x, z: z } : { x: S.you.x + Math.sin(y) * 12, z: S.you.z + Math.cos(y) * 12 };
    } });
  }
  function recall(sc) { const i = scouts.indexOf(sc); if (i >= 0) scouts.splice(i, 1); home(sc.a); }
  // everybody back in one place, now: the camp takes them over where they stand
  M.callIn = function () { scouts.length = 0; fetch = null; helper = null; X.drop("scout"); X.drop("fetch"); };
  M.refill = function (n) { const f = F(); f.water = clamp(M.water() + n, 0, M.cap()); f.dry = 0; };
  function stepScouts(dt) {
    for (let i = scouts.length - 1; i >= 0; i--) {
      const sc = scouts[i], a = sc.a;
      if (S.army.indexOf(sc.s) < 0) { delete C.away[sc.s.id]; X.gone(a); scouts.splice(i, 1); continue; }
      sc.t += dt;
      if (storm() > 0.3) { recall(sc); continue; }
      if (sc.st === "out" && !a.to) {
        const y = S.you.yaw + sc.side * 0.42, d = Math.hypot(a.x - S.you.x - Math.sin(y) * 90, a.z - S.you.z - Math.cos(y) * 90);
        if (C.speed() > 1 && (d > 26 || goingT > 0.6)) out(sc);
      }
      if (sc.st === "tell" && sc.t > sc.hold) out(sc);
    }
    if (C.speed() > 2) scoutUp();
  }
  let lookT = 0;
  function look(dt) {
    lookT -= dt;
    if (lookT > 0 || !scouts.length) return;
    lookT = 0.6;
    const now = clockNow(), vis = 640 * (S.hour < 5.4 || S.hour > 20.4 ? 0.45 : 1) * (1 - 0.7 * storm());
    for (let i = 0; i < scouts.length; i++) {
      const sc = scouts[i];
      if (sc.st !== "out" || sc.t < 2) continue;
      let hit = null, hd = vis;
      for (let k = 0; k < S.bands.length; k++) {
        const b = S.bands[k];
        if (b.x == null || b.held || b.joining || b.transient || (told[b.id] && now - told[b.id] < 5)) continue;
        const d = Math.hypot(b.x - sc.a.x, b.z - sc.a.z), dy = Math.hypot(b.x - S.you.x, b.z - S.you.z);
        if (dy < 150 || d > hd) continue;
        hd = d; hit = b;
      }
      if (!hit) continue;
      told[hit.id] = now;
      report(sc, function () { return { x: hit.x, z: hit.z }; }, sight(hit));
      return;
    }
  }
  function sight(b) {
    const n = W.bandSize(b), dx = b.x - S.you.x, dz = b.z - S.you.z;
    const ridden = W.mounts && W.mounts.bandMountedN ? W.mounts.bandMountedN(b) > n * 0.4 : false;
    const what = b.kind === "caravan" || /CARAVAN/.test(b.name || "") ? (n === 1 ? "trader" : "with a caravan") : ridden ? (n === 1 ? "rider" : "riders") : n === 1 ? "man" : "men";
    const out = [cap(M.count(n)) + " " + what + ", " + M.bearing(dx, dz) + "."];
    const odds = W.yourPower() / Math.max(1, W.bandPower ? W.bandPower(b) : W.power(b.men || []));
    if (b.warlordId) { const w = W.warlords && W.warlords.warlord ? W.warlords.warlord(b.warlordId) : null; out.push(w ? "They fly " + w.name + "'s colors." : "A warlord's column."); }
    if (b.mood === "hunt") out.push("They have seen us. They are coming.");
    else if (b.mood === "flee") out.push("They are running from us.");
    else if (b.mood === "camp") out.push("They have stopped to rest.");
    else out.push(odds < 0.7 ? "Too many for us." : odds > 1.8 ? "We could take them." : "It would be a fight.");
    return out;
  }
  function report(sc, where, lines) {
    const a = sc.a;
    sc.st = "ride"; sc.t = 0; sc.hold = 1.2;
    X.go(a, a.x, a.z, { pace: 24, near: 1.6, track: function (q) {
      q.pace = Math.max(17, C.speed() * 1.6 + 4);
      const y = S.you.yaw + 0.75;
      return { x: S.you.x + Math.sin(y) * 4.2, z: S.you.z + Math.cos(y) * 4.2 };
    }, then: "point", done: function (q) {
      sc.st = "tell"; sc.t = 0; sc.hold = 1.6 + lines.length * 2.4;
      const p = where(); q.face = Math.atan2(p.x - q.x, p.z - q.z);
      // you did not stop for it, so he keeps up and points while he runs
      if (C.speed() > 1) X.go(q, q.x, q.z, { pace: 17, near: 0.4, as: "point", then: "point", track: function (w) { w.to.near = C.speed() > 1 ? 0.3 : 3; w.pace = Math.max(3, C.speed() * 1.15 + 1.5); const y = S.you.yaw + 0.75; return { x: S.you.x + Math.sin(y) * 3.6, z: S.you.z + Math.cos(y) * 3.6 }; } });
      X.talk(lines.map(function (l, i) { return [q, l, i ? "point" : "point"]; }), function () { q.face = null; });
      W.emit("march:report", { lines: lines });
    } });
  }
  // finds.js and air.js have things for them to see too
  M.report = function (x, z, lines) {
    const sc = scouts.find(function (q) { return q.st === "out"; });
    if (!sc) return M.voice(lines[0]);
    report(sc, function () { return { x: x, z: z }; }, lines); return true;
  };

  /* ============================================================ THE SONG
     One man lifts a line and the column answers it, in step. Voices, not a
     tune on a speaker: three detuned reeds through the two formants of an open
     vowel per part, an original line in hijaz. Nothing sings unless they would. */
  let singing = 0, noteT = 0, noteI = 0, singer = null;
  const ST = [0, 1, 4, 5, 7, 8, 10, 12];
  const CALL = [[4, 1], [5, 0.5], [4, 0.5], [2, 1], [1, 0.5], [2, 0.5], [0, 2]];
  const ANSWER = [[0, 0.5], [0, 0.5], [2, 1], [1, 1], [0, 1], [-1, 0.5], [0, 1.5]];
  const WORDS = [["The road is long, the well is deep", "Walk on, walk on"], ["My mother asked me where I'd go", "East, she said, and home by snow"], ["Sand in the bread and sand in the bed", "Walk on, walk on"], ["Who has the water? The captain has none", "Then drink the moon and curse the sun"]];
  let verse = 0;
  function tone(freq, t, dur, vol, crowd) {
    const ac = CBZ.getAudioCtx && CBZ.getAudioCtx();
    if (!ac || ac.state !== "running" || (W.feel && W.feel.muted && W.feel.muted())) return;
    const bus = CBZ.audioSfxBus ? CBZ.audioSfxBus() : null;
    if (!bus) return;
    const g = ac.createGain(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), mix = ac.createGain();
    f1.type = f2.type = "bandpass"; f1.frequency.value = 620; f1.Q.value = 3.2; f2.frequency.value = 1080; f2.Q.value = 5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.07); g.gain.setValueAtTime(vol, t + dur * 0.72); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.04);
    const n = crowd ? 4 : 2, os = [];
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator(); o.type = "sawtooth";
      const base = freq * (crowd && i === 3 ? 0.5 : 1);
      o.frequency.setValueAtTime(base * 0.985, t); o.frequency.linearRampToValueAtTime(base * (1 + (i - 1) * 0.006), t + 0.09 + i * 0.02);
      o.connect(mix); o.start(t); o.stop(t + dur * 1.06); os.push(o);
    }
    mix.gain.value = 0.5; mix.connect(f1); mix.connect(f2); f1.connect(g); f2.connect(g); g.connect(bus);
    os[0].onended = function () { try { g.disconnect(); mix.disconnect(); f1.disconnect(); f2.disconnect(); } catch (e) {} };
  }
  const camV = new THREE.Vector3();
  function hear(x, z) { CBZ.camera.getWorldPosition(camV); return clamp(1 - Math.hypot(camV.x - x, camV.z - z) / 190, 0, 1); }
  M.phrase = function (who, answer, x, z) {              // one line of it; camp.js sings the same song round a fire
    const ac = CBZ.getAudioCtx && CBZ.getAudioCtx(), P = answer ? ANSWER : CALL, beat = 0.42;
    let t = ac ? ac.currentTime + 0.03 : 0, len = 0;
    const v = 0.075 * hear(x, z) * (answer ? 1.3 : 1);
    for (let i = 0; i < P.length; i++) {
      const st = P[i][0] < 0 ? ST[ST.length + P[i][0] - 1] - 12 : ST[P[i][0]], d = P[i][1] * beat;
      if (ac && v > 0.002) tone(147 * Math.pow(2, st / 12), t, d, v, answer);
      t += d; len += d;
    }
    return len;
  };
  M.words = function (i, answer) { return WORDS[i % WORDS.length][answer ? 1 : 0]; };
  function stepSong(dt) {
    const f = F(), L = W.events && W.events.loyalty ? W.events.loyalty() : 60, h = S.hour;
    if (singing <= 0) {
      if (goingT < 22 || S.army.length < 8 || L < 52 || f.dry > 0 || storm() > 0.1) return;
      if (!((h > 6 && h < 9.5) || (h > 16.8 && h < 21))) return;
      if (clockNow() - f.sang < 9) return;
      f.sang = clockNow(); singing = 4; noteI = 0; noteT = 0.4;
      singer = near(S.you.x, S.you.z);
      if (W.events && W.events.nudge) W.events.nudge(1.2, "they were singing");
      W.emit("march:song", { by: singer });
      return;
    }
    if (C.speed() < 1 || f.dry > 0 || storm() > 0.1) { singing = 0; return; }
    noteT -= dt;
    if (noteT > 0) return;
    const ans = noteI & 1, p = singer && at[singer.id] || S.you;
    noteT = M.phrase(singer, ans, p.x, p.z) + 0.25;
    if (!ans && singer) X.say(M.mouth(singer), M.words(verse, 0), { force: true });
    else { const s2 = S.army[(verse * 7 + 11) % Math.min(60, S.army.length)]; if (s2 && at[s2.id]) X.say(M.mouth(s2), M.words(verse, 1), { force: true }); verse++; }
    if (++noteI >= 8) { singing = 0; }
  }
  M.singing = function () { return singing > 0; };

  /* ============================================================ THE HOUR */
  let hourWas = null, dropT = 0, mirT = 0, frontSaid = -1;
  function stepHour(dt) {
    const hNow = clockNow();
    if (hourWas == null || Math.abs(hNow - hourWas) > 30) { hourWas = hNow; return 0; }
    const dh = Math.max(0, hNow - hourWas); hourWas = hNow;
    if (dh <= 0) return 0;
    const f = F(), before = M.water();
    f.water = clamp(before, 0, M.cap());
    const inCamp = W.camp && W.camp.on && W.camp.on(), wet = waterNear() && (inCamp || stoppedT > 4);
    if (!wet) f.water = Math.max(0, f.water - dh * men() * thirst() * (inCamp ? 0.6 : 1));
    if (f.water > 0) f.dry = 0; else f.dry += dh * (thirst() > 1 ? 1.3 : thirst() < 0.6 ? 0.45 : 1);
    if (!inCamp && S.army.length) {
      const left = M.hoursLeft();
      if (left < 3 && f.water > 0 && hNow - f.warned > 6) { f.warned = hNow; M.voice(line(["The skins are light. We need a well.", "Three hours of water, no more.", "The camels are carrying air."])); }
      if (f.water <= 0 && before > 0) { M.voice(line(["That was the last of the water.", "Skins are flat. All of them."])); W.emit("march:dry", {}); }
    }
    return dh;
  }
  function stepDrop(dt, dh) {
    const f = F(), st = storm(), moving = C.speed() > 1.5;
    if (f.dry > 3.2 && moving && S.army.length > 1) {
      dropT -= dh * (f.dry > 8 ? 2 : 1);
      if (dropT <= 0) { dropT = 0.6 + Math.random() * 0.7; const s = pickNext(); if (s) fall(s, "thirst"); }
    } else if (st > 0.6 && moving && S.army.length > 3) {
      dropT -= dh;
      if (dropT <= 0) {
        dropT = 0.32 + Math.random() * 0.45;
        const s = pickNext();
        if (s) { const a = fall(s, "storm"); if (a && Math.random() < 0.5) M.voice(line(["We are losing men back there!", "Stop! Stop or we lose them all!", "I can't see the tail!"])); }
      }
    } else dropT = Math.max(dropT, 0.25);
    // a thirsty man sees water
    mirT -= dt;
    if (f.dry > 2 && moving && mirT <= 0 && W.air) {
      const m = W.air.mirage();
      if (m) {
        mirT = 25;
        const s = pickNext(), p = s && at[s.id];
        if (p) {
          C.away[s.id] = 1;
          const a = X.man({ key: "a" + s.id, s: s, x: p.x, z: p.z, yaw: p.yaw, group: "fallen" });
          a.why = "thirst"; a.hours = 0; a.st = "ran";
          X.say(a, "Water! Look, water!", { important: true });
          const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
          X.go(a, p.x + dx / d * 120, p.z + dz / d * 120, { pace: 7, then: "sitBound", done: function () { a.st = "down"; X.say(a, "There was a lake. I saw it."); } });
        }
      }
    }
    const fr = W.air && W.air.front();
    if (fr && frontSaid !== S.day && fr.hours < 1.7) {
      frontSaid = S.day;
      const w = cap(M.bearing(fr.x, fr.z)) + ". Look at that.";
      M.voice(w); after(2.8, function () { M.voice("Get down off the beasts and sit it out, or ride into it."); });
    }
  }

  /* one short plate while it matters, gone when it does not */
  let chipWas = "";
  function chip() {
    const h = ctx.hud || document.getElementById("hud");
    if (!h) return;
    const f = F(), txt = !S.army.length || W.phase() !== "campaign" ? "" : f.water != null && f.water <= 0 ? "NO WATER" : M.hoursLeft() < 3 && !waterNear() ? "WATER LOW" : "";
    let c = h.querySelector(".wl-water");
    if (!txt) { if (c) c.remove(); chipWas = ""; return; }
    if (!c) { c = document.createElement("span"); c.className = "chip wl-water"; h.appendChild(c); }
    if (chipWas !== txt || c.textContent !== txt) { c.textContent = txt; c.style.color = txt === "NO WATER" ? "#ff8f86" : "#ffd166"; chipWas = txt; }
  }

  function frame(dt) {
    if (W.phase() !== "campaign" || !S.you.placed) return;
    const rate = W.clock ? W.clock.scale() : 1, g = Math.min(1.5, dt * rate);
    const sp = C.speed();
    if (sp < 0.35) { stoppedT += g; goingT = 0; } else { goingT += g; stoppedT = 0; }
    for (let i = beats.length - 1; i >= 0; i--) { const b = beats[i]; b.t -= g; if (b.t <= 0) { beats.splice(i, 1); b.f(); } }
    const dh = stepHour(g);
    setPace();
    const busy = ctx.verbsOpen && ctx.verbsOpen(), inCamp = W.camp && W.camp.on && W.camp.on();
    if (!inCamp) { stepWater(g); stepScouts(g); look(g); stepDrop(g, dh); stepSong(dt); }
    stepFallen(g, dh); sweep(dt);
    if (sp > 3 && !busy) youDust(dt);
    chip();
  }
  /* NOBODY IS EVER LOST TO THE BOOKKEEPING: a man marked away with no body out
     there doing something goes back in the file. */
  let sweepT = 0;
  function sweep(dt) {
    if ((sweepT -= dt) > 0) return; sweepT = 2;
    const out = {};
    for (let i = 0; i < X.people.length; i++) out[X.people[i].key] = 1;
    for (const k in C.away) if (!out["a" + k]) { delete C.away[k]; delete C.slotOf[k]; }
  }
  let dT = 0;
  function youDust(dt) { dT -= dt; if (dT <= 0 && W.sand && W.sand.puff) { dT = 0.12; const p = at[(S.army[(Math.random() * Math.min(60, S.army.length)) | 0] || {}).id]; if (p) W.sand.puff(p.x, gy(p.x, p.z) + 0.1, p.z, { amt: 0.5 }); } }

  function reset() {
    beats.length = 0; scouts.length = 0; fetch = null; helper = null; singing = 0; goingT = stoppedT = 0; hourWas = null; dropT = 0; frontSaid = -1; bag.length = 0; rows = 0;
    for (const k in at) delete at[k];
    for (const k in rest) delete rest[k];
    for (const k in told) delete told[k];
    for (const k in lying) delete lying[k];
    for (const k in mouths) delete mouths[k];
    for (const k in C.away) delete C.away[k];
  }
  /* A BATTLE TAKES EVERYONE: whoever was out on an errand is with you when the
     lines form, and back in the file afterwards. The fallen stay where they are. */
  function gather() {
    const f = F(), L = X.of("fallen");
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.st === "down" && S.army.indexOf(a.s) >= 0) { W.removeSoldier(a.s.id, false); f.lost.push({ s: a.s, x: Math.round(a.x), z: Math.round(a.z), h: clockNow(), why: a.why }); } }
    X.drop("fallen"); X.drop("scout"); X.drop("fetch"); X.drop("dead");
    reset();
  }

  M.audit = function () {
    const f = F();
    return { water: Math.round(M.water()), cap: M.cap(), hours: Math.round(M.hoursLeft() * 10) / 10, dry: Math.round(f.dry * 10) / 10, camels: f.camels, lost: f.lost.length, scouts: scouts.map(function (s) { return s.st; }), fallen: X.of("fallen").length, singing: singing > 0, pace: Math.round(C.pace * 100) / 100, away: Object.keys(C.away).length };
  };

  W.module("march", Object.assign(M, {
    needs: ["campaign", "cast"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast;
      C.onColumnMan = onColumnMan;
      C.extras.push(drawBaggage);
      ctx.micro.onFrame(frame, { order: 6, id: "warlord-march" });
      W.on("newgame", function () { reset(); });
      W.on("loaded", function () { X.wipe(); reset(); });
      W.on("phase:leave:campaign", function () { gather(); if (ropes) ropes.visible = false; });
    },
  }));
})();
