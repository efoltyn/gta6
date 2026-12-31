/* ============================================================
   city/scenedirector.js — THE SCENE DIRECTOR (SCENE-1)

   OWNER WANT / WHY
   ----------------
   A city should AMBUSH you with life: round a corner and a stick-up is going
   down, a shooter sends a crowd stampeding, a mugger has someone cornered in a
   dark alley. Left 4 Dead's AI Director does exactly this — a RELAX→BUILDUP cadence stages a coherent
   set-piece JUST out of view, then walks/runs it into frame, then DISBANDS it.
   Every scene here has a felt, in-world WHY (a robbery = a robber + a clerk +
   fleeing customers; a mugging = a predator + a lone mark; etc.).

   POOL DISCIPLINE (the load-bearing rule)
   ---------------------------------------
   We do NOT spawn fresh rigs for scenes. We DRAFT 1-4 existing FAR civilians
   from CBZ.cityPeds (the millionaires.js draftableCiv predicate), RE-CAST them
   into roles, and — exactly like millionaires.js releaseTycoon — RESTORE every
   drafted body to a plain civilian when the scene resolves or drifts far. So
   the headcount and draw-calls stay flat; no rig is ever leaked as a permanent
   robber/mugger.

   STAGING (owner hates pop-in)
   ----------------------------
   A scene only assembles when an OFFSCREEN staging point exists near the player
   (camD2 > ~55² — the L4D "Active Area Set excludes the view" rule): it pops
   just out of sight, then the actors path/run INTO frame. We never morph a body
   that's currently on-screen.

   COORDINATION (no double-fire)
   -----------------------------
   aigoals.js already runs the BIG directors: bank/cash-truck robberies and the
   mass-shooter RAMPAGE. We stay in our lane — small near-player set-pieces — and
   for the MASS SHOOTER variant we DELEGATE to CBZ.cityStartRampage (aigoals owns
   the spree brain + the active cap), so the two never collide. ONE scene live at
   a time; long cooldowns after one fires.

   FLAG: CBZ.CONFIG.CITY_SCENE_DIRECTOR (self-defaulted true). Flip it false and
   the whole director goes silent — the city falls back to ambient behaviour.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const C = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (C.CITY_SCENE_DIRECTOR == null) C.CITY_SCENE_DIRECTOR = true;
  const hyp = Math.hypot;

  // own deterministic rng stream (distinct seed from millionaires/aigoals)
  let _s = 911223;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  const ri = (a, b) => a + ((rng() * (b - a + 1)) | 0);
  const pick = (arr) => arr[(rng() * arr.length) | 0];

  function arena() { return CBZ.city && CBZ.city.arena; }
  function note(t, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s); }
  function feed(m, c) { if (CBZ.cityFeed) CBZ.cityFeed(m, c || "#ff9a5a"); }
  function camD2(x, z) {
    const c = CBZ.camera; if (!c || !c.position) return 1e9;
    const dx = x - c.position.x, dz = z - c.position.z;
    return dx * dx + dz * dz;
  }
  // OUT OF VIEW means out of view. "Offscreen" here was only "more than 55 m
  // from the camera", so a scene was staged (and a civilian re-cast) in plain
  // sight at 60-95 m: its people were born hidden there (city/peds.js holds a
  // body minted where you look) and the whole mugging played out invisible
  // until you looked away. The 55 m floor stays, and the spot must also be
  // off the padded screen or behind a wall, unless it is past the drawn band
  // where nothing of a body is drawn (config.js CBZ.npcMintSafe).
  function outOfView(x, z) {
    if (camD2(x, z) <= OFFSCREEN2) return false;
    return !CBZ.npcMintSafe || CBZ.npcMintSafe(x, z, 0);
  }
  function playerActor() { return CBZ.city && CBZ.city.playerActor; }

  // staging budgets. OFFSCREEN2 = pop just out of view (then walk/run in);
  // NEAR2 = the scene must be within this of the player to be worth staging
  // (a set-piece off in an empty quarter is invisible work). FAR2 = drifted too
  // far → disband. View band a touch tighter than millionaires' 80² so scenes
  // can creep closer before triggering (they walk the last few metres in).
  const OFFSCREEN2 = 55 * 55;
  const NEAR2 = 95 * 95;
  const FAR2 = 150 * 150;

  // is it night? (muggings are night-only). Reuse the world clock if any.
  function isNight() {
    if (CBZ.cityIsNight) { try { return !!CBZ.cityIsNight(); } catch (e) {} }
    const h = (g.cityHour != null) ? g.cityHour : (CBZ.cityClock && CBZ.cityClock.hour);
    if (h == null) return false;
    return h >= 20 || h < 6;
  }

  // ---- DRAFT predicate: a free, far, plain civilian we can recast. Mirrors
  //      millionaires.js draftableCiv (kept in lock-step so we never grab a body
  //      another director already owns).
  function draftableCiv(p) {
    if (CBZ.npcLife && !CBZ.npcLife.draftableCity(p)) return false;
    if (!p || p.dead || p.isPlayer || p.vendor || p.gang || p.kind !== "civilian") return false;
    if (p.controlled || p.companion || p.recruited || p.vagrant || p._crowd || p._parked || p.inCar || p.enterT > 0) return false;
    if (p.vip || p._vipGuard || p._vipStash || p._milli || p._milliGuard) return false;
    if ((p.npcWanted | 0) || p.bounty || p.rage || p.surrender || p.reportState || p.approach || p.ko > 0) return false;
    if (p.isFamily || p.protectGang || p._clubLine || p.hostage || p.kidnapped) return false;
    if (p.rampage || p._scene) return false;                 // not already in a spree / our scene
    return true;
  }
  // draft a body OFFSCREEN and (optionally) near a staging point. Returns the
  // ped or null. Incident staging is infrequent, so inspect the complete roster:
  // a short random window made valid nearby actors easy to miss in a large city
  // and caused otherwise-ready incidents to silently fail. Prefer the closest
  // eligible body so the cast clusters without teleporting or creating a proxy.
  function draftNear(sx, sz, maxR) {
    const peds = CBZ.cityPeds || [];
    const n = peds.length; if (!n) return null;
    let best = null, bestD = Infinity;
    const start = (rng() * n) | 0;
    for (let i = 0; i < n; i++) {
      const p = peds[(start + i) % n];
      if (!draftableCiv(p)) continue;
      if (!outOfView(p.pos.x, p.pos.z)) continue;   // never morph in view
      const d = hyp(p.pos.x - sx, p.pos.z - sz);
      if (maxR && d > maxR) continue;
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }
  // every drafted body back to a plain citizen (millionaires releaseTycoon): each role flag we set comes off
  function restore(p) {
    if (!p) return;
    p._scene = null; p._sceneRole = null;
    const old = p._sceneRestore || {};
    const had = function (k) { return Object.prototype.hasOwnProperty.call(old, k); };
    const managedProfile = !!(CBZ.npcLife && p._npcLifeRestore);
    if (managedProfile) CBZ.npcLife.releaseProfile(p);
    if (p.dead) return;
    p.rampage = had("rampage") ? old.rampage : false;
    p._rampArmed = had("_rampArmed") ? old._rampArmed : 0;
    p.rage = had("rage") ? old.rage : null;
    p.approach = had("approach") ? old.approach : null;
    p.vagrant = had("vagrant") ? old.vagrant : false;
    p._beg = had("_beg") ? old._beg : null;
    p._role = had("_role") ? old._role : p._role;
    if (!managedProfile) { p.armed = !!p._sceneArmed0; p.weapon = p._sceneWeapon0 || null; }
    p._sceneArmed0 = undefined; p._sceneWeapon0 = undefined; p._sceneWeaponSaved = undefined;
    p.npcWanted = had("npcWanted") ? old.npcWanted : 0;
    p.npcHeat = had("npcHeat") ? old.npcHeat : 0;
    if (!managedProfile) {
      p.kind = "civilian"; p.archetype = "resident";
      p.aggr = (p._sceneAggr0 != null) ? p._sceneAggr0 : 0.24;
      p.state = "walk";
    }
    p._sceneAggr0 = undefined;
    p.path = null; p.pause = 0.3 + rng();
    p.fear = had("fear") ? old.fear : 0;
    p.alarmed = had("alarmed") ? old.alarmed : 0;
    p.surrender = had("surrender") ? old.surrender : false;
    p._sceneRestore = null;
    p.target && p.target.set && p.target.set(p.pos.x, 0, p.pos.z);
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
  }
  function armBody(p, weapon, ammo) {
    if (!p) return;
    if (p._sceneArmed0 == null) p._sceneArmed0 = !!p.armed;
    if (!p._sceneWeaponSaved) { p._sceneWeapon0 = p.weapon || null; p._sceneWeaponSaved = true; }
    p.armed = true; p.weapon = weapon || "Pistol"; p.ammo = ammo || 24;
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
  }
  function tagScene(p, role, profile, overrides) {
    if (!p._sceneRestore) {
      p._sceneRestore = {};
      const keys = ["rampage", "_rampArmed", "rage", "approach", "vagrant", "_beg", "_role",
        "npcWanted", "npcHeat", "fear", "alarmed", "surrender"];
      for (let i = 0; i < keys.length; i++) p._sceneRestore[keys[i]] = p[keys[i]];
    }
    p._scene = SCENE; p._sceneRole = role;
    if (p._sceneAggr0 == null) p._sceneAggr0 = (p.aggr != null ? p.aggr : 0.24);
    if (p._sceneArmed0 == null) p._sceneArmed0 = !!p.armed;
    if (!p._sceneWeaponSaved) { p._sceneWeapon0 = p.weapon || null; p._sceneWeaponSaved = true; }
    if (profile && CBZ.npcLife) CBZ.npcLife.apply(p, profile, overrides, true);
  }

  // ============================================================
  //  ONE LIVE SCENE — the director's state. Only one set-piece runs at a time.
  // ============================================================
  const SCENE = {
    kind: null,        // 'shooter' | 'mugging' | 'hitman' | null
    actors: [],        // drafted bodies (restored on disband)
    anchor: null,      // {x,z} staging/target point
    t: 0,              // seconds the scene has been live
    ttl: 0,            // hard cap so a stuck scene always disbands
    beatCD: 0,         // sub-beat timer (gunshot ticks, etc.)
  };
  let _cooldown = 8;   // seconds until the FIRST scene may fire (after load)
  // ---- L4D ADAPTIVE PACING (PROCGEN.md #5): a decaying TENSION accumulator
  // gates staging on top of the cooldown. Combat, heat, and a just-fired
  // scene push tension up; calm decays it. Scenes only stage once the street
  // has genuinely settled — quiet stretches BUILD toward a set-piece instead
  // of a timer firing into the middle of a gunfight's afterglow.
  let _tension = 0, hitNight = -1;      // (the night there was one)
  function tickTension(dt) {
    const P = playerActor();
    let target = 0;
    if (P && P._fighting > 0) target = Math.max(target, 1);
    target = Math.max(target, Math.min(1, (g.wanted | 0) / 3));
    if (liveScene()) target = Math.max(target, 0.8);
    // fast rise toward danger, slow decay toward calm (~20s to settle)
    if (target > _tension) _tension += (target - _tension) * Math.min(1, dt * 2.5);
    else _tension = Math.max(0, _tension - dt * 0.05);
  }

  function liveScene() { return SCENE.kind != null; }

  // ---- CAMPAIGN COMPOSITION (campaign.js) ----------------------------------
  // The hitman campaign allows ambient set-pieces only during its ENDLESS
  // free-time (scripted beats own their own cadence). It also publishes the
  // active contract point; we never stage a robbery/mugging on top of the
  // player's live assignment — the two directors would fight over the street.
  function campaignBlocked() {
    return !!(CBZ.cityCampaignScenesBlocked && CBZ.cityCampaignScenesBlocked());
  }
  function nearCampaignContract(x, z) {
    if (!CBZ.cityCampaignContractPoint) return false;
    let p = null;
    try { p = CBZ.cityCampaignContractPoint(); } catch (e) { p = null; }
    if (!p) return false;
    return hyp(x - p.x, z - p.z) < 45;
  }

  function disband() {
    for (let i = 0; i < SCENE.actors.length; i++) restore(SCENE.actors[i]);
    SCENE.actors.length = 0;
    SCENE.kind = null; SCENE.anchor = null; SCENE.t = 0; SCENE.ttl = 0; SCENE.beatCD = 0;
    // the street is quiet for a good while after: it was thirty-five to seventy seconds, sixteen scenes in a night within a
    // stone's throw of you, and nobody believes the sixteenth
    _cooldown = 260 + rng() * 240;
  }

  // a posted gunshot drives the existing crowd-flee bus (cityevents.js) — this
  // is the plumbing that makes nearby clerks + customers actually scatter.
  function gunshotAt(x, z, r, intensity) {
    if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "gunshot", pos: { x: x, z: z }, radius: r || 30, intensity: intensity != null ? intensity : 1 });
    if (CBZ.cityPanic) CBZ.cityPanic(x, z, intensity != null ? intensity * 1.4 : 1.6, SCENE.actors[0] || null);
  }

  // find a believable OFFSCREEN staging point near the player. Prefer a sidewalk
  // point in the offscreen ring; returns null if none found (skip this tick).
  function stagePoint() {
    const A = arena(); const P = playerActor();
    if (!A || !P) return null;
    for (let t = 0; t < 14; t++) {
      const p = A.weightedSidewalkPoint ? A.weightedSidewalkPoint(rng) : (A.randomSidewalkPoint ? A.randomSidewalkPoint() : null);
      if (!p) break;
      if (nearCampaignContract(p.x, p.z)) continue;   // never stage on the live contract
      const d2 = hyp(p.x - P.pos.x, p.z - P.pos.z); const dd = d2 * d2;
      if (dd <= NEAR2 && outOfView(p.x, p.z)) return { x: p.x, z: p.z };
    }
    return null;
  }
  // ============================================================
  //  SCENE ASSEMBLERS — each drafts its cast, casts roles, kicks the WHY off.
  //  Return true on a successful stage (the director commits to it).
  // ============================================================

  // (a) STORE ROBBERY: city/chase.js runs it, and city/racket.js says when and where (strayThief: one clock, a robbery every
  //     few minutes where you are, sooner once you have shops to lose). It had a second clock here, every minute and a half
  //     by day and always at the farthest shop there was. This one is for whoever wants one now (tools).
  function stageRobbery() { return !!(CBZ.cityStrayThief && CBZ.cityStrayThief()) && "own"; }

  // (b) MASS SHOOTER — DELEGATE the spree to aigoals (it owns the brain + cap),
  //     then SUSTAIN the gunshot beats so the crowd-flee bus keeps the street
  //     stampeding. We only "own" the staging + the sustained panic ticks.
  function stageShooter() {
    const sp = stagePoint(); if (!sp) return false;
    const shooter = draftNear(sp.x, sp.z, 70);
    if (!shooter) return false;             // no fresh fallback: a rampage needs a real body
    tagScene(shooter, "shooter", "terrorAttacker");
    // hand it to aigoals — it sets rampage, self-wanted, the spree pathing.
    if (CBZ.cityStartRampage) {
      const ok = CBZ.cityStartRampage(shooter);
      if (!ok) { restore(shooter); return false; }
    } else {
      // aigoals absent → drive a minimal rampage ourselves so the scene still reads
      armBody(shooter, "AK-47", 90);
      shooter.rampage = true; shooter.rage = playerActor() || null;
      shooter.kind = "civilian"; shooter.aggr = 0.95;
      if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(shooter, 90, "active-shooter");
      if ((shooter.npcWanted | 0) < 3) shooter.npcWanted = 3;
    }
    SCENE.kind = "shooter"; SCENE.actors = [shooter];
    SCENE.anchor = { x: sp.x, z: sp.z };
    SCENE.t = 0; SCENE.ttl = 28; SCENE.beatCD = 0.4;
    feed("Police are responding to gunfire. Stay away from the area.", "#ff7a5a");
    return true;
  }

  // (c) MUGGING — night only. A predator corners a lone commuter on a dark side
  //     street (no crowd). We draft two: aggressor + mark. The aggressor uses the
  //     ped brain's approach/threaten path; the mark cowers, then flees.
  function stageMugging() {
    if (!isNight()) return false;
    const sp = stagePoint(); if (!sp) return false;
    // a lone mark first (closest free body to the staging point)
    const mark = draftNear(sp.x, sp.z, 55); if (!mark) return false;
    const mx = mark.pos.x, mz = mark.pos.z;
    if (!outOfView(mx, mz)) return false;
    const mugger = draftNear(mx, mz, 40);
    if (!mugger || mugger === mark) return false;
    tagScene(mark, "mark"); tagScene(mugger, "mugger", "hostileAttacker", { weapon: "Knife", ammo: 0 });
    // the mugger advances on the mark with a knife-out menace (uses ped approach)
    armBody(mugger, "Knife", 0);
    mugger.aggr = 0.85; mugger.kind = "civilian"; mugger.archetype = "thug";
    mugger.rage = mark; mugger.state = "fight";
    if (mugger.target && mugger.target.set) mugger.target.set(mx, 0, mz);
    mugger.approach = "rob";
    // the mark freezes (hands-up), then breaks for it once the beat plays
    // ONE SURRENDER. This was the last hand-typed copy of the three-field
    // stanza; citySurrender (loyalty.js) is the shared one, and it deliberately
    // does NOT disarm or take a prisoner unless asked — a mugging victim is
    // shaken down, not captured. The literal stays as the degrade path.
    mark.fear = 3;
    if (CBZ.citySurrender) CBZ.citySurrender(mark, { hold: 999, fear: 3, panic: false });
    else { mark.surrender = true; mark.state = "idle"; }
    if (mark.target && mark.target.set) mark.target.set(mx, 0, mz);
    SCENE.kind = "mugging"; SCENE.actors = [mugger, mark];
    SCENE.anchor = { x: mx, z: mz };
    SCENE.t = 0; SCENE.ttl = 24; SCENE.beatCD = 0;
    if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(mugger, 45, "mugging");
    return true;
  }

  // (d) THE HOMELESS MAN is city/nightstreet.js's, who gets up in an alley and walks over to you. There was a second one here,
  //     put down twelve metres behind your back three times a night to jump at you.

  // (e) CONTRACT HIT — a rare, contained hit between two ordinary residents.
  // It uses the same reusable profile/cast pipeline as every other incident;
  // no dedicated hitman body exists and only one scene can ever run at once.
  function stageHitman() {
    const sp = stagePoint(); if (!sp) return false;
    const mark = draftNear(sp.x, sp.z, 55); if (!mark) return false;
    tagScene(mark, "contract-mark");       // reserve it before drafting the killer
    const killer = draftNear(mark.pos.x, mark.pos.z, 45);
    if (!killer || killer === mark) { restore(mark); return false; }
    tagScene(killer, "hitman", "hitman");
    killer.rage = mark; killer.state = "fight"; killer.path = null;
    killer.fear = 0; killer.alarmed = 0; killer.surrender = false;
    if (killer.target && killer.target.set) killer.target.set(mark.pos.x, 0, mark.pos.z);
    mark.state = "walk"; mark.pause = 0;
    SCENE.kind = "hitman"; SCENE.actors = [killer, mark];
    SCENE.anchor = { x: mark.pos.x, z: mark.pos.z };
    SCENE.t = 0; SCENE.ttl = 22; SCENE.beatCD = 0;
    if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(killer, 65, "contract-hit");
    if ((killer.npcWanted | 0) < 2) killer.npcWanted = 2;
    return true;
  }

  // weighted scene draw: the night has muggers and, seldom, a man who is paid to. (By day the shops are robbed: city/racket.js.)
  function tryStage() {
    const night = isNight();
    // Build a small weighted menu, then attempt in order.
    const menu = [];
    if (CBZ.cityRampageDue && CBZ.cityRampageDue()) menu.push("shooter");   // (as rare as aigoals.js has it)
    // (a man killed for money is a thing of one night in four, not of three times a night)
    if (night) { const n = CBZ.dayCount ? CBZ.dayCount() | 0 : 0; menu.push("mugging"); if (hitNight !== n && (CBZ.hash01 ? CBZ.hash01(n, 3.7, 0x417) : 1) < 0.25) menu.push("hitman"); }
    if (!menu.length) return false;
    // try up to 3 distinct picks so one failed stage (no shop/no body) still
    // gives another scene a shot this tick.
    let tried = {};
    for (let k = 0; k < 4; k++) {
      const kind = pick(menu);
      if (tried[kind]) continue; tried[kind] = 1;
      let ok = false;
      if (kind === "robbery") ok = stageRobbery();
      else if (kind === "shooter") ok = stageShooter();
      else if (kind === "mugging") ok = stageMugging();
      else if (kind === "hitman") { ok = stageHitman(); if (ok) hitNight = CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }
      if (ok) return ok;
    }
    return false;
  }

  // ============================================================
  //  RUNNING the live scene — sustain beats, detect resolve/drift, disband.
  // ============================================================
  function runScene(dt) {
    SCENE.t += dt; SCENE.ttl -= dt;
    const a0 = SCENE.actors[0];
    // hard timeout, or the lead actor died / got culled / left the roster →
    // disband (and restore the survivors).
    if (SCENE.ttl <= 0 || !a0 || a0.dead || (CBZ.cityPeds && CBZ.cityPeds.indexOf(a0) < 0)) { disband(); return; }
    // drifted far from the player AND offscreen → the moment's over, let it go.
    const an = SCENE.anchor;
    if (an) {
      const P = playerActor();
      if (P && hyp(an.x - P.pos.x, an.z - P.pos.z) > Math.sqrt(FAR2) && outOfView(an.x, an.z)) { disband(); return; }
    }

    if (SCENE.kind === "shooter") {
      // SUSTAIN the panic: aigoals' rampage brain does the shooting; we keep the
      // crowd-flee bus fed with periodic gunshot events around the shooter so the
      // whole street keeps scattering (the brain's own shots only scare a radius).
      SCENE.beatCD -= dt;
      if (SCENE.beatCD <= 0) {
        SCENE.beatCD = 0.6 + rng() * 0.7;
        if (camD2(a0.pos.x, a0.pos.z) < 160 * 160) gunshotAt(a0.pos.x, a0.pos.z, 34, 1.0);
      }
      // aigoals owns the spree's life; if the brain cleared the flag (down/arrested)
      // the lead-actor check above disbands us next tick. Also cap our involvement
      // by ttl so we don't babysit a cross-town spree forever.
      return;
    }

    if (SCENE.kind === "mugging") {
      const mugger = SCENE.actors[0], mark = SCENE.actors[1];
      if (!mark || mark.dead) { disband(); return; }
      // the menace plays for a beat, then the mark breaks and runs (and the mugger
      // either chases briefly or we wrap it). A short, contained scare.
      if (!SCENE._broke && SCENE.t > 2.5) {
        SCENE._broke = true;
        mark.surrender = false; mark.fear = 4; mark.state = "flee";
        if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(mark, mugger.pos.x, mugger.pos.z);
        if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "scream", pos: { x: mark.pos.x, z: mark.pos.z }, radius: 18, intensity: 0.6 });
      }
      if (SCENE.t > 9) disband();
      return;
    }

    if (SCENE.kind === "hitman") {
      const killer = SCENE.actors[0], mark = SCENE.actors[1];
      if (!mark || mark.dead || (CBZ.cityPeds && CBZ.cityPeds.indexOf(mark) < 0)) { disband(); return; }
      const d = hyp(killer.pos.x - mark.pos.x, killer.pos.z - mark.pos.z);
      killer.rage = mark; killer.state = "fight";
      if (killer.target && killer.target.set) killer.target.set(mark.pos.x, 0, mark.pos.z);
      if (!SCENE._popped && d < 15) {
        SCENE._popped = true;
        gunshotAt(killer.pos.x, killer.pos.z, 28, 0.9);
        mark.fear = Math.max(mark.fear || 0, 4); mark.state = "flee";
        if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(mark, killer.pos.x, killer.pos.z);
      }
      if (SCENE.t > 16 && outOfView(killer.pos.x, killer.pos.z)) disband();
      return;
    }
  }

  // ============================================================
  //  THE TICK — CBZ.citySceneTick + the registered onUpdate(36.2).
  //  RELAX→BUILDUP: a cooldown gates the next scene; we only fire when the
  //  player is in city mode, not draining, not already wanted/in-combat, and an
  //  offscreen stage exists. One scene at a time.
  // ============================================================
  function gatesOpen() {
    if (g.mode !== "city") return false;
    if (CBZ.CONFIG.CITY_SCENE_DIRECTOR === false) return false;
    if (campaignBlocked()) return false;                // scripted campaign beat owns the street
    if (CBZ.citySpawnDraining) return false;            // wait until the roster's whole
    const P = playerActor(); if (!P || P.dead) return false;
    if ((g.wanted | 0) >= 2) return false;              // you've got your own heat — no piling on
    if (P._fighting > 0) return false;                  // mid-brawl: don't stack a set-piece
    if (g.state && g.state !== "playing") return false;
    return true;
  }

  CBZ.citySceneTick = function () {
    // a hand-callable entry (debug / external pacing). Mirrors the onUpdate body
    // but with a fixed small dt so a manual call still advances a live scene.
    sceneTick(1 / 30);
  };

  function sceneTick(dt) {
    if (g.mode !== "city") { if (liveScene()) disband(); return; }
    // A scripted campaign beat taking over mid-scene reclaims the street: the
    // drafted cast is restored to plain civilians, exactly like a far drift.
    if (campaignBlocked()) { if (liveScene()) disband(); return; }
    const A = arena(); if (!A || !CBZ.cityPeds || !CBZ.cityPeds.length) return;

    if (liveScene()) { runScene(dt); return; }

    // RELAX: count the cooldown down; only attempt a stage when it expires and
    // all gates are open. A failed attempt re-arms a SHORT retry (so a transient
    // "no offscreen stage" doesn't waste the whole long cooldown).
    tickTension(dt);
    if (_cooldown > 0) { _cooldown -= dt; return; }
    if (_tension > 0.25) { _cooldown = 4 + rng() * 4; return; }   // street hasn't settled — keep building
    if (!gatesOpen()) { _cooldown = 3 + rng() * 4; return; }
    const staged = tryStage();
    if (staged === "own") {
      _cooldown = 70 + rng() * 50;   // a robbery runs itself (city/chase.js): nothing here to sustain, the street gets its rest
    } else if (staged) {
      // committed — clear the per-scene one-shot latches.
      SCENE._popped = false; SCENE._fled = false; SCENE._broke = false;
    } else {
      _cooldown = 6 + rng() * 8;     // nothing assembled this beat — try again soon
    }
  }

  // order 36.2 — a free slot just after millionaires (35.8). City-gated inside.
  CBZ.onUpdate(36.2, function (dt) {
    sceneTick(dt);
  });

  // a fresh city must not inherit a stale scene (drafted bodies are recycled
  // when the roster rebuilds; drop our refs + reset the cadence). Best-effort
  // hook into the spawn reset chain if a sibling exposes one.
  CBZ.citySceneReset = function () {
    for (let i = 0; i < SCENE.actors.length; i++) restore(SCENE.actors[i]);
    SCENE.actors.length = 0;
    SCENE.kind = null; SCENE.anchor = null; SCENE.t = 0; SCENE.ttl = 0;
    SCENE._popped = false; SCENE._fled = false; SCENE._broke = false;
    _cooldown = 12 + rng() * 18;
  };

  // Focused, read-mostly instrumentation for browser regressions.  `stage` is
  // intentionally explicit (never called by gameplay) so tests can prove each
  // authored incident assembles real actors instead of waiting through a
  // long pacing window.
  CBZ.citySceneDirector = {
    status: function () {
      return {
        kind: SCENE.kind,
        actorCount: SCENE.actors.length,
        actorProfiles: SCENE.actors.map(function (a) { return a && a._npcProfile || null; }),
        actorRoles: SCENE.actors.map(function (a) { return a && a._sceneRole || null; }),
        cooldown: _cooldown,
        tension: _tension,
      };
    },
    stage: function (kind) {
      if (liveScene()) disband();
      const fn = kind === "robbery" ? stageRobbery
        : kind === "shooter" ? stageShooter
          : kind === "mugging" ? stageMugging
            : kind === "hitman" ? stageHitman : null;
      const ok = !!(fn && fn());
      if (ok) { SCENE._popped = false; SCENE._fled = false; SCENE._broke = false; }
      return ok;
    },
    clear: function () { if (liveScene()) disband(); },
  };
})();
