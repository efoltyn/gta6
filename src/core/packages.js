/* ============================================================
   core/packages.js — GAME PACKAGES: the city as a game engine.

   WHY THIS EXISTS
   Every big venue (casino, raceway, arena, precinct, airport, base,
   city hall, open water) kept getting built one of two bad ways:
   as a from-scratch standalone that reinvents renderer/input/NPCs/
   audio, or as a thin "feature" (a dressed room + a menu) that
   answers no WHY. This file is the third way: a package registers a
   real game and the ENGINE supplies everything generic — rendering,
   the interaction system, colliders, money, HUD, NPC rigs, seeded
   randomness, the update loop. A package contains ONLY its domain:
   its venue dressing, its rules, its arc.

   CONTRACT (what a package gets and must respect)
     CBZ.games.register({
       id, title,
       venue: { lotKind: "casino" }        // claim city lots of a kind
              | { site: "custom" },        // no lot: package resolves its own anchor in build()
       build(ctx, venue),                  // dress venue.group (LOCAL coords; group sits at lot center)
       update(ctx, dt),                    // ticked while mounted (CBZ.PRIO.GAMEPLAY band)
       api,                                // optional: exposed at CBZ.games.api[id] for tools/probes
     })
     ctx services — the ONLY surface a package should touch:
       ctx.THREE ctx.mat/pmat/emat ctx.box/cyl ctx.canvasTex     geometry/materials
       ctx.canvasTexLive(w,h) -> {canvas, cc, tex, w, h, paint()} A BOARD THAT CHANGES:
                                                                 canvasTex paints once and drops the
                                                                 2d context; this keeps it. paint() is
                                                                 the only needsUpdate — event-driven,
                                                                 never per frame.
       ctx.solid(x1,z1,x2,z2[,y0,y1])                            colliders (#3: auto markCollidersDirty)
       ctx.light(x,y,z,color,i,dist)                             budgeted PointLights (≤8/venue)
       ctx.npc(spec) -> handle                                   REAL city ped: brain+outfit+gunpoint+cityKillPed. USE THIS.
       ctx.rig(opts) ctx.idle(rig)                               DEPRECATED bare voxel dummy — fallback only (no brain/death)
       ctx.zone({id,label,pos:[x,z],r,onUse,canShow})            interactions (#14 registerZone, slot "e")
       ctx.mission({title,goal,at:[x,z],reward,onComplete})      TRACKED PAID OBJECTIVE (core/mission.js):
                                                                 HUD line + map waypoint + world beacon + phone
                                                                 card + wallet payout, all for one call. Never
                                                                 null — inert handle if the block is absent.
       ctx.wallet.cash()/spend(n)/give(n)/canAfford(n)           REAL city money (#6b via CBZ.city)
       ctx.hud.feed/toast                                        short status chips (no panel: see ctx.zone verbs)
       ctx.rand(a,b,salt) ctx.stream(name)                       DETERMINISM LAW (#12): never Math.random
       ctx.anim(fn(dt,t))                                        per-frame animator; return false to end
       ctx.state(init)                                           package save-bag (localStorage-mirrored)
   RULES
     - build() must be deterministic per seed (position-hash streams only).
     - Venue groups carry userData.gamePkg so core/batch.js SPARES them.
     - Claimed lots get lot._gamePkg = id at order 88 — interior dressers
       (e.g. city/casino.js at order 90) skip those lots.
     - Every prop a package builds must be interactable or load-bearing
       (owner's WHY rule). Decoration with no job gets cut in review.
   Revert: CBZ.CONFIG.GAME_PACKAGES = false (nothing mounts, zero cost).
   Dev loop: games/dev.html?pkg=<id> boots the engine and mounts one
   package on a flat pad at the spawn — iterate there, not in a fork.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.GAME_PACKAGES == null) CBZ.CONFIG.GAME_PACKAGES = true;
  // The world VERBS (ctx.time / ctx.water / ctx.weather) split in two: reads
  // are free and always work, DRIVERS mutate the shared world. Only the drivers
  // are risky, so only the drivers get the flag — false makes every one of them
  // an inert `return false` while every read carries on answering.
  if (CBZ.CONFIG.PKG_WORLD_DRIVE == null) CBZ.CONFIG.PKG_WORLD_DRIVE = true;

  const defs = [];        // registered package defs
  const live = [];        // mounted instances {def, ctx, venue}
  const api = {};         // def.api exposure for probes/tools

  /* ---------------- shared materials (one cache for every package) --------
     TRAP, and it has bitten: these three caches are keyed ONLY by colour and
     shared by every mounted venue in the world. NEVER mutate what they hand
     back — hanging a map/emissiveMap on ctx.mat(0x11161d), or dialling its
     opacity, repaints every same-coloured box in every package. A SCREEN is
     always a FRESH material instance (see games/racing.js's timing tower and
     games/government.js's tally board). */
  const mats = {};
  function mat(c) { return mats["l" + c] || (mats["l" + c] = new THREE.MeshLambertMaterial({ color: c })); }
  function pmat(c, s) { const k = "p" + c + "_" + (s || 6); return mats[k] || (mats[k] = new THREE.MeshPhongMaterial({ color: c, shininess: s || 6, specular: 0x1c1c1c })); }
  function emat(c, i) { const k = "e" + c + "_" + (i == null ? 0.9 : i); return mats[k] || (mats[k] = new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: i == null ? 0.9 : i })); }
  function box(parent, x, y, z, w, h, d, m, ry) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); if (ry) mesh.rotation.y = ry;
    parent.add(mesh); return mesh;
  }
  function cyl(parent, x, y, z, rt, rb, h, m, seg) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), m);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }
  function canvasTex(w, h, draw, rx, ry) {
    // painted the first frame it is drawn, the canvas given back after the
    // upload (core/texfree.js): a package's signs sat in the boot as canvases
    // whether or not its building was ever in sight
    let t;
    if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(w, h, function (cc) { draw(cc, w, h); }, { name: "package-sign" });
    else {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      draw(c.getContext("2d"), w, h);
      t = new THREE.CanvasTexture(c);
    }
    if (rx || ry) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); }
    return t;
  }
  /* canvasTexLive(w,h) — the LIVE sibling of canvasTex.
     WHY IT EXISTS: canvasTex paints ONCE and throws the 2d context away, which
     is exactly right for a sign and useless for a board that CHANGES. So every
     package with a changing board hand-rolled the same four lines instead —
     government's tally board, police's duty roster and cage nameplate, boxing's
     judges' scorecards — because the shared helper could not hand the context
     back. This returns the shape all four had already invented, so adoption is
     one line and every draw function downstream is untouched:
         const b = ctx.canvasTexLive(512, 320);
         b.cc.fillRect(0, 0, b.w, b.h);   // …draw…
         b.paint();                       // upload, once, when the data changed
     paint() is the ONE place needsUpdate is set, and that is the contract: a
     CanvasTexture re-upload is real per-frame GPU cost, so a live board redraws
     on EVENTS (a vote flipped, a shift changed), never per frame. */
  function canvasTexLive(w, h) {
    // the canvas is made when the board is first drawn on or drawn
    // (core/texfree.js liveCanvas): a package's board nobody has painted yet
    // holds no backing store
    if (CBZ.liveCanvas) return CBZ.liveCanvas(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const tex = new THREE.CanvasTexture(canvas);
    const rec = {
      canvas: canvas, cc: canvas.getContext("2d"), tex: tex, w: w, h: h,
      paint: function () { tex.needsUpdate = true; return rec; },
    };
    return rec;
  }

  /* ---------------- DEPRECATED bare voxel dummy ---------------------------
     DEPRECATED: use ctx.npc(spec) instead — it requisitions a REAL city ped
     (real brain, cityOutfitFor wardrobe, gunpoint hands-up, cityKillPed death,
     collision), which is the whole point of a shared engine: less duplication,
     one NPC that every minigame improves. This bare rig is kept ONLY as the
     ctx.npc fallback for when the ped system is absent (a bare dev harness) and
     for the handful of pure-visual props a package animates itself via ctx.anim
     (a boxing package driving .armL/.armR). It has no brain, no death funnel,
     no interaction — never reach for it directly in new package code. */
  function rig(o) {
    o = o || {};
    const g = new THREE.Group();
    const skin = o.skin || 0xcfa288, shirt = o.shirt || 0x3a4a52, pants = o.pants || 0x22262c, hair = o.hair || 0x241a10;
    const legL = new THREE.Group(); legL.position.set(-0.12, 0.74, 0); g.add(legL);
    const legR = new THREE.Group(); legR.position.set(0.12, 0.74, 0); g.add(legR);
    box(legL, 0, -0.37, 0, 0.17, 0.74, 0.2, mat(pants)); box(legR, 0, -0.37, 0, 0.17, 0.74, 0.2, mat(pants));
    box(legL, 0, -0.71, 0.045, 0.18, 0.1, 0.3, mat(0x14100c)); box(legR, 0, -0.71, 0.045, 0.18, 0.1, 0.3, mat(0x14100c));
    const torso = box(g, 0, 1.05, 0, 0.48, 0.64, 0.27, mat(shirt));
    if (o.vest) box(g, 0, 1.0, 0, 0.5, 0.5, 0.29, mat(o.vest));
    const armL = new THREE.Group(); armL.position.set(-0.305, 1.3, 0); g.add(armL);
    const armR = new THREE.Group(); armR.position.set(0.305, 1.3, 0); g.add(armR);
    box(armL, 0, -0.3, 0, 0.13, 0.6, 0.16, mat(o.sleeves || shirt));
    box(armR, 0, -0.3, 0, 0.13, 0.6, 0.16, mat(o.sleeves || shirt));
    box(armL, 0, -0.56, 0, 0.11, 0.12, 0.13, mat(skin)); box(armR, 0, -0.56, 0, 0.11, 0.12, 0.13, mat(skin));
    const head = new THREE.Group(); head.position.set(0, 1.55, 0); g.add(head);
    box(head, 0, 0, 0, 0.3, 0.3, 0.3, mat(skin));
    box(head, 0, 0.13, -0.02, 0.32, 0.1, 0.32, mat(hair));
    if (o.cap) { box(head, 0, 0.17, 0, 0.33, 0.09, 0.33, mat(o.cap)); box(head, 0, 0.13, 0.19, 0.32, 0.05, 0.1, mat(o.cap)); }
    if (o.shades) box(head, 0, 0.02, 0.16, 0.26, 0.06, 0.03, mat(0x0a0a0a));
    const R = { g, armL, armR, legL, legR, head, torso };
    R.at = function (x, z, ry) { g.position.x = x; g.position.z = z; g.rotation.y = ry || 0; return R; };
    R.stand = function () { armL.rotation.set(0.06, 0, 0.14); armR.rotation.set(0.06, 0, -0.14); legL.rotation.x = legR.rotation.x = 0; return R; };
    R.fold = function () { armL.rotation.set(-1.15, 0, -0.5); armR.rotation.set(-1.2, 0, 0.55); return R; };
    R.deal = function () { armL.rotation.set(-0.75, 0, -0.38); armR.rotation.set(-0.75, 0, 0.38); return R; };
    R.sit = function () { legL.rotation.x = legR.rotation.x = -1.32; g.position.y += 0.18; armL.rotation.set(-0.6, 0, -0.1); armR.rotation.set(-0.6, 0, 0.1); return R; };
    R.stand();
    return R;
  }

  /* ---------------- ctx.npc: REAL city peds for packages ------------------
     A package requisitions the NPC the city already ships instead of hand-
     coding one: makePed gives it the aggr brain, the cityOutfitFor wardrobe,
     the gunpoint hands-up, the cityKillPed death funnel (#7) and normal
     collision (#1). The role map below only picks the CASTING opts (job +
     archetype) that dress + behave the part — every appearance/behaviour roll
     still happens inside makePed off the SEEDED stream we hand it, so builds
     stay byte-identical per seed (determinism law #12; no Math.random here). */
  const NPC_ROLES = {
    dealer:   { job: "croupier",       archetype: "merchant" },      // → waiter blacks (dealer read)
    croupier: { job: "croupier",       archetype: "merchant" },
    cashier:  { job: "cage cashier",   archetype: "merchant" },      // → vendor apron
    guard:    { job: "security guard", archetype: "professional" },  // → guard blacks
    bouncer:  { job: "bouncer",        archetype: "professional" },
    pitboss:  { job: "pit boss",       archetype: "exec" },          // → charcoal suit (archetype path)
    shark:    { job: "high roller",    archetype: "exec", wealth: 0.9 },
    patron:   { job: "patron",         archetype: "nightlife" },     // → club dress/suit mix
  };
  function npcOptsFor(role, spec, pinned) {
    const R = NPC_ROLES[role] || { job: role, archetype: "merchant" };
    const opts = {
      // "staff" (pinned) fails the hourly recast's `kind !== "civilian"` test, so
      // posted staff never get re-cast into a random dealer/tweaker at dusk.
      kind: pinned ? "staff" : "civilian",
      name: spec.name || null,
      job: R.job, archetype: R.archetype,
      // meek + unarmed → markGunpoint reliably throws the hands up (poise, not a draw-back).
      aggr: R.aggr != null ? R.aggr : 0.22,
      armed: false, snitch: 0.08,
      wealth: R.wealth != null ? R.wealth : 0.55,
    };
    // outfit override (cityOutfitFor-compatible): number = plain torso color;
    // string = a job hint the shared wardrobe (jobFit) dresses; object = raw
    // makePed opts (advanced — {gang, cop, outfit, ...}).
    const of = spec.outfit;
    if (typeof of === "number") opts.outfit = of;
    else if (typeof of === "string") opts.job = of;
    else if (of && typeof of === "object") { for (const k in of) opts[k] = of[k]; }
    return opts;
  }
  // Package furniture is authored here in exact metres, so a seated cast member
  // can hand character.js the height of the cushion it is visibly sitting on.
  // Never infer it: a lot of legacy "chairs" are single tall blocks, and using
  // the generic 0.45 m chair number for those would bury the rig in the mesh.
  function npcSeatRef(src) {
    if (!src || (CBZ.CONFIG && CBZ.CONFIG.PROPS_SEAT_GEOM === false)) return null;
    if (typeof src === "string") {
      if (CBZ.propSeatRef) return CBZ.propSeatRef(src);
      return { cushion: CBZ.propSeatHeight ? CBZ.propSeatHeight(src) : 0.45, floorBelow: 0 };
    }
    const cushion = src.cushion != null ? Number(src.cushion) :
      (src.cushionH != null ? Number(src.cushionH) : NaN);
    if (!Number.isFinite(cushion)) return null;
    const below = src.floorBelow != null ? Number(src.floorBelow) : 0;
    return { cushion: cushion, floorBelow: Number.isFinite(below) ? below : 0 };
  }
  function npcSetPose(ped, verb, seatRef) {
    if (!ped || !ped.char) return;
    if (CBZ.setCharPose) CBZ.setCharPose(ped.char, verb);
    else { ped.char.sitting = (verb === "sit"); ped.char.pose = (verb && verb !== "sit" && verb !== "stand") ? verb : null; }
    ped.char.seatRef = verb === "sit" ? npcSeatRef(seatRef) : null;
  }
  function npcDispose(ped) {
    if (!ped) return;
    const arr = CBZ.cityPeds;
    if (arr) { const i = arr.indexOf(ped); if (i >= 0) arr.splice(i, 1); }
    if (CBZ.cityDormDrop) CBZ.cityDormDrop(ped);   // asleep or a far record (city/peds.js)
    ped._iopts = null;                       // drop the [E] Talk options with the ped
    ped.staffPost = null;
    if (ped.group && ped.group.parent) ped.group.parent.remove(ped.group);
    if (ped.group) ped.group.traverse(function (obj) {
      if (obj.isSprite) return;              // shared r128 sprite geometry — never dispose
      if (obj.geometry && !obj.geometry._shared && obj.geometry.dispose) { try { obj.geometry.dispose(); } catch (e) {} }
      if (obj.material) { const m = obj.material; if (Array.isArray(m)) m.forEach((x) => x && !x._shared && x.dispose && x.dispose()); else if (!m._shared && m.dispose) m.dispose(); }
    });
  }

  /* ---------------- there is no package panel -----------------------------
     Every venue game used to share one HTML overlay (ctx.hud.panel: a card of
     data-act buttons at the bottom of the screen, #pkgPanel). The casino, the
     ocean kiosk, boxing, the airport, the precinct, City Hall and the base
     now put what the player does on people, paper and objects (ctx.zone with
     verbs, CBZ.interactions.registerFor on a cast ped, CBZ.cityPaper), so the
     overlay, its click delegation and its Esc listener are deleted.
     ctx.hud.closePanel stays as a no-op for the one caller that only ever
     closed it (games/jail.js). */
  function closePanel() {}

  /* ---------------- world-verb vocabularies ------------------------------
     Names, not numbers. "dusk" is the thing an author means; 0.5 is the thing
     the sun needs, and nobody should have to know that sunrise is phase 0.
     Hours here are the SHARED unit — core/packages.js's ctx.time converts. */
  const TIME_NAMES = {
    dawn: 6, sunrise: 6, morning: 9, midday: 12, noon: 12, afternoon: 15,
    dusk: 18, sunset: 18, evening: 20, night: 22, midnight: 0,
  };
  /* Weather presets are plain CBZ.weatherDrive specs (systems/weather.js owns
     every field). A name buys the whole look — rain AND wind AND fog AND the
     lightning that makes it read as one storm instead of three sliders. */
  const WEATHER_NAMES = {
    rain:     { rain: 0.55, wind: 6, fog: 0.18 },
    downpour: { rain: 1.0, wind: 11, fog: 0.34 },
    storm:    { rain: 0.9, wind: 16, fog: 0.3, lightning: 0.7 },
    drizzle:  { rain: 0.22, wind: 3, fog: 0.12 },
    fog:      { fog: 0.8, wind: 2 },
    snow:     { snow: 0.6, wind: 5, fog: 0.25 },
    blizzard: { snow: 1.0, wind: 18, fog: 0.6, cover: 1 },
    wind:     { wind: 14 },
  };

  /* ---------------- ctx factory ------------------------------------------ */
  // degrade-safe stand-in for ctx.mission() when core/mission.js is not in the
  // build: same shape, every method a no-op, so a package never branches.
  const NULL_MISSION = (CBZ.mission && CBZ.mission.NULL) || {
    id: null, def: {}, data: {}, state: "off", inert: true,
    stage() { return null; }, stageId() { return null; },
    advance() { return this; }, retarget() { return this; }, brief() { return this; },
    progress() { return this; }, note() { return this; }, complete() { return this; },
    fail() { return this; }, cancel() { return this; }, alive() { return false; },
    elapsed() { return 0; }, target() { return null; }, distance() { return Infinity; },
  };
  const animators = [];   // {fn} global across packages; driven from one updater
  let animT = 0;
  function makeCtx(def, venue) {
    let lights = 0;
    const stateKey = (CBZ.FRONTIER ? "frontierPkg:" : "cbzPkg:") + def.id;
    let bag = null;
    const ctx = {
      THREE, mat, pmat, emat, box, cyl, canvasTex, canvasTexLive, rig,
      venue,
      solid(x1, z1, x2, z2, y0, y1) {
        const o = venue.origin;
        const c = { minX: o.x + Math.min(x1, x2), maxX: o.x + Math.max(x1, x2), minZ: o.z + Math.min(z1, z2), maxZ: o.z + Math.max(z1, z2), ref: venue.group };
        if (y0 != null) { c.y0 = y0; c.y1 = y1; }
        (CBZ.colliders = CBZ.colliders || []).push(c);
        venue._dirtyColliders = true;
        return c;
      },
      light(x, y, z, color, intensity, dist) {
        if (lights >= 8) return null; // light budget per venue — the forward renderer is not infinite
        lights++;
        const L = new THREE.PointLight(color, intensity, dist, 1.6);
        L.position.set(x, y, z); venue.group.add(L); return L;
      },
      idle(R, phase) {
        ctx.anim(function (dt, t) {
          R.torso.position.y = 1.05 + Math.sin(t * 2.1 + (phase || 0)) * 0.012;
          R.head.position.y = 1.55 + Math.sin(t * 2.1 + (phase || 0)) * 0.012;
        });
      },
      // requisition a REAL city ped (brain + outfit + gunpoint + death funnel).
      // spec: { role, outfit, at:[x,z](venue-LOCAL), face, post:"pinned"|"ambient",
      //         pose, seatRef:{cushion,floorBelow}, dialogue:[...], name }.
      // seatRef is required for the anatomical seated solve: it must describe
      // the furniture actually drawn by the package. Returns a handle:
      //   { ped, pose(verb), say(line[,secs]), at(x,z[,face]), remove() }
      //   H: the asker's note of this one, for whoever asks on a beat: null till he
      //   is made, a piece at a time (city/peds.js cityPedSoon)
      npc(spec, H) {
        spec = spec || {};
        const o = venue.origin;
        const atv = spec.at || [0, 0];
        const wx = o.x + (atv[0] || 0), wz = o.z + (atv[1] || 0);
        const face = spec.face || 0;
        const role = spec.role || "patron";
        const pinned = spec.post !== "ambient";      // default: pinned staff
        // DETERMINISM (#12): every roll keys off a stream seeded by role + POST
        // POSITION (never Math.random) so build() is byte-identical per client.
        // ctx.stream already namespaces "pkg:<id>:".
        const rstream = ctx.stream("npc:" + role + ":" + Math.round(wx) + ":" + Math.round(wz));

        // ---- ENGINE PED PATH: the real thing (the point of the shared engine) ----
        // root: packages mount at order 88, DURING buildCity — CBZ.city.arena.root
        // isn't published yet. The venue group's parent IS that build root (set at
        // claim time), so build-time npc() calls parent there and never fall back.
        const pedRoot = (venue.group && venue.group.parent) || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
        if (CBZ.cityMakePed && pedRoot) {
          // outfit directive: a STRING that names an exact catalog fit ("valet",
          // "waiter", "hoodie", "security"…) is PAINTED on after makePed via the
          // shared wardrobe (cityRecolorRig honors its painter/composite); any
          // other string is left as a job hint (npcOptsFor). number/object handled
          // in npcOptsFor. Deterministic — a named fit is a fixed color set.
          let fitRec = null, specForOpts = spec;
          if (typeof spec.outfit === "string" && CBZ.cityOutfitCatalog) {
            const cat = CBZ.cityOutfitCatalog();
            if (cat && cat[spec.outfit] && cat[spec.outfit].colors) {
              fitRec = cat[spec.outfit];
              specForOpts = Object.assign({}, spec, { outfit: null });   // paint below, don't job-hint it
            }
          }
          const po = npcOptsFor(role, specForOpts, pinned), soon = H && CBZ.cityPedSoon;
          const ped = soon ? CBZ.cityPedSoon(H, H.rs || (H.rs = rstream), (roll, stage) => CBZ.cityMakePed(wx, wz, roll, Object.assign({}, po, stage))) : CBZ.cityMakePed(wx, wz, rstream, po);
          if (!ped && soon && H.J) return null;
          // (nobody made: a guest in somebody's room, where the host's own man stands at this post)
          if (!ped) return { ped: null, pose() { return this; }, say() { return this; }, at() { return this; }, remove() {} };
          ped.group.rotation.y = face;
          pedRoot.add(ped.group);
          (CBZ.cityPeds || (CBZ.cityPeds = [])).push(ped);
          if (fitRec && CBZ.cityRecolorRig) { try { CBZ.cityRecolorRig(ped.char, fitRec.colors, fitRec); ped._castFit = fitRec.id; } catch (e) {} }
          // PIN posted staff to their station: peds.js's brain respects
          // ped.staffPost (rooted, no crowd churn, but still gunpoint-aware).
          // Ambient NPCs keep the normal ped brain (they wander like a resident).
          if (pinned) { ped.staffPost = { x: wx, z: wz, face: face }; ped.state = "idle"; ped.speed = 0; }
          // initial pose through the ENGINE pose layer (character.js + poses.js)
          npcSetPose(ped, spec.pose || (pinned ? "stand" : null), spec.seatRef);
          // [E] Talk — cycle the dialogue via the interaction registry (#14). It
          // rides the ped's own _iopts, so it dies with the ped, zero per-frame cost.
          // GRAMMAR LAW (owner): the label is a bare verb — the ped's NAME is
          // already the card title, so "Talk to <name>" said it twice.
          if (spec.dialogue && spec.dialogue.length && CBZ.interactions && CBZ.interactions.registerFor) {
            let di = 0;
            CBZ.interactions.registerFor(ped, {
              id: def.id + ":npc-talk:" + Math.round(wx) + ":" + Math.round(wz),
              slot: "e", prio: 20,
              label: spec.talkLabel || "Talk",
              canShow(t) { return t && !t.dead && !t.surrender; },
              onSelect(t) {
                const line = spec.dialogue[di % spec.dialogue.length]; di++;
                if (CBZ.citySay) CBZ.citySay(t, "“" + line + "”", spec.sayColor || "#dfe7ff", 2.8);
              },
            });
          }
          return {
            ped: ped,
            pose(verb) { npcSetPose(ped, verb, spec.seatRef); return this; },
            say(line, secs) { if (ped && !ped.dead && CBZ.citySay && line) CBZ.citySay(ped, "“" + line + "”", spec.sayColor || "#dfe7ff", secs || 2.6); return this; },
            at(x, z, f) {
              if (ped && ped.group) {
                const nx = o.x + x, nz = o.z + z;
                ped.pos.set(nx, 0, nz); ped.group.position.set(nx, 0, nz);
                if (f != null) ped.group.rotation.y = f;
                if (ped.staffPost) { ped.staffPost.x = nx; ped.staffPost.z = nz; if (f != null) ped.staffPost.face = f; }
              }
              return this;
            },
            remove() { npcDispose(ped); },
          };
        }

        // ---- FALLBACK: ped system absent (bare dev harness) → a ctx.rig dummy
        //      with the SAME handle shape so callers never branch. No brain,
        //      gunpoint, dialogue or death funnel — only crash-avoidance. ----
        const Rg = rig((spec.outfit && typeof spec.outfit === "object") ? spec.outfit : {});
        Rg.at(atv[0] || 0, atv[1] || 0, face);
        venue.group.add(Rg.g);
        const applyRigPose = (verb) => {
          if (verb === "sit" && Rg.sit) Rg.sit();
          else if (verb === "foldarms" && Rg.fold) Rg.fold();
          else if ((verb === "deal" || verb === "croupier" || verb === "dealer") && Rg.deal) Rg.deal();
          else if (Rg.stand) Rg.stand();
        };
        applyRigPose(spec.pose);
        return {
          ped: null, rig: Rg,
          pose(verb) { applyRigPose(verb); return this; },
          // over the dummy's own head, like a real ped's line (never the feed)
          say(line, secs) {
            if (line && CBZ.speech && Rg.g && typeof THREE !== "undefined") {
              const p = new THREE.Vector3(); Rg.g.getWorldPosition(p);
              CBZ.speech.say(p, line, { secs: secs, headY: 1.85 });
            }
            return this;
          },
          at(x, z, f) { Rg.at(x, z, f); return this; },
          remove() { if (Rg.g && Rg.g.parent) Rg.g.parent.remove(Rg.g); },
        };
      },
      zone(z) {
        if (!CBZ.interactions || !CBZ.interactions.registerZone) return null;
        const o = venue.origin;
        const wx = o.x + z.pos[0], wz = o.z + z.pos[1], r = z.r || 1.6;
        // one stable target per zone (the card's hysteresis compares identity);
        // z.at = [x, z] puts the card on the thing itself (a table, a machine)
        // when the place you stand to use it is somewhere else
        const ax = z.at ? o.x + z.at[0] : wx, az = z.at ? o.z + z.at[1] : wz;
        const tok = { x: ax, z: az, pos: { x: ax, y: z.y != null ? z.y : 1.1, z: az }, pkg: def.id, zid: z.id, name: z.name || null, note: z.note || null };
        /* A ZONE WITH VERBS IS A THING YOU DO SEVERAL THINGS AT (a card table,
           a cashier's window): z.verbs = [{ id, label, slot?, hold?, wheel?,
           bad?, prio?, canShow(ctx), onSelect(ctx) }]. Each is an ordinary
           option on the card: E / I J K L / the wheel / a tap. This is what a
           package uses INSTEAD of ctx.hud.panel. z.name / z.note (strings or
           functions) head the card. */
        const options = Array.isArray(z.verbs) ? z.verbs.map(function (v, i) {
          return {
            id: def.id + ":" + z.id + ":" + (v.id || i), slot: v.slot, hold: !!v.hold, wheel: !!v.wheel, bad: !!v.bad, thumb: v.thumb,
            prio: v.prio != null ? v.prio : 30 - i, forceYes: true,
            label: v.label,
            canShow: v.canShow ? function () { return !!v.canShow(ctx); } : null,
            cuffOk: !!z.cuffOk,
            say: v.say, next: v.next ? function () { return v.next(ctx); } : undefined,        // (what follows from the word: interactions.js)
            onSelect() { if (v.onSelect) v.onSelect(ctx); },
          };
        }) : [{
          id: def.id + ":" + z.id + ":use", slot: "e", prio: 30,
          label: z.label,
          canShow: z.canShow || null,
          cuffOk: !!z.cuffOk,           // usable with your hands cuffed (a booking desk)
          onSelect() { z.onUse(ctx); },
        }];
        return CBZ.interactions.registerZone({
          id: def.id + ":" + z.id, kind: "gamepkg", thumb: z.thumb != null ? z.thumb : true,
          find(px, pz) {
            const dx = px - wx, dz = pz - wz;
            return (dx * dx + dz * dz <= r * r) ? tok : null;
          },
          options: options,
        });
      },
      // ctx.mission(spec) — hand the player a TRACKED, PAID objective.
      // One call buys the whole loop a package would otherwise hand-roll:
      // completion detection (reach/kill/steal/deliver/destroy/survive),
      // the g.cityJob HUD distance line, the map waypoint, the world beacon,
      // the phone mission card and the wallet payout (core/mission.js).
      // Coordinates are venue-LOCAL like every other ctx call. The handle is
      // NEVER null — with the mission block absent it is inert, so package
      // code never branches: ctx.mission({...}).complete() is always legal.
      mission(spec) {
        spec = spec || {};
        const o = venue.origin;
        const toWorld = (at) => (Array.isArray(at) ? { x: o.x + (at[0] || 0), z: o.z + (at[1] || 0) } : at);
        const world = Object.assign({}, spec);
        world.id = def.id + ":" + (spec.id || "job");
        world.giver = spec.giver || def.title || def.id;
        if (spec.at !== undefined) world.at = toWorld(spec.at);
        if (Array.isArray(spec.stages)) {
          world.stages = spec.stages.map((s) => (s && Array.isArray(s.at) ? Object.assign({}, s, { at: toWorld(s.at) }) : s));
        }
        if (CBZ.mission && CBZ.mission.start) return CBZ.mission.start(world);
        return NULL_MISSION;
      },
      wallet: {
        cash() { return (CBZ.game && CBZ.game.cash) || 0; },
        canAfford(n) { return !!(CBZ.city && CBZ.city.canAfford && CBZ.city.canAfford(n)); },
        spend(n, why) {
          const ok = !!(CBZ.city && CBZ.city.spend && CBZ.city.spend(n));
          if (ok && why) ctx.hud.feed(why + " (−$" + n.toLocaleString() + ")");
          return ok;
        },
        give(n, why) {
          if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n);
          if (why) ctx.hud.feed(why + " (+$" + n.toLocaleString() + ")", "#ffd166");
        },
      },
      hud: {
        feed(msg, color) { if (CBZ.cityFeed) CBZ.cityFeed(msg, color || "#e8dcc0"); },
        toast(msg) { if (CBZ.city && CBZ.city.note) CBZ.city.note(msg, 2.4); else ctx.hud.feed(msg, "#ffd166"); },
        closePanel,
      },
      /* -------- THE WORLD VERBS: time · water · weather --------------------
         The cast, the props, the money and the missions were already one-liners.
         The WORLD was not — so every package that wanted the sea or the clock
         re-derived the same degrade chain by hand: ocean.js wrote its own
         surfaceY/depthAt pair, government.js its own worldDay fallback, jail.js
         its own guarded dayPhase roll. Three files, three spellings, one engine
         underneath. These verbs ARE that engine, spelled once.

         THE COORDINATE LAW (the one thing to remember): everything you BUILD is
         venue-LOCAL — solid/light/npc/zone/mission. Everything you ASK ABOUT THE
         WORLD is WORLD-space — water/time/weather. A harbour does not move when
         the venue moves, so pretending the sea is venue-local would be a lie the
         author has to undo on every call (ocean.js undid it by hand, twice).
         Cross the boundary with ctx.toWorld / ctx.toLocal.

         NOTHING HERE DRAWS WATER. city/waterfield.js owns the only surface in
         the game and audits for rivals (`privateWaterPlanes` is a live scan) —
         so ctx.water SAMPLES and FLOODS, and a package that wants a pond raises
         the real field instead of parking a blue plane on the world. */
      toWorld(x, z) { const o = venue.origin; return { x: o.x + (x || 0), z: o.z + (z || 0) }; },
      toLocal(x, z) { const o = venue.origin; return { x: (x || 0) - o.x, z: (z || 0) - o.z }; },

      /* THE ONE CLOCK. core/daynight.js owns it (dayPhase 0..1, sunrise at 0;
         dayCount the calendar). city/peds.js's cityHour is a VIEW of it —
         hour = phase*24 + 6 — so moving the phase moves the sky, the peds and
         every schedule at once. */
      time: {
        phase(v) {
          if (v != null && !CBZ.CONFIG.PKG_WORLD_DRIVE) return CBZ.dayPhase ? CBZ.dayPhase() : 0.18;
          return CBZ.dayPhase ? CBZ.dayPhase(v) : 0.18;
        },
        hour() { return CBZ.cityHour ? CBZ.cityHour() : (CBZ.dayPhase ? (CBZ.dayPhase() * 24 + 6) % 24 : 12); },
        // THE gameplay calendar day: polity.js's worldDay, which counts PACE
        // days (150 real s); paceDay is the same clock before polity loads.
        day() { return CBZ.worldDay ? CBZ.worldDay() : (CBZ.paceDay ? CBZ.paceDay() : 0); },
        isNight() {
          if (CBZ.nightAmount != null) return CBZ.nightAmount > 0.55;
          const h = ctx.time.hour(); return h < 6 || h >= 20;
        },
        // set("dusk") | set(18) — a name or a bare hour. Moves sky AND peds.
        set(when) {
          if (!CBZ.CONFIG.PKG_WORLD_DRIVE) return false;
          const h = typeof when === "number" ? when : TIME_NAMES[String(when).toLowerCase()];
          if (!isFinite(h)) return false;
          if (CBZ.dayPhase) CBZ.dayPhase((((h - 6) / 24) % 1 + 1) % 1);
          return true;
        },
        // roll the clock FORWARD in days (0.5 = half a day). Serving a sentence,
        // sleeping off a night, waiting out a cooldown — all the same verb.
        advance(days) {
          if (!CBZ.CONFIG.PKG_WORLD_DRIVE || !isFinite(days) || days <= 0) return false;
          // THE one skip (core/daynight.js): sun, sky calendar and pace clock together
          if (CBZ.advanceClock) CBZ.advanceClock(days);
          return true;
        },
      },

      /* WORLD-SPACE, every one of them (see the coordinate law above). */
      water: {
        at(x, z) { return CBZ.cityWaterAt ? !!CBZ.cityWaterAt(x, z) : false; },
        depth(x, z) { return CBZ.cityWaterDepthAt ? CBZ.cityWaterDepthAt(x, z) : 0; },
        surfaceY(x, z, t) { return CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z, t) : (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48); },
        // THE ONE SEABED (waterfield.js's law: never CBZ.floorAt under water).
        bedY(x, z) { return CBZ.citySeaBedY ? CBZ.citySeaBedY(x, z) : ctx.water.surfaceY(x, z) - 30; },
        // nearest genuine water to a world point, or null. Snapping a prop to
        // this is how a package stops landing boats on shoals.
        nearest(x, z, minR, maxR) {
          const wf = CBZ.waterField;
          return (wf && wf.nearestWater) ? wf.nearestWater(x, z, minR || 8, maxR || 260) : null;
        },
        navigable(x, z) {
          const wf = CBZ.waterField;
          return (wf && wf.isNavigableWater) ? !!wf.isNavigableWater(x, z) : ctx.water.at(x, z);
        },
        // RAISE THE REAL FIELD — metres of standing water, held for secs. The
        // swimmer, the drowning, the buoyancy and the gore medium all read
        // waterfield.js's mask, so they follow for free.
        flood(metres, secs) {
          if (!CBZ.CONFIG.PKG_WORLD_DRIVE || !CBZ.weatherDrive) return false;
          return !!CBZ.weatherDrive({ pool: Math.max(0, +metres || 0) }, secs > 0 ? +secs : 30);
        },
      },

      /* ctx.weather("storm", 90) — a named sky, held for seconds, then RELEASED
         (weather.js bleeds a lapsed drive back to ambient over ~3.5s, so a scene
         ending never snaps the sky). An object passes straight through for the
         fields no name covers. */
      weather(spec, secs) {
        if (!CBZ.CONFIG.PKG_WORLD_DRIVE || !CBZ.weatherDrive) return false;
        if (spec === "clear" || spec === false) { if (CBZ.weatherRelease) CBZ.weatherRelease(); return true; }
        const s = typeof spec === "string" ? WEATHER_NAMES[spec.toLowerCase()] : spec;
        if (!s) return false;
        return !!CBZ.weatherDrive(s, secs > 0 ? +secs : 30);
      },

      rand(a, b, salt) { return CBZ.hash01 ? CBZ.hash01(a, b, "pkg:" + def.id + ":" + (salt || "")) : 0.5; },
      stream(name) { return CBZ.seedStream ? CBZ.seedStream("pkg:" + def.id + ":" + name) : function () { return 0.5; }; },
      anim(fn) { animators.push(fn); },
      state(init) {
        if (bag) return bag;
        try { bag = JSON.parse(localStorage.getItem(stateKey) || "null"); } catch (_) { bag = null; }
        if (!bag) bag = (typeof init === "function" ? init() : (init || {}));
        return bag;
      },
      saveState() { try { if (bag) localStorage.setItem(stateKey, JSON.stringify(bag)); } catch (_) {} },
    };
    return ctx;
  }

  /* ---------------- mounting --------------------------------------------- */
  function mount(def, venue) {
    const ctx = makeCtx(def, venue);
    venue.group.userData.gamePkg = def.id;      // batch.js spares userData'd groups
    // Keep lot claim (_gamePkg) and api registered eagerly so interiors never
    // double-build and gameplay APIs are immediately available. On mobile with
    // streaming active, defer the 3D venue build() into CBZ.sliceAt() around
    // its claimed lot/site so distant venues only materialize when approached.
    if (def.api) api[def.id] = def.api;
    const entry = { def, ctx, venue, _built: false };
    const runBuild = function () {
      if (entry._built) return;
      entry._built = true;
      try { def.build(ctx, venue); } catch (err) { console.error("[gamepkg:" + def.id + "] build failed", err); return; }
      if (venue._dirtyColliders && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    };
    if (venue.kind !== "dev" && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt) {
      live.push(entry);
      const ox = venue.origin ? (venue.origin.x || 0) : 0, oz = venue.origin ? (venue.origin.z || 0) : 0;
      const hw = venue.lot ? Math.max(40, (venue.lot.w || 30) * 0.5 + 40) : 120;
      const hd = venue.lot ? Math.max(40, (venue.lot.d || 30) * 0.5 + 40) : 120;
      const rect = (venue.anchor && venue.anchor.bounds) || { minX: ox - hw, maxX: ox + hw, minZ: oz - hd, maxZ: oz + hd };
      /* A PLACE THAT IS LATE IS MADE LIKE ANY OTHER STREET. Its anchor was not there when
         the world was built (Fort Brandt's plan), so it is mounted in play; near enough
         to be kept it was built whole in that step. Now it waits for the streamer, which
         comes by it in its frames, and in its steps if it publishes them (def.steps, a
         generator over the same build). */
      const playing = !!(CBZ.game && CBZ.game.state === "playing");
      const gen = typeof def.steps === "function" ? function* () {
        if (entry._built) return;
        // (its group stands in the world already: it is shown when the place is whole, not a room at a time)
        const g = venue.group, was = g.visible; g.visible = false;
        try { yield* def.steps(ctx, venue); } catch (err) { console.error("[gamepkg:" + def.id + "] build failed", err); }
        g.visible = was;
        entry._built = true;
        if (venue._dirtyColliders && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      } : null;
      const job = CBZ.sliceAt(rect, runBuild, { name: "gamepkg " + def.id, gen: gen, defer: playing });
      if (job) job.noFree = true;
      return;
    }
    try { def.build(ctx, venue); } catch (err) { console.error("[gamepkg:" + def.id + "] build failed", err); return; }
    entry._built = true;
    if (venue._dirtyColliders && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    live.push(entry);
  }
  function claimAndMount(city) {
    if (!CBZ.CONFIG.GAME_PACKAGES) return;
    // arena resolution: the PASSED city wins (we're inside its build pass);
    // otherwise the canonical arena — _settlementArena is a per-settlement
    // build scratchpad and must not shadow the real world on late retries.
    const A = city || (CBZ.city && CBZ.city.arena) || CBZ._settlementArena || null;
    const root = (city && city.root) || (A && A.root) || CBZ.scene;
    if (!A || !root) return;
    // worlds REBUILD: drop live instances whose group lost its parent
    for (let i = live.length - 1; i >= 0; i--) if (!live[i].venue.group.parent) live.splice(i, 1);
    let lateMounts = 0;
    for (const def of defs) {
      if (CBZ.frontier && (CBZ.frontier.level<2 || !["police","government","military","casino"].includes(def.id)
          || (def.id==="military" && CBZ.frontier.level<5) || (def.id==="government" && CBZ.frontier.level<6))) continue;
      if (CBZ.CONFIG["PKG_" + def.id.toUpperCase()] === false) continue;
      if (live.some((L) => L.def === def)) continue;      // already mounted this build
      if (def.venue && def.venue.lotKind) {
        // claim the LARGEST built lot of the kind (the flagship);
        // dressers skip claimed lots (lot._gamePkg, fresh per build)
        let best = null;
        const scan = (arr) => { if (arr) for (const lot of arr) {
          if (!lot || lot.kind !== def.venue.lotKind || !lot.building || lot._gamePkg) continue;
          if (!best || ((lot.w || 0) * (lot.d || 0)) > ((best.w || 0) * (best.d || 0))) best = lot;
        } };
        scan(A.shopLots); scan(A.lots);
        if (!best) continue;
        best._gamePkg = def.id;
        // (moved in while somebody is in the house: a tenant with walls of its own, venue.walls, has its hall finished again with them)
        if (!city && def.venue.walls && CBZ.fitoutRebuild) { try { CBZ.fitoutRebuild(best.building, 0); } catch (e) { console.error("[gamepkg:" + def.id + "] hall", e); } }
        const group = new THREE.Group();
        group.position.set(best.cx, 0, best.cz);
        root.add(group);
        mount(def, { group, origin: { x: best.cx, z: best.cz }, lot: best, kind: "lot" });
        if (!city && ++lateMounts >= 1) break;
      } else if (def.venue && def.venue.site) {
        // late retries BACK OFF per site: a resolve() that keeps answering
        // null (ocean.js marches 32 bearings x 7 km) was re-run every 3rd
        // frame forever. Waits double 1 → 32 retry ticks (3 → 96 frames).
        if (!city) {
          if (def._siteWait > 0) { def._siteWait--; continue; }
          trySiteMount(def, root);
          if (def.venue.busy) break;                          // (still looking, a few milliseconds a look: no waits between)
          if (!live.some((L) => L.def === def)) def._siteWait = def._siteBack = Math.min(32, (def._siteBack || 0) * 2 || 1);
          else if (++lateMounts >= 1) break;
        } else trySiteMount(def, root);
      }
    }
  }

  /* site venues (open water, wilderness…): the package supplies
     venue.resolve(CBZ) -> { x, z, [waterY], [bounds] } | null. Tried at the
     order-88 pass and retried lazily from the update tick (some anchors — water
     level, map edges — only exist after the world finishes building). */
  function trySiteMount(def, root) {
    if (live.some((L) => L.def === def)) return;
    let anchor = null;
    try { anchor = def.venue.resolve ? def.venue.resolve(CBZ) : null; } catch (_) { anchor = null; }
    if (!anchor) return;
    const parent = root || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!parent) return;
    const group = new THREE.Group();
    group.position.set(anchor.x || 0, 0, anchor.z || 0);
    parent.add(group);
    mount(def, { group, origin: { x: anchor.x || 0, z: anchor.z || 0 }, lot: null, kind: "site", anchor });
  }

  /* dev harness: mount ONE package on a flat pad at the origin (games/dev.html) */
  function devMount(id) {
    const def = defs.find((d) => d.id === id);
    if (!def) return false;
    const group = new THREE.Group();
    group.position.set(0, 0, 0);
    CBZ.scene.add(group);
    def._mounted = true;
    mount(def, { group, origin: { x: 0, z: 0 }, lot: null, kind: "dev" });
    return true;
  }

  /* ---------------- loop + landmass wiring ------------------------------- */
  let hooked = false;
  function hook() {
    if (hooked) return; hooked = true;
    // Zone cards carry the VENUE TITLE at the top (name-once grammar law) —
    // without a describe(), every package zone card was headed "—" and the
    // whole story had to live in the option label (whence the old sentence
    // labels). One shared describe covers every package's zones.
    if (CBZ.interactions && CBZ.interactions.describe) {
      CBZ.interactions.describe("gamepkg", function (t) {
        const d = t && t.pkg ? defs.find((dd) => dd.id === t.pkg) : null;
        const val = function (x) { try { return typeof x === "function" ? x() : x; } catch (e) { return ""; } };
        return { label: (t && val(t.name)) || (d && (d.title || d.id)) || "—", note: (t && val(t.note)) || "" };
      });
    }
    // package venues claim lots at order 88 — BEFORE interior dressers (casino.js runs at 90)
    if (CBZ.addLandmass) CBZ.addLandmass(function (city) { claimAndMount(city); }, 88);
    if (CBZ.onUpdate && CBZ.PRIO) {
      // GAMEPLAY band: package sims tick with the rest of the activity layer
      let mountRetryT = 0, mountRetries = 0;
      CBZ.games._ticks = 0;
      CBZ.onUpdate(CBZ.PRIO.after(CBZ.PRIO.GAMEPLAY, 50), function (dt) {
        if (CBZ.game && CBZ.game.mode === "escape") return;
        const P = CBZ.player;
        const flying = !!(CBZ.aloft && CBZ.aloft(40));
        CBZ.games._ticks++;
        animT += dt;
        if (!flying || (CBZ.games._ticks & 3) === 0) {
          for (let i = animators.length - 1; i >= 0; i--) { try { if (animators[i](dt, animT) === false) animators.splice(i, 1); } catch (err) { animators.splice(i, 1); console.error("[gamepkg anim]", err); } }
        }
        if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
        const px = P && P.pos ? P.pos.x : 0, pz = P && P.pos ? P.pos.z : 0;
        for (let li = 0; li < live.length; li++) {
          const L = live[li];
          if (L._built === false || !L.def.update) continue;
          const orig = L.venue && L.venue.origin;
          if (orig && !L.def.alwaysTick) {
            const ddx = orig.x - px, ddz = orig.z - pz, d2 = ddx * ddx + ddz * ddz;
            if ((flying || d2 > 320 * 320) && ((CBZ.games._ticks + li) & 31) !== 0) continue;
            if (d2 > 160 * 160 && ((CBZ.games._ticks + li) & 7) !== 0) continue;
          }
          try { L.def.update(L.ctx, dt); } catch (err) { console.error("[gamepkg:" + L.def.id + "] update", err); }
        }
        // SELF-HEALING MOUNT with backoff: once initial retries finish, probe
        // every ~4 s (240 frames) and mount at most 1 venue per retry tick so
        // late venues never cause synchronous 140 ms walking/driving freezes.
        const retryGap = mountRetries < 2 ? 90 : 240;
        if (++mountRetryT >= retryGap) {
          if (flying || (P && P.driving)) { mountRetryT = retryGap - 20; return; }
          mountRetryT = 0;
          if (CBZ.CONFIG.GAME_PACKAGES && defs.some((d) => !live.some((L) => L.def === d))) {
            mountRetries++;
            try { claimAndMount(null); } catch (err) { console.error("[gamepkg mount-retry]", err); }
            // (one of them is in the middle of looking for its place: on with it in the next frames, not in four seconds)
            if (defs.some((d) => d.venue && d.venue.busy)) { mountRetryT = retryGap - 2; mountRetries--; }
          }
        }
      });
    }
  }

  /* a venue-less ctx: panels/money/state work, world-building is a no-op.
     Lets a package's UI run at ANY venue (e.g. every town casino's tables)
     even when its flagship 3D floor isn't the one the player is standing in. */
  function hubCtx(id) {
    const def = defs.find((d) => d.id === id) || { id };
    const ctx = makeCtx(def, { group: new THREE.Group(), origin: { x: 0, z: 0 }, kind: "hub" });
    ctx.solid = function () { return null; };
    ctx.zone = function () { return null; };
    ctx.light = function () { return null; };
    return ctx;
  }

  CBZ.games = {
    register(def) { defs.push(def); hook(); return def.id; },
    list() { return defs.map((d) => d.id); },
    live() { return live.map((L) => ({ id: L.def.id, kind: L.venue.kind })); },
    devMount,
    hubCtx,
    api,
    _claimAndMount: claimAndMount, // exposed for late/manual mounting from probes
    _defs: function () { return defs; }, // probe access: inspect venue.resolve etc.
  };
})();
