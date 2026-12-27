/* ============================================================
   systems/brain_prison.js — THE PRISON AS A CONFIGURATION OF CBZ.brain.

   The prison's people used to think with four private copies of the same
   ideas: the guards' cone (entities/guards.js), the inmates' witness cone
   (systems/detection.js), a military port of the guards' cone
   (games/military.js), and a jail cone with no walls (games/jail.js). They
   all read the ONE brain now (systems/brain.js). What this file owns is the
   PRISON'S configuration of it, and the decisions the prison adds on top:

     REGISTRATION  every inmate (archetype "inmate", faction "inmates", his
                   clique as the clique) and every screw ("guard"/"warden",
                   faction "guards") is a brain. Re-synced when a man changes
                   clique.
     EXECUTOR      CBZ.brain.act.use("prison", ...): the prison's own movers
                   (guards.js walkTo/faceTo, the inmates' target+speed) and
                   its own physical acts (cuffs on the rig, a taser drop, a
                   baton blow, a shove) stand behind act.* until CBZ.moves /
                   CBZ.verbs take them over.
     YARD LAW      a screw who SEES two inmates fighting runs the authority
                   ladder on the one who started it: "Break it up!" -> "On
                   the ground!" -> he walks in -> cuffs (act.verb "restrain").
                   Nonlethal ROE; a man who swings or runs gets the taser or
                   the baton (act.verb). A cuffed man kneels, cuffed, while
                   the screw stands over him, then he is let up and sent to
                   his house with the fight taken out of him.
     THE ORDER     how an inmate answers an order is CBZ.brain.threat.respond
                   (comply / flee / fight) held for a dwell, never re-rolled
                   per frame.
     WITNESSES     CBZ.brain.social.crime turns anyone who saw or heard it
                   into a witness; the prison vets who would really talk
                   (crew, standing, trust, fear) and a witness who is being
                   stared down by the perp's clique is SCARED OFF. A report
                   lands through CBZ.brain.social.onReport("prison") and that
                   is the ONE place a witness report becomes heat.
     MORALE/ROUT   each clique is a morale group. Men going down, and above
                   all the shotcaller going down, drains it; a clique whose
                   morale breaks ROUTS — they scatter to their houses instead
                   of fighting to the last man.
     RETALIATION   CBZ.brain.social.retaliate decides who of the victim's
                   clique answers and HOW HARD: a shove gets a glare or a
                   shove back, a shanking gets a fight or steel.

   Pure decisions + a thin adapter. No meshes, no animation here.
============================================================ */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const CBZ = root.CBZ;
  if (!CBZ) return;

  const GAME = "prison";
  const PB = CBZ.prisonBrain = CBZ.prisonBrain || {};

  function BR() { return CBZ.brain || null; }
  function G() { return CBZ.game || {}; }
  function inPrison() { const g = CBZ.game; return !!(g && g.mode === "escape"); }
  function now() { const b = BR(); return b && b.now ? b.now() : (+G().elapsed || 0); }
  function rng() { return CBZ.econ && CBZ.econ.rng ? CBZ.econ.rng() : Math.random(); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function alive(a) { return !!(a && !a.dead && !(a.ko > 0) && !a.escaped); }
  function P(a) { return a.group ? a.group.position : a.pos; }
  function dist(a, b) { const p = P(a), q = P(b); return Math.hypot(p.x - q.x, p.z - q.z); }
  function isStaff(a) { return !!(a && (a.kind === "guard" || a.kind === "warden")); }
  function isPlayer(a) { return !!(a && (a === CBZ.player || (CBZ.playerChar && a.group && a.group === CBZ.playerChar.group))); }
  function cliqueId(gang) { return gang >= 0 ? "prison:clique:" + gang : null; }
  PB.cliqueId = cliqueId;
  /* THE CLIQUE IS THE CAR (systems/prisoncars.js). Every inmate is in his
     race's car whether or not he is active in its business, and a car backs
     its own: the brain's clique (retaliation, morale, rout, who will not rat)
     is `n.yardCar`. A body built without one (a sim, an old save) falls back to
     its gang index, which is the same number when he is active. */
  function carKey(n) { return n && typeof n.yardCar === "number" && n.yardCar >= 0 ? n.yardCar : (n && n.gang != null ? n.gang : -1); }
  PB.carKey = carKey;

  /* ==========================================================
     1. REGISTRATION
     ========================================================== */
  function behavior(n) {
    return (CBZ.behaviorOf && CBZ.behaviorOf(n)) || { init: 0.14, retaliate: 0.8, fleeHurt: 0.4, picksWeak: 0.3, guts: 0.5 };
  }
  // the yard's temperament (CBZ.BEHAVIORS) read as the brain's personality
  function inmatePersonality(n) {
    const b = behavior(n), p = n.personality || {};
    const shot = n.isLeader || n.crewRole === "shotcaller";
    return {
      courage: clamp(0.2 + b.guts * 0.6 + (p.nerve != null ? (p.nerve - 0.5) * 0.3 : 0), 0, 1),
      aggression: clamp(b.init * 2.4 + (b.picksWeak > 0.8 ? 0.2 : 0) + b.retaliate * 0.15, 0, 1),
      discipline: clamp(0.25 + (1 - b.init) * 0.3 + (shot ? 0.25 : 0), 0, 1),
      curiosity: 0.5,
      loyalty: clamp(p.loyalty != null ? p.loyalty : 0.5, 0, 1),
    };
  }
  function guardPersonality(g) {
    return {
      courage: g.kind === "warden" ? 0.6 : 0.78,
      aggression: 0.3,
      discipline: g.corrupt ? 0.45 : 0.85,
      curiosity: 0.6,
      loyalty: g.corrupt ? 0.3 : 0.8,
    };
  }
  const _regOpts = { faction: "", clique: null, personality: null, game: GAME, leader: false };
  function register(a, arch, faction, clique, pers) {
    const b = BR();
    if (!b || !b.register) return;
    _regOpts.faction = faction; _regOpts.clique = clique; _regOpts.personality = pers;
    _regOpts.leader = !!(clique && a.isLeader);
    try { b.register(a, arch, _regOpts); } catch (e) { return; }
    a._brainClique = clique;
    const rec = a._brain;
    if (rec) rec.game = GAME;
  }
  let syncT = 0;
  function syncCast(dt, force) {
    syncT -= dt;
    if (syncT > 0 && !force) return;
    syncT = 1.0;
    const b0 = BR();
    if (!b0 || !wire()) return;
    const npcs = CBZ.npcs || [];
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.group || n._crowd) continue;
      if (n.gang === undefined) continue;                 // ai.js has not dealt him in yet
      const cq = cliqueId(carKey(n));
      if (n._brain && n._brainClique === cq && n._brainReg) {
        // the shotcaller passed (ai.js kill(): leadership goes to an heir)
        if (cq && n.isLeader && !n._brain.leader && b0.social.setLeader) b0.social.setLeader(cq, n);
        continue;
      }
      register(n, "inmate", "inmates", cq, inmatePersonality(n));
      n._brainReg = true;
    }
    const gs = CBZ.guards || [];
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i];
      if (!g || !g.group || g._brainReg) continue;
      register(g, g.kind === "warden" ? "warden" : "guard", "guards", null, guardPersonality(g));
      g._brainReg = true;
    }
  }
  PB.sync = function () { syncCast(0, true); };

  /* ==========================================================
     2. THE EXECUTOR — the prison's own movers and acts behind act.*
     ========================================================== */
  let frameDt = 1 / 60;
  function speedOf(a, s) {
    const base = a.baseSpeed || a.speed || 2.2;
    if (typeof s === "number") return s;
    if (s === "run") return base * 1.7;
    if (s === "jog") return base * 1.3;
    return base;
  }
  const exec = {
    /* THE PRISON'S OWN MOVERS WIN. A screw walks the prison navigator
       (guards.js walkTo -> CBZ.navGrid, doors and all) and an inmate walks
       npc.js's mover through prisonnav; a generic steering seam knows
       neither. The VERBS seam is still asked first for the physical acts
       (verb() below), so its animations are used when it has them. */
    prefer: true,
    moveTo(a, x, z, opts) {
      opts = opts || {};
      if (!a || !a.group) return false;
      if (a._brainNoMove) return true;          // another system owns his feet (capture.js's arrest)
      if (a._spraying) return true;             // planted: nobody walks and sprays (guardLawStep stands him)
      const sp = speedOf(a, opts.speed);
      if (isStaff(a) && CBZ.guardWalkTo) {
        const arrive = opts.arrive != null ? opts.arrive : 0.6;
        const d = Math.hypot(x - a.group.position.x, z - a.group.position.z);
        if (d <= arrive) return true;
        CBZ.guardWalkTo(a, x, z, sp, frameDt);
        return true;
      }
      if (a.target && a.target.set) {
        // an inmate's own mover (npc.js) walks to `target` at the pace his
        // brain returns this think
        a.target.set(x, 0, z);
        a.pause = 0;
        return true;
      }
      return false;
    },
    stop(a) {
      if (!a || !a.group) return;
      if (isStaff(a)) return;                   // guards.js / guardLawStep animate him standing
      if (a.target && a.target.set) a.target.set(a.group.position.x, 0, a.group.position.z);
    },
    face(a, x, z) {
      if (!a || !a.group || a._brainNoMove) return;
      if (isStaff(a) && CBZ.guardFaceTo) { CBZ.guardFaceTo(a, x, z, 0.002, frameDt); return; }
      // the motor's bounded turn (CBZ.moves.faceAt), the same one npc.js walks with
      const M = CBZ.moves;
      if (M && M.faceAt) { a.group.rotation.y = M.faceAt(M.motor(a), a.group.rotation.y, a.group.position, x, z, frameDt); return; }
      a.group.rotation.y = Math.atan2(x - a.group.position.x, z - a.group.position.z);
    },
    posture(a, p) {
      const ch = a && a.char;
      if (!ch) return;
      if (p === "handsUp") { ch.handsUp = true; ch.surrender = false; }
      else if (p === "kneel" || p === "prone" || p === "cower") { ch.surrender = true; ch.handsUp = false; }
      else if (p === "stand") { ch.handsUp = false; ch.surrender = false; }
    },
    say(a, line, opts) {
      if (!a || !line || !CBZ.prisonSay) return false;
      try { return CBZ.prisonSay(a, line, { secs: (opts && opts.secs) || 1.8, force: true }); } catch (e) { return false; }
    },
    verb(name, a, b, opts) {
      if (!a || !b) return false;
      // CBZ.verbs (the VERBS lead's one library) animates it when it can; the
      // prison's own state for the act is set either way
      const V = CBZ.verbs;
      const cuffing = name === "restrain" || name === "cuff";
      // the force rung: spray, stick, hands or the taser is his to choose (systems/prisonforce.js)
      if (name === "tase" && CBZ.prisonForce) { const pf = CBZ.prisonForce.use(a, b); if (pf !== null) return pf; }
      // THE RULE (systems/arrest.js): hands up, on his knees, down or out.
      // A man on his feet who has not given up is taken down first.
      const AR = CBZ.arrest;
      if (cuffing && !isPlayer(b) && AR && AR.cuffable && !AR.cuffable(b)) return false;
      // AN INMATE'S CUFFS ARE THE PLAYER'S: systems/arrest.js's take (the cuff
      // verb, then his hand on the arm and the walk to the man's cell). The
      // ladder reads the handle (done / result.outcome) like any verb session.
      // No take, no cuffs: this used to fall through to cuffs with nobody's
      // hands on him.
      if (cuffing && !isPlayer(b)) return (AR && AR.take ? takeInmate(a, b) : null) || false;
      const f = V && (typeof V[name] === "function" ? V[name] : typeof V[VALIAS[name]] === "function" ? V[VALIAS[name]] : null);
      if (f) {
        let r = false;
        // the prison's cuffed hold starts when the cuffs CLOSE, not when the
        // screw sets off towards him
        const o = cuffing && !isPlayer(b)
          ? Object.assign({}, opts, { far: true, onOutcome: function (S, k) { if (k === "cuffed") cuffInmate(b, a, true); } })
          : opts;
        try { r = f.call(V, a, b, o); } catch (e) { r = false; }
        if (r) return r;
      }
      if (cuffing) return cuffInmate(b, a);
      if (name === "tase" || name === "taser") return taseInmate(b, a);
      if (name === "baton" || name === "strike" || name === "punch") return batonInmate(b, a, name);
      if (name === "tackle" || name === "grab") return tackleInmate(b, a);
      if (name === "shove") return shoveActor(b, a);
      if (name === "escort" || name === "release") return false;
      return false;
    },
  };
  PB.exec = exec;
  const VALIAS = { cuff: "restrain", restrain: "cuff", tase: "taser", taser: "tase", tackle: "takedown" };

  // ---- the physical acts the prison already knows how to do ----------------
  const CUFF_SECS = 16;
  function cuffInmate(n, gd, quiet) {
    if (!n || n.dead || isPlayer(n) || isStaff(n)) return false;
    n._cuffHeld = true;
    n.cuffed = true;
    n._cuffT = CUFF_SECS;
    n._cuffBy = gd || null;
    n.aiState = "wander"; n.foe = null; n.huntPlayer = 0; n._blow = null;
    if (n.char) { n.char.cuffed = true; n.char.handsUp = false; n.char.surrender = true; n.char.fightStance = false; n.char.punchT = 0; }
    if (n.target && n.target.set) n.target.set(n.group.position.x, 0, n.group.position.z);
    if (!quiet && CBZ.sfx) { try { CBZ.sfx("step"); } catch (e) {} }
    if (CBZ.prisonLawCount) CBZ.prisonLawCount("cuffs");
    return true;
  }
  function uncuffInmate(n) {
    n.cuffed = false; n._cuffT = 0; n._cuffBy = null; n._cuffHeld = false;
    if (n.char) { n.char.cuffed = false; n.char.surrender = false; n.char.handsUp = false; }
    // the fight is out of him: no swinging for a good while, home first
    n._lawHeldT = 90;
    n._brokenUpT = Math.max(n._brokenUpT || 0, 30);
    sendHome(n, 1.0);
  }
  PB.cuff = cuffInmate;       // (n, by, quiet) the cuffed hold, whoever closed them (a screw, the officer player)
  PB.uncuff = uncuffInmate;
  /* THE TASER ON AN INMATE IS THE PLAYER'S (systems/arrest.js A.tase with a
     target): it can miss (range, a man on the move, the officer's tier), the
     probes fly, a hit locks him and drops him along the shot. Returns the
     result ({ hit }) so the ladder reloads on a miss. */
  function taseInmate(n, gd) {
    if (!n || n.dead || isPlayer(n)) return false;
    if (CBZ.prisonLawCount) CBZ.prisonLawCount("tases");
    const AR = CBZ.arrest;
    let r = null;
    if (AR && AR.tase) { try { r = AR.tase(gd, { target: n }); } catch (e) { r = null; } }
    if (!r) {
      if (CBZ.vitals && CBZ.vitals.tase) CBZ.vitals.tase(n, 4, { by: gd || null });
      else n.ko = Math.max(n.ko || 0, 2.4);
      r = { hit: true };
    }
    if (r.hit) { n.aiState = "wander"; n.foe = null; n._blow = null; }
    return r;
  }

  /* ---- HIS HAND ON THE ARM, AND THE WALK TO THE CELL ----------------------
     The cuffs close (onCuffed), the screw is on escort duty (guards.js leaves
     his body to the verbs, and he is nobody's backup meanwhile), and the man
     is walked to his own bunk. There: the cuffs come off and he is kept in
     his cell for CONFINE_S. Torn loose or the screw put down: the case ends
     and the cuffed hold runs out on its own (inmateThink). */
  const CONFINE_S = 120;
  function homeSpot(n) {
    const R = CBZ.prisonRest;
    const bed = R && R.place ? R.place(n) : null;
    if (bed && CBZ.rest && CBZ.rest.approach) { const p = CBZ.rest.approach(bed); if (p && isFinite(p.x) && isFinite(p.z)) return { x: p.x, z: p.z }; }
    if (n.region) { const r = n.region; return { x: (r[0] + r[1]) * 0.5, z: (r[2] + r[3]) * 0.5 }; }
    return null;
  }
  function takeLive(n) { const h = n && n._lawTake; return !!(h && !h.done); }
  function takeInmate(gd, n) {
    const AR = CBZ.arrest;
    let h = null;
    try {
      h = AR.take(gd, {
        target: n, walk: 1.25, arrive: 0.9,
        to: function () { return n._lawHome || null; },
        onCuffed: function () {
          cuffInmate(n, gd, true);
          n._lawHome = homeSpot(n);
          gd._escort = true;
          if (CBZ.officers) CBZ.officers.second(gd, n);          // (his other arm)
        },
        onArrived: function (hh) { hh.finish(); lockedUp(n, gd); },
        onStall: function (hh) { hh.finish(); lockedUp(n, gd); },
        onBroke: function () { gd._escort = false; n._lawTake = null; if (gd._yardCase === n) endCase(gd); },
      });
    } catch (e) { h = null; }
    if (h) n._lawTake = h;
    return h;
  }
  function lockedUp(n, gd) {
    gd._escort = false;
    n._lawTake = null;
    if (gd._yardCase === n) endCase(gd);
    // out of the cuffs at his bunk (the uncuff verb, his hands), then kept in
    const V = CBZ.verbs;
    let S = null;
    if (V && V.uncuff && !n.dead) {
      try { S = V.uncuff(gd, n, { far: true, onOutcome: function () { if (n.cuffed) uncuffInmate(n); } }); } catch (e) { S = null; }
    }
    if (!S) {
      if (V && V.setCuffs) { try { V.setCuffs(n, false); } catch (e) {} }
      uncuffInmate(n);
    } else n._cuffT = Math.min(n._cuffT || 0, 3);    // the verb's outcome lets him up; this is the backstop
    n._confineT = CONFINE_S;
  }
  // the stick: blunt trauma (CBZ.vitals.blunt). A screw aims at the arms and
  // the legs (it is a compliance tool); now and then one catches the head.
  const BATON_ZONES = ["armL", "armR", "legs", "body", "legs", "head"];
  function batonInmate(n, gd, kind) {
    if (!n || n.dead || isPlayer(n)) return false;
    n.hp = Math.max(1, (n.hp != null ? n.hp : 100) - (9 + rng() * 5));
    if (gd && gd.char) { gd.char.punchKind = "hook"; gd.char.punchDur = 0.3; gd.char.punchT = 0.3; }
    let dx = 0, dz = 0;
    if (gd && gd.group && n.group) {
      dx = n.group.position.x - gd.group.position.x; dz = n.group.position.z - gd.group.position.z;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    }
    const baton = kind === "baton" || kind === "strike";
    const zone = BATON_ZONES[(rng() * BATON_ZONES.length) | 0];
    const out = CBZ.vitals && CBZ.vitals.blunt ? CBZ.vitals.blunt(n, {
      zone, power: 0.55 + rng() * 0.3,
      weapon: baton ? "baton" : "fist", by: gd || null, dirX: dx, dirZ: dz,
    }) : "none";
    // what the stick throws: the blood already on him where it landed, and off the stick
    if (CBZ.goreBlow) CBZ.goreBlow(n, gd || null, null, { dir: { x: dx, z: dz }, zone, force: 0.9 });
    if (out === "none" || out === "stagger") {
      if (CBZ.knockback && gd && gd.group) CBZ.knockback(n, gd.group.position.x, gd.group.position.z, 0.7);
    } else if (out === "knockdown" && CBZ.verbs && CBZ.verbs.knockdown) {
      CBZ.verbs.knockdown(n, { dir: { x: dx, z: dz }, ko: true, dur: 2 + rng() * 2, power: 0.7 });
    }
    if (CBZ.worldSfx && n.group) { try { CBZ.worldSfx("punch", n.group.position.x, n.group.position.z, {}); } catch (e) {} }
    return true;
  }
  function tackleInmate(n, gd) {
    if (!n || n.dead || isPlayer(n)) return false;
    n.ko = Math.max(n.ko || 0, 1.6);
    n.aiState = "wander"; n.foe = null;
    if (CBZ.knockback && gd && gd.group) CBZ.knockback(n, gd.group.position.x, gd.group.position.z, 1.0);
    return true;
  }
  // a hand in the chest: moves him, costs nothing
  function shoveActor(target, by) {
    if (!target || !by || !by.group) return false;
    if (by.char) { by.char.punchKind = "shove"; by.char.punchDur = 0.30; by.char.punchT = 0.30; }
    if (isPlayer(target)) {
      const px = CBZ.player.pos.x, pz = CBZ.player.pos.z;
      const kx = px - by.group.position.x, kz = pz - by.group.position.z, kd = Math.hypot(kx, kz) || 1;
      // (the shove through the one mover, systems/bodymove.js: into the wall, not through it)
      if (CBZ.bodyMove) CBZ.bodyMove(CBZ.player, (kx / kd) * 0.6, 0, (kz / kd) * 0.6, null);
      else { CBZ.player.pos.x += (kx / kd) * 0.6; CBZ.player.pos.z += (kz / kd) * 0.6; }
      if (CBZ.playerHitReact) CBZ.playerHitReact(0.14);
      return true;
    }
    if (CBZ.knockback) CBZ.knockback(target, by.group.position.x, by.group.position.z, 0.5);
    return true;
  }
  PB.shove = shoveActor;

  // where a man goes when he is done: his rack's side if he has one, else the
  // far side of his own patch
  function sendHome(n, pace) {
    if (!n || !n.target || !n.target.set) return;
    let x = null, z = null;
    const R = CBZ.prisonRest;
    const bed = R && R.place ? R.place(n) : null;
    if (bed && CBZ.rest && CBZ.rest.approach) { const p = CBZ.rest.approach(bed); x = p.x; z = p.z; }
    else if (n.region) { const r = n.region; x = (r[0] + r[1]) * 0.5; z = (r[2] + r[3]) * 0.5; }
    if (x == null) return;
    n.target.set(x, 0, z);
    n._homeX = x; n._homeZ = z; n._homePace = pace || 1;
  }

  /* ==========================================================
     3. YARD LAW — a screw who sees a fight runs the ladder on its starter
     ========================================================== */
  const LAW_OPTS = { roe: "nonlethal", warnRange: 11, orderRange: 5.0, cuffRange: 1.35, patience: 3.4 };
  const LAW_LOSE_R = 26;
  function freeScrew(gd) {
    // the warden never runs the ladder himself: he orders an officer to (prisonwarden.js)
    return !!(gd && gd.group && gd.kind !== "warden" && !gd.dead && !(gd.ko > 0) && !gd.asleep && !(gd.bribed > 0) && !gd.tied &&
      !gd._escort && gd.intimidMode !== "scared" && !(gd.hunt > 0) && !gd._yardCase && !gd._shift && !(gd._job && !gd._job.soft) && !(gd.pause > 0));
  }
  // begin a case: officer -> inmate. The authority record lives on gd._brain.case.
  function beginCase(gd, n, reason) {
    const b = BR();
    if (!b || !b.authority || !freeScrew(gd) || !alive(n) || n.cuffed || n._lawBy) return false;
    try { b.authority.begin(gd, n, reason || "fight", LAW_OPTS); } catch (e) { return false; }
    gd._yardCase = n; gd._yardHold = false; gd._yardT = 0; gd._yardD0 = dist(gd, n);
    n._lawBy = gd; n._lawAns = null; n._lawAnsT = 0;
    gd.investigate = null; gd._returning = false;
    return true;
  }
  PB.beginCase = beginCase;
  function endCase(gd) {
    const n = gd._yardCase;
    // the walk to the cell ends with the case (he lets go of the arm)
    if (n && takeLive(n) && n._lawTake.officer === gd) { try { n._lawTake.cancel(); } catch (e) {} n._lawTake = null; }
    if (gd._escort && n && n.cuffed) gd._escort = false;
    const b = BR();
    if (b && b.authority) { try { b.authority.cancel(gd); } catch (e) {} }
    gd._yardCase = null; gd._yardHold = false;
    if (n && n._lawBy === gd) {
      n._lawBy = null; n._lawAns = null;
      if (!n.cuffed && n.char) { n.char.handsUp = false; n.char.surrender = false; }
    }
    // back to the nearest point of his round
    gd._returning = true;
  }
  PB.endCase = endCase;

  function suspectState(n, gd) {
    const vx = n._vx || 0, vz = n._vz || 0;
    const ch = n.char || {};
    return {
      speed: Math.hypot(vx, vz),
      handsUp: !!ch.handsUp,
      kneeling: !!ch.surrender,
      prone: !!(n.ko > 0) || !!(CBZ.arrest && CBZ.arrest.downState && CBZ.arrest.downState(n)),
      armed: !!(n._shankOut || n.hasGun),
      aiming: false,
      // still swinging once he has had a beat to hear it (the first shout
      // lands mid-fight; it is what he does AFTER it that counts)
      attacking: (gd._yardT || 0) > 1.2 && n.aiState === "fight" && !!n.foe && alive(n.foe) && dist(n, n.foe) < 2.4,
      // got clear away: well past where the case started (a screw sent from
      // across the yard is not "losing" a man he has not reached yet)
      fled: dist(n, gd) > Math.max(LAW_LOSE_R, (gd._yardD0 || 0) + 10),
    };
  }
  /* guards.js think() calls this every frame for a screw with a yard case,
     after his own perception ran. true = the case owns him this frame. The
     ladder itself (CBZ.brain.authority.step) walks him (act.moveTo), turns
     him (act.face), speaks (act.say) and cuffs/tases (act.verb) through the
     executor above: this only frames it for the prison. */
  PB.guardLawStep = function (gd, dt) {
    const n = gd._yardCase;
    if (!n) return false;
    frameDt = dt || frameDt;
    // the PLAYER outranks any yard case: a hunt drops it
    if (gd.hunt > 0 || gd.dead || gd.ko > 0 || !inPrison()) { endCase(gd); return false; }
    if (n.dead || n.escaped) { endCase(gd); return false; }
    gd._yardT += dt;
    gd._yardTick = now();
    const nx = n.group.position.x, nz = n.group.position.z;
    if (CBZ.guardLookAt) CBZ.guardLookAt(gd, nx, nz);
    // standing over a cuffed man until he is let up
    if (gd._yardHold) {
      if (!n.cuffed) { endCase(gd); return false; }
      if (dist(gd, n) > 1.9) exec.moveTo(gd, nx, nz, { speed: "walk", arrive: 1.5 });
      else { exec.face(gd, nx, nz); if (CBZ.guardIdle) CBZ.guardIdle(gd, dt); }
      return true;
    }
    const b = BR();
    if (!b || !b.authority) { endCase(gd); return false; }
    const cmd0 = gd._walkM || 0;
    let r = null;
    try { r = b.authority.step(gd, dt, suspectState(n, gd)); } catch (e) { r = null; }
    // a screw the ladder did not walk this frame is standing: his rig idles
    if ((gd._walkM || 0) === cmd0 && CBZ.guardIdle) CBZ.guardIdle(gd, dt);
    const phase = r && r.phase;
    if (!phase || phase === "done") {
      if (n.cuffed) { gd._yardHold = true; return true; }
      endCase(gd); return false;
    }
    if (phase !== gd._yardPhase) {
      gd._yardPhase = phase;
      if (phase === "order" && CBZ.prisonLawCount) CBZ.prisonLawCount("orders");
    }
    if (phase === "cuff" && n.cuffed) gd._yardHold = true;
    return true;
  };

  /* who of the screws takes a fight he can see. Polled at 2 Hz; the fight is
     "seen" through the one sight test. The starter is the man who threw first
     (ai.js stamps _fightStarter), else whoever is winning. */
  let lawPollT = 0;
  function yardLawPoll(dt) {
    lawPollT -= dt;
    if (lawPollT > 0) return;
    lawPollT = 0.5;
    const b = BR();
    if (!b || !b.perception || !b.authority) return;
    const npcs = CBZ.npcs || [];
    const gs = CBZ.guards || [];
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !alive(n) || n._lawBy || n.cuffed || !n.group) continue;
      let starter = null, reason = "fight";
      if (n.aiState === "fight" && n.foe) {
        if (isStaff(n.foe)) continue;                    // a man swinging at a screw is the screw's problem
        starter = n._fightStarter && n._fightStarter.group && alive(n._fightStarter) ? n._fightStarter : n;
      } else if (n.aiState === "escape" || (CBZ.prisonSterileAt && CBZ.prisonSterileAt(n.group.position.x, n.group.position.z))) {
        // a man running for the gate or on the wire road: the same ladder
        starter = n; reason = "escape";
      } else continue;
      if (starter._lawBy || starter.cuffed) continue;
      const p = n.group.position;
      let best = null, bd = Infinity;
      for (let k = 0; k < gs.length; k++) {
        const gd = gs[k];
        if (!freeScrew(gd)) continue;
        const d = Math.hypot(gd.group.position.x - p.x, gd.group.position.z - p.z);
        if (d > 30 || d >= bd) continue;
        let sees = false;
        try { sees = b.perception.seesPoint(gd, p.x, p.y || 0, p.z, null); } catch (e) { sees = false; }
        if (sees) { bd = d; best = gd; }
      }
      if (best) beginCase(best, starter, reason);
    }
  }

  /* ==========================================================
     3b. A MAN DOWN BLEEDING GETS HELP (CBZ.vitals). His own people — the
         men of his car within ~12 m who are not in a fight — walk over,
         kneel and wrap it; Doc Mercer and the orderly do it for anyone in
         reach of the infirmary. A man on his feet and safe wraps himself
         (vitals does that on its own, slower, with his shirt).
     ========================================================== */
  const MEDICS = { "Doc Mercer": 1, "Orderly Pratt": 1, "Orderly Kemp": 1 };
  const TEND_R = 12, MEDIC_R = 15, TEND_SECS = 30;
  function isMedic(m) { return !!(m && m.data && MEDICS[m.data.name]); }
  function needsCare(x) {
    const V = CBZ.vitals;
    if (!V || !x || x.dead || !x.group || x.escaped || x._borne || x._ward || isPlayer(x)) return false;
    if (!(V.unbandaged(x) > 0)) return false;
    const st = V.state(x);
    return st === "down" || st === "ko" || st === "tased" || (st === "ok" && V.bleeding(x));
  }
  function canTend(m) {
    const V = CBZ.vitals;
    return !!(m && m.group && !m.dead && !(m.ko > 0) && !m.escaped && !isStaff(m) && !m._medicFor &&
      m.aiState !== "fight" && !m.foe && !((m.huntPlayer || 0) > 0) && !m.cuffed && !m._lawBy &&
      !((m._routT || 0) > 0) && !m._demand && !m._propSeat
 && !m._propLie && V.state(m) === "ok" && !V.bleeding(m));
  }
  function carriesRoll(m) {
    if (isMedic(m)) return true;
    const E = CBZ.econ, ld = E && E.rollLoadout ? E.rollLoadout(m) : null;
    return !!(ld && ld.items && ld.items.indexOf("Bandage") >= 0);
  }
  function medicPoll() {
    const V = CBZ.vitals, npcs = CBZ.npcs || [];
    if (!V) return;
    const pats = (CBZ.guards || []).concat(npcs);
    for (let i = 0; i < pats.length; i++) {
      const p = pats[i];
      if (!needsCare(p)) continue;
      if (p._medicBy && p._medicBy._medicFor === p && !p._medicBy.dead) continue;
      const pc = carKey(p), staff = isStaff(p);
      let best = null, bd = 1e9;
      for (let j = 0; j < npcs.length; j++) {
        const m = npcs[j];
        if (m === p) continue;
        const medic = isMedic(m);
        if (!medic && (staff || pc < 0 || carKey(m) !== pc)) continue;
        const d = dist(m, p);
        if (d > (medic ? MEDIC_R : TEND_R) || d >= bd || !canTend(m)) continue;
        best = m; bd = d;
      }
      if (!best) continue;
      best._medicFor = p; best._medicT = TEND_SECS; p._medicBy = best;
    }
  }
  function endTend(n) {
    const p = n._medicFor;
    if (p && p._medicBy === n) p._medicBy = null;
    n._medicFor = null; n._medicT = 0;
    if (n._medicCrouch) { n._medicCrouch = false; if (CBZ.moves && CBZ.moves.crouch) { try { CBZ.moves.crouch(n, false); } catch (e) {} } }
  }
  // his think while he is tending a man: walk over, get down, wrap it
  function medicThink(n, dt) {
    const p = n._medicFor;
    if (!p) return null;
    const V = CBZ.vitals;
    n._medicT = (n._medicT || 0) - dt;
    const quit = !V || !p.group || p.dead || p.escaped || n._medicT <= 0 || n.aiState === "fight" || n.foe ||
      (n.huntPlayer || 0) > 0 || n._lawBy || n.cuffed || n.ko > 0 || V.state(n) !== "ok";
    if (quit || (!(V.unbandaged(p) > 0) && V.bandaging(p) < 0)) { endTend(n); return null; }
    const pp = p.group.position, np = n.group.position;
    const d = Math.hypot(pp.x - np.x, pp.z - np.z);
    if (d > 1.25) {
      if (n._medicCrouch) { n._medicCrouch = false; if (CBZ.moves && CBZ.moves.crouch) { try { CBZ.moves.crouch(n, false); } catch (e) {} } }
      const k = (d - 0.85) / d;
      n.target.set(np.x + (pp.x - np.x) * k, 0, np.z + (pp.z - np.z) * k);
      n.pause = 0;
      return (n.baseSpeed || n.speed || 2) * (d > 5 ? 1.5 : 1.05);
    }
    exec.stop(n);
    exec.face(n, pp.x, pp.z);
    if (V.bandaging(p) < 0) {
      if (V.state(p) !== "ok" && !n._medicCrouch && CBZ.moves && CBZ.moves.crouch) {
        try { n._medicCrouch = !!CBZ.moves.crouch(n, true); } catch (e) {}
      }
      V.bandage(n, p, { roll: carriesRoll(n) });
    }
    return 0;
  }
  PB.medicThink = medicThink;

  /* ==========================================================
     4. THE ORDER, from the inmate's side — called at the top of aiThink.
        Returns a move speed while the law owns him, else null.
     ========================================================== */
  const ANSWER_DWELL = 1.8;   // s a decision holds before it may change
  PB.inmateThink = function (n, dt) {
    if (!inPrison()) return null;
    // CUFFED: kneeling, hands behind him, until the screw lets him up
    if (n.cuffed) {
      // cuffs put on by another hand (the VERBS seam) start the same hold
      if (!n._cuffHeld) { n._cuffHeld = true; n._cuffT = CUFF_SECS; n._cuffBy = n._cuffBy || n._lawBy || null; }
      // on the walk to his cell: the escort verb has his body
      if (takeLive(n)) { n.foe = null; n.huntPlayer = 0; if (n.char) n.char.cuffed = true; return 0; }
      n._cuffT = (n._cuffT || 0) - dt;
      if (n.char) { n.char.cuffed = true; n.char.surrender = true; }
      n.foe = null; n.huntPlayer = 0;
      if (n.target && n.target.set) n.target.set(n.group.position.x, 0, n.group.position.z);
      if (n._cuffT <= 0 || !n._cuffBy || n._cuffBy.dead || n._cuffBy.ko > 0) {
        const gd = n._cuffBy;
        uncuffInmate(n);
        if (gd && gd._yardCase === n) endCase(gd);
      }
      return 0;
    }
    if ((n._lawHeldT || 0) > 0) n._lawHeldT -= dt;
    // PEPPER SPRAY IN HIS EYES (systems/prisonforce.js)
    if (CBZ.prisonForce) { const oc = CBZ.prisonForce.think(n, dt); if (oc != null) return oc; }
    // HIS CELL IS BEING SEARCHED (systems/celltoss.js): out, and hands on the bars
    if (n._toss && CBZ.cellToss) { const ct = CBZ.cellToss.inmate(n, dt); if (ct != null) return ct; }
    // KEPT IN: walked to his cell by a screw, he stays there a while
    if ((n._confineT || 0) > 0) {
      n._confineT -= dt;
      n.foe = null; n.huntPlayer = 0;
      if (n.aiState === "fight" || n.aiState === "escape") n.aiState = "wander";
      const hs = n._lawHome;
      if (hs && n.target) {
        const q = n.group.position;
        if (Math.hypot(hs.x - q.x, hs.z - q.z) > 1.0) { n.target.set(hs.x, 0, hs.z); n.pause = 0; return n.baseSpeed || n.speed || 2; }
        n.target.set(q.x, 0, q.z);
        return 0;
      }
    }
    // ROUT: running for his house, not fighting
    if ((n._routT || 0) > 0) {
      n._routT -= dt;
      n.foe = null;
      if (n.aiState === "fight") n.aiState = "wander";
      if (n._homeX != null && n.target) n.target.set(n._homeX, 0, n._homeZ);
      if (n._routT <= 0 || (n._homeX != null && Math.hypot(n._homeX - n.group.position.x, n._homeZ - n.group.position.z) < 1.2)) {
        n._routT = 0; n.aiState = "wander"; n.aiTimer = 1 + rng() * 2;
        return null;
      }
      return (n.baseSpeed || 2) * 1.6;
    }
    // TENDING A MAN (3b): the law comes first, anything else waits
    if (n._medicFor) {
      if (n._lawBy) endTend(n);
      else { const mt = medicThink(n, dt); if (mt != null) return mt; }
    }
    const gd = n._lawBy;
    if (!gd) return null;
    // a screw whose case stopped running (called away, knocked down, stood
    // up by something else) is not standing over him any more: he gets up
    if (gd._yardCase === n && now() - (gd._yardTick != null ? gd._yardTick : now()) > 2) endCase(gd);
    if (gd._yardCase !== n || gd.dead || gd.ko > 0) { n._lawBy = null; n._lawAns = null; if (n.char) { n.char.handsUp = false; n.char.surrender = false; } return null; }
    const b = BR();
    const d = dist(n, gd);
    const phase = gd._yardPhase || "observe";
    if (phase === "observe") return null;                 // he has not said anything yet
    // THE ANSWER, held for a dwell: no flip-flopping between down and up
    n._lawAnsT = (n._lawAnsT || 0) - dt;
    if (!n._lawAns || (n._lawAnsT <= 0 && n._lawAns !== "comply")) {
      let ans = "comply";
      if (b && b.threat && b.threat.respond) {
        try {
          ans = b.threat.respond(n, {
            source: gd, x: gd.group.position.x, z: gd.group.position.z,
            armed: true, aimingAtMe: false, distance: d, kind: "authority", authority: true,
          }) || "comply";
        } catch (e) { ans = "comply"; }
      }
      if (ans === "surrender" || ans === "freeze" || ans === "cover" || ans === "ignore") ans = "comply";
      // a man mid-swing with a real grudge keeps swinging; a hurt man goes down
      if (ans === "fight" && n.hp != null && n.hp < (n.maxHp || 100) * 0.3) ans = "comply";
      n._lawAns = ans; n._lawAnsT = ANSWER_DWELL;
    }
    const ans = n._lawAns;
    if (ans === "comply") {
      // he stops: the fight is over for both of them
      const f = n.foe;
      n.foe = null;
      if (n.aiState === "fight" || n.aiState === "flee") n.aiState = "wander";
      if (f && f.foe === n) { f.foe = null; f.aiState = "wander"; f.aiTimer = 1.5 + rng(); f._brokenUpT = Math.max(f._brokenUpT || 0, 20); }
      exec.stop(n);
      exec.face(n, gd.group.position.x, gd.group.position.z);
      exec.posture(n, phase === "warn" ? "handsUp" : "kneel");
      return 0;
    }
    if (ans === "flee") {
      if (n.char) { n.char.handsUp = false; n.char.surrender = false; }
      n.foe = null;
      n.aiState = "flee"; n.fleeT = Math.max(n.fleeT || 0, 2.5);
      const p = n.group.position, gp = gd.group.position;
      const ax = p.x - gp.x, az = p.z - gp.z, al = Math.hypot(ax, az) || 1;
      if (n.target) n.target.set(p.x + ax / al * 8, 0, p.z + az / al * 8);
      return (n.baseSpeed || 2) * 1.7;
    }
    // fight: he keeps at it (the ladder escalates on its own)
    if (n.char) { n.char.handsUp = false; n.char.surrender = false; }
    return null;
  };

  /* ==========================================================
     5. WITNESSES — social.crime + the prison's vetting + onReport
     ========================================================== */
  // would THIS man really talk? The old detection.js snitch odds, now a veto
  // over the brain's pick instead of a second witness system.
  function willTalk(n, perp, meta) {
    const g = G();
    const pl = CBZ.player;
    if (isPlayer(perp)) {
      const sameGang = pl && pl.gang != null && n.gang === pl.gang;
      const rivalGang = pl && pl.gang != null && n.gang >= 0 && n.gang !== pl.gang;
      const prot = n.gang >= 0 && CBZ.gangProtection && CBZ.gangProtection(n.gang) > 0;
      const standing = CBZ.gangStanding ? CBZ.gangStanding(n.gang) : 0;
      if ((sameGang || prot) && standing > -20) return false;
      const p = n.personality || {};
      let chance = meta && meta.copCrime ? 0.55 : 0.45;
      chance += ((p.snitch != null ? p.snitch : 0.5) - 0.5) * 0.44;
      chance += ((g.detection || 0) / 100) * 0.14;
      chance += rivalGang ? 0.18 : 0;
      chance += (n.playerGrudge || 0) * 0.025;
      chance -= (n.playerTrust || 0) * 0.02;
      chance -= (n.playerFear || 0) * 0.018;
      chance -= Math.max(0, standing) * 0.002;
      if ((g.racketProtectionT || 0) > 0) chance += rivalGang ? 0.04 : -0.08;
      if ((g.lowProfileT || 0) > 0) chance -= 0.08;
      return rng() < clamp(chance, 0.02, 0.95);
    }
    // an inmate on an inmate: nobody rats on his own car, and a man from a
    // car at odds with the perp's is glad to
    const pc = carKey(perp), nc = carKey(n);
    if (perp && pc >= 0 && nc === pc) return false;
    const p = n.personality || {};
    let chance = 0.18 + ((p.snitch != null ? p.snitch : 0.5) - 0.5) * 0.4;
    if (perp && pc >= 0 && nc >= 0 && nc !== pc) {
      const PC = CBZ.prisonCars;
      chance += PC ? Math.min(0.25, 0.05 + PC.tension(nc, pc) / 160) : 0.2;
    }
    return rng() < clamp(chance, 0.02, 0.9);
  }
  PB.willTalk = willTalk;
  // SCARED OFF: the perp's people are standing on him and he knows it
  function scaredOff(n, perp) {
    if (!perp || !n.group) return false;
    const b = BR();
    const pers = (n._brain && n._brain.personality) || {};
    const courage = pers.courage != null ? pers.courage : 0.5;
    let stare = 0;
    if (isPlayer(perp)) {
      if (CBZ.player && Math.hypot(CBZ.player.pos.x - n.group.position.x, CBZ.player.pos.z - n.group.position.z) < 5) stare += 1;
    } else if (perp.group) {
      if (alive(perp) && dist(perp, n) < 6) stare += 1;
      const cq = cliqueId(carKey(perp));
      if (cq && b && b.social && b.social.cliqueMates) {
        let mates = null;
        try { mates = b.social.cliqueMates(perp, 30); } catch (e) { mates = null; }
        if (mates) for (let i = 0; i < mates.length; i++) if (alive(mates[i]) && dist(mates[i], n) < 6) stare += 1;
      }
    }
    return stare > 0 && rng() < clamp(stare * 0.45 - courage * 0.5 + 0.2, 0, 0.95);
  }
  PB.scaredOff = scaredOff;

  // how the prison plays each witness answer on a man's body
  function playWitness(n, w, perp) {
    const r = w.response;
    if (r === "flee") {
      if (n.aiState === "wander" || n.aiState === "socialize") {
        // AWAY from it (a flee with no heading picked a random corner — often
        // the one past the crime)
        fleeFromPoint(n, w.x, w.z, 14, 2.2 + rng() * 2);
        n.pause = Math.max(n.pause || 0, rng() * 0.5);     // not the whole yard on one frame
      }
    } else if (r === "cower") {
      // he freezes where he stands and watches it, he does not run
      if (n.aiState === "wander") n.pause = Math.max(n.pause || 0, 1 + rng() * 1.5);
      if (CBZ.npcStare) CBZ.npcStare(n, 2 + rng(), perp && perp.group ? perp.group.position : null);
    } else if (r === "cheer" || r === "film" || r === "intervene" || r === "ignore") {
      if (CBZ.npcStare && perp && perp.group) CBZ.npcStare(n, 2.2 + rng() * 1.5, perp.group.position);
      else if (CBZ.npcStare && isPlayer(perp)) CBZ.npcStare(n, 2.2);
    }
  }

  /* The one crime call for the prison. detection.js (the player's crimes) and
     entities/ai.js (a yard fight, a shanking) both land here.
       kind      "assault" | "fight" | "theft" | "gunshot" | "stabbing" | ...
       perp      the player or an inmate
       severity  0..1
       info      { amount, meta, victim, reportSnitch: fn(n, amount, meta) -> bool }
     Returns how many men are now going to talk. */
  const _crimeOpts = { game: GAME, victim: null, sightRange: 18 };
  PB.crime = function (kind, x, z, perp, severity, info) {
    const b = BR();
    if (!b || !b.social || !b.social.crime || !inPrison()) return 0;
    info = info || {};
    syncCast(0, false);
    _crimeOpts.victim = info.victim || null;
    _crimeOpts.sightRange = info.sightRange || 18;
    let seen = 0;
    try { seen = b.social.crime(kind, x, z, perp, severity, _crimeOpts) | 0; } catch (e) { seen = 0; }
    if (!seen) return 0;
    const t = now();
    const pl = isPlayer(perp);
    const maxT = info.maxTalkers != null ? info.maxTalkers : Infinity;
    let talkers = 0;
    const npcs = CBZ.npcs || [];
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      const w = n && n._brain && n._brain.witness;
      if (!w || w.kind !== kind || w.t !== t || w._prisonT === t) continue;
      w._prisonT = t;
      w.prisonPerp = perp;                         // a man who only HEARD it still heard WHO was there
      w.amount = info.amount || 10; w.meta = info.meta || null; w.guard = null;
      const talks = w.reportAt != null;
      if (n === perp || n.cuffed || n.role === "merchant" || n.role === "dealer") { b.social.silence(n, "code"); continue; }
      if (talks) {
        // the brain picked him to talk; the yard's own code gets a veto
        if (!willTalk(n, perp, info.meta) || talkers >= maxT) b.social.silence(n, "code");
        else if (pl) {
          // the player's crime: he WALKS to a screw (ai.js's snitch run,
          // which a crew can intercept); the report is held until he gets there
          b.social.holdReport(n);
          const ok = info.reportSnitch ? !!info.reportSnitch(n, w.amount, Object.assign({ heardOnly: !w.saw }, w.meta || {})) : false;
          if (!ok) b.social.silence(n, "code");
          else {
            talkers++;
            // he chose to squeeze you for it instead (ai.js's snitchThreat):
            // that deal is ai.js's; a snitch run it ends in lands via reportNow
            if (n.aiState !== "snitch") b.social.silence(n, "deal");
          }
        } else {
          talkers++;
          // he has to walk over and say it (systems/prisontell.js holds it till he has)
          if (perp && perp.group && CBZ.prisonTell) CBZ.prisonTell.take(n, perp);
        }
      }
      playWitness(n, w, perp);
    }
    // the screws who saw it: they do not phone themselves. An inmate fight in
    // front of one is a yard case now; the player's crime in front of one is
    // detection.js's witnessGuard, which already acted.
    const gs = CBZ.guards || [];
    let taken = false;
    for (let i = 0; i < gs.length; i++) {
      const gd = gs[i];
      const w = gd && gd._brain && gd._brain.witness;
      if (!w || w.t !== t || w.kind !== kind) continue;
      b.social.silence(gd, "staff");
      if (!pl && !taken && w.saw && perp && perp.group && freeScrew(gd)) taken = beginCase(gd, perp, kind);
    }
    return talkers;
  };

  /* A witness holding a report can be stopped: a crew stepping in, a threat,
     a bribe. ai.js calls this wherever a snitch run is broken off. */
  PB.dropReport = function (n, how) {
    const b = BR();
    if (b && b.social && b.social.silence) b.social.silence(n, how || "stopped");
  };
  /* He got to a screw: the held report lands now, through the brain. */
  PB.fileReport = function (n, guard) {
    const w = n && n._brain && n._brain.witness;
    const b = BR();
    if (!w || w.reportAt !== Infinity || !b || !b.social) return false;   // only a report held for THIS walk
    w.guard = guard || null;
    return !!b.social.fileNow(n);
  };
  /* A snitch run the brain was not holding (a tail that turned into a
     report, a huddle, an extortion that went bad): the brain's lone accuser,
     so it lands through the same door, onReport — ONE place a report becomes
     heat. Its facts ride on rep.opts ({ accused, amount, meta, guard }). */
  PB.reportNow = function (n, guard, amount, meta) {
    const b = BR();
    const lk = (meta && meta.lastKnown) || (CBZ.player ? CBZ.player.pos : { x: 0, z: 0 });
    const opts = { game: GAME, accused: true, x: lk.x, z: lk.z, amount: amount, meta: meta || null, guard: guard || null };
    const sev = clamp((amount || 12) / 40, 0, 1), kind = (meta && meta.type) || "crime";
    if (b && b.social && b.social.accuse) { b.social.accuse(n, CBZ.player, kind, sev, opts); return; }
    onReport({ kind: kind, x: lk.x, z: lk.z, perp: CBZ.player, severity: sev, witness: n, t: now(), opts: opts });
  };

  /* THE REPORT LANDS — the ONE place a witness report becomes heat. */
  function onReport(rep) {
    if (!inPrison() || !rep) return;
    const n = rep.witness;
    if (!n || isStaff(n)) return;
    // an accusation (reportNow) carries its own facts on rep.opts; a crime
    // report carries them on the witness record PB.crime filled in
    const A = rep.opts && rep.opts.accused ? rep.opts : null;
    const w = A ? null : (n._brain && n._brain.witness);
    const perp = (w && w.prisonPerp) || rep.perp;
    // last chance to be scared off on the way (the perp's people on him)
    if (scaredOff(n, perp)) {
      if (CBZ.npcAvert) CBZ.npcAvert(n, 2.5);
      if (PB.onScared) { try { PB.onScared(n, perp); } catch (e) {} }
      return;
    }
    if (isPlayer(perp)) {
      // he is in custody (cuffed, taken, walked off): the screws have him, nothing to tell
      if (CBZ.playerInCustody && CBZ.playerInCustody()) return;
      const amount = A && A.amount != null ? A.amount : (w && w.amount) || Math.round(8 + (rep.severity || 0.5) * 16);
      const meta = Object.assign({}, (A && A.meta) || (w && w.meta) || {});
      if (!meta.lastKnown) meta.lastKnown = { x: rep.x, z: rep.z, type: rep.kind, heardOnly: !(w && w.saw) };
      const gd = (A && A.guard) || (w && w.guard) || null;
      // entities/ai.js's playerReported: the line he says to the screw, the
      // case file, the gossip — the prison's own consequences of a report
      const hook = PB.onPlayerReported || CBZ.prisonPlayerReported;
      if (hook) { try { hook(n, amount, meta, gd); return; } catch (e) {} }
      if (CBZ.recordWitnessReport) CBZ.recordWitnessReport(amount, meta, n, gd);
      else if (CBZ.addHeat) CBZ.addHeat(amount * 0.78);
      return;
    }
    // an inmate reported an inmate: the nearest free screw takes the case
    if (!alive(perp) || perp._lawBy || perp.cuffed || !perp.group) return;
    let best = null, bd = Infinity;
    const gs = CBZ.guards || [];
    for (let i = 0; i < gs.length; i++) {
      const gd = gs[i];
      if (!freeScrew(gd)) continue;
      const d = dist(gd, perp);
      if (d < bd && d < 60) { bd = d; best = gd; }
    }
    if (!best) return;
    const told = w && w.guard;                          // said to his face: he goes himself if he can
    if (told && freeScrew(told)) best = told;
    if (perp.aiState === "fight") beginCase(best, perp, rep.kind || "fight");
    // it is over by the time he hears: he walks up to the man and pats him down
    else if (told && G().role !== "cop" && CBZ.prisonSnitch && CBZ.prisonSnitch.search(perp, "blade", best)) { /* his now */ }
    else best.investigate = { x: rep.x, z: rep.z, t: 6, scan: 0, type: "report", looking: false, player: false };
    if (CBZ.npcAvert) CBZ.npcAvert(n, 2);
  }
  PB._onReport = onReport;

  /* ==========================================================
     5b. NOISE — a sound at a place, for EVERY brain in earshot. The screws'
         dispatch (who walks over, who only turns his head) stays guards.js's
         guardHear, which calls this first; the inmates' answer to a gunshot or
         a scream is the brain's threat response, held for a dwell.
     ========================================================== */
  const KIND = { gunfire: "gunshot", gunshot: "gunshot", taser: "scream", melee: "fight", fight: "fight", steal: "footstep", explosion: "explosion", scream: "scream", glass: "glass", alarm: "alarm" };
  PB.noise = function (x, z, radius, type, source) {
    const b = BR();
    if (!b || !b.perception || !b.perception.noise || !inPrison()) return;
    const kind = KIND[type] || "fight";
    syncCast(0, false);
    try { b.perception.noise(x, z, radius, kind, source || null); } catch (e) { return; }
    if (kind !== "gunshot" && kind !== "explosion" && kind !== "scream") return;
    const t = now();
    if (kind === "gunshot" && isPlayer(source)) lastShotT = t;
    // the loud ones scatter the yard — each man by his own nerve, AWAY from
    // the sound (this used to set "flee" with no heading, and a flee with no
    // heading picked a random corner of the yard: half of it ran AT the shots)
    const npcs = CBZ.npcs || [];
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!alive(n) || n.cuffed || n._lawBy || (n._routT || 0) > 0) continue;
      const h = b.memory && b.memory.heard ? b.memory.heard(n) : null;
      if (!h || Math.abs((h.t || 0) - t) > 0.05) continue;
      if (kind === "gunshot") {
        // a gunshot is a GUN: the one weapon-aware decision (5c), held
        if (isPlayer(source)) { gunDecide(n, true); continue; }
        if ((n._threatT || 0) > t) continue;
        n._threatT = t + 2.5;
        let r = "ignore";
        try { r = b.threat.respond(n, fillTh(n, x, z, source || null, "gun", false, null)) || "ignore"; } catch (e) { r = "ignore"; }
        if (r !== "fight") playGun(n, r, b.threat.how ? b.threat.how(n) : r, x, z);
        continue;
      }
      if (n.aiState !== "wander" && n.aiState !== "socialize") continue;
      if ((n._threatT || 0) > t) continue;                       // decided recently: hold it
      let r = "ignore";
      try {
        r = b.threat.respond(n, { source: source || null, x, z, armed: false, aimingAtMe: false, distance: Math.hypot(n.group.position.x - x, n.group.position.z - z), kind }) || "ignore";
      } catch (e) { r = "ignore"; }
      n._threatT = t + 2.5;
      if (r === "flee" || r === "cover") fleeFromPoint(n, x, z, 14, 2.5 + rng() * 2.5);
      else if (r === "freeze" || r === "cower" || r === "surrender") { n.pause = Math.max(n.pause || 0, 0.8 + rng() * 1.2); if (CBZ.npcStare) CBZ.npcStare(n, 1.8); }
      else if (CBZ.npcStare && rng() < 0.5) CBZ.npcStare(n, 1.2 + rng());
    }
  };

  /* ==========================================================
     5c. A GUN IN THE ROOM — the owner's bug, fixed at its root.
         "I get a keycard, go into the jail room, get guns, and EVERYBODY
         charges me while I'm shooting." Every path that set a man on the
         player (the shot man's provokeGang, his clique's answerFor, the
         witnesses' noteGangIncident responder, a bump, a snub, a shank at
         gunpoint, the hunt governor's ring at 4-6 m) ended in the same
         huntPlayer, and the hunt walked him at the muzzle. Now, while the
         player holds a GUN, a man only comes at him if CBZ.brain.threat
         says fight:
           a gun of his own -> cover, then he shoots back from range
           a blade          -> only inside 3.5 m, only while you reload or
                               look away
           nothing          -> runs (away, out of the line), hides in the
                               nearest open cell, gets down, puts his hands
                               up, freezes when there is nowhere to go
         Decided once and HELD (DWELL in the core + a re-read every 0.5 s),
         so nobody flips between running and charging. His grudge is kept.
     ========================================================== */
  let lastShotT = -1e9;
  const SH = { weapon: "none", lethal: true, reloading: false, yaw: 0, x: 0, z: 0, stamp: -1 };
  let _aimV = null;
  function playerYaw() {
    try {
      if (CBZ.playerAimDir && typeof THREE !== "undefined") {
        _aimV = _aimV || new THREE.Vector3();
        CBZ.playerAimDir(_aimV);
        if (_aimV.x || _aimV.z) return Math.atan2(_aimV.x, _aimV.z);
      }
    } catch (e) {}
    const pc = CBZ.playerChar;
    return pc && pc.group ? pc.group.rotation.y : 0;
  }
  // the player as a shooter, read once per clock stamp
  function shooter() {
    const t = now();
    if (SH.stamp === t) return SH;
    SH.stamp = t;
    const P = CBZ.player;
    SH.x = P && P.pos ? P.pos.x : 0; SH.z = P && P.pos ? P.pos.z : 0;
    let gun = null;
    try { gun = CBZ.currentGun ? CBZ.currentGun() : null; } catch (e) { gun = null; }
    SH.weapon = gun ? (gun.melee ? "melee" : "gun") : "none";
    // he just fired and put it away: the yard still knows he has one
    if (SH.weapon === "none" && t - lastShotT < 8 && CBZ.fpsHasWeapon && CBZ.fpsHasWeapon()) SH.weapon = "gun";
    SH.lethal = !(gun && gun.nonlethal);
    SH.reloading = !!(CBZ.fps && CBZ.fps.reloading > 0);
    SH.yaw = playerYaw();
    return SH;
  }
  PB.shooter = shooter;
  PB.shotFired = function () { lastShotT = now(); SH.stamp = -1; };
  function carriesBlade(n) {
    const it = n && n.loadout && n.loadout.items;
    return !!(n && (n._shankOut || (it && (it.indexOf("Shiv") >= 0 || it.indexOf("Shank") >= 0))));
  }
  // what a body in the prison is holding, for CBZ.brain.threat.capability
  function capabilityOf(a) {
    if (!inPrison() || !a) return null;
    if (isPlayer(a)) return shooter().weapon;
    if (isStaff(a)) return null;                      // the archetype's: a screw carries
    if (a.hasGun || (a.armed && a.weapon)) return "gun";
    if (carriesBlade(a)) return "melee";
    if (a.group && a.gang !== undefined) return "none";
    return null;
  }
  PB.capability = capabilityOf;

  // THE NEAREST OPEN CELL he can get into without passing the gun
  function hideSpot(n, sx, sz) {
    const CB = CBZ.cellblock;
    const cells = CB && CB.cells;
    if (!cells || !cells.length) return null;
    const p = n.group.position;
    const ox = p.x - sx, oz = p.z - sz;
    let best = null, bd = 22 * 22;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.tier || c.player || c.locked) continue;
      const dx = c.x - p.x, dz = c.z - p.z, d2 = dx * dx + dz * dz;
      if (d2 >= bd) continue;
      // the way in must lead AWAY from the muzzle (never nearer it than he
      // is now, on the straight line), and not be a door the gun stands at
      if (dx * ox + dz * oz < 0) continue;
      if (Math.hypot(c.x - sx, c.z - sz) < 4) continue;
      bd = d2; best = c;
    }
    return best;
  }
  // nowhere to run: the way away and both sides of it are walled
  function cornered(n, sx, sz) {
    const G = CBZ.navGrid;
    if (!G || !G.lineBlocked) return false;
    const p = n.group.position;
    const ax = p.x - sx, az = p.z - sz, al = Math.hypot(ax, az) || 1, ux = ax / al, uz = az / al;
    const R = 4;
    try {
      return G.lineBlocked(p.x, p.z, p.x + ux * R, p.z + uz * R, 0.4) &&
        G.lineBlocked(p.x, p.z, p.x - uz * R, p.z + ux * R, 0.4) &&
        G.lineBlocked(p.x, p.z, p.x + uz * R, p.z - ux * R, 0.4);
    } catch (e) { return false; }
  }
  const _gth = { source: null, x: 0, z: 0, weapon: "gun", reloading: false, facingAway: null, yaw: null,
    aimingAtMe: false, distance: 0, kind: "armed", armed: true, hide: false, coverNear: false, cornered: false, rushRange: 0 };
  function fillTh(n, x, z, src, weapon, aiming, S) {
    const p = n.group.position;
    _gth.source = src; _gth.x = x; _gth.z = z; _gth.weapon = weapon;
    _gth.reloading = !!(S && S.reloading);
    _gth.yaw = S ? S.yaw : null; _gth.facingAway = S ? null : false;
    _gth.aimingAtMe = !!aiming;
    _gth.distance = Math.hypot(p.x - x, p.z - z);
    n._hideCell = hideSpot(n, x, z);
    _gth.hide = !!n._hideCell;
    _gth.cornered = !n._hideCell && _gth.distance < 12 && cornered(n, x, z);
    _gth.rushRange = S && !S.lethal ? 5.5 : 0;           // a taser is one shot and a long reload
    return _gth;
  }
  // is the player's gun on THIS man (the aim cone), not merely out
  function aimedAt(n, S) {
    if (!(CBZ.isAimingWeapon && CBZ.isAimingWeapon())) return false;
    const p = n.group.position;
    const dx = p.x - S.x, dz = p.z - S.z, d = Math.hypot(dx, dz) || 1;
    return d < 20 && (Math.sin(S.yaw) * dx + Math.cos(S.yaw) * dz) / d > 0.94;
  }

  function fleeFromPoint(n, x, z, far, secs) {
    if (!n.target || !n.target.set) return;
    if (n._propSeat && CBZ.rest && CBZ.rest.up) { try { CBZ.rest.up(n); } catch (e) {} PB.stoodUp(n, 25); }
    const p = n.group.position;
    const ax = p.x - x, az = p.z - z, al = Math.hypot(ax, az) || 1;
    n.aiState = "flee"; n.fleeT = Math.max(n.fleeT || 0, secs || 3);
    n._fleeX = p.x + ax / al * far; n._fleeZ = p.z + az / al * far;
    n.target.set(n._fleeX, 0, n._fleeZ);
    n.pause = 0;
  }
  function stopHunt(n) {
    if ((n.huntPlayer || 0) > 0) {
      // he wanted to; the gun said no. The grudge is kept for later.
      n.playerGrudge = Math.min(14, (n.playerGrudge || 0) + 1.5);
      n.huntPlayer = 0;
    }
    n._blow = null; n._huntStyle = null;
    if (n.char) n.char.fightStance = false;
    if (n.aiState === "shoveAt" && isPlayer(n._shoveAt)) n.aiState = "wander";
  }
  function setPose(n, kind) {
    const ch = n.char;
    n._gunPose = kind;
    n.poseAimBack = kind === "aim";
    if (!ch) return;
    ch.handsUp = kind === "handsUp";
    ch.surrender = kind === "down";
  }
  function clearPose(n) {
    if (!n._gunPose) return;
    const ch = n.char;
    if (ch && !n.cuffed && !n.intimidMode && !n._lawBy) { ch.handsUp = false; ch.surrender = false; }
    if (!n.intimidMode) n.poseAimBack = false;
    n._gunPose = null;
    // out of the gunfight: his picked spot and his place in the fire queue go
    if (CBZ.combatIQ && CBZ.combatIQ.releaseBody) CBZ.combatIQ.releaseBody(n);
  }
  /* PLAY an answer to a gun on the body. Returns a move speed (0 = still),
     or null when the answer is his normal movement (a rush: the hunt). */
  function playGun(n, r, how, sx, sz) {
    if (r === "fight" && how === "rush") {
      // the gap opened: the blade goes, and the hunt (ai.js) is his legs and his arm
      clearPose(n);
      n.huntPlayer = Math.max(n.huntPlayer || 0, 3);
      n._steelT = Math.max(n._steelT || 0, 6);
      return null;
    }
    stopHunt(n);
    // a gun of his own: "fight" fights, "cover" gets to a wall with it first
    if (r === "fight" || (r === "cover" && capabilityOf(n) === "gun")) return engageGun(n, sx, sz, r === "cover");
    if (r === "flee") {
      clearPose(n);
      const c = how === "hide" ? n._hideCell : null;
      if (c && n.target && n.target.set) {
        if (n._propSeat && CBZ.rest && CBZ.rest.up) { try { CBZ.rest.up(n); } catch (e) {} PB.stoodUp(n, 25); }
        n.aiState = "flee"; n.fleeT = Math.max(n.fleeT || 0, 4);
        n._fleeX = c.x; n._fleeZ = c.z; n.target.set(c.x, 0, c.z); n.pause = 0;
      } else fleeFromPoint(n, sx, sz, 16, 3.5 + rng() * 1.5);
      return (n.baseSpeed || 2) * 1.7;
    }
    if (r === "cover") {
      // down where he is (flat in the open, behind whatever is there), a
      // blade holding low for its gap, or a gun getting set before it fires
      setPose(n, capabilityOf(n) === "gun" ? "aim" : "down");
      exec.stop(n);
      exec.face(n, sx, sz);
      return 0;
    }
    if (r === "surrender") { setPose(n, "handsUp"); exec.stop(n); exec.face(n, sx, sz); return 0; }
    if (r === "freeze") { clearPose(n); exec.stop(n); n.pause = Math.max(n.pause || 0, 0.6); if (CBZ.npcStare) CBZ.npcStare(n, 1.5); return 0; }
    clearPose(n);
    return null;
  }
  /* ENGAGE: a man with a gun of his own fights you from range, never a walk
     up to the muzzle. CBZ.combatIQ's shared posture picks his spot (his
     weapon's band, a real wall between you, its edge to lean out of, a hide
     when he is hit) and its fire token keeps four armed cons from all opening
     at once. This used to be: stand in the open where he happened to be and
     fire on a fixed cadence (engageFire, now only the fallback for a page
     without combat_iq.js). holdFire = the brain said "cover": the wall first. */
  function engageGun(n, sx, sz, holdFire) {
    setPose(n, "aim");
    const IQ = CBZ.combatIQ;
    const P = CBZ.player;
    const R = IQ && IQ.engageBody && P && P.pos ? IQ.engageBody(n, IQ.markOf("player", P.pos), frameDt, {
      weapon: n.weapon || "Pistol", kind: "inmate", aggr: 0.8, maxHp: 100,
      speed: CBZ.moves ? (CBZ.moves.motor(n).speed || 0) : 0, dmg: 22, holdFire: !!holdFire,
    }) : null;
    if (!R) {
      exec.stop(n);
      exec.face(n, sx, sz);
      if (!holdFire) engageFire(n, sx, sz);
      return 0;
    }
    if (R.fire && CBZ.prisonNpcFire) { try { CBZ.prisonNpcFire(n, { hit: R.hit, dmg: R.fire.dmg }); } catch (e) {} }
    if (R.halt) {
      exec.stop(n);
      exec.face(n, sx, sz);
      return 0;
    }
    // walking to his spot with the gun on you: the motor's strafe footwork
    if (n.target && n.target.set) { n.target.set(R.x, 0, R.z); n.pause = 0; }
    if (R.sees) { n._faceYaw = Math.atan2(sx - n.group.position.x, sz - n.group.position.z); n._faceTTL = 0.3; }
    const leg = Math.hypot(R.x - n.group.position.x, R.z - n.group.position.z);
    return (n.baseSpeed || 2) * (leg > 6 && !R.sees ? 1.6 : 1.1);
  }
  // the fallback: fires from where he stands on a cadence, when he can see you
  function engageFire(n, sx, sz) {
    const t = now();
    if (n._engFireT == null || n._engFireT < t - 5) n._engFireT = t + 0.6 + rng() * 0.6;
    if (t < n._engFireT) return;
    n._engFireT = t + 1.5 + rng() * 0.9;
    const b = BR();
    let sees = true;
    try { if (b && b.perception) sees = b.perception.seesPoint(n, sx, 1.2, sz, { fovHalf: 1.4, range: 40 }); } catch (e) { sees = true; }
    if (!sees || !CBZ.prisonNpcFire) return;
    const d = Math.hypot(n.group.position.x - sx, n.group.position.z - sz);
    const hitP = clamp(0.62 - d * 0.02, 0.15, 0.6);
    try { CBZ.prisonNpcFire(n, { hit: rng() < hitP, dmg: 22 }); } catch (e) {}
  }

  const GUN_HOLD = 4;          // s a man stays "in it" after the last reason
  // decide (through the brain), remember it; force = a fresh event (a shot)
  function gunDecide(n, force) {
    const b = BR();
    if (!b || !b.threat || !n || !n.group || !alive(n) || n.cuffed) return null;
    const S = shooter();
    if (S.weapon !== "gun") return null;
    const t = now();
    if (!force && n._gunResp && t < (n._gunReT || 0)) return n._gunResp;
    syncCast(0, false);
    let r = "ignore";
    try { r = b.threat.respond(n, fillTh(n, S.x, S.z, CBZ.player, "gun", aimedAt(n, S), S)) || "ignore"; } catch (e) { r = "ignore"; }
    n._gunResp = r;
    n._gunHow = b.threat.how ? b.threat.how(n) : r;
    n._gunReT = t + 0.5;
    if (r !== "ignore") n._gunUntil = t + GUN_HOLD;
    return r;
  }
  PB.gunDecide = gunDecide;
  /* the hunt gate (ai.js requestHunt): may this man start on the player now? */
  PB.gunRefuses = function (n) {
    if (!inPrison() || shooter().weapon !== "gun") return false;
    const r = gunDecide(n, false);
    if (!r || r === "ignore") return false;
    return !(r === "fight" && n._gunHow === "rush");
  };
  /* aiThink calls this after the law's hold: while the player has a gun out,
     a man who is set on him (or already reacting to it) is played here.
     Returns a move speed while it owns him, else null. */
  PB.gunThink = function (n, dt) {
    if (!inPrison() || !n || !n.group) return null;
    const S = shooter();
    const t = now();
    if (S.weapon !== "gun") {
      if (n._gunResp) { n._gunResp = null; n._gunUntil = 0; clearPose(n); }
      return null;
    }
    const d = Math.hypot(n.group.position.x - S.x, n.group.position.z - S.z);
    const hunting = (n.huntPlayer || 0) > 0 || (n.aiState === "shoveAt" && isPlayer(n._shoveAt));
    if (!((n._gunUntil || 0) > t) && !hunting) { if (n._gunPose) clearPose(n); n._gunResp = null; return null; }
    // still a reason to be in it: he wants you, the gun is close, or shots are fresh
    if ((hunting || d < 10 || t - lastShotT < 3) && d < 35) gunDecide(n, false);
    if (!((n._gunUntil || 0) > t) && !hunting) { clearPose(n); n._gunResp = null; return null; }
    const r = n._gunResp;
    if (!r || r === "ignore") return null;
    // a man already running keeps his line (the flee state carries him) until
    // he gets there; then the next leg is AWAY again, never ai.js's random corner
    if (r === "flee" && n.aiState === "flee" && n._fleeX != null && !hunting &&
        Math.hypot(n._fleeX - n.group.position.x, n._fleeZ - n.group.position.z) > 1.5) return null;
    return playGun(n, r, n._gunHow, S.x, S.z);
  };

  /* A GUN IN THE YARD, per man (entities/ai.js asks while he wanders within
     8 m of an armed player): the same decision as everything above. */
  PB.armedNear = function (n, d) {
    const t = now();
    if ((n._threatT || 0) > t) return;
    n._threatT = t + 1.6 + rng() * 1.2;
    const r = gunDecide(n, false);
    if (!r || r === "ignore") { if (CBZ.npcStare && rng() < 0.4) CBZ.npcStare(n, 1.4 + rng()); return; }
    const S = shooter();
    playGun(n, r, n._gunHow, S.x, S.z);
  };

  /* ==========================================================
     6. MORALE + ROUT — one morale group per clique
     ========================================================== */
  PB.memberDown = function (victim, by, killed) {
    const b = BR();
    if (!b || !b.morale || !victim) return;
    const gid = cliqueId(carKey(victim));
    if (!gid) return;
    try {
      if (killed && b.morale.death) b.morale.death(gid, victim);
      else if (b.morale.hit) b.morale.hit(gid, 0.1);
      // the shotcaller dropped: a death is the core's leaderDown + shock; a
      // shotcaller out cold on the floor is a hit of its own
      if (victim.isLeader && !killed && b.morale.hit) b.morale.hit(gid, 0.25);
      // the men next to him feel it (the core does this for a death only)
      if (!killed && b.morale.rattle && b.social && b.social.cliqueMates) {
        const mates = b.social.cliqueMates(victim, 8);
        for (let i = 0; i < mates.length; i++) b.morale.rattle(mates[i], 0.22);
      }
    } catch (e) {}
    checkRout(victim);
  };
  // every one of his clique who is IN it (fighting, or near the incident) and
  // whose own morale has broken runs for his house
  function checkRout(victim) {
    const b = BR();
    if (!b || !b.morale || !b.morale.broken) return 0;
    const npcs = CBZ.npcs || [];
    let routed = 0;
    for (let i = 0; i < npcs.length; i++) {
      const m = npcs[i];
      if (m === victim || !alive(m) || carKey(m) < 0 || carKey(m) !== carKey(victim) || m.cuffed || (m._routT || 0) > 0) continue;
      const engaged = m.aiState === "fight" || (m.huntPlayer || 0) > 0 || dist(m, victim) < 16;
      if (!engaged) continue;
      let broken = false;
      try { broken = !!b.morale.broken(m); } catch (e) { broken = false; }
      if (!broken) continue;
      rout(m);
      routed++;
    }
    return routed;
  }
  PB.checkRout = checkRout;
  function rout(m) {
    m._routT = 9 + rng() * 6;
    m.foe = null; m.huntPlayer = 0; m._blow = null;
    m.aiState = "flee"; m.fleeT = m._routT;
    if (m.char) { m.char.fightStance = false; m.char.punchT = 0; }
    sendHome(m, 1.6);
  }
  PB.rout = rout;
  PB.routing = function (n) { return (n && n._routT || 0) > 0; };
  // a man whose clique has broken does not start anything
  PB.broken = function (n) {
    const b = BR();
    if (!b || !b.morale || !b.morale.broken || !n || carKey(n) < 0) return false;
    try { return !!b.morale.broken(n); } catch (e) { return false; }
  };

  /* ==========================================================
     7. RETALIATION — proportional, decided by the brain
     ========================================================== */
  /* Returns [{actor, level}] of his clique who answer, level in
     "glare" | "shove" | "fight" | "weapon" (a copy: the core's buffer is
     reused on its next call). */
  const _ret = [];
  const _retOpts = { weapon: null, reloading: false, yaw: null, rushRange: 0 };
  PB.retaliate = function (victim, aggressor, harm) {
    _ret.length = 0;
    const b = BR();
    if (!b || !b.social || !b.social.retaliate || !victim || !aggressor) return _ret;
    let list = null;
    // against the player the core needs the gun's state (reloading, where it
    // points): a blade only answers inside its window
    let o = null;
    if (isPlayer(aggressor) && inPrison()) {
      const S = shooter();
      o = _retOpts; o.weapon = S.weapon; o.reloading = S.reloading; o.yaw = S.yaw; o.rushRange = S.lethal ? 0 : 5.5;
    }
    try { list = b.social.retaliate(victim, aggressor, clamp(harm, 0, 1), o); } catch (e) { list = null; }
    if (!list || !list.length) return _ret;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it) continue;
      const actor = it.actor, level = it.level || "glare";
      if (!actor || actor === aggressor || actor === victim) continue;
      _ret.push({ actor, level });
    }
    return _ret;
  };

  /* ==========================================================
     8. SEATED/LYING MEN — the decision half of "sitting on the bed is
        glitchy". A man who stood up because something happened does not sit
        straight back down; he gives it a while (prisonrest.js asks).
     ========================================================== */
  // what his routine says he is doing now (prisonschedule.js hands the block
  // table to CBZ.brain.needs as the inmate routine)
  PB.activity = function (n) {
    const b = BR(), S = CBZ.prisonSchedule;
    if (!b || !b.needs || !n) return null;
    const cur = b.needs.current(n, S && S.hour ? S.hour() : undefined);
    return cur ? cur.activity : null;
  };
  PB.mayRest = function (a) {
    return !((a._restCD || 0) > now());
  };
  PB.stoodUp = function (a, secs) {
    a._restCD = now() + (secs || 20);
  };

  /* ==========================================================
     9. WIRING — once the brain exists
     ========================================================== */
  /* THE PRISON'S VOICE ON THE LADDER. The core's lines are a street cop's
     ("Police! Hold it!"); a screw in a yard says it his way. */
  const SCREW_LINES = {
    warn: ["Break it up!", "Hey! Knock it off!", "Break it up! Now!"],
    order: ["On the ground! Now!", "Get down! Down!", "Hands where I can see them!"],
    orderArmed: ["Drop it! Drop the shank!", "Drop it! Now!"],
    approach: ["Stay down.", "Don't move."],
    cuff: ["Hands behind your back.", "Don't move."],
    frisk: ["Hands on the wall.", "Arms out."],
    warned: ["Move along.", "Don't let me see it again.", "Walk away."],
    escalate: ["Last warning!", "Stop resisting!"],
    force: ["Taser! Taser!", "Get down!"],
    lethal: ["Drop it or I shoot!"],
    done: ["Up. Back to your house.", "Walk it off."],
  };
  let wired = false;
  function wire() {
    const b = BR();
    if (wired || !b) return !!wired;
    wired = true;
    try { if (b.act && b.act.use) b.act.use(GAME, exec); } catch (e) {}
    try { if (b.social && b.social.onReport) b.social.onReport(GAME, onReport); } catch (e) {}
    // what each body holds (the player's gun included) decides who may fight a gunman
    try { if (b.threat && b.threat.setCapability) b.threat.setCapability(capabilityOf, GAME); } catch (e) {}
    /* NO INSTANT SPOT. The core's closeSpot (2.6 m) filled a screw's meter in
       one frame; a man that close still takes a real beat to read now, it is
       only arm's reach that is instant. */
    try {
      if (b.define) {
        b.define("guard", { closeSpot: 1.3, lines: SCREW_LINES });
        b.define("warden", { closeSpot: 1.3, lines: SCREW_LINES });
      }
    } catch (e) {}
    /* A YARD IS NOT A FAMILY. Same faction reads as friendly (1.0) in the
       core, and a friendly witness never reports — so no inmate would ever
       tell on another. Men in the same yard are barely civil; the clique is
       the family (a man never reports his own set: willTalk above). */
    try { if (b.social && b.social.setAttitude) b.social.setAttitude("inmates", "inmates", 0.2); } catch (e) {}
    // each car's foe is the car its politics are pointed at (prisoncars'
    // tension); a set that is winning holds
    try {
      if (b.morale && b.morale.config) {
        const PC = CBZ.prisonCars;
        const n = PC ? PC.N : 2;
        for (let c = 0; c < n; c++) b.morale.config(cliqueId(c), { foe: cliqueId(PC ? PC.rivalOf(c) : 1 - c) });
      }
    } catch (e) {}
    return true;
  }
  PB.wire = wire;

  /* ==========================================================
     THE YARD SEES YOU IN CUFFS (systems/cuffedplayer.js pickTreatment).

     A cuffed man is not a threat (systems/brain.js: capability "none", a
     threat he is the source of reads as nothing), so nobody squares up to
     him. What the yard does instead is what a yard does: a man near you
     might say something (one line over his head, never more than one every
     ~8 s); a rival with a temper, and no screw within 6 m, might take ONE
     cheap shot (a shove or a single blow — entities/ai.js's own hunt, cut
     after the first blow); a rival right on you might lift a smoke
     (economy.js thiefTick, the one pickpocket the prison already has). All
     rare: one die per man per second, most of it "nothing".
     ========================================================== */
  const CUF = { acc: 0, lineT: -1e9, cheapT: -1e9, stealT: -1e9, onT: -1 };
  function playerRival(n) {
    if ((n.playerGrudge || 0) >= 3) return true;
    const PC = CBZ.prisonCars;
    if (PC && PC.atOdds && PC.carOf) { try { if (PC.atOdds(PC.carOf(n), PC.carOf(CBZ.player))) return true; } catch (e) {} }
    if (n.gang != null && n.gang >= 0 && CBZ.gangStanding) { try { if (CBZ.gangStanding(n.gang) < -15) return true; } catch (e) {} }
    return false;
  }
  function screwWithin(x, z, r) {
    const gs = CBZ.guards || [];
    for (let i = 0; i < gs.length; i++) {
      const gd = gs[i];
      if (!gd || gd.dead || gd.ko > 0 || !gd.group) continue;
      const q = gd.group.position;
      if ((q.x - x) * (q.x - x) + (q.z - z) * (q.z - z) < r * r) return true;
    }
    return false;
  }
  const _cufO = { dist: 0, rival: false, aggression: 0, guardNear: false, sinceLine: 0, sinceCheap: 0, sinceSteal: 0, roll: 1, canSteal: false };
  function cuffedPoll(dt) {
    const C = CBZ.cuffedPlayer;
    if (!C || !C.on() || !CBZ.player || CBZ.player.dead) { CUF.acc = 0; CUF.onT = -1; return; }
    const t = now(), pp = CBZ.player.pos;
    // a new run rewinds the clock: stamps from the last one mean nothing
    if (t < CUF.lineT || t < CUF.cheapT || t < CUF.stealT || t < CUF.onT) { CUF.lineT = CUF.cheapT = CUF.stealT = -1e9; CUF.onT = -1; }
    if (CUF.onT < 0) CUF.onT = t;
    CUF.acc += dt;
    if (CUF.acc < 1) return;
    CUF.acc = 0;
    const fade = C.novelty(t - CUF.onT);
    const guardNear = screwWithin(pp.x, pp.z, C.GUARD_R);
    const npcs = CBZ.npcs || [];
    const econ = CBZ.econ;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!alive(n) || !n.group || n.cuffed || n._lawBy || n.aiState === "fight" || (n.huntPlayer || 0) > 0 || n.role === "merchant") continue;
      const q = n.group.position;
      const d = Math.hypot(q.x - pp.x, q.z - pp.z);
      if (d > 7) continue;
      const b = n._brain, pers = b && b.personality;
      _cufO.dist = d; _cufO.rival = playerRival(n);
      _cufO.aggression = pers ? pers.aggression : 0.3;
      _cufO.guardNear = guardNear;
      _cufO.sinceLine = t - CUF.lineT; _cufO.sinceCheap = t - CUF.cheapT; _cufO.sinceSteal = t - CUF.stealT;
      _cufO.canSteal = !!(econ && econ.thiefTick && (G().cigs || 0) > 0);
      // a man who has had his say does not keep saying it
      if (n._cufSaidT != null && t >= n._cufSaidT && t - n._cufSaidT < C.MAN_GAP) _cufO.sinceLine = 0;
      _cufO.fade = fade;
      _cufO.roll = rng();
      const what = C.pickTreatment(_cufO);
      if (!what) continue;
      if (what === "cheap") {
        // his own hunt, one blow long: ai.js stands him down after it lands
        n._cheapShot = (n.jumpBlows || 0);
        if (rng() < 0.6) n._huntStyle = "shove";
        if (CBZ.requestInmateHunt && CBZ.requestInmateHunt(n, 2.5, "cheap")) {
          CUF.cheapT = t;
          if (t - CUF.lineT >= C.LINE_GAP) { CUF.lineT = t; n._cufSaidT = t; exec.say(n, C.pick(C.LINES.cheap, rng()), { secs: 1.6 }); }
          return;
        }
        n._cheapShot = null; n._huntStyle = null;
        continue;
      }
      if (what === "steal") {
        n._cd = 0;
        let took = false;
        try { took = econ.thiefTick(n, 0, d) != null; } catch (e) { took = false; }
        if (took) { CUF.stealT = t; return; }
        continue;
      }
      // "jeer": he looks at you and says it
      CUF.lineT = t; n._cufSaidT = t;
      n._faceYaw = Math.atan2(pp.x - q.x, pp.z - q.z); n._faceTTL = 1.6;   // the mover turns him to look
      exec.say(n, C.pick(C.LINES.jeer, rng()), { secs: 1.8 });
      return;
    }
  }
  PB.cuffedPoll = cuffedPoll;

  // one tick for the prison's brains: after the guards (20) and inmates (22)
  let moraleAcc = 0, routAcc = 0, medAcc = 0;
  function tick(dt) {
    if (!inPrison() || !(dt > 0)) return;
    if (!wire()) return;
    frameDt = dt;
    const b = BR();
    // clock() also pumps the witness reports that have come due
    if (b.clock) { try { b.clock(+G().elapsed || 0); } catch (e) {} }
    syncCast(dt, false);
    // the prison ticks its groups at 4 Hz (morale.tick is idempotent per
    // clock stamp, so another game ticking the same frame cannot double it)
    moraleAcc += dt;
    if (moraleAcc >= 0.25 && b.morale && b.morale.tick) { try { b.morale.tick(moraleAcc); } catch (e) {} moraleAcc = 0; }
    if (G().state !== "playing") return;
    yardLawPoll(dt);
    // a man down bleeding gets somebody (3b)
    medAcc += dt;
    if (medAcc >= 1) { medAcc = 0; try { medicPoll(); } catch (e) {} }
    cuffedPoll(dt);
    // a man IN a clique fight whose nerve has gone breaks off and runs home
    routAcc += dt;
    if (routAcc >= 1) {
      routAcc = 0;
      const npcs = CBZ.npcs || [];
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || carKey(n) < 0 || n.aiState !== "fight" || !alive(n) || (n._routT || 0) > 0 || n._lawBy) continue;
        if (PB.broken(n)) rout(n);
      }
    }
  }
  PB.tick = tick;
  if (CBZ.onUpdate) CBZ.onUpdate(22.5, tick);

  // a new run: every case, cuff and rout is gone
  PB.reset = function () {
    lastShotT = -1e9; SH.stamp = -1;
    CUF.acc = 0; CUF.lineT = CUF.cheapT = CUF.stealT = -1e9; CUF.onT = -1;
    for (const gd of CBZ.guards || []) { gd._yardCase = null; gd._yardHold = false; gd._yardPhase = null; }
    for (const n of CBZ.npcs || []) {
      if (n.cuffed) { n.cuffed = false; if (n.char) { n.char.cuffed = false; n.char.surrender = false; } }
      n._cuffT = 0; n._lawBy = null; n._lawAns = null; n._routT = 0; n._lawHeldT = 0; n._restCD = 0;
      n._lawTake = null; n._lawHome = null; n._confineT = 0;
      n._gunResp = null; n._gunUntil = 0; n._gunPose = null; n._hideCell = null;
      // (the crouch itself too: dropping only the flag left the knees folded)
      if (n._medicCrouch && CBZ.moves && CBZ.moves.crouch) { try { CBZ.moves.crouch(n, false); } catch (e) {} }
      n._medicFor = null; n._medicBy = null; n._medicT = 0; n._medicCrouch = false;
    }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = PB;
})();
