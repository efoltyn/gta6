/* ============================================================
   systems/grapple.js — the survival player's hands, + body physics.

   The disaster mode's whole interaction set is physical and real, and it is
   CBZ.verbs' now (systems/verbs.js + verbs_strike.js), the same verbs every
   other game uses:
     • PUNCH  (LMB)        — CBZ.verbs.strike: a contact-resolved blow.
     • PUSH   (RMB)        — CBZ.verbs.shove: two palms to the chest; the
                             WORLD decides the rest (a wall, a rail, a ledge,
                             the water).
     • GRAB   (hold E)     — CBZ.verbs.grab (a collar grip), or a fireman
                             carry of somebody already down: take them out of
                             a flood / off a collapsing spot = SAVE them, then…
     • THROW  (LMB while holding) — CBZ.verbs.throw off the grip or the
                             shoulder (into the lava / off the cliff), or
     • RELEASE(let go of E) — set them down.

   It also owns the BODY PHYSICS that make every impact look real — for
   bots AND the player: directional knockback that slides + decays, and a
   directional KNOCKDOWN (you fall in the direction you were hit, then get
   back up; systems/bodyfall.js). A body that leaves the GROUND (a blast, a
   throw, a wave) is not posed here at all: step() hands it, with the speed it
   left at, to the one body solver (city/ragdoll.js CBZ.ragdollThrow).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const damp = CBZ.damp || function (c, t, r, dt) { return c + (t - c) * (1 - Math.exp(-r * dt)); };
  // "Exploding ragdoll" fix: the limb springs are integrated with explicit
  // Euler, which DIVERGES on clamped heavy frames (dt→0.10s under disaster
  // load) — angles blow past ±π and the body reads as limbs detaching. The
  // flag enables substepped integration + hard joint stops + impulse caps.
  // false restores the raw integrator byte-for-byte.
  if (CBZ.CONFIG.SURV_RAGDOLL_STABLE == null) CBZ.CONFIG.SURV_RAGDOLL_STABLE = true;
  // every root move in this file goes through THE ONE MOVER (systems/
  // bodymove.js CBZ.bodyMove): swept against the walker's colliders, slid
  // along what it meets, overlap cleared at half a metre
  const _bodySw = { hit: false, nx: 0, nz: 0, c: null, pushed: false, landed: false, y: 0, floor: 0 };
  const _flightO = { posture: "stand", radius: 0.3, feet: 0.1, height: 1.6, cars: false, clearRadius: 0.5, out: _bodySw };
  const _slideO = { posture: "down", radius: 0.3, baseY: 0, feet: 0.2, height: 1.7, cars: false, clearRadius: 0.5, out: _bodySw };
  const _corpseO = { posture: "down", radius: 0.3, baseY: 0, feet: 0.2, height: 0.6, reachX: 0, reachZ: 0, clearRadius: 0.5, out: _bodySw };
  const _standO = { posture: "stand", clearRadius: 0.38, out: _bodySw };
  // (sweep radius 0.3: a man's shoulders, so a shoved body still goes
  // through an open doorway it is driven at; clearRadius only clears overlap)
  function moveRoot(grp, dx, dy, dz, o) {
    if (CBZ.bodyMove) return CBZ.bodyMove(grp.position, dx, dy, dz, o);
    grp.position.x += dx; grp.position.y += dy; grp.position.z += dz;
    _bodySw.hit = _bodySw.pushed = false;
    return _bodySw;
  }
  function G() { return (CBZ.TUNE && CBZ.TUNE.gravity) || 22; }
  /* THE FLOOR A BODY IS OVER. CBZ.groundAt counts platforms (roofs, decks,
     stairs, walkways) where floorAt only knew terrain + carvings, so a body
     thrown off a roof used to "land" on the terrain UNDER the building, and a
     body shoved off a walkway never fell. fromY picks the surface near the
     body, not the topmost one over it. */
  function floorAt(x, z, fromY) {
    if (CBZ.groundAt) return CBZ.groundAt(x, z, fromY);
    return CBZ.floorAt ? CBZ.floorAt(x, z, fromY) : 0;
  }

  // ---- per-actor physical state (lazily attached). For the player adapter
  //      (a.isPlayer) the state lives on CBZ.player so physics.js can read it.
  function owner(a) { return a && a.isPlayer ? CBZ.player : a; }
  function phys(a) {
    const o = owner(a);
    return o._phys || (o._phys = {
      kx: 0, kz: 0,           // knockback velocity (decays)
      fl: 0, fdx: 0, fdz: 0,  // flinch timer + world hit direction
      air: false, vx: 0, vy: 0, vz: 0, spin: 0,  // thrown/flung tumble
      spinZ: 0,               // secondary tumble axis (euphoria windmill)
      down: 0, ddir: 0,       // knockdown timer + facing while down
      settle: 0,              // 0..1 how "asleep"/settled a downed body is
      shock: 0,               // 0..1 euphoria reaction energy (limb chaos), decays
      bounce: 0,              // remembers a landing impact for the next bounce
      rag: null,              // lazily-built per-limb ragdoll (angle + ang.vel)
      heldBy: null,
      flash: 0, flashSaved: -1, flashEi: 1,   // head-impact pop (legacy emissive)
      flashCol: -1,                           // resting diffuse hex (V2 blood-dark tint)
    });
  }
  // thrown, down or in somebody's hands at this moment (the record itself stays with whoever was once touched)
  function floored(a) { const p = a && owner(a)._phys; return !!(p && (p.air || p.down > 0 || p.heldBy)); }
  function busy(a) {
    if (!a) return false;
    const o = owner(a);
    const p = o && o._phys;
    if (floored(a)) return true;
    if (a.isPlayer) {
      if (o && (o.ko || 0) > 0) return true;
      const pc = CBZ.playerChar;
      if (pc && pc.fall && pc.fall.on) return true;
      return false;
    }
    if (!p) return false;
    // CITY get-up window: a knocked-down body whose timer just expired is still
    // pitched toward flat for a few frames while it stands. Keep it "busy" so
    // city/peds.js move() doesn't reclaim it and pin pos.y to the bare floor
    // (which sinks the half-flat rig). Dead bodies are skipped by move() upstream,
    // so this only matters for the living get-up. Survival/escape: no a.group flat
    // pitch is left on standing bots, so this never trips outside city.
    if (CBZ.game && CBZ.game.mode === "city" && a.group && Math.abs(a.group.rotation.x) > 0.04) return true;
    return false;
  }

  // ---- EUPHORIA-LITE LIMB RAGDOLL ---------------------------------------
  //   Real euphoria runs an active rig: limbs have their own momentum, flail
  //   when launched, windmill mid-air, then go slack and settle. We can't
  //   afford rigid-body joints on a phone, so each limb is a single damped
  //   spring-point: an angle driven by an angular velocity, kicked by the
  //   body's linear/spin velocity (Verlet-ish, believability over accuracy —
  //   Jakobsen). Light hits barely stir it; a shotgun/blast slams every limb.
  //   `rest` is the limp pose the limb wants when energy bleeds off.
  const LIMB_DEFS = [
    // key   restX  restZ  driveZ (how the limb couples to sideways body vel)
    ["la", -0.55, 1.25, 1.0],   // left arm flung out/overhead
    ["ra", -0.45, -1.30, -1.0], // right arm
    ["ll", 0.30, 0.42, 0.6],    // left leg splayed
    ["rl", -0.10, -0.46, -0.6], // right leg
  ];
  function ensureRag(p) {
    if (p.rag) return p.rag;
    const r = { body: { rx: 0, rz: 0, vx: 0, vz: 0 }, neck: { rx: 0, rz: 0, vx: 0, vz: 0 } };
    for (const d of LIMB_DEFS) r[d[0]] = { rx: 0, rz: 0, vx: 0, vz: 0 };
    return (p.rag = r);
  }
  // kick the limb rig with a burst of energy (force-scaled). `lift` adds the
  // overhead windmill for a launch; `seed` desyncs each limb per corpse.
  function kickRag(a, p, energy, lift, seed) {
    const r = ensureRag(p); const s = seed || a._deathSeed || 0;
    const jit = (k) => Math.sin(s * k + energy * 1.7);
    r.body.vx += (-0.6 - 0.7 * lift) * energy + 0.3 * jit(1.3) * energy;
    r.body.vz += 0.5 * jit(2.1) * energy;
    r.neck.vx += (0.8 + 0.6 * lift) * energy + 0.4 * jit(1.9) * energy;  // head snaps back
    r.neck.vz += 0.6 * jit(2.7) * energy;
    let i = 3;
    for (const d of LIMB_DEFS) {
      const L = r[d[0]];
      L.vx += (-1.3 * lift - 0.4 + 0.9 * jit(i + 0.5)) * energy;   // fling up on launch
      L.vz += (d[2] * (0.8 + 0.9 * lift) + 0.7 * jit(i)) * energy; // splay sideways
      i += 1.3;
    }
    // several same-frame kicks (wave + blast + debris) used to stack unbounded
    // spring energy — the first beat of the limbs-detach blowup. Cap it.
    if (CBZ.CONFIG.SURV_RAGDOLL_STABLE !== false) {
      for (const k in r) {
        const L = r[k];
        if (L.vx > 16) L.vx = 16; else if (L.vx < -16) L.vx = -16;
        if (L.vz > 16) L.vz = 16; else if (L.vz < -16) L.vz = -16;
      }
    }
  }
  // integrate the limb rig (advance the spring state only — no rig writes).
  // Each limb is a damped spring toward `rest` plus its own velocity; when the
  // body is moving/spinning the limbs lag and trail (the flail). Called at the
  // integration pass (order 24). `slack` 0..1 scales how far it can swing.
  function integRag(a, p, dt) {
    const r = p.rag; if (!r) return;
    const s = a._deathSeed || 0;
    const settle = p.air ? 0 : (p.settle || 0);            // settled bodies stop flailing
    const slack = Math.max(0, 1 - settle * 0.85);
    // A ragdolling body (air / down / dead) springs toward the SPLAYED rest
    // pose (the limp sprawl). An UPRIGHT living ped that just took a hit must
    // spring back toward NEUTRAL (0) and recover its stance — same limb rig,
    // different attractor, so one hit ped flails then stands while a corpse
    // settles into the heap. `rdoll` 0..1 blends between the two.
    const rdoll = (p.air || p.down > 0 || a.dead) ? 1 : 0;
    // spring rates: loose & wobbly while energetic, firm as it settles; an
    // upright recovering ped springs back briskly so it doesn't look broken.
    const kSpring = 14 + settle * 24 + (1 - rdoll) * 6;
    const kDamp = p.air ? 2.2 : (4 + settle * 10);
    // STABILITY (the exploding-ragdoll fix): explicit Euler on this spring is
    // only conditionally stable — on a clamped heavy frame (dt = 0.10s: a
    // disaster + 100 actors, or a throttled tab) kSpring·dt and kDamp·dt
    // overshoot, the update flips sign each step and DIVERGES: limb angles
    // scream past ±π within frames and the rig looks dismembered. Substep to
    // ≤1/30s (unconditionally stable at these gains), then hard-stop every
    // joint at a physical range (±2.8 rad — a full dramatic sprawl still fits,
    // a propeller doesn't) and kill velocity into the stop so the bound never
    // adds energy. At 60fps nSub=1 and the flail is unchanged — the comedy
    // stays, the dismemberment goes. SURV_RAGDOLL_STABLE=false → old math.
    const stable = CBZ.CONFIG.SURV_RAGDOLL_STABLE !== false;
    const nSub = stable ? Math.max(1, Math.ceil(dt / 0.033)) : 1;
    const h = dt / nSub;
    function integ(node, restX, restZ) {
      const tx = restX * rdoll, tz = restZ * rdoll;        // neutral when upright
      for (let k = 0; k < nSub; k++) {
        node.vx += (tx * slack - node.rx) * kSpring * h - node.vx * kDamp * h;
        node.vz += (tz * slack - node.rz) * kSpring * h - node.vz * kDamp * h;
        node.rx += node.vx * h; node.rz += node.vz * h;
      }
      if (!stable) return;
      if (node.vx > 24) node.vx = 24; else if (node.vx < -24) node.vx = -24;
      if (node.vz > 24) node.vz = 24; else if (node.vz < -24) node.vz = -24;
      if (node.rx > 2.8) { node.rx = 2.8; if (node.vx > 0) node.vx = 0; }
      else if (node.rx < -2.8) { node.rx = -2.8; if (node.vx < 0) node.vx = 0; }
      if (node.rz > 2.8) { node.rz = 2.8; if (node.vz > 0) node.vz = 0; }
      else if (node.rz < -2.8) { node.rz = -2.8; if (node.vz < 0) node.vz = 0; }
    }
    integ(r.body, 0.10 * Math.sin(s * 1.9), 0.08 * Math.sin(s * 2.5));
    integ(r.neck, -0.4 - 0.2 * Math.sin(s), 0.28 * Math.sin(s * 2.2));
    for (const d of LIMB_DEFS) integ(r[d[0]], d[1], d[2]);
    if (p.shock > 0) p.shock = Math.max(0, p.shock - dt * 1.6);
  }
  // write the integrated rig onto the character. Two modes:
  //   additive (default) — ADD to whatever animChar/deathPose already set
  //     this frame (the upright late pass + dead bodies, whose deathPose
  //     rewrites an absolute base each frame, so the layering is bounded).
  //   abs — ASSIGN the spring state as the whole pose. For LIVE owned
  //     bodies (downed/landed) animChar is skipped, so an additive write
  //     would accumulate frame over frame with no base to layer on (the
  //     propeller-limbs bug, see SURV_THROW_INTACT above); assignment keeps
  //     the pose exactly the bounded spring state.
  // Split from integRag so it can run in a LATE pass for upright bodies —
  // animChar (orders 30-46) writes the limbs after our order-24 step, so a
  // fresh-hit walking ped must have its flail re-applied afterwards (same
  // trick reactions.js uses).
  function writeRag(a, p, abs) {
    const ch = a.char; if (!ch || !ch.parts) return;
    const r = p.rag; if (!r) return;
    const s = a._deathSeed || 0;
    const lin = p.air ? Math.hypot(p.vx, p.vz, p.vy) : Math.hypot(p.kx, p.kz);
    const energy = Math.min(2.4, p.shock + lin * 0.06 + (Math.abs(p.spin) + Math.abs(p.spinZ)) * 0.05);
    const tr = energy * 0.12;                               // fresh flails tremble
    if (ch.body) {
      if (abs) { ch.body.rotation.x = r.body.rx; ch.body.rotation.y = 0; ch.body.rotation.z = r.body.rz; }
      else { ch.body.rotation.x += r.body.rx; ch.body.rotation.z += r.body.rz; }
    }
    if (ch.neck) {
      if (abs) { ch.neck.rotation.x = r.neck.rx; ch.neck.rotation.y = 0; ch.neck.rotation.z = r.neck.rz; }
      else { ch.neck.rotation.x += r.neck.rx; ch.neck.rotation.z += r.neck.rz; }
    }
    let i = 0;
    for (const d of LIMB_DEFS) {
      const part = ch.parts[d[0]]; if (!part) continue;
      // (a man on his feet shakes above the hips: his legs are solved onto the ground
      // he stands on, entities/gait.js, and shaking them afterwards took it from under
      // him. By as much as the gait has them: a man getting up is handed over, not switched)
      const own = d[0] === "ll" || d[0] === "rl" ? 1 - Math.min(1, ch._gFootW || 0) : 1;
      if (!abs && own < 0.01) { i++; continue; }
      const node = r[d[0]];
      if (abs) { part.rotation.x = node.rx + tr * Math.sin(s * 3 + i); part.rotation.y = 0; part.rotation.z = node.rz; }
      else { part.rotation.x += (node.rx + tr * Math.sin(s * 3 + i)) * own; part.rotation.z += node.rz * own; }
      i++;
    }
    hipLock(ch);
  }
  /* THE TORSO GROUP PIVOTS AT THE FEET (entities/character.js: `ch.body` is a
     SIBLING of the leg groups, origin y=0, while the legs pivot at y=hipY).
     Any writer of body.rotation therefore has to re-solve the shared hip socket
     or the pelvis slides hipY·sin(θ) ≈ 0.95·sin(θ) forward and uncovers the tops
     of the thighs — the pelvis box only overlaps those caps by 0.07 units, so
     four degrees is enough to show them. lateWrite() below already did this for
     UPRIGHT bodies, but it early-outs on air/down/heldBy — precisely the bodies
     this file owns outright, whose animChar is skipped and whose hip compensation
     is therefore still solved for whatever lean they were carrying when they got
     hit. Pure translation, delta-tracked, idempotent: safe to call from every
     pose writer here. */
  function hipLock(ch) {
    if (ch && CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
  }
  /* THE CHEAP FLIGHT: a body in the air that the solver has no room for (past
     its range, no slot, a page without it). He turns about his own MIDDLE, at
     under a turn a second, arms and legs thrown out and folded each their own
     way. (He used to spin about his heels, up to two turns a second, stiff as a
     shop dummy: the group's origin is at the feet.) Written outright every
     frame, so nothing winds up. */
  function flyCheap(a, p) {
    p.cheap = true;
    if (CBZ.rigEase && a.char && a.group) CBZ.rigEase(a.char, a.group);         // out of the pose he was hit in
    if (p.tip == null) { p.tip = 2; p.turn = p.rollA = 0; }
  }
  function flyPose(a, p, dt) {
    const ch = a.char; if (!ch || !ch.parts || !ch.model) return;
    const s = a._deathSeed || 0, j = (k) => Math.sin(s * k), P = ch.parts, L = ch.low || {};
    if (ch._ease) ch._ease.d.set(0, 0, 0);                   // (the model is placed outright below)
    p.turn = (p.turn || 0) + (p.tip || 0) * dt; p.rollA = (p.rollA || 0) + 0.9 * j(5.3) * dt;
    const m = ch.model, c = 0.95, cx = Math.cos(p.turn), sx = Math.sin(p.turn), cz = Math.cos(p.rollA), sz = Math.sin(p.rollA);
    m.rotation.set(p.turn, 0, p.rollA);
    m.position.set(sz * c, c - cx * cz * c, -sx * cz * c);   // (the middle of him stays where he is)
    if (ch.body) ch.body.rotation.set(0.22 + 0.12 * j(1.3), 0.1 * j(3.3), 0.10 * j(2.1));
    if (ch.neck) ch.neck.rotation.set(0.15 + 0.25 * j(1.9), 0.35 * j(2.3), 0.15 * j(2.7));
    if (P.la) P.la.rotation.set(-1.1 + 0.7 * j(3.1), 0, 0.75 + 0.45 * j(1.7));
    if (P.ra) P.ra.rotation.set(-0.8 + 0.7 * j(2.3), 0, -0.75 - 0.45 * j(1.2));
    if (P.ll) P.ll.rotation.set(-0.55 + 0.5 * j(2.9), 0, -0.16);
    if (P.rl) P.rl.rotation.set(-0.35 - 0.5 * j(2.9), 0, 0.16);
    if (L.la) L.la.rotation.set(-0.7 - 0.4 * j(4.1), 0, 0); if (L.ra) L.ra.rotation.set(-0.7 + 0.4 * j(4.1), 0, 0);
    if (L.ll) L.ll.rotation.set(0.8 + 0.5 * j(3.7), 0, 0); if (L.rl) L.rl.rotation.set(0.6 - 0.4 * j(3.7), 0, 0);
    hipLock(ch);
    if (CBZ.charAnkleSolve) CBZ.charAnkleSolve(ch, dt, true);
    if (ch._ease && a.group) CBZ.rigEaseStep(ch, a.group, dt);
  }
  // down again: his own frame back, eased by whoever lays him down (CBZ.rigEase)
  function flyEnd(a) {
    const m = a.char && a.char.model;
    if (m) { m.rotation.set(0, 0, 0); m.position.set(0, 0, 0); }
    if (a.char) a.char._mMy = a.char._mMz = a.char._mMx = a.char._mMr = a.char._ffY = 0;
  }
  function hangPose(a) {
    const ch = a.char; if (!ch || !ch.parts) return;
    const s = a._deathSeed || 0, j = (k) => Math.sin(s * k);
    if (ch.body) ch.body.rotation.set(0.08, 0, 0.03 * j(2.1));
    if (ch.neck) ch.neck.rotation.set(-0.1, 0, 0.04 * j(2.7));
    const P = ch.parts;
    if (P.la) P.la.rotation.set(-0.2, 0, 0.3);       // arms dangling slightly out
    if (P.ra) P.ra.rotation.set(-0.16, 0, -0.3);
    if (P.ll) P.ll.rotation.set(0.14 + 0.05 * j(2.9), 0, 0.08);  // legs hanging
    if (P.rl) P.rl.rotation.set(-0.06, 0, -0.08);
    hipLock(ch);
  }
  // convenience for the owned (air/down) path: integrate AND write in one go,
  // since no animChar competes for the rig on a frame we own the actor.
  function applyRag(a, p, dt) { integRag(a, p, dt); writeRag(a, p); }

  // ---- HIT COLOR: RETIRED (owner doctrine: "Shot players shouldn't change
  //      colors — they should just have a HOLE from getting shot... It's just
  //      physics"). A body hit changes NOTHING about material color, ever — no
  //      emissive pop, no blood-dark tint. The impact reads through gore.spray +
  //      the wounds.js entry hole. flashHead/fadeFlash stay as the public hit
  //      hook but do ONLY the SAFETY normalize: snap the head to its BUILD-TIME
  //      skinTone ground truth (through CBZ.paintMesh — the head material is a
  //      shared tint) so a hit can never strand a stray tint. That is the
  //      surviving stuck-bright-face fix. ----
  function normalizeHead(a) {
    const o = owner(a);
    const h = o && o.char && o.char.head, m = h && h.material;
    if (!m) return;
    const tone = o.char.skinTone != null ? o.char.skinTone : null;
    // the head is a shared tint: write through the one helper
    if (m.color && tone != null && m.color.getHex() !== tone) CBZ.paintMesh(h, tone);
    const e = h.material;
    if (e.emissive && (e.emissiveIntensity !== 1 || e.emissive.getHex() !== 0)) {
      const w = CBZ.ownMaterial(h);
      w.emissiveIntensity = 1; w.emissive.setHex(0x000000);
    }
  }
  function flashHead(a) {
    // physics-only: no color write — just guarantee the head is on-tone.
    normalizeHead(a);
  }
  function fadeFlash(a, p) {
    // FLASH RETIRED: nothing to fade; keep the head on-tone and clear the state.
    normalizeHead(a);
    if (p) { p.flash = 0; p.flashSaved = -1; p.flashCol = -1; }
  }

  // universal hit: knockback + flinch, optionally a knockdown or an
  // airborne fling (a blast). dir is world (toward where they get pushed).
  // Reactions SCALE with force (euphoria: snipers/shotguns/blasts make
  // exaggerated high-shock reactions; small arms just stumble/spin little):
  //   light   (f<6)   → flinch + a little knockback slide
  //   medium  (6..12) → stagger, chance to stumble down (limbs flail)
  //   heavy   (>12)   → full launch / hard knockdown with violent ragdoll
  // a body's own dice: the same body, the same blast, the same throw, on every machine
  function dice(a, k) { const v = Math.sin((a._deathSeed || 0) * 12.9898 * k + k * 78.233) * 43758.5453; return v - Math.floor(v); }
  let seedN = 0;
  function seedFor(g) { return ((Math.imul((g.x * 512) | 0, 73856093) ^ Math.imul((g.z * 512) | 0, 19349663) ^ Math.imul(++seedN, 83492791)) >>> 0) % 6283 / 1000; }
  function down(BF, a, o) { return a.dead && BF.dies(a, o) || !!BF.start(a, o); }
  function hit(a, o) {
    o = o || {};
    const p = phys(a), g = a.isPlayer ? CBZ.player.pos : (a.group ? a.group.position : a.pos);
    if (a && a._deathSeed == null) a._deathSeed = seedFor(g);
    let dx, dz;
    if (o.dir) { dx = o.dir.x; dz = o.dir.z; }
    else { dx = g.x - (o.fromX != null ? o.fromX : g.x); dz = g.z - (o.fromZ != null ? o.fromZ : g.z); }
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const f = o.force != null ? o.force : 4;
    // HELD IN A SEAT (a car, a cabin) nothing here may move him: his root is in the car's own
    // metres. He is jolted where he sits (entities/npclife.js) and stays in it, alive or dead.
    if (a._npcAttached && !a.isPlayer) { a._seatJolt = Math.min(1, 0.35 + f * 0.05); a._seatJX = dx; a._seatJZ = dz; flashHead(a); return; }
    p.fl = Math.max(p.fl, 0.32); p.fdx = dx; p.fdz = dz;
    p.settle = 0;                                  // any hit wakes a settled body
    // shock = reaction energy that drives the limb flail; bigger hits ring more
    const sk = Math.min(2.2, 0.18 + f * 0.085 + (o.fling ? 0.6 : 0));
    const BF = !a.isPlayer && CBZ.bodyFall ? CBZ.bodyFall : null;
    if (o.fling) {
      /* OFF HIS FEET. The caller says how hard; what leaves the ground is a
         person. A push measured from a POINT (a blast) is priced as one: more
         out than up, never the same twice, so a street full of people is not
         lifted as one raft of planks (it was: everybody in a blast's radius
         got the same speed straight up). A push given as a DIRECTION (a hand,
         a jaw, a wave) was worked out by somebody who meant it, and is his. */
      if (BF && BF.active(a)) BF.clear(a);
      let out = f, up = o.fling;
      if (!o.dir) {
        const j1 = 0.8 + 0.4 * dice(a, 1.7), j2 = 0.75 + 0.5 * dice(a, 2.9), turn = (dice(a, 4.3) - 0.5) * 0.7;
        out = Math.min(11, f > 6 ? 6 + (f - 6) * 0.35 : f) * j1;
        up = Math.min(6.2, o.fling * 0.55) * j2;
        const c = Math.cos(turn), q = Math.sin(turn), x0 = dx;
        dx = dx * c - dz * q; dz = x0 * q + dz * c;
      }
      if (a._ragSlot != null && CBZ.ragdollVelocity) {
        // already in the air (the wave and the car it carries land on one body
        // in the same moment): he goes the faster way, he does not get both
        CBZ.ragdollVelocity(a, dx * out * 0.35, Math.min(2, up * 0.3), dz * out * 0.35);
        flashHead(a);
        return;
      }
      const had = p.air ? Math.hypot(p.vx, p.vz) : 0;
      if (had < out) { p.vx = dx * out; p.vz = dz * out; }
      p.vy = p.air ? Math.max(p.vy, up) : up;
      p.air = true; p.cheap = false; p.turn = 0; p.tip = (dice(a, 3.1) < 0.7 ? -1 : 1) * Math.min(4, 0.35 * out + 1); p.rollA = 0;
      p.shock = Math.max(p.shock, sk + 0.6);
      const hv = Math.hypot(p.vx, p.vz);
      if (hv > 30) { p.vx *= 30 / hv; p.vz *= 30 / hv; }
      if (p.vy > 18) p.vy = 18;
    } else {
      const kx0 = p.kx, kz0 = p.kz;
      p.kx += dx * f; p.kz += dz * f;
      if (CBZ.CONFIG.SURV_RAGDOLL_STABLE !== false) {
        const hk = Math.hypot(p.kx, p.kz);
        if (hk > 24) { p.kx *= 24 / hk; p.kz *= 24 / hk; }
      }
      p.shock = Math.max(p.shock, sk);
      kickRag(a, p, sk, 0, a._deathSeed);
      if (o.knockdown) {
        // a caller may pass a duration (1.2) or just `true` to mean "knock them
        // down". Coerce `true` to a full topple+lie+getup beat (1.3s) so a KO from
        // a punch / car bump reads as a real fall, not a 1-frame stumble. Numbers
        // pass through unchanged, so survival/jail callers are unaffected.
        let kd = o.knockdown === true ? 1.3 : o.knockdown;
        if (a && a.isPlayer && !a.dead) {
          const P = CBZ.player;
          if (!o.forceDown && P && ((P._kdGrace || 0) > 0 || p.down > 0 || p.air)) {
            // brief post-getup grace or already down: take the jolt, never re-lock onto the floor
            kd = 0;
          } else {
            kd = Math.min(kd, o.forceDown ? 4.0 : 1.6);
          }
        }
        if (kd > 0) {
          if (!(p.down > 0)) p._downEl = 0;
          p.down = Math.max(p.down, kd);
          p.ddir = Math.atan2(dx, dz);
          p.shock = Math.max(p.shock, sk + 0.25);     // crumpling stirs the limbs
        }
      } else if (f >= 10 && !a.isPlayer && dice(a, 5.7 + seedN * 0.01) < (f - 10) * 0.05) {
        // a hard non-knockdown shove can still buckle a ped (euphoria stumble)
        p.down = Math.max(p.down, 0.8 + 0.5 * dice(a, 6.1));
        p.ddir = Math.atan2(dx, dz);
      }
      /* THE FALL (systems/bodyfall.js): a man who goes down collapses in his
         own rig along the blow, the legs first, with his centre of mass
         dropping, instead of the group toppling about his FEET while it
         yawed toward the hit (the pivot-on-a-foot). It carries its own root
         momentum, so the knockback slide above is handed to it instead. */
      if (BF && p.down > 0) {
        // (o.fall: how THIS death goes down, for bodyfall: style, variant, rate, the round)
        const going = BF.active(a) ? BF.poke(a, dx, dz, f)
          : down(BF, a, Object.assign({ dirX: dx, dirZ: dz, force: f, dead: !!a.dead, hold: true }, o.fall));
        if (going) { p.kx = kx0; p.kz = kz0; }
      } else if (BF && BF.active(a)) {
        BF.poke(a, dx, dz, f);
        p.kx = kx0; p.kz = kz0;
      }
    }
    flashHead(a);
  }

  // ---- pose a downed / flung / carried / flinching rig ----
  function poseActor(a, p, dt) {
    const ch = a.char, grp = a.group; if (!ch || !grp) return;
    if (a._deathSeed == null) a._deathSeed = seedFor(grp.position);
    const intact = !a.dead;
    if (p.heldBy && p.heldBy.verb) return;          // CBZ.verbs poses a body it holds
    if (p.heldBy && intact) {
      // HELD by something that is not a person (the ape's fist): a rigid hang
      // pose, written absolutely — the old path
      // fell through to the upright flail below, whose additive late-write
      // had no animChar base while held and wound the limbs up over time.
      if (Math.abs(grp.rotation.x) > 0.01) grp.rotation.x = damp(grp.rotation.x, 0, 9, dt);
      if (Math.abs(grp.rotation.z) > 0.01) grp.rotation.z = damp(grp.rotation.z, 0, 9, dt);
      hangPose(a);
      return;
    }
    if (p.air) { flyPose(a, p, dt); return; }
    if (p.down > 0) {
      // dead = crumpled on the ground in a dramatic sprawl; living = on their back.
      // topple is CAPPED at exactly 90° (flat on the back) — it must NEVER exceed
      // vertical, or the rig (pivoting at its FEET) folds PAST flat: the head/torso
      // swing down-and-behind, sinking under the street — the "backwards body" look.
      // Variety comes from the side-ROLL below (a corpse rolls onto a shoulder),
      // which reads as a natural crumple, not a broken backward fold.
      const topple = Math.PI / 2;
      /* FALL ALONG THE BLOW. Euler order XYZ applies the pitch LAST, about the
         WORLD x axis, so every body used to topple with its head toward world
         -z whatever ddir said (ddir only spun him about his own spine). YXZ
         pitches about his OWN right axis after the yaw; facing back along
         the push (ddir + pi) he goes over backward, head along the push. With
         x = z = 0 the two orders are the same rotation, so nothing standing
         changes. */
      /* FALLBACK ONLY (a rig bodyfall.js cannot drive). It no longer TURNS
         the body toward the hit while it topples: yawing a group whose origin
         is its feet while it tips over is exactly a pirouette on one foot.
         He goes over backward or forward, whichever way the blow carries
         him in his own frame. */
      if (grp.rotation.order !== "YXZ") grp.rotation.order = "YXZ";
      const ry = grp.rotation.y || 0;
      const fwdK = Math.sin(p.ddir) * Math.sin(ry) + Math.cos(p.ddir) * Math.cos(ry);
      if (p._tsg == null || Math.abs(grp.rotation.x) < 0.05) p._tsg = fwdK > 0.1 ? 1 : -1;
      grp.rotation.x = damp(grp.rotation.x, p._tsg * topple, a.dead ? 7 : 11, dt); // never past flat
      const roll = a.dead ? 0.6 * Math.sin(a._deathSeed * 1.7) : 0;   // ~±35° onto a shoulder
      grp.rotation.z = damp(grp.rotation.z, roll, 9, dt);
      if (a.dead && CBZ.deathPose) CBZ.deathPose(ch, a._deathSeed);
      if (intact) {
        // LIVE downed body: the loose spring ragdoll, but written ABSOLUTELY
        // (animChar is skipped while owned, so the additive write had no base
        // and accumulated — the wind-up half of the mangled-bodies bug).
        integRag(a, p, dt); writeRag(a, p, true);
        // animChar is skipped while owned: the feet fall slack here instead of
        // standing straight up off the end of the legs (character.js ANKLE SOLVE)
        if (CBZ.charAnkleSolve) CBZ.charAnkleSolve(ch, dt, true);
        return;
      }
      applyRag(a, p, dt);     // limbs jiggle as the body lands & settles, then still
      if (CBZ.charAnkleSolve) CBZ.charAnkleSolve(ch, dt, true);
      return;
    }
    // getting up: ease back upright
    if (Math.abs(grp.rotation.x) > 0.01) grp.rotation.x = damp(grp.rotation.x, 0, 9, dt);
    if (Math.abs(grp.rotation.z) > 0.01) grp.rotation.z = damp(grp.rotation.z, 0, 9, dt);
    // flinch jolt on the upper body
    if (p.fl > 0 && ch.body) {
      const k = p.fl / 0.32;
      ch.body.rotation.x += -0.5 * k;          // recoil back
      ch.body.rotation.z += p.fdx * 0.3 * k;
      hipLock(ch);   // foot-origin torso: see writeRag's note
    }
    // upright but still ringing from a hit → integrate the limb flail now, but
    // DEFER the rig write to the late pass: animChar runs after us (orders
    // 30-46) and would otherwise stomp the limbs. Flag it for writeRag().
    if (p.rag && (p.shock > 0.02 || Math.abs(p.rag.body.rx) > 0.01 ||
                  Math.abs(p.rag.la.rx) > 0.01 || Math.abs(p.rag.la.rz) > 0.01)) {
      integRag(a, p, dt);
      p._lateWrite = 1;       // upright body still settling its limbs → write late
      p._lateStamp = physFrame;   // refreshed every step() — a stale stamp means "left the world"
      lateSet.add(a);
    } else if (p._lateWrite) { p._lateWrite = 0; lateSet.delete(a); }
  }

  // integrate one actor's body state; returns true if it OWNS the actor
  // this frame (thrown / down / held → its brain + locomotion are skipped)
  function step(a, dt) {
    const p = a._phys; if (!p) return false;
    const grp = a.group; if (!grp) return false;
    if (p.flash > 0) { p.flash = Math.max(0, p.flash - dt); fadeFlash(a, p); }
    // seated-in-parent actor (npclife attach — aircraft cabins): its group
    // lives in PLANE-LOCAL space and the seat anchor is the position
    // authority, so the slide/air/down ownership below would drag the rig
    // through the cabin (or clamp it to WORLD ground height). Take the hit
    // flash/tint above, drop every physical channel, never own the body.
    // (CHAR_SEATED_HITTABLE — reactions.js still animates their flinch.)
    if (a._npcAttached && CBZ.CONFIG && CBZ.CONFIG.CHAR_SEATED_HITTABLE !== false) {
      p.kx = p.kz = 0; p.vx = p.vy = p.vz = 0; p.air = false; p.down = 0;
      return false;
    }
    // THE WATER HAS HIM (world/water_float.js): floating, or on the bottom. (Sunk, he was laid on the floor of the city
    // again, which over the sea is in the air: he came up from the bottom in one frame and hung there.)
    if (a.dead && a._waterFloat && !p.heldBy) { p.air = false; p.kx = p.kz = 0; return true; }
    if (p.heldBy) {                                     // position (and, for a verb, pose) set by the holder
      if (a._bf && a._bf.on) a._bf.held = true;
      poseActor(a, p, dt);
      return true;
    }

    // A BODY WITH NOBODY HOLDING IT UP (city/ragdoll.js, order 25) is posed and
    // placed there, every frame it is anything but asleep
    if (a._ragSlot != null) { p.air = false; p.kx = p.kz = 0; if (p.fl > 0) p.fl = Math.max(0, p.fl - dt); return true; }
    // ..and that is where anybody goes the moment he leaves the ground, whoever
    // threw him (this file's hit, a gorilla, a ladder, a wave writing p.air)
    if (p.air && !p.cheap) {
      if (CBZ.ragdollThrow && a.char && CBZ.ragdollThrow(a, p)) { p.air = false; p.vx = p.vy = p.vz = 0; return true; }
      flyCheap(a, p);
    }

    // ---- A BODY IN ITS COLLAPSE (systems/bodyfall.js) owns its own root:
    //      momentum, ground, slope, walls, and the rig's keyed fall. The
    //      living get up when the knockdown (or the city KO) runs out; the
    //      dead lie until the corpse timeline takes them. ----
    const BF = CBZ.bodyFall;
    if (BF && !p.air && a._bf && a._bf.on) {
      if (a._bf.held) { a._bf.held = false; BF.resume(a); }
      p.kx = p.kz = 0;
      if (a.dead) p.down = Math.max(p.down, 9999);
      else {
        const ko = CBZ.game.mode === "city" ? (a.ko || 0) : 0;
        if (p.down < ko) p.down = ko;
        if (p.down > 0) p.down = Math.max(0, p.down - dt);
        if (p.down <= 0) { BF.getUp(a); p.down = 0.001; }   // busy until the get-up has played
      }
      if (p.fl > 0) p.fl = Math.max(0, p.fl - dt);
      if (BF.tick(a, dt)) return true;
      p.down = 0;                                            // stood up: the mover has him back
      return false;
    }

    if (p.air) {
      p.vy -= G() * dt;
      // THE AIR HOLDS A BODY BACK: drag k v^2 along the whole flight, k set
      // so gravity alone tops a man out at terminal speed (physics.js, ~54
      // m/s). Without it a body that never met a floor gained speed for
      // ever, and the anti-tunnel sub-steps below grew with it until one
      // falling body cost a second a frame and froze the game.
      {
        const vt = CBZ.FALL_TERMINAL || 54, sp = Math.hypot(p.vx, p.vy, p.vz);
        const f = 1 / (1 + G() * sp / (vt * vt) * dt);
        p.vx *= f; p.vy *= f; p.vz *= f;
      }
      // ANTI-TUNNEL SUBSTEP: a blast/throw can launch a body fast enough that one
      // position step skips clean THROUGH a wall before collide() ever tests it. Cut
      // the advance into sub-steps no longer than ~0.3m each and collide on every one,
      // so an explosion can't punt a body out the far side of a building.
      const n = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy, p.vz) * dt / 0.3));
      const sdt = dt / n;
      for (let sub = 0; sub < n; sub++) {
        // THE FLIGHT GOES THROUGH THE ONE MOVER: the body stops on the face
        // it meets, door leaf or wall, instead of being pushed out of
        // whichever side of it the step ended nearer.
        const sw = moveRoot(grp, p.vx * sdt, p.vy * sdt, p.vz * sdt, _flightO);
        {
          // WHAT THE WALL TOOK IS WHAT YOU HIT. The sweep's face (or what
          // the overlap clear pushed back) is the only evidence in this file
          // that the body was DRIVEN INTO something — the owner's "pushed
          // hard into something". Its normal is the surface, and the speed
          // along it is the speed of the collision.
          if (sw.hit || sw.pushed) {
            const nx = sw.nx, nz = sw.nz;
            const into = -(p.vx * nx + p.vz * nz);      // closing speed on the face
            // a soft contact just stops going INTO the face (a hard one rebounds below)
            if (into > 0 && into <= 4) { p.vx += nx * into; p.vz += nz * into; }
            if (into > 1) {
              if (CBZ.trauma) CBZ.trauma.slam(a, into, { wall: true, dir: { x: nx, z: nz } });
              // and it actually STOPS you: the old path kept full velocity and
              // ground along the wall, so a body thrown into a building slid up
              // it. Kill the normal component, keep a little rebound, and let
              // the impact stir the tumble.
              if (into > 4) {
                p.vx += nx * into * 1.22; p.vz += nz * into * 1.22;
                p.shock = Math.max(p.shock, Math.min(1.8, 0.4 + into * 0.07));
                if (CBZ.sfx && near(grp.position, 14)) CBZ.sfx("hit");
                if (CBZ.shake && a.isPlayer) CBZ.shake(Math.min(0.8, 0.15 + into * 0.04));
              }
            }
          }
        }
      }
      // INTO THE WATER: a body that goes under is the swimmer's (survivorbot's
      // wade/swim step, the shared poseSwimmer), not a knockdown on the bed
      if (p.vy < 0 && !a.dead && CBZ.waterSubmergence &&
          CBZ.waterSubmergence(grp.position.x, grp.position.y + 0.9, grp.position.z) > 0) {
        p.air = false; p.vx = p.vy = p.vz = 0; p.kx = p.kz = 0; p.down = 0; p.bounce = 0;
        flyEnd(a); grp.rotation.x = 0; grp.rotation.z = 0;
        if (CBZ.sfx && near(grp.position, 16)) CBZ.sfx("splash");
        return false;
      }
      const fl = floorAt(grp.position.x, grp.position.z, grp.position.y);
      if (grp.position.y <= fl && p.vy <= 0) {
        // rest ON the surface. In city, a flat (toppled/dead) body would have its
        // mid-height at floor level and sink the lower half through the street, so
        // lift it by flatness right on the landing frame too — no one-frame sink.
        grp.position.y = (CBZ.game.mode === "city") ? cityRestY(grp) : fl;
        const impact = -p.vy;                       // how hard it hit
        const speed = Math.hypot(p.vx, p.vz);
        // THE LANDING IS THE TRAUMA, and it is measured on the FIRST contact —
        // above the bounce, deliberately. `impact` is already the speed the body
        // met the ground at, so the owner's "falls from far" needs no new
        // tracking; but the bounce below returns early and bleeds ~2/3 of the
        // speed, so reading it after the bounce would score a 34 m/s fall off
        // the refuge mountain as an 11 m/s stumble. systems/trauma.js decides
        // whether this speed opened anyone up; the bounce cooldown in there
        // stops the second and third touch re-reporting the same fall.
        if (CBZ.trauma) CBZ.trauma.slam(a, Math.max(impact, speed * 0.6), { dir: { x: 0, y: 1, z: 0 } });
        // SETTLED ONTO THE GROUND: convert remaining horizontal speed into a
        // ground SLIDE (kx/kz, decays via friction below) so a launched body
        // skids to a stop instead of snapping in place; spin carries into a
        // brief tumble that the topple-damp resolves.
        if (CBZ.rigEase) CBZ.rigEase(a.char, grp);
        flyEnd(a);
        p.air = false; p.vy = 0; p.bounce = 0;
        p.kx += p.vx * 0.7; p.kz += p.vz * 0.7; p.vx = p.vz = 0;
        p.down = a.dead ? 9999 : Math.max(p.down, 1.4);  // dead stay sprawled; living get up
        p.ddir = speed > 0.5 ? Math.atan2(p.kx, p.kz) : p.ddir; // sprawl along travel
        p.shock = Math.max(p.shock, Math.min(0.8, impact * 0.04 + speed * 0.03));
        if (CBZ.shake && lensNear(grp.position, 16)) CBZ.shake(Math.min(0.4, 0.12 + impact * 0.012));
        if (CBZ.sfx && impact > 9 && near(grp.position, 12)) CBZ.sfx("hit");
        // the landing is where the collapse takes the body: it arrives on the
        // floor, skids along its travel and settles (bodyfall.js)
        if (BF && !a.isPlayer && BF.start(a, { dirX: p.kx, dirZ: p.kz, vx: p.kx * 0.6, vz: p.kz * 0.6, force: 0,
          dead: !!a.dead, hold: true, landed: true })) {
          p.kx = p.kz = 0; p.spin = p.spinZ = 0;
          BF.tick(a, dt);
          return true;
        }
      }
      poseActor(a, p, dt);
      return true;
    }

    // CITY GROUND OWNERSHIP: in city mode, grapple must keep grounding a body for
    // as long as it is laid out — while knocked DOWN, while KO'd (the whole ko
    // window, not just the brief knockdown beat), while DEAD (forever), and through
    // the get-up window where the rig is still pitched toward flat — otherwise
    // peds.js move() (which slams pos.y to the floor with NO flatness lift) takes
    // over the instant p.down hits 0 and the half-flat body sinks through the
    // street. We own the body (return true) and clamp Y to cityRestY on EVERY such
    // frame. Gated to city; survival/escape are byte-identical.
    const inCity = CBZ.game.mode === "city";
    // CITY KO: a knocked-out ped (a.ko>0, set by city/peds.js cityKOPed) must stay
    // SPRAWLED + grounded for the full KO, not just the 1.3s knockdown timer. We
    // keep p.down topped up to the remaining ko so the body lies the whole time and
    // then gets up cleanly — same weighty topple as a kill, just temporary. Only in
    // city; survival/jail never set a.ko on a grapple-owned body, so untouched.
    // (not while STRIKE's rig fall has him: that pose owns a melee knockdown,
    // and a second topple here would drop him twice)
    const cityKO = inCity && (a.ko || 0) > 0 && !a.dead && !(a.char && a.char.fall && a.char.fall.on);
    if (cityKO && p.down < a.ko) p.down = a.ko;                  // lie for as long as KO'd
    // (out cold with nothing laying him down, a needle, a taser, up on his own clock while he is still out: his legs
    // go like anybody's. He went over on his heels like a plank and lay half a metre up in the air.)
    if (cityKO && BF && a.char && a.char.parts && !(a._bf && a._bf.on) && BF.start(a, { force: 0, hold: true })) { p.kx = p.kz = 0; BF.tick(a, dt); return true; }
    const cityFlat = Math.abs(grp.rotation.x) > 0.04;            // still laid/laying flat
    const cityGround = inCity && (p.down > 0 || a.dead || cityKO || cityFlat);

    let owns = false;
    if (p.down > 0) {
      p.down = Math.max(0, p.down - dt); owns = true;

      // REALISTIC SLOPE ROLL: a downed body on sloped TERRAIN slides downhill
      // under gravity and settles via friction on flatter ground. Bots only
      // ever stand on the terrain height-field (never on building roofs), so a
      // shove on the mountain should make them tumble down the slope and come
      // to rest — NOT trip the building-style "fell off a ledge" air-fall that
      // used to fling them off the cone to their death. We sample the terrain
      // gradient and push them down it; friction (below) always wins on flat
      // ground, so the slide is bounded and they stop at the base.
      const x = grp.position.x, z = grp.position.z;
      const fy = grp.position.y + 0.3;
      const gx = floorAt(x - 0.8, z, fy) - floorAt(x + 0.8, z, fy);   // downhill in +x
      const gz = floorAt(x, z - 0.8, fy) - floorAt(x, z + 0.8, fy);   // downhill in +z
      const grad = Math.hypot(gx, gz) / 1.6;                  // rise / run
      if (grad > 0.12) { p.kx += (gx / 1.6) * 16 * dt; p.kz += (gz / 1.6) * 16 * dt; }

      // SETTLE / SLEEP: once a grounded body has bled its velocity below a
      // threshold it goes "asleep" (Jakobsen) — settle ramps toward 1 so the
      // limb rig firms up and stops flailing, giving a stable final pose. Any
      // residual motion (a fresh slide, a slope) re-wakes it (settle drops).
      const moving2 = p.kx * p.kx + p.kz * p.kz;
      if (moving2 < 0.04 && p.shock < 0.05) p.settle = Math.min(1, p.settle + dt * 1.4);
      else p.settle = Math.max(0, p.settle - dt * 4);

    }

    // knockback / slope slide — decays fast, and ALWAYS follows the terrain
    // (no airborne fall off smooth ground). Genuine building falls are the
    // player's department (physics.js, which tracks platforms); bots ride the
    // ground field, so a slide just rides the slope down and settles.
    if (Math.abs(p.kx) > 0.02 || Math.abs(p.kz) > 0.02) {
      // the slide goes through the one mover: a shoved body stops against the
      // wall or the shut door it is driven into (and slides along it), never
      // through it, and what the wall took comes off the slide
      const flat = Math.min(1, Math.abs(grp.rotation.x) / 1.5708);
      _slideO.baseY = grp.position.y - (cityGround ? FLAT_LIFT * flat : 0);
      _slideO.height = 0.5 + 1.2 * (1 - flat);
      const sw = moveRoot(grp, p.kx * dt, 0, p.kz * dt, _slideO);
      if (sw.hit || sw.pushed) { const vn = p.kx * sw.nx + p.kz * sw.nz; if (vn < 0) { p.kx -= vn * sw.nx; p.kz -= vn * sw.nz; } }
      const dec = Math.pow(0.0009, dt);
      p.kx *= dec; p.kz *= dec;
      // city downed/dead/flat bodies rest ON the surface (lifted by flatness);
      // other sliding bodies hug the floor exactly. Applied LAST so nothing sinks.
      grp.position.y = cityGround ? cityRestY(grp) : floorAt(grp.position.x, grp.position.z, grp.position.y + 0.3);
    } else if (cityGround) {
      // not sliding, but a city body that is down/dead/still-flat must STILL be
      // ground-clamped every frame (peds.js would otherwise pin pos.y to the bare
      // floor and sink the half-flat rig). cityRestY lifts by flatness so a body
      // that has finished standing up (rotation.x≈0) just sits exactly on the floor.
      grp.position.y = cityRestY(grp);
    } else if (p.down > 0) {
      grp.position.y = floorAt(grp.position.x, grp.position.z, grp.position.y + 0.3);
    }
    // CORPSE EXTENT vs WALLS: a flat body extends ~1.7m from its feet (grp.position,
    // the only point collide() above tested) toward where the HEAD fell, so the
    // head/torso end can clip into a wall the feet are clear of (dead people "fall
    // through walls"). Collide the head end too and shove the WHOLE body out by the
    // same delta. City + actually-flat only; cheap (one extra sweep on a corpse).
    if (cityGround && CBZ.bodyMove) {
      const flat = Math.min(1, Math.abs(grp.rotation.x) / 1.5708);
      if (flat > 0.4) {
        const ry = grp.rotation.y || 0, ext = 1.7 * flat;
        const hs = grp.rotation.x > 0 ? 1 : -1;                    // face down: head ahead of the feet
        // the mover's far-end sweep, feet to head: a head past a thin wall's
        // middle is stopped on the near face (the side the body lies on),
        // where a push-out of the head point alone would leave it on the far one
        _corpseO.reachX = hs * Math.sin(ry) * ext; _corpseO.reachZ = hs * Math.cos(ry) * ext;
        _corpseO.baseY = grp.position.y - FLAT_LIFT * flat;
        CBZ.bodyMove(grp.position, 0, 0, 0, _corpseO);
      }
    }
    // OWN a city body that is dead or still laid flat even after the knockdown
    // timer expired, so peds.js skips it (CBZ.body.busy reports it too) and never
    // re-grounds it to the bare floor. Without this a settled corpse (down==0) or
    // a KO'd ped mid-getup would be handed back to move() and sink.
    if (cityGround) owns = true;
    if (p.fl > 0) p.fl = Math.max(0, p.fl - dt);
    poseActor(a, p, dt);
    return owns;
  }

  /* NO DEATH WITHOUT A FALL. Plenty of code kills a man with a bare
     `dead = true` (a fire, a drowning, a bleed-out, a scripted death) and
     never tells the body. Such a rig used to stand there dead, or be culled.
     The first frame we see a dead man that nothing is laying down (no fall,
     no verlet body, not in the air, not held, not seated or in a car), he
     collapses where he stands through the one fall. Once per death. */
  function ensureFall(a) {
    if (!a) return;
    // (out of a car, off a chair, set down by the morgue, he is a dead man nobody is laying down, again)
    if (!a.dead || a.inCar || a._npcAttached) { if (a._fallSeen) a._fallSeen = false; return; }
    if (a._fallSeen || a.culled || a.isPlayer) return;
    a._fallSeen = true;
    if (!CBZ.bodyFall || !a.char || !a.char.parts || !a.group || !a.group.parent) return;
    if (a.inCar || a._npcAttached || a._parked || a._morgueClaimed || a._propSeat || a._propLie) return;
    if (a._bf && a._bf.on) return;
    if (a._ragSlot != null) return;
    const p = a._phys;
    if (p && (p.air || p.heldBy || p.down > 0)) return;
    const gp = a.group.position;
    if (CBZ.waterSubmergence && CBZ.waterSubmergence(gp.x, gp.y + 0.9, gp.z) > 0) { if (CBZ.ragdollTake) CBZ.ragdollTake(a, { vx: 0, vy: 0, vz: 0 }); return; }   // the sea has him: limp as he is (else water_float)
    const yw = a.group.rotation.y || 0;
    hit(a, { dir: { x: -Math.sin(yw), z: -Math.cos(yw) }, force: 1, knockdown: 9999 });
  }
  function near(pos, r) {
    const c = CBZ.camera.position; const dx = pos.x - c.x, dz = pos.z - c.z;
    return dx * dx + dz * dz < r * r;
  }
  /* A LANDING ONLY GETS THE LENS IF YOU DIDN'T THROW IT. The ragdoll landing
     jolts below exist so that a body an explosion threw past you lands with
     weight. While you are RIDING an animal every flung body in the water is
     one your own jaws just launched, they land one after another, and each
     one bounced AND settled — two more camera shakes per mouthful, on top of
     the bite's own. In Shark Sim that is a body landing every couple of
     seconds forever, which is not weight, it is an earthquake. */
  function lensNear(pos, r) {
    if (CBZ.cityMountedAnimal && CBZ.cityMountedAnimal()) return false;
    return near(pos, r);
  }

  // CITY: a downed/dead rig laid flat (rotation.x ≈ ±90°) has its mid-height at
  // floor level, so the lower half of the body sinks UNDER the street. Lift the
  // group by the body half-thickness, scaled by how flat it is (full lift when
  // flat, none when upright so a getting-up body never floats). Matches the
  // ambient-crowd corpse lift in city/crowd.js so promoted + instanced bodies
  // rest at the SAME height. Returns the resting Y. Survival is left untouched.
  const FLAT_LIFT = 0.42;
  function cityRestY(grp) {
    const flat = Math.min(1, Math.abs(grp.rotation.x) / 1.5708);
    return floorAt(grp.position.x, grp.position.z, grp.position.y + 0.3) + FLAT_LIFT * flat;
  }

  /* ---- THE PLAYER'S VERBS (every game's hands: the disaster game's keys
     below, its dock, the prison's cluster, Gang City's hold E and dock).
     CBZ.verbs owns all of them: the grab,
     the carry, the throw and the shove are two-person choreography with the
     hands on the body (systems/verbs.js), the punch is the contact-resolved
     blow (systems/verbs_strike.js). This file only maps the keys. The old
     1.5 m position lerp in front of the camera, the hang pose and the swing
     resolver that used to live here are gone. ---- */
  const VB = () => CBZ.verbs || null;
  // a game's say over the hands (systems/handverbs.js games[mode])
  const HK = () => (CBZ.handVerbs && CBZ.handVerbs.game ? CBZ.handVerbs.game() : null);
  const CANDS = () => (CBZ.handVerbs && CBZ.handVerbs.cands ? CBZ.handVerbs.cands() : undefined);
  let eDown = false;            // the E key is physically down (a grab it started ends with it)
  function me() {
    const v = VB();
    return v && v.playerActor ? v.playerActor() : (CBZ.surv && CBZ.surv.playerActor) || null;
  }
  function botsInReach(out) {
    const b = CBZ.bots || [];
    for (let i = 0; i < b.length; i++) if (!b[i].dead) out.push(b[i]);
    return out;
  }
  // `who` (optional): the man a game already chose (the prison's cluster is
  // ON him, so the grab goes to him, not to whoever the cone finds first)
  // `opts` (optional): verbs.js start options — the survival card passes
  // { far } when the man you looked at is a few steps off, so you walk in
  function grab(who, opts) {
    const v = VB(), pa = me();
    if (!v || !pa || v.holding(pa)) return null;
    const hk = HK();
    if (hk && hk.can && !hk.can()) return null;
    // a man on his feet is taken by the collar; a man already down is lifted
    let t = null, up = false;
    if (who && typeof who === "object" && !who.dead) {
      const B = v.body ? v.body(who) : null;
      up = !(B && B.down && B.down());
      t = who;
      /* THE MAN A GAME CHOSE MAY BE A FEW STEPS OFF. The jail's Grab / Pick up
         buttons hand over the man the card is about with no options, and
         verbs.js refuses anybody past arm's reach (about 1.6 m): the button
         did nothing unless you were already touching him. Measure him; past
         reach, you walk in (verbs.js opts.far). */
      if (!opts || opts.far == null) {
        const A = v.body ? v.body(pa) : null;
        if (A && A.pos && B && B.pos) {
          const d = Math.hypot(B.pos.x - A.pos.x, B.pos.z - A.pos.z);
          if (d > 1.2 && d < 7) opts = Object.assign({}, opts || {}, { far: d + 0.6 });
        }
      }
    } else {
      const C = CANDS();
      const u = v.pick(pa, "grab", { look: true, candidates: C });
      t = u || v.pick(pa, "carry", { down: true, look: true, candidates: C });
      up = !!u;
      // nobody at arm's length: the man the card is about (you looked at him
      // a few steps off), and you walk in to take him
      const H = !t && CBZ.handVerbs && CBZ.handVerbs.near ? CBZ.handVerbs.near() : null;
      if (H && H.t && H.far > 0) { t = H.t; up = H.kind === "free"; opts = { far: H.far + 0.5 }; }
    }
    if (!t) return null;
    if (hk && hk.grabOpts) { try { opts = hk.grabOpts(t, opts ? Object.assign({}, opts) : {}, up) || opts; } catch (e) {} }
    const S = up ? v.grab(pa, t, opts) : v.carry(pa, t, opts);
    if (S && CBZ.sfx) CBZ.sfx("whoosh");
    if (S) S._byE = eDown;
    return S || null;
    // NO caption (owner: "I know that I have grabbed"). The body in your hands
    // is the feedback; survival_interact.js shows what you can do with it.
  }
  function release(thrown) {
    const v = VB(), pa = me();
    if (!v || !pa) return;
    const S = v.sessionOf(pa);
    const gHost = CBZ.game && CBZ.game.cityHostage;
    // Releasing a gunpoint hostage must also clear cityHostage, otherwise
    // social.js's per-frame loop immediately re-grabs them on the next frame.
    const isHostageHold = !!(S && S.a === pa && (S.verb === "shield" || (gHost && S.t === gHost)));
    if (!S || S.a !== pa) {
      if (!thrown && gHost && CBZ.cityReleaseHostage) CBZ.cityReleaseHostage(false);
      return;
    }
    if (thrown) {
      // Ignore repeated attack input before chaining another landing
      // callback, playing the impact sound or shaking the camera.
      if (S.verb === "throw") return;
      if (isHostageHold && S.t) {
        if (CBZ.game && CBZ.game.cityHostage === S.t) CBZ.game.cityHostage = null;
        S.t.hostage = false; S.t.controlled = false; S.t.alarmed = 8; S.t.fear = 10;
      }
      // what the landing does to him is the game's (Gang City: the street's
      // hurt and the assault it saw); chained onto whatever the hold carried
      const hk = HK(), oc = hk && hk.thrown ? hk.thrown(S.t) : null;
      if (oc && S.opts) {
        const prev = S.opts.onOutcome;
        S.opts.onOutcome = prev ? function (a, b) { try { prev(a, b); } catch (e) {} oc(a, b); } : oc;
      }
      CBZ.fpsPunchAnim && CBZ.fpsPunchAnim(true);   // silent: "ko" is the voice here
      v.release(S, "throw");
      CBZ.sfx && CBZ.sfx("ko");
      CBZ.shake && CBZ.shake(0.3);
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    } else if (isHostageHold && CBZ.cityReleaseHostage) {
      CBZ.cityReleaseHostage(false);
    } else {
      v.release(S, S.t && S.t.dead ? "drop" : "set");              // (nobody sets the dead on their feet: he slides off the shoulder)
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    }
  }
  let swingCombo = 0, lastSwing = -1e9;
  function landPunch(res) {
    const t = res && res.target;
    if (!t || t.dead) return;
    const P = CBZ.player.pos, d = res.dir || { x: 0, z: 1 };
    const mul = (res.dmgMul || 1) * (res.blocked ? 0.25 : 1);
    // THE BLOOD LEDGER IS FED ONCE, by verbs_strike's landing (it knows the
    // blow's real power, zone and contact height). This line used to feed it
    // a second time per punch, which is half of why a fist bled so fast.
    // A FIST KNOCKS A MAN OUT; it does not empty a health bar (systems/
    // vitals.js). Only a long beating of a man already out kills him.
    const VT = CBZ.vitals;
    if (VT) {
      const out = VT.blunt(t, {
        zone: res.zone || "head", power: (res.power != null ? res.power : 0.6) * (res.blocked ? 0.25 : 1),
        weapon: res.kind === "kick" || res.kind === "roundKick" || res.kind === "lowKick" ? "kick" : res.kind === "knee" ? "knee" : "fist",
        heavy: !!res.heavy, by: CBZ.player, dirX: d.x, dirZ: d.z, fromX: P.x, fromZ: P.z,
      });
      if (out === "ko" || out === "dead") res.reaction = "none";      // vitals laid him down already
      else if (out === "knockdown") res.reaction = "knockdown";
    } else if (CBZ.surv) CBZ.surv.hurt(t, 18 * mul, { cause: "beaten to death", fromX: P.x, fromZ: P.z });
    CBZ.sfx && CBZ.sfx("punch");
    CBZ.shake && CBZ.shake(0.18);
  }
  function punch(spec) {
    const v = VB(), pa = me();
    if (!v || !pa) return false;
    if (v.holding(pa)) {
      if (CBZ.game.mode === "city" && v.sessionOf(pa)?.verb === "grab" && CBZ.cityGripPunch && !CBZ.game.cityMeleeWeapon) {
        CBZ.cityGripPunch(pa); // a repeated tap during recovery must never turn into a throw
      } else release(true);
      return true;
    }
    if (CBZ.game.mode === "city" || CBZ.game.mode === "archipelago") {
      if (CBZ.melee && CBZ.melee.trigger) { CBZ.melee.trigger(true); CBZ.melee.trigger(false); return true; }
      return false;
    }
    if (!v.strike) return false;
    CBZ.fpsPunchAnim && CBZ.fpsPunchAnim();
    swingCombo = (CBZ.now - lastSwing < 980) ? swingCombo + 1 : 1;
    lastSwing = CBZ.now;
    const kind = (spec && spec.kind) || (swingCombo % 3 === 0 ? "hook" : (swingCombo % 2 ? "jab" : "cross"));
    const yaw = CBZ.cam ? Math.atan2(-Math.sin(CBZ.cam.yaw), -Math.cos(CBZ.cam.yaw)) : undefined;
    const S = v.strike(pa, null, {
      kind, heavy: !!(spec && spec.heavy), arm: spec && spec.arm,
      faceYaw: yaw, maxLunge: (spec && spec.lunge) ? 0.95 : 0.78,
      candidates: botsInReach, onLand: landPunch,
    });
    if (S && CBZ.sfx) CBZ.sfx("whoosh");
    return !!S;
  }
  function push() {
    const v = VB(), pa = me();
    if (!v || !pa) return;
    CBZ.fpsPunchAnim && CBZ.fpsPunchAnim(true);
    CBZ.sfx && CBZ.sfx("whoosh");
    // out of a grip: shove the man you hold; otherwise whoever is in reach
    const t = v.holding(pa) || v.pick(pa, "shove", { candidates: CANDS() });
    if (t && v.shove(pa, t, { force: true })) { if (CBZ.handVerbs && CBZ.handVerbs.touched) CBZ.handVerbs.touched(t, "shoved"); return; }
    // nobody there: the palms go out at the air
    if (v.strike) v.strike(pa, null, { kind: "shove", candidates: botsInReach });
  }

  // ---- public body API used by disasters / movement modules ----
  CBZ.body = {
    hit,
    fling(a, o) { hit(a, { fromX: o.fromX, fromZ: o.fromZ, dir: o.dir, force: o.force || 6, fling: o.up || 6 }); },
    knockdown(a, o) { hit(a, { fromX: o.fromX, fromZ: o.fromZ, dir: o.dir, force: o.force || 4, knockdown: o.t || 1.3, forceDown: !!(o && o.forceDown), fall: o.fall }); },
    busy, floored, step, phys, flash: flashHead,
  };
  CBZ.grapple = {
    grab, release, punch, push,
    // the player has somebody in his hands (a grab, a carry, a drag)
    holding() { const v = VB(), pa = me(); return !!(v && pa && v.holding(pa)); },
  };

  // ---- input (survival uses unified melee.js 1-button grammar on LMB, shove on RMB) ----
  if (CBZ.melee && CBZ.melee.adapt) {
    CBZ.melee.adapt("survival", {
      ready() { return CBZ.game.mode === "survival" && CBZ.game.state === "playing" && !(CBZ.player && (CBZ.player.dead || CBZ.player.driving)); },
      context(c) {
        const list = botsInReach();
        let bd = 99, down = false;
        const P = CBZ.player && CBZ.player.pos;
        if (P) for (let i = 0; i < list.length; i++) {
          const b = list[i], d = Math.hypot(b.pos.x - P.x, b.pos.z - P.z);
          if (d < bd) { bd = d; down = !!(b.ko > 0 || (CBZ.vitals && CBZ.vitals.cuffable(b))); }
        }
        c.dist = bd; c.down = down; c.cuffed = false;
      },
      strike(spec) {
        const v = VB(), pa = me();
        if (v && pa && v.holding(pa)) { release(true); return true; }
        if (spec.verb === "tackle" && v && v.tackle && pa) {
          const t = v.pick ? v.pick(pa, "tackle", { candidates: botsInReach() }) : null;
          if (t && v.tackle(pa, t, {})) return true;
        }
        return punch(spec);
      },
      guard(on) { if (CBZ.player) CBZ.player._blocking = on ? 1 : 0; if (CBZ.playerChar) CBZ.playerChar.fightStance = !!on; },
    });
  }
  function active() { return CBZ.game.mode === "survival" && CBZ.game.state === "playing" && document.pointerLockElement; }
  document.addEventListener("mousedown", function (e) {
    if (!active()) return;
    if (e.button === 0) {
      e.preventDefault();
      const v = VB(), pa = me();
      if (v && pa && v.holding(pa)) { release(true); return; }
      if (CBZ.melee && CBZ.melee.trigger) CBZ.melee.trigger(true);
      else punch();
    } else if (e.button === 2) { e.preventDefault(); push(); }
  });
  document.addEventListener("mouseup", function (e) {
    if (e.button === 0 && CBZ.game.mode === "survival" && CBZ.melee && CBZ.melee.holding && CBZ.melee.holding()) {
      CBZ.melee.trigger(false);
    }
  });
  addEventListener("keydown", function (e) {
    if (!active() || e.repeat) return;
    if (e.key.toLowerCase() === "e") grab();
  });
  addEventListener("keyup", function (e) {
    if (CBZ.game.mode !== "survival") return;
    if (e.key.toLowerCase() === "e") release(false);   // let go = set down safely
  });

  /* ---- GANG CITY'S KEYS. E belongs to the city's interaction registry
     (city/interactions.js): HOLD E on a person is Grab (Pick up on a man who
     is down), registered by city/restrain.js, and once grabbed he STAYS in
     your hands so you can use his interaction options (I J K L, tap E Drop,
     hold E Cuff, F Put in car). LMB unarmed strikes from the collar grip; a drawn gun keeps
     the trigger (you shoot from behind him). */
  function econOn() { return CBZ.economyMode ? CBZ.economyMode() : CBZ.game.mode === "city"; }
  function cityHands() {
    return econOn() && CBZ.game.state === "playing" && !CBZ.cityMenuOpen &&
      !(CBZ.player && (CBZ.player.dead || CBZ.player.driving));
  }
  addEventListener("keydown", function (e) { if (String(e.key || "").toLowerCase() === "e") eDown = true; }, true);
  addEventListener("keyup", function (e) {
    if (String(e.key || "").toLowerCase() !== "e") return;
    eDown = false;
  });
  addEventListener("blur", function () { eDown = false; });
  document.addEventListener("mousedown", function (e) {
    if (e.button !== 0 || !document.pointerLockElement || !cityHands() && !(CBZ.game && CBZ.game.mode === "escape" && CBZ.game.state === "playing")) return;      // (in the prison as well)
    const v = VB(), pa = me();
    if (!v || !pa || !v.holding(pa)) return;
    if (CBZ.cityHasGun && CBZ.cityHasGun()) return;
    e.preventDefault();
    e.stopImmediatePropagation();          // city/combat.js's punch never sees it
    punch();
  });

  // ---- LATE-WRITE REGISTRY: only a handful of freshly-hit upright bodies ever
  //      need the order-90 rig re-write, yet the old pass walked EVERY bot/ped/
  //      cop each frame just to early-out on each. poseActor (the ONLY place
  //      _lateWrite is armed/cleared) registers actors here; order 90 walks just
  //      this set. _lateStamp is refreshed by every order-24 step — an entry
  //      whose stamp is stale wasn't stepped this frame (the actor left the
  //      world / its arrays), so it's dropped instead of written forever. ----
  const lateSet = new Set();
  let physFrame = 0;          // bumped once per order-24 pass (the stamp epoch)
  let _grFarDt = 0;           // the far bodies' banked time (phone pool, below)

  // ---- per-frame body integration over bots/peds/cops + the player (order 24).
  //      Runs in any non-escape mode (survival bots, city peds & cops) so every
  //      mode gets the shared knockback / fling / knockdown physics. The grab/
  //      throw verbs above stay survival-only (gated by active()). ----
  /* WHO IS THROWN FOR REAL, on a phone: the biggest on the screen of all the
     bodies leaving the ground this frame, decided before any of them does
     (city/ragdoll.js ragdollLeast). The rest never ask. */
  const _off = [];
  function sortFliers() {
    if (CBZ.deviceClass !== "phone" || !CBZ.ragdollLeast) return;
    let n = 0;
    const look = (L) => { if (L) for (let i = 0; i < L.length; i++) { const a = L[i], p = a._phys; if (p && p.air && !p.cheap && a._ragSlot == null && a.char) _off[n++] = a; } };
    look(CBZ.bots); look((CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds); look(CBZ.cityCops); look(CBZ.cityMedics);
    if (!n) return;
    const least = CBZ.ragdollLeast(_off, n);
    if (least > 0) for (let i = 0; i < n; i++) if (CBZ.ragdollEye(_off[i].char) < least) flyCheap(_off[i], _off[i]._phys);
    for (let i = 0; i < n; i++) _off[i] = null;
  }
  CBZ.onUpdate(24, function (dt) {
    if (CBZ.game.mode === "escape") return;
    physFrame++;
    sortFliers();

    for (const b of CBZ.bots) { ensureFall(b); step(b, dt); }
    // THE PHONE POOL (city/peds.js near list): the bodies inside the drawn
    // band's hold every frame; the rest one frame in four on the time they
    // banked (a far knockdown still runs out, a far fall still lands)
    const nearL = CBZ.cityPedsNear && CBZ.cityPedsNear();
    if (nearL) {
      for (let i = 0; i < nearL.length; i++) {
        const a = nearL[i]; a._grNear = physFrame;
        if (!a._phys && !a.dead && !a._fallSeen) continue;
        ensureFall(a); step(a, dt);
      }
      _grFarDt += dt;
      if ((physFrame & 3) === 0) {
        const fdt = Math.min(_grFarDt, 0.3); _grFarDt = 0;
        const L = CBZ.cityPeds;
        for (let i = 0; i < L.length; i++) {
          const a = L[i]; if (a._grNear === physFrame) continue;
          if (!a._phys && !a.dead && !a._fallSeen) continue;
          ensureFall(a); step(a, fdt);
        }
      }
    } else if (CBZ.cityPeds) for (let i = 0; i < CBZ.cityPeds.length; i++) {
      const a = CBZ.cityPeds[i];
      if (!a._phys && !a.dead && !a._fallSeen) continue;
      ensureFall(a); step(a, dt);
    }
    if (CBZ.cityCops) for (let i = 0; i < CBZ.cityCops.length; i++) { ensureFall(CBZ.cityCops[i]); step(CBZ.cityCops[i], dt); }
    if (CBZ.cityMedics) for (let i = 0; i < CBZ.cityMedics.length; i++) { ensureFall(CBZ.cityMedics[i]); step(CBZ.cityMedics[i], dt); }

    // the player's own knockback slide (knockdown/thrown handled in physics.js)
    const P = CBZ.player;
    if (P._phys && !P.dead) {
      const p = P._phys;
      if ((Math.abs(p.kx) > 0.02 || Math.abs(p.kz) > 0.02) && !(p.down > 0)) {
        // the one mover, standing: swept, slid along the wall, its push spent
        _standO.clearRadius = P.radius || 0.38;
        const sw = CBZ.bodyMove ? CBZ.bodyMove(P, p.kx * dt, 0, p.kz * dt, _standO) : null;
        if (!sw) { P.pos.x += p.kx * dt; P.pos.z += p.kz * dt; }
        else if (sw.hit || sw.pushed) { const vn = p.kx * sw.nx + p.kz * sw.nz; if (vn < 0) { p.kx -= vn * sw.nx; p.kz -= vn * sw.nz; } }
        const dec = Math.pow(0.0009, dt); p.kx *= dec; p.kz *= dec;
      }
      if (p.fl > 0) p.fl = Math.max(0, p.fl - dt);
    }
  });

  // ---- LATE rig write (order 90): re-apply the limb flail for UPRIGHT bodies
  //      that are still ringing from a hit. animChar (orders 30-46) and
  //      facial/reactions (88/89) all write the rig after our order-24 step, so
  //      an upright walking ped's shock flail must be layered on AFTER them or
  //      it gets stomped. Owned (air/down) bodies already wrote at 24 (animChar
  //      is skipped for them), so we only touch flagged upright actors here. ----
  function lateWrite(a) {
    const p = a && a._phys; if (!p || !p._lateWrite) return;
    if (p.air || p.down > 0 || p.heldBy) return;   // owned bodies wrote at step()
    writeRag(a, p);
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(a.char || (a.isPlayer ? CBZ.playerChar : null));
  }
  //      Registry-driven: iterate only the actors poseActor armed this frame
  //      (lateSet, usually empty or a handful) instead of every bot/ped/cop.
  //      lateWrite keeps its own air/down/held early-outs, so behaviour for a
  //      registered actor is byte-identical to the old full scan.
  CBZ.onUpdate(90, function () {
    if (CBZ.game.mode === "escape") return;
    if (!lateSet.size) return;
    for (const a of lateSet) {
      const p = a._phys;
      // stale: flag cleared, or the actor wasn't stepped at order 24 this frame
      // (removed from the world arrays) — drop it rather than write forever.
      if (!p || !p._lateWrite || p._lateStamp !== physFrame) { lateSet.delete(a); continue; }
      lateWrite(a);
    }
  });
})();
