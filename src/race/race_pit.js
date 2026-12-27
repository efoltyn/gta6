/* ============================================================
   race/race_pit.js — THE CREWS: eight people to a car, over the wall.

   race_officials.js runs a stop as jobs on one clock (stop.t). This is the
   people who do them. Every man is really somewhere and really going
   somewhere: he waits behind the pit wall, gets up on his toes when his car
   is on pit road, goes over the wall as it swings in, does his job when the
   thing he needs is there, runs round the car (never through it) to do the
   other side, gets out of its way, and carries what is lying about back
   over the wall when it has gone. If the car leaves early they are wherever
   they were, and take it from there.

     jack     slides the jack under the sill, two strokes, holds it, drops it
     fc rc    front and rear changer: the air gun, the old wheel off
     fr rr    front and rear carrier: hangs the new one, rolls the old one to
              the wall, takes the next one off the top of the wall
     fuel     a can on the shoulder, spout in the quarter panel; a second one
     hand     the tear-off, then the body: tape, a good pull, or off with it
     sign     the board on its pole over the stall: stop here, now go

   Everything is worked out in the STALL'S FRAME: the car's own axes at the
   mark, x to its left (the lane), z ahead, the wall at x = -4.3. All ten
   stalls run the same code; the crew of the stall you are looking at from
   close by are whole bodies (race_people.js), the rest the GPU crowd with
   clips made from the same poses. Wheels, guns, jacks and cans are pooled:
   seven draws for the whole of pit road.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const R = CBZ.race = CBZ.race || {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const span = (t, r) => clamp((t - r[0]) / Math.max(0.001, r[1] - r[0]), 0, 1);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const HALF = Math.PI / 2;

  const WALL_IN = -5.05, WALL_OUT = -3.52, WALL_MID = -4.3, WALL_H = 1.05, HOP = 0.72, FOOT = 0.035;
  const HUBX = 0.94, HUBZ = 1.397, HUBY = 0.35;
  const ROLES = ["jack", "fc", "rc", "fr", "rr", "fuel", "hand", "sign"];
  const HOMEZ = { jack: 0.3, fc: 2.25, fr: 3.2, rc: -0.8, rr: -1.8, fuel: -3.1, hand: 1.25, sign: 4.3 };
  const PORT = { x: -0.93, y: 0.93, z: -2.02 };                       // where the fuel goes in

  R.pit = { build };

  /* o: { THREE, core, officials, entries, liveries, scene, sound(name, x, y, z, gain), fx } */
  function build(o) {
    const THREE = o.THREE, core = o.core, PIT = core.PIT, O = o.officials, PPL = R.people, prop = PPL.prop;
    const sound = o.sound || function () {}, NS = o.entries.length, NP = ROLES.length;
    const group = new THREE.Group(); group.name = "pit crews"; o.scene.add(group);

    // ---- the things, pooled --------------------------------------------------------------------
    const wheels = PPL.pool(prop.wheel(), NS * 8, null, group), guns = PPL.pool(prop.gun(), NS * 2, null, group), jacks = PPL.pool(prop.jack(), NS, null, group),
      bars = PPL.pool(prop.jackBar(), NS, null, group), cans = PPL.pool(prop.can(), NS * 2, null, group), poles = PPL.pool(prop.pole(), NS, null, group);
    const filmGeo = new THREE.PlaneGeometry(1, 1, 1, 1), filmMat = new THREE.MeshBasicMaterial({ color: 0xbfd4e6, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });
    const films = PPL.pool(filmGeo, NS, filmMat, group);
    const POOLS = [wheels, guns, jacks, bars, cans, poles, films];

    // ---- a stall ------------------------------------------------------------------------------------
    const F = {};
    const stalls = o.entries.map((e, i) => {
      const s = O.markS(e); core.frame(s, F); const L = o.liveries[e.i], u = PIT.boxU;
      const S = {
        e, i, s, x: F.x + F.nx * u, z: F.z + F.nz * u, tx: F.tx, tz: F.tz, nx: F.nx, nz: F.nz, yaw: F.yaw, y: Math.max(0, core.surfaceY(s, u)) + FOOT,
        live: false, idleT: 9, T: -99, E: -1, stop: null, cx: 0, cz: 0, cyaw: 0, lift: 0, liftV: 0, liftSide: -1, rigs: null, promoted: false, near: 1e9, wave: 0,
        men: [], wheels: [], guns: [Tool(), Tool()], jack: Tool(), bar: { a: 1.2 }, cans: [Tool(), Tool()], pole: { a: 1.35, v: 0 }, film: { k: 0, x: 0, y: 0, z: 0, on: false }, board: null,
        hub: [0, 1, 2, 3].map(() => ({ x: 0, z: 0 })), dummy: { k: e.pit ? e.pit.crew : 1, slow: [0, 0, 0, 0], lag0: 0, none: false, two: false, fuelNeed: 0.6, fuelT: 0, tear: true, dummy: true },
      };
      ROLES.forEach((role, k) => S.men.push({ role, k, S, x: WALL_IN, z: HOMEZ[role], y: 0, yaw: HALF, v: 0, over: false, hop: -1, hx0: 0, hx1: 0, kneel: 0, squat: 0, lean: 0, twist: 0, tuck: 0, nod: 0, turn: 0,
        act: "idle", tx: WALL_IN, tz: HOMEZ[role], by: null, face: HALF, max: 6.4, out: false, ph: (i * 7 + k * 3) % 10 / 10, has: null, seed: ((i * 31 + k * 17) % 23) / 23, lvx: 0, lvz: 0 }));
      for (let w = 0; w < 8; w++) S.wheels.push({ w: w & 3, old: w > 3, st: "gone", x: 0, y: 0, z: 0, ox: -1, oy: 0, oz: 0, roll: 0, by: null });
      stack(S);
      // the board: his number, big
      const b = PPL.sign(0.62, 0.62, 96, 96, (g, w, h) => {
        g.fillStyle = L.base; g.fillRect(0, 0, w, h); g.lineWidth = 7; g.strokeStyle = L.accent; g.strokeRect(4, 4, w - 8, h - 8);
        g.font = "900 58px 'Arial Black', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 8; g.strokeStyle = "#000"; g.strokeText(String(e.number), w / 2, h / 2 + 3); g.fillStyle = "#fff"; g.fillText(String(e.number), w / 2, h / 2 + 3);
      });
      b.name = "pitBoard"; group.add(b); S.board = b;
      return S;
    });
    function Tool() { return { x: 0, y: 0, z: 0, fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0, set: false }; }
    // a fresh set: the first pair stood on the wall in the carriers' hands, the second flat on top of it
    function stack(S) {
      for (const w of S.wheels) { w.by = null; w.roll = 0; w.st = w.old ? "gone" : "wall"; if (!w.old) { const f = w.w < 2 ? 1 : -1, first = w.w === 1 || w.w === 3; w.z = first ? HOMEZ[f > 0 ? "fr" : "rr"] : f * 1.95; w.x = WALL_MID; w.y = first ? WALL_H + HUBY : WALL_H + 0.15; w.ox = first ? -1 : 0; w.oy = first ? 0 : 1; w.oz = 0; } }
      for (const m of S.men) m.has = m.role === "fr" ? S.wheels[1] : m.role === "rr" ? S.wheels[3] : null;
    }

    // stall frame -> world
    const wx = (S, x, z) => S.x + S.tx * z - S.nx * x, wz = (S, x, z) => S.z + S.tz * z - S.nz * x;
    const dwx = (S, x, z) => S.tx * z - S.nx * x, dwz = (S, x, z) => S.tz * z - S.nz * x;

    // ---- getting there ----------------------------------------------------------------------------------
    /* toward (m.tx, m.tz) on the pit side (m.out) or behind the wall. Over the
       wall when it is on the other side, round the nose or the tail when the
       car is between. */
    function via(S, m, out) {
      const x0 = m.x, z0 = m.z, x1 = m.tx, z1 = m.tz;
      if (!S.here || x0 * x1 > 0 && Math.abs(x0) > 1.2 && Math.abs(x1) > 1.2 || Math.abs(x0 - x1) < 0.3) { out.x = x1; out.z = z1; out.d = Math.hypot(x1 - x0, z1 - z0); return out; }
      const f = z1 >= 0 ? 1 : -1, zc = S.cz + f * 3.15;                                 // round the end he is wanted at
      const s0 = x0 < 0 ? -1 : 1, s1 = x1 < 0 ? -1 : 1, near0 = Math.abs(z0) > 2.95 && z0 * f > 0;
      if (s0 === s1 && Math.abs(x0) > 1.2) { out.x = x1; out.z = z1; out.d = Math.hypot(x1 - x0, z1 - z0); return out; }
      const a = near0 ? { x: s1 * 1.35, z: zc } : { x: s0 * 1.75, z: zc };
      out.x = a.x; out.z = a.z; out.d = Math.hypot(a.x - x0, a.z - z0) + (near0 ? 0 : 3) + Math.hypot(x1 - s1 * 1.4, z1 - zc);
      if (near0 && Math.abs(x0 - s1 * 1.35) < 0.35) { out.x = x1; out.z = z1; out.d = Math.hypot(x1 - x0, z1 - z0); }
      return out;
    }
    const _v = { x: 0, z: 0, d: 0 };
    function move(S, m, dt) {
      const px = m.x, pz = m.z;
      if (m.hop >= 0) {                                                               // a hand on the wall, up on it, off it
        m.hop += dt / HOP; const h = Math.min(1, m.hop), up = h < 0.44 ? smooth(h / 0.44) : 1 - Math.pow(clamp((h - 0.56) / 0.44, 0, 1), 1.7);
        m.x = lerp(m.hx0, m.hx1, h < 0.44 ? 0.52 * smooth(h / 0.44) : 0.52 + 0.48 * clamp((h - 0.5) / 0.5, 0, 1)); m.z += m.hv * dt; m.y = WALL_H * up;
        m.tuck = h < 0.12 ? 0 : h < 0.4 ? 1 : h < 0.72 ? 0.55 : 0.15; m.squat = h > 0.92 ? 0.55 : h > 0.4 && h < 0.6 ? 0.5 : 0; m.lean = h < 0.5 ? 0.55 : 0.3; m.face = m.hx1 > m.hx0 ? HALF : -HALF;
        if (h >= 1) { m.hop = -1; m.over = m.hx1 > WALL_MID; m.y = 0; m.land = 0.22; m.v = 1.8; if (S.near < 60) sound("land", wx(S, m.x, m.z), S.y, wz(S, m.x, m.z), 0.5); }
      } else {
        m.y = 0; if (m.land > 0) m.land -= dt;
        let tx, tz, d;
        if (m.over !== m.out) { tx = m.over ? WALL_OUT : WALL_IN; tz = clamp(m.tz, -4.8, 4.8); if (m.over && S.here) { const z0 = m.tz; const x0 = m.tx; m.tx = tx; m.tz = tz; via(S, m, _v); m.tx = x0; m.tz = z0; tx = _v.x; tz = _v.z; } d = Math.hypot(tx - m.x, tz - m.z) + 2; }
        else { via(S, m, _v); tx = _v.x; tz = _v.z; d = _v.d; }
        const dx = tx - m.x, dz = tz - m.z, l = Math.hypot(dx, dz);
        const at = m.over !== m.out && Math.abs(m.x - (m.over ? WALL_OUT : WALL_IN)) < 0.12 && l < 1.1;
        if (at) { m.hop = 0; m.hx0 = m.x; m.hx1 = m.over ? WALL_IN : WALL_OUT; m.hv = clamp(dz / HOP, -1.6, 1.6); }
        else {
          const hurry = m.by != null ? d / Math.max(0.14, m.by) : m.walk || 2.4;
          let v = clamp(hurry, m.by != null ? 1.6 : 0.9, m.max); v = Math.min(v, Math.sqrt(2 * 15 * Math.max(0, d)));
          m.v += clamp(v - m.v, -26 * dt, 17 * dt); const st = Math.min(l, m.v * dt); if (l > 1e-4) { m.x += dx / l * st; m.z += dz / l * st; }
          if (l < 0.02) m.v = 0;
          const go = m.v > 0.7 && l > 0.32; const want = go ? Math.atan2(dx, dz) : m.face, dy = wrap(want - m.yaw); m.yaw += clamp(dy, -13 * dt, 13 * dt);
          if (go) { m.squat = m.land > 0 ? 0.5 : 0; m.kneel = 0; m.lean = 0.1 + 0.05 * m.v; m.twist = 0; }
          m.there = l < 0.22;
        }
      }
      m.lvx = (m.x - px) / dt; m.lvz = (m.z - pz) / dt;
    }

    // ---- who does what, when ------------------------------------------------------------------------------
    const J = (S, n, w) => O.jobAt(S.stop, n, w);
    /* go(m, x, z, face, act, by): be there, looking that way, doing that.
       A pose (kneel, squat, lean) counts only once he is there. */
    function go(m, x, z, face, act, by, p) {
      m.tx = x; m.tz = z; m.face = face; m.act = act; m.by = by; m.out = true;
      const at = Math.hypot(m.x - x, m.z - z) < 0.5 && m.hop < 0;
      m.kneel = at && p && p.kneel || 0; m.squat = at && p && p.squat || (m.land > 0 ? 0.5 : 0); m.lean = at && p && p.lean || 0.08; m.twist = at && p && p.twist || 0; m.nod = p && p.nod || 0; m.turn = 0; m.tuck = 0;
    }
    function home(m, act, face) { m.tx = WALL_IN; m.tz = HOMEZ[m.role]; m.face = face == null ? HALF : face; m.act = act || "idle"; m.by = null; m.walk = 2.6; m.out = false; if (m.hop < 0) { m.kneel = 0; m.squat = 0; m.lean = 0; m.twist = 0; m.tuck = 0; m.nod = 0; m.turn = 0; } }

    function direct(S, m, dt) {
      const T = S.T, st = S.stop, E = S.E, r = m.role;
      if (!S.live) { home(m, "idle"); if (r === "hand" || r === "sign") m.turn = 0.4 * Math.sin(S.idleT * 0.3 + m.seed * 9); return; }
      if (E >= 0) return after(S, m, E, dt);
      // on pit road, not here yet: on their toes behind the wall, watching it come
      if (T < -1.3 || r === "sign") {
        home(m, r === "sign" ? "sign" : "ready", HALF); if (m.hop >= 0) return;
        const z = -S.dist; m.turn = clamp(wrap(Math.atan2(4, z - m.z) - m.yaw), -1.1, 1.1) * (T < 0 ? 1 : 0.2);
        if (r === "fr" || r === "rr") { m.act = "hold"; m.lean = 0.12; } else if (r !== "sign" && T > -6) { m.squat = 0.42; m.lean = 0.6; m.nod = -0.05; }
        return;
      }
      if (st.none && r !== "fuel" && r !== "hand") { home(m, "ready"); m.squat = 0.3; m.lean = 0.45; m.turn = -0.2; if (r === "fr" || r === "rr") { m.act = "hold"; m.squat = 0; m.lean = 0.12; } return; }
      if (r === "fc" || r === "rc") changer(S, m, T, r === "fc" ? 1 : -1);
      else if (r === "fr" || r === "rr") carrier(S, m, T, r === "fr" ? 1 : -1);
      else if (r === "jack") jackman(S, m, T);
      else if (r === "fuel") fueler(S, m, T);
      else helper(S, m, T, dt);
    }

    function changer(S, m, T, f) {
      const w1 = f > 0 ? 1 : 3, w2 = f > 0 ? 0 : 2, G1 = J(S, "tight", w1), side = T < G1[1] + 0.05 ? 0 : 1;
      if (side && S.stop.two) { go(m, WALL_OUT, S.hub[w1].z, HALF, "clear", 0.6); return; }
      const w = side ? w2 : w1, sx = side ? 1 : -1, h = S.hub[w], face = sx < 0 ? HALF : -HALF;
      const L = J(S, "loosen", w), OF = J(S, "off", w), ON = J(S, "on", w), G = J(S, "tight", w);
      if (T >= G[1] + (side ? 0.02 : 9)) {                                               // his hand up: done. Out of its way
        go(m, h.x + sx * 1.05, h.z - f * 0.5, face + f * sx * 0.5, "done", 0.4); return;
      }
      if (T < L[0] - 0.02) { go(m, h.x + sx * 0.66, h.z - f * 0.16, face, "gun", Math.max(0.1, L[0] - 0.14 - T), { kneel: 1, lean: 0.5, nod: 0.1 }); m.w = w; m.k = clamp(1 - (L[0] - T) / 0.25, 0, 1); return; }
      m.w = w;
      if (T < L[1]) { go(m, h.x + sx * 0.66, h.z - f * 0.16, face, "gun", 0.1, { kneel: 1, lean: 0.52, nod: 0.12 }); m.k = 1; m.spin = 1; return; }
      if (T < OF[1]) {                                                                 // both hands on it, straight out, round and down
        const k = span(T, OF); go(m, h.x + sx * (0.72 + 0.2 * smooth(k * 2)), h.z - f * (0.05 + 0.42 * smooth(k * 1.6 - 0.5)), face + f * sx * 0.6 * smooth(k * 2 - 0.9), "pull", 0.1, { squat: 0.8 - 0.25 * Math.sin(k * 3.1), lean: 0.55 }); m.k = k; return;
      }
      if (T < ON[1]) { go(m, h.x + sx * 0.7, h.z - f * 0.42, face + f * sx * 0.45, "gunup", 0.1, { kneel: 1, lean: 0.35, nod: 0.05 }); m.k = 0; return; }
      const bad = S.stop.slow[w] > 0 && T > G[0] + 0.45 && T < G[1] - 0.45;             // it did not bite: he takes it off, looks, sets it again
      go(m, h.x + sx * 0.66, h.z - f * 0.24, face + f * sx * 0.12, "gun", 0.1, { kneel: 1, lean: bad ? 0.36 : 0.54, nod: bad ? 0.35 : 0.12 }); m.k = bad ? 0.35 + 0.3 * Math.abs(Math.sin(T * 9)) : clamp((T - G[0]) / 0.09 + 0.2, 0, 1); m.spin = bad ? 0 : 2;
    }

    function carrier(S, m, T, f) {
      const w1 = f > 0 ? 1 : 3, w2 = f > 0 ? 0 : 2, ON1 = J(S, "on", w1), G1 = J(S, "tight", w1), ON2 = J(S, "on", w2), G2 = J(S, "tight", w2);
      const old1 = S.wheels[4 + w1], new2 = S.wheels[w2];
      const hang = (w, sx, ON, G) => {
        const h = S.hub[w], face = sx < 0 ? HALF : -HALF;
        if (T < ON[0]) go(m, h.x + sx * 1.42, h.z + f * 0.5, face - f * sx * 0.25, "carry", Math.max(0.12, ON[0] - 0.12 - T), { squat: 0.25, lean: 0.12 });
        else { const k = span(T, ON); go(m, h.x + sx * lerp(1.15, 0.8, smooth(k * 1.6)), h.z + f * lerp(0.4, 0.3, k), face - f * sx * 0.2, "hang", 0.12, { squat: 0.82, lean: 0.6 }); m.k = k; }
        m.w = w;
      };
      if (T < G1[0] + 0.12) { m.has = m.has || S.wheels[w1]; return hang(w1, -1, ON1, G1); }
      if (S.stop.two) { if (old1.st === "ground" || m.has === old1) return fetch(S, m, old1); go(m, WALL_OUT, f * 2.4, HALF, "clear", 0.8); return; }
      if (T < G2[0] + 0.12) {
        if (m.has === S.wheels[w1]) m.has = null;
        if (m.has !== new2) {
          // the old one comes with him to the wall: he has to go there anyway
          if (old1.st === "ground" && old1.by == null && m.x > -2.9 && !m.has) { go(m, old1.x - 0.28, old1.z + f * 0.32, Math.atan2(old1.x - m.x, old1.z - m.z), "stoop", 0.25, { squat: 0.75, lean: 0.7 }); if (m.there) { m.has = old1; old1.by = m; old1.st = "roll"; } return; }
          go(m, WALL_OUT + 0.02, f * 1.95, -HALF, m.has ? "roll" : "take", 0.5, { lean: 0.3 });
          if (m.x < WALL_OUT + 0.25) { if (m.has === old1) { old1.st = "lean"; old1.by = null; old1.x = -3.78; old1.z = f * 2.75; old1.roll = 0; } m.has = new2; new2.by = m; new2.st = "held"; }
          return;
        }
        return hang(w2, 1, ON2, G2);
      }
      if (m.has) m.has = null;
      const h = S.hub[w2]; go(m, h.x + 1.55, h.z + f * 0.15, -HALF, "done", 0.45);
    }

    function jackman(S, m, T) {
      const H = O.half(S.stop), J1 = J(S, "jack", 1), J2 = J(S, "jack", 0), FL = O.full(S.stop), side = T < H + 0.12 ? 0 : 1, sx = side ? 1 : -1, JJ = side ? J2 : J1;
      if (side && S.stop.two) { go(m, WALL_OUT, -0.2, HALF, "drag", 0.7); return; }
      m.sx = sx; const face = sx < 0 ? HALF : -HALF, x = S.cx + sx * 2.62;
      if (T < JJ[0]) { go(m, x, S.cz + 0.02, face, T < JJ[0] - 0.4 ? "drag" : "slide", Math.max(0.1, JJ[0] - 0.12 - T), { squat: 0.3, lean: 0.3 }); m.k = clamp(1 - (JJ[0] - T) / 0.35, 0, 1); return; }
      const end = side ? FL : H;
      if (T < JJ[1]) { const k = span(T, JJ); go(m, x, S.cz, face, "pump", 0.1, { squat: 0.12 + 0.36 * stroke(k), lean: 0.22 + 0.62 * stroke(k) }); m.k = stroke(k); return; }
      if (T < end) { go(m, x, S.cz, face, "press", 0.1, { squat: 0.42, lean: 0.62, nod: -0.25 }); m.k = 1; m.turn = 0.35 * Math.sin(T * 2.1); return; }
      go(m, side ? S.cx + 3.1 : x, S.cz - (side ? 0.6 : 0), face, "drop", 0.2, { squat: 0.1, lean: 0.1 }); m.k = 0;
    }
    const stroke = (k) => (k < 0.5 ? smooth(k / 0.38) * (1 - smooth((k - 0.38) / 0.14) * 0.62) : lerp(0.38, 1, smooth((k - 0.52) / 0.42)));     // down, half back up, down and stay

    function fueler(S, m, T) {
      const st = S.stop, need = st.fuelNeed > 0.01 && !(st.fuelT >= st.fuelNeed - 1e-4), fs = Math.sqrt(st.k), a0 = O.JOBS.fuelIn * fs;
      if (!need) { if (T > 0 && m.over) go(m, WALL_OUT + 0.15, -3.0, HALF, "canup", null); else home(m, "ready"); return; }
      const p = car(S, PORT.x, PORT.z);
      if (st.can === 2 && !st.pour) {                                                   // empty: back to the wall for the other one
        const t = T - (a0 + O.JOBS.can * fs), half = O.JOBS.swap * fs * 0.45;
        if (t < half && !m.second) { go(m, WALL_OUT + 0.05, -2.85, -HALF, "canback", half - t); if (m.x < WALL_OUT + 0.3) m.second = true; return; }
      }
      go(m, p.x - 0.6, p.z - 0.55, 0.82, "pour", T < a0 ? Math.max(0.1, a0 - 0.15 - T) : 0.4, { squat: 0.16, lean: 0.16, nod: 0.12 });
      m.k = st.pour ? 1 : T < a0 ? clamp(1 - (a0 - T) / 0.4, 0, 1) : 0.4;
    }

    /* THE BODY MAN. st.body is what he is at (race_officials.js bodyJob): he
       gets hold of the end of it and throws his weight back, again and again;
       a bumper that is to stay is shouldered up and taped on in strips; one
       that comes off is in his hands, and goes over the wall. */
    function helper(S, m, T, dt) {
      const st = S.stop, b = st.body, c = car(S, -1.36, 0.5);
      if (st.tear && T < 1.05) { go(m, c.x - 0.12, c.z, HALF - 0.1, "tear", T < 0.15 ? Math.max(0.1, 0.1 - T) : 0.1, { lean: T < 0.55 ? 0.42 : 0.05, twist: T < 0.55 ? 0.2 : -0.3 }); m.k = clamp((T - 0.12) / 0.75, 0, 1); return; }
      if (st.torn) { m.scrap = st.torn; st.torn = null; m.toss = 0; if (S.near < 90) sound("rip", wx(S, m.x, m.z), S.y + 0.5, wz(S, m.x, m.z), 1); }
      if (m.scrap) return toss(S, m, dt);
      if (!b) return go(m, WALL_OUT + 0.02, 1.1, HALF, "clear", 0.7);
      const fr = b.z === "front", sg = fr ? 1 : -1, by = Math.max(0.12, b.t0 - T), k = span(T, [b.t0, b.t1]), w = Math.sin((T - b.t0) * (b.how === "bar" ? 4.6 : 5.6)); m.how = b.how;
      if (b.how === "bar") {                                                            // down by the wheel, a bar in behind it, and lean on that
        const h = S.hub[b.i], sx = b.i & 1 ? -1 : 1; go(m, h.x + sx * 0.62, h.z + sg * 0.74, Math.atan2(-sx * 0.62, -sg * 0.74), "bend", by, { kneel: 1, lean: 0.42 + 0.22 * w }); m.k = w;
      } else {
        const side = b.z === "left" ? 1 : -1, p = fr || b.z === "rear" ? car(S, -0.45, sg * 3.02) : car(S, side * 1.45, 0.15), f = fr ? Math.PI : b.z === "rear" ? 0 : side > 0 ? -HALF : HALF;
        if (b.how === "tape") { const lift = smooth(k / 0.28), on = k > 0.3 ? (k - 0.3) / 0.7 * 4 : 0; go(m, p.x, p.z, f, "bend", by, { squat: lerp(0.8, 0.5, lift), lean: lerp(0.75, 0.55, lift), twist: k > 0.3 ? 0.2 * Math.sin(on * Math.PI) : 0 }); m.k = on % 1; m.on = lift; }
        else { go(m, p.x, p.z, f, "bend", by, { squat: 0.55, lean: 0.62 - 0.26 * w }); m.k = w; }
      }
    }
    // the bumper in both hands: to the wall, a swing, and over it
    function toss(S, m, dt) {
      const d = m.scrap; if (d.gone || !m.over && m.hop < 0) { d.held = false; m.scrap = null; return; }
      go(m, WALL_OUT + 0.12, clamp(m.z, -4.7, 4.7), -HALF, "lug", 0.5, { lean: 0.1 }); m.toss = m.there ? m.toss + dt / 0.55 : 0; const u = m.toss, back = smooth(u / 0.45) * (1 - smooth((u - 0.45) / 0.3)), out = smooth((u - 0.45) / 0.3);
      m.lean = 0.1 + 0.3 * back - 0.15 * out; m.squat = 0.35 * back;
      const x = mx(m, 0, 0.5 + 0.25 * out), z = mz(m, 0, 0.5 + 0.25 * out); m.sy = 0.95 - 0.3 * back + 0.65 * out;
      d.x = wx(S, x, z); d.z = wz(S, x, z); d.y = S.y + m.y + m.sy; d.yaw = S.yaw + m.yaw; d.tip = 0.25 - 0.9 * out; d.s = S.s;
      if (u >= 0.78) { d.held = false; d.vx = dwx(S, -2, 0); d.vz = dwz(S, -2, 0); d.vy = 4.8; d.wt = -4; d.still = 0; m.scrap = null; }
    }

    // the car has gone (E seconds ago): look after it, pick up what is lying about, back over the wall
    function after(S, m, E, dt) {
      const r = m.role; if (r === "sign") { home(m, "sign"); m.turn = clamp(E * 0.4, 0, 0.9); return; }
      if (m.scrap) return toss(S, m, dt);
      if (m.over && S.here && Math.abs(m.z - S.cz) < 4 && m.z > S.cz - 1 && m.x > S.cx - 1.6 && m.x < S.cx + 1.6) { go(m, m.x < S.cx - 0.2 ? -3.2 : 3.6, m.z - 0.8, m.face, "leap", 0.25); m.max = 7.5; return; }      // it left with him in front of it
      m.max = 6.4;
      if (m.over && E < 0.55 + m.seed * 0.5) { m.tx = m.x; m.tz = m.z; m.act = r === "jack" ? "drag" : r === "fuel" ? "canup" : m.has ? "carry" : "watch"; m.kneel = 0; m.squat = 0; m.lean = 0; m.tuck = 0; m.out = true; m.face = 0.5; m.turn = 0.3; return; }
      if (m.has && m.has.old) return fetch(S, m, m.has);
      if (!m.has && (r === "fr" || r === "rr" || r === "fc" || r === "rc")) {
        const f = r[0] === "f" ? 1 : -1, near = f > 0 ? 5 : 7, far = f > 0 ? 4 : 6, w = S.wheels[r[1] === "c" ? near : far];
        if ((w.st === "ground" || w.st === "lean") && w.by == null && m.over) {
          if (w.x > 0 && !clearLane(S)) { go(m, Math.min(m.x, 2.4), m.z, 0.4, "watch", null); return; }
          go(m, w.x + (w.x > m.x ? -0.35 : 0.35), w.z, Math.atan2(w.x - m.x, w.z - m.z), "stoop", null, { squat: 0.78, lean: 0.7 }); m.walk = 3.4; if (m.there) { m.has = w; w.by = m; w.st = "roll"; } return;
        }
      }
      if (m.over && m.x > 0.5 && !clearLane(S)) { go(m, Math.min(m.x, 2.2), m.z, 0.3, "watch", null); return; }
      home(m, m.over ? (r === "jack" ? "drag" : r === "fuel" ? "canup" : "walk") : "idle"); m.walk = 3.2;
    }
    /* the old wheel in hand: rolled to the wall, up on it, over, and put down behind it */
    function fetch(S, m, w) {
      m.walk = 2.8;
      if (!m.over && m.hop < 0) { home(m, "walk"); m.tz = HOMEZ[m.role]; if (m.there) { w.st = "gone"; w.by = null; m.has = null; } return; }
      home(m, m.x < WALL_OUT + 0.6 || m.hop >= 0 ? "carry" : "roll"); w.st = m.act === "carry" ? "held" : "roll";
    }
    // nobody coming down the lane at them
    function clearLane(S) { for (const e of o.entries) { if (e.gone || e === S.e) continue; const d = core.ds(e.car.s, S.s); if (d > 0 && d < 34 && e.car.u < PIT.boxU + 1.2 && e.car.u > PIT.u - 7 && Math.abs(e.car.speed) > 3) return false; } return true; }

    // a point on the car, in the stall's frame
    const _c = { x: 0, z: 0 };
    function car(S, x, z) { const c = Math.cos(S.cyaw), s = Math.sin(S.cyaw); _c.x = S.cx + c * x + s * z; _c.z = S.cz - s * x + c * z; return _c; }

    // ---- the things: where each one is this frame ----------------------------------------------------------
    function hold(t, x, y, z, fx, fy, fz, ux, uy, uz, dt, rate) {
      const k = t.set ? Math.min(1, (rate || 18) * dt) : 1; t.set = true;
      t.x += (x - t.x) * k; t.y += (y - t.y) * k; t.z += (z - t.z) * k; t.fx += (fx - t.fx) * k; t.fy += (fy - t.fy) * k; t.fz += (fz - t.fz) * k; t.ux += (ux - t.ux) * k; t.uy += (uy - t.uy) * k; t.uz += (uz - t.uz) * k;
    }
    // (x left, z ahead) in a man's own frame -> the stall's
    const mx = (m, x, z) => m.x + Math.cos(m.yaw) * x + Math.sin(m.yaw) * z, mz = (m, x, z) => m.z - Math.sin(m.yaw) * x + Math.cos(m.yaw) * z;
    function things(S, dt) {
      const M = S.men, by = (r) => M[ROLES.indexOf(r)];
      for (let g = 0; g < 2; g++) {                                                     // the guns
        const m = M[1 + g], t = S.guns[g], c = Math.cos(m.yaw), s = Math.sin(m.yaw);
        if (m.act === "gun" && m.k > 0.15) { const h = S.hub[m.w], sx = m.w & 1 ? -1 : 1, off = (1 - m.k) * 0.24, j = m.spin && m.k > 0.9 ? Math.sin(S.T * 210) * 0.004 : 0; hold(t, h.x + sx * (0.02 + off), HUBY + j + (1 - m.k) * 0.06, h.z + j, -sx, 0, 0, 0, 1, 0, dt, 30); }
        else if (m.act === "pull") hold(t, mx(m, -0.42, 0.1), 0.24, mz(m, -0.42, 0.1), s, 0.05, c, 0.9 * c, 0.4, -0.9 * s, dt, 14);     // it lies by his knee
        else if (m.act === "gun" || m.act === "gunup") hold(t, mx(m, -0.16, 0.72), 0.62 + m.y, mz(m, -0.16, 0.72), s, 0.25, c, 0, 1, 0, dt, 16);
        else if (m.act === "done") hold(t, mx(m, -0.24, 0.32), 1.95 + m.y, mz(m, -0.24, 0.32), s * 0.4, 0.9, c * 0.4, -s, 0.4, -c, dt, 12);
        else hold(t, mx(m, -0.3, 0.42), 0.86 + m.y, mz(m, -0.3, 0.42), s, -0.25, c, 0, 1, 0, dt, 18);
      }
      const jm = M[0], jk = S.jack, sx = jm.sx || -1, jc = Math.cos(jm.yaw), js = Math.sin(jm.yaw);         // the jack and its bar
      if (/slide|pump|press/.test(jm.act)) { const k = jm.act === "slide" ? jm.k : 1; hold(jk, S.cx + sx * lerp(1.7, 0.84, smooth(k)), 0, S.cz + 0.02, sx, 0, 0, 0, 1, 0, dt, 26); S.bar.a += ((jm.act === "slide" ? 1.15 : lerp(1.15, 0.46, jm.k)) - S.bar.a) * Math.min(1, 22 * dt); }
      else if (jm.act === "drop") { hold(jk, jk.x + sx * 0.0, 0, jk.z, sx, 0, 0, 0, 1, 0, dt, 26); S.bar.a += (1.1 - S.bar.a) * Math.min(1, 16 * dt); }
      else { hold(jk, mx(jm, -0.34, -0.42), 0.3 + jm.y, mz(jm, -0.34, -0.42), js * 0.95, 0.12, jc * 0.95, 0, 1, 0, dt, 18); S.bar.a += (0.22 - S.bar.a) * Math.min(1, 14 * dt); }
      const fm = M[5], fc = Math.cos(fm.yaw), fs = Math.sin(fm.yaw);                                        // the cans: one in his hands, the other on the wall
      const q = fm.second ? 1 : 0, cn = S.cans[q], sp = S.cans[1 - q];
      if (fm.act === "pour" && fm.k > 0.05) { const p = car(S, PORT.x, PORT.z), k = smooth(fm.k); hold(cn, p.x - 0.3 * (1 - k), PORT.y + 0.25 * (1 - k), p.z - 0.2 * (1 - k), 0.6, 0.35, 0.72, -0.42, 0.78, -0.46, dt, 20); }
      else hold(cn, mx(fm, -0.2, 0.42), 1.3 + fm.y, mz(fm, -0.2, 0.42), fs * 0.32, 0.95, fc * 0.32, -fs * 0.94, 0.33, -fc * 0.94, dt, 16);
      hold(sp, fm.second ? WALL_MID - 0.02 : WALL_MID, WALL_H + 0.82, -3.35, 0, 0, 1, 0, -1, 0, dt, fm.second ? 12 : 30);

      const sm = M[7], pl = S.pole;                                                                          // the board on its pole: a wave to find it, still when he is close, up when he can go
      const st = S.stop, near = S.live && S.E < 0, want = !near ? 1.35 : st && !st.dummy && st.done ? 1.15 : S.T < -1.4 ? 0.2 + 0.24 * Math.sin(S.wave * 9) : 0.03;
      pl.v += ((want - pl.a) * 60 - pl.v * 11) * Math.min(dt, 0.03); pl.a += pl.v * dt; sm.k = pl.a;

      for (const w of S.wheels) {
        const m = w.by || (w === S.wheels[1] && M[3].has === w ? M[3] : w === S.wheels[3] && M[4].has === w ? M[4] : null), r = w.w, front = r < 2 ? 1 : -1, side = r & 1 ? -1 : 1;
        if (w.old) {
          if (w.st === "pull") {                                                                             // off the studs, out, and down flat beside him
            const cm = M[front > 0 ? 1 : 2], k = cm.act === "pull" ? cm.k : 1, h = S.hub[r], a = smooth(k / 0.42), b = smooth((k - 0.38) / 0.62);
            w.x = h.x + side * (0.02 + 0.52 * a + 0.34 * b); w.z = h.z - front * 0.72 * b; w.y = HUBY + 0.05 * Math.sin(Math.PI * a) - (HUBY - 0.15) * b * b; w.ox = side * Math.cos(b * HALF); w.oy = Math.sin(b * HALF); w.oz = 0;
            if (k >= 1) { w.st = "ground"; w.y = 0.15; w.oy = 1; w.ox = 0; if (S.near < 70) sound("tire", wx(S, w.x, w.z), S.y, wz(S, w.x, w.z), 0.6); }
          } else if (w.st === "roll" && m) { const c = Math.cos(m.yaw), s = Math.sin(m.yaw); follow(w, mx(m, -0.36, 0.34), HUBY, mz(m, -0.36, 0.34), -c, 0, s, dt, 12); w.roll -= m.v * dt / HUBY; }
          else if (w.st === "held" && m) carried(w, m, dt);
          else if (w.st === "lean") follow(w, w.x, HUBY, w.z, 0.94, 0.3, 0, dt, 9);
        } else if (m && (m.act === "carry" || m.act === "hold" || m.act === "hang" || w.st === "held")) {
          if (m.act === "hang" && m.has === w) { const h = S.hub[r], k = smooth(m.k * 1.5 - 0.1), bx = h.x + side * lerp(0.42, 0, k); follow(w, bx, lerp(0.42, HUBY, k), lerp(mz(m, 0, 0.5), h.z, smooth(m.k * 2)), side, 0, 0, dt, 26); w.st = "held"; }
          else if (m.act === "hold" && !m.over && m.hop < 0) follow(w, WALL_MID - 0.12, WALL_H + HUBY, m.z, -1, 0, 0, dt, 12);
          else carried(w, m, dt);
        }
      }
    }
    function follow(w, x, y, z, ox, oy, oz, dt, rate) { const k = Math.min(1, rate * dt); w.x += (x - w.x) * k; w.y += (y - w.y) * k; w.z += (z - w.z) * k; w.ox += (ox - w.ox) * k; w.oy += (oy - w.oy) * k; w.oz += (oz - w.oz) * k; }
    function carried(w, m, dt) { follow(w, mx(m, 0, 0.42), 0.93 + m.y + (m.v > 1 ? 0.03 * Math.sin(m.ph * 12.57) : 0), mz(m, 0, 0.42), -Math.sin(m.yaw), 0.05, -Math.cos(m.yaw), dt, 20); }

    // ---- the car: its wheels off and on, up on the jack and down --------------------------------------------------
    function vehicle(S, dt) {
      const e = S.e, st = e.pit.stop, V = e.visual, H = V && V.wheels;
      if (st && !st.dummy && !st.none) {
        for (let i = 0; i < 4; i++) {
          const far = i === 0 || i === 2, OF = O.jobAt(st, "off", i), ON = O.jobAt(st, "on", i), skip = far && st.two;
          const off = !skip && st.t >= OF[0] + 0.04 && st.t < ON[0] + (ON[1] - ON[0]) * 0.72; if (H && H[i]) H[i].visible = !off;
          const old = S.wheels[4 + i], fr = S.wheels[i];
          if (off && old.st === "gone") { old.st = "pull"; old.x = S.hub[i].x; old.y = HUBY; old.z = S.hub[i].z; old.ox = i & 1 ? -1 : 1; old.oy = 0; }
          if (!skip && st.t >= ON[0] + (ON[1] - ON[0]) * 0.72 && fr.st !== "gone") { fr.st = "gone"; fr.by = null; for (const m of S.men) if (m.has === fr) m.hung = true; }
        }
      } else if (H) for (let i = 0; i < 4; i++) H[i].visible = true;
      const up = !!(st && st.up), J1 = st && O.jobAt(st, "jack", 1), J2 = st && O.jobAt(st, "jack", 0);
      let want = 0;
      if (st && !st.none) { const JJ = st.half ? J2 : J1; S.liftSide = st.half ? 1 : -1; want = up ? 1 : st.t > JJ[0] && st.t < JJ[1] ? stroke(span(st.t, JJ)) * 0.9 : 0; }
      if (want >= S.lift && want > 0) { S.lift = want; S.liftV = 0; }
      else if (S.lift > 0 || Math.abs(S.liftV) > 0.02) {                                                   // it falls off the jack, and sits down on its springs
        S.liftV -= (S.lift > 0 ? 62 : 0) * dt; if (S.lift < 0) S.liftV += (-S.lift * 1500 - S.liftV * 26) * dt; const l0 = S.lift; S.lift += S.liftV * dt;
        if (l0 > 0 && S.lift <= 0) { S.liftV *= 0.35; if (S.near < 90) sound("drop", wx(S, S.cx, S.cz), S.y, wz(S, S.cx, S.cz), 1); }
        if (Math.abs(S.lift) < 0.004 && Math.abs(S.liftV) < 0.05) { S.lift = 0; S.liftV = 0; }
      }
      if (S.lift !== 0 && V) { V.group.position.y += 0.075 * S.lift; V.group.rotation.z += S.liftSide * 0.088 * S.lift; V.group.updateMatrix(); }
    }

    // ---- one frame of pit road --------------------------------------------------------------------------------------
    const layer = CBZ.crowdGPU && CBZ.crowdGPU.layer({ name: "pit crews", cap: NS * NP + 8, parent: group, maxDraw: 220 });
    const LOOKS = [], GEAR = [], SKIN = [0xf1c9a5, 0xc68642, 0x8d5524, 0xe0a878, 0x6b4226, 0xeec09a];
    const hex = (c) => (typeof c === "string" ? parseInt(c.slice(1), 16) : c);
    if (layer) stalls.forEach((S) => {
      const L = o.liveries[S.e.i], base = hex(L.base), acc = hex(L.accent), G = CBZ.crowdGPU;
      S.men.forEach((m, k) => { const sk = SKIN[(S.i * 3 + k * 5) % SKIN.length]; m.look = G.look({ build: k === 6 && S.i % 3 === 1 ? "f" : "m", skin: sk, shirt: base, sleeve: base, pants: k === 7 ? 0x1d2026 : base, shoes: 0x16181c, hair: 0x2a1d16 }); m.gear = k < 6 ? G.gearCode({ helmet: acc }) : G.gearCode({ hatKind: 1, hat: acc }); });
    });
    const CLIP = { idle: "waitEasy", hold: "pitCarry", ready: "pitReady", gun: "pitGun", gunup: "pitGun", pull: "pitHang", hang: "pitHang", stoop: "pitHang", bend: "pitHang", lug: "pitCarry", carry: "pitCarry", roll: "pitCarry", take: "pitCarry", slide: "pitJack", pump: "pitJack", press: "pitJack", drop: "waitEasy", pour: "pitPour", canup: "pitPour", canback: "pitPour", tear: "pitHang", sign: "pitSign", done: "fist", watch: "waitHip", clear: "waitHip", drag: "waitEasy", walk: "waitEasy", leap: "run" };
    let drawT = 0, camS = null;

    function update(dt, camera) {
      if (!(dt > 0)) return;
      // a wheel that has come off is off, wherever the car is
      for (const e of o.entries) { const V = e.visual, i = e.pit ? e.pit.lost : -1; if (V && V.wheels && (i >= 0 || V.lostW >= 0)) { if (V.lostW >= 0 && V.lostW !== i) V.wheels[V.lostW].visible = true; V.lostW = i; if (i >= 0) V.wheels[i].visible = false; } }
      let moving = false, best = null, bd = 34 * 34;
      const cp = camera.position;
      for (const S of stalls) {
        const e = S.e, n = e.pit, c = e.car, dcx = cp.x - S.x, dcz = cp.z - S.z; S.near = Math.hypot(dcx, dcz);
        // where the car is in his stall's frame
        const dx = c.pos.x - S.x, dz = c.pos.z - S.z; S.cz = dx * S.tx + dz * S.tz; S.cx = -(dx * S.nx + dz * S.nz); S.cyaw = wrap(c.yaw - S.yaw); S.dist = -S.cz;
        const inPit = c.u < PIT.wallU && Math.abs(S.cz) < 190, coming = !e.gone && !e.out && inPit && (n.mode === "in" && n.want !== "through" && n.want !== "park" || e.player && !e.driver && n.lane && n.mode === "" && !n.served) && S.cz < 1.5 && S.cz > -128;
        S.here = !e.gone && Math.abs(S.cz) < 5 && Math.abs(S.cx) < 3.2; S.wave += dt;
        const stop = n.mode === "box" ? n.stop : null;
        if (stop) { if (S.stop !== stop) { S.stop = stop; S.E = -1; for (const m of S.men) m.hung = false; } S.live = true; S.T = stop.t; S.idleT = 0; }
        else if (S.stop && !S.stop.dummy) { S.E = 0; S.stop = null; }                                          // gone
        else if (S.E >= 0) { S.E += dt; if (S.E > 7 && S.men.every((m) => !m.over && m.hop < 0) || S.E > 26) { S.E = -1; S.live = false; S.idleT = 0; stack(S); for (const m of S.men) m.second = false; } }
        else if (coming) {
          const v = Math.max(3, c.speed), a = 3.4, d = Math.max(0, -S.cz), bd2 = v * v / (2 * a);
          S.live = true; S.stop = S.dummy; S.dummy.k = n.crew; S.dummy.none = n.want === "fuel"; S.T = -(d > bd2 ? (d - bd2) / v + v / a : Math.sqrt(2 * d / a)); S.idleT = 0;
        } else if (S.live) { S.idleT += dt; if (S.stop) { S.stop = null; S.E = 0; } }                             // he drove by, or changed his mind
        else S.idleT += dt;
        const seen = S.near < 260; if (!S.live && S.idleT > 3 && !S.promoted) { S.still = true; continue; }
        S.still = false; if (!seen && S.idleT > 3) continue;
        moving = true;
        for (let i = 0; i < 4; i++) { const p = car(S, i & 1 ? -HUBX : HUBX, i < 2 ? HUBZ : -HUBZ); S.hub[i].x = p.x; S.hub[i].z = p.z; }
        if (!S.stop && S.E < 0) S.stop = null;
        for (const m of S.men) { if (S.stop || S.E >= 0 || !S.live) direct(S, m, dt); move(S, m, dt); m.ph += m.v * dt * 0.42; if (m.hung && m.act !== "hang") { m.has = null; m.hung = false; } }
        things(S, dt); vehicle(S, dt); film(S, dt); noises(S, dt);
      }
      for (const S of stalls) if (S.rigs && S.near * S.near < bd) { bd = S.near * S.near; best = S; }
      for (const S of stalls) {
        const p = S === best && S.near < (S.promoted ? 34 : 29); if (p !== S.promoted) { S.promoted = p; if (p) for (let k = 0; k < NP; k++) { const m = S.men[k]; S.rigs[k].put(wx(S, m.x, m.z), S.y + m.y, wz(S, m.x, m.z), S.yaw + m.yaw); } else if (S.rigs) for (const M of S.rigs) { M.vis = false; M.g.visible = false; } }
        if (p) bodies(S, dt);
      }
      drawT -= dt; const moved = !camS || Math.hypot(cp.x - camS.x, cp.z - camS.z) > 6;
      if (moving || moved || drawT <= 0) { drawT = 0.5; camS = camS || { x: 0, z: 0 }; camS.x = cp.x; camS.z = cp.z; draw(camera); }
    }

    // the crowd's bodies for everybody who is not a whole one, and every prop in its place
    const clipCache = {};
    function clipOf(id) { return clipCache[id] || (clipCache[id] = CBZ.crowdGPU.clip(id) || CBZ.crowdGPU.clip("idle")); }
    function draw(camera) {
      if (layer) layer.begin();
      const now = CBZ.crowdGPU ? CBZ.crowdGPU.now() : 0;
      for (const S of stalls) {
        const i = S.i;
        if (layer && !S.promoted) for (const m of S.men) {
          const v = Math.hypot(m.lvx, m.lvz), gait = v > 0.5 && m.hop < 0; let id = gait ? (v > 2.4 ? "run" : "walk") : CLIP[m.act] || "waitEasy";
          if (!gait && m.act === "idle") id = ["waitEasy", "waitFolded", "waitHip", "idle"][(m.k + S.i) & 3];
          const C = clipOf(id), rate = gait ? v * C.radPerM / 6.2832 : 1 / Math.max(0.2, C.period), ph = gait ? m.ph - rate * now : m.seed;
          layer.add(wx(S, m.x, m.z), S.y + m.y, wz(S, m.x, m.z), S.yaw + m.yaw, m.look, C.index, ph, rate, 1, gait ? dwx(S, m.lvx, m.lvz) : 0, gait ? dwz(S, m.lvx, m.lvz) : 0, m.gear);
        }
        const put = (P, k, t) => P.set(k, wx(S, t.x, t.z), S.y + t.y, wz(S, t.x, t.z), dwx(S, t.fx, t.fz), t.fy, dwz(S, t.fx, t.fz), dwx(S, t.ux, t.uz), t.uy, dwz(S, t.ux, t.uz));
        for (let g = 0; g < 2; g++) if (S.guns[g].set) put(guns, i * 2 + g, S.guns[g]);
        for (let g = 0; g < 2; g++) if (S.cans[g].set) put(cans, i * 2 + g, S.cans[g]);
        if (S.jack.set) {
          put(jacks, i, S.jack); const t = S.jack, ca = Math.cos(S.bar.a), sa = Math.sin(S.bar.a), bx = t.x + t.fx * 0.58, bz = t.z + t.fz * 0.58;
          S.barEnd = S.barEnd || { x: 0, y: 0, z: 0 }; S.barEnd.x = bx + t.fx * ca * 1.08; S.barEnd.y = t.y + 0.12 + sa * 1.08; S.barEnd.z = bz + t.fz * ca * 1.08;
          bars.set(i, wx(S, bx, bz), S.y + t.y + 0.12, wz(S, bx, bz), dwx(S, t.fx * ca, t.fz * ca), sa, dwz(S, t.fx * ca, t.fz * ca), 0, 1, 0);
        }
        const sm = S.men[7], a = S.pole.a, ca = Math.cos(a), sa = Math.sin(a), hx = sm.x + 0.3, hy = 1.16, hz = sm.z - 0.05, th = -0.16;
        const px = ca * Math.cos(th), pz = ca * Math.sin(th); S.poleAt = S.poleAt || {}; S.poleAt.x = hx; S.poleAt.y = hy; S.poleAt.z = hz; S.poleAt.dx = px; S.poleAt.dy = sa; S.poleAt.dz = pz;
        poles.set(i, wx(S, hx, hz), S.y + hy, wz(S, hx, hz), dwx(S, px, pz), sa, dwz(S, px, pz), 0, 1, 0);
        const b = S.board, ex = hx + px * 3.72, ey = hy + sa * 3.72, ez = hz + pz * 3.72; b.visible = S.near < 140; b.position.set(wx(S, ex, ez), S.y + ey - 0.36 * ca, wz(S, ex, ez)); b.rotation.set(0, S.yaw + Math.PI, Math.sin(S.wave * 3) * 0.04);
        for (let k = 0; k < 8; k++) {
          const w = S.wheels[k]; if (w.st === "gone") { wheels.hide(i * 8 + k); continue; }
          // the wheel's own +x is its outer face; the pool wants +z and +y: turn it round its axle by roll
          const ox = dwx(S, w.ox, w.oz), oz = dwz(S, w.ox, w.oz), oy = w.oy, l = Math.hypot(ox, oy, oz) || 1, X = ox / l, Y = oy / l, Z = oz / l;
          let ax = Z, ay = 0, az = -X; const al = Math.hypot(ax, az); if (al < 0.05) { ax = 1; az = 0; } else { ax /= al; az /= al; }                                // level, across the axle
          const bx = Y * az - Z * ay, by = Z * ax - X * az, bz = X * ay - Y * ax, c = Math.cos(w.roll), s = Math.sin(w.roll);                                   // axle x across: the third one
          const fx = ax * c + bx * s, fy = ay * c + by * s, fz = az * c + bz * s; wheels.set(i * 8 + k, wx(S, w.x, w.z), S.y + w.y, wz(S, w.x, w.z), fx, fy, fz, fy * Z - fz * Y, fz * X - fx * Z, fx * Y - fy * X);
        }
      }
      if (layer) layer.commit(camera);
      for (const P of POOLS) P.flush();
    }

    // the tear-off: a sheet of film off the glass, crumpled in his fist, let go
    function film(S, dt) {
      const m = S.men[6], f = S.film;
      if (m.act === "tear" && m.k > 0.2 && m.hop < 0) {
        const k = clamp((m.k - 0.2) / 0.8, 0, 1), g = car(S, 0, 0.62), a = smooth(k), w = lerp(1.05, 0.2, smooth(k * 1.4 - 0.4)); f.on = true; f.free = 0;
        const hx = mx(m, -0.3, 0.42), hz = mz(m, -0.3, 0.42); f.x = lerp(g.x, hx, a); f.y = lerp(1.03, 1.42, a); f.z = lerp(g.z, hz, a); f.w = w;
        films.set(S.i, wx(S, f.x, f.z), S.y + f.y, wz(S, f.x, f.z), S.tx * 0.55 * w, 0.8 * w, S.tz * 0.55 * w, 0, 1, 0); scaleFilm(S.i, w);
      } else if (f.on) {
        f.free += dt; f.y = Math.max(0.03, f.y - dt * 0.9); f.x -= dt * 0.7; f.z -= dt * 0.35 * Math.sin(f.free * 5);
        films.set(S.i, wx(S, f.x, f.z), S.y + f.y, wz(S, f.x, f.z), Math.sin(f.free * 7), 0.6, Math.cos(f.free * 7), 0, 1, 0); scaleFilm(S.i, 0.2); if (f.free > 5) { f.on = false; films.hide(S.i); }
      }
    }
    function scaleFilm(i, w) { const E = films.mesh.instanceMatrix.array, o0 = i * 16; for (let k = 0; k < 3; k++) { E[o0 + k] *= w; E[o0 + 4 + k] *= w * 0.55; } }

    // guns, the jack, a wheel on the studs: said by the thing, when it happens
    function noises(S, dt) {
      if (S.near > 80) return; const st = S.stop; if (!st || st.dummy) return;
      for (let g = 0; g < 2; g++) { const m = S.men[1 + g], on = m.act === "gun" && m.k > 0.9 && m.spin; if (on && !m.was) { const h = S.hub[m.w]; sound(m.spin === 2 ? "gunOn" : "gunOff", wx(S, h.x, h.z), S.y + HUBY, wz(S, h.x, h.z), 1); } m.was = on; }
      const j = S.men[0], p = j.act === "pump" && j.k > 0.25; if (p && !j.was) sound("jack", wx(S, j.x, j.z), S.y + 0.4, wz(S, j.x, j.z), 0.9); j.was = p;
      for (const k of [3, 4]) { const m = S.men[k], on = m.act === "hang" && m.k > 0.6; if (on && !m.was) sound("tire", wx(S, m.x, m.z), S.y + 0.4, wz(S, m.x, m.z), 0.7); m.was = on; }
      const h = S.men[6], n = h.act === "bend" && h.v < 1 ? h.how === "tape" ? h.on >= 1 && h.k < 0.5 : h.k > 0.6 : false; if (n && !h.was) sound(h.how === "tape" ? "tape" : "jack", wx(S, h.x, h.z), S.y + 0.5, wz(S, h.x, h.z), h.how === "bar" ? 0.7 : 0.4); h.was = n;
      const f = S.men[5], q = !!st.pour; if (q && !f.was) sound("fuel", wx(S, f.x, f.z), S.y + 1, wz(S, f.x, f.z), 0.7); f.was = q;
    }

    // ---- the ones in front of you ---------------------------------------------------------------------------------------
    /* whole people for one stall's crew, made one at a time so no frame carries them all */
    function cast(e) {
      const S = stalls.find((s) => s.e === e); if (!S || S.rigs || S.casting) return; S.casting = [];
      const L = o.liveries[e.i], base = hex(L.base), acc = hex(L.accent);
      const one = () => {
        const k = S.casting.length; if (k >= NP) { S.rigs = S.casting; return; }
        const plain = k === 7, M = PPL.man({ role: "worker", variant: 40 + k, build: k === 6 ? "f" : undefined, parent: group, uniform: { legs: plain ? 0x1d2026 : base, torso: base, collar: acc, arms: base, shoes: 0x16181c, belt: 0x16181c, cap: acc, capKind: k < 6 ? "race" : "ballcap" } });
        if (!M) { S.rigs = null; return; }
        M.vis = false; M.g.visible = false; S.casting.push(M); setTimeout(one, 40);
      };
      one();
    }
    function hand(S, M, side, x, y, z, nx, ny, nz, ax, ay, az, pose) { M.reach(side, wx(S, x, z), S.y + y, wz(S, x, z), dwx(S, nx, nz), ny, dwz(S, nx, nz), dwx(S, ax, az), ay, dwz(S, ax, az), pose); }
    /* a point fixed to a tool: (a across, b up its u, c along its f) */
    function onTool(t, a, b, c, out) { const rx = t.uy * t.fz - t.uz * t.fy, ry = t.uz * t.fx - t.ux * t.fz, rz = t.ux * t.fy - t.uy * t.fx; out.x = t.x + rx * a + t.ux * b + t.fx * c; out.y = t.y + ry * a + t.uy * b + t.fy * c; out.z = t.z + rz * a + t.uz * b + t.fz * c; return out; }
    const _t = { x: 0, y: 0, z: 0 };
    function bodies(S, dt) {
      for (let k = 0; k < NP; k++) {
        const m = S.men[k], M = S.rigs[k], c = Math.cos(m.yaw), s = Math.sin(m.yaw);
        M.vis = true; M.x = wx(S, m.x, m.z); M.y = S.y + m.y; M.z = wz(S, m.x, m.z); M.yaw = S.yaw + m.yaw;
        M.kneel = m.kneel; M.squat = m.squat; M.lean = m.lean; M.twist = m.twist; M.tuck = m.tuck; M.nod = m.nod; M.turn = m.turn;
        if (m.hop >= 0 && m.hop < 0.62) hand(S, M, "l", WALL_MID + (m.hx1 > m.hx0 ? 0.05 : -0.05), WALL_H + 0.02, m.z + (m.hx1 > m.hx0 ? -0.34 : 0.34), 0, 1, 0, s, 0, c, "plant");      // the hand on the wall
        if (k === 1 || k === 2) {
          const t = S.guns[k - 1], free = m.act === "pull", two = m.act === "gun" || m.act === "gunup";
          if (!free) { onTool(t, 0, prop.gunGrip[1], prop.gunGrip[2], _t); hand(S, M, "r", _t.x, _t.y, _t.z, -c, 0.1, s, t.fx, t.fy, t.fz, "grip"); }
          if (two) { onTool(t, 0, prop.gunTop[1], prop.gunTop[2], _t); hand(S, M, "l", _t.x, _t.y, _t.z, t.ux, t.uy, t.uz, -c * 0.7 + s * 0.6, 0, s * 0.7 + c * 0.6, "plant"); }
          if (free) { const w = S.wheels[4 + m.w]; rim(S, M, m, w); }
        } else if (k === 3 || k === 4) {
          const w = m.has; if (w && w.st !== "gone") { if (w.st === "roll") hand(S, M, "r", w.x, w.y + 0.35, w.z, 0, 1, 0, s, 0, c, "plant"); else rim(S, M, m, w); }
          else if (m.act === "hang") { const h = S.hub[m.w]; _w.x = h.x; _w.y = HUBY; _w.z = h.z; _w.ox = m.w & 1 ? -1 : 1; _w.oy = _w.oz = 0; rim(S, M, m, _w); }                          // it is on the car now: he holds it there for the gun
        } else if (k === 0) {
          const e = S.barEnd; if (e) { const f = S.jack; for (const q of [1, -1]) hand(S, M, q > 0 ? "l" : "r", e.x + c * q * 0.12, e.y, e.z - s * q * 0.12, -f.fx * 0.2, 0.95, -f.fz * 0.2, s, -0.15, c, "grip"); }
        } else if (k === 5) {
          const t = S.cans[m.second ? 1 : 0]; onTool(t, 0, 0.6, -0.185, _t); hand(S, M, "r", _t.x, _t.y, _t.z, -t.fx, -t.fy, -t.fz, t.ux, t.uy, t.uz, "grip"); onTool(t, 0.02, m.act === "pour" ? 0.3 : 0.22, 0.13, _t); hand(S, M, "l", _t.x, _t.y, _t.z, 0.2, -0.95, 0, -c, 0, s, "plant");
        } else if (k === 6) {
          if (m.act === "tear" && S.film.on) hand(S, M, "r", S.film.x, S.film.y, S.film.z, -s * 0.2, 0.9, -c * 0.2, s, -0.2, c, m.k > 0.55 ? "fist" : "card");
          else if (m.act === "bend" && m.how === "tape") { M.reach("l", 0.26, lerp(0.38, 0.55, m.on), 0.55, 0, 0.3, -0.9, 0.2, 0.9, 0.2, "plant", true); M.reach("r", lerp(-0.34, 0.16, m.k), lerp(0.36, 0.5, m.on), 0.55, 0, 0.2, -0.95, 1, 0.1, 0, m.on < 1 ? "plant" : "card", true); }
          else if (m.act === "bend") for (const q of [1, -1]) M.reach(q > 0 ? "l" : "r", q * (m.how === "bar" ? 0.05 : 0.2), m.how === "bar" ? 0.5 + q * 0.09 - 0.1 * m.k : 0.56, 0.52 - 0.09 * m.k, 0, 0.7, -0.6, m.how === "bar" ? -1 : 0, -0.3, 0.9, "grip", true);
          else if (m.act === "lug" && m.scrap) for (const q of [1, -1]) hand(S, M, q > 0 ? "l" : "r", mx(m, q * 0.42, 0.5), m.y + m.sy, mz(m, q * 0.42, 0.5), 0, 0.2, 0, s, -0.1, c, "grip");
          else if (m.act === "ready") for (const q of [1, -1]) M.reach(q > 0 ? "l" : "r", q * 0.17, 0.62, 0.32, q * 0.25, 0.9, 0.3, -q * 0.2, -0.45, 0.8, "plant", true);
        } else {
          const p = S.poleAt; if (p) { hand(S, M, "r", p.x - p.dx * 0.22, p.y - p.dy * 0.22, p.z - p.dz * 0.22, 0, 0.9, 0.2, 0.2, 0, 1, "grip"); hand(S, M, "l", p.x + p.dx * 0.26, p.y + p.dy * 0.26, p.z + p.dz * 0.26, 0, -0.9, 0, 0.2, 0, -1, "grip"); }
        }
        if ((k === 1 || k === 2) && m.act === "ready" && m.hop < 0) M.reach("l", 0.17, 0.62, 0.32, 0.25, 0.9, 0.3, -0.2, -0.45, 0.8, "plant", true);
        if (m.act === "watch" && k !== 0 && k !== 5 && !m.has) M.reach("l", 0.24, 0.98, 0.02, 0.9, 0.2, 0, -0.3, -0.4, 0.8, "plant", true);              // a hand on his hip, looking after it
        M.step(dt);
      }
    }
    const _w = { x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0 };
    // both hands on a tire, at nine and three as he looks at it
    function rim(S, M, m, w) { const c = Math.cos(m.yaw), s = Math.sin(m.yaw), flat = Math.abs(w.oy) > 0.7, r = 0.355; for (const q of [1, -1]) hand(S, M, q > 0 ? "l" : "r", w.x + c * q * r, w.y + (flat ? 0 : -0.04), w.z - s * q * r, c * q, 0, -s * q, s, flat ? 0 : -0.15, c, "plant"); }

    function reset() {
      for (const S of stalls) {
        S.live = false; S.E = -1; S.stop = null; S.idleT = 0; S.lift = S.liftV = 0; stack(S); S.film.on = false; films.hide(S.i);
        for (const m of S.men) { m.x = WALL_IN; m.z = HOMEZ[m.role]; m.y = 0; m.over = m.out = false; m.hop = -1; m.v = 0; m.yaw = HALF; m.second = m.hung = false; m.scrap = null; m.act = "idle"; }
        const V = S.e.visual; if (V && V.wheels) for (const w of V.wheels) w.visible = true;
      }
      drawT = 0;
    }
    reset();
    return { update, reset, cast, stalls, group, stallOf: (e) => stalls.find((s) => s.e === e), wx, wz };
  }
})();
