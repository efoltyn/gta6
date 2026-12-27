/* ============================================================
   systems/stormcell.js — WHAT A THUNDERSTORM DOES BESIDES THROW BOLTS.
   systems/disasters.js still owns the round, the cell's track and who a bolt
   kills (conduct); systems/lightningfx.js draws the bolt. This file is the
   storm round them.

   1. THE AIR. Before a storm the wind goes INTO it: a light breeze toward the
      cell, and then nothing at all. Then its cold outflow arrives, a front
      that runs ahead of the rain with a wall of dust and leaves in it, and the
      wind has turned right round and is blowing a gale. air() answers what the
      wind is where the camera stands, from where the front is; the front is a
      line on the ground, so the far end of the street gets it first and the
      people in it lean and stumble one after another.
   2. THE HAIL CORE. A big cell carries one, a disc of ice on the ground beside
      the rain, that crosses the town with it (systems/hail.js drops it). The
      size of the stones is the size of the storm.
   3. THE WARNING BEFORE A BOLT. For the last second everything tall round the
      spot is charged: it buzzes, and streamers stand off the tip of it and off
      the heads of whoever is out in the open. That is real, and it is the only
      warning there is: move.
   4. WHAT A BOLT LEAVES. It goes into a building and the power goes with it (the
      island's own feeders, systems/hurricane.js), the transformer on the pole
      outside flashes over, every car in the street starts to cry, a wooden roof
      or a tree may take fire (systems/wildfire.js) and burns on in the rain, a
      wall loses a bite of itself. Close enough and you are deaf for a while.

   CBZ.stormcell = { begin(ctx, host), air(dt, ctx, mood, out), charge(p),
                     struck(at, e, ctx), end(), clear(), threat(x, z), audit() }
     host  { fire() -> CBZ.wildfire lent the arena, sheltered(actor) }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.stormcell || !window.THREE) return;
  const R = Math.random, PHONE = CBZ.deviceClass === "phone" || CBZ.deviceClass === "tablet";
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const POLE_TOP = 9.5, CAN_Y = 7.3;                    // systems/quake.js's utility pole, and the transformer on it
  const FIRES = 3, CUTS = 3;                            // a storm is not the wildfire: what one of them may start

  let S = null;
  const n = { gusts: 0, stumbled: 0, charged: 0, fires: 0, cuts: 0, chunks: 0, alarms: 0, deaf: 0 };
  const HZ = { x: 0, z: 0, r: 0 }, HAIL = { k: 0, kz: 0, r: 0, wx: 0, wz: 0, zone: HZ, cause: "beaten down by the hail" };
  const charges = [], flashes = [];                     // tips that glow now; transformers going
  const deaf = { t: 0 };

  const ground = (x, z) => { const A = CBZ.surv && CBZ.surv.arena; return A && A.groundHeightAt ? A.groundHeightAt(x, z) : (CBZ.floorAt ? CBZ.floorAt(x, z) : 0); };
  const eye = () => (CBZ.camera && CBZ.camera.position) || null;
  function voice(k, x, z, o) { if (CBZ.hazardVoice) CBZ.hazardVoice(k, x, z, o); }

  function begin(ctx, host) {
    const st = ctx.st, m = st.mag == null ? 0.6 : st.mag, h = (s) => (CBZ.hash01 ? CBZ.hash01(st.cellX, st.cellZ, s) : R());
    for (const k in n) n[k] = 0;
    charges.length = flashes.length = 0;
    S = { mag: m, host: host || {}, t: 0, lead: 46 + 40 * h(501), leadV: 5 + 6 * m, front: -1e9, felt: null, stumble: 0, gust: 1, gustT: 0,
      // a cell under 0.4 is rain and noise; past that it has ice in it, and more the bigger it is
      core: m > 0.4 ? { along: -(24 + 22 * h(502)), side: (h(503) < 0.5 ? -1 : 1) * (10 + 34 * h(504)), r: 34 + 46 * m, stone: 0.006 + 0.026 * m * m * (0.7 + 0.6 * h(505)) } : null,
      fires: 0, cuts: 0, calm: 1 };
    if (CBZ.hail) CBZ.hail.begin();
  }

  // metres the front is PAST (x, z): negative, it has not come yet
  function past(st, x, z) { return S.lead - ((x - st.cellX) * st.wx + (z - st.cellZ) * st.wz); }

  /* the wind here and now, into `out` (a weatherDrive spec), and all of the
     storm's near field for this frame */
  function air(dt, ctx, mood, out) {
    if (!S) return;
    const st = ctx.st, c = eye(), v = 20 + S.leadV; if (!c) return;
    S.t += dt; S.lead += S.leadV * dt;
    const d = past(st, c.x, c.z), tau = d / v;          // seconds since it went by
    if ((S.gustT -= dt) <= 0) { S.gustT = 0.5 + R() * 1.1; S.gust = 0.75 + 0.5 * R(); }
    const near = clamp01(0.35 + mood);
    if (tau < 0) {                                       // in front of it: a breath toward the storm, and then nothing
      const lull = clamp01(-tau / 2.2);
      out.wind = (0.4 + 3.2 * lull) * near; out.windDir.x = -st.wx; out.windDir.z = -st.wz;
    } else {
      const g = (9 + 15 * S.mag) * Math.exp(-tau / 4.5) + (3 + 7 * mood) * S.gust;
      out.wind = g * near; out.windDir.x = st.wx; out.windDir.z = st.wz;
    }
    if (S.felt == null) S.felt = tau >= 0;
    if (!S.felt && tau >= 0) { S.felt = true; n.gusts++; if (CBZ.sfx) CBZ.sfx("wind", { volume: 0.5 + 0.5 * S.mag }); }
    if (CBZ.game && CBZ.game.mode === "survival") { frontWall(dt, st, c, d, v); if (S.mag > 0.25) stumble(dt, st); hail(st, c, mood); }
    sparks(dt, st, c);
  }

  /* THE WALL OF THE FRONT: what lay in the street goes along with it. Only the
     stretch near the camera is drawn, and only while it is dry in front. */
  function frontWall(dt, st, c, d, v) {
    if (d < -130 || d > 40) return;
    const GP = CBZ.gpuParticles, px = -st.wz, pz = st.wx, fx = c.x + st.wx * d, fz = c.z + st.wz * d;       // where the line is now: d metres downwind of the eye
    S.wall = (S.wall || 0) + dt * (PHONE ? 16 : 54);
    while (S.wall >= 1) {
      S.wall -= 1;
      // two in three hug the street at the nose of it, the third rolls up behind: the brown wall you see over the roofs before you feel anything
      const roll = R() < 0.42, a = (R() * 2 - 1) * (roll ? 58 : 34), back = roll ? 5 + R() * 16 : R() * 6, x = fx + px * a - st.wx * back, z = fz + pz * a - st.wz * back, y = ground(x, z), up = roll ? 2 + R() * R() * 13 * (0.4 + S.mag) : 0.5;
      if (GP) GP.emit("dust", roll
        ? { x: x, y: y + up, z: z, n: 1, r: 2.5, vx: st.wx * v * 0.9, vy: 1.6, vz: st.wz * v * 0.9, vr: 1.2, size: 4.5, grow: 11, life: 2.8, color: 0x85775f, op: 0.34 + 0.24 * S.mag, drag: 0.25, ground: y }
        : { x: x, y: y + up, z: z, n: PHONE ? 1 : 2, r: 1.6, rUp: 0.3, vx: st.wx * v * 0.95, vy: 0.7, vz: st.wz * v * 0.95, vr: 1.4, size: 1.3, grow: 5, life: 1.7, color: 0x8f8168, op: 0.42 + 0.2 * S.mag, drag: 0.4, ground: y });
      if (CBZ.debris && CBZ.debris.bit && R() < 0.34) CBZ.debris.bit(x, y + 0.2 + R() * 0.8, z, { shape: "flake", kind: "wood", color: R() < 0.7 ? (R() < 0.5 ? 0x6d7a35 : 0x8a6a34) : 0xd6d2c6, count: 2, size: 0.10, exact: false, spread: 1.1, beta: 0.5, vel: { x: st.wx * v * 0.6, y: 2.2 + 2 * R(), z: st.wz * v * 0.6 }, owner: "fx" });
    }
  }
  // people feel it as it reaches them, and one in ten goes down on his hands
  function stumble(dt, st) {
    const P = CBZ.player, PA = CBZ.surv && CBZ.surv.playerActor, sh = S.host.sheltered;
    if (P && P.pos && !P.dead && !P.driving && P.grounded !== false) {
      const d = past(st, P.pos.x, P.pos.z);
      if (d > 0 && d < 26 && P._velX != null && !(sh && PA && sh(PA))) { const g = (6 + 13 * S.mag) * (1 - d / 26); P._velX += st.wx * g * dt; P._velZ += st.wz * g * dt; }
    }
    const B = CBZ.bots; if (!B || !B.length) return;
    for (let k = 0; k < 4; k++) {
      S.stumble = (S.stumble + 1) % B.length;
      const b = B[S.stumble]; if (!b || b.dead || b._gustFelt === S) continue;
      const d = past(st, b.pos.x, b.pos.z); if (d < 0) continue;
      b._gustFelt = S;
      if (d > 30 || (sh && sh(b)) || !CBZ.body || !CBZ.body.hit || (CBZ.body.busy && CBZ.body.busy(b))) continue;
      const down = R() < 0.05 + 0.12 * S.mag;
      try { CBZ.body.hit(b, { dir: { x: st.wx, z: st.wz }, force: 1.2 + 1.8 * S.mag, knockdown: down ? 1.1 : 0 }); n.stumbled++; } catch (e) {}
    }
  }
  function hail(st, c, mood) {
    const C = S.core; if (!C || !CBZ.hail) return;
    HZ.x = st.cellX + st.wx * C.along - st.wz * C.side; HZ.z = st.cellZ + st.wz * C.along + st.wx * C.side; HZ.r = C.r;
    const d = Math.hypot(c.x - HZ.x, c.z - HZ.z), up = clamp01(S.t / 3);
    HAIL.k = up * clamp01((C.r + 14 - d) / (C.r * 0.45)); HAIL.kz = up;
    HAIL.r = C.stone; HAIL.wx = st.wx * (3 + 7 * mood); HAIL.wz = st.wz * (3 + 7 * mood);
    CBZ.hail.fall(HAIL);
  }

  /* ---- 3. CHARGED ------------------------------------------------------
     p = { x, z, t, at }: the director's pending strike, its leader already
     feeling its way down. Everything that sticks up within reach of it. */
  function charge(p) {
    if (!S || !p || !p.at) return;
    const at = p.at, tips = [{ x: at.x, y: at.kind === "actor" ? null : (at.kind === "ground" ? ground(at.x, at.z) + 0.1 : at.y), z: at.z, a: at.kind === "actor" ? at.ref : null }];
    const Q = CBZ.quake, pole = Q && Q.poleNear ? Q.poleNear(at.x, at.z, 22) : null;
    if (pole) tips.push({ x: pole.x, y: (pole.y || 0) + POLE_TOP, z: pole.z, a: null });
    const acts = CBZ.surv && CBZ.surv.actors ? CBZ.surv.actors() : [], sh = S.host.sheltered;
    for (let i = 0; i < acts.length && tips.length < 5; i++) { const a = acts[i]; if (!a.dead && a !== at.ref && Math.abs(a.pos.x - at.x) < 9 && Math.abs(a.pos.z - at.z) < 9 && !(sh && sh(a))) tips.push({ x: 0, y: null, z: 0, a: a }); }
    charges.push({ p: p, tips: tips, buzz: 0, next: 0 });
    n.charged++;
  }
  function sparks(dt, st, c) {
    for (let i = charges.length - 1; i >= 0; i--) {
      const q = charges[i], p = q.p, k = 1 - clamp01(p.t / 0.95);          // 0 the leader has just begun .. 1 it is here
      if (!(p.t > 0)) { charges.splice(i, 1); continue; }
      const far = Math.hypot(p.x - c.x, p.z - c.z);
      if ((q.buzz -= dt) <= 0) { q.buzz = 0.5; voice("buzz", p.x, p.z, { dur: 0.62, gain: 0.6 + 0.8 * k, y: q.tips[0].y != null ? q.tips[0].y : undefined }); }
      if (far > 90 || (q.next -= dt) > 0 || !CBZ.lightningArc) continue;
      q.next = 0.05 + 0.10 * (1 - k);
      const T = q.tips[k < 0.35 ? 0 : (R() * q.tips.length) | 0], x = T.a ? T.a.pos.x : T.x, z = T.a ? T.a.pos.z : T.z, y = T.a ? T.a.pos.y + 1.78 : T.y;
      if (T.a && T.a.dead) continue;
      const h = (T.a ? 0.22 : 0.5) + (T.a ? 0.5 : 1.5) * k * R(), lean = h * 0.4;
      CBZ.lightningArc(x, y, z, x + (R() - 0.5) * lean, y + h, z + (R() - 0.5) * lean, { w: 0.010 + 0.012 * k, life: 0.055, seed: (R() * 1e6) | 0 });
    }
    for (let i = flashes.length - 1; i >= 0; i--) if (!flashover(flashes[i], dt)) flashes.splice(i, 1);
    if (deaf.t > 0 && (deaf.t -= dt) <= 0 && CBZ.audioHush) CBZ.audioHush(false, { fade: 1.8 });
  }

  /* ---- 4. STRUCK ------------------------------------------------------- */
  // the can on the pole goes: arcs over its bushings, burning oil, and it hums down into the dark
  function flashover(f, dt) {
    f.t += dt; f.next -= dt;
    if (f.t < 0) return true;
    const GP = CBZ.gpuParticles;
    if (!f.lit) { f.lit = true; voice("snap", f.x, f.z, { gain: 1.2, y: f.y }); if (CBZ.weatherStrobe) { const c = eye(), d = c ? Math.hypot(c.x - f.x, c.z - f.z) : 99; if (d < 70) CBZ.weatherStrobe(0.5 * (1 - d / 70), 0.09); } }
    if (f.next <= 0 && f.t < 1.5) {
      f.next = 0.05 + R() * 0.13;
      const a = R() * 6.28;
      if (CBZ.lightningArc) CBZ.lightningArc(f.x + Math.cos(a) * 0.3, f.y, f.z + Math.sin(a) * 0.3, f.x - Math.cos(a) * 0.4, f.y + 0.5 * R(), f.z - Math.sin(a) * 0.4, { w: 0.035, life: 0.07, seed: (R() * 1e6) | 0 });
      if (GP) GP.emit("spark", { x: f.x, y: f.y, z: f.z, n: PHONE ? 5 : 14, r: 0.25, vr: 4.5, vy: 1.6, life: 1.1 });
      if (R() < 0.5) voice("buzz", f.x, f.z, { dur: 0.35, gain: 1.2, y: f.y });
    }
    if (GP && f.t > 0.3 && (f.smoke = (f.smoke || 0) - dt) <= 0) { f.smoke = 0.22; GP.emit("smoke", { x: f.x, y: f.y + 0.3, z: f.z, n: 1, r: 0.2, vy: 1.2, size: 0.5, grow: 2.4, life: 3.4, op: 0.5 * (1 - f.t / 7), tone: 0.8 }); }
    return f.t < 7;
  }
  function blackout(x, z) {
    if (S.cuts >= CUTS || !CBZ.hurricane || !CBZ.hurricane.cutPower) return false;
    if (CBZ.hurricane.cutPower(x, z) < 0) return false;
    S.cuts++; n.cuts++;
    const pole = CBZ.quake && CBZ.quake.poleNear ? CBZ.quake.poleNear(x, z, 70) : null;
    if (pole) flashes.push({ x: pole.x, y: (pole.y || 0) + CAN_Y, z: pole.z, t: -0.12, next: 0, lit: false });
    return true;
  }
  function burn(fn) {
    if (S.fires >= FIRES || !S.host.fire) return false;
    const W = S.host.fire(); if (!W) return false;
    let ok = false; try { ok = !!fn(W); } catch (e) { ok = false; }
    if (ok) { S.fires++; n.fires++; }
    return ok;
  }
  function struck(at, e, ctx) {
    if (!S || !at) return;
    const x = at.x, z = at.z, GP = CBZ.gpuParticles, c = eye(), hot = 0.7 + 0.5 * clamp01((e || 1) - 0.7), rain = clamp01((CBZ.weather && CBZ.weather.wetness) || 0);
    if (CBZ.carAlarm) n.alarms += CBZ.carAlarm.shake(x, z, 40 + 14 * hot, 0.8);
    if (CBZ.omens) CBZ.omens.scare(x, z, 75);
    if (at.kind === "building") {
      const b = at.ref, wood = !b || !b.roofAccess;      // (a crowned roof is timber under its tiles; a flat one is a slab)
      if (R() < 0.55 * hot) blackout(x, z);
      if (b && !b.fallen && wood && R() < 0.42 * hot) burn((W) => W.igniteBuilding(b, "vent"));
      if (b && !b.fallen && CBZ.quake && CBZ.quake.shed && R() < 0.5) { n.chunks += CBZ.quake.shed(b, { count: 1 + (hot > 1 ? 1 : 0), sev: 0.45 }) > 0 ? 1 : 0; if (CBZ.sfxAt) CBZ.sfxAt("crash", x, z, { volume: 0.7 }); }
      if (GP) { GP.emit("spark", { x: x, y: at.y + 0.3, z: z, n: PHONE ? 10 : 30, r: 0.5, vr: 8, vy: 3, life: 1.3 }); GP.emit("smoke", { x: x, y: at.y + 0.4, z: z, n: 4, r: 0.6, vy: 1.5, size: 0.8, grow: 3.4, life: 4, op: 0.4, tone: 0.45 }); }
    } else if (at.kind === "tree") {
      // the sap flashes: the trunk goes off like a boiler, and the split may stay alight inside
      const y = ground(x, z);
      if (GP) for (let i = 0; i < 4; i++) GP.emit("dust", { x: x, y: y + 0.6 + i * 0.9, z: z, n: 4, r: 0.25, vr: 3.4, vy: 0.8, size: 0.5, grow: 2.6, life: 1.7, color: 0xe6eaec, wet: true, op: 0.5 });
      voice("snap", x, z, { gain: 1.3 });
      if (R() < 0.5 * hot * (1 - 0.45 * rain)) burn((W) => W.igniteTree(at.ref, "lightning"));
      const pole = CBZ.quake && CBZ.quake.poleNear ? CBZ.quake.poleNear(x, z, 12) : null;
      if (pole && R() < 0.6) blackout(x, z);
    } else {
      // wet ground at thirty thousand degrees: a gout of steam and earth where it went in
      const y = ground(x, z);
      if (GP) { GP.emit("dust", { x: x, y: y + 0.2, z: z, n: 7, r: 0.3, vr: 2.6, vy: 3.4, size: 0.5, grow: 2.8, life: 1.6, color: 0xdfe4e6, wet: true, op: 0.45, ground: y }); GP.emit("spark", { x: x, y: y + 0.1, z: z, n: 12, r: 0.2, vr: 5, vy: 3, life: 0.8 }); }
      if (CBZ.debris && CBZ.debris.bit) CBZ.debris.bit(x, y + 0.15, z, { shape: "clod", kind: "earth", color: 0x4a3a28, count: 7, size: 0.13, exact: false, spread: 2.4, vel: { x: 0, y: 5, z: 0 }, owner: "fx" });
      const pole = CBZ.quake && CBZ.quake.poleNear ? CBZ.quake.poleNear(x, z, 9) : null;
      if (pole && R() < 0.7) blackout(x, z);
    }
    if (c && CBZ.audioHush && !(deaf.t > 0) && Math.hypot(c.x - x, c.z - z) < 14) { deaf.t = 1.6; n.deaf++; CBZ.audioHush(true, { fade: 0.25 }); }
  }

  // out under the ice core is no place to stand
  function threat(x, z) {
    const C = S && S.core; if (!C || C.stone < 0.012) return 0;
    const d = Math.hypot(x - HZ.x, z - HZ.z); return d < C.r ? 0.3 + 0.25 * (1 - d / C.r) : 0;
  }
  function end() {
    if (!S) return;
    charges.length = 0;
    if (deaf.t > 0) { deaf.t = 0; if (CBZ.audioHush) CBZ.audioHush(false, { fade: 1.2 }); }
    S = null;
  }
  // (a can still burning when the storm is over burns out on its own)
  CBZ.onUpdate(28.31, function (dt) {
    if (S) return;
    if (CBZ.game && CBZ.game.mode !== "survival") { if (flashes.length) flashes.length = 0; return; }
    for (let i = flashes.length - 1; i >= 0; i--) if (!flashover(flashes[i], dt)) flashes.splice(i, 1);
  });

  CBZ.stormcell = {
    begin: begin, air: air, charge: charge, struck: struck, threat: threat, end: end,
    clear: function () { end(); flashes.length = 0; if (CBZ.hail) CBZ.hail.clear(); },
    core: function () { return S && S.core ? { x: HZ.x, z: HZ.z, r: HZ.r, stone: S.core.stone } : null; },
    past: function (x, z, st) { return S ? past(st, x, z) : null; },
    audit: function () { return Object.assign({ live: !!S, mag: S ? S.mag : null, lead: S ? S.lead : null, charges: charges.length, flashes: flashes.length, hail: CBZ.hail ? CBZ.hail.stats() : null }, n); },
  };
})();
