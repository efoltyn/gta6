/* ============================================================
   systems/gunfx.js — THE ROUND YOU SEE. Every game, every gun.

   One system draws what a gunshot looks like, from the muzzle to whatever
   stops the round: Gang City (NPCs, cops, gunships, the player's own
   rounds through fpsmode.js), NPC War (src/battle/fire.js flies its own
   ballistics and draws through here), the prison and Warlord. Missiles,
   rockets and shells in flight are weapons/munitions.js (their bodies,
   motor flares and smoke), which every launcher shares the same way.

     CBZ.tracer(from, to, opts)  — a FLOWN round: it leaves at its cartridge's
                                   speed, is drawn as a tracer or a faint ball
                                   streak, and on arrival stops in its target
                                   or flies on to the wall/ground behind it
                                   (see THE ROUND below). Returns its record.
     CBZ.roundStreak(...)        — the one look of a round in flight (tracer /
                                   ball), for callers that fly their own.
     CBZ.muzzleFlash(pos, opts)  — a hot core + (opts.dir) a plume of burning
                                   gas thrown down the bore, sized by the gun.
     CBZ.ejectBrass(pos, r, o)   — the spent case: instanced, it lands and stays.
     CBZ.tracerStreak(...)       — the raw instanced streak those draw with.

   SUPPRESSION (combat-realism pass): being shot AT and missed should still
   cost you something, or "incoming fire" is purely cosmetic. tracer()
   already computes `inc` (0..1, how close a round's closest approach came to
   a target) for the player's own camera — that EXACT near-miss test is now
   reused, generically, against any target passed as opts.targetActor (an
   NPC defender, a guard, anyone with a {x,y,z}-ish .pos), so a shot that
   buzzes a ped's head rattles THEM too, not just the player. A connecting
   `inc` above SUPPRESS_THRESH stacks a decaying "rattled" meter on the
   target (an internal WeakMap keyed by the target object itself — CBZ.player
   included, so no actor needs a reserved field) that callers read via
   CBZ.suppressionLevel(actor)
   (0 = composed, 1 = freshly buzzed) and CBZ.suppressionAccuracyMul(actor)
   (a ready-to-multiply 1..~1.6 spread/sway penalty). Pure data — gunfx.js
   never touches anyone's aim itself; fpsmode.js (player) folds the mul into
   its spread cone, and any NPC shooter can do the same with zero coupling
   back to this file. Decays linearly over SUPPRESS_DECAY seconds back to 0.
     CBZ.bulletImpact(pos,n,o)   — impact burst; o.power scales it by
                                   CALIBER. o.material (+ o.object,
                                   o.color) = the SURFACE that was hit:
                                   it throws chips + dust of THAT
                                   material through CBZ.debris (sparks
                                   only off metal). o.kind "chip" +
                                   o.color = paint flecks off a car.
     CBZ.bulletHole(pos, n, o)   — PERSISTENT pocked decal (pooled;
                                   cap + draw distance ride the LIVE
                                   quality tier, oldest recycled).
                                   o.parent mounts it on a car body
                                   so the hole RIDES the car.
                                   o.mm = the round's BORE in millimetres
                                   (the honest input); o.size is the
                                   legacy metres-wide dial, rescaled onto
                                   the same law by WOUND_DECAL_V2.

   WHY the holes: the evidence a firefight leaves is half its drama —
   a wall you magdumped must STAY pocked, and a 7.62 hole must read
   bigger than a 9mm (o.mm / o.size carries the caliber). What it must
   NOT do is read bigger than the thing it hit: see boreMm()/SPREAD for the
   25-46 cm craters this used to stamp for a pistol round.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.scene) return;
  const THREE = window.THREE;
  const scene = CBZ.scene;

  // DETERMINISM (owner rule): this file used raw Math.random() for every
  // sprite/particle jitter — harmless-looking cosmetic VFX, but the project
  // rule is no Math.random() ANYWHERE, full stop, so a file already open for
  // the combat-realism pass gets fixed here too. Seeded LCG, same formula as
  // every other file in the codebase.
  let _s = 50321;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }

  // ---- SUPPRESSION STATE (c) -------------------------------------------------
  // A WeakMap keyed by the target object itself (CBZ.player, a ped/cop actor —
  // anything with a .pos) so nobody needs a reserved field on actors they
  // don't own. Value: { t: secondsRemainingAtFullStrength-ish counter, peak }.
  // We store a simple decaying TIMER (not a 0..1 level) so re-triggering while
  // already suppressed EXTENDS the clock instead of needing max() bookkeeping
  // at every read site; level is derived from the timer at read time.
  const SUPPRESS_THRESH = 0.22;   // near-miss `inc` below this is "not close enough to flinch"
  const SUPPRESS_DECAY = 3.2;     // seconds for a fresh max-strength flinch to fully decay
  const SUPPRESS_MAX_MUL = 1.65;  // worst-case spread/sway multiplier at peak suppression
  const suppression = new WeakMap();

  // tick every live suppression timer down. Lazily walks a side-list of
  // recently-touched targets (a WeakMap can't be iterated) so this stays
  // cheap regardless of how many actors exist in the city.
  const suppressedRecent = [];
  // mark `target` as freshly shot-at-and-missed, strength 0..1 (how close the
  // round's closest approach came). Re-triggering refreshes/extends the timer
  // rather than just overwriting it, so a hail of near-misses keeps someone
  // rattled instead of each shot resetting to the same single-shot decay.
  function noteSuppressed(target, strength) {
    if (!target || strength <= 0) return;
    const cur = suppression.get(target);
    const add = strength * SUPPRESS_DECAY;
    const t = cur ? Math.min(SUPPRESS_DECAY * 1.6, cur.t + add * 0.6) : add;
    suppression.set(target, { t, peak: cur ? Math.max(cur.peak, strength) : strength });
    if (suppressedRecent.indexOf(target) < 0) suppressedRecent.push(target);
  }
  // 0 (composed) .. 1 (freshly buzzed) — callers that want a raw "how rattled"
  // read (HUD shake, AI morale, etc.) rather than the ready-to-use multiplier.
  CBZ.suppressionLevel = function (target) {
    const s = target && suppression.get(target);
    if (!s || s.t <= 0) return 0;
    return Math.max(0, Math.min(1, s.t / SUPPRESS_DECAY));
  };
  // ready-to-multiply accuracy/aim-sway penalty: 1 = unaffected, up to
  // SUPPRESS_MAX_MUL at peak. Quadratic ease so a faint near-miss barely
  // registers but a close shave genuinely throws the aim off.
  CBZ.suppressionAccuracyMul = function (target) {
    const lvl = CBZ.suppressionLevel(target);
    if (lvl <= 0) return 1;
    return 1 + (SUPPRESS_MAX_MUL - 1) * lvl * lvl;
  };
  CBZ.onAlways(53, function (dt) {
    for (let i = suppressedRecent.length - 1; i >= 0; i--) {
      const tgt = suppressedRecent[i];
      const s = suppression.get(tgt);
      if (!s) { suppressedRecent.splice(i, 1); continue; }
      s.t -= dt;
      if (s.t <= 0) { suppression.delete(tgt); suppressedRecent.splice(i, 1); }
    }
  });

  // Generic near-miss closest-approach test, factored out of the player-only
  // check tracer() used to do inline (SAME math, now reusable for any actor
  // with a .pos). Returns 0..1 (0 = not close / not heading at them, 1 =
  // dead-on) for a shot segment from→to versus a point at (px,py,pz).
  function closestApproachInc(from, to, px, py, pz) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len2 = dx * dx + dy * dy + dz * dz;
    const ox = px - from.x, oy = py - from.y, oz = pz - from.z;
    if (len2 <= 16 || ox * ox + oy * oy + oz * oz <= 16) return 0;
    let t = (ox * dx + oy * dy + oz * dz) / len2;
    if (t <= 0.45) return 0;          // travelling toward the target's half of the line
    if (t > 1) t = 1;
    const mx = from.x + dx * t - px, my = from.y + dy * t - py, mz = from.z + dz * t - pz;
    const miss = Math.sqrt(mx * mx + my * my + mz * mz);
    return miss < 3.4 ? 1 - miss / 3.4 : 0;
  }

  // ---- pooled muzzle-flash sprites (hot incandescent core + optical star bloom) ----
  let flashTex = null;
  function makeFlashTex() {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const x = c.getContext("2d");
    // Soft outer molten-orange halo
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 62);
    g.addColorStop(0.0, "rgba(255,254,235,1)");
    g.addColorStop(0.16, "rgba(255,228,135,0.92)");
    g.addColorStop(0.38, "rgba(255,148,38,0.48)");
    g.addColorStop(0.68, "rgba(235,72,12,0.14)");
    g.addColorStop(1.0, "rgba(180,35,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    // Crisp subtle 6-ray star glint
    x.save();
    x.translate(64, 64);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI + (i % 2) * 0.08;
      const len = i % 2 === 0 ? 54 : 38;
      x.save();
      x.rotate(a);
      const rg = x.createLinearGradient(-len, 0, len, 0);
      rg.addColorStop(0.0, "rgba(255,110,18,0)");
      rg.addColorStop(0.32, "rgba(255,175,55,0.28)");
      rg.addColorStop(0.5, "rgba(255,250,215,0.72)");
      rg.addColorStop(0.68, "rgba(255,175,55,0.28)");
      rg.addColorStop(1.0, "rgba(255,110,18,0)");
      x.fillStyle = rg;
      x.beginPath();
      x.moveTo(-len, 0); x.lineTo(0, -3.5); x.lineTo(len, 0); x.lineTo(0, 3.5);
      x.closePath(); x.fill();
      x.restore();
    }
    x.restore();
    const tex = new THREE.CanvasTexture(c);
    return (CBZ.freeCanvasAfterUpload ? CBZ.freeCanvasAfterUpload(tex) : tex);
  }
  const flashPool = [];
  const liveFlashes = [];
  function takeFlash() {
    let s = flashPool.pop();
    if (!s) {
      if (!flashTex) flashTex = makeFlashTex();
      s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: flashTex, transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      s.renderOrder = 9;
      scene.add(s);
    }
    return s;
  }

  // ---- pooled dynamic muzzle point lights (made at load, idle at intensity 0,
  //      never toggled visible so Three.js r128 never recompiles scene shaders) ----
  const FL_CAP = 2;
  const flLights = [];
  let flHead = 0, flSeq = 0;
  function ensureFlashLights() {
    if (flLights.length) return flLights;
    for (let i = 0; i < FL_CAP; i++) {
      const l = new THREE.PointLight(0xffa63e, 0, 9, 2);
      l.visible = true;
      l.name = "gunfx-muzzle-light";
      scene.add(l);
      flLights.push({ light: l, life: 0, max: 0.05, peak: 0, gen: 0 });
    }
    return flLights;
  }
  function triggerFlashLight(pos, base, life, colorHex) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam) {
      const dx = pos.x - cam.x, dy = pos.y - cam.y, dz = pos.z - cam.z;
      if (dx * dx + dy * dy + dz * dz > 42 * 42) return null;
    }
    const pool = ensureFlashLights();
    const slot = pool[flHead]; flHead = (flHead + 1) % FL_CAP;
    const night = Math.min(1, CBZ.nightAmount || 0);
    const gen = (++flSeq) >>> 0;
    slot.gen = gen;
    slot.life = slot.max = Math.max(0.04, life * 1.15);
    slot.peak = Math.min(5.0, (1.8 + base * 2.4) * (1 + night * 0.85));
    slot.light.color.setHex(colorHex != null ? colorHex : 0xffaa42);
    slot.light.distance = Math.min(16, 6.5 + base * 5.0);
    slot.light.intensity = slot.peak;
    slot.light.position.set(pos.x, pos.y, pos.z);
    return { slot: slot, gen: gen };
  }

  /* ---- THE FLASH HAS A REAL FIREARM SILHOUETTE.
     Instead of a smooth LatheGeometry cone, each flash is ONE InstancedMesh
     instance built from 5 intersecting flame cards (3 longitudinal flame-jet +
     compensator side-vent cards around the bore + 2 tilted crown starburst
     cards at the muzzle), rolled randomly around the bore per shot so every
     round in a burst has a distinct, jagged, incandescent flame silhouette.
     opts.dir is the bore (a unit vector); without it the flash is the core. ---- */
  const PL_CAP = 64;
  let plMesh = null, plHead = 0, plSeq = 0;
  const plLife = new Float32Array(PL_CAP), plMax = new Float32Array(PL_CAP), plGen = new Uint32Array(PL_CAP);
  const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
  function killPlume(i) {
    if (i < 0 || i >= PL_CAP) return;
    plLife[i] = 0;
    plMax[i] = 0;
    plGen[i] = (++plSeq) >>> 0;
    if (plMesh) {
      plMesh.setMatrixAt(i, ZERO_M);
      plMesh.setColorAt(i, _plC.setRGB(0, 0, 0));
      plMesh.instanceMatrix.needsUpdate = true;
      if (plMesh.instanceColor) plMesh.instanceColor.needsUpdate = true;
    }
  }
  let plumeTex = null;
  function makePlumeTex() {
    // 256x128 two-panel atlas:
    //   LEFT  (0..128):   longitudinal jagged flame jet + compensator side vents
    //   RIGHT (128..256): front-facing 6-petal spiky starburst crown
    // CanvasTexture flipY=true -> bottom (y=128) is UV v=0 (muzzle crown), top (y=0) is UV v=1 (flame tip).
    const c = document.createElement("canvas"); c.width = 256; c.height = 128;
    const x = c.getContext("2d");
    x.clearRect(0, 0, 256, 128);

    // Helper: tapered fiery flame tongue from (x0,y0) to (x1,y1) with layered red-orange -> amber -> white-yellow core
    function tongue(x0, y0, x1, y1, w0, w1, hot) {
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L;
      const layers = [
        { wm: 1.55, lm: 1.04, c0: "rgba(255,95,12,0.52)", c1: "rgba(220,45,4,0.22)", c2: "rgba(180,20,0,0)" },
        { wm: 0.95, lm: 0.94, c0: "rgba(255,186,48,0.88)", c1: "rgba(255,112,18,0.52)", c2: "rgba(240,55,6,0)" },
        { wm: 0.44 * (hot || 1), lm: 0.72 * (hot || 1), c0: "rgba(255,254,225,0.98)", c1: "rgba(255,222,105,0.68)", c2: "rgba(255,150,30,0)" },
      ];
      for (let li = 0; li < layers.length; li++) {
        const Lr = layers[li];
        const ex = x0 + dx * Lr.lm, ey = y0 + dy * Lr.lm;
        const a0 = w0 * Lr.wm, a1 = w1 * Lr.wm;
        const mx = x0 + dx * Lr.lm * 0.42, my = y0 + dy * Lr.lm * 0.42;
        const am = (a0 * 0.68 + a1 * 0.32) * 1.12;
        const gr = x.createLinearGradient(x0, y0, ex, ey);
        gr.addColorStop(0.0, Lr.c0);
        gr.addColorStop(0.55, Lr.c1);
        gr.addColorStop(1.0, Lr.c2);
        x.fillStyle = gr;
        x.beginPath();
        x.moveTo(x0 - nx * a0 * 0.65, y0 - ny * a0 * 0.65);
        x.quadraticCurveTo(mx - nx * am, my - ny * am, ex, ey);
        x.quadraticCurveTo(mx + nx * am, my + ny * am, x0 + nx * a0 * 0.65, y0 + ny * a0 * 0.65);
        x.closePath();
        x.fill();
      }
    }

    // ---- LEFT PANEL: Longitudinal flame jet + angled side compensator vents ----
    x.save();
    x.beginPath(); x.rect(2, 2, 124, 124); x.clip();
    // Side muzzle-brake / flash-hider gas vents blasting outward at ~65 deg
    tongue(64, 112, 13, 93, 9.5, 1.0, 0.85);
    tongue(64, 112, 115, 91, 9.0, 1.0, 0.85);
    tongue(64, 108, 25, 76, 7.5, 0.8, 0.72);
    tongue(64, 108, 103, 74, 7.2, 0.8, 0.72);
    // Jagged multi-forked forward propellant jet
    tongue(64, 114, 46, 46, 9.0, 0.8, 0.78);
    tongue(64, 114, 83, 42, 8.8, 0.8, 0.78);
    tongue(64, 114, 55, 22, 10.5, 0.8, 0.92);
    tongue(64, 114, 73, 18, 10.2, 0.8, 0.92);
    tongue(64, 116, 64, 9, 13.0, 0.8, 1.05);
    // Blazing white-hot crown core at barrel tip
    const cg = x.createRadialGradient(64, 112, 1, 64, 112, 22);
    cg.addColorStop(0.0, "rgba(255,255,242,1)");
    cg.addColorStop(0.35, "rgba(255,224,115,0.88)");
    cg.addColorStop(0.75, "rgba(255,118,22,0.34)");
    cg.addColorStop(1.0, "rgba(255,60,0,0)");
    x.fillStyle = cg; x.beginPath(); x.arc(64, 112, 22, 0, Math.PI * 2); x.fill();
    // Incandescent spark streaks spraying off the flame tips (deterministic)
    const lSparks = [
      [58, 18, 54, 7], [71, 16, 76, 6], [42, 44, 34, 33], [88, 40, 96, 29],
      [22, 82, 11, 75], [107, 80, 118, 72], [49, 30, 44, 19], [79, 28, 85, 17],
      [34, 62, 24, 53], [94, 58, 104, 49], [64, 24, 63, 11], [66, 36, 69, 25],
    ];
    x.lineCap = "round";
    for (let i = 0; i < lSparks.length; i++) {
      const sp = lSparks[i];
      x.strokeStyle = i % 2 ? "rgba(255,245,195,0.9)" : "rgba(255,190,72,0.85)";
      x.lineWidth = i % 3 === 0 ? 1.8 : 1.2;
      x.beginPath(); x.moveTo(sp[0], sp[1]); x.lineTo(sp[2], sp[3]); x.stroke();
    }
    x.restore();

    // ---- RIGHT PANEL: Front-facing 6-petal spiky starburst crown ----
    x.save();
    x.beginPath(); x.rect(130, 2, 124, 124); x.clip();
    const rcx = 192, rcy = 64;
    // 6 main asymmetric jagged petals + 6 secondary short needles
    const petals = [
      [0.08, 54, 10.5], [1.12, 48, 9.5], [2.06, 56, 10.5],
      [3.18, 46, 9.2], [4.22, 53, 10.2], [5.28, 49, 9.6],
      [0.60, 31, 6.2], [1.60, 34, 6.5], [2.62, 29, 5.8],
      [3.68, 33, 6.4], [4.74, 30, 6.0], [5.78, 32, 6.2],
    ];
    for (let i = 0; i < petals.length; i++) {
      const a = petals[i][0], r = petals[i][1], w = petals[i][2];
      tongue(rcx, rcy, rcx + Math.cos(a) * r, rcy + Math.sin(a) * r, w, 0.7, i < 6 ? 1.0 : 0.75);
    }
    // Blazing core
    const rg = x.createRadialGradient(rcx, rcy, 1, rcx, rcy, 24);
    rg.addColorStop(0.0, "rgba(255,255,245,1)");
    rg.addColorStop(0.32, "rgba(255,228,125,0.92)");
    rg.addColorStop(0.68, "rgba(255,122,22,0.42)");
    rg.addColorStop(1.0, "rgba(255,55,0,0)");
    x.fillStyle = rg; x.beginPath(); x.arc(rcx, rcy, 24, 0, Math.PI * 2); x.fill();
    // Radial spark flecks
    for (let i = 0; i < 12; i++) {
      const a = i * 0.52 + 0.25, r0 = 32 + (i % 3) * 8, r1 = r0 + 7 + (i % 2) * 5;
      x.strokeStyle = i % 2 ? "rgba(255,244,195,0.9)" : "rgba(255,182,62,0.8)";
      x.lineWidth = 1.4;
      x.beginPath();
      x.moveTo(rcx + Math.cos(a) * r0, rcy + Math.sin(a) * r0);
      x.lineTo(rcx + Math.cos(a) * r1, rcy + Math.sin(a) * r1);
      x.stroke();
    }
    x.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return (CBZ.freeCanvasAfterUpload ? CBZ.freeCanvasAfterUpload(tex) : tex);
  }
  function buildFlashCardGeo() {
    const pos = [], uv = [], idx = [];
    let vi = 0;
    function pushQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1) {
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      vi += 4;
    }
    // 3 intersecting longitudinal flame cards around bore (+Y), mapped to LEFT atlas panel
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI;
      const ca = Math.cos(a), sa = Math.sin(a);
      pushQuad(
        -ca, -0.09, -sa,   ca, -0.09, sa,
         ca,  1.00,  sa,  -ca,  1.00, -sa,
        0.01, 0.02, 0.49, 0.98
      );
    }
    // 2 tilted front-facing starburst crown cards near barrel tip, mapped to RIGHT atlas panel
    const cr = 0.95;
    pushQuad(
      -cr, 0.03 - 0.03, -cr,   cr, 0.03 + 0.03, -cr,
       cr, 0.03 + 0.03,  cr,  -cr, 0.03 - 0.03,  cr,
      0.51, 0.02, 0.99, 0.98
    );
    pushQuad(
      -cr, 0.09 + 0.03, -cr,   cr, 0.09 - 0.03, -cr,
       cr, 0.09 - 0.03,  cr,  -cr, 0.09 + 0.03,  cr,
      0.51, 0.02, 0.99, 0.98
    );
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  function ensurePlume() {
    if (plMesh) return plMesh;
    if (!plumeTex) plumeTex = makePlumeTex();
    const geo = buildFlashCardGeo();
    const mat = new THREE.MeshBasicMaterial({ map: plumeTex, color: 0xffffff, transparent: true, opacity: 0.96,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    plMesh = new THREE.InstancedMesh(geo, mat, PL_CAP);
    plMesh.name = "gunfx-flash-plumes"; plMesh.userData.fx = true;
    plMesh.frustumCulled = false; plMesh.renderOrder = 9;
    for (let i = 0; i < PL_CAP; i++) { plMesh.setMatrixAt(i, ZERO_M); plMesh.setColorAt(i, _plC.setRGB(0, 0, 0)); }
    plMesh.instanceMatrix.needsUpdate = true;
    if (plMesh.instanceColor) plMesh.instanceColor.needsUpdate = true;
    scene.add(plMesh);
    return plMesh;
  }
  const _plC = new THREE.Color(), _plQ = new THREE.Quaternion(), _plSpinQ = new THREE.Quaternion(), _plS = new THREE.Vector3(), _plP = new THREE.Vector3(), _plD = new THREE.Vector3(), _plM = new THREE.Matrix4();

  CBZ.muzzleFlash = function (pos, opts) {
    opts = opts || {};
    if (CBZ.gunHold) CBZ.gunHold.shotFrom(pos, opts.shooter);
    const s = takeFlash();
    s.position.set(pos.x, pos.y, pos.z);
    const base = opts.scale || 1;
    const dir = opts.dir;
    // with a 3D starburst card flash, the sprite is a tight hot crown core bloom
    const sc = base * (dir ? 0.56 : 1.0) * (0.8 + rng() * 0.4);
    s.scale.set(sc, sc, sc);
    // pooled sprites keep their last tint/peak/rotation — reset every take
    s.material.color.setHex(opts.color != null ? opts.color : 0xffffff);
    s.material.rotation = rng() * Math.PI * 2;
    const peak = opts.peak != null ? opts.peak : 1;
    s.material.opacity = peak;
    s.visible = true;
    const life = opts.life || 0.06;
    // AN NPC'S FLASH IS ON HIS GUN. The shot is decided in the brain pass,
    // before the arms take their final pose; reAnchor() (late update, after
    // every pose layer) moves this flash onto the barrel the player is
    // looking at. Depth-tested, so it is never painted through his own body
    // or a wall (the old always-on-top sprite read as a light floating near
    // the man, not a gun going off).
    const actor = opts.actor && opts.actor.group ? opts.actor : null;
    s.material.depthTest = !!actor;
    const roll = rng() * Math.PI * 2;
    const rec = { spr: s, life: life, max: life, peak: peak, actor: actor, pl: -1, plGen: 0, len: 0, r: 0, roll: roll,
      fl: null, dx: dir ? dir.x : 0, dy: dir ? dir.y : 0, dz: dir ? dir.z : 0 };
    liveFlashes.push(rec);
    if (actor) { reAnchor(rec); }
    // Brief warm dynamic muzzle flash light for nearby shots
    rec.fl = triggerFlashLight(s.position, base, life, opts.color);
    if (dir) {
      const M = ensurePlume();
      _plD.set(dir.x, dir.y, dir.z);
      if (_plD.lengthSq() > 1e-6) {
        _plD.normalize();
        const i = plHead; plHead = (plHead + 1) % PL_CAP;
        const gen = (++plSeq) >>> 0;
        plGen[i] = gen;
        const len = base * (0.85 + rng() * 0.42), r = base * (0.42 + rng() * 0.16);
        rec.pl = i; rec.plGen = gen; rec.len = len; rec.r = r;
        if (actor) {
          _plD.set(rec.dx, rec.dy, rec.dz);
          if (_plD.lengthSq() > 1e-6) _plD.normalize(); else _plD.set(0, 0, -1);
          _plP.copy(s.position);
        } else {
          _plP.set(pos.x, pos.y, pos.z);
        }
        _plQ.setFromUnitVectors(UP, _plD);
        _plSpinQ.setFromAxisAngle(UP, roll);
        _plQ.multiply(_plSpinQ);
        _plS.set(r, len, r);
        _plM.compose(_plP, _plQ, _plS);
        M.setMatrixAt(i, _plM);
        M.setColorAt(i, _plC.setHex(opts.color != null ? opts.color : 0xffba5c));
        plLife[i] = plMax[i] = life * 0.92;
        M.instanceMatrix.needsUpdate = true;
        if (M.instanceColor) M.instanceColor.needsUpdate = true;
        // Subtle propellant smoke puff off the barrel on close-up shots
        const cam = CBZ.camera && CBZ.camera.position;
        if (cam && puffTex && puffs.length) {
          const cdx = _plP.x - cam.x, cdy = _plP.y - cam.y, cdz = _plP.z - cam.z;
          if (cdx * cdx + cdy * cdy + cdz * cdz < 24 * 24) {
            const pf = puffs[puffIdx]; puffIdx = (puffIdx + 1) % puffs.length;
            pf.spr.material.map = puffTex;
            pf.spr.material.color.setHex(0xd8d3c8);
            pf.spr.material.blending = THREE.NormalBlending;
            pf.spr.position.set(_plP.x + _plD.x * 0.14, _plP.y + _plD.y * 0.14, _plP.z + _plD.z * 0.14);
            const ps = Math.min(0.26, 0.10 + base * 0.14);
            pf.spr.scale.set(ps, ps, ps);
            pf.spr.material.opacity = 0.22;
            pf.spr.visible = true;
            pf.life = pf.max = 0.28;
            pf.grow = 3.2;
            pf.peak = 0.22;
            pf.vx = _plD.x * 1.1; pf.vy = 0.55 + _plD.y * 0.4; pf.vz = _plD.z * 1.1;
          }
        }
      }
    }
    return s;
  };

  /* ---- reAnchor: put a live NPC flash on the gun as it is DRAWN this frame.
     Measured before this existed (173 NPC shots, a gang firefight): the flash
     plume ran a median 43 degrees off the gun's own barrel (p90 130: out the
     side or the back of the gun), and a body drawn as a far stand-in left
     its flash up to metres off it. Now: a visible gun -> its muzzle point and
     its bore (the weapon model's local -Z, weapons/appearances); a body not
     drawn as a rig -> his chest, half a metre down the line of fire. ---- */
  const _raM = new THREE.Vector3(), _raB = new THREE.Vector3();
  function reAnchor(f) {
    if (!f || f.life <= 0) return;
    const a = f.actor;
    if (!a || a.dead || !a.group) return;
    const pr = a._weaponProp;
    let ok = false;
    if (pr && pr.visible && pr.userData && pr.userData.muzzle && a.group.visible) {
      // Update the full character hierarchy first so the hand socket & weapon
      // world matrix match the current frame's arm pose (never 1 frame stale).
      a.group.updateMatrixWorld(true);
      pr.updateMatrixWorld(true);
      pr.localToWorld(_raM.copy(pr.userData.muzzle));
      _raB.copy(pr.userData.muzzle); _raB.z -= 1;
      pr.localToWorld(_raB).sub(_raM);
      if (_raB.lengthSq() > 1e-6) {
        _raB.normalize();
        f.spr.position.copy(_raM);
        f.dx = _raB.x; f.dy = _raB.y; f.dz = _raB.z;
        ok = true;
      }
    }
    if (!ok && a.pos) {
      const L = Math.hypot(f.dx, f.dy, f.dz) || 1;
      f.spr.position.set(a.pos.x + f.dx / L * 0.55, (a.pos.y || 0) + 1.35 + f.dy / L * 0.55, a.pos.z + f.dz / L * 0.55);
    }
    if (f.fl && f.fl.slot.gen === f.fl.gen && f.fl.slot.life > 0) {
      f.fl.slot.light.position.copy(f.spr.position);
    }
    // Never resurrect a plume slot whose timer already expired (plLife is 0.92*life,
    // so priority 54.5 zeroes the matrix before f.life reaches 0) or that was
    // recycled by a newer shot.
    if (f.pl >= 0) {
      if (plMesh && plLife[f.pl] > 0 && plGen[f.pl] === f.plGen) {
        _plD.set(f.dx, f.dy, f.dz);
        if (_plD.lengthSq() > 1e-6) {
          _plD.normalize();
          _plQ.setFromUnitVectors(UP, _plD);
          _plSpinQ.setFromAxisAngle(UP, f.roll || 0);
          _plQ.multiply(_plSpinQ);
          _plS.set(f.r, f.len, f.r);
          _plM.compose(f.spr.position, _plQ, _plS);
          plMesh.setMatrixAt(f.pl, _plM);
          plMesh.instanceMatrix.needsUpdate = true;
        }
      } else {
        f.pl = -1;
      }
    }
  }
  // after every pose layer (animChar 34-36, the NPC aim pass 90.5, the late
  // hand layers 91-92), before the frame is drawn
  if (CBZ.onUpdate) CBZ.onUpdate(99.9, function () {
    for (let i = 0; i < liveFlashes.length; i++) { const f = liveFlashes[i]; if (f.actor) reAnchor(f); }
  });

  /* ============================================================ THE ROUND
     CBZ.tracer(from, to, opts) — EVERY SHOT THE GAME DRAWS FOR A GUN THAT
     IS NOT THE PLAYER'S OWN (and the player's own hitscan pistols, SMGs and
     shotguns, through fpsmode.js).

     WHAT WAS SLOP. A shot was a 1-pixel line from the muzzle to the target,
     drawn whole in the frame the trigger broke and faded 70 ms later: a
     laser, not a bullet. A round coming AT you foreshortened to a dot, so a
     fat additive "bolt" and a flash three times too big were bolted on to
     make incoming fire legible. A round that missed you simply ended in the
     air beside you: no dust, no crack, no hole in the wall behind you.

     WHAT IT IS NOW. The round FLIES: it leaves the muzzle at its cartridge's
     velocity (weapons/ballistics.js CART, by the shooter's weapon) and
     covers the distance in the time it takes. What the eye keeps of it is
     what a real one leaves:
       - a BALL round (every pistol, every civilian rifle) is a faint warm
         streak, a few metres of motion blur, visible only near the lens;
       - a TRACER (every Nth round of a belt: GUN.tracer, the last rounds of
         a rifle magazine: GUN.tracerLast, or opts.tracer) is a burning red
         or green line that reads at 400 m, coloured by the cartridge.
     Where it ends depends on what it did (opts.hit, decided by the caller's
     own roll BEFORE it draws):
       hit true    it stops in the target. If the target is YOU in a car or
                   an aircraft it strikes the machine: sparks off the body, a
                   hole that rides the panel, a spider web in the glass.
       hit false   it goes past and flies on until the world stops it (the
                   LOS grid, the ground): dust off the dirt, chips off the
                   wall, a hole that stays. One passing within a couple of
                   metres of your head CRACKS (supersonic) or WHIZZES.
       undefined   it ends at `to` (callers that resolve their own impact).
     opts: weapon (a GUN key or an NPC weapon name), mm, v (m/s), tracer,
     belt (every Nth), color, hit, shooter, targetActor, muzzle (false: no
     flash), muzzleScale, brass (false: no case), byPlayer.
     ======================================================================== */
  const RD_CAP = 160;
  const RD = [];
  for (let i = 0; i < RD_CAP; i++) {
    RD.push({ on: false, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0, len: 0, s: 0, v: 0, end: 0,
      tracer: false, col: 0, mm: 9, hit: undefined, phase: 0, snap: false, mine: false, tgtP: false,
      bx: 0, by: 0, bz: 0, nx: 0, ny: 0, nz: 0, obj: null, ground: false, mat: null, exact: false, surf: null, scol: undefined });
  }
  let rdHead = 0, rdLive = 0;
  // Reliable hit and flash can arrive in either order. An observer's
  // projectile ends at the shooter's measured travel distance. Scope
  // serials by peer and bound the short history even under heavy fire.
  const earlyEnds = [];
  // A room can reuse the same numeric peer and serial. Retired slots
  // also matter here, since they absorb a late impact after flight ends.
  CBZ.clearPeerRounds = function (id) {
    for (let i = earlyEnds.length - 1; i >= 0; i--) {
      if (id == null || earlyEnds[i].id === id) earlyEnds.splice(i, 1);
    }
    for (const r of RD) {
      if (!r.serial || (id != null && r.peer !== id)) continue;
      if (r.on) { r.on = false; rdLive--; }
      r.serial = r.peer = 0;
    }
  };
  CBZ.endPeerRound = function (id, serial, cm) {
    if (!Number.isInteger(serial) || serial<=0 || serial>65535 || !Number.isSafeInteger(id) ||
        !Number.isSafeInteger(cm) || cm<0 || cm>1000000) return;
    const distance=cm*.01;
    for (let j=1;j<=RD_CAP;j++) {
      const r=RD[(rdHead+RD_CAP-j)%RD_CAP];
      if (r.serial===serial && r.peer===id) {
        if (r.on) r.max=Math.min(r.max,distance);
        return;
      }
    }
    if (earlyEnds.length===32) earlyEnds.shift();
    earlyEnds.push({id,serial,distance,until:performance.now()+2000});
  };
  function bindPeerRound(r,opts) {
    r.serial=opts.round; r.peer=opts.peer;
    if (!earlyEnds.length) return;
    const now=performance.now();
    for (let i=earlyEnds.length-1; i>=0; i--) {
      const stop=earlyEnds[i];
      if (now>stop.until) earlyEnds.splice(i,1);
      else if (stop.serial===r.serial && stop.id===r.peer) {
        r.max=Math.min(r.max,stop.distance); earlyEnds.splice(i,1); return;
      }
    }
  }
  const belts = new WeakMap();
  let beltAnon = 0;
  // a city NPC's weapon name → the gun row in weapons/ballistics.js
  function gunKeyOf(w) {
    if (!w) return null;
    const B = CBZ.ballistics, G = B && B.GUN;
    if (G && G[w]) return w;
    const k = String(w).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (G && G[k]) return k;
    if (/ak|kalash|762/.test(k)) return "ak47";
    if (/m4|ar15|rifle|carbine|m16|556|scar/.test(k)) return "carbine";
    if (/lmg|m249|saw|pkm|minigun|m134|door/.test(k)) return /m134|door|minigun/.test(k) ? "m134_door" : "lmg";
    if (/50|m2|browning/.test(k)) return "m2_50cal";
    if (/sniper|m24|dragunov|marksman/.test(k)) return "sniper";
    if (/shot|12g|pump/.test(k)) return "shotgun";
    if (/uzi|mac/.test(k)) return "uzi";
    if (/smg|mp5|mp7|ump|vector/.test(k)) return "smg";
    if (/deagle|eagle/.test(k)) return "deagle";
    if (/revolver|357|magnum/.test(k)) return "revolver";
    if (/taser/.test(k)) return "taser";
    return "sidearm";
  }
  const _spec = { mm: 9, v: 360, tcol: 0, belt: 0, last: 0, pellets: 0 };
  function roundSpec(opts) {
    const B = CBZ.ballistics;
    _spec.mm = 9; _spec.v = 360; _spec.tcol = 0; _spec.belt = 0; _spec.last = 0; _spec.pellets = 0;
    const gk = gunKeyOf(opts.weapon || (opts.shooter && opts.shooter.weapon));
    const g = gk && B && B.GUN ? B.GUN[gk] : null;
    const c = g && g.cart && B.CART ? B.CART[g.cart] : null;
    if (c) { _spec.mm = c.mm; _spec.v = c.v0; _spec.tcol = c.tracer || 0; _spec.pellets = c.pellets || 0; }
    if (g) { _spec.belt = g.tracer || 0; _spec.last = g.tracerLast || 0; }
    if (opts.mm > 0) _spec.mm = opts.mm;
    if (opts.v > 0) _spec.v = opts.v;
    if (opts.belt > 0) _spec.belt = opts.belt;
    return _spec;
  }
  // is THIS round of the shooter's a tracer? (belts: one in N; rifles: the
  // last few of a 30-round magazine, counted on the shooter's own trigger)
  function isTracer(opts, sp) {
    if (opts.tracer != null) return !!opts.tracer;
    const who = opts.shooter && typeof opts.shooter === "object" ? opts.shooter : null;
    let n;
    if (who) { n = (belts.get(who) || 0) + 1; belts.set(who, n); } else n = ++beltAnon;
    if (sp.belt > 0) return n % sp.belt === 0;
    if (sp.last > 0) return (n % 30) >= 30 - sp.last;
    return false;
  }

  CBZ.tracer = function (from, to, opts) {
    opts = opts || {};
    if (!from || !to) return null;
    if (CBZ.gunHold) CBZ.gunHold.shotFrom(from, opts.shooter);              // (his finger, and the kick through his arms)
    if (!opts.suppressed && CBZ.cityHearRound) CBZ.cityHearRound(from, opts);      // (every gun in the city, whoever holds it: city/law.js)
    // ---- is this round travelling AT the player? Closest approach of the
    // shot segment to the player's chest line (inc 0..1). It drives the
    // SUPPRESSION below, and a muzzle flash seen from the front is the
    // brightest one there is (a flash is thrown down the bore).
    let inc = 0;
    const P = CBZ.player;
    const mine = opts.byPlayer === true || (P && opts.shooter === P);
    if (P && P.pos && !mine) inc = closestApproachInc(from, to, P.pos.x, P.pos.y + 1.45, P.pos.z);
    // SUPPRESSION (c): a round that buzzed the PLAYER rattles their own aim
    // for a few seconds (fpsmode.js reads CBZ.suppressionAccuracyMul(CBZ.player)).
    if (inc >= SUPPRESS_THRESH && P && !mine && !opts.flight) noteSuppressed(P, inc);
    // GENERIC near-miss for any other target (NPC defenders, guards, cops…).
    if (opts.targetActor && opts.targetActor !== opts.shooter && opts.targetActor.pos) {
      const ta = opts.targetActor.pos;
      const tInc = closestApproachInc(from, to, ta.x, (ta.y || 0) + 1.4, ta.z);
      if (tInc >= SUPPRESS_THRESH) noteSuppressed(opts.targetActor, tInc);
    }
    if (!opts.flight && CBZ.combatIQ && CBZ.combatIQ.roundPast) CBZ.combatIQ.roundPast(from, to, mine ? P : opts.shooter);

    // ---- THE CITY REACTS to the round itself (props.js: lamps shatter,
    // hydrants geyser; cityevents.js: a gunshot is a wide sharp scare;
    // buildings.js: NPC gunfights shatter windows in their line of fire)
    if (CBZ.game && CBZ.game.mode === "city" && opts.muzzle !== false) {
      if (!opts.flight && CBZ.cityShootProp) CBZ.cityShootProp(from, to);
      if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "gunshot", pos: from, radius: opts.suppressed ? 10 : 40, intensity: opts.suppressed ? 0.3 : 0.9 });
      if (!mine && !opts.flight && !opts.glassResolved && CBZ.cityShatterRay) {
        const cam = CBZ.camera && CBZ.camera.position;
        if (!cam || (from.x - cam.x) * (from.x - cam.x) + (from.z - cam.z) * (from.z - cam.z) < 85 * 85) {
          const gdx = to.x - from.x, gdy = to.y - from.y, gdz = to.z - from.z;
          const gl = Math.hypot(gdx, gdy, gdz);
          if (gl > 0.3 && gl < 110) {
            try { CBZ.cityShatterRay(from.x, from.y, from.z, gdx / gl, gdy / gl, gdz / gl, gl, true, { directPlayer: false }); } catch (e) {}
          }
        }
      }
    }

    // A MISS IS DRAWN MISSING. A caller whose roll said "missed" but who aims
    // the picture at the target's chest would show a round flying through a
    // body untouched: put it past him, a body's half-width and a hand aside.
    const ta = opts.hit === false && opts.targetActor && opts.targetActor.pos ? opts.targetActor.pos : null;
    if (ta) {
      const ax = to.x - from.x, az = to.z - from.z, al = Math.hypot(ax, az) || 1;
      const ux = -az / al, uz = ax / al;                     // across the line
      const off = (ta.x - to.x) * ux + (ta.z - to.z) * uz;   // how far the line already passes him
      if (Math.abs(off) < 0.5) {
        const side = off > 0 ? -1 : off < 0 ? 1 : (rng() < 0.5 ? -1 : 1);
        const push = 0.6 + rng() * 0.7 - Math.abs(off);
        _missTo.x = to.x + ux * side * push; _missTo.y = to.y + (rng() - 0.4) * 0.5; _missTo.z = to.z + uz * side * push;
        to = _missTo;
      }
    }
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const sp = roundSpec(opts);
    const tr = isTracer(opts, sp);
    // ---- the gun: flash down the bore, and the case out of the port
    if (opts.muzzle !== false && len > 1e-3) {
      _rdDir.set(dx / len, dy / len, dz / len);
      const ms = opts.muzzleScale != null ? opts.muzzleScale : 0.9;
      if (ms > 0) {
        // the plume grows with the powder the cartridge burns. SMALL ARMS
        // (under 14 mm): a hand's length for a pistol, a forearm for a rifle,
        // as the plume's own spec says. The bore-only formula drew a 9 mm
        // plume 0.55-0.9 m long and 0.2-0.3 m fat (measured): a white wedge
        // off the gun, not a flash. Muzzle velocity is the powder proxy here,
        // so a rifle's flash outgrows a pistol's (by bore it was the reverse).
        // Cannon and heavier keep the old law.
        const k = sp.mm < 14
          ? ms * (0.24 + 0.12 * Math.min(2, sp.v / 360))
          : ms * (0.75 + Math.min(1.6, sp.mm / 9) * 0.35);
        const night = Math.min(1, CBZ.nightAmount || 0);
        const who = !mine && opts.shooter && opts.shooter.group && opts.shooter.char ? opts.shooter : null;
        CBZ.muzzleFlash(from, { scale: k * (1 + inc * 0.5 + night * 0.3), dir: _rdDir, life: 0.05 + inc * 0.03, actor: who });
      }
      if (opts.brass !== false && !mine) ejectFor(from, _rdDir, sp);
    }
    if (len < 0.05) return null;
    if (!mine && CBZ.ggRounds && CBZ.game && CBZ.game.mode === "gungame") CBZ.ggRounds.bot(from, to, opts);
    const r = RD[rdHead]; rdHead = (rdHead + 1) % RD_CAP;
    if (!r.on) rdLive++;
    r.on = true; r.ox = from.x; r.oy = from.y; r.oz = from.z;
    r.dx = dx / len; r.dy = dy / len; r.dz = dz / len;
    r.len = len; r.end = len; r.s = 0;
    r.v = Math.max(120, sp.v * 0.97);
    r.serial = 0; r.peer = 0;
    r.w = opts.flight && CBZ.fpsStepObserved ? opts.flight : null;
    if (r.w) {
      r.x = from.x; r.y = from.y; r.z = from.z;
      r.v = r.w.v0; r.vx = r.dx * r.v; r.vy = r.dy * r.v; r.vz = r.dz * r.v;
      r.t = 0; r.dist = 0; r.max = Math.min(len, r.w.range); r.rattled = false;
      if (opts.round) bindPeerRound(r,opts);
    }
    r.mm = sp.mm; r.tracer = tr;
    r.col = opts.color != null ? opts.color : (sp.tcol || 0xff5a2a);
    r.hit = opts.hit; r.phase = 0; r.snap = mine; r.mine = mine; r.obj = null; r.ground = false; r.mat = null; r.exact = false; r.surf = null;
    r.tgtP = !!(P && (opts.targetActor === P || (opts.targetActor == null && P.pos &&
      Math.abs(to.x - P.pos.x) < 2.5 && Math.abs(to.z - P.pos.z) < 2.5)));
    // a caller that resolves its own impact, firing into the street: the
    // shot resolvers only test walls and cars, so the round that carries
    // below the pavement plane lands THERE (dust, and a pock in the asphalt)
    if (r.hit === undefined && opts.land !== false && CBZ.game && CBZ.game.mode === "city" && to.y < 0.09 && from.y > 0.39) {
      const gt = (from.y - 0.09) / (from.y - to.y);
      r.len = r.end = len * gt; r.phase = 1; r.ground = true; r.obj = null;
      r.bx = from.x + dx * gt; r.by = 0.09; r.bz = from.z + dz * gt; r.nx = 0; r.ny = 1; r.nz = 0;
    }
    return r;
  };
  const _rdDir = new THREE.Vector3(), _missTo = { x: 0, y: 0, z: 0 };

  // the shooter's spent case, for a shot near enough the lens to see it land
  function ejectFor(from, dir, sp) {
    if (!CBZ.ejectBrass || sp.mm >= 14) return;
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam || (from.x - cam.x) * (from.x - cam.x) + (from.z - cam.z) * (from.z - cam.z) > 28 * 28) return;
    let rx = -dir.z, rz = dir.x;
    const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    let gy = from.y - 1.35;
    if (CBZ.floorAt) { try { const f = +CBZ.floorAt(from.x, from.z, from.y); if (isFinite(f) && f < from.y) gy = f; } catch (e) { /* keep */ } }
    _ejR.x = rx; _ejR.y = 0; _ejR.z = rz; _ejF.x = dir.x; _ejF.z = dir.z;
    _ejP.x = from.x - dir.x * 0.3; _ejP.y = from.y + 0.02; _ejP.z = from.z - dir.z * 0.3;
    CBZ.ejectBrass(_ejP, _ejR, { mm: sp.mm, shell: sp.pellets > 0, groundY: gy, fwd: _ejF });
  }
  const _ejR = { x: 0, y: 0, z: 0 }, _ejF = { x: 0, z: 0 }, _ejP = { x: 0, y: 0, z: 0 };

  // ---- where a round that went past its mark comes down -------------------
  const _bkRay = new THREE.Raycaster();
  const BACKSTOP = 70;                              // m past the mark a stray round is followed
  const BACKSTOP_STRAY = 35;                        // cap for non-player stray rounds
  const STRAY_SURF_CAP = 3;                         // max CBZ.surfaceHit calls per frame for !r.mine
  let _straySurfQueries = 0;
  function backstop(r) {
    const x0 = r.ox + r.dx * r.len, y0 = r.oy + r.dy * r.len, z0 = r.oz + r.dz * r.len;
    const isMine = !!r.mine;
    const maxDist = isMine ? BACKSTOP : BACKSTOP_STRAY;
    const cam = CBZ.camera && CBZ.camera.position;
    let camD2 = 0;
    if (cam) {
      const cdx = x0 - cam.x, cdy = y0 - cam.y, cdz = z0 - cam.z;
      camD2 = cdx * cdx + cdy * cdy + cdz * cdz;
      // strikeWorld discards hits > 160 m from cam; beyond 160 + maxDist
      // even a round flying straight toward the lens cannot land inside 160 m.
      if (camD2 > (160 + maxDist) * (160 + maxDist)) return false;
    }
    let best = maxDist;
    r.obj = null; r.ground = false;
    // the walls (the LOS grid every shooter already tests its line against)
    if (CBZ.losRaycast && CBZ.losBlockers && CBZ.losBlockers.length) {
      _bkRay.ray.origin.set(x0, y0, z0);
      _bkRay.ray.direction.set(r.dx, r.dy, r.dz);
      _bkRay.near = 0.05; _bkRay.far = maxDist;
      const hs = CBZ.losRaycast(_bkRay, CBZ.losBlockers);
      for (let i = 0; hs && i < hs.length; i++) {
        const h = hs[i];
        if (h.distance >= best) continue;
        const n = h.face && h.face.normal;
        best = h.distance; r.obj = h.object || null;
        r.nx = n ? n.x : -r.dx; r.ny = n ? n.y : 0; r.nz = n ? n.z : -r.dz;
      }
    }
    // the ground: a terrain where the game has one, else the pavement plane
    const gAt = CBZ.groundAt;
    if (r.dy < -1e-4) {
      if (typeof gAt === "function") {
        for (let t = 3.0; t < best; t += 3.0) {
          const y = y0 + r.dy * t, gy = +gAt(x0 + r.dx * t, z0 + r.dz * t);
          if (isFinite(gy) && y <= gy) {
            const tm = t - 1.5;
            const ym = y0 + r.dy * tm, gym = +gAt(x0 + r.dx * tm, z0 + r.dz * tm);
            best = (isFinite(gym) && ym <= gym) ? tm : t;
            r.obj = null; r.ground = true; r.nx = 0; r.ny = 1; r.nz = 0; break;
          }
        }
      } else {
        const t = (y0 - 0.09) / -r.dy;
        if (t > 0 && t < best) { best = t; r.obj = null; r.ground = true; r.nx = 0; r.ny = 1; r.nz = 0; }
      }
    }
    // what you can SEE stops it first (systems/surfacehit.js): the footway,
    // the kerb, a bench, a lot, not the invisible LOS ground plane under them
    r.mat = null; r.exact = false;
    const allowSurf = CBZ.surfaceHit && (isMine || (camD2 <= 90 * 90 && best >= 2 && _straySurfQueries < STRAY_SURF_CAP));
    if (allowSurf) {
      if (!isMine) _straySurfQueries++;
      // an undrawn LOS box (the city's invisible ground plane, a collider proud
      // of a facade) is looked past to what is drawn behind it
      const drawn = r.obj ? losDrawn(r.obj) : true;
      const vs = CBZ.surfaceHit(x0, y0, z0, r.dx, r.dy, r.dz, Math.min(maxDist, best + (drawn ? 0.4 : 3)), !isMine);
      if (!vs && !drawn) return false;
      if (vs) {
        best = vs.distance; r.obj = vs.object; r.mat = vs.material; r.ground = false; r.exact = true;
        r.scol = CBZ.surfaceHitColor ? CBZ.surfaceHitColor(vs) : undefined;
        r.surf = CBZ.surfaceHitKind ? CBZ.surfaceHitKind(vs, r.scol) : null;
        r.nx = vs.normal.x; r.ny = vs.normal.y; r.nz = vs.normal.z;
      }
    }
    if (best >= maxDist) return false;
    r.end = r.len + best;
    r.bx = x0 + r.dx * best; r.by = y0 + r.dy * best; r.bz = z0 + r.dz * best;
    return true;
  }
  function losDrawn(o) {
    if (o._cbzBatchHidden || (CBZ.batchWallSliceOf && CBZ.batchWallSliceOf(o))) return true;
    for (let p = o; p; p = p.parent) if (p.visible === false) return false;
    return true;
  }
  // what the round does to what stopped it
  const _hp3 = { x: 0, y: 0, z: 0 }, _hn3 = { x: 0, y: 0, z: 0 };
  function strikeWorld(r) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam && Math.hypot(r.bx - cam.x, r.by - cam.y, r.bz - cam.z) > 160) return;
    _hp3.x = r.bx; _hp3.y = r.by; _hp3.z = r.bz;
    _hn3.x = r.nx; _hn3.y = r.ny; _hn3.z = r.nz;
    const pw = Math.min(2, 0.55 + r.mm / 14);
    if (r.ground) {
      _hp3.y += 0.02;
      const surf = CBZ.game && CBZ.game.mode === "city" ? "asphalt" : "dirt";
      CBZ.bulletImpact(_hp3, _hn3, { kind: "dust", surface: surf, power: pw });
      CBZ.bulletHole(_hp3, _hn3, { mm: r.mm, noProp: true, surface: surf });
      return;
    }
    let mat = r.mat;
    const o = r.obj;
    if (!mat && o && o.material) mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const surf = r.exact ? r.surf : null;
    CBZ.bulletImpact(_hp3, _hn3, { kind: "spark", power: pw, material: mat || undefined, object: o || undefined, surface: surf || undefined, color: r.exact ? r.scol : undefined, exact: r.exact });
    CBZ.bulletHole(_hp3, _hn3, { mm: r.mm, noProp: true, material: mat || undefined, object: o || undefined, surface: surf || undefined, exact: r.exact });
  }
  // a round that found YOU inside a machine: it strikes the machine
  function strikeYourRide(r) {
    const P = CBZ.player;
    if (!P) return;
    const arm = CBZ.cityArmorRec && CBZ.cityArmorRec();
    const V = P._aircraft && !P._aircraft.destroyed ? P._aircraft : (arm ? arm : (P.driving && P._vehicle ? P._vehicle : null));
    const grp = V && (V.group || V.grp || V.mesh);
    if (!grp) return;
    _hp3.x = r.ox + r.dx * r.len; _hp3.y = r.oy + r.dy * r.len; _hp3.z = r.oz + r.dz * r.len;
    _hn3.x = -r.dx; _hn3.y = -r.dy; _hn3.z = -r.dz;
    const pw = Math.min(2, 0.6 + r.mm / 12);
    // If enemy rounds hit your car's greenhouse glass, crack/shatter the real windshield/windows!
    if (P.driving && V === P._vehicle && CBZ.carGlassRay && CBZ.carGlass && CBZ.carGlass.hit) {
      const ox = _hp3.x - r.dx * 3.5, oy = _hp3.y - r.dy * 3.5, oz = _hp3.z - r.dz * 3.5;
      const gp = CBZ.carGlassRay(V, ox, oy, oz, r.dx, r.dy, r.dz, 0);
      if (gp) {
        const gx = ox + r.dx * gp.tIn, gy = oy + r.dy * gp.tIn, gz = oz + r.dz * gp.tIn;
        CBZ.carGlass.hit(V, {
          pane: gp.paneIn || null,
          point: { x: gx, y: gy, z: gz },
          normal: gp.nIn || _hn3,
          dir: { x: r.dx, y: r.dy, z: r.dz },
          cal: Math.max(0.75, r.mm / 9),
          mm: r.mm,
          dist: 2,
          directPlayer: true,
        });
        return;
      }
    }
    CBZ.bulletImpact(_hp3, _hn3, { kind: "spark", power: pw });
    if (V.color != null) CBZ.bulletImpact(_hp3, _hn3, { kind: "chip", power: pw * 0.8, color: V.color });
    CBZ.bulletHole(_hp3, _hn3, { mm: r.mm, parent: grp, car: true, noProp: true, dir: { x: r.dx, y: r.dy, z: r.dz } });
    if (CBZ.sfx) { try { CBZ.sfx("armor_hit", { volume: 0.45 + Math.min(0.45, r.mm / 35), ghost: true }); } catch (e) { /* audio off */ } }
  }
  // the crack (or the whiz) of a round passing your head
  function passBy(r, s0, s1) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return;
    const qx = cam.x - r.ox, qy = cam.y - r.oy, qz = cam.z - r.oz;
    const t = qx * r.dx + qy * r.dy + qz * r.dz;
    if (t < s0 || t >= s1 || t > r.end) return;
    r.snap = true;
    const mx = qx - r.dx * t, my = qy - r.dy * t, mz = qz - r.dz * t;
    const miss = Math.sqrt(mx * mx + my * my + mz * mz);
    if (miss > 3 || miss < 0.25) return;
    const vol = Math.min(0.85, 1.0 - miss / 3.2) * Math.min(1.15, 0.55 + r.mm / 16);
    if (CBZ.sfx) { try { CBZ.sfx(r.v > 360 ? "bullet_snap" : "bullet_whiz", { dist: miss, ghost: true, volume: vol }); } catch (e) { /* audio off */ } }
  }
  /* HOW A ROUND READS IN FLIGHT — the one look, for every round every game
     draws (gunfx's own flown rounds, NPC War's fire.js, the player's rifle
     rounds in fpsmode.js). The caller hands the streak's tail and head (it
     knows the round's speed and path); this decides what that streak is:
       tracer  the burning compound: its cartridge's colour, a line that
               keeps reading out to a kilometre (width grows with range)
       ball    no compound: a faint warm blur a few metres long, seen only
               within ~110 m of the lens and dimmer with distance
     CBZ.roundStreak(x0,y0,z0, x1,y1,z1, tracer, color, mm, dt) */
  const _rdC = new THREE.Color();
  const _rsO = { color: 0, life: 0, width: 0, ball: false };
  CBZ.roundStreak = function (x0, y0, z0, x1, y1, z1, tracer, color, mm, dt) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return;
    const dc = Math.hypot(x1 - cam.x, y1 - cam.y, z1 - cam.z);
    mm = mm || 7;
    if (tracer) {
      if (dc > 1100) return;
      _rsO.color = color != null ? color : 0xff5a2a; _rsO.width = 0.014 + mm * 0.0011; _rsO.ball = false;
    } else {
      if (dc > 110) return;
      const k = 0.5 * (1 - dc / 130);
      _rdC.setRGB(0.95 * k, 0.88 * k, 0.74 * k);
      _rsO.color = _rdC.getHex(); _rsO.width = 0.0035 + mm * 0.00025; _rsO.ball = true;
    }
    _rsO.life = Math.max(0.024, (dt || 0.016) * 1.25);
    CBZ.tracerStreak(x0, y0, z0, x1, y1, z1, _rsO);
  };
  // a round's own streak this frame: a tracer's burning trace, a ball round's blur
  function drawRound(r, s0, s1, dt) {
    const tail = r.tracer ? Math.max(s0, s1 - Math.min(24, Math.max(3, r.v * 0.03)))
      : Math.max(0, s1 - Math.min(9, Math.max(2.5, r.v * 0.011)));
    if (s1 - tail < 0.05) return;
    CBZ.roundStreak(r.ox + r.dx * tail, r.oy + r.dy * tail, r.oz + r.dz * tail,
      r.ox + r.dx * s1, r.oy + r.dy * s1, r.oz + r.dz * s1, r.tracer, r.col, r.mm, dt);
  }
  const _flyEnd = new THREE.Vector3();
  function observedRound(r, dt) {
    const n = Math.min(6, Math.ceil(dt * 30)), P = CBZ.player && CBZ.player.pos;
    for (let i = 0; i < n; i++) {
      const near = P && (r.x - P.x) ** 2 + (r.z - P.z) ** 2 < 90 * 90;
      const detail = near && _straySurfQueries < STRAY_SURF_CAP;
      if (detail) _straySurfQueries++;
      const len = CBZ.fpsStepObserved(r, dt / n, detail);
      if (len > 0) {
        _flyEnd.set(r.ox + r.dx * len, r.oy + r.dy * len, r.oz + r.dz * len);
        CBZ.roundStreak(r.ox, r.oy, r.oz, _flyEnd.x, _flyEnd.y, _flyEnd.z, r.tracer, r.col, r.mm, dt / n);
        if (!r.snap) passBy(r, 0, len);
        if (near && !r.rattled) {
          _rdDir.set(r.ox, r.oy, r.oz);
          const inc = closestApproachInc(_rdDir, _flyEnd, P.x, P.y + 1.45, P.z);
          if (inc >= SUPPRESS_THRESH) { noteSuppressed(CBZ.player, inc); r.rattled = true; }
        }
      }
      if (r.phase || !(len > 0) || r.dist >= r.max - 1e-7 || r.t >= 4) {
        r.on = false; rdLive--;
        if (r.phase) strikeWorld(r);
        return;
      }
    }
  }
  function stepRounds(dt) {
    if (rdLive <= 0 || !(dt > 0)) return;
    _straySurfQueries = 0;
    let left = rdLive;
    for (let i = 0; i < RD_CAP && left > 0; i++) {
      const r = RD[i];
      if (!r.on) continue;
      left--;
      if (r.w) { observedRound(r, CBZ.net?.active && CBZ.wallDt > 0 ? Math.min(0.1, CBZ.wallDt) : dt); continue; }
      const s0 = r.s;
      r.s += r.v * dt;
      const s1 = Math.min(r.s, r.end);
      drawRound(r, s0, s1, dt);
      if (!r.snap) passBy(r, s0, s1);
      if (r.s < r.end) continue;
      // A round that arrives is DONE before what it hits is drawn: if a
      // strike throws, the round must not stay live and throw again every
      // frame (that froze every muzzle flash in the game, see the always-
      // updaters below). A stray going on to its backstop is the one that
      // stays live, and only once backstop() has found one.
      r.on = false;
      rdLive--;
      if (r.phase === 0) {
        // it reached its mark
        if (r.hit === true) { if (r.tgtP) strikeYourRide(r); continue; }
        if (r.hit === false && backstop(r)) { r.phase = 1; r.on = true; rdLive++; }
        continue;
      }
      strikeWorld(r);
    }
  }
  CBZ.roundsLive = function () { return rdLive; };
  CBZ.roundsReset = function () {
    for (const r of RD) { r.on = false; r.serial = r.peer = 0; }
    earlyEnds.length = 0;
    rdLive = 0;
    for (let i = liveFlashes.length - 1; i >= 0; i--) {
      const f = liveFlashes[i];
      f.spr.visible = false; flashPool.push(f.spr); f.actor = null; f.pl = -1;
    }
    liveFlashes.length = 0;
    for (let i = 0; i < PL_CAP; i++) killPlume(i);
    for (let i = 0; i < flLights.length; i++) {
      flLights[i].life = 0; flLights[i].light.intensity = 0;
    }
    if (tsMesh) {
      for (let i = 0; i < TS_CAP; i++) {
        tsLife[i] = 0; tsMesh.setMatrixAt(i, ZERO_M); tsMesh.setColorAt(i, _tsC.setRGB(0, 0, 0));
      }
      tsMesh.instanceMatrix.needsUpdate = true;
      if (tsMesh.instanceColor) tsMesh.instanceColor.needsUpdate = true;
    }
  };
  CBZ.gunfxFlashAudit = function () {
    let activePlumes = 0, zombiePlumes = 0;
    if (plMesh && plMesh.instanceMatrix) {
      const arr = plMesh.instanceMatrix.array;
      for (let i = 0; i < PL_CAP; i++) {
        const o = i * 16;
        const norm = Math.abs(arr[o]) + Math.abs(arr[o + 1]) + Math.abs(arr[o + 2]) +
          Math.abs(arr[o + 4]) + Math.abs(arr[o + 5]) + Math.abs(arr[o + 6]) +
          Math.abs(arr[o + 8]) + Math.abs(arr[o + 9]) + Math.abs(arr[o + 10]);
        if (plLife[i] > 0) activePlumes++;
        else if (norm > 1e-6) zombiePlumes++;
      }
    }
    return { liveFlashes: liveFlashes.length, activePlumes: activePlumes, zombiePlumes: zombiePlumes };
  };

  // ---- JUICY bullet impacts: a short-lived burst of debris streaks that fly
  // out along the surface normal (GTA/Max-Payne style stretched billboards),
  // plus a flat scorch puff. Pooled, additive sparks + soft dust. Drive with
  // CBZ.bulletImpact(pos, normal, {kind, power}). kind: "spark" (metal/stone,
  // bright orange sparks) | "dust" (concrete/dirt, brown puff) | "wood".
  const _v0 = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  const _vn = new THREE.Vector3();
  const _vt = new THREE.Vector3();
  const _vb = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  function makeSparkTex() {
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,235,1)");
    g.addColorStop(0.4, "rgba(255,196,96,0.9)");
    g.addColorStop(1, "rgba(180,60,10,0)");
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }
  function makePuffTex() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, "rgba(220,210,190,0.9)");
    g.addColorStop(0.5, "rgba(150,135,110,0.5)");
    g.addColorStop(1, "rgba(120,105,80,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  let sparkTex = null, puffTex = null;

  // streak particles (thin stretched boxes) for flying sparks/debris
  const streakGeo = new THREE.BoxGeometry(1, 1, 1);
  const streaks = [];
  let streakIdx = 0;
  for (let i = 0; i < 56; i++) {
    const m = new THREE.Mesh(streakGeo, new THREE.MeshBasicMaterial({
      color: 0xffc864, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    m.visible = false; m.frustumCulled = false; m.renderOrder = 9;
    m.name = "gunfx-streak"; m.userData.fx = true;       // (a transient impact spark: probes skip it)
    scene.add(m);
    streaks.push({ mesh: m, vel: new THREE.Vector3(), life: 0, max: 0.001, grav: 0, len: 0, w: 0 });
  }
  // flat scorch/dust puffs that bloom and fade at the impact point
  const puffs = [];
  let puffIdx = 0;
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      transparent: true, opacity: 0, depthWrite: false, depthTest: true,
    }));
    s.visible = false; s.renderOrder = 8;
    scene.add(s);
    puffs.push({ spr: s, life: 0, max: 0.001, grow: 1, peak: 0.75, vx: 0, vy: 0, vz: 0 });
  }

  CBZ.bulletImpact = function (pos, normal, opts) {
    opts = opts || {};
    if (!sparkTex) { sparkTex = makeSparkTex(); puffTex = makePuffTex(); }
    const kind = opts.kind || "spark";
    const power = opts.power != null ? opts.power : 1;
    _vn.set(normal ? normal.x : 0, normal ? normal.y : 1, normal ? normal.z : 0);
    if (_vn.lengthSq() < 1e-6) _vn.set(0, 1, 0); else _vn.normalize();
    // GROUND hit wearing a wall normal: the shot resolver reflects bullets off
    // near-vertical surfaces, but a round into the STREET (the city's ground
    // raycast plane sits at y≈0.085) must kick its debris UP off the asphalt,
    // not sideways along it.
    if (!opts.exact && pos.y < 0.2 && Math.abs(_vn.y) < 0.5) _vn.set(_vn.x * 0.3, 1, _vn.z * 0.3).normalize();
    // tangent basis on the surface for cone-spread debris
    _vt.crossVectors(_vn, UP);
    if (_vt.lengthSq() < 1e-5) _vt.set(1, 0, 0); else _vt.normalize();
    _vb.crossVectors(_vn, _vt).normalize();

    /* THE SURFACE THROWS ITSELF. When the caller knows what the round hit
       (opts.material, the struck mesh's own material, and opts.color, its
       real colour at the hit), the burst is chips + dust of that material:
       grey concrete grit off a wall, brick-red crumbs off brick, splinters
       off wood, glass grit off glass, dirt off the ground. Sparks are what
       METAL throws, so only metal (or an unknown surface) still sparks. The
       chips are CBZ.debris's irregular instanced solids that bounce and
       settle, never stretched boxes. */
    const D = CBZ.debris;
    if (D) {
      const matRaw = opts.material ? (Array.isArray(opts.material) ? opts.material[0] : opts.material) : null;
      const mat = typeof matRaw === "string" ? null : matRaw;
      let surf = null;
      if (opts.surface) surf = opts.surface;             // a debris.js kind, stated outright
      else if (typeof matRaw === "string") surf = D.kindOf(matRaw, opts.object || null);
      else if (mat) surf = D.kindOf(mat, opts.object || null);
      else if (kind === "dust") surf = "dirt";
      else if (kind === "wood") surf = "wood";
      else if (kind === "chip") surf = "paint";
      if (surf && surf !== "metal") {
        const px = pos.x + _vn.x * 0.03, py = pos.y + _vn.y * 0.03, pz = pos.z + _vn.z * 0.03;
        if (surf === "glass") {
          if (D.glassSpray) {
            D.glassSpray(px, py, pz, {
              style: opts.glassStyle || "laminated",
              color: opts.color != null ? opts.color : 0xe4f7fc,
              dir: opts.dir || _vn,
              power: 0.65 + 0.35 * power,
              spread: opts.spread || 0.16,
              cascade: !!opts.cascade,
            });
          } else {
            D.chips(px, py, pz, { kind: "glass", color: opts.color != null ? opts.color : 0xe4f7fc,
              count: Math.min(12, 5 + Math.round(4 * power)), dir: _vn, power: 0.65 + 0.35 * power,
              size: 0.024, spread: 0.22, dust: false });
          }
          return;
        }
        if (surf === "paint") {
          D.chips(px, py, pz, { kind: "plastic", color: opts.color, count: Math.min(8, 2 + Math.round(3 * power)),
            dir: _vn, power: 0.6 + 0.3 * power, size: 0.022, spread: 0.2, dust: false });
        } else {
          /* A BULLET'S WORTH. A round chips a few grains off a surface and kicks
             a short puff; it does not lift a cloud. This used to throw 35 mm
             grit (spread to ~9 cm lumps) and a 0.3-0.45 m dust source whose
             motes swelled to ~1.5 m and hung for 2-3 s: per pistol round, a
             brown fog over the street that read as a shadow, not a hit. */
          D.chips(px, py, pz, { kind: surf, material: mat || undefined,
            color: opts.color != null ? opts.color : (mat ? undefined : (kind === "dust" ? 0xc8b48c : undefined)),
            count: Math.min(8, 3 + Math.round(2.5 * power)), dir: _vn, power: 0.5 + 0.35 * power,
            size: 0.011, spread: 0.3,
            radius: 0.05 + 0.03 * power, dustLife: 0.32, dustScale: 0.55, dustGrow: 0.45 });
        }
        return;
      }
    }
    const dust = kind === "dust" || kind === "wood";
    // "chip" without CBZ.debris on the page: solid flecks in the car's coat
    const chip = kind === "chip";
    const baseColor = opts.color != null ? opts.color
      : (kind === "wood" ? 0xb98b50 : dust ? 0xc8b48c : 0xffc864);
    // power is the round's CALIBER dial: an AK burst chews visibly harder than 9mm
    const count = Math.min(12, Math.round((dust ? 4 : chip ? 5 : 6) * power) + 2);
    for (let i = 0; i < count; i++) {
      const p = streaks[streakIdx];
      streakIdx = (streakIdx + 1) % streaks.length;
      // ricochet cone hugging the normal, with random tangential scatter
      const a = rng() * Math.PI * 2;
      const spread = 0.35 + rng() * 0.75;
      const speed = (dust ? 2.2 : chip ? 3.4 : 5.5) + rng() * (dust ? 2.5 : chip ? 3 : 7) * power;
      p.vel.copy(_vn).multiplyScalar(0.6 + rng() * 0.5)
        .addScaledVector(_vt, Math.cos(a) * spread)
        .addScaledVector(_vb, Math.sin(a) * spread)
        .normalize().multiplyScalar(speed);
      p.mesh.position.copy(pos).addScaledVector(_vn, 0.02);
      p.mesh.material.color.setHex(baseColor);
      p.mesh.material.opacity = dust ? 0.7 : 1;
      p.mesh.material.blending = (dust || chip) ? THREE.NormalBlending : THREE.AdditiveBlending;
      p.len = dust ? 0.05 : chip ? 0.09 : (0.14 + rng() * 0.22);
      p.w = dust ? 0.05 : chip ? 0.032 : 0.018;
      p.grav = dust ? 1.5 : chip ? 11 : 16;
      p.life = dust ? (0.16 + rng() * 0.12) : chip ? (0.13 + rng() * 0.1) : (0.1 + rng() * 0.14);
      p.max = p.life;
      p.mesh.visible = true;
    }
    // a flat puff at the surface (chips kick a small grey paint-powder puff)
    const soft = dust || chip;
    const f = puffs[puffIdx];
    puffIdx = (puffIdx + 1) % puffs.length;
    f.spr.material.map = soft ? puffTex : sparkTex;
    f.spr.material.color.setHex(dust ? 0xffffff : chip ? 0xb9b9b9 : 0xffd28c);
    f.spr.material.blending = soft ? THREE.NormalBlending : THREE.AdditiveBlending;
    f.spr.position.copy(pos).addScaledVector(_vn, 0.03);
    const s0 = (dust ? 0.28 : chip ? 0.18 : 0.2) * (0.8 + power * 0.4);
    f.spr.scale.set(s0, s0, s0);
    f.spr.material.opacity = dust ? 0.75 : chip ? 0.6 : 1;
    f.spr.visible = true;
    f.life = soft ? 0.22 : 0.1;
    f.max = f.life;
    f.grow = dust ? 4.5 : chip ? 3.5 : 2;
    f.peak = dust ? 0.75 : chip ? 0.6 : 1;
    f.vx = f.vy = f.vz = 0;
  };

  // ---- PERSISTENT BULLET HOLES — the world REMEMBERS the firefight ---------
  //
  //  BULLET_HOLE_MATERIALS (2026-09-29, owner: "bullet holes ... realness").
  //  WHAT WAS FAKE: every surface in the game got the SAME grey smudge — one
  //  radial gradient on one canvas — whether the round went into brick, a
  //  steel lamp post, a pine door, a windscreen or asphalt. A hole is the
  //  most material-specific mark a firefight leaves, and ours said nothing.
  //  Worse, each pock was its own Mesh (one draw call per hole, up to 128),
  //  lit by nothing (MeshBasic), so a pale crater in a shaded alley glowed at
  //  full daylight brightness, and a wall hole took its normal from the SHOT
  //  direction flattened to horizontal, so a hole at an angle on a wall
  //  tilted off the surface by the angle of fire.
  //
  //  NOW:
  //   • ONE ATLAS (4x2 tiles, painted once at load) — a hole per MATERIAL:
  //       concrete  chipped pale crater, hairline cracks, grey dust halo
  //       brick     same crater in fresh brick core, orange dust
  //       metal     bright punched rim, bare-steel ring where the paint went
  //       wood      torn pit elongated along the grain, raw splinters
  //       glass     spider web: crushed white cone, radial + ring cracks
  //       asphalt   dark gouge with a grey scuff of pulverised aggregate
  //       carpaint  punched sheet: steel lip, bare-metal ring, primer halo
  //                 (neutral, so it reads right on every paint colour)
  //       soft      plastic / rubber / upholstery: torn hole, stress-white
  //   • WORLD holes are ONE InstancedMesh (one draw call for all of them, so
  //     the cap goes UP, not down — owner: perf via instancing, never looks).
  //     A per-instance `aTile` attribute picks the atlas tile in the vertex
  //     shader (onBeforeCompile on the uv chunk; r128 has no batched tiling).
  //   • MOUNTED holes (car panels, opening doors) stay real meshes so they ride
  //     the body; they share the SAME material through per-tile geometries
  //     that carry aTile per vertex — one program, eight tiny buffers.
  //   • LAMBERT, receiveShadow: the mark is lit and shadowed exactly like the
  //     surface it sits on (same normal), so it never glows in the shade.
  //   • FLUSH: offset 2-4 mm along the TRUE surface normal (callers pass the
  //     struck face's normal now), polygonOffset does the z-fight work.
  //
  //  Surface is chosen by, in order: opts.surface (a kind named outright),
  //  opts.material/opts.object (debris.js kindOf — the same classifier the
  //  impact chips already use, so the hole and the chips can never disagree),
  //  the snapped panel's own material for a mounted hole, else concrete.
  //  HOLES STAY (owner 2026-10-09: "bullet holes disappear after a while,
  //  which is dumb"). Nothing here has a timer; a hole goes only when a cap
  //  is reached, and then the one recycled is the one FURTHEST from the lens
  //  (behind it first), never the oldest-in-a-ring that may be the wall you
  //  are looking at. World holes are one InstancedMesh (one draw call for
  //  all of them), so the cap is generous: 4096 on desktop, a few hundred on
  //  a phone / iPad. The stamp range went 30-90 m -> 90-300 m, so a hole made
  //  down the street is still there when you walk up to it.
  const HOLE_MAX = 4096;      // instanced capacity (the tier cap never exceeds it)
  function holeCap() {
    const hi = CBZ.isMobileDevice ? 600 : HOLE_MAX;
    return (CBZ.qScale ? CBZ.qScale(Math.min(256, hi), hi) : hi) | 0;
  }
  function holeLod()    { return CBZ.qScale ? CBZ.qScale(90, 300) : 200; }
  function holePerCar() { return (CBZ.qScale ? CBZ.qScale(16, 48) : 32) | 0; }
  function mountCap()   { return (CBZ.qScale ? CBZ.qScale(60, CBZ.isMobileDevice ? 120 : 320) : 160) | 0; }
  // per-slot world position of every instanced hole, for the far-first recycle
  const slotPos = new Float32Array(HOLE_MAX * 3);
  const _cf = new THREE.Vector3();
  // the hole the player is least likely to be looking at: far, then behind the
  // lens; `n` candidates, position read by `at(i, out3)`
  function farthestOf(n, at) {
    const cam = CBZ.camera;
    if (!cam || n <= 0) return 0;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    cam.getWorldDirection(_cf);
    let best = 0, bs = -Infinity;
    const p = _fp3;
    for (let i = 0; i < n; i++) {
      if (!at(i, p)) return i;                       // a free/dead slot: take it
      const dx = p[0] - cx, dy = p[1] - cy, dz = p[2] - cz;
      let sc = dx * dx + dy * dy + dz * dz;
      if (dx * _cf.x + dy * _cf.y + dz * _cf.z < 0) sc += 1e6;   // behind the lens
      if (sc > bs) { bs = sc; best = i; }
    }
    return best;
  }
  const _fp3 = [0, 0, 0];
  function slotAt(i, out) {
    if (slotPos[i * 3 + 1] < -9000) return false;
    out[0] = slotPos[i * 3]; out[1] = slotPos[i * 3 + 1]; out[2] = slotPos[i * 3 + 2];
    return true;
  }

  // ---- HOW BIG IS A BULLET HOLE, ACTUALLY (WOUND_DECAL_V2) -----------------
  //  A 9 mm bore leaves a ~9 mm hole; what you SEE is the spall / chip ring /
  //  web around it, whose width depends on the MATERIAL. The quad's width is
  //  bore x SPREAD[kind]. Concrete keeps the old 10x law exactly (a 9 mm wall
  //  hole is still a 9 cm mark); metal punches clean (4x), glass webs wide.
  //  Legacy `size` callers are rescaled by HOLE_V2_MUL onto the same law.
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.WOUND_DECAL_V2 == null) CBZ.CONFIG.WOUND_DECAL_V2 = true;
  const HOLE_SPALL = 10;      // concrete: quad width ÷ bore
  const HOLE_V2_MUL = 0.36;   // legacy `size` dial → the same law
  const TILE = { concrete: 0, brick: 1, metal: 2, wood: 3, glass: 4, asphalt: 5, carpaint: 6, soft: 7 };
  const SPREAD = { concrete: 10, brick: 11, metal: 4.4, wood: 8.5, glass: 34, asphalt: 9, carpaint: 5, soft: 5.5 };
  function boreMm(opts) {
    if (opts.mm != null) return Math.max(2, Math.min(30, opts.mm));
    const v2 = CBZ.CONFIG.WOUND_DECAL_V2 !== false;
    const legacy = opts.size || 0.24;
    return (v2 ? legacy * HOLE_V2_MUL : legacy) * 1000 / HOLE_SPALL;
  }
  // debris.js kinds (and our own) → an atlas tile
  function tileKind(k) {
    if (TILE[k] != null) return k;
    if (k === "rock") return "concrete";
    if (k === "dirt") return "asphalt";
    if (k === "plastic" || k === "rubber" || k === "fabric" || k === "cloth") return "soft";
    if (k === "foliage") return "wood";
    return "concrete";
  }
  function kindFor(mat, obj) {
    const D = CBZ.debris;
    if (!mat && !obj) return null;
    if (D && D.kindOf) { try { return D.kindOf(mat, obj || null); } catch (e) { /* fall through */ } }
    return null;
  }

  // ---- the atlas: eight holes, painted once --------------------------------
  const AT_COLS = 4, AT_ROWS = 2, AT_PX = 128;
  function paintAtlas() {
    const c = document.createElement("canvas");
    c.width = AT_COLS * AT_PX; c.height = AT_ROWS * AT_PX;
    const x = c.getContext("2d");
    let s = 7741;
    const r = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const R = AT_PX * 0.47;                       // usable radius (3 px clear margin: no mip bleed)
    function blob(cx, cy, rad, n, jit, fill, sx, sy) {
      x.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i % n) / n * Math.PI * 2, k = rad * (1 - jit + r() * jit * 2);
        const px = cx + Math.cos(a) * k * (sx || 1), py = cy + Math.sin(a) * k * (sy || 1);
        if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.closePath(); x.fillStyle = fill; x.fill();
    }
    function halo(cx, cy, r0, r1, rgb, a0) {
      const g = x.createRadialGradient(cx, cy, r0, cx, cy, r1);
      g.addColorStop(0, "rgba(" + rgb + "," + a0 + ")"); g.addColorStop(1, "rgba(" + rgb + ",0)");
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r1, 0, Math.PI * 2); x.fill();
    }
    function bore(cx, cy, rad) {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, "rgba(3,3,4,1)"); g.addColorStop(0.62, "rgba(6,6,7,0.97)"); g.addColorStop(1, "rgba(10,10,12,0)");
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill();
    }
    function crack(cx, cy, a, r0, r1, w, col) {
      x.strokeStyle = col; x.lineWidth = w; x.lineCap = "round";
      x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      const steps = 5;
      for (let i = 1; i <= steps; i++) {
        const rr = r0 + (r1 - r0) * i / steps, aa = a + (r() - 0.5) * 0.22;
        x.lineTo(cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr);
      }
      x.stroke();
    }
    function chips(cx, cy, n, r0, r1, sz, fill) {
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = r0 + r() * (r1 - r0);
        blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, sz * (0.5 + r()), 5, 0.4, fill);
      }
    }
    // a masonry crater: dust halo → chipped fresh face → shaded pit → bore
    function masonry(cx, cy, dust, face, faceDark, chip) {
      halo(cx, cy, R * 0.2, R * 0.98, dust, 0.30);
      chips(cx, cy, 14, R * 0.38, R * 0.72, R * 0.045, chip);
      blob(cx, cy, R * 0.44, 18, 0.28, face);
      blob(cx, cy, R * 0.30, 14, 0.25, faceDark);
      for (let i = 0; i < 4; i++) crack(cx, cy, r() * 6.28, R * 0.3, R * (0.62 + r() * 0.3), 1, "rgba(28,26,24,0.45)");
      bore(cx, cy, R * 0.19);
    }
    for (let t = 0; t < 8; t++) {
      const cx = (t % AT_COLS) * AT_PX + AT_PX / 2, cy = ((t / AT_COLS) | 0) * AT_PX + AT_PX / 2;
      x.save();
      x.beginPath(); x.rect(cx - AT_PX / 2 + 2, cy - AT_PX / 2 + 2, AT_PX - 4, AT_PX - 4); x.clip();
      if (t === 0) {          // concrete
        masonry(cx, cy, "70,67,62", "rgba(184,179,169,0.92)", "rgba(120,116,108,0.9)", "rgba(170,165,156,0.7)");
      } else if (t === 1) {   // brick
        masonry(cx, cy, "150,92,64", "rgba(196,112,78,0.94)", "rgba(126,62,40,0.92)", "rgba(186,106,72,0.75)");
      } else if (t === 2) {   // bare / painted metal (poles, hydrants, propane)
        halo(cx, cy, R * 0.3, R * 0.8, "22,20,18", 0.22);               // scorch / lead wipe
        blob(cx, cy, R * 0.56, 20, 0.22, "rgba(196,200,206,0.95)");     // paint knocked off: bare steel
        blob(cx, cy, R * 0.50, 20, 0.18, "rgba(168,172,178,0.95)");
        x.strokeStyle = "rgba(235,238,242,1)"; x.lineWidth = R * 0.09;  // the punched lip, bright
        x.beginPath(); x.arc(cx, cy, R * 0.25, 0, Math.PI * 2); x.stroke();
        for (let i = 0; i < 7; i++) crack(cx, cy, i / 7 * 6.28 + r() * 0.4, R * 0.18, R * 0.3, 1.4, "rgba(60,62,66,0.8)"); // petals
        bore(cx, cy, R * 0.22);
      } else if (t === 3) {   // wood — the grain runs along the tile's Y
        halo(cx, cy, R * 0.1, R * 0.7, "40,26,14", 0.22);
        for (let i = 0; i < 16; i++) {                                   // splinters, along the grain
          const up = i % 2 ? -1 : 1, off = (r() - 0.5) * R * 0.5, len = R * (0.35 + r() * 0.55);
          const w = R * (0.03 + r() * 0.05);
          x.fillStyle = r() < 0.7 ? "rgba(222,186,128,0.95)" : "rgba(160,118,70,0.9)";
          x.beginPath(); x.moveTo(cx + off - w, cy); x.lineTo(cx + off + w, cy);
          x.lineTo(cx + off + (r() - 0.5) * w * 2, cy + up * len); x.closePath(); x.fill();
        }
        blob(cx, cy, R * 0.22, 14, 0.3, "rgba(214,176,120,0.95)", 0.8, 1.5);   // raw torn fibre
        blob(cx, cy, R * 0.15, 12, 0.3, "rgba(44,28,14,0.96)", 0.75, 1.6);
        bore(cx, cy, R * 0.12);
      } else if (t === 4) {   // glass — laminated double-refraction spiderweb
        const n = 15, ang = [], len = [];
        let sumW = 0, wts = [];
        for (let i = 0; i < n; i++) { const w = 0.55 + r() * 1.1; wts.push(w); sumW += w; }
        let acc = r() * 6.283;
        for (let i = 0; i < n; i++) { ang.push(acc); acc += (wts[i] / sumW) * 6.283; len.push(R * (0.48 + r() * 0.48)); }
        // Subtle tilted-facet sky sheen between inner cracks
        for (let i = 0; i < n; i++) {
          if (r() > 0.38) continue;
          const j = (i + 1) % n, rr = Math.min(len[i], len[j]) * (0.28 + r() * 0.24);
          x.fillStyle = "rgba(224,246,255," + (0.09 + r() * 0.14).toFixed(3) + ")";
          x.beginPath(); x.moveTo(cx, cy);
          x.lineTo(cx + Math.cos(ang[i]) * rr, cy + Math.sin(ang[i]) * rr);
          x.lineTo(cx + Math.cos(ang[j]) * rr, cy + Math.sin(ang[j]) * rr);
          x.closePath(); x.fill();
        }
        // Double-refraction radial cracks (dark internal shadow + crisp bright edge)
        for (let i = 0; i < n; i++) {
          const ox = -Math.sin(ang[i]) * 0.8, oy = Math.cos(ang[i]) * 0.8;
          crack(cx + ox, cy + oy, ang[i], R * 0.04, len[i], 1.35, "rgba(12,24,32,0.44)");
          crack(cx, cy, ang[i], R * 0.04, len[i], 1.15, "rgba(244,253,255,0.92)");
          if (r() < 0.45 && len[i] > R * 0.55) {
            const br = len[i] * (0.42 + r() * 0.2);
            const ba = ang[i] + (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.3);
            crack(cx + Math.cos(ang[i]) * br, cy + Math.sin(ang[i]) * br, ba, 0, Math.min(R * 0.3, R * 0.95 - br), 0.75, "rgba(236,250,255,0.68)");
          }
        }
        // Staggered irregular polygonal cross-fractures (never smooth rings)
        const rings = [0.16, 0.30, 0.48, 0.66];
        for (let k = 0; k < rings.length; k++) {
          const al = k === 0 ? 0.80 : k === 1 ? 0.66 : k === 2 ? 0.48 : 0.32;
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const rA = R * rings[k] * (0.80 + r() * 0.40), rB = R * rings[k] * (0.80 + r() * 0.40);
            if (rA > len[i] * 0.88 || rB > len[j] * 0.88) continue;
            if (k >= 2 && r() < 0.35) continue;
            const ax = cx + Math.cos(ang[i]) * rA, ay = cy + Math.sin(ang[i]) * rA;
            const bx = cx + Math.cos(ang[j]) * rB, by = cy + Math.sin(ang[j]) * rB;
            x.strokeStyle = "rgba(12,24,32," + (al * 0.4).toFixed(3) + ")"; x.lineWidth = 1.1;
            x.beginPath(); x.moveTo(ax + 0.6, ay + 0.6); x.lineTo(bx + 0.6, by + 0.6); x.stroke();
            x.strokeStyle = "rgba(238,250,255," + al.toFixed(3) + ")"; x.lineWidth = k === 0 ? 1.05 : 0.78;
            x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
          }
        }
        halo(cx, cy, 0, R * 0.16, "242,251,255", 0.92);                  // crushed Hertzian cone
        chips(cx, cy, 9, R * 0.03, R * 0.13, R * 0.025, "rgba(248,254,255,0.88)");
        bore(cx, cy, R * 0.045);
      } else if (t === 5) {   // asphalt / dirt
        blob(cx, cy, R * 0.62, 16, 0.3, "rgba(118,113,104,0.35)", 1, 0.8); // pulverised aggregate
        chips(cx, cy, 10, R * 0.3, R * 0.7, R * 0.04, "rgba(140,134,124,0.6)");
        blob(cx, cy, R * 0.32, 14, 0.3, "rgba(22,22,22,0.92)");
        bore(cx, cy, R * 0.18);
      } else if (t === 6) {   // car paint over sheet steel
        blob(cx, cy, R * 0.66, 22, 0.25, "rgba(146,146,140,0.85)");     // primer where the coat flaked
        for (let i = 0; i < 6; i++) crack(cx, cy, r() * 6.28, R * 0.5, R * (0.72 + r() * 0.2), 1, "rgba(40,40,40,0.35)");
        blob(cx, cy, R * 0.42, 18, 0.2, "rgba(204,208,212,0.97)");     // bare metal
        x.strokeStyle = "rgba(90,92,96,0.9)"; x.lineWidth = R * 0.06;
        x.beginPath(); x.arc(cx, cy, R * 0.24, 0, Math.PI * 2); x.stroke();   // lip turned in
        bore(cx, cy, R * 0.2);
      } else {                // soft: plastic, rubber, upholstery
        blob(cx, cy, R * 0.5, 16, 0.3, "rgba(222,222,216,0.35)");       // stress whitening
        blob(cx, cy, R * 0.3, 22, 0.45, "rgba(18,18,18,0.9)");          // torn, ragged
        bore(cx, cy, R * 0.2);
      }
      x.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    // painted once (seeded): its canvas goes once the atlas is on the GPU
    return (CBZ.freeCanvasAfterUpload ? CBZ.freeCanvasAfterUpload(tex) : tex);
  }

  let holeMat = null, holeMatMounted = null, holeMatGlass = null, holeInst = null, aTileI = null, aClipI = null;
  const tileGeos = {};          // kind → PlaneGeometry carrying aTile per VERTEX (fallback mounted holes)
  const HOLE_ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
  const _holeNoop = function () {};
  function paintGlassCraterTex(seed) {
    // High-resolution 512x512 laminated auto-glass bullet fracture crater:
    // crushed white Hertzian pulverization cone + jagged dark puncture bore +
    // high-contrast double-refraction radial cracks (dark internal shadow +
    // luminous ice-white specular fracture edge) + irregular polygonal rings
    // + subtle tilted-facet sky sheen.
    const S = 512, PX = CBZ.deviceClass === "phone" ? 256 : 512, c = document.createElement("canvas");
    c.width = PX; c.height = PX;
    const x = c.getContext("2d");
    if (PX !== S) x.scale(PX / S, PX / S);
    x.clearRect(0, 0, S, S);
    let rs = (seed * 2654435761 + 1013904223) & 0x7fffffff;
    const r = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
    const cx = S * 0.5, cy = S * 0.5, maxR = S * 0.46;
    const nSpokes = 17 + ((r() * 5) | 0);
    const wts = []; let sumW = 0;
    for (let i = 0; i < nSpokes; i++) { const w = 0.52 + r() * 1.15; wts.push(w); sumW += w; }
    const spokes = [];
    let acc = r() * Math.PI * 2;
    for (let i = 0; i < nSpokes; i++) {
      const a = acc; acc += (wts[i] / sumW) * Math.PI * 2;
      const len = maxR * (0.46 + r() * 0.48);
      const pts = [[cx, cy]];
      let curA = a;
      for (let st = 1; st <= 5; st++) {
        curA += (r() - 0.5) * 0.14;
        const rr = len * (st / 5);
        pts.push([cx + Math.cos(curA) * rr, cy + Math.sin(curA) * rr]);
      }
      spokes.push({ a, len, pts });
    }
    const ringFracs = [0.13, 0.24, 0.39, 0.56, 0.74];
    const ringPts = [];
    for (let ri = 0; ri < ringFracs.length; ri++) {
      const arr = [];
      for (let i = 0; i < nSpokes; i++) {
        const sp = spokes[i];
        const dist = sp.len * Math.min(0.92, ringFracs[ri] * (0.76 + r() * 0.48));
        const f = Math.min(sp.pts.length - 1.001, (dist / sp.len) * (sp.pts.length - 1));
        const idx = f | 0, t = f - idx, p0 = sp.pts[idx], p1 = sp.pts[idx + 1];
        arr.push({ x: p0[0] + (p1[0] - p0[0]) * t, y: p0[1] + (p1[1] - p0[1]) * t, ok: dist < sp.len * 0.90 && (ri < 3 || r() < 0.65) });
      }
      ringPts.push(arr);
    }
    // Tilted laminated glass wedge sheen near core
    for (let ri = 0; ri < 3; ri++) {
      for (let i = 0; i < nSpokes; i++) {
        if (r() > 0.52) continue;
        const j = (i + 1) % nSpokes;
        const a0 = ri === 0 ? { x: cx, y: cy, ok: true } : ringPts[ri - 1][i];
        const b0 = ri === 0 ? { x: cx, y: cy, ok: true } : ringPts[ri - 1][j];
        const a1 = ringPts[ri][i], b1 = ringPts[ri][j];
        if (!a1.ok || !b1.ok) continue;
        const op = ri === 0 ? (0.28 + r() * 0.24) : (0.12 + r() * 0.16);
        x.fillStyle = r() < 0.35 ? ("rgba(14,32,44," + op.toFixed(3) + ")") : ("rgba(235,250,255," + op.toFixed(3) + ")");
        x.beginPath(); x.moveTo(a0.x, a0.y); x.lineTo(a1.x, a1.y); x.lineTo(b1.x, b1.y);
        if (ri > 0) x.lineTo(b0.x, b0.y);
        x.closePath(); x.fill();
      }
    }
    function strokeCrack(pts, w0, w1, alpha) {
      x.lineCap = "round"; x.lineJoin = "round";
      for (let i = 0; i + 1 < pts.length; i++) {
        const p0 = pts[i], p1 = pts[i + 1], f = i / Math.max(1, pts.length - 1);
        const w = w0 + (w1 - w0) * f, a = alpha * (1 - f * 0.42);
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dl = Math.hypot(dx, dy) || 1;
        const ox = -dy / dl * 1.5, oy = dx / dl * 1.5;
        x.strokeStyle = "rgba(8,20,30," + (a * 0.72).toFixed(3) + ")";
        x.lineWidth = w * 1.4;
        x.beginPath(); x.moveTo(p0[0] + ox, p0[1] + oy); x.lineTo(p1[0] + ox, p1[1] + oy); x.stroke();
        x.strokeStyle = "rgba(248,254,255," + Math.min(1, a * 1.05).toFixed(3) + ")";
        x.lineWidth = w;
        x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); x.stroke();
      }
    }
    for (let ri = 0; ri < ringPts.length; ri++) {
      const rp = ringPts[ri];
      const al = ri === 0 ? 0.96 : ri === 1 ? 0.88 : ri === 2 ? 0.74 : ri === 3 ? 0.56 : 0.36;
      const w = ri === 0 ? 2.6 : ri === 1 ? 2.0 : ri === 2 ? 1.5 : 1.15;
      for (let i = 0; i < nSpokes; i++) {
        const j = (i + 1) % nSpokes;
        if (!rp[i].ok || !rp[j].ok) continue;
        if (ri >= 3 && r() < 0.32) continue;
        const mx = (rp[i].x + rp[j].x) * 0.5 + (r() - 0.5) * (5 + ri * 3.5);
        const my = (rp[i].y + rp[j].y) * 0.5 + (r() - 0.5) * (5 + ri * 3.5);
        strokeCrack([[rp[i].x, rp[i].y], [mx, my], [rp[j].x, rp[j].y]], w, w * 0.85, al);
      }
    }
    for (let i = 0; i < nSpokes; i++) {
      const sp = spokes[i];
      strokeCrack(sp.pts, 3.2 + r() * 1.2, 0.9, 0.98);
      if (r() < 0.7 && sp.pts.length >= 4) {
        const bp = sp.pts[2 + ((r() * 2) | 0)];
        const ba = sp.a + (r() < 0.5 ? -1 : 1) * (0.24 + r() * 0.32);
        const blen = sp.len * (0.24 + r() * 0.28);
        const bend = [bp[0] + Math.cos(ba) * blen, bp[1] + Math.sin(ba) * blen];
        if (Math.hypot(bend[0] - cx, bend[1] - cy) < maxR * 0.98) {
          strokeCrack([bp, [bp[0] + Math.cos(ba) * blen * 0.5, bp[1] + Math.sin(ba) * blen * 0.5], bend], 1.8, 0.65, 0.84);
        }
      }
    }
    // Crushed milky-white laminated PVB Hertzian impact cone
    const h2 = x.createRadialGradient(cx, cy, 4, cx, cy, 48);
    h2.addColorStop(0.0, "rgba(255,255,255,0.98)");
    h2.addColorStop(0.32, "rgba(235,248,254,0.86)");
    h2.addColorStop(0.62, "rgba(210,236,246,0.34)");
    h2.addColorStop(1.0, "rgba(200,230,242,0)");
    x.fillStyle = h2; x.beginPath(); x.arc(cx, cy, 48, 0, Math.PI * 2); x.fill();
    for (let i = 0; i < 24; i++) {
      const a = r() * Math.PI * 2, d = 6 + r() * 26, sz = 3 + r() * 7;
      x.fillStyle = r() < 0.72 ? "rgba(248,254,255,0.94)" : "rgba(180,224,238,0.72)";
      x.beginPath();
      x.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      x.lineTo(cx + Math.cos(a + 0.35) * (d + sz), cy + Math.sin(a + 0.35) * (d + sz));
      x.lineTo(cx + Math.cos(a - 0.25) * (d + sz * 0.7), cy + Math.sin(a - 0.25) * (d + sz * 0.7));
      x.closePath(); x.fill();
    }
    // Dark jagged through-bore right at the impact center
    x.fillStyle = "rgba(6,10,14,0.96)";
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, rr = 8 + r() * 5.5;
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.closePath(); x.fill();
    // Circular edge mask so quad edges never show
    x.globalCompositeOperation = "destination-in";
    const mk = x.createRadialGradient(cx, cy, maxR * 0.72, cx, cy, S * 0.49);
    mk.addColorStop(0, "rgba(255,255,255,1)"); mk.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = mk; x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = "source-over";
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return (CBZ.freeCanvasAfterUpload ? CBZ.freeCanvasAfterUpload(tex) : tex);
  }
  function tileOff(kind, out, o) {
    const t = TILE[kind] | 0;
    out[o] = (t % AT_COLS) / AT_COLS;
    out[o + 1] = 1 - (((t / AT_COLS) | 0) + 1) / AT_ROWS;   // canvas y runs down, uv v runs up
  }
  function ensureHoles() {
    if (holeMat) return;
    const atlas = paintAtlas();
    holeMat = new THREE.MeshLambertMaterial({
      map: atlas, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    holeMat._shared = true;
    holeMat.onBeforeCompile = function (sh) {
      sh.vertexShader = "attribute vec2 aTile;\nattribute vec4 aClip;\nvarying vec2 vHPos;\nvarying vec4 vHClip;\n" + sh.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv * vec2(0.25, 0.5) + aTile;\n#endif\n#ifdef USE_UV\n  vUv = vUv * vec2(0.25, 0.5) + aTile;\n#endif\n  vHPos = position.xy;\n  vHClip = aClip;");
      sh.fragmentShader = "varying vec2 vHPos;\nvarying vec4 vHClip;\n" + sh.fragmentShader.replace(
        "void main() {",
        "void main() {\n  if (vHPos.x < vHClip.x || vHPos.x > vHClip.y || vHPos.y < vHClip.z || vHPos.y > vHClip.w) discard;");
    };
    holeMat.customProgramCacheKey = function () { return "cbzHoleAtlas3"; };
    holeMatMounted = new THREE.MeshLambertMaterial({
      map: atlas, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    holeMatMounted._shared = true;
    // Dedicated 512px high-res laminated glass spiderweb crater material (unlit so
    // bright fractured white lines read crisply even on shaded windshields!)
    holeMatGlass = [
      new THREE.MeshBasicMaterial({
        map: paintGlassCraterTex(19), transparent: true, depthWrite: false, opacity: 0.96, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }),
      new THREE.MeshBasicMaterial({
        map: paintGlassCraterTex(53), transparent: true, depthWrite: false, opacity: 0.96, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }),
    ];
    holeMatGlass[0]._shared = holeMatGlass[1]._shared = true;
    const g = new THREE.PlaneGeometry(1, 1);
    aTileI = new THREE.InstancedBufferAttribute(new Float32Array(HOLE_MAX * 2), 2);
    aTileI.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aTile", aTileI);
    const clipArr = new Float32Array(HOLE_MAX * 4);
    for (let i = 0; i < HOLE_MAX; i++) {
      clipArr[i * 4] = -1; clipArr[i * 4 + 1] = 1; clipArr[i * 4 + 2] = -1; clipArr[i * 4 + 3] = 1;
    }
    aClipI = new THREE.InstancedBufferAttribute(clipArr, 4);
    aClipI.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aClip", aClipI);
    g._shared = true;
    holeInst = new THREE.InstancedMesh(g, holeMat, HOLE_MAX);
    holeInst.count = 0;
    holeInst.frustumCulled = false;            // holes are scattered city-wide
    holeInst.receiveShadow = true;
    holeInst.renderOrder = 4;
    holeInst._bulletHole = true;
    holeInst.raycast = _holeNoop;
    holeInst.userData.noHit = true;
    holeInst.userData.decal = true;
    holeInst.userData.goreDecal = true;
    holeInst.name = "bulletHoles";
    scene.add(holeInst);
    const ks = Object.keys(TILE);
    const tOff = [0, 0];
    for (let i = 0; i < ks.length; i++) {
      const pg = new THREE.PlaneGeometry(1, 1);
      tileOff(ks[i], tOff, 0);
      const uv = pg.attributes.uv;
      for (let v = 0; v < uv.count; v++) {
        uv.setXY(v, uv.getX(v) * 0.25 + tOff[0], uv.getY(v) * 0.5 + tOff[1]);
      }
      pg._shared = true;
      tileGeos[ks[i]] = pg;
    }
  }
  let instFill = 0;
  const mounted = [];            // surface-projected (or fallback) hole records riding cars / doors / props
  let holeSeq = 0;
  const _zAxis = new THREE.Vector3(0, 0, 1);
  const _hq = new THREE.Quaternion();
  const _spinQ = new THREE.Quaternion();
  const _hp = new THREE.Vector3();
  const _hn = new THREE.Vector3();
  const _hd = new THREE.Vector3();
  const _hx = new THREE.Vector3();
  const _hy = new THREE.Vector3();
  const _ht = new THREE.Vector3();
  const _hs = new THREE.Vector3();
  const _hm = new THREE.Matrix4();
  const _hBw = new THREE.Matrix4();
  const _hBwi = new THREE.Matrix4();
  const _hToBox = new THREE.Matrix4();
  const _hBs = new THREE.Sphere();
  const _hPt = new THREE.Vector3();
  const _hBox = new THREE.Box3();
  const _ray = new THREE.Raycaster();
  const _nm = new THREE.Matrix3();
  const _UP = new THREE.Vector3(0, 1, 0);
  const _hColScratch = [];
  const _hTgt = [], _hTgtW = [];
  const _hClip = [-1, 1, -1, 1];
  // Orient +Z along the normal and spin in-plane. Wood keeps its splinters on
  // the grain (the tile's Y to world-up); everything else spins freely so no
  // two holes on a wall share a silhouette.
  function orientHole(q, n, kind) {
    q.setFromUnitVectors(_zAxis, n);
    let spin = rng() * Math.PI * 2;
    if (kind === "wood") {
      _ht.copy(_UP).addScaledVector(n, -n.y);                 // world-up, in the surface
      if (_ht.lengthSq() > 0.09) {
        _ht.normalize();
        _hy.set(0, 1, 0).applyQuaternion(q);
        _hs.crossVectors(_hy, _ht);
        spin = Math.atan2(_hs.dot(n), _hy.dot(_ht)) + (rng() - 0.5) * 0.25;
      }
    }
    _spinQ.setFromAxisAngle(_zAxis, spin);
    q.multiply(_spinQ);
    return q;
  }
  function isHoleTarget(o, isCar) {
    if (!o || !o.isMesh || !o.visible || o.isSkinnedMesh || o.isInstancedMesh || o._bulletHole) return false;
    if (o.name === "screen-crack") return false;
    if (isCar && (o.name === "cabin_room" || o.name === "cabin_lite" || o.name === "cabin_screens" || o.name === "cabin_steer")) return false;
    const u = o.userData;
    if (u && (u.occupant || u.goreDecal || u.decal || u.noHit || u.fx || u.transient || u.charRig || u.pilot || u.roadPaint)) return false;
    const mat = o.material;
    if (!mat || mat.visible === false || (!Array.isArray(mat) && mat.polygonOffset)) return false;
    return !!(o.geometry && o.geometry.attributes && o.geometry.attributes.position);
  }
  function isGlassObj(o) {
    if (!o) return false;
    if (o.userData && o.userData.carGlass) return true;
    let m = o.material;
    if (Array.isArray(m)) m = m[0];
    if (!m) return false;
    if (m.transmission > 0) return true;
    return !!(m.transparent && (m.opacity == null || m.opacity < 0.95) && !m._bodyPaint);
  }
  function gatherHoleMeshes(root, isCar, out) {
    out.length = 0;
    (function walk(o, top) {
      if (!top && o.visible === false) return;
      const u = o.userData;
      if (u && (u.occupant || u.goreDecal || u.decal || u.noHit || u.fx || u.charRig || u.pilot)) return;
      if (isHoleTarget(o, isCar)) out.push(o);
      const ch = o.children;
      if (ch) for (let i = 0; i < ch.length; i++) walk(ch[i], false);
    })(root, true);
    return out;
  }
  function rayHoleMeshes(meshes, ox, oy, oz, dx, dy, dz, far) {
    _ray.ray.origin.set(ox, oy, oz);
    _ray.ray.direction.set(dx, dy, dz).normalize();
    _ray.near = 0; _ray.far = far;
    if (CBZ.camera) _ray.camera = CBZ.camera;
    let best = null;
    for (let i = 0; i < meshes.length; i++) {
      let its;
      try { its = _ray.intersectObject(meshes[i], false); } catch (e) { continue; }
      for (let k = 0; k < its.length; k++) {
        const h = its[k];
        if (h.face && (!best || h.distance < best.distance)) best = h;
      }
    }
    return best;
  }
  function holeGroundY(x, z, refY) {
    const A = CBZ.city && CBZ.city.arena;
    let g = NaN;
    if (A && A.groundDecalY) g = +A.groundDecalY(x, z);
    if (!isFinite(g) && CBZ.floorAt) g = +CBZ.floorAt(x, z);
    if (!isFinite(g)) g = 0;
    if (CBZ.groundAt) {
      let s = NaN;
      try { s = +CBZ.groundAt(x, z, refY != null ? refY : undefined); } catch (e) { s = NaN; }
      if (isFinite(s) && s > g + 0.004) return s + 0.01;
    }
    return g;
  }
  function overOpenWater(x, y, z) {
    if (!CBZ.cityWaterAt || !CBZ.cityWaterAt(x, z)) return false;
    if (CBZ.groundAt) {
      try { const s = +CBZ.groundAt(x, z, y + 0.35); if (isFinite(s) && s > 0.25) return false; } catch (e) {}
    }
    return true;
  }
  // Compute tight world-space clip bounds in the hole quad's local [-0.5, 0.5] frame
  // so world bullet holes never overhang building corners, window jambs, thin poles,
  // rooftop edges, or curbs. Returns false if the hit is completely off-surface.
  function clipWorldHole(hp, hn, s, kind, opts, outQ, outClip) {
    outClip[0] = -1; outClip[1] = 1; outClip[2] = -1; outClip[3] = 1;
    const r = s * 0.5;
    if (Math.abs(hn.y) >= 0.65) {
      if (overOpenWater(hp.x, hp.y, hp.z)) return false;
      const gy0 = hp.y;
      let xMin = -r, xMax = r, zMin = -r, zMax = r, clipped = false;
      const exact = !!(opts.exact && CBZ.surfaceHit);
      const dropAt = function (wx, wz) {
        if (overOpenWater(wx, gy0, wz)) return true;
        // an exact hole asks the drawn surface itself: is there still a face
        // within ~3 cm under this edge (a kerb lip, a bench seat's edge)?
        if (exact) {
          // probe back INTO the face along its own normal (a ceiling faces down)
          const sy = hn.y > 0 ? 1 : -1;
          // (patient: a mesh beside it that nobody has shot at yet had its whole grid made for the edge of a hole, 15 to 28 ms;
          // until it has one the hole is not cut off there)
          return !CBZ.surfaceHit(wx, gy0 + 0.03 * sy, wz, 0, -sy, 0, 0.06, true) && !CBZ.surfaceHit.passed;
        }
        const gy = holeGroundY(wx, wz, gy0 + 0.35);
        return (gy0 - gy) > 0.12;
      };
      const bisect = function (dx, dz) {
        let lo = 0, hi = r;
        for (let it = 0; it < 4; it++) {
          const mid = (lo + hi) * 0.5;
          if (dropAt(hp.x + dx * mid, hp.z + dz * mid)) hi = mid; else lo = mid;
        }
        return lo;
      };
      if (dropAt(hp.x + r, hp.z)) { xMax = bisect(1, 0); clipped = true; }
      if (dropAt(hp.x - r, hp.z)) { xMin = -bisect(-1, 0); clipped = true; }
      if (dropAt(hp.x, hp.z + r)) { zMax = bisect(0, 1); clipped = true; }
      if (dropAt(hp.x, hp.z - r)) { zMin = -bisect(0, -1); clipped = true; }
      if (!clipped) { orientHole(outQ, hn, kind); return true; }
      if (xMax - xMin < s * 0.15 || zMax - zMin < s * 0.15) return false;
      // Align quad X=+X, Y=-Z (normal +Y), then rotate by multiples of 90 deg
      _hx.set(1, 0, 0).addScaledVector(hn, -hn.x).normalize();
      _hy.crossVectors(hn, _hx).normalize();
      _hBw.makeBasis(_hx, _hy, hn);
      outQ.setFromRotationMatrix(_hBw);
      const u0 = xMin / s, u1 = xMax / s;
      // _hy = hn × _hx ≈ (0, 0, -1) when hn ≈ (0, 1, 0), so local +Y maps to -Z
      const v0 = (_hy.z < 0 ? -zMax : zMin) / s;
      const v1 = (_hy.z < 0 ? -zMin : zMax) / s;
      outClip[0] = u0; outClip[1] = u1; outClip[2] = v0; outClip[3] = v1;
      return true;
    }
    // Vertical / near-vertical wall or post
    const hl = Math.hypot(hn.x, hn.z) || 1;
    const nx = hn.x / hl, nz = hn.z / hl;
    if (CBZ.cityShotHole && CBZ.cityShotHole(hp.x, hp.y, hp.z, nx, nz)) return false;
    const tx = -nz, tz = nx;
    const u0 = hp.x * tx + hp.z * tz;
    let uMin = u0 - r - 0.1, uMax = u0 + r + 0.1;
    let yMin = hp.y - r - 0.1, yMax = hp.y + r + 0.1;
    let haveBounds = false;
    // 1) Try struck mesh's world bounding box (if it's a single bounded panel/pillar)
    const obj = opts.object;
    if (obj && obj.isMesh && !obj.isInstancedMesh && obj.geometry) {
      try {
        _hBox.setFromObject(obj);
        const bx = _hBox.max.x - _hBox.min.x, by = _hBox.max.y - _hBox.min.y, bz = _hBox.max.z - _hBox.min.z;
        if (bx < 40 && bz < 40 && by < 100 &&
            hp.x >= _hBox.min.x - 0.18 && hp.x <= _hBox.max.x + 0.18 &&
            hp.y >= _hBox.min.y - 0.18 && hp.y <= _hBox.max.y + 0.18 &&
            hp.z >= _hBox.min.z - 0.18 && hp.z <= _hBox.max.z + 0.18) {
          const cx = (_hBox.min.x + _hBox.max.x) * 0.5, cz = (_hBox.min.z + _hBox.max.z) * 0.5;
          const halfU = Math.abs(tx) * bx * 0.5 + Math.abs(tz) * bz * 0.5;
          const cu = cx * tx + cz * tz;
          uMin = Math.max(uMin, cu - halfU);
          uMax = Math.min(uMax, cu + halfU);
          yMin = Math.max(yMin, _hBox.min.y);
          yMax = Math.min(yMax, _hBox.max.y);
          haveBounds = true;
        }
      } catch (e) {}
    }
    // 2) Tighten against matching nearby collider (catches thin posts, corners, carved wall remnants)
    if (CBZ.queryCollidersNear) {
      const near = CBZ.queryCollidersNear(hp.x, hp.z, 1.2, _hColScratch);
      let bestC = null, bestDist = 0.22;
      for (let i = 0; i < near.length; i++) {
        const c = near[i];
        if (!c || c.minX == null) continue;
        if (c.y0 != null && c.y1 != null && (hp.y < c.y0 - 0.12 || hp.y > c.y1 + 0.12)) continue;
        const cx = Math.max(c.minX, Math.min(c.maxX, hp.x));
        const cz = Math.max(c.minZ, Math.min(c.maxZ, hp.z));
        const d = Math.hypot(hp.x - cx, hp.z - cz);
        if (d < bestDist) { bestDist = d; bestC = c; }
      }
      if (bestC) {
        const bx = bestC.maxX - bestC.minX, bz = bestC.maxZ - bestC.minZ;
        const cx = (bestC.minX + bestC.maxX) * 0.5, cz = (bestC.minZ + bestC.maxZ) * 0.5;
        let halfU = Math.abs(tx) * bx * 0.5 + Math.abs(tz) * bz * 0.5;
        // Thin round posts/poles register as square boxes; trim slightly so decals don't stick past curved rim
        if (bx < 0.7 && bz < 0.7 && Math.abs(bx - bz) < 0.15) halfU *= 0.86;
        const cu = cx * tx + cz * tz;
        uMin = Math.max(uMin, cu - halfU);
        uMax = Math.min(uMax, cu + halfU);
        if (bestC.y0 != null) yMin = Math.max(yMin, bestC.y0);
        if (bestC.y1 != null) yMax = Math.min(yMax, bestC.y1);
        haveBounds = true;
      }
    }
    // 3) Trim away from open/broken window holes (cityShotHole)
    if (CBZ.cityShotHole) {
      const sh = function (du, dy) { return CBZ.cityShotHole(hp.x + tx * du, hp.y + dy, hp.z + tz * du, nx, nz); };
      if (sh(r, 0)) {
        let lo = 0, hi = r;
        for (let it = 0; it < 4; it++) { const mid = (lo + hi) * 0.5; if (sh(mid, 0)) hi = mid; else lo = mid; }
        uMax = Math.min(uMax, u0 + lo); haveBounds = true;
      }
      if (sh(-r, 0)) {
        let lo = 0, hi = r;
        for (let it = 0; it < 4; it++) { const mid = (lo + hi) * 0.5; if (sh(-mid, 0)) hi = mid; else lo = mid; }
        uMin = Math.max(uMin, u0 - lo); haveBounds = true;
      }
      if (sh(0, r)) {
        let lo = 0, hi = r;
        for (let it = 0; it < 4; it++) { const mid = (lo + hi) * 0.5; if (sh(0, mid)) hi = mid; else lo = mid; }
        yMax = Math.min(yMax, hp.y + lo); haveBounds = true;
      }
      if (sh(0, -r)) {
        let lo = 0, hi = r;
        for (let it = 0; it < 4; it++) { const mid = (lo + hi) * 0.5; if (sh(0, -mid)) hi = mid; else lo = mid; }
        yMin = Math.max(yMin, hp.y - lo); haveBounds = true;
      }
    }
    const dL = u0 - uMin, dR = uMax - u0, dB = hp.y - yMin, dT = yMax - hp.y;
    if (!haveBounds || (dL >= r && dR >= r && dB >= r && dT >= r)) {
      orientHole(outQ, hn, kind);
      return true;
    }
    if (Math.min(uMax, u0 + r) - Math.max(uMin, u0 - r) < s * 0.14) return false;
    if (Math.min(yMax, hp.y + r) - Math.max(yMin, hp.y - r) < s * 0.14) return false;
    // Align quad local X to wall tangent (tx,0,tz), local Y to world up, Z to hn
    _hx.set(tx, 0, tz).addScaledVector(hn, -(tx * hn.x + tz * hn.z)).normalize();
    _hy.crossVectors(hn, _hx).normalize();
    if (_hy.y < 0) { _hy.negate(); _hx.negate(); }
    _hBw.makeBasis(_hx, _hy, hn);
    outQ.setFromRotationMatrix(_hBw);
    const pad = 0.003;
    const signX = _hx.x * tx + _hx.z * tz >= 0 ? 1 : -1;
    const cu0 = (signX > 0 ? (uMin + pad - u0) : (u0 - (uMax - pad))) / s;
    const cu1 = (signX > 0 ? (uMax - pad - u0) : (u0 - (uMin + pad))) / s;
    const cv0 = (yMin + pad - hp.y) / s;
    const cv1 = (yMax - pad - hp.y) / s;
    outClip[0] = Math.max(-0.5, cu0); outClip[1] = Math.min(0.5, cu1);
    outClip[2] = Math.max(-0.5, cv0); outClip[3] = Math.min(0.5, cv1);
    return (outClip[1] - outClip[0] >= 0.12 && outClip[3] - outClip[2] >= 0.12);
  }
  function dropMounted(idx) {
    const rec = mounted.splice(idx, 1)[0];
    if (!rec) return;
    for (let i = 0; i < rec.pieces.length; i++) {
      const p = rec.pieces[i];
      if (p.mesh && p.mesh.parent) p.mesh.parent.remove(p.mesh);
      if (p.mesh && p.mesh.geometry && !p.mesh.geometry._shared) p.mesh.geometry.dispose();
    }
  }
  let routingProps = false;   // re-entry guard: prop reactions stamp holes of their own
  CBZ.bulletHole = function (pos, normal, opts) {
    opts = opts || {};
    const cam = CBZ.camera;
    // PLAYER-SHOT PROP ROUTING (see props.js cityShootProp) — before the LOD,
    // so a sniped hydrant still pops. opts.noProp opts out.
    if (!routingProps && !opts.noProp && CBZ.cityShootProp && CBZ.game && CBZ.game.mode === "city" && cam) {
      routingProps = true;
      try { CBZ.cityShootProp(cam.position, pos, !opts.car && !opts.mm); } finally { routingProps = false; }
    }
    const d = opts.dist != null ? opts.dist
      : (cam ? Math.hypot(pos.x - cam.position.x, pos.y - cam.position.y, pos.z - cam.position.z) : 0);
    if (d > holeLod()) return null;
    ensureHoles();
    const parent = opts.parent || scene;
    _hn.set(normal ? normal.x : 0, normal ? normal.y : 0, normal ? normal.z : 1);
    if (_hn.lengthSq() < 1e-6) _hn.set(0, 0, 1); else _hn.normalize();
    _hp.set(pos.x, pos.y, pos.z);
    let kind = opts.surface || kindFor(opts.material, opts.object);
    // CAR / DOOR / PROP SNAP: a parented point/normal often comes off a coarse
    // bounding-box slab test. Fire a ray along the actual shot direction (opts.dir)
    // or back along -normal into the REAL visible exterior meshes (skipping decals,
    // screen-cracks, occupants, cabin interior) so every mounted hole lands on real
    // triangles and gets projected onto them via CBZ.surfaceDecal.
    let bestHit = null;
    if (parent !== scene) {
      if (parent.updateWorldMatrix) parent.updateWorldMatrix(true, true);
      if (opts.hostMesh && opts.hostMesh.isMesh && opts.hostMesh.visible && opts.hostMesh.geometry) {
        _hTgt.length = 0;
        _hTgt.push(opts.hostMesh);
      } else {
        gatherHoleMeshes(parent, !!opts.car, _hTgt);
      }
      if (!_hTgt.length) return null;
      if (opts.dir && (opts.dir.x || opts.dir.y || opts.dir.z)) {
        _hd.set(opts.dir.x, opts.dir.y, opts.dir.z);
        if (_hd.lengthSq() > 1e-6) {
          _hd.normalize();
          bestHit = rayHoleMeshes(_hTgt, _hp.x - _hd.x * 1.5, _hp.y - _hd.y * 1.5, _hp.z - _hd.z * 1.5, _hd.x, _hd.y, _hd.z, 4.0);
        }
      }
      if (!bestHit) {
        bestHit = rayHoleMeshes(_hTgt, _hp.x + _hn.x * 1.5, _hp.y + _hn.y * 1.5, _hp.z + _hn.z * 1.5, -_hn.x, -_hn.y, -_hn.z, 4.0);
      }
      if (!bestHit || !bestHit.object || !bestHit.face) { _hTgt.length = 0; return null; }
      _hp.copy(bestHit.point);
      _nm.getNormalMatrix(bestHit.object.matrixWorld);
      _hn.copy(bestHit.face.normal).applyMatrix3(_nm).normalize();
      if (_hn.lengthSq() < 1e-6) _hn.set(0, 1, 0);
      // Ensure normal faces back toward incoming ray
      if (_hn.dot(_ray.ray.direction) > 0) _hn.negate();
      if (!opts.surface) {
        let pm = bestHit.object.material;
        if (Array.isArray(pm)) pm = pm[(bestHit.face && bestHit.face.materialIndex) || 0] || pm[0];
        const k = kindFor(pm, bestHit.object);
        if (k) kind = k;
        if (isGlassObj(bestHit.object)) kind = "glass";
      }
      // painted bodywork: the classifier's grey-default is sheet steel here
      if (opts.car && (kind == null || kind === "concrete" || kind === "metal" || kind === "brick" || kind === "wood")) kind = "carpaint";
    }
    kind = tileKind(kind || "concrete");
    // street-level hit with a wall-style normal → the pock lies FLAT on the
    // asphalt; mounted bodywork is exempt (a rocker-panel hole is vertical).
    if (!opts.exact && pos.y < 0.2 && Math.abs(_hn.y) < 0.5 && parent === scene) _hn.set(0, 1, 0);
    let s = opts.exactSize != null ? opts.exactSize : boreMm(opts) * 0.001 * SPREAD[kind] * (0.85 + rng() * 0.3);
    if (kind === "glass" && opts.exactSize == null) s = Math.min(0.42, Math.max(0.24, s));
    // FLUSH: a hair along the TRUE normal (never a visible gap edge-on) and
    // polygonOffset wins the depth test.
    const off = Math.max(parent !== scene ? 0.003 : 0.002, Math.min(0.006, s * 0.03));
    const seq = ++holeSeq;
    if (parent === scene) {
      // opts.exact: the point IS on the drawn surface (systems/surfacehit.js);
      // snapping it to the analytic ground height buried it under footways
      if (!opts.exact && Math.abs(_hn.y) >= 0.65) {
        const gy = holeGroundY(_hp.x, _hp.z, _hp.y + 0.35);
        if (Math.abs(gy - _hp.y) < 0.25) _hp.y = gy;
      }
      if (!clipWorldHole(_hp, _hn, s, kind, opts, _hq, _hClip)) return null;
      _hp.addScaledVector(_hn, off);
      _hm.compose(_hp, _hq, _hs.set(s, s, 1));
      const cap = Math.min(HOLE_MAX, holeCap());
      let slot;
      if (instFill < cap) { slot = instFill++; }
      else {
        if (instFill > cap) instFill = cap;
        slot = farthestOf(instFill, slotAt);
      }
      slotPos[slot * 3] = _hp.x; slotPos[slot * 3 + 1] = _hp.y; slotPos[slot * 3 + 2] = _hp.z;
      if (holeInst.parent !== scene) scene.add(holeInst);   // a world rebuild swept the scene
      holeInst.setMatrixAt(slot, _hm);
      tileOff(kind, aTileI.array, slot * 2);
      const c4 = slot * 4;
      aClipI.array[c4] = _hClip[0]; aClipI.array[c4 + 1] = _hClip[1];
      aClipI.array[c4 + 2] = _hClip[2]; aClipI.array[c4 + 3] = _hClip[3];
      holeInst.count = instFill;
      markRange(holeInst.instanceMatrix, slot * 16, 16, instFill * 16);
      markRange(aTileI, slot * 2, 2, instFill * 2);
      markRange(aClipI, slot * 4, 4, instFill * 4);
      return holeInst;
    }
    // ---- mounted: project directly onto the struck mesh triangles (and any shut
    // door/trunk leaves on a car) so the hole curves with fenders/windscreens/hydrants,
    // clips cleanly at window frames/edges, rides opening doors, and refits on dents.
    let count = 0, oldestIdx = -1;
    for (let i = mounted.length - 1; i >= 0; i--) {
      const r = mounted[i];
      if (!inScene(r.root)) { dropMounted(i); continue; }
      if (r.root === parent) {
        count++;
        if (oldestIdx < 0 || r.seq < mounted[oldestIdx].seq) oldestIdx = i;
      }
    }
    if (count >= holePerCar() && oldestIdx >= 0) dropMounted(oldestIdx);
    else if (mounted.length >= mountCap()) dropMounted(farthestOf(mounted.length, mountAt));

    const SD = CBZ.surfaceDecal;
    const pieces = [];
    if (SD && bestHit && bestHit.object) {
      const hitGlass = isGlassObj(bestHit.object) || kind === "glass";
      const vIn = hitGlass ? 0.055 : 0.07;
      const vOut = hitGlass ? 0.045 : 0.06;
      const depth = vIn + vOut;
      orientHole(_hq, _hn, kind);
      _hx.set(1, 0, 0).applyQuaternion(_hq).normalize();
      _hy.set(0, 1, 0).applyQuaternion(_hq).normalize();
      _hPt.copy(_hp).addScaledVector(_hn, (vOut - vIn) * 0.5);
      _hBw.makeBasis(
        _hx.clone().multiplyScalar(s),
        _hy.clone().multiplyScalar(s),
        _hn.clone().multiplyScalar(depth)
      );
      _hBw.setPosition(_hPt);
      _hBwi.copy(_hBw).invert();
      const bR = 0.5 * Math.sqrt(2 * s * s + depth * depth);

      // Candidate hosts: matching glass/opaque meshes of parent + shut car door/lid leaves
      _hTgtW.length = 0;
      const hosts = [], hostW = [];
      for (let i = 0; i < _hTgt.length; i++) {
        const o = _hTgt[i];
        if (o !== bestHit.object && isGlassObj(o) !== hitGlass) continue;
        hosts.push(o);
        hostW.push(o.matrixWorld);
      }
      if (opts.car) {
        const vis = (parent.userData && parent.userData.carVisual) || parent;
        const rig = vis._cbzDoorRig || parent._cbzDoorRig;
        if (rig && !rig.split) {
          const leaves = rig.lid ? (rig.doors || []).concat([rig.lid]) : (rig.doors || []);
          for (let di = 0; di < leaves.length; di++) {
            const g = leaves[di];
            if (!g || g.parent) continue;
            g.updateMatrix();
            for (let k = 0; k < g.children.length; k++) {
              const m = g.children[k];
              if (!m.isMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) continue;
              if (!m.material || Array.isArray(m.material) || m.material.polygonOffset) continue;
              if (isGlassObj(m) !== hitGlass) continue;
              m.updateMatrix();
              hosts.push(m);
              hostW.push(new THREE.Matrix4().multiplyMatrices(vis.matrixWorld, g.matrix).multiply(m.matrix));
            }
          }
        }
      }
      const tilePair = [0, 0];
      tileOff(kind, tilePair, 0);
      const useHiGlass = !!(hitGlass && holeMatGlass && holeMatGlass.length);
      const matPick = useHiGlass ? holeMatGlass[(seq + ((rng() * holeMatGlass.length) | 0)) % holeMatGlass.length] : holeMatMounted;
      for (let i = 0; i < hosts.length; i++) {
        const host = hosts[i], W = hostW[i], geo = host.geometry;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        if (geo.boundingSphere) {
          _hBs.copy(geo.boundingSphere).applyMatrix4(W);
          if (_hBs.center.distanceTo(_hPt) > _hBs.radius + bR) continue;
        }
        _hToBox.multiplyMatrices(_hBwi, W);
        const proj = SD.project(geo, _hToBox.elements, { minFacing: 0.22, maxTris: 200 });
        if (!proj) continue;
        const pOff = 0.0028 / Math.max(1e-4, W.getMaxScaleOnAxis());
        const posArr = new Float32Array(proj.n * 3), nrmArr = new Float32Array(proj.n * 3);
        if (!SD.refit(proj, geo, pOff, posArr, nrmArr)) continue;
        const uvArr = new Float32Array(proj.n * 2);
        if (useHiGlass) {
          for (let v = 0; v < proj.n; v++) {
            uvArr[v * 2] = proj.uv[v * 2];
            uvArr[v * 2 + 1] = proj.uv[v * 2 + 1];
          }
        } else {
          for (let v = 0; v < proj.n; v++) {
            uvArr[v * 2] = proj.uv[v * 2] * 0.25 + tilePair[0];
            uvArr[v * 2 + 1] = proj.uv[v * 2 + 1] * 0.5 + tilePair[1];
          }
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
        pGeo.setAttribute("normal", new THREE.BufferAttribute(nrmArr, 3));
        pGeo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
        pGeo.computeBoundingSphere();
        const pm = new THREE.Mesh(pGeo, matPick);
        pm.matrixAutoUpdate = false;
        pm.raycast = _holeNoop;
        pm.castShadow = false;
        pm.receiveShadow = !hitGlass;
        pm.renderOrder = Math.max(4, (host.renderOrder | 0) + 1);
        pm._bulletHole = true;
        pm.userData.noMerge = true;
        pm.userData.goreDecal = true;
        pm.userData.decal = true;
        pm.userData.noHit = true;
        host.add(pm);
        pieces.push({
          mesh: pm, host: host, d: proj, pos: posArr, nrm: nrmArr, off: pOff,
          srcGeo: geo, ver: geo.attributes.position.version,
        });
      }
    }
    _hTgt.length = 0;
    if (!pieces.length) {
      // Fallback only when CBZ.surfaceDecal is unavailable (e.g. minimal headless test)
      if (SD) return null;
      const host = (bestHit && bestHit.object) || parent;
      const pm = new THREE.Mesh(tileGeos[kind], holeMatMounted);
      pm.renderOrder = 4;
      pm.receiveShadow = true;
      pm._bulletHole = true;
      pm.raycast = _holeNoop;
      pm.userData.goreDecal = true;
      pm.userData.decal = true;
      pm.userData.noHit = true;
      _hp.addScaledVector(_hn, off);
      host.add(pm);
      host.worldToLocal(_hp);
      host.getWorldQuaternion(_hq);
      _hn.applyQuaternion(_hq.invert()).normalize();
      orientHole(pm.quaternion, _hn, kind);
      pm.position.copy(_hp);
      pm.scale.set(s, s, 1);
      pieces.push({ mesh: pm, host: host, d: null });
    }
    mounted.push({ root: parent, seq: seq, kind: kind, pieces: pieces, wx: _hp.x, wy: _hp.y, wz: _hp.z });
    return pieces[0].mesh;
  };
  function markRange(attr, start, count, fullLen) {
    if (!attr) return;
    if (attr.addUpdateRange && attr.updateRanges && attr.clearUpdateRanges) {
      if (attr.updateRanges.length > 32) { attr.clearUpdateRanges(); attr.addUpdateRange(0, fullLen); }
      else attr.addUpdateRange(start, count);
    }
    attr.needsUpdate = true;
  }
  function inScene(o) { while (o) { if (o === scene) return true; o = o.parent; } return false; }
  function mountAt(i, out) {
    const r = mounted[i];
    if (!r || !inScene(r.root)) return false;
    const p = r.root.position;
    out[0] = p ? p.x : r.wx; out[1] = p ? p.y : r.wy; out[2] = p ? p.z : r.wz;
    return true;
  }
  // Remove any world bullet holes inside an axis-aligned box (used when a wall
  // is breached by carveHole or a window pane shatters so holes never float in air)
  CBZ.bulletHolesClearInBox = function (minX, maxX, minY, maxY, minZ, maxZ) {
    if (!holeInst || instFill <= 0) return 0;
    let cleared = 0, minS = instFill, maxS = -1;
    for (let i = 0; i < instFill; i++) {
      const y = slotPos[i * 3 + 1];
      if (y < -9000) continue;
      const x = slotPos[i * 3], z = slotPos[i * 3 + 2];
      if (x >= minX && x <= maxX && y >= minY && y <= maxY && z >= minZ && z <= maxZ) {
        holeInst.setMatrixAt(i, HOLE_ZERO_M);
        slotPos[i * 3 + 1] = -9999;
        if (i < minS) minS = i;
        if (i > maxS) maxS = i;
        cleared++;
      }
    }
    if (cleared) markRange(holeInst.instanceMatrix, minS * 16, (maxS - minS + 1) * 16, instFill * 16);
    return cleared;
  };
  // Remove any mounted bullet holes attached to a specific mesh (e.g. a shattered car window)
  CBZ.bulletHolesClearOnObject = function (obj) {
    if (!obj) return 0;
    let cleared = 0;
    for (let i = mounted.length - 1; i >= 0; i--) {
      const r = mounted[i];
      if (!r || !r.pieces) continue;
      let match = false;
      for (let k = 0; k < r.pieces.length; k++) {
        let h = r.pieces[k].host;
        while (h) { if (h === obj) { match = true; break; } h = h.parent; }
        if (match) break;
      }
      if (match) { dropMounted(i); cleared++; }
    }
    return cleared;
  };
  // wipe every pock (new run / world rebuild) — pools survive, marks don't
  CBZ.bulletHolesReset = function () {
    instFill = 0;
    if (holeInst) {
      holeInst.count = 0;
      if (holeInst.instanceMatrix && holeInst.instanceMatrix.clearUpdateRanges) holeInst.instanceMatrix.clearUpdateRanges();
    }
    if (aTileI && aTileI.clearUpdateRanges) aTileI.clearUpdateRanges();
    if (aClipI && aClipI.clearUpdateRanges) aClipI.clearUpdateRanges();
    for (let i = mounted.length - 1; i >= 0; i--) dropMounted(i);
  };
  // for the tools: how many marks of each surface are live
  CBZ.bulletHoleAudit = function () {
    const by = {};
    let worldLive = 0;
    if (aTileI) {
      for (let i = 0; i < instFill; i++) {
        if (slotPos[i * 3 + 1] < -9000) continue;
        worldLive++;
        const u = aTileI.array[i * 2], v = aTileI.array[i * 2 + 1];
        const t = Math.round(u * AT_COLS) + (AT_ROWS - 1 - Math.round(v * AT_ROWS)) * AT_COLS;
        const k = Object.keys(TILE)[t] || "?";
        by[k] = (by[k] || 0) + 1;
      }
    }
    let mountedLive = 0, mountedPieces = 0;
    for (let i = 0; i < mounted.length; i++) {
      if (!inScene(mounted[i].root)) continue;
      mountedLive++;
      mountedPieces += mounted[i].pieces.length;
      const k = mounted[i].kind || "?";
      by[k] = (by[k] || 0) + 1;
    }
    return { world: worldLive, mounted: mountedLive, bySurface: by, drawCalls: (worldLive ? 1 : 0) + mountedPieces };
  };

  /* THE ROUNDS AND THE MARKS THEY LEAVE step in their OWN always-updater,
     ahead of the fade below. They used to share one callback with the flash
     fade, rounds first. The loop runs each callback in a try/catch, so one
     throw anywhere in a strike (an impact, a hole, a decal refit) skipped
     the fade for that frame. And a round was only switched off AFTER its
     strike returned, so the same round threw again every frame after that:
     every muzzle flash alive at that moment stopped fading for good, and an
     NPC's kept riding his chest after he put the gun away (reAnchor). Now
     a round is retired before its strike is drawn (stepRounds), and nothing
     here can stop a flash going out. */
  let _mhTick = 0;
  CBZ.onAlways(53.9, function (dt) {
    stepRounds(dt);
    // Keep projected mounted bullet holes glued to dented car panels and drop dead roots
    if (mounted.length && CBZ.surfaceDecal) {
      _mhTick++;
      let okRoot = null;
      for (let i = mounted.length - 1; i >= 0; i--) {
        const r = mounted[i];
        if (!r.root || !r.root.parent) { dropMounted(i); continue; }
        if (r.root !== okRoot && ((_mhTick + i) & 7) === 0) {
          if (!inScene(r.root)) { dropMounted(i); continue; }
          okRoot = r.root;
        }
        for (let k = 0; k < r.pieces.length; k++) {
          const p = r.pieces[k];
          if (!p.d || !p.host) continue;
          const g = p.host.geometry, pa = g && g.attributes && g.attributes.position;
          if (pa && (g !== p.srcGeo || pa.version !== p.ver)) {
            p.srcGeo = g; p.ver = pa.version;
            if (CBZ.surfaceDecal.refit(p.d, g, p.off, p.pos, p.nrm)) {
              p.mesh.geometry.attributes.position.needsUpdate = true;
              p.mesh.geometry.attributes.normal.needsUpdate = true;
              p.mesh.geometry.computeBoundingSphere();
            }
          }
        }
      }
    }
  });

  // one always-updater fades + recycles every transient (runs in all modes,
  // like the rig/facial layers, so brief bursts never freeze mid-fade).
  CBZ.onAlways(54, function (dt) {
    for (let i = liveFlashes.length - 1; i >= 0; i--) {
      const f = liveFlashes[i];
      f.life -= dt;
      f.spr.material.opacity = Math.max(0, f.life / f.max) * (f.peak != null ? f.peak : 1);
      if (f.life <= 0) {
        if (f.pl >= 0 && plGen[f.pl] === f.plGen) killPlume(f.pl);
        f.pl = -1;
        f.spr.visible = false; flashPool.push(f.spr); liveFlashes.splice(i, 1);
        f.actor = null;
      }
    }
    // bullet-impact streaks: integrate velocity + gravity, stretch along motion
    for (let i = 0; i < streaks.length; i++) {
      const p = streaks[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; continue; }
      p.vel.y -= p.grav * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const sp = p.vel.length();
      if (sp > 0.01) {
        _v0.copy(p.vel).multiplyScalar(1 / sp);
        p.mesh.quaternion.setFromUnitVectors(UP, _v0);
      }
      p.mesh.scale.set(p.w, p.len + Math.min(0.4, sp * 0.012), p.w);
      p.mesh.material.opacity = Math.max(0, p.life / p.max) * (p.grav > 5 ? 1 : 0.7);
    }
    for (let i = 0; i < puffs.length; i++) {
      const f = puffs[i];
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) { f.spr.visible = false; continue; }
      if (f.vx || f.vy || f.vz) {
        f.spr.position.x += f.vx * dt;
        f.spr.position.y += f.vy * dt;
        f.spr.position.z += f.vz * dt;
        const drag = Math.max(0, 1 - 3.5 * dt);
        f.vx *= drag; f.vz *= drag;
      }
      const k = 1 + f.grow * dt;
      f.spr.scale.multiplyScalar(k);
      const pk = f.peak != null ? f.peak : (f.spr.material.blending === THREE.NormalBlending ? 0.75 : 1);
      f.spr.material.opacity = Math.max(0, f.life / f.max) * pk;
    }
  });

  /* ---- TRACER ROUNDS IN FLIGHT: CBZ.tracerStreak(x0,y0,z0, x1,y1,z1, opts)
     A tracer is a burning pellet in the base of one round in N. What the eye
     keeps of it is a short glowing streak travelling at the round's own speed,
     not a line from the muzzle to the target drawn in one frame. The caller
     (who flies the round) hands this the streak's tail and head every step;
     each one lives a few frames and fades. ONE InstancedMesh, one draw call,
     whatever the battle is doing. The width grows with distance from the
     lens so a tracer still reads as a line at 400 m (that is what tracers
     are FOR). opts: {color (hex), life (s), width (m at 10 m)} */
  const TS_CAP = 192;
  let tsMesh = null, tsHead = 0;
  const tsLife = new Float32Array(TS_CAP), tsMax = new Float32Array(TS_CAP), tsCol = new Float32Array(TS_CAP * 3);
  const _tsM = new THREE.Matrix4(), _tsQ = new THREE.Quaternion(), _tsS = new THREE.Vector3(), _tsP = new THREE.Vector3(), _tsD = new THREE.Vector3();
  const _tsC = new THREE.Color();
  function ensureTs() {
    if (tsMesh) return tsMesh;
    const geo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    geo.translate(0, 0.5, 0);                       // base at the tail, +Y to the head
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false });
    tsMesh = new THREE.InstancedMesh(geo, mat, TS_CAP);
    tsMesh.name = "gunfx-tracers"; tsMesh.userData.fx = true;
    tsMesh.frustumCulled = false; tsMesh.renderOrder = 9;
    for (let i = 0; i < TS_CAP; i++) { tsMesh.setMatrixAt(i, ZERO_M); tsMesh.setColorAt(i, _tsC.setRGB(0, 0, 0)); }
    tsMesh.instanceMatrix.needsUpdate = true;
    if (tsMesh.instanceColor) tsMesh.instanceColor.needsUpdate = true;
    scene.add(tsMesh);
    return tsMesh;
  }
  CBZ.tracerStreak = function (x0, y0, z0, x1, y1, z1, opts) {
    const M = ensureTs();
    _tsD.set(x1 - x0, y1 - y0, z1 - z0);
    const len = _tsD.length();
    if (len < 0.05) return;
    _tsD.multiplyScalar(1 / len);
    const cam = CBZ.camera && CBZ.camera.position;
    const dc = cam ? Math.hypot(x1 - cam.x, y1 - cam.y, z1 - cam.z) : 30;
    // a tracer keeps reading as a line at 400 m (that is what tracers are FOR);
    // a ball round's faint blur may not outgrow what a real one shows
    let w = ((opts && opts.width) || 0.016) * (opts && opts.ball ? Math.min(2, Math.max(1, dc / 20)) : Math.max(1, dc / 32));
    // ONE THAT GOES PAST YOUR EYE IS A THREAD, NOT A TOWER. The width is right for
    // ten metres off and more; forty centimetres over the lens it covered three
    // degrees of the sky, a white wedge from the top of the picture to the horizon.
    // Where it comes nearest to the lens it is a third of a degree wide.
    if (cam) {
      const u = Math.max(0, Math.min(len, (cam.x - x0) * _tsD.x + (cam.y - y0) * _tsD.y + (cam.z - z0) * _tsD.z));
      w = Math.min(w, Math.max(0.0012, 0.003 * Math.hypot(x0 + _tsD.x * u - cam.x, y0 + _tsD.y * u - cam.y, z0 + _tsD.z * u - cam.z)));
    }
    const i = tsHead; tsHead = (tsHead + 1) % TS_CAP;
    _tsQ.setFromUnitVectors(UP, _tsD);
    _tsS.set(w, len, w);
    _tsP.set(x0, y0, z0);
    _tsM.compose(_tsP, _tsQ, _tsS);
    M.setMatrixAt(i, _tsM);
    _tsC.setHex((opts && opts.color) != null ? opts.color : 0xff6a30);
    tsCol[i * 3] = _tsC.r; tsCol[i * 3 + 1] = _tsC.g; tsCol[i * 3 + 2] = _tsC.b;
    M.setColorAt(i, _tsC);
    tsLife[i] = tsMax[i] = (opts && opts.life) || 0.05;
    M.instanceMatrix.needsUpdate = true;
    if (M.instanceColor) M.instanceColor.needsUpdate = true;
  };

  /* ---- BRASS: CBZ.ejectBrass(pos, right, opts)
     The case leaves the ejection port to the right and a little forward at a
     few metres a second, tumbles, hits the ground, skips once or twice and
     lies there. A battle leaves a carpet of it. Pooled in ONE InstancedMesh
     (the oldest case recycles), each case sized to its cartridge (opts.mm
     bore, opts.len case length), shotgun hulls red. opts: {mm, len, shell,
     groundY, fwd: {x,z} the gun's facing} */
  // TIER-3 PERSISTENT SHOOTOUT ROOM BRASS + BLAST SCORCH DECALS:
  // Raised single-draw-call brass casing capacity (360 -> 1400 desktop) with
  // spatial-priority recycling so casings carpet the floor of your current
  // shootout room without ever despawning while you fight there (0.00 ms CPU
  // once settled). Plus a single-draw-call persistent blast scorch/soot pool!
  const BR_CAP = CBZ.isMobileDevice ? 600 : 1400;
  let brMesh = null, brFill = 0, brLive = 0, brActiveN = 0;
  const BR = [];
  const _brE = new THREE.Euler(), _brC = new THREE.Color();
  function ensureBrass() {
    if (brMesh) return brMesh;
    const geo = new THREE.CylinderGeometry(1, 1, 1, 7);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a1800, emissiveIntensity: 0.25 });
    brMesh = new THREE.InstancedMesh(geo, mat, BR_CAP);
    brMesh.name = "gunfx-brass"; brMesh.userData.fx = true;
    brMesh.frustumCulled = false;
    brMesh.castShadow = false; brMesh.receiveShadow = false;
    for (let i = 0; i < BR_CAP; i++) {
      brMesh.setMatrixAt(i, ZERO_M);
      brMesh.setColorAt(i, _brC.setHex(0xd6a33b));
      BR.push({ on: false, rest: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wz: 0, gy: 0, r: 0.005, l: 0.045, t: 0 });
    }
    brMesh.instanceMatrix.needsUpdate = true;
    if (brMesh.instanceColor) brMesh.instanceColor.needsUpdate = true;
    scene.add(brMesh);
    return brMesh;
  }
  function recycleFarBrass() {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return 0;
    const cx = cam.x, cz = cam.z;
    let best = 0, bestD2 = -1;
    // Sample 48 slots (fast O(1)) preferring settled casings farthest from current room
    const step = Math.max(1, (BR_CAP / 48) | 0);
    for (let i = (brLive & 31); i < BR_CAP; i += step) {
      const b = BR[i];
      if (!b.on) return i;
      const dx = b.x - cx, dz = b.z - cz;
      const d2 = dx * dx + dz * dz + (b.rest ? 1600 : 0);
      if (d2 > bestD2) { bestD2 = d2; best = i; }
    }
    return best;
  }
  function brWrite(i) {
    const b = BR[i];
    _brE.set(b.rx, b.ry, b.rz);
    _tsQ.setFromEuler(_brE);
    _tsS.set(b.r, b.l, b.r);
    _tsP.set(b.x, b.y, b.z);
    _tsM.compose(_tsP, _tsQ, _tsS);
    brMesh.setMatrixAt(i, _tsM);
  }
  CBZ.ejectBrass = function (pos, right, opts) {
    opts = opts || {};
    const M = ensureBrass();
    const i = brFill < BR_CAP ? brFill++ : recycleFarBrass();
    const b = BR[i];
    if (b.on && !b.rest && brActiveN > 0) brActiveN--;
    const fx = opts.fwd ? opts.fwd.x : 0, fz = opts.fwd ? opts.fwd.z : 0;
    const sp = 2.6 + rng() * 1.6;
    b.on = true; b.rest = false; b.t = 0;
    b.x = pos.x + right.x * 0.06; b.y = pos.y; b.z = pos.z + right.z * 0.06;
    b.vx = right.x * sp + fx * (0.4 + rng() * 0.6) + (rng() - 0.5) * 0.5;
    b.vz = right.z * sp + fz * (0.4 + rng() * 0.6) + (rng() - 0.5) * 0.5;
    b.vy = 1.4 + rng() * 1.4;
    b.rx = rng() * 6.28; b.ry = rng() * 6.28; b.rz = rng() * 6.28;
    b.wx = (rng() - 0.5) * 50; b.wz = (rng() - 0.5) * 50;
    b.gy = opts.groundY != null ? opts.groundY : pos.y - 1.3;
    const mm = opts.shell ? 20 : (opts.mm || 5.7) * 1.95;      // the CASE is fatter than the bullet
    b.r = mm / 2000; b.l = opts.len || (opts.shell ? 0.07 : 0.045);
    M.setColorAt(i, _brC.setHex(opts.shell ? 0xa8231c : 0xd6a33b));
    if (M.instanceColor) M.instanceColor.needsUpdate = true;
    brWrite(i);
    M.count = brFill;
    M.instanceMatrix.needsUpdate = true;
    brLive++;
    brActiveN++;
  };
  CBZ.brassReset = function () {
    if (!brMesh) return;
    for (let i = 0; i < BR_CAP; i++) { BR[i].on = false; BR[i].rest = false; brMesh.setMatrixAt(i, ZERO_M); }
    brMesh.count = 0;
    brMesh.instanceMatrix.needsUpdate = true; brFill = 0; brLive = 0; brActiveN = 0;
    if (scMesh) {
      for (let i = 0; i < SC_CAP; i++) scMesh.setMatrixAt(i, ZERO_M);
      scMesh.count = 0; scMesh.instanceMatrix.needsUpdate = true; scFill = 0;
    }
  };
  // ---- PERSISTENT SINGLE-DRAW-CALL BLAST SCORCH / SOOT POOL ----
  const SC_CAP = CBZ.isMobileDevice ? 192 : 512;
  let scMesh = null, scFill = 0;
  const scPos = new Float32Array(SC_CAP * 3);
  function makeScorchTex() {
    // Organic fbm-noised blast char & crater depression — zero straight radial
    // spokes or starburst lines, fading smoothly to 0 well inside the quad edge.
    const N = 128;
    const c = document.createElement("canvas"); c.width = c.height = N;
    const g = c.getContext("2d");
    const img = g.createImageData(N, N);
    const d = img.data;
    function h2(ix, iy, s) {
      let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 1442695041)) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    function vn(x, y, s) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), e = h2(xi, yi + 1, s), f = h2(xi + 1, yi + 1, s);
      return a + (b - a) * u + (e - a) * v + (a - b - e + f) * u * v;
    }
    function fb(x, y, s) {
      return vn(x, y, s) * 0.55 + vn(x * 2.1 + 4.3, y * 2.1 - 2.7, s + 19) * 0.30 + vn(x * 4.4 - 1.9, y * 4.4 + 5.1, s + 43) * 0.15;
    }
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        const u = (px + 0.5) / N * 2 - 1;
        const v = (py + 0.5) / N * 2 - 1;
        const r = Math.hypot(u, v);
        if (r >= 0.96) continue;
        const n1 = fb(u * 2.6 + 3.1, v * 2.6 + 1.7, 71);
        const n2 = fb(u * 6.8 - 2.4, v * 6.8 + 4.9, 137);
        const warp = r + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.12;
        // Soft organic char falloff, guaranteed 0 before quad edge
        const edgeFade = Math.max(0, Math.min(1, (0.94 - r) / 0.22));
        let alpha = Math.max(0, Math.min(1, 1 - Math.pow(Math.max(0, warp) / 0.84, 1.55)));
        alpha = alpha * alpha * (3 - 2 * alpha) * edgeFade * (0.78 + 0.22 * n2);
        // Dark depressed pit in center -> warm charcoal/earth rim -> faint dusty ash halo
        const pit = Math.max(0, Math.min(1, 1 - warp / 0.36));
        const rim = Math.exp(-Math.pow((warp - 0.40) / 0.15, 2));
        // Subtle directional rim shading for 3D crater read
        const sun = Math.max(-1, Math.min(1, (-u * 0.65 - v * 0.65) / (r + 0.15)));
        const shade = 22 + rim * (28 + sun * 16) + (1 - pit) * (14 * n2) - pit * 14;
        const cr = Math.max(6, Math.min(72, Math.round(shade * 1.06)));
        const cg = Math.max(5, Math.min(66, Math.round(shade * 0.96)));
        const cb = Math.max(4, Math.min(58, Math.round(shade * 0.84)));
        const o = (py * N + px) * 4;
        d[o] = cr; d[o + 1] = cg; d[o + 2] = cb;
        d[o + 3] = Math.round(Math.max(0, Math.min(0.86, alpha * 0.86)) * 255);
      }
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
  }
  function ensureScorch() {
    if (scMesh) return scMesh;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshLambertMaterial({
      map: makeScorchTex(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    mat._shared = true;
    scMesh = new THREE.InstancedMesh(geo, mat, SC_CAP);
    scMesh.name = "gunfx-scorch"; scMesh.userData.fx = true; scMesh.userData.decal = true;
    scMesh.frustumCulled = false; scMesh.castShadow = false; scMesh.receiveShadow = true;
    scMesh.renderOrder = 3; scMesh.count = 0;
    scene.add(scMesh);
    return scMesh;
  }
  // the burnt patch's picture is painted and sent ahead, not in the frame of the first blast (core/fxwarm.js)
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "scorch", order: 46, make: function () { return [ensureScorch()]; } });
  const _scN = new THREE.Vector3(), _scQ = new THREE.Quaternion(), _scP = new THREE.Vector3(), _scS = new THREE.Vector3(), _scM = new THREE.Matrix4();
  CBZ.blastScorch = function (x, y, z, radius, normal) {
    const M = ensureScorch();
    if (M.parent !== scene) scene.add(M);
    let slot;
    if (scFill < SC_CAP) slot = scFill++;
    else {
      // Spatial-priority recycle: keep scorch marks in current block/room
      const cam = CBZ.camera && CBZ.camera.position;
      let best = 0, bestD2 = -1;
      if (cam) {
        for (let i = 0; i < SC_CAP; i++) {
          const dx = scPos[i * 3] - cam.x, dz = scPos[i * 3 + 2] - cam.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > bestD2) { bestD2 = d2; best = i; }
        }
      }
      slot = best;
    }
    if (normal && (normal.x || normal.y || normal.z)) _scN.set(normal.x, normal.y, normal.z).normalize();
    else _scN.set(0, 1, 0);
    _scQ.setFromUnitVectors(_zAxis, _scN);
    _spinQ.setFromAxisAngle(_zAxis, rng() * Math.PI * 2);
    _scQ.multiply(_spinQ);
    const r = Math.max(0.9, Math.min(12, radius || 2.8));
    const yy = (!normal && CBZ.groundAt) ? Math.max(y || 0, CBZ.groundAt(x, z)) : (y || 0);
    _scP.set(x + _scN.x * 0.025, yy + _scN.y * 0.025, z + _scN.z * 0.025);
    _scS.set(r * 2, r * 2, 1);
    _scM.compose(_scP, _scQ, _scS);
    scPos[slot * 3] = _scP.x; scPos[slot * 3 + 1] = _scP.y; scPos[slot * 3 + 2] = _scP.z;
    M.setMatrixAt(slot, _scM);
    M.count = scFill;
    M.instanceMatrix.needsUpdate = true;
    return M;
  };
  CBZ.combatDecalAudit = function () { return { holes: instFill, brass: brFill, brassCap: BR_CAP, scorches: scFill, scorchCap: SC_CAP }; };
  CBZ.onAlways(54.5, function (dt) {
    if (plMesh) {
      let anyP = false;
      for (let i = 0; i < PL_CAP; i++) {
        if (plLife[i] <= 0) continue;
        plLife[i] -= dt;
        anyP = true;
        if (plLife[i] <= 0) { killPlume(i); continue; }
        const k = plLife[i] / plMax[i];
        plMesh.setColorAt(i, _plC.setRGB(1 * k, 0.73 * k, 0.36 * k));
      }
      if (anyP && plMesh.instanceColor) plMesh.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < flLights.length; i++) {
      const fl = flLights[i];
      if (fl.life <= 0) continue;
      fl.life -= dt;
      if (fl.life <= 0) { fl.light.intensity = 0; continue; }
      const k = fl.life / fl.max;
      fl.light.intensity = fl.peak * k * k;
    }
    if (tsMesh) {
      let any = false;
      for (let i = 0; i < TS_CAP; i++) {
        if (tsLife[i] <= 0) continue;
        tsLife[i] -= dt;
        any = true;
        if (tsLife[i] <= 0) { tsMesh.setMatrixAt(i, ZERO_M); tsMesh.setColorAt(i, _tsC.setRGB(0, 0, 0)); tsMesh.instanceMatrix.needsUpdate = true; continue; }
        const k = tsLife[i] / tsMax[i];
        _tsC.setRGB(tsCol[i * 3] * k, tsCol[i * 3 + 1] * k, tsCol[i * 3 + 2] * k);
        tsMesh.setColorAt(i, _tsC);
      }
      if (any && tsMesh.instanceColor) tsMesh.instanceColor.needsUpdate = true;
    }
    if (brMesh && brActiveN > 0 && dt > 0) {
      const h = Math.min(dt, 0.05);
      let moved = false;
      for (let i = 0; i < brFill; i++) {
        const b = BR[i];
        if (!b.on || b.rest) continue;
        b.t += h;
        b.vy -= 9.81 * h;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        b.rx += b.wx * h; b.rz += b.wz * h;
        if (b.y <= b.gy + b.r) {
          b.y = b.gy + b.r;
          if (Math.abs(b.vy) < 0.7 || b.t > 2.5) {
            // down: lying on its side, rolled to a stop (0.00 ms CPU from now on)
            b.rest = true; b.rx = Math.PI / 2; b.rz = 0; b.ry = rng() * 6.28;
            if (brActiveN > 0) brActiveN--;
          } else {
            b.vy = -b.vy * 0.32; b.vx *= 0.5; b.vz *= 0.5; b.wx *= 0.55; b.wz *= 0.55;
          }
        }
        brWrite(i);
        moved = true;
      }
      if (moved) brMesh.instanceMatrix.needsUpdate = true;
    }
  });

  // ---- FIRST-SHOT PREWARM (same de-spike as crashfx's first-blast block) ----
  // The tracer Line, the muzzle-flash sprite and the impact textures were all
  // minted lazily on the FIRST shot of a session — and r128 only compiles a
  // material's shader program the first time an object using it actually
  // renders, so the first trigger pull paid canvas bakes + allocations + a
  // LineBasicMaterial/SpriteMaterial program compile inside one frame. Build
  // them at load instead (visible=false, exactly the shape the pools recycle
  // into); core/fxwarm.js compiles their programs during the play-start
  // transition, so the first shot of the session hits warm caches.
  flashTex = makeFlashTex();
  plumeTex = makePlumeTex();
  sparkTex = makeSparkTex();
  puffTex = makePuffTex();
  // the impact-puff sprites above were built map-LESS (their map used to arrive
  // with the first bulletImpact, without needsUpdate). That only worked because
  // their first render happened after that assignment; with the play-start
  // renderer.compile() pass (core/fxwarm.js) their program would be frozen in
  // the no-map variant — r128 only re-keys a program on needsUpdate. Seat the
  // map NOW so the material carries one from birth and every later swap at
  // bulletImpact is texture↔texture (uniform rebind, never a program change).
  for (let i = 0; i < puffs.length; i++) puffs[i].spr.material.map = puffTex;
  // the hole atlas + its one InstancedMesh: painted and parented at load, so
  // the first pock of the session is a setMatrixAt, not a canvas bake.
  try { ensureHoles(); } catch (e) { /* headless: built lazily on first hole */ }
  for (let i = 0; i < 2; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flashTex, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    s.renderOrder = 9; s.visible = false;
    scene.add(s);
    flashPool.push(s);
  }
  try { ensurePlume(); ensureTs(); ensureFlashLights(); } catch (e) { /* headless: built on first shot */ }
})();
