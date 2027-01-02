/* ============================================================
   systems/vitals.js — CBZ.vitals: ONE BODY THAT CAN BE HURT, IN EVERY GAME.

   Owner (2026-09-28): "I punch a guy and I'm just punching him and then
   eventually he knocks over and he's just dead and there's a hole in his back
   as if he got shot. ... fighting is dumb. There's no knocking out. There's no
   bleeding versus bleeding out. There's no bandaging."

   Every game used to keep one number, hp, and a fist, a knife and a rifle all
   subtracted from it, so the only thing a beating could end in was a death.
   A body is not one number. This file keeps three, per person:

     · DAZE (blunt trauma to the head). Fists, kicks, a baton, a headbutt.
       A clean shot to the jaw is worth far more than one to the arms or the
       gut; it decays slowly, so a man already rocked goes out on the next
       good one. Past the line he is KNOCKED OUT: he collapses in his own rig
       (bodyfall / the keyed fall), lies there breathing for a real 12-30 s,
       and comes to GROGGY (he stumbles for a while). A punch leaves no hole;
       a hard one to the face can SPLIT it (a lip, the nose, a brow; a stick
       the scalp): a small bleed that drips and clots (lacerate). Fists kill
       only one way: keep beating a man who is already out, for a long time
       (BRAIN).

     · BLOOD (0..1 of his volume). A bullet or a blade opens a BLEED whose rate
       depends on where it went in (a thigh artery empties a man in under a
       minute, a graze on the arm clots on its own). Blood drains; below 85%
       he is weak and slow (the player sees the red rim and hears his heart), below ~62% he collapses
       unconscious, below ~48% he is dead of it. Only a truly lethal hit kills
       at once: the head, the heart, a body riddled with rounds.

     · BANDAGES. A bleed can be wrapped (self, or someone kneeling over you):
       a few seconds of hands on the wound, interrupted if you are hit, and a
       real gauze wrap appears on that limb and the bleed all but stops. The
       player needs a roll (a real item found in the world); an NPC who is
       safe tears his shirt and does it himself, slower and worse.

   Every bleed is a wound in gore.js (CBZ.goreWound), which moves its blood
   out of the body (drops, the pool under it): this file
   keeps the volume and the flow, gore.js keeps where it goes.

   Corpses keep taking it: every round or stab into a dead man is another
   hole (wounds.js) and another ooze into the pool under it.

   API (CBZ.vitals):
     state(a)        -> "ok" | "down" | "ko" | "tased" | "dead"
                        down = conscious but on the floor (critically hurt)
     cuffable(a)     -> true when he cannot fight you off (down / ko / tased)
     incapacitated(a)-> same test, named for the AI
     blood(a) 0..1 · bleedRate(a) (fraction/s) · daze(a) · weak(a) 0..1
     speedMul(a)     -> movement multiplier (groggy, blood loss, a shot leg,
                        legs hurt in a fall)
     fall(a, h)      -> a landing from h metres: the leg multiplier it left
     lame(a)         -> that multiplier now (1 = sound)
     busy(a)         -> true while he is bandaging (movers hold him still)
     blunt(a, o)     -> "none" | "stagger" | "knockdown" | "ko" | "dead"
                        o = { zone: jaw|head|liver|body|legs, power 0..1,
                              weapon: fist|kick|knee|elbow|headbutt|blunt|baton,
                              heavy, by, dirX, dirZ, fall:false (caller plays
                              the fall itself), mul }
     wound(a, o)     -> { outcome: "ok"|"down"|"dead", rate }
                        o = { kind: bullet|stab|slash|blast|bite, zone, point,
                              head, cal, by, dirX, dirZ, critical (the game's hp
                              ran out: he goes down bleeding instead of dying) }
     lacerate(a, o)  -> the split it opened (or null): o = { zone, weapon,
                        hit, force: true to split for certain }
     tase(a, secs, o)· ko(a, secs, o)
     bandage(medic, patient?, o) -> bool (starts it) · cancelBandage(a)
     bandaging(a)    -> progress 0..1 or -1
     giveBandage(n)  / bandages() — the player's rolls
     kill(a, cause, o) — the one death this file hands out (routes per game)
     on(mode, hooks) — a game plugs in: { kill(a,cause,o), playerKill(cause,o),
                        playerDown(on, o), safe(a), hold(a, secs, o), rise(a),
                        rolls() -> n, useRoll(n) }
     reset(a) · peek(a) · of(a) · list
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const VT = CBZ.vitals = CBZ.vitals || {};

  /* ---- the body's numbers ---- */
  const K = {
    BLOOD_WEAK: 0.85,        // below this: weak, slow, the player sees the red rim and hears his heart
    BLOOD_COLLAPSE: 0.62,    // below this: unconscious (hemorrhagic)
    BLOOD_WAKE: 0.68,        // above this again (and not pouring): comes round
    BLOOD_DEAD: 0.48,        // below this: dead of it
    REGEN: 0.0007,           // /s once nothing is open (the body makes it back slowly)
    DAZE_DECAY: 0.03,        // /s
    DAZE_KO: 1.0,
    DAZE_SCALE: 0.26,        // power x zone x weapon x this = one blow's daze
    BRAIN_DEAD: 7.0,         // blunt damage to a man who is already out, to kill him
    KO_MIN: 12, KO_MAX: 28,  // s unconscious from a blunt KO
    GROGGY: 9,               // s stumbling after he comes to
    RIDDLED: 4.6,            // cal-weighted torso rounds inside RIDDLE_T that kill outright
    RIDDLE_T: 4,
    CRIT_BOOST: 2.2,         // a man whose hp ran out bleeds this much faster
    BAND_SELF: 4.2, BAND_OTHER: 3.4, BAND_CLOTH: 6.0,
    SAFE_T: 7,               // s since his last hit before an NPC bandages himself
    BLOOD_ML: 5000,          // a body's blood: `blood` is a fraction of this, and gore.js draws it in ml
  };
  VT.K = K;

  const ZONE_BLUNT = { jaw: 1.6, head: 1.0, neck: 1.1, liver: 0.45, body: 0.35, chest: 0.35, abdomen: 0.4, torso: 0.35, legs: 0.12, legL: 0.12, legR: 0.12, armL: 0.1, armR: 0.1 };
  const WEAPON_BLUNT = { fist: 1, jab: 1, kick: 1.3, knee: 1.25, elbow: 1.2, headbutt: 1.15, blunt: 1.8, baton: 1.7, bat: 2.0, pipe: 2.0, stomp: 1.6 };

  let clock = 0;
  VT.rng = null;           // a check may seed this; else the game's own rng
  function rng() {
    if (VT.rng) return VT.rng();
    if (CBZ.econ && CBZ.econ.rng) return CBZ.econ.rng();
    return Math.random();
  }
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  /* ---- the actor adapter ---- */
  function isPlayer(a) { return !!a && (a === CBZ.player || a.isPlayer === true); }
  function real(a) {
    if (!a) return null;
    if (a.isPlayer === true && CBZ.player) return CBZ.player;
    return a;
  }
  function rigOf(a) {
    if (!a) return null;
    if (isPlayer(a)) return CBZ.playerChar || null;
    return (a.char && a.char.parts) ? a.char : (a.ch && a.ch.parts) ? a.ch : null;
  }
  function posOf(a) {
    if (!a) return null;
    if (isPlayer(a)) return CBZ.player && CBZ.player.pos;
    return a.pos || (a.group && a.group.position) || null;
  }
  function deadOf(a) { return isPlayer(a) ? !!(CBZ.player && CBZ.player.dead) : !!(a && a.dead); }
  function mode() { return (CBZ.game && CBZ.game.mode) || ""; }

  const LIST = [];         // records with something going on (the tick walks these)
  VT.list = LIST;
  function peek(a) { a = real(a); return a ? a._vt || null : null; }
  function of(a) {
    a = real(a);
    if (!a) return null;
    let R = a._vt;
    // a respawned / reused man still carrying his corpse record (it went quiet
    // and left the tick before he came back): a fresh body, not a dead one
    if (R && R.dead && !deadOf(a)) { reset(a); R = null; }
    if (!R) {
      R = a._vt = {
        a, blood: 1, bleeds: [], daze: 0, brain: 0, koT: 0, koN: 0, groggyT: 0, stumbleT: 0,
        tasedT: 0, collapsed: false, critical: false, riseT: 0, critDownT: -1, colDownT: -1, colCD: 0, critUsedT: 0,
        dead: false, lastHitT: -1e9,
        riddle: 0, riddleT: 0, band: null, wraps: [], faceHits: 0, faceT: 0,
        cause: "", by: null, live: false, holdKo: false, care: 0, careT: 0,
      };
    }
    return R;
  }
  function wake(R) { if (!R.live) { R.live = true; LIST.push(R); } }
  VT.peek = peek; VT.of = of;

  /* ---- a game plugs in ---- */
  const HOOKS = {};
  VT.on = function (m, hooks) { HOOKS[m] = Object.assign(HOOKS[m] || {}, hooks || {}); return HOOKS[m]; };
  function hook(name) {
    const h = HOOKS[mode()];
    if (h && typeof h[name] === "function") return h[name];
    const s = HOOKS["*"];
    return s && typeof s[name] === "function" ? s[name] : null;
  }

  /* ============================================================
     STATE
     ============================================================ */
  function state(a) {
    a = real(a);
    if (!a) return "ok";
    if (deadOf(a)) return "dead";
    const R = a._vt;
    if (R && !R.dead) {
      if (R.koT > 0 || R.collapsed) return "ko";
      if (R.tasedT > 0) return "tased";
      if (R.critical) return "down";
    }
    // what the games already say, for a man this file never touched
    if (isPlayer(a)) {
      if (CBZ.playerDowned && CBZ.playerDowned()) return "down";
      const cs = CBZ.player && CBZ.player.captureState;
      if (cs === "tased") return "tased";
      if (cs === "downed") return "down";
      return "ok";
    }
    if (a.tasedT > 0) return "tased";
    if (a.ko > 0) return "down";
    const ch = rigOf(a);
    if (ch && ch.fall && ch.fall.on && ch.fall.phase !== "getup") return "down";
    return "ok";
  }
  VT.state = state;
  VT.cuffable = function (a) { const s = state(a); return s === "down" || s === "ko" || s === "tased"; };
  VT.incapacitated = VT.cuffable;
  VT.conscious = function (a) { const s = state(a); return s !== "ko" && s !== "dead"; };
  VT.blood = function (a) { const R = peek(a); return R ? R.blood : 1; };
  VT.daze = function (a) { const R = peek(a); return R ? R.daze : 0; };
  function rateOf(R) {
    let r = 0;
    for (let i = 0; i < R.bleeds.length; i++) { const b = R.bleeds[i]; r += b.rate * (1 - b.band); }
    return r;
  }
  VT.bleedRate = function (a) { const R = peek(a); return R ? rateOf(R) : 0; };
  VT.bleeding = function (a) { const R = peek(a); return !!R && rateOf(R) > 0.0003; };
  VT.unbandaged = function (a) {
    const R = peek(a); if (!R) return 0;
    let n = 0; for (let i = 0; i < R.bleeds.length; i++) if (R.bleeds[i].band < 0.5 && R.bleeds[i].rate > 0.0006) n++;
    return n;
  };
  // 0 fine .. 1 at the edge of collapse
  function weak(R) {
    if (!R) return 0;
    let w = clamp01((K.BLOOD_WEAK - R.blood) / (K.BLOOD_WEAK - K.BLOOD_COLLAPSE));
    if (R.groggyT > 0) w = Math.max(w, 0.55 * clamp01(R.groggyT / K.GROGGY) + 0.25);
    return w;
  }
  VT.weak = function (a) { return weak(peek(a)); };
  /* ---- THE LEGS after a fall (systems/capture.js CBZ.prisonFallLand): a
     turned ankle for a minute, a broken one or broken legs for the run.
     Nothing to tick: the record carries its own end on this file's clock.
     A splint (VT.dress: Doc Mercer, the infirmary) takes the worst of it. */
  function legMul(R) {
    if (!R || !R.leg) return 1;
    if (clock > R.leg.until) { R.leg = null; return 1; }
    return R.leg.mul;
  }
  VT.fall = function (a, h) {
    a = real(a); if (!a || deadOf(a) || !(h > 2.8)) return 1;
    const R = of(a);
    const mul = h < 4.5 ? 0.8 : h < 8 ? 0.6 : 0.45;
    const until = h < 4.5 ? clock + 60 : Infinity;
    if (!R.leg || mul < R.leg.mul) R.leg = { mul: mul, until: until, splint: false };
    else R.leg.until = Math.max(R.leg.until, until);
    R.lastHitT = clock;
    wake(R);
    return R.leg.mul;
  };
  VT.lame = function (a) { return legMul(peek(a)); };
  VT.speedMul = function (a) {
    // the player near the end of his hp is slow on his feet too (the stagger
    // is sight() below): 1 at 40% hp down to 0.65 at the edge
    const you = isPlayer(a), hm = you ? 1 - 0.35 * hpLow() : 1;
    // you go no faster than the limp you are seen with (animChar limpSpeedMul: a bad
    // landing, a shot leg). The crowd's is on its orders already (peds.js); yours was
    // drawn and nothing else: he dragged the leg at a full run.
    const limp = you && CBZ.playerChar && CBZ.playerChar.legHurt ? 1 - 0.5 * Math.min(1, CBZ.playerChar.legHurt.sev) : 1;
    const R = peek(a); if (!R) return Math.min(hm, limp);
    if (R.band && R.band.medic === R.a) return 0.25;
    let m = (1 - 0.45 * weak(R)) * legMul(R) * hm;
    let legs = false, trunk = false;
    for (let i = 0; i < R.bleeds.length; i++) {
      const b = R.bleeds[i];
      if (b.band >= 0.5 || b.dead) continue;
      if (!legs && (b.zone === "legL" || b.zone === "legR")) { m *= 0.78; legs = true; }
      // bent over a hole in the gut or the chest he cannot open his stride
      else if (!trunk && (b.zone === "abdomen" || b.zone === "chest") && b.rate > 0.003) { m *= 0.85; trunk = true; }
    }
    return Math.min(m, limp);
  };
  VT.busy = function (a) { const R = peek(a); return !!(R && R.band && R.band.medic === R.a); };

  /* ============================================================
     PUTTING HIM DOWN / GETTING HIM UP (per game through the hooks, a
     generic rig fall otherwise)
     ============================================================ */
  function koMode() { const m = mode(); return m === "city" || m === "escape"; }
  function fallDown(a, secs, o, conscious) {
    o = o || {};
    if (isPlayer(a)) {
      const h = hook("playerDown");
      const pSecs = mode() === "escape" ? secs : Math.min(secs || 2.5, 4.0);
      if (h) { try { h(true, { secs: pSecs, cause: o.cause || "", conscious: !!conscious, by: o.by || null }); } catch (e) { /* game hook */ } }
      else if (CBZ.player) CBZ.player.stun = Math.max(CBZ.player.stun || 0, Math.min(pSecs, 3));
      return;
    }
    /* IN A SEAT HE HAS NO FLOOR. The fall is made for a man on his feet: it put a driver's
       legs out from under him and pushed his root along the road, and his root hangs in
       the car. In a car he sinks where he sits (vehicles.js carSeatDown, npclife.js). */
    if (koMode() && (a._npcAttached || a.inCar)) {
      if (CBZ.carSeatDown && CBZ.carSeatDown(a, secs, o)) return;
      if (a._npcAttached) { a.ko = Math.max(a.ko || 0, secs); return; }
    }
    const hh = hook("hold");
    if (hh) { try { if (hh(a, secs, o) !== false) return; } catch (e) { /* game hook */ } }
    if (o.fall === false) { if (koMode()) a.ko = Math.max(a.ko || 0, secs); return; }
    const V = CBZ.verbs;
    let dir = null;
    if (o.dirX != null || o.dirZ != null) {
      const l = Math.hypot(o.dirX || 0, o.dirZ || 0);
      if (l > 1e-6) dir = { x: o.dirX / l, z: o.dirZ / l };
    }
    const ch = rigOf(a);
    // on a knee (a leg shot, the liver) is not on the floor: he goes on over
    const already = ch && ch.fall && ch.fall.on && ch.fall.phase !== "getup" &&
      ch.fall.variant !== "kneel" && ch.fall.variant !== "liver";
    if (already) {
      // already on the floor: keep him there this long
      if (ch.fall) { ch.fall.dur = Math.max(ch.fall.dur || 0, secs); }
      if (koMode()) a.ko = Math.max(a.ko || 0, secs + 1.2);
      return;
    }
    let ok = false;
    if (V && V.knockdown) {
      try { ok = !!V.knockdown(a, { dir, tased: o.tased || 0, speed: o.speed || 0, ko: !conscious, dur: secs, power: o.power != null ? o.power : 0.7, noKo: !koMode() }); } catch (e) { ok = false; }
    }
    if (!ok && koMode()) a.ko = Math.max(a.ko || 0, secs);
  }
  function getUp(a) {
    // the player comes round through the tick's one playerDown(false) call
    if (isPlayer(a)) return;
    // the game that laid him down through hold() lets him up the same way
    if (a._npcAttached) { a.ko = 0; return; }      // (he sits up: npclife.js)
    const hr = hook("rise");
    if (hr) { try { if (hr(a) !== false) return; } catch (e) { /* game hook */ } }
    const V = CBZ.verbs;
    if (V && V.getUp) { try { V.getUp(a); } catch (e) { /* no rig */ } }
  }

  /* ============================================================
     DEATH — the one route out
     ============================================================ */
  function kill(a, cause, o) {
    a = real(a);
    if (!a || deadOf(a)) return false;
    o = o || {};
    const R = of(a);
    R.cause = cause || R.cause || "";
    if (isPlayer(a)) {
      const h = hook("playerKill");
      if (h) { try { h(R.cause, o); } catch (e) { /* game hook */ } }
      else if (mode() === "city" && CBZ.cityKillPlayer) CBZ.cityKillPlayer(R.cause || "bled out", { fromX: o.fromX, fromZ: o.fromZ });
      else if (CBZ.player) { CBZ.player.hp = 0; CBZ.player.dead = true; }
    } else {
      const h = hook("kill");
      let done = false;
      if (h) { try { done = h(a, R.cause, o) !== false; } catch (e) { done = false; } }
      if (!done) {
        const melee = o.melee || (R.cause === "beaten" || R.cause === "beaten to death" ? "blunt" : R.cause === "stabbed" ? "blade" : null);
        if (mode() === "city" && CBZ.cityKillPed && !a.isCop) CBZ.cityKillPed(a, { fromX: o.fromX, fromZ: o.fromZ, force: o.force != null ? o.force : 2 }, R.cause || "bled out");
        else if (CBZ.aiKill) CBZ.aiKill(a, o.by || null, { noKnock: true, cause: R.cause, melee, quiet: !!o.quiet });
        else { a.dead = true; a.hp = 0; a.ko = 0; }
      }
    }
    if (deadOf(a)) { died(R); R.dead = true; R.koT = 0; R.collapsed = false; R.critical = false; R.band = null; wake(R); }
    return deadOf(a);
  }
  VT.kill = kill;

  /* ============================================================
     BLUNT — the fist, the boot, the baton
     ============================================================ */
  const _bo = {};
  VT.blunt = function (a, o) {
    a = real(a);
    o = o || _bo;
    if (!a) return "none";
    const R = of(a);
    if (deadOf(a)) return "dead";
    const zone = o.zone || "head";
    const zm = ZONE_BLUNT[zone] != null ? ZONE_BLUNT[zone] : 0.5;
    const wm = WEAPON_BLUNT[o.weapon || "fist"] || 1;
    const tough = a.ratings && a.ratings.toughness > 0 ? 0.8 + a.ratings.toughness / 250 : 1;
    const pl = isPlayer(a);
    const power = o.power != null ? o.power : 0.6;
    let hit = power * zm * wm * K.DAZE_SCALE * (o.heavy ? 1.25 : 1) * (o.mul != null ? o.mul : 1) / tough;
    if (pl) hit *= 0.55; // player stays on their feet through ordinary brawls instead of dropping in 2 punches
    R.lastHitT = R.fistT = clock;
    if (o.by) R.by = o.by;
    if (R.band) cancel(R);
    wake(R);
    // the face may split (a small bleed: VT.lacerate); nothing else opens
    lacerate(a, R, zone, o.weapon || "fist", hit);
    // HE IS ALREADY OUT: every blow now is damage to a man who cannot defend
    // himself. That is the only way fists kill, and it takes a long time.
    if (R.koT > 0 || R.collapsed || R.critical) {
      R.brain += hit * (pl ? 0.9 : 1.6) + (zone === "head" || zone === "jaw" ? 0.08 : 0.02);
      // NPCs stay out longer when beaten on the ground; NEVER endlessly reset the player's KO timer to 8s
      if (R.koT > 0 && !pl) R.koT = Math.max(R.koT, 8);
      if (R.brain >= K.BRAIN_DEAD) { kill(a, "beaten to death", { by: o.by, melee: "blunt", fromX: o.fromX, fromZ: o.fromZ }); return "dead"; }
      return "ko";
    }
    R.brain += hit * 0.06;
    R.daze += hit;
    if (R.groggyT > 0 && !pl) R.daze += hit * 0.3;          // an NPC still groggy goes back out easily
    if (pl && CBZ.player && (CBZ.player._kdGrace || 0) > 0) {
      R.daze = Math.min(R.daze, 0.85);
      return hit >= 0.22 ? "stagger" : "none";
    }
    const head = zone === "jaw" || zone === "head" || zone === "neck";
    let out = false;
    if (R.daze >= K.DAZE_KO) out = true;
    else if (head && hit >= (pl ? 0.32 : 0.25)) {
      const p = clamp01((R.daze - (pl ? 0.78 : 0.5)) * 1.5) * (zone === "jaw" ? 1 : 0.6);
      if (rng() < p) out = true;
    }
    if (out) {
      const secs = pl
        ? (2.2 + rng() * 1.3)                               // playable KO recovery for the player (2.2-3.5 s)
        : (K.KO_MIN + rng() * (K.KO_MAX - K.KO_MIN)) * (1 + 0.35 * Math.min(3, R.koN));
      goKo(a, R, secs, o);
      return "ko";
    }
    // a heavy one on a man already rocked puts him on the floor for a count
    if (hit >= (pl ? 0.32 : 0.28) && R.daze >= (pl ? 0.78 : 0.62) && (o.heavy || zone === "jaw")) return "knockdown";
    if (hit >= 0.22) return "stagger";
    return "none";
  };
  /* ---- A BLOW THAT SPLITS THE SKIN (VT.lacerate) ----
     Skin over bone splits under a hard enough blow: the lip against the
     teeth, the bridge of the nose, the brow ridge, the scalp under a stick.
     A blow to the body, the arms or the legs splits nothing outside. The
     chance grows with how hard it landed (`hit`, this file's daze units) and
     with how worked over that face already is (swollen skin splits easier:
     faceHits, fading over a couple of minutes); the flow is small and clots
     on its own: drops a second, not a spray. A split that is already there
     opens up again instead of splitting twice. The bleed sits on the head
     mesh at the site (character.js's head is a 0.6 m box about its origin,
     the face toward +z), so gore.js bleeds it from there and it runs to the
     chin.
       site    from              flow ml/s    clots (tau s)
       lip     jaw               0.04-0.12    70
       nose    jaw / head        0.08-0.25    100
       brow    head              0.08-0.30    80
       scalp   head, a stick     0.30-1.20    150 (the scalp bleeds freely) */
  const LAC = {
    lip:   { at: [0.03, -0.17, 0.29], n: [0, -0.2, 1], ml: [0.04, 0.12], tau: 70 },
    nose:  { at: [0, -0.06, 0.32], n: [0, -0.3, 1], ml: [0.08, 0.25], tau: 100 },
    brow:  { at: [0.11, 0.10, 0.27], n: [0.35, 0.2, 0.9], ml: [0.08, 0.3], tau: 80 },
    scalp: { at: [0.08, 0.27, 0.06], n: [0.2, 1, 0.2], ml: [0.3, 1.2], tau: 150 },
  };
  const STICK = { baton: 1, blunt: 1, bat: 1, pipe: 1 };
  function lacerate(a, R, zone, weapon, hit) {
    if (zone !== "jaw" && zone !== "head") return null;
    // the swelling: recent blows to this face
    R.faceHits = R.faceHits * Math.exp(-(clock - R.faceT) / 120) + 1; R.faceT = clock;
    const stick = !!STICK[weapon];
    const thr = stick ? 0.12 : 0.14;
    const p = Math.min(stick ? 0.75 : 0.45, Math.max(0, (hit - thr) * (stick ? 2.6 : 1.4)) + 0.05 * Math.min(6, R.faceHits - 1));
    if (!(rng() < p)) return null;
    const site = stick && zone === "head" ? "scalp" : zone === "jaw" ? (rng() < 0.6 ? "lip" : "nose") : (rng() < 0.7 ? "brow" : "nose");
    const L = LAC[site];
    for (let i = 0; i < R.bleeds.length; i++) {
      const b = R.bleeds[i];
      if (b.kind === "lac" && b.site === site) { b.rate = Math.max(b.rate, b.rate0) * 1.25; b.rate0 = b.rate; b.tau = L.tau; return b; }
    }
    const ml = L.ml[0] + (L.ml[1] - L.ml[0]) * clamp01((hit - thr) * 3 + rng() * 0.3);
    const ch = rigOf(a), head = ch ? (ch.head || null) : null;
    const b = { zone: "head", kind: "lac", site, rate: ml / K.BLOOD_ML, rate0: ml / K.BLOOD_ML, band: 0, t: 0,
      artery: false, tau: L.tau, obj: head, lp: null, ln: null };
    if (head && window.THREE) {
      const side = rng() < 0.5 ? -1 : 1, sx = site === "nose" ? 1 : side;
      b.lp = new window.THREE.Vector3(L.at[0] * sx, L.at[1], L.at[2]);
      b.ln = new window.THREE.Vector3(L.n[0] * sx, L.n[1], L.n[2]).normalize();
    }
    R.lastHitT = clock;
    R.bleeds.push(b);
    goreOf(R, b);
    trimBleeds(R);
    wake(R);
    return b;
  }
  // a caller (or a capture) that knows the face split: o = { zone, weapon, hit }
  VT.lacerate = function (a, o) {
    a = real(a); o = o || _bo;
    if (!a || deadOf(a)) return null;
    const R = of(a);
    const save = VT.rng;
    if (o.force) VT.rng = function () { return 0; };
    try { return lacerate(a, R, o.zone || "jaw", o.weapon || "fist", o.hit != null ? o.hit : 0.3); } finally { VT.rng = save; }
  };

  function goKo(a, R, secs, o) {
    const pl = isPlayer(a);
    R.koT = pl ? Math.min(secs, 4.0) : secs;
    R.koN++;
    R.daze = pl ? 0.2 : 0.55;
    R.groggyT = 0;
    if (R.band) cancel(R);
    wake(R);
    fallDown(a, R.koT, o, false);
  }
  VT.ko = function (a, secs, o) {
    a = real(a); if (!a || deadOf(a)) return false;
    const R = of(a);
    goKo(a, R, secs > 0 ? secs : K.KO_MIN + rng() * (K.KO_MAX - K.KO_MIN), o || _bo);
    return true;
  };
  // a blast went over him: awake, but for secs on the floor and a while after he is up nothing works as it should
  VT.shock = function (a, secs) {
    a = real(a); if (!a || deadOf(a)) return;
    const R = of(a);
    R.groggyT = Math.max(R.groggyT, secs + K.GROGGY); R.stumbleT = secs + 1.5; wake(R);
  };
  // the taser: the legs go and the muscles lock; he is conscious, and cuffable
  VT.tase = function (a, secs, o) {
    a = real(a); if (!a || deadOf(a)) return false;
    const R = of(a);
    secs = secs > 0 ? secs : 5;
    R.tasedT = Math.max(R.tasedT, secs);
    R.lastHitT = clock;
    if (R.band) cancel(R);
    wake(R);
    if (!isPlayer(a) && !(o && o.fall === false)) {
      o = o || {};
      // which way he goes over: his own run if he was running, else the shot's; nobody said where it came from: from whoever fired it
      const p = posOf(a), q = posOf(o.by || null), vx = a._vx || 0, vz = a._vz || 0, sp = Math.hypot(vx, vz);
      let dx = o.dirX, dz = o.dirZ;
      if (dx == null && dz == null && p && q) { dx = p.x - q.x; dz = p.z - q.z; }
      if (sp > 2) { dx = vx; dz = vz; }
      // (the current stops a while before he can get up)
      fallDown(a, secs, { by: o.by || null, cause: o.cause || "taser", dirX: dx, dirZ: dz, speed: sp, power: o.power, tased: Math.max(1.6, Math.min(5, secs - 1.1)) }, true);
    }
    return true;
  };

  /* ============================================================
     PENETRATING — the round, the blade
     ============================================================ */
  // one blow's zone in this file's terms, from any caller's vocabulary
  function zoneOf(a, o) {
    if (o.head) return "head";
    let z = o.zone || "";
    if (z === "jaw" || z === "head") return "head";
    if (z === "neck") return "neck";
    if (z === "liver") return "abdomen";
    if (z === "legs") return rng() < 0.5 ? "legL" : "legR";
    if (z === "arms") return rng() < 0.5 ? "armL" : "armR";
    if (z === "armL" || z === "armR" || z === "legL" || z === "legR" || z === "chest" || z === "abdomen") return z;
    // "torso", "body" or nothing: the height of the hole above his feet decides
    const p = posOf(a);
    if (o.point && p && o.point.y != null) {
      const s = (rigOf(a) && rigOf(a).group && rigOf(a).group.userData && rigOf(a).group.userData.humanScale) || 0.7;
      const h = (o.point.y - (p.y || 0)) / (s / 0.7);
      if (h > 1.62) return "head";
      if (h > 1.45) return "neck";
      if (h > 1.12) return "chest";
      if (h > 0.9) return "abdomen";
      return rng() < 0.5 ? "legL" : "legR";
    }
    return rng() < 0.55 ? "chest" : "abdomen";
  }
  // bleed rate (fraction of his blood per second) and what the hole hit
  function holeOf(kind, zone, cal) {
    const c = Math.max(0.5, Math.min(2.2, cal || 1));
    const blade = kind === "stab" || kind === "slash";
    const cut = kind === "slash" ? 0.7 : 1;
    let rate = 0.004, lethal = false, artery = false;
    switch (zone) {
      case "head":
        if (kind === "bullet" || kind === "blast") { lethal = rng() > 0.1; rate = 0.004; }
        else { lethal = kind === "stab" && rng() < 0.12; rate = 0.0035; }
        break;
      case "neck":
        artery = rng() < (blade ? 0.55 : 0.6);
        rate = artery ? 0.028 : 0.008;
        lethal = kind === "bullet" && c >= 1.2 && rng() < 0.3;       // the spine
        break;
      case "chest":
        if (kind === "bullet" || kind === "blast") lethal = rng() < 0.09 * Math.min(1.6, c);   // the heart
        else if (kind === "stab") lethal = rng() < 0.05;
        rate = (blade ? 0.0065 : 0.0055 * c) * cut;
        break;
      case "abdomen":
        artery = rng() < 0.2;                                          // the liver, the aorta's branches
        rate = (artery ? 0.011 : (blade ? 0.005 : 0.0045 * c)) * cut;
        break;
      case "armL": case "armR":
        artery = rng() < (blade ? 0.16 : 0.1);
        rate = artery ? 0.009 : (blade ? 0.0026 : 0.0018 * c) * cut;
        break;
      case "legL": case "legR":
        artery = rng() < (blade ? 0.14 : 0.12);                       // the femoral
        rate = artery ? 0.012 : (blade ? 0.003 : 0.0022 * c) * cut;
        break;
      default: rate = 0.004;
    }
    if (kind === "bite") rate *= 1.4;
    return { rate, lethal, artery };
  }
  // the part of his rig nearest the hole (the wrap and the pool follow it)
  let _v3 = null;
  function partNear(ch, point, zone) {
    if (!ch || !ch.parts) return null;
    const P = ch.parts, L = ch.low || {};
    if (zone === "head" || zone === "neck") return ch.head || ch.neck || null;
    if (zone === "chest" || zone === "abdomen") return ch.body || null;
    const pick = { armL: [P.la, L.la], armR: [P.ra, L.ra], legL: [P.ll, L.ll], legR: [P.rl, L.rl] }[zone];
    if (!pick) return ch.body || null;
    const up = pick[0], lo = pick[1];
    if (!point || !lo || !up || !lo.getWorldPosition || !window.THREE) return up || lo || null;
    const V3 = _v3 || (_v3 = new window.THREE.Vector3());
    lo.getWorldPosition(V3);
    const dl = (V3.x - point.x) ** 2 + (V3.y - point.y) ** 2 + (V3.z - point.z) ** 2;
    up.getWorldPosition(V3);
    const du = (V3.x - point.x) ** 2 + (V3.y - point.y) ** 2 + (V3.z - point.z) ** 2;
    return dl < du ? lo : up;
  }
  /* A HOLE IN THE TRUNK IS IN THE TRUNK. The trunk part (ch.body) has its
     origin at the rig's FEET (the trunk itself spans hipY..the shoulders in
     its space: humancontact.js reads it the same way), so a caller that hands
     the trunk's own position as "the point" (or no point) put a belly wound
     at his soles. The hole is kept inside the span its zone names: the belly
     from the hips up a third of the way, the chest above that to the
     shoulders, and inside the torso's width and depth. */
  function trunkPoint(ch, b, zone) {
    if (!ch || b.obj !== ch.body || (zone !== "abdomen" && zone !== "chest") || !window.THREE) return;
    const pf = ch.profile || {};
    const hipY = ch.hipY > 0 ? ch.hipY : (pf.legUp || 0.585) + (pf.legLo || 0.655);
    const shY = ch.parts && ch.parts.la ? ch.parts.la.position.y : hipY + 0.6;
    const span = Math.max(0.2, shY - hipY);
    const lo = zone === "abdomen" ? hipY : hipY + span * 0.35, hi = zone === "abdomen" ? hipY + span * 0.35 : shY - 0.05;
    const hw = (pf.torsoW || 0.412) * 0.5, hd = (pf.torsoD || 0.29) * 0.5;
    if (!b.lp) b.lp = new window.THREE.Vector3(0, (lo + hi) * 0.5, hd);   // no point: the front
    const p = b.lp;
    if (p.y < hipY - 0.04 || p.y > shY) p.y = (lo + hi) * 0.5;
    p.x = Math.max(-hw, Math.min(hw, p.x)); p.z = Math.max(-hd, Math.min(hd, p.z));
  }
  /* WHERE A ROUND WITH NO LINE OF ITS OWN WENT IN (a roll of the dice hit him):
     a place on his skin, on the side it came from, in the zone asked for (or
     rolled). -> the zone, the place in out. The hole, the spray, the stain and
     the bleed are all given that one place. */
  let _hpV = null;
  VT.hitPoint = function (a, zone, dx, dz, out) {
    a = real(a);
    const ch = rigOf(a), T = window.THREE, p = posOf(a);
    zone = zoneOf(a, { zone: zone });
    out.x = p.x; out.y = (p.y || 0) + 1.15; out.z = p.z;
    if (!ch || !ch.parts || !T) return zone;
    const v = _hpV || (_hpV = new T.Vector3()), k = zone.slice(-1) === "L" ? "l" : "r", limb = /^(arm|leg)/.test(zone);
    let part = zone === "head" ? ch.head : ch.body, side = 0, deep = 0.13;
    if (limb) {
      const up = ch.parts[k + (zone.charAt(0) === "a" ? "a" : "l")], lo = up && up.userData && up.userData.low, long = lo ? -lo.position.y : 0.45;
      if (lo && rng() < 0.4) { part = lo; v.set(0, -(0.1 + 0.55 * rng()) * long, 0); } else { part = up; v.set(0, -(0.3 + 0.55 * rng()) * long, 0); }
      deep = zone.charAt(0) === "a" ? 0.04 : 0.06;
    } else if (zone === "head") v.set(0, 0, 0);
    else if (zone === "neck") { part = ch.neck || ch.body; v.set(0, 0, 0); deep = 0.05; }
    else {
      const hip = ch.hipY > 0 ? ch.hipY : 1.24, sh = ch.parts.la ? ch.parts.la.position.y : hip + 0.6, u = zone === "abdomen" ? 0.08 + 0.26 * rng() : 0.4 + 0.45 * rng();
      v.set(0, hip + (sh - hip) * u, 0); side = (rng() - 0.5) * 0.18;
    }
    if (!part || !part.localToWorld) return zone;
    part.updateWorldMatrix(true, false); part.localToWorld(v);
    if (!isFinite(v.x + v.y + v.z)) return zone;
    out.x = v.x - dx * deep - dz * side; out.y = v.y; out.z = v.z - dz * deep + dx * side;
    return zone;
  };
  VT.wound = function (a, o) {
    a = real(a);
    o = o || _bo;
    const res = { outcome: "ok", rate: 0, zone: "" };
    if (!a) return res;
    const R = of(a);
    const kind = o.kind || "bullet";
    const zone = zoneOf(a, o);
    res.zone = zone;
    const H = holeOf(kind, zone, o.cal);
    const ch = rigOf(a);
    const b = {
      zone, kind, rate: H.rate, rate0: H.rate, band: 0, t: 0, artery: H.artery,
      tau: H.artery ? 900 : H.rate < 0.003 ? 110 : H.rate < 0.008 ? 240 : 500,
      obj: partNear(ch, o.point, zone), lp: null,
    };
    // remember WHERE on that part, so the wrap sits over the hole
    if (b.obj && o.point && b.obj.worldToLocal && window.THREE) {
      b.lp = b.obj.worldToLocal(new window.THREE.Vector3(o.point.x, o.point.y, o.point.z));
    }
    trunkPoint(ch, b, zone);
    R.lastHitT = clock;
    if (o.by) R.by = o.by;
    if (R.band && R.band.medic === a) cancel(R);
    wake(R);
    // A DEAD MAN: every new hole into a corpse drains into the floor pool beneath
    // him until the body's finite ~5 L blood volume runs out.
    if (deadOf(a) || R.dead) {
      res.outcome = "dead";
      if (R.blood <= 0.001) return res;
      b.rate *= DEAD_DRAIN; b.tau = 120; b.dead = true; b.drain = true;
      R.bleeds.push(b);
      goreOf(R, b);
      trimBleeds(R);
      res.rate = b.rate;
      return res;
    }
    if (o.critical) b.rate *= K.CRIT_BOOST;
    R.bleeds.push(b);
    goreOf(R, b);
    trimBleeds(R);
    res.rate = b.rate;
    // TRULY LETHAL: the head, the heart, a body riddled with rounds
    const torso = zone === "chest" || zone === "abdomen";
    if (torso && (kind === "bullet" || kind === "blast")) {
      R.riddle = Math.max(0, R.riddle - (clock - R.riddleT) * (K.RIDDLED / 20)) + Math.max(0.6, o.cal || 1);
      R.riddleT = clock;
    }
    const cause = kind === "stab" || kind === "slash" ? "stabbed" : (zone === "head" ? "headshot" : "shot");
    if (H.lethal || R.riddle >= K.RIDDLED) {
      res.outcome = "dead";
      if (o.noKill !== true) kill(a, cause, { by: o.by, fromX: o.fromX, fromZ: o.fromZ, melee: kind === "stab" || kind === "slash" ? "blade" : null, zone: zone, cal: kind === "bullet" ? o.cal || 1 : 0, point: o.point });
      return res;
    }
    // THE GAME'S HP RAN OUT but nothing vital was hit: he goes down, awake,
    // bleeding hard. Someone gets to him in time, or he bleeds out there.
    // For the player in open modes (city/survival/gungame), hold a short knockdown
    // beat (2.5 s) rather than stranding them immobile on the floor for minutes.
    if (o.critical && !R.critical) {
      R.critical = true; R.goAsked = false; markDown(R);
      if (isPlayer(a) && mode() !== "escape") {
        R.critDownT = 2.5;
        R.critUsedT = 16;
        fallDown(a, 2.5, o, true);
      } else {
        fallDown(a, 9999, o, true);
      }
      res.outcome = "down";
    } else if (R.critical) res.outcome = "down";
    return res;
  };
  /* A LIMB IS OFF (systems/gore.js severBody): the great vessel of it stands
     open. It is a bleed like the others, only the biggest there is: it jets at
     every beat, less each time as the pressure goes, and he is out of it in a
     minute or two unless somebody ties it off. o: { zone, node (the stump), lps,
     by, leg, critical, again (his rig was built anew: the same stump) } */
  VT.amputated = function (a, o) {
    a = real(a); if (!a) return null;
    const R = of(a), T = window.THREE;
    let b = null;
    for (let i = 0; i < R.bleeds.length; i++) if (R.bleeds[i].site === "stump" && R.bleeds[i].zone === o.zone) b = R.bleeds[i];
    if (o.again) { if (b) { b.obj = o.node; if (b.gw && b.gw.node) b.gw.node = o.node; } return b; }
    // (what bled further down that limb went with it)
    for (let i = R.bleeds.length - 1; i >= 0; i--) if (R.bleeds[i].zone === o.zone) { R.bleeds[i].closed = true; R.bleeds.splice(i, 1); }
    const dead = deadOf(a) || R.dead, rate = o.lps * 1000 / K.BLOOD_ML;
    b = { zone: o.zone, site: "stump", kind: "stump", rate: rate, rate0: rate, band: 0, t: 0, artery: true, tau: dead ? 40 : 420, obj: o.node,
      lp: T ? new T.Vector3(0, 0, 0) : null, ln: T ? new T.Vector3(0, 1, 0) : null, dead: dead, drain: dead };
    if (dead) b.rate *= DEAD_DRAIN;
    if (!dead || R.blood > 0.001) { R.bleeds.push(b); goreOf(R, b); trimBleeds(R); }
    R.lastHitT = clock; if (o.by) R.by = o.by;
    wake(R);
    if (dead) return b;
    if ((o.leg || o.critical) && !R.critical) {
      R.critical = true; R.goAsked = false; markDown(R);
      if (isPlayer(a) && mode() !== "escape") { R.critDownT = 2.5; R.critUsedT = 16; fallDown(a, 2.5, o, true); } else fallDown(a, 9999, o, true);
    }
    return b;
  };
  /* HE WAS DOWN, AND LIVED. critical and collapsed are gone the moment he is
     wrapped, and with them went every trace that he had nearly died of it. This
     stays for as long as he lives: the first time he went down of a wound, who
     had done it and what it was. VT.wasDown(a) -> { at, by, kind, zone } | null */
  // a man with a leg off does not get up again: he drags himself (systems/bodyfall.js
  // drag) and lies there awake, until somebody carries him off
  function stands(R) { const ch = isPlayer(R.a) ? null : rigOf(R.a); return !(ch && ch.legGone); }
  function markDown(R) {
    if (R.bad) return;
    let w = null; for (let i = 0; i < R.bleeds.length; i++) if (!w || (R.bleeds[i].rate0 || 0) > (w.rate0 || 0)) w = R.bleeds[i];
    if (w) R.bad = { at: clock, by: R.by || null, kind: w.kind, zone: w.zone };
  }
  VT.wasDown = function (a) { const R = peek(a); return R && R.bad && !R.dead && !deadOf(a) ? R.bad : null; };
  function trimBleeds(R) {
    // merge the smallest when a body is riddled: no list grows without bound
    if (R.bleeds.length <= 24) return;
    R.bleeds.sort((x, y) => (y.rate * (1 - y.band)) - (x.rate * (1 - x.band)));
    const gone = R.bleeds.splice(20);
    for (let i = 0; i < gone.length; i++) { R.bleeds[19].rate += gone[i].rate * (1 - gone[i].band); gone[i].closed = true; }
  }

  /* ============================================================
     BANDAGING
     ============================================================ */
  function worstBleed(R) {
    let best = null, br = 0.0004;
    for (let i = 0; i < R.bleeds.length; i++) {
      const b = R.bleeds[i];
      const r = b.rate * (1 - b.band);
      if (b.band < 0.5 && r > br) { br = r; best = b; }
    }
    return best;
  }
  /* THE PLAYER'S ROLLS live in the game's own pockets when it has them (the
     prison's g.inventory, the city's bag): hooks.rolls() -> count and
     hooks.useRoll(n) (n < 0 spends, n > 0 adds). No hook: CBZ.player._bandages. */
  function playerRolls() {
    const h = hook("rolls");
    if (h) { try { return h() | 0; } catch (e) { return 0; } }
    const P = CBZ.player; return P ? (P._bandages | 0) : 0;
  }
  function addRolls(n) {
    const h = hook("useRoll");
    if (h) { try { h(n); } catch (e) { /* game pockets */ } return playerRolls(); }
    const P = CBZ.player; if (!P) return 0;
    P._bandages = Math.max(0, (P._bandages | 0) + n);
    return P._bandages;
  }
  VT.bandages = playerRolls;
  VT.giveBandage = function (n) { return addRolls(n == null ? 1 : n | 0); };
  // medic wraps patient's worst open bleed. Self when patient is omitted.
  VT.bandage = function (medic, patient, o) {
    medic = real(medic); patient = real(patient || medic);
    o = o || _bo;
    if (!medic || !patient || deadOf(medic) || deadOf(patient)) return false;
    const ms = state(medic);
    if (ms === "ko" || ms === "tased") return false;
    if (medic !== patient && ms !== "ok") return false;
    const R = peek(patient);
    if (!R || R.band) return false;
    const b = worstBleed(R);
    if (!b) return false;
    if (medic !== patient) {
      const p = posOf(medic), q = posOf(patient);
      if (p && q && Math.hypot(p.x - q.x, p.z - q.z) > 1.8) return false;
    }
    // the player needs a real roll; anybody else tears his shirt
    const roll = isPlayer(medic) ? playerRolls() > 0 : !!o.roll;
    if (isPlayer(medic) && !roll && !o.cloth) return false;
    const dur = (roll ? (medic === patient ? K.BAND_SELF : K.BAND_OTHER) : K.BAND_CLOTH) * (o.durMul || 1);
    R.band = { medic, bleed: b, t: 0, dur, roll, x0: 0, z0: 0 };
    const mp = posOf(medic);
    if (mp) { R.band.x0 = mp.x; R.band.z0 = mp.z; }
    wake(R);
    const MR = of(medic); MR.medicOf = R; wake(MR);
    return true;
  };
  function cancel(R) {
    if (!R.band) return;
    const M = peek(R.band.medic);
    if (M && M.medicOf === R) M.medicOf = null;
    R.band = null;
  }
  VT.cancelBandage = function (a) {
    const R = peek(a); if (R && R.band) { cancel(R); return true; }
    const M = peek(a); if (M && M.medicOf) { cancel(M.medicOf); return true; }
    return false;
  };
  VT.bandaging = function (a) {
    const R = peek(a);
    const B = R && (R.band || (R.medicOf && R.medicOf.band));
    return B ? clamp01(B.t / B.dur) : -1;
  };
  function finishBandage(R) {
    const B = R.band, b = B.bleed;
    cancel(R);
    if (R.bleeds.indexOf(b) < 0) return;
    const limb = b.zone === "armL" || b.zone === "armR" || b.zone === "legL" || b.zone === "legR";
    const k = limb ? 0.95 : b.zone === "head" ? 0.85 : b.zone === "neck" ? 0.55 : 0.7;
    b.band = b.site === "stump" ? (B.roll ? 0.985 : 0.97) : B.roll ? k : k * 0.8;      // (tied off above it: a tourniquet holds, whatever it is made of)
    if (b.site === "stump") b.tau = 25;
    b.tau = Math.min(b.tau, 70);
    if (isPlayer(B.medic) && B.roll) addRolls(-1);
    addWrap(R, b, !B.roll);
    // a man who was down and is no longer pouring gets up in a while
    if (R.critical && stands(R) && rateOf(R) < 0.004 && R.care !== 2) { R.critical = false; R.critDownT = -1; R.riseT = isPlayer(R.a) ? 1.2 : 6; }
  }

  /* SOMEBODY HAS HIM (city/rescue.js, said again every frame: it runs out by
     itself half a second after the last time). 1 = they are on their way: the
     clocks that would put him on his feet wait for them (his own push does
     not). 2 = they are at him, hands on the holes: he loses a quarter of what
     he did, he does not go under, and wrapped he stays lying until they let him
     up. 3 = he is being carried or sits in their car: the same, and nothing
     about him says "down" any more, for the body is theirs. */
  VT.care = function (a, k) {
    const R = k ? of(a) : peek(a); if (!R || R.dead) return;
    R.care = k | 0; R.careT = 0.5; if (k) wake(R);
    if (k === 3) { R.critical = R.collapsed = false; R.koT = R.riseT = 0; R.critDownT = R.colDownT = -1; R.colCD = Math.max(R.colCD, 1); }
  };
  VT.inCare = function (a) { const R = peek(a); return R && R.careT > 0 ? R.care : 0; };

  /* A FULL DRESSING (a medkit, a hospital, a night in bed): every open hole
     wrapped at once, and some of the blood made back. No hands-on time: the
     caller already spent it (the kit is used, the night slept). */
  VT.dress = function (a, o) {
    a = real(a);
    const R = peek(a);
    if (!R || R.dead || deadOf(a)) return 0;
    o = o || _bo;
    if (R.band) cancel(R);
    let n = 0;
    for (let i = 0; i < R.bleeds.length; i++) {
      const b = R.bleeds[i];
      if (b.band >= 0.9 || b.rate < 0.0004) continue;
      const limb = b.zone === "armL" || b.zone === "armR" || b.zone === "legL" || b.zone === "legR";
      b.band = b.site === "stump" ? 0.99 : limb ? 0.97 : b.zone === "neck" ? 0.8 : 0.9;
      b.tau = Math.min(b.tau, 60);
      addWrap(R, b, false);
      n++;
    }
    if (R.leg && !R.leg.splint && legMul(R) < 1) { R.leg.mul = Math.max(R.leg.mul, 0.78); R.leg.splint = true; n++; }
    if (o.blood) R.blood = Math.min(1, R.blood + o.blood);
    if (R.critical && stands(R) && rateOf(R) < 0.004 && R.care !== 2) { R.critical = false; R.riseT = isPlayer(a) ? 1.5 : 6; }
    wake(R);
    return n;
  };

  /* ---- the wrap: a gauze band around the limb, over the hole ---- */
  let WRAP_G = null, WRAP_M = null, WRAP_MS = null, WRAP_MC = null;
  function wrapAssets() {
    const THREE = window.THREE;
    if (!THREE) return false;
    if (!WRAP_G) {
      WRAP_G = new THREE.CylinderGeometry(1, 1, 1, 14, 2, true);
      // the layers: a slightly wavy edge so it reads as wound cloth, not a pipe
      const p = WRAP_G.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), x = p.getX(i), z = p.getZ(i);
        const ang = Math.atan2(z, x);
        const f = 1 + 0.035 * Math.sin(ang * 3 + y * 6) + (Math.abs(y) > 0.4 ? -0.02 : 0.015);
        p.setXYZ(i, x * f, y + 0.06 * Math.sin(ang), z * f);
      }
      WRAP_G.computeVertexNormals();
      WRAP_G._shared = true;
      WRAP_M = new THREE.MeshLambertMaterial({ color: 0xe6e0d2, side: THREE.DoubleSide });
      WRAP_MS = new THREE.MeshLambertMaterial({ color: 0xc9a79c, side: THREE.DoubleSide });   // soaked through
      WRAP_MC = new THREE.MeshLambertMaterial({ color: 0x8f8a7c, side: THREE.DoubleSide });   // torn shirt
      WRAP_M._shared = WRAP_MS._shared = WRAP_MC._shared = true;
    }
    return true;
  }
  function addWrap(R, b, cloth) {
    let obj = b.obj;
    if (!obj || !wrapAssets()) return null;
    const THREE = window.THREE;
    if (b.site === "stump") {
      // the tourniquet: a tight band a hand above the cut, on what is left of the limb
      const st = obj.parent; if (!st) return null;
      const t = new THREE.Mesh(WRAP_G, cloth ? WRAP_MC : WRAP_M), rx = Math.abs(obj.scale.x) * 0.66, rz = Math.abs(obj.scale.z) * 0.66;
      t.userData._vtWrap = true; t.castShadow = t.receiveShadow = false;
      t.position.set(obj.position.x, obj.position.y + rx * 1.35, obj.position.z); t.scale.set(rx * 1.06, 0.045, rz * 1.06);
      st.add(t); R.wraps.push(t);
      return t;
    }
    const m = new THREE.Mesh(WRAP_G, cloth ? WRAP_MC : (b.rate0 > 0.008 ? WRAP_MS : WRAP_M));
    m.userData._vtWrap = true;
    m.castShadow = false; m.receiveShadow = false;
    // every part's local frame has its long axis on y (limbs hang down from
    // the pivot; the torso and head stand up): wrap around that axis, at the
    // height of the hole, as wide as the hole is far from the axis
    let y = 0, r = 0.09, h = 0.09;
    const lp = b.lp;
    if (lp) { y = lp.y; r = Math.hypot(lp.x, lp.z); }
    const zone = b.zone;
    const trunk = zone === "chest" || zone === "abdomen";
    if (zone === "head") { r = Math.max(0.085, Math.min(0.16, r || 0.12)); h = 0.05; }
    else if (trunk) { r = Math.max(0.13, Math.min(0.28, r || 0.2)); h = 0.12; }
    else if (zone === "neck") { r = Math.max(0.05, Math.min(0.1, r || 0.07)); h = 0.05; }
    else { r = Math.max(0.035, Math.min(0.11, r || 0.06)); h = 0.085; }
    // lp and r were measured in the part's own frame, so they already carry
    // its scale; the band's height is a real width of gauze
    m.position.set(0, y, 0);
    m.scale.set(r * 1.08, h, r * 1.08);
    obj.add(m);
    R.wraps.push(m);
    if (R.wraps.length > 8) { const old = R.wraps.shift(); if (old.parent) old.parent.remove(old); }
    return m;
  }
  function clearWraps(R) {
    for (let i = 0; i < R.wraps.length; i++) { const m = R.wraps[i]; if (m.parent) m.parent.remove(m); }
    R.wraps.length = 0;
  }

  /* ---- the bandaging hands: arms in, one hand circling the hole ---- */
  function poseBandage(R, dt) {
    const B = R.band; if (!B) return;
    const ch = rigOf(B.medic);
    if (!ch || !ch.parts || !ch.parts.la) return;
    if (isPlayer(B.medic) && CBZ.fps && CBZ.fps.active) return;   // first person: the FP hands own it
    const P = ch.parts, L = ch.low || {};
    const t = B.t, k = Math.min(1, t / 0.35) * Math.min(1, (B.dur - t) / 0.3 + 0.2);
    const zone = B.bleed.zone;
    const self = B.medic === R.a;
    const w = Math.sin(t * 7.5);
    // which hand works and which holds: a wound on his left arm is worked by the right
    const worker = zone === "armR" ? "la" : "ra", holder = worker === "ra" ? "la" : "ra";
    const low = self && (zone === "legL" || zone === "legR") ? 0.55 : 0;
    const pw = P[worker], ph = P[holder], lw = L[worker], lh = L[holder];
    if (pw) { pw.rotation.x += (-1.05 - low - pw.rotation.x) * k; pw.rotation.z += ((worker === "ra" ? 0.35 : -0.35) + 0.22 * w - pw.rotation.z) * k; }
    if (lw) lw.rotation.x += (-1.25 + 0.3 * w - lw.rotation.x) * k;
    if (self && (zone === "armL" || zone === "armR")) {
      // the hurt arm held out across the body
      if (ph) { ph.rotation.x += (-0.9 - ph.rotation.x) * k; ph.rotation.z += ((holder === "ra" ? 0.55 : -0.55) - ph.rotation.z) * k; }
      if (lh) lh.rotation.x += (-0.5 - lh.rotation.x) * k;
    } else {
      if (ph) { ph.rotation.x += (-0.85 - low - ph.rotation.x) * k; ph.rotation.z += ((holder === "ra" ? 0.3 : -0.3) - 0.12 * w - ph.rotation.z) * k; }
      if (lh) lh.rotation.x += (-1.1 - lh.rotation.x) * k;
    }
    if (ch.neck) ch.neck.rotation.x += (0.42 - ch.neck.rotation.x) * k;
  }

  /* ============================================================
     HOW CLOSE THE PLAYER IS TO THE END, AND WHAT HIS BODY DOES ABOUT IT.
     Owner, 2026-09-30: no red screen, ever ("what does that even mean?").
     Near death is the body's own tells: a light red rim, the colour drains and the
     heart pounds (systems/eyes.js), the breath gets loud, the legs go (a
     stagger in the walk, slower), and the blood is on him (wounds.js).
     Every game's number counts: the blood this file keeps, and the hp the
     game keeps (the city's 200, everyone else's 100).
     ============================================================ */
  function hpLow() {
    const P = CBZ.player;
    if (!P || P.dead || typeof P.hp !== "number") return 0;
    const m = mode();
    if (m === "sharksim") return 0;        // the shark's body is its own (hunger)
    const max = m === "city" ? (P.maxHp || 200) : 100;
    // nothing above 40%; eyes all but shut at 5%
    return clamp01((0.4 - P.hp / max) / 0.35);
  }
  VT.nearDeath = function () {
    const P = CBZ.player;
    if (!P || P.dead) return 0;
    const R = P._vt;
    if (R && (R.koT > 0 || R.collapsed)) return 1;      // out cold: the strongest cue (the view itself never closes on a living man)
    // awake, they never quite close: heavy, dragging, but you can still see
    return Math.max(R ? 0.9 * weak(R) : 0, 0.85 * hpLow());
  };
  let limpSide = 0;
  function sight(dt) {
    const P = CBZ.player;
    const k = VT.nearDeath();
    if (CBZ.eyes) CBZ.eyes.hurt(k, "body");
    // the legs: past halfway gone he staggers on one of them (character.js's
    // limp), the same leg every time until he is patched up
    const ch = CBZ.playerChar;
    if (ch && P && !P.dead && k > 0.45 && k < 1) {
      if (!limpSide) limpSide = Math.random() < 0.5 ? -1 : 1;
      const sev = 0.25 + 0.55 * (k - 0.45) / 0.55;
      const lh = ch.legHurt;
      if (!lh || (lh._nd && lh.sev < sev) || lh.t < 0.4) ch.legHurt = { side: lh && !lh._nd ? lh.side : limpSide, sev: Math.max(sev, lh ? lh.sev : 0), t: 0.6, _nd: true };
    } else if (k < 0.3) limpSide = 0;
  }

  /* ============================================================
     THE TICK
     ============================================================ */
  /* ---- THE BLEEDS LEAVE THE BODY THROUGH gore.js ----
     Every bleed is a wound there (CBZ.goreWound: the part it is on and the
     point on it), and every tick this writes the bleed's flow to it in ml/s
     (rate x the band's leak x K.BLOOD_ML). gore.js moves that blood out of
     the wound — drops while he stands, a jet from an artery, a pool under
     the wound once he lies there — and draws only what leaves the skin.
     What comes off `blood` here is exactly that flow: one volume, one
     ledger. A bleed that clots below its floor, or is merged or reset away,
     is marked closed and its wound stops. */
  function goreOf(R, b) {
    if (b.gw || !CBZ.goreWound) return b.gw || null;
    try {
      b.gw = CBZ.goreWound(R.a, { vb: b, node: b.obj || null, local: b.lp || null, dir: b.ln || null,
        zone: b.zone, kind: b.kind, site: b.site || b.zone, artery: !!b.artery });
    } catch (e) { b.gw = null; }
    return b.gw;
  }
  // the rate (fraction/s) under which a bleed has stopped: a hole's is a
  // trickle of 0.6 ml/s; a split lip's own flow is far below that, so it
  // keeps going until it really clots (0.02 ml/s)
  function stopRate(b) { return b.kind === "lac" ? 0.000004 : 0.00012; }
  /* A LIVING HOLE FLOWS AT THE PRESSURE BEHIND IT. The rate a hole was
     opened at is what it lets out at full blood; as the blood goes the
     pressure falls with it, and so does the flow (to a fifth of it at the
     edge of death). Clotting (tau) is for small vessels: a graze ~2 min, a
     hole that runs a few % a minute ~4 min, a big one ~8 min, an artery
     ~15 min; a dead man's holes drain by gravity (see below). */
  function pressure(R) { return Math.max(0.2, Math.min(1, (R.blood - 0.35) / 0.65)); }
  /* THE MOMENT OF DEATH, once per body: when, and the pressure his blood was
     at. A fatal round does not stop the heart: after a shot through the
     brain or the chest it goes on beating, weaker and weaker, for tens of
     seconds to minutes (agonal), so the holes he already had keep pouring at
     what that heart still pushes, falling toward the gravity drain a still
     heart leaves (DEAD_DRAIN of the living flow) with AGONAL_TAU. A hole
     opened in him after that (a round into the corpse) starts at the drain. */
  const DEAD_DRAIN = 0.65, AGONAL_TAU = 18;
  function died(R) { if (R.deadAt == null) { R.deadAt = clock; R.pd = pressure(R); } }
  function agonal(R) {
    const pd = R.pd != null ? R.pd : 1;
    if (!(pd > DEAD_DRAIN)) return DEAD_DRAIN;
    return DEAD_DRAIN + (pd - DEAD_DRAIN) * Math.exp(-Math.max(0, clock - R.deadAt) / AGONAL_TAU);
  }
  function blood(R, dt) {
    const a = R.a;
    let r = 0;
    const isDead = R.dead || deadOf(a);
    if (isDead) died(R);
    const press = isDead ? 1 : pressure(R), held = !isDead && R.care > 1 ? 0.25 : 1;
    const heart = isDead ? agonal(R) : 1;
    // A dead body drains from its finite ~5 L blood supply; flow tapers off
    // smoothly near empty and stops completely once out of blood.
    const avail = isDead ? Math.max(0, Math.min(1, R.blood / 0.12)) : 1;
    for (let i = R.bleeds.length - 1; i >= 0; i--) {
      const b = R.bleeds[i];
      b.t += dt;
      if (isDead && !b.drain) b.drain = true;
      const tau = b.dead ? Math.max(b.tau, 120) : isDead ? Math.min(b.tau, 100) : b.band > 0 ? Math.min(b.tau, 70) : b.tau;
      b.rate *= Math.exp(-dt / tau);
      const now = (b.dead ? 1 : heart) * avail;
      if (b.rate * now < stopRate(b) || (isDead && R.blood <= 0.001)) {
        b.closed = true;
        R.bleeds.splice(i, 1);
        continue;
      }
      const v = b.rate * (1 - b.band) * press * now * held;
      r += v;
      const gw = b.gw || goreOf(R, b);
      if (gw) gw.mlps = v * K.BLOOD_ML;
    }
    if (isDead) {
      if (r > 0 && R.blood > 0) R.blood = Math.max(0, R.blood - r * dt);
      return r;
    }
    R.blood -= r * dt;
    if (held < 1) R.blood = Math.max(R.blood, Math.min(K.BLOOD_COLLAPSE, K.BLOOD_DEAD + 0.02));
    const regenRate = isPlayer(a) ? (r < 0.0008 ? K.REGEN * 12 : 0) : (r < 0.0004 ? K.REGEN : 0);
    if (regenRate > 0 && R.blood < 1) R.blood = Math.min(1, R.blood + regenRate * dt);
    return r;
  }
  function safe(R) {
    const a = R.a;
    if (clock - R.lastHitT < K.SAFE_T) return false;
    const h = hook("safe");
    if (h) { try { return h(a) !== false; } catch (e) { return false; } }
    if (a.foe || a.huntPlayer > 0 || a.hunt > 0 || (a.alarmed > 0 && a.alarmed > 3) || a.fleeing) return false;
    return true;
  }
  function tickOne(R, dt) {
    const a = R.a;
    // came back (a respawn, a pooled rig reused for a living man): fresh body
    if (R.dead && !deadOf(a)) { reset(a); return false; }
    if (!R.dead && deadOf(a)) { died(R); R.dead = true; R.koT = 0; R.collapsed = false; R.critical = false; if (R.band) cancel(R); }
    const r = blood(R, dt);
    if (R.dead) { hurtOff(a); return R.bleeds.length > 0; }
    hurtOf(R, a);

    R.daze = Math.max(0, R.daze - K.DAZE_DECAY * dt);
    if (R.tasedT > 0) R.tasedT = Math.max(0, R.tasedT - dt);

    const pl = isPlayer(a);
    const openPlayer = pl && mode() !== "escape";
    if (R.colCD > 0) R.colCD = Math.max(0, R.colCD - dt);
    if (R.critUsedT > 0) R.critUsedT = Math.max(0, R.critUsedT - dt);
    if (R.careT > 0 && (R.careT -= dt) <= 0) R.care = R.careT = 0;
    const waits = R.care > 0 ? 0 : dt;            // (somebody is coming, or has him: VT.care)
    // bled out
    if (R.blood < K.BLOOD_DEAD) { kill(a, R.cause === "stabbed" ? "stabbed" : "bled out", { by: R.by }); return true; }
    // blood collapse: unconscious, and held there until the blood comes back
    // (for the player in open modes, a brief collapse beat so blood loss can't softlock them for minutes)
    if (!R.collapsed && R.blood < K.BLOOD_COLLAPSE && R.care < 2 && !(openPlayer && R.colCD > 0)) {
      R.collapsed = true; markDown(R);
      if (R.band) cancel(R);
      if (openPlayer) { R.colDownT = 2.8; fallDown(a, 2.8, _bo, false); }
      else fallDown(a, 9999, _bo, false);
    } else if (R.collapsed) {
      if (openPlayer) {
        if (R.colDownT < 0) R.colDownT = 2.8;
        R.colDownT -= waits;
        if (R.colDownT <= 0 || (R.blood > K.BLOOD_WAKE && r < 0.001)) {
          R.collapsed = false; R.colDownT = -1; R.colCD = 14;
          if (!(R.koT > 0) && !R.critical) { getUp(a); R.groggyT = 4; }
        }
      } else if (R.blood > K.BLOOD_WAKE && r < 0.001) {
        R.collapsed = false;
        if (!(R.koT > 0) && !R.critical) { getUp(a); R.groggyT = K.GROGGY * 1.5; }
      }
    }
    // the blunt KO runs out: he comes to, groggy
    if (R.koT > 0) {
      R.koT -= dt;
      if (R.koT <= 0) {
        R.koT = 0;
        if (!R.collapsed && !R.critical) {
          R.groggyT = pl ? 4 : K.GROGGY;
          // the fall's own clock was given the same duration; make sure he rises
          getUp(a);
        }
      }
    }
    // critical in open modes: short knockdown beat, then let the player scramble up (still bleeding/low HP)
    if (openPlayer && R.critical) {
      if (R.critDownT < 0) R.critDownT = 2.5;
      R.critDownT -= waits;
      if (R.critDownT <= 0) { R.critical = false; R.critDownT = -1; R.riseT = 0; R.groggyT = 4; }
    }
    // critical but the bleeding has stopped on its own (clotted, or every hole
    // too small to wrap): nothing left to bandage, so nothing would ever lift
    // the flag. He gets himself up in a while, the same as a wrapped man.
    if (R.critical && R.care !== 2 && stands(R) && !R.band && r < 0.0012 && !R.collapsed && !(R.koT > 0)) { R.critical = false; R.critDownT = -1; R.riseT = pl ? 1.2 : 6; }
    // critical and wrapped: he gets himself up after a while
    if (R.riseT > 0) { R.riseT -= dt; if (R.riseT <= 0 && !R.collapsed && !(R.koT > 0) && !R.critical) { getUp(a); R.groggyT = pl ? 4 : K.GROGGY; } }
    // groggy: a stumble now and then
    if (R.groggyT > 0) {
      R.groggyT = Math.max(0, R.groggyT - dt);
      R.stumbleT -= dt;
      if (R.stumbleT <= 0) {
        R.stumbleT = 1.3 + rng() * 2.2;
        const V = CBZ.verbs, ch = rigOf(a);
        if (V && V.react && ch && !a._npcAttached && !(ch.fall && ch.fall.on) && !isPlayer(a)) {
          const ang = rng() * Math.PI * 2;
          try { V.react(a, { zone: "body", reaction: "stagger", stagger: true, power: 0.25 + 0.3 * (R.groggyT / K.GROGGY), dir: { x: Math.sin(ang), z: Math.cos(ang) } }); } catch (e) { /* no rig */ }
        }
      }
    }
    // DOWN AND AWAKE he gets himself away from the gun (systems/bodyfall.js drag)
    if (!isPlayer(a) && R.critical && !R.collapsed && !(R.koT > 0) && !R.band && CBZ.bodyFall && CBZ.bodyFall.drag) {
      const by = R.by;
      const fp = by ? (isPlayer(by) ? (CBZ.player && CBZ.player.pos) : (by.pos || (by.group && by.group.position) || null)) : null;
      // where to: the game knows its doors (asked once each time he is down)
      if (!R.goAsked) { R.goAsked = true; const h = hook("crawlTo"); try { R.go = h ? h(a, fp) : null; } catch (e) { R.go = null; } }
      try { if (CBZ.bodyFall.drag(a, dt, fp, R.go) && CBZ.voice && CBZ.voice.say && (R.callT = (R.callT || 1.2) - dt) <= 0) { R.callT = 7 + rng() * 5; CBZ.voice.say(a, "wounded"); } } catch (e) { /* no rig */ }
    }
    // hold a man on the floor for as long as this file says he is there (the
    // koMode brains read a.ko; the rig's fall is held by its long dur)
    if (!isPlayer(a) && (R.collapsed || R.critical || R.koT > 0) && koMode()) a.ko = Math.max(a.ko || 0, R.koT > 0 ? R.koT + 0.5 : 1.5);

    // bandaging in progress (R is the patient)
    if (R.band) {
      const B = R.band, m = B.medic;
      const ms = state(m);
      let stop = deadOf(m) || ms === "ko" || ms === "tased";
      const MR = peek(m);
      if (MR && MR.lastHitT > clock - dt * 1.5 && B.t > 0.05) stop = true;
      const mp = posOf(m), pp = posOf(a);
      if (m !== a && mp && pp && Math.hypot(mp.x - pp.x, mp.z - pp.z) > 2.2) stop = true;
      if (isPlayer(m) && mp && Math.hypot(mp.x - B.x0, mp.z - B.z0) > 0.9) stop = true;   // walked off
      if (stop) cancel(R);
      else { B.t += dt; if (B.t >= B.dur) finishBandage(R); }
    } else if (!isPlayer(a) && !a._inj && r > 0.0006 && (state(a) === "ok" || R.critical) && safe(R)) {      // (_inj: modes/surv_aid.js has him, somebody has to come)
      // an NPC who is safe wraps himself
      if (VT.unbandaged(a) > 0) VT.bandage(a, a, { roll: !!a.medic || !!a._bandages });
    }

    // the player: go down / come round through the game's own seam
    if (isPlayer(a)) {
      const down = R.collapsed || R.koT > 0 || R.critical;
      if (down !== !!R.pDown) {
        R.pDown = down;
        const h = hook("playerDown");
        if (h && !down) { try { h(false, {}); } catch (e) { /* game hook */ } }
      }
      if (down && CBZ.player && !hook("playerDown")) CBZ.player.stun = Math.max(CBZ.player.stun || 0, 0.3);
    }
    return R.care > 0 || r > 0.0002 || R.koT > 0 || R.collapsed || R.critical || R.groggyT > 0 || R.tasedT > 0 || !!R.band || !!R.medicOf ||
      R.blood < 1 || R.daze > 0.01 || R.riseT > 0 || R.colCD > 0 || R.critUsedT > 0 || R.bleeds.length > 0;
  }
  // active get-up input from physics.js (holding Space/WASD speeds up player recovery)
  // brought round by people who know how (city/medics.js): bandaged, awake, on his feet again, a little pale
  VT.bringRound = function (a) {
    const R = peek(a); a.ko = 0; if (!R || R.dead) return !(a.dead); R.koT = 0; R.collapsed = false; R.critical = false; R.bleeds.length = 0; R.daze = Math.min(R.daze || 0, 0.3); R.blood = Math.max(R.blood || 0, 0.7); getUp(a); R.groggyT = K.GROGGY; return true;
  };
  VT.nudgeUp = function (a, extraDt) {
    if (!isPlayer(a) || !(extraDt > 0)) return false;
    const R = peek(a);
    if (!R || R.dead || deadOf(a)) return false;
    let moved = false;
    if (R.care === 2) extraDt *= 0.5;            // (a hand on his chest: he has to mean it)
    if (R.koT > 0) { R.koT = Math.max(0.001, R.koT - extraDt); moved = true; }
    if (R.riseT > 0) { R.riseT = Math.max(0.001, R.riseT - extraDt); moved = true; }
    if (mode() !== "escape") {
      if (R.critical && R.critDownT > 0) { R.critDownT = Math.max(0, R.critDownT - extraDt); moved = true; }
      if (R.collapsed && R.colDownT > 0) { R.colDownT = Math.max(0, R.colDownT - extraDt); moved = true; }
    }
    return moved;
  };
  VT.recentCritical = function (a) {
    const R = peek(a);
    return !!(R && R.critUsedT > 0);
  };
  /* ---- THE HURT BODY: what his open holes do to how he stands and moves,
     handed to the rig every tick (entities/meleeposes.js hurtPose reads
     ch._hurt): a hand pressed on a hole in the trunk and the hunch over it,
     an arm that hangs, the sag of the blood going, the flinch when rounds go
     past him or another one goes in. 0..1 each. */
  function hurtOff(a) { const ch = rigOf(a); if (ch && ch._hurt) ch._hurt.on = false; }
  function hurtOf(R, a) {
    const ch = rigOf(a);
    if (!ch) return;
    let gut = 0, chest = 0, armL = 0, armR = 0;
    for (let i = 0; i < R.bleeds.length; i++) {
      const b = R.bleeds[i];
      if (b.band >= 0.5) continue;
      const k = clamp01(0.45 + (b.rate0 || b.rate) * 70) * clamp01(b.rate / Math.max(1e-5, (b.rate0 || b.rate)) * 1.5);
      if (b.zone === "abdomen") gut = Math.max(gut, k);
      else if (b.zone === "chest") chest = Math.max(chest, k);
      else if (b.zone === "neck") chest = Math.max(chest, k);
      else if (b.zone === "armL") armL = Math.max(armL, k);
      else if (b.zone === "armR") armR = Math.max(armR, k);
    }
    const w = weak(R);
    const since = clock - R.lastHitT;
    // (a blow has its own answer, the head thrown by it: the flinch pressed his chin down on it and he looked at his shoes)
    let fl = since >= 0 && since < 0.6 && R.fistT !== R.lastHitT ? 1 - since / 0.6 : 0;
    if (CBZ.suppressionLevel) { try { fl = Math.max(fl, CBZ.suppressionLevel(a) || 0); } catch (e) { /* gunfx off */ } }
    const fp = isPlayer(a) && CBZ.fps && CBZ.fps.active;   // first person: your view, not a pose
    const on = !fp && state(a) === "ok" && (gut + chest + armL + armR + w + fl) > 0.02;
    let H = ch._hurt;
    if (!on) { if (H) H.on = false; return; }
    if (!H) H = ch._hurt = { on: false, gut: 0, chest: 0, armL: 0, armR: 0, weak: 0, flinch: 0 };
    H.on = true; H.gut = gut; H.chest = chest; H.armL = armL; H.armR = armR; H.weak = w; H.flinch = fl;
  }
  function reset(a) {
    a = real(a);
    hurtOff(a);
    const R = a && a._vt;
    if (!R) return;
    if (R.band) cancel(R);
    clearWraps(R);
    for (let k = 0; k < R.bleeds.length; k++) R.bleeds[k].closed = true;   // their wounds in gore.js stop
    const i = LIST.indexOf(R);
    if (i >= 0) LIST.splice(i, 1);
    a._vt = null;
  }
  VT.reset = reset;

  function tick(dt) {
    if (!(dt > 0)) return;
    if (dt > 0.1) dt = 0.1;
    clock += dt;
    for (let i = LIST.length - 1; i >= 0; i--) {
      const R = LIST[i];
      if (!R.a || R.a._vt !== R) { LIST.splice(i, 1); R.live = false; continue; }
      let keep = true;
      try { keep = tickOne(R, dt); } catch (e) { keep = false; }
      if (!keep && LIST[i] === R && !R.band && !R.medicOf) {
        // quiet: stop walking him (his record stays for state())
        LIST.splice(i, 1); R.live = false;
        hurtOff(R.a);
        if (R.dead && R.bleeds.length === 0) { /* corpse done pouring */ }
      }
    }
  }
  VT.tick = tick;
  VT.now = function () { return clock; };

  function poses(dt) {
    for (let i = 0; i < LIST.length; i++) { const R = LIST[i]; if (R.band) { try { poseBandage(R, dt); } catch (e) { /* no rig */ } } }
    try { sight(dt); } catch (e) { /* no DOM */ }
  }
  VT.poses = poses;

  if (CBZ.onUpdate) {
    CBZ.onUpdate(57, function (dt) { if (!CBZ.game || CBZ.game.state === "playing") tick(dt); });
    // after every animChar and the strike pass (86): the bandaging hands
    CBZ.onUpdate(88, function (dt) { if (!CBZ.game || CBZ.game.state === "playing") poses(dt); });
  }
})();
