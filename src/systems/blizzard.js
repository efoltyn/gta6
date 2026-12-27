/* ============================================================
   systems/blizzard.js — THE BLIZZARD CORE (CBZ.blizzard).

   A blizzard is WIND plus snow, not snowfall. The def in systems/disasters.js
   used to be: flat fog at 60 m, snow particles, and a rule that standing
   still outdoors hurts. That is a snowy day with a tax on idling. What
   actually defines the event, and what this file owns:

     THE WINDCHILL CLOCK   cold + wind strips heat off every unsheltered
                           actor on a clock — moving buys time (about half
                           rate), it does not buy safety. Core cold is a
                           per-actor 0..1 scalar; past ~0.6 hypothermia
                           damage ramps in and the killfeed reads "frozen
                           solid in the blizzard".
     THE WINDBREAK         the survival answer, made physical. A roof is
                           warmth (cold recovers). Standing in the LEE of a
                           building — the upwind ray is blocked within a few
                           metres — cuts exposure ~85%, enough to hold on
                           through the storm but never to warm up. The open
                           is a countdown. threat()/safeDir() steer the bot
                           crowd to the lee faces, so the huddle behind the
                           wall IS the telegraph.
     WHITEOUT IN GUSTS     visibility is not a constant. It breathes with a
                           deterministic gust cycle: ~40 m in the lulls, down
                           to ~12 m in the gusts — a person 8 m away is a
                           shadow, then gone. Navigation loss is this
                           disaster's own kind of danger; no other event in
                           the roster takes your eyes.
     THE WORLD CHANGES SHAPE  the snow has a depth (systems/snowpack.js): banks
                           in the lee of every house, fence and car, a moat and
                           a ridge on the windward side, glare ice where the
                           wind keeps a road bare. Deep snow slows the legs,
                           ice takes them. The storm BURIES its dead.
     WHAT THE WEIGHT DOES  a drift holds a street door shut until somebody
                           shoulders it open; a roof lets its snow go on
                           whoever is under the eave (it creaks and sifts
                           first); a wide low roof that was never built for
                           this fails; a line rimed as thick as an arm brings
                           its pole down, live, and the district goes dark.
     THE COLD IS SEEN      breath in the air before the first flake, powder
                           torn off the ridges in every gust, the windward
                           walls plastered white.

   REUSE, NOT REINVENTION:
     · flakes / fog / wind / ground whitening → CBZ.weatherDrive
       (systems/weather.js) — the ONE weather; `cover` whitens every
       up-facing surface, this file never paints the ground
     · deaths → CBZ.surv.hurt (killfeed cause comes from the def)
     · shelter-from-above → CBZ.platforms, the same records the quake and
       the ash fallout test
     · the snow itself → CBZ.snowpack; downed lines → CBZ.quake.dropLine; the
       dark → CBZ.hurricane.cutPower; a failing roof → CBZ.disasters.hit
     · wind direction → the def draws it from the seeded hazard stream and
       CBZ.weatherWind() republishes it; drifts, flakes and windchill all
       read the same bearing

   DETERMINISM: nothing here draws randomness at all. The wind bearing comes
   in from the def (seeded), the gust cycle is a pure function of storm time,
   and drift placement is derived from building geometry (the particles are the
   only thing left to Math.random) — two clients
   running the same ticks freeze the same people and pile the same drifts.

   Ratchet: CBZ.blizzardAudit().
   Flag: BLIZZARD_V2 (declared HERE, default on). false = the def's legacy
   storm exactly: flat fog, snow, stand-still-and-hurt, no drifts, no clock.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  if (CBZ.blizzard) return;                    // idempotent family guard
  const THREE = window.THREE;

  CBZ.CONFIG = CBZ.CONFIG || {};
  // The rebuilt blizzard: windchill clock, windbreaks, gusting whiteout,
  // lee-side drifts, burial. false = the legacy flat-fog freeze-tax storm.
  if (CBZ.CONFIG.BLIZZARD_V2 == null) CBZ.CONFIG.BLIZZARD_V2 = true;

  const on = () => CBZ.CONFIG.BLIZZARD_V2 !== false;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  /* ---- tuning ---- */
  const CHILL_RATE = 0.085;      // cold/sec, full exposure, still, intensity 0
  const MOVE_MULT = 0.55;        // moving buys time, not safety
  const WARM_RATE = 0.30;        // cold/sec recovered under a roof
  const COLD_ONSET = 0.62;       // hypothermia damage starts here
  const HYPO_DPS = 11;           // dps at cold=1, intensity 0
  const WINDBREAK_CUT = 0.85;    // exposure removed by a solid lee
  const MOUND_MAX_H = 0.42;      // a buried body's mound
  const MELT_SECS = 240;         // drifts/mounds melt-out after the storm
  // the director's calm (CBZ.blizzard.settle) shortens it: the next disaster
  // starts on a green island, not under the last one's drifts
  let meltSecs = MELT_SECS;

  /* ---- storm state ---- */
  const S = {
    live: false, melting: false, thaw: 0, t: 0, clock: 0, wx: 1, wz: 0, intensity: 0.2,
    gust: 0, vis: 0, wind: 0,
    exposed: 0, lee: 0, roofed: 0, coldMax: 0, coldSum: 0, actorsN: 0,
  };
  const A = {                    // the ratchet's counters (per match, reset on begin)
    frozen: 0, hypoDamage: 0, buried: 0, slips: 0, slides: 0, struckBySnow: 0, linesDown: 0, roofsLoaded: 0, doorsJammed: 0, doorsFreed: 0,
  };
  const mounds = [];             // {bot, x, z, h}
  let driftK = 0;                // 0..1 how much of the storm's snow lies
  let stormNo = 0;
  const pack = () => (CBZ.snowpack && CBZ.snowpack.on() ? CBZ.snowpack : null);
  const voice = (k, x, z, o) => { if (CBZ.hazardVoice) CBZ.hazardVoice(k, x, z, o); };
  // the storm's own dice: the same throw for the same storm, body and moment
  const roll = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233 + S.wx * 37.7 + S.wz * 11.3) * 43758.5453; return v - Math.floor(v); };
  const ease = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const player = () => CBZ.player;
  const playerActor = () => CBZ.surv && CBZ.surv.playerActor;

  function arena() { return CBZ.surv && CBZ.surv.arena; }
  function ground(x, z) {
    const Ar = arena();
    return Ar ? Ar.groundHeightAt(x, z) : 0;
  }

  /* ---- SHELTER QUERIES -------------------------------------------------- */
  // a roof overhead = warmth (same CBZ.platforms records the quake tests)
  function roofedAt(x, z, y) {
    const plats = CBZ.platforms; if (!plats) return false;
    const head = (y == null ? ground(x, z) : y) + 2.1;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (p.top > head && x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) return true;
    }
    return false;
  }
  // is the upwind ray from (x,z) blocked by a standing structure within a few
  // metres? 0 = fully exposed, 1 = a solid windbreak right at your back.
  const WB_STEPS = [1.2, 2.6, 4.2, 6.4, 9.0];
  function windbreakAt(x, z) {
    const Ar = arena(); if (!Ar) return 0;
    const frag = Ar.fragile || [];
    let best = 0;
    for (let s = 0; s < WB_STEPS.length; s++) {
      const d = WB_STEPS[s];
      const px = x - S.wx * d, pz = z - S.wz * d;
      for (let i = 0; i < frag.length; i++) {
        const b = frag[i];
        if (b.fallen || b.h < 2.6) continue;
        if (px >= b.x - b.w / 2 - 0.6 && px <= b.x + b.w / 2 + 0.6 &&
            pz >= b.z - b.d / 2 - 0.6 && pz <= b.z + b.d / 2 + 0.6) {
          const k = 1 - d / 13;
          if (k > best) best = k;
          break;
        }
      }
      if (best > 0.9) break;
    }
    return clamp01(best);
  }
  // 0..1 how much of the wind reaches an actor at (x,z,y)
  function exposureAt(x, z, y) {
    if (roofedAt(x, z, y)) return 0;
    return clamp01(1 - WINDBREAK_CUT * windbreakAt(x, z));
  }

  /* ---- THE BURIAL: the storm covers its dead ----------------------------
     A mound is snow heaped in the pack's own field, so it has the pack's
     light, its ripples and its melt. It rises out of the body it covers. */
  let moundScanCd = 0;
  function tickMounds(dt) {
    const P = pack();
    const lying = S.live || (CBZ.weather && (CBZ.weather.snowCover || 0) > 0.3);
    for (let i = mounds.length - 1; i >= 0; i--) {
      const m = mounds[i], b = m.bot;
      // carried off, or his body is gone: the heap stays where it is and melts
      if (!b.group || !b.group.parent || Math.hypot(b.pos.x - m.x, b.pos.z - m.z) > 0.9) { b._blzMound = false; mounds.splice(i, 1); continue; }
      if (lying) m.h = Math.min(MOUND_MAX_H, m.h + dt * 0.07);
    }
    moundScanCd -= dt;
    if (moundScanCd > 0) return;
    moundScanCd = 0.4;
    const bots = CBZ.bots || [];
    if (S.live) for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b.dead || !b.group || !b.group.parent) continue;
      if ((b.deadT || 0) < 0.8 || b._blzMound) continue;
      if (b.pos.y < -0.4 || roofedAt(b.pos.x, b.pos.z, b.pos.y)) continue;      // the sea keeps its own, and it does not snow indoors
      b._blzMound = true;
      const y = b.group.rotation ? b.group.rotation.y : 0;
      mounds.push({ bot: b, x: b.pos.x, z: b.pos.z, h: 0, ux: Math.sin(y), uz: Math.cos(y) });
      A.buried++;
    }
    if (P && lying) for (let i = 0; i < mounds.length; i++) {
      const m = mounds[i];
      for (let k = -1; k <= 1; k++) P.stamp(m.x + m.ux * k * 0.55, m.z + m.uz * k * 0.55, 0.62 - 0.08 * Math.abs(k), m.h * (k ? 0.85 : 1));
    }
  }

  /* ---- THE FROZEN: a cold death leaves a rimed body --------------------- */
  function rime(actor) {
    if (actor.isPlayer || !actor.group) return;
    actor.group.traverse(function (o) {
      if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.material.color) return;
      if (o.userData._blzRimed) return;
      o.userData._blzRimed = true;
      o.material = o.material.clone();
      o.material.color.lerp(new THREE.Color(0xdfe9f2), 0.72);
      if (o.material.emissive) o.material.emissive.setHex(0x0a0e14);
    });
  }

  /* ---- THE WINDCHILL CLOCK ---------------------------------------------- */
  let expIdx = 0;                // staggered exposure refresh (4 Hz-ish/actor)
  function tickCold(dt) {
    const surv = CBZ.surv; if (!surv) return;
    const actors = surv.actors();
    S.actorsN = actors.length;
    let exposed = 0, lee = 0, roofed = 0, coldSum = 0, coldMax = 0;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      // exposure is a few ray tests against the building list — refresh each
      // actor's cached value every ~15 ticks, staggered, not every frame
      if (a._blzExp == null || ((i + expIdx) % 15) === 0) {
        a._blzExp = exposureAt(a.pos.x, a.pos.z, a.pos.y);
      }
      const E = a._blzExp;
      if (E <= 0.02) roofed++;
      else if (E < 0.5) lee++;
      else exposed++;
      let cold = a._blzCold || 0;
      if (E <= 0.02) {
        cold -= dt * WARM_RATE;                 // a roof is warmth
      } else {
        const moving = (a.speed || 0) > 1.6;
        cold += dt * CHILL_RATE * (0.85 + S.intensity) * E * (moving ? MOVE_MULT : 1);
      }
      cold = clamp01(cold);
      a._blzCold = cold;
      coldSum += cold; if (cold > coldMax) coldMax = cold;
      if (cold > COLD_ONSET) {
        const dmg = HYPO_DPS * (0.85 + S.intensity) * ((cold - COLD_ONSET) / (1 - COLD_ONSET)) * dt;
        A.hypoDamage += dmg;
        const wasBot = !a.isPlayer;
        surv.hurt(a, dmg);
        if (wasBot && a.dead) { A.frozen++; a._blzFrozen = true; rime(a); }
      }
    }
    expIdx = (expIdx + 1) % 15;
    S.exposed = exposed; S.lee = lee; S.roofed = roofed;
    S.coldSum = coldSum; S.coldMax = coldMax;
  }

  /* ---- THE FOOTING: deep snow holds a leg, ice lets it go ----------------
     The player's pace and grip are read by systems/physics.js (_snowDrag,
     _grip), a survivor's pace by entities/survivorbot.js (_snowDrag). Going
     over is earned: speed on ice, and a turn on it, fill a slip that standing
     still empties; the first half of it is a skid you can hear and correct. */
  let footIdx = 0, slip = 0, skidT = 0, fellAt = -9, lastFall = -9;
  const dragOf = (d) => 1 / (1 + Math.max(0, d - 0.12) * 1.55);
  function tickFooting(dt) {
    const P = pack(), pl = player();
    if (!P) return;
    if (pl && pl.pos) {
      const foot = !pl.dead && pl.grounded !== false && !pl.driving && !pl._aircraft && !pl._swim && !roofedAt(pl.pos.x, pl.pos.z, pl.pos.y) && pl.pos.y - ground(pl.pos.x, pl.pos.z) < 0.6;
      const d = foot ? P.depthAt(pl.pos.x, pl.pos.z) : 0, ice = foot ? P.iceAt(pl.pos.x, pl.pos.z) : 0;
      const want = dragOf(d);
      pl._snowDrag = (pl._snowDrag || 1) + (want - (pl._snowDrag || 1)) * Math.min(1, dt * 7);
      pl._grip = 1 - 0.88 * ice;
      const v = Math.hypot(pl._velX || 0, pl._velZ || 0);
      if (ice > 0.35 && v > 2.6) {
        // what the feet are being asked to do that the ice will not
        const pull = Math.hypot((pl.moveX || 0) - (pl._velX || 0), (pl.moveZ || 0) - (pl._velZ || 0));
        slip += dt * ice * ((v - 2.6) * 0.16 + pull * 0.13);
      } else slip = Math.max(0, slip - dt * 1.6);
      skidT -= dt;
      if (slip > 0.42 && skidT <= 0) { skidT = 0.55; if (CBZ.sfx) CBZ.sfx("wet_sole", { volume: 0.7 }); voice("icecrack", pl.pos.x, pl.pos.z, { gain: 0.25 }); }
      if (slip > 1 && S.t - fellAt > 2.5) {
        slip = 0; fellAt = S.t; A.slips++;
        const a = playerActor();
        if (a && CBZ.body && CBZ.body.hit) CBZ.body.hit(a, { dir: { x: pl._velX || 0, z: pl._velZ || 1e-3 }, force: 3 + v * 0.5, knockdown: 0.9 });
        if (CBZ.sfx) CBZ.sfx("thud", { volume: 0.6 });
      }
    }
    const B = CBZ.bots || [];
    for (let i = footIdx; i < B.length; i += 12) {
      const b = B[i]; if (!b || b.dead || !b.pos) continue;
      const lifted = (b._lift || 0) > 0.3 || roofedAt(b.pos.x, b.pos.z, b.pos.y), d = lifted ? 0 : P.depthAt(b.pos.x, b.pos.z);
      b._snowDrag = dragOf(d);
      if (lifted || !S.live || (b.speed || 0) < 2.6 || S.t - lastFall < 0.9) continue;
      const ice = P.iceAt(b.pos.x, b.pos.z);
      if (ice > 0.4 && !(CBZ.body && CBZ.body.busy && CBZ.body.busy(b)) && roll(i + 1, Math.floor(S.t * 5)) < 0.05 + 0.05 * (b.speed - 2.6)) {
        lastFall = S.t; A.slips++;
        const y = b.group.rotation.y;
        if (CBZ.body && CBZ.body.hit) CBZ.body.hit(b, { dir: { x: Math.sin(y), z: Math.cos(y) }, force: 4 + b.speed * 0.5, knockdown: 1.1 });
        if (CBZ.sfxAt) CBZ.sfxAt("thud", b.pos.x, b.pos.z, { volume: 0.5 });
      }
    }
    footIdx = (footIdx + 1) % 12;
  }
  function footingOff() {
    const pl = player(); if (pl) { pl._snowDrag = 1; pl._grip = 1; }
    const B = CBZ.bots || []; for (let i = 0; i < B.length; i++) if (B[i]._snowDrag) B[i]._snowDrag = 1;
    slip = 0;
  }

  /* ---- BREATH: the first thing a cold snap shows you ---------------------- */
  let breathIdx = 0, playerBreath = 1;
  function breathe(x, y, z, fx, fz, hard) {
    if (!CBZ.gpuParticles) return;
    CBZ.gpuParticles.emit("dust", { x: x + fx * 0.16, y: y, z: z + fz * 0.16, n: 2, r: 0.03, vx: fx * (0.5 + 0.5 * hard) + S.wx * 0.4, vz: fz * (0.5 + 0.5 * hard) + S.wz * 0.4, vy: 0.10, vr: 0.12,
      life: 1.0 + 0.4 * hard, size: 0.05, grow: 0.34, color: 0xf4f8ff, wet: true, op: 0.13 + 0.07 * hard, drag: 2.6, buoy: 0.35, turb: 0.35 });
  }
  function tickBreath(dt, k) {
    if (k < 0.15) return;
    const pl = player(), c = CBZ.camera && CBZ.camera.position; if (!pl || !c) return;
    playerBreath -= dt * (1 + (pl.speed || 0) * 0.22);
    if (playerBreath <= 0 && !pl.dead && !pl.driving) {
      playerBreath = 2.3;
      const g = CBZ.playerChar && CBZ.playerChar.group, y = g ? g.rotation.y : 0;
      breathe(pl.pos.x, pl.pos.y + (pl.crouch ? 1.05 : 1.56), pl.pos.z, Math.sin(y), Math.cos(y), Math.min(1, (pl.speed || 0) / 6));
    }
    const B = CBZ.bots || []; if (!B.length) return;
    // six a frame: everybody near enough to be seen breathing gets a turn
    for (let n = 0; n < 6; n++) {
      breathIdx = (breathIdx + 1) % B.length;
      const b = B[breathIdx]; if (!b || b.dead || b.swim || !b.group) continue;
      const dx = b.pos.x - c.x, dz = b.pos.z - c.z; if (dx * dx + dz * dz > 26 * 26 || (b._blzBr || 0) > S.clock) continue;
      const hard = Math.min(1, (b.speed || 0) / 5);
      b._blzBr = S.clock + 2.6 - 1.2 * hard + 0.5 * roll(breathIdx, 3);
      breathe(b.pos.x, b.pos.y + 1.55, b.pos.z, Math.sin(b.group.rotation.y), Math.cos(b.group.rotation.y), hard);
    }
  }

  /* ---- THE RIDGES SMOKE: every gust tears powder off the roofs ------------ */
  let plumeCd = 0, plumeIdx = 0;
  function tickPlumes(dt) {
    plumeCd -= dt;
    if (S.gust < 0.55 || plumeCd > 0 || driftK < 0.2) return;
    plumeCd = 0.09;
    const Ar = arena(), P = pack(), c = CBZ.camera && CBZ.camera.position; if (!Ar || !P || !c) return;
    const F = Ar.fragile || []; if (!F.length) return;
    for (let n = 0; n < 14; n++) {
      plumeIdx = (plumeIdx + 1) % F.length;
      const b = F[plumeIdx]; if (b.fallen || b.h < 3 || b.h > 26) continue;
      const dx = b.x - c.x, dz = b.z - c.z; if (dx * dx + dz * dz > 58 * 58) continue;
      const v = (Math.random() - 0.5) * 2, across = (Math.abs(S.wz) * b.w + Math.abs(S.wx) * b.d) / 2, along = (Math.abs(S.wx) * b.w + Math.abs(S.wz) * b.d) / 2;
      P.puff(b.x + S.wx * along * 0.8 - S.wz * across * v, (b.roofY != null ? b.roofY : ground(b.x, b.z) + b.h) + 0.4, b.z + S.wz * along * 0.8 + S.wx * across * v, 3, 0.8,
        { vx: S.wx * S.wind * 0.55, vz: S.wz * S.wind * 0.55, vy: 0.5, vr: 1, life: 2.2, size: 0.5, grow: 3.2, op: 0.20 + 0.12 * S.gust, buoy: -0.9, ground: ground(b.x, b.z) });
      return;
    }
  }

  /* ---- THE DOORS: a drift against a door holds it shut ---------------------
     The island's street doors (world/disaster_arena.js) swing out for whoever
     leaves. With snow banked on the step the leaf gives a hand's width and
     stops: whoever is inside puts a shoulder to it until the bank gives, and
     the step is clear for everybody after. In from the street always works. */
  let doorCd = 0, pushT = 0;
  const _dp = { x: 0, z: 0 };
  function doorPoint(D, lx, lz, out) {                  // a point in the doorway's own frame, in the world
    const g = D.g, co = Math.cos(g.rotation.y), si = Math.sin(g.rotation.y);
    out.x = g.position.x + lx * co + lz * si; out.z = g.position.z - lx * si + lz * co;
    return out;
  }
  function tickDoors(dt) {
    const DO = CBZ._islandDoors, P = pack(), pl = player();
    if (!DO || !P || !pl || !pl.pos) return;
    doorCd -= dt;
    if (doorCd <= 0) {
      doorCd = 0.6;
      for (let i = 0; i < DO.length; i++) {
        const D = DO[i]; if (!D || !D.g || !D.leaves || D.jamNo === stormNo) continue;
        const dx = D.g.position.x - pl.pos.x, dz = D.g.position.z - pl.pos.z; if (dx * dx + dz * dz > 60 * 60) continue;
        if (Math.abs(D.leaves[0].a) > 0.12 || Math.abs(D.g.rotation.x) + Math.abs(D.g.rotation.z) > 0.02) continue;      // standing open, or the house is going over
        doorPoint(D, 0, D.zc - 0.75, _dp);
        const d = P.depthAt(_dp.x, _dp.z); if (d < 0.36) continue;
        D.jamNo = stormNo; D.jam = D.jam0 = Math.min(2.6, 0.5 + (d - 0.3) * 2.4); A.doorsJammed++;
      }
    }
    // your shoulder on it
    pushT -= dt;
    for (let i = 0; i < DO.length; i++) {
      const D = DO[i]; if (!D || !(D.jam > 0)) continue;
      const g = D.g, wx = pl.pos.x - g.position.x, wz = pl.pos.z - g.position.z; if (wx * wx + wz * wz > 900 || pl.dead) continue;
      const co = Math.cos(g.rotation.y), si = Math.sin(g.rotation.y), lx = wx * co - wz * si, lz = wx * si + wz * co - D.zc;
      if (Math.abs(lx) > D.w / 2 + 0.25 || lz < 0.04 || lz > 0.62 || Math.abs(D.leaves[0].a) > 0.5 || Math.abs(pl.pos.y - g.position.y) > 2) continue;
      const out = -((pl.moveX || 0) * si + (pl.moveZ || 0) * co);                     // how hard he goes at the street
      if (out < 0.3) continue;
      // the leaf holds him
      pl.pos.x += (0.62 - lz) * si; pl.pos.z += (0.62 - lz) * co;
      const vn = (pl._velX || 0) * si + (pl._velZ || 0) * co; if (vn < 0) { pl._velX -= vn * si; pl._velZ -= vn * co; }
      D.jam -= dt * (pl.sprint ? 1.5 : 1);
      if (pushT <= 0) {
        pushT = 0.42;
        doorPoint(D, 0, D.zc - 0.5, _dp);
        if (CBZ.sfx) CBZ.sfx("thud", { volume: 0.5 }); voice("creak", _dp.x, _dp.z, { gain: 0.5, dur: 0.4 });
        P.puff(_dp.x, pl.pos.y + 0.7, _dp.z, 4, 0.5, { vy: 0.8 });
        if (CBZ.shake) CBZ.shake(0.06);
      }
      break;
    }
    for (let i = 0; i < DO.length; i++) {
      const D = DO[i]; if (!D || !(D.jam0 > 0)) continue;
      if (D.jam > 0) {
        if (!(D.t > 0.6)) continue;
        // shoved in from the street: the bank comes in over the sill with him
        D.jam = D.jam0 = 0; doorPoint(D, 0, D.zc + 0.4, _dp);
        P.puff(_dp.x, D.g.position.y + 0.5, _dp.z, 8, 0.6, { vy: 0.6, vr: 1.2 }); voice("slide", _dp.x, _dp.z, { gain: 0.25 });
        continue;
      }
      // it gives: the bank goes with the leaf, and the step is open
      D.jam = D.jam0 = 0; A.doorsFreed++;
      for (let k = -2; k <= 2; k++) { doorPoint(D, k * 0.45, D.zc - 0.55, _dp); P.stamp(_dp.x, _dp.z, 0.6, -0.6); doorPoint(D, k * 0.5, D.zc - 1.7, _dp); P.stamp(_dp.x, _dp.z, 0.5, 0.16); }
      doorPoint(D, 0, D.zc - 0.6, _dp);
      P.puff(_dp.x, ground(_dp.x, _dp.z) + 0.5, _dp.z, 14, 0.9, { vy: 1.4, vr: 2 });
      voice("slide", _dp.x, _dp.z, { gain: 0.5 });
      D.t = -1.5; D.shove = false;
    }
  }
  function doorsOff() { const DO = CBZ._islandDoors; if (DO) for (let i = 0; i < DO.length; i++) if (DO[i]) { DO[i].jam = DO[i].jam0 = 0; } }

  /* ---- THE EAVES: a roof lets its snow go ----------------------------------
     It says so first. The timber takes up, a curtain of powder sifts off one
     eave for a second and a half, and then the whole of it comes down in one
     piece along that wall: anybody still under it is on his back beneath it,
     and the bank it makes is there until the thaw. */
  const slides = [], CLODS = 44;
  let clods = null;
  function clodPool() {
    if (clods) return clods;
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.36 * roll(Math.round(p.getX(i) * 9) + 3, Math.round(p.getY(i) * 9 + p.getZ(i) * 31)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.62, p.getZ(i) * k); }
    g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xdfe8f2 }), CLODS);
    m.name = "snow-clods"; m.frustumCulled = false; m.count = 0; m.castShadow = true;
    if (m.instanceMatrix.setUsage) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    clods = { m, n: 0, d: new Float32Array(CLODS * 9), live: 0 };      // x y z vx vy vz size turn state
    return clods;
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "blizzard", order: 60, ready: function () { return !!CBZ.warmStandIn && !!CBZ.game && CBZ.game.mode === "survival"; }, make: function () { return [CBZ.warmStandIn(clodPool().m.material, "n", "i")]; } });
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
  function throwClod(x, y, z, vx, vy, vz, size) {
    const C = clodPool(), Ar = arena(); if (!Ar) return;
    if (!C.m.parent) Ar.root.add(C.m);
    const i = C.n % CLODS, o = i * 9, d = C.d; C.n++;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = size; d[o + 7] = Math.random() * 6; d[o + 8] = 1;
    C.live = 1;
  }
  function stepClods(dt) {
    const C = clods; if (!C || !C.live) return;
    const d = C.d, n = Math.min(C.n, CLODS), P = pack(); let any = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 9;
      if (d[o + 8] === 1) {
        d[o + 4] -= 9.8 * dt; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; d[o + 7] += dt * 4;
        const gy = ground(d[o], d[o + 2]) + 0.1;
        if (d[o + 1] <= gy) {                                          // it bursts, and what is left of it lies there
          d[o + 1] = gy + d[o + 6] * 0.2; d[o + 8] = 2; d[o + 6] *= 0.7;
          if (P) { P.puff(d[o], gy + 0.2, d[o + 2], 3, 0.5, { vy: 1.0, vr: 1.8, size: 0.3, grow: 1.6 }); P.stamp(d[o], d[o + 2], 0.7, 0.4); }
        }
        any = 1;
      } else if (d[o + 8] === 2) { any = 1; if (driftK < 0.25) d[o + 6] = Math.max(0, d[o + 6] - dt * 0.12); if (d[o + 6] <= 0.02) d[o + 8] = 0; }
      const s = d[o + 8] ? d[o + 6] : 0;
      _e.set(d[o + 7], d[o + 7] * 0.7, i); _m.compose(_v.set(d[o], d[o + 1], d[o + 2]), _q.setFromEuler(_e), _s.set(s, s, s)); C.m.setMatrixAt(i, _m);
    }
    C.m.count = n; C.m.instanceMatrix.needsUpdate = true; C.live = any;
    if (!any) { C.m.count = 0; C.n = 0; }
  }
  // the wall somebody is standing under, near you first
  function pickEave() {
    const Ar = arena(), pl = player(); if (!Ar || !pl || !pl.pos) return null;
    const F = Ar.fragile || []; let best = null, bs = 0;
    const near = [pl.pos]; const B = CBZ.bots || [];
    for (let i = 0; i < B.length; i++) { const b = B[i]; if (b && !b.dead && Math.hypot(b.pos.x - pl.pos.x, b.pos.z - pl.pos.z) < 55) near.push(b.pos); }
    for (let i = 0; i < F.length; i++) {
      const b = F[i]; if (b.fallen || b.h < 3 || b.h > 11 || b._blzSlid === stormNo) continue;
      const pd = Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z); if (pd > 60) continue;
      for (let s = 0; s < 4; s++) {
        const nx = s === 0 ? 1 : s === 1 ? -1 : 0, nz = s === 2 ? 1 : s === 3 ? -1 : 0, half = nx ? b.d / 2 : b.w / 2, off = nx ? b.w / 2 : b.d / 2;
        let k = 0;
        for (let j = 0; j < near.length; j++) {
          const lx = near[j].x - b.x, lz = near[j].z - b.z, out = lx * nx + lz * nz - off, al = Math.abs(nx ? lz : lx);
          if (out > 0 && out < 2.4 && al < half) k += j === 0 ? 1.6 : 1;
        }
        // nobody there: the one you are likeliest to be looking at, and only sometimes
        const sc = (k || 0.12) * (1 - pd / 80) * (0.85 + 0.3 * roll(i, s)) * (b.roofAccess === false ? 1.3 : 1);
        if (sc > bs) { bs = sc; best = { b, nx, nz, half, off, gy: ground(b.x + nx * (off + 1), b.z + nz * (off + 1)), top: b.roofY != null ? b.roofY : ground(b.x, b.z) + b.h, t: 0, fell: false }; }
      }
    }
    return best;
  }
  function slideAt(E, u, out, o) { o.x = E.b.x + E.nx * (E.off + out) + (E.nx ? 0 : u); o.z = E.b.z + E.nz * (E.off + out) + (E.nx ? u : 0); return o; }
  function tickSlides(dt) {
    const P = pack();
    for (let i = slides.length - 1; i >= 0; i--) {
      const E = slides[i], was = E.t; E.t += dt;
      if (E.b.fallen || !P) { slides.splice(i, 1); continue; }
      if (E.t < 1.5) {                                                // it takes up, and sifts
        if (was === 0) { voice("creak", E.b.x + E.nx * E.off, E.b.z + E.nz * E.off, { y: E.top, gain: 1.1, dur: 1.4 }); }
        if (Math.random() < dt * 22) { slideAt(E, (Math.random() * 2 - 1) * E.half, 0.25, _dp); P.puff(_dp.x, E.top - 0.1, _dp.z, 2, 0.3, { vy: -1.6, vr: 0.4, vx: E.nx * 0.5, vz: E.nz * 0.5, life: 1.8, size: 0.14, grow: 0.7, op: 0.32, buoy: -2.4, ground: E.gy }); }
        continue;
      }
      if (!E.fell) {
        E.fell = true; A.slides++;
        const n = Math.min(16, 5 + Math.round(E.half * 1.6));
        for (let k = 0; k < n; k++) {
          slideAt(E, ((k + 0.5) / n * 2 - 1) * E.half * 0.94, 0.4, _dp);
          throwClod(_dp.x, E.top + Math.random() * 0.4, _dp.z, E.nx * (0.8 + Math.random() * 1.2), -0.5, E.nz * (0.8 + Math.random() * 1.2), 0.32 + Math.random() * 0.34);
          P.puff(_dp.x, E.top - 0.4, _dp.z, 4, 0.5, { vx: E.nx * 1.4, vz: E.nz * 1.4, vy: -4.5, vr: 1, life: 1.7, size: 0.5, grow: 1.9, op: 0.5, buoy: -4, drag: 0.6, ground: E.gy });
        }
        voice("slide", E.b.x + E.nx * E.off, E.b.z + E.nz * E.off, { gain: 1.3 });
        E.hit = Math.sqrt(2 * Math.max(1, E.top - E.gy - 1) / 9.8);
      }
      if (was < 1.5 + E.hit && E.t >= 1.5 + E.hit) {                  // on the ground, and on them
        const n = Math.ceil(E.half * 2 / 0.7);
        for (let k = 0; k <= n; k++) { slideAt(E, (k / n * 2 - 1) * E.half * 0.96, 0.75, _dp); P.stamp(_dp.x, _dp.z, 1.0, 0.5 + 0.15 * roll(k, 7)); slideAt(E, (k / n * 2 - 1) * E.half * 0.9, 1.6, _dp); P.stamp(_dp.x, _dp.z, 0.7, 0.26); }
        if (CBZ.shake) { const pl = player(), d = pl && pl.pos ? Math.hypot(pl.pos.x - E.b.x, pl.pos.z - E.b.z) : 99; if (d < 30) CBZ.shake(0.22 * (1 - d / 30)); }
        let buriedNow = 0;
        const hit = function (a) {
          const lx = a.pos.x - E.b.x, lz = a.pos.z - E.b.z, out = lx * E.nx + lz * E.nz - E.off, al = Math.abs(E.nx ? lz : lx);
          if (out < -0.1 || out > 2.0 || al > E.half + 0.2 || a.pos.y > E.gy + 1.6) return;
          A.struckBySnow++;
          if (CBZ.body && CBZ.body.hit) CBZ.body.hit(a, { dir: { x: E.nx, z: E.nz }, force: 3.5, knockdown: 1.9 });
          CBZ.surv.hurt(a, 9 + Math.min(9, (E.top - E.gy) * 1.1), { cause: "buried when a roof let its snow go", dir: { x: E.nx, z: E.nz } });
          a._blzCold = clamp01((a._blzCold || 0) + 0.15);
          // whoever was in the middle of it is under it (entities/survivorlife.js: somebody has to dig)
          if (!a.isPlayer && !a.dead && out < 1.4 && buriedNow < 2 && roll(al * 7, 31) < 0.6 && CBZ.survLife && CBZ.survLife.bury && CBZ.survLife.bury(a, E.nx, E.nz)) buriedNow++;
          if (a.isPlayer && CBZ.sfx) CBZ.sfx("thud", { volume: 0.8 });
        };
        CBZ.surv.forEachActor(hit);
      }
      if (E.t > 1.5 + E.hit + 0.2) slides.splice(i, 1);
    }
  }

  /* ---- THE LOAD: one wide low roof that will not carry it ------------------
     Late in a hard storm. It talks for four seconds (the creaks come faster,
     snow sifts from all four eaves, the plaster falls inside), then it fails
     through the island's one structural ledger. */
  let load = null;
  function pickLoad() {
    const Ar = arena(), pl = player(); if (!Ar || !pl || !pl.pos) return null;
    const F = Ar.fragile || []; let best = null, bs = 0;
    for (let i = 0; i < F.length; i++) {
      const b = F[i]; if (b.fallen || b.h > 8.5 || b.h < 2.8 || b.station) continue;
      const pd = Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z); if (pd < 6 || pd > 70) continue;
      const sc = Math.min(b.w, b.d) * (0.8 + 0.4 * roll(i, 11)) * (b.roofAccess === false ? 0.5 : 1) * (1 - pd / 140);
      if (sc > bs) { bs = sc; best = b; }
    }
    return best && Math.min(best.w, best.d) >= 8 ? { b: best, t: 0, cd: 0 } : null;
  }
  function tickLoad(dt) {
    if (!load) return;
    const L = load, b = L.b, P = pack(); if (b.fallen || !P) { load = null; return; }
    L.t += dt; L.cd -= dt;
    const top = b.roofY != null ? b.roofY : ground(b.x, b.z) + b.h;
    if (L.cd <= 0) {
      L.cd = Math.max(0.28, 0.95 - L.t * 0.19);
      voice("creak", b.x, b.z, { y: top, gain: 1.2 + L.t * 0.12, dur: 0.5 + 0.3 * Math.random() });
      const s = Math.random() * 4 | 0, u = Math.random() * 2 - 1, nx = s === 0 ? 1 : s === 1 ? -1 : 0, nz = s === 2 ? 1 : s === 3 ? -1 : 0;
      P.puff(b.x + nx * (b.w / 2 + 0.3) + (nx ? 0 : u * b.w / 2), top - 0.1, b.z + nz * (b.d / 2 + 0.3) + (nx ? u * b.d / 2 : 0), 5, 0.6, { vy: -1.5, life: 2, buoy: -2, op: 0.4 });
      // under it the ceiling comes away in crumbs
      P.puff(b.x + (Math.random() - 0.5) * b.w * 0.6, top - 0.6, b.z + (Math.random() - 0.5) * b.d * 0.6, 3, 0.5, { vy: -1, vx: 0, vz: 0, life: 1.6, color: 0xcfc8bc, op: 0.35, buoy: -1.6 });
    }
    if (L.t > 4) {
      load = null; A.roofsLoaded++;
      for (let k = 0; k < 7; k++) P.puff(b.x + (Math.random() - 0.5) * b.w, top + 0.4, b.z + (Math.random() - 0.5) * b.d, 5, 1.4, { vy: 1.5, vr: 3, size: 0.9, grow: 3.4, life: 2.6 });
      voice("slide", b.x, b.z, { gain: 1.5 });
      if (CBZ.disasters && CBZ.disasters.hit) CBZ.disasters.hit(b, 1.15, { kind: "snowload" });
    }
  }

  /* ---- THE LINES: ice as thick as an arm ------------------------------------ */
  function lineDown() {
    const Q = CBZ.quake, pl = player(); if (!Q || !Q.poleNear || !Q.dropLine || !pl || !pl.pos) return;
    const p = Q.poleNear(pl.pos.x + S.wx * 14, pl.pos.z + S.wz * 14, 70);
    if (!p || Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z) < 11) return;         // never on top of you
    // live until the breaker finds it, a dozen seconds later, and the district goes dark
    const rec = Q.dropLine({ pole: p, liveFor: 13 }); if (!rec) return;
    A.linesDown++;
    voice("snap", p.x, p.z, { gain: 1.3 }); voice("creak", p.x, p.z, { gain: 1.3, dur: 1 });
    if (CBZ.gpuParticles) CBZ.gpuParticles.emit("spark", { x: p.x, y: p.y + 8.4, z: p.z, n: 26, r: 0.3, vr: 6, vy: 1 });
    if (CBZ.hurricane && CBZ.hurricane.cutPower) CBZ.hurricane.cutPower(p.x, p.z);
  }

  /* ---- THE STORM TICK (called by the def's active()) -------------------- */
  // deterministic gust cycle: peaks near t ≈ 3.6, 11.2, 18.7 s
  function gustAt(t) { return 0.5 + 0.5 * Math.sin(0.83 * t - 1.4); }
  let plan = [];

  function begin(wx, wz, ctx) {
    if (!on()) return;
    clear();
    const m = Math.hypot(wx, wz) || 1;
    S.wx = wx / m; S.wz = wz / m;
    S.intensity = ctx ? ctx.intensity : 0.2;
    S.t = 0; S.live = false; meltSecs = MELT_SECS; stormNo++;
    for (const k in A) A[k] = 0;
    if (CBZ.snowpack) CBZ.snowpack.begin(S.wx, S.wz);
  }
  // the cold comes ahead of the snow: breath in the air, a skin of it on the grass
  function warn(dt, k) {
    if (!on()) return;
    S.clock += dt; S.gust = 0.3 * k;
    driftK = Math.max(driftK, 0.16 * k * k);
    if (CBZ.snowpack) CBZ.snowpack.set(driftK, S.gust, true);
    if (CBZ.weatherPlaster) CBZ.weatherPlaster(S.wx, S.wz, 0);
    tickBreath(dt, k * 0.8);
  }

  function storm(dt, ctx) {
    if (!on()) return;
    if (!S.live) {                                                    // what this storm will do, and when
      const I = ctx.intensity, T = ctx.activeSecs || 24;
      plan = [{ t: T * 0.30, k: "slide" }, { t: T * 0.55, k: "slide" }, { t: T * 0.78, k: "slide" }, { t: T * (0.42 + 0.1 * roll(1, 5)), k: "line" }];
      if (I > 0.45) plan.push({ t: T * 0.70, k: "line" });
      if (I > 0.35) plan.push({ t: T * 0.62, k: "load" });
    }
    S.live = true;
    S.t += dt; S.clock += dt;
    S.intensity = ctx.intensity;
    const gust = gustAt(S.t);
    S.gust = gust;
    const p = Math.min(1, S.t / Math.max(1, ctx.activeSecs));

    // visibility BREATHES: ~95 m in the lulls, ~30 m in the gusts, where the
    // far kerb is a shape, then nothing. The white is in the AIR (streaming
    // flakes, banks of spindrift: systems/weather.js), so the fog itself is
    // the blue-grey of a storm afternoon, not a blank page.
    const gk = gust * (0.8 + 0.4 * ctx.intensity);
    S.vis = 96 - 66 * Math.min(1, gk);
    S.wind = (14 + 8 * ctx.intensity) * (0.65 + 0.55 * gust);

    ctx.env.fog = 0xb4c1cd;
    ctx.env.fogNear = 2 + 8 * (1 - gust);
    ctx.env.fogFar = S.vis;
    ctx.env.sunInt = 0.34 - 0.16 * gust;
    ctx.env.sunColor = 0xd4e2f6;
    ctx.env.hemiInt = 0.86; ctx.env.hemiColor = 0xc6d5e6;
    ctx.env.deckDark = 0.12; ctx.env.gS = -0.30; ctx.env.gB = 0.04; ctx.env.gR = -0.03;

    if (CBZ.CONFIG.SURV_SHARED_WEATHER !== false && CBZ.weatherDrive) {
      CBZ.weatherDrive({
        rain: 0, snow: 1, wind: S.wind, windDir: { x: S.wx, z: S.wz },
        fog: 0.9, fogColor: 0xb4c1cd, deck: 1,
        // the whole island is white by the middle of it; the depth goes on
        // coming to the end
        cover: Math.min(1, 0.30 + 0.72 * ease(0, 0.42, p)), coverRate: 0.16,
      }, 0.6);
    }

    // the drifts grow with the storm; a late-round blizzard piles them higher
    const target = (0.16 + 0.84 * ease(0, 0.82, p)) * (0.72 + 0.28 * ctx.intensity);
    driftK += (target - driftK) * Math.min(1, dt * 1.4);
    if (CBZ.snowpack) CBZ.snowpack.set(driftK, gust, true);
    if (CBZ.weatherPlaster) CBZ.weatherPlaster(S.wx, S.wz, ease(0.05, 0.75, p));

    for (let i = plan.length - 1; i >= 0; i--) {
      if (S.t < plan[i].t) continue;
      const k = plan[i].k; plan.splice(i, 1);
      if (k === "slide") { const E = pickEave(); if (E) { E.b._blzSlid = stormNo; slides.push(E); } }
      else if (k === "line") lineDown();
      else if (k === "load" && !load) load = pickLoad();
    }
    tickCold(dt);
    tickPlumes(dt);
    tickBreath(dt, 1);
  }

  function end() {
    S.live = false; plan.length = 0; load = null;
    // drifts and mounds stay — the melt ticker below takes them out,
    // alongside systems/weather.js melting the ground cover
  }

  /* ---- BOT STEERING: the crowd converges on the lee faces --------------- */
  function threat(x, z) {
    if (!on()) return 0.25;
    if (roofedAt(x, z)) return 0.05;
    if (windbreakAt(x, z) > 0.5) return 0.1;   // holding on — stay put
    return 0.5;                                // the open is a countdown
  }
  function safeDir(x, z) {
    if (!on()) return null;
    const Ar = arena(); if (!Ar) return null;
    const frag = Ar.fragile || [];
    let best = null, bd = 1e9;
    for (let i = 0; i < frag.length; i++) {
      const b = frag[i];
      if (b.fallen || b.h < 3) continue;
      const along = (Math.abs(S.wx) * b.w + Math.abs(S.wz) * b.d) / 2;
      const lx = b.x + S.wx * (along + 2.2), lz = b.z + S.wz * (along + 2.2);
      const dx = lx - x, dz = lz - z, d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = { x: dx, z: dz }; }
    }
    if (!best || bd < 2.2 * 2.2 || bd > 90 * 90) return null;
    const m = Math.hypot(best.x, best.z) || 1;
    return { x: best.x / m, z: best.z / m };
  }

  /* ---- MELT + MODE HYGIENE ----------------------------------------------
     After the all-clear the pack goes down over the calm (settle) and the
     street is left wet; leaving survival takes every trace with it. */
  CBZ.onUpdate(27.7, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "survival") {
      if (driftK > 0 || mounds.length || slides.length) clear();
      return;
    }
    if (!on() || !(driftK > 0)) return;
    if (!S.live) {
      // (S.t 0: the storm has not broken yet. Cut short without a calm, it still melts)
      if (S.melting || S.t > 0) {
        S.clock += dt;
        driftK = Math.max(0, driftK - dt / meltSecs);
        S.gust = Math.max(0, S.gust - dt * 0.5);
        if (CBZ.snowpack) CBZ.snowpack.set(driftK, S.gust, false);
        if (CBZ.weatherPlaster) CBZ.weatherPlaster(S.wx, S.wz, ease(0.1, 0.6, driftK));
        tickBreath(dt, driftK);
        // the thaw lets go of the eaves too
        if (driftK > 0.25 && !slides.length && S.thaw > 0 && (S.thaw -= dt) <= 0) { const E = pickEave(); if (E && E.b._blzSlid !== stormNo) { E.b._blzSlid = stormNo; slides.push(E); } }
        if (driftK <= 0.001) { clear(); return; }
      }
    }
    tickMounds(dt); tickFooting(dt); tickDoors(dt); tickSlides(dt); tickLoad(dt); stepClods(dt);
  });
  function clear() {
    driftK = 0; S.live = false; S.melting = false; S.gust = 0; plan.length = 0; load = null; slides.length = 0;
    for (let i = 0; i < mounds.length; i++) mounds[i].bot._blzMound = false;
    mounds.length = 0;
    footingOff(); doorsOff();
    if (clods) { clods.n = 0; clods.live = 0; clods.m.count = 0; if (clods.m.parent) clods.m.parent.remove(clods.m); }
    if (CBZ.snowpack) CBZ.snowpack.clear();
    if (CBZ.weatherPlaster) CBZ.weatherPlaster(S.wx, S.wz, 0);
  }
  if (CBZ.bootComplete && CBZ.updaters && CBZ.updaters.sort) {
    CBZ.updaters.sort(function (a, b) { return a.order - b.order; });
  }

  /* ---- THE RATCHET ------------------------------------------------------ */
  CBZ.blizzardAudit = function () {
    const st = CBZ.snowpack ? CBZ.snowpack.stats() : {};
    return {
      v2: on(), live: S.live, t: +S.t.toFixed(2),
      gust: +S.gust.toFixed(3), visM: +S.vis.toFixed(1), windMs: +S.wind.toFixed(1),
      snowCover: CBZ.weather ? +(CBZ.weather.snowCover || 0).toFixed(3) : 0,
      drifts: driftK > 0.02 ? st.obstacles || 0 : 0, driftMaxH: +(1.25 * driftK).toFixed(2), driftK: +driftK.toFixed(3), pack: st,
      slips: A.slips, slides: A.slides, struckBySnow: A.struckBySnow, linesDown: A.linesDown, roofsLoaded: A.roofsLoaded, doorsJammed: A.doorsJammed, doorsFreed: A.doorsFreed,
      mounds: mounds.length, buried: A.buried,
      frozen: A.frozen, hypoDamage: +A.hypoDamage.toFixed(1),
      exposed: S.exposed, inLee: S.lee, roofed: S.roofed,
      coldAvg: S.actorsN ? +(S.coldSum / S.actorsN).toFixed(3) : 0,
      coldMax: +S.coldMax.toFixed(3),
    };
  };

  // melt everything the storm left within `secs` (the calm between disasters)
  function settle(secs) {
    S.live = false; S.melting = driftK > 0; plan.length = 0; load = null;
    meltSecs = Math.max(0.5, Math.min(MELT_SECS, (+secs || 8) / Math.max(0.05, driftK)));
    S.thaw = 1.5;
  }
  CBZ.blizzard = {
    begin, warn, storm, end, threat, safeDir, settle, clear,
    busy: () => driftK > 0.02,
    windbreakAt, exposureAt, roofedAt,
    mounds: () => mounds,
    state: () => S,
    audit: () => CBZ.blizzardAudit(),
  };
})();
