/* ============================================================
   systems/reactions.js — Hit reactions.

   Whenever an actor (guard / warden / npc) loses HP between frames we
   read it as "they just got hit" and fire a quick, cheap, eased recoil:

     • RECOIL  — pitch rig.body.rotation.x to lean AWAY from the player
                 (a flinch), then ease it back to neutral over ~0.25s.
     • FLASH   — briefly boost the head material's emissive so the actor
                 pops white/red on impact, then fade it back.
     • SHOVE   — a tiny CBZ.knockback away from the player on the hit
                 frame (the big juicy knockback lives in combat.js; this
                 is the light "everything that bleeds reacts" layer so
                 even gang-on-gang / stray hits feel physical).

   We also COWER fleeing npcs (aiState==="flee"): arms thrown up over the
   head and a hunched-forward body, so a panicking inmate reads as scared.

   CITY FIGHT READS (pass 2 only — jail/survival are byte-identical):
   melee is the most-watched animation in the game, so brawls must not
   look like mannequins bumping. Four additive layers, all fast-decay:
     • STAGGER  — a hit ped lurches AWAY from the real hit source
                  (grapple's _phys.fl/fdx/fdz carry the true world
                  direction + force), head whipping harder than torso.
                  WHY: directional reactions are how the watcher reads
                  WHO hit WHOM in a crowd brawl.
     • WIND-UP  — a cock-back off combat_iq's _windup telegraph loads
                  the next fist before it is thrown. The punch itself is
                  the rig's (CBZ.verbs.strike → entities/meleeposes.js),
                  and so is a raised guard (CBZ.verbs.block → ch.blockT).
     • DAZE     — _broken drops the arms slack + a dazed sway so the
                  finisher window is visibly OPEN.
     • GET-UP   — knockdown recovery picks one of 3 variants (sit-up
                  push / roll to either knee) seeded per person, so two
                  peds dropped by the same sweep don't rise in lockstep.

   IMPLEMENTATION NOTES
   --------------------
   We run LATE (order 89, after animChar at 20/22 and facial.js at 88) so
   our pose sits on top of the fresh rig animChar already wrote this frame.
   But the two channels we touch behave DIFFERENTLY in animChar, so we
   layer them differently:

     • BODY pitch (body.rotation.x): animChar *assigns* it outright every
       frame ("ch.body.rotation.x = ch.lean", and again in the punch
       branch). It is not an accumulator, so there is nothing to feed
       back into — we just read that fresh base and ADD our offset on top.
       No back-out is needed (backing out would subtract an offset
       animChar already discarded and quietly cancel most of the flinch).

     • ARM pitch (parts.la/ra.rotation.x): animChar *damps* it from the
       previous value, so our cower offset WOULD feed back through that
       damp and drift. Exactly like facial.js does for the neck, we first
       SUBTRACT last frame's arm offset (revealing the clean damped base),
       then ADD this frame's offset back.

   Per-actor state is held in a plain Map keyed by the actor object
   (recoil timer / flash timer / our last additive arm offsets). Stale
   entries are pruned on a new run (we watch CBZ.game.elapsed drop), which
   also restores any head we left tinted mid-flash.

   Everything is sine/exp eased and allocation-free in the hot loop so it
   stays cheap on phones.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  // a knocked-back body's slide (systems/bodymove.js), cleared at the old 0.5
  const _kbO = { posture: "stand", radius: 0.3, clearRadius: 0.5, out: { hit: false, nx: 0, nz: 0, c: null, pushed: false, landed: false, y: 0, floor: 0 } };
  if (!CBZ) return;

  const damp = CBZ.damp || function (c, t, r, dt) { return c + (t - c) * (1 - Math.exp(-r * dt)); };

  // --- tunables ---
  const RECOIL_DUR = 0.25;      // seconds for the flinch to ease back
  const RECOIL_AMP = 0.55;      // radians of body pitch at peak flinch
  // HIT COLOR — RETIRED (owner doctrine: "Shot players shouldn't change colors —
  // they should just have a HOLE from getting shot... It's just physics"). A hit
  // changes NOTHING about material color, ever: no emissive pop, no diffuse tint.
  // The impact reads purely through gore.spray + the wounds.js entry hole. All
  // that survives here is the SAFETY below (restoreHead): if anything ever leaves
  // a head off-tone, snap it back to the rig's BUILD-TIME skinTone GROUND TRUTH
  // (never a saved "rest" value — the legacy double-writer bug poisoned those and
  // stranded faces bright).
  function headTone(a) {
    const ch = a && a.char;
    return ch && ch.skinTone != null ? ch.skinTone : null;
  }
  const SHOVE = 0.18;           // tiny extra knockback on the hit frame
  const COWER_ARM = -2.2;       // target arm pitch when cowering (jail/fallback overhead)
  const CITY_COWER_ARM = -1.42; // city stationary flinch: forearms up protecting head/chest
  const CITY_COWER_ELB = -1.25; // elbow bend during city stationary flinch
  const COWER_LEAN = 0.4;       // extra forward hunch when cowering (jail)
  const CITY_COWER_LEAN = 0.22; // modest duck lean during stationary city flinch
  const FLEE_LEAN = 0.05;       // subtle panic forward drive while sprinting away (animChar already leans +13 deg)
  const AIM_ARM = -1.45;        // gun-arm pitch when an armed inmate aims back
  const SURRENDER_ARM = -2.85;  // arms clearly OVERHEAD for a gunpoint surrender (upright, not the forward cower)

  // --- city fight-read tunables (only touched on the city pass) ---
  const STAG_DUR = 0.25;        // directional stagger length (matches the old flinch beat)
  const STAG_PITCH = 0.5;       // torso pitch along the push direction at peak
  const STAG_ROLL = 0.3;        // torso roll for a side hit
  // shoulder twist away from the impact. It was 0.35 (x amp up to 1.2, plus a
  // bullet flinch's 0.25 and a clutch's 0.18 on top): ~45 degrees of torso
  // yaw on a body that PIVOTS AT THE FEET, i.e. the shoulders swinging round
  // a planted stance: the "spinning round one foot" read. A shove turns the
  // shoulders a little; the push itself is the lurch.
  const STAG_YAW = 0.12;
  const STAG_HEAD = 0.5;        // the head whips harder than the torso (whiplash sells force)
  const STAG_KNEE = 0.55;       // both knees flex as the stepped-back leg absorbs the shove
  const STAG_WINDMILL = 0.7;    // arms flail for balance — scales with amp² (heavy hits only)
  const DAZE_ARM = 0.3;         // guard-broken arms hang slack behind the hips
  const DAZE_SWAY = 0.12;       // slow drunken sway while broken (the foe is OPEN — go)
  const DAZE_HEAD = 0.42;       // head sags when the guard shatters
  // (the city BULLET FLINCH and the shot WOUND-CLUTCH that used to fire off
  // every _phys.fl edge are gone: a round that hits a living man is
  // CBZ.verbs.shot now, zone by zone on the rig, systems/verbs_strike.js.
  // The clutch below stays for CBZ.reactPunch's heavy head blow.)
  const CLUTCH_DUR = 0.6;       // clutch: a hand to the hurt for ~0.6s
  const CLUTCH_ARM = -1.35;     // the clutching arm folds in across the wound (pitch up + across)

  // Prison bullets used only the old 0.55-radian torso hinge: a torch carrier
  // folded like a door and drove his raised hand through his face.  Escape now
  // gets one compact directional impact beat from the same CBZ.body impulse the
  // city reads, tuned for the guard rig and deliberately preserving the torch
  // arm.  The richer city fight stack remains city-only.
  const JAIL_HIT_DUR = 0.30;
  const JAIL_HIT_PITCH = 0.25;
  const JAIL_HIT_ROLL = 0.18;
  const JAIL_HIT_YAW = 0.08;    // shoulders only: the body pivots at the feet
  const JAIL_HIT_HEAD = 0.34;
  const JAIL_HIT_KNEE = 0.30;
  const JAIL_HIT_FREE_ARM = -0.46;

  // (The HEAD SNAP of a punch lives on the rig now — entities/meleeposes.js,
  // driven by CBZ.verbs.react with the zone the fist actually found; the
  // additive neck whip that used to live here, and read every blow as a head
  // shot, is gone. CBZ.reactPunch below forwards to it.)
  const AIM_RANGE2 = 60 * 60;   // shooters visibly track a mark inside 60u
  const AIM_HEAD_YAW = 0.75;    // believable neck turn cap
  const AIM_HEAD_PIT = 0.38;
  // STARE (CBZ.npcStare): how far a neck turns onto you, and how far away
  // somebody can still clock you. Wider than the aim cap because a look is
  // not a shoulder-committed aim.
  const STARE_YAW = 1.05;
  const STARE_RANGE2 = 26 * 26;
  // AVERT (CBZ.npcAvert): a man who does not want your eye turns his head
  // OFF you, and steals a sidelong glance every couple of seconds.
  const AVERT_YAW = 0.8;
  const AVERT_PERIOD = 2.6, AVERT_GLANCE = 0.45;
  // POCKET GUARD (CBZ.npcGuardPockets): the mark's hand clamps over his
  // pocket — upper arm a touch forward, forearm folded across the waist —
  // and his body turns that side off you. Hard-assigned through a clean
  // weight (the guardK pattern below) because animChar re-damps the arm
  // toward its idle every frame and an additive offset cannot HOLD.
  const POCKET_ARM = -0.42, POCKET_ELBOW = -1.35, POCKET_YAW = 0.5;
  // STEP BACK (CBZ.npcStepBack): a shove off the player through the shared
  // _phys knockback slide; 3.2 m/s decays to ~0.45 m of ground.
  const STEP_BACK_SPEED = 3.2;
  const AIM_ELEV = 0.55;        // max gun-arm elevation correction (rad)

  // per-actor reaction record, keyed by the actor object.
  //   hp        : last frame's hp (to detect a drop)
  //   recoil    : remaining recoil time (s); peak at start, 0 = done
  //   dir       : sign of the flinch (+/- so they pitch away from player)
  //   flash     : remaining flash time (s)
  //   laOff/raOff : arm pitch we added last frame (cower, to back out)
  //   cowerLean : smoothed body-hunch accumulator (0..COWER_LEAN)
  //   savedEm   : original emissive color hex of the head (-1 = none saved)
  //   savedEi   : original emissive intensity of the head
  // city-pass extras (initialized for everyone, only ever WRITTEN on the
  // city pass, so jail/survival records carry them inert):
  //   nkOff/byOff       : neck-pitch / body-yaw added last frame (damped
  //                       channels — backed out like the arms)
  //   llOff/rlOff       : leg pitch added last frame (get-up poses)
  //   lowLaOff/lowRaOff/lowLlOff/lowRlOff : ELBOW/KNEE (rig.low) additive
  //                       offsets added last frame (guard elbow-fold, get-up
  //                       knee-bend) — damped channels, backed out like arms.
  //   gbx/gbz           : body pitch/roll we hold DURING a get-up (animChar
  //                       is skipped while the body is flat, so these need
  //                       their own back-out instead of riding its assign)
  //   stagT/stagX/stagZ/stagAmp : directional stagger timer + world push
  //                       direction + force-scaled amplitude
  //   dazeK             : eased 0..1 weight of the guard-broken sway
  //   lastFl            : last seen _phys.fl (edge detector)
  const R = new Map();

  function rec(a) {
    let r = R.get(a);
    if (!r) {
      r = {
        hp: a.hp != null ? a.hp : null,
        recoil: 0, dir: 1, flash: 0,
        laOff: 0, raOff: 0, cowerLean: 0,
        armK: 0, armTgtL: 0, armTgtR: 0, armElb: 0,
        savedEm: -1, savedEi: 1, savedCol: -1,   // savedCol = resting diffuse hex (V2 tint)
        nkOff: 0, byOff: 0, llOff: 0, rlOff: 0, gbx: 0, gbz: 0,
        lowLaOff: 0, lowRaOff: 0, lowLlOff: 0, lowRlOff: 0,   // low-joint (elbow/knee) additive offsets
        stagT: 0, stagX: 0, stagZ: 1, stagAmp: 0,
        clutchT: 0, clutchSide: 0, clutchAmp: 0,   // wound-clutch (non-fatal): timer / which hand (±1) / caliber weight
        jailHitT: 0, jailHitX: 0, jailHitZ: 1, jailHitAmp: 0,
        stK: 0, stOff: 0,                          // STARE (CBZ.npcStare) — eased neck yaw + last frame's offset
        avSide: 0, avSeed: (R.size % 7) * 0.37,    // AVERT: which way he turns off you (fixed per bout) + glance phase
        pkK: 0, px: null, pz: null,                // POCKET GUARD weight (CBZ.npcGuardPockets) + last ground position (walking gate)
        aimK: 0, aimY: 0, aimP: 0, aimA: 0, hyOff: 0,
        dazeK: 0,
        // seed the detector from the CURRENT value so an actor first seen
        // mid-flinch doesn't fire a phantom stagger.
        lastFl: a._phys ? (a._phys.fl || 0) : 0,
      };
      R.set(a, r);
    }
    return r;
  }

  /* TRUE only when the pose body below would provably do nothing for this
     city ped this frame: no pending detector edge, no external pose input
     armed, and every stored additive channel/timer at rest. Any single
     nonzero field falls through to the full path, so a mid-decay channel
     always finishes its ease-out before the ped can go quiet. */
  let _qQuiet = 0, _qFull = 0, _qWhy = "";
  function quietCity(a, r) {
    if (a.hp !== r.hp) { _qWhy = _qWhy || "hp"; return false; }   // un-consumed hit/heal edge
    const pp = a._phys;
    if (pp && pp.fl !== r.lastFl) { _qWhy = _qWhy || "fl"; return false; }  // un-consumed impact edge
    if ((a._windup || 0) > 0) { _qWhy = _qWhy || "windup"; return false; }
    if (a.rage || (a.stareT || 0) > 0 || (a.pocketGuardT || 0) > 0) { _qWhy = _qWhy || "rage/stare"; return false; }
    if (a.poseAimBack || a.poseHandsUp || (a.poseCower || 0) > 0 || a.surrender) { _qWhy = _qWhy || "pose"; return false; }
    if (a.state === "flee" || a.aiState === "flee") { _qWhy = _qWhy || "flee"; return false; }
    if ((a._broken || 0) > 0) { _qWhy = _qWhy || "broken"; return false; }
    if (r.recoil || r.flash || r.stagT || r.clutchT ||
        r.jailHitT || r.stK || r.stOff ||
        r.aimK || r.dazeK || r.pkK || r.cowerLean || r.armK || r.gbx || r.gbz ||
        r.laOff || r.raOff || r.nkOff || r.byOff || r.hyOff || r.llOff || r.rlOff ||
        r.lowLaOff || r.lowRaOff || r.lowLlOff || r.lowRlOff || r.savedEm !== -1) {
      _qWhy = _qWhy || ("chan:" + (r.stK ? "stK" : r.savedEm !== -1 ? "savedEm" : r.aimK ? "aimK" : r.dazeK ? "dazeK" : r.hyOff ? "hyOff" : "other"));
      return false;
    }
    return true;
  }
  CBZ.reactionsAudit = function () { const o = { quiet: _qQuiet, full: _qFull, firstBlock: _qWhy }; _qWhy = ""; return o; };

  // grab the head material. It is a SHARED tint (world/materials.js
  // CBZ.paintMesh): read it freely, write it only through paintMesh/ownMaterial.
  function headMat(a) {
    const h = a.char && a.char.head;
    return h && h.material ? h.material : null;
  }

  // SAFETY — the surviving stuck-bright-face fix. Physics-only means a hit never
  // writes head color, but if ANY path ever leaves the head off-tone, snap it
  // back to the rig's BUILD-TIME skinTone GROUND TRUTH (never a saved "rest"
  // value — the legacy double-writer poisoned those). Emissive is forced neutral
  // for the same reason. A no-op in the common case (color already == tone).
  function restoreHead(r, a) {
    const m = headMat(a);
    if (m) {
      const h = a.char.head, tone = headTone(a);
      // through the one helper: head materials are shared tints now
      if (m.color && tone != null && m.color.getHex() !== tone) CBZ.paintMesh(h, tone);
      const e = h.material;
      if (e.emissive && (e.emissiveIntensity !== 1 || e.emissive.getHex() !== 0)) {
        const o = CBZ.ownMaterial(h);
        o.emissiveIntensity = 1; o.emissive.setHex(0x000000);
      }
    }
    if (r) { r.savedEm = -1; r.savedCol = -1; }
  }

  // a wide-eyed, open-mouthed FEAR face, held for this frame and a beat after
  // (systems/facial.js owns the face; k 0.4 = tense stand-off, 1 = terror)
  function setFearFace(a, k) {
    if (a && a.char && CBZ.faceMood) CBZ.faceMood(a.char, "fear", k, 300);
  }

  // a melee blow already has its reaction on the rig (entities/meleeposes.js:
  // the head snap, the fold, the step, the fall) — do not stack a second one
  function rigReacting(a) {
    const ch = a && a.char;
    return !!(ch && ((ch.hitReact && ch.hitReact.on) || (ch.fall && ch.fall.on) || (ch.footStep && ch.footStep.on)));
  }
  /* KNEES THAT GIVE WAY LET THE HIPS DOWN; THE FEET STAY WHERE THEY STAND. The dip
     was laid on the two shins after the feet had been solved onto the ground: both
     feet jumped fifteen centimetres back in one frame and hung nine off the floor
     for half a second, on everybody who was shoved, hit or shot at close range.
     While the gait has the feet it is told how far the knees give, and lets him
     down on them (entities/gait.js post); a body it does not have keeps the old way. */
  function kneesGive(a, r, low, dl, dr) {
    const ch = a.char;
    const w = ch ? Math.min(1, ch._gFootW || 0) : 0;
    if (w > 0) { ch._gDip = Math.max(ch._gDip || 0, dl * w, dr * w); if (w > 0.98) return; dl *= 1 - w; dr *= 1 - w; }
    if (low.ll) { const b0 = low.ll.rotation.x, w = Math.max(0, b0 + dl); r.lowLlOff += w - b0; low.ll.rotation.x = w; }
    if (low.rl) { const b0 = low.rl.rotation.x, w = Math.max(0, b0 + dr); r.lowRlOff += w - b0; low.rl.rotation.x = w; }
  }
  // fire a fresh recoil + flash for `a`, flinching away from the player.
  function trigger(a, r) {
    if (rigReacting(a)) { restoreHead(r, a); return; }
    r.recoil = RECOIL_DUR;

    // direction: pitch the upper body AWAY from the player. The player
    // standing in front (+z relative to facing) should push them back
    // (positive pitch); behind → forward. Express the hit direction in
    // the actor's local frame using its facing.
    let dir = 1;
    const p = CBZ.player && CBZ.player.pos;
    if (p) {
      const g = a.group.position;
      const dx = p.x - g.x, dz = p.z - g.z;
      const facing = a.group.rotation.y || 0;
      // component of the player->actor direction along the actor's
      // forward axis (+z local). Hit from the front → lean back.
      const fwd = Math.cos(facing) * dz + Math.sin(facing) * dx;
      dir = fwd >= 0 ? 1 : -1;
      /* ONLY IF THE PLAYER COULD HAVE DONE IT. This fires on any loss of hp
         the rig did not already react to: another inmate's blow, a wound
         bleeding, a fall. Every one of them made the man take a step and
         rock AWAY FROM THE PLAYER, wherever the player was: a man bleeding
         in the yard backed off from you across forty metres. The player is
         the source only inside the reach of something in his hand; past
         that the body gives along the impulse it was really dealt
         (a._phys, if one is fresh), or just winces where it stands. */
      r.srcNear = dx * dx + dz * dz < 6.25;
      // tiny physical shove away from the player on this frame. NEVER for a
      // seated-in-parent body (aircraft cabin): knockback writes group
      // position directly, and that group is PLANE-LOCAL with the seat as its
      // only position authority — each hit would permanently walk the rig
      // sideways out of its chair. (CHAR_SEATED_HITTABLE)
      if (CBZ.knockback && !a._npcAttached && r.srcNear) CBZ.knockback(a, p.x, p.z, SHOVE);
    } else r.srcNear = false;
    r.dir = dir;
    if (CBZ.game && CBZ.game.mode === "escape") {
      const ph = a._phys;
      let hx = ph && Number.isFinite(ph.fdx) ? ph.fdx : 0;
      let hz = ph && Number.isFinite(ph.fdz) ? ph.fdz : 0;
      let wince = false;
      if (Math.hypot(hx, hz) < 0.01) {
        if (p && r.srcNear) {
          hx = a.group.position.x - p.x;
          hz = a.group.position.z - p.z;
        } else {
          // nobody's blow: he folds a little over it, along his own facing
          const fy = a.group.rotation.y || 0;
          hx = -Math.sin(fy); hz = -Math.cos(fy); wince = true;
        }
      }
      const hd = Math.hypot(hx, hz) || 1;
      r.jailHitX = hx / hd; r.jailHitZ = hz / hd;
      r.jailHitAmp = wince ? 0.3 : Math.min(1.15, 0.62 + ((ph && ph.shock) || 0) * 0.34);
      r.jailHitT = JAIL_HIT_DUR;
    }
    // alertCrowd drives the JAIL ambient crowd; in city mode peds run their own
    // panic (cityPanic), so don't cross the wires here.
    if (CBZ.alertCrowd && a.group && CBZ.game && CBZ.game.mode !== "city") {
      const gp = a.group.position;
      CBZ.alertCrowd(gp.x, gp.z, 10, 1);
    }

    // PHYSICS-ONLY: a hit writes NO head color and NO emissive, ever (owner
    // doctrine). We affirmatively snap the head to its skinTone ground truth so
    // the hit can never strand a stray tint — the wound hole + spray carry the
    // read. (restoreHead is a no-op when the head is already on-tone.)
    restoreHead(r, a);
  }

  function update(dt) {
    const game = CBZ.game;
    if (!game) return;

    // new-run reset: elapsed dropped → wipe held state so we don't
    // carry recoils/flashes (or saved emissives) across runs.
    if (game.elapsed != null) {
      if (update._lastElapsed != null && game.elapsed < update._lastElapsed - 0.001) {
        // restore any heads we left tinted, then clear.
        R.forEach(function (r, a) { restoreHead(r, a); });
        R.clear();
      }
      update._lastElapsed = game.elapsed;
    }

    const guards = CBZ.guards || [];
    const npcs = CBZ.npcs || [];
    // CITY peds get the SAME expressive arm reactions as the jail crowd: a third
    // pass, only while in city mode, over CBZ.cityPeds. They drive the identical
    // hands-up / cower / flinch / aim-back / flash code below via their own pose
    // flags (poseHandsUp/poseAimBack/poseCower, set in city/peds.js) and a "flee"
    // state. The jail/survival passes (guards/npcs) are untouched. ----
    const inCity = CBZ.economyMode ? CBZ.economyMode(game.mode) : game.mode === "city";
    // (phone pool: the near list, city/peds.js; past it nothing is drawn, and
    // a body leaves it only after its offsets were cleared undrawn, below)
    const cityPeds = inCity ? ((CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || []) : null;
    const cityMedics = inCity ? (CBZ.cityMedics || []) : null;
    const passes = cityPeds ? 4 : 2;
    // city LOD: only pose peds the camera can actually see — the pose work is
    // purely visual, so far rigs (already render-culled) just bleed their timers.
    const cam = CBZ.camera ? CBZ.camera.position : null;
    // (a phone draws a person to ~95 m: past 100 m, or not drawn at all, there is nothing to see)
    const PHONE = !!CBZ.isMobileDevice && CBZ.CONFIG.PHONE_POSE_LOD !== false;
    const CITY_LOD2 = PHONE ? 100 * 100 : 150 * 150;

    for (let pass = 0; pass < passes; pass++) {
      const list = pass === 0 ? guards : pass === 1 ? npcs : pass === 2 ? cityPeds : cityMedics;
      const isCity = pass >= 2;
      const isJail = !isCity && game.mode === "escape";
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || !a.group || !a.char) continue;
        // city: skip pooled/off-map and player-driven rigs cheaply
        if (isCity) {
          if (a._parked || a.culled || a.controlled) {
            // neck yaw is the one channel nothing else damps — back it out or
            // a pooled/driven rig keeps a twisted head for the rest of its life
            const old = R.get(a);
            if (old && old.hyOff) { if (a.char.neck) a.char.neck.rotation.y -= old.hyOff; old.hyOff = 0; }
            continue;
          }
          // far + nothing animating to see → don't pay for the pose math. Clear any
          // stored additive offset (without allocating a record) so the ped doesn't
          // back out a phantom offset the frame it re-enters range.
          if (cam && !a.dead) {
            const ddx = a.pos.x - cam.x, ddz = a.pos.z - cam.z;
            if (ddx * ddx + ddz * ddz > CITY_LOD2 || (PHONE && a.group.visible === false)) {
              const old = R.get(a);
              if (old) {
                if (old.hyOff && a.char.neck) a.char.neck.rotation.y -= old.hyOff; // un-bake the aim yaw
                old.laOff = 0; old.raOff = 0; old.cowerLean = 0;
                old.nkOff = 0; old.byOff = 0; old.llOff = 0; old.rlOff = 0;
                old.lowLaOff = 0; old.lowRaOff = 0; old.lowLlOff = 0; old.lowRlOff = 0;
                old.gbx = 0; old.gbz = 0; old.stagT = 0; old.dazeK = 0;
                old.clutchT = 0; old.aimK = 0; old.hyOff = 0;
                // park the edge detector HIGH so the first frame back in range
                // can't read a stale value as a fresh hit.
                old.lastFl = 9;
              }
              continue;
            }
          }
        }

        // ---- velocity-based KNOCKBACK from the shared body layer: hits set
        //      a._phys.kx/kz (combat.js / fpsmode.js / grapple.js), and we
        //      slide + decay it here so a punch/shot shoves them back over a
        //      few frames instead of teleporting. ----
        //   CITY: grapple.js (order 24) ALREADY integrates kx/kz for every city
        //   ped/cop AND grounds them on the surface. Doing it AGAIN here (order 89)
        //   double-applies the slide — the body skids twice as far, decays twice as
        //   fast, and the second collide() can fight the first, producing the stiff,
        //   weightless shove the city had. So for the city pass we leave the
        //   knockback to grapple (single, weighty integrator) and only do the
        //   cosmetic recoil/flash/pose below. Jail (guards/npcs) aren't touched by
        //   grapple, so they keep integrating it here exactly as before — UNCHANGED.
        /* ---- QUIESCENT FAST PATH (city only) ----
           On a calm street almost every ped has NOTHING for this file to do:
           every additive channel is 0, every timer drained, no un-consumed
           hit/swing edge pending — so the 300-line body below would back out
           zeros, compute zeros and add zeros. Skipping it is byte-identical
           and was measured at ~3.5% of the whole sim tick. quietCity() is the
           complete enumeration: the three edge detectors (hp / _phys.fl /
           attackCD — comparisons, so a hit landed while quiet still fires the
           frame it is seen), every external pose input, and every field the
           far-LOD clear above zeroes. Jail passes (guards/npcs) integrate
           real knockback physics here and are deliberately not fast-pathed. */
        if (isCity) {
          const r0 = R.get(a);
          if (r0 && quietCity(a, r0)) { _qQuiet++; continue; }
          _qFull++;
        }

        const pp = a._phys;
        if (!isCity && pp && (Math.abs(pp.kx) > 0.02 || Math.abs(pp.kz) > 0.02)) {
          // the knockback slide through the one mover (systems/bodymove.js):
          // swept, slid along the wall, and the wall takes its share of it
          if (CBZ.bodyMove) {
            const sw = CBZ.bodyMove(a, pp.kx * dt, 0, pp.kz * dt, _kbO);
            if (sw.hit || sw.pushed) { const vn = pp.kx * sw.nx + pp.kz * sw.nz; if (vn < 0) { pp.kx -= vn * sw.nx; pp.kz -= vn * sw.nz; } }
          } else { a.group.position.x += pp.kx * dt; a.group.position.z += pp.kz * dt; }
          const dec = Math.pow(0.0009, dt); pp.kx *= dec; pp.kz *= dec;
        }

        const r = rec(a);
        const ch = a.char;
        const body = ch.body;
        const parts = ch.parts;
        const low = ch.low || null;      // elbow/knee pivots (rig.low.{ll,rl,la,ra})
        const neck = ch.neck;

        // ---- detect a hit: hp dropped since last frame ----
        const hp = a.hp;
        if (hp != null) {
          if (r.hp != null && hp < r.hp - 0.01 && !a.dead) trigger(a, r);
          r.hp = hp;
        }

        // ---- BACK OUT last frame's additive ARM offset so we read the
        //      clean damped base animChar wrote this frame (the body is
        //      assigned outright by animChar, so it needs no back-out). ----
        // (takeOut has had them out since before he was animated; this is for a
        // body that came on the books after it ran)
        takeOut(a, r);

        /* HE LOOKS AT YOU. (CBZ.npcStare — what the floating "!" became.)

           27 call sites used to hang an exclamation mark over the head of
           anyone who clocked you, painted on a canvas with depthTest:false so
           it showed through walls. A man noticing you is not a symbol, it is a
           head turning.

           This sits HERE, beside the head-snap back-out, rather than with the
           aim head-track further down — because that whole block lives inside
           `if (isCity && parts && body)` and the prison never reaches it. Same
           shape as the hands-up bug: finished machinery, gated away from the
           mode that needed it. Rather than widen a city branch (and risk
           double-driving a channel the city already writes), the stare owns a
           small offset of its own, backed out here the same way every other
           damped channel in this file is.

           `.pos` goes through the group fallback because a jail actor keeps
           its position on `.group.position` — the trap that had citySay
           silently failing for the whole prison and crashed every landed punch
           in systems/combat.js until this wave. */
        if (neck && r.stOff) neck.rotation.y -= r.stOff;
        r.stOff = 0;
        if ((a.stareT || 0) > 0) {
          a.stareT -= dt;
          // `live`/`down` are declared further down this function, so the test is
          // spelled out here rather than reaching forward into them.
          const looking = !a.dead && !a.escaped && !(a.ko > 0) && !(a.koT > 0) &&
            !a.surrender && !(a.char.handsUp || a.char.surrender);
          const me = a.pos || (a.group && a.group.position);
          const tgt = a.stareAt || CBZ.player;
          const tp = tgt && (tgt.pos || (tgt.group && tgt.group.position));
          let want = 0;
          if (looking && neck && me && tp && !tgt.dead) {
            const sdx = tp.x - me.x, sdz = tp.z - me.z;
            if (sdx * sdx + sdz * sdz < STARE_RANGE2) {
              let rel = Math.atan2(sdx, sdz) - a.group.rotation.y;
              rel = ((rel + Math.PI) % (Math.PI * 2)) - Math.PI;
              if (rel < -Math.PI) rel += Math.PI * 2;
              // a neck only turns so far; past that he would have to step round
              want = rel > STARE_YAW ? STARE_YAW : (rel < -STARE_YAW ? -STARE_YAW : rel);
              if (a.stareAvert) {
                /* HE WON'T HOLD YOUR EYE. (CBZ.npcAvert — what the snitch's
                   floating "!" became.) The head goes to the far side of you
                   and stays there, with a sidelong glance every AVERT_PERIOD
                   seconds — a man who has talked about you and knows it. */
                if (!r.avSide) r.avSide = rel >= 0 ? -1 : 1;
                const ph = (((CBZ.now || 0) * 0.001 + r.avSeed) % AVERT_PERIOD + AVERT_PERIOD) % AVERT_PERIOD;
                want = ph < AVERT_GLANCE ? want * 0.7 : r.avSide * AVERT_YAW;
              }
            }
          }
          r.stK = damp(r.stK || 0, want, 11, dt);   // snap on, ease off (the avert's glance snaps too — a slow swing through zero reads as a man shaking his head)
          if (neck && Math.abs(r.stK) > 0.001) { r.stOff = r.stK; neck.rotation.y += r.stOff; }
        } else if (r.stK) {
          r.avSide = 0; a.stareAvert = false;
          r.stK = damp(r.stK, 0, 11, dt);
          if (Math.abs(r.stK) < 0.002) r.stK = 0;
          if (neck && r.stK) { r.stOff = r.stK; neck.rotation.y += r.stOff; }
        }

        // Directional fight-read channels share the same back-out dance: neck
        // pitch + body yaw + joints are DAMPED by animChar (feedback if left
        // in), so reveal the clean base before this frame's offsets go back on.
        // Escape uses only the small jail-hit layer below; all other city reads
        // remain inside the explicit isCity block.
        if (isCity || isJail) {
          /* THE MARK GUARDS HIS POCKETS. (CBZ.npcGuardPockets — what the
             floating "!" over a man you keep robbing became.) Weight eases in
             fast and out slow; the arm and elbow are LERPED from animChar's
             own base toward the pose so weight 0 is exactly the idle and
             nothing is left to back out. The body turns that side off you
             the same way. */
          if ((a.pocketGuardT || 0) > 0) a.pocketGuardT -= dt;
          // A WALKING MAN DOES NOT HOLD HIS POCKET (owner: "it gets glitchy" —
          // the first cut locked the arm and twisted the torso side-on while
          // the gait swung the legs). Ground speed from the group position,
          // minus the knockback slide so a step back does not read as a walk.
          const gp = a.group.position, kph = a._phys;
          const mvx = r.px == null ? 0 : (gp.x - r.px) / Math.max(dt, 1e-3) - (kph ? kph.kx || 0 : 0);
          const mvz = r.pz == null ? 0 : (gp.z - r.pz) / Math.max(dt, 1e-3) - (kph ? kph.kz || 0 : 0);
          r.px = gp.x; r.pz = gp.z;
          const walking = mvx * mvx + mvz * mvz > 0.35 * 0.35;
          // and a man coming at you squares up instead (ai.js's huntPlayer /
          // fight own the arms through fightStance)
          const squaring = (a.huntPlayer || 0) > 0 || a.aiState === "fight" || !!(a.char && a.char.fightStance);
          const pkWant = (a.pocketGuardT || 0) > 0 && !walking && !squaring && !a.dead && !(a.ko > 0) && !(a.koT > 0) &&
            !a.surrender && !(a.char.handsUp || a.char.surrender) && !(a.armed && !a._holstered) ? 1 : 0;   // a drawn weapon owns the arms
          if (pkWant || r.pkK > 0.001) {
            r.pkK = damp(r.pkK, pkWant, pkWant ? 12 : 5, dt);
            if (r.pkK < 0.002) r.pkK = 0;
            const k = r.pkK;
            if (k && parts && parts.la) parts.la.rotation.x += (POCKET_ARM - parts.la.rotation.x) * k;
            if (k && low && low.la) low.la.rotation.x += (POCKET_ELBOW - low.la.rotation.x) * k;
            // body yaw is a channel animChar damps toward 0 every frame, so an
            // additive byOff can never hold the turn — lerp the bone itself.
            if (k && body) body.rotation.y += (POCKET_YAW - body.rotation.y) * k;
          }

          if (isCity) {
          // ---- EDGE DETECTORS (city) ----
          // STAGGER: grapple's hit() bumps _phys.fl on every real blow and
          // carries the TRUE world push direction + shock energy — far better
          // than the hp-drop recoil, which can only guess "away from the
          // player" and points the wrong way in NPC-vs-NPC brawls.
          // (a body already reacting on its own rig, a blow's snap or a
          // round's fold, keeps that one: two lurches for one hit is the
          // double-up that made a hit man wobble round his feet)
          if (pp) {
            if (pp.fl > r.lastFl + 0.01 && !rigReacting(a)) {
              r.stagT = STAG_DUR;
              r.stagX = pp.fdx; r.stagZ = pp.fdz;
              r.stagAmp = Math.min(1.2, 0.45 + (pp.shock || 0) * 0.5);   // force-scaled
            }
            r.lastFl = pp.fl;
          }
          }
        }

        // A city vault/mantle is a full-rig pose. We intentionally reach this
        // point AFTER backing out last frame's additive offsets and updating
        // hit edges, then stop before hands-up/cower/stagger layers can replace
        // the planted hands and tucked legs. Any hit timers remain live and may
        // read immediately after landing; only this frame's pose is exclusive.
        if (isCity && (a._traversal || ch.traversePose)) continue;

        // downed / dead actors: they lie flat (group.rotation.z ~ PI/2);
        // skip the live pose reactions but keep the flash fading out so a
        // KO'ing blow still pops, and keep timers bleeding down.
        const down = a.dead || (a.ko != null && a.ko > 0) || a.escaped;

        // the body offset is the SUM of the recoil flinch and the cower
        // hunch, applied once on top of animChar's fresh assignment.
        let bodyOff = 0;
        let bodyRoll = 0;   // city-only side lean (rotation.z is assigned by animChar, so pure additive)

        // ---- RECOIL: a flinch that eases back over RECOIL_DUR ----
        if (r.recoil > 0) {
          r.recoil = Math.max(0, r.recoil - dt);
          // city: when the DIRECTIONAL stagger fired for this same hit, it owns
          // the pose — stacking the player-relative recoil on top would double
          // the pitch and point the wrong way in NPC-vs-NPC fights. The timer
          // still bleeds so the flash/shove bookkeeping is unchanged.
          if (!down && !(isCity && r.stagT > 0) && !(isJail && r.jailHitT > 0)) {
            // ease-out: full at the moment of impact, smoothly to 0.
            const k = r.recoil / RECOIL_DUR;          // 1 → 0
            const ease = k * k;                        // quadratic ease-out
            bodyOff += r.dir * RECOIL_AMP * ease;
          }
          // (downed: just let the timer bleed out, no pose offset)
        }

        // ---- THREAT POSES: held at gunpoint, stationary flinch, or fleeing ----
        //   • AIM-BACK  (a.poseAimBack): an armed actor points its gun arm
        //               forward in a stand-off.
        //   • SURRENDER (a.poseHandsUp): upright hands-up (animChar owns city
        //               arms via char.handsUp; jail uses the eased armK blend).
        //   • FLEE RUN  (isCity && a.state === "flee"): actively sprinting away
        //               — DO NOT hijack the arms to overhead cower or stack a
        //               +23 deg goblin hunch onto animChar's +13 deg sprint lean!
        //               Let animChar's real sprint arm-pump run smoothly while
        //               showing terror on the face and only a tiny forward drive.
        //   • COWER     (stationary poseCower flinch, or jail aiState "flee"):
        //               uses a persistent eased blend weight r.armK (0..1) so
        //               arms never fight animChar's damp on a single-frame step
        //               (the old damp(before, armT, 12, dt) back-out/re-add dance
        //               caused violent dt-dependent arm spasms every frame).
        const fleeingRun = isCity && a.state === "flee" && !a.surrender && !a.poseHandsUp;
        const scared = a.aiState === "flee" || (isCity && (a.state === "flee" || (a.poseCower || 0) > 0));
        const aimBack = !down && a.poseAimBack && parts && body;
        // a long gun the prison pass (systems/actorweapons.js) posed this frame:
        // both arms are its, nothing below adds to them
        const gunPosed = isJail && a._gunPoseF != null && a._gunPoseF === CBZ.gunPoseFrame;
        const handsUp = !down && !aimBack && (a.poseHandsUp || scared) && parts && body;
        let armWant = 0;
        let armTgtL = r.armTgtL, armTgtR = r.armTgtR, armElb = 0;
        let armRate = 12;
        if (aimBack) {
          const heldGun = a._weaponProp && a._weaponProp.visible && !a._weaponProp.userData.weaponMelee ? a._weaponProp : null;
          const weaponOwnsArm = a.armed && heldGun && (isCity || gunPosed);
          const heldBoth = !weaponOwnsArm && heldGun && CBZ.gunHold && CBZ.gunHold.ready(a.char, heldGun, true);
          /* NO GUN, NO GUN ARM. In the city an armed body squaring up has
             his gun DRAWN by the discipline (actorweapons.js: poseAimBack is
             an "aimed-at" reason) and the weapon pass owns both arms from
             the frame it shows. Until then the hand is empty, and levelling
             an empty fist at the player was the "weird arms when they don't
             have a gun": a man pointing his knuckles, gun still on his belt. */
          if (!weaponOwnsArm && !heldBoth && (heldGun || !isCity)) {
            armWant = 1; armRate = 14;
            armTgtR = AIM_ARM; armTgtL = AIM_ARM * 0.5; armElb = 0;
          }
          setFearFace(a, 0.4);                    // tense, not full terror
          if (r.cowerLean) {
            const next = damp(r.cowerLean, 0, 8, dt);
            r.cowerLean = next < 0.002 ? 0 : next;
            bodyOff += r.cowerLean;
          }
        } else if (handsUp) {
          const surr = !!a.poseHandsUp;
          if (fleeingRun && !surr) {
            // Actively running away in the city: let animChar pump the sprint
            // arms naturally with zero arm hijack, keep torso upright-athletic
            // (+0.05..0.10 rad max instead of +0.40 hunch), counter-pitch the
            // neck so the runner looks ahead, and show full terror on the face.
            const wantLean = (a.poseCower || 0) > 0 ? 0.10 : FLEE_LEAN;
            r.cowerLean = damp(r.cowerLean, wantLean, 8, dt);
            bodyOff += r.cowerLean;
            if (neck && r.cowerLean > 0.002) r.nkOff -= r.cowerLean * 0.65;
            const lb = lookBack(a.pos ? a.pos.x * 0.013 + a.pos.z * 0.007 : 0, r); if (lb && neck) { r.hyOff += 1.05 * lb; r.byOff += 0.28 * lb; }
            setFearFace(a, 1);
          } else {
            if (a._pubProp && CBZ.dropHeldProp) {
              try { CBZ.dropHeldProp(a, null); } catch (e) {}
            }
            const chPose = a.char && a.char.pose;
            const poseObj = chPose && CBZ.charPoses && CBZ.charPoses[chPose];
            const poseOwnsArms = !!(poseObj && (poseObj.crouch ||
              ((chPose === "pubPlacard" || chPose === "pubFlag" || chPose === "pubFlagCarry") &&
               (a._pubProp || (a.char && a.char._pubProp)))));
            const animOwnsArms = (!surr && gunPosed) || !!(a.char && (a.char.handsUp || a.char.surrender || poseOwnsArms));
            if (!animOwnsArms) {
              armWant = 1; armRate = 12;
              const armT = surr ? SURRENDER_ARM : (isCity ? CITY_COWER_ARM : COWER_ARM);
              armTgtL = armT; armTgtR = armT;
              armElb = (!surr && isCity) ? CITY_COWER_ELB : 0;
            }
            if (surr) {
              // hands high, head up — NO forward hunch. Ease any existing lean out.
              const next = damp(r.cowerLean, 0, 8, dt);
              r.cowerLean = next < 0.002 ? 0 : next;
              if (!down) bodyOff += r.cowerLean;
              setFearFace(a, 1);                       // gunpoint = pure terror
            } else {
              // stationary cower/flinch (or jail flee): modest duck in city, full cower in jail
              const leanT = isCity ? CITY_COWER_LEAN : COWER_LEAN;
              r.cowerLean = damp(r.cowerLean, leanT, 8, dt);
              bodyOff += r.cowerLean;
              if (isCity && neck && r.cowerLean > 0.002) r.nkOff -= r.cowerLean * 0.45;
              setFearFace(a, 1);
            }
          }
        } else if (r.cowerLean) {
          // ease the hunch back out when no longer fleeing/cowering
          const next = damp(r.cowerLean, 0, 8, dt);
          r.cowerLean = next < 0.002 ? 0 : next;
          if (!down) bodyOff += r.cowerLean;
        }
        // Apply eased threat arm blend (persistent r.armK eliminates single-frame
        // damp-backout jitter completely; eases cleanly back to 0 when released).
        if (armWant || r.armK > 0.001) {
          if (armWant) { r.armTgtL = armTgtL; r.armTgtR = armTgtR; r.armElb = armElb; }
          r.armK = damp(r.armK, armWant, armWant ? armRate : 10, dt);
          if (r.armK < 0.002 && !armWant) r.armK = 0;
          const ak = r.armK;
          if (ak > 0 && parts && !down) {
            if (parts.la) {
              const before = parts.la.rotation.x;
              const want = before + (r.armTgtL - before) * ak;
              r.laOff = want - before; parts.la.rotation.x = want;
            }
            if (parts.ra) {
              const before = parts.ra.rotation.x;
              const want = before + (r.armTgtR - before) * ak;
              r.raOff = want - before; parts.ra.rotation.x = want;
            }
            if (r.armElb && low) {
              if (low.la) {
                const b0 = low.la.rotation.x;
                const w = Math.min(0, b0 + (r.armElb - b0) * ak);
                r.lowLaOff += w - b0; low.la.rotation.x = w;
              }
              if (low.ra) {
                const b0 = low.ra.rotation.x;
                const w = Math.min(0, b0 + (r.armElb - b0) * ak);
                r.lowRaOff += w - b0; low.ra.rotation.x = w;
              }
            }
          }
        }

        // ---- PRISON BULLET IMPACT ----------------------------------------
        // One force-scaled whole-body answer instead of the old torso hinge:
        // shoulders turn, head snaps, knees take the load and the FREE arm
        // reacts. The raised right torch arm remains owned by guards.js, so the
        // flashlight stays in the fist and cannot spear through the face.
        if (isJail && r.jailHitT > 0) {
          r.jailHitT = Math.max(0, r.jailHitT - dt);
          if (!down && parts && body) {
            const t = r.jailHitT / JAIL_HIT_DUR;
            const amp = t * t * r.jailHitAmp;
            const ry = a.group.rotation.y || 0;
            const lf = Math.cos(ry) * r.jailHitZ + Math.sin(ry) * r.jailHitX;
            const ls = Math.cos(ry) * r.jailHitX - Math.sin(ry) * r.jailHitZ;
            bodyOff += -lf * JAIL_HIT_PITCH * amp;
            bodyRoll += -ls * JAIL_HIT_ROLL * amp;
            r.byOff += -ls * JAIL_HIT_YAW * amp;
            if (neck) {
              r.nkOff += -lf * JAIL_HIT_HEAD * amp;
              r.hyOff += -ls * JAIL_HIT_HEAD * 0.55 * amp;
            }
            if (low) {
              const dip = JAIL_HIT_KNEE * amp;
              kneesGive(a, r, low, dip, dip * 0.82);
            }
            // Guards carry the torch in the semantic right hand. The left arm
            // absorbs the hit/clutches inward; inmates use the same readable
            // free-arm beat without inventing a weapon-hand exception.
            if (parts.la && !gunPosed) {      // a long gun's off hand stays on the handguard
              const off = JAIL_HIT_FREE_ARM * amp;
              parts.la.rotation.x += off;
              r.laOff += off;
            }
          }
        }

        // ============================================================
        //  CITY FIGHT READS — all additive, all fast-decay, all inside the
        //  isCity gate so jail/survival posing is byte-identical. Pose writes
        //  are ALSO gated on the body being upright (`flat` below): while the
        //  rig is laid out / mid-get-up, animChar is skipped (body.busy), so
        //  an un-stored add to an assigned channel would accumulate.
        // ============================================================
        if (isCity && parts && body) {
          const laidOut = pp && (pp.air || pp.down > 0);   // grapple owns flat bodies
          const flat = down || laidOut || Math.abs(a.group.rotation.x) > 0.05;
          // only pose a rig animChar actually refreshed this frame: between the
          // 58m anim gate and our 150m LOD, peds.js skips animChar for boring
          // peds, so a store-less add to body pitch/roll would ACCUMULATE with
          // nothing assigning the channel fresh. Mirror peds.js's
          // near-or-important animate condition (3364 = 58²).
          let animated = true;
          if (cam) {
            const adx = a.pos.x - cam.x, adz = a.pos.z - cam.z;
            animated = (adx * adx + adz * adz < 3364) ||
                       !!(a.rage || a.armed || a.guard || (a.npcWanted | 0) >= 1 || a.reportState || a.approach);
          }
          const live = !flat && animated;
          const ry = a.group.rotation.y || 0;
          const seed = a._deathSeed || 0;
          /* actorweapons owns this arm — but only when what is in it has a
             BARREL. `armed && a visible prop` was a complete test right up
             until a weapon existed with no muzzle: (3b) below elevates the arm
             so the barrel LINE meets the target, and pointed at a shank it
             holds a man's fist at head height aiming a sharpened strip of bed
             frame like a pistol. The prop was stamped with the answer at build
             time (systems/actorweapons.js), so this costs one property read. */
          const gunArm = a.armed && a._weaponProp && a._weaponProp.visible &&
            !(a._weaponProp.userData && a._weaponProp.userData.weaponMelee);

          // ---- (1) DIRECTIONAL STAGGER: lurch along the REAL push direction
          //      so a watcher reads who hit whom — head whipping harder than
          //      the torso is what sells the force. ----
          if (r.stagT > 0) {
            r.stagT = Math.max(0, r.stagT - dt);
            if (live) {
              const k = r.stagT / STAG_DUR;
              const amp = k * k * r.stagAmp;                 // peak at impact, force-scaled
              // express the world push in the actor's local frame (+z fwd, +x right)
              const lf = Math.cos(ry) * r.stagZ + Math.sin(ry) * r.stagX;
              const ls = Math.cos(ry) * r.stagX - Math.sin(ry) * r.stagZ;
              bodyOff += lf * STAG_PITCH * amp;              // front hit → reel back
              bodyRoll += -ls * STAG_ROLL * amp;             // side hit → keel sideways
              r.byOff += ls * STAG_YAW * amp;                // shoulders twist off it
              if (neck) r.nkOff += lf * STAG_HEAD * amp;     // head whips hardest
              // real KNEE flex (rig.low): the stepped-back leg absorbs the shove —
              // both knees dip, scaled by the SAME amp so a light tap barely
              // registers and a heavy blow reads as a real leg-buckling stagger.
              // CLAMP-AND-TRACK (>=0, and store the delta actually applied —
              // see the get-up branch for why a raw += can transiently go negative).
              if (low) kneesGive(a, r, low, STAG_KNEE * amp, STAG_KNEE * amp);
              // ARMS WINDMILL for balance — amp² so it's near-silent on a light
              // flinch and only really kicks in once a hit is heavy enough that
              // stagAmp rides high (a big shove/knockdown-adjacent hit).
              const flail = amp * amp * STAG_WINDMILL;
              if (flail > 0.01) {
                const el = game.elapsed || 0;
                const wl = Math.sin(el * 15 + seed * 3.1) * flail;
                const wr = Math.sin(el * 15 + Math.PI + seed * 3.1) * flail;
                if (parts.la) { parts.la.rotation.x += wl; r.laOff += wl; }
                if (parts.ra && !gunArm) { parts.ra.rotation.x += wr; r.raOff += wr; }
              }
            }
          }

          // ---- (1c) CLUTCH: after a heavy head blow (CBZ.reactPunch) the near
          //      hand comes up over the hurt and the torso curls off it. Eases
          //      out over CLUTCH_DUR. Skips the gun arm (actorweapons owns it)
          //      and any frame an overriding pose (block/aim/surrender) is up. ----
          if (r.clutchT > 0) {
            r.clutchT = Math.max(0, r.clutchT - dt);
            if (live && !aimBack && !handsUp && !((a._broken || 0) > 0) && !(ch.blockT > 0)) {
              const k = r.clutchT / CLUTCH_DUR;          // 1 → 0
              const ease = Math.sin(Math.min(1, k * 1.7) * 1.5708);  // quick reach, slow release
              const w = ease * r.clutchAmp;
              bodyOff += 0.18 * w;                        // curl forward, protecting the wound
              r.byOff += r.clutchSide * 0.18 * w;         // shoulder rolls in over it
              const arm = r.clutchSide > 0 ? parts.ra : parts.la;
              const isGun = gunArm && ((r.clutchSide > 0) === true); // ra is the usual gun arm
              if (arm && !isGun) {
                const off = (CLUTCH_ARM - 0) * w;
                arm.rotation.x += off;                    // fold the hand in across the body
                arm.rotation.z += -r.clutchSide * 0.5 * w;
                if (r.clutchSide > 0) r.raOff += off; else r.laOff += off;
              }
              if (neck) r.nkOff += 0.2 * w;               // head dips toward the wound
            }
          }

          // ---- (2) THE COCK-BACK: combat_iq's _windup telegraph loads the
          //      NEXT fist before the swing starts. The punch itself (its lean,
          //      hips and follow-through) is the rig's strike: CBZ.verbs.strike
          //      → entities/meleeposes.js. ----
          if ((a._windup || 0) > 0 && live && a.state === "fight" && !(ch.punchT > 0)) {
            // the fist that did NOT throw last is the one that loads
            const w = Math.min(1, a._windup / 0.25);
            bodyOff += -0.12 * w;                            // rock back to load it
            if (!gunArm) {
              const left = ch.punchArm === "r";
              const arm = left ? parts.la : parts.ra;
              if (arm) {
                const off = 0.5 * w;                         // fist drawn behind the hip
                arm.rotation.x += off;
                if (left) r.laOff += off; else r.raOff += off;
              }
            }
          }

          // ---- (3) GUARD READ: _broken shows the opening — the pose teaches
          //      "jab eaten → throw the heavy". (A covering man is the rig's
          //      own high guard: CBZ.verbs.block → ch.blockT → meleeposes.) ----
          const dazed = (a._broken || 0) > 0 && live;
          if (dazed) {
            // arms hang slack — visibly OPEN for the finisher
            if (parts.la) { const b0 = parts.la.rotation.x; const w = damp(b0, DAZE_ARM, 10, dt); r.laOff += w - b0; parts.la.rotation.x = w; }
            if (parts.ra && !gunArm) { const b0 = parts.ra.rotation.x; const w = damp(b0, DAZE_ARM * 0.8, 10, dt); r.raOff += w - b0; parts.ra.rotation.x = w; }
          }
          // ---- (3b) AIM PRESENCE: an armed shooter visibly TRACKS its mark —
          //      head turned to the target, shoulders opened, and the gun arm's
          //      ELEVATION corrected so the barrel line actually points where the
          //      bullets go (actorAimAt is yaw-only; pitch lived nowhere). The arm
          //      channel is hard-assigned by actorweapons (36) every frame the gun
          //      is out, so an add can't accumulate; the neck yaw gets its own
          //      stored offset (hyOff), backed out above. Blends in/out ~150ms. ----
          let aimT = null;
          if (live && gunArm && a.rage && !a.rage.dead && a.rage.pos &&
              !aimBack && !handsUp && !a.surrender && !(a.char.handsUp || a.char.surrender)) {
            const adx = a.rage.pos.x - a.pos.x, adz = a.rage.pos.z - a.pos.z;
            if (adx * adx + adz * adz < AIM_RANGE2) aimT = a.rage;
          }
          // a jail actor has no `.pos` — read through the group
          const apos = a.pos || (a.group && a.group.position);
          if (aimT && apos) {
            const tdx = aimT.pos.x - apos.x, tdz = aimT.pos.z - apos.z;
            const th = Math.hypot(tdx, tdz) || 0.001;
            const ty = (aimT.pos.y || 0) + (aimT.isPlayer ? 1.05 : 0.95);  // chest height × HUMAN_SCALE 0.70 (was 1.5 / 1.35)
            let relY = Math.atan2(tdx, tdz) - ry;
            relY = ((relY + Math.PI) % (Math.PI * 2)) - Math.PI;
            if (relY < -Math.PI) relY += Math.PI * 2;
            if (relY > AIM_HEAD_YAW) relY = AIM_HEAD_YAW; else if (relY < -AIM_HEAD_YAW) relY = -AIM_HEAD_YAW;
            const elev = Math.atan2(ty - ((apos.y || 0) + 1.29), th);  // shoulder → target (1.84 local collar × HUMAN_SCALE 0.70)
            let hp2 = -elev * 0.7;                                      // facial convention: -x looks up
            if (hp2 > AIM_HEAD_PIT) hp2 = AIM_HEAD_PIT; else if (hp2 < -AIM_HEAD_PIT) hp2 = -AIM_HEAD_PIT;
            let armC = -elev;                                           // more negative = barrel raised
            if (armC > AIM_ELEV) armC = AIM_ELEV; else if (armC < -AIM_ELEV) armC = -AIM_ELEV;
            r.aimY = relY; r.aimP = hp2; r.aimA = armC;
          }
          if (r.aimK > 0.02 && live) {
            r.hyOff = r.aimY * r.aimK;                                  // head turned onto the mark
            if (neck) r.nkOff += r.aimP * r.aimK;
            r.byOff += r.aimY * 0.3 * r.aimK;                           // shoulders open toward it
            /* NOT ON A LOWERED GUN. In the city a disciplined body's gun arm is
               the gun discipline's (actorweapons poseList: low ready or the
               raise blend) and, once the gun is up, the elevation onto the mark
               is city/combat.js's (order 90.5, hard-set from the same chest
               point the rounds use). This add only ever landed on the frames
               neither owned it: a pistol at LOW READY, hanging from the walk,
               swung up toward a mark a floor above and back down as the mark
               came in and out of range. The head and shoulders still track. */
            if (gunArm && !(isCity && a._gd)) {                         // only while actorweapons assigned the arm this frame
              if (parts.ra) parts.ra.rotation.x += r.aimA * r.aimK;
              if (parts.la && CBZ.holds && CBZ.holds.hands(a._weaponProp, { view: "tp" }) >= 2)
                parts.la.rotation.x += r.aimA * r.aimK;                 // support hand rides the long gun up/down
            }
          }

          // the dazed SWAY eases in/out so the break (and recovery) never pops
          r.dazeK = damp(r.dazeK, dazed ? 1 : 0, 6, dt);
          if (r.dazeK > 0.01 && live) {
            const el = game.elapsed || 0;
            bodyOff += Math.sin(el * 2.3 + seed) * 0.1 * r.dazeK;
            bodyRoll += Math.sin(el * 1.7 + seed * 2.1) * DAZE_SWAY * r.dazeK;
            if (neck) r.nkOff += DAZE_HEAD * r.dazeK;        // head sags, out on his feet
          }

          // ---- (4) GET-UP VARIETY: while grapple eases group.rotation.x back
          //      upright (animChar is skipped — body.busy gates it), the rig
          //      otherwise rises as the same stiff plank every time. Blend one
          //      of 3 poses, weighted by remaining FLATNESS so it dissolves
          //      exactly at upright. Seeded by _deathSeed (every knockdown sets
          //      it) → stable per person, different across a dropped crowd. ----
          const rising = !down && pp && !pp.air && pp.down <= 0 &&
                         Math.abs(a.group.rotation.x) > 0.05;
          if (rising) {
            const k = Math.min(1, Math.abs(a.group.rotation.x) / 1.45);
            const v = Math.abs(Math.sin(seed * 3.1));
            // body pitch/roll have no animChar assign while flat → own back-out
            body.rotation.x -= r.gbx; body.rotation.z -= r.gbz;
            let gx = 0, gz = 0;
            if (v < 0.45) {
              // SIT-UP PUSH: arms drive forward, head curls in, knees pull up
              gx = 0.35 * k;
              if (parts.la) { parts.la.rotation.x += -1.25 * k; r.laOff += -1.25 * k; }
              if (parts.ra) { parts.ra.rotation.x += -1.1 * k; r.raOff += -1.1 * k; }
              if (parts.ll) { parts.ll.rotation.x += -0.55 * k; r.llOff += -0.55 * k; }
              if (parts.rl) { parts.rl.rotation.x += -0.4 * k; r.rlOff += -0.4 * k; }
              // real KNEE bend (rig.low): both legs pull up as the body curls in.
              // CLAMP-AND-TRACK: animChar's OWN setKnee damps rig.low from
              // whatever we leave it at toward ITS OWN (also clamped) target —
              // the same interaction that made the guard-arm damp-to-target
              // decay to 0 can, here, transiently drag an ADDITIVE knee offset
              // negative (breaking the knee>=0 convention) for a few frames.
              // Compute the final value, clamp it, then store the delta we
              // ACTUALLY applied (not the raw offset) so next frame's
              // back-out stays exact.
              if (low && low.ll) { const b0 = low.ll.rotation.x, w = Math.max(0, b0 + 1.1 * k); r.lowLlOff += w - b0; low.ll.rotation.x = w; }
              if (low && low.rl) { const b0 = low.rl.rotation.x, w = Math.max(0, b0 + 0.95 * k); r.lowRlOff += w - b0; low.rl.rotation.x = w; }
              if (neck) r.nkOff += 0.5 * k;
            } else {
              // ROLL TO A KNEE (either side): weight over one planted arm,
              // the opposite knee up — reads as pushing off the ground.
              const s = v < 0.72 ? 1 : -1;
              gx = 0.22 * k;
              gz = -0.42 * k * s;
              const plant = -0.85 * k, knee = -1.15 * k;
              // real KNEE bend (rig.low): the forward leg's knee folds as the
              // foot plants ahead to push off; the rear leg's knee folds DEEP —
              // it's the one still down, planted, taking the weight — so the
              // pose actually reads "one knee planted, push up", not a stiff-leg
              // hinge at the hip alone.
              const kneeFwd = 1.0 * k, kneePlant = 1.35 * k;
              // CLAMP-AND-TRACK (see the sit-up branch above for why): compute
              // the final knee value, clamp to >=0, store the delta actually
              // applied so next frame's back-out stays exact.
              if (s > 0) {
                if (parts.ra) { parts.ra.rotation.x += plant; r.raOff += plant; }
                if (parts.ll) { parts.ll.rotation.x += knee; r.llOff += knee; }
                if (low && low.ll) { const b0 = low.ll.rotation.x, w = Math.max(0, b0 + kneeFwd); r.lowLlOff += w - b0; low.ll.rotation.x = w; }
                if (low && low.rl) { const b0 = low.rl.rotation.x, w = Math.max(0, b0 + kneePlant); r.lowRlOff += w - b0; low.rl.rotation.x = w; }
              } else {
                if (parts.la) { parts.la.rotation.x += plant; r.laOff += plant; }
                if (parts.rl) { parts.rl.rotation.x += knee; r.rlOff += knee; }
                if (low && low.rl) { const b0 = low.rl.rotation.x, w = Math.max(0, b0 + kneeFwd); r.lowRlOff += w - b0; low.rl.rotation.x = w; }
                if (low && low.ll) { const b0 = low.ll.rotation.x, w = Math.max(0, b0 + kneePlant); r.lowLlOff += w - b0; low.ll.rotation.x = w; }
              }
              if (neck) r.nkOff += 0.3 * k;
            }
            body.rotation.x += gx; body.rotation.z += gz;
            r.gbx = gx; r.gbz = gz;
          } else if (r.gbx || r.gbz || r.llOff || r.rlOff || r.lowLlOff || r.lowRlOff) {
            // animChar's assign wiped any residual the moment it resumed — just
            // forget the stores (subtracting would dent the fresh base instead).
            // This MUST also forget the leg offsets (hip llOff/rlOff and the
            // real-knee lowLlOff/lowRlOff): the top-of-frame back-out already
            // undid last frame's write once this frame (rising just went
            // false), but nothing re-adds a fresh one — leaving the stale
            // value sitting in the record would make NEXT frame's back-out
            // subtract an offset that was never re-applied, dragging the knee
            // negative (breaking the knee>=0 convention) for a few frames.
            r.gbx = 0; r.gbz = 0;
            r.llOff = 0; r.rlOff = 0; r.lowLlOff = 0; r.lowRlOff = 0;
          }
        }

        // apply the combined body offset on top of animChar's fresh base
        if (body && bodyOff) body.rotation.x += bodyOff;
        // Directional extras land the same way: roll rides animChar's
        // rotation.z assign; yaw + neck are damped channels, already backed
        // out at the top. Escape only populated these from the impact beat.
        if (isCity || isJail) {
          if (body && bodyRoll) body.rotation.z += bodyRoll;
          if (body && r.byOff) body.rotation.y += r.byOff;
          if (neck && r.nkOff) neck.rotation.x += r.nkOff;
          if (neck && r.hyOff) neck.rotation.y += r.hyOff;
        }


        // ---- LOW-JOINT (knee/elbow) CONVENTION CLAMP ----
        // Every reaction layer above that touches rig.low (get-up knee-bend,
        // stagger knee-dip) is additive on top of a channel animChar ALSO
        // damps toward its own (separately clamped) target — the exact
        // feedback that made the guard-arm damp-to-target decay to 0 (see
        // that fix's comment) can, in the other direction, transiently
        // overshoot PAST 0 for a few frames right as a timed pose (get-up,
        // a stagger dip) ends. Rather than chase that transient in every
        // layer, enforce the rig's hard physical convention here ONCE, as a
        // final guarantee independent of any one layer's math — cheap, and
        // correct for jail AND city (the convention isn't isCity-specific):
        //   KNEE (low.ll/low.rl) folds BACKWARD only → rotation.x >= 0
        //   ELBOW (low.la/low.ra) folds FORWARD only  → rotation.x <= 0
        if (low) {
          if (low.ll && low.ll.rotation.x < 0) low.ll.rotation.x = 0;
          if (low.rl && low.rl.rotation.x < 0) low.rl.rotation.x = 0;
          if (low.la && low.la.rotation.x > 0) low.la.rotation.x = 0;
          if (low.ra && low.ra.rotation.x > 0) low.ra.rotation.x = 0;
        }

        // ---- BODY-PITCH SAFETY CLAMP (root-cause fix for the "walk folds the
        //      torso ~90°" bug) ----
        // Every CITY pose layer above adds to body.rotation.x INDEPENDENTLY and
        // none knew about the others, so on a busy frame they could sum without
        // bound — a fleeing/cowering ped that also takes a round stacks animChar's
        // lean + cower (0.4) + stagger forward pitch (≤0.6) + flinch (≤0.45) +
        // wound-clutch (0.18) and folds the upper body nearly flat mid-stride (the
        // owner-filmed "weirdly bent" walk). Each layer is legitimate in isolation;
        // only their unclamped SUM is wrong. Cap the final upper-body pitch to a
        // deep-but-human range so the heaviest flinch still reads as a person
        // reeling, never a 90° fold. This sits AFTER the get-up writes (≤0.35) and
        // bodyOff, so it bounds every contributor without changing any of them.
        //   CITY-ONLY (isCity): the jail/survival passes never stack the city fight
        //   layers — their only body-pitch sources are recoil + cower (max ~1.07,
        //   reached only when shot mid-cower) — and those modes must stay byte-
        //   identical, so the clamp must not touch them.
        //   LIVE, UPRIGHT rigs only: laid-out / mid-get-up bodies pitch via
        //   group.rotation (clamped via its own k) and animChar is skipped for them.
        //   The `flat` gate (computed above for the city pose block) excludes
        //   knocked-down and mid-get-up frames, where body.rotation.x/z carry the
        //   get-up branch's OWN backed-out writes (r.gbx) — clamping there would
        //   desync that back-out. On an upright walker both channels are freshly
        //   ASSIGNED by animChar, so the clamp is purely a ceiling with no feedback.
        const upright = (isCity || isJail) && body && !down &&
          !(pp && (pp.air || pp.down > 0)) && Math.abs(a.group.rotation.x) <= 0.05;
        if (upright) {
          // Prison has one compact impact layer and a raised carried tool; keep
          // its upper body tighter so the hand never collapses into the face.
          const MAX_FWD = isJail ? 0.52 : 0.95;
          const MAX_BACK = isJail ? -0.46 : -0.7;
          if (body.rotation.x > MAX_FWD) body.rotation.x = MAX_FWD;
          else if (body.rotation.x < MAX_BACK) body.rotation.x = MAX_BACK;
          // side-keel (roll) sums the same independent layers (stagger + flinch +
          // daze) — bound it too so a busy frame can't tip the torso flat sideways.
          // SAFE to clamp here: animChar ASSIGNS body.rotation.z (= ch.sway) fresh
          // every frame, so a clamp can't feed back. (body.rotation.y / yaw is a
          // DAMPED, backed-out channel — clamping it post-add would desync r.byOff,
          // so it is deliberately left to its own already-modest sum.)
          const ROLL = isJail ? 0.42 : 0.6;
          if (body.rotation.z > ROLL) body.rotation.z = ROLL;
          else if (body.rotation.z < -ROLL) body.rotation.z = -ROLL;
        }
        /* ---- RE-SOLVE THE HIP SOCKET (must NOT ride the `upright` gate) ----
           OWNER BUG: "when NPCs are sprinting sometimes the top of their legs
           shows, as if the torso came a couple of inches loose in front of the
           legs." That is character.js's foot-origin torso group, exactly as the
           comment at character.js:2437 describes it: `ch.body` is a SIBLING of
           the leg groups with its origin at the FEET, so every radian of
           body.rotation.x slides the pelvis hipY·sin(θ) ≈ 0.95·sin(θ) forward
           unless lockCharacterHips converts it into a rotation about the shared
           hip socket. The pelvis box overlaps the thigh caps by only 0.07 model
           units (pelvisD 0.48 vs legW 0.34), so ~0.07 rad — FOUR DEGREES — of
           uncompensated pitch is all it takes to uncover them.
           The lock used to live inside the clamp's `if (upright)`, which is the
           precise inverse of where it was needed: `upright` is ~!CBZ.body.busy(),
           so it EXCLUDED every flung / knocked-down / mid-get-up body — and those
           are exactly the bodies animChar is skipped for (city/peds.js's
           `body.busy` continue), i.e. the ones whose torso pitch nothing else
           re-solves. bodyOff itself is applied unconditionally at the `+=` above
           (COWER_LEAN 0.4 fires on state==="flee", which IS the ped sprint state,
           and RECOIL peaks at 0.55), so the hunch landed on the rig with the hip
           compensation still solved for the previous, smaller angle.
           Safe outside the gate where the clamp is not: lockCharacterHips writes
           only body.POSITION, never a rotation, and is delta-tracked (_hipComp*),
           so it cannot feed back into a damped channel or desync the get-up
           branch's r.gbx back-out the way a rotation clamp would. */
        if (body && CBZ.lockCharacterHips) {
          CBZ.lockCharacterHips(a.char || (a.isPlayer ? CBZ.playerChar : null));
        }

        // ---- FLASH RETIRED (physics-only doctrine) ----
        // A hit never writes head color or emissive, so there is nothing to fade
        // back. The skinTone ground-truth safety runs from trigger()/run-reset
        // via restoreHead(); r.flash is never armed.
      }
    }
  }

  // ============================================================
  //  PUBLIC: CBZ.reactPunch(target, opts) — a melee blow connected with his
  //  head. The reaction itself is the rig's (CBZ.verbs.react → entities/
  //  meleeposes.js: a straight drives the head back along the line, a hook
  //  turns it away from the fist, an uppercut lifts the chin); this stays as
  //  the entry point for callers that land a blow without CBZ.verbs.strike.
  //    opts.kind   : "jab" | "cross" | "hook" | "upper" (default "cross")
  //    opts.heavy  : a heavy/finisher/counter blow — snaps harder and, in the
  //                  city, adds a beat of wound-clutch daze.
  //    opts.fromX/fromZ : the ATTACKER's world position.
  // ============================================================
  const _rpDir = { x: 0, z: 1 };
  function reactPunch(target, opts) {
    if (!target || !target.group) return;
    opts = opts || {};
    const heavy = !!opts.heavy;
    let ls = 0;
    if (opts.fromX != null && opts.fromZ != null) {
      const gx = target.group.position.x, gz = target.group.position.z;
      let dx = gx - opts.fromX, dz = gz - opts.fromZ;
      const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      _rpDir.x = dx; _rpDir.z = dz;
      const ry = target.group.rotation.y || 0;
      ls = Math.cos(ry) * dx - Math.sin(ry) * dz;
    } else { _rpDir.x = -Math.sin(target.group.rotation.y || 0); _rpDir.z = -Math.cos(target.group.rotation.y || 0); }
    if (CBZ.verbs && CBZ.verbs.react) {
      CBZ.verbs.react(target, { zone: "jaw", kind: opts.kind || "cross", dir: _rpDir, power: heavy ? 0.85 : 0.55 });
    }
    // a heavy punch to the head leaves them clutching it for a beat before
    // recovering — the wound-clutch pose (city only, see the header note)
    if (heavy && CBZ.game && CBZ.game.mode === "city" && !target.dead) {
      const r = rec(target);
      r.clutchSide = ls >= 0 ? -1 : 1;
      r.clutchT = CLUTCH_DUR;
      r.clutchAmp = 0.75;
    }
  }
  CBZ.reactPunch = reactPunch;

  /* CBZ.npcStare(actor, secs, at) — make somebody LOOK at you.
     The replacement for the floating "!" that used to hang over the head of
     anyone who noticed you. One line at a call site, degrade-safe (a build
     without this file just does nothing), and it costs no new state beyond a
     timer: the head-track above does the rest. `at` defaults to the player. */
  CBZ.npcStare = function (actor, secs, at) {
    if (!actor) return;
    actor.stareT = Math.max(actor.stareT || 0, secs || 1.6);
    actor.stareAvert = false;
    if (at) actor.stareAt = at;
  };

  /* CBZ.npcAvert(actor, secs, at) — make somebody NOT look at you: head
     turned off you with a sidelong glance every couple of seconds. The
     replacement for the "!" disc that hung over a man who had told on you. */
  CBZ.npcAvert = function (actor, secs, at) {
    if (!actor) return;
    actor.stareT = Math.max(actor.stareT || 0, secs || 1.6);
    actor.stareAvert = true;
    if (at) actor.stareAt = at;
  };

  /* CBZ.npcGuardPockets(actor, secs) — his hand clamps over his pocket and
     his body turns that side off you. The mark's answer to a hand he has
     already felt once; economy.js's stealOdds reads pocketGuardT (a hand on
     the pocket is a harder mark). He watches your hands while he does it. */
  CBZ.npcGuardPockets = function (actor, secs) {
    if (!actor) return;
    actor.pocketGuardT = Math.max(actor.pocketGuardT || 0, secs || 3);
    CBZ.npcStare(actor, Math.min(1.2, secs || 3));
  };

  /* CBZ.npcStepBack(actor, from, speed) — one step off `from` (default the
     player) through the shared _phys knockback slide the jail passes above
     already integrate. Rate-limited per actor so a held state re-arming it
     every frame reads as one step, not a moonwalk. */
  CBZ.npcStepBack = function (actor, from, speed) {
    if (!actor || !actor.group || actor.dead || (actor.ko || 0) > 0) return;
    const now = CBZ.now || 0;
    if (now - (actor._stepBackAt || -1e9) < 1400) return;
    actor._stepBackAt = now;
    const me = actor.group.position;
    const src = from || CBZ.player;
    const fp = src && (src.pos || (src.group && src.group.position));
    if (!fp) return;
    let dx = me.x - fp.x, dz = me.z - fp.z;
    const d = Math.hypot(dx, dz) || 1e-4;
    dx /= d; dz /= d;
    const ph = actor._phys || (actor._phys = { kx: 0, kz: 0 });
    const v = speed || STEP_BACK_SPEED;
    ph.kx = (ph.kx || 0) + dx * v; ph.kz = (ph.kz || 0) + dz * v;
  };

  /* LAST FRAME'S OFFSETS COME OUT BEFORE HE IS ANIMATED, NOT AFTER. animChar
     eases every joint from where it finds it. It found the arm up in the cower,
     brought it a fifth of the way home, and then the WHOLE cower was subtracted
     from that: a fifth too much, every frame, on a base nobody could see. The
     cower hid it for as long as it lasted; the frame it let go, his arms were
     wherever that had got to (two and three radians away). */
  function takeOut(a, r) {
    const ch = a.char || (a.isPlayer ? CBZ.playerChar : null);
    if (ch) {
      const P = ch.parts, L = ch.low, N = ch.neck, B = ch.body;
      if (P) {
        if (P.la && r.laOff) P.la.rotation.x -= r.laOff;
        if (P.ra && r.raOff) P.ra.rotation.x -= r.raOff;
        if (P.ll && r.llOff) P.ll.rotation.x -= r.llOff;
        if (P.rl && r.rlOff) P.rl.rotation.x -= r.rlOff;
      }
      if (L) {
        if (L.la && r.lowLaOff) L.la.rotation.x -= r.lowLaOff;
        if (L.ra && r.lowRaOff) L.ra.rotation.x -= r.lowRaOff;
        if (L.ll && r.lowLlOff) L.ll.rotation.x -= r.lowLlOff;
        if (L.rl && r.lowRlOff) L.rl.rotation.x -= r.lowRlOff;
      }
      if (N && r.nkOff) N.rotation.x -= r.nkOff;
      if (N && r.hyOff) N.rotation.y -= r.hyOff;             // (aim head-track: facial backs out only its own)
      if (B && r.byOff) B.rotation.y -= r.byOff;
    }
    r.laOff = r.raOff = r.llOff = r.rlOff = r.lowLaOff = r.lowRaOff = r.lowLlOff = r.lowRlOff = r.nkOff = r.hyOff = r.byOff = 0;
  }
  CBZ.onUpdate(6, function () { if (CBZ.game) R.forEach(function (r, a) { takeOut(a, r); }); });

  // LATE (89): after animChar (20/22) and facial.js (88) have posed the
  // rig this frame, so our additive offsets sit on a fresh base.
  CBZ.onUpdate(89, update);

  /* HE LOOKS BACK. Whoever runs from somebody throws his head round over a shoulder every
     few seconds, half a second, and runs on; one side, then the other. -1..1 */
  function lookBack(seed, r) {
    if (r.lbS == null) r.lbS = Math.abs(Math.sin(seed * 91.7 + 1.3)) * 3;
    const T = 3.1 + (r.lbS % 1) * 1.4, u = ((CBZ.now || 0) / 1000 + r.lbS) / T, f = (u - Math.floor(u)) * T;
    if (f > 0.85) return 0;
    const k = f < 0.22 ? f / 0.22 : f < 0.5 ? 1 : 1 - (f - 0.5) / 0.35;
    return k * k * (3 - 2 * k) * (Math.floor(u) & 1 ? 1 : -1);
  }
  // you too, with the lights or the law on you and your legs going (third person; the lens is yours in first)
  const ME = { h: 0, b: 0, nk: null, lbS: null, k: 0 };
  CBZ.onUpdate(6.01, function () { if (ME.nk) { ME.nk.rotation.y -= ME.h; ME.bd.rotation.y -= ME.b; ME.h = ME.b = 0; ME.nk = null; } });
  CBZ.onUpdate(89.1, function (dt) {
    const ch = CBZ.playerChar, P = CBZ.player, g = CBZ.game, nk = ch && ch.neck, bd = ch && ch.body;
    if (!nk || !bd || !P || !g) return;
    const after = g.mode === "escape" ? !!(g.alarm || (g.heat || 0) > 45) : (g.wanted || 0) > 0;
    const runs = after && (P.speed || 0) > 4 && P.grounded !== false && !P.driving && !P.dead && !P.crouch && !P.prone && !ch.sitting && !ch.traversePose && !ch.airPose && !ch.landPose && !ch.cuffed && !ch.riding && !(CBZ.playerArmed && CBZ.playerArmed()) && !(CBZ.fpsActive && CBZ.fpsActive());
    ME.k = Math.max(0, Math.min(1, ME.k + (runs ? dt * 3 : -dt * 6))); if (!(ME.k > 0)) return;
    const l = lookBack(0.4, ME) * ME.k; if (!l) return;
    ME.nk = nk; ME.bd = bd; ME.h = 1.05 * l; ME.b = 0.26 * l; nk.rotation.y += ME.h; bd.rotation.y += ME.b;
  });
})();
