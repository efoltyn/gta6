/* ============================================================
   systems/combat_iq.js — HOW WELL A PERSON FIGHTS.

   OWNER (2026-07-27, verbatim): "make npcs better at fighting — both
   throwing punches and shooting — and make some of them shoot first
   sometimes. rn they are really bad at shooting and when shot at, a group
   of them all with guns its just chaos, they dont make a good effort at
   staying alive and attacking me. This is IMPROVING THEIR LOGIC — not
   nerfing the player, not better hp, not more damage. maybe you make it so
   much better it has to do LESS damage lol. npcs with guns better at
   fighting the user; and better guns better fighting — an npc with a pistol
   is not gonna be that powerful, but a soldier with an AK or a terrorist
   with an AK or SWAT can be more powerful."

   THE BEFORE-STATE, NAMED HONESTLY (all four are arithmetic, not taste):

   (1) AN ARMED PED NEVER FIRED PAST 9.4 METRES. peds.js move() gates the
       trigger on `d <= want + 0.4` with `want = ped.armed ? 9 : 1.7`
       (peds.js ~4889), while npcAttack itself allows 26. So every rifleman
       in this game WALKED INTO PISTOL RANGE before taking a shot. That is
       most of what "they are really bad at shooting" actually was.

   (2) NOBODY TOOK TURNS. Every shooter who reached the band fired on its
       own cooldown, immediately, forever. N gunmen = N x the DPS and N
       bodies standing in the open. That is the chaos: four gangers put out
       ~51 HP/s and killed a full-health player in 2.0 s, and not one of
       them was doing anything a person would do.

   (3) THE COVER CODE WAS DEAD. squadai.js's coverBias scanned
       `cols[0 .. 64]` — the FIRST 64 entries of the GLOBAL collider array,
       i.e. whatever the world builder happened to push first, essentially
       never within 9 m of the shooter. CBZ.queryCollidersNear (a real
       grid-accelerated broadphase) has existed in physics.js the whole
       time and no combat code called it. So "they dont make a good effort
       at staying alive" was literally true: the wall the man was standing
       next to was invisible to him.

   (4) A GUN WAS A DAMAGE NUMBER, NOT A SKILL. peds.js's NPC_GUN table has
       exactly ONE row (AK-47: 19 dmg vs the 14 default). Reaction time,
       settle, burst length, accuracy and cover discipline were IDENTICAL
       for a terrified shop clerk holding a looted pistol and a soldier
       with a rifle. There was no way for "better guns better fighting" to
       be true, because nothing about the gun touched the fighting.

   WHAT THIS FILE IS. One shared answer to "how competent is this person in
   a fight", consumed by every armed-NPC brain — peds.js, police.js,
   gangs.js — with NO per-file fork. It is a LAYER, never an owner: it
   writes actor.target (the field every brain already steers by) and
   answers questions; it never spawns, never damages, never draws.

     CBZ.combatIQ.profile(a)              -> the competence row for this person
     CBZ.combatIQ.shot(a, tgt, d, dt, dmg)-> { fire, hit, dmg }  THE fire gate
     CBZ.combatIQ.cover(a, tx, tz)        -> { x, z } real cover, or null
     CBZ.combatIQ.slot(a, tgt, dt)        -> "fire" | "flank" | "cover" | "hold"
     CBZ.combatIQ.posture(a, tgt, dt)     -> steers actor.target; returns the slot
                                             (a._holdAt = {x, z}: he fights from there)
     CBZ.combatIQ.moveGate(a,tgt,d,slot)  -> { halt } stop-to-shoot contract (city)
     CBZ.combatIQ.planted(a) / drives(a)  -> is this body holding a picked position
     CBZ.combatIQ.geom                    -> walk/fire segment tests vs the colliders
     CBZ.combatIQ.shootFirst(a, tgt)      -> may this person open unprovoked
     CBZ.combatIQ.melee(a, tgt, dt)       -> "close"|"circle"|"guard"|"windup"|
                                             "swing"|"recover"|"backstep"
     CBZ.combatIQAudit()                  -> the ratchet

   THE TABLE IS A DPS LADDER, AND THAT IS THE POINT. Every cell of TIER_DPS
   is "how much health per second does this person take off a standing
   target at 10 m". It is the ONE number the whole competence model is
   solved against, so a change to a cell is a change to a TIME-TO-KILL you
   can read off the page — never an accuracy tweak whose consequences you
   discover in play. Per-hit damage is DERIVED from it against whatever
   damage the caller was already going to deal:

       secPerRound = the rhythm shot() REALLY produces (see profile(): the
                     discipline-modified burst/recycle and the per-person
                     de-sync phase, not the raw table numbers)
       rawDps      = hit10 * callerDamage / secPerRound
       dmgMul      = clamp(min(cellDps, DPS_CAP) / rawDps, 0.35, 1.6)
       dmg         = min(callerDamage * dmgMul, DPS_CAP * secPerRound / hit10)

   so RAISING a tier's hit rate automatically LOWERS its per-hit damage —
   the owner's sanctioned counterweight, applied by construction instead of
   by hand. DPS_CAP (26) is the hard invariant, and it is enforced on the
   RESULT rather than merely preferred: NO configuration of role x weapon x
   caller damage may out-damage the SWAT officer who already ships (measured
   26.2 HP/s). A soldier with a rifle is more dangerous than he was; he is
   still less dangerous than the SWAT unit the game has shipped for months.

   MEASURED, at 10 m, one shooter, standing target, 100 hp time-to-kill:
     civ + pistol      7.9 s -> 25.0 s     (a scared clerk stops being a turret)
     thug + pistol     7.9 s -> 14.3 s
     thug + AK         7.9 s ->  7.7 s     (UNCHANGED — the street is as it was)
     beat cop         10.5 s -> 10.5 s     (UNCHANGED)
     elite + AK        7.9 s ->  4.5 s     (the owner's soldier/terrorist)
     SWAT + SMG        3.8 s ->  4.0 s     (the ceiling, very slightly softer)
   and the number that actually decides how a firefight FEELS — four armed
   gangers on one target — goes 2.0 s -> 3.8 s, because at most two of them
   hold the fire token at a time. Each man got smarter; the mob got fairer.

   DETERMINISM: per-person traits (who is the eager one, which way he
   circles) come from CBZ.hash01 on the body's stable spawn seed, so the
   same man is always the same man. Moment-to-moment rolls use a local
   seeded LCG — never Math.random, never a shared world stream.

   Flags — every layer is a one-line revert:
     NPC_COMBAT_IQ     master (default ON)
     NPC_IQ_TIERS      the competence/DPS table
     NPC_IQ_COVER      real collider-derived cover
     NPC_IQ_SQUAD      the shooter token + spacing + suppression
     NPC_IQ_SHOOTFIRST unprovoked openings
     NPC_IQ_MELEE      the punch exchange
     NPC_IQ_POSITIONS  firing positions + stop-to-shoot + hide (CITY ONLY —
                       see block 3b; battle.html's posture path is untouched)
     NPC_IQ_COP_POSITIONS  police.js routes its shoot-posture walk through
                       posture()/positions too (arrest/challenge/tackle
                       choreography untouched; needs NPC_IQ_POSITIONS)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const C = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (C.NPC_COMBAT_IQ == null) C.NPC_COMBAT_IQ = true;
  if (C.NPC_IQ_TIERS == null) C.NPC_IQ_TIERS = true;
  if (C.NPC_IQ_COVER == null) C.NPC_IQ_COVER = true;
  if (C.NPC_IQ_SQUAD == null) C.NPC_IQ_SQUAD = true;
  if (C.NPC_IQ_SHOOTFIRST == null) C.NPC_IQ_SHOOTFIRST = true;
  if (C.NPC_IQ_MELEE == null) C.NPC_IQ_MELEE = true;
  if (C.NPC_IQ_POSITIONS == null) C.NPC_IQ_POSITIONS = true;
  if (C.NPC_IQ_COP_POSITIONS == null) C.NPC_IQ_COP_POSITIONS = true;   // police.js consumes (its shoot-posture walk)

  function on() { return C.NPC_COMBAT_IQ !== false; }
  // the position layer is a CITY brain: battle.html consumes posture() for its
  // beloved chase-and-retreat (BATTLE-GRAND-PLAN: "do not lose it") and runs
  // its own wall projection, so every 3b/3c line below is inert off-city.
  // THE JAIL COUNTS AS A CITY HERE (2026-10-20, owner: "they run towards you
  // instead of shooting at you from far away"). Cell Block Z's screws and its
  // armed cons fight through posture() too (entities/guards.js gunfight,
  // systems/brain_prison.js engage) on the same physics.js colliders, so the
  // position layer (pick a spot, plant, peek, hide) is theirs as well. Only
  // battle.html keeps its old chase-and-retreat math.
  function cityMode() { const m = CBZ.game && CBZ.game.mode; return m === "city" || m === "escape"; }

  // seeded LCG for moment-to-moment rolls (own stream — never a world stream)
  let _s = 1013904;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  // stable per-person trait. Reuses peds.js's OWN _roleSeed fields when they
  // exist (and seeds them the same way when they do not), so "the eager one"
  // and "which way he circles" survive the body walking around, and peds.js's
  // roleHash and ours can never disagree about who a person is.
  function trait(a, salt) {
    if (!a) return 0.5;
    if (a._roleSeedX == null) { a._roleSeedX = a.pos ? a.pos.x : 0; a._roleSeedZ = a.pos ? a.pos.z : 0; }
    return CBZ.hash01 ? CBZ.hash01(a._roleSeedX, a._roleSeedZ, salt) : 0.5;
  }
  function nowMs() { return CBZ.now != null ? CBZ.now : (typeof performance !== "undefined" ? performance.now() : 0); }

  // ============================================================
  //  1. THE TABLE.  ROLE rows x WEAPON columns. Adding a trade or a gun is
  //     a ROW — never a branch, never a name test in a consumer.
  // ============================================================

  // ROLE: what the person's training is worth.
  //   react  s   sight -> first trigger pull (a civilian hesitates)
  //   settle s   how long the aim takes to stop wandering after a swing
  //   acc    0-1 settled hit probability at 10 m before the weapon modifies it
  //   disc   0-1 discipline: burst integrity, token compliance, de-sync
  //   cover  0-1 how well they use the wall they are standing next to
  //   nerve  0-1 hp fraction at which they break for cover / fall back
  //   eager  0-1 propensity to open fire unprovoked (see shootFirst)
  //   melee  0-1 guard/circle/backstep quality in a fistfight
  const ROLE = {
    civ:   { react: 0.85, settle: 1.30, acc: 0.34, disc: 0.10, cover: 0.15, nerve: 0.62, eager: 0.00, melee: 0.12 },
    thug:  { react: 0.55, settle: 0.90, acc: 0.46, disc: 0.32, cover: 0.40, nerve: 0.42, eager: 0.16, melee: 0.42 },
    pro:   { react: 0.38, settle: 0.62, acc: 0.58, disc: 0.55, cover: 0.62, nerve: 0.30, eager: 0.22, melee: 0.60 },
    elite: { react: 0.26, settle: 0.42, acc: 0.70, disc: 0.78, cover: 0.80, nerve: 0.20, eager: 0.30, melee: 0.78 },
    swat:  { react: 0.20, settle: 0.34, acc: 0.80, disc: 0.90, cover: 0.88, nerve: 0.16, eager: 0.06, melee: 0.86 },
  };

  // WEAPON: what the tool is worth. burst/rate/recycle ARE the fire rhythm;
  // lo/hi is the distance band the carrier tries to hold (this is what stops
  // a rifleman walking into knife range and what pushes a shotgun IN).
  const KICK = { pistol: 0.35, smg: 0.3, rifle: 0.5, lmg: 0.5, shotgun: 1, sniper: 1 };       // how hard it comes back into him
  const WEAP = {
    // (mag: rounds before he has to change it; load: how long that takes him; shells: he feeds it one at a time)
    none:    { burst: 0, rate: 0.30, recycle: 1.00, accMul: 0.00, falloff: 0.000, lo: 0,  hi: 2.2, cls: "none" },
    pistol:  { burst: 2, rate: 0.22, recycle: 1.05, accMul: 0.86, falloff: 0.030, lo: 5,  hi: 14,  cls: "pistol", mag: 14, load: 1.8 },
    smg:     { burst: 4, rate: 0.10, recycle: 0.95, accMul: 0.80, falloff: 0.034, lo: 5,  hi: 16,  cls: "smg", mag: 30, load: 2.2 },
    shotgun: { burst: 1, rate: 0.55, recycle: 0.75, accMul: 1.05, falloff: 0.075, lo: 3,  hi: 10,  cls: "shotgun", mag: 6, load: 3.0, shells: 4 },
    rifle:   { burst: 3, rate: 0.13, recycle: 0.90, accMul: 1.00, falloff: 0.018, lo: 9,  hi: 26,  cls: "rifle", mag: 30, load: 2.4 },
    lmg:     { burst: 6, rate: 0.09, recycle: 1.35, accMul: 0.72, falloff: 0.026, lo: 8,  hi: 24,  cls: "lmg", mag: 100, load: 4.6 },
    sniper:  { burst: 1, rate: 0.90, recycle: 1.80, accMul: 1.30, falloff: 0.006, lo: 16, hi: 46,  cls: "sniper", mag: 5, load: 3.2 },
  };

  // THE DPS LADDER — health per second taken off a standing target at 10 m.
  // This is the one place a fight's lethality is authored. See the header for
  // the time-to-kill table it produces and how per-hit damage is derived.
  const TIER_DPS = {
    civ:   { pistol: 4.0,  smg: 5.5,  shotgun: 5.0,  rifle: 6.5,  lmg: 6.0,  sniper: 3.5,  none: 0 },
    thug:  { pistol: 7.0,  smg: 10.0, shotgun: 8.5,  rifle: 13.0, lmg: 11.0, sniper: 6.0,  none: 0 },
    pro:   { pistol: 9.5,  smg: 14.0, shotgun: 11.5, rifle: 17.0, lmg: 15.0, sniper: 8.0,  none: 0 },
    elite: { pistol: 11.5, smg: 19.0, shotgun: 15.0, rifle: 22.0, lmg: 20.0, sniper: 10.0, none: 0 },
    swat:  { pistol: 13.0, smg: 25.0, shotgun: 18.0, rifle: 25.0, lmg: 23.0, sniper: 12.0, none: 0 },
  };
  // THE FAIRNESS INVARIANT. Nothing this file can be configured to produce may
  // out-damage the SWAT officer the game already shipped (measured 27 HP/s;
  // 26 is that value with the burst structure's own duty cycle applied). A new
  // role row physically cannot create an unkillable soldier.
  const DPS_CAP = 26;

  // weapon name -> column. The strings are whatever the world already writes
  // into actor.weapon (peds.js, police.js, gangs.js, militia bodies).
  function weaponClass(a) {
    if (!a || !a.armed) return "none";
    const w = a.weapon;
    if (!w) return a.swat ? "smg" : "pistol";
    const n = String(w).toLowerCase();
    if (n.indexOf("sniper") >= 0) return "sniper";
    if (n.indexOf("lmg") >= 0 || n.indexOf("machine gun") >= 0) return "lmg";
    if (n.indexOf("shotgun") >= 0) return "shotgun";
    if (n.indexOf("ak") >= 0 || n.indexOf("rifle") >= 0 || n.indexOf("carbine") >= 0 || n.indexOf("m4") >= 0) return "rifle";
    if (n.indexOf("smg") >= 0 || n.indexOf("uzi") >= 0 || n.indexOf("mac") >= 0 || n.indexOf("mp5") >= 0) return "smg";
    if (n.indexOf("pistol") >= 0 || n.indexOf("revolver") >= 0 || n.indexOf("eagle") >= 0 || n.indexOf("glock") >= 0) return "pistol";
    if (n.indexOf("bat") >= 0 || n.indexOf("knife") >= 0 || n.indexOf("machete") >= 0 || n.indexOf("pipe") >= 0) return "none";
    return "pistol";
  }

  // WHO this person is, in the only vocabulary that matters here: training.
  // Reads fields the world ALREADY writes — no new tag, no spawner edit, so a
  // soldier in island_military.js and a SWAT officer in police.js both land in
  // the right row without either file knowing this table exists.
  function roleTier(a) {
    if (!a) return "civ";
    if (a.swat) return "swat";
    // trained forces: army/militia/state security read off the rank field the
    // world already keeps (militia.js declares rankField "milRank").
    if (a.milRank || a.kind === "military" || a.kind === "militia" || a.kind === "soldier") return "elite";
    if (a.kind === "cop") {
      // rank IS a verb (city/factions.js): an officer who may commit the
      // tactical unit trains like one. Degrade-safe — rankKnows answers false
      // for an undeclared org, so a stripped build reads every cop as "pro".
      if (CBZ.rankKnows && CBZ.rankKnows("police", "swat") && CBZ.rankCan && CBZ.rankCan(a, "police", "swat")) return "elite";
      return "pro";
    }
    if (a.contractOn || a.hitman) return "elite";              // paid to do exactly this
    if (a.rampage) return "thug";                              // unhinged, not trained
    // a paid detail on a principal is hired protection, and hired protection
    // that cannot shoot is not protection (city/power.js).
    if (a._vipGuard || a.vipLvl || a._protUnit) return "elite";      // (whoever is hired to stand between a man and a gun)
    // GANG BEFORE GUARD, AND THIS ORDER IS LOAD-BEARING. `a.guard` is a LEASH
    // POINT, not a job — gangs.js's war-shape stamps one on every fighter it
    // positions, so testing it first would silently promote a rank-and-file
    // ganger to the trained tier the moment his crew took formation.
    if (a.gang) {
      const r = a.rank || 0;
      if (r >= 3) return "elite";                              // enforcer / brass
      if (r >= 1) return "pro";                                // made
      return "thug";
    }
    if (a.kind === "security" || a.kind === "guard" || a.kind === "warden" || a.guard) return "pro";
    if (a.archetype === "dealer" || a.archetype === "crook" || (a.aggr || 0) >= 0.88) return "thug";
    if ((a.aggr || 0) >= 0.72) return "thug";
    return "civ";                                              // a person holding a gun, not a gunman
  }

  // the composed row, cached on the actor. profile() is on the hot path (every
  // posture, every shot, every npcAttack), so the CHEAP checks gate it: the
  // weapon string and the armed flag cover every common change, and a slow
  // revalidation catches the rare ones (a promotion mid-fight) without paying
  // a string build and two rank lookups per call.
  function profile(a) {
    if (!a) return null;
    const t = nowMs();
    if (a._iqP && a._iqW === a.weapon && a._iqPA === (a.armed ? 1 : 0) && t < (a._iqPT || 0)) return a._iqP;
    const cls = weaponClass(a);
    const tier = roleTier(a);
    a._iqW = a.weapon; a._iqPA = a.armed ? 1 : 0; a._iqPT = t + 3000;
    // OPEN COUNTRY. The bands below are a street's: a rifle opens at 26 m because
    // there is a corner at 30. A man who fights where there is none may be given
    // his own reach (a._reach, metres; a rifle, a machine gun). He opens there, and
    // his rounds halve every 20 m past the first ten (hitChance): at 60 m one in
    // twelve finds you, at the end of it one in twenty-five.
    const far = a._reach > 0 && (cls === "rifle" || cls === "lmg" || cls === "sniper" || cls === "ak") ? a._reach : 0;
    const key = tier + "|" + cls + (far ? "|" + far : "");
    if (a._iqKey === key && a._iqP) return a._iqP;
    const R = ROLE[tier] || ROLE.civ, W = WEAP[cls] || WEAP.pistol;
    const dps = (TIER_DPS[tier] || TIER_DPS.civ)[cls] || 0;
    // THE SOLVE MUST USE THE RHYTHM shot() ACTUALLY PRODUCES, not the table's
    // raw burst/recycle. Discipline lengthens the burst and shortens the
    // recycle, and every person carries a stable de-sync PHASE on the recycle —
    // solving against the unmodified numbers put a civilian's real output at
    // 44% of its cell and a SWAT officer's at 105%. These three lines mirror
    // shot() exactly; if you change the rhythm there, change it here.
    const phase = 0.82 + trait(a, 0x5EE7) * 0.36;
    const eBurst = Math.max(1, Math.round(W.burst * (0.65 + R.disc * 0.35)));
    const inCd = W.rate * (1.15 - R.disc * 0.25);
    const reCd = W.recycle * (1.25 - R.disc * 0.45) * phase;
    const spr = ((eBurst - 1) * inCd + reCd) / eBurst;         // mean seconds per round
    const p = {
      tier: tier, cls: cls,
      react: R.react, settle: R.settle, disc: R.disc, cover: R.cover,
      nerve: R.nerve, eager: R.eager, meleeIQ: R.melee,
      burst: W.burst, rate: W.rate, recycle: W.recycle,
      // lo/hi is the band the carrier will FIGHT in; `pref` is where it wants to
      // stand inside it. Without the separate preferred hold a shooter that
      // approaches from outside stops at the far edge of its own band and then
      // trades at the worst accuracy the falloff allows — technically "in band",
      // practically the flat-9 bug wearing a rifle's clothes.
      lo: W.lo, hi: W.hi, pref: W.lo + (W.hi - W.lo) * 0.42, falloff: W.falloff,
      // settled hit probability at 10 m — the anchor the damage solve uses
      hit10: Math.max(0.05, Math.min(0.92, R.acc * W.accMul)),
      acc: R.acc, accMul: W.accMul,
      secPerRound: spr,
      dps: Math.min(dps, DPS_CAP),
      mag: W.mag || 0, load: W.load || 0, shells: W.shells || 1,
    };
    if (far > p.hi) { p.hi = far; p.far = true; }
    a._iqKey = key; a._iqP = p;
    return p;
  }
  // hit probability for this shooter at this range, right now.
  //   settleFrac: a shooter who just swung onto you is measurably worse than
  //   one who has been holding the line — that beat IS the reaction window.
  function hitChance(a, p, dist, tgt) {
    const held = a._iqAimT || 0;
    const settleFrac = 0.45 + 0.55 * Math.min(1, p.settle > 0 ? held / p.settle : 1);
    let h = p.far ? p.hit10 * settleFrac * Math.pow(0.5, Math.max(0, dist - 10) / 20) : p.hit10 * settleFrac - p.falloff * Math.max(0, dist - 10);
    // a sprinting target is a harder target — the ONE bit of the old cop math
    // worth keeping, generalised to every shooter instead of only the police.
    if (tgt && (tgt.isPlayer ? (CBZ.player && CBZ.player.sprint) : (tgt.speed || 0) > 3.4)) h *= 0.72;
    // SHOOTING ON THE RUN IS A SPRAY. The moving penalty is what turns "you
    // would stop to shoot" from advice into the best available play — a
    // planted man simply out-hits a running one, so the position layer's
    // plant is arithmetic self-interest, not choreography. City-only:
    // battle.html balances its armies around trading on the move. Gated on
    // NPC_IQ_POSITIONS with the rest of 3b/3c so ?cfg_NPC_IQ_POSITIONS=0 is
    // a TRUE one-line revert (and the A/B rig's before side is honest).
    if (cityMode() && C.NPC_IQ_POSITIONS !== false) { const ms = a.speed || 0; if (ms > 2.4) h *= 0.55; else if (ms > 1.1) h *= 0.8; }
    // suppressed shooters shoot worse. This is what makes covering fire mean
    // something instead of being a decorative word in a comment.
    if ((a._iqSupp || 0) > 0) h *= 0.62;
    // how much of him there is to hit: nothing but the top of a cap over the wall, or a head and a gun round the corner
    const S = tgt && tgt._iqSol, ch = S && tgt.char;
    if (ch && ch.soldier === S) {
      if (S.cover) h *= S.cover.peek < 0.5 ? 0.12 : 0.6;
      else if (ch._sKn > 0.5 && dist > 9) h *= 0.8;
      else if (S.stance === "prone") h *= 0.5;
    }
    return Math.max(0.04, Math.min(0.92, h));
  }

  // ============================================================
  //  2. THE FIRE GATE — one call replaces every consumer's "roll a dice by
  //     distance" line. Owns the reaction beat, the aim settle, the burst
  //     rhythm and the derived damage. Returns { fire, hit, dmg, cd }.
  // ============================================================
  CBZ.combatIQ = CBZ.combatIQ || {};
  const IQ = CBZ.combatIQ;
  IQ.ROLE = ROLE; IQ.WEAP = WEAP; IQ.TIER_DPS = TIER_DPS; IQ.DPS_CAP = DPS_CAP;
  IQ.fighters = IQ.fighters || [];
  IQ.profile = function (a) { return C.NPC_IQ_TIERS === false ? null : profile(a); };

  /* ============================================================ THE SIGHT
     A NEW QUERY, AND ONLY A NEW QUERY. Nothing above changes: every existing
     caller of profile() / shot() / posture() gets the byte-identical numbers
     it got before. This file is shared by every armed body in the city and a
     balance change here is a change to the whole street.

     WHAT IT ANSWERS. The WEAP table's `lo`/`hi`/`falloff` columns were authored
     off actor.weapon STRINGS — "ak", "rifle", "sniper" — at a time when no
     weapon in this engine had a sight on it. So they describe a man shooting
     over IRON SIGHTS, and the one row that implies glass (sniper) does it by
     name rather than by hardware. Now that weapon-data.js states which optic is
     bolted to which weapon, "the man you hand the sniper to is the man who
     kills at 300 m" is answerable without re-typing the ladder.

     THE NUMBER THAT MATTERS IS AIMING ERROR, in radians, and it is a real
     physical quantity: the angular size of the thing you are aligning. An M4
     front post is about 2 mm wide at a 60 cm sight radius, so it subtends
     3.3 mrad — at 300 m that post covers a metre of ground and the target is
     BEHIND it. A 2 MOA red dot is 0.58 mrad and a magnified reticle finer
     still; past that, what is left is the shooter's own hold. That is the
     whole reason irons stop working at distance and glass does not, and it is
     one table:

       reach     = 0.5 m of torso / err  — the range at which the SIGHT alone
                   covers the target. 152 m over irons, 500 m behind a dot.
       reachMul  = sqrt(err_iron / err)  — how much further this sight carries,
                   relative to the irons the WEAP row assumes.

     THE SQUARE ROOT IS A FIT AND IS LABELLED AS ONE. WEAP.falloff is a LINEAR
     term (hit chance loses `falloff` per metre past 10), and a linear model
     cannot be scaled by a ratio derived from an inverse-square-ish quantity
     without going somewhere silly: the raw 6.6x an M3A has over an M4's post
     puts a sniper's zero-hit range past a kilometre, on a battlefield 340 m
     across. sqrt lands the M24 at ~520 m, which is inside the field and inside
     the weapon's own listed 240 m range. Consumers apply it themselves —
     warlord/battle.js divides p.falloff by it and multiplies p.hi — so this
     query stays a pure read and cannot move anybody's balance by existing. */
  const AIM_ERR = {
    none: 0.0060,      // pointing a weapon with no sight line at all
    iron: 0.0033,      // 2 mm front post at a 600 mm sight radius (M4/AK class)
    dot:  0.0010,      // 2 MOA dot (0.58 mrad) plus the wobble of finding it
    mgo:  0.00060,     // Trijicon M145 3.4x, chevron
    acog: 0.00050,     // Trijicon TA31 4x, chevron
    m3a:  0.00030,     // Leupold Ultra M3A 10x, mil-dot
  };
  const TORSO_W = 0.5;                 // metres across a man's chest
  IQ.sight = function (a) {
    let opt = null;
    const row = (a && a.wid && CBZ.weaponById) ? CBZ.weaponById(a.wid) : null;
    if (row && CBZ.weaponOptic) opt = CBZ.weaponOptic(row);
    if (!opt) {
      // no weapon row (a city body carrying a NAME, not an id): the class's
      // own assumption. Everything is irons except the sniper, which is a
      // sniper because of what is on top of it.
      const cls = weaponClass(a);
      opt = { id: cls === "sniper" ? "m3a" : (cls === "none" ? "none" : "iron"), mag: cls === "sniper" ? 10 : 1 };
    }
    const err = AIM_ERR[opt.id] != null ? AIM_ERR[opt.id] : AIM_ERR.iron;
    return {
      optic: opt.id,
      mag: opt.mag || 1,
      err: err,
      reach: TORSO_W / err,
      reachMul: Math.sqrt(AIM_ERR.iron / err),
    };
  };
  IQ.tierOf = roleTier;
  IQ.weaponClass = weaponClass;

  let _shots = 0, _fires = 0;

  // ONE TIMER, NOT TWO. Every consumer already owns a fire cooldown it ticks
  // itself (peds.js attackCD, police.js shootCD), so this layer must never
  // grow a second one — that is the parallel-bookkeeping trap. aimTick advances
  // the per-frame state (reaction, settle, suppression); shot() reads it and
  // hands back the cooldown the CALLER writes into the field it already has.
  IQ.aimTick = function (a, tgt, dt) {
    if (!a || !on()) return;
    const p = profile(a);
    if (!p) return;
    dt = dt || 0;
    // IDEMPOTENT PER FRAME. posture() and shot() may both run on the same
    // actor in the same frame (a cop does); CBZ.now is stamped once per frame
    // by core/loop.js, so it is exactly the guard that keeps the reaction beat
    // from ticking twice and halving itself.
    const fr = nowMs();
    if (a._iqTickF === fr) dt = 0; else a._iqTickF = fr;
    // AIM SETTLE resets the moment the shooter swings onto a different mark.
    if (a._iqAimOn !== tgt) {
      a._iqAimOn = tgt; a._iqAimT = 0;
      // REACTION: a civilian needs most of a second to decide to pull; a SWAT
      // officer a fifth of one. Nobody fires on the frame they first see you.
      a._iqReact = p.react * (0.8 + trait(a, 0x2EAC) * 0.4);
      a._iqBurst = 0;
      a._iqBear = null;                 // a new mark is a new arc (see posture)
    }
    a._iqAimT = (a._iqAimT || 0) + dt;
    if ((a._iqReact || 0) > 0) a._iqReact -= dt;
    if ((a._iqSupp || 0) > 0) a._iqSupp -= dt;
    if ((a._iqCovering || 0) > 0) a._iqCovering -= dt;
    if ((a._iqFiredT || 0) > 0) a._iqFiredT -= dt;             // the plant window (3c)
    // A RUNNER NEVER SETTLES. Sprinting between positions caps the aim settle
    // at 40% of full — the other half of the stop-to-shoot arithmetic (see
    // hitChance). City-only for the same battle.html reason as there, and
    // flag-gated with it so the revert reverts everything.
    if (cityMode() && C.NPC_IQ_POSITIONS !== false && (a.speed || 0) > 2.4 && (a._iqAimT || 0) > p.settle * 0.4) a._iqAimT = p.settle * 0.4;
  };

  // dmg: whatever the CALLER was already going to deal. We return it scaled so
  // the shooter's output lands on its table cell — never a number of our own.
  // Call ONLY when the caller's own cooldown has elapsed; write `cd` back into
  // that same cooldown field.
  IQ.shot = function (a, tgt, dist, dt, dmg) {
    const p = (on() && C.NPC_IQ_TIERS !== false) ? profile(a) : null;
    if (!p || p.cls === "none") return null;                   // caller keeps its old path
    IQ.aimTick(a, tgt, dt || 0);
    if ((a._iqReact || 0) > 0) return { fire: false, hit: 0, dmg: 0, cd: a._iqReact };
    if (cityMode() && p.mag) {
      const t = nowMs();
      if (a._iqLoad > t) return { fire: false, hit: 0, dmg: 0, cd: (a._iqLoad - t) / 1000 };
      if (a._iqMag == null) a._iqMag = Math.ceil(p.mag * (0.45 + 0.55 * trait(a, 0x3A60)));
      if (a._iqMag <= 0) { reload(a, p, t); return { fire: false, hit: 0, dmg: 0, cd: p.load }; }
      a._iqMag--;
    }

    // BURST RHYTHM. Inside a burst the rounds come at `rate`; between bursts
    // the shooter recycles. Discipline shortens the recycle and lengthens the
    // burst; a panicky civilian dumps single wild rounds on a long pause.
    const bLeft = (a._iqBurst | 0);
    let cd;
    if (bLeft > 0) { a._iqBurst = bLeft - 1; cd = p.rate * (1.15 - p.disc * 0.25); }
    else {
      // DE-SYNC: a stable per-person phase so a crew never reloads in unison.
      const phase = trait(a, 0x5EE7);
      a._iqBurst = Math.max(0, Math.round(p.burst * (0.65 + p.disc * 0.35)) - 1);
      cd = p.recycle * (1.25 - p.disc * 0.45) * (0.82 + phase * 0.36);
      // SUPPRESSION: a token holder covering a moving ally shortens its cycle —
      // that is what "one covers while another moves" costs, and it is the only
      // reason the mover survives the open ground.
      if ((a._iqCovering || 0) > 0) cd *= 0.7;
      // TWO BURSTS AND DOWN. Who fights from behind something does not stand up out of it till he is hit
      if (a._iqPos && a._iqPos.cls === "cover" && a._iqPlant && cityMode()) {
        a._iqUpN = (a._iqUpN | 0) + 1;
        if (a._iqUpN >= ((a._iqSupp || 0) > 0 ? 1 : 2 + (trait(a, 0x2B52) * 2 | 0))) {
          a._iqUpN = 0; a._iqSpell = (a._iqSpell | 0) + 1;
          const rest = 0.9 + 1.3 * trait(a, 0x4D01 + (a._iqSpell & 7));
          a._iqDown = nowMs() + rest * 1000;
          cd = Math.max(cd, rest + 0.45);
        }
      }
    }
    _shots++;
    const hit = hitChance(a, p, dist, tgt);
    // DERIVED DAMAGE — the owner's sanctioned counterweight, by construction.
    const base = dmg != null ? dmg : 14;
    const spr = p.secPerRound;
    const rawDps = (p.hit10 * base) / (spr || 1);
    let mul = rawDps > 0 ? (p.dps / rawDps) : 1;
    if (mul < 0.35) mul = 0.35; else if (mul > 1.6) mul = 1.6;
    // THE CAP IS AN INVARIANT, NOT A PREFERENCE. The clamp above bounds how far
    // this layer will rewrite a caller's damage (a shared block that can
    // multiply a number by twenty is a block nobody can reason about), but a
    // caller passing an enormous base could still climb through it. So the
    // ceiling is enforced on the RESULT: nothing may out-damage the SWAT
    // officer this game already shipped, whatever the table or the caller says.
    let out = base * mul;
    const ceil = (DPS_CAP * spr) / (p.hit10 || 1);
    if (out > ceil) { out = ceil; mul = out / (base || 1); }
    let sure = hit;
    /* A BODYGUARD STOPS THE MAN WHO CAME FOR HIS. The ladder above is what a gun may do to YOU; against a gunman it made
       the Secret Service need forty seconds for one (2026-12-27: one shot in six, ten points each). */
    if (a._protUnit && tgt && !tgt.isPlayer) { sure = Math.min(0.92, hit + 0.3); out = Math.max(out, base * 1.9); }
    _fires++;
    // THE TRIGGER PULL OPENS A PLANT WINDOW: a person stops for the burst.
    // moveGate() (3c) hands this to every consumer's speed gate, which is the
    // literal "in general, you would stop to shoot". Harmless off-city — the
    // field decays in aimTick and nothing outside the city reads it.
    if (CBZ.soldier && CBZ.soldier.kick) CBZ.soldier.kick(bodyOf(a), KICK[p.cls]);
    if (C.NPC_IQ_POSITIONS !== false)
      a._iqFiredT = Math.min(0.9, 0.28 + (a._iqBurst | 0) * p.rate * (1.15 - p.disc * 0.25));
    return { fire: true, hit: sure, dmg: out, cd: cd, mul: mul, p: p };
  };

  function reload(a, p, t) {
    a._iqMag = p.mag; a._iqBurst = 0; a._iqUpN = 0;
    a._iqLoad = t + p.load * 1000; a._muzzleDown = a._iqLoad;
    const ch = bodyOf(a);
    if (ch && CBZ.soldier && CBZ.soldier.reload) CBZ.soldier.reload(ch, { dur: p.load, n: p.shells });
  }
  IQ.loading = function (a) { return !!a && a._iqLoad > nowMs(); };

  // the distance band this carrier wants to hold. A rifleman stops walking
  // into your shotgun; a shotgunner closes. peds.js's flat 9 was the bug.
  IQ.band = function (a) {
    const p = profile(a);
    if (!p) return null;
    return { lo: p.lo, hi: p.hi };
  };

  // ============================================================
  //  3. COVER — the wall you are standing next to, found for real.
  //
  //  CBZ.queryCollidersNear (physics.js) is a grid-accelerated broadphase over
  //  the SAME boxes the player collides with, so tonight's solidity wave is
  //  free raw material: anything honest enough to stop a body is honest enough
  //  to stop a bullet. ZERO RAYCASTS — the far-side point is placed along the
  //  threat->box axis and confirmed with one XZ slab test against the box that
  //  is meant to be doing the hiding. ~20-40 boxes of pure arithmetic, once
  //  per fighter per ~1.2 s.
  // ============================================================
  const _cols = [];
  const COVER_R = 12;          // how far a fighter will break for cover
  const COVER_MIN_H = 0.80;    // a man on one knee, bent down behind it (a kerb is not cover)
  const COVER_MIN_W = 0.7;     // a lamppost is not cover
  const BODY_R = 0.55;
  let _coverQ = 0, _coverHit = 0;

  // does the segment (ax,az)->(bx,bz) cross this box in XZ? physics.js's
  // per-box primitive: exact for an oriented wall (its real body, not the
  // bounding box a diagonal chord used to block a whole lane with).
  function segBox(ax, az, bx, bz, c) {
    if (CBZ.colliderRayT2) return CBZ.colliderRayT2(c, ax, az, bx - ax, bz - az, 0, 1) >= 0;
    // studio pages (battle/warlord) run without physics.js: plain XZ slab
    const dx = bx - ax, dz = bz - az;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) { if (ax < c.minX || ax > c.maxX) return false; }
    else { let a = (c.minX - ax) / dx, b = (c.maxX - ax) / dx; if (a > b) { const t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false; }
    if (Math.abs(dz) < 1e-6) { if (az < c.minZ || az > c.maxZ) return false; }
    else { let a = (c.minZ - az) / dz, b = (c.maxZ - az) / dz; if (a > b) { const t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false; }
    return true;
  }
  // measured from the GROUND under it when the record says where that is
  // (`gy`: NPC War's dunes put a sandbag wall's foot at y = 23, and "y0 under
  // 1.2 m" read sea level and called every one of them a floating rail)
  function tallEnough(c, fy) {
    if (c.y1 == null) return true;                              // undeclared span = a wall
    const base = c.gy != null ? c.gy : (fy || 0);
    const y0 = c.y0 != null ? c.y0 : base;
    if (c.y1 - base < COVER_MIN_H) return false;
    return y0 - base <= 0.35 || ((y0 - base) <= 1.2 && c.y1 - y0 >= COVER_MIN_H);
  }
  /* A STANDING CAR: he goes down behind the bonnet (the engine is what stops a
     round) or the boot, never the doors, which have a roof over them he cannot
     shoot across. physics.js keeps those boxes for the feet; they move with the
     car, so a man behind one that drives off is in the open. */
  const _carB = [];
  const carAt = (v) => Math.abs(v.v || 0) < 0.6 && !(CBZ.player && CBZ.player.driving && CBZ.player._vehicle === v);
  function addCars(cols, px, pz, R) {
    const L = CBZ.cityCars;
    if (!L || !L.length || !CBZ.carCollidersNear || !cityMode()) return;
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      if (!v || !v.pos || Math.abs(v.pos.x - px) > R || Math.abs(v.pos.z - pz) > R || !carAt(v)) continue;
      const B = CBZ.carCollidersNear(v.pos.x, v.pos.z, 3.2, null, _carB);
      let roof = null;
      for (let k = 0; k < B.length; k++) { const c = B[k]; if (c._car === v && c.y0 - c._base > 0.6 && !c._carBedWall && (!roof || c.y1 > roof.y1)) roof = c; }
      for (let k = 0; k < B.length; k++) {
        const c = B[k];
        if (c._car !== v || c === roof || c.y1 - c._base > LOW_H) continue;
        if (roof && Math.hypot(c.cx - roof.cx, c.cz - roof.cz) < Math.max(roof.hw, roof.hd)) continue;
        cols.push(c);
      }
    }
  }

  // the far side of a solid thing, relative to the threat. Cached per actor.
  IQ.cover = function (a, tx, tz, opts) {
    if (!on() || C.NPC_IQ_COVER === false) return null;
    if (!a || !a.pos || !CBZ.queryCollidersNear) return null;
    opts = opts || {};
    const now = nowMs();
    // on his way from one to the next, he goes there
    if (a._iqBound > now && a._iqCov) return a._iqCov;
    if (!opts.force && (a._iqCovT || 0) > now) return a._iqCov || null;
    // stable per-person throttle phase so a crew does not all re-probe on the
    // same frame (the classic "everything spikes together" cost pattern).
    a._iqCovT = now + 900 + trait(a, 0x0C07) * 700;
    _coverQ++;
    const R = opts.range || COVER_R;
    const px = a.pos.x, pz = a.pos.z, fy = a.pos.y || 0;
    const cols = CBZ.queryCollidersNear(px, pz, R, _cols);
    addCars(cols, px, pz, R);
    let best = null, bestScore = 1e9;
    const dThreatNow = Math.hypot(px - tx, pz - tz);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.minX == null || c === opts.not) continue;
      if (!tallEnough(c, fy)) continue;
      const w = c.maxX - c.minX, d = c.maxZ - c.minZ;
      if (w < COVER_MIN_W && d < COVER_MIN_W) continue;
      const cx = (c.minX + c.maxX) * 0.5, cz = (c.minZ + c.maxZ) * 0.5;
      // axis from the threat through the box: the hide point sits just past
      // the box on that line, so the box is between the body and the gun.
      let ax = cx - tx, az = cz - tz;
      const al = Math.hypot(ax, az);
      if (al < 0.001) continue;
      ax /= al; az /= al;
      // walk from the centre to the box surface along the axis, then stand off
      const ex = Math.abs(ax) > 1e-4 ? (w * 0.5) / Math.abs(ax) : 1e9;
      const ez = Math.abs(az) > 1e-4 ? (d * 0.5) / Math.abs(az) : 1e9;
      const reach = Math.min(ex, ez) + BODY_R + 0.25;
      const hx = cx + ax * reach, hz = cz + az * reach;
      const walk = Math.hypot(hx - px, hz - pz);
      if (walk > R) continue;
      // (no more men behind it than it has room for)
      if (full(a, c, ex < ez ? d : w)) continue;
      // confirm the box really is in the way from there (a thin fin edge-on is
      // not cover just because the arithmetic put a point behind it)
      if (!segBox(hx, hz, tx, tz, c)) continue;
      // prefer close cover, and cover that does not walk us INTO the gun
      const closing = Math.max(0, dThreatNow - Math.hypot(hx - tx, hz - tz));
      let score = walk + closing * 1.4;
      // STICKY: the wall you are already using outbids a marginally better
      // one. Re-probes used to flip a hurt man's chosen box every second or
      // two as he moved (each flip re-derives the hide AND peek points — a
      // goal-churn source the staged deaths were hiding), and no person
      // changes walls because a different one came up 80 cm closer.
      if (a._iqCov && a._iqCov.ref === c) score -= 4;
      if (opts.not) {
        // the next one on the way to him, no nearer than his gun likes
        const near = Math.hypot(hx - tx, hz - tz);
        if (closing < 2 || near < opts.lo || walkBlocked(px, pz, hx, hz, a, fy)) continue;
        score = walk * 0.5 + near * 0.6;
      }
      if (score < bestScore) { bestScore = score; best = { x: hx, z: hz, d: walk, ref: c }; }
    }
    if (opts.not && !best) return null;
    a._iqCov = best;
    if (best) _coverHit++;
    return best;
  };
  /* ONE MOVES WHILE ONE COVERS. After a few turns at the same wall a man of a
     trained side goes on to the next one nearer the mark, in the moment
     another of them is up and firing; the men with the turn see somebody in
     the open and keep it going for him (pk.movingT, IQ.slot). */
  const withHim = (a, o) => o._iqTgt === a._iqTgt || (a.team != null && o.team === a.team) || (!!a.gang && o.gang === a.gang) || (a.kind === "cop" && o.kind === "cop");
  function bound(a, tgt, p, tx, tz) {
    const now = nowMs();
    if (a._iqBound > now) { if (a._iqPlant) a._iqBound = 0; else packOf(tgt).movingT = now + 500; return; }
    if (p.disc < 0.5 || (a._iqSpell | 0) < 1 + (trait(a, 0x1B0D) * 2 | 0) || (a._iqSupp || 0) > 0 || a._holdAt || a.guard || a._iqLoad > now || !(a._iqDown > now)) return;
    let up = false;
    for (let i = 0; i < LIST.length && !up; i++) { const o = LIST[i]; up = o !== a && !o.dead && (o._iqDo === "peek" || o._iqDo === "fire") && (o._iqFiredT || 0) > 0 && withHim(a, o); }
    if (!up || !a._iqCov) return;
    a._iqSpell = 0;
    if (IQ.cover(a, tx, tz, { force: true, not: a._iqCov.ref, lo: Math.max(6, p.lo * 0.7) })) { a._iqBound = now + 4200; a._iqDown = a._iqFiredT = 0; packOf(tgt).movingT = now + 900; }
  }
  // is this fighter currently standing in the cover it chose?
  IQ.inCover = function (a) {
    const c = a && a._iqCov;
    if (!c || (c.ref && c.ref._car && !carAt(c.ref._car))) return false;
    return Math.hypot(a.pos.x - c.x, a.pos.z - c.z) < 1.6;
  };

  // ============================================================
  //  3b. FIRING POSITIONS — pick a spot, get there, PLANT, shoot.
  //
  //  THE CITY COMPLAINT THIS ANSWERS (owner, 2026-08-15): "NPCs with guns
  //  kind of run around stupidly and glitchy … when they're shooting at you
  //  they should be picking position. In general, you would stop to shoot."
  //
  //  WHAT WAS ACTUALLY WRONG, read off the code:
  //    (1) posture() wrote a NEW goal every frame — bearing + deadband +
  //        separation, with squadai.js strafing ±3 m on top — so the goal
  //        never held still long enough to be REACHED. peds.js only plants a
  //        body within 0.9 m of its goal; a goal that renews itself every
  //        frame is a body that jogs forever, firing on the run while
  //        actorAimAt snaps its spine at the mark and the mover lerps it
  //        back — that tug-of-war IS the "glitchy" the owner is seeing.
  //    (2) Every goal was pure geometry around the mark, blind to walls.
  //        BATTLE-GRAND-PLAN names the identical root cause on the battle
  //        page ("every tactical goal must be projected onto reachable
  //        space") — battle.html got its wall rule; the city never did. A
  //        bearing slot through a facade is a man pressing his face into
  //        masonry until the 0.45 s stuck-timer kicks him sideways.
  //    (3) A hurt man's only retreat was 9 m STRAIGHT BACK, in the open,
  //        usually still straight down the shooter's lane.
  //
  //  THE SHAPE OF THE FIX — a position is a COMMITMENT, not a per-frame
  //  suggestion:
  //    • pickPos(): candidate spots fanned around the anchored bearing at
  //      the weapon's preferred range, each PROJECTED onto reachable space —
  //      a spot only counts if the walk there is unwalled, the spot itself
  //      is outside every collider, and it has a real FIRING LANE to the
  //      mark (chest-height segment vs the same boxes that stop bodies —
  //      which makes a 0.9 m planter true half-cover: it stops legs, not
  //      bullets). Cover-adjacent spots score better; a leashed defender
  //      (a.guard — gangs.js war posts, turf defence) pays to leave his
  //      post, so a crew DEFENDS its ground instead of chasing across town.
  //    • The fighter COMMITS (_iqPos), walks there, and PLANTS: the goal
  //      stops moving, move() zeroes speed, the body stands and delivers.
  //      It repositions for a REASON — mark displaced, firing lane walled,
  //      fresh suppression, the flank timer — never per frame.
  //    • With the fire token and REAL cover, the position is the box's
  //      end or its top (postOf) — out, shoot, back down after a burst or
  //      two, or when the token passes. A flanker's spots walk wide around the arc through
  //      whatever defilade is on the way: the sneak is the path.
  //    • A hurt man with no cover HIDES for real: hidePos() picks a
  //      reachable spot in the away hemisphere, paying a big bonus for
  //      spots the THREAT has no firing lane to — break contact, get a
  //      wall between, watch the corner.
  //
  //  CITY-GATED and flag-gated (NPC_IQ_POSITIONS; master NPC_COMBAT_IQ):
  //  outside game.mode === "city" — battle.html above all — posture() runs
  //  its exact old math, byte for byte.
  // ============================================================
  let _posPicks = 0, _posDry = 0, _posHides = 0;

  // ---- segment tests against the SAME boxes bodies collide with -----------
  // Two different questions with two different height filters:
  //   walkBlocked — could a body walk this line? (anything shin-high blocks,
  //                 except a passable door this actor can open)
  //   fireBlocked — could a round travel this line at chest height? (only
  //                 boxes spanning the chest line block; a low wall doesn't)
  const CHEST_Y = 1.30;            // the lane height the hit rolls contest
  const _segCols = [], _ptCols = [], _doorCols = [];
  function solidWalk(c, fy, actor) {
    if (actor && c._bd && CBZ.bodyDoors && CBZ.bodyDoors.passable && CBZ.bodyDoors.passable(actor, c)) return false;
    if (c.y0 == null || c.y1 == null) return true;
    const y = fy || 0;
    return c.y0 <= y + 1.1 && c.y1 >= y + 0.4 && (c.y1 - c.y0) >= 0.4;
  }
  function solidFire(c, fy) {
    if (c.y0 == null || c.y1 == null) return true;
    const cy = (fy || 0) + CHEST_Y;
    return c.y0 <= cy && c.y1 >= cy;
  }
  // The segment is handed to the collider grid with a hit predicate and the
  // walk stops at the first box that crosses it (CBZ.segmentHitsCollider —
  // the note there has the measurement). Same boxes, same height filters,
  // same segBox; a lane is blocked by the same collider it always was.
  let _sgAx = 0, _sgAz = 0, _sgBx = 0, _sgBz = 0, _sgFy = 0, _sgActor = null;
  function _hitWalk(c) { return solidWalk(c, _sgFy, _sgActor) && segBox(_sgAx, _sgAz, _sgBx, _sgBz, c); }
  function _hitFire(c) { return solidFire(c, _sgFy) && segBox(_sgAx, _sgAz, _sgBx, _sgBz, c); }
  function segBlocked(ax, az, bx, bz, fire, actor, fy) {
    if (CBZ.segmentHitsCollider) {
      if (Math.hypot(bx - ax, bz - az) < 0.05) return false;
      _sgAx = ax; _sgAz = az; _sgBx = bx; _sgBz = bz; _sgFy = fy || 0; _sgActor = actor || null;
      return CBZ.segmentHitsCollider(ax, az, bx, bz, 0.05, fire ? _hitFire : _hitWalk);
    }
    if (!CBZ.queryCollidersNear) return false;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return false;
    const cols = CBZ.queryCollidersNear((ax + bx) * 0.5, (az + bz) * 0.5, len * 0.5 + 1.6, _segCols);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.minX == null) continue;
      if (fire ? !solidFire(c, fy) : !solidWalk(c, fy, actor)) continue;
      if (segBox(ax, az, bx, bz, c)) return true;
    }
    return false;
  }
  function walkBlocked(ax, az, bx, bz, actor, fy) { return segBlocked(ax, az, bx, bz, false, actor, fy); }
  function fireBlocked(ax, az, bx, bz, fy) { return segBlocked(ax, az, bx, bz, true, null, fy); }
  function pointBlocked(x, z, actor, fy) {
    if (!CBZ.queryCollidersNear) return false;
    const cols = CBZ.queryCollidersNear(x, z, 1.2, _ptCols);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.minX == null || !solidWalk(c, fy, actor)) continue;
      if (x > c.minX - 0.5 && x < c.maxX + 0.5 && z > c.minZ - 0.5 && z < c.maxZ + 0.5) return true;
    }
    return !!(CBZ.carCollidersNear && CBZ.cityCars && CBZ.cityCars.length && cityMode() && CBZ.carCollidersNear(x, z, 0.4, null, _carB).length);
  }
  // public: other systems (and tools/tactics-check.mjs) may ask the same
  // questions without re-deriving the height filters.
  IQ.geom = { walkBlocked: walkBlocked, fireBlocked: fireBlocked, pointBlocked: pointBlocked };

  // Is `tgt` actually an armed shooting threat? Against an unarmed, fleeing or
  // surrendering target (e.g. a civilian or staffer you ordered security to
  // kill), taking cover behind couches and waiting turns for fire tokens is
  // dumb and glitchy — shooters close decisively and execute.
  // (Headless tests like tactics-check.mjs pass { pos, isPlayer: true } without
  // CBZ.cityHasGun; default isPlayer to true when cityHasGun is absent.)
  function armedThreat(tgt) {
    if (!tgt || tgt.dead) return false;
    if (tgt.surrender || tgt.restraint || (tgt.ko || 0) > 0) return false;
    if (tgt.state === "flee" || tgt.aiState === "flee") return false;
    if (tgt.isPlayer || tgt === (CBZ.city && CBZ.city.playerActor) || tgt === CBZ.player) {
      return CBZ.cityHasGun ? !!CBZ.cityHasGun() : true;
    }
    if (!tgt.armed) return false;
    const w = CBZ.weaponById && tgt.weapon ? CBZ.weaponById(tgt.weapon) : null;
    if (w && w.melee) return false;
    return true;
  }

  // Find a passable doorway on the same floor that leads toward (tx, tz),
  // returning a point 1.35 m PAST the door leaf so the actor walks all the way
  // through the threshold (essential on upper stories like the Oval Office at
  // y=4.2 where navGrid skips aboveGrid, and whenever a closed door sits
  // between fighter and mark). If furniture (e.g. an Oval Office sofa) sits on
  // the straight line to the door, still route to the door's near side so
  // contextSteer walks around the sofa, then push straight through once near.
  const _dwOut = { x: 0, z: 0 };
  function doorWaypoint(a, tx, tz) {
    const BD = CBZ.bodyDoors;
    if (!BD || !BD.near || !a || !a.pos) return null;
    const px = a.pos.x, pz = a.pos.z, fy = a.pos.y || 0;
    const dNow = Math.hypot(tx - px, tz - pz);
    if (dNow < 0.8) return null;
    const cols = BD.near((px + tx) * 0.5, (pz + tz) * 0.5, Math.min(18, dNow * 0.75 + 6), _doorCols);
    let best = null, bs = 1e9, bestBlocked = false;
    let fb = null, fbs = 1e9;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.minX == null) continue;
      if (c.y0 != null && Math.abs(c.y0 - fy) > 1.6) continue;
      if (!BD.passable || !BD.passable(a, c)) continue;
      const mx = (c.minX + c.maxX) * 0.5, mz = (c.minZ + c.maxZ) * 0.5;
      const thinX = (c.maxX - c.minX) < (c.maxZ - c.minZ);
      // Skip doors we are already clearly past on the target's side
      const pastDoor = thinX
        ? ((px - mx) * (tx - mx) > 0 && Math.abs(px - mx) > 0.7)
        : ((pz - mz) * (tz - mz) > 0 && Math.abs(pz - mz) > 0.7);
      if (pastDoor) continue;
      const dToDoor = Math.hypot(mx - px, mz - pz);
      const dDoorTgt = Math.hypot(tx - mx, tz - mz);
      const crossesDirect = segBox(px, pz, tx, tz, c);
      // Door should bridge actor -> target (skip doors clearly behind us)
      if (dDoorTgt >= dNow + 2.5 && !crossesDirect) continue;
      const blockedTo = dToDoor > 0.7 && walkBlocked(px, pz, mx, mz, a, fy);
      const score = dToDoor + dDoorTgt * 0.85 - (crossesDirect ? 6 : 0);
      if (!blockedTo) {
        if (score < bs) { bs = score; best = c; bestBlocked = false; }
      } else if (score + 4 < fbs) {
        fbs = score + 4; fb = c;
      }
    }
    const pick = best || fb;
    if (!pick) return null;
    bestBlocked = !best;
    const mx = (pick.minX + pick.maxX) * 0.5, mz = (pick.minZ + pick.maxZ) * 0.5;
    const thinX = (pick.maxX - pick.minX) < (pick.maxZ - pick.minZ);
    const dPick = Math.hypot(mx - px, mz - pz);
    // If furniture sits between us and a far door, steer to the NEAR threshold
    // first so contextSteer walks around the sofa; once close or unobstructed,
    // drive 1.4 m PAST the leaf onto the target's side to open and clear it.
    const pushThrough = !bestBlocked || dPick < 2.6;
    if (thinX) {
      const side = (tx >= mx) ? 1 : -1;
      _dwOut.x = mx + (pushThrough ? side * 1.4 : -side * 0.75);
      _dwOut.z = mz;
    } else {
      const side = (tz >= mz) ? 1 : -1;
      _dwOut.x = mx;
      _dwOut.z = mz + (pushThrough ? side * 1.4 : -side * 0.75);
    }
    return _dwOut;
  }

  // ---- the candidate fan ---------------------------------------------------
  // Angles are ordered narrow→wide so a token holder prefers the spot that
  // costs the least walking; a flanker's scoring PAYS him to take the wide
  // ones. Radii bracket the weapon's preferred hold.
  /* ALL OF THEM TOGETHER HAVE A FEW MILLISECONDS A FRAME. After an explosion forty people want a place to fire from in the
     same frame, and each looks at up to fifty-four spots with three lines each: a quarter of a second (253 ms, phone profile). Whoever's
     turn it is looks as long as there is time and goes on from the same spot next frame (a._iqScan); the others keep the place they have, or
     go for the mark as they do without one, and get theirs a few frames later. One always gets on. */
  const POS_MS = 2;
  let _posAt = -1, _posUsed = 0;
  const clock = typeof performance !== "undefined" ? function () { return performance.now(); } : Date.now;
  function posLeft() { const f = nowMs(); if (f !== _posAt) { _posAt = f; _posUsed = 0; } return POS_MS - _posUsed; }
  const POS_ANGS = [0, 0.32, -0.32, 0.65, -0.65, 1.0, -1.0, 1.45, -1.45];
  const _radii = [0, 0, 0];
  // -> true: done, the answer is K.best (or none); false: out of time, called again with the same K it goes on
  function scanPosFan(a, tgt, tx, tz, fy, p, slot, baseAng, pref, radii, guard, cv, K, until) {
    const RS = CBZ.riotShield, sheet = RS && RS.up(tgt) ? RS : null;       // (he stands behind a shield: from before him nobody hits him)
    for (let ai = K.ai; ai < POS_ANGS.length; ai++, K.ri = 0) {
      const off = POS_ANGS[ai] * (slot === "flank" ? 1.5 : 1);
      for (let ri = K.ri; ri < radii.length; ri++) {
        if (K.n++ && clock() > until) { K.n = 0; K.ai = ai; K.ri = ri; return false; }
        const r = radii[ri];
        const x = tx + Math.sin(baseAng + off) * r, z = tz + Math.cos(baseAng + off) * r;
        // (what it could score at best: a spot that cannot beat the one he has is not asked about)
        const walk = Math.hypot(x - a.pos.x, z - a.pos.z);
        let score = walk + Math.abs(r - pref) * 0.55 + Math.abs(off) * 1.2;
        if (slot === "flank") score -= Math.abs(off) * 3.2;            // a flanker is PAID to go wide
        if (sheet) score += 9 * sheet.faces(tgt, x, z) - Math.abs(off) * 1.2;
        if (guard) score += Math.max(0, Math.hypot(x - guard.x, z - guard.z) - 14) * 1.4;   // defenders hold the post
        if (cv && Math.hypot(x - cv.x, z - cv.z) < 3.5) score -= 3.2;   // fight from beside the wall
        if (score - (slot === "flank" ? 6 : 0) >= K.bs) continue;
        if (pointBlocked(x, z, a, fy)) continue;                        // inside a wall is not a spot
        if (fireBlocked(x, z, tx, tz, fy)) continue;                    // no firing lane, no position
        if (walkBlocked(a.pos.x, a.pos.z, x, z, a, fy)) continue;       // can't get there straight
        if (slot === "flank") {
          // ...and paid MORE to arrive unseen. THE SNEAK IS THE PATH: a flank
          // spot needs a firing lane by construction (the fireBlocked gate
          // above), so what separates a stalk from a stroll is whether the
          // WALK stays out of the mark's lanes — sampled at two points of the
          // journey, against the same chest-height geometry as everything
          // else. Two extra segment tests, flank candidates only.
          const mx1 = a.pos.x + (x - a.pos.x) * 0.45, mz1 = a.pos.z + (z - a.pos.z) * 0.45;
          const mx2 = a.pos.x + (x - a.pos.x) * 0.8, mz2 = a.pos.z + (z - a.pos.z) * 0.8;
          if (fireBlocked(tx, tz, mx1, mz1, fy)) score -= 3.5;
          if (fireBlocked(tx, tz, mx2, mz2, fy)) score -= 2.5;
        }
        if (score < K.bs) { K.bs = score; if (!K.best) K.best = { x: 0, z: 0 }; K.best.x = x; K.best.z = z; }
        if (++K.tried >= 14 && K.best) return true;              // bounded: never scan the whole fan
      }
    }
    return true;
  }
  const _cqbRadii = [0, 0, 0];
  function fresh(K) { K.ai = K.ri = K.tried = K.n = 0; K.bs = 1e9; K.best = null; return K; }
  // -> a spot, null (there is none), or undefined: still looking, ask again next frame
  function pickPos(a, tgt, p, slot, baseAng, want) {
    let K = a._iqScan;
    if (K && (K.tgt !== tgt || K.slot !== slot || Math.hypot(K.tx - tgt.pos.x, K.tz - tgt.pos.z) > 3 || nowMs() - K.t > 1500)) K = null;
    const left = posLeft();
    if (left <= 0 && _posUsed > 0) return undefined;
    if (!K) K = a._iqScan = fresh({ tgt: tgt, slot: slot, tx: tgt.pos.x, tz: tgt.pos.z, ang: baseAng, want: want, t: 0, near: false });
    K.t = nowMs();
    const t0 = clock(), out = pickOn(a, tgt, p, K, t0 + left);
    _posUsed += clock() - t0;
    if (out !== undefined) a._iqScan = null;
    return out;
  }
  function pickOn(a, tgt, p, K, until) {
    const tx = K.tx, tz = K.tz, fy = (a.pos && a.pos.y) || 0, slot = K.slot, baseAng = K.ang;
    const pref = Math.max(3, Math.min(K.want || p.pref, p.hi));
    const guard = a.guard;
    const cv = a._iqCov;                 // cached cover probe — a bonus, not a law
    const dNow = Math.hypot(a.pos.x - tx, a.pos.z - tz);
    if (!K.near) {
      _radii[0] = pref;
      _radii[1] = Math.max(3, pref * 0.7);
      _radii[2] = Math.min(p.hi, pref * 1.35);
      if (!scanPosFan(a, tgt, tx, tz, fy, p, slot, baseAng, pref, _radii, guard, cv, K, until)) return undefined;
      if (K.best) return K.best;
      // INDOOR / CLOSE-QUARTERS FALLBACK: inside a room or narrow corridor a
      // rifle's 11..22 m ring lands entirely outside the walls. Hold current ground
      // if we already have a clean shot, else probe tight room-sized radii instead
      // of going dry and backing into the rear wall.
      if (dNow >= 2.2 && dNow <= p.hi && !pointBlocked(a.pos.x, a.pos.z, a, fy) && !fireBlocked(a.pos.x, a.pos.z, tx, tz, fy)) {
        return { x: a.pos.x, z: a.pos.z };
      }
      if (!(pref > 7)) return null;
      fresh(K); K.near = Math.max(2.6, Math.min(dNow, 6.5));
    }
    _cqbRadii[0] = K.near;
    _cqbRadii[1] = 4.2;
    _cqbRadii[2] = 2.6;
    return scanPosFan(a, tgt, tx, tz, fy, p, slot, baseAng, K.near, _cqbRadii, guard, cv, K, until) ? K.best : undefined;
  }

  // ---- HIDE: break contact and get out of the threat's firing lanes --------
  // Candidates fan the AWAY hemisphere; a spot the threat has no chest-height
  // lane to earns the big bonus (that is what "hiding from" means), never a
  // spot that closes toward the gun.
  const HIDE_ANGS = [0, 0.4, -0.4, 0.85, -0.85, 1.25, -1.25];
  function hidePos(a, tgt, dist) {
    const tx = tgt.pos.x, tz = tgt.pos.z, fy = (a.pos && a.pos.y) || 0;
    const away = Math.atan2(a.pos.x - tx, a.pos.z - tz);
    let best = null, bs = 1e9;
    for (let ai = 0; ai < HIDE_ANGS.length; ai++) {
      for (let ri = 0; ri < 2; ri++) {
        const r = ri === 0 ? 8.5 : 13.5;
        const angH = away + HIDE_ANGS[ai];
        const x = a.pos.x + Math.sin(angH) * r, z = a.pos.z + Math.cos(angH) * r;
        if (pointBlocked(x, z, a, fy)) continue;
        if (walkBlocked(a.pos.x, a.pos.z, x, z, a, fy)) continue;
        const dT = Math.hypot(x - tx, z - tz);
        if (dT < dist * 0.8) continue;                           // never hide TOWARD the gun
        const hidden = fireBlocked(tx, tz, x, z, fy);
        let score = r * 0.35 + Math.abs(HIDE_ANGS[ai]) * 0.9 - (dT - dist) * 0.45 - (hidden ? 9 : 0);
        if (score < bs) { bs = score; if (!best) best = { x: 0, z: 0, hidden: false }; best.x = x; best.z = z; best.hidden = hidden; }
      }
    }
    return best;
  }

  /* ---- HIS PLACE BEHIND IT ------------------------------------------------
     cover() found the far side of a real box. A LOW one (its top under his
     chest) he is down behind on one knee, and up over the top of it where he is:
     he never walks round it to fire. Behind a TALL one he stands a hand inside
     the end of it and leans out past the edge with his feet still behind: the
     end nearer to him, one with a line to the mark, and not the one a mate
     already has (then he is second in the stack: behind him, waiting). */
  const LOW_H = 1.28, OFF = 0.72;
  const OUTS = [0.12, 0.34, 0.60, 0.90];
  function postOf(a, cv, tx, tz) {
    const c = cv.ref, fy = (a.pos && a.pos.y) || 0;
    let K = cv.post;
    if (K && Math.hypot(K.tx - tx, K.tz - tz) < 2.0) return K;
    if (!K) K = cv.post = { low: false, h: 9, side: 1, x: 0, z: 0, px: 0, pz: 0, ok: false, second: false, tx: 0, tz: 0 };
    K.tx = tx; K.tz = tz; K.second = false;
    K.h = c.y1 == null ? 9 : c.y1 - fy; K.low = K.h < LOW_H;
    K.x = K.px = cv.x; K.z = K.pz = cv.z;
    K.ok = false;
    const cx = (c.minX + c.maxX) * 0.5, cz = (c.minZ + c.maxZ) * 0.5, hw = (c.maxX - c.minX) * 0.5, hd = (c.maxZ - c.minZ) * 0.5;
    // which face he is behind: the one the line from the mark comes out of
    let ax = cv.x - tx, az = cv.z - tz; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const xf = hw / Math.max(1e-4, Math.abs(ax)) < hd / Math.max(1e-4, Math.abs(az));
    const nx = xf ? Math.sign(ax) || 1 : 0, nz = xf ? 0 : Math.sign(az) || 1, L = xf ? hd : hw, bx = cx + nx * (hw + OFF), bz = cz + nz * (hd + OFF);
    const ux = xf ? 0 : 1, uz = xf ? 1 : 0;                     // along that face
    const along = (a.pos.x - bx) * ux + (a.pos.z - bz) * uz;
    if (K.low) {
      // his own metre of it, the one nearest to where he comes from
      const q = placeAlong(a, c, Math.max(-Math.max(0, L - 0.35), Math.min(Math.max(0, L - 0.35), along)), L - 0.35);
      K.at = q; K.x = K.px = bx + ux * q; K.z = K.pz = bz + uz * q;
      K.side = trait(a, 0x51DE) < 0.5 ? 1 : -1;
      K.ok = !pointBlocked(K.x, K.z, a, fy) && !fireBlocked(K.x, K.z, tx, tz, fy);
      return K;
    }
    const s0 = Math.abs(along) > 0.35 ? (along > 0 ? 1 : -1) : trait(a, 0x51DE) < 0.5 ? 1 : -1;
    for (let k = 0; k < 2 && !K.ok; k++) {
      const s = k ? -s0 : s0, taken = mateAt(a, c, s);
      for (let i = 0; i < OUTS.length; i++) {
        const q = s * (L + OUTS[i]), x = bx + ux * q, z = bz + uz * q;
        if (fireBlocked(x, z, tx, tz, fy)) continue;
        if (pointBlocked(x, z, a, fy)) break;
        const r = s * Math.max(0, L - (taken ? 1.45 : 0.40)), hx = bx + ux * r, hz = bz + uz * r;
        if (!fireBlocked(hx, hz, tx, tz, fy) || pointBlocked(hx, hz, a, fy)) break;      // (that end of it does not hide him)
        K.px = x; K.pz = z; K.x = hx; K.z = hz; K.ok = !taken; K.second = taken;
        // his left is (dz, -dx) of the way he faces
        K.side = (ux * s) * (tz - z) - (uz * s) * (tx - x) > 0 ? 1 : -1;
        K.s = s;
        if (taken) return K;
        break;
      }
    }
    return K;
  }
  // men behind it already, for its length: one to a metre and a bit of a low one, two at either end of a tall one
  function full(a, c, len) {
    if (!LIST.length) return false;
    let n = 0;
    for (let i = 0; i < LIST.length; i++) { const o = LIST[i]; if (o !== a && !o.dead && !(o.ko > 0) && o._iqCov && o._iqCov.ref === c && o._iqPos && o._iqPos.cls === "cover") n++; }
    return n > 0 && n >= Math.max(1, c.y1 != null && c.y1 - ((a.pos && a.pos.y) || 0) < LOW_H ? Math.floor(len / PLACE) : 4);
  }
  const PLACE = 1.15;
  function placeAlong(a, c, q, room) {
    for (let k = 0; k < 5; k++) {
      const s = k === 0 ? q : q + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * PLACE;
      if (k && Math.abs(s) > room) continue;
      let free = true;
      for (let i = 0; i < LIST.length && free; i++) {
        const o = LIST[i], cv = o._iqCov;
        if (o !== a && !o.dead && !(o.ko > 0) && cv && cv.ref === c && cv.post && cv.post.low && o._iqPos && o._iqPos.cls === "cover" && Math.abs(cv.post.at - s) < PLACE - 0.05) free = false;
      }
      if (free) return s;
    }
    return q;
  }
  function mateAt(a, c, s) {
    for (let i = 0; i < LIST.length; i++) {
      const o = LIST[i], cv = o._iqCov;
      if (o !== a && cv && cv.ref === c && cv.post && cv.post.ok && cv.post.s === s && !cv.post.low && !o.dead && !(o.ko > 0) && o._iqPos && o._iqPos.cls === "cover" && o._iqTgt === a._iqTgt) return true;
    }
    return false;
  }

  // ---- commit a position and steer at it ----------------------------------
  // Writes a.target with GOAL-STABILITY: separation applies while walking in
  // (two men are never sent to the same metre) but a PLANTED body's goal is
  // its position, exactly — a goal that keeps wandering is the churn this
  // whole block exists to remove. Plant has hysteresis so it can't flicker.
  function driveToPos(a, x, z, tgt, cls) {
    let P = a._iqPos;
    if (!P || P.cls !== cls || P.x !== x || P.z !== z) {
      P = a._iqPos = { x: x, z: z, tx: tgt.pos.x, tz: tgt.pos.z, cls: cls };
    }
    // latch at 1.35: the mover parks on the SEPARATED goal, which can rest a
    // stride short of the raw position — measured as men standing still at
    // their spot, firing, while the stricter 1.05 latch never granted "planted".
    // (a place behind a wall is that place, to a hand: a stride short of it he is in front of the corner)
    const d = Math.hypot(a.pos.x - x, a.pos.z - z), snug = (cls === "cover" || P.snug) && cityMode();
    a._iqPlant = d < (snug ? (a._iqPlant ? 0.45 : 0.26) : a._iqPlant ? 1.7 : 1.35);
    if (a._iqPlant || (snug && d < 2.2)) a.target.set(x, a.target.y || 0, z);
    else { const s = separate(a, x, z, tgt); a.target.set(s.x, a.target.y || 0, s.z); }
    a._iqPosF = nowMs();
  }

  /* IN THE OPEN NOBODY STANDS STILL TO BE SHOT AT. With nothing to get behind and somebody
     shooting back he fires a burst or two and is three or four steps to one side of where he
     was, a little further off if they are close, then to the other side. */
  function sidestep(a, tgt) {
    const px = a.pos.x, pz = a.pos.z, fy = a.pos.y || 0, dx = tgt.pos.x - px, dz = tgt.pos.z - pz, d = Math.hypot(dx, dz) || 1, len = 2.2 + 1.7 * rng();
    for (let i = 0; i < 4; i++) {                                // (his mates to both sides of him: a second row, behind them)
      const back = i > 1 ? 2.3 : d < 7 ? 0.9 : 0, s = (a._iqSide = a._iqSide ? -a._iqSide : trait(a, 0x51DE) < 0.5 ? 1 : -1) * len / d, x = px - dz * s - dx / d * back, z = pz + dx * s - dz / d * back;
      if (!taken(a, x, z) && !pointBlocked(x, z, a, fy) && !fireBlocked(x, z, tgt.pos.x, tgt.pos.z, fy) && !walkBlocked(px, pz, x, z, a, fy)) return { x: x, z: z, tx: tgt.pos.x, tz: tgt.pos.z, cls: "fire", snug: true };
    }
    return null;
  }
  // somebody stands there already, or is on his way there
  function taken(a, x, z) {
    for (let i = 0; i < LIST.length; i++) {
      const o = LIST[i], P = o._iqPos; if (o === a || o.dead || !o.pos) continue;
      if (Math.hypot(o.pos.x - x, o.pos.z - z) < 1.8 || (P && Math.hypot(P.x - x, P.z - z) < 1.8)) return true;
    }
    return false;
  }

  // ---- the band-position driver (called from posture's main branch) --------
  // Re-picks ONLY for a reason: no position yet / slot class changed / the
  // mark displaced / the firing lane walled itself (throttled re-test) / the
  // scheduled displacement timer (flankers cycle fast — that IS the flank).
  function firePosTick(a, tgt, p, slot, ang, want, tol, dt) {
    const tx = tgt.pos.x, tz = tgt.pos.z;
    const cls = slot === "flank" ? "flank" : "fire";
    let P = a._iqPos && (a._iqPos.cls === "fire" || a._iqPos.cls === "flank") ? a._iqPos : null;
    // DRY BACKOFF, actually honored. A dry pick used to schedule a 1.1 s
    // retry and then re-scan the whole fan NEXT FRAME anyway, because "no
    // position" re-triggered the pick unconditionally — measured as a
    // 2-per-frame pick storm on any fighter in a walled pocket. The dry flag
    // makes the backoff real; a fresh engagement (no flag) still picks
    // immediately.
    if (!P && a._iqPosDry && (a._iqRepoT || 0) > 0) return false;
    let pick = !P || P.cls !== cls;
    const open = cls === "fire" && armedThreat(tgt) && Math.hypot(tx - a.pos.x, tz - a.pos.z) < 26;
    if (open && P && !pick && a._iqPlant && (a._iqRepoT || 0) <= 0) {
      a._iqRepoT = (1.4 + trait(a, 0xF7A1) * 1.2 + rng() * 1.2) * (a._iqKn ? 1.8 : 1);
      const Q = sidestep(a, tgt);
      if (Q) P = a._iqPos = Q;
    }
    if (P && !pick) {
      if (Math.hypot(tx - P.tx, tz - P.tz) > Math.max(4.5, tol * 1.7)) pick = true;      // mark displaced
      else if ((a._iqRepoT || 0) <= 0) pick = true;                                      // scheduled displacement
      else {
        a._iqLaneT = (a._iqLaneT || 0) - dt;
        if (a._iqLaneT <= 0) {
          a._iqLaneT = 0.5 + trait(a, 0x9A17) * 0.4;
          if (fireBlocked(P.x, P.z, tx, tz, (a.pos && a.pos.y) || 0)) pick = true;        // the lane walled itself
        }
      }
    }
    if (pick) {
      const cand = pickPos(a, tgt, p, slot, ang, want);
      if (cand === undefined) {                                  // (still looking: he keeps the place he has, or goes on as one without)
        if (!P) return false;
        driveToPos(a, P.x, P.z, tgt, P.cls); return true;
      }
      _posPicks++;
      if (!cand) {
        // fully walled pocket — no honest spot. Fall back to the raw goal
        // this beat (the mover's steering + stuck kick handle it) and retry
        // after the backoff above.
        _posDry++;
        a._iqPos = null; a._iqPlant = false; a._iqRepoT = 1.1; a._iqPosDry = true;
        return false;
      }
      P = a._iqPos = { x: cand.x, z: cand.z, tx: tx, tz: tz, cls: cls };
      a._iqPosDry = false;
      a._iqRepoT = cls === "flank" || (CBZ.riotShield && CBZ.riotShield.up(tgt)) ? 2.4 + trait(a, 0xF7A1) * 1.8 : (open ? 1.2 : 5.5) + trait(a, 0xF7A1) * (open ? 1.8 : 4.5);
    }
    driveToPos(a, P.x, P.z, tgt, P.cls);
    return true;
  }

  // hide positions cycle on their own slower clock (a man who broke contact
  // holds his hole; he does not re-roll it forty times a second).
  function hideTick(a, tgt, dist, dt) {
    const H = a._iqPos && a._iqPos.cls === "hide" ? a._iqPos : null;
    a._iqHideT = (a._iqHideT || 0) - dt;
    if (H && a._iqHideT > 0 && Math.hypot(tgt.pos.x - H.tx, tgt.pos.z - H.tz) < 8) return H;
    if (posLeft() <= 0 && _posUsed > 0) return H;                 // (his turn comes in a frame or two)
    const t0 = clock(), hp = hidePos(a, tgt, dist); _posUsed += clock() - t0;
    a._iqHideT = 4.5 + trait(a, 0x81DE7) * 2.5;
    if (!hp) return null;
    _posHides++;
    return hp;
  }

  // ============================================================
  //  3c. STOP-TO-SHOOT — the one movement contract every consumer reads.
  //  halt=true → zero your speed this frame and keep the spine on the mark.
  //  Three ways a body earns a halt:
  //    firing  — it just pulled the trigger (_iqFiredT, set in shot());
  //              every consumer that fires through shot() gets this free.
  //    planted — it is standing on the position it picked (city, 3b).
  //    band    — no position system runs for this consumer (police.js keeps
  //              its own cover/flank machinery) but it holds the fire slot,
  //              eyes on, inside its weapon's band: stand and deliver.
  // ============================================================
  const _mgOut = { halt: false, why: "" };
  function _mg(h, w) { _mgOut.halt = h; _mgOut.why = w; return _mgOut; }
  IQ.moveGate = function (a, tgt, dist, slotStr) {
    if (!on() || C.NPC_IQ_POSITIONS === false || !a) return null;
    if (CBZ.soldier && CBZ.soldier.rooted && CBZ.soldier.rooted(bodyOf(a))) return _mg(true, "on one knee");
    if ((a._iqFiredT || 0) > 0) return _mg(true, "firing");
    const p = profile(a);
    if (!p || p.cls === "none") return null;
    if (C.NPC_IQ_POSITIONS !== false && a._iqPos && a._iqPlant) return _mg(true, "planted");
    // the BAND halt exists for consumers with no position system of their own
    // (police.js keeps its cover/flank machinery). A posture-driven body with
    // no committed position is position-less for a REASON — dry pocket, lost
    // sight — and freezing it in band parked one on a blocked lane, holding
    // fire forever. Its maneuvering is posture's job; let it move.
    const postured = a._iqBrainF && (nowMs() - a._iqBrainF) < 300;
    if (slotStr === "fire" && dist != null && !a._iqPos && !postured &&
        dist >= Math.min(4, p.lo * 0.7) && dist <= p.hi * 1.02) return _mg(true, "band");
    return _mg(false, "");
  };
  IQ.planted = function (a) { return !!(a && a._iqPlant); };
  // how near he has to get to where he is going: a place behind a wall is that place, to a hand
  IQ.arrive = function (a) { return a && a._iqPos && (a._iqPos.cls === "cover" || a._iqPos.snug) ? 0.2 : 0.9; };
  // behind something by choice: he has not lost sight of the mark, he has put a wall in front of it
  IQ.dug = function (a) { return !!(a && a._iqPos && a._iqPos.cls === "cover" && a._iqCov && a._iqPosF && nowMs() - a._iqPosF < 300 && (a.lostT || 0) < 6); };
  // does the position system own this body's steering right now? squadai's
  // strafe/standoff overlay defers while it does — a per-frame jitter on top
  // of a committed position is exactly the goal churn 3b removes.
  IQ.drives = function (a) {
    return !!(C.NPC_IQ_POSITIONS !== false && a && a._iqPosF && (nowMs() - a._iqPosF) < 300);
  };

  // ============================================================
  //  4. GROUP DISCIPLINE — the anti-chaos.
  //
  //  Mirrors systems/predator.js's pack token for humans: at most K attackers
  //  on one mark hold the FIRE token; everyone else takes a bearing slot and
  //  works an angle or holds cover. It is the same idea for the same reason —
  //  a threat that arrives all at once is noise, and a threat that takes turns
  //  is a fight. (predatorPack itself is not reused: it steers by bearing
  //  around a hunted BODY and knows nothing about walls or firing lanes.)
  // ============================================================
  const PACKS = new Map();      // target -> { tok:[], until:[], slots:Map, t, movingT }
  let _sweepT = 0;

  function packOf(tgt) {
    let pk = PACKS.get(tgt);
    if (!pk) { pk = { tok: [], until: [], slots: new Map(), n: 0, t: nowMs(), movingT: 0 }; PACKS.set(tgt, pk); }
    return pk;
  }

  IQ.slot = function (a, tgt, dt) {
    if (!on() || C.NPC_IQ_SQUAD === false) return "fire";
    if (!a || !tgt) return "fire";
    const pk = packOf(tgt);
    const now = nowMs();
    pk.t = now;
    // expire dead/stale tokens
    for (let i = pk.tok.length - 1; i >= 0; i--) {
      const h = pk.tok[i];
      if (!h || h.dead || h.ko > 0 || pk.until[i] < now || h._iqTgt !== tgt) { pk.tok.splice(i, 1); pk.until.splice(i, 1); }
    }
    a._iqTgt = tgt;
    if (a._iqLoad > now) {
      const i = pk.tok.indexOf(a);
      if (i >= 0) { pk.tok.splice(i, 1); pk.until.splice(i, 1); }
      return "cover";
    }
    // Against an unarmed, fleeing, or surrendering target, nobody waits turns
    // behind cover — everyone ordered onto the target can engage cleanly.
    if (!armedThreat(tgt)) return "fire";
    const p = profile(a);
    // POINT BLANK OVERRIDES THE QUEUE. Nobody waits his turn with the target on
    // top of him, and a body standing two metres away holding its fire because
    // somebody else has the token is the exact kind of tell that makes an AI
    // read as a machine. Costs one distance test on a call that already runs.
    if (a.pos && tgt.pos) {
      const dx = a.pos.x - tgt.pos.x, dz = a.pos.z - tgt.pos.z;
      if (dx * dx + dz * dz < 36) return "fire";
    }
    if (pk.tok.indexOf(a) >= 0) {
      // holding the token — keep it for the rest of this burst window. If an
      // ally is crossing open ground right now, this is COVERING FIRE and the
      // recycle shortens for it (see shot()).
      a._iqCovering = pk.movingT > now ? 0.4 : 0;
      return "fire";
    }
    // AN UNDISCIPLINED SHOOTER DOES NOT WAIT HIS TURN. This is the difference
    // between a panicking crowd (which should still read as a mess) and a
    // squad (which should not) — and it is a STABLE trait, so the same man is
    // always the one who will not stop shooting. Roughly: 1 in 3 civilians,
    // 1 in 4 street thugs, 1 in 18 SWAT.
    if (p && trait(a, 0x70CE) > 0.62 + p.disc * 0.36) return "fire";
    // two guns at a time on one man; a genuinely trained stack gets a third,
    // which is what makes SWAT read as heavier than a gang without adding a
    // single point of damage.
    const cap = (p && (p.tier === "swat" || p.tier === "elite")) ? 3 : 2;
    if (pk.tok.length < cap) {
      pk.tok.push(a);
      // hold long enough for one burst plus its recycle, jittered per person
      pk.until.push(now + (900 + trait(a, 0x7071) * 1100));
      a._iqCovering = 0;
      return "fire";
    }
    // no token: hurt or cover-minded fighters tuck; the rest work an angle.
    const hurt = a.hp != null && a.maxHp && a.hp < a.maxHp * (p ? p.nerve : 0.35);
    if (hurt || (p && trait(a, 0x0CFF) < p.cover)) return "cover";
    pk.movingT = now + 700;      // somebody is crossing — the token holders cover him
    return "flank";
  };

  // a deterministic bearing slot around the mark, so flankers SURROUND rather
  // than queue. Same shape as the predator pack's bearing assignment.
  function bearingSlot(a, pk, tgt) {
    let s = pk.slots.get(a);
    if (s == null) {
      s = pk.n++;
      pk.slots.set(a, s);
    }
    // alternate sides outward: 0, +1, -1, +2, -2 ...
    const k = Math.ceil(s / 2) * (s % 2 === 1 ? 1 : -1);
    return k * 0.62 + (trait(a, 0x8EA2) - 0.5) * 0.25;
  }

  // anti-clump: push a goal off any other IQ fighter sharing this mark. Scans
  // BOTH rosters — cops live in cityCops, not cityPeds, and a squad that spaces
  // itself against only half the shooters on the street still bunches.
  const SEP = 2.8;
  const _sepOut = { x: 0, z: 0 };
  function separate(a, gx, gz, tgt) {
    let ox = 0, oz = 0, n = 0;
    // IQ.fighters: bodies from games with no city roster (the jail's screws
    // and armed cons fight through proxies listed there) space out too
    const lists = [CBZ.cityPeds, CBZ.cityCops, IQ.fighters];
    for (let li = 0; li < lists.length && n < 4; li++) {
      const list = lists[li]; if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (o === a || !o || o.dead || o._iqTgt !== tgt || !o.pos) continue;
        const dx = gx - o.pos.x, dz = gz - o.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > SEP || d < 0.001) continue;
        ox += (dx / d) * (SEP - d); oz += (dz / d) * (SEP - d);
        if (++n >= 4) break;
      }
    }
    _sepOut.x = gx + ox; _sepOut.z = gz + oz;
    return _sepOut;
  }

  // ============================================================
  //  5. POSTURE — the ONE call an armed brain makes. Writes actor.target
  //     (the field every brain in this game already steers by) and returns
  //     the slot so the caller can gate its own trigger.
  //
  //     Composes, never duplicates: LOS memory / search sweep / blind flank
  //     come from systems/aitactics.js, which police.js and squadai.js
  //     already run. What is NEW here is the cover, the token, the band and
  //     the self-preservation break.
  // ============================================================
  let _engaged = 0, _covered = 0, _tokens = 0, _holds = 0;

  IQ.posture = function (a, tgt, dt) {
    const s = decide(a, tgt, dt);
    if (s != null) { a._iqDo = s; if (cityMode()) enlist(a); }
    return s;
  };
  function decide(a, tgt, dt) {
    if (!on() || !a || !a.pos || !a.target || !tgt || !tgt.pos) return null;
    const p = profile(a);
    if (!p || p.cls === "none") return null;                   // melee brain owns it
    dt = dt || 0.016;
    const tx = tgt.pos.x, tz = tgt.pos.z;
    let dx = tx - a.pos.x, dz = tz - a.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    _engaged++;
    IQ.aimTick(a, tgt, dt);
    a._iqBrainF = nowMs();   // this body is posture-driven (moveGate reads it)

    // POSITION MODE availability (block 3b) — needed before the LOS block so
    // a committed position can survive a blink (see below).
    const posOn = C.NPC_IQ_POSITIONS !== false && cityMode() && !!CBZ.queryCollidersNear;
    const fy = (a.pos && a.pos.y) || 0;
    const orderedKill = !!(a._order && a._order.kind === "attack");
    const directHunt = !!(a && (a._stormer || a.huntPlayer > 0));
    const threatArmed = armedThreat(tgt);
    const navAvail = !!(cityMode() && CBZ.pedNav && CBZ.pedNav.on && CBZ.pedNav.on());

    // LOS + memory (shared primitives — never re-implemented here)
    const AT = CBZ.aiTactics;
    /* HE FIGHTS FROM HIS PLACE. a._holdAt = { x, z }: his own sandbags, a window,
       a truck's bed side, whatever somebody gave him to hold. No distance to
       keep, no flank, no search, no better corner across the yard: he goes there
       and stays, up to shoot while the turn is his and down while it is not
       (`_iqDuck`; whoever owns the body folds it). Without this a man on a post
       was led off it by the band and hauled back by the leash, over and over. */
    if (a._holdAt) {
      if (AT) AT.updateLOS(a, tx, tz, dt, { range: Math.max(30, p.hi + 8), giveUpT: 3.5, rng: rng, target: tgt });
      a.searchT = 0; a.searchGoal = null;
      const turn = IQ.slot(a, tgt, dt);
      if (turn === "fire") _tokens++;
      driveToPos(a, a._holdAt.x, a._holdAt.z, tgt, turn === "fire" ? "fire" : "cover");
      a._iqHold = true; a._iqDuck = a._iqPlant && turn !== "fire";
      return turn === "fire" ? "fire" : "cover";
    }
    let sees = true;
    const dug = posOn && threatArmed && IQ.dug(a);
    const fireBlockedNow = posOn && fireBlocked(a.pos.x, a.pos.z, tx, tz, fy);
    if (AT) {
      const los = AT.updateLOS(a, tx, tz, dt, { range: Math.max(30, p.hi + 8), giveUpT: 3.5, rng: rng, target: tgt });
      sees = los.sees;
      // updateLOS shortcuts dist < 4 as sees=true, which can falsely fire across
      // a closed interior door or thin partition 3 m away — honor real chest-height
      // occlusion when a wall or shut door sits directly between them.
      if (sees && fireBlockedNow && dist < 8) { sees = false; a.sees = false; }
      // Never wander into random 12 m search sweeps when carrying an explicit
      // Kill order or pursuing a nearby unarmed/fleeing target.
      if (los.justLost && !dug && !(a.searchT > 0) && !orderedKill && !directHunt && (threatArmed || dist > 26)) {
        AT.searchStart(a, { x: a.lkx, z: a.lkz }, { dur: 4 + rng() * 3, rng: rng });
      }
      if ((sees || orderedKill || directHunt) && a.searchT > 0) { a.searchT = 0; a.searchGoal = null; a._sweepGoal = null; }
      if (a.searchT > 0) {
        const step = AT.searchTick(a, dt, { sweepRadMin: 5, sweepRadMax: 12, reachR: 3, rng: rng });
        if (step) { a._iqPos = null; a._iqPlant = false; a.target.set(a.pos.x + step.x, a.target.y || 0, a.pos.z + step.z); return "search"; }
        a.searchT = 0;
      }
      const pursuitCap = directHunt ? 160 : 48;
      if (!sees && !dug && dist < pursuitCap) {
        // A COMMITTED POSITION SURVIVES A BLINK (1.2 s) so a pole or parked car
        // doesn't churn positions — except when a closed door or partition sits
        // right in front of an ordered pursuit.
        if (posOn && a._iqPos && (a._iqPos.cls === "cover" || a._iqPos.cls === "hide" || ((a.lostT || 0) < 1.2 && !orderedKill && !directHunt))) {
          const cls = a._iqPos.cls;
          driveToPos(a, a._iqPos.x, a._iqPos.z, tgt, cls);
          return cls === "hide" ? "hide" : (cls === "cover" ? "cover" : "fire");
        }
        a._iqPos = null; a._iqPlant = false;   // no eyes, no held position — route to target
        if (navAvail || orderedKill || directHunt || !threatArmed) {
          // Route cleanly AROUND walls and THROUGH passable doors!
          // If pedNav (0.4 m A* + carved doorways) already owns a route for this
          // body, keep feeding steady (tx, tz) so navGrid stays locked onto its
          // doorway route (the old blindFlank flipped +/-4.5 m every 1.2 s and
          // destroyed navGrid's route every second!). On upper floors where
          // navGrid skips aboveGrid, or when a shut door sits directly between
          // fighter and mark, steer cleanly through the doorway's far side so
          // bodyDoors.ahead() swings the leaf open.
          const navOwns = !!(CBZ.pedNav && CBZ.pedNav.owns && CBZ.pedNav.owns(a));
          const dw = !navOwns ? doorWaypoint(a, tx, tz) : null;
          if (dw) a.target.set(dw.x, a.target.y || 0, dw.z);
          else a.target.set(tx, a.target.y || 0, tz);
          return "blind";
        }
        const bf = AT.blindFlank(a, dx, dz, dist, dt, { period: 1.2, periodJitter: 0.8, sideAmt: 4.5, closeBias: 0.35, rng: rng });
        a.target.set(a.pos.x + bf.x, a.target.y || 0, a.pos.z + bf.z);
        return "blind";
      }
    }

    const slot = IQ.slot(a, tgt, dt);
    if (slot === "fire") _tokens++;

    // POSITION MODE timers (block 3b; posOn computed above the LOS block).
    // posDt is frame-gated exactly like aimTick's dt: garrison/piracy call
    // posture() on an actor move() also postures, and without the gate every
    // position timer would tick twice per frame for those bodies.
    let posDt = dt;
    if (posOn) {
      const fr2 = nowMs();
      if (a._iqPosTickF === fr2) posDt = 0; else a._iqPosTickF = fr2;
      a._iqRepoT = (a._iqRepoT || 0) - posDt;
    }

    // SELF-PRESERVATION. Below the person's nerve they stop trading and get
    // the wall between them and the gun — and they STAY there longer than a
    // healthy man would. Only hide/cover against an ACTUAL armed shooter (or
    // active incoming suppression), never ducking behind couches vs an unarmed
    // or fleeing civilian!
    const hurt = a.hp != null && a.maxHp && a.hp < a.maxHp * p.nerve;
    const wantCover = (threatArmed && (slot === "cover" || hurt)) || (a._iqSupp || 0) > 0 || (posOn && threatArmed && (dug || takesCover(a, p, tx, tz, dist, slot)));

    if (wantCover) {
      // HIDE HYSTERESIS. A hurt man who committed to breaking contact holds
      // that commitment for its window even if a scrap of cover drifts in and
      // out of probe range on the way — the measured failure was the goal
      // flapping cover↔hide at ~1 Hz (24 m/s of churn) as the 12 m cover
      // radius crossed and re-crossed while he ran.
      if (posOn && hurt && a._iqPos && a._iqPos.cls === "hide" && (a._iqHideT || 0) > 0) {
        driveToPos(a, a._iqPos.x, a._iqPos.z, tgt, "hide");
        a._iqHold = true;
        return "hide";
      }
      if (posOn && dug) bound(a, tgt, p, tx, tz);
      const cv = IQ.cover(a, tx, tz);
      if (cv) {
        _covered++;
        if (posOn) {
          // hold his place behind it (postOf); with the fire token come up over
          // it or out past the end of it, and down again after a burst or two,
          // when the token passes, or to change his magazine.
          const K = postOf(a, cv, tx, tz), now = nowMs();
          const out = slot === "fire" && K.ok && !(a._iqLoad > now) && !(a._iqDown > now);
          driveToPos(a, out ? K.px : K.x, out ? K.pz : K.z, tgt, "cover");
          a._iqHold = true;
          // (up over it, or out round it, and THEN he fires)
          a._iqOutT = out && a._iqPlant ? (a._iqOutT || 0) + posDt : 0;
          return a._iqOutT > 0.22 ? "peek" : "cover";
        }
        // hold the far side; peek out toward the mark only while the token is
        // ours (a covered man who never leans out is a man who never shoots).
        const lean = slot === "fire" ? 0.55 : 0;
        const sep = separate(a, cv.x + (tx - cv.x) * 0.02 * lean, cv.z + (tz - cv.z) * 0.02 * lean, tgt);
        a.target.set(sep.x, a.target.y || 0, sep.z);
        a._iqHold = true;
        return slot === "fire" ? "peek" : "cover";
      }
      // no cover anywhere: a hurt fighter breaks contact rather than stand
      // in the open trading — the old code's only answer was to keep walking in.
      if (hurt && p.tier !== "swat") {
        if (posOn) {
          // HIDE for real (block 3b): a reachable spot in the away hemisphere,
          // ideally one the threat has no firing lane to — not 9 m of open
          // street straight down the same lane the rounds are coming up.
          const hp = hideTick(a, tgt, dist, posDt);
          if (hp) { driveToPos(a, hp.x, hp.z, tgt, "hide"); a._iqHold = true; return "hide"; }
        }
        a.target.set(a.pos.x - (dx / dist) * 9, a.target.y || 0, a.pos.z - (dz / dist) * 9);
        return "fallback";
      }
    }
    a._iqHold = false;

    // DECISIVE PURSUIT AGAINST UNARMED / FLEEING TARGETS (city only).
    // When ordered to kill (or shooting) someone who isn't shooting back:
    // if we already have a clean chest-height shot in range, plant and finish
    // them cleanly instead of backing up to 16 m or flanking around furniture;
    // if blocked or too far, close straight in (with mild squad spacing) and
    // route through doors cleanly.
    if (posOn && !threatArmed) {
      const maxShoot = Math.min(p.hi, 14);
      if (!fireBlockedNow && dist <= maxShoot) {
        driveToPos(a, a.pos.x, a.pos.z, tgt, "fire");
        return "fire";
      }
      a._iqPos = null; a._iqPlant = false;
      const dw = fireBlockedNow ? doorWaypoint(a, tx, tz) : null;
      if (dw) { a.target.set(dw.x, a.target.y || 0, dw.z); return "fire"; }
      const sep = separate(a, tx, tz, tgt);
      a.target.set(sep.x, a.target.y || 0, sep.z);
      return "fire";
    }

    // BAND + BEARING. Hold the weapon's own distance band on a bearing slot so
    // the crew spreads across the mark's front instead of stacking on one line.
    const pk = packOf(tgt);
    const bear = bearingSlot(a, pk, tgt);
    // A DEADBAND AROUND THE PREFERRED HOLD, not the whole band. Gating on
    // "am I anywhere inside lo..hi" is a hysteresis trap: a rifleman walking in
    // from 40 m stops the instant he crosses 26 and trades from the worst
    // accuracy his own falloff allows. He holds near `pref` and only moves when
    // he is meaningfully off it.
    let want = dist;
    const tol = Math.max(2.5, (p.hi - p.lo) * 0.18);
    if (Math.abs(dist - p.pref) > tol) want = p.pref;
    // AT KNIFE RANGE YOU FIGHT WHERE YOU STAND. Without this a shooter whose
    // preferred hold is 16 m reverses away from anyone who closes, forever —
    // which would make an armed NPC impossible to punch.
    if (dist < 4.5) want = dist;
    // On an explicit Kill order indoors/close quarters with a clean shot, hold
    // current range instead of backing away across the room to hit 16 m pref.
    if (orderedKill && dist >= 4.0 && dist <= p.hi && !fireBlockedNow && want > dist) want = dist;
    // THE ARC SLOT MUST BE ANCHORED, NOT RE-DERIVED. Rotating "the bearing I am
    // standing on right now" by a fixed offset every frame is a positive
    // feedback loop: the body walks a little way round, the goal moves the same
    // way again, and the fighter orbits the target forever instead of taking a
    // position. So the bearing is latched when the engagement starts and only
    // re-anchored if the mark has walked far enough round that the slot ended
    // up behind us.
    const cur = Math.atan2(a.pos.x - tx, a.pos.z - tz);
    if (a._iqBear == null) a._iqBear = cur - bear;
    let dAng = cur - (a._iqBear + bear);
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    if (Math.abs(dAng) > 1.9) a._iqBear = cur - bear;
    const ang = a._iqBear + bear;
    // POSITION MODE: commit the band/bearing solve to a PICKED, wall-projected
    // spot and plant on it (block 3b). At knife range want==dist, so the
    // zero-offset candidate is the ground he is standing on — he fights where
    // he stands, exactly as the invariant above demands. A dry pick (fully
    // walled pocket) routes toward the target/door instead of backing into a wall.
    if (posOn && firePosTick(a, tgt, p, slot, ang, want, tol, posDt)) return slot;
    if (posOn) {
      if (!fireBlockedNow && dist <= p.hi) {
        driveToPos(a, a.pos.x, a.pos.z, tgt, "fire");
        return slot;
      }
      const dw = fireBlockedNow ? doorWaypoint(a, tx, tz) : null;
      if (dw) { a.target.set(dw.x, a.target.y || 0, dw.z); return slot; }
      a.target.set(tx, a.target.y || 0, tz);
      return slot;
    }
    let gx = tx + Math.sin(ang) * want, gz = tz + Math.cos(ang) * want;
    // a flanker actively works its angle wider; a token holder keeps its line
    if (slot === "flank") {
      const wide = 0.35 * (bear >= 0 ? 1 : -1);
      gx = tx + Math.sin(ang + wide) * want; gz = tz + Math.cos(ang + wide) * want;
      // and it should be moving through defilade if any is on the way
      const cv = IQ.cover(a, tx, tz);
      if (cv && cv.d < 8) { gx = (gx + cv.x) * 0.5; gz = (gz + cv.z) * 0.5; }
    } else _holds++;
    const sep = separate(a, gx, gz, tgt);
    a.target.set(sep.x, a.target.y || 0, sep.z);
    return slot;
  };

  // a trained man in a gunfight looks for something to fight from behind, if there is any within a few steps and he can reach the mark from it
  function takesCover(a, p, tx, tz, dist, slot) {
    if (slot === "flank" || dist < 6 || trait(a, 0x7C0F) > 0.25 + p.cover * 0.85) return false;
    const cv = IQ.cover(a, tx, tz);
    if (!cv || cv.d > 8) return false;
    const K = postOf(a, cv, tx, tz);
    return K.ok && Math.hypot(K.x - tx, K.z - tz) < p.hi;
  }

  // a shooter under incoming fire aims worse and wants the wall. Called by any
  // damage path that knows who shot: ONE line, and it is what makes covering
  // fire an actual mechanic rather than a word in a design document.
  IQ.suppress = function (a, secs) {
    if (!a || !on()) return;
    // FRESH incoming fire displaces a planted man soon — a beaten position is
    // left once, not re-rolled per bullet (the fresh-vs-sustained gate).
    if ((a._iqSupp || 0) <= 0 && (a._iqRepoT || 0) > 0.9) a._iqRepoT = 0.9;
    a._iqSupp = Math.max(a._iqSupp || 0, secs == null ? 1.4 : secs);
    a._iqCovT = 0;                                             // re-probe cover NOW
  };

  /* ============================================================
     5b. THE BODY ADAPTER — the same fight for a body shaped {group, char}.

     The jail's screws and armed cons are `{ group, char, ... }` with their
     own movers (entities/guards.js walkTo, entities/npc.js + prisonnav), not
     city peds with `.pos` and a `.target` the ped mover walks. They used to
     have no gunfight at all: a hunting screw walked straight at a man holding
     a rifle to give him an order, and an armed con stood in the open where he
     happened to be and fired on a fixed cadence (owner: "they run towards you
     instead of shooting at you from far away").

     engageBody() runs THIS file's posture() on a proxy that shares the body's
     position (so cover, the fire token, the band, the plant, the peek and the
     hide are the city's, line for line) and answers the caller in its own
     terms: where to walk (x, z), whether to stand and deliver (halt), what
     the slot is, whether he can see the mark, and a shot (fire) when the
     trigger is pulled this frame (hit already rolled). The caller moves the
     body, draws the tracer and deals the damage through its own game's seam.

       IQ.markOf(key, pos)            ONE mark object per target (packs/tokens
                                      are keyed by it, so every caller fighting
                                      the player must pass the same one)
       IQ.engageBody(a, mark, dt, o)  o: { weapon, kind, aggr, maxHp, speed, dmg }
       IQ.releaseBody(a)              he left the fight: drop the position/token
     ============================================================ */
  const MARKS = Object.create(null);
  IQ.markOf = function (key, pos) {
    let m = MARKS[key];
    if (!m) m = MARKS[key] = { pos: pos, isPlayer: key === "player" };
    m.pos = pos;
    return m;
  };
  function vecLike() {
    return { x: 0, y: 0, z: 0, set: function (x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  }
  function bodyProxy(a, o) {
    let P = a._iqBody;
    if (!P) {
      P = a._iqBody = { pos: a.group.position, group: a.group, target: vecLike(), armed: true, owner: a };
      P.target.set(a.group.position.x, 0, a.group.position.z);
      IQ.fighters.push(P);
    }
    P.pos = a.group.position; P.group = a.group;
    P.weapon = o.weapon || P.weapon || "Pistol";
    P.kind = o.kind || a.kind || null;
    P.aggr = o.aggr != null ? o.aggr : a.aggr;
    P.armed = true;
    P.dead = !!a.dead; P.ko = a.ko || 0;
    P.maxHp = a.maxHp || o.maxHp || 100;
    P.hp = a.hp != null ? a.hp : P.maxHp;
    P.speed = o.speed || 0;
    if (a._brain) P._brain = a._brain;      // one memory of where the mark was
    // a round that landed on him is incoming fire: he wants the wall
    if (P._hpWas != null && P.hp < P._hpWas - 0.5) IQ.suppress(P, 1.4);
    P._hpWas = P.hp;
    P._ebF = nowMs();
    return P;
  }
  // a proxy whose body stopped fighting is out of the spacing and the queue
  function sweepProxies() {
    const t = nowMs(), L = IQ.fighters;
    for (let i = L.length - 1; i >= 0; i--) {
      const P = L[i];
      if (!P.owner || P.owner.dead || P.owner._iqBody !== P) { L.splice(i, 1); continue; }
      if (t - (P._ebF || 0) > 800) P._iqTgt = null;
    }
  }
  let _ebSweepF = -1;
  const _eb = { slot: "", x: 0, z: 0, halt: false, sees: false, dist: 0, fire: null, hit: false };
  IQ.engageBody = function (a, tgt, dt, o) {
    if (!on() || !a || !a.group || !tgt || !tgt.pos) return null;
    o = o || {};
    const fr = nowMs();
    if (fr !== _ebSweepF) { _ebSweepF = fr; sweepProxies(); }
    const P = bodyProxy(a, o);
    const slot = IQ.posture(P, tgt, dt);
    if (slot == null) return null;
    const p = P.pos;
    const dist = Math.hypot(tgt.pos.x - p.x, tgt.pos.z - p.z);
    const gate = IQ.moveGate(P, tgt, dist, slot);
    const out = _eb;
    out.slot = slot; out.x = P.target.x; out.z = P.target.z;
    out.halt = !!(gate && gate.halt) || Math.hypot(P.target.x - p.x, P.target.z - p.z) < 0.45;
    // (no aiTactics LOS layer on this page: the world is open, as posture assumes)
    out.sees = P.sees == null ? true : !!P.sees; out.dist = dist;
    // THE TRIGGER. Tucked behind his box he holds it; on the edge, on his
    // spot with the token, or with the mark on top of him he fires.
    const may = (slot === "fire" || slot === "peek" || dist < 6) && !o.holdFire;
    trigger(P, tgt, dist, dt, o.dmg, out.sees && may, out);
    return out;
  };
  // the body's own cooldown (on the proxy), the shared fire gate and the roll
  function trigger(P, tgt, dist, dt, dmg, may, out) {
    out.fire = null; out.hit = false;
    P._ebCD = (P._ebCD || 0) - (dt || 0);
    if (!may || P._ebCD > 0) return out;
    const r = IQ.shot(P, tgt, dist, dt || 0, dmg);
    if (r) {
      P._ebCD = r.cd;
      if (r.fire) { out.fire = r; out.hit = rng() < r.hit; }
    } else P._ebCD = 0.8;
    return out;
  }
  /* a body that holds a position someone ELSE picked for him (the warden's
     detail stands between the warden and the gun) still shoots through the
     same gate: the reaction beat, the settle, the burst rhythm, the token's
     pacing. sees = the caller's own sight test. */
  const _fb = { fire: null, hit: false };
  IQ.fireBody = function (a, tgt, dt, o, sees) {
    if (!on() || !a || !a.group || !tgt || !tgt.pos) return null;
    o = o || {};
    const P = bodyProxy(a, o);
    const dist = Math.hypot(tgt.pos.x - P.pos.x, tgt.pos.z - P.pos.z);
    IQ.aimTick(P, tgt, dt || 0);
    return trigger(P, tgt, dist, dt, o.dmg, !!sees, _fb);
  };
  IQ.releaseBody = function (a) {
    const P = a && a._iqBody;
    if (!P) return;
    P._iqPos = null; P._iqPlant = false; P._iqTgt = null; P._iqAimOn = null;
    P.searchT = 0; P.searchGoal = null; P._sweepGoal = null; P._iqCov = null;
  };

  /* ============================================================
     5c. WHAT HIS BODY DOES ABOUT IT.

     Everything above decides; a man's body has to show it. For every fighter
     the brain has run for this last moment, near enough to be seen, this keeps
     the record entities/soldier.js draws (ch.soldier): bent low when he runs
     under fire, down on a knee behind a low wall and up over it when it is his
     turn, out round a corner from the hips, small when rounds come in, on one
     knee in the open at range, muzzle down when he runs, hides, changes his
     magazine or one of his own is in front of it.
     ============================================================ */
  const LIST = [], BODY_SEE2 = 80 * 80;
  function bodyOf(a) { return a ? a.char || (a.owner && a.owner.char) || null : null; }
  function enlist(a) { if (!a._iqIn) { a._iqIn = true; LIST.push(a); } }
  function bodyFree(a, ch) {
    const o = a.owner || a, ph = o._phys;
    return !(o.dead || o.ko > 0 || ch.verbHold || o.inCar || o._npcAttached || o.surrender || o.surrenderT > 0 || o.restraint || o._parked || ch.sitting || ch.lying || ch.riding || ch.cuffed || ch.surrender || ch.handsUp ||
      ch.traversePose || (ch.fall && ch.fall.on) || (ch.kneelB > 0 && !(ch._sKn > 0)) || (ph && (ph.down > 0 || ph.air || ph.heldBy)));
  }
  function letBody(a, ch) {
    const S = a._iqSol;
    if (S && ch && ch.soldier === S) ch.soldier = null;
  }
  // from his knee, over whatever stands between them (a car's bonnet is as high as his muzzle)
  function lowLane(a, tx, tz) { return !fireBlocked(a.pos.x, a.pos.z, tx, tz, ((a.pos && a.pos.y) || 0) - 0.36); }
  function stepBody(a, ch, now) {
    const S = a._iqSol || (a._iqSol = { carry: null, stance: "stand", cover: null, duck: 0, arms: true, ready: true, late: true, spot: { low: true, side: 1, peek: 0, blind: false, h: 1 } });
    if (ch.soldier && ch.soldier !== S) return;
    ch.soldier = S;
    const tgt = a._iqAimOn, tp = tgt && tgt.pos, P = a._iqPos, cv = a._iqCov, slot = a._iqDo, spd = ch._abSpd || 0;
    const prop = CBZ.soldier.gunOf(ch), supp = (a._iqSupp || 0) > 0, load = a._iqLoad > now;
    const armed = armedThreat(tgt), dist = tp ? Math.hypot(tp.x - a.pos.x, tp.z - a.pos.z) : 99;
    S.arms = !!prop;
    const D = a._drill;
    if (D) {
      S.stance = load && D.stance === "stand" && !(D.wade > 0) ? "kneel" : D.stance || "stand"; S.cover = D.cover || null;
      S.duck = Math.max(D.duck || 0, supp ? 0.35 : 0); S.wade = D.wade || 0; S.over = !!D.over;
      if (D.down || load) a._muzzleDown = Math.max(a._muzzleDown || 0, now + 60);
      return;
    }
    S.wade = 0;
    const go = P ? !a._iqPlant : spd > 0.9, behind = P && P.cls === "cover" && cv && cv.post && Math.hypot(a.pos.x - P.x, a.pos.z - P.z) < 0.9;
    let st = "stand", cover = null, duck = 0, down = load;
    if (behind) {
      const K = cv.post, Q = S.spot, out = slot === "peek" || (P.x === K.px && P.z === K.pz && !K.low) || (K.low && slot === "cover" && a._iqOutT > 0);
      Q.low = K.low; Q.side = K.side; Q.h = K.h; Q.peek = out && !load ? 1 : 0;
      cover = Q;
      if (!out) down = true;
      if (supp && !out) duck = K.low ? 1 : 0.35;
    } else if (go) {
      if (armed && dist < 60 && (supp || slot !== "fire" || (P && P.snug) || (a.hp != null && a.hp < a.maxHp * 0.6))) st = "rush";
      if (supp) duck = 0.3;
      if (spd > 2.6) down = true;
    } else if (a._iqDuck) {
      st = "kneel"; duck = 1; down = true;
    } else if (armed) {
      // planted in the open: some go down on a knee to shoot, more of them the further off it is; under fire nearly all
      if (a._iqKnAt !== P) { a._iqKnAt = P; a._iqKn = dist > 9 && tp && trait(a, 0x6B1E) < (dist > 20 ? 0.62 : 0.34) && lowLane(a, tp.x, tp.z); a._iqKn2 = dist > 7 && tp && lowLane(a, tp.x, tp.z); }
      if (a._iqKn || load || (supp && a._iqKn2)) st = "kneel";
      if (supp) duck = 0.45;
      if (supp && a._reach > 0 && dist > 26 && slot !== "fire") st = "prone";
    }
    if (load) duck = Math.max(duck, behind ? 0 : 0.2);
    S.stance = st; S.cover = cover; S.duck = duck;
    if (down) a._muzzleDown = Math.max(a._muzzleDown || 0, now + 60);
  }
  function bodies() {
    if (!LIST.length || !CBZ.soldier) return;
    const now = nowMs(), cam = CBZ.camera && CBZ.camera.position, city = cityMode();
    for (let i = LIST.length - 1; i >= 0; i--) {
      const a = LIST[i], ch = bodyOf(a), age = now - (a._iqBrainF || 0);
      if (!city || !ch || !a.pos || a.dead || age > 600 || age < 0) { letBody(a, ch); a._iqIn = false; a._drill = null; LIST[i] = LIST[LIST.length - 1]; LIST.pop(); continue; }
      const dx = cam ? a.pos.x - cam.x : 0, dz = cam ? a.pos.z - cam.z : 0;
      if (dx * dx + dz * dz > BODY_SEE2 || !bodyFree(a, ch)) { letBody(a, ch); continue; }
      stepBody(a, ch, now);
    }
  }
  IQ.bodies = LIST;
  /* HIS PLACE AND HIS STANCE ARE SOMEBODY ELSE'S TO SAY (men coming off a
     landing craft, a president's detail): called each frame for him with
     {stance, duck, cover, wade, over, down: muzzle down}; the shooting, the
     magazine and the head going down when rounds pass are still his own. */
  IQ.drill = function (a, d) { a._drill = d || null; if (d) { a._iqBrainF = nowMs(); enlist(a); } };
  /* A ROUND GOING BY. Everybody near its line who is in this fight gets his
     head down (whoever fired it: called for each round that is drawn). */
  IQ.roundPast = function (from, to, by) {
    if (!LIST.length) return;
    const dx = to.x - from.x, dz = to.z - from.z, L2 = dx * dx + dz * dz;
    if (L2 < 1) return;
    for (let i = 0; i < LIST.length; i++) {
      const a = LIST[i];
      if (a === by || a.owner === by || !a.pos || (by && by._iqTgt && by._iqTgt === a._iqTgt)) continue;      // (his own side's: he knows whose they are)
      const x = a.pos.x - from.x, z = a.pos.z - from.z, k = (x * dx + z * dz) / L2;
      if (k < 0.05 || k > 1.25) continue;
      const w = Math.abs(x * dz - z * dx) / Math.sqrt(L2);
      if (w < 1.7) IQ.suppress(a, 1.3 - 0.4 * w);
    }
  };

  // ============================================================
  //  6. SHOOT FIRST — some people open up without being shot at.
  //
  //  THE RULE THAT KEEPS THIS FROM BEING A NUISANCE: it needs a HOSTILE
  //  CONTEXT that already exists in the world (turf, a perimeter, a contract,
  //  a rampage) — this file never invents a reason to hate you. On top of that
  //  the eagerness is a STABLE TRAIT: the same man is always the one who
  //  starts it, which is the difference between a character and a dice roll.
  //  Law-abiding civilians are excluded by the table itself (ROLE.civ.eager
  //  is 0), so a shopkeeper with a pistol under the counter never opens on you.
  // ============================================================
  let _shootFirst = 0;
  let _sfGlobalT = 0;        // city-wide pacing: an ambush is an event, not weather

  IQ.shootFirst = function (a, tgt, opts) {
    if (!on() || C.NPC_IQ_SHOOTFIRST === false) return false;
    if (!a || !tgt || a.dead || !a.armed || a.ko > 0 || a.surrender) return false;
    if (a.child || a.vendor || a.companion || a.recruited || a.controlled) return false;
    if (a.rage) return false;                                  // already committed
    const p = profile(a);
    if (!p || p.cls === "none" || p.eager <= 0) return false;
    opts = opts || {};
    // HOSTILE CONTEXT — supplied by the caller (who knows its own world), or
    // read off state that is unambiguous on its own.
    const ctx = opts.context || (a.rampage ? "rampage" : (a.contractOn === tgt ? "contract" : null));
    if (!ctx) return false;
    const now = nowMs();
    if ((a._iqSfT || 0) > now) return false;                   // one attempt per encounter
    if (_sfGlobalT > now && !opts.ignorePace) return false;    // city-wide pacing
    // eagerness is WHO HE IS, not a die. aggression bends it; the table bounds it.
    const eager = Math.min(0.6, p.eager * (0.6 + (a.aggr || 0.5)) + (opts.bias || 0));
    if (trait(a, 0xF12E) >= eager) { a._iqSfT = now + 30000; return false; }
    a._iqSfT = now + 22000;
    _sfGlobalT = now + (opts.pace != null ? opts.pace : 9000);
    _shootFirst++;
    return true;
  };
  IQ.shootFirstCount = function () { return _shootFirst; };

  // ============================================================
  //  7. MELEE — a punch is an EXCHANGE.
  //
  //  peds.js's melee was one line: cooldown, sound, damage. No wind-up (which
  //  is why city/combat.js had to FAKE a telegraph from the outside — see its
  //  INCOMING-MELEE TELEGRAPH block, whose own comment says "peds.js lands its
  //  melee instantly with no wind-up, which makes the parry window pure luck"),
  //  no guard, no spacing, so two brawlers stood inside each other and traded
  //  invisible hits. This is the beat structure, in the same grammar the
  //  predator seize uses: telegraph, commit, recover, disengage.
  //
  //  It writes _windup / char.windup — the EXISTING fields combat.js's
  //  telegraph and the rig already read — so the parry the player already has
  //  becomes a real read instead of a guess, with no HUD and no new anim seam.
  // ============================================================
  let _bouts = 0;

  /* THE REAL FIGHT (systems/melee.js). Where both men have a rig and the
     strike layer is loaded, the exchange is CBZ.melee's fighter: real blows
     on the rig (kicks, combinations to what is open, feints, counters, a
     ring of attackers taking angles, tiring, giving up), and this function
     only hands it his competence. The state machine below is what is left
     for a body with no rig.
       opts.onLand(res) given: the blow's damage is the caller's (city peds);
         the return is the fighter's action, never "swing".
       no onLand (games/battle.html): "swing" comes back once per LANDED
         blow, the call after it lands; IQ.lastBlow(a) says where it landed.
     A studio page (NPC War) that never asked for the "verbs" pack gets it
     asked for here, once, the first time a man squares up: the fight runs
     on the state machine for the second it takes to arrive. */
  let _meleeAsked = false;
  function meleeLayer(a, tgt) {
    const ML = CBZ.melee;
    if (ML && ML.bout && ML.can && ML.can(a, tgt)) return ML;
    if (!ML && !_meleeAsked && a.char && a.char.parts &&
        CBZ.studio && typeof CBZ.studio.need === "function") {
      _meleeAsked = true;
      try { const pr = CBZ.studio.need(["verbs"]); if (pr && pr.catch) pr.catch(function () {}); } catch (e) { /* no studio here */ }
    }
    return null;
  }
  IQ.lastBlow = function (a) { return CBZ.melee && CBZ.melee.lastBlow ? CBZ.melee.lastBlow(a) : null; };

  IQ.melee = function (a, tgt, dt, opts) {
    if (!on() || C.NPC_IQ_MELEE === false) return null;
    if (!a || !a.pos || !tgt || !tgt.pos || tgt.dead) return null;
    opts = opts || {};
    dt = dt || 0.016;
    const p = profile(a);
    const iq = p ? p.meleeIQ : 0.2;
    const ML = meleeLayer(a, tgt);
    if (ML) {
      if (!a._iqM) { a._iqM = { st: "real", t: 0, side: 1, n: 0 }; _bouts++; }
      a._iqM.st = "real";
      return ML.bout(a, tgt, dt, { skill: iq, aggression: a.aggr != null ? a.aggr : 0.3 + 0.6 * iq,
        onLand: opts.onLand || null, quit: opts.quit, mercy: opts.mercy, weapon: opts.weapon });
    }
    const reach = opts.reach != null ? opts.reach : 1.85;
    const dx = tgt.pos.x - a.pos.x, dz = tgt.pos.z - a.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    if (!a._iqM) { a._iqM = { st: "close", t: 0, side: trait(a, 0x81DE) < 0.5 ? -1 : 1, n: 0 }; _bouts++; }
    const M = a._iqM;
    M.t -= dt;

    // a struck fighter gives ground — the beat that makes a brawl read as two
    // people rather than two colliders overlapping.
    if (a.hp != null && a._iqHpLast != null && a.hp < a._iqHpLast - 0.5 && M.st !== "windup") {
      M.st = "backstep"; M.t = 0.22 + (1 - iq) * 0.25;
    }
    a._iqHpLast = a.hp;

    switch (M.st) {
      case "backstep": {
        if (M.t <= 0) { M.st = "circle"; M.t = 0.5 + rng() * 0.5; }
        const g = { x: a.pos.x - (dx / dist) * 2.6, z: a.pos.z - (dz / dist) * 2.6 };
        if (a.target) a.target.set(g.x, a.target.y || 0, g.z);
        return "backstep";
      }
      case "close": {
        if (dist <= reach * 1.25) { M.st = "circle"; M.t = (0.35 + rng() * 0.5) * (0.5 + iq); }
        else if (a.target) a.target.set(tgt.pos.x, a.target.y || 0, tgt.pos.z);
        return "close";
      }
      case "circle": {
        // GUARD: a trained fighter answers an incoming swing instead of eating
        // it. The raised guard is his rig's (CBZ.verbs.block): the forearms
        // really stop head shots, and city/combat.js reads it as the counter
        // window, so an NPC block is a DECISION the player can read and punish.
        const incoming = opts.incoming || (tgt.isPlayer && CBZ.player && (CBZ.player._fighting || 0) > 0);
        if (incoming && dist < reach * 1.5 && trait(a, 0x6A2D + (M.n | 0)) < iq * 0.8) {
          M.st = "guard"; M.t = 0.35 + iq * 0.25;
          if (CBZ.verbs && CBZ.verbs.block) CBZ.verbs.block(a, M.t);
          return "guard";
        }
        // orbit at the edge of reach — brawlers do not stand in each other
        const ang = Math.atan2(-dx, -dz) + M.side * (0.55 + iq * 0.35);
        const r = reach * 0.95;
        if (a.target) a.target.set(tgt.pos.x + Math.sin(ang) * r, a.target.y || 0, tgt.pos.z + Math.cos(ang) * r);
        if (M.t <= 0) {
          M.side = -M.side;
          if (dist <= reach * 1.35) { M.st = "windup"; M.t = 0.42 - iq * 0.22; M.n++; }
          else { M.st = "close"; M.t = 0.4; }
        }
        return "circle";
      }
      case "guard": {
        if (a.target) a.target.set(a.pos.x, a.target.y || 0, a.pos.z);
        if (M.t <= 0) { M.st = "windup"; M.t = 0.30 - iq * 0.16; M.n++; }   // block, then punish
        return "guard";
      }
      case "windup": {
        // the TELL. These are the fields combat.js's telegraph and the rig
        // already consume — we are not adding an animation channel, we are
        // finally giving the existing one an author.
        a._windup = Math.max(a._windup || 0, M.t);
        if (a.char) a.char.windup = a._windup;
        if (a.target) a.target.set(a.pos.x, a.target.y || 0, a.pos.z);
        if (M.t <= 0) {
          if (dist > reach * 1.4) { M.st = "close"; M.t = 0.3; return "close"; }   // they slipped it
          M.st = "swing"; M.t = 0;
          return "swing";                                        // caller lands the blow
        }
        return "windup";
      }
      case "swing": {
        M.st = "recover"; M.t = 0.34 - iq * 0.14;
        return "recover";
      }
      default: {
        if (M.t <= 0) { M.st = dist > reach * 1.3 ? "close" : "circle"; M.t = 0.4 + rng() * 0.4; }
        return "recover";
      }
    }
  };
  IQ.meleeReset = function (a) { if (!a) return; a._iqM = null; if (a._vfS && a._vfS.leave) a._vfS.leave(); };

  // ============================================================
  //  8. HOUSEKEEPING + THE RATCHET
  // ============================================================
  // drop pack entries for marks nobody is fighting any more (bounded, cheap)
  function sweep(dt) {
    _sweepT -= dt;
    if (_sweepT > 0) return;
    _sweepT = 2.0;
    const now = nowMs();
    PACKS.forEach(function (pk, k) {
      if (!k || k.dead || (now - pk.t) > 6000) PACKS.delete(k);
    });
  }
  if (CBZ.onUpdate) {
    CBZ.onUpdate(21.9, bodies);
    // after whoever writes the arms in this game (systems/actorweapons.js: 36 the city, 41.7 the prison)
    CBZ.onUpdate(41.8, function (dt) {
      if (!LIST.length || !CBZ.soldier || !cityMode()) return;
      for (let i = 0; i < LIST.length; i++) { const ch = bodyOf(LIST[i]); if (ch && ch.soldier && ch.soldier === LIST[i]._iqSol) CBZ.soldier.late(ch, dt); }
    });
    CBZ.onUpdate(13.5, function (dt) {
      if (!CBZ.game || CBZ.game.mode !== "city") return;
      sweep(dt);
      // engagement counters are per-second live values, not lifetime totals
      _engaged = 0; _covered = 0; _tokens = 0; _holds = 0;
    });
  }

  // ADOPTION IS DECLARED, NOT SNIFFED (the predatorAudit lesson). A consumer
  // that migrated says so in one guarded line at load; the buffer drain makes
  // it script-order-proof.
  const ADOPTED = {};
  IQ.adopt = function (id) { if (id) ADOPTED[String(id)] = true; };
  (function drain() {
    const pre = CBZ._combatIQAdopted;
    if (!pre) return;
    try { for (let i = 0; i < pre.length; i++) IQ.adopt(pre[i]); } catch (e) {}
  })();
  // Every independent "an armed NPC decides how to fight" path we know of.
  // Anything not in ADOPTED is a fork of the logic this file exists to own.
  const LEGACY_SITES = [
    "peds:npc-attack",          // peds.js npcAttack — the fire roll + melee
    "peds:fight-band",          // peds.js move() — the flat 9 m engagement band
    "peds:rage-engage",         // peds.js think() — the rage branch's steering
    "police:fire-at",           // police.js fireAt — the cop hit roll
    "police:hunt-cover",        // police.js hunting branch cover/approach
    "gangs:war-arc",            // gangs.js shapeSquad arc shooters
    "squadai:standoff",         // squadai.js cityCombatSmarts standoff band
  ];

  CBZ.combatIQAudit = function () {
    let legacy = 0; const left = [];
    for (let i = 0; i < LEGACY_SITES.length; i++) {
      if (!ADOPTED[LEGACY_SITES[i]]) { legacy++; left.push(LEGACY_SITES[i]); }
    }
    // live census of who is currently fighting under this layer
    const tiers = { civ: 0, thug: 0, pro: 0, elite: 0, swat: 0 };
    let armed = 0, engaged = 0, covered = 0, inCover = 0, melee = 0, supp = 0;
    let positioned = 0, planted = 0, hiding = 0;
    const lists = [CBZ.cityPeds, CBZ.cityCops];
    for (let li = 0; li < lists.length; li++) {
      const L = lists[li]; if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const a = L[i];
        if (!a || a.dead) continue;
        if (a.armed) {
          armed++;
          const t = roleTier(a);
          if (tiers[t] != null) tiers[t]++;
        }
        if (a._iqTgt) engaged++;
        if (a._iqCov) { covered++; if (IQ.inCover(a)) inCover++; }
        if (a._iqM) melee++;
        if ((a._iqSupp || 0) > 0) supp++;
        if (a._iqPos) { positioned++; if (a._iqPlant) planted++; if (a._iqPos.cls === "hide") hiding++; }
      }
    }
    let tokens = 0;
    PACKS.forEach(function (pk) { tokens += pk.tok.length; });
    return {
      legacy: legacy, remaining: left, adopted: Object.keys(ADOPTED).length,
      armed: armed, engaged: engaged,
      covered: covered, inCover: inCover,
      tokens: tokens, packs: PACKS.size,
      // last frame's live composition counts (reset at onUpdate 13.5)
      postures: _engaged, posturesCovered: _covered, posturesFiring: _tokens, posturesHolding: _holds,
      shootFirst: _shootFirst, meleeBouts: _bouts, suppressed: supp,
      shots: _shots, fires: _fires,
      coverQueries: _coverQ, coverFound: _coverHit,
      // block 3b — the position layer's own ratchet numbers
      positioned: positioned, planted: planted, hiding: hiding,
      posPicks: _posPicks, posDry: _posDry, posHides: _posHides,
      tiers: tiers, dpsCap: DPS_CAP,
      flags: {
        master: C.NPC_COMBAT_IQ !== false, tiers: C.NPC_IQ_TIERS !== false,
        cover: C.NPC_IQ_COVER !== false, squad: C.NPC_IQ_SQUAD !== false,
        shootFirst: C.NPC_IQ_SHOOTFIRST !== false, melee: C.NPC_IQ_MELEE !== false,
        positions: C.NPC_IQ_POSITIONS !== false,
      },
    };
  };
})();
